// What a progress backup file *contains*, checked before anything is written.
//
// WHY THIS EXISTS. Importing a progress backup is destructive and, until now, blind. `importFile` parsed
// the JSON, validated it field by field, and then overwrote progress, prefs, favourites, history, streak,
// study settings, flags, badges and phrase progress in one all-or-nothing commit — with no summary of what
// the file holds and no confirmation. There was one real way to lose progress without doing anything wrong:
// a learner keeps backups from two devices, opens the older one, and the newer device's months of work are
// gone before the toast appears. `validateImportPayload` proves a payload is *well-formed*; nothing in the
// app proved it was the *file the learner meant to open*.
//
// The preview is deliberately derived, not re-parsed. Every count comes from the shape
// `validateImportPayload` already returned, so the summary cannot disagree with what the commit applies.
// Ids the current deck does not know are reported rather than silently dropped: a backup taken against a
// different deck version is exactly the case where the learner needs to know before, not after.
import { PROGRESS_BACKUP_MAX_BYTES } from '../storage/device-settings.js';
import { validateImportPayload } from '../storage/learner-data.js';

const BACKUP_PREVIEW_DAY_MS = 86400000;
const BACKUP_PREVIEW_MS_PER_HOUR = 3600000;

/** Count of values for which `test` holds; a missing collection reads as zero, never as an error. */
function countWhere(collection, test) {
  if (!collection || typeof collection !== 'object') return 0;
  let n = 0;
  for (const value of Object.values(collection)) if (test(value)) n += 1;
  return n;
}

/**
 * An ISO timestamp turned into a number of days, not into a sentence.
 *
 * `exportedAt` is written by the exporter but is not one of the fields `validateImportPayload` checks, so it
 * arrives here unvalidated and may legitimately be missing (a file from before it existed) or garbage. That
 * is safe because of how the answer is used: an unparseable date yields `null`, which reads as "not stale",
 * and can therefore never *suppress* a prompt — the prompt for a device that has studied work comes from
 * `localTouched`, which is measured on the device rather than declared by the file.
 *
 * A future timestamp is not "0 days ago" either: it means the exporting device's clock was wrong, which is
 * itself worth showing, because it makes every date in the file suspect.
 */
function describeAge(isoLike, now) {
  const stamp = Date.parse(isoLike || '');
  if (!Number.isFinite(stamp)) return null;
  const drift = now - stamp;
  if (drift < -BACKUP_PREVIEW_DAY_MS) return { days: Math.round(-drift / BACKUP_PREVIEW_DAY_MS), hours: 0, future: true };
  const days = Math.max(0, Math.floor(drift / BACKUP_PREVIEW_DAY_MS));
  return { days, hours: days === 0 ? Math.max(0, Math.floor(drift / BACKUP_PREVIEW_MS_PER_HOUR)) : 0, future: false };
}

/**
 * Read a candidate file and describe the damage it would do, without touching storage or app state.
 *
 * `readText` must return the file's contents as a string; it is injected so this module runs outside a
 * browser and so a test can hand it the exact text under discussion. `validIds` is the current deck's id
 * set — passing it is what lets the preview report ids that would be dropped instead of discovering that
 * after the commit.
 *
 * Returns `{ ok: false, reason }` for anything that must not be imported (too large, not JSON, wrong
 * app/version) and `{ ok: true, …summary }` otherwise. `reason` is the validator's own message, which is
 * already written for the learner; this module never invents a second error vocabulary.
 */
export function describeProgressBackup({ readText, validIds = null, now = Date.now() } = {}) {
  if (typeof readText !== 'function') return { ok: false, reason: 'No file contents were provided.' };
  let text;
  try {
    text = readText();
  } catch (error) {
    return { ok: false, reason: `The file could not be read: ${error?.message || error}` };
  }
  const payloadText = typeof text === 'string' ? text : String(text ?? '');
  // The coarse character-length guard runs before `JSON.parse`, for the same reason the import path refuses
  // to parse an oversized file at all: reading and parsing it IS the main-thread stall an oversized file
  // causes. Character count is not byte count, so `validateImportPayload` applies the exact UTF-8 bound
  // below; the factor of 4 only keeps a genuinely enormous file from being stringified before any check.
  if (payloadText.length > PROGRESS_BACKUP_MAX_BYTES * 4) {
    return { ok: false, reason: `Backup file too large (limit ${Math.round(PROGRESS_BACKUP_MAX_BYTES / 1048576)} MiB).` };
  }
  let parsed;
  try {
    parsed = JSON.parse(payloadText);
  } catch (error) {
    return { ok: false, reason: `That file is not valid JSON: ${error?.message || error}` };
  }
  let validated;
  try {
    validated = validateImportPayload(parsed, validIds);
  } catch (error) {
    return { ok: false, reason: error?.message || String(error) };
  }
  return summarizeValidatedImport({ parsed, validated, now });
}

/**
 * Describe an import that has already been parsed and validated.
 *
 * Split out from `describeProgressBackup` so the import path can call it on the payload it already holds.
 * Re-running `JSON.parse` on a 4 MiB backup just to describe it would double the one cost this feature is
 * trying to make visible, and a second `validateImportPayload` pass would be a second answer that could
 * disagree with the first.
 *
 * `parsed` is the raw object, read only for the two fields the validator does not carry through:
 * `exportedAt`, and the unfiltered favourites list. `validated` is what the commit will apply.
 */
export function summarizeValidatedImport({ parsed, validated, now = Date.now() } = {}) {
  if (!validated || typeof validated !== 'object') return { ok: false, reason: 'The backup could not be validated.' };
  const payload = validated;
  const progress = payload.progress || {};
  const touched = countWhere(progress, value => (value.correctCount || 0) > 0 || (value.wrongCount || 0) > 0);
  const mastered = countWhere(progress, value => value?.state === 'mastered');
  // An unstarted row counts as due: `sanitizeProgress` gives a `new` entry a `nextReview` of now, and the
  // study queue really does offer it immediately, so this matches what the learner will experience.
  const due = countWhere(progress, value => Number.isFinite(value?.nextReview) && value.nextReview <= now);
  const favoriteCount = payload.favorites && typeof payload.favorites.size === 'number'
    ? payload.favorites.size
    : (Array.isArray(parsed?.favorites) ? parsed.favorites.length : 0);
  const historyCount = Array.isArray(payload.history) ? payload.history.length : 0;
  const streak = payload.streak && typeof payload.streak === 'object' ? payload.streak : {};
  const age = describeAge(payload.exportedAt || parsed?.exportedAt, now);

  // Ids the current deck does not know. The validator already counts and skips them for progress rows
  // (`skippedUnknownIds`, DEF-01), so that number is reused rather than recomputed; favourites are filtered
  // silently, and the gap between the file's list and the kept set is what that filter cost. Without a deck
  // nothing can be dropped, so the count stays 0 rather than null — it describes the pair (file, deck).
  const rawFavorites = Array.isArray(parsed?.favorites) ? parsed.favorites.length : favoriteCount;
  const droppedIds = Number(payload.skippedUnknownIds || 0) + Math.max(0, rawFavorites - favoriteCount);

  return {
    ok: true,
    exportedAt: payload.exportedAt || parsed?.exportedAt || null,
    age,
    touched,
    mastered,
    due,
    favorites: favoriteCount,
    history: historyCount,
    streakCurrent: Number.isFinite(streak.current) ? streak.current : 0,
    streakLongest: Number.isFinite(streak.longest) ? streak.longest : 0,
    phrases: payload.phrases ? Object.keys(payload.phrases).length : 0,
    study: payload.study ? Object.keys(payload.study).length : 0,
    droppedIds,
  };
}

/**
 * Whether the learner has to be asked before the import runs.
 *
 * The rule is about *loss*, not about file size: opening a backup when nothing has been studied yet cannot
 * lose anything, and prompting there is friction that teaches learners to click straight through prompts. A
 * prompt is required when this device holds studied work the file may not contain, when the file is old
 * enough that "which device is the real one?" is a question only the learner can answer, or when the file
 * carries ids the current deck does not know.
 */
export function importNeedsConfirmation({ summary, localTouched = 0, staleDays = 7 } = {}) {
  if (!summary || summary.ok !== true) return true; // an unreadable payload must never import silently
  if (localTouched > 0) return true;
  if (summary.droppedIds > 0) return true;
  return Boolean(summary.age && summary.age.days >= staleDays);
}

/**
 * The confirmation sentence: a question the learner can answer, with both sides' numbers.
 *
 * Phrased from the numeric age rather than from an English string stitched into a Vietnamese sentence, and
 * built from the summary alone, so a test can assert on the whole string without a DOM.
 */
export function buildConfirmMessage(summary, { localTouched = 0, language = 'vi' } = {}) {
  const en = language === 'en';
  const age = !summary.age
    ? (en ? 'an unknown time' : 'thời điểm không rõ')
    : summary.age.future
      ? (en ? `${summary.age.days} day(s) into the future (the exporting device's clock was wrong)`
        : `${summary.age.days} ngày trong tương lai (máy xuất đang sai giờ)`)
      : summary.age.days === 0
        ? (en ? (summary.age.hours <= 1 ? 'within the last hour' : `${summary.age.hours} hours ago`)
          : summary.age.hours <= 1 ? 'trong một giờ qua' : `${summary.age.hours} giờ trước`)
        : en ? `${summary.age.days} day(s) ago` : `${summary.age.days} ngày trước`;
  const counts = en
    ? `This backup was exported ${age} and holds ${summary.touched} studied word(s), ${summary.mastered} mastered, ${summary.favorites} favourite(s), ${summary.history} session(s), a streak of ${summary.streakCurrent}.`
    : `Bản sao lưu này được xuất ${age}, chứa ${summary.touched} từ đã học, ${summary.mastered} từ đã thuộc, ${summary.favorites} từ yêu thích, ${summary.history} lượt học, chuỗi ngày ${summary.streakCurrent}.`;
  const to = localTouched > 0
    ? (en ? `This device has ${localTouched} studied word(s) that will be replaced. Continue?`
      : `Máy này đang có ${localTouched} từ đã học sẽ bị thay thế. Tiếp tục?`)
    : (en ? 'This device has no studied words yet, so nothing will be lost. Continue?'
      : 'Máy này chưa có từ nào đã học nên không mất gì. Tiếp tục?');
  const dropped = summary.droppedIds > 0
    ? (en ? ` ${summary.droppedIds} id(s) in the file are not in the current deck and will be ignored.`
      : ` ${summary.droppedIds} mã không có trong bộ từ hiện tại sẽ bị bỏ qua.`)
    : '';
  return `${counts} ${to}${dropped}`;
}
