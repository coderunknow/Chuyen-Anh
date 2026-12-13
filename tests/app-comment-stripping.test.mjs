// The shipped page carries the application module without its comments.
//
// The comments live in `src/app/`, where they document the non-obvious
// invariants. They are not shipped: the browser parses them on every cold
// load, and they are 24% of the module's bytes.
//
// Stripping text from the module that every learner downloads is only safe if
// the shipped module IS the source module. This suite is the proof:
//
//   1. The module in the shipped page is the module built from the sources,
//      with the comments removed - and the two readings of that rule (the
//      Python one the build uses, the JavaScript one in the helper) agree.
//   2. Every string and template literal survives, in the same order. A
//      stripper that mistook a `//` inside a string for a comment would eat
//      the rest of that string, and this is where it shows.
//   3. Every export of the shipped module is the export of the module built
//      from the sources: the same names, the same values, and for a function
//      the same body. A stripper that mistook a regular expression for code
//      would change what the code means, and this is where it shows.
//   4. The line numbers do not move, so a stack trace in the shipped page
//      points at the same line of the source.
//
// The build is the only thing that writes index.html, so the shipped module is
// compared with the module the build produces from the sources - not with a
// copy of the sources written into this file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { stripJsComments, extractJsLiterals } from './helpers/strip-js-comments.mjs';
import { tokensOf } from './helpers/js-tokens.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function moduleOf(page) {
  const match = page.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/);
  assert.ok(match, 'the page carries the application module');
  return match[1];
}

// The module the sources describe, comments and all. It comes from the build
// itself, so this suite cannot drift from what the build does.
function sourceModule() {
  const code = [
    'import sys',
    `sys.path.insert(0, ${JSON.stringify(path.join(ROOT, 'scripts'))})`,
    'import build_app',
    'sys.stdout.write(build_app.app_source(keep_comments=True))',
  ].join('\n');
  return execFileSync('python3', ['-c', code], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

const shipped = moduleOf(readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
const source = sourceModule();

// A value, as text: a function by its body, a regular expression by its
// pattern, anything else by its JSON shape.
//
// A function's body is read apart into tokens by an independent reader, not
// by the stripper: the stripper is the thing under test, and using it to
// normalise both sides of the comparison would hide the very failure this
// suite exists to catch - a stripper that joins two tokens (`return/**/1`
// becomes `return1`, which is a different program) would change the two
// sides in the same way, and the comparison would pass.
function describe(value) {
  if (typeof value === 'function') return `fn:${tokensOf(String(value)).join(' ')}`;
  if (value instanceof RegExp) return `re:${value.toString()}`;
  try {
    return `json:${JSON.stringify(value, (key, item) => (item instanceof Map ? [...item] : item))}`;
  } catch {
    return `other:${Object.prototype.toString.call(value)}`;
  }
}

test('the shipped module is the module of the sources, with the comments removed', () => {
  // The build strips with the Python implementation; the helper is the
  // independent reading of the same rules. They must agree byte for byte.
  const expected = stripJsComments(source);
  assert.ok(shipped.endsWith(expected),
    'the shipped module is the source module with the comments removed');
  const banner = shipped.slice(0, shipped.length - expected.length);
  assert.ok(banner.startsWith('//'),
    'the shipped module carries the banner that says where the comments went');
});

test('every string and template literal survives, in the same order', () => {
  const before = extractJsLiterals(source);
  const after = extractJsLiterals(shipped);
  assert.ok(before.length > 1000, `the module has strings to preserve (${before.length})`);
  assert.deepEqual(after, before, 'no literal was eaten, changed or moved');
});

test('every export of the shipped module is the export of the source module', async () => {
  const load = (text) => import(
    `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`);
  const fromSource = await load(source);
  const fromShipped = await load(shipped);
  assert.deepEqual(Object.keys(fromShipped).sort(), Object.keys(fromSource).sort(),
    'the shipped module exports exactly what the source module exports');
  for (const name of Object.keys(fromSource)) {
    assert.equal(describe(fromShipped[name]), describe(fromSource[name]),
      `the export ${name} is the same value in the shipped module`);
  }
});

test('the line numbers do not move, so a stack trace still points at the source', () => {
  const expected = stripJsComments(source);
  const banner = shipped.slice(0, shipped.length - expected.length);
  const bannerLines = banner.split('\n').length - 1;
  const sourceLines = source.split('\n').length;
  const shippedLines = shipped.split('\n').length - bannerLines;
  assert.equal(shippedLines, sourceLines,
    'the shipped module has the same number of lines as the source module');
});

test('the comments are really gone, and the module is smaller for it', () => {
  assert.ok(shipped.length < source.length,
    `the shipped module is smaller (${shipped.length} against ${source.length})`);
  // The banner is the only comment left in the shipped module.
  const commentLines = shipped.split('\n').filter(line => line.trim().startsWith('//'));
  assert.ok(commentLines.length <= 6,
    `the shipped module keeps no comments but its banner: ${JSON.stringify(commentLines)}`);
});

test('stripping a function keeps its tokens', () => {
  // The reference here is the tokenizer, not the stripper. A stripper that
  // joins two tokens - `return/**/1` becomes `return1`, which is a different
  // program - changes the two sides of the comparison in the same way, so
  // comparing the stripped text with the stripped text would pass. These are
  // the cases the stripper used to get wrong: a comment between two tokens,
  // a comment inside a template substitution, and a regular expression whose
  // body holds the characters that start a comment.
  const cases = [
    'export function f(){ return/**/1; }',
    'export function f(){ const t = `a${/* gone */ b}`; return t; }',
    'export function f(){ if (true) /[//]/.test(""); return 2; }',
    'export function f(){ const half = (a + b) / c; return half; }'
  ];
  for (const source of cases) {
    assert.deepEqual(tokensOf(stripJsComments(source)), tokensOf(source),
      `the tokens of the function survive the strip: ${source}`);
  }
});

test('the tokenizer reads JavaScript the way JavaScript reads it', () => {
  // The tokenizer is the REFERENCE the comparison above uses. A reference
  // that misreads JavaScript is not a reference: it accepted a source and a
  // corrupted text as the same program, and it could not tell two programs
  // apart.
  //
  // A regular expression after the closing parenthesis of a control
  // condition: a statement starts there, and a statement can start with a
  // regular expression.
  assert.deepEqual(tokensOf('if (true) /[//]/.test("");'),
    ['if', '(', 'true', ')', '/[//]/', '.', 'test', '(', '""', ')', ';']);
  // The closing parenthesis of an EXPRESSION is followed by a division.
  assert.deepEqual(tokensOf('(a + b) / c'),
    ['(', 'a', '+', 'b', ')', '/', 'c']);
  // A completed operand is followed by a division, not by a regular
  // expression: `return 'x' / 2` is a division.
  assert.deepEqual(tokensOf("return 'x' / 2"),
    ['return', "'x'", '/', '2']);
  // A position that expects a value starts a regular expression.
  assert.deepEqual(tokensOf('return /re/.test(s)'),
    ['return', '/re/', '.', 'test', '(', 's', ')']);
  // The operators are read with the longest-token rule, so `a+++b` and
  // `a +++b` are different programs.
  assert.notDeepEqual(tokensOf('a +/**/++b'), tokensOf('a+++b'));
  assert.deepEqual(tokensOf('a+++b'), ['a', '++', '+', 'b']);
});
