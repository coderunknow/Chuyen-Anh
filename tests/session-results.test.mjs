// The words a session got wrong, and the session that asks them again.
//
// The feature under test (src/app/domain/session-results.js and the review
// branch of selectSession) exists because the session summary counted misses
// but never named them: a learner who missed three words saw "3 wrong" and
// had no way to act on it.
//
// These tests pin:
//   * what is recorded: one entry per graded first-pass turn, with the word,
//     its gloss and the exercise it was asked in;
//   * what is NOT recorded: a practice retry and a consolidation turn, which
//     are extra work on a word the session already asked - counting them
//     would say "you missed it" about a word the learner then got right;
//   * the derived list: the missed words only, in order, each word once;
//   * the summary block: a capped list that still reports how many were left
//     out, so nothing is silently hidden;
//   * the review session: exactly the requested words, in the requested order,
//     and nothing that left the CEFR pool or lost its stored record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const {
  MISSED_TURNS_SHOWN,
  SESSION_REVIEW_MODE,
  exerciseOutcomes,
  missedTurnSummary,
  missedTurnIds,
  missedTurns,
  missedWordIds,
  recordTurnResult,
  turnResult
} = await import(url('domain/session-results.js'));
const { selectSession } = await import(url('domain/session-plan.js'));

/* ------------------------------------------------------------------ recording */

test('a graded turn is recorded with the word, its gloss and the exercise', () => {
  const results = [];
  recordTurnResult(results, { id: 7, word: 'lantern', meaning: 'ngọn đèn', pos: 'n', exercise: 'mc4', correct: false });
  assert.equal(results.length, 1);
  assert.deepEqual(results[0], { id: '7', word: 'lantern', meaning: 'ngọn đèn', pos: 'n', exercise: 'mc4', correct: false });
});

test('a turn without an id is not recorded: an entry nobody can ask again is noise', () => {
  const results = [];
  recordTurnResult(results, { word: 'orphan', correct: false });
  recordTurnResult(results, { id: '', word: 'orphan', correct: false });
  recordTurnResult(results, { id: null, word: 'orphan', correct: false });
  assert.deepEqual(results, []);
  // The list is returned unchanged, so a caller can keep using it.
  assert.equal(recordTurnResult(results, { id: 'x', correct: true }).length, 1);
});

test('a non-list is not turned into one', () => {
  assert.equal(recordTurnResult(null, { id: 'a', correct: false }), null);
  assert.equal(recordTurnResult(undefined, { id: 'a', correct: false }), undefined);
});

test('the recorded outcome is normalised: a missing gloss is an empty string, not "undefined"', () => {
  const entry = turnResult({ id: 5, correct: true });
  assert.equal(entry.meaning, '');
  assert.equal(entry.pos, '');
  assert.equal(entry.exercise, '');
  assert.equal(entry.correct, true);
  // `correct` is a boolean, not the truthy value that was passed in.
  assert.equal(turnResult({ id: 5, correct: 'yes' }).correct, true);
  assert.equal(turnResult({ id: 5, correct: 0 }).correct, false);
});

/* -------------------------------------------------------------------- the list */

test('only the wrong answers are on the missed list', () => {
  const results = [];
  recordTurnResult(results, { id: 'a', word: 'apple', correct: true });
  recordTurnResult(results, { id: 'b', word: 'river', correct: false });
  recordTurnResult(results, { id: 'c', word: 'stone', correct: false });
  const missed = missedTurns(results);
  assert.deepEqual(missed.map(entry => entry.word), ['river', 'stone']);
  assert.deepEqual(missedWordIds(results), ['b', 'c']);
});

test('a word asked twice is listed once', () => {
  const results = [];
  recordTurnResult(results, { id: 'a', word: 'apple', correct: false });
  recordTurnResult(results, { id: 'a', word: 'apple', correct: false });
  assert.equal(missedTurns(results).length, 1);
  assert.deepEqual(missedWordIds(results), ['a']);
});

test('an empty or missing result list is an empty missed list, not an error', () => {
  assert.deepEqual(missedTurns([]), []);
  assert.deepEqual(missedTurns(null), []);
  assert.deepEqual(missedTurns(undefined), []);
  assert.deepEqual(missedWordIds(null), []);
  // A malformed entry is skipped rather than crashing the summary.
  assert.deepEqual(missedTurns([null, undefined, { id: '' }]), []);
});

/* -------------------------------------------------------------------- summary */

test('the summary block caps the list and still says how many were left out', () => {
  const results = [];
  for (let index = 0; index < 12; index += 1) {
    recordTurnResult(results, { id: `w${index}`, word: `word-${index}`, correct: false });
  }
  const block = missedTurnSummary(results);
  assert.equal(block.count, 12, 'every missed word is counted');
  assert.equal(block.shown.length, MISSED_TURNS_SHOWN, 'the list is capped');
  assert.equal(block.hidden, 12 - MISSED_TURNS_SHOWN, 'the remainder is reported');
  assert.equal(block.shown[0].word, 'word-0', 'the order is the order the words were missed');
});

test('a session with no misses has no missed block at all', () => {
  const results = [];
  recordTurnResult(results, { id: 'a', word: 'apple', correct: true });
  const block = missedTurnSummary(results);
  assert.deepEqual(block, { shown: [], count: 0, hidden: 0 });
});

/* -------------------------------------------------------------- review session */

const VOCAB = [
  { id: 'a', word: 'apple', meaning: 'quả táo' },
  { id: 'b', word: 'river', meaning: 'con sông' },
  { id: 'c', word: 'stone', meaning: 'đá' }
];
const PROGRESS = {
  a: { id: 'a', state: 'learning', correctCount: 1, wrongCount: 0, nextReview: 1, interval: 1, ease: 2.5, difficulty: 0.4 },
  b: { id: 'b', state: 'weak', correctCount: 0, wrongCount: 2, nextReview: 1, interval: 1, ease: 2.5, difficulty: 0.6 },
  c: { id: 'c', state: 'new', correctCount: 0, wrongCount: 0, nextReview: 1, interval: 1, ease: 2.5, difficulty: 0.5 }
};

test('the review session asks exactly the requested words, in the requested order', () => {
  const selected = selectSession(VOCAB, PROGRESS, { size: 2, mode: SESSION_REVIEW_MODE, reviewIds: ['c', 'a'] });
  assert.deepEqual(selected.map(item => item.vocab.id), ['c', 'a']);
});

test('a word that left the CEFR pool is not served from outside the filter', () => {
  const pool = VOCAB.filter(entry => entry.id !== 'b');
  const selected = selectSession(pool, PROGRESS, { size: 5, mode: SESSION_REVIEW_MODE, reviewIds: ['a', 'b', 'c'] });
  assert.deepEqual(selected.map(item => item.vocab.id), ['a', 'c'], 'the word outside the pool is dropped');
});

test('a word without a stored record is not asked: there is no schedule to update', () => {
  const selected = selectSession(VOCAB, PROGRESS, { size: 5, mode: SESSION_REVIEW_MODE, reviewIds: ['a', 'zz'] });
  assert.deepEqual(selected.map(item => item.vocab.id), ['a']);
});

test('an empty or missing request asks nothing', () => {
  assert.deepEqual(selectSession(VOCAB, PROGRESS, { size: 5, mode: SESSION_REVIEW_MODE, reviewIds: [] }), []);
  assert.deepEqual(selectSession(VOCAB, PROGRESS, { size: 5, mode: SESSION_REVIEW_MODE }), []);
});

test('the review mode is not one of the goal modes: it never fills up with other words', () => {
  // The other modes fill their size with words the learner did not ask for.
  // The review session must not: a smaller session is better than a different
  // one, because the learner asked for these words.
  const selected = selectSession(VOCAB, PROGRESS, { size: 5, mode: SESSION_REVIEW_MODE, reviewIds: ['b'] });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].vocab.id, 'b');
});

test('the review mode does not reorder the states: the learner asked for these words in this order', () => {
  const selected = selectSession(VOCAB, PROGRESS, { size: 5, mode: SESSION_REVIEW_MODE, reviewIds: ['b', 'a'] });
  assert.deepEqual(selected.map(item => item.progress.state), ['weak', 'learning']);
});

/* ------------------------------------------------------------ the breakdown */

// The breakdown counts WORDS. A matching board asks four words at once, so it
// is four words in the breakdown and one turn in the session's queue: the
// breakdown partitions the words the session asked, which is what the
// session's own total counts.
test('the breakdown counts the words of a matching board, not the boards', () => {
  const outcomes = exerciseOutcomes([
    { id: 'w1', exercise: 'match', correct: true },
    { id: 'w2', exercise: 'match', correct: false },
    { id: 'w3', exercise: 'match', correct: true },
    { id: 'w4', exercise: 'match', correct: true },
    { id: 'w5', exercise: 'mc_en_vi', correct: true }
  ]);
  assert.deepEqual(outcomes.total, { match: 4, mc_en_vi: 1 },
    'the board asked four words');
  assert.deepEqual(outcomes.correct, { match: 3, mc_en_vi: 1 },
    'three of the four words were matched right');
});

test('an exercise with nothing right in it is counted as zero, not left out', () => {
  // "0 of 3 right" is exactly the line the learner needs to see, so the
  // exercise must be in the breakdown even when nothing in it was right.
  const outcomes = exerciseOutcomes([
    { id: 'w1', exercise: 'spelling', correct: false },
    { id: 'w2', exercise: 'spelling', correct: false }
  ]);
  assert.deepEqual(outcomes.total, { spelling: 2 });
  assert.deepEqual(outcomes.correct, { spelling: 0 });
});

test('a turn with no exercise is not counted anywhere', () => {
  const outcomes = exerciseOutcomes([
    { id: 'w1', exercise: '', correct: true },
    { id: 'w2', exercise: 'mc_en_vi', correct: false }
  ]);
  assert.deepEqual(outcomes.total, { mc_en_vi: 1 });
  assert.deepEqual(outcomes.correct, { mc_en_vi: 0 });
});
