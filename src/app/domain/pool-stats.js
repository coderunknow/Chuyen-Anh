// Pool statistics: the counts every study surface promises.
//
// WHY THIS IS ITS OWN MODULE. The numbers used to be computed inside createApp,
// so the only way to check them was to read the source text of the app. They are
// a pure function of three things — the stored progress records, the membership
// of the pool being described, and the clock — and the clock matters: a card
// becomes due while the tab stays open, so a count that is memoised without a
// time component is wrong the moment the clock crosses a review time.
//
// WHAT IT COUNTS. `total` is the number of stored records inside the pool, the
// state buckets count those records by state, `correct`/`wrong` sum the stored
// answer counters, `due` counts the records whose review time has passed, and
// `accuracy`/`learned` are derived from them. A record with an unusable state
// still counts towards `total` (it is a studied word the interface cannot
// classify) but towards no state bucket, exactly as before.

import { VALID_STATES } from '../core/state-and-storage.js';
import { isDue } from './scheduler.js';

// The state buckets the interface counts, in the order the panels use them.
export const POOL_STATE_KEYS = Object.freeze(['new', 'learning', 'weak', 'review', 'mastered']);

// Due-ness is a function of the clock, so a memoised count must not outlive the
// minute it was computed in. A card whose `nextReview` passes while the app is
// open would otherwise keep being reported as "not due" until the learner
// answered something else and the progress generation moved.
export const POOL_STATS_MINUTE_MS = 60000;

// The bucket a timestamp belongs to. Exported so the rule is testable on its own.
export function poolStatsMinute(now = Date.now()) {
  return Math.floor(now / POOL_STATS_MINUTE_MS);
}

// One walk over the pool's progress records.
//
// The walk follows the POOL, not the progress map. The map holds a record for
// every vocabulary row (8,112 of them) while the pool is the CEFR-filtered
// study population (about 3,020 rows), and every consumer of these numbers asks
// about a pool. Walking the pool therefore does less work than walking the map,
// and — the reason the numbers moved at all — it allocates nothing: the earlier
// version called `Object.entries(progress)`, which builds one two-element array
// per stored record on every redraw.
//
// The pool is a set of row ids and the progress map is keyed by those same ids,
// so the record of a pool id is the record stored under it. `Object.hasOwn`
// keeps inherited properties out: `progress['__proto__']` would otherwise be
// counted as a record of the app's prototype.
export function computePoolStats(progressMap, poolIds, now = Date.now()) {
  const stats = { total: 0, new: 0, learning: 0, weak: 0, review: 0, mastered: 0, due: 0, correct: 0, wrong: 0 };
  const records = progressMap && typeof progressMap === 'object' ? progressMap : {};
  if (poolIds && typeof poolIds[Symbol.iterator] === 'function') {
    for (const id of poolIds) {
      if (!Object.hasOwn(records, id)) continue;
      const record = records[id];
      if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
      stats.total += 1;
      const state = record.state;
      if (VALID_STATES.has(state)) stats[state] += 1;
      if (Number.isFinite(record.correctCount) && record.correctCount > 0) stats.correct += record.correctCount;
      if (Number.isFinite(record.wrongCount) && record.wrongCount > 0) stats.wrong += record.wrongCount;
      if (isDue(record, now)) stats.due += 1;
    }
  }
  stats.accuracy = stats.correct + stats.wrong
    ? Math.round(stats.correct / (stats.correct + stats.wrong) * 100)
    : 0;
  stats.learned = stats.total - stats.new;
  return stats;
}

// The memoised accessor the application uses.
//
// ONE ENTRY PER POOL. The deck-wide figures and the study-pool figures are two
// different populations, and a single slot made them evict each other: one
// redraw asked for both, so the same walk ran twice for the same answer.
//
// The entry is invalidated by three things, and by nothing else:
//   * the pool identity — a different population is a different answer;
//   * the progress object identity — an import, a reset or a cross-tab reload
//     rebinds it to a different map;
//   * the progress generation — a graded answer or a match resolution mutates
//     the map in place, so the identity stays the same while the content moves;
//   * the minute — due-ness depends on the clock, not on the stored records.
//
// The returned object is shared and read-only by contract: consumers read the
// counts, they never mutate them.
export function createPoolStatsCache({ clock = () => Date.now() } = {}) {
  const byPool = new WeakMap();
  return function poolStats(poolIds, progressMap, generation = 0) {
    const now = clock();
    const minute = poolStatsMinute(now);
    if (!poolIds || typeof poolIds !== 'object') return computePoolStats(progressMap, poolIds, now);
    const cached = byPool.get(poolIds);
    if (cached
      && cached.progress === progressMap
      && cached.generation === generation
      && cached.minute === minute) {
      return cached.stats;
    }
    const stats = computePoolStats(progressMap, poolIds, now);
    byPool.set(poolIds, { progress: progressMap, generation, minute, stats });
    return stats;
  };
}
