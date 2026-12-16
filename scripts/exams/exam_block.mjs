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
