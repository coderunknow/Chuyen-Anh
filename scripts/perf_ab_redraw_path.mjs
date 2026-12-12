#!/usr/bin/env node
// A/B benchmark for the study-home redraw path: the pure domain work every
// redraw of the Learn page performs.
//
// WHY THIS EXISTS. The browser harnesses in this repository
// (`perf_ab_render_latency.mjs`, `perf_ab_page_boot.mjs`) measure what the
// learner sees, and they need a browser binary. The redraw path itself, though,
// is almost entirely pure functions over the vocabulary and the progress map —
// the study panel's group buckets, the priority selection, the sprint queue,
// the exercise-availability chips, the CEFR counts and the pool statistics.
// Those can be measured in Node, against the real shipped data, with no
// browser and no bundler.
//
// WHAT IT MEASURES. One iteration is the work of one Learn-home redraw:
//   * the study panel's group buckets (`studyGroupCandidates`),
//   * the priority summary's selection (`selectPrioritySession`),
//   * the exercise plan for the selected words (`buildExercisePlan`),
//   * the sprint banner's queue and pool (`selectSprintSession`,
//     `sprintEligibleCount`),
//   * the exercise-availability chips, one pass per exercise type
//     (`exercisePoolAvailability`),
//   * the XP and badge figures (`calculateXp`),
//   * the CEFR panel's counts and its filtered view (`countVocabularyByCefr`,
//     `filterVocabularySensesByCefr`),
//   * the pool statistics the header and the dashboard print (`poolStats`).
//
// The two sides are two SOURCE TREES, not two built pages: the functions under
// test are the modules in `src/app`, and the build only concatenates them. The
// tree under test is the one whose `src/app` is imported, so the measurement is
// of the code that ships.
//
// The pool statistics are the one function that moved between the trees (it
// became `domain/pool-stats.js`). For a tree that predates the module the
// harness uses the implementation the baseline shipped — the same copy the
// differential test in tests/plan-equivalence.test.mjs uses as its oracle — and
// says so in the artifact.
//
// METHOD. Every sample is its own child process (so V8 starts cold every time,
// exactly as a browser parses the page once per load) and the two sides are
// alternated with a seeded coin, so a slow period hits both. What remains is
// reported as a distribution with the spread shown: a single median shift
// cannot distinguish a 2% change from noise.
//
// Usage:
//   node scripts/perf_ab_redraw_path.mjs <beforeDir> <afterDir> [--samples 15] [--iterations 7] [--json out.json]
// <beforeDir>/<afterDir> are directories that contain `src/app/...`.
//
// Exit 0 always: this is a measurement, not a gate. Read the intervals; if they
// overlap, the change is noise.

import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const HERE = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const positional = args.filter((value, index) => !value.startsWith('--') && !(index > 0 && args[index - 1].startsWith('--')));
const flag = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
const SAMPLES = Number(flag('--samples', 15));
const ITERATIONS = Number(flag('--iterations', 7));
const SEED = Number(flag('--seed', 20261211));
const JSON_OUT = flag('--json', null);
const DATA = flag('--data', join(HERE, '..', 'data', 'vocabulary.json'));

if (positional.length !== 2 || SAMPLES < 3 || ITERATIONS < 1) {
  console.error('usage: node scripts/perf_ab_redraw_path.mjs <beforeDir> <afterDir> [--samples 15] [--iterations 7] [--json out.json]');
  process.exit(2);
}

// The child measures one side. It is written to a temp directory so the
// harness has no committed helper file and cannot drift from the repository.
const CHILD = `
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [treeDir, dataPath, iterationsRaw, statsPath] = process.argv.slice(2);
const iterations = Number(iterationsRaw);
const app = rel => pathToFileURL(path.join(treeDir, 'src', 'app', rel)).href;
// The same statistics module the parent uses, so the two sides cannot disagree
// about what a median is. Its path is passed in because the child is written
// to a temp directory and cannot resolve a relative import.
const { median } = await import(pathToFileURL(statsPath).href);

const { studyGroupCandidates, selectPrioritySession, buildExercisePlan, exercisePoolAvailability } = await import(app('domain/study-plan.js'));
const { selectSprintSession, sprintEligibleCount } = await import(app('domain/session-plan.js'));
const { filterVocabularySensesByCefr, countVocabularyByCefr } = await import(app('domain/cefr.js'));
const { calculateXp } = await import(app('domain/timer-and-progress.js'));
const { EXERCISE_ORDER, DEFAULT_EXERCISES } = await import(app('domain/study-config.js'));
const { isDue } = await import(app('domain/scheduler.js'));
const { VALID_STATES } = await import(app('core/state-and-storage.js'));

// The pool statistics. A tree that predates the module ships the walk inside
// createApp; the copy below is that implementation, and the artifact records
// which side used it.
//
// The fallback is for an ABSENT module only. A bare catch here would also
// swallow a real error inside pool-stats.js -- a broken import, a bad
// dependency, a throwing createPoolStatsCache() -- and then the benchmark
// would silently measure the legacy walk on BOTH sides and still report a
// comparison and a conclusion. Only the case "this tree predates the module"
// may fall back; every other failure must fail the run.
let poolStats;
let poolStatsSource;
const poolStatsUrl = app('domain/pool-stats.js');
try {
  const module = await import(poolStatsUrl);
  const cache = module.createPoolStatsCache();
  poolStats = (poolIds, progress, generation) => cache(poolIds, progress, generation);
  poolStatsSource = 'domain/pool-stats.js';
} catch (error) {
  // A missing DEPENDENCY of pool-stats.js also reports ERR_MODULE_NOT_FOUND,
  // and its message names pool-stats.js as the importer, so the message is no
  // use here. Node puts the path of the module that could NOT be found in
  // error.url; that is the precise test -- it is pool-stats.js itself, and
  // not one of its imports.
  const missingModule = error && (error.code === 'ERR_MODULE_NOT_FOUND' || error.code === 'ERR_UNKNOWN_FILE_EXTENSION');
  if (!missingModule || error.url !== poolStatsUrl) throw error;
  const legacyMemo = { poolIds: null, progress: null, generation: -1, stats: null };
  poolStats = (poolIds, progress, generation) => {
    if (legacyMemo.stats !== null
      && legacyMemo.poolIds === poolIds
      && legacyMemo.progress === progress
      && legacyMemo.generation === generation) return legacyMemo.stats;
    const now = Date.now();
    const stats = { total: 0, new: 0, learning: 0, weak: 0, review: 0, mastered: 0, due: 0, correct: 0, wrong: 0 };
    for (const [id, record] of Object.entries(progress)) {
      if (!poolIds.has(id)) continue;
      if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
      stats.total += 1;
      const state = record.state;
      if (VALID_STATES.has(state)) stats[state] += 1;
      if (Number.isFinite(record.correctCount) && record.correctCount > 0) stats.correct += record.correctCount;
      if (Number.isFinite(record.wrongCount) && record.wrongCount > 0) stats.wrong += record.wrongCount;
      if (isDue(record, now)) stats.due += 1;
    }
    stats.accuracy = stats.correct + stats.wrong
      ? Math.round(stats.correct / (stats.correct + stats.wrong) * 100)
      : 0;
    stats.learned = stats.total - stats.new;
    legacyMemo.stats = stats;
    legacyMemo.poolIds = poolIds;
    legacyMemo.progress = progress;
    legacyMemo.generation = generation;
    return stats;
  };
  poolStatsSource = 'legacy-walk (the implementation the baseline shipped inside createApp)';
}

const NOW = 1700000000000;
const rows = JSON.parse(readFileSync(dataPath, 'utf8'));
const headwords = rows.filter(row => row && !row.familyHead);
const archived = new Set(headwords.filter(row => Array.isArray(row.tags) && row.tags.includes('curation:archived')).map(row => row.id));
const deck = headwords.filter(row => !archived.has(row.id));
const selection = { version: 1, levels: ['B2', 'C1'], unclassified: false };
const cefrDeck = filterVocabularySensesByCefr(deck, selection);

// A realistic progress map: a learner who has been through the deck. The
// states are spread the way the scheduler spreads them, and a third of the
// cards are due.
const progress = {};
let seed = 12345;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const states = ['new', 'learning', 'weak', 'review', 'mastered'];
for (const row of headwords) {
  const roll = rng();
  const state = roll < 0.42 ? 'new' : roll < 0.58 ? 'learning' : roll < 0.72 ? 'weak' : roll < 0.9 ? 'review' : 'mastered';
  const due = rng() < 0.33;
  progress[row.id] = {
    id: row.id,
    state,
    correctCount: Math.floor(rng() * 8),
    wrongCount: Math.floor(rng() * 5),
    streak: Math.floor(rng() * 5),
    lastReviewed: NOW - Math.floor(rng() * 1e7),
    nextReview: due ? NOW - Math.floor(rng() * 1e6) : NOW + Math.floor(rng() * 1e7),
    interval: Math.floor(rng() * 40),
    ease: 2.5,
    difficulty: rng()
  };
}
const poolIds = new Set(cefrDeck.map(entry => entry.id));
const history = [{ date: '2026-12-01T00:00:00.000Z', total: 20, correct: 17, wrong: 3, accuracy: 85, mode: 'priority', durationSec: 300 }];
const groups = { due: true, weak: true, new: true, review: true };

// One redraw of the Learn home.
function redraw(generation) {
  const buckets = studyGroupCandidates(cefrDeck, progress, NOW);
  const unique = [];
  const seen = new Set();
  for (const group of ['due', 'weak', 'new', 'review']) {
    for (const item of buckets[group]) {
      if (seen.has(item.progress.id)) continue;
      seen.add(item.progress.id);
      unique.push(item);
    }
  }
  const selectionResult = selectPrioritySession(cefrDeck, progress, { groups, focus: 'due', size: 20, now: NOW });
  const plan = buildExercisePlan(selectionResult.items, { exercises: DEFAULT_EXERCISES, vocabulary: cefrDeck });
  const sprint = selectSprintSession(cefrDeck, progress, { size: 20, now: NOW });
  const eligible = sprintEligibleCount(cefrDeck, progress);
  let available = 0;
  for (const type of EXERCISE_ORDER) available += exercisePoolAvailability(unique, cefrDeck, type);
  const xp = calculateXp({ progressMap: progress, history });
  const counts = countVocabularyByCefr(deck);
  const view = filterVocabularySensesByCefr(deck, selection);
  const stats = poolStats(poolIds, progress, generation);
  return { buckets, unique, selectionResult, plan, sprint, eligible, available, xp, counts, view, stats };
}

// One warm-up iteration (the JIT needs it; it is not part of the measurement)
// and then the measured ones.
redraw(0);
const samples = [];
for (let index = 0; index < iterations; index += 1) {
  const started = performance.now();
  redraw(index);
  samples.push(performance.now() - started);
}
samples.sort((a, b) => a - b);
console.log(JSON.stringify({
  medianMs: Number(median(samples).toFixed(4)),
  minMs: Number(samples[0].toFixed(4)),
  maxMs: Number(samples[samples.length - 1].toFixed(4)),
  poolStatsSource,
  sizes: { headwords: headwords.length, deck: deck.length, cefrDeck: cefrDeck.length, progress: Object.keys(progress).length }
}));
`;

// The statistics live in scripts/ab-stats.mjs: four harnesses used to carry their own copy and
// the same two defects (a one-standard-error band labelled as a 95% interval, and the upper of
// the two middle values as the median of an even sample) were in every copy. The child process
// imports the SAME module through the path passed on its command line, so the per-sample median
// and the across-sample statistics cannot drift apart.
const { stats, separated } = await import('./ab-stats.mjs');
const statsPath = fileURLToPath(new URL('./ab-stats.mjs', import.meta.url));

const dir = await mkdtemp(join(tmpdir(), 'ab-redraw-'));
const childPath = join(dir, 'sample.mjs');
await writeFile(childPath, CHILD, 'utf8');

let rngState = SEED >>> 0 || 0x9E3779B9;
function rng() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >>> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 0x100000000;
}

const times = { before: [], after: [] };
const sources = {};
let sizes = null;
try {
  for (let sample = 0; sample < SAMPLES; sample += 1) {
    // A seeded coin, not a strict alternation: a strict ABAB order keeps each
    // side in a fixed position relative to the other, so a machine trend pushes
    // one side up and the other down in a fixed direction.
    const order = rng() < 0.5 ? ['before', 'after'] : ['after', 'before'];
    for (const side of order) {
      const tree = positional[side === 'before' ? 0 : 1];
      const { stdout } = await run(process.execPath, [childPath, tree, DATA, String(ITERATIONS), statsPath], { maxBuffer: 1 << 24 });
      const parsed = JSON.parse(stdout.trim().split('\n').pop());
      times[side].push(parsed.medianMs);
      sources[side] = parsed.poolStatsSource;
      sizes = parsed.sizes;
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

const before = stats(times.before);
const after = stats(times.after);
const medianShiftPct = Math.round((after.medianMs / before.medianMs - 1) * 1000) / 10;
const isSeparated = separated(before, after);
const summary = {
  protocolVersion: 1,
  generatedAt: new Date().toISOString(),
  trees: { before: positional[0], after: positional[1] },
  data: DATA,
  samplesPerSide: SAMPLES,
  iterationsPerSample: ITERATIONS,
  method: 'one measurement per child process (cold V8 each time), the two source trees alternated with a seeded coin; one sample is the median of the iterations of one Learn-home redraw',
  scope: 'the pure domain work of one Learn-home redraw, on the shipped vocabulary: group buckets, priority selection, exercise plan, sprint queue, exercise-availability chips, XP, CEFR counts and filtered view, pool statistics',
  notMeasured: 'DOM rendering, layout, style recalculation and the browser input pipeline: those need a browser binary and are measured by scripts/perf_ab_render_latency.mjs',
  poolStatsSource: sources,
  dataSizes: sizes,
  before,
  after,
  medianShiftPct,
  distinguishableFromNoise: isSeparated,
  reading: isSeparated
    ? `the two 95% intervals do not overlap; the ${medianShiftPct >= 0 ? 'increase' : 'decrease'} of ${Math.abs(medianShiftPct)}% is measurable at this sample size`
    : 'the two 95% intervals overlap; this sample size does not separate the change from noise'
};
const text = JSON.stringify(summary, null, 2);
if (JSON_OUT) await writeFile(JSON_OUT, `${text}\n`, 'utf8');
console.log(text);
