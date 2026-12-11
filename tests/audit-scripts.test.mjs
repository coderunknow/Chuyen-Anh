// Round-10 (PR #88 final audit) regressions for the two independent audit
// scripts. F-01: the exam audit must treat a partial/missing/malformed hash
// set as a defect (the production builder requires BOTH hashes). F-02: the
// vocabulary audit must keep word/meaning as structured pairs (the parser
// supports escaped `|` inside meanings), never an ambiguous compound string.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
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
// both questions keyed by default so the verdict isolates the hash scenario.
// Round-11 (CodeRabbit): the audit now models the learner's key source, so the
// fixture papers (answerKey: [] is never positionally aligned) get their keys
// from an injected extractor — exactly what the app does for such a paper.
const DEFAULT_EXTRACT = () => [
  { questionId: 'q1', candidates: ['a'], scorable: true },
  { questionId: 'q2', candidates: ['b'], scorable: true }
];
function audit(papers, curated = [E1, E2]) {
  return auditExamData({ examData: examDataOf(papers), curated, parseExamQuestions: parserFor(new Map([['2024/test/so', QUESTIONS]])), extractExamAnswerKeys: DEFAULT_EXTRACT });
}
// Same, but with an explicit extractor: the learner-faithful key-source tests.
function auditWithExtractor(papers, curated, extract) {
  return auditExamData({ examData: examDataOf(papers), curated, parseExamQuestions: parserFor(new Map([['2024/test/so', QUESTIONS]])), extractExamAnswerKeys: extract });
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
    parseExamQuestions: parserFor(new Map([['2024/test/so', QUESTIONS]])),
    extractExamAnswerKeys: DEFAULT_EXTRACT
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

// Round-11 (CodeRabbit): the audit graded questions through a curated-manifest
// fallback the learner path does not have. The app (`examAnswerKeysFor`) uses
// the embedded answerKey only when it is positionally aligned; otherwise it
// extracts keys from the paper markdown for the WHOLE paper. A curated entry
// is never a learner key source (the app never reads the manifest), so it
// cannot rescue a question the learner cannot grade.
test('F-01: the audit models the learner key source (embedded only when aligned, else markdown extraction)', () => {
  // A misaligned embedded array (1 of 2 questions) — the learner extracts.
  const report = auditWithExtractor(
    [{ answerKey: [{ questionId: 'q1', candidates: ['a'], scorable: true }] }],
    [E1, E2],
    () => [{ questionId: 'q1', candidates: ['a'], scorable: true }, { questionId: 'q2', candidates: ['b'], scorable: true }]
  );
  assert.equal(report.keySource.markdownExtractedPapers, 1);
  assert.equal(report.keySource.embeddedAlignedPapers, 0);
  assert.equal(report.scorable, 2, 'extraction keys grade the paper, not the embedded remainder');
  assert.equal(report.noKey, 0);
  assert.equal(report.verdictOk, true);
});

test('F-01: an aligned embedded key array is used as-is and the extractor is never consulted', () => {
  const report = auditWithExtractor(
    [{ answerKey: [{ questionId: 'q1', candidates: ['a'], scorable: true }, { questionId: 'q2', candidates: ['b'], scorable: true }] }],
    [],
    () => { throw new Error('the extractor must not run for a positionally aligned paper'); }
  );
  assert.equal(report.keySource.embeddedAlignedPapers, 1);
  assert.equal(report.keySource.markdownExtractedPapers, 0);
  assert.equal(report.scorable, 2);
  assert.equal(report.noKey, 0);
  assert.equal(report.verdictOk, true);
});

test('F-01: a paper the extractor cannot key counts as noKey and fails the verdict', () => {
  const report = auditWithExtractor(
    [{ answerKey: [{ questionId: 'q1', candidates: ['a'], scorable: true }] }],
    [],
    () => []
  );
  assert.equal(report.noKey, 2);
  assert.equal(report.verdictOk, false, 'questions the learner cannot grade must fail the verdict');
});

test('F-01: a curated manifest entry cannot rescue a question the learner cannot grade', () => {
  // Curated entries carry complete, matching hashes — yet the app never reads
  // the manifest, so they must not change the learner-side classification.
  const report = auditWithExtractor(
    [{ answerKey: [{ questionId: 'q1', candidates: ['a'], scorable: true }] }],
    [E1, E2],
    () => []
  );
  assert.equal(report.noKey, 2, 'the curated manifest is not a learner key source');
  assert.equal(report.curatedHashChecked, 2, 'hash verification still covers the curated entries');
  assert.equal(report.verdictOk, false);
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
  assert.equal(report.keySource.embeddedAlignedPapers, 106, 'every shipped paper keeps its embedded key array positionally aligned');
  assert.equal(report.keySource.markdownExtractedPapers, 0);
  assert.equal(report.noKey, 0, 'the learner can grade every parsed question through its real key source');
});

// Round-11 (CodeRabbit): the CRLF mutant selects the CRLF tests, but the clean
// baseline only ran the `module lookup isolated` pattern — a pre-existing CRLF
// failure would have been misreported as a mutant kill. The harness must
// baseline the CRLF pattern with the same environment BEFORE applying mutants.
test('F-01: the mutation harness baselines the CRLF tests before applying the CRLF mutant', async () => {
  const src = await readFile(new URL('../scripts/mutation_audit_scripts.mjs', import.meta.url), 'utf8');
  const baselineIdx = src.indexOf("runTest(WIS_TEST_FILE, 'CRLF'");
  assert.notEqual(baselineIdx, -1, 'the harness must run a clean CRLF-pattern baseline');
  const baselineGuard = src.indexOf('CRLF fallback regressions pass', baselineIdx);
  assert.notEqual(baselineGuard, -1, 'the CRLF baseline outcome must be logged');
  const exit2Idx = src.indexOf("process.exit(2)", baselineIdx);
  assert.notEqual(exit2Idx, -1, 'a failing CRLF baseline must abort the mutation run with exit 2');
  const mutantLoopIdx = src.indexOf('for (const mutant of WIS_MUTANTS)');
  assert.ok(baselineIdx < mutantLoopIdx, 'the CRLF baseline must run BEFORE the mutants are applied');
  assert.ok(exit2Idx < mutantLoopIdx, 'the abort must happen before any mutant is applied');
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

// ---------------------------------------------------------------- R11-5: sweep submission shape
// Round-11 (CodeRabbit, verified against the real grader): grading a choice
// item by its option LABEL returns `ungraded` — the app grades by option ID
// (`normalization: 'choice-id'`). The sweep previously built its skip set from
// labels and submitted labels, so every "distractor" was ungraded and the
// distractor invariant passed vacuously. The sweep must submit option IDs
// (arrays for `multiple` items) so the invariant is genuinely exercised.
const CHOICE_QUESTION = { id: 'q1', responseType: 'choice', options: [{ id: 'choice-A', label: 'A', text: 'a' }, { id: 'choice-B', label: 'B', text: 'b' }] };
// The sweep imports the app from a data: URL (ESM), so the stub must EXPORT
// the three functions the sweep calls. objSrc is an object-literal SOURCE string.
const stubHtml = (objSrc, candidates = '["choice-A"]') => `<!doctype html><script type="module" id="app-script">
const app = ${objSrc};
export const parseExamQuestions = app.parseExamQuestions;
export const gradeExamQuestion = app.gradeExamQuestion;
export const extractExamAnswerKeys = app.extractExamAnswerKeys;
</script><script id="exam-data" type="application/json">[{"id":"p/so","markdown":"---\\nq\\n---\\nbody","answerKey":[{"questionId":"q1","candidates":${candidates},"scorable":true,"normalization":"choice-id"}]}]</script>`;
async function runSweep(objSrc, candidates) {
  const { gradingSweep } = await import('../scripts/independent_grading_sweep.mjs');
  return gradingSweep(stubHtml(objSrc, candidates));
}

test('R11-5: the sweep submits option IDs — a correct grader passes with exactly one real distractor check', async () => {
  const report = await runSweep(`{
    parseExamQuestions: () => [JSON.parse(JSON.stringify(${JSON.stringify(CHOICE_QUESTION)}))],
    gradeExamQuestion: (question, response) => {
      if (response === 'choice-A') return { result: 'correct', earnedCredit: 1 };
      if (typeof response === 'string' && response.length === 1) return { result: 'correct', earnedCredit: 1 }; // label trap: a label-submitting sweep would credit 'B'
      return { result: 'incorrect', earnedCredit: 0 };
    },
    extractExamAnswerKeys: () => { throw new Error('aligned embedded keys are used'); }
  }`);
  assert.equal(report.failureCount, 0, report.failures.join('; '));
  assert.equal(report.distractorChecks, 1, 'only the non-candidate option is a distractor (the candidate option must be skipped by ID)');
  assert.equal(report.gradedCandidates, 1);
});

test('R11-5: a grader that credits a wrong option ID is caught by the sweep', async () => {
  const report = await runSweep(`{
    parseExamQuestions: () => [JSON.parse(JSON.stringify(${JSON.stringify(CHOICE_QUESTION)}))],
    gradeExamQuestion: () => ({ result: 'correct', earnedCredit: 1 }), // credits EVERYTHING (the defect class the invariant guards)
    extractExamAnswerKeys: () => { throw new Error('aligned embedded keys are used'); }
  }`);
  assert.equal(report.failureCount, 1);
  assert.match(report.failures[0], /choice-B/);
});

test('R11-5: multiple-response items submit the full candidate set and single-element distractor arrays', async () => {
  const report = await runSweep(`{
    parseExamQuestions: () => [{ id: 'q1', responseType: 'multiple', options: [{ id: 'choice-A', label: 'A', text: 'a' }, { id: 'choice-B', label: 'B', text: 'b' }, { id: 'choice-C', label: 'C', text: 'c' }] }],
    gradeExamQuestion: (question, response, key) => {
      if (Array.isArray(response) && response.length === key.candidates.length && key.candidates.every(c => response.includes(c))) return { result: 'correct', earnedCredit: 1 };
      return { result: 'incorrect', earnedCredit: 0 };
    },
    extractExamAnswerKeys: () => { throw new Error('aligned embedded keys are used'); }
  }`, '["choice-A","choice-B"]');
  assert.equal(report.failureCount, 0, report.failures.join('; '));
  assert.equal(report.gradedCandidates, 2, 'each candidate of the full set is graded through the set submission');
  assert.equal(report.distractorChecks, 1, 'only choice-C is a distractor');
});

// Round-11 (CodeRabbit): the harness's mutation targets are resolved against
// the repository root (join(REPO, ...)) so the harness mutates THIS checkout
// even when it is started from another directory — the sweep target must
// follow the same rule instead of silently depending on the caller's cwd.
test('R11-7: the harness resolves every mutation target against the repository root', async () => {
  const src = await readFile(new URL('../scripts/mutation_audit_scripts.mjs', import.meta.url), 'utf8');
  assert.match(src, /const SWEEP_FILE = join\(REPO, 'scripts', 'independent_grading_sweep\.mjs'\);/,
    'the sweep target must be repository-rooted like the other targets');
  assert.doesNotMatch(src, /const SWEEP_FILE = 'scripts\//,
    'a cwd-relative target mutates a different checkout (or ENOENTs) when the harness runs outside the root');
});

test('mutation harness isolates the fallback baseline from runner-global yaml installs', async () => {
  const src = await readFile(new URL('../scripts/mutation_audit_scripts.mjs', import.meta.url), 'utf8');
  assert.match(src, /const cleanHome = join\(tmpdir\(\), `mutation-audit-clean-/,
    'fallback controls need a fresh empty HOME rather than the hosted runner home');
  assert.match(src, /const CLEAN_ENV = \{ \.\.\.process\.env, HOME: cleanHome \};/,
    'mutation baselines must use the isolated home directory');
  assert.match(src, /delete CLEAN_ENV\.NODE_PATH;/,
    'an inherited NODE_PATH would load the parser and invalidate the fallback-only comparison');
  assert.match(src, /const FALLBACK_ENV = \{[\s\S]*?CI: 'false'[\s\S]*?--no-global-search-paths/,
    'the CRLF fallback pair must hide Node global paths and disable the parsed-mode CI guard');
  assert.match(src, /runTest\(WIS_TEST_FILE, 'CRLF', FALLBACK_ENV\)/,
    'the clean CRLF baseline must use the exact same parser-free environment as the mutant');
});
