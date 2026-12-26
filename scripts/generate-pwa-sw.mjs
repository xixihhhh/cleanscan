import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DOCS_DIR = path.join(ROOT, 'docs');
const STUDIO_ASSETS_DIR = path.join(DOCS_DIR, 'studio-assets');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = PKG.version || '0.3.0';

function walkRelFiles(baseDir, currentDir = baseDir) {
  if (!fs.existsSync(currentDir)) return [];
  const results = [];
  for (const entry of fs
    .readdirSync(currentDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkRelFiles(baseDir, full));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return results;
}

const assetFiles = walkRelFiles(STUDIO_ASSETS_DIR).map(
  (rel) => `./studio-assets/${rel}`
);

const precacheUrls = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png',
  ...assetFiles
];

const buildHash = crypto
  .createHash('sha256')
  .update(`${VERSION}:${precacheUrls.join('|')}`)
  .digest('hex')
  .slice(0, 8);

const swSource = `/* CleanScan v${VERSION} — Cache-First Offline PWA Service Worker */
const CACHE_PREFIX = 'cleanscan-pwa-';
const CACHE_NAME = '${`cleanscan-pwa-v${VERSION}-${buildHash}`}';
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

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
`;

fs.writeFileSync(path.join(DOCS_DIR, 'sw.js'), swSource, 'utf8');
console.log(
  `Generated docs/sw.js (v${VERSION}, ${precacheUrls.length} precached URLs)`
);
