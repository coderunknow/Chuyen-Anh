// SEC-01 adversarial sink discovery (PR #121 review: four bypass classes).
//  1. a sink split across lines                    (`el.innerHTML\n  = x`)
//  2. logical assignment operators and their RHS    (`||=`, `&&=`, `??=`)
//  3. template-literal computed property names      (`el[`innerHTML`] = x`)
//  4. reflective writes                              (Reflect.set, Object.assign, defineProperty)
// Each class has positive controls (must be inventoried or refused) and negative controls
// (reads and comparisons must not be sinks). The scanner runs on the whole source, not per line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mod = await import(pathToFileURL(path.join(here, '..', 'scripts', 'sec01_interpolations.mjs')).href);

// Lines on which a sink starts, for a snippet written as one source string.
const sinksIn = src => mod.sinkLines(src);

test('bypass 1: a sink split across lines is inventoried on the line where it starts', () => {
  assert.deepEqual(sinksIn('const a = 1;\nnode.innerHTML\n  = `<b>${raw}</b>`;'), [1]);
  assert.deepEqual(sinksIn('node\n  .innerHTML\n  += userInput;'), [1], 'the property access may start on the line before');
  assert.deepEqual(sinksIn('box\n  ?.innerHTML\n  = x;'), [1], 'optional chaining is still a write');
});

test('bypass 2: every logical assignment operator is a sink, with and without spacing', () => {
  for (const op of ['||=', '&&=', '??=', '+=', '=']) {
    assert.deepEqual(sinksIn(`node.innerHTML ${op} userInput;`), [0], `operator ${op}`);
    assert.deepEqual(sinksIn(`node.innerHTML${op}userInput;`), [0], `operator ${op} without spaces`);
  }
});

test('bypass 2b: the interpolation read for a logical assignment starts at its own right-hand side', () => {
  // The register's `interpolations` for this site must include the raw value, which sits after `||=`.
  const src = 'node.innerHTML ||= `<b>${raw}</b>`;';
  const eq = src.indexOf('||=') + 2; // the '=' that completes the operator
  const found = mod.siteInterpolations({ src, eq }, []);
  assert.ok(found.some(expr => expr === 'raw'), `expected 'raw' from the RHS, got ${JSON.stringify(found)}`);
});

test('bypass 2c (review thread 13): an earlier `=` on the line does not steal the RHS of a logical assignment', () => {
  // The old anchor searched for the first '=' after the sink start, so `const node = el;` supplied the RHS
  // (`el`) and the interpolation was lost. The anchor is the operator's own '=', so `untrusted` is read.
  const src = 'const node = el;\nnode.innerHTML ||= `<b>${untrusted}</b>`;';
  const re = /\.\s*innerHTML\s*(\+|\|\||&&|\?\?)?=(?![=>])/g;
  const m = [...src.matchAll(re)][0];
  const eq = m.index + m[0].length - 1;
  assert.equal(src[eq], '=');
  assert.deepEqual(mod.siteInterpolations({ src, eq }, []), ['untrusted']);
});

test('bypass 3: template-literal computed names are the same sink as the quoted forms', () => {
  assert.deepEqual(sinksIn('node[`innerHTML`] = `<b>${raw}</b>`;'), [0]);
  assert.deepEqual(sinksIn('node[`innerHTML`] ||= userInput;'), [0]);
  assert.deepEqual(sinksIn('node[\n  `innerHTML`\n] += userInput;'), [0], 'a split computed name is still one sink');
});

test('bypass 4: reflective writes to innerHTML are detected', () => {
  assert.ok(mod.reflectiveWrites("Reflect.set(node, 'innerHTML', userInput);").length === 1, 'Reflect.set, quoted');
  assert.ok(mod.reflectiveWrites('Reflect.set(node, `innerHTML`, userInput);').length === 1, 'Reflect.set, template name');
  assert.ok(mod.reflectiveWrites('Object.assign(node, { innerHTML: userInput });').length === 1, 'Object.assign with a key');
  assert.ok(mod.reflectiveWrites("Object.defineProperty(node, 'innerHTML', { value: userInput });").length === 1, 'defineProperty');
  assert.ok(mod.reflectiveWrites("Reflect.defineProperty(\n  node,\n  'innerHTML',\n  { value: userInput }\n);").length === 1, 'reflective write split across lines');
  assert.deepEqual(sinksIn("Reflect.set(node, 'innerHTML', userInput);"), [0], 'a reflective write is also reported as a sink line');
});

test('negative: reads, comparisons and unrelated writes are not sinks', () => {
  const notSinks = [
    'if (node.innerHTML == other) {',
    'if (node.innerHTML === other) {',
    'if (node.innerHTML !== other) {',
    'const before = node.innerHTML;',
    "if (node['innerHTML'] === value) {",
    'const html = node.innerHTML + suffix;',
    'node.title = `<b>${raw}</b>`;',
    'Object.assign(node, { title: raw });',
    "Reflect.set(node, 'title', raw);",
    'const fn = x => node.innerHTML;',
  ];
  assert.deepEqual(sinksIn(notSinks.join('\n')), [], 'none of these write innerHTML');
  assert.deepEqual(mod.reflectiveWrites(notSinks.join('\n')), [], 'and none is a reflective innerHTML write');
});

test('the shipped source has no reflective innerHTML write (inventory would refuse to run)', () => {
  // inventory() throws on a reflective write; calling it proves the shipped tree has none, and that
  // the count is still the register's innerHTML sites (42: the insights series switch rebuilds the
  // chart body through its own sink, recorded as site 48).
  const sites = mod.inventory();
  assert.equal(sites.length, 42);
});
