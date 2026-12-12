// Pool statistics (src/app/domain/pool-stats.js).
//
// The counts every study surface promises used to be computed inside createApp,
// so the only way to check them was to read the source text of the app. They are
// now a module with a behaviour:
//   * the numbers are a function of (progress records, pool membership, clock);
//   * the walk follows the pool and allocates nothing per record;
//   * the memo keeps one entry per pool, so the deck-wide figures and the
//     study-pool figures do not evict each other;
//   * the memo expires with the minute, because due-ness is a function of the
//     clock: a card that becomes due while the tab stays open must be counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { computePoolStats, createPoolStatsCache, poolStatsMinute, POOL_STATS_MINUTE_MS } = await import(url('domain/pool-stats.js'));
const { STATES } = await import(url('core/constants.js'));

const NOW = 1_700_000_000_000;

function record(state, extra = {}) {
  return { id: extra.id ?? 'x', state, correctCount: 0, wrongCount: 0, nextReview: NOW + 3600_000, ...extra };
}

test('the counts describe the pool, not the whole progress map', () => {
  const progress = {
    1: record(STATES.NEW, { id: '1' }),
    2: record(STATES.REVIEW, { id: '2', correctCount: 3, wrongCount: 1 }),
    3: record(STATES.MASTERED, { id: '3', correctCount: 9, wrongCount: 0 }),
    4: record(STATES.WEAK, { id: '4', wrongCount: 4 })
  };
  const stats = computePoolStats(progress, new Set(['1', '2', '3']), NOW);
  assert.equal(stats.total, 3, 'only the pool counts');
  assert.equal(stats.new, 1);
  assert.equal(stats.review, 1);
  assert.equal(stats.mastered, 1);
  assert.equal(stats.weak, 0, 'the weak record is outside the pool');
  assert.equal(stats.correct, 12, 'the answer counters of the pool are summed');
  assert.equal(stats.wrong, 1);
  assert.equal(stats.accuracy, Math.round(12 / 13 * 100));
  assert.equal(stats.learned, 2, 'learned = total - new');
});

test('a record with an unusable state still counts as a studied word', () => {
  const progress = { 1: { id: '1', state: 'nonsense', correctCount: 1, wrongCount: 1 } };
  const stats = computePoolStats(progress, new Set(['1']), NOW);
  assert.equal(stats.total, 1);
  assert.equal(stats.new, 0);
  assert.equal(stats.learned, 1);
});

test('a pool id without a stored record counts nothing', () => {
  const stats = computePoolStats({ 1: record(STATES.NEW, { id: '1' }) }, new Set(['1', '2']), NOW);
  assert.equal(stats.total, 1);
});

test('inherited properties are not records', () => {
  // `progress['__proto__']` is the app's prototype object, not a stored record.
  const progress = { 1: record(STATES.NEW, { id: '1' }) };
  const stats = computePoolStats(progress, new Set(['1', '__proto__', 'constructor']), NOW);
  assert.equal(stats.total, 1, 'the prototype and the constructor are not records');
});

test('due-ness is judged at the given instant', () => {
  const progress = { 1: { id: '1', state: STATES.REVIEW, nextReview: NOW } };
  assert.equal(computePoolStats(progress, new Set(['1']), NOW - 1).due, 0, 'not due yet');
  assert.equal(computePoolStats(progress, new Set(['1']), NOW).due, 1, 'due exactly at its review time');
  assert.equal(computePoolStats(progress, new Set(['1']), NOW + 1).due, 1, 'still due');
});

test('a new card is never due, whatever its seed timestamp says', () => {
  const progress = { 1: { id: '1', state: STATES.NEW, nextReview: NOW - 1000 } };
  assert.equal(computePoolStats(progress, new Set(['1']), NOW).due, 0);
});

test('the memo answers a repeated call from the same pool without walking again', () => {
  const cache = createPoolStatsCache({ clock: () => NOW });
  const progress = { 1: record(STATES.NEW, { id: '1' }) };
  const pool = new Set(['1']);
  const first = cache(pool, progress, 0);
  const second = cache(pool, progress, 0);
  assert.equal(first, second, 'the same pool, progress and generation is one answer');
});

test('the memo keeps one entry per pool: the deck and the study pool do not evict each other', () => {
  const cache = createPoolStatsCache({ clock: () => NOW });
  const progress = {
    1: record(STATES.NEW, { id: '1' }),
    2: record(STATES.REVIEW, { id: '2' })
  };
  const deck = new Set(['1', '2']);
  const pool = new Set(['2']);
  const deckStats = cache(deck, progress, 0);
  const poolStats = cache(pool, progress, 0);
  assert.equal(deckStats.total, 2);
  assert.equal(poolStats.total, 1);
  assert.equal(cache(deck, progress, 0), deckStats, 'the deck entry survived the pool call');
  assert.equal(cache(pool, progress, 0), poolStats, 'the pool entry survived the deck call');
});

test('a changed progress map, a moved generation and a changed pool all invalidate the memo', () => {
  const cache = createPoolStatsCache({ clock: () => NOW });
  const pool = new Set(['1']);
  const before = cache(pool, { 1: record(STATES.NEW, { id: '1' }) }, 0);
  assert.equal(before.total, 1);
  const afterImport = cache(pool, { 1: record(STATES.NEW, { id: '1' }), 2: record(STATES.NEW, { id: '2' }) }, 0);
  assert.equal(afterImport.total, 1, 'a different progress map is a different answer');
  const afterGrade = cache(pool, { 1: record(STATES.NEW, { id: '1' }) }, 1);
  assert.equal(afterGrade.total, 1);
  assert.notEqual(afterGrade, before, 'a moved generation is recomputed');
  const otherPool = cache(new Set(['1', '2']), { 1: record(STATES.NEW, { id: '1' }), 2: record(STATES.NEW, { id: '2' }) }, 0);
  assert.equal(otherPool.total, 2, 'another pool is another answer');
});

// Regression: the memo used to be keyed on the pool, the progress map and the
// progress generation only. Due-ness is a function of the clock, so a card that
// became due while the tab stayed open kept being reported as "not due" until
// the learner answered something else.
test('the memo expires with the minute, so a card that becomes due is counted', () => {
  let now = NOW;
  const cache = createPoolStatsCache({ clock: () => now });
  const progress = { 1: { id: '1', state: STATES.REVIEW, nextReview: NOW + 30_000 } };
  const pool = new Set(['1']);
  assert.equal(cache(pool, progress, 0).due, 0, 'not due yet');
  now = NOW + 60_000;
  assert.equal(cache(pool, progress, 0).due, 1, 'due once the clock has passed its review time');
});

test('the memo is stable inside one minute', () => {
  let now = NOW;
  const cache = createPoolStatsCache({ clock: () => now });
  const progress = { 1: { id: '1', state: STATES.REVIEW, nextReview: NOW + 30_000 } };
  const pool = new Set(['1']);
  const first = cache(pool, progress, 0);
  now = NOW + 1000;
  assert.equal(cache(pool, progress, 0), first, 'a second inside the same minute is the same answer');
});

test('the minute bucket is the documented one', () => {
  const aligned = Math.floor(NOW / POOL_STATS_MINUTE_MS) * POOL_STATS_MINUTE_MS;
  assert.equal(poolStatsMinute(aligned), aligned / POOL_STATS_MINUTE_MS);
  assert.equal(poolStatsMinute(aligned + POOL_STATS_MINUTE_MS - 1), aligned / POOL_STATS_MINUTE_MS,
    'the last millisecond of a minute is still that minute');
  assert.equal(poolStatsMinute(aligned + POOL_STATS_MINUTE_MS), aligned / POOL_STATS_MINUTE_MS + 1,
    'the next millisecond opens the next minute');
});

test('a pool that is not a set is answered without a memo', () => {
  const cache = createPoolStatsCache({ clock: () => NOW });
  const progress = { 1: record(STATES.NEW, { id: '1' }) };
  assert.equal(cache(null, progress, 0).total, 0);
  assert.equal(cache(undefined, progress, 0).total, 0);
});
