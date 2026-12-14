
/* =====================================================================
 * Study priority, exercise planning, typed grading, session timer and
 * progress feedback (beta5).
 *
 * Everything in this block is a pure function or a namespaced storage
 * helper: the scheduling algorithm in updateProgress() is not touched,
 * and no function here writes progress, ease, interval or nextReview.
 * ===================================================================== */

export const STUDY_GROUPS = Object.freeze({
  DUE: 'due',
  WEAK: 'weak',
  NEW: 'new',
  REVIEW: 'review'
});

// The four approved groups, in the order they are shown and interleaved.
export const STUDY_GROUP_ORDER = Object.freeze([
  STUDY_GROUPS.DUE, STUDY_GROUPS.WEAK, STUDY_GROUPS.NEW, STUDY_GROUPS.REVIEW
]);

export const STUDY_GROUP_LABELS = Object.freeze({
  [STUDY_GROUPS.DUE]: 'Đến hạn cần ôn',
  [STUDY_GROUPS.WEAK]: 'Từ yếu hoặc thường sai',
  [STUDY_GROUPS.NEW]: 'Từ mới',
  [STUDY_GROUPS.REVIEW]: 'Từ cần ôn tập'
});

export const STUDY_GROUP_HINTS = Object.freeze({
  [STUDY_GROUPS.DUE]: 'Từ đã tới lịch ôn theo thuật toán hiện có.',
  [STUDY_GROUPS.WEAK]: 'Từ đang ở trạng thái yếu hoặc có nhiều lần sai.',
  [STUDY_GROUPS.NEW]: 'Từ chưa từng được chấm lần nào.',
  [STUDY_GROUPS.REVIEW]: 'Từ đã qua giai đoạn học và đang ở nhịp ôn tập.'
});

// How much of a session the focus group may claim before the other enabled
// groups are interleaved. A documented heuristic, not a scheduler rule: the
// focus only changes which eligible candidates are drawn, never their review
// schedule.
export const PRIORITY_FOCUS_SHARE = 0.6;

export const EXERCISE_TYPES = Object.freeze({
  MC_EN_VI: 'mc_en_vi',
  MC_VI_EN: 'mc_vi_en',
  MC4: 'mc4',
  FILL_VI: 'fill_vi',
  FILL_EN: 'fill_en',
  CLOZE: 'cloze',
  MATCH: 'match',
  FLASHCARD: 'flashcard'
});

export const EXERCISE_ORDER = Object.freeze([
  EXERCISE_TYPES.MC_EN_VI,
  EXERCISE_TYPES.MC_VI_EN,
  EXERCISE_TYPES.MC4,
  EXERCISE_TYPES.FILL_VI,
  EXERCISE_TYPES.FILL_EN,
  EXERCISE_TYPES.CLOZE,
  EXERCISE_TYPES.MATCH,
  EXERCISE_TYPES.FLASHCARD
]);

export const EXERCISE_LABELS = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: 'Trắc nghiệm Anh → Việt',
  [EXERCISE_TYPES.MC_VI_EN]: 'Trắc nghiệm Việt → Anh',
  [EXERCISE_TYPES.MC4]: 'Trắc nghiệm 4 phương án',
  [EXERCISE_TYPES.FILL_VI]: 'Gõ nghĩa tiếng Việt',
  [EXERCISE_TYPES.FILL_EN]: 'Gõ từ tiếng Anh',
  [EXERCISE_TYPES.CLOZE]: 'Điền từ vào câu',
  [EXERCISE_TYPES.MATCH]: 'Nối cặp',
  [EXERCISE_TYPES.FLASHCARD]: 'Flashcard tự đánh giá'
});

export const EXERCISE_SHORT_LABELS = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: 'Anh → Việt',
  [EXERCISE_TYPES.MC_VI_EN]: 'Việt → Anh',
  [EXERCISE_TYPES.MC4]: 'Trắc nghiệm 4 phương án',
  [EXERCISE_TYPES.FILL_VI]: 'Gõ nghĩa',
  [EXERCISE_TYPES.FILL_EN]: 'Gõ từ',
  [EXERCISE_TYPES.CLOZE]: 'Điền câu',
  [EXERCISE_TYPES.MATCH]: 'Nối cặp',
  [EXERCISE_TYPES.FLASHCARD]: 'Flashcard'
});

// Matching needs a full board of distinct pairs; the other exercises work per card.
export const MATCH_PAIRS_PER_BOARD = 4;

// A multiple-choice question offers exactly this many options. The explicit
// four-option exercise (`mc4`) refuses to build a question with fewer.
export const OPTION_COUNT = 4;

// Matching is off by default because it consumes four words per board and is
// only useful with a larger pool; cloze is off by default because the current
// dataset carries a usable example sentence for one word (rc7 audit). The explicit
// four-option exercise is off by default because the two directional
// multiple-choice types already cover recognition in a fresh profile; turning
// it on adds strictly-four-option recognition turns to the mix. All three are
// selectable, and all report their real availability before a session starts.
export const DEFAULT_EXERCISES = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: true,
  [EXERCISE_TYPES.MC_VI_EN]: true,
  [EXERCISE_TYPES.MC4]: false,
  [EXERCISE_TYPES.FILL_VI]: true,
  [EXERCISE_TYPES.FILL_EN]: true,
  [EXERCISE_TYPES.CLOZE]: false,
  [EXERCISE_TYPES.MATCH]: false,
  [EXERCISE_TYPES.FLASHCARD]: true
});

// What a study session may draw from. `words-phrases` is the default because it
// is the behaviour the app shipped with: the phrase bank is a study surface. It
// is a study-pool switch, never a data switch — no phrase row is removed, and
// switching back restores every phrase with its own progress untouched.
export const STUDY_SCOPES = Object.freeze(['words-phrases', 'words']);

// Daily study goal. The learner may set a target number of words to study in
// one calendar day; 0 (the default) means the goal is off. The value is a
// count of distinct headwords whose last graded review landed on that day, so
// answering one word twice in a day still counts it once. The cap keeps the
// goal a realistic number rather than an unbounded input, and a value above it
// is clamped on load rather than rejected (a stored goal above the cap is
// still a goal, just a smaller one). These constants are declared before
// `defaultStudyConfig` because that function reads `DAILY_GOAL_DEFAULT` when
// `DEFAULT_STUDY_CONFIG` is frozen at module-eval time.
export const DAILY_GOAL_DEFAULT = 0;
export const DAILY_GOAL_MIN = 0;
export const DAILY_GOAL_MAX = 200;
// The choices offered in the settings panel. 0 is the explicit "off" option.
export const DAILY_GOAL_CHOICES = Object.freeze([0, 10, 20, 30, 50, 100, 200]);

export function defaultStudyConfig() {
  return {
    groups: { due: true, weak: true, new: true, review: true },
    focus: STUDY_GROUPS.DUE,
    exercises: { ...DEFAULT_EXERCISES },
    size: 20,
    scope: 'words-phrases',
    timed: false,
    timerMinutes: 0,
    // 0 = the daily goal is off; a positive number is a word-per-day target.
    dailyGoal: DAILY_GOAL_DEFAULT
  };
}

export const DEFAULT_STUDY_CONFIG = Object.freeze(defaultStudyConfig());

export const SESSION_SIZES = Object.freeze([10, 20, 30, 50]);

// Storage keys for the new, separately namespaced state. Progress, favourites,
// history and streak keep their existing v1 keys and shapes; none of the keys
// below is required for the app to boot.
export const STUDY_STORAGE_KEYS = Object.freeze({
  study: 'chuyen-anh.study.v1',
  flagged: 'chuyen-anh.flagged.v1',
  theme: 'chuyen-anh.theme.v1',
  badges: 'chuyen-anh.badges.v1',
  // The CEFR study filter is its own store: a damaged or older profile can
  // neither lose progress nor prevent a session, and the learner's level choice
  // survives reloads, mode changes and configuration resets.
  cefr: 'chuyen-anh.cefr.v1'
});
