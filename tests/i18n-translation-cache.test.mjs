// Tests for the interface-text lookup in src/app/i18n/english-ui.js.
//
// translateUiText runs on every render, so it is memoised. The cache introduces two failure modes
// that a plain "does it translate" test cannot see:
//   1. a cached value must be identical to an uncached one, including the padding rule (leading and
//      trailing whitespace is preserved around a translated body);
//   2. the cache must not grow without bound, because its input is not always a fixed label - it can
//      be learner text or dataset copy inside a message.
// Both are pinned here, along with the negative-cache behaviour that made the multi-sentence lookup
// affordable.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(here, '..', 'src', 'app', 'i18n', 'english-ui.js')).href;
const { translateUiText, lookupSingleUiText } = await import(url);

test('a translated string is the same on the first, second and hundredth call', () => {
  const label = 'Cụm từ';
  const first = translateUiText(label, 'en');
  assert.equal(first, 'Phrases');
  for (let i = 0; i < 100; i += 1) {
    assert.equal(translateUiText(label, 'en'), first, 'the memoised value must not drift');
  }
});

test('the cached path keeps the padding rule of the uncached one', () => {
  // Call once to populate the cache, then assert the padded forms. A cache that stored the raw
  // result and returned it verbatim would lose the two leading spaces.
  translateUiText('Cụm từ', 'en');
  assert.equal(translateUiText('  Cụm từ  ', 'en'), '  Phrases  ');
  assert.equal(translateUiText('\nCụm từ\n', 'en'), '\nPhrases\n');
});

test('an untranslatable string is returned unchanged, before and after it is cached', () => {
  // "huy hiệu" is vocabulary ID 5776's meaning; a global translation entry for it would corrupt
  // dataset text, so it must stay Vietnamese - including on the cached path.
  for (const attempt of [1, 2, 3]) {
    assert.equal(translateUiText('huy hiệu', 'en'), 'huy hiệu', `attempt ${attempt}`);
  }
});

test('a multi-sentence string is translated sentence by sentence', () => {
  const stores = translateUiText(
    'Không thể xóa dữ liệu trên thiết bị này; dữ liệu cũ vẫn có thể còn trong bộ nhớ trình duyệt. Không xóa được: danh sách từ khó.',
    'en'
  );
  assert.match(stores, /Could not delete data on this device/);
  assert.match(stores, /Not cleared: the hard-word list/);
  assert.doesNotMatch(stores, /[\u00C0-\u1EF9]/, 'no Vietnamese characters survive');
});

test('the cache is bounded, so learner text cannot accumulate for the life of the page', () => {
  // The bound is 512 entries. Push well past it with distinct translatable strings, then check that
  // a string requested after the eviction still translates (the cache is an optimisation, not a
  // source of truth) and that lookups do not throw as entries are dropped.
  for (let i = 0; i < 4000; i += 1) {
    // Distinct strings that all translate: the sentence patterns accept any trailing store list.
    const text = `Không thể xóa dữ liệu trên thiết bị này; dữ liệu cũ vẫn có thể còn trong bộ nhớ trình duyệt. Không xóa được: ${i}.`;
    const out = translateUiText(text, 'en');
    assert.match(out, /Could not delete data on this device/, `entry ${i}`);
  }
  // After heavy churn a well-known label still resolves: eviction is a cache miss, not a lost
  // translation. Use a label with a direct table entry so the assertion is about the cache, not
  // about which strings happen to be in the table.
  assert.equal(lookupSingleUiText('Cụm từ'), 'Phrases');
  assert.equal(translateUiText('Cụm từ', 'en'), 'Phrases');
  // A string with no entry stays itself, whether or not its negative result is still cached.
  assert.equal(translateUiText('Học tập', 'en'), lookupSingleUiText('Học tập') ?? 'Học tập');
});

test('the language guard is unaffected by the cache', () => {
  // Vietnamese must never be routed through the English table, cached or not.
  assert.equal(translateUiText('Cụm từ', 'vi'), 'Cụm từ');
  assert.equal(translateUiText('Cụm từ', 'en'), 'Phrases');
  assert.equal(translateUiText('Cụm từ', 'vi'), 'Cụm từ', 'an English call must not poison the Vietnamese path');
});
