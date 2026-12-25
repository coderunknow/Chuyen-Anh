// Card-flow controller: starting sessions, grading turns, skip and return, the
// session summary, and the timer/matching board (through session-controller.js).
//
// What this module owns: every function that starts, advances or ends a session.
// It holds no session data of its own. Session values are read and written through
// `state` (accessors over createApp's live bindings), and every screen update or
// shared side effect goes through `actions`. Pure helpers are imported directly.
//
// The learning algorithm is unchanged: the bodies below are the functions that
// were inline in createApp, moved verbatim except for the rewrite of free
// references to `state.X` and `actions.X`.
import { MODES, shouldHandOffImmediately } from '../core/constants.js';
import { HISTORY_LIMIT } from '../core/state-and-storage.js';
import { generateQuestion } from '../domain/masks.js';
import { gradeAnswer } from '../domain/grading.js';
import { streakCountsAnswer } from '../domain/grading.js';
import { bringSessionCardToFront } from '../domain/question-builder.js';
import { earnsRecallXp, updateProgress } from '../domain/scheduler.js';
import { SPRINT_CONSOLIDATION_GAP, canGradeBySelection, consolidationDemand, hasSubmissionAnswer, matchFirstLookPairs, needsConsolidationTurn, planReviewSession, queueConsolidation, queuePractice, selectSession, selectSprintSession, skipSessionCard, sprintRetrievalDemand } from '../domain/session-plan.js';
import { EXERCISE_ORDER, EXERCISE_TYPES } from '../domain/study-config.js';
import { buildExercisePlan, previewStageVisible, selectPrioritySession } from '../domain/study-plan.js';
import { availabilityReport } from '../domain/availability-report.js';
import { SESSION_REVIEW_MODE, exerciseOutcomes, recordTurnResult } from '../domain/session-results.js';
import { calculateXp, evaluateBadges, formatClock, sessionTimeLimit, unseenBadges } from '../domain/timer-and-progress.js';
import { translateUiText, reviewStartNotice } from '../i18n/english-ui.js';
import { saveHistory } from '../storage/learner-data.js';
import { saveSeenBadges } from '../storage/study-settings.js';
import { launchConfetti } from '../ui/confetti.js';
import { createSessionController } from './session-controller.js';
export function createSessionFlow({ state, derived, actions }) {
  const { root, deck, storage } = derived;

  // The card on screen changed, so whatever the previous card was still saying has to stop.
  //
  // This sits at the transition boundary rather than in the view wrappers because the
  // wrappers covered only four of the paths that change a card: keyboard Enter/Space calls
  // `advanceCard` and `startFirstLookQuiz` directly, sprint auto-advance and `repeatCurrent`
  // call `advanceCard` internally, and `returnToSkipped` had no wrapper at all — so a learner
  // could press Enter and hear the previous example sentence read over the next question.
  // With the cancel here, a transition that forgets it is impossible, and a redraw that keeps
  // the same card (which must NOT stop the sentence) simply never reaches this function.
  // Optional-chained because the pure-flow unit tests construct `actions` without a speech
  // controller; there is nothing to cancel in those.
  function cardChanged() {
    actions.cancelSpeech?.();
  }

  // The countdown and the matching board of the current turn.
  const sessionCtl = createSessionController({
    state,
    actions: {
      showTime: (seconds, timeLimit) => updateTimerDom(seconds, timeLimit),
      finish: options => finishSession(options),
      renderCard: container => actions.renderFlashcard(container),
      updateStreak: () => actions.updateStreak(),
      persist: () => actions.persist(),
      noteProgressChange: () => actions.noteProgressChange(),
      // A matching turn grades one pair at a time; each graded pair is
      // recorded like any other first-pass turn.
      recordTurnResult: result => recordTurnResult(state.sessionStats?.results, result)
    }
  });

  // A queue is built once, under one CEFR selection. If that selection changes
  // while the queue is still open — a chip click, an import, a reset or another
  // tab — the remaining cards must be re-checked against the new pool instead of
  // being served because they were queued earlier.
  function enforceStudyPool({ silent = false } = {}) {
    if (!state.session?.length) return 0;
    const allowed = actions.studyPoolIds();
    const before = state.session.length;
    const kept = state.session.filter(item => item?.vocab && allowed.has(item.vocab.id));
    const removed = before - kept.length;
    if (!removed) return 0;
    state.session = kept;
    if (state.sessionStats) state.sessionStats.total = Math.max(0, (state.sessionStats.total || 0) - removed);
    // A card that was mid-turn no longer exists, so its pending state is dropped.
    sessionCtl.clearMatch();
    state.question = null;
    state.answered = false;
    state.revealed = false;
    state.answerResult = null;
    if (!state.session.length) {
      if (!silent) actions.toast('Bộ lọc CEFR vừa thay đổi và không còn thẻ nào trong phiên. Hãy bắt đầu phiên mới trong mục Học.', 'error');
      finishSession();
      return removed;
    }
    if (!silent) actions.toast(`Bộ lọc CEFR vừa thay đổi: đã bỏ ${removed} thẻ nằm ngoài mức đang chọn khỏi phiên.`, 'success');
    actions.renderShell();
    return removed;
  }

  function clearActiveSession() {
    cardChanged();
    sessionCtl.stopTimer();
    state.lastAnswer = null;
    state.session = null;
    state.question = null;
    state.questionStarted = 0;
    state.answered = false;
    state.revealed = false;
    state.answerResult = null;
    state.firstLook = false;
    state.sessionStats = null;
    state.sessionSummary = null;
    state.skippedIds = new Set();
    sessionCtl.clearMatch();
  }

  function startPrioritySession({ poolIds = null, mode = 'priority' } = {}) {
    const config = state.studyConfig;
    const selection = selectPrioritySession(actions.cefrDeck(), state.progress, {
      groups: config.groups,
      focus: config.focus,
      size: config.size,
      poolIds
    });
    if (!selection.items.length) {
      actions.toast(poolIds
        ? 'Chưa có từ khó nào được đánh dấu trong các mức CEFR đang chọn. Hãy đánh dấu từ hoặc mở thêm mức CEFR.'
        : actions.cefrEmptyMessage());
      root.querySelector('#priority-summary')?.focus({ preventScroll: true });
      return;
    }
    const plan = buildExercisePlan(selection.items, { exercises: config.exercises, vocabulary: actions.cefrDeck() });
    if (!plan.turns.length) {
      actions.toast('Dạng bài đang bật chưa có dữ liệu phù hợp với các từ đã chọn. Hãy bật thêm một dạng bài khác.');
      return;
    }
    const turns = plan.turns.map(turn => {
      if (turn.type === EXERCISE_TYPES.MATCH) {
        const pairs = turn.items.map(item => ({
          vocab: item.vocab,
          progress: item.progress,
          resolved: false,
          missed: false
        }));
        return {
          vocab: pairs[0].vocab,
          progress: pairs[0].progress,
          match: true,
          exercise: EXERCISE_TYPES.MATCH,
          pairs,
          practice: false,
          consolidation: false,
          exercisePlanned: true
        };
      }
      return {
        vocab: turn.item.vocab,
        progress: turn.item.progress,
        exercise: turn.type,
        practice: false,
        consolidation: false,
        exercisePlanned: true
      };
    });
    const words = turns.reduce((total, turn) => total + (turn.match ? turn.pairs.length : 1), 0);
    openSession(turns, mode, {
      total: words,
      queued: selection.items.length,
      plannedTurns: turns.length,
      exerciseCounts: plan.counts,
      dropped: plan.dropped.length,
      // Which words were skipped and why. The summary names them: a count
      // alone ("3 words had no suitable exercise") tells the learner that
      // something happened to words they can see on the screen, and nothing
      // about which or why.
      droppedWords: plan.dropped.map(item => ({
        word: item.word,
        // The planner's own reason wins when it has one: a word that could
        // have been matched but did not get a board is not a word with no
        // usable exercise, and saying so would be false.
        reason: item.reason && item.reason !== 'no-enabled-exercise'
          ? item.reason
          : availabilityReport(item.entry || item, actions.cefrDeck(),
            EXERCISE_ORDER.filter(type => config.exercises?.[type] === true)).primary
      })),
      poolCounts: selection.counts,
      focus: selection.focus,
      groups: selection.groups,
      timeLimit: sessionTimeLimit(words, config)
    });
  }

  function updateTimerDom(secondsLeft, limit) {
    const node = document.querySelector('#session-timer');
    if (!node) return;
    node.textContent = formatClock(secondsLeft);
    node.classList.toggle('is-low', secondsLeft <= 30);
    // The localizer only sees inserted nodes, and this label is rewritten every
    // tick, so it is translated where it is written.
    node.setAttribute('aria-label', translateUiText(`Thời gian còn lại ${formatClock(secondsLeft)}`, state.language));
    const bar = document.querySelector('#session-timer-bar');
    if (bar && limit > 0) {
      bar.style.width = `${Math.max(0, Math.min(100, secondsLeft / limit * 100))}%`;
    }
  }

  function celebrateIfEarned() {
    const currentStats = actions.stats();
    const xp = calculateXp({ progressMap: state.progress });
    const badges = evaluateBadges({ stats: currentStats, streak: state.streak, xp, seen: state.seenBadges });
    const fresh = unseenBadges(badges, state.seenBadges);
    if (!fresh.length) return [];
    for (const id of fresh) state.seenBadges.add(id);
    saveSeenBadges(state.seenBadges, storage);
    const labels = badges.filter(badge => fresh.includes(badge.id)).map(badge => badge.label);
    for (const id of fresh) if (!state.sessionBadges.includes(id)) state.sessionBadges.push(id);
    actions.toast(`Huy hiệu mới: ${labels.join(' · ')}`, 'success');
    launchConfetti({ enabled: state.prefs?.celebrations !== false });
    return fresh;
  }

  // Opens a session: the queue, the counters, the timer and the first card.
  // Every session type ends here, so the counters a session starts with are
  // defined in one place: the three counters that are the same for all of
  // them, and the ones the caller adds afterwards (the priority session adds
  // the exercise counts and the dropped words).
  //
  // `extra` overrides the counters the caller knows better. The classic
  // sessions queue one card per turn, so `selected.length` is their word
  // count; the priority session queues planned turns, where one turn can be
  // a four-word matching board, so it passes its own word count.
  function openSession(selected, mode, extra = {}) {
    state.session = selected;
    state.sessionBadges = [];
    // Session-scoped state from an earlier session must not leak into this one.
    state.skippedIds = new Set();
    sessionCtl.clearMatch();
    // The XP baseline belongs to this session: without it the summary reports
    // the whole lifetime total as if it had been earned in this one session.
    state.sessionXpStart = calculateXp({ progressMap: state.progress });
    state.sessionStats = { total: selected.length, correct: 0, wrong: 0, practiceTotal: 0, practiceCorrect: 0, practiceWrong: 0, consolidationTotal: 0, consolidationCorrect: 0, consolidationWrong: 0, completedTurns: 0, turnSeq: 0, startedAt: Date.now(), mode, queued: selected.length, timed: state.studyConfig.timed, timeLimit: sessionTimeLimit(selected.length, state.studyConfig), results: [], ...extra };
    state.sessionSummary = null;
    // A session is only useful where it is rendered: starting one from Settings
    // (or anywhere else) must move the learner to the study view instead of
    // leaving an invisible session and a hidden timer behind.
    state.view = 'learn';
    nextQuestion();
    sessionCtl.startTimer(state.sessionStats.timeLimit);
    actions.renderShell();
  }

  function startSession(type) {
    state.lastAnswer = null;
    if (type === 'sprint') {
      // The sprint honours the configured session-size target and the whole pool;
      // it never falls back to a fixed, smaller lesson.
      const selected = selectSprintSession(actions.cefrDeck(), state.progress, { size: state.prefs.sessionSize });
      if (!selected.length) { actions.toast('Chưa có từ phù hợp cho phiên cấp tốc. Hãy thử chế độ khác.'); return; }
      openSession(selected, 'sprint');
      return;
    }
    const sizes = { quick10: 10, quick20: 20, quick30: 30 };
    // Quick sessions fill spare slots after due cards; the explicit due session never does.
    const mode = type.startsWith('quick') ? 'mixed' : type;
    const size = sizes[type] || state.prefs.sessionSize;
    // Every study session draws from the same filtered pool, favourites
    // included (rc10). A starred word outside the selected levels was the last
    // path that could put a deselected level in front of the learner.
    const pool = actions.cefrDeck();
    const selected = selectSession(pool, state.progress, { size, mode, favorites: state.favorites });
    if (!selected.length) {
      actions.toast(type === 'favorites'
        ? (state.favorites.size
          ? 'Các từ yêu thích của bạn đều nằm ngoài mức CEFR đang chọn. Hãy bật lại mức của chúng trong mục Học.'
          : 'Bạn chưa đánh dấu từ yêu thích nào. Hãy bấm ngôi sao ở Tra cứu hoặc trong phiên học.')
        : (type.startsWith('quick') || type === 'due' || type === 'new' || type === 'weak')
          ? actions.cefrEmptyMessage()
          : 'Chưa có từ phù hợp cho phiên này. Hãy thử chế độ khác.');
      return;
    }
    openSession(selected, mode);
  }

  // Asks the words the learner just missed again, and nothing else.
  //
  // The list comes from the session that just ended, so it is the learner's
  // own misses and not a re-derived guess. Words that left the CEFR pool in
  // the meantime are dropped by the selection, and the learner is told how
  // many were left out rather than being given a shorter session silently.
  //
  // Each word is asked again in the exercise it was missed in, whenever that
  // exercise can still be built for it and is still switched on. A word whose
  // exercise cannot be rebuilt is still asked, in the classic rotation, and
  // the learner is told how many words were asked in a different way.
  function startReviewSession(ids, missedExercises = null) {
    state.lastAnswer = null;
    const plan = planReviewSession(actions.cefrDeck(), state.progress, ids, {
      missedExercises,
      exercises: state.studyConfig?.exercises
    });
    if (!plan.requested.length) {
      actions.toast('Không có từ nào để ôn lại trong phiên vừa rồi.');
      return;
    }
    if (!plan.selected.length) {
      // The words are there, but nothing can be asked in an exercise the
      // learner has switched on: say that, and not that the words left the
      // CEFR levels.
      actions.toast(plan.dropped.length
        ? 'Dạng bài đang bật không hợp với các từ này. Hãy bật thêm một dạng bài khác.'
        : 'Các từ bạn vừa trả lời sai không còn nằm trong mức CEFR đang chọn. Hãy bật lại mức của chúng trong mục Học.');
      return;
    }
    // The learner asked for these words by name. A word that left the CEFR
    // pool, or lost its stored record, cannot be asked - and a session that is
    // quietly shorter than the request reads as a bug rather than as a
    // filter. The count is reported when the session starts and again in the
    // summary, where it stays readable after the toast is gone.
    // The words that could not be asked in the exercise they were missed in.
    // They are still asked, in another exercise: the learner asked for the
    // word, and a word asked in a different exercise is better than a word
    // silently asked in a different one.
    //
    // BOTH notices go into ONE toast. The interface shows a single toast at a
    // time, so two toasts meant the second one replaced the first, and a
    // request that both left a word out and changed another word's exercise
    // told the learner about the exercise and not about the word.
    const startNotice = reviewStartNotice(plan.omitted, plan.degraded.length, state.language,
      plan.dropped.length);
    if (startNotice) actions.toast(startNotice);
    // How many words each exercise asked, so the summary can break the
    // session down the way the priority session's summary does.
    const exerciseCounts = {};
    for (const item of plan.selected) {
      const type = item?.exercise;
      if (!type) continue;
      exerciseCounts[type] = (exerciseCounts[type] || 0) + 1;
    }
    openSession(plan.selected, SESSION_REVIEW_MODE, {
      ...(plan.omitted > 0 ? { reviewOmitted: plan.omitted } : {}),
      ...(plan.degraded.length ? { reviewFallback: plan.degraded.length } : {}),
      ...(plan.sameExercise.length ? { reviewSameExercise: plan.sameExercise.length } : {}),
      // The words that could not be asked at all: the learner has switched
      // off every exercise that can be built for them. The summary names
      // them, with the reason, so the request does not quietly become
      // shorter than the learner asked for.
      ...(plan.dropped.length ? {
        dropped: plan.dropped.length,
        droppedWords: plan.dropped.map(entry => ({
          word: entry.word,
          reason: availabilityReport(entry.entry || entry, actions.cefrDeck(),
            EXERCISE_ORDER.filter(type => state.studyConfig?.exercises?.[type] === true)).primary
        }))
      } : {}),
      exerciseCounts
    });
  }

  function nextQuestion() {
    if (!state.session?.length) return finishSession();
    const item = state.session[0];
    item.progress = state.progress[item.vocab.id];
    if (state.sessionStats) state.sessionStats.turnSeq = (state.sessionStats.turnSeq || 0) + 1;
    state.answered = false;
    state.revealed = false;
    state.answerResult = null;
    sessionCtl.clearMatch();
    // A matching board is one turn that grades four words; it is rebuilt only
    // when the turn starts, so re-rendering never resets a half-solved board.
    // A board holding never-studied words is introduced first, like any other
    // new card: the board is built only after the introduction is confirmed.
    if (item.match) {
      state.firstLook = previewStageVisible(state.presentation, item);
      state.question = null;
      // rc5: with meanings hidden the introduction is skipped, not masked, so
      // the board is playable at once. Its pairs still count as introduced.
      if (!state.firstLook) markIntroduced(item);
      sessionCtl.startTurn(item, state.firstLook);
      state.questionStarted = Date.now();
      return;
    }
    // Never-studied words get an introduction first; the timer starts with the quiz.
    state.firstLook = previewStageVisible(state.presentation, item);
    if (!state.firstLook) markIntroduced(item);
    // Options and cloze blanks come from the same pool the session was drawn
    // from, so a level the learner excluded cannot reappear as a distractor.
    state.question = state.firstLook ? null : generateQuestion(item, actions.cefrDeck(), questionModeFor(item));
    // The exercise of the question that is on screen. A question that was
    // displayed and never graded is still a word the session asked, and the
    // breakdown of the session has to count it: the timed session that
    // expires on a displayed question counts that word in its total.
    //
    // Only a first pass is counted. A practice retry and a consolidation are
    // extra work on a word the session has already asked, and that word was
    // counted when it was asked the first time. A timer that expires on the
    // retry would otherwise count the same word twice.
    const firstPass = !item.practice && !item.consolidation;
    if (state.sessionStats) {
      state.sessionStats.displayedExercise = firstPass ? (state.question?.exercise || '') : '';
    }
    if (state.question?.unavailable) {
      // A question that cannot be built (for example a four-option turn
      // without three distinct distractors) is counted and skipped ungraded;
      // it is never shown short and never scored. It is not a word the
      // session asked, so the pending marker does not name it either.
      if (state.sessionStats) {
        state.sessionStats.dropped = (state.sessionStats.dropped || 0) + 1;
        state.sessionStats.total = Math.max(0, (state.sessionStats.total || 0) - 1);
        state.sessionStats.displayedExercise = '';
      }
      state.session.shift();
      return nextQuestion();
    }
    state.questionStarted = Date.now();
  }

  // Sprint turns take their retrieval level from the learner's own record, and a
  // consolidation keeps the level chosen when it was queued. Every other session
  // keeps the existing rotation, so their behaviour is unchanged.
  function questionModeFor(item) {
    if (item.match) return null;
    if (item.practice) return MODES.SPELLING;
    if (item.consolidation) return item.demand || MODES.RECALL;
    // A planned priority turn owns its exercise type; the classic sessions keep
    // the rotation they were verified with.
    if (item.exercisePlanned) return item.exercise;
    if (state.sessionStats?.mode === 'sprint') return sprintRetrievalDemand(item.progress);
    return null;
  }

  // The preference can change mid-session, so a card whose introduction was
  // skipped is marked introduced: switching "show meanings" back on must not
  // re-open an introduction for a card the learner has already been asked about.
  // Nothing here is persisted — `taught` lives on the session item.
  function markIntroduced(item) {
    if (!item) return;
    if (item.match) for (const pair of matchFirstLookPairs(item)) pair.taught = true;
    item.taught = true;
  }

  function startFirstLookQuiz() {
    if (!state.firstLook || !state.session?.length) return;
    cardChanged();
    const item = state.session[0];
    if (item.match) {
      for (const pair of matchFirstLookPairs(item)) pair.taught = true;
    }
    item.taught = true; // Introduction is shown once per card per session.
    nextQuestion();
    actions.renderFlashcard(root.querySelector('#content'));
  }

  function currentConsolidationGap(item) {
    if (!item?.consolidation) return SPRINT_CONSOLIDATION_GAP;
    if (Number.isInteger(item.firstPassTurn) && Number.isInteger(state.sessionStats?.completedTurns)) {
      return Math.max(0, state.sessionStats.completedTurns - item.firstPassTurn - 1);
    }
    return Number.isFinite(item.scheduledAfter) ? item.scheduledAfter : SPRINT_CONSOLIDATION_GAP;
  }

  function pendingTurnWords(list) {
    return (list || []).reduce((total, turn) => total + (turn.match
      ? turn.pairs.filter(pair => !pair.resolved).length
      : 1), 0);
  }

  function handleAnswer(answer, forced = null) {
    // A graded turn stays graded: re-activating a self-assessment button must not
    // grade the same answer twice or advance the schedule twice.
    if (state.answered) return;
    if (!canGradeBySelection({ answered: state.answered, revealed: state.revealed, hasQuestion: Boolean(state.question) }) && forced === null) return;
    if (!state.session?.length) return;
    if (forced === null && !hasSubmissionAnswer(state.question, answer)) {
      actions.toast('Hãy nhập câu trả lời trước khi xác nhận.');
      return;
    }
    const item = state.session[0];
    let grade = null;
    let correct;
    if (forced !== null) {
      correct = Boolean(forced);
    } else {
      grade = gradeAnswer(state.question, answer, { vocabulary: deck });
      if (grade.status === 'ambiguous') {
        // The dataset contains this answer for another word: it is evidence, not
        // a mistake, so nothing is graded until the learner decides.
        state.answerResult = { pendingSelfAssessment: true, ambiguous: true, given: String(answer ?? ''), grade };
        actions.renderFlashcard(root.querySelector('#content'));
        root.querySelector('#ambiguous-correct')?.focus({ preventScroll: true });
        return;
      }
      correct = grade.correct;
    }
    const firstPass = !item.practice && !item.consolidation;
    // The question on screen has been graded: it is no longer pending, so it
    // is not counted again as a displayed question.
    if (state.sessionStats) state.sessionStats.displayedExercise = '';
    // The demand this question was actually asked at, read before the answer
    // changes the stored state. A consolidation carries the level it was queued at.
    const demand = item.demand || (firstPass && state.sessionStats.mode === 'sprint'
      ? sprintRetrievalDemand(item.progress) : null);
    const turnIndex = state.sessionStats.completedTurns || 0;
    const actualGap = item.consolidation ? currentConsolidationGap(item) : null;
    // Immediate post-feedback retrieval and delayed consolidation are session
    // practice turns, not scheduled reviews: neither may alter progress or streak.
    if (firstPass) {
      // GM-02: read the record as it stood before this answer. A revealed or self-assessed answer
      // is assisted, so it cannot earn the one-time recall XP.
      const priorRecord = state.progress[item.vocab.id];
      const awardsXp = earnsRecallXp(priorRecord, { correct, assisted: state.revealed || forced !== null }, Date.now());
      const updated = updateProgress(priorRecord, correct, Date.now() - state.questionStarted);
      if (awardsXp) updated.xpAwards = (priorRecord?.xpAwards || 0) + 1;
      state.progress[item.vocab.id] = updated;
      item.progress = updated;
      actions.noteProgressChange();
      // Which word was missed, so the summary can name it and offer to ask it
      // again. Only first-pass turns are recorded: a practice retry and a
      // consolidation turn are extra work on a word the session already asked.
      recordTurnResult(state.sessionStats?.results, {
        id: item.vocab?.id,
        word: item.vocab?.word,
        meaning: item.vocab?.meaning,
        pos: item.vocab?.pos,
        // The exercise the question was ACTUALLY asked in. The generated
        // question knows its own exercise identity; a classic session's queue
        // item does not, so the question is the authority and the queue item
        // is only the fallback. Without this, every classic turn was recorded
        // as "no exercise", and the summary could not say what kind of
        // question the learner got wrong.
        exercise: state.question?.exercise || item.exercise,
        correct
      });
      if (!correct && queuePractice(state.session, item)) state.sessionStats.practiceTotal += 1;
      if (state.sessionStats.mode === 'sprint'
        && needsConsolidationTurn({ correct, demand })
        && queueConsolidation(state.session, item, consolidationDemand({ correct, demand }), SPRINT_CONSOLIDATION_GAP, turnIndex)) {
        state.sessionStats.consolidationTotal += 1;
      }
      if (streakCountsAnswer({ firstPass, correct })) actions.updateStreak();
      actions.persist();
      celebrateIfEarned();
    }
    // Whatever kind of turn this was, it graded: the pending-skip marker (if a
    // practice retry was skipped while it waited) no longer describes the word.
    state.skippedIds.delete(item.vocab.id);
    state.sessionStats.completedTurns = turnIndex + 1;
    state.answered = true;
    state.answerResult = {
      correct,
      selected: answer,
      revealed: state.revealed,
      consolidation: item.consolidation === true,
      actualGap,
      grade,
      selfAssessed: forced !== null,
      alias: grade?.status === 'alias'
    };
    if (item.practice) {
      if (correct) state.sessionStats.practiceCorrect += 1; else state.sessionStats.practiceWrong += 1;
    } else if (item.consolidation) {
      if (correct) state.sessionStats.consolidationCorrect += 1; else state.sessionStats.consolidationWrong += 1;
    } else {
      if (correct) state.sessionStats.correct += 1; else state.sessionStats.wrong += 1;
    }
    if (shouldHandOffImmediately({
      mode: state.sessionStats.mode, correct, practice: item.practice,
      consolidation: item.consolidation, revealed: state.revealed
    })) {
      state.lastAnswer = { correct, word: item.vocab.word, meaning: item.vocab.meaning };
      advanceCard();
      return;
    }
    state.lastAnswer = null;
    actions.renderFlashcard(root.querySelector('#content'));
  }

  function advanceCard() {
    if (!state.answered || !state.session?.length) return;
    cardChanged();
    state.session.shift();
    if (!state.session.length) return finishSession();
    nextQuestion();
    actions.renderShell();
  }

  function skipCard() {
    if (!state.session?.length || state.answered || state.revealed) return;
    if (state.session[0].consolidation || state.session[0].match) return;
    cardChanged();
    // A skipped card stays unanswered: it is remembered here so the summary can
    // count it as pending rather than as a wrong answer, and it can be reopened.
    state.skippedIds.add(state.session[0].vocab.id);
    // The skipped question is no longer on screen. The word is pending, and
    // it may be asked again: counting it now would count it twice.
    if (state.sessionStats) state.sessionStats.displayedExercise = '';
    state.lastAnswer = null;
    skipSessionCard(state.session, state.sessionStats?.completedTurns || 0, SPRINT_CONSOLIDATION_GAP);
    nextQuestion();
    actions.renderFlashcard(root.querySelector('#content'));
  }

  function returnToSkipped(id) {
    if (!state.session?.length || !id) return;
    if (!bringSessionCardToFront(state.session, id)) return;
    cardChanged();
    state.skippedIds.delete(id);
    state.lastAnswer = null;
    state.answered = false;
    nextQuestion();
    actions.renderFlashcard(root.querySelector('#content'));
    root.querySelector('#content')?.focus({ preventScroll: true });
  }

  // A full shell re-render loses whatever the learner already typed. When a card
  // is on screen the star/flag buttons are the only things that changed, so they
  // are refreshed in place.
  function refreshCardToggles(id = null) {
    // Only the card on screen can be refreshed in place; from any other view the
    // surrounding list is what changed.
    if (state.view !== 'learn') return false;
    const item = state.session?.[0];
    if (!item) return false;
    if (id !== null && item.vocab.id !== id) return false;
    const fav = document.querySelector('#favorite-card');
    if (fav) {
      const on = state.favorites.has(item.vocab.id);
      fav.classList.toggle('active', on);
      // Same structure as the first render: a hidden glyph and a visually
      // hidden name. A bare aria-label over visible glyph text is reported by
      // axe as label-content-name-mismatch.
      const glyph = document.createElement('span');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = on ? '★' : '☆';
      const name = document.createElement('span');
      name.className = 'visually-hidden';
      name.textContent = translateUiText(on ? 'Bỏ yêu thích' : 'Thêm yêu thích', state.language);
      fav.replaceChildren(glyph, name);
      fav.removeAttribute('aria-label');
      fav.setAttribute('aria-pressed', String(on));
    }
    const flag = document.querySelector('#flag-card');
    if (flag) {
      const on = state.flagged.has(item.vocab.id);
      flag.classList.toggle('active', on);
      flag.setAttribute('aria-pressed', String(on));
      flag.setAttribute('aria-label', translateUiText(on ? 'Bỏ đánh dấu từ khó' : 'Đánh dấu từ khó', state.language));
    }
    return true;
  }

  function repeatCurrent() {
    if (!state.answered || !state.session?.length) return;
    // A consolidation turn is already the second retrieval; it does not spawn a
    // third one, and it never becomes a first-pass practice retry.
    if (state.session[0].consolidation) return;
    if (queuePractice(state.session, state.session[0])) {
      state.sessionStats.practiceTotal += 1;
      actions.toast('Đã xếp một lượt luyện sau các thẻ còn lại, không đổi lịch ôn.');
    }
    advanceCard();
  }

  function finishSession({ expired = false } = {}) {
    if (!state.sessionStats) { actions.renderShell(); return; }
    // The summary replaces the card, so the sentence it was showing stops here too. Reached
    // from the timer as well as from `advanceCard`, and the timer path has no wrapper.
    cardChanged();
    sessionCtl.stopTimer();
    const total = state.sessionStats.total;
    const accuracy = total ? Math.round(state.sessionStats.correct / total * 100) : 0;
    // A question that was skipped or ran out of time was never answered: it is
    // reported as pending, and it is not part of correct/wrong.
    const stillQueued = state.session ? pendingTurnWords(state.session) : 0;
    const unanswered = expired
      ? Math.max(state.sessionStats.unanswered || 0, stillQueued)
      : state.skippedIds.size;
    const duration = Math.max(1, Math.round((Date.now() - state.sessionStats.startedAt) / 1000));
    // Only a session with at least one graded answer is a learning event. An
    // all-skipped or timed-out session is reported in the summary, but it must
    // not enter the accuracy history. XP is per word and is never paid for a session.
    const gradedAnswers = state.sessionStats.correct + state.sessionStats.wrong;
    if (gradedAnswers > 0) {
      state.history.push({
        date: new Date().toISOString(),
        total,
        correct: state.sessionStats.correct,
        wrong: state.sessionStats.wrong,
        accuracy,
        mode: state.sessionStats.mode,
        durationSec: duration
      });
      // Trim in memory too, so the dashboard count, what is stored and what an
      // export contains all describe the same retention window.
      state.history = state.history.slice(-HISTORY_LIMIT);
      saveHistory(state.history, storage);
    }
    const xpNow = calculateXp({ progressMap: state.progress });
    const badges = evaluateBadges({ stats: actions.stats(), streak: state.streak, xp: xpNow, seen: state.seenBadges });
    // A perfect session of at least five graded words is a real milestone; a
    // single answer or a reopened summary is not.
    if (!expired && total >= 5 && accuracy === 100
      && state.prefs?.celebrations !== false) launchConfetti();
    // The exercise breakdown of a re-practice session is counted from the
    // recorded turns, not from the plan. The plan can only name the exercise
    // of the words it asked in the exercise they were missed in; the words
    // that fell back to the classic rotation are asked in an exercise the
    // plan could not name, so counting the plan would leave them out of the
    // report and the report would say the session asked fewer words than it
    // did. The other sessions keep the counts of their plan.
    // The exercise breakdown is counted from the recorded turns, for every
    // session. It says what the session ASKED - words, one count each - and
    // how many of those were right, so the report shows where the mistakes
    // were and not only how many there were.
    //
    // A question that was displayed and never graded - the timed session
    // that expires on the screen - is still a word the session asked, and
    // the session counted it in its total, so it is counted here too.
    const outcomes = exerciseOutcomes(state.sessionStats.results);
    const displayed = String(state.sessionStats.displayedExercise || '');
    if (displayed) outcomes.total[displayed] = (outcomes.total[displayed] || 0) + 1;
    const exerciseCounts = outcomes.total;
    const exerciseCorrect = outcomes.correct;
    state.sessionSummary = {
      ...state.sessionStats,
      exerciseCounts,
      exerciseCorrect,
      accuracy,
      duration,
      unanswered,
      expired,
      xpGained: Math.max(0, xpNow - state.sessionXpStart),
      xpTotal: xpNow,
      badges: badges.filter(badge => badge.earned),
      newBadges: [...state.sessionBadges],
      dropped: state.sessionStats.dropped || 0,
      plannedTurns: state.sessionStats.plannedTurns || total
    };
    // Counters only: what was asked and how it went, never which words.
    actions.recordTelemetry('session-end', expired ? 'expired' : 'completed', {
      turns: total, correct: state.sessionStats.correct, wrong: state.sessionStats.wrong,
      unanswered, graded: gradedAnswers
    });
    state.session = null;
    state.question = null;
    state.answered = false;
    state.firstLook = false;
    state.lastAnswer = null;
    sessionCtl.clearMatch();
    state.skippedIds = new Set();
    actions.renderShell();
  }

  return {
    sessionCtl,
    enforceStudyPool,
    updateTimerDom,
    startPrioritySession,
    celebrateIfEarned,
    startSession,
    // The re-practice session. It has to be returned, not just defined: the
    // summary's button calls it through `actions`, and a function that is not
    // in this object is `undefined` for the caller that destructures it.
    startReviewSession,
    nextQuestion,
    questionModeFor,
    markIntroduced,
    startFirstLookQuiz,
    currentConsolidationGap,
    pendingTurnWords,
    handleAnswer,
    advanceCard,
    skipCard,
    returnToSkipped,
    refreshCardToggles,
    repeatCurrent,
    finishSession,
    clearActiveSession,
  };
}
