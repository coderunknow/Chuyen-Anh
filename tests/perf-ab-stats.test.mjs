// Tests for scripts/ab-stats.mjs -- the statistics shared by the A/B benchmark harnesses.
//
// Four harnesses used to carry their own copy of this code, and the same two defects were in
// every copy:
//
//   1. The interval was labelled "ci95" but computed as ONE STANDARD ERROR of the median
//      (1.2533 * sd / sqrt(n), a ~68% band). A two-sided 95% interval needs the additional
//      1.96 factor. Reporting the narrower band as a 95% interval made small shifts look
//      "separated from noise" when the real 95% intervals overlap -- so the headline could
//      claim a measurable change that the stated confidence level does not support.
//   2. The median of an EVEN sample count was the upper of the two middle values, so [1,2,8,9]
//      reported 8 instead of 5. The headline shift is computed from the median.
//
// The fix is one module with one copy of each rule. These tests pin the rules against THAT
// module, so a future copy that drifts from it is a test failure rather than a wrong number in
// a published artifact.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(here, '..', 'scripts', 'ab-stats.mjs')).href;
const { stats, median, separated } = await import(url);

// The normal quantile for a two-sided 95% interval.
const Z95 = 1.959963984540054;
// The factor that turns the sample standard deviation into the standard deviation of the median.
const MEDIAN_FACTOR = 1.2533;

test('the median of an odd sample is its middle value', () => {
  assert.equal(median([3, 1, 2]), 2);
});

test('the median of an even sample is the mean of the two middle values', () => {
  // The upper-of-the-two error reports 8 here; the correct median is 5.
  assert.equal(median([1, 2, 8, 9]), 5);
  assert.equal(median([9, 8, 2, 1]), 5, 'the order of the input does not matter');
});

test('the reported interval is a two-sided 95% interval, not one standard error', () => {
  // A sample with a known spread: the half-width must be 1.96 * 1.2533 * sd / sqrt(n), which
  // is ~1.96x the width a one-standard-error band would give.
  const values = Array.from({ length: 21 }, (_, i) => 50 + (i % 5) * 0.4);
  const report = stats(values);
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1));
  const expectedHalfWidth = (Z95 * MEDIAN_FACTOR * sd) / Math.sqrt(values.length);
  const actualHalfWidth = (report.ci95Ms[1] - report.ci95Ms[0]) / 2;
  assert.ok(Math.abs(actualHalfWidth - expectedHalfWidth) < 0.02,
    `the half-width is ${actualHalfWidth}, expected about ${expectedHalfWidth}`);
  // A one-standard-error band would be about 1.96x narrower; the two must not be confusable.
  const oneStandardError = (MEDIAN_FACTOR * sd) / Math.sqrt(values.length);
  assert.ok(actualHalfWidth > oneStandardError * 1.8,
    'the interval is wider than a one-standard-error band');
});

test('the case CodeRabbit reported is not called measurable: 100 vs 100.7 overlaps at 95%', () => {
  // n = 21, sample sd = 1 exactly, medians 100 and 100.7. The one-standard-error bands are
  // disjoint ([99.727, 100.273] vs [100.427, 100.973]), so the old formula reported
  // "distinguishable from noise"; the real 95% intervals overlap
  // ([99.464, 100.536] vs [100.164, 101.236]), so the shift is NOT separated at 95%.
  const spread = [98.1682479506, 98.553879961, 98.7466959662, 98.9395119714, 99.1323279766,
    99.3251439818, 99.517959987, 99.7107759922, 99.9035919974, 100.0, 100.0, 100.0,
    100.0964080026, 100.2892240078, 100.482040013, 100.6748560182, 100.8676720234,
    101.0604880286, 101.2533040338, 101.5425280416, 101.928160052];
  const shifted = spread.map(value => value + 0.7);
  const before = stats(spread);
  const after = stats(shifted);
  assert.equal(before.medianMs, 100);
  assert.equal(after.medianMs, 100.7);
  // The one-standard-error bands really are disjoint, so this case is exactly the one the old
  // formula got wrong. That band is NARROWER than ci95, so its upper edge on the "before" side
  // is below the "after" side's lower edge.
  const oneStandardError = (1.2533 * before.sdMs) / Math.sqrt(before.n);
  assert.ok(before.medianMs + oneStandardError < after.medianMs - oneStandardError,
    'the one-standard-error bands would have been disjoint');
  assert.equal(separated(before, after), false,
    'a 0.7% shift must not be reported as separated from noise');
});

test('a shift that is large against the spread is reported as separated', () => {
  const before = stats(Array.from({ length: 21 }, (_, i) => 50 + ((i % 5) - 2) * 0.22));
  const after = stats(Array.from({ length: 21 }, (_, i) => 15 + ((i % 5) - 2) * 0.22));
  assert.equal(separated(before, after), true,
    'a shift far larger than the spread is separated from noise');
});

test('the median lies inside its own interval', () => {
  const report = stats([12, 4, 9, 30, 7, 11, 8]);
  assert.ok(report.ci95Ms[0] <= report.medianMs && report.medianMs <= report.ci95Ms[1]);
  assert.equal(report.n, 7);
});

test('an even-sample report uses the mean of the two middle values', () => {
  const report = stats([1, 2, 8, 9]);
  assert.equal(report.medianMs, 5, 'the report median is the middle-pair mean');
  assert.ok(report.ci95Ms[0] <= 5 && 5 <= report.ci95Ms[1]);
});

// The consolidation was incomplete: perf_ab_page_boot.mjs kept a private
// median for its per-stage numbers after the headline switched to the shared
// module, so an even-sample run reported the stage medians by the old rule
// (the upper of the two middle values) while the headline used the new one.
// The same file is the one that feeds the published stage numbers, so a
// private copy is a silent divergence between two numbers of the same run.
//
// This test does not import the harnesses (they run a benchmark on import);
// it reads them and asserts the rule has exactly one home.
test('no harness carries a private copy of the median rule', () => {
  const harnesses = [
    'perf_ab_node_parse.mjs',
    'perf_ab_page_boot.mjs',
    'perf_ab_exam_open.mjs',
    'perf_ab_redraw_path.mjs'
  ];
  for (const name of harnesses) {
    const source = readFileSync(path.join(here, '..', 'scripts', name), 'utf8');
    assert.match(source, /import\('\.\/ab-stats\.mjs'\)/,
      `${name} imports the shared statistics module`);
    // A local definition of the median: `const median =` or `function median`.
    assert.doesNotMatch(source, /(?:const|let|var|function)\s+median\s*[=(]/,
      `${name} does not define its own median`);
    // The old upper-middle rule, in any spelling.
    assert.doesNotMatch(source, /Math\.floor\([^)]*\.length\s*\/\s*2\)\s*\]\s*;?\s*$/m,
      `${name} does not index the upper middle value`);
  }
});

test('the redraw child process imports the shared median rather than recomputing it', () => {
  const source = readFileSync(path.join(here, '..', 'scripts', 'perf_ab_redraw_path.mjs'), 'utf8');
  // The child is written to a temp directory, so it cannot resolve a relative
  // import; the module's path is passed on its command line instead.
  assert.match(source, /import\(pathToFileURL\(statsPath\)\.href\)/,
    'the child imports the shared module through the path it is given');
  assert.match(source, /String\(ITERATIONS\),\s*statsPath\]/,
    'the parent passes the shared module path to the child');
});
