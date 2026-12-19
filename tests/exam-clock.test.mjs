// The exam practice clock: model and view wiring (src/app/exam/exam-clock.js, exam/exam-view.js).
//
// Owner answer 61 asked for an authentic duration by default, an adjustable one, the option to hide
// the timer, pause and resume, remaining time per section, and automatic submission on expiry. ROADMAP
// DEF-02 recorded that the model existed but nothing in the shipped practice view used it: the exam
// ran untimed. These tests cover both halves — the pure arithmetic (which must be exact, because it
// decides when a learner's paper is submitted) and the view behaviour (which must not redraw the
// paper every second, must announce only events, must leave no interval running, and must refuse a
// duration it cannot honour).
//
// The view is driven through the built page with injected `clock` and `timers`, so time advances when
// the test says it does. A suite that waited for real seconds could never reach the 00:00 boundary,
// which is the one moment this feature can get wrong.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const blockText = id => html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))?.[1];
globalThis.document = { getElementById: id => {
  const text = blockText(id);
  return text == null ? null : { textContent: text };
} };
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);

const { EXAM_TIMER_MODES, examAuthenticMinutes, examClockSeconds, sanitizeExamClock, pauseExamClock,
  resumeExamClock, examClockElapsed, examClockState, formatExamClock, examSectionBudgets,
  examSectionState, EXAM_DURATION_MIN_MINUTES, EXAM_DURATION_MAX_MINUTES } = app;

/* ------------------------------------------------------------------ model */

test('the default duration is derived from the paper and stays inside the enforced bounds', () => {
  assert.equal(EXAM_DURATION_MIN_MINUTES, 1);
  assert.equal(EXAM_DURATION_MAX_MINUTES, 360);
  assert.equal(examAuthenticMinutes(40), 40, '60 seconds per scorable item');
  assert.equal(examAuthenticMinutes(0), 1, 'an empty paper still yields a legal duration');
  assert.equal(examAuthenticMinutes(5_000), 360, 'a huge paper is capped, not wrapped');
  for (const hostile of [undefined, null, NaN, -5, '40', {}, []]) {
    assert.equal(examAuthenticMinutes(hostile), 1, `${String(hostile)} must not produce a negative clock`);
  }
});

test('a clock is only built from a mode and a duration this repository can honour', () => {
  assert.ok(examClockSeconds({ mode: 'countdown', minutes: 45, now: 1_000 }));
  assert.ok(examClockSeconds({ mode: 'off', minutes: 1, now: 0 }));
  for (const bad of [{ mode: 'countdown', minutes: 0 }, { mode: 'countdown', minutes: 361 },
    { mode: 'countdown', minutes: 1.5 }, { mode: 'countdown', minutes: '45.5' },
    { mode: 'stopwatch', minutes: 45 }, { mode: '', minutes: 45 }, { mode: undefined, minutes: 45 },
    { mode: 'countdown', minutes: null }, { mode: 'countdown', minutes: NaN },
    { mode: 'countdown', minutes: 45, now: -1 }, { mode: 'countdown', minutes: 45, now: NaN }]) {
    assert.equal(examClockSeconds({ now: 1_000, ...bad }), null, JSON.stringify(bad));
  }
  assert.deepEqual(EXAM_TIMER_MODES, ['countdown', 'elapsed', 'off']);
});

test('a restored clock is validated and stripped, never trusted', () => {
  const good = examClockSeconds({ mode: 'countdown', minutes: 60, now: 10_000 });
  assert.deepEqual(sanitizeExamClock(good), good);
  for (const hostile of [null, undefined, 42, 'countdown', [], {},
    { ...good, mode: 'rm -rf' }, { ...good, startedAt: -1 }, { ...good, startedAt: 'x' },
    { ...good, durationSeconds: 0 }, { ...good, durationSeconds: 21_601 },
    { ...good, durationSeconds: 60.5 }, { ...good, pausedTotal: -1 },
    { ...good, pausedAt: 1, pausedTotal: 0 }, { ...good, pausedAt: 'soon' }]) {
    assert.equal(sanitizeExamClock(hostile), null, JSON.stringify(hostile));
  }
  // Extra keys are dropped: the shape that comes back is the shape the model documents.
  assert.deepEqual(Object.keys(sanitizeExamClock({ ...good, evil: '<img src=x onerror=alert(1)>' })),
    ['mode', 'startedAt', 'durationSeconds', 'pausedAt', 'pausedTotal']);
});

test('pause and resume are idempotent and remove exactly the paused span', () => {
  const clock = examClockSeconds({ mode: 'countdown', minutes: 10, now: 0 });
  assert.equal(examClockElapsed(clock, 30_000), 30);
  const paused = pauseExamClock(clock, 40_000);
  assert.equal(paused.pausedAt, 40_000);
  assert.equal(examClockElapsed(paused, 90_000), 40, 'time does not run while paused');
  assert.deepEqual(pauseExamClock(paused, 70_000), paused, 'a double tap must not restart the pause');
  const resumed = resumeExamClock(paused, 100_000);
  assert.equal(resumed.pausedAt, null);
  assert.equal(resumed.pausedTotal, 60_000);
  assert.equal(examClockElapsed(resumed, 130_000), 70, 'the paused minute is excluded for good');
  assert.deepEqual(resumeExamClock(clock, 200_000), clock, 'resuming a running clock changes nothing');
  assert.deepEqual(resumeExamClock(paused, 20_000), paused, 'a clock cannot run backwards');
  assert.deepEqual(pauseExamClock(clock, -5), clock);
});

test('the countdown state is exact at the boundary and the hidden clock still expires', () => {
  const clock = examClockSeconds({ mode: 'countdown', minutes: 2, now: 0 });
  const state = examClockState(clock, 30_000);
  assert.equal(state.elapsed, 30);
  assert.equal(state.remaining, 90);
  assert.equal(state.label, '01:30');
  assert.equal(state.expired, false);
  assert.equal(examClockState(clock, 120_000).expired, true, 'auto-submit fires exactly at the deadline');
  assert.equal(examClockState(clock, 600_000).remaining, 0, 'remaining never goes negative');
  const hidden = examClockSeconds({ mode: 'off', minutes: 1, now: 0 });
  assert.equal(examClockState(hidden, 61_000).expired, true, 'answer 61: auto-submit works with the timer off');
  const stopwatch = examClockSeconds({ mode: 'elapsed', minutes: 5, now: 0 });
  const running = examClockState(stopwatch, 45_000);
  assert.equal(running.remaining, null, 'count-up has no deadline');
  assert.equal(running.label, '00:45');
  assert.equal(running.expired, false, 'count-up never auto-submits');
});

test('a stored attempt record reads through the same clock model', () => {
  // exam/attempts.js used to carry its own copy of this arithmetic. One scope can hold only one
  // `examClockState`, so the model below is now the single owner — which means it must still read the
  // attempt shape (`timerMode`, no pause fields) exactly as the deleted copy did.
  const attempt = { timerMode: 'countdown', startedAt: 1_000, durationSeconds: 3_600 };
  const state = examClockState(attempt, 31_000);
  assert.equal(state.elapsed, 30);
  assert.equal(state.remaining, 3_570);
  assert.equal(state.label, '59:30');
  assert.equal(state.expired, false);
  assert.equal(examClockState(attempt, 3_601_000).expired, true);
  assert.equal(examClockState({ timerMode: 'elapsed', startedAt: 0, durationSeconds: null }, 70_000).label, '01:10');
});

test('clock labels never show a partial minute as a bare number', () => {
  assert.equal(formatExamClock(0), '00:00');
  assert.equal(formatExamClock(9), '00:09');
  assert.equal(formatExamClock(60), '01:00');
  assert.equal(formatExamClock(3_599), '59:59');
  assert.equal(formatExamClock(3_600), '01:00:00');
  assert.equal(formatExamClock(3_661), '01:01:01');
  for (const hostile of [-10, NaN, undefined, null, 'x']) assert.equal(formatExamClock(hostile), '00:00');
});

test('section budgets are derived honestly and always add up to the clock', () => {
  const clock = examClockSeconds({ mode: 'countdown', minutes: 90, now: 0 });
  const questions = [
    ...Array.from({ length: 15 }, (_, i) => ({ id: `l${i}`, section: 'Listening' })),
    ...Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, section: 'Reading' }))
  ];
  const budgets = examSectionBudgets(clock, questions);
  assert.deepEqual(budgets.map(row => row.section), ['Listening', 'Reading']);
  assert.equal(budgets.reduce((sum, row) => sum + row.seconds, 0), 5_400, 'no second of the exam is lost or invented');
  assert.ok(budgets[1].seconds > budgets[0].seconds, 'the larger section gets the larger share');
  assert.deepEqual(examSectionBudgets(clock, []), [], 'no structure, no invented sections');
  const flat = examSectionBudgets(clock, [{ id: 'a' }, { id: 'b' }]);
  assert.equal(flat.length, 1, 'unlabelled items form one bucket instead of a division by zero');
  assert.equal(examSectionBudgets(examClockSeconds({ mode: 'elapsed', minutes: 10, now: 0 }), questions).length, 0,
    'a stopwatch has no per-section deadline to show');
  // A section's window is CUMULATIVE: Listening runs 0..2025, Reading 2025..5400. Reading used to
  // be measured against its own 3375 s slice alone, so it read "over budget" from the moment the
  // paper opened and its deadline was 3375 instead of the end of the paper.
  const listening = examSectionState(clock, budgets, 'Listening', 3_000_000);
  assert.equal(listening.over, true, 'Listening ended at 2025 s, so 3000 s is past it');
  assert.equal(listening.remainingSeconds, 0, 'a section past its deadline has no time left, not a negative number');
  const reading = examSectionState(clock, budgets, 'Reading', 3_000_000);
  assert.equal(reading.over, false, 'Reading runs to the end of the paper, and 3000 s is inside it');
  assert.equal(reading.label, '40:00', '5400 s paper end minus 3000 s elapsed');
  assert.equal(examSectionState(clock, budgets, 'Reading', 5_000_000).over, false,
    'the last section is not over until the paper itself is');
  assert.equal(examSectionState(clock, budgets, 'Reading', 5_600_000).over, true,
    'past the end of the paper the section is over, and that is said, not hidden');
  assert.equal(examSectionState(clock, budgets, 'Writing', 0), null, 'an unknown section is not guessed at');
  assert.equal(budgets.reduce((sum, row) => sum + row.seconds, 0),
    examSectionState(clock, budgets, budgets.at(-1).section, 0).budgetSeconds
      + budgets.slice(0, -1).reduce((sum, row) => sum + row.seconds, 0),
    'the last section ends where the paper does');
});

test('section budgets divide the clock over the same scorable population the duration was sized from', () => {
  const clock = examClockSeconds({ mode: 'countdown', minutes: 60, now: 0 });
  const questions = [
    ...Array.from({ length: 10 }, (_, i) => ({ id: `r${i}`, section: 'Reading' })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, section: 'Writing' }))
  ];
  // Every Writing item is exempt (no usable key): the 60-minute default was derived from the ten
  // scorable Reading items, so Reading must get the whole clock rather than half of it.
  const scorableIds = new Set(questions.slice(0, 10).map(question => question.id));
  const budgets = examSectionBudgets(clock, questions, scorableIds);
  assert.deepEqual(budgets.map(row => [row.section, row.seconds]), [['Reading', 3600], ['Writing', 0]],
    'a section carrying no scorable item is not handed a share of a clock sized without it');
  assert.equal(budgets.reduce((sum, row) => sum + row.seconds, 0), 3600, 'still exactly the clock');
  assert.deepEqual(examSectionBudgets(clock, questions).map(row => row.seconds), [1800, 1800],
    'without key information the caller still gets the every-question split');
  const unscorable = examSectionBudgets(clock, questions, new Set());
  assert.deepEqual(unscorable.map(row => row.seconds), [1800, 1800],
    'an all-exempt paper falls back instead of dividing by zero');
});

/* ------------------------------------------------------------------- view */

function makeContainer() {
  const writes = [];
  const events = [];
  const children = new Map();
  const child = selector => {
    if (!children.has(selector)) children.set(selector, makeContainer());
    return children.get(selector);
  };
  return {
    writes, events, children, dataset: {}, value: 'all', isConnected: true,
    get innerHTML() { return writes[writes.length - 1] ?? ''; },
    set innerHTML(value) { writes.push(String(value)); },
    get outerHTML() { return this._outer ?? ''; },
    set outerHTML(value) { this._outer = String(value); writes.push(String(value)); },
    get textContent() { return this._text ?? ''; },
    set textContent(value) { this._text = String(value); },
    focus() { this.focusCount = (this.focusCount || 0) + 1; },
    scrollIntoView() {},
    classList: { toggled: [], toggle(name, on) { this.toggled.push([name, on]); } },
    setAttribute() {},
    addEventListener: (type, fn) => events.push({ type, fn }),
    fire(type) { const hit = this.events.filter(event => event.type === type).pop(); hit?.fn({ detail: 1 }); },
    // The search box starts empty: an 'all' query would filter the catalogue to nothing, exactly as
    // it would in a browser.
    querySelector: selector => {
      const node = child(selector);
      if (selector === '#exam-search') node.value = '';
      return node;
    },
    querySelectorAll: selector => [child(selector)]
  };
}

function makeController({ now = 0, mode = 'countdown', minutes = '45' } = {}) {
  const ticks = [];
  let current = now;
  const cleared = [];
  const controller = app.createExamController({
    storage: app.memorySafeStorage(),
    isEnglish: () => false,
    isView: () => true,
    toast: (message) => (controller.toasts || (controller.toasts = [])).push(message),
    navigate: () => {},
    redraw: () => {},
    clock: () => current,
    timers: {
      setInterval: (callback) => { ticks.push(callback); return ticks.length; },
      clearInterval: (handle) => cleared.push(handle)
    }
  });
  controller.advance = ms => { current += ms; };
  controller.tickHandles = ticks;
  controller.cleared = cleared;
  return controller;
}

test('the practice screen offers a real timer choice and names where the default came from', async () => {
  const controller = makeController();
  const ids = await listIds(controller);
  const { detail } = await openPaper(controller, ids[0]);
  const written = detail.writes.join('\n');
  assert.match(written, /id="exam-timer-mode"/, 'the learner must be able to choose the mode');
  assert.match(written, /id="exam-timer-minutes"/, 'the duration must be adjustable (answer 61 C)');
  assert.match(written, /value="countdown"[\s\S]*value="elapsed"[\s\S]*value="off"/,
    'all three modes are offered: countdown, count-up and hidden');
  assert.match(written, /60 giây\/câu/, 'the derived default must say it is derived, not official');
  assert.match(written, /KHÔNG phải thời lượng thi chính thức/, 'no false claim of an official duration');
  assert.ok(!/Không bấm giờ ·/.test(written), 'the view no longer advertises an untimed practice');
});

test('an out-of-range duration is refused with a reason and starts nothing', async () => {
  const controller = makeController();
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  const writesBefore = region.writes.length;
  armedSetup(region, { minutes: '900' });
  region.querySelector('#exam-practice-start').fire('click');
  assert.match(region.children.get('#exam-clock-setup-status').textContent, /1 đến 360/,
    'the learner is told the accepted range instead of getting a clamped deadline');
  assert.equal(region.writes.length, writesBefore, 'a refused duration must not start an attempt');
  for (const hostile of ['', '  ', '1.5', '-4', 'abc', '361', '0']) {
    armedSetup(region, { minutes: hostile });
    region.querySelector('#exam-practice-start').fire('click');
    assert.equal(region.writes.length, writesBefore, `${hostile} must also be refused`);
  }
});

async function listIds(controller) {
  const container = makeContainer();
  await controller.renderList(container);
  return [...container.children.get('#exam-list').innerHTML.matchAll(/data-exam-open="([^"]+)"/g)].map(m => m[1]);
}

// The paper is opened the way the app opens it — a click on the list card — so `selectedExamId` is
// set by the controller itself instead of by a test-only back door.
async function openPaper(controller, id) {
  const list = makeContainer();
  await controller.renderList(list);
  const button = list.children.get('#exam-list').children.get('[data-exam-open]');
  button.dataset.examOpen = id;
  button.fire('click');
  const detail = makeContainer();
  await controller.renderDetail(detail);
  return { detail, region: detail.children.get('.exam-practice') };
}

// querySelector (not the children map) so a control the view has not read yet still exists when the
// test sets it — the same node the view will read a moment later.
function armedSetup(region, { mode = 'countdown', minutes = '45' } = {}) {
  region.querySelector('#exam-timer-mode').value = mode;
  region.querySelector('#exam-timer-minutes').value = minutes;
}

test('starting a countdown runs one ticker that updates only the clock text', async () => {
  const controller = makeController();
  const ids = await listIds(controller);
  const { detail, region } = await openPaper(controller, ids[0]);
  const writesBefore = region.writes.length;
  armedSetup(region);
  region.querySelector('#exam-practice-start').fire('click');
  // The practice region is replaced by outerHTML, so the new paint lands on the region node.
  assert.ok(region.writes.length > writesBefore, 'starting the attempt paints the question view');
  assert.match(region.outerHTML, /id="exam-clock"/, 'the question view carries the clock strip');
  const clockNode = region.querySelector('#exam-clock');
  assert.equal(controller.tickHandles.length, 1, 'exactly one interval is created');
  const before = region.writes.length;
  controller.advance(1_000);
  controller.tickHandles[0]();
  assert.match(clockNode._text ?? '', /^\d{2}:\d{2}$/, `the label is a clock, got ${clockNode._text}`);
  assert.equal(region.writes.length, before, 'a tick must not re-render the paper and steal focus');
  assert.equal(controller.tickHandles.length, 1, 'a tick never stacks a second interval');
});

test('warnings are announced once, and expiry submits the paper by itself', async () => {
  const controller = makeController();
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  armedSetup(region, { minutes: '5' });
  region.querySelector('#exam-practice-start').fire('click');
  const status = region.querySelector('#exam-clock-status');
  const tick = () => controller.tickHandles[controller.tickHandles.length - 1]();
  controller.advance(180_000); tick();
  const twoMinute = status.textContent;
  assert.match(twoMinute, /Còn hai phút/, 'the two-minute event is announced (WCAG 4.1.3 events, not seconds)');
  controller.advance(60_000); tick();
  assert.equal(status.textContent, twoMinute, 'the ticking clock is not re-announced every second');
  controller.advance(30_000); tick();
  assert.match(status.textContent, /ba mươi giây/, 'the final warning is announced');
  controller.advance(30_000); tick();
  assert.match(status.textContent, /nộp tự động/, 'the automatic submission is announced');
  // The save path is async (`persistExamResults`), so the summary paint lands a tick later. A test that
  // asserted immediately would be asserting the clock, not the submission.
  await new Promise(resolve => setTimeout(resolve, 0));
  const painted = region.writes[region.writes.length - 1];
  assert.match(painted, /Kết quả luyện đề|exam-submission-summary/, 'the paper is submitted and the summary shown');
  assert.ok(controller.cleared.length >= 1, 'the interval is cleared when the attempt ends');
});

test('pause freezes the readout and resume restarts the same ticker', async () => {
  const controller = makeController();
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  armedSetup(region, { minutes: '30' });
  region.querySelector('#exam-practice-start').fire('click');
  const clockNode = region.querySelector('#exam-clock');
  const tick = () => controller.tickHandles[controller.tickHandles.length - 1]();
  controller.advance(60_000); tick();
  const atOneMinute = clockNode._text;
  region.querySelector('#exam-clock-pause').fire('click');
  controller.advance(600_000); tick();
  assert.equal(clockNode._text, atOneMinute, 'a paused clock must not move, however much later the tick runs');
  region.querySelector('#exam-clock-pause').fire('click');
  controller.advance(60_000);
  controller.tickHandles[controller.tickHandles.length - 1]();
  assert.notEqual(clockNode._text, atOneMinute, 'resuming continues the same clock, not a new one');
});

test('a hidden clock keeps its pause control, and pausing freezes the deadline behind it', async () => {
  // PR #121: `mode: 'off'` hid the readout and took the pause button with it. The hidden clock is not
  // an untimed practice — it still expires (answer 61 F) — so removing the only pause control left a
  // learner who chose "no timer shown" with a deadline they could neither see nor stop. Hiding is a
  // display choice; pause and resume belong to the bar in every mode.
  const controller = makeController({ mode: 'off' });
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  armedSetup(region, { mode: 'off', minutes: '1' });
  region.querySelector('#exam-practice-start').fire('click');

  // The markup assertion is the regression: the fake container's querySelector invents a node for any
  // selector, so clicking `#exam-clock-pause` would "work" even if the button were never rendered.
  assert.match(region.outerHTML, /id="exam-clock-pause"/,
    'the pause control is rendered even when the clock is hidden');
  assert.match(region.outerHTML, /Đồng hồ ẩn/, 'what `off` hides is the readout, not the bar');
  assert.match(region.outerHTML, /·:·/, 'the hidden readout is the placeholder, not a countdown');
  const pauseButton = region.querySelector('#exam-clock-pause');
  assert.ok(pauseButton.events.some(event => event.type === 'click'),
    'and the rendered control is actually bound, not just present in the markup');

  const tick = () => controller.tickHandles[controller.tickHandles.length - 1]();
  controller.advance(30_000);
  tick();
  pauseButton.fire('click');
  // Paused: 90 more seconds pass without the attempt reaching its 60-second deadline.
  controller.advance(90_000);
  tick();
  assert.ok(!(controller.toasts || []).some(message => /Hết giờ/.test(message)),
    'a paused hidden clock never reaches its deadline, however long the pause lasts');

  pauseButton.fire('click');
  controller.advance(61_000);
  tick();
  assert.ok((controller.toasts || []).some(message => /Hết giờ/.test(message)),
    'resuming restarts the same deadline, and expiry still submits the paper');
  await new Promise(resolve => setTimeout(resolve, 0));
  const painted = region.writes[region.writes.length - 1];
  assert.match(painted, /Kết quả luyện đề|exam-submission-summary/,
    'the hidden-clock attempt finishes exactly as a visible one does');
});

test('leaving the paper stops the painting but keeps the deadline', async () => {
  // The ticker used to stop entirely on detach. That looked safe and cost the learner their result: going
  // back to the archive at 00:10 left, and nothing ever submitted the attempt — and while it sat there the
  // clock was visibly frozen, so leaving the paper bought free thinking time.
  // The contract now: a detached region is never written to, the deadline stays live, expiry still submits,
  // and the interval is released once the attempt is over.
  const controller = makeController();
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  armedSetup(region, { minutes: '1' });
  region.querySelector('#exam-practice-start').fire('click');
  const tick = () => controller.tickHandles[controller.tickHandles.length - 1]();
  const writesBefore = region.writes.length;
  const textsBefore = new Map([...region.children].map(([selector, node]) => [selector, node._text ?? '']));
  region.isConnected = false;

  controller.advance(30 * 1000);
  tick();
  assert.equal(region.writes.length, writesBefore, 'a detached region is not repainted');
  for (const [selector, node] of region.children) {
    assert.equal(node._text ?? '', textsBefore.get(selector), `detached ${selector} must not change text`);
  }
  assert.equal(controller.cleared.length, 0, 'the deadline stays armed while the learner is away');
  assert.ok(!(controller.toasts || []).some(message => /Hết giờ/.test(message)), 'not expired yet');

  controller.advance(61 * 1000);
  tick();
  assert.ok((controller.toasts || []).some(message => /Hết giờ/.test(message)),
    'expiry must still submit the paper the learner walked away from');
  const toastsAfterSubmit = (controller.toasts || []).length;

  // A submitted attempt must not tick on: the interval releases itself, and it must not submit twice.
  tick();
  tick();
  assert.ok(controller.cleared.length >= 1, 'a finished attempt leaves no running interval');
  assert.equal((controller.toasts || []).length, toastsAfterSubmit, 'the paper is submitted once, not per tick');

  // And coming back shows the finished paper, not a live question with an expired clock.
  region.isConnected = true;
  await new Promise(resolve => setTimeout(resolve, 0));          // the save path is async
  const back = makeContainer();
  await controller.renderDetail(back);
  const painted = (back.children.get('.exam-practice').writes.slice(-1)[0] ?? '')
    + (back.writes.slice(-1)[0] ?? '');
  assert.match(painted, /exam-submission-summary|Kết quả luyện đề/,
    'the attempt was graded and recorded, not left in progress: ' + painted.slice(0, 160));
});

test('a countdown that walks past a threshold still announces it once, in urgency order', async () => {
  // `state.remaining === 120` was an equality test on a value a one-second tick skips: at elapsed 179 the
  // remaining time is 121, at 181 it is 119, so the two-minute warning never fired. Worse for a slow tab,
  // a jump from 130 to 20 crossed both lines and announced neither.
  const controller = makeController();
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  armedSetup(region, { minutes: '5' });
  region.querySelector('#exam-practice-start').fire('click');
  const status = () => region.querySelector('#exam-clock-status')._text;

  controller.advance((5 * 60 - 119) * 1000);        // remaining 119: past the two-minute line, not the 30
  controller.tickHandles[controller.tickHandles.length - 1]();
  assert.match(status(), /Còn hai phút/, 'a skipped-over threshold is still announced');
  assert.ok(!/ba mươi giây/.test(status()), 'thirty seconds has not happened yet');

  controller.advance(90 * 1000);                     // remaining 29: crosses thirty too
  controller.tickHandles[controller.tickHandles.length - 1]();
  assert.match(status(), /Còn ba mươi giây/, 'the second threshold is announced in its own right');

  const before = status();
  controller.advance(1000);
  controller.tickHandles[controller.tickHandles.length - 1]();
  assert.equal(status(), before, 'each warning is announced once, not every tick');
});

test('count-up mode is not blocked by the duration field it disables', async () => {
  // Type 900 in countdown, switch to elapsed (which disables that field), press Start: the app refused with
  // "Duration must be a whole number of minutes from 1 to 360", pointing at an input the learner could not
  // edit without switching modes back. Count-up has no deadline, so the disabled field is not consulted.
  const controller = makeController();
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  armedSetup(region, { mode: 'elapsed', minutes: '900' });
  region.querySelector('#exam-practice-start').fire('click');
  assert.equal(region.querySelector('#exam-clock-setup-status')._text || '', '', 'no refusal, no stale validation');
  assert.ok(controller.tickHandles.length >= 1, 'the attempt started, and a clock is running to time it');
});

test('a countdown duration out of range is still refused, in the mode that honours it', async () => {
  // The negative control for the rule above: relaxing count-up must not relax the modes that submit at the
  // number the learner typed.
  for (const mode of ['countdown', 'off']) {
    const controller = makeController();
    const ids = await listIds(controller);
    const { region } = await openPaper(controller, ids[0]);
    armedSetup(region, { mode, minutes: '900' });
    region.querySelector('#exam-practice-start').fire('click');
    assert.match(region.querySelector('#exam-clock-setup-status')._text || '', /số nguyên phút từ 1 đến 360/,
      `${mode} must still validate the duration`);
    assert.equal(controller.tickHandles.length, 0, `${mode} must not start on an unusable deadline`);
  }
});

test('the deadline is enforced before a pause or an answer changes the attempt', async () => {
  // Reopening an expired paper used to show `00:00` and still accept clicks for another tick. Pressing
  // Pause was worse: freezing an expired clock cancelled the tick that would have submitted the attempt,
  // so the paper stayed "in progress" forever with no interval left to end it.
  const controller = makeController();
  const ids = await listIds(controller);
  const { region } = await openPaper(controller, ids[0]);
  armedSetup(region, { minutes: '1' });
  region.querySelector('#exam-practice-start').fire('click');
  controller.advance(61 * 1000);                     // expired, and no tick has run yet
  region.querySelector('#exam-clock-pause').fire('click');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.ok((controller.toasts || []).some(message => /Hết giờ/.test(message)),
    'pausing past the deadline submits the paper instead of freezing the clock');
  assert.ok(controller.cleared.length >= 1, 'the interval that would never have fired is released');
  assert.match(region.writes[region.writes.length - 1] ?? '', /exam-submission-summary|Kết quả luyện đề/,
    'the attempt is graded and shown as finished');

  // A late answer is refused the same way: the last thing typed after 00:00 cannot be graded as if it
  // arrived in time.
  const second = makeController();
  const { region: region2 } = await openPaper(second, ids[0]);
  armedSetup(region2, { minutes: '1' });
  region2.querySelector('#exam-practice-start').fire('click');
  second.advance(61 * 1000);
  const choice = region2.querySelector('[data-practice-choice]');
  choice.dataset.practiceChoice = 'a';
  const writesBefore = region2.writes.length;
  choice.fire('click');
  await new Promise(resolve => setTimeout(resolve, 0));           // grading and saving are async
  assert.notEqual(region2.writes.length, writesBefore, 'the expired paper was submitted, so the view changed');
  assert.ok((second.toasts || []).some(message => /Hết giờ/.test(message)), 'and the learner was told why');
});

// Two live attempts, two deadlines (src/app/exam/exam-clock.js createClockRegistry, exam/exam-view.js).
//
// Reported on PR #120 as [P1]: the ticker handle was controller-wide, and `startClockTicker()` began with
// `stopClockTicker()`. Leaving paper A keeps its clock running by design, so opening paper B cancelled A's
// ONLY deadline callback — A stayed `in-progress` and never auto-submitted, in hidden-clock mode too. The
// registry is a unit so this contract is testable without a browser: AGENTS_LOG 43 is precisely "a green run
// that cannot reach the browser is not a green run", and a defect like this one is invisible to a suite that
// can only ever have one paper open.

test('the clock registry keeps one callback per attempt instead of one per controller', () => {
  const started = [];
  const cleared = [];
  const registry = app.createClockRegistry({
    tickMs: 1000,
    setInterval: (fn, ms) => { started.push({ fn, ms }); return started.length; },
    clearInterval: handle => cleared.push(handle),
  });
  const a = { id: 'a' }, b = { id: 'b' };
  let aTicks = 0, bTicks = 0;

  assert.equal(registry.sync(a, () => { aTicks += 1; }), true, 'the first attempt creates an interval');
  assert.equal(registry.sync(b, () => { bTicks += 1; }), true, 'the second attempt ADDS one, taking none away');
  assert.equal(started.length, 2, 'two live attempts, two intervals');
  assert.equal(cleared.length, 0, 'opening the second paper cleared nothing');

  // A re-render of the same attempt swaps the closures it paints through — the DOM node was replaced, so the
  // old `tick` refers to a detached region — without stacking or restarting an interval.
  let repaints = 0;
  assert.equal(registry.sync(a, () => { aTicks += 1; repaints += 1; }), false, 'a redraw does not create one');
  assert.equal(started.length, 2, 'still two intervals after a rebind');
  started[0].fn();
  assert.equal(aTicks, 1, 'and the NEW closure is the one that runs');
  assert.equal(repaints, 1);

  assert.equal(registry.stop(b), true, 'stopping a live attempt releases its interval');
  assert.equal(registry.stop(b), false, 'stopping it twice is inert, so callers need not track state');
  assert.equal(registry.stop({ id: 'never registered' }), false, 'an unknown session is inert');
  started[0].fn();
  assert.equal(aTicks, 2, 'the remaining attempt still ticks after the other was stopped');
  assert.deepEqual(cleared, [2]);

  registry.stopAll();
  assert.equal(registry.size(), 0, 'teardown releases everything');
  assert.equal(registry.has(a), false);
});

test('a second paper cannot cancel the deadline of the first one', async () => {
  const controller = makeController();
  const ids = await listIds(controller);
  const { region: regionA } = await openPaper(controller, ids[0]);
  armedSetup(regionA, { minutes: '1' });
  regionA.querySelector('#exam-practice-start').fire('click');
  assert.equal(controller.tickHandles.length, 1, 'paper A has its deadline callback');

  // Forty seconds in — while A is still running — the learner opens a second paper and starts it.
  controller.advance(40 * 1000);
  const { region: regionB } = await openPaper(controller, ids[1]);
  armedSetup(regionB, { minutes: '1' });
  regionB.querySelector('#exam-practice-start').fire('click');

  assert.equal(controller.tickHandles.length, 2, 'paper B installed its own callback');
  assert.equal(controller.cleared.length, 0,
    'and opening B took nothing away from A: A is still in progress off-screen, and its interval is its only route to auto-submit');

  // A's deadline has passed (100s since it started, 60s allowed); B has 20 seconds left.
  controller.advance(25 * 1000);
  const live = controller.tickHandles.filter((_, index) => !controller.cleared.includes(index + 1));
  assert.equal(live.length, 2, 'both attempts are still scheduled');
  for (const tick of live) tick();

  const expired = (controller.toasts || []).filter(message => /Hết giờ|Time is up/.test(message));
  assert.equal(expired.length, 1,
    `exactly the attempt that ran out was submitted, got ${JSON.stringify(controller.toasts)}`);
  const readoutB = regionB.querySelector('.exam-clock-readout');
  assert.ok(readoutB, 'paper B still shows a clock');
  assert.notEqual(readoutB.textContent, '00:00', 'B is not expired: 20 seconds remain and it stays active');
});
