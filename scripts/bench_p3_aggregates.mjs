// Cost of the per-redraw aggregates behind ledger rows 24, 26 and 28 (PR #121 P3 candidates), measured
// on the shipped vocabulary ids with a seeded, synthetic learner state. Nothing here changes app code.
//
// WHY THIS EXISTS. Three P3 candidates were deferred without a measurement: ranked study signals were not
// memoised (row 24), the XP aggregate is recomputed (row 26), and the dashboard aggregates study activity
// twice (row 28). Before any cache is written, this script answers whether the work is worth removing.
//
// METHOD.
//   * Vocabulary ids come from data/vocabulary.json (the shipped deck). The learner state is generated from a
//     fixed seed: every id gets a record, states and counters are drawn from a PRNG, and the pool is a seeded
//     subset of the deck, the size the study pool has in practice (about 40% of the deck).
//   * Each candidate is timed per call over `--iters` calls after warm-up, with `performance.now()`. Reported:
//     median and p95 in milliseconds, and the heap allocated per call (sampled over a batch with
//     `process.memoryUsage().heapUsed` after a forced GC when `--expose-gc` is passed).
//   * A "redraw budget" line adds the calls one shell redraw makes, using the call counts traced in
//     src/app/app/main.js, dashboard-view.js and insights-view.js. It is an accounting, not a measured redraw.
//
// Usage: node --expose-gc scripts/bench_p3_aggregates.mjs [--iters 200] [--json docs/perf/P3_AGGREGATES_<date>.json]
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] !== undefined ? args[at + 1] : fallback;
};
const ITERS = Math.max(20, Number(flag('iters', 200)) || 200);
const JSON_OUT = flag('json', '');

const { evaluateStudySignals } = await import(pathToFileURL(path.join(root, 'src/app/domain/study-signals.js')).href);
const { calculateXp } = await import(pathToFileURL(path.join(root, 'src/app/domain/timer-and-progress.js')).href);
const { activityHeatmap, activitySummary, ACTIVITY_WEEKS_DEFAULT } = await import(pathToFileURL(path.join(root, 'src/app/domain/study-activity.js')).href);
const { createInitialProgress } = await import(pathToFileURL(path.join(root, 'src/app/domain/scheduler.js')).href);
const { dailyGoalProgress, localDateKey } = await import(pathToFileURL(path.join(root, 'src/app/domain/study-goal.js')).href);

// Seeded PRNG (mulberry32): the same learner state on every run.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const vocabulary = JSON.parse(readFileSync(path.join(root, 'data/vocabulary.json'), 'utf8'));
const rows = Array.isArray(vocabulary) ? vocabulary : vocabulary.entries || vocabulary.vocabulary || [];
const random = rng(20261225);
const now = Date.UTC(2026, 11, 25, 9, 0, 0);
const DAY = 86400000;

const progress = {};
const rowsById = new Map();
const poolIds = [];
for (const row of rows) {
  const id = row.id;
  rowsById.set(id, row);
  const record = createInitialProgress(id, now - DAY * 60);
  const states = ['new', 'learning', 'weak', 'review', 'mastered'];
  const state = states[Math.floor(random() * states.length)];
  if (state !== 'new') {
    record.state = state;
    record.correctCount = Math.floor(random() * 12);
    record.wrongCount = Math.floor(random() * 6);
    record.lastReviewed = now - Math.floor(random() * 60) * DAY;
    record.nextReview = now + Math.floor((random() - 0.4) * 20) * DAY;
    record.interval = 1 + Math.floor(random() * 30);
    record.streak = Math.floor(random() * 5);
    if (random() < 0.5) record.xpAwards = 1;
  }
  progress[id] = record;
  if (random() < 0.4) poolIds.push(id);
}

function time(fn, iters) {
  for (let i = 0; i < 10; i += 1) fn();
  const samples = [];
  for (let i = 0; i < iters; i += 1) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const pick = q => samples[Math.min(samples.length - 1, Math.floor(q * samples.length))];
  return { median_ms: round(pick(0.5)), p95_ms: round(pick(0.95)) };
}

function allocated(fn, batch = 50) {
  if (typeof global.gc !== 'function') return null;
  global.gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < batch; i += 1) fn();
  const after = process.memoryUsage().heapUsed;
  return Math.max(0, Math.round((after - before) / batch));
}

function round(value) { return Math.round(value * 1000) / 1000; }

const candidates = {
  // Row 24: evaluateStudySignals, called from the dashboard's studySignals provider on each redraw.
  study_signals_pool: () => evaluateStudySignals({ progress, poolIds, rowsById, language: 'vi', now }),
  // Row 26: calculateXp over every progress record. Called 3-4 times per redraw of dashboard/insights/session.
  xp_aggregate: () => calculateXp({ progressMap: progress }),
  // Row 28: activityHeatmap + activitySummary, called once per data provider (main.js:468 and :599).
  activity_heatmap: () => {
    const heatmap = activityHeatmap(progress, now, ACTIVITY_WEEKS_DEFAULT);
    return activitySummary(heatmap.weeks.flat().reverse());
  },
  // Review thread on dashboard-view.js:128: the dashboard also calls dailyGoalProgress, which walks the whole
  // progress map (wordsStudiedOnDay builds a Set). Measured here, not assumed.
  daily_goal_walk: () => dailyGoalProgress(progress, 20, localDateKey(now))
};

const results = {};
for (const [name, fn] of Object.entries(candidates)) {
  const timing = time(fn, ITERS);
  results[name] = { ...timing, heap_bytes_per_call: allocated(fn) };
}

// Calls one shell redraw makes to each aggregate, from the call sites listed in the header.
// Calls on one DASHBOARD redraw, traced from source (dashboard-view.js:124 xp, :128 activity, and the
// studySignals provider): one of each. The XP call sites in insights, learn and session are separate
// screens and are not part of one redraw, so they are not added here.
const redrawCalls = {
  study_signals_pool: 1,
  xp_aggregate: 1,
  activity_heatmap: 1,
  daily_goal_walk: 1
};
const redraw = {
  calls_per_redraw: redrawCalls,
  estimated_ms_per_redraw_median: round(Object.entries(redrawCalls).reduce((sum, [name, count]) => sum + count * results[name].median_ms, 0))
};

const report = {
  generatedBy: 'scripts/bench_p3_aggregates.mjs',
  node: process.version,
  deckRows: rows.length,
  progressRecords: Object.keys(progress).length,
  poolRows: poolIds.length,
  iterations: ITERS,
  gcExposed: typeof global.gc === 'function',
  results,
  redraw
};

console.log(JSON.stringify(report, null, 2));
if (JSON_OUT) writeFileSync(JSON_OUT, `${JSON.stringify(report, null, 2)}\n`);
