'use strict';
// ---------------------------------------------------------------------------
// worldview.js – 3D-Engine der Weltreise (WebGL über Three.js).
// Baut die Landschaft entlang der Strecke in Stücken von 96 m auf und wieder ab,
// zeichnet Himmel, Wasser, Wetter, Tiere, Fahrer und führt die Kamera.
// Benötigt worlds.js (Streckenrechnung), worldscenes.js (Daten), worldkit.js (Formen).
//
// Koordinaten: y oben, Fahrtrichtung −z. s = Strecke in Welt-Metern (z = −s).
// Welt-Meter = echte Meter × WORLD_SCALE: So fühlt sich das Tempo flotter an.
// Die Anzeige (km, km/h, Hm) rechnet immer mit echten Werten.
// ---------------------------------------------------------------------------

const WORLD_SCALE = 1.6;
const WORLD_QUALITY = {
  maximal: { dpr: 3, px: 8.4e6, shadow: 4096, view: 1150, dens: 1, npc: 4, stars: 1 },
  hoch: { dpr: 2, px: 2.6e6, shadow: 2048, view: 1150, dens: 1, npc: 4, stars: 1 },
  mittel: { dpr: 1.25, px: 1.4e6, shadow: 1024, view: 860, dens: 0.65, npc: 3, stars: 1 },
  sparsam: { dpr: 1, px: 0.75e6, shadow: 0, view: 620, dens: 0.35, npc: 2, stars: 1 },
};

// Welche Qualität passt zum Gerät? (Grafikchip auslesen, vorsichtig starten)
function guessWorldQuality(gpu, mobile) {
  const g = String(gpu || '').toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(g)) return 'sparsam';
  if (mobile) return 'mittel';
  if (/nvidia|geforce|rtx|radeon rx|apple m|radeon\(tm\) 7|radeon 7|radeon 8|780m|890m|arc/.test(g)) return 'hoch';
  return 'mittel';
}

const WORLD_SKY_GLSL = `
uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uSunC; uniform vec3 uSunD; uniform float uGlow; uniform float uFogD;
vec3 skyBase(vec3 d){
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uHor, uZen, smoothstep(0.0, 0.62, pow(h, 0.62)));
  float s = max(dot(d, uSunD), 0.0);
  c += uSunC * (pow(s, 5.0) * 0.24 * (1.0 - smoothstep(0.0, 0.55, h)) + pow(s, 30.0) * 0.34) * uGlow;
  return min(c, vec3(1.0));
}`;

// Nebel = Himmelsfarbe in Blickrichtung (ersetzt den einfarbigen Nebel von Three.js)
function installWorldFog(THREE) {
  const S = THREE.ShaderChunk;
  if (S.worldFog) return;
  S.worldFog = '1';
  S.fog_pars_vertex = 'varying float vFogDepth; varying vec3 vFogDir;';
  S.fog_vertex = 'vFogDepth = length(mvPosition.xyz); vFogDir = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;';
  S.fog_pars_fragment = `varying float vFogDepth; varying vec3 vFogDir;\n${WORLD_SKY_GLSL}`;
  S.fog_fragment = 'float wFog = 1.0 - exp(-pow(vFogDepth * uFogD, 1.7)); gl_FragColor.rgb = mix(gl_FragColor.rgb, skyBase(normalize(vFogDir)), wFog);';
}

// Velofahrer, Namensschild und Leucht-Texturen (auch für geoview.js)
function createWorldRiders(THREE, kit, matProp, Q) {
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function limb2(ax, ay, bx, by, l1, l2) { // Knie nach vorne (−z); Rückgabe: Winkel um x für beide Glieder
    const dx = bx - ax; const dy = by - ay; const d = Math.min(l1 + l2 - 0.002, Math.max(0.05, Math.hypot(dx, dy))); const a = Math.atan2(dx, -dy); const k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)); const t1 = a - k; const kx = ax + Math.sin(t1) * l1; const ky = ay - Math.cos(t1) * l1; return { t1, t2: Math.atan2(bx - kx, ky - by), kx, ky };
  }
  const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 2, 64, 64, 63); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const matBlob = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: false });

  function makeRider(o) {
    const P = kit.riderParts(o); const R = kit.RIDER; const root = new THREE.Group(); const lean = new THREE.Group(); root.add(lean); const mk = (g) => { const m = new THREE.Mesh(g, matProp); m.castShadow = Q.shadow > 0; m.receiveShadow = false; return m; };
    const bike = new THREE.Group(); lean.add(bike); bike.add(mk(P.bike)); const wF = mk(P.wheel); const wR0 = mk(P.wheel); wF.position.set(0, 0.342, -0.6); wR0.position.set(0, 0.342, 0.42); const crank = mk(P.crank); crank.position.set(...R.bb); bike.add(wF, wR0, crank);
    const body = new THREE.Group(); lean.add(body); const upper = mk(P.upper); upper.position.set(0, 0.99, 0.2); body.add(upper);
    const legs = [-1, 1].map((s) => { const th = mk(P.thigh); const sh = mk(P.shin); const ft = mk(P.shoe); body.add(th, sh, ft); return { s, th, sh, ft }; });
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.3), matBlob); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.025; blob.renderOrder = 2; root.add(blob); if (Q.shadow) blob.material = matBlob;
    let label = null; if (o.name) { label = textSprite(o.name); label.position.set(0, 2.25, 0); root.add(label); }
    const st = { crank: o.phase || 0, wheel: 0, stand: 0, roll: 0 };
    return {
      root, label, upper, bike, legs, o,
      update(dt, v, cad, effort, curve) {
        st.crank += (cad / 60) * 2 * Math.PI * dt; st.wheel += (v * dt) / 0.342; wF.rotation.x = wR0.rotation.x = -st.wheel; crank.rotation.x = -st.crank;
        const wantStand = effort > 1.03 && cad > 30 ? 1 : 0; st.stand += (wantStand - st.stand) * Math.min(1, dt * 1.2); const sd = st.stand; const sw = Math.sin(st.crank);
        const targetRoll = clamp(-curve * 9, -0.3, 0.3); st.roll += (targetRoll - st.roll) * Math.min(1, dt * 3); lean.rotation.z = st.roll; bike.rotation.z = -sw * 0.13 * sd; body.position.x = -sw * 0.05 * sd; body.position.y = sd * 0.1 + Math.abs(Math.cos(st.crank)) * 0.03 * sd; body.position.z = -sd * 0.12; upper.rotation.z = sw * (0.02 + 0.05 * sd); upper.rotation.x = -sd * 0.06 + Math.sin(st.crank * 2) * 0.006; upper.rotation.y = sw * 0.02;
        for (const l of legs) {
          const a = st.crank + (l.s > 0 ? 0 : Math.PI); const pz = R.bb[2] + Math.sin(a) * R.crank; const py = R.bb[1] - Math.cos(a) * R.crank + 0.115; const hz = R.hip[2]; const hy = R.hip[1]; const ty = py - body.position.y; const tz = pz + 0.055 - body.position.z; const k = limb2(hz, hy, tz, ty, R.thigh, R.shin); const x = l.s * R.hip[0]; const px = l.s * 0.095 + (sw * 0.13 * sd) * 0.3;
          l.th.position.set(x, hy, hz); l.th.rotation.x = -k.t1; l.sh.position.set(x, k.ky, k.kx); l.sh.rotation.x = -k.t2; l.ft.position.set(px, ty, tz); l.ft.rotation.x = -0.24 - Math.sin(a - 0.35) * 0.17;
        }
      },
      free() { for (const g of Object.values(P)) g.dispose(); blob.geometry.dispose(); if (label) { label.material.map.dispose(); label.material.dispose(); } },
    };
  }
  function textSprite(text) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = '600 34px Barlow, "Segoe UI", sans-serif'; const w = Math.min(244, x.measureText(text).width + 36); x.fillStyle = 'rgba(15,28,38,0.72)'; const l = (256 - w) / 2; x.beginPath(); if (x.roundRect) x.roundRect(l, 8, w, 48, 24); else x.rect(l, 8, w, 48); x.fill(); x.fillStyle = '#eef3f5'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.scale.set(1.5, 0.375, 1); s.renderOrder = 30; return s;
  }
  return { makeRider, textSprite, blobTex, glowTex, matBlob };
}

function createWorldView(opts) {
  const { canvas, THREE, ride, scene: SC, route, onItem, onGate } = opts;
  const Q = WORLD_QUALITY[opts.quality] || WORLD_QUALITY.mittel;
  const kit = createWorldKit(THREE, opts.quality !== 'sparsam');
  installWorldFog(THREE);
  const VS = WORLD_SCALE;
  const EX = (SC.ex || 1.3);
  const CH = 96;               // Länge eines Landschaftsstücks
  const ROWS = 24;             // Zeilen pro Stück (alle 4 m)
  const HALF = 3.2;            // halbe Strassenbreite
  const LANE = ride.left ? -1 : 1;
  const MIN = 60;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  let seedN = 7; for (const ch of ride.id) seedN = (seedN * 31 + ch.charCodeAt(0)) % 100003;

  // ===========================================================================
  // Rauschen (Perlin 2D)
  // ===========================================================================
  const perm = new Uint8Array(512);
  { const r = kit.rng(seedN); const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
  const GX = [1, -1, 1, -1, 1.41, -1.41, 0, 0]; const GY = [1, 1, -1, -1, 0, 0, 1.41, -1.41];
  function noise(x, y, wrap = 0) {
    let xi = Math.floor(x); let yi = Math.floor(y); const xf = x - xi; const yf = y - yi;
    let x1 = xi + 1; let y1 = yi + 1;
    if (wrap) { xi = ((xi % wrap) + wrap) % wrap; yi = ((yi % wrap) + wrap) % wrap; x1 = ((x1 % wrap) + wrap) % wrap; y1 = ((y1 % wrap) + wrap) % wrap; }
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10); const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const g = (a, b, dx, dy) => { const h = perm[perm[a & 255] + (b & 255)] & 7; return GX[h] * dx + GY[h] * dy; };
    const n00 = g(xi, yi, xf, yf); const n10 = g(x1, yi, xf - 1, yf); const n01 = g(xi, y1, xf, yf - 1); const n11 = g(x1, y1, xf - 1, yf - 1);
    return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 0.75;
  }
  const fbm = (x, y, o = 3) => { let a = 0.55; let s = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.48; } return s; };
  const ridged = (x, y) => { let a = 0.6; let s = 0; for (let i = 0; i < 3; i++) { const n = 1 - Math.abs(noise(x, y)) * 1.9; s += a * n * n; x = x * 2.1 + 5.3; y = y * 2.1 + 1.7; a *= 0.45; } return clamp(s, 0, 1.2); };

  // ===========================================================================
  // Strecke: Lage, Höhe, Abschnitte
  // ===========================================================================
  const L = route.length * VS;
  const sAtT = (t) => seriesAt(route.d, t) * VS;          // Sekunde → Welt-Meter
  const sAtMin = (m) => sAtT(m * MIN);
  const waves = (SC.curve || []).map(([a, len], i) => ({ a, k: (2 * Math.PI) / len, p: (seedN * (i + 1) * 0.7) % 6.28 }));
  // Echte Strecke: Richtung aus der Karte. Die Strasse läuft in der App immer ungefähr nach −z, darum
  // wird die langsame Drehung herausgerechnet (base) und an Sonne, Berge und Stadt weitergegeben;
  // die Kurven selbst bleiben, höchstens rund 38 Grad, in den Gassen rund 24 Grad.
  const RT = route.real || null; const XSTEP = 4; const XPRE = 220; let xTab = null; let dTab = null; let bTab = null;
  if (RT) {
    const n = Math.ceil(L / XSTEP) + XPRE + 520; const hd = new Float32Array(n); const town = (ride.stops.find((q) => q[2] === 'gasse') || [99])[0] * 1000;
    for (let i = 0; i < n; i++) hd[i] = realAt(RT, RT.head, clamp(((i - XPRE) * XSTEP) / VS, 0, RT.len));
    const blur = (a, m) => { const w = Math.round(m * VS / XSTEP); return smoothSeries(smoothSeries(smoothSeries(a, w), w), w); };
    const fine = blur(hd, 12); bTab = blur(hd, 150); dTab = new Float32Array(n); xTab = new Float32Array(n);
    for (let i = 0; i < n; i++) { const lim = lerp(38, 24, smooth(town - 60, town + 20, ((i - XPRE) * XSTEP) / VS)); dTab[i] = Math.tan((lim * Math.tanh((fine[i] - bTab[i]) / lim) * Math.PI) / 180); }
    for (let i = 1; i < n; i++) xTab[i] = xTab[i - 1] + ((dTab[i - 1] + dTab[i]) / 2) * XSTEP;
    const x0 = xTab[XPRE]; for (let i = 0; i < n; i++) xTab[i] -= x0;
  }
  const xAt = (tab, s) => { const u = clamp(s / XSTEP + XPRE, 0, tab.length - 1.001); const i = Math.floor(u); return tab[i] + (tab[i + 1] - tab[i]) * (u - i); };
  const baseAt = (s) => (RT ? xAt(bTab, s) : 0);   // Himmelsrichtung, die in der App «geradeaus» ist
  function X(s) {
    if (RT) { const u = clamp(s / XSTEP + XPRE, 0, xTab.length - 1.001); const i = Math.floor(u); const f = u - i; const a = dTab[i]; const b = dTab[i + 1]; return xTab[i] + XSTEP * (a * f + ((b - a) * f * f) / 2); }
    let x = 0; for (const w of waves) x += w.a * (Math.sin(s * w.k + w.p) - Math.sin(w.p)); return x;
  }
  function dX(s) { if (RT) return xAt(dTab, s); let x = 0; for (const w of waves) x += w.a * w.k * Math.cos(s * w.k + w.p); return x; }
  function frame(s) { const d = dX(s); const n = Math.sqrt(1 + d * d); return { d, n, yaw: -Math.atan(d) }; }

  const HSTEP = 8; const PRE = 60;             // 60 Stützpunkte vor dem Start
  const nH = Math.ceil(L / HSTEP) + PRE + 260;
  const hTab = new Float32Array(nH); const hAvg = new Float32Array(nH);
  {
    let lo = 0; if (SC.sea) for (const h of route.h) lo = Math.min(lo, h);
    const base = SC.sea ? 3.4 : 40;
    const raw = new Float32Array(nH);
    for (let i = 0; i < nH; i++) {
      const s = (i - PRE) * HSTEP; const t = worldTimeAt(route, s / VS);
      raw[i] = base + (seriesAt(route.h, t) - lo) * VS * EX * (SC.sea ? 0.8 : 1) + (RT ? 0 : noise(s / 90, 3.3) * (SC.sea ? 0.5 : 1.1));
    }
    const sm = smoothSeries(raw, 4); hTab.set(sm); hAvg.set(smoothSeries(raw, 60));
  }
  function tabAt(tab, s) {
    const x = clamp(s / HSTEP + PRE, 1, nH - 3); const i = Math.floor(x); const f = x - i;
    const a = tab[i - 1]; const b = tab[i]; const c = tab[i + 1]; const d = tab[i + 2];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  const H = (s) => tabAt(hTab, s);
  const slopeAt = (s) => (H(s + 3) - H(s - 3)) / 6;

  // Kapitel → Landschaft mit weichem Übergang
  const chap = ride.chapters.map((c) => ({ s: sAtMin(c.at), b: SC.biomes[c.biome], name: c.biome }));
  chap[0].s = -1e6;
  const BLEND = 80;
  function mixAt(s) {
    let i = 0; while (i + 1 < chap.length && s >= chap[i + 1].s) i++;
    if (i + 1 < chap.length && s > chap[i + 1].s - BLEND) return [chap[i].b, chap[i + 1].b, smooth(chap[i + 1].s - BLEND, chap[i + 1].s + BLEND, s)];
    if (i > 0 && s < chap[i].s + BLEND) return [chap[i - 1].b, chap[i].b, smooth(chap[i].s - BLEND, chap[i].s + BLEND, s)];
    return [chap[i].b, chap[i].b, 0];
  }
  const ranges = (list) => (list || []).map((r) => ({ ...r, a: sAtMin(r.from), b: sAtMin(r.to) }));
  const tunnels = ranges(SC.tunnels);
  const bridges = ranges(SC.bridges);
  const tunnelAt = (s, m = 0) => tunnels.find((t) => s > t.a - m && s < t.b + m) || null;
  function gapAt(s) { let g = 0; for (const b of bridges) if (s > b.a - 20 && s < b.b + 20) g = Math.max(g, smooth(b.a, b.a + 34, s) * (1 - smooth(b.b - 34, b.b, s))); return g; }

  const falls = (SC.actors || []).filter((a) => a.kind === 'waterfall').map((a) => ({ s: sAtMin(a.at), side: Math.sign(a.d), d: Math.abs(a.d), w: a.w }));
  const whales = (SC.actors || []).filter((a) => a.kind === 'whale').map((a) => sAtMin(a.at) + 60);
  // Wasserspiegel
  function waterLevel(B, s) { return B.water === undefined ? null : SC.sea ? B.water : tabAt(hAvg, s) + B.water; }
  function waterAt(s, m) { const [A, B, w] = m || mixAt(s); const a = waterLevel(A, s); const b = waterLevel(B, s); return a === null ? b : b === null ? a : lerp(a, b, w); }

  function polyH(p, d) {
    if (d <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) if (d < p[i][0]) { const a = p[i - 1]; const b = p[i]; const t = (d - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * (t * t * (3 - 2 * t) * 0.6 + t * 0.4); }
    const z = p[p.length - 1]; const y = p[p.length - 2] || z; const g = z[0] > y[0] ? (z[1] - y[1]) / (z[0] - y[0]) : 0; return z[1] + g * Math.min(500, d - z[0]) * 0.5;
  }
  // Echte Strecke: gemessene Höhen links und rechts der Strasse (70 und 220 m weit)
  const crossTab = RT ? RT.cross.h.map((q, i) => { const c = realAlt(RT, Math.min(RT.len, i * RT.cross.step)); return q.map((y) => (y - c) * VS * EX); }) : null;
  function crossH(u, d, s) {
    const f = clamp(s / VS / RT.cross.step, 0, crossTab.length - 1.001); const i = Math.floor(f); const k = smooth(0, 1, f - i); const side = u < 0 ? [1, 0] : [2, 3];
    const a = lerp(crossTab[i][side[0]], crossTab[i + 1][side[0]], k); const b = lerp(crossTab[i][side[1]], crossTab[i + 1][side[1]], k); const d1 = 70 * VS; const d2 = 220 * VS;
    if (d <= 8) return 0;
    if (d < d1) { const t = (d - 8) / (d1 - 8); return a * (t * t * (3 - 2 * t) * 0.55 + t * 0.45); }
    if (d < d2) return lerp(a, b, (d - d1) / (d2 - d1));
    return b + ((b - a) / (d2 - d1)) * Math.min(260, d - d2) * 0.4;
  }
  function biomeH(B, u, d, s, h0, W) {
    const S = u < 0 ? B.L : B.R; let h = polyH(S.p, d); if (RT && !B.flat) h += crossH(u, d, s);
    if (S.n) h += fbm(u * S.nf + 3.1, s * S.nf) * S.n * 2 * smooth(S.n0 || 7, (S.n0 || 7) + 60, d);
    if (S.r) h += (ridged(u * S.rf, s * S.rf + 7) - 0.45) * S.r * smooth(S.r0, S.r1, d);
    if (S.dune) {
      const q = u * 0.0105 + s * 0.0042 + fbm(u * 0.006, s * 0.006) * 1.5; const f = q - Math.floor(q);
      const ridge = f < 0.68 ? Math.pow(f / 0.68, 1.6) : 1 - smooth(0.68, 1, f);
      h += ridge * S.dune * (0.55 + noise(s * 0.004, u * 0.003) * 0.9) * smooth(8, 74, d);
    }
    let y = h0 + h;
    if (W !== null) {
      if (S.lake) {
        const [a, b, c, e] = S.lake; const jit = noise(s * 0.014, u > 0 ? 9 : 2) * 9;
        const k = smooth(a, b, d + (d > 14 ? jit * 0.5 : 0)) * (1 - smooth(c + jit * 3, e + jit * 3, d));
        y = lerp(y, W - 4.5, k);
        if (S.isl && d > 34 && !whales.some((q) => Math.abs(q - s) < 90 && u < 0)) { const q = fbm(u * 0.009 + 40, s * 0.009, 3) - 0.12; if (q > 0) y = Math.max(y, W - 4.5 + smooth(0, 0.34, q) * S.isl * smooth(34, 80, d)); }
      } else y = Math.max(y, W + 0.5);
    }
    return y;
  }
  // Geländehöhe: u = seitlicher Abstand in x-Richtung
  function terrainH(u, s, n, h0, m, gap) {
    const d = Math.abs(u) / n; const [A, B, w] = m; const W = waterAt(s, m);
    let y = w <= 0.001 ? biomeH(A, u, d, s, h0, waterLevel(A, s)) : w >= 0.999 ? biomeH(B, u, d, s, h0, waterLevel(B, s)) : lerp(biomeH(A, u, d, s, h0, waterLevel(A, s)), biomeH(B, u, d, s, h0, waterLevel(B, s)), w);
    if (gap > 0) y = Math.min(y, lerp(y, W !== null && SC.sea ? W - 6 : h0 - 70 + fbm(u * 0.02, s * 0.02) * 16, gap));
    const tn = tunnelAt(s, 6);
    if (tn && d < 30) y = lerp(y, h0 + 10 + noise(u * 0.1, s * 0.1) * 2, smooth(7, 13, d) * (1 - smooth(18, 30, d)) * 0.9);
    const near = smooth(HALF + 1.1, HALF + 5, d);
    if (near < 1) y = lerp(lerp(h0 - 0.14, y, gap), y, near);
    return y;
  }
  function groundY(x, s) { const f = frame(s); return terrainH(x - X(s), s, f.n, H(s), mixAt(s), gapAt(s)); }

  // ===========================================================================
  // Renderer, Licht, gemeinsame Shader-Werte
  // ===========================================================================
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = Q.shadow > 0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const world = new THREE.Scene();
  world.fog = new THREE.Fog(0xffffff, 1, 2);
  const camera = new THREE.PerspectiveCamera(58, 1.6, 0.25, 7000);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  if (Q.shadow) {
    sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    const c = sun.shadow.camera; c.left = -44; c.right = 44; c.top = 44; c.bottom = -44; c.near = 10; c.far = 320; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
  }
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1.4);
  const lamp = new THREE.PointLight(0xffe2b0, 0, 34, 1.5);
  world.add(sun, sun.target, hemi, lamp);

  function noiseTexture() {
    const N = 256; const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4; let a = 0; let b = 0; let c = 0; let amp = 0.55;
      for (let o = 0; o < 4; o++) { const f = 4 << o; a += amp * noise((x / N) * f, (y / N) * f, f); b += amp * noise((x / N) * f * 2 + 0, (y / N) * f * 2, f * 2); c += amp * noise((x / N) * f, (y / N) * f + 0, f) * (o % 2 ? -1 : 1); amp *= 0.55; }
      d[i] = clamp(128 + a * 150, 0, 255); d[i + 1] = clamp(128 + b * 150, 0, 255); d[i + 2] = clamp(128 + c * 170, 0, 255); d[i + 3] = 255;
    }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Q.dpr >= 2 ? 8 : 2; t.needsUpdate = true; return t;
  }
  const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const U = {
    uZen: { value: v3() }, uHor: { value: v3() }, uSunC: { value: v3() }, uSunD: { value: v3(0, 1, 0) }, uGlow: { value: 1 }, uFogD: { value: 0.001 },
    uTime: { value: 0 }, uWind: { value: 1 }, uNight: { value: 0 }, uNoise: { value: noiseTexture() }, uCS: { value: 0 },
    uWDeep: { value: v3(0.05, 0.2, 0.3) }, uWShal: { value: v3(0.3, 0.6, 0.6) }, uPx: { value: 800 },
    uStar: { value: 0 }, uAur: { value: 0 }, uCloud: { value: 0.4 }, uCL: { value: v3(1, 1, 1) }, uCD: { value: v3(0.7, 0.7, 0.8) }, uMoon: { value: 0 }, uMilky: { value: 0 }, uBands: { value: (SC.bands || Array(8).fill('#888888')).map((h) => v3(...kit.rgb(h))) }, uBandH: { value: SC.bandH || 9 }, uStep: { value: SC.step || 4 }, uWall: { value: v3(...kit.rgb(SC.wall || '#a39c88')) }, uAmb: { value: v3(1, 1, 1) }, uSunL: { value: v3(1, 1, 1) },
  };
  const srgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

  // --- Objekt-Material: Farbe pro Eckpunkt, Wind, Beine, Flügel, Leuchten -------
  function propMaterial(dyn) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.shadowSide = THREE.DoubleSide;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = `uniform float uTime; uniform float uWind; attribute vec4 aFx; attribute vec4 aPiv; ${dyn ? 'attribute float aPh;' : ''} varying float vGl;\n${sh.vertexShader}`
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
          float ph = 0.0;
          #ifdef USE_INSTANCING
          ${dyn ? 'ph = aPh;' : 'ph = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.21;'}
          #endif
          if (aFx.z != 0.0) {
            float a = sin(uTime * aPiv.w + aFx.w + ph) * aFx.z;
            if (aPiv.z < 0.5) { float sn = sin(a); float cs = cos(a); float dy = transformed.y - aPiv.x; float dz = transformed.z - aPiv.y; transformed.y = aPiv.x + dy * cs - dz * sn; transformed.z = aPiv.y + dy * sn + dz * cs; }
            else if (aPiv.z < 1.5) transformed.y += abs(transformed.x - aPiv.y) * a;
            else transformed.y += a;
          }
          float wv = uTime * 1.7 + ph + transformed.y * 0.3 + transformed.x * 0.15;
          transformed.x += aFx.x * (sin(wv) + 0.4 * sin(wv * 2.3)) * uWind; transformed.z += aFx.x * 0.6 * cos(wv * 0.8) * uWind;
          vGl = aFx.y;`);
      sh.fragmentShader = `uniform float uNight; varying float vGl;\n${sh.fragmentShader}`
        .replace('#include <emissivemap_fragment>', 'float gl = vGl > 1.5 ? vGl : abs(vGl) * uNight; totalEmissiveRadiance += vColor.rgb * gl;');
    };
    m.customProgramCacheKey = () => `prop${dyn ? 'D' : 'S'}`;
    return m;
  }
  const matProp = propMaterial(false);
  const matDyn = propMaterial(true);

  // --- Gelände ------------------------------------------------------------------
  const matGround = new THREE.MeshLambertMaterial({ vertexColors: true });
  matGround.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = `attribute vec4 aSp; varying vec2 vTx; varying vec2 vWp; varying vec4 vSp;\n${sh.vertexShader}`
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); vTx = position.xz; vSp = aSp; vWp = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = `uniform sampler2D uNoise; uniform float uTime; uniform float uCS; uniform vec3 uBands[8]; uniform float uBandH; uniform float uStep; uniform vec3 uWall; varying vec2 vTx; varying vec2 vWp; varying vec4 vSp;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        float nd = 1.0 - smoothstep(15.0, 170.0, vFogDepth);
        float n1 = texture2D(uNoise, vTx / 6.0).g; float n2 = texture2D(uNoise, vTx / 48.0).r; float n3 = texture2D(uNoise, vTx / 96.0).b; float n4 = texture2D(uNoise, vTx / 1.5).g; float n5 = texture2D(uNoise, vTx / 0.6).r;
        if (vSp.w > 0.01) { float q = vSp.z / uBandH + (n3 - 0.5) * 3.4 + (n2 - 0.5) * 0.9 + 40.0; float fi = floor(q); float ff = smoothstep(0.72, 1.0, q - fi); int i0 = int(mod(fi, 8.0)); int i1 = int(mod(fi + 1.0, 8.0)); vec3 bc = mix(uBands[i0], uBands[i1], ff); diffuseColor.rgb = mix(diffuseColor.rgb, bc * (0.9 + 0.2 * smoothstep(0.0, 0.2, q - fi)), vSp.w); }
        if (vSp.y > 0.01) { float st = uStep; float f = fract(vSp.z / st + (n2 - 0.5) * 0.12); float aa = clamp(fwidth(vSp.z / st) * 1.2, 0.01, 0.5); float wall = smoothstep(0.5 - aa, 0.5 + aa, f) * (1.0 - smoothstep(1.0 - aa * 1.5, 1.0, f)) * (1.0 - smoothstep(0.25, 0.5, aa)); vec2 bq = vec2((vTx.x + vTx.y) * 0.9, vSp.z * 1.6); float jn = step(0.12, fract(bq.x + step(1.0, mod(bq.y, 2.0)) * 0.5)) * step(0.14, fract(bq.y)); vec3 wc = uWall * (0.62 + 0.38 * mix(1.0, jn, nd)) * (0.85 + n4 * 0.3); float k = smoothstep(0.1, 0.7, vSp.y); diffuseColor.rgb = mix(diffuseColor.rgb, wc, wall * k); diffuseColor.rgb *= 1.0 + smoothstep(0.0, 0.14, f) * (1.0 - smoothstep(0.14, 0.4, f)) * 0.22 * k; }
        float lum = dot(diffuseColor.rgb, vec3(0.33)); float snowy = 1.0 - smoothstep(0.42, 0.8, lum) * 0.78;
        diffuseColor.rgb *= 1.0 + snowy * ((n1 - 0.5) * 0.7 * nd + (n2 - 0.5) * 0.5 + ((n4 - 0.5) * 0.7 + (n5 - 0.5) * 0.6) * (1.0 - smoothstep(3.0, 42.0, vFogDepth)));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.02, 0.84), smoothstep(0.5, 0.75, n3) * 0.5 * snowy);
        float cs = smoothstep(0.52, 0.68, texture2D(uNoise, vWp / 620.0 + uTime * 0.0025).r); diffuseColor.rgb *= 1.0 - cs * uCS;`)
      .replace('#include <emissivemap_fragment>', `if (vSp.x > 0.01) { float cr = abs(texture2D(uNoise, vTx / 24.0).r - 0.5); float c2 = abs(texture2D(uNoise, vTx / 9.6 + 0.3).g - 0.5);
        float gw = (1.0 - smoothstep(0.0, 0.035, cr)) + (1.0 - smoothstep(0.0, 0.03, c2)) * 0.5; float pu = 0.75 + 0.25 * sin(uTime * 1.3 + vWp.x * 0.1 + vWp.y * 0.07);
        gw = mix(gw * smoothstep(0.38, 0.6, texture2D(uNoise, vTx / 96.0).g), 0.045, smoothstep(40.0, 230.0, vFogDepth)); totalEmissiveRadiance += vec3(2.6, 0.55, 0.06) * gw * vSp.x * pu + vec3(0.4, 0.06, 0.01) * (1.0 - smoothstep(0.0, 0.14, cr)) * vSp.x * (1.0 - smoothstep(30.0, 160.0, vFogDepth)); }`);
  };
  matGround.customProgramCacheKey = () => 'ground';

  // --- Strasse ------------------------------------------------------------------
  const ROADKIND = { asphalt: 0, dirt: 1, cobble: 2, snow: 3, wood: 4 };
  const matRoad = new THREE.MeshLambertMaterial({ vertexColors: true });
  matRoad.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = `attribute vec3 aRoad; attribute vec4 aZone; varying vec3 vR; varying vec4 vZ; varying vec2 vWp;\n${sh.vertexShader}`
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); vR = aRoad; vZ = aZone; vWp = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = `uniform sampler2D uNoise; uniform float uTime; uniform float uCS; varying vec3 vR; varying vec4 vZ; varying vec2 vWp;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `
        float ax = abs(vR.x); float k = vR.z; vec2 rt = vec2(vR.x, vR.y);
        float g1 = texture2D(uNoise, rt / 1.7).g; float g2 = texture2D(uNoise, rt / 14.0).r; float nd = 1.0 - smoothstep(10.0, 90.0, vFogDepth);
        vec3 asp = vec3(0.112, 0.118, 0.128) * (1.0 + (g1 - 0.5) * 0.9 * nd + (g2 - 0.5) * 0.7);
        float trk = exp(-pow((ax - 1.35) * 1.8, 2.0));
        vec3 dirt = vColor.rgb * (0.86 + (g1 - 0.5) * 0.9 * nd + (g2 - 0.5) * 0.5) * (1.0 - trk * 0.2);
        vec2 br = vec2(rt.x * 2.4 + step(1.0, mod(rt.y * 3.6, 2.0)) * 0.5, rt.y * 3.6); vec2 bf = abs(fract(br) - 0.5);
        float jt = smoothstep(0.36, 0.49, max(bf.x, bf.y)); float bid = fract(sin(dot(floor(br), vec2(12.9, 78.2))) * 43758.5);
        vec3 cob = mix(vColor.rgb * 0.8, vec3(0.36, 0.31, 0.26), 0.5) * (0.82 + bid * 0.4 * nd) * (1.0 - jt * 0.5 * nd);
        vec3 sno = vec3(0.80, 0.85, 0.92) * (0.96 + (g1 - 0.5) * 0.4 * nd) * (1.0 - trk * 0.28);
        vec3 wod = vec3(0.36, 0.23, 0.13) * (0.8 + 0.5 * fract(sin(floor(rt.y * 3.2) * 91.7) * 437.5)) * (1.0 - 0.6 * smoothstep(0.42, 0.5, abs(fract(rt.y * 3.2) - 0.5)) * nd);
        vec3 col = k < 0.5 ? asp : mix(asp, dirt, clamp(k, 0.0, 1.0)); if (k > 1.0) col = mix(dirt, cob, clamp(k - 1.0, 0.0, 1.0)); if (k > 2.0) col = mix(cob, sno, clamp(k - 2.0, 0.0, 1.0)); if (k > 3.0) col = mix(sno, wod, clamp(k - 3.0, 0.0, 1.0));
        float aw = fwidth(vR.x) + 0.004; float isA = 1.0 - smoothstep(0.3, 0.7, k);
        float edge = smoothstep(0.075 + aw, 0.075, abs(ax - 2.78)); float dash = smoothstep(0.065 + aw, 0.065, ax) * step(fract(vR.y / 9.0), 0.42);
        col = mix(col, vec3(0.86) * (0.82 + g1 * 0.3), max(edge, dash) * isA * 0.92);
        col *= 1.0 - smoothstep(2.95, 3.2, ax) * 0.25 * (1.0 - isA);
        float cs = smoothstep(0.52, 0.68, texture2D(uNoise, vWp / 620.0 + uTime * 0.0025).r); col *= 1.0 - cs * uCS;
        float zb = smoothstep(2.88 - aw, 2.9, ax) * vZ.a; float run = 0.7 + 0.3 * sin(vR.y * 0.35 - uTime * 6.0); col = mix(col, vZ.rgb, zb * 0.85);
        diffuseColor.rgb = col; vec3 zoneGlow = vZ.rgb * zb * run;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += zoneGlow * 0.55;');
  };
  matRoad.customProgramCacheKey = () => 'road';

  // --- Wasser -------------------------------------------------------------------
  const matWater = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute float aDepth; varying float vD; varying vec3 vV; varying vec2 vW; varying float vFogDepth;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = (vec4(mv.xyz, 0.0) * viewMatrix).xyz; vFogDepth = length(mv.xyz); vD = aDepth; vW = position.xz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uNoise; uniform float uTime; uniform vec3 uWDeep; uniform vec3 uWShal; uniform vec3 uSunL; varying float vD; varying vec3 vV; varying vec2 vW; varying float vFogDepth; ${WORLD_SKY_GLSL}
      void main(){
        vec3 V = -normalize(vV); vec2 p = vW; float t = uTime;
        vec2 a = texture2D(uNoise, p / 12.0 + vec2(t * 0.012, t * 0.02)).rg - 0.5; vec2 b = texture2D(uNoise, p / 4.0 - vec2(t * 0.03, t * 0.016)).gr - 0.5; vec2 c = texture2D(uNoise, p / 48.0 + vec2(-t * 0.004, t * 0.006)).rb - 0.5;
        float far = 1.0 / (1.0 + vFogDepth * 0.012);
        vec3 N = normalize(vec3((a.x + b.x * 0.7 + c.x) * 0.62 * far, 1.0, (a.y + b.y * 0.7 + c.y) * 0.62 * far));
        float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02; R = normalize(R);
        float sh = smoothstep(0.0, 3.6, vD); vec3 body = mix(uWShal, uWDeep, sh) * (0.35 + 0.65 * clamp(uSunL + 0.25, 0.0, 1.0));
        vec3 col = mix(body, skyBase(R), clamp(F, 0.0, 0.92));
        float s = max(dot(R, uSunD), 0.0); col += uSunC * (pow(s, 260.0) * 1.6 + pow(s, 24.0) * 0.16);
        float fm = texture2D(uNoise, p / 3.0 + t * 0.03).g; float w = sin(vD * 5.0 - t * 1.2 + fm * 5.0); float foam = (1.0 - smoothstep(0.0, 0.75, vD)) * smoothstep(0.35, 0.65, fm + w * 0.18);
        col = mix(col, vec3(0.96, 0.98, 1.0) * (0.45 + 0.55 * clamp(uSunL, 0.0, 1.0)), foam * 0.8);
        float fg = 1.0 - exp(-pow(vFogDepth * uFogD, 1.7)); vec3 d = normalize(vV); d.y = max(d.y, 0.0); col = mix(col, skyBase(normalize(d + vec3(0.0, 1e-4, 0.0))), fg);
        gl_FragColor = vec4(col, clamp(smoothstep(-0.05, 0.35, vD) * 0.55 + sh * 0.45, 0.0, 1.0));
      }`,
  });

  // --- Himmel -------------------------------------------------------------------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5200, 32, 20), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }',
    fragmentShader: `uniform sampler2D uNoise; uniform float uTime; uniform float uStar; uniform float uAur; uniform float uCloud; uniform vec3 uCL; uniform vec3 uCD; uniform float uMoon; uniform float uMilky; varying vec3 vP; ${WORLD_SKY_GLSL}
      float hs(vec3 p){ return fract(sin(dot(p, vec3(12.98, 78.23, 37.72))) * 43758.545); }
      void main(){
        vec3 d = normalize(vP); vec3 c = skyBase(d); float up = max(d.y, 0.0);
        if (uStar > 0.01 && d.y > 0.0) {
          vec3 q = d * 150.0; vec3 id = floor(q); float h = hs(id); vec3 f = fract(q) - 0.5; float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h * 4.0) + h * 60.0);
          float st = step(0.991, h) * smoothstep(0.42, 0.0, length(f)) * tw; vec3 q2 = d * 70.0; vec3 i2 = floor(q2); float h2 = hs(i2 + 9.0); st += step(0.996, h2) * smoothstep(0.3, 0.0, length(fract(q2) - 0.5)) * 1.6;
          c += vec3(0.86, 0.91, 1.0) * st * uStar * smoothstep(0.02, 0.25, d.y);
          float mb = exp(-pow(dot(d, normalize(vec3(0.72, -0.35, 0.42))) * 4.2, 2.0)); float mn = texture2D(uNoise, d.xz * 1.6 + d.y).r * 0.7 + texture2D(uNoise, d.zy * 4.2).g * 0.4;
          c += vec3(0.52, 0.5, 0.72) * mb * smoothstep(0.35, 0.8, mn) * uMilky * 0.75 * smoothstep(0.0, 0.3, d.y);
        }
        if (uAur > 0.01 && d.y > 0.02) {
          vec2 p = d.xz / (d.y + 0.28); float ac = 0.0; vec3 ca = vec3(0.0);
          for (int i = 0; i < 3; i++) { float fi = float(i); float wv = texture2D(uNoise, vec2(p.x * 0.06 + fi * 0.31 + uTime * 0.0021, p.y * 0.05 - uTime * 0.0013)).r; float ln = p.x * 0.34 + p.y * (0.42 - fi * 0.2) + (wv - 0.5) * 5.5 + fi * 1.3; float cu = pow(1.0 - abs(sin(ln * 1.25)), 5.0); float ray = 0.55 + 0.6 * texture2D(uNoise, vec2(ln * 1.1 + uTime * 0.01, fi)).g; float v = cu * ray; ac += v; ca += v * mix(vec3(0.12, 1.0, 0.52), vec3(0.62, 0.28, 0.95), smoothstep(0.16, 0.72, d.y + fi * 0.06)); }
          c += ca * uAur * 0.62 * smoothstep(0.03, 0.22, d.y) * (1.0 - smoothstep(0.66, 1.0, d.y));
        }
        float s = dot(d, uSunD); float disc = smoothstep(0.99945, 0.99975, s);
        vec3 dc = mix(min(uSunC * 1.25 + 0.35, vec3(1.0)), vec3(0.93, 0.95, 1.0) * (0.82 + 0.3 * texture2D(uNoise, d.xy * 6.0).r), uMoon);
        c = mix(c, dc, disc * (1.0 - smoothstep(0.0, 0.0001, -d.y)));
        c += vec3(0.6, 0.7, 1.0) * pow(max(s, 0.0), 220.0) * 0.4 * uMoon;
        if (uCloud > 0.01 && d.y > 0.005) {
          vec2 p = d.xz / (d.y + 0.14); vec2 wd = vec2(uTime * 0.0011, uTime * 0.0006); vec2 sd = normalize(uSunD.xz + 1e-4) * 0.35;
          float a = texture2D(uNoise, p * 0.05 + wd).r * 0.56 + texture2D(uNoise, p * 0.14 - wd * 1.4).g * 0.28 + texture2D(uNoise, p * 0.42 + wd * 2.0).b * 0.16;
          float b = texture2D(uNoise, (p + sd) * 0.05 + wd).r * 0.56 + texture2D(uNoise, (p + sd) * 0.14 - wd * 1.4).g * 0.28 + texture2D(uNoise, p * 0.42 + wd * 2.0).b * 0.16;
          float th = 0.68 - uCloud * 0.36; float cov = smoothstep(th, th + 0.14, a); float lit = clamp(0.62 + (a - b) * 5.0 - (a - th) * 1.4, 0.0, 1.0);
          vec3 cc = mix(uCD, uCL, lit) + uSunC * pow(max(s, 0.0), 12.0) * 0.3 * uGlow; c = mix(c, min(cc, vec3(1.0)), cov * smoothstep(0.015, 0.16, d.y) * 0.92);
        }
        c += (hs(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 160.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -20; world.add(sky);

  // --- Ferne Berge ---------------------------------------------------------------
  const matFar = new THREE.ShaderMaterial({
    uniforms: { ...U, uHaze: { value: 0.5 } }, vertexColors: true, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 aF; varying vec3 vC; varying vec3 vN; varying vec3 vP; varying vec2 vF; void main(){ vC = color; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz - cameraPosition; vF = aF; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `uniform vec3 uSunL; uniform vec3 uAmb; uniform float uTime; varying vec3 vC; varying vec3 vN; varying vec3 vP; varying vec2 vF; ${WORLD_SKY_GLSL}
      void main(){ vec3 n = normalize(vN); if (n.y < 0.0) n = -n; float df = max(dot(n, uSunD), 0.0); vec3 c = vC * (uAmb * 0.62 + uSunL * df * 0.75);
        float lava = max(0.0, -vF.x); vec3 d = normalize(vP); vec3 sk = skyBase(vec3(d.x, max(d.y, 0.0), d.z)); c = mix(c, sk, clamp(vF.y, 0.0, 1.0)); c += vec3(1.0, 0.33, 0.05) * lava * (0.8 + 0.2 * sin(uTime * 2.0 + vP.y * 0.03)); gl_FragColor = vec4(min(c, vec3(1.0)), 1.0); }`,
  });
  const farGroup = new THREE.Group(); world.add(farGroup);
  function gridMesh(nx, ny, fn) {
    const pos = []; const col = []; const f = []; const idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const r = fn(i / nx, j / ny); pos.push(...r.p); col.push(...r.c); f.push(r.lava ? -r.lava : r.f0 || 0, r.haze); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(f, 2)); g.setIndex(idx); g.computeVertexNormals();
    // flache Facetten wirken hier kräftiger
    const ng = g.toNonIndexed(); ng.computeVertexNormals(); g.dispose();
    const m = new THREE.Mesh(ng, matFar); m.frustumCulled = false; return m;
  }
  const mixC = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  for (const b of SC.backdrop || []) {
    const c1 = srgb(b.c); const c2 = srgb(b.c2 || b.c); const white = [0.96, 0.97, 1]; const fs = (0.44 + b.rough * 0.2) / 1000;
    const m = gridMesh(300, 22, (u, v) => {
      const a = u * Math.PI * 2; const cx = Math.cos(a); const cz = Math.sin(a); const r = b.r * (1 + v * 0.62); const wob = noise(cx * 9 + b.seed, cz * 9 + v * 3) * 90; const x = cx * (r + wob); const z = cz * (r + wob);
      const rd = ridged(x * fs + b.seed, z * fs + b.seed * 1.7); const env = smooth(0, 0.5, v) * (1 - smooth(0.86, 1, v) * 0.35); const big = 0.62 + noise(cx * 2.3 + b.seed, cz * 2.3) * 0.75;
      const h = b.h * env * Math.max(0.05, (Math.pow(rd, 1.15) * 1.25 + (ridged(x * fs * 2.3 + 7, z * fs * 2.3) - 0.45) * 0.28 * b.rough) * big + 0.04) * 1.25; const hn = h / b.h;
      let c = mixC(c1, c2, clamp(noise(x * 0.006, z * 0.006) + 0.45, 0, 1)); if (b.snow) c = mixC(c, white, smooth(b.snow - 0.06, b.snow + 0.07, hn + noise(x * 0.012, z * 0.012) * 0.16));
      return { p: [x, h - 70, z], c, haze: clamp(b.haze * 0.8 + (1 - smooth(0, 0.42, hn)) * 0.55, 0, 1) };
    });
    m.renderOrder = -10 - b.r / 1000; farGroup.add(m);
  }
  // Ein grosser Berg, der langsam näher kommt
  let hero = null;
  if (SC.hero) {
    const h = SC.hero; const c1 = srgb(h.c); const c2 = srgb(h.c2); const white = [0.97, 0.98, 1];
    const prof = {
      fuji: (r) => Math.pow(Math.max(0, 1 - r), 1.75) * 1.05 - (r < 0.07 ? (0.07 - r) * 1.4 : 0),
      kili: (r) => (r < 0.16 ? 0.93 + 0.04 * Math.sin(r * 30) : 0.95 * Math.pow(Math.max(0, 1 - (r - 0.16) / 0.84), 1.35)),
      volcano: (r) => Math.pow(Math.max(0, 1 - r), 1.35) * 1.1 - (r < 0.1 ? (0.1 - r) * 3.2 : 0),
      everest: (r) => Math.pow(Math.max(0, 1 - r), 1.12),
      amiata: (r) => Math.pow(Math.max(0, 1 - r * r), 2.1),
    }[h.kind];
    const mesh = gridMesh(72, 34, (u, v) => {
      const a = u * Math.PI * 2; const r = Math.pow(v, 1.25); const cx = Math.cos(a); const cz = Math.sin(a);
      const rough = h.kind === 'everest' ? 0.46 : h.kind === 'volcano' ? 0.12 : 0.05; const rd = ridged(cx * r * 3.4 + 4, cz * r * 3.4 + 9);
      let y = prof(r) + (rd - 0.5) * rough * Math.min(1, r * 5) * (1 - r * 0.6) + fbm(cx * r * 9, cz * r * 9, 3) * 0.05 * r; const gully = Math.abs(Math.sin(a * 11 + noise(cx * 3, cz * 3) * 4)) * 0.03 * smooth(0.05, 0.3, r) * (1 - r); if (h.kind !== 'everest') y -= gully;
      const line = 1 - h.snow + noise(cx * 6 + 5, cz * 6) * 0.13 - gully * 3; let c = mixC(c1, c2, clamp(rd, 0, 1)); if (h.snow > 0) c = mixC(c, white, smooth(line - 0.03, line + 0.04, y + (h.kind === 'everest' ? rd * 0.1 : 0)));
      let lava = 0; if (h.kind === 'volcano') { const st = Math.pow(Math.max(0, Math.cos(a * 2.5 + noise(r * 5, 2) * 1.6 + 0.7)), 26) + Math.pow(Math.max(0, Math.cos(a * 1.5 + noise(r * 6, 7) * 1.4 + 2.2)), 40); lava = st * smooth(0.95, 0.2, r) * 1.1 + (r < 0.1 ? 1.2 : 0); }
      return { p: [cx * r * h.w * 0.5, y * h.h - 60, cz * r * h.w * 0.5], c, haze: clamp((h.kind === 'volcano' ? 0.12 : 0.2) + (1 - y) * 0.42 + smooth(0.7, 1, r) * 0.55, 0, 1), lava };
    });
    mesh.renderOrder = -8; hero = { ...h, mesh, fx: [] }; farGroup.add(mesh);
  }

  // ===========================================================================
  // Partikel
  // ===========================================================================
  // Wetter: Kasten um die Kamera, Teilchen laufen endlos durch
  const WEATHER = {
    snow: { n: 900, box: [46, 24, 60], vel: [-0.6, -1.7, 2], size: 0.075, c: ['#ffffff', '#eaf2ff'], spin: 0, sway: 0.7 },
    storm: { n: 2400, box: [40, 20, 46], vel: [-9, -3.4, 7], size: 0.085, c: ['#ffffff', '#e6eef8'], spin: 0, sway: 0.5 },
    petals: { n: 520, box: [36, 14, 52], vel: [-1.0, -0.75, 1.2], size: 0.13, c: ['#ffd6e4', '#ffb0cb', '#fff1f6'], spin: 2.2, sway: 1.1 },
    petalsR: { n: 220, box: [36, 14, 52], vel: [-0.8, -0.8, 1.2], size: 0.13, c: ['#ff6b7a', '#ff9fc0', '#d63550'], spin: 2.2, sway: 1.1 },
    confetti: { n: 460, box: [22, 13, 40], vel: [-0.5, -1.1, 0.9], size: 0.13, c: ['#f2c200', '#e5384a', '#3f7fd6', '#ffffff', '#2fbf71', '#ff8a3d'], spin: 3, sway: 1.2 },
    leaf: { n: 160, box: [30, 14, 46], vel: [-0.6, -0.8, 0.8], size: 0.13, c: ['#a8c95a', '#d3dd7e'], spin: 2.4, sway: 1.2 },
    leaves: { n: 300, box: [36, 15, 52], vel: [-1.3, -1.0, 1.4], size: 0.2, c: ['#e2421f', '#ff8c2e', '#ffcf4a', '#b8281a'], spin: 2.6, sway: 1.4 },
    leavesG: { n: 320, box: [36, 15, 52], vel: [-1.2, -0.95, 1.3], size: 0.16, c: ['#ffd84a', '#ffb62e', '#fff08a'], spin: 2.8, sway: 1.4 },
    dust: { n: 260, box: [40, 9, 56], vel: [-1.6, 0.05, 2.0], size: 0.05, c: ['#ffe9c0', '#ffd79a'], spin: 0, sway: 0.9, add: 0.5 },
    pollen: { n: 260, box: [36, 9, 50], vel: [-0.3, 0.06, 0.4], size: 0.05, c: ['#fff3c4', '#ffe08a'], spin: 0, sway: 1.2, add: 0.7 },
    firefly: { n: 150, box: [36, 7, 50], vel: [-0.1, 0.05, 0.1], size: 0.085, c: ['#ffd86b', '#ffb74a', '#fff0a8'], spin: 0, sway: 1.7, add: 1, blink: 1 },
    embers: { n: 420, box: [40, 18, 54], vel: [-1.0, 1.3, 1.6], size: 0.07, c: ['#ff7a1f', '#ffb52e', '#ff4a12'], spin: 0, sway: 1.3, add: 1, blink: 1 },
    mist: { n: 46, box: [80, 12, 110], vel: [-1.0, 0.0, 1.0], size: 15, c: ['#ffffff'], spin: 0, sway: 1, alpha: 0.085 },
  };
  const matWeather = (add) => new THREE.ShaderMaterial({
    uniforms: { ...U, uBox: { value: v3(1, 1, 1) }, uOff: { value: v3() }, uSpin: { value: 0 }, uSway: { value: 1 }, uAmt: { value: 0 }, uAlpha: { value: 0.95 }, uBlink: { value: 0 }, uLit: { value: 1 } },
    transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, vertexColors: true,
    vertexShader: `attribute vec4 aS; uniform vec3 uBox; uniform vec3 uOff; uniform float uTime; uniform float uPx; uniform float uSway; uniform float uAmt; varying vec3 vC; varying float vA; varying float vR; varying float vB;
      void main(){ vec3 p = position * uBox + uOff; p.x += sin(uTime * (0.7 + aS.x) + aS.y * 6.28) * uSway * 0.6; p.y += sin(uTime * (0.9 + aS.y) + aS.x * 6.28) * uSway * 0.25; p = mod(p, uBox) - uBox * 0.5; vec4 mv = viewMatrix * vec4(p + cameraPosition, 1.0);
        float ds = -mv.z; gl_PointSize = clamp(aS.z * uPx / max(ds, 0.6), 1.0, 420.0); gl_Position = projectionMatrix * mv; vC = color; vR = aS.w * 6.28 + uTime * (aS.x * 2.0 - 1.0) * 2.5; vB = aS.y; vA = (aS.x < uAmt ? 1.0 : 0.0) * smoothstep(0.5, 1.6, ds) * (1.0 - smoothstep(uBox.z * 0.36, uBox.z * 0.5, length(p))); }`,
    fragmentShader: `uniform float uSpin; uniform float uAlpha; uniform float uBlink; uniform float uTime; uniform float uLit; varying vec3 vC; varying float vA; varying float vR; varying float vB;
      void main(){ vec2 q = gl_PointCoord - 0.5; float a; if (uSpin > 0.0) { float s = sin(vR); float c = cos(vR); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c); q.y /= (0.35 + 0.65 * abs(sin(vR * 1.7 + vB * 9.0))); a = 1.0 - smoothstep(0.19, 0.24, length(q * vec2(1.0, 0.62) + vec2(0.0, 0.05))); } else a = 1.0 - smoothstep(0.06, 0.5, length(q));
        a *= vA * uAlpha; if (uBlink > 0.0) a *= 0.45 + 0.55 * sin(uTime * (2.0 + vB * 5.0) + vB * 40.0); if (a < 0.01) discard; gl_FragColor = vec4(vC * uLit, a); }`,
  });
  const weathers = (SC.weather || []).map((w, k) => {
    const d = WEATHER[w.kind]; const n = Math.round(d.n * (0.4 + Q.dens * 0.6)); const r = kit.rng(k * 77 + 5); const p = []; const c = []; const s = [];
    for (let i = 0; i < n; i++) { p.push(r(), r(), r()); const q = srgb(d.c[Math.floor(r() * d.c.length)]); c.push(...q); s.push(r(), r(), d.size * (0.6 + r() * 0.8), r()); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 4));
    const m = matWeather(Boolean(d.add)); m.uniforms.uBox.value.set(...d.box); m.uniforms.uSpin.value = d.spin; m.uniforms.uSway.value = d.sway; m.uniforms.uAlpha.value = d.alpha || (d.add ? d.add : 0.95); m.uniforms.uBlink.value = d.blink || 0;
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 20; pts.visible = false; world.add(pts); return { ...w, d, pts, off: [0, 0, 0] };
  });

  // Quellen: Geysir, Rauch, Feuer, Gischt …
  function emitter(o) {
    const n = Math.round(o.n * (0.5 + Q.dens * 0.5)); const r = kit.rng(o.seed || 3); const p = []; const s = [];
    for (let i = 0; i < n; i++) { const a = r() * 6.283; const e = Math.sqrt(r()); p.push(Math.cos(a) * e, r(), Math.sin(a) * e); s.push(r(), r(), r(), r()); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 4));
    const m = new THREE.ShaderMaterial({
      uniforms: { ...U, uLife: { value: o.life }, uUp: { value: o.up }, uSpread: { value: o.spread }, uBase: { value: o.base || 0.2 }, uGrav: { value: o.grav || 0 }, uDrift: { value: v3(...(o.drift || [0, 0, 0])) }, uS0: { value: o.s0 }, uS1: { value: o.s1 }, uC0: { value: v3(...srgb(o.c0)) }, uC1: { value: v3(...srgb(o.c1 || o.c0)) }, uK: { value: o.k === undefined ? 1 : o.k }, uA: { value: o.alpha || 0.6 }, uLitK: { value: o.lit || 0 } },
      transparent: true, depthWrite: false, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aS; uniform float uTime; uniform float uLife; uniform float uUp; uniform float uSpread; uniform float uBase; uniform float uGrav; uniform vec3 uDrift; uniform float uS0; uniform float uS1; uniform float uPx; uniform float uK; varying float vT; varying float vS;
        void main(){ float t = fract(aS.x + uTime / uLife * (0.8 + aS.y * 0.4)); float q = t * uLife; vec3 p = vec3(position.x * uBase, 0.0, position.z * uBase); p += vec3(position.x * uSpread, uUp * (0.55 + 0.45 * aS.z) * uK, position.z * uSpread) * q; p.y -= 0.5 * uGrav * q * q; p += uDrift * q * q * 0.5; vT = t; vS = aS.w; if (p.y < -0.3) vT = 1.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(mix(uS0, uS1, t) * uPx / max(-mv.z, 0.5), 1.0, 380.0) * step(0.01, uK); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uC0; uniform vec3 uC1; uniform float uA; uniform float uK; uniform float uLitK; uniform vec3 uSunL; uniform vec3 uAmb; varying float vT; varying float vS; void main(){ float d = length(gl_PointCoord - 0.5); float a = (1.0 - smoothstep(0.12, 0.5, d)) * uA * smoothstep(0.0, 0.08, vT) * (1.0 - smoothstep(0.45, 1.0, vT)) * clamp(uK * 2.0, 0.0, 1.0); if (a < 0.01) discard; vec3 c = mix(uC0, uC1, vT); c = mix(c, c * clamp(uAmb * 0.75 + uSunL * 0.5, 0.0, 1.1), uLitK); gl_FragColor = vec4(c, a); }`,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 15; pts.userData.k = m.uniforms.uK; pts.userData.free = () => { g.dispose(); m.dispose(); }; return pts;
  }
  if (hero && hero.kind === 'volcano') {
    const f = emitter({ n: 420, life: 7, up: 88, spread: 17, base: 14, grav: 26, s0: 13, s1: 6, c0: '#ffe07a', c1: '#ff3a10', add: true, alpha: 0.85, seed: 11 });
    const sm = emitter({ n: 60, life: 26, up: 24, spread: 5, base: 30, grav: -0.2, drift: [3.2, 0, 1], s0: 110, s1: 420, c0: '#6a2f2c', c1: '#2c2430', alpha: 0.34, seed: 12 });
    sm.material.uniforms.uK.value = 1; for (const e of [sm, f]) { e.position.y = hero.h * 0.86; e.renderOrder = -7; hero.mesh.add(e); }
  }

  // ===========================================================================
  // Landschaftsstücke
  // ===========================================================================
  const COLS = [0, 1.6, 3.2, 4.5, 6, 8, 10.5, 13.5, 17, 21.5, 27, 34, 42, 52, 64, 79, 97, 119, 146, 180, 222, 275, 340, 425, 540, 700, 960, 1400];
  const cols = [...COLS.slice(1).reverse().map((x) => -x), ...COLS]; const NC = cols.length;
  const groundIndex = []; for (let j = 0; j < ROWS; j++) for (let i = 0; i < NC - 1; i++) { const a = j * NC + i; if ((i + j) % 2) groundIndex.push(a, a + 1, a + NC, a + 1, a + NC + 1, a + NC); else groundIndex.push(a, a + 1, a + NC + 1, a, a + NC + 1, a + NC); }
  const RC = [-3.2, -2.2, 0, 2.2, 3.2]; const roadIndex = []; for (let j = 0; j < ROWS; j++) for (let i = 0; i < 4; i++) { const a = j * 5 + i; roadIndex.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
  const cc = new Map(); const lin = (hex) => { let c = cc.get(hex); if (!c) { c = kit.rgb(hex); cc.set(hex, c); } return c; };

  function groundColor(B, u, d, s, y, h0, slope, W, out) {
    const g = B.g; const nz = noise(u * 0.021 + 5, s * 0.021) + 0.5; const n2 = noise(u * 0.09, s * 0.09);
    let c = mixC(lin(g.a), lin(g.b), clamp(nz + n2 * 0.3, 0, 1));
    if (g.fields && d > 14 && d < 420) { const q = Math.floor((u + noise(s * 0.01, 1) * 24) / 58) * 7 + Math.floor((s + u * 0.35) / 92) * 13; const f = lin(g.fields[((q % g.fields.length) + g.fields.length) % g.fields.length]); const st = 0.88 + 0.12 * Math.sin(u * 1.4 + s * 0.2); c = mixC(c, [f[0] * st, f[1] * st, f[2] * st], smooth(14, 24, d) * 0.85); }
    if (g.patch) c = mixC(c, lin(g.patch), smooth(0.12, 0.4, fbm(u * 0.045, s * 0.045)) * 0.75);
    {
      const rk = smooth(0.62, 1.05, slope + n2 * 0.25); if (rk > 0) { const r = lin(g.riser && slope > 0.9 ? g.riser : g.rock); const v = 0.86 + nz * 0.28; c = mixC(c, [r[0] * v, r[1] * v, r[2] * v], rk); }
    }
    if (g.snow) c = mixC(c, [0.9, 0.93, 1], smooth(g.snow[0] - g.snow[1] * 0.5, g.snow[0] + g.snow[1] * 0.5, y - h0 + n2 * 40) * (1 - smooth(1.1, 1.9, slope)));
    if (g.snowAll) { const rk = smooth(1.0, 1.7, slope); c = mixC(mixC(lin(g.a), lin(g.b), nz), lin(g.rock), rk); }
    if (W !== null && g.sand) c = mixC(c, lin(g.sand), 1 - smooth(0.5, 2.6, y - W + n2));
    c = mixC(lin(g.near), c, smooth(3.6, 7.5 + n2 * 2, d));
    out[0] = c[0]; out[1] = c[1]; out[2] = c[2];
  }

  // Leistungszone am Strassenrand: harte Abschnitte leuchten in Zonenfarbe
  const zoneCol = [[0.75, null], [0.9, '#2fbf71'], [1.05, '#f2c200'], [1.2, '#ff8a3d'], [9, '#e5484d']];
  const segInfo = []; { let t = 0; for (const sg of ride.segments) { segInfo.push({ t0: t, t1: t + sg.duration, sg, s0: sAtT(t), s1: sAtT(t + sg.duration), p: sg.kind === 'ramp' ? 0 : sg.from }); t += sg.duration; } }
  function zoneAtS(s, out) {
    out[0] = out[1] = out[2] = out[3] = 0;
    for (const q of segInfo) if (s >= q.s0 && s < q.s1) { const z = zoneCol.find(([lim]) => q.p < lim); if (z && z[1]) { const c = lin(z[1]); out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; out[3] = 1; } return; }
  }

  const SMALL = /^(grass|poppy|wheat|lavender|flowers|lupine|rice|reed|maize|butterLamp|puffin)/;
  const NEAR_D = { vine: 13, tea: 12, maize: 20, bamboo: 14, flamingo: 30, poppy: 16, wheat: 14, rice: 12, lavender: 14 };
  const ANIMAL = /S$|^(sheep|horse|yak|llama|moose|bear|flamingo|puffin)/;
  const chunks = new Map();
  const tmpM = new THREE.Matrix4(); const tmpQ = new THREE.Quaternion(); const tmpE = new THREE.Euler(0, 0, 0, 'YXZ'); const tmpP = v3(); const tmpS = v3(); const tmpC = new THREE.Color();

  function instanced(kind, level, list, z0) {
    const g = kit.geometry(kind, level); const m = new THREE.InstancedMesh(g, matProp, list.length);
    let tint = false;
    list.forEach((o, i) => { tmpE.set(o.pitch || 0, o.yaw, 0); tmpQ.setFromEuler(tmpE); tmpP.set(o.x, o.y, o.z + z0); tmpS.setScalar(o.s); tmpM.compose(tmpP, tmpQ, tmpS); m.setMatrixAt(i, tmpM); if (o.c) tint = true; });
    if (tint) list.forEach((o, i) => { tmpC.setRGB(...(o.c || [1, 1, 1])); m.setColorAt(i, tmpC); });
    m.computeBoundingSphere(); m.receiveShadow = true; return m;
  }

  function buildChunk(i) {
    const s0 = i * CH; const group = new THREE.Group(); group.position.z = -s0; const parts = []; const own = [];
    const r = kit.rng(seedN * 13 + (i + 500) * 7919);
    // Gelände (mit je einer Reihe Rand für die Normalen)
    const yy = new Float32Array((ROWS + 3) * NC); const meta = [];
    for (let j = -1; j <= ROWS + 1; j++) { const s = s0 + j * 4; const f = frame(s); const m = mixAt(s); const h0 = H(s); const gap = gapAt(s); meta.push({ s, f, m, h0, gap, x: X(s), W: waterAt(s, m) }); for (let k = 0; k < NC; k++) yy[(j + 1) * NC + k] = terrainH(cols[k], s, f.n, h0, m, gap); }
    const nv = (ROWS + 1) * NC; const pos = new Float32Array(nv * 3); const nor = new Float32Array(nv * 3); const col = new Float32Array(nv * 3); const spc = new Float32Array(nv * 4); const ca = [0, 0, 0]; const cb = [0, 0, 0];
    for (let j = 0; j <= ROWS; j++) {
      const q = meta[j + 1]; const [A, B, w] = q.m; const la = lerp(A.g.lava || 0, B.g.lava || 0, w); const bandK = lerp(A.g.bands ? 1 : 0, B.g.bands ? 1 : 0, w);
      for (let k = 0; k < NC; k++) {
        const v = j * NC + k; const y = yy[(j + 1) * NC + k]; const k0 = Math.max(0, k - 1); const k1 = Math.min(NC - 1, k + 1);
        const hu = (yy[(j + 1) * NC + k1] - yy[(j + 1) * NC + k0]) / (cols[k1] - cols[k0]); const hs = (yy[(j + 2) * NC + k] - yy[j * NC + k]) / 8;
        let nx = -hu; let nz = hs - hu * q.f.d; const l = 1 / Math.sqrt(nx * nx + 1 + nz * nz); nx *= l; nz *= l;
        pos[v * 3] = q.x + cols[k]; pos[v * 3 + 1] = y; pos[v * 3 + 2] = -j * 4; nor[v * 3] = nx; nor[v * 3 + 1] = l; nor[v * 3 + 2] = nz;
        const d = Math.abs(cols[k]) / q.f.n; const slope = Math.sqrt(1 / (l * l) - 1);
        groundColor(A, cols[k], d, q.s, y, q.h0, slope, waterLevel(A, q.s), ca); if (w > 0.001) { groundColor(B, cols[k], d, q.s, y, q.h0, slope, waterLevel(B, q.s), cb); for (let c = 0; c < 3; c++) ca[c] = lerp(ca[c], cb[c], w); }
        col[v * 3] = ca[0]; col[v * 3 + 1] = ca[1]; col[v * 3 + 2] = ca[2]; const Sa = cols[k] < 0 ? A.L : A.R; const Sb = cols[k] < 0 ? B.L : B.R; const tr = lerp(Sa.step ? 1 : 0, Sb.step ? 1 : 0, w); spc[v * 4] = la * smooth(7, 20, d); spc[v * 4 + 1] = tr * smooth(8, 11, d) * (1 - smooth(300, 420, d)) * smooth(0.18, 0.42, slope); spc[v * 4 + 2] = y - q.h0; spc[v * 4 + 3] = bandK * smooth(10, 32, d) * smooth(0.12, 0.42, slope);
      }
    }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSp', new THREE.BufferAttribute(spc, 4)); g.setIndex(groundIndex); g.computeBoundingSphere();
    const gm = new THREE.Mesh(g, matGround); gm.receiveShadow = true; group.add(gm); own.push(g);

    // Strasse
    const rp = []; const rn = []; const rc = []; const ra = []; const rz = []; const zc = [0, 0, 0, 0];
    for (let j = 0; j <= ROWS; j++) {
      const q = meta[j + 1]; const [A, B, w] = q.m; let kd = lerp(ROADKIND[A.road || 'asphalt'], ROADKIND[B.road || 'asphalt'], smooth(0.4, 0.6, w)); const br = bridges.find((b) => q.s > b.a + 4 && q.s < b.b - 4); if (br && br.kind !== 'arch') kd = 4;
      const c = mixC(lin(A.g.near), lin(B.g.near), w); zoneAtS(q.s, zc); const sl = slopeAt(q.s); const nl = 1 / Math.sqrt(1 + sl * sl);
      for (const l of RC) { rp.push(q.x + l / q.f.n, q.h0 + 0.05 - Math.abs(l) * 0.014, -j * 4 + (l * q.f.d) / q.f.n); rn.push((-q.f.d / q.f.n) * sl * nl * 0 + l * 0.02, nl, sl * nl); rc.push(...c); ra.push(l, q.s % 9000, kd); rz.push(...zc); }
    }
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(rn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(ra, 3)); g.setAttribute('aZone', new THREE.Float32BufferAttribute(rz, 4)); g.setIndex(roadIndex); g.computeBoundingSphere();
    const rm = new THREE.Mesh(g, matRoad); rm.receiveShadow = true; group.add(rm); own.push(g);

    // Wasser
    if (meta.some((q) => q.W !== null)) {
      const wp = []; const wd = []; const wi = []; const wc = SC.sea ? [-4200, ...cols, 4200] : cols; const M = wc.length;
      for (let j = 0; j <= ROWS; j += 2) { const q = meta[j + 1]; const W = q.W === null ? q.h0 - 30 : q.W; for (let k = 0; k < M; k++) { const kk = SC.sea ? clamp(k - 1, 0, NC - 1) : k; wp.push(q.x + wc[k], W, -j * 4); wd.push(W - yy[(j + 1) * NC + kk]); } }
      for (let j = 0; j < ROWS / 2; j++) for (let k = 0; k < M - 1; k++) { const a = j * M + k; if (Math.max(wd[a], wd[a + 1], wd[a + M], wd[a + M + 1]) < -0.4) continue; wi.push(a, a + 1, a + M, a + 1, a + M + 1, a + M); }
      if (wi.length) { g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); g.setAttribute('aDepth', new THREE.Float32BufferAttribute(wd, 1)); g.setIndex(wi); g.computeBoundingSphere(); const wm = new THREE.Mesh(g, matWater); wm.renderOrder = 5; group.add(wm); own.push(g); }
    }

    // Objekte
    const lists = new Map();
    const put = (kind, vis, near, o) => { const key = `${kind}|${vis}|${near ? 1 : 0}`; let l = lists.get(key); if (!l) { l = { kind, vis, near, list: [] }; lists.set(key, l); } l.list.push(o); };
    const visOf = (kind, v) => v || (SMALL.test(kind) ? 150 + Q.dens * 60 : ANIMAL.test(kind) ? 480 : kind === 'vine' || kind === 'tea' || kind === 'railBed' ? 420 : 1e9);
    const place = (kind, o, s, x, extra) => {
      const f = frame(s); const y0 = groundY(x, s); let y = y0; const sc = o.s ? lerp(o.s[0], o.s[1], r()) : 1;
      if (o.gap) { const e = 3 * sc; y = Math.min(y, groundY(x - e, s), groundY(x + e, s), groundY(x, s + e), groundY(x, s - e)); }
      const W = waterAt(s); const wet = W !== null && y0 < W + 0.25; if (Boolean(o.water) !== wet && !(o.water && o.d0 === undefined)) return; if (o.water) y = W;
      if (!o.water && !extra) { const sl = Math.abs(groundY(x + 1.5, s) - groundY(x - 1.5, s)) / 3; if (sl > (o.slope || (o.gap ? 0.6 : 1.0))) return; y -= sl * sc * (/^rock/.test(kind) ? 0.75 : 0.4); }
      let yaw = r() * 6.283; let pitch = 0; if (o.yaw) { yaw = f.yaw + (o.yaw === 'road90' ? Math.PI / 2 : 0) + (r() - 0.5) * (o.yj || 0) * 2; if (o.yaw === 'road' && !extra && x > X(s) && o.gap) yaw += Math.PI; }
      if (extra) { yaw = o.yaw || extra.long ? f.yaw + (o.yaw === 'road90' ? Math.PI / 2 : 0) : yaw; if (o.flip && extra.l > 0) yaw += Math.PI; if (extra.long) { const e = extra.long / 2; const x1 = X(s + e) + extra.l; const x2 = X(s - e) + extra.l; const ya = groundY(x1, s + e); const yb = groundY(x2, s - e); pitch = Math.atan2(ya - yb, extra.long); y = (ya + yb) / 2; } }
      let c = null; if (/^(cypress|olive|oak|sakura|maple|birch|spruce|larch|jungle|palm|acacia|bush|rhodo|bamboo|grass|umbrella|rock|tea|vine)/.test(kind)) { const b = 0.84 + r() * 0.32; const h = (r() - 0.5) * 0.14; c = [b * (1 + h), b, b * (1 - h)]; } if (o.tint) c = lin(o.tint).map((v) => v * 1.6);
      const d = Math.abs(x - X(s)) / f.n; put(kind, visOf(kind, o.vis), d < (NEAR_D[kind] || 38), { x, y: y + (o.y || 0) * sc, z: -s, yaw, pitch, s: sc, c });
    };
    const cleared = (s, l) => marks.some((q) => q.a.clear && Math.abs(q.s - s) < q.a.clear && (q.a.d === 0 || (q.a.d < 0) === (l < 0)) && Math.abs(l) > 5.2);   // Platz für Wahrzeichen
    const inBiome = (s) => { const m = mixAt(s); return m[2] < 0.5 ? m[0] : m[1]; };
    const taken = [];
    const B0 = inBiome(s0 + CH / 2); const set = new Set([inBiome(s0 + 1), B0, inBiome(s0 + CH - 1)]);
    for (const B of set) {
      for (const o of B.rows || []) {
        const long = o.every <= 8 && /^(vine|tea|rail|wallStone|incaWall|guardRail|siepe|mura$)/.test(o.kind) ? o.every : 0;
        for (let k = Math.ceil((s0 - (o.off || 0)) / o.every); k * o.every + (o.off || 0) < s0 + CH; k++) {
          const s1 = k * o.every + (o.off || 0); if (inBiome(s1) !== B) continue;
          for (const l0 of o.at) { if (cleared(s1, l0)) continue; const s = s1 + (o.jit ? (r() - 0.5) * 2 * o.jit : 0); const l = l0 + (o.jit ? (r() - 0.5) * o.jit * 0.5 : 0); if (tunnelAt(s, 4) || (Math.abs(l) > 5.6 && gapAt(s) > 0.02) || (gapAt(s) > 0.02 && !/^(guardRail)/.test(o.kind)) || (/^(guardRail|railStone)/.test(o.kind) && bridges.some((b) => b.kind !== 'arch' && s > b.a - 4 && s < b.b + 4))) continue; const n = frame(s).n; const x = X(s) + l * n; if (gapAt(s) > 0.02) { const f = frame(s); put(o.kind, 1e9, true, { x: X(s) + l / f.n, y: H(s) - 0.05, z: -s + (l * f.d) / f.n, yaw: f.yaw, pitch: Math.atan(slopeAt(s)), s: 1 }); } else if (o.abs !== undefined) { const f = frame(s); put(o.kind, 1e9, true, { x, y: waterAt(s) + o.abs - 0.35, z: -s, yaw: f.yaw, s: 1 }); } else place(o.kind, { ...o, water: false, slope: 9 }, s, x, { long, l: l * n }); }
        }
      }
      for (const o of B.scatter || []) {
        const dens = SMALL.test(o.kind) ? Q.dens * (/^(grass|rice)/.test(o.kind) ? 5 : 2.4) : 1; const want = (o.n * CH / 100) * dens; let n = Math.floor(want) + (r() < want % 1 ? 1 : 0);
        for (; n > 0; n--) {
          const s = s0 + r() * CH; if (inBiome(s) !== B) continue; const side = o.side || (r() < 0.5 ? -1 : 1); const d = o.d0 + (o.d1 - o.d0) * Math.pow(r(), 1.45); if (tunnelAt(s, 8) && d < 16) continue; if (o.gap && d < 70 && cleared(s, side * d)) continue; if (gapAt(s) > 0.02 && d < 60 && !o.water) continue; if (!SMALL.test(o.kind) && falls.some((q) => q.side === side && d > q.d - 14 && s > q.s - q.w - 26 && s < q.s + q.w * 0.6 + 5)) continue;
          const x = X(s) + side * d * frame(s).n; if (o.gap) { if (taken.some((t) => (t[0] - x) ** 2 + (t[1] - s) ** 2 < ((o.gap + t[2]) * 0.62) ** 2) || s - s0 < 3 || s0 + CH - s < 3) continue; taken.push([x, s, o.gap]); }
          place(o.kind, o, s, x);
        }
      }
    }
    for (const l of lists.values()) {
      const m = instanced(l.kind, l.near && i * CH < curS + 130 ? 0 : 1, l.list, s0); group.add(m); parts.push({ m, kind: l.kind, vis: l.vis, near: l.near, lvl: -1, small: SMALL.test(l.kind) });
    }
    buildTunnel(s0, group, own); buildBridge(s0, group, own, parts);
    world.add(group);
    const c = { i, s0, group, parts, own }; chunks.set(i, c); updateChunk(c); return c;
  }
  let curS = 0;
  function updateChunk(c) {
    const d = c.s0 > curS ? c.s0 - curS : Math.max(0, curS - c.s0 - CH);
    for (const p of c.parts) {
      const vis = d < p.vis; p.m.visible = vis; if (!vis) continue; const lvl = p.near && d < 105 ? 0 : 1; if (lvl !== p.lvl) { p.m.geometry = kit.geometry(p.kind, lvl); p.lvl = lvl; }
      p.m.castShadow = Q.shadow > 0 && d < 62 && !p.small;
    }
  }
  function dropChunk(c) { world.remove(c.group); for (const g of c.own) g.dispose(); for (const p of c.parts) p.m.dispose(); chunks.delete(c.i); }

  // Eistunnel: Röhre, die von innen leuchtet
  const matIce = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }); matIce.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.fragmentShader = `uniform sampler2D uNoise; uniform float uTime;\n${sh.fragmentShader}`.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * (0.42 + 0.12 * sin(uTime * 0.7 + vFogDepth * 0.12));'); }; matIce.customProgramCacheKey = () => 'ice';
  function buildTunnel(s0, group, own) {
    for (const t of tunnels) {
      if (s0 + CH < t.a || s0 > t.b) continue; const p = []; const c = []; const idx = []; const NA = 14; let rows = 0; const cA = lin('#0e6fb8'); const cB = lin('#9fe4ff');
      for (let j = 0; j <= ROWS; j++) {
        const s = s0 + j * 4; if (s < t.a - 1 || s > t.b + 3) continue; const f = frame(s); const x0 = X(s); const y0 = H(s);
        for (let k = 0; k <= NA; k++) { const a = (k / NA) * Math.PI; const e = Math.min(1, Math.min(s - t.a, t.b - s) / 20 + 0.0); const q = 6.6 + noise(k * 0.6 + 3, s * 0.09) * 2.6 + (1 - Math.max(0, e)) * 1.4; const l = Math.cos(a) * q * 1.05; const y = Math.sin(a) * q * 0.98 - 0.3; p.push(x0 + l / f.n, y0 + y, -(s - s0) + (l * f.d) / f.n); const n = clamp(noise(k * 0.9, s * 0.13) + 0.45, 0, 1); c.push(...mixC(cA, cB, n)); } rows++;
      }
      // Aussenschale
      const base = p.length / 3; let outer = 0;
      for (let j = 0; j <= ROWS; j++) { const s = s0 + j * 4; if (s < t.a - 1 || s > t.b + 3) continue; const f = frame(s); const x0 = X(s); const y0 = H(s); for (let k = 0; k <= NA; k++) { const a = (k / NA) * Math.PI; const q = 10.5 + noise(k * 0.7 + 9, s * 0.07) * 4; const l = Math.cos(a) * q * 1.3; p.push(x0 + l / f.n, y0 + Math.sin(a) * q * 1.05 - 0.5, -(s - s0) + (l * f.d) / f.n); c.push(0.62, 0.8, 0.95); } outer++; }
      for (const [b, n] of [[0, rows], [base, outer]]) for (let j = 0; j < n - 1; j++) for (let k = 0; k < NA; k++) { const a = b + j * (NA + 1) + k; idx.push(a, a + 1, a + NA + 1, a + 1, a + NA + 2, a + NA + 1); }
      // Stirnseiten
      const cap = (j) => { for (let k = 0; k < NA; k++) { const a = j * (NA + 1) + k; const b = base + j * (NA + 1) + k; idx.push(a, a + 1, b, a + 1, b + 1, b); } };
      if (s0 <= t.a && s0 + CH > t.a) cap(0); if (s0 + CH >= t.b && s0 < t.b) cap(rows - 1);
      if (idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, matIce); group.add(m); own.push(g); }
    }
  }
  // Brücken: Bogen über das Meer, Hängebrücke, überdachte Holzbrücke
  function buildBridge(s0, group, own, parts) {
    for (const b of bridges) {
      if (s0 + CH < b.a || s0 > b.b) continue; const g = new kit.Geo(); const len = b.b - b.a;
      const P = (s, l, y) => { const f = frame(s); return [X(s) + l / f.n, H(s) + y, -(s - s0) + (l * f.d) / f.n]; };
      if (b.kind === 'covered') { const list = []; for (let s = b.a + 6; s < b.b - 4; s += 8) if (s >= s0 && s < s0 + CH) { const f = frame(s); list.push({ x: X(s), y: H(s), z: -s, yaw: f.yaw, pitch: Math.atan(slopeAt(s)), s: 1 }); } if (list.length) { const m = instanced('coveredBridge', 0, list, s0); group.add(m); parts.push({ m, kind: 'coveredBridge', vis: 1e9, near: true, lvl: 0 }); } for (const s of [b.a + 2, b.b - 2]) if (s >= s0 && s < s0 + CH) { const m = instanced('bridgeGable', 0, [{ x: X(s), y: H(s), z: -s, yaw: frame(s).yaw, s: 1 }], s0); group.add(m); parts.push({ m, kind: 'bridgeGable', vis: 1e9, near: true, lvl: 0 }); } }
      for (let s = Math.max(s0, b.a); s < Math.min(s0 + CH, b.b); s += 4) {
        const e = Math.min(s + 4, b.b); const u = (s - b.a) / len; const u2 = (e - b.a) / len;
        if (b.kind === 'arch') {
          for (const q of [-1, 1]) { g.quad(P(s, q * 4.7, 0.02), P(e, q * 4.7, 0.02), P(e, q * 4.7, -1.1), P(s, q * 4.7, -1.1), '#b9bdc0'); g.quad(P(s, q * 3.1, 0.0), P(e, q * 3.1, 0.0), P(e, q * 4.7, 0.02), P(s, q * 4.7, 0.02), '#9da2a6'); g.quad(P(s, q * 4.7, -1.1), P(e, q * 4.7, -1.1), P(e, 0, -1.9), P(s, 0, -1.9), '#8b9094'); }
          if (Math.floor(s / 48) !== Math.floor(e / 48)) { const f = P(s, 0, -1.6); g.box(f[0], f[1] - 60, f[2], 3.4, 60, 2.0, '#a9adb0', { top: '#c3c7c9' }); g.box(f[0], f[1] - 1.6, f[2], 7.4, 1.6, 2.4, '#b3b7ba'); }
        } else if (b.kind === 'rope') {
          const sag = (x) => 6.5 * Math.pow(2 * x - 1, 2) + 1.15; const flags = ['#2a6fd6', '#ffffff', '#e23b34', '#2f9e4f', '#ffcf2e'];
          for (const q of [-1, 1]) { const a = P(s, q * 3.1, Math.min(9, sag(u))); const c = P(e, q * 3.1, Math.min(9, sag(u2))); g.beam(a, c, 0.06, 0.06, 5, '#6d5640'); g.beam(P(s, q * 3.1, 0), a, 0.025, 0.025, 3, '#8a7152'); g.beam(P(s, q * 3.1, 0), P(e, q * 3.1, 0), 0.05, 0.05, 4, '#6d5640'); g.beam(P(s, q * 3.1, 0.6), P(e, q * 3.1, 0.6), 0.025, 0.025, 3, '#8a7152'); if (ride.id === 'welt-nepal') for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4; const m = [lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t)]; g.quad([m[0], m[1], m[2] - 0.32], [m[0], m[1], m[2] + 0.32], [m[0], m[1] - 0.6, m[2] + 0.32], [m[0], m[1] - 0.6, m[2] - 0.32], flags[(Math.floor(s / 4) * 4 + k) % 5], { swayFlat: 0.1 }); } }
        } else g.quad(P(s, -4.8, -0.3), P(e, -4.8, -0.3), P(e, 4.8, -0.3), P(s, 4.8, -0.3), '#5b4636');
      }
      if (b.kind === 'rope') for (const s of [b.a + 1, b.b - 1]) if (s >= s0 && s < s0 + CH) for (const q of [-1, 1]) { const f = P(s, q * 3.5, -1); g.box(f[0], f[1], f[2], 1.0, 9.6, 1.0, '#7d6a52', { top: '#a5907a' }); }
      if (g.p.length) { const q = g.build(); const m = new THREE.Mesh(q, matProp); m.castShadow = Q.shadow > 0; m.receiveShadow = true; group.add(m); own.push(q); }
    }
  }

  // ===========================================================================
  // Fahrer
  // ===========================================================================
  const { makeRider, textSprite, glowTex } = createWorldRiders(THREE, kit, matProp, Q);
  const player = makeRider({ jersey: '#f2c200', trim: '#e5484d', helmet: '#ffffff', frame: '#e5484d', short: '#16202a', rim: '#e5484d' }); world.add(player.root);
  const mate = makeRider({ jersey: ride.companion.jersey, trim: ride.companion.trim, helmet: ride.companion.trim, frame: ride.companion.jersey, name: ride.companion.name, hair: /^(Giulia|Yuki|Ingrid|Amina|Claire)$/.test(ride.companion.name) ? '#3a2418' : null, phase: 1 }); world.add(mate.root);
  const NPC_COL = [['#3d8bfd', '#ffffff'], ['#2fbf71', '#16202a'], ['#b26cf0', '#ffffff'], ['#ff7a59', '#16202a'], ['#ffffff', '#3d8bfd']];
  const npcs = Array.from({ length: Q.npc }, (_, i) => { const c = NPC_COL[i % 5]; const n = makeRider({ jersey: c[0], trim: c[1], helmet: c[1], frame: c[0], phase: i * 1.7, skin: ['#d9a07a', '#a8714c', '#7a4c30', '#e6b896'][i % 4] }); world.add(n.root); return { m: n, ds: 70 + i * 85, f: 0.86 + (i % 3) * 0.05, lane: [0.05, -0.15, 0.2][i % 3], v: 6, cad: 78 + i * 4 }; });

  // ===========================================================================
  // Sammelstücke und Starttore
  // ===========================================================================
  const items = worldItems(ride).map((x) => ({ ...x, s: sAtT(x.t), state: 0, m: null }));
  const itemGlow = { grapes: '#c47df0', barrel: '#ffb45a', sakura: '#ffc2d8', ember: '#ff9a3a', shell: '#ffd0b8', lantern: '#ffc04a', sun: '#ffe07a', maple: '#ff8a4a', elephant: '#ffb84a', bell: '#ffe08a' }[ride.item.kind] || '#ffffff';
  function spawnItem(it) {
    const g = new THREE.Group(); const m = new THREE.Mesh(kit.item(ride.item.kind), matProp); m.scale.setScalar(1.25); const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: itemGlow, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); gl.scale.setScalar(2.1); g.add(gl, m); const f = frame(it.s); g.position.set(X(it.s) + (1.05 * LANE) / f.n, H(it.s) + 1.45, -it.s); world.add(g); it.m = { g, m, gl, k: 0 };
  }
  function freeItem(it) { if (!it.m) return; world.remove(it.m.g); it.m.gl.material.dispose(); it.m = null; }
  const bursts = [];
  function burst(pos, color, n = 26) {
    const p = new Float32Array(n * 3); const v = []; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; const e = Math.random() * 2 - 0.4; v.push([Math.cos(a) * (1.5 + Math.random() * 2), 1.4 + e * 2, Math.sin(a) * (1.5 + Math.random() * 2)]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color, size: 0.42, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.position.copy(pos); m.frustumCulled = false; world.add(m); bursts.push({ m, v, t: 0 });
  }
  // Tor zu Beginn eines harten Abschnitts
  const gates = segInfo.filter((q, i) => q.p >= 0.78 && (i === 0 || segInfo[i - 1].p < q.p - 0.03)).map((q) => ({ s: q.s0, q, m: null, done: false }));
  function spawnGate(gt) {
    const z = zoneCol.find(([lim]) => gt.q.p < lim); const color = (z && z[1]) || '#2fbf71'; const W = Math.round(gt.q.p * route.ftp); const c = document.createElement('canvas'); c.width = 1024; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#0f1c26'; x.fillRect(0, 0, 1024, 160); x.fillStyle = color; x.fillRect(0, 0, 1024, 12); x.fillRect(0, 148, 1024, 12); x.textBaseline = 'middle'; x.fillStyle = '#eef3f5'; x.font = '600 62px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'left'; let label = gt.q.sg.label; while (x.measureText(label).width > 640 && label.length > 4) label = `${label.slice(0, -2)}…`; x.fillText(label, 36, 82); x.fillStyle = color; x.font = '700 96px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'right'; x.fillText(`${W} W`, 990, 84);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const g = new THREE.Group(); const f = frame(gt.s); g.position.set(X(gt.s), H(gt.s), -gt.s); g.rotation.y = f.yaw; const low = tunnelAt(gt.s); const yb = low ? 3.9 : 4.9; const w = low ? 7 : 9;
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.156), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, toneMapped: false })); banner.position.y = yb; g.add(banner); const geo = new kit.Geo(); for (const s of [-1, 1]) { geo.cyl((s * w) / 2, -1.5, 0, 0.13, 0.1, yb + 2.4, 8, '#e9eef1'); geo.ball((s * w) / 2, yb + 0.95, 0, 0.2, 0.2, 0.2, color, { glow: 2 }); } const pg = geo.build(); const pm = new THREE.Mesh(pg, matProp); pm.castShadow = Q.shadow > 0; g.add(pm); world.add(g); gt.m = { g, free() { t.dispose(); banner.geometry.dispose(); banner.material.dispose(); pg.dispose(); } };
  }

  // ===========================================================================
  // Darsteller: Tiere, Züge, Geysire, Wal …
  // ===========================================================================
  const matFall = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 vU; varying float vFogDepth; varying vec3 vV; void main(){ vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vFogDepth = length(mv.xyz); vV = (vec4(mv.xyz, 0.0) * viewMatrix).xyz; gl_Position = projectionMatrix * mv; }', fragmentShader: `uniform sampler2D uNoise; uniform float uTime; uniform vec3 uSunL; uniform vec3 uAmb; varying vec2 vU; varying float vFogDepth; varying vec3 vV; ${WORLD_SKY_GLSL} void main(){ float a = texture2D(uNoise, vec2(vU.x * 1.4, vU.y * 0.9 + uTime * 0.42)).g; float b = texture2D(uNoise, vec2(vU.x * 3.2 + 0.3, vU.y * 1.7 + uTime * 0.6)).r; float e = smoothstep(0.0, 0.22, vU.x) * smoothstep(1.0, 0.78, vU.x); float k = e * smoothstep(0.0, 0.07, vU.y) * smoothstep(0.3, 0.62, a * 0.6 + b * 0.5 + 0.12); vec3 c = mix(vec3(0.62, 0.8, 0.9), vec3(1.0), a + b * 0.4) * clamp(uAmb * 0.7 + uSunL * 0.45, 0.0, 1.1); float fg = 1.0 - exp(-pow(vFogDepth * uFogD, 1.7)); c = mix(c, skyBase(normalize(vec3(vV.x, max(vV.y, 0.0), vV.z))), fg); gl_FragColor = vec4(c, k * 0.94); }` });
  const mesh = (kind) => { const m = new THREE.Mesh(kit.geometry(kind, 0), matProp); m.receiveShadow = true; m.castShadow = Q.shadow > 0; return m; };
  function herd(kind, n, seed) { const m = new THREE.InstancedMesh(kit.geometry(kind, 0).clone(), matDyn, n); const ph = new Float32Array(n); const r = kit.rng(seed); for (let i = 0; i < n; i++) ph[i] = r() * 6.28; m.geometry.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = Q.shadow > 0; m.receiveShadow = true; return m; }
  function setInst(m, i, x, y, z, yaw, s, pitch = 0) { tmpE.set(pitch, yaw, 0); tmpQ.setFromEuler(tmpE); tmpP.set(x, y, z); tmpS.setScalar(s); tmpM.compose(tmpP, tmpQ, tmpS); m.setMatrixAt(i, tmpM); }

  const ACT = {
    pass(a) { const m = mesh(a.geo); m.rotation.order = 'YXZ'; let s = curS + 320; return { objs: [m], update(dt) { s -= 9.5 * dt; const f = frame(s); m.position.set(X(s) - (1.75 * LANE) / f.n, H(s) + 0.05, -s - (1.75 * LANE * f.d) / f.n); m.rotation.y = f.yaw + Math.PI; m.rotation.x = -Math.atan(slopeAt(s)); return s > curS - 40; } }; },
    // Bravio delle Botti: Zweierteams rollen Weinfässer bergauf, man überholt sie
    botti(a, seed) {
      const r = kit.rng(seed); const teams = ['spinA', 'spinB', 'spinC'].map((k, i) => ({ b: mesh('botteRoll'), p: [mesh(k), mesh(k)], s: curS + 74 + i * 24, lane: (-1.75 + (i % 2) * 0.7) * LANE, roll: 0, w: 0.94 + i * 0.05, ph: r() * 6.28 }));
      for (const q of teams) for (const m of [q.b, ...q.p]) m.rotation.order = 'YXZ';
      const put = (m, s, lane, y, pitch) => { const f = frame(s); m.position.set(X(s) + lane / f.n, H(s) + y, -s + (lane * f.d) / f.n); m.rotation.y = f.yaw; m.rotation.x = pitch; };
      return { objs: teams.flatMap((q) => [q.b, ...q.p]), sound: 'botti', update(dt, t, tw) { const v = Math.max(3, seriesAt(route.v, tw) * VS * 0.6); for (const q of teams) { q.s += v * q.w * dt; q.roll += (v * q.w * dt) / 0.45; const l = q.lane + Math.sin(t * 0.8 + q.ph) * 0.16; put(q.b, q.s, l, 0.47, -q.roll); const up = Math.atan(slopeAt(q.s)); put(q.p[0], q.s - 0.98, l - 0.28, 0.04, up); put(q.p[1], q.s - 1.06, l + 0.3, 0.04, up); } return teams.some((q) => q.s > curS - 45) && teams[0].s < curS + 320; } };
    },
    bells() { return { objs: [], sound: 'bells', update: () => false }; },
    birds(a, seed) { const r = kit.rng(seed); const m = mesh(a.geo); m.castShadow = false; m.scale.setScalar(1.3); const side = r() < 0.5 ? -1 : 1; let q = 0; const s0 = curS + 200; const big = /cranes|flamingosFly|geese/.test(a.geo); const y0 = H(s0) + (big ? 24 : 15) + r() * 8; const sp = big ? 7 : 11; return { objs: [m], update(dt, t) { q += dt; const s = s0 - 26 * q * 0.35; const x = X(s) + side * (90 - q * sp); m.position.set(x, y0 + Math.sin(q * 0.7) * 1.6, -s); m.rotation.y = side > 0 ? 1.25 : -1.25; if (!big) { m.position.x += Math.sin(q * 1.3) * 9; m.rotation.z = Math.sin(q * 1.3) * 0.35; } void t; return q < 34; } }; },
    condor(a) { const m = mesh('condor'); m.scale.setScalar(1.8); let q = 0; const s0 = sAtMin(a.at) + 90; return { objs: [m], update(dt) { q += dt * 0.32; const R = 30; const x = X(s0) + a.d + Math.cos(q) * R; const s = Math.max(s0, curS + 40) + Math.sin(q) * R; m.position.set(x, H(s0) + a.y + Math.sin(q * 0.6) * 4, -s); m.rotation.set(0, -q + (0), 0, 'YXZ'); m.rotation.y = Math.PI - q; m.rotation.z = -0.38; return q < 14; } }; },
    train(a) {
      const cars = a.cars.map((k) => { const m = mesh(k); m.rotation.order = 'YXZ'; return m; }); let q = 0; const dur = a.dur || 60; let rel = a.from;
      return { objs: cars, sound: 'train', update(dt) { q += dt; rel += (a.rel - (a.dur ? 0 : 0)) * dt; const head = curS + rel; cars.forEach((m, i) => { const s = head - i * a.gap - (i ? 3 : 0); const f = frame(s); const x = X(s) + a.d * f.n; const y = groundY(x, s); m.position.set(x, y + a.y, -s); m.rotation.y = f.yaw; m.rotation.x = Math.atan(slopeAt(s)); m.visible = s > curS - 90 && s < curS + Q.view; }); return q < dur && head - cars.length * a.gap < curS + Q.view * 0.9; } };
    },
    race(a, seed) {
      const m = herd(a.geo, a.n, seed); const r = kit.rng(seed + 3); const an = Array.from({ length: a.n }, (_, i) => ({ d: lerp(a.d[0], a.d[1], (i + r() * 0.8) / a.n), o: (r() - 0.5) * 34, p: r() * 6, s: 0.94 + r() * 0.16 })); const t0 = a.at * MIN; const du = emitter({ n: 90, life: 2.2, up: 0.9, spread: 1.5, base: 9, grav: -0.1, s0: 1.2, s1: 4.4, c0: '#e0b878', c1: '#c79a5c', alpha: 0.2, lit: 1, seed });
      return { objs: [m, du], update(dt, t, tw) { const q = tw - t0; const z0 = -Math.floor(curS / 480) * 480; m.position.z = z0; const lead = q < 4 ? lerp(-70, 6, smooth(-9, 4, q)) : q < a.dur ? 6 + Math.sin(q * 0.23) * 5 : 6 + Math.pow(q - a.dur, 1.5) * 1.6; const away = q > a.dur ? (q - a.dur) * 2.4 : 0; an.forEach((e, i) => { const s = curS + lead + e.o * 0.6 + Math.sin(q * 0.4 + e.p) * 3; const f = frame(s); const x = X(s) + a.side * (e.d + away) * f.n; const hop = Math.abs(Math.sin(t * (a.geo === 'giraffe' ? 3.4 : 6.4) + e.p)) * 0.16; setInst(m, i, x, groundY(x, s) + hop, -s - z0, f.yaw + (away ? -a.side * 0.5 : 0), e.s, Math.sin(t * 6.4 + e.p) * 0.05); }); m.instanceMatrix.needsUpdate = true; const s = curS + lead - 10; const x = X(s) + a.side * (a.d[0] + a.d[1]) * 0.45; du.position.set(x, groundY(x, s) + 0.2, -s); return q < a.dur + 16; } };
    },
    caravan(a, seed) {
      const m = herd(a.geo, a.n, seed); const ex = a.extra ? herd(a.extra, 2, seed + 1) : null; let q = 0; const gap = a.gap || 4.6; const s0 = sAtMin(a.at); const z0 = -s0; m.position.z = z0; if (ex) ex.position.z = z0; const r = kit.rng(seed); const jit = Array.from({ length: a.n + 2 }, () => (r() - 0.5) * 1.2);
      return { objs: ex ? [m, ex] : [m], update(dt) { q += dt; const one = (M, i, k, dd, sc) => { const s = s0 + q * a.v - k * gap + jit[k % jit.length]; const f = frame(s); const x = X(s) + (a.d + dd + jit[(k + 3) % jit.length] * 0.5) * f.n; setInst(M, i, x, groundY(x, s) - 0.03, -s - z0, f.yaw, sc); }; for (let i = 0; i < a.n; i++) one(m, i, i, 0, 1 + jit[i] * 0.07); m.instanceMatrix.needsUpdate = true; if (ex) { for (let i = 0; i < 2; i++) one(ex, i, 1 + i * 2, 2.6, 1); ex.instanceMatrix.needsUpdate = true; } return true; } };
    },
    geyser(a, seed) { const s = sAtMin(a.at) + 34; const f = frame(s); const x = X(s) + a.d * f.n; const y = groundY(x, s); const e = emitter({ n: 420, life: 2.9, up: 19, spread: 0.75, base: 0.5, grav: 11, s0: 0.7, s1: 3.2, c0: '#ffffff', c1: '#dbe7f2', alpha: 0.6, lit: 0.8, seed }); const st = emitter({ n: 60, life: 6, up: 2.4, spread: 0.45, base: 1.6, grav: -0.3, drift: [-0.5, 0, 0.2], s0: 1.6, s1: 8, c0: '#ffffff', c1: '#e7eef6', alpha: 0.2, lit: 0.8, seed: seed + 1 }); const g = new kit.Geo(); g.cyl(0, -0.4, 0, 3.4, 1.2, 0.8, 12, '#9c8a72', { top: '#e6dcc4', jit: 0.05 }); g.cyl(0, 0.36, 0, 1.0, 1.0, 0.05, 12, '#58b6c8', { glow: 0.4 }); const q = g.build(); const m = new THREE.Mesh(q, matProp); for (const o of [e, st, m]) o.position.set(x, y, -s); let k = 0; let on = 0; return { objs: [m, st, e], free: () => q.dispose(), update(dt) { const near = curS > s - 95; if (near) on += dt; const want = near ? (on < 7 ? 1 : 0.25 + 0.3 * Math.max(0, Math.sin(on * 0.5))) : 0; k += (want - k) * Math.min(1, dt * 1.6); e.userData.k.value = k; e.visible = k > 0.02; return true; }, sound: 'geyser' }; },
    waterfall(a, seed) {
      // Band, das dem Hang folgt: unten am Fuss (oder am Wasser), oben an der Kante
      const s = sAtMin(a.at); const f = frame(s); const side = Math.sign(a.d); const x0 = X(s) + a.d * f.n; const W = waterAt(s); const lowest = W === null ? -1e9 : W;
      const N = 26; const L = a.len || 84; const pos = []; const uv = []; const idx = []; const yb = Math.max(groundY(x0, s), lowest);
      for (let i = 0; i <= N; i++) { const u = i / N; for (let k = 0; k <= 2; k++) { const w = (k / 2 - 0.5) * a.w * (1.25 - 0.45 * u); const px = x0 + side * u * L; const y = Math.max(groundY(px, s + w), groundY(px + side * 1.6, s + w) - 0.6, lowest) + 1.1 - (k === 1 ? 0 : 0.7); pos.push(px - x0, y - yb, -w); uv.push(k / 2, u); } }
      for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) { const q = i * 3 + k; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, matFall); m.position.set(x0, yb, -s); m.renderOrder = 8;
      const mi = emitter({ n: 60, life: 3.4, up: 2.8, spread: 1.6, base: a.w * 0.6, grav: 0.5, s0: 2.4, s1: 9, c0: '#ffffff', c1: '#eaf4fb', alpha: 0.26, lit: 0.8, seed }); mi.position.set(x0 - side * 1.5, yb, -s);
      return { objs: [m, mi], free: () => g.dispose(), update: () => true, sound: 'fall' };
    },
    whale(a, seed) { const s = sAtMin(a.at) + 60; const x = X(s) + a.d; const W = waterAt(s) || 0; const m = mesh('whale'); m.rotation.order = 'YXZ'; m.scale.setScalar(1.7); m.visible = false; const sp = emitter({ n: 240, life: 1.9, up: 11, spread: 4.6, base: 5, grav: 9, s0: 1.2, s1: 3.6, c0: '#ffffff', c1: '#dff0fa', alpha: 0.7, lit: 0.8, k: 0, seed }); sp.position.set(x, W, -s); let q = -1.2; return { objs: [m, sp], update(dt) { if (curS > s - 105) q += dt; const c = q % 11; if (q < 0 || c > 4.4) { m.visible = false; } else { m.visible = true; const u = c / 4.4; m.position.set(x + (u - 0.5) * 3, W - 11 + Math.sin(u * Math.PI) * 20, -s + 14 - u * 28); m.rotation.y = 0.7; m.rotation.x = lerp(1.05, -0.95, u); m.rotation.z = u * 1.5; } const k = q > 0 && ((c > 0.2 && c < 1.5) || (c > 3.5 && c < 5.6)) ? 1 : 0; sp.userData.k.value += (k - sp.userData.k.value) * Math.min(1, dt * 5); return true; }, sound: 'splash' }; },
    fire(a, seed) { const s = sAtMin(a.at); const f = frame(s); const x = X(s) + a.d * f.n; const y = groundY(x, s); const e = emitter({ n: 90, life: 1.2, up: 2.3, spread: 0.12, base: 0.36, grav: -0.8, s0: 0.95, s1: 0.18, c0: '#ffd25a', c1: '#ff3a0a', add: true, alpha: 0.7, seed }); const sm = emitter({ n: 24, life: 6, up: 1.7, spread: 0.2, base: 0.2, grav: -0.1, drift: [-0.3, 0, 0.1], s0: 0.8, s1: 4, c0: '#8a8088', c1: '#5a5668', alpha: 0.12, seed: seed + 1 }); const g = new kit.Geo(); for (let i = 0; i < 6; i++) { const b = i * 1.05; g.beam([Math.cos(b) * 0.7, 0.08, Math.sin(b) * 0.7], [Math.cos(b + 2.6) * 0.2, 0.5, Math.sin(b + 2.6) * 0.2], 0.09, 0.07, 5, '#5a3a24'); g.ball(Math.cos(b) * 0.95, 0.1, Math.sin(b) * 0.95, 0.2, 0.15, 0.2, '#6b6660', { k: 0 }); } const q = g.build(); const m = new THREE.Mesh(q, matProp); const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff8a2a', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); gl.scale.setScalar(7); gl.position.set(x, y + 0.9, -s); for (const o of [e, sm, m]) o.position.set(x, y, -s); return { objs: [m, gl, sm, e], free: () => { q.dispose(); gl.material.dispose(); }, update(dt, t) { gl.material.opacity = (0.4 + 0.12 * Math.sin(t * 11) + 0.08 * Math.sin(t * 23)) * (0.4 + U.uNight.value * 0.6); return true; } }; },
    smoke(a, seed) { const s = sAtMin(a.at); const x = X(s) + a.d * frame(s).n; const e = emitter({ n: 34, life: 9, up: 1.6, spread: 0.1, base: 0.25, grav: -0.12, drift: [-0.35, 0, 0.15], s0: 0.7, s1: 5, c0: '#d9d5dc', c1: '#b4b0c0', alpha: 0.22, lit: 0.7, seed }); e.position.set(x, groundY(x, s) + a.y, -s); return { objs: [e], update: () => true }; },
  };
  const TIMED = { pass: 1, birds: 1, train: 1, race: 1, botti: 1, bells: 1 };
  const actors = (SC.actors || []).map((a, i) => ({ a, seed: seedN + i * 31, s: sAtMin(a.at), t0: a.at * MIN - (a.kind === 'race' ? 9 : 0), live: null, done: false }));
  const marks = (SC.marks || []).map((a, i) => ({ a, i, s: sAtMin(a.at) + (a.ds || 0), m: null }));
  function spawnMark(q) {
    const a = q.a; let dd = a.d;
    if (a.hill) { let top = -1e9; const s0 = q.s; for (let i = -4; i <= 4; i++) for (let k = 0; k < 6; k++) { const s = s0 + i * 11; const d = a.d * (0.75 + k * 0.12); const y = groundY(X(s) + d * frame(s).n, s) - H(s); if (y > top) { top = y; q.s = s; dd = d; } } }   // auf die nächste Kuppe setzen
    const f = frame(q.s); const x = X(q.s) + dd * f.n; const m = mesh(a.kind); m.scale.setScalar(a.s || 1); const W = waterAt(q.s); let y = groundY(x, q.s); if (a.water && W !== null) y = W; if (a.abs !== undefined) y = (W || 0) + a.abs - 0.35; if (a.d && !a.water && !a.y && a.abs === undefined) { const e = 3 * (a.s || 1); y = Math.min(y, groundY(x + e, q.s), groundY(x - e, q.s), groundY(x, q.s + e), groundY(x, q.s - e)); } if (a.kind === 'lighthouse' && W !== null) y = Math.max(y, W + 1); if (a.y && a.abs === undefined) y = Math.max(y, H(q.s)) + a.y; m.position.set(x, y, -q.s); m.rotation.y = a.yaw === 'front' ? f.yaw - Math.PI / 2 : a.yaw === 'road' ? f.yaw + (a.d > 0 && a.kind !== 'torii' ? Math.PI : 0) : (q.i * 1.7) % 6.28; if (a.y && a.abs === undefined) m.castShadow = false; world.add(m); q.m = { m, y };
  }

  // ===========================================================================
  // Licht und Wetter über die Zeit
  // ===========================================================================
  const KEYS = SC.sky.map((k) => ({ night: 0, star: 0, aur: 0, moon: 0, milky: 0, cloud: 0.3, cl: '#ffffff', cd: '#b8c4d4', ...k }));
  const cur = {};
  function skyAt(min) {
    let i = 0; while (i + 1 < KEYS.length && min >= KEYS[i + 1].at) i++; const A = KEYS[i]; const B = KEYS[Math.min(KEYS.length - 1, i + 1)]; const w = B.at > A.at ? smooth(0, 1, clamp((min - A.at) / (B.at - A.at), 0, 1)) : 0;
    for (const k of ['sunI', 'el', 'az', 'glow', 'ambI', 'fog', 'night', 'star', 'aur', 'cloud', 'moon', 'milky']) cur[k] = lerp(A[k], B[k], w);
    for (const k of ['zen', 'hor', 'sun', 'amb', 'gnd', 'cl', 'cd']) cur[k] = mixC(srgb(A[k]), srgb(B[k]), w);
  }
  function applySky(min, focus) {
    skyAt(min); const el = (cur.el * Math.PI) / 180; const az = ((cur.az - baseAt(curS)) * Math.PI) / 180; cur.amb = mixC(cur.amb, [0.86, 0.86, 0.86], 0.28); const D = U.uSunD.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    const inT = tunnelAt(curS) ? 1 : 0; tunnelK += (inT - tunnelK) * 0.05; const tk = 1 - tunnelK * 0.75;
    U.uZen.value.set(...cur.zen); U.uHor.value.set(...cur.hor); U.uSunC.value.set(...cur.sun); U.uGlow.value = cur.glow; U.uFogD.value = 1.32 / Math.min(cur.fog, Q.view * 0.98); U.uNight.value = cur.night; U.uStar.value = cur.star; U.uAur.value = cur.aur; U.uCloud.value = cur.cloud; U.uCL.value.set(...cur.cl); U.uCD.value.set(...cur.cd); U.uMoon.value = cur.moon; U.uMilky.value = cur.milky; U.uCS.value = 0.26 * clamp(cur.cloud * 1.4, 0, 1) * clamp(cur.sunI / 3, 0, 1);
    const li = clamp(cur.sunI / 3, 0, 1.1); U.uSunL.value.set(cur.sun[0] * li, cur.sun[1] * li, cur.sun[2] * li); const ai = cur.ambI / 1.4; U.uAmb.value.set(cur.amb[0] * ai, cur.amb[1] * ai, cur.amb[2] * ai);
    sun.color.setRGB(...cur.sun, THREE.SRGBColorSpace); sun.intensity = cur.sunI * tk; hemi.color.setRGB(...cur.amb, THREE.SRGBColorSpace); hemi.groundColor.setRGB(...cur.gnd, THREE.SRGBColorSpace); hemi.intensity = cur.ambI * 1.25; lamp.intensity = Math.max(0, cur.night - 0.35) * 26 + tunnelK * 14;
    // Schattenkamera auf Raster einrasten, sonst flimmern die Kanten
    if (Q.shadow) { const g = 88 / Q.shadow * 8; const fx = Math.round(focus.x / g) * g; const fz = Math.round(focus.z / g) * g; sun.target.position.set(fx, focus.y, fz); sun.position.set(fx + D.x * 150, focus.y + Math.max(D.y, 0.09) * 150, fz + D.z * 150); } else { sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(D, 150); }
  }
  let tunnelK = 0;

  // ===========================================================================
  // Kamera
  // ===========================================================================
  const CAMS = ['regie', 'hinten', 'nah', 'ego', 'drohne'];
  let camMode = 'regie'; let shot = null; let shotT = 0; let camBlend = 1; const camPos = v3(); const camLook = v3(); let camInit = false; let shotCool = 14; let shake = 0;
  // Position relativ zum Fahrer: vor (−) / hinter (+), Höhe, Seite; Blickpunkt
  const RIG = {
    hinten: () => ({ b: 5.7, y: 2.2, x: -0.5 * LANE, la: 11, ly: 1.3, lx: -0.2 * LANE, fov: 60 }),
    nah: () => ({ b: 4.1, y: 1.35, x: 0.95 * -LANE, la: 12, ly: 1.35, lx: 0, fov: 66 }),
    ego: () => ({ b: 0.42, y: 1.62, x: 0, la: 12, ly: 0.35, lx: 0.42 * LANE, fov: 74 }),
    drohne: () => ({ b: 17, y: 9.5, x: -3.5 * LANE, la: 18, ly: 0.4, lx: 0, fov: 54 }),
    seite: (t) => ({ b: -1.5 + t * 0.35, y: 1.3 + t * 0.05, x: -4.6 * LANE, la: -0.4, ly: 1.05, lx: 0, fov: 50, solo: 1 }),
    vorne: (t) => ({ b: -7.5 + t * 0.25, y: 1.5 + t * 0.12, x: -2.4 * LANE, la: 0, ly: 1.15, lx: 0.3 * LANE, fov: 46, solo: 1 }),
    kran: (t) => ({ b: 16 - Math.min(t, 10) * 0.95, y: 12.5 - Math.min(t, 10) * 1.0, x: (-3.2 + Math.min(t, 10) * 0.27) * LANE, la: 15, ly: 1.6, lx: 0, fov: 57 }),
  };
  function regie(dt, st) {
    shotCool -= dt; if (shot) { shotT += dt; if (shotT > shot.d) { shot = null; shotCool = 26 + ((seedN * shotT) % 1) * 12; camBlend = 1; } }
    if (!shot && shotCool <= 0 && !marks.some((q) => q.a.d === 0 && q.s > curS - 25 && q.s < curS + 120) && !tunnelAt(curS, 40) && gapAt(curS) < 0.05 && !st.paused) { const l = st.rel > 0.95 ? ['nah', 'seite', 'nah'] : ['kran', 'seite', 'drohne', 'vorne', 'seite', 'kran']; const k = l[regieN++ % l.length]; shot = { k, d: k === 'nah' ? 12 : k === 'drohne' ? 11 : 8 }; shotT = 0; camBlend = k === 'kran' || k === 'seite' || k === 'vorne' ? 1 : 0; }
  }
  let regieN = 0;
  function updateCamera(dt, st) {
    regie(dt, st); let k = camMode === 'regie' ? (shot ? shot.k : 'hinten') : camMode; if (tunnelAt(curS, 12) && k !== 'ego') k = 'nah'; const R = RIG[k](shotT); const s = curS; const f = frame(s);
    const at = (ds, l, y) => { const q = s + ds; const e = frame(q); return v3(X(q) + l / e.n, H(q) + y, -q + (l * e.d) / e.n); };
    const lane = 1.05 * LANE; const want = at(-R.b, lane + R.x, R.y); const look = R.solo ? at(-R.la, lane + R.lx, R.ly) : at(R.la, lane * 0.6 + R.lx, R.ly);
    const gy = gapAt(-want.z) > 0.1 && Math.abs(R.x) > 3 ? -1e9 : groundY(want.x, -want.z) + 0.75; if (want.y < gy) want.y = gy;
    const rate = !camInit || camBlend === 1 ? 1 : k === 'ego' ? 1 : 1 - Math.exp(-dt * 5.5); camInit = true; camBlend = 0;
    if (rate === 1) { camPos.copy(want); camLook.copy(look); } else { // mitfahren statt hinterherziehen: Fahrerbewegung direkt übernehmen
      camPos.add(moveDelta); camLook.add(moveDelta); camPos.lerp(want, rate); camLook.lerp(look, rate); }
    camera.position.copy(camPos); if (k === 'ego') { const b = Math.sin(st.time * st.cad / 60 * Math.PI * 2) * 0.012; camera.position.y += b; } shake *= Math.exp(-dt * 3); if (shake > 0.002) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
    camera.lookAt(camLook); if (k !== 'ego') camera.rotateZ(clamp(-(dX(s + 14) - dX(s)) * 0.1, -0.05, 0.05)); const fov = R.fov + (R.solo ? 0 : clamp((st.v * 3.6 - 20) * 0.22, -3, 5) + (st.rel > 1.0 ? 3 : 0)) + (camera.aspect < 0.8 ? 10 : 0); if (Math.abs(camera.fov - fov) > 0.02) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 2 + (rate === 1 ? 1 : 0)); camera.updateProjectionMatrix(); }
    const ego = k === 'ego'; player.upper.visible = !ego; for (const l of player.legs) l.th.visible = !ego; U.uPx.value = (renderer.domElement.height / 2) / Math.tan((camera.fov * Math.PI) / 360);
  }

  // ===========================================================================
  // Bild für Bild
  // ===========================================================================
  let width = 0; let height = 0; let scale = 1; let perfT = 0; let perfN = 0; let goodT = 0; let ceil = 1; const moveDelta = v3(); let lastP = null; let time = 0; const ground = v3();
  function resize() {
    width = canvas.clientWidth || 640; height = canvas.clientHeight || 360; let d = Math.min(Q.dpr, window.devicePixelRatio || 1); d = Math.min(d, Math.sqrt(Q.px / (width * height))); renderer.setPixelRatio(Math.max(0.5, d * scale)); renderer.setSize(width, height, false); camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix();
  }
  function adapt(dt) { // Auflösung der Rechenleistung anpassen
    if (opts.fixed) return; perfT += dt; perfN++; if (perfT < 1.4) return; const ms = (perfT / perfN) * 1000; perfT = 0; perfN = 0;
    if (ms > 25 && scale > 0.5) { ceil = scale * 0.97; scale = Math.max(0.5, scale * (ms > 40 ? 0.75 : 0.87)); goodT = 0; resize(); } else if (ms < 18.5 && scale < ceil - 0.05) { goodT += 1.4; if (goodT > 7) { scale = Math.min(1, scale * 1.1); goodT = 0; resize(); } } else goodT = 0;
    stats.ms = ms;
  }
  const stats = { ms: 0, scale: 1 };

  function stream(all) { // Landschaft vor dem Fahrer auf-, hinter ihm abbauen
    const a = Math.floor((curS - 70) / CH); const b = Math.floor((curS + Q.view) / CH); for (const c of [...chunks.values()]) if (c.i < a - 1 || c.i > b + 1) dropChunk(c);
    let n = all ? 99 : 1; for (let i = a; i <= b && n > 0; i++) if (!chunks.has(i)) { buildChunk(i); n--; } for (const c of chunks.values()) updateChunk(c);
  }
  function clearDynamic() { for (const q of actors) { if (q.live) freeActor(q); q.done = false; } for (const it of items) freeItem(it); for (const g of gates) if (g.m) { world.remove(g.m.g); g.m.free(); g.m = null; } for (const q of marks) if (q.m) { world.remove(q.m.m); q.m = null; } }
  function freeActor(q) { for (const o of q.live.objs) { world.remove(o); if (o.userData.free) o.userData.free(); if (o.isInstancedMesh) { o.geometry.dispose(); o.dispose(); } } if (q.live.free) q.live.free(); q.live = null; }

  function place(m, s, lane, pitch = true) { const f = frame(s); m.position.set(X(s) + lane / f.n, H(s) + 0.05 - Math.abs(lane) * 0.014, -s + (lane * f.d) / f.n); m.rotation.set(pitch ? Math.atan(slopeAt(s)) : 0, f.yaw, 0, 'YXZ'); }

  // st: { tw (s), dist (m), v (m/s), cad, power, rel (Ziel/FTP), paused, hit, cadHit }
  function frameStep(dt, st) {
    dt = Math.min(0.1, dt); time += dt; st.time = time; U.uTime.value = time % 5000; curS = st.dist * VS; const jump = lastP === null || Math.abs(curS - lastP) > 160;
    if (jump) { clearDynamic(); for (const c of [...chunks.values()]) if (Math.abs(c.s0 - curS) > Q.view + 300) dropChunk(c); camInit = false; for (const it of items) it.state = it.s < curS - 2 ? it.state || 3 : 0; npcs.forEach((n, i) => { n.ds = 60 + i * 80; }); }
    stream(jump); lastP = curS; const f = frame(curS); const vv = st.v * VS; const curv = (dX(curS + 6) - dX(curS - 6)) / 12;
    // Fahrer
    const lane = 1.05 * LANE; const old = player.root.position.clone(); place(player.root, curS, lane); moveDelta.subVectors(player.root.position, old); if (jump) moveDelta.set(0, 0, 0); player.update(dt, st.v * 1.15, st.paused ? 0 : st.cad, st.rel, curv * st.v * 0.6);
    // Begleitung fährt genau nach Plan
    const lead = clamp((seriesAt(route.d, st.tw) - st.dist) * VS, -30, 45) + 2.4 + Math.sin(time * 0.13) * 1.3; mateS += (lead - mateS) * Math.min(1, dt * 1.5); place(mate.root, curS + mateS, 2.15 * LANE); mate.update(dt, st.v * 1.15, st.paused ? 0 : 84 + Math.sin(time * 0.05) * 4, st.rel, curv * st.v * 0.6); mate.label.visible = camMode !== 'ego' || mateS > 3;
    // Andere Fahrer: in Intervallen überholst du sie
    const nom = seriesAt(route.v, st.tw); for (const n of npcs) { const want = nom * (st.rel > 0.8 ? n.f * 0.84 : n.f + 0.08); n.v += (want - n.v) * Math.min(1, dt * 0.4); if (st.paused) n.v += (Math.max(n.v, 5) - n.v) * dt; n.ds += (n.v - st.v) * VS * dt; if (n.ds < -34) n.ds = 170 + ((n.f * 9973 + time) % 1) * 160; if (n.ds > 340) n.ds = 330; const s = curS + n.ds; const vis = n.ds < 260; n.m.root.visible = vis; if (vis) { place(n.m.root, s, n.lane * LANE); if (n.ds < 90) n.m.update(dt, n.v * 1.15, n.cad, st.rel * 0.8, curv * 3); } }

    // Sammelstücke
    for (const it of items) {
      const d = it.s - curS; if (it.state === 0 && d < 190 && d > -3 && !it.m) spawnItem(it); if (!it.m) continue;
      it.m.g.position.y = H(it.s) + 1.45 + Math.sin(time * 2 + it.i) * 0.1; it.m.m.rotation.y = time * 1.6 + it.i; it.m.gl.material.opacity = 0.42 + 0.14 * Math.sin(time * 3 + it.i);
      if (it.state === 0 && d < 1.2) { const hit = st.hit; const gold = hit && st.cadHit; it.state = hit ? (gold ? 2 : 1) : 3; if (hit) { burst(it.m.g.position, gold ? '#ffd23e' : itemGlow, gold ? 44 : 26); freeItem(it); } if (onItem) onItem(it, hit, gold); }
      if (it.m && it.state === 3) { it.m.k += dt; it.m.g.scale.setScalar(Math.max(0.01, 1 - it.m.k * 1.6)); it.m.gl.visible = false; if (it.m.k > 0.6 || d < -8) freeItem(it); }
    }
    for (let i = bursts.length - 1; i >= 0; i--) { const b = bursts[i]; b.t += dt; const p = b.m.geometry.attributes.position; b.v.forEach((v, k) => { p.setXYZ(k, v[0] * b.t, v[1] * b.t - 2.4 * b.t * b.t, v[2] * b.t - vv * b.t * 0.8); }); p.needsUpdate = true; b.m.material.opacity = Math.max(0, 1 - b.t / 0.9); if (b.t > 0.9) { world.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); bursts.splice(i, 1); } }
    for (const g of gates) { const d = g.s - curS; if (d < 260 && d > -20 && !g.m) spawnGate(g); if (d < 0 && d > -12 && !g.done) { g.done = true; if (onGate) onGate(g.q); shake = 0.05; } if (g.m && d < -40) { world.remove(g.m.g); g.m.free(); g.m = null; } }
    // Wahrzeichen und Darsteller
    for (const q of marks) { const d = q.s - curS; const far = q.a.y ? Q.view * 0.95 : Q.view * 0.9; if (!q.m && d < far && d > -60) spawnMark(q); if (q.m) { if (q.a.bob) q.m.m.position.y = q.m.y + Math.sin(time * 0.35 + q.i) * q.a.bob; if (d < -90) { world.remove(q.m.m); q.m = null; } } }
    for (const q of actors) {
      const a = q.a; if (!q.live && !q.done) { const go = TIMED[a.kind] ? st.tw >= q.t0 && st.tw < q.t0 + (a.dur ? a.dur * 0.7 : 8) : a.kind === 'condor' ? st.tw >= q.t0 - 6 && st.tw < q.t0 + 20 : q.s - curS < Math.min(Q.view * 0.9, a.kind === 'caravan' ? 420 : 700) && q.s - curS > -30; if (go) { q.live = ACT[a.kind](a, q.seed); for (const o of q.live.objs) world.add(o); if (q.live.sound && opts.onSound) opts.onSound(q.live.sound, a); } }
      if (q.live) { const keep = q.live.update(dt, time, st.tw); if (!keep || (!TIMED[a.kind] && a.kind !== 'condor' && q.s - curS < -130)) { freeActor(q); q.done = true; } }
    }

    const min = st.tw / MIN; ground.copy(player.root.position); ground.z -= 14; applySky(min, ground); updateCamera(dt, st); sky.position.copy(camera.position); farGroup.position.set(camera.position.x, Math.min(camera.position.y, H(curS) + 4), camera.position.z); lamp.position.set(player.root.position.x - Math.sin(f.yaw) * 5, player.root.position.y + 2.4, player.root.position.z - 6);
    // Wasserfarbe folgt dem Kapitel
    const m = mixAt(curS + 60); const wa = m[0].waterC || (SC.sea ? ['#123f5c', '#3f8fa0'] : ['#1f5a70', '#74b0a8']); const wb = m[1].waterC || wa; const w1 = mixC(srgb(wa[0]), srgb(wb[0]), m[2]); const w2 = mixC(srgb(wa[1]), srgb(wb[1]), m[2]); U.uWDeep.value.set(...w1); U.uWShal.value.set(...w2);
    if (hero) { const sp = hero.span || [0, route.T / MIN]; const k = clamp((min - sp[0]) / (sp[1] - sp[0]), 0, 1); const d = lerp(hero.dist[0], hero.dist[1], k); const az = (hero.az * Math.PI) / 180; hero.mesh.position.set(Math.sin(az) * d, 0, -Math.cos(az) * d); hero.mesh.visible = !(hero.hide && min > hero.hide) && !(hero.span && min < sp[0] - 0.6); }
    // Ferne Stadt auf dem Hügel: rückt über die angegebene Zeit näher
    if (RT) { // Berge und Stadt stehen in der echten Himmelsrichtung; die Stadt ist näher gerückt und wächst beim Näherkommen
      farGroup.rotation.y = (baseAt(curS) * Math.PI) / 180; const x = clamp(st.dist / RT.townStep, 0, RT.town.length - 1.001); const i = Math.floor(x); const e = lerp(RT.town[i][0], RT.town[i + 1][0], x - i); const n = lerp(RT.town[i][1], RT.town[i + 1][1], x - i); const real = Math.hypot(e, n);
      if (!borgo) { borgo = mesh('borgo'); borgo.castShadow = borgo.receiveShadow = false; farGroup.add(borgo); }
      const d = 230 + clamp(real - 700, 0, 5000) * 0.175; borgo.visible = real > 760; const up = ((RT.townAlt - (ride.alt + seriesAt(route.h, st.tw))) / Math.max(400, real)) * 1.25;
      borgo.position.set((e / real) * d, up * d - 64, (-n / real) * d); borgo.rotation.y = -Math.atan2(e, n);
    } else if (SC.borgo) {
      const b = SC.borgo.find((q) => min >= q.from && min < q.to); if (b && !borgo) { borgo = mesh('borgo'); borgo.castShadow = borgo.receiveShadow = false; farGroup.add(borgo); }
      if (borgo) { borgo.visible = Boolean(b); if (b) { borgo.position.set(b.x, b.y || 0, -lerp(b.z[0], b.z[1], (min - b.from) / (b.to - b.from))); borgo.rotation.y = b.yaw || 0; } }
    }
    const wind = 1 + noise(time * 0.12, 5) * 0.7; const stormK = weathers.some((w) => w.kind === 'storm' && w.pts.visible) ? 1.7 : 1; U.uWind.value = wind * stormK;
    for (const w of weathers) { const e = Math.min(smooth(w.from - 0.35, w.from + 0.35, min), 1 - smooth(w.to - 0.35, w.to + 0.35, min)) * (w.k || 1) * (1 - tunnelK); w.pts.visible = e > 0.01; if (!w.pts.visible) continue; const b = w.d.box; const u = w.pts.material.uniforms; const cp = camera.position; for (let i = 0; i < 3; i++) w.off[i] = (w.off[i] + w.d.vel[i] * dt * (i === 1 ? 1 : wind)) % b[i]; const md = (x, y) => ((x % y) + y) % y; u.uOff.value.set(md(w.off[0] - cp.x, b[0]), md(w.off[1] - cp.y, b[1]), md(w.off[2] - cp.z, b[2])); u.uAmt.value = e; u.uLit.value = w.d.add ? 1 : clamp(0.35 + cur.sunI * 0.16 + cur.ambI * 0.18, 0, 1); }
    adapt(dt); stats.scale = scale;
    renderer.render(world, camera);
  }
  let mateS = 2.4; let borgo = null;

  // Was hört man hier? (für worldsound.js)
  function ambience() {
    const m = mixAt(curS); const B = m[2] < 0.5 ? m[0] : m[1]; const wet = B.water !== undefined;
    return { night: cur.night || 0, sea: SC.sea ? 1 : wet ? 0.35 : 0, snow: B.g.snowAll ? 1 : B.g.snow ? 0.3 : 0, tunnel: tunnelK, lava: B.g.lava ? 1 : 0, desert: B.L.dune ? 1 : 0, storm: weathers.some((w) => w.kind === 'storm' && w.pts.visible) ? 1 : 0 };
  }
  // Alle Shader vor dem Start übersetzen, sonst ruckelt es beim ersten Geysir oder Zebra
  function warmup() {
    const g = new THREE.Group(); const free = []; const one = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, 1); m.receiveShadow = true; g.add(m); free.push(() => m.dispose()); return m; };
    one(kit.geometry('rock', 0), matProp); const c = one(kit.geometry('rock', 0), matProp); c.setColorAt(0, tmpC.setRGB(1, 1, 1)); const h = herd('rock', 1, 1); g.add(h); free.push(() => { h.geometry.dispose(); h.dispose(); });
    g.add(mesh('rock')); for (const add of [true, false]) { const e = emitter({ n: 4, life: 1, up: 1, spread: 1, s0: 1, s1: 1, c0: '#ffffff', add }); g.add(e); free.push(e.userData.free); }
    const p = new THREE.PlaneGeometry(1, 1); free.push(() => p.dispose()); g.add(new THREE.Mesh(p, matFall), new THREE.Mesh(p, matIce), new THREE.Mesh(p, matWater));
    const b = new THREE.MeshBasicMaterial({ map: glowTex, side: THREE.DoubleSide, toneMapped: false }); const s = new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, fog: false }); const q = new THREE.PointsMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, fog: false }); g.add(new THREE.Mesh(p, b), new THREE.Sprite(s), new THREE.Points(p, q)); free.push(() => { b.dispose(); s.dispose(); q.dispose(); });
    for (const a of SC.marks || []) kit.geometry(a.kind, 0);   // Wahrzeichen vorab bauen, sonst stockt es beim ersten Anblick
    for (const w of weathers) w.pts.visible = true; world.add(g); try { renderer.compile(world, camera); } catch (err) { /* dann eben beim ersten Auftritt */ } world.remove(g); for (const w of weathers) w.pts.visible = false; for (const f of free) f();
  }

  function setCamera(m) { if (CAMS.includes(m)) { camMode = m; shot = null; shotCool = 20; camBlend = 0; } return camMode; }
  function nextCamera() { return setCamera(CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]); }
  function playShot(k, d = 8) { if (camMode === 'regie' && RIG[k] && !tunnelAt(curS, 40)) { shot = { k, d }; shotT = 0; camBlend = 1; } }
  // Postkarte: aktuelles Bild als kleines JPEG im Format 3:2
  function snapshot(w = 720, h = 480, q = 0.82) {
    renderer.render(world, camera); const c = document.createElement('canvas'); c.width = w; c.height = h; const cw = canvas.width; const chh = canvas.height; const k = Math.max(w / cw, h / chh); const sw = w / k; const sh = h / k; c.getContext('2d').drawImage(canvas, (cw - sw) / 2, (chh - sh) / 2, sw, sh, 0, 0, w, h); return c.toDataURL('image/jpeg', q);
  }
  function dispose() { clearDynamic(); for (const c of [...chunks.values()]) dropChunk(c); player.free(); mate.free(); for (const n of npcs) n.m.free(); kit.dispose(); for (const w of weathers) { w.pts.geometry.dispose(); w.pts.material.dispose(); } U.uNoise.value.dispose(); farGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); sky.geometry.dispose(); renderer.dispose(); }

  return { frame: frameStep, resize, dispose, warmup, setCamera, nextCamera, playShot, snapshot, ambience, get camera() { return camMode; }, items, stats, CAMS, renderer, get info() { return renderer.info.render; }, sAtMin, _: { camera, world, H, X, groundY, chunks } };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WORLD_SCALE, WORLD_QUALITY, guessWorldQuality, createWorldView };
