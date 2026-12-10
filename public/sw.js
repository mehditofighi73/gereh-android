const CACHE = 'gereh-shell-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './assets/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cached = await caches.match(event.request);
    if (cached) return cached;

    const response = await fetch(event.request);
    if (response.ok) {
      // Runtime caching is best-effort. A clone/cache failure must never
      // reject the original request or leave an unhandled promise in WebView.
      try {
        const cacheCopy = response.clone();
        caches.open(CACHE)
          .then((cache) => cache.put(event.request, cacheCopy))
          .catch(() => {});
      } catch {
        // The response body may already be locked/consumed in some WebViews.
        // Return the network response normally and skip this cache entry.
      }
    }
    return response;
  })());
});
