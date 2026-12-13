'use strict';

// Muss bei jeder Änderung erhöht werden – gleiche Nummer wie ?v= in index.html
const APP_VERSION = 6;

// ---------------------------------------------------------------------------
// FTMS-Konstanten
// ---------------------------------------------------------------------------
const FTMS_SERVICE = 0x1826;           // Fitness Machine Service
const CYCLING_POWER_SERVICE = 0x1818;  // Cycling Power Service (für später)
const FTMS_FEATURE = 0x2acc;           // Fitness Machine Feature (read)
const INDOOR_BIKE_DATA = 0x2ad2;       // Indoor Bike Data (notify)
const SUPPORTED_RESISTANCE_RANGE = 0x2ad6; // Supported Resistance Level Range (read)
const SUPPORTED_POWER_RANGE = 0x2ad8;  // Supported Power Range (read)
const CONTROL_POINT = 0x2ad9;          // Fitness Machine Control Point (write + indicate)
const MACHINE_STATUS = 0x2ada;         // Fitness Machine Status (notify)

// Control-Point-Befehle (Op Codes)
const OP_REQUEST_CONTROL = 0x00;
const OP_SET_TARGET_POWER = 0x05;
const OP_START_RESUME = 0x07;
const OP_STOP_PAUSE = 0x08;
const OP_RESPONSE = 0x80;

const LOG_MAX_EVENTS = 1000; // Verbindung, Control Point, Status …
const LOG_MAX_DATA = 200;    // Messdaten-Pakete (Indoor Bike Data)
const ERG_MAX_WATT = 400;         // eigene Obergrenze, unabhängig vom Trainer
const ERG_DEFAULT_WATT = 100;
const CP_TIMEOUT_MS = 3000;       // Wartezeit auf Control-Point-Antwort
const TARGET_SEND_DELAY_MS = 300; // Knopfdrücke sammeln, dann einmal senden

// ---------------------------------------------------------------------------
// Parser: Indoor Bike Data (FTMS-Spezifikation, Kap. 4.9)
//
// Gibt nur die Felder zurück, die in DIESEM Paket enthalten sind. Der Trainer
// kann die Daten auf mehrere Pakete verteilen (More-Data-Bit); jedes Paket
// wird einzeln ausgewertet, fehlende Felder bleiben undefined.
// ---------------------------------------------------------------------------
function parseIndoorBikeData(dataView) {
  const result = {};
  let offset = 0;

  const need = (n) => {
    if (offset + n > dataView.byteLength) {
      throw new Error(`Paket zu kurz: brauche ${n} Byte ab Offset ${offset}, Länge ${dataView.byteLength}`);
    }
  };
  const u8  = () => { need(1); const v = dataView.getUint8(offset); offset += 1; return v; };
  const u16 = () => { need(2); const v = dataView.getUint16(offset, true); offset += 2; return v; };
  const s16 = () => { need(2); const v = dataView.getInt16(offset, true); offset += 2; return v; };
  const u24 = () => { need(3); const v = dataView.getUint16(offset, true) | (dataView.getUint8(offset + 2) << 16); offset += 3; return v; };

  const flags = u16();
  result.flags = flags;

  // Bit 0 "More Data" ist invertiert: 0 => Instantaneous Speed vorhanden
  if ((flags & 0x0001) === 0) result.speed = u16() * 0.01;          // km/h
  if (flags & 0x0002) result.avgSpeed = u16() * 0.01;               // km/h
  if (flags & 0x0004) result.cadence = u16() * 0.5;                 // 1/min
  if (flags & 0x0008) result.avgCadence = u16() * 0.5;              // 1/min
  if (flags & 0x0010) result.totalDistance = u24();                 // m
  if (flags & 0x0020) result.resistanceLevel = s16();               // einheitslos
  if (flags & 0x0040) result.power = s16();                         // W
  if (flags & 0x0080) result.avgPower = s16();                      // W
  if (flags & 0x0100) {                                             // Expended Energy
    result.totalEnergy = u16();                                     // kcal
    result.energyPerHour = u16();                                   // kcal/h
    result.energyPerMinute = u8();                                  // kcal/min
  }
  if (flags & 0x0200) result.heartRate = u8();                      // bpm
  if (flags & 0x0400) result.metabolicEquivalent = u8() * 0.1;      // MET
  if (flags & 0x0800) result.elapsedTime = u16();                   // s
  if (flags & 0x1000) result.remainingTime = u16();                 // s

  if (offset !== dataView.byteLength) {
    result.trailingBytes = dataView.byteLength - offset;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Parser: Fitness Machine Feature (0x2ACC) – zwei uint32-Bitfelder
// ---------------------------------------------------------------------------
const MACHINE_FEATURE_NAMES = [
  'Durchschnittstempo', 'Kadenz', 'Gesamtdistanz', 'Steigung', 'Höhengewinn', 'Pace',
  'Schrittzahl', 'Widerstandsstufe', 'Stride Count', 'Energieverbrauch', 'Herzfrequenz',
  'MET', 'Verstrichene Zeit', 'Restzeit', 'Leistungsmessung', 'Kraft/Leistung (Band)',
  'Benutzerdaten speichern',
];
const TARGET_SETTING_NAMES = [
  'Zieltempo', 'Zielsteigung', 'Zielwiderstand', 'Zielleistung (ERG)', 'Zielherzfrequenz',
  'Zielenergie', 'Zielschritte', 'Ziel-Strides', 'Zieldistanz', 'Zieltrainingszeit',
  'Zeit in 2 HF-Zonen', 'Zeit in 3 HF-Zonen', 'Zeit in 5 HF-Zonen',
  'Simulation (Steigung/Wind)', 'Radumfang', 'Spin Down', 'Zielkadenz',
];

function bitNames(value, names) {
  const out = [];
  for (let i = 0; i < 32; i++) {
    if ((value >>> i) & 1) out.push(names[i] || `Bit ${i}`);
  }
  return out;
}

function parseFitnessMachineFeature(dataView) {
  if (dataView.byteLength < 8) throw new Error(`Feature zu kurz (${dataView.byteLength} Byte)`);
  const features = dataView.getUint32(0, true);
  const targets = dataView.getUint32(4, true);
  return {
    features,
    targets,
    featureNames: bitNames(features, MACHINE_FEATURE_NAMES),
    targetNames: bitNames(targets, TARGET_SETTING_NAMES),
    powerTarget: Boolean(targets & (1 << 3)),
    resistanceTarget: Boolean(targets & (1 << 2)),
    simulation: Boolean(targets & (1 << 13)),
    spinDown: Boolean(targets & (1 << 15)),
  };
}

// ---------------------------------------------------------------------------
// Parser: Supported Power Range (0x2AD8) und Resistance Level Range (0x2AD6)
// ---------------------------------------------------------------------------
function parseSupportedPowerRange(dataView) {
  if (dataView.byteLength < 6) throw new Error(`Power Range zu kurz (${dataView.byteLength} Byte)`);
  return {
    min: dataView.getInt16(0, true),       // W
    max: dataView.getInt16(2, true),       // W
    increment: dataView.getUint16(4, true) // W
  };
}

function parseSupportedResistanceRange(dataView) {
  if (dataView.byteLength < 6) throw new Error(`Resistance Range zu kurz (${dataView.byteLength} Byte)`);
  return {
    min: dataView.getInt16(0, true) * 0.1,
    max: dataView.getInt16(2, true) * 0.1,
    increment: dataView.getUint16(4, true) * 0.1,
  };
}

// ---------------------------------------------------------------------------
// Control Point: Befehlsnamen, Ergebnis-Codes, Antwort-Parser
// ---------------------------------------------------------------------------
const CP_OP_NAMES = {
  0x00: 'Request Control',
  0x01: 'Reset',
  0x02: 'Set Target Speed',
  0x03: 'Set Target Inclination',
  0x04: 'Set Target Resistance Level',
  0x05: 'Set Target Power',
  0x06: 'Set Target Heart Rate',
  0x07: 'Start/Resume',
  0x08: 'Stop/Pause',
  0x09: 'Set Targeted Expended Energy',
  0x0a: 'Set Targeted Number of Steps',
  0x0b: 'Set Targeted Number of Strides',
  0x0c: 'Set Targeted Distance',
  0x0d: 'Set Targeted Training Time',
  0x0e: 'Set Targeted Time in Two HR Zones',
  0x0f: 'Set Targeted Time in Three HR Zones',
  0x10: 'Set Targeted Time in Five HR Zones',
  0x11: 'Set Indoor Bike Simulation Parameters',
  0x12: 'Set Wheel Circumference',
  0x13: 'Spin Down Control',
  0x14: 'Set Targeted Cadence',
};

const CP_RESULT_TEXT = {
  0x01: 'Erfolg',
  0x02: 'Befehl nicht unterstützt',
  0x03: 'Ungültiger Parameter',
  0x04: 'Ausführung fehlgeschlagen',
  0x05: 'Steuerung nicht erlaubt (erst Request Control)',
};

function hex2(n) { return '0x' + n.toString(16).padStart(2, '0'); }
function cpOpName(op) { return CP_OP_NAMES[op] || `Unbekannter Befehl ${hex2(op)}`; }
function cpResultText(code) { return CP_RESULT_TEXT[code] || `Unbekannter Code ${hex2(code)}`; }

function parseControlPointResponse(dataView) {
  if (dataView.byteLength < 3 || dataView.getUint8(0) !== OP_RESPONSE) {
    return { valid: false };
  }
  const requestOpCode = dataView.getUint8(1);
  const resultCode = dataView.getUint8(2);
  return {
    valid: true,
    requestOpCode,
    resultCode,
    requestName: cpOpName(requestOpCode),
    resultText: cpResultText(resultCode),
    ok: resultCode === 0x01,
    extraBytes: dataView.byteLength - 3,
  };
}

// Befehl "Set Target Power": Op Code 0x05 + sint16 Watt (little endian)
function buildSetTargetPower(watt) {
  const b = new Uint8Array(3);
  const dv = new DataView(b.buffer);
  dv.setUint8(0, OP_SET_TARGET_POWER);
  dv.setInt16(1, Math.round(watt), true);
  return b;
}

// ---------------------------------------------------------------------------
// Parser: Fitness Machine Status (0x2ADA) -> Klartext
// ---------------------------------------------------------------------------
function parseFitnessMachineStatus(dataView) {
  const len = dataView.byteLength;
  if (len < 1) return { opCode: undefined, text: 'Leere Statusmeldung' };
  const op = dataView.getUint8(0);
  const has = (o, n) => o + n <= len;
  const u8 = (o) => (has(o, 1) ? dataView.getUint8(o) : undefined);
  const u16 = (o) => (has(o, 2) ? dataView.getUint16(o, true) : undefined);
  const s16 = (o) => (has(o, 2) ? dataView.getInt16(o, true) : undefined);
  const fmt = (v, factor, digits, unit) =>
    (v === undefined ? '?' : (v * factor).toFixed(digits)) + (unit ? ` ${unit}` : '');

  let text;
  switch (op) {
    case 0x01: text = 'Reset'; break;
    case 0x02: {
      const p = u8(1);
      text = `Gestoppt/pausiert durch Benutzer (${p === 1 ? 'Stop' : p === 2 ? 'Pause' : `Param ${p}`})`;
      break;
    }
    case 0x03: text = 'Gestoppt durch Sicherheitsschlüssel'; break;
    case 0x04: text = 'Gestartet/fortgesetzt'; break;
    case 0x05: text = `Zieltempo geändert: ${fmt(u16(1), 0.01, 2, 'km/h')}`; break;
    case 0x06: text = `Zielsteigung geändert: ${fmt(s16(1), 0.1, 1, '%')}`; break;
    case 0x07: text = `Zielwiderstand geändert: ${fmt(u8(1), 0.1, 1)}`; break;
    case 0x08: text = `Zielleistung geändert: ${fmt(s16(1), 1, 0, 'W')}`; break;
    case 0x09: text = `Zielherzfrequenz geändert: ${fmt(u8(1), 1, 0, 'bpm')}`; break;
    case 0x0a: text = `Zielenergie geändert: ${fmt(u16(1), 1, 0, 'kcal')}`; break;
    case 0x12: {
      text = 'Simulationsparameter geändert: ' +
        `Wind ${fmt(s16(1), 0.001, 3, 'm/s')}, Steigung ${fmt(s16(3), 0.01, 2, '%')}, ` +
        `Crr ${fmt(u8(5), 0.0001, 4)}, Cw ${fmt(u8(6), 0.01, 2, 'kg/m')}`;
      break;
    }
    case 0x13: text = `Radumfang geändert: ${fmt(u16(1), 0.1, 1, 'mm')}`; break;
    case 0x14: {
      const s = u8(1);
      const names = { 1: 'angefordert', 2: 'erfolgreich', 3: 'Fehler', 4: 'Aufhören zu treten' };
      text = `Spin Down: ${names[s] || `Status ${s}`}`;
      break;
    }
    case 0x15: text = `Zielkadenz geändert: ${fmt(u16(1), 0.5, 1, 'U/min')}`; break;
    case 0xff: text = 'Steuerung verloren (Control Permission Lost)'; break;
    default:
      text = op >= 0x0b && op <= 0x11 ? `Zielvorgabe geändert (Op ${hex2(op)})` : `Unbekannte Meldung ${hex2(op)}`;
  }
  return { opCode: op, text };
}

// ---------------------------------------------------------------------------
// ERG: Zielwatt auf erlaubten Bereich begrenzen
// range = { min, max, increment } vom Trainer (oder null, wenn unbekannt)
// ---------------------------------------------------------------------------
function ergLimits(range) {
  let min = 0;
  let max = ERG_MAX_WATT;
  if (range) {
    min = Math.max(0, range.min);
    max = Math.min(ERG_MAX_WATT, range.max);
    if (max < min) max = min;
  }
  return { min, max };
}

function clampTarget(watt, range) {
  const { min, max } = ergLimits(range);
  let w = Math.min(max, Math.max(min, watt));
  const inc = range && range.increment > 1 ? range.increment : 1;
  w = min + Math.round((w - min) / inc) * inc;
  if (w > max) w -= inc;
  return Math.round(w);
}

// ---------------------------------------------------------------------------
// Log-Hilfen
// ---------------------------------------------------------------------------
// Feste Nachkommastellen je Feld (nach Auflösung laut FTMS), damit das Log
// einheitlich ist: speed=19.00 statt speed=19, cadence=46.0 statt cadence=46.
const LOG_DECIMALS = {
  speed: 2, avgSpeed: 2,          // 0.01 km/h
  cadence: 1, avgCadence: 1,      // 0.5 1/min
  metabolicEquivalent: 1,         // 0.1 MET
};

function formatLogValue(key, value) {
  const decimals = LOG_DECIMALS[key];
  return decimals !== undefined && typeof value === 'number' ? value.toFixed(decimals) : String(value);
}

function toHex(data) {
  const dv = data instanceof DataView ? data : new DataView(data.buffer, data.byteOffset, data.byteLength);
  const parts = [];
  for (let i = 0; i < dv.byteLength; i++) {
    parts.push(dv.getUint8(i).toString(16).padStart(2, '0'));
  }
  return parts.join(' ');
}

// Für Tests unter Node (im Browser ohne Wirkung)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseIndoorBikeData, parseFitnessMachineFeature, parseSupportedPowerRange,
    parseSupportedResistanceRange, parseControlPointResponse, parseFitnessMachineStatus,
    buildSetTargetPower, clampTarget, ergLimits, toHex, formatLogValue,
  };
}

// ---------------------------------------------------------------------------
// UI und Bluetooth (nur im Browser)
// ---------------------------------------------------------------------------
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const ui = {
    status: $('status'),
    connectBtn: $('connectBtn'),
    disconnectBtn: $('disconnectBtn'),
    demoBtn: $('demoBtn'),
    power: $('power'),
    cadence: $('cadence'),
    speed: $('speed'),
    log: $('log'),
    deviceInfo: $('deviceInfo'),
    clearLogBtn: $('clearLogBtn'),
    copyLogBtn: $('copyLogBtn'),
    shareLogBtn: $('shareLogBtn'),
    unsupported: $('unsupported'),
    ergState: $('ergState'),
    targetPower: $('targetPower'),
    ergMeasured: $('ergMeasured'),
    ergRange: $('ergRange'),
    ergStartBtn: $('ergStartBtn'),
    ergStopBtn: $('ergStopBtn'),
    stepBtns: document.querySelectorAll('[data-step]'),
  };

  // Sitzung: null | 'ble' | 'demo'
  let session = null;
  let device = null;
  let bikeDataChar = null;
  let statusChar = null;
  let cpChar = null;
  let userDisconnect = false;

  // ERG-Zustand
  let powerRange = null;     // { min, max, increment } vom Trainer
  let targetWatt = ERG_DEFAULT_WATT;
  let ergActive = false;
  let hasControl = false;
  let lastPower = null;      // zuletzt gemessene Watt
  let targetSendTimer = null;

  // Control-Point-Warteschlange: immer nur ein Befehl gleichzeitig
  let cpChain = Promise.resolve();
  let cpPending = null;      // { opCode, resolve, timer }

  function setStatus(text, kind) {
    ui.status.textContent = text;
    ui.status.className = `status status-${kind}`;
  }

  function setButtons() {
    const active = session !== null;
    ui.connectBtn.disabled = active || !navigator.bluetooth;
    ui.disconnectBtn.disabled = session !== 'ble';
    ui.demoBtn.disabled = session === 'ble';
    ui.demoBtn.textContent = session === 'demo' ? 'Demo beenden' : 'Demo';
    updateErgUi();
  }

  function resetMetrics() {
    ui.power.textContent = '--';
    ui.cadence.textContent = '--';
    ui.speed.textContent = '--';
    lastPower = null;
    updateErgUi();
  }

  // Uhrzeit mit Millisekunden, damit man aufgeteilte Pakete zeitlich zuordnen kann
  function timestamp() {
    const d = new Date();
    const pad = (n, l = 2) => String(n).padStart(l, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  }

  // Log in zwei Puffern: Ereignisse (Verbindung, Control Point, Status) bleiben
  // lange erhalten, Messdaten-Pakete nur die letzten LOG_MAX_DATA. Angezeigt
  // werden beide zeitlich gemischt (nach laufender Nummer).
  const logEvents = [];
  const logData = [];
  let logSeq = 0;
  let dataPackets = 0;
  let dataDuplicates = 0;
  let logRenderPending = false;

  function pushLimited(list, max, entry) {
    list.push(entry);
    if (list.length > max) list.splice(0, list.length - max);
  }

  function dataLine(e) {
    return `${e.time}  ${e.hex}  | ${e.text}` + (e.count > 1 ? `  (×${e.count})` : '');
  }

  function logLines() {
    const out = [];
    let i = 0;
    let j = 0;
    while (i < logEvents.length || j < logData.length) {
      if (j >= logData.length || (i < logEvents.length && logEvents[i].seq < logData[j].seq)) {
        out.push(logEvents[i++].line);
      } else {
        out.push(dataLine(logData[j++]));
      }
    }
    return out;
  }

  // Höchstens einmal pro Frame neu zeichnen (der Trainer schickt mehrere Pakete pro Sekunde)
  function renderLog() {
    if (logRenderPending) return;
    logRenderPending = true;
    const draw = () => {
      logRenderPending = false;
      ui.log.textContent = logLines().join('\n');
      ui.log.scrollTop = ui.log.scrollHeight;
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(draw);
    else setTimeout(draw, 0);
  }

  function log(msg) {
    pushLimited(logEvents, LOG_MAX_EVENTS, { seq: logSeq++, line: `${timestamp()}  ${msg}` });
    renderLog();
  }

  // Messdaten-Paket loggen. Ist es byte-gleich mit dem vorherigen Paket, wird
  // nur dessen Zähler erhöht (der Trainer schickt viele Pakete doppelt).
  function logPacket(hex, text) {
    dataPackets++;
    const last = logData[logData.length - 1];
    if (last && last.hex === hex) {
      last.count++;
      dataDuplicates++;
    } else {
      pushLimited(logData, LOG_MAX_DATA, { seq: logSeq++, time: timestamp(), hex, text, count: 1 });
    }
    renderLog();
  }

  function clearLog() {
    logEvents.length = 0;
    logData.length = 0;
    dataPackets = 0;
    dataDuplicates = 0;
    renderLog();
  }

  // --- Messwerte -------------------------------------------------------------

  function handleIndoorBikeData(dv) {
    const hex = toHex(dv);
    try {
      const d = parseIndoorBikeData(dv);
      // Nur Felder aktualisieren, die in diesem Paket enthalten sind
      if (d.power !== undefined) {
        ui.power.textContent = String(d.power);
        lastPower = d.power;
        updateErgUi();
      }
      if (d.cadence !== undefined) ui.cadence.textContent = String(Math.round(d.cadence));
      if (d.speed !== undefined) ui.speed.textContent = d.speed.toFixed(1);

      const fields = Object.entries(d)
        .filter(([k]) => k !== 'flags')
        .map(([k, v]) => `${k}=${formatLogValue(k, v)}`)
        .join(' ');
      logPacket(hex, `flags=0x${d.flags.toString(16).padStart(4, '0')} ${fields}`);
    } catch (err) {
      log(`${hex}  | FEHLER Indoor Bike Data: ${err.message}`);
    }
  }

  // --- Trainer-Infos (Feature, Bereiche) -------------------------------------

  function logFeatures(dv) {
    try {
      const f = parseFitnessMachineFeature(dv);
      const yn = (b) => (b ? 'ja' : 'nein');
      log(`Feature ${toHex(dv)}`);
      log(`  Messwerte: ${f.featureNames.join(', ') || '-'}`);
      log(`  Zielvorgaben: ${f.targetNames.join(', ') || '-'}`);
      log(`  ERG (Zielleistung): ${yn(f.powerTarget)} · Widerstand: ${yn(f.resistanceTarget)} · ` +
          `Simulation: ${yn(f.simulation)} · Spin Down: ${yn(f.spinDown)}`);
      if (!f.powerTarget) log('  WARNUNG: Trainer meldet keine Zielleistung – ERG evtl. nicht möglich.');
    } catch (err) {
      log(`Feature ${toHex(dv)}  | FEHLER: ${err.message}`);
    }
  }

  function applyPowerRange(dv) {
    try {
      powerRange = parseSupportedPowerRange(dv);
      const lim = ergLimits(powerRange);
      log(`Power Range ${toHex(dv)}  | ${powerRange.min}–${powerRange.max} W, Schritt ${powerRange.increment} W` +
          ` → nutzbar ${lim.min}–${lim.max} W`);
      targetWatt = clampTarget(targetWatt, powerRange);
      updateErgUi();
    } catch (err) {
      log(`Power Range ${toHex(dv)}  | FEHLER: ${err.message}`);
    }
  }

  function logResistanceRange(dv) {
    try {
      const r = parseSupportedResistanceRange(dv);
      log(`Resistance Range ${toHex(dv)}  | ${r.min.toFixed(1)}–${r.max.toFixed(1)}, Schritt ${r.increment.toFixed(1)}`);
    } catch (err) {
      log(`Resistance Range ${toHex(dv)}  | FEHLER: ${err.message}`);
    }
  }

  function handleMachineStatus(dv) {
    const s = parseFitnessMachineStatus(dv);
    log(`Status ${toHex(dv)}  | ${s.text}`);
    if (s.opCode === 0xff) {
      hasControl = false;
      if (ergActive) {
        ergActive = false;
        log('ERG beendet: Trainer hat die Steuerung entzogen.');
      }
      updateErgUi();
    }
  }

  // --- Control Point -----------------------------------------------------------

  function handleControlPoint(dv) {
    const r = parseControlPointResponse(dv);
    if (!r.valid) {
      log(`CP ← ${toHex(dv)}  | unerwartete Antwort`);
      return;
    }
    log(`CP ← ${toHex(dv)}  | ${r.requestName}: ${r.resultText} (${hex2(r.resultCode)})` +
        (r.extraBytes ? `, ${r.extraBytes} Zusatzbyte` : ''));
    if (cpPending && cpPending.opCode === r.requestOpCode) {
      clearTimeout(cpPending.timer);
      const { resolve } = cpPending;
      cpPending = null;
      resolve(r);
    }
  }

  // Schreibt einen Befehl und wartet auf die Antwort (Indication).
  // Liefert die Antwort oder null (Fehler/Timeout).
  function cpSend(bytes, detail = '') {
    const run = async () => {
      if (!session) return null;
      const op = bytes[0];
      const label = cpOpName(op) + (detail ? ` (${detail})` : '');
      const response = new Promise((resolve) => {
        cpPending = {
          opCode: op,
          resolve,
          timer: setTimeout(() => { cpPending = null; resolve(null); }, CP_TIMEOUT_MS),
        };
      });
      log(`CP → ${toHex(bytes)}  | ${label}`);
      try {
        await cpWrite(bytes);
      } catch (err) {
        if (cpPending) { clearTimeout(cpPending.timer); cpPending = null; }
        log(`CP FEHLER beim Senden von ${label}: ${err.name}: ${err.message}`);
        return null;
      }
      const r = await response;
      if (!r) log(`CP: keine Antwort auf ${label} (Timeout ${CP_TIMEOUT_MS} ms)`);
      return r;
    };
    const p = cpChain.then(run);
    cpChain = p.catch(() => {});
    return p;
  }

  async function cpWrite(bytes) {
    if (session === 'demo') {
      demoControlPoint(bytes);
      return;
    }
    if (!cpChar) throw new Error('Control Point nicht verfügbar');
    if (cpChar.writeValueWithResponse) await cpChar.writeValueWithResponse(bytes);
    else await cpChar.writeValue(bytes);
  }

  async function requestControl() {
    const r = await cpSend(Uint8Array.of(OP_REQUEST_CONTROL));
    hasControl = Boolean(r && r.ok);
    log(hasControl ? 'Steuerung erhalten.' : 'Steuerung NICHT erhalten.');
    return hasControl;
  }

  // --- ERG ---------------------------------------------------------------------

  function updateErgUi() {
    const { min, max } = ergLimits(powerRange);
    ui.targetPower.textContent = String(targetWatt);
    ui.ergMeasured.textContent = lastPower === null ? '--' : String(lastPower);
    ui.ergRange.textContent = `Bereich ${min}–${max} W` + (powerRange ? '' : ' (Trainer-Bereich noch unbekannt)');
    ui.ergState.textContent = ergActive ? 'aktiv' : 'aus';
    ui.ergState.className = `erg-state ${ergActive ? 'erg-on' : 'erg-off'}`;
    const canControl = session !== null && (session === 'demo' || cpChar !== null);
    ui.ergStartBtn.disabled = !canControl || ergActive;
    ui.ergStopBtn.disabled = !canControl;
    ui.stepBtns.forEach((btn) => {
      const step = Number(btn.dataset.step);
      btn.disabled = step < 0 ? targetWatt <= min : targetWatt >= max;
    });
  }

  function changeTarget(step) {
    targetWatt = clampTarget(targetWatt + step, powerRange);
    updateErgUi();
    if (ergActive) {
      // Mehrere schnelle Klicks zusammenfassen
      clearTimeout(targetSendTimer);
      targetSendTimer = setTimeout(sendTargetPower, TARGET_SEND_DELAY_MS);
    }
  }

  function sendTargetPower() {
    targetSendTimer = null;
    return cpSend(buildSetTargetPower(targetWatt), `${targetWatt} W`);
  }

  async function ergStart() {
    ui.ergStartBtn.disabled = true;
    if (!hasControl && !(await requestControl())) {
      updateErgUi();
      return;
    }
    const r = await cpSend(Uint8Array.of(OP_START_RESUME));
    if (!r || !r.ok) log('Hinweis: Start/Resume nicht bestätigt – versuche trotzdem Zielleistung zu setzen.');
    const t = await sendTargetPower();
    ergActive = Boolean(t && t.ok);
    log(ergActive ? `ERG aktiv: Ziel ${targetWatt} W.` : 'ERG konnte nicht gestartet werden.');
    updateErgUi();
  }

  // Widerstand aus: Ziel auf Minimum, danach Stop senden
  async function ergStop() {
    clearTimeout(targetSendTimer);
    targetSendTimer = null;
    const wasActive = ergActive;
    ergActive = false;
    updateErgUi();
    log('Widerstand aus: Ziel auf Minimum, dann Stop.');
    const { min } = ergLimits(powerRange);
    if (hasControl || wasActive) {
      await cpSend(buildSetTargetPower(min), `Minimum ${min} W`);
    }
    await cpSend(Uint8Array.of(OP_STOP_PAUSE, 0x01), 'Stop');
    updateErgUi();
  }

  function resetErgState() {
    clearTimeout(targetSendTimer);
    targetSendTimer = null;
    if (cpPending) {
      clearTimeout(cpPending.timer);
      cpPending.resolve(null);
      cpPending = null;
    }
    ergActive = false;
    hasControl = false;
    powerRange = null;
    targetWatt = clampTarget(targetWatt, null);
    updateErgUi();
  }

  // --- Bluetooth ---------------------------------------------------------------

  async function getOptionalChar(service, uuid, name) {
    try {
      return await service.getCharacteristic(uuid);
    } catch (err) {
      log(`${name} nicht vorhanden (${err.name}).`);
      return null;
    }
  }

  async function readInfo(service) {
    const feature = await getOptionalChar(service, FTMS_FEATURE, 'Fitness Machine Feature');
    if (feature) {
      try { logFeatures(await feature.readValue()); } catch (err) { log(`Feature lesen fehlgeschlagen: ${err.message}`); }
    }
    const power = await getOptionalChar(service, SUPPORTED_POWER_RANGE, 'Supported Power Range');
    if (power) {
      try { applyPowerRange(await power.readValue()); } catch (err) { log(`Power Range lesen fehlgeschlagen: ${err.message}`); }
    }
    const res = await getOptionalChar(service, SUPPORTED_RESISTANCE_RANGE, 'Supported Resistance Level Range');
    if (res) {
      try { logResistanceRange(await res.readValue()); } catch (err) { log(`Resistance Range lesen fehlgeschlagen: ${err.message}`); }
    }
  }

  const onBikeDataEvent = (e) => handleIndoorBikeData(e.target.value);
  const onStatusEvent = (e) => handleMachineStatus(e.target.value);
  const onControlPointEvent = (e) => handleControlPoint(e.target.value);

  function onDisconnected() {
    log(userDisconnect ? 'Verbindung getrennt.' : 'Verbindung abgebrochen!');
    if (bikeDataChar) bikeDataChar.removeEventListener('characteristicvaluechanged', onBikeDataEvent);
    if (statusChar) statusChar.removeEventListener('characteristicvaluechanged', onStatusEvent);
    if (cpChar) cpChar.removeEventListener('characteristicvaluechanged', onControlPointEvent);
    bikeDataChar = statusChar = cpChar = null;
    session = null;
    setStatus(userDisconnect ? 'Nicht verbunden' : 'Verbindung abgebrochen', userDisconnect ? 'disconnected' : 'error');
    resetErgState();
    setButtons();
    resetMetrics();
    userDisconnect = false;
  }

  async function connect() {
    if (device) {
      device.removeEventListener('gattserverdisconnected', onDisconnected);
    }
    try {
      setStatus('Suche Gerät …', 'connecting');
      ui.connectBtn.disabled = true;
      ui.demoBtn.disabled = true;

      device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [FTMS_SERVICE] }],
        optionalServices: [CYCLING_POWER_SERVICE],
      });
      device.addEventListener('gattserverdisconnected', onDisconnected);
      ui.deviceInfo.textContent = `Gerät: ${device.name || '(ohne Namen)'}  ·  ID: ${device.id}`;
      log(`Gerät gewählt: ${device.name}`);

      setStatus('Verbinde …', 'connecting');
      const server = await device.gatt.connect();
      log('GATT verbunden.');
      session = 'ble';

      const service = await server.getPrimaryService(FTMS_SERVICE);

      // 1. Fähigkeiten und Bereiche lesen
      await readInfo(service);

      // 2. Messwerte
      bikeDataChar = await service.getCharacteristic(INDOOR_BIKE_DATA);
      bikeDataChar.addEventListener('characteristicvaluechanged', onBikeDataEvent);
      await bikeDataChar.startNotifications();
      log('Indoor Bike Data: Notifications aktiv.');

      // 3. Statusmeldungen
      statusChar = await getOptionalChar(service, MACHINE_STATUS, 'Fitness Machine Status');
      if (statusChar) {
        statusChar.addEventListener('characteristicvaluechanged', onStatusEvent);
        await statusChar.startNotifications();
        log('Fitness Machine Status: Notifications aktiv.');
      }

      // 4. Control Point: zuerst Indications, dann Request Control
      cpChar = await getOptionalChar(service, CONTROL_POINT, 'Control Point');
      if (cpChar) {
        cpChar.addEventListener('characteristicvaluechanged', onControlPointEvent);
        await cpChar.startNotifications();
        log('Control Point: Indications aktiv.');
      }

      setStatus(`Verbunden: ${device.name || 'Trainer'}`, 'connected');
      setButtons();

      if (cpChar) await requestControl();
      else log('Ohne Control Point ist keine Widerstandssteuerung möglich.');
    } catch (err) {
      if (err.name === 'NotFoundError') {
        // Benutzer hat den Auswahldialog abgebrochen
        log('Geräteauswahl abgebrochen.');
        setStatus('Nicht verbunden', 'disconnected');
      } else {
        log(`FEHLER beim Verbinden: ${err.name}: ${err.message}`);
        setStatus('Fehler', 'error');
      }
      if (device && device.gatt.connected) {
        userDisconnect = true;
        device.gatt.disconnect();
      } else {
        session = null;
      }
      setButtons();
    }
  }

  async function disconnect() {
    if (!device || !device.gatt.connected) return;
    if (ergActive || hasControl) {
      // Widerstand zurücknehmen, bevor die Verbindung weg ist
      try { await ergStop(); } catch (err) { log(`Stop vor Trennen fehlgeschlagen: ${err.message}`); }
    }
    userDisconnect = true;
    try {
      if (bikeDataChar) await bikeDataChar.stopNotifications();
    } catch (err) {
      log(`stopNotifications fehlgeschlagen: ${err.message}`);
    }
    device.gatt.disconnect(); // löst gattserverdisconnected -> onDisconnected aus
  }

  // --- Demo-Modus --------------------------------------------------------------
  // Erzeugt echte FTMS-Pakete und schickt sie durch dieselben Parser wie beim
  // Trainer. Der Control Point wird simuliert: im ERG-Modus nähern sich die
  // gemessenen Watt dem Ziel an.

  const demo = { timer: null, power: 0, target: 0, erg: false, freePower: 120 };

  function demoPacket(power, cadence, speed) {
    const b = new Uint8Array(8);
    const dv = new DataView(b.buffer);
    dv.setUint16(0, 0x0044, true);                 // Tempo + Kadenz + Leistung
    dv.setUint16(2, Math.round(speed * 100), true);
    dv.setUint16(4, Math.round(cadence * 2), true);
    dv.setInt16(6, Math.round(power), true);
    return dv;
  }

  function demoDeliver(handler, bytes, delay = 80) {
    setTimeout(() => { if (session === 'demo') handler(new DataView(Uint8Array.from(bytes).buffer)); }, delay);
  }

  function demoControlPoint(bytes) {
    const op = bytes[0];
    let result = 0x01;
    let status = null;
    if (op === OP_SET_TARGET_POWER) {
      demo.target = new DataView(bytes.buffer, bytes.byteOffset).getInt16(1, true);
      status = [0x08, bytes[1], bytes[2]];
    } else if (op === OP_START_RESUME) {
      demo.erg = true;
      status = [0x04];
    } else if (op === OP_STOP_PAUSE) {
      demo.erg = false;
      status = [0x02, bytes[1]];
    } else if (op !== OP_REQUEST_CONTROL) {
      result = 0x02;
    }
    demoDeliver(handleControlPoint, [OP_RESPONSE, op, result]);
    if (status) demoDeliver(handleMachineStatus, status, 120);
  }

  function demoTick() {
    const noise = (a) => (Math.random() * 2 - 1) * a;
    const goal = demo.erg ? demo.target : demo.freePower;
    demo.power += (goal - demo.power) * 0.3 + noise(3);
    demo.power = Math.max(0, demo.power);
    const cadence = 85 + noise(3);
    const speed = demo.power > 1 ? 3.6 * Math.cbrt(demo.power / 0.32) : 0;
    handleIndoorBikeData(demoPacket(demo.power, cadence, speed));
  }

  function demoStart() {
    session = 'demo';
    Object.assign(demo, { power: 0, target: 0, erg: false });
    setStatus('Demo', 'connecting');
    ui.deviceInfo.textContent = 'Gerät: Demo (simuliert)';
    log('Demo gestartet (simulierter Trainer).');
    // Gleiche Abfolge wie beim echten Trainer, Werte typisch für einen Smart-Trainer
    logFeatures(new DataView(Uint8Array.of(0x86, 0x50, 0x00, 0x00, 0x0c, 0xe0, 0x00, 0x00).buffer));
    applyPowerRange(new DataView(Uint8Array.of(0x00, 0x00, 0xd0, 0x07, 0x01, 0x00).buffer));
    logResistanceRange(new DataView(Uint8Array.of(0x00, 0x00, 0xe8, 0x03, 0x0a, 0x00).buffer));
    log('Control Point: Indications aktiv (Demo).');
    setButtons();
    demo.timer = setInterval(demoTick, 1000);
    requestControl();
  }

  function demoStop() {
    clearInterval(demo.timer);
    demo.timer = null;
    session = null;
    resetErgState();
    setStatus('Nicht verbunden', 'disconnected');
    ui.deviceInfo.textContent = '';
    log('Demo beendet.');
    setButtons();
    resetMetrics();
  }

  // --- Log kopieren / teilen ----------------------------------------------

  function logText() {
    const header = [
      `Velotrainer Debug-Log (Version ${APP_VERSION})`,
      `Erstellt: ${new Date().toLocaleString('de-DE')}`,
      `Gerät: ${session === 'demo' ? 'Demo' : device ? (device.name || '(ohne Namen)') : '-'}`,
      `Browser: ${navigator.userAgent}`,
      `Messdaten-Pakete: ${dataPackets} (davon ${dataDuplicates} doppelt), im Log die letzten ${LOG_MAX_DATA} verschiedenen`,
      '',
    ];
    const lines = logLines();
    return header.join('\n') + (lines.length ? lines.join('\n') : '(Log ist leer)');
  }

  // Kurze Rückmeldung direkt auf dem Knopf
  function flashButton(btn, text) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = text;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1500);
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    // Fallback für ältere Browser
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (!ok) throw new Error('Kopieren nicht möglich');
  }

  async function copyLog() {
    try {
      await copyToClipboard(logText());
      flashButton(ui.copyLogBtn, 'Kopiert ✓');
    } catch (err) {
      flashButton(ui.copyLogBtn, 'Fehler');
      log(`Kopieren fehlgeschlagen: ${err.message}`);
    }
  }

  async function shareLog() {
    const text = logText();
    const data = { title: 'Velotrainer Debug-Log', text };
    if (!navigator.share || (navigator.canShare && !navigator.canShare(data))) {
      // Kein Teilen-Menü (z. B. Desktop-Chrome): ersatzweise kopieren
      try {
        await copyToClipboard(text);
        flashButton(ui.shareLogBtn, 'Kein Teilen – kopiert');
      } catch (err) {
        flashButton(ui.shareLogBtn, 'Nicht möglich');
      }
      return;
    }
    try {
      await navigator.share(data);
    } catch (err) {
      if (err.name !== 'AbortError') { // AbortError = Benutzer hat abgebrochen
        log(`Teilen fehlgeschlagen: ${err.name}: ${err.message}`);
        flashButton(ui.shareLogBtn, 'Fehler');
      }
    }
  }

  // Version anzeigen. Die Nummer kommt aus der geladenen app.js; weicht sie von
  // ?v= in index.html ab, ist noch eine alte Datei im Cache.
  function showVersion() {
    $('appVersion').textContent = String(APP_VERSION);
    const script = document.querySelector('script[src*="app.js"]');
    const htmlVersion = script && new URL(script.src).searchParams.get('v');
    if (htmlVersion && htmlVersion !== String(APP_VERSION)) {
      const warn = $('versionWarning');
      warn.textContent = `Achtung: Seite erwartet Version ${htmlVersion}, geladen ist app.js Version ${APP_VERSION}. Seite neu laden.`;
      warn.hidden = false;
    }
  }

  // Init
  showVersion();
  log(`Velotrainer Version ${APP_VERSION} gestartet.`);
  if (!navigator.bluetooth) {
    ui.unsupported.hidden = false;
    setStatus('Kein Web Bluetooth', 'error');
  }
  setButtons();
  ui.connectBtn.addEventListener('click', connect);
  ui.disconnectBtn.addEventListener('click', disconnect);
  ui.demoBtn.addEventListener('click', () => (session === 'demo' ? demoStop() : demoStart()));
  ui.ergStartBtn.addEventListener('click', ergStart);
  ui.ergStopBtn.addEventListener('click', ergStop);
  ui.stepBtns.forEach((btn) => btn.addEventListener('click', () => changeTarget(Number(btn.dataset.step))));
  ui.clearLogBtn.addEventListener('click', clearLog);
  ui.copyLogBtn.addEventListener('click', copyLog);
  ui.shareLogBtn.addEventListener('click', shareLog);
  window.addEventListener('beforeunload', () => {
    if (device && device.gatt.connected) {
      userDisconnect = true;
      device.gatt.disconnect();
    }
  });
}
