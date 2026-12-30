/* Velotrainer – 3D-Ansicht der echten Strecken in wahren Koordinaten.
   Gelände, Luftbild, Hausumrisse, Dächer, Bäume und Rebzeilen kommen aus vermessenen Daten (Ordner geo/, siehe CLAUDE.md).
   Achsen: x = Osten, y = Höhe über Meer, z = −Norden; 1 Einheit = 1 Meter. Gleiche Schnittstelle wie createWorldView. */
'use strict';

const GEO_TILE = 128;
const GEO_DATA_VERSION = 1;   // erhöhen, wenn sich Dateien in geo/ ändern
const GEO_QUALITY = {
  hoch: { dpr: 2, px: 2.4e6, shadow: 2048, shR: 75, mid: 4096, trees: [60, 260], vines: [48, 420], grass: 5200, leaf: 1, near: 300, npc: 3, far: 1 },
  mittel: { dpr: 1.25, px: 1.3e6, shadow: 1024, shR: 55, mid: 2048, trees: [38, 170], vines: [30, 280], grass: 2600, leaf: 0.7, near: 230, npc: 2, far: 1 },
  sparsam: { dpr: 1, px: 0.7e6, shadow: 0, shR: 40, mid: 2048, trees: [22, 110], vines: [18, 180], grass: 700, leaf: 0.5, near: 170, npc: 1, far: 1 },
};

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
async function loadGeoData(name, version) {
  const dir = `./geo/${name}/`; const v = `?v=${version}`;
  const [data, veg, wood, dem, far, ...mid] = await Promise.all([
    fetch(`${dir}data.json${v}`).then((r) => { if (!r.ok) throw new Error('Streckendaten fehlen'); return r.json(); }),
    fetch(`${dir}veg.bin${v}`).then((r) => r.arrayBuffer()),
    fetch(`${dir}woods.bin${v}`).then((r) => r.arrayBuffer()),
    geoImage(`${dir}dem.png${v}`), geoImage(`${dir}far.png${v}`),
    ...[0, 1].flatMap((i) => [0, 1].map((j) => geoImage(`${dir}m_${i}_${j}.jpg${v}`))),
  ]);
  const n = new DataView(veg); const nt = n.getUint32(0, true); const nv = n.getUint32(4, true); let o = 8;
  const trees = { n: nt, x: new Int16Array(veg, o, nt), y: new Int16Array(veg, o + nt * 2, nt), d: new Uint8Array(veg, o + nt * 4, nt * 5) }; o += nt * 9; if (o % 2) o++;
  const vines = { n: nv, x: new Int16Array(veg, o, nv), y: new Int16Array(veg, o + nv * 2, nv), d: new Uint8Array(veg, o + nv * 4, nv * 2) };
  const nw = new DataView(wood).getUint32(0, true); const woods = { n: nw, x: new Int16Array(wood, 4, nw), y: new Int16Array(wood, 4 + nw * 2, nw), d: new Uint8Array(wood, 4 + nw * 4, nw * 4) };
  return { data, dir, v, trees, vines, woods, mid, dem: geoHeights(dem, data.dem.w, data.dem.h, data.dem.base, data.dem.step), far: geoHeights(far, data.far.w, data.far.h, 0, 0.1) };
}

// --- Gelände und Strasse (reine Rechnung) ---------------------------------------------------
function createGeoGround(geo) {
  const { data } = geo; const D = data.dem; const F = data.far; const R = data.road; const N = R.x.length; const ST = 2;
  const rx = Float64Array.from(R.x, (v) => v / 100); const rn = Float64Array.from(R.y, (v) => v / 100); const rh = Float64Array.from(R.h, (v) => v / 100);
  const length = data.length; const TOWN = data.town || 6375; const bridge = data.bridge || [5948, 6047];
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
  const WB = [[0, 2.7], [900, 2.7], [960, 2.9], [2735, 2.9], [2800, 3.4], [4740, 3.4], [4830, 4], [5900, 3.8], [6280, 3.8], [6310, 4.4], [6375, 4.4]];
  function wBase(s) { for (let i = 1; i < WB.length; i++) if (s < WB[i][0]) { const [a, b] = [WB[i - 1], WB[i]]; return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]); } return 4.4; }
  function clear(s, left) { const i = Math.min(N - 1, Math.max(0, Math.round(s / ST))); return (left ? R.wl : R.wr)[i] / 10; }
  const half = (s, left) => { if (s < TOWN - 25) return wBase(s); const c = Math.min(9, clear(s, left) + 0.25); return c + (wBase(s) - c) * (1 - sm(TOWN - 25, TOWN + 3, s)); };
  function at(s) {
    const q = Math.min(length - 0.01, Math.max(0, s)) / ST; const i = Math.min(N - 2, Math.floor(q)); const f = Math.min(1.5, q - i); const g = (A, k) => A[Math.min(N - 1, Math.max(0, k))];
    const e = cub(g(rx, i - 1), g(rx, i), g(rx, i + 1), g(rx, i + 2), f); const n = cub(g(rn, i - 1), g(rn, i), g(rn, i + 1), g(rn, i + 2), f); const h = cub(g(rh, i - 1), g(rh, i), g(rh, i + 1), g(rh, i + 2), f);
    const a = Math.max(0, i - 1); const b = Math.min(N - 1, i + 2); let te = (rx[Math.min(N - 1, i + 1)] - rx[Math.max(0, i - 1)]) * (1 - f) + (rx[b] - rx[Math.max(0, i)]) * f; let tn = (rn[Math.min(N - 1, i + 1)] - rn[Math.max(0, i - 1)]) * (1 - f) + (rn[b] - rn[Math.max(0, i)]) * f; void a;
    const l = Math.hypot(te, tn) || 1; te /= l; tn /= l;
    return { e, n, h, te, tn, yaw: Math.atan2(-te, tn), slope: (g(rh, i + 1) - g(rh, i - 1)) / (2 * ST) };
  }
  const hash = new Map(); const key = (a, b) => a * 4096 + b;
  for (let i = 0; i < N; i++) { const k = key(Math.floor(rx[i] / 16) + 1000, Math.floor(rn[i] / 16) + 1000); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(i); }
  function nearRoad(e, n) {   // nächster Punkt der Strasse im Umkreis von rund 20 m
    const a = Math.floor(e / 16) + 1000; const b = Math.floor(n / 16) + 1000; let best = 1e9; let bi = -1;
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const l = hash.get(key(a + p, b + q)); if (l) for (const i of l) { const d = (rx[i] - e) ** 2 + (rn[i] - n) ** 2; if (d < best) { best = d; bi = i; } } }
    if (bi < 0) return null;
    const j = Math.min(N - 2, Math.max(1, bi)); let te = rx[j + 1] - rx[j - 1]; let tn = rn[j + 1] - rn[j - 1]; const L = Math.hypot(te, tn); te /= L; tn /= L; const dx = e - rx[bi]; const dn = n - rn[bi]; const t = dx * te + dn * tn; const l = -dx * tn + dn * te;
    return { s: bi * ST + t, l, d: Math.sqrt(best), h: rh[bi] + (t * (rh[j + 1] - rh[j - 1])) / (2 * ST) };
  }
  function height(e, n) {
    const h = demH(e, n); const q = nearRoad(e, n); if (!q || (q.s > bridge[0] && q.s < bridge[1])) return h;
    const d = Math.abs(q.l) < q.d * 0.7 ? q.d : Math.abs(q.l); const w = half(q.s, q.l > 0) + (q.s < TOWN ? 1.4 : 0.6) + (q.s > 6270 && q.s < TOWN + 4 ? (q.l > 0 ? 9 : 2.4) : 0); const k = sm(w, w + (q.s < TOWN ? 9 : 5), d);
    return (q.h - 0.07) * (1 - k) + h * k;
  }
  return { at, height, demH, farH, nearRoad, half, clear, length, N, ST, rx, rn, rh, TOWN, bridge, sm };
}

// --- Schattierung ---------------------------------------------------------------------------
const GEO_SKY = `
uniform vec3 uSun; uniform float uHz; uniform sampler2D uNoise; uniform float uTime;
vec3 skyCol(vec3 d){ float h=max(d.y,0.0); vec3 c=mix(vec3(0.60,0.755,0.90),vec3(0.115,0.29,0.66),pow(smoothstep(0.0,0.85,h),0.52)); float s=max(dot(d,uSun),0.0); return c+vec3(1.0,0.86,0.66)*(0.10*pow(s,5.0)+0.22*pow(s,48.0)); }
vec3 haze(vec3 c, vec3 w){ vec3 v=w-cameraPosition; float D=length(v); float f=1.0-exp(-D*uHz*(0.35+0.65*exp(-max(w.y-280.0,0.0)*0.0016))); vec3 d=v/max(D,0.001); d.y=max(d.y,0.03); return mix(c,skyCol(normalize(d))*vec3(0.90,0.95,1.0),f); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }`;

const GEO_FACADE = `
varying vec2 vF; flat varying vec4 vS; flat varying vec3 vC; flat varying vec2 vG; varying float vZ; flat varying float vSl;
float bx(float x,float a,float b){ float w=fwidth(x)*0.75+0.0005; return smoothstep(a-w,a+w,x)*(1.0-smoothstep(b-w,b+w,x)); }
float rect(vec2 p,vec2 a,vec2 b){ return bx(p.x,a.x,b.x)*bx(p.y,a.y,b.y); }
float archM(vec2 p,float w,float y0,float y1){ float r=w; float w1=fwidth(p.y)*0.75+0.0005; float b=bx(p.x,-w,w)*bx(p.y,y0,y1-r); float c=(1.0-smoothstep(r-w1,r+w1,length(p-vec2(0.0,y1-r))))*step(y1-r,p.y); return max(b,c); }
vec3 brick(vec2 p,vec3 c,float far,float seed){ float row=floor(p.y/0.075); vec2 q=vec2(p.x/0.27+0.5*mod(row,2.0),p.y/0.075); vec2 f=fract(q); vec2 fw=vec2(fwidth(p.x),fwidth(p.y)); float mx=(1.0-smoothstep(0.0,0.10,f.x)*smoothstep(1.0,0.90,f.x))*clamp(0.020/(fw.x+1e-4)-0.35,0.0,1.0); float my=(1.0-smoothstep(0.0,0.2,f.y)*smoothstep(1.0,0.8,f.y))*clamp(0.018/(fw.y+1e-4)-0.35,0.0,1.0); float m=1.0-max(mx,my); far=max(far,smoothstep(0.05,0.14,fw.x)); float r=h21(floor(q)+seed); vec3 b=c*(0.72+0.5*r); b=mix(vec3(0.42,0.38,0.31),b,m); return mix(b,c*0.93,far); }
vec3 rubble(vec2 p,vec3 c,float far,float seed,float sz){ float row=floor(p.y/sz); float o=h21(vec2(row,seed)); float w=sz*(1.2+1.5*o); float q=p.x/w+o*7.0; vec2 f=vec2(fract(q),fract(p.y/sz)); vec2 e=vec2(f.x*w,f.y*sz); vec2 fw=vec2(fwidth(p.x),fwidth(p.y)); float jx=(1.0-smoothstep(0.004,0.026,min(e.x,w-e.x)))*clamp(0.030/(fw.x+1e-4)-0.45,0.0,1.0); float jy=(1.0-smoothstep(0.004,0.026,min(e.y,sz-e.y)))*clamp(0.030/(fw.y+1e-4)-0.45,0.0,1.0); far=max(far,smoothstep(sz*0.45,sz*1.3,fw.x)); float r=h21(vec2(floor(q),row)+seed); vec3 b=c*(0.70+0.52*r)*(0.86+0.28*texture2D(uNoise,p*0.7).b); b=mix(b,c*0.50,max(jx,jy)); return mix(b,c*0.9,far); }
vec3 facade(out float gl){
  gl=0.0; float u=vF.x,v=vF.y,L=vG.x,H=vG.y; float st=floor(vS.x+0.5); float seed=vS.y; bool front=vS.z>0.5; bool plain=vS.w<0.5; vec2 p=vec2(u,v); vec3 c=vC;
  float px=max(fwidth(u),fwidth(v)); float far=smoothstep(0.012,0.05,px); float farS=smoothstep(0.05,0.22,px); vec4 n=texture2D(uNoise,p*0.045+seed*0.37); vec4 n2=texture2D(uNoise,p*0.31+seed*0.61);
  vec3 base=c;
  if(st<1.5||st==5.0||st==6.0){ base=c*(0.86+0.22*n.r+0.10*(n2.g-0.5)); base=mix(base,base*vec3(0.80,0.78,0.74),smoothstep(0.55,0.85,n.a)*0.5); if(st==1.0){ float pe=smoothstep(0.62,0.70,n.g+0.15*n2.r-0.10*smoothstep(0.0,3.0,v)); base=mix(base,brick(p,vec3(0.36,0.235,0.155),far,seed),pe*0.8); } }
  else if(st==2.0||st==12.0){ base=brick(p,c,far,seed)*(0.74+0.46*n.r); base=mix(base,vec3(0.40,0.36,0.28)*(0.8+0.4*n2.g),smoothstep(0.56,0.80,n.a)*(st==12.0?0.65:0.30)); }
  else if(st==3.0||st==9.0) base=rubble(p,c,farS,seed,st==9.0?0.45:0.42)*(0.86+0.26*n.r);
  else if(st==4.0||st==11.0) base=rubble(p,c,farS,seed,0.24)*(0.80+0.36*n.r);
  else if(st==7.0){ float row=floor(v/0.62); float f=fract(v/0.62); base=brick(p,c,far,seed)*(0.70+0.5*n.r); base*=mix(1.0,mix(1.30,0.62,smoothstep(0.35,0.62,f)),0.75); base*=0.9+0.2*h21(vec2(row,3.0)); }
  else if(st==8.0) base=c*(0.86+0.22*n.r);
  else if(st==13.0){ base=brick(p,c,far,seed)*(0.80+0.36*n.r); vec2 q=vec2(mod(u,11.0)-5.5,v-(H-1.4)); float a=archM(q,3.9,-30.0,-1.2); base=mix(base,vec3(0.035,0.03,0.025),a); base=mix(base,vec3(0.42,0.36,0.27),(archM(q,4.4,-30.0,-0.7)-a)*0.8); }
  float under=smoothstep(H-0.9,H-0.05,v); base*=1.0-0.38*under;                    // Schatten der Traufe
  base*=mix(0.70,1.0,smoothstep(0.0,0.9,front?vZ:v)); base*=0.965+0.07*texture2D(uNoise,vec2(u*0.22,v*0.025)+seed).g;   // Laufspuren
  if(plain||st>=11.0||(front?vZ:v)<0.02) return base;
  if(st==7.0){ // Dom: drei Türen, Fenster, Backsteinreihen
    if(front){ float x=u-L*0.5; float d=rect(vec2(x,v),vec2(-1.3,0.9),vec2(1.3,6.2))+rect(vec2(abs(x),v),vec2(9.6,0.9),vec2(11.2,4.6)); float fr=rect(vec2(x,v),vec2(-1.8,0.6),vec2(1.8,6.9))+rect(vec2(abs(x),v),vec2(9.1,0.6),vec2(11.7,5.1)); base=mix(base,vec3(0.40,0.33,0.24),clamp(fr-d,0.0,1.0)*0.7); base=mix(base,vec3(0.055,0.02,0.018),clamp(d,0.0,1.0)); float w=archM(vec2(x,v),1.4,13.0,16.6); base=mix(base,vec3(0.05,0.06,0.07),w); base=mix(base,vec3(0.03),rect(vec2(abs(x),v),vec2(9.4,11.0),vec2(10.8,13.0))); }
    return base; }
  if(st==8.0){ // Sant'Agostino: Pilaster, Portal, Rosette, Gesimse
    if(front){ float x=u-L*0.5; vec3 li=c*1.12; float pil=0.0; for(int i=0;i<3;i++){ float a=2.4+float(i)*3.1; pil+=bx(abs(x),a-0.32,a+0.32); } base=mix(base,li,clamp(pil,0.0,1.0)*step(0.8,v)*0.9); base*=1.0-0.25*clamp(bx(abs(x),2.76,2.9)+bx(abs(x),5.86,6.0)+bx(abs(x),8.96,9.1),0.0,1.0); base=mix(base,li*1.08,bx(v,7.2,8.0)+bx(v,13.1,13.8)); base*=1.0-0.35*(bx(v,7.05,7.2)+bx(v,12.95,13.1)); float d=archM(vec2(x,v),1.15,0.0,3.6); float fr=archM(vec2(x,v),1.75,0.0,4.4)+rect(vec2(x,v),vec2(-1.9,4.3),vec2(1.9,5.9)); base=mix(base,li*0.93,clamp(fr,0.0,1.0)*0.8); base=mix(base,vec3(0.10,0.055,0.03),d); float r=length(vec2(x,v-10.4)); base=mix(base,li,1.0-smoothstep(1.5,1.56,r)); base=mix(base,vec3(0.04,0.05,0.06),1.0-smoothstep(1.05,1.1,r)); for(int i=0;i<2;i++){ float a=3.95+float(i)*3.1; base=mix(base,base*0.62,archM(vec2(abs(x)-a,v),0.8,2.0,6.2)*0.8); base=mix(base,base*0.66,archM(vec2(abs(x)-a,v),0.7,8.8,12.3)*0.8); } }
    return base; }
  if(st==9.0||L<2.2) return base;
  // Geschosse und Achsen
  float fl=max(1.0,floor((H-0.4)/(st==3.0?3.9:3.1)+0.35)); float fh=(H-0.35)/fl; float bw=st==3.0?3.5:st==5.0?3.2:2.9+0.7*fract(seed*7.13); float m=max(1.0,floor((L-0.5)/bw)); float b=L/m; float ci=floor(u/b); float fi=clamp(floor(v/fh),0.0,fl-1.0); vec2 q=vec2(u-(ci+0.5)*b,v-fi*fh); float rnd=h21(vec2(ci,fi)+floor(seed*91.0)); float rn2=h21(vec2(ci,fi+7.0)+floor(seed*37.0)); float hs=fract(seed*13.7);
  vec3 trim=st==2.0?vec3(0.50,0.42,0.30):st==4.0?vec3(0.44,0.37,0.26):mix(c*1.12,vec3(0.62,0.55,0.43),0.55);
  vec3 shut=hs<0.38?vec3(0.065,0.115,0.080):hs<0.62?vec3(0.135,0.075,0.042):hs<0.80?vec3(0.10,0.115,0.125):vec3(0.21,0.145,0.09); if(st==5.0) shut=vec3(0.16,0.09,0.05);
  if(st==6.0){ float d=rect(q,vec2(-min(1.5,b*0.36),0.0),vec2(min(1.5,b*0.36),min(2.5,H-0.6)))*step(rnd,0.55); base=mix(base,vec3(0.13,0.10,0.075)*(0.7+0.5*fract(q.x*4.0)),d); return base; }
  bool gf=fi<0.5; bool top=fi>fl-1.5&&fl>2.5; float ww=st==3.0?0.62:st==5.0?0.68:0.50; float y0=st==3.0?1.15:0.95; float y1=min(fh-0.42,y0+(st==3.0?2.05:1.50)); if(top){ y0=st==3.0?1.2:1.0; y1=min(fh-0.35,y0+(st==3.0?1.2:1.15)); }
  if(st==3.0&&!gf){ float s1=bx(v,fi*fh+0.0,fi*fh+0.34); base=mix(base,trim*1.05,s1); base*=1.0-0.3*bx(v,fi*fh-0.08,fi*fh); }
  if(st==3.0&&gf){ float f=fract(v/0.52); base*=mix(1.0,0.45,(1.0-smoothstep(0.03,0.09,f))*(1.0-farS)); float g=fract(u/1.05+0.5*mod(floor(v/0.52),2.0)); base*=mix(1.0,0.5,(1.0-smoothstep(0.015,0.05,g))*(1.0-farS)); }
  float corn=bx(v,H-0.42,H-0.12); base=mix(base,trim*0.82,corn*(st==3.0?0.95:0.6));
  if(gf&&front){
    float sh=(v-vZ)+((ci+0.5)*b-u)*vSl; q.y=v-sh; float room=fh-sh; if(room<2.35) return base;
    if(rnd<0.44){ // Portal oder Ladenbogen
      float w=rnd<0.20?1.25:0.72; w=min(w,b*0.40); float hh=min(room-0.35,rnd<0.20?3.0:2.65); float o=archM(q,w,0.0,hh); float fr=archM(q,w+0.27,0.0,hh+0.27); float vou=0.80+0.35*h21(vec2(floor(atan(q.x,q.y-(hh-w))*5.0),floor(q.y*2.4))+seed); base=mix(base,trim*vou,clamp(fr-o,0.0,1.0));
      vec3 dr; if(rnd<0.20){ float ry=smoothstep(0.7,0.72,q.y); dr=mix(vec3(0.12,0.07,0.04),mix(vec3(0.045,0.045,0.045),vec3(0.17,0.12,0.065),smoothstep(0.7,2.4,q.y)*(0.35+0.5*rn2))*(1.0-0.35*bx(fract(q.y/0.55),0.0,0.10)),ry); dr=mix(dr,vec3(0.10,0.06,0.035),clamp(bx(abs(q.x),0.0,0.035)+bx(q.y,2.05,2.13),0.0,1.0)); gl=o*ry*0.5; } else { dr=vec3(0.155,0.085,0.042)*(0.75+0.35*fract(q.x*7.0+0.5)); dr*=1.0-0.45*(bx(abs(q.x),0.0,0.014)+bx(fract(q.y/0.62),0.0,0.05)); }
      dr*=mix(0.45,1.0,smoothstep(0.0,0.30,min(w-abs(q.x),hh-q.y))); return mix(base,dr,o); }
    if(rnd<0.74){ float a=rect(q,vec2(-0.40,1.35),vec2(0.40,2.25)); float fr=rect(q,vec2(-0.54,1.21),vec2(0.54,2.39)); base=mix(base,trim,clamp(fr-a,0.0,1.0)); vec3 g=vec3(0.03,0.034,0.04); float bars=clamp(bx(abs(fract(q.x/0.16)-0.5),0.0,0.07)+bx(abs(fract(q.y/0.22)-0.5),0.0,0.05),0.0,1.0)*(1.0-far); g=mix(g,vec3(0.09,0.08,0.07),bars); return mix(base,g,a); }
    return base; }
  float skip=gf?0.75:st==3.0?0.0:st==5.0?0.10:0.26; if(rnd<skip&&(gf||mod(ci+fi,2.0)>0.5)){ if(!gf&&st!=5.0&&rn2>0.45){ float bw1=rect(q,vec2(-ww,y0),vec2(ww,y1)); base=mix(base,trim*0.95,clamp(rect(q,vec2(-ww-0.15,y0-0.13),vec2(ww+0.15,y1+0.15))-bw1,0.0,1.0)*0.9); base*=1.0-0.10*bw1; } return base; }
  float win=rect(q,vec2(-ww,y0),vec2(ww,y1)); float fr=rect(q,vec2(-ww-0.15,y0-0.13),vec2(ww+0.15,y1+0.15)); base=mix(base,trim*(0.92+0.2*n2.g),clamp(fr-win,0.0,1.0)*((st==0.0||st==5.0)?0.75:0.95)); base*=1.0-0.35*rect(q,vec2(-ww-0.2,y0-0.24),vec2(ww+0.2,y0-0.13));
  if(st==3.0&&!top){ base=mix(base,trim*1.08,rect(q,vec2(-ww-0.34,y1+0.22),vec2(ww+0.34,y1+0.42))); base*=1.0-0.4*rect(q,vec2(-ww-0.34,y1+0.42),vec2(ww+0.34,y1+0.47)); }
  bool shOn=st!=3.0&&hs<0.93; float lam=1.0-0.38*(1.0-far)*smoothstep(0.55,0.75,fract(q.y/0.075));
  if(shOn){ if(rn2<0.30){ float s1=win; vec3 k=shut*lam*(1.0-0.6*bx(abs(q.x),0.0,0.018)); base=mix(base,k,s1); return base; } float s2=bx(abs(q.x),ww+0.02,min(ww*2.0+0.02,b*0.5-0.03))*bx(q.y,y0-0.03,y1+0.03); base=mix(base,shut*1.12*lam,s2); base*=1.0-0.35*bx(abs(q.x),ww*2.0+0.02,ww*2.0+0.10)*bx(q.y,y0,y1); }
  vec3 V=normalize(cameraPosition-vW); vec3 rf=skyCol(normalize(vec3(-V.x,0.35+abs(V.y),-V.z))); vec3 g=mix(vec3(0.022,0.026,0.032),vec3(dot(rf,vec3(0.33)))*vec3(0.50,0.54,0.60),0.10+0.32*rn2*pow(1.0-abs(V.y),2.0)); g=mix(g,vec3(0.34,0.32,0.28),step(0.72,rn2)*bx(abs(q.x),ww*0.35,ww)*0.45);
  float fm=clamp(bx(abs(q.x),0.0,0.032)+bx(abs(q.x),ww-0.07,ww)+bx(q.y,y0,y0+0.06)+bx(q.y,y1-0.07,y1)+bx(q.y,y0+(y1-y0)*0.62,y0+(y1-y0)*0.62+0.035),0.0,1.0); g=mix(g,hs<0.5?vec3(0.46,0.44,0.40):vec3(0.14,0.08,0.045),fm); g*=mix(0.35,1.0,smoothstep(0.0,0.22,min(y1-q.y,ww-q.x))); return mix(base,g,win);
}`;

const GEO_ROAD = `
varying vec4 vR;
float bx(float x,float a,float b){ float w=fwidth(x)*0.75+0.0005; return smoothstep(a-w,a+w,x)*(1.0-smoothstep(b-w,b+w,x)); }
vec3 slabs(vec2 p,float far){ float r=floor(p.y/0.56); float o=h21(vec2(r,1.7)); float w=0.62+0.75*o; float q=p.x/w+o*9.0; vec2 f=vec2(fract(q)*w,fract(p.y/0.56)*0.56); float d=min(min(f.x,w-f.x),min(f.y,0.56-f.y)); float k=h21(vec2(floor(q),r)); vec3 c=mix(vec3(0.215,0.215,0.205),vec3(0.34,0.33,0.30),k*0.75); c*=0.84+0.34*texture2D(uNoise,p*0.33+k).b; c=mix(vec3(0.10,0.095,0.085),c,smoothstep(0.004,0.022,d)); return mix(c,vec3(0.255,0.25,0.235),far); }
vec3 roadCol(){
  float l=vR.x,s=vR.y,wl=vR.z,wr=vR.w; vec2 p=vec2(l,s); float w=l>0.0?wl:wr; float a=abs(l); float px=fwidth(l)+fwidth(s)*0.3; float far=smoothstep(0.02,0.12,px); vec4 n=texture2D(uNoise,p*0.05); vec4 n2=texture2D(uNoise,p*0.41); vec4 n3=texture2D(uNoise,p*1.9);
  if(s>uTown-90.0){ vec3 c=slabs(p,far); if(s<uTown-3.0){ vec3 b=vec3(0.25,0.247,0.235)*(0.84+0.34*n2.g)*(0.9+0.2*n3.b); c=mix(b,c,smoothstep(uTown-8.0,uTown-3.0,s)); } float gu=bx(a,min(w-0.45,3.2),min(w-0.45,3.2)+0.05); return c*(0.86+0.28*n.r)*(1.0-0.35*gu*(1.0-far)); }
  float k=s<905.0?0.0:s<2768.0?1.0:s<4765.0?2.0:3.0; vec3 c=k==1.0?vec3(0.315,0.305,0.285):k==2.0?vec3(0.155,0.157,0.163):k==3.0?vec3(0.235,0.235,0.232):vec3(0.245,0.242,0.235);
  c*=0.80+0.26*n.r+0.16*n2.g; c*=mix(0.78+0.44*n3.b,1.0,far); float tr=exp(-pow((a-w*0.47)/0.42,2.0)); c*=1.0-0.10*tr; c*=1.0-0.16*(1.0-far)*smoothstep(0.012,0.0,abs(texture2D(uNoise,p*0.035+0.3).g-0.5))*smoothstep(0.45,0.6,n.a);
  float wear=smoothstep(0.22,0.55,n2.b+0.35*n2.r); vec3 wh=vec3(0.62,0.62,0.59);
  float e=0.0; if(k==2.0) e=bx(a,w-0.42,w-0.28)*(0.62+0.38*wear)+bx(a,0.0,0.065)*bx(mod(s,7.5),0.0,3.0)*0.9; if(k==0.0) e=bx(a,w-0.34,w-0.23)*0.65*wear; if(k==3.0) e=bx(a,0.0,0.065)*bx(mod(s,7.5),0.0,4.5)*0.9+bx(a,w-0.35,w-0.23)*0.55*wear;
  if(k==3.0){ float z=bx(s,5303.0,5306.4)+bx(s,5758.5,5762.0)+bx(s,5855.5,5859.0)+bx(s,5890.5,5894.0); e=mix(e,bx(fract(l*0.98),0.25,0.75)*wear*1.1,clamp(z,0.0,1.0)); }
  c=mix(c,wh,clamp(e,0.0,1.0)); float ed=smoothstep(w-0.30,w-0.02,a+0.38*(n2.r-0.5)); if(k<3.0) c=mix(c,vec3(0.30,0.265,0.20)*(0.7+0.6*n3.b),ed*(k==2.0?0.75:0.9)); return c; }`;

// ============================================================================================
function createGeoView(opts) {
  const { canvas, THREE, ride, route, onItem, onGate, geo } = opts;
  const Q = GEO_QUALITY[opts.quality] || GEO_QUALITY.mittel;
  const kit = createWorldKit(THREE, opts.quality !== 'sparsam');
  const G = createGeoGround(geo); const { at, sm } = G; const TOWN = G.TOWN;
  const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)); const lerp = (a, b, t) => a + (b - a) * t;
  const own = []; const keep = (o) => { own.push(o); return o; };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.quality !== 'sparsam', powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.06; renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap;
  const aniso = Math.min(opts.quality === 'hoch' ? 12 : 6, renderer.capabilities.getMaxAnisotropy());
  const world = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.35, 42000);
  // Sonne aus Ostsüdost, genau wie auf dem Luftbild (dort sind die Schatten schon drauf)
  const az = (104 * Math.PI) / 180; const el = (43 * Math.PI) / 180; const SUN = v3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const sun = new THREE.DirectionalLight('#fff0da', 2.75); const hemi = new THREE.HemisphereLight('#d3dfee', '#b9a282', 2.35); world.add(sun, sun.target, hemi);
  if (Q.shadow) { sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); const c = sun.shadow.camera; c.left = c.bottom = -Q.shR; c.right = c.top = Q.shR; c.near = 10; c.far = 420; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.12; }

  // --- Rauschen (nahtlos) -------------------------------------------------------------------
  function noiseTexture() {
    const S = 256; const d = new Uint8Array(S * S * 4); const r = kit.rng(77);
    const lay = (P) => { const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = r(); return (x, y) => { const u = (x / S) * P; const v = (y / S) * P; const i = Math.floor(u); const j = Math.floor(v); const a = u - i; const b = v - j; const fx = a * a * (3 - 2 * a); const fy = b * b * (3 - 2 * b); const q = (m, n) => g[(n % P) * P + (m % P)]; return lerp(lerp(q(i, j), q(i + 1, j), fx), lerp(q(i, j + 1), q(i + 1, j + 1), fx), fy); }; };
    const fb = (P, n) => { const L = Array.from({ length: n }, (_, k) => lay(P * 2 ** k)); return (x, y) => { let a = 0.5; let s = 0; let w = 0; for (const l of L) { s += l(x, y) * a; w += a; a *= 0.55; } return s / w; }; };
    const F = [fb(8, 5), fb(16, 4), fb(64, 3), fb(4, 5)];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let k = 0; k < 4; k++) d[(y * S + x) * 4 + k] = clamp(((F[k](x, y) - 0.5) * 1.75 + 0.5) * 255, 0, 255);
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return keep(t);
  }
  const U = { uSun: { value: SUN }, uHz: { value: 5.2e-5 }, uNoise: { value: noiseTexture() }, uTime: { value: 0 }, uTown: { value: TOWN }, uMid: { value: null }, uMidR: { value: new THREE.Vector4(geo.data.mid.x0, geo.data.mid.y0, 1 / geo.data.mid.size, 0) } };
  const glsl = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/[^\x00-\x7F]/g, '');

  // Material mit eigener Farbe (GLSL), Licht und Schatten von Three.js, dazu Dunst
  function mat(base, o) {
    const m = keep(base); m.fog = false;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, o.uni || {});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform float uTime;\n${o.vp || ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vb || ''}`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wq=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nvW=(modelMatrix*wq).xyz; }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', glsl(`#include <common>\nvarying vec3 vW;\n${GEO_SKY}\n${o.fp || ''}`))
        .replace('#include <map_fragment>', glsl(o.fc || '#include <map_fragment>')).replace('#include <opaque_fragment>', glsl(`${o.fe || ''}\n#include <opaque_fragment>\ngl_FragColor.rgb=haze(gl_FragColor.rgb,vW);`));
      if (o.nor) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', glsl(o.nor));
    };
    m.customProgramCacheKey = () => o.key; return m;
  }

  // --- Himmel ---------------------------------------------------------------------------------
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(30000, 32, 16)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: glsl(`varying vec3 vD; ${GEO_SKY}
      float cl(vec2 p){ vec4 a=texture2D(uNoise,p*0.11+uTime*0.00016); vec4 b=texture2D(uNoise,p*0.37+0.4-uTime*0.0002); vec4 c=texture2D(uNoise,p*1.35+0.7); return a.a*0.52+a.r*0.24+b.g*0.16+c.g*0.08; }
      void main(){ vec3 d=normalize(vD); vec3 c=skyCol(d); float s=max(dot(d,uSun),0.0); c+=vec3(1.0,0.95,0.85)*(smoothstep(0.99985,0.99995,s)*6.0+0.5*pow(s,900.0));
        if(d.y>0.01){ vec2 p=d.xz/(d.y+0.10)*0.62+vec2(3.1,1.7); float k=cl(p); float q=smoothstep(0.545,0.70,k); float l=cl(p+uSun.xz*0.045); float sh=clamp(0.5+(k-l)*5.0,0.0,1.0); vec3 cc=mix(vec3(0.60,0.66,0.75),vec3(1.04,1.02,0.98),sh*0.6+0.4*(1.0-smoothstep(0.62,0.80,k))); c=mix(c,mix(skyCol(vec3(d.x,0.03,d.z)),cc,smoothstep(0.0,0.22,d.y)),q*0.92*smoothstep(0.015,0.11,d.y)); }
        gl_FragColor=vec4(c,1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`) })));
  sky.frustumCulled = false; sky.renderOrder = -10; world.add(sky);

  // --- Boden -----------------------------------------------------------------------------------
  const texOf = (img, a) => { const t = new THREE.CanvasTexture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = a; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; return t; };
  { const c = document.createElement('canvas'); c.width = c.height = Q.mid; const x = c.getContext('2d'); geo.mid.forEach((im, k) => x.drawImage(im, Math.floor(k / 2) * Q.mid / 2, (k % 2) * Q.mid / 2, Q.mid / 2, Q.mid / 2)); U.uMid.value = keep(texOf(c, aniso)); }
  const blank = keep(new THREE.DataTexture(new Uint8Array([120, 120, 90, 255]), 1, 1)); blank.needsUpdate = true;
  const GROUND = { vp: 'varying vec3 vT; attribute vec3 aT; ', vb: 'vT=aT;', fp: `varying vec3 vT; uniform sampler2D uMid; uniform vec4 uMidR; uniform sampler2D uNear; uniform float uNk;
    vec3 groundCol(vec2 w){ vec3 c=texture2D(uMid,vec2((w.x-uMidR.x)*uMidR.z,(-w.y-uMidR.y)*uMidR.z)).rgb; if(uNk>0.0) c=mix(c,texture2D(uNear,vT.xy).rgb,uNk*min(vT.z,1.0)); return c; }` };
  const nearMats = [];
  function groundMat(k) {
    const uni = { uNear: { value: blank }, uNk: { value: 0 } }; const m = mat(new THREE.MeshLambertMaterial(), { key: 'geo-ground', ...GROUND, uni,
      fc: `vec3 g=groundCol(vW.xz); float D=length(vW-cameraPosition); float near=1.0-smoothstep(5.0,55.0,D); vec4 n1=texture2D(uNoise,vW.xz*0.83); vec4 n2=texture2D(uNoise,vW.xz*0.17); float gr=smoothstep(-0.01,0.05,g.g-g.r); g*=mix(1.0,(0.60+0.80*n1.b)*(0.84+0.32*n2.g),near*0.75); g=mix(g,g*mix(vec3(1.12,1.0,0.78),vec3(0.86,1.06,0.72),n2.r),near*0.35*gr); g*=mix(1.0,0.90+0.22*texture2D(uNoise,vW.xz*0.021).g,0.7); float ve=clamp(vT.z-1.0,0.0,1.0); vec4 n4=texture2D(uNoise,vW.xz*2.7); vec3 vg=mix(vec3(0.315,0.265,0.165),vec3(0.165,0.19,0.075),smoothstep(0.35,0.68,n2.g+0.25*(n1.r-0.5)))*(0.62+0.42*n1.b+0.36*n4.b); ve=smoothstep(0.12,0.75,ve+0.55*(n1.g-0.5)+0.3*(n2.b-0.5)); g=mix(g,vg,ve*0.88); diffuseColor.rgb=g*0.90;` });
    m.userData.uni = uni; void k; return m;
  }
  const matMid = groundMat(0);
  const matFar = mat(new THREE.MeshLambertMaterial(), { key: 'geo-far', fc: `vec4 a=texture2D(uNoise,vW.xz*0.00042); vec4 b=texture2D(uNoise,vW.xz*0.0021); vec4 e=texture2D(uNoise,vW.xz*0.011); vec3 fld=mix(vec3(0.30,0.255,0.165),vec3(0.155,0.18,0.085),smoothstep(0.35,0.65,b.g)); fld=mix(fld,vec3(0.36,0.32,0.235),smoothstep(0.62,0.75,b.r)); vec3 wd=vec3(0.052,0.078,0.036)*(0.75+0.6*e.g); float w=smoothstep(0.42,0.60,a.g*0.55+b.a*0.35+(vW.y-330.0)*0.0011+(1.0-normalize(vNormal).y)*0.0); diffuseColor.rgb=mix(fld,wd,w)*(0.86+0.28*e.r);` });
  const key = (i, j) => `${i},${j}`; const corridor = new Map(geo.data.tiles.map(([i, j]) => [key(i, j), { i, j, near: null, tex: null, state: 0, mat: null, roof: null }]));
  function verge(e, n) { // 1 = Bankett neben der Landstrasse, 0 = Luftbild
    const q = G.nearRoad(e, n); if (!q || q.s > 6290 || q.s < 3) return 0; const left = q.l > 0; if (q.s > 4830 && !left) return 0; const w = G.half(q.s, left); const c = q.s < 905 ? 2.6 : q.s < 2768 ? 4 : q.s < 4765 ? 6 : 5; return (1 - sm(w + c * 0.55, w + c * 1.6, Math.abs(q.l))) * (q.s > 4765 ? 0.7 : 1);
  }
  // Kachel als Gitter: Boden folgt dem Gelände und ist an der Strasse eingeschnitten
  function tileGeo(i, j, n) {
    const st = GEO_TILE / n; const W = n + 3; const h = new Float32Array(W * W); const E0 = i * GEO_TILE; const N0 = j * GEO_TILE;
    for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) h[b * W + a] = G.height(E0 + (a - 1) * st, N0 + (b - 1) * st);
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
  const matRoad = mat(new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }), { key: 'geo-road', vp: 'attribute vec4 aR; varying vec4 vR; ', vb: 'vR=aR;', fp: `uniform float uTown;\n${GEO_ROAD}`, fc: 'diffuseColor.rgb=roadCol();' });
  const roadY = 0.03;
  for (let s0 = 0; s0 < G.length; s0 += 160) {
    const pos = []; const nor = []; const aR = []; const idx = []; const s1 = Math.min(G.length, s0 + 160); const n = Math.max(1, Math.ceil((s1 - s0) / 2));
    for (let k = 0; k <= n; k++) { const s = lerp(s0, s1, k / n); const p = at(s); const wl = G.half(s, true); const wr = G.half(s, false); for (const t of [1, 0.5, 0, -0.5, -1]) { const l = t > 0 ? t * wl : t * wr; const cr = s < TOWN - 60 ? 0.05 * (1 - Math.abs(t)) : 0; pos.push(p.e - p.tn * l, p.h + roadY + cr, -(p.n + p.te * l)); nor.push(-p.te * p.slope, 1, p.tn * p.slope); aR.push(l, s, wl, wr); } if (k < n) for (let q = 0; q < 4; q++) { const a = k * 5 + q; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); } }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 4)); g.setIndex(idx); const m = new THREE.Mesh(g, matRoad); m.receiveShadow = Q.shadow > 0; m.renderOrder = 1; world.add(m);
  }

  // --- Häuser: echte Umrisse, echte Dachformen ------------------------------------------------------
  class Walls { // Wände mit Fassaden-Shader
    constructor() { this.p = []; this.n = []; this.f = []; this.s = []; this.c = []; this.i = []; this.g = []; }
    quad(a, b, ya0, yb0, ya1, yb1, u0, u1, L, H, y0, style, seed, front, on, col, sa = y0, sb = y0) { // a → b: Aussenseite rechts davon; sa/sb = Strassenhöhe (Türen)
      const k = this.p.length / 3; const dx = b[0] - a[0]; const dn = b[1] - a[1]; const l = Math.hypot(dx, dn) || 1; const nx = dn / l; const nz = dx / l;
      this.p.push(a[0], ya0, -a[1], b[0], yb0, -b[1], b[0], yb1, -b[1], a[0], ya1, -a[1]); for (let q = 0; q < 4; q++) { this.n.push(nx, 0, nz); this.s.push(style, seed, front, on); this.c.push(...col); }
      this.f.push(u0, ya0 - y0, L, H, u1, yb0 - y0, L, H, u1, yb1 - y0, L, H, u0, ya1 - y0, L, H); { const m = (sb - sa) / Math.max(0.05, Math.abs(u1 - u0)) * (u1 < u0 ? -1 : 1); this.g.push(ya0 - sa, m, yb0 - sb, m, yb1 - sb, m, ya1 - sa, m); } this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    top(pts, y, style, seed, col) { const k = this.p.length / 3; for (const p of pts) { this.p.push(p[0], p[2] === undefined ? y : p[2], -p[1]); this.n.push(0, 1, 0); this.f.push(p[0] + 4000, p[1] + 4000, 1, 1e5); this.g.push(5, 0); this.s.push(style, seed, 0, 0); this.c.push(...col); } this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    mesh() { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(this.f, 4)); g.setAttribute('aG', new THREE.Float32BufferAttribute(this.g, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(this.s, 4)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); const m = new THREE.Mesh(g, matWall); m.castShadow = m.receiveShadow = Q.shadow > 0; return m; }
  }
  const matWall = mat(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: 'geo-wall', vp: 'attribute vec4 aF; attribute vec4 aS; attribute vec3 aC; varying vec2 vF; flat varying vec4 vS; flat varying vec3 vC; flat varying vec2 vG; attribute vec2 aG; varying float vZ; flat varying float vSl; ', vb: 'vZ=aG.x; vSl=aG.y; vF=aF.xy; vG=aF.zw; vS=aS; vC=aC;', fp: GEO_FACADE, fc: 'float gls; diffuseColor.rgb=facade(gls);' });
  function roofMat() {
    const uni = { uNear: { value: blank }, uNk: { value: 0 } }; const m = mat(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: 'geo-roof', ...GROUND, uni, fc: `vec3 g=groundCol(vW.xz); float D=length(vW-cameraPosition); float k=1.0-smoothstep(14.0,70.0,D); vec3 nw=normalize(cross(dFdx(vW),dFdy(vW))); vec2 dn=normalize(nw.xz+vec2(1e-4)); float a=dot(vW.xz,vec2(-dn.y,dn.x)); float b=dot(vW.xz,dn); float ti=0.5+0.5*cos(a*6.2832/0.21); g*=mix(1.0,(0.72+0.42*ti)*(0.86+0.24*h21(vec2(floor(a/0.21),floor(b/0.36)))),k*0.9); float up=gl_FrontFacing?1.0:0.0; diffuseColor.rgb=mix(vec3(0.17,0.095,0.055)*(0.7+0.5*step(0.18,fract(a/0.62))),g*0.92,up);` }); m.userData.uni = uni; return m;
  }
  const matRoofFar = roofMat(); const lin = (c) => { const t = new THREE.Color(); t.setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); return [t.r, t.g, t.b]; };
  const tileOf = (e, n) => key(Math.floor(e / GEO_TILE), Math.floor(n / GEO_TILE)); const cells = new Map(); const cell = (k) => { if (!cells.has(k)) cells.set(k, { w: new Walls(), r: { p: [], t: [], i: [] } }); return cells.get(k); };
  for (const B of geo.data.bld) {
    const [style, rgb, H, gr, nb, xy, z, fl, tri, sd, front] = B; if (style === 9) continue; const n = xy.length / 2; const P = []; for (let k = 0; k < n; k++) P.push([xy[k * 2] / 10, xy[k * 2 + 1] / 10]); const col = lin(rgb); const K = tileOf(P[0][0], P[0][1]); const C = cell(K); const seed = sd / 255; const eave = gr + H; const y = (k) => eave + z[k] / 20;
    let a = 0; while (a < nb) { // Ring für Ring
      let b = a; while (b < nb && fl[b] >> 1 === fl[a] >> 1) b++; const m = b - a; const nx = (k) => a + ((k - a + 1) % m); const pv = (k) => a + ((k - a - 1 + m) % m); const hd = (k) => { const q = nx(k); return Math.atan2(P[q][1] - P[k][1], P[q][0] - P[k][0]); }; const turn = (k) => { let d = hd(k) - hd(pv(k)); d = Math.abs(((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI); return d > 0.36 || fl[k] !== fl[pv(k)]; };
      let s0 = a; for (let k = a; k < b; k++) if (turn(k)) { s0 = k; break; }
      const run = []; for (let q = 0; q < m; q++) { const k = a + ((s0 - a + q) % m); if (!run.length || turn(k)) run.push([]); run[run.length - 1].push(k); }
      const off = Array.from({ length: m }, () => [0, 0]);
      for (const e of run) { let L = 0; const ls = e.map((k) => { const q = nx(k); const l = Math.hypot(P[q][0] - P[k][0], P[q][1] - P[k][1]); L += l; return l; }); let u = 0; const free = fl[e[0]] & 1; const q0 = P[e[0]]; const q1 = P[nx(e[e.length - 1])]; const on = [(q1[1] - q0[1]) / (L || 1), -(q1[0] - q0[0]) / (L || 1)];
        e.forEach((k, w) => { const q = nx(k); const ga = Math.min(gr, G.height(P[k][0], P[k][1])) - 1; const gb = Math.min(gr, G.height(P[q][0], P[q][1])) - 1; let ft = 0; if (front && free) { const nr = G.nearRoad(P[k][0] + on[0] * 4, P[k][1] + on[1] * 4); ft = nr && Math.abs(nr.l) < 14 ? 1 : 0; } if (style === 7 || style === 8) ft = 1; const sh = (p) => { const nr = G.nearRoad(p[0], p[1]); return nr && Math.abs(nr.l) < 10 ? nr.h : G.height(p[0] + on[0], p[1] + on[1]); }; if (ft && style < 6) C.w.quad(P[k], P[q], Math.min(ga, sh(P[k]) - 0.5), Math.min(gb, sh(P[q]) - 0.5), y(k), y(q), u, u + ls[w], L, H, gr, style, seed, ft, free, col, sh(P[k]), sh(P[q])); else C.w.quad(P[k], P[q], ga, gb, y(k), y(q), u, u + ls[w], L, H, gr, style, seed, ft, free, col); u += ls[w]; if (free) for (const t of [k, q]) { off[t - a][0] += on[0]; off[t - a][1] += on[1]; } }); }
      // Dachvorsprung an freien Kanten
      const ov = style === 6 ? 0.2 : style === 9 ? 0 : 0.5; for (let k = a; k < b; k++) { const o = off[k - a]; const l = Math.hypot(o[0], o[1]); if (l > 0.01) { P[k].o = [P[k][0] + (o[0] / l) * ov * (l > 1.01 && l < 1.9 ? 1.3 : 1), P[k][1] + (o[1] / l) * ov * (l > 1.01 && l < 1.9 ? 1.3 : 1)]; } }
      for (const e of run) if (fl[e[0]] & 1 && ov) for (const k of e) { const q = nx(k); const p = P[k].o || P[k]; const r = P[q].o || P[q]; C.w.quad(p, r, y(k) - 0.24, y(q) - 0.24, y(k) - 0.06, y(q) - 0.06, 0, 1, 1, 99, y(k) - 3, 14, seed, 0, 0, [0.20, 0.115, 0.07]); }
      a = b;
    }
    const o = C.r.p.length / 3; const [ti, tj] = K.split(',').map(Number); for (let k = 0; k < n; k++) { const p = P[k].o || P[k]; C.r.p.push(p[0], y(k) - (P[k].o ? 0.08 : 0) + 0.02, -p[1]); C.r.t.push(clamp(p[0] / GEO_TILE - ti, 0.002, 0.998), clamp(p[1] / GEO_TILE - tj, 0.002, 0.998), 1); } for (const t of tri) C.r.i.push(o + t);
  }
  // ---- Mauern, Viadukt, Festung, Trottoir (Lage nach Karte und Luftbild)
  const STONE = [0.36, 0.31, 0.225]; const BRICK = [0.30, 0.205, 0.145];
  function wallAlong(s0, s1, side, off, h, th, style, col, o = {}) {
    for (let s = s0; s < s1 - 0.1; s += 3) { const e = Math.min(s1, s + 3); const p = at(s); const q = at(e); const L = s1 - s0; const pt = (r, d) => [r.e - r.tn * d * side, r.n + r.te * d * side]; const oa = off(s); const ob = off(e); const a = pt(p, oa); const b = pt(q, ob); const a2 = pt(p, oa + th); const b2 = pt(q, ob + th); const hs = h(s); const he = h(e); const K = tileOf(a[0], a[1]); const W = cell(K).w; const y0 = p.h - (o.deep || 0.6); const y1 = q.h - (o.deep || 0.6);
      const f = (m, n, ya, yb, yc, yd) => (side > 0 ? W.quad(m, n, ya, yb, yc, yd, s - s0, e - s0, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col) : W.quad(n, m, yb, ya, yd, yc, e - s0, s - s0, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col));
      f(a, b, y0, y1, p.h + hs, q.h + he); const bk = o.back === undefined ? 0.6 : o.back; const g = (m, n, ya, yb, yc, yd) => (side > 0 ? W.quad(n, m, yb, ya, yd, yc, 0, 3, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col) : W.quad(m, n, ya, yb, yc, yd, 0, 3, L, o.H || 99, p.h + (o.v || 0), style, 0.3, 0, 0, col)); g(a2, b2, p.h - bk, q.h - bk, p.h + hs, q.h + he); W.top([[...a, p.h + hs], [...b, q.h + he], [...b2, q.h + he], [...a2, p.h + hs]], 0, 11, 0.3, col.map((v) => v * 1.15)); }
  }
  const ho = (l, d) => (s) => G.half(s, l) + d;
  wallAlong(32, 205, 1, ho(1, 0.25), (s) => 0.95 - 0.5 * sm(150, 205, s), 0.35, 11, STONE);            // Via Marche, links: Stützmauer unter den Oliven
  wallAlong(4855, 5075, 1, ho(1, 1.9), () => 0.75, 0.35, 11, STONE); wallAlong(5092, 5292, 1, ho(1, 1.9), () => 0.85, 0.35, 11, STONE); wallAlong(5312, 5500, 1, ho(1, 1.9), () => 0.7, 0.35, 11, STONE);
  for (const [a, b] of [[4850, 5500], [5525, 5745]]) wallAlong(a, b, 1, ho(1, 0.02), () => 0.13, 1.85, 11, [0.30, 0.285, 0.255]);
  wallAlong(G.bridge[0], G.bridge[1], 1, ho(1, 0.1), () => 1.05, 0.4, 13, BRICK, { deep: 24, back: 24, H: 1.4, v: 0 }); wallAlong(G.bridge[0], G.bridge[1], -1, ho(0, 0.1), () => 1.05, 0.4, 13, BRICK, { deep: 24, back: 24, H: 1.4, v: 0 });
  wallAlong(6292, 6352, -1, ho(0, 1.6), () => 0.75, 0.4, 11, [0.36, 0.25, 0.17]);
  for (const f of geo.data.walls || []) for (let k = 0; k < f.p.length - 1; k++) { const a = f.p[k]; const b = f.p[k + 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.ceil(L / 6); for (let q = 0; q < n; q++) { const m = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; const c = m(q / n); const d = m((q + 1) / n); cell(tileOf(c[0], c[1])).w.quad(c, d, G.height(c[0], c[1]) - 1.5, G.height(d[0], d[1]) - 1.5, f.top, f.top, (L * q) / n, (L * (q + 1)) / n, L, 99, f.top - 12, f.st, 0.4, 0, 0, f.st === 12 ? BRICK : STONE); } }
  for (const [k, C] of cells) { const c = corridor.get(k); if (C.w.i.length) { const m = C.w.mesh(); world.add(m); } if (C.r.i.length) { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(C.r.p, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(C.r.t, 3)); g.setIndex(C.r.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, matRoofFar); m.castShadow = m.receiveShadow = Q.shadow > 0; world.add(m); if (c) c.roof = m; } }

  // --- Pflanzen: jede Olive, jeder Baum und jede Rebzeile am echten Platz --------------------------------
  const atlas = (() => {
    const S = 256; const c = document.createElement('canvas'); c.width = c.height = S * 4; const x = c.getContext('2d'); const r = kit.rng(41); const TAU = Math.PI * 2;
    const at4 = (i, j, fn) => { x.save(); x.beginPath(); x.rect(i * S + 2, j * S + 2, S - 4, S - 4); x.clip(); x.translate(i * S, j * S); fn(); x.restore(); };
    const tone = (l, h = 0) => { const k = clamp(l, 0, 1); return `rgb(${Math.round(255 * clamp(k * (0.96 + h), 0, 1))},${Math.round(255 * clamp(k, 0, 1))},${Math.round(255 * clamp(k * (0.88 - h), 0, 1))})`; };
    const leaf = (px, py, a, len, w, col) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = col; x.beginPath(); x.moveTo(-len / 2, 0); x.quadraticCurveTo(0, -w, len / 2, 0); x.quadraticCurveTo(0, w, -len / 2, 0); x.fill(); x.restore(); };
    const clump = (n, len, w, rad, squash = 1, dark = 0.42) => { x.strokeStyle = 'rgb(92,78,60)'; x.lineWidth = 2; for (let i = 0; i < 9; i++) { const a = r() * TAU; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.cos(a) * rad * 0.8, 128 + Math.sin(a) * rad * 0.8 * squash); x.stroke(); } for (let i = 0; i < n; i++) { const t = i / n; const a = r() * TAU; const d = Math.sqrt(r()) * rad * (0.82 + 0.25 * r()); const px = 128 + Math.cos(a) * d; const py = 128 + Math.sin(a) * d * squash; leaf(px, py, r() * TAU, len * (0.7 + r() * 0.6), w * (0.7 + r() * 0.6), tone(dark + Math.pow(t, 1.3) * 0.62 + r() * 0.20 - (py - 128) / 700, (r() - 0.5) * 0.14)); } };
    at4(0, 0, () => clump(520, 21, 7, 106, 1, 0.16)); at4(1, 0, () => clump(430, 22, 3.6, 106, 1, 0.26)); at4(2, 0, () => clump(620, 15, 4.5, 96, 1.12, 0.36));
    at4(3, 0, () => { // Rebzeile von der Seite: Stämme, Draht, dichtes Laub
      x.strokeStyle = 'rgb(104,84,62)'; for (let i = 0; i < 4; i++) { const u = 32 + i * 64 + r() * 8; x.lineWidth = 5; x.beginPath(); x.moveTo(u, 256); x.quadraticCurveTo(u + 7, 210, u - 2, 160); x.stroke(); } x.strokeStyle = 'rgba(120,120,120,.8)'; x.lineWidth = 1.2; for (const y of [150, 60]) { x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke(); }
      for (let i = 0; i < 620; i++) { const u = r() * 256; const v = 26 + Math.pow(r(), 0.9) * 146 + Math.sin(u * 0.12) * 9; const t = tone(0.34 + (i / 620) * 0.42 + r() * 0.16 - (v - 100) / 620, 0.03 + (r() - 0.5) * 0.12); for (let k = -1; k <= 1; k++) leaf(u + k * 256, v, r() * TAU, 24 * (0.6 + r() * 0.6), 11, t); } });
    const crown = (n, len, w, rx, ry, cy, lobes, th, dark) => { x.strokeStyle = 'rgb(96,80,62)'; x.lineCap = 'round'; x.lineWidth = th; x.beginPath(); x.moveTo(128, 256); x.lineTo(126, cy); x.stroke(); x.lineWidth = th * 0.5; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(127, 230); x.quadraticCurveTo(128 + s * 18, cy + ry * 0.5, 128 + s * rx * 0.55, cy); x.stroke(); }
      const L = []; for (let i = 0; i < lobes; i++) { const a = r() * TAU; const d = Math.sqrt(r()) * 0.72; L.push([128 + Math.cos(a) * d * rx, cy + Math.sin(a) * d * ry, 0.30 + r() * 0.22]); } L.sort((p, q) => q[1] - p[1]);
      for (const [lx, ly, s] of L) { const m = Math.round(n / lobes); for (let i = 0; i < m; i++) { const a = r() * TAU; const d = Math.sqrt(r()); const px = lx + Math.cos(a) * d * rx * s; const py = ly + Math.sin(a) * d * ry * s; const li = -Math.sin(a) * d * 0.5 + Math.cos(a) * d * 0.18; leaf(px, py, r() * TAU, len * (0.6 + r() * 0.7), w, tone(dark + 0.12 + li * 0.62 + (cy - py) / ry * 0.16 + r() * 0.20 + (i / m) * 0.10, (r() - 0.5) * 0.12)); } } };
    at4(0, 1, () => crown(2600, 13, 5, 116, 100, 108, 34, 13, 0.30)); at4(1, 1, () => crown(1900, 12, 3, 118, 84, 100, 26, 15, 0.40));
    at4(2, 1, () => { for (let i = 0; i < 2300; i++) { const v = r(); const w = 40 * Math.pow(Math.sin(Math.PI * clamp(v * 0.93 + 0.05, 0, 1)), 0.62); const u = (r() * 2 - 1); leaf(128 + u * w, 250 - v * 244, -1.57 + (r() - 0.5) * 0.9, 15, 4, tone(0.26 + 0.32 * r() + u * 0.10, 0)); } }); at4(3, 1, () => crown(1500, 15, 5, 118, 92, 158, 24, 4, 0.32));
    const blades = (n, dry) => { for (let i = 0; i < n; i++) { const k = (r() + r() + r()) / 1.5 - 1; const u = 128 + k * 74; const h = (70 + r() * 175) * (1 - 0.35 * Math.abs(k)); const b = k * 62 + (r() - 0.5) * 46; x.strokeStyle = tone(0.45 + r() * 0.42, dry ? 0.06 : 0); x.lineWidth = 2 + r() * 2.4; x.beginPath(); x.moveTo(u, 256); x.quadraticCurveTo(u + b * 0.2, 256 - h * 0.6, u + b, 256 - h); x.stroke(); if (dry && r() < 0.4) leaf(u + b, 256 - h, -1.4, 26, 5, tone(0.8, 0.05)); } }; at4(0, 2, () => blades(95, false)); at4(1, 2, () => blades(80, true));
    at4(2, 2, () => { for (let i = 0; i < 900; i++) { const u = r() * 256; const v = 70 + r() * 116; const t = tone(0.45 + r() * 0.4, 0.03); for (let k = -1; k <= 1; k++) leaf(u + k * 256, v, r() * TAU, 24, 10, t); } });
    // Farbe unter durchsichtigen Stellen auffüllen, sonst dunkle Säume
    const im = x.getImageData(0, 0, S * 4, S * 4); const d = im.data; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { let a = 0; let R = 0; let Gg = 0; let B = 0; for (let y = 0; y < S; y += 3) for (let z = 0; z < S; z += 3) { const k = ((j * S + y) * S * 4 + i * S + z) * 4; if (d[k + 3] > 128) { a++; R += d[k]; Gg += d[k + 1]; B += d[k + 2]; } } if (!a) continue; R /= a; Gg /= a; B /= a; for (let y = 0; y < S; y++) for (let z = 0; z < S; z++) { const k = ((j * S + y) * S * 4 + i * S + z) * 4; if (d[k + 3] < 40) { d[k] = R; d[k + 1] = Gg; d[k + 2] = B; d[k + 3] = 0; } } }
    const t = new THREE.DataTexture(new Uint8Array(im.data.buffer), S * 4, S * 4, THREE.RGBAFormat, THREE.UnsignedByteType); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return keep(t);
  })();
  const matLeaf = mat(new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.4, side: THREE.DoubleSide }), { key: 'geo-leaf', vp: 'attribute vec3 aL; varying vec3 vL; ', vb: 'vL=aL; { float w=aL.y; transformed.x+=w*0.05*sin(uTime*1.7+position.y*3.0+float(gl_InstanceID)*1.7); transformed.z+=w*0.04*sin(uTime*1.3+position.x*4.0+float(gl_InstanceID)*2.3); }', fp: 'varying vec3 vL;',
    fc: 'vec4 tx=texture2D(map,vMapUv); vec2 tw=fwidth(vMapUv)*1024.0; float lo=max(0.0,log2(max(tw.x,tw.y)+0.001)); float eg=abs(dot(normalize(cross(dFdx(vW),dFdy(vW))),normalize(cameraPosition-vW))); diffuseColor.a=tx.a*(1.0+lo*0.28)*mix(1.0,smoothstep(0.10,0.34,eg),vL.z*(1.0-smoothstep(25.0,70.0,length(vW-cameraPosition)))); diffuseColor.rgb*=tx.rgb*vL.x;',
    fe: '{ float bk=max(dot(normalize(cameraPosition-vW),-uSun),0.0); outgoingLight+=diffuseColor.rgb*vec3(0.60,0.66,0.30)*(0.10+0.38*pow(bk,2.0)); }', nor: '#include <normal_fragment_maps>\nnormal=normalize(vNormal);' });
  // Karten-Geometrie: Blattbüschel als kleine Flächen, Normalen wie auf einer Kugel
  function cards(list) {
    const p = []; const n = []; const uv = []; const l = []; const idx = [];
    for (const q of list) { const k = p.length / 3; const [cx, cy] = q.cell; const e = 0.004; const U0 = cx / 4 + e; const U1 = (cx + 1) / 4 - e; const V0 = (cy + 1) / 4 - e; const V1 = cy / 4 + e; q.v.forEach((v, i) => { p.push(...v); n.push(...(q.n[i] || q.n[0])); l.push(q.l[i] === undefined ? q.l[0] : q.l[i], q.w === undefined ? v[1] : q.w, q.e || 0); }); const u = q.uv || [[0, 0], [1, 0], [1, 1], [0, 1]]; for (const [a, b] of u) uv.push(lerp(U0, U1, a), lerp(V0, V1, b)); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aL', new THREE.Float32BufferAttribute(l, 3)); g.setIndex(idx); return g;
  }
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }; const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const KIND = [ // Verhältnis Höhe : Kronenradius, Mitte und Höhe der Krone (in Radien), Blatt- und Fernbild, Stamm
    { H: 2.45, cy: 1.45, ry: 0.98, leaf: [0, 0], img: [0, 1], tr: 0.085, y0: 0.2 }, { H: 1.95, cy: 1.22, ry: 0.74, leaf: [1, 0], img: [1, 1], tr: 0.11, y0: 0.5 }, { H: 1.25, cy: 0.58, ry: 0.66, leaf: [0, 0], img: [3, 1], tr: 0, y0: 0 }, { H: 9, cy: 4.6, ry: 4.4, leaf: [2, 0], img: [2, 1], tr: 0.1, y0: 0 }, { H: 2.45, cy: 1.5, ry: 0.98, leaf: [0, 0], img: [0, 1], tr: 0.075, y0: 0.5 }];
  function treeGeo(k, level) {
    const K = KIND[k]; const r = kit.rng(100 + k * 7 + level); const L = []; const y = (v) => v / K.H;
    if (level === 2) { const w = k === 3 ? 0.95 * 3.2 : 1.12; for (const a of k === 3 ? [0.3, 1.87] : [0.2, 1.77]) { const c = Math.cos(a) * w; const s = Math.sin(a) * w; const n = [Math.cos(a), Math.sin(a)]; L.push({ cell: K.img, v: [[-c, 0, -s], [c, 0, s], [c, 1.02, s], [-c, 1.02, -s]], n: [unit([-n[0] * 0.6, 0.35, -n[1] * 0.6]), unit([n[0] * 0.6, 0.35, n[1] * 0.6]), unit([n[0] * 0.6, 0.9, n[1] * 0.6]), unit([-n[0] * 0.6, 0.9, -n[1] * 0.6])], l: [1.5, 1.5, 1.75, 1.75], w: 0 }); } return cards(L); }
    const N = Math.round((level ? [16, 13, 7, 9, 16][k] : [84, 66, 22, 26, 84][k]) * (level ? 1 : 0.5 + 0.5 * Q.leaf)); const sz = (level ? [0.58, 0.54, 0.62, 0.95, 0.58] : [0.33, 0.30, 0.42, 0.62, 0.33])[k];
    const lob = k === 3 ? null : Array.from({ length: level ? 4 : k === 2 ? 4 : 7 }, (_, i) => { const a = i * 2.4 + r() * 0.8; const u = i === 0 ? 0.55 : -0.35 + 0.95 * r(); const q = i === 0 ? 0.12 : Math.sqrt(1 - u * u * 0.8) * (0.42 + 0.2 * r()); return [Math.cos(a) * q, K.cy + u * K.ry * 0.62, Math.sin(a) * q, 0.44 + 0.16 * r()]; });
    for (let i = 0; i < N; i++) { const t = (i + 0.5) / N; const cz = 1 - 1.7 * t; const a = i * 2.39996 + r() * 0.5; const q = Math.sqrt(Math.max(0, 1 - cz * cz)); const o = [q * Math.cos(a), cz, q * Math.sin(a)]; let c; let d = 0.8;
      if (k === 3) { const h = 0.02 + 0.96 * t; const w = 0.62 * Math.pow(Math.sin(Math.PI * clamp(h * 0.93 + 0.05, 0, 1)), 0.6); c = [Math.cos(a) * w * 0.55, 0.25 + h * 8.4, Math.sin(a) * w * 0.55]; o[0] = Math.cos(a); o[2] = Math.sin(a); o[1] = 0.15; } else { const B = lob[i % lob.length]; d = (0.75 + 0.3 * r()) * (i % 6 === 5 ? 0.45 : 1); c = [B[0] + o[0] * B[3] * d, B[1] + o[1] * B[3] * d * 0.85, B[2] + o[2] * B[3] * d]; }
      const n = unit([o[0] + (r() - 0.5) * 1.1, o[1] * 0.7 + (r() - 0.35) * 1.0, o[2] + (r() - 0.5) * 1.1]); let ax = unit(cross(n, [0.13, 1, 0.21])); let ay = cross(ax, n); const g = r() * 6.28; const cg = Math.cos(g); const sg = Math.sin(g); if (k !== 3) [ax, ay] = [ax.map((v, m) => v * cg + ay[m] * sg), ay.map((v, m) => v * cg - ax[m] * sg)]; const s = sz * (0.8 + r() * 0.4); const sy = k === 3 ? s * 1.7 : s; const V = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([m, v]) => [c[0] + ax[0] * m * s + ay[0] * v * sy, y(Math.max(0.03, c[1] + ax[1] * m * s + ay[1] * v * sy)), c[2] + ax[2] * m * s + ay[2] * v * sy]);
      const hh = (c[1] - K.cy) / K.ry; const rr = Math.hypot(c[0], c[2]); const nn = V.map((v) => unit([o[0] * 0.75 + v[0] * 0.5, o[1] * 0.75 + ((v[1] * K.H - K.cy) / K.ry) * 0.5 + 0.28, o[2] * 0.75 + v[2] * 0.5])); const ao = clamp(0.70 + 0.42 * hh + 0.45 * rr * (0.6 + 0.4 * o[1]), 0.34, 1.5) * (0.86 + 0.28 * r()); L.push({ cell: K.leaf, v: V, n: nn, l: [ao * 1.5], e: 1 }); }
    if (K.tr) { const T = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2 + 0.4); const top = K.cy * 0.95; const seg = level ? 3 : 4; for (let i = 0; i < seg; i++) { const a = T[i]; const b = T[(i + 1) % 4]; const f = (q, h, w) => [Math.cos(q) * w, y(h), Math.sin(q) * w]; const w0 = K.tr * (k === 1 ? 1.5 : 1.25); L.push({ cell: [2, 3], v: [f(a, -0.15, w0), f(b, -0.15, w0), f(b, top, w0 * 0.55), f(a, top, w0 * 0.55)], n: [[Math.cos((a + b) / 2), 0.1, Math.sin((a + b) / 2)]], l: [0.62], w: 0 }); } }
    return cards(L);
  }
  { // Rinde im Atlas (Zelle 2,3): deckend
    const im = atlas.image; const S = 256; for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) { const k = ((3 * S + yy) * S * 4 + 2 * S + xx) * 4; const v = 105 + 60 * Math.sin(xx * 0.35 + Math.sin(yy * 0.07) * 3) + 30 * Math.sin(xx * 1.1 + yy * 0.2); im.data[k] = clamp(v * 1.05, 0, 255); im.data[k + 1] = clamp(v * 0.86, 0, 255); im.data[k + 2] = clamp(v * 0.68, 0, 255); im.data[k + 3] = 255; } atlas.needsUpdate = true; }
  function vineGeo(level) { // 3 m Rebzeile entlang x
    const L = []; const q = (a, b, c, d, n, l, cell = [3, 0], uv) => L.push({ cell, v: [a, b, c, d], n: [n], l: [l], w: 0.35, uv }); const h = 1.95;
    if (level) { q([-1.55, 0, 0], [1.55, 0, 0], [1.55, h, 0], [-1.55, h, 0], [0, 0.75, 0.66], 1.35); q([-1.55, 1.58, 0.27], [1.55, 1.58, 0.27], [1.55, 1.64, -0.27], [-1.55, 1.64, -0.27], [0, 1, 0], 1.55, [2, 2], [[0, 0.32], [1, 0.32], [1, 0.68], [0, 0.68]]); return cards(L); }
    for (const [z0, z1, f] of [[0.2, 0.12, 0], [-0.2, -0.12, 1]]) q([-1.55, 0, z0 * 0.3], [1.55, 0, z0 * 0.3], [1.55, h, z1 * 1.7], [-1.55, h, z1 * 1.7], [0, 0.6, z0 * 4], 1.3, [3, 0], f ? [[1, 0], [0, 0], [0, 1], [1, 1]] : undefined);
    q([-1.55, 1.42, 0.34], [1.55, 1.42, 0.34], [1.55, 1.78, -0.1], [-1.55, 1.78, -0.1], [0, 0.95, 0.3], 1.6, [2, 2], [[0, 0.3], [1, 0.3], [1, 0.7], [0, 0.7]]); q([-1.55, 1.42, -0.34], [1.55, 1.42, -0.34], [1.55, 1.78, 0.1], [-1.55, 1.78, 0.1], [0, 0.95, -0.3], 1.5, [2, 2], [[1, 0.3], [0, 0.3], [0, 0.7], [1, 0.7]]);
    for (const [a, b] of [[0, 1], [1, 0]]) q([-1.5 - a * 0.045, 0, -b * 0.045], [-1.5 + a * 0.045, 0, b * 0.045], [-1.5 + a * 0.04, 2.0, b * 0.04], [-1.5 - a * 0.04, 2.0, -b * 0.04], [b, 0.2, a], 0.85, [2, 3]); return cards(L);
  }
  const grassGeo = (() => { const L = []; for (const a of [0.1, 1.2, 2.2]) { const c = Math.cos(a) * 0.5; const s = Math.sin(a) * 0.5; L.push({ cell: [0, 2], v: [[-c, -0.05, -s], [c, -0.05, s], [c, 1, s], [-c, 1, -s]], n: [[0, 1, 0]], l: [0.75, 0.75, 1.45, 1.45] }); } return cards(L); })(); const grassGeo2 = (() => { const L = []; for (const a of [0.5, 1.6, 2.7]) { const c = Math.cos(a) * 0.5; const s = Math.sin(a) * 0.5; L.push({ cell: [1, 2], v: [[-c, -0.05, -s], [c, -0.05, s], [c, 1, s], [-c, 1, -s]], n: [[0, 1, 0]], l: [0.8, 0.8, 1.5, 1.5] }); } return cards(L); })();

  // Alles nach Strassenmeter sortieren, damit beim Fahren nur der nahe Teil neu gesetzt wird
  const coarse = []; for (let s = 0; s < G.length; s += 14) { const p = at(s); coarse.push([p.e, p.n, s]); } const stationOf = (e, n) => { let b = 1e12; let r = 0; for (const c of coarse) { const d = (c[0] - e) ** 2 + (c[1] - n) ** 2; if (d < b) { b = d; r = c[2]; } } return r; };
  const tcol = new THREE.Color(); const linc = (r, g, b, k) => { tcol.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); return [Math.min(1.6, tcol.r * k), Math.min(1.6, tcol.g * k), Math.min(1.6, tcol.b * k)]; };
  const TR = []; { const T = geo.trees; const r = kit.rng(9); for (let i = 0; i < T.n; i++) { const e = T.x[i] / 8; const n = T.y[i] / 8; const o = i * 5; const rad = T.d[o] / 20; const k = T.d[o + 1]; const K = KIND[k]; const c = linc(T.d[o + 2], T.d[o + 3], T.d[o + 4], k === 1 ? 1.75 : 1.8); const j = 0.88 + r() * 0.24; const R = k === 4 ? Math.max(3.1, rad * 1.1) : k === 1 ? Math.max(1.55, rad * 1.18) : k === 2 ? Math.max(0.8, rad * 0.85) : rad * 1.08; const H = k === 3 ? 8.5 + r() * 2.5 : (R * K.H + (k === 0 ? 1.4 : k === 4 ? 1.6 : 0.2)) * j; TR.push({ e, n, k, R, H, c: [c[0] * j * (k === 1 ? 0.96 : 0.92), c[1] * j * (k === 1 ? 1 : 1.05), c[2] * j * (k === 1 ? 0.92 : 0.8)], a: r() * 6.28, s: stationOf(e, n), y: undefined }); } TR.sort((a, b) => a.s - b.s); }
  const VI = []; { const V = geo.vines; for (let i = 0; i < V.n; i++) { const e = V.x[i] / 8; const n = V.y[i] / 8; VI.push({ e, n, a: (V.d[i * 2] / 255) * Math.PI, g: V.d[i * 2 + 1] / 255, s: stationOf(e, n), y: undefined }); } VI.sort((a, b) => a.s - b.s); }
  const lay = (g, cap, shadow) => { const m = new THREE.InstancedMesh(g, matLeaf, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.count = 0; m.frustumCulled = false; m.castShadow = shadow && Q.shadow > 0; m.receiveShadow = Q.shadow > 0; world.add(m); own.push(m); return { m, cap, n: 0 }; };
  const capN = [260, 420, 420, 40, 90]; const capM = [1200, 1900, 1500, 60, 200]; const TL = KIND.map((_, k) => [lay(treeGeo(k, 0), capN[k], true), lay(treeGeo(k, 1), capM[k], true), lay(treeGeo(k, 2), 6500, false)]); const VL = [lay(vineGeo(0), 1500, true), lay(vineGeo(1), 9000, false)]; const GL = [lay(grassGeo, Q.grass, false), lay(grassGeo2, Q.grass, false)];
  const tM = new THREE.Matrix4(); const tQ = new THREE.Quaternion(); const tP = v3(); const tS = v3(); const YA = v3(0, 1, 0);
  function put(L, x, y, z, a, sx, sy, sz, c) { if (L.n >= L.cap) return; tQ.setFromAxisAngle(YA, a); tP.set(x, y, z); tS.set(sx, sy, sz); tM.compose(tP, tQ, tS); tM.toArray(L.m.instanceMatrix.array, L.n * 16); const q = L.n * 3; const A = L.m.instanceColor.array; A[q] = c[0]; A[q + 1] = c[1]; A[q + 2] = c[2]; L.n++; }
  const done = (L) => { L.m.count = L.n; L.m.visible = L.n > 0; L.m.instanceMatrix.clearUpdateRanges(); L.m.instanceMatrix.addUpdateRange(0, L.n * 16); L.m.instanceMatrix.needsUpdate = true; L.m.instanceColor.clearUpdateRanges(); L.m.instanceColor.addUpdateRange(0, L.n * 3); L.m.instanceColor.needsUpdate = true; };
  const lower = (A, s) => { let a = 0; let b = A.length; while (a < b) { const m = (a + b) >> 1; if (A[m].s < s) a = m + 1; else b = m; } return a; };
  function fillVeg(s) {
    const p = at(s); for (const k of TL) for (const L of k) L.n = 0; for (const L of VL) L.n = 0; const [d0, d1] = Q.trees; const M = 5200;
    for (let i = lower(TR, s - 700); i < TR.length && TR[i].s < s + M; i++) { const t = TR[i]; const d = Math.hypot(t.e - p.e, t.n - p.n); if (t.y === undefined) t.y = G.height(t.e, t.n) - 0.08; const l = d < d0 ? 0 : d < d1 ? 1 : 2; let L = TL[t.k][l]; if (L.n >= L.cap) L = TL[t.k][Math.min(2, l + 1)]; put(L, t.e, t.y, -t.n, t.a, t.R * (0.9 + 0.2 * (t.a % 1)), t.H, t.R * (1.1 - 0.2 * (t.a % 1)), t.c); }
    for (let i = lower(VI, s - 190); i < VI.length && VI[i].s < s + Q.vines[1] + 60; i++) { const t = VI[i]; const d = Math.hypot(t.e - p.e, t.n - p.n); if (d > Q.vines[1]) continue; if (t.y === undefined) { t.y = G.height(t.e, t.n) - 0.05; } const g = t.g; put(VL[d < Q.vines[0] ? 0 : 1], t.e, t.y, -t.n, t.a, 1, 0.94 + g * 0.14, 1, [lerp(0.215, 0.115, g), lerp(0.245, 0.215, g), lerp(0.075, 0.052, g)]); }
    for (const k of TL) k.forEach(done); VL.forEach(done);
  }
  function fillGrass(s) { // Randstreifen neben der Strasse
    for (const L of GL) L.n = 0; const step = 62 / (Q.grass / 2); for (let i = Math.floor((s - 7) / step); i < (s + 55) / step; i++) { const q = i * step; if (q < 2 || q > 5880 || (q > G.bridge[0] - 8 && q < G.bridge[1] + 8)) continue; const h = (k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }; const left = h(1) < 0.5; if (q > 4840 && left) continue; if (left && q > 26 && q < 212) continue; const w = G.half(q, left); const o = w + 0.12 + Math.pow(h(2), 1.6) * (q > 2768 && q < 4765 ? 5.2 : 3.4); if (o > G.clear(q, left) - 0.3 && G.clear(q, left) < 11.9) continue; const p = at(q); const l = left ? o : -o; const e = p.e - p.tn * l; const n = p.n + p.te * l; const dry = h(3) < 0.5; const z = (0.16 + 0.40 * h(4) * h(8)) * (o - w < 0.5 ? 0.7 : 1.15); const j = 0.75 + 0.5 * h(5); put(GL[dry ? 1 : 0], e, G.height(e, n), -n, h(6) * 3, 0.42 + 0.5 * h(7), z, 0.42 + 0.5 * h(7), dry ? [0.40 * j, 0.335 * j, 0.195 * j] : [0.15 * j, 0.205 * j, 0.07 * j]); } GL.forEach(done);
  }
  if (geo.woods) { // Wälder und Hecken der weiteren Umgebung: feste Gruppen von 640 m
    const W = geo.woods; const C = new Map(); for (let i = 0; i < W.n; i++) { const k = `${Math.floor(W.x[i] / 5120)},${Math.floor(W.y[i] / 5120)}`; if (!C.has(k)) C.set(k, []); C.get(k).push(i); } const g = TL[0][2].m.geometry; const r = kit.rng(5);
    for (const l of C.values()) { const L = lay(g, l.length, false); let x0 = 1e9; let x1 = -1e9; let z0 = 1e9; let z1 = -1e9; for (const i of l) { const e = W.x[i] / 8; const n = W.y[i] / 8; const o = i * 4; const R = W.d[o] / 20; const j = 0.85 + r() * 0.3; const c = linc(W.d[o + 1], W.d[o + 2], W.d[o + 3], 1.75 * j); put(L, e, G.demH(e, n) - 0.3, -n, r() * 6.28, R * 1.12, (R * 2.15 + 1) * j, R * 1.12, [c[0] * 0.92, c[1] * 1.05, c[2] * 0.8]); x0 = Math.min(x0, e); x1 = Math.max(x1, e); z0 = Math.min(z0, -n); z1 = Math.max(z1, -n); } done(L); L.m.frustumCulled = true; L.m.boundingSphere = new THREE.Sphere(v3((x0 + x1) / 2, G.demH((x0 + x1) / 2, -(z0 + z1) / 2), (z0 + z1) / 2), Math.hypot(x1 - x0, z1 - z0) / 2 + 160); }
  }

  // --- Tor, Türme, Domfront, Säule: Wahrzeichen in wahrer Grösse an ihrem Platz ------------------------------
  const O = geo.data.origin; const rel = (e, n) => [726000 + e - O[0], 4774000 + n - O[1]];
  const matProp = mat(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'geo-prop' });
  const matCar = mat(new THREE.MeshLambertMaterial({ vertexColors: true }), { key: 'geo-car', fe: 'vec3 V=normalize(vW-cameraPosition); vec3 N=normalize(cross(dFdx(vW),dFdy(vW))); vec3 rr=reflect(V,N); outgoingLight+=skyCol(normalize(vec3(rr.x,abs(rr.y)+0.05,rr.z)))*(0.05+0.5*pow(1.0-abs(dot(V,N)),3.0));' });
  const LM = new Walls(); const TRAV = [0.52, 0.46, 0.34];
  function archWall(a, b, top, tc, w, hA, y0, th, style, col) { // Mauer a → b mit Bogenöffnung bei tc (Meter ab a), beidseitig, mit Laibung
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const nn = [-d[1] * th, d[0] * th]; const P = (u, k) => [a[0] + d[0] * u + nn[0] * k, a[1] + d[1] * u + nn[1] * k]; const cut = [0, tc - w]; for (let i = 1; i < 14; i++) cut.push(tc - w * Math.cos((Math.PI * i) / 14)); cut.push(tc + w, L); const ya = (u) => { const x = Math.abs(u - tc); return x > w + 1e-6 ? y0 - 2 : y0 + hA - w + Math.sqrt(Math.max(0, w * w - x * x)); };
    for (let i = 0; i < cut.length - 1; i++) { const u = cut[i]; const v = cut[i + 1]; if (v - u < 1e-4) continue; const open = u > tc - w - 1e-6 && v < tc + w + 1e-6; const p = open ? ya(Math.min(tc + w, Math.max(tc - w, u))) : y0 - 2; const q = open ? ya(v) : y0 - 2; LM.quad(P(u, 0), P(v, 0), p, q, top, top, u, v, L, 99, y0, style, 0.2, 0, 0, col); LM.quad(P(v, 1), P(u, 1), q, p, top, top, v, u, L, 99, y0, style, 0.2, 0, 0, col); if (open) { LM.quad(P(u, 1), P(u, 0), p, p, p, p, 0, th, L, 99, y0, style, 0.2, 0, 0, col); const k = LM.p.length / 3; LM.top([[...P(u, 0), p], [...P(v, 0), q], [...P(v, 1), q], [...P(u, 1), p]], 0, style, 0.2, col.map((c) => c * 0.7)); void k; } }
    LM.quad(P(tc - w, 1), P(tc - w, 0), y0 - 1, y0 - 1, y0 + hA - w, y0 + hA - w, 0, th, L, 99, y0, style, 0.2, 0, 0, col); LM.quad(P(tc + w, 0), P(tc + w, 1), y0 - 1, y0 - 1, y0 + hA - w, y0 + hA - w, 0, th, L, 99, y0, style, 0.2, 0, 0, col); LM.top([[...P(0, 0)], [...P(L, 0)], [...P(L, 1)], [...P(0, 1)]], top, 11, 0.3, TRAV); LM.quad(P(0, -0.12), P(L, -0.12), top - 1.5, top - 1.5, top - 1.15, top - 1.15, 0, L, L, 99, y0, 11, 0.3, 0, 0, TRAV);
  }
  function tower(e, n, w, y0, top, style, col, ang = 0, seed = 0.3) { const c = Math.cos(ang) * w / 2; const s = Math.sin(ang) * w / 2; const q = [[e - c + s, n - s - c], [e + c + s, n + s - c], [e + c - s, n + s + c], [e - c - s, n - s + c]]; for (let i = 0; i < 4; i++) LM.quad(q[i], q[(i + 1) % 4], y0, y0, top, top, 0, w, w, 99, y0 + 2, style, seed, 0, 0, col); LM.top(q, top, 11, seed, col); return q; }
  const kp = (name, e, n, y, yaw, s = 1) => { const m = new THREE.Mesh(kit.geometry(name, 0), matProp); m.position.set(e, y, -n); m.rotation.y = yaw; m.scale.setScalar(s); m.castShadow = Q.shadow > 0; m.receiveShadow = Q.shadow > 0; world.add(m); return m; };
  if (ride.geo === 'montepulciano') {
    { // Porta al Prato: vier Mauern, zwei Bögen auf der Fahrlinie
      const q = [[655.7, 1343], [669, 1341.8], [668, 1328.6], [655, 1329.6]].map(([e, n]) => rel(e, n)); let y0 = 0; const cross2 = (a, b) => { for (let s = TOWN - 45; s < TOWN + 45; s += 0.25) { const p = at(s); const r = at(s + 0.25); const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const f = (z) => ((b[0] - a[0]) * (z.n - a[1]) - (b[1] - a[1]) * (z.e - a[0])) / L; const u = ((p.e - a[0]) * (b[0] - a[0]) + (p.n - a[1]) * (b[1] - a[1])) / L; if (f(p) * f(r) <= 0 && u > 0 && u < L) return { u: clamp(u, 2.6, L - 2.6), y: p.h }; } return null; };
      for (let i = 0; i < 4; i++) { const a = q[i]; const b = q[(i + 1) % 4]; const c = cross2(a, b); if (c) y0 = c.y; } for (let i = 0; i < 4; i++) { const a = q[i]; const b = q[(i + 1) % 4]; const c = cross2(a, b); const top = y0 + 10.6; if (c) archWall(b, a, top, Math.hypot(b[0] - a[0], b[1] - a[1]) - c.u, 2.05, 5.7, c.y, -1.7, 9, TRAV); else { LM.quad(b, a, y0 - 3, y0 - 3, top, top, 0, 13, 13, 99, y0, 9, 0.2, 0, 0, TRAV); const m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2]; const inn = (p) => [lerp(p[0], m[0], 0.2), lerp(p[1], m[1], 0.2)]; LM.quad(inn(a), inn(b), y0 - 3, y0 - 3, top, top, 0, 13, 13, 99, y0, 9, 0.2, 0, 0, TRAV); LM.top([a, b, inn(b), inn(a)], top, 11, 0.3, TRAV); } }
    }
    { // Dom: rohe Backsteinfront mit Stufengiebel, Glockenturm, Treppe
      const a = rel(349, 832.4); const b = rel(313.7, 845.7); const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const g = Math.max(G.height(...a), G.height(...b)) + 0.6; const h = (u) => { const x = Math.abs(u - L / 2); return g + (x < 6.7 ? 21.6 - x * 0.30 : 17.3 - (x - 6.7) * 0.27); }; const N0 = 36; const P = (u, k = 0) => [a[0] + d[0] * u + d[1] * k, a[1] + d[1] * u - d[0] * k];
      const cs = [0]; for (let i = 1; i < N0; i++) cs.push((L * i) / N0); cs.push(L / 2 - 6.7, L / 2 - 6.699, L / 2 + 6.7, L / 2 + 6.701, L); cs.sort((x, y) => x - y); for (let i = 0; i < cs.length - 1; i++) { const u = cs[i]; const v = cs[i + 1]; if (v - u < 0.005) continue; const e = 1e-3; LM.quad(P(u, 0.7), P(v, 0.7), g - 4, g - 4, h(u + e), h(v - e), u, v, L, 99, g, 7, 0.4, 1, 1, [0.205, 0.125, 0.078]); LM.quad(P(v, -0.6), P(u, -0.6), g + 8, g + 8, h(v - e), h(u + e), v, u, L, 99, g, 7, 0.4, 0, 0, [0.205, 0.125, 0.078]); LM.top([[...P(u, 0.7), h(u + e)], [...P(v, 0.7), h(v - e)], [...P(v, -0.6), h(v - e)], [...P(u, -0.6), h(u + e)]], 0, 11, 0.3, [0.25, 0.17, 0.11]); }
      for (let i = 0; i < 6; i++) { const k0 = 0.7; const k1 = 4.6 - i * 0.62; const y = g - 0.95 + i * 0.17; const lo = -0.6 - (5 - i) * 0.2; const p = [P(lo, k1), P(L * 0.97, k1), P(L * 0.97, k0), P(lo, k0)]; LM.top(p, y, 11, 0.3, [0.44, 0.40, 0.32]); LM.quad(p[0], p[1], y - 2, y - 2, y, y, 0, L, L, 99, y - 3, 11, 0.3, 0, 0, [0.37, 0.33, 0.26]); LM.quad(p[3], p[0], y - 2, y - 2, y, y, 0, 4, 4, 99, y - 3, 11, 0.3, 0, 0, [0.37, 0.33, 0.26]); LM.quad(p[1], p[2], y - 2, y - 2, y, y, 0, 4, 4, 99, y - 3, 11, 0.3, 0, 0, [0.37, 0.33, 0.26]); }
      const t = rel(344.6, 833.6); tower(t[0], t[1], 8.6, g - 4, g + 29, 2, [0.26, 0.155, 0.10], Math.atan2(d[1], d[0]));
    }
    { // Palazzo Comunale: Turm mit Zinnenkranz (Travertin)
      const [e, n] = rel(308.6, 870.5); const g = G.height(e + 4, n); const A = -0.36; tower(e, n, 5.6, g, g + 33, 3, [0.50, 0.45, 0.35], A); tower(e, n, 7, g + 29.4, g + 31.6, 11, [0.47, 0.42, 0.32], A); tower(e, n, 3.6, g + 31, g + 42, 3, [0.50, 0.45, 0.35], A); tower(e, n, 4.6, g + 39.6, g + 41, 11, [0.47, 0.42, 0.32], A);
      for (const [w, y, k] of [[7, g + 31.6, 4], [4.6, g + 41, 3]]) for (let i = 0; i < 4; i++) for (let q = 0; q < k; q++) { const t = (q + 0.5) / k - 0.5; const r = A + (i * Math.PI) / 2; const lx = t * w; const ly = w / 2 - 0.3; tower(e + Math.cos(r) * lx - Math.sin(r) * ly, n + Math.sin(r) * lx + Math.cos(r) * ly, 0.75, y - 0.2, y + 1.1, 11, [0.50, 0.45, 0.35], r); }
    }
    { // Sant'Agostino: helle Renaissance-Front mit Giebel
      const a = rel(549.4, 1191.7); const b = rel(562.5, 1206.6); const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const g = at(6560).h; void g; const y0 = Math.max(G.height(...a), G.height(...b)); const P = (u, k = 0) => [a[0] + d[0] * u + d[1] * k, a[1] + d[1] * u - d[0] * k]; const h = (u) => y0 + 15 + (1 - Math.abs(u - L / 2) / (L / 2)) * 4.4; for (const [u, v] of [[0, L / 2], [L / 2, L]]) { LM.quad(P(u, 0.5), P(v, 0.5), y0 - 3, y0 - 3, h(u), h(v), u, v, L, 99, y0, 8, 0.4, 1, 1, [0.60, 0.545, 0.42]); LM.quad(P(v, -0.5), P(u, -0.5), y0 + 6, y0 + 6, h(v), h(u), v, u, L, 99, y0, 8, 0.4, 0, 0, [0.5, 0.45, 0.35]); LM.top([[...P(u, 1.0), h(u) + 0.05], [...P(v, 1.0), h(v) + 0.05], [...P(v, -0.6), h(v) + 0.05], [...P(u, -0.6), h(u) + 0.05]], 0, 11, 0.3, TRAV); LM.quad(P(u, 0.95), P(v, 0.95), h(u) - 0.5, h(v) - 0.5, h(u) + 0.05, h(v) + 0.05, u, v, L, 99, y0, 11, 0.3, 0, 0, TRAV); } LM.quad(P(-0.2, 0.95), P(L + 0.2, 0.95), y0 + 14.4, y0 + 14.4, y0 + 15.1, y0 + 15.1, 0, L, L, 99, y0, 11, 0.3, 0, 0, TRAV); LM.quad(P(L, 0.5), P(L, -4), y0 - 3, y0 - 3, y0 + 15, y0 + 15, 0, 4, 4, 99, y0, 8, 0.4, 0, 0, [0.56, 0.5, 0.39]); LM.quad(P(0, -4), P(0, 0.5), y0 - 3, y0 - 3, y0 + 15, y0 + 15, 0, 4, 4, 99, y0, 8, 0.4, 0, 0, [0.56, 0.5, 0.39]);
    }
    { const [e, n] = rel(663.6, 1266.2); kp('marzocco', e, n, G.height(e, n), -1.1, 1); }
    { const [e, n] = rel(344, 887); kp('pozzo', e, n, G.height(e, n) - 0.1, 0.35, 0.9); }
    { // Uhrturm mit Pulcinella, heller Travertin, an der Ecke der Piazza Michelozzo
      const [e, n] = rel(563.4, 1188.3); const g = G.height(e - 3, n - 2); const A = -0.62; const T = [0.60, 0.555, 0.45]; tower(e, n, 5.2, g - 2, g + 15.4, 9, T, A, 0.6); for (const y of [7.6, 15.2]) tower(e, n, 5.5, g + y, g + y + 0.35, 11, [0.56, 0.51, 0.40], A); for (let i = 0; i < 4; i++) for (let q = 0; q < 3; q++) { const r = A + (i * Math.PI) / 2; const lx = (q - 1) * 2.35; const ly = 2.45; tower(e + Math.cos(r) * lx - Math.sin(r) * ly, n + Math.sin(r) * lx + Math.cos(r) * ly, 0.6, g + 15.4, g + 16.5, 11, T, r); }
      const f = (u, w, k, y) => { const r = A + (k * Math.PI) / 2; return v3(e + Math.cos(r) * u + Math.sin(r) * w, y, -(n + Math.sin(r) * u - Math.cos(r) * w)); }; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#2b2722'; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.fillStyle = '#efe9da'; x.beginPath(); x.arc(128, 128, 112, 0, 7); x.fill(); x.fillStyle = x.strokeStyle = '#1c1a18'; for (let i = 0; i < 12; i++) { x.save(); x.translate(128, 128); x.rotate((i * Math.PI) / 6); x.fillRect(-4, -104, 8, 24); x.restore(); } x.lineCap = 'round'; for (const [a, l, w] of [[-0.95, 58, 10], [1.05, 84, 7]]) { x.lineWidth = w; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l); x.stroke(); }
      const m = new THREE.Mesh(keep(new THREE.CircleGeometry(0.95, 28)), keep(new THREE.MeshLambertMaterial({ map: keep(texOf(c, 4)), transparent: true }))); for (const k of [0, 3]) { const o = m.clone(); o.position.copy(f(0, 2.66, k, g + 12.2)); o.lookAt(f(0, 9, k, g + 12.2)); world.add(o); }
      const top = new kit.Geo(); top.cyl(0, 0, 0, 0.42, 0.3, 1.15, 10, '#f2efe6'); top.ball(0, 1.38, 0, 0.25, 0.27, 0.25, '#e9c6a6'); top.cyl(0, 1.52, 0, 0.27, 0.05, 0.62, 10, '#f2efe6'); top.beam([0.2, 0.95, 0], [0.95, 1.35, 0], 0.1, 0.08, 6, '#f2efe6'); top.beam([1.75, -0.1, 0], [1.75, 2.5, 0], 0.05, 0.05, 6, '#2a2b2d'); top.beam([0.75, 2.4, 0], [1.8, 2.4, 0], 0.05, 0.05, 6, '#2a2b2d'); top.cyl(1.3, 1.45, 0, 0.42, 0.2, 0.75, 12, '#6f6a52'); const q = new THREE.Mesh(keep(top.build()), matProp); q.position.copy(f(-0.7, 1.2, 3, g + 15.8)); q.rotation.y = A; world.add(q); }
    { // Piazza Grande: roter Backstein im Fischgrat, Rahmen aus Travertin
      const m = mat(new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 }), { key: 'geo-piazza', vp: 'attribute vec3 aT; varying vec3 vT; ', vb: 'vT=aT;', fp: 'varying vec3 vT;', fc: 'vec2 p=vW.xz; p=mat2(0.93,-0.37,0.37,0.93)*p; vec4 n=texture2D(uNoise,p*0.07); vec4 n3=texture2D(uNoise,p*1.7); float D=fwidth(p.x)+fwidth(p.y); vec2 q=p/0.24; float zz=abs(fract(q.x)-0.5)*2.0; float r=q.y+zz*0.9; float jo=smoothstep(0.0,0.14,fract(r*1.9))*smoothstep(0.0,0.06,abs(fract(q.x*2.0)-0.5)+0.02); float kk=h21(vec2(floor(q.x*2.0),floor(r*1.9))); vec3 br=mix(vec3(0.335,0.155,0.115),vec3(0.42,0.225,0.165),kk)*mix(0.62,1.0,jo); br=mix(br,vec3(0.36,0.185,0.135),smoothstep(0.03,0.12,D)); float e=smoothstep(0.0,0.02,vT.x-3.6); vec2 t=p/vec2(0.55,0.32); vec3 tv=vec3(0.45,0.42,0.35)*(0.75+0.4*h21(floor(t+vec2(0.5*mod(floor(t.y),2.0),0.0)))); diffuseColor.rgb=mix(tv,br,e)*(0.80+0.34*n.r)*(0.9+0.2*n3.b);' });
      const C = [[315, 850], [348, 838], [358, 845], [366, 868], [350, 875], [351, 889.5], [331, 895], [323, 893]].map(([e, n]) => rel(e, n)); const mid = [C.reduce((s, c) => s + c[0], 0) / 8, C.reduce((s, c) => s + c[1], 0) / 8]; const pos = []; const nor = []; const t = []; const idx = []; const RN = 22; for (let q = 0; q <= RN; q++) for (let i = 0; i <= 32; i++) { const k = Math.floor(i / 4) % 8; const f = (i % 4) / 4; const a = C[k]; const b = C[(k + 1) % 8]; const x = lerp(a[0], b[0], f); const y = lerp(a[1], b[1], f); const e = lerp(mid[0], x, q / RN); const n = lerp(mid[1], y, q / RN); const nr = G.nearRoad(e, n); const on = nr && nr.s > 0 && Math.abs(nr.l) < G.half(nr.s, nr.l > 0) + 0.2 && nr.s < G.length - 1; pos.push(e, on ? nr.h - 0.25 : Math.max(G.height(e, n), G.height(e + 1, n), G.height(e, n + 1), G.height(e - 1, n), G.height(e, n - 1)) + 0.05, -n); nor.push(0, 1, 0); t.push(Math.hypot(x - mid[0], y - mid[1]) * (1 - q / RN), 0, 0); if (q < RN && i < 32) { const p = q * 33 + i; idx.push(p, p + 33, p + 1, p + 1, p + 33, p + 34); } }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 3)); g.setIndex(idx); m.side = THREE.DoubleSide; const o = new THREE.Mesh(g, m); o.receiveShadow = Q.shadow > 0; o.renderOrder = 2; world.add(o); }
  }
  if (LM.i.length) world.add(LM.mesh());

  // --- Kleine Dinge am Rand: Pfosten, Leitungen, Lampen, Tafeln, Autos ---------------------------------------
  const props = new Map(); const propAt = (s) => { const k = Math.floor(s / 400); if (!props.has(k)) props.set(k, new kit.Geo()); return props.get(k); };
  const spot = (s, l, y = 0) => { const p = at(s); const e = p.e - p.tn * l; const n = p.n + p.te * l; return [e, G.height(e, n) + y, -n]; };
  for (let s = 2830; s < 4740; s += 50) for (const l of [G.half(s, 1) + 0.75, -G.half(s, 0) - 0.75]) { const g = propAt(s); const [x, y, z] = spot(s, l); g.box(x, y - 0.1, z, 0.11, 1.1, 0.11, '#f0f0ec'); g.box(x, y + 0.74, z, 0.125, 0.2, 0.125, '#17181a'); }
  { let last = null; for (let s = 18; s < 905; s += 38) { const g = propAt(s); const p = spot(s, G.half(s, 1) + (s < 210 ? 1.5 : 2.2)); g.cyl(p[0], p[1] - 0.5, p[2], 0.14, 0.1, 8.6, 7, '#8b8170'); g.box(p[0], p[1] + 7.6, p[2], 0.09, 0.09, 0.5, '#5c5850'); const w = [p[0], p[1] + 7.9, p[2]]; if (last) { let a = last; for (let i = 1; i <= 7; i++) { const t = i / 7; const b = [lerp(last[0], w[0], t), lerp(last[1], w[1], t) - 0.9 * 4 * t * (1 - t), lerp(last[2], w[2], t)]; g.beam(a, b, 0.014, 0.014, 3, '#1c1d20'); a = b; } } last = w; } }
  for (let s = 4870; s < 6290; s += 32) { if (s > 5930 && s < 6070) continue; const p = at(s); const l = -(G.half(s, 0) + 0.55); if (G.clear(s, 0) < G.half(s, 0) + 1.2) continue; const g = propAt(s); const [x, y, z] = spot(s, l); g.cyl(x, y - 0.3, z, 0.075, 0.055, 7.6, 7, '#6e767a'); const q = [p.e - p.tn * (l + 1.7), -(p.n + p.te * (l + 1.7))]; g.beam([x, y + 7.2, z], [q[0], y + 7.5, q[1]], 0.05, 0.04, 5, '#6e767a'); g.box(q[0], y + 7.42, q[1], 0.5, 0.12, 0.5, '#d8dcde'); }
  for (let s = TOWN + 12; s < G.length - 25; s += 24) { const left = Math.round(s / 24) % 2 === 0; const c = G.clear(s, left); if (c > 6) continue; const p = at(s); const g = propAt(s); const f = (l, y) => [p.e - p.tn * l, p.h + y, -(p.n + p.te * l)]; const k = left ? 1 : -1; const a = f(k * (c - 0.05), 4.1); const b = f(k * (c - 0.75), 4.35); g.beam(a, b, 0.025, 0.025, 4, '#17181a'); g.box(b[0], b[1] - 0.52, b[2], 0.26, 0.4, 0.26, '#f3e6c0'); g.box(b[0], b[1] - 0.12, b[2], 0.34, 0.08, 0.34, '#17181a'); g.box(b[0], b[1] - 0.58, b[2], 0.2, 0.06, 0.2, '#17181a'); }
  for (let s = TOWN + 40; s < G.length - 60; s += 17) { const r = Math.abs(Math.sin(s * 3.7)); const left = r > 0.5; const c = G.clear(s, left); if (c < 2.2 || c > 7) continue; const p = at(s); const l = (left ? 1 : -1) * (c - 0.42); const m = kp(r > 0.75 ? 'vaso' : r > 0.25 ? 'vaso' : 'spinA', p.e - p.tn * l, p.n + p.te * l, p.h, r * 6, r > 0.25 ? 0.8 : 0.6); m.castShadow = false; }
  function sign(s, l, text, bar) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#111'; x.lineWidth = 7; x.strokeRect(9, 9, 494, 110); x.fillStyle = '#111'; x.font = '700 62px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 68, 460); if (bar) { x.strokeStyle = '#d0202a'; x.lineWidth = 12; x.beginPath(); x.moveTo(16, 112); x.lineTo(496, 16); x.stroke(); }
    const t = keep(texOf(c, 4)); const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.7, 0.43)), keep(new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }))); const p = at(s); const q = spot(s, l); m.position.set(q[0], q[1] + 2.1, q[2]); m.rotation.y = p.yaw; m.castShadow = Q.shadow > 0; world.add(m); const g = propAt(s); for (const d of [-0.6, 0.6]) g.cyl(q[0] + p.tn * d, q[1] - 0.3, q[2] + p.te * d, 0.035, 0.035, 2.65, 6, '#9aa0a3'); }
  if (ride.geo === 'montepulciano') { sign(590, -4.4, 'GRACCIANO', true); sign(4722, -5, 'MONTEPULCIANO'); }
  const carGeo = (color) => { const g = new kit.Geo(); const lo = [[-2.02, 0.3], [-2.08, 0.62], [-1.98, 0.9], [-1.55, 0.98], [1.18, 0.99], [1.86, 0.84], [2.08, 0.62], [2.06, 0.3]]; const hi = [[-1.62, 0.97], [-1.12, 1.4], [-0.6, 1.47], [0.3, 1.45], [1.12, 0.98]]; const shell = (pr, w0, w1, y0, y1, col) => { const w = (y) => lerp(w0, w1, clamp((y - y0) / (y1 - y0), 0, 1)); for (const s of [-1, 1]) { const V = pr.map(([z, y]) => [s * w(y), y, -z]); for (let i = 1; i < V.length - 1; i++) if (s > 0) g.tri(V[0], V[i], V[i + 1], col); else g.tri(V[0], V[i + 1], V[i], col); } for (let i = 0; i < pr.length - 1; i++) { const [z0, a] = pr[i]; const [z1, b] = pr[i + 1]; const A = [-w(a), a, -z0]; const B = [w(a), a, -z0]; const Cc = [w(b), b, -z1]; const D = [-w(b), b, -z1]; g.quad(A, B, Cc, D, i === 0 && pr === hi ? '#15191d' : i === pr.length - 2 && pr === hi ? '#171c21' : col); } };
    shell(lo, 0.86, 0.84, 0.3, 1, color); shell(hi, 0.8, 0.6, 0.97, 1.47, color); for (const s of [-1, 1]) { const q = [[-1.38, 1.02], [-1.0, 1.36], [0.24, 1.38], [0.86, 1.02]].map(([z, y]) => [s * (lerp(0.8, 0.6, (y - 0.97) / 0.5) + 0.012), y, -z]); if (s > 0) g.quad(q[0], q[3], q[2], q[1], '#14181c'); else g.quad(q[0], q[1], q[2], q[3], '#14181c'); for (const z of [-1.28, 1.32]) { g.beam([s * 0.66, 0.32, -z], [s * 0.88, 0.32, -z], 0.32, 0.32, 14, '#131416'); g.beam([s * 0.86, 0.32, -z], [s * 0.895, 0.32, -z], 0.19, 0.19, 10, '#a9afb4'); } g.box(s * 0.62, 0.62, -2.07, 0.34, 0.14, 0.06, '#f4f6f2'); g.box(s * 0.66, 0.72, 2.06, 0.26, 0.14, 0.06, '#a3141c'); } g.box(0, 0.36, 0, 1.6, 0.16, 3.9, '#17191b'); return keep(g.build()); };
  const CARS = ['#e9ebec', '#8d9499', '#1d2126', '#7a1620', '#27466b', '#c9c4b6'].map(carGeo); const car = (i) => { const m = new THREE.Mesh(CARS[i % CARS.length], matCar); m.castShadow = Q.shadow > 0; m.rotation.order = 'YXZ'; world.add(m); return m; };
  const placeCar = (m, s, l, flip) => { const p = at(s); const e = p.e - p.tn * l; const n = p.n + p.te * l; m.position.set(e, Math.abs(l) < G.half(s, l > 0) ? p.h + roadY : G.height(e, n) + 0.03, -n); m.rotation.y = p.yaw + (flip ? Math.PI : 0); m.rotation.x = (flip ? -1 : 1) * Math.atan(p.slope); };
  [[4800, 8.2, 0], [4806, 8.6, 1], [4826, 8.4, 0], [4890, 8.6, 1], [5532, -6.1, 0], [5539, -6.1, 1], [5561, -6.2, 0], [5604, -6.1, 0], [5611, -6.2, 0], [5652, -6.1, 1], [5702, -6.2, 0], [5775, 6.4, 1], [5782, 6.4, 0], [5806, 6.5, 0], [5835, 6.4, 1], [6262, 6.6, 0], [6268, 6.6, 0], [6447, 4.6, 0]].forEach(([s, l, f], i) => { if (Math.abs(l) + 1.1 < G.clear(s, l > 0)) placeCar(car(i), s, l, f); });
  for (const g of props.values()) { const b = keep(g.build()); const m = new THREE.Mesh(b, matProp); m.castShadow = Q.shadow > 0; world.add(m); }
  const traffic = [0, 1].map((i) => ({ m: car(i * 2 + 1), s: -1e4, v: 13 + i * 2, wait: 4 + i * 9 }));

  // --- Fahrer, Sammelstücke, Tore --------------------------------------------------------------------------------
  const { makeRider, glowTex } = createWorldRiders(THREE, kit, matProp, Q); const lane = (s) => -Math.min(1.5, Math.max(0.55, G.half(s, false) * 0.42)) * (1 - 0.65 * sm(TOWN - 34, TOWN - 16, s) * (1 - sm(TOWN + 12, TOWN + 30, s)));
  const player = makeRider({ jersey: '#f2c200', trim: '#e5484d', helmet: '#ffffff', frame: '#e5484d', short: '#16202a', rim: '#e5484d' }); const mate = makeRider({ jersey: ride.companion.jersey, trim: ride.companion.trim, helmet: ride.companion.trim, frame: ride.companion.jersey, name: ride.companion.name, hair: '#3a2418', phase: 1 }); world.add(player.root, mate.root);
  const NC = [['#3d8bfd', '#ffffff'], ['#2fbf71', '#16202a'], ['#ff7a59', '#16202a']]; const npcs = Array.from({ length: Q.npc }, (_, i) => { const m = makeRider({ jersey: NC[i][0], trim: NC[i][1], helmet: NC[i][1], frame: NC[i][0], phase: i * 1.7 }); world.add(m.root); return { m, ds: 90 + i * 160, f: 0.84 + i * 0.05, v: 4, cad: 76 + i * 5 }; });
  const sAtT = (t) => seriesAt(route.d, t); const items = worldItems(ride).map((q) => ({ ...q, s: sAtT(q.t), state: 0, m: null })); const itemGlow = { grapes: '#c47df0', barrel: '#ffb45a', bell: '#ffe08a' }[ride.item.kind] || '#ffffff'; const bursts = [];
  function spawnItem(it) { const g = new THREE.Group(); const m = new THREE.Mesh(kit.item(ride.item.kind), matProp); m.scale.setScalar(0.9); const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: itemGlow, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); gl.scale.setScalar(1.4); g.add(gl, m); const p = at(it.s); const l = lane(it.s); g.position.set(p.e - p.tn * l, p.h + 1.35, -(p.n + p.te * l)); world.add(g); it.m = { g, m, gl, k: 0, y: p.h + 1.35 }; }
  function freeItem(it) { if (!it.m) return; world.remove(it.m.g); it.m.gl.material.dispose(); it.m = null; }
  function burst(pos, color, n) { const p = new Float32Array(n * 3); const v = []; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; v.push([Math.cos(a) * (0.8 + Math.random() * 1.4), 1 + Math.random() * 2.6, Math.sin(a) * (0.8 + Math.random() * 1.4)]); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex, color, size: 0.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.position.copy(pos); m.frustumCulled = false; world.add(m); bursts.push({ m, v, t: 0 }); }

  // --- Kameras ------------------------------------------------------------------------------------------------------
  const CAMS = ['regie', 'hinten', 'nah', 'ego', 'drohne']; let camMode = 'regie'; let shot = null; let shotT = 0; let camBlend = 1; const camPos = v3(); const camLook = v3(); let camInit = false; let shotCool = 14; let regieN = 0;
  const RIG = {
    hinten: () => ({ b: 6.2, y: 2.35, x: 0.4, la: 13, ly: 1.35, lx: 0.2, fov: 60 }), nah: () => ({ b: 4.2, y: 1.5, x: 0.8, la: 12, ly: 1.4, lx: 0.2, fov: 65 }), ego: () => ({ b: 0.42, y: 1.62, x: 0, la: 14, ly: 1.0, lx: 0.3, fov: 74 }), drohne: () => ({ b: 24, y: 15, x: 2.5, la: 26, ly: 0.5, lx: 0, fov: 54 }),
    seite: (t) => ({ b: -1.5 + t * 0.35, y: 1.35 + t * 0.05, x: 4.6, la: -0.4, ly: 1.05, lx: 0, fov: 50, solo: 1 }), vorne: (t) => ({ b: -7.5 + t * 0.25, y: 1.5 + t * 0.12, x: 1.9, la: 0, ly: 1.15, lx: 0, fov: 48, solo: 1 }), kran: (t) => ({ b: 34 - Math.min(t, 10) * 2.6, y: 27 - Math.min(t, 10) * 2.35, x: 5 - Math.min(t, 10) * 0.4, la: 40 - Math.min(t, 10) * 2.4, ly: 1.6, lx: 0, fov: 57 }) };
  let curS = 0; let lastS = null; let time = 0; let width = 0; let height = 0; let scale = 1; let perfT = 0; let perfN = 0; let goodT = 0; let ceil = 1; const moveD = v3(); const stats = { ms: 0, scale: 1 }; let mateS = 3; let turn = 0;
  const gate = (s) => s > TOWN - 28 && s < TOWN + 32;
  function regie(dt, st) {
    shotCool -= dt; if (shot) { shotT += dt; if (shotT > shot.d || (gate(curS) && shot.k !== 'nah')) { shot = null; shotCool = 24 + ((shotT * 977) % 1) * 12; camBlend = 1; } }
    if (!shot && shotCool <= 0 && !st.paused && !gate(curS + 15) && !gate(curS)) { const l = curS > TOWN ? ['nah', 'vorne', 'kran', 'nah'] : ['kran', 'seite', 'drohne', 'vorne', 'nah']; const k = l[regieN++ % l.length]; shot = { k, d: k === 'drohne' ? 13 : k === 'nah' ? 12 : 8 }; shotT = 0; camBlend = 1; }
  }
  const wp = (s, l, y) => { const p = at(s); const z = s < 0 ? s : s > G.length ? s - G.length : 0; return v3(p.e - p.tn * l + p.te * z, p.h + y, -(p.n + p.te * l + p.tn * z)); };
  const keepIn = (s, l, y) => { if (y > 14) return l; const w = Math.max(0.3, Math.min(G.clear(s, l > 0) - 0.7, s > 4840 && s < 5760 && l > 0 ? G.half(s, 1) + 1.5 : 30)); return clamp(l, -w, w); };
  function updateCamera(dt, st) {
    if (camMode === 'regie') regie(dt, st); let k = camMode === 'regie' ? (shot ? shot.k : 'hinten') : camMode; if (gate(curS) && k !== 'ego') k = 'nah'; const R = RIG[k](shotT); const la = lane(curS); const s = curS; const sc = s - R.b; let yy = R.y; if (gate(sc) && yy > 4) yy = 4;
    const want = wp(sc, keepIn(clamp(sc, 0, G.length), la + R.x, yy), yy); const look = R.solo ? wp(s - R.la, la + R.lx, R.ly) : wp(s + R.la, keepIn(s + R.la, lane(s + R.la) * 0.5 + R.lx, R.ly), R.ly); const gy = G.height(want.x, -want.z) + 0.7; if (want.y < gy && !(sc > G.bridge[0] && sc < G.bridge[1])) want.y = gy;
    const rate = !camInit || camBlend === 1 || k === 'ego' ? 1 : 1 - Math.exp(-dt * 5); camInit = true; camBlend = 0; if (rate === 1) { camPos.copy(want); camLook.copy(look); } else { camPos.add(moveD); camLook.add(moveD); camPos.lerp(want, rate); camLook.lerp(look, rate); }
    camera.position.copy(camPos); if (k === 'ego') camera.position.y += Math.sin((time * st.cad) / 60 * Math.PI * 2) * 0.012; camera.lookAt(camLook); if (k !== 'ego') camera.rotateZ(clamp(turn * 0.5, -0.04, 0.04)); const fov = R.fov + (camera.aspect < 0.8 ? 12 : 0); if (Math.abs(camera.fov - fov) > 0.02) { camera.fov += (fov - camera.fov) * (rate === 1 ? 1 : Math.min(1, dt * 2)); camera.updateProjectionMatrix(); }
    const ego = k === 'ego'; player.upper.visible = !ego; for (const l of player.legs) l.th.visible = !ego;
  }
  function resize() { width = canvas.clientWidth || 640; height = canvas.clientHeight || 360; let d = Math.min(Q.dpr, window.devicePixelRatio || 1); d = Math.min(d, Math.sqrt(Q.px / (width * height))); renderer.setPixelRatio(Math.max(0.5, d * scale)); renderer.setSize(width, height, false); camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix(); }
  function adapt(dt) { if (opts.fixed) return; perfT += dt; perfN++; if (perfT < 1.4) return; const ms = (perfT / perfN) * 1000; perfT = 0; perfN = 0; if (ms > 25 && scale > 0.5) { ceil = scale * 0.97; scale = Math.max(0.5, scale * (ms > 40 ? 0.75 : 0.87)); goodT = 0; resize(); } else if (ms < 18.5 && scale < ceil - 0.05) { goodT += 1.4; if (goodT > 7) { scale = Math.min(1, scale * 1.1); goodT = 0; resize(); } } else goodT = 0; stats.ms = ms; stats.scale = scale; }

  // --- Nahe Kacheln: feines Gitter und scharfes Luftbild nur rund um den Fahrer -----------------------------------------
  let dead = false; const queue = [];
  function near(s, all) {
    const p = at(s); const q = at(s + Q.near * 0.45); const d = (c) => { const x = (c.i + 0.5) * GEO_TILE; const y = (c.j + 0.5) * GEO_TILE; return Math.min(Math.hypot(x - p.e, y - p.n), Math.hypot(x - q.e, y - q.n)); };
    for (const c of corridor.values()) { const D = d(c); if (D < Q.near && c.state === 0) { c.state = 1; c.want = D; queue.push(c); } else if (D > Q.near + 190 && c.state === 2) drop(c); } queue.sort((a, b) => a.want - b.want); void all;
  }
  function drop(c) { world.remove(c.near); c.near.geometry.dispose(); c.near = null; c.low.visible = true; if (c.roof) { c.roof.material = matRoofFar; } if (c.tex) c.tex.dispose(); c.tex = null; nearMats.push(c.mat, c.rmat); c.mat = c.rmat = null; c.state = 0; }
  function grab(k) { for (let i = 0; i < nearMats.length; i++) if (nearMats[i].customProgramCacheKey() === k) return nearMats.splice(i, 1)[0]; return k === 'geo-ground' ? groundMat(1) : roofMat(); }
  function buildNear(c) { // ein Stück pro Bild, damit nichts ruckelt
    const g = geoOf([tileGeo(c.i, c.j, opts.quality === 'sparsam' ? 32 : 64)]); own.pop(); c.mat = grab('geo-ground'); c.rmat = grab('geo-roof'); c.mat.userData.uni.uNk.value = 0; c.rmat.userData.uni.uNk.value = 0; c.near = new THREE.Mesh(g, c.mat); c.near.receiveShadow = Q.shadow > 0; world.add(c.near); c.low.visible = false; c.state = 2;
    geoImage(`${geo.dir}n_${c.i}_${c.j}.jpg${geo.v}`).then((im) => { if (dead || c.state !== 2 || !c.mat) return; c.tex = texOf(im, aniso); c.mat.userData.uni.uNear.value = c.tex; c.rmat.userData.uni.uNear.value = c.tex; c.fade = 0; if (c.roof) c.roof.material = c.rmat; }).catch(() => { /* Bild fehlt (offline): grobes Luftbild bleibt */ });
  }

  // --- Bild für Bild -------------------------------------------------------------------------------------------------------
  let vegS = -1e9; let grassS = -1e9; const place = (m, s, l) => { const p = at(s); m.position.set(p.e - p.tn * l, p.h + roadY + 0.02, -(p.n + p.te * l)); m.rotation.order = 'YXZ'; m.rotation.y = p.yaw; m.rotation.x = Math.atan(p.slope); };
  function frame(dt, st) {
    dt = Math.min(0.1, dt); time += dt; U.uTime.value = time % 4000; curS = clamp(st.dist, 0, G.length - 0.5); const jump = lastS === null || Math.abs(curS - lastS) > 70;
    if (jump) { camInit = false; queue.length = 0; for (const c of corridor.values()) if (c.state === 1) c.state = 0; near(curS, true); for (let i = 0; i < 9 && queue.length; i++) buildNear(queue.shift()); for (const it of items) { if (it.m) freeItem(it); it.state = it.s < curS - 2 ? it.state || 3 : 0; } npcs.forEach((n, i) => { n.ds = 70 + i * 140; }); for (const t of traffic) t.s = -1e4; } else { if (queue.length) buildNear(queue.shift()); if (Math.floor(curS / 12) !== Math.floor(lastS / 12)) near(curS); }
    lastS = curS; for (const c of corridor.values()) if (c.tex && c.fade < 1) { c.fade = Math.min(1, c.fade + dt * 2.5); c.mat.userData.uni.uNk.value = c.fade; c.rmat.userData.uni.uNk.value = c.fade; }
    if (Math.abs(curS - vegS) > (opts.quality === 'hoch' ? 9 : 7)) { vegS = curS; fillVeg(curS + 12); } if (Math.abs(curS - grassS) > 4) { grassS = curS; fillGrass(curS); }
    // Fahrer
    const h0 = at(curS - 4).yaw; const h1 = at(curS + 6).yaw; let c = h1 - h0; if (c > Math.PI) c -= 2 * Math.PI; if (c < -Math.PI) c += 2 * Math.PI; turn += (c / 10 - turn) * Math.min(1, dt * 4); const old = player.root.position.clone(); place(player.root, curS, lane(curS)); moveD.subVectors(player.root.position, old); if (jump) moveD.set(0, 0, 0); player.update(dt, st.v, st.paused ? 0 : st.cad, st.rel, -turn * st.v * 0.9);
    const lead = clamp(seriesAt(route.d, st.tw) - st.dist, -20, 30) + 3 + Math.sin(time * 0.13) * 1.1; mateS += (lead - mateS) * Math.min(1, dt * 1.5); const ms = curS + mateS; const ml = lane(ms) + (G.half(ms, true) + G.half(ms, false) > 4.6 ? 1.25 : 0.9); place(mate.root, ms, ml); mate.update(dt, st.v, st.paused ? 0 : 82 + Math.sin(time * 0.05) * 4, st.rel, -turn * st.v * 0.9); mate.label.visible = camMode !== 'ego' || mateS > 3; mate.root.visible = ms < G.length - 1;
    const nom = seriesAt(route.v, st.tw); for (const n of npcs) { const want = nom * (st.rel > 0.8 ? n.f * 0.86 : n.f + 0.06); n.v += (want - n.v) * Math.min(1, dt * 0.4); if (st.paused) n.v += (Math.max(n.v, 3) - n.v) * dt; n.ds += (n.v - st.v) * dt; if (n.ds < -30) n.ds = 190 + ((n.f * 9973 + time) % 1) * 160; if (n.ds > 380) n.ds = 360; const s = curS + n.ds; const vis = s > 1 && s < G.length - 2; n.m.root.visible = vis; if (vis) { place(n.m.root, s, lane(s) - 0.15); if (n.ds < 80) n.m.update(dt, n.v, n.cad, 0.8, 0); } }
    for (const t of traffic) { const on = curS > 2700 && curS < 5850; t.s -= t.v * dt; if (t.s < curS - 60) { t.m.visible = false; t.wait -= dt; if (on && t.wait < 0) { const s = Math.min(6250, curS + 420); if (s > 2830) { t.s = s; t.wait = 6 + (Math.sin(time * 7.7) + 1) * 9; } } } else { t.m.visible = t.s > 2790 && t.s < 6255; if (t.m.visible) placeCar(t.m, t.s, G.half(t.s, true) * 0.5, true); } }
    for (const it of items) { const d = it.s - curS; if (it.state === 0 && d < 140 && d > -3 && !it.m) spawnItem(it); if (!it.m) continue; it.m.g.position.y = it.m.y + Math.sin(time * 2 + it.i) * 0.08; it.m.m.rotation.y = time * 1.6 + it.i; it.m.gl.material.opacity = 0.32 + 0.12 * Math.sin(time * 3 + it.i); if (it.state === 0 && d < 0.8) { const hit = st.hit; const gold = hit && st.cadHit; it.state = hit ? (gold ? 2 : 1) : 3; if (hit) { burst(it.m.g.position, gold ? '#ffd23e' : itemGlow, gold ? 40 : 24); freeItem(it); } if (onItem) onItem(it, hit, gold); } if (it.m && it.state === 3) { it.m.k += dt; it.m.g.scale.setScalar(Math.max(0.01, 1 - it.m.k * 1.6)); if (it.m.k > 0.6 || d < -8) freeItem(it); } }
    for (let i = bursts.length - 1; i >= 0; i--) { const b = bursts[i]; b.t += dt; const p = b.m.geometry.attributes.position; b.v.forEach((v, k) => p.setXYZ(k, v[0] * b.t, v[1] * b.t - 2.4 * b.t * b.t, v[2] * b.t)); p.needsUpdate = true; b.m.material.opacity = Math.max(0, 1 - b.t / 0.9); if (b.t > 0.9) { world.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); bursts.splice(i, 1); } }
    for (const g of gates) if (!g.done && g.s < curS && g.s > curS - 12) { g.done = true; if (onGate) onGate(g); }
    updateCamera(dt, st); sky.position.copy(camera.position);
    if (Q.shadow) { const a = at(curS + Q.shR * 0.45); const tx = (Q.shR * 2) / Q.shadow; sun.target.position.set(Math.round(a.e / tx) * tx, a.h, Math.round(-a.n / tx) * tx); sun.position.copy(sun.target.position).addScaledVector(SUN, 200); } else { sun.target.position.set(0, 0, 0); sun.position.copy(SUN).multiplyScalar(100); }
    adapt(dt); renderer.render(world, camera);
  }
  const gates = []; { let t = 0; let last = 0; for (const q of ride.segments) { const p = q.power === undefined ? 0 : q.power; if (p >= 0.9 && last < p - 0.03) gates.push({ s: sAtT(t), done: false }); last = p; t += q.duration; } }
  function setCamera(m) { if (CAMS.includes(m)) { camMode = m; shot = null; shotCool = 20; camBlend = 1; } return camMode; }
  const nextCamera = () => setCamera(CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]);
  function playShot(k, d = 8) { if (camMode === 'regie' && RIG[k] && !gate(curS)) { shot = { k, d }; shotT = 0; camBlend = 1; } }
  function snapshot(w = 720, h = 480, q = 0.82) { renderer.render(world, camera); const c = document.createElement('canvas'); c.width = w; c.height = h; const k = Math.max(w / canvas.width, h / canvas.height); const sw = w / k; const sh = h / k; c.getContext('2d').drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, w, h); return c.toDataURL('image/jpeg', q); }
  function warmup() { renderer.compile(world, camera); }
  function dispose() { dead = true; for (const it of items) freeItem(it); for (const c of corridor.values()) { if (c.near) c.near.geometry.dispose(); if (c.tex) c.tex.dispose(); } player.free(); mate.free(); for (const n of npcs) n.m.free(); kit.dispose(); for (const o of own) if (o.dispose) o.dispose(); renderer.dispose(); }
  const ambience = () => ({ night: 0, sea: 0, snow: 0, tunnel: 0, lava: 0, desert: 0, storm: 0 });
  return { frame, resize, dispose, warmup, setCamera, nextCamera, playShot, snapshot, ambience, get camera() { return camMode; }, items, stats, CAMS, renderer, get info() { return renderer.info.render; }, sAtMin: (m) => sAtT(m * 60), _: { camera, world, G, corridor, TL, VL } };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createGeoGround };
