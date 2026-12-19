import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCssColor, overColor, backgroundStack, compositeStack, flattenBackground } from './helpers/css-color.cjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r = value => value.map(n => Math.round(n * 100) / 100);

test('parses the notations Chromium serialises for resolved colours', () => {
  assert.deepEqual(parseCssColor('rgb(43, 56, 81)'), [43, 56, 81, 1]);
  assert.deepEqual(parseCssColor('rgba(212, 203, 248, 0.24)'), [212, 203, 248, 0.24]);
  assert.deepEqual(parseCssColor('rgb(43 56 81 / 50%)'), [43, 56, 81, 0.5]);
  assert.deepEqual(r(parseCssColor('color(srgb 0.168235 0.218824 0.316471)')), [42.9, 55.8, 80.7, 1]);
  assert.deepEqual(r(parseCssColor('color(srgb 50% 50% 50%)')), [127.5, 127.5, 127.5, 1]);
  assert.deepEqual(parseCssColor('#fff'), [255, 255, 255, 1]);
  assert.deepEqual(r(parseCssColor('#6656c780')), [102, 86, 199, 0.5]);
  assert.deepEqual(parseCssColor('transparent'), [0, 0, 0, 0]);
});

// The incident: a `color-mix()` ink and a 24%-alpha highlight both serialise as `color(srgb …)`.
// A parser that only knew rgb() reported every such element as unmeasured, and the gate — correctly
// refusing to grade a measurement gap as a pass — failed the release for a passing stylesheet.
test('reads the alpha channel after a slash without inventing empty tokens', () => {
  const parsed = parseCssColor('color(srgb 0.419608 0.247059 0.941176 / 0.24)');
  assert.ok(parsed, 'the slash-separated alpha must parse');
  assert.equal(parsed.length, 4);
  assert.ok(parsed.every(Number.isFinite), `no NaN channels: ${JSON.stringify(parsed)}`);
  assert.deepEqual(r(parsed), [107, 63, 240, 0.24]);
});

test('declines colour spaces it cannot convert instead of guessing a ratio', () => {
  for (const value of ['oklch(70% 0.12 264)', 'lab(50% 30 -40)', 'color(display-p3 1 0 0)',
    'color(oklch 0.7 0.1 264)', 'not-a-colour', '', 'rgb(1, 2)', 'rgb(a, b, c)']) {
    assert.equal(parseCssColor(value), null, `${value} must be reported as unmeasured`);
  }
});

test('composites translucent layers and keeps the alpha slot usable', () => {
  const highlight = overColor([212, 203, 248, 0.24], [255, 255, 255, 1]);
  assert.deepEqual(r(highlight), [244.68, 242.52, 253.32, 1]);
  assert.equal(highlight[3], 1);
  // A result must be compositable again: dropping the alpha slot here is what produced NaN ratios.
  const stacked = overColor(highlight, [245, 247, 251, 1]);
  assert.ok(stacked.every(Number.isFinite), JSON.stringify(stacked));
  const overOpaque = overColor([212, 203, 248, 0.24], [43, 56, 81, 1]);
  assert.ok(overOpaque[0] < 212 && overOpaque[0] > 43, JSON.stringify(overOpaque));
});

// The harness rebuilds this function inside page.evaluate from its own source; if it ever grows a
// closure dependency, that rebuild silently breaks in the browser while node tests stay green.
test('survives the source round trip used inside page.evaluate', () => {
  const src = readFileSync(path.join(ROOT, 'tests/helpers/css-color.cjs'), 'utf8');
  assert.match(src, /function parseCssColor\(value\)/, 'must be a plain function declaration');
  const rebuilt = new Function(`return ${parseCssColor.toString()}`)();
  assert.deepEqual(r(rebuilt('color(srgb 0.168235 0.218824 0.316471)')), r(parseCssColor('color(srgb 0.168235 0.218824 0.316471)')));
  assert.equal(rebuilt('oklch(70% 0.12 264)'), null);
  const rebuiltOver = new Function(`return ${overColor.toString()}`)();
  assert.deepEqual(r(rebuiltOver([212, 203, 248, 0.24], [255, 255, 255, 1])), r(overColor([212, 203, 248, 0.24], [255, 255, 255, 1])));
});

test('the gate probe uses the shared parser rather than its own copy', () => {
  const gate = readFileSync(path.join(ROOT, 'tests/a11y-wcag22-gate.cjs'), 'utf8');
  assert.match(gate, /require\('\.\/helpers\/css-color\.cjs'\)/);
  assert.match(gate, /parseColorSrc: parseCssColor\.toString\(\)/);
  const probe = gate.slice(gate.indexOf('const overlayProbe ='), gate.indexOf('const overlayArgs'));
  assert.ok(!/const parse = value =>/.test(probe), 'the probe must not define a second parser');
  // `className.split(' ')` is legitimate; a regex split is how a colour string gets parsed.
  assert.ok(!/\.split\(\//.test(probe), 'the probe must not parse colour strings itself');
});

/* ------------------------------------------------------------------ the paint stack */
// The classic-light search highlight: `mark { background: color-mix(in srgb, var(--accent) 24%, transparent) }`
// over a row whose surface is `--surface: #fffefa`. The probe used to composite the accent over white and then
// place that result on the row — and since `overColor` returns an opaque first operand unchanged, the row
// colour was silently dropped. The two answers differ in the second channel by 0.76, so this is arithmetic a
// unit test can pin without a browser.

test('a translucent layer is composited onto the first opaque ancestor, not onto white', () => {
  const accent = 'rgba(107, 63, 240, 0.24)';            // --accent #6b3ff0 at 24%
  const surface = '#fffefa';                            // --surface, classic light
  const stacked = flattenBackground([accent, surface, '#f5f7fb']);
  assert.deepEqual(r(stacked.slice(0, 3)), [219.48, 208.16, 247.6], JSON.stringify(r(stacked)));
  // The old answer, kept visible because it is the one that flattered the result and the one a regression
  // would produce again.
  const onWhite = flattenBackground([accent, '#ffffff']);
  assert.deepEqual(r(onWhite.slice(0, 3)), [219.48, 208.92, 251.4], JSON.stringify(r(onWhite)));
  assert.notDeepEqual(r(stacked.slice(0, 3)), r(onWhite.slice(0, 3)),
    'the row surface is not white, so a white-based composite is a different colour');
  assert.equal(stacked[3], 1, 'the flattened colour is opaque: it is a background, not a layer');
});

test('the walk stops at the first opaque colour and skips what paints nothing', () => {
  const { layers, base } = backgroundStack([
    'rgba(107, 63, 240, 0.24)', 'transparent', 'rgba(0, 0, 0, 0)', 'rgb(255, 254, 250)', 'rgb(10, 20, 30)'
  ]);
  assert.equal(layers.length, 1, 'transparent layers are not part of the stack');
  assert.deepEqual(base, [255, 254, 250, 1], 'the NEAREST opaque ancestor is the base; deeper ones never show');
  const deeper = backgroundStack(['rgba(107, 63, 240, 0.24)', 'rgb(10, 20, 30)']);
  assert.deepEqual(deeper.base, [10, 20, 30, 1], 'and it is found even when it is the only one');
  // Nothing opaque anywhere: only then is white the base.
  const none = backgroundStack(['rgba(107, 63, 240, 0.24)']);
  assert.equal(none.base, null);
  assert.deepEqual(r(flattenBackground(['rgba(107, 63, 240, 0.24)'], [255, 255, 255, 1]).slice(0, 3)), [219.48, 208.92, 251.4]);
  assert.deepEqual(flattenBackground([]).slice(0, 3), [255, 255, 255], 'an empty stack is white, not NaN');
  assert.deepEqual(flattenBackground(null).slice(0, 3), [255, 255, 255]);
  assert.deepEqual(flattenBackground(['not a colour', '#fffefa']).slice(0, 3), [255, 254, 250],
    'an unparseable colour is skipped rather than poisoning the composite');
});

test('layer order is the painting order, so swapping two layers changes the answer', () => {
  const a = 'rgba(107, 63, 240, 0.4)';
  const b = 'rgba(20, 200, 120, 0.4)';
  const ab = compositeStack([parseCssColor(a), parseCssColor(b)], parseCssColor('#fffefa'));
  const ba = compositeStack([parseCssColor(b), parseCssColor(a)], parseCssColor('#fffefa'));
  assert.notDeepEqual(r(ab), r(ba), 'two translucent layers are not commutative');
  // innermost layer is nearest the text, so it is composited LAST: [outer, inner] over base === inner over outer.
  const manual = overColor(parseCssColor(a), overColor(parseCssColor(b), parseCssColor('#fffefa')));
  assert.deepEqual(r(ab), r(manual), 'the nearest layer ends up on top');
});

test('the stack helpers survive the source round trip used inside page.evaluate', () => {
  // They take their parser and compositor as injected parameters precisely so this rebuild works; a free
  // variable would resolve to `undefined` in the page and every overlay row would come back NaN.
  const stack = new Function('parseCssColor', `return (${backgroundStack.toString()})`)(parseCssColor);
  const composite = new Function('overColor', `return (${compositeStack.toString()})`)(overColor);
  const { layers, base } = stack(['rgba(107, 63, 240, 0.24)', '#fffefa']);
  const rebuilt = composite(layers, base);
  assert.deepEqual(r(rebuilt.slice(0, 3)), [219.48, 208.16, 247.6], JSON.stringify(r(rebuilt)));
  const src = readFileSync(path.join(ROOT, 'tests/helpers/css-color.cjs'), 'utf8');
  for (const name of ['backgroundStack', 'compositeStack', 'flattenBackground']) {
    assert.match(src, new RegExp(`function ${name}\\(`), `${name} must stay a plain function declaration`);
  }
});

test('the a11y probe walks the stack through the shared helper, not its own copy', () => {
  const gate = readFileSync(path.join(ROOT, 'tests/a11y-wcag22-gate.cjs'), 'utf-8');
  assert.match(gate, /stackSrc: backgroundStack\.toString\(\)/);
  assert.match(gate, /compositeSrc: compositeStack\.toString\(\)/);
  // Comments describe the old bug at length, and this guard is about code, so the comment text is
  // dropped before scanning.
  const probe = gate.slice(gate.indexOf('const overlayProbe ='), gate.indexOf('const overlayArgs'))
    .replace(/\/\/.*$/gm, '');
  assert.ok(!/reduceRight|over\(acc,|acc \|\| \[255, 255, 255, 1\]|let acc = null/.test(probe),
    'the probe must not implement the composite walk itself');
  assert.match(gate, /flattenBackground\(row\.stackRaw\)/, 'the recorded rows are re-checked in Node');
});

/* ------------------------------------------------- the a11y probe, executed here */
// The probe runs inside `page.evaluate`, which is also why it has twice shipped a browser-only failure:
// a free variable resolves in the page and nowhere else, and no Node test sees it. So the probe is built
// from its own source text here and run against a fake style system — the arithmetic is pure, and this
// sandbox has no chromium to learn it from.
function probeAgainstStyles(styles) {
  const gate = readFileSync(path.join(ROOT, 'tests/a11y-wcag22-gate.cjs'), 'utf-8');
  const body = gate.slice(gate.indexOf('const overlayProbe ='), gate.indexOf('const overlayArgs'));
  // Take the whole arrow — parameter list and body — so the slice is still an expression that can be
  // evaluated. Starting at the first brace gives the destructuring pattern alone; ending short of it gives a
  // block that reads as an object literal.
  const src = body.slice(body.indexOf('({'), body.lastIndexOf('};') + 1).replace(/;\s*$/, '');
  const styleOf = { mark: styles.mark, owner: styles.owner, row: styles.row, page: styles.page };
  const make = name => ({ name, className: name === 'mark' ? 'vocab-row mark' : name, parentElement: null,
    closest(selector) { return selector.includes('vocab-word') ? owner : null; } });
  const mark = make('mark'), owner = make('owner'), row = make('row'), page = make('page');
  mark.parentElement = owner; owner.parentElement = row; row.parentElement = page;
  const document = { querySelectorAll: () => [mark] };
  const getComputedStyle = node => ({ backgroundColor: styleOf[node.name].backgroundColor, color: styleOf[node.name].color });
  const probe = new Function('document', 'getComputedStyle', `return (${src})`)(document, getComputedStyle);
  return probe({
    parseColorSrc: parseCssColor.toString(), overColorSrc: overColor.toString(),
    stackSrc: backgroundStack.toString(), compositeSrc: compositeStack.toString()
  });
}

test('the probe composites the highlight onto the row surface, in a real call', () => {
  const rows = probeAgainstStyles({
    mark: { backgroundColor: 'rgba(107, 63, 240, 0.24)', color: 'rgb(15, 27, 51)' },
    owner: { backgroundColor: 'rgba(0, 0, 0, 0)', color: 'rgb(43, 56, 81)' },
    row: { backgroundColor: 'rgb(255, 254, 250)', color: 'rgb(43, 56, 81)' },
    page: { backgroundColor: 'rgb(245, 247, 251)', color: 'rgb(43, 56, 81)' }
  });
  assert.equal(rows.length, 1, 'the fake highlight was found and measured');
  const [row] = rows;
  assert.deepEqual(row.background, [219, 208, 248], 'the accent at 24% over #fffefa, not over white');
  assert.deepEqual(row.overWhite, [219, 209, 251], 'the answer the old order produced, kept for comparison');
  assert.deepEqual(row.base, [255, 254, 250], 'and the base it was actually painted on');
  assert.ok(row.ratio >= 4.5, `the ink still clears AA on the corrected background: ${row.ratio}`);
  assert.ok(row.background.join() !== row.overWhite.join(),
    'the gate control is not vacuous: the two answers differ on this pairing');
  // A white surface is the case the order cannot show: over #ffffff the corrected answer IS the
  // white-composited one. That is 31 of the 52 rows the hosted gate measures (docs/phase-a/evidence/
  // a11y-wcag22-chromium.json, `overlayControl`), because src/styles/app.css re-declares the palette at line
  // 676 (beta5) with `--surface: #ffffff`, overriding the `#fffefa` at line 5 that the review finding cited.
  // The other 21 are archived rows, which take the page background `#f5f7fb` instead of a surface: there the
  // corrected answer is [212, 203, 248] against the white-based [219, 209, 251], so the browser-side control
  // does bite — just not everywhere, which is why the gate keys its skip on the base and records the split
  // instead of claiming a comparison that would be empty on more than half the page.
  const onWhite = probeAgainstStyles({
    mark: { backgroundColor: 'rgba(107, 63, 240, 0.24)', color: 'rgb(15, 27, 51)' },
    owner: { backgroundColor: 'rgba(0, 0, 0, 0)', color: 'rgb(43, 56, 81)' },
    row: { backgroundColor: 'rgb(255, 255, 255)', color: 'rgb(43, 56, 81)' },
    page: { backgroundColor: 'rgb(245, 247, 251)', color: 'rgb(43, 56, 81)' }
  });
  assert.deepEqual(onWhite[0].base, [255, 255, 255]);
  assert.deepEqual(onWhite[0].background, onWhite[0].overWhite,
    'on a white surface both answers coincide, so the gate must skip the comparison there');
  // Transparent layers between the mark and the surface must not create a base of their own.
  const again = probeAgainstStyles({
    mark: { backgroundColor: 'rgba(107, 63, 240, 0.24)', color: 'rgb(15, 27, 51)' },
    owner: { backgroundColor: 'rgba(0, 0, 0, 0)', color: 'rgb(43, 56, 81)' },
    row: { backgroundColor: 'rgb(255, 254, 250)', color: 'rgb(43, 56, 81)' },
    page: { backgroundColor: 'rgb(245, 247, 251)', color: 'rgb(43, 56, 81)' }
  });
  assert.deepEqual(again[0].background, row.background, 'the same styles give the same answer');
});

test('every injected source the probe references is actually destructured', () => {
  // A parameter used but not destructured is a `ReferenceError` in the page and a green suite here — which is
  // exactly what happened when the stack helpers were added (`stackSrc is not defined`, hosted CI, chromium).
  const gate = readFileSync(path.join(ROOT, 'tests/a11y-wcag22-gate.cjs'), 'utf-8');
  const body = gate.slice(gate.indexOf('const overlayProbe ='), gate.indexOf('const overlayArgs'));
  const header = /\(\{([^}]*)\}\)\s*=>/.exec(body);
  assert.ok(header, 'the probe takes a destructured argument object');
  const params = header[1].split(',').map(part => part.trim()).filter(Boolean);
  const used = new Set([...body.matchAll(/\b([A-Za-z_$][\w$]*Src)\b/g)].map(match => match[1]));
  assert.ok(used.size >= 4, `expected the probe to reference its injected sources, saw ${[...used].join(', ')}`);
  for (const name of used) assert.ok(params.includes(name),
    `the probe uses ${name} but does not destructure it: page.evaluate would throw ReferenceError`);
  // And the call site passes what the parameters ask for.
  const args = gate.slice(gate.indexOf('const overlayArgs'), gate.indexOf('const overlays = await page.evaluate'));
  for (const name of params) assert.ok(args.includes(name), `overlayArgs never provides ${name}`);
});
