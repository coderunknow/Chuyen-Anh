'use strict';
// Drift guard for docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md (Phase A / A5).
// The documented store inventory must describe exactly the localStorage keys
// index.html defines: a new key added to the app (or a renamed/removed one)
// fails here until the design document is updated, so the rollback design can
// never silently drift from the code it documents.
//
// The backup-contract columns are checked against the constants themselves
// (STORAGE_KEYS is derived from code); the v1-optional block is pinned to the
// importFile() behavior (optional blocks: study, flagged, badges, phrases).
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
  PRESENTATION_STORAGE_KEY: singletonKey('PRESENTATION_STORAGE_KEY'),
  PHRASE_STORAGE_KEY: singletonKey('PHRASE_STORAGE_KEY'),
  EXAM_RESULTS_KEY: singletonKey('EXAM_RESULTS_KEY'),
  TELEMETRY_LOG_KEY: singletonKey('TELEMETRY_LOG_KEY')
};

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
    /^\|\s*`([^`]+)`\s*\|\s*`([^`]+)`\s*\|\s*([a-z0-9-]+)\s*\|\s*(required|optional|no)\s*\|$/gm
  )) {
    rows.push({ key: match[1], definedBy: match[2], storeClass: match[3], backup: match[4] });
  }
  assert.ok(rows.length >= 10, 'inventory table must list every persistent store');
  return rows;
}

test('documented store inventory matches the keys index.html defines', () => {
  const rows = documentedRows();
  const docKeys = rows.map(row => row.key);
  assert.equal(new Set(docKeys).size, docKeys.length, 'no key may appear twice');

  const codeKeys = [
    ...Object.values(storageKeys),
    ...Object.values(studyKeys),
    ...Object.values(singletons)
  ];
  assert.deepEqual([...docKeys].sort(), [...codeKeys].sort());

  for (const row of rows) {
    assert.equal(resolveDefinedBy(row.definedBy), row.key,
      `${row.definedBy} must resolve to ${row.key}`);
  }
});

test('backup contract columns match the export and import contracts', () => {
  const rows = documentedRows();
  const byBackup = group => rows.filter(row => row.backup === group).map(row => row.key).sort();

  // The required blocks are exactly STORAGE_KEYS — the v1 contract.
  assert.deepEqual(byBackup('required'), Object.values(storageKeys).sort());

  // importFile() treats these four as optional blocks; an older v1 file
  // without them still imports (see index.html importFile / backup copy).
  assert.deepEqual(byBackup('optional'), [
    'chuyen-anh.badges.v1',
    'chuyen-anh.flagged.v1',
    'chuyen-anh.phrases.v1',
    'chuyen-anh.study.v1'
  ].sort());

  // Everything else must be explicitly excluded from the progress backup.
  const excluded = byBackup('no');
  assert.ok(excluded.includes(singletons.TELEMETRY_LOG_KEY));
  assert.ok(excluded.includes(singletons.EXAM_RESULTS_KEY));
  assert.equal(excluded.length + byBackup('required').length + byBackup('optional').length,
    rows.length);
});

test('cross-tab sync scope and the HISTORY_LIMIT pin match the code', () => {
  const rows = documentedRows();
  const syncedKeys = new Set([
    ...Object.values(storageKeys),
    singletons.LANGUAGE_STORAGE_KEY,
    ...Object.values(studyKeys),
    singletons.PRESENTATION_STORAGE_KEY,
    singletons.PHRASE_STORAGE_KEY,
    singletons.EXAM_RESULTS_KEY
  ]);
  for (const row of rows) {
    if (row.key === singletons.TELEMETRY_LOG_KEY) {
      assert.equal(row.storeClass, 'telemetry-local',
        'the diagnostics log must stay local-only: it is never synced or backed up');
      assert.ok(!syncedKeys.has(row.key));
    } else {
      assert.ok(syncedKeys.has(row.key),
        `${row.key} participates in the storage-event sync scope`);
    }
  }

  const limit = html.match(/const HISTORY_LIMIT = (\d+);/);
  assert.ok(limit, 'index.html must pin HISTORY_LIMIT');
  assert.ok(doc.includes(`HISTORY_LIMIT = ${limit[1]}`),
    `design document must document HISTORY_LIMIT = ${limit[1]}`);
});

test('the quota preflight probe key is documented and present in code', () => {
  assert.ok(html.includes('__chuyen-anh.import.probe'),
    'commitStagedWrites must keep the documented probe key');
  assert.ok(doc.includes('__chuyen-anh.import.probe'),
    'design document must document the probe key contract');
});
