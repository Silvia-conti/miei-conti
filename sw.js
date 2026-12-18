// Tiene l'app disponibile anche senza linea. I dati non passano di qui: stanno nel browser e su Drive.
const CACHE = 'miei-conti-v1.5.1';
const FILES = ['./', './index.html', './app.css', './app.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
const LAZY = ['./vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs'];
// cache: 'reload' = scarica sempre la versione nuova da GitHub, senza usare copie vecchie del browser
const fresh = (u) => new Request(u, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map(fresh)).then(() => c.addAll(LAZY.map(fresh)).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Google, Drive e cambi: sempre dalla rete
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(new Request(e.request, { cache: 'no-cache' })).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    })
  );
});
