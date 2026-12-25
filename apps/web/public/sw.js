/*
 * Barrow service worker.
 * Caches public static files, icons/vendor assets, and public map tiles and
 * glyphs (/api/maps/vector, /api/maps/tiles, /api/maps/glyphs). Never caches
 * pages, live map endpoints (traffic, reverse, search, direction, health), or
 * any other /api path that depends on live state or who is signed in.
 */
const VERSION = 'v2';
const MAP_VERSION = 'v1';
const STATIC = `barrow-static-${VERSION}`; // content-hashed build files and fonts
const ASSETS = `barrow-assets-${VERSION}`; // icons and other public files
const MAP_VECTOR = `barrow-map-vector-${MAP_VERSION}`;
const MAP_RASTER = `barrow-map-raster-${MAP_VERSION}`;
const MAP_GLYPHS = `barrow-map-glyphs-${MAP_VERSION}`;
const KEEP = new Set([STATIC, ASSETS, MAP_VECTOR, MAP_RASTER, MAP_GLYPHS]);
const LIMIT = { [STATIC]: 120, [ASSETS]: 40 };

const DAY_MS = 24 * 60 * 60 * 1000;
const VECTOR_PATH = /^\/api\/maps\/vector\/\d+\/\d+\/\d+$/;
const RASTER_PATH = /^\/api\/maps\/tiles\/\d+\/\d+\/\d+\.png$/;
const GLYPHS_PATH = /^\/api\/maps\/glyphs\/[^/]+\/\d+-\d+\.pbf$/;
const PROTOBUF_TYPE = /^application\/(?:x-protobuf|protobuf|vnd\.mapbox-vector-tile)\b/i;
const IMAGE_TYPE = /^image\//i;

const MAP_CACHES = {
  // Bodies are stored decoded and a central-city tile measured 282 KB: 160 keeps the worst case near 45 MB.
  [MAP_VECTOR]: { limit: 160, maxAgeMs: 7 * DAY_MS, contentType: PROTOBUF_TYPE },
  [MAP_RASTER]: { limit: 300, maxAgeMs: 7 * DAY_MS, contentType: IMAGE_TYPE },
  [MAP_GLYPHS]: { limit: 80, maxAgeMs: 30 * DAY_MS, contentType: PROTOBUF_TYPE },
};

const TRIM_DELAY_MS = 400;
const trimState = new Map();
const refreshing = new Map();

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page asks before an update takes over.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function mapCacheFor(url) {
  if (url.origin !== self.location.origin || url.search) return null;
  const path = url.pathname;
  if (VECTOR_PATH.test(path)) return MAP_VECTOR;
  if (RASTER_PATH.test(path)) return MAP_RASTER;
  if (GLYPHS_PATH.test(path)) return MAP_GLYPHS;
  return null;
}

function cacheFor(url) {
  if (url.origin !== self.location.origin) return null;
  const path = url.pathname;
  if (path.startsWith('/api/')) return null;
  if (path.startsWith('/_next/static/') || path.startsWith('/fonts/')) return STATIC;
  if (path.startsWith('/icons/') || path.startsWith('/vendor/')) return ASSETS;
  return null;
}

function isCacheableMapResponse(name, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return false;
  if (/\b(?:no-store|private)\b/i.test(response.headers.get('cache-control') || '')) return false;
  const type = response.headers.get('content-type') || '';
  return MAP_CACHES[name].contentType.test(type);
}

function isStale(name, response) {
  const dateHeader = response.headers.get('date');
  const ts = dateHeader ? Date.parse(dateHeader) : NaN;
  if (!Number.isFinite(ts)) return true;
  return Date.now() - ts > MAP_CACHES[name].maxAgeMs;
}

async function trimMapCache(name) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  const excess = keys.length - MAP_CACHES[name].limit;
  if (excess <= 0) return;
  await Promise.all(keys.slice(0, excess).map((k) => cache.delete(k)));
}

function scheduleMapTrim(name) {
  let state = trimState.get(name);
  if (!state) {
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    state = { timer: null, promise, resolve };
    trimState.set(name, state);
  }
  if (state.timer !== null) clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    trimState.delete(name);
    trimMapCache(name)
      .catch(() => {})
      .finally(() => state.resolve());
  }, TRIM_DELAY_MS);
  return state.promise;
}

async function storeMap(name, urlHref, response) {
  if (!isCacheableMapResponse(name, response)) {
    if (response && response.body) response.body.cancel().catch(() => {});
    return;
  }
  let cache;
  try {
    cache = await caches.open(name);
  } catch {
    if (response.body) response.body.cancel().catch(() => {});
    return;
  }
  const retryCopy = response.clone();
  try {
    await cache.put(urlHref, response);
    if (retryCopy.body) retryCopy.body.cancel().catch(() => {});
  } catch (err) {
    if (err && err.name === 'QuotaExceededError') {
      try {
        const keys = await cache.keys();
        const drop = Math.max(1, Math.ceil(keys.length / 4));
        await Promise.all(keys.slice(0, drop).map((k) => cache.delete(k)));
        await cache.put(urlHref, retryCopy);
      } catch {
        if (retryCopy.body) retryCopy.body.cancel().catch(() => {});
        return;
      }
    } else {
      if (retryCopy.body) retryCopy.body.cancel().catch(() => {});
      return;
    }
  }
  await scheduleMapTrim(name);
}

function refreshMap(name, urlHref) {
  const existing = refreshing.get(urlHref);
  if (existing) return existing;
  const task = (async () => {
    try {
      const response = await fetch(urlHref, { cache: 'reload', credentials: 'same-origin' });
      if (isCacheableMapResponse(name, response)) {
        await storeMap(name, urlHref, response);
      } else if (response && response.body) {
        response.body.cancel().catch(() => {});
      }
    } catch {
      /* offline or network error: keep the cached copy */
    }
  })().finally(() => {
    refreshing.delete(urlHref);
  });
  refreshing.set(urlHref, task);
  return task;
}

async function handleMapFetch(event, name, url) {
  const request = event.request;
  const bypassCache = request.cache === 'reload' || request.cache === 'no-store';

  if (!bypassCache) {
    let hit;
    try {
      const cache = await caches.open(name);
      hit = await cache.match(url.href, { ignoreVary: true });
    } catch {
      hit = undefined;
    }
    if (hit) {
      if (isStale(name, hit)) {
        event.waitUntil(refreshMap(name, url.href));
      }
      return hit;
    }
  }

  const response = await fetch(request);
  if (isCacheableMapResponse(name, response)) {
    event.waitUntil(storeMap(name, url.href, response.clone()).catch(() => {}));
  }
  return response;
}

async function store(name, request, response) {
  if (!response.ok || response.type !== 'basic') return;
  if (/no-store|private/.test(response.headers.get('cache-control') || '')) return;
  const cache = await caches.open(name);
  await cache.put(request, response);
  const keys = await cache.keys();
  // Oldest first.
  await Promise.all(keys.slice(0, Math.max(0, keys.length - LIMIT[name])).map((k) => cache.delete(k)));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);

  const mapCache = mapCacheFor(url);
  if (mapCache) {
    event.respondWith(handleMapFetch(event, mapCache, url));
    return;
  }

  const name = cacheFor(url);
  if (!name) return;

  event.respondWith(
    (async () => {
      let hit;
      try {
        hit = await (await caches.open(name)).match(request);
      } catch {
        hit = undefined;
      }
      if (hit && name === STATIC) return hit;
      const network = fetch(request).then((response) => {
        event.waitUntil(store(name, request, response.clone()).catch(() => {}));
        return response;
      });
      if (hit) {
        event.waitUntil(network.catch(() => {}));
        return hit;
      }
      return network;
    })(),
  );
});

/* ---- Web Push: payload is {title, body, url, tag?} ---- */

function sameOriginUrl(value) {
  try {
    const url = new URL(value || '/', self.location.origin);
    if (url.origin === self.location.origin) return url.href;
  } catch {
    /* fall through */
  }
  return new URL('/', self.location.origin).href;
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(String(data.title || 'بارو'), {
      body: String(data.body || ''),
      tag: data.tag ? String(data.tag) : undefined,
      renotify: Boolean(data.tag),
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-192.png',
      dir: 'rtl',
      lang: 'fa',
      data: { url: sameOriginUrl(data.url) },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = sameOriginUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const same = windows.find((client) => client.url === target);
      if (same) return same.focus();
      const any = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (any && 'navigate' in any) {
        try {
          await any.focus();
          return await any.navigate(target);
        } catch {
          /* uncontrolled window: open a new one */
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  const options = event.oldSubscription && event.oldSubscription.options;
  if (!options) return;
  event.waitUntil(
    self.registration.pushManager.subscribe(options).then((sub) => {
      const json = sub.toJSON();
      return fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth }),
      });
    }),
  );
});
