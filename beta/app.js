'use strict';

// Muss bei jeder Änderung erhöht werden – gleiche Nummer wie ?v= in index.html (alle Dateien)
const APP_VERSION = 7;

// Benötigt: ftms.js, workouts.js, game.js (vorher geladen)

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const fmtInt = (n) => Math.round(n).toLocaleString('de-CH');
  const fmt1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

  // =========================================================================
  // Speicher (nur auf diesem Gerät)
  // =========================================================================
  const STORE = { settings: 'vt.settings', profile: 'vt.profile', workouts: 'vt.workouts', best: 'vt.best' };
  const DEFAULT_SETTINGS = {
    ftp: DEFAULT_FTP, mass: 90, trainerMass: DEFAULT_TRAINER_MASS, difficulty: 100, weekGoal: 120,
    autoPause: true, wakeLock: true, crr: DEFAULT_CRR, cw: DEFAULT_CW, calibratedAt: null, ftpSetAt: null,
  };

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (err) { /* privater Modus o. ä. */ }
  }

  const settings = { ...DEFAULT_SETTINGS, ...load(STORE.settings, {}) };
  let profile = { ...newProfile(), ...load(STORE.profile, {}) };
  let customWorkouts = load(STORE.workouts, []);
  const bestStars = load(STORE.best, {});

  // =========================================================================
  // UI-Elemente
  // =========================================================================
  const ui = {
    status: $('status'), connectBtn: $('connectBtn'), disconnectBtn: $('disconnectBtn'), demoBtn: $('demoBtn'),
    unsupported: $('unsupported'),
    power: $('power'), cadence: $('cadence'), speed: $('speed'),
    targetPower: $('targetPower'), targetZone: $('targetZone'), ergRange: $('ergRange'),
    ergStartBtn: $('ergStartBtn'), ergState: $('ergState'),
    gradeValue: $('gradeValue'), gradeRoad: $('gradeRoad'), simInfo: $('simInfo'),
    simStartBtn: $('simStartBtn'), simState: $('simState'),
    stopBtns: $$('.js-stop'),
    modePicker: $('modePicker'), panelErg: $('panel-erg'), panelSim: $('panel-sim'), panelWorkout: $('panel-workout'),
    rideBar: $('rideBar'), rideTime: $('rideTime'), rideKm: $('rideKm'), rideKj: $('rideKj'), rideHm: $('rideHm'),
    rideEndBtn: $('rideEndBtn'),
    log: $('log'), deviceInfo: $('deviceInfo'),
    copyLogBtn: $('copyLogBtn'), shareLogBtn: $('shareLogBtn'), clearLogBtn: $('clearLogBtn'),
    toast: $('toast'),
  };

  // =========================================================================
  // Log (zwei Puffer wie in Version 6)
  // =========================================================================
  const logEvents = [];
  const logData = [];
  let logSeq = 0;
  let dataPackets = 0;
  let dataDuplicates = 0;
  let logRenderPending = false;

  function timestamp() {
    const d = new Date();
    const pad = (n, l = 2) => String(n).padStart(l, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  }
  function pushLimited(list, max, entry) {
    list.push(entry);
    if (list.length > max) list.splice(0, list.length - max);
  }
  function dataLine(e) { return `${e.time}  ${e.hex}  | ${e.text}` + (e.count > 1 ? `  (×${e.count})` : ''); }
  function logLines() {
    const out = [];
    let i = 0;
    let j = 0;
    while (i < logEvents.length || j < logData.length) {
      if (j >= logData.length || (i < logEvents.length && logEvents[i].seq < logData[j].seq)) out.push(logEvents[i++].line);
      else out.push(dataLine(logData[j++]));
    }
    return out;
  }
  function renderLog() {
    if (logRenderPending) return;
    logRenderPending = true;
    const draw = () => {
      logRenderPending = false;
      if (!ui.log.closest('details').open) return; // nur zeichnen, wenn sichtbar
      ui.log.textContent = logLines().join('\n');
      ui.log.scrollTop = ui.log.scrollHeight;
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(draw); else setTimeout(draw, 0);
  }
  function log(msg) {
    pushLimited(logEvents, LOG_MAX_EVENTS, { seq: logSeq++, line: `${timestamp()}  ${msg}` });
    renderLog();
  }
  function logPacket(hex, text) {
    dataPackets++;
    const last = logData[logData.length - 1];
    if (last && last.hex === hex) { last.count++; dataDuplicates++; } else {
      pushLimited(logData, LOG_MAX_DATA, { seq: logSeq++, time: timestamp(), hex, text, count: 1 });
    }
    renderLog();
  }
  function clearLog() {
    logEvents.length = 0; logData.length = 0; dataPackets = 0; dataDuplicates = 0;
    ui.log.textContent = '';
  }

  // =========================================================================
  // Kleine Helfer: Toast, Vibration, Doppeltipp-Bestätigung
  // =========================================================================
  let toastTimer = null;
  function toast(text, ms = 3500) {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { ui.toast.hidden = true; }, ms);
  }
  function buzz(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (err) { /* egal */ }
  }
  // Erster Tipp fragt nach, zweiter Tipp innert 3 s führt aus (statt Dialogfenster)
  function confirmTap(btn, question, action) {
    if (btn.dataset.armed === '1') {
      btn.dataset.armed = '';
      btn.textContent = btn.dataset.label;
      action();
      return;
    }
    btn.dataset.label = btn.dataset.label || btn.textContent;
    btn.dataset.armed = '1';
    btn.textContent = question;
    setTimeout(() => {
      if (btn.dataset.armed === '1') { btn.dataset.armed = ''; btn.textContent = btn.dataset.label; }
    }, 3000);
  }

  // =========================================================================
  // Verbindung und Trainer-Zustand
  // =========================================================================
  let session = null;          // null | 'ble' | 'demo'
  let device = null;
  let bikeDataChar = null;
  let statusChar = null;
  let cpChar = null;
  let userDisconnect = false;
  let features = null;         // geparstes Feature-Feld
  let powerRange = null;
  let hasControl = false;

  // Steuerung: null | 'erg' | 'sim' | 'workout' | 'calib'
  let mode = null;
  let targetWatt = 100;
  let grade = 0;
  let uiMode = 'erg';          // gewählter Reiter im Fahren-Bereich

  // Letzte Messwerte
  const live = { power: 0, cadence: 0, speed: 0, lastPacket: 0, zeroCadenceSince: null };

  function setStatus(text, kind) {
    ui.status.textContent = text;
    ui.status.className = `status status-${kind}`;
  }

  function canControl() { return session === 'demo' || (session === 'ble' && cpChar !== null); }

  // --- Messwerte -------------------------------------------------------------
  function handleIndoorBikeData(dv) {
    const hex = toHex(dv);
    try {
      const d = parseIndoorBikeData(dv);
      live.lastPacket = performance.now();
      if (d.power !== undefined) live.power = Math.max(0, d.power);
      if (d.cadence !== undefined) live.cadence = d.cadence;
      if (d.speed !== undefined) live.speed = d.speed;
      renderLive();
      const fields = Object.entries(d).filter(([k]) => k !== 'flags')
        .map(([k, v]) => `${k}=${formatLogValue(k, v)}`).join(' ');
      logPacket(hex, `flags=0x${d.flags.toString(16).padStart(4, '0')} ${fields}`);
    } catch (err) {
      log(`${hex}  | FEHLER Indoor Bike Data: ${err.message}`);
    }
  }

  function renderLive() {
    const has = session !== null && live.lastPacket > 0;
    ui.power.textContent = has ? String(Math.round(live.power)) : '--';
    ui.cadence.textContent = has ? String(Math.round(live.cadence)) : '--';
    ui.speed.textContent = has ? live.speed.toFixed(1) : '--';
  }

  // --- Trainer-Infos -----------------------------------------------------------
  function logFeatures(dv) {
    try {
      const f = parseFitnessMachineFeature(dv);
      features = f;
      const yn = (b) => (b ? 'ja' : 'nein');
      log(`Feature ${toHex(dv)}`);
      log(`  Messwerte: ${f.featureNames.join(', ') || '-'}`);
      log(`  Zielvorgaben: ${f.targetNames.join(', ') || '-'}`);
      log(`  ERG: ${yn(f.powerTarget)} · Widerstand: ${yn(f.resistanceTarget)} · Simulation: ${yn(f.simulation)} · Spin Down: ${yn(f.spinDown)}`);
    } catch (err) { log(`Feature ${toHex(dv)}  | FEHLER: ${err.message}`); }
  }
  function applyPowerRange(dv) {
    try {
      powerRange = parseSupportedPowerRange(dv);
      log(`Power Range ${toHex(dv)}  | ${powerRange.min}–${powerRange.max} W, Schritt ${powerRange.increment} W`);
      targetWatt = clampTarget(targetWatt, powerRange);
      renderControls();
    } catch (err) { log(`Power Range ${toHex(dv)}  | FEHLER: ${err.message}`); }
  }
  function logResistanceRange(dv) {
    try {
      const r = parseSupportedResistanceRange(dv);
      log(`Resistance Range ${toHex(dv)}  | ${r.min.toFixed(1)}–${r.max.toFixed(1)}, Schritt ${r.increment.toFixed(1)}`);
    } catch (err) { log(`Resistance Range ${toHex(dv)}  | FEHLER: ${err.message}`); }
  }

  function handleMachineStatus(dv) {
    const s = parseFitnessMachineStatus(dv);
    log(`Status ${toHex(dv)}  | ${s.text}`);
    if (s.opCode === 0xff) {
      hasControl = false;
      if (mode) {
        log('Trainer hat die Steuerung entzogen.');
        toast('Der Trainer hat die Steuerung beendet. Ist noch eine andere App verbunden?');
        if (mode === 'workout') pauseWorkout(true);
        mode = null;
      }
      renderControls();
    }
    if (s.opCode === 0x14) calibStatus(dv.byteLength > 1 ? dv.getUint8(1) : 0);
  }

  // =========================================================================
  // Control Point (Warteschlange, immer nur ein Befehl offen)
  // =========================================================================
  let cpChain = Promise.resolve();
  let cpPending = null;

  function handleControlPoint(dv) {
    const r = parseControlPointResponse(dv);
    if (!r.valid) { log(`CP ← ${toHex(dv)}  | unerwartete Antwort`); return; }
    log(`CP ← ${toHex(dv)}  | ${r.requestName}: ${r.resultText} (${hex2(r.resultCode)})` +
        (r.extraBytes ? `, ${r.extraBytes} Zusatzbyte` : ''));
    if (cpPending && cpPending.opCode === r.requestOpCode) {
      clearTimeout(cpPending.timer);
      const { resolve } = cpPending;
      cpPending = null;
      resolve(r);
    }
  }

  function cpSend(bytes, detail = '') {
    const run = async () => {
      if (!session) return null;
      const op = bytes[0];
      const label = cpOpName(op) + (detail ? ` (${detail})` : '');
      const response = new Promise((resolve) => {
        cpPending = { opCode: op, resolve, timer: setTimeout(() => { cpPending = null; resolve(null); }, CP_TIMEOUT_MS) };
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
    if (session === 'demo') { demoControlPoint(bytes); return; }
    if (!cpChar) throw new Error('Control Point nicht verfügbar');
    if (cpChar.writeValueWithResponse) await cpChar.writeValueWithResponse(bytes); else await cpChar.writeValue(bytes);
  }

  async function ensureControl() {
    if (hasControl) return true;
    const r = await cpSend(Uint8Array.of(OP_REQUEST_CONTROL));
    hasControl = Boolean(r && r.ok);
    log(hasControl ? 'Steuerung erhalten.' : 'Steuerung NICHT erhalten.');
    if (!hasControl) toast('Der Trainer gibt die Steuerung nicht frei. Schliess andere Trainer-Apps.');
    return hasControl;
  }

  // Sendet immer nur den neuesten Wert; während ein Befehl läuft, wird gesammelt.
  function latestSender(sendFn) {
    let busy = false;
    let pending = null;
    async function pump() {
      if (busy || pending === null) return;
      busy = true;
      const value = pending;
      pending = null;
      try { await sendFn(value); } finally { busy = false; pump(); }
    }
    return (value) => { pending = value; pump(); };
  }

  let lastSentWatt = null;
  const sendWatt = latestSender(async (w) => {
    if (w === lastSentWatt) return;
    const r = await cpSend(buildSetTargetPower(w), `${w} W`);
    if (r && r.ok) lastSentWatt = w;
  });

  let lastSentGrade = null;
  const sendGrade = latestSender(async (g) => {
    const eff = effectiveGrade(g, { difficulty: settings.difficulty, totalMass: settings.mass, trainerMass: settings.trainerMass });
    const crr = settings.crr * weightFactor(settings.mass, settings.trainerMass);
    const key = `${eff}|${crr}|${settings.cw}`;
    if (key === lastSentGrade) return;
    const r = await cpSend(buildSimulation({ grade: eff, crr, cw: settings.cw }), `Steigung ${fmt1(g)} % → gesendet ${eff.toFixed(2)} %`);
    if (r && r.ok) lastSentGrade = key;
  });

  // =========================================================================
  // Modi: ERG, Steigung, Widerstand aus
  // =========================================================================
  async function startResistance() {
    if (!canControl()) return false;
    if (!(await ensureControl())) return false;
    const r = await cpSend(Uint8Array.of(OP_START_RESUME));
    if (!r || !r.ok) log('Hinweis: Start/Resume nicht bestätigt – sende trotzdem.');
    return true;
  }

  async function startErg() {
    ui.ergStartBtn.disabled = true;
    if (!(await startResistance())) { renderControls(); return; }
    mode = 'erg';
    lastSentWatt = null;
    sendWatt(targetWatt);
    log(`ERG aktiv: Ziel ${targetWatt} W.`);
    buzz(40);
    renderControls();
    keepAwake();
  }

  async function startSim() {
    ui.simStartBtn.disabled = true;
    if (features && !features.simulation) log('Achtung: Trainer meldet keine Simulation – versuche es trotzdem.');
    if (!(await startResistance())) { renderControls(); return; }
    mode = 'sim';
    lastSentGrade = null;
    sendGrade(grade);
    log(`Steigung aktiv: ${fmt1(grade)} %.`);
    buzz(40);
    renderControls();
    keepAwake();
  }

  // Widerstand aus: Ziel auf Minimum bzw. flach, danach Stop
  async function stopResistance(silent = false) {
    const was = mode;
    mode = null;
    renderControls();
    if (!session) return;
    if (!silent) log('Widerstand aus.');
    if (was === 'erg' || was === 'workout') {
      lastSentWatt = null;
      await cpSend(buildSetTargetPower(ergLimits(powerRange).min), 'Minimum');
    } else if (was === 'sim') {
      lastSentGrade = null;
      await cpSend(buildSimulation({ grade: 0 }), 'flach');
    }
    if (hasControl || was) await cpSend(Uint8Array.of(OP_STOP_PAUSE, 0x01), 'Stop');
  }

  function changeTarget(step) {
    targetWatt = clampTarget(targetWatt + step, powerRange);
    renderControls();
    if (mode === 'erg') {
      clearTimeout(changeTarget.timer);
      changeTarget.timer = setTimeout(() => sendWatt(targetWatt), TARGET_SEND_DELAY_MS);
    }
  }

  function changeGrade(value, absolute = false) {
    grade = clampGrade(absolute ? value : grade + value);
    renderControls();
    if (mode === 'sim') {
      clearTimeout(changeGrade.timer);
      changeGrade.timer = setTimeout(() => sendGrade(grade), 250);
    }
  }

  function zoneLabel(watts) {
    const z = zoneFor(watts / settings.ftp);
    return { text: `Zone ${z.id}: ${z.name}`, color: z.color };
  }

  function renderControls() {
    const ctl = canControl();
    // ERG
    const lim = ergLimits(powerRange);
    ui.targetPower.textContent = String(targetWatt);
    const zl = zoneLabel(targetWatt);
    ui.targetZone.textContent = zl.text;
    ui.targetZone.style.background = zl.color;
    ui.ergRange.textContent = `Bereich ${lim.min}–${lim.max} W`;
    ui.ergStartBtn.disabled = !ctl || mode === 'erg';
    ui.ergState.textContent = mode === 'erg' ? 'aktiv' : 'aus';
    ui.ergState.className = `pill ${mode === 'erg' ? 'pill-on' : 'pill-off'}`;
    $$('[data-step]').forEach((b) => {
      const s = Number(b.dataset.step);
      b.disabled = s < 0 ? targetWatt <= lim.min : targetWatt >= lim.max;
    });
    // Steigung
    ui.gradeValue.textContent = fmt1(grade);
    ui.gradeRoad.style.transform = `rotate(${-Math.atan(grade / 100) * 180 / Math.PI * 2.2}deg)`;
    const eff = effectiveGrade(grade, { difficulty: settings.difficulty, totalMass: settings.mass, trainerMass: settings.trainerMass });
    ui.simInfo.textContent = Math.abs(eff - grade) > 0.04
      ? `Mit ${settings.mass} kg und ${settings.difficulty} % Schwierigkeit sendet die App ${eff.toFixed(1)} % an den Trainer.`
      : 'Der Trainer kann bis 16 % simulieren. Bergab wird es nur leichter.';
    ui.simStartBtn.disabled = !ctl || mode === 'sim';
    ui.simState.textContent = mode === 'sim' ? 'aktiv' : 'aus';
    ui.simState.className = `pill ${mode === 'sim' ? 'pill-on' : 'pill-off'}`;
    $$('[data-grade-set]').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.gradeSet) === grade));
    ui.stopBtns.forEach((b) => { b.disabled = !ctl; });
    // Workout-Ansicht statt Modus-Wahl
    const inWorkout = Boolean(wo);
    ui.modePicker.hidden = inWorkout;
    ui.panelErg.hidden = inWorkout || uiMode !== 'erg';
    ui.panelSim.hidden = inWorkout || uiMode !== 'sim';
    ui.panelWorkout.hidden = !inWorkout;
    $$('.seg-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === uiMode));
    $('calibBtn').disabled = !ctl || mode === 'calib' || Boolean(wo);
  }

  // =========================================================================
  // Fahrt aufzeichnen (Sekundentakt)
  // =========================================================================
  let ride = null;
  let lastTick = performance.now();

  function newRide() {
    const now = new Date();
    return {
      start: now, startHour: now.getHours(), seconds: 0, kJ: 0, km: 0, maxPower: 0,
      steepSeconds: 0, cadence95Seconds: 0, powerSum: 0, workout: null,
    };
  }

  function tick() {
    const now = performance.now();
    const dt = Math.min(2, (now - lastTick) / 1000);
    lastTick = now;
    if (!session) return;
    // Keine Daten mehr seit 3 s → als Stillstand werten
    if (live.lastPacket && now - live.lastPacket > 3000) { live.power = 0; live.cadence = 0; live.speed = 0; renderLive(); }
    const moving = live.cadence > 0 || live.power > 5;
    if (live.cadence > 0) live.zeroCadenceSince = null;
    else if (live.zeroCadenceSince === null) live.zeroCadenceSince = now;

    if (moving && !ride) {
      ride = newRide();
      log('Fahrt gestartet.');
      keepAwake();
    }
    if (ride && moving) {
      ride.seconds += dt;
      ride.kJ += (live.power * dt) / 1000;
      ride.km += (live.speed * dt) / 3600;
      ride.powerSum += live.power * dt;
      ride.maxPower = Math.max(ride.maxPower, live.power);
      if (mode === 'sim' && grade >= 6) ride.steepSeconds += dt;
      if (live.cadence >= 95) ride.cadence95Seconds += dt;
    }
    if (wo) workoutTick(dt, now);
    renderRide();
  }

  function rideHm() { return ride ? hmFromWork(ride.kJ, settings.mass) : 0; }

  function renderRide() {
    ui.rideBar.hidden = !ride;
    if (ride) {
      ui.rideTime.textContent = formatDuration(ride.seconds);
      ui.rideKm.textContent = fmt1(ride.km);
      ui.rideKj.textContent = fmtInt(ride.kJ);
      ui.rideHm.textContent = `+${fmtInt(rideHm())}`;
    }
    renderClimb();
  }

  // =========================================================================
  // Passjagd: Kopfbereich mit Bergprofil
  // =========================================================================
  let climbPassName = null;
  const SUMMIT_X = 282;
  function profileY(x, seed) {
    if (x > SUMMIT_X) return profileY(SUMMIT_X, seed) + (x - SUMMIT_X) * 1.6; // kurzer Abstieg hinter dem Pass
    const p = x / SUMMIT_X;
    const base = 84 - 72 * Math.pow(p, 1.25);
    // Zacken und Kehren, oben steiler – damit es nach Berg und nicht nach Diagramm aussieht
    const wiggle = Math.sin(p * 11 + seed) * 5 * (1 - p * 0.6) + Math.abs(Math.sin(p * 31 + seed * 2)) * -3.2 * p;
    return Math.max(6, Math.min(88, base + wiggle));
  }
  function seedOf(name) { let s = 0; for (const c of name) s = (s * 31 + c.charCodeAt(0)) % 1000; return s / 100; }

  function drawProfile(passName) {
    const seed = seedOf(passName);
    let line = '';
    for (let x = 0; x <= 300; x += 4) line += `${x === 0 ? 'M' : ' L'}${x},${profileY(x, seed).toFixed(1)}`;
    const area = `${line} L300,90 L0,90 Z`;
    // Ferne Bergkette dahinter
    let ridge = 'M0,90';
    for (let x = 0; x <= 300; x += 6) {
      const y = 46 + Math.sin(x / 23 + seed) * 10 + Math.sin(x / 9 + seed * 3) * 5 - (x / 300) * 8;
      ridge += ` L${x},${y.toFixed(1)}`;
    }
    ridge += ' L300,90 Z';
    $('climbRidge').setAttribute('d', ridge);
    $('climbBack').setAttribute('d', area);
    $('climbSnow').setAttribute('d', area);
    $('climbRoadAll').setAttribute('d', line);
    $('climbRoad').setAttribute('d', line);
    const fy = profileY(SUMMIT_X, seed);
    const flag = $('climbFlag');
    flag.style.left = `${(SUMMIT_X / 300) * 100}%`;
    flag.style.top = `${(fy / 90) * 100}%`;
    climbPassName = passName;
  }

  function weekMinutes() {
    const key = isoWeekKey(new Date());
    return (profile.weeks[key] || 0) + (ride ? ride.seconds / 60 : 0);
  }

  function renderClimb() {
    const info = levelInfo(profile.totalHm + rideHm());
    if (climbPassName !== info.pass.name) drawProfile(info.pass.name);
    $('levelNo').textContent = String(info.level);
    $('levelPass').textContent = info.pass.name;
    $('levelHm').textContent = fmtInt(info.climbed);
    $('levelAlt').textContent = fmtInt(info.pass.alt);
    const x = info.fraction * SUMMIT_X;
    $('climbClipRect').setAttribute('width', x.toFixed(1));
    const rider = $('climbRider');
    rider.style.left = `${(x / 300) * 100}%`;
    rider.style.top = `${(profileY(x, seedOf(info.pass.name)) / 90) * 100}%`;
    const mins = weekMinutes();
    const frac = Math.min(1, mins / settings.weekGoal);
    $('weekRing').setAttribute('stroke-dashoffset', (113.1 * (1 - frac)).toFixed(1));
    $('weekRingText').textContent = String(Math.round(mins));
    $('streakNo').textContent = String(weekStreak(profile.weeks, settings.weekGoal));
    // Stufenwechsel während der Fahrt feiern
    if (renderClimb.lastLevel && info.level > renderClimb.lastLevel) {
      toast(`Passhöhe erreicht! Weiter zum ${info.pass.name}.`);
      buzz([80, 60, 80]);
      const el = document.querySelector('.climb');
      el.classList.remove('is-levelup'); void el.offsetWidth; el.classList.add('is-levelup');
    }
    renderClimb.lastLevel = info.level;
  }

  // =========================================================================
  // Workout-Player
  // =========================================================================
  let wo = null;

  function allWorkouts() { return [...LIBRARY, ...customWorkouts]; }

  function startWorkout(id) {
    const workout = allWorkouts().find((w) => w.id === id);
    if (!workout) return;
    if (!canControl()) { toast('Verbinde zuerst den Trainer oder starte die Demo.'); return; }
    if (wo) { toast('Es läuft schon ein Workout.'); return; }
    wo = {
      workout, t: 0, paused: false, autoPaused: false, intensity: 100, samples: [], powers: [],
      segIndex: -1, cueUntil: 0, shownCues: new Set(), ergReady: false, inFree: false,
      lowCadenceSince: null, started: new Date(),
    };
    if (!ride) { ride = newRide(); log('Fahrt gestartet (Workout).'); }
    log(`Workout gestartet: ${workout.name}`);
    showTab('ride');
    document.body.classList.add('in-workout');
    renderControls();
    $('woName').textContent = workout.name;
    $('woGiveUpBtn').hidden = !workout.rampTest;
    $('woSkipBtn').hidden = Boolean(workout.rampTest);
    $('woTotal').textContent = workout.rampTest ? 'offen' : formatDuration(workoutDuration(workout));
    $('woIntensity').textContent = '100 %';
    $$('[data-intensity]').forEach((b) => { b.disabled = Boolean(workout.rampTest); });
    keepAwake();
    (async () => {
      if (await startResistance()) { wo && (wo.ergReady = true); mode = 'workout'; renderControls(); }
      else { toast('Workout läuft ohne Trainersteuerung.'); }
    })();
    renderWorkout();
  }

  function workoutTarget(seg, tInSeg) {
    const w = segmentWatts(seg, tInSeg, settings.ftp);
    if (w === null) return null;
    const scaled = seg.unit === 'W' ? w : (w * wo.intensity) / 100;
    return clampTarget(scaled, powerRange, WORKOUT_MAX_WATT);
  }

  function workoutTick(dt, now) {
    const w = wo.workout;
    // Auto-Pause: 4 s ohne Treten (nicht im Rampentest nach dem Einfahren)
    const rampPhase = w.rampTest && wo.t >= RAMP_WARMUP_S;
    const stopped = live.zeroCadenceSince !== null && now - live.zeroCadenceSince > 4000;
    if (settings.autoPause && !rampPhase) {
      if (stopped && !wo.paused) {
        wo.paused = true; wo.autoPaused = true; log('Workout automatisch pausiert.');
        // Widerstand senken, damit das Wieder-Antreten leicht geht
        if (wo.ergReady) sendWatt(clampTarget(Math.round(settings.ftp * 0.4), powerRange));
      } else if (!stopped && wo.autoPaused && live.cadence > 0) {
        wo.paused = false; wo.autoPaused = false; lastSentWatt = null; log('Workout fortgesetzt.');
      }
    }
    // Rampentest: Ende, wenn die Kadenz 6 s unter 35 U/min fällt
    if (rampPhase) {
      if (live.cadence < 35) {
        if (wo.lowCadenceSince === null) wo.lowCadenceSince = now;
        else if (now - wo.lowCadenceSince > 6000) { finishWorkout(true, true); return; }
      } else wo.lowCadenceSince = null;
    }
    if (!wo.paused) wo.t += dt;

    const at = segmentAt(w, wo.t);
    if (!at) { finishWorkout(true); return; }
    if (at.index !== wo.segIndex) {
      wo.segIndex = at.index;
      if (at.index > 0) buzz([60, 40, 60]);
    }
    const target = workoutTarget(at.seg, at.tInSeg);
    // Trainer steuern
    if (wo.ergReady && !wo.paused) {
      if (target === null) {
        if (!wo.inFree) { wo.inFree = true; lastSentGrade = null; sendGrade(0); }
      } else {
        if (wo.inFree) { wo.inFree = false; lastSentWatt = null; }
        if (lastSentWatt === null || Math.abs(target - lastSentWatt) >= 2) sendWatt(target);
      }
    }
    if (!wo.paused) {
      wo.samples.push({ target, power: live.power });
      wo.powers.push(live.power);
    }
    // Hinweise aus der .zwo-Datei und Countdown
    let cue = null;
    for (const [i, tx] of (at.seg.texts || []).entries()) {
      const key = `${at.index}:${i}`;
      if (!wo.shownCues.has(key) && at.tInSeg >= tx.offset) { wo.shownCues.add(key); wo.cueText = tx.message; wo.cueUntil = now + 8000; }
    }
    if (now < wo.cueUntil) cue = wo.cueText;
    else if (at.remaining <= 10 && !w.rampTest && at.index < w.segments.length - 1) cue = `Noch ${Math.ceil(at.remaining)} Sekunden`;
    renderWorkout(at, target, cue);
  }

  function renderWorkout(at, target, cue) {
    if (!wo) return;
    const w = wo.workout;
    at = at || segmentAt(w, wo.t);
    if (!at) return;
    const seg = at.seg;
    if (target === undefined) target = workoutTarget(seg, at.tInSeg);
    const segZone = target === null ? null : zoneFor(target / settings.ftp);
    $('woSegLabel').textContent = (seg.label || (seg.kind === 'free' ? 'Freie Fahrt' : seg.kind === 'ramp' ? 'Rampe' : segZone.name)) +
      ` (${at.index + 1}/${w.rampTest ? '…' : w.segments.length})` +
      (seg.cadence ? `, Kadenz ${seg.cadence}` : '') + (wo.paused ? ' (pausiert)' : '');
    $('woTarget').textContent = target === null ? 'frei' : String(target);
    const rel = target === null ? null : target / settings.ftp;
    const z = rel === null ? null : zoneFor(rel);
    $('woZone').textContent = z ? `Zone ${z.id}: ${z.name}` : 'Tritt nach Gefühl';
    $('woZone').style.background = z ? z.color : FREE_COLOR;
    $("woRemaining").textContent = formatDuration(at.remaining);
    const next = w.segments[at.index + 1];
    if (next) {
      const nt = workoutTarget(next, 0);
      $('woNext').textContent = `Danach: ${formatDuration(next.duration)} ` + (nt === null ? 'freie Fahrt' : `mit ${nt} W`);
    } else $('woNext').textContent = 'Letzter Abschnitt';
    const cueEl = $('woCue');
    cueEl.hidden = !cue;
    if (cue) cueEl.textContent = cue;
    $('woElapsed').textContent = formatDuration(wo.t);
    $('woPauseBtn').textContent = wo.paused ? 'Weiter' : 'Pause';
    const acc = accuracy(wo.samples);
    $('woStarsLive').textContent = acc === null ? '–' : `${Math.round(acc * 100)} %`;
    drawWorkoutChart($('woChart'), w, { t: wo.t, powers: wo.powers, ftp: settings.ftp, intensity: wo.intensity, window: w.rampTest });
  }

  function pauseWorkout(force) {
    if (!wo) return;
    wo.paused = force === true ? true : !wo.paused;
    wo.autoPaused = false;
    log(wo.paused ? 'Workout pausiert.' : 'Workout fortgesetzt.');
    if (wo.paused && wo.ergReady) {
      // In der Pause leicht weitertreten können
      sendWatt(clampTarget(Math.round(settings.ftp * 0.4), powerRange));
    } else if (!wo.paused) {
      lastSentWatt = null;
    }
    renderWorkout();
  }

  function skipSegment() {
    if (!wo) return;
    const at = segmentAt(wo.workout, wo.t);
    if (at) { wo.t = at.start + at.seg.duration + 0.01; log('Abschnitt übersprungen.'); }
  }

  function changeIntensity(step) {
    if (!wo) return;
    wo.intensity = Math.max(50, Math.min(150, wo.intensity + step));
    $('woIntensity').textContent = `${wo.intensity} %`;
    lastSentWatt = null;
  }

  // Workout beenden. completed = bis zum Schluss gefahren (beim Rampentest: Test fertig)
  function finishWorkout(completed, rampEnd = false) {
    if (!wo) return;
    const w = wo.workout;
    const acc = accuracy(wo.samples);
    let stars = w.rampTest ? 0 : starsFor(acc, completed);
    let ftpResult = null;
    if (w.rampTest) {
      ftpResult = wo.t > RAMP_WARMUP_S + 60 ? ftpFromRamp(wo.powers) : null;
      completed = Boolean(ftpResult);
    }
    const result = { name: w.name, id: w.id, completed, stars, accuracy: acc, rampTest: Boolean(w.rampTest), ftp: ftpResult ? ftpResult.ftp : null, best1min: ftpResult ? ftpResult.best1min : null };
    if (ride) ride.workout = result;
    if (stars > (bestStars[w.id] || 0)) { bestStars[w.id] = stars; save(STORE.best, bestStars); }
    log(`Workout beendet: ${w.name}, ${completed ? 'abgeschlossen' : 'abgebrochen'}` +
        (acc !== null ? `, Treffer ${Math.round(acc * 100)} %` : '') + (ftpResult ? `, FTP ${ftpResult.ftp} W` : ''));
    wo = null;
    document.body.classList.remove('in-workout');
    stopResistance(true);
    renderControls();
    renderWorkoutList();
    if (rampEnd || completed) finishRide();
  }

  // --- Profil-Diagramm (Canvas) --------------------------------------------------
  function drawWorkoutChart(canvas, w, opt = {}) {
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 300;
    const cssH = canvas.clientHeight || 60;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const ftp = opt.ftp || settings.ftp;
    const intensity = (opt.intensity || 100) / 100;
    let total = workoutDuration(w);
    // Rampentest: nur ein Fenster bis kurz nach der aktuellen Stufe zeigen
    if (opt.window && opt.t !== undefined) total = Math.min(total, Math.max(RAMP_WARMUP_S + 900, opt.t + 240));
    const relOf = (seg, t) => {
      const r = segmentRelative(seg, t, ftp);
      return r === null ? null : (seg.unit === 'W' ? r : r * intensity);
    };
    let maxRel = 1.2;
    let start = 0;
    for (const seg of w.segments) {
      if (start > total) break;
      maxRel = Math.max(maxRel, relOf(seg, 0) || 0, relOf(seg, seg.duration) || 0);
      start += seg.duration;
    }
    maxRel *= 1.08;
    const X = (t) => (t / total) * cssW;
    const Y = (r) => cssH - (r / maxRel) * (cssH - 4);
    start = 0;
    for (const seg of w.segments) {
      if (start >= total) break;
      const x0 = X(start);
      const x1 = X(Math.min(total, start + seg.duration));
      const r0 = relOf(seg, 0);
      const r1 = relOf(seg, seg.duration);
      ctx.fillStyle = r0 === null ? FREE_COLOR : zoneFor((r0 + r1) / 2).color;
      ctx.beginPath();
      if (r0 === null) {
        ctx.rect(x0, Y(0.45), Math.max(1, x1 - x0 - 0.6), cssH - Y(0.45));
      } else {
        ctx.moveTo(x0, cssH);
        ctx.lineTo(x0, Y(r0));
        ctx.lineTo(x1, Y(seg.kind === 'ramp' ? relOf(seg, Math.min(seg.duration, total - start)) : r1));
        ctx.lineTo(x1, cssH);
        ctx.closePath();
      }
      ctx.fill();
      start += seg.duration;
    }
    // FTP-Linie
    ctx.strokeStyle = 'rgba(238,243,245,0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(0, Y(1)); ctx.lineTo(cssW, Y(1)); ctx.stroke();
    ctx.setLineDash([]);
    if (opt.t !== undefined) {
      // Vergangenes abdunkeln, gefahrene Leistung zeichnen, aktuelle Position
      ctx.fillStyle = 'rgba(15,28,38,0.55)';
      ctx.fillRect(0, 0, X(opt.t), cssH);
      if (opt.powers && opt.powers.length > 1) {
        ctx.strokeStyle = '#eef3f5';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const step = Math.max(1, Math.floor(opt.powers.length / cssW));
        for (let i = 0; i < opt.powers.length; i += step) {
          const px = X(i);
          const py = Y(Math.min(maxRel, opt.powers[i] / ftp));
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.fillStyle = '#f2c200';
      ctx.fillRect(Math.min(cssW - 2, X(opt.t)) - 1, 0, 3, cssH);
    }
  }

  // =========================================================================
  // Fahrt beenden, auswerten, feiern
  // =========================================================================
  function finishRide() {
    if (wo) finishWorkout(false);
    if (!ride) return;
    const r = ride;
    ride = null;
    releaseAwake();
    renderRide();
    if (r.seconds < 60) {
      toast('Fahrt unter einer Minute wird nicht gezählt.');
      log('Fahrt verworfen (unter 1 Minute).');
      return;
    }
    const rideData = {
      seconds: r.seconds, kJ: r.kJ, km: r.km, maxPower: r.maxPower, steepSeconds: r.steepSeconds,
      cadence95Seconds: r.cadence95Seconds, startHour: r.startHour,
      avgPower: r.seconds ? r.powerSum / r.seconds : 0, workout: r.workout,
    };
    const res = evaluateRide(profile, rideData, { mass: settings.mass, weekGoalMin: settings.weekGoal });
    profile = res.profile;
    save(STORE.profile, profile);
    log(`Fahrt beendet: ${formatDuration(r.seconds)}, ${fmt1(r.km)} km, ${fmtInt(r.kJ)} kJ, +${fmtInt(res.hm)} Hm.`);
    showSummary(rideData, res);
    renderProgress();
    renderClimb();
  }

  function showSummary(r, res) {
    const w = r.workout;
    $('sumTitle').textContent = w ? (w.completed ? `${w.name} geschafft` : `${w.name} beendet`) : 'Fahrt beendet';
    const stars = w && !w.rampTest ? w.stars : -1;
    $('sumStars').innerHTML = stars >= 0
      ? [1, 2, 3].map((i) => `<span class="${i <= stars ? '' : 'off'}">★</span>`).join('') : '';
    $('sumAcc').textContent = stars >= 0 && w.accuracy !== null ? `${Math.round(w.accuracy * 100)} % der Zeit im Zielbereich` : '';
    $('sumHm').textContent = `+${fmtInt(res.hm)} Hm`;
    const after = res.after;
    $('sumLevel').innerHTML = res.levelUp
      ? `Neue Stufe ${after.level}! Weiter zum <b>${after.pass.name}</b>.`
      : `Noch <b>${fmtInt(after.remaining)} Hm</b> bis zum ${after.pass.name}` +
        (res.bonusHm > 0.5 ? `, davon ${fmtInt(res.bonusHm)} Bonus-Hm für die Sterne.` : '.');
    $('sumStats').innerHTML = [
      [formatDuration(r.seconds), 'Zeit'], [fmt1(r.km), 'km'], [fmtInt(r.avgPower), 'Ø Watt'],
      [fmtInt(r.kJ), 'kJ'], [fmtInt(r.maxPower), 'max. Watt'], [String(res.streak), res.streak === 1 ? 'Woche in Serie' : 'Wochen in Serie'],
    ].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    const ftpBox = $('sumFtp');
    if (w && w.rampTest && w.ftp) {
      ftpBox.hidden = false;
      ftpBox.innerHTML = `Deine beste Minute: ${w.best1min} W<b>FTP ${w.ftp} W</b>` +
        `<button type="button" class="btn btn-primary btn-wide" id="takeFtpBtn">Als FTP übernehmen</button>`;
      $('takeFtpBtn').addEventListener('click', () => {
        settings.ftp = w.ftp; settings.ftpSetAt = new Date().toISOString(); save(STORE.settings, settings);
        fillSettings(); renderAllForSettings();
        $('takeFtpBtn').textContent = 'Übernommen ✓'; $('takeFtpBtn').disabled = true;
      });
    } else ftpBox.hidden = true;
    $('sumBadges').innerHTML = res.newBadges.map((b) => badgeHtml(b)).join('');
    $('summary').hidden = false;
    const celebrate = res.levelUp || res.newBadges.length > 0 || (w && w.completed);
    if (celebrate) { confetti(); buzz([100, 50, 100, 50, 200]); }
  }

  function badgeHtml(b, locked = false) {
    return `<div class="badge${locked ? ' is-locked' : ''}"><div class="badge-icon">${b.symbol}</div>` +
      `<div><div class="badge-name">${b.name}</div><div class="badge-text">${b.text}</div></div></div>`;
  }

  function confetti() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = $('confetti');
    const dpr = window.devicePixelRatio || 1;
    c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const W = c.clientWidth;
    const H = c.clientHeight;
    const colors = ['#f2c200', '#3fc1c9', '#ff7a59', '#eef3f5', '#2fbf71'];
    const parts = Array.from({ length: 140 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * 80, y: H * 0.35, vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 9 - 3,
      s: 4 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: colors[Math.floor(Math.random() * colors.length)],
    }));
    const t0 = performance.now();
    const frame = (t) => {
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.22; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx *= 0.99;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      }
      if (t - t0 < 2600) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
    };
    requestAnimationFrame(frame);
  }

  // =========================================================================
  // Kalibrierung (Spin Down)
  // =========================================================================
  let calibTimer = null;
  function setCalibText(text) { $('calibStatus').textContent = text; }

  async function startCalibration() {
    if (!canControl()) return;
    if (features && !features.spinDown) { setCalibText('Der Trainer meldet keine Kalibrierung per Bluetooth. Kalibriere in der Tacx-App.'); return; }
    if (mode) await stopResistance(true);
    if (!(await ensureControl())) return;
    mode = 'calib';
    renderControls();
    setCalibText('Kalibrierung wird gestartet …');
    const r = await cpSend(buildSpinDown(true), 'Start');
    if (!r || !r.ok) {
      mode = null; renderControls();
      setCalibText(r ? `Der Trainer lehnt die Kalibrierung ab (${r.resultText}). Kalibriere in der Tacx-App.` : 'Keine Antwort vom Trainer.');
      return;
    }
    const target = r.spinDownHigh ? Math.ceil(r.spinDownHigh) : null;
    setCalibText(target ? `Beschleunige auf über ${target} km/h und halte das Tempo, bis «Aufhören zu treten» erscheint.`
      : 'Beschleunige kräftig, bis «Aufhören zu treten» erscheint.');
    calibTimer = setTimeout(() => {
      if (mode === 'calib') { mode = null; renderControls(); setCalibText('Kalibrierung abgebrochen: Zeit abgelaufen. Versuch es nochmals.'); }
    }, 120000);
  }

  function calibStatus(code) {
    if (mode !== 'calib') return;
    if (code === 0x04) { setCalibText('Aufhören zu treten! Der Trainer rollt jetzt aus …'); buzz([200, 100, 200]); }
    if (code === 0x02 || code === 0x03) {
      clearTimeout(calibTimer);
      mode = null;
      renderControls();
      if (code === 0x02) {
        settings.calibratedAt = new Date().toISOString(); save(STORE.settings, settings);
        setCalibText('Kalibrierung erfolgreich ✓'); toast('Kalibrierung erfolgreich.');
      } else setCalibText('Kalibrierung fehlgeschlagen. Fahr dich etwas länger warm und versuch es nochmals.');
    }
  }

  function renderCalib() {
    if (mode === 'calib') return;
    setCalibText(settings.calibratedAt
      ? `Zuletzt kalibriert am ${new Date(settings.calibratedAt).toLocaleDateString('de-CH')}.`
      : 'Noch nicht kalibriert.');
  }

  // =========================================================================
  // Bildschirm anlassen
  // =========================================================================
  let wakeLock = null;
  async function keepAwake() {
    if (!settings.wakeLock || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (err) { /* nicht erlaubt */ }
  }
  function releaseAwake() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

  // =========================================================================
  // Bluetooth
  // =========================================================================
  async function getOptionalChar(service, uuid, name) {
    try { return await service.getCharacteristic(uuid); } catch (err) { log(`${name} nicht vorhanden (${err.name}).`); return null; }
  }

  async function readInfo(service) {
    const feature = await getOptionalChar(service, FTMS_FEATURE, 'Fitness Machine Feature');
    if (feature) { try { logFeatures(await feature.readValue()); } catch (err) { log(`Feature lesen fehlgeschlagen: ${err.message}`); } }
    const pw = await getOptionalChar(service, SUPPORTED_POWER_RANGE, 'Supported Power Range');
    if (pw) { try { applyPowerRange(await pw.readValue()); } catch (err) { log(`Power Range lesen fehlgeschlagen: ${err.message}`); } }
    const res = await getOptionalChar(service, SUPPORTED_RESISTANCE_RANGE, 'Supported Resistance Level Range');
    if (res) { try { logResistanceRange(await res.readValue()); } catch (err) { log(`Resistance Range lesen fehlgeschlagen: ${err.message}`); } }
  }

  const onBikeDataEvent = (e) => handleIndoorBikeData(e.target.value);
  const onStatusEvent = (e) => handleMachineStatus(e.target.value);
  const onControlPointEvent = (e) => handleControlPoint(e.target.value);

  function resetTrainerState() {
    if (cpPending) { clearTimeout(cpPending.timer); cpPending.resolve(null); cpPending = null; }
    mode = null; hasControl = false; powerRange = null; features = null;
    lastSentWatt = null; lastSentGrade = null;
    Object.assign(live, { power: 0, cadence: 0, speed: 0, lastPacket: 0, zeroCadenceSince: null });
  }

  function onDisconnected() {
    log(userDisconnect ? 'Verbindung getrennt.' : 'Verbindung abgebrochen!');
    if (bikeDataChar) bikeDataChar.removeEventListener('characteristicvaluechanged', onBikeDataEvent);
    if (statusChar) statusChar.removeEventListener('characteristicvaluechanged', onStatusEvent);
    if (cpChar) cpChar.removeEventListener('characteristicvaluechanged', onControlPointEvent);
    bikeDataChar = statusChar = cpChar = null;
    const wasUser = userDisconnect;
    userDisconnect = false;
    if (!wasUser && wo) {
      // Verbindung weg mitten im Workout: pausieren, Fahrt nicht verlieren
      pauseWorkout(true);
      toast('Verbindung zum Trainer verloren. Verbinde neu, das Workout ist pausiert.', 6000);
    }
    session = null;
    setStatus(wasUser ? 'Nicht verbunden' : 'Verbindung abgebrochen', wasUser ? 'disconnected' : 'error');
    resetTrainerState();
    if (wasUser) finishRide();
    setButtons();
    renderLive();
    renderControls();
  }

  async function connect() {
    if (device) device.removeEventListener('gattserverdisconnected', onDisconnected);
    try {
      setStatus('Suche Trainer …', 'connecting');
      ui.connectBtn.disabled = true; ui.demoBtn.disabled = true;
      device = await navigator.bluetooth.requestDevice({ filters: [{ services: [FTMS_SERVICE] }], optionalServices: [CYCLING_POWER_SERVICE] });
      device.addEventListener('gattserverdisconnected', onDisconnected);
      ui.deviceInfo.textContent = `Gerät: ${device.name || '(ohne Namen)'}, ID ${device.id}`;
      log(`Gerät gewählt: ${device.name}`);
      setStatus('Verbinde …', 'connecting');
      const server = await device.gatt.connect();
      log('GATT verbunden.');
      session = 'ble';
      const service = await server.getPrimaryService(FTMS_SERVICE);
      await readInfo(service);
      bikeDataChar = await service.getCharacteristic(INDOOR_BIKE_DATA);
      bikeDataChar.addEventListener('characteristicvaluechanged', onBikeDataEvent);
      await bikeDataChar.startNotifications();
      log('Indoor Bike Data: Notifications aktiv.');
      statusChar = await getOptionalChar(service, MACHINE_STATUS, 'Fitness Machine Status');
      if (statusChar) {
        statusChar.addEventListener('characteristicvaluechanged', onStatusEvent);
        await statusChar.startNotifications();
        log('Fitness Machine Status: Notifications aktiv.');
      }
      cpChar = await getOptionalChar(service, CONTROL_POINT, 'Control Point');
      if (cpChar) {
        cpChar.addEventListener('characteristicvaluechanged', onControlPointEvent);
        await cpChar.startNotifications();
        log('Control Point: Indications aktiv.');
      }
      setStatus(device.name ? device.name.replace(/^Tacx\s*/i, '') : 'Verbunden', 'connected');
      setButtons(); renderControls();
      if (cpChar) await ensureControl(); else log('Ohne Control Point ist keine Widerstandssteuerung möglich.');
      // Pausiertes Workout nach Wiederverbindung wieder steuern
      if (wo) {
        if (await startResistance()) { wo.ergReady = true; mode = 'workout'; lastSentWatt = null; renderControls(); toast('Wieder verbunden. Tippe auf «Weiter».'); }
      }
      keepAwake();
    } catch (err) {
      if (err.name === 'NotFoundError') { log('Geräteauswahl abgebrochen.'); setStatus('Nicht verbunden', 'disconnected'); }
      else { log(`FEHLER beim Verbinden: ${err.name}: ${err.message}`); setStatus('Fehler', 'error'); toast(`Verbinden fehlgeschlagen: ${err.message}`); }
      if (device && device.gatt.connected) { userDisconnect = true; device.gatt.disconnect(); } else session = null;
      setButtons();
    }
  }

  async function disconnect() {
    if (!device || !device.gatt.connected) return;
    if (mode || hasControl) { try { await stopResistance(true); } catch (err) { log(`Stop vor Trennen fehlgeschlagen: ${err.message}`); } }
    userDisconnect = true;
    try { if (bikeDataChar) await bikeDataChar.stopNotifications(); } catch (err) { log(`stopNotifications fehlgeschlagen: ${err.message}`); }
    device.gatt.disconnect();
  }

  function setButtons() {
    ui.unsupported.hidden = Boolean(navigator.bluetooth) || session === 'demo';
    ui.connectBtn.hidden = session !== null;
    ui.connectBtn.disabled = !navigator.bluetooth;
    ui.disconnectBtn.hidden = session !== 'ble';
    ui.demoBtn.hidden = session === 'ble';
    ui.demoBtn.disabled = false;
    ui.demoBtn.textContent = session === 'demo' ? 'Demo beenden' : 'Demo';
  }

  // =========================================================================
  // Demo-Modus: simulierter Trainer mit echten FTMS-Bytes
  // =========================================================================
  const demo = { timer: null, power: 0, target: 0, erg: false, sim: false, grade: 0, crr: DEFAULT_CRR, cw: DEFAULT_CW, spin: null, rest: false };

  function demoPacket(power, cadence, speed) {
    const b = new Uint8Array(8);
    const dv = new DataView(b.buffer);
    dv.setUint16(0, 0x0044, true);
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
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let reply = [OP_RESPONSE, op, 0x01];
    let status = null;
    if (op === OP_SET_TARGET_POWER) { demo.target = dv.getInt16(1, true); demo.erg = true; demo.sim = false; status = [0x08, bytes[1], bytes[2]]; }
    else if (op === OP_START_RESUME) { status = [0x04]; }
    else if (op === OP_STOP_PAUSE) { demo.erg = false; demo.sim = false; status = [0x02, bytes[1]]; }
    else if (op === OP_SET_SIMULATION) {
      demo.sim = true; demo.erg = false; demo.grade = dv.getInt16(3, true) / 100;
      demo.crr = bytes[5] / 10000; demo.cw = bytes[6] / 100;
      status = [0x12, ...Array.from(bytes.slice(1, 7))];
    } else if (op === OP_SPIN_DOWN) {
      if (bytes[1] === 0x01) { demo.spin = { phase: 'up' }; reply = [OP_RESPONSE, op, 0x01, 0xb8, 0x0b, 0xac, 0x0d]; status = [0x14, 0x01]; }
    } else if (op !== OP_REQUEST_CONTROL) reply = [OP_RESPONSE, op, 0x02];
    demoDeliver(handleControlPoint, reply);
    if (status) demoDeliver(handleMachineStatus, status, 140);
  }
  function demoTick() {
    const noise = (a) => (Math.random() * 2 - 1) * a;
    let cadence = 87 + noise(3);
    let speed;
    if (demo.spin) {
      // Kalibrierung: beschleunigen auf > 35 km/h, dann ausrollen
      if (demo.spin.phase === 'up') {
        demo.power = 380 + noise(10);
        demo.spin.speed = (demo.spin.speed || 25) + 1.2;
        if (demo.spin.speed > 36) { demo.spin.phase = 'coast'; demo.spin.t = 0; demoDeliver(handleMachineStatus, [0x14, 0x04], 50); }
      } else {
        demo.power = 0; cadence = 0; demo.spin.speed = Math.max(0, demo.spin.speed - 3); demo.spin.t++;
        if (demo.spin.t === 10) { demoDeliver(handleMachineStatus, [0x14, 0x02], 50); demo.spin = null; }
      }
      speed = demo.spin ? demo.spin.speed : 0;
    } else if (demo.erg) {
      demo.power += (demo.target - demo.power) * 0.35 + noise(3);
      speed = 3.6 * speedForPower(demo.power, 0, settings.mass);
    } else if (demo.sim) {
      const effort = Math.max(90, Math.min(330, 175 + demo.grade * 9));
      demo.power += (effort - demo.power) * 0.3 + noise(4);
      cadence = Math.max(55, 90 - Math.max(0, demo.grade) * 2) + noise(2);
      speed = 3.6 * speedForPower(demo.power, demo.grade, settings.mass * 85 / settings.trainerMass, demo.crr, demo.cw);
    } else {
      demo.power += (130 - demo.power) * 0.3 + noise(4);
      speed = 3.6 * speedForPower(demo.power, 0, settings.mass);
    }
    if (demo.rest) { demo.power = 0; cadence = 0; speed = Math.max(0, live.speed - 2); }
    demo.power = Math.max(0, demo.power);
    handleIndoorBikeData(demoPacket(demo.power, cadence, speed));
  }
  function demoStart() {
    session = 'demo';
    Object.assign(demo, { power: 0, target: 0, erg: false, sim: false, grade: 0, spin: null, rest: false });
    setStatus('Demo', 'connecting');
    ui.deviceInfo.textContent = 'Gerät: Demo (simuliert)';
    log('Demo gestartet (simulierter Trainer).');
    // Werte wie beim echten Flux 2 (Test 13.12.2026)
    logFeatures(new DataView(Uint8Array.of(0x82, 0x40, 0x00, 0x00, 0x0c, 0xa0, 0x00, 0x00).buffer));
    applyPowerRange(new DataView(Uint8Array.of(0x00, 0x00, 0x20, 0x03, 0x01, 0x00).buffer));
    logResistanceRange(new DataView(Uint8Array.of(0x00, 0x00, 0xe8, 0x03, 0x01, 0x00).buffer));
    setButtons(); renderControls();
    demo.timer = setInterval(demoTick, 500);
    ensureControl();
    if (wo) startResistance().then((ok) => { if (ok && wo) { wo.ergReady = true; mode = 'workout'; renderControls(); } });
  }
  function demoStop() {
    clearInterval(demo.timer);
    demo.timer = null;
    finishRide();
    session = null;
    resetTrainerState();
    setStatus('Nicht verbunden', 'disconnected');
    ui.deviceInfo.textContent = '';
    log('Demo beendet.');
    setButtons(); renderLive(); renderControls();
  }

  // =========================================================================
  // Reiter
  // =========================================================================
  function showTab(name) {
    $$('.tab').forEach((t) => { t.hidden = t.dataset.tab !== name; });
    $$('.tabbar-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.go === name));
    if (name === 'workouts') renderWorkoutList();
    if (name === 'progress') renderProgress();
    if (name === 'ride' && wo) renderWorkout();
    window.scrollTo(0, 0);
  }

  // =========================================================================
  // Workout-Liste und Import
  // =========================================================================
  function renderWorkoutList() {
    $('ftpInline').textContent = String(settings.ftp);
    const list = $('workoutList');
    list.innerHTML = '';
    for (const w of allWorkouts()) {
      const card = document.createElement('article');
      card.className = 'wo-card';
      const ld = estimateLoad(w, settings.ftp);
      const dur = w.rampTest ? 'ca. 15–25 Min.' : formatDuration(workoutDuration(w));
      const best = bestStars[w.id] || 0;
      card.innerHTML = `
        <div class="wo-card-top"><h4></h4><span class="wo-card-meta">${dur}${w.rampTest ? '' : `, ${ld.tss} TSS`}</span></div>
        <p></p>
        <canvas height="54"></canvas>
        <div class="wo-card-actions">
          <button type="button" class="btn btn-primary btn-small js-start">Starten</button>
          ${w.builtIn ? '' : '<button type="button" class="btn btn-quiet btn-small js-del">Löschen</button>'}
          <span class="wo-card-best">${best ? '★'.repeat(best) : ''}</span>
        </div>`;
      card.querySelector('h4').textContent = w.name;
      card.querySelector('p').textContent = w.description || 'Importiertes Workout';
      card.querySelector('.js-start').addEventListener('click', () => startWorkout(w.id));
      const del = card.querySelector('.js-del');
      if (del) del.addEventListener('click', () => confirmTap(del, 'Wirklich?', () => {
        customWorkouts = customWorkouts.filter((x) => x.id !== w.id);
        save(STORE.workouts, customWorkouts);
        renderWorkoutList();
      }));
      list.appendChild(card);
      requestAnimationFrame(() => drawWorkoutChart(card.querySelector('canvas'), w, { ftp: settings.ftp, window: w.rampTest, t: undefined }));
    }
  }

  async function importZwo(files) {
    const msgs = [];
    let ok = 0;
    for (const file of files) {
      try {
        const text = await file.text();
        const w = parseZwo(text, file.name);
        customWorkouts.push(w);
        ok++;
        msgs.push(`«${w.name}» importiert.`);
      } catch (err) {
        msgs.push(`${file.name}: ${err.message}`);
      }
    }
    save(STORE.workouts, customWorkouts);
    const box = $('importMsg');
    box.hidden = false;
    box.className = `notice ${ok === files.length ? 'notice-ok' : 'notice-warn'}`;
    box.textContent = msgs.join(' ');
    renderWorkoutList();
  }

  // =========================================================================
  // Erfolge
  // =========================================================================
  function renderProgress() {
    const hours = profile.totalSeconds / 3600;
    $('totals').innerHTML = [
      [fmtInt(profile.totalHm), 'Höhenmeter gesamt'], [String(profile.rides), 'Fahrten'],
      [`${Math.floor(hours)}:${String(Math.round((hours % 1) * 60)).padStart(2, '0')}`, 'Stunden im Sattel'],
      [fmt1(profile.totalKm), 'Kilometer'], [fmtInt(profile.totalKj), 'Kilojoule'], [String(profile.workoutsDone), 'Workouts geschafft'],
    ].map(([v, l]) => `<div class="total"><b>${v}</b><span>${l}</span></div>`).join('');

    const mins = weekMinutes();
    $('weekBar').style.width = `${Math.min(100, (mins / settings.weekGoal) * 100)}%`;
    const streak = weekStreak(profile.weeks, settings.weekGoal);
    $('weekText').textContent = mins >= settings.weekGoal
      ? `Wochenziel erreicht: ${Math.round(mins)} von ${settings.weekGoal} Minuten. Serie: ${streak} ${streak === 1 ? 'Woche' : 'Wochen'}.`
      : `${Math.round(mins)} von ${settings.weekGoal} Minuten diese Woche. Noch ${Math.ceil(settings.weekGoal - mins)} Minuten für deine Serie (${streak} ${streak === 1 ? 'Woche' : 'Wochen'}).`;

    $('badgeGrid').innerHTML = BADGES.map((b) => badgeHtml(b, !profile.badges[b.id])).join('');

    const info = levelInfo(profile.totalHm);
    $('passList').innerHTML = PASSES.map((p, i) => {
      const state = i < info.level - 1 ? 'done' : i === info.level - 1 ? 'current' : '';
      const mark = state === 'done' ? '✓' : state === 'current' ? '▲' : String(i + 1);
      return `<li class="${state}"><span class="pass-mark">${mark}</span><span>${p.name}</span><span class="pass-alt">${fmtInt(p.alt)} m</span></li>`;
    }).join('');

    const hist = profile.history || [];
    $('historyList').innerHTML = hist.length ? hist.slice(0, 15).map((h) => {
      const d = new Date(h.date);
      return `<li><div class="h-top"><span>${h.workout ? escapeHtml(h.workout) : 'Freie Fahrt'} ${h.stars ? '★'.repeat(h.stars) : ''}</span><span class="h-hm">+${fmtInt(h.hm)} Hm</span></div>` +
        `<div class="h-meta">${d.toLocaleDateString('de-CH')} ${d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}, ` +
        `${formatDuration(h.seconds)}, ${fmt1(h.km || 0)} km, Ø ${fmtInt(h.avgPower || 0)} W</div></li>`;
    }).join('') : '<li>Noch keine Fahrten. Deine erste Fahrt bringt dir das erste Abzeichen.</li>';
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // =========================================================================
  // Einstellungen
  // =========================================================================
  const FIELDS = [
    ['setFtp', 'ftp', 50, 500], ['setMass', 'mass', 30, 200], ['setTrainerMass', 'trainerMass', 30, 200],
    ['setDifficulty', 'difficulty', 0, 100], ['setWeekGoal', 'weekGoal', 15, 1200],
    ['setCrr', 'crr', 0.001, 0.0255], ['setCw', 'cw', 0.1, 1.5],
  ];

  function fillSettings() {
    for (const [id, key] of FIELDS) $(id).value = settings[key];
    $('setAutoPause').checked = settings.autoPause;
    $('setWakeLock').checked = settings.wakeLock;
  }

  function renderZones() {
    $('zoneTable').innerHTML = ZONES.map((z) => {
      const w = zoneWatts(z, settings.ftp);
      return `<tr><td><span class="zone-dot" style="background:${z.color}"></span>${z.short} ${z.name}</td>` +
        `<td>${w.hi === null ? `ab ${w.lo}` : `${w.lo}–${w.hi}`} W</td></tr>`;
    }).join('');
  }

  function renderAllForSettings() {
    renderZones(); renderControls(); renderClimb(); renderWorkoutList(); renderCalib();
  }

  function bindSettings() {
    for (const [id, key, min, max] of FIELDS) {
      $(id).addEventListener('change', () => {
        const v = Number($(id).value);
        if (Number.isFinite(v) && v >= min && v <= max) {
          settings[key] = v;
          save(STORE.settings, settings);
          if (key === 'ftp') settings.ftpSetAt = new Date().toISOString();
          if (mode === 'sim' && ['mass', 'trainerMass', 'difficulty', 'crr', 'cw'].includes(key)) sendGrade(grade);
          renderAllForSettings();
        } else {
          $(id).value = settings[key];
          toast(`Bitte einen Wert zwischen ${min} und ${max} eingeben.`);
        }
      });
    }
    $('setAutoPause').addEventListener('change', (e) => { settings.autoPause = e.target.checked; save(STORE.settings, settings); });
    $('setWakeLock').addEventListener('change', (e) => {
      settings.wakeLock = e.target.checked; save(STORE.settings, settings);
      if (settings.wakeLock) keepAwake(); else releaseAwake();
    });
    $('resetProgressBtn').addEventListener('click', (e) => confirmTap(e.target, 'Wirklich alles zurücksetzen?', () => {
      profile = newProfile(); save(STORE.profile, profile);
      for (const k of Object.keys(bestStars)) delete bestStars[k];
      save(STORE.best, bestStars);
      renderProgress(); renderClimb(); renderWorkoutList();
      toast('Erfolge zurückgesetzt.');
    }));
  }

  // =========================================================================
  // Log kopieren / teilen, Version
  // =========================================================================
  function logText() {
    const header = [
      `Velotrainer Beta Debug-Log (Version ${APP_VERSION})`,
      `Erstellt: ${new Date().toLocaleString('de-CH')}`,
      `Gerät: ${session === 'demo' ? 'Demo' : device ? (device.name || '(ohne Namen)') : '-'}`,
      `Browser: ${navigator.userAgent}`,
      `Modus: ${mode || '-'}, FTP ${settings.ftp} W, Gewicht ${settings.mass} kg (Trainer ${settings.trainerMass} kg)`,
      `Messdaten-Pakete: ${dataPackets} (davon ${dataDuplicates} doppelt), im Log die letzten ${LOG_MAX_DATA} verschiedenen`,
      '',
    ];
    const lines = logLines();
    return header.join('\n') + (lines.length ? lines.join('\n') : '(Log ist leer)');
  }
  function flashButton(btn, text) {
    if (!btn.dataset.flashLabel) btn.dataset.flashLabel = btn.textContent;
    btn.textContent = text;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(() => { btn.textContent = btn.dataset.flashLabel; }, 1500);
  }
  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return; }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (!ok) throw new Error('Kopieren nicht möglich');
  }
  async function copyLog() {
    try { await copyToClipboard(logText()); flashButton(ui.copyLogBtn, 'Kopiert ✓'); }
    catch (err) { flashButton(ui.copyLogBtn, 'Fehler'); log(`Kopieren fehlgeschlagen: ${err.message}`); }
  }
  async function shareLog() {
    const text = logText();
    const data = { title: 'Velotrainer Debug-Log', text };
    if (!navigator.share || (navigator.canShare && !navigator.canShare(data))) {
      try { await copyToClipboard(text); flashButton(ui.shareLogBtn, 'Kein Teilen, kopiert'); } catch (err) { flashButton(ui.shareLogBtn, 'Nicht möglich'); }
      return;
    }
    try { await navigator.share(data); } catch (err) {
      if (err.name !== 'AbortError') { log(`Teilen fehlgeschlagen: ${err.name}: ${err.message}`); flashButton(ui.shareLogBtn, 'Fehler'); }
    }
  }
  function showVersion() {
    $('appVersion').textContent = String(APP_VERSION);
    const bad = $$('script[src]').map((s) => new URL(s.src).searchParams.get('v')).filter((v) => v && v !== String(APP_VERSION));
    if (bad.length) {
      const warn = $('versionWarning');
      warn.textContent = `Achtung: Seite erwartet Version ${bad[0]}, geladen ist Version ${APP_VERSION}. Seite neu laden.`;
      warn.hidden = false;
    }
  }

  // =========================================================================
  // Start
  // =========================================================================
  showVersion();
  log(`Velotrainer Beta Version ${APP_VERSION} gestartet.`);
  if (!navigator.bluetooth) { ui.unsupported.hidden = false; setStatus('Kein Bluetooth', 'error'); }
  fillSettings();
  bindSettings();
  setButtons();
  renderZones();
  renderControls();
  renderCalib();
  renderLive();
  renderRide();

  ui.connectBtn.addEventListener('click', connect);
  ui.disconnectBtn.addEventListener('click', disconnect);
  ui.demoBtn.addEventListener('click', () => (session === 'demo' ? demoStop() : demoStart()));
  ui.ergStartBtn.addEventListener('click', startErg);
  ui.simStartBtn.addEventListener('click', startSim);
  ui.stopBtns.forEach((b) => b.addEventListener('click', () => stopResistance()));
  $$('[data-step]').forEach((b) => b.addEventListener('click', () => changeTarget(Number(b.dataset.step))));
  $$('[data-grade]').forEach((b) => b.addEventListener('click', () => changeGrade(Number(b.dataset.grade))));
  $$('[data-grade-set]').forEach((b) => b.addEventListener('click', () => changeGrade(Number(b.dataset.gradeSet), true)));
  $$('.seg-btn').forEach((b) => b.addEventListener('click', () => { uiMode = b.dataset.mode; renderControls(); }));
  $$('.tabbar-btn').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.go)));
  $$('[data-intensity]').forEach((b) => b.addEventListener('click', () => changeIntensity(Number(b.dataset.intensity))));
  $('woPauseBtn').addEventListener('click', () => pauseWorkout());
  $('woSkipBtn').addEventListener('click', skipSegment);
  $('woEndBtn').addEventListener('click', (e) => confirmTap(e.target, 'Wirklich beenden?', () => { finishWorkout(false); finishRide(); }));
  $('woGiveUpBtn').addEventListener('click', () => finishWorkout(true, true));
  ui.rideEndBtn.addEventListener('click', (e) => confirmTap(e.target, 'Wirklich beenden?', () => { if (mode) stopResistance(true); finishRide(); }));
  $('sumCloseBtn').addEventListener('click', () => { $('summary').hidden = true; });
  $('zwoInput').addEventListener('change', (e) => { if (e.target.files.length) importZwo(Array.from(e.target.files)); e.target.value = ''; });
  $('startRampLink').addEventListener('click', (e) => { e.preventDefault(); showTab('workouts'); startWorkout('ftp-rampentest'); });
  $('calibBtn').addEventListener('click', startCalibration);
  ui.clearLogBtn.addEventListener('click', clearLog);
  ui.copyLogBtn.addEventListener('click', copyLog);
  ui.shareLogBtn.addEventListener('click', shareLog);
  document.querySelector('.debug').addEventListener('toggle', renderLog);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (ride || mode)) keepAwake(); });
  window.addEventListener('resize', () => { if (wo) renderWorkout(); });
  window.addEventListener('beforeunload', () => {
    if (device && device.gatt.connected) { userDisconnect = true; device.gatt.disconnect(); }
  });
  setInterval(tick, 1000);

  // Nur für automatische Tests: Zeit im Demo-Modus vorspulen, Pausieren simulieren
  window.__vt = {
    get state() { return { session, mode, targetWatt, grade, wo: wo && { t: wo.t, paused: wo.paused, id: wo.workout.id }, ride, profile, settings }; },
    fastForward(seconds) { if (wo) wo.t += seconds; },
    setRest(v) { demo.rest = v; },
    addRideSeconds(s, watts = 200) { if (!ride) ride = newRide(); ride.seconds += s; ride.kJ += (watts * s) / 1000; ride.powerSum += watts * s; ride.km += s * 0.009; },
  };
}
