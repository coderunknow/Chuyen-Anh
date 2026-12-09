// A5: same-key multi-tab conflict on the staged commit.
//
// Scenario: a tab stages a write to key K (capturing K's original snapshot). Another
// tab then changes K. The commit must refuse with 'conflict' and leave the newer
// value in place, instead of overwriting it silently.
//
// What this is, and is not: the commit compares each staged key with its snapshot
// and writes nothing on a mismatch. That is an optimistic conflict check. It is not
// an atomic compare-and-set. localStorage has no compare-and-set, so a change that
// lands between the check and the first write cannot be excluded. The interleaving
// below is injected explicitly between staging and commit, so the test is
// deterministic; it does not depend on timing.
//
// The matrix in storage-fault-matrix.test.mjs is not changed. Its calls without a
// base run the commit exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const storageModule = await import(pathToFileURL(
  path.join(here, '..', 'src', 'app', 'core', 'state-and-storage.js')).href);
const { commitStagedWrites, createWriteStaging } = storageModule;

// In-memory localStorage stand-in that records every call.
function makeStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  const log = [];
  return {
    data,
    log,
    getItem(key) { log.push(['get', key]); return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { log.push(['set', key]); data.set(key, String(value)); },
    removeItem(key) { log.push(['remove', key]); data.delete(key); },
    snapshot() { return new Map(data); },
  };
}

// The other tab's write. It goes straight to storage, as another tab's save would.
const otherTabWrites = (store, key, value) => {
  if (value === null) store.data.delete(key);
  else store.data.set(key, value);
};

const writesTo = (store, key) => store.log.filter(([op, k]) => k === key && op !== 'get');

test('A5 same-key conflict: a key changed after its snapshot is not overwritten; commit refuses', () => {
  const store = makeStore({ K: 'old-K', L: 'old-L' });
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');
  staged.storage.setItem('L', 'import-L');
  otherTabWrites(store, 'K', 'newer-from-other-tab');
  const before = store.snapshot();
  const mark = store.log.length;

  assert.equal(staged.commit(), 'conflict');

  assert.equal(store.data.get('K'), 'newer-from-other-tab', 'the newer value survives');
  assert.equal(store.data.get('L'), 'old-L', 'the other key in the batch is not written either (all-or-nothing)');
  const writesAfterCheck = store.log.slice(mark).filter(([op]) => op !== 'get');
  assert.deepEqual(writesAfterCheck, [], 'no write of any kind happens after the conflict is seen');
  assert.deepEqual(store.snapshot(), new Map([...before]), 'the store is byte-identical to its state before commit');
});

test('A5 same-key conflict: a staged removal of a key changed by another tab is refused too', () => {
  const store = makeStore({ K: 'old-K' });
  const staged = createWriteStaging(store);
  staged.storage.removeItem('K');
  otherTabWrites(store, 'K', 'newer-from-other-tab');

  assert.equal(staged.commit(), 'conflict');
  assert.equal(store.data.get('K'), 'newer-from-other-tab');
  assert.deepEqual(writesTo(store, 'K'), [], 'the removal is not applied to the other tab\'s value');
});

test('A5 same-key conflict: a key the other tab deleted after the snapshot is refused, not recreated', () => {
  const store = makeStore({ K: 'old-K' });
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');
  otherTabWrites(store, 'K', null);

  assert.equal(staged.commit(), 'conflict');
  assert.equal(store.data.has('K'), false, 'a key deleted by another tab stays deleted');
});

test('A5 negative control: a change to a key outside the batch does not block the commit', () => {
  const store = makeStore({ K: 'old-K', M: 'old-M' });
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');
  otherTabWrites(store, 'M', 'newer-M-from-other-tab');

  assert.equal(staged.commit(), true);
  assert.equal(store.data.get('K'), 'import-K');
  assert.equal(store.data.get('M'), 'newer-M-from-other-tab', 'a key outside the batch is left alone');
});

test('A5 negative control: with no change in between, the commit succeeds as before', () => {
  const store = makeStore({ K: 'old-K' });
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');

  assert.equal(staged.commit(), true);
  assert.equal(store.data.get('K'), 'import-K');
});

test('A5 negative control: another tab that wrote the same value is not a conflict', () => {
  const store = makeStore({ K: 'old-K' });
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');
  otherTabWrites(store, 'K', 'old-K'); // changed and changed back: nothing newer to lose

  assert.equal(staged.commit(), true);
  assert.equal(store.data.get('K'), 'import-K');
});

test('A5 negative control: the unguarded commit (no base) overwrites the newer value, which is the defect', () => {
  // The same interleaving through the old call shape. It reports success and
  // destroys the other tab's value. This shows the test above can see the defect.
  const store = makeStore({ K: 'old-K' });
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');
  otherTabWrites(store, 'K', 'newer-from-other-tab');

  assert.equal(commitStagedWrites(store, staged.writes), true);
  assert.equal(store.data.get('K'), 'import-K', 'without the base, the newer value is lost');
});

test('A5 unreadable snapshot: a key whose original value cannot be read is refused, not written blind', () => {
  const store = makeStore({ K: 'old-K' });
  store.getItem = key => { if (key === 'K') throw new Error('read fault'); return null; };
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');

  assert.equal(staged.commit(), false);
  assert.equal(store.data.get('K'), 'old-K');
});

test('A5 conflict: the base is captured when a key is first staged, not at commit', () => {
  const store = makeStore({ K: 'old-K' });
  const staged = createWriteStaging(store);
  staged.storage.setItem('K', 'import-K');
  assert.equal(staged.base.get('K'), 'old-K', 'the snapshot is the value at staging time');
  otherTabWrites(store, 'K', 'newer-from-other-tab');
  assert.equal(staged.base.get('K'), 'old-K', 'a later write by another tab does not move the snapshot');
});
