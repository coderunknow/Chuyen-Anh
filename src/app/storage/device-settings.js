import { LANGUAGE_STORAGE_KEY, createWriteStaging, memorySafeStorage, saveLanguage } from '../core/state-and-storage.js';
import { CEFR_LEVELS, CEFR_SELECTION_VERSION, sanitizeCefrSelection, saveCefrSelection } from '../domain/cefr.js';
import { STUDY_STORAGE_KEYS } from '../domain/study-config.js';
import { INTERFACE_MODES, MEANING_MODES, PRESENTATION_STORAGE_KEY, THEMES, sanitizePresentation, savePresentation, saveTheme } from './study-settings.js';

/* ------------------- device-local settings export (v1) -------------------- */
// The progress backup deliberately does not carry the CEFR filter, the theme or
// the interface language: they describe *this device*, not the learner's study
// record, and folding them into a 674-byte study bundle would change the v1
// contract for everyone who ever wrote one. They still deserve a way to travel,
// so they get their own small, explicitly versioned file.
//
// Import semantics: **replace**, all-or-nothing. A device-settings file is a
// description of one device's interface, not a mergeable log - there is no
// meaningful union of "dark" and "light", and merging a CEFR list with another
// device's list would invent a filter neither device ever had. Replacement is
// also what makes the operation explainable in one sentence to the learner, and
// it is safe because every applied value was validated first and the previous
// values are restored if the write fails.
export const DEVICE_SETTINGS_FORMAT = 'chuyen-anh-device-settings';
export const DEVICE_SETTINGS_VERSION = 1;
// This file holds four small preferences, so anything approaching a megabyte is
// not one of ours. Refusing before reading matters: `file.text()` would load the
// whole selection into memory first and could hang the tab, which is why the size
// is checked on the File, not on the parsed result.
export const DEVICE_SETTINGS_MAX_BYTES = 64 * 1024;
// A progress backup is one JSON object (progress, prefs, favourites, session
// history, streak). 4 MiB is the same bound the exam-history importer uses and
// is far above any real backup; the point is that an oversized or malformed
// file is rejected by `file.size` BEFORE `file.text()` can allocate it on the
// main thread. The validator enforces the same bound for non-UI callers.
export const PROGRESS_BACKUP_MAX_BYTES = 4 * 1024 * 1024;

// The exact set this file may carry. Anything else in the object is ignored on
// read (a newer writer may add fields) and never written on export.
export function deviceSettingsSnapshot({ cefrSelection, theme, language, presentation } = {}) {
  const selection = sanitizeCefrSelection(cefrSelection);
  return {
    cefr: { levels: [...selection.levels], unclassified: selection.unclassified === true },
    theme: THEMES.includes(theme) ? theme : 'system',
    language: language === 'en' ? 'en' : 'vi',
    // `presentation` is device-local too (interface skin and whether meanings are
    // shown). It is included because leaving it out would make a restore produce a
    // device that looks like neither the old nor the new one.
    presentation: sanitizePresentation(presentation)
  };
}

export function exportDeviceSettings(input) {
  return {
    app: DEVICE_SETTINGS_FORMAT,
    version: DEVICE_SETTINGS_VERSION,
    exportedAt: new Date().toISOString(),
    settings: deviceSettingsSnapshot(input)
  };
}

// Throws with a translated message: the caller shows it verbatim, and a silent
// `{ok:false}` would leave the learner without a reason. Nothing here writes.
export function validateDeviceSettingsPayload(payload, translate = text => text) {
  // A caller holding raw text is capped the same way the UI caps the File, so the
  // limit cannot be bypassed by calling the validator directly.
  if (typeof payload === 'string' && new TextEncoder().encode(payload).length > DEVICE_SETTINGS_MAX_BYTES) {
    throw new Error(translate('Tệp cài đặt quá lớn.'));
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(translate('Tệp cài đặt phải là một đối tượng JSON.'));
  }
  if (payload.app !== DEVICE_SETTINGS_FORMAT) {
    throw new Error(translate('Tệp này không phải bản sao cài đặt thiết bị của Chuyên Anh.'));
  }
  // An unknown version is refused rather than guessed at: a future file may mean
  // something different by the same field names, and applying it half-way is how
  // a restore silently produces a device nobody configured.
  if (payload.version !== DEVICE_SETTINGS_VERSION) {
    throw new Error(translate('Tệp cài đặt có phiên bản không được hỗ trợ.'));
  }
  const settings = payload.settings;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error(translate('Tệp cài đặt thiếu phần cài đặt.'));
  }
  // Every field is required. This is deliberate: a file that omits `theme` is a
  // file written by something other than this exporter, and filling the gap with
  // a default would overwrite a real setting with a guess.
  for (const field of ['cefr', 'theme', 'language', 'presentation']) {
    if (!Object.hasOwn(settings, field)) throw new Error(translate('Tệp cài đặt thiếu trường bắt buộc.'));
  }
  const cefr = settings.cefr;
  if (!cefr || typeof cefr !== 'object' || Array.isArray(cefr) || !Array.isArray(cefr.levels)) {
    throw new Error(translate('Bộ lọc CEFR trong tệp không hợp lệ.'));
  }
  if (cefr.levels.some(level => typeof level !== 'string' || !CEFR_LEVELS.includes(level.toUpperCase()))) {
    throw new Error(translate('Bộ lọc CEFR trong tệp có mức không hợp lệ.'));
  }
  if (typeof cefr.unclassified !== 'boolean') {
    throw new Error(translate('Bộ lọc CEFR trong tệp thiếu trạng thái "chưa phân loại".'));
  }
  if (!THEMES.includes(settings.theme)) {
    throw new Error(translate('Giao diện trong tệp không hợp lệ.'));
  }
  if (!['vi', 'en'].includes(settings.language)) {
    throw new Error(translate('Ngôn ngữ trong tệp không hợp lệ.'));
  }
  const presentation = settings.presentation;
  if (!presentation || typeof presentation !== 'object' || Array.isArray(presentation)
    || !Object.values(MEANING_MODES).includes(presentation.meanings)
    || !Object.values(INTERFACE_MODES).includes(presentation.interface)) {
    throw new Error(translate('Kiểu hiển thị trong tệp không hợp lệ.'));
  }
  // Normalise so the caller applies exactly what was validated, not the raw object.
  return {
    cefrSelection: sanitizeCefrSelection({
      version: CEFR_SELECTION_VERSION,
      levels: [...new Set(cefr.levels.map(level => level.toUpperCase()))],
      unclassified: cefr.unclassified
    }),
    theme: settings.theme,
    language: settings.language,
    presentation: sanitizePresentation(presentation)
  };
}

// Applies validated settings atomically. Returns 'ok', 'write-failed',
// 'conflict' (a key changed in another tab; nothing written) or 'rollback-failed'; the caller distinguishes a clean refusal from a store that
// may now be half written, because only the first can be retried safely.
export function applyDeviceSettings(settings, storage = memorySafeStorage()) {
  const expected = [
    STUDY_STORAGE_KEYS.cefr, STUDY_STORAGE_KEYS.theme, LANGUAGE_STORAGE_KEY, PRESENTATION_STORAGE_KEY
  ];
  const staged = createWriteStaging(storage);
  saveCefrSelection(settings.cefrSelection, staged.storage);
  saveTheme(settings.theme, staged.storage);
  saveLanguage(settings.language, staged.storage);
  savePresentation(settings.presentation, staged.storage);
  // A saver refuses an invalid value by not staging a write at all, and the
  // staging layer cannot tell "refused" from "nothing to change". Without this
  // check an invalid theme would report 'ok' after writing the other three
  // stores - a partial application dressed as a success. The UI validates first,
  // but this function is exported and its contract is all-or-nothing.
  if (!expected.every(key => staged.writes.has(key))) return 'write-failed';
  const committed = staged.commit();
  if (committed === true) return 'ok';
  if (committed === 'rollback-failed' || committed === 'conflict') return committed;
  return 'write-failed';
}
