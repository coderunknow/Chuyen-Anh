// Behavioural invariants for the learner-backup import path and the answer-key identity (TD-01,
// PR #121 P2-08). Each test is the named killer of one mutant in scripts/mutation_critical_paths.mjs
// (M51-M57), so removing a refusal from the shipped code makes a named assertion fail.
//
// Every assertion is an exact behaviour (a thrown message, an exact length, an exact key), not a loose
// bound. A baseline case must pass first, so the refusals below cannot be satisfied by rejecting
// everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateImportPayload } from '../src/app/storage/learner-data.js';
import { PROGRESS_BACKUP_MAX_BYTES } from '../src/app/storage/device-settings.js';
import { HISTORY_LIMIT } from '../src/app/core/state-and-storage.js';
import { loadExamArchive } from '../src/app/exam/archive.js';
import { examPaperKey } from '../src/app/exam/rubric-grading.js';

const streak = { current: 0, longest: 0, lastDate: '2026-12-15' };

function backup(overrides = {}) {
  return {
    app: 'chuyen-anh-flashcard',
    version: 1,
    progress: {},
    favorites: [],
    history: [],
    streak,
    ...overrides,
  };
}

function historyEntry(i) {
  const day = String((i % 27) + 1).padStart(2, '0');
  return { date: `2026-12-${day}T08:00:00.000Z`, total: 10, correct: 7, wrong: 3, accuracy: 70, mode: `m${i}`, durationSec: 60 };
}

test('baseline: a well-formed v1 backup is accepted (the refusals below are not satisfied by rejecting everything)', () => {
  const ok = validateImportPayload(backup({ favorites: ['w1'], history: [historyEntry(1)] }));
  assert.deepEqual([...ok.favorites], ['w1'], 'favourites come back as a Set of ids');
  assert.equal(ok.history.length, 1);
});

// M51: the size cap is enforced before any per-word work.
test('a backup over the 4 MiB cap is refused before it is validated (M51)', () => {
  const oversize = backup({ favorites: ['x'.repeat(PROGRESS_BACKUP_MAX_BYTES + 1024)] });
  assert.throws(() => validateImportPayload(oversize), /quá lớn \(giới hạn 4 MiB\)/);
});

// M52: the app and version gate.
test('a backup from another version is refused (M52)', () => {
  assert.throws(() => validateImportPayload(backup({ version: 2 })), /không đúng phiên bản/);
  assert.throws(() => validateImportPayload({ ...backup(), app: 'other-app' }), /không đúng phiên bản/);
});

// M53: a whole file is refused when any favourite is not a string; it is not partially restored.
test('a non-string favourite refuses the whole backup (M53)', () => {
  assert.throws(() => validateImportPayload(backup({ favorites: ['w1', 7] })), /Danh sách yêu thích phải là một mảng chuỗi/);
});

// M54: a malformed history entry refuses the file rather than being restored as null.
test('a malformed history entry refuses the whole backup (M54)', () => {
  assert.throws(() => validateImportPayload(backup({ history: [historyEntry(1), null] })), /Lịch sử phiên học không hợp lệ/);
});

// M55: imported history is trimmed to the same limit the store enforces.
test('imported history is trimmed to HISTORY_LIMIT and keeps the newest entries (M55)', () => {
  const entries = Array.from({ length: HISTORY_LIMIT + 10 }, (_, i) => historyEntry(i));
  const restored = validateImportPayload(backup({ history: entries }));
  assert.equal(restored.history.length, HISTORY_LIMIT, 'exactly HISTORY_LIMIT entries survive');
  assert.equal(restored.history.at(-1).mode, entries.at(-1).mode, 'the last (newest) entry is kept');
  assert.equal(restored.history[0].mode, entries[10].mode, 'the oldest 10 are the ones dropped');
});

// M56: a catalogue asset must carry a 64-hex SHA-256 digest; a missing or malformed digest is refused.
// The archive loader requires the full 106-record archive, so every case builds 106 records and varies
// only the asset digest of the first one.
function archiveRecord(i, assetSha) {
  return {
    id: `2024/paper-${i}/so`, year: 2024, province: 'Tỉnh', unit: 'so', unitLabel: 'Đề',
    source: 'https://tailieudieuky.com/a/b', assets: [{ sha256: assetSha, type: 'pdf' }],
    quality: 'clean', answers: 'Có', note: 'ghi chú', contentSha256: 'b'.repeat(64),
    markdown: 'x'.repeat(6000), answerKeySchemaVersion: 1, questionCount: 1, scoredCount: 1,
    answerKey: [{
      questionId: `q-${i}`, number: 1, verificationStatus: 'source_transcription_unverified',
      sourceStatus: 'source_transcription_unverified', confidence: 'MEDIUM', normalization: 'none',
      reasoning: 'Because.', limitations: ['Because.'], candidates: ['A'], sources: [],
      acceptedAlternatives: [], rejectedCandidates: [], scorable: true, exempt: false,
    }],
  };
}

function archiveWithFirstDigest(digest) {
  return JSON.stringify(Array.from({ length: 106 }, (_, i) => archiveRecord(i, i === 0 ? digest : 'a'.repeat(64))));
}

test('an archive whose assets all carry a 64-hex SHA-256 is accepted (control for M56)', () => {
  assert.equal(loadExamArchive(archiveWithFirstDigest('a'.repeat(64))).length, 106);
});

test('an archive asset whose SHA-256 is not 64 lowercase hex is refused (M56)', () => {
  for (const bad of ['zz', 'A'.repeat(64), 'a'.repeat(63)]) {
    assert.throws(() => loadExamArchive(archiveWithFirstDigest(bad)), /Thông tin nguồn của 2024\/paper-0\/so không hợp lệ/, `digest of ${bad.length} chars refused`);
  }
});

// M57: the paper key is bound to the content hash, so two different papers under one exam id never share a key.
test('the paper key includes the content hash, so different material gets a different key (M57)', () => {
  const a = examPaperKey('2024/paper-1/so', 'c'.repeat(64));
  const b = examPaperKey('2024/paper-1/so', 'd'.repeat(64));
  assert.notEqual(a, b, 'the same exam id with different content must not share a paper key');
  assert.equal(a, `2024/paper-1/so@${'c'.repeat(64)}`, 'the key is examId@contentSha256');
});
