// Word detail screen (src/app/app/word-detail-view.js), flow 7 of v1.1.0.
//
// The screen renders one vocabulary record: its senses, example, word family, notes and — the
// part that needs the most care — the sources the record cites. The tests drive it through the
// same style of fake DOM the other view suites use and check what a learner sees and can do:
//   * the record's own fields, in the order the screen presents them;
//   * failure closed on an id that is not in the vocabulary;
//   * `safeHttpUrl` as the only path from record data to an href;
//   * the favourite, the back control and the speech binding, each through its own action.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createWordDetailView, safeHttpUrl } = await import(url('app/word-detail-view.js'));

// ---------------------------------------------------------------------------------------------------------------
// Fake DOM. Only elements with an id or a data- hook become nodes (that is every hook this view
// binds to), and selectors are the three forms the view actually uses.
const ENTITY = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, match => ENTITY[match]);

function attrsOf(tagText) {
  const attrs = {};
  for (const m of tagText.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = decode(m[2]);
  const bare = tagText.replace(/="[^"]*"/g, '');
  for (const name of ['checked', 'selected', 'disabled', 'hidden']) {
    if (new RegExp(`\\s${name}(\\s|/|$)`).test(bare)) attrs[name] = true;
  }
  return attrs;
}

function makeEl(tag, attrs) {
  const el = {
    tag,
    id: attrs.id || '',
    attrs,
    dataset: {},
    listeners: {},
    children: [],
    disabled: attrs.disabled === true,
    hidden: attrs.hidden === true,
    focused: false,
    value: attrs.value ?? '',
    _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(html) { this._html = String(html); this.children = parseTree(this._html); },
    get textContent() { return this._html.replace(/<[^>]*>/g, ''); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    dispatch(type, extra = {}) {
      for (const fn of this.listeners[type] || []) fn({ type, target: this, currentTarget: this, preventDefault() {}, ...extra });
    },
    click() { this.dispatch('click'); },
    focus() { this.focused = true; },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    querySelectorAll(selector) { return this.children.filter(el => matches(el, selector)); },
    closest(selector) { return matches(this, selector) ? this : null; }
  };
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith('data-')) el.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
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
    const attrs = attrsOf(m[3]);
    const keep = attrs.id !== undefined || Object.keys(attrs).some(k => k.startsWith('data-')) || m[2] === 'input';
    if (!keep) continue;
    const el = makeEl(m[2], attrs);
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
  const tagAttr = selector.match(/^(\w+)\[([\w-]+)(?:="([^"]*)")?\]$/);
  if (tagAttr) {
    if (el.tag !== tagAttr[1]) return false;
    const value = el.attrs[tagAttr[2]];
    if (value === undefined) return false;
    return tagAttr[3] === undefined || value === tagAttr[3];
  }
  throw new Error(`unsupported selector in test fake: ${selector}`);
}

const makeRoot = () => makeEl('main', { id: 'content' });

// ---------------------------------------------------------------------------------------------------------------
// Fixtures.
const HOSTILE = '<img id="pwn" src=x onerror=alert(1)>';
const VOCABULARY = [
  {
    id: '1',
    word: 'adversity',
    pos: 'n',
    meaning: 'nghịch cảnh',
    tags: ['family:merged', 'family-head:298', 'exam'],
    senses: [
      { meaning: 'nghịch cảnh', cefr: 'B2' },
      { meaning: 'trở ngại', cefr: 'C1' }
    ],
    examples: [{ en: 'He endured great adversity.', vi: 'Anh ấy chịu đựng nghịch cảnh lớn.' }],
    wordFamily: 'Cùng gốc: adversarial (adj)',
    notes: 'Ghi chú biên tập.',
    register: 'trang trọng',
    sources: [
      { ref: 'learner-list', supports: 'headword and gloss' },
      { ref: 'cambridge', supports: 'spelling and part of speech', locator: 'entry:adversity', url: 'https://dictionary.cambridge.org/dictionary/english/adversity' },
      { ref: 'hostile', supports: 'nothing at all', url: 'javascript:alert(1)' }
    ]
  },
  { id: '2', word: 'brief', pos: 'adj', meaning: 'ngắn gọn', tags: [], senses: [], examples: [], sources: [] },
  { id: '3', word: 'unsourced', pos: 'n', meaning: '', tags: [], senses: [], examples: [], sources: [] },
  { id: '9', word: HOSTILE, pos: 'n', meaning: '<script>alert(1)</script>', tags: [], senses: [], examples: [], sources: [] }
];

function world(overrides = {}) {
  const state = {
    progress: { 1: { state: 'weak' } },
    favorites: new Set(),
    prefs: {},
    language: 'vi',
    presentation: { meanings: 'show', interface: 'classic' },
    ...overrides
  };
  const archivedIds = new Set(overrides.archivedIds || []);
  const calls = { telemetry: [], toggles: [], backs: [], binds: [] };
  const actions = {
    recordTelemetry: (...args) => calls.telemetry.push(args),
    toggleFavorite: id => {
      calls.toggles.push(id);
      if (state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
    },
    bindSpeech: (container, resolve) => { calls.binds.push(container); calls.resolve = resolve; },
    backToSearch: () => calls.backs.push('search')
  };
  const view = createWordDetailView({
    live: state,
    data: { vocabulary: VOCABULARY, archivedIds },
    actions
  });
  const container = makeRoot();
  return { view, container, state, calls, archivedIds, render: id => view.renderWordDetail(container, id) };
}

const html = c => c.innerHTML;

// ---------------------------------------------------------------------------------------------------------------
test('the screen renders the record: headword, part of speech, CEFR, senses, example, family and notes', () => {
  const w = world();
  w.render('1');
  const out = html(w.container);
  assert.match(out, /<h1 id="word-detail-title">adversity<\/h1>/, 'the headword is the page title');
  assert.match(out, /<span class="vocab-pos">n<\/span>/, 'the part of speech is shown');
  assert.match(out, /B2/, 'the first sense carries its CEFR level');
  assert.match(out, /trở ngại/, 'every sense of a multi-sense headword is listed');
  assert.match(out, /He endured great adversity\./, 'the English example is shown');
  assert.match(out, /Anh ấy chịu đựng nghịch cảnh lớn\./, 'and its Vietnamese counterpart');
  assert.match(out, /Cùng gốc: adversarial \(adj\)/, 'the word family is shown');
  assert.match(out, /Ghi chú biên tập\./, 'the editorial note is shown');
  assert.match(out, /Thanh nghiêng: trang trọng/, 'the register is shown as an editorial field');
  assert.ok(!out.includes('family:merged') && !out.includes('family-head:298'),
    'structural tags are filtered out: they describe how the record was built, not the word');
  assert.equal(w.calls.telemetry[0][0], 'word-detail-open', 'opening the screen is recorded like every other view');
});

test('the structural tags are hidden but the learner-chosen ones are shown', () => {
  const w = world();
  w.render('1');
  const out = html(w.container);
  assert.ok(!out.includes('family:merged') && !out.includes('family-head:298'), 'internal construction tags stay out of the tag row');
  assert.match(out, /word-tag">exam</, 'a real tag the learner can read is shown');
});

test('an id that is not in the vocabulary fails closed with a way back', () => {
  const w = world();
  w.render('no-such-id');
  const out = html(w.container);
  assert.match(out, /Không tìm thấy từ này/, 'the learner is told plainly that the word is not there');
  assert.match(out, /data-back="search"/, 'and given the control to get back');
  assert.ok(!out.includes('<h1 id="word-detail-title">'), 'nothing of a record is rendered, because there is no record');
  w.container.querySelector('[data-back]').dispatch('click');
  assert.deepEqual(w.calls.backs, ['search'], 'the back control goes back to the list');
});

test('a hostile record renders as text, never as markup', () => {
  const w = world();
  w.render('9');
  const out = html(w.container);
  assert.ok(!out.includes('<img id="pwn"'), 'the hostile headword is escaped, not parsed');
  assert.ok(!out.includes('<script>'), 'and so is the hostile meaning');
  assert.match(out, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/, 'the learner still sees the characters that were stored');
});

test('safeHttpUrl accepts only parseable http(s) URLs', () => {
  assert.equal(safeHttpUrl('https://example.org/a?b=1'), 'https://example.org/a?b=1');
  assert.equal(safeHttpUrl('http://example.org'), 'http://example.org/');
  assert.equal(safeHttpUrl('javascript:alert(1)'), null, 'a script scheme is never a link');
  assert.equal(safeHttpUrl('data:text/html,<script>'), null, 'nor a data URL');
  assert.equal(safeHttpUrl('JaVaScRiPt:alert(1)'), null, 'and case does not smuggle it through');
  assert.equal(safeHttpUrl('//example.org'), null, 'a protocol-relative URL has no scheme to verify');
  assert.equal(safeHttpUrl(''), null);
  assert.equal(safeHttpUrl(null), null);
  assert.equal(safeHttpUrl('https://exa mple.org'), null, 'an unparseable URL is dropped rather than passed through');
});

test('a source URL becomes a link only when it is safe; anything else prints as text', () => {
  const w = world();
  w.render('1');
  const out = html(w.container);
  assert.match(out, /<a href="https:\/\/dictionary\.cambridge\.org\/dictionary\/english\/adversity" target="_blank" rel="noopener noreferrer">cambridge<\/a>/,
    'the safe source is a new-tab link with noopener');
  assert.ok(!out.includes('href="javascript:'), 'the hostile source never becomes an href');
  assert.match(out, /<b>hostile<\/b>/, 'it is still shown, as the plain reference it is');
  assert.match(out, /learner-list<\/b>/, 'a source with no URL prints as a reference too');
});

test('hiding meanings hides the senses instead of rendering an empty list', () => {
  const w = world({ presentation: { meanings: 'hide', interface: 'classic' } });
  w.render('1');
  const out = html(w.container);
  assert.ok(!out.includes('word-senses'), 'no sense list is drawn');
  assert.match(out, /Nghĩa đang bị ẩn theo cài đặt hiển thị\./, 'the screen says why, rather than showing a blank panel');
});

test('a record with nothing in a section says so rather than rendering an empty panel', () => {
  const w = world();
  w.render('2');
  const out = html(w.container);
  assert.match(out, /Chưa có ví dụ cho từ này\./, 'no example');
  assert.match(out, /Không có họ từ ghi nhận\./, 'no word family');
  assert.match(out, /Không có ghi chú\./, 'no note');
  assert.match(out, /Không có nguồn tham khảo\./, 'no source');
  // `entrySenses` always synthesises one sense from the record's own gloss, so an empty
  // `senses` array is not "no meaning" — it is the legacy single-sense record, and it renders.
  assert.match(out, /word-sense"><span class="vocab-meaning">ngắn gọn</, 'the record gloss is still shown as its one sense');
  assert.ok(!out.includes('Bản ghi này chưa có nghĩa'), 'which is not the same as having no meaning at all');
});

test('a record with no gloss at all says so instead of drawing an empty sense', () => {
  const w = world();
  w.render('3');
  const out = html(w.container);
  assert.match(out, /Bản ghi này chưa có nghĩa\./, 'no gloss, no invented gloss — the screen says the record has none');
  assert.ok(!out.includes('word-senses'), 'and no sense list is drawn');
});

test('the favourite button writes through the same action as the list and redraws its own state', () => {
  const w = world();
  w.render('1');
  const button = w.container.querySelector('[data-fav]');
  assert.equal(button.dataset.fav, '1', 'it targets this record');
  assert.equal(button.attrs['aria-pressed'], 'false', 'the word is not starred yet');
  button.dispatch('click');
  assert.deepEqual(w.calls.toggles, ['1'], 'one write, through the validating action');
  assert.equal(w.state.favorites.has('1'), true, 'the live set changed');
  assert.equal(w.container.querySelector('[data-fav]').attrs['aria-pressed'], 'true',
    'the screen redraws so the button tells the truth afterwards');
});

test('an archived word is labelled as archived, and an in-deck word by its study state', () => {
  const w = world({ archivedIds: ['2'] });
  w.render('2');
  assert.match(html(w.container), /state-pill state-archived">Lưu trữ</, 'outside the study pool, and says so');
  w.render('1');
  assert.match(html(w.container), /state-pill state-weak">/, 'inside the pool, the study state is what matters');
});

test('speech is bound only when the learner turned pronunciation on', () => {
  const quiet = world({ prefs: {} });
  quiet.render('1');
  assert.equal(quiet.calls.binds.length, 0, 'a learner who never enabled speech pays nothing per open');
  // T-08: a control that cannot be used is not drawn at all while pronunciation is off.
  assert.doesNotMatch(html(quiet.container), /data-speak="word"/, 'no speak control is drawn while pronunciation is off');

  const loud = world({ prefs: { speech: true } });
  loud.render('1');
  assert.equal(loud.calls.binds.length, 1, 'the binding happens when the preference is on');
  const button = loud.container.querySelector('[data-speak]');
  assert.equal(button.dataset.speakText, 'adversity', 'the resolver reads the word from the button');
});
