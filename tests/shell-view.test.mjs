// Shell view (src/app/app/shell-view.js), extracted from createApp.
//
// renderShellView builds the top bar, the navigation, the support sidebar and the footer,
// writes them into the app root, and binds their controls. These tests drive it with a
// small fake root that parses the markup it writes, so the selectors, ids, aria attributes
// and data-* hooks are checked as the app's contract, and every binding is exercised by a
// click. The tests pin:
//   * the markup: landmarks, the nav entries and their order, active state, counts,
//     the top-bar theme and interface controls, the progress and exam panels;
//   * the bindings: each control calls its callback with the right argument, the brand
//     link prevents its default, and the export receives the click event;
//   * the binding order: navigation, brand, theme, export, the view (renderView), then the
//     presentation controls (which also live inside the view);
//   * the shared helpers that Settings and the dashboard use (interfaceSwitchMarkup, miniStat);
//   * source guards: createApp keeps the order applyTheme -> applyInterface -> studyStats
//     before the shell is rendered, and only shell-view.js assigns the shell markup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const { renderShellView, interfaceSwitchMarkup, miniStat } =
  await import(pathToFileURL(path.join(APP, 'app', 'shell-view.js')).href);
const { formatCount } = await import(pathToFileURL(path.join(APP, 'i18n', 'english-ui.js')).href);
const { iconMarkup } = await import(pathToFileURL(path.join(APP, 'ui', 'icons.js')).href);

// ------------------------------------------------------------------ fake DOM

// Parses start tags with double-quoted or bare attributes. The shell markup uses no
// attribute values that contain '>', so a tag regex is enough for these selectors.
const TAG = /<([a-zA-Z][\w-]*)((?:\s+[^\s=>\/"']+(?:="[^"]*")?)*)\s*\/?>/g;
const ATTR = /([^\s=>\/"']+)(?:="([^"]*)")?/g;

function parseElements(html, log) {
  const elements = [];
  for (const match of html.matchAll(TAG)) {
    const attrs = new Map();
    for (const a of match[2].matchAll(ATTR)) attrs.set(a[1], a[2] ?? '');
    const dataset = {};
    for (const [key, value] of attrs) {
      if (key.startsWith('data-')) dataset[key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    }
    elements.push(makeElement(match[1], attrs, dataset, log));
  }
  return elements;
}

function makeElement(tag, attrs, dataset, log) {
  const listeners = [];
  return {
    tag,
    attrs,
    dataset,
    listeners,
    get id() { return attrs.get('id') ?? ''; },
    addEventListener(type, fn) {
      listeners.push({ type, fn });
      log.push(labelOf(this));
    },
    click(event = {}) { for (const l of listeners) if (l.type === 'click') l.fn(event); }
  };
}

function labelOf(el) {
  if (el.attrs.has('data-view')) return 'view';
  if (el.id === 'brand-link') return 'brand';
  if (el.id === 'theme-button') return 'theme';
  if (el.id === 'export-top') return 'export';
  if (el.attrs.has('data-interface')) return 'interface';
  if (el.attrs.has('data-meanings')) return 'meanings';
  return el.tag;
}

function matches(el, selector) {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  const m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(selector);
  if (m) return m[2] === undefined ? el.attrs.has(m[1]) : el.attrs.get(m[1]) === m[2];
  throw new Error(`unsupported selector in test: ${selector}`);
}

function fakeRoot(log) {
  const root = {
    html: '',
    elements: [],
    set innerHTML(value) { this.html = value; this.elements = parseElements(value, log); },
    get innerHTML() { return this.html; },
    // Stands in for the view that renderView writes into #content.
    appendView(markup) { this.elements.push(...parseElements(markup, log)); },
    querySelectorAll(selector) { return this.elements.filter(el => matches(el, selector)); },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  };
  return root;
}

// ------------------------------------------------------------------ fixtures

function model(overrides = {}) {
  const log = [];
  const calls = [];
  const root = fakeRoot(log);
  const spy = name => (...args) => { calls.push([name, ...args]); };
  const data = {
    root,
    view: 'learn',
    prefs: { darkMode: false },
    streak: { current: 5 },
    presentation: { interface: 'classic', meanings: 'show' },
    stats: { due: 12, total: 3020, mastered: 40, weak: 7, accuracy: 83 },
    deckSize: 3020,
    renderView: () => { calls.push(['renderView']); log.push('render'); },
    handlers: {
      onNavigate: spy('navigate'),
      onHome: spy('home'),
      onToggleTheme: spy('toggleTheme'),
      onExport: spy('export'),
      onInterface: spy('interface'),
      onMeanings: spy('meanings')
    },
    ...overrides
  };
  return { data, root, log, calls };
}

// ------------------------------------------------------------------ markup

test('renders the landmarks: header, navigation, main content, support aside, footer and confetti layer', () => {
  const { data, root } = model();
  renderShellView(data);
  const html = root.innerHTML;
  assert.match(html, /<header class="topbar">/);
  assert.match(html, /<nav class="nav" aria-label="Điều hướng chính">/);
  assert.match(html, /<main class="content" id="content" tabindex="-1"><\/main>/);
  assert.match(html, /<footer class="footer">Ứng dụng chạy từ một tệp HTML độc lập/);
  assert.match(html, /<div id="confetti-layer" class="confetti-host" aria-hidden="true"><\/div>/);
});

test('keeps the selectors the app and its tests use: brand, theme, export, and the six navigation buttons in order', () => {
  const { data, root } = model();
  renderShellView(data);
  assert.equal(root.querySelector('#brand-link').attrs.get('href'), '#learn');
  assert.ok(root.querySelector('#theme-button'));
  assert.ok(root.querySelector('#export-top'));
  const views = root.querySelectorAll('[data-view]').map(el => el.dataset.view);
  assert.deepEqual(views, ['learn', 'dashboard', 'search', 'phrases', 'exams', 'settings']);
});

test('marks only the current view as the active page, and maps exam and phrase sub-views to their tab', () => {
  for (const [view, active] of [['learn', 'learn'], ['dashboard', 'dashboard'], ['exam-practice', 'exams'], ['phrase-practice', 'phrases']]) {
    const { data, root } = model({ view });
    renderShellView(data);
    const current = root.querySelectorAll('[data-view]').filter(el => el.attrs.has('aria-current'));
    assert.deepEqual(current.map(el => el.dataset.view), [active], `view ${view}`);
    assert.equal(current[0].attrs.get('aria-current'), 'page');
    assert.match(current[0].attrs.get('class'), /\bactive\b/, `view ${view} button is styled active`);
  }
});

test('shows the due count on Học and the streak in the top bar', () => {
  const { data, root } = model({ streak: { current: 5 }, stats: { due: 12, total: 1, mastered: 0, weak: 0, accuracy: 0 } });
  renderShellView(data);
  const learn = root.querySelectorAll('[data-view]')[0];
  assert.match(root.innerHTML, /<span class="nav-count">12<\/span>/);
  assert.ok(learn.attrs.get('class').includes('nav-button'));
  assert.match(root.innerHTML, /<span>12 đến hạn<\/span>/);
  assert.match(root.innerHTML, /<span>5 ngày liên tiếp<\/span>/);
});

test('the deck size is formatted with the app formatter and shown in the brand line', () => {
  const { data, root } = model({ deckSize: 3020 });
  renderShellView(data);
  assert.ok(root.innerHTML.includes(`Flashcard · ${formatCount(3020)} từ trọng tâm`));
  assert.equal(formatCount(3020), '3.020');
});

test('the progress panel shows the four counts on a study view', () => {
  const { data, root } = model({ view: 'learn', stats: { due: 1, total: 3020, mastered: 40, weak: 7, accuracy: 83 } });
  renderShellView(data);
  const html = root.innerHTML;
  assert.match(html, /aria-label="Tiến độ và phím tắt"/);
  assert.ok(html.includes(miniStat(3020, 'Tổng')));
  assert.ok(html.includes(miniStat(40, 'Thành thạo')));
  assert.ok(html.includes(miniStat(7, 'Từ yếu')));
  assert.ok(html.includes(miniStat('83%', 'Chính xác')));
  assert.match(html, /<kbd>Enter<\/kbd>/);
});

test('the exam view replaces the progress panel with the archive scope panel', () => {
  const { data, root } = model({ view: 'exams' });
  renderShellView(data);
  const html = root.innerHTML;
  assert.match(html, /aria-label="Thông tin kho đề"/);
  assert.match(html, /<h2 class="panel-heading">Phạm vi kho đề<\/h2>/);
  assert.match(html, /<b>106 bản chép<\/b>/);
  assert.doesNotMatch(html, /class="mini-stats"/, 'the progress figures are not shown in the archive');
});

test('the theme button describes the switch to make: a light label in dark mode, a dark label in light mode', () => {
  const dark = model({ prefs: { darkMode: true } });
  renderShellView(dark.data);
  const darkButton = dark.root.querySelector('#theme-button');
  assert.equal(darkButton.attrs.get('aria-label'), 'Dùng giao diện sáng');
  assert.equal(darkButton.attrs.get('aria-pressed'), 'true');
  assert.ok(dark.root.innerHTML.includes(iconMarkup('sun')));

  const light = model({ prefs: { darkMode: false } });
  renderShellView(light.data);
  const lightButton = light.root.querySelector('#theme-button');
  assert.equal(lightButton.attrs.get('aria-label'), 'Bật giao diện tối');
  assert.equal(lightButton.attrs.get('aria-pressed'), 'false');
  assert.ok(light.root.innerHTML.includes(iconMarkup('moon')));
});

test('the Classic / Modern switch marks the active mode with is-on and aria-pressed', () => {
  for (const [mode, on, off] of [['classic', 'interface-classic', 'interface-modern'], ['modern', 'interface-modern', 'interface-classic']]) {
    const { data, root } = model({ presentation: { interface: mode, meanings: 'show' } });
    renderShellView(data);
    const onButton = root.querySelector(`#${on}`);
    const offButton = root.querySelector(`#${off}`);
    assert.ok(onButton.attrs.get('class').includes('is-on'), `${mode}: active option is on`);
    assert.equal(onButton.attrs.get('aria-pressed'), 'true');
    assert.ok(!offButton.attrs.get('class').includes('is-on'), `${mode}: other option is off`);
    assert.equal(offButton.attrs.get('aria-pressed'), 'false');
    assert.equal(onButton.dataset.interface, mode);
  }
});

// ------------------------------------------------------------------ bindings

test('each shell control calls its callback with the right argument', () => {
  const { data, root, calls } = model();
  renderShellView(data);
  root.querySelector('[data-view="dashboard"]').click();
  root.querySelector('#theme-button').click();
  const event = { preventDefault: () => { calls.push(['preventDefault']); } };
  root.querySelector('#brand-link').click(event);
  const exportEvent = { type: 'click' };
  root.querySelector('#export-top').click(exportEvent);
  assert.deepEqual(calls.filter(c => c[0] !== 'renderView'), [
    ['navigate', 'dashboard'],
    ['toggleTheme'],
    ['preventDefault'],
    ['home'],
    ['export', exportEvent]
  ]);
});

test('the brand link prevents the browser default before going home', () => {
  const { data, root, calls } = model();
  renderShellView(data);
  let prevented = false;
  root.querySelector('#brand-link').click({ preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(calls.filter(c => c[0] === 'home'), [['home']]);
});

test('a control inside the view (interface and meanings) is bound after the view is rendered', () => {
  const { data, root, calls } = model({
    renderView: () => {
      calls.push(['renderView']);
      root.appendView('<div><button data-meanings="hide" id="meaning-hide">x</button><button data-interface="modern" id="view-modern">y</button></div>');
    }
  });
  renderShellView(data);
  root.querySelector('#meaning-hide').click();
  root.querySelector('#view-modern').click();
  root.querySelector('#interface-classic').click();
  assert.deepEqual(calls.filter(c => c[0] === 'meanings' || c[0] === 'interface'), [
    ['meanings', 'hide'],
    ['interface', 'modern'],
    ['interface', 'classic']
  ]);
});

test('bindings run in the order createApp used: navigation, brand, theme, export, the view, then presentation controls', () => {
  const { data, root, log } = model({
    renderView: () => {
      log.push('render');
      root.appendView('<button data-meanings="show">m</button>');
    }
  });
  renderShellView(data);
  assert.deepEqual(log, [
    'view', 'view', 'view', 'view', 'view', 'view',
    'brand', 'theme', 'export',
    'render',
    'interface', 'interface',
    'meanings'
  ]);
});

test('each render replaces the markup and binds a single listener per control', () => {
  const { data, root } = model();
  renderShellView(data);
  const first = root.querySelector('#theme-button');
  renderShellView(data);
  const second = root.querySelector('#theme-button');
  assert.notEqual(first, second, 'the controls are new after a render');
  assert.equal(second.listeners.length, 1);
  assert.equal(root.querySelectorAll('[data-view]')[0].listeners.length, 1);
});

// ------------------------------------------------------------------ shared helpers

test('interfaceSwitchMarkup keeps the Settings variant: the given id prefix and class name', () => {
  const html = interfaceSwitchMarkup('modern', 'setting-interface', 'ui-switch ui-switch--settings');
  assert.match(html, /^<div class="ui-switch ui-switch--settings" role="group" aria-label="Giao diện Classic hoặc Modern">/);
  assert.match(html, /id="setting-interface-modern" data-interface="modern" aria-pressed="true"/);
  assert.match(html, /id="setting-interface-classic" data-interface="classic" aria-pressed="false"/);
});

test('miniStat keeps its markup for the dashboard', () => {
  assert.equal(miniStat(3, 'Tổng'), '<div class="mini-stat"><strong>3</strong><span>Tổng</span></div>');
});

// ------------------------------------------------------------------ source guards

const mainSource = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');
const shellSource = fs.readFileSync(path.join(APP, 'app', 'shell-view.js'), 'utf8');

test('createApp renders the shell after applyTheme, applyInterface and studyStats, and no longer defines the helpers', () => {
  const start = mainSource.indexOf('  function renderShell() {');
  const end = mainSource.indexOf('\n  }\n', start);
  const body = mainSource.slice(start, end);
  // One pool walk feeds both the stats and the deck size, so a redraw cannot scan the pool twice
  // for the same answer (tests/cefr-deck-memo.test.mjs pins the shape).
  const order = ['applyTheme();', 'applyInterface();', 'const poolIds = studyPoolIds();',
    'const currentStats = poolStats(poolIds);', 'renderShellView({'];
  let at = -1;
  for (const needle of order) {
    const next = body.indexOf(needle);
    assert.ok(next > at, `${needle} must come after the previous step`);
    at = next;
  }
  assert.doesNotMatch(mainSource, /^\s+function (navButton|miniStat|interfaceSwitchMarkup)\(/m);
  assert.match(body, /deckSize: poolIds\.size,/, 'the header deck size reuses the same pool walk');
});

test('only shell-view.js assigns the shell markup, and the shell handlers reach createApp through callbacks', () => {
  assert.equal((shellSource.match(/root\.innerHTML = `/g) || []).length, 1);
  assert.equal((mainSource.match(/root\.innerHTML = `\n\s+<header class="topbar">/g) || []).length, 0);
  // Navigating also stops any pronunciation in progress: speech belongs to the screen it was
  // heard on. The guard keeps the handler reaching createApp's own state directly, which is the
  // point of the assertion, and pins the cancel so it cannot be dropped by a future rewrite.
  assert.match(mainSource, /onNavigate: id => \{ speech\.cancel\(\); view = id; sessionSummary = null; renderShell\(\); \}/);
  assert.match(mainSource, /onHome: \(\) => \{ speech\.cancel\(\); view = 'learn'; sessionSummary = null; renderShell\(\); \}/);
  assert.match(mainSource, /onInterface: mode => setInterface\(mode\)/);
  assert.match(mainSource, /onMeanings: mode => setMeanings\(mode\)/);
});
