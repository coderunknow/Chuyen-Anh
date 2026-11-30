#!/usr/bin/env node
// Independent grading sweep (round 10): the app's own parser, the app's own
// grader and the app's real answer-key source must agree on EVERY scorable key
// in the archive, not just the curated subset that verify_curated_keys.mjs
// self-grades. Round 11: the key source is the learner's (examAnswerKeysFor) —
// the embedded key array when positionally aligned, otherwise markdown
// extraction for the whole paper:
//
//   1. every candidate of every scorable key grades `correct` with
//      `earnedCredit === 1`;
//   2. every multiple-choice option that is NOT a candidate grades anything
//      but `correct` (a distractor that grades correct means the grader, the
//      parser or the key disagree — an auto-earnable wrong answer);
//   3. every scorable key carries at least one candidate.
//
// Exit 0 + summary JSON on stdout when the sweep is clean; exit 1 with the
// failure list otherwise. Read-only.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';

export async function gradingSweep(html) {
  const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
  const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);
  const examData = JSON.parse(html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  const failures = [];
  let papers = 0, scorableKeys = 0, gradedCandidates = 0, distractorChecks = 0, emptyCandidateKeys = 0;
  let embeddedAligned = 0, markdownExtracted = 0;
  for (const rec of examData) {
    papers += 1;
    const body = (rec.markdown || '').split(/^---\n[\s\S]*?\n---\n/m)[1] || rec.markdown || '';
    let questions;
    try {
      questions = app.parseExamQuestions(body, rec.id);
    } catch (error) {
      failures.push(`${rec.id}: parser threw: ${error.message}`);
      continue;
    }
    const qById = new Map(questions.map(q => [q.id, q]));
    // Learner parity (round 11): grade the keys the learner actually uses.
    // examAnswerKeysFor uses the embedded answerKey only when it is
    // positionally aligned with the parsed questions; otherwise it extracts
    // keys from the paper markdown for the whole paper.
    const aligned = Array.isArray(rec.answerKey) && rec.answerKey.length === questions.length
      && rec.answerKey.every((k, i) => k.questionId === questions[i]?.id);
    const learnerKeys = aligned
      ? rec.answerKey
      : app.extractExamAnswerKeys(rec.markdown, questions, rec);
    embeddedAligned += aligned ? 1 : 0;
    markdownExtracted += aligned ? 0 : 1;
    for (const key of learnerKeys) {
      if (key.exempt || key.scorable === false) continue;
      scorableKeys += 1;
      const question = qById.get(key.questionId);
      if (!question) { failures.push(`${rec.id}/${key.questionId}: scorable key without a parsed question`); continue; }
      const candidates = key.candidates || [];
      if (!candidates.length) {
        emptyCandidateKeys += 1;
        failures.push(`${rec.id}/${key.questionId}: scorable key with no candidates`);
        continue;
      }
      // Round-11 (CodeRabbit): choice items grade by option ID — a submitted
      // option LABEL is `ungraded`, so label-based submissions made the
      // distractor invariant vacuous. Submit IDs; `multiple` items grade only
      // array responses (the full candidate set for the candidate check,
      // single-element arrays for distractors).
      const isMulti = question.responseType === 'multiple';
      for (const candidate of candidates) {
        gradedCandidates += 1;
        const grade = app.gradeExamQuestion(question, isMulti ? [...candidates] : candidate, key);
        if (grade.result !== 'correct' || grade.earnedCredit !== 1) {
          failures.push(`${rec.id}/${key.questionId}: candidate ${JSON.stringify(String(candidate).slice(0, 40))} graded ${grade.result}/${grade.earnedCredit}`);
        }
      }
      if (question.options && question.options.length) {
        const candSet = new Set(candidates.map(c => String(c).trim()));
        for (const option of question.options) {
          if (candSet.has(option.id)) continue;
          distractorChecks += 1;
          const grade = app.gradeExamQuestion(question, isMulti ? [option.id] : option.id, key);
          if (grade.result === 'correct') {
            failures.push(`${rec.id}/${key.questionId}: distractor ${option.id} (label ${option.label}) ${JSON.stringify(String(option.text).slice(0, 30))} graded correct`);
          }
        }
      }
    }
  }
  return { papers, keySource: { embeddedAlignedPapers: embeddedAligned, markdownExtractedPapers: markdownExtracted }, scorableKeys, gradedCandidates, distractorChecks, emptyCandidateKeys, failureCount: failures.length, failures: failures.slice(0, 40) };
}

async function main() {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const report = await gradingSweep(html);
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.failureCount ? 1 : 0;
}

if (process.argv[1] && (() => {
  try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; }
})()) {
  await main();
}
