// The typed-answer cache must keep the two namespaces apart.
//
// `normalizeTyped` folds edge punctuation, collapses whitespace and lowercases;
// with `foldDiacritics` it also strips the Vietnamese diacritics. The two
// namespaces answer different questions — "mã" and "ma" are different answers
// — so the memo that remembers the previous answer must never hand one
// namespace's answer to the other.
//
// The memo used to key the folded namespace by APPENDING a discriminator to the
// text (`text + "\0fold"`) and the plain namespace by the text itself. Those
// two key spaces overlap: the plain key of the text "a\0fold" is exactly the
// folded key of the text "a". A user whose own answer contained that byte
// sequence therefore read the OTHER namespace's answer back, and a learned
// answer of "a" was graded as "a\0fold".
//
// The key is now a fixed-length PREFIX of the namespace, which cannot collide
// with the text itself. The tests below pin that: every pair of texts that
// could collide under the old form must answer independently.

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = (...parts) => pathToFileURL(path.join(APP, ...parts)).href;

const { normalizeTyped } = await import(url('core', 'typed-text.js'));

test('the folded namespace is not the plain namespace', () => {
  assert.notEqual(normalizeTyped('nghịch cảnh'), normalizeTyped('nghịch cảnh', { foldDiacritics: true }));
  assert.equal(normalizeTyped('nghich canh', { foldDiacritics: true }), 'nghich canh');
  assert.equal(normalizeTyped('nghịch cảnh', { foldDiacritics: true }), 'nghich canh');
});

test('a text that contains the old discriminator is not read from the other namespace', () => {
  // The exact collision of the old key scheme: the plain key of "a\0fold" was
  // the folded key of "a".
  const plain = normalizeTyped('a\0fold');
  const folded = normalizeTyped('a', { foldDiacritics: true });
  assert.equal(plain, 'a\0fold', 'the plain namespace keeps the text as it is');
  assert.equal(folded, 'a', 'the folded namespace keeps its own answer');
  assert.notEqual(plain, folded);

  // And the other way round: the folded answer must not be polluted by a plain
  // lookup of the same text.
  assert.equal(normalizeTyped('a'), 'a');
  assert.equal(normalizeTyped('a', { foldDiacritics: true }), 'a');
});

test('a text that contains the new prefix is not read from the other namespace', () => {
  // The key is now a prefix ("0" plain, "1" folded), so a text starting with
  // the other namespace's prefix is the case to check: "1x" plain must not be
  // read as "x" folded.
  assert.equal(normalizeTyped('1x'), '1x');
  assert.equal(normalizeTyped('x', { foldDiacritics: true }), 'x');
  assert.notEqual(normalizeTyped('1x'), normalizeTyped('x', { foldDiacritics: true }));

  assert.equal(normalizeTyped('0x'), '0x');
  assert.equal(normalizeTyped('x', { foldDiacritics: true }), 'x');
});

test('the rule itself is unchanged: case, whitespace, edge punctuation and diacritics', () => {
  assert.equal(normalizeTyped('  NGHỊCH   cảnh  '), 'nghịch cảnh');
  assert.equal(normalizeTyped('"nghịch cảnh."'), 'nghịch cảnh');
  assert.equal(normalizeTyped('nghịch cảnh', { foldDiacritics: true }), 'nghich canh');
  assert.equal(normalizeTyped('đường', { foldDiacritics: true }), 'duong');
  assert.equal(normalizeTyped(''), '');
});

test('the memo stays consistent when the same text is asked in both namespaces', () => {
  // The order of the lookups must not matter: whichever namespace is asked
  // first, both answers stay their own.
  for (const text of ['mã', 'ma', 'a\0fold', '1x', '0x']) {
    const plain = normalizeTyped(text);
    const folded = normalizeTyped(text, { foldDiacritics: true });
    assert.equal(normalizeTyped(text), plain, `${text}: the plain answer is stable`);
    assert.equal(normalizeTyped(text, { foldDiacritics: true }), folded, `${text}: the folded answer is stable`);
  }
});
