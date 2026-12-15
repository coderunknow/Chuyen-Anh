import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCssColor, overColor } from './helpers/css-color.cjs';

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
