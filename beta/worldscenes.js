'use strict';
// ---------------------------------------------------------------------------
// worldscenes.js – Landschaften der Weltreise (nur Daten).
// Pro Fahrt: Licht über die Zeit (sky), Hintergrundberge, Landschaftstypen (biomes),
// einzelne Wahrzeichen (marks), bewegte Darsteller (actors), Brücken und Tunnel.
// Zeiten in Minuten, Abstände d in Metern ab Strassenmitte (− = links, + = rechts).
//
// Seitenprofil (L/R): p = [[Abstand, Höhe über Strasse], …], n/nf = Hügel (Höhe, Dichte),
//   r/rf/r0/r1 = Felszacken, dune = Dünen, step = Terrassen (Stufenhöhe je Welt), lake = [a, b, c, e] Wasser
//   zwischen Ufer a–b und Gegenufer c–e, isl = Inseln.
// ---------------------------------------------------------------------------

// Streuung: Anzahl je 100 m, Abstand von–bis
const wS = (kind, n, d0, d1, o = {}) => ({ kind, n, d0, d1, ...o });
// Reihe: alle x Meter, feste Abstände
const wR = (kind, every, at, o = {}) => ({ kind, every, at, ...o });
const wL = (at, kind, d, o = {}) => ({ at, kind, d, ...o });

const SEA = [12, 40, 1e6, 2e6];
// Häuserzeile: Palazzi lückenlos hintereinander (Name, Farbton), Front zur Strasse
const PAL_LEN = { palA: 10, palB: 7.4, palC: 9, palD: 8 };
function wTown(side, at, list) {
  const total = list.reduce((s, [k]) => s + PAL_LEN[k], 0); let z = 0;
  return list.map(([kind, tint]) => { const off = z + PAL_LEN[kind] / 2; z += PAL_LEN[kind]; return wR(kind, total, [side * at], { yaw: 'road', flip: 1, off, tint }); });
}

const WORLD_SCENES = {
  // =========================================================== Toskana
  'welt-toskana': {
    curve: [[46, 760], [20, 310], [5, 130]], ex: 1.5, backdrop: [{ r: 3400, h: 420, rough: 0.5, c: '#8a7ba0', c2: '#a99ab0', haze: 0.55, seed: 3 }, { r: 2300, h: 230, rough: 0.35, c: '#7f8a5e', c2: '#a8a06a', haze: 0.45, seed: 8 }],
    weather: [{ from: 0, to: 30, kind: 'pollen' }],
    sky: [
      { at: 0, zen: '#4d86c6', hor: '#fbe0a6', sun: '#ffd48a', sunI: 3.0, el: 26, az: -48, glow: 0.8, amb: '#bcd3ee', gnd: '#b59a5e', ambI: 1.45, fog: 900, cloud: 0.35, cl: '#fff2d6', cd: '#d8b9a8' },
      { at: 14, zen: '#4a78bd', hor: '#ffcf86', sun: '#ffbe6a', sunI: 3.0, el: 17, az: -40, glow: 1.0, amb: '#b3c4ea', gnd: '#b58e56', ambI: 1.35, fog: 850, cloud: 0.4, cl: '#ffe6bf', cd: '#d79c8e' },
      { at: 24, zen: '#46599f', hor: '#ff9f5e', sun: '#ff9a4a', sunI: 2.6, el: 9, az: -30, glow: 1.25, amb: '#a9aee0', gnd: '#9c6f55', ambI: 1.3, fog: 800, cloud: 0.45, cl: '#ffc79a', cd: '#a8648a', night: 0.5 },
      { at: 30, zen: '#2f3c7d', hor: '#f4777a', sun: '#ff7f52', sunI: 1.9, el: 4, az: -25, glow: 1.3, amb: '#8f95d6', gnd: '#7b5570', ambI: 1.25, fog: 760, cloud: 0.45, cl: '#ff9f9a', cd: '#5f4a86', night: 1, star: 0.35 },
    ],
    biomes: {
      reben: {
        g: { a: '#86953f', b: '#bfae55', rock: '#a58c60', near: '#c7ac74' },
        L: { p: [[7, 0], [40, 2], [140, 12], [420, 46]], n: 16, nf: 0.0062 }, R: { p: [[7, 0], [40, -2], [150, -14], [420, 14]], n: 18, nf: 0.0058 },
        rows: [wR('vine', 8, [-9, -12.2, -15.4, -18.6, -21.8, -25, -28.2, -31.4, -34.6, 10, 13.2, 16.4, 19.6, 22.8, 26, 29.2, 32.4, 35.6, 38.8]), wR('kmStone', 160, [4.6])],
        scatter: [wS('grass', 40, 4.4, 9), wS('poppy', 9, 4.6, 8.4), wS('cypress', 2.2, 44, 260, { s: [0.8, 1.2] }), wS('olive', 2.5, 42, 200), wS('umbrella', 0.7, 44, 180, { s: [0.9, 1.4] }), wS('farmhouse', 0.35, 60, 170), wS('bush', 3, 40, 160)],
      },
      zypressen: {
        g: { a: '#9aa448', b: '#d5bd62', rock: '#a58c60', near: '#c7ac74', fields: ['#c9ad4e', '#9aa845', '#dcc267', '#7f9440', '#b99a52'] },
        L: { p: [[7, 0], [60, -4], [200, -10], [420, 30]], n: 22, nf: 0.006 }, R: { p: [[7, 0], [50, 3], [180, 16], [420, 40]], n: 20, nf: 0.006 },
        rows: [wR('cypress', 13, [-6.4, 6.4], { s: [0.92, 1.12] }), wR('wallStone', 8, [8.4])],
        scatter: [wS('grass', 34, 4.4, 14), wS('lavender', 16, 8.8, 20), wS('wheat', 26, 9, 32), wS('hay', 1.6, 16, 80), wS('olive', 1.6, 30, 200), wS('farmhouse', 0.35, 50, 160), wS('cypress', 1.6, 60, 260), wS('umbrella', 0.6, 40, 160, { s: [0.9, 1.4] })],
      },
      mohn: {
        g: { a: '#88a044', b: '#c4b559', rock: '#a58c60', near: '#c7ac74', fields: ['#b8412c', '#96a546', '#c9b355', '#b34a30', '#a5b04c'] },
        L: { p: [[7, 0], [60, 1], [220, 8], [420, 40]], n: 18, nf: 0.0056 }, R: { p: [[7, 0], [60, -3], [220, -8], [420, 24]], n: 20, nf: 0.0056 },
        scatter: [wS('poppy', 150, 4.6, 34), wS('grass', 40, 4.4, 16), wS('wheat', 20, 10, 36), wS('hay', 1.2, 20, 90), wS('cypress', 1.8, 30, 260), wS('oak', 1.0, 24, 160), wS('farmhouse', 0.3, 60, 170), wS('umbrella', 0.8, 30, 160, { s: [0.9, 1.5] })],
      },
      oliven: {
        g: { a: '#9a9a50', b: '#c8b068', rock: '#ab9468', near: '#c9b07c' },
        L: { p: [[7, 0], [30, 3], [120, 18], [400, 60]], n: 16, nf: 0.0065 }, R: { p: [[7, 0], [40, -3], [160, -18], [420, 10]], n: 18, nf: 0.006 },
        rows: [wR('wallStone', 8, [-5.6])],
        scatter: [wS('olive', 17, 9, 110, { s: [0.8, 1.35] }), wS('grassDry', 30, 4.6, 16), wS('lavender', 14, 4.8, 12), wS('cypress', 1.6, 30, 240), wS('farmhouse', 0.35, 46, 150), wS('bushDry', 4, 8, 80), wS('rock', 2, 6, 60)],
      },
      dorf: {
        g: { a: '#a99a5c', b: '#cbb377', rock: '#b59c70', near: '#cdb58a' }, road: 'cobble',
        L: { p: [[8, 0], [40, 3], [120, 10], [400, 20]], n: 8, nf: 0.006 }, R: { p: [[8, 0], [40, -2], [120, -12], [400, 0]], n: 10, nf: 0.006 },
        rows: [wR('townA', 27, [-10.2, 10.6], { yaw: 'road' }), wR('townB', 27, [-10, 10.2], { yaw: 'road', off: 9 }), wR('townC', 27, [-10.6, 10.8], { yaw: 'road', off: 18 }), wR('lampM', 9, [-4.9, 4.9])],
        scatter: [wS('townA', 5, 24, 90, { yaw: 'road', yj: 0.12, gap: 9 }), wS('townB', 5, 24, 90, { yaw: 'road', yj: 0.12, gap: 9 }), wS('townC', 4, 24, 90, { yaw: 'road', yj: 0.12, gap: 9 }), wS('tower', 1.7, 26, 110, { yaw: 'road', s: [0.7, 1.15], gap: 8 }), wS('cypress', 3, 14, 120), wS('umbrella', 1.2, 14, 100), wS('crate', 3, 5.2, 7), wS('flowersPink', 14, 4.6, 7.5)],
      },
    },
    marks: [wL(3.2, 'farmhouse', -46, { s: 1.3 }), wL(8.6, 'farmhouse', 58, { s: 1.2 }), wL(24.7, 'gateTown', 0, { yaw: 'road' }), wL(27.2, 'campanile', -17, { s: 1.15 }), wL(28.4, 'tower', 14, { s: 1.1 }), wL(29.4, 'gateTown', 0, { yaw: 'road' }),
      ...[[13.4, -70, 34, 'balloon'], [14.2, 90, 52, 'balloonB'], [14.9, -130, 70, 'balloonC'], [15.6, 60, 40, 'balloonB'], [16.3, -46, 30, 'balloon'], [17.2, 150, 80, 'balloonC'], [18, -110, 56, 'balloonB'], [18.8, 80, 46, 'balloon']].map(([at, d, y, k]) => wL(at, k, d, { y, bob: 2.2, s: 1.25 }))],
    actors: [{ kind: 'pass', geo: 'vespa', at: 3.8 }, { kind: 'pass', geo: 'vespa', at: 12.2 }, { kind: 'pass', geo: 'vespa', at: 22.4 }, { kind: 'birds', geo: 'swallows', at: 1.5 }, { kind: 'birds', geo: 'swallows', at: 10 }, { kind: 'birds', geo: 'swallows', at: 19 }, { kind: 'birds', geo: 'swallows', at: 27 }],
  },

  // =========================================================== Montepulciano
  // Vorbild: Porta al Prato, Corso mit Marzocco-Säule und Torre di Pulcinella, San Biagio, Val d’Orcia, Piazza Grande
  'welt-montepulciano': {
    curve: [[40, 780], [15, 340], [3.2, 150]], ex: 1.35, backdrop: [{ r: 3500, h: 380, rough: 0.45, c: '#7c86a8', c2: '#9ba3b8', haze: 0.6, seed: 6 }, { r: 2300, h: 210, rough: 0.3, c: '#7f8f5a', c2: '#b3ab6e', haze: 0.45, seed: 9 }],
    hero: { kind: 'amiata', az: 17, dist: [3300, 2900], span: [11, 30], h: 500, w: 4300, c: '#66759c', c2: '#7f8db0', snow: 0 },
    borgo: [{ from: 0, to: 8.75, x: -250, z: [1080, 150], y: -8, yaw: 0.35 }, { from: 17.2, to: 24.9, x: 265, z: [1120, 170], y: -8, yaw: -0.4 }],
    weather: [{ from: 0, to: 8.4, kind: 'pollen' }, { from: 13, to: 24.6, kind: 'pollen' }, { from: 26.1, to: 27.1, kind: 'confetti' }, { from: 27.9, to: 30, kind: 'firefly', k: 0.7 }],
    sky: [
      { at: 0, zen: '#2f7fd2', hor: '#d8ecf8', sun: '#fff2d2', sunI: 3.2, el: 48, az: -58, glow: 0.4, amb: '#c9def5', gnd: '#b5a068', ambI: 1.5, fog: 1050, cloud: 0.42, cl: '#ffffff', cd: '#c4cedb' },
      { at: 9, zen: '#3580cf', hor: '#e4eef3', sun: '#ffeec6', sunI: 3.2, el: 42, az: -50, glow: 0.45, amb: '#cbdcf0', gnd: '#b99f6e', ambI: 1.6, fog: 1000, cloud: 0.4, cl: '#ffffff', cd: '#c9cbd4' },
      { at: 15, zen: '#3f80c8', hor: '#f8e6bd', sun: '#ffdf9e', sunI: 3.1, el: 29, az: -46, glow: 0.7, amb: '#c3d4ec', gnd: '#b89a5c', ambI: 1.45, fog: 1000, cloud: 0.36, cl: '#fff6e2', cd: '#d3bfb4' },
      { at: 21, zen: '#4577ba', hor: '#ffd08c', sun: '#ffc274', sunI: 3.0, el: 17, az: -40, glow: 1.0, amb: '#b4c3e8', gnd: '#b38c55', ambI: 1.35, fog: 900, cloud: 0.4, cl: '#ffe4bb', cd: '#d39a8c' },
      { at: 25.2, zen: '#40549b', hor: '#ff9f62', sun: '#ff9d50', sunI: 2.5, el: 9, az: -32, glow: 1.2, amb: '#adb0e0', gnd: '#a07658', ambI: 1.4, fog: 820, cloud: 0.42, cl: '#ffc49a', cd: '#a5638a', night: 0.62 },
      { at: 27.4, zen: '#2c3a7c', hor: '#f5806f', sun: '#ff8455', sunI: 1.9, el: 5, az: 34, glow: 1.3, amb: '#989dd8', gnd: '#80586c', ambI: 1.4, fog: 800, cloud: 0.4, cl: '#ffa394', cd: '#66508c', night: 0.95, star: 0.25 },
      { at: 30, zen: '#1f2b66', hor: '#d9708c', sun: '#ff7a5a', sunI: 1.3, el: 3, az: 36, glow: 1.2, amb: '#8790d0', gnd: '#6a5072', ambI: 1.4, fog: 860, cloud: 0.32, cl: '#e58aa0', cd: '#433c7a', night: 1, star: 0.7 },
    ],
    biomes: {
      reben: {
        g: { a: '#7f9a3e', b: '#b9b257', rock: '#a58c60', near: '#c9b07c' },
        L: { p: [[7, 0], [40, 2], [140, 10], [420, 30]], n: 14, nf: 0.006 }, R: { p: [[7, 0], [40, -2], [150, -12], [420, 6]], n: 16, nf: 0.0058 },
        rows: [wR('vine', 8, [-9.4, -12.6, -15.8, -19, -22.2, -25.4, -28.6, -31.8, -35, 9.4, 12.6, 15.8, 19, 22.2, 25.4, 28.6, 31.8, 35]), wR('cypress', 64, [-6.6, 6.6], { s: [0.8, 1] })],
        scatter: [wS('grass', 40, 4.4, 8.6), wS('poppy', 12, 4.6, 8.2), wS('flowersPink', 4, 5, 8), wS('cypress', 2, 44, 260, { s: [0.8, 1.2] }), wS('olive', 3, 42, 200), wS('umbrella', 0.8, 44, 180, { s: [0.9, 1.4] }), wS('podere', 0.22, 70, 190, { gap: 26 }), wS('bush', 3, 40, 160)],
      },
      mauer: {
        g: { a: '#8b9c48', b: '#bfb062', rock: '#b09a6e', near: '#c9b285' },
        L: { p: [[7, 0], [11.5, 0.6], [16, 2.4], [24, 8.5], [60, 12], [300, 14]], n: 3, nf: 0.008, n0: 40 }, R: { p: [[7, 0], [14, -1.5], [60, -16], [220, -44], [420, -36]], n: 12, nf: 0.006 },
        rows: [wR('mura', 8, [-14.5], { yaw: 'road' }), wR('muraTorre', 88, [-14.2]), wR('cypress', 30, [6.6], { s: [0.85, 1.1], jit: 2 }), wR('wallStone', 8, [5.5]),
          wR('palA', 24, [-27], { yaw: 'road', off: 4, tint: '#d6ccbc' }), wR('palB', 24, [-26], { yaw: 'road', off: 14 }), wR('palD', 24, [-28], { yaw: 'road', off: 20 })],
        scatter: [wS('grass', 34, 4.5, 11), wS('poppy', 9, 4.6, 10, { side: -1 }), wS('olive', 10, 9, 90, { side: 1, s: [0.8, 1.3] }), wS('grassDry', 16, 5, 16, { side: 1 }), wS('cypress', 2.4, 24, 220, { side: 1 }), wS('podere', 0.3, 80, 220, { side: 1, gap: 26 }), wS('bush', 4, 9, 12.5, { side: -1 }), wS('umbrella', 0.6, 20, 120, { side: 1 })],
      },
      gasse: {
        g: { a: '#b7a07a', b: '#cdb78f', rock: '#b8a27c', near: '#c6ae86' }, road: 'cobble',
        L: { p: [[5, 0], [18, 0], [60, 1], [300, -10]], n: 2, nf: 0.008, n0: 60 }, R: { p: [[5, 0], [18, 0], [60, -1], [300, -14]], n: 2, nf: 0.008, n0: 60 },
        rows: [...wTown(-1, 9.35, [['palA'], ['palB'], ['palC', '#d4cabb'], ['palD'], ['palB', '#dcc0a6'], ['palA', '#d8c2a6'], ['palC'], ['palD', '#cfd0c0']]), ...wTown(1, 9.35, [['palC'], ['palD', '#d9d2b8'], ['palA'], ['palB'], ['palD'], ['palC', '#dbbfae'], ['palB', '#c8c6c0'], ['palA', '#d2cbb8']]),
          wR('bandiere', 31, [0], { yaw: 'road', off: 11 }), wR('bucato', 93, [0], { yaw: 'road', off: 27 })],
        scatter: [wS('vaso', 5, 4.35, 4.75, { s: [0.8, 1.1] }), wS('botte', 2.4, 4.45, 4.7), wS('fanA', 1.6, 3.8, 4.05, { yaw: 'road', yj: 0.5, gap: 1.3 }), wS('fanB', 1.6, 3.8, 4.05, { yaw: 'road', yj: 0.5, gap: 1.3 }), wS('fanC', 1.6, 3.8, 4.05, { yaw: 'road', yj: 0.5, gap: 1.3 })],
      },
      biagio: {
        g: { a: '#6f9a3f', b: '#97b04e', rock: '#a99a6c', near: '#cbb68c' },
        L: { p: [[7, 0], [60, 0.6], [110, 3], [240, 30], [420, 60]], n: 6, nf: 0.006, n0: 80 }, R: { p: [[7, 0], [40, -3], [150, -20], [420, 10]], n: 18, nf: 0.0055 },
        rows: [wR('cypress', 11, [7], { s: [0.92, 1.14] }), wR('cypress', 44, [-6.8], { s: [0.9, 1.1] })],
        scatter: [wS('grass', 46, 4.4, 22), wS('flowers', 14, 4.6, 20), wS('poppy', 8, 4.6, 14), wS('olive', 4, 72, 200, { side: -1 }), wS('olive', 5, 14, 120, { side: 1 }), wS('cypress', 3, 60, 240), wS('umbrella', 1, 66, 200), wS('podere', 0.25, 90, 220, { gap: 26 })],
      },
      allee: {
        g: { a: '#8a9f45', b: '#c2b45a', rock: '#a99a6c', near: '#dccdaa', fields: ['#c9ad4e', '#9aa845', '#dcc267', '#7f9440'] }, road: 'dirt',
        L: { p: [[7, 0], [60, 1], [200, 10], [420, 34]], n: 18, nf: 0.0055 }, R: { p: [[7, 0], [50, -2], [200, -12], [420, 14]], n: 20, nf: 0.0055 },
        rows: [wR('cypress', 9, [-6.6, 6.6], { s: [1.0, 1.2] })],
        scatter: [wS('grassDry', 26, 4.6, 13), wS('lavender', 20, 8.6, 22), wS('grass', 20, 4.4, 12), wS('wheat', 26, 9, 34), wS('hay', 1.4, 18, 80), wS('podere', 0.35, 60, 180, { gap: 26 }), wS('cypress', 1.6, 60, 240)],
      },
      crete: {
        g: { a: '#b9a648', b: '#e0c468', rock: '#c2ab7c', near: '#e6dcc4', fields: ['#dcbf5c', '#a9b04c', '#e6cd78', '#c6a549', '#8fa446'] }, road: 'dirt',
        L: { p: [[7, 0], [60, -3], [200, 4], [420, 50]], n: 34, nf: 0.0046 }, R: { p: [[7, 0], [70, -6], [220, -10], [420, 34]], n: 36, nf: 0.0043 },
        rows: [wR('cypress', 78, [-6.8], { s: [1.0, 1.2] })],
        scatter: [wS('wheat', 110, 4.7, 34), wS('grassDry', 30, 4.4, 14), wS('poppy', 14, 4.6, 16), wS('hay', 2.4, 14, 110), wS('cypress', 1.1, 26, 260, { s: [0.9, 1.3] }), wS('podere', 0.4, 60, 220, { gap: 28 }), wS('oak', 0.5, 24, 160)],
      },
      nobile: {
        g: { a: '#7d983c', b: '#bdb052', rock: '#a58c60', near: '#cbb27e' },
        L: { p: [[7, 0], [40, 3], [150, 20], [420, 46]], n: 18, nf: 0.0058 }, R: { p: [[7, 0], [40, -3], [150, -14], [420, 12]], n: 18, nf: 0.0056 },
        rows: [wR('vine', 8, [-9.4, -12.4, -15.4, -18.4, -21.4, -24.4, -27.4, -30.4, -33.4, 9.4, 12.4, 15.4, 18.4, 21.4, 24.4, 27.4, 30.4, 33.4]), wR('wallStone', 8, [-5.6])],
        scatter: [wS('poppy', 40, 4.6, 8.6), wS('grass', 34, 4.4, 8.6), wS('flowersPink', 12, 6, 8.6), wS('cypress', 2.6, 46, 240, { s: [0.85, 1.2] }), wS('olive', 3, 46, 200), wS('umbrella', 1.1, 46, 180, { s: [0.9, 1.4] }), wS('podere', 0.3, 80, 200, { gap: 26 })],
      },
      piazza: {
        g: { a: '#bfa981', b: '#d3bf97', rock: '#b8a27c', near: '#cbb58d' }, road: 'cobble',
        L: { p: [[5, 0], [40, 0.2], [80, 0], [300, -20]], n: 1, nf: 0.008, n0: 60 }, R: { p: [[5, 0], [40, 0.2], [80, 0], [300, -20]], n: 1, nf: 0.008, n0: 60 },
        rows: [...wTown(-1, 27.5, [['palC'], ['palA'], ['palB'], ['palD']]), ...wTown(1, 28.5, [['palA'], ['palC'], ['palD'], ['palB']]), wR('lampione', 15, [-6.4, 6.4], { yaw: 'road' }), wR('bandiere', 18, [0], { yaw: 'road', off: 6 })],
        scatter: [wS('cafe', 9, 9.5, 14, { side: 1, gap: 3.4 }), wS('cafe', 3, 9.5, 12, { side: -1, gap: 3.4 }), wS('fanA', 12, 4.3, 6, { yaw: 'road', yj: 0.4, gap: 1.0 }), wS('fanB', 12, 4.3, 6, { yaw: 'road', yj: 0.4, gap: 1.0 }), wS('fanC', 12, 4.3, 6, { yaw: 'road', yj: 0.4, gap: 1.0 }), wS('vaso', 5, 7.2, 9)],
      },
      belvedere: {
        g: { a: '#7f8f48', b: '#a89f5a', rock: '#a99468', near: '#c6ae86' }, road: 'cobble',
        L: { p: [[5, 0], [18, 0], [60, 1], [300, -6]], n: 2, nf: 0.008, n0: 60 }, R: { p: [[7.4, 0], [9.5, -3], [26, -22], [90, -52], [260, -78], [420, -72]], n: 16, nf: 0.0052, n0: 30 },
        rows: [...wTown(-1, 9.35, [['palC'], ['palD'], ['palA', '#d8c2a6'], ['palB'], ['palC', '#d4cabb'], ['palD', '#cfd0c0']]), wR('railStone', 4, [5.2]), wR('lampione', 17, [4.6], { yaw: 'road' })],
        scatter: [wS('vaso', 4, 4.35, 4.75, { side: -1 }), wS('fanB', 1.6, 4.2, 4.5, { yaw: 'road', yj: 0.6, gap: 1.3 }), wS('fanC', 1.4, 4.2, 4.5, { yaw: 'road', yj: 0.6, gap: 1.3 }), wS('cypress', 9, 12, 120, { side: 1, s: [0.9, 1.3], slope: 3 }), wS('olive', 9, 24, 160, { side: 1, slope: 3 }), wS('luci', 1.5, 90, 420, { side: 1, gap: 40, slope: 3 }), wS('podere', 0.8, 50, 200, { side: 1, gap: 24, slope: 3 }), wS('umbrella', 1.2, 30, 150, { side: 1, slope: 3 })],
      },
    },
    marks: [wL(2.6, 'cantina', -52, { yaw: 'road' }), wL(8.72, 'portaPrato', 0, { yaw: 'road' }), wL(9.2, 'marzocco', -4.6, { yaw: 'road' }), wL(10.62, 'pulcinella', -8.0, { yaw: 'road' }), wL(11.12, 'gateTown', 0, { yaw: 'road' }), wL(12.35, 'sanBiagio', -44, { yaw: 'road', s: 1.25 }), ...[[14.95, -58], [15.55, 72], [16.05, -70], [16.6, 76], [17.15, -64], [17.6, 78], [18.15, -62], [18.7, 70]].map(([at, d], i) => wL(at, 'podere', d, { hill: 1, s: 1.1 + (i % 3) * 0.12 })), wL(20.6, 'cantina', 54, { yaw: 'road' }), wL(24.78, 'gateTown', 0, { yaw: 'road' }),
      wL(26.33, 'comunale', -24.5, { yaw: 'road' }), wL(26.42, 'duomo', 32, { yaw: 'road' }), wL(26.5, 'pozzo', -9.6, { yaw: 'road' }), wL(26.52, 'marzocco', 7.4, { yaw: 'road', s: 0.7 }), wL(28.02, 'campanile', -13.5, { yaw: 'road', s: 1.1 })],
    actors: [{ kind: 'pass', geo: 'vespa', at: 2.1 }, { kind: 'pass', geo: 'ape', at: 6.6 }, { kind: 'botti', at: 9.35 }, { kind: 'bells', at: 10.35 }, { kind: 'bells', at: 26.1 }, { kind: 'pass', geo: 'vespa', at: 13.6 }, { kind: 'pass', geo: 'ape', at: 20.2 }, { kind: 'pass', geo: 'vespa', at: 27.5 },
      { kind: 'birds', geo: 'swallows', at: 1 }, { kind: 'birds', geo: 'swallows', at: 7.6 }, { kind: 'birds', geo: 'swallows', at: 12 }, { kind: 'birds', geo: 'swallows', at: 17.4 }, { kind: 'birds', geo: 'swallows', at: 23 }, { kind: 'birds', geo: 'swallows', at: 28.6 }],
  },

  // =========================================================== Japan
  'welt-japan': {
    curve: [[40, 700], [18, 290], [4, 120]], ex: 1.35, backdrop: [{ r: 3000, h: 330, rough: 0.7, c: '#6f86a8', c2: '#93a6bf', haze: 0.6, seed: 5 }],
    hero: { kind: 'fuji', az: 9, dist: [3300, 2300], h: 1250, w: 3000, c: '#4f6490', c2: '#7488ad', snow: 0.4 },
    weather: [{ from: 3.5, to: 11.2, kind: 'petals' }, { from: 14.6, to: 17.2, kind: 'leaf' }, { from: 17.2, to: 21, kind: 'petals', k: 0.5 }, { from: 26, to: 30, kind: 'petals', k: 0.7 }],
    sky: [
      { at: 0, zen: '#6d86c8', hor: '#ffc3b3', sun: '#ffb08a', sunI: 2.1, el: 8, az: 38, glow: 1.0, amb: '#cbc7ee', gnd: '#b08f94', ambI: 1.6, fog: 780, cloud: 0.3, cl: '#ffe1dc', cd: '#c39bb8', night: 0.7 },
      { at: 6, zen: '#5f9bd8', hor: '#ffe0d2', sun: '#ffd9ae', sunI: 2.8, el: 22, az: 34, glow: 0.7, amb: '#d5def5', gnd: '#b5a48f', ambI: 1.6, fog: 900, cloud: 0.35, cl: '#ffffff', cd: '#cbbccf', night: 0.2 },
      { at: 16, zen: '#3f8dd8', hor: '#d9efff', sun: '#fff1d2', sunI: 3.1, el: 44, az: 60, glow: 0.4, amb: '#cfe4f8', gnd: '#93a070', ambI: 1.5, fog: 1000, cloud: 0.4, cl: '#ffffff', cd: '#bfcbdc' },
      { at: 30, zen: '#3b86d6', hor: '#e3f1fb', sun: '#fff0cf', sunI: 3.1, el: 50, az: 50, glow: 0.4, amb: '#cfe4f8', gnd: '#93a070', ambI: 1.5, fog: 1000, cloud: 0.35, cl: '#ffffff', cd: '#bfcbdc' },
    ],
    biomes: {
      see: {
        g: { a: '#6f9a48', b: '#a5b762', rock: '#7b7d78', near: '#bfb596', sand: '#c9bd98' }, water: -2.4,
        L: { p: [[7, 0], [30, 3], [120, 26], [400, 120]], n: 16, nf: 0.007 }, R: { p: [[8, 0], [20, -1], [420, 10], [760, 120]], n: 4, nf: 0.008, lake: [13, 30, 520, 700] },
        rows: [wR('railWood', 4, [6.2])],
        scatter: [wS('sakura', 3.4, 9, 60, { s: [0.85, 1.25], side: -1 }), wS('sakura', 0.9, 8, 12, { side: 1 }), wS('spruce', 6, 24, 220, { side: -1 }), wS('minka', 0.8, 20, 70, { side: -1, yaw: 'road' }), wS('grass', 40, 4.6, 12), wS('reed', 18, 12, 22, { side: 1 }), wS('flowersPink', 14, 4.6, 14), wS('bush', 3, 9, 60, { side: -1 }), wS('stoneLantern', 1, 6.2, 8, { side: -1 })],
      },
      sakura: {
        g: { a: '#76a04a', b: '#b2bf6a', rock: '#7b7d78', near: '#e8c9cf' },
        L: { p: [[7, 0], [40, 2], [150, 20], [400, 90]], n: 14, nf: 0.007 }, R: { p: [[7, 0], [40, -1], [150, 6], [400, 70]], n: 14, nf: 0.007 },
        rows: [wR('sakura', 8.5, [-6.6, 6.6], { s: [1.0, 1.35] }), wR('lanternPost', 24, [-5.0], { yaw: 'road' }), wR('sakura', 14, [-15, 16], { s: [0.9, 1.3], jit: 3 })],
        scatter: [wS('flowersPink', 60, 4.4, 18), wS('grass', 44, 4.4, 14), wS('sakura', 5, 22, 120, { s: [0.8, 1.3] }), wS('minka', 0.8, 26, 90, { yaw: 'road' }), wS('spruce', 3, 60, 240), wS('stoneLantern', 1.6, 5, 7)],
      },
      torii: {
        g: { a: '#4f7a38', b: '#7f9a4a', rock: '#6f716b', near: '#9a8f78' },
        L: { p: [[7, 0], [24, 5], [100, 36], [400, 150]], n: 16, nf: 0.008 }, R: { p: [[7, 0], [30, -3], [120, -14], [400, 60]], n: 16, nf: 0.008 },
        rows: [wR('torii', 6.4, [0], { yaw: 'road' }), wR('stoneLantern', 19.2, [-6.4, 6.4])],
        scatter: [wS('spruce', 22, 9, 180, { s: [0.9, 1.5] }), wS('mapleJ', 5, 8, 60), wS('bush', 14, 7, 50), wS('grassDark', 40, 5, 14), wS('rockMoss', 5, 7, 40)],
      },
      bambus: {
        g: { a: '#5f8438', b: '#93a450', rock: '#6f716b', near: '#a8976a' },
        L: { p: [[7, 0], [30, 3], [120, 20], [400, 110]], n: 12, nf: 0.008 }, R: { p: [[7, 0], [30, 2], [120, 10], [400, 80]], n: 12, nf: 0.008 },
        rows: [wR('bamboo', 3.2, [-6.6, 6.6], { s: [0.95, 1.25], jit: 0.6 }), wR('bamboo', 4, [-9.8, 9.8], { jit: 1 })],
        scatter: [wS('bamboo', 34, 11, 60, { s: [0.9, 1.35] }), wS('grassDark', 30, 4.8, 12), wS('stoneLantern', 1.6, 5, 6), wS('spruce', 6, 60, 200)],
      },
      pagode: {
        g: { a: '#5c8a40', b: '#98ab58', rock: '#7d7f78', near: '#b9ab86' },
        L: { p: [[7, 0], [24, 6], [90, 40], [400, 200]], n: 18, nf: 0.008 }, R: { p: [[7, 0], [30, -5], [140, -40], [420, -20]], n: 16, nf: 0.007 },
        rows: [wR('railWood', 4, [5.8])],
        scatter: [wS('sakura', 6, 8, 90, { s: [0.85, 1.3] }), wS('mapleJ', 5, 8, 90), wS('spruce', 12, 16, 200, { s: [0.9, 1.4] }), wS('grass', 40, 4.6, 14), wS('rock', 4, 6, 50), wS('bush', 8, 7, 60), wS('stoneLantern', 1.6, 5, 7, { side: -1 })],
      },
      tee: {
        g: { a: '#6f9a3c', b: '#8fb04a', rock: '#8a7a58', near: '#b39a68' },
        L: { p: [[8, 0], [40, 4], [160, 30], [420, 120]], n: 10, nf: 0.006 }, R: { p: [[8, 0], [22, 0], [40, 0.4], [160, 8], [420, 60]], n: 8, nf: 0.006, n0: 60 },
        rows: [wR('tea', 8, [-8, -10.2, -12.4, -14.6, -16.8, -19, -21.2, -23.4, -25.6, -27.8, -30, -32.2, -34.4, 8, 10.2, 12.4, 14.6, 36, 38.2, 40.4, 42.6, 44.8, 47]), wR('railBed', 8, [23, 28], { yaw: 'road' })],
        scatter: [wS('minka', 0.6, 60, 140, { yaw: 'road' }), wS('sakura', 1.4, 52, 160), wS('spruce', 4, 80, 260), wS('koinobori', 0.7, 6.4, 7.5, { yaw: 'road' }), wS('grass', 24, 4.6, 7.4)],
      },
      garten: {
        g: { a: '#6a9a44', b: '#a9b860', rock: '#7b7d78', near: '#d8cdb0', sand: '#cfc4a2' }, water: -1.4,
        L: { p: [[8, 0], [40, 2], [140, 24], [400, 110]], n: 12, nf: 0.007 }, R: { p: [[8, 0], [90, 2], [400, 80]], n: 6, nf: 0.007, lake: [11, 20, 62, 78] },
        rows: [wR('lanternPost', 26, [-5.2, 5.2], { yaw: 'road' })],
        scatter: [wS('mapleJ', 6, 8, 80), wS('sakura', 6, 8, 90, { s: [0.9, 1.3] }), wS('stoneLantern', 3.4, 5.4, 10), wS('grass', 30, 4.6, 12), wS('flowersPink', 26, 4.6, 12), wS('minka', 1.0, 18, 80, { side: -1, yaw: 'road' }), wS('spruce', 5, 40, 200), wS('rockMoss', 5, 9, 26), wS('bush', 6, 7, 40)],
      },
    },
    marks: [wL(9.2, 'pagoda', -44, { s: 1.1 }), wL(1.8, 'torii', 30, { s: 2.1, water: true, yaw: 'road' }), wL(19.2, 'pagoda', -30, { s: 1.25 }), wL(21, 'pagoda', 60, { s: 1.2 }), wL(27.3, 'bridgeRed', 24, { s: 1.7, water: true }), wL(28.2, 'pagoda', 82, { s: 1.4 }), wL(29.2, 'torii', 0, { yaw: 'road', s: 1.25 }), wL(28.6, 'boat', 34, { water: true, s: 0.7 })],
    actors: [{ kind: 'train', at: 23.72, d: 23, cars: ['shinkansenHead', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar'], gap: 21.6, rel: 26, from: -230, y: 0.5 }, { kind: 'train', at: 25.1, d: 28, cars: ['shinkansenHead', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar', 'shinkansenCar'], gap: 21.6, rel: 21, from: -210, y: 0.5 }, { kind: 'birds', geo: 'cranes', at: 1 }, { kind: 'birds', geo: 'cranes', at: 18 }, { kind: 'birds', geo: 'cranes', at: 27 }],
  },

  // =========================================================== Island
  'welt-island': {
    curve: [[44, 780], [16, 320], [4, 130]], ex: 1.3, backdrop: [{ r: 3300, h: 480, rough: 0.8, c: '#3d4763', c2: '#5b6684', snow: 0.42, haze: 0.42, seed: 4 }],
    hero: { kind: 'volcano', az: -17, dist: [3000, 1300], span: [5, 20.8], hide: 21.2, h: 620, w: 2000, c: '#241d24', c2: '#4a3a3c', snow: 0 },
    weather: [{ from: 12.5, to: 21, kind: 'embers' }, { from: 21, to: 30, kind: 'snow', k: 0.35 }],
    sky: [
      { at: 0, zen: '#4a68a4', hor: '#ffb596', sun: '#ffae7c', sunI: 2.7, el: 11, az: -58, glow: 1.0, amb: '#bcc6ea', gnd: '#7c7884', ambI: 2.0, fog: 760, cloud: 0.55, cl: '#f3b7a4', cd: '#5a5a86' },
      { at: 8, zen: '#41598f', hor: '#eb9c90', sun: '#ffa078', sunI: 2.4, el: 8, az: -50, glow: 0.9, amb: '#b0bae2', gnd: '#77727c', ambI: 1.9, fog: 740, cloud: 0.55, cl: '#d99c9c', cd: '#4b4d78' },
      { at: 15, zen: '#231f3f', hor: '#a5464a', sun: '#ff7a4a', sunI: 2.0, el: 13, az: -20, glow: 1.1, amb: '#a598c8', gnd: '#8a5048', ambI: 1.75, fog: 700, cloud: 0.7, cl: '#a5505a', cd: '#2a2238', night: 0.8, star: 0.2 },
      { at: 21, zen: '#141a38', hor: '#4a5f94', sun: '#8fb4ff', sunI: 1.0, el: 30, az: 30, glow: 0.3, amb: '#7f94d0', gnd: '#4a5a80', ambI: 1.45, fog: 700, cloud: 0.25, cl: '#5a70a8', cd: '#1c2444', night: 0.9, star: 0.8, aur: 0.5 },
      { at: 25, zen: '#0b1230', hor: '#2f5a80', sun: '#9fc6ff', sunI: 1.0, el: 32, az: 24, glow: 0.25, amb: '#7da0d4', gnd: '#3f5a78', ambI: 1.45, fog: 860, cloud: 0.12, cl: '#4a6a9c', cd: '#141c3a', night: 1, star: 1, aur: 1, moon: 1 },
      { at: 30, zen: '#0a1030', hor: '#2c5478', sun: '#9fc6ff', sunI: 1.0, el: 32, az: 20, glow: 0.25, amb: '#7da0d4', gnd: '#3f5a78', ambI: 1.45, fog: 860, cloud: 0.1, cl: '#4a6a9c', cd: '#141c3a', night: 1, star: 1, aur: 1.15, moon: 1 },
    ],
    biomes: {
      strand: {
        g: { a: '#45454c', b: '#6a6870', rock: '#46454e', near: '#5a5860', sand: '#34343a' }, water: -4, waterC: ['#27455c', '#4a7a8a'],
        L: { p: [[8, -0.4], [30, -2], [80, -4]], n: 1, nf: 0.02, lake: [34, 64, 1e6, 2e6] }, R: { p: [[8, 0], [30, 6], [70, 38], [200, 110], [420, 150]], n: 16, nf: 0.009, r: 26, rf: 0.012, r0: 24, r1: 120 },
        scatter: [wS('basalt', 7, 13, 40, { side: 1, s: [0.9, 2.2] }), wS('basalt', 1.2, 60, 100, { side: -1, s: [1.5, 3], water: true }), wS('rockMoss', 8, 6, 40), wS('grassDark', 26, 4.6, 14, { side: 1 }), wS('horse', 0.8, 9, 26, { side: -1 }), wS('horseB', 0.8, 9, 26, { side: -1 }), wS('puffin', 5, 5, 9, { side: -1, s: [1.6, 2] }), wS('rock', 6, 8, 40, { side: -1, tint: '#55555c' })],
        rows: [wR('guardPost', 24, [-4.6, 4.6])],
      },
      geysir: {
        g: { a: '#6a6a3a', b: '#a08a4e', rock: '#5a5048', near: '#7f7360', patch: '#c98f55' },
        L: { p: [[7, 0], [40, 1], [140, 10], [420, 70]], n: 12, nf: 0.008 }, R: { p: [[7, 0], [40, -1], [140, 6], [420, 60]], n: 12, nf: 0.008 },
        rows: [wR('guardPost', 24, [-4.6, 4.6])],
        scatter: [wS('grassDark', 40, 4.6, 20), wS('grassDry', 24, 5, 24), wS('rockMoss', 9, 6, 60), wS('horse', 0.9, 12, 40), wS('horseB', 0.7, 12, 40), wS('turfHouse', 0.5, 26, 70), wS('lupine', 22, 5, 16), wS('rock', 4, 8, 60)],
      },
      lava: {
        g: { a: '#2a272d', b: '#453f45', rock: '#242126', near: '#4c474c', lava: 1 }, road: 'asphalt',
        L: { p: [[7, 0], [30, 1], [120, -2], [420, 30]], n: 10, nf: 0.014 }, R: { p: [[7, 0], [30, 2], [100, 14], [420, 90]], n: 14, nf: 0.012, r: 20, rf: 0.012, r0: 30, r1: 160 },
        rows: [wR('guardPost', 24, [-4.6, 4.6])],
        scatter: [wS('lavaRock', 16, 6, 70, { s: [0.6, 1.8] }), wS('basalt', 2.5, 16, 70, { s: [0.7, 1.4] }), wS('rockMoss', 3, 6, 50)],
      },
      eis: {
        g: { a: '#cfe6f3', b: '#f5fbff', rock: '#6fb4d8', near: '#dfeaf2', snowAll: 1 }, road: 'snow',
        L: { p: [[7, 0], [14, 6], [40, 24], [200, 50], [420, 90]], n: 14, nf: 0.012, r: 22, rf: 0.016, r0: 14, r1: 90 }, R: { p: [[7, 0], [14, 7], [40, 28], [200, 60], [420, 110]], n: 14, nf: 0.012, r: 22, rf: 0.016, r0: 14, r1: 90 },
        scatter: [wS('ice', 16, 5.6, 30, { s: [0.6, 2.0] }), wS('snowPole', 4, 4.4, 4.6)],
      },
      nordlicht: {
        g: { a: '#3c4148', b: '#dfe9f2', rock: '#3a3f47', near: '#8f9aa6', sand: '#2b2e34', snow: [4, 26] }, water: -2.4, waterC: ['#173246', '#3f7f8f'],
        L: { p: [[8, 0], [20, -1], [500, 0], [760, 90]], n: 2, nf: 0.02, lake: [12, 26, 640, 800] }, R: { p: [[8, 0], [40, 4], [160, 40], [420, 130]], n: 18, nf: 0.008, r: 40, rf: 0.008, r0: 60, r1: 260 },
        rows: [wR('snowPole', 20, [-4.6, 4.6])],
        scatter: [wS('iceberg', 2.6, 40, 260, { side: -1, s: [0.6, 1.8], water: true }), wS('ice', 5, 12, 40, { side: -1, s: [0.5, 1.3] }), wS('rockSnow', 8, 6, 60), wS('turfHouse', 0.7, 18, 50, { side: 1 }), wS('horse', 0.5, 9, 24, { side: 1 })],
      },
    },
    marks: [wL(2.4, 'lighthouse', -58, { s: 1.0 }), wL(12.1, 'turfHouse', 16), wL(12.4, 'turfHouse', 24), wL(27.6, 'turfHouse', 15), wL(28.1, 'turfHouse', 22), wL(28.6, 'turfHouse', 14)],
    actors: [
      ...[[6.02, 13], [6.15, -15], [6.5, 20], [7.1, -24], [8.6, 22], [10.02, -13], [10.12, 16], [10.6, -26], [11.4, 18], [12.6, -20]].map(([at, d]) => ({ kind: 'geyser', at, d })),
      { kind: 'waterfall', at: 1.6, d: 24, w: 10 }, { kind: 'waterfall', at: 4.0, d: 26, w: 14 },
      { kind: 'birds', geo: 'gulls', at: 0.8 }, { kind: 'birds', geo: 'gulls', at: 3.4 },
    ],
    tunnels: [{ from: 21.35, to: 24.35, kind: 'ice' }],
  },

  // =========================================================== Norwegen
  'welt-norwegen': {
    curve: [[50, 800], [18, 330], [4, 140]], ex: 0.8, sea: true, backdrop: [{ r: 3200, h: 760, rough: 1.0, c: '#5a6f94', c2: '#7f93b4', snow: 0.55, haze: 0.42, seed: 11 }],
    weather: [{ from: 34, to: 40, kind: 'pollen' }],
    sky: [
      { at: 0, zen: '#4f7fc0', hor: '#ffd0a0', sun: '#ffbf7e', sunI: 2.5, el: 11, az: -42, glow: 1.1, amb: '#bcccf0', gnd: '#8a8a78', ambI: 1.5, fog: 1000, cloud: 0.35, cl: '#ffe6cf', cd: '#c398a8', night: 0.35 },
      { at: 15, zen: '#4a72b8', hor: '#ffbd8a', sun: '#ffad6a', sunI: 2.4, el: 7, az: -36, glow: 1.25, amb: '#b2bfec', gnd: '#857f7c', ambI: 1.5, fog: 1000, cloud: 0.4, cl: '#ffd2b0', cd: '#b07f9c', night: 0.45 },
      { at: 28, zen: '#5a68ae', hor: '#ff9f86', sun: '#ff9160', sunI: 2.2, el: 4.5, az: -30, glow: 1.4, amb: '#b0b2e8', gnd: '#80727e', ambI: 1.5, fog: 1000, cloud: 0.42, cl: '#ffb8a4', cd: '#8f6a9c', night: 0.6 },
      { at: 45, zen: '#5585cc', hor: '#ffdca8', sun: '#ffcf8f', sunI: 2.6, el: 10, az: -34, glow: 1.1, amb: '#c2d2f2', gnd: '#93907c', ambI: 1.5, fog: 1050, cloud: 0.3, cl: '#fff0dc', cd: '#c9a4ae', night: 0.35 },
    ],
    biomes: {
      hafen: {
        g: { a: '#6f8a4a', b: '#97a260', rock: '#7a7a7c', near: '#a39a86', sand: '#a59c88' }, water: 0,
        L: { p: [[7, 0], [14, -1]], n: 1, nf: 0.02, lake: [9, 18, 900, 1000] }, R: { p: [[8, 0], [30, 4], [80, 40], [240, 260], [420, 380]], n: 14, nf: 0.008, r: 120, rf: 0.006, r0: 40, r1: 240 },
        scatter: [wS('rorbu', 5.0, 17, 60, { side: -1, yaw: 'road', yj: 0.3, water: true, gap: 10, y: 1.3 }), wS('rorbuY', 1.0, 17, 60, { side: -1, yaw: 'road', water: true, gap: 10, y: 1.3 }), wS('rorbuW', 1.0, 12, 34, { side: 1, yaw: 'road', gap: 10 }), wS('rorbu', 2.0, 12, 34, { side: 1, yaw: 'road', gap: 10 }), wS('boat', 1.6, 22, 120, { side: -1, water: true }), wS('grass', 30, 4.6, 14), wS('rock', 6, 6, 40), wS('fishRack', 0.9, 9, 16, { side: 1, yaw: 'road' }), wS('crate', 1.4, 5, 6.4)],
        rows: [wR('guardRail', 4, [-4.7])],
      },
      fjord: {
        g: { a: '#5f8046', b: '#8b9a58', rock: '#6f7278', near: '#8f8c80', sand: '#8a8578', snow: [260, 60] }, water: 0,
        L: { p: [[6, 0], [12, -3]], n: 2, nf: 0.02, lake: [8, 26, 420, 520], far: 1 }, R: { p: [[7, 0], [16, 7], [50, 70], [160, 300], [420, 520]], n: 20, nf: 0.01, r: 130, rf: 0.007, r0: 20, r1: 170 },
        rows: [wR('guardRail', 4, [-4.7])],
        scatter: [wS('birch', 9, 8, 60, { side: 1, slope: 2 }), wS('spruce', 6, 10, 70, { side: 1, slope: 2 }), wS('rock', 12, 5.4, 30, { s: [0.7, 2] }), wS('grass', 34, 4.6, 14), wS('lupine', 24, 4.8, 12), wS('fishRack', 0.6, 9, 13, { side: 1, yaw: 'road' }), wS('boat', 0.6, 60, 260, { side: -1, water: true })],
      },
      bruecke: {
        g: { a: '#5f8046', b: '#8b9a58', rock: '#77797c', near: '#8f8c80', sand: '#8f8a7c' }, water: 0,
        L: { p: [[6, 0], [12, -3]], n: 2, nf: 0.02, lake: [8, 26, 1e6, 2e6], isl: 34 }, R: { p: [[6, 0], [12, -3]], n: 2, nf: 0.02, lake: [8, 26, 1e6, 2e6], isl: 40 },
        scatter: [wS('birch', 3, 60, 260, { slope: 1 }), wS('rock', 4, 40, 200), wS('boat', 0.7, 50, 240, { water: true }), wS('rorbu', 0.7, 60, 220, { slope: 0.6 })],
        rows: [wR('guardRail', 4, [-4.5, 4.5])],
      },
      schaeren: {
        g: { a: '#6d8c4c', b: '#a0a868', rock: '#86868a', near: '#9c978a', sand: '#b3aa94' }, water: 0,
        L: { p: [[7, 0], [14, -1]], n: 3, nf: 0.02, lake: [10, 30, 1e6, 2e6], isl: 26 }, R: { p: [[7, 0], [30, 2], [60, -1]], n: 7, nf: 0.02, lake: [40, 70, 700, 900], isl: 40 },
        scatter: [wS('grass', 44, 4.6, 18), wS('lupine', 14, 5, 14), wS('rock', 12, 5.6, 50, { s: [0.8, 2.4] }), wS('sheep', 1.8, 6.5, 30, { side: 1 }), wS('rorbu', 1.6, 12, 60, { side: 1, yaw: 'road', gap: 10 }), wS('rorbuY', 0.5, 12, 60, { side: 1, yaw: 'road', gap: 10 }), wS('boat', 1.4, 34, 200, { water: true }), wS('birch', 3, 9, 60, { side: 1 })],
        rows: [wR('guardPost', 24, [-4.6, 4.6])],
      },
      birken: {
        g: { a: '#74994a', b: '#aab85e', rock: '#7a7c80', near: '#a39a80', sand: '#a59c88', snow: [300, 60] }, water: 0,
        L: { p: [[7, 0], [30, -1], [80, -3]], n: 5, nf: 0.012, lake: [70, 130, 520, 620], far: 1 }, R: { p: [[8, 0], [50, 6], [120, 40], [260, 240], [420, 400]], n: 14, nf: 0.008, r: 120, rf: 0.006, r0: 90, r1: 280 },
        rows: [wR('railWood', 4, [5.6])],
        scatter: [wS('birch', 26, 7, 90, { s: [0.9, 1.4] }), wS('grass', 60, 4.6, 24), wS('flowers', 34, 4.6, 24), wS('lupine', 18, 5, 20), wS('sheep', 4.2, 7, 40), wS('rorbu', 0.6, 20, 60, { yaw: 'road' }), wS('rorbuW', 0.4, 20, 60, { yaw: 'road' }), wS('rock', 4, 7, 50)],
      },
      sandstrand: {
        g: { a: '#8fa35c', b: '#c9c08a', rock: '#7f8084', near: '#d9ceb0', sand: '#f3ead2' }, water: 0, waterC: ['#1f7f98', '#7fe0d8'],
        L: { p: [[7, 0], [20, -1], [40, -2]], n: 1, nf: 0.02, lake: [26, 60, 1e6, 2e6], isl: 20 }, R: { p: [[8, 0], [40, 5], [110, 40], [260, 260], [420, 420]], n: 12, nf: 0.008, r: 140, rf: 0.006, r0: 70, r1: 260 },
        rows: [wR('railWood', 4, [-5.4])],
        scatter: [wS('grass', 40, 4.8, 16), wS('grassDry', 26, 5, 20), wS('rock', 6, 6, 60, { s: [0.7, 2] }), wS('rorbu', 1.4, 13, 50, { side: 1, yaw: 'road', gap: 10 }), wS('rorbuY', 0.6, 13, 50, { side: 1, yaw: 'road', gap: 10 }), wS('tent', 0.6, 14, 24, { side: -1, s: [0.45, 0.5] }), wS('boat', 0.7, 60, 240, { side: -1, water: true }), wS('sheep', 1, 8, 30, { side: 1 }), wS('puffin', 3, 5, 9, { s: [1.6, 2] })],
      },
    },
    marks: [wL(1.2, 'jetty', -16, { y: 1.0, abs: 1.0, yaw: 'road' }), wL(5.6, 'lighthouse', -62, { s: 1 }), wL(20, 'lighthouse', -70, { s: 1.1 }), wL(27, 'lighthouse', -48, { s: 1.2 }), wL(41, 'lighthouse', -90, { s: 1.1 })],
    actors: [{ kind: 'whale', at: 22.6, d: -46 }, { kind: 'whale', at: 23.1, d: -40 }, { kind: 'whale', at: 24.2, d: -60 }, { kind: 'whale', at: 29, d: -70 },
      { kind: 'waterfall', at: 8.6, d: 13, w: 9 }, { kind: 'waterfall', at: 10.4, d: 14, w: 13 }, { kind: 'waterfall', at: 12.8, d: 13, w: 8 }, { kind: 'waterfall', at: 36.4, d: 150, w: 16 },
      ...[0.6, 4, 9, 16, 21, 26, 32, 40, 43].map((at) => ({ kind: 'birds', geo: 'gulls', at }))],
    bridges: [{ from: 15.15, to: 18.2, kind: 'arch' }, { from: 31.1, to: 34.1, kind: 'arch' }],
  },

  // =========================================================== Marokko
  'welt-marokko': {
    bands: ['#9c4527', '#b85a35', '#cf7847', '#a94d2c', '#dc935e', '#b35331', '#c86d40', '#8f3f25'], bandH: 6,
    curve: [[54, 820], [20, 340], [4, 140]], ex: 1.35, backdrop: [{ r: 3300, h: 560, rough: 0.8, c: '#9a6a68', c2: '#c98f7a', snow: 0.72, haze: 0.5, seed: 6 }],
    weather: [{ from: 0, to: 16, kind: 'dust', k: 0.5 }, { from: 16.4, to: 29, kind: 'dust' }, { from: 29.5, to: 45, kind: 'firefly' }],
    sky: [
      { at: 0, zen: '#3f8fd0', hor: '#fbe3b8', sun: '#ffe2ae', sunI: 3.3, el: 38, az: -52, glow: 0.6, amb: '#c4dcf4', gnd: '#d29a62', ambI: 1.4, fog: 950, cloud: 0.12, cl: '#fff6e4', cd: '#e0c0a4' },
      { at: 16, zen: '#4a80c4', hor: '#ffd08c', sun: '#ffc478', sunI: 3.1, el: 21, az: -46, glow: 0.9, amb: '#bcc8ee', gnd: '#d28d58', ambI: 1.35, fog: 900, cloud: 0.18, cl: '#ffe7bd', cd: '#d9a088' },
      { at: 25, zen: '#4a4f9c', hor: '#ff8f52', sun: '#ff8440', sunI: 2.7, el: 7, az: -34, glow: 1.4, amb: '#a6a2de', gnd: '#b0664a', ambI: 1.3, fog: 860, cloud: 0.3, cl: '#ffab74', cd: '#8c4f86', night: 0.5 },
      { at: 29, zen: '#2a2e6e', hor: '#d9587a', sun: '#ff6a5a', sunI: 1.5, el: 3, az: -28, glow: 1.1, amb: '#8488cc', gnd: '#7a4a6a', ambI: 1.3, fog: 820, cloud: 0.25, cl: '#c95f86', cd: '#44366e', night: 1, star: 0.6 },
      { at: 33, zen: '#0d1238', hor: '#3a3f7c', sun: '#a8bcff', sunI: 1.15, el: 36, az: 32, glow: 0.2, amb: '#7a88cc', gnd: '#5a4a6e', ambI: 1.35, fog: 860, cloud: 0.05, cl: '#4a4f88', cd: '#1a1c44', night: 1, star: 1.2, moon: 1, milky: 1 },
      { at: 45, zen: '#0c1034', hor: '#433f78', sun: '#a8bcff', sunI: 1.1, el: 40, az: 26, glow: 0.2, amb: '#8088c8', gnd: '#6a4f66', ambI: 1.35, fog: 820, cloud: 0.05, cl: '#4a4f88', cd: '#1a1c44', night: 1, star: 1.1, moon: 1, milky: 1 },
    ],
    biomes: {
      oase: {
        g: { a: '#8f9a48', b: '#d8a868', rock: '#b06a42', near: '#d9a772', sand: '#c9a06a' }, water: -1.8, waterC: ['#2b7a78', '#6fb8a4'],
        L: { p: [[8, 0], [60, 1], [120, 10], [300, 90], [420, 110]], n: 8, nf: 0.01, r: 40, rf: 0.008, r0: 120, r1: 300, lake: [12, 20, 32, 42] }, R: { p: [[8, 0], [60, 2], [130, 24], [300, 110]], n: 8, nf: 0.01, r: 40, rf: 0.008, r0: 110, r1: 300 },
        scatter: [wS('palm', 24, 7, 90, { s: [0.8, 1.4] }), wS('bush', 10, 6, 50), wS('grass', 34, 4.6, 16), wS('reed', 20, 11, 20, { side: -1 }), wS('agave', 6, 5.5, 24), wS('houseClay', 1.8, 14, 60, { yaw: 'road', gap: 8 }), wS('camelS', 0.6, 9, 30), wS('flowersPink', 12, 4.8, 14)],
      },
      kasbah: {
        g: { a: '#c27a4a', b: '#dd9f6a', rock: '#a9512f', near: '#d99d6a', bands: 1 }, road: 'dirt',
        L: { p: [[8, 0], [40, 3], [90, 20], [150, 90], [420, 150]], n: 8, nf: 0.012, r: 60, rf: 0.012, r0: 60, r1: 160, step: 0 }, R: { p: [[8, 0], [30, 4], [70, 30], [120, 110], [420, 170]], n: 8, nf: 0.012, r: 60, rf: 0.012, r0: 50, r1: 140, step: 0 },
        scatter: [wS('kasbah', 0.75, 24, 70, { yaw: 'road', yj: 0.3, s: [0.9, 1.4], gap: 14 }), wS('houseClay', 2.0, 13, 50, { yaw: 'road', yj: 0.3, gap: 8 }), wS('palm', 5, 7, 60, { s: [0.8, 1.3] }), wS('agave', 9, 5.5, 40), wS('rockRed', 12, 6, 60, { s: [0.7, 2.2] }), wS('bushDry', 10, 5.5, 50), wS('grassDry', 26, 4.8, 18)],
      },
      duenen: {
        g: { a: '#e2a35c', b: '#f3c27c', rock: '#d08a4a', near: '#e8b272' }, road: 'dirt',
        L: { p: [[8, 0], [40, 1], [160, 12], [420, 40]], n: 4, nf: 0.012, dune: 34 }, R: { p: [[8, 0], [40, 1], [160, 16], [420, 60]], n: 4, nf: 0.012, dune: 44 },
        scatter: [wS('grassDry', 9, 5, 26), wS('bushDry', 2.2, 6, 50), wS('camelS', 0.4, 12, 40), wS('palm', 0.5, 10, 40)],
      },
      nacht: {
        g: { a: '#d79c62', b: '#e6b880', rock: '#b57a4c', near: '#dba873' }, road: 'dirt',
        L: { p: [[8, 0], [40, 1], [160, 12], [420, 40]], n: 4, nf: 0.012, dune: 34 }, R: { p: [[8, 0], [40, 1], [160, 16], [420, 60]], n: 4, nf: 0.012, dune: 44 },
        rows: [wR('lampM', 14, [-4.6, 4.6])],
        scatter: [wS('tent', 1.2, 13, 34, { yaw: 'road', yj: 0.6, gap: 9 }), wS('camelS', 1.0, 10, 34), wS('palm', 1.2, 10, 44), wS('grassDry', 9, 5, 26), wS('lampM', 3, 8, 24, { s: [1, 1.8] })],
      },
      medina: {
        g: { a: '#c98d5c', b: '#dba674', rock: '#a9633c', near: '#cf9a6a' }, road: 'cobble',
        L: { p: [[8, 0], [40, 2], [140, 10], [420, 40]], n: 5, nf: 0.012 }, R: { p: [[8, 0], [40, 1], [140, 8], [420, 40]], n: 5, nf: 0.012 },
        rows: [wR('houseClay', 8.4, [-10, 10.2], { yaw: 'road', s: [1, 1.35] }), wR('lanternString', 15, [0], { yaw: 'road' }), wR('lampM', 7.5, [-4.8, 4.8])],
        scatter: [wS('houseClay', 9, 10.5, 60, { yaw: 'road', yj: 0.1, s: [0.9, 1.5], gap: 7 }), wS('kasbah', 0.7, 30, 90, { yaw: 'road', gap: 14 }), wS('palm', 4, 7, 60), wS('crate', 7, 5.4, 7.2), wS('lampM', 5, 7, 20, { s: [1.2, 2.2] }), wS('minaret', 0.5, 26, 90, { gap: 9 })],
      },
    },
    marks: [wL(8.2, 'kasbah', -34, { s: 1.7, yaw: 'road' }), wL(12.4, 'kasbah', 40, { s: 1.9, yaw: 'road' }), wL(39.7, 'gateM', 0, { yaw: 'road' }), wL(42.4, 'gateM', 0, { yaw: 'road' }), wL(43.4, 'minaret', -20, { s: 1.3 }), wL(5.2, 'houseClay', 14, { s: 1.4 })],
    actors: [{ kind: 'caravan', at: 20.4, geo: 'camel', n: 9, d: -13, v: 2.2 }, { kind: 'caravan', at: 24.4, geo: 'camel', n: 11, d: 15, v: 2.2 }, { kind: 'caravan', at: 33, geo: 'camel', n: 7, d: -14, v: 2.0 }, { kind: 'fire', at: 30.2, d: 15 }, { kind: 'fire', at: 32.4, d: -17 }, { kind: 'fire', at: 35, d: 14 }, { kind: 'fire', at: 38, d: -14 }, { kind: 'fire', at: 39, d: 16 }, { kind: 'birds', geo: 'swallows', at: 2 }, { kind: 'birds', geo: 'swallows', at: 12 }],
  },

  // =========================================================== Peru
  'welt-peru': {
    bands: ['#8a3f3a', '#b9553c', '#d9935a', '#ecd08c', '#b9b27a', '#7f9c84', '#8f7286', '#c07058'], bandH: 13, wall: '#a8a18c', step: 4,
    curve: [[44, 660], [22, 280], [5, 120]], ex: 1.3, backdrop: [{ r: 3200, h: 880, rough: 1.0, c: '#5f7a72', c2: '#8aa090', snow: 0.5, haze: 0.45, seed: 9 }],
    weather: [{ from: 16.6, to: 20.8, kind: 'mist' }, { from: 39, to: 45, kind: 'mist', k: 0.6 }],
    sky: [
      { at: 0, zen: '#4b93cf', hor: '#e9f1e2', sun: '#ffeac0', sunI: 2.8, el: 30, az: 42, glow: 0.5, amb: '#cfe2ee', gnd: '#8a9a62', ambI: 1.5, fog: 800, cloud: 0.5, cl: '#ffffff', cd: '#b9c7cf' },
      { at: 15, zen: '#5f9ccc', hor: '#e6ece6', sun: '#fff0cc', sunI: 2.4, el: 42, az: 50, glow: 0.4, amb: '#d3e2ea', gnd: '#8a9a6a', ambI: 1.55, fog: 520, cloud: 0.7, cl: '#ffffff', cd: '#b4c0c8' },
      { at: 18.5, zen: '#a9c0cc', hor: '#e8eeee', sun: '#fff6e0', sunI: 1.6, el: 46, az: 50, glow: 0.4, amb: '#dbe6ea', gnd: '#98a68a', ambI: 1.7, fog: 210, cloud: 0.95, cl: '#ffffff', cd: '#ccd6da' },
      { at: 21.5, zen: '#2f74c0', hor: '#cfe4f4', sun: '#fff2d2', sunI: 3.3, el: 52, az: 46, glow: 0.35, amb: '#c4daf2', gnd: '#a88a66', ambI: 1.4, fog: 1050, cloud: 0.35, cl: '#ffffff', cd: '#b4c2d4' },
      { at: 36, zen: '#2a6ab8', hor: '#d8e6f2', sun: '#ffe9bc', sunI: 3.2, el: 36, az: 36, glow: 0.5, amb: '#c4d6f0', gnd: '#a08a70', ambI: 1.4, fog: 1050, cloud: 0.4, cl: '#ffffff', cd: '#b4c0d4' },
      { at: 45, zen: '#4a80bc', hor: '#ffe3b4', sun: '#ffd592', sunI: 2.9, el: 20, az: 30, glow: 0.9, amb: '#c6d2ea', gnd: '#94905e', ambI: 1.45, fog: 760, cloud: 0.55, cl: '#fff2da', cd: '#c9b0a8' },
    ],
    biomes: {
      tal: {
        g: { a: '#6f9a44', b: '#a8ae58', rock: '#8a7a5e', near: '#b59c70', sand: '#a8987a', fields: ['#8fae46', '#c2b456', '#6f9a44', '#a9843f', '#9fbf55'] }, water: -3, waterC: ['#3a6f6a', '#8ab8a4'],
        L: { p: [[8, 0], [60, 2], [120, 30], [300, 220], [420, 320]], n: 16, nf: 0.008, r: 70, rf: 0.006, r0: 90, r1: 300, lake: [14, 24, 44, 56] }, R: { p: [[8, 0], [50, 6], [120, 60], [300, 260], [420, 340]], n: 16, nf: 0.008, r: 70, rf: 0.006, r0: 80, r1: 280 },
        scatter: [wS('maize', 26, 7, 30, { side: 1 }), wS('incaHouse', 1.2, 14, 60, { yaw: 'road', side: 1, gap: 9 }), wS('oak', 3, 9, 90), wS('bush', 9, 6, 70), wS('grass', 40, 4.6, 16), wS('flowers', 24, 4.6, 14), wS('agave', 6, 5.5, 26), wS('llama', 1.6, 7, 26), wS('llamaB', 1.0, 7, 26), wS('rock', 5, 7, 60), wS('reed', 10, 13, 20, { side: -1 }), wS('flagPeru', 0.5, 5.6, 6.4)],
      },
      terrassen: {
        g: { a: '#6f9a40', b: '#a4b258', rock: '#8b8674', near: '#b09c74', riser: '#8f8a78' },
        L: { p: [[8, 0], [16, 3], [80, 60], [220, 210], [420, 330]], n: 8, nf: 0.01, step: 1, r: 40, rf: 0.006, r0: 180, r1: 340 }, R: { p: [[8, 0], [18, -5], [90, -64], [260, -170], [420, -60]], n: 8, nf: 0.01, step: 1 },
        rows: [wR('incaWall', 8, [-6.6]), wR('railStone', 4, [5.4])],
        scatter: [wS('grass', 44, 4.6, 40), wS('flowers', 24, 5, 40), wS('maize', 16, 10, 60), wS('llama', 1.8, 8, 50), wS('llamaB', 1.2, 8, 50), wS('incaHouse', 0.8, 14, 70, { yaw: 'road' }), wS('incaRuin', 0.7, 14, 80, { yaw: 'road' }), wS('bush', 6, 8, 100), wS('flagPeru', 0.6, 5.8, 6.6)],
      },
      wolken: {
        g: { a: '#4a7a3c', b: '#7a9a4a', rock: '#6a6a5e', near: '#8f8262' },
        L: { p: [[8, 0], [20, 6], [90, 70], [300, 220]], n: 18, nf: 0.012 }, R: { p: [[8, 0], [20, -6], [90, -60], [300, -140]], n: 18, nf: 0.012 },
        scatter: [wS('jungle', 22, 8, 100, { s: [0.8, 1.5] }), wS('bush', 22, 5.6, 50), wS('grassDark', 40, 4.6, 14), wS('flowersPink', 16, 4.8, 14), wS('rockMoss', 7, 6, 40), wS('palm', 3, 9, 50, { s: [0.6, 0.9] })],
      },
      regenbogen: {
        g: { a: '#a8693f', b: '#c99058', rock: '#8f4a3a', near: '#b98a62', bands: 1 }, road: 'dirt',
        L: { p: [[8, 0], [30, 4], [100, 40], [260, 150], [420, 220]], n: 22, nf: 0.007, r: 46, rf: 0.007, r0: 60, r1: 260 }, R: { p: [[8, 0], [30, -2], [100, -16], [260, 60], [420, 180]], n: 22, nf: 0.007, r: 46, rf: 0.007, r0: 80, r1: 280 },
        scatter: [wS('llama', 2.6, 6.5, 44), wS('llamaB', 2.0, 6.5, 44), wS('grassDry', 34, 4.8, 26), wS('rockRed', 9, 6, 70, { s: [0.6, 1.8] }), wS('cairn', 1.2, 5.6, 9, { s: [0.9, 1.5] }), wS('bushDry', 5, 6, 50), wS('flagPeru', 0.5, 5.6, 6.6)],
      },
      pass: {
        g: { a: '#8a7a58', b: '#b0a078', rock: '#6f6a6a', near: '#a08c6c', snow: [40, 40] }, road: 'dirt',
        L: { p: [[8, 0], [24, 6], [80, 60], [220, 230], [420, 360]], n: 18, nf: 0.009, r: 90, rf: 0.007, r0: 40, r1: 220 }, R: { p: [[8, 0], [22, -8], [90, -80], [260, -160], [420, -40]], n: 18, nf: 0.009, r: 60, rf: 0.007, r0: 60, r1: 260 },
        rows: [wR('railStone', 4, [5.2])],
        scatter: [wS('rock', 14, 5.8, 60, { s: [0.7, 2.2] }), wS('rockSnow', 6, 20, 120, { s: [0.8, 2.4], side: -1 }), wS('grassDry', 28, 4.8, 20), wS('cairn', 2, 5.4, 9, { s: [0.9, 1.6] }), wS('llama', 1.4, 7, 30)],
      },
      ruinen: {
        g: { a: '#6f9f42', b: '#a5b65a', rock: '#8b8674', near: '#b3a27c', riser: '#8f8a78' },
        L: { p: [[8, 0], [18, 2], [80, 34], [220, 200], [420, 360]], n: 8, nf: 0.01, step: 1, r: 80, rf: 0.007, r0: 140, r1: 340 }, R: { p: [[8, 0], [30, -3], [90, -44], [260, -150], [420, -60]], n: 8, nf: 0.01, step: 1 },
        rows: [wR('incaWall', 8, [-6.4, 6.6])],
        scatter: [wS('incaRuin', 5.5, 12, 90, { yaw: 'road', gap: 7.5 }), wS('incaHouse', 1.6, 12, 70, { yaw: 'road', gap: 8 }), wS('llama', 3.4, 6.5, 50), wS('llamaB', 2.0, 6.5, 50), wS('grass', 50, 4.6, 30), wS('flowers', 20, 4.6, 24), wS('oak', 1.2, 12, 90)],
      },
    },
    marks: [wL(7.5, 'gateInca', 0, { yaw: 'road' }), wL(20.7, 'gateInca', 0, { yaw: 'road' }), wL(40.2, 'gateInca', 0, { yaw: 'road' }), wL(3.4, 'incaHouse', -10)],
    actors: [{ kind: 'condor', at: 22, d: 30, y: 26 }, { kind: 'condor', at: 34, d: -26, y: 20 }, { kind: 'condor', at: 36.5, d: 22, y: 16 }, { kind: 'condor', at: 38.6, d: -18, y: 14 }, { kind: 'waterfall', at: 4.2, d: 130, w: 14 }, { kind: 'waterfall', at: 18.4, d: -30, w: 9 }, { kind: 'birds', geo: 'swallows', at: 2 }],
    bridges: [{ from: 17.35, to: 18.25, kind: 'rope' }],
  },

  // =========================================================== Kanada
  'welt-kanada': {
    curve: [[52, 860], [20, 350], [4, 150]], ex: 1.2, backdrop: [{ r: 3200, h: 900, rough: 1.0, c: '#5d7090', c2: '#8597b0', snow: 0.44, haze: 0.42, seed: 14 }],
    weather: [{ from: 0, to: 9, kind: 'leaves' }, { from: 20, to: 31, kind: 'leavesG' }, { from: 42, to: 53, kind: 'leaves', k: 0.5 }, { from: 53, to: 60, kind: 'firefly', k: 0.6 }],
    sky: [
      { at: 0, zen: '#3f86cf', hor: '#e8eef0', sun: '#ffe4b0', sunI: 3.0, el: 28, az: -44, glow: 0.6, amb: '#c6daf2', gnd: '#b08a52', ambI: 1.45, fog: 900, cloud: 0.35, cl: '#ffffff', cd: '#bcc8d8' },
      { at: 24, zen: '#3a80cc', hor: '#dcebf6', sun: '#fff0cc', sunI: 3.2, el: 42, az: -52, glow: 0.4, amb: '#c6daf4', gnd: '#a89058', ambI: 1.45, fog: 1050, cloud: 0.4, cl: '#ffffff', cd: '#b8c6d8' },
      { at: 42, zen: '#4a80c4', hor: '#ffe0ae', sun: '#ffd08a', sunI: 3.0, el: 20, az: -40, glow: 0.9, amb: '#bfcdee', gnd: '#ae8450', ambI: 1.4, fog: 950, cloud: 0.4, cl: '#fff0d8', cd: '#cfa896' },
      { at: 53, zen: '#4a5ba4', hor: '#ff9e68', sun: '#ff9450', sunI: 2.4, el: 7, az: -32, glow: 1.3, amb: '#a8aee0', gnd: '#96684e', ambI: 1.35, fog: 850, cloud: 0.45, cl: '#ffbf94', cd: '#90608c', night: 0.7 },
      { at: 60, zen: '#26306c', hor: '#c9607c', sun: '#ff7a5a', sunI: 1.4, el: 3, az: -26, glow: 1.1, amb: '#8c92d0', gnd: '#6a4e66', ambI: 1.35, fog: 760, cloud: 0.35, cl: '#c96f8c', cd: '#453c74', night: 1, star: 0.6 },
    ],
    biomes: {
      ahorn: {
        g: { a: '#a8743a', b: '#c99a4c', rock: '#7d7870', near: '#c08a4e', patch: '#c2502c' },
        L: { p: [[8, 0], [50, 4], [150, 30], [420, 140]], n: 14, nf: 0.008 }, R: { p: [[8, 0], [50, 2], [150, 20], [420, 120]], n: 14, nf: 0.008 },
        rows: [wR('mapleR', 17, [-7.4, 7.4], { s: [1, 1.35], jit: 2.5 }), wR('mapleO', 17, [-8.2, 8.2], { s: [1, 1.35], jit: 2.5, off: 8 })],
        scatter: [wS('mapleR', 9, 11, 130, { s: [0.9, 1.5] }), wS('mapleO', 9, 11, 130, { s: [0.9, 1.5] }), wS('mapleY', 6, 11, 130, { s: [0.9, 1.4] }), wS('spruce', 6, 20, 200, { s: [0.9, 1.5] }), wS('bushAutumn', 14, 6, 60), wS('grassDry', 40, 4.6, 18), wS('rock', 3, 7, 60), wS('logPile', 0.6, 7, 16)],
      },
      tuerkis: {
        g: { a: '#7f8a4c', b: '#b59a54', rock: '#85837f', near: '#ab9a78', sand: '#c2b698' }, water: -2.6, waterC: ['#0f8f9f', '#6fe6dc'],
        L: { p: [[8, 0], [50, 8], [130, 60], [300, 230], [420, 330]], n: 16, nf: 0.008, r: 90, rf: 0.006, r0: 100, r1: 320 }, R: { p: [[8, 0], [18, -1], [420, 10], [560, 160], [760, 360]], n: 3, nf: 0.01, lake: [12, 28, 440, 520], far: 1 },
        rows: [wR('railWood', 4, [5.8])],
        scatter: [wS('spruce', 20, 9, 200, { side: -1, s: [0.9, 1.7] }), wS('larch', 7, 9, 130, { side: -1 }), wS('spruce', 2, 8, 12, { side: 1 }), wS('mapleO', 2, 9, 60, { side: -1 }), wS('grassDry', 34, 4.6, 14), wS('rock', 9, 6, 60, { s: [0.7, 1.9] }), wS('canoe', 1.6, 26, 90, { side: 1, water: true, s: [1.2, 1.3] }), wS('bushAutumn', 8, 6, 40), wS('cabin', 0.3, 20, 50, { side: -1, yaw: 'road' })],
      },
      gold: {
        g: { a: '#b08a3c', b: '#d6b052', rock: '#7d7870', near: '#c49a5a', patch: '#dcb63f' }, water: -2.6, waterC: ['#2f6f7a', '#7ab8b0'],
        L: { p: [[8, 0], [50, 3], [150, 24], [420, 150]], n: 12, nf: 0.008 }, R: { p: [[8, 0], [70, 3], [180, 40], [420, 170]], n: 12, nf: 0.008, lake: [15, 24, 40, 52] },
        scatter: [wS('birchG', 34, 7.5, 110, { s: [1, 1.6] }), wS('larch', 12, 12, 170, { s: [0.9, 1.5] }), wS('spruce', 5, 24, 220, { s: [1, 1.6] }), wS('bushAutumn', 12, 6, 50), wS('grassDry', 44, 4.6, 20), wS('moose', 0.8, 9, 34), wS('bear', 0.3, 14, 40, { side: 1 }), wS('rock', 4, 7, 50), wS('logPile', 0.4, 8, 14)],
      },
      bahn: {
        g: { a: '#a5803f', b: '#c9a04e', rock: '#827d76', near: '#b39468', patch: '#b85a30' },
        L: { p: [[8, 0], [40, 5], [110, 50], [300, 200], [420, 280]], n: 14, nf: 0.008, r: 60, rf: 0.006, r0: 100, r1: 300 }, R: { p: [[8, 0], [22, 0.4], [30, 0.4], [80, -6], [420, 100]], n: 10, nf: 0.008, n0: 34 },
        rows: [wR('railBed', 8, [19], { yaw: 'road' }), wR('railWood', 4, [6])],
        scatter: [wS('spruce', 14, 9, 200, { side: -1, s: [0.9, 1.6] }), wS('mapleR', 5, 9, 110, { side: -1 }), wS('mapleO', 5, 9, 110, { side: -1 }), wS('mapleR', 4, 28, 130, { side: 1 }), wS('birchG', 6, 27, 120, { side: 1 }), wS('spruce', 6, 30, 200, { side: 1 }), wS('grassDry', 40, 4.6, 14), wS('bushAutumn', 9, 6, 14), wS('rock', 4, 7, 50, { side: -1 }), wS('logPile', 0.8, 9, 14)],
      },
      seen: {
        g: { a: '#a08444', b: '#c7a052', rock: '#827d76', near: '#b89a68', sand: '#b8a680', patch: '#c2562e' }, water: -2.2, waterC: ['#1f5f80', '#6fb4c4'],
        L: { p: [[8, 0], [20, -1], [240, 4], [420, 60]], n: 4, nf: 0.012, lake: [12, 26, 230, 300], isl: 14 }, R: { p: [[8, 0], [40, 2], [420, 80]], n: 6, nf: 0.012, lake: [44, 70, 260, 340], isl: 14 },
        scatter: [wS('mapleR', 5, 8, 40, { side: 1 }), wS('mapleO', 5, 8, 40, { side: 1 }), wS('birchG', 5, 8, 40, { side: 1 }), wS('mapleR', 4, 240, 330), wS('spruce', 10, 60, 340, { s: [0.9, 1.5] }), wS('reed', 26, 11, 20, { side: -1 }), wS('grassDry', 36, 4.6, 14), wS('canoe', 1.2, 26, 90, { side: -1, water: true, s: [1.2, 1.3] }), wS('moose', 0.3, 12, 30, { side: 1 }), wS('rock', 6, 7, 40), wS('cabin', 0.35, 16, 36, { side: 1, yaw: 'road' })],
        rows: [wR('jetty', 220, [-17], { yaw: 'road', y: 1.2, abs: 1.4 })],
      },
      huetten: {
        g: { a: '#96783e', b: '#bd964c', rock: '#7d7870', near: '#b08e60', patch: '#b2502e' },
        L: { p: [[8, 0], [50, 4], [150, 40], [420, 180]], n: 10, nf: 0.008 }, R: { p: [[8, 0], [50, 3], [150, 30], [420, 160]], n: 10, nf: 0.008 },
        rows: [wR('railWood', 4, [-5.8, 5.8]), wR('lanternPost', 26, [-5.2, 5.2], { yaw: 'road', tint: '#ffe0a0' })],
        scatter: [wS('cabin', 3.4, 14, 60, { yaw: 'road', yj: 0.25, gap: 11 }), wS('mapleR', 6, 10, 110, { s: [0.9, 1.4] }), wS('mapleO', 5, 10, 110, { s: [0.9, 1.4] }), wS('spruce', 14, 14, 200, { s: [0.9, 1.6] }), wS('logPile', 2.2, 7.5, 20), wS('grassDry', 34, 4.6, 14), wS('bushAutumn', 6, 7, 40), wS('crate', 1.5, 6.5, 10)],
      },
    },
    marks: [wL(31.4, 'cabin', -16), wL(22.6, 'moose', 9), wL(22.9, 'moose', -10), wL(55.5, 'cabin', -14, { s: 1.4, yaw: 'road' }), wL(59, 'cabin', 15, { s: 1.5, yaw: 'road' })],
    actors: [{ kind: 'train', at: 32.2, d: 19, y: 0.4, gap: 14.7, rel: 2.6, from: -40, dur: 420, cars: ['locomotive', 'locomotive', ...Array.from({ length: 26 }, (_, i) => ['wagonA', 'wagonC', 'wagonB', 'wagonD', 'wagonC', 'wagonA', 'wagonB'][i % 7])] },
      { kind: 'birds', geo: 'geese', at: 4 }, { kind: 'birds', geo: 'geese', at: 13 }, { kind: 'birds', geo: 'geese', at: 26 }, { kind: 'birds', geo: 'geese', at: 45 }, { kind: 'birds', geo: 'geese', at: 54 }, { kind: 'smoke', at: 55.5, d: -14, y: 10 }, { kind: 'smoke', at: 57, d: 20, y: 9 }, { kind: 'smoke', at: 59, d: 15, y: 10 }, { kind: 'fire', at: 58, d: -12 }],
    bridges: [{ from: 41.2, to: 41.75, kind: 'covered' }],
  },

  // =========================================================== Tansania
  'welt-tansania': {
    curve: [[56, 900], [18, 380], [3, 150]], ex: 1.2, backdrop: [{ r: 3400, h: 260, rough: 0.5, c: '#7a7a94', c2: '#9a94a4', haze: 0.6, seed: 21 }],
    hero: { kind: 'kili', az: -13, dist: [3400, 2500], h: 860, w: 4200, c: '#5a6184', c2: '#7d82a0', snow: 0.27 },
    weather: [{ from: 0, to: 60, kind: 'dust', k: 0.6 }],
    sky: [
      { at: 0, zen: '#4a5ca8', hor: '#ff9a5c', sun: '#ff9c56', sunI: 2.3, el: 5, az: 36, glow: 1.5, amb: '#b0ace0', gnd: '#a8764e', ambI: 1.35, fog: 820, cloud: 0.4, cl: '#ffc090', cd: '#a0688e' },
      { at: 7, zen: '#5a90cc', hor: '#ffdca0', sun: '#ffd48c', sunI: 2.9, el: 17, az: 42, glow: 0.9, amb: '#c4d2ee', gnd: '#b8945a', ambI: 1.4, fog: 900, cloud: 0.4, cl: '#fff0d6', cd: '#d2ae9c' },
      { at: 22, zen: '#3f8cd2', hor: '#f2ecd2', sun: '#fff0ca', sunI: 3.3, el: 48, az: 54, glow: 0.4, amb: '#cadef4', gnd: '#c2a464', ambI: 1.4, fog: 1000, cloud: 0.45, cl: '#ffffff', cd: '#c2ccd6' },
      { at: 40, zen: '#4a88cc', hor: '#fbe2b0', sun: '#ffdf9e', sunI: 3.2, el: 28, az: -44, glow: 0.7, amb: '#c6d4ee', gnd: '#c0985a', ambI: 1.4, fog: 950, cloud: 0.4, cl: '#fff4de', cd: '#d6b49c' },
      { at: 52, zen: '#4a5cac', hor: '#ff9a50', sun: '#ff8e3e', sunI: 2.6, el: 8, az: -34, glow: 1.5, amb: '#aeaae0', gnd: '#ac7048', ambI: 1.35, fog: 860, cloud: 0.45, cl: '#ffb884', cd: '#a0608a', night: 0.4 },
      { at: 60, zen: '#2f2f72', hor: '#f0585a', sun: '#ff5e3e', sunI: 1.9, el: 2.5, az: -26, glow: 1.5, amb: '#9490d2', gnd: '#84506a', ambI: 1.35, fog: 800, cloud: 0.45, cl: '#ff8a84', cd: '#5a3f7e', night: 1, star: 0.5 },
    ],
    biomes: {
      morgen: {
        g: { a: '#b0914a', b: '#d9b866', rock: '#94775a', near: '#c4814e' }, road: 'dirt',
        L: { p: [[8, 0], [60, 0], [420, 14]], n: 7, nf: 0.006 }, R: { p: [[8, 0], [60, 0], [420, 14]], n: 7, nf: 0.006 },
        scatter: [wS('acacia', 3.4, 12, 220, { s: [0.9, 1.7] }), wS('grassTall', 90, 4.6, 34), wS('grassDry', 50, 4.6, 40), wS('bushDry', 5, 7, 90), wS('gnuS', 2.2, 14, 90), wS('zebraS', 1.6, 12, 70), wS('giraffeS', 0.4, 20, 90)],
      },
      ebene: {
        g: { a: '#bd9c4e', b: '#e2c26e', rock: '#94775a', near: '#c98852' }, road: 'dirt',
        L: { p: [[8, 0], [60, 0], [420, 18]], n: 6, nf: 0.005 }, R: { p: [[8, 0], [60, 0], [420, 18]], n: 6, nf: 0.005 },
        scatter: [wS('acacia', 1.6, 16, 240, { s: [0.9, 1.7] }), wS('grassTall', 110, 4.6, 36), wS('grassDry', 60, 4.6, 44), wS('gnuS', 7, 12, 150), wS('zebraS', 5, 10, 120), wS('rockRed', 1.4, 10, 90, { s: [1, 3.2] }), wS('ostrich', 0, 10, 60), wS('bushDry', 3, 7, 90)],
      },
      flamingo: {
        g: { a: '#a8a058', b: '#d6bc6e', rock: '#94775a', near: '#c98852', sand: '#e0cfa4' }, road: 'dirt', water: -1.5, waterC: ['#c98a9c', '#f0c0c4'],
        L: { p: [[8, 0], [20, -0.6], [420, 16]], n: 2, nf: 0.01, lake: [11, 20, 330, 420] }, R: { p: [[8, 0], [60, 1], [420, 26]], n: 6, nf: 0.007 },
        scatter: [wS('flamingo', 120, 17, 90, { side: -1, water: true, s: [1.1, 1.5], y: -0.35 }), wS('acacia', 2.4, 12, 200, { side: 1, s: [0.9, 1.6] }), wS('reed', 30, 9.5, 17, { side: -1 }), wS('grassTall', 70, 4.6, 34, { side: 1 }), wS('zebraS', 3, 9, 60, { side: 1 }), wS('gnuS', 2, 12, 80, { side: 1 }), wS('palm', 1.4, 9, 40)],
      },
      akazien: {
        g: { a: '#a0944a', b: '#cdb060', rock: '#94775a', near: '#c4814e' }, road: 'dirt',
        L: { p: [[8, 0], [60, 1], [420, 30]], n: 8, nf: 0.007 }, R: { p: [[8, 0], [60, 1], [420, 30]], n: 8, nf: 0.007 },
        scatter: [wS('acacia', 13, 8.5, 160, { s: [0.9, 1.7] }), wS('giraffeS', 2.2, 11, 90), wS('grassTall', 80, 4.6, 34), wS('grassDry', 40, 4.6, 34), wS('bush', 5, 7, 70), wS('bushDry', 6, 7, 70), wS('zebraS', 1.6, 12, 70), wS('rockRed', 1, 9, 60, { s: [1, 2.4] })],
      },
      wasserloch: {
        g: { a: '#8f9a4a', b: '#c8b05e', rock: '#94775a', near: '#c4814e', sand: '#b98e5c' }, road: 'dirt', water: -1.6, waterC: ['#4a7a74', '#a8bc9a'],
        L: { p: [[8, 0], [60, 1], [420, 26]], n: 6, nf: 0.007 }, R: { p: [[8, 0], [20, -0.6], [140, 2], [420, 26]], n: 2, nf: 0.01, lake: [13, 24, 90, 120] },
        scatter: [wS('elephantS', 3.2, 12, 60, { s: [0.85, 1.1] }), wS('acacia', 4, 12, 160, { side: -1, s: [0.9, 1.6] }), wS('palm', 5, 9, 70), wS('reed', 30, 10, 20, { side: 1 }), wS('grassTall', 60, 4.6, 30), wS('zebraS', 2.4, 10, 60, { side: -1 }), wS('flamingo', 16, 26, 60, { side: 1, water: true, s: [1.1, 1.4], y: -0.3 }), wS('bush', 8, 7, 60)],
      },
      baobab: {
        g: { a: '#b89650', b: '#dcb768', rock: '#94775a', near: '#c9844e' }, road: 'dirt',
        L: { p: [[8, 0], [60, 1], [420, 34]], n: 9, nf: 0.007 }, R: { p: [[8, 0], [60, 1], [420, 34]], n: 9, nf: 0.007 },
        scatter: [wS('baobab', 4.4, 13, 150, { s: [0.9, 1.6], gap: 6 }), wS('acacia', 2, 14, 180), wS('grassTall', 90, 4.6, 34), wS('grassDry', 40, 4.6, 34), wS('elephantS', 0.8, 16, 80), wS('zebraS', 2, 10, 70), wS('giraffeS', 0.7, 16, 80), wS('rockRed', 2, 8, 60, { s: [1, 3] }), wS('bushDry', 5, 7, 70)],
      },
      abend: {
        g: { a: '#b0864a', b: '#d6a65c', rock: '#8a6a54', near: '#c47a4a' }, road: 'dirt',
        L: { p: [[8, 0], [60, 0], [420, 14]], n: 7, nf: 0.006 }, R: { p: [[8, 0], [60, 0], [420, 14]], n: 7, nf: 0.006 },
        scatter: [wS('acacia', 4, 11, 220, { s: [1, 1.9] }), wS('grassTall', 90, 4.6, 34), wS('grassDry', 50, 4.6, 40), wS('giraffeS', 1.0, 14, 110), wS('elephantS', 0.7, 18, 110), wS('zebraS', 2, 12, 90), wS('tent', 0.6, 14, 30, { yaw: 'road' }), wS('lampM', 3, 5, 6.2, { s: [1.2, 1.6] }), wS('baobab', 0.5, 18, 120)],
      },
    },
    marks: [wL(17.4, 'jeep', -8, { yaw: 'road' }), wL(38.6, 'jeep', -8, { yaw: 'road' }), ...[[2, -160, 80, 'balloonC'], [3.6, 120, 60, 'balloon'], [5.4, -90, 46, 'balloonB'], [7.2, 170, 90, 'balloon'], [54, 110, 50, 'balloon'], [56, -120, 70, 'balloonC']].map(([at, d, y, k]) => wL(at, k, d, { y, bob: 2.2, s: 1.3 }))],
    actors: [
      { kind: 'race', at: 12, dur: 60, geo: 'zebra', n: 12, d: [7, 22], side: -1 }, { kind: 'race', at: 17, dur: 60, geo: 'gnu', n: 16, d: [7, 26], side: 1 },
      { kind: 'race', at: 28, dur: 60, geo: 'giraffe', n: 7, d: [8, 24], side: -1 }, { kind: 'race', at: 33, dur: 60, geo: 'ostrich', n: 10, d: [6, 18], side: 1 },
      { kind: 'race', at: 44, dur: 60, geo: 'zebra', n: 12, d: [7, 22], side: 1 }, { kind: 'race', at: 49, dur: 60, geo: 'gnu', n: 12, d: [7, 24], side: -1 }, { kind: 'race', at: 49.05, dur: 60, geo: 'zebra', n: 8, d: [7, 20], side: 1 },
      { kind: 'caravan', at: 36.6, geo: 'elephant', n: 6, d: -15, v: 1.6, gap: 6, extra: 'elephantBaby' }, { kind: 'caravan', at: 54.6, geo: 'elephant', n: 5, d: 18, v: 1.6, gap: 6, extra: 'elephantBaby' },
      { kind: 'birds', geo: 'flamingosFly', at: 20 }, { kind: 'birds', geo: 'flamingosFly', at: 22 }, { kind: 'birds', geo: 'cranes', at: 5 }, { kind: 'birds', geo: 'flamingosFly', at: 37.4 }, { kind: 'birds', geo: 'cranes', at: 52.6 }, { kind: 'birds', geo: 'cranes', at: 56 }, { kind: 'pass', geo: 'jeep', at: 9.6 }, { kind: 'pass', geo: 'jeep', at: 30.4 }, { kind: 'fire', at: 57.6, d: 13 },
    ],
  },

  // =========================================================== Nepal
  'welt-nepal': {
    wall: '#8f7d50', step: 3.2,
    curve: [[42, 640], [22, 270], [5, 120]], ex: 1.25, backdrop: [{ r: 3100, h: 1250, rough: 1.2, c: '#5f7290', c2: '#8a9ab4', snow: 0.3, haze: 0.4, seed: 17 }],
    hero: { kind: 'everest', az: 11, dist: [3300, 2300], h: 1650, w: 3200, c: '#46536f', c2: '#7383a0', snow: 0.62 },
    weather: [{ from: 10, to: 18, kind: 'petalsR' }, { from: 30, to: 34.6, kind: 'snow', k: 0.3 }, { from: 34.6, to: 45.4, kind: 'storm' }, { from: 45.4, to: 60, kind: 'snow', k: 0.25 }],
    sky: [
      { at: 0, zen: '#3f6cb4', hor: '#ffc9a4', sun: '#ffbf8a', sunI: 2.4, el: 12, az: 44, glow: 0.9, amb: '#c0cdf0', gnd: '#8c9460', ambI: 1.5, fog: 850, cloud: 0.4, cl: '#ffe6d6', cd: '#b79cb4', night: 0.4 },
      { at: 10, zen: '#3a7cc8', hor: '#e6eef4', sun: '#ffeac4', sunI: 3.0, el: 32, az: 48, glow: 0.5, amb: '#cadcf4', gnd: '#8a9860', ambI: 1.45, fog: 950, cloud: 0.45, cl: '#ffffff', cd: '#b8c4d4' },
      { at: 24, zen: '#2f6cbc', hor: '#dbe8f2', sun: '#fff0d0', sunI: 3.1, el: 42, az: 50, glow: 0.4, amb: '#c8daf4', gnd: '#94907a', ambI: 1.45, fog: 950, cloud: 0.5, cl: '#ffffff', cd: '#b0bccc' },
      { at: 33, zen: '#7f94ae', hor: '#dfe7ee', sun: '#f4f4f4', sunI: 1.7, el: 42, az: 40, glow: 0.3, amb: '#d6e0ea', gnd: '#a8aeb8', ambI: 1.7, fog: 420, cloud: 0.85, cl: '#f4f8fb', cd: '#a4b0be' },
      { at: 37, zen: '#8c99ab', hor: '#c9d3de', sun: '#e4eaf2', sunI: 0.9, el: 42, az: 30, glow: 0.2, amb: '#ccd6e2', gnd: '#aab2be', ambI: 1.75, fog: 130, cloud: 1, cl: '#dfe6ed', cd: '#96a2b2' },
      { at: 44.5, zen: '#8492aa', hor: '#cdd5e0', sun: '#f0e6dc', sunI: 1.2, el: 24, az: 26, glow: 0.4, amb: '#ccd4e2', gnd: '#a8b0bc', ambI: 1.7, fog: 190, cloud: 0.95, cl: '#e8edf2', cd: '#98a4b6' },
      { at: 47, zen: '#2f5fae', hor: '#ffd6ae', sun: '#ffc48a', sunI: 2.9, el: 15, az: -36, glow: 1.0, amb: '#bccaf0', gnd: '#b0b0c0', ambI: 1.45, fog: 1050, cloud: 0.4, cl: '#fff0de', cd: '#c0a4b8' },
      { at: 54, zen: '#3a4f9c', hor: '#ff9f78', sun: '#ff9258', sunI: 2.7, el: 8, az: -30, glow: 1.3, amb: '#aab4e8', gnd: '#a0a0b8', ambI: 1.4, fog: 1050, cloud: 0.35, cl: '#ffc8a8', cd: '#8c6c9e', night: 0.6 },
      { at: 60, zen: '#1c2560', hor: '#d9708a', sun: '#ff7a66', sunI: 1.8, el: 3.5, az: -26, glow: 1.2, amb: '#98a2de', gnd: '#8c8cae', ambI: 1.4, fog: 1000, cloud: 0.25, cl: '#d98a9c', cd: '#4c4480', night: 1, star: 0.7 },
    ],
    biomes: {
      reis: {
        g: { a: '#7fae3a', b: '#b8cc52', rock: '#8a7a5c', near: '#b29a6c', riser: '#8f7d50' },
        L: { p: [[8, 0], [16, 2], [80, 44], [240, 190], [420, 300]], n: 10, nf: 0.012, step: 1, r: 50, rf: 0.006, r0: 200, r1: 400 }, R: { p: [[8, 0], [18, -4], [90, -52], [260, -130], [420, -20]], n: 10, nf: 0.012, step: 1 },
        scatter: [wS('rice', 90, 6, 44), wS('houseNepal', 2.2, 13, 70, { yaw: 'road', yj: 0.3, gap: 9 }), wS('palm', 2.2, 9, 60, { s: [0.7, 1.1] }), wS('bush', 6, 7, 70), wS('oak', 2, 10, 90), wS('flagPole', 1.4, 5.6, 8), wS('grass', 30, 4.6, 12), wS('flowers', 18, 4.6, 12)],
      },
      rhodo: {
        g: { a: '#5a7a3c', b: '#8f9a4e', rock: '#77736a', near: '#a08a66', patch: '#b84a5a' }, road: 'dirt',
        L: { p: [[8, 0], [22, 5], [90, 56], [300, 230], [420, 320]], n: 16, nf: 0.01, r: 40, rf: 0.006, r0: 160, r1: 380 }, R: { p: [[8, 0], [22, -4], [90, -42], [300, -90], [420, 0]], n: 16, nf: 0.01 },
        rows: [wR('rhodoR', 15, [-7, 7], { s: [1.1, 1.6], jit: 3 }), wR('rhodoP', 15, [-7.6, 7.6], { s: [1.1, 1.5], jit: 3, off: 7 })],
        scatter: [wS('rhodoR', 9, 10, 100, { s: [1, 1.7] }), wS('rhodoP', 6, 10, 100, { s: [1, 1.6] }), wS('spruce', 12, 12, 170, { s: [0.9, 1.6] }), wS('grassDark', 40, 4.6, 16), wS('rockMoss', 8, 6, 60), wS('flagsSide', 0.9, 7, 11, { yaw: 'road90' }), wS('houseNepal', 0.4, 14, 50, { yaw: 'road' })],
      },
      stupa: {
        g: { a: '#7a9048', b: '#aeac60', rock: '#807b72', near: '#b8a684' }, road: 'cobble',
        L: { p: [[8, 0], [50, 1], [110, 20], [300, 190], [420, 280]], n: 7, nf: 0.01, r: 50, rf: 0.006, r0: 120, r1: 340 }, R: { p: [[8, 0], [50, 1], [100, -10], [300, -70]], n: 7, nf: 0.01 },
        rows: [wR('flagsAcross', 26, [0], { yaw: 'road' }), wR('prayerWheel', 13, [-5.8], { yaw: 'road' })],
        scatter: [wS('houseNepal', 5, 12, 60, { yaw: 'road', yj: 0.2, gap: 9 }), wS('rhodoR', 3, 9, 70), wS('spruce', 4, 14, 120), wS('flagPole', 3, 5.6, 12), wS('butterLamp', 16, 4.6, 6, { s: [1.4, 2] }), wS('grass', 26, 4.6, 12), wS('yak', 0.5, 8, 24)],
      },
      schlucht: {
        g: { a: '#6a7a48', b: '#98946a', rock: '#6d6c6c', near: '#a08c6e', snow: [120, 60] }, road: 'dirt',
        L: { p: [[8, 0], [18, 8], [60, 80], [200, 290], [420, 430]], n: 18, nf: 0.011, r: 90, rf: 0.008, r0: 24, r1: 180 }, R: { p: [[8, 0], [16, -10], [60, -110], [180, -180], [300, 0], [420, 200]], n: 18, nf: 0.011, r: 80, rf: 0.008, r0: 120, r1: 320 },
        rows: [wR('railStone', 4, [5.2]), wR('flagsSide', 60, [-7], { yaw: 'road90' })],
        scatter: [wS('spruce', 12, 8.5, 110, { s: [0.8, 1.4], slope: 2 }), wS('rock', 14, 5.6, 60, { s: [0.7, 2.2] }), wS('grassDark', 30, 4.6, 14), wS('rhodoR', 1.6, 8, 60), wS('cairn', 1.6, 5.4, 8), wS('flagPole', 1, 5.6, 7)],
      },
      yak: {
        g: { a: '#7f7f52', b: '#aa9c68', rock: '#74716e', near: '#a08e70', snow: [30, 40] }, road: 'dirt',
        L: { p: [[8, 0], [50, 3], [110, 40], [300, 260], [420, 400]], n: 14, nf: 0.009, r: 90, rf: 0.007, r0: 80, r1: 300 }, R: { p: [[8, 0], [60, -1], [130, 14], [300, 170], [420, 320]], n: 14, nf: 0.009, r: 90, rf: 0.007, r0: 100, r1: 300 },
        rows: [wR('flagsSide', 44, [-7.4], { yaw: 'road90' })],
        scatter: [wS('yak', 4.4, 7.5, 60), wS('rock', 9, 6, 60, { s: [0.7, 2] }), wS('rockSnow', 5, 10, 90, { s: [0.8, 2] }), wS('grassDry', 40, 4.6, 24), wS('cairn', 2.4, 5.4, 10, { s: [0.9, 1.6] }), wS('houseNepal', 0.6, 15, 50, { yaw: 'road' }), wS('incaWall', 1.6, 10, 40, { yaw: 'road' })],
      },
      sturm: {
        g: { a: '#e4ebf2', b: '#ffffff', rock: '#66707e', near: '#d2dbe5', snowAll: 1 }, road: 'snow',
        L: { p: [[8, 0], [20, 5], [80, 60], [260, 240]], n: 16, nf: 0.01, r: 80, rf: 0.008, r0: 30, r1: 220 }, R: { p: [[8, 0], [20, -5], [80, -50], [260, -60]], n: 16, nf: 0.01, r: 60, rf: 0.008, r0: 60, r1: 240 },
        rows: [wR('snowPole', 16, [-4.7, 4.7]), wR('flagsAcross', 90, [0], { yaw: 'road' })],
        scatter: [wS('rockSnow', 16, 6, 70, { s: [0.8, 2.6] }), wS('spruceS', 5, 9, 70, { s: [0.7, 1.2] }), wS('yak', 0.8, 8, 24), wS('cairn', 1.6, 5.6, 9, { s: [1, 1.6] }), wS('butterLamp', 5, 4.7, 5.6, { s: [2, 2.6] })],
      },
      grat: {
        g: { a: '#eef3f8', b: '#ffffff', rock: '#6c7482', near: '#dfe6ee', snowAll: 1 }, road: 'snow',
        L: { p: [[8, 0], [18, -5], [80, -80], [260, -190], [420, -120]], n: 16, nf: 0.01, r: 60, rf: 0.008, r0: 60, r1: 260 }, R: { p: [[8, 0], [18, -4], [70, -50], [220, -140], [420, -60]], n: 16, nf: 0.01, r: 60, rf: 0.008, r0: 60, r1: 260 },
        rows: [wR('snowPole', 16, [-4.7, 4.7]), wR('flagsAcross', 48, [0], { yaw: 'road' })],
        scatter: [wS('rockSnow', 10, 6, 50, { s: [0.7, 2] }), wS('cairn', 3, 5.4, 9, { s: [1, 1.8] }), wS('flagPole', 2, 5.4, 7)],
      },
      gipfel: {
        g: { a: '#e9eff6', b: '#ffffff', rock: '#6c7482', near: '#dbe3ec', snowAll: 1 }, road: 'snow',
        L: { p: [[8, 0], [50, 1], [120, -10], [300, -100], [420, -60]], n: 8, nf: 0.01, r: 60, rf: 0.007, r0: 160, r1: 380 }, R: { p: [[8, 0], [50, 1], [120, -14], [300, -110], [420, -60]], n: 8, nf: 0.01, r: 60, rf: 0.007, r0: 160, r1: 380 },
        rows: [wR('flagsAcross', 22, [0], { yaw: 'road' }), wR('snowPole', 22, [-4.7, 4.7])],
        scatter: [wS('flagPole', 4, 5.4, 12), wS('cairn', 4, 5.4, 12, { s: [1, 2] }), wS('rockSnow', 6, 7, 60, { s: [0.7, 1.8] }), wS('yak', 1.8, 8, 34), wS('butterLamp', 20, 4.6, 6, { s: [1.8, 2.6] }), wS('tent', 0.8, 12, 26, { s: [0.7, 0.8], yaw: 'road' }), wS('houseNepal', 0.7, 15, 40, { yaw: 'road', gap: 9 })],
      },
    },
    marks: [wL(18.9, 'stupa', 22, { s: 1.3 }), wL(21.2, 'stupa', -26, { s: 0.8 }), wL(53.4, 'stupa', 20, { s: 1.25 }), wL(56.8, 'stupa', -21, { s: 1.0 }), wL(4, 'houseNepal', -14)],
    actors: [{ kind: 'caravan', at: 32, geo: 'yak', n: 6, d: -9, v: 0, gap: 5 }, { kind: 'waterfall', at: 24.2, d: -13, w: 9 }, { kind: 'waterfall', at: 27.6, d: -14, w: 12 }, { kind: 'waterfall', at: 6, d: -110, w: 12 }, { kind: 'birds', geo: 'cranes', at: 3 }, { kind: 'birds', geo: 'cranes', at: 20 }, { kind: 'condor', at: 28.6, d: 20, y: 16 }, { kind: 'condor', at: 48, d: -18, y: 14 }, { kind: 'birds', geo: 'cranes', at: 54 }],
    bridges: [{ from: 25.2, to: 26.5, kind: 'rope' }],
  },
  // =========================================================== Echte Strecke: Gracciano – Montepulciano
  // Ortsangaben in Kilometern der echten Strasse (km: 1). L = links, R = rechts, wie auf der Karte von
  // OpenStreetMap: Reben links ab km 0.8, Salarco rechts, Wald rechts ab km 2.1, Felder und Oliven ab km 3.65,
  // Vorort ab km 4.8, Sant’Agnese km 6.17, Porta al Prato km 6.37. Kurven, Höhen und Hänge: worldroutes.js.
  // az in sky ist hier die Himmelsrichtung der Sonne (Vormittag im Sommer).
  'welt-gracciano': {
    km: 1, ex: 1.2, backdrop: [{ r: 3500, h: 330, rough: 0.45, c: '#7c86a8', c2: '#9ba3b8', haze: 0.62, seed: 6 }, { r: 2300, h: 150, rough: 0.3, c: '#7f8f5a', c2: '#b3ab6e', haze: 0.5, seed: 9 }],
    hero: { kind: 'amiata', az: 211, dist: [3300, 3200], h: 400, w: 4000, c: '#66759c', c2: '#7f8db0', snow: 0 },
    weather: [{ from: 0, to: 5.9, kind: 'pollen', k: 0.7 }, { from: 7.14, to: 7.3, kind: 'confetti' }],
    sky: [
      { at: 0, zen: '#3a86d4', hor: '#e2eff6', sun: '#fff0cc', sunI: 3.15, el: 36, az: 104, glow: 0.45, amb: '#cbdff4', gnd: '#b5a068', ambI: 1.5, fog: 1150, cloud: 0.34, cl: '#ffffff', cd: '#c9d2dd' },
      { at: 3.4, zen: '#2f7fd2', hor: '#d8ecf8', sun: '#fff2d2', sunI: 3.25, el: 46, az: 114, glow: 0.4, amb: '#c9def5', gnd: '#b5a068', ambI: 1.5, fog: 1200, cloud: 0.4, cl: '#ffffff', cd: '#c4cedb' },
      { at: 6.2, zen: '#2b78cc', hor: '#dcecf5', sun: '#fff3d8', sunI: 3.25, el: 55, az: 128, glow: 0.35, amb: '#d0e0f2', gnd: '#c0a878', ambI: 1.65, fog: 1150, cloud: 0.42, cl: '#ffffff', cd: '#c8cdd6' },
    ],
    biomes: {
      dorf: {
        g: { a: '#7fa046', b: '#a9b257', rock: '#a99a6c', near: '#b9ad92' },
        L: { p: [[7, 0], [30, 0]], n: 2, nf: 0.008, n0: 40 }, R: { p: [[7, 0], [30, 0]], n: 2, nf: 0.008, n0: 40 },
        rows: [wR('casaA', 78, [-17], { yaw: 'road', off: 8 }), wR('casaB', 78, [-16], { yaw: 'road', off: 34 }), wR('casaC', 78, [-18], { yaw: 'road', off: 60 }), wR('casaB', 84, [17], { yaw: 'road', flip: 1, off: 20 }), wR('casaC', 84, [18], { yaw: 'road', flip: 1, off: 48 }), wR('casaA', 84, [16], { yaw: 'road', flip: 1, off: 75 }),
          wR('siepe', 8, [-7.4, 7.4], { yaw: 'road' }), wR('lampada', 44, [6.1], { yaw: 'road', flip: 1 })],
        scatter: [wS('grass', 20, 4.6, 6.6), wS('flowersPink', 6, 8.4, 10.5), wS('cypress', 1.6, 26, 90, { s: [0.7, 1.0] }), wS('olive', 3, 26, 110), wS('umbrella', 0.8, 27, 100, { s: [0.8, 1.2] }), wS('oak', 1.2, 28, 120, { s: [0.7, 1] }), wS('casaA', 0.35, 44, 120, { gap: 14 }), wS('casaC', 0.35, 44, 130, { gap: 14 })],
      },
      ebene: {
        g: { a: '#7f9a3e', b: '#b9b257', rock: '#a58c60', near: '#c0b184', fields: ['#c9b257', '#9aa845', '#d6be62', '#86a04a', '#b59a58'] },
        L: { p: [[7, 0], [30, 0]], n: 3, nf: 0.006, n0: 40 }, R: { p: [[7, 0], [30, -1]], n: 2, nf: 0.006, n0: 40 },
        rows: [wR('vine', 8, [-9.4, -12.6, -15.8, -19, -22.2, -25.4, -28.6, -31.8, -35, -38.2]), wR('oak', 21, [118], { jit: 7, s: [0.7, 1.1] }), wR('bush', 13, [112], { jit: 6, s: [1.1, 1.8] })],
        scatter: [wS('grass', 34, 4.4, 8.4), wS('poppy', 14, 4.6, 8.4), wS('grassDry', 20, 5, 15, { side: 1 }), wS('wheat', 60, 9, 34, { side: 1 }), wS('hay', 1.6, 16, 90, { side: 1 }), wS('cypress', 1.1, 46, 240, { side: -1 }), wS('olive', 2, 46, 220, { side: -1 }), wS('podere', 0.14, 80, 220, { side: -1, gap: 26 }), wS('oak', 0.8, 30, 100, { side: 1 })],
      },
      wald: {
        g: { a: '#6f8f3e', b: '#9aa650', rock: '#a58c60', near: '#b8ab80' },
        L: { p: [[7, 0], [30, 0]], n: 4, nf: 0.006, n0: 40 }, R: { p: [[7, 0], [12, -1.2], [40, -2]], n: 3, nf: 0.008, n0: 20 },
        rows: [wR('vine', 8, [-9.4, -12.6, -15.8, -19, -22.2, -25.4, -28.6, -31.8, -35])],
        scatter: [wS('oak', 13, 11, 70, { side: 1, s: [0.85, 1.35] }), wS('bush', 11, 8, 40, { side: 1, s: [0.9, 1.6] }), wS('grass', 34, 4.4, 9), wS('poppy', 7, 4.6, 8, { side: -1 }), wS('cypress', 0.8, 46, 220, { side: -1 }), wS('olive', 2, 46, 200, { side: -1 }), wS('podere', 0.16, 90, 220, { side: -1, gap: 26 })],
      },
      hang: {
        g: { a: '#7d983c', b: '#bdb052', rock: '#a58c60', near: '#c2b07f', fields: ['#c9b257', '#9aa845', '#d6be62', '#8fa04a'] },
        L: { p: [[7, 0], [30, 0]], n: 5, nf: 0.006, n0: 40 }, R: { p: [[7, 0], [30, 0]], n: 6, nf: 0.006, n0: 30 },
        rows: [wR('vine', 8, [-9.4, -12.4, -15.4, -18.4, -21.4, -24.4, -27.4, -30.4, -33.4]), wR('guardRail', 4, [5.0]), wR('cypress', 57, [-6.9], { s: [0.8, 1.05] })],
        scatter: [wS('grass', 34, 4.4, 9), wS('poppy', 18, 4.6, 8.6), wS('grassDry', 26, 5.6, 18, { side: 1 }), wS('olive', 4.5, 13, 160, { side: 1, slope: 2 }), wS('cypress', 1.7, 40, 240, { slope: 2 }), wS('umbrella', 0.5, 44, 180, { s: [0.9, 1.3], slope: 2 }), wS('podere', 0.16, 90, 230, { gap: 26, slope: 2 }), wS('bush', 3, 9, 60, { side: 1, slope: 2 })],
      },
      oliven: {
        g: { a: '#8a9a45', b: '#c4b25c', rock: '#a9946a', near: '#c4b182', fields: ['#c9ad4e', '#9aa845', '#d2bb66', '#7f9440'] },
        L: { p: [[7, 0], [12, 1]], n: 5, nf: 0.006, n0: 40 }, R: { p: [[7, 0], [12, -0.6]], n: 6, nf: 0.006, n0: 30 },
        rows: [wR('olive', 14, [-14, -23, -32, 14, 23], { jit: 1.6, s: [0.85, 1.2] }), wR('wallStone', 8, [-5.7]), wR('guardRail', 4, [5.0])],
        scatter: [wS('grassDry', 34, 4.6, 16), wS('grass', 26, 4.4, 11), wS('poppy', 10, 4.6, 12), wS('flowers', 6, 5, 12), wS('cypress', 2.2, 36, 240, { slope: 2 }), wS('oak', 2.2, 34, 200, { slope: 2 }), wS('umbrella', 0.6, 40, 180, { slope: 2 }), wS('hay', 1, 36, 120), wS('podere', 0.2, 80, 230, { gap: 26, slope: 2 })],
      },
      viale: {
        g: { a: '#7f9a46', b: '#b3b058', rock: '#a9946a', near: '#b5a98d' },
        L: { p: [[7, 0], [26, 0.6]], n: 3, nf: 0.008, n0: 40 }, R: { p: [[7, 0], [14, -0.6]], n: 4, nf: 0.008, n0: 30 },
        rows: [wR('casaB', 88, [-17], { yaw: 'road', off: 10 }), wR('casaA', 88, [-18], { yaw: 'road', off: 40 }), wR('condo', 88, [-20], { yaw: 'road', off: 68 }), wR('casaC', 124, [17], { yaw: 'road', flip: 1, off: 90 }), wR('siepe', 8, [-7.6], { yaw: 'road' }), wR('umbrella', 26, [8.2], { s: [0.75, 0.95], off: 7 }), wR('lampada', 40, [-6.0], { yaw: 'road' })],
        scatter: [wS('grass', 26, 4.6, 14, { side: 1 }), wS('bush', 4, 10, 60, { side: 1, slope: 2 }), wS('olive', 4, 22, 140, { side: 1, slope: 2 }), wS('cypress', 2, 26, 200, { slope: 2 }), wS('oak', 1.4, 30, 160, { side: 1, slope: 2 }), wS('casaC', 0.5, 42, 120, { side: -1, gap: 14, slope: 2 }), wS('casaA', 0.4, 42, 140, { side: -1, gap: 14, slope: 2 }), wS('flowersPink', 5, 8.6, 11, { side: -1 })],
      },
      vorstadt: {
        g: { a: '#86984c', b: '#b0a766', rock: '#b09a6e', near: '#b9ad95' },
        L: { p: [[7, 0], [30, 0.4]], n: 2, nf: 0.008, n0: 60 }, R: { p: [[7, 0], [30, 0]], n: 2, nf: 0.008, n0: 60 },
        rows: [wR('condo', 62, [-19], { yaw: 'road', off: 6 }), wR('casaB', 62, [-17], { yaw: 'road', off: 36 }), wR('condo', 70, [20], { yaw: 'road', flip: 1, off: 30 }), wR('casaA', 70, [18], { yaw: 'road', flip: 1, off: 60 }), wR('siepe', 8, [7.8], { yaw: 'road' }), wR('lampada', 34, [-6.0], { yaw: 'road' }), wR('umbrella', 31, [-8.8], { s: [0.7, 0.9], off: 14 })],
        scatter: [wS('grass', 14, 4.7, 7.4), wS('cypress', 2.4, 28, 130, { s: [0.7, 1] }), wS('oak', 2, 30, 120, { s: [0.7, 1] }), wS('casaC', 0.8, 44, 120, { gap: 14, slope: 2 }), wS('condo', 0.5, 46, 130, { gap: 20, slope: 2 }), wS('fanB', 1.2, 5.2, 6.2, { yaw: 'road', yj: 0.6, gap: 1.3 })],
      },
      gasse: {
        flat: 1, g: { a: '#b7a07a', b: '#cdb78f', rock: '#b8a27c', near: '#c6ae86' }, road: 'cobble',
        L: { p: [[5, 0], [18, 0], [60, 1], [300, -10]], n: 2, nf: 0.008, n0: 60 }, R: { p: [[5, 0], [18, 0], [60, -1], [300, -14]], n: 2, nf: 0.008, n0: 60 },
        rows: [...wTown(-1, 9.35, [['palB', '#d8b79c'], ['palA'], ['palC'], ['palD', '#d9d2b8'], ['palB'], ['palC', '#d4cabb'], ['palA', '#d8c2a6']]), ...wTown(1, 9.35, [['palD'], ['palA', '#d2cbb8'], ['palB'], ['palC', '#dbbfae'], ['palD', '#cfd0c0'], ['palB', '#c8c6c0']]),
          wR('bandiere', 58, [0], { yaw: 'road', off: 23 }), wR('bucato', 131, [0], { yaw: 'road', off: 47 })],
        scatter: [wS('vaso', 5, 4.35, 4.75, { s: [0.8, 1.1] }), wS('botte', 2, 4.45, 4.7), wS('fanA', 1.1, 3.8, 4.05, { yaw: 'road', yj: 0.5, gap: 1.3 }), wS('fanB', 1.4, 3.8, 4.05, { yaw: 'road', yj: 0.5, gap: 1.3 }), wS('fanC', 1.4, 3.8, 4.05, { yaw: 'road', yj: 0.5, gap: 1.3 })],
      },
      piazza: {
        flat: 1, g: { a: '#bfa981', b: '#d3bf97', rock: '#b8a27c', near: '#cbb58d' }, road: 'cobble',
        L: { p: [[5, 0], [40, 0.2], [80, 0], [300, -20]], n: 1, nf: 0.008, n0: 60 }, R: { p: [[5, 0], [40, 0.2], [80, 0], [300, -20]], n: 1, nf: 0.008, n0: 60 },
        rows: [...wTown(1, 24, [['palA'], ['palA', '#d8c2a6'], ['palC']]), wR('lampione', 19, [-6.6, 6.6], { yaw: 'road' })],
        scatter: [wS('cafe', 8, 10, 15, { side: 1, gap: 3.4 }), wS('fanA', 12, 4.3, 6, { yaw: 'road', yj: 0.4, gap: 1.0 }), wS('fanB', 12, 4.3, 6, { yaw: 'road', yj: 0.4, gap: 1.0 }), wS('fanC', 12, 4.3, 6, { yaw: 'road', yj: 0.4, gap: 1.0 }), wS('vaso', 5, 7.2, 9)],
      },
    },
    marks: [
      wL(0.94, 'cantina', -44, { yaw: 'road', clear: 15 }), wL(1.18, 'casaB', 20, { yaw: 'road' }), wL(1.42, 'casaC', 26, { yaw: 'road' }), wL(1.56, 'casaA', 15, { yaw: 'road' }), wL(1.94, 'podere', 32, { yaw: 'road' }),
      wL(2.76, 'podere', -36, { yaw: 'road', clear: 22 }), wL(2.96, 'podere', 44, { yaw: 'road' }), wL(3.0, 'casaA', 24, { yaw: 'road' }), wL(4.0, 'podere', -26, { yaw: 'road', clear: 22 }), wL(4.06, 'podere', 100, { yaw: 'road' }), wL(4.26, 'casaB', -17, { yaw: 'road', clear: 12 }), wL(4.7, 'casaC', 30, { yaw: 'road', clear: 12 }),
      wL(5.115, 'chiesetta', 25, { yaw: 'road', clear: 34 }), wL(5.81, 'condo', 34, { yaw: 'road', s: 1.3, clear: 18 }), wL(6.169, 'agnese', -20, { yaw: 'road', clear: 48 }),
      wL(6.37, 'portaPrato', 0, { yaw: 'road', clear: 13 }), wL(6.445, 'marzocco', -4.5, { yaw: 'road' }), wL(6.575, 'pulcinella', -8.0, { yaw: 'road', clear: 6 }), wL(6.578, 'agostino', 12.5, { yaw: 'road', clear: 13 }), wL(6.692, 'gateTown', 0, { yaw: 'road' }),
      wL(7.2187, 'duomo', -33, { yaw: 'road', ds: -26, clear: 22 }), wL(7.2187, 'comunale', -24.5, { yaw: 'road', ds: 16, clear: 20 }), wL(7.2187, 'pozzo', 9.4, { yaw: 'road', ds: 26 }), wL(7.2187, 'tarugi', 0, { yaw: 'front', ds: 48 }),
    ],
    actors: [{ kind: 'pass', geo: 'ape', at: 0.35 }, { kind: 'pass', geo: 'vespa', at: 1.7 }, { kind: 'pass', geo: 'vespa', at: 3.05 }, { kind: 'pass', geo: 'ape', at: 4.1 }, { kind: 'pass', geo: 'vespa', at: 5.3 }, { kind: 'bells', at: 6.12 }, { kind: 'botti', at: 6.42 }, { kind: 'bells', at: 6.56 }, { kind: 'bells', at: 7.19 },
      { kind: 'birds', geo: 'swallows', at: 0.7 }, { kind: 'birds', geo: 'swallows', at: 2.2 }, { kind: 'birds', geo: 'swallows', at: 3.4 }, { kind: 'birds', geo: 'swallows', at: 4.5 }, { kind: 'birds', geo: 'swallows', at: 5.6 }],
  },
};

// Zweite echte Strecke (über das Spital, Nottola und Caggiole): nur Ersatz, falls die vermessene Landschaft fehlt. Ab Viale Calamandrei gleich wie oben, 272 m später.
WORLD_SCENES['welt-caggiole'] = (() => {
  const S = WORLD_SCENES['welt-gracciano']; const B = S.biomes; const late = (a) => a.filter((m) => m.at >= 4.79).map((m) => ({ ...m, at: m.at + 0.272 }));
  return {
    ...S, sky: S.sky, weather: [{ from: 0, to: 6.1, kind: 'pollen', k: 0.7 }, { from: 7.42, to: 7.6, kind: 'confetti' }],
    biomes: { ...B, ospedale: { ...B.viale, rows: B.ebene.rows }, nottola: B.dorf, caggiole: B.oliven },
    marks: [wL(1.45, 'condo', -60, { yaw: 'road', s: 1.5, clear: 20 }), wL(2.45, 'podere', 30, { yaw: 'road' }), wL(3.5, 'podere', 34, { yaw: 'road' }), ...late(S.marks)],
    actors: [{ kind: 'pass', geo: 'ape', at: 0.8 }, { kind: 'pass', geo: 'vespa', at: 2.6 }, { kind: 'pass', geo: 'ape', at: 4.0 }, { kind: 'birds', geo: 'swallows', at: 1.1 }, { kind: 'birds', geo: 'swallows', at: 3.2 }, ...late(S.actors)],
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { WORLD_SCENES };
