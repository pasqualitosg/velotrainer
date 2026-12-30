'use strict';
// Service Worker: App läuft auch ohne Internet und lässt sich installieren.
// Immer zuerst das Netz fragen (damit Updates sofort ankommen), nur offline aus dem Speicher.
// Fremde Adressen (Google Street View, Karten- und Höhendienste) werden NIE gespeichert.
// Hauptversion und Beta liegen auf derselben Adresse: jede räumt nur ihren eigenen Speicher auf.
const PREFIX = 'velotrainer-beta-';
const CACHE = PREFIX + 'v19';
// Unterordner mit eigener App (Beta, alte Version 6) nicht anfassen
const BASE = new URL('./', self.location.href).pathname;
const OTHER_APPS = /^(beta|v6)(\/|$)/;
const FILES = ['./', './index.html', './style.css?v=19', './ftms.js?v=19', './workouts.js?v=19', './game.js?v=19',
  './climbs.js?v=19', './landscape.js?v=19', './streetview.js?v=19', './rides.js?v=19', './worldroutes.js?v=19', './worlds.js?v=19', './worldscenes.js?v=19', './worldkit.js?v=19', './worldview.js?v=19', './geolight.js?v=19', './georider.js?v=19', './geoplants.js?v=19', './geohouse.js?v=19', './geoview.js?v=19', './worldsound.js?v=19',
  './vendor/three.min.js?r=188b', './app.js?v=19', './manifest.webmanifest', './icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // fremde Dienste: direkt, ohne Speicher
  if (url.pathname.startsWith(BASE) && OTHER_APPS.test(url.pathname.slice(BASE.length))) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('./index.html')))
  );
});
