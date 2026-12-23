// Learning signals and the individually switchable dashboard components
// (src/app/domain/study-signals.js, plus the E1 preference switches).
//
// Three groups of invariants, in the order the feature can fail:
//   1. the rules — each signal needs its evidence, at its exact boundary, one row
//      per word, ranked, capped, and phrased only from numbers that are stored;
//   2. the dismissal — bound to the evidence, not to the word; immune to hostile
//      stored shapes; and reversible by the data changing on its own;
//   3. the switches — the whitelist the profile store accepts, the backup contract
//      that must not break, and the render that must obey them.
//
// `now` is always an explicit argument. Any test that used the wall clock would
// pass today and fail after the threshold it claims to check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const APP = path.join(ROOT, 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const {
  SIGNAL_KINDS, SIGNAL_LIMIT, SIGNAL_RULES, SIGNAL_STORAGE_KEY,
  dismissSignal, evaluateStudySignals, evidenceFingerprint, loadSignalDismissals,
  sanitizeSignalDismissals, saveSignalDismissals, signalKey, visibleSignals
} = await import(url('domain/study-signals.js'));
const { DEFAULT_PREFS } = await import(url('core/state-and-storage.js'));
const { PREF_TYPES, loadPrefs, sanitizePrefs, savePrefs, validateImportPayload } = await import(url('storage/learner-data.js'));

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-14T09:00:00Z');

// A stored record as the scheduler writes it: only the fields the rules read.
const record = (state, { correct = 0, wrong = 0, last = NOW, next = NOW + DAY } = {}) => ({
  state, correctCount: correct, wrongCount: wrong, lastReviewed: last, nextReview: next,
  streak: 0, interval: 1, ease: 2.5, difficulty: 0.5
});

const rows = (...pairs) => new Map(pairs.map(([id, word]) => [id, { id, word, meaning: word }]));

// Run the rules over `{ id: record }` with a deck that names every id. The deck is built from the
// keys the same defensive way the rules themselves read them: the hostile-payload test passes
// `null`, `undefined`, a string and a number, and a helper that called `Object.keys` on them
// crashed before the function under test ever saw the value (T12).
function signals(progress, options = {}) {
  const ids = progress && typeof progress === 'object' && !Array.isArray(progress)
    ? Object.keys(progress) : [];
  return evaluateStudySignals({
    progress, rowsById: rows(...ids.map(id => [id, `word-${id}`])),
    now: NOW, ...options
  });
}

// -------------------------------------------------------------- 1. the rules

test('overdue: only fires once the review date is days past, not merely past', () => {
  const justLate = { a: record('review', { correct: 3, next: NOW - (SIGNAL_RULES.overdueDays - 1) * DAY - 60000 }) };
  assert.deepEqual(signals(justLate), [], 'one day short of the threshold is not a signal');

  const atThreshold = { a: record('review', { correct: 3, next: NOW - SIGNAL_RULES.overdueDays * DAY }) };
  const found = signals(atThreshold);
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'overdue');
  assert.equal(found[0].evidenceValue, `${SIGNAL_RULES.overdueDays}`,
    'the fingerprint counts whole days, which is all the sentence quotes');
});

test('recurringMiss: repeated misses count only when the word is off the weak list', () => {
  const below = signals({ a: record('review', { correct: 4, wrong: SIGNAL_RULES.recurringMisses - 1 }) });
  assert.deepEqual(below, [], 'one miss short of the threshold is not a signal');

  const weak = signals({ a: record('weak', { correct: 0, wrong: 9, next: NOW + 30 * DAY }) });
  assert.deepEqual(weak, [], 'the weak spotlight already lists this word; a second line is noise');

  const found = signals({ a: record('review', { correct: 2, wrong: SIGNAL_RULES.recurringMisses, next: NOW + 30 * DAY }) });
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'recurringMiss');
  assert.match(found[0].evidence, /2 lần/, 'the evidence quotes the stored count');
});

test('falseMastery: mastered plus recorded misses, and it outranks every other kind', () => {
  const clean = signals({ a: record('mastered', { correct: 40, wrong: SIGNAL_RULES.falseMasteryMisses - 1, next: NOW + 60 * DAY }) });
  assert.deepEqual(clean, [], 'a mastered word with one early miss is normal, not a contradiction');

  const found = signals({ a: record('mastered', { correct: 18, wrong: SIGNAL_RULES.falseMasteryMisses, next: NOW + 60 * DAY }) });
  assert.equal(found[0].kind, 'falseMastery');
  assert.match(found[0].evidence, /2\/20/, 'the evidence shows misses against total turns');
});

test('dormant: needs a learning word, a real review, and the idle window', () => {
  assert.deepEqual(signals({ a: record('learning', { correct: 1, last: NOW - (SIGNAL_RULES.dormantDays - 1) * DAY, next: NOW + DAY }) }),
    [], 'one day inside the window is not abandonment');
  const found = signals({ a: record('learning', { correct: 1, last: NOW - SIGNAL_RULES.dormantDays * DAY, next: NOW + 30 * DAY }) });
  assert.equal(found[0].kind, 'dormant');
  assert.equal(found[0].evidenceValue, `${SIGNAL_RULES.dormantDays}/1`,
    'idle days AND turns studied: the sentence prints both');
  assert.deepEqual(signals({ a: record('new', { correct: 0, wrong: 0, last: null, next: null }) }),
    [], 'a word never studied cannot be abandoned');
});

test('rules: a word yields at most one row, and the kinds are ranked by urgency', () => {
  const progress = {
    m: record('mastered', { correct: 5, wrong: 4, next: NOW - 40 * DAY }),
    r: record('review', { correct: 1, wrong: 3, next: NOW + 30 * DAY }),
    d: record('learning', { correct: 1, wrong: 1, last: NOW - 60 * DAY, next: NOW - 5 * DAY }),
    o: record('review', { correct: 2, wrong: 0, next: NOW - 4 * DAY })
  };
  assert.deepEqual(signals(progress).map(signal => signal.id), ['m', 'r', 'd', 'o'],
    'falseMastery, then recurringMiss, then dormant, then overdue — and only one row each');
  assert.deepEqual(signals(progress).map(signal => signal.kind), ['falseMastery', 'recurringMiss', 'dormant', 'overdue']);
});

test('rules: within a kind the strongest evidence leads, ties break on the word', () => {
  const progress = {
    a: record('review', { correct: 1, wrong: 2, next: NOW + 30 * DAY }),
    b: record('review', { correct: 1, wrong: 7, next: NOW + 30 * DAY }),
    c: record('review', { correct: 1, wrong: 7, next: NOW + 30 * DAY })
  };
  const ids = signals(progress).map(signal => signal.id);
  assert.deepEqual([ids[0], ids[1]], ['b', 'c'], 'the larger miss count is shown first');
  assert.equal(ids[2], 'a');
});

test('rules: an explicit limit caps the list, and no limit returns every candidate', () => {
  const progress = {};
  for (let i = 0; i < 12; i++) progress[`w${i}`] = record('review', { correct: 0, wrong: 3, next: NOW + 30 * DAY });
  assert.equal(signals(progress).length, 12, 'the rules do not truncate what the learner might still see');
  assert.equal(signals(progress, { limit: 2 }).length, 2);
  assert.deepEqual(signals(progress, { limit: 0 }), [], 'a zero limit renders nothing');
});

test('display: the panel limit applies AFTER dismissal, so a hidden row promotes the next one', () => {
  // Capping before filtering was a live bug: with more than SIGNAL_LIMIT candidates,
  // dismissing the top row left a four-row panel and a fifth candidate invisible, and
  // after five dismissals the panel read "no signals" while signals remained.
  const progress = {};
  for (let i = 0; i < 12; i++) progress[`w${i}`] = record('review', { correct: 0, wrong: 3, next: NOW + 30 * DAY });
  const all = signals(progress);
  assert.equal(visibleSignals(all, {}).length, SIGNAL_LIMIT, 'the panel shows five rows');
  let dismissals = {};
  for (const signal of all.slice(0, SIGNAL_LIMIT)) dismissals = dismissSignal(dismissals, signal, NOW);
  const after = visibleSignals(all, dismissals);
  assert.equal(after.length, SIGNAL_LIMIT, 'the next five candidates fill the panel');
  assert.deepEqual(after.map(s => s.id), all.slice(SIGNAL_LIMIT, 2 * SIGNAL_LIMIT).map(s => s.id),
    'promotion follows the ranking, not the leftover order');
  assert.equal(visibleSignals(all, dismissals, null).length, 12 - SIGNAL_LIMIT,
    'without a display cap the caller sees every candidate that is not dismissed');
});

test('fingerprint: every number the sentence quotes belongs to the dismissal', () => {
  // Codex review, PR #120: a falseMastery row says "missed 2 of 20 first-pass turns".
  // Answering correctly takes it to 2/21 — the same miss count, a different claim, which
  // must not stay hidden because the headline number is unchanged.
  const before = signals({ a: record('mastered', { correct: 18, wrong: 2, next: NOW + 60 * DAY }) });
  assert.equal(before[0].evidenceValue, '2/20');
  const dismissed = dismissSignal({}, before[0], NOW);
  const after = signals({ a: record('mastered', { correct: 19, wrong: 2, next: NOW + 60 * DAY }) });
  assert.equal(after[0].evidenceValue, '2/21', 'the evidence changed');
  assert.equal(visibleSignals(after, dismissed).length, 1, 'and the changed claim is shown again');

  // The recurring-miss row prints the stored state too: a word that becomes weak leaves
  // that claim (it is on the spotlight now), so the old dismissal must not persist.
  const missed = signals({ b: record('review', { correct: 1, wrong: 3, next: NOW + 30 * DAY }) });
  assert.equal(missed[0].evidenceValue, '3:review');
  const hid = dismissSignal({}, missed[0], NOW);
  const nowWeak = signals({ b: record('weak', { correct: 1, wrong: 3, next: NOW + 30 * DAY }) });
  assert.deepEqual(nowWeak, [], 'a weak word is not a recurring-miss-off-the-list signal');
  const stillReview = signals({ b: record('mastered', { correct: 1, wrong: 3, next: NOW + 60 * DAY }) });
  assert.equal(visibleSignals(stillReview, hid).length, 1, 'a state change re-surfaces the row');

  // Dormancy quotes idle days AND turns studied.
  const idle = signals({ c: record('learning', { correct: 1, wrong: 0, last: NOW - 60 * DAY, next: NOW + 30 * DAY }) });
  assert.equal(idle[0].evidenceValue, '60/1');
  const idleDismissed = dismissSignal({}, idle[0], NOW);
  const practised = signals({ c: record('learning', { correct: 2, wrong: 0, last: NOW - 60 * DAY, next: NOW + 30 * DAY }) });
  assert.equal(visibleSignals(practised, idleDismissed).length, 1, 'another turn studied is another claim');
});

test('rules: only the pool the learner studies is considered, and unknown words are never named', () => {
  const progress = { in: record('review', { correct: 0, wrong: 3, next: NOW + 30 * DAY }), out: record('review', { correct: 0, wrong: 9, next: NOW + 30 * DAY }) };
  assert.deepEqual(signals(progress, { poolIds: new Set(['in']) }).map(s => s.id), ['in'],
    'a CEFR-filtered-out word must not resurface on the dashboard');

  // A record whose word is no longer in the deck: naming it would offer nothing to open.
  const orphan = evaluateStudySignals({ progress: { gone: progress.out }, rowsById: new Map(), now: NOW });
  assert.deepEqual(orphan, []);
});

test('rules: an evidence sentence never states a number the record does not hold', () => {
  const found = signals({ a: record('mastered', { correct: 11, wrong: 4, next: NOW + 60 * DAY }) });
  const numbers = found[0].evidence.match(/\d+/g).map(Number);
  assert.deepEqual(numbers.sort((x, y) => x - y), [4, 15], 'misses and total turns, both from stored counters');
});

test('rules: labels and evidence follow the interface language without re-ranking', () => {
  const progress = {
    a: record('review', { correct: 1, wrong: 3, next: NOW + 30 * DAY }),
    b: record('mastered', { correct: 1, wrong: 2, next: NOW + 60 * DAY })
  };
  const vi = signals(progress, { language: 'vi' });
  const en = signals(progress, { language: 'en' });
  assert.deepEqual(vi.map(s => s.id), en.map(s => s.id), 'the order is locale-independent');
  assert.equal(vi[0].label, 'Đang đánh dấu thành thạo nhưng vẫn sai');
  assert.equal(en[0].label, 'Marked mastered but still missed');
  assert.match(en[1].evidence, /^Missed 3 times/);
});

test('rules: hostile stored progress yields nothing instead of throwing', () => {
  const payloads = [null, undefined, 'string', 42, [], [1, 2], new Date(NOW), true];
  // The payload under test has to reach the function: `signals({})` asserted the empty map on
  // every iteration, so none of these eight hostile shapes was ever evaluated (T12).
  for (const progress of payloads) assert.deepEqual(signals(progress), [], `${typeof progress} is not a progress map`);
  for (const value of payloads) {
    assert.deepEqual(signals({ a: value }), [], `a ${typeof value} record is skipped`);
  }
  const malformed = {
    a: record('review', { correct: 'x', wrong: 'y', next: 'z' }),
    b: { state: 'mastered', correctCount: NaN, wrongCount: Infinity, lastReviewed: null, nextReview: null },
    c: { state: 'weak', correctCount: -5, wrongCount: -5 },
    d: { state: 'learning' }
  };
  // Coerced, not trusted: negative counts clamp to 0 and never reach a threshold,
  // and a word with no usable numbers produces no claim.
  assert.deepEqual(signals(malformed).map(s => s.id), [], 'no signal from no evidence');
});

test('rules: an inherited or bogus "__proto__" record is not a signal', () => {
  const progress = JSON.parse('{"__proto__": {"state":"mastered","correctCount":0,"wrongCount":9,"lastReviewed":null,"nextReview":null}}');
  const found = evaluateStudySignals({ progress, rowsById: rows(['__proto__', 'polluted']), now: NOW });
  assert.deepEqual(found, [], 'a prototype-polluted key must not be read as learner data');
});

// ------------------------------------------------------------ 2. dismissal

test('dismissal: a row is suppressed by exactly the evidence it showed', () => {
  const progress = { a: record('review', { correct: 1, wrong: 2, next: NOW + 30 * DAY }) };
  const shown = signals(progress);
  const dismissed = dismissSignal({}, shown[0]);
  assert.equal(visibleSignals(shown, dismissed).length, 0, 'dismissed while the numbers stand');
  assert.deepEqual(Object.keys(dismissed), [signalKey('a', 'recurringMiss')]);

  // The learner answers again: a *new* claim, so it is shown again by itself.
  const after = signals({ a: record('review', { correct: 1, wrong: 5, next: NOW + 30 * DAY }) });
  assert.equal(visibleSignals(after, dismissed).length, 1, 'changed evidence re-surfaces the signal');
});

test('dismissal: every kind can be hidden — a camelCase kind used to be dropped silently', () => {
  // The sanitizer's key pattern was `[a-z]+:`, which no `recurringMiss:` or
  // `falseMastery:` key ever matched. The button looked like it worked, and the row
  // came back on the next render.
  const cases = {
    falseMastery: record('mastered', { correct: 1, wrong: 3, next: NOW + 60 * DAY }),
    recurringMiss: record('review', { correct: 1, wrong: 3, next: NOW + 30 * DAY }),
    dormant: record('learning', { correct: 1, wrong: 0, last: NOW - 60 * DAY, next: NOW + 30 * DAY }),
    overdue: record('review', { correct: 1, wrong: 0, next: NOW - 5 * DAY })
  };
  for (const [kind, value] of Object.entries(cases)) {
    const shown = signals({ w: value });
    assert.equal(shown[0]?.kind, kind, `fixture must produce a ${kind} signal`);
    const dismissed = dismissSignal({}, shown[0]);
    assert.ok(Object.keys(dismissed).length === 1, `${kind} dismissal survived the sanitizer`);
    assert.equal(visibleSignals(shown, dismissed).length, 0, `${kind} is hidden after dismissal`);
  }
});

test('dismissal: the store shape is device-local and survives a round-trip', () => {
  const store = new Map();
  const storage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
  const signal = { id: 'ab', kind: 'overdue', evidenceValue: '9' };
  assert.equal(saveSignalDismissals(dismissSignal({}, signal, NOW), storage), true);
  assert.deepEqual(JSON.parse(store.get(SIGNAL_STORAGE_KEY)), { 'overdue:ab': { fingerprint: 'overdue:9', at: NOW } },
    'written under its own store key, and nowhere else');
  assert.ok(![...store.keys()].includes('chuyen-anh.prefs.v1'), 'a dismissal is not a preference');
  const loaded = loadSignalDismissals(storage);
  assert.equal(loaded['overdue:ab'].fingerprint, 'overdue:9');

  // The fingerprint is the whole point: it names the evidence, not the language.
  assert.equal(evidenceFingerprint(signal), 'overdue:9');
  assert.deepEqual(loadSignalDismissals({ getItem: () => 'not json {', setItem: () => {} }), {},
    'unreadable storage reads as "nothing dismissed", never as a broken dashboard');
});

test('dismissal: hostile stored shapes are dropped, not trusted', () => {
  const hostiles = [null, 'string', 7, [], [{ fingerprint: 'overdue:1' }], new Date(NOW)];
  for (const value of hostiles) assert.deepEqual(sanitizeSignalDismissals(value), {});

  assert.deepEqual(sanitizeSignalDismissals({
    'overdue:a': { fingerprint: 'overdue:1' },               // kept
    'mystery:a': { fingerprint: 'mystery:1' },                // unknown kind
    'overdue:': { fingerprint: 'overdue:1' },                 // no word id
    'overdue:b': { fingerprint: '' },                          // empty fingerprint
    'overdue:c': 'yes',                                        // not an object
    'overdue:d': { fingerprint: 42, at: 'soon' },              // wrong types
    'recurringMiss:e': { fingerprint: 'recurringMiss:2', at: -3 },
    'falseMastery:f': { fingerprint: 'falseMastery:1', at: 1234.7 }
  }), {
    'overdue:a': { fingerprint: 'overdue:1', at: 0 },
    'recurringMiss:e': { fingerprint: 'recurringMiss:2', at: 0 },
    'falseMastery:f': { fingerprint: 'falseMastery:1', at: 1234 }
  }, 'only rows this version can re-display are kept; an unusable clock is normalised to 0 '
    + 'because the fingerprint, not the timestamp, is what suppresses the row');
});

test('dismissal: the call is immutable and refuses a signal it cannot key', () => {
  const before = { 'overdue:x': { fingerprint: 'overdue:1', at: 0 } };
  const next = dismissSignal(before, { id: 'y', kind: 'dormant', evidenceValue: 40 }, NOW);
  assert.deepEqual(Object.keys(before), ['overdue:x'], 'the caller\'s map is untouched');
  assert.deepEqual(Object.keys(next).sort(), ['dormant:y', 'overdue:x']);
  assert.deepEqual(dismissSignal(before, null), before, 'a missing signal changes nothing');
  assert.equal(dismissSignal(before, { id: 'x', kind: 'overdue', evidenceValue: 9 }, NaN)['overdue:x'].at, 0,
    'a non-finite clock writes 0 instead of NaN');
});

test('dismissal: visibleSignals survives a missing or malformed dismissal map', () => {
  const shown = [{ id: 'a', kind: 'overdue', evidenceValue: 4 }, { id: 'b', kind: 'dormant', evidenceValue: 40 }];
  for (const bad of [null, undefined, 'string', 7, []]) assert.equal(visibleSignals(shown, bad).length, 2);
  assert.equal(visibleSignals(shown, { a: { fingerprint: 'overdue:4' } }).length, 2,
    'a dismissal must be keyed by kind as well as word');
});

// ----------------------------------------------------------- 3. the switches

test('switches: the documented defaults keep shipped behaviour and gate only the new panel', () => {
  assert.equal(DEFAULT_PREFS.panelSignals, false, 'the signal panel is off until the learner turns it on');
  assert.equal(DEFAULT_PREFS.panelActivity, true, 'existing panels stay on: hiding them by default would remove features');
  assert.equal(DEFAULT_PREFS.panelWeakSpotlight, true);
  assert.equal(DEFAULT_PREFS.celebrations, true);
  assert.deepEqual(Object.keys(DEFAULT_PREFS).sort(), Object.keys(PREF_TYPES).sort(),
    'every stored preference must have a whitelist entry, or a bump cannot store it');
});

test('switches: the store accepts only its own keys and its own types', () => {
  const stored = sanitizePrefs({
    panelSignals: true, panelActivity: 'yes', celebrations: 1, unknownFromFuture: { nested: true }, sessionSize: 999
  });
  assert.equal(stored.panelSignals, true, 'a real boolean round-trips');
  assert.equal(stored.panelActivity, DEFAULT_PREFS.panelActivity,
    'a truthy string is not a boolean: it falls back to the default rather than being read as "on"');
  assert.equal(stored.celebrations, DEFAULT_PREFS.celebrations, 'same for 1');
  assert.ok(!('unknownFromFuture' in stored), 'a key this version does not know is dropped, not persisted');
  assert.equal(stored.sessionSize, DEFAULT_PREFS.sessionSize, 'an out-of-range session size falls back');
  assert.deepEqual(sanitizePrefs(null), { ...DEFAULT_PREFS }, 'absent prefs read as defaults');
});

test('switches: a save/load round-trip keeps a learner who turned everything off', () => {
  const store = new Map();
  const storage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
  const off = { ...DEFAULT_PREFS, panelSignals: true, panelActivity: false, panelWeakSpotlight: false, celebrations: false };
  assert.equal(savePrefs(off, storage), true);
  assert.deepEqual(loadPrefs(storage), off);
  // A hostile writer (an extension, a hand-edited profile) can neither switch a
  // component on nor override the learner's explicit choices with a non-boolean.
  store.set('chuyen-anh.prefs.v1', JSON.stringify({ panelSignals: 'true', celebrations: {}, darkMode: 1 }));
  assert.deepEqual(loadPrefs(storage), DEFAULT_PREFS);
  store.set('chuyen-anh.prefs.v1', JSON.stringify({ celebrations: false, panelActivity: 'yes' }));
  assert.deepEqual(loadPrefs(storage), { ...DEFAULT_PREFS, celebrations: false });
});

test('switches: an old v1 backup without the new keys still imports', () => {
  const base = {
    app: 'chuyen-anh-flashcard', version: 1,
    progress: { a: { state: 'review', correctCount: 1, wrongCount: 0, lastReviewed: NOW, nextReview: NOW + DAY, interval: 1, ease: 2.5, difficulty: 0.5 } },
    favorites: [], history: [], streak: { current: 1, longest: 1, lastDate: '2026-12-14' }
  };
  const validIds = new Set(['a']);
  for (const prefs of [undefined, {}, { sessionSize: 10 }, { panelSignals: true }]) {
    const payload = { ...base, prefs };
    const result = validateImportPayload(payload, validIds);
    assert.equal(result.prefs.panelSignals, prefs?.panelSignals === true, `${JSON.stringify(prefs)} imports`);
    assert.equal(result.prefs.celebrations, true, 'absent switches fall back to the defaults, not to off');
  }
});

test('switches: a wrong-typed prefs value is refused instead of quietly defaulted', () => {
  const base = {
    app: 'chuyen-anh-flashcard', version: 1,
    progress: { a: { state: 'review', correctCount: 1, wrongCount: 0, lastReviewed: NOW, nextReview: NOW + DAY, interval: 1, ease: 2.5, difficulty: 0.5 } },
    favorites: [], history: [], streak: { current: 1, longest: 1, lastDate: '2026-12-14' }
  };
  for (const prefs of [{ panelSignals: 'true' }, { celebrations: 1 }, { panelActivity: null },
    { panelWeakSpotlight: 'on' }, { lookupCefrNarrow: 'yes' }, { channel: 'nightly' },
    { sessionSize: 7 }, { keyboardShortcuts: 'yes' }, { darkMode: 'dark' },
    // A present-but-invalid accent used to be coerced to `en-GB` by `sanitizePrefs`, so the
    // file imported "successfully" while changing the learner's voice (CodeRabbit + Codex,
    // PR #120). It is refused on the same terms as `channel`.
    { speechAccent: 42 }, { speechAccent: 'en-NZ' }, { speechAccent: null }]) {
    assert.throws(() => validateImportPayload({ ...base, prefs }), /Cài đặt/,
      `${JSON.stringify(prefs)} must be reported as a corrupt backup`);
  }
  // An absent accent, and a real one, keep importing: refusing those would break every
  // backup written before pronunciation shipped.
  for (const prefs of [{}, { speechAccent: 'en-US' }, { speechAccent: 'en-AU' }]) {
    const result = validateImportPayload({ ...base, prefs }, new Set(['a']));
    assert.equal(result.prefs.speechAccent, prefs.speechAccent || 'en-GB',
      `${JSON.stringify(prefs)} still imports`);
  }
  // A non-object prefs block is still the pre-existing error, not a type crash.
  assert.throws(() => validateImportPayload({ ...base, prefs: 'nope' }), /Cài đặt không hợp lệ\./);
});

test('switches: the signal store is excluded from the v1 backup contract', () => {
  // Adding a key to the backup would change its schema and need a migration and a
  // rollback document; keeping it device-local is what lets the feature ship.
  const bundle = JSON.stringify(Object.keys({
    ...loadPrefs({ getItem: () => null }),
    ...loadSignalDismissals({ getItem: () => null })
  }));
  assert.ok(!bundle.includes(SIGNAL_STORAGE_KEY), 'a dismissal is not a preference key');
  const source = fs.readFileSync(path.join(APP, 'storage', 'learner-data.js'), 'utf8');
  assert.ok(!source.includes(SIGNAL_STORAGE_KEY),
    'buildImportBundle must keep writing only the v1-contract keys');
});

// ------------------------------------------------- 4. render + wiring proofs

test('render: the dashboard obeys each switch and binds the dismiss button', async () => {
  const { createDashboardView } = await import(url('app/dashboard-view.js'));
  const { escapeHtml } = await import(url('core/state-and-storage.js'));
  const shown = [{ id: 'a', kind: 'recurringMiss', word: 'Ambiguous', evidence: 'Đã sai 2 lần mà không nằm trong danh sách Từ yếu (trạng thái: review).', label: 'Sai nhiều lần ngoài danh sách yếu', dismissKey: 'recurringMiss:a' }];
  // The real binding recomputes from the stored dismissals, so a dismissed row is GONE the
  // next time it is asked for. A fixture that returns a constant list cannot model that, and
  // the focus target (which is derived from the post-dismissal length) reads it.
  let visible = [...shown];
  const state = {
    progress: {}, history: [], streak: { current: 0, longest: 0, lastDate: null }, seenBadges: new Set(),
    studyConfig: { dailyGoal: 0 }, language: 'vi', prefs: null
  };
  const data = {
    deck: [{ id: 'a', word: 'Ambiguous', meaning: 'mơ hồ' }],
    studyStats: () => ({}), lifetimeStats: () => ({}), studyPoolIds: () => new Set(['a']),
    dailyGoalProgress: () => ({ active: false, ratio: 0, studied: 0, target: 0 }),
    dueForecast: () => ({ today: 0, tomorrow: 0, week: 0 }),
    studyActivity: () => ({
      heatmap: { weeks: [[{ key: '2026-12-13', count: 2, level: 1 }, { key: '2026-12-14', count: 3, level: 2 }]] },
      summary: { activeDays: 2, currentStreak: 2, best: 3 }
    }),
    studySignals: () => shown
  };
  const calls = [];
  const view = createDashboardView({
    state, data, format: { escapeHtml, formatCount: value => String(value), formatDate: () => '', stateLabel: () => '', sessionModeLabel: () => '', passiveGlossSegment: () => '' },
    actions: { startSession: () => {}, renderShell: () => calls.push('render'),
      rerenderKeepingFocus: selector => calls.push(`focus:${selector}`),
      dismissSignal: key => { calls.push(`dismiss:${key}`); visible = visible.filter(row => row.dismissKey !== key); } }
  });

  const render = prefs => {
    state.prefs = prefs;
    const bindings = {};
    const container = {
      innerHTML: '',
      querySelectorAll(selector) {
        if (selector !== '[data-signal-dismiss]') return [];
        bindings.selector = selector;
        return [{ dataset: { signalDismiss: 'recurringMiss:a' }, addEventListener(type, fn) { bindings[type] = fn; } }];
      },
      // The dashboard also looks for its recommended-session button; this container models a
      // page where the signal switch hid everything else, so the element is simply absent.
      querySelector() { return null; }
    };
    view.renderDashboard(container);
    return { html: container.innerHTML, bindings };
  };

  // Off by default: the panel renders nothing and the signals are not even computed.
  state.prefs = { ...DEFAULT_PREFS };
  let computed = 0;
  data.studySignals = () => { computed++; return visible; };
  let out = render({ ...DEFAULT_PREFS });
  assert.equal(computed, 0, 'a hidden panel must not pay for the computation');
  assert.ok(!out.html.includes('Tín hiệu học tập'));

  out = render({ ...DEFAULT_PREFS, panelSignals: true });
  assert.equal(computed, 1, 'turning it on reads the signals exactly once per render');
  assert.match(out.html, /Tín hiệu học tập/);
  assert.match(out.html, /Ambiguous/);
  assert.match(out.html, /data-signal-dismiss="recurringMiss:a"/);
  // CodeRabbit (PR #120): the redraw used to throw focus at `#content`, so a keyboard
  // learner lost their place the moment they used one of their own controls.
  assert.match(out.html, /id="signal-dismiss-0" data-signal-dismiss="recurringMiss:a"/,
    'each dismiss control has an address focus can be returned to');
  assert.match(out.html, /<div class="panel-heading" id="signals-heading" tabindex="-1">/,
    'the panel heading is focusable as the fallback when the list empties');
  out.bindings.click({});
  assert.deepEqual(calls.slice(-2), ['dismiss:recurringMiss:a', 'focus:#signals-heading'],
    'the button dismisses its own row and returns focus to the heading: it was the last row');
  visible = [...shown]; // the switch assertions below re-render a panel with its row back

  // The other two switches gate their own blocks and nothing else.
  const noActivity = render({ ...DEFAULT_PREFS, panelSignals: true, panelActivity: false });
  assert.ok(!noActivity.html.includes('heat-grid'), 'the heatmap is hidden');
  assert.match(noActivity.html, /Tín hiệu học tập/, 'hiding the heatmap must not hide the signals');
  const noWeak = render({ ...DEFAULT_PREFS, panelSignals: true, panelWeakSpotlight: false });
  assert.ok(!noWeak.html.includes('weak-spotlight'), 'the weak spotlight is hidden');
  assert.match(noWeak.html, /heat-grid/, 'and the heatmap is still there');
  // XP and badges are separate switches: hiding the level bar must not hide the badge grid.
  const noXp = render({ ...DEFAULT_PREFS, panelSignals: true, panelXp: false });
  assert.ok(!noXp.html.includes('xp-panel'), 'the XP panel is hidden');
  assert.ok(noXp.html.includes('level-panel'),
    'the level keeps a panel of its own, because GM-01 gives it a switch of its own');
  assert.match(noXp.html, /badge-grid/, 'the badges remain, because their switch was not touched');
  const noLevels = render({ ...DEFAULT_PREFS, panelSignals: true, panelLevels: false });
  assert.ok(!noLevels.html.includes('xp-track'), 'the level progress bar is hidden');
  assert.ok(!noLevels.html.includes('XP · cấp'),
    'the level figure inside the XP panel goes with its own switch');
  assert.ok(!noLevels.html.includes('Tiến độ tới cấp tiếp theo'),
    'so does the accessible name of the level progress bar');
  assert.match(noLevels.html, /xp-panel/, 'the XP figure remains, because its switch was not touched');
  assert.match(noLevels.html, /<strong>\d+<\/strong><span>XP<\/span>/,
    'the XP number renders on its own once the level part is switched off');
  const noStreaks = render({ ...DEFAULT_PREFS, panelSignals: true, panelStreaks: false });
  assert.ok(!noStreaks.html.includes('Chuỗi ngày học'), 'the study-streak metric is hidden');
  assert.match(noStreaks.html, /metric-grid/, 'the other metric cards remain');
  assert.match(noStreaks.html, /Độ chính xác/, 'including the accuracy card next to it');
  const noBadges = render({ ...DEFAULT_PREFS, panelSignals: true, panelBadges: false });
  assert.ok(!noBadges.html.includes('badge-grid'), 'the badge grid is hidden');
  assert.match(noBadges.html, /xp-panel/, 'and the XP bar remains');
  const rewardsOff = render({ ...DEFAULT_PREFS, panelXp: false, panelLevels: false, panelBadges: false });
  assert.ok(!rewardsOff.html.includes('xp-panel') && !rewardsOff.html.includes('badge-grid')
    && !rewardsOff.html.includes('level-panel'));
  assert.ok(!rewardsOff.html.includes('<div class="two-col">\n        \n        '),
    'an emptied reward row must not leave an empty two-column wrapper behind');

  const everythingOff = render({ ...DEFAULT_PREFS, panelSignals: false, panelActivity: false,
    panelWeakSpotlight: false, panelXp: false, panelLevels: false, panelBadges: false,
    panelStreaks: false });
  for (const marker of ['heat-grid', 'weak-spotlight', 'Tín hiệu học tập', 'xp-panel', 'level-panel',
    'badge-grid', 'Chuỗi ngày học']) {
    assert.ok(!everythingOff.html.includes(marker), `${marker} is off`);
  }
  // What the switches do NOT cover: the five metric cards, the state distribution and the
  // session history are the record itself, not gamification or personalisation, so there is
  // no switch that could make a learner's own data disappear from their overview.
  assert.match(everythingOff.html, /metric-grid/, 'the metric cards are not switchable and remain');
  assert.match(everythingOff.html, /Phân bố trạng thái/, 'the state distribution remains');
  assert.match(everythingOff.html, /Lịch sử phiên học/, 'the session history remains');
  assert.ok(!everythingOff.html.includes('Điểm kinh nghiệm'),
    'XP is switchable now, so it must be gone when its own switch is off');
});

test('render: a dismissal returns focus to the row that took its place', async () => {
  // The panel is positional: hiding row 1 of 2 promotes row 2 into position 1, so focus
  // must follow the POSITION, not the dismissed word — otherwise a learner tabbing
  // through a list of five lands above the rows they have not yet seen.
  const { createDashboardView } = await import(url('app/dashboard-view.js'));
  const { escapeHtml } = await import(url('core/state-and-storage.js'));
  const shown = [
    { id: 'a', kind: 'recurringMiss', word: 'Ambiguous', evidence: 'Đã sai 2 lần.', label: 'Sai nhiều lần', dismissKey: 'recurringMiss:a' },
    { id: 'b', kind: 'overdue', word: 'Reluctant', evidence: 'Quá hạn 4 ngày.', label: 'Đến hạn', dismissKey: 'overdue:b' }
  ];
  const state = { progress: {}, history: [], streak: { current: 0, longest: 0, lastDate: null },
    seenBadges: new Set(), studyConfig: { dailyGoal: 0 }, language: 'vi',
    prefs: { ...DEFAULT_PREFS, panelSignals: true } };
  const calls = [];
  // Mutable, because the binding it stands in for is: `main.js` recomputes from the stored
  // dismissals, so the length the focus target clamps against is the length AFTER the click.
  let visible = [...shown];
  // Non-null only for the capped-panel case below: with a pool, dismissing removes the row
  // from the POOL and the display cap re-fills the panel from what is left, which is what
  // `visibleSignals(signals, dismissals, limit)` does in `main.js`.
  let pool = null;
  const data = {
    deck: [{ id: 'a', word: 'Ambiguous', meaning: 'mơ hồ' }, { id: 'b', word: 'Reluctant', meaning: 'miễn cưỡng' }],
    studyStats: () => ({}), lifetimeStats: () => ({}), studyPoolIds: () => new Set(['a', 'b']),
    dailyGoalProgress: () => ({ active: false, ratio: 0, studied: 0, target: 0 }),
    dueForecast: () => ({ today: 0, tomorrow: 0, week: 0 }),
    studyActivity: () => ({ heatmap: { weeks: [] }, summary: { activeDays: 0, currentStreak: 0, best: 0 } }),
    studySignals: () => visible
  };
  const view = createDashboardView({
    state, data,
    format: { escapeHtml, formatCount: value => String(value), formatDate: () => '', stateLabel: () => '',
      sessionModeLabel: () => '', passiveGlossSegment: () => '' },
    actions: { startSession: () => {}, renderShell: () => calls.push('render'),
      rerenderKeepingFocus: selector => calls.push(`focus:${selector}`),
      dismissSignal: key => {
        calls.push(`dismiss:${key}`);
        if (pool) { pool = pool.filter(row => row.dismissKey !== key); visible = pool.slice(0, 5); }
        else visible = visible.filter(row => row.dismissKey !== key);
      } }
  });
  const buttons = shown.map((signal, index) => ({
    id: `signal-dismiss-${index}`, dataset: { signalDismiss: signal.dismissKey }, handler: null,
    addEventListener(type, fn) { if (type === 'click') this.handler = fn; }
  }));
  const container = { innerHTML: '', querySelector: () => null, querySelectorAll: selector => (selector === '[data-signal-dismiss]' ? buttons : []) };
  view.renderDashboard(container);
  assert.equal(buttons.filter(button => button.handler).length, 2, 'every row binds its own dismissal');

  buttons[0].handler({});
  assert.deepEqual(calls.slice(-2), ['dismiss:recurringMiss:a', 'focus:#signal-dismiss-0'],
    'the surviving row moved up to position 0, and focus moves with it');
  // Reset: the second case is "the last row of a full pair", which is a fresh panel, not a
  // consequence of the dismissal above.
  visible = [...shown];
  calls.length = 0;
  buttons[1].handler({});
  assert.deepEqual(calls.slice(-2), ['dismiss:overdue:b', 'focus:#signal-dismiss-0'],
    'dismissing the last row of a pair lands on the row above, not on nothing');

  // And the case the old arithmetic got wrong: a panel that PROMOTES a replacement instead of
  // shrinking. Five rows shown out of six candidates; hiding the fifth puts the sixth at the
  // same position, so focus must stay where the learner was — `Math.min(index, remaining-1)`
  // sent it one row up.
  // Six candidates, five shown — the cap `visibleSignals` applies AFTER dismissal filtering.
  // The pool, not the displayed list, is what shrinks.
  const poolRows = Array.from({ length: 6 }, (_, index) => ({
    id: `w${index}`, kind: 'overdue', word: `W${index}`, evidence: `${index} ngày.`,
    label: 'Đến hạn', dismissKey: `overdue:w${index}`
  }));
  pool = [...poolRows];
  visible = pool.slice(0, 5);
  data.studySignals = () => visible;
  calls.length = 0;
  const promotedButtons = visible.map((signal, index) => ({
    id: `signal-dismiss-${index}`, dataset: { signalDismiss: signal.dismissKey }, handler: null,
    addEventListener(type, fn) { if (type === 'click') this.handler = fn; }
  }));
  const promotedContainer = { innerHTML: '', querySelector: () => null, querySelectorAll: selector => (selector === '[data-signal-dismiss]' ? promotedButtons : []) };
  view.renderDashboard(promotedContainer);
  promotedButtons[4].handler({});
  // The dismissal removed w4 from the pool, so the sixth candidate takes position 4 and the
  // panel is still five rows long: focus must stay on position 4, not fall to position 3.
  assert.equal(visible.length, 5, 'the panel is still full after a promotion');
  assert.equal(visible[4].id, 'w5', 'the sixth candidate is the one now at position 4');
  assert.deepEqual(calls.slice(-2), ['dismiss:overdue:w4', 'focus:#signal-dismiss-4'],
    'a promoted replacement occupies the dismissed position, so focus stays on it');
});

test('render: an empty signal list explains itself instead of showing a blank panel', async () => {
  const { createDashboardView } = await import(url('app/dashboard-view.js'));
  const state = {
    progress: {}, history: [], streak: { current: 0, longest: 0, lastDate: null }, seenBadges: new Set(),
    studyConfig: { dailyGoal: 0 }, language: 'vi', prefs: { ...DEFAULT_PREFS, panelSignals: true }
  };
  const container = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  createDashboardView({
    state,
    data: {
      deck: [], studyStats: () => ({}), lifetimeStats: () => ({}), studyPoolIds: () => new Set(),
      dailyGoalProgress: () => ({ active: false, ratio: 0, studied: 0, target: 0 }),
    dueForecast: () => ({ today: 0, tomorrow: 0, week: 0 }),
      studyActivity: () => ({ heatmap: { weeks: [] }, summary: { activeDays: 0, currentStreak: 0, best: 0 } }),
      studySignals: () => []
    },
    format: { escapeHtml: value => String(value), formatCount: value => String(value), formatDate: () => '', stateLabel: () => '', sessionModeLabel: () => '', passiveGlossSegment: () => '' },
    actions: {}
  }).renderDashboard(container);
  assert.match(container.innerHTML, /Chưa có tín hiệu nào/);
  assert.match(container.innerHTML, /role="status"/, 'the empty state is announced, not just painted');
});

test('wiring: the celebration switch is read at both confetti sites and the module never throws without a DOM', async () => {
  const sessionFlow = fs.readFileSync(path.join(APP, 'app', 'session-flow.js'), 'utf8');
  const badgeCall = sessionFlow.match(/launchConfetti\(\{ enabled: state\.prefs\?\.celebrations !== false \}\)/);
  assert.ok(badgeCall, 'the badge celebration honours the switch');
  const perfectCall = sessionFlow.match(/state\.prefs\?\.celebrations !== false\)\s*launchConfetti\(\)/);
  assert.ok(perfectCall, 'the perfect-session celebration honours the switch');
  assert.equal((sessionFlow.match(/launchConfetti\(/g) || []).length, 2,
    'exactly the two gated call sites — a new unguarded confetti call fails here');

  const { launchConfetti } = await import(url('ui/confetti.js'));
  assert.doesNotThrow(() => launchConfetti({ enabled: false }), 'disabled: returns before touching the DOM');
  assert.doesNotThrow(() => launchConfetti(), 'no argument keeps the pre-v1.1.0 behaviour');
});

test('wiring: the module is registered before its consumer in the build order', () => {
  const order = JSON.parse(fs.readFileSync(path.join(APP, 'modules.json'), 'utf8'));
  const self = 'domain/study-signals.js';
  assert.ok(order.includes(self), `${self} must be in src/app/modules.json or the bundle omits it`);
  for (const consumer of ['app/dashboard-view.js', 'app/main.js']) {
    assert.ok(order.indexOf(consumer) > order.indexOf(self), `${consumer} imports ${self} and must come after it`);
  }
  // The build concatenates modules into one scope: a bare `DAY_MS` exported here would
  // shadow domain/study-activity.js's const of the same name.
  const source = fs.readFileSync(path.join(APP, 'domain', 'study-signals.js'), 'utf8');
  assert.match(source, /const SIGNAL_DAY_MS = /, 'the module keeps its day constant prefixed');
  assert.doesNotMatch(source, /^\s*(?:export )?const DAY_MS = /m, 'no un-prefixed DAY_MS in the shared scope');
});

// ------------------------------------------------- 5. one list, three users

test('wiring: the switch key list, the Settings rows and the view gates cannot drift apart', () => {
  const core = fs.readFileSync(path.join(APP, 'core', 'state-and-storage.js'), 'utf8');
  const settings = fs.readFileSync(path.join(APP, 'app', 'settings-view.js'), 'utf8');
  const main = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');
  const dashboard = fs.readFileSync(path.join(APP, 'app', 'dashboard-view.js'), 'utf8');

  const list = core.match(/export const COMPONENT_PREF_KEYS = Object\.freeze\(\[([^\]]*)\]\);/);
  assert.ok(list, 'the component switch keys must be declared once, next to the defaults');
  const declared = list[1].match(/'[a-zA-Z]+'/g).map(value => value.replace(/'/g, ''));
  assert.deepEqual(declared.slice().sort(),
    ['celebrations', 'panelActivity', 'panelBadges', 'panelLevels', 'panelSignals', 'panelStreaks',
      'panelWeakSpotlight', 'panelXp', 'speech'],
    'the switch set is a deliberate list; adding to it must show up here');
  for (const key of declared) assert.ok(Object.hasOwn(DEFAULT_PREFS, key), `${key} needs a default`);
  assert.deepEqual(Object.keys(PREF_TYPES).sort(), Object.keys(DEFAULT_PREFS).sort(),
    'the whitelist must cover exactly the declared defaults');

  // The Settings page binds its checkboxes from the same list, so a switch cannot exist
  // in one place and be unwired in another.
  assert.match(main, /if \(!COMPONENT_PREF_KEYS\.includes\(key\)\) return false;/,
    'the write action validates the key against the list, not against a second literal set');
  const rows = settings.match(/const COMPONENT_SWITCH_ROWS = Object\.freeze\(\[([\s\S]*?)\]\);/);
  assert.ok(rows, 'the Settings rows must be declared as a table');
  const bound = [...rows[1].matchAll(/'([a-zA-Z]+)', '#([a-z-]+)-setting'/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(bound.map(([key]) => key).sort(), declared.slice().sort(),
    'every switch key must have exactly one Settings row');
  for (const [key, id] of bound) {
    assert.ok(settings.includes(`switchRow('${id}-setting', '${id}-label'`),
      `${key} must render through the shared switchRow helper (id ${id}-setting)`);
  }

  // And the view has to read the switch it claims to honour.
  for (const key of ['panelActivity', 'panelWeakSpotlight', 'panelXp', 'panelLevels', 'panelBadges',
    'panelStreaks']) {
    assert.ok(dashboard.includes(`prefs.${key} !== false`), `dashboard-view must gate ${key}`);
  }
  assert.ok(dashboard.includes('prefs.panelSignals'), 'dashboard-view must gate panelSignals');
  assert.ok(main.includes('studySignals: () =>'), 'main.js must inject the signal accessor the dashboard calls');
});

test('wiring: the signal kind list is the only source of truth for a dismissal key', () => {
  const main = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');
  assert.ok(!/overdue\|recurringMiss\|falseMastery\|dormant/.test(main),
    'main.js must not re-type the kind list; it imports SIGNAL_KINDS');
  assert.match(main, /SIGNAL_KINDS\.includes\(kind\)/, 'the dismiss action validates the kind from the module');
  for (const kind of ['overdue', 'recurringMiss', 'falseMastery', 'dormant']) {
    assert.ok(SIGNAL_KINDS.includes(kind), `${kind} is a declared kind`);
  }
});

// PR #120, T11: the recurring-miss sentence used to say the word was "never listed under weak
// words". `wrongCount` survives a move back to `learning`, so the stored record supports a claim
// about NOW and nothing about history — and a learner who is looking at the row must not be told
// something the data cannot back. The fingerprint has to carry the state the sentence prints too,
// otherwise the row's own numbers can change under a dismissed claim.
test('the recurring-miss sentence claims only what the stored record supports (T11)', () => {
  const found = signals({ a: record('learning', { wrong: SIGNAL_RULES.recurringMisses }) }, { language: 'en' });
  const row = found.find(signal => signal.kind === 'recurringMiss');
  assert.ok(row, 'enough misses on a non-weak word still raise the row');
  assert.match(row.evidence, /not currently listed/, 'the claim is about the present state');
  assert.doesNotMatch(row.evidence, /\bnever\b/, 'history is not claimed from a counter that survives a state move');
  assert.equal(row.evidenceValue, `${SIGNAL_RULES.recurringMisses}:learning`,
    'the fingerprint quotes exactly what the sentence prints, state included');
  // And the state changing under the row must re-raise it, which is the same claim in the other direction.
  const promoted = signals({ a: record('weak', { wrong: SIGNAL_RULES.recurringMisses }) }, { language: 'en' });
  assert.equal(promoted.some(signal => signal.kind === 'recurringMiss'), false,
    'a word that became weak is no longer "not currently listed"');
});

// PR #121: `lastReviewed` is written only when an ANSWER is graded. A learner can open an overdue
// card and walk away without answering, so the record cannot support "not opened" — the sentence
// has to claim only the review the field actually holds, and it has to do so in both languages.
test('the overdue sentence claims only the review the record actually holds', () => {
  const progress = { a: record('review', { correct: 3, last: NOW - 5 * DAY, next: NOW - 4 * DAY }) };
  const en = signals(progress, { language: 'en' }).find(signal => signal.kind === 'overdue');
  assert.ok(en, 'a review date four days past raises the overdue row');
  assert.match(en.evidence, /not reviewed since/, 'the claim is about review, which is what is stored');
  assert.doesNotMatch(en.evidence, /not opened/, 'opening a card is not a stored event');
  assert.doesNotMatch(en.evidence, /\bnever\b/, 'nothing about absence is proven by a date alone');

  const vi = signals(progress, { language: 'vi' }).find(signal => signal.kind === 'overdue');
  assert.ok(vi, 'the Vietnamese copy raises the same row');
  assert.match(vi.evidence, /chưa được ôn lại/, 'the Vietnamese claim matches the English one');
  assert.doesNotMatch(vi.evidence, /mở lại/, 'and does not claim the card was never opened');
});

// PR #120, T41: a dismissal that fails to persist used to be kept in memory and reported as
// success, so the row vanished until reload and came back with no explanation. The write has
// to be the gate: keep the dismissal only when the storage accepted it, and say so when it
// did not. This reads the composition root because that is where the two live together.
test('a refused dismissal write keeps the row on screen and says why (T41)', () => {
  const main = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');
  const gate = main.indexOf('if (!saveSignalDismissals(next, storage))');
  assert.ok(gate >= 0, 'main.js checks whether the write was accepted');
  const block = main.slice(gate, gate + 400);
  assert.match(block, /return false;/, 'a refused write returns before the dismissal is kept');
  assert.match(block, /toast\([^)]*'error'\)/, 'the learner is told, not left to discover it');
  const kept = main.indexOf('signalDismissals = next;', gate);
  assert.ok(kept > gate, 'the in-memory dismissal is assigned only after the gate');
  assert.ok(kept - gate < 400, 'nothing else sits between the gate and the assignment');
});
