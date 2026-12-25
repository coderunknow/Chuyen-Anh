// Phrase bank views (src/app/app/phrase-view.js), extracted from createApp.
//
// The module draws the phrase list and the practice screen and binds their controls. These tests drive it
// through a small driver that stands in for the parts of main.js the view calls: the session transitions, the
// answer and next steps, and the filter writes. The driver reuses the real domain helpers (selectPhraseSession,
// needsPhraseFirstLook, buildPhraseQuestion, gradePhraseAnswer, recordPhraseAttempt), so the expectations come
// from the domain code, not from the view. The tests check what a learner sees and can do:
//   * search: type, level, text and CEFR narrowing, the empty states, the start button, and hidden meanings;
//   * first look: shown once for a new phrase, skipped when meanings are hidden, and never written to progress;
//   * recall: a phrase with a correct answer is typed rather than picked, with graded and escaped feedback;
//   * session end: the summary, the back and again actions, and a stale session that falls back to the list;
//   * hostile input: markup in a phrase or an answer never becomes an element.
// A fake DOM parses the markup for the ids and data- hooks the view binds to. It is deliberately narrow.
// The browser counterpart is tests/browser-sec01-phrase-hostile.cjs; the transcript goldens cover the real page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createPhraseView } = await import(url('app/phrase-view.js'));
const { escapeHtml } = await import(url('core/state-and-storage.js'));
const { CEFR_SELECTION_VERSION } = await import(url('domain/cefr.js'));
const { meaningConcealed } = await import(url('domain/study-plan.js'));
const {
  selectPhraseSession, needsPhraseFirstLook, buildPhraseQuestion, gradePhraseAnswer, recordPhraseAttempt
} = await import(url('domain/phrases.js'));

// ---------------------------------------------------------------------------------------------------------------
// Fake DOM.
const ENTITY = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, match => ENTITY[match]);
const SELECT_DEFAULTS = { 'phrase-type': 'all', 'phrase-level': 'all' };

function attrsOf(tagText) {
  const attrs = {};
  for (const m of tagText.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = decode(m[2]);
  // A bare `disabled` attribute is read from the tag with quoted values removed.
  if (/\sdisabled(\s|\/|$)/.test(tagText.replace(/="[^"]*"/g, ''))) attrs.disabled = true;
  return attrs;
}

// Only tags with an id or a phrase-option hook become elements; the view binds to nothing else.
function parseChildren(html) {
  const text = String(html);
  const children = [];
  for (const m of text.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const attrs = attrsOf(m[2]);
    if (attrs.id === undefined && attrs['data-phrase-option'] === undefined) continue;
    const el = makeEl(attrs);
    if (attrs['data-phrase-option'] !== undefined) {
      // An option button carries its label in the span that closes it.
      const label = text.slice(m.index).match(/<span>([^<]*)<\/span><\/button>/);
      el.text = label ? decode(label[1]) : '';
    }
    children.push(el);
  }
  return children;
}

function matches(el, selector) {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  if (selector === '[data-phrase-option]') return el.dataset.phraseOption !== undefined;
  throw new Error(`unsupported selector in test fake: ${selector}`);
}

function makeEl(attrs = {}) {
  const el = {
    id: attrs.id || '',
    value: attrs.value ?? SELECT_DEFAULTS[attrs.id] ?? '',
    disabled: attrs.disabled === true,
    text: '',
    dataset: {},
    listeners: {},
    focused: false,
    children: [],
    _html: '',
    textContent: '',
    get innerHTML() { return this._html; },
    set innerHTML(html) { this._html = String(html); this.children = parseChildren(this._html); },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    // A click is a detail-1 event unless a test asks for a double-click (detail 2).
    dispatch(type, extra = {}) { for (const fn of this.listeners[type] || []) fn({ type, target: this, detail: 1, preventDefault() {}, ...extra }); },
    click(detail = 1) { this.dispatch('click', { detail }); },
    focus() { this.focused = true; },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    querySelectorAll(selector) { return this.children.filter(child => matches(child, selector)); }
  };
  if (attrs['data-phrase-option'] !== undefined) el.dataset.phraseOption = attrs['data-phrase-option'];
  return el;
}

// ---------------------------------------------------------------------------------------------------------------
// Fixtures. Every expectation below is worked out from these rows.
const ALL_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const PHRASE = (n, phrase, type, meaning, level) => ({
  id: `P${String(n).padStart(3, '0')}`,
  phrase,
  type,
  meaning,
  usage: `Cách dùng của ${phrase}.`,
  pattern: `${phrase} + object`,
  sources: [{ ref: 'Sổ tay cụm từ', locator: `trang ${n}` }],
  tags: [`level:${level}`]
});
const PHRASES = [
  PHRASE(1, 'give up', 'phrasal-verb', 'từ bỏ', 'B1'),
  PHRASE(2, 'break the ice', 'idiom', 'phá vỡ sự gượng gạo', 'B2'),
  PHRASE(3, 'make a decision', 'collocation', 'đưa ra quyết định', 'B1'),
  PHRASE(4, 'look into', 'phrasal-verb', 'xem xét', 'C1'),
  PHRASE(5, 'hit the books', 'idiom', 'học bài chăm chỉ', 'A2'),
  PHRASE(6, 'take a break', 'collocation', 'nghỉ ngơi', 'A1'),
  PHRASE(7, 'run out of', 'phrasal-verb', 'hết', 'B2'),
  // A hostile phrase: its text is markup. It must print as text, never as an element.
  PHRASE(8, '<img id="phrase-hostile" src=x onerror=alert(1)>', 'idiom', 'cụm độc hại', 'C2')
];
const PRACTICED = Object.fromEntries(PHRASES.map(entry => [entry.id, { attempts: 2, correct: 1, wrong: 1, lastPracticed: 1700000000000 }]));

// The driver. `render()` is the stand-in for main.js renderShell: it draws the list or the practice screen into
// the same root, depending on whether a session is open, exactly as the router does.
function driver({ phrases = PHRASES, progress = {}, language = 'vi', meanings = 'show', levels = ALL_LEVELS, unclassified = false, bankError = '' } = {}) {
  const st = {
    progress: { ...progress },
    filters: { type: 'all', level: 'all' },
    session: null,
    presentation: { meanings, interface: 'classic' },
    language,
    cefrSelection: { version: CEFR_SELECTION_VERSION, levels: [...levels], unclassified },
    log: []
  };
  const root = makeEl({});
  const render = () => {
    if (st.session) view.renderPhrasePractice(root);
    else view.renderPhrases(root);
  };
  const currentPhrase = () => {
    if (!st.session || st.session.finished) return null;
    const entry = st.session.items[st.session.index];
    if (!entry) return null;
    return { entry, question: buildPhraseQuestion(entry, phrases, { phraseProgress: st.progress }) };
  };
  const answer = value => {
    const current = currentPhrase();
    if (!current || st.session.answered) return;
    if (needsPhraseFirstLook(current.entry, st.progress, st.session.taught)) return;
    const result = gradePhraseAnswer(current.question, value);
    if (result.status === 'empty') { st.log.push('toast:empty'); return; }
    st.session.answered = true;
    st.session.asked += 1;
    st.session.result = result;
    if (result.correct) st.session.correct += 1;
    st.progress = recordPhraseAttempt(st.progress, current.entry.id, result.correct);
    render();
  };
  const actions = {
    exitPractice() { st.log.push('exit'); st.session = null; render(); },
    startPractice() {
      const items = selectPhraseSession(phrases, st.progress, {
        size: 10, type: st.filters.type, level: st.filters.level, cefrSelection: st.cefrSelection
      });
      if (!items.length) { st.log.push('toast:none'); return; }
      st.log.push('start');
      st.session = { items, index: 0, asked: 0, correct: 0, answered: false, result: null, finished: false, taught: new Set() };
      render();
    },
    answer,
    answerOption(id) { st.session.givenIds = new Set([id]); answer(id); },
    introduce(id) { st.log.push(['introduce', id]); st.session.taught.add(id); render(); },
    markTaught(id) { st.session.taught.add(id); },
    next() {
      if (!st.session?.answered) return;
      if (st.session.index + 1 >= st.session.items.length) {
        st.session.finished = true; st.session.answered = false; st.session.result = null;
      } else {
        st.session.index += 1; st.session.answered = false; st.session.result = null;
      }
      render();
    },
    currentPhrase,
    setFilters(value) { st.filters = value; }
  };
  const view = createPhraseView({
    live: {
      get progress() { return st.progress; },
      get filters() { return st.filters; },
      get session() { return st.session; },
      get presentation() { return st.presentation; },
      get language() { return st.language; },
      get cefrSelection() { return st.cefrSelection; }
    },
    data: { phrases, bankError },
    format: {
      // Same contract as main.js passiveGloss: nothing is printed while meanings are hidden.
      passiveGloss(entry, { className = 'vocab-meaning', content = null } = {}) {
        if (!entry || meaningConcealed(st.presentation)) return '';
        return `<span class="${className}">${content ?? escapeHtml(entry.meaning)}</span>`;
      },
      phraseCefrEmptyMessage: () => 'CEFR-EMPTY'
    },
    actions
  });
  return { st, root, render, actions, view };
}

const fieldOf = d => d.root.querySelector('#phrase-field');
const control = (d, id) => d.root.querySelector(`#${id}`);
const pick = (d, id, value) => { control(d, id).value = value; control(d, id).dispatch('change'); };
const typeText = (d, value) => { fieldOf(d).value = value; fieldOf(d).dispatch('input'); };
const resultWords = d => [...control(d, 'phrase-results').innerHTML.matchAll(/class="vocab-word">([^<]*)<\/span>/g)].map(m => decode(m[1]));
const countText = d => (control(d, 'phrase-results').innerHTML.match(/class="results-meta"[^>]*>(\d+) cụm/) || [])[1];
const optionTexts = d => d.root.querySelectorAll('[data-phrase-option]').map(button => button.text);
const startFromList = d => { control(d, 'phrase-practice-start').click(); };
const currentEntry = d => d.st.session.items[d.st.session.index];

// ---------------------------------------------------------------------------------------------------------------
// Search and the list.
test('search: the list shows the bank size, the start count and the mini stats', () => {
  const d = driver();
  d.render();
  assert.match(d.root.innerHTML, /Cụm từ<\/h1><p>[^<]*· 8 cụm\./);
  assert.match(d.root.innerHTML, /id="phrase-practice-start">Luyện 8 cụm<\/button>/);
  assert.equal(countText(d), '8');
  assert.match(d.root.innerHTML, /<strong>8<\/strong><span>Tổng cụm<\/span>/);
  assert.equal(control(d, 'phrase-practice-start').disabled, false);
});

test('search: the type and level filters write through the action and narrow the list', () => {
  const d = driver();
  d.render();
  pick(d, 'phrase-type', 'phrasal-verb');
  assert.deepEqual(d.st.filters, { type: 'phrasal-verb', level: 'all' });
  assert.deepEqual(resultWords(d), ['give up', 'look into', 'run out of']);
  assert.equal(countText(d), '3');
  pick(d, 'phrase-level', 'B2');
  assert.deepEqual(d.st.filters, { type: 'phrasal-verb', level: 'B2' });
  assert.deepEqual(resultWords(d), ['run out of']);
  assert.equal(control(d, 'phrase-practice-start').disabled, false);
});

test('search: a typed query matches the phrase or its meaning, and a miss disables the start button', () => {
  const d = driver();
  d.render();
  typeText(d, 'decision');
  assert.deepEqual(resultWords(d), ['make a decision']);
  typeText(d, 'quyết định');
  assert.deepEqual(resultWords(d), ['make a decision']);
  typeText(d, 'zzz');
  assert.deepEqual(resultWords(d), []);
  assert.equal(control(d, 'phrase-practice-start').disabled, true, 'nothing to practise means nothing to click');
  assert.match(control(d, 'phrase-results').innerHTML, /<strong>Không tìm thấy cụm từ<\/strong>Thử từ khóa khác/);
});

test('search: the CEFR selection narrows the pool, and the note reports the counts in both languages', () => {
  const vi = driver({ levels: ['A1'] });
  vi.render();
  assert.deepEqual(resultWords(vi), ['take a break']);
  assert.match(vi.root.innerHTML, /Bộ lọc CEFR: A1 · 1\/8 cụm trong phạm vi · 7 cụm bị bộ lọc mức ẩn\./);

  const en = driver({ levels: ['A1'], language: 'en' });
  en.render();
  assert.match(en.root.innerHTML, /CEFR filter: A1 · 1\/8 phrases in scope · 7 hidden by the level filter\./);
});

test('search: the listening entry point is localized in English', () => {
  const en = driver({ language: 'en' });
  en.render();
  assert.match(en.root.innerHTML, /id="phrase-listening-open"[^>]*>[\s\S]*Practise listening/);
});

test('search: with every CEFR level switched off the note and the empty state use the format message', () => {
  const d = driver({ levels: [] });
  d.render();
  assert.match(d.root.innerHTML, /id="phrase-cefr-note"[^>]*>CEFR-EMPTY<\/p>/);
  assert.match(control(d, 'phrase-results').innerHTML, /<strong>Không tìm thấy cụm từ<\/strong>CEFR-EMPTY/);
  assert.equal(control(d, 'phrase-practice-start').disabled, true);
});

test('search: hidden meanings remove the gloss from every row and leave no gloss text behind', () => {
  const shown = driver();
  shown.render();
  assert.match(control(shown, 'phrase-results').innerHTML, /từ bỏ/);

  const hidden = driver({ meanings: 'hide' });
  hidden.render();
  const html = control(hidden, 'phrase-results').innerHTML;
  assert.match(html, /vocab-row--no-gloss/, 'the rows drop the gloss column');
  assert.equal(html.includes('từ bỏ'), false, 'no meaning text is printed while meanings are hidden');
  assert.equal(html.includes('vocab-meaning'), false);
});

test('search: a hostile phrase prints as text and never becomes an element', () => {
  const d = driver();
  d.render();
  typeText(d, 'độc hại');
  const results = control(d, 'phrase-results');
  assert.match(results.innerHTML, /&lt;img id=&quot;phrase-hostile&quot; src=x onerror=alert\(1\)&gt;/);
  assert.equal(results.children.some(child => child.id === 'phrase-hostile'), false);
  assert.equal(d.root.querySelector('#phrase-hostile'), null);
});

test('search: a double-click on start does not open a second session, a single click does', () => {
  const d = driver();
  d.render();
  control(d, 'phrase-practice-start').click(2);
  assert.equal(d.st.session, null);
  assert.deepEqual(d.st.log, []);
  control(d, 'phrase-practice-start').click(1);
  assert.deepEqual(d.st.log, ['start']);
  assert.ok(d.st.session);
});

test('search: a bank that failed to load shows the escaped error and no list', () => {
  const d = driver({ bankError: '<b>x</b>' });
  d.render();
  assert.match(d.root.innerHTML, /Không thể đọc dữ liệu cụm từ/);
  assert.match(d.root.innerHTML, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.equal(d.root.innerHTML.includes('<b>x</b>'), false);
  assert.equal(d.root.querySelector('#phrase-field'), null);
});

// ---------------------------------------------------------------------------------------------------------------
// First look.
test('first look: a new phrase is introduced before it is asked, and the introduction writes no progress', () => {
  const d = driver({ progress: {} });
  d.render();
  startFromList(d);
  assert.ok(d.root.querySelector('#phrase-start-quiz'), 'the introduction is shown first');
  assert.equal(d.root.querySelector('#phrase-answer'), null);
  assert.equal(d.root.querySelectorAll('[data-phrase-option]').length, 0);
  assert.match(d.root.innerHTML, /Cụm mới · học trước khi kiểm tra/);
  assert.deepEqual(d.st.progress, {}, 'viewing the introduction never changes the phrase progress');
});

test('first look: pressing start-quiz moves on to the question and never repeats the introduction', () => {
  const d = driver({ progress: {} });
  d.render();
  startFromList(d);
  const id = currentEntry(d).id;
  d.root.querySelector('#phrase-start-quiz').click();
  assert.deepEqual(d.st.log.at(-1), ['introduce', id]);
  assert.equal(d.root.querySelector('#phrase-start-quiz'), null, 'the introduction is shown once per visit');
  assert.equal(optionTexts(d).length, 4, 'one correct phrase and three distractors');
  assert.ok(optionTexts(d).includes(currentEntry(d).phrase));
  assert.match(d.root.innerHTML, /Chọn cụm từ tiếng Anh đúng/);
  assert.ok(d.st.session.taught.has(id));
  assert.deepEqual(d.st.progress, {});
});

test('first look: with meanings hidden the introduction is skipped and the phrase is recorded as taught', () => {
  const d = driver({ progress: {}, meanings: 'hide' });
  d.render();
  startFromList(d);
  assert.equal(d.root.querySelector('#phrase-start-quiz'), null);
  assert.equal(optionTexts(d).length, 4);
  assert.ok(d.st.session.taught.has(currentEntry(d).id), 'a skipped introduction is still recorded');
  assert.deepEqual(d.st.progress, {});
});

test('first look: the exit button leaves the session without answering anything', () => {
  const d = driver({ progress: {} });
  d.render();
  startFromList(d);
  d.root.querySelector('#phrase-exit').click();
  assert.deepEqual(d.st.log, ['start', 'exit']);
  assert.equal(d.st.session, null);
  assert.ok(d.root.querySelector('#phrase-practice-start'), 'the list is shown again');
  assert.deepEqual(d.st.progress, {});
});

// ---------------------------------------------------------------------------------------------------------------
// Recall: a phrase with a correct answer is typed, not picked.
test('recall: a phrase that has been answered correctly is typed, with no options offered', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  assert.equal(optionTexts(d).length, 0);
  assert.ok(d.root.querySelector('#phrase-answer'));
  assert.match(d.root.innerHTML, /Viết cụm từ tiếng Anh tương ứng/);
});

test('recall: a wrong answer is graded, shows the expected phrase escaped, and records a wrong attempt', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  const entry = currentEntry(d);
  const before = d.st.progress[entry.id];
  d.root.querySelector('#phrase-answer').value = 'nonsense words';
  d.root.querySelector('#phrase-submit').click();
  assert.match(d.root.innerHTML, /Chưa đúng · đáp án: /);
  assert.ok(d.root.innerHTML.includes(escapeHtml(entry.phrase)));
  assert.deepEqual(
    [d.st.progress[entry.id].attempts, d.st.progress[entry.id].correct, d.st.progress[entry.id].wrong],
    [before.attempts + 1, before.correct, before.wrong + 1]
  );
  assert.equal(d.root.querySelector('#phrase-answer').disabled, true, 'the answer box locks once it is graded');
  assert.ok(d.root.querySelector('#phrase-next'));
});

test('recall: a correct answer is accepted despite case and spacing, and Enter submits it', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  const entry = currentEntry(d);
  const input = d.root.querySelector('#phrase-answer');
  input.value = `  ${entry.phrase.toUpperCase()}  `;
  input.dispatch('keydown', { key: 'Enter' });
  assert.match(d.root.innerHTML, /Chính xác/);
  assert.equal(d.st.session.correct, 1);
  assert.equal(d.st.progress[entry.id].correct, PRACTICED[entry.id].correct + 1);
});

test('recall: an empty answer is refused without counting an attempt', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  d.root.querySelector('#phrase-answer').value = '   ';
  d.root.querySelector('#phrase-submit').click();
  assert.deepEqual(d.st.log.slice(-1), ['toast:empty']);
  assert.equal(d.st.session.asked, 0);
  assert.equal(d.st.session.answered, false);
});

test('recall: the feedback escapes a hostile answer and never prints it as markup', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  d.root.querySelector('#phrase-answer').value = '<img id="phrase-hostile" src=x>';
  d.root.querySelector('#phrase-submit').click();
  assert.equal(d.root.innerHTML.includes('<img id="phrase-hostile"'), false);
  assert.equal(d.root.querySelector('#phrase-hostile'), null);
});

test('recall: a markup phrase is printed as the expected answer only in escaped form', () => {
  // The expected answer itself is the hostile phrase, so the feedback must escape it, not just the typed answer.
  const d = driver({ progress: PRACTICED });
  d.st.session = { items: [PHRASES[7]], index: 0, asked: 0, correct: 0, answered: false, result: null, finished: false, taught: new Set() };
  d.render();
  d.root.querySelector('#phrase-answer').value = 'nonsense';
  d.root.querySelector('#phrase-submit').click();
  assert.match(d.root.innerHTML, /Chưa đúng · đáp án: &lt;img id=&quot;phrase-hostile&quot;/);
  assert.equal(d.root.innerHTML.includes('<img id="phrase-hostile"'), false);
  assert.equal(d.root.querySelector('#phrase-hostile'), null);
});

test('recall: next advances to the following phrase', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  const first = currentEntry(d);
  d.root.querySelector('#phrase-answer').value = first.phrase;
  d.root.querySelector('#phrase-submit').click();
  d.root.querySelector('#phrase-next').click();
  assert.equal(d.st.session.index, 1);
  assert.equal(d.st.session.answered, false);
  assert.notEqual(currentEntry(d).id, first.id);
});

test('session end: finishing every phrase shows the summary, and back and again are both wired', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  let guard = 0;
  while (!d.st.session.finished && guard < 50) {
    guard += 1;
    d.root.querySelector('#phrase-answer').value = currentEntry(d).phrase;
    d.root.querySelector('#phrase-submit').click();
    d.root.querySelector('#phrase-next').click();
  }
  assert.equal(d.st.session.finished, true);
  const asked = d.st.session.items.length;
  assert.match(d.root.innerHTML, new RegExp(`<strong>${asked}/${asked}</strong>`));
  assert.ok(d.root.querySelector('#phrase-again'));
  d.root.querySelector('#phrase-back').click();
  assert.equal(d.st.session, null);
  assert.ok(d.root.querySelector('#phrase-practice-start'), 'back returns to the list');
});

test('session end: again starts a fresh session from the summary', () => {
  const d = driver({ progress: PRACTICED });
  d.render();
  startFromList(d);
  d.st.session.finished = true;
  d.render();
  d.root.querySelector('#phrase-again').click();
  assert.equal(d.st.session.finished, false);
  assert.equal(d.st.session.index, 0);
  assert.equal(d.st.log.filter(entry => entry === 'start').length, 2);
});

test('session: a practice screen with no open session falls back to the list', () => {
  const d = driver();
  d.view.renderPhrasePractice(d.root);
  assert.deepEqual(d.st.log, ['exit']);
  assert.ok(d.root.querySelector('#phrase-practice-start'));
});

// PR #120, T68: a phrase question's prompt is the Vietnamese gloss. The builder says so, so
// that no view infers the language from the shape of the string (see `masks.js` `promptLang`).
test('a phrase question declares its own prompt language (T68)', () => {
  for (const entry of PHRASES) {
    const question = buildPhraseQuestion(entry, PHRASES, {});
    assert.ok(question, 'every shipped phrase can be asked');
    assert.equal(question.promptLang, 'vi', `phrase ${entry.id} glosses are Vietnamese and say so`);
  }
});
