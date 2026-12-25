// The dashboard signal cache must hit only when every input is unchanged and the clock is inside the
// window the walk reported, and must miss for each input that can change the list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSignalsCache } from '../src/app/domain/study-signals.js';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 18, 9, 0, 0);

function harness(validUntil = T0 + DAY) {
  let calls = 0;
  const cache = createSignalsCache((key, validity) => {
    calls += 1;
    validity.validUntil = validUntil;
    return [{ n: calls }];
  });
  const base = { progress: {}, generation: 1, poolIds: new Set(), rowsById: new Map(), language: 'vi', dismissals: {}, now: T0 };
  return { cache, base, count: () => calls };
}

test('an identical request inside the window reuses the walk and the same rows', () => {
  const { cache, base, count } = harness();
  const first = cache(base);
  const second = cache({ ...base, now: T0 + 1000 });
  assert.equal(count(), 1);
  assert.equal(second, first);
});

test('each input that can change the list forces a fresh walk', () => {
  const changes = {
    'progress object': { progress: {} },
    'progress generation (every write bumps it)': { generation: 2 },
    'pool id set': { poolIds: new Set() },
    'deck index': { rowsById: new Map() },
    'language': { language: 'en' },
    'dismissals (rebound on dismiss)': { dismissals: {} },
  };
  for (const [name, change] of Object.entries(changes)) {
    const { cache, base, count } = harness();
    cache(base);
    cache({ ...base, ...change });
    assert.equal(count(), 2, `a change to ${name} must miss`);
  }
});

test('the clock: a miss at or after validUntil, and a miss when the clock goes backwards', () => {
  const { cache, base, count } = harness(T0 + DAY);
  cache(base);
  cache({ ...base, now: T0 + DAY - 1 });
  assert.equal(count(), 1, 'still inside the window');
  cache({ ...base, now: T0 + DAY });
  assert.equal(count(), 2, 'at validUntil the walk runs again');
  cache({ ...base, now: T0 - 5000 });
  assert.equal(count(), 3, 'a clock that moved backwards is not trusted');
});
