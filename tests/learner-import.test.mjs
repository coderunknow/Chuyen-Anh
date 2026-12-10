// Learner-data import commit (src/app/storage/learner-import.js), tested as a unit.
//
// The commit is the one step of a backup import that can lose data. These tests check the
// all-or-nothing contract with a storage that can refuse writes: a refused write must leave
// every stored value unchanged, and success must write every changed key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commitLearnerImport, importSucceeded } from '../src/app/storage/learner-import.js';
import { DEFAULT_PREFS } from '../src/app/core/state-and-storage.js';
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
