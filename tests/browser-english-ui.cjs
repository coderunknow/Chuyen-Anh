// The English interface must not leak Vietnamese.
//
// WHY THIS TEST EXISTS. The application translates its own interface: every
// text node and every translatable attribute inside the app root is passed
// through the translation table when the page is in English. Three places are
// OUTSIDE that mechanism, and each of them was found by this test rather than
// by reading the code:
//
//   1. the boot-recovery panel, which sits outside the app root because the
//      app code must not be able to prevent it from showing - and the app
//      code may be exactly what failed;
//   2. the native confirm() dialogs, which are outside the DOM entirely;
//   3. a label built as "prefix + word" in one string, which no dictionary
//      entry can match.
//
// The test drives the SHIPPED page in a real browser, in English, and reads
// every visible string. What it tolerates is stated explicitly:
//   * dataset content (a Vietnamese gloss, a province name, a school name) -
//     the content keeps its source language by design, so the test compares
//     the visible text with the values in the page's own data blocks;
//   * the product name and the language names, which are names, not text;
//   * script, style and noscript content, which is not rendered.
//
// A finding is a visible Vietnamese string that is none of those.
//
// Optional dependency, like the other browser suites: no production or CI
// dependency is added.
//   npm install --no-save --package-lock=false playwright-core @sparticuz/chromium@133.0.0
//   node tests/browser-english-ui.cjs
// Alternatively provide BROWSER_EXECUTABLE with playwright-core installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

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

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// The elements whose text the app deliberately keeps in the source language:
// the exam transcript, the vocabulary itself, the product name.
const PROTECTED = '.exam-document, .exam-question-source, .vocab-word, .vocab-meaning, .vocab-pos, .vocabulary-metadata dd, .prompt, .option, .example em, .example span, .code, .about-name';

// The Vietnamese letters, spelled out. A Vietnamese sentence uses them; an
// English one and a proper noun from the dataset do not.
const VIETNAMESE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/i;

// Runs in the page: every visible string that still carries Vietnamese text.
function collectVisibleText(protectedSelectors) {
  // The regex is defined inside the function: the function body is evaluated
  // in the page, where the outer scope does not exist.
  const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/i;
  const out = [];
  const visit = node => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const text = child.nodeValue.trim();
        if (!text || !VI.test(text)) continue;
        const parent = child.parentElement;
        if (!parent || parent.closest(protectedSelectors)) continue;
        // Script, style and noscript content is not rendered.
        if (parent.closest('script, style, noscript, template')) continue;
        out.push({ kind: 'text', value: text.slice(0, 200), where: parent.className || parent.tagName });
        continue;
      }
      if (child.nodeType !== 1) continue;
      if (child.matches('script, style, noscript, template')) continue;
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = child.getAttribute(name);
        if (!value || !VI.test(value)) continue;
        // An attribute on a protected element carries dataset content (the
        // gloss of a word), which keeps its source language.
        if (child.closest(protectedSelectors)) continue;
        out.push({ kind: name, value: value.slice(0, 200), where: child.className || child.tagName });
      }
      visit(child);
    }
  };
  visit(document.body);
  return out;
}

// The values the shipped data carries in Vietnamese. A visible string that is
// one of them is content, not interface.
function datasetValues() {
  const values = new Set();
  const read = id => {
    const node = document.getElementById(id);
    if (!node) return;
    let parsed = null;
    try { parsed = JSON.parse(node.textContent || '[]'); } catch (error) { return; }
    const visit = value => {
      if (typeof value === 'string') { values.add(value.trim()); return; }
      if (Array.isArray(value)) { value.forEach(visit); return; }
      if (value && typeof value === 'object') {
        for (const [key, item] of Object.entries(value)) {
          // The keys are the app's own field names, not content.
          if (['id', 'word', 'pos', 'tags', 'createdAt', 'familyHead', 'type', 'pattern', 'year', 'unit', 'source', 'url', 'sha256'].includes(key)) continue;
          visit(item);
        }
      }
    };
    visit(parsed);
  };
  ['vocabulary-data', 'phrase-data', 'exam-data', 'exam-catalogue'].forEach(read);
  return [...values];
}

async function main() {
  // A second copy of the page whose module script fails on purpose. The
  // boot-recovery panel has to work in exactly that situation, and it cannot
  // be revealed on a page that booted: the application announces "boot ready"
  // and the panel refuses to show again.
  const openTag = '<script type="module" id="app-script">';
  const openAt = html.indexOf(openTag);
  const closeAt = openAt < 0 ? -1 : html.indexOf('</script>', openAt);
  const brokenHtml = openAt < 0 || closeAt < 0
    ? html
    : `${html.slice(0, openAt + openTag.length)}throw new Error('synthetic boot failure');${html.slice(closeAt)}`;

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(req.url === '/broken' ? brokenHtml : html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  let engineName = 'chromium';
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });

    // The interface language is a device setting with its own storage key.
    await page.evaluate(() => localStorage.setItem('chuyen-anh.language.v1', 'en'));
    await page.reload();
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });

    const dataValues = new Set(await page.evaluate(datasetValues));
    const findings = [];

    // Is this visible string content from the shipped data rather than
    // interface text? A string qualifies when it is a data value, or when it
    // is made of data values joined by the "·" separator the app uses
    // (a paper's province and unit), with a technical suffix the app adds
    // (the SHA-256 of an asset).
    const isDatasetContent = value => {
      const candidate = value.replace(/^[·\-—–]\s*/, '').trim();
      if (dataValues.has(candidate)) return true;
      const parts = candidate.split('·').map(part => part.trim()).filter(Boolean);
      if (!parts.length) return false;
      return parts.every(part => dataValues.has(part) || /^(SHA-256|[0-9a-f]{16,64})$/i.test(part) || /^\d{4}\s*[→←]?$/.test(part));
    };

    const scan = async label => {
      const rows = await page.evaluate(collectVisibleText, PROTECTED);
      for (const row of rows) {
        // A string that is made of values from the shipped data is content.
        if (isDatasetContent(row.value)) continue;
        // The product name and the language names are names, not interface text.
        if (/^Chuyên Anh\b/.test(row.value)) continue;
        if (row.value === 'Tiếng Việt') continue;
        findings.push({ view: label, ...row });
      }
    };

    const views = ['learn', 'dashboard', 'search', 'phrases', 'exams', 'settings'];
    for (const view of views) {
      await page.locator(`[data-view="${view}"]`).first().click();
      await page.waitForTimeout(600);
      await scan(view);
    }

    // The paper view is part of the interface too, and it is the one that
    // needs the whole archive to be loaded.
    await page.locator('[data-view="exams"]').first().click();
    await page.waitForTimeout(600);
    const openPaper = page.locator('[data-exam-open]').first();
    if (await openPaper.count()) {
      await openPaper.click();
      await page.waitForTimeout(1200);
      await scan('exam-detail');
    }

    assert.deepEqual(findings, [],
      `the English page shows Vietnamese interface text:\n${findings.map(row => `  [${row.view}] ${row.kind}: ${JSON.stringify(row.value)} (${row.where})`).join('\n')}`);

    // The boot-recovery panel is outside the app root, so the module's
    // localizer never reaches it. It has to pick the language itself, and it
    // has to do it when the module - the thing that would have translated it -
    // never runs at all.
    const brokenPage = await context.newPage();
    const brokenErrors = [];
    brokenPage.on('pageerror', () => { /* the synthetic failure is the point */ });
    await brokenPage.goto(`http://127.0.0.1:${server.address().port}/broken`);
    await brokenPage.waitForSelector('#boot-recovery:not([hidden])', { timeout: 15_000 });
    const panel = await brokenPage.evaluate(() => ({
      title: document.getElementById('boot-recovery-title').textContent,
      detail: document.getElementById('boot-recovery-detail').textContent,
      hint: document.querySelector('.boot-recovery-hint').textContent,
      reload: document.getElementById('boot-recovery-reload').textContent
    }));
    for (const [key, value] of Object.entries(panel)) {
      assert.ok(!VIETNAMESE.test(value), `the boot-recovery ${key} is not Vietnamese: ${JSON.stringify(value)}`);
    }
    assert.match(panel.detail, /synthetic boot failure/, 'the panel still carries the failure reason');
    assert.match(panel.reload, /Reload/i, 'the reload action is in English');
    assert.match(panel.title, /could not start/i, 'the title is in English');

    // The Vietnamese page keeps its own language: the bilingual panel must not
    // have replaced the Vietnamese copy.
    await brokenPage.evaluate(() => localStorage.setItem('chuyen-anh.language.v1', 'vi'));
    await brokenPage.reload();
    await brokenPage.waitForSelector('#boot-recovery:not([hidden])', { timeout: 15_000 });
    const vietnamesePanel = await brokenPage.evaluate(() => ({
      title: document.getElementById('boot-recovery-title').textContent,
      detail: document.getElementById('boot-recovery-detail').textContent
    }));
    assert.ok(VIETNAMESE.test(vietnamesePanel.title), `the Vietnamese page keeps the Vietnamese panel: ${JSON.stringify(vietnamesePanel.title)}`);
    assert.ok(VIETNAMESE.test(vietnamesePanel.detail), `the Vietnamese page keeps the Vietnamese detail: ${JSON.stringify(vietnamesePanel.detail)}`);
    assert.match(vietnamesePanel.detail, /Lỗi khi khởi động/, 'the Vietnamese failure prefix is kept');

    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS: ${engineName} — the English interface shows no Vietnamese interface text`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(`FAIL: ${error && error.stack ? error.stack : error}`);
  process.exit(1);
});
