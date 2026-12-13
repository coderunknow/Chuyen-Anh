// Session timer, matching board and matching resolution, owned by one controller.
//
// What this module owns:
//   - the countdown of a timed session: one interval, its deadline and its limit;
//   - the matching board of the current turn: the selected tiles, the pairs the learner missed, and the
//     flash of the last wrong attempt;
//   - the resolution of a completed matching attempt: grading, the streak and persistence.
//   - the expiry of a timed session: pending words are counted and the session is finished.
//
// What it does not own: any DOM. Every screen update goes through `actions`, and every value it reads or
// writes on the session goes through `state` (accessors over createApp's live bindings). The clock, the
// interval, the shuffle and the prompt masking are injected, so the behaviour can be tested on a fake clock.
//
// The learning algorithm is untouched: grading calls updateProgress and streakCountsAnswer exactly as the
// card path does, and the match selection rules are applyMatchSelection. Pure helpers (shuffle, the prompt
// masking) are imported; only state and callbacks are injected.
import { maskAnswerInPrompt } from '../domain/masks.js';
import { applyMatchSelection, streakCountsAnswer } from '../domain/grading.js';
import { shuffle, updateProgress } from '../domain/scheduler.js';
import { EXERCISE_TYPES } from '../domain/study-config.js';
import { remainingSeconds } from '../domain/timer-and-progress.js';

const TICK_MS = 1000;

const defaultTimers = {
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: handle => clearInterval(handle)
};

export function createSessionController({
  state,
  actions,
  clock = () => Date.now(),
  timers = defaultTimers
}) {
  // The recorder for a graded pair is optional: the controller grades and
  // schedules the pair either way, and only the summary needs the record. A
  // caller without it gets the old behaviour, not a crash.
  const recordPairOutcome = typeof actions?.recordTurnResult === 'function' ? actions.recordTurnResult : () => {};
  // Timer: one handle for the whole session. Starting again stops the previous interval first.
  let timerHandle = null;
  let deadline = null;
  let limit = 0;
  // Matching board of the current turn. Null outside a matching turn and during its introduction.
  let matchState = null;

  /* ---------------------------------------------------------------------
   * Timer
   * ------------------------------------------------------------------- */

  function stopTimer() {
    if (timerHandle !== null) {
      timers.clearInterval(timerHandle);
      timerHandle = null;
    }
    deadline = null;
    limit = 0;
  }

  function remaining() {
    return remainingSeconds(deadline, clock());
  }

  function isRunning() {
    return timerHandle !== null;
  }

  function startTimer(seconds) {
    stopTimer();
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    limit = seconds;
    deadline = clock() + seconds * 1000;
    actions.showTime(seconds, limit);
    timerHandle = timers.setInterval(tick, TICK_MS);
  }

  function tick() {
    if (!state.session) { stopTimer(); return; }
    const left = remaining();
    actions.showTime(left, limit);
    if (left <= 0) expire();
  }

  // The clock ran out: the learner may be on another screen, so the view follows the clock. Words that were
  // never answered (including skipped cards, which are still in the queue) are counted once, as pending.
  function expire() {
    if (!state.session || !state.sessionStats) { stopTimer(); return; }
    stopTimer();
    // A board the clock cut short still has its graded pairs: they were
    // answered, so they are recorded. The pairs that were never resolved stay
    // pending and are never written.
    flushMatchRecords();
    state.view = 'learn';
    const pendingWords = state.session.reduce((total, turn) => total + (turn.match
      ? turn.pairs.filter(pair => !pair.resolved).length
      : (turn.practice || turn.consolidation ? 0 : 1)), 0);
    const stats = state.sessionStats;
    stats.expired = true;
    stats.unanswered = pendingWords;
    stats.completedTurns = stats.completedTurns || 0;
    state.answered = false;
    state.session = null;
    state.question = null;
    matchState = null;
    actions.finish({ expired: true });
  }

  /* ---------------------------------------------------------------------
   * Matching board
   * ------------------------------------------------------------------- */

  function createMatchState(turn) {
    turn.pairs.forEach(pair => { pair.progress = state.progress[pair.vocab.id] || pair.progress; });
    return {
      turn,
      words: shuffle(turn.pairs.map(pair => pair.vocab.id)),
      // A tile's gloss may quote its own headword in a usage pattern; masked,
      // the tile can no longer be paired by string matching alone.
      meanings: shuffle(turn.pairs.map(pair => ({ id: pair.vocab.id, text: maskAnswerInPrompt(pair.vocab.meaning, pair.vocab.word) }))),
      selectedWord: null,
      selectedMeaning: null,
      // The miss counter continues where the board left off. A board that is
      // rebuilt (the CEFR filter changed under it) keeps the pairs it has
      // already graded, and a new miss must not take a sequence number one
      // of them already has: two pairs with the same sequence would be
      // flushed in the wrong order.
      wrongSeq: turn.pairs.reduce((max, pair) => (
        Number.isInteger(pair.missSeq) && pair.missSeq > max ? pair.missSeq : max
      ), 0),
      wrongAt: null,
      // The board's graded pairs, waiting to be written. The summary promises
      // the missed words "in the order they were missed", and the learner does
      // not resolve the pairs in that order: a wrong claim can come first and
      // its pair can be resolved last. The records are therefore buffered and
      // written in miss order when the board ends.
      records: []
    };
  }

  // A board is built when its turn starts, so a re-render never resets a half-solved board. A board that is
  // still in its introduction is built later, by ensureMatch, once the introduction is confirmed.
  function startTurn(item, firstLook) {
    matchState = firstLook ? null : createMatchState(item);
  }

  function ensureMatch(item) {
    return matchState || (matchState = createMatchState(item));
  }

  function match() {
    return matchState;
  }

  // The board is gone: the turn was rebuilt, the session was cleared, or the
  // next turn started.
  //
  // The pairs that were GRADED keep their record. They were answered, their
  // progress was updated, and a word that was graded and then lost with the
  // board must still be in the missed list - otherwise it cannot enter the
  // re-practice session, and it cannot be graded again to make up for it.
  // The pairs that were never resolved stay pending and are never written.
  function clearMatch() {
    flushMatchRecords();
    matchState = null;
  }

  // One pair, one grade: a stale or repeated resolution stops here.
  function gradePair(pair, correct) {
    if (!pair || pair.resolved) return;
    const id = pair.vocab.id;
    const updated = updateProgress(state.progress[id], correct, clock() - state.questionStarted);
    state.progress[id] = updated;
    pair.progress = updated;
    pair.resolved = true;
    actions.noteProgressChange();
    // A matching turn grades one pair at a time, and each pair is a word the
    // learner can miss. The record is what lets the summary name the words
    // that were missed on the board, and offer to ask them again.
    //
    // The record is BUFFERED, not written: the board's words are listed in
    // the order the learner missed them, and the learner resolves the pairs
    // in whatever order the board lets them. The buffer is flushed in miss
    // order when the board ends, so the order the learner saw is the order
    // the summary lists and the review session asks.
    if (matchState) {
      matchState.records.push({
        result: {
          id: pair.vocab.id,
          word: pair.vocab.word,
          meaning: pair.vocab.meaning,
          pos: pair.vocab.pos,
          exercise: EXERCISE_TYPES.MATCH,
          correct
        },
        // The sequence of the claim that missed this pair. A pair that was
        // never missed keeps its resolution order, after the missed ones.
        missSeq: Number.isInteger(pair.missSeq) ? pair.missSeq : null,
        order: matchState.records.length
      });
    }

    const stats = state.sessionStats;
    stats.completedTurns = (stats.completedTurns || 0) + 1;
    if (correct) stats.correct += 1; else stats.wrong += 1;
    if (state.skippedIds.has(id)) state.skippedIds.delete(id);
  }

  // Writes the board's graded pairs, in the order the learner missed them.
  //
  // A pair that was claimed wrongly is listed first, in the order of the
  // claims; a pair that was never missed keeps its resolution order and
  // follows them. Every graded pair is written exactly once, and a pair the
  // clock cut short is never written: it is pending, not wrong.
  function flushMatchRecords() {
    if (!matchState) return;
    const records = matchState.records;
    matchState.records = [];
    records
      .slice()
      .sort((a, b) => (a.missSeq ?? Number.MAX_SAFE_INTEGER) - (b.missSeq ?? Number.MAX_SAFE_INTEGER)
        || a.order - b.order)
      .forEach(entry => recordPairOutcome(entry.result));
  }

  // Only a completed attempt reaches this function: applyMatchSelection has already decided that the click
  // filled the empty column and has cleared both selections, so nothing here can be triggered by merely
  // changing a selection, and the same attempt cannot be resolved twice.
  function resolve(attempt, container) {
    if (!matchState || state.answered || !attempt) return;
    const pairs = matchState.turn.pairs;
    const wordPair = pairs.find(pair => pair.vocab.id === attempt.wordId);
    const meaningPair = pairs.find(pair => pair.vocab.id === attempt.meaningId);
    if (!wordPair || wordPair.resolved || !meaningPair || meaningPair.resolved) return;
    if (attempt.wordId === attempt.meaningId) {
      // A resolution after a missed claim is neither first-pass nor correct.
      const resolvedCorrectly = !wordPair.missed;
      gradePair(wordPair, resolvedCorrectly);
      if (streakCountsAnswer({ firstPass: resolvedCorrectly, correct: resolvedCorrectly })) actions.updateStreak();
      actions.persist();
      if (pairs.every(pair => pair.resolved)) {
        // The board is finished: its pairs are written in miss order.
        flushMatchRecords();
        state.answered = true;
        state.answerResult = {
          match: true,
          correct: pairs.every(pair => !pair.missed),
          correctCount: pairs.filter(pair => !pair.missed).length,
          total: pairs.length
        };
      }
      actions.renderCard(container);
      return;
    }
    // The learner claimed the selected word carries the selected meaning: only that word's first pass is
    // missed. The word that owns the meaning tile made no claim and keeps its own first pass untouched.
    wordPair.missed = true;
    matchState.wrongSeq += 1;
    // The FIRST claim that missed this pair fixes its place in the order. A
    // second wrong claim on the same word does not move it: the learner
    // missed it once, and the summary lists it once.
    if (!Number.isInteger(wordPair.missSeq)) wordPair.missSeq = matchState.wrongSeq;
    matchState.wrongAt = { word: attempt.wordId, meaning: attempt.meaningId, seq: matchState.wrongSeq };
    actions.renderCard(container);
  }

  // One click on a tile. Returns false when there is no open board to act on, so the caller can skip its
  // focus handling exactly as before.
  function choose(side, id, container) {
    if (!matchState || state.answered) return false;
    const resolvedIds = new Set(matchState.turn.pairs.filter(pair => pair.resolved).map(pair => pair.vocab.id));
    const next = applyMatchSelection({
      selectedWord: matchState.selectedWord,
      selectedMeaning: matchState.selectedMeaning,
      resolvedIds
    }, side, id);
    matchState.selectedWord = next.selectedWord;
    matchState.selectedMeaning = next.selectedMeaning;
    if (next.attempt) {
      resolve(next.attempt, container);
    } else {
      // A fresh selection after a wrong pair clears that pair's flash: the mark belongs to the completed
      // attempt, not to this tile.
      matchState.wrongAt = null;
      actions.renderCard(container);
    }
    return true;
  }

  return {
    startTimer,
    stopTimer,
    remaining,
    limit: () => limit,
    isRunning,
    startTurn,
    ensureMatch,
    match,
    clearMatch,
    choose
  };
}
