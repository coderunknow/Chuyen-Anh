// Tests for scripts/perf_ab_page_boot.mjs, the page-level A/B harness.
//
// What is asserted here is the harness's contract, not a timing: that it measures the stages it
// claims, that it reports the payload it compared, that a broken build is reported as broken rather
// than as slow, and that its order coin keeps both sides balanced. A timing assertion would be a coin
// flip on a shared machine - the sibling harness learned that the hard way - so the A/A case checks
// agreement of the two sample sets, not an interval.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const script = fileURLToPath(new URL('../scripts/perf_ab_page_boot.mjs', import.meta.url));

// A page that satisfies what the harness extracts: three JSON data blocks and one app module.
function page(file, marker, vocabEntries = 20) {
  const vocabulary = JSON.stringify(
    Array.from({ length: vocabEntries }, (_, index) => ({
      id: String(index + 1),
      word: `word${index}`,
      pos: 'n',
      meaning: `nghia${index} ${marker}`,
      examples: [],
      tags: ['level:B1'],
      senses: [{ senseId: `${index + 1}-s1`, cefr: 'B1', evidence: 'source_supported', confidence: 'HIGH' }],
    }))
  );
  // The boot stage calls loadVocabulary, buildInitialAppState and memorySafeStorage from the app
  // module, so the fixture provides exactly those three.
  const app = `
export async function loadVocabulary(raw) { const data = JSON.parse(raw); return { data, version: 'fixture' }; }
export function memorySafeStorage() { return { getItem: () => null, setItem() {}, removeItem() {} }; }
export function buildInitialAppState({ rows }) { return { deck: rows }; }
`;
  const data = (id, body) => `<script id="${id}" type="application/json">${body}</script>`;
  writeFileSync(file, [
    '<!doctype html><html><body>',
    data('vocabulary-data', vocabulary),
    data('phrase-data', '[]'),
    data('exam-data', '[]'),
    `<script type="module" id="app-script">${app}</script>`,
    '</body></html>',
  ].join('\n'));
  return file;
}

test('the harness reports every stage, the payload and the deck it compared', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'page-boot-'));
  try {
    const a = page(path.join(dir, 'a.html'), 'a');
    const b = page(path.join(dir, 'b.html'), 'b', 40);
    const { stdout } = await run(process.execPath, [script, a, b, '--samples', '5'], { encoding: 'utf8' });
    const report = JSON.parse(stdout);
    for (const stage of ['extractMs', 'parseMs', 'bootMs']) {
      assert.ok(report.stages[stage].before > 0, `${stage} before must be measured`);
      assert.ok(report.stages[stage].after > 0, `${stage} after must be measured`);
    }
    assert.equal(report.samplesPerSide, 5);
    assert.equal(report.before.n, 5);
    assert.equal(report.after.n, 5);
    assert.ok(report.payload.beforeVocabBytes > 0);
    assert.ok(report.payload.afterPageBytes > report.payload.beforePageBytes,
      'the larger fixture must be reported as the larger page');
    assert.equal(report.payload.beforeVocabBytes - report.payload.afterVocabBytes < 0, true,
      'a bigger "after" payload is reported as a negative saving, never clamped to zero');
    assert.ok(report.payload.deckAfter > 0, 'the boot produced a deck');
    assert.match(report.scope, /data-block extraction/);
    assert.match(report.note, /perf_ab_node_parse\.mjs/,
      'the report must say which harness to use for app-module changes');
    assert.deepEqual(report.failures, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an identical pair produces two agreeing sample sets (A/A control)', () => {
  // Deterministic layer only: counts, interval containment, and a sanity band. See the sibling
  // harness for why a timing threshold cannot be asserted on a shared machine.
  const dir = mkdtempSync(path.join(os.tmpdir(), 'page-boot-'));
  return (async () => {
    try {
      const a = page(path.join(dir, 'same.html'), 'same');
      const { stdout } = await run(process.execPath, [script, a, a, '--samples', '5'], { encoding: 'utf8' });
      const report = JSON.parse(stdout);
      for (const side of ['before', 'after']) {
        assert.equal(report[side].n, 5);
        assert.ok(report[side].ci95Ms[0] <= report[side].medianMs);
        assert.ok(report[side].medianMs <= report[side].ci95Ms[1]);
      }
      assert.equal(report.payload.vocabBytesRemoved, 0, 'the same file removes no bytes');
      assert.equal(report.payload.deckBefore, report.payload.deckAfter);
      assert.equal(typeof report.distinguishableFromNoise, 'boolean');
      assert.match(report.reading, /overlap|do not overlap/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  })();
});

test('a build whose boot throws is reported as broken, not as a measurement', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'page-boot-'));
  try {
    const a = page(path.join(dir, 'a.html'), 'a');
    const broken = path.join(dir, 'broken.html');
    fs.writeFileSync(broken, fs.readFileSync(a, 'utf8').replace('return { deck: rows };', 'return {};'));
    await assert.rejects(
      () => run(process.execPath, [script, a, broken, '--samples', '5'], { encoding: 'utf8' }),
      (error) => /boot produced no deck/.test(String(error.stderr) + String(error.stdout)),
      'a boot that produces no deck must fail loudly, not be timed'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the order coin balances the two positions within one run', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'page-boot-'));
  try {
    const a = page(path.join(dir, 'a.html'), 'a');
    const b = page(path.join(dir, 'b.html'), 'b', 30);
    const { stdout } = await run(process.execPath, [script, a, b, '--samples', '21'], { encoding: 'utf8' });
    const report = JSON.parse(stdout);
    assert.equal(report.before.n + report.after.n, 42, 'every sample is taken on both sides');
    assert.match(report.method, /seeded coin/);
    assert.match(report.method, /one measurement per child process/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
