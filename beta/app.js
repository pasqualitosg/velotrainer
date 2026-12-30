'use strict';

// Muss bei jeder Änderung erhöht werden – gleiche Nummer wie ?v= in index.html (alle Dateien)
const APP_VERSION = 20;

// Benötigt: ftms.js, workouts.js, game.js, climbs.js, landscape.js, streetview.js, rides.js,
// worldroutes.js, worlds.js, worldscenes.js, worldkit.js, worldview.js, geolight.js, georider.js, geoplants.js, geohouse.js, geoview.js, worldsound.js (vorher geladen); vendor/three.min.js lädt openWorld bei Bedarf

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const fmtInt = (n) => Math.round(n).toLocaleString('de-CH');
  const fmt1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

  // =========================================================================
  // Speicher (nur auf diesem Gerät)
  // =========================================================================
  const STORE = {
    settings: 'vt.settings', profile: 'vt.profile', workouts: 'vt.workouts', best: 'vt.best',
    climbReal: 'vt.climbreal', customClimbs: 'vt.customclimbs', postcards: 'vt.postcards',
  };
  const DEFAULT_SETTINGS = {
    ftp: DEFAULT_FTP, mass: 90, trainerMass: DEFAULT_TRAINER_MASS, difficulty: 100, weekGoal: 120,
    autoPause: true, wakeLock: true, crr: DEFAULT_CRR, cw: DEFAULT_CW, calibratedAt: null, ftpSetAt: null,
    svKey: '', svSpacing: 25, svMax: 1200, climbView: 'sv',
    worldQuality: 'auto', worldSound: true, worldCam: 'regie', worldTrainer: 'real',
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
  const climbReal = load(STORE.climbReal, {});       // echte Profile aus GPX je Pass
  let customClimbs = load(STORE.customClimbs, []);  // eigene Strecken aus GPX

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
    renderPowerZone(has);
  }

  // --- Cockpit: Leistungszone (3-s-Mittel) und Zielmarke ---------------------
  const powerWindow = [];   // [Zeit ms, Watt]
  const PZ_MAX = 1.6;       // Skala bis 160 % FTP
  function power3s() {
    const now = performance.now();
    powerWindow.push([now, live.power]);
    while (powerWindow.length && now - powerWindow[0][0] > 3000) powerWindow.shift();
    return powerWindow.reduce((a, x) => a + x[1], 0) / powerWindow.length;
  }
  function pzPos(watt) { return `${Math.min(100, Math.max(0, (watt / settings.ftp / PZ_MAX) * 100))}%`; }
  function drawZoneBar() {
    $('pzBar').innerHTML = ZONES.map((z) => {
      const lo = Math.min(z.min, PZ_MAX); const hi = Math.min(z.max, PZ_MAX);
      return hi > lo ? `<span style="width:${((hi - lo) / PZ_MAX) * 100}%;background:${z.color}"></span>` : '';
    }).join('');
  }
  function currentTargetWatt() {
    if (mode === 'erg') return targetWatt;
    if (mode === 'workout' && wo && wo.liveTarget) return wo.liveTarget;
    return null;
  }
  function renderPowerZone(has) {
    const box = $('powerBox');
    const label = $('powerZone');
    const now = $('pzNow');
    const tgt = currentTargetWatt();
    $('pzTarget').hidden = tgt === null;
    if (tgt !== null) $('pzTarget').style.left = pzPos(tgt);
    if (!has || (live.power <= 5 && live.cadence === 0)) {
      box.style.removeProperty('--zone');
      now.hidden = true;
      label.textContent = has ? 'Zone erscheint beim Treten' : 'Verbinde den Trainer oder starte die Demo';
      return;
    }
    const p = power3s();
    const z = zoneFor(p / settings.ftp);
    box.style.setProperty('--zone', z.color);
    now.hidden = false;
    now.style.left = pzPos(p);
    label.innerHTML = `<b style="color:${z.color}">Zone ${z.id} ${z.name}</b>, ${Math.round((p / settings.ftp) * 100)} % FTP` +
      (tgt !== null ? `, Ziel ${Math.round(tgt)} W` : '');
  }

  // --- Laptop: Verlauf der letzten 10 Minuten ----------------------------------
  const TREND_S = 600;
  function drawTrend() {
    const canvas = $('trendChart');
    if (!canvas || !canvas.offsetParent) return;   // nur sichtbar zeichnen (Laptop)
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth; const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const tr = ride && ride.track;
    const n = trackLength(tr);
    const maxW = Math.max(settings.ftp * 1.4, ...(n ? tr.p.slice(-TREND_S) : [0]));
    const Y = (v) => h - 4 - (v / maxW) * (h - 12);
    const ftpLine = () => {
      ctx.strokeStyle = 'rgba(238,243,245,0.55)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, Y(settings.ftp)); ctx.lineTo(w, Y(settings.ftp)); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '11px Barlow, sans-serif';
      const label = `FTP ${settings.ftp} W`;
      ctx.fillStyle = 'rgba(23,41,54,0.85)'; ctx.fillRect(2, Y(settings.ftp) - 15, ctx.measureText(label).width + 6, 13);
      ctx.fillStyle = 'rgba(238,243,245,0.85)'; ctx.fillText(label, 5, Y(settings.ftp) - 5);
    };
    if (!n) {
      ftpLine();
      ctx.fillStyle = 'rgba(147,166,178,0.9)'; ctx.font = '13px Barlow, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Der Verlauf erscheint, sobald du trittst.', w / 2, h / 2 + 4); ctx.textAlign = 'left';
      $('trendInfo').textContent = 'letzte 10 Min.';
      return;
    }
    const tEnd = tr.t[n - 1];
    const tStart = tEnd - TREND_S;
    const X = (t) => ((t - tStart) / TREND_S) * w;
    const bw = Math.max(1, w / TREND_S + 0.6);
    for (let i = n - 1; i >= 0 && tr.t[i] > tStart; i--) {
      ctx.fillStyle = zoneFor(tr.p[i] / settings.ftp).color;
      const y = Y(tr.p[i]);
      ctx.fillRect(X(tr.t[i]), y, bw, h - 4 - y);
    }
    // Kadenz als Linie (Skala 0–130)
    ctx.strokeStyle = '#eef3f5'; ctx.lineWidth = 1.5; ctx.beginPath();
    let started = false;
    for (let i = 0; i < n; i++) {
      if (tr.t[i] <= tStart) continue;
      const x = X(tr.t[i]); const y = h - 4 - (Math.min(130, tr.c[i]) / 130) * (h - 12);
      if (!started || tr.t[i] - tr.t[i - 1] > PAUSE_GAP_S) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ftpLine();
    const recent = tr.p.slice(-Math.min(n, TREND_S));
    $('trendInfo').textContent = `Ø ${fmtInt(recent.reduce((a, b) => a + b, 0) / recent.length)} W, letzte 10 Min.`;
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
  // Steigung senden; baseCrr (z. B. Kopfsteinpflaster) optional
  const sendSim = latestSender(async ({ grade: g, baseCrr, difficulty = settings.difficulty }) => {
    const eff = effectiveGrade(g, { difficulty, totalMass: settings.mass, trainerMass: settings.trainerMass });
    const crr = (baseCrr || settings.crr) * weightFactor(settings.mass, settings.trainerMass);
    const key = `${eff}|${crr.toFixed(5)}|${settings.cw}`;
    if (key === lastSentGrade) return;
    const r = await cpSend(buildSimulation({ grade: eff, crr, cw: settings.cw }), `Steigung ${fmt1(g)} % → gesendet ${eff.toFixed(2)} %`);
    if (r && r.ok) lastSentGrade = key;
  });
  const sendGrade = (g) => sendSim({ grade: g });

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
    } else if (was === 'sim' || was === 'climb') {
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
    const inClimb = Boolean(cl);
    ui.modePicker.hidden = inWorkout || inClimb;
    ui.panelErg.hidden = inWorkout || inClimb || uiMode !== 'erg';
    ui.panelSim.hidden = inWorkout || inClimb || uiMode !== 'sim';
    ui.panelWorkout.hidden = !inWorkout;
    $('panel-climb').hidden = !inClimb;
    $('clPauseBtn').textContent = cl && mode !== 'climb' ? 'Widerstand an' : 'Widerstand aus';
    $$('.seg-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === uiMode));
    $('calibBtn').disabled = !ctl || mode === 'calib' || Boolean(wo) || Boolean(cl);
    renderWorldPromo();
  }

  // =========================================================================
  // Fahrt aufzeichnen (Sekundentakt)
  // =========================================================================
  let ride = null;
  let rideMoving = false;      // tritt gerade; sonst steht die Fahrzeit still
  let lastTick = performance.now();

  function newRide() {
    const now = new Date();
    return {
      id: `r${now.getTime()}`, start: now, startHour: now.getHours(), seconds: 0, kJ: 0, km: 0, maxPower: 0,
      steepSeconds: 0, cadence95Seconds: 0, powerSum: 0, workout: null,
      track: trackNew(now.getTime()), simAlt: 0, lastDraft: 0,
    };
  }

  // Jede Sekunde ein Messpunkt (nur beim Treten), Höhe am Pass oder im Steigungsmodus
  function recordSample() {
    if (!ride) return;
    let alt = null;
    if (cl) alt = altAt(cl.climb.profile, cl.dist);
    else if (wo && wo.real) alt = wo.real.ride.alt + seriesAt(wo.real.route.h, wo.t);
    else if (wr && !wr.tour) alt = wr.r.alt + seriesAt(wr.route.h, wr.tw);
    else if (mode === 'sim') alt = ride.simAlt;
    trackPush(ride.track, {
      t: (Date.now() - ride.start.getTime()) / 1000, power: live.power, cadence: live.cadence,
      speed: cl ? cl.v * 3.6 : wo && wo.real ? wo.real.v * 3.6 : wr && !wr.tour ? wr.v * 3.6 : live.speed, dist: ride.km * 1000, alt,
    });
  }

  function rideCounters(r) {
    return {
      id: r.id, seconds: r.seconds, kJ: r.kJ, km: r.km, maxPower: r.maxPower, steepSeconds: r.steepSeconds,
      cadence95Seconds: r.cadence95Seconds, startHour: r.startHour,
      avgPower: r.seconds ? r.powerSum / r.seconds : 0, workout: r.workout || null, climb: r.climb || null,
    };
  }

  function rideName(r) {
    if (r.workout && r.workout.name) return r.workout.name;
    if (r.climb && r.climb.name) return r.climb.name;
    return 'Freie Fahrt';
  }

  // Gespeicherte Fahrt (IndexedDB): Eckdaten + Spur
  function rideRecord(r, extra = {}) {
    return {
      id: r.id, v: 1, start: r.start.getTime(), date: r.start.toISOString(), name: rideName(r),
      kind: r.workout ? 'workout' : r.climb ? 'climb' : 'free', ftp: settings.ftp, mass: settings.mass,
      counters: rideCounters(r), track: r.track, ...extra,
    };
  }

  // Zwischenstand alle 30 s sichern, falls der Browser die Seite schliesst
  function saveDraft(force = false) {
    if (!ride || !ride.track) return;
    const now = Date.now();
    if (!force && now - ride.lastDraft < 30000) return;
    ride.lastDraft = now;
    rideDbPut({ ...rideRecord(ride), id: 'draft', rideId: ride.id }).catch(() => { /* ohne Speicher weiter */ });
  }

  function tick() {
    const now = performance.now();
    const dt = Math.min(2, (now - lastTick) / 1000);
    lastTick = now;
    if (!session) return;
    // Keine Daten mehr seit 3 s → als Stillstand werten
    if (live.lastPacket && now - live.lastPacket > 3000) { live.power = 0; live.cadence = 0; live.speed = 0; renderLive(); }
    const moving = live.cadence > 0 || live.power > 5;
    rideMoving = moving;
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
      // An einem Pass zählt die Strecke auf der Strasse (siehe climbTick), sonst das Tempo des Trainers
      // (auf der Weltreise ebenso: Meter in der Welt)
      // (echte Strecken zählen ihre Meter selbst, siehe realStep)
      if (wo && wo.real) { /* realStep */ } else if (wr && !wr.tour) { const d = wr.dist - wr.kmMark; if (d > 0 && d < 150) ride.km += d / 1000; wr.kmMark = wr.dist; } else if (!cl) ride.km += (live.speed * dt) / 3600;
      ride.powerSum += live.power * dt;
      ride.maxPower = Math.max(ride.maxPower, live.power);
      if ((mode === 'sim' && grade >= 6) || (cl && cl.grade >= 6) || (wo && wo.real && !wo.paused && wo.real.grade >= 6)) ride.steepSeconds += dt;
      if (live.cadence >= 95) ride.cadence95Seconds += dt;
      if (!cl && mode === 'sim') ride.simAlt += (grade / 100) * (live.speed * dt) / 3.6;
    }
    if (wo) workoutTick(dt, now);
    if (cl) climbTick(dt, now);
    if (ride && moving) { recordSample(); saveDraft(); }
    renderRide();
    drawTrend();
  }

  function rideHm() { return ride ? hmFromWork(ride.kJ, settings.mass) : 0; }

  function renderRide() {
    const paused = Boolean(ride) && !rideMoving;
    ui.rideBar.classList.toggle('is-idle', !ride);
    ui.rideBar.classList.toggle('is-paused', paused);
    ui.rideEndBtn.hidden = !ride;
    $('rideEndBtn2').hidden = !ride;
    $('rideTimeLabel').textContent = paused ? 'Fahrzeit (Pause)' : 'Fahrzeit';
    ui.rideTime.textContent = formatDuration(ride ? ride.seconds : 0);
    ui.rideKm.textContent = fmt1(ride ? ride.km : 0);
    ui.rideKj.textContent = fmtInt(ride ? ride.kJ : 0);
    ui.rideHm.textContent = `+${fmtInt(rideHm())}`;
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
      toast(`Stufe ${info.level} erreicht! Nächstes Ziel der Passjagd: ${info.pass.name}.`);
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

  function startWorkout(id, intensity = 100) {
    const base = worldRideById(id);
    // Echte Strecke: Abschnitte und Zeiten hängen von FTP, Gewicht und Tagesform ab
    const plan = !base || !base.real ? null : wr && wr.r.id === id ? { ride: wr.r, route: wr.route } : planWorld(base, intensity);
    const world = plan ? plan.ride : base;
    const workout = world ? worldWorkout(world) : allWorkouts().find((w) => w.id === id);
    if (!workout) return;
    if (!canControl()) { toast('Verbinde zuerst den Trainer oder starte die Demo.'); return; }
    if (wo) { toast('Es läuft schon ein Workout.'); return; }
    if (cl) { toast('Beende zuerst die Pass-Fahrt.'); return; }
    wo = {
      workout, t: 0, paused: false, autoPaused: false, intensity, samples: [], powers: [],
      segIndex: -1, cueUntil: 0, shownCues: new Set(), ergReady: false, inFree: false,
      lowCadenceSince: null, started: new Date(),
      real: plan ? { ...plan, slope: settings.worldTrainer !== 'erg', difficulty: settings.worldTrainer === 'soft' ? 50 : 100, cobble: worldCobbleFrom(plan.ride), v: 0, dist: 0, seconds: 0, grade: 0 } : null,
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
    $('woIntensity').textContent = `${intensity} %`;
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

  // Widerstand für die Pause senken, damit das Wieder-Antreten leicht geht
  function easeOff() {
    if (!wo.ergReady) return;
    if (wo.real && wo.real.slope) sendSim({ grade: Math.min(0, wo.real.grade) }); else sendWatt(clampTarget(Math.round(settings.ftp * 0.4), powerRange));
  }

  // Echte Strecke: Die Leistung bestimmt das Tempo, das Tempo den Ort und der Ort die Zeit im Plan
  function realStep(dt) {
    const q = wo.real; const { route } = q;
    const here = seriesAt(route.d, wo.t);
    if (Math.abs(here - q.dist) > 1) { q.dist = here; q.skipped = true; }   // Abschnitt übersprungen: keine Bestzeit
    q.grade = realGrade(route.real, q.dist);
    const want = live.power > 0 ? Math.min(12.5, worldSpeed(live.power, q.grade, q.dist >= q.cobble ? COBBLE_WORLD_CRR : undefined)) : 0;
    q.v += (want - q.v) * Math.min(1, dt * (want > q.v ? 0.8 : 1.2));
    if (q.v < 0.05) q.v = 0;
    const before = q.dist;
    q.dist = Math.min(route.length, q.dist + q.v * dt);
    q.seconds += dt;
    if (ride) ride.km += (q.dist - before) / 1000;
    wo.t = worldTimeAt(route, q.dist);
  }
  const woAccuracy = () => (wo.real && wo.real.slope ? accuracy(wo.samples, 5, 0.10, WORLD_SLOPE_MIN) : accuracy(wo.samples));

  function workoutTick(dt, now) {
    const w = wo.workout;
    // Auto-Pause: 4 s ohne Treten (nicht im Rampentest nach dem Einfahren)
    const rampPhase = w.rampTest && wo.t >= RAMP_WARMUP_S;
    const stopped = live.zeroCadenceSince !== null && now - live.zeroCadenceSince > 4000;
    if (settings.autoPause && !rampPhase) {
      if (stopped && !wo.paused) {
        wo.paused = true; wo.autoPaused = true; log('Workout automatisch pausiert.');
        easeOff();
      } else if (!stopped && wo.autoPaused && live.cadence > 0) {
        wo.paused = false; wo.autoPaused = false; lastSentWatt = null; lastSentGrade = null; log('Workout fortgesetzt.');
      }
    }
    // Rampentest: Ende, wenn die Kadenz 6 s unter 35 U/min fällt
    if (rampPhase) {
      if (live.cadence < 35) {
        if (wo.lowCadenceSince === null) wo.lowCadenceSince = now;
        else if (now - wo.lowCadenceSince > 6000) { finishWorkout(true, true); return; }
      } else wo.lowCadenceSince = null;
    }
    if (!wo.paused) { if (wo.real) realStep(dt); else wo.t += dt; }

    const at = segmentAt(w, wo.t);
    if (!at) { finishWorkout(true); return; }
    if (at.index !== wo.segIndex) {
      wo.segIndex = at.index;
      if (at.index > 0) buzz([60, 40, 60]);
    }
    const target = workoutTarget(at.seg, at.tInSeg);
    wo.liveTarget = wo.paused ? null : target;
    // Trainer steuern
    if (wo.ergReady && !wo.paused) {
      if (wo.real && wo.real.slope) {
        sendSim({ grade: Math.round(wo.real.grade * 10) / 10, difficulty: wo.real.difficulty, baseCrr: wo.real.dist >= wo.real.cobble ? COBBLE_WORLD_CRR : undefined });
      } else if (target === null) {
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
    if (!cue && wo.real) cue = `Steigung ${fmtGrade(wo.real.grade)} %, noch ${fmt1((wo.real.route.length - wo.real.dist) / 1000)} km`;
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
    const acc = woAccuracy();
    $('woStarsLive').textContent = acc === null ? '–' : `${Math.round(acc * 100)} %`;
    drawWorkoutChart($('woChart'), w, { t: wo.t, powers: wo.powers, ftp: settings.ftp, intensity: wo.intensity, window: w.rampTest });
  }

  function pauseWorkout(force) {
    if (!wo) return;
    wo.paused = force === true ? true : !wo.paused;
    wo.autoPaused = false;
    if (wr) setTimeout(renderWorldButtons, 0);
    log(wo.paused ? 'Workout pausiert.' : 'Workout fortgesetzt.');
    if (wo.paused) easeOff();       // in der Pause leicht weitertreten können
    else { lastSentWatt = null; lastSentGrade = null; }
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
    const acc = woAccuracy();
    let stars = w.rampTest ? 0 : starsFor(acc, completed);
    let ftpResult = null;
    if (w.rampTest) {
      ftpResult = wo.t > RAMP_WARMUP_S + 60 ? ftpFromRamp(wo.powers) : null;
      completed = Boolean(ftpResult);
    }
    const world = wr && !wr.tour ? worldResult() : null;
    const result = { name: w.name, id: w.id, completed, stars, accuracy: acc, rampTest: Boolean(w.rampTest), ftp: ftpResult ? ftpResult.ftp : null, best1min: ftpResult ? ftpResult.best1min : null };
    if (world) { result.world = world.result; if (wo.real && completed && !wo.real.skipped) result.world.time = Math.round(wo.real.seconds); if (world.card && ride && ride.seconds >= 60) { savePostcard(world.card); result.world.postcard = true; } closeWorld(); }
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
  let lastRecord = null;    // zuletzt beendete Fahrt (auch ohne Speicher verfügbar)

  function finishRide() {
    if (wo) finishWorkout(false);
    if (cl) finishClimb(false);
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
    const rideData = rideCounters(r);
    const res = evaluateRide(profile, rideData, { mass: settings.mass, weekGoalMin: settings.weekGoal });
    profile = res.profile;
    save(STORE.profile, profile);
    log(`Fahrt beendet: ${formatDuration(r.seconds)}, ${fmt1(r.km)} km, ${fmtInt(r.kJ)} kJ, +${fmtInt(res.hm)} Hm, ${trackLength(r.track)} Messpunkte.`);
    const record = rideRecord(r, { hm: Math.round(res.hm) });
    lastRecord = record;
    rideDbPut(record)
      .then(() => rideDbDelete('draft'))
      .then(() => rideDbPrune())
      .then(() => log(`Fahrt gespeichert (${record.id}).`))
      .catch((err) => log(`Fahrt konnte nicht gespeichert werden: ${err && err.message ? err.message : err}`));
    showSummary(rideData, res);
    $('sumRideActions').hidden = trackLength(r.track) < 2;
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
    const climbBox = $('sumClimb');
    if (r.climb) {
      const c = r.climb;
      climbBox.hidden = false;
      const cr = res.climbResult;
      climbBox.innerHTML = c.completed
        ? `${escapeHtml(c.name)}${c.from && c.from !== 'Start' ? ` ab ${escapeHtml(c.from)}` : ''}<b>${formatDuration(c.seconds)}</b>` +
          (cr && cr.prevBest !== null ? (cr.newBest ? `Neue Bestzeit! Vorher ${formatDuration(cr.prevBest)}.` : `Bestzeit ${formatDuration(cr.prevBest)}.`) : 'Deine erste Zeit an diesem Pass.')
        : `${escapeHtml(c.name)}: ${fmt1(c.distance / 1000)} von ${fmt1(c.length / 1000)} km gefahren.`;
      if (c.completed) $('sumTitle').textContent = `${c.name} bezwungen`;
      const m = MEDALS.find((x) => x.id === c.medal);
      if (c.completed) climbBox.innerHTML += m ? `<div style="margin-top:0.5rem">${medalDot(m.id)} <b style="display:inline;font-size:1.3rem;color:${m.color}">${m.name}</b></div>` : '<div style="margin-top:0.5rem">Diesmal ohne Medaille. Bronze wartet!</div>';
      const st = $('sumStamp');
      st.hidden = !c.completed;
      if (c.completed) st.innerHTML = stampHtml({ id: c.id, name: c.name }, profile.climbs[c.id]);
    } else { climbBox.hidden = true; $('sumStamp').hidden = true; }
    const wb = $('sumWorld');
    const wd = w && w.world;
    wb.hidden = !wd;
    if (wd) {
      const wrd = worldRideById(w.id);
      wb.innerHTML = `<div class="sum-items"><img src="${itemImg(wrd)}" alt=""><b>${wd.items}</b><span>von ${wd.itemsTotal} ${escapeHtml(wrd.item.many)}<br>davon ${wd.gold} golden</span></div>${wd.time ? `<p class="sum-time">Zeit für die Strecke: <b>${formatDuration(wd.time)}</b></p>` : ''}` +
        (wd.postcard ? postcardHtml(postcards[0]) : '');
      if (w.completed) {
        const st = $('sumStamp');
        st.hidden = false;
        st.innerHTML = `<div class="stamp is-done" style="--stamp:${['', '#3fc1c9', '#f2c200', '#ff7a59'][wrd.level]}"><div><b>${escapeHtml(wrd.stamp || wrd.country)}</b><span>${new Date().toLocaleDateString('de-CH')}</span><span>Weltreise</span></div></div>`;
      }
    }
    $('sumBadges').innerHTML = res.newBadges.map((b) => badgeHtml(b)).join('');
    $('summary').hidden = false;
    const celebrate = res.levelUp || res.newBadges.length > 0 || (w && w.completed) || (r.climb && r.climb.completed);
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
  // Weltreise: Liste, Startseite, bildfüllende Fahrt
  // =========================================================================
  let wr = null;             // laufende Weltreise: { r, route, view, tw, dist, v, … }
  let worldIntroId = null;
  let postcards = load(STORE.postcards, []);
  const worldImg = (id) => `worlds/${id}.jpg`;
  const itemImg = (r) => `worlds/item-${r.item.kind}.png`;
  const worldSpeed = (p, g, crr) => speedForPower(p, g, settings.mass, crr || settings.crr, settings.cw);
  const planWorld = (r, intensity = 100) => worldPlan(r, (settings.ftp * intensity) / 100, worldSpeed);
  const worldCobbleFrom = (r) => { const q = r.stops.find((x) => x[2] === 'gasse'); return q ? q[0] * 1000 : Infinity; };
  const fmtGrade = (g) => { const x = Math.round(g * 10) / 10; return fmt1(x === 0 ? 0 : x).replace('-', '−'); };
  const worldMinutes = (r) => (r.real ? `ca. ${Math.round(planWorld(r).ride.estimate)}` : String(r.minutes));
  const CAM_NAMES = { regie: 'Regie', hinten: 'Hinten', nah: 'Nah dran', ego: 'Ich-Sicht', drohne: 'Drohne' };

  function worldPeak(r, intensity = 100) { return Math.round((Math.max(...r.segments.map((s) => Math.max(s.from, s.to))) * settings.ftp * intensity) / 100); }

  function renderWorldPromo() {
    const el = $('worldPromo');
    const next = nextWorldRide(profile.world) || WORLD_RIDES[0];
    el.hidden = Boolean(wo) || Boolean(cl);
    if (el.dataset.id === next.id) return;
    el.dataset.id = next.id;
    el.style.backgroundImage = `url("${worldImg(next.id)}")`;
    el.innerHTML = `<span><small>Weltreise, nächste Etappe</small><b>${escapeHtml(next.country)}: ${escapeHtml(next.name)}</b><i>${worldMinutes(next)} Minuten, ${WORLD_LEVELS[next.level]}</i></span>`;
  }

  function renderWorldList() {
    const box = $('worldList');
    box.innerHTML = '';
    for (const min of [30, 45, 60, 0]) {   // 0 = echte Strecken, ohne feste Dauer
      const head = document.createElement('div');
      head.className = 'w-group';
      head.innerHTML = min ? `<b>${min}</b><span>Minuten</span>` : '<b class="w-group-text">Echte Strecke</b><span>mit echter Steigung</span>';
      const row = document.createElement('div');
      row.className = 'w-row';
      for (const r of WORLD_RIDES.filter((x) => (min ? !x.real && x.minutes === min : x.real))) {
        const w = worldWorkout(r);
        const rec = (profile.world || {})[r.id];
        const best = bestStars[r.id] || 0;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'w-card';
        card.dataset.id = r.id;
        card.innerHTML = `
          <div class="w-card-pic"><img src="${worldImg(r.id)}" alt="" loading="lazy">
            ${rec ? `<div class="w-card-stamp">${escapeHtml(r.stamp || r.country)}<small>${best ? '★'.repeat(best) : 'befahren'}</small></div>` : ''}
            <div class="w-card-name"><b>${escapeHtml(r.name)}</b><span>${escapeHtml(r.country)}, ${escapeHtml(r.region)}</span></div>
          </div>
          <div class="w-card-body"><canvas height="44"></canvas>
            <div class="w-card-line"><span>${escapeHtml(r.focus)}</span><span class="w-lvl w-lvl-${r.level}">${WORLD_LEVELS[r.level]}</span></div>
          </div>`;
        card.addEventListener('click', () => openWorldIntro(r.id));
        row.appendChild(card);
        requestAnimationFrame(() => { const cv = card.querySelector('canvas'); if (r.real) drawProfileChart(cv, { profile: worldProfile(r) }); else drawWorkoutChart(cv, w, { ftp: settings.ftp, t: undefined }); });
      }
      box.append(head, row);
    }
    renderPostcards();
  }

  function postcardHtml(p, link = true) {
    const d = new Date(p.date).toLocaleDateString('de-CH');
    return `<figure class="w-postcard"><img src="${p.img}" alt="Postkarte aus ${escapeHtml(p.country)}"><figcaption><span><b>${escapeHtml(p.country)}</b><br>${d}, ${fmt1(p.km || 0)} km</span>` +
      `${link ? `<a href="${p.img}" download="Postkarte ${escapeHtml(p.country)} ${d}.jpg">Speichern</a>` : ''}</figcaption></figure>`;
  }
  function renderPostcards() {
    $('postcardBox').hidden = !postcards.length;
    $('postcardGrid').innerHTML = postcards.map((p) => postcardHtml(p)).join('');
  }

  // --- Startseite -------------------------------------------------------------
  function openWorldIntro(id) {
    const base = worldRideById(id);
    if (!base) return;
    worldIntroId = id;
    const { ride: r, route } = planWorld(base);
    const w = worldWorkout(r);
    const ld = estimateLoad(w, settings.ftp);
    $('wiImg').src = worldImg(id);
    $('wiImg').alt = `${r.country}: ${r.name}`;
    $('wiName').textContent = r.name;
    $('wiSub').textContent = `${r.country}, ${r.region}`;
    $('wiText').textContent = r.text;
    const steep = Math.max(...route.grade);
    $('wiFacts').innerHTML = (r.real
      ? [[`~${Math.round(r.estimate)}`, 'Minuten'], [fmt1(route.length / 1000), 'km'], [fmtInt(route.ascent), 'Hm'], [`${Math.round(steep)} %`, 'steilstes Stück']]
      : [[r.minutes, 'Minuten'], [WORLD_LEVELS[r.level], 'Stufe'], [fmt1(route.length / 1000), 'km (ca.)'], [ld.tss, 'TSS']])
      .map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    $('wiStops').innerHTML = r.chapters.map((c) => `<li><small>${r.real ? `km ${fmt1(c.km)}` : `Min. ${Math.floor(c.at)}`}</small>${escapeHtml(c.name)}</li>`).join('');
    $('wiItem').src = itemImg(r);
    $('wiItemText').innerHTML = `Du fährst mit <b>${escapeHtml(r.companion.name)}</b>. Unterwegs sammelst du <b>${escapeHtml(r.item.many)}</b>: Triffst du die Zielwatt, gehört dir das Stück. Stimmt auch die Kadenz, wird es golden.`;
    $('wiReal').hidden = !r.real;
    if (r.real) {
      const slow = Math.max(...route.grade) ; const pw = Math.round(settings.ftp * 0.95);
      $('wiRealText').textContent = `Mit ${pw} W fährst du im steilsten Stück etwa ${fmt1(worldSpeed(pw, slow) * 3.6)} km/h. Reicht dir der leichteste Gang dafür nicht, nimm «Halbe Steigung»: Der Trainer lässt dich dann nur die Hälfte spüren, Tempo und Anzeige bleiben echt.`;
      document.querySelector(`input[name="wiTr"][value="${settings.worldTrainer}"]`).checked = true;
      worldItemHint(r);
    }
    for (const k of [85, 100, 107]) $(`wiW${k}`).textContent = `bis ${worldPeak(r, k)} W`;
    document.querySelector('input[name="wiInt"][value="100"]').checked = true;
    $('wiFtp').hidden = Boolean(settings.ftpSetAt);
    $('wiFtp').textContent = `Gerechnet mit einer FTP von ${settings.ftp} W. Das ist noch ein Schätzwert: Fühlt es sich zu hart an, wähle «Müde» oder nimm unterwegs Intensität weg.`;
    const rec = (profile.world || {})[id];
    $('wiBest').textContent = rec ? `${rec.count}× gefahren, bestes Ergebnis: ${rec.items} von ${rec.itemsTotal} ${r.item.many}, davon ${rec.gold} golden.${rec.time ? ` Bestzeit: ${formatDuration(rec.time)}.` : ''}` : '';
    $('worldIntro').hidden = false;
    $('worldIntro').querySelector('.sheet').scrollTop = 0;
    requestAnimationFrame(() => (r.real ? drawProfileChart($('wiChart'), { profile: worldProfile(r) }) : drawWorkoutChart($('wiChart'), w, { ftp: settings.ftp })));
  }
  function worldItemHint(r) {
    $('wiItemText').innerHTML = `Du fährst mit <b>${escapeHtml(r.companion.name)}</b>. Unterwegs sammelst du <b>${escapeHtml(r.item.many)}</b>: ` + (settings.worldTrainer === 'erg'
      ? 'Triffst du die Zielwatt, gehört dir das Stück. Mit mindestens 70 U/min wird es golden.' : 'Trittst du mindestens 85 % vom Richtwert, gehört dir das Stück. Ab 100 % wird es golden.');
  }
  function closeWorldIntro() { $('worldIntro').hidden = true; }

  // --- Welt öffnen --------------------------------------------------------------
  function worldQuality() {
    let gpu = '';
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return null;
      const e = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    } catch (err) { return null; }
    const mobile = window.matchMedia && window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;
    const q = settings.worldQuality && settings.worldQuality !== 'auto' ? settings.worldQuality : guessWorldQuality(gpu, mobile);
    log(`Weltreise: Grafik «${q}», Chip ${gpu}`);
    return q;
  }
  const nextFrame = () => new Promise((resolve) => { const t = setTimeout(resolve, 250); requestAnimationFrame(() => { clearTimeout(t); resolve(); }); });

  async function openWorld(id, { tour = false, intensity = 100 } = {}) {
    const base = worldRideById(id);
    if (!base || wr) return;
    if (!tour && !canControl()) { toast('Verbinde zuerst den Trainer oder starte die Demo. Den Rundflug kannst du auch so ansehen.', 5000); return; }
    if (wo) { toast('Es läuft schon ein Workout.'); return; }
    if (cl) { toast('Beende zuerst die Pass-Fahrt.'); return; }
    if (!tour && mode) stopResistance(true);
    const quality = worldQuality();
    if (!quality) {
      toast(tour ? 'Dieser Browser kann keine 3D-Grafik anzeigen.' : 'Keine 3D-Grafik möglich. Das Training läuft in der normalen Ansicht.', 6000);
      if (!tour) { closeWorldIntro(); startWorkout(id, intensity); }
      return;
    }
    const { ride: r, route } = planWorld(base, intensity);
    route.ftp = (settings.ftp * intensity) / 100;
    const me = {
      r, route, tour, view: null, sound: null, raf: null, last: performance.now(), tw: 0, dist: 0, kmMark: 0, v: 0, off: 0, rate: 1, p3: 0,
      items: 0, gold: 0, seen: 0, streak: 0, hudAt: 0, chartAt: 0, seg: -1, segAt: 0, chap: -1, said: 0, tick: 0, postcard: null, photo: 0, stop: 0, stopT: 0,
    };
    wr = me;
    const sec = $('world');
    sec.hidden = false;
    sec.classList.toggle('is-tour', tour);
    document.body.classList.add('in-world');
    closeWorldIntro();
    $('wvFade').className = 'wv-fade is-on is-loading';
    $('wvLoadName').textContent = r.name;
    if (r.real) me.profile = worldProfile(r);
    sec.classList.toggle('is-real', Boolean(r.real));
    $('wvItemImg').src = itemImg(r);
    $('wvTalk').hidden = true; $('wvPaused').hidden = true; $('wvPop').className = 'wv-pop'; $('wvChapter').className = 'wv-chapter';
    $('wvEndBtn').textContent = tour ? 'Rundflug beenden' : 'Beenden';
    delete $('wvEndBtn').dataset.label;
    try {
      await nextFrame(); await nextFrame();
      const THREE = await import('./vendor/three.min.js?r=188b');
      if (wr !== me) return;
      const canvas = document.createElement('canvas');
      $('wvStage').replaceChildren(canvas);
      // Vermessene Landschaft (geoview.js); fehlen die Daten, zum Beispiel ohne Internet, zeigt die alte Ansicht die Fahrt
      const geoQuality = settings.worldQuality === 'auto' && window.matchMedia('(pointer: coarse)').matches ? 'sparsam' : quality;   // Handy: weniger Bäume, dafür flüssig
      let geo = null;
      const simple = (err) => { geo = null; log(`Weltreise: genaue Landschaft nicht möglich (${err.message}), einfache Ansicht.`); toast('Die genaue Landschaft konnte nicht geladen werden. Du siehst die einfache Ansicht.', 6000); };
      if (r.geo) { try { geo = await loadGeoData(r.geo, GEO_DATA_VERSION, geoQuality); } catch (err) { simple(err); } }
      if (wr !== me) return;
      const make = { canvas, THREE, ride: r, route, quality, onItem: worldItem, onGate: (q) => { if (me.sound) me.sound.event('gate'); void q; }, onSound: (k) => { if (me.sound) me.sound.event(k); } };
      if (geo) { try { me.view = createGeoView({ ...make, geo, quality: geoQuality }); } catch (err) { simple(err); make.canvas = document.createElement('canvas'); $('wvStage').replaceChildren(make.canvas); } }
      if (!geo) me.view = createWorldView({ ...make, scene: worldSceneFor(WORLD_SCENES[id], route) });
      me.geo = Boolean(geo);
      make.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); log('Weltreise: Grafik-Kontext verloren.'); worldFailed(me, new Error('Grafik wurde vom Gerät beendet')); });
      me.view.resize();
      me.view.setCamera(tour ? 'regie' : (settings.worldCam || 'regie'));
      me.view.frame(0.016, worldState(me));
      me.view.warmup();
      try { me.sound = createWorldSound(r); me.sound.setOn(settings.worldSound); } catch (err) { log(`Klänge nicht möglich: ${err.message}`); }
      if (!tour) {
        startWorkout(id, intensity);
        if (!wo) { closeWorld(); return; }
        me.view.playShot('kran', 7);
      } else { me.stop = 0; worldTourGo(0); }
      renderWorldButtons();
      worldControls(4500);
      me.last = performance.now();
      me.raf = requestAnimationFrame(worldFrame);
      $('wvFade').className = 'wv-fade';
      keepAwake();
    } catch (err) { worldFailed(me, err); }
  }

  // 3D geht nicht (mehr): Training in der normalen Ansicht weiterführen
  function worldFailed(me, err) {
    if (wr !== me) return;
    log(`Weltreise FEHLER: ${err && err.message}`);
    const { tour } = me;
    const { id } = me.r;
    const running = Boolean(wo);
    closeWorld();
    toast(tour ? 'Die Welt konnte nicht geladen werden.' : 'Die 3D-Welt läuft auf diesem Gerät nicht. Das Training geht in der normalen Ansicht weiter.', 6000);
    if (!tour && !running && canControl()) startWorkout(id);
  }

  function closeWorld() {
    const me = wr;
    if (!me) return;
    wr = null;
    cancelAnimationFrame(me.raf);
    clearTimeout(worldControls.timer);
    clearTimeout(worldTalk.timer);
    if (me.sound) me.sound.stop();
    if (me.view) { try { me.view.dispose(); } catch (err) { log(`Weltreise schliessen: ${err.message}`); } }
    $('wvStage').replaceChildren();
    $('world').hidden = true;
    $('world').classList.remove('has-ctl', 'is-tour');
    document.body.classList.remove('in-world');
  }

  // --- Bild für Bild ---------------------------------------------------------------
  function worldState(me) {
    const seg = worldSegAt(me);
    const rel = seriesAt(me.route.power, me.tw) / me.route.ftp;
    const tour = me.tour;
    const target = wo ? wo.liveTarget : null;
    const slope = Boolean(wo && wo.real && wo.real.slope);
    const fresh = me.tw - me.segAt < 9;             // nach einem Wechsel braucht der Trainer ein paar Sekunden
    return {
      tw: me.tw, dist: me.dist, v: me.v, cad: tour ? 86 : live.cadence, power: tour ? me.route.power[Math.floor(me.tw)] : live.power, rel,
      paused: !tour && Boolean(wo && wo.paused), hit: tour || fresh || (slope ? worldSlopeHit(me.p3, target) : worldHit(me.p3, target)),
      cadHit: tour || (slope ? me.p3 >= target : wo && wo.real ? live.cadence >= 70 : worldCadenceHit(live.cadence, seg && seg.seg.cadence)),
    };
  }
  function worldSegAt(me) { return segmentAt({ segments: me.r.segments }, Math.min(me.tw, me.route.T - 0.5)); }

  function worldFrame(now) {
    const me = wr;
    if (!me || !me.view) return;
    me.raf = requestAnimationFrame(worldFrame);
    const dt = Math.min(0.5, (now - me.last) / 1000);   // auch bei wenigen Bildern pro Sekunde im Takt bleiben
    me.last = now;
    if (dt <= 0) return;
    const { route } = me;
    if (me.tour) {
      const pace = me.r.real ? 2 : 1.15;             // die echte Strecke ist am Berg langsam
      me.tw = Math.min(route.T - 1, me.tw + dt * pace);
      me.dist = seriesAt(route.d, me.tw);
      me.v = seriesAt(route.v, me.tw) * pace;
      me.stopT += dt;
      if (me.stopT > 8.5 && !me.leaving) worldTourGo(me.stop + 1);
    } else {
      if (!wo) return;
      if (wo.real) realFrame(me, dt, now); else {
      // Weltzeit folgt der Trainingszeit (die springt nur jede Sekunde), Pausen bremsen weich ab
      const want = wo.t + (wo.paused ? 0 : Math.min(1.2, (now - lastTick) / 1000));
      const diff = want - me.tw;
      if (Math.abs(diff) > 12) { me.tw = want; me.off = 0; me.dist = seriesAt(route.d, want); me.kmMark = me.dist; worldBlink(); } else {
        me.rate += ((wo.paused ? 0 : 1) - me.rate) * Math.min(1, dt * 1.6);
        me.tw = Math.min(route.T, me.tw + dt * me.rate * (1 + clampNumber(diff * 0.25, -0.35, 0.45)));
      }
      // Tempo aus der gemessenen Leistung: drückst du mehr, fährst du der Begleitung davon
      const g = seriesAt(route.grade, me.tw);
      const vp = live.power > 0 ? Math.min(12.5, worldSpeed(live.power, g)) : 0;
      me.v += (vp - me.v) * Math.min(1, dt * (vp > me.v ? 0.8 : 0.45));
      me.p3 += (live.power - me.p3) * Math.min(1, dt / 1.2);
      const vn = seriesAt(route.v, me.tw) * me.rate;
      me.off = clampNumber(me.off + (me.v - vn) * dt - (me.rate > 0.5 ? me.off * dt * 0.03 : 0), -32, 46);
      me.dist = Math.min(route.length, Math.max(me.dist, seriesAt(route.d, me.tw) + me.off));
      }
    }
    try { me.view.frame(dt, worldState(me)); } catch (err) { worldFailed(me, err); return; }
    if (me.tour || now - me.hudAt > 180) { me.hudAt = now; worldHud(me, now); }
    if (me.photo && now > me.photo) { me.photo = 0; worldPhoto(me); }
  }

  // Echte Strecke: Ort = gefahrene Meter (gerechnet einmal pro Sekunde in realStep, hier weich dazwischen)
  function realFrame(me, dt, now) {
    const q = wo.real;
    const goal = q.dist + (wo.paused ? 0 : q.v * Math.min(1.2, (now - lastTick) / 1000));
    if (Math.abs(goal - me.dist) > 80) { me.dist = goal; worldBlink(); }
    me.v += ((wo.paused ? 0 : q.v) - me.v) * Math.min(1, dt * 1.6);
    me.p3 += (live.power - me.p3) * Math.min(1, dt / 1.2);
    me.dist = Math.min(me.route.length, me.dist + Math.max(0, me.v + clampNumber((goal - me.dist) * 0.5, -me.v * 0.6, 4)) * dt);
    me.tw = worldTimeAt(me.route, me.dist);
  }

  function worldBlink() {
    const f = $('wvFade');
    f.className = 'wv-fade is-on';
    setTimeout(() => { if (wr) f.className = 'wv-fade'; }, 260);
  }

  function worldHud(me, now) {
    const { r } = me;
    // Kapitel und Begleitung
    const ci = worldChapterIndex(r, me.tw);
    if (ci !== me.chap && !me.leaving) {
      const first = me.chap < 0;
      me.chap = ci;
      const c = r.chapters[ci];
      worldTitle(c.name, first ? `${r.country}, ${r.region}` : '');
      if (!me.tour) worldTalk(me, c.say, first ? 1500 : 900);
      if (me.sound) me.sound.event('chapter');
      if (!first && !me.tour) me.view.playShot('kran', 7);
    }
    if (me.sound) me.sound.update(me.view.ambience(), me.v, !me.tour && Boolean(wo && wo.paused));
    const g = me.r.real ? realGrade(me.route.real, me.dist) : seriesAt(me.route.grade, me.tw);
    $('wvGrade').textContent = fmtGrade(g);
    $('wvGradeBox').style.setProperty('--grade', gradeColor(g));
    $('wvWedge').setAttribute('points', g >= 0 ? `0,30 44,30 44,${(29 - Math.min(16, g) * 1.75).toFixed(1)}` : `0,30 44,30 0,${(29 + Math.max(-16, g) * 1.75).toFixed(1)}`);
    if (me.tour || !wo) return;
    const rq = wo.real;
    while (me.said < r.says.length && me.tw >= r.says[me.said][0] * 60) { if (me.tw < r.says[me.said][0] * 60 + 12) worldTalk(me, r.says[me.said][1]); me.said++; }
    if (!me.postcard && !me.photo && me.tw >= r.photo * 60 - 5 && me.tw < r.photo * 60 + 20) { me.view.playShot('kran', 8); me.photo = now + 5000; }

    // Werte
    const at = segmentAt(wo.workout, wo.t);
    if (!at) return;
    const target = workoutTarget(at.seg, at.tInSeg);
    if (at.index !== me.seg) {
      if (me.seg >= 0 && me.sound && at.seg.from < 0.75) me.sound.event('easy');
      me.seg = at.index; me.segAt = wo.t;
    }
    const z = zoneFor(target / settings.ftp);
    $('wvHud').style.setProperty('--zone', z.color);
    $('wvPower').textContent = String(Math.round(live.power));
    $('wvTarget').textContent = wo.paused ? 'Pause' : `${rq && rq.slope ? 'Richtwert' : 'Ziel'} ${target} W`;
    const tol = Math.max(12, target * 0.12) / target;
    if (rq && rq.slope) { $('wvZone').style.left = '35%'; $('wvZone').style.width = '65%'; } else { $('wvZone').style.left = `${50 - tol * 100}%`; $('wvZone').style.width = `${tol * 200}%`; }
    $('wvNow').style.left = `${clampNumber((live.power / target - 0.5) * 100, 1, 99)}%`;
    $('wvCad').textContent = String(Math.round(live.cadence));
    $('wvCadGoal').textContent = at.seg.cadence ? `Ziel ${at.seg.cadence}` : '';
    $('wvCad').parentElement.classList.toggle('is-ok', worldCadenceHit(live.cadence, at.seg.cadence) && live.cadence > 0);
    const left = Math.ceil(at.remaining);
    const metres = (m) => (m >= 995 ? `${fmt1(m / 1000)} km` : `${Math.max(0, Math.round(m / 10) * 10)} m`);
    $('wvRemain').textContent = rq ? metres(at.seg.end - me.dist) : formatDuration(left);
    const next = wo.workout.segments[at.index + 1];
    const soon = left <= 5 && Boolean(next) && !wo.paused && !rq;
    $('wvRemain').classList.toggle('is-soon', soon);
    if (soon && left <= 3 && me.tick !== left) { if (me.sound) me.sound.event('tick'); }
    me.tick = soon ? left : 0;
    $('wvSeg').textContent = at.seg.label || '';
    $('wvNext').textContent = rq && next ? `dann ${metres(next.end - at.seg.end)} mit Ø\u00a0${fmtGrade(next.grade)}\u00a0%` : next ? `dann ${formatDuration(next.duration)} mit ${workoutTarget(next, 0)} W` : 'letzter Abschnitt';
    $('wvItems').textContent = String(me.items);
    $('wvItemsOf').textContent = `/${me.view.items.length}`;
    $('wvPaused').hidden = !wo.paused;
    $('wvKmh').textContent = fmt1(me.v * 3.6);
    $('wvKm').textContent = fmt1(ride ? ride.km : 0);
    $('wvHm').textContent = `+${fmtInt(rq ? seriesAt(me.route.up, me.tw) : rideHm())}`;
    if (rq) $('wvAlt').textContent = fmtInt(me.r.alt + seriesAt(me.route.h, me.tw));
    $('wvKj').textContent = fmtInt(ride ? ride.kJ : 0);
    $('wvElapsed').textContent = formatDuration(rq ? rq.seconds : wo.t);
    $('wvTotal').textContent = rq ? `noch ${metres(me.route.length - me.dist)}` : `von ${formatDuration(me.route.T)}`;
    if (now - me.chartAt > 1000) { me.chartAt = now; if (rq) drawProfileChart($('wvChart'), { profile: me.profile }, me.dist); else drawWorkoutChart($('wvChart'), wo.workout, { t: wo.t, powers: wo.powers, ftp: settings.ftp, intensity: wo.intensity }); }
  }

  function worldTitle(text, small) {
    const el = $('wvChapter');
    el.innerHTML = `${small ? `<small>${escapeHtml(small)}</small>` : ''}${escapeHtml(text)}`;
    el.classList.remove('is-on'); void el.offsetWidth; el.classList.add('is-on');
  }
  // Sprechblase der Begleitung
  function worldTalk(me, text, delay = 0) {
    clearTimeout(worldTalk.timer);
    worldTalk.timer = setTimeout(() => {
      if (wr !== me) return;
      const el = $('wvTalk');
      $('wvWho').textContent = me.r.companion.name;
      $('wvSay').textContent = text;
      el.hidden = true; void el.offsetWidth; el.hidden = false;
      worldTalk.timer = setTimeout(() => { el.hidden = true; }, 3200 + text.length * 65);
    }, delay);
  }
  function worldPop(text, gold) {
    const el = $('wvPop');
    el.textContent = text;
    el.className = 'wv-pop'; void el.offsetWidth; el.className = `wv-pop is-on${gold ? ' is-gold' : ''}`;
  }

  // Sammelstück erreicht
  function worldItem(it, hit, gold) {
    const me = wr;
    if (!me || me.tour || !wo) return;
    me.seen++;
    if (!hit) {
      me.streak = 0;
      if (me.sound) me.sound.event('miss');
      worldPop(live.power < (wo.liveTarget || 0) ? 'Knapp daneben, etwas mehr Druck' : 'Knapp daneben, etwas lockerer', false);
      return;
    }
    me.items++; me.streak++;
    if (gold) me.gold++;
    if (me.sound) me.sound.event('item', { gold });
    const c = $('wvCount'); c.classList.remove('is-hit'); void c.offsetWidth; c.classList.add('is-hit');
    worldPop(me.streak >= 5 && me.streak % 5 === 0 ? `${me.streak} in Serie!` : gold ? me.r.item.gold || `Goldene ${me.r.item.one}` : me.r.item.one, gold);
    if (me.r.item.kind === 'elephant' && gold) $('wvPop').textContent = me.streak % 5 ? 'Goldener Holzelefant' : $('wvPop').textContent;
    if (me.r.item.kind === 'maple' && gold) $('wvPop').textContent = me.streak % 5 ? 'Goldenes Ahornblatt' : $('wvPop').textContent;
  }

  function worldPhoto(me) {
    if (wr !== me || !me.view) return;
    try {
      me.postcard = { id: me.r.id, country: me.r.stamp || me.r.country, name: me.r.name, date: new Date().toISOString(), img: me.view.snapshot(), km: 0 };
      if (me.sound) me.sound.event('photo');
      const f = $('wvFade'); f.style.background = '#fff'; f.style.transition = 'opacity 0.08s'; f.className = 'wv-fade is-on';
      setTimeout(() => { f.className = 'wv-fade'; setTimeout(() => { f.style.background = ''; f.style.transition = ''; }, 200); }, 90);
      toast('Postkarte gemacht. Du findest sie nach der Fahrt unter «Weltreise».', 4500);
    } catch (err) { log(`Postkarte nicht möglich: ${err.message}`); me.postcard = {}; }
  }

  // Ergebnis der Weltreise für Zusammenfassung, Reisepass und Postkarten
  function worldResult() {
    const me = wr;
    if (!me) return null;
    const card = me.postcard && me.postcard.img ? { ...me.postcard, km: ride ? ride.km : 0 } : null;
    return { result: { country: me.r.country, items: me.items, itemsTotal: me.view ? me.view.items.length : 0, gold: me.gold }, card };
  }
  function savePostcard(card) {
    postcards = [card, ...postcards].slice(0, 18);
    try { localStorage.setItem(STORE.postcards, JSON.stringify(postcards)); } catch (err) { postcards = postcards.slice(0, 6); save(STORE.postcards, postcards); }
  }

  // --- Rundflug --------------------------------------------------------------------
  function worldTourGo(i) {
    const me = wr;
    if (!me) return;
    if (i >= me.r.tour.length) { const { id } = me.r; $('wvFade').className = 'wv-fade is-on'; me.leaving = true; setTimeout(() => { if (wr === me) { closeWorld(); openWorldIntro(id); } }, 480); return; }
    const jump = () => {
      if (wr !== me) return;
      me.leaving = false; me.stop = i; me.stopT = 0; me.tw = me.r.tour[i] * 60; me.dist = seriesAt(me.route.d, me.tw); me.chap = -2;
      const shot = ['kran', null, 'drohne', null, 'seite', null, 'kran', null, 'vorne'][i % 9];
      me.view.frame(0.016, worldState(me));
      if (shot) me.view.playShot(shot, 9);
      $('wvFade').className = 'wv-fade';
    };
    if (i === 0) { jump(); return; }
    me.leaving = true;
    $('wvFade').className = 'wv-fade is-on';
    setTimeout(jump, 470);
  }

  // --- Bedienung ---------------------------------------------------------------------
  function worldControls(ms = 3800) {
    if (!wr) return;
    $('world').classList.add('has-ctl');
    clearTimeout(worldControls.timer);
    worldControls.timer = setTimeout(() => { if (!$('wvCtl').contains(document.activeElement) || document.activeElement.matches(':not(:focus-visible)')) $('world').classList.remove('has-ctl'); else worldControls(ms); }, ms);
  }
  function renderWorldButtons() {
    if (!wr) return;
    $('wvPauseBtn').textContent = wo && wo.paused ? 'Weiter' : 'Pause';
    $('wvIntensity').textContent = wo ? `${wo.intensity} %` : '100 %';
    $('wvCamBtn').textContent = `Kamera: ${CAM_NAMES[wr.view ? wr.view.camera : 'regie']}`;
    $('wvSoundBtn').textContent = settings.worldSound ? 'Ton aus' : 'Ton an';
    $('wvFullBtn').textContent = document.fullscreenElement ? 'Vollbild aus' : 'Vollbild';
  }
  function worldCamera() { if (!wr || !wr.view) return; const c = wr.view.nextCamera(); if (!wr.tour) { settings.worldCam = c; save(STORE.settings, settings); } renderWorldButtons(); }
  function worldToggleSound() { settings.worldSound = !settings.worldSound; save(STORE.settings, settings); $('setWorldSound').checked = settings.worldSound; if (wr && wr.sound) wr.sound.setOn(settings.worldSound); renderWorldButtons(); }
  function worldEnd() { if (!wr) return; if (wr.tour) { const { id } = wr.r; closeWorld(); openWorldIntro(id); } else { finishWorkout(false); finishRide(); } }
  function worldKey(e) {
    if (e.key === 'Escape') { if (wr.tour) worldEnd(); else worldControls(6000); e.preventDefault(); return; }
    if (e.key === 'f' || e.key === 'F') { toggleFullscreen(); e.preventDefault(); return; }
    if (e.key === 'k' || e.key === 'K') { worldCamera(); worldControls(); e.preventDefault(); return; }
    if (e.key === 't' || e.key === 'T') { worldToggleSound(); worldControls(); e.preventDefault(); return; }
    if (wr.tour || !wo) return;
    if (e.key === ' ') { pauseWorkout(); renderWorldButtons(); worldControls(); e.preventDefault(); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { changeIntensity(e.key === 'ArrowUp' ? 5 : -5); renderWorldButtons(); worldControls(); e.preventDefault(); }
  }

  // =========================================================================
  // Pass-Fahrten
  // =========================================================================
  let cl = null;   // laufende Pass-Fahrt

  function allClimbData() { return [...CLIMB_DATA, ...customClimbs]; }
  function climbById(id) {
    const data = allClimbData().find((c) => c.id === id);
    return data ? climbWithProfile(data, climbReal[id]) : null;
  }

  const GRADE_COLORS = [[3, '#2fbf71'], [6, '#f2c200'], [9, '#ff8a3d'], [12, '#e5484d'], [99, '#9b2d6f']];
  function gradeColor(g) { for (const [lim, c] of GRADE_COLORS) if (g < lim) return c; return '#9b2d6f'; }

  // Geschätzte Fahrzeit bei 75 % der FTP
  function estimateClimbTime(c) {
    const p = settings.ftp * 0.75;
    let t = 0;
    c.profile.grades.forEach((g) => { t += PROFILE_STEP_M / Math.max(1, speedForPower(p, g, settings.mass, settings.crr, settings.cw)); });
    return t;
  }

  function drawProfileChart(canvas, c, pos) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 58;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pts = c.profile.pts;
    const minA = Math.min(...pts.map((q) => q.alt));
    const maxA = Math.max(...pts.map((q) => q.alt));
    const len = c.profile.length;
    const X = (d) => (d / len) * w;
    const Y = (a) => h - 4 - ((a - minA) / Math.max(1, maxA - minA)) * (h - 12);
    for (let i = 0; i < pts.length - 1; i++) {
      ctx.fillStyle = gradeColor(c.profile.grades[i]);
      ctx.beginPath();
      ctx.moveTo(X(pts[i].d), h); ctx.lineTo(X(pts[i].d), Y(pts[i].alt));
      ctx.lineTo(X(pts[i + 1].d) + 0.5, Y(pts[i + 1].alt)); ctx.lineTo(X(pts[i + 1].d) + 0.5, h);
      ctx.fill();
    }
    if (pos !== undefined) {
      ctx.fillStyle = 'rgba(15,28,38,0.55)';
      ctx.fillRect(0, 0, X(pos), h);
      ctx.fillStyle = '#eef3f5';
      ctx.beginPath(); ctx.arc(X(pos), Y(altAt(c.profile, pos)), 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function medalDot(id) {
    const m = MEDALS.find((x) => x.id === id);
    return m ? `<span class="medal-dot" style="background:${m.color}" title="${m.name}">${m.name[0]}</span>` : '';
  }
  function myMedalTimes(c) { return medalTimes(c, settings.ftp, settings.mass, settings.crr, settings.cw); }

  function renderClimbList() {
    const list = $('climbList');
    list.innerHTML = '';
    const items = allClimbData().map((d) => climbById(d.id)).sort((a, b) => difficultyLevel(a) - difficultyLevel(b) || a.gain - b.gain);
    // Nächstes Ziel: leichtester Pass, der noch fehlt
    const next = items.find((c) => !(profile.climbs && profile.climbs[c.id]) && !c.custom);
    const nb = $('climbNext');
    nb.hidden = !next;
    if (next) {
      const gold = myMedalTimes(next)[0];
      nb.innerHTML = `<small>Dein nächstes Ziel</small><b>${escapeHtml(next.name)} ab ${escapeHtml(next.from)}</b>` +
        `<span>${fmt1(next.lengthKm)} km, ${fmtInt(next.gain)} Hm. Gold für dich unter ${formatDuration(gold.seconds)}.</span>`;
      nb.onclick = () => openClimbIntro(next.id);
    }
    for (const c of items) {
      const lvl = difficultyLevel(c);
      const best = profile.climbs && profile.climbs[c.id];
      const f = c.real ? c.stats : c;   // mit GPX: echte Werte anzeigen
      const card = document.createElement('article');
      card.className = 'cl-card';
      card.innerHTML = `
        <div class="cl-card-top"><div><h4></h4><div class="cl-card-from"></div></div><span class="cl-level cl-level-${lvl}">${DIFFICULTY[lvl]}</span></div>
        <div class="cl-facts">
          <div><b>${fmt1(f.lengthKm)}</b><span>km</span></div><div><b>${fmtInt(f.gain)}</b><span>Hm</span></div>
          <div><b>${fmt1(f.avg)}</b><span>Ø %</span></div><div><b>${fmt1(f.max)}</b><span>max. %</span></div>
        </div>
        <p></p>
        <canvas height="58"></canvas>
        <div class="cl-tags">
          <span class="cl-tag${c.real ? ' is-real' : ''}">${c.real ? (c.realSource === 'osm' ? 'Echte Strecke' : 'Echte Strecke (GPX)') : 'Verlauf angenähert'}</span>
          ${c.route && settings.svKey ? '<span class="cl-tag is-sv">Street View</span>' : ''}
          ${c.hairpins ? `<span class="cl-tag">${c.hairpins} Kehren</span>` : ''}
        </div>
        <div class="cl-card-actions">
          <button type="button" class="btn btn-primary btn-small js-ride">Ansehen und fahren</button>
          ${c.custom ? '<button type="button" class="btn btn-quiet btn-small js-del">Löschen</button>' : ''}
          <span class="cl-best">${best ? `${best.medal ? medalDot(best.medal) + ' ' : ''}Bestzeit ${formatDuration(best.best)}` : `ca. ${formatDuration(estimateClimbTime(c))}`}</span>
        </div>`;
      card.querySelector('h4').textContent = c.name;
      card.querySelector('.cl-card-from').textContent = (c.custom ? 'Eigene Strecke' : `ab ${c.from}`) +
        `, ${f.startAlt} → ${f.summitAlt} m` + (c.region ? `, ${c.region}` : '');
      card.querySelector('p').textContent = c.text || '';
      card.addEventListener('click', (e) => { if (!e.target.closest('.js-del')) openClimbIntro(c.id); });
      const del = card.querySelector('.js-del');
      if (del) del.addEventListener('click', () => confirmTap(del, 'Wirklich?', () => {
        customClimbs = customClimbs.filter((x) => x.id !== c.id); delete climbReal[c.id];
        save(STORE.customClimbs, customClimbs); save(STORE.climbReal, climbReal); renderClimbList();
      }));
      list.appendChild(card);
      requestAnimationFrame(() => drawProfileChart(card.querySelector('canvas'), c));
    }
  }

  async function importGpx(file, climbId) {
    const box = $('gpxMsg');
    box.hidden = false;
    try {
      const track = parseGpx(await file.text());
      const { profile: prof, route } = profileFromTrack(track.pts);
      const st = profileStats(prof);
      const real = { grades: prof.grades, startAlt: prof.pts[0].alt, lastStep: prof.length - (prof.grades.length - 1) * PROFILE_STEP_M, route };
      if (climbId) {
        const base = allClimbData().find((c) => c.id === climbId);
        const diff = Math.abs(st.lengthKm - base.lengthKm) / base.lengthKm;
        climbReal[climbId] = real;
        box.className = `notice ${diff > 0.3 ? 'notice-warn' : 'notice-ok'}`;
        box.textContent = `${base.name}: echtes Profil geladen (${fmt1(st.lengthKm)} km, ${fmtInt(st.gain)} Hm, max. ${fmt1(st.max)} %).` +
          (diff > 0.3 ? ` Achtung: Die Strecke ist deutlich ${st.lengthKm > base.lengthKm ? 'länger' : 'kürzer'} als der Pass (${fmt1(base.lengthKm)} km). Stimmen Start und Ziel?` : '');
      } else {
        const name = track.name || file.name.replace(/\.gpx$/i, '');
        const id = 'gpx-' + Date.now().toString(36);
        customClimbs.push({
          id, name, from: 'Start', custom: true, startAlt: st.startAlt, summitAlt: st.summitAlt, lengthKm: st.lengthKm,
          gain: st.gain, avg: st.avg, max: st.max, hairpins: 6, text: 'Aus deiner GPX-Datei.', sections: [[st.lengthKm, st.avg]], landmarks: [],
        });
        climbReal[id] = real;
        save(STORE.customClimbs, customClimbs);
        box.className = 'notice notice-ok';
        box.textContent = `«${name}» hinzugefügt: ${fmt1(st.lengthKm)} km, ${fmtInt(st.gain)} Hm.`;
      }
      save(STORE.climbReal, climbReal);
      renderClimbList();
      if (climbId && !$('climbIntro').hidden) { openClimbIntro(climbId); $('ciLoadMsg').hidden = false; $('ciLoadMsg').className = box.className; $('ciLoadMsg').textContent = box.textContent; }
    } catch (err) {
      box.className = 'notice notice-warn';
      box.textContent = err.message;
      if (!$('climbIntro').hidden) { $('ciLoadMsg').hidden = false; $('ciLoadMsg').className = box.className; $('ciLoadMsg').textContent = err.message; }
    }
  }

  // --- Pass-Startseite ---------------------------------------------------------
  let introId = null;
  let introView = null;
  let introRaf = null;

  function openClimbIntro(id) {
    const c = climbById(id);
    if (!c) return;
    cancelAnimationFrame(introRaf);
    introId = id;
    const lvl = difficultyLevel(c);
    const f = c.real ? c.stats : c;
    $('ciName').textContent = c.name;
    $('ciFrom').textContent = c.custom ? 'Eigene Strecke' : `ab ${c.from}, ${f.startAlt} → ${f.summitAlt} m` + (c.region ? `, ${c.region}` : '');
    $('ciLevel').textContent = DIFFICULTY[lvl];
    $('ciLevel').className = `cl-level cl-level-${lvl}`;
    $('ciFacts').innerHTML = [[fmt1(f.lengthKm), 'km'], [fmtInt(f.gain), 'Hm'], [fmt1(f.avg), 'Ø %'], [fmt1(f.max), 'max. %']]
      .map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    $('ciText').textContent = c.text || '';
    const times = myMedalTimes(c);
    $('ciMedals').innerHTML = times.map((m) => `<div class="ci-medal">${medalDot(m.id)}<b>${formatDuration(m.seconds)}</b><span>${m.name} (${Math.round(settings.ftp * m.factor)} W)</span></div>`).join('');
    const best = profile.climbs && profile.climbs[id];
    $('ciBest').textContent = best ? `Deine Bestzeit: ${formatDuration(best.best)}, ${best.count}× gefahren. Du fährst gegen deine Bestzeit.` : 'Noch nie gefahren. Hol dir den ersten Stempel!';
    const svReady = Boolean(c.route && settings.svKey);
    $('ciData').innerHTML = (c.real
      ? (c.realSource === 'osm' ? 'Echte Strecke: Route © OpenStreetMap-Mitwirkende, Höhen Copernicus-DEM über Open-Meteo.' : 'Echte Strecke aus deiner GPX-Datei.')
      : 'Länge, Höhenmeter und Steigungen sind echt, der Verlauf ist angenähert. Lade die echte Strecke für das exakte Profil.') +
      '<br>' + (svReady ? `Street View bereit, ca. ${Math.ceil(c.profile.length / settings.svSpacing)} Bilder pro Fahrt.`
        : c.route ? 'Für Street View fehlt noch der Google-Schlüssel (Optionen).' : 'Street View braucht die echte Strecke.');
    $('ciRealBtn').textContent = c.real ? 'Strecke neu laden' : 'Echte Strecke laden';
    $('ciRealBtn').hidden = !c.geo;
    $('ciGpxBtn').textContent = c.real && c.realSource !== 'osm' ? 'GPX ersetzen' : 'GPX laden';
    $('ciLoadMsg').hidden = true;
    $('climbIntro').hidden = false;
    requestAnimationFrame(() => {
      drawProfileChart($('ciProfile'), c);
      introView = createRideView($('ciCanvas'), c);
      introView.resize();
      const t0 = performance.now();
      const spin = (now) => {
        if ($('climbIntro').hidden) return;
        // Vorschau: langsam die ersten Kilometer hinauf
        const d = ((now - t0) / 1000) * 9 % Math.max(500, c.profile.length);
        introView.render(d, 32, 80, 1 / 60);
        introRaf = requestAnimationFrame(spin);
      };
      introRaf = requestAnimationFrame(spin);
    });
  }

  function closeClimbIntro() {
    $('climbIntro').hidden = true;
    cancelAnimationFrame(introRaf);
    introView = null;
  }

  async function loadRealFor(id) {
    const data = allClimbData().find((c) => c.id === id);
    const box = $('ciLoadMsg');
    box.hidden = false;
    box.className = 'notice';
    box.textContent = 'Lade Strecke und Höhen … (dauert ein paar Sekunden)';
    $('ciRealBtn').disabled = true;
    try {
      const res = await loadRealRoute(data, (url, o) => fetch(url, o), (m) => log(`Echte Strecke ${data.name}: ${m}`));
      const st = profileStats(res.profile);
      const lenDiff = Math.abs(st.lengthKm - data.lengthKm) / data.lengthKm;
      const gainDiff = Math.abs(st.gain - data.gain) / data.gain;
      climbReal[id] = {
        grades: res.profile.grades, startAlt: res.profile.pts[0].alt,
        lastStep: res.profile.length - (res.profile.grades.length - 1) * PROFILE_STEP_M, route: res.route, source: 'osm',
      };
      save(STORE.climbReal, climbReal);
      const odd = lenDiff > 0.25 || gainDiff > 0.25;
      box.className = `notice ${odd ? 'notice-warn' : 'notice-ok'}`;
      box.textContent = `Echte Strecke geladen: ${fmt1(st.lengthKm)} km, ${fmtInt(st.gain)} Hm, max. ${fmt1(st.max)} %.` +
        (odd ? ` Achtung: weicht deutlich von den Passdaten ab (${fmt1(data.lengthKm)} km, ${fmtInt(data.gain)} Hm). Lade besser eine GPX-Datei.` : '');
      log(`Echte Strecke ${data.name}: ${fmt1(st.lengthKm)} km, ${fmtInt(st.gain)} Hm, ${res.route.length} Streckenpunkte`);
      openClimbIntro(id);
      $('ciLoadMsg').hidden = false;
      $('ciLoadMsg').className = box.className;
      $('ciLoadMsg').textContent = box.textContent;
      renderClimbList();
    } catch (err) {
      box.className = 'notice notice-warn';
      box.textContent = `Laden fehlgeschlagen: ${err.message} Du kannst stattdessen eine GPX-Datei laden.`;
      log(`Echte Strecke ${data.name}: FEHLER ${err.message}`);
    } finally {
      $('ciRealBtn').disabled = false;
    }
  }

  // --- Street View während der Fahrt ---------------------------------------------
  function svAvailable() { return Boolean(cl && cl.climb.route && settings.svKey); }
  function svStart() {
    if (!svAvailable() || cl.sv) return;
    const layer = $('svLayer');
    layer.hidden = false;
    cl.sv = createStreetViewPlayer(layer, cl.climb, settings.svKey, {
      spacing: settings.svSpacing, maxFrames: settings.svMax,
      onCount: (n) => { cl && (cl.svCount = n); if (n === settings.svMax) { toast('Bildlimit für diese Fahrt erreicht. Weiter mit der gezeichneten Ansicht.'); svStop(); } },
      onFail: () => { toast('Street View liefert keine Bilder. Prüfe den Google-Schlüssel. Weiter mit der gezeichneten Ansicht.', 6000); log('Street View: mehrere Bilder in Folge fehlgeschlagen.'); svStop(); },
    });
    log(`Street View an: Abstand ${settings.svSpacing} m, ca. ${cl.sv.estimate} Bilder für die ganze Strecke.`);
    $('clViewBtn').textContent = 'Gezeichnet';
  }
  function svStop() {
    if (!cl || !cl.sv) return;
    cl.sv.stop();
    cl.sv = null;
    $('svLayer').hidden = true;
    $('clViewBtn').textContent = 'Street View';
  }
  function toggleClimbView() {
    if (!cl) return;
    if (cl.sv) { svStop(); settings.climbView = 'drawn'; } else { svStart(); settings.climbView = 'sv'; }
    save(STORE.settings, settings);
  }

  async function testStreetView() {
    const out = $('svTestOut');
    out.hidden = false;
    if (!settings.svKey) { out.textContent = 'Bitte zuerst den Schlüssel eintragen.'; return; }
    out.textContent = 'Lade ein Testbild vom Klausenpass …';
    const q = new URLSearchParams({ size: '640x360', location: '46.8685,8.8555', heading: '250', pitch: '5', fov: '85', radius: '200', source: 'outdoor', return_error_code: 'true', key: settings.svKey });
    const img = new Image();
    img.alt = 'Testbild Street View';
    img.onload = () => { out.textContent = 'Der Schlüssel funktioniert.'; out.appendChild(img); };
    img.onerror = () => { out.textContent = 'Kein Bild erhalten. Ist die «Street View Static API» im Google-Projekt aktiviert und der Schlüssel für diese Seite freigegeben?'; };
    img.src = `${SV_URL}?${q.toString()}`;
  }

  // --- Tempo gegen Medaillen und Bestzeit --------------------------------------------
  function paceText() {
    if (!cl || cl.dist < 200) return '';
    const best = profile.climbs && profile.climbs[cl.climb.id];
    if (best && best.splits && best.splits.length > 1) {
      const ghost = ghostTimeAt(best.splits, cl.dist);
      if (ghost !== null) {
        const diff = cl.t - ghost;
        return diff <= 0 ? `${formatDuration(-diff)} vor deiner Bestzeit` : `${formatDuration(diff)} hinter deiner Bestzeit`;
      }
    }
    for (const m of MEDALS) {
      const pace = paceTimeAt(cl.climb, cl.dist, settings.ftp * m.factor, settings.mass, settings.crr, settings.cw);
      if (cl.t <= pace) return `Auf ${m.name}kurs, ${formatDuration(pace - cl.t)} Vorsprung`;
    }
    const b = paceTimeAt(cl.climb, cl.dist, settings.ftp * MEDALS[2].factor, settings.mass, settings.crr, settings.cw);
    return `${formatDuration(cl.t - b)} hinter Bronze`;
  }
  // Bestzeit-Zwischenzeiten alle 500 m → Zeit des «Geistes» an Distanz d
  function ghostTimeAt(splits, d) {
    const i = Math.floor(d / 500);
    if (i + 1 >= splits.length) return null;
    const f = (d - i * 500) / 500;
    return splits[i] + (splits[i + 1] - splits[i]) * f;
  }

  function startClimb(id) {
    if (!canControl()) { toast('Verbinde zuerst den Trainer oder starte die Demo.'); return; }
    if (wo) { toast('Beende zuerst das Workout.'); return; }
    if (cl) { toast('Es läuft schon eine Pass-Fahrt.'); return; }
    const climb = climbById(id);
    if (!climb) return;
    if (mode) stopResistance(true);
    closeClimbIntro();
    cl = {
      climb, dist: 0, t: 0, v: 0, grade: climb.profile.grades[0], lastTick: performance.now(),
      view: createRideView($('climbCanvas'), climb), raf: null, msgUntil: 0, lastKm: 0, frameT: performance.now(),
      splits: [0], sv: null, svCount: 0, kmStartT: 0,
    };
    if (!ride) { ride = newRide(); log('Fahrt gestartet (Pass).'); }
    log(`Pass-Fahrt gestartet: ${climb.name} ab ${climb.from} (${climb.real ? 'echtes Profil' : 'angenähertes Profil'}).`);
    document.body.classList.add('in-climb');
    showTab('ride');
    renderControls();
    $('clName').textContent = climb.custom ? climb.name : `${climb.name} ab ${climb.from}`;
    $('climbMap').hidden = !climb.route;
    $('clViewBtn').hidden = !(climb.route && settings.svKey);
    $('clPace').hidden = true;
    if (settings.climbView === 'sv') svStart();
    climbMessage(`Los geht's${climb.custom ? '' : ` in ${climb.from}`}! ${fmt1(climb.stats.lengthKm)} km, ${fmtInt(climb.stats.gain)} Hm`, 5000);
    keepAwake();
    (async () => {
      if (await startResistance()) { mode = 'climb'; lastSentGrade = null; sendClimbGrade(); renderControls(); }
    })();
    requestAnimationFrame(() => { cl.view.resize(); drawClimbProfile(); drawClimbMap(); });
    cl.raf = requestAnimationFrame(climbFrame);
  }

  function climbCrr() { return isCobbled(cl.climb, cl.dist) ? COBBLE_CRR : settings.crr; }

  function sendClimbGrade() {
    if (!cl || mode !== 'climb') return;
    sendSim({ grade: Math.round(cl.grade * 10) / 10, baseCrr: climbCrr() });
  }

  function climbMessage(text, ms = 4000) {
    if (!cl) return;
    const el = $('clMsg');
    el.textContent = text; el.hidden = false;
    cl.msgUntil = performance.now() + ms;
  }

  function climbTick(dt, now) {
    const prof = cl.climb.profile;
    // Steigung geglättet über ±15 m, damit der Trainer keine harten Sprünge macht
    cl.grade = gradeAhead(prof, Math.max(0, cl.dist - 15), 30);
    const crr = climbCrr();
    const target = live.power > 0 ? speedForPower(live.power, cl.grade, settings.mass, crr, settings.cw) : 0;
    // Trägheit: Tempo folgt der Leistung weich, ohne Treten rollt man bergauf schnell aus
    cl.v += (target - cl.v) * Math.min(1, dt * (target > cl.v ? 0.8 : 1.5));
    if (cl.v < 0.05) cl.v = 0;
    const before = cl.dist;
    cl.dist = Math.min(prof.length, cl.dist + cl.v * dt);
    if (ride) ride.km += (cl.dist - before) / 1000;
    if (cl.v > 0.2) cl.t += dt;
    while (cl.splits.length * 500 <= cl.dist && cl.splits.length * 500 > before - 0.001) {
      // Zeit linear auf die 500-m-Marke interpolieren
      const mark = cl.splits.length * 500;
      const f = cl.dist > before ? (mark - before) / (cl.dist - before) : 1;
      cl.splits.push(cl.t - dt * (1 - f));
    }
    cl.lastTick = now;
    sendClimbGrade();
    // Meldungen: Kilometer, Wegmarken, Steigungswechsel
    const km = Math.floor(cl.dist / 1000);
    if (km > cl.lastKm) {
      cl.lastKm = km;
      const togo = (prof.length - cl.dist) / 1000;
      const kmTime = cl.t - cl.kmStartT;
      cl.kmStartT = cl.t;
      if (togo > 0.3) climbMessage(`Kilometer ${km} in ${formatDuration(kmTime)}. Nächster km Ø ${fmt1(gradeAhead(prof, cl.dist, 1000))} %, noch ${fmtInt(altAt(prof, prof.length) - altAt(prof, cl.dist))} Hm`);
      buzz(40);
    }
    for (const lm of cl.climb.landmarks || []) {
      if (!lm.shown && lm.km > 0 && cl.dist >= lm.km * 1000) { lm.shown = true; climbMessage(lm.name, 3500); }
    }
    if (now > cl.msgUntil) $('clMsg').hidden = true;
    renderClimbHud();
    if (cl.dist >= prof.length) finishClimb(true);
  }

  function renderClimbHud() {
    if (!cl) return;
    const prof = cl.climb.profile;
    $('clGrade').textContent = fmt1(cl.grade);
    $('clGrade').parentElement.style.color = gradeColor(cl.grade);
    $('clKm').textContent = fmt1(Math.max(0, prof.length - cl.dist) / 1000);
    $('clHm').textContent = fmtInt(Math.max(0, altAt(prof, prof.length) - altAt(prof, cl.dist)));
    $('clTime').textContent = formatDuration(cl.t);
    $('clAlt').textContent = fmtInt(altAt(prof, cl.dist));
    $('clSpeed').textContent = fmt1(cl.v * 3.6);
    $('clNext').textContent = fmt1(gradeAhead(prof, cl.dist, 500));
    const pt = paceText();
    $('clPace').hidden = !pt;
    $('clPace').textContent = pt;
    drawClimbProfile();
    drawClimbMap();
  }

  function drawClimbProfile() {
    if (!cl) return;
    drawProfileChart($('climbProfile'), cl.climb, cl.dist);
    const best = profile.climbs && profile.climbs[cl.climb.id];
    if (best && best.splits && best.splits.length > 1) {
      // Position der Bestzeit zur aktuellen Fahrzeit
      let gd = null;
      for (let i = 1; i < best.splits.length; i++) {
        if (best.splits[i] >= cl.t) { const a = best.splits[i - 1]; const b = best.splits[i]; gd = (i - 1) * 500 + ((cl.t - a) / Math.max(0.1, b - a)) * 500; break; }
      }
      if (gd === null) gd = cl.climb.profile.length;
      const cv = $('climbProfile');
      const ctx = cv.getContext('2d');
      const w = cv.clientWidth;
      const x = (Math.min(gd, cl.climb.profile.length) / cl.climb.profile.length) * w;
      ctx.strokeStyle = '#3fc1c9'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, cv.clientHeight - 2); ctx.stroke();
    }
  }

  function drawClimbMap() {
    if (!cl || !cl.climb.route) return;
    const canvas = $('climbMap');
    const route = cl.climb.route;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 140;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const lat0 = route[0][0] * Math.PI / 180;
    const xs = route.map((p) => p[1] * Math.cos(lat0));
    const ys = route.map((p) => p[0]);
    const minX = Math.min(...xs); const maxX = Math.max(...xs);
    const minY = Math.min(...ys); const maxY = Math.max(...ys);
    const k = Math.min((w - 20) / Math.max(1e-6, maxX - minX), (h - 20) / Math.max(1e-6, maxY - minY));
    const px = (i) => 10 + (xs[i] - minX) * k + ((w - 20) - (maxX - minX) * k) / 2;
    const py = (i) => h - 10 - (ys[i] - minY) * k - ((h - 20) - (maxY - minY) * k) / 2;
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(238,243,245,0.35)';
    ctx.beginPath(); route.forEach((_, i) => (i ? ctx.lineTo(px(i), py(i)) : ctx.moveTo(px(i), py(i)))); ctx.stroke();
    const frac = cl.dist / cl.climb.profile.length;
    const upto = Math.max(1, Math.round(frac * (route.length - 1)));
    ctx.strokeStyle = '#f2c200';
    ctx.beginPath(); for (let i = 0; i <= upto; i++) (i ? ctx.lineTo(px(i), py(i)) : ctx.moveTo(px(i), py(i))); ctx.stroke();
    ctx.fillStyle = '#eef3f5'; ctx.beginPath(); ctx.arc(px(upto), py(upto), 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e5484d'; const last = route.length - 1; ctx.fillRect(px(last) - 4, py(last) - 4, 8, 8);
  }

  function climbFrame(now) {
    if (!cl) return;
    const ahead = Math.min(1.2, (now - cl.lastTick) / 1000);
    const d = Math.min(cl.climb.profile.length, cl.dist + cl.v * ahead);
    const dt = Math.min(0.1, (now - cl.frameT) / 1000);
    cl.frameT = now;
    if (!$('panel-climb').hidden && document.visibilityState === 'visible') {
      if (cl.sv) cl.sv.update(d, cl.grade); else cl.view.render(d, cl.v * 3.6, live.cadence, dt);
    }
    cl.raf = requestAnimationFrame(climbFrame);
  }

  async function toggleClimbResistance() {
    if (!cl) return;
    if (mode === 'climb') await stopResistance();
    else if (await startResistance()) { mode = 'climb'; lastSentGrade = null; sendClimbGrade(); }
    renderControls();
  }

  function finishClimb(completed) {
    if (!cl) return;
    const c = cl.climb;
    let medal = null;
    if (completed) { const m = medalFor(cl.t, myMedalTimes(c)); medal = m ? m.id : null; }
    const result = {
      id: c.id, name: c.name, from: c.from, completed, seconds: cl.t, distance: cl.dist, length: c.profile.length,
      medal, splits: completed ? cl.splits.map((t) => Math.round(t * 10) / 10) : null, svFrames: cl.svCount,
    };
    if (cl.svCount) log(`Street View: ${cl.svCount} Bilder in dieser Fahrt.`);
    svStop();
    if (ride) ride.climb = result;
    log(`Pass-Fahrt ${completed ? 'geschafft' : 'beendet'}: ${c.name}, ${formatDuration(cl.t)}, ${fmt1(cl.dist / 1000)} km.`);
    cancelAnimationFrame(cl.raf);
    for (const lm of c.landmarks || []) delete lm.shown;
    cl = null;
    document.body.classList.remove('in-climb');
    $('clMsg').hidden = true;
    if (mode === 'climb') stopResistance(true); else mode = mode === 'climb' ? null : mode;
    renderControls();
    if (completed) { buzz([100, 60, 100, 60, 300]); finishRide(); }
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
    if (!wasUser && cl) toast('Verbindung zum Trainer verloren. Verbinde neu, dann geht die Pass-Fahrt weiter.', 6000);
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
      if (cl) {
        if (await startResistance()) { mode = 'climb'; lastSentGrade = null; renderControls(); toast('Wieder verbunden. Weiter geht es bergauf.'); }
      }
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
    if (cl) startResistance().then((ok) => { if (ok && cl) { mode = 'climb'; lastSentGrade = null; renderControls(); } });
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
    ui.rideBar.classList.toggle('is-other-tab', name !== 'ride');
    if (name === 'workouts') renderWorkoutList();
    if (name === 'climbs') renderClimbList();
    if (name === 'world') renderWorldList();
    if (name === 'ride' && cl) requestAnimationFrame(() => { cl.view.resize(); drawClimbProfile(); });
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
    $('passportGrid').innerHTML = WORLD_RIDES.map((r) => {
      const rec = (profile.world || {})[r.id];
      if (!rec) return `<div class="stamp"><div><b>${escapeHtml(r.stamp || r.country)}</b><span>noch offen</span></div></div>`;
      return `<div class="stamp is-done" style="--stamp:${['', '#3fc1c9', '#f2c200', '#ff7a59'][r.level]}"><div><b>${escapeHtml(r.stamp || r.country)}</b><span>${new Date(rec.first).toLocaleDateString('de-CH')}</span><span>${rec.stars ? '★'.repeat(rec.stars) : `${rec.count}× gefahren`}</span></div></div>`;
    }).join('');
    $('stampGrid').innerHTML = allClimbData().map((c) => stampHtml(c, (profile.climbs || {})[c.id])).join('');

    const info = levelInfo(profile.totalHm);
    $('passList').innerHTML = PASSES.map((p, i) => {
      const state = i < info.level - 1 ? 'done' : i === info.level - 1 ? 'current' : '';
      const mark = state === 'done' ? '✓' : state === 'current' ? '▲' : String(i + 1);
      return `<li class="${state}"><span class="pass-mark">${mark}</span><span>${p.name}</span><span class="pass-alt">${fmtInt(p.alt)} m</span></li>`;
    }).join('');

    const hist = profile.history || [];
    $('historyList').innerHTML = hist.length ? hist.slice(0, 15).map((h) => {
      const d = new Date(h.date);
      return `<li${h.id ? ` class="has-detail" data-ride="${escapeHtml(h.id)}" tabindex="0" role="button"` : ''}><div class="h-top"><span>${h.workout ? escapeHtml(h.workout) : 'Freie Fahrt'} ${h.stars ? '★'.repeat(h.stars) : ''}</span><span class="h-hm">+${fmtInt(h.hm)} Hm</span></div>` +
        `<div class="h-meta">${d.toLocaleDateString('de-CH')} ${d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}, ` +
        `${formatDuration(h.seconds)}, ${fmt1(h.km || 0)} km, Ø ${fmtInt(h.avgPower || 0)} W` +
        `${h.id ? '<span class="h-more">Auswertung</span>' : ''}</div></li>`;
    }).join('') : '<li>Noch keine Fahrten. Deine erste Fahrt bringt dir das erste Abzeichen.</li>';
  }

  function stampHtml(c, rec) {
    const name = escapeHtml(c.name.replace(/\s*\(.*\)/, ''));
    if (!rec) return `<div class="stamp"><div><b>${name}</b><span>noch offen</span></div></div>`;
    const m = MEDALS.find((x) => x.id === rec.medal);
    const color = m ? m.color : '#3fc1c9';
    const date = new Date(rec.first || rec.last).toLocaleDateString('de-CH');
    return `<div class="stamp is-done" style="--stamp:${color}"><div><b>${name}</b><span>${date}</span><span>${formatDuration(rec.best)}${m ? `, ${m.name}` : ''}</span></div></div>`;
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // =========================================================================
  // Auswertung einer Fahrt: Kurven, Bestwerte, Zonen, FIT-Export
  // =========================================================================
  let detailRecord = null;
  let detailAnalysis = null;

  async function openRideDetailById(id) {
    try {
      const rec = (lastRecord && lastRecord.id === id) ? lastRecord : await rideDbGet(id);
      if (!rec) { toast('Zu dieser Fahrt gibt es keine Aufzeichnung mehr.'); return; }
      openRideDetail(rec);
    } catch (err) { toast('Die Aufzeichnung konnte nicht geladen werden.'); log(`Fahrt laden: ${err && err.message}`); }
  }

  function openRideDetail(rec) {
    detailRecord = rec;
    const ftp = rec.ftp || settings.ftp;
    const a = analyzeTrack(rec.track, ftp, ZONES);
    detailAnalysis = a;
    const c = rec.counters || {};
    const d = new Date(rec.start);
    $('rdTitle').textContent = rec.name || 'Fahrt';
    $('rdDate').textContent = `${d.toLocaleDateString('de-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ` +
      `${d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })} Uhr` + (rec.recovered ? ' (nach Abbruch gerettet)' : '');
    const seconds = c.seconds || a.seconds;
    const km = c.km !== undefined ? c.km : a.distance / 1000;
    const stats = [
      [formatDuration(seconds), 'Fahrzeit'], [fmt1(km), 'km'], [fmtInt(a.avgPower), 'Ø Watt'], [fmtInt(a.np), 'NP (Watt)'],
      [fmtInt(a.maxPower), 'max. Watt'], [fmtInt(a.avgCadence), 'Ø Kadenz'], [fmt1(seconds ? km / seconds * 3600 : 0), 'Ø km/h'],
      [fmtInt(c.kJ !== undefined ? c.kJ : a.kJ), 'kJ'], [fmtInt(a.tss), 'TSS'], [(Math.round(a.intensity * 100) / 100).toFixed(2), 'IF'],
      [`+${fmtInt(rec.hm !== undefined ? rec.hm : hmFromWork(a.kJ, rec.mass || settings.mass))}`, 'Höhenmeter'],
    ];
    if (a.ascent > 0) stats.push([fmtInt(a.ascent), 'Hm Strasse']);
    $('rdStats').innerHTML = stats.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('');
    $('rdBest').innerHTML = a.best.map((b) => `<div class="rd-best-item"><span>${b.label}</span><b>${b.watts === null ? '–' : `${fmtInt(b.watts)} W`}</b>` +
      `<small>${b.watts === null ? 'Fahrt zu kurz' : `${Math.round((b.watts / ftp) * 100)} % FTP`}</small></div>`).join('');
    const maxZ = Math.max(1, ...a.zones.map((z) => z.seconds));
    $('rdZones').innerHTML = a.zones.map((z) => `<div class="rd-zone"><span class="rd-zone-name">${z.short} ${z.name}</span>` +
      `<span class="rd-zone-bar"><i style="width:${(z.seconds / maxZ) * 100}%;background:${z.color}"></i></span>` +
      `<span class="rd-zone-time">${formatDuration(z.seconds)}</span></div>`).join('');
    $('rdNote').textContent = `Ausgewertet mit FTP ${ftp} W` + (a.pauses ? `, ${a.pauses} ${a.pauses === 1 ? 'Pause' : 'Pausen'} nicht mitgezählt.` : '.') +
      ' Fahr mit der Maus oder dem Finger über die Kurven für die Werte zu jedem Zeitpunkt.';
    $('rdDeleteBtn').hidden = !rec.id || rec.id === 'draft';
    $('rdFitBtn').disabled = trackLength(rec.track) < 2;
    $('rideDetail').hidden = false;
    requestAnimationFrame(drawDetailChart);
  }

  function closeRideDetail() {
    $('rideDetail').hidden = true;
    $('rdCursor').hidden = true;
  }

  // Ein Canvas mit bis zu vier Bändern: Watt (Zonenfarben), Kadenz, Tempo, Höhe
  function detailBands(rec) {
    const tr = rec.track;
    const bands = [
      { key: 'p', name: 'Watt', unit: 'W', h: 1.5, color: null, get: (i) => tr.p[i] },
      { key: 'c', name: 'Kadenz', unit: 'U/min', h: 0.8, color: '#3fc1c9', get: (i) => tr.c[i] },
      { key: 's', name: 'Tempo', unit: 'km/h', h: 0.8, color: '#eef3f5', get: (i) => tr.s[i] / 10, dec: 1 },
    ];
    if (trackHasAlt(tr)) bands.push({ key: 'a', name: 'Höhe', unit: 'm', h: 0.9, color: '#ff7a59', get: (i) => (tr.a[i] === null ? null : tr.a[i] / 10), area: true });
    return bands;
  }

  function drawDetailChart(cursorX) {
    const rec = detailRecord;
    const canvas = $('rdChart');
    if (!rec || !canvas.clientWidth) return;
    const tr = rec.track;
    const n = trackLength(tr);
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth;
    const bands = detailBands(rec);
    const unitH = W > 700 ? 92 : 70;
    const gap = 18;
    const H = Math.round(bands.reduce((a, b) => a + b.h * unitH + gap, 0) + 16);
    canvas.style.height = `${H}px`;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (n < 2) {
      ctx.fillStyle = '#93a6b2'; ctx.font = '14px Barlow, sans-serif';
      ctx.fillText('Diese Fahrt hat keine Messpunkte.', 8, 24); return;
    }
    const left = 46; const right = 8;
    const plotW = W - left - right;
    // x = Fahrzeit ohne Pausen (Index), damit Pausen keine Löcher machen
    const X = (i) => left + (i / (n - 1)) * plotW;
    const ftp = rec.ftp || settings.ftp;
    let y0 = 4;
    canvas._bands = [];
    for (const b of bands) {
      const bh = b.h * unitH;
      const vals = []; for (let i = 0; i < n; i++) vals.push(b.get(i));
      const present = vals.filter((v) => v !== null);
      let lo = 0; let hi = Math.max(1, ...present);
      if (b.key === 'p') hi = Math.max(hi, ftp * 1.2);
      if (b.key === 'c') hi = Math.max(hi, 110);
      if (b.key === 'a') { lo = Math.min(...present); hi = Math.max(lo + 20, Math.max(...present)); const pad = (hi - lo) * 0.1; lo -= pad; hi += pad; }
      const Y = (v) => y0 + 14 + bh - ((v - lo) / (hi - lo)) * bh;
      // Beschriftung
      ctx.fillStyle = '#93a6b2'; ctx.font = '12px Barlow, sans-serif';
      ctx.fillText(`${b.name} (${b.unit})`, left, y0 + 10);
      ctx.textAlign = 'right';
      ctx.fillText(fmtInt(hi), left - 6, y0 + 20);
      ctx.fillText(fmtInt(lo), left - 6, y0 + 14 + bh);
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(147,166,178,0.18)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(left, y0 + 14 + bh + 0.5); ctx.lineTo(W - right, y0 + 14 + bh + 0.5); ctx.stroke();
      const cols = Math.max(2, Math.floor(plotW));
      const ds = downsample(vals, cols);
      const dx = plotW / ds.length;
      if (b.key === 'p') {
        for (let k = 0; k < ds.length; k++) {
          if (ds[k] === null) continue;
          ctx.fillStyle = zoneFor(ds[k] / ftp).color;
          const y = Y(ds[k]);
          ctx.fillRect(left + k * dx, y, dx + 0.6, y0 + 14 + bh - y);
        }
        ctx.strokeStyle = 'rgba(238,243,245,0.5)'; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(left, Y(ftp)); ctx.lineTo(W - right, Y(ftp)); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(238,243,245,0.7)'; ctx.fillText('FTP', W - right - 24, Y(ftp) - 3);
      } else {
        // Zusammenhängende Stücke (Höhe gibt es nur am Pass oder im Steigungsmodus)
        const runs = [];
        let run = null;
        for (let k = 0; k < ds.length; k++) {
          if (ds[k] === null) { run = null; continue; }
          if (!run) { run = []; runs.push(run); }
          run.push([left + (k + 0.5) * dx, Y(ds[k])]);
        }
        const base = y0 + 14 + bh;
        for (const r of runs) {
          if (b.area && r.length > 1) {
            ctx.beginPath(); ctx.moveTo(r[0][0], base);
            for (const [x, y] of r) ctx.lineTo(x, y);
            ctx.lineTo(r[r.length - 1][0], base); ctx.closePath();
            ctx.fillStyle = 'rgba(255,122,89,0.2)'; ctx.fill();
          }
          ctx.strokeStyle = b.color; ctx.lineWidth = 1.6; ctx.beginPath();
          r.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        }
      }
      canvas._bands.push({ ...b, top: y0 + 14, bottom: y0 + 14 + bh, Y });
      y0 += bh + gap;
    }
    // Zeitachse
    ctx.fillStyle = '#93a6b2'; ctx.font = '12px Barlow, sans-serif';
    const total = n;
    const stepS = total > 5400 ? 1800 : total > 1800 ? 600 : total > 600 ? 300 : 60;
    for (let t = stepS; t < total; t += stepS) {
      const x = X(t);
      if (x > W - right - 24) break;
      ctx.fillRect(x, y0 - gap + 2, 1, 4);
      ctx.textAlign = 'center'; ctx.fillText(formatDuration(t), x, y0 - gap + 16);
    }
    ctx.textAlign = 'left';
    canvas._geom = { left, plotW, n };
    if (cursorX !== undefined) drawDetailCursor(cursorX);
  }

  function drawDetailCursor(px) {
    const canvas = $('rdChart');
    const g = canvas._geom;
    const cur = $('rdCursor');
    if (!g || !detailRecord) return;
    const f = (px - g.left) / g.plotW;
    if (f < 0 || f > 1) { cur.hidden = true; return; }
    const i = Math.round(f * (g.n - 1));
    const tr = detailRecord.track;
    const parts = [`<b>${formatDuration(i)}</b>`];
    for (const b of canvas._bands) {
      const v = b.get(i);
      if (v === null || v === undefined) continue;
      parts.push(`${b.name} <b>${b.dec ? v.toFixed(b.dec) : fmtInt(v)}</b> ${b.unit}`);
    }
    parts.push(`<span>${fmt1(tr.d[i] / 1000)} km</span>`);
    cur.innerHTML = `<div class="rd-tip">${parts.join('<br>')}</div>`;
    cur.hidden = false;
    cur.style.left = `${px}px`;
    cur.classList.toggle('is-left', px > canvas.clientWidth * 0.6);
  }

  (function bindDetailCursor() {
    const canvas = $('rdChart');
    const move = (clientX) => { const r = canvas.getBoundingClientRect(); drawDetailCursor(clientX - r.left); };
    canvas.addEventListener('pointermove', (e) => move(e.clientX));
    canvas.addEventListener('pointerdown', (e) => move(e.clientX));
    canvas.addEventListener('pointerleave', () => { $('rdCursor').hidden = true; });
  }());

  function downloadFit(rec) {
    try {
      const bytes = buildFitFile({ start: rec.start, track: rec.track, ftp: rec.ftp || settings.ftp, name: rec.name });
      const blob = new Blob([bytes], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fitFileName(rec);
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      log(`FIT-Datei erstellt: ${a.download} (${bytes.length} Byte).`);
      toast('FIT-Datei ist im Download-Ordner. Jetzt bei Strava oder Garmin hochladen.');
    } catch (err) {
      toast(`FIT-Datei nicht möglich: ${err.message}`);
      log(`FIT-Export: ${err.message}`);
    }
  }

  async function deleteDetailRide() {
    const rec = detailRecord;
    if (!rec) return;
    try { await rideDbDelete(rec.id); } catch (err) { /* egal */ }
    // Eintrag in «Letzte Fahrten» behalten, aber ohne Verweis auf die Aufzeichnung
    profile.history = (profile.history || []).map((h) => (h.id === rec.id ? { ...h, id: null } : h));
    save(STORE.profile, profile);
    if (lastRecord && lastRecord.id === rec.id) lastRecord = null;
    closeRideDetail();
    renderProgress();
    toast('Aufzeichnung gelöscht.');
  }

  // Beim Start: Fahrt retten, die durch Schliessen der Seite nicht beendet wurde
  async function recoverDraft() {
    let draft = null;
    try { draft = await rideDbGet('draft'); } catch (err) { return; }
    if (!draft || ride) return;
    const c = draft.counters || {};
    if ((c.seconds || 0) < 60 || (profile.history || []).some((h) => h.id === draft.rideId)) {
      rideDbDelete('draft').catch(() => {});
      return;
    }
    const end = new Date(draft.start + ((draft.track.t[draft.track.t.length - 1] || 0) + 1) * 1000);
    const res = evaluateRide(profile, { ...c, id: draft.rideId, workout: null, climb: null },
      { mass: draft.mass || settings.mass, weekGoalMin: settings.weekGoal, now: end });
    profile = res.profile;
    save(STORE.profile, profile);
    const rec = { ...draft, id: draft.rideId, recovered: true, hm: Math.round(res.hm), counters: { ...c, workout: null, climb: null } };
    delete rec.rideId;
    await rideDbPut(rec).catch(() => {});
    await rideDbDelete('draft').catch(() => {});
    log(`Abgebrochene Fahrt gerettet: ${formatDuration(c.seconds)}, ${fmt1(c.km)} km.`);
    toast(`Deine Fahrt vom ${new Date(draft.start).toLocaleDateString('de-CH')} wurde nicht beendet. Sie ist jetzt gespeichert (${formatDuration(c.seconds)}).`, 6000);
    renderProgress(); renderClimb();
  }

  // =========================================================================
  // Einstellungen
  // =========================================================================
  const FIELDS = [
    ['setFtp', 'ftp', 50, 500], ['setMass', 'mass', 30, 200], ['setTrainerMass', 'trainerMass', 30, 200],
    ['setDifficulty', 'difficulty', 0, 100], ['setWeekGoal', 'weekGoal', 15, 1200],
    ['setCrr', 'crr', 0.001, 0.0255], ['setCw', 'cw', 0.1, 1.5], ['setSvMax', 'svMax', 100, 3000],
  ];

  function fillSettings() {
    for (const [id, key] of FIELDS) $(id).value = settings[key];
    $('setAutoPause').checked = settings.autoPause;
    $('setSvKey').value = settings.svKey || '';
    $('setSvSpacing').value = String(settings.svSpacing);
    $('setWakeLock').checked = settings.wakeLock;
    $('setWorldQuality').value = settings.worldQuality;
    $('setWorldSound').checked = settings.worldSound;
  }

  function renderZones() {
    $('zoneTable').innerHTML = ZONES.map((z) => {
      const w = zoneWatts(z, settings.ftp);
      return `<tr><td><span class="zone-dot" style="background:${z.color}"></span>${z.short} ${z.name}</td>` +
        `<td>${w.hi === null ? `ab ${w.lo}` : `${w.lo}–${w.hi}`} W</td></tr>`;
    }).join('');
  }

  function renderAllForSettings() {
    renderZones(); renderControls(); renderClimb(); renderWorkoutList(); renderCalib(); drawZoneBar(); renderLive(); drawTrend();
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
    $('setSvKey').addEventListener('change', (e) => { settings.svKey = e.target.value.trim(); save(STORE.settings, settings); $('svTestOut').hidden = true; });
    $('setSvSpacing').addEventListener('change', (e) => { settings.svSpacing = Number(e.target.value) || 25; save(STORE.settings, settings); });
    $('setWorldQuality').addEventListener('change', (e) => { settings.worldQuality = e.target.value; save(STORE.settings, settings); });
    $('setWorldSound').addEventListener('change', (e) => { settings.worldSound = e.target.checked; save(STORE.settings, settings); });
    $('setWakeLock').addEventListener('change', (e) => {
      settings.wakeLock = e.target.checked; save(STORE.settings, settings);
      if (settings.wakeLock) keepAwake(); else releaseAwake();
    });
    $('resetProgressBtn').addEventListener('click', (e) => confirmTap(e.target, 'Wirklich alles zurücksetzen?', () => {
      profile = newProfile(); save(STORE.profile, profile);
      for (const k of Object.keys(bestStars)) delete bestStars[k];
      save(STORE.best, bestStars);
      postcards = []; save(STORE.postcards, postcards);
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
  drawZoneBar();
  renderLive();
  renderRide();
  recoverDraft();
  window.addEventListener('pagehide', () => saveDraft(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraft(true); });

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
  for (const b of [ui.rideEndBtn, $('rideEndBtn2')]) {
    b.addEventListener('click', (e) => confirmTap(e.currentTarget, 'Wirklich beenden?', () => { if (mode) stopResistance(true); finishRide(); }));
  }
  $('sumDetailBtn').addEventListener('click', () => { if (lastRecord) { $('summary').hidden = true; openRideDetail(lastRecord); } });
  $('sumFitBtn').addEventListener('click', () => { if (lastRecord) downloadFit(lastRecord); });
  $('historyList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-ride]');
    if (li) openRideDetailById(li.dataset.ride);
  });
  $('historyList').addEventListener('keydown', (e) => {
    const li = e.target.closest('li[data-ride]');
    if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openRideDetailById(li.dataset.ride); }
  });
  $('rdClose').addEventListener('click', closeRideDetail);
  $('rideDetail').addEventListener('click', (e) => { if (e.target.id === 'rideDetail') closeRideDetail(); });
  $('rdFitBtn').addEventListener('click', () => { if (detailRecord) downloadFit(detailRecord); });
  $('rdDeleteBtn').addEventListener('click', (e) => confirmTap(e.currentTarget, 'Wirklich löschen?', deleteDetailRide));
  window.addEventListener('resize', () => { if (detailRecord && !$('rideDetail').hidden) drawDetailChart(); drawTrend(); });
  $('sumCloseBtn').addEventListener('click', () => { $('summary').hidden = true; });
  $('zwoInput').addEventListener('change', (e) => { if (e.target.files.length) importZwo(Array.from(e.target.files)); e.target.value = ''; });
  $('startRampLink').addEventListener('click', (e) => { e.preventDefault(); showTab('workouts'); startWorkout('ftp-rampentest'); });
  $('calibBtn').addEventListener('click', startCalibration);
  $('clEndBtn').addEventListener('click', (e) => confirmTap(e.target, 'Wirklich beenden?', () => { finishClimb(false); finishRide(); }));
  $('clPauseBtn').addEventListener('click', toggleClimbResistance);
  $('clViewBtn').addEventListener('click', toggleClimbView);
  $('worldPromo').addEventListener('click', () => openWorldIntro($('worldPromo').dataset.id));
  $$('input[name="wiTr"]').forEach((b) => b.addEventListener('change', () => { settings.worldTrainer = b.value; save(STORE.settings, settings); worldItemHint(worldRideById(worldIntroId)); }));
  $('wiClose').addEventListener('click', closeWorldIntro);
  $('worldIntro').addEventListener('click', (e) => { if (e.target.id === 'worldIntro') closeWorldIntro(); });
  $('wiRideBtn').addEventListener('click', () => openWorld(worldIntroId, { intensity: Number(document.querySelector('input[name="wiInt"]:checked').value) }));
  $('wiTourBtn').addEventListener('click', () => openWorld(worldIntroId, { tour: true }));
  $('wvPauseBtn').addEventListener('click', () => { pauseWorkout(); renderWorldButtons(); worldControls(); });
  $('wvSkipBtn').addEventListener('click', () => { skipSegment(); worldControls(); });
  $$('[data-wint]').forEach((b) => b.addEventListener('click', () => { changeIntensity(Number(b.dataset.wint)); renderWorldButtons(); worldControls(); }));
  $('wvCamBtn').addEventListener('click', () => { worldCamera(); worldControls(); });
  $('wvSoundBtn').addEventListener('click', () => { worldToggleSound(); worldControls(); });
  $('wvFullBtn').addEventListener('click', () => { toggleFullscreen(); worldControls(); });
  $('wvEndBtn').addEventListener('click', (e) => { if (wr && wr.tour) worldEnd(); else { worldControls(5000); confirmTap(e.currentTarget, 'Wirklich beenden?', worldEnd); } });
  $('world').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') worldControls(); });
  $('world').addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('.wv-ctl')) { worldControls(); return; }
    if ($('world').classList.contains('has-ctl')) $('world').classList.remove('has-ctl'); else worldControls(5000);
  });
  $('ciClose').addEventListener('click', closeClimbIntro);
  $('climbIntro').addEventListener('click', (e) => { if (e.target.id === 'climbIntro') closeClimbIntro(); });
  $('ciRideBtn').addEventListener('click', () => { if (introId) startClimb(introId); });
  $('ciRealBtn').addEventListener('click', () => { if (introId) loadRealFor(introId); });
  $('ciGpxBtn').addEventListener('click', () => { if (!introId) return; const inp = $('gpxClimbInput'); inp.dataset.climb = introId; inp.click(); });
  $('svTestBtn').addEventListener('click', testStreetView);
  $('gpxNewInput').addEventListener('change', (e) => { if (e.target.files[0]) importGpx(e.target.files[0], null); e.target.value = ''; });
  $('gpxClimbInput').addEventListener('change', (e) => { if (e.target.files[0]) importGpx(e.target.files[0], e.target.dataset.climb); e.target.value = ''; });
  ui.clearLogBtn.addEventListener('click', clearLog);
  ui.copyLogBtn.addEventListener('click', copyLog);
  ui.shareLogBtn.addEventListener('click', shareLog);
  document.querySelector('.debug').addEventListener('toggle', renderLog);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (ride || mode)) keepAwake(); });
  window.addEventListener('resize', () => { if (wr && wr.view) wr.view.resize(); if (wo) renderWorkout(); if (cl) { cl.view.resize(); drawClimbProfile(); drawClimbMap(); } });
  window.addEventListener('beforeunload', () => {
    if (device && device.gatt.connected) { userDisconnect = true; device.gatt.disconnect(); }
  });
  setInterval(tick, 1000);

  // =========================================================================
  // Laptop: Tastatur, Vollbild, als App installieren
  // =========================================================================
  function activeTab() { const t = $$('.tab').find((x) => !x.hidden); return t ? t.dataset.tab : 'ride'; }
  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch (err) { toast('Vollbild ist hier nicht möglich.'); }
  }
  document.addEventListener('fullscreenchange', () => {
    $('fullBtn').textContent = document.fullscreenElement ? 'Vollbild aus' : 'Vollbild';
    if (cl) setTimeout(() => { cl.view.resize(); drawClimbProfile(); }, 150);
    if (wo) setTimeout(renderWorkout, 150);
    if (wr) setTimeout(() => { if (wr && wr.view) wr.view.resize(); renderWorldButtons(); }, 150);
  });
  $('fullBtn').addEventListener('click', toggleFullscreen);

  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Leertaste gilt immer als Pause/Start, auch wenn gerade ein Knopf den Fokus hat (Enter klickt weiterhin)
    const big = e.shiftKey;
    if (wr) { worldKey(e); return; }
    if (e.key === 'Escape') {
      if (!$('worldIntro').hidden) { closeWorldIntro(); e.preventDefault(); }
      else if (!$('climbIntro').hidden) { closeClimbIntro(); e.preventDefault(); }
      else if (!$('rideDetail').hidden) { closeRideDetail(); e.preventDefault(); }
      else if (!$('summary').hidden) { $('summary').hidden = true; e.preventDefault(); }
      return;
    }
    if (!$('worldIntro').hidden || !$('climbIntro').hidden || !$('summary').hidden || !$('rideDetail').hidden) return;
    const tabs = ['ride', 'world', 'climbs', 'workouts', 'progress', 'settings'];
    if (/^[1-6]$/.test(e.key)) { showTab(tabs[Number(e.key) - 1]); e.preventDefault(); return; }
    if (e.key === 'f' || e.key === 'F') { toggleFullscreen(); e.preventDefault(); return; }
    if (activeTab() !== 'ride') return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const dir = e.key === 'ArrowUp' ? 1 : -1;
      if (wo) changeIntensity(dir * 5);
      else if (cl) return;
      else if (uiMode === 'erg') changeTarget(dir * (big ? 50 : 10));
      else changeGrade(dir * (big ? 1 : 0.5));
      e.preventDefault();
    } else if (e.key === ' ') {
      if (wo) pauseWorkout();
      else if (cl) toggleClimbResistance();
      else if (mode) stopResistance();
      else if (canControl()) (uiMode === 'erg' ? startErg() : startSim());
      e.preventDefault();
    }
  });

  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    $('installBtn').hidden = false;
  });
  $('installBtn').addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    const choice = await installEvent.userChoice.catch(() => null);
    log(`App installieren: ${choice ? choice.outcome : 'abgebrochen'}`);
    installEvent = null;
    $('installBtn').hidden = true;
  });
  window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; toast('Velotrainer ist installiert. Du findest ihn jetzt bei deinen Apps.'); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(
      () => log('Offline-Modus bereit (Service Worker).'),
      (err) => log(`Service Worker nicht registriert: ${err.message}`),
    );
  }

  // Nur für automatische Tests: Zeit im Demo-Modus vorspulen, Pausieren simulieren
  window.__vt = {
    get state() { return { session, mode, targetWatt, grade, wo: wo && { t: wo.t, paused: wo.paused, id: wo.workout.id, real: wo.real && { slope: wo.real.slope, dist: wo.real.dist, v: wo.real.v, grade: wo.real.grade, seconds: wo.real.seconds, length: wo.real.route.length } }, ride, profile, settings, climbReal }; },
    fastForward(seconds) { if (wo) wo.t += seconds; },
    setRest(v) { demo.rest = v; },
    get demoGrade() { return demo.sim ? demo.grade : null; },
    climbJump(m, secs = 0) { if (cl) { cl.dist = Math.min(cl.climb.profile.length, cl.dist + m); cl.t += secs; while (cl.splits.length * 500 <= cl.dist) cl.splits.push(cl.t); } },
    get svCount() { return cl ? cl.svCount : -1; },
    get climb() { return cl && { id: cl.climb.id, dist: cl.dist, grade: cl.grade, length: cl.climb.profile.length }; },
    addRideSeconds(s, watts = 200) {
      if (!ride) ride = newRide();
      ride.seconds += s; ride.kJ += (watts * s) / 1000; ride.powerSum += watts * s;
      // Spur nach vorne verlängern: Start s Sekunden früher, bisherige Punkte verschieben
      const tr = ride.track;
      ride.start = new Date(ride.start.getTime() - s * 1000); tr.start = ride.start.getTime();
      const old = { t: tr.t.map((x) => x + s), p: tr.p, c: tr.c, s: tr.s, d: tr.d.map((x) => x + s * 9), a: tr.a };
      tr.t = []; tr.p = []; tr.c = []; tr.s = []; tr.d = []; tr.a = [];
      for (let i = 0; i < s; i++) {
        const pw = watts * (1 + 0.35 * Math.sin(i / 40)) ;
        trackPush(tr, { t: i, power: pw, cadence: 80 + 10 * Math.sin(i / 25), speed: 32.4, dist: i * 9, alt: null });
      }
      for (const k of ['t', 'p', 'c', 's', 'd', 'a']) tr[k].push(...old[k]);
      ride.km += s * 0.009;
    },
    recoverDraft, get lastRecord() { return lastRecord; },
    get world() { return wr && { id: wr.r.id, tour: wr.tour, tw: wr.tw, dist: wr.dist, v: wr.v, items: wr.items, gold: wr.gold, seen: wr.seen, chap: wr.chap, ready: Boolean(wr.view), geo: Boolean(wr.geo), stats: wr.view && wr.view.stats, info: wr.view && { ...wr.view.info }, camera: wr.view && wr.view.camera, postcard: Boolean(wr.postcard) }; },
    openWorld, openWorldIntro,
  };
}
