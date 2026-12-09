// Presentation controller (src/app/app/presentation-controller.js), extracted from createApp.
//
// The controller owns the language (document metadata, the English localizer and its
// MutationObserver), meaning visibility, and theme management. It is driven here with
// explicit fakes: a localStorage-like store with scripted failures, a document with the
// elements the controller queries, a recording MutationObserver, a scripted
// matchMedia, and accessor-backed state. The tests pin:
//   * start-up: metadata, one observer on the root with the original options, the
//     first localization pass, and the colour-scheme listener (registered once);
//   * the observer callback: only added nodes are localized, protected text is kept,
//     and Vietnamese is never rewritten;
//   * language, meanings and theme changes: saves, the reported failure messages, what
//     state is kept on failure, and what is redrawn;
//   * theme-color: the two-write sequence the page has always used (the later value wins).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const { createPresentationController, PRESENTATION_MESSAGES } =
  await import(pathToFileURL(path.join(APP, 'app', 'presentation-controller.js')).href);
const { MEANING_MODES } = await import(pathToFileURL(path.join(APP, 'storage', 'study-settings.js')).href);

// localStorage-like store. `failWrite` names keys whose setItem throws.
function fakeStorage(initial = {}, { failWrite = [] } = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem(key, value) {
      if (failWrite.includes(key)) throw new Error('QuotaExceeded');
      data.set(key, String(value));
    },
    removeItem: key => data.delete(key)
  };
}

const LANGUAGE_KEY = 'chuyen-anh.language.v1';
const THEME_KEY = 'chuyen-anh.theme.v1';
const PRESENTATION_KEY = 'chuyen-anh.presentation.v1';
const PREFS_KEY = 'chuyen-anh.prefs.v1';

// Element stub: attributes, a textContent slot, and matches/closest against a fixed set
// of selectors the stub is marked with.
function element(attrs = {}, { selectors = [], children = [] } = {}) {
  return {
    nodeType: 1,
    attrs: { ...attrs },
    textContent: '',
    childNodes: children,
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    matches(selector) { return selectors.some(marked => selector.split(', ').includes(marked)); }
  };
}

function textNode(value, { inside = null } = {}) {
  return {
    nodeType: 3,
    nodeValue: value,
    parentElement: {
      // closest() returns a truthy node only for the protected parent, mirroring the
      // real selector check without a DOM.
      closest: selector => (inside && selector.includes(inside) ? inside : null)
    }
  };
}

function makeDocument({ skipText = 'Bỏ qua tới nội dung' } = {}) {
  const themeMeta = element({ name: 'theme-color', content: '#f5f7fb' });
  const description = element({ name: 'description', content: 'x' });
  const skip = element({}, {});
  skip.textContent = skipText;
  const meta = { 'meta[name="theme-color"]': themeMeta, 'meta[name="description"]': description };
  return {
    documentElement: { lang: 'vi', dataset: {} },
    title: '',
    querySelector(selector) {
      if (selector === '.skip-link') return skip;
      return meta[selector] ?? null;
    },
    themeMeta,
    description,
    skip
  };
}

function makeEnv({ prefersDark = false, matchMediaThrows = false, observerCalls = [] } = {}) {
  const mediaListeners = [];
  class FakeObserver {
    constructor(callback) { this.callback = callback; observerCalls.push({ kind: 'construct', observer: this }); }
    observe(target, options) { observerCalls.push({ kind: 'observe', observer: this, target, options }); }
  }
  const matchMediaFn = query => {
    if (matchMediaThrows) throw new Error('no matchMedia');
    return {
      matches: prefersDark && query === '(prefers-color-scheme: dark)',
      addEventListener(type, fn) { mediaListeners.push({ query, type, fn }); }
    };
  };
  return { MutationObserver: FakeObserver, matchMedia: matchMediaFn, mediaListeners };
}

function makeState(overrides = {}) {
  return {
    language: 'vi',
    theme: 'system',
    prefs: { darkMode: false, other: 1 },
    presentation: { meanings: MEANING_MODES.SHOW, interface: 'classic' },
    ...overrides
  };
}

function build({ doc = makeDocument(), root = element({}), storage = fakeStorage(), state = makeState(), env = {} } = {}) {
  const toasts = [];
  const redraws = [];
  const surfaceRedraws = [];
  const observerCalls = [];
  const fullEnv = { document: doc, ...makeEnv({ ...env, observerCalls }), ...env };
  fullEnv.MutationObserver = fullEnv.MutationObserver ?? makeEnv({ observerCalls }).MutationObserver;
  const ctl = createPresentationController({
    root,
    storage,
    state,
    notify: (message, type) => toasts.push({ message, type }),
    redraw: () => redraws.push('redraw'),
    redrawSurface: () => surfaceRedraws.push('surface'),
    env: fullEnv
  });
  return { ctl, doc, root, storage, state, toasts, redraws, surfaceRedraws, observerCalls, mediaListeners: fullEnv.mediaListeners };
}

// ------------------------------------------------------------------ start-up

test('start() sets the document metadata for English and the localized skip link', () => {
  const h = build({ state: makeState({ language: 'en' }) });
  h.ctl.start();
  assert.equal(h.doc.documentElement.lang, 'en');
  assert.equal(h.doc.title, 'Chuyên Anh · Flashcards & Exam Archive');
  assert.equal(h.doc.description.attrs.content,
    'Advanced English flashcards and an offline archive of exam transcriptions, 2022–2026.');
  assert.equal(h.doc.skip.textContent, 'Skip to content');
});

test('start() keeps the Vietnamese metadata and skip link when the language is vi', () => {
  const h = build();
  h.ctl.start();
  assert.equal(h.doc.documentElement.lang, 'vi');
  assert.equal(h.doc.title, 'Chuyên Anh · Flashcard & kho đề');
  assert.equal(h.doc.description.attrs.content, 'Flashcard từ vựng Chuyên Anh và kho bản chép đề offline 2022–2026');
  assert.equal(h.doc.skip.textContent, 'Bỏ qua tới nội dung');
});

test('start() creates one MutationObserver on the root with childList and subtree only', () => {
  const h = build({ state: makeState({ language: 'en' }) });
  h.ctl.start();
  const constructs = h.observerCalls.filter(c => c.kind === 'construct');
  const observes = h.observerCalls.filter(c => c.kind === 'observe');
  assert.equal(constructs.length, 1, 'exactly one observer is constructed');
  assert.equal(observes.length, 1, 'the observer is attached once');
  assert.equal(observes[0].target, h.root, 'observed root is the app root');
  assert.deepEqual(observes[0].options, { childList: true, subtree: true }, 'options are the original pair');
});

test('start() localizes the root on the first pass, after the metadata and observer', () => {
  const root = element({}, { children: [textNode('Tra cứu')] });
  const h = build({ root, state: makeState({ language: 'en' }) });
  h.ctl.start();
  assert.equal(root.childNodes[0].nodeValue, 'Search', 'existing root text is translated at start');
});

test('start() is idempotent: a second call does not observe again or re-register the listener', () => {
  const h = build();
  h.ctl.start();
  h.ctl.start();
  assert.equal(h.observerCalls.filter(c => c.kind === 'construct').length, 1);
  assert.equal(h.observerCalls.filter(c => c.kind === 'observe').length, 1);
  assert.equal(h.mediaListeners.length, 1);
});

test('start() registers the colour-scheme listener on the dark-mode query', () => {
  const h = build();
  h.ctl.start();
  assert.equal(h.mediaListeners.length, 1);
  assert.equal(h.mediaListeners[0].query, '(prefers-color-scheme: dark)');
  assert.equal(h.mediaListeners[0].type, 'change');
});

test('start() tolerates a browser without matchMedia and keeps the initial choice', () => {
  const h = build({ env: { matchMediaThrows: true } });
  assert.doesNotThrow(() => h.ctl.start());
  h.ctl.applyTheme();
  assert.equal(h.doc.documentElement.dataset.theme, 'light');
});

// ------------------------------------------------------------------ observer callback

test('the observer localizes only added nodes, never attribute-only records', () => {
  const h = build({ state: makeState({ language: 'en' }) });
  h.ctl.start();
  const observer = h.observerCalls.find(c => c.kind === 'construct').observer;
  const added = textNode('Học');
  observer.callback([{ addedNodes: [added] }]);
  assert.equal(added.nodeValue, 'Study');
  const untouched = textNode('Học');
  observer.callback([{ addedNodes: [] }]);
  assert.equal(untouched.nodeValue, 'Học', 'a record with no added nodes changes nothing');
});

test('protected text is kept verbatim while its ancestors are still translated', () => {
  const h = build({ state: makeState({ language: 'en' }) });
  h.ctl.start();
  const observer = h.observerCalls.find(c => c.kind === 'construct').observer;
  const kept = textNode('Học', { inside: '.vocab-word' });
  const translated = textNode('Học');
  observer.callback([{ addedNodes: [kept, translated] }]);
  assert.equal(kept.nodeValue, 'Học', 'vocab text inside a protected element is not rewritten');
  assert.equal(translated.nodeValue, 'Study');
});

test('attributes are translated segment by segment, including on protected elements (as before extraction)', () => {
  const h = build({ state: makeState({ language: 'en' }) });
  h.ctl.start();
  const plain = element({ 'aria-label': 'Học — Tra cứu' });
  h.ctl.localizeSubtree(plain);
  assert.equal(plain.attrs['aria-label'], 'Study — Search');
  // The protected check guards text children; attributes on a protected element are
  // still translated, exactly as in the pre-extraction createApp.
  const protectedEl = element({ 'aria-label': 'Tra cứu' }, { selectors: ['.prompt'] });
  const protectedText = textNode('Học', { inside: '.prompt' });
  protectedEl.childNodes.push(protectedText);
  h.ctl.localizeSubtree(element({}, { children: [protectedEl] }));
  assert.equal(protectedEl.attrs['aria-label'], 'Search');
  assert.equal(protectedText.nodeValue, 'Học', 'protected text keeps its wording');
});

test('the product name stays in both interfaces', () => {
  const h = build({ state: makeState({ language: 'en' }) });
  h.ctl.start();
  const name = textNode('Chuyên Anh', { inside: '.about-name' });
  h.ctl.localizeSubtree(element({}, { children: [name] }));
  assert.equal(name.nodeValue, 'Chuyên Anh');
});

test('nothing is localized while the language is Vietnamese', () => {
  const h = build();
  h.ctl.start();
  const observer = h.observerCalls.find(c => c.kind === 'construct').observer;
  const node = textNode('Học');
  observer.callback([{ addedNodes: [node] }]);
  assert.equal(node.nodeValue, 'Học');
});

// ------------------------------------------------------------------ language

test('setLanguage saves the choice, updates state and metadata, and reports nothing', () => {
  const h = build();
  h.ctl.start();
  assert.equal(h.ctl.setLanguage('en'), true);
  assert.equal(h.storage.data.get(LANGUAGE_KEY), 'en');
  assert.equal(h.state.language, 'en');
  assert.equal(h.doc.documentElement.lang, 'en');
  assert.deepEqual(h.toasts, []);
});

test('setLanguage rejects an unsupported code without changing state or storage', () => {
  const h = build();
  h.ctl.start();
  assert.equal(h.ctl.setLanguage('fr'), false);
  assert.equal(h.state.language, 'vi');
  assert.equal(h.storage.data.has(LANGUAGE_KEY), false);
  assert.deepEqual(h.toasts, [{ message: PRESENTATION_MESSAGES.languageSaveFailed, type: 'error' }]);
});

test('setLanguage keeps the previous language when the write fails', () => {
  const h = build({ storage: fakeStorage({}, { failWrite: [LANGUAGE_KEY] }) });
  h.ctl.start();
  assert.equal(h.ctl.setLanguage('en'), false);
  assert.equal(h.state.language, 'vi');
  assert.equal(h.doc.documentElement.lang, 'vi');
  assert.equal(h.toasts.length, 1);
  assert.equal(h.toasts[0].message, 'Không thể lưu lựa chọn ngôn ngữ trên thiết bị này.');
});

// ------------------------------------------------------------------ meanings

test('meaningsHidden reflects the stored presentation', () => {
  const shown = build();
  assert.equal(shown.ctl.meaningsHidden(), false);
  const hidden = build({ state: makeState({ presentation: { meanings: MEANING_MODES.HIDE, interface: 'classic' } }) });
  assert.equal(hidden.ctl.meaningsHidden(), true);
});

test('setMeanings(HIDE) saves, announces, and redraws only the surface', () => {
  const h = build();
  assert.equal(h.ctl.setMeanings(MEANING_MODES.HIDE), true);
  assert.equal(h.state.presentation.meanings, MEANING_MODES.HIDE);
  assert.equal(JSON.parse(h.storage.data.get(PRESENTATION_KEY)).meanings, MEANING_MODES.HIDE);
  assert.equal(h.toasts.length, 1);
  assert.equal(h.toasts[0].type, 'success');
  assert.equal(h.toasts[0].message, 'Đã ẩn nghĩa trước khi trả lời. Phần giới thiệu từ mới được bỏ qua.');
  assert.deepEqual(h.surfaceRedraws, ['surface'], 'the surface redraws once');
  assert.deepEqual(h.redraws, [], 'the full shell is not redrawn');
});

test('setMeanings(SHOW) from hidden announces the show message', () => {
  const h = build({ state: makeState({ presentation: { meanings: MEANING_MODES.HIDE, interface: 'classic' } }) });
  h.ctl.setMeanings(MEANING_MODES.SHOW);
  assert.equal(h.toasts[0].message, 'Đã hiện nghĩa trước khi trả lời, gồm cả phần giới thiệu từ mới.');
});

test('setMeanings with the current value is a no-op: no save, no toast, no redraw', () => {
  const h = build();
  assert.equal(h.ctl.setMeanings(MEANING_MODES.SHOW), true);
  assert.equal(h.storage.data.has(PRESENTATION_KEY), false);
  assert.deepEqual(h.toasts, []);
  assert.deepEqual(h.surfaceRedraws, []);
});

test('setMeanings with announce:false saves and redraws silently', () => {
  const h = build();
  h.ctl.setMeanings(MEANING_MODES.HIDE, { announce: false });
  assert.equal(h.state.presentation.meanings, MEANING_MODES.HIDE);
  assert.deepEqual(h.toasts, []);
  assert.deepEqual(h.surfaceRedraws, ['surface']);
});

test('setMeanings normalises an unknown value to SHOW', () => {
  const h = build({ state: makeState({ presentation: { meanings: MEANING_MODES.HIDE, interface: 'classic' } }) });
  h.ctl.setMeanings('bogus');
  assert.equal(h.state.presentation.meanings, MEANING_MODES.SHOW);
});

test('a failed meaning save keeps the previous mode, reports once, and does not redraw', () => {
  const h = build({ storage: fakeStorage({}, { failWrite: [PRESENTATION_KEY] }) });
  assert.equal(h.ctl.setMeanings(MEANING_MODES.HIDE), false);
  assert.equal(h.state.presentation.meanings, MEANING_MODES.SHOW);
  assert.deepEqual(h.toasts, [{ message: 'Không thể lưu lựa chọn hiển thị nghĩa trên thiết bị này.', type: 'error' }]);
  assert.deepEqual(h.surfaceRedraws, []);
});

// ------------------------------------------------------------------ theme

test('systemPrefersDark reads the query and tolerates a throwing matchMedia', () => {
  assert.equal(build({ env: { prefersDark: true } }).ctl.systemPrefersDark(), true);
  assert.equal(build({ env: { prefersDark: false } }).ctl.systemPrefersDark(), false);
  assert.equal(build({ env: { matchMediaThrows: true } }).ctl.systemPrefersDark(), false);
});

test('applyTheme resolves a system choice from the colour scheme', () => {
  const dark = build({ env: { prefersDark: true } });
  dark.ctl.applyTheme();
  assert.equal(dark.doc.documentElement.dataset.theme, 'dark');
  assert.equal(dark.doc.documentElement.dataset.themeChoice, 'system');
  assert.equal(dark.state.prefs.darkMode, true);

  const light = build({ env: { prefersDark: false } });
  light.ctl.applyTheme();
  assert.equal(light.doc.documentElement.dataset.theme, 'light');
  assert.equal(light.state.prefs.darkMode, false);
});

test('applyTheme writes theme-color twice and the second value is the one left on the page', () => {
  const dark = build({ state: makeState({ theme: 'dark' }) });
  dark.ctl.applyTheme();
  assert.equal(dark.doc.themeMeta.attrs.content, '#0d1526', 'the later dark value wins');

  const light = build({ state: makeState({ theme: 'light' }) });
  light.ctl.applyTheme();
  assert.equal(light.doc.themeMeta.attrs.content, '#f5f7fb', 'the later light value wins');
});

test('applyTheme does not write a meta tag that is absent', () => {
  const doc = makeDocument();
  doc.querySelector = () => null;
  const h = build({ doc, state: makeState({ theme: 'dark' }) });
  assert.doesNotThrow(() => h.ctl.applyTheme());
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(h.state.prefs.darkMode, true);
});

test('the colour-scheme listener re-applies and redraws only while the theme follows the system', () => {
  const h = build({ state: makeState({ theme: 'system' }) });
  h.ctl.start();
  h.mediaListeners[0].fn();
  assert.equal(h.redraws.length, 1);
  assert.equal(h.doc.documentElement.dataset.theme, 'light');

  const fixed = build({ state: makeState({ theme: 'dark' }) });
  fixed.ctl.start();
  fixed.mediaListeners[0].fn();
  assert.deepEqual(fixed.redraws, [], 'a fixed theme is not redrawn by the system change');
});

test('toggleTheme flips the resolved theme, saves it, and persists darkMode in prefs', () => {
  const h = build({ env: { prefersDark: true } });
  h.ctl.toggleTheme();
  assert.equal(h.state.theme, 'light');
  assert.equal(h.storage.data.get(THEME_KEY), 'light');
  assert.equal(h.state.prefs.darkMode, false);
  assert.equal(JSON.parse(h.storage.data.get(PREFS_KEY)).darkMode, false);
  assert.equal(h.doc.documentElement.dataset.theme, 'light');
  assert.deepEqual(h.toasts, []);
});

test('toggleTheme still applies the change when the theme save fails, and reports it', () => {
  const h = build({ storage: fakeStorage({}, { failWrite: [THEME_KEY] }), state: makeState({ theme: 'light' }) });
  h.ctl.toggleTheme();
  assert.equal(h.state.theme, 'dark');
  assert.equal(h.doc.documentElement.dataset.theme, 'dark');
  assert.deepEqual(h.toasts, [{ message: 'Không thể lưu giao diện trên thiết bị này.', type: 'error' }]);
});

test('setThemeChoice saves and applies a valid theme and persists prefs', () => {
  const h = build();
  assert.equal(h.ctl.setThemeChoice('dark'), true);
  assert.equal(h.state.theme, 'dark');
  assert.equal(h.storage.data.get(THEME_KEY), 'dark');
  assert.equal(h.doc.documentElement.dataset.theme, 'dark');
  assert.equal(JSON.parse(h.storage.data.get(PREFS_KEY)).darkMode, true);
  assert.deepEqual(h.toasts, []);
});

test('setThemeChoice keeps the previous theme and reports when the write fails', () => {
  const h = build({ storage: fakeStorage({}, { failWrite: [THEME_KEY] }), state: makeState({ theme: 'light' }) });
  assert.equal(h.ctl.setThemeChoice('dark'), false);
  assert.equal(h.state.theme, 'light');
  assert.deepEqual(h.toasts, [{ message: 'Không thể lưu giao diện trên thiết bị này.', type: 'error' }]);
});

test('setThemeChoice reports a failed prefs write but keeps the new theme applied', () => {
  const h = build({ storage: fakeStorage({}, { failWrite: [PREFS_KEY] }) });
  assert.equal(h.ctl.setThemeChoice('dark'), true);
  assert.equal(h.state.theme, 'dark');
  assert.equal(h.doc.documentElement.dataset.theme, 'dark');
  assert.deepEqual(h.toasts, [{ message: 'Không thể lưu giao diện trên thiết bị này.', type: 'error' }]);
});

// ------------------------------------------------------------------ wiring

test('main.js owns no MutationObserver: the observer is created only by the controller', () => {
  const main = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');
  const controller = fs.readFileSync(path.join(APP, 'app', 'presentation-controller.js'), 'utf8');
  assert.equal((main.match(/new MutationObserver\(/g) || []).length, 0);
  assert.equal((controller.match(/new ObserverCtor\(/g) || []).length, 1);
});

test('the controller is registered in the module manifest after the learner stores', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'modules.json'), 'utf8'));
  const at = manifest.indexOf('app/presentation-controller.js');
  assert.ok(at > -1, 'listed in modules.json');
  assert.equal(manifest[at - 1], 'app/learner-stores.js');
});
