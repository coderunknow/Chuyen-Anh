import { loadLanguage } from '../core/state-and-storage.js';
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

export function createLearnerStores({
  storage,
  state,
  derived,
  reloadExams = () => {},
  notifyFailure = () => {},
  clock = () => new Date()
}) {
  const { familyHeadOf, validIds } = derived;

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
  }

  // Returns whether every store was written; callers that report success must check
  // it. `target` lets the importer stage the same five writes into a transaction
  // instead of the live store. A failed save is reported once, through notifyFailure.
  function persist(target = storage) {
    const ok = [
      saveProgress(state.progress, target),
      savePrefs(state.prefs, target),
      saveFavorites(state.favorites, target),
      saveHistory(state.history, target),
      saveStreak(state.streak, target)
    ].every(Boolean);
    if (!ok) notifyFailure(LEARNER_STORE_FAILURE_MESSAGE);
    return ok;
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
