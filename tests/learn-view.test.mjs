// Learn and session rendering (src/app/app/learn-view.js), extracted from createApp.
//
// The module draws the flashcard for every turn kind, the answer feedback, the matching board and its
// result, the session timer row and the session summary, and binds their controls. It owns no state:
// these tests give it a plain state object, the real session controller (which owns the timer and the
// matching board) and recorded actions, then check three things:
//   * flashcards: the question markup for each mode, the flip and reveal paths, and the answer controls;
//   * feedback: the correct and wrong verdicts, the next-card control and where focus lands;
//   * matching: the board is built from the controller's state, a pair resolves once, a wrong pair is
//     flagged and the board result is reported;
//   * summaries and the timer row: the numbers shown, the expired variant and the summary actions.
// A small DOM model parses the rendered markup, so clicks and redraws behave as they do in the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createLearnView } = await import(url('app/learn-view.js'));
const { createSessionController } = await import(url('app/session-controller.js'));
const { MODES } = await import(url('core/constants.js'));
const { ensureProgress } = await import(url('domain/scheduler.js'));
const { DEFAULT_PREFS } = await import(url('core/state-and-storage.js'));

// The rendered markup uses CSS.escape in the focus path; Node has no CSS global.
if (typeof globalThis.CSS === 'undefined') {
  globalThis.CSS = { escape: value => String(value).replace(/["\\]/g, '\\$&') };
}

// ------------------------------------------------------------------ fake DOM

const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source']);
const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

class Node {
  constructor(tag, attrs = new Map()) {
    this.tag = tag;
    this.attrs = attrs;
    this.children = [];
    this.listeners = [];
    this.focused = false;
    this.dataset = {};
    for (const [key, value] of attrs) {
      if (key.startsWith('data-')) this.dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    }
  }
  get id() { return this.attrs.get('id') ?? ''; }
  set innerHTML(html) { this.children = parse(html); }
  addEventListener(type, fn) { this.listeners.push({ type, fn }); }
  fire(type, event = {}) { for (const l of this.listeners.filter(x => x.type === type)) l.fn({ preventDefault() {}, ...event }); }
  click(event) { this.fire('click', event); }
  focus() { this.focused = true; }
  descendants() {
    const out = [];
    const walk = node => { for (const child of node.children) { out.push(child); walk(child); } };
    walk(this);
    return out;
  }
  querySelectorAll(selector) { return this.descendants().filter(el => matches(el, selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  text() { return this.children.map(c => c.text()).join(''); }
}

function parse(html) {
  const root = new Node('#root');
  const stack = [root];
  let last = 0;
  for (const match of html.matchAll(TAG)) {
    const text = html.slice(last, match.index);
    if (text.trim()) stack[stack.length - 1].children.push(textNode(text));
    last = match.index + match[0].length;
    const [, closing, tag, attrText] = match;
    if (closing) {
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tag === tag) { stack.length = i; break; }
      }
      continue;
    }
    const attrs = new Map();
    for (const a of attrText.matchAll(ATTR)) attrs.set(a[1], a[2] ?? a[3] ?? a[4] ?? '');
    const el = new Node(tag, attrs);
    stack[stack.length - 1].children.push(el);
    if (!VOID.has(tag) && !match[4]) stack.push(el);
  }
  const tail = html.slice(last);
  if (tail.trim()) stack[stack.length - 1].children.push(textNode(tail));
  return root.children;
}

function textNode(value) {
  return { tag: '#text', attrs: new Map(), children: [], text: () => value, descendants: () => [] };
}

// Supports the selector forms the Learn view uses: #id, .class, [attr], [attr="value"] and :not(:disabled).
function matches(el, selector) {
  if (!el.attrs) return false;
  const skipDisabled = /:not\(:disabled\)$/.test(selector);
  const base = selector.replace(/:not\(:disabled\)$/, '');
  if (skipDisabled && el.attrs.has('disabled')) return false;
  const token = /#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g;
  if (base.replace(token, '').trim() !== '') throw new Error(`unsupported selector in test: ${selector}`);
  let ok = true;
  for (const m of base.matchAll(token)) {
    if (m[1] !== undefined) ok = ok && el.id === m[1];
    else if (m[2] !== undefined) ok = ok && (el.attrs.get('class') || '').split(/\s+/).includes(m[2]);
    else ok = ok && (m[4] === undefined ? el.attrs.has(m[3]) : el.attrs.get(m[3]) === m[4]);
  }
  return ok;
}

// ------------------------------------------------------------------ fixture

const DECK = [
  { id: 'w1', word: 'apple', pos: 'noun', meaning: 'quả táo', tags: ['level:B2'], examples: [{ en: 'I ate an apple.', vi: 'Tôi ăn một quả táo.' }] },
  { id: 'w2', word: 'river', pos: 'noun', meaning: 'dòng sông', tags: ['level:C1'], examples: [{ en: 'The river is wide.', vi: 'Dòng sông rộng.' }] },
  { id: 'w3', word: 'table', pos: 'noun', meaning: 'cái bàn', tags: ['level:A1'], examples: [{ en: 'The table is red.', vi: 'Cái bàn màu đỏ.' }] }
];

const byId = id => DECK.find(entry => entry.id === id);

// A flashcard turn for one word, shaped like the session queue entries.
function turn(vocab, progress, extra = {}) {
  return { vocab, progress: progress[vocab.id], exercise: 'mc4', ...extra };
}

// A matching turn of two pairs, shaped like the queue entries the controller builds.
function matchItem(progress, ids = ['w1', 'w2']) {
  const pairs = ids.map(id => ({ vocab: byId(id), progress: progress[id], missed: false, resolved: false }));
  return { match: true, vocab: pairs[0].vocab, progress: progress[pairs[0].vocab.id], pairs, exercise: 'match' };
}

// Builds a view over a plain state object, the real session controller and recorded actions.
// `timers` can be replaced to drive the timer deterministically.
function harness({ session = [], question = null, stats = {}, timers, clock, cefrIds = null, prefs = null } = {}) {
  const progress = ensureProgress({}, DECK);
  const calls = [];
  const state = {
    session,
    sessionStats: { mode: 'priority', total: session.length, queued: session.length, correct: 0, wrong: 0,
      practiceTotal: 0, consolidationTotal: 0, turnSeq: 0, timed: false, ...stats },
    question,
    answered: false,
    answerResult: null,
    revealed: false,
    firstLook: false,
    lastAnswer: null,
    sessionSummary: null,
    skippedIds: new Set(),
    view: 'learn',
    favorites: new Set(),
    flagged: new Set(),
    progress,
    history: [],
    streak: { current: 0, best: 0, lastDay: null },
    prefs: prefs ? { ...DEFAULT_PREFS, ...prefs } : { ...DEFAULT_PREFS },
    language: 'vi',
    cefrSelection: { version: 1, levels: ['A1', 'B2', 'C1'], unclassified: false }
  };
  const container = new Node('div');
  const actions = {
    advanceCard() { calls.push(['advanceCard']); },
    clearActiveSession() { calls.push(['clearActiveSession']); },
    handleAnswer(value, revealed) { calls.push(['handleAnswer', value, revealed]); },
    renderShell() { calls.push(['renderShell']); },
    returnToSkipped(id) { calls.push(['returnToSkipped', id]); },
    setMeanings() { calls.push(['setMeanings']); },
    skipCard() { calls.push(['skipCard']); },
    startFirstLookQuiz() { calls.push(['startFirstLookQuiz']); },
    startPrioritySession() { calls.push(['startPrioritySession']); },
    startSession() { calls.push(['startSession']); },
    startReviewSession(ids, missedExercises) { calls.push(['startReviewSession', ids, missedExercises]); },
    toggleFavorite() { calls.push(['toggleFavorite']); },
    toggleFlagged() { calls.push(['toggleFlagged']); },
    updateTimerDom() { calls.push(['updateTimerDom']); },
    speak: payload => { calls.push(['speak', payload]); return true; },
    bindSpeech: (container, resolve) => {
      const buttons = container.querySelectorAll('[data-speak]');
      for (const button of buttons) button.addEventListener('click', () => calls.push(['speak', resolve(button)]));
      return buttons.length;
    }
  };
  // The controller's own actions: a board change re-renders the card through the view.
  let view;
  const controllerActions = {
    renderCard: c => view.renderFlashcard(c),
    showTime: () => {},
    updateStreak: () => {},
    persist: () => calls.push(['persist']),
    finish: () => calls.push(['finish']),
    noteProgressChange: () => calls.push(['noteProgressChange'])
  };
  const sessionControl = createSessionController({
    state,
    actions: controllerActions,
    clock: clock ?? (() => 0),
    timers: timers ?? { setInterval: () => 1, clearInterval: () => {} }
  });
  const data = {
    deck: DECK,
    vocabulary: DECK,
    cefrDeck: () => DECK.filter(entry => !cefrIds || cefrIds.includes(entry.id)),
    // The view asks createApp for the memoised id set of that same filtered deck; the fixture
    // derives it from `cefrDeck` so a divergence between the two is still a test failure here.
    studyPoolIds: () => new Set(DECK.filter(entry => !cefrIds || cefrIds.includes(entry.id)).map(entry => entry.id)),
    poolStats: ids => ({ total: ids.size, eligible: ids.size, due: 0, new: ids.size, weak: 0, mastered: 0, accuracy: 0 }),
    studyStats: () => ({ total: 0, eligible: 0, due: 0, new: 0, weak: 0, mastered: 0, accuracy: 0 }),
    meaningsHidden: () => false,
    pendingTurnWords: () => 0,
    consolidationGap: () => 0,
    sessionControl,
    // The study-config view is tested on its own; here it supplies fixed markup and no-op bindings.
    studyPanel: {
      configEffectiveMarkup: () => '<span>cấu hình</span>',
      studyConfigMarkup: ({ prefix }) => `<div id="${prefix}-config"></div>`,
      prioritySummaryMarkup: () => ({ html: '<p>tóm tắt</p>', disabled: false }),
      scopeChipsMarkup: ({ id }) => `<div id="${id}"></div>`,
      scopeHelpText: () => 'mô tả phạm vi',
      bindStudyConfig() {},
      bindStudyScope() {}
    }
  };
  view = createLearnView({ state, data, actions });
  return { view, state, container, calls, sessionControl, progress };
}

// ------------------------------------------------------------------ flashcards

test('a recognition question renders its answer choices as a named button group, not a radio group', () => {
  const h = harness();
  const vocab = byId('w1');
  h.state.session = [turn(vocab, h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [
    { id: 'a', text: 'quả táo', correct: true }, { id: 'b', text: 'dòng sông', correct: false }
  ] };
  h.view.renderFlashcard(h.container);
  const group = h.container.querySelector('.options');
  assert.ok(group, 'the choices are rendered');
  assert.equal(group.attrs.get('role'), 'group');
  assert.equal(group.attrs.get('aria-label'), 'Chọn nghĩa tiếng Việt');
  assert.equal(h.container.querySelector('[role="radiogroup"]'), null);
  assert.equal(h.container.querySelectorAll('[aria-checked]').length, 0);
  assert.equal(h.container.querySelectorAll('[data-option]').length, 2);
});

test('a choice click grades once through the action, and a double-click does not grade the card', () => {
  const h = harness();
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECALL, prompt: 'quả táo', answer: 'apple', options: [
    { id: 'apple', text: 'apple', correct: true }, { id: 'river', text: 'river', correct: false }
  ] };
  h.view.renderFlashcard(h.container);
  const [first, second] = h.container.querySelectorAll('[data-option]');
  first.click({ detail: 1 });
  second.click({ detail: 2 });
  assert.deepEqual(h.calls, [['handleAnswer', 'apple', undefined]], 'one answer, from the single click only');
});

test('a spelling question submits on Enter and on the submit button, and focuses the input', async () => {
  const h = harness();
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.SPELLING, prompt: 'quả táo', answer: 'apple', options: [] };
  h.view.renderFlashcard(h.container);
  const input = h.container.querySelector('#spelling-input');
  assert.ok(input, 'the input is rendered');
  assert.equal(input.attrs.get('aria-label'), 'Nhập từ tiếng Anh');
  input.value = 'apple';
  input.fire('keydown', { key: 'Enter' });
  h.container.querySelector('#submit-answer').click();
  assert.deepEqual(h.calls, [['handleAnswer', 'apple', undefined], ['handleAnswer', 'apple', undefined]]);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(input.focused, true, 'the input takes focus for the next answer');
});

test('a flashcard shows the prompt only until flipped, then offers the reveal verdicts', () => {
  const h = harness();
  h.state.session = [turn(byId('w2'), h.progress)];
  h.state.question = { mode: MODES.FLASHCARD, prompt: 'river', answer: 'dòng sông', options: [] };
  h.view.renderFlashcard(h.container);
  assert.ok(h.container.querySelector('#flip-card'), 'an unflipped card offers the flip');
  assert.equal(h.container.querySelector('#reveal-correct'), null);
  h.container.querySelector('#flip-card').click();
  assert.equal(h.state.revealed, true, 'the flip is recorded in the state');
  assert.ok(h.container.querySelector('#reveal-correct'), 'a revealed card offers the self-assessment');
  assert.ok(h.container.querySelector('#reveal-wrong'));
  h.container.querySelector('#reveal-correct').click();
  h.container.querySelector('#reveal-wrong').click();
  assert.deepEqual(h.calls, [
    ['handleAnswer', '__revealed_correct__', true],
    ['handleAnswer', '__revealed_wrong__', false]
  ]);
});

test('favourite and flag controls report their state and call their actions', () => {
  const h = harness();
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [
    { id: 'a', text: 'quả táo', correct: true }, { id: 'b', text: 'dòng sông', correct: false }
  ] };
  h.state.favorites.add('w1');
  h.view.renderFlashcard(h.container);
  const fav = h.container.querySelector('#favorite-card');
  assert.equal(fav.attrs.get('aria-pressed'), 'true', 'a starred word shows the pressed state');
  fav.click();
  h.container.querySelector('#flag-card').click();
  assert.deepEqual(h.calls.slice(0, 2), [['toggleFavorite'], ['toggleFlagged']]);
});

// ------------------------------------------------------------------ feedback

test('a wrong answer shows the correct answer, the next control, and moves focus to it', () => {
  const h = harness();
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [
    { id: 'a', text: 'quả táo', correct: true }, { id: 'b', text: 'dòng sông', correct: false }
  ] };
  h.state.answered = true;
  h.state.answerResult = { correct: false };
  h.state.lastAnswer = { wrong: true };
  h.view.renderFlashcard(h.container);
  const area = h.container.querySelector('#feedback-area');
  assert.match(area.text(), /Chưa đúng/);
  assert.match(area.text(), /Đáp án: quả táo/);
  assert.equal(area.querySelector('.feedback').attrs.get('role'), 'alert');
  assert.equal(area.querySelector('.feedback').attrs.get('class').includes('wrong'), true);
  const next = h.container.querySelector('#next-card');
  assert.ok(next, 'the next-card control is rendered');
  assert.equal(next.focused, true, 'focus moves to the next control');
  next.click();
  assert.deepEqual(h.calls, [['advanceCard']]);
});

test('a correct answer shows the positive verdict with the word and its meaning', () => {
  const h = harness();
  h.state.session = [turn(byId('w2'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'river', answer: 'dòng sông', options: [] };
  h.state.answered = true;
  h.state.answerResult = { correct: true };
  h.view.renderFlashcard(h.container);
  const area = h.container.querySelector('#feedback-area');
  assert.match(area.text(), /Chính xác!/);
  assert.match(area.text(), /river/);
  assert.match(area.text(), /dòng sông/);
  assert.equal(area.querySelector('.feedback').attrs.get('class').includes('correct'), true);
});

test('a practice turn explains that its result does not change the schedule', () => {
  const h = harness();
  h.state.session = [turn(byId('w1'), h.progress, { practice: true })];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [] };
  h.state.answered = true;
  h.state.answerResult = { correct: true };
  h.view.renderFlashcard(h.container);
  assert.match(h.container.querySelector('#feedback-area').text(), /Lượt luyện đã hoàn tất/);
});

// ------------------------------------------------------------------ matching

// Finds the tile for a word or meaning by its data attribute.
const wordTile = (c, id) => c.querySelector(`[data-match-word="${id}"]`);
const meaningTile = (c, id) => c.querySelector(`[data-match-meaning="${id}"]`);

test('a matching turn builds a board from the controller state with one tile per word and meaning', () => {
  const h = harness();
  const item = matchItem(h.progress);
  h.state.session = [item];
  h.state.question = { mode: MODES.RECOGNITION, prompt: '', answer: '', options: [] };
  h.view.renderFlashcard(h.container);
  assert.ok(h.container.querySelector('.match-board'), 'the board is rendered');
  assert.equal(h.container.querySelectorAll('[data-match-word]').length, 2);
  assert.equal(h.container.querySelectorAll('[data-match-meaning]').length, 2);
  assert.match(h.container.querySelector('.mode-label').text(), /Nối cặp · 0\/2 cặp/);
  assert.ok(h.sessionControl.match(), 'the board state lives in the controller, not the view');
});

test('choosing a word then its own meaning resolves the pair once, and the board reports a full success', () => {
  const h = harness();
  const item = matchItem(h.progress);
  h.state.session = [item];
  h.state.question = { mode: MODES.RECOGNITION, prompt: '', answer: '', options: [] };
  h.view.renderFlashcard(h.container);
  wordTile(h.container, 'w1').click({ detail: 1 });
  meaningTile(h.container, 'w1').click({ detail: 1 });
  assert.equal(h.state.progress.w1.wrongCount, 0);
  assert.equal(h.state.sessionStats.correct, 1, 'the first pair counts as correct');
  assert.equal(h.state.sessionStats.completedTurns, 1);
  // Resolved tiles cannot be resolved again: repeating the pair changes nothing.
  wordTile(h.container, 'w1').click({ detail: 1 });
  meaningTile(h.container, 'w1').click({ detail: 1 });
  assert.equal(h.state.sessionStats.correct, 1, 'a repeated resolution is ignored');
  // The second pair completes the board.
  wordTile(h.container, 'w2').click({ detail: 1 });
  meaningTile(h.container, 'w2').click({ detail: 1 });
  assert.equal(h.state.answered, true);
  assert.equal(h.state.answerResult.correct, true);
  assert.equal(h.state.answerResult.correctCount, 2);
  const feedback = h.container.querySelector('#feedback-area');
  assert.match(feedback.text(), /Đúng cả bàn/);
  assert.ok(h.container.querySelector('#next-card'), 'the board offers the next control');
});

test('a wrong pairing flags the attempt, marks only that pair, and the board ends with a count', () => {
  const h = harness();
  const item = matchItem(h.progress);
  h.state.session = [item];
  h.state.question = { mode: MODES.RECOGNITION, prompt: '', answer: '', options: [] };
  h.view.renderFlashcard(h.container);
  // Word w1 paired with the meaning of w2: a wrong claim.
  wordTile(h.container, 'w1').click({ detail: 1 });
  meaningTile(h.container, 'w2').click({ detail: 1 });
  assert.equal(h.sessionControl.match().wrongSeq, 1);
  assert.ok(h.container.querySelector('.match-error'), 'the error note is shown');
  assert.ok(wordTile(h.container, 'w1').attrs.get('class').includes('is-wrong'), 'the picked word is flashed');
  assert.ok(meaningTile(h.container, 'w2').attrs.get('class').includes('is-wrong'), 'the paired meaning is flashed');
  assert.equal(h.container.querySelectorAll('.is-wrong').length, 2, 'only the two tiles of the attempt are flashed');
  // Now complete the board correctly: w1's first pass was missed, w2 is correct.
  wordTile(h.container, 'w1').click({ detail: 1 });
  meaningTile(h.container, 'w1').click({ detail: 1 });
  wordTile(h.container, 'w2').click({ detail: 1 });
  meaningTile(h.container, 'w2').click({ detail: 1 });
  assert.equal(h.state.answered, true);
  assert.equal(h.state.answerResult.correct, false);
  assert.equal(h.state.answerResult.correctCount, 1);
  assert.match(h.container.querySelector('#feedback-area').text(), /1\/2 cặp đúng ngay lần đầu/);
});

test('a selection that does not complete a pair keeps the choice and does not grade anything', () => {
  const h = harness();
  h.state.session = [matchItem(h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: '', answer: '', options: [] };
  h.view.renderFlashcard(h.container);
  wordTile(h.container, 'w1').click({ detail: 1 });
  assert.equal(h.sessionControl.match().selectedWord, 'w1');
  assert.equal(h.state.sessionStats.completedTurns, undefined, 'nothing is graded yet');
  assert.ok(wordTile(h.container, 'w1').attrs.get('class').includes('is-selected'));
  assert.equal(wordTile(h.container, 'w1').attrs.get('aria-pressed'), 'true');
});

test('a double-click on a matching tile is ignored', () => {
  const h = harness();
  h.state.session = [matchItem(h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: '', answer: '', options: [] };
  h.view.renderFlashcard(h.container);
  wordTile(h.container, 'w1').click({ detail: 2 });
  assert.equal(h.sessionControl.match().selectedWord, null, 'the second click of a double-click selects nothing');
});

// ------------------------------------------------------------------ summaries

function summary(extra = {}) {
  return {
    total: 4, duration: 95, mode: 'priority', accuracy: 75, correct: 3, wrong: 1, unanswered: 0,
    expired: false, exerciseCounts: { mc4: 3, spelling: 1 }, badges: [], newBadges: [],
    xpGained: 12, xpTotal: 240, practiceTotal: 0, consolidationTotal: 0, dropped: 0,
    practiceCorrect: 0, practiceWrong: 0, consolidationCorrect: 0, consolidationWrong: 0,
    language: 'vi', ...extra
  };
}

test('a finished session shows its totals, accuracy and experience', () => {
  const h = harness();
  h.state.sessionSummary = summary();
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /Hoàn thành phiên học/);
  assert.match(text, /4 từ/);
  assert.match(text, /75%/);
  assert.match(text, /\+12/);
  assert.match(text, /Tổng 240 XP/);
  assert.match(text, /Bỏ trống/);
});

// A session that earned nothing reports `+0` against the unchanged total, and
// that is a correct report: `calculateXp` pays only for first-pass correct
// records and for history entries with `correct > 0`, so an all-wrong session
// earns nothing by design (pinned in tests/static-app.test.js). The browser
// suite's beta6 block parses exactly these two strings, and it failed in CI --
// chromium shard 3 at 24fc12f, firefox shard 3 at 6cba07c -- when quick10 was
// answered wrongly throughout, because the assertion demanded a positive gain.
// This pins the rendered shape those assertions read, so a change that stopped
// showing a zero gain honestly would fail here rather than in a browser shard.
test('a session that earned nothing reports +0 against the unchanged total', () => {
  const h = harness();
  h.state.sessionSummary = summary({ correct: 0, wrong: 10, accuracy: 0, xpGained: 0, xpTotal: 10800 });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /\+0(?!\d)/, 'the gain a session did not earn is shown as zero, not hidden');
  assert.match(text, /Tổng 10800 XP/, 'the total is the unchanged profile total');
  assert.doesNotMatch(text, /\+10800/, 'the lifetime total is never presented as this session\u2019s gain');
});

test('an expired session says so and counts the unanswered cards as empty, not wrong', () => {
  const h = harness();
  h.state.sessionSummary = summary({ expired: true, unanswered: 2, wrong: 0 });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /Hết giờ · phiên đã kết thúc/);
  assert.match(text, /2 câu chưa trả lời được tính là bỏ trống, không bị chấm sai/);
});

// The session summary names the words that were eligible but could not be
// asked, and the reason for each. A count alone tells the learner that
// words they can see on screen are missing from the session, and nothing
// about which or why.
test('the summary names the words that were left out and why', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    dropped: 2,
    droppedWords: [
      { word: 'pinnacle', reason: 'no-cloze-example' },
      { word: 'lantern', reason: 'no-distractor' }
    ]
  });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /pinnacle/);
  assert.match(text, /thiếu câu ví dụ/, 'the missing requirement is named');
  assert.match(text, /lantern/);
  assert.match(text, /không có đáp án nhiễu/);
});

test('the summary explains the left-out words in English when the page is English', () => {
  const h = harness();
  h.state.language = 'en';
  h.state.sessionSummary = summary({
    dropped: 1,
    droppedWords: [{ word: 'pinnacle', reason: 'no-cloze-example' }]
  });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /Words left out of this session/);
  assert.match(text, /no example sentence/);
  assert.doesNotMatch(text, /thiếu câu ví dụ/, 'no Vietnamese text is left in an English page');
});

test('the summary does not list left-out words when there were none', () => {
  const h = harness();
  h.state.sessionSummary = summary({ dropped: 0, droppedWords: [] });
  h.view.renderSummary(h.container);
  assert.doesNotMatch(h.container.text(), /Words left out of this session/);
  assert.doesNotMatch(h.container.text(), /Các từ không vào phiên này/);
});

test('the summary caps the list and says how many more there are', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    dropped: 12,
    droppedWords: Array.from({ length: 12 }, (_, i) => ({ word: `word${i}`, reason: 'no-cloze-example' }))
  });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /word0/);
  assert.doesNotMatch(text, /word8/, 'the list is capped, so the tail is not printed');
  assert.match(text, /4 từ nữa/, 'the number left out is still reported');
});

test('the summary actions return to a fresh learn view or to the dashboard', () => {
  const h = harness();
  h.state.sessionSummary = summary();
  h.view.renderSummary(h.container);
  h.container.querySelector('#again').click();
  assert.equal(h.state.sessionSummary, null);
  assert.equal(h.state.view, 'learn');
  assert.deepEqual(h.calls, [['renderShell']]);

  const k = harness();
  k.state.sessionSummary = summary();
  k.view.renderSummary(k.container);
  k.container.querySelector('#summary-dashboard').click();
  assert.equal(k.state.view, 'dashboard');
  assert.equal(k.state.sessionSummary, null);
  assert.deepEqual(k.calls, [['renderShell']]);
});

test('practice and consolidation turns are reported apart from first-pass accuracy', () => {
  const h = harness();
  h.state.sessionSummary = summary({ practiceTotal: 2, practiceCorrect: 1, practiceWrong: 1 });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(), /Luyện lại: 1 đúng · 1 chưa đúng \/ 2 lượt\. Không tính vào độ chính xác lần đầu hay lịch ôn\./);
});

// ------------------------------------------------------------------ timer row

test('a timed session shows the remaining time and turns low when 30 seconds or less are left', () => {
  let now = 0;
  const clock = () => now;
  const h = harness({ session: [], stats: { timed: true }, clock });
  h.sessionControl.startTimer(120);
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [
    { id: 'a', text: 'quả táo', correct: true }, { id: 'b', text: 'dòng sông', correct: false }
  ] };
  h.view.renderFlashcard(h.container);
  const timer = h.container.querySelector('#session-timer');
  assert.ok(timer, 'the timer row is rendered for a timed session');
  assert.equal(timer.text(), '02:00');
  assert.equal(timer.attrs.get('class').includes('is-low'), false);
  now = 100000; // 100 s later: 20 s remain
  h.view.renderFlashcard(h.container);
  assert.equal(h.container.querySelector('#session-timer').text(), '00:20');
  assert.equal(h.container.querySelector('#session-timer').attrs.get('class').includes('is-low'), true);
  assert.match(h.container.querySelector('.timer-note').text(), /câu bỏ trống không bị chấm sai/);
});

test('an untimed session renders no timer row', () => {
  const h = harness({ stats: { timed: false } });
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [] };
  h.view.renderFlashcard(h.container);
  assert.equal(h.container.querySelector('#session-timer'), null);
});

// ------------------------------------------------------------------ Learn home

test('the Learn home renders without a runtime error and offers its session cards', () => {
  // Regression: a free reference to closure state (favorites, skippedIds) made renderLearn throw in the
  // browser, so the Learn home showed no session cards. Rendering here exercises every reference.
  const h = harness();
  assert.doesNotThrow(() => h.view.renderLearn(h.container));
  for (const id of ['due', 'weak', 'new', 'favorites', 'random', 'quick10']) {
    assert.ok(h.container.querySelector(`[data-session="${id}"]`), `session card ${id} is rendered`);
  }
  assert.ok(h.container.querySelector('#learn-scope-help'), 'the study scope help is rendered');
});

test('the favourites card counts only starred words inside the selected CEFR levels', () => {
  // w1 is in the selected levels, w2 is starred but outside them: the card serves and counts only w1.
  const h = harness({ cefrIds: ['w1'] });
  h.state.favorites = new Set(['w1', 'w2']);
  h.view.renderLearn(h.container);
  const card = h.container.querySelector('[data-session="favorites"]');
  assert.ok(card, 'the favourites card is rendered');
  assert.match(card.text(), /1 từ/, 'one eligible favourite');
  assert.doesNotMatch(card.text(), /2 từ/, 'the word outside the level filter is not counted');
});

test('a skipped card is listed as a pending chip, and its return control hands it back', () => {
  const h = harness();
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [
    { id: 'a', text: 'quả táo', correct: true }, { id: 'b', text: 'dòng sông', correct: false }
  ] };
  h.state.skippedIds = new Set(['w2']);
  h.view.renderFlashcard(h.container);
  assert.match(h.container.text(), /Đã bỏ qua \(1\)/, 'the skipped count is shown');
  const back = h.container.querySelector('[data-return-id="w2"]');
  assert.ok(back, 'the skipped card offers a return control');
  back.click({ detail: 1 });
  assert.deepEqual(h.calls, [['returnToSkipped', 'w2']]);
});

// ------------------------------------------------------------------ separation of concerns

test('the view module reads and writes through the injected state and never touches storage', () => {
  const source = fs.readFileSync(path.join(APP, 'app', 'learn-view.js'), 'utf8');
  for (const forbidden of ['localStorage', 'sessionStorage', 'saveProgress(', 'saveHistory(', 'saveStreak(',
    'saveFavorites(', 'saveFlagged(', 'updateProgress(', 'persist(', 'document.']) {
    assert.equal(source.includes(forbidden), false, `learn-view.js must not use ${forbidden}`);
  }
  assert.match(source, /export function createLearnView\(\{ state, data, actions \}\)/);
});

test('the exit control leaves the session through the injected actions in order', () => {
  const h = harness();
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [] };
  h.view.renderFlashcard(h.container);
  h.container.querySelector('#exit-session').click();
  assert.deepEqual(h.calls, [['clearActiveSession'], ['renderShell']]);
});

// ---------------------------------------------------------------- missed words

// The summary names the words the learner got wrong and offers to ask them
// again. A count ("1 sai") says what happened; naming the word says which
// one, and the button turns the report into practice.
test('the summary names the words the learner missed', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 2,
    results: [
      { id: 'w1', word: 'lantern', meaning: 'ngọn đèn', pos: 'n', exercise: 'mc4', correct: false },
      { id: 'w2', word: 'harbour', meaning: 'cảng', pos: 'n', exercise: 'mc4', correct: false },
      { id: 'w3', word: 'pebble', meaning: 'sỏi', pos: 'n', exercise: 'spelling', correct: true }
    ]
  });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /Từ bạn trả lời sai \(2\)/, 'the block names the count');
  assert.match(text, /lantern/, 'the missed word is named');
  assert.match(text, /ngọn đèn/, 'the gloss of the missed word is shown');
  assert.doesNotMatch(text, /pebble/, 'a word that was answered correctly is not listed');
});

test('the summary has no missed-word block when nothing was missed', () => {
  const h = harness();
  h.state.sessionSummary = summary({ wrong: 0, results: [{ id: 'w3', word: 'pebble', correct: true }] });
  h.view.renderSummary(h.container);
  assert.doesNotMatch(h.container.text(), /Từ bạn trả lời sai/);
});

test('the missed-word block is in English on an English page', () => {
  const h = harness();
  h.state.language = 'en';
  h.state.sessionSummary = summary({
    wrong: 1,
    results: [{ id: 'w1', word: 'lantern', meaning: 'ngọn đèn', pos: 'n', exercise: 'mc4', correct: false }]
  });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /Words you missed \(1\)/);
  assert.match(text, /Practise these words again/);
});

test('the re-practice button asks exactly the missed words', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 2,
    results: [
      { id: 'w1', word: 'lantern', correct: false },
      { id: 'w2', word: 'harbour', correct: false },
      { id: 'w3', word: 'pebble', correct: true }
    ]
  });
  h.view.renderSummary(h.container);
  h.container.querySelector('#review-missed').click();
  const call = h.calls.find(entry => entry[0] === 'startReviewSession');
  assert.ok(call, 'the re-practice session is started');
  assert.deepEqual(call[1], ['w1', 'w2'], 'only the missed words are asked again');
});

test('the summary stays until the re-practice session actually starts', () => {
  // The request can be refused (every missed word left the CEFR filter in
  // another tab). Clearing the summary before the request would leave the
  // learner with nothing and no way to try again, so the summary is cleared
  // by `openSession`, when a session really starts.
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 1,
    results: [{ id: 'w1', word: 'lantern', correct: false }]
  });
  h.view.renderSummary(h.container);
  h.container.querySelector('#review-missed').click();
  assert.notEqual(h.state.sessionSummary, null, 'the summary is still there after a refused request');
  assert.ok(h.container.querySelector('#review-missed'), 'the button is still there to try again');
});

test('the summary caps the missed list and says how many were left out', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 12,
    results: Array.from({ length: 12 }, (_, index) => ({
      id: `w${index}`, word: `word${index}`, meaning: `nghĩa ${index}`, correct: false
    }))
  });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /word0/);
  assert.doesNotMatch(text, /word8/, 'the list is capped');
  assert.match(text, /4 từ nữa/, 'the number left out is still reported');
});

// A re-practice request names words, and the pool can refuse some of them.
// The summary of that session says how many were left out, so the report is
// still there after the toast that announced it is gone.
test('the summary reports the words a re-practice request could not serve', () => {
  const h = harness();
  h.state.sessionSummary = summary({ mode: 'review', reviewOmitted: 2 });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(),
    /2 từ đã yêu cầu ôn lại không còn nằm trong mức CEFR đang chọn nên không vào phiên này/);
});

test('the omission report is in English on an English page', () => {
  const h = harness();
  h.state.language = 'en';
  h.state.sessionSummary = summary({ mode: 'review', reviewOmitted: 1 });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(),
    /1 of the words you asked to review is no longer in the selected CEFR levels/);
});

test('a session that served every requested word reports no omission', () => {
  const h = harness();
  h.state.sessionSummary = summary({ mode: 'review', reviewOmitted: 0 });
  h.view.renderSummary(h.container);
  assert.doesNotMatch(h.container.text(), /từ đã yêu cầu ôn lại/);
});

test('the re-practice session is named in the summary', () => {
  const h = harness();
  h.state.sessionSummary = summary({ mode: 'review' });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(), /Ôn lại từ sai/, 'the session has a name of its own');
  assert.doesNotMatch(h.container.text(), /· Phiên học/, 'not the generic fallback');
});

// The exercise a word was missed in is named next to it, and it travels with
// the re-practice request so the word can be asked again the same way.
test('the summary names the exercise each word was missed in', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 1,
    results: [{ id: 'w1', word: 'lantern', meaning: 'ngọn đèn', exercise: 'fill_en', correct: false }]
  });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(), /Gõ từ/, 'the exercise the word was missed in is named');
});

test('a word with no recorded exercise is named without one', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 1,
    results: [{ id: 'w1', word: 'lantern', meaning: 'ngọn đèn', correct: false }]
  });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(), /lantern/);
  assert.doesNotMatch(h.container.text(), /Gõ từ/, 'no exercise is invented');
});

test('the re-practice request carries the exercise each word was missed in', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 2,
    results: [
      { id: 'w1', word: 'lantern', exercise: 'fill_en', correct: false },
      { id: 'w2', word: 'harbour', exercise: 'mc_en_vi', correct: false },
      { id: 'w3', word: 'pebble', exercise: 'mc_vi_en', correct: true }
    ]
  });
  h.view.renderSummary(h.container);
  h.container.querySelector('#review-missed').click();
  const call = h.calls.find(entry => entry[0] === 'startReviewSession');
  assert.ok(call, 'the re-practice session is started');
  assert.deepEqual(call[2], { w1: 'fill_en', w2: 'mc_en_vi' },
    'only the missed words carry the exercise they were missed in');
});

test('the summary reports the words a re-practice session had to ask differently', () => {
  const h = harness();
  h.state.sessionSummary = summary({ mode: 'review', reviewFallback: 2 });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(), /2 từ được hỏi lại bằng dạng bài khác/);
});

test('the different-exercise report is in English on an English page', () => {
  const h = harness();
  h.state.language = 'en';
  h.state.sessionSummary = summary({ mode: 'review', reviewFallback: 1 });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(), /1 of the words you asked to review is asked again in a different exercise/);
});

// ---------------------------------------------------------------- the per-word action

test('every missed word carries a button that asks exactly that word again', () => {
  // The learner often wants to go back to ONE word - the one they have just
  // read the definition of - and not to the whole set.
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 2,
    results: [
      { id: 'w1', word: 'lantern', exercise: 'fill_en', correct: false },
      { id: 'w2', word: 'harbour', exercise: 'mc_en_vi', correct: false }
    ]
  });
  h.view.renderSummary(h.container);
  const buttons = h.container.querySelectorAll('[data-review-word]');
  assert.equal(buttons.length, 2, 'each missed word carries its own action');
  buttons[1].click();
  const call = h.calls.find(entry => entry[0] === 'startReviewSession');
  assert.ok(call, 'the re-practice session is started');
  assert.deepEqual(call[1], ['w2'], 'only that word is asked again');
  assert.deepEqual(call[2], { w2: 'mc_en_vi' },
    'the word is asked in the exercise it was missed in');
});

test('a word with no recorded exercise is asked again without one', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 1,
    results: [{ id: 'w1', word: 'lantern', exercise: '', correct: false }]
  });
  h.view.renderSummary(h.container);
  h.container.querySelectorAll('[data-review-word]')[0].click();
  const call = h.calls.find(entry => entry[0] === 'startReviewSession');
  assert.deepEqual(call[1], ['w1']);
  assert.deepEqual(call[2], {}, 'there is no exercise to ask the word in');
});

test('the per-word button names the word, so it is not "a button" to a screen reader', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    wrong: 1,
    results: [{ id: 'w1', word: 'lantern', exercise: 'fill_en', correct: false }]
  });
  h.view.renderSummary(h.container);
  const button = h.container.querySelectorAll('[data-review-word]')[0];
  assert.match(button.attrs.get('aria-label'), /lantern/, 'the word is named');
  assert.equal(button.attrs.get('type'), 'button', 'it is a button, not a link');
});

// ------------------------------------------------------------------- the breakdown

test('the breakdown says how many of each exercise were right', () => {
  const h = harness();
  h.state.sessionSummary = summary({
    exerciseCounts: { fill_en: 3, mc_en_vi: 1 },
    exerciseCorrect: { fill_en: 1, mc_en_vi: 1 }
  });
  h.view.renderSummary(h.container);
  const text = h.container.text();
  assert.match(text, /1\/3 đúng/, 'the exercise with the mistakes says so');
  assert.doesNotMatch(text, /1\/1 đúng/, 'an exercise answered right says nothing');
});

test('the breakdown says the same in English', () => {
  const h = harness();
  h.state.language = 'en';
  h.state.sessionSummary = summary({
    exerciseCounts: { fill_en: 3, mc_en_vi: 1 },
    exerciseCorrect: { fill_en: 1, mc_en_vi: 1 }
  });
  h.view.renderSummary(h.container);
  assert.match(h.container.text(), /1 of 3 right/);
});

// ---------------------------------------------------------------- pronunciation ("hear the word")

test('pronunciation: a flashcard prompt is speakable, and the button speaks the word on screen', () => {
  const h = harness({ prefs: { speech: true } });
  h.state.session = [turn(byId('w2'), h.progress)];
  h.state.question = { mode: MODES.FLASHCARD, prompt: 'river', answer: 'dòng sông', options: [] };
  h.view.renderFlashcard(h.container);
  const button = h.container.querySelector('[data-speak]');
  assert.ok(button, 'the switch is on, so the card offers the pronunciation');
  assert.equal(button.dataset.speakText, 'river', 'it names the text the learner is reading');
  button.click();
  const spoken = h.calls.filter(([name]) => name === 'speak');
  assert.deepEqual(spoken, [['speak', { word: 'river', example: '' }]], 'one click, one request');
});

test('pronunciation: a recall prompt is Vietnamese, so no English voice is offered for it', () => {
  // The graded prompt is not always English: recall and spelling show the Vietnamese meaning.
  // Offering a speaker there would read "dòng sông" with an en-GB voice — a wrong answer to a
  // question nobody asked — so the button must be absent, not merely silent.
  const h = harness({ prefs: { speech: true } });
  h.state.session = [turn(byId('w2'), h.progress)];
  h.state.question = { mode: MODES.RECALL, prompt: 'dòng sông', answer: 'river', options: [] };
  h.view.renderFlashcard(h.container);
  assert.equal(h.container.querySelector('[data-speak]'), null, 'no speaker for a Vietnamese prompt');
});

test('pronunciation: with the switch off the card carries no speaker and binds nothing', () => {
  const h = harness();
  h.state.session = [turn(byId('w2'), h.progress)];
  h.state.question = { mode: MODES.FLASHCARD, prompt: 'river', answer: 'dòng sông', options: [] };
  h.view.renderFlashcard(h.container);
  assert.equal(h.container.querySelector('[data-speak]'), null, 'pronunciation is opt-in');
  assert.deepEqual(h.calls.filter(([name]) => name === 'speak'), [], 'and nothing is spoken');
});

test('pronunciation: the feedback panel speaks, not just the card (the panel is bound separately)', () => {
  // The feedback HTML is written into a container that was already bound, so its button is a
  // brand-new node. A real browser caught the regression this guards: the panel rendered the
  // control, the card's earlier bind never saw it, and clicking did nothing at all.
  const h = harness({ prefs: { speech: true } });
  h.state.session = [turn(byId('w1'), h.progress)];
  h.state.question = { mode: MODES.RECOGNITION, prompt: 'apple', answer: 'quả táo', options: [
    { id: 'a', text: 'quả táo', correct: true }, { id: 'b', text: 'dòng sông', correct: false }
  ] };
  h.view.renderFlashcard(h.container);
  h.state.answered = true;
  h.state.answerResult = { correct: true, consolidation: false };
  h.view.renderFlashcard(h.container);
  const area = h.container.querySelector('#feedback-area');
  assert.ok(area, 'the panel is rendered');
  // The shim understands simple selectors only, so the descendant query is done in two steps.
  const button = area.querySelectorAll('[data-speak]')[0];
  assert.ok(button, 'the feedback panel offers the pronunciation');
  assert.deepEqual(button.dataset, { speak: 'word', speakText: 'apple', speakExample: 'I ate an apple.' },
    'and it carries the sentence the panel prints');
  h.calls.length = 0;
  button.click();
  assert.deepEqual(h.calls.filter(([name]) => name === 'speak'),
    [['speak', { word: 'apple', example: 'I ate an apple.' }]], 'one click speaks the word then its example');
});

// PR #120, T22: the match-result row prints a word and its meaning and nothing else, so the
// speaker on that row must read the word and nothing else. Passing the example used to make
// the control read a sentence the learner could not see on the row — "the button's label names
// what it says" is the same rule the card and the ordinary feedback already follow.
test('the match result speaks only the word the row displays (T22)', () => {
  const h = harness({ prefs: { speech: true } });
  const item = matchItem(h.progress);
  h.state.session = [item];
  h.state.question = { mode: MODES.RECOGNITION, prompt: '', answer: '', options: [] };
  h.view.renderFlashcard(h.container);
  wordTile(h.container, 'w1').click({ detail: 1 });
  meaningTile(h.container, 'w1').click({ detail: 1 });
  wordTile(h.container, 'w2').click({ detail: 1 });
  meaningTile(h.container, 'w2').click({ detail: 1 });
  const rows = h.container.querySelectorAll('.match-result-row');
  assert.equal(rows.length, 2, 'both resolved pairs are summarised');
  rows.forEach((row, index) => {
    const wordEl = row.querySelector('.vocab-word');
    const button = row.querySelector('[data-speak]');
    assert.ok(wordEl, `row ${index} prints a word`);
    assert.ok(button, `row ${index} offers a speaker`);
    assert.equal(button.dataset.speakText, wordEl.text(),
      `row ${index} reads exactly the word it prints`);
    assert.equal('speakExample' in button.dataset, false,
      `row ${index} never offers an example it does not display`);
  });
});
