// Boot-failure recovery (regression for the blank-main-pane / indefinite-splash class).
//
// The defect this pins, measured on the pre-fix tree: `createApp` replaces #app's
// children only after the vocabulary has loaded. Any error thrown between the first
// module statement and the shell render left the learner on the
// "Đang tải kho từ vựng…" splash for as long as the tab stayed open, with an empty
// document as the only explanation. A synthetic `throw` in renderShell reproduced it
// with contentChildren=0 and loading=true after 3 s; the splash never gave way.
//
// Two layers of proof:
//   1. Static: the built page must carry a recovery panel that no application code has
//      to produce (it lives outside #app and its watcher is a classic script), and the
//      application must announce boot start/failure. These assertions read index.html,
//      so they fail against the pre-fix build.
//   2. Runtime (real browser, page/commit level): three failure classes are injected
//      into the shipped page and the recovery panel must be visible and actionable.
//      The runtime cases are skipped, with a named reason, when no browser is
//      available — never silently passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const require = createRequire(import.meta.url);

test('the built page carries a self-contained boot-recovery panel', () => {
  const recovery = html.match(/<div[^>]*id="boot-recovery"[^>]*>/i);
  assert.ok(recovery, 'index.html must contain the boot-recovery panel');
  // It must be a real alert region, not a decorative div.
  assert.match(recovery[0], /role="alert"/, 'the recovery panel is an alert region');
  assert.match(recovery[0], /hidden/, 'the recovery panel starts hidden');
  // The reload control must be an anchor, so it works when the module script failed.
  assert.match(html, /<a[^>]*id="boot-recovery-reload"[^>]*>/i,
    'the recovery panel offers a reload anchor, not a script-bound button');
});

test('the recovery panel is outside #app, so app code cannot prevent it from showing', () => {
  // Slice the raw markup with HTML comments removed first: the explanatory comment
  // above the panel quotes the app root, and a naive div count would see it.
  const bare = html.replace(/<!--[\s\S]*?-->/g, '');
  const appStart = bare.indexOf('<div id="app"');
  assert.notEqual(appStart, -1, 'the app root exists');
  const recoveryAt = bare.indexOf('id="boot-recovery"');
  assert.ok(recoveryAt > appStart, 'the recovery panel is rendered after the app root');
  // The app root's own closing tag: count forward from #app's opening tag until the
  // div depth returns to zero. That is the structural point — createApp does
  // `root.innerHTML = …` on #app, so anything inside that range is destroyed by a
  // successful boot and absent during a failed one.
  const tags = bare.slice(appStart).match(/<\/?div\b[^>]*>/g) || [];
  let depth = 0;
  let appCloseAt = -1;
  let offset = appStart;
  for (const tag of tags) {
    depth += tag.startsWith('</') ? -1 : 1;
    offset = bare.indexOf(tag, offset) + tag.length;
    if (depth === 0) { appCloseAt = offset; break; }
  }
  assert.ok(appCloseAt > 0, 'the app root has a closing tag');
  assert.ok(recoveryAt > appCloseAt,
    'the recovery panel is a sibling of #app, not one of the children createApp replaces');
});

test('the recovery overlay cannot be transparent, even without color-mix support', () => {
  // `color-mix()` is dropped whole by a browser that does not support it. A single
  // declaration would then leave a fixed overlay with no background at all: the live
  // spinner would animate through the failure panel. The shipped CSS declares an opaque
  // fallback first, so the older Android WebView this app targets still gets a solid
  // surface; the tinted value is the progressive enhancement.
  const css = html.match(/\.boot-recovery\s*\{([^}]*)\}/);
  assert.ok(css, 'index.html must carry the boot-recovery rule');
  const declarations = css[1].split(';').map(part => part.trim()).filter(Boolean);
  const backgrounds = declarations.filter(part => part.startsWith('background:'));
  assert.equal(backgrounds.length, 2,
    'the rule needs exactly one opaque fallback and one color-mix enhancement');
  assert.equal(backgrounds.some(part => /color-mix/i.test(part)), true, 'the enhancement is kept');
  assert.equal(backgrounds.some(part => !/color-mix/i.test(part) && !/transparent/i.test(part)), true,
    'the first background must be opaque so the panel is readable without color-mix');
});

test('the shell carries a classic-script watcher that needs no module to run', () => {
  // A classic <script> (no type="module") before the module script: the module can
  // fail to parse and the watcher still runs.
  const classic = html.match(/<script>\s*\/\/ Boot-stall recovery[\s\S]*?<\/script>/);
  assert.ok(classic, 'the boot-stall watcher is a classic inline script');
  assert.match(classic[0], /chuyen-anh:boot-failed/, 'the watcher listens for a reported boot failure');
  assert.match(classic[0], /chuyen-anh:boot-ready/, 'the watcher stands down when the shell renders');
  assert.match(classic[0], /setTimeout\(function \(\) \{ reveal\(''\); \}, 15000\)/,
    'a stalled boot is revealed by a bounded watcher, not shown for ever');
  // The watcher must not read or write learner storage: it runs when storage may be broken.
  // The interface-language preference is the one exception, and it is a deliberate
  // one: the panel sits outside the app root, so the module's localizer cannot
  // reach it, and the module may be exactly what failed. Reading that single
  // display key tells the panel which language to speak without touching a
  // single byte of learning data.
  assert.doesNotMatch(classic[0], /sessionStorage|indexedDB/,
    'the recovery watcher uses no storage but the language preference');
  assert.doesNotMatch(classic[0], /\.(setItem|removeItem|clear)\s*\(/,
    'the recovery watcher never writes to storage');
  for (const key of ['progress', 'prefs', 'favorites', 'history', 'streak']) {
    assert.doesNotMatch(classic[0], new RegExp(`chuyen-anh\\.${key}\\.`),
      `the recovery watcher never reads the learner ${key} store`);
  }
  const languageRead = classic[0].match(/try\s*\{\s*stored\s*=\s*localStorage\.getItem\(([^)]*)\)/);
  assert.ok(languageRead, 'the language preference is read inside a guard');
  assert.match(languageRead[1], /chuyen-anh\.language\.v1/,
    'the only storage key the watcher reads is the interface-language preference');
  assert.match(classic[0], /catch\s*\([^)]*\)\s*\{\s*stored\s*=\s*null/,
    'a storage that refuses to be read leaves the panel on its default text');
});

test('the application announces boot outcomes to the shell', () => {
  const app = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/i);
  assert.ok(app, 'the built page carries the application module');
  assert.match(app[1], /chuyen-anh:boot-ready/, 'a successful boot dispatches boot-ready');
  assert.match(app[1], /chuyen-anh:boot-failed/, 'a failed boot dispatches boot-failed');
  // The event must carry the message, not the whole error object (a stack can leak paths).
  assert.match(app[1], /detail: error && \(error\.message \|\| String\(error\)\)/,
    'boot-failed carries the message only');
});

// ---------------------------------------------------------------------------
// Runtime: prove the panel actually appears when a real boot fails.
// ---------------------------------------------------------------------------
function loadPlaywright() {
  try { return require('playwright-core'); } catch { return null; }
}
function browserPath() {
  return process.env.BROWSER_EXECUTABLE || null;
}
// @sparticuz/chromium ships the shared libraries the binary needs as a separate
// archive. The browser suites extract them; this test must launch the same way or
// it fails for an environment reason instead of a product one.
async function launchBrowser() {
  const playwrightModule = loadPlaywright();
  const options = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
  // Use the path this module resolved once (see RESOLVED_BROWSER below), never a fresh
  // read of the environment: the skip decision and the launch must agree on which binary
  // is being driven, or the suite skips in an environment that has a browser (or, worse,
  // launches the bundled binary without the libraries it needs).
  const executablePath = RESOLVED_BROWSER || undefined;
  let env = process.env;
  if (executablePath && /sparticuz|\/tmp\/chromium/.test(executablePath)) {
    try {
      const path = require('node:path');
      const bundler = require('@sparticuz/chromium');
      const lambdaFs = require('@sparticuz/chromium/build/lambdafs').default;
      await lambdaFs.inflate(path.join(path.dirname(require.resolve('@sparticuz/chromium')), '../bin/al2023.tar.br'));
      env = { ...process.env, LD_LIBRARY_PATH: ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') };
      options.args = bundler.args.map(a => a === '--single-process' ? a : a);
    } catch { /* a real installed browser needs no extra libraries */ }
  }
  return playwrightModule.chromium.launch({ ...options, ...(executablePath ? { executablePath } : {}), env });
}
const playwright = loadPlaywright();
// Resolve a browser exactly the way the repository's browser suites do, so "is a browser
// available?" is answered here by the same rule it is answered by in CI: an explicit
// BROWSER_EXECUTABLE, or the @sparticuz/chromium binary the suites inflate themselves.
// Keying the skip on BROWSER_EXECUTABLE alone silently skipped four real cases in an
// environment that had a working browser (observed: 4 skipped, 8 declared).
async function bundledBrowserPath() {
  if (!playwright) return null;
  try {
    // `executablePath()` is async: it inflates the binary and its libraries on first call.
    const resolved = await require('@sparticuz/chromium').executablePath();
    return typeof resolved === 'string' && resolved ? resolved : null;
  } catch { return null; }
}
const RESOLVED_BROWSER = browserPath() || await bundledBrowserPath();
const runtimeSkip = !playwright
  ? 'playwright-core is not installed (npm install --no-save playwright-core@1.55.1)'
  : (!RESOLVED_BROWSER ? 'no browser is available: set BROWSER_EXECUTABLE or install @sparticuz/chromium' : false);

// The three failure classes, injected into the shipped page by rewriting the app
// module in memory. None of them is an app bug: they stand in for the ways a real
// boot fails (a module-level throw, a storage/API rejection, a shell-render throw).
const FAILURES = {
  'module-level throw before render': {
    find: /^export async function createApp\(root\) \{/m,
    replace: 'throw new Error("synthetic module-level boot failure");\nexport async function createApp(root) {'
  },
  'shell render throws after the data loads': {
    find: /^  function renderShell\(\) \{$/m,
    replace: '  function renderShell() { throw new Error("synthetic shell-render failure");'
  },
  'createApp rejects asynchronously': {
    find: /^export async function createApp\(root\) \{/m,
    replace: 'export async function createApp(root) {\n  await null; throw new Error("synthetic async boot failure");'
  }
};

async function runFailureCase(t, name, { find, replace }) {
  const body = html.replace(find, replace);
  assert.notEqual(body, html, `the ${name} injection must change the page`);
  const http = await import('node:http');
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  // The browser is launched INSIDE the try: if launch throws (a missing BROWSER_EXECUTABLE,
  // a broken install), the finally below still closes the listening server. Launching
  // before the try left the server open and the test process alive after the failure
  // (CodeRabbit, PR #107).
  let browser = null;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    // The panel must appear on the error itself — not only after the 15 s watcher.
    await page.locator('#boot-recovery:not([hidden])').waitFor({ timeout: 5000 });
    const state = await page.evaluate(() => {
      const panel = document.getElementById('boot-recovery');
      const reload = document.getElementById('boot-recovery-reload');
      return {
        hidden: panel.hidden,
        role: panel.getAttribute('role'),
        detail: document.getElementById('boot-recovery-detail').textContent,
        reloadTag: reload.tagName,
        reloadHref: reload.getAttribute('href'),
        focusIsPanel: document.activeElement === panel,
        statusHidden: (document.getElementById('boot-status') || { getAttribute: () => null }).getAttribute('aria-hidden') === 'true',
        hintIsQuieter: (() => {
          const hint = document.querySelector('.boot-recovery-hint');
          const body = document.querySelector('.boot-recovery-panel p');
          if (!hint || !body) return false;
          const size = el => parseFloat(getComputedStyle(el).fontSize);
          const lum = el => {
            const [r, g, b] = getComputedStyle(el).color.match(/[\d.]+/g).map(Number);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          return size(hint) < size(body) && lum(hint) > lum(body);
        })(),
        overflows: document.documentElement.scrollWidth > window.innerWidth,
        // The splash may still be present behind the panel; the point is that the
        // learner is no longer told only "loading".
        loadingVisible: Boolean(document.querySelector('.loading'))
      };
    });
    assert.equal(state.hidden, false, `${name}: the recovery panel is visible`);
    assert.equal(state.role, 'alert', `${name}: the panel is announced as an alert`);
    assert.match(state.detail, /synthetic|Lỗi khi khởi động/, `${name}: the panel carries the failure reason`);
    assert.equal(state.reloadTag, 'A', `${name}: reload is an anchor`);
    // Focus must actually land on the panel: a programmatic focus() on an element
    // without tabindex is a silent no-op, so the "keyboard reachable" claim is only
    // true if the element can take focus. This asserts the fact, not the intent.
    assert.equal(state.focusIsPanel, true,
      `${name}: focus lands on the recovery panel (it needs tabindex="-1" to be focusable)`);
    assert.equal(state.statusHidden, true,
      `${name}: the spinner behind the panel is hidden from assistive tech`);
    // The hint must be visibly quieter than the panel body. This was a real regression
    // while cleaning up the CSS: removing an !important left the hint at the same
    // colour and size as the body text, which no static assertion would have caught.
    assert.equal(state.hintIsQuieter, true,
      `${name}: the hint is smaller and lower-contrast than the panel body`);
    assert.equal(state.overflows, false, `${name}: the panel fits the viewport without horizontal scroll`);
    assert.ok(state.reloadHref && state.reloadHref.startsWith('http'), `${name}: the reload anchor has a URL`);
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

// Declared one by one rather than in a loop: the repository's readiness generator counts
// test declarations at column zero (`^(?:test|\(\w+ \? test : test\.skip\\))`), so a loop over
// FAILURES would ship browser cases that the checklist row and its PASS total never see -
// the same stale-count class the Round-4 ledger caught. `runtimeSkip` is a message or
// false, so each case is *skipped with a reason*, never silently absent, when no browser
// is available - which is also what keeps the static half of this file runnable anywhere.
const RUNTIME_SKIP = { skip: runtimeSkip };
// `runtimeReady` (not `runtimeSkip`) is what the literal reads, to match the repository's
// `(condition ? test : test.skip)` convention: the condition states when the case RUNS.
const runtimeReady = !runtimeSkip;

(runtimeReady ? test : test.skip)('boot recovery: module-level throw before render', RUNTIME_SKIP, async t => {
  await runFailureCase(t, 'module-level throw before render', FAILURES['module-level throw before render']);
});

(runtimeReady ? test : test.skip)('boot recovery: shell render throws after the data loads', RUNTIME_SKIP, async t => {
  await runFailureCase(t, 'shell render throws after the data loads', FAILURES['shell render throws after the data loads']);
});

(runtimeReady ? test : test.skip)('boot recovery: createApp rejects asynchronously', RUNTIME_SKIP, async t => {
  await runFailureCase(t, 'createApp rejects asynchronously', FAILURES['createApp rejects asynchronously']);
});

// The panel is a recovery surface, not a permanent overlay: a boot that succeeds must
// leave no trace of it, must not leave the splash marked aria-hidden, and must land focus
// in the application (the shell's `<main>`), not on a hidden dialog. Without this case the
// "reveal" handler could set aria-hidden on the status panel and never clear it - a screen
// reader would then be told the app is empty on a page that rendered correctly.
(runtimeReady ? test : test.skip)('boot recovery: a successful boot leaves the panel hidden and the spinner unreachable', RUNTIME_SKIP, async () => {
  const http = await import('node:http');
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  // The browser is launched INSIDE the try: if launch throws (a missing BROWSER_EXECUTABLE,
  // a broken install), the finally below still closes the listening server. Launching
  // before the try left the server open and the test process alive after the failure
  // (CodeRabbit, PR #107).
  let browser = null;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('[data-session="new"]').first().waitFor({ timeout: 20000 });
    const state = await page.evaluate(() => {
      const recovery = document.getElementById('boot-recovery');
      const status = document.getElementById('boot-status');
      return {
        recoveryHidden: recovery.hidden,
        splashGone: !status,
        activeIsMain: document.activeElement && document.activeElement.tagName === 'MAIN'
      };
    });
    assert.equal(state.recoveryHidden, true, 'a successful boot never shows the recovery panel');
    assert.equal(state.splashGone, true,
      'the shell replaces the splash; a leftover #boot-status would keep announcing "loading"');
    assert.equal(state.activeIsMain, true, 'focus lands in the application, not on a hidden dialog');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});

(runtimeReady ? test : test.skip)('boot recovery: a stalled boot (no error at all) is revealed by the bounded watcher', RUNTIME_SKIP, async () => {
  // The worst case is not an error: it is a boot that never finishes and never throws.
  // Rewrite the module to an empty body so nothing runs and nothing errors.
  const appMatch = html.match(/(<script type="module" id="app-script">)([\s\S]*?)(<\/script>)/i);
  assert.ok(appMatch, 'the built page carries the application module');
  const body = html.replace(appMatch[0], `${appMatch[1]}/* boot never completes */${appMatch[3]}`);
  const http = await import('node:http');
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  // The browser is launched INSIDE the try: if launch throws (a missing BROWSER_EXECUTABLE,
  // a broken install), the finally below still closes the listening server. Launching
  // before the try left the server open and the test process alive after the failure
  // (CodeRabbit, PR #107).
  let browser = null;
  try {
    browser = await launchBrowser();
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    // Before the watcher fires, the splash is what the learner sees; the panel is hidden.
    assert.equal(await page.locator('#boot-recovery').isHidden(), true,
      'the panel does not cover a boot that is merely slow');
    await page.locator('#boot-recovery:not([hidden])').waitFor({ timeout: 20000 });
    assert.equal(await page.locator('#boot-recovery-detail').innerText().then(t => t.length > 0), true,
      'the stalled boot is explained');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});
