'use strict';

// ---------------------------------------------------------------------------
// Fahrten: Aufzeichnung im Sekundentakt, Auswertung, FIT-Export, Speicher
// Reine Funktionen (auch unter Node testbar), dazu ein kleiner IndexedDB-Speicher.
// ---------------------------------------------------------------------------
//
// Spur (track) spaltenweise, damit eine Stunde nur rund 100 kB braucht:
//   start  Startzeit in ms (Date.now())
//   t      Sekunden seit Start (Uhrzeit, Pausen = Lücken)
//   p      Leistung W         c  Kadenz U/min        s  Tempo in 0.1 km/h
//   d      Distanz m (gesamt) a  Höhe in 0.1 m oder null (nur Pass/Steigung)

const TRACK_VERSION = 1;
const PAUSE_GAP_S = 3;  // grössere Lücke = Pause

function trackNew(startMs) {
  return { v: TRACK_VERSION, start: startMs, t: [], p: [], c: [], s: [], d: [], a: [] };
}

function trackPush(tr, x) {
  const t = Math.max(0, Math.round(x.t));
  const n = tr.t.length;
  const row = [
    t, Math.max(0, Math.round(x.power || 0)), Math.max(0, Math.round(x.cadence || 0)),
    Math.max(0, Math.round((x.speed || 0) * 10)), Math.max(0, Math.round(x.dist || 0)),
    x.alt === null || x.alt === undefined || !Number.isFinite(x.alt) ? null : Math.round(x.alt * 10),
  ];
  // Gleiche Sekunde zweimal → letzten Wert ersetzen
  const i = n > 0 && tr.t[n - 1] === t ? n - 1 : n;
  if (i < n || n === 0 || t > tr.t[n - 1]) {
    tr.t[i] = row[0]; tr.p[i] = row[1]; tr.c[i] = row[2]; tr.s[i] = row[3]; tr.d[i] = row[4]; tr.a[i] = row[5];
  }
  return tr;
}

function trackLength(tr) { return tr && tr.t ? tr.t.length : 0; }
function trackHasAlt(tr) { return Boolean(tr && tr.a && tr.a.some((x) => x !== null)); }

// Abschnitte ohne Pause [[i0, i1], ...] (Indizes einschliesslich)
function trackSegments(tr) {
  const out = [];
  const n = trackLength(tr);
  if (!n) return out;
  let s = 0;
  for (let i = 1; i < n; i++) {
    if (tr.t[i] - tr.t[i - 1] > PAUSE_GAP_S) { out.push([s, i - 1]); s = i; }
  }
  out.push([s, n - 1]);
  return out;
}

function rollingBest(values, windowS) {
  if (values.length < windowS || windowS <= 0) return null;
  let sum = 0;
  for (let i = 0; i < windowS; i++) sum += values[i];
  let best = sum;
  for (let i = windowS; i < values.length; i++) {
    sum += values[i] - values[i - windowS];
    if (sum > best) best = sum;
  }
  return best / windowS;
}

// Normalized Power: 30-s-Mittel, hoch 4, Mittel, 4. Wurzel
function normalizedPower(power) {
  if (power.length < 30) {
    return power.length ? power.reduce((a, b) => a + b, 0) / power.length : 0;
  }
  let sum = 0;
  for (let i = 0; i < 30; i++) sum += power[i];
  let acc = 0;
  let n = 0;
  for (let i = 29; i < power.length; i++) {
    if (i > 29) sum += power[i] - power[i - 30];
    acc += Math.pow(sum / 30, 4);
    n++;
  }
  return Math.pow(acc / n, 0.25);
}

const BEST_WINDOWS = [[5, '5 s'], [60, '1 Min.'], [300, '5 Min.'], [1200, '20 Min.']];

function analyzeTrack(tr, ftp, zones) {
  const n = trackLength(tr);
  const res = {
    samples: n, seconds: n, elapsed: n ? tr.t[n - 1] + 1 : 0, distance: n ? tr.d[n - 1] : 0,
    avgPower: 0, maxPower: 0, np: 0, intensity: 0, tss: 0, kJ: 0, avgCadence: 0, maxCadence: 0,
    avgSpeed: 0, maxSpeed: 0, ascent: 0, minAlt: null, maxAlt: null, best: [], zones: [], pauses: 0,
  };
  if (!n) return res;
  let pSum = 0; let cSum = 0; let cN = 0;
  for (let i = 0; i < n; i++) {
    pSum += tr.p[i];
    res.maxPower = Math.max(res.maxPower, tr.p[i]);
    if (tr.c[i] > 0) { cSum += tr.c[i]; cN++; }
    res.maxCadence = Math.max(res.maxCadence, tr.c[i]);
    res.maxSpeed = Math.max(res.maxSpeed, tr.s[i] / 10);
  }
  res.avgPower = pSum / n;
  res.kJ = pSum / 1000;
  res.avgCadence = cN ? cSum / cN : 0;
  res.avgSpeed = res.distance / n * 3.6;
  res.np = normalizedPower(tr.p);
  if (ftp > 0) {
    res.intensity = res.np / ftp;
    res.tss = (n * res.np * res.intensity) / (ftp * 3600) * 100;
  }
  res.best = BEST_WINDOWS.map(([w, label]) => ({ seconds: w, label, watts: rollingBest(tr.p, w) }));
  if (zones && ftp > 0) {
    res.zones = zones.map((z) => ({ id: z.id, short: z.short, name: z.name, color: z.color, seconds: 0 }));
    for (let i = 0; i < n; i++) {
      const f = tr.p[i] / ftp;
      const k = zones.findIndex((z) => f < z.max);
      res.zones[k < 0 ? zones.length - 1 : k].seconds++;
    }
  }
  // Aufstieg mit 1 m Hysterese, damit Rauschen nicht zählt
  let ref = null;
  for (let i = 0; i < n; i++) {
    if (tr.a[i] === null || tr.a[i] === undefined) continue;
    const alt = tr.a[i] / 10;
    res.minAlt = res.minAlt === null ? alt : Math.min(res.minAlt, alt);
    res.maxAlt = res.maxAlt === null ? alt : Math.max(res.maxAlt, alt);
    if (ref === null) ref = alt;
    else if (alt > ref + 1) { res.ascent += alt - ref; ref = alt; } else if (alt < ref - 1) ref = alt;
  }
  res.pauses = trackSegments(tr).length - 1;
  return res;
}

// Werte für ein Diagramm auf höchstens maxPoints verdichten (Mittelwert je Fenster)
function downsample(values, maxPoints) {
  const n = values.length;
  if (n <= maxPoints) return values.slice();
  const out = [];
  const step = n / maxPoints;
  for (let k = 0; k < maxPoints; k++) {
    const a = Math.floor(k * step);
    const b = Math.max(a + 1, Math.floor((k + 1) * step));
    let sum = 0; let cnt = 0;
    for (let i = a; i < b && i < n; i++) if (values[i] !== null && values[i] !== undefined) { sum += values[i]; cnt++; }
    out.push(cnt ? sum / cnt : null);
  }
  return out;
}

// ---------------------------------------------------------------------------
// FIT-Datei (Garmin Flexible and Interoperable Data Transfer)
// Minimal und gültig: file_id, event, record (1 Hz), lap, session, activity.
// Strava, Garmin Connect, TrainingPeaks und intervals.icu lesen das.
// ---------------------------------------------------------------------------

const FIT_EPOCH_S = 631065600;  // 31.12.1989 00:00 UTC
const FIT_CRC_TABLE = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401,
  0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
const FIT_TYPES = {
  enum: [0x00, 1, 0xFF], uint8: [0x02, 1, 0xFF], uint16: [0x84, 2, 0xFFFF], uint32: [0x86, 4, 0xFFFFFFFF],
  uint32z: [0x8C, 4, 0], string: [0x07, 0, 0],
};
const FIT_MSG = {
  file_id: { num: 0, fields: [[0, 'enum'], [1, 'uint16'], [2, 'uint16'], [3, 'uint32z'], [4, 'uint32'], [8, 'string', 16]] },
  event: { num: 21, fields: [[253, 'uint32'], [0, 'enum'], [1, 'enum'], [4, 'uint8']] },
  record: { num: 20, fields: [[253, 'uint32'], [5, 'uint32'], [6, 'uint16'], [7, 'uint16'], [4, 'uint8'], [2, 'uint16']] },
  lap: { num: 19, fields: [[253, 'uint32'], [2, 'uint32'], [7, 'uint32'], [8, 'uint32'], [9, 'uint32'], [11, 'uint16'],
    [13, 'uint16'], [14, 'uint16'], [17, 'uint8'], [18, 'uint8'], [19, 'uint16'], [20, 'uint16'], [21, 'uint16'],
    [33, 'uint16'], [254, 'uint16'], [0, 'enum'], [1, 'enum'], [24, 'enum'], [25, 'enum'], [39, 'enum']] },
  session: { num: 18, fields: [[253, 'uint32'], [2, 'uint32'], [7, 'uint32'], [8, 'uint32'], [9, 'uint32'], [11, 'uint16'],
    [14, 'uint16'], [15, 'uint16'], [18, 'uint8'], [19, 'uint8'], [20, 'uint16'], [21, 'uint16'], [22, 'uint16'],
    [25, 'uint16'], [26, 'uint16'], [34, 'uint16'], [35, 'uint16'], [36, 'uint16'], [45, 'uint16'], [254, 'uint16'],
    [0, 'enum'], [1, 'enum'], [5, 'enum'], [6, 'enum'], [28, 'enum']] },
  activity: { num: 34, fields: [[253, 'uint32'], [0, 'uint32'], [5, 'uint32'], [1, 'uint16'], [2, 'enum'], [3, 'enum'], [4, 'enum']] },
};

function fitCrc(crc, byte) {
  let tmp = FIT_CRC_TABLE[crc & 0xF];
  crc = (crc >> 4) & 0x0FFF;
  crc = crc ^ tmp ^ FIT_CRC_TABLE[byte & 0xF];
  tmp = FIT_CRC_TABLE[crc & 0xF];
  crc = (crc >> 4) & 0x0FFF;
  return crc ^ tmp ^ FIT_CRC_TABLE[(byte >> 4) & 0xF];
}
function fitCrcOf(bytes, from = 0, to = bytes.length) {
  let crc = 0;
  for (let i = from; i < to; i++) crc = fitCrc(crc, bytes[i]);
  return crc;
}
function fitTime(ms) { return Math.round(ms / 1000) - FIT_EPOCH_S; }

function createFitWriter() {
  const bytes = [];
  const locals = {};
  let nextLocal = 0;
  const u8 = (v) => bytes.push(v & 0xFF);
  const put = (v, size) => { for (let i = 0; i < size; i++) u8(Math.floor(v / Math.pow(256, i))); };
  function define(name) {
    const m = FIT_MSG[name];
    const local = nextLocal++;
    locals[name] = local;
    u8(0x40 | local); u8(0); u8(0);   // Definition, reserviert, little endian
    put(m.num, 2); u8(m.fields.length);
    for (const [num, type, size] of m.fields) { u8(num); u8(size || FIT_TYPES[type][1]); u8(FIT_TYPES[type][0]); }
  }
  function write(name, values) {
    if (!(name in locals)) define(name);
    u8(locals[name]);
    for (const [num, type, size] of FIT_MSG[name].fields) {
      const [, sz, invalid] = FIT_TYPES[type];
      const v = values[num];
      if (type === 'string') {
        const str = String(v || '');
        for (let i = 0; i < size; i++) u8(i < size - 1 && i < str.length ? (str.charCodeAt(i) < 128 ? str.charCodeAt(i) : 63) : 0);
      } else if (v === null || v === undefined || !Number.isFinite(v)) put(invalid, sz);
      else put(Math.max(0, Math.min(invalid === 0 ? 0xFFFFFFFE : invalid - 1, Math.round(v))), sz);
    }
  }
  function finish() {
    const header = [14, 0x20, 0x54, 0x08];  // Headergrösse, Protokoll 2.0, Profil 21.32
    const n = bytes.length;
    header.push(n & 0xFF, (n >> 8) & 0xFF, (n >> 16) & 0xFF, (n >>> 24) & 0xFF, 0x2E, 0x46, 0x49, 0x54);
    const hcrc = fitCrcOf(header);
    header.push(hcrc & 0xFF, hcrc >> 8);
    const all = new Uint8Array(14 + n + 2);
    all.set(header, 0);
    all.set(bytes, 14);
    const crc = fitCrcOf(all, 0, 14 + n);
    all[14 + n] = crc & 0xFF; all[15 + n] = crc >> 8;
    return all;
  }
  return { write, finish };
}

// ride: { start (ms), track, ftp }
function buildFitFile(ride) {
  const tr = ride.track;
  const n = trackLength(tr);
  if (!n) throw new Error('Keine Messwerte aufgezeichnet.');
  const a = analyzeTrack(tr, ride.ftp || 0, null);
  const ts = (i) => fitTime(tr.start + tr.t[i] * 1000);
  const startT = fitTime(tr.start);
  const endT = ts(n - 1);
  const w = createFitWriter();
  w.write('file_id', { 0: 4, 1: 255, 2: 1, 3: 20261226, 4: startT, 8: 'Velotrainer' });
  w.write('event', { 253: startT, 0: 0, 1: 0, 4: 0 });   // Timer Start
  for (let i = 0; i < n; i++) {
    if (i > 0 && tr.t[i] - tr.t[i - 1] > PAUSE_GAP_S) {
      w.write('event', { 253: ts(i - 1), 0: 0, 1: 4, 4: 0 });  // Pause (stop_all)
      w.write('event', { 253: ts(i), 0: 0, 1: 0, 4: 0 });      // weiter
    }
    const alt = tr.a[i];
    w.write('record', {
      253: ts(i), 5: tr.d[i] * 100, 6: (tr.s[i] / 36) * 1000, 7: tr.p[i], 4: Math.min(254, tr.c[i]),
      2: alt === null || alt === undefined ? null : (alt / 10 + 500) * 5,
    });
  }
  w.write('event', { 253: endT, 0: 0, 1: 4, 4: 0 });       // Timer Stopp
  const elapsedMs = (endT - startT + 1) * 1000;
  const timerMs = n * 1000;
  const kcal = a.kJ;  // bei ~24 % Wirkungsgrad entspricht 1 kJ Arbeit etwa 1 kcal
  const common = {
    253: endT, 2: startT, 7: elapsedMs, 8: timerMs, 9: a.distance * 100, 11: kcal,
  };
  w.write('lap', {
    ...common, 13: (a.avgSpeed / 3.6) * 1000, 14: (a.maxSpeed / 3.6) * 1000, 17: a.avgCadence, 18: Math.min(254, a.maxCadence),
    19: a.avgPower, 20: a.maxPower, 21: a.ascent || null, 33: a.np, 254: 0, 0: 9, 1: 1, 24: 0, 25: 2, 39: 6,
  });
  w.write('session', {
    ...common, 14: (a.avgSpeed / 3.6) * 1000, 15: (a.maxSpeed / 3.6) * 1000, 18: a.avgCadence, 19: Math.min(254, a.maxCadence),
    20: a.avgPower, 21: a.maxPower, 22: a.ascent || null, 25: 0, 26: 1, 34: a.np,
    35: ride.ftp ? a.tss * 10 : null, 36: ride.ftp ? a.intensity * 1000 : null, 45: ride.ftp || null, 254: 0,
    0: 8, 1: 1, 5: 2, 6: 6, 28: 0,
  });
  const tzOffsetS = -new Date(tr.start).getTimezoneOffset() * 60;
  w.write('activity', { 253: endT, 0: timerMs, 5: endT + tzOffsetS, 1: 1, 2: 0, 3: 26, 4: 1 });
  return w.finish();
}

function fitFileName(ride) {
  const d = new Date(ride.start);
  const pad = (x) => String(x).padStart(2, '0');
  const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
  const name = String(ride.name || 'Fahrt').replace(/[^A-Za-z0-9ÄÖÜäöüéèàç .\-_]/g, '').trim().slice(0, 40);
  return `Velotrainer ${base} ${name}.fit`.replace(/\s+/g, ' ');
}

// ---------------------------------------------------------------------------
// Speicher im Browser (IndexedDB), Fahrten bleiben auf dem Gerät
// ---------------------------------------------------------------------------
const RIDE_DB = 'velotrainer';
const RIDE_STORE = 'rides';
const RIDE_KEEP = 300;
let rideDbPromise = null;

function rideDbOpen() {
  if (rideDbPromise) return rideDbPromise;
  rideDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB fehlt')); return; }
    const req = indexedDB.open(RIDE_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RIDE_STORE)) db.createObjectStore(RIDE_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB nicht verfügbar'));
  });
  rideDbPromise.catch(() => { rideDbPromise = null; });
  return rideDbPromise;
}

function rideDbRequest(mode, fn) {
  return rideDbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(RIDE_STORE, mode);
    const req = fn(tx.objectStore(RIDE_STORE));
    let result;
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('abgebrochen'));
  }));
}
function rideDbPut(ride) { return rideDbRequest('readwrite', (s) => s.put(ride)); }
function rideDbGet(id) { return rideDbRequest('readonly', (s) => s.get(id)); }
function rideDbDelete(id) { return rideDbRequest('readwrite', (s) => s.delete(id)); }
function rideDbKeys() { return rideDbRequest('readonly', (s) => s.getAllKeys()); }
async function rideDbPrune(keep = RIDE_KEEP) {
  const keys = (await rideDbKeys()).filter((k) => k !== 'draft').sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - keep))) await rideDbDelete(k);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    trackNew, trackPush, trackLength, trackHasAlt, trackSegments, rollingBest, normalizedPower, analyzeTrack,
    downsample, fitCrcOf, fitTime, buildFitFile, fitFileName, FIT_EPOCH_S, BEST_WINDOWS,
  };
}
