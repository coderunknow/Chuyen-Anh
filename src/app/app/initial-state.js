import { loadLanguage, readJson } from '../core/state-and-storage.js';
import { isArchivedEntry } from '../domain/archive-tags.js';
import { loadCefrSelection, saveCefrSelection } from '../domain/cefr.js';
import { loadPhraseProgress } from '../domain/phrases.js';
import { SESSION_SIZES, STUDY_STORAGE_KEYS } from '../domain/study-config.js';
import { ensureProgress, familyHeadMap, foldFamilyIds, foldFamilyProgress, loadProgress } from '../domain/scheduler.js';
import { loadFavorites, loadHistory, loadPrefs, loadStreak } from '../storage/learner-data.js';
import { PRESENTATION_STORAGE_KEY, loadFlagged, loadPresentation, loadSeenBadges, loadStudyConfig, loadTheme, sanitizeStudyConfig, saveFlagged, savePresentation, saveStudyConfig } from '../storage/study-settings.js';
import { loadTelemetryConsent, loadTelemetryLog } from '../services/telemetry.js';

// Boot-time application state for createApp. Everything here is read once, from
// explicit inputs: the vocabulary rows, the phrase bank result and a storage handle.
// createApp keeps the asynchronous loads (vocabulary, phrases), the error screen,
// every handler, and the runtime reload of the learner stores. The order of the
// reads and of the boot-time write-backs below is the order createApp used before
// this module existed; it matters because a later read can depend on an earlier
// write-back.

// Derived vocabulary views from the full row list. Rows that share another
// headword's root are kept in the data as an audit record but are not headwords:
// the app shows and schedules only active rows. `vocabulary` stays the full
// headword list (IDs, stored progress, backups and search must survive curation).
// `deck` is what the app teaches and counts.
export function deriveVocabularyViews(rows) {
  const familyHeadOf = familyHeadMap(rows);
  const vocabulary = rows.filter(entry => !entry.familyHead);
  const archivedIds = new Set(vocabulary.filter(isArchivedEntry).map(entry => entry.id));
  const deck = vocabulary.filter(entry => !archivedIds.has(entry.id));
  const deckIds = new Set(deck.map(entry => entry.id));
  const validIds = new Set(vocabulary.map(entry => entry.id));
  return { familyHeadOf, vocabulary, archivedIds, deck, deckIds, validIds };
}

// `phraseBank` is `{ data, version }` from loadPhrases(), or the empty default when
// that load failed; `phraseBankError` carries the failure text for its own view.
// A damaged phrase block must not stop the flashcard app from booting.
//
// Returns a fresh object. Nothing here is shared with a caller after return, so the
// caller decides which values become mutable bindings.
// A storage handle that throws is a supported state, not a fault to propagate: the browser
// can deny site data entirely (Safari "Block All Cookies", a partitioned third-party frame,
// `dom.storage.enabled=false`) and then even reading a property throws. The record loaders
// already fall back through `readJson`; these probes decide whether a one-time repair write is
// needed, and an unreadable store answers "no" to every question. Without this, the boot path
// itself threw before anything was rendered, which is exactly the permanent-splash class
// DEF-06 fixed at the shell level - the shell can now disclose it, but it should not happen.
const probe = (storage, key) => {
  try { return storage?.getItem?.(key) ?? null; }
  catch { return null; }
};

export function buildInitialAppState({ rows, phraseBank, phraseBankError = '', storage }) {
  const views = deriveVocabularyViews(rows);
  const { familyHeadOf, vocabulary, validIds } = views;
  const phrases = phraseBank.data;

  const language = loadLanguage(storage);
  const progress = ensureProgress(foldFamilyProgress(loadProgress(storage), familyHeadOf), vocabulary);
  const prefs = loadPrefs(storage);
  const favorites = new Set([...foldFamilyIds(loadFavorites(storage), familyHeadOf)].filter(id => validIds.has(id)));
  const history = loadHistory(storage);
  const streak = loadStreak(storage);
  // Separate, versioned stores: none of these can prevent the app from booting,
  // and none of them is part of the v1 progress/prefs contract.
  let studyConfig = loadStudyConfig(storage);
  // The CEFR study filter is loaded beside the study config and written back
  // once, so a reload restores exactly the levels the learner chose.
  const cefrSelection = loadCefrSelection(storage);
  if (probe(storage, STUDY_STORAGE_KEYS.cefr) === null) {
    saveCefrSelection(cefrSelection, storage);
  }
  if (!probe(storage, STUDY_STORAGE_KEYS.study) && SESSION_SIZES.includes(prefs.sessionSize)) {
    // A profile created before beta5 has only the v1 session-size preference;
    // adopt it instead of resetting the learner to the new default of 20.
    studyConfig = sanitizeStudyConfig({ ...studyConfig, size: prefs.sessionSize });
  }
  // Write the resolved configuration once, so a reload restores exactly what the
  // last session used and a wiped profile starts from an explicit stored value
  // instead of an implicit default. A storage failure must not block booting.
  if (probe(storage, STUDY_STORAGE_KEYS.study) !== JSON.stringify(studyConfig)) {
    saveStudyConfig(studyConfig, storage);
  }
  const flagged = new Set([...foldFamilyIds(loadFlagged(storage), familyHeadOf)].filter(id => validIds.has(id)));
  if (probe(storage, STUDY_STORAGE_KEYS.flagged) === null) {
    // An explicit empty list keeps "no hard words yet" distinguishable from
    // "this browser cannot store the list", and keeps a restored device's
    // storage shape identical to a device that never had one.
    saveFlagged(flagged, storage);
  }
  const theme = loadTheme(storage, prefs);
  const seenBadges = loadSeenBadges(storage);
  // Display-only preferences. A damaged record falls back to the documented
  // defaults instead of blocking the app, like the other versioned stores.
  const presentation = loadPresentation(storage);
  // A record that had to be sanitised is written back once, so the learner's
  // next reload does not re-derive the same fallback. Storage failure is not a
  // reason to block boot: the in-memory preference is already resolved.
  if (JSON.stringify(readJson(storage, PRESENTATION_STORAGE_KEY, null)) !== JSON.stringify(presentation)) {
    savePresentation(presentation, storage);
  }
  // Store the repaired record once, so a damaged value is corrected on disk
  // instead of being re-sanitised at every boot (the same rule the study
  // configuration follows). A storage failure must not block the app.
  if (probe(storage, PRESENTATION_STORAGE_KEY) !== JSON.stringify(presentation)) {
    savePresentation(presentation, storage);
  }
  // Opt-in diagnostics. Nothing is read, written or timed before consent, and a
  // storage failure degrades to "no log" rather than blocking the app.
  const telemetryConsent = loadTelemetryConsent(storage);
  const telemetryLog = telemetryConsent.enabled ? loadTelemetryLog(storage) : [];
  // Phrase practice state: its own key, its own counters. It never reads or
  // writes the word progress above.
  const phraseProgress = loadPhraseProgress(storage);

  return {
    ...views,
    phrases,
    phraseBankError,
    language,
    progress,
    prefs,
    favorites,
    history,
    streak,
    studyConfig,
    cefrSelection,
    flagged,
    theme,
    seenBadges,
    presentation,
    telemetryConsent,
    telemetryLog,
    phraseProgress
  };
}
