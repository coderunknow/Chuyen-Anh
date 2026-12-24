// Search rendering (src/app/app/search-view.js), extracted from createApp.
//
// The module owns the Tra cứu index cache and draws the lookup page. These tests give it real vocabulary rows
// and plain live state through `live`, the stable collections through `data`, and recording `actions`, then
// check the behaviour a learner sees:
//   * caching: the index is built once, the prewarm query reports it, live fields refresh per call, and a
//     favourite toggle keeps the same cached index;
//   * filtering: state, favourites, archived, part of speech, sort and the CEFR narrowing, with the expected
//     word order worked out by hand from the fixture (not copied from the code under test);
//   * paging: 50 rows per page, the page buttons, and a new query returning to page 1;
//   * keyboard and change handling: input and change events redraw, the clear button empties and focuses the
//     field;
//   * highlighting: matches are wrapped in <mark> with the same escaping as highlightMatch;
//   * hostile input and visibility: a query containing markup never becomes an element, and hidden meanings
//     remove the gloss column.
// A small fake DOM parses the markup for the ids and data- hooks the view binds to. It is deliberately narrow:
// it only models what renderSearch uses. The real-browser counterparts are tests/browser-learning.cjs and
// tests/browser-hostile-input.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createSearchView } = await import(url('app/search-view.js'));
const { highlightMatch } = await import(url('core/state-and-storage.js'));
const { CEFR_SELECTION_VERSION } = await import(url('domain/cefr.js'));

// ------------------------------------------------------- pronunciation ("hear the word")

test('pronunciation: the row button is absent while the switch is off', () => {
  const w = world();
  w.draw();
  w.field().value = 'abandon';
  w.field().dispatch('input');
  assert.equal(resultsHtml(w.container).includes('data-speak'), false,
    'a control that cannot make a sound must not be offered');
  assert.deepEqual(w.calls.binds.length, 0, 'nothing to bind, so the speech controller is not called');
});

test('pronunciation: each visible row gets a button that names the word it speaks', () => {
  const w = world({ prefs: { speech: true } });
  w.draw();
  w.calls.binds.length = 0;
  w.field().value = 'a';
  w.field().dispatch('input');
  const html = resultsHtml(w.container);
  const labels = [...html.matchAll(/data-speak-text="([^"]*)"[^>]*aria-label="([^"]*)"/g)].map(m => m[2]);
  assert.ok(labels.length >= 3, `rows carry labels, got ${labels.length}`);
  assert.ok(labels.some(label => label.startsWith('Nghe phát âm: ')), 'the label states what will be read out');
  assert.ok(html.includes('class="icon"'), 'the speaker icon is drawn from the shared icon set');
  assert.equal(w.calls.binds.length, 1, 'one draw of the results binds the speech controller once');
});

test('pronunciation: a hostile headword cannot escape the label or the speak payload', () => {
  const hostile = '<img id="speak-hostile" src=x onerror=alert(1)>';
  const w = world({ vocabulary: [ENTRY('9', hostile, 'noun', 'x', 'A1')], prefs: { speech: true } });
  w.draw();
  w.field().value = 'src';
  w.field().dispatch('input');
  const html = resultsHtml(w.container);
  assert.equal(html.includes('id="speak-hostile"'), false, 'the word is an attribute value, never markup');
  const button = html.match(/<button[^>]*data-speak-text="([^"]*)"[^>]*>/);
  assert.ok(button, 'the button is still drawn for a hostile word');
  assert.ok(!button[1].includes('<img') || button[1].includes('&lt;'), 'the payload stays escaped');
  const resolve = w.calls.resolve;
  // The value a browser puts in `dataset.speakText` is the DECODED attribute, not the string the view
  // interpolated into the markup. Handing `resolve` the original string meant the assertion compared
  // the payload against itself: a view that escaped twice would still have passed, and the learner
  // would have heard `&lt;img ...`.
  const decoded = decode(button[1]);
  assert.equal(decoded, hostile, 'the attribute decodes back to the headword exactly once');
  const payload = resolve({ dataset: { speakText: decoded, speakExample: '' } });
  assert.deepEqual(payload, { word: hostile }, 'a search row speaks its headword and nothing else; escaping is the markup layer\'s job');
});

// ---------------------------------------------------------------------------------------------------------------
// Fake DOM.
const ENTITY = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, match => ENTITY[match]);
const SELECT_DEFAULTS = { 'state-filter': 'all', 'pos-filter': 'all', 'sort-filter': 'az' };

function attrsOf(tagText) {
  const attrs = {};
  for (const m of tagText.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = decode(m[2]);
  // A bare `checked` attribute (the CEFR narrow checkbox) is read from the tag with quoted values removed.
  if (/\schecked(\s|\/|$)/.test(tagText.replace(/="[^"]*"/g, ''))) attrs.checked = true;
  return attrs;
}

// Only tags with an id or a data- hook become elements; the view binds to nothing else.
function parseChildren(html) {
  const children = [];
  for (const m of String(html).matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const attrs = attrsOf(m[2]);
    if (attrs.id === undefined && attrs['data-fav'] === undefined && attrs['data-page'] === undefined && attrs['data-open-word'] === undefined) continue;
    children.push(makeEl(attrs));
  }
  return children;
}

function matches(el, selector) {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  if (selector === '[data-fav]') return el.dataset.fav !== undefined;
  if (selector === '[data-open-word]') return el.dataset.openWord !== undefined;
  if (selector === '[data-page]') return el.dataset.page !== undefined;
  throw new Error(`unsupported selector in test fake: ${selector}`);
}

function makeEl(attrs = {}) {
  const el = {
    id: attrs.id || '',
    value: attrs.value ?? SELECT_DEFAULTS[attrs.id] ?? '',
    checked: attrs.checked === true,
    dataset: {},
    listeners: {},
    focused: false,
    children: [],
    _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(html) {
      this._html = String(html);
      this.children = parseChildren(this._html);
      // Real DOM: each child knows its parent, so a click on a child bubbles to a delegated listener.
      for (const child of this.children) child.parent = this;
    },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    // Bubbling as in a browser: the element's own listeners run with the original target, then the parent's.
    dispatch(type, target = this) {
      for (const fn of this.listeners[type] || []) fn({ type, target });
      if (this.parent) this.parent.dispatch(type, target);
    },
    click() { this.dispatch('click'); },
    closest(selector) { let node = this; while (node) { if (matches(node, selector)) return node; node = node.parent; } return null; },
    contains(node) { let cur = node; while (cur) { if (cur === this) return true; cur = cur.parent; } return false; },
    focus() { this.focused = true; },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    querySelectorAll(selector) { return this.children.filter(child => matches(child, selector)); }
  };
  if (attrs['data-fav'] !== undefined) el.dataset.fav = attrs['data-fav'];
  if (attrs['data-open-word'] !== undefined) el.dataset.openWord = attrs['data-open-word'];
  if (attrs['data-page'] !== undefined) el.dataset.page = attrs['data-page'];
  return el;
}

// ---------------------------------------------------------------------------------------------------------------
// Fixtures. Every expectation below is worked out from these rows.
const rec = (id, state, next = 1) => ({ id, state, correctCount: 1, wrongCount: 0, streak: 1, lastReviewed: 1700000000000, nextReview: next, interval: 1, ease: 2.5, difficulty: 0.5 });
const ENTRY = (id, word, pos, meaning, cefr) => ({ id, word, pos, meaning, tags: [], senses: [{ meaning, cefr }] });

const VOCAB = [
  ENTRY('1', 'adversity', 'noun', 'nghịch cảnh', 'B2'),
  ENTRY('2', 'meticulous', 'adjective', 'tỉ mỉ', 'C1'),
  ENTRY('3', 'ambiguity', 'noun', 'sự mơ hồ', 'C1'),
  ENTRY('4', 'abandon', 'verb', 'từ bỏ', 'B1'),
  ENTRY('5', 'brief', 'adjective', 'ngắn gọn', 'A2'),
  ENTRY('6', 'archive', 'verb', 'lưu trữ', 'A1')
];
const PROGRESS = { 1: rec('1', 'weak'), 3: rec('3', 'learning'), 4: rec('4', 'review', 4102444800000), 5: rec('5', 'mastered', 4102444800000) };

function world({ vocabulary = VOCAB, language = 'vi', meanings = 'show', narrow = false, favorites = [], archived = [], levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], progress = PROGRESS, prefs: extraPrefs = {} } = {}) {
  const calls = { telemetry: [], toggles: [], saves: [], opened: [] };
  const live = {
    progress: { ...progress },
    favorites: new Set(favorites),
    prefs: { lookupCefrNarrow: narrow, ...extraPrefs },
    language,
    presentation: { meanings, interface: 'classic' },
    cefrSelection: { version: CEFR_SELECTION_VERSION, levels, unclassified: false }
  };
  const data = { vocabulary, archivedIds: new Set(archived), deck: vocabulary, cefrDeck: () => vocabulary };
  const actions = {
    recordTelemetry: (...args) => calls.telemetry.push(args),
    // The real toggle mutates the live favourite set; the view then reads it back.
    toggleFavorite: (id, rerender) => {
      calls.toggles.push([id, rerender]);
      if (live.favorites.has(id)) live.favorites.delete(id); else live.favorites.add(id);
    },
    savePrefs: prefs => calls.saves.push(JSON.parse(JSON.stringify(prefs))),
    openWord: id => calls.opened.push(id),
    speak: payload => calls.speak.push(payload),
    bindSpeech: (container, resolve) => { calls.binds.push(container); return calls.resolve = resolve; }
  };
  calls.speak = []; calls.binds = [];
  const view = createSearchView({ live, data, actions });
  const container = makeEl({});
  const field = () => container.querySelector('#search-field');
  const control = id => container.querySelector(`#${id}`);
  const draw = () => { view.renderSearch(container); return container; };
  return { view, live, data, calls, container, draw, field, control };
}

// A filter change is a user event on the live control. A redraw would rebuild the controls, so the tests never
// redraw between picking a value and reading the result.
const pick = (w, id, value) => { w.control(id).value = value; w.control(id).dispatch('change'); };

const resultsHtml = c => c.querySelector('#results').innerHTML;
const words = c => [...resultsHtml(c).matchAll(/class="vocab-word">([\s\S]*?)<\/span>/g)].map(m => m[1].replace(/<[^>]+>/g, ''));
const countText = c => (resultsHtml(c).match(/(\d+) kết quả/) || [])[1];
const pageText = c => (resultsHtml(c).match(/trang (\d+)\/(\d+)/) || []).slice(1).join('/');

// ---------------------------------------------------------------------------------------------------------------
test('the index is built once, the prewarm query reports it, and rendering reuses the same rows', () => {
  const w = world();
  assert.equal(w.view.isSearchIndexBuilt(), false, 'nothing is built before the first call');
  const first = w.view.currentSearchIndex();
  assert.equal(w.view.isSearchIndexBuilt(), true, 'the prewarm query sees the built index');
  assert.equal(first.length, VOCAB.length);
  const second = w.view.currentSearchIndex();
  assert.equal(second, first, 'the same cached array is returned');
  assert.equal(second[0], first[0], 'the rows are not rebuilt');
  w.draw();
  w.draw();
  assert.equal(w.view.currentSearchIndex()[0], first[0], 'redrawing does not replace the cached rows');
});

test('live fields are refreshed on every call without rebuilding the index', () => {
  const w = world();
  const index = w.view.currentSearchIndex();
  const row1 = index.find(item => item.entry.id === '1');
  assert.equal(row1.state, 'weak');
  w.live.progress['1'] = rec('1', 'mastered', 4102444800000);
  w.live.favorites.add('5');
  const again = w.view.currentSearchIndex();
  assert.equal(again, index, 'the array identity survives the refresh');
  assert.equal(row1.state, 'mastered', 'state follows the live progress');
  assert.equal(row1.progress, w.live.progress['1'], 'progress is the live record');
  assert.equal(index.find(item => item.entry.id === '5').favorite, true, 'favourite follows the live set');
});

test('a word with no stored progress is new and not a favourite', () => {
  const w = world();
  const item = w.view.currentSearchIndex().find(row => row.entry.id === '2');
  assert.equal(item.state, 'new');
  assert.equal(item.progress, undefined);
  assert.equal(item.favorite, false);
});

test('the state filter narrows to one state and the favourites filter shows the stored favourites', () => {
  const w = world({ favorites: ['2', '3'] });
  w.draw();
  pick(w, 'state-filter', 'weak');
  assert.deepEqual(words(w.container), ['adversity']);
  pick(w, 'state-filter', 'favorites');
  assert.deepEqual(words(w.container), ['ambiguity', 'meticulous'], 'az order over the two favourites');
});

test('part-of-speech and sort filters: the verb filter and the reverse alphabetical order', () => {
  const w = world();
  w.draw();
  pick(w, 'pos-filter', 'verb');
  assert.deepEqual(words(w.container), ['abandon', 'archive']);
  pick(w, 'pos-filter', 'all');
  pick(w, 'sort-filter', 'za');
  assert.deepEqual(words(w.container), ['meticulous', 'brief', 'archive', 'ambiguity', 'adversity', 'abandon']);
  assert.equal(countText(w.container), '6');
});

test('archived words are hidden from the default list and the archived filter shows them with the scope note', () => {
  const w = world({ archived: ['5'] });
  w.draw();
  assert.equal(words(w.container).includes('brief'), true, 'the default list keeps every word reachable');
  pick(w, 'state-filter', 'archived');
  assert.deepEqual(words(w.container), ['brief']);
  assert.match(resultsHtml(w.container), /mục lưu trữ không vào phiên học/);
});

test('typing filters the list, highlights the match, and a new query returns to page 1', () => {
  const w = world();
  w.draw();
  w.field().value = 'adv';
  w.field().dispatch('input');
  assert.deepEqual(words(w.container), ['adversity']);
  assert.match(resultsHtml(w.container), /<mark>adv<\/mark>ersity/, 'the matched part is wrapped in <mark>');
  assert.equal(highlightMatch('adversity', 'adv'), '<mark>adv</mark>ersity', 'the view uses highlightMatch');
  w.field().value = 'nghịch';
  w.field().dispatch('input');
  assert.match(resultsHtml(w.container), /<mark>nghịch<\/mark> cảnh/, 'the gloss is highlighted too');
});

test('highlighting: a query of reordered terms marks each one where it actually occurs', () => {
  // `searchVocabulary` requires every term somewhere, in any order. The marker used to ask for the
  // raw query as one contiguous phrase, so a row the filter matched came back with nothing marked and
  // no way to see why it was there.
  assert.equal(highlightMatch('menial work', 'work menial'), '<mark>menial</mark> <mark>work</mark>',
    'each term is marked in place, not the phrase the text does not contain');
  assert.equal(highlightMatch('adversity', 'adv'), '<mark>adv</mark>ersity',
    'a single term behaves exactly as it did');
  assert.equal(highlightMatch('adversity', 'challengng'), 'adversity',
    'a tolerant row whose term is absent from the text is not marked with something that is not there');

  const w = world();
  w.draw();
  w.field().value = 'cảnh nghịch';
  w.field().dispatch('input');
  assert.deepEqual(words(w.container), ['adversity'], 'the reordered query still matches the row');
  assert.match(resultsHtml(w.container), /<mark>nghịch<\/mark> <mark>cảnh<\/mark>/,
    'and the row it matched shows both terms underlined');
});

test('highlighting agrees with the filter: a normalised query marks the row it ranked', () => {
  // PR #121: the filter matches on `normalize()`d text (NFD, combining marks stripped, `đ` → `d`,
  // lowercased) while the highlighter built its RegExp from the RAW query and ran it over the RAW row.
  // A learner typing without diacritics — the natural thing on an English keyboard — got the row in the
  // list with nothing marked, and no way to see which part of it had matched. The two now share one
  // normalisation, and the match is mapped back onto the original string so the row still reads as
  // stored.
  const w = world();
  w.draw();

  // 1. No diacritics in the query, diacritics in the row.
  w.field().value = 'nghich';
  w.field().dispatch('input');
  assert.deepEqual(words(w.container), ['adversity'], 'the filter already matched this query');
  assert.ok(resultsHtml(w.container).includes('<mark>nghịch</mark> cảnh'),
    'and the highlighter marks the same row the filter ranked: ' + resultsHtml(w.container));
  assert.equal(highlightMatch('nghịch cảnh', 'nghich'), '<mark>nghịch</mark> cảnh',
    'the unit agrees with the view');

  // 2. `d` where the row says `đ` — the same substitution the index applies to the headword.
  assert.equal(highlightMatch('đáng lắm', 'dang'), '<mark>đáng</mark> lắm');
  assert.equal(highlightMatch('Đắk Lắk', 'dak lak'), '<mark>Đắk</mark> <mark>Lắk</mark>');

  // 3. Combining marks in the query, precomposed characters in the row: two byte-different strings
  //    that normalise to the same thing.
  const combiningAcute = 'cafe' + String.fromCharCode(0x301);
  assert.notEqual(combiningAcute, 'café', 'the fixture really is a different byte sequence');
  assert.equal(highlightMatch('café', combiningAcute), '<mark>café</mark>');

  // 4. Negative control: a query the filter does NOT match must not mark anything. Sharing the
  //    normalisation must not become a licence to underline a near miss.
  w.field().value = 'nghichx';
  w.field().dispatch('input');
  assert.deepEqual(words(w.container), [], 'the filter rejects it');
  assert.equal(resultsHtml(w.container).includes('<mark>'), false, 'and nothing is marked');
  assert.equal(highlightMatch('nghịch cảnh', 'nghichx'), 'nghịch cảnh');

  // 5. Marking is insertion, never substitution: strip the markers and the row is byte-identical,
  //    escaping included. The offset map is the part that could break this.
  const marked = highlightMatch('nghịch cảnh', 'nghich');
  assert.equal(marked.replaceAll('<mark>', '').replaceAll('</mark>', ''), 'nghịch cảnh',
    'the learner reads exactly what is stored, accent and all');
  assert.equal(highlightMatch('<b>x</b> & y', 'y'), '&lt;b&gt;x&lt;/b&gt; &amp; <mark>y</mark>',
    'escaping is untouched by the offset mapping');
  assert.equal(highlightMatch('café <script>alert(1)</script>', 'script'),
    'café &lt;<mark>script</mark>&gt;alert(1)&lt;/<mark>script</mark>&gt;',
    'a non-ASCII row still cannot escape through the mapped path');
});

test('input and change events redraw, and the clear button empties the field and focuses it', () => {
  const w = world();
  w.draw();
  w.field().value = 'brief';
  w.field().dispatch('input');
  assert.deepEqual(words(w.container), ['brief']);
  pick(w, 'state-filter', 'mastered');
  assert.deepEqual(words(w.container), ['brief'], 'brief is mastered in the fixture');
  pick(w, 'state-filter', 'new');
  assert.equal(words(w.container).length, 0, 'no new word matches the query');
  // Clear empties the query only; the filters the learner set stay as they are.
  pick(w, 'state-filter', 'all');
  w.control('clear-search').click();
  assert.equal(w.field().value, '', 'the field is emptied');
  assert.equal(w.field().focused, true, 'the field receives focus');
  assert.equal(countText(w.container), '6', 'and the list shows every word again');
});

test('paging: 60 rows give two pages, page 2 shows the rest, and a new query returns to page 1', () => {
  const big = Array.from({ length: 60 }, (_, i) => ENTRY(`p${i + 1}`, `wrd${String(i + 1).padStart(2, '0')}`, 'noun', `nghĩa ${i + 1}`, 'A1'));
  const w = world({ vocabulary: big, progress: {} });
  w.draw();
  assert.equal(pageText(w.container), '1/2');
  assert.equal(words(w.container).length, 50, 'a page holds 50 rows');
  const pageButtons = w.container.querySelector('#results').querySelectorAll('[data-page]');
  assert.deepEqual(pageButtons.map(b => b.dataset.page), ['1', '2']);
  pageButtons[1].click();
  assert.equal(pageText(w.container), '2/2');
  assert.equal(words(w.container).length, 10, 'page 2 holds the remaining ten');
  assert.equal(words(w.container)[0], 'wrd51');
  w.field().value = 'wrd';
  w.field().dispatch('input');
  assert.equal(pageText(w.container), '1/2', 'a new query returns to page 1');
});

test('a favourite toggle calls the transition, keeps the same cached index, and redraws the star', () => {
  const w = world();
  w.draw();
  const before = w.view.currentSearchIndex();
  const star = w.container.querySelector('#results').querySelectorAll('[data-fav]').find(b => b.dataset.fav === '2');
  star.click();
  assert.deepEqual(w.calls.toggles, [['2', false]], 'the toggle skips the shell rerender');
  assert.equal(w.live.favorites.has('2'), true);
  assert.equal(w.view.currentSearchIndex(), before, 'the cached index is the same array after the toggle');
  assert.equal(before.find(item => item.entry.id === '2').favorite, true, 'and its favourite flag is updated in place');
  assert.match(resultsHtml(w.container), /data-fav="2" aria-pressed="true"><span aria-hidden="true">★<\/span><span class="visually-hidden">Bỏ yêu thích: meticulous<\/span>/,
    'the star is redrawn as pressed, and its name is text rather than an aria-label over a glyph');
});

test('narrowing to CEFR levels writes the preference, filters the results, and unchecking restores them', () => {
  const w = world({ levels: ['C1'] });
  w.draw();
  assert.equal(w.control('cefr-narrow').checked, false, 'the default is the unnarrowed list');
  assert.equal(countText(w.container), '6');
  w.control('cefr-narrow').checked = true;
  w.control('cefr-narrow').dispatch('change');
  assert.equal(w.live.prefs.lookupCefrNarrow, true);
  assert.deepEqual(w.calls.saves, [{ lookupCefrNarrow: true }], 'the preference is saved once');
  assert.deepEqual(words(w.container), ['ambiguity', 'meticulous'], 'only the C1 words remain');
  w.control('cefr-narrow').checked = false;
  w.control('cefr-narrow').dispatch('change');
  assert.equal(w.calls.saves.length, 2);
  assert.equal(countText(w.container), '6');
});

test('hidden meanings remove the gloss column; shown meanings keep it', () => {
  const hidden = world({ meanings: 'hide' });
  hidden.draw();
  assert.doesNotMatch(resultsHtml(hidden.container), /vocab-meaning/, 'no gloss cell is rendered');
  assert.match(resultsHtml(hidden.container), /vocab-list--no-gloss/, 'the layout drops the column');
  const shown = world({ meanings: 'show' });
  shown.draw();
  assert.match(resultsHtml(shown.container), /vocab-meaning/);
});

test('the favourite toggle carries its name as text, not only as aria-label', () => {
  // axe reports `label-content-name-mismatch` — "unable to determine if the visible text is part
  // of the accessible name" — for a button whose only visible content is a ★ glyph under an
  // aria-label. The learn card and the live toggle in session-flow already avoid it with an
  // aria-hidden glyph plus a visually-hidden name; the row markup did not, and the WCAG gate only
  // found it once a state rendered search results with the speaker button. Pinned here because
  // nothing else in the suite renders a result row into axe's view.
  const w = world({ favorites: ['2'] });
  w.draw();
  const html = resultsHtml(w.container);
  assert.match(html, /<button class="fav active" data-fav="2" aria-pressed="true"><span aria-hidden="true">★<\/span><span class="visually-hidden">Bỏ yêu thích: meticulous<\/span><\/button>/,
    'the star is decorative and the name is real text');
  assert.doesNotMatch(html, /data-fav="[^"]*" aria-label=/, 'no aria-label over glyph-only content');
  const off = world();
  off.draw();
  assert.match(resultsHtml(off.container), /aria-pressed="false"><span aria-hidden="true">☆<\/span><span class="visually-hidden">Thêm yêu thích: adversity<\/span>/,
    'an unfavourited row names the action it performs');
  const english = world({ language: 'en', favorites: ['1'] });
  english.draw();
  assert.match(resultsHtml(english.container), /visually-hidden">Remove from favorites: adversity<\/span>/, 'the row name follows the interface language');
});

test('a query containing markup is escaped and never becomes an element', () => {
  const w = world();
  w.draw();
  w.field().value = '<img src=x onerror=alert(1)>';
  assert.doesNotThrow(() => w.field().dispatch('input'));
  assert.doesNotMatch(w.container.innerHTML, /<img/, 'the page never contains the injected tag');
  assert.doesNotMatch(resultsHtml(w.container), /<img/);
  w.field().value = '(';
  assert.doesNotThrow(() => w.field().dispatch('input'), 'an unbalanced pattern falls back to plain text');
});

test('an empty result shows the empty state; the telemetry event and the English copy are recorded', () => {
  const w = world({ language: 'en' });
  w.draw();
  assert.deepEqual(w.calls.telemetry, [['search-open', 'tra-cuu', { deck: VOCAB.length }]]);
  assert.match(w.container.innerHTML, /Lookup keeps all 6 words/, 'the English note is used for en');
  w.field().value = 'zzzz';
  w.field().dispatch('input');
  assert.match(resultsHtml(w.container), /Không tìm thấy/);
  assert.equal(words(w.container).length, 0);
});

// ---------------------------------------------------------------- flow 7 — opening a word

test('the headword is a real button that hands its record id to the controller', () => {
  const w = world();
  const html = resultsHtml(w.draw());
  const buttons = [...html.matchAll(/<button type="button" class="vocab-open" data-open-word="([^"]+)"/g)].map(m => m[1]);
  // Default order is A → Z by headword, which is what the list shows and what the control must follow.
  assert.deepEqual(buttons, ['4', '1', '3', '6', '5', '2'], 'every row offers the control, in the order the list shows them');
  const first = w.container.querySelector('#results').querySelectorAll('[data-open-word]')[0];
  first.dispatch('click');
  assert.deepEqual(w.calls.opened, ['4'], 'clicking opens exactly that record — the first row the list shows');
});

test('opening a word leaves the row intact: the headword still reads as the list always read it', () => {
  const w = world();
  assert.deepEqual(words(w.draw()), ['abandon', 'adversity', 'ambiguity', 'archive', 'brief', 'meticulous'],
    'the visible headwords are unchanged, so the control adds an action and not a word');
  const html = resultsHtml(w.container);
  assert.match(html, /<span class="vocab-word"><button type="button" class="vocab-open"/,
    'the button lives inside the existing headword cell, so the row grid does not gain a column');
  assert.doesNotMatch(html, /<span class="vocab-word">[^<]*<\/span>/,
    'and no row fell back to a plain, unopenable headword');
});
