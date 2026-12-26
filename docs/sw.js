/* CleanScan v0.4.0 — Cache-First Offline PWA Service Worker */
const CACHE_PREFIX = 'cleanscan-pwa-';
const CACHE_NAME = 'cleanscan-pwa-v0.4.0-cfde4efc';
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./studio-assets/index-CjNsKgmW.css",
  "./studio-assets/index-CVgBb0vB.js",
  "./studio-assets/libheif-bundle-B5QM4BzR.js",
  "./studio-assets/pdf-CcZYcL52.js",
  "./studio-assets/pdf.worker.min.mjs"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: cache-first with clean index.html fallback for offline launch
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then(
        (cached) =>
          cached ||
          fetch(request)
            .then((response) => {
              if (response.ok) {
                const clone = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
              }
              return response;
            })
            .catch(() => caches.match('./'))
      )
    );
    return;
  }

  // Static app shell & assets: cache-first, populate cache on miss
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    })
  );
});
