'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const SOURCE = fs.readFileSync(path.join(__dirname, '../service-worker.js'), 'utf8');
const SCOPE = 'https://example.test/preview/';
const APP = new URL('index.html', SCOPE).href;
const MANIFEST = new URL('manifest.webmanifest', SCOPE).href;
const ICON = new URL('assets/pwa-icon.svg', SCOPE).href;

// The fake Cache Storage below used to hardcode the versioned name. That made the suite a
// second place the literal had to be edited on every release, and it made the tests lie: a
// worker whose name drifted from the fake still "passed" the repair cases because `has()`
// answered for a cache the worker never names. The name is read from the source instead, so
// the suite follows the file it is testing.
// The worker's own cache name is DERIVED BY THE WORKER: the script is executed and the computed
// constant is read back out, instead of being reconstructed here from the literals. A hand-copied
// derivation is exactly how this suite once passed against a worker whose name had drifted.
const PROBE = '\n;globalThis.__workerInternals = { CACHE_NAME, CACHE_PREFIX, APP_VERSION, ownedByThisChannel };\n';
function internals(scope) {
  const context = { self: { registration: { scope }, addEventListener() {}, clients: {}, skipWaiting() {} },
    URL, Request, Response, console, caches: {}, fetch: async () => new Response('x') };
  vm.runInNewContext(SOURCE + PROBE, context, { filename: 'service-worker.js' });
  assert.ok(context.__workerInternals, 'service-worker.js exposes no cache identity');
  return context.__workerInternals;
}
const { prefix: CACHE_PREFIX, version: WORKER_VERSION } = (() => {
  const prefix = SOURCE.match(/const CACHE_PREFIX = '([^']+)';/)?.[1];
  const version = SOURCE.match(/const APP_VERSION = '([^']+)';/)?.[1];
  assert.ok(prefix && version, 'service-worker.js must declare CACHE_PREFIX and APP_VERSION');
  return { prefix, version };
})();
const CACHE_NAME = internals(SCOPE).CACHE_NAME;

function makeWorker({ initial = {}, fetchImpl, putImpl } = {}) {
  const entries = new Map(Object.entries(initial));
  const cache = {
    async match(key) { return entries.get(typeof key === 'string' ? key : key.url) || null; },
    async put(key, response) {
      const url = typeof key === 'string' ? key : key.url;
      if (putImpl) await putImpl(url, response);
      entries.set(url, response);
    }
  };
  let deleted = false;
  const listeners = new Map();
  const self = {
    registration: { scope: SCOPE },
    addEventListener(type, handler) { listeners.set(type, handler); },
    clients: {
      async matchAll() { return []; },
      async get() { return null; },
      async claim() {}
    },
    skipWaiting() {}
  };
  const context = {
    self,
    URL,
    Request,
    Response,
    caches: {
      async has(name) { return name === CACHE_NAME && initial.cacheExists === true; },
      async open() { return cache; },
      async match(key) { return cache.match(key); },
      async delete() { deleted = true; return true; },
      async keys() { return [CACHE_NAME].concat(initial.extraCacheNames || []); }
    },
    fetch: fetchImpl || (async url => new Response(`asset:${url}`)),
    console
  };
  vm.runInNewContext(SOURCE, context, { filename: 'service-worker.js' });
  return { listeners, entries, wasDeleted: () => deleted };
}

async function dispatchInstall(listeners) {
  let pending;
  listeners.get('install')({ waitUntil(promise) { pending = promise; } });
  await pending;
}

test('install repairs a partial same-version cache without overwriting valid entries', async () => {
  const previous = new Response('preserved cached app');
  const requested = [];
  const worker = makeWorker({
    initial: { cacheExists: true, [APP]: previous },
    fetchImpl: async request => {
      requested.push(request.url);
      return new Response(`fresh:${request.url}`);
    }
  });
  await dispatchInstall(worker.listeners);
  assert.deepEqual(requested, [MANIFEST, ICON]);
  assert.equal(await worker.entries.get(APP).text(), 'preserved cached app');
  assert.ok(worker.entries.has(MANIFEST));
  assert.ok(worker.entries.has(ICON));
  assert.equal(worker.wasDeleted(), false);
});

test('failed partial-cache repair preserves existing entries and a later install retries missing keys', async () => {
  const previous = new Response('preserved cached app');
  const worker = makeWorker({
    initial: { cacheExists: true, [APP]: previous },
    fetchImpl: async request => {
      if (request.url === ICON) throw new Error('temporary network failure');
      return new Response(`fresh:${request.url}`);
    }
  });
  await assert.rejects(dispatchInstall(worker.listeners), /temporary network failure/);
  assert.equal(worker.wasDeleted(), false, 'never delete the cache still used by an active worker');
  assert.equal(await worker.entries.get(APP).text(), 'preserved cached app');
  assert.ok(worker.entries.has(MANIFEST));
  assert.ok(!worker.entries.has(ICON));

  const retry = makeWorker({
    initial: Object.assign({ cacheExists: true }, Object.fromEntries(worker.entries)),
    fetchImpl: async request => new Response(`retry:${request.url}`)
  });
  await dispatchInstall(retry.listeners);
  assert.ok(retry.entries.has(APP));
  assert.ok(retry.entries.has(MANIFEST));
  assert.ok(retry.entries.has(ICON));
});

test('online navigation returns the network response without waiting for Cache.put', async () => {
  let releaseWrite;
  let writeStarted;
  const started = new Promise(resolve => { writeStarted = resolve; });
  const worker = makeWorker({
    putImpl: async () => {
      writeStarted();
      await new Promise(resolve => { releaseWrite = resolve; });
    },
    fetchImpl: async () => new Response('online response')
  });
  const handler = worker.listeners.get('fetch');
  let responsePromise;
  const waitUntil = [];
  handler({
    request: { method: 'GET', url: APP, mode: 'navigate' },
    clientId: 'client-1',
    respondWith(promise) { responsePromise = promise; },
    waitUntil(promise) { waitUntil.push(promise); }
  });
  assert.equal(waitUntil.length, 1, 'cache lifetime extension must be registered synchronously');
  await started;
  let timer;
  const response = await Promise.race([
    responsePromise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('navigation blocked on cache write')), 1000); })
  ]);
  clearTimeout(timer);
  assert.equal(await response.text(), 'online response');
  assert.equal(waitUntil.length, 1, 'cache durability work is still kept alive by the fetch event');
  releaseWrite();
  await Promise.all(waitUntil);
});

// ---------------------------------------------------------------- version coupling
//
// The offline cache name is the only thing that retires a cached copy of the page for an
// installed learner: the worker fills missing keys and never overwrites a valid entry, so a
// second release shipped under the same name stays offline-frozen at the first one. Deriving
// the name from the app version is therefore a correctness rule, not cosmetics — and it is the
// rule the file's own comment states. Nothing tested it, and the shipped literal had already
// drifted: `chuyen-anh-offline-v1.1.0-dev1` while the page declares APP_VERSION 'v1.0.0'.

const appVersionFromSources = () => {
  const declared = fs.readFileSync(path.join(__dirname, '../src/app/core/constants.js'), 'utf8')
    .match(/^export const APP_VERSION = '([^']+)';$/m);
  assert.ok(declared, 'src/app/core/constants.js must declare exactly one APP_VERSION');
  return declared[1];
};
const appVersionFromPage = () => {
  const page = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const hits = [...page.matchAll(/^\s*export const APP_VERSION = '([^']+)';$/gm)].map(match => match[1]);
  assert.equal(hits.length, 1, `the built page must carry one APP_VERSION declaration, found ${hits.length}`);
  return hits[0];
};

test('the offline cache is named after the app version the sources declare', () => {
  assert.equal(WORKER_VERSION, appVersionFromSources(),
    'service-worker.js must carry the same version as src/app/core/constants.js: a release shipped '
    + 'under an unchanged cache name keeps serving the previous page offline');
});

test('the offline cache is named after the version the built page reports', () => {
  assert.equal(WORKER_VERSION, appVersionFromPage(),
    'index.html and service-worker.js disagree on the release: re-run scripts/build_app.py, '
    + 'then bump the worker version with the release');
});

test('the two release channels own disjoint offline caches on one origin', async () => {
  // Owner decision DP-36 publishes a stable build at the site root and an unpublished preview at
  // /preview/ on the SAME origin, and CacheStorage is keyed by origin. The activate sweep below
  // deletes every cache the worker owns, so if both channels shared a prefix, opening the preview
  // would have destroyed the stable learner's offline copy (and the next stable deploy would have
  // destroyed the preview's). Nothing else in this suite can catch that: each worker is happy alone.
  const preview = internals('https://coderunknow.github.io/Chuyen-Anh/preview/');
  const root = internals('https://coderunknow.github.io/Chuyen-Anh/');
  assert.notEqual(preview.CACHE_NAME, root.CACHE_NAME,
    'a preview build and a stable build of the same version must not share a cache name');
  assert.ok(preview.ownedByThisChannel(preview.CACHE_NAME) && !preview.ownedByThisChannel(root.CACHE_NAME),
    'the preview worker must own its own cache and never the stable one');
  assert.ok(root.ownedByThisChannel(root.CACHE_NAME) && !root.ownedByThisChannel(preview.CACHE_NAME),
    'the stable worker must own its own cache and never the preview one');
  // Names written before DP-36 have no channel segment. The root retires them (otherwise an
  // installed learner keeps a 15 MB orphan forever); the preview must leave them alone.
  const legacy = `${CACHE_PREFIX}v1.0.0`;
  assert.ok(root.ownedByThisChannel(legacy), 'the stable worker still retires a pre-DP-36 cache');
  assert.ok(!preview.ownedByThisChannel(legacy), 'a preview must not delete the stable channel history');
  assert.ok(!root.ownedByThisChannel('unrelated-cache') && !preview.ownedByThisChannel('unrelated-cache'),
    'neither channel touches a cache it did not write');
});

test('a worker version change is enough to retire the previous offline cache', async () => {
  // The activate handler deletes every cache the worker owns except its own. With a name
  // derived from the version, releasing the app must therefore clear the old offline copy —
  // verified here on a store that still holds the previous release's cache.
  const stale = `${CACHE_NAME.replace(WORKER_VERSION, '')}v0.0.0-previous`;
  const deleted = [];
  const worker = makeWorkerWithDeleteTracking({ extraCacheNames: [stale, 'unrelated-cache'], onDelete: name => deleted.push(name) });
  await dispatchActivate(worker.listeners);
  assert.deepEqual(deleted, [stale], 'only the previous offline cache is removed');
});

function makeWorkerWithDeleteTracking({ extraCacheNames = [], onDelete } = {}) {
  const entries = new Map();
  const cache = {
    async match() { return null; },
    async put() {}
  };
  const listeners = new Map();
  const self = {
    registration: { scope: SCOPE },
    addEventListener(type, handler) { listeners.set(type, handler); },
    clients: { async matchAll() { return []; }, async get() { return null; }, async claim() {} },
    skipWaiting() {}
  };
  const context = {
    self, URL, Request, Response, console,
    fetch: async () => new Response('asset'),
    caches: {
      async has() { return true; },                    // this version's cache already exists
      async open() { return cache; },
      async match() { return null; },
      async delete(name) { onDelete?.(name); return true; },
      async keys() { return [CACHE_NAME, ...extraCacheNames]; }
    }
  };
  vm.runInNewContext(SOURCE, context, { filename: 'service-worker.js' });
  return { listeners };
}

async function dispatchActivate(listeners) {
  let pending;
  listeners.get('activate')({ waitUntil(promise) { pending = promise; } });
  await pending;
}
