// SR CNC EXPERT — Phase 1 service worker.
// App shell + static previews are cached for offline viewing (view-only).
// API responses are network-first and never cached (designs come from D1).
// Offline: NO download, NO upload, NO sharing — view only (owner rule).
const CACHE = 'sr-cnc-expert-v1';
const SHELL = [
  '/',
  '/index.html',
  '/design.html',
  '/css/app.css',
  '/js/i18n.js',
  '/js/app.js',
  '/js/design.js',
  '/manifest.webmanifest',
  '/assets/brand/logo-gold-on-navy.svg',
  '/assets/brand/banner-approved.webp',
  '/assets/brand/banner-mobile.jpg',
  '/assets/brand/favicon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  // API: network first, no cache. Exports must never be served stale.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(event.request));
    return;
  }
  // Static + previews: cache first, then network (and store a copy).
  event.respondWith(
    caches.match(event.request).then((hit) => {
      if (hit) return hit;
      return fetch(event.request).then((res) => {
        if (res && res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy)).catch(() => {});
        }
        return res;
      });
    }),
  );
});
