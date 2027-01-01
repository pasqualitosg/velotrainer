'use strict';
// ---------------------------------------------------------------------------
// game.js – Motivation: Höhenmeter, Pass-Stufen, Wochenserie, Abzeichen.
// Reine Funktionen, im Browser global, unter Node per require() testbar.
//
// Idee «Passjagd»: Jede Fahrt sammelt Höhenmeter. Sie werden physikalisch aus
// der geleisteten Arbeit berechnet (Arbeit = Masse · g · Höhe). Mit jeder
// Stufe erklimmst du einen höheren Schweizer Pass.
// ---------------------------------------------------------------------------

const PASSES = [
  { name: 'Brünigpass', alt: 1008 },
  { name: 'Ibergeregg', alt: 1406 },
  { name: 'Jaunpass', alt: 1509 },
  { name: 'Glaubenberg', alt: 1543 },
  { name: 'Pragelpass', alt: 1550 },
  { name: 'Malojapass', alt: 1815 },
  { name: 'Lukmanierpass', alt: 1915 },
  { name: 'Klausenpass', alt: 1948 },
  { name: 'Grosse Scheidegg', alt: 1962 },
  { name: 'Simplonpass', alt: 2005 },
  { name: 'Oberalppass', alt: 2044 },
  { name: 'San Bernardino', alt: 2065 },
  { name: 'Gotthardpass', alt: 2106 },
  { name: 'Splügenpass', alt: 2113 },
  { name: 'Grimselpass', alt: 2164 },
  { name: 'Sustenpass', alt: 2224 },
  { name: 'Julierpass', alt: 2284 },
  { name: 'Albulapass', alt: 2312 },
  { name: 'Berninapass', alt: 2328 },
  { name: 'Flüelapass', alt: 2383 },
  { name: 'Furkapass', alt: 2429 },
  { name: 'Nufenenpass', alt: 2478 },
  { name: 'Umbrailpass', alt: 2501 },
];

const GAME_GRAVITY = 9.81;

// Höhenmeter aus Arbeit (kJ) und Gesamtgewicht (kg)
function hmFromWork(kJ, mass) {
  if (!(mass > 0) || !(kJ > 0)) return 0;
  return (kJ * 1000) / (mass * GAME_GRAVITY);
}

// Stufe aus gesamten Höhenmetern. Jede Stufe verlangt die Passhöhe des
// nächsten Passes in Höhenmetern.
function levelInfo(totalHm) {
  let rest = Math.max(0, totalHm);
  for (let i = 0; i < PASSES.length; i++) {
    const p = PASSES[i];
    if (rest < p.alt) {
      return {
        level: i + 1,
        pass: p,
        climbed: rest,
        remaining: p.alt - rest,
        fraction: rest / p.alt,
        conquered: PASSES.slice(0, i),
        done: false,
      };
    }
    rest -= p.alt;
  }
  const last = PASSES[PASSES.length - 1];
  return {
    level: PASSES.length + 1, pass: last, climbed: last.alt, remaining: 0, fraction: 1,
    conquered: PASSES.slice(), done: true, extra: rest,
  };
}

// --- Kalenderwochen (ISO) ---------------------------------------------------------

function isoWeekKey(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function previousWeekKey(key) {
  const [y, w] = key.split('-W').map(Number);
  // Donnerstag der Woche bestimmen, dann 7 Tage zurück
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const day = jan4.getUTCDay() || 7;
  const thursday = new Date(jan4);
  thursday.setUTCDate(jan4.getUTCDate() - day + 4 + (w - 1) * 7 - 7);
  return isoWeekKey(new Date(thursday.getUTCFullYear(), thursday.getUTCMonth(), thursday.getUTCDate()));
}

// Wochenserie: Wochen in Folge, in denen das Wochenziel (Minuten) erreicht wurde.
// Die laufende Woche zählt mit, sobald das Ziel erreicht ist; sonst bleibt die
// Serie der Vorwochen bestehen (die Woche ist ja noch nicht vorbei).
function weekStreak(weeks, goalMin, now = new Date()) {
  let key = isoWeekKey(now);
  let streak = 0;
  if ((weeks[key] || 0) >= goalMin) streak = 1;
  key = previousWeekKey(key);
  for (let i = 0; i < 520; i++) {
    if ((weeks[key] || 0) >= goalMin) { streak++; key = previousWeekKey(key); } else break;
  }
  return streak;
}

// --- Profil -------------------------------------------------------------------------

function newProfile() {
  return {
    totalHm: 0, totalKm: 0, totalKj: 0, totalSeconds: 0, rides: 0,
    workoutsDone: 0, badges: {}, weeks: {}, bestStreak: 0, history: [], climbs: {}, world: {},
  };
}

// --- Abzeichen ------------------------------------------------------------------------
// check(ride, profileNachher, ctx) → true, wenn verdient.
// ride: { seconds, kJ, km, maxPower, steepSeconds, cadence95Seconds, startHour,
//         workout?: { completed, stars, rampTest } }

// Mehrere Etappen in Italien zählen als ein Land
const SAME_COUNTRY = { 'welt-montepulciano': 'welt-toskana', 'welt-gracciano': 'welt-toskana', 'welt-caggiole': 'welt-toskana' };
function worldCountries(p) { return new Set(Object.keys(p.world || {}).map((id) => SAME_COUNTRY[id] || id)).size; }

const BADGES = [
  { id: 'erste-fahrt', name: 'Erste Kurbelumdrehung', text: 'Erste Fahrt mit der App', symbol: '1',
    check: (r) => r.seconds >= 60 },
  { id: 'halbe-stunde', name: 'Halbe Stunde', text: '30 Minuten am Stück gefahren', symbol: '30',
    check: (r) => r.seconds >= 1800 },
  { id: 'stundenfahrt', name: 'Stundenfahrt', text: '60 Minuten am Stück gefahren', symbol: '60',
    check: (r) => r.seconds >= 3600 },
  { id: 'erstes-workout', name: 'Nach Plan', text: 'Erstes Workout bis zum Schluss gefahren', symbol: '✓',
    check: (r) => Boolean(r.workout && r.workout.completed) },
  { id: 'volltreffer', name: 'Volltreffer', text: 'Drei Sterne in einem Workout', symbol: '★',
    check: (r) => Boolean(r.workout && r.workout.stars >= 3) },
  { id: 'ftp-test', name: 'Kennt seine Zahl', text: 'FTP-Rampentest abgeschlossen', symbol: 'FTP',
    check: (r) => Boolean(r.workout && r.workout.rampTest && r.workout.ftp) },
  { id: 'bergziege', name: 'Bergziege', text: '10 Minuten mit mindestens 6 % Steigung', symbol: '▲',
    check: (r) => r.steepSeconds >= 600 },
  { id: 'kraftwerk', name: 'Kraftwerk', text: '500 kJ in einer Fahrt', symbol: 'kJ',
    check: (r) => r.kJ >= 500 },
  { id: 'sprinter', name: 'Sprinter', text: 'Mindestens 500 W getreten', symbol: '⚡',
    check: (r) => r.maxPower >= 500 },
  { id: 'kadenz', name: 'Flinke Beine', text: '5 Minuten mit mindestens 95 U/min', symbol: '↻',
    check: (r) => r.cadence95Seconds >= 300 },
  { id: 'fruehaufsteher', name: 'Frühaufsteher', text: 'Vor 7 Uhr losgefahren', symbol: '☀',
    check: (r) => r.seconds >= 600 && r.startHour < 7 },
  { id: 'erster-pass', name: 'Passhöhe!', text: 'Den ersten Pass in der App bezwungen', symbol: '⛰',
    check: (r) => Boolean(r.climb && r.climb.completed) },
  { id: 'drei-paesse', name: 'Drei Pässe', text: 'Drei verschiedene Pässe bezwungen', symbol: '3P',
    check: (r, p) => Object.keys(p.climbs || {}).length >= 3 },
  { id: 'gold-am-berg', name: 'Gold am Berg', text: 'An einem Pass die Goldzeit unterboten', symbol: 'Au',
    check: (r) => Boolean(r.climb && r.climb.completed && r.climb.medal === 'gold') },
  { id: 'fuenf-paesse', name: 'Passsammler', text: 'Fünf verschiedene Pässe im Stempelheft', symbol: '5P',
    check: (r, p) => Object.keys(p.climbs || {}).length >= 5 },
  { id: 'tremola', name: 'Tremola', text: 'Gotthard über das Kopfsteinpflaster der Tremola', symbol: 'G',
    check: (r) => Boolean(r.climb && r.climb.completed && r.climb.id === 'gotthard-airolo') },
  { id: 'dach', name: 'Dach der Schweiz', text: 'Umbrailpass, der höchste Strassenpass der Schweiz', symbol: '2501',
    check: (r) => Boolean(r.climb && r.climb.completed && r.climb.id === 'umbrail-santamaria') },
  { id: 'erste-reise', name: 'Grenzübertritt', text: 'Die erste Etappe der Weltreise geschafft', symbol: '✈',
    check: (r) => Boolean(r.workout && r.workout.world && r.workout.completed) },
  { id: 'drei-laender', name: 'Drei Stempel', text: 'Drei Länder im Reisepass', symbol: '3L',
    check: (r, p) => worldCountries(p) >= 3 },
  { id: 'weltreise', name: 'Einmal um die Welt', text: 'Alle neun Länder der Weltreise befahren', symbol: '9L',
    check: (r, p) => worldCountries(p) >= 9 },
  { id: 'sammler', name: 'Sammelfieber', text: '90 % der Sammelstücke einer Etappe geholt', symbol: '◆',
    check: (r) => { const w = r.workout && r.workout.completed && r.workout.world; return Boolean(w && w.itemsTotal && w.items >= w.itemsTotal * 0.9); } },
  { id: 'taktgefuehl', name: 'Taktgefühl', text: '20 goldene Sammelstücke in einer Etappe', symbol: '♪',
    check: (r) => Boolean(r.workout && r.workout.world && r.workout.world.gold >= 20) },
  { id: 'dach-der-welt', name: 'Königsetappe', text: 'Nepal, das Dach der Welt, bezwungen', symbol: '8849',
    check: (r) => Boolean(r.workout && r.workout.completed && r.workout.world && r.workout.id === 'welt-nepal') },
  { id: '100-km', name: 'Hunderter', text: 'Insgesamt 100 km gefahren', symbol: '100',
    check: (r, p) => p.totalKm >= 100 },
  { id: 'serie-3', name: 'Dranbleiben', text: 'Wochenziel 3 Wochen in Folge erreicht', symbol: '3×',
    check: (r, p, ctx) => ctx.streak >= 3 },
  { id: 'stufe-5', name: 'Passjäger', text: 'Stufe 5 erreicht (Pragelpass)', symbol: 'V',
    check: (r, p) => levelInfo(p.totalHm).level >= 5 },
  { id: 'furka', name: 'Furka-Bezwinger', text: 'Alle Pässe bis zur Furka erklommen', symbol: 'F',
    check: (r, p) => levelInfo(p.totalHm).level > PASSES.findIndex((x) => x.name === 'Furkapass') + 1 },
];

// Reisepass der Weltreise: ein Eintrag je Etappe, mit bestem Ergebnis
function stampPassport(store, id, result, now = new Date()) {
  const prev = (store || {})[id];
  return {
    ...(store || {}),
    [id]: {
      count: (prev ? prev.count : 0) + 1, first: prev ? prev.first : now.toISOString(), last: now.toISOString(),
      items: Math.max(prev ? prev.items : 0, result.items || 0), itemsTotal: result.itemsTotal || 0,
      gold: Math.max(prev ? prev.gold : 0, result.gold || 0), stars: Math.max(prev ? prev.stars : 0, result.stars || 0),
      // Bestzeit gibt es nur auf echten Strecken
      ...(result.time || (prev && prev.time) ? { time: Math.min(result.time || Infinity, (prev && prev.time) || Infinity) } : {}),
    },
  };
}

// Bonus für Workout-Sterne: +5 / +10 / +20 % Höhenmeter
const STAR_BONUS = [0, 0.05, 0.10, 0.20];

// Fahrt auswerten: neues Profil, verdiente Höhenmeter, neue Abzeichen
function evaluateRide(profile, ride, opts = {}) {
  const mass = opts.mass || 85;
  const goalMin = opts.weekGoalMin || 120;
  const now = opts.now || new Date();
  const p = JSON.parse(JSON.stringify(profile || newProfile()));

  const before = levelInfo(p.totalHm);
  const baseHm = hmFromWork(ride.kJ, mass);
  const stars = ride.workout ? ride.workout.stars || 0 : 0;
  const bonusHm = baseHm * STAR_BONUS[stars];
  const hm = baseHm + bonusHm;

  p.totalHm += hm;
  p.totalKm += ride.km || 0;
  p.totalKj += ride.kJ || 0;
  p.totalSeconds += ride.seconds || 0;
  p.rides += 1;
  if (ride.workout && ride.workout.completed) p.workoutsDone += 1;
  // Pass bezwungen: Bestzeit führen
  let climbResult = null;
  if (ride.climb && ride.climb.completed) {
    p.climbs = p.climbs || {};
    const prev = p.climbs[ride.climb.id];
    const best = prev ? Math.min(prev.best, ride.climb.seconds) : ride.climb.seconds;
    const newBest = !prev || ride.climb.seconds < prev.best;
    climbResult = { prevBest: prev ? prev.best : null, newBest, count: prev ? prev.count + 1 : 1 };
    const rank = { gold: 3, silber: 2, bronze: 1 };
    const medal = ride.climb.medal || null;
    const bestMedal = prev && (rank[prev.medal] || 0) >= (rank[medal] || 0) ? prev.medal || null : medal;
    p.climbs[ride.climb.id] = {
      name: ride.climb.name, best, count: climbResult.count, last: now.toISOString(),
      first: prev ? prev.first || prev.last : now.toISOString(), medal: bestMedal,
      splits: newBest ? (ride.climb.splits || null) : (prev.splits || null),
    };
  }
  if (ride.workout && ride.workout.world && ride.workout.completed) {
    p.world = stampPassport(p.world, ride.workout.id, { ...ride.workout.world, stars }, now);
  }
  const wk = isoWeekKey(now);
  p.weeks[wk] = (p.weeks[wk] || 0) + (ride.seconds || 0) / 60;
  const streak = weekStreak(p.weeks, goalMin, now);
  p.bestStreak = Math.max(p.bestStreak || 0, streak);

  const ctx = { streak };
  const newBadges = [];
  for (const b of BADGES) {
    if (p.badges[b.id]) continue;
    let ok = false;
    try { ok = b.check(ride, p, ctx); } catch (e) { ok = false; }
    if (ok) {
      p.badges[b.id] = now.toISOString();
      newBadges.push(b);
    }
  }

  const after = levelInfo(p.totalHm);
  const summary = {
    id: ride.id || null, date: now.toISOString(), seconds: ride.seconds, km: ride.km, kJ: ride.kJ,
    avgPower: ride.avgPower, hm: Math.round(hm), stars,
    workout: ride.workout ? ride.workout.name : ride.climb ? ride.climb.name : null,
  };
  p.history = [summary, ...(p.history || [])].slice(0, 50);

  return {
    profile: p, hm, baseHm, bonusHm, newBadges, before, after,
    levelUp: after.level > before.level, streak, climbResult,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PASSES, BADGES, hmFromWork, levelInfo, isoWeekKey, previousWeekKey, weekStreak,
    newProfile, evaluateRide, worldCountries, stampPassport, STAR_BONUS,
  };
}
