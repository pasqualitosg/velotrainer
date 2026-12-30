'use strict';
// ---------------------------------------------------------------------------
// worldsound.js – Klangkulisse der Weltreise. Alles wird live erzeugt (Web Audio),
// keine Tondateien. Wind, Wellen, Vögel, Grillen je nach Ort, dazu Klänge für
// Sammelstücke (Tonleiter des Landes), Tore, Kapitel und Countdown.
// ---------------------------------------------------------------------------

function createWorldSound(ride) {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return { on: false, setOn() {}, update() {}, event() {}, stop() {} };
  const ctx = new AC();
  const master = ctx.createGain(); master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
  // Hall aus abklingendem Rauschen
  const hall = ctx.createConvolver();
  { const n = ctx.sampleRate * 2.2; const b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); } hall.buffer = b; }
  const wet = ctx.createGain(); wet.gain.value = 0.32; hall.connect(wet); wet.connect(master);
  const noiseBuf = (() => { const n = ctx.sampleRate * 3; const b = ctx.createBuffer(1, n, ctx.sampleRate); const d = b.getChannelData(0); let y = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; y = y * 0.86 + w * 0.14; d[i] = w * 0.35 + y * 1.4; } return b; })();
  function noiseLayer(type, freq, q) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start(); return { f, g };
  }
  const wind = noiseLayer('bandpass', 420, 0.6);
  const tyre = noiseLayer('bandpass', 1500, 0.5);
  const sea = noiseLayer('lowpass', 620, 0.3);
  const rumble = noiseLayer('lowpass', 90, 0.8);
  let on = false; let t0 = 0; let nextBird = 2; let nextCricket = 1; let streak = 0;
  const now = () => ctx.currentTime;
  const hz = (semi) => ride.root * Math.pow(2, semi / 12);
  const note = (i) => { const s = ride.scale; const o = Math.floor(i / s.length); return hz(s[((i % s.length) + s.length) % s.length] + 12 * o); };

  function tone(freq, { at = 0, dur = 0.8, vol = 0.12, type = 'sine', attack = 0.005, to = null, verb = 1, pan = 0 } = {}) {
    const o = ctx.createOscillator(); const g = ctx.createGain(); const t = now() + at; o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g);
    let out = g; if (ctx.createStereoPanner && pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; } out.connect(master); if (verb) out.connect(hall); o.start(t); o.stop(t + dur + 0.05);
  }
  const pluck = (f, o = {}) => { tone(f, { dur: 1.3, vol: 0.13, type: 'triangle', ...o }); tone(f * 2.003, { dur: 0.6, vol: 0.05, ...o }); };
  function burst(freq, dur, vol, type = 'bandpass') { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = ctx.createGain(); const t = now(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(master); g.connect(hall); s.start(t, Math.random()); s.stop(t + dur + 0.1); }
  function bird() { const p = Math.random() * 1.6 - 0.8; const b = 2200 + Math.random() * 1800; const n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) tone(b * (1 + Math.random() * 0.2), { at: i * (0.1 + Math.random() * 0.06), dur: 0.09 + Math.random() * 0.08, vol: 0.016, to: b * (0.8 + Math.random() * 0.7), pan: p }); }
  function gull() { const p = Math.random() * 1.6 - 0.8; for (let i = 0; i < 3; i++) tone(1300, { at: i * 0.34, dur: 0.3, vol: 0.018, type: 'triangle', to: 850, attack: 0.05, pan: p }); }
  function cricket() { const p = Math.random() * 1.6 - 0.8; for (let i = 0; i < 6; i++) tone(4300 + Math.random() * 60, { at: i * 0.055, dur: 0.04, vol: 0.008, type: 'triangle', verb: 0, pan: p }); }
  const ramp = (p, v, s = 0.5) => p.setTargetAtTime(v, now(), s);

  return {
    get on() { return on; },
    setOn(v) { on = v; if (v && ctx.state === 'suspended') ctx.resume().catch(() => {}); ramp(master.gain, v ? 0.8 : 0, 0.15); },
    // a = Umgebung (worldview.ambience), v = Tempo in m/s
    update(a, v, paused) {
      if (!on) return; const t = now(); const sp = Math.min(1, v / 12); const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
      ramp(wind.g.gain, (0.016 + gust * 0.022 + a.snow * 0.03 + a.storm * 0.12 + a.desert * 0.012) * (1 - a.tunnel * 0.7) + sp * 0.02); ramp(wind.f.frequency, 320 + gust * 320 + a.storm * 260);
      ramp(tyre.g.gain, paused ? 0 : sp * 0.022, 0.25); ramp(tyre.f.frequency, 900 + sp * 1300, 0.25);
      ramp(sea.g.gain, a.sea * (0.02 + 0.05 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.72), 2))); ramp(rumble.g.gain, a.lava * (0.2 + 0.12 * gust));
      if (t > nextBird) { nextBird = t + 2.5 + Math.random() * 6; if (a.night < 0.55 && a.snow < 0.6 && a.tunnel < 0.3 && !a.lava) { if (a.sea > 0.8 && Math.random() < 0.6) gull(); else bird(); } }
      if (t > nextCricket) { nextCricket = t + 0.5 + Math.random() * 0.8; if (a.night > 0.6 && a.snow < 0.5 && !a.lava) cricket(); }
      t0 = t;
    },
    event(kind, d = {}) {
      if (!on) return;
      if (kind === 'item') { const i = Math.min(14, streak++); pluck(note(i)); if (d.gold) { pluck(note(i + 2), { at: 0.09 }); pluck(note(i + 4), { at: 0.18 }); } }
      if (kind === 'miss') { streak = 0; tone(hz(-24), { dur: 0.35, vol: 0.07, type: 'triangle', verb: 0 }); }
      if (kind === 'gate') { [0, 2, 4].forEach((n, k) => pluck(note(n), { at: k * 0.07, vol: 0.15 })); burst(1800, 0.5, 0.05); }
      if (kind === 'easy') { [4, 2, 0].forEach((n, k) => pluck(note(n), { at: k * 0.11, vol: 0.09 })); }
      if (kind === 'chapter') { [0, 2, 4, 5].forEach((n, k) => tone(note(n) / 2, { at: k * 0.12, dur: 4.2, vol: 0.05, attack: 1.0 })); }
      if (kind === 'tick') tone(hz(12), { dur: 0.12, vol: 0.09, verb: 0 });
      if (kind === 'photo') { burst(3200, 0.07, 0.2, 'highpass'); setTimeout(() => burst(2400, 0.09, 0.14, 'highpass'), 90); }
      if (kind === 'bells') for (let i = 0; i < 7; i++) { const f = i % 2 ? 196 : 247; for (const [m, v, l] of [[1, 0.06, 3.4], [2.0, 0.035, 2.4], [2.76, 0.026, 1.5], [5.4, 0.012, 0.7]]) tone(f * m, { at: i * 0.95, dur: l, vol: v, pan: -0.4 }); }
      if (kind === 'botti') for (let i = 0; i < 14; i++) setTimeout(() => { if (on) burst(150 + Math.random() * 90, 0.35, 0.09, 'lowpass'); }, 4000 + i * 420);
      if (kind === 'geyser') burst(1100, 4.5, 0.13); if (kind === 'splash') setTimeout(() => burst(700, 2.2, 0.16, 'lowpass'), 7000); if (kind === 'train') { tone(311, { dur: 1.4, vol: 0.05, type: 'sawtooth', attack: 0.1 }); tone(370, { dur: 1.4, vol: 0.04, type: 'sawtooth', attack: 0.1 }); }
      if (kind === 'finish') [0, 2, 4, 5, 7, 9].forEach((n, k) => pluck(note(n), { at: k * 0.12, vol: 0.14 }));
    },
    stop() { try { ramp(master.gain, 0, 0.2); setTimeout(() => ctx.close().catch(() => {}), 900); } catch (err) { /* schon zu */ } void t0; },
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createWorldSound };
