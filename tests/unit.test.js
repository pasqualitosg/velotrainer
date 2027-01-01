'use strict';
// Unit-Tests (ohne Browser). Start: node tests/unit.test.js        → Beta
//                                   node tests/unit.test.js haupt  → Hauptversion
const APP = process.argv[2] === 'haupt' ? '..' : '../beta';
const assert = require('node:assert/strict');
const f = require(`${APP}/ftms.js`);
const w = require(`${APP}/workouts.js`);
const g = require(`${APP}/game.js`);
const c = require(`${APP}/climbs.js`);
global.haversine = c.haversine;            // streetview.js nutzt haversine aus climbs.js
const sv = require(`${APP}/streetview.js`);
const rd = require(`${APP}/rides.js`);
const wr = require(`${APP}/worlds.js`);
const { WORLD_SCENES } = require(`${APP}/worldscenes.js`);
const fs = require('node:fs');
const path = require('node:path');

let passed = 0;
const pending = [];
function test(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') {
      pending.push(r.then(() => { passed++; }, (err) => { console.error(`✗ ${name}\n  ${err.message}`); process.exitCode = 1; }));
    } else passed++;
  } catch (err) { console.error(`✗ ${name}\n  ${err.message}`); process.exitCode = 1; }
}
const dv = (...bytes) => new DataView(Uint8Array.from(bytes).buffer);
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

// --- FTMS ---------------------------------------------------------------------
test('Indoor Bike Data wie vom Flux 2 (Flags 0x0044)', () => {
  const d = f.parseIndoorBikeData(dv(0x44, 0x00, 0x12, 0x07, 0x5c, 0x00, 0x43, 0x00));
  near(d.speed, 18.1); assert.equal(d.cadence, 46); assert.equal(d.power, 67);
});
test('Simulation: Steigung 5.3 %, Crr 0.004, Cw 0.51', () => {
  assert.equal(f.toHex(f.buildSimulation({ grade: 5.3 })), '11 00 00 12 02 28 33');
});
test('Simulation: negative Steigung', () => {
  const b = f.buildSimulation({ grade: -2.5 });
  assert.equal(new DataView(b.buffer).getInt16(3, true), -250);
});
test('Gewichtskorrektur 90 kg statt 85 kg', () => {
  near(f.effectiveGrade(8.5, { totalMass: 90, trainerMass: 85 }), 9);
});
test('Schwierigkeit 50 % halbiert nur bergauf', () => {
  near(f.effectiveGrade(10, { difficulty: 50 }), 5);
  near(f.effectiveGrade(-4, { difficulty: 50 }), -4);
});
test('Gesendete Steigung ist begrenzt', () => {
  assert.equal(f.effectiveGrade(16, { totalMass: 150, trainerMass: 85 }), 20);
  assert.equal(f.clampGrade(30), 16); assert.equal(f.clampGrade(-30), -10);
});
test('Spin Down Befehl und Antwort', () => {
  assert.equal(f.toHex(f.buildSpinDown()), '13 01');
  const r = f.parseControlPointResponse(dv(0x80, 0x13, 0x01, 0x10, 0x0e, 0x60, 0x0f));
  assert.ok(r.ok); near(r.spinDownLow, 36); near(r.spinDownHigh, 39.36);
});
test('Workout-Obergrenze 700 W, frei 400 W', () => {
  assert.equal(f.clampTarget(650, { min: 0, max: 800, increment: 1 }), 400);
  assert.equal(f.clampTarget(650, { min: 0, max: 800, increment: 1 }, 700), 650);
});
test('Physik: Leistung und Tempo passen zusammen', () => {
  const v = f.speedForPower(250, 5, 90);
  near(f.powerForSpeed(v, 5, 90), 250, 0.01);
  assert.ok(f.speedForPower(250, 8, 90) < f.speedForPower(250, 0, 90));
});

// --- Workouts -------------------------------------------------------------------
test('Zonen', () => {
  assert.equal(w.zoneFor(0.5).id, 1); assert.equal(w.zoneFor(0.9).id, 4);
  assert.equal(w.zoneFor(1.0).id, 4); assert.equal(w.zoneFor(2).id, 7);
});
test('Bibliothek: alle Workouts gültig', () => {
  for (const wo of w.LIBRARY) {
    assert.ok(wo.segments.length > 0, wo.id);
    for (const s of wo.segments) assert.ok(s.duration > 0, `${wo.id} Dauer`);
  }
  assert.equal(w.workoutDuration(w.LIBRARY.find((x) => x.id === 'sweetspot-3x10')), 600 + 3 * 900 + 300);
});
test('Rampe: Zielwatt in der Mitte', () => {
  const seg = { kind: 'ramp', duration: 100, from: 0.5, to: 1.0, unit: 'ftp' };
  assert.equal(w.segmentWatts(seg, 50, 200), 150);
  assert.equal(w.segmentWatts({ kind: 'free', duration: 10 }, 5, 200), null);
});
test('segmentAt findet Abschnitte und das Ende', () => {
  const wo = { segments: [{ kind: 'steady', duration: 60, from: 0.5 }, { kind: 'steady', duration: 30, from: 1 }] };
  assert.equal(w.segmentAt(wo, 0).index, 0); assert.equal(w.segmentAt(wo, 60).index, 1);
  assert.equal(w.segmentAt(wo, 89).remaining, 1); assert.equal(w.segmentAt(wo, 90), null);
});
test('.zwo-Import mit allen üblichen Elementen', () => {
  const xml = `<?xml version="1.0"?>
  <workout_file><author>x</author><name>Test &amp; Spass</name><description>Beschreibung</description>
  <sportType>bike</sportType><tags/>
  <workout>
    <Warmup Duration="600" PowerLow="0.25" PowerHigh="0.75"/>
    <SteadyState Duration="300" Power="0.88" Cadence="90">
      <textevent timeoffset="10" message="Los geht's"/>
    </SteadyState>
    <IntervalsT Repeat="3" OnDuration="60" OffDuration="120" OnPower="1.2" OffPower="0.5"/>
    <FreeRide Duration="120" FlatRoad="1"/>
    <Cooldown Duration="300" PowerLow="0.7" PowerHigh="0.3"/>
  </workout></workout_file>`;
  const wo = w.parseZwo(xml, 'datei.zwo');
  assert.equal(wo.name, 'Test & Spass');
  assert.equal(wo.segments.length, 1 + 1 + 6 + 1 + 1);
  assert.equal(wo.segments[1].cadence, 90);
  assert.equal(wo.segments[1].texts[0].message, "Los geht's");
  assert.equal(wo.segments[0].kind, 'ramp'); assert.equal(wo.segments[8].kind, 'free');
  assert.equal(w.workoutDuration(wo), 600 + 300 + 3 * 180 + 120 + 300);
});
test('.zwo-Import: Fehler bei falscher Datei', () => {
  assert.throws(() => w.parseZwo('<html></html>'), /keine \.zwo/);
  assert.throws(() => w.parseZwo('<workout_file><workout></workout></workout_file>'), /keine Trainingsabschnitte/);
});
test('Rampentest: FTP = 75 % der besten Minute', () => {
  const values = [...Array(300).fill(100), ...Array(60).fill(300), ...Array(30).fill(320), ...Array(20).fill(50)];
  const r = w.ftpFromRamp(values);
  assert.ok(r.best1min >= 300 && r.best1min <= 310);
  assert.equal(r.ftp, Math.round((r.best1min * 0.75) / 5) * 5);
});
test('Treffgenauigkeit und Sterne', () => {
  const s = [];
  for (let i = 0; i < 100; i++) s.push({ target: 200, power: i < 5 ? 50 : 205 });
  assert.equal(w.accuracy(s), 1);
  assert.equal(w.starsFor(1, true), 3); assert.equal(w.starsFor(0.8, true), 2);
  assert.equal(w.starsFor(1, false), 0);
});
test('Belastung (TSS) plausibel', () => {
  const one = { segments: [{ kind: 'steady', duration: 3600, from: 1, to: 1, unit: 'ftp' }] };
  assert.equal(w.estimateLoad(one).tss, 100);
});

// --- Spiel -----------------------------------------------------------------------
test('Höhenmeter aus Arbeit', () => {
  near(g.hmFromWork(9.81 * 90 / 1000 * 100, 90), 100, 1e-9);
});
test('Stufen: Start, Pass-Wechsel, Ende', () => {
  assert.equal(g.levelInfo(0).level, 1);
  assert.equal(g.levelInfo(1007).pass.name, 'Brünigpass');
  assert.equal(g.levelInfo(1008).level, 2);
  const total = g.PASSES.reduce((a, p) => a + p.alt, 0);
  assert.ok(g.levelInfo(total + 5).done);
});
test('ISO-Wochen und Vorwoche über den Jahreswechsel', () => {
  assert.equal(g.isoWeekKey(new Date(2026, 11, 26)), '2026-W52');
  assert.equal(g.isoWeekKey(new Date(2027, 0, 1)), '2026-W53');
  assert.equal(g.previousWeekKey('2027-W01'), '2026-W53');
  assert.equal(g.previousWeekKey('2026-W10'), '2026-W09');
});
test('Wochenserie', () => {
  const now = new Date(2026, 11, 26);
  const weeks = { '2026-W52': 30, '2026-W51': 130, '2026-W50': 125, '2026-W48': 200 };
  assert.equal(g.weekStreak(weeks, 120, now), 2);
  weeks['2026-W52'] = 121;
  assert.equal(g.weekStreak(weeks, 120, now), 3);
});
test('Fahrt auswerten: Abzeichen und Bonus', () => {
  const ride = { seconds: 1900, kJ: 400, km: 15, maxPower: 520, steepSeconds: 0, cadence95Seconds: 0,
    startHour: 18, avgPower: 210, workout: { completed: true, stars: 3, name: 'X' } };
  const r = g.evaluateRide(g.newProfile(), ride, { mass: 90, now: new Date(2026, 11, 26, 18) });
  const ids = r.newBadges.map((b) => b.id);
  for (const id of ['erste-fahrt', 'halbe-stunde', 'erstes-workout', 'volltreffer', 'sprinter']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('stundenfahrt'));
  near(r.bonusHm, r.baseHm * 0.2, 1e-9);
  const again = g.evaluateRide(r.profile, ride, { mass: 90, now: new Date(2026, 11, 27) });
  assert.equal(again.newBadges.length, 0);
  assert.equal(again.profile.rides, 2);
});

// --- Pässe --------------------------------------------------------------------------
test('Mindestens 10 Pässe mit allen Eckdaten', () => {
  assert.ok(c.CLIMB_DATA.length >= 10);
  for (const d of c.CLIMB_DATA) {
    assert.ok(d.lengthKm > 0 && d.gain > 0 && d.max >= d.avg, d.id);
    near(d.summitAlt - d.startAlt, d.gain, 40);
  }
  const levels = new Set(c.CLIMB_DATA.map(c.difficultyLevel));
  assert.ok(levels.size >= 4, 'verschiedene Schwierigkeiten');
});
test('Angenähertes Profil trifft Länge und Höhenmeter', () => {
  for (const d of c.CLIMB_DATA) {
    const x = c.climbWithProfile(d);
    near(x.profile.length, d.lengthKm * 1000, 1);
    assert.ok(Math.abs(x.stats.gain - d.gain) <= d.gain * 0.02, `${d.id}: ${x.stats.gain} statt ${d.gain}`);
    assert.ok(x.stats.max <= d.max + 0.01, `${d.id} max`);
  }
});
test('Höhe und Steigung an einer Position', () => {
  const k = c.climbWithProfile(c.CLIMB_DATA.find((x) => x.id === 'klausen-linthal'));
  near(c.altAt(k.profile, 0), 662, 0.01);
  near(c.altAt(k.profile, k.profile.length), 1948, 1);
  assert.ok(c.gradeAt(k.profile, 11000) < 3, 'Urnerboden ist flach');
  assert.ok(c.gradeAt(k.profile, 16000) > 6, 'Wand unter dem Clariden ist steil');
});
test('Kopfsteinpflaster an der Tremola', () => {
  const t = c.CLIMB_DATA.find((x) => x.id === 'gotthard-airolo');
  assert.ok(!c.isCobbled(t, 3000)); assert.ok(c.isCobbled(t, 8000));
});
test('GPX: Profil aus echten Höhen', () => {
  let pts = '';
  for (let i = 0; i <= 200; i++) {
    const lat = 46.9 + i * 0.0002;            // ca. 22 m pro Schritt → 4.4 km
    const ele = 600 + i * 22 * 0.07;         // 7 %
    pts += `<trkpt lat="${lat.toFixed(6)}" lon="9.0"><ele>${ele.toFixed(1)}</ele></trkpt>`;
  }
  const xml = `<?xml version="1.0"?><gpx version="1.1"><trk><name>Test-Anstieg</name><trkseg>${pts}</trkseg></trk></gpx>`;
  const t = c.parseGpx(xml);
  assert.equal(t.name, 'Test-Anstieg');
  const { profile, route } = c.profileFromTrack(t.pts);
  const st = c.profileStats(profile);
  assert.ok(Math.abs(st.lengthKm - 4.4) < 0.15, `Länge ${st.lengthKm}`);
  assert.ok(Math.abs(st.avg - 7) < 0.3, `Ø ${st.avg}`);
  assert.ok(route.length > 10);
});
test('GPX ohne Höhen wird abgelehnt', () => {
  assert.throws(() => c.parseGpx('<gpx><trk><trkseg><trkpt lat="1" lon="2"/><trkpt lat="1.1" lon="2"/></trkseg></trk></gpx>'), /keine Höhendaten/);
  assert.throws(() => c.parseGpx('<html/>'), /keine GPX/);
});
test('Pass bezwungen: Bestzeit und Abzeichen', () => {
  const ride = { seconds: 4000, kJ: 800, km: 22, maxPower: 300, steepSeconds: 900, cadence95Seconds: 0, startHour: 9,
    climb: { id: 'klausen-linthal', name: 'Klausenpass', completed: true, seconds: 3900 } };
  const r1 = g.evaluateRide(g.newProfile(), ride, { mass: 90 });
  assert.ok(r1.newBadges.some((b) => b.id === 'erster-pass'));
  assert.ok(r1.newBadges.some((b) => b.id === 'bergziege'));
  assert.equal(r1.profile.climbs['klausen-linthal'].best, 3900);
  const r2 = g.evaluateRide(r1.profile, { ...ride, climb: { ...ride.climb, seconds: 3700 } }, { mass: 90 });
  assert.ok(r2.climbResult.newBest); assert.equal(r2.profile.climbs['klausen-linthal'].best, 3700);
});

// --- Echte Strecke, Medaillen, Street View ---------------------------------------------
test('Strecke gleichmässig abtasten', () => {
  const r = c.resampleRoute([[46.9, 9], [46.91, 9], [46.91, 9.01]], 50);
  assert.ok(Math.abs(r.total - 1872) < 5);
  for (let i = 1; i < r.points.length - 1; i++) near(r.points[i].d - r.points[i - 1].d, 50, 0.01);
});
test('Ortssuche: nur Treffer in der Nähe', () => {
  const exp = { lat: 46.8685, lon: 8.8555 };
  assert.ok(c.pickGeoResult([{ lat: '47.5', lon: '8.5' }], exp).fallback);
  const hit = c.pickGeoResult([{ lat: '47.5', lon: '8.5' }, { lat: '46.869', lon: '8.856', display_name: 'Klausenpass' }], exp);
  assert.ok(!hit.fallback && hit.name === 'Klausenpass');
});
test('Alle Pässe haben Start- und Gipfelkoordinaten', () => {
  for (const d of c.CLIMB_DATA) {
    assert.ok(d.geo && d.geo.start.q && d.geo.summit.q, d.id);
    const air = c.haversine(d.geo.start.lat, d.geo.start.lon, d.geo.summit.lat, d.geo.summit.lon) / 1000;
    assert.ok(air > 1.5 && air < d.lengthKm * 1.05, `${d.id}: Luftlinie ${air.toFixed(1)} km`);
  }
});
test('Echte Strecke laden (mit nachgebildeten Diensten)', async () => {
  const k = c.CLIMB_DATA.find((x) => x.id === 'klausen-linthal');
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes('nominatim')) {
      const q = decodeURIComponent(url.split('q=')[1]);
      const p = q === 'Linthal' ? k.geo.start : k.geo.summit;
      return { ok: true, json: async () => [{ lat: String(p.lat), lon: String(p.lon), display_name: q }] };
    }
    if (url.includes('routed-bike')) {
      const pts = [];
      for (let i = 0; i <= 200; i++) {
        const f = i / 200;
        pts.push([k.geo.start.lon + (k.geo.summit.lon - k.geo.start.lon) * f + Math.sin(f * 40) * 0.01, k.geo.start.lat + (k.geo.summit.lat - k.geo.start.lat) * f]);
      }
      return { ok: true, json: async () => ({ code: 'Ok', routes: [{ distance: 22000, geometry: { coordinates: pts } }] }) };
    }
    if (url.includes('open-meteo')) {
      const lats = url.split('latitude=')[1].split('&')[0].split(',').map(Number);
      const ele = lats.map((la) => 662 + ((k.geo.start.lat - la) / (k.geo.start.lat - k.geo.summit.lat)) * 1286);
      return { ok: true, json: async () => ({ elevation: ele }) };
    }
    return { ok: false, status: 404 };
  };
  const orig = setTimeout;
  global.setTimeout = (fn) => orig(fn, 0); // Wartezeit für Nominatim im Test überspringen
  try {
    const res = await c.loadRealRoute(k, fakeFetch);
    const st = c.profileStats(res.profile);
    assert.ok(st.lengthKm > 10, `Länge ${st.lengthKm}`);
    assert.ok(Math.abs(st.summitAlt - 1948) < 30, `Gipfel ${st.summitAlt}`);
    assert.ok(res.route.length > 100);
    assert.ok(calls.some((u) => u.includes('routed-bike')) && calls.filter((u) => u.includes('open-meteo')).length >= 2);
  } finally { global.setTimeout = orig; }
});
test('Medaillen: Gold schneller als Bronze, Zuordnung', () => {
  const k = c.climbWithProfile(c.CLIMB_DATA.find((x) => x.id === 'bruenig-meiringen'));
  const t = c.medalTimes(k, 200, 90);
  assert.ok(t[0].seconds < t[1].seconds && t[1].seconds < t[2].seconds);
  assert.equal(c.medalFor(t[0].seconds - 1, t).id, 'gold');
  assert.equal(c.medalFor(t[2].seconds - 1, t).id, 'bronze');
  assert.equal(c.medalFor(t[2].seconds + 60, t), null);
  near(c.paceTimeAt(k, k.profile.length, 200 * 0.85, 90), t[0].seconds, 1);
});
test('Street View: Blickrichtung und Bild-URL', () => {
  near(sv.svBearing(46.9, 9, 47.0, 9), 0, 0.01);
  near(sv.svBearing(46.9, 9, 46.9, 9.1), 90, 0.1);
  const pts = sv.svPrepareRoute([[46.9, 9], [46.91, 9], [46.91, 9.01]], 2000);
  near(pts[pts.length - 1].d, 2000, 0.01);
  const f = sv.svFrameUrl(pts, 100, 'KEY123', { grade: 8 });
  assert.ok(f.url.startsWith('https://maps.googleapis.com/maps/api/streetview?'));
  assert.ok(f.url.includes('key=KEY123') && f.url.includes('return_error_code=true') && f.url.includes('source=outdoor'));
  near(f.heading, 0, 1);
});

// --- Fahrten: Aufzeichnung, Auswertung, FIT --------------------------------
function sampleTrack() {
  const tr = rd.trackNew(Date.UTC(2026, 11, 28, 16, 0, 0));
  let d = 0;
  for (let t = 0; t < 1500; t++) {
    if (t >= 600 && t < 700) continue;           // 100 s Pause
    const p = t < 300 ? 150 : t < 900 ? 250 : 180;
    d += 9;
    rd.trackPush(tr, { t, power: p, cadence: 90, speed: 32.4, dist: d, alt: t >= 900 ? 500 + (t - 900) * 0.1 : null });
  }
  return tr;
}
test('Spur: gleiche Sekunde ersetzt, Pause erkannt', () => {
  const tr = rd.trackNew(0);
  rd.trackPush(tr, { t: 0, power: 100 }); rd.trackPush(tr, { t: 0.2, power: 120 }); rd.trackPush(tr, { t: 1, power: 130 });
  rd.trackPush(tr, { t: 0.4, power: 999 });  // Rückwärts: ignoriert
  rd.trackPush(tr, { t: 9, power: 140 });
  assert.deepEqual(tr.p, [120, 130, 140]);
  assert.equal(rd.trackSegments(tr).length, 2);
});
test('Auswertung: Mittel, NP, Bestwerte, Zonen, Aufstieg', () => {
  const a = rd.analyzeTrack(sampleTrack(), 200, w.ZONES);
  assert.equal(a.seconds, 1400);
  assert.equal(a.pauses, 1);
  near(a.avgPower, (300 * 150 + 300 * 250 + 200 * 250 + 600 * 180) / 1400, 1e-9);
  assert.ok(a.np > a.avgPower && a.np < 250);
  assert.equal(a.best[0].watts, 250);
  near(a.best[3].watts, (100 * 150 + 500 * 250 + 600 * 180) / 1200);
  assert.equal(a.zones.reduce((x, z) => x + z.seconds, 0), 1400);
  assert.equal(a.zones[2].seconds, 300);   // 150 W = 75 % FTP → Zone 3 (Grenze gehört nach oben)
  near(a.ascent, 59.9, 1.1);
  assert.ok(a.tss > 0 && a.intensity > 0.9);
});
test('FIT: Kopf, Länge und Prüfsumme stimmen', () => {
  const tr = sampleTrack();
  const b = rd.buildFitFile({ start: tr.start, track: tr, ftp: 200 });
  assert.equal(b[0], 14);
  assert.equal(String.fromCharCode(b[8], b[9], b[10], b[11]), '.FIT');
  const size = b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24);
  assert.equal(b.length, 14 + size + 2);
  assert.equal(rd.fitCrcOf(b, 0, 12), b[12] | (b[13] << 8));
  assert.equal(rd.fitCrcOf(b), 0);   // CRC über alles inkl. Prüfsumme = 0
  assert.equal(rd.fitTime(Date.UTC(1989, 11, 31) + 1000), 1);
  assert.throws(() => rd.buildFitFile({ start: 0, track: rd.trackNew(0) }));
  assert.ok(rd.fitFileName({ start: tr.start, name: 'Klausenpass (Linthal)' }).endsWith('Klausenpass Linthal.fit'));
});
test('Verdichten für Diagramme', () => {
  assert.deepEqual(rd.downsample([1, 2, 3, 4], 2), [1.5, 3.5]);
  assert.deepEqual(rd.downsample([null, null, 4, 6], 2), [null, 5]);
});

// --- Weltreise ------------------------------------------------------------------
const worldSpeed = (watt, grade, crr) => f.speedForPower(watt, grade, 90, crr);
const TIMED_RIDES = wr.WORLD_RIDES.filter((r) => !r.real);   // Fahrten mit fester Dauer
const REAL_RIDES = wr.WORLD_RIDES.filter((r) => r.real);     // nachgebaute echte Strassen
test('Weltreise: zehn Fahrten mit 30, 45 und 60 Min., je leicht/mittel/schwer', () => {
  assert.equal(TIMED_RIDES.length, 10);
  assert.equal(REAL_RIDES.length, 2);
  for (const m of [30, 45, 60]) {
    const set = TIMED_RIDES.filter((r) => r.minutes === m);
    assert.deepEqual([...new Set(set.map((r) => r.level))].sort(), [1, 2, 3]);
    for (const r of set) assert.equal(r.segments.reduce((x, y) => x + y.duration, 0), m * 60, r.id);
    // «schwer» belastet mehr als «mittel», «mittel» mehr als «leicht»
    const load = (lv) => set.filter((r) => r.level === lv).map((r) => w.estimateLoad(r).tss);
    assert.ok(Math.max(...load(1)) < Math.min(...load(2)) && Math.max(...load(2)) < Math.min(...load(3)), `${m}: ${load(1)} / ${load(2)} / ${load(3)}`);
  }
  assert.equal(new Set(wr.WORLD_RIDES.map((r) => r.country)).size, 9);
});
test('Weltreise: Ein- und Ausrollen, vernünftige Zielwerte', () => {
  for (const r of TIMED_RIDES) {
    const first = r.segments[0]; const last = r.segments[r.segments.length - 1];
    assert.ok(first.from <= 0.55 && first.duration >= 240, r.id);
    assert.ok(last.to <= 0.5 && last.duration >= 180, r.id);
    for (const s of r.segments) assert.ok(s.from >= 0.35 && s.to <= 1.35 && s.cadence >= 70 && s.cadence <= 110, `${r.id} ${s.label}`);
  }
});
test('Weltreise: Stationen, Szenen, Bilder und Symbole vollständig', () => {
  const dir = path.join(__dirname, APP, 'worlds');
  for (const r of wr.WORLD_RIDES) {
    const sc = WORLD_SCENES[r.id];
    assert.ok(sc, r.id);
    assert.equal(r.chapters[0].at, 0);
    r.chapters.forEach((ch, i) => {
      assert.ok(sc.biomes[ch.biome], `${r.id}: ${ch.biome}`);
      if (i) assert.ok(ch.at > r.chapters[i - 1].at && ch.at < (r.estimate || r.minutes), `${r.id}: ${ch.name}`);
    });
    for (const m of [...r.tour, r.photo, ...r.says.map((x) => x[0])]) assert.ok(m >= 0 && m < (r.estimate || r.minutes), r.id);
    assert.ok(fs.existsSync(path.join(dir, `${r.id}.jpg`)), `Bild ${r.id}`);
    assert.ok(fs.existsSync(path.join(dir, `item-${r.item.kind}.png`)), `Symbol ${r.item.kind}`);
  }
});
test('Weltreise: alle Objekte der Landschaften lassen sich bauen', async () => {
  const THREE = await import(`${APP}/vendor/three.min.js`);
  const kit = require(`${APP}/worldkit.js`).createWorldKit(THREE);
  const used = new Set();
  for (const sc of Object.values(WORLD_SCENES)) {
    for (const b of Object.values(sc.biomes)) for (const o of [...(b.rows || []), ...(b.scatter || [])]) used.add(o.kind);
    for (const o of sc.marks || []) used.add(o.kind);
    for (const o of sc.actors || []) { if (o.geo) used.add(o.geo); for (const c of o.cars || []) used.add(c); if (o.kind === 'botti') for (const k of ['botteRoll', 'spinA', 'spinB', 'spinC']) used.add(k); }
    if (sc.borgo || sc.km) used.add('borgo');
  }
  for (const k of used) for (const lvl of [0, 1]) { const g = kit.geometry(k, lvl); assert.ok(g.attributes.position.count > 0, k); assert.ok(g.attributes.position.array.every(Number.isFinite), `${k}: ungültige Zahl`); }
  for (const r of wr.WORLD_RIDES) assert.ok(kit.items.includes(r.item.kind), r.item.kind);
});
test('Weltreise: mehrere Etappen in Italien zählen als ein Land', () => {
  const nine = Object.fromEntries(wr.WORLD_RIDES.filter((r) => r.id !== 'welt-nepal').map((r) => [r.id, { count: 1 }]));
  assert.equal(g.worldCountries({ world: nine }), 8);
  assert.equal(g.worldCountries({ world: { ...nine, 'welt-nepal': { count: 1 } } }), 9);
  assert.equal(g.worldCountries({}), 0);
});
test('Weltreise: Strecke läuft vorwärts und lässt sich umkehren', () => {
  for (const r of wr.WORLD_RIDES) {
    const rt = wr.buildWorldRoute(r, 200, worldSpeed);
    assert.equal(rt.T, r.real ? Math.round(r.estimate * 60) : r.minutes * 60);
    for (let i = 1; i <= rt.T; i++) if (!(rt.d[i] > rt.d[i - 1])) assert.fail(`${r.id} bei ${i} s`);
    for (const t of [0, 100.5, rt.T / 2, rt.T - 1]) near(wr.worldTimeAt(rt, wr.seriesAt(rt.d, t)), t, 0.01);
    assert.ok(Number.isFinite(rt.ascent) && rt.length > 5000);
  }
});
test('Weltreise: Sammelstücke nie direkt nach einem Zielwechsel', () => {
  for (const r of wr.WORLD_RIDES) {
    const items = wr.worldItems(r); const starts = []; let s = 0;
    for (const x of r.segments) { starts.push(s); s += x.duration; }
    assert.ok(items.length >= r.minutes * 1.5, r.id);
    items.forEach((it, i) => { if (i) assert.ok(it.t - items[i - 1].t >= 12); for (const st of starts) assert.ok(!(it.t >= st && it.t < st + 8), `${r.id} ${it.t}`); });
  }
});
test('Weltreise: Treffer nach Watt und Kadenz', () => {
  assert.ok(wr.worldHit(188, 200) && wr.worldHit(224, 200) && !wr.worldHit(170, 200));
  assert.ok(wr.worldHit(90, 80) && !wr.worldHit(95, 80));
  assert.ok(wr.worldHit(0, null));
  assert.ok(wr.worldCadenceHit(84, 90) && !wr.worldCadenceHit(80, 90) && wr.worldCadenceHit(50, 0));
});
test('Echte Strecke: Länge, Höhen und Steigungen wie in den Kartendaten', () => {
  const r = REAL_RIDES[0]; const R = wr.worldRealData(r); const { ride, route } = wr.worldPlan(r, 200, worldSpeed);
  near(route.length, 7218.7, 0.1);
  assert.equal(R.alt.length, R.head.length); assert.equal(R.alt.length, Math.floor(R.len / R.step) + 2);
  near(wr.realAlt(R, 0), 300, 5); near(wr.realAlt(R, R.len), 602.1, 0.2);          // Gracciano rund 302 m, Piazza Grande 602 m (amtliche Karte)
  assert.ok(route.ascent > 320 && route.ascent < 350, String(route.ascent));
  assert.ok(Math.max(...route.grade) < 15 && Math.min(...route.grade) > -8);
  near(((wr.realAlt(R, 4780) - wr.realAlt(R, 2780)) / 2000) * 100, 9.1, 0.4);       // Via di Torrita
  near(route.h[route.T] + ride.alt, 602.1, 0.2); near(route.up[route.T], route.ascent, 0.01);
  assert.equal(ride.segments.reduce((x, y) => x + y.duration, 0), route.T);
  // angezeigte Steigung passt zur Höhenänderung
  for (let x = 100; x < 7100; x += 250) near(wr.realGrade(R, x), ((wr.realAlt(R, x + 15) - wr.realAlt(R, x - 15)) / 30) * 100, 0.01);
});
test('Echte Strecke: vermessene Landschaft passt zur Strasse', () => {
  const base = path.join(__dirname, APP); const geo = require(path.join(base, 'geoview.js')); const { GEO_ROUTES } = require(path.join(base, 'georoutes.js'));
  for (const r of REAL_RIDES) {
    const way = GEO_ROUTES[r.geo]; const dirs = [...(way.base ? [way.base] : []), r.geo].map((n) => path.join(base, 'geo', n)); const R = wr.worldRealData(r);
    const data = geo.geoMerge(dirs.map((d) => JSON.parse(fs.readFileSync(path.join(d, 'data.json'), 'utf8'))), dirs); const S0 = data.start || 0;
    for (const [i, j, d] of data.tiles) assert.ok(fs.existsSync(path.join(d, `n_${i}_${j}.jpg`)), `${r.id} ${i}/${j}`);
    assert.equal(new Set(data.tiles.map(([i, j]) => `${i}/${j}`)).size, data.tiles.length);
    for (const d of dirs) for (const n of ['veg.bin', 'woods.bin']) assert.ok(fs.existsSync(path.join(d, n)), n);
    for (const n of ['dem.png', 'far.png', 'm_0_0.jpg', 'm_0_1.jpg', 'm_1_0.jpg', 'm_1_1.jpg']) assert.ok(fs.existsSync(path.join(dirs[0], n)), n);
    near(data.length - S0, R.len, 0.2); assert.equal(data.road.x.length, Math.floor((data.length - S0) / 2) + 1);
    const flat = (q) => new Float32Array(q.w * q.h).fill(300); const G = geo.createGeoGround({ name: r.geo, data, dem: flat(data.dem), far: flat(data.far) });
    for (let s = 0; s < R.len; s += 40) near(G.at(S0 + s).h, wr.realAlt(R, s), 0.6);          // gleiche Höhe in Bild und Trainer
    for (let s = S0 + 20; s < data.length - 20; s += 7) { const p = G.at(s); const q = G.nearRoad(p.e, p.n); near(q.s, s, 1.5); assert.ok(Math.abs(q.l) < 0.3); near(Math.hypot(p.te, p.tn), 1, 1e-6); }
    assert.ok(data.bld.length > 900);
    let close = 9; for (const b of data.bld) { if (b[0] === 9) continue; for (let k = 0; k < b[4]; k++) { const q = G.nearRoad(b[5][k * 2] / 10, b[5][k * 2 + 1] / 10); if (q && q.d < close) close = q.d; } }
    assert.ok(close > 1.6, `${r.id}: Haus ${close} m neben der Strassenmitte`);                    // kein Haus steht auf der Fahrbahn
    const veg = geo.geoVeg(dirs.map((d) => { const b = fs.readFileSync(path.join(d, 'veg.bin')); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); })); assert.ok(veg.trees.n > 10000 && veg.trees.x.length === veg.trees.n && veg.vines.y.length === veg.vines.n);
    for (const [a, b] of [...way.walls, ...way.posts, ...way.lamps]) assert.ok(a < b && a >= S0 && b < data.length, `${r.id} ${a}`);
  }
});
test('Echte Strecken nach Montepulciano: das Schlussstück ist gleich', () => {
  const [A, B] = REAL_RIDES.map((r) => wr.worldRealData(r)); const off = B.len - A.len; near(off, 272, 0.1);
  for (let x = 4850; x < A.len; x += 50) near(wr.realAlt(A, x), wr.realAlt(B, x + off), 0.4);
  const r = REAL_RIDES[1]; const { route } = wr.worldPlan(r, 200, worldSpeed); near(route.length, 7490.7, 0.1); near(wr.realAlt(B, 0), 302, 1); assert.ok(route.ascent > 300 && route.ascent < 325, String(route.ascent));
  const end = (q) => q.stops.slice(-4).map((z) => z[1]); assert.deepEqual(end(REAL_RIDES[1]), end(REAL_RIDES[0]));
});
test('Echte Strecke: Fotostoffe, Bäume und Fahrer sind vollständig', () => {
  const dir = path.join(__dirname, APP, 'geo'); for (const n of ['himmel.webp', 'stoff.webp', 'stoff_n.webp', 'laub.webp', 'baum_fern.webp', 'baum_fern_n.webp', 'QUELLEN.md']) assert.ok(fs.statSync(path.join(dir, 'natur', n)).size > 500, n);
  for (const n of ['weit10.jpg', 'weit30.jpg']) assert.ok(fs.existsSync(path.join(dir, 'montepulciano', n)), n);
  const { geoPack } = require(path.join(__dirname, APP, 'geolight.js')); const read = (n) => { const b = fs.readFileSync(path.join(dir, 'natur', n)); return geoPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const T = read('baum.bin'); assert.equal(T.H.length, 16); for (const t of T.H) for (const [o, nv, ni] of t.L) { assert.ok(nv > 100 && ni % 3 === 0 && T.o + o + nv * 6 <= T.buf.byteLength, t.n); }
  const F = read('fahrer.bin'); for (const k of ['bike', 'wheel', 'crank', 'pedal', 'gear']) assert.ok(F.H.parts[k][4] > 100, k); const [,,,,, i, nv, ni] = F.H.body; const ix = new Uint16Array(F.buf, F.o + i, ni); assert.ok(ix.every((v) => v < nv));
});
test('Echte Strecke: mehr Leistung ist schneller, weniger Gewicht auch', () => {
  const r = REAL_RIDES[0]; const time = (ftp, kg) => wr.worldPlan(r, ftp, (p, q, c) => f.speedForPower(p, q, kg, c)).ride.estimate;
  assert.ok(time(250, 90) < time(200, 90) && time(200, 90) < time(150, 90) && time(200, 75) < time(200, 90));
  assert.ok(time(200, 90) > 30 && time(200, 90) < 45);
  const p1 = wr.worldPlan(r, 150, worldSpeed).ride; const p2 = wr.worldPlan(r, 300, worldSpeed).ride;
  p1.chapters.forEach((ch, i) => { assert.equal(ch.km, p2.chapters[i].km); if (i) assert.ok(ch.at > p2.chapters[i].at); });   // gleicher Ort, andere Zeit
});
test('Echte Strecke: Landschaft liegt am richtigen Kilometer, Profil für die Anzeige', () => {
  for (const x of REAL_RIDES) { const { route } = wr.worldPlan(x, 200, worldSpeed); const raw = WORLD_SCENES[x.id]; const sc = wr.worldSceneFor(raw, route); sc.marks.forEach((q, i) => near(wr.seriesAt(route.d, q.at * 60) / 1000, raw.marks[i].at, 0.002)); }
  const r = REAL_RIDES[0]; const { route } = wr.worldPlan(r, 200, worldSpeed);
  assert.equal(wr.worldSceneFor(WORLD_SCENES['welt-toskana'], route), WORLD_SCENES['welt-toskana']);
  const pr = wr.worldProfile(r); assert.equal(pr.pts.length, pr.grades.length + 1); near(c.altAt(pr, 4000), wr.realAlt(wr.worldRealData(r), 4000), 0.1);
});
test('Echte Strecke: im Steigungsmodus zählt genug Druck, Bestzeit wird behalten', () => {
  assert.ok(wr.worldSlopeHit(170, 200) && wr.worldSlopeHit(320, 200) && !wr.worldSlopeHit(160, 200) && wr.worldSlopeHit(0, null));
  const many = (p) => Array.from({ length: 60 }, () => ({ target: 200, power: p }));
  assert.equal(w.accuracy(many(300), 5, 0.1, 0.85), 1); assert.equal(w.accuracy(many(300)), 0); assert.equal(w.accuracy(many(160), 5, 0.1, 0.85), 0);
  let p = g.stampPassport({}, 'welt-gracciano', { items: 10, time: 2400 }); p = g.stampPassport(p, 'welt-gracciano', { items: 5, time: 2600 });
  assert.equal(p['welt-gracciano'].time, 2400); p = g.stampPassport(p, 'welt-gracciano', { items: 5 }); assert.equal(p['welt-gracciano'].time, 2400);
  assert.ok(!('time' in g.stampPassport({}, 'welt-toskana', { items: 3 })['welt-toskana']));
});
test('Weltreise: Reisepass und nächste Etappe', () => {
  assert.equal(wr.nextWorldRide({}).id, 'welt-toskana');
  const ride = (stars, items, gold) => ({ hm: 100, seconds: 1800, km: 12, kJ: 250, avgPower: 140, startHour: 10, workout: { id: 'welt-toskana', name: 'Italien', stars, completed: true, world: { items, itemsTotal: 49, gold } } });
  const a = g.evaluateRide(g.newProfile(), ride(3, 40, 12));
  const p1 = a.profile || a.p;
  assert.equal(p1.world['welt-toskana'].count, 1);
  assert.ok(p1.badges['erste-reise']);
  const p2 = (g.evaluateRide(p1, ride(1, 20, 30)).profile);
  assert.deepEqual([p2.world['welt-toskana'].count, p2.world['welt-toskana'].items, p2.world['welt-toskana'].gold, p2.world['welt-toskana'].stars], [2, 40, 30, 3]);
  assert.notEqual(wr.nextWorldRide(p2.world).id, 'welt-toskana');
  const all = Object.fromEntries(wr.WORLD_RIDES.map((r) => [r.id, { count: 1 }]));
  assert.equal(wr.nextWorldRide(all), null);
});
test('Versionsnummern überall gleich, alle Dateien im Offline-Speicher vorhanden', () => {
  const beta = path.join(__dirname, APP); const read = (n) => fs.readFileSync(path.join(beta, n), 'utf8');
  const v = read('app.js').match(/const APP_VERSION = (\d+)/)[1];
  const html = read('index.html');
  const used = [...html.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css))\?v=(\d+)"/g)];
  assert.ok(used.length >= 14);
  for (const m of used) assert.equal(m[2], v, m[1]);
  const sw = read('sw.js');
  assert.ok(new RegExp(`v${v}\\b`).test(sw.match(/CACHE = .*/)[0]));
  // Beta und Hauptversion brauchen getrennte Offline-Speicher, sonst löschen sie sich gegenseitig
  assert.equal(sw.match(/PREFIX = '([^']+)'/)[1], APP === '..' ? 'velotrainer-main-' : 'velotrainer-beta-');
  assert.equal(/Beta/.test(html), APP !== '..');
  for (const m of used) assert.ok(sw.includes(m[1]), `${m[1]} fehlt in sw.js`);
  for (const m of sw.match(/FILES = \[([\s\S]*?)\]/)[1].matchAll(/'\.\/([^'?]*)/g)) if (m[1]) assert.ok(fs.existsSync(path.join(beta, m[1])), m[1]);
});

Promise.all(pending).then(() => console.log(`${passed} Tests bestanden${process.exitCode ? ', es gibt Fehler' : ''}.`));
