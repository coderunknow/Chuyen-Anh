'use strict';

// The offline cache name IS the invalidation key: an installed learner only drops
// a cached copy of the page when a worker with a different name takes over. It is
// therefore derived from the app version rather than typed by hand — the same string
// `index.html` reports as APP_VERSION (src/app/core/constants.js). Bumping the release
// without a matching cache name would keep serving the previous release offline.
// `tests/service-worker.test.cjs` pins the coupling and fails when the two diverge;
// `tests/browser-pwa.cjs` derives both names from this file instead of hardcoding them.
const APP_VERSION = 'v1.1.0-beta1';
const CACHE_PREFIX = 'chuyen-anh-offline-';
// A Pages site can host two builds at once (owner decision DP-36): the published stable at the
// root and an unpublished preview under /preview/. CacheStorage is keyed by ORIGIN, not by
// directory, and the activate sweep below deletes every cache this worker considers stale — so a
// single shared prefix meant installing the preview wiped the stable offline cache, and the next
// stable deploy wiped the preview's. Each channel therefore owns a disjoint prefix of its own.
const CHANNELS = { root: 'root-', preview: 'preview-' };
// Names written before DP-36 (`chuyen-anh-offline-v1.0.0`) belong to the root channel: it is the
// only worker allowed to delete them, and it must, or they are orphaned forever.
const LEGACY_ROOT_CACHE = /^chuyen-anh-offline-v\d/;
const scopeUrl = new URL(self.registration.scope);
const scopePath = scopeUrl.pathname.replace(/\/+$/, '');
const channelToken = scopePath === '/' || !scopePath.endsWith('/preview')
  ? CHANNELS.root
  : CHANNELS.preview;
const CACHE_NAME = `${CACHE_PREFIX}${channelToken}${APP_VERSION}`;
function ownedByThisChannel(name) {
  if (!name.startsWith(CACHE_PREFIX)) return false;
  if (name.startsWith(CACHE_PREFIX + channelToken)) return true;
  return channelToken === CHANNELS.root && LEGACY_ROOT_CACHE.test(name);
}
const appUrl = new URL('index.html', scopeUrl).href;
const manifestUrl = new URL('manifest.webmanifest', scopeUrl).href;
const iconUrl = new URL('assets/pwa-icon.svg', scopeUrl).href;

// The three URLs an offline launch needs. Shared by install and the activate
// repair path below.
function requiredOfflineUrls() {
  return [appUrl, manifestUrl, iconUrl];
}

async function fillInto(cache) {
  // Reuse verified entries and repair any partial cache left by an
  // interrupted installation. Filling missing keys cannot invalidate the
  // active worker's entries; failed retries leave them intact for next time.
  for (const url of requiredOfflineUrls()) {
    if (await cache.match(url)) continue;
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (!response.ok || response.type === 'opaque') {
      throw new Error(`Offline preload failed for ${url}: HTTP ${response.status}`);
    }
    await cache.put(url, response);
  }
}

async function ensureOfflineCache() {
  let cache = await caches.open(CACHE_NAME);
  await fillInto(cache);
  // A concurrently activating older worker may have removed this cache name
  // from the origin's name-to-cache map while this install was in flight.
  // Per the spec, writes to that now-detached handle never re-enter the map,
  // so map membership — not the handle's contents — is the source of truth:
  // re-open (which recreates the name) and refill from scratch when it is gone.
  if (!(await caches.has(CACHE_NAME))) {
    cache = await caches.open(CACHE_NAME);
    await fillInto(cache);
    if (!(await caches.has(CACHE_NAME))) {
      throw new Error(`offline cache ${CACHE_NAME} disappeared while installing`);
    }
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    let cacheAlreadyActive = false;
    let cacheStateKnown = false;
    try {
      cacheAlreadyActive = await caches.has(CACHE_NAME);
      cacheStateKnown = true;
      await ensureOfflineCache();
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) client.postMessage({ type: 'OFFLINE_UPDATE_READY' });
    } catch (error) {
      // Never delete a cache the current active worker may still be serving.
      if (cacheStateKnown && !cacheAlreadyActive) await caches.delete(CACHE_NAME).catch(() => {});
      try {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) client.postMessage({ type: 'OFFLINE_SETUP_FAILED' });
      } catch {}
      throw error;
    }
    // Do not skipWaiting: an update waits until the current version's tabs close
    // unless the user explicitly accepts the in-page update prompt.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => ownedByThisChannel(name) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    // An older worker's activate (above) can delete this version's cache while
    // this worker sat waiting. Serving an empty or missing cache would turn the
    // next offline navigation into the 503 fallback, so the repair path re-opens
    // (recreating the name) and refills before any client is claimed.
    if (!(await caches.has(CACHE_NAME))) await ensureOfflineCache();
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'ACCEPT_OFFLINE_UPDATE') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scopeUrl.origin || !url.href.startsWith(scopeUrl.href)) return;

  // Network-first navigation ensures users see fresh code online. The cache is
  // the offline fallback; only successful same-origin responses replace it.
  if (request.mode === 'navigate') {
    if (url.href !== scopeUrl.href && url.href !== appUrl) return;
    const networkResponse = Promise.resolve().then(() => fetch(request));
    // Register the lifetime extension synchronously, before the fetch event
    // listener returns. Cache persistence remains independent of respondWith,
    // so a slow Cache.put cannot delay the page's network response.
    event.waitUntil(networkResponse.then(async response => {
      if (!response.ok || response.type === 'opaque') return;
      try {
        const cacheCopy = response.clone();
        const cache = await caches.open(CACHE_NAME);
        await cache.put(appUrl, cacheCopy);
      } catch {
        // A full cache must not make the online page fail or fall back to a
        // stale version. Keep serving the network response; let the page tell
        // the learner offline refresh could not be saved. Prefer the DESTINATION
        // document: a bookmark navigation has an empty clientId (the initiating
        // client is the browser itself), so only resultingClientId reaches the
        // page that just loaded.
        try {
          const client = await self.clients.get(event.resultingClientId || event.clientId);
          client?.postMessage({ type: 'OFFLINE_SETUP_FAILED' });
        } catch {}
      }
    }, () => {}));
    event.respondWith((async () => {
      try {
        return await networkResponse;
      } catch {
        const cached = await caches.match(appUrl);
        if (cached) return cached;
        return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Chưa có bản offline</title><main><h1>Chưa thể mở ứng dụng offline</h1><p>Cần kết nối Internet để tải lại ứng dụng hoặc hoàn tất lần lưu offline đầu tiên.</p><p><a href="./">Thử tải lại</a></p></main></html>', {
          status: 503,
          headers: { 'Content-Type': 'text/html; charset=utf-8' }
        });
      }
    })());
    return;
  }

  if ([manifestUrl, iconUrl].includes(url.href)) {
    event.respondWith((async () => {
      const cached = await caches.match(url.href);
      if (cached) return cached;
      return fetch(request);
    })());
  }
});
