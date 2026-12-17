// Independent exam-data audit (fresh code): re-parses every paper with the
// production parser, recomputes coverage/exemption/confidence numbers, and
// re-derives every SHA-256 binding in the curated manifest against the
// re-parsed prompts and canonically joined options.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
import { examBlockText, parseExamBlock, verifyInternedRoundTrip } from './exams/exam_block.mjs';

export const sha = value => createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex');
export const canonicalOptions = q => (q?.options || []).map(o => `${o.id}:${o.label}:${o.text}`).join('|');
// Binding-scheme note (round 10): the production builder (build_answer_keys.mjs)
// serialises options with this same `id:label:text` + `|` join, and the audit must
// mirror it exactly — the hashes it verifies were produced with it. The join is not
// injective when an option TEXT itself contains `|` (two option arrays can serialise
// identically); the empirically probed real data admits no such rearrangement, and
// the binding targets accidental drift, not an adversary who can rewrite both the
// data and the manifest. Any scheme change belongs to the builder owner, together
// with a full rehash.

// The production builder (scripts/exams/build_answer_keys.mjs) requires BOTH
// hashes for every curated entry, so the audit must treat a partial, missing,
// null, empty or malformed hash set as a defect — never as a passing entry
// (round 10 / F-01: an entry with a valid promptSha256 but a lost
// optionsSha256 previously counted as hash-checked because `hasHash` used OR).
const HASH_SHAPE = /^[0-9a-f]{64}$/;
const isWellFormedHash = value => typeof value === 'string' && HASH_SHAPE.test(value);

export function auditExamData({ examData, curated, parseExamQuestions, extractExamAnswerKeys }) {
  if (typeof extractExamAnswerKeys !== 'function') {
    throw new Error('extractExamAnswerKeys is required: the audit must model the learner key source');
  }
  let total = 0, scorable = 0, exempt = 0, noKey = 0;
  const exemptByCategory = {}, sourceStatuses = {}, confidence = {};
  const noKeySample = [];
  let hashOk = 0, hashIncomplete = 0;
  const hashMismatches = [];
  const curatedByPaper = new Map();
  const embeddedPaperIds = new Set(examData.map(r => r.id));
  const orphanExamIds = [];
  let curatedDuplicateKeys = 0;
  const curatedDuplicateSample = [];
  for (const entry of curated) {
    // A curated entry naming a paper the embedded archive does not hold is never
    // hash-checked by the paper loop below, so it would silently escape every
    // check while the verdict still reports success (CodeRabbit 2026-11-27).
    // Track orphans and fail the verdict on any of them.
    if (!embeddedPaperIds.has(entry.examId)) orphanExamIds.push(entry.examId);
    if (!curatedByPaper.has(entry.examId)) curatedByPaper.set(entry.examId, new Map());
    const paperMap = curatedByPaper.get(entry.examId);
    // The production builder and verify_curated_keys both reject duplicate
    // (examId, questionId) entries; the independent audit must mirror that
    // instead of silently letting the last entry win (round 10).
    if (paperMap.has(entry.questionId)) {
      curatedDuplicateKeys += 1;
      if (curatedDuplicateSample.length < 8) curatedDuplicateSample.push(`${entry.examId}/${entry.questionId}`);
      continue;
    }
    paperMap.set(entry.questionId, entry);
  }

  let embeddedAlignedPapers = 0, markdownExtractedPapers = 0;
  for (const record of examData) {
    // Learner parity (round 11): the app's examQuestionsFor parses the full
    // record.markdown, and examAnswerKeysFor uses the embedded answerKey ONLY
    // when it is positionally aligned with the parsed questions — otherwise it
    // extracts keys from the markdown for the WHOLE paper. The audit must
    // grade exactly what the learner grades: the curated manifest is never a
    // learner key source (the app does not read it), so a curated fallback
    // cannot rescue a question the learner cannot grade.
    const questions = parseExamQuestions(record.markdown, record.id);
    const qById = new Map(questions.map(q => [q.id, q]));
    const embeddedKeys = new Map((record.answerKey || []).map(k => [k.questionId, k]));
    const aligned = Array.isArray(record.answerKey) && record.answerKey.length === questions.length
      && record.answerKey.every((k, i) => k.questionId === questions[i]?.id);
    const learnerKeys = aligned
      ? embeddedKeys
      : new Map(extractExamAnswerKeys(record.markdown, questions, record).map(k => [k.questionId, k]));
    const curatedMap = curatedByPaper.get(record.id) || new Map();
    if (aligned) embeddedAlignedPapers += 1; else markdownExtractedPapers += 1;

    for (const q of questions) {
      total += 1;
      const key = learnerKeys.get(q.id);
      if (!key) { noKey += 1; if (noKeySample.length < 10) noKeySample.push(`${record.id}/${q.id}`); continue; }
      if (key.exempt || key.scorable === false) {
        exempt += 1;
        const cat = key.exemptionCategory || 'uncategorised';
        exemptByCategory[cat] = (exemptByCategory[cat] || 0) + 1;
        const reason = key.ungradeableReason || '-';
        const rk = `${cat} / ${reason}`;
        exemptByCategory[rk] = (exemptByCategory[rk] || 0) + 1;
      } else {
        scorable += 1;
        sourceStatuses[key.sourceStatus || 'unknown'] = (sourceStatuses[key.sourceStatus || 'unknown'] || 0) + 1;
        confidence[key.confidence || 'unknown'] = (confidence[key.confidence || 'unknown'] || 0) + 1;
      }
    }

    // Independent hash re-derivation for every curated entry of this paper.
    // An entry passes ONLY when it carries BOTH well-formed hashes and every
    // hash matches the independently re-derived data; anything less is
    // recorded as a mismatch (failing the verdict) and never counted as
    // hash-checked.
    for (const [qid, entry] of curatedMap) {
      const q = qById.get(qid);
      if (!q) { hashMismatches.push(`${record.id}/${qid}: question not re-parsed`); continue; }
      let entryOk = true, entryIncomplete = false;
      for (const [field, rederive] of [['promptSha256', () => sha(q.prompt)], ['optionsSha256', () => sha(canonicalOptions(q))]]) {
        const value = entry[field];
        if (!isWellFormedHash(value)) {
          hashMismatches.push(`${record.id}/${qid}: ${field} missing or malformed`);
          entryOk = false;
          entryIncomplete = true;
          continue;
        }
        if (rederive() !== value) {
          hashMismatches.push(`${record.id}/${qid}: ${field}`);
          entryOk = false;
        }
      }
      if (entryIncomplete) hashIncomplete += 1;
      if (entryOk) hashOk += 1;
    }
  }

  const verdictOk = hashMismatches.length === 0 && noKey === 0 && orphanExamIds.length === 0 && curatedDuplicateKeys === 0;
  return {
    papers: examData.length, total, scorable, exempt, noKey,
    keySource: { embeddedAlignedPapers, markdownExtractedPapers },
    scorablePct: +(100 * scorable / total).toFixed(2),
    nonExemptCoveragePct: +(100 * scorable / (scorable + noKey)).toFixed(2),
    exemptByCategory, sourceStatuses, confidence,
    curatedHashChecked: hashOk,
    curatedHashIncomplete: hashIncomplete,
    curatedHashMismatches: hashMismatches.length,
    hashMismatchSample: hashMismatches.slice(0, 8),
    curatedOrphanExamIds: orphanExamIds.length,
    curatedOrphanSample: [...new Set(orphanExamIds)].slice(0, 8),
    curatedDuplicateKeys,
    curatedDuplicateSample,
    noKeySample,
    verdictOk
  };
}

async function main() {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
  const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);
  const examData = parseExamBlock(html);
  const curatedDoc = JSON.parse(await readFile(new URL('../data/exam-curated-keys.json', import.meta.url), 'utf8'));
  const report = auditExamData({ examData, curated: curatedDoc.entries, parseExamQuestions: app.parseExamQuestions, extractExamAnswerKeys: app.extractExamAnswerKeys });
  // The interned block is expanded back and compared against `data/exam-answer-keys.json`, the file
  // `scripts/exams/build_answer_keys.mjs` wrote before interning. This exists because a reference that
  // points at the WRONG SLOT is still a legal reference: shape checks accept it, the audit's hash checks
  // accept it (they cover prompts and options, not the interned prose), and the scorer then grades against
  // text the archive never said. Only a comparison with an independent source of truth can see it, which is
  // what CodeRabbit's review of PR #120 asked for and what this closes. It is checked here, at build and
  // release time, rather than in the page: the damage an in-range reference can do is introduced by the
  // interning step, and a runtime guard would need a format change (a checksum field) that every already
  // cached page lacks.
  const keySource = JSON.parse(await readFile(new URL('../data/exam-answer-keys.json', import.meta.url), 'utf8'));
  const roundTrip = verifyInternedRoundTrip({
    envelope: JSON.parse(examBlockText(html)),
    sourceRecords: keySource.records,
  });
  report.internedRoundTrip = {
    ok: roundTrip.ok,
    papers: roundTrip.papers,
    entries: roundTrip.entries,
    mismatches: roundTrip.mismatchTotal,
    sample: roundTrip.mismatches.slice(0, 4),
    sourceSchema: keySource.schemaVersion,
    sourceGeneratedBy: keySource.generatedBy,
  };
  report.verdictOk = report.verdictOk && roundTrip.ok;
  console.log(JSON.stringify(report, null, 2));
  // Exit non-zero so CI or a release gate can act on a failed audit.
  process.exitCode = report.verdictOk ? 0 : 1;
}

if (process.argv[1] && (() => {
  try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; }
})()) {
  await main();
}
