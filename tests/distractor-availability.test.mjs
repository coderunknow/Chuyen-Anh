// The availability count and the option generator must be the same rule.
//
// `scripts/../src/app/domain/study-plan.js` decides which exercises a word can be asked in by
// calling `countDistractorCandidates`, and the planner promises a turn only when that count reaches
// `OPTION_COUNT - 1`. The turn is then built by `distractors()`. Before this suite, the two were
// written out separately and keyed differently — the count on `normalize()` alone, the generator on
// `optionKeys()` (`normalize()` *and* `normalizeTyped()`) — so a deck holding two rows whose glosses
// differ only by edge punctuation (the bank really does: ids 838/1505) could be counted as offering
// three distractors while the generator could only produce two. The planner would then plan a turn
// the generator refuses: `generateQuestion` returns `unavailable`, and `session-flow.js` drops the
// card ungraded. Nothing pinned either half of that contract.
//
// Fix: one shared rule (`createDistractorRule`), consumed by both. These tests drive the shipped
// functions against each other, so a future edit that re-spells the rule in one place and not the
// other fails here rather than in a learner's session.
//
// The last case is the negative control the whole file exists for: it fails against the pre-fix
// implementation (verified by reverting `countDistractorCandidates` to its own `normalize()` key set).

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = (...parts) => pathToFileURL(path.join(APP, ...parts)).href;

const { countDistractorCandidates, distractors, createDistractorRule, optionKeys } = await import(url('domain', 'question-builder.js'));
const { normalize } = await import(url('core', 'state-and-storage.js'));
const { normalizeTyped } = await import(url('core', 'typed-text.js'));
const { OPTION_COUNT } = await import(url('domain', 'study-config.js'));
const NEEDED = OPTION_COUNT - 1;

// Candidates the FULL SCAN of `distractors()` could place on a board, uncapped: the same rule,
// walked to the end of the deck instead of stopping at the fourth option.
function generatorCandidates(vocabulary, current, field, usable) {
  const rule = createDistractorRule(current, field, usable);
  const picked = [];
  for (const entry of vocabulary) {
    if (!rule.accepts(entry)) continue;
    rule.claim(entry);
    picked.push(entry);
  }
  return picked;
}

test('a counted candidate is a candidate the generator would accept, on a clean deck', () => {
  const deck = [
    { id: 1, word: 'derive', pos: 'v', meaning: 'bắt nguồn từ' },
    { id: 2, word: 'source', pos: 'n', meaning: 'nguồn gốc' },
    { id: 3, word: 'origin', pos: 'n', meaning: 'nguyên quán' },
    { id: 4, word: 'root', pos: 'n', meaning: 'gốc rễ' },
    { id: 5, word: 'branch', pos: 'n', meaning: 'nhánh cây' }
  ];
  for (const field of ['meaning', 'word']) {
    for (const entry of deck) {
      const counted = countDistractorCandidates(deck, entry, field);
      const real = Math.min(NEEDED, generatorCandidates(deck, entry, field).length);
      assert.equal(counted, real, `${entry.word}/${field}: count ${counted} != generator ${real}`);
    }
  }
});

test('duplicate edge punctuation is one option, not two — the rule the generator applies', () => {
  // The shipped pair behind this: ids 838 ("bao gồm, gồm có.") and 1505 ("bao gồm, gồm có").
  // `normalize` keeps the period, so the two glosses look distinct to it; `normalizeTyped` trims
  // it, so they are the same option to the generator. A board with both would print one text twice.
  const deck = [
    { id: 0, word: 'ask', pos: 'v', meaning: 'yêu cầu' },
    { id: 1, word: 'comprise', pos: 'v', meaning: 'bao gồm, gồm có.' },
    { id: 2, word: 'embody', pos: 'v', meaning: 'bao gồm, gồm có' },
    { id: 3, word: 'involve', pos: 'v', meaning: 'bao hàm' }
  ];
  assert.equal(new Set(deck.slice(1).map(entry => normalize(entry.meaning))).size, 3,
    'three option texts under normalize() alone');
  assert.equal(new Set(deck.slice(1).map(entry => normalizeTyped(entry.meaning))).size, 2,
    'two under the typed-answer contract the generator keys on');

  const counted = countDistractorCandidates(deck, deck[0], 'meaning');
  const real = generatorCandidates(deck, deck[0], 'meaning').length;
  assert.equal(counted, real, 'availability must not over-count what the generator can build');
  assert.equal(counted, 2);
  assert.equal(distractors(deck, deck[0], 'meaning').length, 2, 'the generator yields the same count');
  assert.ok(counted < NEEDED, 'this deck cannot fill a four-option card, and availability says so');
});

test('the availability threshold cannot be crossed by rows the generator would reject', () => {
  // Three of the four "candidates" are one answer seen three ways. Counting on normalize() alone
  // reaches the three-distractor threshold here and declares the word askable; the generator
  // produces two options and the turn is dropped as unavailable.
  const deck = [
    { id: 0, word: 'target', pos: 'n', meaning: 'mục tiêu' },
    { id: 1, word: 'a', pos: 'n', meaning: 'aim.' },
    { id: 2, word: 'b', pos: 'n', meaning: 'aim' },
    { id: 3, word: 'c', pos: 'n', meaning: 'aim;' },
    { id: 4, word: 'd', pos: 'n', meaning: 'hướng tới' }
  ];
  assert.equal(new Set(deck.slice(1).map(entry => normalize(entry.meaning))).size, 4,
    'four distinct strings under normalize()');
  const counted = countDistractorCandidates(deck, deck[0], 'meaning');
  assert.equal(counted, 2);
  assert.equal(distractors(deck, deck[0], 'meaning').length, counted);
  assert.ok(counted < NEEDED, 'a four-option card cannot be built from this deck');
});

test('a word-field question never offers another headword with the same gloss', () => {
  const deck = [
    { id: 0, word: 'generate', pos: 'v', meaning: 'tạo ra' },
    { id: 1, word: 'produce', pos: 'v', meaning: 'Tạo Ra' },       // same gloss, different case
    { id: 2, word: 'create', pos: 'v', meaning: 'tạo ra.' },       // same gloss, edge punctuation
    { id: 3, word: 'make', pos: 'v', meaning: 'làm' },
    { id: 4, word: 'build', pos: 'v', meaning: 'xây dựng' }
  ];
  const picked = distractors(deck, deck[0], 'word');
  assert.ok(!picked.some(entry => [1, 2].includes(entry.id)),
    'rows sharing the answer gloss are excluded in both directions of the typed contract');
  assert.equal(countDistractorCandidates(deck, deck[0], 'word'), picked.length);
});

test('the count is capped by its limit argument and by an unusable answer row', () => {
  const deck = [
    { id: 0, word: 'target', pos: 'n', meaning: 'mục tiêu' },
    { id: 1, word: 'a', pos: 'n', meaning: 'một' },
    { id: 2, word: 'b', pos: 'n', meaning: 'hai' },
    { id: 3, word: 'c', pos: 'n', meaning: 'ba' }
  ];
  assert.equal(countDistractorCandidates(deck, deck[0], 'meaning', 2), 2, 'the limit is honoured');
  assert.equal(countDistractorCandidates(deck, deck[0], 'meaning', 0), 0);
  assert.equal(countDistractorCandidates(deck, deck[0], 'meaning', -4), 0, 'a negative limit cannot count');
  assert.equal(countDistractorCandidates(deck, deck[0], 'meaning', Number.NaN), NEEDED,
    'a non-finite limit falls back to the option count, it does not scan forever');
});

test('an answer row with no usable text answers 0 instead of throwing', () => {
  const deck = [{ id: 1, word: 'a', pos: 'n', meaning: 'một' }, { id: 2, word: 'b', pos: 'n', meaning: 'hai' }];
  for (const blank of [null, undefined, {}, { word: '  ', meaning: '  ' }]) {
    assert.equal(countDistractorCandidates(deck, blank, 'meaning'), 0, `blank subject ${JSON.stringify(blank)}`);
  }
  assert.equal(countDistractorCandidates([], deck[0], 'meaning'), 0, 'an empty pool has no candidates');
  assert.equal(countDistractorCandidates(null, deck[0], 'meaning'), 0, 'a non-array pool is empty, not an error');
});

test('the candidate rule is stable across calls on the same deck (no hidden ordering state)', () => {
  const deck = [
    { id: 0, word: 'target', pos: 'n', meaning: 'mục tiêu' },
    { id: 1, word: 'a', pos: 'n', meaning: 'một' },
    { id: 2, word: 'b', pos: 'n', meaning: 'hai' },
    { id: 3, word: 'c', pos: 'n', meaning: 'ba' },
    { id: 4, word: 'd', pos: 'n', meaning: 'bốn' }
  ];
  const first = countDistractorCandidates(deck, deck[0], 'meaning');
  for (let i = 0; i < 5; i += 1) assert.equal(countDistractorCandidates(deck, deck[0], 'meaning'), first);
  // The rule's exclusion set is per call, never shared state between two subjects.
  const other = countDistractorCandidates(deck, deck[1], 'meaning');
  assert.equal(countDistractorCandidates(deck, deck[0], 'meaning'), first);
  assert.equal(other, NEEDED);
});

test('the option-key memo cannot disagree with a fresh computation of the same keys', () => {
  const rows = [
    { id: 1, word: 'Hello, World.', meaning: 'Xin chào, thế giới!' },
    { id: 2, word: '  spaced   out ', meaning: 'giãn  cách' },
    { id: 3, word: '“quoted”', meaning: 'được trích dẫn' }
  ];
  for (const row of rows) {
    for (const field of ['word', 'meaning']) {
      assert.deepEqual(optionKeys(row, field), [normalize(row[field]), normalizeTyped(row[field])].filter(Boolean),
        `cached keys for ${row.id}.${field}`);
    }
  }
});
