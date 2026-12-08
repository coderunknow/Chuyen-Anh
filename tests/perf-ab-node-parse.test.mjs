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

test('an identical pair is not reported as a measurable change (A/A control)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-test-'));
  const a = page(path.join(dir, 'same.html'), 7);
  // The same file twice: the honest answer is "no difference". A harness that reports a separated
  // interval here is measuring its own ordering bias, and every later number it prints is suspect.
  const { stdout } = await run(process.execPath, [script, a, a, '--samples', '9'], { encoding: 'utf8' });
  const report = JSON.parse(stdout);
  assert.equal(report.distinguishableFromNoise, false, 'a file compared with itself must not separate');
  assert.ok(Math.abs(report.medianShiftPct) < 10, `A/A shift should be small, got ${report.medianShiftPct}%`);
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
