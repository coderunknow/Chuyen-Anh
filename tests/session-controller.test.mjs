// Session controller (src/app/app/session-controller.js), extracted from createApp.
//
// The controller owns the countdown of a timed session, the matching board of the current turn, and the
// resolution of a matching attempt. These tests drive it directly on a fake clock and a fake interval, with
// the real domain functions for grading, progress, masking and the match selection rules. They check:
//   * timer expiry: the view follows the clock, pending words are counted once, the session is finished;
//   * cleanup: the interval is cleared on stop, on restart and on expiry, and no tick runs afterwards;
//   * match resolution: correct, wrong and repeated attempts grade each pair once, and the board state
//     (selections, the flash of the last wrong attempt) follows the same rules as before;
//   * repeated transitions: a board survives re-renders, a turn can be restarted, and a timer can be
//     restarted after expiry, without leaking state from the previous turn.
// It also checks the source boundary: the controller is DOM-free and createApp hands it state and actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const { createSessionController } = await import(pathToFileURL(path.join(APP, 'app', 'session-controller.js')).href);
const { ensureProgress } = await import(pathToFileURL(path.join(APP, 'domain', 'scheduler.js')).href);

/* ---------------------------------------------------------------------
 * Harness
 * ------------------------------------------------------------------- */

function fakeClock(start = 1_000_000) {
  const clock = { t: start };
  clock.now = () => clock.t;
  return clock;
}

function fakeTimers() {
  const active = new Map();
  const timers = {
    created: [],
    cleared: 0,
    active,
    nextId: 1,
    setInterval(fn, ms) {
      const id = timers.nextId++;
      active.set(id, { fn, ms });
      timers.created.push({ id, ms });
      return id;
    },
    clearInterval(id) {
      if (active.delete(id)) timers.cleared += 1;
    },
    // Runs every active interval once, as the browser would after one second.
    fire() {
      for (const { fn } of [...active.values()]) fn();
    }
  };
  return timers;
}

const VOCAB = [
  { id: 'a', word: 'apple', meaning: 'quả táo' },
  { id: 'b', word: 'river', meaning: 'con sông' },
  { id: 'c', word: 'fast', meaning: 'a fast car' },
  { id: 'd', word: 'bank', meaning: 'ngân hàng' }
];

function matchTurn(ids) {
  return {
    match: true,
    pairs: ids.map(id => {
      const vocab = VOCAB.find(entry => entry.id === id);
      return { vocab, progress: null, resolved: false, missed: false };
    })
  };
}

function card(id, extra = {}) {
  return { vocab: VOCAB.find(entry => entry.id === id), progress: null, ...extra };
}

function harness({ session = null, sessionStats = null } = {}) {
  const clock = fakeClock();
  const timers = fakeTimers();
  const calls = { showTime: [], finish: [], renderCard: [], updateStreak: 0, persist: 0, recorded: [] };
  const state = {
    session,
    sessionStats,
    question: null,
    questionStarted: clock.now(),
    answered: false,
    answerResult: null,
    skippedIds: new Set(),
    progress: ensureProgress({}, VOCAB),
    view: 'learn'
  };
  const actions = {
    showTime: (seconds, limit) => calls.showTime.push({ seconds, limit }),
    finish: options => calls.finish.push(options),
    renderCard: container => calls.renderCard.push(container),
    updateStreak: () => { calls.updateStreak += 1; },
    persist: () => { calls.persist += 1; },
    noteProgressChange: () => { calls.noteProgressChange = (calls.noteProgressChange || 0) + 1; },
    recordTurnResult: result => { calls.recorded.push(result); }
  };
  const ctl = createSessionController({ state, actions, clock: clock.now, timers });
  return { ctl, state, calls, clock, timers };
}

function stats(overrides = {}) {
  return {
    total: 0, correct: 0, wrong: 0, completedTurns: 0, practiceTotal: 0, consolidationTotal: 0,
    startedAt: 0, mode: 'mixed', queued: 0, timed: true, timeLimit: 60, ...overrides
  };
}

/* ---------------------------------------------------------------------
 * Timer: start, tick and expiry
 * ------------------------------------------------------------------- */

test('starting the timer shows the full limit and schedules one tick per second', () => {
  const { ctl, calls, timers } = harness();
  ctl.startTimer(60);
  assert.equal(ctl.isRunning(), true);
  assert.equal(ctl.limit(), 60);
  assert.equal(ctl.remaining(), 60);
  assert.deepEqual(calls.showTime, [{ seconds: 60, limit: 60 }]);
  assert.equal(timers.created.length, 1);
  assert.equal(timers.created[0].ms, 1000);
});

test('each tick shows the remaining seconds from the clock, rounded up', () => {
  const { ctl, calls, clock, timers, state } = harness({ session: [card('a')], sessionStats: stats() });
  ctl.startTimer(10);
  clock.t += 400;
  timers.fire();
  assert.deepEqual(calls.showTime.at(-1), { seconds: 10, limit: 10 }, '9.6 s left shows as 10');
  clock.t += 600;
  timers.fire();
  assert.deepEqual(calls.showTime.at(-1), { seconds: 9, limit: 10 });
  assert.equal(state.session.length, 1, 'a running timer does not touch the session');
  assert.equal(calls.finish.length, 0);
});

test('expiry finishes the session as expired, counts pending words once, and clears the interval', () => {
  const skipped = card('d');
  const session = [
    card('a'),                       // one unanswered card
    matchTurn(['b', 'c']),           // a board with two open pairs
    { ...card('a'), practice: true }, // practice never counts as pending
    skipped                           // a skipped card is still queued, and must be counted once
  ];
  const sessionStats = stats({ total: 5 });
  const { ctl, state, calls, clock, timers } = harness({ session, sessionStats });
  state.skippedIds = new Set(['d']);
  state.view = 'settings';   // the learner is elsewhere when the clock runs out
  ctl.startTimer(10);
  ctl.startTurn(session[1], false);
  clock.t += 10_000;
  timers.fire();
  assert.equal(calls.finish.length, 1);
  assert.deepEqual(calls.finish[0], { expired: true });
  assert.equal(sessionStats.expired, true);
  assert.equal(sessionStats.unanswered, 4, '1 card + 2 open pairs + 1 skipped card, each once');
  assert.equal(sessionStats.completedTurns, 0, 'completedTurns is set when missing');
  assert.equal(state.session, null);
  assert.equal(state.question, null);
  assert.equal(state.answered, false);
  assert.equal(state.view, 'learn', 'the learner is moved to the study view');
  assert.equal(ctl.match(), null, 'the open board is dropped');
  assert.equal(ctl.isRunning(), false);
  assert.equal(timers.active.size, 0, 'no interval survives expiry');
});

test('expiry counts only the open pairs of a half-solved board', () => {
  const turn = matchTurn(['a', 'b', 'c']);
  const sessionStats = stats({ total: 3 });
  const { ctl, state, calls, clock, timers } = harness({ session: [turn], sessionStats });
  ctl.startTimer(5);
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});
  assert.equal(turn.pairs[0].resolved, true);
  clock.t += 5000;
  timers.fire();
  assert.equal(sessionStats.unanswered, 2, 'pairs b and c are open');
  assert.equal(sessionStats.correct, 1, 'the resolved pair keeps its grade');
  assert.equal(calls.finish.length, 1);
  assert.equal(state.session, null);
});

test('a tick with no session stops the timer without finishing anything', () => {
  const { ctl, state, calls, clock, timers } = harness({ session: [card('a')], sessionStats: stats() });
  ctl.startTimer(30);
  state.session = null;
  clock.t += 1000;
  timers.fire();
  assert.equal(ctl.isRunning(), false);
  assert.equal(calls.finish.length, 0);
  assert.equal(timers.active.size, 0);
});

test('expiry without session statistics stops the timer and leaves the session alone', () => {
  const session = [card('a')];
  const { ctl, state, calls, clock, timers } = harness({ session, sessionStats: null });
  ctl.startTimer(3);
  clock.t += 3000;
  timers.fire();
  assert.equal(calls.finish.length, 0);
  assert.equal(state.session, session, 'nothing was finished, so nothing was dropped');
  assert.equal(ctl.isRunning(), false);
});

test('invalid limits never start an interval', () => {
  for (const limit of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, undefined, null]) {
    const { ctl, timers, calls } = harness();
    ctl.startTimer(limit);
    assert.equal(ctl.isRunning(), false, `limit ${String(limit)}`);
    assert.equal(ctl.limit(), 0);
    assert.equal(ctl.remaining(), 0);
    assert.equal(timers.created.length, 0);
    assert.equal(calls.showTime.length, 0);
  }
});

test('restarting the timer leaves exactly one interval, with the new limit', () => {
  const { ctl, calls, clock, timers } = harness({ session: [card('a')], sessionStats: stats() });
  ctl.startTimer(30);
  ctl.startTimer(90);
  assert.equal(timers.active.size, 1, 'the first interval was cleared');
  assert.equal(timers.cleared, 1);
  assert.equal(ctl.limit(), 90);
  assert.equal(ctl.remaining(), 90);
  clock.t += 1000;
  timers.fire();
  assert.deepEqual(calls.showTime.at(-1), { seconds: 89, limit: 90 });
});

test('stopping the timer clears its interval, resets the figures, and is idempotent', () => {
  const { ctl, timers } = harness({ session: [card('a')], sessionStats: stats() });
  ctl.startTimer(30);
  ctl.stopTimer();
  ctl.stopTimer();
  assert.equal(ctl.isRunning(), false);
  assert.equal(ctl.limit(), 0);
  assert.equal(ctl.remaining(), 0);
  assert.equal(timers.active.size, 0);
  assert.equal(timers.cleared, 1, 'the interval was cleared once');
});

test('repeated timer transitions never leak an interval or a deadline', () => {
  const { ctl, clock, timers, state } = harness({ session: [card('a')], sessionStats: stats() });
  for (let round = 0; round < 5; round += 1) {
    state.session = [card('a')];
    state.sessionStats = stats();
    ctl.startTimer(4);
    ctl.startTimer(8);
    ctl.stopTimer();
    ctl.startTimer(2);
    clock.t += 2000;
    timers.fire();      // expires: the session is finished and the interval goes
    assert.equal(ctl.isRunning(), false, `round ${round}`);
    assert.equal(timers.active.size, 0, `round ${round}`);
    assert.equal(ctl.remaining(), 0);
  }
  // 5 rounds x (4 + 8 + 2) created; every created interval was cleared exactly once.
  assert.equal(timers.created.length, 15);
  assert.equal(timers.cleared, 15);
});

/* ---------------------------------------------------------------------
 * Matching: the board, the selections and the resolution
 * ------------------------------------------------------------------- */

test('a turn that starts in its introduction has no board until ensureMatch builds it', () => {
  const turn = matchTurn(['a', 'b']);
  const { ctl } = harness({ session: [turn], sessionStats: stats() });
  ctl.startTurn(turn, true);
  assert.equal(ctl.match(), null, 'introduction: no board yet');
  const board = ctl.ensureMatch(turn);
  assert.equal(ctl.match(), board);
  assert.deepEqual([...board.words].sort(), ['a', 'b']);
  assert.deepEqual(board.meanings.map(m => m.id).sort(), ['a', 'b']);
  assert.equal(board.wrongSeq, 0);
  assert.equal(board.wrongAt, null);
});

test('a board survives re-rendering: ensureMatch returns the same half-solved board', () => {
  const turn = matchTurn(['a', 'b']);
  const { ctl } = harness({ session: [turn], sessionStats: stats() });
  ctl.startTurn(turn, false);
  const first = ctl.ensureMatch(turn);
  ctl.choose('word', 'a', {});
  const again = ctl.ensureMatch(turn);
  assert.equal(again, first, 'the same object');
  assert.equal(again.selectedWord, 'a', 'the selection is kept across re-renders');
});

test('the meanings on the board are masked where the gloss quotes its headword', () => {
  const turn = matchTurn(['c']);
  const { ctl } = harness({ session: [turn], sessionStats: stats() });
  ctl.startTurn(turn, false);
  const board = ctl.ensureMatch(turn);
  assert.equal(board.meanings[0].text, 'a _____ car', 'the headword "fast" is masked in the tile');
});

test('a correct pair is graded once: progress, stats, persistence and streak all follow', () => {
  const turn = matchTurn(['a', 'b']);
  const stat = stats({ total: 2 });
  const { ctl, state, calls } = harness({ session: [turn], sessionStats: stat });
  state.skippedIds = new Set(['a']);
  const container = { id: 'content' };
  ctl.startTurn(turn, false);
  const before = state.progress.a;
  assert.equal(ctl.choose('word', 'a', container), true);
  assert.equal(calls.renderCard.length, 1, 'the selection re-renders the card');
  assert.equal(ctl.choose('meaning', 'a', container), true);
  assert.equal(turn.pairs[0].resolved, true);
  assert.notEqual(state.progress.a, before, 'the learner record changed');
  assert.equal(turn.pairs[0].progress, state.progress.a, 'the pair shows the stored record');
  assert.equal(stat.correct, 1);
  assert.equal(stat.wrong, 0);
  assert.equal(stat.completedTurns, 1);
  assert.equal(calls.persist, 1);
  assert.equal(calls.updateStreak, 1, 'a first-pass correct answer counts toward the streak');
  assert.equal(state.skippedIds.has('a'), false, 'a skipped card that was answered leaves the skipped list');
  assert.equal(calls.renderCard.at(-1), container, 'the resolution renders into the same card');
  assert.equal(state.answered, false, 'one pair of two: the turn is not finished');
  // The graded pair is recorded so the summary can name the words the
  // learner missed on the board. The board's records are written when the
  // board ends, so the words are listed in the order they were missed and
  // not in the order the pairs were resolved.
  assert.equal(calls.recorded.length, 0, 'the board is not finished, so nothing is written yet');
  ctl.choose('word', 'b', container);
  ctl.choose('meaning', 'b', container);
  assert.equal(calls.recorded.length, 2, 'the board writes its graded pairs when it ends');
  assert.deepEqual(calls.recorded[0], {
    id: 'a', word: 'apple', meaning: 'quả táo', pos: undefined, exercise: 'match', correct: true
  });
});

test('the board writes its pairs in the order the learner missed them', () => {
  // The learner claims "a" against the wrong meaning, then claims "b"
  // against the wrong meaning, and resolves "b" first. The board must write
  // the misses in the order they happened, not the order they were resolved.
  const turn = matchTurn(['a', 'b']);
  const { ctl, calls } = harness({ session: [turn], sessionStats: stats({ total: 2 }) });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});   // "a" is claimed wrongly
  ctl.choose('word', 'b', {});
  ctl.choose('meaning', 'a', {});   // "b" is claimed wrongly
  ctl.choose('word', 'b', {});
  ctl.choose('meaning', 'b', {});   // "b" is resolved first
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});   // "a" is resolved last
  assert.deepEqual(calls.recorded.map(entry => entry.id), ['a', 'b'],
    'the words are written in the order they were missed');
  assert.deepEqual(calls.recorded.map(entry => entry.correct), [false, false],
    'both claims were wrong');
});

test('a board the clock cut short writes the pairs it graded and drops the pending ones', () => {
  const turn = matchTurn(['a', 'b']);
  const stat = stats({ total: 2 });
  const { ctl, calls, timers, clock } = harness({ session: [turn], sessionStats: stat });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});   // "a" is resolved
  ctl.startTimer(60);
  clock.t += 61_000;               // the clock runs out with "b" still open
  timers.fire();
  assert.deepEqual(calls.recorded.map(entry => entry.id), ['a'],
    'the graded pair is written; the pending one is not');
  assert.equal(calls.finish.length, 1, 'the session ends');
});

test('a wrong claim flashes the pair and leaves both pairs open', () => {
  const turn = matchTurn(['a', 'b']);
  const stat = stats({ total: 2 });
  const { ctl, state, calls } = harness({ session: [turn], sessionStats: stat });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});
  const board = ctl.match();
  assert.equal(turn.pairs[0].missed, true, 'the claimed word is missed');
  assert.equal(turn.pairs[0].resolved, false, 'the claim does not resolve the pair');
  assert.equal(turn.pairs[1].missed, false, 'the meaning owner made no claim');
  assert.deepEqual(board.wrongAt, { word: 'a', meaning: 'b', seq: 1 });
  assert.equal(board.wrongSeq, 1);
  assert.equal(stat.wrong, 0, 'nothing is graded yet');
  assert.equal(calls.persist, 0);
  assert.equal(state.answered, false);
});

test('a missed pair resolved later is graded wrong and does not extend the streak', () => {
  const turn = matchTurn(['a', 'b']);
  const stat = stats({ total: 2 });
  const { ctl, calls } = harness({ session: [turn], sessionStats: stat });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});   // wrong claim on a
  ctl.choose('word', 'a', {});      // a fresh selection clears the flash
  assert.equal(ctl.match().wrongAt, null, 'the flash belongs to the completed attempt only');
  ctl.choose('meaning', 'a', {});   // the correct meaning now
  assert.equal(turn.pairs[0].resolved, true);
  assert.equal(stat.wrong, 1, 'a missed pair is a wrong resolution');
  assert.equal(stat.correct, 0);
  assert.equal(calls.updateStreak, 0, 'a missed pair is not a first-pass answer');
  assert.equal(calls.persist, 1);
});

test('completing the last pair finishes the turn with its result', () => {
  const turn = matchTurn(['a', 'b']);
  const { ctl, state } = harness({ session: [turn], sessionStats: stats({ total: 2 }) });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});   // a wrong claim: a is missed, both selections clear
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});   // a resolves, as a wrong pair
  assert.equal(state.answered, false, 'b is still open');
  ctl.choose('word', 'b', {});
  ctl.choose('meaning', 'b', {});   // b resolves correctly: the turn is finished
  assert.equal(state.answered, true);
  assert.deepEqual(state.answerResult, { match: true, correct: false, correctCount: 1, total: 2 });
});

test('a fully correct board reports a correct result', () => {
  const turn = matchTurn(['a', 'b']);
  const { ctl, state } = harness({ session: [turn], sessionStats: stats({ total: 2 }) });
  ctl.startTurn(turn, false);
  for (const id of ['a', 'b']) {
    ctl.choose('word', id, {});
    ctl.choose('meaning', id, {});
  }
  assert.equal(state.answered, true);
  assert.deepEqual(state.answerResult, { match: true, correct: true, correctCount: 2, total: 2 });
});

test('after the turn is answered, clicks change nothing', () => {
  const turn = matchTurn(['a']);
  const stat = stats({ total: 1 });
  const { ctl, state, calls } = harness({ session: [turn], sessionStats: stat });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});
  assert.equal(state.answered, true);
  const renders = calls.renderCard.length;
  assert.equal(ctl.choose('word', 'a', {}), false, 'a click on an answered board is refused');
  assert.equal(calls.renderCard.length, renders);
  assert.equal(stat.completedTurns, 1, 'the pair was not graded twice');
});

test('a resolved pair is not graded again when its tiles are clicked', () => {
  const turn = matchTurn(['a', 'b']);
  const stat = stats({ total: 2 });
  const { ctl, calls } = harness({ session: [turn], sessionStats: stat });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});
  const correct = stat.correct;
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});
  assert.equal(stat.correct, correct, 'the same pair is not graded again');
  assert.equal(stat.completedTurns, 1);
  assert.equal(calls.persist, 1);
});

test('a click with no open board is refused and renders nothing', () => {
  const { ctl, calls } = harness({ session: [card('a')], sessionStats: stats() });
  assert.equal(ctl.choose('word', 'a', {}), false);
  assert.equal(calls.renderCard.length, 0);
  assert.equal(calls.persist, 0);
});

test('clearing the board drops the selections and the flash; the next turn starts clean', () => {
  const first = matchTurn(['a', 'b']);
  const { ctl, state } = harness({ session: [first], sessionStats: stats({ total: 2 }) });
  ctl.startTurn(first, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});
  assert.equal(ctl.match().wrongSeq, 1);
  ctl.clearMatch();
  assert.equal(ctl.match(), null);
  const second = matchTurn(['c', 'd']);
  state.session = [second];
  ctl.startTurn(second, false);
  assert.equal(ctl.match().wrongSeq, 0, 'a new turn carries no earlier flash');
  assert.equal(ctl.match().selectedWord, null);
  assert.equal(ctl.match().turn, second);
});

test('starting a new turn while a board is open replaces it', () => {
  const first = matchTurn(['a', 'b']);
  const { ctl } = harness({ session: [first], sessionStats: stats() });
  ctl.startTurn(first, false);
  ctl.choose('word', 'a', {});
  const next = matchTurn(['c']);
  ctl.startTurn(next, false);
  assert.equal(ctl.match().turn, next);
  assert.equal(ctl.match().selectedWord, null, 'the earlier selection is gone');
});

test('a timed expiry during a match clears the board and the countdown together', () => {
  const turn = matchTurn(['a']);
  const { ctl, state, clock, timers } = harness({ session: [turn], sessionStats: stats({ total: 1 }) });
  ctl.startTimer(2);
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  clock.t += 2000;
  timers.fire();
  assert.equal(ctl.match(), null);
  assert.equal(ctl.isRunning(), false);
  assert.equal(state.session, null);
});

/* ---------------------------------------------------------------------
 * Source boundary
 * ------------------------------------------------------------------- */

test('the controller is DOM-free: every screen update goes through actions', () => {
  const source = fs.readFileSync(path.join(APP, 'app', 'session-controller.js'), 'utf8');
  for (const token of ['document.', 'window.', 'innerHTML', 'querySelector', 'localStorage']) {
    assert.equal(source.includes(token), false, `session-controller.js must not use ${token}`);
  }
  assert.match(source, /export function createSessionController\(\{\s*state,\s*actions,/);
});

test('createApp no longer owns the countdown or the board, and hands them to the controller', () => {
  const main = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');
  for (const moved of [
    'function startSessionTimer(', 'function stopSessionTimer(', 'function tickSessionTimer(', 'function expireSession(',
    'function createMatchState(', 'function gradeMatchPair(', 'function resolveMatchAttempt('
  ]) {
    assert.equal(main.includes(moved), false, `${moved} must live in session-controller.js`);
  }
  assert.equal(/let matchState\b|let sessionTimer\b|let sessionDeadline\b|let sessionLimit\b/.test(main), false,
    'the timer and board variables are owned by the controller');
  // The wiring moved with the card flow into session-flow.js; createApp composes that flow.
  const flow = fs.readFileSync(path.join(APP, 'app', 'session-flow.js'), 'utf8');
  assert.match(main, /const sessionFlow = createSessionFlow\(\{/, 'createApp composes the card flow');
  assert.match(flow, /const sessionCtl = createSessionController\(\{/);
  assert.match(flow, /showTime: \(seconds, timeLimit\) => updateTimerDom\(seconds, timeLimit\)/);
  assert.match(flow, /renderCard: container => actions\.renderFlashcard\(container\)/);
});

test('a board that is rebuilt keeps the pairs it graded', () => {
  // The CEFR filter changed under a half-solved board: the board is cleared
  // and built again. The pair that was graded was answered - its progress
  // was updated - so it must still be written. A word that was graded and
  // then lost with the board would vanish from the missed list, and it
  // cannot be graded again to make up for it.
  const turn = matchTurn(['a', 'b']);
  const { ctl, calls } = harness({ session: [turn], sessionStats: stats({ total: 2 }) });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});   // "a" is claimed wrongly
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});   // "a" is resolved, and graded wrong
  assert.deepEqual(calls.recorded, [], 'the board has not ended, so nothing is written yet');

  // The board is cleared and built again for the same turn.
  ctl.clearMatch();
  assert.deepEqual(calls.recorded.map(entry => entry.id), ['a'],
    'the graded pair is written when the board goes, so it is not lost');
  assert.deepEqual(calls.recorded.map(entry => entry.correct), [false]);
});

test('a rebuilt board does not write a pair twice', () => {
  const turn = matchTurn(['a', 'b']);
  const { ctl, calls } = harness({ session: [turn], sessionStats: stats({ total: 2 }) });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});   // "a" is claimed wrongly
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});   // "a" is resolved, and graded wrong
  ctl.clearMatch();
  ctl.startTurn(turn, false);
  ctl.clearMatch();
  assert.deepEqual(calls.recorded.map(entry => entry.id), ['a'], 'the pair is written once');
});

test('the miss counter continues across a rebuilt board', () => {
  // "a" is missed before the rebuild, "b" after it. Both must not take the
  // same sequence number, or the flush can order them the wrong way.
  const turn = matchTurn(['a', 'b']);
  const { ctl, calls } = harness({ session: [turn], sessionStats: stats({ total: 2 }) });
  ctl.startTurn(turn, false);
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'b', {});   // "a" is claimed wrongly
  ctl.clearMatch();                 // the CEFR filter changed under the board
  ctl.startTurn(turn, false);       // the board is built again
  ctl.choose('word', 'b', {});
  ctl.choose('meaning', 'a', {});   // "b" is claimed wrongly
  ctl.choose('word', 'b', {});
  ctl.choose('meaning', 'b', {});   // "b" is resolved first
  ctl.choose('word', 'a', {});
  ctl.choose('meaning', 'a', {});   // "a" is resolved last
  const written = calls.recorded.map(entry => entry.id);
  assert.deepEqual(written, ['a', 'b'], 'the words are written in the order they were missed');
  assert.equal(new Set(written).size, written.length, 'no word is written twice');
});
