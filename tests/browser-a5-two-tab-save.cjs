// A5 (storage integrity): two real tabs writing routine saves to one origin.
//
// The unit matrix (tests/storage-fault-matrix.test.mjs, tests/storage-multitab-conflict.test.mjs)
// drives the staged commit against a faulting in-memory store. This suite runs the shipped page in
// a real browser with two real tabs of the same origin, so the behaviour that depends on the
// browser - one shared localStorage, the asynchronous `storage` event, and a save whose snapshot
// really is stale - is measured rather than simulated.
//
// Two layers protect a routine save, and the suite measures both:
//
//   Layer 1, the cross-tab `storage` listener (shipped before A5). When tab A writes, the browser
//   fires a `storage` event in tab B, and tab B reloads its stores before its next save. Phase 1
//   checks that this leaves tab B's snapshot current: its save succeeds and nothing is lost.
//
//   Layer 2, the per-save snapshot compare added in A5. The `storage` event is asynchronous and a
//   tab can save before it arrives. The save then compares every key it is about to write with the
//   value the tab itself last read; on a mismatch the commit writes nothing, reports the failure to
//   the learner and adopts the other tab's data. Phase 2 isolates this layer by never registering
//   the listener in tab B (`A5_NO_LISTENER`), which reproduces exactly the state a late event leaves
//   the tab in. Without the compare, that save would overwrite tab A's progress and report success.
//
// A check-then-write sequence is not atomic and nothing here claims it is: localStorage has no
// compare-and-set, so a write landing between the compare and the first setItem is still possible.
// What the suite proves is that the common two-tab case is detected instead of silently lost.
//
// Negative control (A5_MULTITAB_NEGATIVE_CONTROL=1): the served copy reverts persist() to the
// pre-A5 behaviour (five independent writes, no snapshot compare). Phase 2 then measures the
// overwrite and the suite must fail. The control edits only the served bytes, never index.html.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const PROGRESS_KEY = 'chuyen-anh.progress.v1';
const SAVE_FAILURE = 'Không thể lưu dữ liệu trên thiết bị này.';

// `noListener` drops the page's one `storage` event listener, so a save in this tab has to detect
// the conflict itself. `negativeControl` reverts the save to the pre-A5 sequence. Both edit only
// the served bytes; the shipped file is never touched. Each anchor must occur exactly once, so a
// control can never silently stop applying.
function servedHtml({ negativeControl = false } = {}) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  // The guard is ALWAYS injected, and each tab decides at runtime whether to register the listener.
  // Injecting it only when `noListener` was requested made phase 2 vacuous: the tab set the flag but
  // the served copy had no guard, so the listener was registered anyway, the reload refreshed the
  // baseline, and the "stale" save was in fact current.
  {
    const anchor = "window.addEventListener('storage', event => {";
    assert.equal(html.split(anchor).length - 1, 1, 'the cross-tab listener appears exactly once');
    html = html.replace(anchor, `if (!window.__A5_NO_LISTENER) window.addEventListener('storage', event => {`);
  }
  if (negativeControl) {
    const anchor = 'const committed = commitStagedWrites(storage, writes, baseline);';
    assert.equal(html.split(anchor).length - 1, 1, 'the staged commit appears exactly once');
    // `writes` is a Map of key -> JSON text in the shipped code; write it out directly, bypassing
    // both the conflict compare and the rollback.
    html = html.replace(anchor, 'for (const [k, v] of writes) { storage.setItem(k, v); }\n    const committed = true;');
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

// Drive a session for a few turns with real clicks: a new word is introduced first (first look,
// then `#start-quiz`); each turn then offers options, a typed field or a matching board. Every
// step is a click, because the save path under test is the one a real click triggers.
async function playTurns(page, turns = 3) {
  for (let turn = 0; turn < turns; turn += 1) {
    const intro = page.locator('#start-quiz:visible').first();
    if (await intro.count()) { await intro.click(); await page.waitForTimeout(120); }
    const option = page.locator('[data-option]:not([disabled])').first();
    if (await option.count()) {
      await option.click({ timeout: 5000 });
      await page.waitForTimeout(150);
      const next = page.locator('#next-card:not([disabled])').first();
      if (await next.count()) { await next.click(); await page.waitForTimeout(120); }
      continue;
    }
    const tile = page.locator('.match-column button:not([disabled])').first();
    if (await tile.count()) { await tile.click(); await page.waitForTimeout(80); continue; }
    const field = page.locator('#spelling-input:visible, textarea:visible').first();
    if (await field.count()) { await field.fill('zzz'); await page.waitForTimeout(60); }
    const submit = page.locator('#submit-answer:not([disabled])').first();
    if (await submit.count()) {
      await submit.click();
      await page.waitForTimeout(150);
      const next = page.locator('#next-card:not([disabled])').first();
      if (await next.count()) { await next.click(); await page.waitForTimeout(120); }
      continue;
    }
    return turn;
  }
  return turns;
}

async function openTab(context, url, { noListener = false } = {}) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (noListener) await page.addInitScript(() => { window.__A5_NO_LISTENER = true; });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-view="search"]:visible', { timeout: 60000 });
  return { page, errors };
}

async function startSession(page) {
  await page.locator('[data-view="learn"]').first().click();
  await page.locator('[data-session="new"]').first().click({ timeout: 30000 });
  await page.waitForSelector('#start-quiz, [data-option], #submit-answer', { timeout: 30000 });
  return playTurns(page);
}

async function stored(page) {
  return page.evaluate(key => localStorage.getItem(key), PROGRESS_KEY);
}

// Every toast the app renders, from any tab: the failure path reports through this channel, so the
// suite can assert the learner was told rather than inferring it from the store.
function recordToasts(context, into) {
  context.exposeBinding('__recordToast', (_source, text) => { into.push(text); });
  context.addInitScript(() => {
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.classList && node.classList.contains('toast')) {
            window.__recordToast(node.textContent || '');
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

async function main() {
  const negativeControl = process.env.A5_MULTITAB_NEGATIVE_CONTROL === '1';
  const noListener = !negativeControl && process.env.A5_NO_LISTENER === '1';
  const body = Buffer.from(servedHtml({ negativeControl }), 'utf8');
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  let engineName = 'chromium';
  const dialogs = [];
  const toasts = [];
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    // One context = one origin = one localStorage, shared by both tabs, exactly as two real tabs.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    recordToasts(context, toasts);
    for (const page of context.pages()) page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });

    // Tab B boots first: its in-memory snapshot is the "before" state both phases depend on.
    const tabB = await openTab(context, url, { noListener });
    const tabA = await openTab(context, url);
    for (const tab of [tabA, tabB]) tab.page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });

    // ---- Phase 1: the cross-tab listener keeps a tab current when the event does arrive.
    const playedA = await startSession(tabA.page);
    assert.ok(playedA >= 2, `tab A played ${playedA} turns`);
    await tabA.page.waitForTimeout(500);
    const afterA1 = await stored(tabA.page);
    assert.ok(afterA1 && Object.keys(JSON.parse(afterA1)).length > 0, 'tab A saved progress');

    // Tab B was opened before that save, so its stored snapshot is older. The listener must have
    // reloaded it; its own save must therefore succeed and keep every record tab A wrote.
    const playedB1 = await startSession(tabB.page);
    assert.ok(playedB1 >= 1, `tab B played ${playedB1} turns`);
    await tabB.page.waitForTimeout(500);
    const afterB1 = await stored(tabB.page);
    const keysA1 = Object.keys(JSON.parse(afterA1)).sort();
    const keysB1 = Object.keys(JSON.parse(afterB1)).sort();
    const keptA = keysA1.every(key => keysB1.includes(key));
    const reported1 = toasts.some(text => text.includes(SAVE_FAILURE));
    console.log(`MEASURED phase1 listener: keptA=${keptA} reportedFailure=${reported1} A=${keysA1.length} B=${keysB1.length}`);
    assert.ok(keptA, 'after the storage event, tab B still holds every record tab A wrote');

    // ---- Phase 2: no listener. The save itself must detect the stale snapshot.
    // A fresh pair of tabs, so the state is exactly "B booted before A wrote, and B never heard".
    const context2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const toasts2 = [];
    recordToasts(context2, toasts2);
    const b2 = await openTab(context2, url, { noListener: true });
    const a2 = await openTab(context2, url);
    for (const tab of [a2, b2]) tab.page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });

    // Tab A2 writes first, through a real session; tab B2, which never registered the listener,
    // still holds its boot snapshot.
    const playedA2 = await startSession(a2.page);
    assert.ok(playedA2 >= 2, `tab A2 played ${playedA2} turns`);
    await a2.page.waitForTimeout(500);
    const afterA2 = await stored(a2.page);
    assert.ok(afterA2, 'tab A2 saved progress');

    const playedB2 = await startSession(b2.page);
    assert.ok(playedB2 >= 1, `tab B2 played ${playedB2} turns`);
    await b2.page.waitForTimeout(600);
    const afterB2 = await stored(b2.page);
    const reported2 = toasts2.some(text => text.includes(SAVE_FAILURE));

    if (negativeControl) {
      // The pre-A5 sequence has no compare, so the stale tab writes its older snapshot over tab
      // A's save and reports success. Both facts are printed, and this run must fail.
      console.log(`MEASURED phase2 negative-control: storedUnchanged=${afterB2 === afterA2} reportedFailure=${reported2} toasts=${JSON.stringify(toasts2)}`);
      assert.ok(afterB2 === afterA2 && reported2, 'negative control: the stale tab overwrote the newer value (this run must fail)');
      assert.fail('negative control did not reproduce the pre-A5 overwrite');
    }

    console.log(`MEASURED phase2 compare: storedUnchanged=${afterB2 === afterA2} reportedFailure=${reported2} toasts=${JSON.stringify(toasts2)}`);
    console.log(`MEASURED phase2 count delta: A2=${Object.keys(JSON.parse(afterA2)).length} B2=${Object.keys(JSON.parse(afterB2)).length}`);
    assert.ok(reported2, 'the refused save was reported to the learner, not hidden');
    // What "nothing was written" means here: the refused save wrote none of its own payloads. Tab B
    // may still have saved a still-current key earlier in the same session (the store it read was
    // current then), so the invariant is not byte equality - it is that the refused save's payloads
    // (this tab's stale snapshot) are absent. Tab B's own cards are only reachable if the two tabs
    // draw the same words, so the check is: the record set is a superset of tab A's, never a
    // replacement of it, and the refusal is reported exactly once.
    const recordsAfterB2 = JSON.parse(afterB2);
    const recordsAfterA2 = JSON.parse(afterA2);
    const lostFromA = Object.keys(recordsAfterA2).filter(key => !(key in recordsAfterB2));
    assert.deepEqual(lostFromA, [], 'no record tab A wrote was dropped by tab B\'s save');
    assert.equal(toasts2.filter(text => text.includes(SAVE_FAILURE)).length, 1, 'exactly one failure message');

    // Recovery: the refusal adopted the other tab's data, so the next save is current again.
    const exit = b2.page.locator('#exit-session').first();
    if (await exit.count()) {
      await exit.click({ timeout: 15000 });
      await b2.page.waitForSelector('[data-session="new"]', { timeout: 15000 });
    }
    const playedB3 = await startSession(b2.page);
    assert.ok(playedB3 >= 1, `tab B2 played ${playedB3} turns after the refusal`);
    await b2.page.waitForTimeout(500);
    const afterB3 = await stored(b2.page);
    assert.ok(afterB3, 'a refused save does not leave the tab unable to save');
    assert.ok(Object.keys(JSON.parse(afterB3)).length >= Object.keys(JSON.parse(afterA2)).length,
      'the recovery save keeps every record');

    const pageErrors = [...tabA.errors, ...tabB.errors, ...a2.errors, ...b2.errors];
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    assert.deepEqual(dialogs, [], 'no dialog was opened by the storage path');
    console.log(`PASS: ${engineName} — two real tabs: the storage listener keeps a tab current, and with the listener absent the save itself refuses the stale write, reports it once and recovers`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
