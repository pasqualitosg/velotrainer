'use strict';
// ---------------------------------------------------------------------------
// worldkit.js – Baukasten für die Weltreise: Bäume, Häuser, Tiere, Fahrer.
// Alles eigene, einfache Formen (Low Poly) mit Farbe pro Eckpunkt. Keine
// Bilddateien. THREE wird übergeben (vendor/three.min.js wird erst bei Bedarf geladen).
//
// Zusatzdaten pro Eckpunkt:
//   aFx  = (Wind, Leuchten, Schwung-Winkel, Schwung-Phase); Leuchten > 1.5 = immer, sonst nur nachts (negativ = nachts, beliebig stark)
//   aPiv = (Drehpunkt y, Drehpunkt z bzw. x, Achse 0 Bein | 1 Flügel | 2 Hüpfen, Tempo)
// Blickrichtung aller Tiere und Fahrzeuge: −z (wie die Fahrtrichtung).
// ---------------------------------------------------------------------------

function createWorldKit(THREE, fine = true) {   // fine: feinere Baumkronen in der Nähe
  const colorCache = new Map();
  function rgb(hex) {
    if (Array.isArray(hex)) return hex;
    let c = colorCache.get(hex);
    if (!c) { const k = new THREE.Color(hex); c = [k.r, k.g, k.b]; colorCache.set(hex, c); }
    return c;
  }
  const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  // fester Zufall
  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const hash3 = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };

  // --- Grundformen (einmal erzeugt) ------------------------------------------
  const prim = new Map();
  function shape(key, make) { let g = prim.get(key); if (!g) { g = make(); if (g.index) g = g.toNonIndexed(); prim.set(key, g); } return g; }
  let lod = 0;   // 1 = grobe Form für die Ferne

  class Geo {
    constructor() { this.p = []; this.n = []; this.c = []; this.f = []; this.v = []; }

    add(src, color, o = {}) {
      const pos = src.attributes.position; const nor = src.attributes.normal;
      const m = new THREE.Matrix4();
      const e = new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, o.order || 'YXZ');
      m.compose(new THREE.Vector3(o.x || 0, o.y || 0, o.z || 0), o.q || new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(o.sx || 1, o.sy || 1, o.sz || 1));
      const nrm = m.clone().invert().transpose();
      const a = rgb(color); const b = o.top ? rgb(o.top) : a;
      let lo = Infinity; let hi = -Infinity;
      for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < lo) lo = y; if (y > hi) hi = y; }
      const span = Math.max(1e-6, hi - lo);
      const V = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      const L = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      const N = new THREE.Vector3(); const E1 = new THREE.Vector3(); const E2 = new THREE.Vector3();
      const sw = o.swing || null;
      for (let i = 0; i < pos.count; i += 3) {
        for (let k = 0; k < 3; k++) {
          const l = L[k].fromBufferAttribute(pos, i + k);
          if (o.jit) {
            const j = o.jit; const r = (s) => (hash3(Math.round(l.x * 50) + s, Math.round(l.y * 50) + (o.seed || 0), Math.round(l.z * 50)) - 0.5) * 2 * j;
            const jx = r(1); const jy = r(2); const jz = r(3); l.x += jx; l.y += jy; l.z += jz;
          }
          V[k].copy(l).applyMatrix4(m);
        }
        E1.subVectors(V[1], V[0]); E2.subVectors(V[2], V[0]); N.crossVectors(E1, E2).normalize();
        const cy = ((L[0].y + L[1].y + L[2].y) / 3 - lo) / span;
        let col = o.paint ? rgb(o.paint(L[0], L[1], L[2], cy)) : mix3(a, b, Math.min(1, Math.max(0, cy)));
        if (o.vary) { const q = 1 + (hash3(L[0].x * 9, L[1].y * 9, L[2].z * 9 + i) - 0.5) * o.vary; col = [col[0] * q, col[1] * q, col[2] * q]; }
        for (let k = 0; k < 3; k++) {
          const w = V[k];
          this.p.push(w.x, w.y, w.z);
          if (o.smooth) { E1.fromBufferAttribute(nor, i + k).transformDirection(nrm); this.n.push(E1.x, E1.y, E1.z); } else this.n.push(N.x, N.y, N.z);
          this.c.push(col[0], col[1], col[2]);
          const sway = o.sway ? o.sway * Math.pow(Math.max(0, w.y) / 5, 1.3) : (o.swayFlat || 0);
          this.f.push(sway, o.glow || 0, sw ? sw.amp : 0, sw ? sw.phase || 0 : 0);
          this.v.push(sw ? sw.py || 0 : 0, sw ? sw.pz || 0 : 0, sw ? sw.axis || 0 : 0, sw ? sw.speed || 6 : 0);
        }
      }
      return this;
    }
    // x,y,z = Mitte unten
    box(x, y, z, w, h, d, color, o = {}) {
      return this.add(shape('box', () => new THREE.BoxGeometry(1, 1, 1)), color, { ...o, x, y: y + h / 2, z, sx: w, sy: h, sz: d });
    }
    cyl(x, y, z, rb, rt, h, n, color, o = {}) {
      const s = lod ? Math.max(3, Math.ceil(n * 0.6)) : n;
      const ratio = Math.round((rt / Math.max(rb, 1e-4)) * 100) / 100;
      return this.add(shape(`cyl${ratio}|${s}|${o.open ? 1 : 0}`, () => new THREE.CylinderGeometry(ratio, 1, 1, s, 1, Boolean(o.open))), color, { ...o, x, y: o.rx || o.rz ? y : y + h / 2, z, sx: rb, sy: h, sz: rb });   // liegende Zylinder: y = Mitte
    }
    ball(x, y, z, rx, ry, rz, color, o = {}) {
      const k = Math.max(0, (o.k === undefined ? 1 : o.k) - lod);
      return this.add(shape(`ico${k}`, () => new THREE.IcosahedronGeometry(1, k)), color, { ...o, x, y, z, sx: rx, sy: ry, sz: rz });
    }
    // Stab zwischen zwei Punkten
    beam(a, b, r1, r2, n, color, o = {}) {
      const A = new THREE.Vector3(...a); const B = new THREE.Vector3(...b);
      const dir = B.clone().sub(A); const len = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      const mid = A.add(B).multiplyScalar(0.5);
      const s = lod ? Math.max(3, Math.ceil(n * 0.6)) : n;
      const ratio = Math.round((r2 / Math.max(r1, 1e-4)) * 100) / 100;
      return this.add(shape(`cyl${ratio}|${s}|0`, () => new THREE.CylinderGeometry(ratio, 1, 1, s, 1)), color, { ...o, x: mid.x, y: mid.y, z: mid.z, q, sx: r1, sy: len, sz: r1 });
    }
    capsule(a, b, r, color, o = {}) {
      const A = new THREE.Vector3(...a); const B = new THREE.Vector3(...b);
      const dir = B.clone().sub(A); const len = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      const mid = A.add(B).multiplyScalar(0.5);
      const g = new THREE.CapsuleGeometry(r, len, 4, 10).toNonIndexed();
      return this.add(g, color, { smooth: true, ...o, x: mid.x, y: mid.y, z: mid.z, q, sx: o.wide || 1 });
    }
    tri(a, b, c, color, o = {}) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
      return this.add(g, color, o);
    }
    quad(a, b, c, d, color, o = {}) { return this.tri(a, b, c, color, o).tri(a, c, d, color, o); }
    // Satteldach über Grundriss w × d, First entlang z
    roof(x, y, z, w, h, d, color, o = {}) {
      const X = w / 2; const Z = d / 2; const oo = { ...o, x, y, z };
      this.quad([-X, 0, -Z], [-X, 0, Z], [0, h, Z], [0, h, -Z], color, oo);
      this.quad([X, 0, Z], [X, 0, -Z], [0, h, -Z], [0, h, Z], color, oo);
      const gable = o.gable || color;
      this.tri([-X * 0.94, 0, Z * 0.94], [X * 0.94, 0, Z * 0.94], [0, h * 0.94, Z * 0.94], gable, oo);
      this.tri([X * 0.94, 0, -Z * 0.94], [-X * 0.94, 0, -Z * 0.94], [0, h * 0.94, -Z * 0.94], gable, oo);
      return this;
    }
    ring(x, y, z, r, tube, color, o = {}) {
      const g = shape(`tor${Math.round((tube / r) * 100)}|${o.seg || 20}`, () => new THREE.TorusGeometry(1, tube / r, 6, o.seg || 20));
      return this.add(g, color, { ...o, x, y, z, sx: r, sy: r, sz: r });
    }
    merge(other, o = {}) { // andere Form verschoben/gedreht übernehmen
      const c = Math.cos(o.ry || 0); const s = Math.sin(o.ry || 0); const k = o.s || 1;
      for (let i = 0; i < other.p.length; i += 3) {
        const x = other.p[i] * k; const y = other.p[i + 1] * k; const z = other.p[i + 2] * k;
        this.p.push(x * c + z * s + (o.x || 0), y + (o.y || 0), -x * s + z * c + (o.z || 0));
        const nx = other.n[i]; const nz = other.n[i + 2];
        this.n.push(nx * c + nz * s, other.n[i + 1], -nx * s + nz * c);
      }
      for (const v of other.c) this.c.push(v);
      for (const v of other.f) this.f.push(v);
      for (let i = 0; i < other.v.length; i += 4) this.v.push(other.v[i] * k + (o.y || 0), other.v[i + 1] * k + (other.v[i + 2] === 1 ? (o.x || 0) : (o.z || 0)), other.v[i + 2], other.v[i + 3]);
      return this;
    }
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.f, 4));
      g.setAttribute('aPiv', new THREE.Float32BufferAttribute(this.v, 4));
      g.computeBoundingSphere(); g.computeBoundingBox();
      return g;
    }
  }

  // ===========================================================================
  // Pflanzen
  // ===========================================================================
  const K = {};
  const LEAF = { jit: 0.13, vary: 0.22 };

  function blobs(g, list, dark, light, o = {}) {
    list.forEach((b, i) => { const k = fine && b[3] >= 1.1 ? 2 : 1; g.ball(b[0], b[1], b[2], b[3], b[4] || b[3] * 0.85, b[5] || b[3], dark, { ...LEAF, jit: k === 2 ? 0.1 : 0.13, k, top: light, sway: 0.09, seed: i * 7, ry: i, ...o }); });
  }
  function tuft(g, n, h, spread, base, tip, o = {}) {
    const r = rng(n * 31 + Math.round(h * 100));
    const cnt = lod ? Math.ceil(n / 3) : n;
    for (let i = 0; i < cnt; i++) {
      const a = r() * 6.283; const d = Math.sqrt(r()) * spread; const x = Math.cos(a) * d; const z = Math.sin(a) * d;
      const hh = h * (0.7 + r() * 0.6); const w = (o.w || 0.036) * (lod ? 2 : 1); const lx = (r() - 0.5) * h * 0.7; const lz = (r() - 0.5) * h * 0.7; const b = r() * 3.14;
      const t = [x + lx, hh, z + lz];
      g.tri([x - Math.cos(b) * w, 0, z - Math.sin(b) * w], [x + Math.cos(b) * w, 0, z + Math.sin(b) * w], t, base, { paint: () => mix3(rgb(base), rgb(tip), 0.35 + r() * 0.65), sway: 0.5 * (o.sway || 1) });
      if (o.head) g.ball(t[0], t[1], t[2], o.hr || 0.07, (o.hr || 0.07) * (o.hy || 0.8), o.hr || 0.07, o.head[i % o.head.length], { k: 0, sway: 0.5 });
    }
  }

  K.cypress = (g) => {
    g.cyl(0, 0, 0, 0.22, 0.16, 1.2, 6, '#5b4330');
    g.ball(0, 5.2, 0, 1.05, 4.7, 1.05, '#22381f', { k: 2, jit: 0.08, vary: 0.25, top: '#6d8a3f', sway: 0.12 });
    g.ball(0.15, 2.6, 0.1, 1.2, 2.2, 1.15, '#1f351d', { ...LEAF, top: '#4c6a33', sway: 0.06 });
  };
  K.umbrella = (g) => {   // Schirmpinie
    g.beam([0, 0, 0], [0.3, 5.4, 0.1], 0.3, 0.2, 6, '#7a5a42'); g.beam([0.3, 5.2, 0.1], [-1.4, 6.8, 0.4], 0.14, 0.08, 5, '#7a5a42'); g.beam([0.3, 5.2, 0.1], [1.9, 6.9, -0.4], 0.14, 0.08, 5, '#7a5a42');
    blobs(g, [[0.2, 7.4, 0, 2.7, 1.05], [-1.7, 7.1, 0.6, 1.7, 0.8], [2.1, 7.2, -0.6, 1.8, 0.85], [0.4, 7.2, 1.8, 1.6, 0.8]], '#2e4a26', '#82a14a');
  };
  K.olive = (g) => {
    g.beam([0, 0, 0], [0.25, 1.3, 0.1], 0.34, 0.22, 6, '#6f6353', { jit: 0.1 }); g.beam([0.2, 1.2, 0.1], [-0.8, 2.3, 0.2], 0.16, 0.08, 5, '#6f6353'); g.beam([0.2, 1.2, 0.1], [1.0, 2.4, -0.3], 0.16, 0.08, 5, '#6f6353');
    blobs(g, [[-0.8, 2.9, 0.2, 1.15], [0.9, 3.0, -0.3, 1.2], [0.1, 3.5, 0.3, 1.25], [0.2, 2.7, 1.0, 0.9]], '#5c6e4c', '#b4c196');
  };
  K.vine = (g) => {       // Rebzeile, 8 m lang entlang z
    for (const z of [-4, 0, 4]) g.cyl(0, 0, z, 0.05, 0.05, 1.7, 4, '#7d6244');
    const r = rng(5);
    for (let i = 0; i < (lod ? 5 : 11); i++) { const z = -3.8 + i * (lod ? 1.9 : 0.76); g.ball((r() - 0.5) * 0.2, 1.05 + r() * 0.25, z, 0.42, 0.52, lod ? 1.1 : 0.55, '#47702a', { k: 1, jit: 0.2, vary: 0.35, top: r() > 0.75 ? '#c79a35' : '#93b340', sway: 0.12, seed: i }); }
    if (!lod) for (let i = 0; i < 9; i++) g.ball((r() > 0.5 ? 1 : -1) * 0.34, 0.75 + r() * 0.15, -3.6 + i * 0.86, 0.09, 0.15, 0.09, '#4a2358', { k: 0 });
  };
  K.poppy = (g) => tuft(g, 13, 0.62, 0.75, '#4f7431', '#7e9a45', { head: ['#d8261c', '#e8402a', '#c71f1a', '#f05a34'], hr: 0.1, hy: 0.6 });
  K.wheat = (g) => tuft(g, 18, 0.85, 0.7, '#b48a35', '#f0cf73', { head: ['#eac766', '#d9ae4c', '#f4d989', '#e0b957'], hr: 0.055, hy: 2.2 });
  K.lavender = (g) => tuft(g, 16, 0.6, 0.5, '#6f7d58', '#8f86c4', { head: ['#7d5fc0', '#9374d6', '#6a4fae', '#a68be0'], hr: 0.05, hy: 2.4 });
  K.grass = (g) => tuft(g, 34, 0.36, 1.1, '#5f7f33', '#a9bf5a');
  K.grassDry = (g) => tuft(g, 34, 0.55, 1.1, '#b39546', '#ecd48a');
  K.grassTall = (g) => tuft(g, 40, 0.95, 1.2, '#b8964a', '#f2dc96', { w: 0.034 });
  K.grassDark = (g) => tuft(g, 32, 0.34, 1.05, '#56683c', '#93a35c');
  K.reed = (g) => tuft(g, 12, 1.5, 0.6, '#5f7a35', '#a9b85c', { head: ['#6d4a2a', '#7b5634', '#5d3f24', '#6d4a2a'], hr: 0.06, hy: 2.6 });
  K.flowers = (g) => tuft(g, 12, 0.4, 0.7, '#4f7a34', '#7fa348', { head: ['#ffffff', '#f7c948', '#c77dff', '#ff8fab'], hr: 0.075, hy: 0.6 });
  K.flowersPink = (g) => tuft(g, 12, 0.35, 0.7, '#4f7a34', '#7fa348', { head: ['#ffd1e0', '#ff9fc0', '#ffffff', '#f77fae'], hr: 0.08, hy: 0.6 });
  K.lupine = (g) => tuft(g, 9, 0.7, 0.6, '#3f6b3a', '#5f8a4a', { head: ['#6a5acd', '#8f7bea', '#b08bf0', '#5548b8'], hr: 0.08, hy: 3 });
  K.rice = (g) => tuft(g, 26, 0.5, 1.2, '#6aa534', '#c2e266');
  K.maize = (g) => { tuft(g, 10, 2.1, 0.9, '#5c8a2f', '#a7c653', { w: 0.1, sway: 0.5 }); if (!lod) for (let i = 0; i < 4; i++) g.ball(Math.sin(i * 2) * 0.5, 1.2, Math.cos(i * 2) * 0.5, 0.08, 0.22, 0.08, '#f0c84a', { k: 0, sway: 0.2 }); };
  K.bush = (g) => blobs(g, [[0, 0.5, 0, 0.8, 0.65], [0.6, 0.4, 0.3, 0.55, 0.45], [-0.5, 0.35, -0.3, 0.5, 0.4]], '#3a5a2a', '#87a148');
  K.bushAutumn = (g) => blobs(g, [[0, 0.5, 0, 0.8, 0.65], [0.6, 0.4, 0.3, 0.55, 0.45], [-0.5, 0.35, -0.3, 0.5, 0.4]], '#8a2f1d', '#ee8a32');
  K.bushDry = (g) => blobs(g, [[0, 0.4, 0, 0.7, 0.45], [0.5, 0.3, 0.3, 0.45, 0.32]], '#7d6a35', '#c5ac5f');
  K.tea = (g) => {        // Teehecke, 8 m entlang z
    for (let i = 0; i < (lod ? 3 : 6); i++) g.ball(0, 0.35, -3.3 + i * (lod ? 3.3 : 1.33), 0.62, 0.62, lod ? 1.9 : 0.95, '#2f6a2c', { k: 1, jit: 0.08, vary: 0.25, top: '#9fcb4a' });
  };
  K.agave = (g) => { for (let i = 0; i < 11; i++) { const a = i * 2.4; const h = 0.5 + (i % 3) * 0.28; g.tri([Math.cos(a + 1.57) * 0.09, 0, Math.sin(a + 1.57) * 0.09], [-Math.cos(a + 1.57) * 0.09, 0, -Math.sin(a + 1.57) * 0.09], [Math.cos(a) * 0.7, h, Math.sin(a) * 0.7], '#7b9a7a', { top: '#c4d3a8' }); } };

  function crown(g, dark, light, trunk = '#4a3527', s = 1, o = {}) {
    g.beam([0, 0, 0], [0.12, 2.6 * s, 0.05], 0.24 * s, 0.15 * s, 6, trunk);
    g.beam([0.1, 2.2 * s, 0], [-1.2 * s, 3.8 * s, 0.4 * s], 0.1 * s, 0.05 * s, 4, trunk); g.beam([0.1, 2.2 * s, 0], [1.3 * s, 3.9 * s, -0.4 * s], 0.1 * s, 0.05 * s, 4, trunk);
    blobs(g, [[0, 4.6 * s, 0, 1.75 * s], [-1.5 * s, 4.0 * s, 0.5 * s, 1.25 * s], [1.55 * s, 4.1 * s, -0.4 * s, 1.3 * s], [0.3 * s, 3.8 * s, 1.4 * s, 1.15 * s], [-0.2 * s, 3.9 * s, -1.4 * s, 1.15 * s], [0.4 * s, 5.7 * s, 0.2 * s, 1.15 * s]], dark, light, o);
  }
  K.oak = (g) => crown(g, '#35562a', '#8fae48', '#5a4430', 1.15);
  K.sakura = (g) => {
    g.beam([0, 0, 0], [0.3, 1.7, 0.1], 0.3, 0.2, 6, '#5f4545', { jit: 0.06 });
    for (const [x, y, z] of [[-1.7, 3.3, 0.5], [1.9, 3.4, -0.5], [0.4, 3.9, 1.5], [0.2, 3.7, -1.5]]) g.beam([0.28, 1.6, 0.1], [x, y, z], 0.14, 0.05, 5, '#5f4545');
    blobs(g, [[0.2, 4.5, 0, 1.7, 1.25], [-1.9, 3.8, 0.6, 1.35, 1.0], [2.1, 3.9, -0.6, 1.4, 1.0], [0.5, 4.2, 1.8, 1.25, 0.95], [0.1, 4.0, -1.8, 1.3, 0.95], [-0.9, 5.0, -0.7, 1.05, 0.8], [1.2, 4.9, 0.8, 1.05, 0.8]], '#f088ae', '#ffdce8');
  };
  K.mapleR = (g) => crown(g, '#8e1f1a', '#f0562e', '#4d3828', 1.25);
  K.mapleO = (g) => crown(g, '#b5541a', '#ffb23e', '#4d3828', 1.3);
  K.mapleY = (g) => crown(g, '#b88a1d', '#ffe066', '#4d3828', 1.2);
  K.mapleJ = (g) => crown(g, '#a3201f', '#f2683c', '#3b2a22', 0.85);
  function birchLike(g, dark, light) {
    g.cyl(0, 0, 0, 0.13, 0.08, 6.4, 6, '#efece4', { paint: (a) => (hash3(Math.round(a.y * 9), 3, Math.round(a.x * 4)) > 0.8 ? '#3a3631' : '#efece4') });
    blobs(g, [[0, 5.2, 0, 1.15, 1.5], [0.6, 4.1, 0.3, 0.95, 1.05], [-0.6, 4.4, -0.3, 0.95, 1.1], [0.1, 6.5, 0, 0.75, 1.0]], dark, light, { sway: 0.14 });
  }
  K.birch = (g) => birchLike(g, '#5f8a35', '#c3da6b');
  K.birchG = (g) => birchLike(g, '#c48a1c', '#ffe27a');
  function conifer(g, dark, light, snow, tall = 1) {
    g.cyl(0, 0, 0, 0.2, 0.12, 1.4, 5, '#4d3a2b');
    const n = lod ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1); const y = 1.0 + f * 5.4 * tall; const r = 1.75 * (1 - f * 0.78); const h = (lod ? 3.0 : 2.1) * tall * (1 - f * 0.25);
      g.cyl(0, y, 0, r, 0.02, h, 8, dark, { jit: 0.06, vary: 0.2, top: snow ? '#f4f8fb' : light, sway: 0.05, ry: i * 0.7, seed: i });
    }
  }
  K.spruce = (g) => conifer(g, '#1e3f31', '#4d7d4c', false, 1.25);
  K.spruceS = (g) => conifer(g, '#31504a', '#ffffff', true, 1.2);
  K.larch = (g) => conifer(g, '#b6791c', '#ffd257', false, 1.25);
  K.jungle = (g) => {
    g.beam([0, 0, 0], [0.4, 5.2, 0], 0.32, 0.2, 6, '#54452f');
    blobs(g, [[0.4, 6.2, 0, 2.2, 1.2], [-1.4, 5.0, 0.6, 1.4, 0.9], [2.0, 5.2, -0.5, 1.5, 0.9], [0.2, 7.2, 0.4, 1.3, 0.9]], '#1f4a2c', '#6aa04a');
    for (let i = 0; i < 5; i++) g.beam([Math.cos(i * 1.3) * 1.5, 5.2, Math.sin(i * 1.3) * 1.5], [Math.cos(i * 1.3) * 1.6, 3.2 + (i % 2), Math.sin(i * 1.3) * 1.6], 0.03, 0.02, 3, '#7c9a55', { sway: 0.15 });
  };
  K.palm = (g) => {
    let p = [0, 0, 0]; const n = lod ? 3 : 6;
    for (let i = 1; i <= n; i++) { const f = i / n; const q = [Math.sin(f * 1.2) * 0.9, f * 6.6, 0]; g.beam(p, q, 0.24 - f * 0.08, 0.22 - f * 0.08, 6, i % 2 ? '#8b6a47' : '#9c7a54'); p = q; }
    const m = lod ? 7 : 12;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * 6.283 + (i % 2) * 0.2; const up = i % 2 ? 0.55 : 0.1; const c = Math.cos(a); const s = Math.sin(a);
      const pt = (d, y, w) => [[p[0] + c * d - s * w, p[1] + y, s * d + c * w], [p[0] + c * d + s * w, p[1] + y, s * d - c * w]];
      const A = pt(0.1, 0, 0.1); const B = pt(1.5, 0.45 + up, 0.42); const D = pt(2.7, -0.05 + up, 0.34); const E = [p[0] + c * 3.5, p[1] - 1.05 + up, s * 3.5];
      const o = { sway: 0.13, vary: 0.2 };
      g.quad(A[0], A[1], B[1], B[0], '#3f7a34', o); g.quad(B[0], B[1], D[1], D[0], '#5a9a3c', o); g.tri(D[0], D[1], E, '#86b84e', o);
    }
    for (let i = 0; i < 4; i++) g.ball(p[0] + Math.cos(i * 1.6) * 0.3, p[1] - 0.25, Math.sin(i * 1.6) * 0.3, 0.17, 0.3, 0.17, '#b5651d', { k: 0 });
  };
  K.acacia = (g) => {
    g.beam([0, 0, 0], [0.2, 1.8, 0], 0.26, 0.2, 6, '#5a4531');
    for (const [x, y, z] of [[-2.2, 4.4, 0.4], [2.4, 4.6, -0.5], [0.5, 4.9, 1.8], [0.2, 4.6, -1.9]]) g.beam([0.2, 1.7, 0], [x, y, z], 0.14, 0.05, 5, '#5a4531');
    blobs(g, [[0.2, 5.1, 0, 3.0, 0.5, 2.7], [-2.3, 4.7, 0.5, 1.9, 0.4, 1.6], [2.6, 4.9, -0.5, 2.0, 0.42, 1.7], [0.6, 5.4, 0.6, 1.9, 0.4, 1.7]], '#4c5f25', '#a7ad4a', { sway: 0.05, jit: 0.1 });
  };
  K.baobab = (g) => {
    g.cyl(0, 0, 0, 1.7, 1.15, 5.6, 11, '#7e6957', { jit: 0.05, vary: 0.15, top: '#a78d74' });
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9; const r = 2.6 + (i % 3) * 0.7; const x = Math.cos(a) * r; const z = Math.sin(a) * r; const y = 7.2 + (i % 2) * 0.8;
      g.beam([Math.cos(a) * 0.8, 5.3, Math.sin(a) * 0.8], [x, y, z], 0.4, 0.13, 5, '#977e67');
      g.ball(x, y + 0.45, z, 1.05, 0.5, 1.0, '#6b7a30', { ...LEAF, top: '#b0b558', sway: 0.05, seed: i });
    }
  };
  K.bamboo = (g) => {
    const r = rng(9);
    for (let i = 0; i < (lod ? 4 : 8); i++) {
      const x = (r() - 0.5) * 2.2; const z = (r() - 0.5) * 2.2; const h = 9 + r() * 4; const lx = (r() - 0.5) * 2.4; const c = r() > 0.5 ? '#6f9a3f' : '#8fb552';
      g.beam([x, 0, z], [x + lx * 0.3, h * 0.55, z], 0.09, 0.08, 5, c, { sway: 0.06, paint: (a) => (Math.abs((a.y * 9) % 1) < 0.12 ? '#c9d59a' : c) });
      g.beam([x + lx * 0.3, h * 0.55, z], [x + lx, h, z + (r() - 0.5)], 0.08, 0.03, 5, c, { sway: 0.06 });
      const leaves = lod ? 3 : 9;
      for (let k = 0; k < leaves; k++) {
        const f = 0.5 + (k / leaves) * 0.5; const px = x + lx * f * f; const py = h * f; const a = r() * 6.28; const L = 0.9 + r() * 0.7;
        g.tri([px, py + 0.1, z], [px + Math.cos(a) * L * 0.5 - Math.sin(a) * 0.22, py + 0.1, z + Math.sin(a) * L * 0.5 + Math.cos(a) * 0.22], [px + Math.cos(a) * L, py - 0.45, z + Math.sin(a) * L], r() > 0.5 ? '#9cc457' : '#6fa23e', { sway: 0.12 });
        g.tri([px, py + 0.1, z], [px + Math.cos(a) * L * 0.5 + Math.sin(a) * 0.22, py + 0.1, z + Math.sin(a) * L * 0.5 - Math.cos(a) * 0.22], [px + Math.cos(a) * L, py - 0.45, z + Math.sin(a) * L], '#84b34a', { sway: 0.12 });
      }
    }
  };
  function rhodo(g, dark, light) {
    g.beam([0, 0, 0], [0.3, 1.8, 0], 0.2, 0.13, 5, '#5b4438'); g.beam([0.2, 1.4, 0], [-0.9, 2.6, 0.3], 0.1, 0.05, 4, '#5b4438');
    blobs(g, [[0.2, 3.1, 0, 1.45, 1.15], [-1.0, 2.6, 0.4, 1.0, 0.85], [1.2, 2.7, -0.3, 1.05, 0.9]], '#25462c', '#54803f');
    const r = rng(17);
    if (!lod) for (let i = 0; i < 26; i++) { const a = r() * 6.28; const e = 0.1 + r() * 1.2; const R = 1.5; g.ball(0.1 + Math.cos(a) * R * Math.cos(e) * 1.15, 2.9 + Math.sin(e) * R * 0.95, Math.sin(a) * R * Math.cos(e), 0.24, 0.2, 0.24, dark, { k: 0, top: light, sway: 0.08 }); }
    else blobs(g, [[0.2, 3.5, 0, 1.3, 0.9]], dark, light);
  }
  K.rhodoR = (g) => rhodo(g, '#c01f3a', '#ff5f6d');
  K.rhodoP = (g) => rhodo(g, '#d6498a', '#ffb3d1');

  // ===========================================================================
  // Steine, Eis, Lava
  // ===========================================================================
  K.rock = (g) => { g.ball(0, 0.35, 0, 0.9, 0.65, 0.75, '#6f6b64', { jit: 0.16, vary: 0.15, top: '#aaa79c' }); g.ball(0.8, 0.15, 0.4, 0.4, 0.3, 0.4, '#6f6b64', { jit: 0.16, top: '#a09c92' }); };
  K.rockRed = (g) => { g.ball(0, 0.35, 0, 0.9, 0.7, 0.75, '#8a432b', { jit: 0.16, vary: 0.15, top: '#d98a5a' }); g.ball(0.8, 0.15, 0.4, 0.4, 0.3, 0.4, '#8a432b', { jit: 0.16, top: '#c9774a' }); };
  K.rockMoss = (g) => { g.ball(0, 0.35, 0, 1.0, 0.65, 0.85, '#3b3d3b', { jit: 0.16, vary: 0.2, top: '#8fa04a' }); g.ball(-0.9, 0.2, 0.3, 0.5, 0.35, 0.5, '#3b3d3b', { jit: 0.16, top: '#7d9140' }); };
  K.rockSnow = (g) => { g.ball(0, 0.4, 0, 1.0, 0.75, 0.85, '#4d5560', { jit: 0.16, top: '#ffffff', vary: 0.08 }); };
  K.lavaRock = (g) => {
    g.ball(0, 0.4, 0, 1.2, 0.8, 1.0, '#1b1a1d', { jit: 0.2, vary: 0.3, top: '#3b3638' });
    g.ball(0, 0.12, 0, 1.28, 0.3, 1.08, '#ff5a1a', { jit: 0.12, top: '#ffb02e', glow: 2 });
    g.ball(1.2, 0.25, 0.4, 0.55, 0.45, 0.5, '#1b1a1d', { jit: 0.2, top: '#3b3638' });
  };
  K.basalt = (g) => {
    const r = rng(3);
    for (let i = 0; i < (lod ? 7 : 16); i++) { const a = i * 2.4; const d = Math.sqrt(i) * 0.62; const h = 4.6 - d * 1.0 + r() * 1.2; g.cyl(Math.cos(a) * d, 0, Math.sin(a) * d, 0.42, 0.42, Math.max(0.5, h), 6, '#2b2c31', { top: '#6c6e74', vary: 0.2 }); }
  };
  K.ice = (g) => { g.ball(0, 0.7, 0, 1.2, 1.3, 0.9, '#4fa9d6', { k: 1, jit: 0.22, vary: 0.1, top: '#f2fbff', glow: 0.25 }); g.ball(1.1, 0.3, 0.5, 0.6, 0.7, 0.5, '#6bbbe0', { jit: 0.22, top: '#ffffff', glow: 0.25 }); };
  K.iceberg = (g) => { g.ball(0, 1.1, 0, 4.2, 3.2, 3.0, '#3f9bcc', { k: 1, jit: 0.2, vary: 0.1, top: '#ffffff', glow: 0.3 }); g.ball(3.0, 0.6, 1.2, 2.0, 1.8, 1.7, '#55abd6', { jit: 0.22, top: '#ffffff', glow: 0.3 }); };
  K.cairn = (g) => { let y = 0; [0.55, 0.46, 0.38, 0.28, 0.2].forEach((r, i) => { g.ball(Math.sin(i * 3) * 0.06, y + r * 0.45, 0, r, r * 0.5, r * 0.9, '#7f7a72', { jit: 0.1, top: '#b5b0a5', seed: i }); y += r * 0.85; }); };

  // ===========================================================================
  // Bauten
  // ===========================================================================
  const WIN = { glow: 1 };
  function windows(g, x, y, z, nx, ny, dx, dy, w, h, axis, color = '#ffcf7a') {
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const o = (i - (nx - 1) / 2) * dx;
      if (axis === 'z') g.box(x + o, y + j * dy, z, w, h, 0.06, color, WIN); else g.box(x, y + j * dy, z + o, 0.06, h, w, color, WIN);
    }
  }
  K.farmhouse = (g) => {
    g.box(0, 0, 0, 7, 4.2, 9, '#d9a566', { top: '#e9c28a' }); g.roof(0, 4.2, 0, 8, 1.7, 10, '#b5552f', { gable: '#e0b27a', vary: 0.12 });
    g.box(5, 0, -1.5, 4, 2.8, 5, '#cf9a5c', { top: '#e0b67e' }); g.roof(5, 2.8, -1.5, 4.8, 1.2, 5.8, '#a94c2a', { gable: '#d8a86e', vary: 0.12 });
    windows(g, -3.52, 1.2, 0, 3, 2, 2.6, 1.6, 0.8, 1, 'x'); windows(g, 0, 1.2, 4.52, 2, 2, 2.6, 1.6, 0.8, 1, 'z'); windows(g, 0, 1.2, -4.52, 2, 2, 2.6, 1.6, 0.8, 1, 'z'); windows(g, 7.02, 1.0, -1.5, 2, 1, 2, 1.6, 0.8, 0.9, 'x');
    g.box(1.5, 4.6, 2, 0.7, 1.9, 0.7, '#b98352');
  };
  function townHouse(g, w, h, d, wall, light, roof) {
    g.box(0, 0, 0, w, h, d, wall, { top: light }); g.roof(0, h, 0, w + 0.7, 1.3, d + 0.7, roof, { gable: light, vary: 0.12 });
    const f = Math.floor(h / 2.6);
    windows(g, -w / 2 - 0.02, 1.2, 0, 3, f, d / 3.4, 2.5, 0.75, 1.1, 'x'); windows(g, w / 2 + 0.02, 1.2, 0, 3, f, d / 3.4, 2.5, 0.75, 1.1, 'x'); windows(g, 0, 1.2, d / 2 + 0.02, 2, f, 2.2, 2.5, 0.75, 1.1, 'z');
    for (const s of [-1, 1]) if (!lod) for (let i = 0; i < 3; i++) g.box(s * (w / 2 + 0.05), 1.1, (i - 1) * (d / 3.4) + 0.62, 0.08, 1.3, 0.35, '#5f7f52');
  }
  K.townA = (g) => townHouse(g, 7, 6.6, 8, '#d3a269', '#ecc998', '#a94c2a');
  K.townB = (g) => townHouse(g, 6, 8.6, 7, '#c98d63', '#e5b48c', '#9f4526');
  K.townC = (g) => townHouse(g, 7.5, 5.6, 9, '#e0c08a', '#f3dcb2', '#b5552f');
  K.tower = (g) => { g.box(0, 0, 0, 4.4, 24, 4.4, '#b9895a', { top: '#e6bd8a', vary: 0.1 }); for (const [x, z] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7], [0, 1.7], [0, -1.7], [1.7, 0], [-1.7, 0]]) g.box(x, 24, z, 1, 1.2, 1, '#dcb07c'); windows(g, -2.22, 14, 0, 1, 3, 1, 3.4, 0.6, 1.4, 'x'); windows(g, 2.22, 14, 0, 1, 3, 1, 3.4, 0.6, 1.4, 'x'); windows(g, 0, 14, 2.22, 1, 3, 1, 3.4, 0.6, 1.4, 'z'); };
  K.campanile = (g) => { g.box(0, 0, 0, 5, 17, 5, '#c99a68', { top: '#efcf9f' }); g.box(0, 17, 0, 5.6, 0.5, 5.6, '#a97b4e'); for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) g.box(x, 17.5, z, 0.9, 3, 0.9, '#e6c08e'); g.cyl(0, 18.2, 0, 0.75, 0.35, 1.1, 8, '#c99b2f'); g.cyl(0, 20.5, 0, 3.7, 0.05, 3.2, 4, '#a94c2a', { ry: 0.785 }); };
  K.wallStone = (g) => { for (let i = 0; i < (lod ? 3 : 7); i++) g.box((i % 2) * 0.06, 0, -3.4 + i * (lod ? 3.4 : 1.15), 0.55, 0.85 + (i % 3) * 0.07, lod ? 3.4 : 1.12, '#8f8574', { jit: 0.05, top: '#bdb29c', vary: 0.2 }); };
  K.hay = (g) => { g.cyl(0, 0.85, 0, 0.85, 0.85, 1.4, 12, '#d8ae4e', { rz: Math.PI / 2, vary: 0.25 }); };
  K.gateTown = (g) => { g.box(-6.4, 0, 0, 3.6, 10, 4, '#c69561', { top: '#e2b780', vary: 0.1 }); g.box(6.4, 0, 0, 3.6, 10, 4, '#c69561', { top: '#e2b780', vary: 0.1 }); g.box(0, 6.6, 0, 9.6, 3.4, 3.4, '#d3a46d', { top: '#e8c08c', vary: 0.1 }); for (let i = 0; i < 8; i++) g.box(-7 + i * 2, 10, 0, 1, 1, 3.4, '#dcb07c'); windows(g, -6.4, 4, 2.02, 1, 2, 1, 3, 0.7, 1.4, 'z'); windows(g, 6.4, 4, 2.02, 1, 2, 1, 3, 0.7, 1.4, 'z'); };

  // --- Montepulciano: Palazzi, Stadttor, Kirchen (Front zeigt nach +x, zur Strasse) ---
  // Glas: am Tag dunkel, nachts warm (negatives Leuchten = nur nachts, dafür kräftig)
  const GLASS = '#5a4526'; const LIT = { glow: -8 };
  function arch(g, x, y, z, r, h, color, o = {}) { // Bogenöffnung in einer Front: Rechteck mit Halbkreis
    g.box(x, y, z, o.t || 0.12, h, r * 2, color, o); g.cyl(x, y + h, z, r, r, o.t || 0.12, lod ? 8 : 14, color, { ...o, rz: Math.PI / 2 });
  }
  function wallLamp(g, x, y, z) {
    if (lod) { g.box(x + 0.6, y - 0.3, z, 0.26, 0.4, 0.26, '#ffcf8a', { glow: 1.4 }); return; }
    g.beam([x, y + 0.25, z], [x + 0.62, y + 0.25, z], 0.03, 0.03, 4, '#2b2622'); g.beam([x, y - 0.15, z], [x + 0.4, y + 0.25, z], 0.02, 0.02, 4, '#2b2622');
    g.cyl(x + 0.62, y - 0.32, z, 0.12, 0.19, 0.42, 4, '#ffd59a', { glow: 1.4, ry: 0.785 }); g.cyl(x + 0.62, y + 0.1, z, 0.24, 0.03, 0.16, 4, '#2b2622', { ry: 0.785 });
  }
  function palazzo(g, o) {
    const { len, w, h, fl, n, wall, light } = o; const st = o.stone || '#dcc9a2'; const d = len + 1.4; const X = w / 2; const r = rng(o.seed || 3); const gf = o.gf || 3.9; const fh = (h - gf - 0.4) / (fl - 1);
    g.box(0, -2.5, 0, w, h + 2.5, d, wall, { top: light }); g.box(0, h - 0.05, 0, w + 0.75, 0.32, d + 0.06, o.eave || '#8a6a4c');
    g.roof(0, h + 0.27, 0, w + 1.2, o.rh || 1.5, d + 0.1, o.roof || '#a5502f', { gable: light, vary: 0.16, top: '#bd6a42' });
    g.box(X, -2.5, 0, 0.16, 3.3, d + 0.02, o.base || '#9d8a6b'); g.box(X, gf, 0, 0.22, 0.2, d + 0.04, st);
    if (!lod) for (let i = 0; i < n; i++) if (o.ped || i % 2 === 0) g.box(-X - 0.02, gf + 1, (i - (n - 1) / 2) * (len / n), 0.06, 1.4, 0.9, GLASS, LIT);
    const dz = (len - 0.6) / n; const wh = Math.min(1.75, fh * 0.56);
    for (let j = 0; j < fl - 1; j++) for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * dz; const y = gf + j * fh + fh * 0.24; const on = r() < 0.62;
      if (!lod) { g.box(X, y - 0.16, z, 0.14, wh + 0.32, 1.26, st); if (o.ped && j === 0) g.tri([X + 0.12, y + wh + 0.2, z - 0.82], [X + 0.12, y + wh + 0.2, z + 0.82], [X + 0.12, y + wh + 0.62, z], st); else g.box(X + 0.04, y + wh + 0.12, z, 0.22, 0.12, 1.42, st); g.box(X + 0.06, y - 0.18, z, 0.26, 0.1, 1.42, st); }
      g.box(X + (lod ? 0.02 : 0.05), y, z, 0.1, wh, 0.92, on ? GLASS : '#3c3a38', on ? LIT : {});
      if (!lod) { g.box(X + 0.1, y, z, 0.03, wh, 0.05, '#4a3626'); if (o.shut) for (const s of [-1, 1]) g.box(X + 0.1, y - 0.02, z + s * 0.72, 0.07, wh + 0.04, 0.46, o.shut, { vary: 0.12 }); }
      if (!lod && o.flowers && j === 0) { g.box(X + 0.26, y - 0.3, z, 0.26, 0.22, 1.1, '#a5552f'); for (let k = 0; k < 6; k++) g.ball(X + 0.28 + (k % 2) * 0.08, y - 0.02 + (k % 3) * 0.05, z - 0.45 + k * 0.18, 0.12, 0.11, 0.12, k % 3 === 1 ? '#5f8f3a' : k % 2 ? '#e0344e' : '#f0607a', { k: 0, sway: 0.01 }); }
    }
    if (o.lines && !lod) { for (let y = 0.95; y < gf - 0.2; y += 0.48) g.box(X + 0.005, y, 0, 0.03, 0.06, d, '#a58f69'); for (const s of [-1, 1]) for (let y = 0.6, k = 0; y < h - 0.5; y += 0.55, k++) g.box(X + 0.01, y, s * (len / 2 - 0.1), 0.1, 0.48, k % 2 ? 0.55 : 0.85, st, { vary: 0.08 }); }
    if (fl > 3) g.box(X, gf + fh * 2, 0, 0.18, 0.14, d + 0.04, st);
  }
  K.palA = (g) => { // Palazzo aus Travertin mit grossem Portal
    palazzo(g, { len: 10, w: 8.2, h: 12.6, fl: 3, n: 4, wall: '#cdb385', light: '#ead5aa', ped: 1, lines: 1, seed: 3, gf: 4.4 });
    if (!lod) for (const z of [-3.5, 3.5]) { g.box(4.16, 1.5, z, 0.12, 1.5, 1.1, '#e4d2ac'); g.box(4.2, 1.6, z, 0.12, 1.3, 0.85, '#38322b'); for (let k = -1; k < 2; k++) g.box(4.28, 1.6, z + k * 0.26, 0.04, 1.3, 0.04, '#1f1c19'); }
    arch(g, 4.12, -0.4, 0, 1.45, 3.0, '#ead8b2', { t: 0.2 }); arch(g, 4.2, -0.4, 0, 1.08, 2.8, '#4a2f1c', { t: 0.14 }); if (!lod) { g.box(4.29, -0.4, 0, 0.04, 3.7, 0.05, '#2b1b10'); for (const s of [-1, 1]) g.ball(4.32, 1.2, s * 0.25, 0.06, 0.06, 0.06, '#c9a13b', { k: 0 }); }
    wallLamp(g, 4.15, 3.6, 2.2); wallLamp(g, 4.15, 3.6, -2.2);
  };
  K.palB = (g) => { // schmales Backsteinhaus mit Laden
    palazzo(g, { len: 7.4, w: 7.8, h: 13.8, fl: 4, n: 3, wall: '#a9653f', light: '#cf8f63', shut: '#3f5d42', seed: 11 });
    g.box(3.94, 0.5, 0.9, 0.12, 2.3, 3.4, '#5b3b24'); g.box(4.0, 0.75, 0.9, 0.1, 1.85, 3.0, '#7a5a30', { glow: -6 }); g.box(3.96, -0.4, -2.3, 0.12, 3.0, 1.3, '#54371f');
    const n = lod ? 1 : 7; for (let i = 0; i < n; i++) { const a = 0.9 - 1.9 + (i / n) * 3.8; const b = a + 3.8 / n; g.quad([4.0, 3.55, a], [4.0, 3.55, b], [5.05, 2.75, b], [5.05, 2.75, a], i % 2 ? '#f4ead4' : '#a3283a'); g.quad([5.05, 2.75, a], [5.05, 2.75, b], [5.05, 2.5, b], [5.05, 2.5, a], i % 2 ? '#f4ead4' : '#a3283a'); }
    if (!lod) { for (let i = 0; i < 5; i++) { g.cyl(4.45, -0.1, -0.3 + i * 0.6, 0.17, 0.2, 0.5, 7, i % 2 ? '#b8643a' : '#c98a4a'); g.ball(4.45, 0.55, -0.3 + i * 0.6, 0.2, 0.2, 0.2, ['#e8b23a', '#7fa348', '#d8452e', '#f08c2e', '#8f3f8a'][i], { k: 1, jit: 0.2 }); } }
    wallLamp(g, 3.95, 4.0, -2.9);
  };
  K.palC = (g) => { // Enoteca: ockerfarbener Putz, Blumen, Weinfässer
    palazzo(g, { len: 9, w: 8, h: 10.8, fl: 3, n: 3, wall: '#d39c50', light: '#efcb8c', shut: '#6b4a2c', flowers: 1, seed: 5 });
    arch(g, 4.05, -0.4, 0, 1.25, 2.6, '#dcc9a2', { t: 0.16 }); arch(g, 4.1, -0.4, 0, 0.95, 2.5, '#6b4a26', { t: 0.14, glow: -5 }); for (const z of [-3, 3]) { arch(g, 4.05, 1.0, z, 0.85, 1.1, '#dcc9a2', { t: 0.12 }); arch(g, 4.1, 1.05, z, 0.65, 1.0, GLASS, { t: 0.1, ...LIT }); }
    g.box(4.1, 3.05, 0, 0.1, 0.55, 3.4, '#5a1f2b'); if (!lod) { g.box(4.17, 3.18, 0, 0.03, 0.05, 2.8, '#e9d3a0'); g.box(4.17, 3.42, 0, 0.03, 0.05, 2.8, '#e9d3a0'); for (const z of [-1.75, 1.75]) { const t = new Geo(); K.botte(t); g.merge(t, { x: 4.62, y: -0.05, z, s: 0.82 }); } }
    wallLamp(g, 4.05, 3.7, 2.3); wallLamp(g, 4.05, 3.7, -2.3);
  };
  K.palD = (g) => { // rosa Haus mit Loggia unter dem Dach und Durchgang
    palazzo(g, { len: 8, w: 7.9, h: 11.6, fl: 3, n: 3, wall: '#c08a6c', light: '#e8bd9d', shut: '#4e6a58', seed: 8, roof: '#9c4a2c' });
    arch(g, 4.0, -0.4, 1.6, 1.35, 2.4, '#dcc9a2', { t: 0.16 }); arch(g, 4.06, -0.4, 1.6, 1.1, 2.35, '#2b231c', { t: 0.14 }); g.box(4.0, -0.4, -2.2, 0.12, 2.9, 1.2, '#4e6a58');
    g.box(4.0, 9.35, 0, 0.12, 1.75, 7.2, '#3a2d23'); for (let i = 0; i < 5; i++) g.cyl(4.08, 9.35, -3.2 + i * 1.6, 0.14, 0.12, 1.75, 6, '#ead8b2'); g.box(4.08, 9.2, 0, 0.3, 0.16, 7.4, '#dcc9a2');
    if (!lod) { for (const [z, c] of [[-1.3, '#b3202c'], [1.3, '#f1c232']]) g.quad([4.5, 8.2, z - 0.45], [4.5, 8.2, z + 0.45], [4.5, 6.2, z + 0.45], [4.5, 6.2, z - 0.45], c, { swayFlat: 0.05 }); g.beam([4.0, 8.25, -1.9], [4.5, 8.25, -1.9], 0.03, 0.03, 4, '#3a2d23'); g.beam([4.5, 8.25, -1.9], [4.5, 8.25, 1.9], 0.03, 0.03, 4, '#3a2d23'); }
    wallLamp(g, 4.0, 3.4, -0.6);
  };
  K.portaPrato = (g) => { // Stadttor: schräge Bastionen, Bogen, Kranz mit Konsolen
    const c = '#9a8462'; const l = '#c9b288';
    for (const s of [-1, 1]) {
      g.cyl(s * 9.4, -3, 0, 6.6, 5.6, 12.6, 4, c, { ry: 0.785, top: l, vary: 0.06 }); g.box(s * 9.4, 9.6, 0, 8.6, 1.3, 8.6, l, { vary: 0.05 });
      if (!lod) for (let i = 0; i < 8; i++) for (const z of [4.35, -4.35]) g.box(s * 9.4 - 3.9 + i * 1.1, 8.9, z, 0.5, 0.75, 0.5, '#b39c73');
      for (let j = 0; j < (lod ? 0 : 5); j++) g.box(s * 9.4, 1 + j * 1.6, 0, 8.9 - j * 0.32, 0.07, 8.9 - j * 0.32, '#84704f');
      g.box(s * 5.2, -1, 0, 1.4, 5.2, 5.4, l, { vary: 0.05 });
    }
    const N = lod ? 8 : 16; const R = 4.55; const y0 = 4.0; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI; const b = ((i + 1) / N) * Math.PI; const A = [-Math.cos(a) * R, y0 + Math.sin(a) * R * 0.86]; const B = [-Math.cos(b) * R, y0 + Math.sin(b) * R * 0.86]; for (const z of [2.7, -2.7]) { g.quad([A[0], A[1], z], [B[0], B[1], z], [B[0], 11.2, z], [A[0], 11.2, z], '#b9a27a', { vary: 0.05 }); g.quad([A[0], A[1], z * 1.02], [B[0], B[1], z * 1.02], [B[0] * 1.13, y0 + (B[1] - y0) * 1.13, z * 1.02], [A[0] * 1.13, y0 + (A[1] - y0) * 1.13, z * 1.02], i % 2 ? '#e0cda4' : '#cdb88c'); } g.quad([A[0], A[1], 2.7], [B[0], B[1], 2.7], [B[0], B[1], -2.7], [A[0], A[1], -2.7], '#8d7856'); }
    g.box(0, 11.1, 0, 10.6, 0.5, 6.4, l); g.box(0, 11.6, 0, 9.8, 1.1, 5.6, '#b9a27a', { top: l }); g.box(0, 12.7, 0, 10.2, 0.3, 6, l);
    for (const z of [2.86, -2.86]) { g.ball(0, 9.7, z, 0.75, 0.95, 0.12, '#ead8b2', { k: 1 }); if (!lod) for (let i = 0; i < 6; i++) { const a = i * 1.047; g.ball(Math.cos(a) * 0.36, 9.72 + Math.sin(a) * 0.46, z * 1.05, 0.13, 0.13, 0.09, i === 1 ? '#3a5f9c' : '#b3202c', { k: 0 }); } }
    for (const s of [-1, 1]) g.box(s * 4.3, 3.2, 2.95, 0.3, 0.5, 0.3, '#ffcf8a', { glow: 1.4 });
  };
  K.mura = (g) => { // Stadtmauer, 8 m lang entlang z
    const n = lod ? 1 : 4; for (let i = 0; i < n; i++) g.box(0, -4, -4 + (i + 0.5) * (8.1 / n), 1.6, 12, 8.12 / n, '#a08a66', { top: '#d3bd92', vary: 0.12, rz: 0 });
    g.box(0.35, -4, 0, 1.6, 6.6, 8.1, '#94805e', { top: '#b39d76' }); g.box(0, 8, 0, 2.0, 0.4, 8.12, '#d8c49a'); if (!lod) { for (let i = 0; i < 5; i++) g.box(0.8, 7.4, -3.3 + i * 1.65, 0.4, 0.6, 0.4, '#b9a37b'); for (const [y, z] of [[2.9, -2.4], [4.6, 1.6], [6.0, -0.6], [3.7, 3.0]]) g.ball(0.95, y, z, 0.3, 0.35, 0.45, '#5f7a35', { k: 1, jit: 0.25, top: '#8ea54a', sway: 0.03 }); }
  };
  K.muraTorre = (g) => { g.cyl(0, -5, 0, 4.4, 3.8, 16, lod ? 8 : 14, '#a08a66', { top: '#d3bd92', vary: 0.1 }); g.cyl(0, 11, 0, 4.3, 4.3, 1.0, lod ? 8 : 14, '#cdb78c'); g.cyl(0, 12, 0, 4.6, 0.2, 2.2, lod ? 8 : 14, '#a5502f', { vary: 0.14 }); };
  K.marzocco = (g) => { // Säule mit dem Löwen
    g.box(0, -0.5, 0, 1.5, 1.0, 1.5, '#cbb890', { top: '#e6d6b0' }); g.box(0, 0.5, 0, 1.1, 0.5, 1.1, '#e0cfa8'); g.cyl(0, 1.0, 0, 0.42, 0.36, 5.4, 12, '#d8c69c', { top: '#efe2c0', smooth: true }); g.box(0, 6.4, 0, 1.05, 0.35, 1.05, '#e6d6b0');
    const c = '#e3d2aa'; g.ball(0, 7.25, 0.25, 0.32, 0.36, 0.42, c, { k: 1, smooth: true }); g.capsule([0, 7.2, 0.1], [0, 7.95, -0.2], 0.28, c); g.ball(0, 8.2, -0.3, 0.36, 0.38, 0.34, '#cdb988', { k: 1, jit: 0.1 }); g.ball(0, 8.15, -0.5, 0.2, 0.2, 0.2, c, { k: 1 }); for (const s of [-1, 1]) g.beam([s * 0.17, 7.6, -0.25], [s * 0.18, 6.78, -0.38], 0.09, 0.08, 6, c); g.box(0.3, 6.75, -0.45, 0.12, 0.75, 0.5, '#f0e6cc');
  };
  K.pulcinella = (g) => { // Uhrturm mit der Figur, die auf die Glocke schlägt
    g.box(0, -2.5, 0, 6.2, 17, 6.2, '#a8794f', { top: '#c79a69' }); for (const y of [4.2, 8.6, 14.3]) g.box(0, y, 0, 6.5, 0.3, 6.5, '#e0cda4'); g.box(0, 14.5, 0, 5.2, 0.5, 5.2, '#c9a878');
    g.cyl(3.16, 11.6, 0, 1.45, 1.45, 0.14, 20, '#e0cda4', { rz: Math.PI / 2 }); g.cyl(3.24, 11.6, 0, 1.22, 1.22, 0.12, 20, '#fbf4df', { rz: Math.PI / 2, glow: -1.6 }); g.box(3.36, 11.55, 0.3, 0.06, 0.12, 0.8, '#231c16'); g.box(3.36, 11.55, 0, 0.06, 0.95, 0.12, '#231c16');
    arch(g, 3.14, -0.4, 0, 1.2, 2.6, '#4a2f1c', { t: 0.14 }); for (const z of [-1.6, 1.6]) g.box(3.14, 5.6, z, 0.1, 1.7, 0.9, GLASS, LIT);
    for (const z of [0.1, 2.2]) g.box(1.9, 15, z, 0.16, 2.8, 0.16, '#2f2a26'); g.box(1.9, 17.7, 1.15, 0.16, 0.16, 2.3, '#2f2a26'); g.cyl(1.9, 16.0, 1.15, 0.95, 0.42, 1.3, 12, '#8a6b2e', { top: '#c9a24a', smooth: true }); g.ball(1.9, 17.35, 1.15, 0.42, 0.3, 0.42, '#c9a24a', { k: 1 });
    // Figur vorn an der Kante, damit man sie von der Gasse aus sieht
    const f = new Geo(); const w = '#f7f3e8'; for (const s of [-1, 1]) f.beam([0, 0, s * 0.2], [0, 1, s * 0.12], 0.17, 0.2, 7, w); f.ball(0, 1.45, 0, 0.42, 0.7, 0.42, w, { k: 1, smooth: true }); f.ball(0, 2.3, 0, 0.26, 0.3, 0.26, '#e2b48c', { k: 1 }); f.ball(0.12, 2.32, 0, 0.2, 0.18, 0.2, '#17130f', { k: 1 }); f.tri([0.28, 2.36, -0.1], [0.28, 2.36, 0.1], [0.62, 2.14, 0], '#17130f'); f.cyl(0, 2.5, 0, 0.24, 0.05, 0.75, 9, w);
    f.beam([0, 1.85, -0.2], [0.2, 2.3, -0.65], 0.09, 0.08, 6, w); const sw = { amp: 0.42, phase: 0, py: 1.8, pz: 0.15, axis: 0, speed: 2.6 }; f.beam([0, 1.8, 0.15], [0, 2.25, 0.75], 0.09, 0.08, 6, w, { swing: sw }); f.beam([0, 2.25, 0.75], [0, 2.1, 1.3], 0.04, 0.04, 5, '#5a3a22', { swing: sw }); f.box(0, 1.92, 1.36, 0.26, 0.36, 0.26, '#4a4540', { swing: sw });
    g.merge(f, { x: 2.5, y: 14.95, z: -0.9, s: 1.35 });
  };
  function merli(g, x0, x1, z0, z1, y, c, step = 1.7) { for (let x = x0; x <= x1 + 0.01; x += step) for (const z of [z0, z1]) g.box(x, y, z, 0.85, 1.1, 0.5, c); for (let z = z0 + step; z < z1 - 0.2; z += step) for (const x of [x0, x1]) g.box(x, y, z, 0.5, 1.1, 0.85, c); }
  K.comunale = (g) => { // Palazzo Comunale: Zinnen, Turm über der Mitte
    const c = '#c2ae83'; const l = '#d3c092';
    g.box(0, -2.5, 0, 14, 17.5, 24, c, { top: l }); for (const y of [5.2, 10]) g.box(7.02, y, 0, 0.24, 0.28, 24.1, l);
    for (let y = 0.6; y < 5 && !lod; y += 0.55) g.box(7.02, y, 0, 0.05, 0.07, 24, '#94815d'); g.box(0, 14.6, 0, 15.4, 1.5, 25.4, '#c6b388', { top: l }); if (!lod) for (let i = 0; i < 15; i++) g.box(7.35, 13.8, -11.2 + i * 1.6, 0.7, 0.8, 0.55, '#a8946b'); merli(g, -7.3, 7.3, -12.3, 12.3, 16.1, '#e0d0a6', lod ? 3.6 : 1.8);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) { const z = -9.5 + i * 3.8; arch(g, 7.05, 6.2 + j * 4.7, z, 0.85, 1.5, l, { t: 0.18 }); arch(g, 7.12, 6.3 + j * 4.7, z, 0.62, 1.4, GLASS, { t: 0.14, ...LIT }); }
    arch(g, 7.06, -0.4, 0, 1.9, 3.0, l, { t: 0.24 }); arch(g, 7.14, -0.4, 0, 1.45, 2.8, '#3d2817', { t: 0.2 }); for (const z of [-8.5, -4.8, 4.8, 8.5]) g.box(7.06, 2.1, z, 0.14, 1.3, 1.1, '#38322b');
    g.box(2.5, 15, 0, 5, 13, 5, c, { top: l }); g.cyl(5.06, 20.5, 0, 1.5, 1.5, 0.16, 20, l, { rz: Math.PI / 2 }); g.cyl(5.14, 20.5, 0, 1.25, 1.25, 0.14, 20, '#fbf4df', { rz: Math.PI / 2, glow: -1.6 }); g.box(5.26, 20.45, 0.35, 0.06, 0.12, 0.8, '#231c16'); g.box(5.26, 20.5, 0, 0.06, 0.95, 0.12, '#231c16');
    g.box(2.5, 27.4, 0, 6.2, 1.2, 6.2, '#c6b388', { top: l }); merli(g, -0.3, 5.3, -2.8, 2.8, 28.6, l, 1.86); g.box(2.5, 28.6, 0, 2.8, 4.2, 2.8, c, { top: l }); g.box(2.5, 32.8, 0, 3.4, 0.5, 3.4, l); merli(g, 1.1, 3.9, -1.4, 1.4, 33.3, l, 1.4); g.cyl(2.5, 33.3, 0, 0.05, 0.04, 3.4, 4, '#3a332a'); for (let k = 0; k < 4; k++) g.quad([2.5, 36.6, k * 0.5], [2.5, 36.6, k * 0.5 + 0.5], [2.5, 35.5, k * 0.5 + 0.5], [2.5, 35.5, k * 0.5], k < 2 ? '#b3202c' : '#f4ead4', { swayFlat: 0.03 + k * 0.05 });
  };
  K.duomo = (g) => { // Dom mit der unvollendeten, rauen Ziegelfassade
    const c = '#8f6a48'; const l = '#b98f66'; g.box(-1, -2.5, 0, 24, 15.5, 25, '#a07a55', { top: '#c79e74' }); g.roof(-1, 12.9, 0, 26, 2.6, 24, '#a5502f', { ry: Math.PI / 2, vary: 0.14 }); g.box(-1, 12.6, 0, 24, 5.9, 12, '#a07a55', { top: '#c79e74' }); g.roof(-1, 18.5, 0, 13.4, 2.4, 24, '#a5502f', { ry: Math.PI / 2, vary: 0.14, gable: '#b98f66' });
    const r = rng(21); const rows = lod ? 6 : 15; for (let j = 0; j < rows; j++) { const y = -0.5 + j * (18.6 / rows); const hh = 18.6 / rows; const half = y < 11.6 ? 12.8 : y < 13.6 ? 9.4 : 7; const n = lod ? 2 : 6; for (let i = 0; i < n; i++) { const wz = (half * 2) / n; g.box(11 + r() * 0.35, y, -half + (i + 0.5) * wz, 1.0, hh + 0.02, wz + 0.02, c, { top: l, vary: 0.1 }); } }
    for (const y of [5.9, 11.8, 18.1]) g.box(11.4, y, 0, 1.3, 0.35, y > 12 ? 14.4 : 26, '#a88258'); for (const [z, q, h] of [[0, 1.9, 4.4], [-8, 1.3, 3.2], [8, 1.3, 3.2]]) { arch(g, 11.72, -0.4, z, q + 0.4, h + 0.2, '#dcc9a2', { t: 0.2 }); arch(g, 11.82, -0.4, z, q, h, '#4a2f1c', { t: 0.2 }); } g.cyl(11.75, 14.6, 0, 1.7, 1.7, 0.3, 16, '#cdb88c', { rz: Math.PI / 2 }); g.cyl(11.9, 14.6, 0, 1.35, 1.35, 0.2, 16, GLASS, { rz: Math.PI / 2, ...LIT });
    for (let i = 0; i < 5; i++) g.box(13.4 - i * 0.45, -1.6, 0, 3.2 - i * 0.5, 0.75 + i * 0.2, 25 - i * 0.7, '#cfbd95', { top: '#e8d9b5' }); g.box(4, -2, -15.4, 6, 19, 6, '#94704c', { top: '#b98f66', vary: 0.08 }); g.box(4, 17, -15.4, 6.5, 0.6, 6.5, '#c79e74');
  };
  K.pozzo = (g) => { // Brunnen mit zwei Säulen, Greifen und Löwen
    g.cyl(0, -0.6, 0, 2.6, 2.6, 0.75, 8, '#cbb890', { top: '#e6d6b0' }); g.cyl(0, 0.15, 0, 1.25, 1.1, 1.15, 8, '#d8c69c', { top: '#efe2c0' }); g.cyl(0, 1.3, 0, 1.4, 1.4, 0.18, 8, '#efe2c0'); for (const s of [-1, 1]) { g.cyl(0, 0.15, s * 1.75, 0.28, 0.24, 3.9, 10, '#dccba0', { smooth: true }); g.box(0, 4.05, s * 1.75, 0.75, 0.3, 0.75, '#efe2c0'); g.ball(0, 5.35, s * 1.35, 0.3, 0.42, 0.34, '#d8c69c', { k: 1, jit: 0.1 }); g.ball(0, 5.8, s * 1.15, 0.2, 0.22, 0.22, '#d8c69c', { k: 1 }); g.tri([0, 5.4, s * 1.5], [0, 6.2, s * 1.95], [0, 5.1, s * 1.9], '#e6d6b0'); }
    g.box(0, 4.35, 0, 0.85, 0.6, 4.6, '#dccba0', { top: '#efe2c0' }); g.box(0.1, 5.0, 0, 0.3, 1.2, 1.0, '#e6d6b0'); g.beam([0, 4.3, 0], [0, 2.2, 0], 0.025, 0.025, 4, '#3a332a'); g.cyl(0, 1.75, 0, 0.2, 0.26, 0.45, 8, '#6b5136');
  };
  K.sanBiagio = (g) => { // Zentralbau aus goldenem Travertin mit grauer Kuppel
    const c = '#dfc186'; const l = '#e9cf98'; const s2 = '#f3e0b2';
    g.box(0, -3, 0, 25, 3.4, 25, '#b99a64', { top: '#d8bf8a' }); g.box(0, 0, 0, 13, 17.5, 13, c, { top: l });
    for (let k = 0; k < 4; k++) {
      const t = new Geo(); t.box(0, 0, 8.6, 11.4, 14.6, 5, c, { top: l }); for (const y of [7.4, 14.4]) t.box(0, y, 8.7, 12.2, 0.55, 5.6, s2); t.roof(0, 14.95, 8.6, 12.4, 3.0, 5.6, '#a88f68', { gable: l }); for (const x of [-5.3, -2.7, 2.7, 5.3]) { t.box(x, 0.2, 11.2, 0.8, 7.2, 0.3, s2); t.box(x, 7.9, 11.2, 0.75, 6.5, 0.28, s2); }
      arch2(t, 0, 0, 11.14, 1.3, 3.4, '#5a3a22'); t.box(0, 9.3, 11.16, 1.6, 2.6, 0.14, '#5b4c39'); t.tri([-1.4, 12.3, 11.3], [1.4, 12.3, 11.3], [0, 13.1, 11.3], s2); for (const x of [-4, 4]) { t.box(x, 9.4, 11.14, 1.1, 1.9, 0.14, s2); } g.merge(t, { ry: k * Math.PI / 2 });
    }
    g.cyl(0, 17.5, 0, 6.7, 6.7, 0.9, lod ? 14 : 28, s2); g.cyl(0, 18.4, 0, 5.9, 5.9, 5.4, lod ? 14 : 28, c, { top: l, smooth: true }); const n = lod ? 8 : 16; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283; g.cyl(Math.cos(a) * 6.05, 18.4, Math.sin(a) * 6.05, 0.26, 0.24, 5.2, 6, l); if (i % 2 === 0) g.box(Math.cos(a + 0.196) * 5.95, 19.6, Math.sin(a + 0.196) * 5.95, 1.0, 2.6, 0.2, '#5b4c39', { ry: -a - 0.196 + Math.PI / 2 }); } g.cyl(0, 23.7, 0, 6.6, 6.6, 0.7, lod ? 14 : 28, s2);
    g.add(shape('dome2', () => new THREE.SphereGeometry(1, 24, 9, 0, 6.2832, 0, Math.PI / 2)), '#8d9294', { x: 0, y: 24.3, z: 0, sx: 5.9, sy: 6.2, sz: 5.9, smooth: true, top: '#bcc2c2' }); g.cyl(0, 30.2, 0, 1.3, 1.2, 2.6, 8, l, { top: l }); g.cyl(0, 32.8, 0, 1.5, 0.1, 1.9, 8, '#8d9294'); g.ball(0, 34.9, 0, 0.28, 0.28, 0.28, '#d9b44d', { k: 1 }); g.box(0, 35.1, 0, 0.1, 1.2, 0.1, '#d9b44d'); g.box(0, 35.7, 0, 0.1, 0.1, 0.7, '#d9b44d');
    const tw = (x, z, full) => { g.box(x, 0, z, 5, full ? 15 : 14.4, 5, c, { top: l }); for (const y of [7.4, 14.4]) g.box(x, y, z, 5.6, 0.5, 5.6, s2); if (!full) return; g.box(x, 15, z, 4.4, 7, 4.4, c, { top: l }); g.box(x, 21.8, z, 5, 0.5, 5, s2); for (const [a, b] of [[2.25, 0], [-2.25, 0]]) arch(g, x + a, 16.4, z + b, 0.8, 2.6, '#4a3d2d', { t: 0.14 }); for (const b of [2.25, -2.25]) arch2(g, x, 16.4, z + b, 0.8, 2.6, '#4a3d2d'); g.cyl(x, 22.3, z, 2.3, 2.1, 2.6, 8, l); g.cyl(x, 24.9, z, 2.3, 0.1, 4.2, 8, '#c9b081', { top: '#e6d6b0' }); };
    tw(9.4, -9.4, true); tw(9.4, 9.4, false);
  };
  function arch2(g, x, y, z, r, h, color, o = {}) { g.box(x, y, z, r * 2, h, 0.14, color, o); g.cyl(x, y + h, z, r, r, 0.14, lod ? 8 : 14, color, { ...o, rx: Math.PI / 2 }); }
  K.botte = (g) => { for (const [y, a, b] of [[0, 0.36, 0.45], [0.5, 0.45, 0.36]]) g.cyl(0, y, 0, a, b, 0.5, 12, '#8a5a30', { paint: (p) => (Math.floor(Math.atan2(p.z, p.x) * 5) % 2 ? '#96632f' : '#7d4f29') }); for (const [y, q] of [[0.08, 0.385], [0.32, 0.435], [0.64, 0.435], [0.88, 0.385]]) g.cyl(0, y, 0, q, q, 0.06, 12, '#4a4643'); g.cyl(0, 0.98, 0, 0.33, 0.33, 0.03, 12, '#a9743f'); };
  K.botteRoll = (g) => { const t = new Geo(); K.botte(t); for (let i = 0; i < t.p.length; i += 3) { const [x, y] = [t.p[i], t.p[i + 1] - 0.5]; t.p[i] = y; t.p[i + 1] = -x; const [a, b] = [t.n[i], t.n[i + 1]]; t.n[i] = b; t.n[i + 1] = -a; } g.merge(t); g.box(0, 0.36, 0, 0.2, 0.1, 0.3, '#f4ead4'); };
  // Menschen: Zuschauer winken, die Spingitori rollen ihr Fass den Corso hinauf
  function person(g, o) {
    const sk = o.skin || '#dba57e'; for (const s of [-1, 1]) g.capsule([0, 0.08, s * 0.1], [0, 0.82, s * 0.09], 0.075, o.leg); if (o.skirt) g.cyl(0, 0.45, 0, 0.3, 0.17, 0.5, 9, o.top); g.capsule([0, 0.95, 0], [0, 1.35, 0], 0.17, o.top, { wide: 0.8 }); g.ball(0, 1.64, 0, 0.115, 0.135, 0.115, sk, { k: 1, smooth: true }); g.ball(-0.03, 1.7, 0, 0.125, 0.115, 0.13, o.hair, { k: 1 }); if (o.hat) { g.cyl(0, 1.73, 0, 0.27, 0.27, 0.025, 12, o.hat); g.cyl(0, 1.75, 0, 0.13, 0.11, 0.12, 10, o.hat); }
    g.capsule([0, 1.38, -0.2], [0.05, 1.0, -0.27], 0.05, o.top); const sw = { amp: 0.4, phase: o.ph || 0, py: 1.38, pz: 0.2, axis: 0, speed: o.sp || 7 }; g.capsule([0, 1.38, 0.2], [0.05, 1.7, 0.36], 0.05, o.top, { swing: sw }); g.capsule([0.05, 1.7, 0.36], [0.08, 1.98, 0.34], 0.04, sk, { swing: sw });
    if (o.flag) { g.beam([0.08, 1.9, 0.34], [0.1, 2.75, 0.4], 0.015, 0.015, 4, '#6b4a2f', { swing: sw }); g.quad([0.1, 2.75, 0.4], [0.1, 2.72, 0.95], [0.1, 2.3, 0.92], [0.1, 2.33, 0.38], o.flag, { swing: sw }); }
  }
  K.fanA = (g) => person(g, { top: '#c8372d', leg: '#2f3b4c', hair: '#3a2418', flag: '#f2c200' });
  K.fanB = (g) => person(g, { top: '#f1e6cf', leg: '#c9a878', hair: '#6b4a2c', skirt: 1, hat: '#e6cf98', ph: 2, sp: 6 });
  K.fanC = (g) => person(g, { top: '#2f7f7a', leg: '#4a4038', hair: '#d9d3c8', ph: 4, sp: 8, skin: '#c98d66' });
  function pusher(g, c, trim) { // läuft gebückt, Hände am Fass (vorne = −z)
    const sk = '#d69c74'; for (const s of [-1, 1]) { const sw = { amp: 0.62, phase: s > 0 ? 0 : Math.PI, py: 0.92, pz: 0.12, axis: 0, speed: 10 }; g.capsule([s * 0.1, 0.9, 0.12], [s * 0.1, 0.5, 0.02], 0.08, '#f4ead4', { swing: sw }); g.capsule([s * 0.1, 0.5, 0.02], [s * 0.1, 0.1, 0.2], 0.05, sk, { swing: sw }); g.box(s * 0.1, 0.0, 0.14, 0.09, 0.08, 0.24, '#e8e8e8', { swing: sw }); }
    g.capsule([0, 0.95, 0.12], [0, 1.26, -0.24], 0.17, c); g.box(0, 1.0, 0.0, 0.36, 0.08, 0.36, trim, { rx: -0.8 }); g.ball(0, 1.48, -0.42, 0.11, 0.13, 0.12, sk, { k: 1, smooth: true }); g.ball(0, 1.55, -0.4, 0.12, 0.1, 0.13, '#2f2018', { k: 1 }); g.box(0, 1.52, -0.42, 0.25, 0.05, 0.27, trim); for (const s of [-1, 1]) { g.capsule([s * 0.2, 1.24, -0.26], [s * 0.2, 1.02, -0.52], 0.05, c); g.capsule([s * 0.2, 1.02, -0.52], [s * 0.17, 0.92, -0.78], 0.04, sk); }
  }
  K.spinA = (g) => pusher(g, '#b3202c', '#f2c200'); K.spinB = (g) => pusher(g, '#2456a6', '#ffffff'); K.spinC = (g) => pusher(g, '#2f8f5b', '#f4ead4');
  K.bandiere = (g) => { const cs = ['#b3202c', '#f2c200', '#2456a6', '#f4ead4', '#2f8f5b', '#e2702f']; const n = lod ? 9 : 17; const P = (f) => [-5.4 + f * 10.8, 7.9 - Math.sin(f * Math.PI) * 0.9, 0]; for (let i = 0; i < n; i++) { const a = P(i / n); const b = P((i + 1) / n); g.beam(a, b, 0.018, 0.018, 3, '#efe6d2'); g.tri([a[0] + 0.05, a[1], 0], [b[0] - 0.05, b[1], 0], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.75, 0], cs[i % 6], { swayFlat: 0.07 }); } };
  K.bucato = (g) => { const P = (f) => [-5.4 + f * 10.8, 8.6 - Math.sin(f * Math.PI) * 0.7, 0]; for (let i = 0; i < 8; i++) g.beam(P(i / 8), P((i + 1) / 8), 0.015, 0.015, 3, '#d9d2c2'); const cs = ['#ffffff', '#9fc3dd', '#f3d9dc', '#ffffff', '#e8c46a', '#ffffff', '#c86a5a']; cs.forEach((c, i) => { const p = P(0.18 + i * 0.1); const h = i % 3 === 0 ? 1.5 : 0.85; g.quad([p[0] - 0.4, p[1], 0], [p[0] + 0.4, p[1], 0], [p[0] + 0.38, p[1] - h, 0], [p[0] - 0.38, p[1] - h, 0], c, { swayFlat: 0.08 }); if (i % 3 === 1) for (const s of [-1, 1]) g.quad([p[0] + s * 0.38, p[1], 0], [p[0] + s * 0.7, p[1] - 0.3, 0], [p[0] + s * 0.58, p[1] - 0.5, 0], [p[0] + s * 0.38, p[1] - 0.32, 0], c, { swayFlat: 0.08 }); }); };
  K.vaso = (g) => { g.cyl(0, 0, 0, 0.24, 0.34, 0.5, 9, '#b5633a', { top: '#cf8152' }); g.cyl(0, 0.48, 0, 0.38, 0.38, 0.08, 9, '#cf8152'); g.cyl(0, 0.5, 0, 0.05, 0.04, 0.6, 5, '#6b4f38'); g.ball(0, 1.35, 0, 0.42, 0.42, 0.42, '#3f6b2f', { ...LEAF, k: 1, top: '#7fa348', sway: 0.06 }); if (!lod) for (let i = 0; i < 6; i++) g.ball(Math.cos(i * 2.2) * 0.4, 1.2 + (i % 3) * 0.18, Math.sin(i * 2.2) * 0.4, 0.075, 0.09, 0.075, '#f7d038', { k: 0 }); };
  K.cafe = (g) => { g.cyl(0, 0, 0, 0.3, 0.3, 0.06, 10, '#3a332a'); g.cyl(0, 0, 0, 0.035, 0.03, 2.6, 5, '#e8dfca'); const cs = ['#f4ead4', '#a3283a']; for (let i = 0; i < 8; i++) { const a = i * 0.785; const b = a + 0.785; g.tri([0, 2.95, 0], [Math.cos(a) * 1.55, 2.3, Math.sin(a) * 1.55], [Math.cos(b) * 1.55, 2.3, Math.sin(b) * 1.55], cs[i % 2], { swayFlat: 0.01 }); } g.cyl(0, 0.7, 0, 0.55, 0.55, 0.05, 12, '#f7f2e6'); if (!lod) { for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; const x = Math.cos(a) * 0.95; const z = Math.sin(a) * 0.95; g.box(x, 0.42, z, 0.4, 0.05, 0.4, '#8a5a30', { ry: -a }); for (const [p, q] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) g.beam([x + p, 0, z + q], [x + p, 0.43, z + q], 0.02, 0.02, 3, '#5a3a20'); g.box(Math.cos(a) * 1.15, 0.47, Math.sin(a) * 1.15, 0.05, 0.45, 0.4, '#8a5a30', { ry: -a }); } g.cyl(0.15, 0.75, 0.1, 0.045, 0.04, 0.28, 6, '#26402a'); g.cyl(-0.15, 0.75, 0.05, 0.03, 0.04, 0.16, 6, '#8c1d3f'); g.ball(0.05, 0.83, -0.2, 0.06, 0.07, 0.06, '#ffcf8a', { k: 0, glow: 1.4 }); } };
  K.lampione = (g) => { g.cyl(0, -0.4, 0, 0.17, 0.1, 0.9, 8, '#26221e'); g.cyl(0, 0.4, 0, 0.055, 0.045, 3.1, 6, '#26221e'); g.box(0, 3.35, 0, 0.05, 0.05, 0.9, '#26221e'); for (const z of [-0.45, 0.45]) { g.cyl(0, 3.4, z, 0.11, 0.18, 0.4, 4, '#ffd59a', { glow: 1.4, ry: 0.785 }); g.cyl(0, 3.8, z, 0.23, 0.03, 0.16, 4, '#26221e', { ry: 0.785 }); } };
  K.podere = (g) => { const t = new Geo(); K.farmhouse(t); g.merge(t, { s: 1.15 }); for (let i = 0; i < 7; i++) { const a = 0.5 + i * 0.75; const c = new Geo(); K.cypress(c); g.merge(c, { x: Math.cos(a) * (11 + (i % 2) * 2), y: -0.8, z: Math.sin(a) * (11 + (i % 3)), s: 0.85 + (i % 3) * 0.14 }); } const u = new Geo(); K.umbrella(u); g.merge(u, { x: -8, y: -0.5, z: -9, s: 1.1 }); };
  K.cantina = (g) => { // Weingut mit Bogentoren
    g.box(0, -2, 0, 11, 7.6, 22, '#cfa468', { top: '#ecca92' }); g.roof(0, 5.6, 0, 12.4, 2.4, 23, '#a5502f', { gable: '#e6c188', vary: 0.14, top: '#bd6a42' }); g.box(0, 0, 0, 7, 11.5, 7, '#d6ad72', { top: '#f0d09a' }); g.cyl(0, 11.5, 0, 5.6, 0.1, 2.2, 4, '#a5502f', { ry: 0.785 }); for (const z of [-8.6, -5.6, 5.6, 8.6]) { arch(g, 5.52, -0.4, z, 1.1, 2.3, '#4a2f1c', { t: 0.14 }); g.box(5.52, 4.0, z, 0.1, 1.0, 0.8, GLASS, LIT); } arch(g, 5.52, -0.4, 0, 1.7, 2.9, '#dcc9a2', { t: 0.2 }); arch(g, 5.62, -0.4, 0, 1.35, 2.8, '#4a2f1c', { t: 0.14 }); for (let i = 0; i < 9; i++) { const t = new Geo(); K.botte(t); g.merge(t, { x: 7.6 + (i % 3) * 0.95, y: -0.1 + (i > 5 ? 0.98 : 0), z: 3 + (i % 3) * 0.1 + Math.floor(i / 3) * (i > 5 ? 0.5 : 1.0) }); } };
  // --- Gracciano und die Vororte: Landhäuser, Wohnblock, Kirchen (Front zeigt nach +x, zur Strasse) ---
  function casa(g, o) {
    const { w, d, h, wall, light } = o; g.box(0, -2, 0, w, h + 2, d, wall, { top: light }); g.box(0, h - 0.04, 0, w + 0.9, 0.18, d + 0.9, '#8a6a4c'); g.roof(0, h + 0.12, 0, w + 1.1, o.rh || 1.6, d + 1.1, o.roof || '#a9532f', { gable: light, vary: 0.14, top: '#bf6c44' }); g.box(-w * 0.2, h + 0.5, d * 0.22, 0.7, 1.7, 0.7, light);
    const fl = o.fl || 2; const n = o.n || 3; const fh = h / fl; const X = w / 2;
    for (let j = 0; j < fl; j++) for (let i = 0; i < n; i++) {
      const z = (i - (n - 1) / 2) * (d / n); const y = j * fh + fh * 0.32; const door = j === 0 && i === (o.door === undefined ? 1 : o.door);
      if (door) { g.box(X, -0.2, z, 0.14, 2.5, 1.25, '#6b4a2c'); if (!lod) g.box(X + 0.5, 2.45, z, 1.2, 0.12, 2.0, o.roof || '#a9532f'); continue; }
      g.box(X, y, z, 0.1, 1.3, 0.95, '#4a5560', LIT); g.box(-X, y, z, 0.1, 1.3, 0.95, '#4a5560', LIT); if (!lod) { for (const s of [-1, 1]) g.box(X + 0.06, y - 0.03, z + s * 0.74, 0.07, 1.36, 0.48, o.shut, { vary: 0.12 }); g.box(X + 0.05, y - 0.14, z, 0.24, 0.1, 1.2, '#e6dcc6'); }
    }
    if (!lod) for (const s of [-1, 1]) for (let j = 0; j < fl; j++) g.box(0.6, j * fh + fh * 0.32, s * (d / 2), 0.95, 1.3, 0.1, '#4a5560', LIT);
  }
  K.casaA = (g) => { casa(g, { w: 8.5, d: 11, h: 6, wall: '#dcb676', light: '#f0d6a4', shut: '#4b6b4a' }); g.box(1, 0, 7.4, 5, 2.7, 4, '#d3ab6c', { top: '#e8cc98' }); g.roof(1, 2.7, 7.4, 5.8, 1.0, 4.8, '#a9532f', { gable: '#e8cc98', vary: 0.12 }); g.box(3.55, -0.1, 7.4, 0.12, 2.2, 2.6, '#7a5a3a'); };
  K.casaB = (g) => { casa(g, { w: 9, d: 10, h: 6.6, wall: '#e2d5bb', light: '#f7eedb', shut: '#7a4a2e', roof: '#9f4c2c' }); g.box(4.9, 2.9, 0, 1.3, 0.16, 6, '#d8cbb0'); if (!lod) { for (let i = 0; i < 13; i++) g.box(5.5, 3.06, -2.9 + i * 0.483, 0.04, 0.85, 0.04, '#3a3530'); g.box(5.5, 3.9, 0, 0.07, 0.06, 6, '#3a3530'); for (let i = 0; i < 6; i++) g.ball(5.55, 3.2, -2.5 + i, 0.22, 0.2, 0.34, i % 2 ? '#e0344e' : '#f08ca0', { k: 0, jit: 0.1, sway: 0.01 }); } };
  K.casaC = (g) => { casa(g, { w: 8, d: 12.5, h: 5.8, wall: '#c98f6b', light: '#e9bb98', shut: '#efe6d2', n: 4, door: 2, rh: 1.8 }); arch(g, 4.05, -0.2, -5, 0.9, 1.6, '#8a6a4c', { t: 0.1 }); };
  K.condo = (g) => { // Wohnhaus mit vier Stockwerken und Balkonen
    casa(g, { w: 11, d: 18, h: 12.6, fl: 4, n: 5, wall: '#d9bd8e', light: '#eed9b2', shut: '#5d6f5c', door: 2, rh: 1.9 });
    for (let j = 1; j < 4; j++) for (const z of [-5.4, 5.4]) { g.box(6.0, j * 3.15 + 0.35, z, 1.2, 0.14, 4.6, '#cfc0a0'); g.box(6.58, j * 3.15 + 0.49, z, 0.05, 0.85, 4.6, '#b8a682'); }
  };
  K.siepe = (g) => { // Hecke mit Mäuerchen, 8 m entlang z
    g.box(0, -0.6, 0, 0.35, 1.0, 8.1, '#c9b48c', { top: '#ddcba6', vary: 0.06 }); const n = lod ? 3 : 8; for (let i = 0; i < n; i++) g.ball(-0.02, 0.85, -4 + (i + 0.5) * (8 / n), 0.42, 0.55, 5.2 / n, '#4c7a35', { k: 1, jit: 0.16, top: '#83a94c', sway: 0.02 });
  };
  K.lampada = (g) => { g.cyl(0, -0.3, 0, 0.1, 0.07, 6.6, 6, '#7d8388'); g.beam([0, 6.2, 0], [1.7, 6.6, 0], 0.05, 0.04, 5, '#7d8388'); g.box(1.9, 6.55, 0, 0.75, 0.12, 0.28, '#a9afb3'); g.box(1.9, 6.5, 0, 0.55, 0.05, 0.2, '#ffe9bd', { glow: 1.4 }); };
  K.agnese = (g) => { // Sant’Agnese: Fassade mit hellen und dunklen Streifen, Glockenturm
    const a = '#d9c9a0'; const b = '#a08a68'; const H1 = 12.5; g.box(-9, -2.5, 0, 22, H1 + 1.5, 11.6, '#b98f63', { top: '#d3ad80' }); g.roof(-9, H1 - 1, 0, 12.6, 3.0, 22, '#a5502f', { ry: Math.PI / 2, vary: 0.14, gable: a });
    const n = lod ? 9 : 22; const top = H1 + 3.4; for (let i = 0; i < n; i++) { const y0 = -0.6 + (i * (top + 0.6)) / n; const y1 = -0.6 + ((i + 1) * (top + 0.6)) / n; const half = y0 < H1 - 0.6 ? 6.6 : 6.6 * (1 - (y0 - H1 + 0.6) / 4.2); g.box(2.2, y0, 0, 0.9, y1 - y0 + 0.01, half * 2, i % 2 ? a : b, { vary: 0.05 }); }
    arch(g, 2.72, -0.3, 0, 1.55, 3.6, '#e9dcb8', { t: 0.24 }); arch(g, 2.82, -0.3, 0, 1.15, 3.4, '#4a2f1c', { t: 0.2 }); g.tri([2.95, 5.6, -2.1], [2.95, 5.6, 2.1], [2.95, 7.8, 0], '#e9dcb8'); g.cyl(2.7, 9.6, 0, 1.55, 1.55, 0.25, 18, '#e9dcb8', { rz: Math.PI / 2 }); g.cyl(2.82, 9.6, 0, 1.2, 1.2, 0.2, 18, '#4a5560', { rz: Math.PI / 2, ...LIT });
    for (const s of [-1, 1]) { g.box(2.3, -0.6, s * 6.4, 1.3, H1 + 0.8, 0.9, a, { top: '#e9dcb8' }); g.cyl(2.3, H1 + 0.2, s * 6.4, 0.6, 0.05, 1.8, 4, '#e9dcb8', { ry: 0.785 }); } g.box(3.4, -0.9, 0, 2.6, 0.7, 9, '#d8c9a4', { top: '#e9dcb8' });
    g.box(-12, -2.5, 8.6, 4.6, 21, 4.6, '#b08058', { top: '#cfa277' }); for (const [x, z] of [[2.32, 0], [-2.32, 0]]) arch(g, -12 + x, 14.6, 8.6 + z, 0.75, 1.9, '#3f342a', { t: 0.12 }); g.box(-12, 18.4, 8.6, 5.1, 0.4, 5.1, a); g.cyl(-12, 18.8, 8.6, 3.5, 0.08, 3.6, 4, '#a5502f', { ry: 0.785, vary: 0.12 });
  };
  K.agostino = (g) => { // Sant’Agostino: helle Travertinfassade mit Nischen und Relief über dem Portal
    const c = '#e6d8b6'; const l = '#f5ebd2'; const s2 = '#cdbb92'; g.box(-9, -2.5, 0, 20, 17.5, 13, '#b8936a', { top: '#d3b184' }); g.roof(-9, 15, 0, 14, 3, 20, '#a5502f', { ry: Math.PI / 2, vary: 0.14 }); g.box(1.4, -2.5, 0, 1.4, 17.9, 14.2, c, { top: l }); for (const [y, t] of [[5.9, 0.7], [10.9, 0.6], [15.2, 0.7]]) g.box(1.6, y, 0, 1.7, t, 14.7, l);
    for (const z of [-6.5, -3.0, 3.0, 6.5]) { g.box(2.15, -0.4, z, 0.35, 6.3, 0.8, l); g.box(2.15, 6.6, z, 0.3, 4.3, 0.75, l); g.box(2.15, 11.5, z, 0.3, 3.7, 0.7, l); } for (const z of [-4.75, 4.75]) for (const [y, h, r] of [[1.4, 2.4, 0.75], [7.2, 2.0, 0.7]]) { arch(g, 2.12, y, z, r, h, l, { t: 0.16 }); arch(g, 2.18, y + 0.1, z, r - 0.22, h - 0.15, s2, { t: 0.12 }); }
    arch(g, 2.16, -0.4, 0, 1.75, 3.5, l, { t: 0.26 }); arch(g, 2.28, -0.4, 0, 1.3, 3.1, '#4a2f1c', { t: 0.2 }); for (const [z, y, h] of [[0, 3.55, 1.1], [-0.65, 3.45, 0.85], [0.65, 3.45, 0.85]]) { g.ball(2.45, y + h * 0.35, z, 0.16, h * 0.45, 0.22, '#f3efe4', { k: 1 }); g.ball(2.47, y + h * 0.85, z, 0.13, 0.15, 0.13, '#f3efe4', { k: 1 }); }
    g.cyl(2.14, 8.8, 0, 1.5, 1.5, 0.2, 18, l, { rz: Math.PI / 2 }); g.cyl(2.22, 8.8, 0, 1.15, 1.15, 0.18, 18, '#4a5560', { rz: Math.PI / 2, ...LIT }); g.tri([2.2, 15.9, -7.3], [2.2, 15.9, 7.3], [2.2, 19.4, 0], c); g.tri([0.8, 15.9, 7.3], [0.8, 15.9, -7.3], [0.8, 19.4, 0], c); g.quad([2.3, 15.9, 7.5], [0.7, 15.9, 7.5], [0.7, 19.7, 0], [2.3, 19.7, 0], l); g.quad([0.7, 15.9, -7.5], [2.3, 15.9, -7.5], [2.3, 19.7, 0], [0.7, 19.7, 0], l); g.box(3.2, -0.9, 0, 2.4, 0.7, 8, s2, { top: l });
  };
  K.chiesetta = (g) => { // schlichte Pfarrkirche mit Glockengiebel
    const c = '#e2cda0'; const l = '#f3e3c0'; g.box(-5, -2.5, 0, 17, 9.3, 9.4, c, { top: l }); g.roof(-5, 6.8, 0, 10.6, 2.8, 17.8, '#a9532f', { ry: Math.PI / 2, vary: 0.14, gable: l }); arch(g, 3.55, -0.3, 0, 1.05, 2.5, '#6b4a2c', { t: 0.14 }); g.cyl(3.55, 6.5, 0, 0.85, 0.85, 0.16, 14, '#4a5560', { rz: Math.PI / 2, ...LIT }); g.box(2.6, 9.2, 0, 0.8, 2.9, 2.6, l); arch(g, 3.03, 9.9, 0, 0.55, 0.9, '#5b4c39', { t: 0.1 }); g.ball(2.9, 10.3, 0, 0.35, 0.4, 0.35, '#8a6b2e', { k: 1 }); g.roof(2.6, 12.1, 0, 1.4, 0.8, 3.0, '#a9532f'); g.box(2.6, 12.8, 0, 0.08, 1.2, 0.08, '#3a332a'); g.box(2.6, 13.4, 0, 0.08, 0.08, 0.6, '#3a332a'); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.box(-9 + i * 4.4, 2.4, s * 4.72, 0.9, 2.4, 0.08, '#4a5560', LIT);
  };
  K.tarugi = (g) => { // Palazzo am Kopf der Piazza Grande: Loggia mit grossen Bögen, Säulen über zwei Geschosse
    const c = '#d9c49a'; const l = '#efe0bd'; g.box(0, -2.5, 0, 14, 17.2, 26, c, { top: l }); g.box(0.3, 14.5, 0, 15.6, 0.7, 27, l); g.roof(0, 15.2, 0, 15.6, 2.4, 27, '#a5502f', { gable: c, vary: 0.14 });
    for (const z of [-9.4, -3.1, 3.1, 9.4]) { arch(g, 7.05, -0.4, z, 2.1, 3.9, l, { t: 0.2 }); arch(g, 7.13, -0.4, z, 1.7, 3.8, '#3d2f22', { t: 0.16 }); g.box(7.05, 8.6, z, 0.2, 2.9, 1.9, l); g.box(7.12, 8.8, z, 0.18, 2.5, 1.4, GLASS, LIT); g.tri([7.2, 11.6, z - 1.2], [7.2, 11.6, z + 1.2], [7.2, 12.4, z], l); }
    for (const z of [-12.6, -6.3, 0, 6.3, 12.6]) { g.box(7.3, -0.6, z, 0.9, 2.2, 1.2, l); g.cyl(7.35, 1.6, z, 0.42, 0.36, 11.9, 10, l, { smooth: true }); g.box(7.3, 13.4, z, 1.0, 0.6, 1.2, l); } g.box(7.1, 7.4, 0, 0.35, 0.4, 26, l);
  };
  K.luci = (g) => { // Lichter eines Weilers unten im Tal
    const q = rng(31); for (let i = 0; i < 9; i++) { const x = (q() - 0.5) * 60; const z = (q() - 0.5) * 60; const h = 4 + q() * 3; const t = new Geo(); t.box(0, -6, 0, 8, h + 6, 9, '#c9a173'); t.roof(0, h, 0, 9, 1.8, 10, '#8f4529', { gable: '#c9a173' }); for (const s of [-1, 1]) for (const k of [-2, 2]) { t.box(s * 4.05, 1.4, k, 0.2, 1.5, 1.3, GLASS, { glow: -11 }); t.box(k, 1.4, s * 4.55, 1.3, 1.5, 0.2, GLASS, { glow: -11 }); } g.merge(t, { x, z, ry: q() * 3 }); }
    for (let i = 0; i < 16; i++) g.ball((q() - 0.5) * 90, 4.5, (q() - 0.5) * 90, 0.75, 0.75, 0.75, '#ffc46a', { k: 0, glow: -2.2 });
  };
  K.ape = (g) => { // Dreirad-Lieferwagen mit Weinfässern
    const c = '#6fa3b8'; g.cyl(0, 0.23, -0.95, 0.23, 0.23, 0.13, 12, '#1d1f22', { rz: 1.5708 }); for (const x of [-0.6, 0.6]) g.cyl(x, 0.23, 0.85, 0.23, 0.23, 0.13, 12, '#1d1f22', { rz: 1.5708 }); g.box(0, 0.35, -0.6, 1.15, 0.7, 0.95, c, { top: '#93c0d0' }); g.box(0, 1.05, -0.5, 1.05, 0.6, 0.72, '#26323a'); g.box(0, 1.62, -0.5, 1.12, 0.09, 0.85, c); g.box(0, 0.45, -1.1, 0.7, 0.45, 0.12, '#93c0d0'); g.ball(0, 0.85, -1.12, 0.12, 0.12, 0.08, '#fff3b8', { k: 1, glow: 1.6 }); g.box(0, 0.42, 0.65, 1.3, 0.1, 1.5, '#3b4248'); for (const s of [-1, 1]) g.box(s * 0.65, 0.5, 0.65, 0.05, 0.3, 1.5, c); g.box(0, 0.5, 1.4, 1.3, 0.3, 0.05, c); for (const [x, z] of [[-0.3, 0.3], [0.32, 0.35], [0, 0.98]]) { const t = new Geo(); K.botte(t); g.merge(t, { x, y: 0.5, z, s: 0.62 }); } };
  K.borgo = (g) => { // Montepulciano aus der Ferne: Hügel, Mauern, Dächer, Türme
    const E = (x, z) => { const q = 1 - (x / 215) ** 2 - (z / 120) ** 2; return q > 0 ? Math.sqrt(q) * 128 - 62 : -62; }; const r = rng(77);
    g.ball(0, -62, 0, 215, 128, 120, '#66793a', { k: 4, jit: 0.012, vary: 0.28, top: '#a9a45a' });
    for (let i = 0; i < 130; i++) { const a = r() * 6.28; const e = 0.66 + r() * 0.26; const x = Math.cos(a) * 215 * e; const z = Math.sin(a) * 120 * e; const y = E(x, z); if (r() < 0.45) g.ball(x, y + 5, z, 2, 7.5, 2, '#2b4425', { k: 1, top: '#5a7a3a' }); else g.ball(x, y + 2, z, 5 + r() * 4, 4, 5 + r() * 4, '#4f6b36', { k: 1, jit: 0.15, top: '#8fa35a' }); }
    const N = 40; for (let i = 0; i < N; i++) { const a = (i / N) * 6.283; const b = ((i + 1) / N) * 6.283; const p = (t) => { const x = Math.cos(t) * 140; const z = Math.sin(t) * 74; return [x, E(x, z), z]; }; const A = p(a); const B = p(b); g.quad([A[0], A[1] - 5, A[2]], [B[0], B[1] - 5, B[2]], [B[0], B[1] + 8, B[2]], [A[0], A[1] + 8, A[2]], '#b39a70', { vary: 0.12 }); }
    const wall = ['#dcb984', '#cf9a6a', '#e6c994', '#c98d63', '#d8b48e']; for (let i = 0; i < 170; i++) { const a = r() * 6.28; const e = Math.sqrt(r()) * 0.6; const x = Math.cos(a) * 215 * e; const z = Math.sin(a) * 120 * e; const y = E(x, z); const w = 9 + r() * 6; const d = 9 + r() * 7; const h = 9 + r() * 8; const t = new Geo(); t.box(0, -6, 0, w, h + 6, d, wall[i % 5], { top: '#f0d7a8' }); t.roof(0, h, 0, w + 1, 2.4, d + 1, '#a5502f', { gable: '#ddb988', vary: 0.2 }); for (let k = 0; k < 3; k++) { t.box(w / 2 + 0.05, h * 0.35 + (k % 2) * 3.4, (k - 1) * d * 0.3, 0.3, 1.7, 1.2, GLASS, LIT); t.box((k - 1) * w * 0.3, h * 0.35 + (k % 2) * 3.4, d / 2 + 0.05, 1.2, 1.7, 0.3, GLASS, LIT); } g.merge(t, { x, y, z, ry: Math.round(r() * 3) * 0.4 }); }
    const T = (x, z, w, h, c) => { const y = E(x, z); g.box(x, y - 4, z, w, h + 4, w, c, { top: '#efd9ab' }); g.box(x, y + h, z, w + 1.4, 1.6, w + 1.4, '#e6cfa0'); return y + h; }; let y = T(6, 4, 8, 38, '#bfa878'); g.box(6, y, 4, 4.4, 8, 4.4, '#cdb88c'); T(26, -8, 9, 27, '#a8835c'); y = T(-52, 10, 7, 27, '#c69a68'); g.cyl(-52, y + 1.5, 10, 5.4, 0.1, 6, 4, '#a5502f', { ry: 0.785 }); y = T(-96, 4, 6, 23, '#c9a878'); g.cyl(-96, y + 1.5, 4, 4.8, 0.1, 5, 4, '#a5502f', { ry: 0.785 }); y = T(70, 6, 6, 22, '#c69a68'); g.box(-4, E(-4, -6) - 3, -8, 34, 21, 18, '#bfa878', { top: '#e0d0a6' }); g.box(34, E(34, 2) - 3, 2, 30, 24, 24, '#a07a55', { top: '#c79e74' });
  };

  // Japan
  K.torii = (g) => {
    const c = '#d8351f'; const l = '#f0593a';
    for (const s of [-1, 1]) { g.cyl(s * 4.3, 0, 0, 0.3, 0.26, 5.6, 10, c, { top: l }); g.cyl(s * 4.3, 0, 0, 0.4, 0.38, 0.6, 10, '#26201f'); }
    g.box(0, 4.1, 0, 9.3, 0.36, 0.34, c, { top: l }); g.box(0, 5.35, 0, 10.2, 0.36, 0.46, c, { top: l });
    g.box(-2.7, 5.72, 0, 5.6, 0.3, 0.62, '#26201f', { rz: -0.05 }); g.box(2.7, 5.72, 0, 5.6, 0.3, 0.62, '#26201f', { rz: 0.05 }); g.box(0, 4.45, 0, 0.6, 0.95, 0.2, '#3a2a22');
  };
  K.stoneLantern = (g) => { g.cyl(0, 0, 0, 0.42, 0.36, 0.25, 6, '#8d8f88'); g.cyl(0, 0.25, 0, 0.15, 0.15, 0.85, 6, '#9a9c95'); g.cyl(0, 1.1, 0, 0.36, 0.36, 0.14, 6, '#8d8f88'); g.box(0, 1.24, 0, 0.36, 0.38, 0.36, '#ffc766', { glow: 1.2 }); g.cyl(0, 1.62, 0, 0.58, 0.1, 0.32, 6, '#7e817a', { top: '#a9aba3' }); g.ball(0, 2.0, 0, 0.1, 0.12, 0.1, '#8d8f88', { k: 0 }); };
  K.lanternPost = (g) => { g.cyl(0, 0, 0, 0.07, 0.06, 3.4, 6, '#3b2a22'); g.box(0.35, 3.25, 0, 0.9, 0.08, 0.08, '#3b2a22'); g.ball(0.7, 2.75, 0, 0.27, 0.36, 0.27, '#f2542d', { k: 1, glow: 1.3, top: '#ff9a4d', swayFlat: 0.03 }); };
  function pagodaRoof(g, y, r, h, c) {
    g.cyl(0, y, 0, r, r * 0.45, h, 4, c, { ry: 0.785, top: '#5b6b6e', vary: 0.1 });
    for (let i = 0; i < 4; i++) { const a = 0.785 + i * 1.5708; g.tri([Math.cos(a) * r * 0.98, y + 0.02, Math.sin(a) * r * 0.98], [Math.cos(a + 0.18) * r * 0.86, y + 0.1, Math.sin(a + 0.18) * r * 0.86], [Math.cos(a) * r * 1.16, y + h * 0.55, Math.sin(a) * r * 1.16], c); g.tri([Math.cos(a) * r * 0.98, y + 0.02, Math.sin(a) * r * 0.98], [Math.cos(a - 0.18) * r * 0.86, y + 0.1, Math.sin(a - 0.18) * r * 0.86], [Math.cos(a) * r * 1.16, y + h * 0.55, Math.sin(a) * r * 1.16], c); }
  }
  K.pagoda = (g) => {
    g.box(0, 0, 0, 9.5, 1, 9.5, '#8f8b80', { top: '#b9b5a8' });
    for (let i = 0; i < 5; i++) { const w = 6.6 - i * 0.85; const y = 1 + i * 3.7; g.box(0, y, 0, w, 2.5, w, '#c43a24', { top: '#de5a3b' }); windows(g, 0, y + 0.7, w / 2 + 0.02, 3, 1, w / 3.6, 1, w / 6, 1.1, 'z'); windows(g, 0, y + 0.7, -w / 2 - 0.02, 3, 1, w / 3.6, 1, w / 6, 1.1, 'z'); windows(g, w / 2 + 0.02, y + 0.7, 0, 3, 1, w / 3.6, 1, w / 6, 1.1, 'x'); windows(g, -w / 2 - 0.02, y + 0.7, 0, 3, 1, w / 3.6, 1, w / 6, 1.1, 'x'); g.box(0, y + 2.4, 0, w + 0.9, 0.2, w + 0.9, '#efe3cd'); pagodaRoof(g, y + 2.55, w * 0.98, 1.25, '#3a4a4d'); }
    g.cyl(0, 19.3, 0, 0.14, 0.08, 4.2, 6, '#c9a13b'); for (let i = 0; i < 6; i++) g.cyl(0, 19.9 + i * 0.5, 0, 0.42 - i * 0.04, 0.42 - i * 0.04, 0.1, 8, '#d9b44d');
  };
  K.minka = (g) => {
    g.box(0, 0, 0, 7, 2.9, 9, '#5b4334', { top: '#7a5c46' }); g.box(0, 0.5, 0, 7.1, 1.9, 7.4, '#f1e8d6'); windows(g, -3.57, 0.7, 0, 4, 1, 1.7, 1, 1.2, 1.5, 'x', '#ffdf9e'); windows(g, 3.57, 0.7, 0, 4, 1, 1.7, 1, 1.2, 1.5, 'x', '#ffdf9e');
    g.roof(0, 2.7, 0, 9.6, 4.6, 10.6, '#6f5a3f', { gable: '#efe4cc', vary: 0.12, top: '#a08a63' }); g.box(0, 7.1, 0, 0.8, 0.5, 11, '#4c3d2c');
  };
  K.koinobori = (g) => {  // Karpfenfahnen
    g.cyl(0, 0, 0, 0.09, 0.06, 8.5, 6, '#e8e2d4'); g.ball(0, 8.6, 0, 0.2, 0.2, 0.2, '#e0b33a', { k: 0 });
    [['#23262e', 2.6, 7.6], ['#d8351f', 2.2, 6.4], ['#2f7fc4', 1.9, 5.4]].forEach(([c, L, y], k) => {
      for (let i = 0; i < 5; i++) g.cyl(0.25 + (i + 0.5) * (L / 5), y, 0, 0.3 - i * 0.035, 0.27 - i * 0.035, L / 5, 7, i % 2 ? '#f6f1e7' : c, { rz: -Math.PI / 2, swayFlat: 0.03 + i * 0.05 });
      g.tri([0.25 + L, y, 0], [0.25 + L * 1.25, y + 0.35, 0], [0.25 + L * 1.25, y - 0.35, 0], c, { swayFlat: 0.32 }); g.ball(0.45, y + 0.12, 0.27, 0.08, 0.08, 0.03, k ? '#23262e' : '#ffffff', { k: 0 });
    });
  };
  K.bridgeRed = (g) => { for (let i = 0; i < 12; i++) { const a = (i / 11) * Math.PI; const x = -Math.cos(a) * 5; const y = Math.sin(a) * 1.8; g.box(x, y, 0, 1.0, 0.18, 2.4, '#a92a1c'); if (i % 2 === 0) for (const s of [-1, 1]) g.box(x, y, s * 1.15, 0.14, 1.1, 0.14, '#d8351f'); if (i < 11) for (const s of [-1, 1]) { const b = ((i + 1) / 11) * Math.PI; g.beam([x, y + 1.05, s * 1.15], [-Math.cos(b) * 5, Math.sin(b) * 1.8 + 1.05, s * 1.15], 0.07, 0.07, 4, '#e24a2f'); } } };

  // Norden
  function rorbu(g, c, l, trim = '#f7f4ec') {
    g.box(0, 1.3, 0, 5.4, 3.0, 7.2, c, { top: l, vary: 0.06 }); g.roof(0, 4.3, 0, 6.2, 2.3, 8.0, '#3e4347', { gable: l, vary: 0.1 });
    for (const x of [-2.4, 0, 2.4]) for (const z of [-3.2, 0, 3.2]) g.cyl(x, -2.6, z, 0.14, 0.14, 4.1, 5, '#6b5a49');
    g.box(0, 1.15, 0.2, 7.2, 0.18, 8.8, '#8a7862');
    for (const s of [-1, 1]) { windows(g, s * 2.72, 2.2, 0, 2, 1, 3, 1, 1.0, 1.0, 'x'); g.box(s * 2.74, 2.05, -1.5, 0.05, 1.3, 1.3, trim); g.box(s * 2.74, 2.05, 1.5, 0.05, 1.3, 1.3, trim); g.box(s * 2.7, 1.3, 3.6, 0.2, 3, 0.2, trim); g.box(s * 2.7, 1.3, -3.6, 0.2, 3, 0.2, trim); }
    windows(g, 0, 2.2, 3.64, 2, 1, 2.6, 1, 1.0, 1.0, 'z'); g.box(1.3, 5.2, -1.5, 0.6, 1.6, 0.6, '#7d6a5a');
  }
  K.rorbu = (g) => rorbu(g, '#a3231b', '#cf3b2c');
  K.rorbuY = (g) => rorbu(g, '#c58f22', '#e8b445');
  K.rorbuW = (g) => rorbu(g, '#d9dcd8', '#f8f8f4', '#7d8f94');
  K.fishRack = (g) => { for (const z of [-3, 0, 3]) { g.beam([-2, 0, z], [0, 3.6, z], 0.08, 0.06, 4, '#8a765c'); g.beam([2, 0, z], [0, 3.6, z], 0.08, 0.06, 4, '#8a765c'); } for (const [x, y] of [[-1.4, 1.1], [1.4, 1.1], [-0.8, 2.1], [0.8, 2.1], [0, 3.5]]) { g.beam([x, y, -3.4], [x, y, 3.4], 0.05, 0.05, 4, '#9c8769'); if (!lod) for (let i = 0; i < 14; i++) g.box(x, y - 0.62, -3.1 + i * 0.48, 0.1, 0.6, 0.12, i % 3 ? '#cfc4a4' : '#b8ab86', { swayFlat: 0.02 }); } };
  K.boat = (g) => {
    const hull = (y, w, L, c) => { g.quad([-w, y, 1.2 * L], [w, y, 1.2 * L], [w * 0.8, y - 0.9, 1.0 * L], [-w * 0.8, y - 0.9, 1.0 * L], c); for (const s of [-1, 1]) { g.quad([s * w, y, 1.2 * L], [s * w, y + 0.15, -0.8 * L], [s * w * 0.6, y - 0.9, -0.6 * L], [s * w * 0.8, y - 0.9, L], c); g.tri([s * w, y + 0.15, -0.8 * L], [0, y + 0.7, -2.1 * L], [s * w * 0.6, y - 0.9, -0.6 * L], c); g.tri([s * w * 0.6, y - 0.9, -0.6 * L], [0, y + 0.7, -2.1 * L], [0, y - 0.7, -1.4 * L], c); } };
    hull(0.9, 1.4, 1.7, '#1f6f8f'); g.box(0, 0.75, 0.4, 2.7, 0.12, 5.2, '#b98a55'); g.box(0, 0.9, 1.2, 1.7, 1.7, 1.8, '#f4f1e8'); g.box(0, 2.6, 1.2, 2.0, 0.14, 2.1, '#c8372d'); windows(g, 0, 1.7, 0.28, 2, 1, 0.75, 1, 0.55, 0.55, 'z'); g.cyl(0, 0.9, -0.9, 0.06, 0.05, 3.6, 5, '#d9d2c2'); g.beam([0, 4.4, -0.9], [0, 2.6, 0.4], 0.02, 0.02, 3, '#555'); g.box(0, 1.0, -2.6, 0.9, 0.35, 0.9, '#e2902f');
  };
  K.lighthouse = (g) => { g.cyl(0, -3, 0, 4.2, 3.4, 4, 9, '#6f7274', { jit: 0.05 }); for (let i = 0; i < 6; i++) g.cyl(0, 1 + i * 2, 0, 1.75 - i * 0.12, 1.63 - i * 0.12, 2, 12, i % 2 ? '#d63a2b' : '#fbf8f0'); g.cyl(0, 13, 0, 1.5, 1.5, 0.3, 12, '#3b4146'); g.cyl(0, 13.3, 0, 0.75, 0.75, 1.3, 10, '#ffe9a8', { glow: 2 }); g.cyl(0, 14.6, 0, 1.05, 0.1, 0.9, 10, '#c8372d'); };
  K.turfHouse = (g) => { g.box(0, 0, 0, 4.6, 1.9, 7, '#4b4038', { top: '#6a5a4c' }); g.roof(0, 1.7, 0, 6.2, 2.7, 7.6, '#5d7a34', { gable: '#a3291e', vary: 0.25, top: '#8fae48' }); g.box(0, 0.2, 3.62, 1.1, 1.7, 0.08, '#f4efe2'); windows(g, 0, 2.3, 3.62, 1, 1, 1, 1, 0.8, 0.7, 'z'); };
  K.guardPost = (g) => { g.box(0, 0, 0, 0.12, 0.95, 0.12, '#e8e8e4'); g.box(0, 0.7, 0, 0.13, 0.14, 0.13, '#d8351f'); };
  K.guardRail = (g) => { for (const z of [-2, 0, 2]) g.box(0, 0, z, 0.1, 0.75, 0.1, '#8b9296'); g.box(0, 0.5, 0, 0.06, 0.28, 4.05, '#c5cbcf', { top: '#e2e6e8' }); };
  K.snowPole = (g) => { g.cyl(0, 0, 0, 0.05, 0.04, 2.4, 5, '#f2b705'); g.cyl(0, 1.7, 0, 0.055, 0.05, 0.3, 5, '#1f2326'); };
  K.railWood = (g) => { for (const z of [-2, 2]) g.box(0, 0, z, 0.14, 1.1, 0.14, '#7a5a3f'); for (const y of [0.45, 0.85]) g.box(0, y, 0, 0.08, 0.12, 4.1, '#94714f', { vary: 0.15 }); };
  K.railStone = (g) => { g.box(0, 0, 0, 0.5, 0.8, 4.05, '#8c8a84', { top: '#b4b2ab', vary: 0.12 }); };

  // Marokko
  K.kasbah = (g) => {
    const c = '#b5673c'; const l = '#e0a06c';
    const tw = (x, z, w, h) => { g.cyl(x, 0, z, w * 0.72, w * 0.56, h, 4, c, { ry: 0.785, top: l, vary: 0.05 }); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.cyl(x + a * w * 0.32, h, z + b * w * 0.32, 0.3, 0.12, 0.95, 4, l, { ry: 0.785 }); if (!lod) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { g.box(x + s * w * 0.44, h * 0.72, z + (i - 1) * w * 0.22, 0.12, h * 0.12, w * 0.1, '#7a3f22'); g.box(x + (i - 1) * w * 0.22, h * 0.72, z + s * w * 0.44, w * 0.1, h * 0.12, 0.12, '#7a3f22'); } };
    g.box(0, 0, 0, 11, 6.5, 9, c, { top: l, vary: 0.05 }); tw(-5.5, -4.5, 4, 10.5); tw(5.5, -4.5, 4, 9.6); tw(-5.5, 4.5, 4, 9.2); tw(5.5, 4.5, 4, 11.2);
    for (let i = 0; i < 6; i++) { g.box(-4 + i * 1.6, 6.5, 4.3, 0.8, 0.7, 0.4, l); g.box(-4 + i * 1.6, 6.5, -4.3, 0.8, 0.7, 0.4, l); } windows(g, -5.52, 3.4, 0, 3, 1, 2.2, 1, 0.55, 0.9, 'x'); windows(g, 5.52, 3.4, 0, 3, 1, 2.2, 1, 0.55, 0.9, 'x'); windows(g, 0, 3.4, 4.52, 3, 1, 2.2, 1, 0.55, 0.9, 'z'); g.box(0, 0, 4.5, 1.8, 2.8, 0.15, '#5e341d');
  };
  K.houseClay = (g) => { g.box(0, 0, 0, 6, 4, 6, '#bd7044', { top: '#e3a673', vary: 0.05 }); g.box(0, 4, 0, 6.2, 0.5, 6.2, '#d1905c'); g.box(2, 4.4, -1.4, 2.4, 1.9, 2.4, '#c67b4c', { top: '#e3a673' }); windows(g, -3.02, 1.7, 0, 2, 1, 2.4, 1, 0.6, 1, 'x'); windows(g, 3.02, 1.7, 0, 2, 1, 2.4, 1, 0.6, 1, 'x'); windows(g, 0, 1.7, 3.02, 2, 1, 3.4, 1, 0.6, 1, 'z'); g.box(0, 0, 3.03, 1.2, 2.3, 0.1, '#1f7a8c'); };
  K.tent = (g) => {
    for (let i = 0; i < 6; i++) { const z0 = -3.6 + i * 1.2; const c = i % 2 ? '#7b2d26' : '#e3c08a'; const h = (z) => 2.9 - Math.abs(z) * 0.22; g.quad([-3.6, 0.7, z0], [-3.6, 0.7, z0 + 1.2], [0, h(z0 + 1.2), z0 + 1.2], [0, h(z0), z0], c, { vary: 0.08 }); g.quad([3.6, 0.7, z0 + 1.2], [3.6, 0.7, z0], [0, h(z0), z0], [0, h(z0 + 1.2), z0 + 1.2], c, { vary: 0.08 }); }
    for (const s of [-1, 1]) { g.cyl(s * 3.5, 0, -3.5, 0.07, 0.06, 0.8, 4, '#6b4a30'); g.cyl(s * 3.5, 0, 3.5, 0.07, 0.06, 0.8, 4, '#6b4a30'); g.quad([s * 3.6, 0, -3.6], [s * 3.6, 0, 3.6], [s * 3.6, 0.75, 3.6], [s * 3.6, 0.75, -3.6], '#d2a873'); } g.ball(0, 2.0, 2.4, 0.2, 0.28, 0.2, '#ffb347', { glow: 1.6 }); g.box(0, 0.02, 0, 5, 0.06, 5, '#a3372c');
  };
  K.lanternString = (g) => {  // Laternen quer über die Strasse
    for (const s of [-1, 1]) g.cyl(s * 5, 0, 0, 0.09, 0.07, 5.6, 5, '#5a3a24');
    const cols = ['#ff9f1c', '#ff4d6d', '#2ec4b6', '#ffd166', '#c77dff', '#ff7b00', '#4cc9f0'];
    for (let i = 0; i < 13; i++) { const f = i / 12; const x = -5 + f * 10; const y = 5.5 - Math.sin(f * Math.PI) * 1.0; if (i < 12) { const f2 = (i + 1) / 12; g.beam([x, y, 0], [-5 + f2 * 10, 5.5 - Math.sin(f2 * Math.PI) * 1.0, 0], 0.02, 0.02, 3, '#3a2a20'); } if (i > 0 && i < 12) { g.ball(x, y - 0.38, 0, 0.2, 0.27, 0.2, cols[i % 7], { k: 1, glow: 1.7, swayFlat: 0.04 }); g.cyl(x, y - 0.14, 0, 0.11, 0.05, 0.1, 6, '#8a6a2a'); } }
  };
  K.lampM = (g) => { g.cyl(0, 0, 0, 0.16, 0.12, 0.3, 8, '#8a6a2a'); g.ball(0, 0.62, 0, 0.26, 0.36, 0.26, '#ffb347', { glow: 1.8, k: 1 }); g.cyl(0, 0.92, 0, 0.18, 0.02, 0.3, 8, '#a17c30'); };
  K.gateM = (g) => {
    const c = '#c4713f'; const l = '#ecb27e';
    for (const s of [-1, 1]) { g.box(s * 7, 0, 0, 5, 11, 4.5, c, { top: l }); g.box(s * 7, 11, 0, 5.4, 0.6, 4.9, '#1f7a8c'); for (let i = 0; i < 4; i++) g.box(s * 7 - 1.8 + i * 1.2, 11.6, 0, 0.7, 0.9, 4.4, l); g.box(s * 7, 3, 2.3, 2.6, 5, 0.1, '#1f7a8c'); g.box(s * 7, 3.6, 2.36, 1.8, 3.8, 0.1, '#e9c46a', { glow: 0.5 }); }
    for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; const b = ((i + 1) / 8) * Math.PI; if (i < 8) g.quad([-Math.cos(a) * 4.5, 5 + Math.sin(a) * 3.2, 2.2], [-Math.cos(b) * 4.5, 5 + Math.sin(b) * 3.2, 2.2], [-Math.cos(b) * 4.5, 11, 2.2], [-Math.cos(a) * 4.5, 11, 2.2], l).quad([-Math.cos(a) * 4.5, 5 + Math.sin(a) * 3.2, 2.2], [-Math.cos(b) * 4.5, 5 + Math.sin(b) * 3.2, 2.2], [-Math.cos(b) * 4.5, 5 + Math.sin(b) * 3.2, -2.2], [-Math.cos(a) * 4.5, 5 + Math.sin(a) * 3.2, -2.2], '#1f7a8c'); }
    g.box(0, 11, 0, 9.2, 1.4, 4.5, c, { top: l });
  };
  K.minaret = (g) => { g.box(0, 0, 0, 4.6, 18, 4.6, '#c87a4a', { top: '#eab583' }); g.box(0, 13, 0, 4.7, 2.2, 4.7, '#1f7a8c'); g.box(0, 18, 0, 5.1, 0.7, 5.1, '#e3a673'); g.box(0, 18.7, 0, 2.2, 4, 2.2, '#d58c5b', { top: '#eab583' }); g.ball(0, 23.2, 0, 0.9, 1.0, 0.9, '#e9c46a'); windows(g, -2.32, 9, 0, 2, 1, 1.4, 1, 0.6, 1.7, 'x'); windows(g, 2.32, 9, 0, 2, 1, 1.4, 1, 0.6, 1.7, 'x'); };

  // Anden
  K.incaWall = (g) => { const r = rng(4); for (let j = 0; j < 3; j++) { let z = -4; while (z < 3.9) { const w = 0.9 + r() * 0.9; g.box((r() - 0.5) * 0.05, j * 0.72, z + w / 2, 0.8, 0.7, w - 0.05, '#8c8878', { jit: 0.03, top: '#bdb8a6', vary: 0.22 }); z += w; } } };
  K.incaHouse = (g) => { g.box(0, 0, 0, 5.4, 3.2, 7, '#8f8a79', { top: '#bcb7a4', vary: 0.12 }); g.roof(0, 3.2, 0, 6.6, 3.8, 7.8, '#a58a4e', { gable: '#a9a491', vary: 0.18, top: '#d1b674' }); g.box(-2.72, 0, 0, 0.1, 2.0, 1.1, '#2c2722'); g.box(2.72, 0, 0, 0.1, 2.0, 1.1, '#2c2722'); };
  K.incaRuin = (g) => { for (const s of [-1, 1]) { g.box(s * 2.6, 0, 0, 0.7, 2.6, 6.5, '#8f8a79', { top: '#c2bda9', vary: 0.14 }); g.box(0, 0, s * 3.1, 4.8, 2.6, 0.7, '#8f8a79', { top: '#c2bda9', vary: 0.14 }); g.tri([-2.6, 2.6, s * 3.1], [2.6, 2.6, s * 3.1], [0, 5.0, s * 3.1], '#b1ac99'); } if (!lod) for (let i = 0; i < 3; i++) g.box(-2.97, 1.0, -2 + i * 2, 0.06, 0.8, 0.5, '#3a352d'); };
  K.gateInca = (g) => { for (const s of [-1, 1]) g.box(s * 6.2, 0, 0, 3.6, 7, 2.6, '#8c8878', { top: '#bdb8a6', vary: 0.15 }); g.box(0, 6.6, 0, 16, 1.5, 2.8, '#9a9584', { top: '#cbc6b3', vary: 0.12 }); g.ball(0, 7.4, 1.5, 0.9, 0.9, 0.16, '#f2b632', { k: 1, glow: 0.5 }); };
  K.flagPeru = (g) => { g.cyl(0, 0, 0, 0.06, 0.05, 4.6, 5, '#8a6a4a'); const cols = ['#e5383b', '#f3722c', '#f9c74f', '#90be6d', '#43aa8b', '#577590', '#8e5bb5']; cols.forEach((c, i) => { for (let k = 0; k < 4; k++) g.quad([0.05 + k * 0.45, 4.4 - i * 0.18, 0], [0.5 + k * 0.45, 4.4 - i * 0.18, 0], [0.5 + k * 0.45, 4.22 - i * 0.18, 0], [0.05 + k * 0.45, 4.22 - i * 0.18, 0], c, { swayFlat: 0.02 + k * 0.07 }); }); };

  // Kanada
  K.cabin = (g) => {
    for (let j = 0; j < (lod ? 1 : 8); j++) { const h = lod ? 3.2 : 0.4; const y = j * 0.4; g.box(0, y, 0, 6.4, h * 0.94, 8, j % 2 ? '#7a4f2e' : '#8d5f39', { top: '#a9774b' }); }
    g.roof(0, 3.2, 0, 7.8, 2.7, 9.2, '#4a3a30', { gable: '#8d5f39', vary: 0.12, top: '#6d5a49' }); windows(g, -3.24, 1.1, 0, 3, 1, 2.3, 1, 1.0, 1.1, 'x'); windows(g, 3.24, 1.1, 0, 3, 1, 2.3, 1, 1.0, 1.1, 'x'); windows(g, 1.6, 1.1, 4.04, 1, 1, 1, 1, 1.2, 1.1, 'z'); g.box(-1.3, 0, 4.05, 1.2, 2.2, 0.08, '#a5281f');
    g.box(2.2, 3.6, -2.2, 0.9, 3.0, 0.9, '#7f7a73', { vary: 0.2 }); g.box(0, 0, 5.2, 6.4, 0.3, 2.4, '#94714f'); for (const s of [-1, 1]) g.cyl(s * 3, 0, 6.2, 0.1, 0.1, 3.2, 5, '#6d4a2d'); g.quad([-3.6, 3.1, 6.5], [3.6, 3.1, 6.5], [3.6, 3.7, 4.4], [-3.6, 3.7, 4.4], '#4a3a30');
  };
  K.canoe = (g) => { const c = '#c8372d'; for (const s of [-1, 1]) for (const e of [-1, 1]) { g.quad([s * 0.5, 0.45, 0], [s * 0.4, 0.5, e * 1.5], [s * 0.1, 0.1, e * 1.4], [s * 0.18, 0, 0], c, { vary: 0.05 }); g.tri([s * 0.4, 0.5, e * 1.5], [0, 0.8, e * 2.4], [s * 0.1, 0.1, e * 1.4], c); } g.quad([-0.45, 0.35, -1.4], [0.45, 0.35, -1.4], [0.45, 0.35, 1.4], [-0.45, 0.35, 1.4], '#d9b27c'); };
  K.jetty = (g) => { g.box(0, 0.35, 0, 10, 0.16, 1.8, '#94714f', { vary: 0.15 }); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.cyl(-4.6 + i * 2.3, -3, s * 0.85, 0.12, 0.11, 3.9, 5, '#6d5138'); };
  K.coveredBridge = (g) => { // überdachte Holzbrücke, 8 m lang, Strasse mitten hindurch
    for (const s of [-1, 1]) { for (const z of [-4, 0, 4]) g.box(s * 4.6, 0, z, 0.3, 5, 0.3, '#5f2018'); g.box(s * 4.7, 0, 0, 0.14, 2.3, 8.05, '#a8301f', { top: '#c94a33', vary: 0.12 }); g.box(s * 4.7, 4.1, 0, 0.14, 0.9, 8.05, '#a8301f', { vary: 0.12 }); g.beam([s * 4.6, 2.3, -4], [s * 4.6, 4.2, 0], 0.09, 0.09, 4, '#7d2a1e'); g.beam([s * 4.6, 4.2, 0], [s * 4.6, 2.3, 4], 0.09, 0.09, 4, '#7d2a1e'); }
    g.quad([-5.6, 4.7, 4.05], [0, 7.4, 4.05], [0, 7.4, -4.05], [-5.6, 4.7, -4.05], '#4d4540', { vary: 0.15 }); g.quad([5.6, 4.7, -4.05], [0, 7.4, -4.05], [0, 7.4, 4.05], [5.6, 4.7, 4.05], '#4d4540', { vary: 0.15 });
  };
  K.bridgeGable = (g) => { g.tri([-5.6, 4.7, 0], [5.6, 4.7, 0], [0, 7.4, 0], '#b83a27'); g.box(0, 4.5, 0, 10.4, 0.4, 0.4, '#f1ece0'); };
  K.rail = (g) => { for (let i = 0; i < (lod ? 4 : 12); i++) g.box(0, 0, -3.8 + i * (lod ? 2.2 : 0.7), 2.5, 0.16, 0.26, '#5b4636'); for (const s of [-1, 1]) g.box(s * 0.75, 0.16, 0, 0.1, 0.16, 8.1, '#9aa0a4', { top: '#d3d8db' }); };
  K.railBed = (g) => { K.rail(g); g.quad([-2.4, 0.01, -4.05], [-2.4, 0.01, 4.05], [2.4, 0.01, 4.05], [2.4, 0.01, -4.05], '#8a837a'); };

  // Nepal
  K.stupa = (g) => {
    g.box(0, 0, 0, 15, 1.4, 15, '#efece4', { top: '#ffffff' }); g.box(0, 1.4, 0, 11.5, 1.2, 11.5, '#e9e6de', { top: '#ffffff' });
    g.add(shape('dome', () => new THREE.SphereGeometry(1, 20, 9, 0, 6.2832, 0, Math.PI / 2)), '#dcdcd8', { x: 0, y: 2.6, z: 0, sx: 5.2, sy: 4.6, sz: 5.2, smooth: true, top: '#ffffff' });
    g.box(0, 6.9, 0, 2.7, 2.1, 2.7, '#e6b325', { top: '#ffd55a' });
    for (const [x, z, ry] of [[0, 1.37, 0], [0, -1.37, 0], [1.37, 0, 1.5708], [-1.37, 0, 1.5708]]) { const q = (dx) => (ry ? [x, dx] : [dx, z]); for (const s of [-0.6, 0.6]) { const [a, b] = q(s); g.box(a, 7.95, b, ry ? 0.05 : 0.72, 0.3, ry ? 0.72 : 0.05, '#ffffff'); g.box(a, 7.98, b, ry ? 0.08 : 0.24, 0.22, ry ? 0.24 : 0.08, '#1f4f9c'); g.box(a, 8.28, b, ry ? 0.08 : 0.86, 0.1, ry ? 0.86 : 0.08, '#23201f'); } }
    for (let i = 0; i < 10; i++) g.box(0, 9 + i * 0.42, 0, 2.3 - i * 0.2, 0.36, 2.3 - i * 0.2, i % 2 ? '#d99f1c' : '#f3c53d'); g.cyl(0, 13.2, 0, 0.75, 0.75, 0.15, 10, '#e6b325'); g.cyl(0, 13.3, 0, 0.3, 0.02, 1.6, 8, '#ffd55a');
    const fl = ['#2a6fd6', '#ffffff', '#e23b34', '#2f9e4f', '#ffcf2e'];
    for (let k = 0; k < 8; k++) { const a = k * 0.785 + 0.39; const X = Math.cos(a) * 12; const Z = Math.sin(a) * 12; const n = lod ? 7 : 18; for (let i = 1; i < n; i++) { const f = i / n; const sag = Math.sin(f * Math.PI) * 1.4; const x = X * f; const z = Z * f; const y = 13 * (1 - f) + 1.2 * f - sag; const tx = Math.cos(a) * 0.27; const tz = Math.sin(a) * 0.27; g.quad([x - tx, y + 0.2, z - tz], [x + tx, y - 0.1, z + tz], [x + tx, y - 0.72, z + tz], [x - tx, y - 0.42, z - tz], fl[i % 5], { swayFlat: 0.06 }); } }
  };
  function flagLine(g, L, h1, h2, sag, n, size = 0.55) {
    const fl = ['#2a6fd6', '#ffffff', '#e23b34', '#2f9e4f', '#ffcf2e'];
    const P = (f) => [-L / 2 + f * L, h1 + (h2 - h1) * f - Math.sin(f * Math.PI) * sag, 0];
    const cnt = lod ? Math.ceil(n / 2) : n;
    for (let i = 0; i < cnt; i++) { const a = P(i / cnt); const b = P((i + 1) / cnt); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]; const w = size * (lod ? 1 : 0.5); g.beam(a, b, 0.015, 0.015, 3, '#ddd'); g.quad([m[0] - w, m[1], 0], [m[0] + w, m[1], 0], [m[0] + w, m[1] - size * 1.25, 0.05], [m[0] - w, m[1] - size * 1.25, 0.05], fl[i % 5], { swayFlat: 0.1 }); }
  }
  K.flagsAcross = (g) => { for (const s of [-1, 1]) g.cyl(s * 7, 0, 0, 0.1, 0.07, 7.4, 5, '#7b6248'); flagLine(g, 14, 7.3, 7.3, 1.3, 20); };
  K.flagsSide = (g) => { g.cyl(-5, 0, 0, 0.09, 0.06, 5.5, 5, '#7b6248'); g.cyl(5, 0, 0, 0.09, 0.06, 4, 5, '#7b6248'); flagLine(g, 10, 5.4, 3.9, 0.9, 14); };
  K.flagPole = (g) => { g.cyl(0, 0, 0, 0.08, 0.05, 7.5, 5, '#8a7358'); const fl = ['#2a6fd6', '#ffffff', '#e23b34', '#2f9e4f', '#ffcf2e']; fl.forEach((c, i) => g.quad([0.05, 7.2 - i * 1.1, 0], [0.75, 7.2 - i * 1.1, 0], [0.75, 6.15 - i * 1.1, 0.03], [0.05, 6.15 - i * 1.1, 0], c, { swayFlat: 0.09 })); };
  K.houseNepal = (g) => { g.box(0, 0, 0, 6, 5.2, 8, '#d8cbb4', { top: '#f6efe0' }); g.box(0, 0, 0, 6.1, 1.6, 8.1, '#a9502f'); g.roof(0, 5.2, 0, 7.6, 1.6, 9.4, '#5a6670', { gable: '#efe5d0', vary: 0.12 }); for (const s of [-1, 1]) { windows(g, s * 3.06, 2.7, 0, 3, 1, 2.2, 1, 0.8, 1.2, 'x'); for (let i = 0; i < 3; i++) g.box(s * 3.05, 2.5, (i - 1) * 2.2, 0.06, 1.6, 1.15, '#1f5f8b'); } windows(g, 0, 2.7, 4.06, 2, 1, 2.6, 1, 0.8, 1.2, 'z'); g.box(0, 0, 4.08, 1.2, 2.2, 0.1, '#7b2d1e'); };
  K.prayerWheel = (g) => { g.box(0, 0, 0, 0.7, 0.5, 4.4, '#9a8f7e'); for (let i = 0; i < 6; i++) { g.cyl(0, 0.6, -1.9 + i * 0.76, 0.24, 0.24, 0.75, 9, '#c8921e', { top: '#f0c149' }); g.cyl(0, 0.85, -1.9 + i * 0.76, 0.25, 0.25, 0.16, 9, '#b5321f'); } for (const z of [-2.3, 2.3]) g.box(0, 0.5, z, 0.16, 1.5, 0.16, '#7b2d1e'); g.box(0, 1.95, 0, 1.3, 0.14, 5.2, '#7b2d1e', { top: '#a84a33' }); };
  K.butterLamp = (g) => { g.cyl(0, 0, 0, 0.1, 0.14, 0.22, 8, '#c8921e'); g.ball(0, 0.32, 0, 0.06, 0.13, 0.06, '#ffb52e', { k: 0, glow: 2 }); };

  // Gemischtes
  K.kmStone = (g) => { g.box(0, 0, 0, 0.4, 0.75, 0.22, '#e8e6df', { top: '#ffffff' }); g.box(0, 0.75, 0, 0.4, 0.2, 0.22, '#f2c200'); };
  K.crate = (g) => { g.box(0, 0, 0, 0.9, 0.7, 0.9, '#a97b4c', { vary: 0.2 }); for (let i = 0; i < 6; i++) g.ball(-0.25 + (i % 3) * 0.25, 0.75, -0.15 + Math.floor(i / 3) * 0.3, 0.15, 0.15, 0.15, i % 2 ? '#f08c2e' : '#e2b93b', { k: 0 }); };
  K.logPile = (g) => { for (let j = 0; j < 3; j++) for (let i = 0; i < 4 - j; i++) g.beam([-1.5, 0.24 + j * 0.42, (i - (3 - j) / 2) * 0.5], [1.5, 0.24 + j * 0.42, (i - (3 - j) / 2) * 0.5], 0.24, 0.24, 7, '#7d5a3c', { vary: 0.15 }); };

  // ===========================================================================
  // Tiere (Kopf nach −z). run = Laufanimation, sonst steht das Tier
  // ===========================================================================
  function quadruped(g, o) {
    const L = o.L; const H = o.H; const W = o.W; const y = H - o.body; const r = o.leg;
    const col = o.col; const light = o.light || col; const paint = o.paint;
    if (o.rings) g.add(shape(`rings${o.rings}`, () => new THREE.SphereGeometry(1, 10, o.rings)), col, { y, sx: W / 2, sy: L / 2, sz: o.body, rx: Math.PI / 2, paint: (a, b, c) => (Math.floor(Math.acos(Math.max(-1, Math.min(1, (a.y + b.y + c.y) / 3))) / Math.PI * o.rings) % 2 ? '#1d1a19' : '#f7f3ea') });
    else g.ball(0, y, 0, W / 2, o.body, L / 2, col, { k: 2, top: light, paint, smooth: !paint && !lod });
    if (o.chest !== 0) g.ball(0, y + o.body * 0.08, -L * 0.3, W * 0.5, o.body * 0.98, L * 0.24, col, { k: 1, top: light, paint, smooth: !paint && !lod });
    const run = o.run || 0; const sp = o.speed || 9;
    const legs = [[-1, -1, 0], [1, -1, Math.PI * (o.gallop ? 0.2 : 1)], [-1, 1, Math.PI], [1, 1, Math.PI * (o.gallop ? 1.2 : 0)]];
    // gestreift: Stab aus abwechselnd hellen und dunklen Stücken
    const limb = (a, b, r1, r2, n, c, oo) => {
      if (!o.striped || lod) { g.beam(a, b, r1, r2, n, c, oo); return; }
      const m = 6; const at = (f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      for (let i = 0; i < m; i++) { const f = i / m; const f2 = (i + 1) / m; g.beam(at(f), at(f2), r1 + (r2 - r1) * f, r1 + (r2 - r1) * f2, n, i % 2 ? '#1d1a19' : '#f7f3ea', { swing: oo.swing }); }
    };
    for (const [sx, sz, ph] of legs) {
      const z = sz * L * 0.33; const x = sx * W * 0.3; const sw = run ? { amp: run, phase: ph, py: y, pz: z, axis: 0, speed: sp } : null;
      limb([x, y - o.body * 0.1, z], [x, y * 0.42, z + (sz > 0 ? 0.05 : 0)], r * 1.35, r * 0.85, 6, col, { swing: sw, paint: o.legPaint });
      limb([x, y * 0.44, z + (sz > 0 ? 0.05 : 0)], [x, 0, z], r * 0.85, r * 0.7, 6, o.sock || col, { swing: sw, paint: o.legPaint }); g.box(x, 0, z, r * 1.7, r * 1.1, r * 1.9, o.hoof || '#2b2522', { swing: sw });
    }
    // Hals und Kopf
    const nk = o.neck; const nx = [0, y + o.body * 0.45, -L * 0.38]; const hd = [0, nx[1] + nk[1], nx[2] - nk[0]];
    limb(nx, hd, o.neckR || W * 0.26, (o.neckR || W * 0.26) * 0.62, 7, col, { paint: o.neckPaint || paint, top: light });
    const h = o.head; const down = o.headDown || 0.35;
    g.ball(hd[0], hd[1], hd[2] - h * 0.35, h * 0.42, h * 0.45, h * 0.62, col, { k: 1, rx: -down, top: light, paint: o.headPaint });
    g.ball(hd[0], hd[1] - h * 0.32, hd[2] - h * 0.95, h * 0.27, h * 0.27, h * 0.42, o.snout || col, { k: 1, rx: -down });
    for (const s of [-1, 1]) { if (o.ears !== 0) g.tri([s * h * 0.2, hd[1] + h * 0.3, hd[2]], [s * h * 0.42, hd[1] + h * 0.25, hd[2]], [s * h * (o.earOut || 0.42), hd[1] + h * (o.ears || 0.85), hd[2] + h * 0.05], col); g.ball(s * h * 0.36, hd[1] + h * 0.1, hd[2] - h * 0.5, h * 0.07, h * 0.08, h * 0.07, '#1a1513', { k: 0 }); }
    if (o.tail) g.beam([0, y + o.body * 0.4, L * 0.47], [0, y - o.tail, L * 0.47 + o.tail * 0.35], 0.05, o.tailTip || 0.03, 4, o.tailCol || col, { swing: { amp: 0.25, phase: 1, py: y + o.body * 0.4, pz: L * 0.47, axis: 0, speed: 3 } });
    return { y, hd, nx, h };
  }
  function zebra(g, run) {
    const q = quadruped(g, { L: 1.8, H: 1.42, W: 0.64, body: 0.38, leg: 0.075, col: '#f4efe4', rings: 19, chest: 0, neck: [0.42, 0.52], neckR: 0.19, head: 0.34, striped: true, snout: '#2a2523', run, speed: 13, gallop: true, tail: 0.45, tailTip: 0.06, tailCol: '#1d1a19' });
    for (let i = 0; i < 6; i++) { const f = i / 5; g.box(0, q.nx[1] + (q.hd[1] - q.nx[1]) * f + 0.12, q.nx[2] + (q.hd[2] - q.nx[2]) * f + 0.08, 0.06, 0.2, 0.1, i % 2 ? '#f7f3ea' : '#1d1a19'); }
  }
  K.zebra = (g) => zebra(g, 0.75); K.zebraS = (g) => zebra(g, 0);
  function giraffe(g, run) {
    const spots = (a, b, c) => (hash3(Math.floor((a.x + 9) * 2.2), Math.floor((a.y + b.y + c.y) * 1.5), Math.floor((a.z + b.z) * 2.4)) > 0.36 ? '#b5702c' : '#f2d9a4');
    const q = quadruped(g, { L: 2.2, H: 3.0, W: 0.9, body: 0.55, leg: 0.12, col: '#e5bd77', paint: spots, neck: [0.9, 2.2], neckR: 0.27, neckPaint: spots, legPaint: (a, b, c) => ((a.y + b.y + c.y) / 3 > -0.1 ? spots(a, b, c) : '#f2d9a4'), sock: '#f2d9a4', head: 0.42, snout: '#d9b27a', run, speed: 7, tail: 0.8, tailTip: 0.08, tailCol: '#3b2616' });
    for (const s of [-1, 1]) { g.beam([s * 0.09, q.hd[1] + 0.15, q.hd[2]], [s * 0.11, q.hd[1] + 0.45, q.hd[2] + 0.05], 0.035, 0.03, 4, '#8a5526'); g.ball(s * 0.11, q.hd[1] + 0.47, q.hd[2] + 0.05, 0.05, 0.05, 0.05, '#2b1c12', { k: 0 }); }
  }
  K.giraffe = (g) => giraffe(g, 0.5); K.giraffeS = (g) => giraffe(g, 0);
  function elephant(g, run, s = 1) {
    const q = quadruped(g, { L: 3.4 * s, H: 3.0 * s, W: 1.75 * s, body: 0.98 * s, leg: 0.26 * s, col: '#77716c', light: '#a39c95', neck: [0.5 * s, 0.25 * s], neckR: 0.62 * s, head: 1.15 * s, ears: 0, headDown: 0.1, snout: '#7d7671', run, speed: 3.2, tail: 0.9 * s, hoof: '#6a645f' });
    for (const e of [-1, 1]) g.ball(e * 0.78 * s, q.hd[1] + 0.02 * s, q.hd[2] + 0.12 * s, 0.6 * s, 0.75 * s, 0.09 * s, '#857e78', { k: 1, ry: e * 0.45, swing: { amp: 0.06, phase: e, py: 0, pz: 0, axis: 2, speed: 2 }, top: '#a8a09a' });
    let p = [0, q.hd[1] - 0.25 * s, q.hd[2] - 0.95 * s]; for (let i = 1; i <= 5; i++) { const n = [0, p[1] - 0.36 * s, p[2] - (0.2 - i * 0.05) * s]; g.beam(p, n, (0.24 - i * 0.026) * s, (0.21 - i * 0.026) * s, 7, '#7d7671', { swing: { amp: 0.09, phase: 0, py: q.hd[1], pz: q.hd[2] - 0.9 * s, axis: 0, speed: 1.6 } }); p = n; }
    for (const e of [-1, 1]) g.beam([e * 0.3 * s, q.hd[1] - 0.35 * s, q.hd[2] - 0.8 * s], [e * 0.36 * s, q.hd[1] - 0.62 * s, q.hd[2] - 1.5 * s], 0.07 * s, 0.025 * s, 6, '#f6efdc');
  }
  K.elephant = (g) => elephant(g, 0.24); K.elephantBaby = (g) => elephant(g, 0.3, 0.5); K.elephantS = (g) => elephant(g, 0);
  function gnu(g, run) { const q = quadruped(g, { L: 1.9, H: 1.35, W: 0.6, body: 0.4, leg: 0.07, col: '#3f3a38', light: '#6c6460', neck: [0.45, 0.12], neckR: 0.24, head: 0.38, headDown: 0.9, snout: '#1f1b1a', run, speed: 13, gallop: true, tail: 0.6, tailTip: 0.07, tailCol: '#1b1817' }); for (const s of [-1, 1]) { g.beam([s * 0.1, q.hd[1] + 0.2, q.hd[2] - 0.1], [s * 0.34, q.hd[1] + 0.16, q.hd[2] - 0.1], 0.045, 0.035, 5, '#2b2624'); g.beam([s * 0.34, q.hd[1] + 0.16, q.hd[2] - 0.1], [s * 0.28, q.hd[1] + 0.42, q.hd[2] - 0.1], 0.035, 0.01, 5, '#2b2624'); } for (let i = 0; i < 5; i++) g.box(0, q.nx[1] - 0.5 + i * 0.02, q.nx[2] - i * 0.09, 0.05, 0.35, 0.09, '#d8cdb6'); }
  K.gnu = (g) => gnu(g, 0.75); K.gnuS = (g) => gnu(g, 0);
  function ostrich(g, run) {
    g.ball(0, 1.45, 0, 0.42, 0.42, 0.62, '#1c1a1b', { k: 1, jit: 0.08, top: '#3b3739' }); g.ball(0, 1.6, 0.55, 0.3, 0.26, 0.3, '#f5efe6', { k: 1, jit: 0.16 });
    for (const s of [-1, 1]) { const sw = { amp: run, phase: s > 0 ? 0 : Math.PI, py: 1.25, pz: 0, axis: 0, speed: 15 }; g.beam([s * 0.16, 1.25, 0], [s * 0.16, 0.6, 0.14], 0.1, 0.05, 5, '#e8b7a0', { swing: run ? sw : null }); g.beam([s * 0.16, 0.62, 0.14], [s * 0.16, 0, -0.05], 0.045, 0.04, 5, '#e0a78e', { swing: run ? sw : null }); g.box(s * 0.16, 0, -0.14, 0.1, 0.05, 0.28, '#d1967c', { swing: run ? sw : null }); g.ball(s * 0.42, 1.5, 0.1, 0.1, 0.3, 0.42, '#2a2728', { k: 1, jit: 0.12, swing: { amp: 0.1, axis: 2, py: 0, pz: 0, speed: 15, phase: s } }); }
    g.beam([0, 1.65, -0.45], [0, 2.55, -0.78], 0.075, 0.055, 6, '#e8b7a0'); g.ball(0, 2.62, -0.88, 0.1, 0.1, 0.15, '#d9a48b', { k: 1 }); g.cyl(0, 2.61, -1.1, 0.05, 0.01, 0.2, 4, '#d98c4a', { rx: -1.57 });
  }
  K.ostrich = (g) => ostrich(g, 0.85);
  function camel(g, run, load) {
    const q = quadruped(g, { L: 2.1, H: 2.0, W: 0.75, body: 0.44, leg: 0.085, col: '#b98a55', light: '#e0b983', neck: [0.75, 0.55], neckR: 0.17, head: 0.36, headDown: 0.25, snout: '#c99b66', run, speed: 3.4, tail: 0.6, hoof: '#8a6338' });
    g.ball(0, q.y + 0.52, 0.05, 0.3, 0.48, 0.42, '#c3935c', { k: 1, top: '#e6c08b' });
    if (load) { g.box(0, q.y + 0.25, 0.05, 0.95, 0.16, 1.1, '#a3231b'); for (const s of [-1, 1]) { g.box(s * 0.52, q.y - 0.3, 0.05, 0.22, 0.62, 0.95, s > 0 ? '#1f7a8c' : '#d98a2b', { vary: 0.1 }); g.box(s * 0.64, q.y - 0.12, 0.05, 0.02, 0.12, 0.95, '#f3d9a0'); } g.ball(0, q.y + 1.0, 0.05, 0.22, 0.2, 0.22, '#e9c46a', { k: 1 }); }
  }
  K.camel = (g) => camel(g, 0.32, true); K.camelS = (g) => camel(g, 0, true);
  function llama(g, c, l) { const q = quadruped(g, { L: 1.3, H: 1.15, W: 0.62, body: 0.34, leg: 0.065, col: c, light: l, neck: [0.22, 0.72], neckR: 0.16, head: 0.28, headDown: 0.15, snout: '#d9c5a5', run: 0, tail: 0.1, tailTip: 0.09 }); g.ball(0, q.hd[1] + 0.1, q.hd[2] + 0.02, 0.15, 0.16, 0.15, l, { k: 1, jit: 0.14 }); g.box(0, q.y + 0.24, 0, 0.6, 0.09, 0.6, '#c2255c'); g.box(0, q.y + 0.26, 0, 0.61, 0.09, 0.2, '#f2c200'); g.box(0, q.y + 0.27, 0, 0.62, 0.09, 0.08, '#1c7c9c'); for (const s of [-1, 1]) g.ball(s * 0.13, q.hd[1] - 0.18, q.hd[2] + 0.02, 0.05, 0.09, 0.05, '#e5383b', { k: 0 }); }
  K.llama = (g) => llama(g, '#d8c9ae', '#fbf5e8'); K.llamaB = (g) => llama(g, '#6d4a30', '#a87a53');
  K.sheep = (g) => { g.ball(0, 0.62, 0, 0.36, 0.34, 0.55, '#dedace', { k: 1, jit: 0.12, top: '#ffffff' }); g.ball(0, 0.72, -0.6, 0.15, 0.17, 0.22, '#2a2726', { k: 1 }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.cyl(sx * 0.18, 0, sz * 0.3, 0.05, 0.05, 0.4, 5, '#2a2726'); for (const s of [-1, 1]) g.ball(s * 0.17, 0.78, -0.55, 0.09, 0.04, 0.05, '#2a2726', { k: 0 }); };
  K.horse = (g) => { const q = quadruped(g, { L: 1.8, H: 1.35, W: 0.6, body: 0.36, leg: 0.08, col: '#7d4a28', light: '#b87a48', neck: [0.5, 0.5], neckR: 0.2, head: 0.36, headDown: 0.6, snout: '#5e3820', sock: '#f0e8dc', run: 0, tail: 0.75, tailTip: 0.12, tailCol: '#efdcb0' }); for (let i = 0; i < 7; i++) { const f = i / 6; g.ball(0, q.nx[1] + (q.hd[1] - q.nx[1]) * f + 0.14, q.nx[2] + (q.hd[2] - q.nx[2]) * f + 0.05, 0.1, 0.17, 0.14, '#efdcb0', { k: 0, sway: 0.1 }); } };
  K.horseB = (g) => { const q = quadruped(g, { L: 1.8, H: 1.35, W: 0.6, body: 0.36, leg: 0.08, col: '#3a2c26', light: '#6a5248', neck: [0.65, -0.1], neckR: 0.2, head: 0.36, headDown: 1.2, snout: '#2a201c', run: 0, tail: 0.75, tailTip: 0.12, tailCol: '#1d1715' }); void q; };
  K.yak = (g) => {
    const q = quadruped(g, { L: 2.1, H: 1.5, W: 0.95, body: 0.52, leg: 0.11, col: '#2b2320', light: '#54453d', neck: [0.4, 0.05], neckR: 0.36, head: 0.46, headDown: 0.8, snout: '#b9ada0', run: 0, tail: 0.8, tailTip: 0.17, tailCol: '#3b302b' });
    g.ball(0, q.y + 0.3, -0.45, 0.4, 0.4, 0.5, '#332a26', { k: 1, jit: 0.1, top: '#5d4d44' }); for (let i = 0; i < 9; i++) for (const s of [-1, 1]) g.tri([s * 0.44, q.y - 0.1, -0.9 + i * 0.22], [s * 0.44, q.y - 0.1, -0.7 + i * 0.22], [s * 0.42, q.y - 0.75, -0.8 + i * 0.22], i % 2 ? '#241d1a' : '#3b302b', { swayFlat: 0.03 });
    for (const s of [-1, 1]) { g.beam([s * 0.16, q.hd[1] + 0.2, q.hd[2] - 0.1], [s * 0.52, q.hd[1] + 0.3, q.hd[2] - 0.12], 0.06, 0.045, 5, '#d7cfc0'); g.beam([s * 0.52, q.hd[1] + 0.3, q.hd[2] - 0.12], [s * 0.5, q.hd[1] + 0.75, q.hd[2] - 0.2], 0.045, 0.012, 5, '#efe8da'); } g.box(0, q.y + 0.5, 0.35, 0.8, 0.1, 0.8, '#c0392b'); g.box(0, q.y + 0.52, 0.35, 0.82, 0.1, 0.25, '#f2c200'); g.ball(0, q.nx[1] - 0.45, q.nx[2] - 0.2, 0.09, 0.12, 0.09, '#d9a52b', { k: 0 });
  };
  K.moose = (g) => {
    const q = quadruped(g, { L: 2.5, H: 2.15, W: 0.85, body: 0.52, leg: 0.1, col: '#4a3427', light: '#7a5a43', sock: '#b7a48d', neck: [0.5, 0.35], neckR: 0.3, head: 0.5, headDown: 0.55, snout: '#6a4d3a', run: 0, tail: 0.15, ears: 0.6, earOut: 0.8 }); g.ball(0, q.y + 0.42, -0.6, 0.3, 0.3, 0.45, '#54392a', { k: 1 });
    for (const s of [-1, 1]) { g.beam([s * 0.18, q.hd[1] + 0.25, q.hd[2]], [s * 0.6, q.hd[1] + 0.45, q.hd[2]], 0.06, 0.06, 5, '#c9ae84'); g.ball(s * 1.0, q.hd[1] + 0.62, q.hd[2] + 0.02, 0.5, 0.3, 0.06, '#cbb189', { k: 1, rz: s * 0.45, top: '#ead6b4' }); for (let i = 0; i < 4; i++) g.beam([s * (0.7 + i * 0.22), q.hd[1] + 0.68 + i * 0.06, q.hd[2]], [s * (0.72 + i * 0.26), q.hd[1] + 1.1 + i * 0.05, q.hd[2]], 0.04, 0.012, 4, '#ead6b4'); }
  };
  K.bear = (g) => { const q = quadruped(g, { L: 1.9, H: 1.25, W: 0.95, body: 0.5, leg: 0.15, col: '#4b3020', light: '#7d5637', neck: [0.3, 0.12], neckR: 0.34, head: 0.55, headDown: 0.3, snout: '#a07a55', run: 0.25, speed: 3, ears: 0.6, hoof: '#33211a' }); void q; };

  // Vogelschwarm: n Vögel, Flügel schlagen
  function flock(g, n, size, c, wing, spread, o = {}) {
    const r = rng(n * 7 + 3);
    for (let i = 0; i < n; i++) {
      const vee = o.vee; const side = i % 2 ? 1 : -1; const k = Math.ceil(i / 2);
      const x = vee ? side * k * spread * 0.35 : (r() - 0.5) * spread * 2; const z = vee ? k * spread * 0.4 : (r() - 0.5) * spread * 2; const y = vee ? 0 : (r() - 0.5) * spread * 0.6; const s = size * (0.85 + r() * 0.3); const ph = r() * 6.28;
      g.ball(x, y, z, 0.09 * s, 0.09 * s, 0.32 * s, c, { k: 0 }); if (o.neck) g.beam([x, y, z - 0.25 * s], [x, y + 0.02, z - 0.75 * s], 0.035 * s, 0.03 * s, 4, c); if (o.legs) g.beam([x, y, z + 0.25 * s], [x, y - 0.03, z + 0.75 * s], 0.02 * s, 0.015 * s, 3, o.legs);
      for (const e of [-1, 1]) { const sw = { amp: o.amp || 0.55, phase: ph, py: 0, pz: x, axis: 1, speed: o.speed || 7 }; g.quad([x, y, z - 0.16 * s], [x + e * 0.55 * s, y + 0.05 * s, z - 0.2 * s], [x + e * 0.5 * s, y + 0.05 * s, z + 0.14 * s], [x, y, z + 0.18 * s], c, { swing: sw }); g.tri([x + e * 0.55 * s, y + 0.05 * s, z - 0.2 * s], [x + e * 1.15 * s, y, z + 0.06 * s], [x + e * 0.5 * s, y + 0.05 * s, z + 0.14 * s], wing, { swing: sw }); }
    }
  }
  K.gulls = (g) => flock(g, 7, 1.1, '#ffffff', '#5b6166', 9, { speed: 5, amp: 0.4 });
  K.swallows = (g) => flock(g, 10, 0.6, '#1f2836', '#2b3750', 7, { speed: 14, amp: 0.7 });
  K.cranes = (g) => flock(g, 7, 1.5, '#ffffff', '#1f2326', 7, { vee: true, neck: true, legs: '#2b2b2b', speed: 3.4, amp: 0.5 });
  K.flamingosFly = (g) => flock(g, 11, 1.4, '#ff8fa8', '#23181c', 6, { vee: true, neck: true, legs: '#ff6f8f', speed: 6, amp: 0.55 });
  K.geese = (g) => flock(g, 11, 1.3, '#6d5c4c', '#4a3e34', 6, { vee: true, neck: true, speed: 5, amp: 0.5 });
  K.condor = (g) => { for (const e of [-1, 1]) { const sw = { amp: 0.08, phase: 0, py: 0, pz: 0, axis: 1, speed: 1.2 }; g.quad([0, 0, -0.4], [e * 1.9, 0.18, -0.55], [e * 1.8, 0.18, 0.35], [0, 0, 0.45], '#16151a', { swing: sw }); g.quad([e * 0.4, 0.05, 0.0], [e * 1.7, 0.2, -0.05], [e * 1.7, 0.2, 0.3], [e * 0.4, 0.05, 0.4], '#e9e6df', { swing: sw }); for (let i = 0; i < 5; i++) g.tri([e * 1.85, 0.18, -0.5 + i * 0.17], [e * 1.85, 0.18, -0.36 + i * 0.17], [e * 2.7, 0.3, -0.5 + i * 0.22], '#16151a', { swing: sw }); } g.ball(0, 0, 0, 0.24, 0.22, 0.75, '#1b1a1f', { k: 1 }); g.ball(0, 0.03, -0.78, 0.13, 0.13, 0.17, '#f6f3ec', { k: 0 }); g.ball(0, 0.02, -1.0, 0.09, 0.09, 0.13, '#c97b6a', { k: 0 }); g.tri([-0.25, 0, 0.6], [0.25, 0, 0.6], [0, 0.02, 1.2], '#16151a'); };
  K.flamingo = (g) => { for (const s of [-1, 1]) g.beam([s * 0.07, 0, 0], [s * 0.05, 0.85, 0], 0.018, 0.018, 4, '#ff5f84'); g.ball(0, 1.05, 0.02, 0.17, 0.19, 0.33, '#ff8fae', { k: 1, top: '#ffd0dc' }); let p = [0, 1.12, -0.26]; for (const q of [[0, 1.4, -0.42], [0, 1.68, -0.34], [0, 1.82, -0.42]]) { g.beam(p, q, 0.045, 0.04, 5, '#ff9fb8'); p = q; } g.ball(0, 1.83, -0.5, 0.07, 0.07, 0.1, '#ffa9c0', { k: 0 }); g.tri([0, 1.84, -0.56], [0, 1.78, -0.58], [0, 1.7, -0.7], '#2a1b20'); };
  K.puffin = (g) => { g.ball(0, 0.2, 0, 0.12, 0.17, 0.13, '#1d1f24', { k: 1, paint: (a) => (a.z < -0.3 ? '#ffffff' : '#1d1f24') }); g.ball(0, 0.42, -0.03, 0.09, 0.09, 0.09, '#ffffff', { k: 1 }); g.ball(0, 0.47, 0.0, 0.09, 0.05, 0.09, '#1d1f24', { k: 0 }); g.tri([0, 0.46, -0.1], [0, 0.37, -0.1], [0, 0.4, -0.24], '#f26b21'); for (const s of [-1, 1]) g.box(s * 0.05, 0, -0.05, 0.06, 0.03, 0.1, '#f26b21'); };
  K.whale = (g) => {
    g.add(shape('whaleBody', () => new THREE.SphereGeometry(1, 16, 10)), '#2a3d4d', { sx: 1.7, sy: 1.5, sz: 6.4, smooth: true, paint: (a, b, c, cy) => (cy < 0.36 ? '#dfe6e8' : cy < 0.42 ? '#8fa0aa' : '#2b4052') });
    for (const s of [-1, 1]) { g.quad([s * 1.4, -0.4, -2.2], [s * 1.5, -0.5, -1.2], [s * 4.6, -0.8, 0.4], [s * 4.4, -0.7, -0.5], '#dfe6e8'); g.quad([s * 0.1, 0.1, 6.0], [s * 0.1, 0.1, 6.7], [s * 2.5, 0.3, 7.7], [s * 2.1, 0.25, 6.7], '#24384a'); }
    g.beam([0, 0, 5.2], [0, 0.1, 6.5], 0.62, 0.3, 8, '#2a3d4d'); g.tri([0, 1.3, 1.4], [0, 1.3, 2.7], [0, 2.1, 2.7], '#24384a'); for (let i = 0; i < 7; i++) g.beam([-1.05 + i * 0.35, -0.95, -5.0], [-1.05 + i * 0.35, -1.45, -1.0], 0.05, 0.05, 3, '#b8c5cb');
  };

  // ===========================================================================
  // Fahrzeuge
  // ===========================================================================
  K.vespa = (g) => { const c = '#7fd1c7'; for (const z of [-0.62, 0.55]) g.cyl(0, 0.23, z, 0.23, 0.23, 0.14, 12, '#1d1f22', { rz: 1.5708 }); g.ball(0, 0.55, 0.5, 0.26, 0.3, 0.48, c, { k: 1, smooth: true, top: '#a9e6df' }); g.box(0, 0.32, 0, 0.42, 0.06, 0.8, c); g.box(0, 0.35, -0.45, 0.5, 0.65, 0.07, c, { rx: 0.2 }); g.beam([0, 0.3, -0.65], [0, 1.05, -0.42], 0.045, 0.04, 6, '#dfe6e6'); g.ball(0, 0.98, -0.55, 0.12, 0.1, 0.12, '#fff3b8', { k: 1, glow: 1.6 }); g.beam([-0.3, 1.06, -0.4], [0.3, 1.06, -0.4], 0.025, 0.025, 5, '#33383b'); g.box(0, 0.83, 0.42, 0.3, 0.1, 0.65, '#7a4a2c'); g.ball(0, 1.22, 0.25, 0.2, 0.36, 0.16, '#f4f1e6', { k: 1, smooth: true }); g.ball(0, 1.72, 0.2, 0.15, 0.17, 0.16, '#d8472b', { k: 1, smooth: true }); for (const s of [-1, 1]) { g.beam([s * 0.18, 1.4, 0.2], [s * 0.27, 1.08, -0.36], 0.055, 0.045, 5, '#f4f1e6'); g.beam([s * 0.12, 0.92, 0.25], [s * 0.2, 0.85, -0.15], 0.085, 0.07, 5, '#33507a'); g.beam([s * 0.2, 0.85, -0.15], [s * 0.18, 0.36, -0.1], 0.07, 0.05, 5, '#33507a'); } };
  K.jeep = (g) => { const c = '#c9b27c'; for (const x of [-0.85, 0.85]) for (const z of [-1.35, 1.35]) { g.cyl(x, 0.42, z, 0.42, 0.42, 0.3, 12, '#1f1e1c', { rz: 1.5708 }); g.cyl(x * 1.1, 0.42, z, 0.2, 0.2, 0.14, 8, '#d8d2c2', { rz: 1.5708 }); } g.box(0, 0.6, 0, 1.75, 0.65, 4.0, c, { top: '#e0cd9c' }); g.box(0, 1.25, -1.45, 1.6, 0.22, 1.1, c, { top: '#e0cd9c' }); g.box(0, 1.25, 0.6, 1.7, 0.5, 2.7, '#b9a26b'); for (const x of [-0.8, 0.8]) for (const z of [-0.7, 0.6, 1.9]) g.box(x, 1.7, z, 0.07, 0.85, 0.07, '#4a4336'); g.box(0, 2.52, 0.6, 1.85, 0.1, 2.9, '#8d9a63', { top: '#b3bd85' }); g.quad([-0.75, 1.5, -0.85], [0.75, 1.5, -0.85], [0.75, 2.2, -0.65], [-0.75, 2.2, -0.65], '#a9c8d0'); for (const x of [-0.6, 0.6]) g.ball(x, 0.98, -2.02, 0.14, 0.14, 0.06, '#fff3b8', { k: 1, glow: 1.5 }); for (const [x, z, s] of [[-0.4, -0.1, '#d8472b'], [0.4, 0.9, '#2f8f5b'], [-0.4, 1.3, '#2456a6']]) { g.ball(x, 1.95, z, 0.2, 0.3, 0.16, s, { k: 1 }); g.ball(x, 2.32, z, 0.13, 0.15, 0.13, '#8a5a3c', { k: 1 }); } };
  K.shinkansenHead = (g) => { const w = '#f7f8fa'; g.box(0, 0.5, 4, 3.2, 3.2, 14, w, { top: '#ffffff' }); g.box(0, 1.55, 4, 3.24, 0.3, 14, '#1f4fa3'); g.add(shape('nose', () => new THREE.SphereGeometry(1, 14, 10, 0, 6.2832, 0, Math.PI / 2)), w, { x: 0, y: 2.1, z: -3, sx: 1.6, sy: 8, sz: 1.6, rx: -Math.PI / 2, smooth: true }); g.ball(0, 2.75, -5.4, 0.95, 0.5, 1.7, '#2a3440', { k: 1, smooth: true, rx: -0.12 }); windows(g, -1.63, 2.3, 4, 8, 1, 1.5, 1, 0.8, 0.6, 'x', '#bfe0f2'); windows(g, 1.63, 2.3, 4, 8, 1, 1.5, 1, 0.8, 0.6, 'x', '#bfe0f2'); for (const s of [-1, 1]) g.ball(s * 0.8, 1.6, -8.4, 0.2, 0.12, 0.4, '#fff7d0', { k: 0, glow: 2 }); };
  K.shinkansenCar = (g) => { g.box(0, 0.5, 0, 3.2, 3.2, 21, '#f7f8fa', { top: '#ffffff' }); g.box(0, 1.55, 0, 3.24, 0.3, 21, '#1f4fa3'); g.box(0, 0.2, 0, 2.6, 0.4, 18, '#3b4248'); windows(g, -1.63, 2.3, 0, 13, 1, 1.5, 1, 0.8, 0.6, 'x', '#bfe0f2'); windows(g, 1.63, 2.3, 0, 13, 1, 1.5, 1, 0.8, 0.6, 'x', '#bfe0f2'); };
  K.locomotive = (g) => { g.box(0, 0.9, 0, 3.0, 0.5, 15, '#23282c'); g.box(0, 1.4, 2.4, 2.4, 2.7, 9.6, '#c8281f', { top: '#e2483a' }); g.box(0, 1.4, -4.2, 3.0, 3.3, 3.4, '#c8281f', { top: '#e2483a' }); g.box(0, 1.4, -6.5, 2.6, 1.7, 1.4, '#c8281f', { top: '#e2483a' }); g.box(0, 3.5, -5.94, 2.4, 0.8, 0.1, '#1c2329'); for (const s of [-1, 1]) { g.box(s * 1.52, 3.2, -4.2, 0.06, 0.9, 2, '#1c2329'); g.box(s * 1.22, 2.4, 2.4, 0.06, 0.4, 9.4, '#ffffff'); g.ball(s * 0.6, 2.4, -7.25, 0.18, 0.18, 0.08, '#fff7d0', { k: 0, glow: 2 }); } for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.cyl(s * 0.9, 0.5, -5.4 + i * 2.1, 0.5, 0.5, 0.2, 10, '#15181a', { rz: 1.5708 }); g.box(0, 4.1, 3, 0.8, 0.5, 1.6, '#2b3034'); };
  function wagon(g, kind, c, l) { g.box(0, 0.9, 0, 2.9, 0.3, 14, '#23282c'); if (kind === 'box') { g.box(0, 1.2, 0, 2.9, 3.3, 13.4, c, { top: l, vary: 0.05 }); g.box(1.47, 1.3, 0, 0.05, 3, 2.6, l); g.box(-1.47, 1.3, 0, 0.05, 3, 2.6, l); } else if (kind === 'tank') { g.cyl(0, 2.6, 0, 1.4, 1.4, 12.6, 14, c, { rx: 1.5708, top: l }); g.cyl(0, 3.8, 0, 0.5, 0.5, 0.6, 8, l); } else { g.box(0, 1.2, 0, 2.9, 1.8, 13.2, c, { top: l }); for (let i = 0; i < 5; i++) g.ball(0, 2.9, -5 + i * 2.5, 1.2, 0.6, 1.5, '#e0b44a', { k: 1, jit: 0.1 }); } for (const z of [-5, -3.6, 3.6, 5]) for (const s of [-1, 1]) g.cyl(s * 0.9, 0.45, z, 0.45, 0.45, 0.2, 9, '#15181a', { rz: 1.5708 }); }
  K.wagonA = (g) => wagon(g, 'box', '#7b3b1f', '#a85a34'); K.wagonB = (g) => wagon(g, 'tank', '#30363a', '#5c656b'); K.wagonC = (g) => wagon(g, 'open', '#24557a', '#3f7fa8'); K.wagonD = (g) => wagon(g, 'box', '#1f6b4a', '#3a9468');
  K.balloon = (g, o = {}) => {
    const cs = o.cols || ['#e5383b', '#f9c74f', '#f3722c', '#fff3dc']; const seg = lod ? 12 : 20; const rings = lod ? 7 : 12;
    const P = (i, j) => { const v = j / rings; const a = (i / seg) * 6.2832; const y = 4.2 + (1 - Math.cos(v * Math.PI * 0.86)) * 5.0; const r = Math.sin(v * Math.PI * 0.86 + 0.42) * 5.0 * (v < 0.15 ? 0.5 + v * 3.3 : 1); return [Math.cos(a) * Math.max(0.35, r), 17.8 - y + 2.0, Math.sin(a) * Math.max(0.35, r)]; };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const c = cs[Math.floor(i / (seg / (cs.length * (seg > 12 ? 1 : 1)))) % cs.length]; g.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), j === 3 || j === 4 ? cs[(Math.floor(i / 2) + 1) % cs.length] : c, { glow: 0.35 }); }
    g.box(0, 0, 0, 1.6, 1.15, 1.6, '#8a5a32', { vary: 0.2, top: '#b07b48' }); for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) g.beam([x, 1.1, z], [x * 1.6, 4.6, z * 1.6], 0.025, 0.025, 3, '#4a3626'); g.ball(0, 2.4, 0, 0.2, 0.5, 0.2, '#ffb52e', { k: 0, glow: 2 });
  };
  K.balloonB = (g) => K.balloon(g, { cols: ['#1f7a8c', '#e9f5f2', '#e9c46a', '#2a9d8f'] });
  K.balloonC = (g) => K.balloon(g, { cols: ['#7b2cbf', '#ffafcc', '#ffc8dd', '#5a189a'] });

  // ===========================================================================
  // Sammelstücke (rund 0.5 m gross, Mittelpunkt im Ursprung)
  // ===========================================================================
  const I = {};
  const GL = { glow: 1.5 };
  I.grapes = (g) => { [[0, 3], [1, 4], [2, 3], [3, 2], [4, 1]].forEach(([j, n]) => { for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + j; const r = n > 1 ? 0.07 + n * 0.028 : 0; g.ball(Math.cos(a) * r, 0.2 - j * 0.12, Math.sin(a) * r, 0.1, 0.1, 0.1, '#7a2fa0', { k: 1, smooth: true, top: '#c47df0', glow: 0.6 }); } }); g.cyl(0, 0.27, 0, 0.02, 0.015, 0.16, 4, '#6b4a2a'); g.tri([0, 0.33, 0], [0.26, 0.42, 0.06], [0.16, 0.24, -0.06], '#6fbf3a', GL); };
  I.barrel = (g) => { const t = new Geo(); K.botte(t); for (let i = 0; i < t.f.length; i += 4) t.f[i + 1] = 0.75; for (let i = 0; i < t.c.length; i += 3) { t.c[i] = Math.min(1, t.c[i] * 1.9); t.c[i + 1] *= 1.55; t.c[i + 2] *= 1.2; } g.merge(t, { s: 0.5, y: -0.25 }); g.ball(0, 0.02, 0.215, 0.07, 0.09, 0.03, '#c0305a', { k: 1, glow: 1.4 }); };
  I.sakura = (g) => { for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; g.ball(Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0, 0.17, 0.13, 0.05, '#ff9fc4', { k: 1, rz: a, top: '#ffe3ee', glow: 0.9 }); } g.ball(0, 0, 0.02, 0.08, 0.08, 0.07, '#ffd34d', { k: 1, ...GL }); };
  I.ember = (g) => { g.add(shape('oct', () => new THREE.OctahedronGeometry(1, 0)), '#ff3c00', { sx: 0.2, sy: 0.32, sz: 0.2, top: '#ffd23e', glow: 2.2 }); g.add(shape('oct', () => new THREE.OctahedronGeometry(1, 0)), '#ff7a1a', { sx: 0.1, sy: 0.17, sz: 0.1, x: 0.24, y: 0.12, glow: 2.2 }); g.add(shape('oct', () => new THREE.OctahedronGeometry(1, 0)), '#ff7a1a', { sx: 0.08, sy: 0.14, sz: 0.08, x: -0.22, y: -0.1, glow: 2.2 }); };
  I.shell = (g) => { for (let i = 0; i < 7; i++) { const a = -1.15 + i * 0.383; const b = a + 0.383; g.quad([0, -0.24, 0.03], [Math.sin(a) * 0.34, Math.cos(a) * 0.34 - 0.08, -0.04], [Math.sin((a + b) / 2) * 0.37, Math.cos((a + b) / 2) * 0.37 - 0.08, 0.06], [Math.sin(b) * 0.34, Math.cos(b) * 0.34 - 0.08, -0.04], i % 2 ? '#ffd9c2' : '#ff9f80', { glow: 0.7 }); } g.ball(0, -0.24, 0, 0.1, 0.06, 0.06, '#ffc2a6', { k: 0, glow: 0.7 }); };
  I.lantern = (g) => { g.cyl(0, 0.2, 0, 0.16, 0.03, 0.14, 6, '#d9a52b', { top: '#ffe08a' }); g.cyl(0, -0.2, 0, 0.17, 0.17, 0.4, 6, '#ff8c1a', { top: '#ffd257', glow: 1.9 }); g.cyl(0, -0.27, 0, 0.12, 0.19, 0.08, 6, '#d9a52b'); g.ring(0, 0.38, 0, 0.06, 0.015, '#d9a52b', { seg: 10 }); };
  I.sun = (g) => { g.cyl(0, 0, 0, 0.22, 0.22, 0.06, 18, '#f2b632', { rx: 1.5708, glow: 1.0, top: '#ffe07a' }); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; g.tri([Math.cos(a - 0.14) * 0.23, Math.sin(a - 0.14) * 0.23, 0], [Math.cos(a + 0.14) * 0.23, Math.sin(a + 0.14) * 0.23, 0], [Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0], '#ffcf3a', { glow: 1.1 }); } for (const s of [-1, 1]) g.ball(s * 0.08, 0.05, 0.04, 0.03, 0.03, 0.03, '#7a4a10', { k: 0 }); g.box(0, -0.12, 0.035, 0.13, 0.03, 0.03, '#7a4a10'); };
  I.maple = (g) => { const pts = [[0, 0.4], [0.07, 0.2], [0.2, 0.28], [0.17, 0.12], [0.38, 0.14], [0.27, -0.02], [0.34, -0.1], [0.1, -0.13], [0.03, -0.13]]; for (const s of [-1, 1]) for (let i = 0; i < pts.length - 1; i++) g.tri([0, 0, 0.03], [s * pts[i][0], pts[i][1], 0], [s * pts[i + 1][0], pts[i + 1][1], 0], i % 2 ? '#ff5a2e' : '#e0301e', { glow: 0.9 }); g.box(0, -0.36, 0, 0.025, 0.26, 0.025, '#8a3a1a'); };
  I.elephant = (g) => { const t = new Geo(); K.elephantS(t); for (let i = 0; i < t.c.length; i += 3) { t.c[i] = 0.78; t.c[i + 1] = 0.32; t.c[i + 2] = 0.06; } for (let i = 0; i < t.f.length; i += 4) { t.f[i + 1] = 0.7; t.f[i + 2] = 0; } g.merge(t, { s: 0.17, y: -0.27 }); };
  I.bell = (g) => { const pr = [[0.0, 0.26], [0.09, 0.25], [0.14, 0.16], [0.17, 0], [0.22, -0.16], [0.28, -0.24]].map((p) => new THREE.Vector2(p[0], p[1])); g.add(new THREE.LatheGeometry(pr, 14).toNonIndexed(), '#d99a1e', { smooth: true, top: '#ffe38a', glow: 0.7 }); g.ball(0, -0.27, 0, 0.06, 0.06, 0.06, '#a8741a', { k: 1 }); g.ring(0, 0.32, 0, 0.06, 0.018, '#ffd55a', { seg: 10 }); };

  // ===========================================================================
  // Fahrer: Teile, die einzeln bewegt werden
  // ===========================================================================
  const RIDER = { bb: [0, 0.29, 0.02], crank: 0.17, hip: [0.085, 1.0, 0.2], thigh: 0.45, shin: 0.46 };
  function riderParts(o) {
    const jersey = o.jersey; const trim = o.trim; const skin = o.skin || '#d9a07a'; const short = o.short || '#1b2028'; const frame = o.frame || trim;
    const parts = {};
    // Velo ohne Räder und Kurbel
    let g = new Geo();
    const tube = (a, b, r, c = frame) => g.beam(a, b, r, r, 8, c, { smooth: true });
    tube([0, 0.29, 0.02], [0, 0.86, 0.2], 0.022); tube([0, 0.29, 0.02], [0, 0.72, -0.44], 0.03); tube([0, 0.8, 0.18], [0, 0.82, -0.4], 0.02);
    for (const s of [-1, 1]) { tube([s * 0.045, 0.34, 0.42], [s * 0.03, 0.29, 0.03], 0.012); tube([s * 0.045, 0.34, 0.42], [s * 0.02, 0.78, 0.18], 0.01); tube([s * 0.05, 0.34, -0.6], [s * 0.035, 0.72, -0.47], 0.014, '#1b1f24'); }
    tube([0, 0.7, -0.44], [0, 0.94, -0.38], 0.022, '#1b1f24'); tube([0, 0.85, 0.2], [0, 0.95, 0.23], 0.014, '#1b1f24');
    g.box(0, 0.94, 0.2, 0.13, 0.04, 0.26, '#15181c'); g.beam([-0.2, 0.95, -0.42], [0.2, 0.95, -0.42], 0.014, 0.014, 6, '#15181c');
    for (const s of [-1, 1]) { g.beam([s * 0.2, 0.95, -0.42], [s * 0.21, 0.95, -0.52], 0.015, 0.015, 6, '#15181c'); g.beam([s * 0.21, 0.96, -0.52], [s * 0.21, 0.82, -0.5], 0.014, 0.014, 6, '#15181c'); g.box(s * 0.21, 0.96, -0.55, 0.03, 0.09, 0.05, '#15181c'); }
    g.beam([0, 0.4, -0.08], [0, 0.58, -0.24], 0.035, 0.035, 8, '#e8edf0', { smooth: true }); g.box(0, 0.86, 0.3, 0.05, 0.05, 0.02, '#ff2d2d', { glow: 2 });
    parts.bike = g.build();
    // Rad
    g = new Geo(); g.ring(0, 0, 0, 0.325, 0.017, '#121417', { ry: Math.PI / 2, seg: 28 }); g.ring(0, 0, 0, 0.295, 0.02, o.rim || '#2a3036', { ry: Math.PI / 2, seg: 28 });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; g.beam([0, 0, 0], [0, Math.sin(a) * 0.29, Math.cos(a) * 0.29], 0.004, 0.004, 3, '#c9d1d6'); } g.cyl(0, 0, 0, 0.03, 0.03, 0.07, 8, '#8b9499', { rz: 1.5708 }); g.box(0, 0.24, 0.0, 0.014, 0.05, 0.09, '#ffe27a', { glow: 0.6 });
    parts.wheel = g.build();
    // Kurbel mit Pedalen
    g = new Geo(); g.cyl(0.045, 0, 0, 0.095, 0.095, 0.012, 18, '#aab2b7', { rz: 1.5708 }); for (const s of [-1, 1]) g.box(s * 0.075, s > 0 ? -0.17 : 0, 0, 0.018, 0.17, 0.028, '#2b3036');
    parts.crank = g.build();
    // Beine: Oberschenkel, Unterschenkel, Schuh – Ursprung jeweils oben, zeigen nach −y
    g = new Geo(); g.capsule([0, -0.02, 0], [0, -0.3, 0], 0.078, short); g.capsule([0, -0.3, 0], [0, -RIDER.thigh, 0], 0.062, skin); parts.thigh = g.build();
    g = new Geo(); g.capsule([0, 0, 0], [0, -0.25, 0.015], 0.055, skin); g.capsule([0, -0.27, 0.01], [0, -RIDER.shin + 0.03, 0], 0.042, o.sock || '#ffffff'); parts.shin = g.build();
    g = new Geo(); g.ball(0, -0.015, -0.06, 0.05, 0.045, 0.14, o.shoe || '#f6f7f8', { k: 1, smooth: true }); g.box(0, -0.075, -0.05, 0.1, 0.025, 0.09, '#23272b'); parts.shoe = g.build();
    // Oberkörper mit Armen und Kopf (Ursprung = Sattel)
    g = new Geo();
    const torso = new THREE.CapsuleGeometry(0.155, 0.36, 6, 16, 8).toNonIndexed();
    g.add(torso, jersey, { smooth: true, x: 0, y: 0.27, z: -0.17, rx: -0.86, sx: 1.08, sz: 0.82, paint: (a, b, c) => { const y = (Math.min(a.y, b.y, c.y) + Math.max(a.y, b.y, c.y)) / 2; return y > 0.05 && y < 0.13 ? trim : jersey; } });
    g.ball(0, 0.03, 0.03, 0.165, 0.13, 0.16, short, { k: 2, smooth: true });
    for (const s of [-1, 1]) { g.ball(s * 0.17, 0.44, -0.37, 0.075, 0.075, 0.075, jersey, { k: 1, smooth: true }); g.capsule([s * 0.18, 0.43, -0.38], [s * 0.225, 0.22, -0.52], 0.05, jersey); g.capsule([s * 0.225, 0.21, -0.52], [s * 0.21, 0.02, -0.71], 0.036, skin); g.ball(s * 0.21, 0.01, -0.735, 0.042, 0.042, 0.06, '#1b2028', { k: 1 }); }
    g.box(0, 0.16, 0.0, 0.2, 0.12, 0.05, trim, { rx: -0.86 }); g.capsule([0, 0.47, -0.4], [0, 0.55, -0.46], 0.052, skin);
    g.ball(0, 0.64, -0.5, 0.088, 0.11, 0.1, skin, { k: 2, smooth: true });
    g.ball(0, 0.7, -0.49, 0.115, 0.095, 0.15, o.helmet || '#f4f6f7', { k: 2, smooth: true, rx: 0.12, paint: (a, b, c) => (Math.abs((a.x + b.x + c.x) / 3) < 0.22 && (a.y + b.y + c.y) > 0.6 ? trim : (o.helmet || '#f4f6f7')) });
    g.box(0, 0.63, -0.595, 0.15, 0.04, 0.03, '#15181c'); if (o.hair) g.capsule([0, 0.6, -0.4], [0, 0.45, -0.28], 0.035, o.hair, { sway: 0 });
    parts.upper = g.build();
    return parts;
  }

  // ===========================================================================
  // Zugriff mit Zwischenspeicher
  // ===========================================================================
  const cache = new Map();
  function geometry(kind, level = 0) {
    const key = `${kind}|${level}`;
    let g = cache.get(key);
    if (!g) {
      const fn = K[kind];
      if (!fn) throw new Error(`Unbekanntes Objekt: ${kind}`);
      lod = level; const b = new Geo(); fn(b); lod = 0;
      g = b.build(); cache.set(key, g);
    }
    return g;
  }
  function item(kind) {
    const key = `item|${kind}`;
    let g = cache.get(key);
    if (!g) { const b = new Geo(); (I[kind] || I.sun)(b); g = b.build(); cache.set(key, g); }
    return g;
  }
  function dispose() { for (const g of cache.values()) g.dispose(); cache.clear(); }

  return { Geo, geometry, item, riderParts, RIDER, rng, rgb, mix3, hash3, kinds: Object.keys(K), items: Object.keys(I), dispose };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createWorldKit };
