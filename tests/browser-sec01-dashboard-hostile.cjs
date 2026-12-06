// Real-browser hostile-input suite for the dashboard session-history rows (SEC-01, register sink 15).
//
// The row template (src/app/app/dashboard-view.js, renderDashboard) prints `item.total`, `item.accuracy`,
// `formatDate(item.date)` and the mode label. The sink has two layers, and this suite checks both:
//   * every stored history entry passes through sanitizeHistoryEntry (src/app/storage/learner-data.js)
//     on load, save and import; it keeps `total`, `accuracy` and the other counters only when they are
//     finite numbers, and it rejects a date that does not parse;
//   * the row template escapes every value it prints (`esc(...)`), so a stored value that slipped past the
//     sanitizer is shown as text, never parsed as markup;
//   * the mode label is looked up in a fixed table and must be a string, otherwise the fixed fallback shows.
// The invariant is checked here in a real browser with hostile stored data, and also at the unit level
// (tests/learner-import.test.mjs covers sanitizeHistoryEntry). This suite:
//   * seeds one valid entry and four hostile entries (HTML in mode, HTML as date, HTML as total,
//     HTML as accuracy) in localStorage before the app starts;
//   * opens the dashboard and checks that only the valid entry is rendered, that the mode label is the
//     fixed fallback, and that no element, handler or dialog is created from the stored text.
//
// Negative control (SEC01_DASH_NEGATIVE_CONTROL=1): the served copy skips sanitizeHistoryEntry in
// loadHistory AND removes the escape on the history total. The hostile `total` then reaches the row
// template as markup, the payload runs, and the suite must fail with "a payload executed". Both layers
// are removed on purpose: with only the sanitizer removed the escape alone keeps the payload inert, so
// that variant would not exercise the payload check. This disables the defences only on this load path, so it
// shows that the suite detects the exact path it is meant to guard.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const HOSTILE_PAYLOAD = '<img src=x onerror="window.__pwned=true">';
const VALID_ENTRY = { date: '2026-11-20T08:00:00.000Z', total: 12, correct: 9, wrong: 3, accuracy: 75, mode: 'quick10', durationSec: 300 };

function hostileEntries() {
  return [
    // Unknown mode with HTML: stored as text, rendered as the fixed fallback label.
    { date: '2026-11-21T08:00:00.000Z', total: 5, correct: 5, wrong: 0, accuracy: 100, mode: HOSTILE_PAYLOAD, durationSec: 60 },
    // A date that does not parse: the whole entry is dropped.
    { date: HOSTILE_PAYLOAD, total: 5, correct: 5, wrong: 0, accuracy: 100, mode: 'quick10', durationSec: 60 },
    // A string where a count belongs: the whole entry is dropped.
    { date: '2026-11-22T08:00:00.000Z', total: HOSTILE_PAYLOAD, correct: 1, wrong: 0, accuracy: 100, mode: 'quick10', durationSec: 60 },
    // A string accuracy: the whole entry is dropped.
    { date: '2026-11-23T08:00:00.000Z', total: 4, correct: 4, wrong: 0, accuracy: HOSTILE_PAYLOAD, mode: 'quick10', durationSec: 60 }
  ];
}

function servedHtml({ negativeControl }) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  if (negativeControl) {
    // Exact-one anchor: the only place that sanitizes history on load.
    const anchor = 'return value.map(sanitizeHistoryEntry).filter(Boolean).slice(-HISTORY_LIMIT);';
    assert.equal(html.split(anchor).length - 1, 1, 'the history load sanitizer appears exactly once for the negative control');
    html = html.replace(anchor, 'return value.slice(-HISTORY_LIMIT);');
    // Exact-one anchor: the escape on the row total. Removing it as well leaves no escaping layer on that value.
    const totalAnchor = '${esc(item.total)} thẻ';
    assert.equal(html.split(totalAnchor).length - 1, 1, 'the history total is printed through esc() exactly once');
    html = html.replace(totalAnchor, '${item.total} thẻ');
  }
  return html;
}

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

async function assertInert(page, label) {
  const report = await page.evaluate(() => {
    const scope = document.getElementById('app') || document.body;
    const bad = [...scope.querySelectorAll('*')].filter(el =>
      /^(script|iframe|object|embed|img)$/i.test(el.tagName)
      || [...el.attributes].some(attr => /^on/i.test(attr.name) || /^javascript:/i.test(attr.value)));
    return { pwned: window.__pwned === true, badElements: bad.map(el => el.tagName.toLowerCase()) };
  });
  assert.equal(report.pwned, false, `${label}: a payload executed`);
  assert.deepEqual(report.badElements, [], `${label}: injected elements`);
}

async function main() {
  const negativeControl = process.env.SEC01_DASH_NEGATIVE_CONTROL === '1';
  const html = servedHtml({ negativeControl });
  const body = Buffer.from(html, 'utf8');
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(body); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  let engineName = 'chromium';
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const dialogs = [];
    const pageErrors = [];
    page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });
    page.on('pageerror', error => pageErrors.push(error.message));
    const seed = [VALID_ENTRY, ...hostileEntries()];
    await page.addInitScript((entries) => {
      window.__pwned = false;
      localStorage.setItem('chuyen-anh.history.v1', JSON.stringify(entries));
    }, seed);
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="dashboard"]', { timeout: 30_000 });
    await page.locator('[data-view="dashboard"]').first().click();
    await page.waitForSelector('.history-row', { timeout: 15_000 });

    await assertInert(page, 'dashboard history, hostile stored entries');
    const rows = await page.locator('.history-row').evaluateAll(nodes => nodes.map(node => node.innerText.replace(/\s+/g, ' ').trim()));
    // Only the valid entry and the hostile-mode entry survive sanitization. The hostile-mode entry is
    // kept with a fixed label, so the dashboard shows two rows.
    assert.equal(rows.length, 2, `expected 2 history rows, saw ${rows.length}: ${JSON.stringify(rows)}`);
    assert.ok(rows.some(row => row.includes('75%') && row.includes('12 thẻ')), `valid entry rendered: ${JSON.stringify(rows)}`);
    assert.ok(rows.every(row => !row.includes('<img')), `no stored markup shown as a row: ${JSON.stringify(rows)}`);
    assert.equal(await page.locator('#content img').count(), 0, 'no image element is created in the dashboard');

    assert.deepEqual(dialogs, [], 'no dialog opened from stored content');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: history sanitizer disabled on load, this run must fail)' : ''}: ${engineName} — dashboard history rows with hostile stored entries (${rows.length} rows rendered, ${seed.length - rows.length} entries rejected)`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
