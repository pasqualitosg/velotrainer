'use strict';
// ---------------------------------------------------------------------------
// ftms.js – FTMS-Protokoll: Konstanten, Parser, Befehle, Physik.
// Reine Funktionen, im Browser global, unter Node per require() testbar.
// ---------------------------------------------------------------------------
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
const OP_SET_SIMULATION = 0x11;
const OP_SPIN_DOWN = 0x13;
const OP_RESPONSE = 0x80;

const LOG_MAX_EVENTS = 1000; // Verbindung, Control Point, Status …
const LOG_MAX_DATA = 200;    // Messdaten-Pakete (Indoor Bike Data)
const ERG_MAX_WATT = 400;         // eigene Obergrenze im freien ERG-Modus
const WORKOUT_MAX_WATT = 700;     // Obergrenze in Workouts (Rampentest)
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
  const out = {
    valid: true,
    requestOpCode,
    resultCode,
    requestName: cpOpName(requestOpCode),
    resultText: cpResultText(resultCode),
    ok: resultCode === 0x01,
    extraBytes: dataView.byteLength - 3,
  };
  // Spin Down: Antwort enthält Ziel-Tempobereich (2× uint16, 0.01 km/h)
  if (requestOpCode === OP_SPIN_DOWN && dataView.byteLength >= 7) {
    out.spinDownLow = dataView.getUint16(3, true) * 0.01;
    out.spinDownHigh = dataView.getUint16(5, true) * 0.01;
  }
  return out;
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
function ergLimits(range, cap = ERG_MAX_WATT) {
  let min = 0;
  let max = cap;
  if (range) {
    min = Math.max(0, range.min);
    max = Math.min(cap, range.max);
    if (max < min) max = min;
  }
  return { min, max };
}

function clampTarget(watt, range, cap = ERG_MAX_WATT) {
  const { min, max } = ergLimits(range, cap);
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


// ---------------------------------------------------------------------------
// Simulation (Steigung): Op Code 0x11
//   Wind sint16 (0.001 m/s) · Steigung sint16 (0.01 %) · Crr uint8 (0.0001) · Cw uint8 (0.01 kg/m)
// ---------------------------------------------------------------------------
const GRADE_MIN = -10;        // % (Flux 2 kann keine Abfahrt simulieren, wird nur leichter)
const GRADE_MAX = 16;         // % laut Datenblatt (bei 75 kg)
const GRADE_SEND_MAX = 20;    // nach Gewichts-Korrektur höchstens so viel senden
const DEFAULT_CRR = 0.004;    // Rollwiderstand Rennvelo auf Asphalt
const DEFAULT_CW = 0.51;      // Luftwiderstand (FTMS-Standardwert, kg/m)
const DEFAULT_TRAINER_MASS = 85; // Tacx-Standard ohne Angabe: 75 kg Fahrer + 10 kg Velo

function clampNumber(v, min, max) { return Math.min(max, Math.max(min, v)); }

function clampGrade(grade) {
  return Math.round(clampNumber(grade, GRADE_MIN, GRADE_MAX) * 10) / 10;
}

// Der Trainer rechnet mit seinem hinterlegten Gewicht (Standard 85 kg).
// Hangabtrieb und Rollwiderstand wachsen linear mit der Masse – darum werden
// Steigung und Crr mit (eigenes Gewicht / Trainer-Gewicht) skaliert.
function weightFactor(totalMass, trainerMass) {
  if (!(totalMass > 0) || !(trainerMass > 0)) return 1;
  return totalMass / trainerMass;
}

// Steigung, die tatsächlich gesendet wird: Schwierigkeit (%) und Gewicht berücksichtigen
function effectiveGrade(grade, opts = {}) {
  const difficulty = opts.difficulty === undefined ? 100 : opts.difficulty;
  const factor = weightFactor(opts.totalMass, opts.trainerMass);
  let g = grade;
  if (g > 0) g *= difficulty / 100;   // nur bergauf abschwächen (wie bei Zwift)
  g *= factor;
  return Math.round(clampNumber(g, GRADE_MIN, GRADE_SEND_MAX) * 100) / 100;
}

function buildSimulation({ grade = 0, wind = 0, crr = DEFAULT_CRR, cw = DEFAULT_CW } = {}) {
  const b = new Uint8Array(7);
  const dv = new DataView(b.buffer);
  dv.setUint8(0, OP_SET_SIMULATION);
  dv.setInt16(1, Math.round(clampNumber(wind, -32, 32) * 1000), true);
  dv.setInt16(3, Math.round(clampNumber(grade, -40, 40) * 100), true);
  dv.setUint8(5, Math.round(clampNumber(crr, 0, 0.0255) * 10000));
  dv.setUint8(6, Math.round(clampNumber(cw, 0, 2.55) * 100));
  return b;
}

// Spin Down Control (Kalibrierung): 0x13 + 0x01 Start / 0x02 Ignorieren
function buildSpinDown(start = true) {
  return Uint8Array.of(OP_SPIN_DOWN, start ? 0x01 : 0x02);
}

// ---------------------------------------------------------------------------
// Physik (für Demo-Modus und Anzeige)
// ---------------------------------------------------------------------------
const GRAVITY = 9.81;

// Benötigte Leistung (W) bei Tempo v (m/s), Steigung (%), Masse (kg)
function powerForSpeed(v, grade, mass, crr = DEFAULT_CRR, cw = DEFAULT_CW) {
  const theta = Math.atan(grade / 100);
  const gravity = mass * GRAVITY * Math.sin(theta);
  const rolling = mass * GRAVITY * Math.cos(theta) * crr;
  const air = cw * v * v;              // Cw = 0.5 · Luftdichte · CdA
  return (gravity + rolling + air) * v;
}

// Tempo (m/s) bei gegebener Leistung – per Bisektion
function speedForPower(power, grade, mass, crr = DEFAULT_CRR, cw = DEFAULT_CW) {
  if (power <= 0) return 0;
  let lo = 0;
  let hi = 30;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (powerForSpeed(mid, grade, mass, crr, cw) > power) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

// Für Tests unter Node (im Browser ohne Wirkung)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseIndoorBikeData, parseFitnessMachineFeature, parseSupportedPowerRange,
    parseSupportedResistanceRange, parseControlPointResponse, parseFitnessMachineStatus,
    buildSetTargetPower, clampTarget, ergLimits, toHex, formatLogValue,
    buildSimulation, buildSpinDown, clampGrade, effectiveGrade, weightFactor,
    powerForSpeed, speedForPower, OP_SPIN_DOWN, OP_SET_SIMULATION,
  };
}
