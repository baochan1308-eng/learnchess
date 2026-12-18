// Lightweight PWA Service Worker (enables "Install App" / Add to Home Screen cleanly without breaking WASM/API streams)
const CACHE_NAME = 'learnchezz-v10';
const STATIC_ASSETS = ['/', '/app/styles.css', '/icon.svg', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(STATIC_ASSETS)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // Never intercept API calls, POST requests, or large WASM engine chunks
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.endsWith('.wasm')) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
