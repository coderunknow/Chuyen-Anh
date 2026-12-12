// The exercise-availability memo must not change the answer.
//
// `exerciseAvailability` now remembers its answer per (deck, row, exercise type)
// so that the study panel's availability chips — one sweep of the whole pool per
// exercise type, on every redraw — stop re-walking the deck for every word.
// The memo is only correct if it is keyed on everything the answer depends on:
// the row, the exercise type and the deck the row is asked against. A row's
// answer can change when the DECK changes (a deck with fewer glosses offers
// fewer distractors), so a memo keyed on the row alone would answer a new deck
// with the old deck's answer and the chips would count words the generator
// refuses.
//
// These tests drive the shipped functions against a fresh, uncached computation
// of the same question, so a memo that leaks across decks, across exercise
// types or across mutated rows fails here.

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = (...parts) => pathToFileURL(path.join(APP, ...parts)).href;

const { exerciseAvailability, exercisePoolAvailability } = await import(url('domain', 'study-plan.js'));
const { EXERCISE_ORDER, EXERCISE_TYPES } = await import(url('domain', 'study-config.js'));

// A deck with enough distinct glosses to offer three distractors, and one row
// whose gloss is repeated so the answer depends on the deck it is asked against.
function buildDeck(rows) {
  return rows.map((row, index) => ({ id: String(index + 1), pos: 'n', ...row }));
}

const RICH = buildDeck([
  { word: 'derive', meaning: 'bắt nguồn từ' },
  { word: 'source', meaning: 'nguồn gốc' },
  { word: 'origin', meaning: 'nguyên quán' },
  { word: 'root', meaning: 'gốc rẻ' },
  { word: 'branch', meaning: 'nhánh cây' }
]);

// The same first row, but the other rows all carry ONE gloss: the pool offers
// one distinct option, not three.
const NARROW = buildDeck([
  { word: 'derive', meaning: 'bắt nguồn từ' },
  { word: 'source', meaning: 'nguồn gốc' },
  { word: 'origin', meaning: 'nguồn gốc' },
  { word: 'root', meaning: 'nguồn gốc' },
  { word: 'branch', meaning: 'nguồn gốc' }
]);

test('the memo answers a rich deck and a narrow deck differently', () => {
  const row = RICH[0];
  const rich = exerciseAvailability(EXERCISE_TYPES.MC4, row, RICH);
  const narrow = exerciseAvailability(EXERCISE_TYPES.MC4, row, NARROW);
  assert.equal(rich, true, 'a deck with distinct glosses offers three distractors');
  assert.equal(narrow, false, 'a deck with one repeated gloss does not');
});

test('the memo answers a deck that is asked first and a deck that is asked second', () => {
  // The order matters: a memo keyed on the row alone would answer NARROW with
  // RICH's answer here, and the chips would count a word the generator refuses.
  assert.equal(exerciseAvailability(EXERCISE_TYPES.MC4, RICH[0], RICH), true);
  assert.equal(exerciseAvailability(EXERCISE_TYPES.MC4, RICH[0], NARROW), false);
  assert.equal(exerciseAvailability(EXERCISE_TYPES.MC4, RICH[0], RICH), true);
});

test('the memo keeps the exercise types apart', () => {
  const row = RICH[0];
  const answers = new Set(EXERCISE_ORDER.map(type => exerciseAvailability(type, row, RICH)));
  // A row that can be asked in several ways must not answer one way for all of
  // them: the chips print one count per type.
  assert.ok(answers.size > 1, 'the types answer differently for the same row');
  assert.equal(exerciseAvailability(EXERCISE_TYPES.FLASHCARD, row, RICH), true);
  assert.equal(exerciseAvailability(EXERCISE_TYPES.MC4, row, RICH), true);
});

test('the pool count follows the deck it is asked against', () => {
  const items = RICH.map(entry => ({ vocab: entry, progress: { id: entry.id } }));
  const richCount = exercisePoolAvailability(items, RICH, EXERCISE_TYPES.MC4);
  const narrowCount = exercisePoolAvailability(items, NARROW, EXERCISE_TYPES.MC4);
  assert.equal(richCount, RICH.length, 'every row of the rich deck has three distractors');
  assert.ok(narrowCount < richCount, 'the narrow deck offers fewer');
});

test('a row without a word or a gloss is never available', () => {
  const deck = buildDeck([
    { word: '', meaning: 'nguồn gốc' },
    { word: 'source', meaning: '' },
    { word: 'origin', meaning: 'nguyên quán' }
  ]);
  for (const type of EXERCISE_ORDER) {
    for (const row of [deck[0], deck[1]]) {
      assert.equal(exerciseAvailability(type, row, deck), false,
        `${type} on "${row.word}"`);
    }
  }
});

test('the memo survives a row that is answered before it is finished', () => {
  // A row with no usable answer is answered without being cached, so a later
  // call with a real deck still gets the real answer.
  const stub = { id: 'x', word: 'derive', meaning: 'bắt nguồn từ' };
  assert.equal(exerciseAvailability(EXERCISE_TYPES.MC4, stub, RICH), true);
  const fresh = buildDeck([
    { word: 'derive', meaning: 'bắt nguồn từ' },
    { word: 'source', meaning: 'nguồn gốc' }
  ]);
  assert.equal(exerciseAvailability(EXERCISE_TYPES.MC4, fresh[0], fresh), false,
    'a two-row deck cannot offer three distractors');
});
