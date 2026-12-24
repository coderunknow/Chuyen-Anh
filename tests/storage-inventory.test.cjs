'use strict';
// Drift guard for docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md (Phase A / A5).
// The documented store inventory must describe exactly the persistent keys
// index.html defines. Key discovery is independent of any hand-maintained
// constant list: every 'chuyen-anh.*.v1' literal in the app is swept, so a
// store added outside STORAGE_KEYS/STUDY_STORAGE_KEYS (or renamed/removed)
// fails here until the design document is updated.
//
// Backup-contract columns are checked against STORAGE_KEYS and the import
// behavior of exportProgressBundle/validateImportPayload/importFile; the
// cross-tab column is resolved from the actual SYNCED_STORAGE_KEYS defining
// expression, not from a repeated expectation.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const doc = fs.readFileSync(
  path.join(ROOT, 'docs', 'v1.1.0', 'STORAGE_INTEGRITY_ROLLBACK.md'),
  'utf8'
);

function frozenEntries(name) {
  const marker = `const ${name} = Object.freeze({`;
  const start = html.indexOf(marker);
  assert.notEqual(start, -1, `index.html must define ${name}`);
  const end = html.indexOf('});', start);
  assert.notEqual(end, -1, `${name} freeze must close`);
  const body = html.slice(start + marker.length, end).replace(/\/\/[^\n]*/g, '');
  const entries = {};
  for (const match of body.matchAll(/(\w+)\s*:\s*'([^']+)'/g)) {
    entries[match[1]] = match[2];
  }
  assert.ok(Object.keys(entries).length > 0, `${name} must list entries`);
  return entries;
}

function singletonKey(name) {
  const match = html.match(new RegExp(`const ${name} = '([^']+)'`));
  assert.ok(match, `index.html must define ${name}`);
  return match[1];
}

const storageKeys = frozenEntries('STORAGE_KEYS');
const studyKeys = frozenEntries('STUDY_STORAGE_KEYS');
const singletons = {
  LANGUAGE_STORAGE_KEY: singletonKey('LANGUAGE_STORAGE_KEY'),
  XP_AWARD_STORAGE_KEY: singletonKey('XP_AWARD_STORAGE_KEY'),
  PRESENTATION_STORAGE_KEY: singletonKey('PRESENTATION_STORAGE_KEY'),
  PHRASE_STORAGE_KEY: singletonKey('PHRASE_STORAGE_KEY'),
  EXAM_RESULTS_KEY: singletonKey('EXAM_RESULTS_KEY'),
  EXAM_HISTORY_KEY: singletonKey('EXAM_HISTORY_KEY'),
  TELEMETRY_LOG_KEY: singletonKey('TELEMETRY_LOG_KEY'),
  TELEMETRY_CONSENT_KEY: singletonKey('TELEMETRY_CONSENT_KEY'),
  SIGNAL_STORAGE_KEY: singletonKey('SIGNAL_STORAGE_KEY')
};

// Independent discovery: every persistent key literal in the application source.
function sweptKeys() {
  const found = new Set();
  for (const match of html.matchAll(/'(chuyen-anh\.[a-z-]+\.v1)'/g)) found.add(match[1]);
  assert.ok(found.size >= 10, 'sweep must discover the persistent stores');
  return found;
}

// Resolve SYNCED_STORAGE_KEYS from its defining expression (spreads, singleton
// identifiers and literals) so runtime membership changes fail this test.
function resolvedSyncedKeys() {
  const marker = 'const SYNCED_STORAGE_KEYS = Object.freeze([';
  const start = html.indexOf(marker);
  assert.notEqual(start, -1, 'index.html must define SYNCED_STORAGE_KEYS');
  const end = html.indexOf(']);', start);
  assert.notEqual(end, -1, 'SYNCED_STORAGE_KEYS freeze must close');
  const body = html.slice(start + marker.length, end);
  const keys = new Set();
  for (const token of body.matchAll(
    /\.\.\.Object\.values\((STORAGE_KEYS|STUDY_STORAGE_KEYS)\)|([A-Z][A-Z0-9_]*_KEY)\s*,|'([^']+)'/g
  )) {
    if (token[1]) {
      const entries = token[1] === 'STORAGE_KEYS' ? storageKeys : studyKeys;
      for (const value of Object.values(entries)) keys.add(value);
    } else if (token[2]) {
      keys.add(singletons[token[2]]);
    } else {
      keys.add(token[3]);
    }
  }
  assert.ok(keys.size >= 10, 'sync set must resolve to the documented stores');
  return keys;
}

function resolveDefinedBy(reference) {
  const grouped = reference.match(/^(STORAGE_KEYS|STUDY_STORAGE_KEYS)\.(\w+)$/);
  if (grouped) {
    const entries = grouped[1] === 'STORAGE_KEYS' ? storageKeys : studyKeys;
    assert.ok(entries[grouped[2]], `${reference} must exist in index.html`);
    return entries[grouped[2]];
  }
  assert.ok(singletons[reference], `${reference} must exist in index.html`);
  return singletons[reference];
}

function documentedRows() {
  const start = doc.indexOf('<!-- inventory:start -->');
  const end = doc.indexOf('<!-- inventory:end -->');
  assert.notEqual(start, -1, 'design document must open the inventory markers');
  assert.notEqual(end, -1, 'design document must close the inventory markers');
  const section = doc.slice(start, end);
  const rows = [];
  for (const match of section.matchAll(
    /^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*([a-z0-9-]+)\s*\|\s*(always|optional|no)\s*\|\s*(yes|no)\s*\|$/gm
  )) {
    rows.push({
      key: match[1],
      definedBy: match[2],
      storeClass: match[3],
      backup: match[4],
      sync: match[5]
    });
  }
  assert.ok(rows.length >= 10, 'inventory table must list every persistent store');
  return rows;
}

test('documented store inventory matches every persistent key in index.html', () => {
  const rows = documentedRows();
  const docKeys = rows.map(row => row.key);
  assert.equal(new Set(docKeys).size, docKeys.length, 'no key may appear twice');

  // Equality against an independent sweep, not a hand-maintained list.
  assert.deepEqual([...docKeys].sort(), [...sweptKeys()].sort());

  for (const row of rows) {
    assert.equal(resolveDefinedBy(row.definedBy), row.key,
      `${row.definedBy} must resolve to ${row.key}`);
  }
});

test('backup columns match exportProgressBundle and validateImportPayload', () => {
  const rows = documentedRows();
  const byBackup = group => rows.filter(row => row.backup === group).map(row => row.key).sort();

  // exportProgressBundle always writes the five STORAGE_KEYS with real values.
  assert.deepEqual(byBackup('always'), Object.values(storageKeys).sort());

  // The four optional blocks are absent or "no opinion" in older/empty files;
  // validateImportPayload/importFile preserve the device's values for them.
  assert.deepEqual(byBackup('optional'), [
    'chuyen-anh.badges.v1',
    'chuyen-anh.flagged.v1',
    'chuyen-anh.phrases.v1',
    'chuyen-anh.study.v1'
  ].sort());

  // Everything else must be explicitly excluded from the progress backup.
  const excluded = byBackup('no');
  assert.ok(excluded.includes(singletons.TELEMETRY_LOG_KEY));
  assert.ok(excluded.includes(singletons.TELEMETRY_CONSENT_KEY));
  assert.ok(excluded.includes(singletons.EXAM_RESULTS_KEY));
  assert.ok(excluded.includes(singletons.EXAM_HISTORY_KEY));
  assert.equal(
    excluded.length + byBackup('always').length + byBackup('optional').length,
    rows.length
  );

  // Import requirements differ from export presence: validateImportPayload
  // throws without progress, favorites, history or streak, but accepts a file
  // without prefs (importFile falls back to DEFAULT_PREFS).
  const validator = html.slice(html.indexOf('export function validateImportPayload'));
  assert.match(validator, /payload\.prefs !== undefined/,
    'prefs must stay optional on import');
  for (const required of ['payload.progress', 'payload.favorites', 'payload.history', 'payload.streak']) {
    assert.ok(validator.includes(required), `${required} must be validated on import`);
  }
});

test('cross-tab sync columns match the SYNCED_STORAGE_KEYS definition', () => {
  const rows = documentedRows();
  const synced = resolvedSyncedKeys();
  const localOnly = [
    singletons.TELEMETRY_LOG_KEY,
    singletons.TELEMETRY_CONSENT_KEY,
    singletons.EXAM_HISTORY_KEY,
    singletons.SIGNAL_STORAGE_KEY
  ];

  for (const row of rows) {
    const isSynced = synced.has(row.key);
    assert.equal(row.sync, isSynced ? 'yes' : 'no',
      `${row.key} sync column must match SYNCED_STORAGE_KEYS`);
    if (localOnly.includes(row.key)) {
      assert.equal(row.sync, 'no');
      assert.match(row.storeClass, /^(telemetry-local|exam-local|display-local)$/,
        `${row.key} must be documented as local-only state`);
    }
  }
  for (const key of localOnly) assert.ok(!synced.has(key));
  assert.ok(synced.size <= rows.length);
});

test('HISTORY_LIMIT and the quota preflight probe key stay documented', () => {
  const limit = html.match(/const HISTORY_LIMIT = (\d+);/);
  assert.ok(limit, 'index.html must pin HISTORY_LIMIT');
  assert.ok(doc.includes(`HISTORY_LIMIT = ${limit[1]}`),
    `design document must document HISTORY_LIMIT = ${limit[1]}`);

  assert.ok(html.includes('__chuyen-anh.import.probe'),
    'commitStagedWrites must keep the documented probe key');
  assert.ok(doc.includes('__chuyen-anh.import.probe'),
    'design document must document the probe key contract');
  assert.match(doc, /best-effort/i,
    'the probe cleanup must stay documented as best-effort (failed removal may leave app-owned scratch text; no user value is restored)');
});
