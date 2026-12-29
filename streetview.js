'use strict';
// ---------------------------------------------------------------------------
// streetview.js – «Film» aus Google-Street-View-Bildern entlang der Strecke.
//
// Läuft nur mit einem eigenen Google-API-Schlüssel (Street View Static API).
// Regeln von Google: Bilder nur während der Fahrt laden und anzeigen, nicht
// vorab herunterladen, nicht speichern. Darum wird immer nur das Bild für die
// nächste Position angefordert, sobald man in seine Nähe kommt. Nichts landet
// im Speicher des Handys.
// ---------------------------------------------------------------------------

const SV_URL = 'https://maps.googleapis.com/maps/api/streetview';

function svBearing(lat1, lon1, lat2, lon2) {
  const toRad = (x) => (x * Math.PI) / 180;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Strecke mit aufsummierten Distanzen, skaliert auf die Profillänge
function svPrepareRoute(route, profileLength) {
  const pts = [{ lat: route[0][0], lon: route[0][1], d: 0 }];
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    total += haversine(route[i - 1][0], route[i - 1][1], route[i][0], route[i][1]);
    pts.push({ lat: route[i][0], lon: route[i][1], d: total });
  }
  const k = total > 0 ? profileLength / total : 1;
  pts.forEach((p) => { p.d *= k; });
  return pts;
}

function svPositionAt(pts, d) {
  if (d <= 0) return { lat: pts[0].lat, lon: pts[0].lon };
  let lo = 0;
  let hi = pts.length - 1;
  if (d >= pts[hi].d) return { lat: pts[hi].lat, lon: pts[hi].lon };
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
  const a = pts[lo];
  const b = pts[hi];
  const f = (d - a.d) / Math.max(1e-6, b.d - a.d);
  return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}

// Bild-URL für Position d: Blickrichtung entlang der Strasse, leicht nach oben bei Steigung
function svFrameUrl(pts, d, key, opts = {}) {
  const p = svPositionAt(pts, d);
  const ahead = svPositionAt(pts, d + (opts.lookAhead || 35));
  const heading = svBearing(p.lat, p.lon, ahead.lat, ahead.lon);
  const pitch = Math.max(-10, Math.min(15, (opts.grade || 0) * 0.6));
  const w = opts.width || 640;
  const h = opts.height || 400;
  const q = new URLSearchParams({
    size: `${w}x${h}`, location: `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`, heading: heading.toFixed(0),
    pitch: pitch.toFixed(0), fov: String(opts.fov || 85), radius: '40', source: 'outdoor', return_error_code: 'true', key,
  });
  return { url: `${SV_URL}?${q.toString()}`, heading, lat: p.lat, lon: p.lon };
}

// Steuert die Bildfolge: lädt ein Bild, sobald man es fast erreicht hat, und blendet über.
function createStreetViewPlayer(container, climb, key, opts = {}) {
  const spacing = opts.spacing || 25;
  const maxFrames = opts.maxFrames || 1200;
  const onCount = opts.onCount || (() => {});
  const pts = svPrepareRoute(climb.route, climb.profile.length);
  const imgs = [document.createElement('img'), document.createElement('img')];
  imgs.forEach((im) => { im.className = 'sv-img'; im.alt = ''; im.decoding = 'async'; container.appendChild(im); });
  let front = 0;
  let shownD = -1;        // Distanz des sichtbaren Bilds
  let loadingD = -1;
  let requested = 0;
  let failedInRow = 0;
  let stopped = false;

  function request(d, grade) {
    if (stopped || requested >= maxFrames) return;
    loadingD = d;
    requested++;
    onCount(requested);
    const { url } = svFrameUrl(pts, d, key, { grade });
    const back = imgs[1 - front];
    back.onload = () => {
      if (stopped) return;
      failedInRow = 0;
      back.classList.add('is-front');
      imgs[front].classList.remove('is-front');
      front = 1 - front;
      shownD = d;
      loadingD = -1;
    };
    back.onerror = () => {
      // Keine Aufnahme an dieser Stelle (404) oder Schlüssel ungültig
      failedInRow++;
      loadingD = -1;
      shownD = d; // weiterfahren, nächstes Bild versuchen
      if (failedInRow >= 6 && opts.onFail) opts.onFail();
    };
    back.src = url;
  }

  // Bei jedem Bildaufbau: neues Bild anfordern, wenn man nah genug ist; sanfter Zoom = Fahrgefühl
  function update(d, grade) {
    if (stopped) return;
    const next = Math.floor(d / spacing) * spacing + spacing;
    if (shownD < 0 && loadingD < 0) request(Math.floor(d / spacing) * spacing, grade);
    else if (loadingD < 0 && d >= next - spacing * 0.35 && next > shownD && next <= climb.profile.length) request(next, grade);
    const prog = shownD >= 0 ? Math.max(0, Math.min(1.4, (d - shownD) / spacing)) : 0;
    imgs[front].style.transform = `scale(${(1 + prog * 0.16).toFixed(3)})`;
  }

  function stop() {
    stopped = true;
    imgs.forEach((im) => { im.onload = null; im.onerror = null; im.removeAttribute('src'); im.remove(); });
  }

  return { update, stop, get requested() { return requested; }, spacing, estimate: Math.ceil(climb.profile.length / spacing) };
}

// Kosten grob: ab dem 10 001. Bild im Monat ca. 7 USD pro 1000 Bilder
function svCostNote(frames) {
  return `${frames} Bilder. Google: 10 000 Bilder pro Monat gratis, danach rund 7 Dollar pro 1000.`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { svBearing, svPrepareRoute, svPositionAt, svFrameUrl, svCostNote };
}
