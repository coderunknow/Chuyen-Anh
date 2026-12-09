import { memorySafeStorage, readJson, writeJson } from '../core/state-and-storage.js';
import { EXAM_HISTORY_KEY, EXAM_HISTORY_LIMIT, EXAM_NOTES_LIMIT, EXAM_STATUSES } from './archive.js';

export function sanitizeExamAttempt(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || typeof value.id !== 'string' || !value.id
    || typeof value.examId !== 'string' || !value.examId
    || !EXAM_STATUSES.has(value.status)
    || !['elapsed', 'countdown'].includes(value.timerMode)
    || !Number.isFinite(value.startedAt) || value.startedAt < 0
    || !Number.isFinite(value.updatedAt) || value.updatedAt < value.startedAt
    || typeof value.notes !== 'string') return null;
  if (value.timerMode === 'countdown'
    && (!Number.isInteger(value.durationSeconds) || value.durationSeconds < 60 || value.durationSeconds > 21_600)) return null;
  if (value.timerMode === 'elapsed' && value.durationSeconds !== null) return null;
  if (value.status === 'in-progress' && value.completedAt !== null) return null;
  if (value.status !== 'in-progress' && (!Number.isFinite(value.completedAt) || value.completedAt < value.startedAt)) return null;
  return {
    id: value.id.slice(0, 100),
    examId: value.examId,
    status: value.status,
    timerMode: value.timerMode,
    durationSeconds: value.timerMode === 'countdown' ? value.durationSeconds : null,
    startedAt: value.startedAt,
    updatedAt: value.updatedAt,
    completedAt: value.completedAt,
    notes: value.notes.slice(0, EXAM_NOTES_LIMIT)
  };
}

export function loadExamHistory(storage = memorySafeStorage()) {
  const raw = readJson(storage, EXAM_HISTORY_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.slice(-EXAM_HISTORY_LIMIT).map(sanitizeExamAttempt).filter(Boolean);
}

export function saveExamHistory(attempts, storage = memorySafeStorage()) {
  if (!Array.isArray(attempts)) return false;
  const clean = attempts.slice(-EXAM_HISTORY_LIMIT).map(sanitizeExamAttempt);
  if (clean.some(attempt => !attempt)) return false;
  return writeJson(storage, EXAM_HISTORY_KEY, clean);
}

export function createExamAttempt(examId, timerMode = 'elapsed', durationMinutes = null, now = Date.now(), random = Math.random()) {
  if (typeof examId !== 'string' || !examId || !['elapsed', 'countdown'].includes(timerMode)
    || !Number.isFinite(now) || now < 0) throw new Error('Không thể tạo phiên luyện đề hợp lệ.');
  const durationSeconds = timerMode === 'countdown' ? Number(durationMinutes) * 60 : null;
  if (timerMode === 'countdown' && (!Number.isInteger(Number(durationMinutes)) || durationSeconds < 60 || durationSeconds > 21_600)) {
    throw new Error('Thời lượng luyện tập do bạn chọn phải từ 1 đến 360 phút.');
  }
  return {
    id: `exam-${Math.floor(now)}-${String(random).slice(2, 10)}`,
    examId,
    status: 'in-progress',
    timerMode,
    durationSeconds,
    startedAt: now,
    updatedAt: now,
    completedAt: null,
    notes: ''
  };
}

export function updateExamAttempt(attempts, id, changes, now = Date.now()) {
  if (!Array.isArray(attempts) || !changes || typeof changes !== 'object' || Array.isArray(changes)) return attempts;
  return attempts.map(attempt => {
    if (attempt.id !== id) return attempt;
    const next = { ...attempt, ...changes, updatedAt: now };
    return sanitizeExamAttempt(next) || attempt;
  });
}

export function examClockState(attempt, now = Date.now()) {
  const elapsed = Math.max(0, Math.floor((now - attempt.startedAt) / 1000));
  const countdown = attempt.timerMode === 'countdown';
  const remaining = countdown ? Math.max(0, attempt.durationSeconds - elapsed) : null;
  const displayed = countdown ? remaining : elapsed;
  const hours = Math.floor(displayed / 3600);
  const minutes = Math.floor((displayed % 3600) / 60);
  const seconds = displayed % 60;
  const label = hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return { elapsed, remaining, label, expired: countdown && remaining === 0 };
}

