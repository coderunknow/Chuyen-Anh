// Commits a validated learner-data import as one all-or-nothing storage step.
//
// The importer validates the file and updates memory first (validateImportPayload, then the
// in-memory state). This module owns the one part that can lose data: writing every changed
// key to storage. Writes are staged, then committed together; a failed write or commit leaves
// the stored values as they were, and the caller reloads memory from storage.
//
// Extracted from the createApp closure so the commit and its rollback can be tested in Node
// with a fake storage (tests/learner-import.test.mjs). The write order and the staging are the
// same as before the extraction.
import { savePhraseProgress } from '../domain/phrases.js';
import { saveProgress } from '../domain/scheduler.js';
import { createWriteStaging } from '../core/state-and-storage.js';
import { saveFavorites, saveHistory, savePrefs, saveStreak } from './learner-data.js';
import { saveFlagged, saveSeenBadges, saveStudyConfig } from './study-settings.js';

// `state` holds the values to write. `writePhrases` is false when the file had no phrase
// block, so the stored phrase progress is left alone.
//
// Returns { persisted, committed }:
//   persisted  - every key was accepted by the staging layer (false: nothing was committed)
//   committed  - the staged set was written to storage (true), or the commit reported
//                'rollback-failed' / false. Only `persisted && committed === true` is success.
export function commitLearnerImport(realStorage, state, prebuiltStaging = null) {
  // The staging is normally the caller's, created BEFORE the confirmation dialog so that its baseline is the
  // storage this tab last had a chance to read (see `createWriteStaging().preload`). Building a fresh one
  // here would capture the baseline after any other tab's write and make the conflict check unfireable.
  const staged = prebuiltStaging || createWriteStaging(realStorage);
  if (state.writePhrases) savePhraseProgress(state.phraseProgress, staged.storage);
  saveStudyConfig(state.studyConfig, staged.storage);
  saveFlagged(state.flagged, staged.storage);
  saveSeenBadges(state.seenBadges, staged.storage);
  const persisted = [
    saveProgress(state.progress, staged.storage),
    savePrefs(state.prefs, staged.storage),
    saveFavorites(state.favorites, staged.storage),
    saveHistory(state.history, staged.storage),
    saveStreak(state.streak, staged.storage),
  ].every(Boolean);
  if (!persisted) return { persisted: false, committed: false };
  const committed = staged.commit();
  return { persisted: true, committed };
}

export function importSucceeded(outcome) {
  return outcome.persisted === true && outcome.committed === true;
}
