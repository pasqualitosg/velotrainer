'use strict';
// Service Worker: App läuft auch ohne Internet und lässt sich installieren.
// Immer zuerst das Netz fragen (damit Updates sofort ankommen), nur offline aus dem Speicher.
// Fremde Adressen (Google Street View, Karten- und Höhendienste) werden NIE gespeichert.
// Hauptversion und Beta liegen auf derselben Adresse: jede räumt nur ihren eigenen Speicher auf.
const PREFIX = 'velotrainer-beta-';
const CACHE = PREFIX + 'v22';
// Unterordner mit eigener App (Beta, alte Version 6) nicht anfassen
const BASE = new URL('./', self.location.href).pathname;
const OTHER_APPS = /^(beta|v6)(\/|$)/;
const FILES = ['./', './index.html', './style.css?v=22', './ftms.js?v=22', './workouts.js?v=22', './game.js?v=22',
  './climbs.js?v=22', './landscape.js?v=22', './streetview.js?v=22', './rides.js?v=22', './worldroutes.js?v=22', './worlds.js?v=22', './worldscenes.js?v=22', './worldkit.js?v=22', './worldview.js?v=22', './geolight.js?v=22', './georider.js?v=22', './geoplants.js?v=22', './geotown.js?v=22', './geofacade.js?v=22', './geohouse.js?v=22', './geomarks.js?v=22', './geopeople.js?v=22', './geoview.js?v=22', './worldsound.js?v=22',
  './vendor/three.min.js?r=188b', './app.js?v=22', './manifest.webmanifest', './icons/icon-192.png'];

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
