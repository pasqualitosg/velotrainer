'use strict';
// ---------------------------------------------------------------------------
// climbs.js – Pass-Fahrten: Schweizer Pässe als Trainingsstrecken.
// Reine Funktionen, im Browser global, unter Node per require() testbar.
//
// Eckdaten (Start, Passhöhe, Länge, Höhenmeter, Ø, max.) aus cols-cyclisme.com,
// ergänzt mit climbfinder.com, quaeldich.de und komoot (Stand Dez. 2026).
// Der Verlauf innerhalb der Strecke ist aus Streckenbeschreibungen ANGENÄHERT
// (Abschnitte mit typischer Steigung), bis eine GPX-Datei mit echten Höhen
// geladen wird. Dann gilt das echte Profil.
// ---------------------------------------------------------------------------

const PROFILE_STEP_M = 100;      // Auflösung des Profils
const COBBLE_CRR = 0.008;        // Kopfsteinpflaster (Tremola) rollt schwerer

// sections: [bisKm, typische Steigung %], in Fahrtrichtung
// landmarks: Orte und Wegmarken für die Fahrtansicht
const CLIMB_DATA = [
  {
    id: 'bruenig-meiringen', name: 'Brünigpass', from: 'Meiringen', startAlt: 596, summitAlt: 1008,
    lengthKm: 6.2, gain: 412, avg: 6.65, max: 10.7, hairpins: 3, region: 'Bern / Obwalden',
    text: 'Kurz und knackig: der ideale Einstieg in die Passjagd.',
    sections: [[1.5, 7.2], [4.5, 6.4], [6.2, 6.6]],
    landmarks: [{ km: 0, kind: 'village', name: 'Meiringen' }],
  },
  {
    id: 'oberalp-andermatt', name: 'Oberalppass', from: 'Andermatt', startAlt: 1444, summitAlt: 2044,
    lengthKm: 10.6, gain: 602, avg: 5.7, max: 8.1, hairpins: 8, region: 'Uri / Graubünden',
    text: 'Weite Kehren über dem Urserental, oben flacher bis zum Leuchtturm am Oberalpsee.',
    sections: [[7, 6.8], [10.6, 3.3]],
    landmarks: [{ km: 0, kind: 'village', name: 'Andermatt' }, { km: 9.6, kind: 'lake', name: 'Oberalpsee' }],
  },
  {
    id: 'lukmanier-disentis', name: 'Lukmanierpass', from: 'Disentis', startAlt: 1075, summitAlt: 1914,
    lengthKm: 18.0, gain: 839, avg: 4.66, max: 10.3, hairpins: 5, region: 'Graubünden / Tessin',
    text: 'Steiler Start aus Disentis, danach lange und gleichmässig durch die Val Medel.',
    sections: [[2, 8.8], [14, 3.5], [18, 6.1]],
    landmarks: [{ km: 0, kind: 'village', name: 'Disentis' }, { km: 17.4, kind: 'lake', name: 'Lai da Sontga Maria' }],
  },
  {
    id: 'klausen-linthal', name: 'Klausenpass', from: 'Linthal', startAlt: 662, summitAlt: 1948,
    lengthKm: 22.1, gain: 1286, avg: 5.8, max: 9.0, hairpins: 24, region: 'Glarus / Uri',
    text: 'Kehren ab Linthal, flach durch den Urnerboden, dann die Steilwand unter dem Clariden mit der Chlus. Beispiel für die Fahrtansicht.',
    sections: [[8.6, 7.3], [13.1, 1.8], [20.0, 7.8], [22.1, 4.5]],
    landmarks: [
      { km: 0, kind: 'village', name: 'Linthal' },
      { km: 1.0, kind: 'cobbles-sign', name: 'Pflästerung in den Kehren' },
      { km: 8.6, kind: 'border', name: 'Kantonsgrenze Glarus / Uri' },
      { km: 10.6, kind: 'village', name: 'Urnerboden' },
      { km: 11.5, kind: 'cows', name: 'Alpweiden Urnerboden' },
      { km: 14.5, kind: 'cliff', name: 'Claridenwand' },
      { km: 17.2, kind: 'gorge', name: 'Chlus' },
      { km: 20.0, kind: 'village', name: 'Vorfrutt' },
    ],
    scenery: { cliffLeft: [13.5, 18.5], pasture: [8.6, 13.1] },
  },
  {
    id: 'furka-realp', name: 'Furkapass', from: 'Realp', startAlt: 1538, summitAlt: 2431,
    lengthKm: 12.3, gain: 893, avg: 7.26, max: 11.3, hairpins: 10, region: 'Uri / Wallis',
    text: 'Drei Teile: fordernd zu Beginn, dann etwas ruhiger, oben wieder steil bis 2431 m.',
    sections: [[4, 8.5], [8, 6.0], [12.3, 7.3]],
    landmarks: [{ km: 0, kind: 'village', name: 'Realp' }, { km: 6.5, kind: 'rail', name: 'Dampfbahn Furka-Bergstrecke' }],
  },
  {
    id: 'gotthard-airolo', name: 'Gotthardpass (Tremola)', from: 'Airolo', startAlt: 1176, summitAlt: 2108,
    lengthKm: 12.7, gain: 932, avg: 7.34, max: 11.4, hairpins: 36, region: 'Tessin / Uri',
    text: 'Die legendäre Tremola: Dutzende Kehren, im oberen Teil auf Kopfsteinpflaster.',
    sections: [[6, 6.8], [11.5, 8.0], [12.7, 6.0]],
    cobbles: [[6, 12.7]],
    landmarks: [{ km: 0, kind: 'village', name: 'Airolo' }, { km: 6, kind: 'cobbles-sign', name: 'Tremola: Kopfsteinpflaster' }, { km: 12.3, kind: 'lake', name: 'Lago della Piazza' }],
  },
  {
    id: 'ibergeregg-schwyz', name: 'Ibergeregg', from: 'Schwyz', startAlt: 517, summitAlt: 1406,
    lengthKm: 10.3, gain: 889, avg: 8.6, max: 14, hairpins: 6, region: 'Schwyz',
    text: 'Gleich ab Schwyz steil durch den Wald, oben Aussicht auf Mythen und Vierwaldstättersee.',
    sections: [[4, 9.6], [8.5, 8.6], [10.3, 6.4]],
    landmarks: [{ km: 0, kind: 'village', name: 'Schwyz' }, { km: 4, kind: 'village', name: 'Gschwend' }],
  },
  {
    id: 'pragel-muotathal', name: 'Pragelpass', from: 'Muotathal', startAlt: 610, summitAlt: 1550,
    lengthKm: 12.0, gain: 940, avg: 7.83, max: 13.8, hairpins: 2, region: 'Schwyz / Glarus',
    text: 'Brutal steiler Beginn mit Rampen über 12 %, gegen oben flacher. Am Wochenende autofrei.',
    sections: [[5.5, 11.4], [9, 6.0], [12, 3.6]],
    landmarks: [{ km: 0, kind: 'village', name: 'Muotathal' }],
  },
  {
    id: 'susten-wassen', name: 'Sustenpass', from: 'Wassen', startAlt: 951, summitAlt: 2259,
    lengthKm: 17.4, gain: 1308, avg: 7.52, max: 10, hairpins: 3, region: 'Uri / Bern',
    text: 'Sehr gleichmässig, kaum Erholung. Oben durch den Scheiteltunnel, Passschild 2224 m.',
    sections: [[17.4, 7.5]],
    landmarks: [{ km: 0, kind: 'village', name: 'Wassen' }, { km: 6, kind: 'village', name: 'Meien' }],
  },
  {
    id: 'grimsel-innertkirchen', name: 'Grimselpass', from: 'Innertkirchen', startAlt: 625, summitAlt: 2165,
    lengthKm: 26.0, gain: 1540, avg: 5.92, max: 10, hairpins: 15, region: 'Bern / Wallis',
    text: 'Lang und stetig durchs Haslital, vorbei an Stauseen bis auf 2165 m.',
    sections: [[7, 5.9], [18, 6.5], [21, 4.0], [26, 6.5]],
    landmarks: [{ km: 0, kind: 'village', name: 'Innertkirchen' }, { km: 7, kind: 'village', name: 'Guttannen' }, { km: 20, kind: 'lake', name: 'Räterichsbodensee' }, { km: 24.5, kind: 'lake', name: 'Grimselsee' }],
  },
  {
    id: 'scheidegg-meiringen', name: 'Grosse Scheidegg', from: 'Meiringen', startAlt: 700, summitAlt: 1962,
    lengthKm: 16.4, gain: 1262, avg: 7.7, max: 17, hairpins: 6, region: 'Bern',
    text: 'Unregelmässig: steile Rampen bis 17 %, dazwischen flache Alpen im Rosenlauital. Autofrei.',
    sections: [[7, 10], [11, 4.5], [16.4, 8.5]],
    landmarks: [{ km: 0, kind: 'village', name: 'Meiringen' }, { km: 9, kind: 'village', name: 'Rosenlaui' }],
  },
  {
    id: 'nufenen-ulrichen', name: 'Nufenenpass', from: 'Ulrichen', startAlt: 1346, summitAlt: 2478,
    lengthKm: 13.3, gain: 1132, avg: 8.51, max: 10.5, hairpins: 14, region: 'Wallis / Tessin',
    text: 'Fast ohne Pause über 8 %, nur bei Kilometer 4 ein kurzes Flachstück. Zweithöchster Pass der Schweiz.',
    sections: [[0.8, 1], [3.5, 9], [5, 3], [13.3, 9.4]],
    landmarks: [{ km: 0, kind: 'village', name: 'Ulrichen' }],
  },
  {
    id: 'umbrail-santamaria', name: 'Umbrailpass', from: 'Santa Maria', startAlt: 1377, summitAlt: 2503,
    lengthKm: 13.2, gain: 1126, avg: 8.53, max: 12, hairpins: 36, region: 'Graubünden',
    text: 'Höchster Strassenpass der Schweiz: 36 Kehren durch die Val Muraunza, ohne Verpflegung unterwegs.',
    sections: [[2, 7.5], [11, 9.0], [13.2, 7.5]],
    landmarks: [{ km: 0, kind: 'village', name: 'Santa Maria' }],
  },
];

// --- Schwierigkeit -----------------------------------------------------------
// FIETS-Index (Fiets-Magazin): Höhenmeter² / (Länge in m · 10) + (Passhöhe − 1000) / 1000
function fietsIndex(gain, lengthM, summitAlt) {
  if (!(lengthM > 0)) return 0;
  return (gain * gain) / (lengthM * 10) + Math.max(0, summitAlt - 1000) / 1000;
}

const DIFFICULTY = ['', 'leicht', 'mittel', 'anspruchsvoll', 'schwer', 'sehr schwer'];

function difficultyLevel(c) {
  const f = fietsIndex(c.gain, c.lengthKm * 1000, c.summitAlt);
  let level = f < 4 ? 1 : f < 6 ? 2 : f < 8.5 ? 3 : f < 10.5 ? 4 : 5;
  if (c.max >= 13 && level < 5) level++;   // sehr steile Rampen machen es härter
  return level;
}

// --- Profil ---------------------------------------------------------------------
function seeded(seedStr) {
  let h = 2166136261;
  for (const ch of seedStr) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}

// Angenähertes Profil aus Abschnitten: Steigung je 100 m, exakt auf die Höhenmeter skaliert
function buildProfile(c) {
  const n = Math.max(1, Math.round((c.lengthKm * 1000) / PROFILE_STEP_M));
  const rnd = seeded(c.id);
  const grades = [];
  let phase = rnd() * 6;
  for (let i = 0; i < n; i++) {
    const km = ((i + 0.5) * PROFILE_STEP_M) / 1000;
    const sec = c.sections.find((s) => km <= s[0]) || c.sections[c.sections.length - 1];
    phase += 0.35 + rnd() * 0.3;
    const wobble = Math.sin(phase) * 0.12 + (rnd() - 0.5) * 0.12;
    grades.push(sec[1] * (1 + wobble));
  }
  // Auf die echten Höhenmeter skalieren
  const sum = grades.reduce((a, g) => a + (g / 100) * PROFILE_STEP_M, 0);
  const lastStep = c.lengthKm * 1000 - (n - 1) * PROFILE_STEP_M;
  const factor = sum > 0 ? c.gain / sum : 1;
  const capped = grades.map((g) => Math.min(c.max, Math.round(g * factor * 10) / 10));
  return makeProfile(capped, c.startAlt, lastStep);
}

// Aus Steigungen (je 100 m) Distanz- und Höhenreihe machen
function makeProfile(grades, startAlt, lastStep = PROFILE_STEP_M) {
  const pts = [{ d: 0, alt: startAlt }];
  let alt = startAlt;
  let d = 0;
  grades.forEach((g, i) => {
    const step = i === grades.length - 1 ? lastStep : PROFILE_STEP_M;
    d += step;
    alt += (g / 100) * step;
    pts.push({ d, alt });
  });
  return { grades, pts, length: d };
}

function profileStats(profile) {
  let gain = 0;
  let max = -99;
  for (let i = 1; i < profile.pts.length; i++) {
    const dh = profile.pts[i].alt - profile.pts[i - 1].alt;
    if (dh > 0) gain += dh;
  }
  for (const g of profile.grades) max = Math.max(max, g);
  const first = profile.pts[0].alt;
  const last = profile.pts[profile.pts.length - 1].alt;
  return {
    lengthKm: Math.round(profile.length / 100) / 10,
    gain: Math.round(gain),
    avg: Math.round(((last - first) / profile.length) * 1000) / 10,
    max: Math.round(max * 10) / 10,
    startAlt: Math.round(first),
    summitAlt: Math.round(last),
  };
}

// Steigung (%) und Höhe an Position d (m)
function gradeAt(profile, d) {
  const i = Math.min(profile.grades.length - 1, Math.max(0, Math.floor(d / PROFILE_STEP_M)));
  return profile.grades[i];
}
function altAt(profile, d) {
  const pts = profile.pts;
  if (d <= 0) return pts[0].alt;
  if (d >= profile.length) return pts[pts.length - 1].alt;
  const i = Math.min(pts.length - 2, Math.floor(d / PROFILE_STEP_M));
  const a = pts[i];
  const b = pts[i + 1];
  return a.alt + ((b.alt - a.alt) * (d - a.d)) / (b.d - a.d);
}
// Durchschnittssteigung der nächsten Meter (für «Gleich kommt …»)
function gradeAhead(profile, d, meters) {
  const end = Math.min(profile.length, d + meters);
  if (end <= d) return 0;
  return ((altAt(profile, end) - altAt(profile, d)) / (end - d)) * 100;
}
function isCobbled(c, d) {
  const km = d / 1000;
  return Boolean(c.cobbles && c.cobbles.some(([a, b]) => km >= a && km <= b));
}

// --- GPX-Import: echte Höhendaten -------------------------------------------------
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function parseGpx(xml) {
  if (typeof xml !== 'string' || !/<gpx[\s>]/i.test(xml)) throw new Error('Das ist keine GPX-Datei.');
  const pts = [];
  const re = /<(trkpt|rtept)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/gi;
  let m;
  while ((m = re.exec(xml))) {
    const lat = /lat\s*=\s*["']([-\d.]+)["']/i.exec(m[2]);
    const lon = /lon\s*=\s*["']([-\d.]+)["']/i.exec(m[2]);
    const ele = m[4] ? /<ele>\s*([-\d.]+)\s*<\/ele>/i.exec(m[4]) : null;
    if (lat && lon) pts.push({ lat: Number(lat[1]), lon: Number(lon[1]), ele: ele ? Number(ele[1]) : null });
  }
  if (pts.length < 2) throw new Error('In der GPX-Datei wurden keine Streckenpunkte gefunden.');
  const withEle = pts.filter((p) => p.ele !== null).length;
  if (withEle < pts.length * 0.9) {
    throw new Error('Die GPX-Datei enthält keine Höhendaten. Exportiere sie mit Höhen, z. B. aus map.geo.admin.ch (swisstopo), Komoot oder Bikemap.');
  }
  const nameM = /<name>([\s\S]*?)<\/name>/i.exec(xml);
  return { name: nameM ? nameM[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : '', pts: pts.filter((p) => p.ele !== null) };
}

// GPX-Punkte → Profil im 100-m-Raster (Höhen geglättet) + vereinfachte Strecke
function profileFromTrack(trackPts) {
  const cum = [0];
  for (let i = 1; i < trackPts.length; i++) {
    const p = trackPts[i - 1];
    const q = trackPts[i];
    cum.push(cum[i - 1] + haversine(p.lat, p.lon, q.lat, q.lon));
  }
  const total = cum[cum.length - 1];
  if (total < 500) throw new Error('Die Strecke ist kürzer als 500 m.');
  // Höhe an Distanz d (linear interpoliert)
  let j = 0;
  const eleAt = (d) => {
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const span = cum[j + 1] - cum[j] || 1;
    return trackPts[j].ele + ((trackPts[j + 1].ele - trackPts[j].ele) * (d - cum[j])) / span;
  };
  const samples = [];
  for (let d = 0; d <= total; d += 20) samples.push(eleAt(d));
  samples.push(trackPts[trackPts.length - 1].ele);
  // Glätten (gleitender Mittelwert über ±100 m), Messrauschen der Höhen dämpfen
  const smooth = samples.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - 5); k <= Math.min(samples.length - 1, i + 5); k++) { s += samples[k]; n++; }
    return s / n;
  });
  const steps = Math.max(1, Math.ceil(total / PROFILE_STEP_M));
  const grades = [];
  const altAtD = (d) => smooth[Math.min(smooth.length - 1, Math.round(d / 20))];
  for (let i = 0; i < steps; i++) {
    const d0 = i * PROFILE_STEP_M;
    const d1 = Math.min(total, d0 + PROFILE_STEP_M);
    const g = ((altAtD(d1) - altAtD(d0)) / Math.max(1, d1 - d0)) * 100;
    grades.push(Math.round(Math.max(-25, Math.min(25, g)) * 10) / 10);
  }
  const lastStep = total - (steps - 1) * PROFILE_STEP_M;
  const profile = makeProfile(grades, altAtD(0), lastStep);
  // Strecke für die Karte: höchstens ~400 Punkte
  const every = Math.max(1, Math.ceil(trackPts.length / 400));
  const route = trackPts.filter((_, i) => i % every === 0 || i === trackPts.length - 1).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5]);
  return { profile, route };
}

// Pass-Objekt für die App: Eckdaten + Profil (echt, wenn GPX geladen)
function climbWithProfile(c, real) {
  if (real && real.grades) {
    const profile = makeProfile(real.grades, real.startAlt, real.lastStep || PROFILE_STEP_M);
    return { ...c, profile, real: true, route: real.route || null, stats: profileStats(profile) };
  }
  const profile = buildProfile(c);
  return { ...c, profile, real: false, route: null, stats: profileStats(profile) };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CLIMB_DATA, PROFILE_STEP_M, COBBLE_CRR, fietsIndex, difficultyLevel, DIFFICULTY, buildProfile, makeProfile,
    profileStats, gradeAt, altAt, gradeAhead, isCobbled, haversine, parseGpx, profileFromTrack, climbWithProfile,
  };
}
