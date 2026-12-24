// Learner-store controller (src/app/app/learner-stores.js), extracted from createApp.
//
// The controller is driven with explicit inputs: a localStorage-like store (with
// scripted failures), accessor-backed state, the derived vocabulary views, an injected
// clock and recording callbacks. The tests pin:
//   * reload: the other tab's writes are picked up, ids are folded and filtered, the
//     exam reload runs at its original point, and a blocked store does not throw;
//   * persist: all five stores are written (or staged to a target), the boolean result
//     is honest, and a failed save is reported exactly once;
//   * updateStreak: once per calendar day, consecutive and gap rules, year boundary,
//     and the write-failure rule (memory advances, no message).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const { createLearnerStores, LEARNER_STORE_FAILURE_MESSAGE } =
  await import(pathToFileURL(path.join(APP, 'app', 'learner-stores.js')).href);

const KEYS = Object.freeze({
  progress: 'chuyen-anh.progress.v1',
  prefs: 'chuyen-anh.prefs.v1',
  favorites: 'chuyen-anh.favorites.v1',
  history: 'chuyen-anh.history.v1',
  streak: 'chuyen-anh.streak.v1',
  study: 'chuyen-anh.study.v1',
  flagged: 'chuyen-anh.flagged.v1',
  cefr: 'chuyen-anh.cefr.v1',
  presentation: 'chuyen-anh.presentation.v1',
  phrases: 'chuyen-anh.phrases.v1',
  language: 'chuyen-anh.language.v1',
  theme: 'chuyen-anh.theme.v1',
  badges: 'chuyen-anh.badges.v1'
});

// localStorage-like store. Missing keys read as null. `failWrite` names keys whose
// setItem throws, `failRead` makes every getItem throw (a blocked store).
function fakeStorage(initial = {}, { failWrite = [], failRead = false } = {}) {
  const map = new Map(Object.entries(initial));
  const writes = [];
  return {
    map,
    writes,
    getItem(key) {
      if (failRead) throw new Error('blocked');
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      if (failWrite.includes(key)) throw new Error('quota');
      writes.push(key);
      map.set(key, String(value));
    },
    removeItem(key) { writes.push(key); map.delete(key); }
  };
}

// Accessor-backed state, the same shape createApp passes in.
function makeState(initial = {}) {
  const values = {
    progress: {}, prefs: {}, favorites: new Set(), history: [], streak: { current: 0, longest: 0, lastDate: null },
    studyConfig: {}, cefrSelection: {}, flagged: new Set(), theme: 'system', seenBadges: [],
    presentation: {}, phraseProgress: {}, language: 'vi',
    ...initial
  };
  const state = {};
  for (const name of Object.keys(values)) {
    Object.defineProperty(state, name, {
      enumerable: true,
      get() { return values[name]; },
      set(v) { values[name] = v; }
    });
  }
  state.values = values;
  return state;
}

// Vocabulary with one family member folded under `alpha`.
const derived = () => ({
  familyHeadOf: new Map([['v3', 'v1']]),
  vocabulary: [{ id: 'v1' }, { id: 'v2' }],
  validIds: new Set(['v1', 'v2'])
});

function controller(options = {}) {
  // An explicit null is a real case (no storage at all), so do not default it.
  const storage = 'storage' in options ? options.storage : fakeStorage();
  const state = options.state ?? makeState();
  const notices = [];
  const exams = [];
  const stores = createLearnerStores({
    storage,
    state,
    derived: options.derived ?? derived(),
    reloadExams: options.reloadExams ?? (() => exams.push('reloadExams')),
    notifyFailure: message => notices.push(message),
    clock: options.clock ?? (() => new Date(2026, 11, 3, 12, 0, 0))
  });
  return { stores, storage, state, notices, exams };
}

// ---------------------------------------------------------------- reload

test('reload: picks up the values another tab wrote, replacing the in-memory snapshot', () => {
  const storage = fakeStorage({
    [KEYS.prefs]: JSON.stringify({ sessionSize: 30 }),
    [KEYS.streak]: JSON.stringify({ current: 4, longest: 9, lastDate: '2026-12-02' }),
    [KEYS.language]: 'en',
    [KEYS.theme]: 'dark',
    [KEYS.presentation]: JSON.stringify({ interface: 'modern' })
  });
  const { stores, state } = controller({ storage });
  // The in-memory snapshot is stale (taken before the other tab wrote).
  state.streak = { current: 0, longest: 0, lastDate: null };
  state.language = 'vi';
  stores.reload();
  assert.equal(state.prefs.sessionSize, 30);
  assert.deepEqual({ ...state.streak }, { current: 4, longest: 9, lastDate: '2026-12-02' });
  assert.equal(state.language, 'en');
  assert.equal(state.theme, 'dark');
});

test('reload: favourites and flags fold family members to their head and drop unknown ids', () => {
  const storage = fakeStorage({
    [KEYS.favorites]: JSON.stringify(['v3', 'v2', 'ghost']),
    [KEYS.flagged]: JSON.stringify(['v3', 'nope'])
  });
  const { stores, state } = controller({ storage });
  stores.reload();
  assert.deepEqual([...state.favorites].sort(), ['v1', 'v2'], 'v3 folds to v1; ghost is dropped');
  assert.deepEqual([...state.flagged], ['v1'], 'v3 folds to v1; nope is dropped');
});

test('reload: progress is ensured over the active headwords', () => {
  const { stores, state } = controller();
  stores.reload();
  assert.deepEqual(Object.keys(state.progress).sort(), ['v1', 'v2'],
    'every active headword has a progress record after reload');
});

test('reload: exam results reload once, after the stores and before the language (original order)', () => {
  let languageSeenByExams = null;
  let phraseSeenByExams = null;
  const storage = fakeStorage({ [KEYS.language]: 'en', [KEYS.phrases]: JSON.stringify({ 'P001': { attempts: 2 } }) });
  const state = makeState({ language: 'vi' });
  const { stores, exams } = controller({
    storage,
    state,
    reloadExams: () => {
      exams.push('reloadExams');
      languageSeenByExams = state.language;
      phraseSeenByExams = state.phraseProgress;
    }
  });
  const bootPhrases = state.phraseProgress;
  stores.reload();
  assert.deepEqual(exams, ['reloadExams'], 'called exactly once');
  assert.equal(languageSeenByExams, 'vi', 'language is still the old value when exams reload');
  assert.notEqual(phraseSeenByExams, bootPhrases, 'phrase progress was already reloaded when exams reload');
  assert.equal(phraseSeenByExams, state.phraseProgress, 'exams saw the reloaded phrase progress object');
  assert.equal(state.language, 'en', 'language is reloaded after the exams');
});

test('reload: a blocked storage does not throw and falls back to the defaults', () => {
  const storage = fakeStorage({}, { failRead: true });
  const { stores, state, exams } = controller({ storage });
  assert.doesNotThrow(() => stores.reload());
  assert.equal(state.language, 'vi');
  assert.deepEqual([...state.favorites], []);
  assert.equal(state.streak.current, 0);
  assert.equal(exams.length, 1, 'the exam reload still runs');
});

// ---------------------------------------------------------------- persist

test('persist: writes all five stores and reports success', () => {
  const { stores, storage, notices, state } = controller();
  state.favorites = new Set(['v1']);
  state.streak = { current: 2, longest: 2, lastDate: '2026-12-03' };
  assert.equal(stores.persist(), true);
  for (const key of [KEYS.progress, KEYS.prefs, KEYS.favorites, KEYS.history, KEYS.streak]) {
    assert.ok(storage.map.has(key), `${key} is written`);
  }
  assert.deepEqual(JSON.parse(storage.map.get(KEYS.favorites)), ['v1']);
  assert.deepEqual(notices, []);
});

test('persist: a target stages the writes and leaves the live store untouched', () => {
  const live = fakeStorage();
  const staging = fakeStorage();
  const { stores, state } = controller({ storage: live });
  state.favorites = new Set(['v2']);
  assert.equal(stores.persist(staging), true);
  assert.ok(staging.map.has(KEYS.favorites));
  assert.equal(live.map.has(KEYS.favorites), false, 'the live store is not written');
});

test('persist: a refused commit reports once and leaves no key half-written', () => {
  // A routine save is staged now (A5): the payloads are recorded first, so a storage that
  // refuses one of them means the commit is never attempted. The old sequence wrote the other
  // four keys and then reported failure, which left a mixed store behind - that is exactly the
  // behaviour this test used to pin and no longer does. The store must be unchanged, not
  // partially written.
  const storage = fakeStorage({}, { failWrite: [KEYS.history] });
  const { stores, notices, state } = controller({ storage });
  state.history = [];
  assert.equal(stores.persist(), false);
  assert.deepEqual(notices, [LEARNER_STORE_FAILURE_MESSAGE], 'exactly one message');
  assert.deepEqual([...storage.map.keys()], [], 'no key was written by a refused save');
});

test('persist: a mid-commit refusal rolls every key already written back', () => {
  // The staging layer accepted everything; the real store refuses the third write. The commit
  // must restore the two keys it already wrote, so a learner is never left with a progress
  // store that moved while the history store did not.
  const initial = { [KEYS.progress]: '{"old":true}', [KEYS.prefs]: '{"oldPrefs":true}' };
  const storage = fakeStorage(initial, { failWrite: [KEYS.history] });
  const { stores, notices, state } = controller({ storage });
  state.history = [];
  assert.equal(stores.persist(), false);
  assert.deepEqual(notices, [LEARNER_STORE_FAILURE_MESSAGE]);
  assert.equal(storage.map.get(KEYS.progress), '{"old":true}', 'progress was rolled back');
  assert.equal(storage.map.get(KEYS.prefs), '{"oldPrefs":true}', 'prefs were rolled back');
  assert.equal(storage.map.has(KEYS.favorites), false, 'nothing new survived the rollback');
});

test('persist: a store another tab changed after boot is not overwritten', () => {
  // RT-01 cross-tab safety, now enforced inside the save itself instead of only by the
  // `storage` event listener: the snapshot this tab read no longer matches the store, so the
  // commit is refused as a conflict, the store keeps the other tab's value and this tab adopts
  // it. A check-then-write would be narrower than this and is not called atomic anywhere.
  const storage = fakeStorage();
  // The deck this test claims to have loaded includes the id the other tab favours, so the
  // reload after the conflict keeps it instead of filtering it out as unknown.
  const { stores, notices, state } = controller({ storage, derived: { familyHeadOf: new Map(), vocabulary: [], validIds: new Set(['other-tab']) } });
  state.favorites = new Set(['v1']);
  // Another tab writes between this tab's boot and its first save.
  storage.map.set(KEYS.favorites, JSON.stringify(['other-tab']));
  assert.equal(stores.persist(), false, 'the stale write is refused');
  assert.deepEqual(notices, [LEARNER_STORE_FAILURE_MESSAGE], 'the learner is told, not lied to');
  assert.deepEqual(JSON.parse(storage.map.get(KEYS.favorites)), ['other-tab'], 'the other tab kept its value');
  assert.deepEqual([...state.favorites], ['other-tab'], 'this tab adopted the other tab\'s data');
});

test('persist: with no storage at all it reports the failure instead of pretending success', () => {
  const { stores, notices } = controller({ storage: null });
  assert.equal(stores.persist(), false);
  assert.equal(notices.length, 1);
});

test('persist: a failure while staging does not touch the live store', () => {
  const live = fakeStorage();
  const staging = fakeStorage({}, { failWrite: [KEYS.streak] });
  const { stores, notices } = controller({ storage: live });
  assert.equal(stores.persist(staging), false);
  assert.equal(notices.length, 1);
  assert.deepEqual(live.writes, [], 'the live store received no writes');
});

// ---------------------------------------------------------------- updateStreak

test('updateStreak: the first answer of a day starts the streak at 1 and is saved', () => {
  const { stores, storage, state } = controller();
  stores.updateStreak();
  assert.equal(state.streak.current, 1);
  assert.equal(state.streak.lastDate, '2026-12-03');
  assert.ok(storage.map.has(KEYS.streak));
});

test('updateStreak: a second answer on the same day changes nothing and writes nothing', () => {
  const storage = fakeStorage();
  const { stores, state } = controller({ storage });
  state.streak = { current: 3, longest: 5, lastDate: '2026-12-03' };
  stores.updateStreak();
  assert.deepEqual({ ...state.streak }, { current: 3, longest: 5, lastDate: '2026-12-03' });
  assert.deepEqual(storage.writes, []);
});

test('updateStreak: yesterday extends the streak and raises the longest record', () => {
  const { stores, state } = controller();
  state.streak = { current: 4, longest: 4, lastDate: '2026-12-02' };
  stores.updateStreak();
  assert.deepEqual({ ...state.streak }, { current: 5, longest: 5, lastDate: '2026-12-03' });
});

test('updateStreak: a gap resets the current streak and keeps the longest record', () => {
  const { stores, state } = controller();
  state.streak = { current: 2, longest: 9, lastDate: '2026-11-28' };
  stores.updateStreak();
  assert.deepEqual({ ...state.streak }, { current: 1, longest: 9, lastDate: '2026-12-03' });
});

test('updateStreak: "yesterday" crosses the year boundary', () => {
  const { stores, state } = controller({ clock: () => new Date(2027, 0, 1, 9, 0, 0) });
  state.streak = { current: 6, longest: 6, lastDate: '2026-12-31' };
  stores.updateStreak();
  assert.deepEqual({ ...state.streak }, { current: 7, longest: 7, lastDate: '2027-01-01' });
});

test('updateStreak: a failed write still advances the in-memory streak and reports nothing', () => {
  const storage = fakeStorage({}, { failWrite: [KEYS.streak] });
  const { stores, state, notices } = controller({ storage });
  stores.updateStreak();
  assert.equal(state.streak.current, 1, 'the display value advances');
  assert.deepEqual(notices, [], 'the streak write result has never been reported to the learner');
});

test('updateStreak: uses the injected clock, not the real date', () => {
  const { stores, state } = controller({ clock: () => new Date(2001, 4, 17, 8, 0, 0) });
  stores.updateStreak();
  assert.equal(state.streak.lastDate, '2001-05-17');
});

test('controller exposes only reload, persist and updateStreak', () => {
  const { stores } = controller();
  assert.deepEqual(Object.keys(stores).sort(), ['persist', 'reload', 'updateStreak']);
});

// ------------------------------------------- a direct write must not poison the compare
//
// Regression (found by the browser sprint in tests/browser-learning.cjs): the app writes some of the
// five persisted keys directly - a theme choice, a presentation change, a favourite, a history entry,
// the streak - through the same save functions. Those writes used to bypass the baseline the staged
// commit compares against, so the tab's OWN earlier write looked like another tab's change: the next
// routine save returned 'conflict', the answer the learner had just given was dropped, and a failure
// toast appeared. These tests pin that a single-store write advances the record.

test('a direct single-store write through the same storage does not make the next save conflict', async () => {
  const { savePrefs } = await import(pathToFileURL(path.join(APP, 'storage', 'learner-data.js')).href);
  const { stores, storage, state, notices } = controller();
  assert.equal(stores.persist(), true, 'the first save succeeds');
  // e.g. the learner toggles the theme: presentation-controller.js writes prefs directly.
  state.prefs = { ...state.prefs, sessionSize: 20 };
  assert.equal(savePrefs(state.prefs, storage), true, 'the direct write lands');
  // The next routine save (a graded answer calls persist) must succeed, not refuse.
  assert.equal(stores.persist(), true, 'a save after our own direct write must not look like a conflict');
  assert.deepEqual(notices, [], 'the learner is not told a save failed when nothing failed');
  assert.match(storage.getItem(KEYS.prefs), /"sessionSize":20/);
});

test('a direct write to ANY of the five keys advances the record, not just prefs', async () => {
  const { saveFavorites, saveHistory, saveStreak } = await import(pathToFileURL(path.join(APP, 'storage', 'learner-data.js')).href);
  const { saveProgress } = await import(pathToFileURL(path.join(APP, 'domain', 'scheduler.js')).href);
  const { stores, storage, state, notices } = controller();
  stores.persist();
  state.favorites = new Set(['v1']);
  saveFavorites(state.favorites, storage);
  assert.equal(stores.persist(), true, 'after a favourite write');
  state.history = [{ date: '2026-12-03T10:00:00.000Z', total: 10, correct: 9, wrong: 1, accuracy: 90, durationSec: 60, mode: 'learn' }];
  saveHistory(state.history, storage);
  assert.equal(stores.persist(), true, 'after a history write');
  state.streak = { current: 3, longest: 4, lastDate: '2026-12-03' };
  saveStreak(state.streak, storage);
  assert.equal(stores.persist(), true, 'after a streak write');
  state.progress = { v1: { id: 'v1', state: 'weak', correctCount: 1, wrongCount: 0, streak: 0, interval: 0, ease: 2.3, difficulty: 0.4, lastReviewed: Date.now(), nextReview: Date.now() } };
  saveProgress(state.progress, storage);
  assert.equal(stores.persist(), true, 'after a progress write');
  assert.deepEqual(notices, []);
});

test('a genuine write by another tab is still a conflict after a local direct write', async () => {
  const { savePrefs } = await import(pathToFileURL(path.join(APP, 'storage', 'learner-data.js')).href);
  const { stores, storage, state, notices } = controller();
  stores.persist();
  // Another tab changes a key this tab did not write itself: the store now holds text this tab
  // never read. The local direct write must not launder that into "seen".
  storage.map.set(KEYS.history, JSON.stringify([{ date: '2026-12-03T11:00:00.000Z', total: 5, correct: 5, wrong: 0, accuracy: 100, durationSec: 30, mode: 'sprint' }]));
  state.prefs = { ...state.prefs, sessionSize: 30 };
  savePrefs(state.prefs, storage);
  assert.equal(stores.persist(), false, 'the other tab\'s history is not overwritten');
  assert.equal(notices.length, 1, 'the learner is told once');
});

test('the baseline is not shared between two storages (an importer staging object is separate)', () => {
  const first = controller();
  const second = controller();
  first.stores.persist();
  // A second controller with its own storage starts with its own record; a save there is not
  // judged by the first tab's writes.
  assert.equal(second.stores.persist(), true);
});

// PR #120, T33/T42: `sanitizePrefs` would silently coerce a present-but-invalid `speechAccent`
// to `en-GB`, so a corrupt backup reported a successful restore while quietly changing the
// learner's chosen voice. `channel` was already refused for exactly that reason; the accent has
// to be refused too. An ABSENT accent is still fine — files written before v1.1.0 name none.
test('a backup naming a speech accent this app does not offer is refused, not coerced (T33/T42)', async () => {
  const { validateImportPayload } = await import(pathToFileURL(path.join(APP, 'storage', 'learner-data.js')).href);
  const base = () => ({
    app: 'chuyen-anh-flashcard', version: 1,
    progress: { w1: { state: 'learning', correctCount: 2, wrongCount: 1, streak: 0, interval: 1,
      ease: 2.5, difficulty: 0.5, lastReviewed: 1700000000000, nextReview: 1700000000000 } },
    favorites: [], history: [], streak: { current: 0, longest: 0, lastDate: null },
    prefs: {}
  });
  // A control: the same file with a real accent imports.
  const good = base();
  good.prefs = { speechAccent: 'en-US' };
  assert.deepEqual(validateImportPayload(good).prefs.speechAccent, 'en-US', 'a genuine accent is kept');
  // An accent outside the offer list is a corrupt file, not a default.
  const bad = base();
  bad.prefs = { speechAccent: 'en-GB-silenced' };
  assert.throws(() => validateImportPayload(bad), /Cài đặt chứa giá trị không hợp lệ/,
    'the restore fails instead of quietly re-picking the voice');
  // Absent stays legal: a pre-v1.1.0 file names no accent and must still import.
  const absent = base();
  absent.prefs = { sessionSize: 20 };
  const restored = validateImportPayload(absent);
  assert.equal(restored.prefs.speechAccent, 'en-GB',
    'a file written before the accent existed still restores, falling back to the shipped default');
});

// ---------------------------------------------------------------- XP award markers (T-05 regression)

test('persist: a progress save that carries an XP award marker commits (the marker key is in the baseline)', () => {
  // Regression: the marker key was written by saveProgress but was missing from this store's baseline,
  // so the staged commit refused the unverifiable key and every grading save failed (browser-learning
  // "graded correct once" 0 !== 1 on chromium, firefox and webkit).
  const XP_KEY = 'chuyen-anh.xp-awards.v1';
  const storage = fakeStorage();
  const state = makeState();
  state.progress = {
    w1: { id: 'w1', state: 'learning', correctCount: 1, wrongCount: 0, streak: 1, lastReviewed: 1, nextReview: 2,
      interval: 1, ease: 2.5, difficulty: 0, xpAwards: 1 },
  };
  const { stores, notices } = controller({ storage, state });
  assert.equal(stores.persist(), true, 'the save with a marker must be committed');
  assert.deepEqual(notices, [], 'no failure notice for a successful grading save');
  assert.deepEqual(JSON.parse(storage.map.get(XP_KEY)), { w1: 1 }, 'the marker is written to its own key');
  assert.equal(JSON.parse(storage.map.get(KEYS.progress)).w1.correctCount, 1, 'the grade itself is written');
});
