'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function embedded(id) {
  const match = html.match(new RegExp(`<script\\s+id="${id}"[^>]*>([\\s\\S]*?)</script>`));
  assert.ok(match, `index.html contains the #${id} JSON block`);
  return match[1];
}

test('minified vocabulary and phrase blocks preserve canonical data exactly', () => {
  for (const [id, file] of [
    ['vocabulary-data', 'data/vocabulary.json'],
    ['phrase-data', 'data/phrases.json']
  ]) {
    const raw = embedded(id);
    const value = JSON.parse(raw);
    const canonicalText = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const canonical = JSON.parse(canonicalText);
    assert.ok(isDeepStrictEqual(value, canonical), `${id} deep-equals ${file}`);
    assert.ok(raw.length < canonicalText.length,
      `${id} is compactly embedded (${raw.length} chars vs ${canonicalText.length} canonical)`);
  }
});

test('PWA manifest and worker are scoped, versioned, and preserve the previous cache on failure', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  const worker = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.icons[0].src, './assets/pwa-icon.svg');
  assert.match(worker, /CACHE_NAME = `\$\{CACHE_PREFIX\}v1\.1\.0-dev1`/);
  assert.match(worker, /catch \(error\)[\s\S]*?caches\.delete\(CACHE_NAME\)[\s\S]*?throw error/,
    'an incomplete or over-quota cache cannot replace the previous active worker');
  assert.match(worker, /if \(event\.data\?\.type === 'ACCEPT_OFFLINE_UPDATE'\) self\.skipWaiting\(\)/,
    'an update skips waiting only after explicit user acceptance');
  assert.match(worker, /const cached = await caches\.match\(appUrl\)/,
    'offline navigation falls back to the fully cached page');
  assert.match(app, /<link rel="manifest" href="\.\/manifest\.webmanifest">/);
  assert.match(app, /navigator\.serviceWorker\.register/);
  assert.match(app, /showOfflineSetupNotice/);
  assert.match(app, /Đã có bản cập nhật/);
  assert.match(worker, /OFFLINE_SETUP_FAILED/);
  assert.match(worker, /Thử tải lại/);
});

test('embedded JSON cannot terminate its script element', () => {
  for (const id of ['vocabulary-data', 'phrase-data']) {
    assert.doesNotMatch(embedded(id), /<\/script/i, `${id} escapes a closing script sequence`);
  }
});
