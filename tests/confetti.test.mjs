// Behaviour of ui/confetti.js (extracted from createApp, A4). Runs the real module
// against minimal DOM stubs; no browser. Negative controls are included: a
// reduced-motion user and a superseded animation must not leave canvases behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const modulePath = path.join(here, '..', 'src', 'app', 'ui', 'confetti.js');

function installDom({ reduced = false, withDocument = true } = {}) {
  const frames = [];
  const layer = { removed: 0, remove() { this.removed++; } };
  const canvases = [];
  const makeCanvas = () => {
    const c = {
      className: '', width: 0, height: 0, removed: false, attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      remove() { this.removed = true; },
      getContext() { return { clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, fillRect() {}, set fillStyle(_) {} }; },
    };
    canvases.push(c);
    return c;
  };
  globalThis.window = { innerWidth: 300, innerHeight: 200 };
  globalThis.matchMedia = () => ({ matches: reduced });
  globalThis.performance = { now: () => 0 };
  globalThis.requestAnimationFrame = fn => { frames.push(fn); return frames.length; };
  if (withDocument) {
    globalThis.document = {
      querySelector: sel => (sel === '.confetti-layer' ? layer : null),
      createElement: () => makeCanvas(),
      body: { append(c) { this.appended = c; } },
    };
  } else {
    delete globalThis.document;
  }
  return { frames, canvases, layer };
}

test('confetti: reduced-motion users get no canvas and no frame loop', async () => {
  const dom = installDom({ reduced: true });
  const { launchConfetti } = await import(pathToFileURL(modulePath).href + '?reduced');
  launchConfetti();
  assert.equal(dom.canvases.length, 0);
  assert.equal(dom.frames.length, 0);
});

test('confetti: without a document nothing is attempted', async () => {
  const dom = installDom({ withDocument: false });
  const { launchConfetti } = await import(pathToFileURL(modulePath).href + '?nodoc');
  launchConfetti();
  assert.equal(dom.canvases.length, 0);
});

test('confetti: a second launch invalidates the first frame loop and removes its canvas', async () => {
  const dom = installDom();
  const { launchConfetti } = await import(pathToFileURL(modulePath).href + '?twice');
  launchConfetti();
  const first = dom.canvases[0];
  const firstFrame = dom.frames[0];
  launchConfetti();
  assert.equal(dom.layer.removed, 2, 'each launch removes any existing layer first (one call per launch)');
  // Run the superseded frame: it must remove its own canvas and draw nothing more.
  firstFrame(10);
  assert.equal(first.removed, true, 'superseded animation removes its canvas');
  assert.equal(dom.frames.length, 2, 'a superseded frame does not schedule another frame');
});

test('confetti: the animation ends and removes its canvas after 2200 ms', async () => {
  const dom = installDom();
  const { launchConfetti } = await import(pathToFileURL(modulePath).href + '?ends');
  launchConfetti();
  const canvas = dom.canvases[0];
  dom.frames[0](2300);
  assert.equal(canvas.removed, true);
  assert.equal(dom.frames.length, 1, 'no further frame after the end time');
});
