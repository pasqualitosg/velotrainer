/* Velotrainer – 3D-Ansicht der echten Strecken in wahren Koordinaten.
   Gelände, Luftbild, Hausumrisse, Dächer, Bäume und Rebzeilen kommen aus vermessenen Daten (Ordner geo/, siehe CLAUDE.md).
   Achsen: x = Osten, y = Höhe über Meer, z = −Norden; 1 Einheit = 1 Meter. Gleiche Schnittstelle wie createWorldView. */
'use strict';

const GEO_TILE = 128;
const GEO_DATA_VERSION = 2;   // erhöhen, wenn sich Dateien in geo/ ändern
const GEO_QUALITY = { // px = Bildpunkte auf dem Bildschirm, start = Anteil davon, der pro Bild gerechnet wird (Rest aus den Bildern davor)
  maximal: { dpr: 3, px: 8.4e6, taa: 1, start: 0.67, msaa: 4, shadow: 4096, shR: 52, shFar: 3072, shFarR: 300, mid: 4096, trees: [75, 75], vines: [60, 480], grass: 7, grassR: 62, near: 330, npc: 3, walk: 9 },
  hoch: { dpr: 2, px: 3.8e6, taa: 1, start: 0.67, msaa: 4, shadow: 2048, shR: 46, shFar: 2048, shFarR: 280, mid: 4096, trees: [62, 62], vines: [46, 420], grass: 5.5, grassR: 52, near: 300, npc: 3, walk: 8 },
  mittel: { dpr: 1.5, px: 2.1e6, taa: 1, start: 0.6, msaa: 4, shadow: 1536, shR: 38, shFar: 1536, shFarR: 220, mid: 2048, trees: [42, 42], vines: [30, 280], grass: 3.4, grassR: 34, near: 230, npc: 2, walk: 5 },
  sparsam: { dpr: 1, px: 0.8e6, msaa: 0, shadow: 0, shR: 40, shFar: 0, shFarR: 0, mid: 2048, trees: [7, 26], vines: [16, 180], grass: 1.6, grassR: 18, near: 170, npc: 1 },
};

const GEO_WAYS = typeof GEO_ROUTES === 'object' ? GEO_ROUTES : require('./georoutes.js').GEO_ROUTES;   // unter Node (Tests)
// --- Daten laden -------------------------------------------------------------------------
function geoImage(url) {
  return new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(new Error(`Bild fehlt: ${url}`)); i.src = url; });
}
function geoHeights(img, w, h, base, step) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h).data; const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = base + (d[i * 4] * 256 + d[i * 4 + 1]) * step;
  return out;
}
// Eine Strecke kann auf den Daten einer anderen aufbauen (base in georoutes.js): gleiche Landschaft, dazu eigene Strasse, Häuser, Pflanzen und scharfe Luftbilder
function geoVeg(bufs) { // Bäume und Reben, aus mehreren Dateien zusammengesetzt
  const P = bufs.map((b) => { const n = new DataView(b); const nt = n.getUint32(0, true); const nv = n.getUint32(4, true); let o = 8; const t = [new Int16Array(b, o, nt), new Int16Array(b, o + nt * 2, nt), new Uint8Array(b, o + nt * 4, nt * 5)]; o += nt * 9; if (o % 2) o++; return { nt, nv, t, v: [new Int16Array(b, o, nv), new Int16Array(b, o + nv * 2, nv), new Uint8Array(b, o + nv * 4, nv * 2)] }; });
  const join = (k, i) => { const L = P.map((p) => p[k][i]); if (L.length === 1) return L[0]; const R = new L[0].constructor(L.reduce((s, a) => s + a.length, 0)); let o = 0; for (const a of L) { R.set(a, o); o += a.length; } return R; }; const sum = (k) => P.reduce((s, p) => s + p[k], 0);
  return { trees: { n: sum('nt'), x: join('t', 0), y: join('t', 1), d: join('t', 2) }, vines: { n: sum('nv'), x: join('v', 0), y: join('v', 1), d: join('v', 2) } };
}
function geoWoods(b) { const n = new DataView(b).getUint32(0, true); return { n, x: new Int16Array(b, 4, n), y: new Int16Array(b, 4 + n * 2, n), d: new Uint8Array(b, 4 + n * 4, n * 4) }; }
async function loadGeoData(name, version, quality) {
  const base = (GEO_WAYS[name] || {}).base; const own = `./geo/${name}/`; const dir = base ? `./geo/${base}/` : own; const v = `?v=${version}`; const dirs = base ? [dir, own] : [dir];
  const need = (u, k) => fetch(u).then((r) => { if (!r.ok) throw new Error('Streckendaten fehlen'); return r[k](); });
  const nat = loadGeoNature(quality); nat.catch(() => {}); const [datas, vegs, woods, dem, far, w10, w30, ...mid] = await Promise.all([
    Promise.all(dirs.map((d) => need(`${d}data.json${v}`, 'json'))), Promise.all(dirs.map((d) => need(`${d}veg.bin${v}`, 'arrayBuffer'))), need(`${own}woods.bin${v}`, 'arrayBuffer'),
    geoImage(`${dir}dem.png${v}`), geoImage(`${dir}far.png${v}`), geoImage(`${dir}weit10.jpg${v}`), geoImage(`${dir}weit30.jpg${v}`),
    ...[0, 1].flatMap((i) => [0, 1].map((j) => geoImage(`${dir}m_${i}_${j}.jpg${v}`))),
  ]);
  const data = geoMerge(datas, dirs); const { trees, vines } = geoVeg(vegs);
  return { name, data, v, trees, vines, woods: geoWoods(woods), mid, wide: [w10, w30], nature: await nat, dem: geoHeights(dem, data.dem.w, data.dem.h, data.dem.base, data.dem.step), far: geoHeights(far, data.far.w, data.far.h, 0, 0.1) };
}
function geoMerge(datas, dirs) { // Grunddaten + eigene Strecke: Häuser der Grunddaten zuerst (ihre Nummern gelten in geotown.js), eigene Kacheln ersetzen gleiche
  const [A, B] = datas; const tile = (D, d) => D.tiles.map(([i, j]) => [i, j, d]); if (!B) return { ...A, tiles: tile(A, dirs[0]) };
  const mine = tile(B, dirs[1]); const has = new Set(mine.map(([i, j]) => `${i},${j}`)); const off = new Set(B.off || []);
  return { ...A, ...B, baseRoad: A.road, bld: A.bld.map((b, i) => (off.has(i) ? [9, ...b.slice(1)] : b)).concat(B.bld), walls: [...(A.walls || []), ...(B.walls || [])], tiles: [...mine, ...tile(A, dirs[0]).filter(([i, j]) => !has.has(`${i},${j}`))] };
}

// --- Gelände und Strasse (reine Rechnung) ---------------------------------------------------
// Piazza Grande: ebene, leicht geneigte Fläche; das 10-m-Höhenmodell ist dort von den Häusern verfälscht
const GEO_SLAB = `vec4 slab(vec2 p,float rh){ float r=floor(p.y/rh); float o=h21(vec2(r,1.7)); float w=rh*(1.15+1.35*o); float q=p.x/w+o*9.0; vec2 f=vec2(fract(q)*w,fract(p.y/rh)*rh); vec2 e=vec2(min(f.x,w-f.x),min(f.y,rh-f.y)); vec2 sg=vec2(f.x<w*0.5?-1.0:1.0,f.y<rh*0.5?-1.0:1.0); float k=h21(vec2(floor(q),r)); return vec4(min(e.x,e.y),k,e.x<e.y?sg.x:0.0,e.x<e.y?0.0:sg.y); }`;
const GEO_SQUARE = { montepulciano: { p: [[311, 856.5], [315, 850], [348, 838.5], [356.5, 841], [359.5, 852], [364, 866], [350, 874.5], [351, 889.5], [331, 895], [320, 882.5]], rot: [[321, 858], [341, 851.5], [350.5, 861], [353, 869], [345.5, 876.5], [326, 879.5]], at: [[362.3, 852, 598.95], [365.6, 859.3, 599.8], [362.4, 871.1, 601.25], [354.7, 873, 601.65], [346.9, 874.8, 601.9], [317, 870, 603.4], [331, 841, 602.9], [336, 893, 601.9]] } };
// Offene Hallen am Corso: der Boden dahinter bleibt auf Strassenhöhe [von, bis, Seite (1 links, −1 rechts), Tiefe in m]
const GEO_SINK = { montepulciano: [[6694, 6713, -1, 7]] };
function createGeoGround(geo) {
  const { data } = geo; const D = data.dem; const F = data.far; const R = data.road; const N = R.x.length; const ST = 2;
  const rx = Float64Array.from(R.x, (v) => v / 100); const rn = Float64Array.from(R.y, (v) => v / 100); const rh = Float64Array.from(R.h, (v) => v / 100);
  const length = data.length; const S0 = data.start || 0; const TOWN = data.town || 6375; const bridge = data.bridge || [5948, 6047]; const W = GEO_WAYS[geo.name] || GEO_WAYS.montepulciano; const PLACE = W.town;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const cub = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  function grid(A, w, h, cx, cy) {
    const x = Math.min(w - 1.001, Math.max(0, cx)); const y = Math.min(h - 1.001, Math.max(0, cy)); const i = Math.floor(x); const j = Math.floor(y); const fx = x - i; const fy = y - j;
    const g = (a, b) => A[Math.min(h - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))]; const r = (b) => cub(g(i - 1, b), g(i, b), g(i + 1, b), g(i + 2, b), fx);
    return cub(r(j - 1), r(j), r(j + 1), r(j + 2), fy);
  }
  const farH = (e, n) => grid(geo.far, F.w, F.h, (e - F.x0) / F.px - 0.5, (F.y1 - n) / F.px - 0.5);
  function demH(e, n) {
    const x1 = D.x0 + D.w * D.px; const y0 = D.y1 - D.h * D.px; const m = Math.min(e - D.x0, x1 - e, n - y0, D.y1 - n);
    if (m <= 0) return farH(e, n);
    const h = grid(geo.dem, D.w, D.h, (e - D.x0) / D.px - 0.5, (D.y1 - n) / D.px - 0.5);
    return m > 400 ? h : h + (farH(e, n) - h) * (1 - sm(0, 400, m));
  }
  // Breite der Fahrbahn nach links / rechts
  const WB = W.width; const kind = (s) => { let k = W.kind[0][1]; for (const [a, b] of W.kind) if (s >= a) k = b; return k; };
  function wBase(s) { for (let i = 1; i < WB.length; i++) if (s < WB[i][0]) { const [a, b] = [WB[i - 1], WB[i]]; return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]); } return 4.4; }
  function clear(s, left) { const i = Math.min(N - 1, Math.max(0, Math.round((s - S0) / ST))); return (left ? R.wl : R.wr)[i] / 10; }
  const half = (s, left) => { if (s < TOWN - 25) return wBase(s); if (left && s > length - 48 && s < length - 12) return Math.min(3.2, clear(s, left) + 0.25); const c = Math.max(Math.min(9, clear(s, left) + 0.25), 6.4 * sm(TOWN - 20, TOWN - 10, s) * (1 - sm(TOWN + 7, TOWN + 11, s))); return c + (wBase(s) - c) * (1 - sm(TOWN - 25, TOWN + 3, s)); };
  function at(s) {
    const q = (Math.min(length - 0.01, Math.max(S0, s)) - S0) / ST; const i = Math.min(N - 2, Math.floor(q)); const f = Math.min(1.5, q - i); const g = (A, k) => A[Math.min(N - 1, Math.max(0, k))];
    const e = cub(g(rx, i - 1), g(rx, i), g(rx, i + 1), g(rx, i + 2), f); const n = cub(g(rn, i - 1), g(rn, i), g(rn, i + 1), g(rn, i + 2), f); const h = cub(g(rh, i - 1), g(rh, i), g(rh, i + 1), g(rh, i + 2), f);
    const a = Math.max(0, i - 1); const b = Math.min(N - 1, i + 2); let te = (rx[Math.min(N - 1, i + 1)] - rx[Math.max(0, i - 1)]) * (1 - f) + (rx[b] - rx[Math.max(0, i)]) * f; let tn = (rn[Math.min(N - 1, i + 1)] - rn[Math.max(0, i - 1)]) * (1 - f) + (rn[b] - rn[Math.max(0, i)]) * f; void a;
    const l = Math.hypot(te, tn) || 1; te /= l; tn /= l;
    return { e, n, h, te, tn, yaw: Math.atan2(-te, tn), slope: (g(rh, i + 1) - g(rh, i - 1)) / (2 * ST) };
  }
  const SINK = GEO_SINK[PLACE] || []; const deep = (s, left) => { for (const [a, b, side, m] of SINK) if (s > a && s < b && (side > 0) === left) return m; return 0; };
  const hash = new Map(); const key = (a, b) => a * 4096 + b;
  for (let i = 0; i < N; i++) { const k = key(Math.floor(rx[i] / 16) + 1000, Math.floor(rn[i] / 16) + 1000); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(i); }
  function nearRoad(e, n) {   // nächster Punkt der Strasse im Umkreis von rund 20 m
    const a = Math.floor(e / 16) + 1000; const b = Math.floor(n / 16) + 1000; let best = 1e9; let bi = -1;
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const l = hash.get(key(a + p, b + q)); if (l) for (const i of l) { const d = (rx[i] - e) ** 2 + (rn[i] - n) ** 2; if (d < best) { best = d; bi = i; } } }
    if (bi < 0) return null;
    const j = Math.min(N - 2, Math.max(1, bi)); let te = rx[j + 1] - rx[j - 1]; let tn = rn[j + 1] - rn[j - 1]; const L = Math.hypot(te, tn); te /= L; tn /= L; const dx = e - rx[bi]; const dn = n - rn[bi]; const t = dx * te + dn * tn; const l = -dx * tn + dn * te;
    return { s: S0 + bi * ST + t, l, d: Math.sqrt(best), h: rh[bi] + (t * (rh[j + 1] - rh[j - 1])) / (2 * ST) };
  }
  const SQ = GEO_SQUARE[PLACE] ? (() => { // Ausgleichsebene durch bekannte Höhen, am Rand weich ins Gelände
    const S = GEO_SQUARE[PLACE]; const O = data.origin; const rel = ([e, n]) => [726000 + e - O[0], 4774000 + n - O[1]]; const P = S.p.map(rel); const A = S.at.map((q) => [...rel(q), q[2]]); const m = [0, 1, 2].map((k) => A.reduce((s, q) => s + q[k], 0) / A.length); let xx = 0; let xy = 0; let yy = 0; let xz = 0; let yz = 0; for (const q of A) { const x = q[0] - m[0]; const y = q[1] - m[1]; const z = q[2] - m[2]; xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; } const D1 = xx * yy - xy * xy; const bx = (xz * yy - yz * xy) / D1; const by = (yz * xx - xz * xy) / D1;
    // Rest zu den bekannten Höhen und zur Strasse weich dazurechnen: der Platz fällt im Osten zur Gasse hin ab
    const pl = (e, n) => m[2] + bx * (e - m[0]) + by * (n - m[1]); const X = A.map((q) => [q[0], q[1], q[2] - pl(q[0], q[1]), 1]); for (let i = Math.floor((length - 78 - S0) / ST); i < N; i += 2) X.push([rx[i], rn[i], rh[i] - pl(rx[i], rn[i]), 0.8]);
    const hs = (e, n) => { let s = 0; let w = 0.02; for (const q of X) { const k = q[3] * Math.exp(-((q[0] - e) ** 2 + (q[1] - n) ** 2) / 60); s += q[2] * k; w += k; } return pl(e, n) + s / w; };
    return { m, h: hs, d: (e, n) => { let ins = false; let b = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [x, y] = P[i]; const [u, v] = P[j]; if (y > n !== v > n && e < ((u - x) * (n - y)) / (v - y) + x) ins = !ins; const t = Math.min(1, Math.max(0, ((e - x) * (u - x) + (n - y) * (v - y)) / ((u - x) ** 2 + (v - y) ** 2))); b = Math.min(b, Math.hypot(e - x - t * (u - x), n - y - t * (v - y))); } return ins ? 0 : b; } }; })() : null;
  function base(e, n) { const h = demH(e, n); if (!SQ || Math.abs(e - SQ.m[0]) > 60 || Math.abs(n - SQ.m[1]) > 60) return h; const k = 1 - sm(1, 9, SQ.d(e, n)); return k > 0 ? h + (SQ.h(e, n) - h) * k : h; }
  function legs(e, n, d0) { // zwischen zwei Ästen der Strasse (Kehre an der Piazza) weich vom einen zum anderen
    const a = Math.floor(e / 16) + 1000; const b = Math.floor(n / 16) + 1000; let s = 0; let w = 0; for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const l = hash.get(key(a + p, b + q)); if (l) for (const i of l) { const d = (rx[i] - e) ** 2 + (rn[i] - n) ** 2 - d0 * d0; if (d < 130) { const k = Math.exp(-d / 24); s += rh[i] * k; w += k; } } } return s / w;
  }
  function height(e, n) {
    const h = base(e, n); const q = nearRoad(e, n); if (!q || (q.s > bridge[0] && q.s < bridge[1])) return h;
    const d = Math.abs(q.l) < q.d * 0.7 ? q.d : Math.abs(q.l); const w = half(q.s, q.l > 0) + (q.s < TOWN ? 1.4 : 0.6) + (q.s > 6270 && q.s < TOWN + 4 ? (q.l > 0 ? 9 : 2.4) : 0) + (q.s > TOWN ? deep(q.s, q.l > 0) : 0); const k = sm(w, w + (q.s < TOWN ? 9 : 5), d);
    const hw = half(q.s, q.l > 0); const dip = 0.07 + 0.38 * (1 - sm(hw - 1.7, hw - 0.1, d)); const rh = SQ && k < 1 && Math.abs(e - SQ.m[0]) < 60 && Math.abs(n - SQ.m[1]) < 60 ? legs(e, n, q.d) : q.h; return (rh - dip) * (1 - k) + h * k;
  }
  // Nebenstrassen: geglättete Linien mit Punkten je 2 m, dazu Suche «liegt dort Belag?»
  const sides = []; { const O = data.origin; const add = (w, k, P) => { const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const T = L[L.length - 1]; const n = Math.max(2, Math.round(T / 2)); const q = []; let i = 0; for (let a = 0; a <= n; a++) { const s = (T * a) / n; while (i < P.length - 2 && L[i + 1] < s) i++; const f = (s - L[i]) / (L[i + 1] - L[i] || 1); const g = (b, c) => P[Math.min(P.length - 1, Math.max(0, b))][c]; q.push([cub(g(i - 1, 0), g(i, 0), g(i + 1, 0), g(i + 2, 0), f), cub(g(i - 1, 1), g(i, 1), g(i + 1, 1), g(i + 2, 1), f)]); } sides.push({ w, k, q, n }); };
    for (const [w, k, p] of W.side || []) add(w, k, p.map(([e, m]) => [728000 + e - O[0], 4777000 + m - O[1]])); const B = data.baseRoad; for (const [a, b, w, k] of B ? W.old || [] : []) { const p = []; for (let i = Math.round(a / 2); i <= b / 2 && i < B.x.length; i += 4) p.push([B.x[i] / 100, B.y[i] / 100]); add(w, k, p); } }
  const sideHash = new Map(); sides.forEach((S) => { for (const p of S.q) { const k = key(Math.floor(p[0] / 16) + 1000, Math.floor(p[1] / 16) + 1000); if (!sideHash.has(k)) sideHash.set(k, []); sideHash.get(k).push([p[0], p[1], S.w]); } });
  function onSide(e, n, m = 0) { if (!sides.length) return false; const a = Math.floor(e / 16) + 1000; const b = Math.floor(n / 16) + 1000; for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (const c of sideHash.get(key(a + p, b + q)) || []) if ((c[0] - e) ** 2 + (c[1] - n) ** 2 < (c[2] + m) ** 2) return true; return false; }
  return { sides, onSide, at, height, demH, farH, nearRoad, half, clear, kind, way: W, place: PLACE, S0, length, N, ST, rx, rn, rh, TOWN, bridge, sm };
}

// --- Schattierung ---------------------------------------------------------------------------
const GEO_GROUND = `varying vec3 vT; uniform sampler2D uMid; uniform vec4 uMidR; uniform sampler2D uNear; uniform float uNk;
vec3 groundCol(vec2 w,float bi){ bi+=uBias; vec3 c=texture2D(uMid,vec2((w.x-uMidR.x)*uMidR.z,(-w.y-uMidR.y)*uMidR.z),bi*0.35).rgb; if(uNk>0.0) c=mix(c,texture2D(uNear,vT.xy,bi).rgb,uNk*min(vT.z,1.0)); return c; }`;
const GEO_SOIL = `
float D=length(vW-cameraPosition); float near=1.0-smoothstep(12.0,95.0,D); vec2 p=vW.xz; vec3 g=groundCol(p,2.8*(1.0-smoothstep(5.0,26.0,D))); float mx=max(g.r,max(g.g,g.b)); float mn=min(g.r,min(g.g,g.b)); float sat=(mx-mn)/max(mx,0.01);
float gr=smoothstep(-0.02,0.06,(g.g-g.r)/max(mx,0.05)); float grey=1.0-smoothstep(0.10,0.24,sat); vec4 n1=texture2D(uNoise,p*0.83); vec4 n2=texture2D(uNoise,p*0.17); float ve=clamp(vT.z-1.0,0.0,1.0); ve=smoothstep(0.12,0.75,ve+0.55*(n1.g-0.5)+0.3*(n2.b-0.5));
vec3 vg=mix(vec3(0.33,0.275,0.175),vec3(0.155,0.175,0.07),smoothstep(0.35,0.68,n2.g+0.25*(n1.r-0.5))); g=mix(g,vg,ve*0.85); gr=mix(gr,0.45,ve); grey*=1.0-ve;
g*=mix(vec3(1.0),mix(vec3(1.08,1.0,0.84),vec3(0.90,1.05,0.80),n2.r),0.45*near*(1.0-grey)); g*=0.90+0.20*texture2D(uNoise,p*0.021).g;
if(near>0.0){ vec2 q=mat2(0.83,0.56,-0.56,0.83)*p; vec3 a=st3(p/3.1,11.0); vec3 b=st3(q/2.2,8.0); b=mix(vec3(dot(b,vec3(0.3,0.6,0.1))),b,0.28); vec3 k=st3(p/2.3,7.0); vec3 de=mix(mix(a,b,gr),k,grey); de*=mix(vec3(1.0),st3(q/9.3,11.0),0.55); g*=mix(vec3(1.0),de,near); vec2 nn=mix(mix(stN(p/3.1,11.0),stN(q/2.2,8.0),gr),stN(p/2.3,7.0),grey); gN=normalize(gN+vec3(nn.x,0.0,nn.y)*0.9*near); gAO=mix(1.0,0.86,gr*near); }
g=mix(g,vec3(dot(g,vec3(0.3,0.6,0.1)))*vec3(0.90,0.84,0.72),grey*0.8); g.g=min(g.g,g.r*1.22+0.004); g.b=max(g.b,g.g*0.34); diffuseColor.rgb=g*uGk;`;

const GEO_ROAD = `
varying vec4 vR; varying vec3 vD2; uniform float uTown; uniform vec2 uZeb[8];
float bx(float x,float a,float b){ float w=fwidth(x)*0.75+0.0005; return smoothstep(a-w,a+w,x)*(1.0-smoothstep(b-w,b+w,x)); }
${GEO_SLAB}
vec3 roadCol(){
  float l=vR.x,s=vR.y,wl=vR.z,wr=vR.w; vec2 p=vec2(l,s); vec2 x=vW.xz; float w=l>0.0?wl:wr; float a=abs(l); float D=length(vW-cameraPosition); vec4 n=texture2D(uNoise,p*0.05); vec4 n2=texture2D(uNoise,p*0.41); vec4 n3=texture2D(uNoise,p*1.9); vec3 lat=vec3(-vD2.y,0.0,-vD2.x); vec3 lon=vec3(vD2.x,0.0,-vD2.y);
  if(s>uTown-90.0){ // Pietra serena: grosse, unregelmässige Platten quer zur Gasse, dunkel graubraun, enge Fugen
    float fd=1.0-smoothstep(12.0,60.0,D); vec2 pp=vec2(p.x,p.y+p.x*0.085*sin(floor(p.y/23.0)*2.1+0.6)+0.13*sin(p.y*0.9)+0.012*sin(p.x*3.1+p.y*2.0)); if(s>uTown+772.0&&s<uTown+900.0){ pp=mat2(0.94,-0.34,0.34,0.94)*x; lat=vec3(0.94,0.0,0.34); lon=vec3(-0.34,0.0,0.94); } vec4 S=slab(pp,0.50); vec4 n5=texture2D(uNoise,x*0.55+S.y); vec3 t=st3(x/2.1+S.y*7.0,6.0); vec3 c=mix(vec3(0.165,0.153,0.138),vec3(0.262,0.243,0.215),0.15+0.7*S.y)*mix(vec3(1.0),t,0.85); c*=0.86+0.28*n5.g; float jw=0.004+0.007*n3.r; float jo=1.0-smoothstep(jw,jw+0.010,S.x); c=mix(c,mix(vec3(0.095,0.088,0.076),vec3(0.20,0.185,0.155),smoothstep(0.45,0.7,n2.g)),jo*mix(0.25,0.75,fd));
    vec2 nn=stN(x/2.1+S.y*7.0,6.0); vec2 nm=stN(x/0.9+S.y*3.0,6.0); float hb=sin(p.y*150.0+6.0*n3.g)*step(S.y,0.22)*(1.0-smoothstep(4.0,11.0,D)); gN=normalize(gN+vec3(nn.x,0.0,nn.y)*0.55+vec3(nm.x,0.0,nm.y)*0.30*fd+(lat*S.z+lon*S.w)*0.34*(1.0-smoothstep(0.004,0.045,S.x))*fd+(lat*(S.y-0.5)+lon*(fract(S.y*7.0)-0.5))*0.05+lon*hb*0.16); float pol=exp(-pow((a-w*0.42)/0.7,2.0)); gGloss=(0.22+0.16*pol+0.10*n5.r)*(1.0-jo); c*=1.0-0.07*pol; gAO=1.0-0.35*jo;
    gWarm=0.35;
    float dk=floor(s/21.0); vec2 mc=p-vec2((h21(vec2(dk,2.0))-0.5)*w*0.9,(dk+0.5)*21.0); if(h21(vec2(dk,5.0))>0.35&&s>uTown){ float mm=max(abs(mc.x)-0.34,abs(mc.y)-0.34); float mi=1.0-smoothstep(-0.006,0.006,mm); vec3 ir=vec3(0.085,0.075,0.066)*(0.7+0.5*n5.g)*(1.0-0.35*max(bx(fract(mc.x/0.085),0.4,0.6),bx(fract(mc.y/0.085),0.4,0.6))); c=mix(c,ir,mi); gGloss=mix(gGloss,0.45,mi); c*=1.0-0.55*(1.0-smoothstep(0.006,0.02,abs(mm))); }
    float gk=floor(s/29.0); vec2 gc=vec2(a-(w-0.55),s-(gk+0.5)*29.0); if(s>uTown){ float gm=max(abs(gc.x)-0.17,abs(gc.y)-0.30); float gi=1.0-smoothstep(-0.006,0.006,gm); vec3 gr=mix(vec3(0.012),vec3(0.080,0.072,0.064),bx(fract(gc.y/0.06),0.35,0.95)); c=mix(c,gr,gi); gGloss=mix(gGloss,0.4,gi); }
    if(s<uTown-3.0){ vec3 b=vec3(0.205,0.205,0.20)*st3(x/1.6,5.0); float k=smoothstep(uTown-8.0,uTown-3.0,s); c=mix(b,c,k); gGloss*=k; } return c*(0.80+0.36*n.r)*(0.92+0.16*n2.b); }
  float k=floor(vD2.z+0.5); vec3 c=k==8.0?vec3(0.205,0.206,0.212):k==7.0?vec3(0.40,0.365,0.30):k==6.0?vec3(0.215,0.214,0.212):k==4.0?vec3(0.205,0.206,0.212):k==5.0?vec3(0.245,0.241,0.230):k==1.0?vec3(0.27,0.262,0.245):k==2.0?vec3(0.135,0.137,0.142):k==3.0?vec3(0.195,0.196,0.195):vec3(0.215,0.212,0.205);
  vec3 g1=st3(x/1.55,5.0); vec3 g2=st3(mat2(0.6,0.8,-0.8,0.6)*x/2.6,5.0); c*=mix(g1,g2,0.4); vec2 nn=mix(stN(x/1.55,5.0),stN(x/2.6,5.0),0.4); gN=normalize(gN+vec3(nn.x,0.0,nn.y)*0.9); c*=0.80+0.30*n.r+0.12*n2.g; gGloss=0.16;
  float tr=exp(-pow((a-w*0.47)/0.42,2.0)); c*=1.0-0.12*tr; gGloss+=0.08*tr;                                        // Fahrspuren
  float ph=floor(s/19.0); float pr=h21(vec2(ph,k)); if(pr>0.66){ vec2 pc=vec2((pr-0.77)*w*3.0,(ph+0.5)*19.0+(fract(pr*91.0)-0.5)*7.0); vec2 ps=vec2(0.35+fract(pr*37.0)*0.9,0.6+fract(pr*53.0)*3.6); vec2 d=abs(p-pc)-ps; float m=max(d.x,d.y); float in1=1.0-smoothstep(-0.01,0.01,m); float rim=1.0-smoothstep(0.012,0.04,abs(m)); c=mix(c,c*(fract(pr*71.0)<0.6?0.80:1.12),in1*0.8); c*=1.0-0.10*rim*(1.0-smoothstep(10.0,28.0,D)); }   // Flicke
  float cr=abs(texture2D(uNoise,p*0.045+0.3).g-0.5); float cw=0.0022+fwidth(p.x)*0.010; float cm=smoothstep(0.42,0.58,n.a)*(1.0-smoothstep(18.0,45.0,D)); c*=1.0-0.42*(1.0-smoothstep(0.0,cw*1.8,cr))*cm; float cr2=abs(texture2D(uNoise,p.yx*vec2(0.06,0.035)+0.7).r-0.5); c*=1.0-0.35*(1.0-smoothstep(0.0,cw*1.5,cr2))*cm*step(k,1.5);   // Risse
  float wear=smoothstep(0.20,0.55,n2.b+0.35*n2.r)*smoothstep(0.5,1.15,g1.g+0.35); vec3 wh=vec3(0.60,0.60,0.57);
  float e=0.0; if(k==2.0||k==4.0) e=bx(a,w-0.42,w-0.28)*(0.55+0.45*wear)+bx(a,0.0,0.065)*bx(mod(s,7.5),0.0,3.0)*(0.7+0.3*wear); if(k==8.0) e=(l<0.0?bx(a,w-0.42,w-0.28)*(0.55+0.45*wear):bx(a,w-0.30,w-0.14)*bx(mod(s,4.0),0.0,2.2)*0.8)+bx(a,0.0,0.065)*bx(mod(s,7.5),0.0,3.0)*(0.7+0.3*wear); if(k==5.0) e=bx(a,w-0.36,w-0.24)*0.75*wear; if(k==0.0) e=bx(a,w-0.34,w-0.23)*0.65*wear; if(k==3.0) e=bx(a,0.0,0.065)*bx(mod(s,7.5),0.0,4.5)*(0.65+0.35*wear)+bx(a,w-0.35,w-0.23)*0.55*wear;
  { float z=0.0; for(int i=0;i<8;i++) z+=bx(s,uZeb[i].x,uZeb[i].y); e=mix(e,bx(fract(l*0.98),0.25,0.75)*(0.4+0.6*wear),clamp(z,0.0,1.0)); }
  c=mix(c,wh*mix(vec3(1.0),g1,0.35),clamp(e,0.0,1.0)*0.92); float ed=smoothstep(w-0.34,w-0.02,a+0.42*(n2.r-0.5)+0.16*(n3.b-0.5)); if(k!=3.0&&k!=6.0&&!(k==8.0&&l>0.0)){ vec3 kc=vec3(0.31,0.265,0.19)*st3(x/2.3,7.0); c=mix(c,kc,ed*(k==2.0||k==4.0?0.8:0.92)); } return c; }`;

// ============================================================================================
function createGeoView(opts) {
  const { canvas, THREE, ride, route, onItem, onGate, geo } = opts;
  const Q = GEO_QUALITY[opts.quality] || GEO_QUALITY.mittel;
  const kit = createWorldKit(THREE, opts.quality !== 'sparsam');
  const G = createGeoGround(geo); const { at, sm, S0 } = G; const TOWN = G.TOWN; const WAY = G.way; const PLACE = G.place;
  const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)); const lerp = (a, b, t) => a + (b - a) * t;
  const own = []; const keep = (o) => { own.push(o); return o; };
  // --- Rauschen (nahtlos) -------------------------------------------------------------------
  function noiseTexture() {
    const S = 256; const d = new Uint8Array(S * S * 4); const r = kit.rng(77);
    const lay = (P) => { const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = r(); return (x, y) => { const u = (x / S) * P; const v = (y / S) * P; const i = Math.floor(u); const j = Math.floor(v); const a = u - i; const b = v - j; const fx = a * a * (3 - 2 * a); const fy = b * b * (3 - 2 * b); const q = (m, n) => g[(n % P) * P + (m % P)]; return lerp(lerp(q(i, j), q(i + 1, j), fx), lerp(q(i, j + 1), q(i + 1, j + 1), fx), fy); }; };
    const fb = (P, n) => { const L = Array.from({ length: n }, (_, k) => lay(P * 2 ** k)); return (x, y) => { let a = 0.5; let s = 0; let w = 0; for (const l of L) { s += l(x, y) * a; w += a; a *= 0.55; } return s / w; }; };
    const F = [fb(8, 5), fb(16, 4), fb(64, 3), fb(4, 5)];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let k = 0; k < 4; k++) d[(y * S + x) * 4 + k] = clamp(((F[k](x, y) - 0.5) * 1.75 + 0.5) * 255, 0, 255);
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return keep(t);
  }
  const stage = createGeoStage({ THREE, canvas, nature: geo.nature, Q, quality: opts.quality, keep, noise: noiseTexture(), still: opts.still }); const { renderer, world, camera, mat, U, aniso, SUN } = stage; void SUN; const uMid = { value: null }; const uMidR = { value: new THREE.Vector4(geo.data.mid.x0, geo.data.mid.y0, 1 / geo.data.mid.size, 0) }; const uTown = { value: TOWN }; const uGk = { value: 0.62 };

  // --- Boden -----------------------------------------------------------------------------------
  const texOf = (img, a) => { const t = new THREE.CanvasTexture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = a; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; return t; };
  { const c = document.createElement('canvas'); c.width = c.height = Q.mid; const x = c.getContext('2d'); geo.mid.forEach((im, k) => x.drawImage(im, Math.floor(k / 2) * Q.mid / 2, (k % 2) * Q.mid / 2, Q.mid / 2, Q.mid / 2)); uMid.value = keep(texOf(c, aniso)); }
  const blank = keep(new THREE.DataTexture(new Uint8Array([120, 120, 90, 255]), 1, 1)); blank.needsUpdate = true;
  const GROUND = { vp: 'varying vec3 vT; attribute vec3 aT; ', vb: 'vT=aT;' };
  const nearMats = [];
  function groundMat() { const uni = { uNear: { value: blank }, uNk: { value: 0 }, uMid, uMidR, uGk }; const m = mat(new THREE.MeshLambertMaterial(), { key: 'geo-ground', ...GROUND, uni, fp: `uniform float uGk; ${GEO_GROUND}`, fc: GEO_SOIL }); m.userData.uni = uni; return m; }
  const matMid = groundMat(); const WO = geo.data.origin; const wide = geo.wide.map((im) => keep(texOf(im, 4)));
  const matFar = mat(new THREE.MeshLambertMaterial(), { key: 'geo-far', uni: { uW: { value: wide[0] }, uW2: { value: wide[1] }, uGk, uWo: { value: new THREE.Vector2(718000 - WO[0], 4766000 - WO[1]) } }, fp: 'uniform sampler2D uW; uniform sampler2D uW2; uniform vec2 uWo; uniform float uGk;',
    fc: 'vec2 w=vec2(vW.x,-vW.z)-uWo; vec2 a=w/vec2(15000.0,24000.0); vec2 b=(w+vec2(13000.0,24400.0))/vec2(45000.0,48000.0); vec3 g2=texture2D(uW2,b).rgb; vec2 e=min(a,1.0-a); float k=smoothstep(0.002,0.03,min(e.x,e.y)); vec3 g=mix(g2,texture2D(uW,a).rgb,k); float dk=1.0-smoothstep(0.03,0.13,g.g); vec4 n=texture2D(uNoise,vW.xz*0.011); vec4 n2=texture2D(uNoise,vW.xz*0.041); g*=mix(0.92+0.16*n.g,0.55+0.9*n2.b*n.b*2.0,dk); gN=normalize(gN+vec3(n2.r-0.5,0.0,n2.g-0.5)*dk*1.2); diffuseColor.rgb=g*uGk;' });
  const key = (i, j) => `${i},${j}`; const corridor = new Map(geo.data.tiles.map(([i, j, dir]) => [key(i, j), { i, j, dir, near: null, tex: null, state: 0, mat: null, roof: null }]));
  function verge(e, n) { // 1 = Bankett neben der Landstrasse, 0 = Luftbild
    const q = G.nearRoad(e, n); if (!q || q.s > 6290 || q.s < S0 + 3) return 0; const left = q.l > 0; if (q.s > 4830 && !left) return 0; if (G.onSide(e, n, 0.8)) return 0; const w = G.half(q.s, left); const k = G.kind(q.s); const c = [2.6, 4, 6, 5, 5, 3.6, 4, 4, 5][k]; return (1 - sm(w + c * 0.55, w + c * 1.6, Math.abs(q.l))) * (k === 3 ? 0.7 : 1);
  }
  // Kachel als Gitter: Boden folgt dem Gelände und ist an der Strasse eingeschnitten
  const PIAZZA = GEO_SQUARE[PLACE] ? GEO_SQUARE[PLACE].p.map(([e, n]) => [726000 + e - geo.data.origin[0], 4774000 + n - geo.data.origin[1]]) : [];
  const inPiazza = (e, n) => { let c = false; for (let i = 0, j = PIAZZA.length - 1; i < PIAZZA.length; j = i++) { const [a, b] = PIAZZA[i]; const [x, y] = PIAZZA[j]; if (b > n !== y > n && e < ((x - a) * (n - b)) / (y - b) + a) c = !c; } return c; };
  function tileGeo(i, j, n) {
    const st = GEO_TILE / n; const W = n + 3; const h = new Float32Array(W * W); const E0 = i * GEO_TILE; const N0 = j * GEO_TILE;
    for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) { const e = E0 + (a - 1) * st; const q = N0 + (b - 1) * st; h[b * W + a] = G.height(e, q) - (PIAZZA.length && inPiazza(e, q) ? 0.7 : 0); }
    const V = n + 3; const pos = new Float32Array(V * V * 3); const nor = new Float32Array(V * V * 3); const t = new Float32Array(V * V * 3); const idx = [];
    for (let b = 0; b < V; b++) for (let a = 0; a < V; a++) {
      const ca = clamp(a - 1, 0, n); const cb = clamp(b - 1, 0, n); const rim = ca !== a - 1 || cb !== b - 1; const q = (cb + 1) * W + ca + 1; const o = (b * V + a) * 3;
      pos[o] = E0 + ca * st; pos[o + 1] = h[q] - (rim ? 3 + st * 0.3 : 0); pos[o + 2] = -(N0 + cb * st); const dx = (h[q + 1] - h[q - 1]) / (2 * st); const dn = (h[q + W] - h[q - W]) / (2 * st); const l = Math.hypot(dx, 1, dn); nor[o] = -dx / l; nor[o + 1] = 1 / l; nor[o + 2] = dn / l; t[o] = ca / n; t[o + 1] = cb / n; t[o + 2] = 1 + verge(pos[o], -pos[o + 2]);
      if (a < V - 1 && b < V - 1) { const p = b * V + a; idx.push(p, p + 1, p + V, p + 1, p + V + 1, p + V); }
    }
    return { pos, nor, t, idx };
  }
  function geoOf(parts) { // mehrere Teile zusammenlegen
    let n = 0; let m = 0; for (const p of parts) { n += p.pos.length; m += p.idx.length; } const g = new THREE.BufferGeometry(); const P = new Float32Array(n); const R = new Float32Array(n); const T = new Float32Array(n); const I = new Uint32Array(m); let a = 0; let b = 0;
    for (const p of parts) { P.set(p.pos, a); R.set(p.nor, a); T.set(p.t, a); for (let k = 0; k < p.idx.length; k++) I[b + k] = p.idx[k] + a / 3; a += p.pos.length; b += p.idx.length; }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(R, 3)); g.setAttribute('aT', new THREE.BufferAttribute(T, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); return keep(g);
  }
  const R0 = geo.data.mid; const iA = Math.ceil(R0.x0 / GEO_TILE); const iB = Math.floor((R0.x0 + R0.size) / GEO_TILE); const jA = Math.ceil(R0.y0 / GEO_TILE); const jB = Math.floor((R0.y0 + R0.size) / GEO_TILE);
  for (let i = iA; i < iB; i += 5) for (let j = jA; j < jB; j += 5) { const parts = []; for (let a = i; a < Math.min(iB, i + 5); a++) for (let b = j; b < Math.min(jB, j + 5); b++) if (!corridor.has(key(a, b))) parts.push(tileGeo(a, b, 6)); if (parts.length) { const m = new THREE.Mesh(geoOf(parts), matMid); world.add(m); } }
  for (const c of corridor.values()) { c.low = new THREE.Mesh(geoOf([tileGeo(c.i, c.j, 16)]), matMid); c.low.receiveShadow = Q.shadow > 0; world.add(c.low); }
  { // weite Landschaft bis zum Monte Amiata
    const F = geo.data.far; const st = 280; const x0 = F.x0; const n0 = F.y1 - F.h * F.px; const nx = Math.floor((F.w * F.px) / st); const ny = Math.floor((F.h * F.px) / st); const pos = []; const nor = []; const idx = []; const L = iA * GEO_TILE + 40; const Rr = iB * GEO_TILE - 40; const B = jA * GEO_TILE + 40; const T = jB * GEO_TILE - 40;
    for (let b = 0; b <= ny; b++) for (let a = 0; a <= nx; a++) { const e = x0 + a * st; const n = n0 + b * st; const inn = e > L && e < Rr && n > B && n < T; const h = G.demH(e, n) - (inn ? 60 : 3); pos.push(e, h, -n); const dx = (G.demH(e + 90, n) - G.demH(e - 90, n)) / 180; const dn = (G.demH(e, n + 90) - G.demH(e, n - 90)) / 180; const l = Math.hypot(dx, 1, dn); nor.push(-dx / l, 1 / l, dn / l); if (a < nx && b < ny && !(e > L + st && e < Rr - 2 * st && n > B + st && n < T - 2 * st)) { const p = b * (nx + 1) + a; idx.push(p, p + 1, p + nx + 1, p + 1, p + nx + 2, p + nx + 1); } }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, matFar); m.frustumCulled = false; world.add(m);
  }

  // --- Strasse -----------------------------------------------------------------------------------
  const roadMat = (f, u) => mat(new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: u }), { key: 'geo-road', uni: { uTown, uZeb: { value: Array.from({ length: 8 }, (_, i) => { const z = WAY.zebra[i]; return new THREE.Vector2(z ? z[0] : -1e5, z ? z[1] : -1e5); }) } }, vp: 'attribute vec4 aR; attribute vec3 aD; varying vec4 vR; varying vec3 vD2;', vb: 'vR=aR; vD2=aD;', fp: GEO_ROAD, fc: 'diffuseColor.rgb=roadCol();' }); const matRoad = roadMat(-2, -6);
  const roadY = 0.03;
  if (G.sides.length) { // Nebenstrassen liegen auf dem Gelände, die Hauptstrasse darüber
    const m0 = roadMat(-1, -3); G.sides.forEach((S, si) => { const pos = []; const nor = []; const aR = []; const aD = []; const idx = []; const m = Math.max(2, Math.ceil(S.w / 1.1)) * 2; const V = m + 1; const s0 = -9000 + si * 211;
      for (let i = 0; i <= S.n; i++) { const a = S.q[Math.max(0, i - 1)]; const b = S.q[Math.min(S.n, i + 1)]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const te = (b[0] - a[0]) / L; const tn = (b[1] - a[1]) / L; for (let j = 0; j <= m; j++) { const l = S.w * (1 - (2 * j) / m); const e = S.q[i][0] - tn * l; const n = S.q[i][1] + te * l; const y = G.height(e, n); const gx = (G.height(e + 1, n) - G.height(e - 1, n)) / 2; const gn = (G.height(e, n + 1) - G.height(e, n - 1)) / 2; const q = Math.hypot(gx, 1, gn); pos.push(e, y + 0.07, -n); nor.push(-gx / q, 1 / q, gn / q); aR.push(l, s0 + i * 2, S.w, S.w); aD.push(te, tn, S.k); if (i < S.n && j < m) { const p = i * V + j; idx.push(p, p + 1, p + V, p + 1, p + V + 1, p + V); } } }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 4)); g.setAttribute('aD', new THREE.Float32BufferAttribute(aD, 3)); g.setIndex(idx); const o = new THREE.Mesh(g, m0); o.receiveShadow = Q.shadow > 0; o.renderOrder = 0.5 + S.k * 0.001; world.add(o); });
  }
  for (let s0 = S0; s0 < G.length; s0 += 160) {
    const pos = []; const nor = []; const aR = []; const aD = []; const idx = []; const s1 = Math.min(G.length, s0 + 160); const ss = []; { const m = Math.max(1, Math.ceil((s1 - s0) / 2)); for (let k = 0; k <= m; k++) ss.push(lerp(s0, s1, k / m)); for (const [b] of WAY.kind) if (b > s0 + 0.1 && b < s1 - 0.1) ss.push(b - 0.01, b + 0.01); ss.sort((a, b) => a - b); } const n = ss.length - 1;   // Belag wechselt scharf
    for (let k = 0; k <= n; k++) { const s = ss[k]; const p = at(s); const wl = G.half(s, true); const wr = G.half(s, false); for (const t of [1, 0.5, 0, -0.5, -1]) { const l = t > 0 ? t * wl : t * wr; const cr = s < TOWN - 60 ? 0.05 * (1 - Math.abs(t)) : 0; pos.push(p.e - p.tn * l, p.h + roadY + cr, -(p.n + p.te * l)); nor.push(-p.te * p.slope, 1, p.tn * p.slope); aR.push(l, s, wl, wr); aD.push(p.te, p.tn, G.kind(s)); } if (k < n) for (let q = 0; q < 4; q++) { const a = k * 5 + q; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); } }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 4)); g.setAttribute('aD', new THREE.Float32BufferAttribute(aD, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, matRoad); m.receiveShadow = Q.shadow > 0; m.renderOrder = 1; world.add(m);
  }

  // --- Häuser: echte Umrisse, echte Dachformen ------------------------------------------------------
  function roofMat() {
    const uni = { uNear: { value: blank }, uNk: { value: 0 }, uMid, uMidR, uGk }; const m = mat(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: 'geo-roof', two: 1, ...GROUND, uni, fp: `uniform float uGk; ${GEO_GROUND}`,
      fc: 'float up=gl_FrontFacing?1.0:0.0; vec3 g=groundCol(vW.xz,1.6); float D=length(vW-cameraPosition); vec2 dn=length(gN.xz)>0.04?normalize(gN.xz):vec2(1.0,0.0); vec2 q=vec2(dot(vW.xz,vec2(-dn.y,dn.x)),-dot(vW.xz,dn)/max(gN.y,0.4)); float red=smoothstep(1.10,1.38,g.r/max(g.b,0.02)); vec3 t=st3(q/3.3,4.0); t=mix(vec3(dot(t,vec3(0.4,0.4,0.2))),t,0.45); vec2 n=stN(q/3.3,4.0); float k=mix(0.35,1.0,red); vec3 c=mix(g,mix(vec3(0.335,0.140,0.066),vec3(0.36,0.225,0.130),texture2D(uNoise,vW.xz*0.05).g)*(0.45+1.4*dot(g,vec3(0.4,0.4,0.2))),0.72*red)*mix(vec3(1.0),t,k); c=mix(c,vec3(0.20,0.19,0.13),smoothstep(0.62,0.8,texture2D(uNoise,vW.xz*0.23).a)*0.35*red); vec3 T=vec3(-dn.y,0.0,dn.x); vec3 B=normalize(cross(T,gN)); if(B.y<0.0) B=-B; vec2 pq=q/vec2(0.31,0.155); pq.x+=0.5*mod(floor(pq.y),2.0); vec3 ra=mix(vec3(0.30,0.165,0.095),vec3(0.36,0.235,0.150),h21(floor(pq)))*(1.0-0.5*max(1.0-smoothstep(0.02,0.07,fract(pq.x)),1.0-smoothstep(0.03,0.12,fract(pq.y)))*(1.0-smoothstep(12.0,30.0,D))); ra=mix(ra,ra*(0.42+0.75*step(0.22,fract(q.x/0.62))),smoothstep(26.0,40.0,D)); if(up>0.5) gN=normalize(gN+(T*n.x+B*n.y)*0.95*k); else gAO=0.62; diffuseColor.rgb=mix(ra,c*uGk*1.05,up);' }); m.userData.uni = uni; return m;
  }
  const matRoofFar = roofMat(); const lin = (c) => { const t = new THREE.Color(); t.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); return [t.r, t.g, t.b]; };
  const tileOf = (e, n) => key(Math.floor(e / GEO_TILE), Math.floor(n / GEO_TILE)); const cells = new Map(); const cell = (k) => { if (!cells.has(k)) cells.set(k, { w: new Walls(), r: { p: [], t: [] } }); return cells.get(k); };
  const houses = createGeoHouses({ THREE, stage, Q, G, geo, keep, quality: opts.quality, rng: kit.rng, tileOf, cell, lin, town: typeof GEO_TOWNS === 'object' ? GEO_TOWNS[PLACE] : null }); const { Walls } = houses; houses.build();
  // ---- Mauern, Viadukt, Festung, Trottoir (Lage nach Karte und Luftbild)
  const STONE = [0.36, 0.31, 0.225]; const BRICK = [0.30, 0.205, 0.145];
  function wallAlong(s0, s1, side, off, h, th, style, col, o = {}) {
    for (let s = s0; s < s1 - 0.1; s += 3) { const e = Math.min(s1, s + 3); const p = at(s); const q = at(e); const L = s1 - s0; const pt = (r, d) => [r.e - r.tn * d * side, r.n + r.te * d * side]; const oa = off(s); const ob = off(e); const a = pt(p, oa); const b = pt(q, ob); const a2 = pt(p, oa + th); const b2 = pt(q, ob + th); const hs = h(s); const he = h(e); const K = tileOf(a[0], a[1]); const W = cell(K).w; const y0 = p.h - (o.deep || 0.6); const y1 = q.h - (o.deep || 0.6);
      const f = (m, n, ya, yb, yc, yd) => (side > 0 ? W.quad(m, n, ya, yb, yc, yd, s - s0, e - s0, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col) : W.quad(n, m, yb, ya, yd, yc, e - s0, s - s0, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col));
      f(a, b, y0, y1, p.h + hs, q.h + he); const bk = o.back === undefined ? 0.6 : o.back; const g = (m, n, ya, yb, yc, yd) => (side > 0 ? W.quad(n, m, yb, ya, yd, yc, 0, 3, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col) : W.quad(m, n, ya, yb, yc, yd, 0, 3, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col)); g(a2, b2, p.h - bk, q.h - bk, p.h + hs, q.h + he); W.top(side > 0 ? [[...a, p.h + hs], [...b, q.h + he], [...b2, q.h + he], [...a2, p.h + hs]] : [[...a2, p.h + hs], [...b2, q.h + he], [...b, q.h + he], [...a, p.h + hs]], 0, o.tp || 11, 0.3, col.map((v) => v * 1.15)); }
  }
  const ho = (l, d) => (s) => G.half(s, l) + d;
  for (const [a, b, side, off, h, th, style, col, o] of WAY.walls) wallAlong(a, b, side, typeof off === 'number' ? ho(side > 0 ? 1 : 0, off) : (s) => lerp(off[0], off[1], clamp((s - a) / (b - a), 0, 1)), typeof h === 'number' ? () => h : (s) => lerp(h[0], h[1], sm(h[2], b, s)), th, style, col === 'stein' ? STONE : col === 'ziegel' ? BRICK : col, o || {});
  wallAlong(G.bridge[0], G.bridge[1], 1, ho(1, 0.1), () => 1.05, 0.4, 13, BRICK, { deep: 24, back: 24, H: 1.4, v: 0 }); wallAlong(G.bridge[0], G.bridge[1], -1, ho(0, 0.1), () => 1.05, 0.4, 13, BRICK, { deep: 24, back: 24, H: 1.4, v: 0 });
  for (const f of geo.data.walls || []) for (let k = 0; k < f.p.length - 1; k++) { const a = f.p[k]; const b = f.p[k + 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.ceil(L / 6); for (let q = 0; q < n; q++) { const m = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; const c = m(q / n); const d = m((q + 1) / n); cell(tileOf(c[0], c[1])).w.quad(c, d, G.height(c[0], c[1]) - 1.5, G.height(d[0], d[1]) - 1.5, f.top, f.top, (L * q) / n, (L * (q + 1)) / n, L, 99, f.top - 12, f.st, 0.4, 0, 0, f.st === 12 ? [0.215, 0.165, 0.120] : [0.29, 0.255, 0.195]); } }
  for (const [k, C] of cells) { const c = corridor.get(k); if (C.w.i.length) { const m = C.w.mesh(); world.add(m); } if (C.r.p.length) { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(C.r.p, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(C.r.t, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, matRoofFar); m.castShadow = m.receiveShadow = Q.shadow > 0; world.add(m); if (c) c.roof = m; } }

  const plants = createGeoPlants({ THREE, stage, nature: geo.nature, Q, G, geo, keep, quality: opts.quality, rng: kit.rng, uMid, uMidR });

  // --- Tor, Türme, Domfront, Säule: Wahrzeichen in wahrer Grösse an ihrem Platz ------------------------------
  const O = geo.data.origin; const rel = (e, n) => [726000 + e - O[0], 4774000 + n - O[1]];
  const matProp = mat(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'geo-prop', vc: 1, fc: 'vec3 tp=st3(vec2(vW.x+vW.z,vW.y)/1.9,6.0); float cl=smoothstep(0.45,0.7,min(vColor.r,min(vColor.g,vColor.b))); diffuseColor.rgb*=mix(vec3(1.0),tp,mix(0.45,0.10,cl)); gGloss=0.12*(1.0-cl);' });
const carMat = (dyn) => mat(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: dyn ? 'geo-car-dyn' : 'geo-car', dyn: dyn ? () => dyn : null, vc: 1, fc: 'float gl=step(vColor.r*1.25,vColor.b)*(1.0-step(0.04,vColor.b)); float dk=1.0-step(0.032,max(vColor.r,vColor.b)); gGloss=mix(mix(0.74,0.20,dk),0.92,gl); gMetal=0.0;' }); const matCar = carMat(0);
  const LM = new Walls(); const TRAV = [0.52, 0.46, 0.34];
  function archWall(a, b, top, tc, w, hA, y0, th, style, col, lo = 2) { // Mauer a → b mit Bogenöffnung bei tc (Meter ab a), beidseitig, mit Laibung
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const nn = [-d[1] * th, d[0] * th]; const P = (u, k) => [a[0] + d[0] * u + nn[0] * k, a[1] + d[1] * u + nn[1] * k]; const cut = [0, tc - w]; for (let i = 1; i < 14; i++) cut.push(tc - w * Math.cos((Math.PI * i) / 14)); cut.push(tc + w, L); const ya = (u) => { const x = Math.abs(u - tc); return x > w + 1e-6 ? y0 - lo : y0 + hA - w + Math.sqrt(Math.max(0, w * w - x * x)); };
    for (let i = 0; i < cut.length - 1; i++) { const u = cut[i]; const v = cut[i + 1]; if (v - u < 1e-4) continue; const open = u > tc - w - 1e-6 && v < tc + w + 1e-6; const p = open ? ya(Math.min(tc + w, Math.max(tc - w, u))) : y0 - lo; const q = open ? ya(v) : y0 - lo; LM.quad(P(u, 0), P(v, 0), p, q, top, top, u, v, L, 99, y0, style, 0.2, 0, 0, col); LM.quad(P(v, 1), P(u, 1), q, p, top, top, v, u, L, 99, y0, style, 0.2, 0, 0, col); if (open) { LM.quad(P(u, 1), P(u, 0), p, p, p, p, 0, th, L, 99, y0, style, 0.2, 0, 0, col); const k = LM.p.length / 3; LM.top([[...P(u, 0), p], [...P(v, 0), q], [...P(v, 1), q], [...P(u, 1), p]], 0, style, 0.2, col.map((c) => c * 0.7)); void k; } }
    LM.quad(P(tc - w, 1), P(tc - w, 0), y0 - 1, y0 - 1, y0 + hA - w, y0 + hA - w, 0, th, L, 99, y0, style, 0.2, 0, 0, col); LM.quad(P(tc + w, 0), P(tc + w, 1), y0 - 1, y0 - 1, y0 + hA - w, y0 + hA - w, 0, th, L, 99, y0, style, 0.2, 0, 0, col); LM.top([[...P(0, 0)], [...P(L, 0)], [...P(L, 1)], [...P(0, 1)]], top, 11, 0.3, TRAV); LM.quad(P(0, -0.12), P(L, -0.12), top - 1.5, top - 1.5, top - 1.15, top - 1.15, 0, L, L, 99, y0, 11, 0.3, 0, 0, TRAV);
  }
  function tower(e, n, w, y0, top, style, col, ang = 0, seed = 0.3) { const c = Math.cos(ang) * w / 2; const s = Math.sin(ang) * w / 2; const q = [[e - c + s, n - s - c], [e + c + s, n + s - c], [e + c - s, n + s + c], [e - c - s, n - s + c]]; for (let i = 0; i < 4; i++) LM.quad(q[i], q[(i + 1) % 4], y0, y0, top, top, 0, w, w, 99, y0 + 2, style, seed, 0, 0, col); LM.top(q, top, 11, seed, col); return q; }
  const kp = (name, e, n, y, yaw, s = 1) => { const m = new THREE.Mesh(kit.geometry(name, 0), matProp); m.position.set(e, y, -n); m.rotation.y = yaw; m.scale.setScalar(s); m.castShadow = Q.shadow > 0; m.receiveShadow = Q.shadow > 0; world.add(m); return m; };
  const marks = PLACE === 'montepulciano' ? createGeoMarks({ THREE, kit, LM, houses, G, at, rel, world, mat, keep, texOf, matProp, matRoof: matRoofFar, Q, plants, archWall, low: opts.quality === 'sparsam' }) : null;
  if (marks) {
    { // Porta al Prato: vier Mauern, zwei Bögen auf der Fahrlinie
      const q = [[655.7, 1343], [669, 1341.8], [668, 1328.6], [655, 1329.6]].map(([e, n]) => rel(e, n)); let y0 = 0; const cross2 = (a, b) => { for (let s = TOWN - 45; s < TOWN + 45; s += 0.25) { const p = at(s); const r = at(s + 0.25); const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const f = (z) => ((b[0] - a[0]) * (z.n - a[1]) - (b[1] - a[1]) * (z.e - a[0])) / L; const u = ((p.e - a[0]) * (b[0] - a[0]) + (p.n - a[1]) * (b[1] - a[1])) / L; if (f(p) * f(r) <= 0 && u > 0 && u < L) return { u: clamp(u, 2.6, L - 2.6), y: p.h }; } return null; };
      for (let i = 0; i < 4; i++) { const a = q[i]; const b = q[(i + 1) % 4]; const c = cross2(a, b); if (c) y0 = c.y; } for (let i = 0; i < 4; i++) { const a = q[i]; const b = q[(i + 1) % 4]; const c = cross2(a, b); const top = y0 + 10.6; if (c) archWall(b, a, top, Math.hypot(b[0] - a[0], b[1] - a[1]) - c.u, 2.05, 5.7, c.y, 1.7, 3, i ? [0.40, 0.305, 0.195] : [0.47, 0.385, 0.265]); else { LM.quad(b, a, y0 - 3, y0 - 3, top, top, 0, 13, 13, 99, y0, 9, 0.2, 0, 0, TRAV); const m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2]; const inn = (p) => [lerp(p[0], m[0], 0.2), lerp(p[1], m[1], 0.2)]; LM.quad(inn(a), inn(b), y0 - 3, y0 - 3, top, top, 0, 13, 13, 99, y0, 9, 0.2, 0, 0, TRAV); LM.top([a, b, inn(b), inn(a)], top, 11, 0.3, TRAV); } }
      { const c = cross2(q[0], q[1]); marks.porta(q, c ? c.y : y0, c ? c.u : 6.6); }
    }
    { // Palazzo Comunale: Turm mit Zinnenkranz (Travertin)
      const [e, n] = rel(308.6, 870.5); const g = G.height(e + 4, n); const A = -0.36; tower(e, n, 5.6, g, g + 33, 3, [0.435, 0.39, 0.305], A); tower(e, n, 7, g + 29.4, g + 31.6, 11, [0.41, 0.365, 0.28], A); tower(e, n, 3.6, g + 31, g + 42, 3, [0.435, 0.39, 0.305], A); tower(e, n, 4.6, g + 39.6, g + 41, 11, [0.41, 0.365, 0.28], A);
      for (const [w, y, k] of [[7, g + 31.6, 4], [4.6, g + 41, 3]]) for (let i = 0; i < 4; i++) for (let q = 0; q < k; q++) { const t = (q + 0.5) / k - 0.5; const r = A + (i * Math.PI) / 2; const lx = t * w; const ly = w / 2 - 0.3; tower(e + Math.cos(r) * lx - Math.sin(r) * ly, n + Math.sin(r) * lx + Math.cos(r) * ly, 0.75, y - 0.2, y + 1.1, 11, [0.435, 0.39, 0.305], r); }
    }
    marks.duomo(); marks.agostino(); marks.comunale(); marks.streetArch(); marks.finishRoofs();
    { const [e, n] = rel(663.6, 1266.2); kp('marzocco', e, n, G.height(e, n), -1.1, 1); }
    { const [e, n] = rel(344, 887); kp('pozzo', e, n, G.height(e, n) - 0.1, 0.35, 0.9); }
    { // Uhrturm mit Pulcinella, heller Travertin, an der Ecke der Piazza Michelozzo
      const [e, n] = rel(563.4, 1188.3); const g = G.height(e - 3, n - 2); const A = -0.62; const T = [0.60, 0.555, 0.45]; tower(e, n, 5.2, g - 2, g + 15.4, 9, T, A, 0.6); for (const y of [7.6, 15.2]) tower(e, n, 5.5, g + y, g + y + 0.35, 11, [0.56, 0.51, 0.40], A); for (let i = 0; i < 4; i++) for (let q = 0; q < 3; q++) { const r = A + (i * Math.PI) / 2; const lx = (q - 1) * 2.35; const ly = 2.45; tower(e + Math.cos(r) * lx - Math.sin(r) * ly, n + Math.sin(r) * lx + Math.cos(r) * ly, 0.6, g + 15.4, g + 16.5, 11, T, r); }
      const f = (u, w, k, y) => { const r = A + (k * Math.PI) / 2; return v3(e + Math.cos(r) * u + Math.sin(r) * w, y, -(n + Math.sin(r) * u - Math.cos(r) * w)); }; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#2b2722'; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.fillStyle = '#efe9da'; x.beginPath(); x.arc(128, 128, 112, 0, 7); x.fill(); x.fillStyle = x.strokeStyle = '#1c1a18'; for (let i = 0; i < 12; i++) { x.save(); x.translate(128, 128); x.rotate((i * Math.PI) / 6); x.fillRect(-4, -104, 8, 24); x.restore(); } x.lineCap = 'round'; for (const [a, l, w] of [[-0.95, 58, 10], [1.05, 84, 7]]) { x.lineWidth = w; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l); x.stroke(); }
      const m = new THREE.Mesh(keep(new THREE.CircleGeometry(0.95, 28)), mat(new THREE.MeshLambertMaterial({ map: keep(texOf(c, 4)), transparent: true }), { key: 'geo-map' })); for (const k of [0, 3]) { const o = m.clone(); o.position.copy(f(0, 2.66, k, g + 12.2)); o.lookAt(f(0, 9, k, g + 12.2)); world.add(o); }
      const top = new kit.Geo(); top.cyl(0, 0, 0, 0.42, 0.3, 1.15, 10, '#f2efe6'); top.ball(0, 1.38, 0, 0.25, 0.27, 0.25, '#e9c6a6'); top.cyl(0, 1.52, 0, 0.27, 0.05, 0.62, 10, '#f2efe6'); top.beam([0.2, 0.95, 0], [0.95, 1.35, 0], 0.1, 0.08, 6, '#f2efe6'); top.beam([1.75, -0.1, 0], [1.75, 2.5, 0], 0.05, 0.05, 6, '#2a2b2d'); top.beam([0.75, 2.4, 0], [1.8, 2.4, 0], 0.05, 0.05, 6, '#2a2b2d'); top.cyl(1.3, 1.45, 0, 0.42, 0.2, 0.75, 12, '#6f6a52'); const q = new THREE.Mesh(keep(top.build()), matProp); q.position.copy(f(-0.7, 1.2, 3, g + 15.8)); q.rotation.y = A; world.add(q); }
    { // Piazza Grande: Mittelfeld aus rotem Backstein mit Travertinrand (Lage nach Luftbild), rundherum die Platten des Corso
      const rot = GEO_SQUARE.montepulciano.rot.map(([e, n]) => { const q = rel(e, n); return new THREE.Vector2(q[0], -q[1]); });
      const m = mat(new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 }), { key: 'geo-piazza', uni: { uRot: { value: rot } }, fp: `uniform vec2 uRot[6]; ${GEO_SLAB}`, fc: `vec2 x=vW.xz; float sd=1e6; float sg=1.0; for(int i=0;i<6;i++){ vec2 a=uRot[i],b=uRot[(i+5)%6]; vec2 e=b-a,w=x-a; vec2 g=w-e*clamp(dot(w,e)/dot(e,e),0.0,1.0); sd=min(sd,dot(g,g)); bvec3 c=bvec3(x.y>=a.y,x.y<b.y,e.x*w.y>e.y*w.x); if(all(c)||all(not(c))) sg=-sg; } sd=-sg*sqrt(sd);
        vec2 p=mat2(0.93,-0.37,0.37,0.93)*x; vec4 n=texture2D(uNoise,p*0.07); vec4 n3=texture2D(uNoise,p*1.7); float D=fwidth(p.x)+fwidth(p.y); vec3 c;
        if(sd>0.0){ vec2 q=p/0.24; float zz=abs(fract(q.x)-0.5)*2.0; float r=q.y+zz*0.9; float jo=smoothstep(0.0,0.14,fract(r*1.9))*smoothstep(0.0,0.06,abs(fract(q.x*2.0)-0.5)+0.02); float kk=h21(vec2(floor(q.x*2.0),floor(r*1.9))); vec3 br=mix(vec3(0.225,0.118,0.083),vec3(0.300,0.168,0.120),kk)*mix(0.62,1.0,jo); br=mix(br,vec3(0.245,0.134,0.095),smoothstep(0.03,0.12,D)); vec2 f=abs(fract(vec2(p.x/9.2,p.y/7.4)+vec2(0.31,0.12))-0.5)*vec2(9.2,7.4); float ba=1.0-smoothstep(0.20,0.215,min(f.x,f.y)); ba=max(ba,1.0-smoothstep(0.44,0.46,sd)); vec3 tv=vec3(0.40,0.37,0.31)*(0.82+0.3*h21(floor(p/vec2(0.7,0.42)))); c=mix(br,tv,ba)*mix(vec3(1.0),st3(p/2.0,6.0),0.7); vec2 nn=stN(p/2.0,6.0); gN=normalize(gN+vec3(nn.x,0.0,nn.y)*0.4); }
        else { vec2 pp=mat2(0.94,-0.34,0.34,0.94)*x; vec4 S=slab(pp,0.50); vec4 n5=texture2D(uNoise,x*0.55+S.y); vec3 t=st3(x/2.1+S.y*7.0,6.0); c=mix(vec3(0.165,0.153,0.138),vec3(0.262,0.243,0.215),0.15+0.7*S.y)*mix(vec3(1.0),t,0.85)*(0.86+0.28*n5.g); float jw=0.004+0.007*n3.r; float fd=1.0-smoothstep(12.0,60.0,length(vW-cameraPosition)); float jo=1.0-smoothstep(jw,jw+0.010+fwidth(pp.x)*0.5,S.x); c=mix(c,vec3(0.105,0.096,0.082),jo*mix(0.25,0.75,fd)); vec2 nn=stN(x/2.1+S.y*7.0,6.0); gN=normalize(gN+vec3(nn.x,0.0,nn.y)*0.5); }
        diffuseColor.rgb=c*(0.80+0.34*n.r)*(0.94+0.12*n3.b); gGloss=0.18;` });
      const C = PIAZZA; const NC2 = C.length; const NS = NC2 * 6; const mid = [C.reduce((s, c) => s + c[0], 0) / NC2, C.reduce((s, c) => s + c[1], 0) / NC2]; const pos = []; const idx = []; const RN = 30; for (let q = 0; q <= RN; q++) for (let i = 0; i <= NS; i++) { const k = Math.floor(i / 6) % NC2; const f = (i % 6) / 6; const a = C[k]; const b = C[(k + 1) % NC2]; const e = lerp(mid[0], lerp(a[0], b[0], f), q / RN); const n = lerp(mid[1], lerp(a[1], b[1], f), q / RN); const nr = G.nearRoad(e, n); const on = nr && nr.s > 0 && Math.abs(nr.l) < G.half(nr.s, nr.l > 0) - 0.3 && nr.s < G.length - 1; pos.push(e, G.height(e, n) + (on ? -0.18 : 0.05), -n); if (q < RN && i < NS) { const p = q * (NS + 1) + i; idx.push(p, p + NS + 1, p + 1, p + 1, p + NS + 1, p + NS + 2); } }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); { const N = g.attributes.normal; if (N.getY(5) < 0) for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); } m.side = THREE.DoubleSide; const o = new THREE.Mesh(g, m); o.receiveShadow = Q.shadow > 0; o.renderOrder = 2; world.add(o); }
  }
  if (LM.i.length) world.add(LM.mesh());

  // --- Kleine Dinge am Rand: Pfosten, Leitungen, Lampen, Tafeln, Autos ---------------------------------------
  const props = new Map(); const propAt = (s) => { const k = Math.floor(s / 400); if (!props.has(k)) props.set(k, new kit.Geo()); return props.get(k); };
  const spot = (s, l, y = 0) => { const p = at(s); const e = p.e - p.tn * l; const n = p.n + p.te * l; return [e, G.height(e, n) + y, -n]; };
  for (const [a, b, ds] of WAY.posts) for (let s = a; s < b; s += ds) for (const l of [G.half(s, 1) + 0.75, -G.half(s, 0) - 0.75]) { const g = propAt(s); const [x, y, z] = spot(s, l); g.box(x, y - 0.1, z, 0.11, 1.1, 0.11, '#f0f0ec'); g.box(x, y + 0.74, z, 0.125, 0.2, 0.125, '#17181a'); }
  for (const [a, b, ds, side, off] of WAY.poles) { let last = null; for (let s = a; s < b; s += ds) { const g = propAt(s); const p = spot(s, side * (G.half(s, side > 0) + off)); g.cyl(p[0], p[1] - 0.5, p[2], 0.14, 0.1, 8.6, 7, '#8b8170'); g.box(p[0], p[1] + 7.6, p[2], 0.09, 0.09, 0.5, '#5c5850'); const w = [p[0], p[1] + 7.9, p[2]]; if (last) { let a = last; for (let i = 1; i <= 7; i++) { const t = i / 7; const b = [lerp(last[0], w[0], t), lerp(last[1], w[1], t) - 0.9 * 4 * t * (1 - t), lerp(last[2], w[2], t)]; g.beam(a, b, 0.014, 0.014, 3, '#1c1d20'); a = b; } } last = w; } }
  for (const [a, b, ds, side, off] of WAY.lamps) for (let s = a; s < b; s += ds) { const p = at(s); const w = G.half(s, side > 0) + (off || 0.55); const l = side * w; if (G.clear(s, side > 0) < w + 0.65) continue; const g = propAt(s); const [x, y, z] = spot(s, l); g.cyl(x, y - 0.3, z, 0.075, 0.055, 7.6, 7, '#6e767a'); const q = [p.e - p.tn * (l - side * 1.7), -(p.n + p.te * (l - side * 1.7))]; g.beam([x, y + 7.2, z], [q[0], y + 7.5, q[1]], 0.05, 0.04, 5, '#6e767a'); g.box(q[0], y + 7.42, q[1], 0.5, 0.12, 0.5, '#d8dcde'); }
  if (marks) { marks.signs(); marks.things((p) => { const q = G.nearRoad(p[0], -p[2]); return propAt(q ? q.s : 0); }); }
  for (let s = TOWN + 40; s < G.length - 60; s += 19) { const r = Math.abs(Math.sin(s * 3.7)); const left = r > 0.5; const c = G.clear(s, left); if (c < 2.6 || c > 7) continue; const p = at(s); const l = (left ? 1 : -1) * (c - 0.36); plants.pot(p.e - p.tn * l, p.h + roadY, p.n + p.te * l, r * 6, 0.62 + 0.4 * ((r * 7) % 1)); }
  plants.pottery();
  function sign(s, l, text, bar) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#111'; x.lineWidth = 7; x.strokeRect(9, 9, 494, 110); x.fillStyle = '#111'; x.font = '700 62px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 68, 460); if (bar) { x.strokeStyle = '#d0202a'; x.lineWidth = 12; x.beginPath(); x.moveTo(16, 112); x.lineTo(496, 16); x.stroke(); }
    const t = keep(texOf(c, 4)); const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.7, 0.43)), mat(new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }), { key: 'geo-map2', two: 1 })); const p = at(s); const q = spot(s, l); m.position.set(q[0], q[1] + 2.1, q[2]); m.rotation.y = p.yaw; m.castShadow = Q.shadow > 0; world.add(m); const g = propAt(s); for (const d of [-0.6, 0.6]) g.cyl(q[0] + p.tn * d, q[1] - 0.3, q[2] + p.te * d, 0.035, 0.035, 2.65, 6, '#9aa0a3'); }
  for (const q of WAY.signs) sign(...q);
  for (const [e0, n0, yaw, w, d] of WAY.canopy || []) { // Tankstelle: Dach auf Stützen, Zapfsäulen, Preistafel
    const g = new kit.Geo(); const y = 5; g.box(0, y, 0, w, 0.75, d, '#eef0f1', { top: '#d8dadb' }); g.box(0, y + 0.12, d / 2 + 0.02, w + 0.05, 0.28, 0.06, '#1f5fae'); g.box(0, y + 0.12, -d / 2 - 0.02, w + 0.05, 0.28, 0.06, '#1f5fae'); for (const a of [-1, 1]) g.box(a * (w / 2 + 0.02), y + 0.12, 0, 0.06, 0.28, d, '#1f5fae');
    for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(a * w * 0.3, 0, b * d * 0.26, 0.4, y, 0.4, '#d9dcde'); for (const a of [-1, 1]) for (const b of [-1, 1]) { g.box(a * w * 0.3, 0, b * d * 0.26 + 1.5, 1.2, 0.16, 5.2, '#b9b7b0'); g.box(a * w * 0.3, 0.16, b * d * 0.26 + 1.7, 0.62, 1.75, 0.95, '#f3f4f4'); g.box(a * w * 0.3, 1.2, b * d * 0.26 + 1.7, 0.66, 0.42, 0.7, '#22262a'); g.box(a * w * 0.3, 1.95, b * d * 0.26 + 1.7, 0.64, 0.24, 0.97, '#1f5fae'); }
    g.box(w / 2 + 6, 0, d / 2 + 5, 1.5, 5.4, 0.22, '#1f5fae'); for (let i = 0; i < 3; i++) g.box(w / 2 + 6, 1.3 + i * 0.95, d / 2 + 5.12, 1.2, 0.7, 0.06, '#15181b'); g.box(w / 2 + 6, 4.3, d / 2 + 5.12, 1.2, 0.8, 0.06, '#f4f5f5');
    const e = 728000 + e0 - geo.data.origin[0]; const n = 4777000 + n0 - geo.data.origin[1]; const o = new THREE.Mesh(keep(g.build()), matProp); o.position.set(e, G.height(e, n) + 0.05, -n); o.rotation.y = yaw; o.castShadow = o.receiveShadow = Q.shadow > 0; world.add(o);
  }
  const CARS = ['#e9ebec', '#8d9499', '#1d2126', '#7a1620', '#27466b', '#c9c4b6'].map((c, i) => keep(geoCar(THREE, c, i % 2 === 1))); const car = (i) => { const m = new THREE.Mesh(CARS[i % CARS.length], matCar); m.castShadow = Q.shadow > 0; m.rotation.order = 'YXZ'; world.add(m); return m; };
  const placeCar = (m, s, l, flip) => { const p = at(s); const e = p.e - p.tn * l; const n = p.n + p.te * l; m.position.set(e, Math.abs(l) < G.half(s, l > 0) ? p.h + roadY : G.height(e, n) + 0.03, -n); m.rotation.y = p.yaw + (flip ? Math.PI : 0); m.rotation.x = (flip ? -1 : 1) * Math.atan(p.slope); };
  WAY.cars.forEach(([s, l, f], i) => { if (Math.abs(l) + 1.1 < G.clear(s, l > 0)) placeCar(car(i), s, l, f); });
  for (const g of props.values()) { const b = keep(g.build()); const m = new THREE.Mesh(b, matProp); m.castShadow = Q.shadow > 0; world.add(m); }
  const squares = PLACE === 'montepulciano' ? [[336, 869, 11, 13, 9]].map(([e, n, rx, ry, k]) => ({ e: 726000 + e - geo.data.origin[0], n0: 4774000 + n - geo.data.origin[1], rx, ry, n: k })) : [];
  const people = marks && geo.nature.people && Q.walk ? createGeoPeople({ THREE, stage, nature: geo.nature, Q, keep, G, at, TOWN, seats: marks.seats, pots: houses.out.pots, sm, roadY, squares, rng: kit.rng }) : null;
  const traffic = [0, 1].map((i) => { const m = car(i * 2 + 1); stage.movers.add(m); m.material = carMat(stage.track(m)); return { m, s: -1e4, v: 13 + i * 2, wait: 4 + i * 9 }; });

  // --- Fahrer, Sammelstücke, Tore --------------------------------------------------------------------------------
  const helper = createWorldRiders(THREE, kit, matProp, Q); const { glowTex } = helper; const riders = createGeoRiders(THREE, stage, geo.nature, Q, helper); const { makeRider } = riders; const lane = (s) => -Math.min(1.5, Math.max(0.55, G.half(s, false) * 0.42)) * (1 - 0.65 * sm(TOWN - 34, TOWN - 16, s) * (1 - sm(TOWN + 12, TOWN + 30, s)));
  const player = makeRider({ near: 1, jersey: '#f2c200', trim: '#e5484d', helmet: '#ffffff', frame: '#e5484d', short: '#16202a', rim: '#e5484d' }); const mate = makeRider({ near: 1, jersey: ride.companion.jersey, trim: ride.companion.trim, helmet: ride.companion.trim, frame: ride.companion.jersey, name: ride.companion.name, hair: '#3a2418', phase: 1 }); stage.movers.add(player.root, mate.root); stage.uMvId.value = stage.post ? player.dyn : 1;
  const NC = [['#3d8bfd', '#ffffff'], ['#2fbf71', '#16202a'], ['#ff7a59', '#16202a']]; const npcs = Array.from({ length: Q.npc }, (_, i) => { const m = makeRider({ jersey: NC[i][0], trim: NC[i][1], helmet: NC[i][1], frame: NC[i][0], phase: i * 1.7 }); stage.movers.add(m.root); return { m, ds: 90 + i * 160, f: 0.84 + i * 0.05, v: 4, cad: 76 + i * 5 }; });
  const sAtT = (t) => seriesAt(route.d, t); const items = worldItems(ride).map((q) => ({ ...q, s: S0 + sAtT(q.t), state: 0, m: null })); const itemGlow = { grapes: '#c47df0', barrel: '#ffb45a', bell: '#ffe08a' }[ride.item.kind] || '#ffffff'; const bursts = [];
  function spawnItem(it) { const g = new THREE.Group(); const m = new THREE.Mesh(kit.item(ride.item.kind), matProp); m.scale.setScalar(0.9); const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: itemGlow, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); gl.scale.setScalar(1.4); g.add(gl, m); const p = at(it.s); const l = lane(it.s); g.position.set(p.e - p.tn * l, p.h + 1.35, -(p.n + p.te * l)); world.add(g); it.m = { g, m, gl, k: 0, y: p.h + 1.35 }; }
  function freeItem(it) { if (!it.m) return; world.remove(it.m.g); it.m.gl.material.dispose(); it.m = null; }
  function burst(pos, color, n) { const p = new Float32Array(n * 3); const v = []; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; v.push([Math.cos(a) * (0.8 + Math.random() * 1.4), 1 + Math.random() * 2.6, Math.sin(a) * (0.8 + Math.random() * 1.4)]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color, size: 0.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.position.copy(pos); m.frustumCulled = false; world.add(m); bursts.push({ m, v, t: 0 }); }

  // --- Kameras ------------------------------------------------------------------------------------------------------
  const CAMS = ['regie', 'hinten', 'nah', 'ego', 'drohne']; let camMode = 'regie'; let shot = null; let shotT = 0; let camBlend = 1; const camPos = v3(); const camLook = v3(); let camInit = false; let shotCool = 14; let regieN = 0;
  const RIG = {
    hinten: () => ({ b: 6.2, y: 2.35, x: 0.4, la: 13, ly: 1.35, lx: 0.2, fov: 60 }), nah: () => ({ b: 4.2, y: 1.5, x: 0.8, la: 12, ly: 1.4, lx: 0.2, fov: 65 }), ego: () => ({ b: -0.14, y: 1.55, x: 0, la: 14, ly: -1.5, lx: 0.3, fov: 80 }), drohne: () => ({ b: 24, y: 15, x: 2.5, la: 26, ly: 0.5, lx: 0, fov: 54 }),
    seite: (t) => ({ b: -1.5 + t * 0.35, y: 1.35 + t * 0.05, x: 4.6, la: -0.4, ly: 1.05, lx: 0, fov: 50, solo: 1 }), vorne: (t) => ({ b: -7.5 + t * 0.25, y: 1.5 + t * 0.12, x: 1.9, la: 0, ly: 1.15, lx: 0, fov: 48, solo: 1 }), kran: (t) => ({ b: 34 - Math.min(t, 10) * 2.6, y: 27 - Math.min(t, 10) * 2.35, x: 5 - Math.min(t, 10) * 0.4, la: 40 - Math.min(t, 10) * 2.4, ly: 1.6, lx: 0, fov: 57 }) };
  let curS = 0; let lastS = null; let time = 0; let width = 0; let height = 0; let scale = stage.taa ? Q.start : 1; let ceilT = 0; let perfT = 0; let perfN = 0; let goodT = 0; let ceil = 1; const moveD = v3(); const stats = { ms: 0, scale: 1 }; let mateS = 3; let turn = 0;
  const gate = (s) => (s > TOWN - 28 && s < TOWN + 32) || (marks && s > GEO_ARCH_S - 24 && s < GEO_ARCH_S + 14);
  function regie(dt, st) {
    shotCool -= dt; if (shot) { shotT += dt; if (shotT > shot.d || (gate(curS) && shot.k !== 'nah')) { shot = null; shotCool = 24 + ((shotT * 977) % 1) * 12; camBlend = 1; } }
    if (!shot && shotCool <= 0 && !st.paused && !gate(curS + 15) && !gate(curS)) { const l = curS > TOWN ? ['nah', 'vorne', 'kran', 'nah'] : ['kran', 'seite', 'drohne', 'vorne', 'nah']; const k = l[regieN++ % l.length]; shot = { k, d: k === 'drohne' ? 13 : k === 'nah' ? 12 : 8 }; shotT = 0; camBlend = 1; }
  }
  const wp = (s, l, y) => { const p = at(s); const z = s < S0 ? s - S0 : s > G.length ? s - G.length : 0; return v3(p.e - p.tn * l + p.te * z, p.h + y, -(p.n + p.te * l + p.tn * z)); };
  const keepIn = (s, l, y) => { if (y > 14) return l; const w = Math.max(0.3, Math.min(G.clear(s, l > 0) - 0.7, s > 4840 && s < 5760 && l > 0 ? G.half(s, 1) + 1.5 : 30)); return clamp(l, -w, w); };
  // Hausmauern am Corso als Strecken: steht eine zwischen Kamera und Fahrer, rückt die Kamera näher heran
  const SIGHT = (() => { const M = new Map(); if (!marks) return M; for (const B of geo.data.bld) { const n = B[4]; const p = B[5]; let near = false; for (let i = 0; i < n && !near; i++) { const q = G.nearRoad(p[i * 2] / 10, p[i * 2 + 1] / 10); near = !!q && q.s > TOWN && Math.abs(q.l) < 12; } if (!near) continue; for (let i = 0; i < n; i++) { const j = (i + 1) % n; const w = [p[i * 2] / 10, p[i * 2 + 1] / 10, p[j * 2] / 10, p[j * 2 + 1] / 10]; for (const k of new Set([`${Math.floor(w[0] / 20)},${Math.floor(w[1] / 20)}`, `${Math.floor(w[2] / 20)},${Math.floor(w[3] / 20)}`, `${Math.floor((w[0] + w[2]) / 40)},${Math.floor((w[1] + w[3]) / 40)}`])) { if (!M.has(k)) M.set(k, []); M.get(k).push(w); } } } return M; })();
  function sight(ax, ay, bx, by) { // Anteil des Weges a → b, der frei ist
    let f = 1; const ci = Math.floor(ax / 20); const cj = Math.floor(ay / 20); const dx = bx - ax; const dy = by - ay; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const w of SIGHT.get(`${ci + i},${cj + j}`) || []) { const ex = w[2] - w[0]; const ey = w[3] - w[1]; const c = dx * ey - dy * ex; if (Math.abs(c) < 1e-9) continue; const t = ((w[0] - ax) * ey - (w[1] - ay) * ex) / c; const u = ((w[0] - ax) * dy - (w[1] - ay) * dx) / c; if (t > 0 && t < f && u >= -0.04 && u <= 1.04) f = t; } return f;
  }
  function updateCamera(dt, st) {
    if (camMode === 'regie') regie(dt, st); let k = camMode === 'regie' ? (shot ? shot.k : 'hinten') : camMode; if (gate(curS) && k !== 'ego') k = 'nah'; const R = RIG[k](shotT); const la = lane(curS); const s = curS; const sc = s - R.b - (k === 'ego' ? 1.5 * at(s).slope : 0); let yy = R.y; if (gate(sc) && yy > 4) yy = 4;
    const want = wp(sc, keepIn(clamp(sc, S0, G.length), la + R.x, yy), yy); const look = R.solo ? wp(s - R.la, la + R.lx, R.ly) : wp(s + R.la, keepIn(s + R.la, lane(s + R.la) * 0.5 + R.lx, R.ly), R.ly); const gy = G.height(want.x, -want.z) + 0.7; if (want.y < gy && !(sc > G.bridge[0] && sc < G.bridge[1])) want.y = gy;
    if (curS > TOWN + 4 && (k === 'hinten' || k === 'nah') && SIGHT.size) { const a = wp(s, la, 1.3); for (const side of [0.55, 0]) { const vx = want.x - a.x; const vz = want.z - a.z; const l = Math.hypot(vx, vz) || 1; const ox = (-vz / l) * side; const oz = (vx / l) * side; const f = Math.min(sight(a.x + ox * 0.8, -(a.z + oz * 0.8), want.x + ox, -(want.z + oz)), sight(a.x - ox * 0.8, -(a.z - oz * 0.8), want.x - ox, -(want.z - oz))); if (f < 1) { const m = Math.max(2.7 / l, f - 0.3 / l); if (m < 1) { want.x = a.x + vx * m; want.z = a.z + vz * m; want.y = a.y + (want.y - a.y) * (0.45 + 0.55 * m); } break; } } }
    const rate = !camInit || camBlend === 1 || k === 'ego' ? 1 : 1 - Math.exp(-dt * 5); camInit = true; camBlend = 0; if (rate === 1 && k !== 'ego') stage.cut(); if (rate === 1) { camPos.copy(want); camLook.copy(look); } else { camPos.add(moveD); camLook.add(moveD); camPos.lerp(want, rate); camLook.lerp(look, rate); }
    camera.position.copy(camPos); if (k === 'ego') camera.position.y += Math.sin((time * st.cad) / 60 * Math.PI * 2) * 0.012; camera.lookAt(camLook); if (k !== 'ego') camera.rotateZ(clamp(turn * 0.5, -0.04, 0.04)); const fov = R.fov + (camera.aspect < 0.8 ? 12 : 0); if (Math.abs(camera.fov - fov) > 0.02) { camera.fov += (fov - camera.fov) * (rate === 1 ? 1 : Math.min(1, dt * 2)); camera.updateProjectionMatrix(); }
    player.ego(k === 'ego');
  }
  function resize() { width = canvas.clientWidth || 640; height = canvas.clientHeight || 360; let d = Math.min(Q.dpr, window.devicePixelRatio || 1); d = Math.min(d, Math.sqrt(Q.px / (width * height))); renderer.setPixelRatio(Math.max(0.5, stage.taa ? d : d * scale)); renderer.setSize(width, height, false); stage.setScale(scale); camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix(); }
  // Rechen-Auflösung nach dem gemessenen Tempo: Ziel sind rund 55 Bilder pro Sekunde
  function adapt(dt) {
    if (opts.fixed) return; perfT += dt; perfN++; if (perfT < 1.2) return; const ms = (perfT / perfN) * 1000; perfT = 0; perfN = 0; const lo = stage.taa ? 0.5 : 0.5; const set = (v) => { scale = v; if (stage.taa) stage.setScale(v); else resize(); };
    if (ms > 28 && scale <= lo + 0.03 && stage.ease()) goodT = 0; else if (ms > 20.5 && scale > lo) { ceil = scale * 0.98; set(Math.max(lo, scale * (ms > 34 ? 0.78 : 0.9))); goodT = 0; } else if (ms < 17.6 && scale < Math.min(1, ceil) - 0.02) { goodT += 1.2; if (goodT > 5) { set(Math.min(1, ceil, scale * 1.08)); goodT = 0; } } else { goodT = 0; if (ms < 17.6) { ceilT += 1.2; if (ceilT > 40) { ceil = Math.min(1, ceil * 1.08); ceilT = 0; } } } stats.ms = ms; stats.scale = scale;
  }

  // --- Nahe Kacheln: feines Gitter und scharfes Luftbild nur rund um den Fahrer -----------------------------------------
  let dead = false; const queue = [];
  function near(s, all) {
    const p = at(s); const q = at(s + Q.near * 0.45); const d = (c) => { const x = (c.i + 0.5) * GEO_TILE; const y = (c.j + 0.5) * GEO_TILE; return Math.min(Math.hypot(x - p.e, y - p.n), Math.hypot(x - q.e, y - q.n)); };
    for (const c of corridor.values()) { const D = d(c); if (D < Q.near && c.state === 0) { c.state = 1; c.want = D; queue.push(c); } else if (D > Q.near + 190 && c.state === 2) drop(c); } queue.sort((a, b) => a.want - b.want); void all;
  }
  function drop(c) { world.remove(c.near); c.near.geometry.dispose(); c.near = null; c.h = null; c.low.visible = true; if (c.roof) { c.roof.material = matRoofFar; } if (c.tex) c.tex.dispose(); c.tex = null; nearMats.push(c.mat, c.rmat); c.mat = c.rmat = null; c.state = 0; }
  function grab(k) { for (let i = 0; i < nearMats.length; i++) if (nearMats[i].customProgramCacheKey() === k) return nearMats.splice(i, 1)[0]; return k === 'geo-ground' ? groundMat() : roofMat(); }
  function surface(e0, n0) { // Höhen aus der nahen Kachel, genau wie sie gezeichnet wird
    const c = corridor.get(key(Math.floor(e0 / GEO_TILE), Math.floor(n0 / GEO_TILE))); if (!c || !c.h) return null; const { p, V, st } = c.h; const E0 = c.i * GEO_TILE; const N0 = c.j * GEO_TILE; const y = (a, b) => p[((b + 1) * V + a + 1) * 3 + 1];
    return (e, n) => { const x = clamp((e - E0) / st, 0, V - 3.001); const z = clamp((n - N0) / st, 0, V - 3.001); const i = Math.floor(x); const j = Math.floor(z); const f = x - i; const g = z - j; return f + g < 1 ? y(i, j) * (1 - f - g) + y(i + 1, j) * f + y(i, j + 1) * g : y(i + 1, j + 1) * (f + g - 1) + y(i, j + 1) * (1 - f) + y(i + 1, j) * (1 - g); };
  }
  function buildNear(c) { // ein Stück pro Bild, damit nichts ruckelt
    const nn = opts.quality === 'sparsam' ? 32 : 48; const tg = tileGeo(c.i, c.j, nn); const g = geoOf([tg]); own.pop(); c.h = { p: tg.pos, V: nn + 3, st: GEO_TILE / nn }; c.mat = grab('geo-ground'); c.rmat = grab('geo-roof'); c.mat.userData.uni.uNk.value = 0; c.rmat.userData.uni.uNk.value = 0; c.near = new THREE.Mesh(g, c.mat); c.near.receiveShadow = Q.shadow > 0; world.add(c.near); c.low.visible = false; c.state = 2;
    geoImage(`${c.dir}n_${c.i}_${c.j}.jpg${geo.v}`).then((im) => { if (dead || c.state !== 2 || !c.mat) return; c.tex = texOf(im, aniso); c.mat.userData.uni.uNear.value = c.tex; c.rmat.userData.uni.uNear.value = c.tex; c.fade = 0; if (c.roof) c.roof.material = c.rmat; }).catch(() => { /* Bild fehlt (offline): grobes Luftbild bleibt */ });
  }

  // --- Bild für Bild -------------------------------------------------------------------------------------------------------
  let vegS = -1e9; const place = (m, s, l) => { const p = at(s); const w = G.half(s, l > 0); const cr = s < TOWN - 60 ? 0.05 * (1 - Math.min(1, Math.abs(l) / w)) : 0; m.position.set(p.e - p.tn * l, p.h + roadY + cr + 0.004, -(p.n + p.te * l)); m.rotation.order = 'YXZ'; m.rotation.y = p.yaw; m.rotation.x = Math.atan(p.slope); };
  function frame(dt, st) {
    dt = Math.min(0.1, dt); time += dt; U.uTime.value = time % 4000; curS = clamp(S0 + st.dist, S0, G.length - 0.5); const jump = lastS === null || Math.abs(curS - lastS) > 70;
    if (jump) { camInit = false; queue.length = 0; for (const c of corridor.values()) if (c.state === 1) c.state = 0; near(curS, true); for (let i = 0; i < 9 && queue.length; i++) buildNear(queue.shift()); for (const it of items) { if (it.m) freeItem(it); it.state = it.s < curS - 2 ? it.state || 3 : 0; } npcs.forEach((n, i) => { n.ds = 70 + i * 140; }); for (const t of traffic) t.s = -1e4; } else { if (queue.length) buildNear(queue.shift()); if (Math.floor(curS / 12) !== Math.floor(lastS / 12)) near(curS); }
    lastS = curS; for (const c of corridor.values()) if (c.tex && c.fade < 1) { c.fade = Math.min(1, c.fade + dt * 2.5); c.mat.userData.uni.uNk.value = c.fade; c.rmat.userData.uni.uNk.value = c.fade; }
    if (Math.abs(curS - vegS) > (opts.quality === 'mittel' ? 7 : 9)) { vegS = curS; plants.fill(curS + 12); if (people) { const q = at(curS + 20); people.fill(q.e, q.n); } }
    if (people) people.update(dt, curS, jump, st.v);
    // Fahrer
    const h0 = at(curS - 4).yaw; const h1 = at(curS + 6).yaw; let c = h1 - h0; if (c > Math.PI) c -= 2 * Math.PI; if (c < -Math.PI) c += 2 * Math.PI; turn += (c / 10 - turn) * Math.min(1, dt * 4); const old = player.root.position.clone(); place(player.root, curS, lane(curS)); moveD.subVectors(player.root.position, old); if (jump) moveD.set(0, 0, 0); player.update(dt, st.v, st.paused ? 0 : st.cad, st.rel, -turn * st.v * 0.9);
    const lead = clamp(seriesAt(route.d, st.tw) - st.dist, -20, 30) + 3 + Math.sin(time * 0.13) * 1.1; mateS += (lead - mateS) * Math.min(1, dt * 1.5); const ms = curS + mateS; const ml = lane(ms) + (G.half(ms, true) + G.half(ms, false) > 4.6 ? 1.25 : 0.9); place(mate.root, ms, ml); mate.update(dt, st.v, st.paused ? 0 : 82 + Math.sin(time * 0.05) * 4, st.rel, -turn * st.v * 0.9); mate.label.visible = camMode !== 'ego' || mateS > 3; mate.root.visible = ms < G.length - 1;
    const nom = seriesAt(route.v, st.tw); for (const n of npcs) { const want = nom * (st.rel > 0.8 ? n.f * 0.86 : n.f + 0.06); n.v += (want - n.v) * Math.min(1, dt * 0.4); if (st.paused) n.v += (Math.max(n.v, 3) - n.v) * dt; n.ds += (n.v - st.v) * dt; if (n.ds < -30) n.ds = 190 + ((n.f * 9973 + time) % 1) * 160; if (n.ds > 380) n.ds = 360; const s = curS + n.ds; const vis = s > S0 + 1 && s < G.length - 2; n.m.root.visible = vis; if (vis) { place(n.m.root, s, lane(s) - 0.15); if (n.ds < 80) n.m.update(dt, n.v, n.cad, 0.8, 0); } }
    for (const t of traffic) { const on = curS > WAY.traffic[0] - 130 && curS < WAY.traffic[1] - 400; t.s -= t.v * dt; if (t.s < curS - 60) { t.m.visible = false; t.wait -= dt; if (on && t.wait < 0) { const s = Math.min(WAY.traffic[1], curS + 420); if (s > WAY.traffic[0]) { t.s = s; t.wait = 6 + (Math.sin(time * 7.7) + 1) * 9; } } } else { t.m.visible = t.s > WAY.traffic[0] - 40 && t.s < WAY.traffic[1] + 5; if (t.m.visible) placeCar(t.m, t.s, G.half(t.s, true) * 0.5, true); } }
    for (const it of items) { const d = it.s - curS; if (it.state === 0 && d < 140 && d > -3 && !it.m) spawnItem(it); if (!it.m) continue; it.m.g.position.y = it.m.y + Math.sin(time * 2 + it.i) * 0.08; it.m.m.rotation.y = time * 1.6 + it.i; it.m.gl.material.opacity = 0.32 + 0.12 * Math.sin(time * 3 + it.i); if (it.state === 0 && d < 0.8) { const hit = st.hit; const gold = hit && st.cadHit; it.state = hit ? (gold ? 2 : 1) : 3; if (hit) { burst(it.m.g.position, gold ? '#ffd23e' : itemGlow, gold ? 40 : 24); freeItem(it); } if (onItem) onItem(it, hit, gold); } if (it.m && it.state === 3) { it.m.k += dt; it.m.g.scale.setScalar(Math.max(0.01, 1 - it.m.k * 1.6)); if (it.m.k > 0.6 || d < -8) freeItem(it); } }
    for (let i = bursts.length - 1; i >= 0; i--) { const b = bursts[i]; b.t += dt; const p = b.m.geometry.attributes.position; b.v.forEach((v, k) => p.setXYZ(k, v[0] * b.t, v[1] * b.t - 2.4 * b.t * b.t, v[2] * b.t)); p.needsUpdate = true; b.m.material.opacity = Math.max(0, 1 - b.t / 0.9); if (b.t > 0.9) { world.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); bursts.splice(i, 1); } }
    for (const g of gates) if (!g.done && g.s < curS && g.s > curS - 12) { g.done = true; if (onGate) onGate(g); }
    updateCamera(dt, st); { const d = camera.getWorldDirection(v3()); plants.grass(camera.position.x + d.x * Q.grassR * 0.55, -(camera.position.z + d.z * Q.grassR * 0.55), surface, jump); if (jump) { stage.refreshFar(); stage.cut(); } }
    if (Q.shadow) { const d = camera.getWorldDirection(v3()); const f = Math.hypot(d.x, d.z) || 1; const c = camera.position; const y = at(curS).h; const near = v3(c.x + (d.x / f) * Q.shR * 0.72, y, c.z + (d.z / f) * Q.shR * 0.72); const a = at(curS + Q.shFarR * 0.45); const pp = player.root.position; const mp = mate.root.position; const pts = [pp]; if (mate.root.visible) pts.push(mp); for (const n of npcs) { const on = n.m.root.visible && n.m.root.position.distanceTo(pp) < 22; n.m.shadow(on); if (on) pts.push(n.m.root.position); } for (const t of traffic) { const on = t.m.visible && t.m.position.distanceTo(pp) < 24; t.m.castShadow = on; if (on) pts.push(t.m.position); } if (people) for (const w of people.walkers) { const on = w.q.visible && w.root.position.distanceTo(pp) < 13; w.q.castShadow = on; if (on) pts.push(w.root.position); } let R = 0; const ct = v3(); for (const q of pts) ct.add(q); ct.divideScalar(pts.length); for (const q of pts) R = Math.max(R, q.distanceTo(ct)); R += 1.9; R = R < 6 ? 6 : R < 12 ? 12 : 26; ct.y += 0.6; stage.aim(near, v3(a.e, a.h, -a.n), ct, R); }
    adapt(dt); stage.render();
  }
  const gates = []; { let t = 0; let last = 0; for (const q of ride.segments) { const p = q.power === undefined ? 0 : q.power; if (p >= 0.9 && last < p - 0.03) gates.push({ s: S0 + sAtT(t), done: false }); last = p; t += q.duration; } }
  function setCamera(m) { if (CAMS.includes(m)) { camMode = m; shot = null; shotCool = 20; camBlend = 1; } return camMode; }
  const nextCamera = () => setCamera(CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]);
  function playShot(k, d = 8) { if (camMode === 'regie' && RIG[k] && !gate(curS)) { shot = { k, d }; shotT = 0; camBlend = 1; } }
  function snapshot(w = 720, h = 480, q = 0.82) { stage.show(); const c = document.createElement('canvas'); c.width = w; c.height = h; const k = Math.max(w / canvas.width, h / canvas.height); const sw = w / k; const sh = h / k; c.getContext('2d').drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, w, h); return c.toDataURL('image/jpeg', q); }
  function warmup() { stage.compile(); }
  function dispose() { dead = true; for (const it of items) freeItem(it); for (const c of corridor.values()) { if (c.near) c.near.geometry.dispose(); if (c.tex) c.tex.dispose(); } player.free(); mate.free(); for (const n of npcs) n.m.free(); riders.dispose(); plants.dispose(); stage.dispose(); kit.dispose(); for (const o of own) if (o.dispose) o.dispose(); renderer.dispose(); }
  const ambience = () => ({ night: 0, sea: 0, snow: 0, tunnel: 0, lava: 0, desert: 0, storm: 0 });
  return { frame, resize, dispose, warmup, setCamera, nextCamera, playShot, snapshot, ambience, get camera() { return camMode; }, items, stats, CAMS, renderer, get info() { return renderer.info.render; }, sAtMin: (m) => sAtT(m * 60), _: { people, camera, world, G, corridor, stage, plants, uGk, houses } };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createGeoGround, geoMerge, geoVeg, geoWoods };
