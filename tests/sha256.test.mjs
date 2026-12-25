// SHA-256 in src/app/core/sha256.js must agree with node:crypto everywhere it is used for identity: the mock
// content hash (T-01), the paper key and the manifest-style fingerprints. Fixed NIST vectors, a seeded sweep
// across every padding boundary, multi-byte and surrogate-pair text, and a larger payload.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { sha256Hex } = await import(pathToFileURL(path.join(here, '..', 'src', 'app', 'core', 'sha256.js')).href);

const ref = text => createHash('sha256').update(text, 'utf8').digest('hex');

test('NIST FIPS 180-4 vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
});

test('every padding boundary from 0 to 260 bytes matches node:crypto', () => {
  for (let length = 0; length <= 260; length += 1) {
    const text = 'a'.repeat(length);
    assert.equal(sha256Hex(text), ref(text), `length ${length}`);
  }
});

test('seeded random text across lengths and alphabets matches node:crypto', () => {
  // Deterministic LCG so a failure is reproducible from the seed alone.
  let seed = 0x5eed1234;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
  const alphabets = ['abc', 'Chuyên Anh tiếng Việt 📚 ✓', '\u0000\u0001\u007f', 'ĂÂĐÊÔƠƯàáảãạ'];
  for (let trial = 0; trial < 300; trial += 1) {
    const alphabet = [...alphabets[trial % alphabets.length]];
    const length = next() % 700;
    let text = '';
    for (let i = 0; i < length; i += 1) text += alphabet[next() % alphabet.length];
    assert.equal(sha256Hex(text), ref(text), `trial ${trial}, ${length} code points`);
  }
});

test('surrogate pairs and lone surrogates are hashed as UTF-8, as node:crypto does', () => {
  for (const text of ['😀', '𝒳'.repeat(40), 'a😀b', 'x\u00e9\u20ac\u{1f4a9}']) {
    assert.equal(sha256Hex(text), ref(text), JSON.stringify(text));
  }
});

test('a larger payload (1 MiB) matches node:crypto', () => {
  const text = 'Chuyên Anh 2026 '.repeat(65536); // about 1 MiB of mixed-width text
  assert.equal(sha256Hex(text), ref(text));
});

test('negative control: a one-character change moves the digest (the comparison can fail)', () => {
  assert.notEqual(sha256Hex('abc'), sha256Hex('abd'));
  assert.notEqual(sha256Hex('abc'), ref('abcd'));
});
