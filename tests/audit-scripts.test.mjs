// Round-10 (PR #88 final audit) regressions for the two independent audit
// scripts. F-01: the exam audit must treat a partial/missing/malformed hash
// set as a defect (the production builder requires BOTH hashes). F-02: the
// vocabulary audit must keep word/meaning as structured pairs (the parser
// supports escaped `|` inside meanings), never an ambiguous compound string.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { auditExamData, sha, canonicalOptions } from '../scripts/independent_exam_audit.mjs';
import { auditVocabularyDeep } from '../scripts/independent_vocab_deep_audit.mjs';

// ---------------------------------------------------------------- F-01 fixtures
const QUESTIONS = [
  { id: 'q1', prompt: 'Từ "run" nghĩa là gì?', options: [{ id: 'a', label: 'A', text: 'chạy' }, { id: 'b', label: 'B', text: 'đi bộ' }] },
  { id: 'q2', prompt: 'Từ "walk" nghĩa là gì?', options: [{ id: 'a', label: 'A', text: 'đi bộ' }, { id: 'b', label: 'B', text: 'nhảy' }] }
];
const PAPER = { id: '2024/test/so', markdown: '---\nfront-matter\n---\nbody', answerKey: [] };
const examDataOf = (papers) => papers.map(p => ({ ...PAPER, ...p }));
const parserFor = (byPaper) => (body, recordId) => byPaper.get(recordId) || [];
const completeEntry = (qid, prompt, options) => ({
  examId: '2024/test/so', questionId: qid,
  promptSha256: sha(prompt), optionsSha256: sha(canonicalOptions({ options }))
});
const [q1, q2] = QUESTIONS;
const E1 = completeEntry('q1', q1.prompt, q1.options);
const E2 = completeEntry('q2', q2.prompt, q2.options);
// both questions keyed by default so the verdict isolates the hash scenario
function audit(papers, curated = [E1, E2]) {
  return auditExamData({ examData: examDataOf(papers), curated, parseExamQuestions: parserFor(new Map([['2024/test/so', QUESTIONS]])) });
}

test('F-01 control: complete matching hashes pass the audit', () => {
  const report = audit([{}]);
  assert.equal(report.verdictOk, true);
  assert.equal(report.curatedHashChecked, 2, 'both complete entries count as hash-checked');
  assert.equal(report.curatedHashIncomplete, 0);
  assert.equal(report.curatedHashMismatches, 0);
});

test('F-01: a missing promptSha256 fails even with a valid optionsSha256', () => {
  const report = audit([{}], [E2, { examId: '2024/test/so', questionId: 'q1', optionsSha256: E1.optionsSha256 }]);
  assert.equal(report.verdictOk, false);
  assert.equal(report.curatedHashChecked, 1, 'only the complete E2 counts; the incomplete entry must never count as hash-checked');
  assert.equal(report.curatedHashIncomplete, 1);
  assert.ok(report.hashMismatchSample.some(s => s.includes('promptSha256 missing or malformed')), report.hashMismatchSample);
});

test('F-01: a missing optionsSha256 fails even with a valid promptSha256', () => {
  const report = audit([{}], [E2, { examId: '2024/test/so', questionId: 'q1', promptSha256: E1.promptSha256 }]);
  assert.equal(report.verdictOk, false);
  assert.equal(report.curatedHashChecked, 1, 'only the complete E2 counts');
  assert.equal(report.curatedHashIncomplete, 1);
  assert.ok(report.hashMismatchSample.some(s => s.includes('optionsSha256 missing or malformed')), report.hashMismatchSample);
});

test('F-01: both hashes missing fails; null, empty and malformed shapes count as missing too', () => {
  const report = audit([{}], [E2, { examId: '2024/test/so', questionId: 'q1' }]);
  assert.equal(report.verdictOk, false);
  assert.equal(report.curatedHashIncomplete, 1);
  assert.equal(report.hashMismatchSample.filter(s => s.includes('missing or malformed')).length, 2);
  for (const bad of [null, '', 'not-a-hash', 12345]) {
    const r = audit([{}], [E2, { examId: '2024/test/so', questionId: 'q1', promptSha256: bad, optionsSha256: E1.optionsSha256 }]);
    assert.equal(r.verdictOk, false, `a ${JSON.stringify(bad)} promptSha256 must fail`);
    assert.equal(r.curatedHashChecked, 1, 'only the complete E2 counts');
    assert.equal(r.curatedHashIncomplete, 1, `a ${JSON.stringify(bad)} promptSha256 must count as INCOMPLETE, not as a mismatch`);
  }
});

test('F-01: an incorrect prompt hash fails (well-formed but wrong)', () => {
  const wrong = sha('different prompt');
  const report = audit([{}], [E2, { examId: '2024/test/so', questionId: 'q1', promptSha256: wrong, optionsSha256: E1.optionsSha256 }]);
  assert.equal(report.verdictOk, false);
  assert.equal(report.curatedHashChecked, 1, 'only the complete E2 counts');
  assert.equal(report.curatedHashIncomplete, 0, 'a well-formed wrong hash is a mismatch, not an incomplete entry');
  assert.ok(report.hashMismatchSample.some(s => s.endsWith('promptSha256')), report.hashMismatchSample);
});

test('F-01: an incorrect options hash fails', () => {
  const wrong = sha(canonicalOptions({ options: [{ id: 'a', label: 'A', text: 'tampered' }] }));
  const report = audit([{}], [E2, { examId: '2024/test/so', questionId: 'q1', promptSha256: E1.promptSha256, optionsSha256: wrong }]);
  assert.equal(report.verdictOk, false);
  assert.equal(report.curatedHashChecked, 1, 'only the complete E2 counts');
  assert.ok(report.hashMismatchSample.some(s => s.endsWith('optionsSha256')), report.hashMismatchSample);
});

test('F-01: an unrelated valid entry cannot conceal an incomplete one', () => {
  const report = audit([{}], [E2, { examId: '2024/test/so', questionId: 'q1', promptSha256: E1.promptSha256 }]);
  assert.equal(report.verdictOk, false, 'the incomplete entry must fail the whole verdict');
  assert.equal(report.curatedHashChecked, 1, 'the legitimate entry still passes individually');
  assert.equal(report.curatedHashIncomplete, 1);
});

test('F-01: orphan and unparseable-question checks are preserved', () => {
  const report = auditExamData({
    examData: examDataOf([{}]),
    curated: [E1, E2, { examId: '2024/ghost/so', questionId: 'q1', promptSha256: E1.promptSha256, optionsSha256: E1.optionsSha256 }],
    parseExamQuestions: parserFor(new Map([['2024/test/so', QUESTIONS]]))
  });
  assert.equal(report.curatedOrphanExamIds, 1);
  assert.equal(report.verdictOk, false);
});

// Round-10: the builder and verify_curated_keys reject duplicate (examId,
// questionId) entries; the independent audit must mirror that instead of
// silently letting the last entry win.
test('F-01: a duplicate curated (examId, questionId) entry fails the verdict and is counted', () => {
  const duplicate = { ...E1 };
  const report = audit([{}], [E1, duplicate, E2]);
  assert.equal(report.verdictOk, false, 'a duplicate curated key must fail the verdict');
  assert.equal(report.curatedDuplicateKeys, 1);
  assert.deepEqual(report.curatedDuplicateSample, ['2024/test/so/q1']);
  assert.equal(report.curatedHashChecked, 2, 'the duplicate must not be hash-checked twice');
});

test('F-01 real-data smoke: the shipped archive passes the tightened audit', async () => {
  const result = await new Promise((resolve) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../scripts/independent_exam_audit.mjs', import.meta.url))], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.on('data', c => { stdout += c; });
    child.on('exit', (code) => resolve({ code, stdout }));
  });
  const report = JSON.parse(result.stdout);
  assert.equal(result.code, 0);
  assert.equal(report.verdictOk, true);
  assert.equal(report.curatedHashIncomplete, 0, 'every shipped curated entry carries BOTH well-formed hashes');
  assert.equal(report.curatedHashMismatches, 0);
  assert.ok(report.curatedHashChecked > 0);
});

// ---------------------------------------------------------------- F-02 fixtures
// Every level needs >= 60 distinct (word, meaning) pairs or the pool-size
// defect fires, so the fixtures generate 60 base rows and vary the meanings.
const rowAt = (i, meaning, word = `*word${i}`) => ({
  id: 1000 + i, word, meaning,
  senses: [{ senseId: `s${i}`, cefr: 'B1', evidence: 'source_supported', meaning, sources: [] }]
});
const sixty = (meaningFn) => Array.from({ length: 60 }, (_, i) => rowAt(i, meaningFn(i)));

test('F-02: meanings containing one escaped pipe are counted completely', () => {
  // all 60 meanings share the prefix "nghĩa" and differ only AFTER the pipe,
  // so the old split('|') collapsed them to one "distinct meaning" and
  // false-flagged distractor-meanings-too-few; complete meanings do not.
  const report = auditVocabularyDeep(sixty(i => `nghĩa\\|${i}`), []);
  assert.equal(report.defects.filter(d => d.kind === 'distractor-meanings-too-few').length, 0, report.defects);
  assert.equal(report.defects.filter(d => d.kind === 'distractor-pool-too-small').length, 0, report.defects);
});

test('F-02: meanings containing multiple escaped pipes keep every segment', () => {
  const report = auditVocabularyDeep(sixty(i => `a\\|b\\|c\\|${i}`), []);
  assert.equal(report.defects.filter(d => d.kind === 'distractor-meanings-too-few').length, 0, report.defects);
});

test('F-02: multiple distinct meanings sharing the same prefix stay distinct', () => {
  const report = auditVocabularyDeep(sixty(i => `nghĩa\\|${i % 4}`), []);
  // 60 pairs collapse to 4 distinct complete meanings: >= 4, so no defect —
  // and exactly 4, which the old first-segment split would have merged to 1.
  assert.equal(report.defects.filter(d => d.kind === 'distractor-meanings-too-few').length, 0, report.defects);
});

test('F-02: duplicate complete meanings collapse once (pair counting unchanged)', () => {
  const rows = sixty(i => `nghĩa\\|${i % 4}`).concat([rowAt(100, 'nghĩa\\|0'), rowAt(101, 'nghĩa\\|0', '*word100b')]);
  const report = auditVocabularyDeep(rows, []);
  assert.equal(report.defects.filter(d => d.kind === 'distractor-meanings-too-few').length, 0, report.defects);
  assert.equal(report.defects.filter(d => d.kind === 'distractor-pool-too-small').length, 0,
    '60 distinct pairs plus two exact duplicates still means 60 distinct pairs');
});

test('F-02: distinct words sharing one identical meaning do not collide words', () => {
  const rows = sixty(i => `nghĩa\\|${i}`).map((r, i) => i < 5 ? { ...r, meaning: 'same gloss' } : r);
  const report = auditVocabularyDeep(rows, []);
  assert.equal(report.defects.filter(d => d.kind === 'level-word-duplicates').length, 0, report.defects);
  assert.equal(report.defects.filter(d => d.kind === 'distractor-meanings-too-few').length, 0, report.defects);
});

test('F-02: real word duplicates are still detected (control for the structured rewrite)', () => {
  const rows = sixty(i => `nghĩa\\|${i}`).concat([rowAt(200, 'nghĩa\\|khác'), rowAt(201, 'nghĩa\\|khác-hơn', '*word200')]);
  const report = auditVocabularyDeep(rows, []);
  assert.ok(report.defects.some(d => d.kind === 'level-word-duplicates' && d.detail.startsWith('B1: 1 word forms')),
    'one word with two distinct meanings must still be flagged');
});

test('F-02 real-data smoke: the shipped vocabulary and phrase bank stay clean', async () => {
  const result = await new Promise((resolve) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../scripts/independent_vocab_deep_audit.mjs', import.meta.url))], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.on('data', c => { stdout += c; });
    child.on('exit', (code) => resolve({ code, stdout }));
  });
  const report = JSON.parse(result.stdout);
  assert.equal(result.code, 0);
  assert.equal(report.defectCount, 0);
  assert.equal(report.senses, 8928);
  assert.equal(report.rows, 8852);
});
