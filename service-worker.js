'use strict';

// Keep this version synchronized with the app release. A failed install removes
// only the candidate cache and never activates a partial offline copy.
const CACHE_PREFIX = 'chuyen-anh-offline-';
const CACHE_NAME = `${CACHE_PREFIX}v1.1.0-dev1`;
const scopeUrl = new URL(self.registration.scope);
const appUrl = new URL('index.html', scopeUrl).href;
const manifestUrl = new URL('manifest.webmanifest', scopeUrl).href;
const iconUrl = new URL('assets/pwa-icon.svg', scopeUrl).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    let cacheAlreadyActive = false;
    let cacheStateKnown = false;
    try {
      cacheAlreadyActive = await caches.has(CACHE_NAME);
      cacheStateKnown = true;
      const cache = await caches.open(CACHE_NAME);
      const required = [appUrl, manifestUrl, iconUrl];
      // Reuse verified entries and repair any partial cache left by an
      // interrupted installation. Filling missing keys cannot invalidate the
      // active worker's entries; failed retries leave them intact for next time.
      for (const url of required) {
        if (await cache.match(url)) continue;
        const response = await fetch(new Request(url, { cache: 'reload' }));
        if (!response.ok || response.type === 'opaque') {
          throw new Error(`Offline preload failed for ${url}: HTTP ${response.status}`);
        }
        await cache.put(url, response);
      }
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
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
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
        // the learner offline refresh could not be saved.
        try {
          const client = await self.clients.get(event.clientId);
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
