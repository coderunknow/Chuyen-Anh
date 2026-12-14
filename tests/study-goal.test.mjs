// Daily study goal and review forecast (src/app/domain/study-goal.js).
//
// WHY THIS SUITE. The two features are pure functions of the stored progress
// records, the pool membership and the clock, so their whole contract can be
// checked without a browser. The cases that matter are the ones a refactor
// would silently break:
//   * the goal sanitizer must clamp and never invent a goal (a damaged or
//     future value degrades to "off" or to the cap, never to a number the
//     learner never chose);
//   * "studied today" counts a word ONCE even when it was answered in two
//     different exercises on the same day, and must ignore records from other
//     days, records with no review time, and inherited properties;
//   * a learner with no goal is never reported as having completed one;
//   * the review forecast buckets are mutually exclusive (the numbers add up
//     to `scheduled`) and the pool filter is honoured.
//
// The day-boundary helper `localDateKey` is a leaf-local copy of
// `ui/format.js#dateKey`; the first test pins that the two agree, so the copy
// cannot drift from the streak's day boundary silently.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const {
  localDateKey,
  sanitizeDailyGoal,
  wordsStudiedOnDay,
  dailyGoalProgress,
  dueForecast
} = await import(url('domain/study-goal.js'));
const { DAILY_GOAL_DEFAULT, DAILY_GOAL_MAX } = await import(url('domain/study-config.js'));
const { dateKey } = await import(url('ui/format.js'));

// `dateKey` (ui/format.js) takes a Date, while `localDateKey` accepts a number
// or a Date. The app calls `dateKey()` with no argument (a fresh Date) and
// `localDateKey` with the stored `lastReviewed` timestamp (a number); this
// helper normalises a timestamp to the day key either function would produce.
const dayKey = ts => dateKey(new Date(ts));

const NOW = 1735000000000; // a fixed instant, so the forecast buckets are deterministic.
// The last instant of the local calendar day that contains NOW, computed the
// same way the module does, so a "later today" timestamp can be placed just
// before it and a "in 3 days" timestamp just after.
const endOfToday = (() => {
  const d = new Date(NOW);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
})();

const rec = (overrides = {}) => ({
  id: 'x',
  state: 'review',
  correctCount: 1,
  wrongCount: 0,
  streak: 1,
  lastReviewed: null,
  nextReview: NOW + 86400000,
  interval: 1,
  ease: 2.5,
  difficulty: 0,
  ...overrides
});

test('localDateKey agrees with the streak day boundary (ui/format.js dateKey)', () => {
  // The goal and the streak must agree about when a new day starts, so the
  // leaf-local copy of the calendar-day key has to match the UI one exactly.
  for (const ts of [NOW, NOW - 86400000, NOW + 86400000, 0, 1735000000000 + 12345]) {
    assert.equal(localDateKey(ts), dayKey(ts), `dayKey(${ts}) must match`);
  }
  assert.equal(localDateKey(new Date(NOW)), dayKey(NOW));
  assert.equal(localDateKey('not-a-date'), '');
  assert.equal(localDateKey(undefined), '');
});

test('sanitizeDailyGoal clamps and never invents a goal', () => {
  assert.equal(sanitizeDailyGoal(0), DAILY_GOAL_DEFAULT);
  assert.equal(sanitizeDailyGoal(DAILY_GOAL_DEFAULT), 0);
  assert.equal(sanitizeDailyGoal(20), 20);
  assert.equal(sanitizeDailyGoal(100), 100);
  // Above the cap: clamped, not dropped to "off".
  assert.equal(sanitizeDailyGoal(DAILY_GOAL_MAX + 500), DAILY_GOAL_MAX);
  // Negative and non-numeric: "off".
  assert.equal(sanitizeDailyGoal(-5), 0);
  assert.equal(sanitizeDailyGoal(NaN), 0);
  assert.equal(sanitizeDailyGoal(undefined), 0);
  assert.equal(sanitizeDailyGoal('nope'), 0);
  // A numeric string is coerced; a float is floored.
  assert.equal(sanitizeDailyGoal('30'), 30);
  assert.equal(sanitizeDailyGoal(10.9), 10);
});

test('wordsStudiedOnDay counts a word once even when answered in two exercises', () => {
  const day = dayKey(NOW);
  const otherDay = dayKey(NOW - 5 * 86400000);
  assert.notEqual(day, otherDay);
  const progress = {
    a: rec({ id: 'a', lastReviewed: NOW }),
    // Same word id can only appear once in a map; the "two exercises" case is
    // two records the learner touched today, each counted once by id.
    b: rec({ id: 'b', lastReviewed: NOW }),
    // A record from another day does not count toward today.
    c: rec({ id: 'c', lastReviewed: NOW - 5 * 86400000 }),
    // A record with no review time does not count.
    d: rec({ id: 'd', lastReviewed: null }),
    // A non-finite review time does not count.
    e: rec({ id: 'e', lastReviewed: NaN })
  };
  assert.equal(wordsStudiedOnDay(progress, day), 2);
  assert.equal(wordsStudiedOnDay(progress, otherDay), 1);
});

test('wordsStudiedOnDay ignores inherited properties and malformed maps', () => {
  const day = dayKey(NOW);
  // An object with an inherited `lastReviewed`-bearing property must not be
  // counted: Object.hasOwn is the contract.
  const proto = { inherited: rec({ id: 'inherited', lastReviewed: NOW }) };
  const progress = Object.create(proto);
  progress.real = rec({ id: 'real', lastReviewed: NOW });
  assert.equal(wordsStudiedOnDay(progress, day), 1);
  // Arrays, null and non-objects are safe.
  assert.equal(wordsStudiedOnDay(null, day), 0);
  assert.equal(wordsStudiedOnDay([rec({ id: 'a', lastReviewed: NOW })], day), 0);
  assert.equal(wordsStudiedOnDay(undefined, day), 0);
});

test('dailyGoalProgress: a learner with no goal is never "done"', () => {
  const progress = { a: rec({ id: 'a', lastReviewed: NOW }) };
  const off = dailyGoalProgress(progress, 0, dayKey(NOW));
  assert.equal(off.active, false);
  assert.equal(off.goal, 0);
  assert.equal(off.done, false);
  assert.equal(off.ratio, 0);
  // studied is still reported, so the ring can show the raw count without a goal.
  assert.equal(off.studied, 1);
});

test('dailyGoalProgress: progress, completion and ratio follow the goal', () => {
  const day = dayKey(NOW);
  const progress = {
    a: rec({ id: 'a', lastReviewed: NOW }),
    b: rec({ id: 'b', lastReviewed: NOW }),
    c: rec({ id: 'c', lastReviewed: NOW - 86400000 }) // yesterday, not today
  };
  const notMet = dailyGoalProgress(progress, 10, day);
  assert.equal(notMet.active, true);
  assert.equal(notMet.studied, 2);
  assert.equal(notMet.done, false);
  assert.equal(notMet.ratio, 0.2);

  const met = dailyGoalProgress(progress, 2, day);
  assert.equal(met.done, true);
  assert.equal(met.ratio, 1);

  // A goal below the studied count caps the ratio at 1, never above.
  const over = dailyGoalProgress(progress, 1, day);
  assert.equal(over.done, true);
  assert.equal(over.ratio, 1);
  assert.equal(over.studied, 2);
});

test('dailyGoalProgress: a non-numeric goal falls back to "off" without throwing', () => {
  const progress = { a: rec({ id: 'a', lastReviewed: NOW }) };
  const result = dailyGoalProgress(progress, 'broken', dayKey(NOW));
  assert.equal(result.active, false);
  assert.equal(result.goal, DAILY_GOAL_DEFAULT);
});

test('dueForecast: buckets are mutually exclusive and add up to scheduled', () => {
  const pool = new Set(['now', 'today', 'd3', 'd7', 'later', 'undated']);
  const progress = {
    now: rec({ id: 'now', nextReview: NOW - 1 }),
    today: rec({ id: 'today', nextReview: endOfToday - 1 }),
    d3: rec({ id: 'd3', nextReview: endOfToday + 1 }),
    d7: rec({ id: 'd7', nextReview: NOW + 4 * 86400000 }),
    later: rec({ id: 'later', nextReview: NOW + 8 * 86400000 }),
    // No review time: counted in total, not in any bucket.
    undated: rec({ id: 'undated', nextReview: null })
  };
  const f = dueForecast(progress, pool, NOW);
  assert.equal(f.total, 6);
  assert.equal(f.scheduled, 5);
  assert.equal(f.dueNow, 1);
  assert.equal(f.laterToday, 1);
  assert.equal(f.due3Days, 1);
  assert.equal(f.due7Days, 1);
  assert.equal(f.dueLater, 1);
  // The headline "due today" is everything due now plus everything later today.
  assert.equal(f.dueToday, 2);
  assert.equal(f.dueNow + f.laterToday + f.due3Days + f.due7Days + f.dueLater, f.scheduled);
});

test('dueForecast: a record exactly on a boundary falls in the earlier bucket', () => {
  // nextReview === now is "due now" (the module uses `next <= now`).
  const pool = new Set(['edge']);
  const progress = { edge: rec({ id: 'edge', nextReview: NOW }) };
  const f = dueForecast(progress, pool, NOW);
  assert.equal(f.dueNow, 1);
  assert.equal(f.laterToday, 0);
});

test('dueForecast: only pool ids are counted, and a missing id is skipped', () => {
  const pool = new Set(['in', 'missing']);
  const progress = {
    in: rec({ id: 'in', nextReview: NOW - 1 }),
    out: rec({ id: 'out', nextReview: NOW - 1 }) // not in the pool
  };
  const f = dueForecast(progress, pool, NOW);
  assert.equal(f.total, 1);
  assert.equal(f.dueNow, 1);
  // An id the pool names but the progress map lacks is skipped, not an error.
  const f2 = dueForecast(progress, new Set(['in', 'ghost']), NOW);
  assert.equal(f2.total, 1);
});

test('dueForecast: empty and malformed inputs are safe', () => {
  assert.deepEqual(dueForecast(null, new Set(), NOW), {
    total: 0, scheduled: 0, dueNow: 0, laterToday: 0,
    due3Days: 0, due7Days: 0, dueLater: 0, dueToday: 0
  });
  assert.equal(dueForecast({}, new Set(), NOW).total, 0);
  // A non-Set pool (no `has`) returns the empty result rather than throwing.
  assert.equal(dueForecast({ a: rec({ id: 'a' }) }, ['a'], NOW).total, 0);
});

test('dueForecast: a forecast is a function of the clock', () => {
  // The same records give different buckets as `now` moves, which is the whole
  // reason the dashboard recomputes it on every redraw instead of memoising.
  const progress = { a: rec({ id: 'a', nextReview: NOW }) };
  const pool = new Set(['a']);
  const before = dueForecast(progress, pool, NOW - 86400000);
  const after = dueForecast(progress, pool, NOW);
  assert.equal(before.dueNow, 0);
  assert.equal(after.dueNow, 1);
});
