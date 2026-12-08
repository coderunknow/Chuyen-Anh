// Regression tests for scripts/heap_snapshot_diff.mjs.
//
// The bug this file exists for: the JS/native split used to be summed over the truncated top-N
// *display* list and then reported as a heap total. On the Phase A soak that published
// "+40.02 KB / +1 object" for the JavaScript heap and "+4,482 KB / +110,451 objects" for native,
// when the exhaustive totals were +5.36 KB / -2,081 and +2,073.56 KB / +83,548. The sign of the
// conclusion ("the JS heap does not grow") happened to survive, but the numbers were wrong and
// they were quoted into three documents. These tests pin the totals to ground truth with fixtures
// that have far more distinct rows than the display truncation, so any future truncation shows up
// as a numeric mismatch rather than as a plausible-looking summary.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'heap_snapshot_diff.mjs');

// A minimal but structurally faithful .heapsnapshot. `heap_snapshot_diff.mjs` reads node_fields,
// node_types[0], strings and nodes; edges are only walked for --retainer-of, so they stay empty.
function writeSnapshot(file, rows) {
  const meta = {
    node_fields: ['type', 'name', 'id', 'self_size', 'edge_count', 'trace_node_id', 'detachedness'],
    node_types: [['hidden', 'array', 'string', 'object', 'code', 'closure', 'regexp', 'number', 'native', 'synthetic', 'concatenated string', 'sliced string', 'symbol', 'bigint', 'object shape'], 'string', 'number', 'number', 'number', 'number', 'number'],
    edge_fields: ['type', 'name_or_index', 'to_node'],
    edge_types: [['context', 'element', 'property', 'internal', 'hidden', 'shortcut', 'weak']],
  };
  const typeIndex = Object.fromEntries(meta.node_types[0].map((t, i) => [t, i]));
  const strings = [];
  const stringIndex = (s) => {
    const found = strings.indexOf(s);
    if (found >= 0) return found;
    strings.push(s);
    return strings.length - 1;
  };
  const nodes = [];
  // Node 0 is the synthetic root. Every row expands into `count` identical nodes.
  stringIndex('');
  nodes.push(typeIndex.synthetic, 0, 1, 0, 0, 0, 0);
  for (const row of rows) {
    const nameId = stringIndex(row.name);
    for (let i = 0; i < row.count; i += 1) {
      nodes.push(typeIndex[row.type], nameId, 2 + nodes.length / 7, row.size, 0, 0, row.detached ? 2 : 1);
    }
  }
  fs.writeFileSync(file, JSON.stringify({ snapshot: { meta }, nodes, edges: [], strings }), 'utf8');
}

function diff(beforeFile, afterFile, ...extra) {
  const out = execFileSync(process.execPath, [script, beforeFile, afterFile, '--json', path.join(path.dirname(beforeFile), 'out.json'), ...extra], { encoding: 'utf8' });
  return JSON.parse(out);
}

function tmpdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'heapdiff-'));
}

test('JS and native totals are exhaustive, not truncated to the display list', () => {
  const dir = tmpdir();
  const before = path.join(dir, 'a.heapsnapshot');
  const after = path.join(dir, 'b.heapsnapshot');
  // 60 distinct JS rows and 40 distinct native rows: every one of them above the default --top 25
  // cut, so a split computed from the truncated list cannot reproduce these totals.
  const jsRows = Array.from({ length: 60 }, (_, i) => ({ type: 'object', name: `JSShape${i}`, count: 10, size: 100 }));
  const nativeRows = Array.from({ length: 40 }, (_, i) => ({ type: 'native', name: `blink::Thing${i}`, count: 10, size: 64 }));
  writeSnapshot(before, [...jsRows, ...nativeRows]);
  writeSnapshot(after, [
    ...jsRows.map((r) => ({ ...r, count: r.count + 3 })),
    ...nativeRows.map((r) => ({ ...r, count: r.count + 5 })),
  ]);
  const summary = diff(before, after);
  assert.equal(summary.jsHeapGrowth.countDelta, 60 * 3, 'every JS row must contribute, not just the top 25');
  assert.equal(summary.nativeGrowth.countDelta, 40 * 5, 'every native row must contribute, not just the top 25');
  const round = (v) => Math.round(v * 100) / 100;  // the script rounds to 2 decimals
  assert.equal(summary.jsHeapGrowth.selfSizeDeltaKB, round((60 * 3 * 100) / 1024));
  assert.equal(summary.nativeGrowth.selfSizeDeltaKB, round((40 * 5 * 64) / 1024));
  assert.equal(summary.jsHeapGrowth.rows, 60);
  assert.equal(summary.nativeGrowth.rows, 40);
});

test('the split reconciles with the overall live-object delta', () => {
  const dir = tmpdir();
  const before = path.join(dir, 'a.heapsnapshot');
  const after = path.join(dir, 'b.heapsnapshot');
  writeSnapshot(before, [{ type: 'object', name: 'S', count: 5, size: 10 }, { type: 'native', name: 'N', count: 7, size: 20 }]);
  writeSnapshot(after, [{ type: 'object', name: 'S', count: 9, size: 10 }, { type: 'native', name: 'N', count: 3, size: 20 }]);
  const summary = diff(before, after);
  assert.equal(summary.jsHeapGrowth.countDelta + summary.nativeGrowth.countDelta, summary.liveObjects.delta);
});

test('a decreasing JavaScript heap is reported as decreasing, with its sign intact', () => {
  const dir = tmpdir();
  const before = path.join(dir, 'a.heapsnapshot');
  const after = path.join(dir, 'b.heapsnapshot');
  // The shape of the real soak: JS shrinks, native grows. A summary that reports both as positive
  // growth is a defect, and this asserts the sign survives the split rather than being mangled.
  writeSnapshot(before, [{ type: 'object', name: 'JSShape', count: 100, size: 48 }, { type: 'native', name: 'blink::MediaQuery', count: 14, size: 32 }]);
  writeSnapshot(after, [{ type: 'object', name: 'JSShape', count: 40, size: 48 }, { type: 'native', name: 'blink::MediaQuery', count: 300, size: 32 }]);
  const summary = diff(before, after);
  assert.equal(summary.jsHeapGrowth.countDelta, -60);
  assert.equal(summary.nativeGrowth.countDelta, 286);
  assert.ok(summary.jsHeapGrowth.selfSizeDeltaKB < 0);
});

test('display truncation still applies to the printed rows', () => {
  const dir = tmpdir();
  const before = path.join(dir, 'a.heapsnapshot');
  const after = path.join(dir, 'b.heapsnapshot');
  writeSnapshot(before, [{ type: 'object', name: 'S', count: 0, size: 10 }]);
  const rows = Array.from({ length: 30 }, (_, i) => ({ type: 'object', name: `Row${i}`, count: 1, size: 10 }));
  writeSnapshot(after, rows);
  const summary = diff(before, after, '--top', '7');
  assert.equal(summary.topSelfSizeGrowth.length, 7, '--top controls the display list only');
  assert.equal(summary.jsHeapGrowth.countDelta, 30, 'the totals ignore --top');
});

test('detached DOM is counted from the detachedness field, not from the name', () => {
  const dir = tmpdir();
  const before = path.join(dir, 'a.heapsnapshot');
  const after = path.join(dir, 'b.heapsnapshot');
  writeSnapshot(before, [{ type: 'object', name: 'HTMLDivElement', count: 2, size: 32, detached: false }]);
  writeSnapshot(after, [
    { type: 'object', name: 'HTMLDivElement', count: 2, size: 32, detached: false },
    { type: 'object', name: 'HTMLDivElement', count: 5, size: 32, detached: true },
  ]);
  const summary = diff(before, after);
  assert.equal(summary.detachedDom.before.count, 0);
  assert.equal(summary.detachedDom.after.count, 5);
});

test('a missing file fails loudly instead of reporting an empty diff', () => {
  const dir = tmpdir();
  const before = path.join(dir, 'a.heapsnapshot');
  writeSnapshot(before, [{ type: 'object', name: 'S', count: 1, size: 10 }]);
  assert.throws(
    () => execFileSync(process.execPath, [script, before, path.join(dir, 'nope.heapsnapshot')], { encoding: 'utf8', stdio: 'pipe' }),
    /ENOENT|no such file/i
  );
});

test('usage is rejected with exit code 2 rather than a partial summary', () => {
  for (const argv of [[], ['only-one.heapsnapshot'], ['a', 'b', 'c']]) {
    let status = 0;
    try {
      execFileSync(process.execPath, [script, ...argv], { encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      status = error.status;
    }
    assert.equal(status, 2, `argv ${JSON.stringify(argv)} must be a usage error`);
  }
});
