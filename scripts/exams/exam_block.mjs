// Reader for the embedded exam blocks, independent of the app runtime (F-05 archive interning).
//
// `#exam-data` is not a plain JSON array: scripts/exams/embed_archive.py interns prose that repeats
// across thousands of answer-key entries into a string table, and an interned field then holds a
// negative slot reference (`-slot-1`, so 0 is never a reference). The app expands that envelope in
// `src/app/exam/archive.js`; the offline auditors here deliberately do NOT import app code -- an audit
// that reuses the implementation it is auditing proves nothing -- so they use this decoder instead.
//
// The two decoders are pinned against each other by tests/exam-archive-interning.test.mjs, which
// compares their output on the shipped page and their refusals on a list of damaged envelopes.

import { readFileSync } from 'node:fs';

export const EXAM_INTERN_SCHEMA = 'exam-archive-interned/1';
export const EXAM_INTERN_FIELDS = Object.freeze([
  'verificationStatus', 'sourceStatus', 'confidence', 'normalization',
  'exemptionCategory', 'stimulusFallback', 'ungradeableReason', 'reasoning', 'limitations',
]);
export const EXAM_BLOCK_INVALID = 'Dữ liệu kho đề không phải JSON hợp lệ.';

export function expandExamPayload(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (!parsed || typeof parsed !== 'object' || parsed.schema !== EXAM_INTERN_SCHEMA
    || !Array.isArray(parsed.strings) || !Array.isArray(parsed.records)) {
    throw new Error(EXAM_BLOCK_INVALID);
  }
  const table = parsed.strings;
  const internedValue = value => (typeof value === 'string'
    ? value.length >= 6
    : Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string'));
  if (!table.every(internedValue)) throw new Error(EXAM_BLOCK_INVALID);

  const resolve = value => {
    // An interned field holds a string, a list of strings or null. Any number that is not a negative
    // integer reference is damage, and must reject the block rather than reach a scorer as an answer.
    if (value === null || typeof value === 'string' || Array.isArray(value)) return value;
    const bad = new Error(EXAM_BLOCK_INVALID);
    if (typeof value !== 'number' || !Number.isInteger(value) || value >= 0) throw bad;
    const slot = -value - 1;
    if (slot >= table.length) throw bad;
    return table[slot];
  };

  return parsed.records.map(record => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error(EXAM_BLOCK_INVALID);
    const keys = record.answerKey;
    if (!Array.isArray(keys)) return { ...record };
    const entries = keys.map(entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(EXAM_BLOCK_INVALID);
      const copy = { ...entry };
      for (const field of EXAM_INTERN_FIELDS) if (field in copy) copy[field] = resolve(copy[field]);
      return copy;
    });
    return { ...record, answerKey: entries };
  });
}

export function examBlockText(html, id = 'exam-data') {
  const match = String(html).match(new RegExp(`<script id="${id}" type="application\\/json">([\\s\\S]*?)<\\/script>`, 'i'));
  if (!match) throw new Error(`the page carries no #${id} block`);
  return match[1];
}

export function parseExamBlock(html, id = 'exam-data') {
  return expandExamPayload(JSON.parse(examBlockText(html, id)));
}

export function readExamBlock(filePath, id = 'exam-data') {
  return parseExamBlock(readFileSync(filePath, 'utf8'), id);
}

/**
 * Prove that the interned block on a page says exactly what the un-interned archive says.
 *
 * WHY. CodeRabbit's review of PR #120 found that `resolve` accepts an in-range negative reference
 * unconditionally: damage that turns `-6` into `-3` is a *valid* reference pointing at a different string,
 * and it resolves silently — so an answer key's prose can be swapped without any existing check noticing,
 * and the scorer grades against text the archive never said. The shape checks cannot help, because the
 * damaged value has a legal shape; only a comparison against an independent source of truth can.
 *
 * This is that comparison, and it runs at the layer where the damage can actually be introduced (the
 * interning step), against the file that is the source of truth (`data/exam-answer-keys.json`, written by
 * `scripts/exams/build_answer_keys.mjs`). It deliberately does NOT compare hashes of the encoded bytes —
 * the point is to catch a reference that decodes to the wrong *meaning*, so the comparison is on expanded
 * values.
 *
 * The comparison is bidirectional on purpose. Walking only the shipped records would miss the two failures
 * that do not change a shipped value: a paper dropped from the block, and a paper replaced by a duplicate of
 * another one. Both leave `expanded.length` at 106 and every per-field comparison passing, because the
 * duplicated record matches its own source perfectly — the missing paper is simply never asked about. So the
 * id sets are compared as well, and duplicate ids are rejected on either side.
 *
 * Returns `{ ok, papers, sourcePapers, entries, mismatches }`, where each mismatch names the paper, the
 * question and the two values, truncated so a report stays readable.
 */
export function verifyInternedRoundTrip({ envelope, sourceRecords }) {
  const expanded = expandExamPayload(envelope);
  const mismatches = [];
  let entries = 0;
  const sourceList = Array.isArray(sourceRecords) ? sourceRecords : [];
  const sourceById = new Map();
  const sourceDuplicates = new Set();
  for (const record of sourceList) {
    if (sourceById.has(record.id)) sourceDuplicates.add(record.id);
    sourceById.set(record.id, record);
  }
  // Counted before the loop, so a paper that is absent from the block and one that was overwritten by a
  // duplicate of its neighbour are both visible as set differences rather than as a unchanged record count.
  const shippedCounts = new Map();
  for (const record of expanded) shippedCounts.set(record.id, (shippedCounts.get(record.id) || 0) + 1);
  const shippedIds = new Set(shippedCounts.keys());
  for (const [id, count] of shippedCounts) {
    if (count > 1) {
      mismatches.push({ paper: id, questionId: null, field: '(duplicate id)', expected: 1, actual: count });
    }
  }
  for (const id of sourceDuplicates) {
    mismatches.push({ paper: id, questionId: null, field: '(duplicate source id)', expected: 1, actual: 'several' });
  }
  for (const id of sourceById.keys()) {
    if (!shippedIds.has(id)) {
      mismatches.push({ paper: id, questionId: null, field: '(paper)', expected: 'present in the archive source', actual: 'absent from the shipped block' });
    }
  }
  for (const record of expanded) {
    const source = sourceById.get(record.id);
    if (!source) {
      mismatches.push({ paper: record.id, questionId: null, field: '(paper)', expected: 'present in the archive source', actual: 'absent' });
      continue;
    }
    const shippedKeys = Array.isArray(record.answerKey) ? record.answerKey : [];
    const sourceKeys = Array.isArray(source.answerKeys) ? source.answerKeys : [];
    if (shippedKeys.length !== sourceKeys.length) {
      mismatches.push({ paper: record.id, questionId: null, field: '(count)', expected: sourceKeys.length, actual: shippedKeys.length });
      continue;
    }
    for (let i = 0; i < shippedKeys.length; i += 1) {
      entries += 1;
      const shipped = shippedKeys[i];
      const expected = sourceKeys[i];
      if (shipped.questionId !== expected.questionId) {
        mismatches.push({ paper: record.id, questionId: shipped.questionId, field: 'questionId', expected: expected.questionId, actual: shipped.questionId });
        continue;
      }
      // Compare every field the source carries, not just the interned ones: a field that is NOT interned
      // today may be interned by a later build, and a check that enumerates only the current intern list
      // would keep passing while that happened.
      for (const field of Object.keys(expected)) {
        const a = JSON.stringify(expected[field]);
        const b = JSON.stringify(shipped[field]);
        if (a !== b) {
          mismatches.push({
            paper: record.id,
            questionId: expected.questionId,
            field,
            expected: String(a).slice(0, 120),
            actual: String(b).slice(0, 120),
          });
        }
      }
    }
  }
  return {
    ok: mismatches.length === 0,
    papers: expanded.length,
    sourcePapers: sourceList.length,
    entries,
    mismatches: mismatches.slice(0, 20),
    mismatchTotal: mismatches.length, };
}
