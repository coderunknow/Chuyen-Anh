// The shared day index must answer exactly what the per-call walks answer. The index is used by the
// dashboard's heatmap and daily goal, so any difference would show as a wrong count on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDayIndex, activityHeatmap, ACTIVITY_WEEKS_DEFAULT } from '../src/app/domain/study-activity.js';
import { dailyGoalProgress } from '../src/app/domain/study-goal.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);

function corpus(seed) {
  let x = seed;
  const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const progress = {};
  for (let i = 0; i < 300; i += 1) {
    const roll = rnd();
    const record = { state: 'learning', correctCount: 1, wrongCount: 0 };
    if (roll < 0.1) record.lastReviewed = 'not-a-number';
    else if (roll < 0.15) record.lastReviewed = NaN;
    else if (roll < 0.2) record.lastReviewed = null;
    else record.lastReviewed = NOW - Math.floor(rnd() * 200 * DAY);
    if (roll > 0.97) progress[`x${i}`] = null;
    else progress[`w${i}`] = record;
  }
  progress.arr = [1, 2];
  return progress;
}

test('the indexed heatmap equals the walking heatmap for several seeds and windows', () => {
  for (const seed of [1, 7, 42, 99]) {
    const progress = corpus(seed);
    const index = buildDayIndex(progress);
    for (const weeks of [1, 2, ACTIVITY_WEEKS_DEFAULT, 30]) {
      assert.deepEqual(
        activityHeatmap(progress, NOW, weeks, index),
        activityHeatmap(progress, NOW, weeks),
        `seed ${seed}, ${weeks} weeks`
      );
    }
  }
});

test('the indexed daily goal equals the walking daily goal', () => {
  for (const seed of [1, 7, 42, 99]) {
    const progress = corpus(seed);
    const index = buildDayIndex(progress);
    for (let d = 0; d < 200; d += 7) {
      const when = new Date(NOW - d * DAY);
      const dayKey = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
      assert.deepEqual(dailyGoalProgress(progress, 10, dayKey, index), dailyGoalProgress(progress, 10, dayKey), `seed ${seed} ${dayKey}`);
    }
  }
});

test('a non-map input gives an empty index and the same empty results', () => {
  assert.equal(buildDayIndex(null).size, 0);
  assert.equal(buildDayIndex([1, 2]).size, 0);
  assert.deepEqual(activityHeatmap(null, NOW, 2, buildDayIndex(null)), activityHeatmap(null, NOW, 2));
});

test('the index holds exactly the records with a finite lastReviewed, grouped by local day', () => {
  const progress = corpus(5);
  const expected = new Map();
  for (const id of Object.keys(progress)) {
    const record = progress[id];
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    if (typeof record.lastReviewed !== 'number' || !Number.isFinite(record.lastReviewed)) continue;
    const dt = new Date(record.lastReviewed);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    if (!expected.has(key)) expected.set(key, new Set());
    expected.get(key).add(id);
  }
  const index = buildDayIndex(progress);
  assert.deepEqual([...index.keys()].sort(), [...expected.keys()].sort(), 'same day keys, no invalid key');
  for (const [key, ids] of expected) assert.deepEqual([...index.get(key)].sort(), [...ids].sort(), key);
});
