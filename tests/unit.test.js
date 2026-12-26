'use strict';
// Unit-Tests für die Beta (ohne Browser). Start: node tests/unit.test.js
const assert = require('node:assert/strict');
const f = require('../beta/ftms.js');
const w = require('../beta/workouts.js');
const g = require('../beta/game.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { console.error(`✗ ${name}\n  ${err.message}`); process.exitCode = 1; }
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

console.log(`${passed} Tests bestanden${process.exitCode ? ', es gibt Fehler' : ''}.`);
