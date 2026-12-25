// The embedded vocabulary is the runtime form of data/vocabulary.json: the build removes the fields a
// browser never reads before the first card and the loader restores every one of them.
//
// This suite is what makes that trade safe. It is not enough to check that the page got smaller: the
// restored document must equal the source rows field for field, for every one of the 8,852 entries,
// and each stripped field must be provably derivable rather than merely absent.
//
// The comparison is done entry by entry on purpose. A single assert.deepEqual over the whole document
// has to materialise two 8,852-entry trees at once, and on the OOM limit of a small runner it is
// killed before it can print a diff - which is how this suite first failed. Per-entry comparison keeps
// the peak allocation to one entry and names the entry that differs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const raw = html.match(/<script id="vocabulary-data" type="application\/json">([\s\S]*?)<\/script>/i)[1];
const embedded = JSON.parse(raw);
const source = JSON.parse(await readFile(new URL('data/vocabulary.json', root), 'utf8'));

// The app module, which carries the restore rule under test.
const appScript = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/i)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(appScript, 'utf8').toString('base64')}`);
const { entrySenses, SENSE_EVIDENCE_CONFIDENCE } = app;

const isBlank = (value) => value === '' || value === null || value === undefined;

test('every entry keeps the fields the runtime reads, and drops only derivable ones', () => {
  const KEPT = ['id', 'word', 'familyHead'];
  for (const [index, entry] of embedded.entries()) {
    const original = source[index];
    for (const key of KEPT) {
      if (original[key] === undefined) continue;
      assert.deepEqual(entry[key], original[key], `entry ${index} (${original.word}) lost ${key}`);
    }
    // `tags` may be omitted when it is empty, because every reader writes `entry.tags || []`
    // (search-text, archive-tags, phrase-view, cefr). What must hold is that the reader sees the same
    // list either way - not that the key is present.
    assert.deepEqual(entry.tags || [], original.tags || [],
      `entry ${index} (${original.word}): tags differ once the empty case is normalised`);
    if (original.tags && original.tags.length) {
      assert.ok(entry.tags, `entry ${index} dropped a non-empty tags list`);
    }
    // `meaning` and `pos` are only omitted when the headword's own value covers every sense.
    for (const key of ['meaning', 'pos', 'difficulty', 'createdAt', 'wordFamily', 'notes']) {
      if (original[key] === undefined || isBlank(original[key])) continue;
      assert.deepEqual(entry[key], original[key], `entry ${index} lost a non-empty ${key}`);
    }
  }
});

test('a sense that omitted a field had exactly the headword value, and it is restored', () => {
  for (const [index, entry] of embedded.entries()) {
    const original = source[index];
    for (const [position, sense] of (entry.senses || []).entries()) {
      const full = original.senses[position];
      // The omission rule, stated as an assertion rather than trusted.
      if (sense.pos === undefined) {
        assert.equal(full.pos, original.pos, `entry ${index} sense ${position}: pos omitted but differs`);
      }
      if (sense.meaning === undefined) {
        assert.equal(full.meaning, original.meaning,
          `entry ${index} sense ${position}: meaning omitted but differs from the headword`);
      }
      if (sense.confidence === undefined) {
        assert.equal(full.confidence, SENSE_EVIDENCE_CONFIDENCE[full.evidence],
          `entry ${index} sense ${position}: confidence omitted but is not implied by the evidence`);
      }
    }
  }
});

test('the restored senses equal the source senses field for field', () => {
  let compared = 0;
  for (const [index, entry] of embedded.entries()) {
    const restored = entrySenses(entry);
    const full = entrySenses(source[index]);
    assert.equal(restored.length, full.length, `entry ${index}: sense count changed`);
    for (const [position, sense] of restored.entries()) {
      const expected = full[position];
      for (const key of ['senseId', 'label', 'meaning', 'pos', 'cefr', 'evidence', 'confidence']) {
        assert.equal(sense[key], expected[key],
          `entry ${index} (${source[index].word}) sense ${position}: ${key} restored as ${JSON.stringify(sense[key])}, source has ${JSON.stringify(expected[key])}`);
      }
      compared += 1;
    }
  }
  assert.equal(compared, source.reduce((total, entry) => total + (entry.senses || []).length, 0),
    'every sense in the source was compared');
});

test('the compacted payload is materially smaller, and the saving is not from dropped senses', () => {
  const sourceBytes = JSON.stringify(source).length;
  const runtimeBytes = raw.length;
  assert.ok(runtimeBytes < sourceBytes * 0.5,
    `the runtime payload should be under half the source, got ${runtimeBytes} vs ${sourceBytes}`);
  const runtimeSenses = embedded.reduce((total, entry) => total + (entry.senses || []).length, 0);
  const sourceSenses = source.reduce((total, entry) => total + (entry.senses || []).length, 0);
  assert.equal(runtimeSenses, sourceSenses, 'no sense may be dropped');
  assert.equal(embedded.length, source.length, 'no entry may be dropped');
});

test('a sense whose evidence is the legacy marker never gains a confidence it did not have', () => {
  // The restore rule only derives a confidence from a real evidence value. A legacy sense has none,
  // so it must stay empty rather than inherit a neighbour's.
  const legacy = {
    id: 'legacy',
    word: 'Legacy',
    meaning: 'nghĩa',
    pos: 'n',
    senses: [{ senseId: 'legacy-s1', meaning: 'nghĩa', pos: 'n', cefr: 'B1' }],
  };
  const [sense] = entrySenses(legacy);
  assert.equal(sense.evidence, 'legacy_fallback');
  assert.equal(sense.confidence, '');
});

test('every sense field in the source is either kept or explicitly dropped, and nothing else appears', () => {
  // The allow-list is checked against the data, not against a memory of the schema. This is the case
  // that would have caught `needsIndependentValidation` being dropped: it is in the source, it is not
  // in the kept list, and it is not in the dropped list either.
  const sourceKeys = new Set();
  for (const entry of source) for (const sense of entry.senses || []) for (const key of Object.keys(sense)) sourceKeys.add(key);
  // C2 (owner decision 2026-12-20): the WordNet definitions are authored into the source
  // payload with their provenance, so they are kept rather than dropped. `usageNote` is
  // deliberately absent from both lists: nothing has authored one, so it is not in the
  // source either, and adding it here would let a fabricated note past this gate.
  const KEPT = new Set(['senseId', 'label', 'meaning', 'pos', 'cefr', 'evidence', 'confidence', 'needsIndependentValidation',
    'definition', 'definitionSource', 'definitionLocator']);
  const DROPPED = new Set(['sources', 'rationale']);
  for (const key of sourceKeys) {
    assert.ok(KEPT.has(key) || DROPPED.has(key),
      `sense field ${key} is neither kept nor listed as dropped - the compactor would lose it silently`);
  }
  // And the field whose loss this test exists for is really present whenever it is True.
  const flagged = source.reduce((total, entry) => total + (entry.senses || []).filter(sense => sense.needsIndependentValidation === true).length, 0);
  assert.ok(flagged > 0, 'the source has senses flagged for independent validation');
  const runtimeFlagged = embedded.reduce((total, entry) => total + (entry.senses || []).filter(sense => sense.needsIndependentValidation === true).length, 0);
  assert.equal(runtimeFlagged, flagged, 'every flagged sense keeps its flag');
  // A flagged sense whose evidence is not an editorial estimate proves the flag is not derivable.
  const notDerivable = source.reduce((total, entry) => total + (entry.senses || [])
    .filter(sense => sense.needsIndependentValidation === true && sense.evidence !== 'editorial_estimate').length, 0);
  assert.ok(notDerivable > 0, 'the flag is not a function of the evidence, so it must be carried');
});

test('the document carries no field the runtime cannot restore', () => {
  // Every key present in the embedded document must be a key the restore rule or a reader knows.
  // An unexpected key means the compactor kept something nobody reads.
  const KNOWN = new Set(['id', 'word', 'pos', 'meaning', 'examples', 'tags', 'difficulty', 'createdAt',
    'wordFamily', 'synonyms', 'antonyms', 'collocations', 'register', 'connotation', 'notes',
    'familyHead', 'senses']);
  // Known because `entrySenses()` restores them, not because a view happens to read them
  // today: the restore rule carries these three so the shipped document holds no field the
  // runtime would silently drop. Rendering them is C3's work.
  const SENSE_KNOWN = new Set(['senseId', 'label', 'meaning', 'pos', 'cefr', 'evidence', 'confidence',
    'needsIndependentValidation', 'definition', 'definitionSource', 'definitionLocator']);
  for (const entry of embedded) {
    for (const key of Object.keys(entry)) {
      assert.ok(KNOWN.has(key), `unexpected entry field: ${key}`);
    }
    for (const sense of entry.senses || []) {
      for (const key of Object.keys(sense)) {
        assert.ok(SENSE_KNOWN.has(key), `unexpected sense field: ${key}`);
      }
    }
  }
});
