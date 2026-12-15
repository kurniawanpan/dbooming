// Network-first service worker: always try the live site first so installed copies
// get every new deploy; fall back to the last cached copy only when offline.
const CACHE = 'cr-runtime-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                 // Firebase, fonts, CDNs: untouched
  if (url.pathname.startsWith('/__/') || url.pathname.startsWith('/api/')) return;   // auth + version check
  if (req.headers.has('range')) return;                              // audio streaming
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const hit = await caches.match(req);
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const page = await caches.match('/', { ignoreSearch: true });
        if (page) return page;
      }
      throw err;
    }
  })());
});
