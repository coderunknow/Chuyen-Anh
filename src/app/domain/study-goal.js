// Daily study goal and the review forecast.
//
// WHY THIS IS ITS OWN MODULE. Two pieces of derived information have no home:
//   * how many distinct words the learner studied on a given calendar day, and
//     how that compares to a daily target the learner sets;
//   * how the study pool's review schedule is distributed over time, so the
//     dashboard can show what is due now, later today, and in the coming week.
// Both are pure functions of the stored progress records, the pool membership
// and the clock — the same three inputs `pool-stats.js` is a function of — so
// they live together, are testable without a browser, and never touch the DOM.
//
// THE DAILY GOAL IS A STUDY CONFIG FIELD, NOT A NEW STORE. The target lives in
// `studyConfig.dailyGoal` (persisted through the existing `chuyen-anh.study.v1`
// config, sanitized by `sanitizeStudyConfig`). Nothing here writes storage; the
// view reads the target from the live config and calls `dailyGoalProgress`.
//
// WHAT "STUDIED TODAY" MEANS. A word is counted as studied on a day when its
// `lastReviewed` timestamp lands on that calendar day. `lastReviewed` is set by
// `updateProgress` on every graded first-pass turn, so this is the number of
// distinct headwords the learner actually practised — not the number of
// answers, and not the number of turns (a word answered twice in one day is
// counted once). The day boundary is the local calendar day, the same one the
// study streak uses (`ui/format.js#dateKey`), so the goal and the streak agree
// about when a new day starts.

import { DAILY_GOAL_DEFAULT, DAILY_GOAL_MAX, DAILY_GOAL_MIN } from './study-config.js';

// The local-day key of a timestamp, in `YYYY-MM-DD` form. It is defined here
// (a leaf-friendly copy) so this module stays a pure function of its arguments
// and does not import the UI formatting layer; `tests/study-goal.test.mjs`
// pins that it agrees with `ui/format.js#dateKey` for the same input, so the
// two copies cannot drift apart silently.
export function localDateKey(timestamp) {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// The last instant of the local calendar day that contains `timestamp`.
function endOfDay(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return timestamp;
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

// Coerces an arbitrary stored value to a valid daily goal: a non-finite or
// non-positive value is "off" (0); a positive value is floored and clamped to
// the cap. A goal above the cap is clamped, not rejected — a stored goal that
// is merely larger than the documented maximum is still a goal the learner
// set, and silently dropping it to 0 would turn an achievable target into "no
// goal" without any signal.
export function sanitizeDailyGoal(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DAILY_GOAL_DEFAULT;
  const goal = Math.floor(number);
  if (goal <= DAILY_GOAL_MIN) return DAILY_GOAL_MIN;
  return Math.min(DAILY_GOAL_MAX, goal);
}

// The number of distinct headwords whose last graded review landed on `dayKey`.
// Walks the stored records directly (the same O(records) walk `pool-stats.js`
// uses) and counts an id once, so a word answered in two different exercises
// on the same day is still one studied word.
export function wordsStudiedOnDay(progressMap, dayKey) {
  // An array is an object, so the `typeof` check alone would let a `for...in`
  // walk its numeric indices as if they were record ids. Guard it explicitly:
  // the contract is "count the records of a progress map", and a list is not
  // one. (`pool-stats.js` is safe here only because it iterates the pool's id
  // set rather than the map's keys; this walk iterates the keys, so it needs
  // the guard itself.)
  if (!progressMap || typeof progressMap !== 'object' || Array.isArray(progressMap)) return 0;
  const records = progressMap;
  const seen = new Set();
  for (const id in records) {
    // `Object.hasOwn` keeps inherited properties (e.g. a record under
    // `__proto__`) from being counted as a studied word.
    if (!Object.hasOwn(records, id)) continue;
    const record = records[id];
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const last = record.lastReviewed;
    if (typeof last !== 'number' || !Number.isFinite(last)) continue;
    if (localDateKey(last) !== dayKey) continue;
    seen.add(id);
  }
  return seen.size;
}

// The goal, the progress toward it, and whether it is complete.
//
// `ratio` is 0 when the goal is off, so a caller can render an empty ring
// rather than a ring that claims full completion for a learner who never asked
// for a goal. `done` is only true when a goal is active and the count has
// reached it, so a learner with no goal is never told they "finished" a goal
// they do not have.
export function dailyGoalProgress(progressMap, goal, dayKey, index = null) {
  const safeGoal = sanitizeDailyGoal(goal);
  // `index` (study-activity.js#buildDayIndex) answers the same count without a walk.
  const studied = index ? (index.get(dayKey)?.size ?? 0) : wordsStudiedOnDay(progressMap, dayKey);
  const active = safeGoal > 0;
  return {
    goal: safeGoal,
    studied,
    active,
    done: active && studied >= safeGoal,
    ratio: active ? Math.min(1, studied / safeGoal) : 0
  };
}

// How the study pool's review schedule is distributed over the next week.
//
// The forecast is a function of the clock, exactly like the pool stats' `due`
// count: a card becomes due while the tab stays open, so a forecast computed
// once and memoised without a time component is wrong the moment the clock
// crosses a review time. Callers that render it pass the current time.
//
// The buckets are mutually exclusive so the numbers can be added without
// double-counting, and `dueToday` is the headline the dashboard shows:
// everything due now plus everything that becomes due before the day ends.
// `scheduled` counts the pool records that carry a real review time; a record
// with no `nextReview` (a brand-new card, or one whose record was damaged) is
// in `total` but not `scheduled` and so in no bucket.
export function dueForecast(progressMap, poolIds, now = Date.now()) {
  const result = {
    total: 0,
    scheduled: 0,
    dueNow: 0,
    laterToday: 0,
    due3Days: 0,
    due7Days: 0,
    dueLater: 0,
    dueToday: 0
  };
  if (!progressMap || typeof progressMap !== 'object') return result;
  if (!poolIds || typeof poolIds.has !== 'function') return result;
  const records = progressMap;
  const endToday = endOfDay(now);
  const day3 = now + 3 * 24 * 60 * 60 * 1000;
  const day7 = now + 7 * 24 * 60 * 60 * 1000;
  for (const id of poolIds) {
    if (!Object.hasOwn(records, id)) continue;
    const record = records[id];
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    result.total += 1;
    const next = record.nextReview;
    if (typeof next !== 'number' || !Number.isFinite(next)) continue;
    result.scheduled += 1;
    if (next <= now) result.dueNow += 1;
    else if (next <= endToday) result.laterToday += 1;
    else if (next <= day3) result.due3Days += 1;
    else if (next <= day7) result.due7Days += 1;
    else result.dueLater += 1;
  }
  result.dueToday = result.dueNow + result.laterToday;
  return result;
}
