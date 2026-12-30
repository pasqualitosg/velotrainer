'use strict';
// Service Worker: App läuft auch ohne Internet und lässt sich installieren.
// Immer zuerst das Netz fragen (damit Updates sofort ankommen), nur offline aus dem Speicher.
// Fremde Adressen (Google Street View, Karten- und Höhendienste) werden NIE gespeichert.
// Hauptversion und Beta liegen auf derselben Adresse: jede räumt nur ihren eigenen Speicher auf.
const PREFIX = 'velotrainer-beta-';
const CACHE = PREFIX + 'v21';
// Unterordner mit eigener App (Beta, alte Version 6) nicht anfassen
const BASE = new URL('./', self.location.href).pathname;
const OTHER_APPS = /^(beta|v6)(\/|$)/;
const FILES = ['./', './index.html', './style.css?v=21', './ftms.js?v=21', './workouts.js?v=21', './game.js?v=21',
  './climbs.js?v=21', './landscape.js?v=21', './streetview.js?v=21', './rides.js?v=21', './worldroutes.js?v=21', './worlds.js?v=21', './worldscenes.js?v=21', './worldkit.js?v=21', './worldview.js?v=21', './geolight.js?v=21', './georider.js?v=21', './geoplants.js?v=21', './geotown.js?v=21', './geofacade.js?v=21', './geohouse.js?v=21', './geomarks.js?v=21', './geoview.js?v=21', './worldsound.js?v=21',
  './vendor/three.min.js?r=188b', './app.js?v=21', './manifest.webmanifest', './icons/icon-192.png'];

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
