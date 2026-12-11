// Unit tests for the rendered-latency A/B harness.
//
// These pin the summary rules that turn six noisy measurements into one claim, plus the two failure
// modes this harness was built after: a flag passed as `--index=PATH` that the child silently ignores
// (measuring one build twice and reporting "no change"), and a shift called real when it is smaller
// than the run-to-run spread of the side it was measured on.

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const harness = await import(pathToFileURL(path.join(here, '..', 'scripts', 'perf_ab_render_latency.mjs')).href);
const { childArguments, stats, roundOrder, verdict, compareSides, createRoundCollector, usableSeries } = harness;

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

test('an even number of rounds averages the middle pair, like the protocol it measures', () => {
  // Four rounds is the normal case here, so this is not an edge: taking the upper middle value
  // instead biases every reported median toward whichever tail is longer.
  assert.equal(stats([11, 13, 12, 12]).median, 12);
  assert.equal(stats([1, 2, 3, 4]).median, 2.5);
  assert.equal(stats([1, 2, 3]).median, 2, 'an odd count still takes the middle value');
  const child = readFileSync(path.join(here, '..', 'scripts', 'perf_interaction_latency.mjs'), 'utf8');
  assert.match(child, /const median = xs\.length % 2 \? xs\[mid\] : \(xs\[mid - 1\] \+ xs\[mid\]\) \/ 2;/,
    'the harness must not define the median differently from the protocol it is measuring');
});

test('a round is only counted when both sides reported, and a lost round cannot leak', () => {
  const collector = createRoundCollector();
  collector.stage('interface switch [rendered]', 'before', 200);
  // The after side died this round: committing would add a third before-value against two after-values
  // and the two medians would then describe different moments on the machine.
  assert.equal(collector.commit(['before', 'after']), false);
  assert.equal(collector.roundsCompleted, 0);
  assert.deepEqual(collector.samples.get('interface switch [rendered]').before, []);
  collector.stage('interface switch [rendered]', 'before', 210);
  collector.stage('interface switch [rendered]', 'after', 90);
  assert.equal(collector.commit(['before', 'after']), true);
  assert.deepEqual(collector.samples.get('interface switch [rendered]').before, [210],
    'the discarded round staged before it must not arrive in the next commit');
  assert.deepEqual(collector.samples.get('interface switch [rendered]').after, [90]);
  // The round counts, but one series a side never mentioned is a declared miss, not a zero.
  collector.stage('search keystroke [rendered]', 'before', 100);
  collector.stage('search keystroke [rendered]', 'after', 104);
  collector.stage('exam search [rendered]', 'before', 50);
  assert.equal(collector.commit(['before', 'after']), true);
  assert.deepEqual(collector.samples.get('search keystroke [rendered]').before, [100]);
  assert.deepEqual(collector.samples.get('exam search [rendered]').after, [Number.NaN]);
  assert.deepEqual(collector.samples.get('exam search [rendered]').before, [50]);
});

test('the comparable-series guard does not count a NaN toward the minimum', () => {
  assert.equal(usableSeries({ before: [1, 2], after: [3, 4] }), true);
  assert.equal(usableSeries({ before: [1, Number.NaN], after: [3, 4] }), false,
    'one finite value cannot separate a shift from noise, whatever the array length says');
  assert.equal(usableSeries({ before: [1, 2, 3], after: [3] }), false);
  assert.equal(usableSeries({ before: [1, 2, Number.NaN], after: [3, 4, 5] }), true,
    'a lost round does not invalidate the rounds that reported');
});
