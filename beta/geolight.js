/* Velotrainer – Licht für die vermessene Strecke: Himmel als Foto, Sonne mit nahen und weiten Schatten,
   Umgebungslicht aus dem Himmel, Fotostoffe und die «Kamera» (Umgebungsverdeckung, Lichthof, Filmkurve).
   Alle Rechnungen im Shader laufen in Weltkoordinaten. */
'use strict';

const GEO_SUN = { az: 104, el: 47.9, col: [3.25, 2.96, 2.52], exp: 0.70 };
// Umgebungslicht des Himmelsfotos als Kugelfunktionen (gerechnet mit tools/geo/assets.py, Sonne herausgenommen)
const GEO_SH = [[1.468, 1.558, 1.98], [0.41, 0.648, 1.268], [0.075, 0.09, 0.12], [0.356, 0.458, 0.678], [0.345, 0.442, 0.678], [0.074, 0.085, 0.114], [-0.137, -0.167, -0.259], [0.126, 0.137, 0.173], [-0.019, 0.012, 0.049]];
const GEO_LAYERS = { quader: 0, bruchstein: 1, backstein: 2, putz: 3, ziegel: 4, asphalt: 5, altputz: 6, kies: 7, gras: 8, holz: 9, rinde: 10, erde: 11 };

const GEO_TONE = `
vec3 geoTone(vec3 c){ // Filmkurve: weiche Lichter, satte Mitten, Farben laufen in hellen Stellen aus
  c=max(c*uExpo,0.0); float p=max(c.r,max(c.g,c.b)); float l=dot(c,vec3(0.2126,0.7152,0.0722));
  c=mix(c,vec3(l),smoothstep(1.1,6.0,p)*0.55);
  vec3 a=c*(c*2.60+0.030)/(c*(c*2.36+0.62)+0.15); vec3 s=clamp(a,0.0,1.0);
  float g=dot(s,vec3(0.2126,0.7152,0.0722)); s=mix(vec3(g),s,1.04); s*=mix(vec3(0.985,1.0,1.03),vec3(1.018,1.0,0.965),smoothstep(0.02,0.65,g)); return clamp(s,0.0,1.0);
}`;

const GEO_COMMON = `
uniform vec3 uSun; uniform vec3 uGeoSun; uniform vec3 uSH[9]; uniform sampler2D uSkyT; uniform float uHz; uniform sampler2D uNoise; uniform float uTime; uniform highp sampler2DArray uStoff; uniform highp sampler2DArray uStoffN; uniform float uCloud; uniform float uFrame; uniform float uBias;
vec3 gN; float gAO; float gGloss; vec3 gTrans; float gSh; float gMetal; float gHor; float gWarm; float gSheen; float gDynS; uniform float uMvId;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 skyLod(vec3 d,float lod){ vec2 uv=vec2(atan(d.x,-d.z)*0.15915494+0.5,1.0-acos(clamp(d.y,-1.0,1.0))*0.31830989/0.53467); vec3 s=pow(textureLod(uSkyT,vec2(uv.x,clamp(uv.y,0.004,0.998)),lod).rgb,vec3(2.2)); return s/max(vec3(1.0)-s,vec3(0.035)); }
vec3 skyCol(vec3 d){ return skyLod(d,5.0); }
vec3 haze(vec3 c, vec3 w){ vec3 v=w-cameraPosition; float D=length(v); float f=1.0-exp(-D*uHz*(0.35+0.65*exp(-max(w.y-280.0,0.0)*0.0016))); vec3 d=v/max(D,0.001); vec3 h=mix(skyLod(normalize(vec3(d.x,0.055,d.z)),6.0),vec3(0.42,0.56,0.80),0.45); h+=vec3(0.55,0.46,0.32)*pow(max(dot(d,uSun),0.0),5.0)*0.35; return min(mix(c,h*0.92,f),vec3(14.0)); }
vec3 shE(vec3 n){ return max(uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[6]*(3.0*n.z*n.z-1.0)+uSH[7]*n.x*n.z+uSH[8]*(n.x*n.x-n.y*n.y),vec3(0.03)); }
vec3 st3(vec2 uv,float k){ vec3 t=texture(uStoff,vec3(uv,k),uBias).rgb; return t*t*3.0; }
vec2 stN(vec2 uv,float k){
#ifdef GEO_NORMALS
  return texture(uStoffN,vec3(uv,k),uBias).xy*2.0-1.0;
#else
  return vec2(0.0);
#endif
}`;

const GEO_LIGHTS = `
{ vec3 N=normalize(gN); vec3 V=normalize(cameraPosition-vW); float nl=dot(N,uSun); float sh=gSh; float cD=length(vW-cameraPosition);
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  if(sh>0.0&&(nl>0.0||gTrans.g>0.0)&&cD<900.0){ vec3 a=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w; vec2 e=abs(a.xy*2.0-1.0); float k=smoothstep(0.84,0.98,max(e.x,e.y)); float s0=1.0; float s1=1.0;
    if(k<1.0) s0=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,1.0,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
  #if NUM_DIR_LIGHT_SHADOWS > 1
    if(k>0.0){ s1=getShadow(directionalShadowMap[1],directionalLightShadows[1].shadowMapSize,1.0,directionalLightShadows[1].shadowBias,directionalLightShadows[1].shadowRadius,vDirectionalShadowCoord[1]); vec3 b=vDirectionalShadowCoord[1].xyz; vec2 f=abs(b.xy*2.0-1.0); s1=mix(s1,1.0,smoothstep(0.88,0.99,max(f.x,f.y))); }
  #endif
    sh*=mix(s0,s1,k);
  #if NUM_DIR_LIGHT_SHADOWS > 2
    if(sh>0.0&&cD<60.0){ vec3 m=vDirectionalShadowCoord[2].xyz; if(m.x>0.0&&m.x<1.0&&m.y>0.0&&m.y<1.0){ float s2=getShadow(directionalShadowMap[2],directionalLightShadows[2].shadowMapSize,1.0,directionalLightShadows[2].shadowBias,directionalLightShadows[2].shadowRadius,vDirectionalShadowCoord[2]); if(s2<0.97) gDynS=1.0; sh*=s2; } }
  #endif
  }
#endif
  if(uCloud>0.0){ float c=texture2D(uNoise,vW.xz*0.00016+vec2(uTime*0.00006,0.0)).a*0.7+texture2D(uNoise,vW.xz*0.0006).g*0.3; sh*=1.0-uCloud*smoothstep(700.0,1900.0,cD)*smoothstep(0.52,0.66,c); }
  vec3 S=uGeoSun*sh; vec3 E=shE(N)*gAO; if(gWarm>0.0) E=mix(E,vec3(dot(E,vec3(0.3,0.59,0.11)))*vec3(1.17,1.0,0.80),gWarm); vec3 alb=diffuseColor.rgb*(1.0-gMetal);
  reflectedLight.directDiffuse+=alb*S*max(nl,0.0); reflectedLight.indirectDiffuse+=alb*E;
  if(gTrans.g>0.0) reflectedLight.directDiffuse+=gTrans*S*(max(-nl,0.0)*0.75+0.25*pow(max(dot(-V,uSun),0.0),3.0));
  if(gSheen>0.0){ float f=pow(1.0-max(dot(N,V),0.0),3.0)*gSheen; reflectedLight.indirectDiffuse+=(diffuseColor.rgb*0.6+0.06)*f*(E+S*max(nl,0.0)*0.6); }
  if(gGloss>0.0){ float r=mix(0.62,0.045,gGloss); vec3 H=normalize(V+uSun); float nv=max(dot(N,V),0.03); float nh=max(dot(N,H),0.0); vec3 f0=mix(vec3(0.04),diffuseColor.rgb,gMetal); float r2=r*r*r*r; float d=nh*nh*(r2-1.0)+1.0; float D=r2/(3.1416*d*d); vec3 F=f0+(1.0-f0)*pow(1.0-max(dot(H,V),0.0),5.0); float vis=0.25/(mix(nv,1.0,r*r*0.5)*mix(max(nl,0.0),1.0,r*r*0.5)+0.001); reflectedLight.directSpecular+=min(S*max(nl,0.0)*D*vis*F,vec3(12.0));
    vec3 R=reflect(-V,N); vec3 Fe=f0+(max(vec3(gGloss*0.9),f0)-f0)*pow(1.0-nv,5.0); vec3 e=R.y>-0.05?skyLod(normalize(vec3(R.x,max(R.y,0.03),R.z)),mix(6.5,2.0,gGloss)):vec3(0.20,0.17,0.12); e=mix(vec3(0.24,0.205,0.15)*(gHor>0.1?1.25:1.0),e,smoothstep(gHor-0.13,gHor+0.14,R.y)); reflectedLight.indirectSpecular+=e*Fe*gAO; }
}`;

async function loadGeoNature(quality) { // Fotostoffe, Himmel, Pflanzen und Fahrer (für alle vermessenen Strecken gleich)
  const dir = './geo/natur/'; const v = `?v=${GEO_DATA_VERSION}`; const bin = (n) => fetch(`${dir}${n}${v}`).then((r) => { if (!r.ok) throw new Error(`${n} fehlt`); return r.arrayBuffer(); }); const img = (n) => geoImage(`${dir}${n}${v}`); const low = quality === 'sparsam'; const fine = quality === 'hoch' || quality === 'maximal';
  const [sky, stoff, stoffN, leaf, far, farN, tree, rider, people] = await Promise.all([img('himmel.webp'), img('stoff.webp'), low ? null : img('stoff_n.webp'), img('laub.webp'), img('baum_fern.webp'), img('baum_fern_n.webp'), bin('baum.bin'), bin('fahrer.bin'), low ? null : bin('leute.bin').catch(() => null)]);
  return { sky, stoff, stoffN, leaf, far, farN, tree, rider, people };
}
function geoPack(buf) { const n = new DataView(buf).getUint32(0, true); return { H: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o: 4 + n, buf }; }

function createGeoStage(o) {
  const { THREE, canvas, nature, Q, quality, keep, noise } = o; const low = quality === 'sparsam'; const fine = quality === 'hoch' || quality === 'maximal';
  if (THREE.ShaderChunk.tonemapping_pars_fragment.indexOf('geoTone') < 0) THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, `${GEO_TONE.replace(/\/\/[^\n]*/g, '').replace(/uExpo/g, 'toneMappingExposure')}\nvec3 CustomToneMapping( vec3 color ) { return geoTone(color); }`);
  const post = !low; const taa = post && Q.taa && !o.still; const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = post ? THREE.NoToneMapping : THREE.CustomToneMapping; renderer.toneMappingExposure = GEO_SUN.exp; renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const world = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 42000);
  const az = (GEO_SUN.az * Math.PI) / 180; const el = (GEO_SUN.el * Math.PI) / 180; const SUN = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const aniso = Math.min(fine ? 16 : 6, renderer.capabilities.getMaxAnisotropy());
  // --- Texturen
  const tex = (im, wrap, a = 1) => { const t = keep(new THREE.Texture(im)); t.colorSpace = THREE.NoColorSpace; if (wrap) t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = a; t.needsUpdate = true; return t; };
  function layers(im) { // Bilder untereinander → Stapel
    const n = Object.keys(GEO_LAYERS).length; const S = fine ? 1024 : low ? 256 : 512; const d = new Uint8Array(S * S * 4 * n); const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }); const h = im.height / n; x.imageSmoothingQuality = 'high'; for (let k = 0; k < n; k++) { x.setTransform(1, 0, 0, -1, 0, S); x.drawImage(im, 0, k * h, im.width, h, 0, 0, S, S); d.set(x.getImageData(0, 0, S, S).data, S * S * 4 * k); }
    const t = keep(new THREE.DataArrayTexture(d, S, S, n)); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
  }
  const skyT = tex(nature.sky, true); const stoff = layers(nature.stoff); const stoffN = nature.stoffN ? layers(nature.stoffN) : stoff;
  const K = [0.886227, 1.023328, 1.023328, 1.023328, 0.858086, 0.858086, 0.247708, 0.858086, 0.429043]; const SH = GEO_SH.map((c, i) => { const l = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; const m = (v, w) => (v + (l - v) * 0.42) * w; return new THREE.Vector3(m(c[0], 1.16), m(c[1], 1.12), m(c[2], 1.05)).multiplyScalar(K[i] / Math.PI); });
  const U = { uSun: { value: SUN }, uGeoSun: { value: new THREE.Vector3(...GEO_SUN.col) }, uSH: { value: SH }, uSkyT: { value: skyT }, uHz: { value: 4.6e-5 }, uNoise: { value: noise }, uTime: { value: 0 }, uStoff: { value: stoff }, uStoffN: { value: stoffN }, uCloud: { value: 0.62 }, uExpo: { value: GEO_SUN.exp }, uFrame: { value: 0 }, uBias: { value: 0 } };
  const glsl = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/[^\x00-\x7F]/g, '');
  // --- Sonne: ein scharfer Schatten rund um den Fahrer, ein weiter für Bäume und Häuser dahinter
  const suns = []; const mk = (size, R, near, far, bias, nb) => { const s = new THREE.DirectionalLight('#ffffff', 1); s.castShadow = true; s.shadow.mapSize.set(size, size); const c = s.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = near; c.far = far; s.shadow.bias = bias; s.shadow.normalBias = nb; s.shadow.autoUpdate = false; s.shadow.radius = suns.length === 2 ? 2.6 : 1.3; world.add(s, s.target); suns.push({ s, R, size, x: 1e9, z: 1e9, step: 0, hot: true }); };
  if (Q.shadow) { mk(Q.shadow, Q.shR, 5, 420, -0.0004, 0.03); mk(Q.shFar, Q.shFarR, 5, 1500, -0.0006, 0.35); mk(Q.shadow >= 2048 ? 1536 : 1024, 7, 5, 120, -0.0006, 0.004); } else { const s = new THREE.DirectionalLight('#ffffff', 1); world.add(s); }
  let fN = 0; let level = 0; const white = keep(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)); white.needsUpdate = true; const ease = () => { if (level < 2) { level++; if (level === 2) freeRT(); return true; } return false; };
  // Bewegte Dinge haben eine eigene, enge Schattenkarte (jedes Bild neu, dafür sehr scharf); die beiden anderen werden nur neu gerechnet,
  // wenn der Fahrer ein Stück weiter ist
  const movers = new THREE.Group(); world.add(movers); const uMvId = { value: 1 }; U.uMvId = uMvId;
  if (Q.shadow) { const sm = renderer.shadowMap; const orig = sm.render; sm.render = (lights, scene, cam) => { const mv = suns[2].s; const st = lights.filter((l) => l !== mv && l.shadow.needsUpdate); if (st.length) { movers.visible = false; orig.call(sm, st, scene, cam); movers.visible = true; } if (lights.includes(mv) && mv.shadow.needsUpdate) orig.call(sm, [mv], movers, cam); }; }
  function aim(p, q, r, R) { // p = Mitte nah, q = Mitte weit, r / R = Mitte und Umkreis der Fahrer
    fN++; suns.forEach((L, i) => {
      const c = i === 2 ? r : i ? q : p; if (i === 2 && Math.abs(R - L.R) > 0.01) { L.R = R; const m = L.s.shadow.camera; m.left = m.bottom = -R; m.right = m.top = R; m.updateProjectionMatrix(); } const tx = (L.R * 2) / L.size; const far = Math.hypot(c.x - L.x, c.z - L.z);
      if (i < 2 && far < L.R * (i ? 0.13 : 0.07) && !L.hot) { L.s.shadow.needsUpdate = false; return; } if (i === 1 && suns[0].fresh && !L.hot) return; L.fresh = true; if (i === 0) L.fresh = !L.hot; L.hot = false; L.x = c.x; L.z = c.z; const f = 1 / (tx * 4);
      if (i === 2) L.s.target.position.copy(c); else L.s.target.position.set(Math.round(c.x * f) / f, Math.round(c.y), Math.round(c.z * f) / f); L.s.position.copy(L.s.target.position).addScaledVector(SUN, i === 2 ? 60 : i ? 900 : 230); L.s.shadow.needsUpdate = true;
    }); if (suns[0]) suns[0].fresh = false;
  }
  const refreshFar = () => { if (suns[1]) suns[0].hot = suns[1].hot = true; };

  // Material: Grundgerüst von Three.js (Schatten, Instanzen), Farbe und Licht selber gerechnet
  function mat(base, m) {
    const r = keep(base); r.fog = false; if (!low) r.defines = { ...(r.defines || {}), GEO_NORMALS: 1 };
    r.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, m.uni || {}); if (m.dyn) sh.uniforms.uDyn = { value: post ? m.dyn() : 1 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vNw; uniform float uTime;\n${m.vp || ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${m.vb || ''}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${m.vn || ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 wq=vec4(transformed,1.0); vec3 nq=objectNormal;\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq; mat3 im=mat3(instanceMatrix); nq=im*(nq/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])));\n#endif\nvW=(modelMatrix*wq).xyz; vNw=normalize(mat3(modelMatrix)*nq);\n${m.vw || ''}\n}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', glsl(`#include <common>\nvarying vec3 vW; varying vec3 vNw;\n${GEO_COMMON}\n${m.dyn ? 'uniform float uDyn;' : ''}\n${m.fp || ''}`))
        .replace('#include <map_fragment>', glsl(`gN=normalize(vNw)${m.two ? '*(gl_FrontFacing?1.0:-1.0)' : ''}; gAO=1.0; gGloss=0.0; gTrans=vec3(0.0); gSh=1.0; gMetal=0.0; gHor=0.0; gWarm=0.0; gSheen=0.0; gDynS=0.0;\n${m.fc || '#include <map_fragment>'}`)).replace('#include <color_fragment>', m.vc ? '#include <color_fragment>' : '').replace('#include <alphatest_fragment>', glsl(`#include <alphatest_fragment>\n${m.fa || ''}`))
        .replace('#include <lights_fragment_begin>', glsl(GEO_LIGHTS)).replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '')
        .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;')
        .replace('#include <opaque_fragment>', glsl(`${m.fe || ''}\n#include <opaque_fragment>\ngl_FragColor.rgb=haze(gl_FragColor.rgb,vW);${m.dyn ? `\ngl_FragColor.a=${m.dynV || 'uDyn'};` : m.leaf || base.transparent ? '' : '\nif(gDynS>0.5) gl_FragColor.a=100.0;'}`)).replace('#include <shadowmap_pars_fragment>', THREE.ShaderChunk.shadowmap_pars_fragment.replace(/interleavedGradientNoise\( gl_FragCoord\.xy \)/g, 'interleavedGradientNoise( gl_FragCoord.xy + uFrame * 5.588238 )'));
    };
    r.customProgramCacheKey = () => m.key; return r;
  }
  // --- Himmel: das Foto, Sonne als heller Fleck
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(30000, 48, 24)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: glsl(`varying vec3 vD; ${GEO_COMMON} void main(){ vec3 d=normalize(vD); float s=max(dot(d,uSun),0.0); vec3 c=skyLod(d,0.0); c=mix(c,mix(skyLod(normalize(vec3(d.x,0.055,d.z)),6.0),vec3(0.42,0.56,0.80),0.45)*0.92,(1.0-smoothstep(-0.02,0.10,d.y))*0.75); c+=vec3(1.0,0.93,0.80)*(smoothstep(0.99985,0.99995,s)*30.0+1.6*pow(s,1400.0)); gl_FragColor=vec4(c,1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`) })));
  sky.frustumCulled = false; sky.renderOrder = -10; world.add(sky);

  // --- Bewegte Dinge (Fahrer, Autos): jedes meldet sich an, damit das vorige Bild am richtigen Ort gesucht wird
  const moving = []; const track = (src) => { moving.push({ m: typeof src === 'function' ? src : () => src.matrixWorld, p: null }); return moving.length + 1; };

  // --- Kamera-Effekte
  let RT = null; const quad = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), null); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const over = new THREE.Scene();
  const pass = (fs, uni) => keep(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: uni, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: glsl(`varying vec2 vUv; ${fs}`), toneMapped: false }));
  const V2 = () => ({ value: new THREE.Vector2() }); const T0 = () => ({ value: null }); const M4 = () => ({ value: new THREE.Matrix4() });
  const SQ = 'vec3 tIn(vec3 c){ return c/(1.0+max(c.r,max(c.g,c.b))); } vec3 tOut(vec3 c){ return c/max(1.0-max(c.r,max(c.g,c.b)),0.012); } vec3 aoMix(vec3 c,float ao){ float l=dot(c,vec3(0.3,0.6,0.1)); return c*mix(mix(vec3(0.10,0.08,0.07),vec3(1.0),ao),vec3(1.0),smoothstep(0.35,2.6,l)*0.65); }';
  const pAO = pass(`uniform highp sampler2D tD; uniform mat4 uIP; uniform float uF; uniform float uAs; uniform vec2 uPx; uniform float uFrame;
    vec3 P3(vec2 u){ ivec2 z=textureSize(tD,0); ivec2 i=clamp(ivec2(floor(u*vec2(z)+0.001)),ivec2(0),z-1); float d=texelFetch(tD,i,0).r; u=(vec2(i)+0.5)/vec2(z); vec4 p=uIP*vec4(vec3(u,d)*2.0-1.0,1.0); return p.xyz/p.w; }
    void main(){ vec3 P=P3(vUv); if(P.z<-260.0){ gl_FragColor=vec4(1.0,clamp(-P.z/400.0,0.0,1.0),0.0,1.0); return; }
      vec3 a=P3(vUv+vec2(uPx.x,0.0))-P; vec3 b=P-P3(vUv-vec2(uPx.x,0.0)); vec3 c=P3(vUv+vec2(0.0,uPx.y))-P; vec3 d=P-P3(vUv-vec2(0.0,uPx.y)); vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
      float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFrame*5.588238,vec2(0.06711056,0.00583715))))*6.2832; float occ=0.0; float bias=0.02+0.004*-P.z;
      for(int k=0;k<2;k++){ float R=k==0?0.55:2.6; float rad=clamp(R*uF*0.5/-P.z,uPx.y*2.0,k==0?0.10:0.22); float o=0.0; for(int i=0;i<NS;i++){ float f=(float(i)+0.5)/float(NS); float t=rot+float(i)*2.39996+float(k)*1.3; vec2 q=vec2(cos(t)*uAs,sin(t))*rad*sqrt(f); vec2 u=vUv+q; vec3 S=P3(u)-P; float l=length(S)+0.0001; o+=max(dot(S,N)-bias,0.0)/l*(1.0-smoothstep(R*0.7,R*1.9,l))*step(0.001,min(min(u.x,u.y),min(1.0-u.x,1.0-u.y))); } occ+=o/float(NS)*(k==0?1.25:1.05); }
      gl_FragColor=vec4(clamp(1.0-occ*1.25,0.0,1.0),clamp(-P.z/400.0,0.0,1.0),0.0,1.0); }`.replace(/NS/g, taa ? '6' : quality === 'mittel' ? '6' : '9'), { tD: T0(), uIP: M4(), uF: { value: 1 }, uAs: { value: 1 }, uPx: V2(), uFrame: U.uFrame });
  const pBl = pass('uniform sampler2D tA; uniform vec2 uPx; void main(){ vec2 c=texture2D(tA,vUv).rg; float s=0.0; float w=0.0; for(int y=-2;y<=1;y++) for(int x=-2;x<=1;x++){ vec2 q=texture2D(tA,vUv+(vec2(float(x),float(y))+0.5)*uPx).rg; float k=1.0/(1.0+abs(q.g-c.g)*400.0/(0.15+c.g*8.0)); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.0,1.0); }', { tA: T0(), uPx: V2() });
  // Mehrere Bilder zusammenrechnen: jedes Bild tastet leicht verschoben ab, das vorige wird an den neuen Ort gerückt und darf nur so weit
  // abweichen, wie die Nachbarn erlauben. Ergebnis: feiner als ein einzelnes Bild, ohne Flimmern, auch bei kleinerer Rechen-Auflösung
  const pTa = pass(`uniform sampler2D tC; uniform sampler2D tH; uniform sampler2D tA; uniform highp sampler2D tD; uniform mat4 uR; uniform vec2 uIn; uniform vec2 uOut; uniform vec2 uJ; uniform mat4 uMv[MV]; uniform float uCut; uniform float uMvId; ${SQ}
    vec3 yc(vec3 c){ return vec3(dot(c,vec3(0.25,0.5,0.25)),dot(c,vec3(0.5,0.0,-0.5)),dot(c,vec3(-0.25,0.5,-0.25))); } vec3 cy(vec3 c){ float t=c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); }
    vec4 hist(vec2 u){ vec2 p=u*uOut; vec2 q=floor(p-0.5)+0.5; vec2 f=p-q; vec2 w0=f*(-0.5+f*(1.0-0.5*f)); vec2 w1=1.0+f*f*(-2.5+1.5*f); vec2 w2=f*(0.5+f*(2.0-1.5*f)); vec2 w3=f*f*(-0.5+0.5*f); vec2 w12=w1+w2; vec2 t12=(q+w2/w12)/uOut; vec2 t0=(q-1.0)/uOut; vec2 t3=(q+2.0)/uOut;
      vec4 s=texture2D(tH,vec2(t12.x,t0.y))*w12.x*w0.y+texture2D(tH,vec2(t0.x,t12.y))*w0.x*w12.y+texture2D(tH,t12)*w12.x*w12.y+texture2D(tH,vec2(t3.x,t12.y))*w3.x*w12.y+texture2D(tH,vec2(t12.x,t3.y))*w12.x*w3.y; float w=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y; return max(s/w,0.0); }
    void main(){ vec2 x=vUv*uIn; ivec2 K=ivec2(floor(x+uJ)); ivec2 mx=ivec2(uIn)-1; vec3 s=vec3(0.0); float w=0.0; vec3 m1=vec3(0.0); vec3 m2=vec3(0.0); float best=2.0; ivec2 bi=K; float conf=0.0; float ao=texture2D(tA,vUv).r; vec3 mn=vec3(9.0); vec3 mxc=vec3(-9.0); float sf=0.0;
      for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ ivec2 q=clamp(K+ivec2(i,j),ivec2(0),mx); vec4 c4=texelFetch(tC,q,0); if(c4.a>99.0) sf=1.0; vec3 c=tIn(aoMix(min(c4.rgb,vec3(40.0)),ao)); vec2 d=(vec2(q)+0.5-uJ)-x; float g=exp(-2.29*dot(d,d)); s+=c*g; w+=g; conf=max(conf,g); vec3 y=yc(c); m1+=y; m2+=y*y; mn=min(mn,y); mxc=max(mxc,y); float z=texelFetch(tD,q,0).r; if(z<best){ best=z; bi=q; } }
      s/=w; vec2 bu=(vec2(bi)+0.5-uJ)/uIn; vec4 cl=vec4(bu*2.0-1.0,best*2.0-1.0,1.0); int id=int(floor(texelFetch(tC,bi,0).a+0.5)); if((id<2||id>99)&&sf>0.5) id=int(uMvId+0.5); vec4 p=id>1&&id<MV+2?uMv[id-2]*cl:uR*cl; vec2 vel=(p.xy/p.w)*0.5+0.5-bu; vec2 hu=vUv+vel;
      float cut=max(uCut,step(min(min(hu.x,hu.y),min(1.0-hu.x,1.0-hu.y)),0.0)); if(cut>0.5){ gl_FragColor=vec4(s,1.0); return; }
      vec4 h=hist(hu); vec3 mu=m1/9.0; vec3 sd=sqrt(max(m2/9.0-mu*mu,vec3(0.0))); float px=length(vel*uOut); float gm=mix(1.35,0.95,smoothstep(2.0,30.0,px)); vec3 lo=max(mn,mu-gm*sd); vec3 hi=min(mxc,mu+gm*sd); vec3 hy=yc(h.rgb); vec3 c0=0.5*(lo+hi); vec3 ex=0.5*(hi-lo)+vec3(0.0008); vec3 dv=hy-c0; vec3 un=abs(dv/ex); float mu2=max(un.x,max(un.y,un.z)); if(mu2>1.0) hy=c0+dv/mu2;
      float n=min(h.a,mix(24.0,1.2,smoothstep(1.15,3.0,mu2))); float al=max(1.0/(n+1.0),mix(0.030,0.085,conf)); al=mix(al,max(al,0.14),smoothstep(12.0,60.0,px)); vec3 o=mix(cy(hy),s,al); gl_FragColor=vec4(max(o,vec3(0.0)),n+1.0); }`.replace(/MV/g, '40'),
  { tC: T0(), tH: T0(), tA: T0(), tD: T0(), uR: M4(), uIn: V2(), uOut: V2(), uJ: V2(), uMv: { value: Array.from({ length: 40 }, () => new THREE.Matrix4()) }, uCut: { value: 1 }, uMvId });
  const pDn = pass(`uniform sampler2D tA; uniform vec2 uPx; uniform float uT; ${SQ} void main(){ vec3 s=vec3(0.0); float w=0.0; for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec3 c=texture2D(tA,vUv+(vec2(float(x),float(y))-0.5)*uPx*2.0).rgb; if(uT>0.5) c=tOut(c); c=min(c,vec3(20.0)); float k=1.0/(1.0+max(c.r,max(c.g,c.b))*0.25); s+=c*k; w+=k; } gl_FragColor=vec4(s/w,1.0); }`, { tA: T0(), uPx: V2(), uT: { value: 0 } });
  const pGa = pass('uniform sampler2D tA; uniform vec2 uDir; void main(){ vec3 s=texture2D(tA,vUv).rgb*0.2270; s+=(texture2D(tA,vUv+uDir*1.3846).rgb+texture2D(tA,vUv-uDir*1.3846).rgb)*0.3162; s+=(texture2D(tA,vUv+uDir*3.2308).rgb+texture2D(tA,vUv-uDir*3.2308).rgb)*0.0703; gl_FragColor=vec4(s,1.0); }', { tA: T0(), uDir: V2() });
  const pEnd = pass(`uniform sampler2D tC; uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tB2; uniform float uExpo; uniform float uTime; uniform vec2 uPx; uniform float uSharp; ${GEO_TONE} ${SQ}
    vec3 rd(vec2 u){ return ${taa ? 'texture2D(tC,u).rgb' : 'tIn(texture2D(tC,u).rgb)'}; }
    void main(){ vec3 e=sqrt(rd(vUv)); vec3 b=sqrt(rd(vUv+vec2(0.0,uPx.y))); vec3 d=sqrt(rd(vUv-vec2(uPx.x,0.0))); vec3 f=sqrt(rd(vUv+vec2(uPx.x,0.0))); vec3 h=sqrt(rd(vUv-vec2(0.0,uPx.y))); vec3 mn=min(min(b,d),min(f,h)); vec3 mx=max(max(b,d),max(f,h)); vec3 hn=min(mn,e)/(4.0*mx+0.0001); vec3 hx=(1.0-max(mx,e))/(4.0*mn-4.0001); vec3 lb=max(-hn,hx); float lo=max(-0.1875,min(max(lb.r,max(lb.g,lb.b)),0.0))*uSharp; vec3 c=(lo*(b+d+f+h)+e)/(4.0*lo+1.0); c=tOut(c*c);
      ${taa ? '' : 'c=aoMix(c,texture2D(tA,vUv).r);'} c=mix(c,texture2D(tB,vUv).rgb*0.55+texture2D(tB2,vUv).rgb*0.45,0.075); vec2 q=vUv-0.5; c*=1.0-0.34*dot(q,q); c=geoTone(c); c=mix(c*12.92,1.055*pow(max(c,vec3(0.0031308)),vec3(1.0/2.4))-0.055,step(0.0031308,c)); float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.0,vec2(12.9898,78.233)))*43758.5453); c+=(g-0.5)*0.012; gl_FragColor=vec4(c,1.0); }`, { tC: T0(), tA: T0(), tB: T0(), tB2: T0(), uExpo: U.uExpo, uTime: U.uTime, uPx: V2(), uSharp: { value: taa ? 0.92 : 0.45 } });
  const rt = (w, h, extra = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...extra }); return t; };
  let HI = null; let hN = 0; let cutN = true; let scale = Q.start || 1; let frameN = 0; const prevVP = new THREE.Matrix4(); const cut = () => { cutN = true; };
  function freeRT() { if (RT) for (const t of Object.values(RT)) if (t && t.dispose) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } RT = null; }
  function freeAll() { freeRT(); if (HI) HI.forEach((t) => t.dispose()); HI = null; }
  function targets(w, h, W, H) {
    if (taa && (!HI || HI[0].width !== W || HI[0].height !== H)) { if (HI) HI.forEach((t) => t.dispose()); HI = [rt(W, H), rt(W, H)]; cutN = true; }
    if (RT && RT.w === w && RT.h === h) return; freeRT(); const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); dt.format = THREE.DepthFormat; dt.minFilter = dt.magFilter = THREE.NearestFilter; const B = taa ? [W, H] : [w, h];
    RT = { w, h, main: rt(w, h, { depthBuffer: true, samples: taa ? 0 : level > 1 ? Math.min(2, Q.msaa) : Q.msaa, depthTexture: dt }), ao: rt(w / 2, h / 2, { type: THREE.UnsignedByteType }), ao2: rt(w / 2, h / 2, { type: THREE.UnsignedByteType }), a: rt(B[0] / 4, B[1] / 4), b: rt(B[0] / 4, B[1] / 4), c: rt(B[0] / 16, B[1] / 16), d: rt(B[0] / 16, B[1] / 16) };
  }
  const draw = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(qs, qc); }; const halton = (i, b) => { let f = 1; let r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }; const bs = new THREE.Vector2(); const vp = new THREE.Matrix4(); const iv = new THREE.Matrix4();
  const inSize = () => { renderer.getDrawingBufferSize(bs); const k = taa ? scale : 1; return [Math.max(64, Math.round(bs.x * k)), Math.max(64, Math.round(bs.y * k)), bs.x, bs.y]; };
  function label() { if (!over.children.length) return; const a = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.render(over, camera); renderer.autoClear = a; }
  function render() {
    renderer.info.reset(); sky.position.copy(camera.position); if (!post) { renderer.setRenderTarget(null); renderer.render(world, camera); label(); return; }
    const [w, h, W, H] = inSize(); targets(w, h, W, H); frameN++; U.uFrame.value = taa ? frameN % 64 : 0; const P = camera.projectionMatrix; const e8 = P.elements[8]; const e9 = P.elements[9]; let jx = 0; let jy = 0; camera.updateMatrixWorld();
    if (taa) { const n = Math.max(8, Math.min(24, Math.round(8 / (scale * scale)))); const k = (frameN % n) + 1; jx = halton(k, 2) - 0.5; jy = halton(k, 3) - 0.5; vp.multiplyMatrices(P, camera.matrixWorldInverse); U.uBias.value = Math.log2(w / W) - 0.7; P.elements[8] -= (2 * jx) / w; P.elements[9] -= (2 * jy) / h; camera.projectionMatrixInverse.copy(P).invert(); }
    renderer.setRenderTarget(RT.main); renderer.render(world, camera);
    if (level < 1) { pAO.uniforms.tD.value = RT.main.depthTexture; pAO.uniforms.uIP.value.copy(camera.projectionMatrixInverse); pAO.uniforms.uF.value = P.elements[5]; pAO.uniforms.uAs.value = h / w; pAO.uniforms.uPx.value.set(1 / w, 1 / h); draw(pAO, RT.ao); pBl.uniforms.tA.value = RT.ao.texture; pBl.uniforms.uPx.value.set(2 / w, 2 / h); draw(pBl, RT.ao2); }
    let src = RT.main.texture; let bw = w; let bh = h;
    if (taa) {
      P.elements[8] = e8; P.elements[9] = e9; camera.projectionMatrixInverse.copy(P).invert(); const u = pTa.uniforms; const o = HI[hN]; hN = 1 - hN; const t = HI[hN]; u.tC.value = RT.main.texture; u.tH.value = o.texture; u.tA.value = level < 1 ? RT.ao2.texture : white; u.tD.value = RT.main.depthTexture; u.uR.value.copy(prevVP).multiply(vp.clone().invert()); u.uIn.value.set(w, h); u.uOut.value.set(W, H); u.uJ.value.set(jx, jy); u.uCut.value = cutN ? 1 : 0;
      iv.copy(vp).invert(); moving.forEach((m, i) => { const c = m.m(); if (!m.p) m.p = c.clone(); const o = u.uMv.value[i]; const e = m.p.elements; const f = c.elements; if (Math.hypot(e[12] - f[12], e[13] - f[13], e[14] - f[14]) > 5) m.p.copy(c); o.copy(c).invert(); o.premultiply(m.p).premultiply(prevVP).multiply(iv); m.p.copy(c); }); draw(pTa, t); prevVP.copy(vp); cutN = false; src = t.texture; bw = W; bh = H;
    }
    pDn.uniforms.uT.value = taa ? 1 : 0; pDn.uniforms.tA.value = src; pDn.uniforms.uPx.value.set(1 / bw, 1 / bh); draw(pDn, RT.a); const g = (s, t, x, y) => { pGa.uniforms.tA.value = s.texture; pGa.uniforms.uDir.value.set(x, y); draw(pGa, t); }; g(RT.a, RT.b, 4 / bw, 0); g(RT.b, RT.a, 0, 4 / bh); pDn.uniforms.uT.value = 0; pDn.uniforms.tA.value = RT.a.texture; pDn.uniforms.uPx.value.set(4 / bw, 4 / bh); draw(pDn, RT.c); for (let i = 0; i < 2; i++) { g(RT.c, RT.d, 16 / bw, 0); g(RT.d, RT.c, 0, 16 / bh); }
    show(src);
  }
  function show(src) { const e = pEnd.uniforms; renderer.getDrawingBufferSize(bs); e.tC.value = src || (HI ? HI[hN].texture : RT.main.texture); e.tA.value = level < 1 ? RT.ao2.texture : white; e.tB.value = RT.a.texture; e.tB2.value = RT.c.texture; e.uPx.value.set(1 / bs.x, 1 / bs.y); draw(pEnd, null); label(); }
  const setScale = (k) => { scale = k; };
  const compile = () => { if (post) { targets(...inSize()); renderer.setRenderTarget(RT.main); } renderer.compile(world, camera); renderer.setRenderTarget(null); };
  return { renderer, world, camera, U, SUN, mat, glsl, tex, aniso, aim, refreshFar, render, compile, show: () => { if (post && RT) show(); else render(); }, dispose: freeAll, ease, setScale, cut, track, movers, uMvId, over, post, taa, suns, passes: { pAO, pEnd, pTa }, moving };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { geoPack };
