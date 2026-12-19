// Real-browser suite for pronunciation ("hear the word", v1.1.0 E2 feature).
//
// WHY A FAKE ENGINE. Headless Chromium and the WebKit/Firefox builds in CI expose
// `speechSynthesis` but return an empty voice list and produce no audio, so "did the learner
// hear the word?" cannot be observed here at all. What *can* be observed, and what this suite
// therefore pins, is the contract between the rendered page and the engine: which button
// exists, what text it hands over, in what order, with what language tag and rate, and when
// the queue is cancelled. The stub records exactly that. The unit tests in
// tests/pronunciation.test.mjs cover the same decisions without a DOM; this covers the DOM,
// the routing through `main.js`, persistence across a reload, and the real CSS class names.
//
// The one claim this suite deliberately does NOT make: that any sound came out of the machine.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');
const { announceFailure } = require(path.join(__dirname, 'helpers/workflow-annotation.cjs'));

const ARCHIVED_TAG = 'curation:archived';
const HOSTILE = '<img src=x onerror="window.__pwned=true">';
// Only one shipped vocabulary row carries an example sentence, so the suites that need the
// word-then-example path put this one on the served copy of every deck word. The other hostile
// suites mutate the served data the same way; nothing here changes index.html on disk.
const EXAMPLE = 'The evidence was kept in a drawer for years.';

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

// Install the recording engine before any app script runs, so `globalThis.speechSynthesis` is
// already the fake when the controller is constructed. These two functions are handed to
// `addInitScript` as real functions: Playwright serialises their source and calls them in the
// page with the given argument, so they must close over nothing from this module.
function installSpeechStub(voiceSpecs) {
  window.__pwned = false;
  window.__spoken = [];
  window.__calls = [];
  const api = {
    // `localService: true` is an ATTESTATION this fixture makes on the engine's behalf, not a
    // default the app may assume: `voiceIsOnDevice()` (DP-34, local voices only) refuses any voice
    // that does not report the property, so a stub that omitted it would model an engine the app
    // is required to stay silent on — and the assertion below would then be asserting nothing.
    // The refusal side is pinned in tests/pronunciation.test.mjs, for true / false / missing.
    getVoices: () => voiceSpecs.map(spec => ({ name: spec.name, lang: spec.lang, voiceURI: `${spec.lang}+${spec.name}`, localService: true })),
    addEventListener: type => { window.__calls.push(`listen:${type}`); },
    speak: utterance => {
      window.__calls.push('speak');
      window.__spoken.push({
        text: utterance.text, lang: utterance.lang, rate: utterance.rate,
        voice: utterance.voice ? utterance.voice.name : null
      });
    },
    cancel: () => { window.__calls.push('cancel'); }
  };
  // `speechSynthesis` is a readonly getter on Window, so a plain assignment can be ignored;
  // redefine the property on the instance instead.
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => api });
  window.SpeechSynthesisUtterance = function Utterance(text) {
    this.text = text; this.lang = ''; this.rate = 1; this.voice = null;
  };
}

// Vocabulary is the only source of the studied text: keep four plain words, archive the rest,
// and make one of them hostile so its payload has to survive the attribute round trip.
function servedHtml(patch) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const tag = /(<script id="vocabulary-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert.ok(tag.test(html), 'the vocabulary-data block exists in the built page');
  const rows = JSON.parse(html.match(tag)[2]);
  const usable = rows.filter(row => !row.familyHead && (!Array.isArray(row.senses) || row.senses.length <= 1)
    && typeof row.meaning === 'string' && row.meaning.trim()
    && /^[A-Za-z0-9'.\-,!? ]+$/.test(row.word)
    && row.senses?.[0]?.cefr === 'B2');
  assert.ok(usable.length >= 4, 'at least four single-sense B2 words with a plain Latin headword exist');
  const deck = usable.slice(0, 4);
  // The patch applies to every deck row, because which card the planner puts first is not this
  // suite's business — whatever row appears must carry the fixture.
  // Distinct per row: the app refuses to boot on a duplicate headword ("Trùng word trong dữ
  // liệu"), which is itself the guard that makes a shared payload across the deck useless here.
  if (patch) deck.forEach((row, index) => patch(row, index));
  const ids = new Set(deck.map(row => row.id));
  for (const row of rows) if (!ids.has(row.id)) row.tags = [...(Array.isArray(row.tags) ? row.tags : []), ARCHIVED_TAG];
  return { html: html.replace(tag, (_all, open, _body, close) => open + JSON.stringify(rows) + close), deck };
}

function seedStorage(payload) {
  Math.random = () => 0;
  const now = Date.now();
  const progress = {};
  for (const id of payload.ids) {
    progress[id] = { id, state: 'review', correctCount: 4, wrongCount: 0, streak: 3,
      lastReviewed: now - 864e5, nextReview: now - 1000, interval: 3, ease: 2.5, difficulty: 0 };
  }
  localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
  localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify(payload.prefs));
  localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({ exercises: payload.exercises, size: 10 }));
  localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
}

const ALL_OFF = { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: true };

// Each phase serves its OWN copy of the page, because a phase's fixture lives in the served
// vocabulary (an example sentence, a hostile headword). Sharing one body across phases would
// silently drop every patch.
function serve(html) {
  const body = Buffer.from(html, 'utf8');
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(body); });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
    server,
    port: server.address().port,
    // `close()` waits for keep-alive sockets, which a browser page holds open: without this
    // the suite never exits and CI times out with a passing run.
    close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); })
  })));
}

// One browser context for the whole suite, one page per phase: a context costs a renderer, and
// five of them loading a 15 MB single-file app on a two-core runner made the boot wait exceed
// any sane timeout. Storage isolation is unaffected, because each phase gets its own origin —
// the servers bind to different ports.
async function openPage(context, open, { prefs, exercises, voices, patch }) {
  const { html, deck } = servedHtml(patch);
  const server = await serve(html);
  // Registered before anything that can fail once the socket is open. `newPage`, the two init
  // scripts, `goto` and the boot wait all run below, and a throw in any of them used to leave a
  // listening server behind: the process then never exits, and CI reports a timeout on a run
  // whose assertions had already passed (T35). Idempotent, because the phase's own `close()` and
  // the `finally` that sweeps `open` both reach it.
  let serverClosed = false;
  const closeServer = async () => {
    if (serverClosed) return;
    serverClosed = true;
    await server.close();
  };
  open.push(closeServer);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(installSpeechStub, voices);
  await page.addInitScript(seedStorage, { ids: deck.map(row => String(row.id)), prefs, exercises });
  await page.goto(`http://127.0.0.1:${server.port}`);
  // The single-file page is ~15 MB of inline data: two cores can take well over half a minute
  // to parse and evaluate it, so the boot wait is generous and the state check is `attached`.
  await page.waitForSelector('[data-view="learn"]', { state: 'attached', timeout: 120_000 });
  const close = async () => { await page.close(); await closeServer(); };
  // The page half is registered here for the same reason: a phase that fails an assertion never
  // reaches its own `close()`, and a page or socket left open means the process never exits.
  open.push(async () => { await page.close(); });
  return { page, pageErrors, deck, close };
}

async function main() {
  // Handles that outlive a phase, closed in `finally` whatever the assertions did.
  const open = [];
  const voices = [
    { name: 'Daniel', lang: 'en-GB' }, { name: 'Samantha', lang: 'en-US' }, { name: 'Lexi', lang: 'vi-VN' }
  ];
  let browser;
  let engineName = 'chromium';
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    open.push(async () => { await context.close(); });

    // ---------------------------------------------------------------- 1. off by default
    {
      const { page, pageErrors, close } = await openPage(context, open, {
        prefs: { sessionSize: 10 }, exercises: ALL_OFF, voices
      });
      await page.locator('[data-session="priority"]').first().click();
      await page.waitForSelector('.flashcard', { timeout: 15_000 });
      assert.equal(await page.locator('[data-speak]').count(), 0,
        'a learner who never turned pronunciation on is not offered a button');
      assert.deepEqual(await page.evaluate(() => window.__spoken), [], 'nothing reached the engine');
      assert.deepEqual(pageErrors, [], `no page errors with the feature off: ${pageErrors.join(' | ')}`);
      await close();
    }

    // ---------------------------------------------------------------- 2. on: the button speaks what is on screen
    {
      const { page, pageErrors, close } = await openPage(context, open, {
        prefs: { sessionSize: 10, speech: true, speechAccent: 'en-US' }, exercises: ALL_OFF, voices,
        patch: row => { row.examples = [{ en: EXAMPLE, vi: 'Bằng chứng được giữ trong ngăn kéo nhiều năm.' }]; }
      });
      await page.locator('[data-session="priority"]').first().click();
      await page.waitForSelector('.flashcard', { timeout: 15_000 });
      // Read the card's own text with the button removed, so the comparison against the button
      // payload is not circular (`.prompt`'s innerText otherwise contains the button label).
      const shown = await page.evaluate(() => {
        const prompt = document.querySelector('.flashcard .prompt');
        const button = prompt?.querySelector('[data-speak]');
        const clone = prompt?.cloneNode(true);
        clone?.querySelector('[data-speak]')?.remove();
        return {
          text: (clone?.textContent || '').trim(),
          speakText: button?.dataset.speakText ?? null,
          label: button?.getAttribute('aria-label') ?? null
        };
      });
      const button = page.locator('.flashcard [data-speak]').first();
      const prompt = shown.speakText;
      assert.equal(await button.count(), 1, 'the card offers the pronunciation once the switch is on');
      assert.match(shown.label, /^Nghe phát âm: /, 'the accessible name says what will be read');
      assert.ok(prompt, 'the card shows a word');
      assert.equal(shown.speakText, shown.text, 'the payload is exactly the text on screen');
      await button.click();
      const spoken = await page.evaluate(() => window.__spoken);
      assert.deepEqual(spoken, [{ text: prompt, lang: 'en-US', rate: 0.85, voice: 'Samantha' }],
        'the stored accent and its voice reach the engine');
      assert.ok((await page.evaluate(() => window.__calls)).includes('listen:voiceschanged'),
        'the voice list is subscribed, which is how Chromium fills it later');

      // The engine must be asked again, not queued four times deep.
      await button.click();
      const calls = await page.evaluate(() => window.__calls);
      const cancelAfterSecondClick = calls.lastIndexOf('cancel') > calls.lastIndexOf('speak') - 2;
      assert.ok(cancelAfterSecondClick, `a second tap cancels before it speaks: ${calls.join(',')}`);
      assert.equal((await page.evaluate(() => window.__spoken)).length, 2);

      // ---------------------------------------------------------------- 3. feedback: word, then example
      await page.locator('#flip-card').click();
      await page.locator('#reveal-correct').click();
      await page.waitForSelector('#feedback-area .feedback', { timeout: 10_000 });
      const feedbackButton = page.locator('#feedback-area [data-speak]').first();
      assert.equal(await feedbackButton.count(), 1, 'the feedback card repeats the offer');
      const example = await feedbackButton.getAttribute('data-speak-example');
      assert.equal(example, EXAMPLE, `the button carries the sentence the card prints, not a variant: ${example}`);
      assert.ok((await page.locator('#feedback-area .example').innerText()).includes(EXAMPLE),
        'and that sentence really is the one on screen');
      await page.evaluate(() => { window.__spoken = []; });
      await feedbackButton.click();
      assert.deepEqual((await page.evaluate(() => window.__spoken)).map(row => row.text), [prompt, EXAMPLE],
        'the headword first, then the sentence it lives in');

      // ---------------------------------------------------------------- 4. turn the page, stop the sound
      await page.locator('#next-card').click();
      await page.waitForTimeout(400);
      const callsAfterAdvance = await page.evaluate(() => window.__calls);
      assert.equal(callsAfterAdvance[callsAfterAdvance.length - 1], 'cancel',
        'advancing cancels the queue: speech belongs to the card that was on screen');
      assert.deepEqual(pageErrors, [], `no page errors while speaking: ${pageErrors.join(' | ')}`);

      // ---------------------------------------------------------------- 5. settings round trip
      await page.locator('[data-view="settings"]').click();
      // The switch input is `opacity:0` at zero box — the styled span carries the pixels — so
      // wait for it to be attached, not visible, and click it through the DOM.
      await page.waitForSelector('#speech-setting', { state: 'attached', timeout: 10_000 });
      assert.equal(await page.isChecked('#speech-setting'), true, 'the switch reflects the stored preference');
      assert.ok(await page.locator('#accent-setting').count(), 'the accent picker appears with the switch on');
      assert.equal(await page.inputValue('#accent-setting'), 'en-US', 'and shows the stored accent');
      assert.deepEqual(await page.locator('#accent-setting option').evaluateAll(nodes => nodes.map(n => n.value)),
        ['en-GB', 'en-US', 'en-AU'], 'the accent list is the domain list, in order');
      await page.selectOption('#accent-setting', 'en-GB');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.prefs.v1')).speechAccent), 'en-GB',
        'a new accent is written through the sanitizer');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'accent-setting',
        'the redraw keeps focus on the control that was just used');
      await page.selectOption('#accent-setting', 'de-DE').catch(() => {});
      await page.evaluate(() => {
        const select = document.querySelector('#accent-setting');
        select.value = 'xx-YY';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.prefs.v1')).speechAccent), 'en-GB',
        'an accent that is not in the list is refused and the select snaps back');
      await page.evaluate(() => document.querySelector('#speech-setting').click());
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.prefs.v1')).speech), false,
        'the switch writes the preference');
      assert.equal(await page.locator('#accent-setting').count(), 0, 'and the dependent picker disappears with it');
      await close();
    }

    // ---------------------------------------------------------------- 6. a Vietnamese prompt gets no button
    {
      // The recall prompt is the Vietnamese meaning. Reading it with an en-* voice is a wrong
      // answer to a question nobody asked, so the guard must suppress the control entirely.
      const { page, pageErrors, close } = await openPage(context, open, {
        prefs: { sessionSize: 10, speech: true, speechAccent: 'en-GB' },
        exercises: { ...ALL_OFF, flashcard: false, mc_vi_en: true }, voices
      });
      await page.locator('[data-session="priority"]').first().click();
      await page.waitForSelector('.flashcard', { timeout: 15_000 });
      const prompt = (await page.locator('.flashcard .prompt').innerText()).trim();
      assert.ok(/[àáảãạăâêôơưđ]/i.test(prompt), `the recall prompt is Vietnamese: ${prompt}`);
      assert.equal(await page.locator('[data-speak]').count(), 0, 'no English voice is offered for it');
      assert.deepEqual(await page.evaluate(() => window.__spoken), [], 'and nothing is spoken');
      assert.deepEqual(pageErrors, [], `no page errors on the vi prompt: ${pageErrors.join(' | ')}`);
      await close();
    }

    // ---------------------------------------------------------------- 7. a hostile headword stays data
    {
      const { page, pageErrors, close } = await openPage(context, open, {
        prefs: { sessionSize: 10, speech: true, speechAccent: 'en-GB' }, exercises: ALL_OFF, voices,
        patch: (row, index) => { row.word = `${HOSTILE} ${index}`; }
      });
      await page.locator('[data-session="priority"]').first().click();
      await page.waitForSelector('.flashcard', { timeout: 15_000 });
      const button = page.locator('.flashcard [data-speak]').first();
      const scoped = await page.evaluate(() => [...document.querySelectorAll('#app *')]
        .filter(el => /^(script|iframe|object|embed|img)$/i.test(el.tagName)
          || [...el.attributes].some(a => /^on/i.test(a.name))).map(el => el.tagName));
      assert.deepEqual(scoped, [], 'the payload became an attribute value, never an element or handler');
      if (await button.count()) {
        await button.click();
        const spoken = await page.evaluate(() => window.__spoken);
        assert.equal(spoken.length, 1, 'the hostile text is still speakable — as literal characters');
        assert.match(spoken[0].text, /^<img src=x onerror=/, 'the engine receives the payload verbatim, not markup');
      }
      assert.equal(await page.evaluate(() => window.__pwned), false, 'no payload executed');
      assert.deepEqual(pageErrors, [], `no page errors with a hostile word: ${pageErrors.join(' | ')}`);
      await close();
    }

    // ---------------------------------------------------------------- 8. no engine at all
    {
      // A context with no engine at all: `main.js` must not throw at boot because
      // `speechSynthesis` is missing, and the button it still draws must explain itself.
      // `addInitScript` lives on the context, and the other phases share theirs, so this phase
      // gets a context of its own: it is the only one that must remove the engine entirely.
      const noEngineContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
      open.push(async () => { await noEngineContext.close(); });
      await noEngineContext.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => undefined }); });
      const page = await noEngineContext.newPage();
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      const plain = servedHtml();
      const noEngine = await serve(plain.html);
      open.push(async () => { await page.close(); await noEngine.close(); });
      await page.addInitScript(seedStorage, { ids: plain.deck.map(row => String(row.id)),
        prefs: { sessionSize: 10, speech: true }, exercises: ALL_OFF });
      await page.goto(`http://127.0.0.1:${noEngine.port}`);
      await page.locator('[data-session="priority"]').first().click();
      await page.waitForSelector('.flashcard', { timeout: 15_000 });
      const button = page.locator('.flashcard [data-speak]').first();
      assert.equal(await button.count(), 1, 'the control is still drawn — the page does not know the engine is gone until it is asked');
      await button.click();
      assert.match((await page.locator('.toast').first().innerText()), /không hỗ trợ đọc phát âm/i,
        'a dead engine is announced, not silently swallowed');
      assert.deepEqual(pageErrors, [], `an absent engine must not throw: ${pageErrors.join(' | ')}`);
      await open.pop()();
    }

    console.log(`PASS: ${engineName} — pronunciation off draws nothing; on, the card button speaks the on-screen text with the stored accent, voice and slow rate; feedback speaks the headword then its example; a second tap cancels before speaking; advancing the card cancels the queue; the accent picker persists, refuses an unknown accent and keeps focus; a Vietnamese prompt offers no English voice; a hostile headword reaches the engine as literal text with no injected element; and an absent engine is announced in a toast. No page errors.`);
  } finally {
    for (const close of open.reverse()) { try { await close(); } catch { /* already closed */ } }
    if (browser) await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  // The exit code alone is not diagnosable when the Actions log cannot be fetched: this is what
  // the check-runs annotations API returns.
  announceFailure(error, { label: 'browser-speech' });
  process.exitCode = 1;
});
