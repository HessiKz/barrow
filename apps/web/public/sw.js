const CACHE = 'barrow-assets-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
    ).then(() => self.clients.claim()),
  );
});

function isAsset(url) {
  if (url.origin !== self.location.origin) return false;
  const path = url.pathname;
  if (path.startsWith('/_next/static/') || path.startsWith('/icons/')) return true;
  return /\.(?:webp|png|jpe?g|gif|svg|ico|woff2?|ttf|css)$/i.test(path);
}

function isImmutable(url) {
  return url.pathname.startsWith('/_next/static/');
}

async function fromNetwork(cache, request) {
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!isAsset(url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (isImmutable(url)) {
      if (hit) return hit;
      return fromNetwork(cache, request);
    }
    const update = fromNetwork(cache, request).catch(() => null);
    if (hit) {
      event.waitUntil(update);
      return hit;
    }
    const fresh = await update;
    return fresh || new Response('', { status: 504 });
  })());
});
