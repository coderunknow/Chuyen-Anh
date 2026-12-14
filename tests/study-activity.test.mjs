// Tests for the study-activity heatmap and consistency summary (study-activity.js).
//
// The module is pure (records + clock), so every case builds a small progress
// map and a fixed `now`, then asserts on the derived counts, summary and grid.
// The clock is always an explicit argument so the day boundary is deterministic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activityCounts,
  activitySummary,
  activityHeatmap,
  ACTIVITY_WEEKS_DEFAULT
} from '../src/app/domain/study-activity.js';
import { localDateKey } from '../src/app/domain/study-goal.js';

// A fixed reference instant: a known local day so the day-key maths is exact.
// 2026-12-14 is a Monday, 09:00 UTC.
const NOW = new Date('2026-12-14T09:00:00Z').getTime();
const TODAY_KEY = localDateKey(NOW);

// Build a progress map: `{ id: { lastReviewed: <ms or null> } }`.
const map = (entries) => Object.fromEntries(entries.map(([id, last]) => [id, { lastReviewed: last }]));

test('activityCounts returns a full-length series newest-first with zero-filled gaps', () => {
  const progress = map([['a', NOW], ['b', NOW]]); // two words studied today
  const counts = activityCounts(progress, NOW, 3);
  assert.equal(counts.length, 3);
  assert.deepEqual(counts.map(c => c.count), [2, 0, 0]);
  assert.equal(counts[0].key, TODAY_KEY);
  // The series is newest-first: the day after today is not included.
  assert.notEqual(counts[0].key, localDateKey(NOW + 86400000));
});

test('activityCounts counts a word practised twice on a day once (distinct ids)', () => {
  const progress = map([['a', NOW], ['a2', NOW]]);
  // Two distinct ids both reviewed today -> 2, regardless of how many turns.
  const counts = activityCounts(progress, NOW, 1);
  assert.equal(counts[0].count, 2);
});

test('activityCounts buckets by local calendar day, not by timestamp', () => {
  // A word reviewed yesterday (local) belongs to yesterday's bucket.
  const yesterday = new Date('2026-12-13T01:00:00Z').getTime();
  const progress = map([['a', yesterday]]);
  const counts = activityCounts(progress, NOW, 3);
  const yesterdayKey = localDateKey(yesterday);
  const idx = counts.findIndex(c => c.key === yesterdayKey);
  assert.ok(idx > 0, 'yesterday is in the series');
  assert.equal(counts[idx].count, 1);
  assert.equal(counts[0].count, 0, 'today has no studied words');
});

test('activityCounts returns all zeros for an empty or unusable map', () => {
  assert.deepEqual(activityCounts(null, NOW, 2).map(c => c.count), [0, 0]);
  assert.deepEqual(activityCounts({}, NOW, 2).map(c => c.count), [0, 0]);
  // An array is not a progress map (the wordsStudiedOnDay guard).
  assert.deepEqual(activityCounts(['a', 'b'], NOW, 2).map(c => c.count), [0, 0]);
});

test('activityCounts ignores records with no finite lastReviewed', () => {
  const progress = {
    a: { lastReviewed: NOW },
    b: { lastReviewed: null },
    c: { lastReviewed: 'not-a-number' },
    d: {}
  };
  const counts = activityCounts(progress, NOW, 1);
  assert.equal(counts[0].count, 1);
});

test('activitySummary reports totals, active days and the best day', () => {
  const counts = [
    { key: 'd3', count: 0 },
    { key: 'd2', count: 6 },
    { key: 'd1', count: 10 } // newest = today
  ];
  const s = activitySummary(counts);
  assert.equal(s.total, 16);
  assert.equal(s.activeDays, 2);
  assert.equal(s.best, 10);
  assert.equal(s.bestKey, 'd1');
  assert.equal(s.avgPerActive, 8);
  assert.equal(s.windowDays, 3);
});

test('activitySummary current streak counts consecutive active days ending today', () => {
  // Newest first: today active, yesterday active, day-before inactive.
  const counts = [
    { key: 'd0', count: 3 },
    { key: 'd1', count: 2 },
    { key: 'd2', count: 0 }
  ];
  const s = activitySummary(counts);
  assert.equal(s.currentStreak, 2);
  assert.equal(s.longestStreak, 2);
});

test('activitySummary current streak is 0 when today has no study', () => {
  // A streak that ended yesterday is not a streak still going today.
  const counts = [
    { key: 'd0', count: 0 },
    { key: 'd1', count: 4 },
    { key: 'd2', count: 4 }
  ];
  const s = activitySummary(counts);
  assert.equal(s.currentStreak, 0);
  assert.equal(s.longestStreak, 2);
});

test('activitySummary handles an empty series without throwing', () => {
  const s = activitySummary([]);
  assert.equal(s.total, 0);
  assert.equal(s.activeDays, 0);
  assert.equal(s.best, 0);
  assert.equal(s.avgPerActive, 0);
  assert.equal(s.currentStreak, 0);
  assert.equal(s.longestStreak, 0);
  assert.equal(s.windowDays, 0);
});

test('activityHeatmap returns a rectangular Monday-aligned grid ending on Sunday', () => {
  const grid = activityHeatmap({}, NOW, 2); // 2 weeks
  assert.equal(grid.weeks.length, 2);
  for (const row of grid.weeks) assert.equal(row.length, 7);
  // The grid is Monday-aligned: the first cell of every row is a Monday (dow 1).
  for (const row of grid.weeks) assert.equal(row[0].dow, 1);
  // The last cell is a Sunday (dow 0), and it is the Sunday of the current week.
  assert.equal(grid.weeks.at(-1).at(-1).dow, 0);
  assert.equal(grid.weeks.at(-1).at(-1).key, localDateKey(new Date('2026-12-20T00:00:00Z').getTime()));
  assert.equal(grid.max, 0);
  assert.equal(grid.activeDays, 0);
});

test('activityHeatmap counts words per day and computes relative intensity levels', () => {
  // Put 4 words on one day and 8 on another; max should be 8 and levels scaled.
  const d1 = new Date('2026-12-14T09:00:00Z').getTime(); // Monday, in the current week
  const d8 = new Date('2026-12-13T09:00:00Z').getTime(); // Sunday, prior week
  const progress = {
    a: { lastReviewed: d1 }, b: { lastReviewed: d1 },
    c: { lastReviewed: d1 }, d: { lastReviewed: d1 },
    e: { lastReviewed: d8 }, f: { lastReviewed: d8 },
    g: { lastReviewed: d8 }, h: { lastReviewed: d8 },
    i: { lastReviewed: d8 }, j: { lastReviewed: d8 },
    k: { lastReviewed: d8 }, l: { lastReviewed: d8 }
  };
  const grid = activityHeatmap(progress, NOW, 2);
  assert.equal(grid.max, 8);
  assert.equal(grid.total, 12);
  assert.equal(grid.activeDays, 2);
  // Find the two active cells and check their levels.
  const active = [];
  for (const row of grid.weeks) for (const cell of row) if (cell.count > 0) active.push(cell);
  const byKey = Object.fromEntries(active.map(c => [c.key, c]));
  // count 4 of max 8 -> ceil(4/8*4) = 2
  assert.equal(byKey[localDateKey(d1)].level, 2);
  // count 8 of max 8 -> level 4
  assert.equal(byKey[localDateKey(d8)].level, 4);
});

test('activityHeatmap scales the palette when the maximum changes', () => {
  // With a single studied word, max is 1 and that day is the full intensity.
  const d = NOW;
  const grid = activityHeatmap({ a: { lastReviewed: d } }, NOW, 1);
  assert.equal(grid.max, 1);
  let full = 0;
  for (const row of grid.weeks) for (const cell of row) if (cell.level === 4) full += 1;
  assert.equal(full, 1, 'the max day is the only level-4 cell');
});

test('activityHeatmap accepts the default of twelve weeks', () => {
  const grid = activityHeatmap({}, NOW);
  assert.equal(grid.weeks.length, ACTIVITY_WEEKS_DEFAULT);
  assert.equal(grid.weeks.length * 7, ACTIVITY_WEEKS_DEFAULT * 7);
});

test('activityHeatmap ignores an array progress map', () => {
  const grid = activityHeatmap(['x'], NOW, 1);
  assert.equal(grid.max, 0);
  assert.equal(grid.activeDays, 0);
});
