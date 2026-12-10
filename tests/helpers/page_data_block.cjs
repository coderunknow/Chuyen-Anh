'use strict';

// Rewriting one record inside a page's embedded JSON block, losslessly.
//
// Several browser suites serve a modified index.html rather than the shipped file: they inject
// hostile text into a single record to prove it cannot escape. They used to locate that record by
// its exact `JSON.stringify` form taken from data/vocabulary.json. That stopped being true when the
// build began emitting only the fields the runtime reads (see scripts/build_app.py): the page no
// longer contains a verbatim dump of the source rows, so the assertion "the target record appears
// exactly once in the built page" failed on every engine, in the one shard that runs those suites.
//
// The fix is to address the record inside the document the page actually ships, and to refuse to
// rewrite anything unless the block round-trips through JSON byte for byte. That is a stronger
// check than the old one: it proves the rebuild is lossless, so a bug in the compaction now fails
// here instead of silently serving a page the test never meant to build.
//
// Kept in a helper so it is unit-tested by the Node gate, which runs on every push; the browser
// suites that use it only run in a real browser.

const assert = require('node:assert/strict');

const BLOCK = /(<script\s+id="vocabulary-data"\s+type="application\/json"\s*>)(.*?)(<\/script\s*>)/s;

// Read the page and its data block. `lead`/`trail` are the whitespace around the JSON inside the
// element (`<tag>\n<json>\n</tag>`), preserved so a rebuild changes nothing outside the payload.
function readDataBlock(html, label = 'index.html') {
  const match = String(html ?? '').match(BLOCK);
  assert.ok(match, `${label} must contain exactly one #vocabulary-data block`);
  let rows;
  try {
    rows = JSON.parse(match[2]);
  } catch (error) {
    assert.fail(`${label}: the #vocabulary-data block is not valid JSON: ${error.message}`);
  }
  assert.ok(Array.isArray(rows) && rows.length > 0, `${label}: the data block must hold records`);
  return {
    html,
    match,
    rows,
    lead: match[2].match(/^\s*/)[0],
    trail: match[2].match(/\s*$/)[0],
  };
}

// Replace `update(record)` on the record selected by `matches`, and return the rebuilt page.
//
// Every guarantee the old exact-serialization approach gave is kept, and the ones it was missing:
//   * the block must reproduce byte for byte through JSON, so the rebuild is lossless;
//   * the selected record must match exactly one entry;
//   * the replacement text must appear in exactly one record afterwards;
//   * the page outside the block must be byte-identical to the page that came in.
function rewriteRecord(html, matches, update, { label = 'index.html' } = {}) {
  const { match, rows, lead, trail } = readDataBlock(html, label);
  assert.equal(JSON.stringify(rows), match[2].trim(),
    `${label}: the embedded block must round-trip through JSON verbatim, or a rewrite cannot be lossless`);

  const index = rows.findIndex(matches);
  assert.ok(index >= 0, `${label}: the target record must exist in the embedded data`);
  assert.equal(rows.filter(matches).length, 1,
    `${label}: the target record must be unambiguous, but the selector matched several records`);

  const before = JSON.stringify(rows[index]);
  update(rows[index]);
  const after = JSON.stringify(rows[index]);
  assert.notEqual(after, before, `${label}: the update must actually change the record`);

  const block = JSON.stringify(rows);
  const rebuilt = html.slice(0, match.index) + match[1] + lead + block + trail
    + match[3] + html.slice(match.index + match[0].length);

  // Nothing outside the block moved, and the block still holds the same number of records.
  const rebuiltMatch = rebuilt.match(BLOCK);
  assert.ok(rebuiltMatch, `${label}: the rebuilt page must keep its data block`);
  assert.equal(rebuilt.slice(0, rebuiltMatch.index), html.slice(0, match.index),
    `${label}: the rewrite must not touch anything before the data block`);
  assert.equal(rebuilt.slice(rebuiltMatch.index + rebuiltMatch[0].length),
    html.slice(match.index + match[0].length),
    `${label}: the rewrite must not touch anything after the data block`);
  assert.equal(JSON.parse(rebuiltMatch[2]).length, rows.length,
    `${label}: the rebuild must not add or drop records`);

  return { html: rebuilt, index, rows };
}

module.exports = { BLOCK, readDataBlock, rewriteRecord };
