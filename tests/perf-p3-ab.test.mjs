// Regression coverage for scripts/perf_p3_ab.mjs, the harness behind
// docs/perf/P3_AB_2026-12-26.json. The failure modes pinned here are the ones review
// found in the first version of this harness: a missing --out value silently
// succeeding, parity checked only on the final pair, effects computed from
// independent arm medians instead of paired deltas, and a fixture whose day buckets
// moved with the host timezone. The CLI cases spawn the real script; the host-zone
// case runs it under a foreign TZ and requires the pinned zone in the report anyway.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const script = path.join(root, 'scripts', 'perf_p3_ab.mjs');
const { parseArgs, runPaired, computeRepeatability, descriptiveStats, repeatabilityMethodNote } = await import(pathToFileURL(script).href);

const medianOf = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

function runCli(args, env = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 240000,
    env: { ...process.env, ...env },
  });
}

// --- CLI parsing ---------------------------------------------------------------

test('parseArgs defaults and explicit forms', () => {
  assert.deepEqual(parseArgs([]), { out: null, samples: 31, runs: 2, worker: false });
  assert.deepEqual(
    parseArgs(['--out', 'x.json', '--samples', '3', '--runs', '1']),
    { out: 'x.json', samples: 3, runs: 1, worker: false },
  );
  assert.deepEqual(
    parseArgs(['--out=x.json', '--samples=5']),
    { out: 'x.json', samples: 5, runs: 2, worker: false },
  );
  assert.deepEqual(
    parseArgs(['--worker', '--samples', '3']),
    { out: null, samples: 3, runs: 2, worker: true },
    '--worker is the internal one-pass mode the parent spawns per run',
  );
  assert.throws(
    () => parseArgs(['--worker', '--out', 'x.json']),
    /cannot be combined with --out/,
    'worker output goes to stdout for the parent to aggregate, never to a file',
  );
});

test('descriptiveStats summaries carry no confidence interval (small-n phases stay descriptive)', () => {
  const summary = descriptiveStats([30, 10, 20]);
  assert.deepEqual(summary, { n: 3, medianMs: 20, meanMs: 20, minMs: 10, maxMs: 30 });
  assert.ok(!('ci95Ms' in summary), 'no normal-approximation interval is published for phase timings');
});

test('parseArgs refuses a missing value, an option token as a value, and malformed values', () => {
  assert.throws(() => parseArgs(['--out']), /--out requires a value/);
  assert.throws(() => parseArgs(['--out', '--samples', '3']), /--out requires a value/);
  assert.throws(() => parseArgs(['--out=']), /non-empty/);
  assert.throws(() => parseArgs(['--samples']), /--samples requires a value/);
  assert.throws(() => parseArgs(['--samples', '0']), /positive integer/);
  assert.throws(() => parseArgs(['--samples', 'abc']), /positive integer/);
  assert.throws(() => parseArgs(['--samples', '3.5']), /positive integer/);
  assert.throws(() => parseArgs(['--runs', '-1']), /--runs requires a value/);
  assert.throws(() => parseArgs(['--bogus']), /unknown option/);
  assert.throws(() => parseArgs(['positional']), /unexpected argument/);
});

// --- Paired collection: order, per-pair parity, paired statistics ---------------

test('runPaired alternates order and summarizes the paired deltas, not the arm medians', () => {
  let clock = 0;
  const aDurations = [10, 10, 10, 100];
  const bDurations = [11, 9, 12, 20];
  let ai = 0;
  let bi = 0;
  const result = runPaired({
    name: 'synthetic',
    now: () => clock,
    a: () => { clock += aDurations[ai]; ai += 1; return 'same'; },
    b: () => { clock += bDurations[bi]; bi += 1; return 'same'; },
    parity: (x, y) => x === y,
    samples: 4,
    warmup: 0,
  });
  assert.deepEqual(result.orders, ['AB', 'BA', 'AB', 'BA'], 'order alternates per pair');
  assert.equal(result.parityChecks, 4, 'parity was checked on every pair');
  assert.deepEqual(result.aSamplesMs, [10, 10, 10, 100]);
  assert.deepEqual(result.bSamplesMs, [11, 9, 12, 20]);
  assert.deepEqual(result.pairedDeltasMs, [1, -1, 2, -80]);
  // Median of the paired deltas is ( -1 + 1 ) / 2 = 0. Subtracting the arm medians
  // instead would report 11.5 - 10 = 1.5: a different effect, and the wrong one here.
  assert.equal(result.pairedMedianDeltaMs, 0);
  assert.notEqual(result.pairedMedianDeltaMs, medianOf(result.bSamplesMs) - medianOf(result.aSamplesMs));
  assert.equal(result.bFasterPairs, 2, 'deltas -1 and -80 are B-faster pairs');
  assert.equal(result.bSlowerPairs, 2);
});

test('runPaired fails on an early parity mismatch even when the final pair matches', () => {
  let bCalls = 0;
  assert.throws(
    () => runPaired({
      name: 'synthetic-mismatch',
      a: () => 'ok',
      // Warm-up is call 1; sample 2 is call 4. Only that pair disagrees.
      b: () => { bCalls += 1; return bCalls === 4 ? 'different' : 'ok'; },
      parity: (x, y) => x === y,
      samples: 5,
      warmup: 1,
    }),
    /parity mismatch at sample 2/,
  );
});

// --- Cross-run repeatability -----------------------------------------------------

test('computeRepeatability derives its bound from the run records it is given', () => {
  const run = (a, b, paired) => ({ results: [{ item: 'x', a: { medianMs: a }, b: { medianMs: b }, pairedMedianDeltaMs: paired }] });
  const repeatability = computeRepeatability([run(10, 20, -5), run(10.4, 19.8, -4.6)]);
  assert.equal(repeatability.runs, 2);
  assert.ok(Math.abs(repeatability.comparisons[0].maxAbsDeltaAMs - 0.4) < 1e-9);
  assert.ok(Math.abs(repeatability.maxAbsMedianDeltaMs - 0.4) < 1e-9);
  assert.equal(computeRepeatability([run(10, 20, -5)]), null, 'one run has no repeatability record');
  // The method string must agree with that contract: a one-run report must
  // not claim a cross-run record that is absent, and a multi-run report must
  // describe the record it carries.
  assert.match(repeatabilityMethodNote(1), /unavailable/, 'single-run method states repeatability is unavailable');
  assert.match(repeatabilityMethodNote(1), /repeatability is null/);
  assert.match(repeatabilityMethodNote(2), /compares the independent runs/, 'multi-run method describes the record');
  assert.doesNotMatch(repeatabilityMethodNote(1), /compares the independent runs/);
});

// --- End-to-end CLI ----------------------------------------------------------------

test('the CLI writes a v3 report under a foreign host timezone, with recalculable paired statistics', { timeout: 240000 }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'p3ab-'));
  const out = path.join(dir, 'out.json');
  const child = runCli(['--samples', '3', '--runs', '1', '--out', out], { TZ: 'America/New_York' });
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /wrote /);
  assert.ok(existsSync(out), 'the requested artifact exists');

  const report = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(report.schema, 'p3-ab-v3');
  assert.match(report.processIsolation, /fresh child Node process per run/, 'runs are process-isolated, not same-process batches');
  assert.equal(typeof report.runs[0].environment.pid, 'number', 'the run records the worker pid that produced it');
  assert.equal(report.timezone.forced, 'Asia/Ho_Chi_Minh');
  assert.equal(report.timezone.offsetMinutesAtNow, 420, 'the pin overrode the host zone');
  assert.equal(report.runs.length, 1);

  const run = report.runs[0];
  const items = run.results.map(r => r.item);
  for (const expected of [
    '26-xp-aggregation',
    '24-signals-memoization',
    '28-dashboard-activity-warm-hit',
    '21-mock-pool-retention-repeated-composition',
  ]) {
    assert.ok(items.includes(expected), `missing ${expected}`);
  }
  assert.equal(items.filter(i => i.startsWith('28-dashboard-activity-e2e-')).length, 4, 'four amortized scenarios');

  for (const result of run.results) {
    assert.equal(result.parity, 'equal', result.item);
    assert.equal(result.parityChecks, 3, `${result.item}: parity checked per pair`);
    assert.equal(result.pairedDeltasMs.length, 3, `${result.item}: raw deltas retained`);
    assert.deepEqual(result.orders, ['AB', 'BA', 'AB'], `${result.item}: alternating order`);
    const recomputedMedian = medianOf(result.pairedDeltasMs);
    assert.ok(
      Math.abs(recomputedMedian - result.pairedMedianDeltaMs) <= 0.011,
      `${result.item}: reported paired median ${result.pairedMedianDeltaMs} recalculates to ${recomputedMedian}`,
    );
    assert.equal(
      result.bFasterPairs,
      result.pairedDeltasMs.filter(d => d < 0).length,
      `${result.item}: faster-pair count recalculates`,
    );
  }

  const row24 = run.checks.row24Invalidation;
  assert.ok(Number.isFinite(row24.validUntil));
  for (const [name, value] of Object.entries(row24)) {
    if (name !== 'validUntil') assert.equal(value, true, `row24 check ${name}`);
  }

  const row28 = run.sections.row28Amortization;
  assert.equal(row28.indexBuildMs.n, 3, 'index build is a distribution, not one sample');
  assert.ok(!('ci95Ms' in row28.indexBuildMs), 'phase timings are descriptive-only (no small-n interval)');
  assert.ok(Number.isInteger(row28.breakEvenReads) && row28.breakEvenReads >= 1, 'break-even reads reported');

  const row21 = run.sections.row21Decomposition;
  assert.ok(row21.papers >= 100, 'row 21 decomposition ran on the shipped archive');
  // Explicit phase boundaries: payload load is timed separately from question/key
  // parsing, and neither is presented as a browser cold-entry estimate.
  assert.equal(row21.payloadLoadMs.n, 5, 'payload load (read+extract+JSON+expand) is its own phase');
  assert.equal(row21.questionKeyParseMs.n, 5, 'question/key parsing is named for what it excludes');
  assert.equal(row21.payloadAndQuestionKeyParseMs.n, 3, 'combined load+parse measured end-to-end');
  assert.equal(row21.reparseLifecycleMs.n, 3);
  assert.ok(!('archiveParseMs' in row21), 'the old ambiguous archiveParseMs field is gone');
  for (const field of ['payloadLoadMs', 'questionKeyParseMs', 'payloadAndQuestionKeyParseMs', 'poolBuildFromParsedMs', 'reparseLifecycleMs']) {
    assert.ok(!('ci95Ms' in row21[field]), `${field} is descriptive-only (no small-n ci95)`);
  }
  assert.ok(
    !Object.keys(row21).some(key => /heap/i.test(key)),
    'no heap metric is published (an uncontrolled heapUsed delta is not a bound on retained data)',
  );

  assert.match(report.notMeasuredInNode[0].reason, /not reproducible/, 'row 25 evidence is downgraded in the artifact itself');
});

test('the CLI exits non-zero and writes nothing when --out has no value', { timeout: 60000 }, () => {
  const missing = runCli(['--out']);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--out requires a value/);

  const optionAsValue = runCli(['--out', '--samples', '3']);
  assert.equal(optionAsValue.status, 2);
  assert.match(optionAsValue.stderr, /--out requires a value/);

  const badSamples = runCli(['--samples', 'abc']);
  assert.equal(badSamples.status, 2);
});

test('each claimed run executes in a fresh child process (distinct pids, repeatability from independent runs)', { timeout: 420000 }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'p3ab-iso-'));
  const out = path.join(dir, 'out.json');
  const child = runCli(['--samples', '1', '--runs', '2', '--out', out]);
  assert.equal(child.status, 0, child.stderr);
  const report = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(report.runs.length, 2);
  const pids = report.runs.map(r => r.environment.pid);
  assert.equal(new Set(pids).size, 2, `runs executed in distinct processes (pids ${pids.join(', ')})`);
  assert.ok(report.repeatability, 'repeatability is derived from the independent runs');
  assert.equal(report.repeatability.runs, 2);
  assert.ok(report.repeatability.comparisons.length >= 8, 'repeatability covers the paired items');
  assert.match(report.method, /compares the independent runs/, 'method describes the record the report carries');
});

test('a single-run report says repeatability is unavailable instead of claiming a record', { timeout: 240000 }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'p3ab-one-'));
  const out = path.join(dir, 'out.json');
  const child = runCli(['--samples', '1', '--runs', '1', '--out', out]);
  assert.equal(child.status, 0, child.stderr);
  const report = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(report.runs.length, 1);
  assert.equal(report.repeatability, null, 'one run has no cross-run record');
  assert.match(report.method, /Repeatability: unavailable/, 'method matches the absent record');
  assert.doesNotMatch(report.method, /compares the independent runs/);
});

test('the CLI exits non-zero when the artifact cannot be written', { timeout: 240000 }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'p3ab-'));
  const out = path.join(dir, 'no-such-directory', 'out.json');
  const child = runCli(['--samples', '1', '--runs', '1', '--out', out]);
  assert.notEqual(child.status, 0, 'an unwritable --out is a failure, not a report run');
  assert.ok(!existsSync(out));
});
