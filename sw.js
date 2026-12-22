const CACHE_NAME = 'wavecraft-shell-v2';
const LOCAL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './src/math.js',
  './src/audio.js',
  './src/app.js',
  './.nojekyll'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(LOCAL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const key = new URL(request.url);
    key.search = '';
    key.hash = '';
    const cached = await cache.match(key.toString());
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(key.toString(), response.clone());
      return response;
    } catch {
      if (request.mode === 'navigate') {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      return new Response('This WaveCraft resource is not available offline.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }
      });
    }
  })());
});
