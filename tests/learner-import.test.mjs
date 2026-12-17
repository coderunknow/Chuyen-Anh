// Learner-data import commit (src/app/storage/learner-import.js), tested as a unit.
//
// The commit is the one step of a backup import that can lose data. These tests check the
// all-or-nothing contract with a storage that can refuse writes: a refused write must leave
// every stored value unchanged, and success must write every changed key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commitLearnerImport, importSucceeded } from '../src/app/storage/learner-import.js';
import { DEFAULT_PREFS, STORAGE_KEYS, createWriteStaging } from '../src/app/core/state-and-storage.js';
import { STUDY_STORAGE_KEYS } from '../src/app/domain/study-config.js';

// Map-backed storage. `refuse(key)` makes setItem throw for that key (quota-like failure).
function fakeStorage({ refuse = () => false, seed = {} } = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (refuse(key)) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem: key => { map.delete(key); },
  };
}

function snapshot(map) {
  return Object.fromEntries([...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
}

function sampleState(overrides = {}) {
  return {
    writePhrases: false,
    phraseProgress: {},
    studyConfig: null,
    flagged: new Set(['alpha']),
    seenBadges: new Set(['first-session']),
    progress: {},
    prefs: { ...DEFAULT_PREFS, theme: 'dark' },
    favorites: new Set(),
    history: [],
    streak: { current: 0, longest: 0, lastDate: null },
    ...overrides,
  };
}

test('a clean import writes every changed key and reports success', () => {
  const storage = fakeStorage();
  const outcome = commitLearnerImport(storage, sampleState());
  assert.equal(importSucceeded(outcome), true);
  assert.ok(storage.map.size > 0, 'keys were written');
  assert.deepEqual(JSON.parse(storage.map.get(STUDY_STORAGE_KEYS.flagged)), ['alpha'],
    'the flagged list reached storage with its value');
  assert.deepEqual(JSON.parse(storage.map.get(STUDY_STORAGE_KEYS.badges)), ['first-session'],
    'the seen badges reached storage with their value');
});

test('a refused write leaves every stored value as it was (all-or-nothing)', () => {
  const seed = { 'sentinel-before': 'keep-me' };
  const probe = fakeStorage();
  commitLearnerImport(probe, sampleState());
  const keys = [...probe.map.keys()];
  assert.ok(keys.length > 1, 'the import touches several keys');
  // Refuse the last key the import writes, so earlier keys were already accepted by the staging layer.
  const last = keys[keys.length - 1];
  const storage = fakeStorage({ seed, refuse: key => key === last });
  const before = snapshot(storage.map);
  const outcome = commitLearnerImport(storage, sampleState());
  assert.equal(importSucceeded(outcome), false, 'a refused write is not success');
  assert.deepEqual(snapshot(storage.map), before, 'no stored key changed after a refused commit');
});

test('when every real write is refused, staging accepts the values and the commit reports failure', () => {
  // Staging writes to memory only, so the refusal shows up at commit, not at the save calls.
  // The outcome must still be failure, and no stored value may change.
  const storage = fakeStorage({ seed: { keep: '1' }, refuse: () => true });
  const before = snapshot(storage.map);
  const outcome = commitLearnerImport(storage, sampleState());
  assert.equal(outcome.persisted, true, 'the staging layer accepted every value');
  assert.equal(outcome.committed, false, 'the commit could not write');
  assert.equal(importSucceeded(outcome), false);
  assert.deepEqual(snapshot(storage.map), before);
});

test('a file with a phrase block writes the phrase progress key; without one it does not', () => {
  const withBlock = fakeStorage();
  // P001 is a shipped phrase id; the sanitizer keeps only valid ids with attempts > 0.
  const phrase = { P001: { attempts: 2, correct: 1, wrong: 1, lastPracticed: 1_800_000_000_000 } };
  commitLearnerImport(withBlock, sampleState({ writePhrases: true, phraseProgress: phrase }));
  const written = [...withBlock.map.entries()].find(([, value]) => value.includes('"P001"'));
  assert.ok(written, 'the phrase progress reached storage when the file had a phrase block');

  const withoutBlock = fakeStorage();
  commitLearnerImport(withoutBlock, sampleState({ writePhrases: false, phraseProgress: phrase }));
  assert.equal([...withoutBlock.map.values()].some(value => value.includes('"P001"')), false,
    'stored phrase progress is left alone when the file had no phrase block');
});

test('importSucceeded requires both persisted and a committed true', () => {
  assert.equal(importSucceeded({ persisted: true, committed: true }), true);
  assert.equal(importSucceeded({ persisted: true, committed: false }), false);
  assert.equal(importSucceeded({ persisted: true, committed: 'rollback-failed' }), false);
  assert.equal(importSucceeded({ persisted: false, committed: true }), false);
});

// The baseline has to predate the confirmation dialog (src/app/core/state-and-storage.js preload,
// src/app/storage/learner-import.js prebuiltStaging).
//
// Reported on PR #120 as [P1]: `commitLearnerImport()` built its own staging, so the "what was there before
// I overwrote it?" snapshot was taken AFTER `confirm()` returned. `confirm()` blocks this tab and nothing
// else — another tab keeps studying while the dialog is open — so that tab's newer value became the baseline,
// the conflict check compared the import with the data it was about to replace, found no conflict, and the
// newer work was lost. Preloading the keys before the dialog is what makes the existing 'conflict' result
// reachable at all.

test('a write from another tab during the confirmation dialog is a conflict, not an overwrite', () => {
  const storage = fakeStorage({ seed: { 'chuyen-anh.progress.v1': JSON.stringify({ w1: { state: 'learning', correctCount: 3, wrongCount: 1 } }) } });
  const staging = createWriteStaging(storage);
  staging.preload([...Object.values(STORAGE_KEYS), 'chuyen-anh.phrases.v1',
    STUDY_STORAGE_KEYS.study, STUDY_STORAGE_KEYS.flagged, STUDY_STORAGE_KEYS.badges]);

  // The learner is reading the dialog. Meanwhile a second tab records a newer answer.
  storage.setItem('chuyen-anh.progress.v1', JSON.stringify({ w1: { state: 'mastered', correctCount: 9, wrongCount: 0 } }));
  const newerValue = storage.getItem('chuyen-anh.progress.v1');

  const outcome = commitLearnerImport(storage, importState(), staging);
  assert.equal(outcome.committed, 'conflict', 'the pre-dialog baseline makes the concurrent write visible');
  assert.equal(importSucceeded(outcome), false, 'and the import is reported as not having succeeded');
  assert.equal(storage.getItem('chuyen-anh.progress.v1'), newerValue,
    'the other tab\u2019s newer answer survives: nothing was written from this tab\u2019s stale snapshot');
});

test('without the pre-dialog baseline the same race is invisible', () => {
  // The contrast that proves the preload is doing the work: staging built at commit time snapshots AFTER the
  // concurrent write, so the conflict check has nothing to disagree with and the stale import wins.
  const storage = fakeStorage({ seed: { 'chuyen-anh.progress.v1': JSON.stringify({ w1: { state: 'learning', correctCount: 3, wrongCount: 1 } }) } });
  storage.setItem('chuyen-anh.progress.v1', JSON.stringify({ w1: { state: 'mastered', correctCount: 9, wrongCount: 0 } }));
  const outcome = commitLearnerImport(storage, importState());
  assert.equal(outcome.committed, true, 'the old behaviour: the newer value becomes its own baseline');
});

function importState() {
  return {
    writePhrases: false,
    phraseProgress: {},
    studyConfig: { dailyGoal: 20 },
    flagged: new Set(),
    seenBadges: new Set(),
    progress: { w1: { state: 'learning', correctCount: 1, wrongCount: 0 } },
    prefs: { ...DEFAULT_PREFS },
    favorites: new Set(),
    history: [],
    streak: { current: 0, longest: 0, lastDate: null },
  };
}
