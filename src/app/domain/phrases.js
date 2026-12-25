import { STATES } from '../core/constants.js';
import { LANGUAGE_STORAGE_KEY, STORAGE_KEYS, memorySafeStorage, normalize, readJson, writeJson } from '../core/state-and-storage.js';
import { maskAnswerInPrompt } from './masks.js';
import { filterPhrasesByCefr } from './cefr.js';
import { shuffle } from './scheduler.js';
import { STUDY_STORAGE_KEYS } from './study-config.js';
import { fingerprint } from '../core/text-fingerprint.js';
import { PRESENTATION_STORAGE_KEY } from '../storage/study-settings.js';

/* ---------------------------------------------------------------------
 * Phrase bank
 * A separate data source with its own `P0xx` ids, its own storage key and its
 * own practice flow. Nothing here touches the word scheduler: learning a
 * phrase can never move a word's ease, interval, state or first-pass accuracy.
 * ------------------------------------------------------------------- */

export const PHRASE_TYPES = Object.freeze({
  'phrasal-verb': 'Cụm động từ',
  idiom: 'Thành ngữ',
  collocation: 'Kết hợp từ',
  'dependent-preposition': 'Giới từ đi kèm',
  'linker-phrase': 'Cụm nối ý',
  pattern: 'Mẫu cấu trúc',
  'fixed-expression': 'Cụm cố định'
});

export const PHRASE_STORAGE_KEY = 'chuyen-anh.phrases.v1';

// Every learner-owned key whose writers in another tab must be mirrored into
// this tab before the next persist(). A tab that keeps a boot-time snapshot of
// these stores would overwrite newer data written by the other tab (RT-01).
export const SYNCED_STORAGE_KEYS = Object.freeze([
  ...Object.values(STORAGE_KEYS),
  LANGUAGE_STORAGE_KEY,
  ...Object.values(STUDY_STORAGE_KEYS),
  PRESENTATION_STORAGE_KEY,
  PHRASE_STORAGE_KEY,
  'chuyen-anh.exam-results.v1'
]);

export function isSyncedStorageKey(key) {
  // key === null is the payload of the single event fired by localStorage.clear().
  return key === null || SYNCED_STORAGE_KEYS.includes(key);
}

export const PHRASE_ID_RE = /^P\d{3,4}$/;
export const PHRASE_LEVELS = ['B1', 'B2', 'C1', 'C2'];

// Comparison key for a typed phrase answer: Unicode-composed, case-folded, with
// typographic apostrophes and dash variants folded and punctuation dropped, so
// `well-being` and `wellbeing` are accepted for the same entry. Words are never
// stemmed and diacritics are never removed, so a different phrase stays wrong.
export function phraseKey(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015-]/g, '-')
    .replace(/[^\p{L}\p{N}' -]+/gu, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function phraseTag(entry, namespace, fallback = '') {
  const prefix = `${namespace}:`;
  const found = (entry?.tags || []).find(tag => typeof tag === 'string' && tag.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

export function validatePhraseEntry(entry, index) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return `Cụm từ ${index + 1} phải là object.`;
  if (typeof entry.id !== 'string' || !PHRASE_ID_RE.test(entry.id.trim())) return `Cụm từ ${index + 1} có id không hợp lệ.`;
  if (typeof entry.phrase !== 'string' || entry.phrase.trim().split(/\s+/).length < 2) {
    return `Cụm từ ${index + 1} phải có ít nhất hai từ.`;
  }
  for (const field of ['type', 'meaning', 'pattern']) {
    if (typeof entry[field] !== 'string' || !entry[field].trim()) return `Cụm từ ${index + 1} thiếu ${field}.`;
  }
  if (!Object.hasOwn(PHRASE_TYPES, entry.type)) return `Cụm từ ${index + 1} có loại không hợp lệ.`;
  if (typeof entry.usage !== 'string') return `Cụm từ ${index + 1} có usage không hợp lệ.`;
  if (!Array.isArray(entry.tags) || entry.tags.some(tag => typeof tag !== 'string' || !tag.trim())) {
    return `Cụm từ ${index + 1} có tags không hợp lệ.`;
  }
  if (!Array.isArray(entry.sources) || !entry.sources.length) return `Cụm từ ${index + 1} thiếu nguồn.`;
  if (entry.sources.some(source => !source || typeof source !== 'object'
    || typeof source.ref !== 'string' || !source.ref.trim()
    || typeof source.supports !== 'string' || !source.supports.trim())) {
    return `Cụm từ ${index + 1} có nguồn không hợp lệ.`;
  }
  return null;
}

export async function loadPhrases(rawText) {
  let raw = rawText;
  if (raw === undefined) {
    raw = typeof document !== 'undefined' ? document.getElementById('phrase-data')?.textContent : undefined;
  }
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Không tìm thấy dữ liệu cụm từ được nhúng trong HTML.');
  raw = raw.trim();
  let data;
  try { data = JSON.parse(raw); } catch (error) { throw new Error(`Dữ liệu cụm từ JSON không hợp lệ: ${error.message}`); }
  if (!Array.isArray(data)) throw new Error('Dữ liệu cụm từ phải là một mảng.');
  const ids = new Set();
  const forms = new Set();
  for (const [index, entry] of data.entries()) {
    const invalid = validatePhraseEntry(entry, index);
    if (invalid) throw new Error(invalid);
    const id = entry.id.trim();
    const form = phraseKey(entry.phrase);
    if (ids.has(id)) throw new Error(`Trùng ID cụm từ: ${id}`);
    if (forms.has(form)) throw new Error(`Trùng cụm từ: ${entry.phrase}`);
    ids.add(id); forms.add(form);
  }
  return { data, version: fingerprint(raw) };
}

export function phraseSearchText(entry) {
  return normalize([
    entry.phrase,
    entry.meaning,
    entry.usage,
    entry.pattern,
    PHRASE_TYPES[entry.type] || entry.type,
    ...(entry.tags || [])
  ].join(' '));
}

export function searchPhrases(phrases = [], query = '', { type = 'all', level = 'all' } = {}) {
  const needle = normalize(query);
  return (Array.isArray(phrases) ? phrases : []).filter(entry => {
    if (type !== 'all' && entry.type !== type) return false;
    if (level !== 'all' && phraseTag(entry, 'level') !== level) return false;
    if (!needle) return true;
    return phraseSearchText(entry).includes(needle);
  });
}

// Phrase progress is deliberately tiny and separate: counts and a timestamp.
// `state` is derived, never stored, so a corrupt file cannot invent mastery.
export function sanitizePhraseProgress(value) {
  const base = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  for (const [id, record] of Object.entries(value)) {
    if (!PHRASE_ID_RE.test(id) || !record || typeof record !== 'object' || Array.isArray(record)) continue;
    const attempts = Math.max(0, Math.floor(Number(record.attempts) || 0));
    const correct = Math.min(attempts, Math.max(0, Math.floor(Number(record.correct) || 0)));
    const wrong = Math.min(attempts - correct, Math.max(0, Math.floor(Number(record.wrong) || 0)));
    const lastPracticed = Number.isFinite(Number(record.lastPracticed)) && Number(record.lastPracticed) > 0
      ? Number(record.lastPracticed) : null;
    if (!attempts) continue;
    base[id] = { attempts, correct, wrong, lastPracticed };
  }
  return base;
}

export function loadPhraseProgress(storage = memorySafeStorage()) {
  return sanitizePhraseProgress(readJson(storage, PHRASE_STORAGE_KEY, {}));
}

export function savePhraseProgress(progress, storage = memorySafeStorage()) {
  return writeJson(storage, PHRASE_STORAGE_KEY, sanitizePhraseProgress(progress));
}

// A phrase that has never been attempted is introduced before it is graded,
// under the same contract as a new word: viewing the introduction records
// nothing, and the first graded attempt happens only after it.
export function needsPhraseFirstLook(entry, phraseProgress = {}, taughtIds = null) {
  if (!entry?.id) return false;
  if (taughtIds && typeof taughtIds.has === 'function' && taughtIds.has(entry.id)) return false;
  return phraseState(phraseProgress?.[entry.id]) === STATES.NEW;
}

export function phraseState(record) {
  if (!record || !record.attempts) return STATES.NEW;
  const accuracy = record.correct / record.attempts;
  if (record.attempts >= 3 && accuracy >= 0.8) return STATES.REVIEW;
  if (accuracy < 0.5) return STATES.WEAK;
  return STATES.LEARNING;
}

export function phraseStats(phraseProgress = {}, phrases = []) {
  const ids = new Set((Array.isArray(phrases) ? phrases : []).map(entry => entry.id));
  let practiced = 0;
  let correct = 0;
  let attempts = 0;
  for (const [id, record] of Object.entries(phraseProgress || {})) {
    if (ids.size && !ids.has(id)) continue;
    attempts += record.attempts;
    correct += record.correct;
    practiced += 1;
  }
  return {
    total: Array.isArray(phrases) ? phrases.length : 0,
    practiced,
    attempts,
    correct,
    accuracy: attempts ? Math.round((correct / attempts) * 100) : 0
  };
}

// Deterministic priority: phrases never practised first, then the least accurate,
// then the least recently practised, then id order as a stable tiebreak.
export function selectPhraseSession(phrases = [], phraseProgress = {}, { size = 10, type = 'all', level = 'all', cefrSelection = null } = {}) {
  // `cefrSelection` narrows the pool exactly like the word deck: same levels, the
  // phrase's own level, and no silent fallback when nothing is selected.
  const base = searchPhrases(phrases, '', { type, level });
  const pool = cefrSelection ? filterPhrasesByCefr(base, cefrSelection) : base;
  const ranked = pool.map(entry => {
    const record = phraseProgress[entry.id];
    const accuracy = record && record.attempts ? record.correct / record.attempts : -1;
    return { entry, accuracy, lastPracticed: record?.lastPracticed || 0 };
  });
  ranked.sort((a, b) => (
    a.accuracy - b.accuracy
    || a.lastPracticed - b.lastPracticed
    || a.entry.id.localeCompare(b.entry.id)
  ));
  const limit = Math.max(1, Math.min(Number(size) || 10, ranked.length || 1));
  return ranked.slice(0, Math.min(limit, ranked.length)).map(item => item.entry);
}

// Unseen phrases are recognised (meaning → phrase); a phrase already answered
// correctly at least once is typed from its Vietnamese meaning, which is a
// harder retrieval step. This mirrors the word app's recognition → recall ladder
// without sharing its scheduler.
export function phraseExerciseFor(entry, phraseProgress = {}) {
  const record = phraseProgress[entry.id];
  return record && record.correct > 0 ? 'recall' : 'recognition';
}

export function buildPhraseQuestion(entry, phrases = [], { mode = null, phraseProgress = {} } = {}) {
  if (!entry) return null;
  const exercise = mode || phraseExerciseFor(entry, phraseProgress);
  const base = {
    id: entry.id,
    mode: exercise,
    // The prompt is the Vietnamese gloss, and the builder says so: no view may infer
    // language from the shape of the text (see `masks.js` `promptLang`).
    promptLang: 'vi',
    // Same leakage guard as the word questions: a phrase gloss that quoted
    // the phrase would print the answer inside its own question.
    prompt: maskAnswerInPrompt(entry.meaning, entry.phrase),
    subPrompt: `${PHRASE_TYPES[entry.type] || entry.type} · ${phraseTag(entry, 'level', '')}`.trim(),
    answer: entry.phrase,
    entry
  };
  if (exercise === 'recall') return { ...base, options: null };
  // The prompt is the gloss, so a phrase recorded with the same gloss would
  // be an equally correct answer and can never be a distractor.
  const gloss = normalize(entry.meaning);
  const usableDistractor = other => other.id !== entry.id && other.phrase !== entry.phrase
    && normalize(other.meaning) !== gloss;
  const sameType = (Array.isArray(phrases) ? phrases : [])
    .filter(other => usableDistractor(other) && other.type === entry.type);
  const pool = sameType.length >= 3
    ? sameType
    : (Array.isArray(phrases) ? phrases : []).filter(usableDistractor);
  const picked = [];
  const used = new Set([phraseKey(entry.phrase)]);
  for (const other of pool) {
    const key = phraseKey(other.phrase);
    if (used.has(key)) continue;
    used.add(key);
    picked.push({ id: other.id, text: other.phrase, correct: false });
    if (picked.length === 3) break;
  }
  const options = [{ id: entry.id, text: entry.phrase, correct: true }, ...picked];
  return { ...base, options: shuffle(options) };
}

export function gradePhraseAnswer(question, answer) {
  if (!question) return { status: 'empty', correct: false, expected: '' };
  if (question.mode === 'recognition') {
    const option = question.options?.find(candidate => candidate.id === answer);
    return { status: option ? (option.correct ? 'correct' : 'incorrect') : 'empty', correct: Boolean(option?.correct), expected: question.answer };
  }
  const given = phraseKey(answer);
  if (!given) return { status: 'empty', correct: false, expected: question.answer };
  const expected = phraseKey(question.answer);
  return { status: given === expected ? 'correct' : 'incorrect', correct: given === expected, expected: question.answer };
}

export function recordPhraseAttempt(phraseProgress = {}, id, correct, now = Date.now()) {
  const base = sanitizePhraseProgress(phraseProgress);
  if (!PHRASE_ID_RE.test(String(id))) return base;
  const record = base[id] || { attempts: 0, correct: 0, wrong: 0, lastPracticed: null };
  record.attempts += 1;
  if (correct === true) record.correct += 1;
  else if (correct === false) record.wrong += 1;
  record.lastPracticed = now;
  base[id] = record;
  return base;
}
