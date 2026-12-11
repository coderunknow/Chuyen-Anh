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
      async has(name) { return name === 'chuyen-anh-offline-v1.1.0-dev1' && initial.cacheExists === true; },
      async open() { return cache; },
      async match(key) { return cache.match(key); },
      async delete() { deleted = true; return true; },
      async keys() { return ['chuyen-anh-offline-v1.1.0-dev1']; }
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
