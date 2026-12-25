#!/usr/bin/env node
/**
 * F0: two-device offline conflict prototype, in a test harness only.
 *
 * Roadmap Track 5 / SY-01 (P0) and DP-23 "Gate": compare each per-data-class rule
 * against the scenario it exists to survive, and confirm or revise the rule table in
 * `docs/v1.1.0/ARCHITECTURE_PROPOSAL_V1.1.0.md` section 7.
 *
 * This is NOT a sync engine. It writes nothing, contacts nothing, and is never
 * imported by application code. It exists so the table stops being a proposal.
 *
 * Every scenario runs twice:
 *
 *   1. under the DP-23 rule for that class, which must lose nothing;
 *   2. under universal last-write-wins by timestamp — the strategy the owner rejected
 *      as a universal rule (answer 52) — which must lose something. If the control
 *      also loses nothing, the scenario is not proving anything and is reported as
 *      inconclusive rather than as a pass.
 *
 * Classes and their rules (DP-23 rev 2):
 *   review/learning events  append-only, union by client event ID, idempotent
 *   exam attempts/results   write-once after submission; a correction is a new record
 *                           that references the original
 *   favourites and flags    set with add/remove tombstones, add-wins when concurrent
 *   scheduler state         derived: rebuilt by replaying review events
 *   preferences/settings    per-field last-write-wins with a hybrid logical clock
 *   anything else           not synced until classified
 *
 * Usage:
 *   node scripts/sync_conflict_prototype.mjs --write <path>
 *   node scripts/sync_conflict_prototype.mjs           # print the verdict document
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Hybrid logical clock: (counter, ts, deviceId). Total order via lexicographic compare. */
export function compareClock(a, b) {
  for (const key of ['counter', 'ts', 'deviceId']) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
  }
  return 0;
}

/** `a` happened-before `b` when the origin of `b` had already observed `a`. */
export function happensBefore(a, b) {
  return (b.observed || []).includes(a.id);
}

export function concurrent(a, b) {
  return !happensBefore(a, b) && !happensBefore(b, a);
}

/**
 * Deterministic ordering for append-only logs: clock, then id. Never "which device
 * wrote last" — that is the universal overwrite the owner rejected.
 */
function byClockThenId(left, right) {
  const byClock = compareClock(left.clock, right.clock);
  return byClock !== 0 ? byClock : left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

// ---------------------------------------------------------------- class rules

/** Review/learning events: append-only union, deduplicated by client-generated ID. */
export function mergeReviewEvents(a, b) {
  const seen = new Map();
  for (const event of [...a, ...b]) {
    if (seen.has(event.id)) continue; // idempotent upload: the second copy is dropped
    seen.set(event.id, event);
  }
  return [...seen.values()].sort(byClockThenId);
}

/**
 * Exam attempts: write-once. Identical duplicates deduplicate silently; the same
 * attempt ID carrying a different payload is a conflict that is *reported*, never
 * resolved by overwriting one learner record with another.
 */
export function mergeExamAttempts(a, b) {
  const byId = new Map();
  const conflicts = [];
  for (const attempt of [...a, ...b]) {
    const existing = byId.get(attempt.id);
    if (!existing) {
      byId.set(attempt.id, attempt);
      continue;
    }
    if (JSON.stringify(existing) === JSON.stringify(attempt)) continue; // idempotent
    conflicts.push({ id: attempt.id, kept: existing, rejected: attempt });
  }
  return { attempts: [...byId.values()].sort(byClockThenId), conflicts };
}

/**
 * Favourites/flags: add and remove tombstones, add-wins when the two operations are
 * concurrent. An add that the other device had *seen* before removing is a genuine
 * later removal and does lose — only a race between two devices that never saw each
 * other is decided in the add's favour, because losing an explicit add silently is
 * the failure DP-23 names.
 */
export function mergeFavourites(a, b) {
  const ops = [...a, ...b];
  const items = new Map();
  for (const op of ops) {
    if (!items.has(op.item)) items.set(op.item, []);
    const list = items.get(op.item);
    if (list.some((existing) => existing.id === op.id)) continue; // idempotent
    list.push(op);
  }
  const state = [];
  for (const [item, list] of items) {
    const adds = list.filter((op) => op.op === 'add');
    const removes = list.filter((op) => op.op === 'remove');
    let present;
    let reason;
    if (!removes.length) {
      present = true;
      reason = 'only adds';
    } else if (!adds.length) {
      present = false;
      reason = 'only tombstones';
    } else {
      const beaten = removes.some(
        (remove) => adds.some((add) => happensBefore(add, remove)),
      );
      const races = adds.some((add) =>
        removes.some((remove) => concurrent(add, remove)),
      );
      present = !beaten || races;
      reason = races ? 'concurrent add and remove: add wins' : 'a remove that saw the add';
    }
    state.push({ item, present, reason });
  }
  return state.sort((x, y) => (x.item < y.item ? -1 : x.item > y.item ? 1 : 0));
}

/**
 * Scheduler state: never merged field by field, always derived by replaying the
 * union of review events for the card. Two devices holding different derived states
 * must converge on the state the full event set produces.
 */
export function deriveSchedulerState(events) {
  const byCard = new Map();
  for (const event of [...events].sort(byClockThenId)) {
    const card = byCard.get(event.cardId) || { cardId: event.cardId, reviews: 0, correct: 0, ease: 2.5 };
    card.reviews += 1;
    if (event.correct) card.correct += 1;
    card.ease = Math.max(1.3, Math.min(3.0, card.ease + (event.correct ? 0.1 : -0.2)));
    byCard.set(event.cardId, card);
  }
  return [...byCard.values()].sort((x, y) => (x.cardId < y.cardId ? -1 : 1));
}

/**
 * Preferences: per-field LWW by hybrid logical clock. Unrelated fields never interact.
 *
 * `perField` records *which device's clock won each field* rather than "local"/"remote",
 * so the result is identical whichever device is passed first. A merge log that changed
 * meaning with the argument order could not be compared between two devices.
 */
export function mergePreferences(a, b) {
  const fields = new Set([...Object.keys(a.values || {}), ...Object.keys(b.values || {})]);
  const merged = {};
  const perField = {};
  for (const field of fields) {
    const left = a.values ? a.values[field] : undefined;
    const right = b.values ? b.values[field] : undefined;
    const leftClock = a.clocks ? a.clocks[field] : undefined;
    const rightClock = b.clocks ? b.clocks[field] : undefined;
    let chosen;
    let chosenClock;
    if (left === undefined) {
      chosen = right;
      chosenClock = rightClock;
    } else if (right === undefined) {
      chosen = left;
      chosenClock = leftClock;
    } else if (compareClock(leftClock, rightClock) >= 0) {
      chosen = left;
      chosenClock = leftClock;
    } else {
      chosen = right;
      chosenClock = rightClock;
    }
    merged[field] = chosen;
    perField[field] = chosenClock ? chosenClock.deviceId : null;
  }
  return { values: merged, perField };
}

/** Only classified data is projected for sync; anything else never leaves the device. */
export const CLASSIFIED = new Set([
  'reviewEvents', 'examAttempts', 'favourites', 'flags',
  'schedulerState', 'preferences',
]);

export function syncProjection(document) {
  const emitted = {};
  const withheld = [];
  for (const key of Object.keys(document)) {
    if (CLASSIFIED.has(key)) emitted[key] = document[key];
    else withheld.push(key);
  }
  return { emitted, withheld };
}

/**
 * Universal last-write-wins by timestamp. Kept only as the negative control: every
 * class is fed through it and must show a loss, otherwise the scenario proves nothing.
 */
export function mergeUniversalLWW(local, remote) {
  return compareClock(local.clock, remote.clock) >= 0 ? local.payload : remote.payload;
}

// ------------------------------------------------------------------ scenarios

function clock(counter, ts, deviceId) {
  return { counter, ts, deviceId };
}

function scenarioRecord(id, dataClass, rule, dp23Result, controlResult) {
  const lossUnderRule = Boolean(dp23Result.lost);
  const lossUnderControl = Boolean(controlResult.lost);
  let verdict;
  if (lossUnderRule) verdict = 'revised';
  else if (!lossUnderControl) verdict = 'inconclusive';
  else verdict = 'confirmed';
  return {
    id,
    dataClass,
    rule,
    dp23: { lost: lossUnderRule, detail: dp23Result.detail || 'nothing lost' },
    universalLwwControl: {
      lost: lossUnderControl,
      detail: controlResult.detail || 'nothing lost',
    },
    verdict,
    notes: lossUnderRule
      ? 'The DP-23 rule lost data; the table needs a revision.'
      : !lossUnderControl
        ? 'Universal last-write-wins did not lose anything here, so this scenario does not discriminate; treat the rule as untested rather than confirmed.'
        : 'The DP-23 rule preserved what universal last-write-wins destroyed.',
  };
}

function missing(expected, actual) {
  const actualIds = new Set(actual.map((x) => JSON.stringify(x)));
  return expected.filter((x) => !actualIds.has(JSON.stringify(x)));
}

export function runScenarios() {
  const out = [];

  // --- S1: review events recorded offline on both devices ------------------
  {
    const a = [
      { id: 'ev-1', cardId: 'w1', correct: true, clock: clock(3, 100, 'A') },
      { id: 'ev-2', cardId: 'w2', correct: false, clock: clock(4, 101, 'A') },
    ];
    const b = [
      { id: 'ev-3', cardId: 'w3', correct: true, clock: clock(2, 99, 'B') },
      { id: 'ev-1', cardId: 'w1', correct: true, clock: clock(3, 100, 'A') }, // duplicate upload
    ];
    const merged = mergeReviewEvents(a, b);
    const lost = missing([...a, ...b], merged);
    // Control: the device that wrote last hands over its whole log.
    const lww = mergeUniversalLWW(
      { clock: clock(4, 101, 'A'), payload: a },
      { clock: clock(2, 99, 'B'), payload: b },
    );
    const lwwLost = missing([...a, ...b], lww);
    out.push(scenarioRecord(
      'S1-review-events-offline-both-devices',
      'review/learning events',
      'append-only union by client event ID, idempotent upload',
      { lost: lost.length > 0, detail: lost.length ? `dropped ${lost.map((e) => e.id).join(',')}` : `${merged.length} events, duplicate collapsed` },
      { lost: lwwLost.length > 0, detail: lwwLost.length ? `dropped ${lwwLost.map((e) => e.id).join(',')}` : 'nothing lost' },
    ));
  }

  // --- S2: exam attempts, idempotent duplicates and a correction -----------
  {
    const original = { id: 'att-1', score: 24, total: 40, clock: clock(5, 200, 'A') };
    const duplicate = { ...original };
    const a = [original];
    const b = [duplicate];
    const first = mergeExamAttempts(a, b);
    const tampered = { id: 'att-1', score: 40, total: 40, clock: clock(9, 400, 'B') };
    const second = mergeExamAttempts(a, [tampered]);
    const correction = { id: 'att-2', corrects: 'att-1', score: 25, total: 40, clock: clock(9, 401, 'B') };
    const third = mergeExamAttempts([original], [correction]);

    const idempotentOk = first.conflicts.length === 0 && first.attempts.length === 1;
    const writeOnceOk = second.conflicts.length === 1
      && second.attempts[0].score === 24
      && second.conflicts[0].rejected.score === 40;
    const correctionOk = third.conflicts.length === 0 && third.attempts.length === 2
      && third.attempts.some((x) => x.id === 'att-2' && x.corrects === 'att-1');

    const lww = mergeUniversalLWW(
      { clock: clock(9, 400, 'B'), payload: [tampered] },
      { clock: clock(5, 200, 'A'), payload: [original] },
    );
    const lwwLost = lww[0].score === 40; // the historical record was replaced

    out.push(scenarioRecord(
      'S2-exam-attempt-write-once',
      'exam attempts and results',
      'write-once after submission; a correction is a new record referencing the original',
      {
        lost: !(idempotentOk && writeOnceOk && correctionOk),
        detail: !idempotentOk
          ? 'duplicate attempt was not collapsed'
          : !writeOnceOk
            ? 'a differing payload overwrote the submitted record instead of being reported'
            : 'correction recorded as a new attempt referencing the original',
      },
      { lost: lwwLost, detail: lwwLost ? 'submitted score 24 replaced by 40' : 'nothing lost' },
    ));
  }

  // --- S3: favourite added on A while removed on B, neither side saw the other
  {
    const add = { id: 'op-a1', item: 'w7', op: 'add', observed: [], clock: clock(6, 300, 'A') };
    const remove = { id: 'op-b1', item: 'w7', op: 'remove', observed: [], clock: clock(7, 301, 'B') };
    const raced = mergeFavourites([add], [remove]);
    const racedKept = raced.find((x) => x.item === 'w7');

    // Control for this branch: B's stale snapshot (favourite absent) overwrites A's add.
    const lwwKept = mergeUniversalLWW(
      { clock: clock(7, 301, 'B'), payload: [] },
      { clock: clock(6, 300, 'A'), payload: [{ item: 'w7', present: true }] },
    );
    const lwwLost = lwwKept.length === 0;

    // Sequential case: the remove *saw* the add, so it is a real later removal.
    const observedRemove = { id: 'op-b2', item: 'w7', op: 'remove', observed: ['op-a1'], clock: clock(8, 302, 'B') };
    const sequential = mergeFavourites([add], [observedRemove]);
    const sequentialCorrect = sequential.find((x) => x.item === 'w7').present === false;

    out.push(scenarioRecord(
      'S3-favourite-concurrent-add-and-remove',
      'favourites and flags',
      'set with add and remove tombstones; add wins when the two operations are concurrent',
      {
        lost: !(racedKept && racedKept.present && sequentialCorrect),
        detail: racedKept && racedKept.present
          ? sequentialCorrect
            ? `concurrent add kept (${racedKept.reason}); an observed later remove still removes`
            : 'a remove that saw the add was wrongly kept'
          : 'the concurrent add was dropped',
      },
      { lost: lwwLost, detail: lwwLost ? 'device A add vanished under the stale snapshot' : 'nothing lost' },
    ));
  }

  // --- S4: scheduler state derived by replay, not by picking a device ------
  {
    const base = [
      { id: 'ev-1', cardId: 'w1', correct: true, clock: clock(1, 10, 'A') },
      { id: 'ev-2', cardId: 'w1', correct: false, clock: clock(2, 11, 'A') },
    ];
    const offA = { id: 'ev-3', cardId: 'w1', correct: true, clock: clock(5, 50, 'A') };
    const offB = { id: 'ev-4', cardId: 'w1', correct: true, clock: clock(6, 51, 'B') };

    const stateA = deriveSchedulerState([...base, offA]);
    const stateB = deriveSchedulerState([...base, offB]);
    const merged = deriveSchedulerState([...base, offA, offB]);
    const devicesAgree = JSON.stringify(merged) === JSON.stringify(deriveSchedulerState([...base, offB, offA]));
    const derivedOk = devicesAgree && merged[0].reviews === 4;

    const lwwState = mergeUniversalLWW(
      { clock: clock(6, 51, 'B'), payload: stateB },
      { clock: clock(5, 50, 'A'), payload: stateA },
    );
    const lwwLost = JSON.stringify(lwwState) !== JSON.stringify(merged);

    out.push(scenarioRecord(
      'S4-scheduler-derived-by-replay',
      'scheduler state',
      'derived: rebuilt by replaying the union of review events for the card',
      {
        lost: !derivedOk,
        detail: derivedOk
          ? `replay of 4 events on both devices, identical state (device A alone saw ${stateA[0].reviews})`
          : 'devices disagree after merge, or the replay dropped an event',
      },
      { lost: lwwLost, detail: lwwLost ? `picked one device's state (${lwwState[0].reviews} reviews) instead of the replayed 4` : 'nothing lost' },
    ));
  }

  // --- S5: preferences, per-field LWW vs whole-object LWW ------------------
  {
    const a = { values: { theme: 'dark', language: 'vi', cefr: 'B2' }, clocks: { theme: clock(3, 100, 'A'), language: clock(1, 90, 'A'), cefr: clock(1, 90, 'A') } };
    const b = { values: { theme: 'light', language: 'en', cefr: 'B2' }, clocks: { theme: clock(1, 90, 'B'), language: clock(4, 101, 'B'), cefr: clock(1, 90, 'B') } };
    const merged = mergePreferences(a, b);
    const kept = merged.values.theme === 'dark' && merged.values.language === 'en' && merged.values.cefr === 'B2';
    // Whole-object LWW: the later device's entire preference bag replaces the other's,
    // which silently reverts the theme the first device chose.
    const lwwBag = mergeUniversalLWW(
      { clock: clock(4, 101, 'B'), payload: b.values },
      { clock: clock(3, 100, 'A'), payload: a.values },
    );
    const lwwLost = lwwBag.theme !== 'dark' || lwwBag.language !== 'en';

    out.push(scenarioRecord(
      'S5-preferences-per-field',
      'preferences and settings',
      'per-field last-write-wins with a hybrid logical clock',
      {
        lost: !kept,
        detail: kept
          ? `theme from A (${merged.values.theme}) and language from B (${merged.values.language}) both survive`
          : `a field was reverted: ${JSON.stringify(merged.values)}`,
      },
      { lost: lwwLost, detail: lwwLost ? `whole-object LWW produced ${JSON.stringify(lwwBag)}` : 'nothing lost' },
    ));
  }

  // --- S6: unclassified data must never be projected for sync -------------
  {
    const document = {
      reviewEvents: [{ id: 'ev-1' }],
      preferences: { values: { theme: 'dark' } },
      draftExperiment: { flag: true },
      localOnlyScratch: 'x',
    };
    const projection = syncProjection(document);
    const ruleOk = projection.withheld.length === 2
      && !('draftExperiment' in projection.emitted)
      && !('localOnlyScratch' in projection.emitted);
    const naive = Object.keys(document);
    const controlLost = naive.includes('draftExperiment') || naive.includes('localOnlyScratch');

    out.push(scenarioRecord(
      'S6-unclassified-not-synced',
      'unclassified',
      'not synced until classified',
      {
        lost: !ruleOk,
        detail: ruleOk
          ? `withheld ${projection.withheld.join(', ')}; emitted ${Object.keys(projection.emitted).join(', ')}`
          : 'an unclassified field reached the sync projection',
      },
      { lost: controlLost, detail: controlLost ? 'a naive projection emitted every key' : 'nothing lost' },
    ));
  }

  return out;
}

/** Convergence properties the rules must satisfy regardless of merge order. */
export function runProperties() {
  const a = [
    { id: 'ev-1', cardId: 'w1', correct: true, clock: clock(1, 10, 'A') },
    { id: 'ev-2', cardId: 'w1', correct: false, clock: clock(2, 11, 'B') },
  ];
  const b = [
    { id: 'ev-3', cardId: 'w2', correct: true, clock: clock(3, 12, 'C') },
  ];
  const c = [
    { id: 'ev-2', cardId: 'w1', correct: false, clock: clock(2, 11, 'B') },
    { id: 'ev-4', cardId: 'w2', correct: false, clock: clock(4, 13, 'A') },
  ];
  const ab = mergeReviewEvents(a, b);
  const ba = mergeReviewEvents(b, a);
  const abc = mergeReviewEvents(ab, c);
  const cba = mergeReviewEvents(c, mergeReviewEvents(b, a));
  const idempotent = JSON.stringify(mergeReviewEvents(ab, ab)) === JSON.stringify(ab);
  return [
    {
      id: 'P1-commutative',
      holds: JSON.stringify(ab) === JSON.stringify(ba),
      detail: 'merge(a, b) === merge(b, a) for review events',
    },
    {
      id: 'P2-associative',
      holds: JSON.stringify(abc) === JSON.stringify(cba),
      detail: 'merge order across three devices does not change the result',
    },
    {
      id: 'P3-idempotent',
      holds: idempotent,
      detail: 're-applying the same payload changes nothing (idempotent upload)',
    },
    (() => {
      // The event with the earliest clock is exactly the one whole-state LWW drops;
      // an append-only union must still carry it after any merge order.
      const all = [...a, ...b];
      const earliest = [...all].sort(byClockThenId)[0];
      const mergedIds = new Set(mergeReviewEvents(a, b).map((event) => event.id));
      return {
        id: 'P4-no-universal-timestamp-overwrite',
        holds: mergedIds.size === all.length && mergedIds.has(earliest.id),
        detail: `the earliest-clock event (${earliest.id}) survives a merge that also carries every later one`,
      };
    })(),
  ];
}

export function buildVerdict() {
  const scenarios = runScenarios();
  const properties = runProperties();

  const byClass = new Map();
  for (const scenario of scenarios) {
    const entry = byClass.get(scenario.dataClass) || {
      dataClass: scenario.dataClass,
      rule: scenario.rule,
      scenarios: [],
      verdict: 'confirmed',
    };
    entry.scenarios.push(scenario.id);
    if (scenario.verdict === 'revised') entry.verdict = 'revised';
    else if (scenario.verdict === 'inconclusive' && entry.verdict === 'confirmed') {
      entry.verdict = 'untested';
    }
    byClass.set(scenario.dataClass, entry);
  }

  const ruleTable = [...byClass.values()];
  const lossesUnderRule = scenarios.filter((s) => s.dp23.lost).length;
  const lossesUnderControl = scenarios.filter((s) => s.universalLwwControl.lost).length;
  const inconclusive = scenarios.filter((s) => s.verdict === 'inconclusive').length;
  const revised = ruleTable.filter((row) => row.verdict === 'revised').length;
  const propertyFailures = properties.filter((p) => !p.holds).length;

  return {
    schema: 'f0-conflict-prototype/1',
    generatedBy: 'scripts/sync_conflict_prototype.mjs',
    scope: 'test harness only; nothing here is wired to application code or to a server',
    protocol: {
      rules: 'DP-23 rev 2',
      table: 'docs/v1.1.0/ARCHITECTURE_PROPOSAL_V1.1.0.md section 7',
      trigger: 'roadmap SY-01 / Track 5 (F0), parallel from the start; does not wait for Phase B',
    },
    ruleTable,
    scenarios,
    properties,
    summary: {
      scenarios: scenarios.length,
      lossesUnderDp23Rule: lossesUnderRule,
      lossesUnderUniversalLwwControl: lossesUnderControl,
      inconclusive,
      classesRequiringRevision: revised,
      propertyFailures,
      universalLwwIsNotFitAsARule: lossesUnderControl > 0,
    },
    verdict: revised > 0 || propertyFailures > 0
      ? 'REVISE'
      : inconclusive > 0
        ? 'CONFIRM WITH GAPS'
        : 'CONFIRMED',
    limitations: [
      'Simulation on synthetic two-device histories: the repository holds no real learner-usage data (DP-24), and no server is contacted.',
      'Concurrency is modelled by observed-event sets, not by wall clocks, so "concurrent" means neither device had seen the other operation.',
      'Hybrid logical clocks are simulated; no network partition, clock skew beyond the scenarios, or partial upload failure is exercised here.',
      'Favourites resolve concurrent add-and-remove to add-wins; this is the choice DP-23 left to F0 and it is the one this harness tests.',
    ],
  };
}

function main(argv) {
  const document = buildVerdict();
  const json = `${JSON.stringify(document, null, 2)}\n`;
  const writeIndex = argv.indexOf('--write');
  if (writeIndex !== -1 && argv[writeIndex + 1]) {
    const target = path.resolve(ROOT, argv[writeIndex + 1]);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, json);
    const s = document.summary;
    console.log(`wrote ${path.relative(ROOT, target)}: ${document.verdict} `
      + `| ${s.scenarios} scenarios | DP-23 losses ${s.lossesUnderDp23Rule} `
      + `| universal-LWW losses ${s.lossesUnderUniversalLwwControl} `
      + `| revisions ${s.classesRequiringRevision} | property failures ${s.propertyFailures}`);
    return 0;
  }
  console.log(json.trimEnd());
  return 0;
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main(process.argv.slice(2)));
}
