// The exam archive is parsed in two tiers.
//
// The exam list needs metadata for 106 papers: years, provinces, units, quality flags, counts. It
// does NOT need the transcripts or the answer keys, and those two fields are 98.9% of the archive's
// bytes — 10.7 MB of a 10.8 MB block. Parsing them to render a list of titles cost 16.1 MB of heap
// (measured: catalogue alone is 0.4 MB) and ~40-58 ms on every open of the exam tab.
//
// So the list parses a catalogue and a paper parses whole records. These tests pin the properties
// that make the split safe, because the failure mode is silent: a catalogue missing a field the list
// formats shows "undefined", and a full load that reuses a catalogue record would ship a paper whose
// transcript is absent — a blank page rather than an error.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const examRaw = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
const catalogueRaw = html.match(/<script id="exam-catalogue" type="application\/json">([\s\S]*?)<\/script>/)[1];
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);

const { loadExamArchive, loadExamCatalogue, examRecordHeavyFields } = app;
const full = loadExamArchive(examRaw);
// Loaded from its own shipped block: that block is what the page actually parses when the exam tab
// opens, so the test must measure the thing the user gets, not a copy built by the test.
const catalogue = loadExamCatalogue(catalogueRaw);

test('the heavy fields are exactly the ones the catalogue drops', () => {
  assert.deepEqual([...examRecordHeavyFields()].sort(), ['answerKey', 'markdown']);
});

test('the catalogue carries every record, in the same order, with the same identity', () => {
  assert.equal(catalogue.length, full.length);
  assert.deepEqual(catalogue.map(r => r.id), full.map(r => r.id),
    'the paper list and the previous/next links navigate this order, so it must match the archive');
  assert.deepEqual(catalogue.map(r => r.year), full.map(r => r.year));
});

test('the catalogue drops only markdown and answerKey', () => {
  // Field-for-field, minus the two heavy ones. A wholesale comparison here is affordable because
  // the catalogue is small; comparing whole records would be the 16 MB we are refusing to build.
  for (let i = 0; i < full.length; i += 1) {
    const expected = {};
    for (const [key, value] of Object.entries(full[i])) {
      if (key !== 'markdown' && key !== 'answerKey') expected[key] = value;
    }
    assert.deepEqual(catalogue[i], expected, `record ${full[i].id} lost or gained data in the catalogue`);
  }
});

test('every field the exam list renders is present in the catalogue', () => {
  // These are read by renderExams and filterExamArchive. Naming them explicitly means a new column
  // in the list cannot be added against a catalogue that does not carry it.
  const required = ['id', 'year', 'province', 'unit', 'unitLabel', 'quality', 'answers', 'note',
    'source', 'assets', 'contentSha256'];
  for (const record of catalogue) {
    for (const key of required) {
      assert.ok(key in record, `catalogue record ${record.id} is missing ${key}`);
    }
    assert.ok(Array.isArray(record.assets) && record.assets.length, `${record.id} must keep its assets`);
  }
});

test('the catalogue is validated as strictly as the archive, and is far smaller', () => {
  const catalogueBytes = Buffer.byteLength(JSON.stringify(catalogue));
  const fullBytes = Buffer.byteLength(JSON.stringify(full));
  assert.ok(catalogueBytes * 40 < fullBytes,
    `the catalogue must be at least 40x smaller to justify the second parse, saw ${catalogueBytes} vs ${fullBytes}`);

  // A catalogue built by dropping everything would pass the size check and fail here: each record
  // must still be validated, so a broken record fails at load rather than at render.
  const broken = app.expandExamPayload(JSON.parse(examRaw));
  broken[0].quality = 42;
  assert.throws(() => loadExamCatalogue(JSON.stringify(broken)), /thiếu metadata|metadata/,
    'the catalogue loader must reject a record whose metadata is the wrong type');
  const missingId = app.expandExamPayload(JSON.parse(examRaw));
  delete missingId[3].id;
  assert.throws(() => loadExamCatalogue(JSON.stringify(missingId)), /thiếu metadata|metadata/);
});

test('the full loader still enforces the transcript and answer-key checks the catalogue skips', () => {
  const short = app.expandExamPayload(JSON.parse(examRaw));
  short[0].markdown = 'too short';
  assert.throws(() => loadExamArchive(JSON.stringify(short)), /thiếu metadata hoặc nội dung/,
    'a truncated transcript must still be rejected by the full loader');

  const badKey = app.expandExamPayload(JSON.parse(examRaw));
  badKey[0].answerKeySchemaVersion = 99;
  assert.throws(() => loadExamArchive(JSON.stringify(badKey)), /đáp án của/,
    'a malformed answer key must still be rejected by the full loader');

  // ...and the catalogue must NOT be the thing that rejects them, because it never sees those
  // fields. If it did reject, the whole app would fail to show the list because one paper was bad.
  assert.doesNotThrow(() => loadExamCatalogue(JSON.stringify(short)));
  assert.doesNotThrow(() => loadExamCatalogue(JSON.stringify(badKey)));
});

test('the full archive is identical to a plain JSON.parse of the block', () => {
  // The loader validates but must not transform: a paper rendered from `full` must be exactly the
  // shipped data, or transcript rendering would differ from what the archive records.
  assert.equal(JSON.stringify(full), JSON.stringify(app.expandExamPayload(JSON.parse(examRaw))));
});

test('the exam list does not parse whole records until a paper is opened', () => {
  // The structural guarantee behind the speed-up: inside the exam controller, the record loader is
  // only reachable from the detail path. If someone calls ensureExamRecords() from renderExams, the
  // list silently pays 16 MB again and every other test here still passes.
  const start = appSource.indexOf('async function renderExams(container)');
  const end = appSource.indexOf('renderDetail: renderExamDetail', start);
  assert.ok(start >= 0 && end > start, 'the exam controller must be locatable');
  const controller = appSource.slice(start, end);
  const listBody = controller.slice(0, controller.indexOf('async function renderExamDetail'));
  assert.doesNotMatch(listBody, /ensureExamRecords|loadExamArchive/,
    'nothing before the detail view may load whole records');
  assert.match(listBody, /ensureExamCatalogue/, 'the list must render from the catalogue');
  assert.match(controller.slice(controller.indexOf('async function renderExamDetail')), /ensureExamRecords/,
    'the detail view must be the thing that loads whole records');
});

test('the shipped catalogue block agrees with the archive block it summarises', () => {
  // The page ships two blocks. If they drift — a rebuild of one and not the other, a field added to
  // one — the list shows papers whose detail page then fails or disagrees. Comparing them here is
  // cheap (the catalogue is small) and is the only thing that binds the two documents together.
  assert.deepEqual(JSON.parse(catalogueRaw), app.expandExamPayload(JSON.parse(examRaw)).map(record => {
    const head = {};
    for (const [key, value] of Object.entries(record)) {
      if (key !== 'markdown' && key !== 'answerKey') head[key] = value;
    }
    return head;
  }), 'the exam-catalogue block must be exactly the exam-data records minus the heavy fields');
});

test('the catalogue block is small enough to be worth a second parse', () => {
  // 113 KB against 10.8 MB, measured. A regression that accidentally ships transcripts in the
  // catalogue would still pass every correctness test above; this is what catches it.
  const bytes = Buffer.byteLength(catalogueRaw);
  const fullBytes = Buffer.byteLength(examRaw);
  assert.ok(bytes < 200_000, `the catalogue block must stay small, saw ${bytes} bytes`);
  assert.ok(bytes * 40 < fullBytes, `the catalogue must stay far smaller than the archive, saw ${bytes} vs ${fullBytes}`);
  assert.doesNotMatch(catalogueRaw, /"markdown"/, 'the catalogue block must not carry transcripts');
  assert.doesNotMatch(catalogueRaw, /"answerKey"/, 'the catalogue block must not carry answer keys');
});

test('a browser fixture that plants exam text must plant it in the block the view reads', () => {
  // The browser suites rewrite one record in a served copy and then assert the payload appears as
  // text. That only proves something if the payload reaches the surface being checked: the card and
  // the province select are built from the catalogue, and only an opened paper reads the archive.
  // When the catalogue was introduced, tests/browser-exam-hostile.cjs kept planting its unitLabel
  // and province payload in #exam-data alone, so those assertions tested nothing and firefox/webkit
  // shard 5 went red on 'the hostile unit label is shown as text' (run 48246036816). A browser suite
  // cannot run in this environment, so the invariant is pinned by reading the suite's source: every
  // exam suite that rewrites #exam-data must also rewrite #exam-catalogue, unless it only touches
  // fields the catalogue does not carry.
  const suite = readFileSync(new URL('./browser-exam-hostile.cjs', import.meta.url), 'utf8');
  assert.match(suite, /<script id="exam-data" type="application\/json">/, 'the archive block is still rewritten');
  assert.match(suite, /<script id="exam-catalogue" type="application\/json">/,
    'the same fixture must rewrite the catalogue block, or its card and province assertions are vacuous');
  // The two mutations must agree, or the served page is not a page the build could produce.
  for (const field of ['unitLabel', 'province', 'quality', 'answers', 'note']) {
    const assignments = suite.match(new RegExp(`\\.${field} = `, 'g')) || [];
    assert.ok(assignments.length >= 2,
      `${field} must be mutated on both the archive and catalogue records, saw ${assignments.length} assignment(s)`);
  }
  // And the suite must keep a positive assertion that the payload is shown, not only that no
  // payload executed: an inertness-only check passes when the payload never arrives at all.
  assert.match(suite, /shown as text/, 'the fixture must assert the payload renders as text');

  // Second case, same class: a suite that corrupts a record to force the loader's error panel must
  // corrupt the block the list parses, or the list renders happily and the error never appears.
  // tests/browser-sec01-exam-error-hostile.cjs timed out on `.exam-warning[role="alert"]` on every
  // engine when it still mutated only #exam-data (run 48253494568).
  const errorSuite = readFileSync(new URL('./browser-sec01-exam-error-hostile.cjs', import.meta.url), 'utf8');
  assert.match(errorSuite, /id="exam-catalogue"/,
    'the error-panel fixture must corrupt the catalogue block, which is what the list parses');
  assert.match(errorSuite, /\.exam-warning\[role="alert"\]/, 'and it must still wait for the error panel');
});
