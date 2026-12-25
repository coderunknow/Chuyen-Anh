// Settings page (src/app/app/settings-view.js), extracted from createApp.
//
// The module draws the settings page and binds its controls. These tests drive it through a fake DOM and spy
// actions that stand in for the parts of main.js the view calls: every write, storage call and session start.
// The tests check what a learner sees and can do:
//   * markup: each section, the selected options and switches that reflect state, the counts and empty states;
//   * learning options: language, theme, keyboard, session size and the meaning/interface switches;
//   * flagged words: unflag, the escaped word text, and the priority and flagged session starts;
//   * backups: import buttons forward to their hidden inputs; invalid input never reaches the view;
//   * diagnostics: consent on and off, the disabled states, download, send (ok and failed), and clear;
//   * reset: the destructive action is reached through its own control only.
// The fake DOM parses the view's markup for ids and data- hooks. It is deliberately narrow; the transcript
// comparison in the browser covers the real page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LATEST_STABLE_VERSION, LATEST_PREVIEW_VERSION } from '../src/app/core/constants.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createSettingsView } = await import(url('app/settings-view.js'));
const { escapeHtml } = await import(url('core/state-and-storage.js'));
const { APP_VERSION } = await import(url('core/constants.js'));
const { formatCount, translateUiText } = await import(url('i18n/english-ui.js'));
const {
  TELEMETRY_RETENTION_DAYS, TELEMETRY_MAX_EVENTS, appendTelemetryEvent, telemetryConsentDecision
} = await import(url('services/telemetry.js'));

// ---------------------------------------------------------------------------------------------------------------
// Fake DOM.
const ENTITY = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, match => ENTITY[match]);

function attrsOf(tagText) {
  const attrs = {};
  for (const m of tagText.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = decode(m[2]);
  // Bare boolean attributes are read from the tag with quoted values removed.
  const bare = tagText.replace(/="[^"]*"/g, '');
  for (const name of ['checked', 'selected', 'disabled', 'hidden']) {
    if (new RegExp(`\\s${name}(\\s|/|$)`).test(bare)) attrs[name] = true;
  }
  return attrs;
}

function makeEl(tag, attrs, text = '') {
  const el = {
    tag,
    id: attrs.id || '',
    attrs,
    dataset: {},
    listeners: {},
    children: [],
    text,
    disabled: attrs.disabled === true,
    checked: attrs.checked === true,
    hidden: attrs.hidden === true,
    focused: false,
    clicks: 0,
    value: attrs.value ?? '',
    _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(html) { this._html = String(html); this.children = parseTree(this._html); },
    get textContent() { return this.text || stripTags(this._html); },
    set textContent(value) { this.text = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    removeAttribute(name) { delete this.attrs[name]; },
    get isConnected() { return this.connected !== false; },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    dispatch(type, extra = {}) {
      for (const fn of this.listeners[type] || []) fn({ type, target: this, currentTarget: this, preventDefault() {}, ...extra });
    },
    click() { this.clicks += 1; this.dispatch('click'); },
    focus() { this.focused = true; },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    querySelectorAll(selector) { return allDescendants(this).filter(el => matches(el, selector)); }
  };
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith('data-')) el.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  if (tag === 'select') {
    // The selected option decides the value; without one the first option is selected, as in a browser.
    Object.defineProperty(el, 'value', {
      get() {
        const opts = allDescendants(this).filter(o => o.tag === 'option');
        const chosen = opts.find(o => o.selected) || opts[0];
        return chosen ? chosen.value : '';
      },
      set(next) {
        for (const o of allDescendants(this).filter(x => x.tag === 'option')) o.selected = o.value === String(next);
      }
    });
  }
  return el;
}

function stripTags(html) {
  return decode(String(html).replace(/<[^>]*>/g, ''));
}

// Parses tags that carry an id, a data- hook, or belong to a select (option values). Everything else is text.
function parseTree(html) {
  const text = String(html);
  const nodes = [];
  const tagRe = /<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g;
  const stack = [];
  let m;
  while ((m = tagRe.exec(text))) {
    if (m[1] === '/') {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === m[2]) { stack.splice(i); break; }
      }
      continue;
    }
    const attrs = attrsOf(m[3]);
    const keep = attrs.id !== undefined || Object.keys(attrs).some(k => k.startsWith('data-')) || m[2] === 'option' || m[2] === 'select' || m[2] === 'input';
    if (!keep) continue;
    const el = makeEl(m[2], attrs);
    if (m[2] === 'option') {
      const close = text.indexOf('</option>', tagRe.lastIndex);
      el.text = close >= 0 ? stripTags(text.slice(tagRe.lastIndex, close)) : '';
      el.value = attrs.value ?? el.text;
      el.selected = attrs.selected === true;
    }
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(el); else nodes.push(el);
    if (m[2] !== 'input' && m[2] !== 'option') stack.push(el);
  }
  return nodes;
}

function allDescendants(el) {
  const out = [];
  const walk = list => { for (const child of list) { out.push(child); walk(child.children); } };
  walk(el.children);
  return out;
}

function matches(el, selector) {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  const attr = selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
  if (attr) {
    const value = el.attrs[attr[1]];
    if (value === undefined) return false;
    return attr[2] === undefined || value === attr[2];
  }
  const tagAttr = selector.match(/^(\w+)\[([\w-]+)(?:="([^"]*)")?\]$/);
  if (tagAttr) {
    if (el.tag !== tagAttr[1]) return false;
    const value = el.attrs[tagAttr[2]];
    if (value === undefined) return false;
    return tagAttr[3] === undefined || value === tagAttr[3];
  }
  throw new Error(`unsupported selector in test fake: ${selector}`);
}

// A container with a `querySelector` that also reaches its children, and a `#app` root for focus checks.
function makeRoot() {
  const root = makeEl('div', { id: 'app' });
  return root;
}

// ---------------------------------------------------------------------------------------------------------------
// Fixtures.
const DECK = [
  { id: '1', word: 'abandon', pos: 'verb', meaning: 'từ bỏ' },
  { id: '2', word: 'benefit', pos: 'noun', meaning: 'lợi ích' },
  { id: '3', word: 'capable', pos: 'adj', meaning: 'có khả năng' }
];
// The vocabulary holds every headword; the deck is the part that enters study
// sessions. A word can be in the vocabulary and outside the deck (an archived
// word), and the flagged list must still show it.
const ARCHIVED_ID = '4';
const VOCABULARY = [
  ...DECK,
  { id: ARCHIVED_ID, word: 'archived', pos: 'adj', meaning: 'lưu trữ' }
];
const HOSTILE_ID = '9';
const HOSTILE_WORD = '<img id="flag-hostile" src=x onerror=alert(1)>';

function fixture(overrides = {}) {
  const state = {
    flagged: new Set(['1', '3']),
    theme: 'system',
    language: 'vi',
    prefs: { keyboardShortcuts: true, sessionSize: 20 },
    presentation: { interface: 'classic', meanings: 'show' },
    telemetryConsent: telemetryConsentDecision(false, '2026-12-03T00:00:00.000Z'),
    telemetryLog: [],
    ...overrides.state
  };
  const calls = [];
  const spy = (name, impl = () => undefined) => (...args) => { calls.push([name, ...args]); return impl(...args); };
  const actions = {
    renderShell: spy('renderShell'),
    rerenderKeepingFocus: spy('rerenderKeepingFocus'),
    toast: spy('toast'),
    setLanguage: spy('setLanguage', () => true),
    setTheme: spy('setTheme', () => true),
    setKeyboardShortcuts: spy('setKeyboardShortcuts'),
    setPreference: spy('setPreference', () => true),
    setSpeechAccent: spy('setSpeechAccent', () => true),
    speechReadiness: spy('speechReadiness', () => ({ state: 'ready', voices: 4, matched: 2 })),
    setSessionSize: spy('setSessionSize'),
    setVersionChannel: spy('setVersionChannel', () => true),
    unflag: spy('unflag'),
    bindStudyConfig: spy('bindStudyConfig'),
    bindExamHistory: spy('bindExamHistory'),
    startPrioritySession: spy('startPrioritySession'),
    exportDownload: spy('exportDownload'),
    importFile: spy('importFile'),
    exportDeviceSettingsFile: spy('exportDeviceSettingsFile'),
    importDeviceSettingsFile: spy('importDeviceSettingsFile'),
    resetProgress: spy('resetProgress'),
    setTelemetryConsent: spy('setTelemetryConsent', () => true),
    clearDiagnostics: spy('clearDiagnostics'),
    telemetryReport: spy('telemetryReport', () => ({ generatedAt: '2026-12-03T00:00:00.000Z', events: [] })),
    telemetryEnvironment: spy('telemetryEnvironment', () => ({ language: 'vi' })),
    sendTelemetryReport: spy('sendTelemetryReport', async () => ({ ok: true })),
    recordTelemetry: spy('recordTelemetry'),
    ...overrides.actions
  };
  const root = makeRoot();
  const view = createSettingsView({
    live: {
      get flagged() { return state.flagged; },
      get theme() { return state.theme; },
      get language() { return state.language; },
      get prefs() { return state.prefs; },
      get presentation() { return state.presentation; },
      get telemetryConsent() { return state.telemetryConsent; },
      get telemetryLog() { return state.telemetryLog; }
    },
    data: {
      deck: DECK,
      vocabulary: VOCABULARY,
      archivedIds: new Set([ARCHIVED_ID]),
      familyHeadOf: new Map([['2', '1']]),
      phrases: [{ id: 'P001' }, { id: 'P002' }],
      root,
      get loaded() { return { version: 'v9-test' }; }
    },
    format: {
      meaningSwitchMarkup: prefix => `<div class="segmented" role="group"><button type="button" id="${prefix}-show" data-meanings="show">Hiện ngay</button><button type="button" id="${prefix}-hide" data-meanings="hide">Chỉ sau khi trả lời</button></div>`,
      passiveGlossSegment: (entry, { className = 'vocab-meaning', content = null, separator = ' · ' } = {}) => `${separator}<span class="${className}">${content ?? escapeHtml(entry.meaning)}</span>`,
      studyConfigMarkup: ({ prefix }) => `<div id="${prefix}-size"></div>`,
      prioritySummaryMarkup: () => ({ html: '<p class="summary">Tóm tắt</p>' }),
      // Mirrors the real markup: the history panel declares the same filter hooks exam-view.js
      // renders, so the search tests see the page the learner sees rather than a stub that
      // quietly opts out of the filter.
      examHistoryMarkup: () => '<section class="panel" id="exam-history" data-settings-section="history" data-settings-terms="lịch sử luyện đề"></section>'
    },
    actions
  });
  return { view, root, state, actions, calls };
}

// Renders into a fresh container and returns it. The container is the fake `#content` element.
function render(overrides) {
  const ctx = fixture(overrides);
  const container = makeEl('main', { id: 'content' });
  ctx.view.renderSettings(container);
  return { ...ctx, container };
}

const callsNamed = (calls, name) => calls.filter(c => c[0] === name);

// ---------------------------------------------------------------------------------------------------------------
// ---------------------------------------------------------------- pronunciation ("hear the word")

test('pronunciation: the switch reflects the stored preference and the picker follows it', () => {
  const off = render();
  assert.equal(off.container.querySelector('#speech-setting').checked, false, 'opt-in: a stored profile reads as off');
  assert.equal(off.container.querySelector('#accent-setting'), null,
    'an accent choice for a feature that is off is noise, so it is not rendered at all');
  const on = render({ state: { prefs: { speech: true, speechAccent: 'en-US' } } });
  assert.equal(on.container.querySelector('#speech-setting').checked, true);
  assert.equal(on.container.querySelector('#accent-setting').value, 'en-US', 'the stored accent is the selected one');
  const optionValues = [...on.container.innerHTML.matchAll(/<option value="([^"]*)"/g)].map(match => match[1]);
  assert.deepEqual(optionValues.filter(value => value.startsWith('en-')),
    ['en-GB', 'en-US', 'en-AU'], 'the options are the domain list, in order, and nothing else');
});

test('pronunciation: the switch writes only its own key and keeps focus on itself', () => {
  const { container, calls } = render();
  const box = container.querySelector('#speech-setting');
  box.checked = true;
  box.dispatch('change', { target: box });
  const writes = callsNamed(calls, 'setPreference');
  assert.deepEqual(writes.map(entry => entry.slice(1)), [['speech', true]],
    'a click writes one key, coerced to a boolean');
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#speech-setting'],
    'the redraw is asked to keep focus on the switch that was used');
});

test('pronunciation: an accent change is written and the picker keeps focus', () => {
  const { container, calls } = render({ state: { prefs: { speech: true, speechAccent: 'en-GB' } } });
  const select = container.querySelector('#accent-setting');
  select.value = 'en-AU';
  select.dispatch('change', { target: select });
  assert.deepEqual(callsNamed(calls, 'setSpeechAccent').map(entry => entry[1]), ['en-AU']);
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#accent-setting']);
  assert.deepEqual(callsNamed(calls, 'toast'), [], 'a successful write says nothing');
});

test('pronunciation: a refused accent restores the stored value and says so', () => {
  const { container, calls } = render({
    state: { prefs: { speech: true, speechAccent: 'en-GB' } },
    actions: { setSpeechAccent: () => false }
  });
  const select = container.querySelector('#accent-setting');
  select.value = 'de-DE';
  select.dispatch('change', { target: select });
  assert.equal(select.value, 'en-GB', 'the control cannot be left showing a value the app rejected');
  assert.deepEqual(callsNamed(calls, 'toast').map(entry => [entry[1], entry[2]]),
    [['Không thể lưu giọng đọc này.', 'error']]);
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus'), [], 'a refused write does not redraw');
  assert.deepEqual(callsNamed(calls, 'renderShell'), [], 'and does not rebuild the page');
});

test('pronunciation: the picker explains an engine that cannot deliver', () => {
  // The hint is the only feedback a learner gets before they press a button, so each readiness
  // state has to say something different: a missing engine, a missing voice, and a voice list
  // that has not arrived yet all need different fixes.
  const cases = [
    [{ state: 'unavailable' }, 'không cung cấp giọng đọc'],
    [{ state: 'missing' }, 'Không tìm thấy giọng tiếng Anh'],
    [{ state: 'unknown' }, 'đang được nạp'],
    // DP-34: the count that matters is the ON-DEVICE count, because that is the number of
    // voices the app is willing to use. A list of 3 with only 1 on-device used to read
    // "Có 3 giọng phù hợp", which told a learner the feature had more reach than it does.
    [{ state: 'ready', matched: 3, onDevice: 3, remote: 0 }, 'Có 3 giọng trên máy'],
    // A remote-only accent is `missing`, not `ready`, and gets the disclosure that explains
    // why the app will not use it.
    [{ state: 'missing', matched: 1, onDevice: 0, remote: 1 }, 'giọng trực tuyến'],
    [{ state: 'ready', matched: 3, onDevice: 2, remote: 1 }, 'Có 2 giọng trên máy']
  ];
  for (const [readiness, expected] of cases) {
    const { container } = render({
      state: { prefs: { speech: true } },
      actions: { speechReadiness: () => readiness }
    });
    const help = container.querySelector('#accent-help');
    assert.ok(help, 'the picker is always described');
    const text = help.textContent || stripTags(container.innerHTML);
    assert.ok(text.includes(expected), `${readiness.state}: expected "${expected}" in "${text}"`);
  }
  // The whole hint — every branch, including the counted one — must survive the trip to the
  // English interface. The counted sentence used to be interpolated raw, so an English
  // Settings page showed a Vietnamese line (CodeRabbit + Codex, PR #120).
  for (const readiness of [{ state: 'unavailable' }, { state: 'unknown' }, { state: 'missing' },
    { state: 'missing', matched: 1, onDevice: 0, remote: 1 },
    { state: 'ready', matched: 3, onDevice: 3, remote: 0 }]) {
    const { container } = render({
      state: { prefs: { speech: true }, language: 'en' },
      actions: { speechReadiness: () => readiness }
    });
    const help = container.querySelector('#accent-help');
    assert.ok(help, 'the picker is described in English too');
    // `help.textContent` is empty in this fake DOM (the parser leaves the leaf's own text on the
    // container), so reading it alone made this assertion check the empty string — it could not
    // fail however untranslated the hint was. Take the element's own rendered text instead: the
    // hint carries no nested markup, so the slice between its id and the next tag is exactly it.
    const hintText = help.textContent
      || (String(container.innerHTML).match(/id="accent-help"[^>]*>([^<]*)/) || [,''])[1];
    assert.ok(hintText, 'the English hint is readable at all');
    assert.ok(!/[ăâđêôơưÀ-ỹ]/.test(hintText),
      `no Vietnamese letters may survive into an English hint: "${hintText}"`);
  }
});

test('createSettingsView does not touch state or actions until a page is rendered', () => {
  const { calls, view } = fixture();
  assert.equal(typeof view.renderSettings, 'function');
  assert.deepEqual(calls, []);
});

test('markup: sections render in the documented order with their headings', () => {
  const { container } = render();
  const headings = [...container.innerHTML.matchAll(/<div class="panel-heading"[^>]*>([^<]*)<\/div>/g)].map(m => decode(m[1]));
  assert.deepEqual(headings, [
    'Tùy chọn học', 'Tùy chọn hiển thị', 'Phiên ưu tiên', 'Từ khó', 'Sao lưu tiến độ', 'Cài đặt thiết bị',
    'Thông tin dữ liệu', 'Quyền riêng tư & nhật ký chẩn đoán', 'Về ứng dụng'
  ]);
  assert.match(container.innerHTML, /<section[^>]*id="exam-history"/, 'exam history is injected through format');
  assert.ok(container.innerHTML.includes('<p class="summary">Tóm tắt</p>'), 'priority summary is injected through format');
});

// v1.1.0 E1 — the component switches. Each one must render from the stored preference,
// write only its own key through the validating setter, and roll the control back when
// the write is refused (the theme select already behaves this way; a switch that stayed
// visually on after a failed write would lie to the learner).
test('display options: each switch reflects the stored preference and writes only its own key', () => {
  const { container, calls } = render({
    state: { prefs: { panelSignals: true, panelActivity: false, panelWeakSpotlight: true, celebrations: false,
      panelXp: true, panelLevels: false, panelBadges: false, panelStreaks: true } }
  });
  const expected = { '#signals-setting': ['panelSignals', true], '#activity-setting': ['panelActivity', false],
    '#weak-spotlight-setting': ['panelWeakSpotlight', true], '#celebrations-setting': ['celebrations', false],
    '#xp-setting': ['panelXp', true], '#levels-setting': ['panelLevels', false],
    '#badges-setting': ['panelBadges', false], '#streaks-setting': ['panelStreaks', true] };
  for (const [selector, [key, checked]] of Object.entries(expected)) {
    const box = container.querySelector(selector);
    assert.ok(box, `${selector} renders`);
    assert.equal(box.checked, checked, `${selector} shows the stored value`);
    box.checked = !checked;
    box.dispatch('change', { target: box });
    assert.deepEqual(callsNamed(calls, 'setPreference').slice(-1), [['setPreference', key, !checked]],
      `${key} is written by name, not by position`);
  }
  assert.equal(callsNamed(calls, 'renderShell').length, 0, 'a switch must not use the plain redraw');
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus'),
    [['rerenderKeepingFocus', '#signals-setting'], ['rerenderKeepingFocus', '#activity-setting'],
     ['rerenderKeepingFocus', '#weak-spotlight-setting'], ['rerenderKeepingFocus', '#celebrations-setting'],
     ['rerenderKeepingFocus', '#xp-setting'], ['rerenderKeepingFocus', '#levels-setting'],
     ['rerenderKeepingFocus', '#badges-setting'], ['rerenderKeepingFocus', '#streaks-setting']],
    'each accepted write redraws and names the control that must keep focus');
});

// Absent preferences must render the shipped defaults, not "all off": a learner who
// never touched the settings page keeps the heatmap, the spotlight and the celebrations.
test('display options: a profile written before the switches existed renders their defaults', () => {
  const { container } = render({ state: { prefs: { sessionSize: 20 } } });
  assert.equal(container.querySelector('#signals-setting').checked, false, 'the signal panel is opt-in');
  assert.equal(container.querySelector('#xp-setting').checked, true, 'XP was already on screen; hiding it by default would take it away');
  assert.equal(container.querySelector('#badges-setting').checked, true, 'same for the badge grid');
  assert.equal(container.querySelector('#activity-setting').checked, true);
  assert.equal(container.querySelector('#weak-spotlight-setting').checked, true);
  assert.equal(container.querySelector('#celebrations-setting').checked, true);
});

test('display options: a refused write rolls the switch back and says so', () => {
  const { container, calls } = render({ actions: { setPreference: () => false } });
  const box = container.querySelector('#signals-setting');
  box.checked = true;
  box.dispatch('change', { target: box });
  assert.equal(box.checked, false, 'the control returns to the stored state');
  assert.deepEqual(callsNamed(calls, 'toast').map(entry => [entry[1], entry[2]]),
    [['Không thể lưu tùy chọn này.', 'error']], 'the failed write is reported, not swallowed');
  assert.equal(callsNamed(calls, 'renderShell').length, 0, 'a failed write does not redraw');
  assert.equal(callsNamed(calls, 'rerenderKeepingFocus').length, 0, 'nor moves focus anywhere');
});

test('display options: every switch is announced and described to assistive technology', () => {
  const { container } = render();
  const html = container.innerHTML;
  const rows = [['signals-setting', 'signals'], ['celebrations-setting', 'celebrations'],
    ['activity-setting', 'activity'], ['weak-spotlight-setting', 'weak-spotlight'],
    ['xp-setting', 'xp'], ['badges-setting', 'badges'], ['speech-setting', 'speech']];
  // The accent picker is conditional: it is announced in exactly the state where it exists.
  for (const [box, stem] of rows) {
    assert.match(html, new RegExp(`id="${box}"[^>]*aria-labelledby="${stem}-label"[^>]*aria-describedby="${stem}-help"`),
      `${box} must name its label and its help text`);
    assert.ok(html.includes(`id="${stem}-label"`), `${stem}-label exists for the reference above`);
    assert.ok(html.includes(`id="${stem}-help"`), `${stem}-help exists for the reference above`);
  }
  // The section itself is reachable: a panel with only switches still has a name.
  assert.match(html, /<section class="panel"[^>]*aria-labelledby="personalize-title"><div class="panel-heading" id="personalize-title">/);
  // The accent picker is conditional, so it is announced in the state where it exists.
  const speechOn = render({ state: { prefs: { speech: true, speechAccent: 'en-US' } } }).container.innerHTML;
  assert.match(speechOn, /id="accent-setting"[^>]*aria-labelledby="accent-label"[^>]*aria-describedby="accent-help"/,
    'the picker names its label and its help text');
  assert.ok(speechOn.includes('id="accent-label"') && speechOn.includes('id="accent-help"'),
    'both referenced elements exist');
});

test('learning options reflect stored language, theme, keyboard and session size', () => {
  const { container } = render({ state: { language: 'en', theme: 'dark', prefs: { keyboardShortcuts: false, sessionSize: 50 } } });
  assert.equal(container.querySelector('#language-setting').value, 'en');
  assert.equal(container.querySelector('#theme-setting').value, 'dark');
  assert.equal(container.querySelector('#keys-setting').checked, false);
  assert.equal(container.querySelector('#size-setting').value, '50');
});

test('the interface switch shows the stored mode as pressed', () => {
  const { container } = render({ state: { presentation: { interface: 'modern', meanings: 'show' } } });
  const html = container.innerHTML;
  assert.match(html, /id="setting-interface-modern"[^>]*aria-pressed="true"/);
  assert.match(html, /id="setting-interface-classic"[^>]*aria-pressed="false"/);
});

test('version channel: select renders the stored channel and reports the change', () => {
  const { container, actions, calls } = render({ state: { prefs: { channel: 'preview' } } });
  const select = container.querySelector('#channel-setting');
  assert.ok(select, 'version channel select renders');
  assert.equal(select.value, 'preview', 'select shows the stored channel');
  select.value = 'stable';
  select.dispatch('change');
  assert.deepEqual(calls.filter(c => c[0] === 'setVersionChannel'), [['setVersionChannel', 'stable']], 'setVersionChannel called with the new channel');
  // DP-33: the redraw must come through the focus-preserving path, so the learner who just
  // changed the channel is still standing on that select afterwards.
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#channel-setting'],
    'the shell re-renders and keeps focus on the control that was used');
  assert.ok(calls.some(c => c[0] === 'toast'), 'toast confirms the switch');
});

// The switch was decorative before: it stored a word. A learner choosing a channel has to be able
// to see which version each channel names, and which one they are actually running.
test('version channel: the row names a version per channel and marks the running build', () => {
  const { container } = render({ state: { prefs: { channel: 'preview' } } });
  const html = container.innerHTML;
  assert.ok(container.querySelector('#channel-versions'), 'the channel row lists the two channels with their versions');
  assert.ok(html.includes(LATEST_STABLE_VERSION), `stable version ${LATEST_STABLE_VERSION} is shown`);
  assert.ok(html.includes(LATEST_PREVIEW_VERSION), `preview version ${LATEST_PREVIEW_VERSION} is shown`);
  assert.equal((html.match(/đang chạy trên thiết bị này/g) || []).length, 1,
    'exactly one channel may claim to be the build in front of the learner');
  assert.match(html, /aria-describedby="channel-help channel-versions-help"/, 'the select is described by the version list too');
});

// No channel switch may turn the offline app into a network client. The row links to the other
// build with a relative path only — resolved by the browser from wherever the site is served — and
// it never offers a link to the build the learner is already running. `href` values for both
// placements are pinned in tests/release-channels.test.mjs.
test('version channel: the way to the other build is a relative link, never a request', () => {
  const { container } = render({ state: { prefs: { channel: 'stable' } } });
  const row = container.querySelector('#channel-versions');
  const rowHtml = container.innerHTML.slice(
    container.innerHTML.indexOf('id="channel-versions"'),
    container.innerHTML.indexOf('</dl>', container.innerHTML.indexOf('id="channel-versions"')) + 5
  );
  assert.ok(row, 'the version list renders');
  const anchors = [...rowHtml.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]*)</g)];
  const links = anchors.map(match => match[1]);
  assert.equal(links.length, 1, `exactly one channel link, the other channel is this build: ${links.join(', ')}`);
  assert.ok(!/^[a-z]+:/i.test(links[0]) && !links[0].startsWith('/'), `the channel link must stay relative: ${links[0]}`);
  assert.ok(!/https?:\/\//.test(rowHtml), 'the row renders no remote reference at all');
  assert.equal(anchors.length, links.length, 'every channel anchor is labelled with text, not an icon');
  assert.ok(anchors[0][2].trim().length > 8, 'the anchor says what it does in words the learner can read');
});

test('version channel: a rejected value leaves the stored channel and the select unchanged', () => {
  const { container, actions, calls } = render({ state: { prefs: { channel: 'preview' } } });
  actions.setVersionChannel = (...args) => { calls.push(['setVersionChannel', ...args]); return false; };
  const select = container.querySelector('#channel-setting');
  select.value = 'stable';
  select.dispatch('change');
  assert.deepEqual(calls.filter(c => c[0] === 'setVersionChannel'), [['setVersionChannel', 'stable']], 'setVersionChannel is consulted');
  assert.equal(calls.filter(c => c[0] === 'renderShell').length, 0, 'no re-render when the channel is rejected');
  assert.equal(select.value, 'preview', 'select reverts to the stored channel');
});

test('flagged words: count on the flagged-session button, and one row per flagged word in deck order', () => {
  const { container } = render();
  const html = container.innerHTML;
  assert.ok(html.includes(`Học từ khó (${formatCount(2)})`), 'the button counts the flagged words');
  const rows = container.querySelectorAll('[data-unflag]');
  assert.deepEqual(rows.map(r => r.dataset.unflag), ['1', '3']);
  assert.ok(html.includes('abandon') && html.includes('capable') && !html.includes('benefit'));
});

test('flagged words: an empty list shows the empty state and no rows', () => {
  const { container } = render({ state: { flagged: new Set() } });
  assert.ok(container.innerHTML.includes('Chưa đánh dấu từ khó nào'));
  assert.equal(container.querySelectorAll('[data-unflag]').length, 0);
});

// Regression: a flagged word outside the study deck (an archived word, e.g.
// from a backup written before the word was archived) used to disappear from
// this list while "Học từ khó (N)" still counted it, so the entry could not be
// removed from the list at all.
test('flagged words: a word outside the study deck is still listed and can be unflagged', () => {
  const { container } = render({ state: { flagged: new Set([ARCHIVED_ID]) } });
  const rows = container.querySelectorAll('[data-unflag]');
  assert.deepEqual(rows.map(r => r.dataset.unflag), [ARCHIVED_ID],
    'the archived word is listed, so it can be unflagged');
  assert.ok(container.innerHTML.includes('Lưu trữ'),
    'the row says the word is archived, so the learner knows it is not studied');
  assert.ok(container.innerHTML.includes(`Học từ khó (${formatCount(1)})`),
    'the counter and the list agree');
});

test('flagged words: the archived pill explains itself in the interface language', () => {
  // The pill's title is a Vietnamese sentence, and the interface can be English. The shell
  // translates title attributes, so an English learner would otherwise see a Vietnamese
  // tooltip on an English page ("Archived" in English, its explanation in Vietnamese).
  const { container } = render({ state: { flagged: new Set([ARCHIVED_ID]) } });
  // Scoped to the pill: scanning the whole page for the first title="" would latch on to any
  // control that later gains a tooltip, and this assertion would fail for a reason it does not test.
  const pill = container.innerHTML.slice(container.innerHTML.indexOf('flagged-row'));
  const title = /title="([^"]*)"/.exec(pill);
  assert.ok(title, 'the archived pill carries a title');
  const english = translateUiText(title[1], 'en');
  assert.notEqual(english, title[1],
    'the archived tooltip has an English translation, so the English page is not half Vietnamese');
  assert.match(english, /^This word is outside the focus deck/,
    'the translation explains the same thing as the Vietnamese title');
  // The retained item is the hard-word MARK, the same thing the list header,
  // the "Remove hard-word mark" button and the "No hard words are marked yet"
  // empty state talk about. Calling it a "keyword note" named a thing the
  // interface does not have, in the one tooltip that explains a lost study
  // session -- the place where the learner most needs the exact wording.
  assert.match(english, /your hard-word mark for it is kept\.$/,
    'the tooltip names the retained item the way the rest of the interface does');
  assert.equal(translateUiText(title[1], 'vi'), title[1],
    'the Vietnamese interface keeps the Vietnamese wording');
});

test('flagged words: a hostile word prints as text and never becomes an element', () => {
  const hostile = [...DECK, { id: HOSTILE_ID, word: HOSTILE_WORD, pos: 'x', meaning: 'độc' }];
  const ctx = fixture({ state: { flagged: new Set([HOSTILE_ID]) } });
  ctx.view = createSettingsView({
    live: {
      get flagged() { return ctx.state.flagged; }, get theme() { return 'system'; }, get language() { return 'vi'; },
      get prefs() { return ctx.state.prefs; }, get presentation() { return ctx.state.presentation; },
      get telemetryConsent() { return ctx.state.telemetryConsent; }, get telemetryLog() { return []; }
    },
    data: { deck: hostile, vocabulary: hostile, archivedIds: new Set(), familyHeadOf: new Map(), phrases: [], root: ctx.root, get loaded() { return { version: 'v' }; } },
    format: {
      meaningSwitchMarkup: () => '', passiveGlossSegment: () => '', studyConfigMarkup: () => '',
      prioritySummaryMarkup: () => ({ html: '' }), examHistoryMarkup: () => ''
    },
    actions: ctx.actions
  });
  const container = makeEl('main', { id: 'content' });
  ctx.view.renderSettings(container);
  assert.equal(container.querySelector('#flag-hostile'), null, 'no element is created from the stored word');
  assert.ok(container.innerHTML.includes('&lt;img id=&quot;flag-hostile&quot;'), 'the word is escaped');
});

test('data info: counts are formatted and the stored version is escaped', () => {
  const { container } = render();
  const html = container.innerHTML;
  assert.ok(html.includes(`<b>${formatCount(3)} từ trọng tâm</b>`));
  assert.ok(html.includes(`<b>${formatCount(1)} từ lưu trữ</b>`));
  assert.ok(html.includes(`<b>${formatCount(1)} dạng cùng gốc</b>`));
  assert.ok(html.includes('<b>2 cụm từ</b>'));
  assert.ok(html.includes('v9-test'));
  assert.ok(html.includes(`id="app-version"`) && html.includes(APP_VERSION));
});

test('diagnostics: with consent off, send and download are disabled and clear is disabled without a log', () => {
  const { container } = render();
  assert.equal(container.querySelector('#telemetry-send').disabled, true);
  assert.equal(container.querySelector('#telemetry-download').disabled, true);
  assert.equal(container.querySelector('#telemetry-clear').disabled, true);
  assert.equal(container.querySelector('#telemetry-setting').checked, false);
  assert.ok(container.innerHTML.includes('Đang tắt: không ghi gì.'));
});

test('diagnostics: with consent on and a log, the state line counts the entries and the actions are enabled', () => {
  const log = appendTelemetryEvent([], { at: '2026-12-03T00:00:00.000Z', kind: 'settings', name: 'telemetry-enabled', counters: {}, note: '' });
  const { container } = render({
    state: { telemetryConsent: telemetryConsentDecision(true, '2026-12-03T00:00:00.000Z'), telemetryLog: log }
  });
  assert.equal(container.querySelector('#telemetry-setting').checked, true);
  assert.equal(container.querySelector('#telemetry-send').disabled, false);
  assert.equal(container.querySelector('#telemetry-download').disabled, false);
  assert.equal(container.querySelector('#telemetry-clear').disabled, false);
  assert.ok(container.innerHTML.includes(`Đang ghi ${log.length} mục.`));
  assert.ok(container.innerHTML.includes(`sau ${TELEMETRY_RETENTION_DAYS} ngày`));
  assert.ok(container.innerHTML.includes(`Tối đa ${TELEMETRY_MAX_EVENTS} mục`));
});

test('language: a successful change saves, re-renders the shell, focuses the control in the app root and confirms', () => {
  const ctx = fixture();
  // After renderShell the app root holds a fresh language control; the view focuses that one, not the old one.
  ctx.actions.renderShell = () => { ctx.calls.push(['renderShell']); ctx.root.innerHTML = '<select id="language-setting"></select>'; };
  const container = makeEl('main', { id: 'content' });
  ctx.view.renderSettings(container);
  const select = container.querySelector('#language-setting');
  select.value = 'en';
  select.dispatch('change', { target: select });
  assert.deepEqual(callsNamed(ctx.calls, 'setLanguage'), [['setLanguage', 'en']]);
  assert.equal(callsNamed(ctx.calls, 'renderShell').length, 1);
  assert.equal(ctx.root.querySelector('#language-setting').focused, true, 'focus moves to the re-rendered control');
  assert.ok(callsNamed(ctx.calls, 'toast').some(c => c[1] === 'Ngôn ngữ giao diện đã được lưu.' && c[2] === 'success'));
});

test('language: a refused change reverts the control to the stored language and does not re-render', () => {
  const { container, calls } = render({ actions: { setLanguage: () => false } });
  const select = container.querySelector('#language-setting');
  select.value = 'en';
  select.dispatch('change', { target: select });
  assert.equal(select.value, 'vi', 'the stored language is restored');
  assert.equal(callsNamed(calls, 'renderShell').length, 0);
  assert.equal(callsNamed(calls, 'toast').length, 0);
});

test('theme: a successful change re-renders; a refused change reverts to the stored theme', () => {
  const ok = render();
  const okSelect = ok.container.querySelector('#theme-setting');
  okSelect.value = 'light';
  okSelect.dispatch('change', { target: okSelect });
  assert.deepEqual(callsNamed(ok.calls, 'setTheme'), [['setTheme', 'light']]);
  assert.deepEqual(callsNamed(ok.calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#theme-setting'],
    'the theme select keeps focus across its redraw');
  assert.equal(callsNamed(ok.calls, 'renderShell').length, 0, 'the plain redraw is not used for a control the learner is holding');

  const refused = render({ state: { theme: 'dark' }, actions: { setTheme: () => false } });
  const select = refused.container.querySelector('#theme-setting');
  select.value = 'light';
  select.dispatch('change', { target: select });
  assert.equal(select.value, 'dark');
  assert.equal(callsNamed(refused.calls, 'renderShell').length, 0);
});

test('keyboard shortcuts: the switch passes its checked state to the action', () => {
  const { container, calls } = render();
  const box = container.querySelector('#keys-setting');
  box.checked = false;
  box.dispatch('change', { target: box });
  assert.deepEqual(callsNamed(calls, 'setKeyboardShortcuts'), [['setKeyboardShortcuts', false]]);
});

test('session size: the chosen number is passed as a number, then the shell re-renders', () => {
  const { container, calls } = render();
  const select = container.querySelector('#size-setting');
  select.value = '30';
  select.dispatch('change', { target: select });
  assert.deepEqual(callsNamed(calls, 'setSessionSize'), [['setSessionSize', 30]]);
  assert.equal(typeof callsNamed(calls, 'setSessionSize')[0][1], 'number');
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#size-setting'],
    'the session-size select keeps focus across the redraw');
});

test('unflag: removing a word calls the action for that id and re-renders', () => {
  const { container, calls } = render();
  const button = container.querySelector('[data-unflag="3"]');
  button.click();
  assert.deepEqual(callsNamed(calls, 'unflag'), [['unflag', '3']]);
  // DP-33: the removed row's position is taken by the next row, so focus follows the position.
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#unflag-row-0'],
    'the redraw names the control that took the removed row place');
});

test('priority and flagged sessions: the buttons start the matching session', () => {
  const { container, calls } = render();
  container.querySelector('[data-session="priority"]').click();
  assert.deepEqual(callsNamed(calls, 'startPrioritySession').at(-1), ['startPrioritySession']);
  container.querySelector('[data-session="flagged"]').click();
  const flaggedCall = callsNamed(calls, 'startPrioritySession').at(-1);
  assert.deepEqual(flaggedCall[1], { poolIds: new Set(['1', '3']), mode: 'flagged' });
});

test('flagged session reads the flagged set at click time, not at render time', () => {
  const { container, state, calls } = render();
  state.flagged = new Set(['2']);
  container.querySelector('[data-session="flagged"]').click();
  const flaggedCall = callsNamed(calls, 'startPrioritySession').at(-1);
  assert.deepEqual([...flaggedCall[1].poolIds], ['2']);
});

test('study configuration and exam history bind into the page once rendered', () => {
  const { calls } = render();
  const [, container, options] = callsNamed(calls, 'bindStudyConfig')[0];
  assert.ok(container && container.tag === 'main', 'the page container is passed');
  assert.deepEqual(options, { prefix: 'settings' });
  assert.equal(callsNamed(calls, 'bindExamHistory').length, 1);
});

test('backups: export buttons call their actions and the import buttons forward to hidden file inputs', () => {
  const { container, calls } = render();
  container.querySelector('#export-setting').click();
  container.querySelector('#export-device-settings').click();
  assert.equal(callsNamed(calls, 'exportDownload').length, 1);
  assert.equal(callsNamed(calls, 'exportDeviceSettingsFile').length, 1);

  const progressInput = container.querySelector('#import-setting');
  const deviceInput = container.querySelector('#import-device-settings');
  assert.equal(progressInput.attrs.type, 'file');
  assert.equal(deviceInput.attrs.type, 'file');
  let progressClicks = 0;
  let deviceClicks = 0;
  progressInput.click = () => { progressClicks += 1; };
  deviceInput.click = () => { deviceClicks += 1; };
  container.querySelector('#import-setting-button').click();
  container.querySelector('#import-device-settings-button').click();
  assert.equal(progressClicks, 1, 'the visible button opens the progress file picker');
  assert.equal(deviceClicks, 1, 'the visible button opens the device settings picker');
});

test('backups: a chosen file reaches the matching import action with its change event', () => {
  const { container, calls } = render();
  const progressInput = container.querySelector('#import-setting');
  const deviceInput = container.querySelector('#import-device-settings');
  progressInput.dispatch('change');
  deviceInput.dispatch('change');
  assert.equal(callsNamed(calls, 'importFile')[0][1].target, progressInput);
  assert.equal(callsNamed(calls, 'importDeviceSettingsFile')[0][1].target, deviceInput);
});

test('reset: the destructive action is reached only through its own control', () => {
  const { container, calls } = render();
  assert.equal(callsNamed(calls, 'resetProgress').length, 0, 'rendering alone never resets');
  container.querySelector('#reset-setting').click();
  assert.equal(callsNamed(calls, 'resetProgress').length, 1);
});

test('diagnostics toggle on: saves consent, re-renders and confirms', () => {
  const { container, calls } = render();
  const box = container.querySelector('#telemetry-setting');
  box.checked = true;
  box.dispatch('change', { target: box });
  assert.deepEqual(callsNamed(calls, 'setTelemetryConsent'), [['setTelemetryConsent', true]]);
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#telemetry-setting'],
    'the consent switch keeps focus across its own redraw');
  assert.ok(callsNamed(calls, 'toast').some(c => c[1] === 'Đã bật nhật ký chẩn đoán trên thiết bị này.' && c[2] === 'success'));
});

test('diagnostics toggle that cannot be saved reverts the switch and reports the failure', () => {
  const { container, calls } = render({ actions: { setTelemetryConsent: () => false } });
  const box = container.querySelector('#telemetry-setting');
  box.checked = true;
  box.dispatch('change', { target: box });
  assert.equal(box.checked, false, 'the switch goes back to off');
  assert.equal(callsNamed(calls, 'renderShell').length, 0);
  assert.ok(callsNamed(calls, 'toast').some(c => c[2] === 'error'));
});

test('diagnostics download: nothing happens when the log cannot be sent', () => {
  const { container, calls } = render();
  container.querySelector('#telemetry-download').dispatch('click');
  assert.equal(callsNamed(calls, 'telemetryReport').length, 0);
});

test('diagnostics download: with consent and a log it builds the report and names the file from its date', async () => {
  const log = appendTelemetryEvent([], { at: '2026-12-03T00:00:00.000Z', kind: 'settings', name: 'telemetry-enabled', counters: {}, note: '' });
  const { container, calls } = render({
    state: { telemetryConsent: telemetryConsentDecision(true, '2026-12-03T00:00:00.000Z'), telemetryLog: log }
  });
  const created = [];
  const revoked = [];
  const originals = { Blob: globalThis.Blob, URL: globalThis.URL, document: globalThis.document, setTimeout: globalThis.setTimeout };
  globalThis.Blob = class { constructor(parts) { this.parts = parts; } };
  globalThis.URL = { createObjectURL: () => 'blob:test', revokeObjectURL: url => revoked.push(url) };
  globalThis.document = { createElement: () => ({ click() { created.push(this.download); }, set href(v) { this._h = v; }, get href() { return this._h; } }) };
  try {
    container.querySelector('#telemetry-download').dispatch('click');
    await new Promise(resolve => originals.setTimeout(resolve, 5));
  } finally {
    globalThis.Blob = originals.Blob; globalThis.URL = originals.URL; globalThis.document = originals.document;
  }
  assert.equal(callsNamed(calls, 'telemetryReport').length, 1);
  assert.deepEqual(created, ['chuyen-anh-diagnostics-2026-12-03.json']);
  assert.deepEqual(revoked, ['blob:test']);
  assert.ok(callsNamed(calls, 'toast').some(c => c[2] === 'success'));
});

test('diagnostics send: a successful send shows the message, records it and restores the button', async () => {
  const log = appendTelemetryEvent([], { at: '2026-12-03T00:00:00.000Z', kind: 'settings', name: 'telemetry-enabled', counters: {}, note: '' });
  const { container, calls, actions } = render({
    state: { telemetryConsent: telemetryConsentDecision(true, '2026-12-03T00:00:00.000Z'), telemetryLog: log }
  });
  actions.sendTelemetryReport = async request => { calls.push(['sendTelemetryReport', request]); return { ok: true }; };
  const button = container.querySelector('#telemetry-send');
  button.dispatch('click', { currentTarget: button });
  assert.equal(button.disabled, true, 'the button is locked while the request is in flight');
  assert.equal(button.getAttribute('aria-busy'), 'true');
  await new Promise(resolve => setTimeout(resolve, 5));
  const sent = callsNamed(calls, 'sendTelemetryReport');
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].appVersion, APP_VERSION);
  assert.equal(button.disabled, false);
  assert.equal(button.getAttribute('aria-busy'), null);
  assert.deepEqual(callsNamed(calls, 'recordTelemetry')[0].slice(1, 3), ['settings', 'report-sent']);
  assert.ok(callsNamed(calls, 'toast').some(c => c[2] === 'success'));
  assert.equal(container.querySelector('#telemetry-status').textContent, 'Đã gửi chẩn đoán. Cảm ơn bạn.');
});

test('diagnostics send: a failed send reports the failure, records the status and leaves the log alone', async () => {
  const log = appendTelemetryEvent([], { at: '2026-12-03T00:00:00.000Z', kind: 'settings', name: 'telemetry-enabled', counters: {}, note: '' });
  const { container, calls, actions } = render({
    state: { telemetryConsent: telemetryConsentDecision(true, '2026-12-03T00:00:00.000Z'), telemetryLog: log }
  });
  actions.sendTelemetryReport = async request => { calls.push(['sendTelemetryReport', request]); return { ok: false, status: 503, error: 'unavailable' }; };
  const button = container.querySelector('#telemetry-send');
  button.dispatch('click', { currentTarget: button });
  await new Promise(resolve => setTimeout(resolve, 5));
  const record = callsNamed(calls, 'recordTelemetry')[0];
  assert.deepEqual(record.slice(1, 3), ['settings', 'report-failed']);
  assert.deepEqual(record[3], { httpStatus: 503 });
  assert.ok(callsNamed(calls, 'toast').some(c => c[2] === 'error'));
  assert.equal(button.disabled, false);
});

test('diagnostics clear: clears the log, re-renders and confirms', () => {
  const log = appendTelemetryEvent([], { at: '2026-12-03T00:00:00.000Z', kind: 'settings', name: 'telemetry-enabled', counters: {}, note: '' });
  const { container, calls } = render({ state: { telemetryLog: log } });
  container.querySelector('#telemetry-clear').click();
  assert.equal(callsNamed(calls, 'clearDiagnostics').length, 1);
  assert.deepEqual(callsNamed(calls, 'rerenderKeepingFocus').map(entry => entry[1]), ['#telemetry-clear'],
    'the clear button keeps focus while the list it emptied is redrawn');
  assert.ok(callsNamed(calls, 'toast').some(c => c[1] === 'Đã xóa nhật ký chẩn đoán.'));
});

// ------------------------------------------------------------------------------------------------
// Converting between release channels from the interface (the "switch build" control).
//
// The channel select only records an intention; the only thing that can change which build a learner
// is running is a navigation to the other build's document. So the row must offer that navigation as a
// real anchor (it has to survive JavaScript being off, and middle-click has to keep working), and the
// click handler must be able to refuse the one case where navigating would show a browser error page:
// offline, with that build never opened on this device.

async function withBrowserGlobals(overrides, run) {
  // The handlers read location/navigator/caches at click time, not at render time, so the globals have
  // to stay installed across the whole scenario. Whatever `run` returns is awaited before restoring.
  const names = Object.keys(overrides);
  const saved = names.map(name => ({ name, descriptor: Object.getOwnPropertyDescriptor(globalThis, name) }));
  try {
    for (const name of names) {
      Object.defineProperty(globalThis, name, { value: overrides[name], configurable: true, writable: true });
    }
    return await run();
  } finally {
    for (const { name, descriptor } of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
}

const ROOT_LOCATION = {
  pathname: '/Chuyen-Anh/',
  href: 'https://example.invalid/Chuyen-Anh/',
  assign(href) { this.assigned.push(href); },
  assigned: [],
};

test('version channel: the other channel is offered as an anchor, the current one as a statement', () => {
  return withBrowserGlobals({ location: { ...ROOT_LOCATION } }, () => {
    const { container } = render({ state: { prefs: { channel: 'stable' } } });
    const switches = container.querySelectorAll('[data-channel-switch]');
    assert.equal(switches.length, 1, 'exactly one switch control: this page already IS the other channel');
    assert.equal(switches[0].attrs['data-channel-switch'], 'preview');
    assert.equal(switches[0].attrs.href, 'preview/', 'the href is the relative path the model derives');
    assert.equal(switches[0].tag, 'a', 'a link, not a button: no-JS and middle-click must both work');
    assert.match(switches[0].attrs.class, /btn/, 'it reads as a control, not as inline prose');
    const html = container.innerHTML;
    assert.match(html, /&#7891;ang ch|\u01b0|\u00e0ng ch|đang chạy trên thiết bị này/,
      'the stable row states that it is the running build');
    assert.ok(!/data-channel-switch="stable"/.test(html), 'no switch is offered for the channel already serving');
    assert.ok(container.querySelector('#channel-setting'), 'the preference select is still there, and separate');
  });
});

test('version channel: clicking the switch online lets the anchor navigate, and says nothing', () => {
  return withBrowserGlobals({ location: { ...ROOT_LOCATION }, navigator: { onLine: true }, caches: { match: () => Promise.resolve(null) } }, () => {
    const { container, calls } = render({ state: { prefs: { channel: 'stable' } } });
    let prevented = false;
    container.querySelectorAll('[data-channel-switch]')[0].dispatch('click', {
      preventDefault: () => { prevented = true; },
    });
    assert.equal(prevented, false, 'online, the click is left to the anchor — intercepting it breaks middle-click');
    assert.deepEqual(callsNamed(calls, 'toast'), [], 'a navigation that is about to happen needs no toast');
  });
});

test('version channel: offline with the other build never opened, the switch refuses and explains', () => {
  return withBrowserGlobals({ location: { ...ROOT_LOCATION, assigned: [] }, navigator: { onLine: false }, caches: { match: () => Promise.resolve(undefined) } }, () => {
    const { container, calls } = render({ state: { prefs: { channel: 'preview' } } });
    let prevented = false;
    container.querySelectorAll('[data-channel-switch]')[0].dispatch('click', {
      preventDefault: () => { prevented = true; },
    });
    return new Promise(resolve => setImmediate(() => {
      assert.equal(prevented, true, 'the navigation is stopped before it can show a browser error page');
      assert.deepEqual(callsNamed(calls, 'toast').map(entry => entry[1]),
        ['Bản kia chưa được tải về máy, và bạn đang offline.'], 'the refusal names the reason');
      assert.deepEqual(globalThis.location.assigned, [], 'nothing was navigated to');
      resolve();
    }));
  });
});

// The service worker stores the document under its resolved file name (`new URL('index.html', scopeUrl)`),
// so a cache keyed on `preview/index.html` is what a real switched-to build looks like. The view used to
// ask only about the directory, which reported a cached build as missing and refused a switch that would
// have worked — this test is the shape that bug hid behind.
test('version channel: offline but cached, the switch goes ahead', () => {
  const keysSeen = [];
  const cachedDocument = { url: 'https://example.invalid/Chuyen-Anh/preview/index.html' };
  return withBrowserGlobals({
    location: { ...ROOT_LOCATION, assigned: [] },
    navigator: { onLine: false },
    caches: {
      match(url) {
        keysSeen.push(url);
        return Promise.resolve(url.endsWith('preview/index.html') ? cachedDocument : undefined);
      },
    },
  }, () => {
    const { container, calls } = render({ state: { prefs: { channel: 'preview' } } });
    container.querySelectorAll('[data-channel-switch]')[0].dispatch('click', { preventDefault() {} });
    return new Promise(resolve => setImmediate(() => {
      assert.deepEqual(globalThis.location.assigned, ['preview/'], 'a cached target is reachable offline, so it is used');
      assert.deepEqual(callsNamed(calls, 'toast'), [], 'a successful switch needs no warning');
      assert.ok(keysSeen.includes('https://example.invalid/Chuyen-Anh/preview/index.html'),
        `the document key is probed, not only the directory: ${keysSeen.join(', ')}`);
      assert.ok(keysSeen.includes('https://example.invalid/Chuyen-Anh/preview/'),
        'and the directory form is probed too, since a link navigates to it');
      resolve();
    }));
  });
});

test('version channel: an unreachable caches API does not throw on the way to a refusal', () => {
  return withBrowserGlobals({
    location: { ...ROOT_LOCATION, assigned: [] },
    navigator: { onLine: false },
    caches: { match: () => { throw new Error('storage blocked'); } },
  }, () => {
    const { container, calls } = render({ state: { prefs: { channel: 'preview' } } });
    container.querySelectorAll('[data-channel-switch]')[0].dispatch('click', { preventDefault() {} });
    return new Promise(resolve => setImmediate(() => {
      assert.deepEqual(globalThis.location.assigned, [], 'a throwing cache probe is treated as "not available"');
      assert.equal(callsNamed(calls, 'toast').length, 1, 'and the learner is told rather than left on a dead link');
      resolve();
    }));
  });
});

test('version channel: the intent select says what it records, not a switch it did not perform', () => {
  // 'Đã chuyển kênh phiên bản' — 'version channel switched' — described an action the select does not
  // take: choosing a channel stores an intention and leaves the running build exactly where it was.
  const source = readFileSync(path.join(here, '..', 'src', 'app', 'app', 'settings-view.js'), 'utf8');
  assert.ok(!source.includes("actions.toast('Đã chuyển kênh phiên bản.'"), 'the misleading toast wording is retired');
  assert.match(source, /actions\.toast\('Đã ghi nhớ kênh bạn theo dõi\.', 'success'\)/);
  return withBrowserGlobals({ location: { ...ROOT_LOCATION } }, () => {
    const { container, actions, calls } = render({ state: { prefs: { channel: 'stable' } } });
    actions.setVersionChannel = () => true;
    container.querySelector('#channel-setting').dispatch('change', { target: { value: 'preview' } });
    assert.deepEqual(callsNamed(calls, 'toast').map(entry => entry[1]), ['Đã ghi nhớ kênh bạn theo dõi.'],
      'the toast states the thing that actually changed: an intention was recorded');
    // Rendering is what shows the mismatch, so re-render with the stored intention to check the wording
    // a learner sees after choosing the channel that is not running.
    const again = render({ state: { prefs: { channel: 'preview' } } });
    assert.match(again.container.innerHTML, /Bạn đã chọn theo dõi một kênh khác với kênh đang chạy/,
      'and the row says out loud that the chosen channel is not the running one');
  });
});

// ---------------------------------------------------------------- settings search (flow 11, prototype AI)

test('settings search: the box, its live region and its empty line are all in the markup', () => {
  const { container } = render();
  const input = container.querySelector('#settings-search');
  assert.ok(input, 'a search input exists');
  assert.equal(input.attrs.type, 'search', 'it is a search field, so the browser offers a clear affordance');
  assert.equal(input.attrs.placeholder, 'Tìm trong cài đặt…', 'the placeholder says what it searches');
  assert.equal(input.attrs['aria-describedby'], 'settings-search-status', 'the count is announced, not just drawn');
  assert.ok(container.querySelector('#settings-search-status'), 'the live status line exists');
  assert.ok(container.querySelector('#settings-search-empty'), 'the no-match line exists');
  assert.equal(container.querySelector('#settings-search-clear').hidden, true, 'there is nothing to clear yet');
  const sections = container.querySelectorAll('[data-settings-section]');
  assert.equal(sections.length, 10, 'every panel on the page is in the filter, exam history included');
  assert.ok(sections.every(section => String(section.dataset.settingsTerms || '').length > 0),
    'each panel declares its own haystack, so adding a panel cannot silently opt it out');
});

test('settings search: a matching term keeps its panel and hides the rest, with a count', () => {
  const { container } = render();
  const input = container.querySelector('#settings-search');
  input.value = 'chẩn đoán';
  input.dispatch('input', { target: input });
  const visible = container.querySelectorAll('[data-settings-section]')
    .filter(section => section.hidden === false);
  assert.deepEqual(visible.map(section => section.dataset.settingsSection), ['privacy'],
    'only the diagnostics panel matches, and only it stays on screen');
  assert.equal(container.querySelector('#settings-search-status').textContent, 'Khớp 1 mục.',
    'the live region reports how much is left');
  assert.equal(container.querySelector('#settings-search-empty').hidden, true, 'there is a match, so no empty state');
  assert.equal(container.querySelector('#settings-search-clear').hidden, false, 'a query is active, so the clear action appears');
  assert.equal(container.querySelector('#settings-search').focused, false, 'filtering does not steal focus');
});

test('settings search: a term nothing matches hides every panel and says so', () => {
  const { container, calls } = render();
  const input = container.querySelector('#settings-search');
  input.value = 'không-có-thật';
  input.dispatch('input', { target: input });
  const visible = container.querySelectorAll('[data-settings-section]')
    .filter(section => section.hidden === false);
  assert.equal(visible.length, 0, 'nothing matches, so nothing is shown');
  assert.equal(container.querySelector('#settings-search-empty').hidden, false, 'the empty state appears');
  assert.equal(container.querySelector('#settings-search-empty').textContent, 'Không có cài đặt nào khớp.',
    'in the learner\'s language');
  assert.equal(callsNamed(calls, 'rerenderKeepingFocus').length, 0,
    'filtering is done in place: a re-render would drop the keystroke the learner is typing');
});

test('settings search: clearing restores every panel, announces it and keeps focus in the box', () => {
  const { container } = render();
  const input = container.querySelector('#settings-search');
  input.value = 'chẩn đoán';
  input.dispatch('input', { target: input });
  container.querySelector('#settings-search-clear').click();
  const hidden = container.querySelectorAll('[data-settings-section]')
    .filter(section => section.hidden !== false);
  assert.equal(hidden.length, 0, 'every panel is back');
  assert.equal(input.value, '', 'the query is gone');
  assert.equal(container.querySelector('#settings-search-status').textContent, 'Đã hiện toàn bộ cài đặt.',
    'the live region says the panels came back, which nothing visible would otherwise tell a screen-reader user');
  assert.equal(input.focused, true, 'focus stays in the box so the next keystroke lands');
  assert.equal(container.querySelector('#settings-search-clear').hidden, true, 'there is nothing left to clear');
});

test('settings search: the English interface translates the box, the count and the empty state', () => {
  const { container } = render({ state: { language: 'en' } });
  const input = container.querySelector('#settings-search');
  assert.equal(input.attrs.placeholder, 'Search settings…', 'the placeholder is translated');
  input.value = 'chẩn đoán';
  input.dispatch('input', { target: input });
  assert.equal(container.querySelector('#settings-search-status').textContent, 'Matched 1 setting.',
    'the count is a translated sentence, not an English number glued onto a Vietnamese one');
  input.value = 'không-có-thật';
  input.dispatch('input', { target: input });
  assert.equal(container.querySelector('#settings-search-empty').textContent, 'No setting matches.',
    'and so is the empty state');
});
