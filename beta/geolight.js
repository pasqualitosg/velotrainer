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
uniform vec3 uSun; uniform vec3 uGeoSun; uniform vec3 uSH[9]; uniform sampler2D uSkyT; uniform float uHz; uniform sampler2D uNoise; uniform float uTime; uniform highp sampler2DArray uStoff; uniform highp sampler2DArray uStoffN; uniform float uCloud;
vec3 gN; float gAO; float gGloss; vec3 gTrans; float gSh; float gMetal; float gHor;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 skyLod(vec3 d,float lod){ vec2 uv=vec2(atan(d.x,-d.z)*0.15915494+0.5,1.0-acos(clamp(d.y,-1.0,1.0))*0.31830989/0.53467); vec3 s=pow(textureLod(uSkyT,vec2(uv.x,clamp(uv.y,0.004,0.998)),lod).rgb,vec3(2.2)); return s/max(vec3(1.0)-s,vec3(0.035)); }
vec3 skyCol(vec3 d){ return skyLod(d,5.0); }
vec3 haze(vec3 c, vec3 w){ vec3 v=w-cameraPosition; float D=length(v); float f=1.0-exp(-D*uHz*(0.35+0.65*exp(-max(w.y-280.0,0.0)*0.0016))); vec3 d=v/max(D,0.001); vec3 h=mix(skyLod(normalize(vec3(d.x,0.055,d.z)),6.0),vec3(0.42,0.56,0.80),0.45); h+=vec3(0.55,0.46,0.32)*pow(max(dot(d,uSun),0.0),5.0)*0.35; return min(mix(c,h*0.92,f),vec3(14.0)); }
vec3 shE(vec3 n){ return max(uSH[0]+uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x+uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[6]*(3.0*n.z*n.z-1.0)+uSH[7]*n.x*n.z+uSH[8]*(n.x*n.x-n.y*n.y),vec3(0.03)); }
vec3 st3(vec2 uv,float k){ vec3 t=texture(uStoff,vec3(uv,k)).rgb; return t*t*3.0; }
vec2 stN(vec2 uv,float k){
#ifdef GEO_NORMALS
  return texture(uStoffN,vec3(uv,k)).xy*2.0-1.0;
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
    sh*=mix(s0,s1,k); }
#endif
  if(uCloud>0.0){ float c=texture2D(uNoise,vW.xz*0.00016+vec2(uTime*0.00006,0.0)).a*0.7+texture2D(uNoise,vW.xz*0.0006).g*0.3; sh*=1.0-uCloud*smoothstep(700.0,1900.0,cD)*smoothstep(0.52,0.66,c); }
  vec3 S=uGeoSun*sh; vec3 E=shE(N)*gAO; vec3 alb=diffuseColor.rgb*(1.0-gMetal);
  reflectedLight.directDiffuse+=alb*S*max(nl,0.0); reflectedLight.indirectDiffuse+=alb*E;
  if(gTrans.g>0.0) reflectedLight.directDiffuse+=gTrans*S*(max(-nl,0.0)*0.75+0.25*pow(max(dot(-V,uSun),0.0),3.0));
  if(gGloss>0.0){ float r=mix(0.62,0.045,gGloss); vec3 H=normalize(V+uSun); float nv=max(dot(N,V),0.03); float nh=max(dot(N,H),0.0); vec3 f0=mix(vec3(0.04),diffuseColor.rgb,gMetal); float r2=r*r*r*r; float d=nh*nh*(r2-1.0)+1.0; float D=r2/(3.1416*d*d); vec3 F=f0+(1.0-f0)*pow(1.0-max(dot(H,V),0.0),5.0); float vis=0.25/(mix(nv,1.0,r*r*0.5)*mix(max(nl,0.0),1.0,r*r*0.5)+0.001); reflectedLight.directSpecular+=min(S*max(nl,0.0)*D*vis*F,vec3(12.0));
    vec3 R=reflect(-V,N); vec3 Fe=f0+(max(vec3(gGloss*0.9),f0)-f0)*pow(1.0-nv,5.0); vec3 e=R.y>-0.05?skyLod(normalize(vec3(R.x,max(R.y,0.03),R.z)),mix(6.5,2.0,gGloss)):vec3(0.20,0.17,0.12); e=mix(vec3(0.24,0.205,0.15)*(gHor>0.1?1.25:1.0),e,smoothstep(gHor-0.13,gHor+0.14,R.y)); reflectedLight.indirectSpecular+=e*Fe*gAO; }
}`;

async function loadGeoNature(quality) { // Fotostoffe, Himmel, Pflanzen und Fahrer (für alle vermessenen Strecken gleich)
  const dir = './geo/natur/'; const v = `?v=${GEO_DATA_VERSION}`; const bin = (n) => fetch(`${dir}${n}${v}`).then((r) => { if (!r.ok) throw new Error(`${n} fehlt`); return r.arrayBuffer(); }); const img = (n) => geoImage(`${dir}${n}${v}`); const low = quality === 'sparsam';
  const [sky, stoff, stoffN, leaf, far, farN, tree, rider] = await Promise.all([img('himmel.webp'), img('stoff.webp'), low ? null : img('stoff_n.webp'), img('laub.webp'), img('baum_fern.webp'), img('baum_fern_n.webp'), bin('baum.bin'), bin('fahrer.bin')]);
  return { sky, stoff, stoffN, leaf, far, farN, tree, rider };
}
function geoPack(buf) { const n = new DataView(buf).getUint32(0, true); return { H: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o: 4 + n, buf }; }

function createGeoStage(o) {
  const { THREE, canvas, nature, Q, quality, keep, noise } = o; const low = quality === 'sparsam';
  if (THREE.ShaderChunk.tonemapping_pars_fragment.indexOf('geoTone') < 0) THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, `${GEO_TONE.replace(/\/\/[^\n]*/g, '').replace(/uExpo/g, 'toneMappingExposure')}\nvec3 CustomToneMapping( vec3 color ) { return geoTone(color); }`);
  const post = !low; const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = post ? THREE.NoToneMapping : THREE.CustomToneMapping; renderer.toneMappingExposure = GEO_SUN.exp; renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  const world = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 42000);
  const az = (GEO_SUN.az * Math.PI) / 180; const el = (GEO_SUN.el * Math.PI) / 180; const SUN = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const aniso = Math.min(quality === 'hoch' ? 12 : 6, renderer.capabilities.getMaxAnisotropy());
  // --- Texturen
  const tex = (im, wrap, a = 1) => { const t = keep(new THREE.Texture(im)); t.colorSpace = THREE.NoColorSpace; if (wrap) t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = a; t.needsUpdate = true; return t; };
  function layers(im) { // Bilder untereinander → Stapel
    const n = Object.keys(GEO_LAYERS).length; const S = quality === 'hoch' ? 1024 : low ? 256 : 512; const d = new Uint8Array(S * S * 4 * n); const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }); const h = im.height / n; x.imageSmoothingQuality = 'high'; for (let k = 0; k < n; k++) { x.setTransform(1, 0, 0, -1, 0, S); x.drawImage(im, 0, k * h, im.width, h, 0, 0, S, S); d.set(x.getImageData(0, 0, S, S).data, S * S * 4 * k); }
    const t = keep(new THREE.DataArrayTexture(d, S, S, n)); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
  }
  const skyT = tex(nature.sky, true); const stoff = layers(nature.stoff); const stoffN = nature.stoffN ? layers(nature.stoffN) : stoff;
  const K = [0.886227, 1.023328, 1.023328, 1.023328, 0.858086, 0.858086, 0.247708, 0.858086, 0.429043]; const SH = GEO_SH.map((c, i) => { const l = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; const m = (v, w) => (v + (l - v) * 0.42) * w; return new THREE.Vector3(m(c[0], 1.16), m(c[1], 1.12), m(c[2], 1.05)).multiplyScalar(K[i] / Math.PI); });
  const U = { uSun: { value: SUN }, uGeoSun: { value: new THREE.Vector3(...GEO_SUN.col) }, uSH: { value: SH }, uSkyT: { value: skyT }, uHz: { value: 4.6e-5 }, uNoise: { value: noise }, uTime: { value: 0 }, uStoff: { value: stoff }, uStoffN: { value: stoffN }, uCloud: { value: 0.62 }, uExpo: { value: GEO_SUN.exp } };
  const glsl = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/[^\x00-\x7F]/g, '');
  // --- Sonne: ein scharfer Schatten rund um den Fahrer, ein weiter für Bäume und Häuser dahinter
  const suns = []; const mk = (size, R, near, far, bias, nb) => { const s = new THREE.DirectionalLight('#ffffff', 1); s.castShadow = true; s.shadow.mapSize.set(size, size); const c = s.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = near; c.far = far; s.shadow.bias = bias; s.shadow.normalBias = nb; s.shadow.autoUpdate = false; world.add(s, s.target); suns.push({ s, R, size, x: 1e9, z: 1e9, step: 0, hot: true }); };
  if (Q.shadow) { mk(Q.shadow, Q.shR, 5, 420, -0.0004, 0.03); if (Q.shFar) mk(Q.shFar, Q.shFarR, 5, 1500, -0.0006, 0.35); } else { const s = new THREE.DirectionalLight('#ffffff', 1); world.add(s); }
  let fN = 0; let level = 0; const white = keep(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)); white.needsUpdate = true; const ease = () => { if (level < 2) { level++; if (level === 2) freeRT(); return true; } return false; };
  function aim(p, q) { // p = Mitte nah, q = Mitte weit
    fN++; suns.forEach((L, i) => { const c = i ? q : p; const tx = (L.R * 2) / L.size; const far = Math.hypot(c.x - L.x, c.z - L.z); if (i && far < L.R * 0.13 && !L.hot) { L.s.shadow.needsUpdate = false; return; } L.hot = false; L.x = c.x; L.z = c.z; const f = 1 / (tx * 4); L.s.target.position.set(Math.round(c.x * f) / f, Math.round(c.y), Math.round(c.z * f) / f); L.s.position.copy(L.s.target.position).addScaledVector(SUN, i ? 900 : 230); L.s.shadow.needsUpdate = true; });
  }
  const refreshFar = () => { if (suns[1]) suns[1].hot = true; };

  // Material: Grundgerüst von Three.js (Schatten, Instanzen), Farbe und Licht selber gerechnet
  function mat(base, m) {
    const r = keep(base); r.fog = false; if (!low) r.defines = { ...(r.defines || {}), GEO_NORMALS: 1 };
    r.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U, m.uni || {});
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying vec3 vNw; uniform float uTime;\n${m.vp || ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${m.vb || ''}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${m.vn || ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 wq=vec4(transformed,1.0); vec3 nq=objectNormal;\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq; mat3 im=mat3(instanceMatrix); nq=im*(nq/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])));\n#endif\nvW=(modelMatrix*wq).xyz; vNw=normalize(mat3(modelMatrix)*nq);\n${m.vw || ''}\n}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', glsl(`#include <common>\nvarying vec3 vW; varying vec3 vNw;\n${GEO_COMMON}\n${m.fp || ''}`))
        .replace('#include <map_fragment>', glsl(`gN=normalize(vNw)${m.two ? '*(gl_FrontFacing?1.0:-1.0)' : ''}; gAO=1.0; gGloss=0.0; gTrans=vec3(0.0); gSh=1.0; gMetal=0.0; gHor=0.0;\n${m.fc || '#include <map_fragment>'}`)).replace('#include <color_fragment>', m.vc ? '#include <color_fragment>' : '').replace('#include <alphatest_fragment>', glsl(`#include <alphatest_fragment>\n${m.fa || ''}`))
        .replace('#include <lights_fragment_begin>', glsl(GEO_LIGHTS)).replace('#include <lights_fragment_maps>', '').replace('#include <lights_fragment_end>', '')
        .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;')
        .replace('#include <opaque_fragment>', glsl(`${m.fe || ''}\n#include <opaque_fragment>\ngl_FragColor.rgb=haze(gl_FragColor.rgb,vW);`));
    };
    r.customProgramCacheKey = () => m.key; return r;
  }
  // --- Himmel: das Foto, Sonne als heller Fleck
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(30000, 48, 24)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: glsl(`varying vec3 vD; ${GEO_COMMON} void main(){ vec3 d=normalize(vD); float s=max(dot(d,uSun),0.0); vec3 c=skyLod(d,0.0); c=mix(c,mix(skyLod(normalize(vec3(d.x,0.055,d.z)),6.0),vec3(0.42,0.56,0.80),0.45)*0.92,(1.0-smoothstep(-0.02,0.10,d.y))*0.75); c+=vec3(1.0,0.93,0.80)*(smoothstep(0.99985,0.99995,s)*30.0+1.6*pow(s,1400.0)); gl_FragColor=vec4(c,1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`) })));
  sky.frustumCulled = false; sky.renderOrder = -10; world.add(sky);

  // --- Kamera-Effekte
  let RT = null; const quad = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), null); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (fs, uni) => keep(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: uni, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: glsl(`varying vec2 vUv; ${fs}`), toneMapped: false }));
  const V2 = () => ({ value: new THREE.Vector2() }); const T0 = () => ({ value: null });
  const pAO = pass(`uniform highp sampler2D tD; uniform mat4 uIP; uniform float uF; uniform float uAs; uniform vec2 uPx;
    vec3 P3(vec2 u){ ivec2 z=textureSize(tD,0); ivec2 i=clamp(ivec2(floor(u*vec2(z)+0.001)),ivec2(0),z-1); float d=texelFetch(tD,i,0).r; u=(vec2(i)+0.5)/vec2(z); vec4 p=uIP*vec4(vec3(u,d)*2.0-1.0,1.0); return p.xyz/p.w; }
    void main(){ vec3 P=P3(vUv); if(P.z<-260.0){ gl_FragColor=vec4(1.0,clamp(-P.z/400.0,0.0,1.0),0.0,1.0); return; }
      vec3 a=P3(vUv+vec2(uPx.x,0.0))-P; vec3 b=P-P3(vUv-vec2(uPx.x,0.0)); vec3 c=P3(vUv+vec2(0.0,uPx.y))-P; vec3 d=P-P3(vUv-vec2(0.0,uPx.y)); vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
      float rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))*6.2832; float occ=0.0; float bias=0.02+0.004*-P.z;
      for(int k=0;k<2;k++){ float R=k==0?0.55:2.6; float rad=clamp(R*uF*0.5/-P.z,uPx.y*2.0,k==0?0.10:0.22); float o=0.0; for(int i=0;i<NS;i++){ float f=(float(i)+0.5)/float(NS); float t=rot+float(i)*2.39996+float(k)*1.3; vec2 q=vec2(cos(t)*uAs,sin(t))*rad*sqrt(f); vec2 u=vUv+q; vec3 S=P3(u)-P; float l=length(S)+0.0001; o+=max(dot(S,N)-bias,0.0)/l*(1.0-smoothstep(R*0.7,R*1.9,l))*step(0.001,min(min(u.x,u.y),min(1.0-u.x,1.0-u.y))); } occ+=o/float(NS)*(k==0?1.25:1.05); }
      gl_FragColor=vec4(clamp(1.0-occ*1.25,0.0,1.0),clamp(-P.z/400.0,0.0,1.0),0.0,1.0); }`.replace(/NS/g, quality === 'hoch' ? '9' : '6'), { tD: T0(), uIP: { value: new THREE.Matrix4() }, uF: { value: 1 }, uAs: { value: 1 }, uPx: V2() });
  const pBl = pass('uniform sampler2D tA; uniform vec2 uPx; void main(){ vec2 c=texture2D(tA,vUv).rg; float s=0.0; float w=0.0; for(int y=-2;y<=1;y++) for(int x=-2;x<=1;x++){ vec2 q=texture2D(tA,vUv+(vec2(float(x),float(y))+0.5)*uPx).rg; float k=1.0/(1.0+abs(q.g-c.g)*400.0/(0.15+c.g*8.0)); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.0,1.0); }', { tA: T0(), uPx: V2() });
  const pDn = pass('uniform sampler2D tA; uniform vec2 uPx; void main(){ vec3 s=vec3(0.0); float w=0.0; for(int y=0;y<2;y++) for(int x=0;x<2;x++){ vec3 c=min(texture2D(tA,vUv+(vec2(float(x),float(y))-0.5)*uPx*2.0).rgb,vec3(20.0)); float k=1.0/(1.0+max(c.r,max(c.g,c.b))*0.25); s+=c*k; w+=k; } gl_FragColor=vec4(s/w,1.0); }', { tA: T0(), uPx: V2() });
  const pGa = pass('uniform sampler2D tA; uniform vec2 uDir; void main(){ vec3 s=texture2D(tA,vUv).rgb*0.2270; s+=(texture2D(tA,vUv+uDir*1.3846).rgb+texture2D(tA,vUv-uDir*1.3846).rgb)*0.3162; s+=(texture2D(tA,vUv+uDir*3.2308).rgb+texture2D(tA,vUv-uDir*3.2308).rgb)*0.0703; gl_FragColor=vec4(s,1.0); }', { tA: T0(), uDir: V2() });
  const pEnd = pass(`uniform sampler2D tC; uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tB2; uniform float uExpo; uniform float uTime; uniform vec2 uPx; ${GEO_TONE}
    void main(){ vec3 c=texture2D(tC,vUv).rgb; vec3 n=texture2D(tC,vUv+vec2(uPx.x,0.0)).rgb+texture2D(tC,vUv-vec2(uPx.x,0.0)).rgb+texture2D(tC,vUv+vec2(0.0,uPx.y)).rgb+texture2D(tC,vUv-vec2(0.0,uPx.y)).rgb; c=max(c+clamp((c-n*0.25)*0.22,-0.12*c,0.12*c+0.01),0.0);
      float ao=texture2D(tA,vUv).r; float l=dot(c,vec3(0.3,0.6,0.1)); c*=mix(mix(vec3(0.10,0.08,0.07),vec3(1.0),ao),vec3(1.0),smoothstep(0.35,2.6,l)*0.65);
      c=mix(c,texture2D(tB,vUv).rgb*0.55+texture2D(tB2,vUv).rgb*0.45,0.075); vec2 q=vUv-0.5; c*=1.0-0.34*dot(q,q); c=geoTone(c); c=mix(c*12.92,1.055*pow(max(c,vec3(0.0031308)),vec3(1.0/2.4))-0.055,step(0.0031308,c)); float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.0,vec2(12.9898,78.233)))*43758.5453); c+=(g-0.5)*0.014; gl_FragColor=vec4(c,1.0); }`, { tC: T0(), tA: T0(), tB: T0(), tB2: T0(), uExpo: U.uExpo, uTime: U.uTime, uPx: V2() });
  const rt = (w, h, extra = {}) => { const t = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...extra }); return t; };
  function freeRT() { if (RT) for (const t of Object.values(RT)) if (t && t.dispose) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } RT = null; }
  function targets(w, h) {
    if (RT && RT.w === w && RT.h === h) return; freeRT(); const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); dt.format = THREE.DepthFormat; dt.minFilter = dt.magFilter = THREE.NearestFilter;
    RT = { w, h, main: rt(w, h, { depthBuffer: true, samples: level > 1 ? Math.min(2, Q.msaa) : Q.msaa, depthTexture: dt }), ao: rt(w / 2, h / 2, { type: THREE.UnsignedByteType }), ao2: rt(w / 2, h / 2, { type: THREE.UnsignedByteType }), a: rt(w / 4, h / 4), b: rt(w / 4, h / 4), c: rt(w / 16, h / 16), d: rt(w / 16, h / 16) };
  }
  const draw = (m, t) => { quad.material = m; renderer.setRenderTarget(t); renderer.render(qs, qc); };
  function render() {
    renderer.info.reset(); sky.position.copy(camera.position); if (!post) { renderer.setRenderTarget(null); renderer.render(world, camera); return; }
    const b = renderer.getDrawingBufferSize(new THREE.Vector2()); targets(b.x, b.y); renderer.setRenderTarget(RT.main); renderer.render(world, camera);
    if (level < 1) { pAO.uniforms.tD.value = RT.main.depthTexture; pAO.uniforms.uIP.value.copy(camera.projectionMatrixInverse); pAO.uniforms.uF.value = camera.projectionMatrix.elements[5]; pAO.uniforms.uAs.value = b.y / b.x; pAO.uniforms.uPx.value.set(1 / b.x, 1 / b.y); draw(pAO, RT.ao); pBl.uniforms.tA.value = RT.ao.texture; pBl.uniforms.uPx.value.set(2 / b.x, 2 / b.y); draw(pBl, RT.ao2); }
    pDn.uniforms.tA.value = RT.main.texture; pDn.uniforms.uPx.value.set(1 / b.x, 1 / b.y); draw(pDn, RT.a); const g = (s, t, x, y) => { pGa.uniforms.tA.value = s.texture; pGa.uniforms.uDir.value.set(x, y); draw(pGa, t); }; g(RT.a, RT.b, 4 / b.x, 0); g(RT.b, RT.a, 0, 4 / b.y); pDn.uniforms.tA.value = RT.a.texture; pDn.uniforms.uPx.value.set(4 / b.x, 4 / b.y); draw(pDn, RT.c); for (let i = 0; i < 2; i++) { g(RT.c, RT.d, 16 / b.x, 0); g(RT.d, RT.c, 0, 16 / b.y); }
    const e = pEnd.uniforms; e.tC.value = RT.main.texture; e.tA.value = level < 1 ? RT.ao2.texture : white; e.tB.value = RT.a.texture; e.tB2.value = RT.c.texture; e.uPx.value.set(1 / b.x, 1 / b.y); draw(pEnd, null);
  }
  const compile = () => { if (post) { const b = renderer.getDrawingBufferSize(new THREE.Vector2()); targets(b.x, b.y); renderer.setRenderTarget(RT.main); } renderer.compile(world, camera); renderer.setRenderTarget(null); };
  return { renderer, world, camera, U, SUN, mat, glsl, tex, aniso, aim, refreshFar, render, compile, dispose: freeRT, ease, suns, passes: { pAO, pEnd } };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { geoPack };
