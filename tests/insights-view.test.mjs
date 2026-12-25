// Statistics and progress screens (src/app/app/insights-view.js), flows 9 and 10 of v1.1.0.
//
// Both screens read figures the app already records and write nothing. The tests are mostly
// about what each screen is allowed to claim: the six figures are the stored ones, the chart
// offers only the two series the activity heatmap actually keeps, the accuracy figure is the
// lifetime figure it is rather than a weekly one, and every stored value that reaches the
// markup is escaped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createInsightsView } = await import(url('app/insights-view.js'));
const { escapeHtml } = await import(url('core/state-and-storage.js'));
const { formatCount } = await import(url('i18n/english-ui.js'));

// ---------------------------------------------------------------------------------------------------------------
const ENTITY = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, match => ENTITY[match]);

function makeEl(tag, attrs) {
  const el = {
    tag,
    id: attrs.id || '',
    attrs,
    dataset: {},
    listeners: {},
    children: [],
    _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(html) { this._html = String(html); this.children = parseTree(this._html); },
    get textContent() { return this._html.replace(/<[^>]*>/g, ''); },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    dispatch(type, extra = {}) {
      for (const fn of this.listeners[type] || []) fn({ type, target: this, currentTarget: this, preventDefault() {}, ...extra });
    },
    click() { this.dispatch('click'); },
    focus() {},
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    querySelectorAll(selector) { return this.children.filter(el => matches(el, selector)); }
  };
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith('data-')) el.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  if (tag === 'select') {
    let explicit;
    Object.defineProperty(el, 'value', {
      get() {
        if (explicit !== undefined) return explicit;
        const chosen = el.children.find(o => o.selected) || el.children.find(o => o.tag === 'option');
        return chosen ? chosen.value : '';
      },
      set(next) { explicit = String(next); for (const o of el.children) o.selected = o.value === String(next); }
    });
    if (attrs.value !== undefined) el.value = attrs.value;
  }
  return el;
}

function parseTree(html) {
  const nodes = [];
  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g;
  let m;
  while ((m = tagRe.exec(String(html)))) {
    if (m[1] === '/') {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === m[2]) { stack.splice(i); break; }
      }
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([\w-]+)="([^"]*)"/g)) attrs[a[1]] = decode(a[2]);
    // Bare boolean attributes (`selected`, `disabled`) carry no value; a <select> that loses
    // them silently reports its first option instead of the one the markup chose.
    const bare = m[3].replace(/="[^"]*"/g, '');
    for (const name of ['selected', 'disabled', 'checked']) {
      if (new RegExp(`\\s${name}(\\s|/|$)`).test(bare)) attrs[name] = true;
    }
    const keep = attrs.id !== undefined || Object.keys(attrs).some(k => k.startsWith('data-')) || m[2] === 'select' || m[2] === 'option' || m[2] === 'input';
    if (!keep) continue;
    const el = makeEl(m[2], attrs);
    if (m[2] === 'option') { el.value = attrs.value ?? ''; el.selected = attrs.selected === true; }
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(el); else nodes.push(el);
    if (m[2] !== 'input') stack.push(el);
  }
  return nodes;
}

function matches(el, selector) {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  const attr = selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
  if (attr) {
    const value = el.attrs[attr[1]];
    if (value === undefined) return false;
    return attr[2] === undefined || value === attr[2];
  }
  throw new Error(`unsupported selector in test fake: ${selector}`);
}

const makeRoot = () => makeEl('main', { id: 'content' });

// ---------------------------------------------------------------------------------------------------------------
// Six weeks of activity: two words on Monday of week 1, none in week 2, then a busier stretch.
const WEEKS = [
  [{ key: '2026-11-16', count: 2, level: 1 }, { key: '2026-11-17', count: 0, level: 0 }, { key: '2026-11-18', count: 0, level: 0 }, { key: '2026-11-19', count: 0, level: 0 }, { key: '2026-11-20', count: 0, level: 0 }, { key: '2026-11-21', count: 0, level: 0 }, { key: '2026-11-22', count: 0, level: 0 }],
  [{ key: '2026-11-23', count: 0, level: 0 }, { key: '2026-11-24', count: 0, level: 0 }, { key: '2026-11-25', count: 0, level: 0 }, { key: '2026-11-26', count: 0, level: 0 }, { key: '2026-11-27', count: 0, level: 0 }, { key: '2026-11-28', count: 0, level: 0 }, { key: '2026-11-29', count: 0, level: 0 }],
  [{ key: '2026-11-30', count: 3, level: 2 }, { key: '2026-12-01', count: 5, level: 3 }, { key: '2026-12-02', count: 0, level: 0 }, { key: '2026-12-03', count: 4, level: 2 }, { key: '2026-12-04', count: 0, level: 0 }, { key: '2026-12-05', count: 0, level: 0 }, { key: '2026-12-06', count: 0, level: 0 }],
  [{ key: '2026-12-07', count: 1, level: 1 }, { key: '2026-12-08', count: 0, level: 0 }, { key: '2026-12-09', count: 0, level: 0 }, { key: '2026-12-10', count: 0, level: 0 }, { key: '2026-12-11', count: 0, level: 0 }, { key: '2026-12-12', count: 0, level: 0 }, { key: '2026-12-13', count: 0, level: 0 }],
  [{ key: '2026-12-14', count: 6, level: 4 }, { key: '2026-12-15', count: 2, level: 1 }, { key: '2026-12-16', count: 0, level: 0 }, { key: '2026-12-17', count: 0, level: 0 }, { key: '2026-12-18', count: 0, level: 0 }, { key: '2026-12-19', count: 0, level: 0 }, { key: '2026-12-20', count: 0, level: 0 }],
  [{ key: '2026-12-21', count: 7, level: 4 }, { key: '2026-12-22', count: 0, level: 0 }, { key: '2026-12-23', count: 0, level: 0 }, { key: '2026-12-24', count: 0, level: 0 }, { key: '2026-12-25', count: 0, level: 0 }, { key: '2026-12-26', count: 0, level: 0 }, { key: '2026-12-27', count: 0, level: 0 }]
];

function world(overrides = {}) {
  const calls = { telemetry: [], backs: [] };
  const state = {
    progress: overrides.progress ?? { 1: { correctCount: 12, xpAwards: 12, state: 'mastered' } },
    history: overrides.history ?? [{ correct: 4, total: 5, accuracy: 80, mode: 'due', date: '2026-12-20', total_count: 5 }],
    streak: overrides.streak ?? { current: 3, longest: 9 },
    language: overrides.language ?? 'vi',
    ...overrides.state
  };
  const data = {
    deck: [],
    studyStats: () => ({ due: 4, weak: 2, total: 100, mastered: 61, new: 7 }),
    lifetimeStats: () => ({ accuracy: 87, correct: 174, wrong: 26 }),
    studyPoolIds: () => new Set(),
    studyActivity: () => ({ heatmap: { weeks: WEEKS }, summary: { activeDays: 9, currentStreak: 3, best: 7 } }),
    ...overrides.data
  };
  const format = {
    escapeHtml,
    formatCount,
    formatDate: () => '20/12/2026',
    stateLabel: () => '',
    sessionModeLabel: () => '',
    passiveGlossSegment: () => ''
  };
  const view = createInsightsView({
    state, data, format,
    actions: {
      recordTelemetry: (...args) => calls.telemetry.push(args),
      backToDashboard: () => calls.backs.push('dashboard')
    }
  });
  const container = makeRoot();
  return { view, container, calls, renderStats: () => view.renderStats(container), renderProgress: () => view.renderProgress(container) };
}

const figureValue = (html, label) => {
  const m = html.match(new RegExp(`<span class="metric-label">${label}</span>`));
  if (!m) return null;
  const before = html.slice(0, m.index);
  const strong = [...before.matchAll(/<strong>([^<]*)<\/strong>/g)].pop();
  return strong ? strong[1] : null;
};

// ---------------------------------------------------------------------------------------------------------------
test('flow 9: the six figures are the stored ones, and the accuracy figure says which history it counts', () => {
  const w = world();
  w.renderStats();
  const html = w.container.innerHTML;
  assert.equal(figureValue(html, 'Từ đến hạn ôn'), '4', 'due comes from the study pool');
  assert.equal(figureValue(html, 'Độ chính xác'), '87%', 'accuracy is the lifetime figure');
  assert.equal(figureValue(html, 'Thành thạo'), '61%', 'mastery is the pool figure');
  assert.equal(figureValue(html, 'Từ yếu'), '2', 'weak words are the pool figure');
  assert.equal(figureValue(html, 'Chuỗi ngày'), '3', 'the streak is the stored streak');
  assert.equal(figureValue(html, 'Điểm kinh nghiệm'), '120', 'XP is computed from the same records everything else uses (12 one-time word awards at 10 XP each; the session adds nothing)');
  assert.match(html, /Trên 200 lượt chấm đầu, toàn bộ lịch sử/, 'and the accuracy card states the population it counts');
  assert.equal(w.calls.telemetry[0][0], 'stats-open', 'opening the screen is recorded');
});

test('flow 9: the chart offers only the series the app records, and repeats them as a real table', () => {
  const w = world();
  w.renderStats();
  const select = w.container.querySelector('#insights-series');
  assert.ok(select, 'the switcher exists');
  const options = w.container.innerHTML.match(/<option value="([^"]+)"/g).map(m => m.match(/"([^"]+)"/)[1]);
  assert.deepEqual(options, ['words', 'days'], 'exactly the two series the activity heatmap keeps — no XP, no accuracy, nothing invented');
  assert.match(w.container.innerHTML, /<table class="chart-table">/, 'the numbers are also a table, not only bar heights');
  // T-08: rows are labelled by their real date range (dd/mm–dd/mm), not by ordinal week number.
  const rows = [...w.container.innerHTML.matchAll(/<th scope="row">([^<]+)<\/th><td>(\d+)<\/td>/g)];
  assert.ok(rows.length >= 6, 'one labelled row per week');
  assert.match(rows[rows.length - 1][1], /^\d{2}\/\d{2}–\d{2}\/\d{2}$/, 'the last week is a date range');
  assert.equal(rows[rows.length - 1][2], '7', 'the last week carries its own recorded count');
  assert.match(w.container.innerHTML, /role="img" aria-label="Từ đã luyện: 2, 0, 12, 1, 8, 7"/,
    'the chart is announced with the same numbers the table holds');
});

test('flow 9: switching the series redraws both the chart and the table', () => {
  const w = world();
  w.renderStats();
  const select = w.container.querySelector('#insights-series');
  select.value = 'days';
  select.dispatch('change', { target: select });
  // Only the chart body is rebuilt, so the chart is read from that element. (The test double keeps
  // a container's markup as the string it was last given, so the container's string does not follow
  // a change made inside it.)
  const html = w.container.querySelector('[data-chart-body="1"]').innerHTML;
  assert.equal(select.value, 'days', 'the switcher now shows the other series as selected (the choice is the select\'s value)');
  const after = [...html.matchAll(/<th scope="row">([^<]+)<\/th><td>(\d+)<\/td>/g)];
  assert.equal(after[after.length - 1][2], '1', 'the last week had one active day, not seven words');
  assert.match(html, /aria-label="Ngày học: 1, 0, 3, 1, 2, 1"/, 'and the chart announcement follows the table');
  assert.equal(w.container.querySelector('#insights-series').value, 'days', 'the choice survives the redraw');
});

test('flow 9: the series select keeps its identity on change, so keyboard focus stays on it', () => {
  // Regression: the change used to rebuild the whole page, which dropped focus from the select
  // (focus fell to the document body). Only the chart body is rebuilt now.
  const w = world();
  w.renderStats();
  const select = w.container.querySelector('#insights-series');
  select.value = 'days';
  select.dispatch('change', { target: select });
  assert.equal(w.container.querySelector('#insights-series'), select, 'the same select node survives the change');
  assert.equal(w.calls.telemetry.filter(event => event[0] === 'stats-open').length, 2,
    'the change records the same stats-open event a full render does');
});

test('flow 9: the back control returns to the dashboard and nothing else happens', () => {
  const w = world();
  w.renderStats();
  w.container.querySelector('[data-back]').click();
  assert.deepEqual(w.calls.backs, ['dashboard'], 'one transition, back where the screen was opened from');
  assert.deepEqual(w.calls.telemetry, [['stats-open', 'thong-ke', {}]], 'and no write of any kind');
});

test('flow 10: the three summary cards are this week, last week and the lifetime accuracy — labelled', () => {
  const w = world();
  w.renderProgress();
  const html = w.container.innerHTML;
  assert.equal(figureValue(html, 'Tuần này'), '7', 'the newest bucket in the window is this week');
  assert.match(html, /1 ngày học/, 'with the day count that produced it');
  assert.equal(figureValue(html, 'Tuần trước'), '8', 'the bucket before it is last week');
  assert.equal(figureValue(html, 'Độ chính xác lượt chấm đầu'), '87%', 'first-pass accuracy is the lifetime figure');
  assert.match(html, /Toàn bộ lịch sử: 200 lượt/, 'and it says so, instead of implying a weekly accuracy this build does not record');
  assert.equal(w.calls.telemetry[0][0], 'progress-open', 'opening the screen is recorded');
});

test('flow 10: the day list shows the five most recent days that have a record, newest first', () => {
  const w = world();
  w.renderProgress();
  const rows = [...w.container.innerHTML.matchAll(/<li class="progress-day"><span>([^<]*)<\/span><strong>([^<]*)<\/strong>/g)]
    .map(m => [m[1], m[2]]);
  assert.deepEqual(rows, [
    ['21/12 (T2)', '7 từ'], ['15/12 (T3)', '2 từ'], ['14/12 (T2)', '6 từ'],
    ['07/12 (T2)', '1 từ'], ['03/12 (T5)', '4 từ']
  ], 'five days, newest first, each with the count that was recorded for it');
  assert.ok(!w.container.innerHTML.includes('01/12'), 'a sixth day does not sneak in');
});

test('flow 10: with no recorded day the list says so instead of rendering an empty panel', () => {
  const w = world({ data: { studyActivity: () => ({ heatmap: { weeks: [] }, summary: { activeDays: 0, currentStreak: 0, best: 0 } }) } });
  w.renderProgress();
  const html = w.container.innerHTML;
  assert.match(html, /Chưa có ngày nào được ghi nhận\./, 'an honest empty state');
  assert.match(html, /Tuần này/, 'the summary cards still render, with their own zero');
});

test('flow 10: the milestone is the remainder of the current level, and stored text never reaches the screen', () => {
  // 50 one-time word awards at 10 XP = 500 XP, and a session adds nothing, so the total is
  // exactly one level span: level 2, nothing yet into it.
  const w = world({
    progress: { 1: { correctCount: 50, xpAwards: 50, state: '<img id="pwn" src=x onerror=alert(1)>' } },
    history: [{ correct: 0, total: 5, accuracy: 0, mode: '<script>alert(1)</script>', date: '2026-12-20', total_count: 5 }]
  });
  w.renderProgress();
  const html = w.container.innerHTML;
  assert.match(html, /Cấp 2 · 500 XP · còn 500 XP nữa tới cấp 3/, 'the milestone is the remainder of the 500-XP span, not a guess');
  assert.ok(!html.includes('<img id="pwn"'), 'a hostile stored state never becomes markup');
  assert.ok(!html.includes('<script>'), 'nor does a hostile session mode — the screen draws counts, not stored prose');
  assert.ok(!html.includes('alert(1)'), 'and no part of either payload reaches the page as text either');
});
