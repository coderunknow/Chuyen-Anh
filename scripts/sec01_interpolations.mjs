#!/usr/bin/env node
// SEC-01 interpolation inventory for the static-reasoned innerHTML sites.
//
// For each innerHTML site classified as static-reasoned in
// docs/phase-a/sec01-innerhtml-register.json, this module extracts every `${…}`
// expression that reaches the markup: the expressions of the template literals on
// the right-hand side, and those of any same-file function the right-hand side
// calls or names in `templateFunctions`. Nested templates are included.
//
// The register stores the reviewed list (`interpolations`). The test in
// tests/sec01-static-interpolations.test.mjs re-extracts the list from the shipped
// source and fails on any difference, so a new or changed interpolation in a
// static site cannot ship until it has been reviewed and recorded.
//
//   node scripts/sec01_interpolations.mjs           # print the inventory (no write)
//   node scripts/sec01_interpolations.mjs --write   # record it in the register
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REGISTER = path.join(ROOT, 'docs', 'phase-a', 'sec01-innerhtml-register.json');

export function listSources(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? listSources(full) : (name.endsWith('.js') ? [full] : []);
  }).sort();
}

// Scan a template literal starting at the backtick at index i. Pushes the raw text
// of every ${…} (at any depth) into `out` and returns the index of the closing backtick.
export function scanTemplate(src, i, out = []) {
  let j = i + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') { j += 2; continue; }
    if (c === '`') return { end: j, exprs: out };
    if (c === '$' && src[j + 1] === '{') {
      const end = scanBraced(src, j + 2, out);
      out.push(src.slice(j + 2, end).trim());
      j = end + 1;
      continue;
    }
    j += 1;
  }
  throw new Error(`unterminated template at offset ${i}`);
}


// A `/` that opens a regular expression literal rather than a comment. Needed because
// `replace(/[&<>"']/g, …)` contains quote characters that a naive string scanner would
// treat as an unterminated string (and, before this existed, spin forever).
const REGEX_PRECEDERS = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '~', '^', '<', '>', '\n', undefined]);
export function skipRegexLiteral(src, j) {
  let k = j + 1;
  let inClass = false;
  while (k < src.length) {
    const ch = src[k];
    if (ch === '\\') { k += 2; continue; }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) return k + 1;
    else if (ch === '\n') return -1;
    k += 1;
  }
  return -1;
}
export function opensRegex(src, j) {
  let k = j - 1;
  while (k >= 0 && /\s/.test(src[k])) k -= 1;
  return REGEX_PRECEDERS.has(k < 0 ? undefined : src[k]);
}

// Scan from `i` (just after an opening brace) to the matching closing brace.
// Strings and nested templates are skipped; templates inside are scanned into `out`.
export function scanBraced(src, i, out = []) {
  let j = i;
  let depth = 0;
  while (j < src.length) {
    const c = src[j];
    if (c === '`') { j = scanTemplate(src, j, out).end + 1; continue; }
    if (c === '"' || c === "'") {
      j += 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j += 1; j += 1; }
      j += 1;
      continue;
    }
    if (c === '/' && src[j + 1] === '/') { while (j < src.length && src[j] !== '\n') j += 1; continue; }
    if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j + 2) + 2; continue; }
    if (c === '/' && opensRegex(src, j)) { const e = skipRegexLiteral(src, j); if (e < 0) break; j = e; continue; }
    if (c === '{') depth += 1;
    else if (c === '}') { if (depth === 0) return j; depth -= 1; }
    j += 1;
  }
  throw new Error(`unterminated brace at offset ${i}`);
}

// Right-hand side of an assignment: from just after `=` to the end of the statement.
export function rhsAt(src, eq) {
  let j = eq + 1;
  const start = j;
  let depth = 0;
  while (j < src.length) {
    const c = src[j];
    if (c === '`') { j = scanTemplate(src, j).end + 1; continue; }
    if (c === '"' || c === "'") {
      j += 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j += 1; j += 1; }
      j += 1;
      continue;
    }
    if (c === '/' && src[j + 1] !== '/' && src[j + 1] !== '*' && opensRegex(src, j)) { const e = skipRegexLiteral(src, j); if (e < 0) break; j = e; continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') { if (depth === 0) break; depth -= 1; }
    else if (c === ';' && depth === 0) break;
    else if (c === '\n' && depth === 0) {
      const rest = src.slice(j + 1).trimStart();
      if (!/^[?:+.|&]/.test(rest) && !/[?:+|&,]\s*$/.test(src.slice(start, j).trimEnd())) break;
    }
    j += 1;
  }
  return src.slice(start, j);
}

// Body text of a same-file function declaration, or null when absent.
export function functionBody(src, name) {
  const m = new RegExp(`function ${name}\\s*\\([^)]*\\)\\s*\\{`).exec(src);
  if (!m) return null;
  const open = m.index + m[0].length;
  const close = scanBraced(src, open);
  return src.slice(open, close);
}

// Shared markup helpers. Their templates live in one module, and sites in other files call
// them. A call is resolved here as well as in the site's own file, so the helper's template is
// still scanned for that site. This matters for delegates: main.js can keep a one-line function
// with the same name that forwards to a module, and the module's template must still be scanned.
const SHARED_HELPER_FILES = ['src/app/app/shell-view.js', 'src/app/app/study-config-view.js'];
function sharedFunctionBody(name) {
  for (const rel of SHARED_HELPER_FILES) {
    const body = functionBody(readFileSync(path.join(ROOT, rel), 'utf8'), name);
    if (body !== null) return body;
  }
  return null;
}

// Every interpolation a site can put into markup, in source order, de-duplicated.
export function interpolationsOf(src, rhs, templateFunctions = []) {
  const out = [];
  for (let k = 0; k < rhs.length; k += 1) {
    if (rhs[k] === '`') k = scanTemplate(rhs, k, out).end;
  }
  const calls = new Set([...rhs.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map(match => match[1]));
  for (const name of [...calls, ...templateFunctions]) {
    for (const body of [functionBody(src, name), sharedFunctionBody(name)]) {
      if (body === null) continue;
      for (let k = 0; k < body.length; k += 1) {
        if (body[k] === '`') k = scanTemplate(body, k, out).end;
      }
    }
  }
  return [...new Set(out.map(expr => expr.replace(/\s+/g, ' ')))];
}

// Every line that assigns to the innerHTML sink, in all three forms a contributor can write:
// `el.innerHTML = …`, the compound `el.innerHTML += …`, and the computed `el['innerHTML'] = …`.
// A scanner that only knows the first form would let an injection ship without ever entering the
// register, so this is exported on its own for the negative controls that prove each form is seen.
// Every form that WRITES innerHTML is a sink: `=`, `+=`, and the three logical assignment
// operators `||=`, `&&=`, `??=`. A new element's `innerHTML` is `''`, so `node.innerHTML ||= x`
// really does write `x` into the HTML. Comparisons (`==`, `===`) are excluded by the `(?!=)`
// guard on the bare `=`, and reads (`const before = node.innerHTML`) never match because the
// operator must come straight after the property.
const SINK_ASSIGN = '(?:\\+=|\\|\\|=|&&=|\\?\\?=|=(?!=))';
const SINK_LINE = new RegExp(
  '\\.innerHTML\\s*' + SINK_ASSIGN + '|\\[\\s*[\'\"]innerHTML[\'\"]\\s*\\]\\s*' + SINK_ASSIGN
);

export function sinkLines(lines) {
  const hits = [];
  lines.forEach((line, index) => { if (SINK_LINE.test(line)) hits.push(index); });
  return hits;
}

// Inventory of innerHTML assignments, in the register's order (file order, line order).
export function inventory() {
  const sites = [];
  for (const file of listSources(path.join(ROOT, 'src', 'app'))) {
    const src = readFileSync(file, 'utf8');
    const lines = src.split('\n');
    let offset = 0;
    const starts = lines.map(line => { const s = offset; offset += line.length + 1; return s; });
    for (const index of sinkLines(lines)) {
      const line = lines[index];
      const anchor = line.search(/\.innerHTML\s*\+?=|\[\s*['"]innerHTML['"]\s*\]\s*\+?=/);
      const eq = starts[index] + line.indexOf('=', anchor);
      sites.push({ file: path.relative(ROOT, file).split(path.sep).join('/'), line: index + 1, src, eq });
    }
  }
  return sites;
}

// Interpolations for the site at position `index` (0-based) of the inventory.
export function siteInterpolations(site, templateFunctions = []) {
  return interpolationsOf(site.src, rhsAt(site.src, site.eq), templateFunctions);
}

function main() {
  const register = JSON.parse(readFileSync(REGISTER, 'utf8'));
  const sites = inventory();
  if (sites.length !== register.sites.length) {
    console.error(`innerHTML sites ${sites.length} vs register ${register.sites.length}`);
    process.exit(1);
  }
  const write = process.argv.includes('--write');
  sites.forEach((site, index) => {
    const entry = register.sites[index];
    const interps = siteInterpolations(site, entry.templateFunctions || []);
    if (entry.classification === 'constant' || entry.classification === 'numeric' || entry.verification?.startsWith('static:')) {
      if (write) entry.interpolations = interps;
      console.log(`#${index + 1} ${entry.classification} ${site.file.split('/').pop()}:${site.line} interpolations=${interps.length}`);
    }
  });
  if (write) {
    writeFileSync(REGISTER, JSON.stringify(register, null, 2) + '\n', 'utf8');
    console.log(`wrote ${path.relative(ROOT, REGISTER)}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
