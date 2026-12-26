// P3 A/B benchmark for the five deferred performance threads on PR #121 (ledger rows
// 21, 24, 25, 26, 28). The parts that are pure computation are measured here in Node
// (the same modules the app ships). Row 25 (Insights partial redraw) is DOM-bound: its
// 2026-12-25 browser timings are historical/manual evidence (harness not committed) and
// no performance claim is made for it here; see REVIEW_FINDINGS_LEDGER.md section 8.
//
// Method per item: warm-up rounds, then paired samples with alternating order (A/B on
// even iterations, B/A on odd) so machine drift is shared between the two arms. Parity
// between the A and B outputs is checked on EVERY pair (outside the timed intervals);
// a mismatch fails the run with the sample index and no artifact is written. Effects
// are summarized from the paired deltas (B-A per pair) using the shared statistics in
// scripts/ab-stats.mjs, and the raw per-arm samples and paired deltas are preserved in
// the artifact so the summaries can be recalculated independently. The measurement is
// repeated (`--runs`, default 2), and each claimed run executes in a FRESH CHILD
// PROCESS (the parent spawns this script with --worker; per-run pid is recorded), so
// no module state, JIT tiering or heap carries between runs. With --runs >= 2 the
// report carries a cross-run repeatability record derived from those independent
// runs' records; a one-run report states repeatability is unavailable instead (see
// repeatabilityMethodNote) — the method string always matches what the report holds.
//
// Phase timings (row 21 decomposition, row 28 index build) are single-arm small-sample
// measurements, summarized DESCRIPTIVELY (median/mean/min/max over the retained raw
// samples) with NO confidence interval: at n=2..5 a normal-approximation interval for
// the median is not a credible 95% interval. Confidence intervals appear only on the
// paired A/B items (default 31 pairs), computed by scripts/ab-stats.mjs. Retained
// memory is NOT measured by this harness (an uncontrolled heapUsed delta is neither an
// upper nor a lower bound on retained data); the earlier browser heap figure stays
// historical ledger evidence.
//
// Determinism: the fixture PRNG is seeded, and the local calendar is pinned by forcing
// TZ=Asia/Ho_Chi_Minh for this process (the app's day buckets use the local calendar, so
// an unpinned zone changes which records fall in which bucket). The resolved zone and
// its UTC offset are recorded in every run; if the pin does not take effect the run
// fails instead of publishing incomparable numbers. Timings themselves are of course
// machine-dependent; the environment block is part of the evidence.
//
// Usage: node scripts/perf_p3_ab.mjs [--out <path>] [--samples <positive integer>] [--runs <positive integer>]
// (--worker is internal: the parent spawns it per run; see buildReport.)
// Exit codes: 0 = report produced (written to --out if given, else stdout), 1 = measurement
// or write failure (nothing written), 2 = usage error.

process.env.TZ = 'Asia/Ho_Chi_Minh';

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { calculateXp } from '../src/app/domain/timer-and-progress.js';
import {
  evaluateStudySignals,
  visibleSignals,
} from '../src/app/domain/study-signals.js';
import {
  buildDayIndex,
  activityHeatmap,
  ACTIVITY_WEEKS_DEFAULT,
} from '../src/app/domain/study-activity.js';
import { dailyGoalProgress } from '../src/app/domain/study-goal.js';
import { createRedrawCaches } from '../src/app/app/redraw-caches.js';
import { buildMockPools } from '../src/app/exam/mock-screen.js';
import { composeMock } from '../src/app/exam/mock-composition.js';
import { getExamProfile } from '../src/app/exam/profiles.js';
import { expandExamPayload } from '../src/app/exam/archive.js';
import { parseExamQuestions } from '../src/app/exam/answer-keys.js';
import { extractExamAnswerKeys } from '../src/app/exam/rubric-grading.js';
import { stats, median } from './ab-stats.mjs';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 26, 10, 0, 0);
const FORCED_TIMEZONE = 'Asia/Ho_Chi_Minh';
// Asia/Ho_Chi_Minh is UTC+07:00 year-round (no DST), so getTimezoneOffset() must be -420.
const FORCED_OFFSET_MINUTES = -420;
const DEFAULT_SAMPLES = 31;
const DEFAULT_RUNS = 2;
// Phase sample counts for the row-21 decomposition. Payload load is a few hundred ms
// per sample; question/key parsing and the combined/reparse lifecycles are ~1s+ each,
// so counts stay small — which is exactly why phase summaries are descriptive-only
// (no confidence intervals) and kept separate from the 31-pair A/B evidence.
const PAYLOAD_PHASE_SAMPLES = 5;
const PARSE_PHASE_SAMPLES = 5;
const LOAD_PARSE_PHASE_SAMPLES = 3;
const LIFECYCLE_PHASE_SAMPLES = 3;
const USAGE = 'Usage: node scripts/perf_p3_ab.mjs [--out <path>] [--samples <positive integer>] [--runs <positive integer>]';

/** Usage error: the CLI was invoked in a way that cannot produce the artifact asked for. */
export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
    this.code = 'USAGE';
  }
}

function positiveInt(flag, raw) {
  if (!/^\d+$/.test(raw)) throw new UsageError(`${flag} expects a positive integer, received "${raw}".`);
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 10000) {
    throw new UsageError(`${flag} expects a positive integer between 1 and 10000, received "${raw}".`);
  }
  return value;
}

/**
 * Parse the harness CLI explicitly. A missing option value, an option token where a
 * value belongs, an unknown option or a stray positional argument is a usage error
 * (exit 2), never a silent success with no artifact.
 */
export function parseArgs(argv) {
  const options = { out: null, samples: DEFAULT_SAMPLES, runs: DEFAULT_RUNS, worker: false };
  const takesValue = token => token !== undefined && !token.startsWith('-');
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const [flag, inline] = token.startsWith('--') && token.includes('=')
      ? [token.slice(0, token.indexOf('=')), token.slice(token.indexOf('=') + 1)]
      : [token, undefined];
    if (flag === '--help' || flag === '-h') return { ...options, help: true };
    if (flag === '--worker') { options.worker = true; continue; }
    if (flag === '--out' || flag === '--samples' || flag === '--runs') {
      let value = inline;
      if (value === undefined) {
        const next = argv[i + 1];
        if (!takesValue(next)) throw new UsageError(`${flag} requires a value. ${USAGE}`);
        value = next;
        i += 1;
      }
      if (value === '') throw new UsageError(`${flag} requires a non-empty value. ${USAGE}`);
      if (flag === '--out') options.out = value;
      else if (flag === '--samples') options.samples = positiveInt(flag, value);
      else options.runs = positiveInt(flag, value);
      continue;
    }
    if (token.startsWith('-')) throw new UsageError(`unknown option "${token}". ${USAGE}`);
    throw new UsageError(`unexpected argument "${token}". ${USAGE}`);
  }
  if (options.worker && options.out) {
    throw new UsageError('--worker is internal (one measurement pass printed to stdout) and cannot be combined with --out.');
  }
  return options;
}

// Deterministic PRNG so the fixture records are identical on every run and machine.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function timed(fn, now) {
  const start = now();
  const result = fn();
  return { ms: now() - start, result };
}

/**
 * One paired A/B measurement. Order alternates per pair; parity is verified after
 * every pair (outside the timed intervals) and a mismatch throws with the sample
 * index. The effect summary comes from the paired deltas, never from subtracting
 * independent arm medians. Raw samples are retained for independent recalculation.
 */
export function runPaired({ name, a, b, parity, samples = DEFAULT_SAMPLES, warmup = 5, now = () => performance.now() }) {
  if (!Number.isInteger(samples) || samples < 1) throw new Error(`${name}: samples must be a positive integer`);
  for (let i = 0; i < warmup; i += 1) { a(); b(); }
  const aSamples = [];
  const bSamples = [];
  const deltas = [];
  const orders = [];
  let bFaster = 0;
  let bSlower = 0;
  for (let i = 0; i < samples; i += 1) {
    const order = i % 2 === 0 ? 'AB' : 'BA';
    let ra;
    let rb;
    if (order === 'AB') {
      ra = timed(a, now); rb = timed(b, now);
    } else {
      rb = timed(b, now); ra = timed(a, now);
    }
    if (!parity(ra.result, rb.result)) {
      throw new Error(`${name}: parity mismatch at sample ${i} (order ${order}); timings for non-equivalent operations are not published`);
    }
    aSamples.push(ra.ms);
    bSamples.push(rb.ms);
    deltas.push(rb.ms - ra.ms);
    orders.push(order);
    if (rb.ms < ra.ms) bFaster += 1;
    else if (rb.ms > ra.ms) bSlower += 1;
  }
  const paired = stats(deltas);
  return {
    item: name,
    samples,
    orders,
    a: stats(aSamples),
    b: stats(bSamples),
    paired,
    pairedMedianDeltaMs: paired.medianMs,
    pairedP95DeltaMs: paired.p95Ms,
    pairedCi95Ms: paired.ci95Ms,
    bFasterPairs: bFaster,
    bSlowerPairs: bSlower,
    parity: 'equal',
    parityChecks: samples,
    aSamplesMs: aSamples,
    bSamplesMs: bSamples,
    pairedDeltasMs: deltas,
  };
}

/**
 * Descriptive summary for small single-arm phase samples: median/mean/min/max only.
 * Deliberately NO confidence interval — at these sample counts the normal
 * approximation behind stats().ci95Ms is not a credible 95% interval, so publishing
 * one would overstate what the phase samples establish. Paired A/B items (31 pairs)
 * keep the interval-bearing summary from ab-stats.mjs; phases do not.
 */
export function descriptiveStats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const round = value => Math.round(value * 100) / 100;
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  return {
    n: sorted.length,
    medianMs: round(median(sorted)),
    meanMs: round(mean),
    minMs: round(sorted[0]),
    maxMs: round(sorted[sorted.length - 1]),
  };
}

/** Time one function `count` times (no warm-up: the first sample is kept as firstMs). */
function samplePhase(fn, count) {
  const samples = [];
  let last;
  for (let i = 0; i < count; i += 1) {
    const { ms, result } = timed(fn, () => performance.now());
    samples.push(ms);
    last = result;
  }
  return { summary: descriptiveStats(samples), firstMs: samples[0], samplesMs: samples, last };
}

/**
 * Cross-run repeatability from the run records themselves: per item, the spread
 * (max-min) of each arm's median and of the paired-median delta across runs, plus the
 * overall maximum. Any prose claim about run-to-run agreement must cite this record.
 */
export function computeRepeatability(runs) {
  if (!Array.isArray(runs) || runs.length < 2) return null;
  const byItem = new Map();
  for (const run of runs) {
    for (const result of run.results || []) {
      if (!byItem.has(result.item)) byItem.set(result.item, []);
      byItem.get(result.item).push(result);
    }
  }
  const comparisons = [];
  let maxAbsMedianDeltaMs = 0;
  for (const [item, entries] of byItem) {
    const aMedians = entries.map(e => e.a.medianMs);
    const bMedians = entries.map(e => e.b.medianMs);
    const pairedMedians = entries.map(e => e.pairedMedianDeltaMs);
    const spread = values => Math.max(...values) - Math.min(...values);
    const comparison = {
      item,
      aMedianMsByRun: aMedians,
      bMedianMsByRun: bMedians,
      pairedMedianDeltaMsByRun: pairedMedians,
      maxAbsDeltaAMs: spread(aMedians),
      maxAbsDeltaBMs: spread(bMedians),
      maxAbsPairedMedianDeltaMs: spread(pairedMedians),
    };
    comparisons.push(comparison);
    maxAbsMedianDeltaMs = Math.max(
      maxAbsMedianDeltaMs,
      comparison.maxAbsDeltaAMs,
      comparison.maxAbsDeltaBMs,
      comparison.maxAbsPairedMedianDeltaMs,
    );
  }
  return { runs: runs.length, comparisons, maxAbsMedianDeltaMs };
}

const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);

function assertPinnedTimezone() {
  const offset = new Date(NOW).getTimezoneOffset();
  if (offset !== FORCED_OFFSET_MINUTES) {
    throw new Error(
      `timezone pin failed: expected UTC offset ${-FORCED_OFFSET_MINUTES} minutes for ${FORCED_TIMEZONE}, `
      + `resolved offset is ${-offset} (zone ${Intl.DateTimeFormat().resolvedOptions().timeZone}); `
      + 'refusing to publish numbers whose day buckets depend on the host zone',
    );
  }
}

function buildFixture() {
  const rnd = mulberry32(20261226);
  const progress = {};
  const rowsById = new Map();
  const poolIds = new Set();
  const STATES = ['learning', 'review', 'weak', 'mastered', 'new'];
  for (let i = 0; i < 3485; i += 1) {
    const id = `w${i}`;
    const record = {
      state: STATES[i % STATES.length],
      correctCount: Math.floor(rnd() * 8),
      wrongCount: Math.floor(rnd() * 4),
      streak: Math.floor(rnd() * 4),
      interval: Math.floor(rnd() * 30),
      lastReviewed: NOW - Math.floor(rnd() * 200) * DAY - Math.floor(rnd() * DAY),
      nextReview: NOW - Math.floor(rnd() * 10) * DAY + Math.floor(rnd() * 20) * DAY,
      ease: 2.5,
      difficulty: rnd(),
    };
    if (rnd() < 0.4) record.xpAwards = 1;
    progress[id] = record;
    rowsById.set(id, { id, word: `word${i}` });
    poolIds.add(id);
  }
  for (let i = 3485; i < 8852; i += 1) poolIds.add(`w${i}`);
  const d = new Date(NOW - DAY);
  const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { progress, rowsById, poolIds, dayKey };
}

/**
 * One full measurement pass over the fixture at the requested paired-sample count.
 * Returns the paired results plus the row-24 invalidation checks and the row-21/28
 * decomposition sections. Throws (publishing nothing) on any parity or check failure.
 */
export function measureAll(samples = DEFAULT_SAMPLES) {
  assertPinnedTimezone();
  const { progress, rowsById, poolIds, dayKey } = buildFixture();
  const results = [];
  const checks = {};
  const sections = {};

  // --- Row 26: XP aggregation -------------------------------------------------
  // A: the walk as shipped. B: the hypothetical cached read (the total computed once,
  // then returned). B bounds what any generation-keyed cache could save; the claim
  // made from it is scoped to this Node measurement (see ledger section 8).
  const xpTotal = calculateXp({ progressMap: progress });
  results.push(runPaired({
    name: '26-xp-aggregation',
    a: () => calculateXp({ progressMap: progress }),
    b: () => xpTotal,
    parity: (x, y) => x === y,
    samples,
  }));

  // --- Row 24: study-signal memoisation ---------------------------------------
  const walkSignals = key => visibleSignals(evaluateStudySignals({
    progress: key.progress, poolIds: key.poolIds, rowsById: key.rowsById,
    language: key.language, now: key.now, validity: key.validity || {},
  }), key.dismissals);
  const signalKey = {
    progress, generation: 1, poolIds, rowsById, language: 'vi', dismissals: {}, now: NOW,
  };
  {
    const caches = createRedrawCaches();
    const first = caches.signals(signalKey); // prime
    results.push(runPaired({
      name: '24-signals-memoization',
      a: () => walkSignals(signalKey),
      b: () => caches.signals(signalKey),
      parity: eq,
      samples,
    }));

    // Cache lifecycle, verified through the shipped redraw-caches path: a hit returns
    // the same rows inside the validity window; a generation bump, the window's end
    // and a rebound dismissals object each force a fresh walk whose output equals a
    // fresh walk at that instant. The hit is checked before any miss replaces the
    // single memoised entry.
    const hitInsideWindow = caches.signals({ ...signalKey, now: NOW + 1000 });
    const validity = {};
    evaluateStudySignals({
      progress, poolIds, rowsById, language: 'vi', now: NOW, validity,
    });
    const validUntil = validity.validUntil;
    if (!Number.isFinite(validUntil)) throw new Error('24-signals-invalidation: evaluateStudySignals reported no finite validity window');
    const generation2Key = { ...signalKey, generation: 2 };
    const afterGeneration = caches.signals(generation2Key);
    const atExpiryKey = { ...generation2Key, now: validUntil };
    const atExpiry = caches.signals(atExpiryKey);
    const afterDismissals = caches.signals({ ...generation2Key, dismissals: {} });
    checks.row24Invalidation = {
      hitInsideWindowSameReference: hitInsideWindow === first,
      generationBumpMisses: afterGeneration !== first,
      generationOutputEqualsFreshWalk: eq(afterGeneration, walkSignals(generation2Key)),
      expiryAtValidUntilMisses: atExpiry !== afterGeneration,
      expiryOutputEqualsFreshWalk: eq(atExpiry, walkSignals(atExpiryKey)),
      dismissalsReboundMisses: afterDismissals !== afterGeneration,
      dismissalsOutputEqualsFreshWalk: eq(afterDismissals, walkSignals({ ...generation2Key, dismissals: {} })),
      validUntil,
    };
    for (const [name, passed] of Object.entries(checks.row24Invalidation)) {
      if (name !== 'validUntil') {
        if (!passed) throw new Error(`24-signals-invalidation check failed: ${name}`);
      }
    }
  }

  // --- Row 28: dashboard activity + daily goal, with cache lifecycle -----------
  {
    const index = buildDayIndex(progress);
    const reads = (useIndex, idx) => ({
      heat: activityHeatmap(progress, NOW, ACTIVITY_WEEKS_DEFAULT, useIndex ? idx : undefined),
      goal: dailyGoalProgress(progress, 10, dayKey, useIndex ? idx : undefined),
    });
    const warm = runPaired({
      name: '28-dashboard-activity-warm-hit',
      a: () => reads(false),
      b: () => reads(true, index),
      parity: eq,
      samples,
    });
    results.push(warm);

    // The build cost is a distribution, not one sample: it is paid once per progress
    // generation, so the warm-hit item alone overstates the saving for short-lived
    // generations. The end-to-end scenarios charge the build to the same generation
    // that spends it, for 1/2/5/10 reads.
    const buildPhase = samplePhase(() => buildDayIndex(progress), samples);
    const scenarios = [1, 2, 5, 10].map(k => runPaired({
      name: `28-dashboard-activity-e2e-${k}-reads`,
      a: () => { let last; for (let i = 0; i < k; i += 1) last = reads(false); return last; },
      b: () => {
        const idx = buildDayIndex(progress);
        let last;
        for (let i = 0; i < k; i += 1) last = reads(true, idx);
        return last;
      },
      parity: eq,
      samples,
    }));
    results.push(...scenarios);
    const perReadSavingMs = -warm.pairedMedianDeltaMs;
    sections.row28Amortization = {
      note: 'indexBuildMs is the distribution of buildDayIndex over the fixture; each e2e scenario rebuilds the index inside the timed B arm (one generation) and performs k heatmap+goal reads in both arms. breakEvenReads is ceil(buildMedian / perReadSaving) from the warm-hit paired delta.',
      indexBuildMs: buildPhase.summary,
      indexBuildFirstMs: buildPhase.firstMs,
      perReadSavingMs,
      breakEvenReads: perReadSavingMs > 0
        ? Math.ceil(buildPhase.summary.medianMs / perReadSavingMs)
        : null,
      scenarioItems: scenarios.map(s => s.item),
    };
  }

  // --- Row 21: mock pools, on the real shipped archive -------------------------
  // Repeated-composition microbenchmark (paired, below) PLUS a phase decomposition
  // with explicit boundaries: payload load (readFile + extract + JSON.parse +
  // expandExamPayload), question/key parsing over already-expanded records, their
  // combination, pool building, retained composition, and the full
  // reparse-per-composition lifecycle (payload load + parse + pool build + compose).
  // The paired item's scope is repeated composition only; it does not measure
  // browser cold entry. Phase summaries are descriptive-only (see descriptiveStats).
  {
    const indexPath = new URL('../index.html', import.meta.url);
    const loadPayload = () => {
      const html = readFileSync(indexPath, 'utf8');
      const match = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/i);
      if (!match) throw new Error('21-mock-pool-retention: index.html carries no exam-data payload');
      return expandExamPayload(JSON.parse(match[1]));
    };
    // Seed records for the retained pools; every timed phase below loads or parses
    // on its own so its boundary is the one named in phaseBoundaries.
    const records = loadPayload();
    const profile = getExamProfile('chuyen-anh-grade10');

    const parseAllFrom = recs => {
      const questions = new Map();
      const keys = new Map();
      for (const record of recs) {
        const parsed = parseExamQuestions(record.markdown, record.id);
        questions.set(record.id, parsed);
        const usable = Array.isArray(record.answerKey)
          && record.answerKey.length === parsed.length
          && record.answerKey.every((key, i) => key.questionId === parsed[i]?.id);
        keys.set(record.id, usable ? record.answerKey : extractExamAnswerKeys(record.markdown, parsed, record));
      }
      return { questions, keys };
    };
    const parseAll = () => parseAllFrom(records);
    const poolsFrom = parsed => buildMockPools({
      records,
      questionsFor: record => parsed.questions.get(record.id),
      keysFor: record => parsed.keys.get(record.id),
    });
    const compose = pools => composeMock({
      mode: 'random-across-papers', seed: 42, profile, params: { count: 20 }, pools,
    });

    const payloadPhase = samplePhase(loadPayload, PAYLOAD_PHASE_SAMPLES);
    const parsePhase = samplePhase(parseAll, PARSE_PHASE_SAMPLES);
    const loadParsePhase = samplePhase(() => parseAllFrom(loadPayload()), LOAD_PARSE_PHASE_SAMPLES);
    const retainedParsed = parsePhase.last;
    const retainedPools = poolsFrom(retainedParsed);
    const firstCompose = timed(() => compose(retainedPools), () => performance.now());

    const repeated = runPaired({
      name: '21-mock-pool-retention-repeated-composition',
      a: () => compose(retainedPools),
      b: () => compose(poolsFrom(retainedParsed)),
      parity: eq,
      samples,
    });
    results.push(repeated);

    const poolBuildPhase = samplePhase(() => poolsFrom(retainedParsed), samples);
    const lifecyclePhase = samplePhase(
      () => compose(poolsFrom(parseAllFrom(loadPayload()))),
      LIFECYCLE_PHASE_SAMPLES,
    );

    sections.row21Decomposition = {
      scope: 'Paired item measures repeated composition from pre-parsed pools only (retained pools vs rebuild-per-composition). Phase fields below are descriptive-only summaries (median/mean/min/max over small samples; no confidence intervals) with the boundaries named in phaseBoundaries. Retained memory is NOT measured by this harness: an uncontrolled heapUsed delta is neither an upper nor a lower bound on retained data (discarded parse results may or may not have been collected between snapshots), so no heap figure is published. Browser cold mock-screen entry and browser retained heap are not reproduced here; the earlier browser figures (2.3-2.6s first entry, 16.55MB retained) are historical ledger evidence, not conclusions of this harness, and no phase below is a browser cold-entry estimate.',
      phaseBoundaries: {
        payloadLoadMs: 'readFileSync(index.html) + extract the exam-data script block + JSON.parse + expandExamPayload',
        questionKeyParseMs: 'parseExamQuestions + answer-key extraction over already-expanded records (excludes payload load; this is the scope of the former archiveParseMs field)',
        payloadAndQuestionKeyParseMs: 'payloadLoadMs work followed by questionKeyParseMs work, timed end-to-end per sample',
        poolBuildFromParsedMs: 'buildMockPools over already-parsed questions/keys',
        firstComposeAfterPoolBuildMs: 'one composeMock call over freshly built pools, timed once per run (single sample, retained raw value; not a phase summary and never cited as one)',
        reparseLifecycleMs: 'payload load + question/key parse + pool build + one compose, per composition',
      },
      phaseStatistics: 'descriptive-only (n, medianMs, meanMs, minMs, maxMs over the retained samplesMs); no ci95Ms is published for phases. Confidence intervals appear only on the 31-pair A/B items.',
      papers: records.length,
      payloadLoadMs: payloadPhase.summary,
      payloadLoadFirstMs: payloadPhase.firstMs,
      payloadLoadSamplesMs: payloadPhase.samplesMs,
      questionKeyParseMs: parsePhase.summary,
      questionKeyParseFirstMs: parsePhase.firstMs,
      questionKeyParseSamplesMs: parsePhase.samplesMs,
      payloadAndQuestionKeyParseMs: loadParsePhase.summary,
      payloadAndQuestionKeyParseFirstMs: loadParsePhase.firstMs,
      payloadAndQuestionKeyParseSamplesMs: loadParsePhase.samplesMs,
      poolBuildFromParsedMs: poolBuildPhase.summary,
      firstComposeAfterPoolBuildMs: firstCompose.ms,
      repeatedCompositionItem: repeated.item,
      reparseLifecycleMs: lifecyclePhase.summary,
      reparseLifecycleSamplesMs: lifecyclePhase.samplesMs,
    };
  }

  return { results, checks, sections };
}

function environmentBlock() {
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpus: cpus().length,
    pid: process.pid,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    timezoneOffsetMinutesAtNow: -new Date(NOW).getTimezoneOffset(),
  };
}

/** One measurement pass in THIS process (the --worker path). */
function measureOnce(samples) {
  const measured = measureAll(samples);
  return {
    generatedAt: new Date().toISOString(),
    environment: environmentBlock(),
    results: measured.results,
    checks: measured.checks,
    sections: measured.sections,
  };
}

/**
 * One claimed run = one fresh child process (`--worker`). The parent spawns this
 * script, parses the worker's stdout JSON, and records the child's pid (in its
 * environment block) so process isolation is auditable from the artifact itself.
 * A worker that exits non-zero or emits unparseable output fails the whole report.
 */
function spawnRun(samples, runIndex) {
  const scriptPath = fileURLToPath(import.meta.url);
  const child = spawnSync(
    process.execPath,
    [scriptPath, '--worker', '--samples', String(samples)],
    { encoding: 'utf8', timeout: 900000, maxBuffer: 64 * 1024 * 1024 },
  );
  if (child.error) {
    throw new Error(`run ${runIndex}: failed to spawn worker process: ${child.error.message}`);
  }
  if (child.status !== 0) {
    throw new Error(`run ${runIndex}: worker exited ${child.status}: ${String(child.stderr || '').slice(0, 500)}`);
  }
  let record;
  try {
    record = JSON.parse(child.stdout);
  } catch {
    throw new Error(`run ${runIndex}: worker stdout was not valid JSON: ${String(child.stdout || '').slice(0, 200)}`);
  }
  return { run: runIndex, ...record };
}

const COMMON_METHOD = 'Paired samples with alternating order; parity verified on every pair; effects summarized from paired deltas via scripts/ab-stats.mjs; raw samples and deltas retained for independent recalculation; each run executed in a fresh child process (--worker; pid recorded per run). Phase timings are descriptive-only (no confidence intervals); retained memory is not measured by this harness.';

/**
 * The repeatability sentence must match what the report actually carries:
 * with fewer than two runs there is no cross-run record (repeatability is
 * null), so the method must say so rather than claim a record that is absent.
 */
export function repeatabilityMethodNote(runCount) {
  return runCount >= 2
    ? 'Repeatability: the repeatability record compares the independent runs (per-item median spreads and the maximum absolute cross-run median delta).'
    : 'Repeatability: unavailable — this report contains a single run, so no cross-run repeatability record is present (repeatability is null); run with --runs >= 2 to obtain one.';
}

function buildReport(samples, runs) {
  const runRecords = [];
  for (let r = 1; r <= runs; r += 1) {
    runRecords.push(spawnRun(samples, r));
  }
  return {
    schema: 'p3-ab-v3',
    processIsolation: 'fresh child Node process per run (parent spawns this script with --worker; per-run pid recorded in each run environment block)',
    generatedAt: new Date().toISOString(),
    timezone: {
      forced: FORCED_TIMEZONE,
      resolved: Intl.DateTimeFormat().resolvedOptions().timeZone,
      offsetMinutesAtNow: -new Date(NOW).getTimezoneOffset(),
    },
    fixture: {
      progressRecords: 3485,
      deckEntries: 8852,
      dayKeyRule: 'local calendar date of (NOW - 1 day) under the forced timezone',
      nowIso: new Date(NOW).toISOString(),
    },
    method: `${COMMON_METHOD} ${repeatabilityMethodNote(runRecords.length)}`,
    runs: runRecords,
    repeatability: computeRepeatability(runRecords),
    notMeasuredInNode: [
      {
        item: '25-insights-partial-redraw',
        reason: 'DOM-bound partial update. The 2026-12-25 browser paired A/B (series-switch median 1.7-1.8ms to 0.3ms, 40/40 pairs) is historical/manual evidence: its harness was not committed and the timings are not reproducible from this repository. The row-25 KEEP rests on the reproduced focus-loss fix pinned by tests/insights-view.test.mjs, not on those timings. See REVIEW_FINDINGS_LEDGER.md section 8.',
      },
    ],
  };
}

const isMain = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) {
      console.log(USAGE);
    } else if (options.worker) {
      console.log(JSON.stringify(measureOnce(options.samples)));
    } else {
      const report = buildReport(options.samples, options.runs);
      if (options.out) {
        writeFileSync(options.out, `${JSON.stringify(report, null, 2)}\n`);
        const repeatability = report.repeatability
          ? `; max cross-run median delta ${report.repeatability.maxAbsMedianDeltaMs} ms`
          : '';
        console.log(`wrote ${options.out} (runs=${report.runs.length}, samples=${options.samples}${repeatability})`);
      } else {
        console.log(JSON.stringify(report, null, 2));
      }
    }
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`error: ${error.message}`);
      process.exitCode = 2;
    } else {
      console.error(error);
      process.exitCode = 1;
    }
  }
}
