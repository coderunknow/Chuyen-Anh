// P3 A/B benchmark for the five deferred performance threads on PR #121 (ledger rows
// 21, 24, 25, 26, 28). Reproducible version of the 2026-12-25 browser paired A/B: the
// parts that are pure computation are measured here in Node (the same modules the app
// ships); the Insights chart redraw (row 25) is DOM-bound and is reported as measured
// in the browser harness recorded in REVIEW_FINDINGS_LEDGER.md, not re-measured here.
//
// Method per item: warm-up rounds, then paired samples with alternating order (A/B on
// even iterations, B/A on odd) so machine drift is shared between the two arms.
// Reports median and p95 in milliseconds plus the count of pairs where B was faster.
// Every item asserts functional parity (deep equality of A and B outputs); a parity
// failure exits non-zero and no timing claim is made for that item.
//
// Usage: node scripts/perf_p3_ab.mjs [--out docs/perf/P3_AB_2026-12-26.json]

import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

import { calculateXp } from '../src/app/domain/timer-and-progress.js';
import {
  createSignalsCache,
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

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 26, 10, 0, 0);
const SAMPLES = 31;

// Deterministic PRNG so the fixture is identical on every run and machine.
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

function stats(samples) {
  const sorted = [...samples].sort((x, y) => x - y);
  const at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return { medianMs: at(0.5), p95Ms: at(0.95), minMs: sorted[0] };
}

function timed(fn) {
  const start = performance.now();
  const result = fn();
  return { ms: performance.now() - start, result };
}

// Paired A/B with alternating order. `parity` compares the two outputs.
function ab({ name, a, b, parity, samples = SAMPLES, warmup = 5 }) {
  for (let i = 0; i < warmup; i += 1) { a(); b(); }
  const aSamples = [];
  const bSamples = [];
  let wins = 0;
  let aOut;
  let bOut;
  for (let i = 0; i < samples; i += 1) {
    let ra;
    let rb;
    if (i % 2 === 0) {
      ra = timed(a); rb = timed(b);
    } else {
      rb = timed(b); ra = timed(a);
    }
    aSamples.push(ra.ms);
    bSamples.push(rb.ms);
    if (rb.ms < ra.ms) wins += 1;
    aOut = ra.result;
    bOut = rb.result;
  }
  assert.ok(parity(aOut, bOut), `${name}: A/B outputs differ`);
  const sa = stats(aSamples);
  const sb = stats(bSamples);
  return {
    item: name,
    samples,
    a: sa,
    b: sb,
    medianDeltaMs: sb.medianMs - sa.medianMs,
    medianDeltaPct: sa.medianMs > 0 ? ((sb.medianMs - sa.medianMs) / sa.medianMs) * 100 : null,
    bFasterPairs: wins,
    parity: 'equal',
  };
}

const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);

// ---------------------------------------------------------------------------
// Fixture: 3,485 progress records over an 8,852-entry deck (the shape the
// 2026-12-25 browser harness seeded), deterministic across runs.
// ---------------------------------------------------------------------------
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
const dayKey = (() => {
  const d = new Date(NOW - DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();

const results = [];

// ---------------------------------------------------------------------------
// Row 26 — XP aggregation. A: the walk as shipped. B: the hypothetical cached
// read (the total computed once, then returned). B is the upper bound of what
// any generation-keyed cache could save; if that bound is negligible, caching
// cannot pay for its invalidation risk.
// ---------------------------------------------------------------------------
const xpTotal = calculateXp({ progressMap: progress });
results.push(ab({
  name: '26-xp-aggregation',
  a: () => calculateXp({ progressMap: progress }),
  b: () => xpTotal,
  parity: (x, y) => x === y,
}));

// ---------------------------------------------------------------------------
// Row 24 — study-signal memoisation. A: a fresh walk every call (the pre-cache
// behaviour, via the same compute the redraw caches use). B: the shipped
// cache hit inside its validity window.
// ---------------------------------------------------------------------------
const walkSignals = key => visibleSignals(evaluateStudySignals({
  progress: key.progress, poolIds: key.poolIds, rowsById: key.rowsById,
  language: key.language, now: key.now, validity: key.validity || {},
}), key.dismissals);
const signalKey = {
  progress, generation: 1, poolIds, rowsById, language: 'vi', dismissals: {}, now: NOW,
};
{
  const caches = createRedrawCaches();
  caches.signals(signalKey); // prime
  results.push(ab({
    name: '24-signals-memoization',
    a: () => walkSignals(signalKey),
    b: () => caches.signals(signalKey),
    parity: eq,
  }));
  // The exported cache factory itself, exercised directly for the record.
  const probe = createSignalsCache((key, validity) => walkSignals({ ...key, validity }));
  probe(signalKey);
  assert.equal(probe(signalKey), probe(signalKey), 'cache factory returns the memoised rows');
}

// ---------------------------------------------------------------------------
// Row 28 — dashboard activity + daily goal. A: both walks per call, as before
// the shared day index. B: the same two reads against one index built once
// (build cost reported separately; it is paid once per progress generation).
// ---------------------------------------------------------------------------
{
  const index = buildDayIndex(progress);
  const buildSample = timed(() => buildDayIndex(progress));
  results.push(ab({
    name: '28-dashboard-activity',
    a: () => ({
      heat: activityHeatmap(progress, NOW, ACTIVITY_WEEKS_DEFAULT),
      goal: dailyGoalProgress(progress, 10, dayKey),
    }),
    b: () => ({
      heat: activityHeatmap(progress, NOW, ACTIVITY_WEEKS_DEFAULT, index),
      goal: dailyGoalProgress(progress, 10, dayKey, index),
    }),
    parity: eq,
  }));
  results[results.length - 1].dayIndexBuildMsSample = buildSample.ms;
}

// ---------------------------------------------------------------------------
// Row 21 — mock-pool retention. A: compose from pools retained in memory (the
// shipped behaviour). B: rebuild the pools and then compose, which is what a
// lazy design pays on every composition. Pool building here uses pre-parsed
// questions, so B understates the real re-parse cost; the direction of the
// comparison is what matters.
// ---------------------------------------------------------------------------
{
  const profile = getExamProfile('chuyen-anh-grade10');
  const records = [];
  const questionsByRecord = new Map();
  const keysByRecord = new Map();
  for (let r = 0; r < 40; r += 1) {
    const recordId = `rec${r}`;
    records.push({
      id: recordId,
      contentSha256: String(r).padStart(64, '0'),
      markdown: '',
      source: `https://example.test/${recordId}`,
      quality: 'curated-domain-verified',
      answers: 'curated',
      year: 2024,
      province: 'Hà Nội',
      unitLabel: `Unit ${r}`,
    });
    const questions = [];
    const keys = [];
    for (let q = 0; q < 30; q += 1) {
      const questionId = `${recordId}-q${q}`;
      questions.push({
        id: questionId, number: q + 1, section: 'LEXICO', prompt: `prompt ${questionId}`,
        instruction: '', responseType: 'choice',
        options: ['A', 'B', 'C', 'D'].map(label => ({ id: `choice-${label}`, label, text: `option ${label}` })),
        sourceLine: 1, flags: [], extractionStatus: 'parsed',
      });
      keys.push({ questionId, scorable: true, candidates: ['choice-A'], verificationStatus: 'curated_verified' });
    }
    questionsByRecord.set(recordId, questions);
    keysByRecord.set(recordId, keys);
  }
  const buildPools = () => buildMockPools({
    records,
    questionsFor: record => questionsByRecord.get(record.id),
    keysFor: record => keysByRecord.get(record.id),
  });
  const retainedPools = buildPools();
  const compose = pools => composeMock({
    mode: 'random-across-papers', seed: 42, profile, params: { count: 20 }, pools,
  });
  const itemIds = composed => composed.items.map(item => item.sourceQuestionId);
  results.push(ab({
    name: '21-mock-pool-retention',
    a: () => compose(retainedPools),
    b: () => compose(buildPools()),
    parity: (x, y) => eq(itemIds(x), itemIds(y)),
  }));
}

// Row 25 (Insights partial redraw) is DOM-bound: no Node timing is claimed for
// it. The browser paired A/B recorded in REVIEW_FINDINGS_LEDGER.md
// (2026-12-25) is the evidence of record for that row.

const report = {
  schema: 'p3-ab-v1',
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpus: (await import('node:os')).cpus().length,
  },
  fixture: { progressRecords: 3485, deckEntries: 8852, mockPapers: 40, mockQuestionsPerPaper: 30 },
  method: 'paired samples, alternating order, median/p95; parity asserted per item',
  results,
  notMeasuredInNode: [
    {
      item: '25-insights-partial-redraw',
      reason: 'DOM-bound partial update; see the browser paired A/B in REVIEW_FINDINGS_LEDGER.md (2026-12-25).',
    },
  ],
};

const outArg = process.argv.indexOf('--out');
if (outArg > 0 && process.argv[outArg + 1]) {
  writeFileSync(process.argv[outArg + 1], `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify(report, null, 2));
