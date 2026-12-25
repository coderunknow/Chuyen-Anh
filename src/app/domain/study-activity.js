// Study-activity heatmap and consistency summary.
//
// WHY THIS IS ITS OWN MODULE. The daily goal (`study-goal.js`) answers "am I
// on target today" and the review forecast answers "what is coming up"; neither
// says anything about the learner's actual study rhythm over time. This module
// answers that third question: how many distinct words the learner practised
// on each of the last several weeks, rendered as a calendar heatmap, together
// with a consistency summary (active days, best day, current and longest streak
// of consecutive study days). It is a pure function of the stored progress
// records and the clock — the same inputs `pool-stats.js` and `study-goal.js`
// are functions of — so it is testable without a browser and never touches
// the DOM.
//
// WHAT "STUDIED ON A DAY" MEANS. Exactly what `study-goal.js#wordsStudiedOnDay`
// means: a word is counted on the local calendar day its `lastReviewed`
// timestamp falls on, and a word practised twice on one day is counted once.
// The day boundary is the same `localDateKey` the goal and the streak use, so
// every derived number agrees about when a day starts. The counting walk is
// done ONCE over the records and bucketed into a day map, not once per day —
// the earlier shape (calling `wordsStudiedOnDay` in a loop) would be
// O(days × records).

import { localDateKey } from './study-goal.js';

// The heatmap default: twelve weeks, the shape the interface renders.
export const ACTIVITY_WEEKS_DEFAULT = 12;

// One local calendar day in milliseconds. Used to walk back from "now".
const DAY_MS = 24 * 60 * 60 * 1000;

// The Monday (00:00 local) of the local week containing `timestamp`.
//
// The heatmap columns align to weekdays, so the grid is a real calendar rather
// than a plain count of the last N days. Aligning to Monday (the ISO week
// start, and the working week in the interface's primary locale) makes the
// columns stable: the same calendar day always lands in the same column.
function mondayOf(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return timestamp;
  date.setHours(0, 0, 0, 0);
  const diff = (date.getDay() + 6) % 7; // days since the week's Monday
  date.setDate(date.getDate() - diff);
  return date.getTime();
}

// One walk over the stored records, bucketing each studied word into the local
// day its `lastReviewed` falls on, restricted to days on or after `startTs`.
//
// Returns a Map<dayKey, Set<recordId>>. The walk follows the same contract as
// `study-goal.js#wordsStudiedOnDay`: an array is not a progress map, inherited
// keys are not records, and a record without a finite `lastReviewed` is not a
// studied word. The difference is the bucketing: this counts every day in the
// window in one pass instead of one pass per day.
// One pass over the records, grouped by the local day each one was last reviewed. The grouping is
// clock-free, so one index serves every window (see `activityHeatmap`) and the daily goal, which
// both count the same records (`study-goal.js#wordsStudiedOnDay`). Callers must not mutate it.
export function buildDayIndex(progressMap) {
  const index = new Map();
  if (!progressMap || typeof progressMap !== 'object' || Array.isArray(progressMap)) return index;
  for (const id in progressMap) {
    if (!Object.hasOwn(progressMap, id)) continue;
    const record = progressMap[id];
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const last = record.lastReviewed;
    if (typeof last !== 'number' || !Number.isFinite(last)) continue;
    const key = localDateKey(last);
    let bucket = index.get(key);
    if (!bucket) { bucket = new Set(); index.set(key, bucket); }
    bucket.add(id);
  }
  return index;
}

function activityDayMap(progressMap, startTs, now, index = null) {
  const map = new Map();
  const startKey = localDateKey(startTs);
  if (index) {
    // Same window rule as the walk below: a day before the grid's first day is not shown.
    for (const [key, bucket] of index) if (key >= startKey) map.set(key, bucket);
    return map;
  }
  if (!progressMap || typeof progressMap !== 'object' || Array.isArray(progressMap)) return map;
  const records = progressMap;
  for (const id in records) {
    if (!Object.hasOwn(records, id)) continue;
    const record = records[id];
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const last = record.lastReviewed;
    if (typeof last !== 'number' || !Number.isFinite(last)) continue;
    const key = localDateKey(last);
    // Restrict to the window: a record studied before the grid starts is not
    // part of the shown rhythm (it still counts towards lifetime figures, which
    // are computed elsewhere).
    if (key < startKey) continue;
    let bucket = map.get(key);
    if (!bucket) { bucket = new Set(); map.set(key, bucket); }
    bucket.add(id);
  }
  return map;
}

// The distinct-words-studied counts for the last `days` local days, newest
// day first. Each entry is `{ key, count }` where `key` is the `YYYY-MM-DD`
// local day key. Days with no studied words are present with `count: 0`, so
// the caller always gets a full-length series (a gap is a fact, not a missing
// entry).
export function activityCounts(progressMap, now = Date.now(), days = ACTIVITY_WEEKS_DEFAULT * 7) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const dayMap = activityDayMap(progressMap, start.getTime(), now);
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = new Date(start.getTime() + i * DAY_MS);
    const key = localDateKey(date.getTime());
    out.push({ key, count: dayMap.get(key) ? dayMap.get(key).size : 0 });
  }
  // Newest first: index 0 is today, so a caller can read the streak off the
  // front of the array without reversing it.
  return out.reverse();
}

// The consistency summary over a newest-first series from `activityCounts`.
//
// `currentStreak` counts consecutive active days ending at index 0 (today).
// If today has no studied words the current streak is 0: a streak that ended
// yesterday is not a streak that is still going, and reporting it would claim
// activity the learner did not do today. `longestStreak` is the longest run of
// consecutive active days anywhere in the series, and `best` is the day with
// the most studied words. Both streaks are bounded by the window shown, so a
// longer real streak that began before the grid is reported as "within the
// window" rather than silently truncated to a number that looks exact.
export function activitySummary(counts) {
  const series = Array.isArray(counts) ? counts : [];
  let total = 0;
  let activeDays = 0;
  let best = 0;
  let bestKey = '';
  let longest = 0;
  let run = 0;
  for (let i = 0; i < series.length; i++) {
    const count = Number(series[i] && series[i].count);
    const key = series[i] && series[i].key ? series[i].key : '';
    total += Number.isFinite(count) ? count : 0;
    const active = Number.isFinite(count) && count > 0;
    if (active) {
      activeDays += 1;
      run += 1;
      if (run > longest) longest = run;
      if (count > best) { best = count; bestKey = key; }
    } else {
      run = 0;
    }
  }
  // `currentStreak` is the run of consecutive active days that ENDS at today
  // (index 0 of the newest-first series). It is counted forward from index 0
  // into the older days, not read off the trailing run: the trailing run ends
  // at the oldest day, which is a different streak. A streak that ended
  // yesterday is 0, because today has no studied words.
  let current = 0;
  for (let i = 0; i < series.length; i++) {
    const count = Number(series[i] && series[i].count);
    if (Number.isFinite(count) && count > 0) current += 1;
    else break;
  }
  return {
    total,
    activeDays,
    best,
    bestKey,
    avgPerActive: activeDays ? Math.round(total / activeDays) : 0,
    currentStreak: current,
    longestStreak: longest,
    windowDays: series.length
  };
}

// The calendar grid for the heatmap.
//
// Returns `{ weeks, max, total, activeDays, firstKey, lastKey }` where `weeks`
// is an array of `weeks` rows, each a row of 7 cells oldest→newest, so the
// grid reads left-to-right, top-to-bottom as a calendar. The grid is aligned
// to Monday columns and always ends on the Sunday of the current week; today
// (if it is not a Sunday) sits in the last row.
//
// A cell is `{ key, count, level, dow }`: `count` is the distinct words
// studied that day, `dow` is the weekday index (0=Sunday, 6=Saturday) for
// column labels, and `level` is the 0–4 intensity used to colour it. The level
// is relative to the window's own maximum, so the palette always uses its full
// range regardless of the learner's absolute volume: `level` is 0 for an empty
// day and `ceil(count / max * 4)` (capped at 4) for an active one. When the
// window has no activity at all `max` is 0 and every level is 0.
export function activityHeatmap(progressMap, now = Date.now(), weeks = ACTIVITY_WEEKS_DEFAULT, index = null) {
  const safeWeeks = Math.max(1, Math.floor(weeks));
  // The grid spans `safeWeeks` Monday-aligned weeks, ending on the Sunday of the
  // CURRENT week. Start on the Monday of the current week and walk back
  // (weeks - 1) whole weeks, so the grid is rectangular, column-aligned, and
  // always ends on the coming Sunday — today sits in the last row.
  const start = mondayOf(now) - (safeWeeks - 1) * 7 * DAY_MS;
  const dayMap = activityDayMap(progressMap, start, now, index);
  const cells = [];
  let max = 0;
  let total = 0;
  let activeDays = 0;
  for (let i = 0; i < safeWeeks * 7; i++) {
    const ts = start + i * DAY_MS;
    const key = localDateKey(ts);
    const bucket = dayMap.get(key);
    const count = bucket ? bucket.size : 0;
    if (count > max) max = count;
    total += count;
    if (count > 0) activeDays += 1;
    cells.push({ key, count, dow: new Date(ts).getDay() });
  }
  const rows = [];
  for (let r = 0; r < safeWeeks; r++) {
    rows.push(cells.slice(r * 7, r * 7 + 7).map(cell => ({
      key: cell.key,
      count: cell.count,
      dow: cell.dow,
      level: cell.count === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil(cell.count / max * 4)))
    })));
  }
  return { weeks: rows, max, total, activeDays, firstKey: cells[0].key, lastKey: cells[cells.length - 1].key };
}
