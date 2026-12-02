// SR CNC EXPERT — Phase 5 service worker.
// App shell + static previews are cached for offline viewing (view-only).
// API responses are network-first and never cached (designs come from D1).
// Offline: NO download, NO upload, NO sharing — view only (owner rule).
// Cache version bumped to v9 (2026-12-03): the final-polish pass changes
// the app shell — app.css (tap targets, headings, hash-wrap), index.html
// (categories anchor, About buttons), login.html (back-link text),
// library.html (chips id), i18n.js (dynamic <title>, new keys), auth.js
// (Teach entrance), new-design.js (result links) and teach.html — so the
// old shell must not be served from cache. v8 was the landing redesign.
const CACHE = 'sr-cnc-expert-v9';
const SHELL = [
  '/',
  '/index.html',
  '/library.html',
  '/design.html',
  '/login.html',
  '/admin.html',
  '/teach.html',
  '/upload.html',
  '/projects.html',
  '/new-design.html',
  '/css/app.css',
  '/js/i18n.js',
  '/js/auth.js',
  '/js/home.js',
  '/js/library.js',
  '/js/design.js',
  '/js/admin.js',
  '/js/teach.js',
  '/js/upload.js',
  '/js/projects.js',
  '/js/new-design.js',
  '/js/learn.js',
  '/manifest.webmanifest',
  '/assets/brand/logo-final.webp',
  '/assets/brand/banner-final.webp',
  '/assets/brand/founder-portrait.webp',
  '/assets/brand/favicon.png',
  '/assets/brand/icon-192.png',
  '/assets/brand/icon-512.png',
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
