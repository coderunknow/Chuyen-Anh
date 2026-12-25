import { DEFAULT_PREFS, HISTORY_LIMIT, STORAGE_KEYS, VALID_STATES, memorySafeStorage, normalize, readJson, writeJson } from '../core/state-and-storage.js';
import { sanitizePhraseProgress } from '../domain/phrases.js';
import { sanitizeProgress } from '../domain/scheduler.js';
import { PROGRESS_BACKUP_MAX_BYTES } from './device-settings.js';
import { sanitizeStudyConfig } from './study-settings.js';
import { SPEECH_ACCENTS, DEFAULT_SPEECH_ACCENT } from '../domain/pronunciation.js';
import { SESSION_SIZES } from '../domain/study-config.js';
import { fingerprint } from '../core/text-fingerprint.js';

// The prefs block is a whitelist, not a passthrough. `{...DEFAULT_PREFS, ...stored}`
// used to copy every key a file or an older build had written into live state, and
// `savePrefs` then persisted them again: a backup opened with
// `prefs: { __proto__: … }`-shaped junk, or a key a future version renames, survived
// the round trip inside the object the app reads. Only declared keys are kept, and
// each is re-validated against its own type.
// A preference switch is trusted only when the stored value is an actual boolean.
// `value !== false` (the pre-v1.1.0 reading) let anything truthy stand in for "on",
// so a hand-edited or extension-written profile could switch a component back on
// over the learner's explicit off. A non-boolean now falls back to the default, which
// is the one value this version can describe honestly.
// One descriptor per preference. `valid` is the strict contract a backup file must meet; `normalize` maps
// an accepted value to its stored form. Sanitising a live value and refusing a corrupt import both read
// THIS table, so a preference added here is validated on import automatically (review thread 31): a
// new key cannot be silently coerced to its default while the import still reports success.
const isBoolean = value => typeof value === 'boolean';
const PREF_SCHEMA = Object.freeze({
  sessionSize: { valid: value => SESSION_SIZES.includes(Number(value)), normalize: value => Number(value) },
  keyboardShortcuts: { valid: isBoolean },
  darkMode: { valid: isBoolean },
  lookupCefrNarrow: { valid: isBoolean },
  channel: { valid: value => ['stable', 'preview'].includes(value), normalize: value => value },
  panelSignals: { valid: isBoolean },
  panelActivity: { valid: isBoolean },
  panelWeakSpotlight: { valid: isBoolean },
  panelXp: { valid: isBoolean },
  panelLevels: { valid: isBoolean },
  panelBadges: { valid: isBoolean },
  panelStreaks: { valid: isBoolean },
  celebrations: { valid: isBoolean },
  speech: { valid: isBoolean },
  speechAccent: { valid: value => SPEECH_ACCENTS.includes(value), normalize: value => value }
});

// Sanitiser per key: an accepted value is normalised, anything else takes the default. Same results as the
// per-type functions this replaces (boolean keys fall back to DEFAULT_PREFS, the accent to DEFAULT_SPEECH_ACCENT).
export const PREF_TYPES = Object.freeze(Object.fromEntries(Object.entries(PREF_SCHEMA).map(([key, schema]) => [
  key,
  value => (schema.valid(value)
    ? (schema.normalize ? schema.normalize(value) : value)
    : (key === 'speechAccent' ? DEFAULT_SPEECH_ACCENT : DEFAULT_PREFS[key]))
])));

/** Strict import: a PRESENT key whose value fails its descriptor is refused; an ABSENT key is not an error. */
export function invalidPrefKey(prefs) {
  if (!prefs || typeof prefs !== 'object') return null;
  for (const [key, schema] of Object.entries(PREF_SCHEMA)) {
    if (Object.hasOwn(prefs, key) && !schema.valid(prefs[key])) return key;
  }
  return null;
}

export function sanitizePrefs(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const next = {};
  for (const key of Object.keys(PREF_TYPES)) {
    next[key] = PREF_TYPES[key](source[key]);
  }
  return next;
}

export function loadPrefs(storage = memorySafeStorage()) {
  return sanitizePrefs(readJson(storage, STORAGE_KEYS.prefs, {}));
}

export function savePrefs(prefs, storage = memorySafeStorage()) {
  return writeJson(storage, STORAGE_KEYS.prefs, sanitizePrefs(prefs));
}

export function loadFavorites(storage = memorySafeStorage()) {
  const value = readJson(storage, STORAGE_KEYS.favorites, []);
  return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
}

export function saveFavorites(favorites, storage = memorySafeStorage()) {
  const values = favorites && typeof favorites[Symbol.iterator] === 'function' ? [...favorites] : [];
  return writeJson(storage, STORAGE_KEYS.favorites, values.filter(id => typeof id === 'string'));
}

export function sanitizeHistoryEntry(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const numericKeys = ['total', 'correct', 'wrong', 'accuracy', 'durationSec'];
  if (typeof value.date !== 'string' || !value.date || Number.isNaN(Date.parse(value.date))) return null;
  if (typeof value.mode !== 'string' || !value.mode || value.mode.length > 80) return null;
  if (numericKeys.some(key => !Number.isFinite(value[key]) || value[key] < 0)) return null;
  return {
    date: value.date,
    total: Math.floor(value.total),
    correct: Math.floor(value.correct),
    wrong: Math.floor(value.wrong),
    accuracy: Math.min(100, Math.floor(value.accuracy)),
    mode: value.mode,
    durationSec: Math.floor(value.durationSec)
  };
}

export function loadHistory(storage = memorySafeStorage()) {
  const value = readJson(storage, STORAGE_KEYS.history, []);
  if (!Array.isArray(value)) return [];
  return value.map(sanitizeHistoryEntry).filter(Boolean).slice(-HISTORY_LIMIT);
}

export function saveHistory(history, storage = memorySafeStorage()) {
  const entries = Array.isArray(history) ? history.map(sanitizeHistoryEntry).filter(Boolean) : [];
  return writeJson(storage, STORAGE_KEYS.history, entries.slice(-HISTORY_LIMIT));
}

export function sanitizeStreak(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (![value.current, value.longest].every(number => Number.isFinite(number) && number >= 0)) return null;
  const lastDate = value.lastDate ?? null;
  if (lastDate !== null && (typeof lastDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lastDate))) return null;
  return {
    current: Math.floor(value.current),
    longest: Math.floor(value.longest),
    lastDate
  };
}

export function loadStreak(storage = memorySafeStorage()) {
  const value = readJson(storage, STORAGE_KEYS.streak, {});
  return sanitizeStreak(value) || { current: 0, longest: 0, lastDate: null };
}

export function saveStreak(streak, storage = memorySafeStorage()) {
  return writeJson(storage, STORAGE_KEYS.streak, sanitizeStreak(streak) || { current: 0, longest: 0, lastDate: null });
}

// The v1 shape is kept byte-compatible: every new field below is optional, so
// an older build can still import a new file and a v1 file still imports here.
// Progress, prefs, favorites, history and streak keep their exact meaning.
export function exportProgressBundle({
  progress, prefs, favorites, history, streak,
  study = null, flagged = null, achievements = null, phrases = null
}) {
  const bundle = {
    app: 'chuyen-anh-flashcard',
    version: 1,
    exportedAt: new Date().toISOString(),
    progress,
    prefs,
    favorites: [...favorites],
    history,
    streak,
    study: sanitizeStudyConfig(study),
    flagged: [...(flagged && typeof flagged[Symbol.iterator] === 'function' ? flagged : [])].filter(id => typeof id === 'string'),
    achievements: {
      seenBadges: [...(achievements?.seenBadges && typeof achievements.seenBadges[Symbol.iterator] === 'function'
        ? achievements.seenBadges : [])].filter(id => typeof id === 'string')
    }
  };
  // Phrase practice is an optional block so a v1 file written before the phrase
  // bank still validates, and an older app ignores it instead of failing. An
  // empty block is omitted: exporting must not invent a store the device never had.
  const phraseBlock = phrases && typeof phrases === 'object' ? sanitizePhraseProgress(phrases) : {};
  if (Object.keys(phraseBlock).length) bundle.phrases = phraseBlock;
  return bundle;
}

export function validateImportPayload(payload, validIds = null) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Tệp sao lưu phải là một đối tượng JSON.');
  // Same bound as the UI import path, enforced here for non-UI callers that
  // hand the validator an already-parsed (potentially huge) object: the payload
  // is rejected before any per-word validation work allocates on top of it.
  if (new TextEncoder().encode(JSON.stringify(payload)).length > PROGRESS_BACKUP_MAX_BYTES) {
    throw new Error('Tệp sao lưu quá lớn (giới hạn 4 MiB).');
  }
  if (payload.app !== 'chuyen-anh-flashcard' || payload.version !== 1) throw new Error('Tệp sao lưu không đúng phiên bản của Chuyên Anh.');
  if (!payload.progress || typeof payload.progress !== 'object' || Array.isArray(payload.progress)) throw new Error('Bản sao lưu thiếu tiến độ học hợp lệ.');
  // DEF-01: an entry for a word that is no longer in the deck is not part of
  // what will be restored, so it is skipped and counted before it is validated.
  // Entries for current words keep the full fail-closed check below.
  const progress = {};
  let skippedUnknownIds = 0;
  for (const [id, value] of Object.entries(payload.progress)) {
    if (validIds && !validIds.has(id)) { skippedUnknownIds += 1; continue; }
    if (!value || typeof value !== 'object' || !VALID_STATES.has(value.state)) throw new Error(`Tiến độ của từ ${id} không hợp lệ.`);
    const sanitized = sanitizeProgress(value, id);
    if (!sanitized) throw new Error(`Tiến độ của từ ${id} không hợp lệ.`);
    progress[id] = sanitized;
  }
  if (!Array.isArray(payload.favorites) || payload.favorites.some(id => typeof id !== 'string')) throw new Error('Danh sách yêu thích phải là một mảng chuỗi.');
  if (!Array.isArray(payload.history)) throw new Error('Lịch sử phiên học không hợp lệ.');
  const history = payload.history.map(sanitizeHistoryEntry);
  if (history.some(item => !item)) throw new Error('Lịch sử phiên học không hợp lệ.');
  if (!payload.streak || typeof payload.streak !== 'object' || Array.isArray(payload.streak)) throw new Error('Chuỗi ngày học liên tiếp không hợp lệ.');
  const streak = sanitizeStreak(payload.streak);
  if (!streak) throw new Error('Chuỗi ngày học liên tiếp không hợp lệ.');
  if (payload.prefs !== undefined && (!payload.prefs || typeof payload.prefs !== 'object' || Array.isArray(payload.prefs))) throw new Error('Cài đặt không hợp lệ.');
  // The keys a v1 file may name. `sanitizePrefs` above is the loader's whitelist;
  // here a WRONG TYPE is a corrupt file and must be refused, not quietly defaulted,
  // because a restored profile that silently lost its settings reads as a success.
  // An ABSENT key is not an error: files written before v1.1.0-dev1 name none of the
  // new switches, and they must keep importing (answer 77 declined a migration gate,
  // not backward compatibility).
  if (invalidPrefKey(payload.prefs) !== null) throw new Error('Cài đặt chứa giá trị không hợp lệ.');
  if (payload.study !== undefined && (!payload.study || typeof payload.study !== 'object' || Array.isArray(payload.study))) {
    throw new Error('Cài đặt phiên học không hợp lệ.');
  }
  if (payload.flagged !== undefined && (!Array.isArray(payload.flagged) || payload.flagged.some(id => typeof id !== 'string'))) {
    throw new Error('Danh sách từ khó không hợp lệ.');
  }
  if (payload.phrases !== undefined && (!payload.phrases || typeof payload.phrases !== 'object' || Array.isArray(payload.phrases))) {
    throw new Error('Tiến độ cụm từ không hợp lệ.');
  }
  if (payload.achievements !== undefined && (!payload.achievements || typeof payload.achievements !== 'object'
    || Array.isArray(payload.achievements)
    || (payload.achievements.seenBadges !== undefined && (!Array.isArray(payload.achievements.seenBadges)
      || payload.achievements.seenBadges.some(id => typeof id !== 'string'))))) {
    throw new Error('Huy hiệu đã đạt không hợp lệ.');
  }
  const flaggedIds = Array.isArray(payload.flagged) ? payload.flagged : [];
  const seenBadges = Array.isArray(payload.achievements?.seenBadges) ? payload.achievements.seenBadges : [];
  // A v1 file cannot express the beta5 blocks. `null` means "this backup has no
  // opinion", so restoring it keeps the device's own hard-word list, study
  // configuration and unlocked badges instead of silently wiping them.
  return {
    progress,
    skippedUnknownIds,
    // Re-validated through the same whitelist the loader uses, so an import cannot
    // install a prefs object with keys `loadPrefs` would never produce.
    prefs: sanitizePrefs(payload.prefs),
    favorites: new Set(validIds ? payload.favorites.filter(id => validIds.has(id)) : payload.favorites),
    history: history.slice(-HISTORY_LIMIT),
    streak,
    study: payload.study === undefined ? null : sanitizeStudyConfig(payload.study),
    flagged: payload.flagged === undefined ? null
      : new Set(validIds ? flaggedIds.filter(id => validIds.has(id)) : flaggedIds),
    seenBadges: payload.achievements?.seenBadges === undefined ? null : new Set(seenBadges),
    phrases: payload.phrases === undefined ? null : sanitizePhraseProgress(payload.phrases)
  };
}

// `fingerprint` now lives in core/text-fingerprint.js (a leaf module), because domain/phrases.js
// needs it and importing it from here closed an import cycle. Re-exported so the Settings screen
// and the tests keep the same name.
export { fingerprint } from '../core/text-fingerprint.js';

export function validateRuntimeEntry(entry, index) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return `Entry ${index + 1} phải là object.`;
  if (typeof entry.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(entry.id.trim())) return `Entry ${index + 1} có id không hợp lệ.`;
  for (const field of ['word', 'pos', 'meaning']) {
    if (typeof entry[field] !== 'string' || !entry[field].trim()) return `Entry ${index + 1} thiếu ${field}.`;
  }
  if (entry.examples !== undefined) {
    if (!Array.isArray(entry.examples)) return `Entry ${index + 1} có examples không hợp lệ.`;
    if (entry.examples.some(example => !example || typeof example !== 'object' || Array.isArray(example)
      || typeof example.en !== 'string' || !example.en.trim()
      || typeof example.vi !== 'string' || !example.vi.trim())) {
      return `Entry ${index + 1} có example không hợp lệ.`;
    }
  }
  if (entry.tags !== undefined && (!Array.isArray(entry.tags)
    || entry.tags.some(tag => typeof tag !== 'string' || !tag.trim()))) return `Entry ${index + 1} có tags không hợp lệ.`;
  // The embedded payload omits a field that is empty rather than carrying "" (see
  // scripts/build_app.py, OMITTABLE_WHEN_EMPTY). Those fields are optional metadata, so absence and
  // emptiness are the same thing here - a validator that demanded the key would reject the payload
  // this same repository generates, which is exactly what happened when the payload was compacted.
  // A present value must still be a string.
  for (const field of ['wordFamily', 'register', 'connotation', 'notes']) {
    if (entry[field] !== undefined && typeof entry[field] !== 'string') return `Entry ${index + 1} có ${field} không hợp lệ.`;
  }
  if (entry.familyHead !== undefined && (typeof entry.familyHead !== 'string' || !entry.familyHead.trim())) {
    return `Entry ${index + 1} có familyHead không hợp lệ.`;
  }
  for (const field of ['synonyms', 'antonyms', 'collocations']) {
    // Same rule as above: an omitted list means the empty list.
    if (entry[field] === undefined) continue;
    if (!Array.isArray(entry[field]) || entry[field].some(value => typeof value !== 'string' || !value.trim())) {
      return `Entry ${index + 1} có ${field} không hợp lệ.`;
    }
  }
  if (entry.difficulty !== undefined && (typeof entry.difficulty !== 'number'
    || !Number.isFinite(entry.difficulty) || entry.difficulty < 0 || entry.difficulty > 5)) return `Entry ${index + 1} có difficulty không hợp lệ.`;
  return null;
}

export async function loadVocabulary(rawText) {
  let raw = rawText;
  if (raw === undefined) {
    raw = typeof document !== 'undefined'
      ? document.getElementById('vocabulary-data')?.textContent
      : undefined;
  }
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Không tìm thấy dữ liệu từ vựng được nhúng trong HTML.');
  raw = raw.trim();
  let data;
  try { data = JSON.parse(raw); } catch (error) { throw new Error(`Dữ liệu từ vựng JSON không hợp lệ: ${error.message}`); }
  if (!Array.isArray(data) || data.length === 0) throw new Error('Vocabulary phải là một mảng không rỗng.');
  const ids = new Set();
  const words = new Set();
  for (const [index, entry] of data.entries()) {
    const validationError = validateRuntimeEntry(entry, index);
    if (validationError) throw new Error(validationError);
    const id = entry.id.trim().toLowerCase();
    const word = normalize(entry.word);
    if (ids.has(id)) throw new Error(`Trùng ID trong dữ liệu: ${entry.id}`);
    if (words.has(word)) throw new Error(`Trùng word trong dữ liệu: ${entry.word}`);
    ids.add(id); words.add(word);
  }
  // The fingerprint walks every character of the embedded JSON (~35 ms on the
  // 5.5 MB vocabulary payload). Nothing before the Settings screen needs it, so
  // it is computed on first read and cached.
  let version = null;
  return {
    data,
    get version() {
      if (version === null) version = fingerprint(raw);
      return version;
    }
  };
}
