import { memorySafeStorage, readJson, writeJson } from '../core/state-and-storage.js';
import { EXERCISE_ORDER, SESSION_SIZES, STUDY_GROUP_ORDER, STUDY_SCOPES, STUDY_STORAGE_KEYS, defaultStudyConfig } from '../domain/study-config.js';
import { sanitizeDailyGoal } from '../domain/study-goal.js';

export const THEMES = Object.freeze(['system', 'light', 'dark']);

export function sanitizeStudyConfig(value) {
  const base = defaultStudyConfig();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  const groups = {};
  for (const group of STUDY_GROUP_ORDER) {
    groups[group] = value.groups && typeof value.groups === 'object' && !Array.isArray(value.groups)
      ? value.groups[group] !== false
      : base.groups[group];
  }
  // A configuration with every group switched off cannot build a session; it is
  // restored to the default rather than silently kept as an empty filter.
  const enabledGroups = STUDY_GROUP_ORDER.filter(group => groups[group]);
  const normalizedGroups = enabledGroups.length ? groups : base.groups;
  const focus = STUDY_GROUP_ORDER.includes(value.focus) ? value.focus : base.focus;
  const exercises = {};
  for (const type of EXERCISE_ORDER) {
    exercises[type] = value.exercises && typeof value.exercises === 'object' && !Array.isArray(value.exercises)
      ? value.exercises[type] === true
      : base.exercises[type];
  }
  if (!EXERCISE_ORDER.some(type => exercises[type])) Object.assign(exercises, base.exercises);
  const sizeValue = Number(value.size);
  const size = SESSION_SIZES.includes(sizeValue) ? sizeValue : base.size;
  const minutesValue = Number(value.timerMinutes);
  const timerMinutes = Number.isFinite(minutesValue)
    ? Math.min(60, Math.max(0, Math.floor(minutesValue))) : base.timerMinutes;
  // An unreadable or older value falls back to the default scope, so an
  // existing profile keeps the combined study it already had.
  const scope = STUDY_SCOPES.includes(value.scope) ? value.scope : base.scope;
  return {
    groups: normalizedGroups,
    focus,
    exercises,
    size,
    scope,
    timed: value.timed === true,
    timerMinutes,
    // The daily goal is clamped on load, so a stored value above the cap or a
    // non-numeric one degrades to a valid goal rather than being dropped.
    dailyGoal: sanitizeDailyGoal(value?.dailyGoal)
  };
}

export function loadStudyConfig(storage = memorySafeStorage()) {
  return sanitizeStudyConfig(readJson(storage, STUDY_STORAGE_KEYS.study, null));
}

export function saveStudyConfig(config, storage = memorySafeStorage()) {
  return writeJson(storage, STUDY_STORAGE_KEYS.study, sanitizeStudyConfig(config));
}

export function loadFlagged(storage = memorySafeStorage()) {
  const value = readJson(storage, STUDY_STORAGE_KEYS.flagged, []);
  return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
}

export function saveFlagged(flagged, storage = memorySafeStorage()) {
  const values = flagged && typeof flagged[Symbol.iterator] === 'function' ? [...flagged] : [];
  return writeJson(storage, STUDY_STORAGE_KEYS.flagged, values.filter(id => typeof id === 'string'));
}

export function loadTheme(storage = memorySafeStorage(), prefs = null) {
  try {
    const stored = storage?.getItem(STUDY_STORAGE_KEYS.theme);
    if (THEMES.includes(stored)) return stored;
  } catch { /* a blocked storage keeps the documented default */ }
  // A v1 profile only knew a dark-mode boolean: honour it as an explicit choice
  // instead of overriding it with the system preference.
  return prefs?.darkMode === true ? 'dark' : 'system';
}

export function saveTheme(theme, storage = memorySafeStorage()) {
  if (!THEMES.includes(theme) || !storage) return false;
  try {
    storage.setItem(STUDY_STORAGE_KEYS.theme, theme);
    return true;
  } catch {
    return false;
  }
}

export function resolveTheme(theme, prefersDark = false) {
  if (theme === 'light' || theme === 'dark') return theme;
  return prefersDark ? 'dark' : 'light';
}

export function loadSeenBadges(storage = memorySafeStorage()) {
  const value = readJson(storage, STUDY_STORAGE_KEYS.badges, []);
  return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
}

export function saveSeenBadges(seen, storage = memorySafeStorage()) {
  const values = seen && typeof seen[Symbol.iterator] === 'function' ? [...seen] : [];
  return writeJson(storage, STUDY_STORAGE_KEYS.badges, values.filter(id => typeof id === 'string'));
}

/* ---------------------------------------------------------------------------
 * Presentation preferences: how a meaning is shown, and which interface skin
 * is drawn. Both are display-only: neither is read by the scheduler, the
 * grading rules, the state transitions or the statistics, and neither is part
 * of the v1 progress/prefs backup contract (they travel with the theme).
 * ------------------------------------------------------------------------- */
export const PRESENTATION_STORAGE_KEY = 'chuyen-anh.presentation.v1';

export const MEANING_MODES = Object.freeze({ SHOW: 'show', HIDE: 'hide' });
export const INTERFACE_MODES = Object.freeze({ CLASSIC: 'classic', MODERN: 'modern' });

// Classic is the default on purpose: an existing profile must not have its
// interface (or the meaning it expects to see) changed under it by an upgrade.
// Modern is one click away, in the top bar and in Settings. `meanings: 'hide'`
// means "hide the answer before retrieval": the first-look stage is skipped and
// passive lists print no gloss, while every clue a question needs stays visible.
export const DEFAULT_PRESENTATION = Object.freeze({
  meanings: MEANING_MODES.SHOW,
  interface: INTERFACE_MODES.CLASSIC
});

export function sanitizePresentation(value) {
  const base = { ...DEFAULT_PRESENTATION };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  const meanings = Object.values(MEANING_MODES).includes(value.meanings) ? value.meanings : base.meanings;
  const skin = Object.values(INTERFACE_MODES).includes(value.interface) ? value.interface : base.interface;
  return { meanings, interface: skin };
}

export function loadPresentation(storage = memorySafeStorage()) {
  return sanitizePresentation(readJson(storage, PRESENTATION_STORAGE_KEY, null));
}

export function savePresentation(presentation, storage = memorySafeStorage()) {
  return writeJson(storage, PRESENTATION_STORAGE_KEY, sanitizePresentation(presentation));
}
