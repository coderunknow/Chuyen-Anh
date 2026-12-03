import { memorySafeStorage, writeJson } from '../core/state-and-storage.js';
import { examIsEssayItem } from './answer-keys.js';
import { EXAM_ANSWER_STATUSES, EXAM_CONFIDENCE_LEVELS, EXAM_HISTORY_SCHEMA_VERSION, EXAM_PAPER_QUESTION_LIMIT, EXAM_RESULTS_KEY, EXAM_RESULT_HISTORY_LIMIT, EXAM_SCORING_RULE_VERSION, EXAM_SOURCE_STATUSES, examStableHash } from './archive.js';
import { persistExamResultHistory } from './history.js';
import { EXAM_CORRECTION_CANDIDATE_LIMIT, EXAM_PAPER_KEY_RE, EXAM_TOMBSTONE_LIMIT, emptyExamResultHistory, examAbsorbTombstones, examAddTombstones, examApplyTombstones, examAttemptIdentity, examCanonicalJson, examClone, examCorrectionExceedsLimit, examCorrectionLength, examCorrectionOverLimitPart, examOrderAttempts, examPruneCorrections, examPruneRetention, examRecomputeResultHistory, examTombstoneIds } from './rubric-grading.js';

export function examCorrectionCandidates(question, input, keyRecord = null) {
  const text = String(input || '').trim();
  if (!text || !question) return null;
  // The 1,000-character bound belongs at the parser, not only in the store
  // validator: an over-limit answer used to parse, apply and re-score, and only
  // failed on save with a generic storage error after the learner had already
  // been told the correction was understood. It is applied per answer.
  if (examCorrectionOverLimitPart(question, text, keyRecord) !== undefined) return null;
  if (examIsEssayItem(question, keyRecord || question.answerKey || null)) {
    const val = Number(text);
    if (!Number.isFinite(val) || val < 0 || val > 1) return null;
    return { candidates: [String(Math.round(val * 100) / 100)], acceptedAlternatives: [], normalization: 'essay-rubric' };
  }
  if (question.responseType === 'true-false') {
    const v = text.toLowerCase();
    if (['t', 'true'].includes(v)) return { candidates: ['true'], normalization: 'true-false' };
    if (['f', 'false'].includes(v)) return { candidates: ['false'], normalization: 'true-false' };
    return null;
  }
  if (question.responseType === 'choice' || question.responseType === 'multiple') {
    const labels = text.split(/[,;\s]+/).map(s => s.replace(/^choice-/i, '').toUpperCase()).filter(Boolean);
    const ids = labels.map(l => `choice-${l}`);
    if (!ids.length || ids.some(id => !question.options.some(o => o.id === id))) return null;
    return { candidates: [...new Set(ids)], normalization: question.responseType === 'multiple' ? 'choice-set' : 'choice-id' };
  }
  const parts = text.split(/\s*;\s*/).map(s => s.trim()).filter(Boolean);
  return { candidates: [parts[0]], acceptedAlternatives: parts.slice(1), normalization: 'case-whitespace' };
}
/**
 * Validate one correction input the way the UI must: a reason per rejection so
 * the learner is told *why* their answer was refused, and the 1,000-character
 * limit is reported with the length that was measured.
 */
export function examCorrectionValidation(question, input, keyRecord = null) {
  const text = String(input ?? '').trim();
  if (!question) return { ok: false, reason: 'unknown-question' };
  if (!text) return { ok: false, reason: 'empty' };
  // Report the length of the answer that actually broke the rule, not of the
  // whole field: two 700-character answers fit, and telling the learner "1,401
  // characters" would name a limit they cannot see.
  const overLimit = examCorrectionOverLimitPart(question, text, keyRecord);
  if (overLimit !== undefined) {
    return { ok: false, reason: 'too-long', length: examCorrectionLength(overLimit), limit: EXAM_CORRECTION_CANDIDATE_LIMIT };
  }
  const parsed = examCorrectionCandidates(question, text, keyRecord);
  if (!parsed) return { ok: false, reason: 'does-not-match-question-type', length: examCorrectionLength(text) };
  return { ok: true, ...parsed };
}

export function applyExamKeyCorrection(history, { examId, questionId, candidates, acceptedAlternatives = [], normalization = 'case-whitespace', note = '', now = Date.now(), replace = false } = {}) {
  const next = examClone(history || emptyExamResultHistory());
  if (!Array.isArray(candidates) || !candidates.length || candidates.some(c => typeof c !== 'string' || !c.trim()) || typeof questionId !== 'string') return { ok: false, reason: 'invalid-correction', history };
  // Same bound as the parser and the stored-history validator. Applying an
  // over-limit correction here built a history whose own save failed, so the
  // learner saw a storage error for input the model had accepted.
  if (candidates.some(c => examCorrectionExceedsLimit(c.trim()))
    || (Array.isArray(acceptedAlternatives) && acceptedAlternatives.some(a => examCorrectionExceedsLimit(String(a).trim())))) {
    return { ok: false, reason: 'correction-too-long', history, limit: EXAM_CORRECTION_CANDIDATE_LIMIT };
  }
  const targetExists = Object.values(next.papers).some(paper => paper.examId === examId && paper.questions.some(q => q.id === questionId) && paper.baseKeys.some(k => k.questionId === questionId));
  if (!targetExists) return { ok: false, reason: 'unknown-correction-target', history };
  const id = `corr-${examStableHash(`${examId}:${questionId}`)}`;
  const existing = next.corrections.find(c => c.id === id);
  const correction = { id, examId, questionId, verificationStatus: EXAM_ANSWER_STATUSES.USER, sourceStatus: EXAM_SOURCE_STATUSES.USER, confidence: EXAM_CONFIDENCE_LEVELS.MEDIUM, candidates: candidates.map(c => c.trim()), acceptedAlternatives, normalization, note: String(note).slice(0, 1000), createdAt: now, sources: [{ kind: 'user-correction', locator: String(note).slice(0, 1000) || 'learner review', url: null }] };
  if (existing) {
    const same = JSON.stringify({ ...existing, createdAt: 0 }) === JSON.stringify({ ...correction, createdAt: 0 });
    if (same) return { ok: true, history: next, correction: existing };
    if (!replace) return { ok: false, reason: 'conflicting-correction', history };
    next.corrections = next.corrections.filter(c => c.id !== id);
  }
  next.corrections.push(correction);
  return { ok: true, history: examRecomputeResultHistory(next), correction };
}
export function deleteExamResult(history, attemptId) {
  const base = history || emptyExamResultHistory();
  const next = examClone(base);
  const before = next.attempts.length;
  next.attempts = next.attempts.filter(a => a.id !== attemptId);
  const used = new Set(next.attempts.map(a => a.paperKey));
  for (const key of Object.keys(next.papers)) if (!used.has(key)) delete next.papers[key];
  examPruneCorrections(next);
  // Only record a deletion that really happened: tombstoning an id that was
  // never present would block a future record that legitimately reuses the id
  // (an attempt id is derived from paper + submission time, so a repeated id
  // means the same attempt, never a new one - but the invariant is worth keeping
  // honest rather than relying on that argument).
  if (next.attempts.length === before) return next;
  const keptCorrections = new Set((next.corrections || []).map(correction => correction.id));
  const droppedCorrections = (base.corrections || []).map(correction => correction.id).filter(id => !keptCorrections.has(id));
  // A delete is a *fact*, exactly like a Clear, and it must be detectable after the
  // fact when a stale tab overwrites the store between the write and the read-back.
  // A tombstone alone does not survive that overwrite (the overwrite carries the
  // pre-delete copy, tombstones and all), so verification would see nothing wrong
  // and report the delete as successful (Copilot, PR #85). The generation counter
  // is the same monotonic marker a Clear uses; it is not pruned with the tombstones.
  next.generation = (Number(base.generation) || 0) + 1;
  return examAddTombstones(next, { attempts: [attemptId], corrections: droppedCorrections });
}
/**
 * Clear every attempt and correction the calling tab can see.
 *
 * The semantics are deliberately "delete exactly what this tab observed": the ids
 * present in `history` are tombstoned, so another tab whose snapshot predates the
 * Clear cannot resurrect them, while an attempt created after the Clear (a new id
 * this tab never saw) is untouched by the tombstones and survives the merge.
 */
export function clearExamResultHistory(history) {
  const base = history || emptyExamResultHistory();
  const cleared = emptyExamResultHistory();
  cleared.generation = (Number(base.generation) || 0) + 1;
  cleared.tombstones = examClone(base.tombstones || { attempts: [], corrections: [] });
  return examAddTombstones(cleared, {
    attempts: (base.attempts || []).map(attempt => attempt.id),
    corrections: (base.corrections || []).map(correction => correction.id)
  });
}
export function exportExamResultHistory(history) { return JSON.stringify({ app: 'Chuyên Anh', format: 'exam-result-history', ...history }, null, 2); }
export function examValidQuestion(q) {
  if (!(q && typeof q.id === 'string' && q.id.length <= 160 && Number.isInteger(q.number) && typeof q.prompt === 'string' && q.prompt.length <= 20000
    && ['choice', 'multiple', 'true-false', 'text', 'essay'].includes(q.responseType) && Array.isArray(q.options) && q.options.length <= 12
    && q.options.every(o => o && typeof o.id === 'string' && typeof o.label === 'string' && typeof o.text === 'string') && Array.isArray(q.flags || []))) return false;
  // Option ids are the graded value, so a duplicate makes the answer and the
  // feedback ambiguous: two rows would share one id and the review screen would
  // print whichever of them it found first.
  const optionIds = q.options.map(option => option.id);
  if (new Set(optionIds).size !== optionIds.length) return false;
  // A selectable item with fewer than two options cannot be answered at all; the
  // shipped archive never contains one (audited over all 6,708 questions).
  if (['choice', 'multiple', 'true-false'].includes(q.responseType) && optionIds.length < 2) return false;
  return true;
}
export function examValidKey(k) {
  return k && typeof k.questionId === 'string' && Object.values(EXAM_ANSWER_STATUSES).includes(k.verificationStatus)
    && Array.isArray(k.candidates) && k.candidates.length <= 20 && k.candidates.every(c => typeof c === 'string' && c.length <= 2000)
    // Alternatives are graded exactly like candidates, so they carry the same
    // type contract (arrays of strings); anything else is untyped scored data.
    && Array.isArray(k.acceptedAlternatives || [])
    && (k.acceptedAlternatives || []).every(a => typeof a === 'string' && a.length <= 2000)
    && Array.isArray(k.sources || []) && Array.isArray(k.limitations || []);
}
// Imported history is untrusted input: it arrives as a file the learner was
// asked to open. `province` and `year` are printed in the history list, so the
// paper metadata is type-checked here instead of trusting the file, and the
// renderer escapes them as a second layer. Lengths are far above the real data
// (longest source URL 187 chars) so genuine exports keep round-tripping.
export const EXAM_PAPER_METADATA_TEXT_LIMIT = 500;
export const EXAM_PAPER_METADATA_TEXT_FIELDS = Object.freeze(['province', 'unit', 'unitLabel', 'source', 'quality', 'answers', 'note']);
export function examPaperMetadataIsValid(metadata) {
  if (metadata === undefined || metadata === null) return true;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return false;
  if (metadata.year !== undefined && metadata.year !== null
    && !(Number.isInteger(metadata.year) && metadata.year >= 1900 && metadata.year <= 2200)) return false;
  return EXAM_PAPER_METADATA_TEXT_FIELDS.every(field => {
    const value = metadata[field];
    return value === undefined || value === null
      || (typeof value === 'string' && value.length <= EXAM_PAPER_METADATA_TEXT_LIMIT);
  });
}

// How the 1,000-character rule meets history that predates it.
//
// The rule bounds *new learner input*: what the correction box accepts, what the
// parser produces and what the model will apply. It must not delete a record that
// was created legitimately under the old, unbounded rule. `schemaVersion` did not
// change when the cap was added, so a stored candidate longer than the limit is
// indistinguishable from an edited file by shape alone. The policy chosen here is
// explicit rather than silent:
//
//   * a correction carrying `legacyOverLimit: true` is accepted as **history**;
//   * an untagged over-limit candidate is rejected, because that is what new
//     input looks like;
//   * the load and import paths retry once with `allowLegacyOverLongCorrections`
//     and tag the records they rescue, so an existing store is migrated instead of
//     being reported unreadable (which would let the next save overwrite it with
//     an empty store, the exact destructive outcome this policy exists to avoid);
//   * nothing is truncated: the stored text is preserved byte for byte.
export function validateExamResultHistory(payload, { migrateLegacy = false, allowLegacyOverLongCorrections = false } = {}) {
  try {
    if (!payload || typeof payload !== 'object' || payload.schemaVersion !== EXAM_HISTORY_SCHEMA_VERSION
      || !Array.isArray(payload.attempts) || payload.attempts.length > EXAM_RESULT_HISTORY_LIMIT
      || !payload.papers || typeof payload.papers !== 'object' || Array.isArray(payload.papers)
      || !Array.isArray(payload.corrections) || payload.corrections.length > 5000) return { ok: false, reason: 'invalid-schema' };
    const history = emptyExamResultHistory();
    // `generation`/`tombstones` are additive to schema v1. A file written by any
    // earlier build has neither, so a missing field is defaulted and a present one
    // is type-checked rather than dropped - dropping it would silently un-delete
    // records the tombstone exists to keep deleted.
    if (payload.generation !== undefined && !(Number.isInteger(payload.generation) && payload.generation >= 0)) return { ok: false, reason: 'invalid-schema' };
    history.generation = payload.generation || 0;
    if (payload.tombstones !== undefined) {
      const bags = payload.tombstones;
      if (!bags || typeof bags !== 'object' || Array.isArray(bags)) return { ok: false, reason: 'invalid-schema' };
      for (const field of ['attempts', 'corrections']) {
        const list = bags[field] === undefined ? [] : bags[field];
        if (!Array.isArray(list) || list.length > EXAM_TOMBSTONE_LIMIT
          || !list.every(entry => entry && typeof entry === 'object' && typeof entry.id === 'string'
            && (entry.at === undefined || Number.isFinite(entry.at)))) return { ok: false, reason: 'invalid-schema' };
        history.tombstones[field] = list.map(entry => ({ id: entry.id, at: Number.isFinite(entry.at) ? entry.at : 0 }));
      }
    }
    const paperIds = new Set();
    for (const [key, paper] of Object.entries(payload.papers)) {
      if (paperIds.has(key) || !EXAM_PAPER_KEY_RE.test(key) || !paper || !examPaperMetadataIsValid(paper.metadata) || paper.id !== key || typeof paper.examId !== 'string' || !/^[a-f0-9]{64}$/.test(paper.contentSha256)
        || !Array.isArray(paper.questions) || !paper.questions.length || paper.questions.length > EXAM_PAPER_QUESTION_LIMIT
        || !paper.questions.every(examValidQuestion) || new Set(paper.questions.map(q => q.id)).size !== paper.questions.length
        || !Array.isArray(paper.baseKeys) || !paper.baseKeys.every(examValidKey)
        || new Set(paper.baseKeys.map(k => k.questionId)).size !== paper.baseKeys.length
        || paper.baseKeys.some(k => !paper.questions.some(q => q.id === k.questionId))) return { ok: false, reason: 'invalid-paper' };
      paperIds.add(key); history.papers[key] = examClone(paper);
    }
    const attemptIds = new Set();
    const supportedRules = new Set(['rc6-equal-weight-v1', EXAM_SCORING_RULE_VERSION]);
    for (const attempt of payload.attempts) {
      if (!attempt || typeof attempt.id !== 'string' || attemptIds.has(attempt.id) || typeof attempt.examId !== 'string'
        || !paperIds.has(attempt.paperKey) || history.papers[attempt.paperKey].examId !== attempt.examId
        || !Number.isFinite(attempt.startedAt) || !Number.isFinite(attempt.submittedAt) || attempt.submittedAt < attempt.startedAt
        || !supportedRules.has(attempt.scoringRuleVersion) || !attempt.responses || typeof attempt.responses !== 'object' || Array.isArray(attempt.responses)
        || !attempt.summary || !Array.isArray(attempt.questionResults)) return { ok: false, reason: 'invalid-attempt' };
      const paper = history.papers[attempt.paperKey];
      for (const [qid, response] of Object.entries(attempt.responses)) {
        const q = paper.questions.find(item => item.id === qid);
        if (!q) return { ok: false, reason: 'unknown-question-response' };
        const valid = q.responseType === 'multiple' ? Array.isArray(response) && response.every(v => q.options.some(o => o.id === v))
          : typeof response === 'string' && response.length <= 20000 && (!['choice', 'true-false'].includes(q.responseType) || q.options.some(o => o.id === response));
        if (!valid) return { ok: false, reason: 'invalid-response' };
      }
      attemptIds.add(attempt.id); history.attempts.push(examClone(attempt));
    }
    const correctionIds = new Set();
    for (const correction of payload.corrections) {
      if (!correction || typeof correction.id !== 'string' || correctionIds.has(correction.id) || correction.verificationStatus !== EXAM_ANSWER_STATUSES.USER
        || !Array.isArray(correction.candidates) || !correction.candidates.length
        || !correction.candidates.every(candidate => typeof candidate === 'string' && candidate.length > 0
          && (!examCorrectionExceedsLimit(candidate) || correction.legacyOverLimit === true || allowLegacyOverLongCorrections))
        || !(correction.acceptedAlternatives === undefined || (Array.isArray(correction.acceptedAlternatives)
          && correction.acceptedAlternatives.every(a => typeof a === 'string'
            && (!examCorrectionExceedsLimit(a) || correction.legacyOverLimit === true || allowLegacyOverLongCorrections))))
        || typeof correction.questionId !== 'string' || typeof correction.examId !== 'string'
        || !Number.isFinite(correction.createdAt)) return { ok: false, reason: 'invalid-correction' };
      const targetPapers = Object.values(history.papers).filter(paper => paper.examId === correction.examId);
      if (!targetPapers.some(paper => paper.questions.some(q => q.id === correction.questionId) && paper.baseKeys.some(k => k.questionId === correction.questionId))) return { ok: false, reason: 'unknown-correction-target' };
      const stored = examClone(correction);
      // Tag what the compatibility path rescued so the next save keeps accepting
      // it without the flag, and so the record states why it is longer than the
      // current input rule.
      // Alternatives are tagged by the same rule as the primary candidate: an
      // over-limit alternative used to fail validation outright, so a history that
      // predates the limit could not be read or imported at all - the opposite of
      // the compatibility policy that says tag and keep.
      if (stored.legacyOverLimit !== true && [...stored.candidates, ...(stored.acceptedAlternatives || [])].some(part => examCorrectionExceedsLimit(part))) {
        stored.legacyOverLimit = true;
      }
      correctionIds.add(stored.id); history.corrections.push(stored);
    }
    // A tombstone and a live record with the same id is a contradiction: the
    // delete happened and the record is back. Refusing it keeps the store honest
    // instead of letting a patchwork file win by ordering.
    const deadAttempts = examTombstoneIds(history.tombstones.attempts);
    const deadCorrections = examTombstoneIds(history.tombstones.corrections);
    if (history.attempts.some(attempt => deadAttempts.has(attempt.id))
      || history.corrections.some(correction => deadCorrections.has(correction.id))) return { ok: false, reason: 'tombstoned-record-present' };
    const recomputed = examRecomputeResultHistory(history);
    for (let i = 0; i < recomputed.attempts.length; i += 1) {
      if (migrateLegacy && payload.attempts[i].scoringRuleVersion === 'rc6-equal-weight-v1') continue;
      if (JSON.stringify(recomputed.attempts[i].summary) !== JSON.stringify(history.attempts[i].summary)
        || JSON.stringify(recomputed.attempts[i].questionResults) !== JSON.stringify(history.attempts[i].questionResults)) return { ok: false, reason: 'score-mismatch' };
    }
    return { ok: true, value: recomputed };
  } catch { return { ok: false, reason: 'invalid-payload' }; }
}

export function mergeExamResultHistory(local, incoming, { scoreResult = true } = {}) {
  const valid = validateExamResultHistory(incoming);
  if (!valid.ok) return valid;
  const next = examClone(local || emptyExamResultHistory());
  // Deletions are facts, additions are claims. Absorb the incoming tombstones
  // before the union so a record the other side deleted cannot come back through
  // this merge, and apply the union to what this side already holds.
  examAbsorbTombstones(next, valid.value);
  examApplyTombstones(next, next.tombstones);
  const droppedByTombstone = examApplyTombstones(valid.value, next.tombstones);
  for (const [key, paper] of Object.entries(droppedByTombstone.papers)) {
    if (next.papers[key] && examCanonicalJson(next.papers[key]) !== examCanonicalJson(paper)) return { ok: false, reason: 'conflicting-paper' };
    next.papers[key] = paper;
  }
  for (const attempt of droppedByTombstone.attempts) {
    const existing = next.attempts.find(a => a.id === attempt.id);
    if (existing && examAttemptIdentity(existing) !== examAttemptIdentity(attempt)) return { ok: false, reason: 'conflicting-attempt' };
    if (!existing) next.attempts.push(attempt);
  }
  for (const correction of droppedByTombstone.corrections) {
    const existing = next.corrections.find(c => c.id === correction.id);
    if (existing && examCanonicalJson(existing) !== examCanonicalJson(correction)) return { ok: false, reason: 'conflicting-correction' };
    if (!existing) next.corrections.push(correction);
  }
  // A union of two valid histories can exceed the window every other path
  // enforces (memory, storage, backup, import). Without this trim the merged
  // history fails validation on save, and the caller reports `storage-failed`
  // for a storage that is perfectly healthy - the learner's other device is
  // simply refused. Keep the newest attempts by submission time, which is the
  // order the history screen already assumes, and drop the papers and
  // corrections that only the dropped attempts used.
  next.attempts = examOrderAttempts(next.attempts);
  examPruneRetention(next);
  // Scoring every attempt is the expensive step and it is pure: a caller that
  // already holds a fully scored history only needs the union. `scoreResult:
  // false` is used by the merge-before-write path, which validates the result
  // before storing it, so nothing unscored can reach disk.
  return { ok: true, history: scoreResult ? examRecomputeResultHistory(next) : next };
}
/**
 * What the store really holds, without interpreting a failure as emptiness.
 *
 * `loadExamResultHistory` answers "what can this tab use", which conflates three
 * very different states: no history yet, a history this build cannot read, and a
 * storage that threw. Every writer needs that distinction - the previous code
 * turned all three into an empty history and then *wrote that empty history back*,
 * so an unreadable key (an older field, a truncated write, a quota error during
 * read) was quietly replaced by nothing. That is the failure the round-7 review
 * called out and this function exists to make impossible.
 */
export function inspectExamResultStore(storage = memorySafeStorage()) {
  let raw;
  try {
    raw = storage?.getItem(EXAM_RESULTS_KEY) ?? null;
  } catch {
    return { status: 'unreadable', history: null, reason: 'storage-read-failed' };
  }
  // Only a missing key is an empty store. `''` is a *present but unreadable* value
  // (a truncated write, a store cleared to a blank string): treating it as empty
  // let the next save overwrite it instead of refusing, which is the exact failure
  // this function exists to prevent (CodeRabbit, PR #85).
  if (raw === null || raw === undefined) return { status: 'empty', history: emptyExamResultHistory(), reason: null };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'unreadable', history: null, reason: 'invalid-json' };
  }
  let valid = validateExamResultHistory(parsed, { migrateLegacy: true });
  if (!valid.ok && valid.reason === 'invalid-correction') {
    // Compatibility retry: the store predates the 1,000-character input rule.
    // Rescued records are tagged, never truncated, and the retry is narrow - any
    // other defect still makes the store unreadable.
    valid = validateExamResultHistory(parsed, { migrateLegacy: true, allowLegacyOverLongCorrections: true });
  }
  if (!valid.ok) return { status: 'unreadable', history: null, reason: valid.reason };
  return { status: 'present', history: valid.value, reason: null, migrated: examCanonicalJson(parsed) !== examCanonicalJson(valid.value) };
}

export function loadExamResultHistory(storage = memorySafeStorage()) {
  const inspected = inspectExamResultStore(storage);
  // Reading is best-effort in the read-only sense: an unreadable store yields an
  // empty history for display, but every writer below re-inspects and refuses to
  // overwrite a store it cannot read.
  return inspected.history || emptyExamResultHistory();
}
/**
 * Legacy synchronous writer.
 *
 * Kept for callers that predate the async API, but it must not be a way around the
 * round-8 contract: it used to validate its argument and write straight over
 * whatever the key held, so a caller could replace an unreadable store with a
 * fresh history - exactly the "treat it as empty and save" failure the async path
 * exists to prevent (Copilot, PR #85). It now refuses to write over a store it
 * cannot read. It still cannot merge or serialise; new code should use
 * `persistExamResultHistory`.
 */
export function saveExamResultHistory(history, storage = memorySafeStorage()) {
  const valid = validateExamResultHistory(history);
  if (!valid.ok) return false;
  const inspected = inspectExamResultStore(storage);
  if (inspected.status === 'unreadable') return false;
  return writeJson(storage, EXAM_RESULTS_KEY, valid.value);
}
// ---------------------------------------------------------------------------
// Exam-history persistence, round 8.
//
// The round-7 design merged with whatever the key held and then read the key back
// to repair a lost write. That is not serialisation: two tabs can both read S0,
// both write S0+x, and both read back their own value successfully - the second
// read-back confirms the first writer's attempt is gone, but only the first
// writer ever looked. A read-back can prove "my write landed"; it cannot prove
// "nobody else's write landed after mine and before my read".
//
// The fix is an explicit operation model on top of three mechanisms:
//
//  1. **Deletions are facts, additions are claims.** A delete or a Clear writes a
//     tombstone (id + time, bounded) and bumps `generation`. A stale tab that
//     still lists a deleted attempt therefore cannot resurrect it: its copy is a
//     claim, the tombstone is a fact, and the fact wins in every merge direction.
//     A record created *after* the Clear has an id no tombstone names, so it
//     survives - which is exactly the case a blanket "discard everything a stale
//     tab wrote" would get wrong.
//  2. **The read-merge-write is serialised when the browser can do it.** Web
//     Locks (`navigator.locks`) give a real mutual-exclusion primitive across
//     same-origin tabs. Where it exists the whole read/merge/write runs inside one
//     exclusive lock, which makes the operation atomic across tabs and lets a
//     successful write be trusted instead of re-verified. Where it does not exist
//     - `file://` in several engines, older browsers, a sandboxed iframe - the
//     operation runs unlocked and the guarantee is explicitly weaker: the merge
//     and the verify-and-repair pass still run, so a lost write is repaired, but
//     two writes in the same instant can still interleave. This module never
//     claims linearizability it did not get a lock for; the caller records which
//     mode it got (`mode`) and the UI/docs state it.
//  3. **Nothing is written over a store this tab cannot read.** An unreadable key
//     (invalid JSON, a newer field, a partial write) is reported as a failure
//     instead of being treated as "empty" and overwritten.
//
// Because (1) and (2) are both asynchronous - a lock is awaited, and the storage
// API is interface-compatible with the async shape the tests drive - every caller
// awaits. The function still accepts the synchronous DOM `localStorage` object and
// uses `getItem`/`setItem` directly when no lock is needed.
// ---------------------------------------------------------------------------

/**
 * The advisory lock this app takes for exam-history writes.
 *
 * `navigator.locks.request` is the only cross-tab mutual exclusion the platform
 * offers for synchronous storage. It is optional: `file://` origins have no
 * `navigator.locks` in some engines and throw `SecurityError` in others, so a
 * missing or broken API is detected once and reported, never assumed.
 */
export function examHistoryLockSupport(scope = typeof navigator === 'undefined' ? null : navigator) {
  const locks = scope?.locks;
  if (!locks || typeof locks.request !== 'function') return { available: false, reason: 'web-locks-unavailable' };
  return { available: true, reason: null };
}
export const EXAM_HISTORY_LOCK = 'chuyen-anh.exam-results.v1';
export const EXAM_PERSIST_ATTEMPTS = 3;

export async function withExamHistoryLock(storage, run) {
  // A store the tests drive is not the DOM; the lock is a property of the
  // *context*, not of the store, so it is taken from `navigator` regardless.
  const support = examHistoryLockSupport();
  if (!support.available) {
    const result = await run();
    // `mode` says what the caller actually got. Without a lock the write is
    // verified below; with one it is trusted. Recording the mode is what keeps a
    // stronger guarantee from being claimed than was obtained.
    return { ...result, mode: 'unserialized' };
  }
  try {
    return await navigator.locks.request(EXAM_HISTORY_LOCK, { mode: 'exclusive' }, async () => {
      const result = await run();
      return { ...result, mode: 'locked' };
    });
  } catch (error) {
    // A context that advertises Web Locks and then refuses the request (opaque
    // origin, storage partitioning) must fall back to the weaker mode, not fail
    // the save: offline `file://` use is a supported context.
    if (error?.name === 'SecurityError' || error?.name === 'NotSupportedError' || error?.name === 'InvalidStateError') {
      const result = await run();
      return { ...result, mode: 'unserialized', lockError: error.name };
    }
    throw error;
  }
}
