// A gate may not print a number that satisfies the bar it just failed.
//
// WHY THIS FILE EXISTS. Hosted `browser (firefox shard 5)` went red on this branch with the single
// annotation `#exam-timer-minutes keeps a 44px touch target (got 44)`. The assertion compared the raw
// bounding box (`box.height >= 44`) and failed, so the raw height was in [43.5, 44); the *message*
// rounded that same value to print `got 44`. Whoever reads the job — the only channel this repository
// has, because hosted job logs come back as annotations and 0-byte logs — sees a message that asserts
// the exact value it is complaining about, and has to guess that rounding is involved.
//
// The hunt for that line turned up a second, worse instance of the same habit in the WCAG gate itself,
// where the rounding was not in the message but in the **value being compared**:
//
//   * `return { width: Math.round(box.width), height: Math.round(box.height) }` and six lines later
//     `assert.ok(target.width >= 24 …)` — a 23.6 px target reads 24 and passes WCAG 2.5.8;
//   * `ratio: Math.round(ratio(ink, bg) * 100) / 100` and `assert.ok(row.ratio >= 4.5 …)` — a true
//     4.495:1 reads 4.5:1 and passes WCAG 1.4.3, and this file had already been changed once because a
//     highlight measured 4.46:1 hosted.
//
// Both are fixed in place. This file is what keeps them fixed: a scanner over the repository's own
// harnesses that fails on the two shapes, plus fixtures proving the scanner still sees the historical
// lines (a scan that silently stops matching anything would be a green light, not a guard).
//
// SCOPE AND LIMITS. This is deliberately a textual scan of `tests/*`, the way `workflow-injection-scan`
// and `shard-browser-suite` read their inputs: no parser, no AST, no dependency. It is a heuristic and
// it is biased toward precision over recall — it will not catch a rounded measurement that is renamed
// through three variables before being compared. The rule it encodes is the one that matters: a value
// that is rounded and also compared, in the same file, against a threshold.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// Names whose rounded form can satisfy a threshold. An arbitrary `count: Math.round(x)` next to a
// `count > 3` comparison is not a measurement bar, so the scan stays on geometry and contrast.
const MEASUREMENT_NAME = /^(?:width|height|ratio|depth|size|top|left|right|bottom)$/;

const ROUNDED_MEMBER = /Math\.round\(\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)\s*\)/g;
const ROUNDED_ASSIGN = /(?:[{,]\s*|[^\w$.]\s*)([A-Za-z_$][\w$]*)\s*=\s*Math\.round\(/g;
const ROUNDED_PROPERTY = /[{,]\s*([A-Za-z_$][\w$]*)\s*:\s*Math\.round\(/g;
const COMPARED_MEMBER = /([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)\s*(?:>=|<=|===?|!==?|>|<)\s*(?:\d|NULLISH|[A-Za-z_$])/g;

function matches(regex, text) {
  const out = [];
  for (const match of text.matchAll(regex)) out.push({ name: match[1], index: match.index });
  return out;
}

/** 1-based line number for a character offset, computed once per file. */
function lineLocator(source) {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) if (source[index] === '\n') starts.push(index + 1);
  return offset => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle] <= offset) low = middle; else high = middle - 1;
    }
    return low + 1;
  };
}

/**
 * Find rounded measurements that are also compared against a threshold.
 *
 * Two shapes, because the defect shows up on both sides of the comparison:
 *   `round-in-message` — the same member path is compared raw and rounded on the same line: the reported
 *   number can satisfy the bar the assertion says it failed.
 *   `round-before-compare` — a property is assigned `Math.round(...)` and that property name is later
 *   compared: the threshold itself is evaluated against the rounded value.
 *
 * Scanned over the whole (comment-stripped) file rather than line by line, because an object literal
 * opens on its own line: `rows.push({` then `ratio: Math.round(...)`. Line-by-line matching missed
 * exactly that case in review, which is the shape the WCAG gate shipped.
 *
 * @param {string} source file contents
 * @returns {{kind: string, name: string, line: number, text: string}[]}
 */
export function findRoundedComparisons(source) {
  const code = stripComments(source);
  const lineOf = lineLocator(code);
  const textOf = line => (code.split('\n')[line - 1] || '').trim();
  const findings = [];

  const roundedOnLine = new Map();
  for (const match of matches(ROUNDED_MEMBER, code)) {
    const line = lineOf(match.index);
    const key = `${line}\u0000${match.name}`;
    roundedOnLine.set(key, true);
  }
  for (const match of matches(COMPARED_MEMBER, code)) {
    const line = lineOf(match.index);
    if (!roundedOnLine.has(`${line}\u0000${match.name}`)) continue;
    findings.push({ kind: 'round-in-message', name: match.name, line, text: textOf(line) });
  }

  // A measurement property whose value is a rounded copy of something, anywhere in the file.
  const roundedNames = new Map();
  for (const regex of [ROUNDED_PROPERTY, ROUNDED_ASSIGN]) {
    for (const match of matches(regex, code)) {
      if (!MEASUREMENT_NAME.test(match.name) || roundedNames.has(match.name)) continue;
      roundedNames.set(match.name, lineOf(match.index));
    }
  }
  for (const match of matches(COMPARED_MEMBER, code)) {
    const segment = match.name.split('.').pop();
    if (!MEASUREMENT_NAME.test(segment) || !roundedNames.has(segment)) continue;
    const line = lineOf(match.index);
    findings.push({
      kind: 'round-before-compare',
      name: match.name,
      line,
      text: `${textOf(line)} (rounded into the comparison at line ${roundedNames.get(segment)})`
    });
  }
  return findings;
}

function stripComments(source) {
  // Blank the line, keep the offset: a comment can quote the very line it is criticising - an
  // explanatory note containing `Math.round(box.height)` is documentation, not a measurement.
  return source.split('\n').map(line => (isComment(line) ? '' : line)).join('\n');
}

function isComment(line) {
  // A comment can quote the very line it is criticising, and did: an explanatory note containing
  // `Math.round(box.height)` is documentation, not a measurement.
  return /^\s*(?:\/\/|\*|\/\*)/.test(line);
}

// The two lines that shipped, quoted verbatim from the head that failed hosted CI. If the scanner ever
// stops matching these, this suite is guarding nothing.
const HISTORICAL_TOUCH_TARGET = "      check(box && box.height >= 44, `${selector} keeps a 44px touch target (got ${box ? Math.round(box.height) : 'none'})`);";
const HISTORICAL_GATE_SHAPE = [
  "      const targets = await page.evaluate(() => [...document.querySelectorAll('.vocab-row .speak-btn')].map(button => {",
  "        return { width: Math.round(box.width), height: Math.round(box.height) };",
  '      }));',
  '        assert.ok(target.width >= 24 && target.height >= 24, "…");'
].join('\n');
const HISTORICAL_RATIO_SHAPE = [
  '          rows.push({',
  '            ratio: Math.round(ratio(ink, bg) * 100) / 100',
  '          });',
  '        assert.ok(row.ratio >= 4.5, "…");'
].join('\n');

test('the round-in-message shape is detected: the firefox annotation that could not be read', () => {
  const findings = findRoundedComparisons(HISTORICAL_TOUCH_TARGET);
  assert.deepEqual(['round-in-message'], [...new Set(findings.map(finding => finding.kind))]);
  assert.equal('box.height', findings[0].name);
});

test('the round-before-compare shape is detected inside a measurement report', () => {
  const kinds = new Set(findRoundedComparisons(HISTORICAL_GATE_SHAPE).map(finding => finding.kind));
  assert.ok(kinds.has('round-before-compare'), `expected the rounded width/height to be flagged, got ${[...kinds]}`);
});

test('a rounded contrast ratio feeding a 4.5:1 assertion is detected', () => {
  const findings = findRoundedComparisons(HISTORICAL_RATIO_SHAPE);
  assert.ok(findings.some(finding => finding.kind === 'round-before-compare' && finding.name === 'row.ratio'),
    `expected row.ratio to be flagged, got ${JSON.stringify(findings)}`);
});

test('the corrected forms are clean: raw compared, rounded only for display', () => {
  const clean = [
    '      const height = box ? box.height : Number.NaN;',
    '      check(Boolean(box) && height >= TARGET_MIN_CSS_PX,',
    '        `${selector} keeps a ${TARGET_MIN_CSS_PX}px touch target (got ${height.toFixed(2)} CSS px)`);',
    '        return { width: box.width, height: box.height };',
    '        assert.ok(target.width >= 24 && target.height >= 24, `${target.width.toFixed(2)}x`);',
    '          ratio: measured,',
    '          ratioReported: Math.round(measured * 100) / 100,',
    '        assert.ok(row.ratio >= 4.5, `${row.ratio.toFixed(2)}:1`);',
    '          out.push(`${el.tagName} ${Math.round(r.height)}px tall, ${visible}px visible`);',
    '        ink: ink.map(Math.round), background: bg.slice(0, 3).map(Math.round),'
  ].join('\n');
  assert.deepEqual([], findRoundedComparisons(clean), 'a formatter that rounds for humans must not be a finding');
});

test('a comment quoting the bad line is not a finding', () => {
  const commented = `      // was: check(box.height >= 44, \`got \${Math.round(box.height)}\`);\n`;
  assert.deepEqual([], findRoundedComparisons(commented));
});

test('no browser harness in this repository rounds a measurement it also compares', () => {
  const files = fs.readdirSync(HERE)
    .filter(name => /\.(cjs|js|mjs)$/.test(name) && name !== path.basename(fileURLToPath(import.meta.url)))
    .filter(name => !name.endsWith('.json'))
    .sort();
  assert.ok(files.length >= 40, `the scan walked ${files.length} files; a scan that stops reading them is a green light, not a guard`);
  const offenders = [];
  let scannedLines = 0;
  for (const name of files) {
    const source = fs.readFileSync(path.join(HERE, name), 'utf8');
    scannedLines += source.split('\n').length;
    for (const finding of findRoundedComparisons(source)) {
      offenders.push(`${name}:${finding.line} ${finding.kind} ${finding.name}`);
    }
  }
  assert.ok(scannedLines > 20000, `scanned ${scannedLines} lines of harness source - too few to be the real suite`);
  assert.deepEqual([], offenders, `these assertions compare or report a rounded measurement:\n${offenders.join('\n')}`);
});
