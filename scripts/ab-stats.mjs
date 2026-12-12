// The statistics shared by the A/B benchmark harnesses.
//
// WHY ONE MODULE. Four harnesses used to carry their own copy of this code
// (perf_ab_node_parse.mjs, perf_ab_page_boot.mjs, perf_ab_exam_open.mjs and
// perf_ab_redraw_path.mjs). A defect in one copy was therefore a defect in
// four places, and a fix had to be applied four times. The two defects that
// mattered were the same in every copy:
//
//   1. The interval was labelled "ci95" but computed as ONE STANDARD ERROR of
//      the median: 1.2533 * sd / sqrt(n). The factor 1.2533 (sqrt(pi/2)) is
//      the median's own factor, and the result is a ~68% band for a normal.
//      A two-sided 95% interval needs the additional 1.96. Reporting the
//      narrower band as a 95% interval made small shifts look "measurable
//      from noise" when they were not: with n = 21, sd = 1 and medians 100
//      and 100.7, the one-standard-error bands are disjoint while the real
//      95% intervals overlap.
//
//   2. The median of an EVEN sample count was taken as the upper of the two
//      middle values. For [1, 2, 8, 9] that reports 8 instead of 5, and the
//      headline shift is computed from the median, so the error moved the
//      headline.
//
// The fix is here once, and tests/perf-ab-stats.test.mjs pins both rules
// against this module rather than against four copies of it.
//
// WHAT THIS DOES NOT DO. This is a noise-floor comparison on one host, not a
// hypothesis test. The intervals come from the normal approximation of the
// sampling distribution of the median, so they assume the samples are
// reasonably symmetric; a heavy tail would make them optimistic. The
// harnesses that need a different rule (perf_ab_render_latency.mjs compares
// alternating rounds against the worst single-round deviation) do not use
// this module, and say so in their own artifacts.

/** The median of a sample: the middle value, or the mean of the two middle values for an even count. */
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The summary statistics of one side of an A/B run.
 *
 * `ci95Ms` is the two-sided 95% interval of the median:
 *   half-width = 1.96 * 1.2533 * sd / sqrt(n)
 * where 1.2533 is sqrt(pi/2), the factor that turns the sample standard
 * deviation into the standard deviation of the median, and 1.96 is the
 * two-sided 95% normal quantile. The two are kept as separate factors
 * because they mean different things: one is the median's, one is the
 * confidence level's.
 */
export function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = quantile => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(quantile * (sorted.length - 1))))];
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  const sd = Math.sqrt(sorted.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, sorted.length - 1));
  const halfWidth = 1.96 * 1.2533 * sd / Math.sqrt(sorted.length);
  const med = median(sorted);
  const round = value => Math.round(value * 100) / 100;
  return {
    n: sorted.length,
    medianMs: round(med),
    meanMs: round(mean),
    sdMs: round(sd),
    p95Ms: round(at(0.95)),
    minMs: round(sorted[0]),
    maxMs: round(sorted[sorted.length - 1]),
    ci95Ms: [round(med - halfWidth), round(med + halfWidth)]
  };
}

/** True when the two intervals do not overlap, i.e. the shift is separated from the noise band. */
export function separated(before, after) {
  return after.ci95Ms[0] > before.ci95Ms[1] || after.ci95Ms[1] < before.ci95Ms[0];
}
