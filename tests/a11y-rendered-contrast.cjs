'use strict';
// Rendered-background contrast measurement for the WCAG 2.2 AA gate.
//
// axe-core reports `color-contrast` as *incomplete* when it cannot determine the
// background (a gradient, a translucent layer, or a text run too short to judge).
// Those results are not passes. This module decides them from painted pixels:
//
//   1. For every text node under each undecidable element, record its geometry
//      (client rects in document coordinates) and its ORIGINAL computed colour,
//      font size, weight and effective opacity. This happens before text is hidden.
//   2. Hide all text (transparent colour, no shadows) and take one full-page PNG.
//      Backgrounds and gradients are unchanged, so each sampled pixel is the
//      background the learner sees behind that text.
//   3. Decode the PNG in a blank about:blank page (no application content-security
//      policy, no new npm dependency) and, for every pixel in every text run, blend
//      the text colour (with its alpha) over that background pixel and compute the
//      WCAG contrast ratio. A run scores its WORST pixel, so a gradient that is
//      light at one end fails the text placed there.
//   4. A run passes at 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold).
//      Unresolvable targets (no selector match, non-sRGB colour, no painted text,
//      every run outside the screenshot) are reported as unmeasured and FAIL.
//
// Limits, stated rather than hidden: device scale 1; fixed-position overlays appear
// where a full-page screenshot draws them; only the states the gate visits are
// measured.

const HIDE_TEXT_CSS = '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } '
  + 'input, textarea, select, option { color: transparent !important; }';

// Executed in the application page. Scrolls the target into view and returns its
// text runs in VIEWPORT coordinates, with the ORIGINAL colours, before any style
// change. Viewport sampling matches what the learner sees at that scroll position,
// including fixed or sticky layers; a full-page capture mis-places them.
function collectTextRuns(target) {
  const alphaOf = el => {
    let a = 1;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const o = parseFloat(getComputedStyle(e).opacity);
      if (!Number.isNaN(o)) a *= o;
    }
    return a;
  };
  const el = target.selector ? document.querySelector(target.selector) : null;
  if (!el) return { target: target.target, unmeasured: 'selector did not resolve to one element', runs: [] };
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  const runs = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const parent = node.parentElement;
    if (!parent) continue;
    const cs = getComputedStyle(parent);
    // Chromium serialises a resolved colour in whichever notation produced it, and `color-mix()`
    // (used across this sheet, and required by any theme-relative ink) comes back as
    // `color(srgb 0.168 0.218 0.316)`, not `rgb(43, 56, 81)`. Reading only the rgb() form silently
    // turned every such element "unmeasured", which the gate counts as a failure - so a *style*
    // change looked like a contrast regression. Percentages are accepted too, and the alpha is
    // multiplied by the element's effective opacity as before.
    const tokens = body => body.trim().split(/[\s,/]+/).filter(Boolean);
    const to255 = (token, scaled) => {
      const value = parseFloat(token);
      if (Number.isNaN(value)) return NaN;
      if (token.endsWith('%')) return (value / 100) * 255;
      return scaled ? value * 255 : value;
    };
    const alpha = (token, fallback) => {
      if (token === undefined) return fallback;
      return token.endsWith('%') ? parseFloat(token) / 100 : parseFloat(token);
    };
    const rgbMatch = cs.color.match(/^rgba?\(([^)]+)\)$/i);
    const srgbMatch = cs.color.match(/^color\(\s*srgb(?:\s+linear-rgb)?\s+([^)]+)\)$/i);
    if (!rgbMatch && !srgbMatch) {
      return { target: target.target, unmeasured: `text colour is not an sRGB value: ${cs.color}`, runs: [] };
    }
    const scaled = Boolean(srgbMatch);
    const parts = tokens((rgbMatch || srgbMatch)[1]);
    const p = [to255(parts[0], scaled), to255(parts[1], scaled), to255(parts[2], scaled), alpha(parts[3], 1)];
    if (p.slice(0, 3).some(Number.isNaN)) {
      return { target: target.target, unmeasured: `text colour is unreadable: ${cs.color}`, runs: [] };
    }
    const size = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width <= 0 || r.height <= 0) continue;
      runs.push({
        x: r.left, y: r.top, w: r.width, h: r.height,
        fg: [p[0], p[1], p[2]], a: p[3] * alphaOf(parent), large,
        text: node.nodeValue.trim().slice(0, 40)
      });
    }
  }
  if (!runs.length) return { target: target.target, unmeasured: 'no painted text runs', runs: [] };
  return { target: target.target, runs };
}

// Executed in the blank decoder page. `arg` = { png64, measured }.
async function scoreRuns(arg) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + arg.png64;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return arg.measured.map(entry => {
    if (entry.unmeasured) return { target: entry.target, unmeasured: entry.unmeasured, min: null, pass: false };
    let worst = null;
    let scored = 0;
    for (const run of entry.runs) {
      const x0 = Math.max(0, Math.floor(run.x)), x1 = Math.min(width, Math.ceil(run.x + run.w));
      const y0 = Math.max(0, Math.floor(run.y)), y1 = Math.min(height, Math.ceil(run.y + run.h));
      if (x1 <= x0 || y1 <= y0) { run.min = null; continue; }
      let runMin = Infinity;
      let worstBg = null;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          const br = data[i], bg = data[i + 1], bb = data[i + 2];
          const a = run.a;
          const fr = a * run.fg[0] + (1 - a) * br;
          const fgc = a * run.fg[1] + (1 - a) * bg;
          const fb = a * run.fg[2] + (1 - a) * bb;
          const rt = ratio(lum(fr, fgc, fb), lum(br, bg, bb));
          if (rt < runMin) { runMin = rt; worstBg = [br, bg, bb]; }
        }
      }
      run.min = runMin;
      run.need = run.large ? 3 : 4.5;
      scored += 1;
      if (!worst || runMin < worst.min) worst = { min: runMin, need: run.need, text: run.text, fg: run.fg, a: run.a, bg: worstBg };
    }
    if (!scored) return { target: entry.target, unmeasured: 'every run lies outside the screenshot', min: null, pass: false };
    const pass = entry.runs.every(r => typeof r.min === 'number' && r.min >= r.need);
    return { target: entry.target, min: Number(worst.min.toFixed(2)), need: worst.need, text: worst.text, fg: worst.fg, alpha: Number(worst.a.toFixed(3)), bg: worst.bg, pass };
  });
}

// Measure axe targets on the current page. `targets` = [{ target, selector }].
// Returns one row per target: { target, min, need, text, fg, alpha, bg, pass }
// or { target, unmeasured, pass: false }. Every target gets its own viewport screenshot.
async function measureRenderedContrast(page, targets) {
  if (!targets.length) return [];
  const browser = page.context().browser();
  if (!browser) throw new Error('rendered contrast needs a page created from a Browser');
  // A blank page from the same browser decodes the PNGs: the app page's default
  // context cannot host extra pages, and the app is not used for decoding.
  const decoder = await browser.newPage();
  const rows = [];
  try {
    await decoder.goto('about:blank');
    for (const target of targets) {
      const measured = await page.evaluate(collectTextRuns, target);
      if (measured.unmeasured) { rows.push({ target: target.target, unmeasured: measured.unmeasured, pass: false }); continue; }
      const handle = await page.addStyleTag({ content: HIDE_TEXT_CSS });
      let png;
      try {
        png = await page.screenshot({ animations: 'disabled', type: 'png' });
      } finally {
        await handle.evaluate(el => el.remove());
      }
      const [row] = await decoder.evaluate(scoreRuns, { png64: png.toString('base64'), measured: [measured] });
      rows.push(row);
    }
  } finally {
    await decoder.close();
  }
  return rows;
}

module.exports = { measureRenderedContrast, HIDE_TEXT_CSS };
