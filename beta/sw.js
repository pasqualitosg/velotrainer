'use strict';
// Service Worker: App läuft auch ohne Internet und lässt sich installieren.
// Immer zuerst das Netz fragen (damit Updates sofort ankommen), nur offline aus dem Speicher.
// Fremde Adressen (Google Street View, Karten- und Höhendienste) werden NIE gespeichert.
// Hauptversion und Beta liegen auf derselben Adresse: jede räumt nur ihren eigenen Speicher auf.
const PREFIX = 'velotrainer-beta-';
const CACHE = PREFIX + 'v20';
// Unterordner mit eigener App (Beta, alte Version 6) nicht anfassen
const BASE = new URL('./', self.location.href).pathname;
const OTHER_APPS = /^(beta|v6)(\/|$)/;
const FILES = ['./', './index.html', './style.css?v=20', './ftms.js?v=20', './workouts.js?v=20', './game.js?v=20',
  './climbs.js?v=20', './landscape.js?v=20', './streetview.js?v=20', './rides.js?v=20', './worldroutes.js?v=20', './worlds.js?v=20', './worldscenes.js?v=20', './worldkit.js?v=20', './worldview.js?v=20', './geolight.js?v=20', './georider.js?v=20', './geoplants.js?v=20', './geohouse.js?v=20', './geoview.js?v=20', './worldsound.js?v=20',
  './vendor/three.min.js?r=188b', './app.js?v=20', './manifest.webmanifest', './icons/icon-192.png'];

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
