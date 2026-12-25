// Learning signals — the v1.1.0 E3 workstream (roadmap §9 Phase E).
//
// WHAT THIS IS. Four short statements about a word the learner is *already*
// studying, each derived only from numbers the app itself recorded:
//
//   overdue        the review date passed at least SIGNAL_RULES.overdueDays ago
//   recurringMiss  missed at least SIGNAL_RULES.recurringMisses times and the
//                  word is NOT in the weak list, so the dashboard did not show it
//   falseMastery   stored as `mastered` while still carrying misses
//   dormant        studied once, still `learning`, untouched for SIGNAL_RULES.dormantDays
//
// WHY IT IS ALLOWED. The roadmap requires every personalisation signal to show its
// evidence (answer 73), to be dismissible, and to default to off (DP-18). Nothing
// here estimates a skill level or changes the scheduler: the panel is a reading of
// stored counters, so a learner can check each line against the card itself.
//
// WHY THESE FOUR AND NOT MORE. A signal that repeats a figure already on the screen
// is noise, so `recurringMiss` deliberately excludes the words the "Từ yếu" spotlight
// already lists, and `overdue` excludes the "Đang đến hạn" metric by requiring the
// date to be *days* past rather than merely past.
//
// DISMISSAL SEMANTICS. A dismissal records the evidence it saw (the fingerprint),
// not the word. If the numbers move again the signal returns by itself, which is
// why there is no "restore dismissed signals" control to build, forget or test.
// Dismissals live in their own storage key and are deliberately NOT part of the v1
// progress backup: like the CEFR filter and the interface language they describe
// how this device presents the dashboard, not what the learner knows. Keeping them
// out of the backup is what allows this feature to ship without a schema change,
// a migration or a rollback document (§8.4 of the roadmap gates those on stored
// *learning* data changing shape).
//
// Tests: tests/study-signals.test.mjs (every rule, its boundary, the fingerprint
// return, hostile stored shapes, and the dismiss/reappear cycle).

import { STATES } from '../core/constants.js';
import { memorySafeStorage, readJson, writeJson } from '../core/state-and-storage.js';

export const SIGNAL_STORAGE_KEY = 'chuyen-anh.signals.v1';

export const SIGNAL_KINDS = Object.freeze(['overdue', 'recurringMiss', 'falseMastery', 'dormant']);

// The panel is a prompt to act, not a leaderboard. Five rows keeps it under one
// screen fold at 390x844 (the mobile viewport the accessibility audits use).
export const SIGNAL_LIMIT = 5;
export const SIGNALS_DEFAULT_ENABLED = false;

// Prefixed: the build concatenates every module into ONE scope, so a bare `DAY_MS`
// would collide with the constancy of the same name in domain/study-activity.js
// (scripts/check_app_modules.mjs refuses a duplicate top-level name for exactly that).
const SIGNAL_DAY_MS = 24 * 60 * 60 * 1000;

export const SIGNAL_RULES = Object.freeze({
  overdueDays: 3,
  recurringMisses: 2,
  dormantDays: 30,
  falseMasteryMisses: 2
});

// Ordered by how much they should interrupt the learner. `falseMastery` leads:
// it is the only signal that contradicts a figure the dashboard already shows
// as success, so leaving it last would bury the one line worth reading.
const KIND_RANK = Object.freeze({ falseMastery: 0, recurringMiss: 1, dormant: 2, overdue: 3 });

export const SIGNAL_LABELS = Object.freeze({
  overdue: { vi: 'Đã lỡ hạn ôn', en: 'Past its review date' },
  recurringMiss: { vi: 'Sai nhiều lần ngoài danh sách yếu', en: 'Missed repeatedly, off the weak list' },
  falseMastery: { vi: 'Đang đánh dấu thành thạo nhưng vẫn sai', en: 'Marked mastered but still missed' },
  dormant: { vi: 'Bỏ bê từ lâu', en: 'Untouched for a long time' }
});

/** The identity of one signal for one word: one row can only be dismissed once. */
export function signalKey(id, kind) {
  return `${kind}:${id}`;
}

function dayText(days, language) {
  return language === 'en'
    ? `${days} day${days === 1 ? '' : 's'}`
    : `${days} ngày`;
}

/**
 * The numbers a dismissal is bound to. A signal whose evidence changed is a
 * different claim, so it must be able to appear again without the learner
 * clearing anything.
 *
 * `evidenceValue` is therefore the WHOLE evidence tuple, not its headline number:
 * a `falseMastery` row says "missed 2 of 20 first-pass turns", and answering
 * correctly takes it to 2/21 — the same miss count, a different claim. Binding the
 * dismissal to the miss count alone kept suppressing a sentence the learner had
 * never seen (found in review), so each rule carries exactly the digits it prints.
 */
export function evidenceFingerprint(signal) {
  return `${signal.kind}:${signal.evidenceValue}`;
}

function push(list, entry) {
  if (entry) list.push(entry);
}

/**
 * Every signal the stored evidence supports, ranked and capped.
 *
 * `poolIds` is the set the learner is actually studying; passing nothing means
 * "no pool restriction" (used by the unit tests and by any caller that has already
 * narrowed the records). `rowsById` maps a word id to its row for the headword;
 * a missing row drops the signal rather than naming a word the learner cannot open.
 *
 * `limit` caps this list. The panel must NOT use it: dismissal happens after this call,
 * so capping here would mean a hidden row shrinks the panel instead of promoting the
 * next-ranked signal (and five dismissals could empty a panel that still has candidates).
 * `visibleSignals` applies the display cap after filtering; the default here is unlimited.
 */
// The first instant after `now` at which a time rule with anchor `anchor` and threshold
// `thresholdMs` could change its output: the threshold itself while it is not yet reached, then
// every whole-day boundary (the evidence text and the ranking both print whole elapsed days).
export function nextSignalChange(anchor, thresholdMs, now) {
  const elapsed = now - anchor;
  if (elapsed < thresholdMs) return anchor + thresholdMs;
  return anchor + (Math.floor(elapsed / SIGNAL_DAY_MS) + 1) * SIGNAL_DAY_MS;
}

/**
 * `validity` (optional object): receives `validUntil`, the earliest instant after `now` at which
 * this output can change. Every clock-dependent comparison reads only `now`, so a result computed
 * before `validUntil` is the result a fresh walk would produce at any time in [now, validUntil).
 * The dashboard uses it to skip the walk on a redraw that happens inside that window.
 */
export function evaluateStudySignals({ progress = null, poolIds = null, rowsById = null,
  language = 'vi', now = Date.now(), limit = null, validity = null } = {}) {
  if (validity && typeof validity === 'object') validity.validUntil = Infinity;
  if (!progress || typeof progress !== 'object' || Array.isArray(progress)) return [];
  const found = [];
  const noteChange = instant => {
    if (validity && typeof validity === 'object' && instant > now && instant < validity.validUntil) {
      validity.validUntil = instant;
    }
  };
  // With a pool, walk the pool (the words being studied) rather than every stored record; without one, every key.
  // The ranking below ends on the id, so the output does not depend on which of the two walks produced it (thread 23).
  const ids = poolIds ? poolIds : Object.keys(progress);
  for (const id of ids) {
    if (!Object.hasOwn(progress, id)) continue;
    // Same guard domain/pool-stats.js and domain/study-goal.js carry: a stored map
    // whose own key is `__proto__` is hostile input, not a word the learner knows.
    if (id === '__proto__') continue;
    const record = progress[id];
    if (!record || typeof record !== 'object') continue;
    if (record.state === STATES.NEW) continue; // nothing learned yet, nothing to signal
    const entry = rowsById ? rowsById.get(id) : { id, word: id };
    if (!entry) continue;
    const word = typeof entry.word === 'string' ? entry.word : null;
    if (!word) continue;
    const correctCount = Number.isFinite(record.correctCount) ? Math.max(0, Math.floor(record.correctCount)) : 0;
    const wrongCount = Number.isFinite(record.wrongCount) ? Math.max(0, Math.floor(record.wrongCount)) : 0;
    const lastReviewed = Number.isFinite(record.lastReviewed) ? record.lastReviewed : null;
    const nextReview = Number.isFinite(record.nextReview) ? record.nextReview : null;

    if (record.state === STATES.MASTERED && wrongCount >= SIGNAL_RULES.falseMasteryMisses) {
      push(found, { id, kind: 'falseMastery', word, strength: wrongCount,
        evidenceValue: `${wrongCount}/${correctCount + wrongCount}`,
        evidence: language === 'en'
          ? `Recorded as mastered, yet missed ${wrongCount} of ${correctCount + wrongCount} first-pass turns.`
          : `Đang ở mức Thành thạo nhưng đã sai ${wrongCount}/${correctCount + wrongCount} lượt chấm đầu.` });
      // A word cannot also be "dormant" or "overdue" in the same row: the first
      // signal is the actionable one, and stacking two lines for one word reads
      // as two problems when the learner has one.
      continue;
    }
    if (record.state !== STATES.WEAK && wrongCount >= SIGNAL_RULES.recurringMisses) {
      push(found, { id, kind: 'recurringMiss', word, strength: wrongCount,
        // the state is printed too: a word that later becomes weak stops being a
        // recurring-miss-off-the-list claim, and the old row must not suppress that.
        evidenceValue: `${wrongCount}:${record.state}`,
        // "not currently", never "never": `wrongCount` survives a move back to `learning`,
        // so the stored record supports a claim about NOW and not about history.
        evidence: language === 'en'
          ? `Missed ${wrongCount} times and not currently listed under "weak words" (state: ${record.state}).`
          : `Đã sai ${wrongCount} lần mà không nằm trong danh sách Từ yếu (trạng thái: ${record.state}).` });
      continue;
    }
    // Both time rules are noted before either is tested, so the validity window covers
    // every record that reaches them, whichever branch it takes.
    if (lastReviewed !== null && record.state === STATES.LEARNING) {
      noteChange(nextSignalChange(lastReviewed, SIGNAL_RULES.dormantDays * SIGNAL_DAY_MS, now));
    }
    if (nextReview !== null) {
      noteChange(nextSignalChange(nextReview, SIGNAL_RULES.overdueDays * SIGNAL_DAY_MS, now));
    }
    if (record.state === STATES.LEARNING && lastReviewed !== null
      && now - lastReviewed >= SIGNAL_RULES.dormantDays * SIGNAL_DAY_MS) {
      const idleDays = Math.floor((now - lastReviewed) / SIGNAL_DAY_MS);
      push(found, { id, kind: 'dormant', word, strength: idleDays,
        evidenceValue: `${idleDays}/${correctCount + wrongCount}`,
        evidence: language === 'en'
          ? `Studied ${correctCount + wrongCount} times, last practised ${idleDays} days ago.`
          : `Đã học ${correctCount + wrongCount} lượt, lần luyện cuối cách đây ${idleDays} ngày.` });
      continue;
    }
    if (nextReview !== null && now - nextReview >= SIGNAL_RULES.overdueDays * SIGNAL_DAY_MS) {
      const lateDays = Math.floor((now - nextReview) / SIGNAL_DAY_MS);
      push(found, { id, kind: 'overdue', word, strength: lateDays,
        evidenceValue: `${lateDays}`,
        // `lastReviewed` is written only when an ANSWER is graded. A learner who opens the card and
        // walks away leaves it untouched, so the record cannot support "not opened" — the sentence
        // claims only what the field actually holds, in both languages.
        evidence: language === 'en'
          ? `Due ${lateDays} days ago and not reviewed since.`
          : `Đến hạn từ ${lateDays} ngày trước và chưa được ôn lại.` });
    }
  }
  found.sort((a, b) => (KIND_RANK[a.kind] - KIND_RANK[b.kind]) || (b.strength - a.strength)
    || a.word.localeCompare(b.word, 'en') || String(a.id).localeCompare(String(b.id)));
  // `label` and `dismissKey` are resolved last, so the ranking above never reads a
  // translated string (a locale-dependent sort would reorder rows when the
  // interface language changes).
  const cap = limit === null || limit === undefined ? found.length : Math.max(0, Number(limit) || 0);
  return found.slice(0, cap).map(signal => ({
    ...signal,
    label: SIGNAL_LABELS[signal.kind][language === 'en' ? 'en' : 'vi'],
    dismissKey: signalKey(signal.id, signal.kind),
    // Carried on the row so the view can hand it back when Hide is pressed. The dashboard
    // used to send only the key, and `main.js` then re-read the CURRENT evidence: a row that
    // said "3 days late" at render time could be dismissed on "4 days late" without the
    // learner ever seeing 4. Hide applies to what was on screen, so the fingerprint the
    // screen showed travels with the click.
    fingerprint: evidenceFingerprint(signal)
  }));
}

/**
 * Stored dismissals: `{ [signalKey]: { fingerprint, at } }`.
 *
 * Anything unreadable becomes empty rather than throwing, because this is a
 * display preference: losing it must never block the dashboard. A value written by
 * a future app version is dropped rather than trusted.
 */
export function sanitizeSignalDismissals(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const clean = {};
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(value, key)) continue;
    const row = value[key];
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const kind = key.split(':')[0];
    // An unknown kind cannot be re-displayed by this version, and a key without a
    // word id would suppress nothing: both are dropped instead of stored forever.
    // The kind class is `[A-Za-z]` because two kinds are camelCase — `[a-z]+` here
    // silently discarded every `recurringMiss:` and `falseMastery:` dismissal, so the
    // Hide button appeared to do nothing for the two most useful signals.
    if (!SIGNAL_KINDS.includes(kind) || !/^[A-Za-z]+:.+$/.test(key)) continue;
    if (typeof row.fingerprint !== 'string' || !row.fingerprint) continue;
    const at = Number.isFinite(row.at) && row.at >= 0 ? Math.floor(row.at) : 0;
    clean[key] = { fingerprint: row.fingerprint, at };
  }
  return clean;
}

export function loadSignalDismissals(storage = memorySafeStorage()) {
  return sanitizeSignalDismissals(readJson(storage, SIGNAL_STORAGE_KEY, {}));
}

export function saveSignalDismissals(dismissals, storage = memorySafeStorage()) {
  return writeJson(storage, SIGNAL_STORAGE_KEY, sanitizeSignalDismissals(dismissals));
}

/**
 * Rows still worth showing: a dismissal only suppresses the evidence it saw, and the
 * panel is filled to `limit` from the ranked list AFTER that filtering — so hiding the
 * top row promotes the next candidate instead of leaving a gap.
 */
export function visibleSignals(signals, dismissals = {}, limit = SIGNAL_LIMIT) {
  const dismissed = dismissals && typeof dismissals === 'object' ? dismissals : {};
  const kept = signals.filter(signal => {
    const row = dismissed[signalKey(signal.id, signal.kind)];
    return !row || row.fingerprint !== evidenceFingerprint(signal);
  });
  const cap = limit === null || limit === undefined ? kept.length : Math.max(0, Number(limit) || 0);
  return kept.slice(0, cap);
}

/**
 * Reuses the dashboard's signal list while nothing it reads has changed. `key` carries every input:
 * the progress object and its generation, the pool's id set, the deck index, the language, the
 * dismissals object (rebound on every dismissal), and the clock. `compute(key, validity)` is the walk.
 * A result is reused only when every identity matches and `now` is inside the window the walk
 * reported (`validity.validUntil`, see `evaluateStudySignals`).
 */
export function createSignalsCache(compute) {
  let memo = null;
  return function cachedSignals(key) {
    const m = memo;
    if (m && m.progress === key.progress && m.generation === key.generation
      && m.poolIds === key.poolIds && m.rowsById === key.rowsById && m.language === key.language
      && m.dismissals === key.dismissals && key.now >= m.computedAt && key.now < m.validUntil) {
      return m.rows;
    }
    const validity = {};
    const rows = compute(key, validity);
    memo = {
      progress: key.progress, generation: key.generation, poolIds: key.poolIds, rowsById: key.rowsById,
      language: key.language, dismissals: key.dismissals, computedAt: key.now,
      validUntil: validity.validUntil ?? key.now, rows
    };
    return rows;
  };
}

/** Immutable update: the caller re-renders from the returned map. */
export function dismissSignal(dismissals, signal, now = Date.now()) {
  const next = { ...(dismissals && typeof dismissals === 'object' ? dismissals : {}) };
  // Nothing to key means nothing to hide. Returning the input untouched beats storing
  // a row no signal can ever match (and keeps the caller from throwing on a stale
  // button after a data change).
  if (!signal || typeof signal !== 'object' || !signal.id || !SIGNAL_KINDS.includes(signal.kind)) return next;
  next[signalKey(signal.id, signal.kind)] = {
    fingerprint: evidenceFingerprint(signal),
    at: Number.isFinite(now) ? Math.floor(now) : 0
  };
  return sanitizeSignalDismissals(next);
}
