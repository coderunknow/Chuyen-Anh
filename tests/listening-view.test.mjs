// Listening screen (src/app/app/listening-view.js), flow 8 of v1.1.0 (prototype W).
//
// The screen reads a phrase, lets the learner hear it from the device's own speech engine,
// type what they heard, and only then reveal the transcript. The tests are mostly about what
// the screen refuses to claim: no audio files ship with the app, so "play" must be gated on the
// learner's opt-in and on the machine actually having an on-device English voice, and a failure
// must say so rather than look like it worked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createListeningView, LISTENING_RATES } = await import(url('app/listening-view.js'));

// ---------------------------------------------------------------------------------------------------------------
const ENTITY = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, match => ENTITY[match]);

function attrsOf(tagText) {
  const attrs = {};
  for (const m of tagText.matchAll(/([\w-]+)="([^"]*)"/g)) attrs[m[1]] = decode(m[2]);
  const bare = tagText.replace(/="[^"]*"/g, '');
  for (const name of ['checked', 'selected', 'disabled', 'hidden', 'expanded']) {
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
    // Leaf nodes carry their own text: the parser stores what sat between the tags, and the
    // view reads (and, after a play attempt, rewrites) the status line through textContent.
    get textContent() { return this._text !== undefined ? this._text : this._html.replace(/<[^>]*>/g, ''); },
    set textContent(value) { this._text = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    dispatch(type, extra = {}) {
      for (const fn of this.listeners[type] || []) fn({ type, target: this, currentTarget: this, preventDefault() {}, ...extra });
    },
    click() { this.dispatch('click'); },
    focus() { this.focused = true; },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    querySelectorAll(selector) { return this.children.filter(el => matches(el, selector)); }
  };
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith('data-')) el.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
  }
  if (tag === 'select') {
    // A real <select> cannot hold a value none of its options has: reading it back after an
    // invalid assignment yields ''. The view's handler therefore has to fall back to its own
    // default, which is exactly the branch the speed test exercises.
    let explicit;
    Object.defineProperty(el, 'value', {
      get() {
        if (explicit !== undefined) return explicit;
        const chosen = el.children.find(option => option.selected) || el.children.find(option => option.tag === 'option');
        return chosen ? chosen.value : '';
      },
      set(next) {
        explicit = String(next);
        for (const option of el.children) option.selected = option.value === String(next);
      }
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
    const attrs = attrsOf(m[3]);
    const keep = attrs.id !== undefined || Object.keys(attrs).some(k => k.startsWith('data-')) || m[2] === 'input' || m[2] === 'option' || m[2] === 'select';
    if (!keep) continue;
    const el = makeEl(m[2], attrs);
    const innerEnd = String(html).indexOf(`</${m[2]}>`, tagRe.lastIndex);
    if (innerEnd > tagRe.lastIndex) el._text = decode(String(html).slice(tagRe.lastIndex, innerEnd).replace(/<[^>]*>/g, ''));
    if (m[2] === 'option') {
      el.value = attrs.value ?? '';
      el.selected = attrs.selected === true;
    }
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
const BANK = [
  { id: 'P001', phrase: 'give up', meaning: 'từ bỏ', usage: 'Bỏ một thói quen.' },
  { id: 'P002', phrase: 'look forward to', meaning: 'mong đợi', usage: '' },
  { id: 'P003', phrase: 'take over', meaning: 'tiếp quản', usage: '' }
];

function world({ speech = true, readiness = { state: 'ready' }, phrases = BANK } = {}) {
  const calls = { speaks: [], telemetry: [], backs: [] };
  const live = { prefs: { speech }, language: 'vi' };
  const actions = {
    speak: payload => { calls.speaks.push(payload); return calls.speakResult ?? true; },
    speechReadiness: () => readiness,
    recordTelemetry: (...args) => calls.telemetry.push(args),
    backToPhrases: () => calls.backs.push('phrases')
  };
  const view = createListeningView({ live, data: { phrases }, actions });
  const container = makeRoot();
  return { view, container, calls, render: () => view.renderListening(container), live };
}

// ---------------------------------------------------------------------------------------------------------------
test('the screen shows the phrase, the controls and an availability line', () => {
  const w = world();
  w.render();
  const out = w.container.innerHTML;
  // T-04 (PR #121): the answer phrase must not be on the page before the learner opens the transcript.
  assert.match(out, /id="listen-phrase"[^>]*>Nghe rồi gõ lại/, 'the phrase element holds a neutral prompt before reveal');
  assert.ok(!out.includes('give up'), 'the answer phrase is absent from the DOM before reveal');
  assert.ok(w.container.querySelector('#listen-play'), 'a play control exists');
  assert.ok(w.container.querySelector('#listen-rate'), 'a speed control exists');
  assert.ok(w.container.querySelector('#listen-reveal'), 'a transcript toggle exists');
  assert.ok(w.container.querySelector('#listen-dictation'), 'a dictation box exists');
  assert.ok(w.container.querySelector('#listen-next') && w.container.querySelector('#listen-prev'), 'and a way through the bank');
  assert.match(out, /không phải tệp âm thanh trong ứng dụng/, 'the ready line says the voice comes from the machine, not from shipped audio');
  assert.equal(w.calls.telemetry[0][0], 'listening-open', 'opening the screen is recorded');
});

test('the transcript stays hidden until the learner asks for it', () => {
  const w = world();
  w.render();
  const out = w.container.innerHTML;
  // T-08 (PR #121): the aria-controls target exists while collapsed; it is hidden and empty.
  assert.match(out, /id="listen-transcript" hidden>/, 'the transcript region exists, hidden, on the first look');
  assert.ok(!out.includes('listen-transcript-en'), 'and it carries no phrase text');
  assert.match(out, /Bản gốc đang ẩn/, 'and the screen says it is hidden, rather than showing nothing');
  const toggle = w.container.querySelector('#listen-reveal');
  assert.equal(toggle.attrs['aria-expanded'], 'false', 'the toggle reports its state to assistive technology');
  assert.match(out, /aria-controls="listen-transcript"/, 'and names what it controls');
});

test('revealing shows the English phrase, its meaning and the learner\'s own dictation', () => {
  const w = world();
  w.render();
  w.container.querySelector('#listen-dictation').value = 'give up';
  w.container.querySelector('#listen-reveal').click();
  const out = w.container.innerHTML;
  assert.match(out, /listen-transcript-en">give up</, 'the English phrase appears');
  assert.match(out, /listen-transcript-vi">từ bỏ</, 'with its meaning');
  assert.match(out, /Bỏ một thói quen\./, 'and the usage note the record carries');
  assert.match(out, /listen-dictation-yours"[^>]*>give up</, 'next to what the learner wrote, so the two can be compared');
  assert.equal(w.container.querySelector('#listen-reveal').attrs['aria-expanded'], 'true', 'the toggle now reports expanded');
  assert.equal(w.container.querySelector('#listen-dictation').value, 'give up', 'the dictation survives the redraw that the reveal causes');
  w.container.querySelector('#listen-reveal').click();
  assert.match(w.container.innerHTML, /id="listen-transcript" hidden>/, 'hiding it again hides the transcript');
  assert.ok(!w.container.innerHTML.includes('give up</p>'), 'and the phrase leaves the page again');
  assert.equal(w.container.querySelector('#listen-dictation').value, 'give up', 'and keeps what was typed');
});

test('with pronunciation off the play control is disabled and says why, not that audio is missing', () => {
  const w = world({ speech: false });
  w.render();
  const play = w.container.querySelector('#listen-play');
  assert.equal(play.disabled, true, 'nothing can be played');
  assert.equal(play.attrs['aria-describedby'], 'listen-status', 'the reason is tied to the control');
  const status = w.container.querySelector('#listen-status').textContent;
  assert.match(status, /Nghe phát âm” đang tắt/, 'the reason is the learner\'s own setting');
  assert.ok(!/không có tệp âm thanh|audio is unavailable/i.test(status), 'it does not blame the artifact for a preference');
  play.click();
  assert.deepEqual(w.calls.speaks, [], 'and clicking it speaks nothing');
});

test('with no on-device English voice the screen says so instead of pretending', () => {
  const w = world({ readiness: { state: 'missing', remote: 1, onDevice: false } });
  w.render();
  const status = w.container.querySelector('#listen-status').textContent;
  assert.match(status, /Không tìm thấy giọng tiếng Anh trên máy/, 'the machine, not the app, is named as the blocker');
  assert.equal(w.container.querySelector('#listen-play').disabled, true, 'play stays off');
});

test('when the machine can speak, play asks for this phrase at the chosen speed', () => {
  const w = world();
  w.render();
  w.container.querySelector('#listen-play').click();
  assert.deepEqual(w.calls.speaks, [{ example: 'give up', rate: 1 }], 'one request, the phrase and the default rate');
  assert.equal(w.container.querySelector('#listen-status').textContent, 'Đang đọc.', 'the live line reports what happened');
});

test('the speed control changes the rate of the next play and nothing else', () => {
  const w = world();
  w.render();
  const select = w.container.querySelector('#listen-rate');
  assert.deepEqual(LISTENING_RATES.map(option => option.value), ['0.75', '1', '1.25'], 'three speeds, slow to fast');
  select.value = '0.75';
  select.dispatch('change', { target: select });
  w.container.querySelector('#listen-play').click();
  assert.equal(w.calls.speaks[0].rate, 0.75, 'the slower rate is what the engine is asked for');
  select.value = '9';
  select.dispatch('change', { target: select });
  w.container.querySelector('#listen-play').click();
  assert.equal(w.calls.speaks[1].rate, 1, 'a value the screen does not offer falls back to the normal rate rather than being passed through');
});

test('stepping through the bank wraps around and hides the transcript again', () => {
  const w = world();
  w.render();
  w.container.querySelector('#listen-reveal').click();
  assert.ok(w.container.querySelector('#listen-transcript'), 'the transcript is open on the first phrase');
  w.container.querySelector('#listen-next').click();
  assert.ok(!w.container.innerHTML.includes('look forward to'), 'the next phrase is not shown before the learner opens it');
  assert.match(w.container.innerHTML, /id="listen-transcript" hidden>/, 'and the transcript is hidden again: the reveal belonged to the previous phrase');
  w.container.querySelector('#listen-reveal').click();
  assert.match(w.container.innerHTML, /id="listen-phrase" lang="en">look forward to</, 'the next phrase is shown once it is opened');
  w.container.querySelector('#listen-next').click();
  w.container.querySelector('#listen-next').click();
  w.container.querySelector('#listen-reveal').click();
  assert.match(w.container.innerHTML, /lang="en">give up</, 'the list wraps back to the start');
  w.container.querySelector('#listen-prev').click();
  w.container.querySelector('#listen-reveal').click();
  assert.match(w.container.innerHTML, /lang="en">take over</, 'and backwards wraps to the end');
});

test('every control is a native element and none of them fakes being enabled', () => {
  const w = world({ readiness: { state: 'unavailable' } });
  w.render();
  const out = w.container.innerHTML;
  assert.ok(!out.includes('aria-disabled='), 'aria-disabled is banned: a control is either really disabled or really usable');
  for (const id of ['listen-play', 'listen-reveal', 'listen-next', 'listen-prev']) {
    const node = w.container.querySelector(`#${id}`);
    assert.equal(node.tag, 'button', `${id} is a native <button>`);
  }
  assert.equal(w.container.querySelector('#listen-rate').tag, 'select', 'the speed control is a native <select>');
  assert.equal(w.container.querySelector('#listen-dictation').tag, 'textarea', 'the dictation box is a native <textarea>');
  assert.match(w.container.querySelector('#listen-status').textContent, /Không hỗ trợ đọc phát âm|không hỗ trợ/,
    'an unplayable screen still explains itself instead of showing a silent button');
});

// The phrase list's entry point to this screen is a visible button. The English interface must
// translate it: browser-learning walks the phrase list in English and fails on any Vietnamese text
// node that is not in the translation table.
test('the phrase list entry point to listening is translated in English', async () => {
  const { translateUiText } = await import(url('i18n/english-ui.js'));
  const vietnamese = /[àáảãạăâđêôơưèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;
  const label = translateUiText('Luyện nghe', 'en');
  assert.equal(label, 'Listening practice');
  assert.equal(vietnamese.test(label), false);
  assert.equal(translateUiText('Luyện nghe', 'vi'), 'Luyện nghe');
});
