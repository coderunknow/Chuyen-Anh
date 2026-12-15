'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};
let failureStage = 'startup';
let serveUpdatedWorker = false;

// The worker's cache name is `${CACHE_PREFIX}${channel}${APP_VERSION}` (the channel segment keeps
// a preview build from deleting the stable build's offline cache — DP-36), and this suite is the only place
// that observes the real Cache Storage of a browser. Hardcoding the version here meant a release
// that bumped the worker silently broke the suite's central assertion (or, worse, kept it passing
// against a name no worker ever creates), so both names are read from / rewritten in the shipped
// file — which is also how the update scenario below produces a genuinely different worker.
const workerSource = () => fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
const workerVersion = () => workerSource().match(/const APP_VERSION = '([^']+)';/)[1];
const workerPrefix = () => workerSource().match(/const CACHE_PREFIX = '([^']+)';/)[1];

async function main() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  let executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  let args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  if (engineName === 'chromium' && !executablePath) {
    try {
      const bundled = require('@sparticuz/chromium');
      const lambdaFs = require('@sparticuz/chromium/build/lambdafs').default;
      executablePath = await bundled.executablePath();
      await lambdaFs.inflate(path.join(path.dirname(require.resolve('@sparticuz/chromium')), '../bin/al2023.tar.br'));
      process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
      args = bundled.args;
    } catch {
      executablePath = undefined;
    }
  }
  const launch = { headless: true, ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}) };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const prefix = '/preview/';
    if (!pathname.startsWith(prefix)) {
      res.writeHead(404).end('not found');
      return;
    }
    const relative = pathname.slice(prefix.length) || 'index.html';
    const file = path.resolve(ROOT, relative);
    if (!file.startsWith(ROOT + path.sep) && file !== path.join(ROOT, 'index.html')) {
      res.writeHead(403).end('forbidden');
      return;
    }
    fs.readFile(file, (error, body) => {
      if (error) {
        res.writeHead(error.code === 'ENOENT' ? 404 : 500).end('not found');
        return;
      }
      if (relative === 'service-worker.js' && serveUpdatedWorker) {
        const source = body.toString('utf8');
        const announcement = 'for (const client of clients) client.postMessage({ type: \'OFFLINE_UPDATE_READY\' });';
        const updated = source
          .replace(`const APP_VERSION = '${workerVersion()}'`, `const APP_VERSION = '${workerVersion()}-next'`)
          .replace(announcement, `${announcement}\n      await new Promise(resolve => setTimeout(resolve, 1000));`);
        if (updated === source) throw new Error('could not construct delayed in-session service-worker update');
        body = Buffer.from(updated);
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Service-Worker-Allowed': '/preview/'
      });
      res.end(body);
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let browser;
  let serverClosed = false;
  try {
    failureStage = 'browser launch';
    browser = await browserType.launch(launch);
    failureStage = 'browser context and page setup';
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.addInitScript(() => {
      // main-schema prefs only (DEFAULT_PREFS: sessionSize, keyboardShortcuts,
      // darkMode, lookupCefrNarrow). Unknown keys are not written: the runtime
      // validates prefs, and a foreign key would test nothing the app reads.
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({
        sessionSize: 10
      }));
      window.__pwaUpdateMessageStates = [];
      navigator.serviceWorker.addEventListener('message', async event => {
        if (event.data?.type !== 'OFFLINE_UPDATE_READY') return;
        const registration = await navigator.serviceWorker.getRegistration();
        window.__pwaUpdateMessageStates.push({
          waiting: registration?.waiting?.state || null,
          installing: registration?.installing?.state || null
        });
      });
    });
    const origin = `http://127.0.0.1:${server.address().port}/preview/`;
    failureStage = 'online app navigation';
    const response = await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 120000 });
    assert.equal(response.status(), 200);
    failureStage = 'service-worker installation and control';
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 60000 });
    await page.evaluate(() => navigator.serviceWorker.ready);

    failureStage = 'offline cache contents';
    const cached = await page.evaluate(async () => {
      const names = await caches.keys();
      const cache = await caches.open(names.find(name => name.startsWith('chuyen-anh-offline-')));
      const app = await cache.match(new URL('index.html', location.href).href);
      const manifest = await cache.match(new URL('manifest.webmanifest', location.href).href);
      const icon = await cache.match(new URL('assets/pwa-icon.svg', location.href).href);
      return {
        cacheNames: names,
        appBytes: app ? (await app.clone().arrayBuffer()).byteLength : 0,
        manifest: Boolean(manifest),
        icon: Boolean(icon)
      };
    });
    // Matched by shape rather than by an exact string, because the exact name depends on the
    // scope this local server registers the worker under. What this suite must prove is that the
    // installed cache is the worker's own: prefixed by the file's prefix, suffixed by its version.
    const versioned = cached.cacheNames.filter(name => name.startsWith(workerPrefix())
      && name.endsWith(workerVersion()));
    assert.equal(versioned.length, 1,
      `exactly one versioned PWA cache installed: ${cached.cacheNames.join(', ')}`);
    // The built page is ~15.5 MB; the SW's 503 fallback page is a few hundred
    // bytes, so anything above 10 MB proves the real application was cached.
    assert.ok(cached.appBytes > 10_000_000, `full offline HTML cached (${cached.appBytes} bytes)`);
    assert.equal(cached.manifest, true);
    assert.equal(cached.icon, true);

    failureStage = 'in-page update prompt for a worker discovered during this session';
    await page.evaluate(() => { window.__pwaUpdateMessageStates.length = 0; });
    serveUpdatedWorker = true;
    const updatePrompt = page.waitForEvent('dialog', { timeout: 30000 });
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      await registration.update();
    });
    const dialog = await updatePrompt;
    assert.match(dialog.message(), /cập nhật/i, 'a newly installed worker prompts the open page to update');
    await dialog.dismiss();
    const messageStates = await page.evaluate(() => window.__pwaUpdateMessageStates);
    assert.ok(messageStates.some(state => state.waiting === null && state.installing === 'installing'),
      `the early update message must arrive before the worker becomes waiting: ${JSON.stringify(messageStates)}`);
    const waitingUpdate = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration.waiting?.state || null;
    });
    assert.equal(waitingUpdate, 'installed', 'declining preserves the update in the waiting state');

    // WebKit's BrowserContext.setOffline currently crashes internally during
    // page.reload. Simulate the same network failure at the origin instead:
    // stop the local server so the service worker must satisfy navigation from
    // its Cache Storage entries, as it does after a real connectivity loss.
    failureStage = 'stop local origin to simulate network loss';
    await new Promise(resolve => server.close(resolve));
    serverClosed = true;
    failureStage = 'offline navigation reload';
    let offline;
    try {
      offline = await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    } catch (error) {
      console.error(`PWA_OFFLINE_RELOAD_ERROR=${error.name}: ${error.message}`);
      throw error;
    }
    failureStage = 'verify offline response';
    assert.equal(offline.status(), 200, 'cached navigation returns a valid offline page');
    assert.equal(await page.title(), 'Chuyên Anh · Flashcard & kho đề');
    failureStage = 'offline exam transcript flow';
    await page.locator('[data-view="exams"]').click();
    await page.locator('#exam-search').fill('thai nguyen');
    await page.locator('[data-exam-open="2025/thai-nguyen/so"]').click();
    await page.locator('.exam-document').waitFor();
    assert.ok(await page.locator('.exam-document').innerText(), 'the offline exam transcript renders from the embedded archive');
    failureStage = 'offline flashcard practice flow';
    await page.locator('[data-view="learn"]').click();
    // 'new' is the learn view's session card "Từ mới" (first-look flashcard first),
    // the same entry point the learning suite drives in a fresh world.
    await page.locator('[data-session="new"]').click();
    await page.locator('.flashcard').waitFor();
    assert.ok(await page.locator('.flashcard').innerText(), 'offline flashcard practice renders a card');
    assert.deepEqual(pageErrors, [], 'offline launch and core learning/exam flows have no uncaught page errors');
    console.log(`PWA offline test passed on ${engineName}: ${cached.appBytes} HTML bytes at ${origin}`);
    await context.close();
  } finally {
    if (browser) await browser.close();
    if (!serverClosed) await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(`PWA_FAILURE_STAGE=${failureStage}; engine=${process.env.BROWSER_ENGINE || 'chromium'}`);
  console.error(error);
  process.exitCode = 1;
});
