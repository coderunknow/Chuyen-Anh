'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function embedded(id) {
  const match = html.match(new RegExp(`<script\\s+id="${id}"[^>]*>([\\s\\S]*?)</script>`));
  assert.ok(match, `index.html contains the #${id} JSON block`);
  return match[1];
}

test('vocabulary block is the compact build payload; phrase block preserves canonical data exactly', () => {
  // The vocabulary block is deliberately NOT a dump of data/vocabulary.json on the
  // src/ build: build_app.py emits only the fields the runtime reads and restores
  // the rest at load time. Field-level equivalence is pinned by
  // tests/vocabulary_payload.test.mjs; the block == build output identity is pinned
  // by `scripts/embed_vocabulary.py --check`. What this suite owns is the wire
  // format: the block parses, keeps every row, and is smaller than the pretty
  // canonical file. The phrase bank has no reduced tier, so it must still
  // deep-equal its canonical file.
  {
    const raw = embedded('vocabulary-data');
    const value = JSON.parse(raw);
    const canonicalText = fs.readFileSync(path.join(ROOT, 'data/vocabulary.json'), 'utf8');
    assert.equal(value.length, 8852, 'the vocabulary block keeps all 8852 rows');
    assert.ok(raw.length < canonicalText.length,
      `vocabulary-data is compactly embedded (${raw.length} chars vs ${canonicalText.length} canonical)`);
  }
  {
    const raw = embedded('phrase-data');
    const value = JSON.parse(raw);
    const canonicalText = fs.readFileSync(path.join(ROOT, 'data/phrases.json'), 'utf8');
    const canonical = JSON.parse(canonicalText);
    assert.ok(isDeepStrictEqual(value, canonical), 'phrase-data deep-equals data/phrases.json');
    assert.ok(raw.length < canonicalText.length,
      `phrase-data is compactly embedded (${raw.length} chars vs ${canonicalText.length} canonical)`);
  }
});

test('benchmark reports three embedded blocks separately from canonical files', () => {
  const script = path.join(ROOT, 'scripts/perf_parse_benchmark.cjs');
  const run = spawnSync(process.execPath, [script, '--rounds', '1'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  assert.deepEqual(result.embeddedBlocks, ['vocabulary-data', 'phrase-data', 'exam-data']);
  assert.deepEqual(Object.keys(result.embeddedBlockParseMs).sort(), [
    'embedded:exam-data', 'embedded:phrase-data', 'embedded:vocabulary-data'
  ]);
  assert.equal(result.embeddedRoundTotalParseMs.length, 1);
  assert.equal(result.embeddedBlocksTotalParseMs.median,
    Object.values(result.embeddedBlockParseMs).reduce((sum, metric) => sum + metric.median, 0),
    'the one-round combined parse total sums JSON.parse intervals and excludes forced-GC pauses');
  assert.equal(result.canonicalRoundTotalParseMs.length, 1);
  assert.equal(result.canonicalFilesTotalParseMs.median,
    Object.values(result.canonicalFileParseMs).reduce((sum, metric) => sum + metric.median, 0));
  assert.equal(result.canonicalFiles.includes('data/exam-curated-keys.json'), true);
  assert.equal(result.embeddedBlocks.includes('data/exam-curated-keys.json'), false);
});

test('PWA manifest and worker are scoped, versioned, and preserve the previous cache on failure', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  const worker = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.icons[0].src, './assets/pwa-icon.svg');
  // The cache name must be versioned, and the version must be the release it caches. Pinning a
  // literal here (as this test did) turned every release into a test edit and let the shipped
  // value drift to `v1.1.0-dev1` while the page reported `v1.0.0`; the name is read from the
  // worker and compared against the app version instead, which is the actual rule.
  // A channel segment sits between the two: CacheStorage is keyed by origin, and a Pages site can
  // now hold the stable build at the root and a preview at /preview/ at once (DP-36). Without the
  // segment, activating either worker deletes the other's offline cache. The construction is still
  // derived from the two declarations and never hand-typed.
  assert.match(worker, /const CACHE_NAME = `\$\{CACHE_PREFIX\}\$\{channelToken\}\$\{APP_VERSION\}`;/,
    'the offline cache name is derived from the declared channel and version, never hand-typed');
  assert.match(worker, /const channelToken = [^;]*CHANNELS\.root[^;]*CHANNELS\.preview/,
    'the channel segment comes from the worker scope, so two builds on one origin cannot share a name');
  const workerVersion = worker.match(/const APP_VERSION = '([^']+)';/)?.[1];
  const appVersion = app.match(/^\s*export const APP_VERSION = '([^']+)';$/m)?.[1];
  assert.ok(workerVersion, 'service-worker.js declares APP_VERSION');
  assert.equal(workerVersion, appVersion,
    'an installed PWA keeps the previous page offline until the cache name changes, so the '
    + 'worker must be re-versioned with every release of the page it caches');
  assert.match(worker, /const CACHE_PREFIX = 'chuyen-anh-offline-';/,
    'the prefix is stable, so activate can recognise and retire older caches');
  assert.match(worker, /catch \(error\)[\s\S]*?caches\.delete\(CACHE_NAME\)[\s\S]*?throw error/,
    'an incomplete or over-quota cache cannot replace the previous active worker');
  assert.match(worker, /if \(event\.data\?\.type === 'ACCEPT_OFFLINE_UPDATE'\) self\.skipWaiting\(\)/,
    'an update skips waiting only after explicit user acceptance');
  assert.match(worker, /const cached = await caches\.match\(appUrl\)/,
    'offline navigation falls back to the fully cached page');
  assert.match(worker, /if \(await cache\.match\(url\)\) continue/,
    'interrupted partial caches are repaired without replacing valid active entries');
  assert.match(worker, /const cacheCopy = response\.clone\(\);\s*const cache = await caches\.open/,
    'the clone is created before awaiting Cache Storage, before the navigation can consume the response body');
  assert.match(worker, /event\.waitUntil\(networkResponse\.then/,
    'cache writes are registered synchronously and do not delay network responses');
  assert.match(app, /<link rel="manifest" href="\.\/manifest\.webmanifest">/);
  assert.match(app, /navigator\.serviceWorker\.register/);
  assert.match(app, /registration\.addEventListener\('updatefound'/,
    'updates discovered while the app is open are observed until installed');
  assert.match(app, /if \(worker\.state === 'installed'\) offerUpdate\(worker\)/,
    'the installed worker itself is offered even if registration.waiting has not updated yet');
  assert.match(app, /worker\.state !== 'installed'\) return/,
    'an early OFFLINE_UPDATE_READY message cannot prompt before installation completes');
  assert.match(app, /showOfflineSetupNotice/);
  assert.match(app, /\[data-theme="dark"\] \.pwa-offline-notice button \{ color: #101a18; \}/);
  assert.match(app, /html\[data-ui="modern"\]\[data-theme="dark"\] \.pwa-offline-notice button \{ color: #1b1913; \}/);
  assert.match(app, /Đã có bản cập nhật/);
  assert.match(worker, /OFFLINE_SETUP_FAILED/);
  assert.match(worker, /Thử tải lại/);
});

test('embedded JSON cannot terminate its script element', () => {
  for (const id of ['vocabulary-data', 'phrase-data']) {
    assert.doesNotMatch(embedded(id), /<\/script/i, `${id} escapes a closing script sequence`);
  }
});
