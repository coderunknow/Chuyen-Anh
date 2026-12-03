import { memorySafeStorage, writeJson } from '../core/state-and-storage.js';
import { EXAM_IMPORT_MAX_BYTES, EXAM_RESULTS_KEY } from './archive.js';
import { EXAM_PERSIST_ATTEMPTS, inspectExamResultStore, validateExamResultHistory, withExamHistoryLock } from './corrections.js';
import { emptyExamResultHistory, examAbsorbTombstones, examAddTombstones, examApplyTombstones, examAttemptIdentity, examCanonicalJson, examClone, examPruneRetention, examRecomputeResultHistory, examTombstoneIds } from './rubric-grading.js';

/**
 * Score an unseen record the way the tab that wrote it scored it.
 *
 * This is the round-7 "unseen-attempt score mismatch" (CodeRabbit 4537334892).
 * When another tab submits an attempt, that attempt's stored `summary` was
 * computed with *all* the corrections that existed at that moment - including
 * corrections already in this tab's `base`. The merge below deliberately builds
 * the union's correction list from what each side actually holds, and the
 * validator re-scores every attempt from `history.corrections`. If the union's
 * correction list is the caller's `next` (which may have dropped a correction the
 * other tab used), the merged attempt no longer reproduces its own summary and the
 * whole save is refused as `score-mismatch`. That refusal is what the review
 * comment describes: a healthy save turned into a failure by a correction the
 * caller already knew about.
 *
 * The rule applied here: a candidate union is valid only if every attempt in it
 * re-scores to its stored summary. The correction set is grown - never shrunk -
 * until that holds, taking corrections from the union of both sides.
 */
export function examConsistencyProblem(history) {
  // A merged history is stored only if it is self-consistent: every attempt must
  // re-score from the union's own papers and corrections. Round 7 refused healthy
  // saves because it validated a *partial* payload (an unseen attempt without a
  // correction it had been scored with) instead of the union. This function is
  // applied to the union, so a correction another tab used is always present.
  try {
    const recomputed = examRecomputeResultHistory(history);
    return recomputed ? null : 'recompute-failed';
  } catch (error) {
    return error?.message || 'recompute-failed';
  }
}

/** Union two already-validated histories without re-scoring either side. */
export function examUnionHistories(local, incoming) {
  const next = examClone(local || emptyExamResultHistory());
  examAbsorbTombstones(next, incoming);
  examApplyTombstones(next, next.tombstones);
  const other = examApplyTombstones(examClone(incoming || emptyExamResultHistory()), next.tombstones);
  for (const [key, paper] of Object.entries(other.papers || {})) {
    if (next.papers[key] && examCanonicalJson(next.papers[key]) !== examCanonicalJson(paper)) return { ok: false, reason: 'conflicting-paper' };
    next.papers[key] = paper;
  }
  for (const attempt of other.attempts || []) {
    const existing = next.attempts.find(candidate => candidate.id === attempt.id);
    if (existing && examAttemptIdentity(existing) !== examAttemptIdentity(attempt)) return { ok: false, reason: 'conflicting-attempt' };
    if (!existing) next.attempts.push(attempt);
  }
  for (const correction of other.corrections || []) {
    const existing = next.corrections.find(candidate => candidate.id === correction.id);
    if (existing && examCanonicalJson(existing) !== examCanonicalJson(correction)) return { ok: false, reason: 'conflicting-correction' };
    if (!existing) next.corrections.push(correction);
  }
  examPruneRetention(next);
  return { ok: true, history: next };
}

/**
 * Merge `next` (the caller's intent) with `stored` (the truth on disk).
 *
 * `base` is what this tab last saw. It is needed to tell a *removal the caller
 * intends* from a *record the caller has never seen*: both are present in
 * `stored` and absent from `next`. Records in `base` but not in `next` are
 * deletions; records in `stored` but in neither are additions by another tab.
 */
export function examMergeIntent(next, base, stored) {
  // Work on a copy whose `papers` map holds only snapshots a surviving attempt
  // still needs; a delete leaves the stale snapshot behind otherwise.
  const intent = { ...next, papers: { ...(next?.papers || {}) }, attempts: [...(next?.attempts || [])] };
  next = intent;
  const baseAttemptIds = new Set((base?.attempts || []).map(attempt => attempt?.id));
  const nextAttemptIds = new Set((next?.attempts || []).map(attempt => attempt?.id));
  const baseCorrectionIds = new Set((base?.corrections || []).map(correction => correction?.id));
  const nextCorrectionIds = new Set((next?.corrections || []).map(correction => correction?.id));
  // Another tab's records: present in the store, unknown to this tab's snapshot
  // and not written by this operation.
  const unseenAttempts = (stored.attempts || []).filter(attempt => !baseAttemptIds.has(attempt.id) && !nextAttemptIds.has(attempt.id));
  // An id this tab knows but the store has *changed* since the snapshot is not this
  // tab's to overwrite: a stale save of an unrelated attempt used to replace a newer
  // stored copy, and because both sides carried the same id the two copies never met
  // in the union, so no `conflicting-attempt` was raised (Copilot, PR #85). Keep the
  // stored copy when this tab did not edit it; if this tab edited it too, that is a
  // real conflict and it is reported rather than resolved by luck.
  const baseAttemptById = new Map((base?.attempts || []).map(attempt => [attempt?.id, attempt]));
  const storedAttemptById = new Map((stored.attempts || []).map(attempt => [attempt?.id, attempt]));
  // An unseen correction is carried only when some snapshot in the union really
  // backs it (matches `examId`, holds the `questionId` and its base key). Carrying
  // one that no snapshot backs would build a history that cannot validate.
  const paperPool = { ...(stored.papers || {}), ...(next?.papers || {}) };
  const unseenCorrections = (stored.corrections || []).filter(correction =>
    !baseCorrectionIds.has(correction.id) && !nextCorrectionIds.has(correction.id)
    && examCorrectionPaperKeys(paperPool, correction).length > 0);
  // This tab's deletions, which must be tombstoned so the other tab cannot undo
  // them: in `base`, not in `next`.
  const removedAttempts = [...baseAttemptIds].filter(id => !nextAttemptIds.has(id));
  const removedCorrections = [...baseCorrectionIds].filter(id => !nextCorrectionIds.has(id));

  // A record this tab intends to delete must not bring its paper back: the
  // tombstoned attempt's snapshot is dropped before the merge, so a deletion of
  // the last attempt of a paper leaves no orphan snapshot behind.
  const removedPaperCandidates = new Set((base?.attempts || []).filter(attempt => !nextAttemptIds.has(attempt?.id)).map(attempt => attempt?.paperKey));
  const keptPaperKeys = new Set((next?.attempts || []).map(attempt => attempt?.paperKey));
  const storedPapers = { ...(stored.papers || {}) };
  for (const key of removedPaperCandidates) if (!keptPaperKeys.has(key) && !unseenAttempts.some(attempt => attempt.paperKey === key)) delete storedPapers[key];
  // A correction another tab has *edited* since this tab's snapshot is newer than
  // this tab's copy. The union kept whichever copy the caller held and then
  // verified against that same copy, so the newer edit disappeared while the save
  // reported success (CodeRabbit, PR #85). Keep the stored version when this tab
  // did not change it, and report a conflict when both sides changed it.
  const storedCorrectionById = new Map((stored.corrections || []).map(correction => [correction?.id, correction]));
  const keptCorrections = [];
  for (const correction of next?.corrections || []) {
    const storedCopy = storedCorrectionById.get(correction?.id);
    const baseCopy = (base?.corrections || []).find(candidate => candidate?.id === correction?.id);
    // A correction id comes from exam+question, so two tabs correcting the same
    // question mint the same id. If this tab's base never held that correction there
    // is no base copy to compare against, and the previous condition simply fell
    // through: the stored (other tab's) correction was dropped and this tab's copy
    // written, with the save reporting success (CodeRabbit, PR #85). Differing
    // content under one id is a conflict regardless of whether this tab knew it.
    if (storedCopy && !baseCopy && examCanonicalJson(storedCopy) !== examCanonicalJson(correction)) {
      return { ok: false, reason: 'conflicting-correction' };
    }
    if (storedCopy && baseCopy && examCanonicalJson(storedCopy) !== examCanonicalJson(baseCopy)) {
      if (examCanonicalJson(correction) !== examCanonicalJson(baseCopy)) return { ok: false, reason: 'conflicting-correction' };
      keptCorrections.push(storedCopy);
      continue;
    }
    keptCorrections.push(correction);
  }
  const keptAttempts = [];
  for (const attempt of next?.attempts || []) {
    const baseCopy = baseAttemptById.get(attempt?.id);
    const storedCopy = storedAttemptById.get(attempt?.id);
    // Only a record this tab actually carries from its snapshot can be stale; a
    // record created by this operation has no base copy and is always this tab's.
    //
    // An attempt is immutable in its *identity* (paper, timestamps, responses):
    // re-scoring changes the derived summary, never the answers. So a stored copy
    // whose identity moved is not a newer edit to adopt and not something to
    // overwrite - it is a different record wearing the same id (a concurrent
    // import, a hand-edited store). Adopting it made the substituted attempt the
    // learner's own saved result; overwriting it lost the other writer's data.
    // Both are wrong, so it is reported.
    if (baseCopy && storedCopy && examAttemptIdentity(storedCopy) !== examAttemptIdentity(baseCopy)) {
      return { ok: false, reason: 'conflicting-attempt', id: attempt?.id };
    }
    keptAttempts.push(attempt);
  }
  const merged = examUnionHistories({ ...next, attempts: keptAttempts, corrections: keptCorrections }, { ...emptyExamResultHistory(), papers: storedPapers, attempts: unseenAttempts, corrections: unseenCorrections, generation: stored.generation, tombstones: stored.tombstones });
  if (!merged.ok) return merged;
  examAddTombstones(merged.history, { attempts: removedAttempts, corrections: removedCorrections });
  // Delete-wins is right for records this tab merely *carried* from its snapshot.
  // It is wrong for a claim this operation introduced or changed: if another tab
  // deleted the attempt while this tab was editing a correction, the tombstone
  // filtered the correction out and the call still returned success, so the UI
  // reported a saved correction that was never stored (Copilot, PR #85). Such a
  // filtered claim is a conflict to report, not a silent deletion to absorb.
  const tombstonedByOthers = {
    attempts: examTombstoneIds({ attempts: merged.history.tombstones.attempts }).size
      ? new Set((merged.history.tombstones.attempts || []).map(entry => entry.id)) : new Set(),
    corrections: new Set((merged.history.tombstones.corrections || []).map(entry => entry.id))
  };
  const claimLost = [...(next?.attempts || []), ...(next?.corrections || [])].find(record => {
    const isAttempt = Object.prototype.hasOwnProperty.call(record || {}, 'summary');
    const tombstoned = isAttempt ? tombstonedByOthers.attempts.has(record.id) : tombstonedByOthers.corrections.has(record.id);
    if (!tombstoned) return false;
    const baseCopy = isAttempt ? baseAttemptById.get(record.id) : (base?.corrections || []).find(c => c?.id === record.id);
    const same = isAttempt
      ? (baseCopy && examAttemptIdentity(baseCopy) === examAttemptIdentity(record))
      : (baseCopy && examCanonicalJson(baseCopy) === examCanonicalJson(record));
    // Carried unchanged from the snapshot => the delete legitimately wins. New or
    // edited here => this tab's claim is being discarded, which the caller must know.
    return !same;
  });
  if (claimLost) return { ok: false, reason: 'tombstoned-claim', id: claimLost.id };
  examApplyTombstones(merged.history, merged.history.tombstones);
  // The union keeps the newest 50 attempts; pruning can drop the paper a kept
  // correction targets, and the tombstone list can outgrow the data.
  examPruneRetention(merged.history);
  // Re-score from the union before it is ever validated or written: the union's
  // correction list can change an attempt's score (that is the whole point of
  // merging a correction), so the stored summaries are recomputed once here
  // rather than left to disagree with the record they belong to.
  const recomputed = examRecomputeResultHistory(merged.history);
  const consistent = validateExamResultHistory(recomputed);
  if (!consistent.ok) return { ok: false, reason: consistent.reason };
  return { ok: true, history: consistent.value };
}

/**
 * Write the store, verify it, and repair a lost write.
 *
 * Verification is not a substitute for a lock; it is a cheaper guarantee that
 * catches the unlocked case. It compares identity, corrections and paper
 * snapshots, because an id that survived while its content changed is a loss.
 */
export async function examineHistoryWriteConflict(written, stored) {
  // A lost *Clear* writes no attempt and no correction, so every check below is
  // blind to it: a stale tab overwrites the cleared store with its pre-Clear copy,
  // the resurrection check finds no tombstones (the overwrite removed them) and the
  // call returns success while deleted attempts are visible again. The generation
  // counter is the one value such an overwrite cannot match, and it is not pruned
  // (CodeRabbit, PR #85).
  if ((Number(stored?.generation) || 0) !== (Number(written?.generation) || 0)) {
    return { reason: 'generation-mismatch', id: String(Number(stored?.generation) || 0) };
  }
  const storedById = new Map((stored.attempts || []).map(attempt => [attempt?.id, attempt]));
  const lostAttempt = (written.attempts || []).find(attempt => {
    const found = storedById.get(attempt?.id);
    if (!found) return true;
    if (examAttemptIdentity(found) !== examAttemptIdentity(attempt)) return true;
    return JSON.stringify(found.summary || {}) !== JSON.stringify(attempt.summary || {});
  });
  if (lostAttempt) return { reason: 'lost-attempt', id: lostAttempt.id };
  const storedCorrections = new Map((stored.corrections || []).map(correction => [correction?.id, correction]));
  const lostCorrection = (written.corrections || []).find(correction => {
    const found = storedCorrections.get(correction?.id);
    if (!found) return true;
    return JSON.stringify(found) !== JSON.stringify(correction);
  });
  if (lostCorrection) return { reason: 'lost-correction', id: lostCorrection.id };
  const lostPaper = Object.entries(written.papers || {}).find(([key, paper]) => {
    const found = stored.papers?.[key];
    if (!found) return true;
    return examCanonicalJson(found) !== examCanonicalJson(paper);
  });
  if (lostPaper) return { reason: 'lost-paper', id: lostPaper[0] };
  // The inverse conflict: a record this operation deleted came back. Without this
  // the repair loop happily adopted a resurrected attempt, because it only looked
  // for records that vanished.
  const resurrected = examTombstoneIds(stored.tombstones?.attempts).size
    ? [...examTombstoneIds(stored.tombstones.attempts)].find(id => (stored.attempts || []).some(attempt => attempt.id === id))
    : undefined;
  if (resurrected) return { reason: 'resurrected-attempt', id: resurrected };
  return null;
}

/**
 * Which paper snapshots actually back a correction?
 *
 * A paper key is `${examId}@${contentSha256}`, so one exam can have several
 * snapshots in the history once the archived content changes. A correction is
 * addressed by `examId`+`questionId`, and only a snapshot that *contains* the
 * question **and** its base key can make the correction meaningful. The round-7
 * code took the first snapshot with a matching `examId`, so when the first
 * snapshot predated the corrected question the correction was carried without its
 * snapshot and the partial history failed validation as
 * `unknown-correction-target` - a healthy save refused as a data error.
 *
 * This returns every backing key, never "the first plausible one": with two
 * content versions backing the same question the correction legitimately applies
 * to both, and both snapshots must be carried.
 */
export function examCorrectionPaperKeys(papers, correction) {
  return Object.entries(papers || {})
    .filter(([, paper]) => paper && paper.examId === correction?.examId
      && (paper.questions || []).some(question => question.id === correction?.questionId)
      && (paper.baseKeys || []).some(key => key.questionId === correction?.questionId))
    .map(([key]) => key);
}

/**
 * Persist an exam-history mutation.
 *
 * Resolves to the history the store holds on success, or `false` when the write
 * could not be made or confirmed. **Never** resolves to a history when the store
 * is known to be missing this operation's records: the caller marks a submission
 * saved on any truthy result, so a partial success is a lie.
 *
 * Returned object shape (see `persistExamHistory`): `{ ok, history, mode, reason }`.
 */
export async function persistExamResultHistory(next, base, storage = memorySafeStorage(), options = {}) {
  // `next` is this tab's intent and may be momentarily inconsistent with the
  // store in ways the merge resolves (a deleted attempt takes its paper with it).
  // Validating it standalone would refuse exactly the case the merge exists to
  // handle - a snapshot the caller holds differing from the one another tab wrote
  // is a conflict to report, not an invalid intent. The *union* is validated
  // before anything is written, which is what keeps partial data out of storage.
  if (!next || typeof next !== 'object') return { ok: false, history: null, reason: 'invalid-next', mode: 'none' };
  return withExamHistoryLock(storage, async () => {
    const inspected = inspectExamResultStore(storage);
    if (inspected.status === 'unreadable') {
      // Never write over a store this tab cannot read. A different tab (or a
      // future build) may hold records that would be destroyed by "treat it as
      // empty and save".
      return { ok: false, history: null, reason: `store-${inspected.reason}`, mode: 'none' };
    }
    const stored = inspected.history;
    const baseHistory = base || emptyExamResultHistory();
    let written = null;
    let lastReason = null;
    let current = stored;
    for (let attempt = 0; attempt < EXAM_PERSIST_ATTEMPTS; attempt += 1) {
      // A store whose generation is *older* than the one this tab already saw has
      // lost a Clear: a stale tab wrote its pre-Clear copy back, replacing the
      // cleared store (and, with it, the tombstones that would have blocked the
      // resurrection). No post-write check can see this - the overwrite happened
      // before this call - and merging would silently re-adopt the deleted
      // attempts. Report it instead; the learner can re-clear or re-import.
      if ((Number(current?.generation) || 0) < (Number(baseHistory?.generation) || 0)) {
        return { ok: false, history: null, reason: 'lost-clear', mode: 'none' };
      }
      const merged = examMergeIntent(next, baseHistory, current);
      if (!merged.ok) return { ok: false, history: null, reason: merged.reason, mode: 'none' };
      // The union must reproduce every stored summary from its own correction
      // list. Growing the correction set from the store (which is what the union
      // already does) is the fix for the unseen-attempt mismatch; this assertion
      // is what keeps a future refactor from silently reintroducing it.
      if (examConsistencyProblem(merged.history)) return { ok: false, history: null, reason: 'score-mismatch', mode: 'none' };
      written = merged.history;
      if (!writeJson(storage, EXAM_RESULTS_KEY, written)) return { ok: false, history: null, reason: 'storage-write-failed', mode: 'none' };
      const after = inspectExamResultStore(storage);
      if (after.status === 'unreadable') { lastReason = `store-${after.reason}`; break; }
      const conflict = await examineHistoryWriteConflict(written, after.history);
      if (!conflict) return { ok: true, history: after.history, mode: 'verified' };
      // Someone else wrote between our write and our read. Merge again from the
      // latest state and retry; the tombstones make the retry safe.
      lastReason = conflict.reason;
      current = after.history;
    }
    return { ok: false, history: null, reason: lastReason || 'unconfirmed', mode: 'unconfirmed' };
  });
}

export async function importExamResultHistory(rawText, storage = memorySafeStorage()) {
  if (typeof rawText !== 'string' || new TextEncoder().encode(rawText).length > EXAM_IMPORT_MAX_BYTES) return { ok: false, reason: 'too-large-or-invalid' };
  let payload; try { payload = JSON.parse(rawText); } catch { return { ok: false, reason: 'invalid-json' }; }
  let valid = validateExamResultHistory(payload);
  if (!valid.ok && valid.reason === 'invalid-correction') valid = validateExamResultHistory(payload, { allowLegacyOverLongCorrections: true });
  if (!valid.ok) return valid;
  // An import is a write like any other: it takes the same lock, refuses a store
  // it cannot read, and lets tombstones win so an old backup cannot resurrect a
  // record the learner deleted on this device.
  return withExamHistoryLock(storage, async () => {
    const inspected = inspectExamResultStore(storage);
    if (inspected.status === 'unreadable') return { ok: false, reason: `store-${inspected.reason}` };
    // An import is an explicit restore: the learner chose this file. Tombstones
    // keep a *stale tab* from resurrecting data, not the owner from restoring a
    // backup, so the records the file actually carries are un-tombstoned - and
    // nothing else is. Without this, "Clear all" followed by "Import" would
    // silently import nothing, which is a data-loss shaped bug in the opposite
    // direction.
    const restored = examClone(inspected.history);
    const incomingAttempts = new Set(valid.value.attempts.map(attempt => attempt.id));
    const incomingCorrections = new Set(valid.value.corrections.map(correction => correction.id));
    for (const field of ['attempts', 'corrections']) {
      const carried = field === 'attempts' ? incomingAttempts : incomingCorrections;
      restored.tombstones[field] = (restored.tombstones[field] || []).filter(entry => !carried.has(entry.id));
    }
    // Correction ids are derived from exam+question, so a backup and a later edit
    // share one. Keeping the stored copy made the union answer
    // `conflicting-correction` and the import fail, i.e. the backup the learner
    // chose could not be restored (CodeRabbit, PR #85). Only ids the file carries
    // are replaced; every other stored correction is left untouched.
    restored.corrections = (restored.corrections || []).filter(correction => !incomingCorrections.has(correction.id));
    const merged = examUnionHistories(restored, valid.value);
    if (!merged.ok) return merged;
    const recomputed = examRecomputeResultHistory(merged.history);
    const consistent = validateExamResultHistory(recomputed);
    if (!consistent.ok) return { ok: false, reason: consistent.reason };
    if (!writeJson(storage, EXAM_RESULTS_KEY, consistent.value)) return { ok: false, reason: 'storage-failed' };
    const after = inspectExamResultStore(storage);
    if (after.status === 'unreadable') return { ok: false, reason: `store-${after.reason}` };
    if (await examineHistoryWriteConflict(consistent.value, after.history)) return { ok: false, reason: 'unconfirmed' };
    return { ok: true, history: after.history };
  });
}
