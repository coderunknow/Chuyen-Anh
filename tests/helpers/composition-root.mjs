// Scanners for the composition root's wiring.
//
// The composition root (`src/app/app/main.js`) hands each controller and view
// an object of inputs, and takes the functions it needs out of the object a
// factory returns. Two ways that can silently break, and both fail the same
// way — the name is `undefined` at the call site, the wiring looks right in
// the source, and the failure happens when the learner clicks:
//
//   1. a name `main.js` destructures that the factory never returns;
//   2. a name a module reads (`actions.X`, `data.X`, `format.X`) that the
//      root never provides.
//
// (1) is not hypothetical: `startReviewSession` was defined in the session
// flow and wired into the summary, but it was missing from the object
// `createSessionFlow` returns, so the summary's button called `undefined`.
//
// These scanners read the SOURCE modules — the ones the build concatenates —
// and they skip comments and strings, so an import path like
// `../ui/format.js` is not a call site and a prose mention of `actions.X` is
// not a use.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'app');

export function readModule(relativePath) {
  return fs.readFileSync(path.join(APP_DIR, relativePath), 'utf8');
}

// Every module under src/app, by relative path: a factory may live in a
// subdirectory, and the factory name is what identifies it.
export function collectModules(dir = APP_DIR, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectModules(full, found);
    else if (entry.name.endsWith('.js')) found.push(path.relative(APP_DIR, full));
  }
  return found;
}

// The indexes of the characters that are CODE (not inside a comment, a string
// or a template literal). Brace counting over these cannot be thrown off by a
// brace in prose.
export function codeIndexes(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (ch === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < src.length) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === quote) { i += 1; break; }
        i += 1;
      }
      continue;
    }
    out.push(i);
    i += 1;
  }
  return out;
}

// The brace-balanced substring starting at `open` (the index of a '{').
export function balancedBlock(src, open) {
  let depth = 0;
  for (const i of codeIndexes(src)) {
    if (i < open) continue;
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return '';
}

// The keys of an object literal: `name`, `name: value` and `name()` methods.
export function objectKeys(blockSrc) {
  const keys = new Set();
  for (const i of codeIndexes(blockSrc)) {
    const prev = blockSrc[i - 1];
    if (prev && !/[\s{,;(]/.test(prev)) continue;
    const match = /^([A-Za-z_$][\w$]*)/.exec(blockSrc.slice(i, i + 80));
    if (!match) continue;
    const name = match[1];
    let j = i + name.length;
    while (j < blockSrc.length && /\s/.test(blockSrc[j])) j += 1;
    if (':,})('.includes(blockSrc[j])) keys.add(name);
  }
  return keys;
}

// The body of an exported factory function.
export function factoryBody(moduleFile, factoryName) {
  const text = readModule(moduleFile);
  const start = text.indexOf(`export function ${factoryName}(`);
  if (start === -1) return null;
  const rest = text.slice(start);
  const next = rest.search(/\n(?:export |function |const |let |var |class )/);
  return next === -1 ? rest : rest.slice(0, next);
}

// The names the factory returns: the keys of its returned object.
export function returnedNames(body) {
  const start = body.lastIndexOf('return {');
  if (start === -1) return [];
  const block = body.slice(start);
  const end = block.indexOf('};');
  return [...objectKeys(end === -1 ? block : block.slice(0, end))];
}

// How `main.js` creates a factory: the whole call's argument object.
export function creationCall(main, factory) {
  const index = main.indexOf(`${factory}({`);
  if (index === -1) return null;
  return balancedBlock(main, main.indexOf('{', index));
}

// The keys of one named input of a creation call (`data: { ... }`).
// Returns null when the factory is not created with that input, or when the
// input is a variable rather than an inline object (a variable's keys cannot
// be read from the call).
//
// Only a TOP-LEVEL input counts. A nested `state:` inside an `actions` object
// is not an input of the factory, and treating it as one would make the audit
// check a name against the wrong list.
export function inputKeys(main, factory, inputName) {
  const call = creationCall(main, factory);
  if (!call) return null;
  const block = topLevelInputBlock(call, inputName);
  return block === null ? null : objectKeys(block);
}

// The inline object a creation call passes for one named input, or null when
// the input is absent or is not an inline object.
export function topLevelInputBlock(call, inputName) {
  const indexes = codeIndexes(call);
  let depth = 0;
  let insideArgument = false;
  for (const i of indexes) {
    const ch = call[i];
    if (ch === '{') {
      depth += 1;
      if (depth === 1) insideArgument = true;
      continue;
    }
    if (ch === '}') {
      if (insideArgument && depth === 1) return null;
      depth -= 1;
      continue;
    }
    if (!insideArgument || depth !== 1) continue;
    // A top-level key of the argument object.
    const prev = call[i - 1];
    if (prev && !/[\s{,;(]/.test(prev)) continue;
    const match = /^([A-Za-z_$][\w$]*)/.exec(call.slice(i, i + 80));
    if (!match) continue;
    const name = match[1];
    let j = i + name.length;
    while (j < call.length && /\s/.test(call[j])) j += 1;
    if (call[j] !== ':') continue;
    if (name !== inputName) continue;
    let k = j + 1;
    while (k < call.length && /\s/.test(call[k])) k += 1;
    // An inline object is auditable; a variable is not.
    return call[k] === '{' ? balancedBlock(call, k) : null;
  }
  return null;
}

// The names a module reads off one of its inputs: `data.cefrDeck` reads
// `cefrDeck` off `data`. Only code counts — a comment that names an input is
// prose, and an import path is a string.
export function usedInputNames(source, inputName) {
  const code = [...codeIndexes(source)].map(index => source[index]).join('');
  const pattern = new RegExp(`\\b${inputName}\\.([A-Za-z_$][\\w$]*)`, 'g');
  return [...new Set([...code.matchAll(pattern)].map(match => match[1]))];
}
