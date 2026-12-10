// Boot-time application state (src/app/app/initial-state.js), extracted from createApp.
//
// The module is called with explicit inputs (vocabulary rows, the phrase bank result and
// a storage handle) against an in-memory store that behaves like localStorage: a missing
// key reads as null, and writes are kept as strings. The tests pin:
//   * derived vocabulary views (headwords, family heads, valid ids),
//   * the active deck (archived rows are kept in the data but not taught or counted),
//   * the CEFR selection (defaults, stored levels, damaged records, the one-time write),
//   * the persisted stores (folded and filtered ids, legacy session size, repaired records),
//   * the phrase bank pass-through and the telemetry opt-in gate.
// Every expectation is the behaviour createApp had before the extraction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const initialState = await import(pathToFileURL(path.join(APP, 'app', 'initial-state.js')).href);
const cefr = await import(pathToFileURL(path.join(APP, 'domain', 'cefr.js')).href);
const { buildInitialAppState, deriveVocabularyViews } = initialState;
const { selectedCefrLevels } = cefr;
const { SESSION_SIZES } = await import(pathToFileURL(path.join(APP, 'domain', 'study-config.js')).href);

const KEYS = Object.freeze({
  progress: 'chuyen-anh.progress.v1',
  prefs: 'chuyen-anh.prefs.v1',
  favorites: 'chuyen-anh.favorites.v1',
  study: 'chuyen-anh.study.v1',
  flagged: 'chuyen-anh.flagged.v1',
  cefr: 'chuyen-anh.cefr.v1',
  presentation: 'chuyen-anh.presentation.v1',
  language: 'chuyen-anh.language.v1',
  telemetryConsent: 'chuyen-anh.telemetry-consent.v1',
  telemetryLog: 'chuyen-anh.telemetry.v1'
});

// localStorage-like store: missing keys read as null, values are strings.
function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const writes = [];
  const reads = [];
  return {
    map,
    writes,
    reads,
    getItem(key) { reads.push(key); return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { writes.push(key); map.set(key, String(value)); },
    removeItem(key) { writes.push(key); map.delete(key); }
  };
}

const PHRASE_OK = Object.freeze({ data: [{ id: 'P001' }, { id: 'P002' }], version: 'test' });
const EMPTY_PHRASES = Object.freeze({ data: [], version: '' });

// A small vocabulary: two active headwords, one family member folded under `alpha`,
// one archived headword.
function rows() {
  return [
    { id: 'v1', word: 'alpha', cefr: 'B2', senses: [] },
    { id: 'v2', word: 'beta', cefr: 'C1', senses: [] },
    { id: 'v3', word: 'alphas', cefr: 'B2', familyHead: 'v1', senses: [] },
    { id: 'v4', word: 'gamma', cefr: 'A1', tags: ['curation:archived'], senses: [] }
  ];
}

function build(options = {}) {
  const storage = options.storage ?? fakeStorage();
  const state = buildInitialAppState({
    rows: options.rows ?? rows(),
    phraseBank: options.phraseBank ?? PHRASE_OK,
    phraseBankError: options.phraseBankError ?? '',
    storage
  });
  return { state, storage };
}

test('derived vocabulary: family members are not headwords but keep their head mapping', () => {
  const { state } = build();
  assert.deepEqual(state.vocabulary.map(entry => entry.id), ['v1', 'v2', 'v4']);
  assert.deepEqual([...state.validIds].sort(), ['v1', 'v2', 'v4']);
  assert.equal(state.familyHeadOf.get('v3'), 'v1', 'the family member maps to its head');
});

test('derived vocabulary: the full row list feeds the family map, not only the headwords', () => {
  const views = deriveVocabularyViews(rows());
  assert.equal(views.familyHeadOf.size, 1);
  assert.equal(views.familyHeadOf.has('v3'), true);
  assert.equal(views.vocabulary.some(entry => entry.id === 'v3'), false);
});

test('deck: archived headwords stay in the data and validIds, but are not taught or counted', () => {
  const { state } = build();
  assert.deepEqual(state.deck.map(entry => entry.id), ['v1', 'v2']);
  assert.deepEqual([...state.deckIds].sort(), ['v1', 'v2']);
  assert.equal(state.archivedIds.has('v4'), true);
  // Archived rows remain valid: stored progress and imports for them must survive.
  assert.equal(state.validIds.has('v4'), true);
});

test('deck: with nothing archived, deck equals vocabulary', () => {
  const plain = rows().filter(entry => !(entry.tags ?? []).includes('curation:archived'));
  const { state } = build({ rows: plain });
  assert.deepEqual(state.deck.map(entry => entry.id), state.vocabulary.map(entry => entry.id));
});

test('CEFR: an empty store gets the documented default, written back once', () => {
  const { state, storage } = build();
  assert.deepEqual(selectedCefrLevels(state.cefrSelection), ['B2', 'C1'], 'documented default is B2 and C1');
  assert.notEqual(storage.map.get(KEYS.cefr), undefined, 'the resolved selection is persisted at boot');
  assert.equal(storage.writes.filter(key => key === KEYS.cefr).length, 1, 'written exactly once');
});

test('CEFR: a stored selection survives boot and is not rewritten', () => {
  const stored = JSON.stringify({ version: 1, levels: ['A1'], unclassified: false });
  const storage = fakeStorage({ [KEYS.cefr]: stored });
  const { state } = build({ storage });
  assert.deepEqual(selectedCefrLevels(state.cefrSelection), ['A1']);
  assert.equal(storage.writes.includes(KEYS.cefr), false, 'an existing record is not rewritten');
  assert.equal(storage.map.get(KEYS.cefr), stored);
});

test('CEFR: a damaged record falls back to the default and is left for the sanitiser', () => {
  const storage = fakeStorage({ [KEYS.cefr]: '{not json' });
  const { state } = build({ storage });
  assert.deepEqual(selectedCefrLevels(state.cefrSelection), ['B2', 'C1']);
  // The key was not null, so boot does not overwrite it.
  assert.equal(storage.writes.includes(KEYS.cefr), false);
});

test('persisted: favourites and flags drop unknown ids and fold family members to their head', () => {
  const storage = fakeStorage({
    [KEYS.favorites]: JSON.stringify(['v2', 'v3', 'ghost']),
    [KEYS.flagged]: JSON.stringify(['v1', 'nope'])
  });
  const { state } = build({ storage });
  assert.deepEqual([...state.favorites].sort(), ['v1', 'v2'], 'v3 folds to v1; ghost is dropped');
  assert.deepEqual([...state.flagged], ['v1'], 'unknown ids are dropped');
});

test('persisted: an absent flag list is written as an explicit empty list', () => {
  const { storage } = build();
  assert.equal(storage.map.get(KEYS.flagged), '[]');
});

test('persisted: a pre-beta5 session size is adopted, not reset to the default', () => {
  const storage = fakeStorage({ [KEYS.prefs]: JSON.stringify({ sessionSize: 50 }) });
  const { state } = build({ storage });
  assert.equal(state.studyConfig.size, 50);
  assert.equal(storage.map.get(KEYS.study), JSON.stringify(state.studyConfig), 'resolved config is stored');
});

test('persisted: an existing study configuration is kept as stored, not replaced by the prefs size', () => {
  const stored = { size: 30 };
  const storage = fakeStorage({
    [KEYS.study]: JSON.stringify(stored),
    [KEYS.prefs]: JSON.stringify({ sessionSize: 50 })
  });
  const { state } = build({ storage });
  assert.equal(state.studyConfig.size, 30);
});

test('persisted: a damaged presentation record is repaired on disk once', () => {
  const storage = fakeStorage({ [KEYS.presentation]: JSON.stringify({ interface: 'nonsense' }) });
  const { state } = build({ storage });
  assert.equal(storage.map.get(KEYS.presentation), JSON.stringify(state.presentation));
  const repairs = storage.writes.filter(key => key === KEYS.presentation).length;
  assert.ok(repairs >= 1);
});

test('persisted: language defaults to Vietnamese and honours a stored English choice', () => {
  assert.equal(build().state.language, 'vi');
  const storage = fakeStorage({ [KEYS.language]: 'en' });
  assert.equal(build({ storage }).state.language, 'en');
});

test('persisted: progress is an object keyed by known ids and starts empty on a fresh store', () => {
  const { state } = build();
  assert.equal(typeof state.progress, 'object');
  assert.deepEqual(Object.keys(state.progress).filter(id => !state.validIds.has(id)), []);
});

test('phrases: the phrase bank data passes through and the error text is kept', () => {
  const { state } = build({ phraseBank: PHRASE_OK });
  assert.deepEqual(state.phrases.map(entry => entry.id), ['P001', 'P002']);
  assert.equal(state.phraseBankError, '');
});

test('phrases: a failed phrase load boots with an empty bank and reports the error', () => {
  const { state } = build({ phraseBank: EMPTY_PHRASES, phraseBankError: 'damaged block' });
  assert.deepEqual(state.phrases, []);
  assert.equal(state.phraseBankError, 'damaged block');
  assert.equal(state.deck.length, 2, 'a damaged phrase block does not affect the word deck');
});

test('telemetry: nothing is read or written without consent', () => {
  const { state, storage } = build();
  assert.equal(state.telemetryConsent.enabled, false);
  assert.deepEqual(state.telemetryLog, []);
  assert.equal(storage.writes.some(key => key === KEYS.telemetryLog), false);
  assert.equal(storage.reads.includes(KEYS.telemetryLog), false, 'the log is not even read');
});

test('each build returns independent collections (no state shared between boots)', () => {
  const a = build().state;
  const b = build().state;
  assert.notEqual(a.favorites, b.favorites);
  assert.notEqual(a.flagged, b.flagged);
  assert.notEqual(a.vocabulary, b.vocabulary);
  a.favorites.add('v1');
  assert.equal(b.favorites.has('v1'), false);
});

test('empty input boots with an empty deck and does not throw', () => {
  const { state } = build({ rows: [] });
  assert.deepEqual(state.vocabulary, []);
  assert.deepEqual(state.deck, []);
  assert.equal(state.validIds.size, 0);
});

// A store that throws on every access is not hypothetical: Safari's "Block All Cookies", a
// partitioned third-party frame, Firefox's `dom.storage.enabled=false`, and any page where the
// user has denied site data all make `localStorage` throw on the *first* property access. The
// boot path must survive it, because the alternative is the defect this branch fixed at the
// shell level: a permanent loading splash with an empty #app (DEF-06).
//
// The stored-record loaders already read through `readJson`, which catches. The one-time
// "repair this record" writes were guarded too. What was NOT guarded were the five raw
// `getItem` probes that decide whether a repair is needed: they sat directly in the boot path,
// so a throwing store escaped `buildInitialAppState` before anything rendered.
function throwingStorage(error = new Error('SecurityError: The operation is insecure.')) {
  const touched = [];
  const throwAt = key => { touched.push(key); throw error; };
  return {
    touched,
    getItem: throwAt,
    setItem: throwAt,
    removeItem: throwAt
  };
}

test('a storage that throws on every access does not prevent the app state from building', () => {
  const storage = throwingStorage();
  const state = buildInitialAppState({ rows: rows(), phraseBank: PHRASE_OK, phraseBankError: '', storage });
  // The app is usable: the deck is derived from the data, not from storage.
  assert.deepEqual(state.vocabulary.map(entry => entry.id), ['v1', 'v2', 'v4']);
  assert.equal(state.phrases.length, 2);
  // Preferences fall back to the documented defaults rather than half-initialised values.
  assert.equal(typeof state.prefs.sessionSize, 'number');
  assert.ok(SESSION_SIZES.includes(state.studyConfig.size),
    'the study configuration is a real one, not a partially written record');
});

test('a storage that throws only on write still builds the state', () => {
  const map = new Map();
  const storage = {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('QuotaExceededError'); }
  };
  const state = buildInitialAppState({ rows: rows(), phraseBank: PHRASE_OK, phraseBankError: '', storage });
  assert.deepEqual(state.vocabulary.map(entry => entry.id), ['v1', 'v2', 'v4']);
});

test('a storage that throws only on read still builds the state', () => {
  const storage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() {},
    removeItem() {}
  };
  const state = buildInitialAppState({ rows: rows(), phraseBank: PHRASE_OK, phraseBankError: '', storage });
  assert.deepEqual(state.vocabulary.map(entry => entry.id), ['v1', 'v2', 'v4']);
});

// Data loss on an unreadable store (CodeRabbit, PR #107): "cannot read" is not "absent".
//
// This is the case that matters and it is not the all-throwing store above. Some browsers
// make `localStorage.getItem` throw while `setItem` still works (a partitioned frame, a
// profile that lost storage access mid-session). If the boot treats the failed read as an
// absent record, its one-time repair write succeeds and the learner's saved hard-word list
// is replaced by the empty in-memory fallback. The list is gone and nothing reported it.
//
// The fixture therefore throws ONLY on read. The assertion is not "the app booted" - it is
// "the boot did not write over a record it could not read".
test('an unreadable flagged/study/presentation record is never overwritten by the boot', () => {
  const map = new Map([
    // A learner with a real hard-word list, a chosen CEFR selection and a presentation
    // preference. These are the three records the boot repairs when it believes them absent.
    ['chuyen-anh.flagged.v1', JSON.stringify(['v1', 'v2'])],
    ['chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['C1'], unclassified: false })],
    ['chuyen-anh.presentation.v1', JSON.stringify({ meanings: 'hide' })]
  ]);
  const writes = [];
  const storage = {
    getItem(key) { throw new Error('SecurityError: read denied'); },
    setItem(key, value) { writes.push(key); map.set(key, String(value)); },
    removeItem(key) { writes.push(key); map.delete(key); }
  };

  const state = buildInitialAppState({ rows: rows(), phraseBank: PHRASE_OK, phraseBankError: '', storage });

  // The app still boots and is usable.
  assert.deepEqual(state.vocabulary.map(entry => entry.id), ['v1', 'v2', 'v4']);
  // No repair write touched a record whose current value could not be read.
  assert.deepEqual(writes, [],
    'the boot must not write to a store it cannot read: ' + writes.join(', '));
  // The learner's records are byte-identical to what they were.
  assert.deepEqual(map.get('chuyen-anh.flagged.v1'), JSON.stringify(['v1', 'v2']),
    'the saved hard-word list survives a boot that could not read it');
  assert.deepEqual(map.get('chuyen-anh.cefr.v1'), JSON.stringify({ version: 1, levels: ['C1'], unclassified: false }));
  assert.deepEqual(map.get('chuyen-anh.presentation.v1'), JSON.stringify({ meanings: 'hide' }));
});

// The negative control for the rule above: when the store DOES answer and the record is
// genuinely absent, the boot must still initialise it. Without this, the fix above could
// pass by never writing anything at all.
test('a readable store with an absent record is still initialised', () => {
  const map = new Map();
  const writes = [];
  const storage = {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem(key, value) { writes.push(key); map.set(key, String(value)); },
    removeItem(key) { map.delete(key); }
  };
  buildInitialAppState({ rows: rows(), phraseBank: PHRASE_OK, phraseBankError: '', storage });
  assert.ok(writes.length > 0, 'an absent record on a readable store is initialised');
  assert.ok(map.has('chuyen-anh.flagged.v1'), 'the hard-word list key is created when genuinely absent');
});
