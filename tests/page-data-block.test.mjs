// The browser suites serve a modified page: they inject hostile text into one record of the
// embedded vocabulary block and prove it cannot escape into the DOM. Those suites only run in a
// real browser, in one shard, so a mistake in how they rewrite the page is invisible to every other
// gate — and it is exactly what broke CI when the build stopped embedding the source rows verbatim:
// the suite located its target by an exact `JSON.stringify(record)` that the page no longer
// contained, and all three engines failed before a single assertion about escaping ran.
//
// These tests pin the rewrite itself, on fixture pages, so the shared helper is covered by the
// always-on Node gate rather than only by the browser job.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { BLOCK, readDataBlock, rewriteRecord } = require('./helpers/page_data_block.cjs');

function page(records, { lead = '\n', trail = '\n' } = {}) {
  const block = `<script id="vocabulary-data" type="application/json">${lead}${JSON.stringify(records)}${trail}</script>`;
  return `<!doctype html><html><head></head><body><p>before</p>${block}<p>after</p></body></html>`;
}

const RECORDS = [
  { id: '1', word: 'Alpha', meaning: 'first', senses: [{ senseId: '1-s1', cefr: 'B1' }] },
  { id: '2', word: 'Beta', meaning: 'second', senses: [{ senseId: '2-s1', cefr: 'B2' }] },
  { id: '3', word: 'Gamma', meaning: 'third', senses: [{ senseId: '3-s1', cefr: 'C1' }] },
];

test('readDataBlock parses the block and keeps the layout around the payload', () => {
  const html = page(RECORDS);
  const read = readDataBlock(html, 'fixture');
  assert.equal(read.rows.length, 3);
  assert.deepEqual(read.rows, RECORDS);
  assert.equal(read.lead, '\n', 'the newline after the opening tag is preserved');
  assert.equal(read.trail, '\n', 'the newline before the closing tag is preserved');
  assert.equal(read.match[2], `\n${JSON.stringify(RECORDS)}\n`);
});

test('rewriteRecord changes one record and leaves every other byte alone', () => {
  const html = page(RECORDS);
  const { html: rebuilt, index } = rewriteRecord(html, r => r.id === '2', r => { r.meaning = 'changed'; });

  assert.equal(index, 1);
  const after = readDataBlock(rebuilt, 'rebuilt');
  assert.equal(after.rows.length, 3, 'no record was added or dropped');
  assert.equal(after.rows[1].meaning, 'changed');
  assert.deepEqual(after.rows[0], RECORDS[0], 'the record before it is untouched');
  assert.deepEqual(after.rows[2], RECORDS[2], 'the record after it is untouched');

  // Strongest form of "nothing else moved": the two pages differ only where the record changed.
  const before = html.match(BLOCK);
  const now = rebuilt.match(BLOCK);
  assert.equal(rebuilt.slice(0, now.index), html.slice(0, before.index));
  assert.equal(rebuilt.slice(now.index + now[0].length), html.slice(before.index + before[0].length));
  assert.equal(after.lead, '\n', 'the block layout survives the rewrite');
  assert.equal(after.trail, '\n');
});

test('the rebuilt block still round-trips through JSON, so the rewrite is lossless', () => {
  const hostile = '<img src=x onerror="window.__pwned=true"> & "quote"';
  const html = page(RECORDS);
  const { html: rebuilt } = rewriteRecord(html, r => r.id === '1', r => { r.meaning = hostile; });
  const after = readDataBlock(rebuilt, 'rebuilt');
  assert.equal(after.rows[0].meaning, hostile, 'hostile text survives as data, untouched');
  assert.equal(JSON.stringify(after.rows), after.match[2].trim());
  assert.equal(rebuilt.split('__pwned').length - 1, 1, 'the payload reaches exactly one record');
});

test('rewriteRecord refuses a page whose block does not round-trip losslessly', () => {
  // A hand-edited block with different spacing parses to the same records but does not rebuild
  // byte for byte, so a rewrite would silently reformat the page under test.
  const lossy = page(RECORDS).replace('"meaning":"second"', '"meaning": "second"');
  assert.throws(
    () => rewriteRecord(lossy, r => r.id === '2', r => { r.meaning = 'x'; }, { label: 'lossy' }),
    /must round-trip through JSON verbatim/,
    'a block that would not rebuild byte for byte must be a hard failure, not a silent difference'
  );
});

test('rewriteRecord refuses an absent target and an ambiguous selector', () => {
  const html = page(RECORDS);
  assert.throws(
    () => rewriteRecord(html, r => r.id === 'nope', r => { r.meaning = 'x'; }, { label: 'absent' }),
    /the target record must exist/,
    'a missing record must fail rather than rewrite nothing'
  );
  assert.throws(
    () => rewriteRecord(html, () => true, r => { r.meaning = 'x'; }, { label: 'ambiguous' }),
    /must be unambiguous/,
    'a selector matching several records must fail rather than pick one arbitrarily'
  );
});

test('rewriteRecord refuses an update that changes nothing', () => {
  const html = page(RECORDS);
  assert.throws(
    () => rewriteRecord(html, r => r.id === '1', () => {}, { label: 'noop' }),
    /must actually change the record/,
    'a no-op update would quietly test the original page'
  );
});

test('a page with no block, or an unparseable one, fails loudly', () => {
  assert.throws(() => readDataBlock('<html><body>no data</body></html>', 'empty'),
    /must contain exactly one #vocabulary-data block/);
  assert.throws(() => readDataBlock(page(RECORDS).replace('{"id":"2"', '{"id":'),
    /must contain exactly one #vocabulary-data block/));
  const broken = '<script id="vocabulary-data" type="application/json">[{"id":"1",}]</script>';
  assert.throws(() => readDataBlock(broken, 'broken'), /not valid JSON/);
});

test('the shipped page is a valid target for these rewrites', () => {
  // The property the browser suites depend on, checked against the real artifact: the embedded
  // block round-trips through JSON verbatim. When the build started omitting defaulted fields this
  // still held; a compactor that emitted, say, floats or unsorted keys would break it here.
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(import.meta.dirname, '..', 'index.html'), 'utf8');
  const read = readDataBlock(html, 'index.html');
  assert.ok(read.rows.length > 1000, `the page must ship the whole deck, saw ${read.rows.length}`);
  assert.equal(JSON.stringify(read.rows), read.match[2].trim());
  assert.equal(read.match[2].match(/^\s*/)[0] + read.match[2].match(/\s*$/)[0], read.lead + read.trail);
});
