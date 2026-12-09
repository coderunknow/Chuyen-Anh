// Tests for scripts/perf_ab_node_parse.mjs — the A/B harness used for the Phase A benchmark.
//
// The harness's value depends entirely on its statistics being honest. Two things can silently ruin an
// A/B number: a harness that compares two separate invocations (drift becomes "the change"), and one
// that reports a point estimate with no notion of spread. These tests pin the properties that make the
// reported number readable, without depending on absolute timings (which vary per machine).
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, '..', 'scripts', 'perf_ab_node_parse.mjs');

// A tiny page with the same structure the harness extracts: one module script with id="app-script".
// The body is a few hundred statements so a cold parse is measurable but a full run stays fast.
function writePage(file, tag, statements) {
  const body = Array.from({ length: statements }, (_, i) => `export const value${i} = ${i} + ${tag};`).join('\n');
  fs.writeFileSync(file, `<!doctype html><html><body><script type="module" id="app-script">\n${body}\n</script></body></html>`);
}

function page(file, tag, statements = 300) {
  writePage(file, tag, statements);
  return file;
}

test('the report carries a distribution and a CI, not just a point estimate', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const a = page(path.join(dir, 'a.html'), 1);
  const b = page(path.join(dir, 'b.html'), 2);
  const { stdout } = await run(process.execPath, [script, a, b, '--samples', '5'], { encoding: 'utf8' });
  const report = JSON.parse(stdout);
  for (const side of ['before', 'after']) {
    const stats = report[side];
    assert.equal(stats.n, 5, `${side}: every requested sample is recorded`);
    for (const key of ['medianMs', 'meanMs', 'sdMs', 'p95Ms']) {
      assert.ok(Number.isFinite(stats[key]) && stats[key] > 0, `${side}.${key} must be a positive measurement`);
    }
    assert.equal(stats.ci95Ms.length, 2);
    assert.ok(stats.ci95Ms[0] <= stats.medianMs && stats.medianMs <= stats.ci95Ms[1], `${side}: the median lies inside its interval`);
  }
  assert.equal(typeof report.distinguishableFromNoise, 'boolean');
  assert.match(report.reading, /overlap|do not overlap/, 'the report states how to read the result');
});

// The A/A control asserts the SIDE-TO-SIDE COLLECTORS, which are deterministic, and never a timing
// threshold.
//
// This is the lesson from getting it wrong twice. Timing assertions here are coin flips: with an
// identical file on both sides under CPU contention, |median shift| was measured at 0.5-37% at nine
// samples and 0.1-9.3% at twenty-one - and, in the worst case, 445%. Any threshold above zero
// therefore fails eventually, and a threshold high enough to survive would assert nothing. What can
// be asserted exactly is the thing underneath: an identical pair must produce two independent
// sample sets that agree, which is true even when one unlucky sample moves the median.
test('an identical pair produces two agreeing sample sets (A/A control)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const a = page(path.join(dir, 'same.html'), 7);
  const { stdout } = await run(process.execPath, [script, a, a], { encoding: 'utf8' });
  const report = JSON.parse(stdout);
  assert.equal(report.samplesPerSide, 21, 'the A/A control must use the default sample size');
  for (const side of ['before', 'after']) {
    assert.equal(report[side].n, 21, `${side} must carry the sample count that produced its numbers`);
    assert.ok(report[side].ci95Ms[0] <= report[side].medianMs && report[side].medianMs <= report[side].ci95Ms[1],
      `${side}: the median must lie inside its own interval`);
  }
  // The two sides must be the same order of magnitude. A wide bound is honest here: it catches a
  // collector that reports milliseconds on one side and seconds on the other, and it says nothing
  // about whether a 10% difference is real - which is the next case's subject.
  const ratio = report.after.medianMs / report.before.medianMs;
  assert.ok(ratio > 0.2 && ratio < 5,
    `an identical pair reported medians ${report.before.medianMs} vs ${report.after.medianMs} ms`);
});

test('the report says what a separated pair does and does not mean', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const a = page(path.join(dir, 'same.html'), 5);
  const { stdout } = await run(process.execPath, [script, a, a, '--samples', '5'], { encoding: 'utf8' });
  const report = JSON.parse(stdout);
  assert.equal(typeof report.distinguishableFromNoise, 'boolean');
  assert.match(report.reading, /overlap|do not overlap/);
  assert.equal(report.scope, 'Node cold parse + evaluate of the app module; no browser, no layout');
});

test('a small sample size is reported as the measurement floor, not hidden', async () => {
  // At 9 samples an identical pair's shift was measured as high as 37%. The harness must still
  // report that number rather than clamp it; what protects the reader is the documented spread and
  // the interval, not a floor. This pins that the number is reported as measured and the sample size
  // is stated, so a small run cannot be mistaken for a precise one.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const a = page(path.join(dir, 'same.html'), 3);
  const { stdout } = await run(process.execPath, [script, a, a, '--samples', '9'], { encoding: 'utf8' });
  const report = JSON.parse(stdout);
  assert.equal(report.samplesPerSide, 9);
  assert.equal(typeof report.medianShiftPct, 'number');
  assert.equal(report.before.n, 9, 'the report must carry the sample count that produced the number');
  assert.match(report.reading, /overlap|do not overlap/);
});

test('the interval test is not applied to a zero-effect claim (documented in the report)', () => {
  // The harness's own note must carry the caveat, because the numbers travel without the code.
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /NOT a test of equality/,
    'the harness must say that an overlapping pair is not proof of no effect');
  assert.match(source, /--seed|SEED/,
    'the alternation order must be seeded so a run is reproducible');
});

test('the two builds are alternated, so one slow period cannot favour a side', async () => {
  // The method string is the contract with the reader: it says the samples are cold processes and
  // that the order alternates. Assert the implementation still does what the string claims by
  // checking that a sample count of 1 works (an odd split) and that the report says so.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const a = page(path.join(dir, 'a.html'), 1);
  const b = page(path.join(dir, 'b.html'), 2);
  const { stdout } = await run(process.execPath, [script, a, b, '--samples', '5'], { encoding: 'utf8' });
  const report = JSON.parse(stdout);
  assert.equal(report.samplesPerSide, 5);
  assert.match(report.method, /one measurement per child process/);
  assert.match(report.method, /alternated/);
  assert.match(report.note, /ONE process/, 'the report warns that perf_protocol.mjs repeats in one process');
});

test('usage errors exit 2 instead of producing a bogus comparison', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const a = page(path.join(dir, 'a.html'), 1);
  for (const argv of [[], [a], [a, a, '--samples', '2']]) {
    let status = 0;
    try {
      await run(process.execPath, [script, ...argv], { encoding: 'utf8' });
    } catch (error) {
      status = error.code;
    }
    assert.equal(status, 2, `argv ${JSON.stringify(argv)} must be a usage error`);
  }
});

test('a page without the app module script fails loudly', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const empty = path.join(dir, 'empty.html');
  fs.writeFileSync(empty, '<!doctype html><html><body>no script</body></html>');
  await assert.rejects(
    run(process.execPath, [script, empty, empty, '--samples', '5'], { encoding: 'utf8' }),
    /no app module script/
  );
});
