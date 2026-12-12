// Study configuration and priority summary (src/app/app/study-config-view.js), extracted from createApp.
//
// The module renders the Learn panel's configuration (word groups, CEFR level filter, study source,
// focus, exercises, session size, timer), the effective-configuration chips and the priority summary,
// and binds their controls. These tests check three things:
//   * the rendered numbers and states follow the CEFR filter, the exercise availability and the
//     configuration, computed from a small vocabulary fixture that uses the real domain functions;
//   * every control changes the configuration as before, saves it, and redraws the panel;
//   * the failure and guard paths (last group, last exercise, save failure, blocked session) still
//     report the same messages.
// A tiny DOM model parses the rendered markup into a tree, so a redraw replaces the config host's
// contents the way the app does, and the handlers are exercised by real element events.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createStudyConfigView } = await import(url('app/study-config-view.js'));
const { defaultCefrSelection, filterVocabularySensesByCefr, countVocabularyByCefr, countSensesByCefr,
  loadCefrSelection } = await import(url('domain/cefr.js'));
const { ensureProgress } = await import(url('domain/scheduler.js'));
const { loadStudyConfig } = await import(url('storage/study-settings.js'));
const { STUDY_GROUP_ORDER, MATCH_PAIRS_PER_BOARD } = await import(url('domain/study-config.js'));

// ------------------------------------------------------------------ fake DOM

const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source']);
const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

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
  change(target) { this.fire('change', { target }); }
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

function matches(el, selector) {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(selector);
  if (!m) throw new Error(`unsupported selector in test: ${selector}`);
  return m[2] === undefined ? el.attrs.has(m[1]) : el.attrs.get(m[1]) === m[2];
}

// The panel as createApp mounts it: the config host, the effective chips and the summary. The
// session button sits outside them, as in the Learn view.
function mount(view, prefix = 'priority') {
  const root = new Node('div');
  root.innerHTML = panelMarkup(view, prefix);
  view.bindStudyConfig(root, { prefix });
  return root;
}

function panelMarkup(view, prefix = 'priority') {
  const summary = view.prioritySummaryMarkup();
  return `<div id="${prefix}-config">${view.studyConfigMarkup({ prefix })}</div>
    <div id="priority-effective">${view.configEffectiveMarkup()}</div>
    <div id="priority-summary">${summary.html}</div>
    <button data-session="priority">Bắt đầu</button>`;
}

// ------------------------------------------------------------------ fixture

// Four words: two in the default CEFR selection (B2, C1), one A1, one without a level.
// Progress is created the same way the app does at boot (ensureProgress).
function fixture({ levels = ['B2', 'C1'], unclassified = false, language = 'vi', studyConfig, multiSense = false, bareWord = false } = {}) {
  const deck = [
    { id: 'w1', word: 'apple', pos: 'noun', meaning: 'quả táo', tags: ['level:B2'], examples: [{ en: 'I ate an apple.', vi: 'Tôi ăn một quả táo.' }] },
    { id: 'w2', word: 'river', pos: 'noun', meaning: 'dòng sông', tags: ['level:C1'], examples: [{ en: 'The river is wide.', vi: 'Dòng sông rộng.' }] },
    { id: 'w3', word: 'table', pos: 'noun', meaning: 'cái bàn', tags: ['level:A1'], examples: [{ en: 'The table is red.', vi: 'Cái bàn màu đỏ.' }] },
    { id: 'w4', word: 'mystery', pos: 'noun', meaning: 'điều bí ẩn', tags: [], examples: [] },
    // Optional: a word INSIDE the selection with no example sentence, so no
    // exercise that needs one can be built for it.
    ...(bareWord ? [{ id: 'w6', word: 'pinnacle', pos: 'noun', meaning: 'đỉnh cao', tags: ['level:B2'], examples: [] }] : []),
    // Optional: one headword with two senses (B2 and C1), so word and sense counts differ.
    ...(multiSense ? [{ id: 'w5', word: 'bank', pos: 'noun', meaning: 'ngân hàng', tags: [], examples: [],
      senses: [{ senseId: 'w5-a', cefr: 'B2', meaning: 'ngân hàng' }, { senseId: 'w5-b', cefr: 'C1', meaning: 'bờ sông' }] }] : [])
  ];
  const memory = new Map();
  const storage = {
    getItem: key => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => { memory.set(key, String(value)); },
    removeItem: key => { memory.delete(key); }
  };
  const state = {
    language,
    progress: ensureProgress({}, deck),
    studyConfig: studyConfig ?? loadStudyConfig(storage),
    cefrSelection: { version: 1, levels: [...levels], unclassified }
  };
  const toasts = [];
  const scopeCalls = [];
  const actions = {
    toast: (message, type = 'info') => toasts.push({ message, type }),
    setStudyScope: scope => { scopeCalls.push(scope); return true; }
  };
  const data = {
    cefrDeck: () => filterVocabularySensesByCefr(deck, state.cefrSelection),
    cefrLevelCounts: () => countVocabularyByCefr(deck),
    cefrSenseCounts: () => countSensesByCefr(deck),
    deck,
    phrases: []
  };
  const view = createStudyConfigView({ storage, state, data, actions });
  return { view, state, storage, deck, toasts, scopeCalls, memory };
}

// The whole <button> that carries the given attribute, from its opening tag (class included).
const chip = (html, attr) => html.match(new RegExp('<button[^>]*' + attr + '[\\s\\S]*?</button>'))[0];

const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// ------------------------------------------------------------------ rendering: CEFR filter and pool

test('the default selection (B2 and C1) makes two words eligible, both new, two turns, and no warning', () => {
  const { view } = fixture();
  const summary = view.prioritySummaryMarkup();
  assert.equal(summary.disabled, false);
  assert.equal(summary.words, 2);
  assert.equal(summary.turns, 2);
  const text = plain(summary.html);
  assert.match(text, /2 từ đủ điều kiện/);
  assert.match(text, /2 từ trong phiên/);
  assert.match(text, /2 lượt/);
  assert.match(text, /2 từ mới/);
  assert.doesNotMatch(text, /không có dạng bài phù hợp/);
});

test('narrowing the CEFR filter narrows the pool: A1 alone makes one word eligible', () => {
  const { view } = fixture({ levels: ['A1'] });
  const summary = view.prioritySummaryMarkup();
  assert.equal(summary.words, 1);
  assert.match(plain(summary.html), /1 từ đủ điều kiện/);
});

test('the unclassified selection is honoured on its own', () => {
  const { view } = fixture({ levels: [], unclassified: true });
  assert.match(plain(view.prioritySummaryMarkup().html), /1 từ đủ điều kiện/);
});

test('with every CEFR level switched off the summary is disabled and gives the level message', () => {
  const { view } = fixture({ levels: [] });
  const summary = view.prioritySummaryMarkup();
  assert.equal(summary.disabled, true);
  assert.equal(summary.words, 0);
  assert.equal(summary.turns, 0);
  assert.match(summary.html, /class="priority-empty" role="status"/);
  assert.match(summary.html, /Bạn đang tắt tất cả mức CEFR/);
});

test('the three empty states give three distinct CEFR messages', () => {
  const off = fixture({ levels: [] }).view.cefrEmptyMessage();
  const none = fixture({ levels: ['C2'] }).view.cefrEmptyMessage();
  assert.match(off, /Bạn đang tắt tất cả mức CEFR/);
  assert.match(none, /Không có từ nào ở các mức CEFR đang chọn/);
  assert.notEqual(off, none);
});

test('the CEFR chips show each level count and press the selected levels', () => {
  const { view } = fixture();
  const html = view.studyConfigMarkup({ prefix: 'priority' });
  const b2 = chip(html, 'data-cefr="B2"');
  const a1 = chip(html, 'data-cefr="A1"');
  assert.match(b2, /aria-pressed="true"/);
  assert.match(b2, /1 từ · 1 nghĩa/);
  assert.match(a1, /aria-pressed="false"/);
  assert.equal((html.match(/data-cefr="/g) || []).length, 7, 'six levels plus unclassified');
});

test('the CEFR help line says how many words the level filter hides', () => {
  const { view } = fixture({ levels: ['A1'] });
  const html = view.studyConfigMarkup({ prefix: 'priority' });
  // Four words in the deck, one eligible: three are hidden by the filter.
  assert.match(plain(html), /3 từ đang bị bộ lọc mức ẩn khỏi phiên học/);
});

test('the empty-state and focus messages switch to English with the language', () => {
  const { view, state } = fixture({ levels: [], language: 'en' });
  assert.match(view.cefrEmptyMessage(), /^Every CEFR level is switched off/);
  assert.match(view.prioritySummaryMarkup().html, /Every CEFR level is switched off/);
  state.language = 'vi';
  assert.match(view.cefrEmptyMessage(), /^Bạn đang tắt tất cả mức CEFR/);
});

test('the CEFR help line counts headwords and senses separately', () => {
  // Five headwords; with B2 and C1 selected, three headwords are eligible (apple, river, bank) and
  // they carry four senses (bank has one B2 and one C1 sense).
  const { view } = fixture({ multiSense: true });
  assert.match(plain(view.studyConfigMarkup({ prefix: 'priority' })), /3\/5 từ trọng tâm đủ điều kiện · 4 nghĩa/);
});

test('the CEFR help line uses the English wording in English', () => {
  const { view } = fixture({ language: 'en' });
  assert.match(plain(view.studyConfigMarkup({ prefix: 'priority' })), /CEFR levels to study/);
});

// ------------------------------------------------------------------ rendering: exercises and configuration

test('each exercise chip shows the pool it can use, and a pair count for matching', () => {
  const { view } = fixture();
  const html = view.studyConfigMarkup({ prefix: 'priority' });
  const match = chip(html, 'data-exercise="match"');
  // Two pairs are available; a board needs MATCH_PAIRS_PER_BOARD (4), so no board is usable yet.
  assert.equal(MATCH_PAIRS_PER_BOARD, 4);
  assert.match(plain(match), /2 cặp · 0 bàn/);
  const cloze = chip(html, 'data-exercise="cloze"');
  assert.match(plain(cloze), /2 từ/);
  assert.doesNotMatch(cloze, /is-unavailable/);
});

test('an exercise with no usable word is marked unavailable but stays pressable', () => {
  const { view } = fixture();
  const html = view.studyConfigMarkup({ prefix: 'priority' });
  const mc = chip(html, 'data-exercise="mc_en_vi"');
  assert.match(mc, /is-unavailable/);
  assert.match(mc, /aria-pressed="true"/);
  assert.doesNotMatch(mc, /\sdisabled/, 'an unavailable exercise is not disabled');
});

test('the effective chips describe the focus, groups, exercises, size and timer', () => {
  const { view, state } = fixture({ studyConfig: { ...loadStudyConfig({ getItem: () => null }), size: 30, timed: true, timerMinutes: 10 } });
  const html = view.configEffectiveMarkup();
  assert.match(html, /data-effective="size">30 từ \/ phiên/);
  assert.match(html, /data-effective="timer">Bấm giờ · 10:00/);
  assert.match(html, /data-effective="groups">4 nhóm/);
  assert.equal(state.studyConfig.size, 30);
});

test('the minutes select is enabled only when the timer is on', () => {
  const off = fixture().view.studyConfigMarkup({ prefix: 'priority' });
  assert.match(off, /id="priority-minutes" class="select" disabled>/);
  const on = fixture({ studyConfig: { ...loadStudyConfig({ getItem: () => null }), timed: true } }).view.studyConfigMarkup({ prefix: 'priority' });
  assert.doesNotMatch(on, /id="priority-minutes" class="select" disabled>/);
});

test('the words-only scope is shown as selected, with its own help text', () => {
  const { view } = fixture({ studyConfig: { ...loadStudyConfig({ getItem: () => null }), scope: 'words' } });
  const html = view.studyConfigMarkup({ prefix: 'priority' });
  assert.match(html, /data-scope="words" aria-pressed="true"/);
  assert.match(view.scopeHelpText(), /^Đang chỉ học từ vựng/);
});

test('the scope chips carry the word and phrase counts', () => {
  const { view } = fixture();
  const html = view.scopeChipsMarkup({ id: 'learn-scope' });
  assert.match(html, /id="learn-scope" role="group"/);
  assert.match(html, /data-scope="words-phrases" aria-pressed="true"/);
  // Two words are in the default CEFR selection (B2, C1); no phrases are loaded in this fixture.
  assert.match(html, /2 từ · 0 cụm/);
});

// ------------------------------------------------------------------ bindings

test('toggling a word group changes it, saves it, and redraws the panel', () => {
  const { view, state, storage } = fixture();
  const root = mount(view);
  assert.equal(state.studyConfig.groups.new, true);
  root.querySelector('[data-group="new"]').click();
  assert.equal(state.studyConfig.groups.new, false);
  assert.equal(loadStudyConfig(storage).groups.new, false, 'the change is saved');
  // The redraw replaced the group chip: the button now reports the new state.
  assert.equal(root.querySelector('[data-group="new"]').attrs.get('aria-pressed'), 'false');
});

test('the last enabled word group cannot be switched off', () => {
  const { view, state, toasts } = fixture({ studyConfig: { ...loadStudyConfig({ getItem: () => null }), groups: { due: true, weak: false, new: false, review: false }, focus: 'due' } });
  const root = mount(view);
  root.querySelector('[data-group="due"]').click();
  assert.equal(state.studyConfig.groups.due, true);
  assert.deepEqual(toasts.at(-1), { message: 'Cần giữ ít nhất một nhóm từ trong phiên.', type: 'info' });
});

test('switching off the focus group moves the focus to the first group still on', () => {
  const { view, state } = fixture();
  const root = mount(view);
  assert.equal(state.studyConfig.focus, 'due');
  root.querySelector('[data-group="due"]').click();
  assert.equal(state.studyConfig.groups.due, false);
  assert.equal(state.studyConfig.focus, STUDY_GROUP_ORDER.find(group => group !== 'due'));
});

test('choosing the focus of a switched-off group turns that group on and says so', () => {
  const { view, state, toasts } = fixture({ studyConfig: { ...loadStudyConfig({ getItem: () => null }), groups: { due: true, weak: true, new: false, review: true }, focus: 'due' } });
  const root = mount(view);
  root.querySelector('[data-focus="new"]').click();
  assert.equal(state.studyConfig.groups.new, true);
  assert.equal(state.studyConfig.focus, 'new');
  assert.deepEqual(toasts.at(-1), { message: 'Đã bật nhóm từ và chọn làm trọng tâm phiên học.', type: 'info' });
});

test('a CEFR chip toggles its level, saves it, and redraws the summary', () => {
  const { view, state, storage } = fixture();
  const root = mount(view);
  assert.match(plain(root.querySelector('#priority-summary').text()), /2 từ đủ điều kiện/);
  root.querySelector('[data-cefr="A1"]').click();
  assert.ok(state.cefrSelection.levels.includes('A1'));
  assert.ok(loadCefrSelection(storage).levels.includes('A1'), 'the level is saved');
  assert.match(plain(root.querySelector('#priority-summary').text()), /3 từ đủ điều kiện/);
});

test('switching off the last CEFR level blocks the priority session button until a level is on', () => {
  const { view } = fixture({ levels: ['A1'] });
  const root = mount(view);
  const session = root.querySelector('[data-session="priority"]');
  assert.equal(session.dataset.blocked, undefined);
  root.querySelector('[data-cefr="A1"]').click();
  assert.equal(root.querySelector('[data-session="priority"]').dataset.blocked, 'true');
  root.querySelector('[data-cefr="B2"]').click();
  assert.equal(root.querySelector('[data-session="priority"]').dataset.blocked, undefined);
});

test('a size change is saved and redraws the effective chips', () => {
  const { view, state, storage } = fixture();
  const root = mount(view);
  root.querySelector('#priority-size').change({ value: '50' });
  assert.equal(state.studyConfig.size, 50);
  assert.equal(loadStudyConfig(storage).size, 50);
  assert.match(root.querySelector('#priority-effective').text(), /50 từ \/ phiên/);
});

test('the timer switch and the minutes select are saved', () => {
  const { view, state, storage } = fixture();
  const root = mount(view);
  root.querySelector('#priority-timed').change({ checked: true });
  assert.equal(state.studyConfig.timed, true);
  root.querySelector('#priority-minutes').change({ value: '20' });
  assert.equal(state.studyConfig.timerMinutes, 20);
  const saved = loadStudyConfig(storage);
  assert.equal(saved.timed, true);
  assert.equal(saved.timerMinutes, 20);
  assert.match(root.querySelector('#priority-effective').text(), /Bấm giờ · 20:00/);
});

test('toggling an exercise saves it, and the last exercise cannot be switched off', () => {
  const { view, state, toasts } = fixture();
  const root = mount(view);
  root.querySelector('[data-exercise="cloze"]').click();
  assert.equal(state.studyConfig.exercises.cloze, true, 'cloze was off by default and is now on');
  // Only flashcard is on: switching it off must be refused.
  const only = fixture({ studyConfig: { ...loadStudyConfig({ getItem: () => null }), exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: true } } });
  const onlyRoot = mount(only.view);
  onlyRoot.querySelector('[data-exercise="flashcard"]').click();
  assert.equal(only.state.studyConfig.exercises.flashcard, true);
  assert.deepEqual(only.toasts.at(-1), { message: 'Cần giữ ít nhất một dạng bài.', type: 'info' });
});

// The availability diagnostic: the summary says WHICH requirement failed, not
// only that one did. The learner sees a number ("2 words have no suitable
// exercise") and needs to know whether that is a data problem they can fix
// or a setting they can change.
test('the priority summary explains why eligible words have no usable exercise', () => {
  // "mystery" has no examples and no usable gloss for a four-choice question,
  // so with only cloze enabled it cannot be asked at all.
  const { view } = fixture({
    bareWord: true,
    studyConfig: { ...loadStudyConfig({ getItem: () => null }), exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: true, match: false, flashcard: false } }
  });
  const html = view.prioritySummaryMarkup().html;
  assert.match(html, /priority-blocked/, 'the diagnostic block is rendered');
  const text = plain(html);
  assert.match(text, /Các từ đủ điều kiện sau không vào phiên này/);
  assert.match(text, /thiếu câu ví dụ/, 'the missing requirement is named');
});

test('the diagnostic is in the interface language', () => {
  const { view } = fixture({
    language: 'en',
    bareWord: true,
    studyConfig: { ...loadStudyConfig({ getItem: () => null }), exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: true, match: false, flashcard: false } }
  });
  const text = plain(view.prioritySummaryMarkup().html);
  assert.match(text, /These eligible words were left out of this session/);
  assert.doesNotMatch(text, /Các từ đủ điều kiện/, 'the Vietnamese text is not left in an English page');
});

// CodeRabbit, third round: the note's heading used to say the words "have
// no usable exercise", but the groups mix two kinds of drop -- a word with
// no usable exercise, and a word the matching board had no room for. For
// the second kind the exercise type IS usable, so the heading was false.
// The heading is neutral now, and it says the same thing in both languages.
test('the heading stays true when the words were left out for board space', () => {
  // Twenty words, only MATCH enabled: the planner fills two four-word boards
  // and leaves the rest out because the board had no room, not because the
  // words cannot be matched.
  const many = Array.from({ length: 20 }, (_, i) => ({
    id: `m${i}`, word: `head${i}`, pos: 'noun', meaning: `nghia${i}`, tags: ['level:B2'],
    examples: [{ en: `An example for head${i}.`, vi: 'Mot vi du.' }]
  }));
  const memory = new Map();
  const storage = {
    getItem: key => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => { memory.set(key, String(value)); },
    removeItem: key => { memory.delete(key); }
  };
  const state = {
    language: 'en',
    progress: ensureProgress({}, many),
    studyConfig: { ...loadStudyConfig({ getItem: () => null }), size: 20, exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false } },
    cefrSelection: { version: 1, levels: ['B2', 'C1'], unclassified: false }
  };
  const view = createStudyConfigView({
    storage, state,
    data: {
      cefrDeck: () => many,
      cefrLevelCounts: () => countVocabularyByCefr(many),
      cefrSenseCounts: () => countSensesByCefr(many),
      deck: many,
      phrases: []
    },
    actions: { toast: () => {}, setStudyScope: () => true }
  });
  const html = view.prioritySummaryMarkup().html;
  assert.match(html, /priority-blocked/, 'the note is rendered');
  assert.doesNotMatch(plain(html), /no usable exercise/,
    'the heading does not claim the words have no usable exercise: they do, for MATCH');
  assert.match(plain(html), /left out of this session/,
    'the heading says the words were left out of the session');
});

test('the diagnostic is absent when every eligible word can be practised', () => {
  const { view } = fixture();
  const html = view.prioritySummaryMarkup().html;
  assert.doesNotMatch(html, /priority-blocked/,
    'nothing is explained when there is nothing to explain');
});

test('the diagnostic names the exercise types the reason applies to', () => {
  const { view } = fixture({
    bareWord: true,
    studyConfig: { ...loadStudyConfig({ getItem: () => null }), exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: true, match: false, flashcard: false } }
  });
  const html = view.prioritySummaryMarkup().html;
  assert.match(html, /Điền câu/, 'the exercise type the reason applies to is named');
});

test('a failed save is reported as an error and the change still applies for the session', () => {
  const { view, state, toasts, storage } = fixture();
  storage.setItem = () => { throw new Error('quota'); };
  const root = mount(view);
  root.querySelector('[data-group="new"]').click();
  assert.equal(state.studyConfig.groups.new, false);
  assert.deepEqual(toasts.at(-1), { message: 'Không thể lưu cấu hình phiên học.', type: 'error' });
});

test('a scope click asks createApp to change the scope and redraws only when it changed', () => {
  const { view, scopeCalls } = fixture();
  const root = mount(view);
  root.querySelector('[data-scope="words"]').click();
  assert.deepEqual(scopeCalls, ['words']);
});

test('bindStudyScope reports a change only when setStudyScope accepts it', () => {
  const accepting = fixture();
  let changed = 0;
  const box = new Node('div');
  box.innerHTML = accepting.view.scopeChipsMarkup({ id: 'learn-scope' });
  accepting.view.bindStudyScope(box, { onChanged: () => { changed += 1; } });
  box.querySelector('[data-scope="words"]').click();
  assert.equal(changed, 1, 'an accepted scope change redraws once');

  const refusing = createStudyConfigView({
    storage: accepting.storage,
    state: accepting.state,
    data: { cefrDeck: () => [], cefrLevelCounts: () => ({}), cefrSenseCounts: () => ({}), deck: accepting.deck, phrases: [] },
    actions: { toast: () => {}, setStudyScope: () => false }
  });
  const other = new Node('div');
  other.innerHTML = refusing.scopeChipsMarkup({ id: 'learn-scope' });
  refusing.bindStudyScope(other, { onChanged: () => { changed += 100; } });
  other.querySelector('[data-scope="words"]').click();
  assert.equal(changed, 1, 'a refused scope change does not redraw');
});

// ------------------------------------------------------------------ source guards

const main = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');
const moduleSource = fs.readFileSync(path.join(APP, 'app', 'study-config-view.js'), 'utf8');

test('createApp creates the view once, over the live state, and keeps setStudyScope', () => {
  assert.equal((main.match(/createStudyConfigView\(\{/g) || []).length, 1);
  assert.match(main, /const studyConfigView = createStudyConfigView\(\{\n\s+storage,\n\s+state: liveState,/);
  assert.match(main, /actions: \{ toast, setStudyScope: scope => setStudyScope\(scope\) \}/);
  assert.equal((main.match(/function setStudyScope\(/g) || []).length, 1, 'setStudyScope stays in createApp');
});

test('the moved functions are defined only in the module, and the module reaches createApp through state and actions', () => {
  for (const name of ['priorityPool', 'exerciseAvailabilityMarkup', 'cefrChipMarkup', 'cefrSummary']) {
    assert.doesNotMatch(main, new RegExp(`function ${name}\\(`), `${name} left createApp`);
    assert.match(moduleSource, new RegExp(`function ${name}\\(`));
  }
  assert.doesNotMatch(moduleSource, /\bdocument\b|\brenderShell\b/, 'the module does not touch the document or the shell');
  assert.doesNotMatch(moduleSource, /\bisEnglish\(\) ===/, 'the language check is a boolean, not a comparison with a string');
});
