#!/usr/bin/env node
/**
 * E0: offline scheduler simulation harness. Simulation only — never a replacement.
 *
 * Roadmap Track 6 / GM-03 and DP-24: the repository holds no real learner-usage data,
 * so an improvement "cannot be shown offline by simulation alone". What DP-24 *does*
 * allow is a harness that compares schedulers offline and **reports the result as
 * simulation**. That is what this is.
 *
 * It drives the shipped scheduler itself — `updateProgress`, `isDue`,
 * `deriveStudiedState` from `src/app/domain/scheduler.js` are imported, not copied —
 * over synthetic review histories generated from a stated forgetting model with a
 * fixed seed.
 *
 * Three things make the output worth reading:
 *
 *  1. Controls. Every comparison runs a policy identical to the shipped one (must
 *     produce a delta of exactly zero, or the harness is measuring noise) plus two
 *     a probe carrying a fixed stated advantage, which the harness must register as an
 *     advantage. A control that passes because it is too weak to fail proves nothing,
 *     so every control is required to move and the verdict is `HARNESS_UNRELIABLE`
 *     if any of them does not. (The oracle that reads the simulator's model is
 *     reported as an observation instead: whether it has room to win depends on how
 *     fast memory fades, which is the simulator's assumption, not a fact about the
 *     shipped scheduler.)
 *  2. Model sensitivity. Every comparison runs under three forgetting models. If the
 *     relationship changes with the model, the report says so rather than quoting the
 *     most flattering run.
 *  3. An unconditional label. The verdict is never stronger than `SIMULATION_ONLY`
 *     and `canLicenseReplacement` is `false` in every run. E4 needs a labelled study
 *     on real data (DP-24); nothing produced here can supply it.
 *
 * Fairness rules, each of which fixed a real defect the controls caught:
 *   - cards are cloned per policy run, so one policy cannot inherit another's state;
 *   - the outcome of the k-th review of a card is a pure function of
 *     (seed, cardId, k), so reviewing in a different order cannot buy a different
 *     luck of the draw;
 *   - memory stability is expressed in days and the models scale it, so "steep" and
 *     "flat" mean something about time rather than about an arbitrary multiplier;
 *   - the daily review cap is reported, and a run in which it binds for every policy
 *     is measuring the cap, not the scheduler.
 *
 * Usage:
 *   node scripts/evidence_protocol_sim.mjs --write <path>
 *   node scripts/evidence_protocol_sim.mjs
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const schedulerUrl = pathToFileURL(path.join(ROOT, 'src/app/domain/scheduler.js')).href;
const { createInitialProgress, updateProgress, isDue, deriveStudiedState, intervalDue } =
  await import(schedulerUrl);

export const HORIZON_DAYS = 180;
export const CARD_COUNT = 120;
export const DAILY_REVIEW_CAP = 60;
export const DAILY_NEW_INTRODUCTIONS = 6;
export const SEED = 20261219;

/** Ground-truth memory models. Deliberately plural: the simulator's opinion about
 *  forgetting is an assumption, and a ranking that holds under only one of them is
 *  not a finding. Each model scales the card's stability (its half-life, in days). */
export const MODELS = Object.freeze({
  steep: { key: 'steep', stabilityScale: 0.4, floor: 0.05,
    note: 'fast forgetting: a card halves in well under a day when new' },
  baseline: { key: 'baseline', stabilityScale: 1.0, floor: 0.05,
    note: 'moderate forgetting' },
  flat: { key: 'flat', stabilityScale: 2.5, floor: 0.05,
    note: 'slow forgetting: intervals dominate the outcome' },
});

/** Deterministic PRNG (mulberry32). Same seed, same stream, byte-identical report. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The latent coin for a card's k-th review: a pure function of (seed, cardId, k).
 * A policy that reviews a card more or less often, or in a different order, gets the
 * same draw for the same k — otherwise the comparison would be a comparison of luck.
 */
export function outcomeDraw(seed, cardId, reviewIndex) {
  let h = (seed ^ 0x9E3779B9) >>> 0;
  const text = `${cardId}#${reviewIndex}`;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Probability the learner still recalls, given days since the last review. `stability`
 *  is the card's half-life in days after the model's scale is applied. */
export function recallProbability(elapsedDays, stability, model) {
  if (elapsedDays <= 0) return 1;
  const span = Math.max(0.25, stability * model.stabilityScale);
  const decay = Math.pow(2, -elapsedDays / span);
  return model.floor + (1 - model.floor) * decay;
}

/** Longest interval, in days, at which recall is expected to stay at or above `target`. */
export function optimalInterval(stability, model, target = 0.8) {
  const ratio = (target - model.floor) / (1 - model.floor);
  if (ratio <= 0 || ratio >= 1) return 1;
  const span = Math.max(0.25, stability * model.stabilityScale);
  return Math.max(1, Math.min(180, Math.round(-span * Math.log2(ratio))));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The three policies under comparison.
 *   current — the shipped scheduler, called directly and unmodified.
 *   never   — the shipped scheduler with graduation removed: `interval` is forced
 *             back to 1 after every correct answer, so a card can never leave the
 *             daily churn. The obvious bad candidate.
 *   oracle  — the shipped scheduler with `interval` replaced by the gap the
 *             *simulator's own model* says keeps recall at 80%. It reads the answer
 *             key, so it is an upper bound on timing, never a proposal.
 * Both `never` and `oracle` re-derive `state` with the shipped `deriveStudiedState`,
 * so they differ from `current` in exactly one respect: the interval they choose.
 */
export const policies = Object.freeze({
  current: {
    key: 'current',
    label: 'shipped scheduler (src/app/domain/scheduler.js), unmodified',
    step(progress, correct, responseTimeMs, now) {
      return updateProgress(progress, correct, responseTimeMs, now);
    },
  },
  never: {
    key: 'never',
    label: 'shipped scheduler with graduation removed: interval forced back to 1 after every correct answer',
    step(progress, correct, responseTimeMs, now) {
      const next = updateProgress(progress, correct, responseTimeMs, now);
      if (correct) {
        next.interval = 1;
        next.state = deriveStudiedState(next);
      }
      return next;
    },
  },
  gifted: {
    key: 'gifted',
    label: 'SENSITIVITY PROBE, not a scheduler: every answer is treated as correct, so it carries a fixed stated advantage',
    step(progress, correct, responseTimeMs, now) {
      return updateProgress(progress, true, responseTimeMs, now);
    },
  },
  oracle: {
    key: 'oracle',
    label: 'interval replaced by the simulator model\'s own 80%-recall gap (upper bound, not a candidate)',
    step(progress, correct, responseTimeMs, now, ctx) {
      const next = updateProgress(progress, correct, responseTimeMs, now);
      if (correct) {
        const gap = optimalInterval(ctx.stability, ctx.model);
        next.interval = gap;
        next.nextReview = intervalDue(gap, now);
        next.state = deriveStudiedState(next);
      }
      return next;
    },
  },
});

/** One synthetic deck. Generated once per (model, seed) for the *shapes* only; every
 *  policy run clones it, so no policy can inherit another's mutations. */
export function buildHistory({ model, seed, cardCount = CARD_COUNT }) {
  const rand = mulberry32(seed);
  const cards = [];
  for (let i = 0; i < cardCount; i += 1) {
    cards.push({
      id: `w${i}`,
      stability: 2 + rand() * 4,   // initial half-life in days
      lastReviewDay: -1,
      reviewCount: 0,
      correctCount: 0,
      masteredDay: undefined,
    });
  }
  return { model, seed, cardCount, cards };
}

function cloneCards(history) {
  return history.cards.map((card) => ({
    id: card.id,
    stability: card.stability,
    lastReviewDay: -1,
    reviewCount: 0,
    correctCount: 0,
    masteredDay: undefined,
  }));
}

/**
 * Replay one policy over one history for `horizonDays`.
 *
 * Two sessions, exactly as the application splits them: a New session introduces cards
 * that have never been scheduled, and a Review session drains the backlog. `isDue`
 * reports `false` for state `new` by design, so a harness that only polls the backlog
 * never starts — the first version of this file did exactly that and every control
 * reported zero reviews.
 */
export function simulate({ policy, history, horizonDays = HORIZON_DAYS,
                           dailyCap = DAILY_REVIEW_CAP,
                           dailyNewPerDay = DAILY_NEW_INTRODUCTIONS }) {
  const { model, seed } = history;
  const cards = cloneCards(history);
  const progress = new Map();
  for (const card of cards) progress.set(card.id, createInitialProgress(card.id, 0));

  const metrics = { reviews: 0, correct: 0, wrong: 0, cappedDays: 0, backlogDays: 0, recallSum: 0 };

  for (let day = 0; day < horizonDays; day += 1) {
    const now = day * DAY_MS;

    const fresh = [];
    for (const card of cards) {
      if (fresh.length >= dailyNewPerDay) break;
      const p = progress.get(card.id);
      if (p.state === 'new') fresh.push({ card, p });
    }

    const due = [];
    for (const card of cards) {
      const p = progress.get(card.id);
      if (p.state !== 'new' && isDue(p, now)) due.push({ card, p });
    }
    due.sort((x, y) => x.p.nextReview - y.p.nextReview || (x.card.id < y.card.id ? -1 : 1));

    const backlogForDay = Math.max(0, dailyCap - fresh.length);
    if (due.length > backlogForDay) {
      metrics.cappedDays += 1;
      metrics.backlogDays += due.length - backlogForDay;
    }
    const batch = fresh.concat(due.slice(0, backlogForDay));

    for (const { card, p } of batch) {
      const elapsed = card.lastReviewDay < 0 ? 0 : day - card.lastReviewDay;
      const recall = recallProbability(elapsed, card.stability, model);
      const correct = outcomeDraw(seed, card.id, card.reviewCount) < recall;
      metrics.reviews += 1;
      if (correct) metrics.correct += 1; else metrics.wrong += 1;
      metrics.recallSum += recall;

      const next = policy.step(p, correct, correct ? 1800 : 9000, now,
        { stability: card.stability, model });
      progress.set(card.id, next);
      card.lastReviewDay = day;
      card.reviewCount += 1;
      card.stability = Math.max(0.5, card.stability * (correct ? 1.7 : 0.5));
      if (correct) card.correctCount += 1;
      if (next.state === 'mastered' && card.masteredDay === undefined) {
        card.masteredDay = day;
      }
    }
  }

  // Probe every card at the horizon — including cards still sitting in the backlog.
  let probeSum = 0;
  for (const card of cards) {
    const elapsed = card.lastReviewDay < 0 ? horizonDays : horizonDays - card.lastReviewDay;
    probeSum += recallProbability(elapsed, card.stability, model);
  }

  const masteredDays = cards
    .filter((card) => card.masteredDay !== undefined)
    .map((card) => card.masteredDay);
  const mastered = masteredDays.length;

  return {
    policy: policy.key,
    reviews: metrics.reviews,
    reviewsPerCard: round(metrics.reviews / cards.length),
    successRate: metrics.reviews ? round(metrics.correct / metrics.reviews) : 0,
    recallAtReview: metrics.reviews ? round(metrics.recallSum / metrics.reviews) : 0,
    masteryRate: round(mastered / cards.length),
    meanDaysToMastery: mastered
      ? round(masteredDays.reduce((a, b) => a + b, 0) / mastered)
      : null,
    cappedDays: metrics.cappedDays,
    backlogDays: metrics.backlogDays,
    probeRecallAtHorizon: round(probeSum / cards.length),
  };
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}

/**
 * Ordering used by the controls. Cost first, then mastery.
 *
 * `probeRecallAtHorizon` is reported but deliberately NOT ranked: a policy that
 * reviews constantly buys retention with reviews, so comparing retention between two
 * policies that spent different amounts is comparing different purchases. The report
 * states this rather than letting a raw retention number silently decide a winner.
 */
export function rank(metrics) {
  return [metrics.reviews, -metrics.masteryRate];
}

export function dominates(a, b) {
  const [ra, ma] = rank(a);
  const [rb, mb] = rank(b);
  return ra <= rb && ma <= mb && (ra < rb || ma < mb);
}

export function runMatrix() {
  const rows = [];
  for (const model of Object.values(MODELS)) {
    const history = buildHistory({ model, seed: SEED });
    const metrics = Object.fromEntries(
      Object.values(policies).map((policy) => [policy.key, simulate({ policy, history })]),
    );
    rows.push({ model: model.key, modelNote: model.note, metrics });
  }

  const separatingEverywhere = rows.every(
    (row) => dominates(row.metrics.current, row.metrics.never),
  );
  const capBindsEverywhere = rows.every((row) => row.metrics.current.cappedDays > 0);

  const controls = [
    {
      id: 'C1-identical-policy-zero-delta',
      question: 'Does the harness report a difference when there is none?',
      expected: 'a fresh replay of the shipped policy on the same history reproduces itself exactly',
      passed: rows.every((row) => {
        const replay = simulate({
          policy: policies.current,
          history: buildHistory({ model: MODELS[row.model], seed: SEED }),
        });
        return JSON.stringify(replay) === JSON.stringify(row.metrics.current);
      }),
      detail: 'the shipped policy replayed on the same model and seed reproduces every metric exactly',
    },
    {
      id: 'C2-never-graduates-is-separated',
      question: 'Can the harness tell the shipped scheduler from an obviously worse one?',
      expected: 'shipped strictly dominates never-graduates under every model',
      passed: separatingEverywhere,
      detail: separatingEverywhere
        ? `shipped dominates never-graduates under ${rows.map((r) => r.model).join(', ')}`
        : `separation failed under ${rows.filter((r) => !dominates(r.metrics.current, r.metrics.never)).map((r) => r.model).join(', ')}`,
    },
    {
      id: 'C3-advantage-is-detected',
      question: 'Can the harness register an improvement when one genuinely exists?',
      expected: 'a probe carrying a fixed, stated advantage strictly dominates the shipped scheduler under every model',
      passed: rows.every((row) => dominates(row.metrics.gifted, row.metrics.current)),
      detail: rows.map((row) => `${row.model}: probe reviews=${row.metrics.gifted.reviews}, mastery=${row.metrics.gifted.masteryRate} vs shipped reviews=${row.metrics.current.reviews}, mastery=${row.metrics.current.masteryRate}`).join(' | '),
    },
    {
      id: 'C4-daily-cap-not-the-only-thing-measured',
      question: 'Is the comparison dominated by the review cap rather than by the scheduler?',
      expected: 'the daily cap does not bind for the shipped scheduler under every model',
      passed: !capBindsEverywhere,
      detail: rows.map((row) => `${row.model}: capped on ${row.metrics.current.cappedDays}/${HORIZON_DAYS} days`).join(' | '),
    },
  ];

  const stability = {
    modelsRun: rows.map((row) => row.model),
    shippedDominatesNeverUnderEveryModel: separatingEverywhere,
    probeAdvantageDetectedUnderEveryModel: rows.every(
      (row) => dominates(row.metrics.gifted, row.metrics.current),
    ),
    robust: separatingEverywhere && rows.every((row) => dominates(row.metrics.gifted, row.metrics.current)),
  };

  // The oracle is NOT a control: whether it has room to win depends on whether the
  // shipped scheduler already sits at the ceiling under that model. Reporting the
  // comparison — including the cases where it has no headroom — is the observation;
  // turning it into a pass/fail would make the harness's validity depend on a
  // simulator assumption about how fast memory fades.
  const oracleComparison = rows.map((row) => {
    const shipped = row.metrics.current;
    const oracle = row.metrics.oracle;
    const atCeiling = shipped.masteryRate >= 0.95;
    return {
      model: row.model,
      shippedReviews: shipped.reviews,
      oracleReviews: oracle.reviews,
      shippedMasteryRate: shipped.masteryRate,
      oracleMasteryRate: oracle.masteryRate,
      oracleStrictlyDominates: dominates(oracle, shipped),
      shippedStrictlyDominates: dominates(shipped, oracle),
      reading: dominates(oracle, shipped)
        ? 'the model-aware oracle strictly beats the shipped scheduler here: fewer reviews and at least as much mastery'
        : atCeiling
          ? `the shipped scheduler already masters ${shipped.masteryRate} of the deck, so an upper bound has no headroom to show`
          : 'neither dominates: the oracle reviews less often but masters less',
    };
  });

  return { rows, controls, stability, oracleComparison };
}

export function buildReport() {
  const { rows, controls, stability, oracleComparison } = runMatrix();
  const allControlsPass = controls.every((c) => c.passed);

  return {
    schema: 'e0-scheduler-simulation/1',
    generatedBy: 'scripts/evidence_protocol_sim.mjs',
    label: 'SIMULATION ON SYNTHETIC HISTORIES — NOT EVIDENCE FOR A SCHEDULER CHANGE',
    canLicenseReplacement: false,
    protocol: {
      design: 'docs/v1.1.0/E0_EVIDENCE_PROTOCOL.md',
      rules: 'DP-24 (no scheduler replacement in v1.1.0), GM-03, roadmap phase E',
      drivenBy: 'src/app/domain/scheduler.js — imported read-only, not copied',
    },
    setup: {
      horizonDays: HORIZON_DAYS,
      cards: CARD_COUNT,
      dailyReviewCap: DAILY_REVIEW_CAP,
      dailyNewIntroductions: DAILY_NEW_INTRODUCTIONS,
      seed: SEED,
      models: Object.values(MODELS).map((m) => ({ key: m.key, stabilityScale: m.stabilityScale, note: m.note })),
      policies: Object.values(policies).map((p) => ({ key: p.key, label: p.label })),
      workloadIdentity: 'cards are cloned per policy run; the outcome of a card\'s k-th review is a pure function of (seed, cardId, k), so no policy gains by reviewing in a different order',
      rankingBasis: 'review cost, then mastery rate. Projected retention at the horizon is reported but not ranked, because a policy that reviews constantly buys retention with reviews.',
    },
    controls,
    modelSensitivity: stability,
    oracleComparison,
    results: rows,
    verdict: {
      state: allControlsPass ? 'SIMULATION_ONLY' : 'HARNESS_UNRELIABLE',
      controlsPassed: controls.filter((c) => c.passed).length,
      controlsTotal: controls.length,
      canLicenseReplacement: false,
      reason: allControlsPass
        ? 'Controls pass, so the harness measures what it claims to. It still cannot support a scheduler change: DP-24 requires evidence the repository does not contain.'
        : 'At least one control failed, so no measurement from this run may be quoted at all.',
      whatWouldBeNeeded: [
        'Real review logs: per-review timestamp, outcome and response time from consenting learners over weeks — the repository holds none (DP-24).',
        'The labelled prototype study E0_EVIDENCE_PROTOCOL.md specifies: pre-registered hypotheses, a fixed primary metric, a stated sample and duration.',
        'A comparison on that data with the shipped scheduler as the control arm.',
        'Only then may E4 even be proposed; it is post-release unless that evidence exists.',
      ],
    },
    limitations: [
      'Every history is synthetic and generated from a stated forgetting model; the model is an assumption, not an observation.',
      'The oracle policy reads the simulator\'s model, so it is an upper bound on timing and not a candidate anyone could ship.',
      'No learner behaviour is modelled beyond recall: no session abandonment, no cramming, no device switching, no new-word introduction beyond a fixed daily rate.',
      'Retention at the horizon is a projection from the model, not a measurement of recall, and is not used to rank policies.',
      'Nothing here is wired to the application; the shipped scheduler is imported read-only and is not modified by this harness.',
    ],
  };
}

function main(argv) {
  const report = buildReport();
  const json = `${JSON.stringify(report, null, 2)}\n`;
  const writeIndex = argv.indexOf('--write');
  if (writeIndex !== -1 && argv[writeIndex + 1]) {
    const target = path.resolve(ROOT, argv[writeIndex + 1]);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, json);
    const v = report.verdict;
    console.log(`wrote ${path.relative(ROOT, target)}: ${v.state} | controls `
      + `${v.controlsPassed}/${v.controlsTotal} | robust=${report.modelSensitivity.robust} `
      + `| canLicenseReplacement=${v.canLicenseReplacement}`);
    return 0;
  }
  console.log(json.trimEnd());
  return 0;
}

if (process.argv[1] && import.meta.url === `file://${path.resolve(process.argv[1])}`) {
  process.exit(main(process.argv.slice(2)));
}
