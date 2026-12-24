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
import { DEFAULT_PREFS } from '../core/state-and-storage.js';
import { defaultStudyConfig } from '../domain/study-config.js';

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
  // One pass over the progress map for all three counters (thread 29); the predicates are unchanged.
  let touched = 0;
  let mastered = 0;
  let due = 0;
  for (const value of Object.values(progress)) {
    if ((value?.correctCount || 0) > 0 || (value?.wrongCount || 0) > 0) touched += 1;
    if (value?.state === 'mastered') mastered += 1;
    // An unstarted row counts as due: `sanitizeProgress` gives a `new` entry a `nextReview` of now, and the
    // study queue really does offer it immediately, so this matches what the learner will experience.
    if (Number.isFinite(value?.nextReview) && value.nextReview <= now) due += 1;
  }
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
 * What *this device* holds that an import would overwrite.
 *
 * The mirror of `summarizeValidatedImport`, and needed because the destructive commit in
 * `src/app/app/file-actions.js` replaces progress, favourites, history, flags and phrase progress together.
 * Measuring only `state.progress` — which is what this call site did — meant a learner whose only work was
 * phrase practice saw the sentence "this device has no studied words yet, so nothing will be lost" and no
 * prompt at all, seconds before the app deleted that practice. So every store the commit writes is counted
 * here, and `affected` is the number that decides whether to ask.
 *
 * Shapes are read defensively (`Set`, array, or plain object) because `state` is a façade whose getters can
 * return any of them depending on what has loaded, and a count that silently reads zero is the failure mode
 * this function exists to remove.
 */
export function describeLocalProgress(state = {}, incoming = null) {
  // Which stores this import actually replaces. `progress`, `prefs`, `favorites`, `history` and `streak` are
  // part of the v1 backup contract, so a validated payload always carries them; `study`, `flagged`,
  // `seenBadges` and `phrases` are optional blocks that older files omit, and when one is absent the commit
  // leaves that store alone. Counting an untouched store as a loss would prompt on every restore from an old
  // backup, which is the friction that teaches learners to click through real warnings.
  //
  // Callers that pass no payload are treated as replacing everything: failing toward the prompt is the safe
  // direction, and it keeps the pre-existing single-argument behaviour honest.
  const replaces = !incoming ? {
    progress: true, prefs: true, favorites: true, history: true, streak: true,
    studyConfig: true, flagged: true, badges: true, phrases: true,
  } : {
    progress: incoming.progress !== null && incoming.progress !== undefined,
    prefs: incoming.prefs !== null && incoming.prefs !== undefined,
    favorites: incoming.favorites !== null && incoming.favorites !== undefined,
    history: incoming.history !== null && incoming.history !== undefined,
    streak: incoming.streak !== null && incoming.streak !== undefined,
    studyConfig: Boolean(incoming.study),
    flagged: Boolean(incoming.flagged),
    badges: Boolean(incoming.seenBadges),
    phrases: Boolean(incoming.phrases),
  };
  const progress = state.progress || {};
  const touched = countWhere(progress, value => Boolean(value)
    && (((value.correctCount || 0) > 0) || ((value.wrongCount || 0) > 0)));
  const mastered = countWhere(progress, value => value?.state === 'mastered');
  // `sanitizePhraseProgress` drops records with no attempts, so a stored key means practiced work.
  const phrases = sizeOf(state.phraseProgress);
  const favorites = sizeOf(state.favorites);
  const flagged = sizeOf(state.flagged);
  const history = sizeOf(state.history);
  // The stores the commit writes that this function used to ignore. Each was a way to lose work without a
  // word: a learner who had only configured the app (or only earned badges, or only built a streak) was
  // told "nothing will be lost" and then had it overwritten.
  const settings = replaces.prefs && prefsAreCustomised(state.prefs) ? 1 : 0;
  const streak = replaces.streak && streakHasWork(state.streak) ? 1 : 0;
  const badges = replaces.badges ? sizeOf(state.seenBadges) : 0;
  const studyConfig = replaces.studyConfig && studyConfigIsCustomised(state.studyConfig) ? 1 : 0;
  const countedPhrases = replaces.phrases ? phrases : 0;
  const countedFlagged = replaces.flagged ? flagged : 0;
  return {
    touched,
    mastered,
    phrases: countedPhrases,
    favorites: replaces.favorites ? favorites : 0,
    flagged: countedFlagged,
    history: replaces.history ? history : 0,
    settings,
    streak,
    badges,
    studyConfig,
    affected: touched + countedPhrases + (replaces.favorites ? favorites : 0)
      + countedFlagged + (replaces.history ? history : 0) + settings + streak + badges + studyConfig,
  };
}

/** Whether this device's preferences say anything the shipped defaults do not. */
function prefsAreCustomised(prefs) {
  // No prefs object is not "customised": a state façade that has not loaded preferences must not manufacture
  // a prompt. Only a value that differs from the shipped default on a key the app actually declares counts.
  if (!prefs || typeof prefs !== 'object') return false;
  return Object.keys(DEFAULT_PREFS).some(key => Object.prototype.hasOwnProperty.call(prefs, key)
    && !Object.is(prefs[key], DEFAULT_PREFS[key]));
}

/** Structural equality for the nested plain objects a study config holds (`groups`, `exercises`). */
function sameSetting(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = Object.keys(a);
  const right = Object.keys(b);
  return left.length === right.length
    && left.every(key => Object.prototype.hasOwnProperty.call(b, key) && sameSetting(a[key], b[key]));
}

/**
 * Whether the learner actually changed the study configuration.
 *
 * A fresh boot already calls `loadStudyConfig()`, which sanitises missing storage into a complete
 * `defaultStudyConfig()` and persists it — so `state.studyConfig` carries every key on a device
 * where the learner has never touched a setting. Counting its size therefore reported loss on an
 * empty device and forced a confirmation on every restore, which is the friction that teaches
 * learners to click through the warning that matters. An absent or empty config is not
 * customisation either: it cannot replace anything the payload's own defaults would not.
 */
function studyConfigIsCustomised(studyConfig) {
  if (!studyConfig || typeof studyConfig !== 'object') return false;
  const defaults = defaultStudyConfig();
  return Object.keys(studyConfig).some(key => !sameSetting(studyConfig[key], defaults[key]));
}

/** Whether a streak record represents practice, rather than the empty record a fresh device writes. */
function streakHasWork(streak) {
  if (!streak || typeof streak !== 'object') return false;
  return (streak.current || 0) > 0 || (streak.longest || 0) > 0 || Boolean(streak.lastDate);
}

/** Size of a Set, array, Map or plain object; anything else is treated as empty rather than as an error. */
function sizeOf(collection) {
  if (!collection) return 0;
  if (typeof collection.size === 'number') return collection.size;
  if (Array.isArray(collection)) return collection.length;
  if (typeof collection === 'object') return Object.keys(collection).length;
  return 0;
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
export function importNeedsConfirmation({ summary, localTouched = 0, local = null, staleDays = 7 } = {}) {
  if (!summary || summary.ok !== true) return true; // an unreadable payload must never import silently
  // `local` is the complete answer and `localTouched` is the legacy one-word shorthand; when a caller
  // passes only the shorthand it still means "studied work exists", so neither can be ignored.
  if (local ? local.affected > 0 : localTouched > 0) return true;
  if (summary.droppedIds > 0) return true;
  // A future timestamp is a confirmation condition of its own, whatever the day count says: the
  // exporting device's clock was wrong, which makes every other date in the file suspect. Two
  // days into the future is well under `staleDays`, and reading only the day count let it through
  // on an otherwise empty device — the one case where nothing else would ever ask.
  if (summary.age && summary.age.future) return true;
  return Boolean(summary.age && summary.age.days >= staleDays);
}

/**
 * The confirmation sentence: a question the learner can answer, with both sides' numbers.
 *
 * Phrased from the numeric age rather than from an English string stitched into a Vietnamese sentence, and
 * built from the summary alone, so a test can assert on the whole string without a DOM.
 */
export function buildConfirmMessage(summary, { localTouched = 0, local = null, language = 'vi' } = {}) {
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
  // The file's phrase count is named for the same reason the local one now is: the commit replaces phrase
  // practice along with everything else, and a summary that lists four stores while overwriting five is how
  // the learner ends up trusting the wrong number.
  const counts = en
    ? `This backup was exported ${age} and holds ${summary.touched} studied word(s), ${summary.mastered} mastered, ${summary.favorites} favourite(s), ${summary.history} session(s), ${summary.phrases || 0} phrase(s), a streak of ${summary.streakCurrent}.`
    : `Bản sao lưu này được xuất ${age}, chứa ${summary.touched} từ đã học, ${summary.mastered} từ đã thuộc, ${summary.favorites} từ yêu thích, ${summary.history} lượt học, ${summary.phrases || 0} cụm từ, chuỗi ngày ${summary.streakCurrent}.`;
  const shown = local || {
    touched: localTouched, phrases: 0, favorites: 0, flagged: 0, history: 0, affected: localTouched,
  };
  const parts = [];
  if (shown.touched > 0) parts.push(en ? `${shown.touched} studied word(s)` : `${shown.touched} từ đã học`);
  if (shown.phrases > 0) parts.push(en ? `${shown.phrases} phrase(s)` : `${shown.phrases} cụm từ`);
  if (shown.favorites > 0) parts.push(en ? `${shown.favorites} favourite(s)` : `${shown.favorites} từ yêu thích`);
  if (shown.flagged > 0) parts.push(en ? `${shown.flagged} flagged word(s)` : `${shown.flagged} từ đã đánh dấu`);
  if (shown.settings > 0) parts.push(en ? 'your saved settings' : 'cài đặt đã lưu của bạn');
  if (shown.streak > 0) parts.push(en ? 'your streak' : 'chuỗi ngày của bạn');
  if (shown.badges > 0) parts.push(en ? `${shown.badges} earned badge(s)` : `${shown.badges} huy hiệu đã đạt`);
  if (shown.studyConfig > 0) parts.push(en ? 'your study configuration' : 'cấu hình học tập');
  if (shown.history > 0) parts.push(en ? `${shown.history} session(s)` : `${shown.history} lượt học`);
  const list = parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} ${en ? 'and' : 'và'} ${parts[parts.length - 1]}`
    : parts[0];
  const to = parts.length
    ? (en ? `This device has ${list} that will be replaced. Continue?`
      : `Máy này đang có ${list} sẽ bị thay thế. Tiếp tục?`)
    : (en ? 'This device has no study data yet, so nothing will be lost. Continue?'
      : 'Máy này chưa có dữ liệu học tập nên không mất gì. Tiếp tục?');
  const dropped = summary.droppedIds > 0
    ? (en ? ` ${summary.droppedIds} id(s) in the file are not in the current deck and will be ignored.`
      : ` ${summary.droppedIds} mã không có trong bộ từ hiện tại sẽ bị bỏ qua.`)
    : '';
  return `${counts} ${to}${dropped}`;
}
