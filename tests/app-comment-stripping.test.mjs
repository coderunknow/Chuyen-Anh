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
function describe(value) {
  if (typeof value === 'function') return `fn:${stripJsComments(String(value))}`;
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
