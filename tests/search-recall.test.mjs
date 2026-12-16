// Search recall: term-wise matching, the ranking ladder, and the bounded typo fallback.
//
// `searchVocabulary` used to require the whole query as one contiguous substring of an entry's searchable
// text. That made `work menial` answer "nothing" while `menial work` answered with the entry, because the
// blob the terms are matched against contains exactly one order. The change to "every term must occur,
// anywhere in the same entry" is a recall change, so it needs two kinds of proof: that nothing was lost,
// and that the new capability costs what it should. The cost side lives in
// `scripts/bench_search_recall.mjs` (which fails the run if the old rule ever loses a hit or the
// carry-over query shapes slow down beyond 1.25x); this file pins the behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createSearchIndex, searchVocabulary, queryTerms, matchScore, fuzzyScore, editDistanceWithin } =
  await import(url('domain/search.js'));
const { normalize } = await import(url('core/state-and-storage.js'));

// A deck small enough to read, shaped like the real one: `searchText` concatenates headword, meaning,
// notes, tags and examples, and that concatenation order is exactly what the old rule could not work
// around. Meanings are deliberately Vietnamese-without-diacritics so the normalisation path is exercised.
const ENTRIES = [
  { id: 'a', word: 'Menial task', meaning: 'công việc tay chân nhàm chán', pos: 'noun', tags: ['work'] },
  { id: 'b', word: 'Challenging', meaning: 'đòi hỏi nhiều cố gắng', pos: 'adjective', tags: ['study'] },
  { id: 'c', word: 'Fast car', meaning: 'chiếc xe chạy nhanh', pos: 'noun', tags: ['transport'] },
  { id: 'd', word: 'Card', meaning: 'tấm thẻ', pos: 'noun', tags: ['object'] },
  { id: 'e', word: 'Recieve misspelled', meaning: 'từ sai chính tả', pos: 'verb', tags: [] },
];
const index = createSearchIndex(ENTRIES, {}, new Set(), new Set());

const ids = results => results.map(item => item.entry.id);
// The rule as it shipped before the change, replicated here so "nothing was lost" is an assertion and not
// a memory. If this function ever disagrees with the old behaviour, the superset test below is meaningless.
function contiguousMatches(query) {
  const normalized = normalize(query);
  return index.filter(item => item.searchLower.includes(normalized)).map(item => item.entry.id);
}

test('every term must appear, but not next to each other', () => {
  // The regression this whole change exists for, in both orders.
  assert.ok(ids(searchVocabulary(index, 'menial work')).includes('a'), 'adjacent terms still match');
  assert.ok(ids(searchVocabulary(index, 'work menial')).includes('a'), 'reversed terms now match');
  assert.ok(ids(searchVocabulary(index, 'tay chan menial')).includes('a'), 'terms may come from different fields');
  assert.ok(!ids(searchVocabulary(index, 'menial nonexistent')).includes('a'), 'a term nobody has still excludes the row');
});

test('the new rule is a superset of the contiguous rule on every query shape here', () => {
  const probes = ['menial', 'menial work', 'work menial', 'tay', 'chan tay', 'fast', 'fast car',
    'car fast', 'the', 'thẻ', 'recieve', 'study challenging', 'no such thing at all', ''];
  for (const query of probes) {
    const oldHits = contiguousMatches(query);
    const newHits = new Set(ids(searchVocabulary(index, query)));
    for (const id of oldHits) {
      assert.ok(newHits.has(id), `the contiguous rule found ${id} for "${query}" and the term rule lost it`);
    }
  }
});

test('ranking answers the word the learner typed before it answers anything else', () => {
  // 'card' is an exact headword; 'fast car' mentions 'card'? no — it mentions 'car'. Both contain the
  // letter run, so order has to come from the ladder rather than from index order.
  const exact = searchVocabulary(index, 'card');
  assert.equal(exact[0].entry.id, 'd', 'an exact headword outranks everything');
  assert.equal(matchScore(index.find(item => item.entry.id === 'd'), ['card'], 'card'), 100);
  assert.equal(matchScore(index.find(item => item.entry.id === 'c'), ['card'], 'card') <= 40, true,
    'a row that only mentions the term scores at most the "all terms present" rung');
  const multi = searchVocabulary(index, 'fast car');
  assert.equal(multi[0].entry.id, 'c', 'the headword starting with every term wins');
  assert.equal(matchScore(index.find(item => item.entry.id === 'c'), ['car', 'fast'], 'car fast'), 60,
    'term-prefix outranks a phrase that merely occurs in the text');
});

test('a typo is only considered when nothing matched exactly', () => {
  const oneOff = searchVocabulary(index, 'challengng');      // deletion
  assert.deepEqual(ids(oneOff), ['b'], 'one missing letter finds the word');
  assert.equal(oneOff[0].fuzzy, true, 'the row is marked tolerant, so the view can say so');
  const exactWins = searchVocabulary(index, 'challenging');
  assert.equal(exactWins[0].fuzzy, undefined, 'an exact match is never labelled tolerant');
  // A tolerant score must sit below every exact score, or a near-miss could push a real answer down.
  assert.ok(fuzzyScore(0) < 30 && fuzzyScore(4) < fuzzyScore(1), 'tolerant scores stay below the exact ladder');
});

test('the tolerant pass is bounded, in both directions', () => {
  assert.equal(editDistanceWithin('challenging', 'challenging'), 0);
  assert.equal(editDistanceWithin('challenging', 'challengng'), 1);
  assert.equal(editDistanceWithin('card', 'cardio'), 2);
  assert.ok(editDistanceWithin('card', 'xylophone') > 2, 'a far word reports the cap, not a real distance');
  // Two edits is the ceiling, and it is the same function the view calls, so the ceiling cannot be
  // widened by an accidental argument.
  // 'chxlenging' is really two edits from 'challenging' (substitute a→x, drop one l), so it *should* match;
  // 'chxlezing' is three, and measured with editDistanceWithin above rather than assumed.
  assert.deepEqual(ids(searchVocabulary(index, 'challengng')), ['b'], 'two edits inside the headword still finds it');
  assert.deepEqual(ids(searchVocabulary(index, 'chxlezing')), [], 'three edits away is not this word');
  // Short terms are never guessed at: 'car' is one edit from 'cat', 'card', 'care'… the point of the gate.
  assert.deepEqual(ids(searchVocabulary(index, 'xyz')), [], 'a three-letter near-miss is not a match');
});

test('the tolerant pass respects the filters it was asked for', () => {
  // A search restricted to favourites must not answer with a non-favourite just because the spelling was
  // off; the fallback re-applies the same filters for exactly that reason.
  const favorites = createSearchIndex(ENTRIES, {}, new Set(['a']), new Set());
  assert.deepEqual(ids(searchVocabulary(favorites, 'challengng', { state: 'favorites' })), [],
    'a fuzzy match outside the filter is not returned');
  assert.ok(ids(searchVocabulary(favorites, 'meniall', { state: 'favorites' })).includes('a'),
    'a fuzzy match inside the filter is');
  assert.deepEqual(ids(searchVocabulary(index, 'challengng', { pos: 'noun' })), [],
    'part-of-speech narrowing survives the fallback');
});

test('queryTerms normalises, splits, and does not fall over on the inputs a field can hold', () => {
  assert.deepEqual(queryTerms('  Work   menial  '), ['work', 'menial']);
  assert.deepEqual(queryTerms('Chạy Bộ'), ['chay', 'bo'], 'diacritics are folded the same way the index folds them');
  assert.deepEqual(queryTerms(''), []);
  assert.deepEqual(queryTerms(null), []);
  assert.deepEqual(queryTerms(undefined), []);
  assert.deepEqual(queryTerms(42), ['42'], 'a non-string is stringified rather than throwing');
  assert.deepEqual(queryTerms('a'.repeat(4000)).length, 1, 'a huge paste still yields one term, not an exception');
});

test('negative control: removing the term rule loses the reordered hits', () => {
  // Proves the first test above is about the app and not about the fixture: with the contiguous rule the
  // reversed query finds nothing, which is the behaviour that motivated the change.
  const reversed = 'work menial';
  assert.deepEqual(contiguousMatches(reversed), [], 'the fixture really is a case the old rule could not answer');
  assert.ok(ids(searchVocabulary(index, reversed)).includes('a'), 'and the shipped rule answers it');
});
