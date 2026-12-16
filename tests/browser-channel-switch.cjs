// Converting between the two release channels from the interface, in a real browser.
//
// WHY THIS TEST EXISTS. The unit suites (`tests/release-channels.test.mjs`,
// `tests/settings-view.test.mjs`) prove the decision table and the markup, and they inject a fake
// DOM and a fake `location`. What none of them can prove is the thing the learner actually wants:
// that pressing the control in Settings really lands them on the other build. That needs two served
// documents and a navigation. The repo already has the pieces — `core/release-channels.js` derives
// the relative paths, `scripts/stage_pages_site.py` publishes the preview build under `preview/` —
// but nothing drove the pair until this file.
//
// WHAT IT DOES. Stages the built `index.html` twice (site root, and `preview/index.html`) so both
// channel documents exist on one origin, then on the root document opens Settings, reads the channel
// table, clicks the switch, waits for the navigation, and re-reads the table on the landed document.
// The staged pair is the SAME build twice: that is deliberate. The test proves the control navigates
// to the right relative path and that each document identifies its own channel — not that a different
// release works, which is a release-process question, not an interface one.
//
// WHAT IT ASSERTS.
//   * exactly one switch control is offered per document, and it points at the channel the document
//     is not;
//   * its `href` is the relative path `core/release-channels.js` derives (`preview/`, `../`), never an
//     absolute URL — an absolute one would hardcode the Pages host;
//   * clicking it really changes the document, and the landed document reports the other channel as
//     the one running on this device;
//   * switching back returns to the site root;
//   * the whole exchange stays on the served origin (no remote request) and raises no page error.
//
// Optional dependency, like the other browser suites: no production or CI dependency is added.
//   npm install --no-save --package-lock=false playwright-core @sparticuz/chromium@133.0.0
//   node tests/browser-channel-switch.cjs
// Alternatively provide BROWSER_EXECUTABLE with playwright-core installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const playwright = require('playwright-core');

const ROOT = path.dirname(__dirname);
const BUILD = path.join(ROOT, 'index.html');

async function launchSelectedBrowser() {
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
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

/** Stage both channel documents on one origin and serve them. */
function stageSite() {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'chuyen-anh-channels-'));
  fs.mkdirSync(path.join(site, 'preview'), { recursive: true });
  const html = fs.readFileSync(BUILD);
  fs.writeFileSync(path.join(site, 'index.html'), html);
  fs.writeFileSync(path.join(site, 'preview', 'index.html'), html);
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent((request.url || '/').split('?')[0]);
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidate = path.join(site, rel);
    // Only files inside the staged directory can be read.
    if (!candidate.startsWith(site + path.sep) && candidate !== path.join(site, 'index.html')) {
      response.writeHead(403); response.end('forbidden'); return;
    }
    let target = candidate;
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
    if (!fs.existsSync(target)) { response.writeHead(404); response.end('not found'); return; }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(fs.readFileSync(target));
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => resolve({
      server,
      origin: `http://127.0.0.1:${server.address().port}`,
      close: () => { server.close(); fs.rmSync(site, { recursive: true, force: true }); },
    }));
  });
}

/** Open Settings on the current document and return what the channel row states. */
async function readChannelRow(page) {
  await page.click('button[data-view="settings"]');
  await page.waitForSelector('#channel-setting', { state: 'visible', timeout: 20000 });
  return page.evaluate(() => {
    const row = document.querySelector('#channel-versions');
    const terms = row ? [...row.querySelectorAll('dt')] : [];
    const rows = terms.map(term => {
      const detail = term.parentElement.querySelector('dd');
      const link = detail && detail.querySelector('a[data-channel-switch]');
      return {
        channel: term.textContent.trim(),
        running: /đang chạy trên thiết bị này/.test(detail.textContent),
        switchTarget: link ? link.getAttribute('data-channel-switch') : null,
        switchHref: link ? link.getAttribute('href') : null,
        switchText: link ? link.textContent.trim() : null,
      };
    });
    return {
      rows,
      help: (document.querySelector('#channel-versions-help') || {}).textContent || '',
      servingNote: /bản xem trước/.test((document.querySelector('#channel-versions-help') || {}).textContent || '')
        ? 'preview' : 'stable',
    };
  });
}

(async () => {
  if (!fs.existsSync(BUILD)) throw new Error(`build the app first: ${BUILD} is missing`);
  const site = await stageSite();
  const { browser, engineName } = await launchSelectedBrowser();
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  const remoteRequests = [];
  page.on('pageerror', error => pageErrors.push(String(error && error.message).slice(0, 300)));
  page.on('request', request => {
    const url = request.url();
    if (!url.startsWith(site.origin) && !url.startsWith('data:') && !url.startsWith('blob:')) remoteRequests.push(url.slice(0, 120));
  });

  const log = [];
  await page.goto(`${site.origin}/index.html`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('button[data-view="settings"]', { timeout: 30000 });

  // ---------------------------------------------------------------- on the root document
  const onRoot = await readChannelRow(page);
  log.push(`root document: serving=${onRoot.servingNote} rows=` +
    onRoot.rows.map(row => `${row.channel}:running=${row.running}${row.switchTarget ? `,switch=${row.switchTarget}->${row.switchHref}` : ''}`).join(' | '));
  const offered = onRoot.rows.filter(row => row.switchTarget);
  assert.equal(offered.length, 1, `the root document offers exactly one switch: ${JSON.stringify(onRoot.rows)}`);
  assert.equal(offered[0].switchTarget, 'preview', 'the switch offered on the root document points at the preview channel');
  assert.equal(offered[0].switchHref, 'preview/', 'the href is the relative path the model derives');
  assert.ok(!/^[a-z]+:\/\//i.test(offered[0].switchHref), 'the switch href is never absolute');
  assert.ok(offered[0].switchText.length > 8, 'the control is labelled in words, not an icon');
  assert.equal(onRoot.servingNote, 'stable', 'the root document states that it is the site root');

  // ------------------------------------------------------------------------- do the switch
  await page.click('a[data-channel-switch="preview"]');
  await page.waitForURL(/\/preview\/?$/, { timeout: 30000 });
  await page.waitForSelector('button[data-view="settings"]', { timeout: 30000 });
  log.push(`after switch: ${page.url().replace(site.origin, '')}`);
  const onPreview = await readChannelRow(page);
  log.push(`preview document: serving=${onPreview.servingNote} rows=` +
    onPreview.rows.map(row => `${row.channel}:running=${row.running}${row.switchTarget ? `,switch=${row.switchTarget}->${row.switchHref}` : ''}`).join(' | '));
  assert.equal(onPreview.servingNote, 'preview', 'the landed document states that it is the preview directory');
  const previewRows = Object.fromEntries(onPreview.rows.map(row => [row.channel, row]));
  const previewRow = previewRows['Xem trước'] || onPreview.rows.find(row => row.switchTarget === null);
  const stableRow = previewRows['Ổn định'] || onPreview.rows.find(row => row.switchTarget !== null);
  assert.equal(previewRow.running, true, 'the preview row now says it is the build running on this device');
  assert.equal(stableRow.switchTarget, 'stable', 'and the other channel is the one offered as a switch');
  assert.equal(stableRow.switchHref, '../', 'from the preview directory, stable is one level up');
  assert.ok(!/^[a-z]+:\/\//i.test(stableRow.switchHref), 'the return href is relative too');

  // ----------------------------------------------------------------------- switch back
  await page.click('a[data-channel-switch="stable"]');
  await page.waitForURL(new RegExp(`${site.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(index\\.html)?(|#.*|\\?.*)$`), { timeout: 30000 });
  await page.waitForSelector('button[data-view="settings"]', { timeout: 30000 });
  log.push(`after switching back: ${page.url().replace(site.origin, '')}`);
  const backOnRoot = await readChannelRow(page);
  assert.equal(backOnRoot.servingNote, 'stable', 'the return navigation really landed on the root document');
  assert.equal(backOnRoot.rows.filter(row => row.switchTarget).map(row => row.switchTarget).join(','), 'preview',
    'and the root document again offers the preview channel');

  // --------------------------------------------------------------------------- side effects
  assert.deepEqual(pageErrors, [], `switching channels raised page errors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(remoteRequests, [], `switching channels must not touch a remote host: ${remoteRequests.join(' | ')}`);
  console.log(`browser-channel-switch (${engineName}):\n${log.map(line => `  ${line}`).join('\n')}`);
  await browser.close();
  site.close();
})().catch(error => {
  console.error('browser-channel-switch FAILED:', error && error.message);
  process.exit(1);
});
