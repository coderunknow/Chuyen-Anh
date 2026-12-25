// The vocabulary payload's `version` is computed lazily by a getter in src/app/storage/learner-data.js.
//
// DEFECT (found by a no-undef lint pass, PR #121 debt audit). The getter called `fingerprint(raw)`, but the
// module only re-exports `fingerprint` (`export { fingerprint } from ...`), which creates no local binding.
// Read as a source module, the getter throws `ReferenceError: fingerprint is not defined`. The shipped
// index.html still works because the build flattens every module into one scope and defines the function
// there, so the defect was hidden by the bundle and reachable from any module-level use of the source.
//
// This test reads the real shipped vocabulary through the real module and checks the value against the
// fingerprint of the same text. It fails with the ReferenceError before the import is added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { loadVocabulary } = await import(pathToFileURL(path.join(root, 'src/app/storage/learner-data.js')).href);
const { fingerprint } = await import(pathToFileURL(path.join(root, 'src/app/core/text-fingerprint.js')).href);

test('learner-data: the vocabulary version getter resolves its fingerprint in the source module', async () => {
  const raw = readFileSync(path.join(root, 'data/vocabulary.json'), 'utf8');
  const loaded = await loadVocabulary(raw);
  let version;
  assert.doesNotThrow(() => { version = loaded.version; }, 'reading .version must not throw a ReferenceError');
  assert.equal(version, fingerprint(raw.trim()), 'the version is the fingerprint of the trimmed payload');
  assert.equal(loaded.version, version, 'the getter caches its value');
});
