// PR #121 P3 performance threads (19, 23, 27, 29): each rewrite must give the same answer as the code it replaced.
// Speed is not asserted here (that is measured by the hosted re-measure, not in a unit test); what is asserted is
// that the new walk, index and single pass return exactly what the old ones returned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = rel => pathToFileURL(path.join(here, '..', 'src', 'app', rel)).href;
const { evaluateStudySignals } = await import(src('domain/study-signals.js'));
const { entryById } = await import(src('app/word-detail-view.js'));
const { summarizeValidatedImport } = await import(src('storage/backup-preview.js'));
const { matchScore } = await import(src('domain/search.js'));

const NOW = Date.UTC(2026, 11, 24);
const progress = {
  '1': { state: 'mastered', correctCount: 2, wrongCount: 3, lastReviewed: NOW - 1000, nextReview: NOW + 9e6 },
  '2': { state: 'learning', correctCount: 0, wrongCount: 4, lastReviewed: NOW - 2000, nextReview: NOW - 1 },
  '3': { state: 'weak', correctCount: 1, wrongCount: 2, lastReviewed: NOW - 3000, nextReview: NOW + 5 },
  '4': { state: 'new', correctCount: 0, wrongCount: 0, nextReview: NOW },
};
const rowsById = new Map(['1', '2', '3', '4'].map(id => [id, { id, word: `word${id}` }]));

test('thread 23: the signals are the same whatever order the progress keys were stored in', () => {
  const reversed = Object.fromEntries(Object.entries(progress).reverse());
  const a = evaluateStudySignals({ progress, rowsById, now: NOW });
  const b = evaluateStudySignals({ progress: reversed, rowsById, now: NOW });
  assert.deepEqual(a, b, 'the ranking does not depend on the insertion order');
});

test('thread 23: a pool restricts the walk to its own ids and reports only those', () => {
  const pool = new Set(['2']);
  const only = evaluateStudySignals({ progress, poolIds: pool, rowsById, now: NOW });
  assert.ok(only.length > 0, 'the pooled word yields a signal');
  assert.ok(only.every(signal => signal.id === '2'), 'nothing outside the pool is reported');
  const all = evaluateStudySignals({ progress, rowsById, now: NOW });
  assert.deepEqual(only, all.filter(signal => signal.id === '2'), 'the pooled result is the unpooled result restricted to the pool');
});

test('thread 23 negative control: a __proto__ key in the pool or the progress is still skipped', () => {
  const hostile = JSON.parse('{"__proto__": {"state":"mastered","wrongCount":9,"correctCount":0,"nextReview":1}}');
  assert.deepEqual(evaluateStudySignals({ progress: hostile, poolIds: new Set(['__proto__']), rowsById: new Map([['__proto__', { id: '__proto__', word: 'x' }]]), now: NOW }), []);
});

test('thread 27: the vocabulary index returns the same entry as Array#find, first match wins', () => {
  const vocabulary = [{ id: '5', word: 'first' }, { id: '6', word: 'six' }, { id: '5', word: 'second' }];
  for (const id of ['5', '6', '7', 5]) {
    const expected = vocabulary.find(item => item.id === id) || null;
    assert.equal(entryById(vocabulary, id), expected, `id ${String(id)}`);
  }
  assert.equal(entryById(vocabulary, '5').word, 'first', 'the first duplicate wins, as find did');
});

test('thread 29: the one-pass import summary matches a naive per-predicate count', () => {
  const validated = { progress, favorites: new Set(['1']), history: [], streak: {}, prefs: {}, study: {} };
  const naive = {
    touched: Object.values(progress).filter(v => (v.correctCount || 0) > 0 || (v.wrongCount || 0) > 0).length,
    mastered: Object.values(progress).filter(v => v?.state === 'mastered').length,
    due: Object.values(progress).filter(v => Number.isFinite(v?.nextReview) && v.nextReview <= NOW).length,
  };
  const summary = summarizeValidatedImport({ parsed: {}, validated, now: NOW });
  assert.equal(summary.ok, true);
  // The summary carries these counters as top-level fields (touched, mastered, due); each must match the naive count.
  for (const [name, value] of Object.entries(naive)) {
    assert.equal(summary[name], value, `${name} in the one-pass summary`);
  }
});

test('the search term fix (thread 19) keeps the multi-term rank exactly', () => {
  const item = { wordLower: 'fast car', searchLower: 'fast car' };
  assert.equal(matchScore(item, ['car', 'fast'], 'car fast'), 60, 'every term starts a headword token: 60');
  assert.equal(matchScore({ wordLower: 'car', searchLower: 'car' }, ['car', 'fast'], 'car fast'), 0);
});
