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

// --- the interned round-trip gate (CodeRabbit, PR #120) -------------------------------------------
// `resolve` accepts any in-range negative reference, so damage that re-points one at a different slot is a
// LEGAL reference resolving to the WRONG STRING. Nothing shape-based can see it: the value is prose, of the
// right type, and the scorer grades against text the archive never said. verifyInternedRoundTrip compares
// the expanded block against data/exam-answer-keys.json — the file the interning step read — which is the
// only way to tell a valid-but-wrong reference from a correct one.
const sourceRecords = JSON.parse(readFileSync(new URL('../data/exam-answer-keys.json', import.meta.url), 'utf8')).records;

test('the shipped page round-trips to the archive source it was built from', () => {
  const result = scriptBlock.verifyInternedRoundTrip({ envelope: envelope(), sourceRecords });
  assert.equal(result.ok, true, JSON.stringify(result.mismatches));
  assert.equal(result.papers, 106);
  assert.ok(result.entries > 6000, `the gate must actually compare keys, saw ${result.entries} entries`);
  assert.equal(result.mismatchTotal, 0);
});

test('negative control: a re-pointed in-range reference is caught, and named', () => {
  const damaged = structuredClone(envelope());
  const target = damaged.records[0].answerKey[0];
  const original = target.reasoning;
  assert.equal(typeof original, 'number', 'precondition: the field really is an interned reference');
  // Point it at another slot that exists. Every existing check still passes on this payload.
  target.reasoning = original === -1 ? -2 : -1;
  const result = scriptBlock.verifyInternedRoundTrip({ envelope: damaged, sourceRecords });
  assert.equal(result.ok, false, 'the damaged reference must not pass the gate');
  const hit = result.mismatches.find(m => m.field === 'reasoning');
  assert.ok(hit, `the mismatch must name the field: ${JSON.stringify(result.mismatches).slice(0, 200)}`);
  assert.equal(hit.paper, damaged.records[0].id);
  assert.equal(hit.questionId, target.questionId);
});

test('a paper replaced by a duplicate of its neighbour is caught, though every count still matches', () => {
  // The blind spot of walking only the shipped records: overwrite `2022/binh-phuoc/so` with a copy of
  // `2022/an-giang/so` and the block still holds 106 records, the duplicate matches its own source on every
  // field, and the absent paper is never asked about. Both halves are named — the id that appears twice and
  // the id that appears once too few.
  const a = sourceRecords.findIndex(record => record.id === '2022/an-giang/so');
  const b = sourceRecords.findIndex(record => record.id === '2022/binh-phuoc/so');
  assert.ok(a >= 0 && b >= 0 && a !== b, 'precondition: both papers exist in the archive source');
  const damaged = structuredClone(envelope());
  assert.equal(damaged.records.length, 106, 'precondition: the shipped block carries every paper');
  damaged.records[b] = structuredClone(damaged.records[a]);
  const result = scriptBlock.verifyInternedRoundTrip({ envelope: damaged, sourceRecords });
  assert.equal(result.ok, false, 'a substituted paper must not pass the gate');
  assert.equal(result.papers, 106, 'the record count is exactly what this damage cannot see');
  const fields = result.mismatches.map(m => m.field);
  assert.ok(fields.includes('(duplicate id)'), `the duplicate must be named: ${JSON.stringify(fields)}`);
  assert.ok(fields.includes('(paper)'), `the absent paper must be named: ${JSON.stringify(fields)}`);
  const absent = result.mismatches.find(m => m.field === '(paper)');
  assert.equal(absent.paper, sourceRecords[b].id, 'and it must be the paper that was overwritten');
});

test('a dropped paper is caught, and duplicate ids in the source are refused too', () => {
  const damaged = structuredClone(envelope());
  damaged.records.pop();
  const result = scriptBlock.verifyInternedRoundTrip({ envelope: damaged, sourceRecords });
  assert.equal(result.ok, false);
  assert.equal(result.papers, 105);
  assert.equal(result.sourcePapers, 106, 'the report says how many papers the source holds, so a count cannot hide a gap');
  assert.match(JSON.stringify(result.mismatches), /\(paper\)/);

  // The audit compares against `data/exam-answer-keys.json` as the source of truth, so a source that lists
  // one paper twice is not a source: it would let a shipped block pass while carrying the wrong total.
  const twice = [...sourceRecords.slice(0, 2), sourceRecords[0]];
  const sourceCheck = scriptBlock.verifyInternedRoundTrip({ envelope: envelope(), sourceRecords: twice });
  assert.equal(sourceCheck.ok, false, 'a duplicated source id must not be trusted');
  assert.ok(sourceCheck.mismatches.some(m => m.field === '(duplicate source id)'));
});

test('the gate does not trust a matching record count in place of the values', () => {
  // A dropped key and an added one cancel out in any count-based check, so both are named here.
  const damaged = structuredClone(envelope());
  damaged.records[0].answerKey[1].candidates = ['totally', 'invented'];
  const result = scriptBlock.verifyInternedRoundTrip({ envelope: damaged, sourceRecords });
  assert.equal(result.ok, false);
  assert.ok(result.mismatches.some(m => m.field === 'candidates'), JSON.stringify(result.mismatches).slice(0, 220));
});

test('a paper the source does not know about is a failure, not a silent skip', () => {
  const damaged = structuredClone(envelope());
  damaged.records[0].id = 'not/a/real/paper';
  const result = scriptBlock.verifyInternedRoundTrip({ envelope: damaged, sourceRecords });
  assert.equal(result.ok, false, 'an unverifiable paper must stop the release, not pass uncounted');
  assert.ok(result.mismatches.some(m => m.field === '(paper)'), JSON.stringify(result.mismatches).slice(0, 200));
});
