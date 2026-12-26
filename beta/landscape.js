'use strict';
// ---------------------------------------------------------------------------
// landscape.js – Fahrtansicht: Pseudo-3D-Strasse, die dem Höhenprofil folgt.
// Vorgeschmack auf die 3D-Welt aus Phase 4. Zeichnet mit Canvas 2D.
// Benötigt climbs.js (altAt, gradeAt, isCobbled).
// ---------------------------------------------------------------------------

function createRideView(canvas, climb) {
  const ctx = canvas.getContext('2d');
  const SEG = 6;            // Meter pro Strassensegment
  const VIEW = 170;         // Segmente voraus (ca. 1 km)
  const ROAD_W = 3.2;       // halbe Strassenbreite in «Welt-Metern» (überzeichnet)
  const EXAG = 3.2;         // Höhen überhöht, damit man die Steigung vor sich sieht
  const CAM_H = 6.5;        // Kamera schräg hinter dem Fahrer
  const prof = climb.profile;
  const total = prof.length;
  let W = 0;
  let H = 0;
  let dpr = 1;

  // --- Zufall mit festem Startwert je Pass ---------------------------------
  let seed = 7;
  for (const ch of climb.id) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  const rand = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

  // --- Kurven: sanfte Wellen + Kehren in den steilen Abschnitten -------------
  const hairpins = [];
  const nH = climb.hairpins || 0;
  if (nH > 0) {
    const steep = [];
    for (let d = 300; d < total - 300; d += 100) if (gradeAt(prof, d) >= 5) steep.push(d);
    for (let i = 0; i < nH && steep.length; i++) {
      const idx = Math.floor(((i + 0.5) / nH) * steep.length);
      hairpins.push({ d: steep[Math.min(steep.length - 1, idx)] + (rand() - 0.5) * 60, dir: i % 2 ? 1 : -1 });
    }
  }
  function curveAt(d) {
    let c = Math.sin(d / 230 + seed % 7) * 0.0009 + Math.sin(d / 97 + seed % 3) * 0.0006;
    for (const h of hairpins) {
      const dd = d - h.d;
      if (dd > -45 && dd < 45) c += h.dir * 0.03 * Math.cos((dd / 45) * Math.PI / 2);
    }
    return c;
  }

  // --- Gegenstände am Strassenrand ----------------------------------------------
  const sprites = [];
  const sc = climb.scenery || {};
  const inRange = (km, r) => r && km >= r[0] && km <= r[1];
  for (let d = 20; d < total + 200; d += 14 + rand() * 18) {
    const alt = altAt(prof, Math.min(d, total));
    const km = d / 1000;
    const side = rand() < 0.5 ? -1 : 1;
    const off = ROAD_W + 2 + rand() * 18;
    if (inRange(km, sc.pasture)) {
      if (rand() < 0.18) sprites.push({ d, x: side * off, kind: 'cow' });
      else if (rand() < 0.05) sprites.push({ d, x: side * (off + 6), kind: 'hut' });
      continue;
    }
    if (alt < 1750 && rand() < 0.75) sprites.push({ d, x: side * off, kind: 'tree', s: 0.8 + rand() * 0.6 });
    else if (alt >= 1600 && rand() < 0.35) sprites.push({ d, x: side * off, kind: 'rock', s: 0.6 + rand() * 0.9 });
  }
  for (let km = 1; km * 1000 < total; km++) sprites.push({ d: km * 1000, x: ROAD_W + 1.2, kind: 'kmpost', label: String(km) });
  for (const lm of climb.landmarks || []) {
    const d = lm.km * 1000;
    if (lm.kind === 'village') {
      sprites.push({ d: d + 10, x: ROAD_W + 1.5, kind: 'townsign', label: lm.name });
      for (let i = 0; i < 9; i++) sprites.push({ d: d + 30 + i * 40 + rand() * 20, x: (i % 2 ? -1 : 1) * (ROAD_W + 6 + rand() * 10), kind: 'chalet' });
    } else if (lm.kind === 'lake') {
      sprites.push({ d, x: -(ROAD_W + 14), kind: 'lake', len: 300 });
      sprites.push({ d: d - 30, x: ROAD_W + 1.5, kind: 'infosign', label: lm.name });
    } else {
      sprites.push({ d, x: ROAD_W + 1.5, kind: 'infosign', label: lm.name });
    }
    if (lm.kind === 'gorge') for (let i = -3; i < 6; i++) { sprites.push({ d: d + i * 25, x: -(ROAD_W + 3), kind: 'wall' }); sprites.push({ d: d + i * 25 + 12, x: ROAD_W + 3, kind: 'wall' }); }
    if (lm.kind === 'cows') for (let i = 0; i < 6; i++) sprites.push({ d: d + i * 30, x: (i % 2 ? -1 : 1) * (ROAD_W + 5 + rand() * 6), kind: 'cow' });
  }
  sprites.push({ d: total, x: 0, kind: 'finish' });
  sprites.push({ d: total - 15, x: ROAD_W + 2, kind: 'passsign', label: `${climb.name.replace(/\s*\(.*\)/, '')} ${climb.summitAlt} m` });
  sprites.sort((a, b) => a.d - b.d);

  // --- Berge im Hintergrund (Parallaxe) ------------------------------------------
  function ridge(n, amp, base, jag) {
    const pts = [];
    let y = 0;
    for (let i = 0; i <= n; i++) {
      y += (rand() - 0.5) * jag;
      y *= 0.85;
      const peak = Math.pow(Math.abs(Math.sin(i * 0.9 + rand())), 3) * amp;
      pts.push(base - peak - y * amp * 0.2);
    }
    return pts;
  }
  const farRidge = ridge(48, 0.24, 0.5, 1);
  const nearRidge = ridge(32, 0.18, 0.58, 1.4);

  // --- Farben nach Höhe ------------------------------------------------------------
  function groundColors(alt, i) {
    const stripe = i % 2 === 0;
    if (alt < 1300) return stripe ? '#3f7d3a' : '#46863f';
    if (alt < 1900) return stripe ? '#5a7f3d' : '#628745';
    if (alt < 2250) return stripe ? '#6e7458' : '#767c60';
    return stripe ? '#80837a' : '#8a8d84';
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || 360;
    H = canvas.clientHeight || 260;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  // --- Zeichnen ---------------------------------------------------------------------
  let heading = 0;      // aufsummierte Kurven → verschiebt den Hintergrund
  let lastDist = 0;
  let pedal = 0;

  function render(dist, kmh, cadence, t) {
    if (!W) resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const d0 = Math.max(0, Math.min(total, dist));
    heading += (d0 - lastDist) * curveAt(d0) * 1.8;
    lastDist = d0;
    pedal += (cadence || 0) / 60 * 2 * Math.PI * (t || 0);
    const horizon = H * 0.42;
    const alt0 = altAt(prof, d0);

    // Himmel
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#5d8fbf');
    sky.addColorStop(1, '#c9dfee');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Berge: ferne Kette, nahe Kette mit Schnee
    const drawRidge = (pts, color, snow, shift, lift) => {
      const span = W * 2.2;
      const off = ((-shift * W) % span + span) % span;
      ctx.fillStyle = color;
      for (const base of [-span, 0, span]) {
        ctx.beginPath();
        ctx.moveTo(base + off - span / 2, H);
        pts.forEach((p, i) => ctx.lineTo(base + off - span / 2 + (i / (pts.length - 1)) * span, (p - lift) * H));
        ctx.lineTo(base + off + span / 2, H);
        ctx.fill();
        if (snow) {
          ctx.fillStyle = 'rgba(245,248,250,0.92)';
          pts.forEach((p, i) => {
            const y = (p - lift) * H;
            if (y < H * 0.24) {
              const x = base + off - span / 2 + (i / (pts.length - 1)) * span;
              ctx.beginPath();
              ctx.moveTo(x - span / pts.length * 0.6, y + H * 0.05);
              ctx.lineTo(x, y);
              ctx.lineTo(x + span / pts.length * 0.6, y + H * 0.05);
              ctx.fill();
            }
          });
          ctx.fillStyle = color;
        }
      }
    };
    const lift = Math.min(0.12, (alt0 - 600) / 14000);   // je höher, desto weiter sieht man
    drawRidge(farRidge, '#8aa3b8', true, heading * 0.15, lift * 0.5);
    drawRidge(nearRidge, '#5e7b8f', true, heading * 0.35, lift);
    // Klausen: Claridenwand links
    const km0 = d0 / 1000;
    if (sc.cliffLeft && km0 > sc.cliffLeft[0] - 3 && km0 < sc.cliffLeft[1] + 0.5) {
      const near = 1 - Math.min(1, Math.abs(km0 - (sc.cliffLeft[0] + 1.5)) / 4);
      ctx.fillStyle = '#7d8a91';
      ctx.beginPath();
      ctx.moveTo(-10, horizon + 10);
      ctx.lineTo(-10, H * (0.05 - near * 0.05));
      ctx.lineTo(W * (0.18 + near * 0.12), H * (0.02));
      ctx.lineTo(W * (0.38 + near * 0.08), horizon * 0.55);
      ctx.lineTo(W * (0.42 + near * 0.06), horizon + 10);
      ctx.fill();
      ctx.fillStyle = 'rgba(245,248,250,0.9)';
      ctx.beginPath();
      ctx.moveTo(W * 0.05, H * 0.05); ctx.lineTo(W * (0.18 + near * 0.12), H * 0.02); ctx.lineTo(W * 0.28, H * 0.08); ctx.fill();
    }

    // Strasse von hinten nach vorne
    const camX = 0;
    const camY = alt0 * EXAG + CAM_H;
    const focal = W * 0.9;
    const segs = [];
    let x = 0;
    let dx = 0;
    const startSeg = Math.floor(d0 / SEG);
    const frac = (d0 - startSeg * SEG) / SEG;
    for (let i = 0; i <= VIEW; i++) {
      const wd = (startSeg + i) * SEG;
      const z = (i - frac) * SEG + 0.8;
      dx += curveAt(wd) * SEG;
      x += dx * SEG * 0.5;
      const y = altAt(prof, Math.min(total + 400, wd)) * EXAG;
      const s = focal / Math.max(0.5, z);
      segs.push({ wd, z, sx: W / 2 + (x - camX) * s, sy: horizon - (y - camY) * s * 0.5 - (wd > total ? (wd - total) * 0.05 * s : 0), s, alt: y / EXAG, i: startSeg + i });
    }
    // Sprites den Segmenten zuordnen
    let spi = 0;
    while (spi < sprites.length && sprites[spi].d < d0) spi++;
    const segSprites = new Map();
    for (let k = spi; k < sprites.length && sprites[k].d < d0 + VIEW * SEG; k++) {
      const idx = Math.floor((sprites[k].d - startSeg * SEG) / SEG);
      if (!segSprites.has(idx)) segSprites.set(idx, []);
      segSprites.get(idx).push(sprites[k]);
    }
    for (let i = VIEW - 1; i >= 0; i--) {
      const a = segs[i];
      const b = segs[i + 1];
      if (b.sy >= H + 50 && a.sy >= H + 50) continue;
      const after = a.wd > total;
      // Gras / Fels
      ctx.fillStyle = groundColors(a.alt, Math.floor(a.i / 4));
      ctx.fillRect(0, Math.min(a.sy, b.sy), W, Math.abs(a.sy - b.sy) + 1.5);
      quad(a.sx, a.sy, a.s * ROAD_W * 1.18, b.sx, b.sy, b.s * ROAD_W * 1.18, '#8f8a7c');
      quad(a.sx, a.sy, a.s * ROAD_W * 1.06, b.sx, b.sy, b.s * ROAD_W * 1.06, '#e9edf0');
      const cob = isCobbled(climb, a.wd);
      quad(a.sx, a.sy, a.s * ROAD_W, b.sx, b.sy, b.s * ROAD_W, after ? '#5b6670' : cob ? ((a.i % 2) ? '#77706a' : '#6b645e') : ((Math.floor(a.i / 3) % 2) ? '#4a535b' : '#4f5860'));
      if (!cob && Math.floor(a.i / 3) % 2 === 0) quad(a.sx, a.sy, a.s * 0.12, b.sx, b.sy, b.s * 0.12, '#e9edf0');
      const list = segSprites.get(i);
      if (list) for (const sp of list) drawSprite(sp, a);
    }

    // Fahrer (von hinten)
    drawRider(W / 2, H - 4, H * 0.00072);
  }

  function quad(x1, y1, w1, x2, y2, w2, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1 - w1, y1);
    ctx.lineTo(x2 - w2, y2);
    ctx.lineTo(x2 + w2, y2);
    ctx.lineTo(x1 + w1, y1);
    ctx.closePath();
    ctx.fill();
  }

  function drawSprite(sp, seg) {
    const s = seg.s;
    const x = seg.sx + sp.x * s;
    const y = seg.sy;
    if (s < 0.6) return; // zu weit weg
    const u = s * 0.5;   // Meter → Pixel
    switch (sp.kind) {
      case 'tree': {
        const h = 9 * u * sp.s;
        ctx.fillStyle = '#5b4632'; ctx.fillRect(x - u * 0.3, y - h * 0.25, u * 0.6, h * 0.25);
        ctx.fillStyle = '#24502f';
        ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x - h * 0.28, y - h * 0.2); ctx.lineTo(x + h * 0.28, y - h * 0.2); ctx.fill();
        break;
      }
      case 'rock': {
        const r = 2.2 * u * sp.s;
        ctx.fillStyle = '#8b8e88';
        ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x - r * 0.6, y - r * 0.9); ctx.lineTo(x + r * 0.3, y - r * 1.1); ctx.lineTo(x + r, y); ctx.fill();
        break;
      }
      case 'cow': {
        const w = 2.2 * u;
        ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x - w / 2, y - w * 0.75, w, w * 0.45);
        ctx.fillStyle = '#f4efe6'; ctx.fillRect(x - w * 0.1, y - w * 0.72, w * 0.3, w * 0.2);
        ctx.fillStyle = '#3b2a1c'; ctx.fillRect(x - w / 2, y - w * 0.3, w * 0.12, w * 0.3); ctx.fillRect(x + w * 0.38, y - w * 0.3, w * 0.12, w * 0.3);
        ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x + w * 0.45, y - w * 0.85, w * 0.28, w * 0.25);
        break;
      }
      case 'hut':
      case 'chalet': {
        const w = (sp.kind === 'chalet' ? 7 : 5) * u;
        ctx.fillStyle = '#8a5a34'; ctx.fillRect(x - w / 2, y - w * 0.7, w, w * 0.7);
        ctx.fillStyle = '#efe7da'; ctx.fillRect(x - w / 2, y - w * 0.25, w, w * 0.25);
        ctx.fillStyle = '#5a5f63';
        ctx.beginPath(); ctx.moveTo(x - w * 0.65, y - w * 0.68); ctx.lineTo(x, y - w * 1.05); ctx.lineTo(x + w * 0.65, y - w * 0.68); ctx.fill();
        ctx.fillStyle = '#2b2f33'; ctx.fillRect(x - w * 0.2, y - w * 0.55, w * 0.15, w * 0.15); ctx.fillRect(x + w * 0.08, y - w * 0.55, w * 0.15, w * 0.15);
        break;
      }
      case 'wall': {
        const h = 22 * u;
        const w = 14 * u;
        const x0 = sp.x < 0 ? x - w : x;
        ctx.fillStyle = sp.x < 0 ? '#6f7a80' : '#7c878d';
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x0 + w * 0.1, y - h * 0.8); ctx.lineTo(x0 + w * 0.35, y - h); ctx.lineTo(x0 + w * 0.6, y - h * 0.85);
        ctx.lineTo(x0 + w * 0.85, y - h * 1.05); ctx.lineTo(x0 + w, y - h * 0.7); ctx.lineTo(x0 + w, y);
        ctx.fill();
        break;
      }
      case 'lake': {
        ctx.fillStyle = '#3d7fa6';
        ctx.beginPath(); ctx.ellipse(x - 10 * u, y - u, 16 * u, 3 * u, 0, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'kmpost':
        signPost(x, y, u, 1.6, 1.0, '#ffffff', '#1b1f22', `km ${sp.label}`);
        break;
      case 'townsign':
        signPost(x, y, u, 2.2, 5.5, '#1f5fae', '#ffffff', sp.label);
        break;
      case 'infosign':
        signPost(x, y, u, 2.2, 6.5, '#6b4a2f', '#ffffff', sp.label);
        break;
      case 'passsign':
        signPost(x, y, u, 3.2, 8, '#f2c200', '#1d1700', sp.label);
        break;
      case 'finish': {
        const w = ROAD_W * 2.6 * u * 2;
        ctx.fillStyle = '#e5484d'; ctx.fillRect(x - w / 2, y - 8 * u, u * 0.5, 8 * u); ctx.fillRect(x + w / 2 - u * 0.5, y - 8 * u, u * 0.5, 8 * u);
        for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#1b1f22'; ctx.fillRect(x - w / 2 + (i * w) / 12, y - 8 * u, w / 12, 1.4 * u); }
        break;
      }
      default:
        break;
    }
  }

  function signPost(x, y, u, h, w, bg, fg, text) {
    const top = y - (h + 2.2) * u;
    ctx.fillStyle = '#9aa3a8'; ctx.fillRect(x - u * 0.12, top, u * 0.24, (h + 2.2) * u);
    const fontPx = Math.max(6, h * u * 0.55);
    ctx.font = `700 ${fontPx}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    const tw = Math.max(w * u, ctx.measureText(text).width + u * 1.2);
    ctx.fillStyle = bg; ctx.fillRect(x - tw / 2, top, tw, h * u);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(1, u * 0.1); ctx.strokeRect(x - tw / 2, top, tw, h * u);
    if (fontPx >= 7) {
      ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x, top + h * u / 2);
    }
  }

  function drawRider(cx, by, k) {
    const crank = pedal;
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(k * 10, k * 10);
    // Hinterrad
    ctx.fillStyle = '#15191c'; ctx.fillRect(-1.1, -9, 2.2, 9);
    // Beine
    const l = Math.sin(crank) * 2.2;
    ctx.fillStyle = '#1b2a36';
    ctx.fillRect(-3.4, -17 + l, 2.2, 8 - l); ctx.fillRect(1.2, -17 - l, 2.2, 8 + l);
    // Trikot
    ctx.fillStyle = '#f2c200';
    ctx.beginPath(); ctx.moveTo(-5.5, -17); ctx.lineTo(5.5, -17); ctx.lineTo(4.5, -27); ctx.lineTo(-4.5, -27); ctx.fill();
    ctx.fillStyle = '#e5484d'; ctx.fillRect(-1, -25, 2, 6); ctx.fillRect(-3, -23, 6, 2);
    // Kopf mit Helm
    ctx.fillStyle = '#eef3f5'; ctx.beginPath(); ctx.ellipse(0, -30, 3.2, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  return { render, resize, total };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { createRideView };
