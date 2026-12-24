// PR #121 review threads on the mock path (T-01 submit/persist, T-02 listening transcript,
// T-03 corrections per source paper). Each test names the defect it guards, and the mutation
// notes say which production line must be reverted for the test to fail.
//
//   T-01  a submitted mock must reach createExamResultRecord with a valid contentSha256, persist,
//         survive export and import, and never reuse a paper key for different material.
//   T-02  every listening item in a mock must carry its own source transcript.
//   T-03  a learner correction made on a source paper must be honoured inside a mock built from it.

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = rel => pathToFileURL(path.join(here, '..', 'src', 'app', rel)).href;

const { sha256Hex } = await import(src('core/sha256.js'));
const MOCK = await import(src('exam/mock-screen.js'));
const { composeMock } = await import(src('exam/mock-composition.js'));
const { getExamProfile } = await import(src('exam/profiles.js'));
const RUBRIC = await import(src('exam/rubric-grading.js'));
const CORR = await import(src('exam/corrections.js'));
const ANSWER_KEYS = await import(src('exam/answer-keys.js'));
const ARCHIVE = await import(src('exam/archive.js'));

const PROFILE = getExamProfile('chuyen-anh-grade10');
const HEX = c => c.repeat(64);

/* ------------------------------------------------------------------ T-01: SHA-256 */

test('sha256Hex matches node:crypto on fixed vectors, including the padding boundaries', () => {
  const samples = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(63), 'a'.repeat(64),
    'a'.repeat(119), 'a'.repeat(120), 'Chuyên Anh — tiếng Việt ✓', 'x'.repeat(10000)];
  for (const text of samples) {
    const expected = createHash('sha256').update(text, 'utf8').digest('hex');
    assert.equal(sha256Hex(text), expected, `length ${text.length}`);
  }
  assert.equal(sha256Hex(undefined), createHash('sha256').update('', 'utf8').digest('hex'));
});

/* ------------------------------------------------------------------ fixtures */

function question(id) {
  return {
    id, number: 1, section: 'LEXICO', prompt: `prompt ${id}`, instruction: '', responseType: 'choice',
    options: ['A', 'B', 'C', 'D'].map(letter => ({ id: `choice-${letter}`, label: letter, text: `option ${letter}` })),
    sourceLine: 1, flags: [], extractionStatus: 'parsed',
  };
}

function pool(recordId, questions, { sha = HEX('a'), candidates = ['choice-A'] } = {}) {
  const keys = Object.create(null);
  for (const item of questions) {
    keys[item.id] = { questionId: item.id, scorable: true, candidates, verificationStatus: 'curated_verified', sources: [], limitations: [] };
  }
  return {
    recordId, contentSha256: sha, markdown: '', source: `https://example.test/${recordId}`,
    quality: 'curated-domain-verified', answers: 'curated', year: 2024, province: 'Hà Nội', unitLabel: 'Trường chuyên',
    questions, keys,
  };
}

function composedFor(pools, seed = 1) {
  return composeMock({ mode: 'random-across-papers', seed, profile: PROFILE, params: { count: 2 }, pools });
}

/* ------------------------------------------------------------------ T-01: identity */

test('T-01 a mock record carries a 64-hex identity derived from its sources, and it is deterministic', () => {
  const pools = [pool('2024/a/x', [question('q-1'), question('q-2')])];
  const composed = composedFor(pools);
  const first = MOCK.mockPracticeRecord(composed, pools);
  const second = MOCK.mockPracticeRecord(composed, pools);
  assert.match(first.contentSha256, /^[a-f0-9]{64}$/, 'the import validator accepts only this shape');
  assert.equal(first.contentSha256, second.contentSha256, 'the same mock always has the same identity');
});

test('T-01 the identity changes when a source paper hash, a key or the profile changes', () => {
  const base = [pool('2024/a/x', [question('q-1'), question('q-2')])];
  const composed = composedFor(base);
  const id = MOCK.mockPracticeRecord(composed, base).contentSha256;

  const otherPaper = [pool('2024/a/x', [question('q-1'), question('q-2')], { sha: HEX('b') })];
  assert.notEqual(MOCK.mockPracticeRecord(composed, otherPaper).contentSha256, id, 'a different source paper');

  const otherKey = [pool('2024/a/x', [question('q-1'), question('q-2')], { candidates: ['choice-B'] })];
  assert.notEqual(MOCK.mockPracticeRecord(composed, otherKey).contentSha256, id, 'a different key');

  const otherProfile = { ...composed, profileId: 'some-other-profile' };
  assert.notEqual(MOCK.mockPracticeRecord(otherProfile, base).contentSha256, id, 'a different profile');
  assert.notEqual(MOCK.mockIdOf(otherProfile), MOCK.mockIdOf(composed), 'the profile is part of the session id too');
});

test('T-01 a source paper without a valid hash yields no identity, so no result is invented', () => {
  const pools = [pool('2024/a/x', [question('q-1'), question('q-2')], { sha: 'not-a-hash' })];
  const composed = composedFor(pools);
  assert.equal(MOCK.mockPracticeRecord(composed, pools).contentSha256, '');
});

/* ------------------------------------------------------------------ T-01: submit, persist, reload */

test('T-01 submit -> create result -> export -> validate import succeeds for a mock', () => {
  const pools = [pool('2024/a/x', [question('q-1'), question('q-2')])];
  const composed = composedFor(pools);
  const record = MOCK.mockPracticeRecord(composed, pools);
  const resolution = MOCK.resolveMockItemsFrom(composed, pools);
  assert.ok(resolution, 'every composed item resolves');
  const session = {
    status: 'submitted', examId: record.id, questions: resolution.questions,
    responses: { [resolution.questions[0].id]: 'choice-A' }, startedAt: 1000, submittedAt: 2000, createdAt: 1000,
  };
  // Before the fix this threw 'Invalid submitted exam result.' and the result was never saved.
  const attempt = RUBRIC.createExamResultRecord(session, record, resolution.keys);
  assert.equal(attempt.paperKey, `${record.id}@${record.contentSha256}`);
  assert.ok(RUBRIC.EXAM_PAPER_KEY_RE.test(attempt.paperKey), 'the stored key is one the importer accepts');

  const history = RUBRIC.addExamResult(null, attempt);
  const payload = JSON.parse(CORR.exportExamResultHistory(history));
  const imported = CORR.validateExamResultHistory(payload);
  assert.equal(imported.ok, true, `re-import of the learner's own mock result: ${imported.reason || ''}`);
  assert.equal(payload.attempts.length, 1);
});

test('T-01 a record without contentSha256 is still refused by the result factory (guard kept)', () => {
  const session = { status: 'submitted', examId: 'x', questions: [], responses: {}, startedAt: 1, submittedAt: 2 };
  assert.throws(() => RUBRIC.createExamResultRecord(session, { id: 'x' }, []), /Invalid submitted exam result/);
});

/* ------------------------------------------------------------------ T-02: listening transcript per item */

function loadArchive() {
  const html = readFileSync(path.join(here, '..', 'index.html'), 'utf8');
  const raw = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(raw, 'the shipped app embeds the exam archive');
  return ARCHIVE.loadExamArchive(raw);
}

test('T-02 a listening item from a mixed mock keeps its own paper transcript', () => {
  const records = loadArchive();
  const pools = MOCK.buildMockPools({
    records,
    questionsFor: record => ANSWER_KEYS.parseExamQuestions(record.markdown, record.id),
    keysFor: (record, questions) => RUBRIC.extractExamAnswerKeys(record.markdown, questions, record),
  });
  let found = null;
  for (const p of pools) {
    const key = p.questions.find(q => (p.keys[q.id]?.stimulusFallback === 'listening_transcript_fallback')
      && p.keys[q.id]?.scorable !== false);
    if (key) { found = { pool: p, question: key }; break; }
  }
  assert.ok(found, 'the archive has at least one scorable listening item with a transcript fallback');
  const expected = ANSWER_KEYS.extractExamTranscript(records.find(r => r.id === found.pool.recordId).markdown);
  assert.ok(expected.length > 0, 'the source paper has a transcript');
  const composed = { items: [{ sourceRecordId: found.pool.recordId, sourceQuestionId: found.question.id }] };
  const resolved = MOCK.resolveMockItemsFrom(composed, pools);
  assert.equal(resolved.stimulus.transcripts.get(found.question.id), expected,
    'the mock shows this item its own transcript, not an empty one');
});

test('T-02 no scorable listening key exists in the archive without a transcript behind it (fail closed)', () => {
  const records = loadArchive();
  const offenders = [];
  for (const record of records) {
    const questions = ANSWER_KEYS.parseExamQuestions(record.markdown, record.id);
    const keys = RUBRIC.extractExamAnswerKeys(record.markdown, questions, record);
    const transcript = ANSWER_KEYS.extractExamTranscript(record.markdown);
    for (const key of keys) {
      if (key.stimulusFallback === 'listening_transcript_fallback' && key.scorable !== false && !transcript) {
        offenders.push(`${record.id}:${key.questionId}`);
      }
    }
  }
  assert.deepEqual(offenders, [], 'a scorable listening item must have its transcript');
});

/* ------------------------------------------------------------------ T-03: corrections per source paper */

test('T-03 a correction is matched to the paper the item came from, not to the mock id', () => {
  const mockId = 'mock:chuyen-anh-grade10:random-across-papers:1:1:-';
  const sourceId = '2024/a/x';
  const keys = [{ questionId: `${sourceId}-q1`, scorable: false, candidates: [], verificationStatus: 'source_transcription_unverified', sources: [], limitations: [] }];
  const owners = new Map([[`${sourceId}-q1`, sourceId]]);
  const correction = { examId: sourceId, questionId: `${sourceId}-q1`, candidates: ['choice-B'], note: 'fixed', replace: true };

  const honoured = RUBRIC.examApplyCorrections(keys, [correction], mockId, owners);
  assert.equal(honoured[0].scorable, true, 'the source paper correction restores the key inside the mock');
  assert.deepEqual(honoured[0].candidates, ['choice-B']);

  const ignoredWithoutOwner = RUBRIC.examApplyCorrections(keys, [correction], mockId, null);
  assert.equal(ignoredWithoutOwner[0].scorable, false, 'without the owner map the old behaviour (mock id) stays: ignored');
});

test('T-03 scoring a mock applies the source correction (the graded result uses it)', () => {
  const mockId = 'mock:chuyen-anh-grade10:random-across-papers:1:1:-';
  const sourceId = '2024/a/x';
  const q = { ...question(`${sourceId}-q1`) };
  const keys = [{ questionId: q.id, scorable: false, candidates: [], verificationStatus: 'source_transcription_unverified', sources: [], limitations: [] }];
  const owners = new Map([[q.id, sourceId]]);
  const correction = { examId: sourceId, questionId: q.id, candidates: ['choice-A'], note: 'fixed', replace: true };
  const session = { examId: mockId, questions: [q], responses: { [q.id]: 'choice-A' } };
  const withOwner = RUBRIC.scoreExamSession(session, keys, [correction], mockId, owners);
  assert.equal(withOwner.results[0].result, 'correct', 'a correct answer is graded once the source key is corrected');
  const withoutOwner = RUBRIC.scoreExamSession(session, keys, [correction], mockId, null);
  assert.notEqual(withoutOwner.results[0].result, 'correct', 'the mock id alone does not pick the correction up');
});

test('T-03 wiring: both correction call sites in the exam view pass the source-owner map, not the mock id alone', () => {
  // The unit tests above prove the utilities honour the owner map. This pins the view: the practice
  // screen (scorable keys) and the scoring path must both pass `owners` (or the stimulus owners).
  // Reverting either call to a mock-id-only call makes this fail (mutation evidence: scripts/mutate_pr121.sh).
  const view = readFileSync(path.join(here, '..', 'src', 'app', 'exam', 'exam-view.js'), 'utf8');
  const calls = [...view.matchAll(/examApplyCorrections\(([^;]*?)\)\s*(?:;|\n|,|\))/g)].map(match => match[1]);
  assert.ok(calls.length >= 2, `the view calls examApplyCorrections at least twice (found ${calls.length})`);
  for (const args of calls) {
    assert.match(args, /\bowners\b/, `a call passes the owner map: ${args}`);
  }
});

/* ------------------------------------------------------------------ T-06: one scorable population */

test('T-06 the default duration and the section split are sized from the same corrected population', async () => {
  const clockMod = await import(src('exam/exam-clock.js'));
  const questions = [
    { ...question('s1-q1'), section: 'READING' }, { ...question('s1-q2'), section: 'READING' },
    { ...question('s1-q3'), section: 'READING' }, { ...question('s2-q1'), section: 'WRITING' },
    { ...question('s2-q2'), section: 'WRITING' }, { ...question('s2-q3'), section: 'WRITING' },
  ];
  // Three scorable keys, and one keyless item that a learner correction restores: 4 scorable after
  // corrections. Before the fix the duration used the raw 3 while the split used the corrected 4.
  const rawKeys = [
    { questionId: 's1-q1', scorable: true, candidates: ['choice-A'], verificationStatus: 'curated_verified', sources: [], limitations: [] },
    { questionId: 's1-q2', scorable: true, candidates: ['choice-A'], verificationStatus: 'curated_verified', sources: [], limitations: [] },
    { questionId: 's2-q1', scorable: true, candidates: ['choice-A'], verificationStatus: 'curated_verified', sources: [], limitations: [] },
    { questionId: 's2-q2', scorable: false, candidates: [], verificationStatus: 'source_transcription_unverified', sources: [], limitations: [] },
  ];
  const correction = { examId: 'paper', questionId: 's2-q2', candidates: ['choice-A'], note: 'fixed', replace: true };
  const corrected = RUBRIC.examApplyCorrections(rawKeys, [correction], 'paper');
  const scorableCount = corrected.filter(k => k.scorable !== false).length;
  assert.equal(scorableCount, 4);
  const scorableIds = new Set(corrected.filter(k => k.scorable !== false).map(k => k.questionId));

  const minutes = clockMod.examAuthenticMinutes(scorableCount);
  const clock = { mode: 'countdown', durationSeconds: minutes * 60 };
  const budgets = clockMod.examSectionBudgets(clock, questions, scorableIds);
  const sum = budgets.reduce((acc, row) => acc + row.items, 0);
  assert.equal(sum, scorableCount, 'the section split counts the same items the duration was sized from');
  assert.equal(budgets.reduce((acc, row) => acc + row.seconds, 0), clock.durationSeconds, 'and the seconds add up to the duration');
});
