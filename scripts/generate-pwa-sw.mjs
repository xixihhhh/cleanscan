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
  .update(fs.readFileSync(path.join(DOCS_DIR, 'index.html')))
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
      .then((cache) => cache.addAll(
        PRECACHE_URLS.map((path) => new Request(new URL(path, self.registration.scope), { cache: 'reload' }))
      ))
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
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  // Never store a deep link, error page or query result over the installed shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'reload' })).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match('./index.html')) || offline();
      })
    );
    return;
  }

  // Match this app's cache only. A missing asset must never receive HTML.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(request);
    if (hit) return hit;
    try {
      const response = await fetch(request);
      if (response.status === 200 && response.type === 'basic' && !response.redirected && !url.search) {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch {
      return offline();
    }
  })());
});

function offline() {
  return new Response('Unavailable offline', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
`;

fs.writeFileSync(path.join(DOCS_DIR, 'sw.js'), swSource, 'utf8');
console.log(
  `Generated docs/sw.js (v${VERSION}, ${precacheUrls.length} precached URLs)`
);
