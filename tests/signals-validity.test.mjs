// The dashboard memo reuses a signal walk until `validUntil`. These tests pin that contract:
// a fresh walk at any instant in [now, validUntil) must equal the cached one, and the window
// must close exactly when a time rule first changes the output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateStudySignals, nextSignalChange } from '../src/app/domain/study-signals.js';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 18, 9, 0, 0);

function rowsFor(progress) {
  return new Map(Object.keys(progress).map(id => [id, { id, word: `w${id}` }]));
}

test('nextSignalChange: threshold first, then whole-day boundaries', () => {
  const anchor = 1000;
  assert.equal(nextSignalChange(anchor, 5 * DAY, anchor + 1), anchor + 5 * DAY);
  assert.equal(nextSignalChange(anchor, 5 * DAY, anchor + 5 * DAY), anchor + 6 * DAY);
  assert.equal(nextSignalChange(anchor, 5 * DAY, anchor + 5 * DAY + DAY / 2), anchor + 6 * DAY);
});

test('a dormant word leaves the cached result exactly at the 30-day threshold', () => {
  const progress = {
    a: { state: 'learning', correctCount: 2, wrongCount: 0, lastReviewed: T0 - 29 * DAY - DAY / 2, nextReview: null },
  };
  const rows = rowsFor(progress);
  const validity = {};
  const first = evaluateStudySignals({ progress, rowsById: rows, now: T0, validity });
  assert.equal(first.length, 0, 'below the threshold there is no signal yet');
  assert.equal(validity.validUntil, T0 - 29 * DAY - DAY / 2 + 30 * DAY, 'the window closes at the threshold');
  const atThreshold = evaluateStudySignals({ progress, rowsById: rows, now: validity.validUntil });
  assert.equal(atThreshold.length, 1, 'the signal appears exactly when the window closes');
});

test('every instant inside the window gives the result a fresh walk gives', () => {
  const progress = {};
  for (let i = 0; i < 40; i += 1) {
    const day = i % 9;
    progress[String(i)] = {
      state: ['learning', 'review', 'weak', 'mastered', 'learning'][i % 5],
      correctCount: i % 4, wrongCount: i % 3,
      lastReviewed: T0 - (day * 7 + 2) * DAY - (i * 3_600_000) - 123_456,
      nextReview: T0 - (day * 2) * DAY - (i * 60_000) + (i % 2 ? 0 : 5 * DAY),
    };
  }
  const rows = rowsFor(progress);
  const validity = {};
  const cached = evaluateStudySignals({ progress, rowsById: rows, now: T0, validity });
  const until = validity.validUntil;
  assert.ok(until > T0, 'the window is non-empty');
  for (let t = T0; t < until; t += Math.max(1, Math.floor((until - T0) / 60))) {
    assert.deepEqual(evaluateStudySignals({ progress, rowsById: rows, now: t }), cached, `differs at ${t}`);
  }
  assert.notDeepEqual(evaluateStudySignals({ progress, rowsById: rows, now: until }), cached,
    'the window does not overstay: the output changes at validUntil');
});
