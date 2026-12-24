import { STORAGE_KEYS, XP_AWARD_STORAGE_KEY, commitStagedWrites, loadLanguage, registerStorageBaseline } from '../core/state-and-storage.js';
import { loadCefrSelection } from '../domain/cefr.js';
import { loadPhraseProgress } from '../domain/phrases.js';
import { ensureProgress, foldFamilyIds, foldFamilyProgress, loadProgress, saveProgress } from '../domain/scheduler.js';
import { loadFavorites, loadHistory, loadPrefs, loadStreak, saveFavorites, saveHistory, savePrefs, saveStreak } from '../storage/learner-data.js';
import { loadFlagged, loadPresentation, loadSeenBadges, loadStudyConfig, loadTheme } from '../storage/study-settings.js';
import { dateKey } from '../ui/format.js';

// The learner-store controller: reloading, persisting and advancing the learner's
// stores after boot. It owns no state of its own. The live values stay in the
// caller's bindings, reached through `state`, an object with a getter and a setter
// for each name below. That keeps every read in the caller unchanged while making
// the dependencies explicit and testable.
//
// Explicit inputs:
//   storage       the storage handle every load and save uses (may be null)
//   state         accessors for: progress, prefs, favorites, history, streak,
//                 studyConfig, cefrSelection, flagged, theme, seenBadges,
//                 presentation, phraseProgress, language
//   derived       { familyHeadOf, vocabulary, validIds }: the family map, the active
//                 headword list (progress is ensured over it) and the valid ids used
//                 to fold and filter the stored id lists
//   reloadExams   called once by reload(), after the stores above and before the
//                 language, exactly where createApp called it
//   notifyFailure called with the user-facing message when a save fails
//   clock         () => Date, used by updateStreak; defaults to the real clock
export const LEARNER_STORE_FAILURE_MESSAGE = 'Không thể lưu dữ liệu trên thiết bị này.';

// One place that reports a failed save and returns the shared refusal value.
function fail(notifyFailure) {
  notifyFailure(LEARNER_STORE_FAILURE_MESSAGE);
  return false;
}

export function createLearnerStores({
  storage,
  state,
  derived,
  reloadExams = () => {},
  notifyFailure = () => {},
  clock = () => new Date()
}) {
  const { familyHeadOf, validIds } = derived;

  // The values this tab last read for the five stores it writes. It starts at the snapshot the
  // boot load took and is refreshed after every reload and every successful commit, so the
  // compare in persist() answers "has anything changed since I read this?" rather than "has
  // anything changed since a moment ago". localStorage offers no compare-and-set, so this is
  // optimistic concurrency: the window between the compare and the first write is narrowed,
  // not closed, and no code here calls it atomic.
  // The XP award markers are written by the progress save (scheduler.saveProgress), so they are part of
  // this store's baseline too. A key a staged commit writes but the baseline never read is refused as
  // unverifiable, and that refusal would fail every grading save that carries a marker.
  const PERSISTED_KEYS = [STORAGE_KEYS.progress, XP_AWARD_STORAGE_KEY, STORAGE_KEYS.prefs, STORAGE_KEYS.favorites,
    STORAGE_KEYS.history, STORAGE_KEYS.streak];
  const baseline = new Map();
  // The same record is registered against the live storage, so the single-store writes made
  // elsewhere (theme, presentation, a favourite, a history entry, the streak) advance it too. Without
  // that, this tab's own earlier write looked like another tab's change and the next routine save
  // refused, dropping the answer the learner had just given. See registerStorageBaseline/writeJson.
  registerStorageBaseline(storage, baseline);
  let baselineReadable = true;
  function remember() {
    baselineReadable = true;
    for (const key of PERSISTED_KEYS) {
      try { baseline.set(key, storage ? storage.getItem(key) : null); }
      catch { baselineReadable = false; baseline.set(key, null); }
    }
  }
  remember();

  // Cross-tab safety (RT-01): the in-memory snapshots were taken at boot, and
  // persist() writes whole maps. When another tab grades, imports or resets, the
  // `storage` event fires first, so the next write from this tab carries the other
  // tab's data instead of resurrecting this tab's stale snapshot.
  function reload() {
    state.progress = ensureProgress(foldFamilyProgress(loadProgress(storage), familyHeadOf), derived.vocabulary);
    state.prefs = loadPrefs(storage);
    state.favorites = new Set([...foldFamilyIds(loadFavorites(storage), familyHeadOf)].filter(id => validIds.has(id)));
    state.history = loadHistory(storage);
    state.streak = loadStreak(storage);
    state.studyConfig = loadStudyConfig(storage);
    state.cefrSelection = loadCefrSelection(storage);
    state.flagged = new Set([...foldFamilyIds(loadFlagged(storage), familyHeadOf)].filter(id => validIds.has(id)));
    state.theme = loadTheme(storage, state.prefs);
    state.seenBadges = loadSeenBadges(storage);
    state.presentation = loadPresentation(storage);
    state.phraseProgress = loadPhraseProgress(storage);
    reloadExams();
    state.language = loadLanguage(storage);
    remember();
  }

  // The five stores one persist() writes, staged the same way an import is staged: the save
  // functions run against a recording proxy first, so the exact payloads are known before a
  // single real key changes. Keeping one list here means the live write and an import can never
  // drift apart.
  function stageAll(target) {
    return [
      saveProgress(state.progress, target),
      savePrefs(state.prefs, target),
      saveFavorites(state.favorites, target),
      saveHistory(state.history, target),
      saveStreak(state.streak, target)
    ];
  }

  // Returns whether every store was written; callers that report success must check it.
  //
  // A routine save used to be five independent setItem calls, so a quota refusal or a write
  // from another tab could land between them and leave a mixed store behind while the caller
  // was told the save had failed (or, worse, succeeded). It now goes through the same staged
  // commit an import uses: the payloads are recorded first, `commitStagedWrites` compares every
  // key with the value this tab last read, refuses ('conflict', nothing written) when another
  // tab changed one, preflights the quota, writes the shrinking keys first and rolls every key
  // back if a write still fails. That is optimistic concurrency over a store with no
  // transaction primitive - the window between the compare and the first write is narrowed,
  // not closed, and nothing here claims otherwise.
  //
  // `target` is either the live store or a storage the caller commits itself (the importer).
  function persist(target = storage) {
    if (!target) return fail(notifyFailure);
    if (target !== storage) {
      // A different storage is the importer's own staging object: it records these writes and
      // commits them as part of the import transaction, so the live-store conflict check would
      // compare the wrong keys.
      const ok = stageAll(target).every(Boolean);
      if (!ok) notifyFailure(LEARNER_STORE_FAILURE_MESSAGE);
      return ok;
    }
    if (!baselineReadable) return fail(notifyFailure);
    const writes = new Map();
    const recorder = {
      getItem: key => (storage ? storage.getItem(key) : null),
      setItem: (key, value) => { writes.set(key, String(value)); },
      removeItem: key => { writes.set(key, null); }
    };
    if (stageAll(recorder).every(Boolean) === false) return fail(notifyFailure);
    const committed = commitStagedWrites(storage, writes, baseline);
    if (committed === true) {
      remember();
      return true;
    }
    // 'conflict' means another tab changed a store after this tab read it. Adopt that tab's
    // data and report the failure, rather than overwriting it or claiming a save happened.
    if (committed === 'conflict') reload();
    return fail(notifyFailure);
  }

  // Advances the streak once per calendar day. The in-memory value is updated even
  // when the write fails: the streak is a display value, and its save result has
  // never been reported to the learner, so that behaviour is kept as it was.
  function updateStreak() {
    const now = clock();
    const today = dateKey(now);
    const streak = state.streak;
    if (streak.lastDate === today) return;
    const yesterdayDate = new Date(now.getTime());
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = dateKey(yesterdayDate);
    streak.current = streak.lastDate === yesterday ? streak.current + 1 : 1;
    streak.longest = Math.max(streak.longest, streak.current);
    streak.lastDate = today;
    saveStreak(streak, storage);
  }

  return { reload, persist, updateStreak };
}
