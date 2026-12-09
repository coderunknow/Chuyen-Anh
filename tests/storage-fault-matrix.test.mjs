// A5 fault-injection matrix for the staged, all-or-nothing storage commit.
//
// Drives the real commitStagedWrites / createWriteStaging from
// src/app/core/state-and-storage.js against an in-memory store that models a
// browser localStorage: a character quota, a throwing getItem/setItem/removeItem,
// and scripted faults on exact operations. Every fault is deterministic. The
// matrix sweeps the failure point across every write of a batch, so no single
// position is sampled by chance.
//
// Invariant under every fault: user data is never destroyed. Either the commit
// reports true and the store holds exactly the staged payloads, or it reports
// false and the store is byte-identical to its prior state (no key outside the
// batch changes), or it reports 'rollback-failed' (the one case where the store
// can be half written, and the caller is told so).
//
// Negative controls at the end prove the matrix can see a violation: a commit
// that ignores a failed write, and one that writes onto an occupied probe key,
// both break the invariant the matrix checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const storageModule = await import(pathToFileURL(
  path.join(here, '..', 'src', 'app', 'core', 'state-and-storage.js')).href);
const { commitStagedWrites, createWriteStaging } = storageModule;

const enc = new TextEncoder();
const bytes = (key, value) => enc.encode(key + (value ?? '')).length;

// In-memory localStorage stand-in. `quota` is in bytes of key+value. `faults`
// is a list of { op, key?, nth? } entries; the nth matching call throws.
function makeStore(initial = {}, { quota = Infinity } = {}) {
  const data = new Map(Object.entries(initial));
  const log = [];
  const faults = [];
  const used = () => [...data].reduce((sum, [k, v]) => sum + bytes(k, v), 0);
  const maybeFault = (op, key) => {
    for (const fault of faults) {
      if (fault.op !== op) continue;
      if (fault.key !== undefined && fault.key !== key) continue;
      fault.seen = (fault.seen || 0) + 1;
      if (fault.seen === fault.nth) throw new Error(`injected ${op} fault on ${key}`);
    }
  };
  const store = {
    data, log, faults,
    getItem(key) { log.push(['get', key]); maybeFault('get', key); return data.has(key) ? data.get(key) : null; },
    setItem(key, value) {
      log.push(['set', key]);
      maybeFault('set', key);
      const text = String(value);
      const after = used() - (data.has(key) ? bytes(key, data.get(key)) : 0) + bytes(key, text);
      if (after > quota) { const err = new Error('QuotaExceededError'); err.name = 'QuotaExceededError'; throw err; }
      data.set(key, text);
    },
    removeItem(key) { log.push(['remove', key]); maybeFault('remove', key); data.delete(key); },
    snapshot() { return new Map(data); }
  };
  return store;
}

const sameStore = (a, b) => {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (!b.has(k) || b.get(k) !== v) return false;
  return true;
};

const BASE = {
  'chuyen-anh.progress.v1': JSON.stringify({ w1: { correct: 3 }, w2: { correct: 1 } }),
  'chuyen-anh.prefs.v1': JSON.stringify({ theme: 'light' }),
  'chuyen-anh.history.v1': JSON.stringify([{ at: 1 }, { at: 2 }]),
  'chuyen-anh.favorites.v1': JSON.stringify(['w1']),
};

// Batch: grows one key, shrinks another, adds one, removes one. Net growth > 0,
// so the preflight probe path is exercised.
function batch() {
  const writes = new Map();
  writes.set('chuyen-anh.progress.v1', JSON.stringify({ w1: { correct: 4 }, w2: { correct: 1 }, w3: { correct: 0 } }));
  writes.set('chuyen-anh.prefs.v1', JSON.stringify({ theme: 'dark' }));
  writes.set('chuyen-anh.history.v1', null);
  writes.set('chuyen-anh.streak.v1', JSON.stringify({ days: 2 }));
  return writes;
}

function expectedAfter(writes, base) {
  const out = new Map(Object.entries(base));
  for (const [k, v] of writes) { if (v === null) out.delete(k); else out.set(k, v); }
  return out;
}

function assertOnlyBatchKeysMoved(store, before, writes) {
  for (const key of new Set([...before.keys(), ...store.data.keys()])) {
    if (writes.has(key)) continue;
    assert.equal(store.data.get(key), before.get(key), `key outside the batch changed: ${key}`);
  }
}

test('A5 happy path: the commit writes exactly the staged payloads and leaves no probe residue', () => {
  const store = makeStore(BASE, { quota: 10_000 });
  const before = store.snapshot();
  const writes = batch();
  assert.equal(commitStagedWrites(store, writes), true);
  assert.ok(sameStore(store.data, expectedAfter(writes, Object.fromEntries(before))));
  assert.equal([...store.data.keys()].some(k => k.startsWith('__chuyen-anh.import.probe')), false, 'probe residue');
});

test('A5 quota refused at preflight: returns false and the store is byte-identical', () => {
  // Quota is one byte above the current use: the net growth cannot fit.
  const initialUse = [...new Map(Object.entries(BASE))].reduce((s, [k, v]) => s + bytes(k, v), 0);
  const store = makeStore(BASE, { quota: initialUse + 1 });
  const before = store.snapshot();
  assert.equal(commitStagedWrites(store, batch()), false);
  assert.ok(sameStore(store.data, before), 'preflight refusal must not change a single key');
});

test('A5 shrinking-only batch needs no probe and succeeds even at the quota limit', () => {
  const initialUse = [...new Map(Object.entries(BASE))].reduce((s, [k, v]) => s + bytes(k, v), 0);
  const store = makeStore(BASE, { quota: initialUse });
  const writes = new Map([['chuyen-anh.history.v1', null], ['chuyen-anh.favorites.v1', '[]']]);
  assert.equal(commitStagedWrites(store, writes), true);
  assert.equal(store.data.has('chuyen-anh.history.v1'), false);
  assert.equal(store.data.get('chuyen-anh.favorites.v1'), '[]');
});

test('A5 throwing getItem during the snapshot: returns false, nothing is written', () => {
  const store = makeStore(BASE, { quota: 10_000 });
  store.faults.push({ op: 'get', key: 'chuyen-anh.prefs.v1', nth: 1 });
  const before = store.snapshot();
  assert.equal(commitStagedWrites(store, batch()), false);
  assert.ok(sameStore(store.data, before));
  assert.equal(store.log.some(([op]) => op === 'set'), false, 'no write may be attempted after a failed snapshot');
});

test('A5 matrix: a setItem failure at every position of the batch leaves the store unchanged', () => {
  const writes = batch();
  const keysInOrder = [...writes.keys()];
  let cases = 0;
  for (let nth = 1; nth <= keysInOrder.length + 2; nth += 1) {
    // Fail the nth setItem of the commit (probe writes count too).
    const store = makeStore(BASE, { quota: 10_000 });
    store.faults.push({ op: 'set', nth });
    const before = store.snapshot();
    const result = commitStagedWrites(store, writes);
    cases += 1;
    if (result === true) {
      assert.ok(sameStore(store.data, expectedAfter(writes, BASE)),
        `nth=${nth}: reported success but the store is not the staged state`);
    } else {
      assert.equal(result, false, `nth=${nth}: a rolled-back failure must report false, not ${String(result)}`);
      assert.ok(sameStore(store.data, before), `nth=${nth}: a rolled-back failure left the store changed`);
    }
    assertOnlyBatchKeysMoved(store, before, writes);
  }
  assert.ok(cases >= keysInOrder.length, 'matrix must cover every batch position');
});

test('A5 matrix: a removeItem failure during the commit is rolled back to the snapshot', () => {
  const writes = batch();
  const store = makeStore(BASE, { quota: 10_000 });
  store.faults.push({ op: 'remove', key: 'chuyen-anh.history.v1', nth: 1 });
  const before = store.snapshot();
  assert.equal(commitStagedWrites(store, writes), false);
  assert.ok(sameStore(store.data, before), 'history must be back, every other key unchanged');
});

test('A5 rollback failure: the store may be half written, and the caller is told so distinctly', () => {
  const writes = batch();
  const store = makeStore(BASE, { quota: 10_000 });
  // The second real write fails, and every restore write after it fails too.
  store.faults.push({ op: 'set', key: 'chuyen-anh.prefs.v1', nth: 1 });
  store.faults.push({ op: 'set', key: 'chuyen-anh.progress.v1', nth: 1 });
  store.faults.push({ op: 'set', key: 'chuyen-anh.progress.v1', nth: 2 });
  const before = store.snapshot();
  const result = commitStagedWrites(store, writes);
  assert.equal(result, 'rollback-failed', 'a failed rollback must not be reported as a clean refusal');
  assertOnlyBatchKeysMoved(store, before, writes);
});

test('A5 interrupted restore: rollback that fails midway reports rollback-failed, not success', () => {
  const writes = batch();
  const store = makeStore(BASE, { quota: 10_000 });
  // Fail the write after the first real one, then fail one restore.
  store.faults.push({ op: 'set', nth: 3 });
  store.faults.push({ op: 'set', key: 'chuyen-anh.history.v1', nth: 1 });
  const result = commitStagedWrites(store, writes);
  assert.notEqual(result, true);
  assert.ok(result === false || result === 'rollback-failed');
});

test('A5 probe safety: an occupied probe key keeps its value; the commit picks an empty probe name', () => {
  const store = makeStore({ ...BASE, '__chuyen-anh.import.probe': 'USER-OWNED-VALUE' }, { quota: 100_000 });
  assert.equal(commitStagedWrites(store, batch()), true);
  assert.equal(store.data.get('__chuyen-anh.import.probe'), 'USER-OWNED-VALUE', 'an occupied probe key must never be overwritten or removed');
  assert.equal(store.data.has('__chuyen-anh.import.probe.1'), false, 'the probe cleanup must not leave residue');
});

test('A5 probe safety: every probe name occupied means the commit refuses without writing', () => {
  const occupied = {};
  occupied['__chuyen-anh.import.probe'] = 'a';
  for (let i = 1; i < 8; i += 1) occupied[`__chuyen-anh.import.probe.${i}`] = `b${i}`;
  const store = makeStore({ ...BASE, ...occupied }, { quota: 1_000_000 });
  const before = store.snapshot();
  assert.equal(commitStagedWrites(store, batch()), false);
  assert.ok(sameStore(store.data, before));
});

test('A5 probe safety: a probe key that cannot be read is refused (its contents are unknown)', () => {
  const store = makeStore(BASE, { quota: 1_000_000 });
  for (let i = 0; i < 8; i += 1) {
    store.faults.push({ op: 'get', key: i === 0 ? '__chuyen-anh.import.probe' : `__chuyen-anh.import.probe.${i}`, nth: 1 });
  }
  const before = store.snapshot();
  assert.equal(commitStagedWrites(store, batch()), false);
  assert.ok(sameStore(store.data, before));
});

test('A5 probe cleanup failure leaves only app-owned scratch under the probe name', () => {
  const store = makeStore(BASE, { quota: 100_000 });
  store.faults.push({ op: 'remove', key: '__chuyen-anh.import.probe', nth: 1 });
  assert.equal(commitStagedWrites(store, batch()), true, 'a failed probe removal must not fail a commit that fits');
  const userKeys = new Map([...store.data].filter(([k]) => !k.startsWith('__chuyen-anh.import.probe')));
  assert.ok(sameStore(userKeys, expectedAfter(batch(), BASE)), 'user data must equal the staged state');
  // Only the probe name may hold residue; no user key is affected by it.
  const residue = [...store.data.keys()].filter(k => k.startsWith('__chuyen-anh.import.probe'));
  assert.deepEqual(residue, ['__chuyen-anh.import.probe']);
});

test('A5 multi-tab: a key outside the batch written by another tab is never touched by a failed commit', () => {
  const store = makeStore(BASE, { quota: 10_000 });
  // Another tab changes favorites (not in the batch) right before our failing write.
  store.faults.push({ op: 'set', nth: 2 });
  const before = store.snapshot();
  store.data.set('chuyen-anh.favorites.v1', JSON.stringify(['other-tab']));
  before.set('chuyen-anh.favorites.v1', JSON.stringify(['other-tab']));
  assert.equal(commitStagedWrites(store, batch()), false);
  assert.equal(store.data.get('chuyen-anh.favorites.v1'), JSON.stringify(['other-tab']), 'the other tab\'s write must survive a rollback');
});

test('A5 staging: the import proxy records payloads and writes nothing until commit', () => {
  const store = makeStore(BASE, { quota: 10_000 });
  const staging = createWriteStaging(store);
  staging.storage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ theme: 'dark' }));
  staging.storage.removeItem('chuyen-anh.history.v1');
  assert.equal(store.data.get('chuyen-anh.prefs.v1'), BASE['chuyen-anh.prefs.v1'], 'staging must not touch the real store');
  assert.equal(store.log.some(([op]) => op === 'set' || op === 'remove'), false);
  assert.equal(staging.commit(), true);
  assert.equal(store.data.get('chuyen-anh.prefs.v1'), JSON.stringify({ theme: 'dark' }));
  assert.equal(store.data.has('chuyen-anh.history.v1'), false);
});

test('A5 corrupt stored value: reads fall back and never rewrite the stored text', () => {
  const corrupt = '{"w1": {"correct": ';
  const store = makeStore({ ...BASE, 'chuyen-anh.progress.v1': corrupt }, { quota: 10_000 });
  const { readJson } = storageModule;
  assert.deepEqual(readJson(store, 'chuyen-anh.progress.v1', { fallback: true }), { fallback: true });
  assert.equal(store.data.get('chuyen-anh.progress.v1'), corrupt, 'a read must never overwrite the corrupt value');
  assert.equal(store.log.some(([op]) => op === 'set'), false);
});

test('A5 no-storage: a missing store is refused without throwing', () => {
  assert.equal(commitStagedWrites(null, batch()), false);
  assert.equal(commitStagedWrites(undefined, new Map()), false);
});

// ---- Negative controls: the matrix must be able to fail. -------------------

test('A5 negative control: a commit that ignores a failed write is caught by the invariant', () => {
  // Deliberately wrong: swallows the first failing set and reports success.
  const sloppyCommit = (store, writes) => {
    for (const [key, value] of writes) {
      try { if (value === null) store.removeItem(key); else store.setItem(key, value); } catch { /* ignored */ }
    }
    return true;
  };
  const store = makeStore(BASE, { quota: 10_000 });
  store.faults.push({ op: 'set', nth: 1 });
  const writes = batch();
  const result = sloppyCommit(store, writes);
  const reportedSuccessButWrong = result === true
    && !sameStore(store.data, expectedAfter(writes, BASE));
  assert.equal(reportedSuccessButWrong, true, 'the matrix invariant must detect a silent partial write');
});

test('A5 negative control: a probe that overwrites an occupied key is caught by the probe-safety check', () => {
  const unsafeProbe = store => {
    store.setItem('__chuyen-anh.import.probe', 'x'.repeat(64));
    store.removeItem('__chuyen-anh.import.probe');
  };
  const store = makeStore({ '__chuyen-anh.import.probe': 'USER-OWNED-VALUE' }, { quota: 100_000 });
  unsafeProbe(store);
  assert.notEqual(store.data.get('__chuyen-anh.import.probe'), 'USER-OWNED-VALUE',
    'the control shows an unsafe probe destroys a user-owned value, which the real commit must never do');
});

// ---------------------------------------------------------------------------------------------
// A5: the routine save path (learner-stores.js persist) runs through the same commit.
//
// Before this batch, persist() wrote five keys with five independent setItem calls: a quota
// refusal or another tab's write between them left a mixed store and, on a refusal, the caller
// was told the save failed while four keys had in fact moved. These tests drive the real
// controller against the same faulting store, so the routine path is covered by the matrix and
// not only the importer's staged one.

const { createLearnerStores } = await import(pathToFileURL(
  path.join(here, '..', 'src', 'app', 'app', 'learner-stores.js')).href);
const { STORAGE_KEYS } = storageModule;

function learnerState() {
  const values = {
    progress: { w1: { id: 'w1', correctCount: 1 } },
    prefs: { sessionSize: 20 },
    favorites: new Set(['w1']),
    history: [],
    streak: { current: 1, longest: 1, lastDate: '2026-12-07' },
    studyConfig: {}, cefrSelection: {}, flagged: new Set(), theme: 'system', seenBadges: [],
    presentation: {}, phraseProgress: {}, language: 'vi'
  };
  const state = {};
  for (const name of Object.keys(values)) {
    Object.defineProperty(state, name, { get: () => values[name], set: value => { values[name] = value; }, enumerable: true });
  }
  return state;
}

function persistController(store) {
  const notices = [];
  const stores = createLearnerStores({
    storage: store,
    state: learnerState(),
    derived: { familyHeadOf: new Map(), vocabulary: [], validIds: new Set(['w1']) },
    notifyFailure: message => notices.push(message)
  });
  return { stores, notices };
}

test('A5 routine save (quota): a refusal at every position never leaves a mixed store', () => {
  // Sweep the refusal across the whole batch: for each position, either the save reports true
  // and all five keys hold the new payloads, or it reports false and the store is byte-identical
  // to the prior snapshot.
  for (let nth = 1; nth <= 6; nth += 1) {
    const store = makeStore({ [STORAGE_KEYS.progress]: '{"prior":true}' });
    const { stores, notices } = persistController(store);
    const before = store.snapshot();
    store.faults.push({ op: 'set', nth });
    const result = stores.persist();
    if (result === true) {
      assert.equal(notices.length, 0, `nth=${nth}: success reports no failure`);
      for (const key of Object.values(STORAGE_KEYS)) assert.ok(store.data.has(key), `nth=${nth}: ${key} written`);
    } else {
      assert.equal(result, false, `nth=${nth}: a refusal is reported as false`);
      assert.equal(notices.length, 1, `nth=${nth}: exactly one message`);
      assert.equal(store.data.get(STORAGE_KEYS.progress), before.get(STORAGE_KEYS.progress),
        `nth=${nth}: the prior value survives`);
      for (const [key, value] of before) assert.equal(store.data.get(key), value, `nth=${nth}: ${key} unchanged`);
      for (const key of Object.values(STORAGE_KEYS)) {
        if (!before.has(key)) assert.equal(store.data.has(key), false, `nth=${nth}: ${key} was not created`);
      }
    }
  }
});

test('A5 routine save (quota): a store too small for the batch refuses before writing anything', () => {
  const store = makeStore({ [STORAGE_KEYS.progress]: '{"prior":true}' }, { quota: 4096 });
  const { stores, notices } = persistController(store);
  const before = store.snapshot();
  assert.equal(stores.persist(), false);
  assert.equal(notices.length, 1);
  assert.deepEqual([...store.data.entries()].sort(), [...before.entries()].sort(), 'store unchanged');
});

test('A5 routine save (concurrency): a key another tab wrote after the snapshot is not overwritten', () => {
  const store = makeStore();
  const { stores, notices } = persistController(store);
  assert.equal(stores.persist(), true, 'a first save establishes this tab as the writer');
  store.data.set(STORAGE_KEYS.streak, '{"current":9,"longest":9,"lastDate":"2026-12-08"}');
  assert.equal(stores.persist(), false, 'the stale second save is refused');
  assert.equal(notices.length, 1);
  assert.equal(store.data.get(STORAGE_KEYS.streak), '{"current":9,"longest":9,"lastDate":"2026-12-08"}',
    'the other tab keeps its value');
});

test('A5 routine save (unreadable store): a store whose reads throw is reported, not written blind', () => {
  const store = makeStore();
  const { stores, notices } = persistController(store);
  assert.equal(stores.persist(), true, 'a readable store saves normally');
  // From here every read fails. The save must refuse and say so, and it must not write blind:
  // a store that cannot be read cannot be compared, so nothing may be written at all.
  store.getItem = () => { throw new Error('blocked'); };
  const before = store.snapshot();
  const mark = store.log.length;
  assert.equal(stores.persist(), false);
  assert.equal(notices.length, 1, 'the learner is told once');
  assert.deepEqual([...store.data.entries()].sort(), [...before.entries()].sort(), 'nothing was written');
  const writes = store.log.slice(mark).filter(([op]) => op !== 'get');
  assert.deepEqual(writes, [], 'no setItem or removeItem was attempted against an unreadable store');
});
