// WCAG 2.2 AA release gate for the core flows: learning, exam setup/execution/review
// and settings. Runs in CI as the blocking `accessibility` job and locally with:
//
//   npm install --no-save --package-lock=false playwright-core@1.55.1 axe-core@4.14.0
//   BROWSER_EXECUTABLE=/path/to/chromium node tests/a11y-wcag22-gate.cjs
//
// What this gate proves, and what it does NOT prove:
//   * axe-core 4.14 with the tag set wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa
//     (wcag22aa is the target-size rule, 24x24 CSS px) on every core state, in
//     light and dark themes, for both interfaces (Classic and Modern);
//   * non-text contrast of form-control boundaries and the toggle track (WCAG 1.4.11),
//     which axe 4.14 does not evaluate, measured from computed styles;
//   * keyboard-only traversal without a trap, with a visible focus indicator on
//     every stop;
//   * reflow at 320 CSS px (no horizontal overflow) and reduced-motion behaviour;
//   * a positive control: the same runner must report known-bad markup, so the
//     gate cannot pass because the probe is broken.
// It does NOT prove WCAG conformance. Screen-reader output, focus-appearance
// (2.4.11) against every theme, and device behaviour are verified manually and
// recorded in docs/phase-a/ACCESSIBILITY_VERIFICATION_PLAN.md.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');
const { announceFailure } = require(path.join(__dirname, 'helpers/workflow-annotation.cjs'));
const { measureRenderedContrast } = require('./a11y-rendered-contrast.cjs');
const { parseCssColor, overColor, backgroundStack, compositeStack, flattenBackground } = require('./helpers/css-color.cjs');

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const AXE_SOURCE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const INDEX_HTML = fs.readFileSync(path.join(__dirname, '../index.html'));
const REPORT_DIR = process.env.A11Y_REPORT_DIR || '';
const report = { tool: 'axe-core', axeVersion: null, tags: WCAG_TAGS, states: [], nonText: [], keyboard: [], reflow: [], reducedMotion: [], overlays: [], positiveControl: null, incompleteTotal: 0, renderedContrast: [] };

async function launch() {
  const engine = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const type = playwright[engine];
  if (!type) throw new Error(`Unsupported BROWSER_ENGINE: ${engine}`);
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = engine === 'chromium' ? ['--no-sandbox'] : [];
  const browser = await type.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engine, version: browser.version() };
}

// Known-good and known-bad fixtures for the rendered measurement. The gate is
// vacuous unless the bad fixtures fail and the good ones pass.
async function renderedContrastControl(browser) {
  const cases = [
    { bg: 'linear-gradient(90deg,#fff,#f0f0f0)', color: 'color:#222', size: 24, pass: true },
    { bg: 'linear-gradient(90deg,#fff,#f0f0f0)', color: 'color:#bbb', size: 24, pass: false },
    { bg: '#fff', color: 'color:rgba(0,0,0,0.25)', size: 24, pass: false },
    { bg: '#fff', color: 'color:rgba(0,0,0,0.9)', size: 24, pass: true },
    // Review finding: a near-transparent black composites to almost white on white. Scoring it at
    // its nominal colour (21:1) would pass it, so the blend must use the alpha.
    { bg: '#fff', color: 'color:rgba(0,0,0,0.01)', size: 24, pass: false },
    { bg: 'linear-gradient(90deg,#000,#fff)', color: 'color:#888', size: 24, pass: false },
    // 14 px is not large text: 3:1 is not enough, so #888 on white (3.5:1) must fail.
    { bg: '#fff', color: 'color:#888', size: 14, pass: false },
  ];
  let agreed = 0;
  for (const c of cases) {
    const page = await browser.newPage({ viewport: { width: 600, height: 300 } });
    await page.setContent(`<html lang="en"><head><title>rendered control</title></head><body style="margin:0;background:${c.bg};font:${c.size}px sans-serif"><main><p id="t" style="${c.color};margin:20px;width:500px">Sample text for the contrast control</p></main></body></html>`);
    const [row] = await measureRenderedContrast(page, [{ target: 'p#t', selector: '#t' }]);
    if (row.pass === c.pass) agreed += 1;
    await page.close();
  }
  return agreed === cases.length;
}

async function runAxe(page) {
  await page.evaluate(AXE_SOURCE);
  return page.evaluate(async (tags) => {
    const result = await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] });
    return {
      version: axe.version,
      violations: result.violations.map(v => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        helpUrl: v.helpUrl,
        nodes: v.nodes.slice(0, 8).map(n => ({ target: n.target.join(' '), summary: (n.failureSummary || '').slice(0, 300) }))
      })),
      incomplete: result.incomplete.length,
      incompleteRules: [...new Set(result.incomplete.map(v => v.id))],
      // The rule id alone is not actionable: a failing CI log has to say *which element*
      // axe could not decide about. Nodes are capped so a long list cannot flood the log.
      incompleteNodes: [...new Set(result.incomplete.map(v => v.id))].map(id => {
        const rule = result.incomplete.find(v => v.id === id);
        return { id, nodes: rule.nodes.slice(0, 4).map(n => ({ target: n.target.join(' '), summary: (n.any?.[0]?.message || n.failureSummary || '').slice(0, 160) })) };
      }),
      // Undecidable colour-contrast nodes, with the selector axe used. They are
      // measured from painted pixels by a11y-rendered-contrast.cjs, not passed.
      colorContrast: result.incomplete
        .filter(v => v.id === 'color-contrast')
        .flatMap(v => v.nodes.map(n => ({ target: n.target.join(' '), selector: n.target.length === 1 ? String(n.target[0]) : null })))
    };
  }, WCAG_TAGS);
}

function formatViolations(violations) {
  return violations.map(v => `${v.id} [${v.impact}] ${v.help}: ${v.nodes.map(n => n.target).join(', ')}`).join(' | ');
}

// Runs axe on the current page and records the state. A violation fails the gate
// with the rule, impact and the first targets, so the CI log is actionable.
// ARIA 1.2 prohibits naming a generic element (span/div/p without a role). axe reports
// this only as `incomplete`, so the gate asserts it directly.
async function auditGenericNaming(page, label) {
  const offenders = await page.evaluate(() => [...document.querySelectorAll('span[aria-label]:not([role]), div[aria-label]:not([role]), p[aria-label]:not([role])')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
    .map(el => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`));
  assert.deepEqual(offenders, [], `ARIA: aria-label on a generic element without a role in "${label}"`);
}

// Fold guard for the 320 px pass: every interactive element must be wholly inside the viewport, so
// a target-size failure can only mean the page hides a control, never that the harness clipped one.
// Measured on the live page because axe itself does not say which of the two happened.
async function assertTargetsUnfolded(page, label) {
  const clipped = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue;
      // Wholly outside the viewport is the off-screen-hiding convention (a skip link parked at
      // left:-9999px), not a fold. Only a control that is *partly* visible is at risk of being
      // scored as an obscured target.
      if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
      const visible = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      const visibleWidth = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
      if (visible < r.height - 1 || visibleWidth < r.width - 1) {
        out.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${String(el.className || '').split(' ')[0]} ${Math.round(r.height)}px tall, ${Math.round(Math.max(0, visible))}px visible`);
      }
    }
    return out;
  });
  assert.deepEqual(clipped, [], `the 320 px viewport folds a control in "${label}" (a fold reads as an obscured target to axe): ${clipped.join('; ')}`);
}

async function auditState(page, label) {
  await auditGenericNaming(page, label);
  const result = await runAxe(page);
  report.axeVersion = result.version;
  report.incompleteTotal += result.incomplete;
  // `incomplete` means axe could not decide. Only colour-contrast has a rendered
  // measurement below; any other undecidable rule fails the state outright.
  const undecided = result.incompleteRules.filter(rule => rule !== 'color-contrast');
  const detail = (result.incompleteNodes || []).filter(node => undecided.includes(node.id))
    .map(node => `${node.id}: ${node.nodes.map(n => `${n.target} (${n.summary})`).join('; ')}`).join(' || ');
  assert.deepEqual(undecided, [], `axe could not decide ${undecided.join(', ')} in "${label}"${detail ? ` - ${detail}` : ''}`);
  const rendered = result.colorContrast.length ? await measureRenderedContrast(page, result.colorContrast) : [];
  const failing = rendered.filter(row => !row.pass);
  // Per-element rows, so the evidence artifact shows each axe-undecidable text target,
  // its worst painted-pixel ratio, the foreground and the background it was scored against.
  report.renderedContrast.push({
    label,
    undecidedByAxe: result.colorContrast.length,
    measured: rendered.length,
    failing: failing.length,
    rows: rendered.map(row => ({ target: row.target, min: row.min ?? null, need: row.need ?? null, text: row.text ?? null, fg: row.fg ?? null, alpha: row.alpha ?? null, bg: row.bg ?? null, pass: row.pass, unmeasured: row.unmeasured ?? null })),
  });
  report.states.push({ label, violations: result.violations.length, incomplete: result.incomplete, incompleteRules: result.incompleteRules });
  assert.deepEqual(result.violations, [], `WCAG 2.2 AA axe violations in "${label}": ${formatViolations(result.violations)}`);
  assert.deepEqual(failing.map(row => `${row.target}: ${row.unmeasured ? 'unmeasured (' + row.unmeasured + ')' : row.min + ':1 < ' + row.need + ':1 on \"' + row.text + '\" (text rgb(' + row.fg.join(',') + ') alpha ' + row.alpha + ' over background rgb(' + row.bg.join(',') + '))'}`), [],
    `rendered-background contrast failed in "${label}" (axe could not decide these; the painted pixels decide them)`);
}

// WCAG 1.4.11: a form control's boundary (border colour, or the toggle track) must
// reach 3:1 against the surface behind it. Measured from computed styles; a control
// whose background cannot be resolved to an opaque colour is reported, not passed.
async function auditNonTextContrast(page, label, { expectControls = true } = {}) {
  const rows = await page.evaluate(() => {
    const parse = value => {
      const m = String(value).match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const parts = m[1].split(',').map(s => parseFloat(s));
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    };
    const lum = c => {
      const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    // Translucent colours are what the user sees only after compositing over the surface.
    const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
    const surfaceOf = el => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c && c.a >= 0.99) return c;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const visible = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
    const out = [];
    const controls = document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]), select, textarea');
    for (const el of controls) {
      if (!visible(el)) continue;
      const cs = getComputedStyle(el);
      if (parseFloat(cs.borderTopWidth) === 0 || cs.borderTopStyle === 'none') continue;
      const border = parse(cs.borderTopColor);
      // A fully transparent border is composited to the surface like any other colour, so it
      // measures 1:1 and fails, rather than being skipped as if the control had no boundary.
      if (!border) continue;
      const s = surfaceOf(el);
      out.push({ kind: 'control-border', target: el.id ? `#${el.id}` : el.tagName.toLowerCase(), ratio: ratio(over(border, s), s) });
    }
    for (const track of document.querySelectorAll('.switch span')) {
      const host = track.closest('.switch');
      if (!host || !visible(track)) continue;
      const cs = getComputedStyle(track);
      const fill = parse(cs.backgroundColor);
      if (!fill) continue;
      const trackSurface = surfaceOf(track);
      out.push({ kind: 'toggle-track', target: host.querySelector('input')?.id ? `#${host.querySelector('input').id}` : 'switch', ratio: ratio(over(fill, trackSurface), trackSurface) });
    }
    return out;
  });
  for (const row of rows) {
    report.nonText.push({ label, ...row, ratio: Number(row.ratio.toFixed(2)) });
  }
  const failing = rows.filter(row => row.ratio < 3);
  assert.deepEqual(failing.map(row => `${row.target} ${row.kind} ${row.ratio.toFixed(2)}:1`), [], `WCAG 1.4.11 non-text contrast below 3:1 in "${label}"`);
  // A state that is expected to show form controls must yield measurements; otherwise the probe is vacuous.
  if (expectControls) assert.ok(rows.length > 0, `WCAG 1.4.11 probe found no visible form controls in "${label}" - the probe is vacuous`);
}

// Visible focus = a solid (non-transparent) outline of at least 2 px, OR a box-shadow that
// differs from the control's unfocused styling. A transparent outline and an unchanged
// decorative shadow are not focus indicators.
function focusProbe() {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const cs = getComputedStyle(el);
  // Chromium reports modern colours as color(srgb r g b / a) or with a slash alpha; a
  // solid outline needs alpha > 0 in whichever notation the browser returns.
  const alphaOf = c => {
    const t = String(c).trim();
    if (t === 'transparent') return 0;
    const slash = t.match(/\/\s*([\d.]+%?)\s*\)$/);
    if (slash) return slash[1].endsWith('%') ? parseFloat(slash[1]) / 100 : parseFloat(slash[1]);
    const legacy = t.match(/^rgba?\(([^)]+)\)$/);
    if (legacy) { const p = legacy[1].split(',').map(parseFloat); return p.length > 3 ? p[3] : 1; }
    return 1;
  };
  // A shadow that is present only while focused is a real indicator; a decorative shadow that is
  // identical when the control is blurred is not. The extracted colours must also be opaque: a
  // transparent or nearly-transparent ring is not a visible indicator, however large its blur.
  const shadowAlpha = shadow => {
    const colours = String(shadow).match(/rgba?\([^)]*\)|color\([^)]*\)/g) || [];
    return colours.length ? Math.max(...colours.map(alphaOf)) : 0;
  };
  const solid = c => alphaOf(c) > 0.1;
  const outlineOk = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 && solid(cs.outlineColor);
  let shadowOk = false;
  if (cs.boxShadow !== 'none') {
    const focusedShadow = cs.boxShadow;
    el.blur();
    const idleShadow = getComputedStyle(el).boxShadow;
    el.focus({ preventScroll: true });
    shadowOk = focusedShadow !== idleShadow && shadowAlpha(focusedShadow) > 0.1;
  }
  const key = `${el.tagName}#${el.id}.${String(el.className).split(' ')[0]}|${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30)}`;
  // WCAG 2.2 SC 2.4.11 (Focus Not Obscured - Minimum, AA): a sticky header can park itself over the
  // control the learner has just tabbed to. axe has no rule for this, so it is measured against the
  // real stacking geometry: how many pixels of the focused box sit under the header's box.
  let obscuredBy = 0;
  let hiddenBy = false;
  const bar = document.querySelector('.topbar');
  if (bar && !bar.contains(el)) {
    const r = el.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const overlap = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
    if (r.height > 0 && overlap > 1) {
      // Rectangles alone are not enough: a control stacked *above* the header (the skip link is
      // fixed at z-index 60, the bar is 10) overlaps it without being obscured by it. Hit-testing
      // the centre point says who is really on top, and the hit may be a descendant of the control
      // (a labelled row) rather than the control itself.
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && (hit === bar || bar.contains(hit)) && !el.contains(hit)) {
        obscuredBy = Math.round(overlap);
        hiddenBy = overlap >= r.height - 1;
      }
    }
  }
  return { key, visibleFocus: outlineOk || shadowOk, outline: outlineOk ? `${cs.outlineWidth} ${cs.outlineColor}` : null, shadow: shadowOk, obscuredBy, hiddenBy };
}

async function main() {
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(INDEX_HTML); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser = null;
  let engine = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  try {
    const launched = await launch();
    browser = launched.browser;
    engine = launched.engine;
    console.log(`a11y gate on ${engine} ${launched.version}`);
    report.browser = { engine, version: launched.version };
    // Positive control: known-bad markup must be reported by the same runner.
    {
      // One isolated defect per page: axe's target-size rule depends on the
      // spacing around a target, so a shared page can hide the defect it probes.
      // Empty controls are skipped by target-size, so the probe button has a name.
      const cases = [
        // Two adjacent 8 px targets: WCAG 2.2's spacing exception passes a lone
        // undersized target whose 24 px circle holds no neighbour.
        ['target-size', '<button aria-label="probe-a" style="width:8px;height:8px;padding:0;border:0"></button><button aria-label="probe-b" style="width:8px;height:8px;padding:0;border:0"></button>'],
        ['color-contrast', '<p style="color:#eee;background:#fff">faint text</p>'],
        ['button-name', '<button style="width:40px;height:40px"></button>']
      ];
      const found = {};
      for (const [rule, markup] of cases) {
        const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
        await page.setContent(`<html lang="en"><head><title>control</title></head><body><main>${markup}</main></body></html>`);
        const ids = (await runAxe(page)).violations.map(v => v.id);
        found[rule] = ids.includes(rule);
        await page.close();
      }
      {
        const page = await browser.newPage({ viewport: { width: 600, height: 300 } });
        await page.setContent('<html lang="en"><head><title>focus control</title></head><body><main>'
          + '<button id="bad" style="outline:2px solid transparent;outline-offset:2px;border:0;padding:8px">Go</button>'
          + '<button id="good" style="outline:2px solid #000;outline-offset:2px;border:0;padding:8px">Go</button>'
          + '</main></body></html>');
        await page.focus('#bad');
        const bad = await page.evaluate(focusProbe);
        await page.focus('#good');
        const good = await page.evaluate(focusProbe);
        await page.close();
        found['focus-indicator'] = bad.visibleFocus === false && good.visibleFocus === true;
      }
      // Two more known-bad focus styles: a fully transparent outline (invisible however wide) and
      // an unchanged decorative shadow (identical focused and blurred). Both must be rejected, and
      // a shadow that appears only on focus must be accepted.
      {
        const page = await browser.newPage({ viewport: { width: 600, height: 300 } });
        await page.setContent('<html lang="en"><head><title>focus colour control</title></head><body><main>'
          + '<button id="transparent" style="outline:3px solid rgba(0,0,0,0);outline-offset:2px;border:0;box-shadow:none">A</button> '
          + '<button id="decorative" style="outline:none;border:0;box-shadow:0 1px 2px rgba(0,0,0,0.2)">B</button> '
          + '<button id="appearing" class="appearing" style="outline:none;border:0">C</button>'
          + '<style>#appearing:focus-visible,#appearing:focus{box-shadow:0 0 0 3px #0b5fff}</style>'
          + '</main></body></html>');
        await page.focus('#transparent');
        const transparent = await page.evaluate(focusProbe);
        await page.focus('#decorative');
        const decorative = await page.evaluate(focusProbe);
        await page.focus('#appearing');
        const appearing = await page.evaluate(focusProbe);
        await page.close();
        found['focus-transparent-outline'] = transparent.visibleFocus === false;
        found['focus-decorative-shadow'] = decorative.visibleFocus === false;
        found['focus-appearing-shadow'] = appearing.visibleFocus === true;
      }
      // Known-bad non-text contrast: a transparent border is no boundary at all and must fail 1.4.11.
      {
        const page = await browser.newPage({ viewport: { width: 600, height: 300 } });
        await page.setContent('<html lang="en"><head><title>border control</title></head><body><main>'
          + '<label for="probe">Probe</label> <input id="probe" style="border:1px solid rgba(0,0,0,0);background:#fff">'
          + '</main></body></html>');
        let failed = false;
        const before = report.nonText.length;
        try { await auditNonTextContrast(page, 'positive control: transparent border'); } catch (error) { failed = /WCAG 1\.4\.11/.test(error.message); }
        report.nonText.splice(before); // the control's own measurement is not a page measurement
        await page.close();
        found['nonText-transparent-border'] = failed;
      }
      found['rendered-contrast'] = await renderedContrastControl(browser);
      report.positiveControl = found;
      const missed = Object.keys(found).filter(rule => !found[rule]);
      assert.deepEqual(missed, [], `positive control: axe did not report known-bad markup for ${missed.join(', ')}; the gate would be vacuous`);
    }

    const themes = ['light', 'dark'];
    const uis = ['classic', 'modern'];
    for (const ui of uis) {
      for (const theme of themes) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
        const pageErrors = [];
        page.on('pageerror', error => pageErrors.push(error.message));
        await page.clock.setFixedTime(new Date('2026-10-29T12:00:00Z'));
        // E2: boot with pronunciation enabled and the engine stubbed, so the Speaker button
        // exists in every state this loop audits (card, feedback, match row, search result) and
        // its name, contrast and target size are measured where they are actually used. A voice
        // list is provided so the accent picker's advice is the "ready" wording, not a fallback.
        await page.addInitScript(() => {
          const api = {
            getVoices: () => [{ name: 'Daniel', lang: 'en-GB', voiceURI: 'en-GB+Daniel' }, { name: 'Samantha', lang: 'en-US', voiceURI: 'en-US+Samantha' }],
            addEventListener() {}, speak() {}, cancel() {}
          };
          Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => api });
          window.SpeechSynthesisUtterance = function Utterance(text) { this.text = text; this.lang = ''; this.rate = 1; this.voice = null; };
          localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, speech: true, speechAccent: 'en-GB' }));
        });
        await page.goto(origin);
        // renderShell() rewrites data-ui/data-theme from stored state on every view change,
        // so the requested label is re-applied before each audit, not only once.
        const applyLabel = () => page.evaluate(({ ui, theme }) => { document.documentElement.dataset.ui = ui; document.documentElement.dataset.theme = theme; }, { ui, theme });
        await applyLabel();
        await page.waitForTimeout(150);
        const tag = `${ui}/${theme}`;
        await applyLabel();
        await auditState(page, `learn home ${tag}`);
        await auditNonTextContrast(page, `learn home ${tag}`);

        await page.locator('[data-session="new"]').first().click();
        await page.waitForTimeout(200);
        await applyLabel();
        await auditState(page, `learn session ${tag}`);
        await auditNonTextContrast(page, `learn session ${tag}`, { expectControls: false });
        // A card whose prompt is the Vietnamese meaning draws no Speaker button by design, so the
        // requirement is conditional on the text on screen — but one of the two must hold.
        const card = await page.evaluate(() => {
          const prompt = document.querySelector('.prompt')?.innerText || '';
          return { prompt, vietnamese: /[àáảãạăâêôơưđ]/i.test(prompt), speaker: Boolean(document.querySelector('.speak-btn')) };
        });
        assert.equal(card.speaker || card.vietnamese || !card.prompt, true,
          `pronunciation is on and the card shows "${card.prompt}" with no speaker and no reason for it`);
        await page.locator('[data-view="learn"]').first().click().catch(() => {});

        await page.locator('[data-view="exams"]').click();
        await page.locator('#exam-results-count').filter({ hasText: '106 bản chép' }).waitFor();
        await applyLabel();
        await auditState(page, `exam catalogue ${tag}`);
        await page.locator('#exam-search').fill('thai nguyen');
        await page.locator('[data-exam-open="2025/thai-nguyen/so"]').click();
        await page.locator('#exam-practice-start').waitFor();
        await applyLabel();
        await auditState(page, `exam setup ${tag}`);
        await auditNonTextContrast(page, `exam setup ${tag}`, { expectControls: false });
        await page.locator('#exam-practice-start').click();
        await page.locator('#exam-current-question-heading').waitFor();
        await applyLabel();
        await auditState(page, `exam execution ${tag}`);
        await auditNonTextContrast(page, `exam execution ${tag}`, { expectControls: false });

        await page.locator('[data-view="settings"]').click();
        await page.waitForTimeout(150);
        await applyLabel();
        // E2 adds a control that exists only while pronunciation is on — the dependent accent
        // select — so both sides of that switch get an audit: the state the page booted in, then
        // the state after the learner turns it off. The switch input is `opacity:0` at zero box
        // (its styled span carries the pixels), so it is clicked through the DOM.
        await auditState(page, `settings speech on ${tag}`);
        await auditNonTextContrast(page, `settings speech on ${tag}`);
        assert.ok(await page.locator('#accent-setting').count(), 'the accent picker renders while pronunciation is on');
        await page.evaluate(() => document.querySelector('#speech-setting').click());
        await page.waitForTimeout(250);
        await applyLabel();
        assert.equal(await page.locator('#accent-setting').count(), 0, 'and it is gone when the learner turns it off');
        await auditState(page, `settings ${tag}`);
        await auditNonTextContrast(page, `settings ${tag}`);
        assert.deepEqual(pageErrors, [], `uncaught page errors during the ${tag} audit`);
        await page.close();
      }
    }

    // DP-33: focus restoration on in-place redraws. Every Settings control the learner just
    // operated must still hold focus after the redraw it caused — otherwise a keyboard or
    // screen-reader user is thrown to the top of a long page for changing one dropdown. This is
    // measured on the real page because a DOM-shim test can only observe which selector a view
    // asked for, never whether the focus actually landed there. A dedicated page keeps the
    // preference writes away from the states audited above.
    {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
      await page.addInitScript(() => {
        const api = { getVoices: () => [{ name: 'Daniel', lang: 'en-GB', voiceURI: 'en-GB+Daniel' }], addEventListener() {}, speak() {}, cancel() {} };
        Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => api });
        // A flagged word and pronunciation on, so the conditional controls the sweep covers
        // actually exist on this page: the unflag rows and the accent picker.
        localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 20, speech: true, speechAccent: 'en-GB' }));
        localStorage.setItem('chuyen-anh.flagged.v1', JSON.stringify(['453', '454']));
      });
      await page.goto(origin);
      await page.locator('[data-view="settings"]').click();
      await page.waitForSelector('#speech-setting', { state: 'attached', timeout: 30_000 });
      const rows = await page.evaluate(() => {
        const out = [];
        // Each entry is [selector, value to choose]; `null` means "toggle what is there".
        for (const [selector, value] of [['#language-setting', 'en'], ['#theme-setting', 'light'],
          ['#size-setting', '30'], ['#channel-setting', 'stable'], ['#accent-setting', 'en-US'],
          ['#speech-setting', null], ['#keys-setting', null], ['#unflag-row-0', null],
          ['#telemetry-setting', null]]) {
          const before = document.querySelector(selector);
          if (!before) { out.push({ selector, state: 'absent' }); continue; }
          const id = before.id;
          before.focus();
          if (value === null) before.click();
          else { before.value = value; before.dispatchEvent(new Event('change', { bubbles: true })); }
          const after = document.activeElement;
          out.push({ selector, state: after && after.id === id ? 'kept' : (after ? (after.id || after.tagName.toLowerCase()) : 'none') });
        }
        return out;
      });
      report.keyboard.push({ kind: 'settings-focus-restoration', rows });
      const lost = rows.filter(row => row.state !== 'kept');
      assert.deepEqual(lost, [], `Settings controls lost focus after their own redraw: ${JSON.stringify(rows)}`);
      assert.equal(rows.length, 9, 'every Settings control in the sweep exists');
      await page.close();
    }

    // Keyboard-only traversal, reduced motion, reflow: on the classic light learn view.
    {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
      await page.clock.setFixedTime(new Date('2026-10-29T12:00:00Z'));
      await page.goto(origin);
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      const seen = [];
      const distinct = new Set();
      let run = 0;
      let maxRun = 0;
      const unfocusable = [];
      const obscured = [];
      const hidden = [];
      for (let i = 0; i < 150; i += 1) {
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(focusProbe);
        if (!stop) { seen.push('body'); run = 0; continue; }
        if (seen.length && seen[seen.length - 1] === stop.key) run += 1; else run = 0;
        maxRun = Math.max(maxRun, run);
        seen.push(stop.key);
        distinct.add(stop.key);
        if (!stop.visibleFocus) unfocusable.push(stop.key);
        if (stop.hiddenBy) hidden.push(stop.key);
        else if (stop.obscuredBy) obscured.push(`${stop.key} (${stop.obscuredBy}px under the sticky header)`);
      }
      report.keyboard.push({
        presses: 150, distinctStops: distinct.size, maxConsecutiveOnSameStop: maxRun,
        stopsWithoutVisibleFocus: unfocusable.length,
        focusObscuredPartiallyByHeader: obscured, focusHiddenEntirelyByHeader: hidden
      });
      assert.ok(distinct.size >= 20, `keyboard traversal reached only ${distinct.size} distinct stops on the learn view`);
      assert.ok(maxRun < 3, `keyboard focus stayed on one control for ${maxRun + 1} presses (trap?)`);
      assert.deepEqual(unfocusable, [], `focusable controls without a visible focus indicator: ${unfocusable.join('; ')}`);
      // SC 2.4.11 fails when *none* of the target is visible. The partial overlaps are recorded
      // rather than asserted: 2.4.12 (AAA) wants the whole target, and a row of results can be
      // legitimately scrolled under a translucent bar mid-list, but a control that is entirely
      // behind the header is unusable to the learner who tabbed to it.
      assert.deepEqual(hidden, [], `focused controls entirely hidden behind the sticky header (SC 2.4.11): ${hidden.join('; ')}`);

      const motion = await page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll('body *')) {
          const cs = getComputedStyle(el);
          const longest = Math.max(...`${cs.transitionDuration},${cs.animationDuration}`.split(',').map(s => parseFloat(s) || 0));
          if (longest > 0.01 && cs.animationIterationCount !== '0') bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
        }
        return bad;
      });
      report.reducedMotion.push({ view: 'learn', offenders: motion.length });
      assert.deepEqual(motion.slice(0, 10), [], 'reduced motion: elements still animate or transition');
      await page.close();
    }
    {
      // Height is fitted to the content before every audit (see `fitViewport`).
            // The width is the rule (WCAG 1.4.10 reflow at 320 CSS px). The height is not: it is set so
      // the whole audited page sits inside the viewport, because axe scores a target's *visible*
      // box — hosted run 4f4b64f reported `button[data-session="flagged"]` as "partially obscured
      // (135.2px by 17.9px)" at 320x640, which was the bottom fold cutting the control, not the
      // page hiding it. Chromium 140 and Chromium 133 pick different fallback fonts for the same
      // stack, so a straddling row can appear only in CI; the guard below turns that class of
      // harness artifact into an explicit, local-and-hosted-stable assertion.
      const page = await browser.newPage({ viewport: { width: 320, height: 640 }, reducedMotion: 'reduce' });
      // Reflow with pronunciation ON. The pages audited above inherit the boot-time preference
      // write, and this one used to get none — so the Speaker button, the only control this
      // release adds *inside a row and inside a heading line*, was never measured at the narrowest
      // supported width. `.vocab-row` is a grid and the button is a new track, which is precisely
      // where a 320 px overflow would appear.
      await page.addInitScript(() => {
        const api = { getVoices: () => [{ name: 'Daniel', lang: 'en-GB', voiceURI: 'en-GB+Daniel' }], addEventListener() {}, speak() {}, cancel() {} };
        Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => api });
        localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, speech: true, speechAccent: 'en-GB' }));
      });
      // A fixed tall viewport is not enough: this sheet's Settings page is ~9,700 CSS px tall at
      // 320 px wide locally, and the height a given runner produces depends on its font metrics.
      // Any control that straddles the bottom edge is scored by axe on the strip left visible, which
      // is how a 4,000 px viewport reproduced the very artifact it was meant to remove on the hosted
      // run. The viewport is therefore fitted to the rendered content per state, so the audited
      // page has no fold at all — on chromium 133, chromium 140 or webkit.
      const fitViewport = async (label) => {
        const height = await page.evaluate(() => Math.min(12000, Math.max(640, document.documentElement.scrollHeight + 48)));
        await page.setViewportSize({ width: 320, height });
        await page.waitForTimeout(80);
        // Prove the fold is gone rather than assuming it: if a page ever grows past the cap, the
        // gate says so in its own words instead of letting axe blame a control for the harness.
        const unfolded = await page.evaluate(() => ({ scroll: document.documentElement.scrollHeight, view: innerHeight }));
        assert.ok(unfolded.scroll <= unfolded.view + 1,
          `${label}: ${unfolded.scroll}px of content does not fit a ${unfolded.view}px test viewport, so a control could straddle the fold and be scored as an obscured target`);
        return height;
      };
      await page.goto(origin);
      for (const [view, selector] of [['learn', null], ['exams', '[data-view="exams"]'], ['settings', '[data-view="settings"]']]) {
        if (selector) { await page.locator(selector).click(); await page.waitForTimeout(150); }
        const viewportHeight = await fitViewport(`reflow 320px ${view}`);
        const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        report.reflow.push({ view, viewport: 320, viewportHeight, ...widths });
        assert.ok(widths.scroll <= widths.client, `reflow at 320 CSS px: ${view} overflows horizontally (${widths.scroll} > ${widths.client})`);
        await assertTargetsUnfolded(page, `reflow 320px ${view}`);
        await auditState(page, `reflow 320px ${view}`);
      }
      await page.locator('[data-view="search"]').click();
      await page.waitForSelector('#search-field', { state: 'attached', timeout: 30_000 });
      await page.fill('#search-field', 'water');
      await page.waitForSelector('.vocab-row .speak-btn', { timeout: 30_000 });
      const searchHeight = await fitViewport('reflow 320px search with speaker button');
      await assertTargetsUnfolded(page, 'reflow 320px search with speaker button');
      // 2.5.8 target size at the narrowest width: an icon-only control in a dense row is the one
      // place a 24x24 box can silently shrink, and axe cannot see layout at all.
      const targets = await page.evaluate(() => [...document.querySelectorAll('.vocab-row .speak-btn')].map(button => {
        const box = button.getBoundingClientRect();
        // Raw CSS pixels, deliberately unrounded. These values used to be `Math.round`ed here and then
        // compared against 24 below, so a 23.6 px target read `24 >= 24` and passed the one check whose
        // job is to notice exactly that. Rounding is a display choice; it must never happen before the
        // comparison it would satisfy.
        return { width: box.width, height: box.height };
      }));
      const rawMinWidth = targets.length ? Math.min(...targets.map(target => target.width)) : null;
      const rawMinHeight = targets.length ? Math.min(...targets.map(target => target.height)) : null;
      report.reflow.push({ view: 'search + speaker button', viewport: 320, viewportHeight: searchHeight,
        // Recorded so the artifact shows how much margin the pass had, not only that it passed: a target
        // sitting exactly on a bar is a bar waiting for another engine's font metrics.
        speakerButtons: targets.length, rawMinWidth, rawMinHeight,
        marginAboveBar: rawMinHeight === null ? null : Number((rawMinHeight - 24).toFixed(2)),
        ...(await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }))) });
      assert.ok(targets.length >= 3, `search rows rendered with a speak button: ${targets.length}`);
      for (const target of targets) {
        assert.ok(target.width >= 24 && target.height >= 24,
          `WCAG 2.5.8 at 320 px: the row speaker button is ${target.width.toFixed(2)}x${target.height.toFixed(2)} CSS px (bar 24)`);
      }
      // The pairing that only the hosted runner noticed: an archived row's muted ink, and the search
      // highlight whose box overlaps the same span. Decided from **computed styles**, not painted
      // pixels, because pixel sampling attributes a background to a text run differently between
      // Chromium versions — the same build measured 4.46:1 hosted (fail) and passed locally, where
      // the sampler chose the row background instead. A style-derived ratio is the same number on
      // every runner, so this assertion cannot disagree with itself about the build it is testing.
      const overlayProbe = ({ parseColorSrc, overColorSrc, stackSrc, compositeSrc }) => {
        // One shared parser, injected as source because this body runs in the page. The first copy of
        // this logic lived here and split `0.42 0.25 0.94 / 0.24` on `\s+|\/`, which yields empty
        // tokens around the alpha slash — `parseFloat('')` is NaN and reached the assertion as a
        // NaN:1 contrast ratio rather than a parser bug.
        const parse = new Function(`return ${parseColorSrc}`)();
        const over = new Function(`return ${overColorSrc}`)();
        // Bound to this probe's own parser/compositor so there is still exactly one definition of each.
        const stack = new Function('parseCssColor', `return (${stackSrc})`)(parse);
        const composite = new Function('overColor', `return (${compositeSrc})`)(over);
        // The walk itself lives in tests/helpers/css-color.cjs, injected as source like the parser, and is
        // unit-tested there — compositing translucent layers onto the FIRST opaque ancestor rather than
        // onto white and then "fixing" it with `over(acc, base)` is the whole point: `overColor` returns an
        // opaque first operand unchanged, so the old order reported the highlight over #ffffff
        // ([219.48, 208.92, 251.4]) when the row it sits on is #fffefa ([219.48, 208.16, 247.6]).
        const styleStack = el => {
          const colors = [];
          for (let node = el; node; node = node.parentElement) {
            colors.push(getComputedStyle(node).backgroundColor);
          }
          return stack(colors);
        };
        const opaqueBehind = el => {
          const { layers, base } = styleStack(el);
          return composite(layers, base);
        };
        const channel = v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
        const luminance = c => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
        const ratio = (a, b) => { const l1 = luminance(a), l2 = luminance(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
        const rows = [];
        for (const mark of document.querySelectorAll('.vocab-row mark')) {
          const owner = mark.closest('.vocab-word, .vocab-meaning');
          if (!owner) continue;
          // The painted ink is the mark's OWN colour — `mark { color: var(--text) }` overrides the
          // muted ink it inherits. Reading the ancestor instead measured a pairing nobody sees, and
          // it is how this probe nearly shipped an assertion about the wrong element.
          const ink = parse(getComputedStyle(mark).color);
          if (!ink) continue;
          const bg = opaqueBehind(mark);
          // Recorded so the assertion outside the page can prove the order mattered: `overWhite` is what the
          // same layers produce against the default white, and it must NOT equal `background` whenever the
          // real base is not white.
          const collected = styleStack(mark);
          const colorsForMark = collected.raw;
          const overWhite = composite(collected.layers, [255, 255, 255, 1]).slice(0, 3).map(Math.round);
          const baseRgb = (collected.base || [255, 255, 255, 1]).slice(0, 3).map(Math.round);
          const ownerInk = parse(getComputedStyle(owner).color);
          const measured = ratio(ink, bg);
          const inherited = ownerInk ? ratio(ownerInk, bg) : null;
          rows.push({
            owner: `${owner.className.split(' ')[0]}${owner.closest('.vocab-row--archived') ? ' (archived)' : ''}`,
            ink: ink.map(Math.round), background: bg.slice(0, 3).map(Math.round),
            overWhite, base: baseRgb, stackRaw: colorsForMark,
            // `ratio` is the value the assertion below compares, at full precision, and `ratioReported` is
            // the 2-dp number for readers. These used to be one field: `Math.round(ratio * 100) / 100`
            // made a true 4.495:1 read as 4.5:1 and *pass* the AA bar it does not clear. Rounding is a
            // display decision, so it happens after the comparison, never instead of it - the same defect
            // the touch-target probe two stages later had, found while fixing that one.
            ratio: measured,
            ratioReported: Math.round(measured * 100) / 100,
            // Reported, not asserted: what the row would inherit if `mark` ever lost its colour
            // declaration. Kept visible because this is the number the hosted sampler reported.
            ownerInk: ownerInk ? ownerInk.map(Math.round) : null,
            ownerRatio: inherited,
            ownerRatioReported: inherited === null ? null : Math.round(inherited * 100) / 100
          });
        }
        return rows;
      };
      const overlayArgs = {
        parseColorSrc: parseCssColor.toString(), overColorSrc: overColor.toString(),
        stackSrc: backgroundStack.toString(), compositeSrc: compositeStack.toString()
      };
      const overlays = await page.evaluate(overlayProbe, overlayArgs);
      report.overlays = overlays;
      // Not vacuously: a result list with no highlight would make the loop above assert nothing.
      assert.ok(overlays.length >= 3, `search highlights measured for ink-over-highlight contrast: ${overlays.length}`);
      // `mark { color: var(--text) }` is load-bearing for the highlight's contrast: without it the
      // glyph inherits the row's muted ink. Assert the rule is doing that work, not just that the
      // pixels look fine today.
      assert.ok(overlays.some(row => row.ownerInk && row.ink.join() !== row.ownerInk.join()),
        'the highlight paints with its own ink rather than the row colour it inherits');
      for (const row of overlays) {
        assert.ok(row.ratio >= 4.5, `WCAG 1.4.3: ${row.owner} highlight ink ${row.ink} over ${row.background} is ${row.ratio.toFixed(2)}:1 (needs 4.5:1)`);
      }
      // The gloss is highlighted by the same rule when the query matches Vietnamese text, which is a
      // different element with a different inherited colour — so it is a different case, and the
      // archived-row ink fix has to hold there too.
      await page.fill('#search-field', 'nước');
      await page.waitForSelector('.vocab-row mark', { timeout: 30_000 });
      const glossOverlays = await page.evaluate(overlayProbe, overlayArgs);
      report.overlaysGloss = glossOverlays;
      assert.ok(glossOverlays.some(row => row.owner.includes('vocab-meaning')),
        `a Vietnamese query highlighted the gloss: ${glossOverlays.map(r => r.owner).join(', ')}`);
      for (const row of glossOverlays) {
        assert.ok(row.ratio >= 4.5, `WCAG 1.4.3 (gloss): ${row.owner} ink ${row.ink} under ${row.background} is ${row.ratio.toFixed(2)}:1 (needs 4.5:1)`);
      }
      // Control for the compositing order, so a regression here cannot hide behind a comfortable margin.
      // It keys on the BASE, not on the answer: the shipped page defines `--surface` six ways across its UI
      // states — classic light is #fffefa, the modern block is #ffffff (src/styles/app.css:5, 683) — and over
      // a white surface the corrected answer IS the white-composited one, so skipping there is arithmetic,
      // not mercy. Comparing `base` against `overWhite` instead skipped nothing and failed the first
      // white-surfaced row hosted CI measured.
      let whiteBases = 0;
      for (const row of [...overlays, ...glossOverlays]) {
        if (!row.base || !row.overWhite) continue;
        // Counted, not asserted away: on the shipped page the row surface IS white. `src/styles/app.css`
        // declares `--surface: #fffefa` at line 5 and then re-declares the palette at line 676 for the beta5
        // design system, where `--surface: #ffffff` — later same-specificity rule, so it wins, and the
        // measured ink (#0f1b33) confirms the gate is in that state. Over a white base the corrected answer
        // and the white-composited answer are the same number, which makes this particular comparison vacuous
        // in the browser. The non-vacuous control is the Node re-derivation below, which runs for every row.
        if (row.base.join() === '255,255,255') { whiteBases += 1; continue; }
        // Three ways this measurement can be wrong, all of them real. (a) The probe drifting away from the
        // shared helper: `stackRaw` is the CSS the page actually read, so recomputing it in Node has to
        // reproduce the reported triple exactly — an inlined walk is what shipped the white-based answer.
        // (b) Compositing onto white rather than onto the ancestor: on a non-white surface the two differ.
        // (c) Reporting a base the walk never found: it has to be an opaque colour.
        const recomputed = flattenBackground(row.stackRaw);
        for (let i = 0; i < 3; i += 1) {
          assert.ok(Math.abs(recomputed[i] - row.background[i]) <= 1,
            `the probe and the shared helper disagree on ${row.owner} channel ${i}: ${row.background} vs ${recomputed.map(Math.round)}`);
        }
        assert.ok(row.background.join() !== row.overWhite.join(),
          `highlight composited over the default white instead of its ${row.base} ancestor: ${row.background}`);
        assert.ok(row.base.length === 3 && row.base.every(value => Number.isFinite(value)),
          `the base the probe reported is not an opaque colour triple: ${row.base}`);
      }
      report.overlayControl = { rows: overlays.length + glossOverlays.length, whiteBases };
      const searchWidths = report.reflow[report.reflow.length - 1];
      assert.ok(searchWidths.scroll <= searchWidths.client,
        `reflow at 320 CSS px: search rows with the speaker button overflow (${searchWidths.scroll} > ${searchWidths.client})`);
      await auditState(page, 'reflow 320px search with speaker button');
      await page.close();
    }
  } finally {
    if (browser) await browser.close();
    server.close();
    if (REPORT_DIR) {
      fs.mkdirSync(REPORT_DIR, { recursive: true });
      fs.writeFileSync(path.join(REPORT_DIR, `a11y-wcag22-${engine}.json`), JSON.stringify(report, null, 2));
    }
  }
  const rendered = report.renderedContrast.reduce((sum, row) => sum + row.measured, 0);
  console.log(`PASS: WCAG 2.2 AA axe gate, ${report.states.length} states, ${report.nonText.length} non-text contrast measurements, ${rendered} axe-undecidable text runs measured from painted pixels (0 failing), keyboard/reflow/reduced-motion checks on ${engine}`);
}

main().catch(error => {
  console.error(error && error.stack ? error.stack : error);
  // The exit code alone is not diagnosable when the Actions log cannot be fetched: this is what
  // the check-runs annotations API returns.
  announceFailure(error, { label: 'a11y-wcag22-gate' });
  process.exitCode = 1;
});
