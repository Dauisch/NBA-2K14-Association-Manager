// Offline-Unterstützung (iPad als App): Netzwerk zuerst, sonst Cache.
const CACHE = 'bbm-v2';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Seiten immer frisch vom Server holen (kein HTTP-Cache), damit neue Versionen sofort ankommen
  e.respondWith(fetch(req, req.mode === 'navigate' ? { cache: 'no-store' } : undefined).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
});
