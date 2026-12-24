
/* -------------------------------- timer ---------------------------------- */

// A timed session is bounded by an explicit minute choice, or by 20 seconds per
// queued word with a two-minute floor. The limit is fixed when the session
// starts so re-rendering a card cannot extend it.
export function sessionTimeLimit(size, { timed = false, timerMinutes = 0 } = {}) {
  if (!timed) return 0;
  const minutes = Number(timerMinutes);
  if (Number.isFinite(minutes) && minutes > 0) return Math.round(Math.min(60, Math.max(1, minutes)) * 60);
  const words = Math.max(1, Math.floor(Number(size) || 1));
  return Math.max(120, words * 20);
}

export function remainingSeconds(deadline, now = Date.now()) {
  if (!Number.isFinite(deadline)) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  return `${String(minutes).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/* --------------------------- progress feedback ---------------------------- */

// FR-6.5 (answer 71) / GM-02, recall-only. XP is earned once per word, for its first
// correct, unassisted, first-pass recall on a due review (see earnsRecallXp in
// scheduler.js). The award is a count kept on the word's own record, so it cannot be
// earned twice, survives reloads and backups, and is not taken back by a later wrong
// answer. There is no per-answer term and no session bonus: answer volume earns nothing.
export const XP_RULES = Object.freeze({
  recallAward: 10,
  levelStep: 500
});

// Derived from the progress records only, so a re-render, a retry, a reload or a restored
// backup cannot change it. `history` is accepted for call-site compatibility and ignored.
export function calculateXp({ progressMap } = {}) {
  let awards = 0;
  for (const record of Object.values(progressMap || {})) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    awards += Number.isFinite(record.xpAwards) ? Math.max(0, Math.floor(record.xpAwards)) : 0;
  }
  return awards * XP_RULES.recallAward;
}

export function xpLevel(xp) {
  const value = Math.max(0, Math.floor(Number(xp) || 0));
  const level = Math.floor(value / XP_RULES.levelStep) + 1;
  const into = value % XP_RULES.levelStep;
  return { level, into, span: XP_RULES.levelStep, remaining: XP_RULES.levelStep - into };
}

export const BADGE_DEFINITIONS = Object.freeze([
  { id: 'first_steps', label: 'Bước đầu tiên', description: 'Chấm xong lượt trả lời đầu tiên.', test: ({ stats }) => stats.correct + stats.wrong > 0 },
  { id: 'streak_3', label: 'Ba ngày bền bỉ', description: 'Học ba ngày liên tiếp.', test: ({ streak }) => streak.current >= 3 },
  { id: 'streak_7', label: 'Một tuần không nghỉ', description: 'Học bảy ngày liên tiếp.', test: ({ streak }) => streak.current >= 7 },
  { id: 'words_100', label: 'Trăm từ', description: 'Đã học 100 từ.', test: ({ stats }) => stats.learned >= 100 },
  { id: 'mastered_50', label: 'Năm mươi từ vững', description: 'Đưa 50 từ tới trạng thái thành thạo.', test: ({ stats }) => stats.mastered >= 50 },
  { id: 'accuracy_80', label: 'Chính xác 80%', description: 'Đạt 80% chính xác sau 50 lượt chấm.', test: ({ stats }) => stats.correct + stats.wrong >= 50 && stats.accuracy >= 80 },
  { id: 'xp_1000', label: 'Mốc 1000 XP', description: 'Tích lũy 1000 XP từ các lượt học thật.', test: ({ xp }) => xp >= 1000 },
  { id: 'collector_500', label: 'Nhà sưu tập', description: 'Đã học 500 từ.', test: ({ stats }) => stats.learned >= 500 }
]);

// `seen` records what the learner has already been congratulated for, so an
// achievement whose condition is transient (accuracy, streak) stays earned and
// a badge is never announced twice.
export function evaluateBadges({ stats, streak, xp, seen = new Set() }) {
  const context = { stats, streak, xp };
  return BADGE_DEFINITIONS.map(definition => ({
    id: definition.id,
    label: definition.label,
    description: definition.description,
    earned: Boolean(definition.test(context)) || seen.has(definition.id),
    conditionMet: Boolean(definition.test(context))
  }));
}

export function unseenBadges(badges, seen = new Set()) {
  return (Array.isArray(badges) ? badges : [])
    .filter(badge => badge.earned && !seen.has(badge.id))
    .map(badge => badge.id);
}
