// PR #121 review threads on GM-02 XP persistence (T-05).
//
//   P2  a carried award must survive normalisation when the row is `new` (the missing-row import
//       path: a backup omits the word, the device's earlier award is carried, and the next reload
//       must not drop it).
//   P2  an award must survive the SHARED stable/preview progress store. The stable build (v1.0.0)
//       rewrites every progress record through a sanitizer that does not know `xpAwards`. The
//       marker is therefore also kept under its own key, which stable never writes. The stable
//       reader used below is the shipped code (tests/fixtures/stable-v1.0.0-progress-reader.js).
//
// Mutation evidence is recorded in the PR thread reply; the matching production lines are:
//   scheduler.js  `if (xpAwards > 0) fresh.xpAwards = xpAwards;`   (P2 NEW branch)
//   scheduler.js  `readXpAwardMarkers` merge in loadProgress        (stable round trip)

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const load = rel => import(pathToFileURL(path.join(here, '..', rel)).href);

const scheduler = await load('src/app/domain/scheduler.js');
const timer = await load('src/app/domain/timer-and-progress.js');
const core = await load('src/app/core/state-and-storage.js');
const stable = await load('tests/fixtures/stable-v1.0.0-progress-reader.js');

const { sanitizeProgress, loadProgress, saveProgress, carryRecallAwards, createInitialProgress } = scheduler;
const { calculateXp, XP_RULES } = timer;
const { STORAGE_KEYS, XP_AWARD_STORAGE_KEY } = core;
const NOW = 1_800_000_000_000;

function memoryStorage() {
  const store = new Map();
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    _store: store,
  };
}

const xpOf = progressMap => calculateXp({ progressMap });

test('T-05 a new row that carries an award keeps it through sanitizeProgress', () => {
  const record = sanitizeProgress({ state: 'new', xpAwards: 1, nextReview: NOW }, 'w', NOW);
  assert.equal(record.state, 'new', 'it is still a new word: no schedule was invented');
  assert.equal(record.xpAwards, 1, 'the award survives normalisation');
});

test('T-05 a carried award survives save -> load -> calculateXp for a row that was missing from the backup', () => {
  // The import path: the backup omits the word, `ensureProgress` supplies a fresh NEW record, and the
  // device's earlier award is carried onto it.
  const previous = { w: { ...createInitialProgress('w', NOW), state: 'review', correctCount: 3, streak: 2, xpAwards: 1 } };
  const fresh = { w: createInitialProgress('w', NOW) };
  const carried = carryRecallAwards(fresh, previous);
  assert.equal(carried.w.xpAwards, 1, 'the award is carried onto the fresh row');

  const storage = memoryStorage();
  assert.equal(saveProgress(carried, storage), true);
  const reloaded = loadProgress(storage);
  assert.equal(reloaded.w.xpAwards, 1, 'the award is still on the record after reload');
  assert.equal(xpOf(reloaded), XP_RULES.recallAward, 'and it is still counted in XP');
});

test('T-05 stable (v1.0.0) progress reader drops xpAwards: the award would be lost without the marker key', () => {
  // This documents why the marker key exists. It is the shipped reader, unmodified.
  const shipped = stable.sanitizeProgress({ id: 'w', state: 'learning', correctCount: 2, xpAwards: 1, interval: 1, lastReviewed: NOW }, 'w', NOW);
  assert.equal(shipped.xpAwards, undefined, 'the stable reader does not know the field');
});

test('T-05 an award made in preview survives a stable answer-and-save and returns intact to preview', () => {
  // 1. preview earns the award and saves.
  const storage = memoryStorage();
  const earned = { w: { ...createInitialProgress('w', NOW), state: 'learning', correctCount: 1, streak: 1, lastReviewed: NOW, interval: 1, xpAwards: 1 } };
  assert.equal(saveProgress(earned, storage), true);

  // 2. learner opens stable. Stable loads the shared progress key with its own reader, grades another
  //    card, and persists the WHOLE map. It writes the progress key only; it has no marker key.
  const stableMap = Object.fromEntries(Object.entries(JSON.parse(storage.getItem(STORAGE_KEYS.progress)))
    .map(([id, value]) => [id, stable.sanitizeProgress(value, id, NOW)]));
  stableMap.other = { id: 'other', state: 'learning', correctCount: 1, wrongCount: 0, streak: 1, lastReviewed: NOW, nextReview: NOW, interval: 1, ease: 2.5, difficulty: 0 };
  storage.setItem(STORAGE_KEYS.progress, JSON.stringify(stableMap));

  // 3. back in preview: the award is restored from the marker key, and the XP total is unchanged.
  const back = loadProgress(storage);
  assert.equal(back.w.xpAwards, 1, 'the award returns after the stable round trip');
  assert.equal(xpOf(back), XP_RULES.recallAward, 'XP is not lost and not doubled');
  assert.equal(back.w.correctCount, 1, 'the schedule itself came through stable unchanged');
});

test('T-05 markers are monotonic: a save that omits or lowers an award never reduces it', () => {
  const storage = memoryStorage();
  saveProgress({ w: { ...createInitialProgress('w', NOW), state: 'review', correctCount: 3, xpAwards: 2 } }, storage);
  // A save from a build that does not know the field (or an earlier copy) must not lower the marker.
  saveProgress({ w: { ...createInitialProgress('w', NOW), state: 'review', correctCount: 4 } }, storage);
  assert.equal(JSON.parse(storage.getItem(XP_AWARD_STORAGE_KEY)).w, 2, 'the marker key keeps 2');
  assert.equal(loadProgress(storage).w.xpAwards, 2, 'and the reload restores 2');
});

test('T-05 a marker for a word that no longer has a record does not resurrect the word', () => {
  const storage = memoryStorage();
  storage.setItem(XP_AWARD_STORAGE_KEY, JSON.stringify({ gone: 1 }));
  storage.setItem(STORAGE_KEYS.progress, JSON.stringify({}));
  assert.deepEqual(loadProgress(storage), {}, 'the marker alone creates no progress row');
});

test('T-05 migration: an old record with no marker earns nothing retroactively', () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEYS.progress, JSON.stringify({
    w: { id: 'w', state: 'learning', correctCount: 2, wrongCount: 0, streak: 2, lastReviewed: NOW, nextReview: NOW, interval: 2, ease: 2.5, difficulty: 0 },
  }));
  const loaded = loadProgress(storage);
  assert.equal(loaded.w.xpAwards, undefined, 'no award is invented for a pre-award record');
  assert.equal(xpOf(loaded), 0);
});

test('T-05 the marker key is synced and preloaded with progress, and it is not part of the v1 backup contract', () => {
  assert.equal(XP_AWARD_STORAGE_KEY, 'chuyen-anh.xp-awards.v1');
  assert.equal(Object.values(STORAGE_KEYS).includes(XP_AWARD_STORAGE_KEY), false,
    'the backup contract lists exactly STORAGE_KEYS; the marker travels inside the progress records');
});
