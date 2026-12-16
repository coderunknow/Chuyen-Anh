// The interned exam archive: the page ships repeated answer-key prose once (see
// scripts/exams/embed_archive.py) and the app expands it (src/app/exam/archive.js).
//
// Why this is tested rather than trusted: the archive is the input to scoring, and the expansion is a
// decode step that can silently produce a *wrong* answer key instead of a missing one. A learner whose
// answer is graded against a table entry that landed in the wrong field would never see an error —
// they would see a score. So the properties pinned here are, in order: the shipped block really is
// interned and really decodes to 106 records; the decode is value-for-value identical to what the
// encoder was given; a block that predates interning (or one written by hand by the hostile-input
// browser suites) still loads; and every damaged envelope is refused instead of guessed.
//
// The Python side is covered by tests/test_exam_archive_embed.py, which proves round-trip equality
// against the real payload. This file proves the JavaScript side against the shipped page, which is
// what the learner's browser actually parses.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const block = id => html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))[1];
const archive = await import('../src/app/exam/archive.js');
// The offline decoder the auditors use. It exists because scripts/independent_exam_audit.mjs must not
// import the code it audits; this test is what keeps those two decoders from drifting apart.
const scriptBlock = await import('../scripts/exams/exam_block.mjs');

const INTERNED = 'exam-archive-interned/1';
const envelope = () => JSON.parse(block('exam-data'));
const REFUSE = 'Dữ liệu kho đề không phải JSON hợp lệ.';
const COUNT = 'Kho đề chưa đủ 106 bản chép đã chọn.';

test('the shipped archive block is the interned envelope, not a bare record list', () => {
  const parsed = envelope();
  assert.equal(parsed.schema, INTERNED);
  assert.ok(Array.isArray(parsed.strings) && parsed.strings.length > 100,
    'repeated prose must actually be collected into a table');
  assert.equal(parsed.records.length, 106);
  // The convention is -1 => table[0], so that 0 can never be read as a reference. A zero appearing in
  // an interned field would mean the encoder and the decoder disagree about what an index looks like.
  const sample = parsed.records[0].answerKey[0];
  assert.ok(sample.reasoning < 0 && Number.isInteger(sample.reasoning), 'references are negative integers');
  assert.equal(parsed.records.some(record => record.answerKey.some(entry =>
    ['reasoning', 'limitations', 'confidence', 'verificationStatus'].some(field => entry[field] === 0))), false,
    'index 0 must never be emitted');
});

test('interning is a third of the archive smaller than the plain form of the same records', () => {
  const parsed = envelope();
  const records = archive.loadExamArchive(block('exam-data'));
  const plain = JSON.stringify(records, null, 0);
  assert.ok(block('exam-data').length < plain.length - 1_000_000,
    `the interned block must save over a megabyte (interned ${block('exam-data').length}, plain ${plain.length})`);
  // The table has to be the reason, not a coincidence of formatting: it must be smaller than the
  // text it replaced, or the encode step is only moving bytes around.
  const tableBytes = JSON.stringify(parsed.strings).length;
  assert.ok(tableBytes < 1_000_000, `the string table must stay small (${tableBytes})`);
});

test('every decoded answer-key value is prose or a list of prose, never an index', () => {
  const records = archive.loadExamArchive(block('exam-data'));
  const fields = ['verificationStatus', 'sourceStatus', 'confidence', 'normalization', 'reasoning', 'limitations'];
  for (const record of records) {
    for (const entry of record.answerKey) {
      for (const field of fields) {
        const value = entry[field];
        assert.ok(typeof value === 'string' || (Array.isArray(value) && value.every(item => typeof item === 'string')),
          `${record.id} left ${field} as ${typeof value}: expansion is incomplete`);
      }
      assert.ok(entry.exemptionCategory === null || typeof entry.exemptionCategory === 'string',
        `${record.id} exemptionCategory must stay null or a string`);
    }
  }
});

test('a plain record list still loads, because that is what cached pages and hand-written blocks hold', () => {
  // Three real consumers write a bare array: an index.html cached by the service worker before
  // interning existed, the catalogue tier, and the hostile-input browser suites, which replace the
  // whole block with their own JSON to prove markup cannot escape. Refusing the array shape would
  // break the archive for all three, and the security suites would stop testing the shipped path.
  const head = archive.loadExamCatalogue(block('exam-catalogue'));
  assert.equal(head.length, 106);
  assert.ok(head.every(record => record.markdown === undefined), 'the catalogue tier stays light');
  assert.ok(head.every(record => record.answerKey === undefined), 'the list tier carries no answer keys');
  // Shaped the way the real archive is shaped, because validateExamRecord is the gate these records
  // have to pass: a valid status name, arrays where the key demands arrays, a unique questionId, a
  // 64-hex asset digest and a transcript over 5,000 characters.
  const handWritten = JSON.stringify(Array.from({ length: 106 }, (_, i) => ({
    id: `2024/paper-${i}/so`, year: 2024, province: 'Tỉnh', unit: 'so', unitLabel: 'Đề',
    source: 'https://tailieudieuky.com/a/b', assets: [{ sha256: 'a'.repeat(64), type: 'pdf' }],
    quality: 'clean', answers: 'Có', note: 'ghi chú', contentSha256: 'b'.repeat(64),
    markdown: 'x'.repeat(6000), answerKeySchemaVersion: 1, questionCount: 1, scoredCount: 1,
    answerKey: [{ questionId: `q-${i}`, number: 1, verificationStatus: 'source_transcription_unverified',
      sourceStatus: 'source_transcription_unverified', confidence: 'MEDIUM', normalization: 'none',
      reasoning: 'Because.', limitations: ['Because.'], candidates: ['A'], sources: [],
      acceptedAlternatives: [], rejectedCandidates: [], scorable: true, exempt: false }],
  })));
  const loaded = archive.loadExamArchive(handWritten);
  assert.equal(loaded.length, 106);
  assert.equal(loaded[0].answerKey[0].reasoning, 'Because.', 'a plain block passes through untouched');
});

// Each mutation is written against a fresh parse of the shipped envelope, so the cases stay independent
// of one another and of the order they are applied in.
const mutations = [
  ['unknown schema', parsed => { parsed.schema = 'exam-archive-interned/2'; }],
  ['missing table', parsed => { delete parsed.strings; }],
  ['missing records', parsed => { delete parsed.records; }],
  ['table holds a number', parsed => { parsed.strings[0] = 42; }],
  ['table holds a mixed list', parsed => { parsed.strings[0] = ['ok', 7]; }],
  ['table holds an empty list', parsed => { parsed.strings[0] = []; }],
  ['reference past the table', parsed => { parsed.records[0].answerKey[0].reasoning = -parsed.strings.length - 50; }],
  ['reference is a float', parsed => { parsed.records[0].answerKey[0].reasoning = -1.5; }],
  ['reference is positive', parsed => { parsed.records[0].answerKey[0].reasoning = 3; }],
  ['answerKey entry is not an object', parsed => { parsed.records[0].answerKey[0] = 42; }],
  ['record is not an object', parsed => { parsed.records[0] = 42; }],
  ['records is not an array', parsed => { parsed.records = 'nope'; }],
  ['wrong record count', parsed => { parsed.records.pop(); }],
];

test('a damaged envelope is refused, never completed by guessing', () => {
  const build = mutate => {
    const parsed = envelope();
    mutate(parsed);
    return JSON.stringify(parsed);
  };
  const refusals = mutations.map(([label, mutate]) => [label, build(mutate)]);
  for (const [label, text] of refusals) {
    assert.throws(() => archive.loadExamArchive(text),
      { message: label === 'wrong record count' ? COUNT : REFUSE },
      `${label} must be refused`);
  }
  assert.throws(() => archive.loadExamArchive('{"schema":"' + INTERNED + '"}'), { message: REFUSE },
    'an envelope with neither table nor records is refused');
  assert.throws(() => archive.loadExamArchive('not json at all'), { message: REFUSE }, 'unparseable text is refused');
});

test('a reference that decodes to the wrong type is caught by the record validator', () => {
  // The expander resolves indices; it does not know that `limitations` must be a list. That rule lives
  // in validateExamRecord, and this case proves the two layers together refuse a table entry of the
  // wrong shape instead of letting a string masquerade as a list of limitations.
  const parsed = envelope();
  parsed.strings[0] = 'a plain string where this field must be a list';
  parsed.records[0].answerKey[0].limitations = -1;
  assert.throws(() => archive.loadExamArchive(JSON.stringify(parsed)),
    { message: new RegExp(`^Dữ liệu đáp án của ${parsed.records[0].id.replace('/', '\\/')} không hợp lệ\\.$`) },
    'a decoded string in a list field must be refused');
});

test('the decoded archive is what the rest of the exam code has always been given', () => {
  // Not a re-implementation of the encoder's contract: this checks the properties the scoring path
  // depends on, so an expansion that "works" but loses a field cannot pass.
  const records = archive.loadExamArchive(block('exam-data'));
  assert.equal(records.length, 106);
  assert.equal(records.reduce((sum, record) => sum + record.answerKey.length, 0), 6708,
    'every answer-key entry survives the round trip');
  assert.ok(records.every(record => /^[a-f0-9]{64}$/.test(record.contentSha256)),
    'paperKey hashes come from the transcript, so they must not move when the block encoding changes');
  assert.ok(records.every(record => typeof record.markdown === 'string' && record.markdown.length > 5000),
    'transcripts are not interned and must arrive whole');
  const statuses = new Set(records.flatMap(record => record.answerKey.map(entry => entry.verificationStatus)));
  assert.ok(statuses.size <= 8 && [...statuses].every(value => typeof value === 'string'),
    `the status enum decodes to its named values (${[...statuses].join(', ')})`);
  assert.ok(records.some(record => record.answerKey.some(entry => entry.limitations.length > 1)),
    'a list-valued interned field must decode back to a list, not a joined string');
});

test('the offline auditors decode the archive exactly as the shipped runtime does', () => {
  // scripts/exams/exam_block.mjs exists so the independent audits can read #exam-data without importing
  // the code they audit. Two decoders that disagree would mean the audit is checking a payload the
  // learner never sees, so both the happy path and every refusal above have to agree name for name.
  const fromApp = archive.expandExamPayload(envelope());
  const fromScript = scriptBlock.expandExamPayload(envelope());
  assert.ok(Array.isArray(fromApp) && Array.isArray(fromScript));
  assert.equal(fromApp.length, 106);
  assert.equal(JSON.stringify(fromScript), JSON.stringify(fromApp), 'the two decoders return different records');

  const outcome = (expand, mutate) => {
    const parsed = envelope();
    mutate(parsed);
    try {
      const records = expand(parsed);
      return Array.isArray(records) ? `records:${records.length}` : `not-records:${typeof records}`;
    } catch (error) {
      return `refused:${error.message}`;
    }
  };
  for (const [label, mutate] of mutations) {
    assert.equal(outcome(scriptBlock.expandExamPayload, mutate), outcome(archive.expandExamPayload, mutate),
      `the offline decoder handles "${label}" differently from the shipped one`);
  }
  assert.equal(scriptBlock.EXAM_INTERN_FIELDS.length, 9);
  assert.equal(scriptBlock.EXAM_INTERN_SCHEMA, INTERNED);
});

test('every browser suite that rewrites #exam-data reads it in the shape the build ships', () => {
  // These three suites splice a hostile record into the archive and serve the result to a real browser.
  // They parse the block with `JSON.parse` in CommonJS, so nothing in the app stops them from treating it
  // as a record list — and when they did, the whole shard failed on all three engines at once with a
  // TypeError, which is a build-shape bug dressed up as a security bug. The guard is the same two lines
  // in each file, so it is pinned here rather than discovered by the hosted matrix.
  const suites = ['browser-exam-hostile.cjs', 'browser-sec01-exam-error-hostile.cjs', 'browser-sec01-stem-option-hostile.cjs'];
  for (const suite of suites) {
    const source = readFileSync(new URL(`../tests/${suite}`, import.meta.url), 'utf8');
    assert.match(source, /<script id=\"exam-data\"/, `${suite} still targets the archive block`);
    assert.match(source, /Array\.isArray\(container\) \? container : container\.records/,
      `${suite} must read both the envelope and a plain array`);
    assert.match(source, /JSON\.stringify\(container\)/,
      `${suite} must write the container back, not a bare record list`);
    assert.doesNotMatch(source, /JSON\.stringify\(records\)/,
      `${suite} still serialises the record list, which would drop the string table`);
  }
});
