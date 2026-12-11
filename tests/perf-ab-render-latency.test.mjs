// Unit tests for the rendered-latency A/B harness.
//
// These pin the summary rules that turn six noisy measurements into one claim, plus the two failure
// modes this harness was built after: a flag passed as `--index=PATH` that the child silently ignores
// (measuring one build twice and reporting "no change"), and a shift called real when it is smaller
// than the run-to-run spread of the side it was measured on.

import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const harness = await import(pathToFileURL(path.join(here, '..', 'scripts', 'perf_ab_render_latency.mjs')).href);
const { childArguments, stats, roundOrder, verdict, compareSides } = harness;

test('the child receives space-separated flags, because it reads args[i+1]', () => {
  const argv = childArguments('/tmp/base.html', 10);
  assert.equal(argv[1], '--index');
  assert.equal(argv[2], '/tmp/base.html');
  assert.equal(argv[3], '--runs');
  assert.equal(argv[4], '10', 'runs must be a string argument, not a number the child re-parses');
  assert.ok(!argv.some(argument => argument.includes('=')),
    'an `--flag=value` token is not recognised by the protocol and silently falls back to index.html');
});

test('stats report the median and the worst single-round deviation from it', () => {
  const s = stats([100, 104, 96]);
  assert.equal(s.n, 3);
  assert.equal(s.median, 100);
  assert.equal(s.min, 96);
  assert.equal(s.max, 104);
  assert.equal(s.spreadPct, 4, 'the noisier tail (4 above, 4 below) sets the noise floor');
  const skewed = stats([100, 100, 130]);
  assert.equal(skewed.median, 100);
  assert.equal(skewed.spreadPct, 30, 'one outlier round must widen the band, not hide');
  const empty = stats([]);
  assert.equal(empty.n, 0);
  assert.equal(empty.median, null, 'a side with no samples cannot produce a median');
  assert.equal(stats([0, 0, 0]).spreadPct, 0, 'a zero median cannot divide');
});

test('rounds alternate which side is measured first', () => {
  assert.deepEqual(roundOrder(4), [['before', 'after'], ['after', 'before'], ['before', 'after'], ['after', 'before']]);
  assert.equal(roundOrder(3).flat().filter(side => side === 'before').length, 3);
  assert.equal(roundOrder(1)[0][0], 'before', 'the baseline is measured first, so a later slowdown is not blamed on the candidate');
});

test('a shift is only measurable when it clears the noise of BOTH sides', () => {
  assert.equal(verdict(-30, 5, 4).distinguishableFromNoise, true);
  assert.equal(verdict(-4, 5, 4).distinguishableFromNoise, false, 'a 4% shift with 5% spread is the machine');
  assert.equal(verdict(9, 2, 10).distinguishableFromNoise, false, 'the noisier side sets the bar');
  assert.equal(verdict(-30, 5, 4).noisePct, 5);
});

test('a side with fewer than two rounds produces no shift claim', () => {
  // One sample per side has a spread of zero by construction, so every difference — including pure
  // noise — would clear the bar. The guard refuses the claim instead.
  const thin = compareSides([120], [90]);
  assert.equal(thin.insufficientRounds, true);
  assert.equal(thin.medianShiftPct, undefined);
  assert.equal(thin.distinguishableFromNoise, undefined);
  const NaNs = compareSides([Number.NaN, 100], [Number.NaN, Number.NaN]);
  assert.equal(NaNs.insufficientRounds, true, 'a failed round contributes no sample, it is not a zero');
  const ok = compareSides([100, 104, 96], [70, 72, 68]);
  assert.equal(ok.medianShiftPct, -30);
  assert.equal(ok.distinguishableFromNoise, true);
  const noisy = compareSides([100, 104, 96], [101, 92, 108]);
  assert.equal(noisy.distinguishableFromNoise, false, 'a shift smaller than the spread is the machine');
});
