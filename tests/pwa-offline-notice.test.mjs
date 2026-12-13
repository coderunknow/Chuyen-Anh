// The offline-setup notice follows the interface language.
//
// The notice is appended to the document body, OUTSIDE the app root, so the
// module's localizer cannot reach it and the app's redraw does not touch it.
// It therefore writes its own copy, in the page's own language. Two ways that
// could go wrong, and both were real:
//
//   * the copy was chosen once, when the notice was created, so a learner who
//     changed the language afterwards read a notice in the old language;
//   * a second failure returned early without touching the existing notice,
//     so the message stayed as it was.
//
// These tests drive the notice with a fake document: the real one is only
// reachable in a browser, and what is being checked here is which words the
// notice carries, not how it is styled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

// The smallest document the notice needs: an element with children, a
// query for a tag, and a body to append to.
function fakeDocument(language = 'vi') {
  const make = (tag) => {
    const node = {
      tagName: tag,
      id: '',
      className: '',
      type: '',
      textContent: '',
      disabled: false,
      children: [],
      listeners: {},
      setAttribute() {},
      append(...kids) { node.children.push(...kids); },
      addEventListener(type, handler) { node.listeners[type] = handler; },
      querySelector(selector) {
        return node.children.find(child => child.tagName === selector) || null;
      }
    };
    return node;
  };
  const documentElement = { lang: language };
  const body = make('body');
  const document = {
    documentElement,
    body,
    created: [],
    createElement(tag) {
      const node = make(tag);
      document.created.push(node);
      return node;
    },
    getElementById(id) {
      if (document.notice && document.notice.id === id) return document.notice;
      return null;
    }
  };
  // The notice the module appends is the one the fake document hands back.
  const originalAppend = body.append;
  body.append = (...nodes) => {
    originalAppend(...nodes);
    document.notice = nodes[0];
  };
  return document;
}

async function withDocument(document, run) {
  const previous = globalThis.document;
  globalThis.document = document;
  try {
    await run();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

// A global, replaced for the length of a test. `navigator` is a getter in
// Node, so it cannot simply be assigned.
function stubGlobal(name, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return () => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else delete globalThis[name];
  };
}

const { showOfflineSetupNotice } = await import(url('app/pwa-updates.js'));

test('the notice is written in the interface language', async () => {
  const document = fakeDocument('en');
  await withDocument(document, () => showOfflineSetupNotice());
  const notice = document.getElementById('pwa-offline-notice');
  assert.ok(notice, 'the notice is on screen');
  const message = notice.querySelector('span');
  const retry = notice.querySelector('button');
  assert.match(message.textContent, /offline copy could not be saved/,
    'the English page gets the English message');
  assert.equal(retry.textContent, 'Try again');
});

test('a Vietnamese page gets the Vietnamese notice', async () => {
  const document = fakeDocument('vi');
  await withDocument(document, () => showOfflineSetupNotice());
  const notice = document.getElementById('pwa-offline-notice');
  assert.match(notice.querySelector('span').textContent, /Không thể lưu bản offline/);
  assert.equal(notice.querySelector('button').textContent, 'Thử lại');
});

test('the notice follows the interface language when it changes', async () => {
  // The learner switches the interface language. The notice is outside the
  // app root, so nothing redraws it: the copy has to be refreshed by the
  // language watcher. The watcher is registered when the module is loaded,
  // so the module is loaded again here with a fake document and a fake
  // observer, and the observer's callback is the one that has to do the
  // work. Calling showOfflineSetupNotice() directly would test the refresh
  // and not the watcher that triggers it.
  const document = fakeDocument('en');
  const observers = [];
  const restore = [
    stubGlobal('document', document),
    stubGlobal('navigator', {
      serviceWorker: {
        addEventListener() {},
        register: () => Promise.resolve(null),
        getRegistration: () => Promise.resolve(null)
      }
    }),
    stubGlobal('location', { protocol: 'https:', href: 'https://example.test/index.html' }),
    stubGlobal('MutationObserver', class {
      constructor(callback) { observers.push(callback); }
      observe() {}
    })
  ];
  try {
    // A fresh copy of the module: the one at the top of this file was loaded
    // without a document, so it never registered the watcher.
    const loaded = await import(`${url('app/pwa-updates.js')}?language-watcher=1`);
    loaded.showOfflineSetupNotice();
    const notice = document.getElementById('pwa-offline-notice');
    const retry = notice.querySelector('button');
    assert.ok(observers.length, 'the module watches the document language');
    // The retry is in flight when the language changes: the notice is
    // refreshed, and the button keeps its state.
    retry.disabled = true;
    document.documentElement.lang = 'vi';
    for (const callback of observers) callback();
    assert.match(notice.querySelector('span').textContent, /Không thể lưu bản offline/,
      'the notice now speaks the new interface language');
    assert.equal(retry.textContent, 'Thử lại');
    assert.equal(notice.querySelector('button'), retry, 'the same button is refreshed, not replaced');
    assert.equal(typeof retry.listeners.click, 'function', 'the retry handler survives the refresh');
    assert.equal(retry.disabled, true, 'the disabled state survives the refresh');
  } finally {
    for (const undo of restore) undo();
  }
});

test('a second failure refreshes the notice instead of leaving it alone', async () => {
  const document = fakeDocument('en');
  await withDocument(document, () => showOfflineSetupNotice());
  const notice = document.getElementById('pwa-offline-notice');
  const created = document.created.length;
  document.documentElement.lang = 'vi';
  await withDocument(document, () => showOfflineSetupNotice());
  assert.match(notice.querySelector('span').textContent, /Không thể lưu bản offline/);
  assert.equal(document.created.length, created, 'no second notice was built');
  assert.equal(document.getElementById('pwa-offline-notice'), notice, 'the same notice is on screen');
});
