import { STATES } from '../core/constants.js';
import { STORAGE_KEYS, VALID_STATES, XP_AWARD_STORAGE_KEY, memorySafeStorage, readJson, writeJson } from '../core/state-and-storage.js';

export function createInitialProgress(id, now = Date.now()) {
  return {
    id: String(id),
    state: STATES.NEW,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewed: null,
    nextReview: now,
    interval: 0,
    ease: 2.5,
    difficulty: 0
  };
}

export function deriveStudiedState({ correctCount, wrongCount, streak, interval }) {
  if (wrongCount > 0 && streak === 0) return STATES.WEAK;
  if (interval >= 21 && correctCount >= 5 && streak >= 3) return STATES.MASTERED;
  if (streak >= 2 && (correctCount >= 3 || interval >= 2)) return STATES.REVIEW;
  return STATES.LEARNING;
}

export function sanitizeProgress(value, id, now = Date.now()) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const numeric = ['correctCount', 'wrongCount', 'streak', 'nextReview', 'interval', 'ease', 'difficulty', 'xpAwards'];
  if (numeric.some(key => value[key] !== undefined && (!Number.isFinite(value[key]) || value[key] < 0))) return null;
  const correctCount = Math.floor(value.correctCount || 0);
  const wrongCount = Math.floor(value.wrongCount || 0);
  const streak = Math.floor(value.streak || 0);
  const lastReviewed = Number.isFinite(value.lastReviewed) ? value.lastReviewed : null;
  const nextReview = Number.isFinite(value.nextReview) ? value.nextReview : now;
  const interval = Math.min(180, value.interval || 0);
  const ease = Math.min(2.8, Math.max(1.3, value.ease || 2.5));
  const difficulty = Math.min(1, Math.max(0, value.difficulty || 0));
  // GM-02: the one-time XP award for this word. Kept on the record so it survives reloads,
  // backups and later wrong answers; it is never recomputed from counts.
  const xpAwards = Math.floor(value.xpAwards || 0);
  const hasGradedHistory = correctCount > 0 || wrongCount > 0;
  const hasScheduleEvidence = hasGradedHistory || lastReviewed !== null || interval > 0 || streak > 0 || xpAwards > 0;

  // Unstudied entries (or ungraded `new` entries carrying stale seed metadata)
  // always normalize cleanly to `new` so every session mode treats them identically.
  if (!hasScheduleEvidence || (value.state === STATES.NEW && !hasGradedHistory)) {
    const fresh = {
      id: String(id),
      state: STATES.NEW,
      correctCount: 0,
      wrongCount: 0,
      streak: 0,
      lastReviewed: null,
      nextReview,
      interval: 0,
      ease: 2.5,
      difficulty: 0
    };
    // An award is a fact about the past, not about the schedule: a word that was rewarded and then
    // reset, or a row imported without its history, keeps the marker so it is never paid twice.
    if (xpAwards > 0) fresh.xpAwards = xpAwards;
    return fresh;
  }

  // Legacy studied entries without a valid state (or stuck on `new` despite real
  // graded answers) derive their studied state instead of resetting to `new`.
  const state = VALID_STATES.has(value.state) && value.state !== STATES.NEW
    ? value.state
    : deriveStudiedState({ correctCount, wrongCount, streak, interval });

  const record = {
    id: String(id),
    state,
    correctCount,
    wrongCount,
    streak,
    lastReviewed,
    nextReview,
    interval,
    ease,
    difficulty
  };
  if (xpAwards > 0) record.xpAwards = xpAwards;
  return record;
}

// Award markers, read from their own key. Returns a plain { id: count } map of positive integers.
function readXpAwardMarkers(storage) {
  const raw = readJson(storage, XP_AWARD_STORAGE_KEY, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [id, count] of Object.entries(raw)) {
    if (Number.isFinite(count) && count > 0) out[id] = Math.floor(count);
  }
  return out;
}

export function loadProgress(storage = memorySafeStorage()) {
  const raw = readJson(storage, STORAGE_KEYS.progress, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const markers = readXpAwardMarkers(storage);
  return Object.fromEntries(Object.entries(raw)
    .map(([id, value]) => {
      const record = sanitizeProgress(value, id);
      // The stable build rewrites the progress record without `xpAwards`. The marker in its own key
      // is then the only copy, so the record takes the larger of the two (monotonic: never lower).
      if (record && markers[id] && (record.xpAwards || 0) < markers[id]) record.xpAwards = markers[id];
      return [id, record];
    })
    .filter(([, value]) => value));
}

export function saveProgress(progress, storage = memorySafeStorage()) {
  // Markers are written to their own key in the same call, so a staged commit covers both keys. The
  // merge is monotonic: a marker already stored is never lowered, even by a save that omits it.
  const markers = readXpAwardMarkers(storage);
  for (const [id, record] of Object.entries(progress && typeof progress === 'object' ? progress : {})) {
    const count = Math.floor(record?.xpAwards || 0);
    if (count > (markers[id] || 0)) markers[id] = count;
  }
  const wrote = writeJson(storage, STORAGE_KEYS.progress, progress);
  const wroteMarkers = Object.keys(markers).length ? writeJson(storage, XP_AWARD_STORAGE_KEY, markers) : true;
  return wrote && wroteMarkers;
}

// One headword per root: rows that share a headword's root are merged into it.
// A learner who studied the merged form keeps that study under the headword
// instead of losing it when the merged row stops being a headword.
export function familyHeadMap(vocabulary) {
  const map = new Map();
  for (const entry of Array.isArray(vocabulary) ? vocabulary : []) {
    if (entry && typeof entry.id === 'string' && typeof entry.familyHead === 'string' && entry.familyHead) {
      map.set(entry.id, entry.familyHead);
    }
  }
  return map;
}

export function foldFamilyIds(ids, familyHeadOf) {
  const folded = new Set();
  for (const id of ids || []) {
    const head = familyHeadOf?.get?.(id);
    folded.add(head || id);
  }
  return folded;
}

export function foldFamilyProgress(progress, familyHeadOf) {
  const source = progress && typeof progress === 'object' ? progress : {};
  const folded = {};
  const contributed = new Set();
  for (const [id, record] of Object.entries(source)) {
    const head = familyHeadOf?.get?.(id);
    const target = head || id;
    if (head) contributed.add(target);
    folded[target] = folded[target]
      ? mergeFamilyRecord(folded[target], { ...record, id: target })
      : { ...record, id: target };
  }
  // A merged form's answers are real evidence about the root, so the headword's
  // state is re-derived from the combined counts instead of inheriting a stale one.
  for (const target of contributed) {
    folded[target] = { ...folded[target], state: deriveStudiedState(folded[target]) };
  }
  return folded;
}

// Folding is order-independent: Object.keys sorts numeric ids, so either row may
// arrive first. Counts sum, streak/interval keep the furthest progress, and the
// earlier review date wins so merging never delays a review.
export function mergeFamilyRecord(current, incoming) {
  if (!current) return incoming;
  if (!incoming) return current;
  const pick = (a, b, merge) => (Number.isFinite(a) && Number.isFinite(b) ? merge(a, b) : (Number.isFinite(a) ? a : b));
  const merged = {
    ...current,
    // Award counts add: each form's award was earned and must not be lost by folding.
    xpAwards: (current.xpAwards || 0) + (incoming.xpAwards || 0),
    correctCount: (current.correctCount || 0) + (incoming.correctCount || 0),
    wrongCount: (current.wrongCount || 0) + (incoming.wrongCount || 0),
    streak: Math.max(current.streak || 0, incoming.streak || 0),
    interval: Math.max(current.interval || 0, incoming.interval || 0),
    lastReviewed: pick(current.lastReviewed, incoming.lastReviewed, Math.max),
    nextReview: pick(current.nextReview, incoming.nextReview, Math.min),
    ease: pick(current.ease, incoming.ease, Math.min),
    difficulty: Math.max(current.difficulty || 0, incoming.difficulty || 0)
  };
  if (!Number.isFinite(merged.ease)) delete merged.ease;
  if (!merged.xpAwards) delete merged.xpAwards;
  return merged;
}

export function ensureProgress(progressMap, vocabulary, now = Date.now()) {
  const result = {};
  for (const entry of vocabulary) {
    result[entry.id] = sanitizeProgress(progressMap?.[entry.id], entry.id, now)
      || createInitialProgress(entry.id, now);
  }
  return result;
}

export function intervalDue(days, now) {
  return now + days * 24 * 60 * 60 * 1000;
}

export function updateProgress(progress, correct, responseTimeMs = 0, now = Date.now()) {
  const current = sanitizeProgress(progress, progress?.id ?? 'unknown', now) || createInitialProgress(progress?.id ?? 'unknown', now);
  let next = { ...current, lastReviewed: now };

  if (!correct) {
    next.correctCount = current.correctCount;
    next.wrongCount = current.wrongCount + 1;
    next.streak = 0;
    next.state = STATES.WEAK;
    next.interval = 0;
    next.ease = Math.max(1.3, current.ease - 0.2);
    // The item is immediately due, but a session can still prioritise it first.
    next.nextReview = now;
  } else {
    next.correctCount = current.correctCount + 1;
    next.wrongCount = current.wrongCount;
    next.streak = current.streak + 1;
    next.ease = Math.min(2.8, current.ease + (responseTimeMs > 0 && responseTimeMs < 3000 ? 0.1 : 0.08));

    if (current.state === STATES.NEW) {
      next.state = STATES.LEARNING;
      next.interval = 1;
    } else if (current.state === STATES.LEARNING) {
      next.interval = next.streak >= 2 ? 3 : 1;
      next.state = next.streak >= 2 && next.correctCount >= 3 ? STATES.REVIEW : STATES.LEARNING;
    } else if (current.state === STATES.WEAK) {
      next.interval = next.streak >= 2 ? 2 : 1;
      next.state = next.streak >= 2 ? STATES.REVIEW : STATES.LEARNING;
    } else if (current.state === STATES.REVIEW) {
      next.interval = Math.max(2, Math.round(Math.max(1, current.interval) * next.ease));
      next.state = next.interval >= 21 && next.correctCount >= 5 && next.streak >= 3
        ? STATES.MASTERED : STATES.REVIEW;
    } else {
      next.interval = Math.min(180, Math.max(7, Math.round(Math.max(1, current.interval) * next.ease * 1.1)));
      next.state = STATES.MASTERED;
    }
    next.nextReview = intervalDue(Math.min(180, next.interval), now);
  }

  const total = next.correctCount + next.wrongCount;
  next.difficulty = Math.min(1, Math.max(0,
    (total ? next.wrongCount / total : 0) * 0.7 + ((2.8 - next.ease) / 1.5) * 0.3
  ));
  return next;
}

// GM-02 (answer 71), recall-only XP. A word earns its XP once, on the first correct,
// unassisted, first-pass recall of a word that is due for review. `before` is the record
// as it stood before the answer was graded. A word that was awarded already never earns
// again, and a wrong answer later does not take the award back.
export function earnsRecallXp(before, { correct, assisted = false } = {}, now = Date.now()) {
  if (!correct || assisted) return false;
  if (!before || typeof before !== 'object') return false;
  if ((before.xpAwards || 0) > 0) return false;
  return isDue(before, now);
}

// Import and reload replace the progress map. A backup written before this award existed,
// or one that lost a row, must not lower what the learner already has, so the higher of the
// two award counts is kept. Max, not sum, so an award present in both is never counted twice.
export function carryRecallAwards(progressMap, previousMap) {
  const result = {};
  for (const [id, record] of Object.entries(progressMap || {})) {
    const prior = Math.floor(previousMap?.[id]?.xpAwards || 0);
    const current = Math.floor(record?.xpAwards || 0);
    result[id] = prior > current ? { ...record, xpAwards: prior } : record;
  }
  return result;
}

export function isDue(progress, now = Date.now()) {
  // New cards have never been scheduled. They belong in New (or mixed quick)
  // sessions, not in the review backlog simply because their seed timestamp is now.
  return Boolean(progress && progress.state !== STATES.NEW
    && Number.isFinite(progress.nextReview) && progress.nextReview <= now);
}

export function calculateStats(progressMap, now = Date.now()) {
  const stats = { total: 0, new: 0, learning: 0, weak: 0, review: 0, mastered: 0, due: 0, correct: 0, wrong: 0 };
  for (const progress of Object.values(progressMap || {})) {
    if (!progress || typeof progress !== 'object' || Array.isArray(progress)) continue;
    stats.total += 1;
    if (VALID_STATES.has(progress.state)) stats[progress.state] += 1;
    if (Number.isFinite(progress.correctCount) && progress.correctCount > 0) stats.correct += progress.correctCount;
    if (Number.isFinite(progress.wrongCount) && progress.wrongCount > 0) stats.wrong += progress.wrongCount;
    if (isDue(progress, now)) stats.due += 1;
  }
  stats.accuracy = stats.correct + stats.wrong
    ? Math.round(stats.correct / (stats.correct + stats.wrong) * 100) : 0;
  stats.learned = stats.total - stats.new;
  return stats;
}

export function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
