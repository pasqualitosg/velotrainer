/* Velotrainer – Leute in der Stadt: Spaziergänger, Gäste an den Tischen, Leute vor den Läden.
   Vier Körper aus dem MakeHuman-Grundmodell (CC0), acht Bilder Gehen und vier Haltungen, Kleidung und Farben im Shader. Daten: geo/natur/leute.bin (tools/geo/natur/leute.py). */
'use strict';

const GEO_FOLK_V = `
attribute vec3 aR; attribute vec4 aK; attribute vec4 aS; attribute vec4 aC; uniform highp sampler2D uFig; varying vec3 vR; varying vec4 vK; flat varying vec4 vS; flat varying vec4 vC;
vec3 figure(int o){ float f=aS.x; int i,j; float k; if(f<8.0){ i=int(f)%8; j=(i+1)%8; k=fract(f); } else { i=int(f+0.5); j=i; k=0.0; } return mix(texelFetch(uFig,ivec2(gl_VertexID,i*2+o),0).xyz,texelFetch(uFig,ivec2(gl_VertexID,j*2+o),0).xyz,k); }`;
const GEO_FOLK_F = `
varying vec3 vR; varying vec4 vK; flat varying vec4 vS; flat varying vec4 vC; uniform vec4 uBo; uniform vec3 uEye; uniform float uKind;
float ed(float x,float w){ return smoothstep(-w,w,x); }
const vec3 TOPS[12]=vec3[12](vec3(0.62,0.62,0.60),vec3(0.050,0.068,0.115),vec3(0.27,0.062,0.052),vec3(0.27,0.35,0.44),vec3(0.055,0.057,0.062),vec3(0.55,0.47,0.33),vec3(0.13,0.21,0.13),vec3(0.60,0.36,0.30),vec3(0.24,0.25,0.27),vec3(0.50,0.37,0.15),vec3(0.13,0.22,0.24),vec3(0.52,0.55,0.60));
const vec3 LEGS[8]=vec3[8](vec3(0.045,0.065,0.115),vec3(0.38,0.31,0.21),vec3(0.028,0.029,0.034),vec3(0.13,0.18,0.27),vec3(0.50,0.47,0.41),vec3(0.10,0.105,0.075),vec3(0.17,0.115,0.075),vec3(0.21,0.215,0.225));
const vec3 HAIRS[6]=vec3[6](vec3(0.022,0.015,0.011),vec3(0.055,0.031,0.018),vec3(0.11,0.063,0.030),vec3(0.27,0.18,0.085),vec3(0.36,0.35,0.34),vec3(0.17,0.16,0.155));
vec3 folk(){
  float hip=uBo.x,neck=uBo.y,ank=uBo.z,knee=uBo.w; float y=vR.y; float pw=0.0015+length(fwidth(vR))*0.5; float D=length(vW-cameraPosition); vec4 n1=texture2D(uNoise,vR.xy*3.1+vR.z*1.7+vC.w); vec4 n2=texture2D(uNoise,vec2(vR.x*9.0+vR.z*7.0,vR.y*4.0)+vC.w);
  vec3 sk=mix(vec3(0.46,0.30,0.225),vec3(0.27,0.155,0.105),vC.z*vC.z)*(0.88+0.24*n1.r); vec3 hair=HAIRS[int(vS.w)]*(0.65+0.8*n2.g); vec3 top=TOPS[int(vC.x)]; vec3 leg=LEGS[int(vC.y)]; vec3 c; float cloth=0.0; gGloss=0.0; float kd=floor(vK.x+0.5);
  if(kd==1.0){ gGloss=0.10; float st=texture2D(uNoise,vec2(vR.x*16.0+vR.z*14.0,vR.y*1.3)+vC.w).r; return hair*(0.55+0.95*st); }
  if(kd==4.0){ float q=fract(vC.w*3.0); c=q<0.42?vec3(0.50,0.49,0.47):q<0.62?vec3(0.055,0.036,0.024):q<0.8?vec3(0.085,0.10,0.14):vec3(0.24,0.17,0.11); float y0=y; float so=1.0-ed(y0-0.020,0.0015); c=mix(c,q<0.42||q>0.62?vec3(0.46,0.45,0.42):c*0.5,so); c*=1.0-0.25*(1.0-smoothstep(0.0,0.004,abs(y0-0.022))); gGloss=0.22; return c; }
  if(kd==2.0){ vec3 e=vec3(abs(vR.x),vR.yz)-uEye; float r=length(e.xy); c=mix(vec3(0.55,0.53,0.50),vec3(0.07,0.045,0.03),1.0-smoothstep(0.0055,0.0065,r)); gGloss=0.6; return c; }
  if(kd==3.0){ float st=step(0.5,fract(vC.w*7.0)); c=mix(leg,top,step(0.62,fract(vC.w*13.0))); c*=1.0-0.35*st*step(0.55,fract(y*19.0))*step(D,14.0); cloth=1.0; }
  else {
    float arm=vK.y; float hd=ed(y-neck+0.022-0.55*max(0.0,abs(vR.x)-0.055)-0.25*max(0.0,vR.z-0.02)-0.55*max(0.0,-vR.z-0.035),pw)*(1.0-step(0.12,abs(vR.x))); float sl=vS.z;
    if(arm>0.5){ float t=vK.z; float on=1.0-ed(t-sl,0.012); c=mix(sk,top,on); c*=1.0-0.18*on*ed(t-sl+0.045,0.006); cloth=on; }
    else {
      float hem=hip+0.045+0.012*sin(vR.x*9.0+vC.w*30.0); float to=ed(y-hem,pw); c=mix(leg,top,to); c*=1.0-0.30*(1.0-smoothstep(0.0,0.012,abs(y-hem))); cloth=1.0;
      if(uKind>2.5) { float bare=1.0-ed(y-hip+0.10,pw); c=mix(c,sk,bare); cloth*=1.0-bare; }
      else if(vS.y>0.5){ float bare=1.0-ed(y-knee-0.03,pw); c=mix(c,sk,bare); cloth*=1.0-bare; }
      if(fract(vC.w*5.0)<0.35&&uKind<1.5) c=mix(c,c*0.35+0.02,to*(1.0-ed(abs(vR.x)-0.003,pw))*step(0.0,vR.z)*step(neck-0.40,y));
      c*=mix(1.0,0.80,to*step(uKind,1.5)*ed(y-neck+0.045,pw)*(1.0-hd)); c=mix(c,sk,hd); cloth*=1.0-hd;
      float so=1.0-ed(y-ank-0.018,pw); if(so>0.0){ vec3 sh=uKind>2.5?mix(sk,vec3(0.16,0.085,0.045),step(0.5,fract(vR.z*13.0+0.2))*step(0.03,y)+step(y,0.022)):vec3(0.05); c=mix(c,sh,so*step(2.5,uKind)+0.0); }
      if(vK.w>0.02) { c=mix(c,hair,ed(vK.w-0.5+0.25*(n2.b-0.5),0.10)); }
      if(hd>0.5&&vR.z>0.0&&D<14.0){ vec3 e=vec3(abs(vR.x),vR.yz)-uEye; float br=(1.0-smoothstep(0.0025,0.0055,abs(e.y-0.020+0.04*abs(e.x))))*(1.0-smoothstep(0.017,0.022,abs(e.x+0.001))); c=mix(c,hair*0.8+0.01,br*0.75); float lp=(1.0-smoothstep(0.004,0.008,abs(e.y+0.068)))*(1.0-smoothstep(0.020,0.026,abs(vR.x))); c=mix(c,c*vec3(0.98,0.55,0.50),lp*0.8); if(uKind<1.5&&fract(vC.w*11.0)<0.4) c=mix(c,c*0.62+hair*0.2,(1.0-smoothstep(-0.055,-0.035,e.y))*step(-0.135,e.y)*0.8); }
    }
  }
  if(cloth>0.0){ float k=cloth*(1.0-smoothstep(8.0,24.0,D)); vec2 q=vec2(vR.x*1.6+vR.z*0.8,vR.y*3.4-abs(vR.x)*2.2+vR.z*1.4)+vC.w*3.0; vec2 e=vec2(0.05,0.0); float w0=texture2D(uNoise,q*0.42).a; float wx=texture2D(uNoise,(q+e.xy)*0.42).a-w0; float wy=texture2D(uNoise,(q+e.yx)*0.42).a-w0; vec3 T=normalize(cross(gN,vec3(0.13,0.98,0.11))); vec3 B=cross(gN,T); float hf=0.5+0.6*(1.0-smoothstep(0.04,0.28,abs(y-hip)))+0.5*(1.0-smoothstep(0.03,0.16,abs(y-knee))); gN=normalize(gN+(T*wx+B*wy)*1.7*k*hf); c*=0.90+0.20*w0; gSheen=0.3*cloth; } else if(gGloss<0.01){ gGloss=0.0; gTrans=vec3(0.030,0.008,0.005); }
  return c;
}`;

function createGeoPeople(o) {
  const { THREE, stage, nature, Q, keep, G, at, TOWN, seats, pots, sm, roadY, squares } = o; const { mat, glsl } = stage; const { H, o: O, buf } = geoPack(nature.people); const R = o.rng(90210); const NP = H.poses.length; const poseOf = { stand: 8, talk: 9, phone: 10, sit: 11 };
  const models = H.M.map((M, k) => {
    const g = new THREE.BufferGeometry(); const n = M.nv; const rest = new Int16Array(buf, O + M.rest, n * 3); const meta = new Uint8Array(buf, O + M.meta, n * 4); const aR = new Float32Array(n * 3); const aK = new Float32Array(n * 4); for (let i = 0; i < n * 3; i++) aR[i] = rest[i] / H.unit;
    for (let i = 0; i < n; i++) { const p = meta[i * 4]; aK[i * 4] = p === 4 ? 1 : p === 5 ? 2 : p === 6 ? 3 : p === 7 ? 4 : 0; aK[i * 4 + 1] = p === 1 || p === 3 ? 1 : 0; aK[i * 4 + 2] = meta[i * 4 + 1] / 60 - 1; aK[i * 4 + 3] = meta[i * 4 + 2] / 255; }
    g.setAttribute('position', new THREE.BufferAttribute(aR, 3)); g.setAttribute('aR', new THREE.BufferAttribute(aR, 3)); g.setAttribute('aK', new THREE.BufferAttribute(aK, 4)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, O + M.idx, M.ni), 1));
    const T = new Float32Array(n * NP * 2 * 4); M.f.forEach(([p, q], f) => { const P = new Int16Array(buf, O + p, n * 3); const N = new Int8Array(buf, O + q, n * 4); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { T[(f * 2 * n + i) * 4 + c] = P[i * 3 + c] / H.unit; T[((f * 2 + 1) * n + i) * 4 + c] = N[i * 4 + c] / 127; } });
    const tex = keep(new THREE.DataTexture(T, n, NP * 2, THREE.RGBAFormat, THREE.FloatType)); tex.needsUpdate = true; keep(g); return { M, g, tex, k };
  });
  const material = (m, id) => { const uni = { uFig: { value: m.tex }, uBo: { value: new THREE.Vector4(m.M.hip, m.M.neck, m.M.ank, m.M.knee) }, uEye: { value: new THREE.Vector3(...m.M.eye) }, uKind: { value: m.k } }; const v = 'transformed=figure(0); vR=aR; vK=aK; vS=aS; vC=aC;';
    const r = mat(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), { key: id ? 'geo-folk-m' : 'geo-folk', two: 1, ...(id ? { dyn: () => id } : {}), uni, vp: GEO_FOLK_V, vn: 'objectNormal=normalize(figure(1));', vb: v, fp: GEO_FOLK_F, fc: 'diffuseColor.rgb=folk();' });
    const dep = keep(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })); dep.onBeforeCompile = (sh) => { sh.uniforms.uFig = uni.uFig; sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${glsl(GEO_FOLK_V)}`).replace('#include <begin_vertex>', `vec3 ${v}`); }; dep.customProgramCacheKey = () => 'geo-folk-depth'; return { r, dep }; };
  const group = (m, n, id) => { const g = new THREE.InstancedBufferGeometry(); g.index = m.g.index; for (const k of ['position', 'normal', 'aR', 'aK']) g.setAttribute(k, m.g.attributes[k]); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); keep(g); const { r, dep } = material(m, id); const q = new THREE.InstancedMesh(g, r, n); keep({ dispose: () => q.dispose() }); q.customDepthMaterial = dep; q.castShadow = q.receiveShadow = Q.shadow > 0; q.frustumCulled = false; q.count = 0; return q; };
  // Aussehen: Haltung/Phase, kurze Hose, Ärmel, Haarfarbe | Oberteil, Hose, Hautton, Zufall
  let tone = 5; const look = (k, pose) => { tone = (tone + 5) % 12; const sh = k === 0 && R() < 0.45 ? 1 : 0; const sl = k === 1 ? (R() < 0.6 ? 1.86 : 0.62) : k === 0 ? (R() < 0.3 ? 1.86 : 0.58) : R() < 0.35 ? 1.5 : 0.36; const hair = k === 1 ? [4, 5, 4, 1][Math.floor(R() * 4)] : Math.floor(R() * 4.6); return { S: [pose, sh, sl, hair], C: [tone, Math.floor(R() * 8), R() * (R() < 0.12 ? 1 : 0.5), R()] }; };

  // --- Wer steht und sitzt wo ---
  const still = []; const put = (x, y, z, yaw, k, pose) => { still.push({ x, y, z, yaw, k, sc: 0.965 + R() * 0.07, ...look(k, poseOf[pose]) }); }; const kindOf = () => { const q = R(); return q < 0.3 ? 0 : q < 0.52 ? 1 : q < 0.78 ? 2 : 3; };
  for (const [x, y, z, a] of seats) if (R() < 0.5) put(x, y, z, a + Math.PI, kindOf(), 'sit');
  const taken = [...pots.map((p) => [p[0], p[2]]), ...seats.map((p) => [p[0], p[2]])]; const free = (x, z, r) => taken.every(([a, b]) => Math.hypot(a - x, b - z) > r) && still.every((q) => Math.hypot(q.x - x, q.z - z) > r);
  const spotAt = (s, l) => { const p = at(s); return [p.e - p.tn * l, p.h + roadY, -(p.n + p.te * l), p.yaw]; };
  for (let s = TOWN + 16; s < G.length - 40; s += 13 + R() * 15) {
    const left = R() < 0.5; const c = G.clear(s, left); if (c < 3.0 || c > 9) continue; const l = (left ? 1 : -1) * (Math.min(c, 6) - 0.62); const [x, y, z, w] = spotAt(s, l); if (!free(x, z, 0.95)) continue; const q = R(); const wall = w + (left ? -1 : 1) * Math.PI / 2; // wall = Richtung zur Wand
    if (q < 0.5) { const [x2, y2, z2] = spotAt(s + 0.95, l * 0.985); if (!free(x2, z2, 0.75)) continue; const d = Math.atan2(x2 - x, z2 - z); put(x, y, z, d + 0.25, kindOf(), R() < 0.6 ? 'talk' : 'stand'); put(x2, y2, z2, d + Math.PI - 0.25, kindOf(), R() < 0.4 ? 'talk' : 'stand'); } else put(x, y, z, q < 0.68 ? wall + 0.3 : wall + Math.PI + (R() - 0.5) * 0.9, kindOf(), q < 0.8 ? 'stand' : 'phone');
  }
  for (const S of squares) for (let i = 0; i < S.n; i++) { const a = R() * 6.283; const r = Math.sqrt(R()); const e = S.e + Math.cos(a) * r * S.rx; const n = S.n0 + Math.sin(a) * r * S.ry; const q = G.nearRoad(e, n); if (q && Math.abs(q.l) < 2.6 && q.d < 6) continue; if (!free(e, -n, 1.4)) continue; const y = G.height(e, n) + 0.05; const d = R() * 6.283; const m = 1 + Math.floor(R() * 2.7); for (let j = 0; j < m; j++) { const b = d + (j / m) * 6.283; const rr = m > 1 ? 0.55 : 0; put(e + Math.sin(b) * rr, y, -n + Math.cos(b) * rr, b + Math.PI, kindOf(), m > 1 ? (R() < 0.5 ? 'talk' : 'stand') : R() < 0.5 ? 'phone' : 'stand'); } }
  const MAXN = 26; const sets = models.map((m) => { const q = group(m, MAXN); stage.world.add(q); return q; }); const M4 = new THREE.Matrix4(); const E = new THREE.Euler(); const Qn = new THREE.Quaternion(); const P3 = new THREE.Vector3(); const S3 = new THREE.Vector3();
  const setOne = (q, i, p) => { E.set(0, p.yaw, 0); M4.compose(P3.set(p.x, p.y, p.z), Qn.setFromEuler(E), S3.setScalar(p.sc)); q.setMatrixAt(i, M4); q.geometry.attributes.aS.array.set(p.S, i * 4); q.geometry.attributes.aC.array.set(p.C, i * 4); };
  function fill(e, n) { const L = still.map((p) => [Math.hypot(p.x - e, -p.z - n), p]).filter((q) => q[0] < 95).sort((a, b) => a[0] - b[0]); sets.forEach((q) => { q.count = 0; }); for (const [, p] of L) { const q = sets[p.k]; if (q.count < MAXN) setOne(q, q.count++, p); } for (const q of sets) { q.visible = q.count > 0; q.instanceMatrix.needsUpdate = true; q.geometry.attributes.aS.needsUpdate = true; q.geometry.attributes.aC.needsUpdate = true; } }

  // --- Spaziergänger: gehen am Rand hinauf oder hinunter, tauchen weit vorne auf und verschwinden hinter dem Fahrer ---
  const walkers = Array.from({ length: Q.walk || 0 }, (_, i) => { const m = models[[2, 0, 3, 1, 0, 2, 1, 3][i % 8]]; const root = new THREE.Object3D(); const id = stage.track(root); const q = group(m, 1, id); q.count = 1; q.matrixAutoUpdate = false; stage.movers.add(q); return { q, m, root, id, i, s: -1e4, dir: 1, v: 1.2, ph: R() * 8, sc: 0.965 + R() * 0.07, off: 0, l: 0, ...look(m.k, 0) }; });
  const walk = (s) => (s > 4853 && s < 5497) || (s > 5528 && s < 5742); const zone = (s) => walk(s) || (s > TOWN + 14 && s < G.length - 22); // Trottoir vor der Stadt, danach der Corso
  function lateral(s, left) { if (s < TOWN) return G.half(s, left) + 1.2; return Math.max(0.9, Math.min(G.clear(s, left), 4.6) - 0.85); }
  function drop(w, s) { w.s = s; w.dir = w.i % 3 === 0 ? 1 : -1; w.left = true; w.v = 1.05 + R() * 0.3; w.off = R() * 0.5; w.l = lateral(s, w.left) - w.off; }
  function update(dt, curS, jump, speed) {
    walkers.forEach((w, i) => {
      if (jump || w.s < -1e3) drop(w, curS + 14 + i * 17); w.s += w.dir * w.v * dt; if (w.s < curS - 25) drop(w, curS + 85 + R() * 55); if (w.s > curS + 170) drop(w, curS + 60 + R() * 60);
      const on = zone(w.s) && w.s > 1; w.q.visible = on; if (!on) return; const want = lateral(w.s, w.left) - w.off; const want2 = lateral(w.s + w.dir * 2.5, w.left) - w.off; const goal = Math.min(want, want2); w.l += (goal - w.l) * Math.min(1, dt * 0.9 + (jump ? 1 : 0)); w.l = Math.min(w.l, Math.max(0.8, want + w.off + 0.25)); const l = (w.left ? 1 : -1) * w.l; const p = at(w.s); const e = p.e - p.tn * l; const n = p.n + p.te * l; const y = p.h + (w.s < TOWN ? 0.135 : roadY);
      w.ph = (w.ph + ((w.v * dt) / (w.m.M.stride * w.sc)) * 8) % 8; w.root.position.set(e, y, -n); w.root.rotation.y = p.yaw + (w.dir > 0 ? Math.PI : 0); w.root.scale.setScalar(w.sc); w.root.updateMatrixWorld(true); w.q.matrix.identity(); w.S[0] = Math.min(7.999, w.ph); w.q.setMatrixAt(0, w.root.matrixWorld); w.q.instanceMatrix.needsUpdate = true; const a = w.q.geometry.attributes; a.aS.array.set(w.S); a.aS.needsUpdate = true; if (!w.c0) { a.aC.array.set(w.C); a.aC.needsUpdate = true; w.c0 = 1; }
    }); void speed; void sm;
  }
  return { fill, update, walkers, still };
}
