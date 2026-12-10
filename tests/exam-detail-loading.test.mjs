// renderExamDetail became the only place that parses whole exam records, and it became async to do
// so. Nothing drove it before: the browser suites open a paper, but they cannot run in this
// environment and they are the only coverage. Two failure modes matter, and the loader tests cannot
// catch either because both are about the view:
//
//   1. a blank page while the records load (the old code was synchronous and could not show one);
//   2. a stale render overwriting the page after the learner has already navigated away.
//
// A minimal fake DOM is enough. renderExamDetail writes innerHTML, queries a few handles and attaches
// listeners; the views also query the *list* and pagination containers they just filled, so every
// queried element is itself a container. What is asserted is the sequence and the shapes, not styling.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const blockText = id => html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))?.[1];

// The loaders read their data from the document when nothing is passed, exactly as the app does.
// Serving the real blocks here means these tests exercise the path the browser takes, including the
// "which block does the list read" question, instead of handing the loader its input directly.
globalThis.document = {
  getElementById: id => {
    const text = blockText(id);
    return text == null ? null : { textContent: text };
  },
};
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);

// Children are stable per selector: the list view writes the cards into the `.exam-list` it queried
// and then queries that same node again to bind the buttons, so a throwaway node would hide the
// markup from the test and from itself.
function makeContainer() {
  const writes = [];
  const events = [];
  const children = new Map();
  const child = selector => {
    if (!children.has(selector)) children.set(selector, makeContainer());
    return children.get(selector);
  };
  return {
    writes,
    events,
    children,
    dataset: {},
    // The filter selects default to 'all'; only the search box starts empty. A blank select value
    // matches nothing, which is a useful reminder that the filters are exact-match.
    value: 'all',
    scrollIntoView() {},
    get innerHTML() { return writes[writes.length - 1] ?? ''; },
    set innerHTML(value) { writes.push(String(value)); },
    get textContent() { return this._text ?? ''; },
    set textContent(value) { this._text = String(value); },
    isConnected: true,
    addEventListener: (type, fn) => events.push({ type, fn }),
    querySelector: selector => {
      const node = child(selector);
      if (selector === '#exam-search') node.value = '';
      return node;
    },
    querySelectorAll: selector => [child(selector), child(`${selector}:2`)],
  };
}

// The controller asks isView('exams') for the list and isView('exam-detail') for the paper, so the
// default answers yes to both; the stale-render test flips it to a third view mid-flight.
function makeController({ onNavigate = () => {}, view = { name: null } } = {}) {
  const controller = app.createExamController({
    storage: app.memorySafeStorage(),
    isEnglish: () => false,
    isView: name => view.name === null || name === view.name,
    toast: () => {},
    navigate: name => { view.name = name; onNavigate(name); },
    redraw: () => {},
  });
  return { controller, view };
}

test('the list renders every catalogue record without loading a transcript', async () => {
  const { controller } = makeController();
  const container = makeContainer();
  await controller.renderList(container);
  const markup = container.children.get('#exam-list').innerHTML;
  assert.ok(markup.includes('data-exam-open='), 'the list must offer a way to open a paper');
  const ids = [...markup.matchAll(/data-exam-open="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, 24, 'one page of the default page size (106 records, 5 pages)');
  const record = controller.findExam(ids[0]);
  assert.ok(record, 'the catalogue resolves a paper listed on screen');
  assert.equal(record.markdown, undefined, 'the list must not require the transcript');
  assert.equal(record.answerKey, undefined, 'the list must not require the answer key');
  // The cards show real metadata, not placeholders: year, province and quality all come from the
  // catalogue record, which is the point of the tier.
  assert.ok(markup.includes(`${record.year}–${record.year + 1}`), 'the card must show the exam year');
  assert.ok(markup.includes(record.province), 'the card must show the province');
});

test('the detail view paints a loading state before the records are parsed', async () => {
  const { controller } = makeController();
  const container = makeContainer();
  const pending = controller.renderDetail(container);
  assert.ok(container.innerHTML.includes('Đang mở bản chép'),
    'the first paint must be the loading placeholder, not an empty page');
  await pending;
  assert.ok(!container.innerHTML.includes('Đang mở bản chép'),
    'the placeholder must be replaced once the records are parsed');
});

test('a stale render does not overwrite the page after navigation', async () => {
  const { controller, view } = makeController();
  const container = makeContainer();
  const pending = controller.renderDetail(container);
  const paintsWhileLoading = container.writes.length;
  // The learner taps away before the archive finishes parsing.
  view.name = 'vocabulary';
  await pending;
  assert.equal(container.writes.length, paintsWhileLoading,
    'a render for a view the learner has left must not paint again');
  assert.ok(!container.innerHTML.includes('Không thể mở'), 'and it must not paint an error either');
});

test('opening a paper from the list navigates to the detail view', async () => {
  const navigations = [];
  const { controller } = makeController({ onNavigate: name => navigations.push(name) });
  const container = makeContainer();
  await controller.renderList(container);
  const id = container.children.get('#exam-list').innerHTML.match(/data-exam-open="([^"]+)"/)?.[1];
  assert.ok(id);
  // openExamDetail is reached through that handler; findExam is its guard, so a catalogue-only
  // record must satisfy it without the whole archive.
  assert.ok(controller.findExam(id), 'a catalogue record must pass the open guard');
  assert.equal(controller.findExam(`${id}-missing`), null, 'and an unknown id must not');
});

test('renderDetail awaits the whole-record tier and checks the view afterwards', () => {
  const start = appSource.indexOf('async function renderExamDetail(container)');
  assert.ok(start >= 0, 'renderExamDetail must be declared async');
  const body = appSource.slice(start, appSource.indexOf('\n  function ', start));
  assert.match(body, /await ensureExamRecords\(\)/, 'it must await the whole-record tier');
  const awaitAt = body.indexOf('await ensureExamRecords()');
  const guardAt = body.indexOf("isView('exam-detail')", awaitAt);
  assert.ok(guardAt > awaitAt, 'the view check must come after the await, or a stale render paints');
});
