// Review thread 31 (PR #121): preference import validation and sanitising read ONE descriptor table.
// Every key the sanitiser knows must also be refused on import when present with a wrong value, so a
// preference cannot be silently coerced to its default while the restore still reports success.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = rel => pathToFileURL(path.join(here, '..', 'src', 'app', rel)).href;
const { PREF_TYPES, sanitizePrefs, invalidPrefKey } = await import(src('storage/learner-data.js'));
const { DEFAULT_PREFS } = await import(src('core/state-and-storage.js'));
const { DEFAULT_SPEECH_ACCENT } = await import(src('domain/pronunciation.js'));

const KEYS = Object.keys(PREF_TYPES);

test('every sanitised preference is in the descriptor table and has a known default', () => {
  assert.ok(KEYS.length >= 15, 'the table covers every switch the app persists');
  for (const key of Object.keys(DEFAULT_PREFS)) {
    assert.ok(KEYS.includes(key), `DEFAULT_PREFS.${key} is validated by the same table`);
  }
});

test('a present-but-wrong value is refused on import for EVERY preference (no silent coercion)', () => {
  // `{}` is never a valid value for any preference, so each key must be named as the refused one.
  for (const key of KEYS) {
    assert.equal(invalidPrefKey({ [key]: {} }), key, `${key} must be refused on import when its value is wrong`);
  }
});

test('an ABSENT preference is not an error (files written before a switch existed still import)', () => {
  assert.equal(invalidPrefKey({}), null);
  assert.equal(invalidPrefKey(undefined), null);
  assert.equal(invalidPrefKey({ sessionSize: 20, darkMode: true, channel: 'preview' }), null);
});

test('sanitising a missing or wrong value gives the documented default for every key', () => {
  for (const key of KEYS) {
    const fallback = key === 'speechAccent' ? DEFAULT_SPEECH_ACCENT : DEFAULT_PREFS[key];
    assert.equal(PREF_TYPES[key]({}), fallback, `${key} falls back to its default`);
  }
  assert.deepEqual(sanitizePrefs(null), sanitizePrefs({}));
});

test('accepted values are normalised: a numeric session size, and the accepted strings unchanged', () => {
  assert.equal(PREF_TYPES.sessionSize('30'), 30);
  assert.equal(PREF_TYPES.channel('preview'), 'preview');
  assert.equal(invalidPrefKey({ sessionSize: '30', channel: 'preview' }), null);
  assert.equal(invalidPrefKey({ sessionSize: 7 }), 'sessionSize', 'a session size outside the menu is refused');
  assert.equal(invalidPrefKey({ channel: 'beta' }), 'channel', 'an unknown channel is refused');
});

test('negative control: the wrong-type path for a boolean switch is caught, not defaulted through', () => {
  // `truthy` strings must not stand in for "on" (the booleanPref contract): a string is refused on import.
  assert.equal(invalidPrefKey({ panelXp: 'yes' }), 'panelXp');
  assert.equal(PREF_TYPES.panelXp('yes'), DEFAULT_PREFS.panelXp);
});
