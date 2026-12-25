// Dashboard rendering (src/app/app/dashboard-view.js), extracted from createApp.
//
// The module draws the overview: five metrics, the XP panel, the badge grid, the weak-word spotlight, the
// state-distribution bar with its legend, and the session history. It owns no state. These tests give it
// plain stored values through `state`, the study-pool figures through `data`, the real formatting helpers
// through `format`, and a recording `actions`, then check four things:
//   * the numbers: the pool-scoped figures and the lifetime figures come from the right population, and the
//     values match hand-computed fixtures (not a copy of the code under test);
//   * the spotlight and the history: which words and rows appear, their order, and their labels;
//   * the binding: the weak-session button calls the injected transition, and nothing else;
//   * hostile stored values: markup, unknown modes and malformed numbers never create elements, and the
//     mode label always comes from the fixed fallback when the stored mode is not a known label.
// The real-browser counterpart is tests/browser-sec01-dashboard-hostile.cjs; the visual baseline was
// captured before the extraction and compared byte-for-byte after it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createDashboardView } = await import(url('app/dashboard-view.js'));
const { calculateStats } = await import(url('domain/scheduler.js'));
const { stateLabel, sessionModeLabel } = await import(url('core/constants.js'));
const { escapeHtml } = await import(url('core/state-and-storage.js'));
const { formatCount } = await import(url('i18n/english-ui.js'));
const { formatDate, dateKey } = await import(url('ui/format.js'));
const { dailyGoalProgress, dueForecast } = await import(url('domain/study-goal.js'));
const { activityHeatmap, activitySummary, ACTIVITY_WEEKS_DEFAULT } = await import(url('domain/study-activity.js'));

const PAST = 1700000000000;
const FUTURE = 4102444800000;
const rec = (id, state, correctCount, wrongCount, nextReview) => ({
  id, state, correctCount, wrongCount, streak: correctCount > 0 ? 1 : 0,
  lastReviewed: PAST, nextReview, interval: 1, ease: 2.5, difficulty: 0.5
});

// The real formatting helpers, except passiveGlossSegment: the real one lives in createApp and reads the
// meaning-visibility setting. The stub keeps its contract: the content the view passes in is what is shown.
const format = {
  escapeHtml,
  formatCount,
  formatDate,
  stateLabel,
  sessionModeLabel,
  passiveGlossSegment: (entry, { className = 'vocab-meaning', content = null, separator = ' · ' } = {}) =>
    `${separator}<span class="${className}">${content ?? escapeHtml(entry.meaning)}</span>`
};

// A container that parses the weak-button markup into recording buttons, the way querySelectorAll would.
function makeContainer() {
  const container = {
    buttons: [],
    _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(value) {
      this._html = value;
      const count = (value.match(/data-session="weak"/g) || []).length;
      this.buttons = Array.from({ length: count }, () => ({
        listeners: [],
        addEventListener(type, fn) { this.listeners.push({ type, fn }); },
        click() { this.listeners.filter(l => l.type === 'click').forEach(l => l.fn({})); }
      }));
      // Flow 6: the recommended-session button and the shortcuts beside it. Parsed the same
      // way for the same reason — they are the controls the tests press.
      this.recommendButton = (() => {
        const tag = (value.match(/<button[^>]*id="dash-start-recommended"[^>]*>/g) || [])[0];
        if (!tag) return null;
        const listeners = [];
        return {
          dataset: { sessionMode: (tag.match(/data-session-mode="([^"]*)"/) || [])[1] || '' },
          addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
          click() { listeners.forEach(fn => fn({})); }
        };
      })();
      this.gotoButtons = [...value.matchAll(/<button[^>]*data-goto="([^"]*)"[^>]*>/g)].map(match => {
        const listeners = [];
        return {
          dataset: { goto: match[1] },
          addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
          click() { listeners.forEach(fn => fn({})); }
        };
      });
      // The signal panel's Hide buttons are the controls a keyboard learner is standing on
      // when a row disappears, so they are parsed the same way: an id, the fingerprint the
      // click carries, and a click that runs what was registered.
      this.dismissButtons = [...value.matchAll(/<button[^>]*data-signal-dismiss="([^"]*)"[^>]*>/g)]
        .map((match, index) => {
          const tag = match[0];
          const listeners = [];
          return {
            id: (tag.match(/id="([^"]*)"/) || [])[1] || `signal-dismiss-${index}`,
            dataset: {
              signalDismiss: match[1],
              signalEvidence: (tag.match(/data-signal-evidence="([^"]*)"/) || [])[1] || ''
            },
            addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
            click() { listeners.forEach(fn => fn({})); }
          };
        });
    },
    querySelectorAll(selector) {
      if (selector === '[data-session="weak"]') return this.buttons;
      if (selector === '[data-signal-dismiss]') return this.dismissButtons || [];
      if (selector === '[data-goto]') return this.gotoButtons || [];
      return [];
    },
    querySelector(selector) {
      if (!selector.startsWith('#')) return this.querySelectorAll(selector)[0] ?? null;
      const id = selector.slice(1);
      if (id === 'dash-start-recommended') return this.recommendButton || null;
      return (this.dismissButtons || []).find(button => button.id === id)
        || (id === 'signals-heading' ? { id, focus() {} } : null);
    }
  };
  return container;
}

function build({ deck = [], progress = {}, history = [], streak = { current: 0, longest: 0, lastDate: null },
  seenBadges = new Set(), language = 'vi', poolIds = null, studyConfig = { dailyGoal: 0 },
  prefs = null, signals = null, onDismiss = null } = {}) {
  const pool = poolIds ?? new Set(deck.map(entry => entry.id));
  const poolRecords = Object.fromEntries(Object.entries(progress).filter(([id]) => pool.has(id)));
  const calls = [];
  // `data.studySignals()` is read once for the markup and once more after a dismissal, so the
  // fixture hands back ONE array the test may shrink — that is what makes recomputing the
  // length after the click observable instead of an argument from render time.
  const liveSignals = signals ? [...signals] : null;
  const view = createDashboardView({
    state: { progress, history, streak, seenBadges, studyConfig, language, prefs: prefs || undefined },
    data: {
      deck,
      ...(liveSignals ? { studySignals: () => liveSignals } : {}),
      studyStats: () => calculateStats(poolRecords),
      lifetimeStats: () => calculateStats(progress),
      studyPoolIds: () => new Set(pool),
      dailyGoalProgress: () => dailyGoalProgress(progress, studyConfig.dailyGoal, dateKey()),
      dueForecast: () => dueForecast(progress, new Set(pool)),
      studyActivity: () => {
        const heatmap = activityHeatmap(progress, Date.now(), ACTIVITY_WEEKS_DEFAULT);
        return { heatmap, summary: activitySummary(heatmap.weeks.flat().reverse()) };
      }
    },
    format,
    actions: {
      startSession: type => calls.push(type),
      goto: target => calls.push(['goto', target]),
      ...(liveSignals ? {
        dismissSignal: (key, evidence) => {
          calls.push(['dismissSignal', key, evidence]);
          if (onDismiss) onDismiss(liveSignals);
          return true;
        },
        rerenderKeepingFocus: target => calls.push(['rerenderKeepingFocus', target])
      } : {})
    }
  });
  const container = makeContainer();
  view.renderDashboard(container);
  return { html: container.innerHTML, container, calls };
}

// Parse the metric cards into { label: value }.
function metrics(html) {
  const out = {};
  for (const m of html.matchAll(/<div class="metric-card"><strong>(.*?)<\/strong><span class="metric-label">(.*?)<\/span>/g)) {
    out[m[2]] = m[1];
  }
  return out;
}

const deck = [
  { id: '1', word: 'Adversity', meaning: 'nghịch cảnh' },
  { id: '2', word: 'Meticulous', meaning: 'tỉ mỉ' },
  { id: '3', word: 'Ambiguity', meaning: 'sự mơ hồ' },
  { id: '4', word: 'Resilient', meaning: 'kiên cường' },
  { id: '5', word: 'Eloquent', meaning: 'hùng biện' }
];

// Pool is ids 1..5. Record 9 sits outside the pool (a word the learner has filtered out by CEFR level).
const progress = {
  '1': rec('1', 'weak', 1, 4, PAST),
  '2': rec('2', 'weak', 0, 6, PAST),
  '3': rec('3', 'learning', 2, 1, PAST),
  '4': rec('4', 'review', 5, 0, FUTURE),
  '5': rec('5', 'mastered', 9, 0, FUTURE),
  '9': rec('9', 'weak', 0, 9, PAST)
};

test('metrics: pool figures count only the study pool; accuracy and streak are lifetime', () => {
  const { html } = build({ deck, progress, streak: { current: 3, longest: 7, lastDate: '2026-12-01' } });
  const m = metrics(html);
  // Pool records are 1..5: due is 1, 2 and 3 (nextReview in the past). Record 9 is out of the pool.
  assert.equal(m['Từ đến hạn ôn'], '3');
  // Weak in the pool: records 1 and 2. Record 9 is weak but outside the pool, so it is not counted.
  assert.equal(m['Từ yếu cần cải thiện'], '2');
  // Mastery: one mastered record among the five pool records is 20%.
  assert.equal(m['Mức độ thành thạo'], '20%');
  assert.match(html, /1\/5 từ đạt thành thạo/);
  // Accuracy is lifetime (it includes record 9): correct 17, wrong 20, so 17/37 = 46%.
  assert.equal(m['Độ chính xác'], '46%');
  assert.match(html, /Trên 37 lượt chấm lần đầu/);
  assert.equal(m['Chuỗi ngày học'], '3');
  assert.match(html, /Dài nhất 7 ngày/);
});

test('metrics: the pool note reports the pool size against the whole deck', () => {
  const { html } = build({ deck, progress, poolIds: new Set(['1', '2', '3']) });
  assert.match(html, /tính trên 3\/5 từ thuộc mức CEFR đang chọn/);
  const en = build({ deck, progress, poolIds: new Set(['1', '2', '3']), language: 'en' }).html;
  assert.match(en, /count the 3\/5 words inside the selected CEFR levels/);
});

test('XP panel: XP is one award per word, and history and volume add nothing', () => {
  // GM-02 (recall-only, answer 71). Six records carry 17 correct answers in total, but XP
  // counts awards, not answers: a word earns its award once, on its first correct unassisted
  // recall of a due review. Without awards on the records the panel shows zero, however many
  // answers were correct.
  const { html: none } = build({ deck, progress });
  assert.match(none, /<strong>0<\/strong><span>XP · cấp 1<\/span>/, 'correct counts alone earn no XP');
  // Four words have at least one correct answer, so four awards: 4 x 10 = 40.
  const awarded = Object.fromEntries(Object.entries(progress).map(([key, record]) =>
    [key, record.correctCount > 0 ? { ...record, xpAwards: 1 } : record]));
  const { html } = build({ deck, progress: awarded });
  assert.match(html, /<strong>40<\/strong><span>XP · cấp 1<\/span>/);
  assert.match(html, /aria-valuenow="\d+" aria-valuemin="0"/);
  // A session in the history adds nothing: XP is per word, never per session.
  const withHistory = build({ deck, progress: awarded, history: [
    { date: '2026-11-20T08:00:00.000Z', total: 12, correct: 9, wrong: 3, accuracy: 75, mode: 'quick10', durationSec: 300 }
  ] }).html;
  assert.match(withHistory, /<strong>40<\/strong>/, 'a session adds no XP of its own');
  const spamSession = build({ deck, progress: awarded, history: [
    { date: '2026-11-20T08:00:00.000Z', total: 12, correct: 0, wrong: 12, accuracy: 0, mode: 'quick10', durationSec: 300 }
  ] }).html;
  assert.match(spamSession, /<strong>40<\/strong>/, 'an all-wrong session adds no XP');
  // The hint states the rule the panel follows.
  assert.match(html, /XP cho mỗi từ lần đầu được nhớ đúng khi đến hạn ôn/);
});

test('badges: an earned badge is marked earned and the rest are locked', () => {
  const { html } = build({ deck, progress });
  // Grading a first answer has happened (correct and wrong counts are above zero): that badge is earned.
  assert.match(html, /<div class="badge badge--earned" title="[^"]*"><strong>Bước đầu tiên<\/strong>/);
  // A hundred words studied is far above this fixture: that badge is locked.
  assert.match(html, /<div class="badge badge--locked" title="[^"]*"><strong>Trăm từ<\/strong>/);
});

test('badges: a badge already recorded as seen stays earned', () => {
  const seen = new Set(['words_100']);
  const { html } = build({ deck, progress, seenBadges: seen });
  assert.match(html, /<div class="badge badge--earned" title="[^"]*"><strong>Trăm từ<\/strong>/);
});

test('spotlight: lists weak words inside the pool, most misses first, at most five', () => {
  const weakDeck = Array.from({ length: 7 }, (_, i) => ({ id: String(i + 1), word: `word${i + 1}`, meaning: `nghĩa ${i + 1}` }));
  const weakProgress = {};
  weakProgress['1'] = rec('1', 'weak', 0, 2, PAST);
  weakProgress['2'] = rec('2', 'weak', 0, 8, PAST);
  weakProgress['3'] = rec('3', 'weak', 0, 5, PAST);
  weakProgress['4'] = rec('4', 'weak', 0, 1, PAST);
  weakProgress['5'] = rec('5', 'weak', 0, 4, PAST);
  weakProgress['6'] = rec('6', 'weak', 0, 6, PAST);
  // Out of the pool: it has the most misses of all, but must not appear.
  weakProgress['7'] = rec('7', 'weak', 0, 99, PAST);
  const poolIds = new Set(['1', '2', '3', '4', '5', '6']);
  const { html } = build({ deck: weakDeck, progress: weakProgress, poolIds });
  const rows = [...html.matchAll(/<b class="vocab-word">(.*?)<\/b>.*?(\d+) lần sai/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(rows, [['word2', '8'], ['word6', '6'], ['word3', '5'], ['word5', '4'], ['word1', '2']]);
  assert.ok(!html.includes('word7'), 'a word outside the pool is not in the spotlight');
  assert.ok(!html.includes('word4'), 'only five rows');
});

test('spotlight: absent when no word in the pool is weak', () => {
  const { html } = build({ deck, progress: { '3': rec('3', 'learning', 2, 1, PAST) } });
  assert.ok(!html.includes('weak-spotlight'));
  assert.ok(!html.includes('Từ yếu cần cải thiện</div>'));
});

test('history: newest eight rows, mode labels, dates and accuracy', () => {
  const history = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-11-${String(10 + i).padStart(2, '0')}T08:00:00.000Z`, total: i + 1, correct: 1, wrong: 0,
    accuracy: 50 + i, mode: i === 9 ? 'sprint' : 'quick10', durationSec: 60
  }));
  const { html } = build({ deck, progress: {}, history });
  const rows = [...html.matchAll(/<div class="history-row"><div><b>(.*?)<\/b><small>(.*?) · (\d+) thẻ<\/small><\/div><strong>(\d+)%<\/strong>/g)];
  assert.equal(rows.length, 8, 'only the newest eight are shown');
  // Newest first: the last entry (10 cards, 59%, sprint) comes first.
  assert.equal(rows[0][1], sessionModeLabel('sprint'));
  assert.equal(rows[0][3], '10');
  assert.equal(rows[0][4], '59');
  assert.equal(rows[7][3], '3');
  assert.match(html, /<span style="color:var\(--muted\);font-size:\.73rem">10 phiên<\/span>/);
});

test('history: an empty history shows the empty message', () => {
  const { html } = build({ deck, progress: {}, history: [] });
  assert.match(html, /Chưa có phiên học\./);
});

test('binding: the weak-session button calls the injected transition with "weak"', () => {
  const { container, calls } = build({ deck, progress: { '1': rec('1', 'weak', 0, 3, PAST) } });
  assert.equal(container.buttons.length, 1);
  container.buttons[0].click();
  assert.deepEqual(calls, ['weak']);
});

test('distribution: the bar label and the legend carry the state counts', () => {
  const { html } = build({ deck, progress });
  // Pool counts: new 0 (no pool record is new), learning 1, weak 2, review 1, mastered 1.
  assert.match(html, /aria-label="[^"]*Đang học 1[^"]*Từ yếu 2[^"]*"/);
  assert.match(html, /<span><i aria-hidden="true" style="background:var\(--chart-weak\)"><\/i>Từ yếu · 2<\/span>/);
});

test('English note follows the language setting; labels are translated by the shell, not here', () => {
  // The view writes the pool note in the chosen language. The rest of the copy is Vietnamese here and is
  // translated by the app-wide UI translation after render; that pass is outside this module.
  const en = build({ deck, progress, language: 'en' }).html;
  assert.match(en, /Due, weak and mastery figures count the 5\/5 words inside the selected CEFR levels/);
  assert.match(en, /Tiến độ học trên thiết bị này/);
  const vi = build({ deck, progress, language: 'vi' }).html;
  assert.match(vi, /Chỉ số đến hạn, từ yếu và thành thạo/);
});

// ------------------------------------------------------------ hostile stored values

test('hostile: markup in the streak is shown as text, never as an element', () => {
  const payload = '<img src=x onerror="window.__pwned=true">';
  const { html } = build({ deck, progress, streak: { current: payload, longest: payload, lastDate: null } });
  assert.ok(!html.includes('<img'), 'no image element is created');
  assert.ok(html.includes(escapeHtml(payload)), 'the payload is shown escaped');
});

test('hostile: markup in a history entry is shown as text, and an unknown mode falls back', () => {
  const payload = '<img src=x onerror="window.__pwned=true">';
  const history = [{ date: '2026-11-20T08:00:00.000Z', total: payload, correct: 1, wrong: 0, accuracy: payload, mode: payload, durationSec: 1 }];
  const { html } = build({ deck, progress: {}, history });
  assert.ok(!html.includes('<img'), 'no image element is created');
  assert.ok(html.includes(escapeHtml(payload)), 'the numbers are shown escaped');
  assert.ok(html.includes('<b>Phiên học</b>'), 'an unknown mode shows the fixed fallback');
});

test('hostile: a mode that names an inherited property shows the fallback, not function text', () => {
  const history = ['constructor', '__proto__', 'toString', 'hasOwnProperty'].map((mode, i) => ({
    date: `2026-11-${20 + i}T08:00:00.000Z`, total: 3, correct: 2, wrong: 1, accuracy: 67, mode, durationSec: 30
  }));
  const { html } = build({ deck, progress: {}, history });
  assert.ok(!html.includes('function'), 'no function source is rendered');
  assert.ok(!html.includes('[native code]'), 'no native code text is rendered');
  assert.ok(!html.includes('[object Object]'), 'no object text is rendered');
  assert.equal((html.match(/<b>Phiên học<\/b>/g) || []).length, 4, 'all four fall back to the fixed label');
});

test('hostile: a non-numeric wrong count in a stored record cannot inject markup', () => {
  const payload = '<img src=x onerror="window.__pwned=true">';
  const bad = { '1': { ...rec('1', 'weak', 0, 1, PAST), wrongCount: payload } };
  const { html } = build({ deck, progress: bad });
  assert.ok(!html.includes('<img'), 'no image element is created');
});

test('hostile: markup in a deck word or meaning stays escaped', () => {
  const payload = '<img src=x onerror="window.__pwned=true">';
  const hostileDeck = [{ id: '1', word: payload, meaning: payload }];
  const { html } = build({ deck: hostileDeck, progress: { '1': rec('1', 'weak', 0, 2, PAST) } });
  assert.ok(!html.includes('<img'), 'no image element is created');
  assert.ok(html.includes(escapeHtml(payload)));
});

// ------------------------------------------------------------ boundary

test('boundary: the module writes no storage and calls no progress mutator', () => {
  const source = fs.readFileSync(path.join(APP, 'app', 'dashboard-view.js'), 'utf8');
  for (const forbidden of ['localStorage', 'sessionStorage', 'updateProgress', 'saveHistory', 'saveFavorites', 'savePrefs', 'saveStreak']) {
    assert.ok(!source.includes(forbidden), `dashboard-view.js must not reference ${forbidden}`);
  }
});

// PR #120, T24: hiding a row removes the control the learner is standing on, so the redraw
// has to say where focus goes next. The old arithmetic reused the length from render time: a
// refused dismissal did not shrink the list, so focus jumped one row up for no reason, and an
// emptied panel pointed at an index that no longer existed instead of the panel heading.
test('after Hide the focus fallback matches the list the learner is looking at (T24)', () => {
  const rows = count => Array.from({ length: count }, (_, index) => ({
    word: `w${index}`, kind: 'recurring-miss', label: 'Recurring miss',
    evidence: '14 of 40 in English (35%)', dismissKey: `recurring-miss:w${index}`, fingerprint: ''
  }));
  const focusTarget = harness => {
    const recorded = harness.calls.filter(entry => Array.isArray(entry) && entry[0] === 'rerenderKeepingFocus');
    assert.ok(recorded.length, 'the redraw is told where focus goes');
    return recorded[recorded.length - 1][1];
  };

  // (a) The write was refused: six rows are still on screen, so focus must not move up one.
  const refused = build({ deck, progress, prefs: { panelSignals: true }, signals: rows(6),
    onDismiss: () => { /* storage said no: nothing is hidden */ } });
  const buttons = refused.container.querySelectorAll('[data-signal-dismiss]');
  assert.equal(buttons.length, 6, 'six Hide buttons are rendered');
  assert.equal(buttons[5].dataset.signalDismiss, 'recurring-miss:w5');
  buttons[5].click();
  assert.equal(focusTarget(refused), '#signal-dismiss-5',
    'the row did not move, so the focus target does not either');

  // (b) Five of six rows remain: the row that slid into the last position takes the focus.
  const promoted = build({ deck, progress, prefs: { panelSignals: true }, signals: rows(6),
    onDismiss: list => list.pop() });
  promoted.container.querySelectorAll('[data-signal-dismiss]')[5].click();
  assert.equal(focusTarget(promoted), '#signal-dismiss-4',
    'the promoted row takes the focus');

  // (c) The panel is empty now: there is no row to move to, so the heading takes focus.
  const emptied = build({ deck, progress, prefs: { panelSignals: true }, signals: rows(1),
    onDismiss: list => list.pop() });
  emptied.container.querySelectorAll('[data-signal-dismiss]')[0].click();
  assert.equal(focusTarget(emptied), '#signals-heading',
    'an emptied panel points at the heading, not at an index that is gone');
});

// ---------------------------------------------------------------- flow 6 — the recommended session (prototype Q)

test('flow 6: the recommended session is the first control on the page', () => {
  const { html } = build({ deck, progress, streak: { current: 3, longest: 7, lastDate: '2026-12-01' } });
  const firstButton = html.slice(html.indexOf('<button'));
  assert.match(firstButton, /^<button type="button" class="btn primary" id="dash-start-recommended"/,
    'the first thing Tab reaches is the session starter — the whole reason Q beat P by three key presses');
  const card = html.indexOf('id="dash-recommend-title"');
  assert.ok(card > -1 && card < html.indexOf('class="metric-grid"'),
    'and the card that holds it comes before the metric grid, not after it');
  assert.match(html, /data-session-mode="due"/, 'with something due, the recommendation is the due session');
});

test('flow 6: English recommendations localize their heading, action and count', () => {
  const cases = [
    { state: 'review', nextReview: 0, label: 'Start due review (1 word)' },
    { state: 'weak', nextReview: FUTURE, label: 'Review weak words (1 word)' },
    { state: 'new', nextReview: FUTURE, label: 'Study new words (1 word)' }
  ];
  for (const { state, nextReview, label } of cases) {
    const { html } = build({
      deck: deck.slice(0, 1),
      progress: { '1': rec('1', state, 0, state === 'weak' ? 1 : 0, nextReview) },
      language: 'en'
    });
    assert.match(html, /Today's recommended session/);
    assert.ok(html.includes(label), `expected the English recommendation "${label}"`);
  }
});

test('flow 6: pressing the recommendation starts exactly that session', () => {
  const { container, calls } = build({ deck, progress, streak: { current: 0, longest: 0, lastDate: null } });
  assert.equal(container.recommendButton.dataset.sessionMode, 'due', 'the button carries the mode it will start');
  container.recommendButton.click();
  assert.deepEqual(calls.filter(entry => Array.isArray(entry) === false), ['due'],
    'one click, one startSession, with the mode the card named');
});

test('flow 6: the recommendation steps due → weak → new, and says so when none applies', () => {
  // Nothing due (every review is in the future), two weak words: the card must fall back.
  const noDue = { '1': rec('1', 'weak', 1, 4, FUTURE), '2': rec('2', 'mastered', 9, 0, FUTURE) };
  const weak = build({ deck: deck.slice(0, 2), progress: noDue });
  assert.match(weak.html, /data-session-mode="weak"/, 'no due words, so the weak words are recommended');
  assert.match(weak.html, /Chưa có lượt ôn nào đến hạn/, 'and the reason says why the due session was not chosen');

  // Nothing due and nothing weak: new words are the only thing left to start.
  const onlyNew = { '1': rec('1', 'new', 0, 0, FUTURE) };
  const fresh = build({ deck: deck.slice(0, 1), progress: onlyNew });
  assert.match(fresh.html, /data-session-mode="new"/, 'new words are the last recommendation');

  // Nothing at all: the card stays, the button does not appear.
  const done = { '1': rec('1', 'mastered', 9, 0, FUTURE), '2': rec('2', 'mastered', 9, 0, FUTURE) };
  const empty = build({ deck: deck.slice(0, 2), progress: done });
  assert.ok(!empty.html.includes('dash-start-recommended'),
    'no button is offered when starting a session would be pointless');
  assert.match(empty.html, /Không có lượt ôn đến hạn, không có từ yếu và không có từ mới nào chờ/,
    'and the card explains the absence rather than showing an empty control');
  assert.ok(empty.html.includes('data-goto="search"'), 'the shortcuts stay, because they are always useful');
});

test('flow 6: the insight shortcuts move to views the shell already has', () => {
  const { container, calls } = build({ deck, progress });
  assert.deepEqual(container.gotoButtons.map(button => button.dataset.goto), ['stats', 'progress', 'search', 'exams'],
    'four shortcuts: the two screens this flow added, plus the two the dashboard already pointed at');
  for (const button of container.gotoButtons) button.click();
  assert.deepEqual(calls.filter(entry => Array.isArray(entry) && entry[0] === 'goto'),
    [['goto', 'stats'], ['goto', 'progress'], ['goto', 'search'], ['goto', 'exams']],
    'each press asks the controller for its own view and nothing else');
});

// The dashboard's own recommendation copy and heatmap labels are shown to English readers. Each
// one must translate, because browser-english-ui walks the dashboard in English and fails on any
// Vietnamese text node the translation table does not cover.
test('dashboard recommendation and activity labels translate in English', async () => {
  const { translateUiText } = await import(url('i18n/english-ui.js'));
  const vietnamese = /[àáảãạăâđêôơưèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;
  const labels = ['Phiên nên làm hôm nay', 'Học từ mới (6.841 từ)', 'Ôn từ yếu (3 từ)', 'Bắt đầu phiên đến hạn (12 từ)',
    'Hoạt động học tập theo ngày', 'Ngày', 'Số từ đã luyện', 'Chưa đặt mục tiêu', '· đã đạt mục tiêu'];
  for (const label of labels) {
    const english = translateUiText(label, 'en');
    assert.notEqual(english, label, `"${label}" has no English translation`);
    assert.equal(vietnamese.test(english), false, `"${label}" translates to Vietnamese: ${english}`);
  }
});
