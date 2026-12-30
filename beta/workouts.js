'use strict';
// ---------------------------------------------------------------------------
// workouts.js – Trainingszonen, Workout-Format, .zwo-Import, Auswertung.
// Reine Funktionen, im Browser global, unter Node per require() testbar.
//
// Workout-Format:
//   { id, name, description, builtIn, rampTest?, segments: [Segment] }
//   Segment = { kind: 'steady' | 'ramp' | 'free', duration (s),
//               from, to (Anteil FTP, z. B. 0.9 – oder Watt bei unit 'W'),
//               unit: 'ftp' | 'W', cadence?, label?, texts?: [{ offset, message }] }
// ---------------------------------------------------------------------------

const ZONES = [
  { id: 1, name: 'Erholung',      short: 'Z1', min: 0,    max: 0.55, color: '#8b9ba7' },
  { id: 2, name: 'Grundlage',     short: 'Z2', min: 0.55, max: 0.75, color: '#3d8bfd' },
  { id: 3, name: 'Tempo',         short: 'Z3', min: 0.75, max: 0.90, color: '#2fbf71' },
  { id: 4, name: 'Schwelle',      short: 'Z4', min: 0.90, max: 1.05, color: '#f2c200' },
  { id: 5, name: 'VO2max',        short: 'Z5', min: 1.05, max: 1.20, color: '#ff8a3d' },
  { id: 6, name: 'Anaerob',       short: 'Z6', min: 1.20, max: 1.50, color: '#e5484d' },
  { id: 7, name: 'Neuromuskulär', short: 'Z7', min: 1.50, max: 99,   color: '#b26cf0' },
];
const FREE_COLOR = '#55656f';
const DEFAULT_FTP = 200;

function zoneFor(fraction) {
  for (const z of ZONES) if (fraction < z.max) return z;
  return ZONES[ZONES.length - 1];
}

function zoneWatts(zone, ftp) {
  const lo = Math.round(zone.min * ftp);
  const hi = zone.max > 10 ? null : Math.round(zone.max * ftp) - 1;
  return { lo, hi };
}

// --- Segmente ---------------------------------------------------------------

function steady(duration, power, extra = {}) {
  return { kind: 'steady', duration, from: power, to: power, unit: 'ftp', ...extra };
}
function ramp(duration, from, to, extra = {}) {
  return { kind: 'ramp', duration, from, to, unit: 'ftp', ...extra };
}
function free(duration, extra = {}) {
  return { kind: 'free', duration, from: 0, to: 0, unit: 'ftp', ...extra };
}
function intervals(repeat, onDur, onPower, offDur, offPower, extra = {}) {
  const out = [];
  for (let i = 0; i < repeat; i++) {
    out.push(steady(onDur, onPower, { label: `Intervall ${i + 1}/${repeat}`, ...extra }));
    if (offDur > 0) out.push(steady(offDur, offPower, { label: 'Erholung' }));
  }
  return out;
}

function workoutDuration(w) {
  return w.segments.reduce((sum, s) => sum + s.duration, 0);
}

// Welches Segment läuft bei Sekunde t?
function segmentAt(w, t) {
  let start = 0;
  for (let i = 0; i < w.segments.length; i++) {
    const seg = w.segments[i];
    if (t < start + seg.duration) {
      return { index: i, seg, start, tInSeg: t - start, remaining: start + seg.duration - t };
    }
    start += seg.duration;
  }
  return null; // Workout zu Ende
}

function segmentFraction(seg, tInSeg) {
  if (seg.kind === 'free') return null;
  if (seg.kind === 'ramp' && seg.duration > 0) {
    const p = Math.min(1, Math.max(0, tInSeg / seg.duration));
    return seg.from + (seg.to - seg.from) * p;
  }
  return seg.from;
}

// Zielwatt für ein Segment (null bei Freifahrt)
function segmentWatts(seg, tInSeg, ftp) {
  const f = segmentFraction(seg, tInSeg);
  if (f === null) return null;
  return Math.round(seg.unit === 'W' ? f : f * ftp);
}

// Anteil an der FTP (für Farben), auch für Watt-Segmente
function segmentRelative(seg, tInSeg, ftp) {
  const f = segmentFraction(seg, tInSeg);
  if (f === null) return null;
  return seg.unit === 'W' ? f / ftp : f;
}

// Belastung schätzen: Intensität (IF) und Trainingsbelastung (TSS)
function estimateLoad(w, ftp = DEFAULT_FTP) {
  let sum4 = 0;
  let n = 0;
  for (const seg of w.segments) {
    for (let t = 0; t < seg.duration; t++) {
      const f = segmentRelative(seg, t, ftp);
      const v = f === null ? 0.5 : f;
      sum4 += v ** 4;
      n++;
    }
  }
  if (!n) return { intensity: 0, tss: 0 };
  const intensity = Math.pow(sum4 / n, 0.25);
  const tss = (n / 3600) * intensity * intensity * 100;
  return { intensity: Math.round(intensity * 100) / 100, tss: Math.round(tss) };
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// --- .zwo-Import --------------------------------------------------------------
// Kleiner eigener XML-Leser (kein DOMParser nötig, läuft auch unter Node).

function decodeXml(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, '&');
}

function parseAttrs(text) {
  const attrs = {};
  const re = /([A-Za-z_][\w.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(text))) attrs[m[1].toLowerCase()] = decodeXml(m[3] !== undefined ? m[3] : m[4]);
  return attrs;
}

function tagText(xml, tag) {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
  if (!m) return '';
  return decodeXml(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).trim();
}

function num(attrs, ...names) {
  for (const n of names) {
    const v = attrs[n.toLowerCase()];
    if (v !== undefined && v !== '' && !Number.isNaN(Number(v))) return Number(v);
  }
  return undefined;
}

function parseZwo(xml, fileName = '') {
  if (typeof xml !== 'string' || !/<workout_file/i.test(xml)) {
    throw new Error('Das ist keine .zwo-Datei (es fehlt <workout_file>).');
  }
  const body = /<workout>([\s\S]*?)<\/workout>/i.exec(xml);
  if (!body) throw new Error('In der Datei fehlt der Abschnitt <workout>.');

  const segments = [];
  // Elemente der obersten Ebene: <Tag .../> oder <Tag ...> … </Tag>
  const re = /<([A-Za-z]+)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1\s*>)/g;
  let m;
  while ((m = re.exec(body[1]))) {
    const tag = m[1].toLowerCase();
    const a = parseAttrs(m[2]);
    const inner = m[4] || '';
    const texts = [];
    const tre = /<textevent\b([^>]*?)\/?>/gi;
    let t;
    while ((t = tre.exec(inner))) {
      const ta = parseAttrs(t[1]);
      if (ta.message) texts.push({ offset: Number(ta.timeoffset || 0), message: ta.message });
    }
    const cadence = num(a, 'Cadence', 'CadenceLow');
    const extra = {};
    if (cadence) extra.cadence = cadence;
    if (texts.length) extra.texts = texts;
    const dur = num(a, 'Duration') || 0;

    switch (tag) {
      case 'warmup':
      case 'cooldown':
      case 'ramp': {
        const lo = num(a, 'PowerLow', 'Power');
        const hi = num(a, 'PowerHigh', 'Power');
        if (dur > 0 && lo !== undefined && hi !== undefined) {
          segments.push(ramp(dur, lo, hi, {
            label: tag === 'warmup' ? 'Einfahren' : tag === 'cooldown' ? 'Ausfahren' : 'Rampe', ...extra,
          }));
        }
        break;
      }
      case 'steadystate': {
        let p = num(a, 'Power');
        if (p === undefined) {
          const lo = num(a, 'PowerLow');
          const hi = num(a, 'PowerHigh');
          if (lo !== undefined && hi !== undefined) p = (lo + hi) / 2;
        }
        if (dur > 0 && p !== undefined) segments.push(steady(dur, p, extra));
        break;
      }
      case 'intervalst': {
        const repeat = Math.max(1, Math.round(num(a, 'Repeat') || 1));
        const onDur = num(a, 'OnDuration') || 0;
        const offDur = num(a, 'OffDuration') || 0;
        const onP = num(a, 'OnPower', 'PowerOnHigh', 'PowerOnLow');
        const offP = num(a, 'OffPower', 'PowerOffLow', 'PowerOffHigh');
        if (onDur > 0 && onP !== undefined) {
          segments.push(...intervals(repeat, onDur, onP, offDur, offP === undefined ? 0.5 : offP,
            cadence ? { cadence } : {}));
        }
        break;
      }
      case 'freeride':
      case 'maxeffort':
        if (dur > 0) segments.push(free(dur, { label: tag === 'maxeffort' ? 'Vollgas' : 'Freie Fahrt', ...extra }));
        break;
      default:
        break; // unbekannte Elemente überspringen
    }
  }
  if (!segments.length) throw new Error('In der Datei wurden keine Trainingsabschnitte gefunden.');

  const name = tagText(xml, 'name') || fileName.replace(/\.zwo$/i, '') || 'Importiertes Workout';
  return {
    id: 'zwo-' + slug(name) + '-' + Date.now().toString(36),
    name,
    description: tagText(xml, 'description'),
    builtIn: false,
    segments,
  };
}

function slug(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'workout';
}

// --- FTP-Rampentest -------------------------------------------------------------
// 5 Min. Einfahren mit 100 W, dann jede Minute +20 W ab 120 W, bis es nicht mehr geht.
// FTP = 75 % der besten 1-Minuten-Leistung.

const RAMP_WARMUP_S = 300;

function rampTestWorkout() {
  const segments = [{ kind: 'steady', duration: RAMP_WARMUP_S, from: 100, to: 100, unit: 'W', label: 'Einfahren' }];
  for (let w = 120; w <= 700; w += 20) {
    segments.push({ kind: 'steady', duration: 60, from: w, to: w, unit: 'W', label: `Stufe ${w} W` });
  }
  return {
    id: 'ftp-rampentest',
    name: 'FTP-Rampentest',
    description: '5 Minuten einfahren, dann steigt die Leistung jede Minute um 20 W – bis du nicht mehr kannst. ' +
      'Danach tippst du auf «Ich kann nicht mehr». Deine FTP sind 75 % deiner besten Minute.',
    builtIn: true,
    rampTest: true,
    segments,
  };
}

// Beste Durchschnittsleistung über ein Fenster (Werte im Sekundentakt)
function bestAverage(values, windowS) {
  if (values.length < windowS) return null;
  let sum = 0;
  for (let i = 0; i < windowS; i++) sum += values[i];
  let best = sum;
  for (let i = windowS; i < values.length; i++) {
    sum += values[i] - values[i - windowS];
    if (sum > best) best = sum;
  }
  return best / windowS;
}

function ftpFromRamp(powerPerSecond) {
  const best = bestAverage(powerPerSecond, 60);
  if (best === null) return null;
  return { best1min: Math.round(best), ftp: Math.round((best * 0.75) / 5) * 5 };
}

// --- Treffgenauigkeit und Sterne ------------------------------------------------
// samples: [{ target, power }] im Sekundentakt; target null = Freifahrt.
// Die ersten Sekunden nach jedem Zielwechsel zählen nicht (ERG regelt ca. 3 s nach).

// minShare: im Steigungsmodus zählt alles ab diesem Anteil vom Richtwert (mehr ist auch gut)
function accuracy(samples, settleS = 5, tolerance = 0.10, minShare = null) {
  let counted = 0;
  let hits = 0;
  let sinceChange = 0;
  let lastTarget = null;
  for (const s of samples) {
    if (s.target === null || s.target === undefined) { lastTarget = null; continue; }
    if (lastTarget === null || Math.abs(s.target - lastTarget) > 15) sinceChange = 0;
    else sinceChange++;
    lastTarget = s.target;
    if (sinceChange < settleS) continue;
    counted++;
    const tol = Math.max(10, s.target * tolerance);
    if (minShare !== null ? s.power >= s.target * minShare : Math.abs(s.power - s.target) <= tol) hits++;
  }
  return counted ? hits / counted : null;
}

function starsFor(acc, completed) {
  if (!completed || acc === null) return 0;
  if (acc >= 0.9) return 3;
  if (acc >= 0.75) return 2;
  if (acc >= 0.5) return 1;
  return 0;
}

// --- Bibliothek -----------------------------------------------------------------

const LIBRARY = [
  {
    id: 'app-test',
    name: 'App-Test (6 Min.)',
    description: 'Kurzer Funktionstest für die App: wechselt jede Minute die Zielleistung.',
    builtIn: true,
    segments: [
      steady(60, 0.5, { label: 'Locker' }), steady(60, 0.75), ramp(60, 0.75, 1.0, { label: 'Rampe hoch' }),
      steady(60, 1.0), steady(60, 0.6, { label: 'Erholung' }), free(60, { label: 'Freie Fahrt' }),
    ],
  },
  {
    id: 'einrollen-20',
    name: 'Locker rollen (20 Min.)',
    description: 'Ruhige Fahrt für müde Beine oder einen Ruhetag mit Bewegung.',
    builtIn: true,
    segments: [ramp(300, 0.4, 0.55, { label: 'Einfahren' }), steady(600, 0.58), ramp(300, 0.55, 0.4, { label: 'Ausfahren' })],
  },
  {
    id: 'grundlage-45',
    name: 'Grundlage (45 Min.)',
    description: 'Gleichmässig in Zone 2 – das Fundament für jede Form.',
    builtIn: true,
    segments: [
      ramp(480, 0.45, 0.65, { label: 'Einfahren' }), steady(1200, 0.68, { cadence: 90 }),
      steady(480, 0.72, { label: 'Etwas zügiger' }), ramp(540, 0.65, 0.45, { label: 'Ausfahren' }),
    ],
  },
  {
    id: 'sweetspot-3x10',
    name: 'Sweet Spot 3 × 10',
    description: 'Drei Blöcke knapp unter der Schwelle. Viel Wirkung, gut auszuhalten.',
    builtIn: true,
    segments: [
      ramp(600, 0.45, 0.75, { label: 'Einfahren' }),
      ...intervals(3, 600, 0.9, 300, 0.55),
      ramp(300, 0.6, 0.45, { label: 'Ausfahren' }),
    ],
  },
  {
    id: 'schwelle-2x15',
    name: 'Schwelle 2 × 15',
    description: 'Zwei lange Blöcke an der Schwelle. Gleichmässig fahren, nicht überziehen.',
    builtIn: true,
    segments: [
      ramp(600, 0.45, 0.8, { label: 'Einfahren' }),
      ...intervals(2, 900, 0.97, 420, 0.55),
      ramp(480, 0.6, 0.45, { label: 'Ausfahren' }),
    ],
  },
  {
    id: 'vo2max-5x3',
    name: 'VO2max 5 × 3',
    description: 'Fünf harte 3-Minuten-Intervalle. Kurz, intensiv, wirksam.',
    builtIn: true,
    segments: [
      ramp(600, 0.45, 0.8, { label: 'Einfahren' }), steady(60, 1.0, { label: 'Vorbelastung' }), steady(180, 0.5, { label: 'Erholung' }),
      ...intervals(5, 180, 1.15, 180, 0.5),
      ramp(420, 0.6, 0.4, { label: 'Ausfahren' }),
    ],
  },
  {
    id: 'pyramide-40',
    name: 'Pyramide (40 Min.)',
    description: 'Stufen bis in Zone 5 und wieder hinunter.',
    builtIn: true,
    segments: [
      ramp(480, 0.45, 0.7, { label: 'Einfahren' }),
      steady(120, 0.8), steady(120, 0.9), steady(120, 1.0), steady(120, 1.1),
      steady(120, 1.0), steady(120, 0.9), steady(120, 0.8),
      steady(240, 0.55, { label: 'Erholung' }), steady(300, 0.75, { label: 'Tempo' }),
      ramp(420, 0.6, 0.4, { label: 'Ausfahren' }),
    ],
  },
  rampTestWorkout(),
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ZONES, zoneFor, zoneWatts, LIBRARY, workoutDuration, segmentAt, segmentFraction, segmentWatts,
    segmentRelative, estimateLoad, formatDuration, parseZwo, rampTestWorkout, bestAverage, ftpFromRamp,
    accuracy, starsFor, DEFAULT_FTP, RAMP_WARMUP_S,
  };
}
