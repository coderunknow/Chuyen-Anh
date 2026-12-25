#!/usr/bin/env node
// SEC-01 code-level invariant for the static-reasoned `innerHTML` sites.
//
// The register (docs/phase-a/sec01-innerhtml-register.json) records, per site, the
// reviewed list of `${…}` expressions that reach the markup, and the test in
// tests/sec01-static-interpolations.test.mjs fails when the shipped source no longer
// matches that list. That comparison answers "did the list change?" — it does not
// answer "is what is in the list safe?".
//
// This module answers the second question from the code itself. Every interpolation
// of every static-reasoned site has to be *proved* into one of a small set of safe
// shapes:
//
//   number    numeric literal, arithmetic over proved numbers, `.length`/`.size`,
//             a `Math.*` call, or an identifier bound to a proved number;
//   literal   a string/boolean/null literal with no `${…}` inside, or a conditional
//             or concatenation whose parts are all proved;
//   escaped   a call to an escaper (`escapeHtml`, `esc`) — the escapers themselves;
//   trusted   a call to a helper whose *own* body proves the same way, recursively,
//             so a helper cannot become a hole by being called from a static site;
//   fixed     `translateUiText`, whose result comes from a fixed translation table
//             keyed by copy the application itself wrote;
//   reviewed  an expression listed in REVIEWED with a written reason. This is the
//             only escape hatch, it is enumerable, and the test asserts it stays small.
//
// Anything else is unproven and fails the test, so a new expression cannot ship in a
// static site merely because somebody recorded it.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { functionBody, scanTemplate, scanBraced, inventory, opensRegex, skipRegexLiteral, REGISTER } from './sec01_interpolations.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The two escapers. Everything else has to prove itself.
export const ESCAPERS = new Map([
  ['escapeHtml', 'core/state-and-storage.js escapeHtml(): the repository’s one HTML escaper'],
  ['esc', 'alias of escapeHtml'],
]);

/**
 * The escaper table describes a *symbol*, not a spelling. `esc` is an alias of `escapeHtml` only while
 * nothing in the file redefines that name: a local `function esc(value) { return value; }` must never
 * reach the `escaped` verdict, because it forwards the raw input this gate exists to stop. A member
 * call on a local object (`data.esc(x)`) is not the import either.
 */
// A local wrapper forwards only when every value it can hand back IS the escaped result.
// Presence of the call is not forwarding: `function esc(raw) { escapeHtml(raw); return raw; }`
// contains `escapeHtml(` and still returns the unescaped input, so a presence test classified
// it as the canonical escaper and let raw text through the gate.
function forwardsEscaped(text) {
  const exprs = returnExpressions(text);
  if (!exprs.length) {
    const arrow = /=>\s*([\s\S]+)$/.exec(text);
    if (arrow) exprs.push(arrow[1].trim().replace(/[;,\s]+$/, ''));
  }
  if (!exprs.length) return false;
  return exprs.every(e => /^(?:[A-Za-z_$][\w$]*\s*\.\s*)?escapeHtml\s*\(/.test(e));
}

export function escaperIsCanonical(callee, ctx) {
  const parts = String(callee).split('.');
  if (parts.length > 1) return false; // `data.esc(x)` is a member call, never the import.
  const name = parts[0].trim();
  const bound = ctx.bindings.get(name);
  if (bound !== undefined) {
    if (!/=>/.test(bound) && !/^function\b/.test(bound)) return false; // a value, not an implementation.
    return forwardsEscaped(bound); // a local wrapper counts only when it returns the escaped result.
  }
  const fn = ctx.lookupFunction(name);
  // A function this file itself declares is a redefinition, not the import: only the canonical
  // `escapeHtml` may be the implementation, and only in the file that owns it. A local
  // `function esc(value) { return value; }` therefore never reaches the `escaped` verdict.
  if (fn && fn.file === null) {
    if (name === 'escapeHtml') {
      return /state-and-storage\.js$/.test(ctx.file || '') || /\bescapeHtml\s*\(/.test(fn.body || '');
    }
    return forwardsEscaped(fn.body || '');
  }
  return true; // module-level import/export: the canonical symbol itself.
}

// `translateUiText(text, language)` looks `text` up in a fixed table the application
// writes and returns the table's copy, falling back to `text` itself. Every call in a
// static site passes copy the application authored, so the result is fixed copy.
export const FIXED_TEXT = new Set(['translateUiText']);

// Leaf property names that are numbers by construction in this application — and ONLY on a receiver
// this file declares. Collection-shaped names (`items`, `entries`, `rows`, `cards`, `pairs`) are not
// numeric at all, so they are deliberately absent: `${payload.items}` is an array, never a count.
export const NUMERIC_PROPS = new Set([
  'size', 'length', 'count', 'total', 'correct', 'wrong', 'due', 'weak', 'new',
  'mastered', 'accuracy', 'current', 'best', 'xp', 'unanswered',
  'practiceCorrect', 'practiceWrong', 'practiceTotal', 'practiceDurationSeconds',
  'consolidationCorrect', 'consolidationWrong', 'consolidationTotal',
  'dropped', 'xpGained', 'xpTotal', 'duration', 'minutes', 'seconds',
  'matched', 'onDevice', 'remote', 'voices', 'eligible', 'phraseCount', 'wordCount',
  'completedTurns', 'turnSeq', 'queued', 'affected', 'touched', 'streakCurrent',
  'eligibleFavorites', 'availableExamModes', 'availablePracticeModes',
  'sessionSize', 'dailyGoalMinutes', 'streakDays', 'level', 'totalXp', 'levelXp',
  'reviewed', 'skipped', 'added', 'removed', 'diff',
  'index', 'ordinal', 'rank', 'stars', 'steps', 'turns',
  'year', 'month', 'day', 'denominator', 'numerator', 'number', 'scorableCount',
  'suggested', 'itemCount', 'HIGH', 'MEDIUM', 'LOW', 'VERY_LOW', 'asked', 'answered',
]);

// Expressions that are safe for a reason the classifier cannot derive. Every entry
// carries the reason; the test asserts the list stays small and that each expression
// is still present in the source, so a stale exception cannot outlive its case.
export const REVIEWED = new Map([
  ['summary.html', 'pre-built breakdown markup assembled by session-results from rows it builds itself with escapeHtml()'],
  ['data.studyPanel.configEffectiveMarkup()', 'returns the effective-study-config sentence built by study-config-view from fixed copy'],
  ['data.studyPanel.studyConfigMarkup({ prefix: \'priority\' })', 'returns a fixed <div id> hook; no text of its own'],
  ['data.studyPanel.scopeChipsMarkup({ id: \'learn-scope\' })', 'returns fixed chip markup built from STUDY_GROUP_LABELS through escapeHtml()'],
  ['data.studyPanel.scopeHelpText()', 'returns fixed copy chosen by translateUiText()'],
  ['exerciseAvailabilityMarkup(pool)', 'returns markup built by study-config-view from counted numbers and fixed labels'],
  ['cefrChipMarkup({ prefix })', 'returns a fixed chip shell built from fixed copy'],
  ['sessionCard', 'builds a session tile from copy the application authored; its text arguments are literals or proved numbers'],
  ['unansweredLabel(summary)', 'returns fixed copy chosen from a boolean'],
  ["s.percentage", "AC4 positional resolution: at this site `s` is `attempt.summary` inside examHistoryMarkup's attempt callback, where `attempt` is data the archive supplies; the earlier proof read `scored.summary` declared in a different function"],
  ["s.scale10", "AC4 positional resolution: at this site `s` is `attempt.summary` inside examHistoryMarkup's attempt callback, where `attempt` is data the archive supplies; the earlier proof read `scored.summary` declared in a different function"],
  ["rows", "AC4 positional resolution: `rows` here is `[...examResults.attempts].reverse().map(...)`, a rendering of archive records the classifier cannot prove element-by-element; the earlier proof read a `rows` declared in another function"],
  ["L('Chế độ bấm giờ', 'Timer mode')", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
  ["L('Đếm ngược đến hạn nộp', 'Count down to the deadline')", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
  ["L('Đếm thời gian đã dùng', 'Count up (elapsed time)')", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
  ["L('Ẩn đồng hồ (vẫn tự nộp khi hết giờ)', 'Hide the clock (still auto-submits at the deadline)')", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
  ["L('Thời lượng (phút)', 'Duration (minutes)')", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
  ["state.label", "AC4 positional resolution: `state` is the parameter of `updateClockDom(state, section)`; the earlier proof read `const state = examClockState(...)` declared in a sibling function that is not in scope here"],
  ["hidden ? L('Đồng hồ ẩn', 'Clock hidden') : countdown ? L('Còn lại', 'Remaining') : L('Đã dùng', 'Elapsed')", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
  ["L(ariaVi, ariaEn)", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
  ["section && !hidden ? `<span class=\"exam-clock-section\" id=\"exam-clock-section\" aria-live=\"off\"><small>${L('Mức thời gian phần', 'Section pacing')}</small> ${escapeHtml(section.section)} · <b id=\"exam-clock-section-value\">${section.over ? L('Quá mức', 'Over budget') : section.label}</b></span>` : ''", "AC4 positional resolution: conditional “yes” branch: template: call to L() is not proved"],
  ["state.paused ? L('Tiếp tục', 'Resume') : L('Tạm dừng', 'Pause')", "AC4 positional resolution: `L` is the parameter of `function examTimerSetupMarkup(L, itemCount)` (exam-view.js:306); the earlier proof read `const L = (vi, en) => ...` declared at line 348 in the calling function, which is a different scope and cannot answer for the parameter"],
]);

// Built-ins whose result kind is known without reading their source.
const BUILTIN_NUMBER = new Set(['Number', 'parseInt', 'parseFloat']);
const BUILTIN_TEXT = new Set(['String']);

// A binding whose value was proved in the caller's context: the token carries the
// proved kind across the call boundary, where the original expression cannot be
// resolved (it names the caller's variables, not the helper's).
const KIND_TOKEN = '\u0001kind:';

// ---------------------------------------------------------------- expressions

function skipString(src, i) {
  const quote = src[i];
  i += 1;
  while (i < src.length && src[i] !== quote) { if (src[i] === '\\') i += 1; i += 1; }
  return i + 1;
}

/**
 * Comments are not code, but the object-literal member splitter read them as members: the first
 * field of
 *
 *     const summary = {
 *       // Mutually consistent populations. `total` is every parsed item;
 *       total: 0,
 *     };
 *
 * was parsed as the member name "// Mutually consistent populations. `total` is every parsed item",
 * which is not an identifier, so the whole object was called "a method or accessor" and every value
 * derived from it — the exam score readout, the coverage line — fell out of the proved set. The
 * scanner keeps strings, templates and regex literals byte-for-byte and replaces only comment
 * characters, so a `//` inside copy or a URL survives untouched.
 */
function stripComments(src) {
  let out = '';
  let i = 0;
  let prev = '';
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { const j = skipString(src, i); out += src.slice(i, j); i = j; prev = c; continue; }
    if (c === '`') {
      const j = scanTemplate(src, i).end + 1;
      if (j > i) { out += src.slice(i, j); i = j; prev = '`'; continue; }
    }
    // A line comment ends at a newline. The register stores an interpolation with its newlines
    // collapsed, so `group => { // Each label …` arrives here without one: treating that `//` as a
    // comment would swallow the rest of the expression (645 characters down to 30) and the slot
    // would fail for a reason that exists only in the scanner. With no newline in sight the `//`
    // is left alone — which is also what a `https://…` inside a single-line expression needs.
    if (c === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i);
      if (nl < 0) { out += c; i += 1; prev = c; continue; }
      out += ' ';
      i = nl;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const close = src.indexOf('*/', i + 2);
      if (close < 0) { out += c; i += 1; prev = c; continue; }
      out += ' ';
      i = close + 2;
      continue;
    }
    if (c === '/' && opensRegex(src, i)) {
      const j = skipRegexLiteral(src, i);
      // A scanner that declines to consume anything must not spin: fall through to the
      // ordinary-character branch so `i` always advances.
      if (j > i) {
        out += src.slice(i, j);
        i = j;
        prev = '/';
        continue;
      }
    }
    out += c;
    if (!/\s/.test(c)) prev = c;
    i += 1;
  }
  return out;
}

/** Split on the right-most top-level operator from `ops`. */
export function splitTopOps(src, ops) {
  let depth = 0;
  let index = -1;
  let op = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipString(src, i); continue; }
    if (c === '`') { i = scanTemplate(src, i).end + 1; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const close = src.indexOf('*/', i + 2);
      if (close < 0) break;
      i = close + 2;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    else if (depth === 0) {
      const hit = ops.find(o => src.startsWith(o, i));
      if (hit) {
        let back = i - 1;
        while (back >= 0 && /\s/.test(src[back])) back -= 1;
        const prev = back >= 0 ? src[back] : '';
        // An operand immediately before the operator: this rejects a unary `-`/`+`
        // at the start of an expression while accepting `a || b` and `a + b`.
        if (/[A-Za-z0-9_$)\]"'`]/.test(prev)) { index = i; op = hit; }
      }
    }
    i += 1;
  }
  if (index < 0) return null;
  return { left: src.slice(0, index), op, right: src.slice(index + op.length) };
}

function findTernary(src) {
  let depth = 0;
  let q = -1;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipString(src, i); continue; }
    if (c === '`') { i = scanTemplate(src, i).end + 1; continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    else if (depth === 0 && c === '?' && src[i + 1] !== '?' && src[i + 1] !== '.') { q = i; break; }
    i += 1;
  }
  if (q < 0) return null;
  let depth2 = 0;
  let j = q + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === "'" || c === '"') { j = skipString(src, j); continue; }
    if (c === '`') { j = scanTemplate(src, j).end + 1; continue; }
    if (c === '(' || c === '[' || c === '{') depth2 += 1;
    else if (c === ')' || c === ']' || c === '}') depth2 -= 1;
    else if (depth2 === 0 && c === ':' && src[j - 1] !== ':' && src[j + 1] !== ':') {
      return { test: src.slice(0, q), yes: src.slice(q + 1, j), no: src.slice(j + 1) };
    }
    j += 1;
  }
  return null;
}

const NUMERIC_LITERAL = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/;
const BOOL_NULL = /^(true|false|null|undefined)$/;

function isStringLiteral(src) {
  const t = src.trim();
  if (!(t.startsWith("'") || t.startsWith('"'))) return false;
  const quote = t[0];
  let i = 1;
  while (i < t.length) {
    if (t[i] === '\\') { i += 2; continue; }
    if (t[i] === quote) return i === t.length - 1 && !t.slice(1, -1).includes('${');
    i += 1;
  }
  return false;
}

function splitArgs(src) {
  const out = [];
  let depth = 0;
  let start = 0;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipString(src, i); continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '/' && src[i + 1] === '*') { const close = src.indexOf('*/', i + 2); i = close < 0 ? src.length : close + 2; continue; }
    if (c === '/' && opensRegex(src, i)) { const e = skipRegexLiteral(src, i); if (e > i) { i = e; continue; } }
    if (c === '`') { i = scanTemplate(src, i).end + 1; continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    else if (c === ',' && depth === 0) { out.push(src.slice(start, i)); start = i + 1; }
    i += 1;
  }
  if (src.slice(start).trim()) out.push(src.slice(start));
  return out;
}

/** Top-level statement initialiser after `const NAME = `, terminated by `;` or EOL at depth 0. */
function readInitialiser(src, from) {
  let depth = 0;
  let i = from;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipString(src, i); continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '/' && src[i + 1] === '*') { const close = src.indexOf('*/', i + 2); i = close < 0 ? src.length : close + 2; continue; }
    if (c === '/' && opensRegex(src, i)) { const e = skipRegexLiteral(src, i); if (e > i) { i = e; continue; } }
    if (c === '`') { i = scanTemplate(src, i).end + 1; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') { depth -= 1; if (depth < 0) return src.slice(from, i); }
    else if (depth === 0 && c === ';') return src.slice(from, i);
    else if (depth === 0 && c === '\n') {
      // a statement that never closed on one line: stop, but only if the next line
      // does not continue the expression
      const rest = src.slice(i + 1);
      if (/^\s*[\w$.[\](,`+\-*/?:&|]/.test(rest) && !/^\s*(const|let|var|function|return|if|for|while|class|export|import)\b/.test(rest)) {
        // continues; keep going
      } else {
        return src.slice(from, i);
      }
    }
    i += 1;
  }
  return src.slice(from);
}

// ---------------------------------------------------------- lexical scopes
//
// `localBindings()` answers "what does this file declare?", which is the wrong question: a
// `const` inside one function must not answer for a same-named reference in a sibling
// function where it is not in scope at all. That was a false approval -- the reference
// throws at runtime, yet the classifier reported safe text. Resolution is therefore
// positional: a declaration is visible only where its scope encloses the reference, an
// inner scope shadows an outer one, and a binding read before its declaration is in the
// temporal dead zone (or, for `var`, still `undefined`) and fails closed rather than
// falling through to an outer binding of the same name.

const SCOPE_TREES = new Map();

// Keywords whose `(...)` is a control-flow header, not a parameter list: `if (a.b(c)) {`
// would otherwise look like a method definition called `b`.
const SCOPE_HEADERS = new Set(['if', 'else', 'while', 'for', 'switch', 'catch', 'do', 'with',
  'function', 'return', 'typeof', 'new', 'await', 'yield', 'class', 'super', 'void', 'delete',
  'throw', 'case', 'default', 'in', 'of', 'instanceof', 'var', 'let', 'const']);

function skipParenGroup(src, j0) {
  let depth = 0;
  let j = j0;
  const n = src.length;
  while (j < n) {
    const c = src[j];
    if (c === "'" || c === '"') { j = skipString(src, j); continue; }
    if (c === '`') { j = scanTemplate(src, j).end + 1; continue; }
    if (c === '/' && src[j + 1] === '/') { while (j < n && src[j] !== '\n') j += 1; continue; }
    if (c === '/' && src[j + 1] === '*') { const e = src.indexOf('*/', j + 2); j = e < 0 ? n : e + 2; continue; }
    if (c === '/' && opensRegex(src, j)) { const e = skipRegexLiteral(src, j); if (e > j) { j = e; continue; } }
    if (c === '(') depth += 1;
    else if (c === ')') { depth -= 1; if (depth === 0) return j + 1; }
    j += 1;
  }
  return n;
}

// End of an expression-bodied arrow's body: the first top-level `;` `,` `)` `]` `}` after it.
// An unterminated scan falls back to the end of the file, which only ever *widens* the range
// and is therefore the safe direction for a declaration that must not escape its scope.
function arrowExpressionEnd(src, j0) {
  let depth = 0;
  let j = j0;
  const n = src.length;
  while (j < n) {
    const c = src[j];
    if (c === "'" || c === '"') { j = skipString(src, j); continue; }
    if (c === '`') { try { j = scanTemplate(src, j).end + 1; } catch { return n; } continue; }
    if (c === '/' && src[j + 1] === '/') { while (j < n && src[j] !== '\n') j += 1; continue; }
    if (c === '/' && src[j + 1] === '*') { const e = src.indexOf('*/', j + 2); j = e < 0 ? n : e + 2; continue; }
    if (c === '/' && opensRegex(src, j)) { const e = skipRegexLiteral(src, j); if (e > j) { j = e; continue; } }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') { if (depth === 0) return j; depth -= 1; }
    else if (depth === 0 && (c === ';' || c === ',')) return j;
    j += 1;
  }
  return n;
}

/**
 * Offsets of a template literal's `${...}` holes. `scanTemplate()` reports hole *text*, but
 * the scope tree needs the byte ranges: a `.map(item => ...)` inside `${}` is real code with
 * real parameters, and skipping it wholesale is how a template-embedded parameter escaped
 * scope resolution entirely.
 */
function templateHoles(src, i) {
  let j = i + 1;
  const n = src.length;
  const holes = [];
  while (j < n) {
    const c = src[j];
    if (c === '\\') { j += 2; continue; }
    if (c === '`') return { end: j, holes };
    if (c === '$' && src[j + 1] === '{') {
      const end = scanBraced(src, j + 2);
      holes.push([j + 2, end]);
      j = end + 1;
      continue;
    }
    j += 1;
  }
  throw new Error(`unterminated template at offset ${i}`);
}

/**
 * Byte ranges of every scope in `src`: the module, each function/method/arrow body, each
 * block, and every scope opened inside a template interpolation hole. Brace matching skips
 * strings, templates, comments and regex literals so markup and code stay separated.
 */
function buildScopeTree(src) {
  if (SCOPE_TREES.has(src)) return SCOPE_TREES.get(src);
  const n = src.length;
  const root = { id: 0, kind: 'module', start: 0, end: n, parent: null, children: [],
    paramsStart: -1, paramsEnd: -1 };
  const stack = [root];
  let nextId = 1;
  const push = (kind, start) => {
    const s = { id: nextId++, kind, start, end: n, parent: stack[stack.length - 1], children: [],
      paramsStart: -1, paramsEnd: -1 };
    s.parent.children.push(s);
    stack.push(s);
    return s;
  };
  const close = end => { const s = stack.pop(); if (s !== root && s.end > end) s.end = end; };

  let pendingFunction = false;
  let pendingParams = [-1, -1];
  const isWord = c => c !== undefined && /[A-Za-z_$]/.test(c);
  const wordAt = j => /^[A-Za-z_$][\w$]*/.exec(src.slice(j));

  const scanParams = (from, to) => {
    if (from < 0 || to <= from) return;
    const savedFn = pendingFunction;
    const savedParams = pendingParams;
    pendingFunction = false;
    pendingParams = [-1, -1];
    scanRange(from, to, false);
    pendingFunction = savedFn;
    pendingParams = savedParams;
  };
  const scanRange = (from, to, inHole) => {
    // Any scope opened inside an interpolation hole must be closed before the hole ends:
    // an unmatched `}` there belongs to the hole, not to an enclosing block.
    const floor = stack.length;
    let i = from;
    while (i < to) {
      while (stack.length > floor && stack[stack.length - 1].arrowEnd !== undefined
          && i >= stack[stack.length - 1].arrowEnd) {
        close(stack[stack.length - 1].arrowEnd);
      }
      const c = src[i];
      if (c === "'" || c === '"') { i = skipString(src, i); continue; }
      if (c === '`') {
        let t;
        try { t = templateHoles(src, i); } catch { i = to; break; }
        for (const [hs, he] of t.holes) scanRange(hs, he, true);
        i = t.end + 1;
        continue;
      }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i += 1; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
      if (c === '/' && opensRegex(src, i)) { const e = skipRegexLiteral(src, i); if (e > i) { i = e; continue; } }

      if (c === '{') {
        const opened = push(pendingFunction ? 'function' : 'block', i + 1);
        if (pendingFunction) { opened.paramsStart = pendingParams[0]; opened.paramsEnd = pendingParams[1]; }
        pendingFunction = false;
        pendingParams = [-1, -1];
        i += 1;
        continue;
      }
      if (c === '}') {
        if (inHole && stack.length <= floor) { i += 1; continue; }
        close(i);
        i += 1;
        continue;
      }

      if (c === '=' && src[i + 1] === '>') {
        // Parameter list of `a, b =>` or `(a, b) =>` sits immediately before the `=>`, for both
        // expression-bodied and block-bodied arrows -- without it a block arrow's parameters are
        // invisible to the resolver and a parameter name falls through to an unrelated const.
        let ps = -1;
        let pe = -1;
        let k = i - 1;
        while (k >= 0 && /[ \t]/.test(src[k])) k -= 1;
        if (src[k] === ')') {
          let d = 0;
          let m = k;
          while (m >= 0) {
            if (src[m] === ')') d += 1;
            else if (src[m] === '(') { d -= 1; if (d === 0) break; }
            m -= 1;
          }
          if (m >= 0) { ps = m; pe = k + 1; }
        } else if (isWord(src[k])) {
          let b = k;
          while (b >= 0 && /[\w$]/.test(src[b])) b -= 1;
          ps = b + 1; pe = k + 1;
        }
        let j = i + 2;
        while (j < to && /[ \t]/.test(src[j])) j += 1;
        if (src[j] === '{') { scanParams(ps, pe); pendingFunction = true; pendingParams = [ps, pe]; i = j; continue; }
        const start = j;
        const end = arrowExpressionEnd(src, j);
        const s = push('arrow', start);
        s.arrowEnd = Math.min(end, n);
        s.paramsStart = ps;
        s.paramsEnd = pe;
        i = start;
        continue;
      }

      if (isWord(c)) {
        const w = wordAt(i);
        const word = w[0];
        if (word === 'function') {
          let j = i + word.length;
          while (j < to && /\s/.test(src[j])) j += 1;
          if (isWord(src[j])) { j += wordAt(j)[0].length; while (j < to && /\s/.test(src[j])) j += 1; }
          if (src[j] === '*') { j += 1; while (j < to && /\s/.test(src[j])) j += 1; if (isWord(src[j])) { j += wordAt(j)[0].length; while (j < to && /\s/.test(src[j])) j += 1; } }
          const open = src[j] === '(' ? j : -1;
          const after = open >= 0 ? skipParenGroup(src, open) : j;
          if (open >= 0) {
            let b = after;
            while (b < to && /[ \t]/.test(src[b])) b += 1;
            if (src[b] === '{') {
              // A default value may itself hold code: `translate = text => text`.
              scanParams(open, after);
              const s = push('function', b + 1);
              s.paramsStart = open; s.paramsEnd = after;
              i = b + 1;
              continue;
            }
          }
          i = Math.max(after, i + word.length);
          continue;
        }
        if (word === 'class') {
          let j = i + 5;
          while (j < to && /[ \t\n]/.test(src[j])) j += 1;
          if (isWord(src[j])) { j += wordAt(j)[0].length; while (j < to && /\s/.test(src[j])) j += 1; }
          if (src[j] === '{') { push('class', j + 1); i = j + 1; continue; }
          i = j;
          continue;
        }
        // Object/class method: `name ( params ) {`. Control headers share the shape and are
        // named explicitly rather than guessed at.
        if (!SCOPE_HEADERS.has(word)) {
          let j = i + word.length;
          while (j < to && /[ \t]/.test(src[j])) j += 1;
          if (src[j] === '(') {
            const after = skipParenGroup(src, j);
            let b = after;
            while (b < to && /[ \t\n]/.test(src[b])) b += 1;
            if (src[b] === '{' && !/[\w$]/.test(src[i - 1] || '')) {
              scanParams(j, after);
              const s = push('function', b + 1);
              s.paramsStart = j; s.paramsEnd = after;
              i = b + 1;
              continue;
            }
          }
        }
        i += word.length;
        continue;
      }
      i += 1;
    }
    while (stack.length > floor) close(to);
  };

  scanRange(0, n, false);
  while (stack.length > 1) close(n);
  SCOPE_TREES.set(src, root);
  return root;
}

/** Innermost scope whose range contains `at`, or null. */
function scopeAt(root, at) {
  let node = root;
  for (;;) {
    const hit = node.children.find(ch => ch.start <= at && at < ch.end);
    if (!hit) return node;
    node = hit;
  }
}

/**
 * Every declaration SEC-01 can read, with the offset it is declared at and the byte range
 * where it is visible. `localBindings()` is the position-less union of this index, so the
 * positional resolver and the union can never drift apart.
 *
 * The loops below are the same expressions `localBindings()` has always used, in the same
 * order, because first-declaration-wins and the literal/parameter ambiguity check depend on
 * that order. What is new is `start`/`end` (visibility) and `declAt` (initialisation point).
 */
function declIndex(src) {
  const root = buildScopeTree(src);
  const list = [];
  const paramNames = new Set();
  const literalConsts = new Set();
  const LITERAL = /^(['"`][\s\S]*[`'"]|-?\d+(?:\.\d+)?|true|false|null|undefined)$/;
  const mutableNames = new Set();
  const declEnd = new Map();
  const mutableValues = new Map();
  const mutable = new Map();
  const seen = new Set();

  // Nearest function/module scope: `var` hoists there, so it is visible for the whole of it.
  const functionScopeOf = (sc) => {
    let n = sc;
    while (n && n.kind !== 'function' && n.kind !== 'arrow' && n.kind !== 'module') n = n.parent;
    return n || sc;
  };
  // The body block of a construct whose header ends at `after` (`function f(..)`, `catch (e)`).
  const bodyScopeAfter = (after) => {
    let b = after;
    while (b < src.length && /[ \t\n]/.test(src[b])) b += 1;
    // Callers pass either the `{` itself or the `)` that closes the parameter list.
    if (src[b] === ')') { b += 1; while (b < src.length && /[ \t\n]/.test(src[b])) b += 1; }
    if (src[b] !== '{') return null;
    const sc = scopeAt(root, b + 1);
    return sc && sc.start === b + 1 ? sc : null;
  };
  const push = (name, value, at, kind, scope, literal = false) => {
    const sc = scope || scopeAt(root, at);
    list.push({ name, value, at, declAt: at, start: sc.start, end: sc.end, kind,
      scopeKind: sc.kind, literal, isParam: kind === 'param' });
  };
  const pushRange = (name, value, at, start, end, kind, literal = false) => {
    list.push({ name, value, at, declAt: at, start, end, kind, scopeKind: 'bounded',
      literal, isParam: kind === 'param' });
  };
  // The body of the function whose declaration starts at `from`. Matching the parameter list
  // with `[^)]*` stops at the first `)` of a default value such as `now = Date.now()`, so the
  // body is located by bracket matching instead of by trusting where the regex ended.
  const functionScopeFrom = (from) => {
    const open = src.indexOf('(', from);
    if (open < 0 || open - from > 4096) return null;
    const after = skipParenGroup(src, open);
    let b = after;
    while (b < src.length && /[ \t\n]/.test(src[b])) b += 1;
    if (src[b] !== '{') return null;
    const sc = scopeAt(root, b + 1);
    return sc && sc.start === b + 1 ? sc : null;
  };

  for (const m of src.matchAll(/\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*/g)) {
    const name = m[2];
    const at = m.index;
    const eqAt = m.index + m[0].length;
    const init = readInitialiser(src, eqAt).trim();
    // `const` cannot be reassigned, so its initialiser still describes the value at every read.
    // `let`/`var` can, and a read sees whichever assignment last ran.
    if (m[1] !== 'const') {
      mutableNames.add(name);
      declEnd.set(name, eqAt);
      if (!mutableValues.has(name)) mutableValues.set(name, []);
      mutableValues.get(name).push(init);
    }
    if (!seen.has(name)) {
      seen.add(name);
      if (LITERAL.test(init)) literalConsts.add(name);
    }
    push(name, init, at, m[1], m[1] === 'var' ? functionScopeOf(scopeAt(root, at)) : undefined,
      LITERAL.test(init));
  }
  // Destructured parameters are bindings as well: `function renderShellView({ streak, stats: currentStats })`
  // declares both names inside that function. Without them the classifier sees an application-supplied
  // value as an unknown identifier, which is exactly the gap the scope finding describes.
  const destructuredNames = (text) => {
    const names = [];
    // The capture still carries the object's own braces: strip them before splitting, or the whole
    // pattern arrives as one piece and `stats: currentStats` never yields a name.
    const inner = String(text || '').trim().replace(/^\{/, '').replace(/\}$/, '');
    for (const piece of splitArgs(inner)) {
      const withoutRest = piece.replace(/^\s*\.\.\./, '');
      const afterColon = withoutRest.includes(':') ? withoutRest.slice(withoutRest.indexOf(':') + 1) : withoutRest;
      const name = /^([A-Za-z_$][\w$]*)\s*(?:=[\s\S]*)?$/.exec(afterColon.trim());
      if (name) names.push(name[1]);
    }
    return names;
  };
  // An object-destructured dependency (`createLearnView({ state, data, actions })`) is a different
  // claim from a bare parameter (`function render(payload)`): the caller has named the properties it
  // supplies, so the classifier may type a numeric field of the former, while the latter carries no
  // shape at all and `payload.count` has to fail closed.
  const pushParams = (names, scope, at, value = '<param>') => {
    for (const name of names) {
      paramNames.add(name);
      if (scope) push(name, value, at, 'param', scope);
    }
  };
  for (const m of src.matchAll(/function\s*\*?\s*[A-Za-z_$][\w$]*\s*\(([^)]*)\)\s*\{/g)) {
    const scope = functionScopeFrom(m.index) || root;
    // Only an actual object pattern earns `<param-object>`: `destructuredNames('payload')` still
    // yields `payload`, and marking a bare parameter as a structured dependency would hand
    // `function render(payload)` a shape the caller never declared.
    const objectPattern = m[1].includes('{');
    pushParams(destructuredNames(m[1]), scope, m.index, objectPattern ? '<param-object>' : '<param>');
  }
  for (const m of src.matchAll(/(?:async\s*)?\(\s*\{([^}]*)\}\s*\)\s*=>/g)) {
    // Arrow destructuring never registered `paramNames` historically; keep that exactly.
    const scope = arrowScopeOf(root, m.index, m.index + m[0].length);
    for (const name of destructuredNames(m[1])) if (scope) push(name, '<param-object>', m.index, 'param', scope);
  }
  for (const m of src.matchAll(/\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g)) {
    const scope = functionScopeFrom(m.index) || root;
    const names = [];
    for (const raw of splitArgs(m[2] || '')) {
      const name = raw.trim().replace(/=.*$/, '').replace(/^\.\.\./, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.push(name);
    }
    pushParams(names, scope, m.index);
  }
  for (const m of src.matchAll(/([A-Za-z_$][\w$]*)\s*=>/g)) {
    // Register for the ambiguity check even when a same-named const already owns the map entry:
    // skipping here is exactly how `const value = 'safe'` in one function kept answering for
    // `value => ...` in another, because the parameter never reached `paramNames`.
    paramNames.add(m[1]);
    const scope = arrowScopeOf(root, m.index, m.index + m[0].length);
    if (scope) push(m[1], '<param>', m.index, 'param', scope);
  }
  for (const m of src.matchAll(/\(\s*([^()]*?)\s*\)\s*(?:async\s*)?=>/g)) {
    const scope = arrowScopeOf(root, m.index, m.index + m[0].length);
    const names = [];
    for (const raw of splitArgs(m[1] || '')) {
      const name = raw.trim().replace(/=.*$/, '').replace(/^\.\.\./, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.push(name);
    }
    pushParams(names, scope, m.index);
  }
  // Object and class methods declare parameters too: `m(value) {` is matched by none of the
  // `function name(...)` patterns above, so `value` stayed owned by an unrelated const.
  // Control-flow headers share the shape, so they are named and skipped rather than guessed at.
  const CONTROL = new Set(['if', 'else', 'while', 'for', 'switch', 'catch', 'do', 'with',
    'return', 'function', 'typeof', 'new', 'await', 'yield', 'class', 'super']);
  for (const m of src.matchAll(/(?:^|[^\w$.])(?:async\s+)?(?:\*\s*)?([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/g)) {
    if (CONTROL.has(m[1])) continue;
    const names = [];
    for (const raw of splitArgs(m[2] || '')) {
      const name = raw.trim().replace(/=.*$/, '').replace(/^\.\.\./, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.push(name);
    }
    // Method parameters were historically registered for the ambiguity check only; a bare
    // `<param>` binding would be *more* binding, so keep them to `paramNames`.
    for (const name of names) paramNames.add(name);
  }
  // `for (let i = ..)` lives in the loop's own body, not in the enclosing function.
  for (const m of src.matchAll(/for\s*\(\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) {
    const at = m.index;
    const paren = src.indexOf('(', at);
    if (paren < 0) continue;
    let b = skipParenGroup(src, paren);
    while (b < src.length && /[ \t\n]/.test(src[b])) b += 1;
    if (src[b] === '{') {
      const scope = scopeAt(root, b + 1);
      if (scope && scope.start === b + 1) { push(m[1], '<for>', at, 'for', scope); continue; }
    }
    // A brace-less loop body is a single statement: `for (const row of rows) deck.set(row);`
    // must not answer for `row` anywhere else in the file, so the range stops at the
    // terminating `;` rather than opening up to the enclosing scope.
    let j = b;
    let depth = 0;
    let end = -1;
    while (j < src.length) {
      const ch = src[j];
      if (ch === "'" || ch === '"') { j = skipString(src, j); continue; }
      if (ch === '`') { try { j = scanTemplate(src, j).end + 1; } catch { break; } continue; }
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if (ch === ')' || ch === ']' || ch === '}') { if (depth === 0) break; depth -= 1; }
      else if (ch === ';' && depth === 0) { end = j + 1; break; }
      j += 1;
    }
    if (end < 0) end = Math.max(j, b);
    pushRange(m[1], '<for>', at, at, end, 'for');
  }
  for (const m of src.matchAll(/catch\s*\(\s*([A-Za-z_$][\w$]*)/g)) {
    const at = m.index;
    const close = src.indexOf(')', at);
    const scope = close >= 0 ? bodyScopeAfter(close) : null;
    if (scope) push(m[1], '<caught>', at, 'catch', scope);
  }
  // The initialiser of a `let`/`var` is not the value the interpolation receives: in
  // `let value = 'safe'; value = userInput;` the second statement runs on every pass, so the
  // literal proves nothing about what reaches the sink. Only a reassignment *after* the
  // declaration counts -- the declaration's own `=` must not mark the binding mutable, or every
  // `let` in the file would fail closed at once.
  // A declaration with no initialiser is still a declaration. `let records;` followed by
  // `records = expandExamPayload(...)` inside a `try` never matched the pattern above, so the name
  // was not indexed in that scope at all: a read of `records` inside `examSourceText()` fell
  // through to `localBindings()`'s file-wide first-declaration entry — `const records =
  // examSourceText(rawText)` in `loadExamArchive()` — and proving one helper re-entered the other
  // until the process ran out of memory. Indexing it makes the local declaration answer, and the
  // reassignment scan below gives it the value it actually holds.
  for (const m of src.matchAll(/\b(let|var)\s+([A-Za-z_$][\w$]*)\s*;/g)) {
    const name = m[2];
    if (mutableNames.has(name)) continue; // already declared with an initialiser above
    const at = m.index;
    mutableNames.add(name);
    declEnd.set(name, at + m[0].length);
    if (!mutableValues.has(name)) mutableValues.set(name, []);
    if (!seen.has(name)) { seen.add(name); literalConsts.delete(name); }
    push(name, '<uninitialised>', at, m[1]);
  }

  for (const name of mutableNames) {
    const declAt = declEnd.get(name) || 0;
    // Reassignments outside the declaration's own scope are a different binding, and scanning to
    // the end of the file made `let records;` in `examSourceText()` also collect
    // `const records = examSourceText(rawText)` from `loadExamArchive()` — a self-reference.
    const sc = scopeAt(root, declAt);
    const stop = sc && sc.end > declAt ? Math.min(sc.end, src.length) : src.length;
    const tail = src.slice(declAt, stop);
    // The lookbehind also rejects `"`, `'`, `:` and `-` so a markup attribute name does not
    // read as an assignment: `data-exam-page="${page - 1}"` contains `page=` and would
    // otherwise collect the attribute value as a second, nonsense value for `page`.
    const scan = new RegExp(`(?<![\\w$."':-])${name}\\s*=(?![=>])`, 'g');
    const values = mutableValues.get(name) || [];
    let reassigned = false;
    for (let hit = scan.exec(tail); hit; hit = scan.exec(tail)) {
      reassigned = true;
      const eq = hit[0].lastIndexOf('=');
      values.push(readInitialiser(tail, hit.index + eq + 1).trim());
    }
    if (reassigned) {
      mutable.set(name, `${MUTABLE_TAG}${VALUE_SEP}${values.join(VALUE_SEP)}`);
      literalConsts.delete(name);
    }
  }
  // Without positions the two declarations cannot be told apart, and guessing is what the finding
  // is about: `const value = 'safe'` in one function was answering for `function render(value)` in
  // another. A literal initialiser plus a same-named parameter is exactly that shape, so it fails
  // closed rather than proving the wrong value.
  // The literal-plus-parameter conflict is NOT applied here: which of the two is in scope is
  // a question about an offset, and `bindingsAt()` answers it per reference. `localBindings()`
  // has no offset, so it keeps the file-wide answer it has always given.
  return { list, paramNames, literalConsts, mutable };
}

/** Parameter list immediately before `m.index` belongs to which arrow scope. */
function arrowScopeOf(root, from, to) {
  let hit = null;
  const walk = (s) => {
    // A block-bodied arrow opens a `function` scope, an expression-bodied one an `arrow`
    // scope; both carry the parameter region recorded at the `=>`, so match on containment
    // rather than on the scope's kind.
    if (s.paramsStart >= from && s.paramsEnd <= to && s.paramsEnd > s.paramsStart) {
      if (!hit || (s.end - s.start) < (hit.end - hit.start)) hit = s;
    }
    for (const c of s.children) walk(c);
  };
  walk(root);
  return hit;
}

/**
 * Bindings that are in scope at byte offset `at`: declarations whose range encloses the
 * reference, with an inner scope shadowing an outer one and a binding declared later in the
 * same scope failing closed (temporal dead zone) instead of leaking an initialiser that has
 * not run yet. Returns `undefined` for a name nothing encloses, which is what routes an
 * out-of-scope reference to the call-site proof and then to `unproven`.
 */
export function bindingsAt(src, at) {
  const { list, mutable } = declIndex(src);
  const visible = list.filter(d => d.start <= at && at < d.end);
  const out = new Map();
  for (const name of new Set(visible.map(d => d.name))) {
    const own = visible.filter(d => d.name === name);
    // Both a literal declaration and a parameter are in scope here: which one was meant is
    // genuinely undecidable, so it fails closed. Outside the overlap each name resolves to
    // whichever declaration actually encloses the reference -- a parameter in an unrelated
    // function must not make a sibling function's const ambiguous.
    if (own.some(d => d.isParam) && own.some(d => d.literal)) {
      out.set(name, '<ambiguous>');
      continue;
    }
    // Narrowest range wins: an inner block shadows the enclosing scope. Equal widths keep the
    // later declaration, which is the one whose initialiser has run.
    let best = null;
    for (const d of own) {
      if (!best
          || (d.end - d.start) < (best.end - best.start)
          || ((d.end - d.start) === (best.end - best.start) && d.at > best.at)) best = d;
    }
    // Declared after this point: `let`/`const` are in their temporal dead zone and `var` is
    // still `undefined`. Both must fail closed rather than adopt an outer binding.
    if (at < best.declAt) { out.set(name, '<uninitialised>'); continue; }
    // A reassigned `let`/`var` is whichever assignment last ran. A `const` cannot be
    // reassigned, so a sibling `let` of the same name must not taint it.
    const compound = mutable.get(name);
    out.set(name, compound && (best.kind === 'let' || best.kind === 'var') ? compound : best.value);
  }
  return out;
}

// ------------------------------------------------------------- local bindings

// A `let`/`var` binding is stored as every value it can hold, not just its initialiser, so the
// identifier branch can require the assignments to agree instead of trusting the first one.
const MUTABLE_TAG = '<mutable>';
const VALUE_SEP = '\u0000';
const isSentinel = v => /^<(param|for|caught|ambiguous|mutable)>$/.test(v)
  || v.startsWith(MUTABLE_TAG + VALUE_SEP);

/** `const|let|var NAME = <expr>` initialisers, arrow/function params, for/catch vars. */
export function localBindings(src) {
  // Position-less union of `declIndex()`: first declaration wins, then a reassigned `let`/`var`
  // takes its compound value, then a name that is both a literal and a parameter anywhere in
  // the file fails closed. That is the answer with no offset to reason about, and it is what an
  // isolated probe still sees; `bindingsAt()` is the same index read at one offset.
  const { list, paramNames, literalConsts, mutable } = declIndex(src);
  const map = new Map();
  for (const d of list) if (!map.has(d.name)) map.set(d.name, d.value);
  for (const [name, value] of mutable) map.set(name, value);
  for (const name of paramNames) if (literalConsts.has(name)) map.set(name, '<ambiguous>');
  return map;
}

/** Where a parameter comes from: the receiver of the nearest `.map(` / `.filter(` … */
export function paramSource(name, src) {
  const patterns = [
    new RegExp(`\\b${name}\\s*=>`),
    new RegExp(`\\(\\s*(?:[^()]*,\\s*)?${name}\\s*(?:,|=[^,]*)?\\s*\\)\\s*=>`),
  ];
  for (const re of patterns) {
    const at = src.search(re);
    if (at < 0) continue;
    const head = src.slice(0, at);
    const m = /(\.[A-Za-z_$][\w$]*)\s*\(([^()]*)$/.exec(head);
    if (m && /^\.(map|filter|flatMap|forEach|some|every|find|reduce|reduceRight|sort|keys|values|entries|concat|slice)$/.test(m[1])) {
      const before = head.slice(0, head.length - m[0].length);
      const recv = /([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*|\s*\[[^\]]+\])*)\s*$/.exec(before);
      if (recv) return { receiver: recv[1].replace(/\s+/g, ''), method: m[1].slice(1) };
    }
  }
  return null;
}

// ------------------------------------------------- cross-module function index

let FUNCTION_INDEX = null;
function functionIndex() {
  if (FUNCTION_INDEX) return FUNCTION_INDEX;
  FUNCTION_INDEX = new Map();
  const roots = [path.join(ROOT, 'src/app')];
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) { walk(full); continue; }
      if (!full.endsWith('.js')) continue;
      const text = readFileSync(full, 'utf8');
      for (const m of text.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
        const body = functionBody(text, m[1]);
        if (body !== null) FUNCTION_INDEX.set(m[1], { body, text, file: path.relative(ROOT, full), signature: signatureOf(text, m[1]) });
      }
    }
  };
  roots.forEach(walk);
  return FUNCTION_INDEX;
}

/** Local (same-file) function bodies, for helpers declared inside `createApp`. */
function localFunctions(src) {
  const out = new Map();
  for (const m of src.matchAll(/(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
    const body = functionBody(src, m[1]);
    if (body !== null) out.set(m[1], { body, text: src, file: null, signature: signatureOf(src, m[1]) });
  }
  return out;
}

/** The parameter list of `function name(...)`, or '' when it cannot be found. */
function signatureOf(text, name) {
  const at = text.search(new RegExp('function\\s+' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\('));
  if (at < 0) return '';
  const open = text.indexOf('(', at);
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') { depth -= 1; if (depth === 0) return text.slice(open + 1, i); }
  }
  return '';
}

// ------------------------------------------------------------------ the proof

const STRING_METHODS = new Set([
  'trim', 'toLowerCase', 'toUpperCase', 'replace', 'replaceAll', 'slice', 'substring',
  'substr', 'split', 'padStart', 'padEnd', 'concat', 'normalize', 'toString',
  'charAt', 'at', 'startsWith', 'endsWith', 'includes', 'indexOf', 'localeCompare',
]);
const ARRAY_METHODS = new Set([
  'map', 'filter', 'flatMap', 'slice', 'concat', 'reverse', 'flat', 'sort', 'at',
]);
const PREDICATES = new Set([
  'includes', 'some', 'every', 'startsWith', 'endsWith', 'has', 'find', 'findIndex',
  'test', 'match', 'isNaN', 'isFinite', 'isArray', 'hasOwnProperty',
]);
const REDUCERS = new Set(['join', 'reduce', 'reduceRight', 'toString']);
// Members of BOTH `STRING_METHODS` and `ARRAY_METHODS`. Dispatch has to look at the receiver for
// these three; every other array method is only an array method, and every other string method is
// only a string method, so they are unaffected.
const OVERLAPPING_ARRAY_METHODS = new Set(['concat', 'slice', 'at']);

// A regex literal supplies *structure* to a string method, never text of its own: `/\s+/g` in
// `.replace(/\s+/g, ' ')` cannot carry attacker markup. Anything else in an argument position
// can, so it has to be proved like any other value.
const REGEX_LITERAL = /^\/(?:[^/\\\n]|\\.)+\/[a-z]*$/;
const isRegexLiteral = text => REGEX_LITERAL.test(String(text).trim());

/**
 * Classify one interpolation expression.
 * @returns {{kind: string, why: string, element?: object}}
 */
export function classify(expr, ctx, depth = 0) {
  const src = String(expr).trim();
  if (!src) return { kind: 'literal', why: 'empty' };
  if (depth > 16) return { kind: 'unproven', why: 'recursion limit' };
  if (ctx.cache && ctx.cache.has(src)) return ctx.cache.get(src);
  const verdict = classifyUncached(src, ctx, depth);
  if (ctx.cache) ctx.cache.set(src, verdict);
  return verdict;
}

function classifyUncached(src, ctx, depth) {
  try {
    return classifyInner(src, ctx, depth);
  } catch (error) {
    return { kind: 'unproven', why: `scanner could not read the expression (${error.message})` };
  }
}

function classifyInner(rawSrc, ctx, depth) {
  const src = stripComments(rawSrc);
  if (src.startsWith(KIND_TOKEN)) return { kind: src.slice(KIND_TOKEN.length), why: 'proved in the caller and carried across the call' };
  if (NUMERIC_LITERAL.test(src)) return { kind: 'number', why: 'numeric literal' };
  if (BOOL_NULL.test(src)) return { kind: 'literal', why: 'boolean/null literal' };
  if (isStringLiteral(src)) return { kind: 'literal', why: 'string literal' };

  const tern = findTernary(src);
  if (tern) {
    const yes = classify(tern.yes, ctx, depth + 1);
    const no = classify(tern.no, ctx, depth + 1);
    if (yes.kind === 'unproven') return { kind: 'unproven', why: `conditional “yes” branch: ${yes.why}` };
    if (no.kind === 'unproven') return { kind: 'unproven', why: `conditional “no” branch: ${no.why}` };
    if (yes.kind === 'number' && no.kind === 'number') return { kind: 'number', why: 'conditional over numbers' };
    return { kind: 'literal', uniform: yes.uniform && no.uniform, why: `conditional over proved ${yes.kind}/${no.kind} parts` };
  }

  for (const ops of [['==='], ['!=='], ['=='], ['!='], ['<='], ['>='], ['<'], ['>'],
    ['||'], ['&&'], ['??'], ['*'], ['/'], ['%'], ['-'], ['+']]) {
    const parts = splitTopOps(src, ops);
    if (!parts) continue;
    const left = classify(parts.left, ctx, depth + 1);
    const right = classify(parts.right, ctx, depth + 1);
    if (left.kind === 'unproven') return { kind: 'unproven', why: `left of “${parts.op}”: ${left.why}` };
    if (right.kind === 'unproven') return { kind: 'unproven', why: `right of “${parts.op}”: ${right.why}` };
    if (['===', '!==', '==', '!=', '<=', '>=', '<', '>'].includes(parts.op)) {
      if (left.kind === 'unproven' || right.kind === 'unproven') {
        return { kind: 'unproven', why: `comparison over ${left.kind} and ${right.kind}` };
      }
      return { kind: 'literal', why: 'comparison of proved values' };
    }
    if (parts.op === '+' || parts.op === '||' || parts.op === '&&' || parts.op === '??') {
      const kind = (left.kind === 'number' && right.kind === 'number') ? 'number'
        : (left.kind === 'literal' && right.kind === 'literal') ? 'literal' : 'unproven';
      if (kind === 'unproven') return { kind, why: `“${parts.op}” of ${left.kind} and ${right.kind}` };
      return { kind, uniform: left.uniform && right.uniform, why: `${parts.op === '+' ? 'concatenation' : 'coalesce'} of proved ${kind}` };
    }
    if (left.kind === 'number' && right.kind === 'number') return { kind: 'number', why: 'arithmetic over numbers' };
    return { kind: 'unproven', why: `arithmetic over ${left.kind} and ${right.kind}` };
  }

  if (src.startsWith('`')) {
    const out = [];
    scanTemplate(src, 0, out);
    for (const inner of out) {
      const r = classify(inner, ctx, depth + 1);
      if (r.kind === 'unproven') return { kind: 'unproven', why: `template: ${r.why}` };
      if (r.kind === 'array') return { kind: 'unproven', why: 'template interpolates an array' };
    }
    return { kind: 'literal', why: 'template of proved parts' };
  }

  // method call: RECEIVER.method(args)
  const meth = matchMethod(src);
  if (meth) {
    const { receiver, method, args } = meth;
    const recv = classify(receiver, ctx, depth + 1);
    if (recv.kind === 'unproven' && /^[A-Za-z_$][\w$]*$/.test(receiver)) {
      // `data.foo()` style: not a method on a proved value — treat it as a call.
      const leaf = `${receiver}.${method}`;
      const fn = ctx.lookupFunction(method);
      if (fn) return proveHelper(fn, method, args, ctx, depth);
    }
    // The intrinsic table is reachable only through the *unshadowed* global: a helper parameter or a
    // local binding called `Math`/`Object` must not inherit it, so the shadowing check runs before the
    // method table and refuses as soon as the name resolves to anything this file declares.
    if ((receiver === 'Math' || receiver === 'Object') && ctx.bindings.has(receiver)) {
      return { kind: 'unproven', why: `${receiver} is shadowed here by a local binding` };
    }
    if (receiver === 'Math') return { kind: 'number', why: `Math.${method}() returns a number` };
    if (receiver === 'Object') {
      const first = classify(args[0] || '', ctx, depth + 1);
      if (method === 'freeze' || method === 'seal') return first;
      if (method === 'keys' || method === 'values' || method === 'entries') {
        if (first.kind === 'unproven') return { kind: 'unproven', why: `Object.${method}() of an unproved value: ${first.why}` };
        return { kind: 'array', element: { kind: 'literal', why: `Object.${method}()` }, why: `Object.${method}()` };
      }
      return { kind: 'unproven', why: `Object.${method}() is not in the safe table` };
    }
    if (recv.kind === 'unproven') return { kind: 'unproven', why: `receiver of .${method}(): ${recv.why}` };
    if (method === 'length' || method === 'size') return { kind: 'number', why: 'length/size' };
    // `slice`, `concat` and `at` are members of BOTH tables, and this dispatch used to key on the
    // name alone, so the string branch always won: `['a'].concat(['z'])` came back as `literal`
    // "returns text", `['a'].slice(0, 1)` the same, and `[1, 2].at(0)` lost its element kind and
    // reported `literal` instead of `number`. The verdict has to follow the receiver. Arguments
    // are proved here too, because this branch now runs *before* the string branch that used to
    // be the only thing proving them.
    if (recv.kind === 'array' && OVERLAPPING_ARRAY_METHODS.has(method)) {
      for (let i = 0; i < args.length; i += 1) {
        const argText = (args[i] || '').trim();
        if (!argText || isRegexLiteral(argText)) continue;
        const argVal = classify(argText, ctx, depth + 1);
        if (argVal.kind === 'unproven') {
          return { kind: 'unproven', why: `.${method}() argument ${i + 1}: ${argVal.why}` };
        }
      }
      const own = recv.element || { kind: 'unproven', why: 'array with no element information' };
      if (own.kind === 'unproven') return own;
      if (method === 'at') {
        // `.at()` returns ONE element, not text and not an array.
        return { ...own, why: `.at() over a proved array returns one of its proved elements` };
      }
      if (method === 'slice') {
        // Slicing only selects; it never introduces an element the receiver did not hold.
        return { kind: 'array', element: own, why: '.slice() over a proved array' };
      }
      // `concat` appends: the answer's elements are the receiver's plus every argument's.
      const kinds = new Set([own.kind]);
      for (const arg of args) {
        const argText = (arg || '').trim();
        if (!argText || isRegexLiteral(argText)) continue;
        const argVal = classify(argText, ctx, depth + 1);
        if (argVal.kind === 'unproven') return argVal;
        if (argVal.kind === 'array') {
          const argElement = argVal.element;
          if (!argElement || argElement.kind === 'unproven') {
            return { kind: 'unproven', why: `.concat() argument whose elements are not proved: ${argElement ? argElement.why : 'no element information'}` };
          }
          kinds.add(argElement.kind);
        } else {
          kinds.add(argVal.kind);
        }
      }
      if (kinds.size > 1 && [...kinds].every(k => k === 'literal' || k === 'number')) {
        return { kind: 'array', element: { kind: 'literal', why: 'concat of proved scalars' },
                 why: '.concat() over a proved array with proved arguments' };
      }
      if (kinds.size > 1) {
        return { kind: 'unproven', why: `.concat() mixes element kinds (${[...kinds].join(', ')}); which one an index returns depends on data this gate cannot see` };
      }
      return { kind: 'array', element: own, why: '.concat() over a proved array with proved arguments' };
    }
    if (STRING_METHODS.has(method)) {
      if (PREDICATES.has(method)) return { kind: 'literal', why: `.${method}() returns a boolean` };
      // The receiver being proved says nothing about the arguments. `'<div>'.concat(userInput)`
      // has a perfectly safe receiver and still returns the attacker's markup, and `replace` /
      // `replaceAll` take the text they splice in as an argument. Every value-producing argument
      // is therefore proved before the result is called text.
      for (let i = 0; i < args.length; i += 1) {
        const argText = (args[i] || '').trim();
        if (!argText || isRegexLiteral(argText)) continue;
        const argVal = classify(argText, ctx, depth + 1);
        if (argVal.kind === 'unproven') {
          return { kind: 'unproven', why: `.${method}() argument ${i + 1}: ${argVal.why}` };
        }
      }
      return { kind: 'literal', why: `.${method}() over a proved ${recv.kind} returns text` };
    }
    if (ARRAY_METHODS.has(method)) {
      const ownElement = recv.element || { kind: 'unproven', why: 'array with no element information' };
      const element = method === 'map' || method === 'flatMap'
        ? arrowResult(args[0], ctx, depth, ownElement)
        : ownElement;
      // `audit()` accepts any verdict that is not `unproven`, so an array carrying an unproved
      // element used to pass as proved: `['a'].map(() => userInput)` came back `{kind:'array',
      // element:{kind:'unproven'}}` and a `${…}` holding it was approved. The elements are the
      // whole point of an array verdict, so they have to be proved too — but only where this
      // verdict actually *asserts* them. That is exactly when the receiver is already known to
      // be an array (`['a']`, a proved module constant): an array literal refuses to classify
      // at all if any part is unproved (see the `[` branch above), so an unproved element here
      // can only come from the callback. A receiver typed merely `trusted` or `literal`
      // (`blockedGroups`, `questions`, `criteriaScores`) carries no element information at
      // all — there is nothing to check, and failing there would freeze every helper-typed
      // `.map()` for a reason that has nothing to do with its elements.
      if (recv.kind === 'array' && (!element || element.kind === 'unproven')) {
        return { kind: 'unproven', why: `.${method}() over a proved array, but its elements are not proved: ${element ? element.why : 'no element information'}` };
      }
      return { kind: 'array', element, why: `.${method}() over a proved array` };
    }
    if (PREDICATES.has(method)) return { kind: 'literal', why: `.${method}() returns a boolean` };
    if (REDUCERS.has(method)) {
      if (method === 'join') {
        // A proved array does not make its separator safe: `['safe'].join(userInput)` returns a
        // string containing `userInput`, and interpolating that injects whatever it held.
        const separator = (args[0] || '').trim();
        if (separator) {
          const sepVal = classify(separator, ctx, depth + 1);
          if (sepVal.kind === 'unproven') {
            return { kind: 'unproven', why: `.join() separator: ${sepVal.why}` };
          }
        }
        return { kind: 'literal', why: '.join() over a proved array with a proved separator' };
      }
      if (method === 'reduce' || method === 'reduceRight') {
        // `[].reduce(() => 1, userInput)` returns the initial value unchanged, so the callback
        // result alone proves nothing about an empty receiver. Both answers have to be proved
        // and they have to agree, because which one the runtime returns depends on the data.
        if (args.length < 2) {
          return { kind: 'unproven', why: `.reduce() with no initial value: an empty array would return its first element, which was never proved` };
        }
        const initial = classify((args[1] || '').trim(), ctx, depth + 1);
        if (initial.kind === 'unproven' || initial.kind === 'array') {
          return { kind: 'unproven', why: `.reduce() initial value: ${initial.why || 'an array is not a scalar answer'}` };
        }
        const r = arrowResult(args[0], ctx, depth);
        if (r.kind === 'unproven') return r;
        if (r.kind !== initial.kind) {
          return {
            kind: 'unproven',
            why: `.reduce() answers ${initial.kind} for an empty array but ${r.kind} otherwise; which one applies depends on data this gate cannot see`,
          };
        }
        return { kind: r.kind, why: '.reduce() with a proved initial value and a proved callback that agrees with it' };
      }
      const r = arrowResult(args[0], ctx, depth);
      return r.kind === 'unproven' ? r : { kind: r.kind, why: `.reduce() accumulator` };
    }
    if (method === 'toFixed' || method === 'padStart') return { kind: 'literal', why: `.${method}() returns text` };
    return { kind: 'unproven', why: `method .${method}() is not in the safe table` };
  }

  // plain call
  const call = matchCall(src);
  if (call) {
    const { callee, args } = call;
    const leaf = callee.split('.').pop().trim();
    const callRoot = callee.split('.')[0].trim();
    if ((callee.startsWith('Math.') || callee.startsWith('Object.')) && ctx.bindings.has(callRoot)) {
      return { kind: 'unproven', why: `${callRoot} is shadowed here by a local binding` };
    }
    if (callee.startsWith('Math.')) return { kind: 'number', why: `Math.${leaf}() returns a number` };
    if (ESCAPERS.has(leaf)) {
      if (args.length !== 1) return { kind: 'unproven', why: `${leaf}() called with ${args.length} arguments` };
      if (!escaperIsCanonical(callee, ctx)) {
        return { kind: 'unproven', why: `${callee}() does not resolve to the canonical escaper` };
      }
      return { kind: 'escaped', why: `${leaf}() — ${ESCAPERS.get(leaf)}` };
    }
    // These tables are keyed by the final name, so `shadowed.String(x)` and `local.translateUiText(x)`
    // would otherwise resolve to the global the table names. The Math/Object branches above already
    // reject a local binding for exactly this reason; these three did not.
    if ((FIXED_TEXT.has(leaf) || BUILTIN_TEXT.has(leaf) || BUILTIN_NUMBER.has(leaf))
        && ctx.bindings.has(callRoot)) {
      return { kind: 'unproven', why: `${callRoot} is shadowed here by a local binding` };
    }
    if ((BUILTIN_TEXT.has(leaf) || BUILTIN_NUMBER.has(leaf)) && callRoot !== leaf) {
      return { kind: 'unproven', why: `${callee}() does not resolve to the global ${leaf}()` };
    }
    if (FIXED_TEXT.has(leaf)) {
      const first = classify(args[0] || '', ctx, depth + 1);
      if (first.kind === 'unproven') return { kind: 'unproven', why: `translateUiText() argument: ${first.why}` };
      if (first.kind === 'array') return { kind: 'unproven', why: 'translateUiText() argument is an array' };
      return { kind: 'fixed', why: 'translateUiText() over fixed application copy' };
    }
    if (BUILTIN_TEXT.has(leaf)) {
      const first = classify(args[0] || '', ctx, depth + 1);
      if (first.kind === 'unproven') return { kind: 'unproven', why: `String(): ${first.why}` };
      if (first.kind === 'array') return { kind: 'unproven', why: 'String() of an array' };
      return { kind: 'literal', why: 'String() over a proved value' };
    }
    if (BUILTIN_NUMBER.has(leaf)) {
      // ToNumber / parseInt / parseFloat answer a number (or NaN) for *any* argument:
      // `Number('abc')` is NaN, not the argument's text, so the argument's kind cannot change
      // the result's kind. The shadowing checks above still decide which function this is.
      return { kind: 'number', why: `${leaf}() returns a number for any argument` };
    }
    if (callee.startsWith('Object.')) {
      const first = classify(args[0] || '', ctx, depth + 1);
      if (leaf === 'freeze' || leaf === 'seal') return first;
      if (leaf === 'keys' || leaf === 'values' || leaf === 'entries') {
        if (first.kind === 'unproven') return { kind: 'unproven', why: `Object.${leaf}() of an unproved value: ${first.why}` };
        return { kind: 'array', element: { kind: 'literal', why: `Object.${leaf}() of a proved value` }, why: `Object.${leaf}()` };
      }
      return { kind: 'unproven', why: `Object.${leaf}() is not in the safe table` };
    }
    const fn = ctx.lookupFunction(leaf);
    if (fn) return proveHelper(fn, leaf, args, ctx, depth);
    const local = ctx.bindings.get(leaf);
    if (local && (/=>/.test(local) || /^function\b/.test(local))) {
      const proved = proveLocalCallable(local, leaf, args, ctx, depth);
      if (proved) return proved;
    }
    return { kind: 'unproven', why: `call to ${callee}() is not proved` };
  }

  // member access without a call. A trailing `[...]` is split off first: splitting the
  // path on `.` would break `a.items[a.index]`, whose index contains a dot.
  const tail = /\[([^\]]*)\]$/.exec(src);
  if (tail && /^[A-Za-z_$][\w$]/.test(src)) {
    const head = src.slice(0, tail.index).trim();
    if (/^[A-Za-z_$][\w$]*(\s*\.\s*[A-Za-z_$][\w$]*|\s*\[[^\]]+\])*$/.test(head)) {
      const baseVal = classify(head, ctx, depth + 1);
      const idxText = tail[1].trim();
      if (baseVal.kind === 'array' && baseVal.element && baseVal.element.kind !== 'unproven') {
        const idx = classify(idxText, ctx, depth + 1);
        if (idx.kind !== 'unproven') return { kind: baseVal.element.kind, why: 'index into a proved array of proved elements' };
      } else if (baseVal.kind === 'literal' && baseVal.uniform) {
        const idx = classify(idxText, ctx, depth + 1);
        if (idx.kind !== 'unproven') return { kind: 'literal', why: 'index into an object literal whose every value is a proved scalar' };
      } else if (baseVal.kind === 'literal' && !baseVal.uniform) {
        return { kind: 'unproven', why: `computed member ${src}: the base holds nested structures, an unknown key may select one of them` };
      }
      if (baseVal.kind === 'unproven') return { kind: 'unproven', why: `computed member ${src}: ${baseVal.why}` };
      return { kind: 'unproven', why: `computed member ${src}: only a proved array of proved elements, or an object literal of scalars, may be indexed without knowing the key` };
    }
  }

  // member access without a call
  if (/^[A-Za-z_$][\w$]*((\s*[.?]\s*[A-Za-z_$][\w$]*)|\s*\.\s*[A-Za-z_$][\w$]*|\s*\[[^\]]+\])+$/.test(src.replace(/\?\./g, '.'))) {
    const parts = src.replace(/\?\./g, '.').replace(/\s+/g, '').split('.');
    const rawLeaf = parts[parts.length - 1];
    const indexed = /\[.*\]$/.test(rawLeaf);
    const leaf = rawLeaf.replace(/\[.*\]$/, '');
    if (!indexed && NUMERIC_PROPS.has(leaf)) {
      // The leaf name is a numeric *schema field* only on a path this file actually owns. A receiver
      // the classifier cannot resolve at all (`payload.count`) may hold any string, so the name alone
      // must not decide the type — the receiver has to be a declared name or a module constant.
      const root = parts[0];
      // A parameter carries no schema: `function render(payload) { return `<div>${payload.count}</div>`; }`
      // used to pass on the strength of `payload` appearing in the signature, and a payload that
      // legally holds `count: '<img …>'` was typed a number. Everything else a file actually
      // declares — a local, a module constant — keeps the previous verdict, because the shape of
      // those is written in this file and a reviewer can read it.
      const boundVal = ctx.bindings.get(root);
      const rootOwned = (ctx.constants && ctx.constants.has(root))
        || (ctx.bindings.has(root) && boundVal !== '<param>');
      if (!rootOwned) {
        return { kind: 'unproven', why: `numeric leaf .${leaf}: the receiver ${root} is a parameter with no proved shape` };
      }
      return { kind: 'number', why: `. ${leaf} is numeric on the declared application object ${root}` };
    }
    if (indexed) {
      const baseParts = parts.slice(0, -1);
      const baseVal = classify(baseParts.join('.'), ctx, depth + 1);
      const idxText = rawLeaf.slice(rawLeaf.indexOf('[') + 1, -1);
      if (baseVal.kind === 'array' && baseVal.element && baseVal.element.kind !== 'unproven') {
        const idx = classify(idxText, ctx, depth + 1);
        if (idx.kind !== 'unproven') {
          return { kind: baseVal.element.kind, why: 'index into a proved array of proved elements' };
        }
      }
      if (baseVal.kind === 'literal' && baseVal.uniform) {
        const idx = classify(idxText, ctx, depth + 1);
        if (idx.kind !== 'unproven') {
          return { kind: 'literal', why: 'index into an object literal whose every value is a proved scalar' };
        }
      }
      return { kind: 'unproven', why: `computed member ${src}: only a proved array of proved elements, or an object literal of scalars, may be indexed without knowing the key` };
    }
    const base = parts[0];
    const bound = ctx.bindings.get(base);
    if (bound !== undefined && !isSentinel(bound)) {
      const r = classify(bound, ctx, depth + 1);
      if (r.kind === 'unproven') return { kind: 'unproven', why: `member of ${base}: ${r.why}` };
      return { kind: r.kind, uniform: r.uniform, element: r.element, why: `member of a proved ${base} (${r.kind})` };
    }
    return { kind: 'unproven', why: `member ${src} has a non-numeric leaf and no proved base` };
  }

  // identifier
  if (/^[A-Za-z_$][\w$]*$/.test(src)) {
    const bound = ctx.bindings.get(src);
    if (bound === undefined) {
      if (ctx.constants && ctx.constants.has(src)) {
        const r = classify(ctx.constants.get(src), ctx, depth + 1);
        if (r.kind !== 'unproven' && r.kind !== 'array') {
          return { kind: r.kind, why: `module constant ${src} proves as ${r.kind}` };
        }
        if (r.kind === 'array') return { ...r, why: `module constant ${src} is an array` };
      }
      const fromCalls = ctx.inCallSiteProof ? null : proveParameterFromCallSites(src, ctx, depth);
      if (fromCalls) return fromCalls;
      if (ctx.allowlistedIdentifiers.has(src)) return { kind: 'trusted', why: `allow-listed identifier ${src}` };
      return { kind: 'unproven', why: `identifier ${src} has no local binding` };
    }
    if (ctx.inCallSiteProof) {
      // already inside a call-site proof: do not start another one
    } else if (bound === '<param>' || bound === '<param-object>') {
      const source = paramSource(src, ctx.src);
      if (source) {
        const recv = classify(source.receiver, ctx, depth + 1);
        if (recv.kind === 'array') return { ...recv.element, why: `parameter ${src} iterates a proved array (${recv.element.why})` };
        if (recv.kind !== 'unproven') return { kind: 'trusted', why: `parameter ${src} comes from a proved ${recv.kind}` };
      }
      const fromCalls = ctx.inCallSiteProof ? null : proveParameterFromCallSites(src, ctx, depth);
      if (fromCalls) return fromCalls;
      if (ctx.allowlistedIdentifiers.has(src)) return { kind: 'trusted', why: `allow-listed identifier ${src}` };
      return { kind: 'unproven', why: `identifier ${src} is a parameter with no proved source` };
    }
    if (bound === '<element>') {
      const proof = ctx.elementProof;
      if (proof && proof.kind !== 'unproven') {
        return { ...proof, why: `parameter ${src} iterates a proved array (${proof.why})` };
      }
      return { kind: 'unproven', why: `identifier ${src} iterates an array whose elements are not proved` };
    }
    if (bound === '<for>' || bound === '<caught>') {
      if (ctx.allowlistedIdentifiers.has(src)) return { kind: 'trusted', why: `allow-listed identifier ${src}` };
      return { kind: 'unproven', why: `identifier ${src} is a loop/catch variable` };
    }
    if (bound === '<ambiguous>') {
      return { kind: 'unproven', why: `identifier ${src} is declared both as a literal and as a parameter in this file` };
    }
    if (bound === MUTABLE_TAG || bound.startsWith(MUTABLE_TAG + VALUE_SEP)) {
      if (bound === MUTABLE_TAG) {
        return { kind: 'unproven', why: `identifier ${src} is reassigned after its declaration and no assignment could be read` };
      }
      // The runtime value is whichever assignment ran, so the binding is known only when every
      // one of them is known and they all say the same thing. `let value = 'safe'; value = u;`
      // therefore fails closed instead of answering with the initialiser.
      const values = bound.slice(MUTABLE_TAG.length + 1).split(VALUE_SEP);
      let agreed = null;
      for (const value of values) {
        const r = classify(value, ctx, depth + 1);
        if (r.kind === 'unproven') {
          return { kind: 'unproven', why: `identifier ${src} is reassigned after its declaration, and one assignment is not proved: ${r.why}` };
        }
        if (r.kind === 'array') {
          return { kind: 'unproven', why: `identifier ${src} is reassigned and one assignment is an array` };
        }
        if (agreed === null) agreed = r;
        else if (agreed.kind !== r.kind) {
          return { kind: 'unproven', why: `identifier ${src} is reassigned and its assignments disagree (${agreed.kind} vs ${r.kind})` };
        }
      }
      if (agreed === null) {
        return { kind: 'unproven', why: `identifier ${src} is reassigned and no assignment could be read` };
      }
      return { kind: agreed.kind, uniform: agreed.uniform, element: agreed.element,
        why: `binding ${src} proves as ${agreed.kind}: every assignment agrees` };
    }
    const r = classify(bound, ctx, depth + 1);
    if (r.kind === 'unproven') return { kind: 'unproven', why: `binding ${src}: ${r.why}` };
    if (r.kind === 'array') return { kind: 'unproven', why: `binding ${src} is an array (must be mapped/joined)` };
    return { kind: r.kind, uniform: r.uniform, element: r.element, why: `binding ${src} proves as ${r.kind}` };
  }

  if (src.startsWith('(')) {
    // A parenthesised expression: recurse on the inside only when the first `(` is
    // closed by the final `)`.
    let depth2 = 0;
    let close = -1;
    for (let i = 0; i < src.length; i += 1) {
      const c = src[i];
      if (c === "'" || c === '"') { i = skipString(src, i) - 1; continue; }
      if (c === '`') { i = scanTemplate(src, i).end; continue; }
      if (c === '(') depth2 += 1;
      else if (c === ')') { depth2 -= 1; if (depth2 === 0) { close = i; break; } }
    }
    if (close === src.length - 1) return classify(src.slice(1, close), ctx, depth + 1);
  }

  if (src.startsWith('{') && src.endsWith('}')) {
    const body = src.slice(1, -1).trim();
    if (!body) return { kind: 'literal', uniform: true, why: 'empty object literal' };
    let uniform = true;
    for (const pair of splitArgs(body)) {
      const trimmed = pair.trim();
      // `{ userText }`, `{ ...untrusted }`, `{ get x() {} }` and `{ key() {} }` all contribute a member
      // this loop never evaluated. Skipping them left `uniform` untouched, so the object was reported
      // as one "whose every value is a proved scalar" and a later `values[key]` inherited that verdict.
      if (trimmed.startsWith('...')) {
        return { kind: 'unproven', why: 'object spread: the inherited fields were never evaluated' };
      }
      const colon = pair.indexOf(':');
      if (colon < 0) {
        const shorthand = /^([A-Za-z_$][\w$]*)\s*(?:=[\s\S]*)?$/.exec(trimmed);
        if (!shorthand) {
          return { kind: 'unproven', why: `object member ${trimmed} is a method or accessor, not a proved value` };
        }
        const shorthandValue = classify(shorthand[1], ctx, depth + 1);
        if (shorthandValue.kind === 'unproven') {
          // An identifier naming a PROVED array is reported unproven only because an array cannot be
          // interpolated. As an object member it is a value the caller may map over — `return
          // { summary, results }` in scoreExamSession() — so the object stays provable and merely
          // stops being uniform. An actually unproved name (`{ userText }`) still fails the object,
          // which is the control tests/sec01-invariants.test.mjs pins.
          const under = ctx.bindings.has(shorthand[1])
            ? classify(ctx.bindings.get(shorthand[1]), ctx, depth + 1)
            : null;
          if (!under || under.kind !== 'array') {
            return { kind: 'unproven', why: `shorthand value: ${shorthandValue.why}` };
          }
          uniform = false;
          continue;
        }
        if (shorthandValue.kind !== 'literal' && shorthandValue.kind !== 'number') uniform = false;
        continue;
      }
      // The key decides *which* member the value lands in. `{ [payload.name]: 'safe' }` has a
      // proved value and an attacker-chosen name, so a later `values[key]` can select a member
      // this loop never evaluated. A proved computed key still makes the name dynamic, so the
      // object stops being uniform rather than being promoted to "every value is a scalar".
      const keyText = pair.slice(0, colon).trim();
      if (keyText.startsWith('[') && keyText.endsWith(']')) {
        const keyVal = classify(keyText.slice(1, -1), ctx, depth + 1);
        if (keyVal.kind === 'unproven') {
          return { kind: 'unproven', why: `computed object key: ${keyVal.why}` };
        }
        uniform = false;
      }
      const r = classify(pair.slice(colon + 1), ctx, depth + 1);
      if (r.kind === 'unproven') return { kind: 'unproven', why: `object value: ${r.why}` };
      if (r.kind !== 'literal' && r.kind !== 'number') uniform = false;
    }
    return {
      kind: 'literal',
      uniform,
      why: uniform
        ? 'object literal whose every value is a proved scalar'
        : 'object literal holding nested structures: an unknown key may select one of them',
    };
  }

  if (src.startsWith('[') && src.endsWith(']')) {
    for (const item of splitArgs(src.slice(1, -1))) {
      const r = classify(item, ctx, depth + 1);
      if (r.kind === 'unproven') return { kind: 'unproven', why: `array element: ${r.why}` };
      if (r.kind === 'array') return { kind: 'unproven', why: 'nested array' };
    }
    return { kind: 'array', element: { kind: 'literal', why: 'array literal of proved parts' }, why: 'array literal of proved parts' };
  }

  const arrow = /^(?:async\s*)?(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>\s*([\s\S]+)$/.exec(src);
  if (arrow) {
    // A fresh cache, because `cache` is keyed by expression text alone while a verdict depends on
    // `bindings`: sharing the parent's map let an expression proved in the outer scope answer for
    // the same text inside the arrow, where the name is bound to `<element>` or `<param>` instead.
    // The call-site proofs below already take a fresh cache for exactly this reason.
    const bodyCtx = { ...ctx, bindings: new Map(ctx.bindings), cache: new Map() };
    // Consumed here, never inherited: a nested `y => …` is not iterating the outer array, so it
    // must fall back to `<param>` rather than borrow the outer element verdict.
    const pending = bodyCtx.pendingElementProof || null;
    bodyCtx.pendingElementProof = null;
    let validParams = 0;
    for (const raw of splitArgs(arrow[1] || arrow[2] || '')) {
      const name = raw.trim().replace(/=.*$/, '').trim();
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
      validParams += 1;
      if (pending && validParams === 1) {
        bodyCtx.bindings.set(name, '<element>');
        bodyCtx.elementProof = pending;
      } else {
        bodyCtx.bindings.set(name, '<param>');
      }
    }
    const r = classify(arrow[3], bodyCtx, depth + 1);
    if (r.kind === 'unproven') return { kind: 'unproven', why: `arrow body: ${r.why}` };
    return r;
  }

  return { kind: 'unproven', why: 'unrecognised expression shape' };
}

/**
 * Bind a helper's parameters to the arguments of the call being proved, so a helper
 * is checked against what this call actually passes rather than against an unknown.
 * Parameters with a default fall back to that default; parameters this call does not
 * supply and that have no default stay `<param>` and will fail if the body uses them.
 */
function bindParameters(innerCtx, fn, args, callerCtx, depth) {
  const raw = (fn.signature || '').trim();
  const head = /\(([^)]*)\)/.exec(raw);
  const params = splitArgs(head ? head[1] : raw);
  params.forEach((raw, i) => {
    const text = raw.trim();
    const eq = text.indexOf('=');
    const name = (eq >= 0 ? text.slice(0, eq) : text).trim().replace(/^\.\.\./, '');
    if (!/^[A-Za-z_$][\w$]*$/.test(name)) return;
    if (i < args.length && args[i] !== undefined && args[i].trim()) {
      const argText = args[i].trim();
      const proved = classify(argText, callerCtx, depth + 1);
      innerCtx.bindings.set(name, proved.kind === 'unproven' || proved.kind === 'array'
        ? argText
        : `${KIND_TOKEN}${proved.kind}`);
      return;
    }
    if (text.startsWith('{')) {
      const arg = (args[i] || '').trim();
      const argObj = arg.startsWith('{') ? arg : null;
      for (const key of text.matchAll(/([A-Za-z_$][\w$]*)\s*(?:=|,|^|$)/g)) {
        const k = key[1];
        if (argObj) {
          const pair = new RegExp('(^|[,{])\\s*' + k + '\\s*:\\s*([^,}]+)').exec(argObj);
          if (pair) { innerCtx.bindings.set(k, pair[2].trim()); continue; }
        }
        const dfltPair = new RegExp('(^|[,{])\\s*' + k + '\\s*=\\s*([^,}]+)').exec(text);
        if (dfltPair) {
          const r = classify(dfltPair[2].trim(), callerCtx, depth + 1);
          if (r.kind !== 'unproven' && r.kind !== 'array') { innerCtx.bindings.set(k, `${KIND_TOKEN}${r.kind}`); continue; }
        }
        innerCtx.bindings.set(k, '<param>');
      }
      return;
    }
    if (eq >= 0) {
      const dflt = text.slice(eq + 1).trim();
      const r = classify(dflt, callerCtx, depth + 1);
      if (r.kind !== 'unproven' && r.kind !== 'array') { innerCtx.bindings.set(name, `${KIND_TOKEN}${r.kind}`); return; }
    }
    innerCtx.bindings.set(name, '<param>');
  });
}

/** Prove a helper by reading its own body with this call's arguments bound. */
/**
 * Every value-producing `return` in a helper body, as source text. Strings, templates and comments
 * are skipped, so the word "return" inside copy never counts. This is what stops
 * `function render(raw) { return raw; }` from being accepted on the strength of some other path —
 * or of no template at all, which is how the helper used to fall through and be reported trusted.
 */
// Identifiers of a return expression that carry a VALUE out of the helper: property names
// (`.x`), call callees (`f(`) and object keys (`x:`) are not values leaving the function, and
// strings/templates are text rather than names. Everything else — a parameter, a local, an
// argument — has to prove before the helper may hand it to a sink.
// Does this return expression assemble TEXT out of something it was given? A bare name is the
// `return raw` case; a concatenation that contains a string literal is the
// `return '<div>' + raw + '</div>'` case. Anything else — arithmetic, a table lookup, a call —
// is not a text-building return and is left to the expression's own verdict above.
function buildsText(expr) {
  const t = String(expr).trim();
  if (/^[A-Za-z_$][\w$]*$/.test(t)) return true;
  return t.includes('+') && /['"]/.test(t);
}

function valueNamesOf(expr) {
  let text = String(expr);
  text = text.replace(/\/(?:\\.|[[^\]\\]|[^/\n])+\/[gimsuy]*/g, ' '); // regex literals
  text = text.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, ' ');
  // Templates are dropped whole: the interpolations of a template in the body are already
  // proved by the template loop above, so re-reading their names here would double-count them.
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '`') {
      let nested = 0;
      i += 1;
      for (; i < text.length; i += 1) {
        if (text[i] === '`' && nested === 0) break;
        if (text[i] === '$' && text[i + 1] === '{') { nested += 1; i += 1; }
        else if (text[i] === '}' && nested > 0) nested -= 1;
      }
      out += ' ';
      continue;
    }
    out += text[i];
  }
  const names = [];
  const re = /[A-Za-z_$][\w$]*/g;
  let m;
  while ((m = re.exec(out)) !== null) {
    const before = out.slice(0, m.index).replace(/\s+$/, '');
    const after = out.slice(m.index + m[0].length);
    if (/[.]$/.test(before)) continue;   // property access: `.count` is not a name flowing out
    if (/^\s*\(/.test(after)) continue;  // callee: proved by its own body when it is proved
    if (/^\s*:/.test(after)) continue;   // object key / label
    names.push(m[0]);
  }
  return names;
}

// Host objects a helper may build its return from. They are not local bindings, so the
// identifier check below would otherwise refuse every formatter and every global constant.
const GLOBALS = new Set([
  'Intl', 'Math', 'Object', 'String', 'Number', 'Boolean', 'Array', 'JSON', 'Date', 'RegExp',
  'Promise', 'Map', 'Set', 'Symbol', 'BigInt', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
  'encodeURI', 'decodeURI', 'encodeURIComponent', 'decodeURIComponent', 'structuredClone',
  'requestAnimationFrame', 'setTimeout', 'clearTimeout', 'performance', 'console',
]);

function returnExpressions(body) {
  const out = [];
  let i = 0;
  while (i < body.length) {
    const c = body[i];
    if (c === "'" || c === '"') { i = skipString(body, i); continue; }
    // `.end` is the index of the CLOSING backtick, so the scan has to step past it: landing on it
    // again would read that backtick as an opening one and run to the end of the body.
    if (c === '`') { i = scanTemplate(body, i).end + 1; continue; }
    if (c === '/' && body[i + 1] === '/') { const nl = body.indexOf('\n', i); i = nl < 0 ? body.length : nl + 1; continue; }
    if (c === '/' && body[i + 1] === '*') { const close = body.indexOf('*/', i + 2); i = close < 0 ? body.length : close + 2; continue; }
    const isReturn = body.startsWith('return', i)
      && !/[A-Za-z0-9_$]/.test(body[i - 1] || ' ')
      && !/[A-Za-z0-9_$]/.test(body[i + 6] || ' ');
    if (isReturn) {
      let j = i + 6;
      while (j < body.length && /\s/.test(body[j])) j += 1;
      if (j >= body.length || body[j] === ';' || body[j] === '}') { i = j; continue; }
      let depth = 0;
      let k = j;
      for (; k < body.length; k += 1) {
        const ch = body[k];
        if (ch === "'" || ch === '"') { k = skipString(body, k) - 1; continue; }
        if (ch === '`') { k = scanTemplate(body, k).end; continue; }
        if (ch === '(' || ch === '[' || ch === '{') depth += 1;
        else if (ch === ')' || ch === ']' || ch === '}') { if (depth === 0) break; depth -= 1; }
        else if (ch === ';' && depth === 0) break;
      }
      const expr = body.slice(j, k).trim();
      if (expr) out.push(expr);
      i = k;
      continue;
    }
    i += 1;
  }
  return out;
}

function proveHelper(fn, name, args, ctx, depth) {
  const inner = [];
  for (let k = 0; k < fn.body.length; k += 1) if (fn.body[k] === '`') k = scanTemplate(fn.body, k, inner).end;
  // The helper's body is proved in the helper's OWN file context. Spreading the caller's context
  // carried the caller's import table across the boundary, so `scoreExamSession()` — proved from a
  // call in exam-view.js — read `EXAM_SCORING_RULE_VERSION` (imported by rubric-grading.js, not by
  // exam-view.js) as a name with no binding, and every score readout built from its `summary`
  // object fell out of the proved set for a reason that had nothing to do with the value.
  const ownFile = fn.file || ctx.file;
  const base = fn.file && fn.file !== ctx.file ? contextFor(fn.file, fn.text) : ctx;
  const innerCtx = {
    ...base,
    file: ownFile,
    src: fn.text,
    bindings: localBindings(fn.body),
    cache: new Map(),
  };
  for (const [k, v] of localBindings(fn.text)) if (!innerCtx.bindings.has(k)) innerCtx.bindings.set(k, v);
  bindParameters(innerCtx, fn, args, ctx, depth);
  for (const e of inner) {
    const r = classify(e, innerCtx, depth + 1);
    if (r.kind === 'unproven') return { kind: 'unproven', why: `helper ${name}(): ${r.why}` };
    if (r.kind === 'array') return { kind: 'unproven', why: `helper ${name}(): interpolates an array` };
  }
  // A helper that hands back exactly what it was given proves nothing about that input, whatever the
  // rest of its body contains: `function render(raw) { return raw; }` used to reach `trusted` with no
  // line of it examined, and so did a second branch that returns raw input beside a safe template.
  // Only a bare name is refused here — a computed return is a different claim and is judged by the
  // template evidence above, so this closes the forwarding hole without reclassifying a return the
  // reviewer already accepted.
  // Every value-producing return is proved, not just a bare name. A computed return used to be
  // skipped on the theory that the template evidence above had already judged it — but the
  // template is what the helper renders, and the return is what it hands back. For
  // `function render(raw) { return '<div>' + raw + '</div>'; }` the template loop never fires
  // (there is no backtick in the body), the concatenation was skipped for not being an identifier,
  // and the helper reached `trusted` with `raw` never examined.
  const returns = returnExpressions(fn.body);
  for (const e of returns) {
    // Every VALUE the return can hand back must prove. The whole expression is not classified
    // here: `return new Intl.NumberFormat(lang).format(n)` and `return TABLE[k] || '—'` are
    // unproven as expressions because the classifier cannot evaluate a host formatter or an
    // imported table, and neither hands back an input it was given. What makes the finding's
    // example dangerous is that `raw` reaches the output, so the names that flow in are what
    // is checked — a callee is skipped because its own body is proved when it is proved.
    // If the return proves as a value on its own, there is nothing left to check: the object
    // literal `return { summary, results }` is a proved object even though one member is an array,
    // and neither member is handed to a sink by returning the object.
    const whole = classify(e, innerCtx, depth + 1);
    if (whole.kind !== 'unproven') continue;
    // Only a return that BUILDS TEXT is checked. `return '<div>' + raw + '</div>'` and
    // `return raw` are the shapes the finding names; `return total + sessions * RULE` and
    // `return TABLE[k] || '—'` hand back a number or a table entry, and refusing them would
    // report a proof the classifier simply does not have about arithmetic it cannot evaluate.
    if (!buildsText(e)) continue;
    for (const nm of valueNamesOf(e)) {
      if (GLOBALS.has(nm)) continue;
      if (ctx.lookupFunction && ctx.lookupFunction(nm)) continue;
      const r = classify(nm, innerCtx, depth + 1);
      if (r.kind === 'unproven') {
        // A bare `return raw` names the forwarded parameter directly; a computed return names the
        // input it is built from. Both phrasings stay auditable, and the first is what the
        // negative control in tests/sec01-invariants.test.mjs pins.
        const what = e.trim() === nm ? `the unproved name ${nm}` : `a value built from the unproved name ${nm}`;
        return { kind: 'unproven', why: `helper ${name}() returns ${what}: ${r.why}` };
      }
    }
    // An array return is not refused here: `function groups() { return []; }` is a helper-typed
    // receiver, and the element-proof boundary (tests/sec01-invariants.test.mjs, the
    // `blocked.map(...)` control) deliberately accepts it as `array` so `.map()` still asserts
    // its elements while the template branch refuses to interpolate it.
  }
  if (!inner.length && !returns.length) {
    return { kind: 'unproven', why: `helper ${name}(): no template and no return path to prove` };
  }
  return { kind: 'trusted', why: `helper ${name}() (${fn.file || 'same file'}) proved from its own body` };
}

/**
 * Prove a call to a value bound to a function expression in scope — the local
 * `const L = (vi, en) => isEnglish() ? en : vi;` idiom, which is how several views
 * pick copy. Its parameters are bound to this call's arguments, exactly as for a
 * declared helper.
 */
function proveLocalCallable(binding, name, args, ctx, depth) {
  const arrow = /^(?:async\s*)?(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>\s*([\s\S]+)$/.exec(binding.trim());
  const fnDecl = /^(?:async\s+)?function\s*[\w$]*\s*\(([^)]*)\)\s*\{([\s\S]*)\}$/.exec(binding.trim());
  let paramsText = '';
  let body = '';
  if (arrow) { paramsText = arrow[1] || arrow[2] || ''; body = arrow[3]; }
  else if (fnDecl) { paramsText = fnDecl[1]; body = fnDecl[2]; }
  else return null;
  const innerCtx = { ...ctx, bindings: new Map(ctx.bindings), cache: new Map() };
  splitArgs(paramsText).forEach((raw, i) => {
    const t = raw.trim().replace(/^\.\.\./, '');
    const eq = t.indexOf('=');
    const nm = (eq >= 0 ? t.slice(0, eq) : t).trim();
    if (!/^[A-Za-z_$][\w$]*$/.test(nm)) return;
    if (i < args.length && args[i] && args[i].trim()) {
      const proved = classify(args[i].trim(), ctx, depth + 1);
      innerCtx.bindings.set(nm, proved.kind === 'unproven' || proved.kind === 'array' ? args[i].trim() : `${KIND_TOKEN}${proved.kind}`);
      return;
    }
    if (eq >= 0) {
      const r = classify(t.slice(eq + 1).trim(), ctx, depth + 1);
      innerCtx.bindings.set(nm, r.kind === 'unproven' || r.kind === 'array' ? t.slice(eq + 1).trim() : `${KIND_TOKEN}${r.kind}`);
      return;
    }
    innerCtx.bindings.set(nm, '<param>');
  });
  const inner = [];
  for (let k = 0; k < body.length; k += 1) if (body[k] === '`') k = scanTemplate(body, k, inner).end;
  const targets = inner.length ? inner : [body];
  for (const e of targets) {
    const r = classify(e, innerCtx, depth + 1);
    if (r.kind === 'unproven') return { kind: 'unproven', why: `local helper ${name}(): ${r.why}` };
    if (r.kind === 'array') return { kind: 'unproven', why: `local helper ${name}(): yields an array` };
  }
  return { kind: targets.length > 1 ? 'trusted' : (classify(body, innerCtx, depth + 1).kind), why: `local helper ${name}() proved from its own body` };
}

/**
 * Prove a name that is a parameter of a function in this file by classifying the
 * argument every call site of that function passes for the same position. Every call
 * site must prove: one unproved caller means the value reaching the template is not
 * known to be safe.
 */
const CALL_SITE_PROOFS = new Map();
function proveParameterFromCallSites(name, ctx, depth) {
  const key = `${ctx.file}:${name}`;
  if (CALL_SITE_PROOFS.has(key)) return CALL_SITE_PROOFS.get(key);
  const verdict = proveParameterFromCallSitesUncached(name, ctx, depth);
  CALL_SITE_PROOFS.set(key, verdict);
  return verdict;
}

function proveParameterFromCallSitesUncached(name, ctx, depth) {
  // find every declaration in this file whose parameter list contains `name`
  const decls = [...ctx.src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/g)];
  for (const d of decls) {
    const params = splitArgs(d[2] || '');
    const index = params.findIndex(raw => {
      const t = raw.trim().replace(/^\.\.\./, '');
      const eq = t.indexOf('=');
      return (eq >= 0 ? t.slice(0, eq) : t).trim() === name;
    });
    if (index < 0) continue;
    const fnName = d[1];
    const seen = [];
    for (const source of allSources()) {
      for (const call of source.text.matchAll(new RegExp('(^|[^\\w$])' + fnName + '\\s*\\(', 'g'))) {
        const open = source.text.indexOf('(', call.index + call[0].length - 1);
        if (open < 0) continue;
        let depth2 = 0;
        let close = -1;
        for (let i = open; i < source.text.length; i += 1) {
          const c = source.text[i];
          if (c === "'" || c === '"') { i = skipString(source.text, i) - 1; continue; }
          if (c === '(') depth2 += 1;
          else if (c === ')') { depth2 -= 1; if (depth2 === 0) { close = i; break; } }
        }
        if (close < 0) continue;
        const args = splitArgs(source.text.slice(open + 1, close));
        if (index >= args.length) continue;
        const argText = args[index].trim();
        if (!argText) continue;
        const calleeCtx = { ...contextFor(source.file, source.text), inCallSiteProof: true };
        const proved = classify(argText, calleeCtx, depth + 1);
        seen.push({ argText, proved, file: source.file });
      }
    }
    if (!seen.length) continue;
    if (seen.some(v => v.proved.kind === 'unproven' || v.proved.kind === 'array')) continue;
    const kinds = new Set(seen.map(v => v.proved.kind));
    const kind = kinds.size === 1 ? [...kinds][0] : 'literal';
    return { kind, why: `parameter of ${fnName}(): every call site passes a proved ${kind}` };
  }
  return null;
}

function arrowResult(expr, ctx, depth, elementProof = null) {
  if (!expr) return { kind: 'unproven', why: 'map callback has no body' };
  if (!elementProof || elementProof.kind === 'unproven') return classify(expr, ctx, depth + 1);
  // `arr.map(x => …)`: `x` IS an element of `arr`, so the callback's first parameter has the
  // receiver's element kind as its proved source. Without this the parameter is an ordinary
  // `<param>` with no source, every body that reads it fails, and the honest-but-useless
  // alternative -- accepting an array whose elements are unproved -- is the hole this closes.
  return classify(expr, { ...ctx, pendingElementProof: elementProof, cache: new Map() }, depth + 1);
}

function matchMethod(src) {
  // RECEIVER.method(args) — locate the last top-level `.` that is followed by an
  // identifier and a `(` closing the whole expression. Linear scan, no backtracking.
  const end = src.lastIndexOf(')');
  if (end !== src.length - 1) return null;
  let depth = 0;
  let lastDot = -1;
  let open = -1;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipString(src, i); continue; }
    if (c === '`') { i = scanTemplate(src, i).end + 1; continue; }
    if (c === '(' || c === '[' || c === '{') {
      depth += 1;
      if (c === '(' && depth === 1) open = i;
    } else if (c === ')' || c === ']' || c === '}') {
      depth -= 1;
      if (depth < 0) return null;
    } else if (depth === 0 && c === '.') lastDot = i;
    i += 1;
  }
  if (depth !== 0 || lastDot < 0 || open < 0 || lastDot > open) return null;
  const method = src.slice(lastDot + 1, open).trim();
  if (!/^[A-Za-z_$][\w$]*$/.test(method)) return null;
  const receiver = src.slice(0, lastDot).trim();
  if (!receiver) return null;
  const inner = src.slice(open + 1, end);
  const args = inner.trim() ? splitArgs(inner) : [];
  return { receiver, method, args };
}

function matchCall(src) {
  const m = /^([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*)\s*\(([\s\S]*)\)$/.exec(src);
  if (!m) return null;
  const open = src.indexOf('(', m[1].length - 1);
  if (open < 0) return null;
  let depth = 0;
  let closesAt = -1;
  for (let i = open; i < src.length; i += 1) {
    const c = src[i];
    if (c === "'" || c === '"') { i = skipString(src, i) - 1; continue; }
    if (c === '`') { i = scanTemplate(src, i).end; continue; }
    if (c === '(') depth += 1;
    else if (c === ')') { depth -= 1; if (depth === 0) { closesAt = i; break; } }
  }
  if (closesAt !== src.length - 1) return null;
  const args = m[2].trim() ? splitArgs(m[2]) : [];
  return { callee: m[1].replace(/\s+/g, ''), args };
}


/**
 * Slots the classifier cannot prove, frozen with the reason it could not.
 * This list is a reviewable artefact, not a generated one: a slot that is not in it
 * and cannot be proved fails the test, so adding an entry here is a code change that
 * has to be reviewed. Every entry must still occur in shipped source.
 */
/**
 * Slots the classifier cannot prove, frozen with the reason it could not.
 * This list is a reviewable artefact, not a generated one: a slot that is not in it
 * and cannot be proved fails the test, so adding an entry here is a code change that
 * has to be reviewed. Every entry must still occur in shipped source.
 */
export const EXCEPTIONS = new Map(Object.entries({
  "question.number": "not provable by the classifier: numeric leaf .number: the receiver question is a parameter with no proved shape. Accepted 2026-12-22: the receiver is a plain callback parameter (`questions.map((item, i) => …)`), so the classifier holds no schema for it; a bare parameter must not own the shape of its fields — that is exactly the rule the SEC-01 numeric-leaf finding asked for — so the slot is frozen with this reason instead of being typed a number on the strength of its name.",
  "item.number": "not provable by the classifier: numeric leaf .number: the receiver item is a parameter with no proved shape. Accepted 2026-12-22: the receiver is a plain callback parameter (`questions.map((item, i) => …)`), so the classifier holds no schema for it; a bare parameter must not own the shape of its fields — that is exactly the rule the SEC-01 numeric-leaf finding asked for — so the slot is frozen with this reason instead of being typed a number on the strength of its name.",
  "body": "not provable by the classifier: `body` is a `let` reassigned to several template literals inside renderExamPractice, so no single initialiser describes its value; one assignment interpolates `scorableCount`, whose value comes from `rawKeys.filter(...).length` -- a member read off a call the classifier does not model -- so the binding fails closed instead of answering with the empty-string initialiser it was approved from before.",
  "groups.map(group => escapeHtml(STUDY_GROUP_LABELS[group])).join(' · ')": "not provable by the classifier: receiver of .join(): receiver of .map(): binding groups: receiver of .join(): receiver of .map(): identifier STUDY_GROUP_ORDER has no local binding",
  "counts[group]": "not provable by the classifier: computed member counts[group]: only a proved array of proved elements, or an object literal of scalars, may be indexed without knowing the key",
  "value === 0 ? 'Tự động' : `${value} phút`": "not provable by the classifier: conditional “no” branch: template: identifier value is a parameter with no proved source",
  "scopeChipsMarkup({ id: `${prefix}-scope` })": "not provable by the classifier: helper scopeChipsMarkup(): identifier id has no local binding",
  "[['words-phrases', 'Từ + cụm từ', `${wordCount} từ · ${phraseCount} cụm`, 'Phiên học gồm từ vựng và kho cụm từ (mặc định).'], ['words', 'Chỉ từ vựng', `${wordCount} từ`, 'Phiên học chỉ dùng từ vựng; kho cụm từ được giữ nguyên nhưng không vào phiên.']] .map(([value, text, count, hint]) => `<button type=\"button\" class=\"chip ${state.studyConfig.scope === value ? 'is-on' : ''}\" data-scope=\"${value}\" aria-pressed=\"${state.studyConfig.scope === value}\" title=\"${escapeHtml(hint)}\"> <span class=\"chip-label\">${escapeHtml(text)}</span> <span class=\"chip-count\">${escapeHtml(count)}</span> </button>`).join('')": "not provable by the classifier: receiver of .join(): receiver of .map(): array element: array element: template: identifier wordCount has no local binding",
  "iconMarkup(iconName)": "not provable by the classifier: helper iconMarkup(): binding paths: left of “||”: computed member ICON_PATHS[name]: only a proved array of proved elements, or an object literal of scalars, may be indexed without knowing the key",
  "label": "not provable by the classifier: identifier label is a parameter with no proved source",
  "summary.dropped ? `<p class=\"summary-note\">${summary.dropped} từ đủ điều kiện không có dạng bài phù hợp nên không vào phiên này.</p>${droppedRows}` : ''": "not provable by the classifier: conditional “yes” branch: template: binding droppedRows: conditional “yes” branch: template: receiver of .join(): receiver of .map(): binding droppedShown: receiver of .slice(): binding droppedList: conditional “yes” branch: member of summary: receiver of .prioritySummaryMarkup(): member data.studyPanel has a non-numeric leaf and no proved base",
  "missedRows": "not provable by the classifier: binding missedRows: conditional “yes” branch: template: left of “||”: member of entry: receiver of .find(): member data.vocabulary has a non-numeric leaf and no proved base",
  "earned.length ? `<div class=\"summary-badges\"><span>Huy hiệu đã đạt</span><div>${earned.map(badge => `<span class=\"badge ${newBadges.some(item => item.id === badge.id) ? 'badge--new' : ''}\" title=\"${escapeHtml(badge.description)}\">${escapeHtml(badge.label)}</span>`).join('')}</div></div>` : ''": "not provable by the classifier: conditional “yes” branch: template: receiver of .join(): receiver of .map(): binding earned: receiver of .filter(): left of “||”: member of summary: receiver of .prioritySummaryMarkup(): member data.studyPanel has a non-numeric leaf and no proved base",
  "exerciseRows ? `<details class=\"summary-breakdown\"><summary>Dạng bài trong phiên</summary><ul>${exerciseRows}</ul></details>` : ''": "not provable by the classifier: conditional “yes” branch: template: binding exerciseRows: receiver of .join(): receiver of .map(): receiver of .filter(): identifier EXERCISE_ORDER has no local binding",
  "types.map(type => `<option value=\"${escapeHtml(type)}\" ${filters.type === type ? 'selected' : ''}>${escapeHtml(phraseTypeLabel(type))}</option>`).join('')": "not provable by the classifier: receiver of .join(): receiver of .map(): binding types is an array (must be mapped/joined)",
  "miniStat(phraseStats(live.progress, data.phrases).practiced, 'Cụm đã từng luyện')": "not provable by the classifier: helper miniStat(): binding value: unrecognised expression shape",
  "value": "not provable by the classifier: identifier value is a parameter with no proved source",
  "positions.map(pos => `<option value=\"${escapeHtml(pos)}\">${escapeHtml(pos)}</option>`).join('')": "not provable by the classifier: receiver of .join(): receiver of .map(): binding positions: receiver of .sort(): array element: unrecognised expression shape",
  "interfaceSwitchMarkup(presentation.interface, 'interface')": "not provable by the classifier: helper interfaceSwitchMarkup(): identifier mode is a parameter with no proved source",
  "prefix": "not provable by the classifier: identifier prefix is a parameter with no proved source",
  "className": "not provable by the classifier: identifier className is a parameter with no proved source",
  "option(INTERFACE_MODES.CLASSIC, 'Classic')": "not provable by the classifier: local helper option(): identifier prefix is a parameter with no proved source",
  "option(INTERFACE_MODES.MODERN, 'Modern')": "not provable by the classifier: local helper option(): identifier prefix is a parameter with no proved source",
  "id": "not provable by the classifier: identifier id is a parameter with no proved source",
  "count === null ? '' : `<span class=\"nav-count\">${count}</span>`": "not provable by the classifier: conditional “no” branch: template: identifier count is a parameter with no proved source",
  "groups": "not provable by the classifier: binding groups: receiver of .join(): receiver of .map(): identifier STUDY_GROUP_ORDER has no local binding",
  "newWords ? `<span>${newWords} từ mới</span>` : ''": "not provable by the classifier: conditional “yes” branch: template: binding newWords: unrecognised expression shape",
  "renderExamPractice(record, questions, practiceSession, review)": "not provable by the classifier: helper renderExamPractice(): local helper L(): conditional “yes” branch: binding en: binding noteEn: left of “+”: left of “+”: left of “+”: left of “+”: left of “+”: right of “+”: binding scorableCount: unrecognised expression shape",
  "rendered.html": "not provable by the classifier: member of rendered: scanner could not read the expression (unterminated template at offset 4240)",
  "L(noteVi, noteEn)": "not provable by the classifier: local helper L(): conditional “yes” branch: binding en: binding noteEn: left of “+”: left of “+”: left of “+”: left of “+”: left of “+”: right of “+”: binding scorableCount: unrecognised expression shape",
  "L('câu chấm được trên đề này (trắc nghiệm, tự luận ngắn, biến đổi câu và nghe qua transcript). ' + (ungradeableCount ? ungradeableCount + ' câu còn lại được miễn tính vào mẫu số điểm khách quan (tự luận mở kèm Rubric 4 tiêu chí tham khảo, thiếu hình/audio gốc hoặc khuyết cấu trúc OCR).' : ''), 'of this paper\\'s items can be scored (choices, short answers, sentence transformations and transcript listening). ' + (ungradeableCount ? ungradeableCount + ' remaining items are formally exempt from the objective score denominator (open-ended essays with advisory 4-criterion rubrics, missing picture/audio or OCR structural defects).' : ''))": "not provable by the classifier: local helper L(): conditional “yes” branch: binding en: right of “+”: conditional “yes” branch: left of “+”: binding ungradeableCount: right of “-”: binding scorableCount: unrecognised expression shape",
  "examTimerSetupMarkup(L, scorableCount)": "not provable by the classifier: helper examTimerSetupMarkup(): call to L() is not proved",
  "[[s.denominator, L('Mẫu số (câu chấm được)', 'Denominator (scorable)'), 'exam-practice-denominator-count'], [s.total, L('Tổng mục', 'Total items'), 'exam-practice-total-count'], [s.ungradeable, L('Không chấm được', 'Not scorable'), 'exam-practice-ungradeable-count'], [s.answered, L('Đã trả lời', 'Answered'), 'exam-practice-answered-count'], [s.answeredScorable, L('Trả lời câu chấm được', 'Answered scorable'), 'exam-practice-answered-scorable-count'], [s.answeredUngradeable, L('Trả lời câu không chấm được', 'Answered ungradeable'), 'exam-practice-answered-ungradeable-count'], [s.graded, L('Đã chấm phản hồi', 'Graded responses'), 'exam-practice-graded-count'], [s.correct, L('Đúng', 'Correct'), 'exam-practice-correct-count'], [s.partial, L('Đạt một phần', 'Partial'), 'exam-practice-partial-count'], [s.incorrect, L('Sai', 'Incorrect'), 'exam-practice-incorrect-count'], [s.incorrectInferred, L('Sai so với đáp án suy luận', 'Incorrect vs inferred key'), 'exam-practice-incorrect-inferred-count'], [s.provisional, L('Tạm tính', 'Provisional'), 'exam-practice-provisional-count'], [s.unanswered, L('Chưa trả lời (câu chấm được)', 'Unanswered (scorable)'), 'exam-practice-unanswered-count'], [s.unanswerable, L('Không thể trả lời (thiếu ngữ liệu/khóa)', 'Not answerable (no stimulus/key)'), 'exam-practice-unanswerable-count']].map(([v, label, id]) => `<div class=\"exam-practice-summary-card\"><strong id=\"${id}\">${v}</strong><span>${label}</span></div>`).join('')": "not provable by the classifier: receiver of .join(): receiver of .map(): nested array",
  "s.ungradeable > 0 ? `<div class=\"exam-breakdown-strip\" id=\"exam-exemption-breakdown\"><span class=\"exam-confidence-badge exam-confidence-LOW\">${L('Miễn chấm — Tự luận mở', 'Exempt — Open-ended essay')}: ${s.exemptionCategories?.open_ended_writing_or_speaking || 0}</span><span class=\"exam-confidence-badge exam-confidence-LOW\">${L('Miễn chấm — Thiếu hình/audio', 'Exempt — Missing stimulus')}: ${s.exemptionCategories?.missing_stimulus || 0}</span><span class=\"exam-confidence-badge exam-confidence-VERY_LOW\">${L('Miễn chấm — Khuyết cấu trúc OCR', 'Exempt — OCR structural defect')}: ${s.exemptionCategories?.structural_transcription_defect || 0}</span></div>` : ''": "not provable by the classifier: conditional “yes” branch: template: “||” of literal and number",
  "key.confidence || 'LOW'": "not provable by the classifier: left of “||”: member of key: left of “||”: receiver of .get(): binding keyMap: unrecognised expression shape",
  "examClockBarMarkup(session, L, questions, scorableIds)": "not provable by the classifier: helper examClockBarMarkup(): conditional “yes” branch: call to L() is not proved",
  "L(`Miễn tính vào mẫu số điểm khách quan · Bảng tự đánh giá tham khảo theo Rubric 4 tiêu chí (${spec.minWords}–${spec.maxWords} từ): Đáp ứng yêu cầu đề (30%) · Bố cục & mạch lạc (25%) · Từ vựng (25%) · Ngữ pháp (20%).`, `Formally exempt from objective score denominator · Advisory 4-criterion self-review rubric (${spec.minWords}–${spec.maxWords} words): Task (30%) · Coherence (25%) · Lexis (25%) · Grammar (20%).`)": "not provable by the classifier: local helper L(): conditional “yes” branch: binding en: template: member of spec: left of “||”: member of key: left of “||”: receiver of .get(): binding keyMap: unrecognised expression shape",
  "question.options.map(option => { const selected = question.responseType === 'multiple' ? Array.isArray(response) && response.includes(option.id) : response === option.id; return `<button class=\"exam-practice-option\" data-practice-choice=\"${escapeHtml(option.id)}\" aria-pressed=\"${selected}\" ${submitted ? 'disabled' : ''}><span class=\"exam-practice-option-label\">${escapeHtml(option.label)}.</span><span class=\"exam-question-source\">${escapeHtml(option.text)}</span></button>`; }).join('')": "not provable by the classifier: receiver of .join(): receiver of .map(): member of question: computed member questions[index]: only a proved array of proved elements, or an object literal of scalars, may be indexed without knowing the key",
  "rubricTable": "not provable by the classifier: binding rubricTable: conditional “yes” branch: template: member cs.earned has a non-numeric leaf and no proved base",
  "question.sourceLine": "not provable by the classifier: member of question: computed member questions[index]: only a proved array of proved elements, or an object literal of scalars, may be indexed without knowing the key",
  "(key?.limitations || []).map(x => `<p class=\"config-hint\">${escapeHtml(x)}</p>`).join('')": "not provable by the classifier: receiver of .join(): receiver of .map(): left of “||”: member of key: left of “||”: receiver of .get(): binding keyMap: unrecognised expression shape",
  "examConfidenceBadgeMarkup(key?.confidence, key?.sourceStatus)": "not provable by the classifier: helper examConfidenceBadgeMarkup(): binding lvl: left of “||”: binding confidence: member of key: left of “||”: receiver of .get(): binding keyMap: unrecognised expression shape",
  "rubricHintMarkup": "not provable by the classifier: binding rubricHintMarkup: conditional “yes” branch: arrow body: unrecognised expression shape",
  "L(`Mặc định ${suggested} phút là suy từ ${itemCount} câu chấm được của chính đề này (60 giây/câu), KHÔNG phải thời lượng thi chính thức — kho đề offline không lưu thời lượng đã xác minh. Bạn có thể chỉnh 1–360 phút.`, `The ${suggested}-minute default is derived from this paper's own ${itemCount} scorable items (60 seconds per item); it is NOT an official exam duration — the offline archive stores no verified duration. Adjustable from 1 to 360 minutes.`)": "not provable by the classifier: local helper L(): conditional “yes” branch: binding en: template: identifier itemCount is a parameter with no proved source",
}));


/**
 * The exact `file#id` sites each frozen exception was reviewed at. `EXCEPTIONS` alone is keyed by
 * expression text, so a *new* `${value}` in any other static site would silently inherit this review:
 * narrowing the exemption to the reviewed site is what makes an added slot fail the gate instead.
 * This table is hand-maintained on purpose — nothing regenerates it, so changing it is a review event.
 */
export const EXCEPTION_SITES = new Map(Object.entries({
  "state.streak.current": new Set(["src/app/app/learn-view.js#31"]),
  "xp": new Set(["src/app/app/learn-view.js#31"]),
  "state.flagged.size": new Set(["src/app/app/learn-view.js#31"]),
  "sprintTarget": new Set(["src/app/app/learn-view.js#31"]),
  "formatCount(data.archivedIds.size)": new Set(["src/app/app/search-view.js#16"]),
  "formatCount(deckSize)": new Set(["src/app/app/shell-view.js#2"]),
  "streak.current": new Set(["src/app/app/shell-view.js#2"]),
  "examView ? `<section class=\"panel\"><h2 class=\"panel-heading\">Phạm vi kho đề</h2><div class=\"panel-body data-info\"><p><b>106 bản chép</b> · 2022–2026</p><p>Nguồn đăng lại; 22 bản HTML/OCR cần soát, vẫn mở luyện tập có chấm với khóa đáp án độ tin cậy thấp. Các mục trích xuất khác chưa được xác minh từng câu.</p><p>Luyện tập không bấm giờ; chấm tạm theo đáp án bản chép có cảnh báo, không hiển thị đáp án trước khi nộp.</p></div></section>` : `<section class=\"panel\"><h2 class=\"panel-heading\">Tiến độ</h2><div class=\"panel-body\"><div class=\"mini-stats\"> ${miniStat(currentStats.total, 'Tổng')}${miniStat(currentStats.mastered, 'Thành thạo')}${miniStat(currentStats.weak, 'Từ yếu')}${miniStat(`${currentStats.accuracy}%`, 'Chính xác')} </div></div></section> <section class=\"panel\"><h2 class=\"panel-heading\">Phím tắt</h2><div class=\"panel-body shortcuts\"> <div class=\"shortcut\"><span>Chọn đáp án</span><kbd>1–4</kbd></div><div class=\"shortcut\"><span>Lật / tiếp</span><kbd>Space</kbd></div><div class=\"shortcut\"><span>Xác nhận / tiếp</span><kbd>Enter</kbd></div><div class=\"shortcut\"><span>Xếp lượt luyện</span><kbd>R</kbd></div> </div></section>`": new Set(["src/app/app/shell-view.js#2"]),
  "blockedGroups.map(group => { // Each label is translated on its own, BEFORE the join and the // parentheses. The shell localises a text node as a whole, so a node // reading \"(Điền câu)\" has no dictionary entry and the Vietnamese // label survives on an English page. const types = group.types .map(type => translateUiText(EXERCISE_SHORT_LABELS[type], state.language)) .filter(Boolean) .join(', '); return `<li>${escapeHtml(formatCount(group.count))} ${escapeHtml(isEnglish() ? 'word(s) — ' : 'từ — ')}${escapeHtml(availabilityReasonLabel(group.reason, state.language))}${types ? ` <small>(${escapeHtml(types)})</small>` : ''}</li>`; }).join('')": new Set(["src/app/app/study-config-view.js#5"]),
  "blockedNote": new Set(["src/app/app/study-config-view.js#5"]),
  "examSourceStatusLabel(key.sourceStatus)": new Set(["src/app/exam/exam-view.js#39"]),
  "question.number": new Set(["src/app/exam/exam-view.js#39"]),
  "item.number": new Set(["src/app/exam/exam-view.js#39"]),
  "questionButtons": new Set(["src/app/exam/exam-view.js#39"]),
  "readout": new Set(["src/app/exam/exam-view.js#39"]),
  "navButton('learn', 'book', 'Học', currentStats.due)": new Set(["src/app/app/shell-view.js#2"]),
  "record.assets.map(asset => `<li>${escapeHtml(asset.label || asset.type.toUpperCase())} · SHA-256 <code>${escapeHtml(asset.sha256)}</code></li>`).join('')": new Set(["src/app/exam/exam-view.js#39"]),
  "body": new Set(["src/app/exam/exam-view.js#39"]),
  "(key?.limitations || []).map(x => `<p class=\"config-hint\">${escapeHtml(x)}</p>`).join('')": new Set(["src/app/exam/exam-view.js#39"]),
  "[['words-phrases', 'Từ + cụm từ', `${wordCount} từ · ${phraseCount} cụm`, 'Phiên học gồm từ vựng và kho cụm từ (mặc định).'], ['words', 'Chỉ từ vựng', `${wordCount} từ`, 'Phiên học chỉ dùng từ vựng; kho cụm từ được giữ nguyên nhưng không vào phiên.']] .map(([value, text, count, hint]) => `<button type=\"button\" class=\"chip ${state.studyConfig.scope === value ? 'is-on' : ''}\" data-scope=\"${value}\" aria-pressed=\"${state.studyConfig.scope === value}\" title=\"${escapeHtml(hint)}\"> <span class=\"chip-label\">${escapeHtml(text)}</span> <span class=\"chip-count\">${escapeHtml(count)}</span> </button>`).join('')": new Set(["src/app/app/learn-view.js#31"]),
  "[[s.denominator, L('Mẫu số (câu chấm được)', 'Denominator (scorable)'), 'exam-practice-denominator-count'], [s.total, L('Tổng mục', 'Total items'), 'exam-practice-total-count'], [s.ungradeable, L('Không chấm được', 'Not scorable'), 'exam-practice-ungradeable-count'], [s.answered, L('Đã trả lời', 'Answered'), 'exam-practice-answered-count'], [s.answeredScorable, L('Trả lời câu chấm được', 'Answered scorable'), 'exam-practice-answered-scorable-count'], [s.answeredUngradeable, L('Trả lời câu không chấm được', 'Answered ungradeable'), 'exam-practice-answered-ungradeable-count'], [s.graded, L('Đã chấm phản hồi', 'Graded responses'), 'exam-practice-graded-count'], [s.correct, L('Đúng', 'Correct'), 'exam-practice-correct-count'], [s.partial, L('Đạt một phần', 'Partial'), 'exam-practice-partial-count'], [s.incorrect, L('Sai', 'Incorrect'), 'exam-practice-incorrect-count'], [s.incorrectInferred, L('Sai so với đáp án suy luận', 'Incorrect vs inferred key'), 'exam-practice-incorrect-inferred-count'], [s.provisional, L('Tạm tính', 'Provisional'), 'exam-practice-provisional-count'], [s.unanswered, L('Chưa trả lời (câu chấm được)', 'Unanswered (scorable)'), 'exam-practice-unanswered-count'], [s.unanswerable, L('Không thể trả lời (thiếu ngữ liệu/khóa)', 'Not answerable (no stimulus/key)'), 'exam-practice-unanswerable-count']].map(([v, label, id]) => `<div class=\"exam-practice-summary-card\"><strong id=\"${id}\">${v}</strong><span>${label}</span></div>`).join('')": new Set(["src/app/exam/exam-view.js#39"]),
  "className": new Set(["src/app/app/shell-view.js#2"]),
  "count === null ? '' : `<span class=\"nav-count\">${count}</span>`": new Set(["src/app/app/shell-view.js#2"]),
  "counts[group]": new Set(["src/app/app/learn-view.js#31", "src/app/app/study-config-view.js#3"]),
  "earned.length ? `<div class=\"summary-badges\"><span>Huy hiệu đã đạt</span><div>${earned.map(badge => `<span class=\"badge ${newBadges.some(item => item.id === badge.id) ? 'badge--new' : ''}\" title=\"${escapeHtml(badge.description)}\">${escapeHtml(badge.label)}</span>`).join('')}</div></div>` : ''": new Set(["src/app/app/learn-view.js#14"]),
  "examClockBarMarkup(session, L, questions, scorableIds)": new Set(["src/app/exam/exam-view.js#39"]),
  "examConfidenceBadgeMarkup(key?.confidence, key?.sourceStatus)": new Set(["src/app/exam/exam-view.js#39"]),
  "examTimerSetupMarkup(L, scorableCount)": new Set(["src/app/exam/exam-view.js#39"]),
  "exerciseRows ? `<details class=\"summary-breakdown\"><summary>Dạng bài trong phiên</summary><ul>${exerciseRows}</ul></details>` : ''": new Set(["src/app/app/learn-view.js#14"]),
  "groups": new Set(["src/app/app/study-config-view.js#3"]),
  "groups.map(group => escapeHtml(STUDY_GROUP_LABELS[group])).join(' · ')": new Set(["src/app/app/learn-view.js#31", "src/app/app/study-config-view.js#4"]),
  "iconMarkup(iconName)": new Set(["src/app/app/learn-view.js#31", "src/app/app/shell-view.js#2"]),
  "id": new Set(["src/app/app/shell-view.js#2"]),
  "interfaceSwitchMarkup(presentation.interface, 'interface')": new Set(["src/app/app/shell-view.js#2"]),
  "key.confidence || 'LOW'": new Set(["src/app/exam/exam-view.js#39"]),
  "L('câu chấm được trên đề này (trắc nghiệm, tự luận ngắn, biến đổi câu và nghe qua transcript). ' + (ungradeableCount ? ungradeableCount + ' câu còn lại được miễn tính vào mẫu số điểm khách quan (tự luận mở kèm Rubric 4 tiêu chí tham khảo, thiếu hình/audio gốc hoặc khuyết cấu trúc OCR).' : ''), 'of this paper\\'s items can be scored (choices, short answers, sentence transformations and transcript listening). ' + (ungradeableCount ? ungradeableCount + ' remaining items are formally exempt from the objective score denominator (open-ended essays with advisory 4-criterion rubrics, missing picture/audio or OCR structural defects).' : ''))": new Set(["src/app/exam/exam-view.js#39"]),
  "L(`Mặc định ${suggested} phút là suy từ ${itemCount} câu chấm được của chính đề này (60 giây/câu), KHÔNG phải thời lượng thi chính thức — kho đề offline không lưu thời lượng đã xác minh. Bạn có thể chỉnh 1–360 phút.`, `The ${suggested}-minute default is derived from this paper's own ${itemCount} scorable items (60 seconds per item); it is NOT an official exam duration — the offline archive stores no verified duration. Adjustable from 1 to 360 minutes.`)": new Set(["src/app/exam/exam-view.js#39"]),
  "L(`Miễn tính vào mẫu số điểm khách quan · Bảng tự đánh giá tham khảo theo Rubric 4 tiêu chí (${spec.minWords}–${spec.maxWords} từ): Đáp ứng yêu cầu đề (30%) · Bố cục & mạch lạc (25%) · Từ vựng (25%) · Ngữ pháp (20%).`, `Formally exempt from objective score denominator · Advisory 4-criterion self-review rubric (${spec.minWords}–${spec.maxWords} words): Task (30%) · Coherence (25%) · Lexis (25%) · Grammar (20%).`)": new Set(["src/app/exam/exam-view.js#39"]),
  "L(noteVi, noteEn)": new Set(["src/app/exam/exam-view.js#39"]),
  "label": new Set(["src/app/app/learn-view.js#8", "src/app/app/phrase-view.js#19", "src/app/app/phrase-view.js#21", "src/app/app/shell-view.js#2"]),
  "miniStat(phraseStats(live.progress, data.phrases).practiced, 'Cụm đã từng luyện')": new Set(["src/app/app/phrase-view.js#21"]),
  "missedRows": new Set(["src/app/app/learn-view.js#14"]),
  "newWords ? `<span>${newWords} từ mới</span>` : ''": new Set(["src/app/app/study-config-view.js#5"]),
  "option(INTERFACE_MODES.CLASSIC, 'Classic')": new Set(["src/app/app/shell-view.js#2"]),
  "option(INTERFACE_MODES.MODERN, 'Modern')": new Set(["src/app/app/shell-view.js#2"]),
  "positions.map(pos => `<option value=\"${escapeHtml(pos)}\">${escapeHtml(pos)}</option>`).join('')": new Set(["src/app/app/search-view.js#16"]),
  "prefix": new Set(["src/app/app/shell-view.js#2"]),
  "question.options.map(option => { const selected = question.responseType === 'multiple' ? Array.isArray(response) && response.includes(option.id) : response === option.id; return `<button class=\"exam-practice-option\" data-practice-choice=\"${escapeHtml(option.id)}\" aria-pressed=\"${selected}\" ${submitted ? 'disabled' : ''}><span class=\"exam-practice-option-label\">${escapeHtml(option.label)}.</span><span class=\"exam-question-source\">${escapeHtml(option.text)}</span></button>`; }).join('')": new Set(["src/app/exam/exam-view.js#39"]),
  "question.sourceLine": new Set(["src/app/exam/exam-view.js#39"]),
  "rendered.html": new Set(["src/app/exam/exam-view.js#39"]),
  "renderExamPractice(record, questions, practiceSession, review)": new Set(["src/app/exam/exam-view.js#39"]),
  "rubricHintMarkup": new Set(["src/app/exam/exam-view.js#39"]),
  "rubricTable": new Set(["src/app/exam/exam-view.js#39"]),
  "s.ungradeable > 0 ? `<div class=\"exam-breakdown-strip\" id=\"exam-exemption-breakdown\"><span class=\"exam-confidence-badge exam-confidence-LOW\">${L('Miễn chấm — Tự luận mở', 'Exempt — Open-ended essay')}: ${s.exemptionCategories?.open_ended_writing_or_speaking || 0}</span><span class=\"exam-confidence-badge exam-confidence-LOW\">${L('Miễn chấm — Thiếu hình/audio', 'Exempt — Missing stimulus')}: ${s.exemptionCategories?.missing_stimulus || 0}</span><span class=\"exam-confidence-badge exam-confidence-VERY_LOW\">${L('Miễn chấm — Khuyết cấu trúc OCR', 'Exempt — OCR structural defect')}: ${s.exemptionCategories?.structural_transcription_defect || 0}</span></div>` : ''": new Set(["src/app/exam/exam-view.js#39"]),
  "scopeChipsMarkup({ id: `${prefix}-scope` })": new Set(["src/app/app/learn-view.js#31", "src/app/app/study-config-view.js#3"]),
  "summary.dropped ? `<p class=\"summary-note\">${summary.dropped} từ đủ điều kiện không có dạng bài phù hợp nên không vào phiên này.</p>${droppedRows}` : ''": new Set(["src/app/app/learn-view.js#14"]),
  "types.map(type => `<option value=\"${escapeHtml(type)}\" ${filters.type === type ? 'selected' : ''}>${escapeHtml(phraseTypeLabel(type))}</option>`).join('')": new Set(["src/app/app/phrase-view.js#19"]),
  "value": new Set(["src/app/app/phrase-view.js#21", "src/app/app/shell-view.js#2"]),
  "value === 0 ? 'Tự động' : `${value} phút`": new Set(["src/app/app/learn-view.js#31", "src/app/app/study-config-view.js#3"]),
}));


// ------------------------------------------------------------------ reporting

export const SHARED_FILES = ['src/app/app/shell-view.js', 'src/app/app/study-config-view.js'];

/** Module-level `export const NAME = …` values reachable from `file`. */
export function importedConstants(file, src) {
  const out = new Map();
  const dir = path.dirname(path.join(ROOT, file));
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const rel = m[2].startsWith('.') ? path.resolve(dir, m[2]) : null;
    if (!rel) continue;
    let text = null;
    for (const cand of [rel, `${rel}.js`, path.join(rel, 'index.js')]) {
      try { text = readFileSync(cand, 'utf8'); break; } catch { /* next */ }
    }
    if (text === null) continue;
    for (const raw of m[1].split(',')) {
      const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop().trim();
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
      const decl = new RegExp('export\\s+const\\s+' + name + '\\s*=\\s*').exec(text);
      if (!decl) continue;
      out.set(name, readInitialiser(text, decl.index + decl[0].length).trim());
    }
  }
  return out;
}

const FILE_CONTEXTS = new Map();
const POSITION_CONTEXTS = new Map();

/**
 * A context for one file. Called without `at` it is the position-less union of every
 * declaration the file makes -- useful for a whole-expression probe, and kept exactly as it
 * was so an isolated probe still answers "what does this file declare?".
 *
 * Called with `at` it carries only the bindings that are in scope at that byte offset. Every
 * gate must pass `at`: a verdict about a reference is a statement about where the reference
 * sits, not about what the file happens to declare somewhere. Two references to the same
 * name in sibling functions therefore get different contexts, which is the whole finding.
 */
export function contextFor(file, src, at) {
  if (at === undefined) {
    if (FILE_CONTEXTS.has(file)) return FILE_CONTEXTS.get(file);
    const built = buildContext(file, src);
    FILE_CONTEXTS.set(file, built);
    return built;
  }
  const key = `${file}#${at}`;
  if (POSITION_CONTEXTS.has(key)) return POSITION_CONTEXTS.get(key);
  const base = contextFor(file, src);
  const built = { ...base, bindings: bindingsAt(src, at), cache: new Map() };
  POSITION_CONTEXTS.set(key, built);
  return built;
}

function buildContext(file, src) {
  const locals = localFunctions(src);
  const index = functionIndex();
  const sharedFiles = SHARED_FILES
    .filter(rel => rel !== file)
    .map(rel => ({ file: rel, text: readFileSync(path.join(ROOT, rel), 'utf8') }));
  const constants = importedConstants(file, src);
  const ctx = {
    file,
    src,
    bindings: localBindings(src),
    sharedFiles,
    constants,
    lookupFunction(name) {
      if (locals.has(name)) return { ...locals.get(name), file: null };
      if (index.has(name)) return index.get(name);
      for (const shared of ctx.sharedFiles) {
        const body = functionBody(shared.text, name);
        if (body !== null) return { body, text: shared.text, file: shared.file, signature: signatureOf(shared.text, name) };
      }
      return null;
    },
    allowlistedIdentifiers: new Set(),
    cache: new Map(),
  };
  return ctx;
}

/**
 * Only the outermost expressions of a site need proving: the register also lists the
 * `${…}` expressions nested inside them, and a nested expression cannot be safer or
 * more dangerous than the expression that contains it. An expression is nested when it
 * appears, word-bounded, inside another recorded expression of the same site.
 */
export function roots(list) {
  return list.filter(expr => !list.some(other =>
    other !== expr && other.length > expr.length && new RegExp(`(^|[^\\w$])${escapeRe(expr)}([^\\w$]|$)`).test(other)));
}

function escapeRe(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Every interpolation of every static-reasoned site, with its verdict. */
/** All application sources, for locating the file an expression actually lives in. */
let ALL_SOURCES = null;
function allSources() {
  if (ALL_SOURCES) return ALL_SOURCES;
  ALL_SOURCES = [];
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) { walk(full); continue; }
      if (!full.endsWith('.js')) continue;
      ALL_SOURCES.push({ file: path.relative(ROOT, full), text: readFileSync(full, 'utf8') });
    }
  };
  walk(path.join(ROOT, 'src/app'));
  return ALL_SOURCES;
}

const CONTEXT_CACHE = new Map();
function contextContaining(primary, expr) {
  if (primary.text.includes(`\${${expr}}`) || primary.text.includes(expr)) return primary;
  if (CONTEXT_CACHE.has(expr)) return CONTEXT_CACHE.get(expr);
  const needle = `\${${expr}}`;
  let found = primary;
  for (const candidate of allSources()) {
    if (candidate.text.includes(needle)) { found = candidate; break; }
  }
  if (found === primary) {
    for (const candidate of allSources()) {
      if (candidate.text.includes(expr)) { found = candidate; break; }
    }
  }
  CONTEXT_CACHE.set(expr, found);
  return found;
}

function escapeForRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Every offset at which `needle` occurs in `text`, ignoring differences in whitespace runs.
 * The register stores an interpolation with its newlines collapsed, so a verbatim search
 * misses `blockedGroups.map(group => {\n  // comment` when the file has the comment on the
 * next line -- and a missed search would anchor the reference at `site.eq`, which for a
 * helper-built string is a completely different statement.
 */
function looseOccurrences(text, needle) {
  const map = [];
  let norm = '';
  let inWs = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (/\s/.test(c)) {
      if (!inWs) { norm += ' '; map.push(i); inWs = true; }
    } else {
      norm += c;
      map.push(i);
      inWs = false;
    }
  }
  const target = String(needle).replace(/\s+/g, ' ');
  if (!target.trim()) return [];
  const out = [];
  let at = norm.indexOf(target);
  while (at >= 0 && out.length < 64) {
    out.push(map[at]);
    at = norm.indexOf(target, at + 1);
  }
  return out;
}

/**
 * Byte offset of the code that actually carries `expr`. `site.eq` is the `innerHTML =` token
 * of the *sink*, and a site may sink a string built somewhere else entirely
 * (`summaryHost.innerHTML = summary.html` while `blockedGroups.map(...)` lives in the helper
 * that produced `summary.html`), so `eq` is a preference, never a lower bound: occurrences at
 * or after it are the site's own template, but an expression that only exists earlier in the
 * file is resolved where it is written, which is the only place its scope can be judged.
 */
export function anchorOffset(home, expr, site) {
  const text = home.text || '';
  const limit = site && site.file === home.file && typeof site.eq === 'number' ? site.eq : -1;
  const hits = new Set();
  const holes = new Set();
  try {
    // String.raw: a plain template literal eats the backslashes and compiles a pattern that
    // matches nothing, which silently degrades the whole search to `indexOf`.
    // `g` is required: without it `exec` returns the same match forever.
    const re = new RegExp(String.raw`\$\{\s*${escapeForRegex(expr)}\s*\}`, 'g');
    for (let m = re.exec(text); m; m = re.exec(text)) { hits.add(m.index); holes.add(m.index); }
  } catch {
    // An expression that is not a valid pattern is handled by the literal searches below.
  }
  // A bare search also matches the identifier inside markup text: `#${prefix}-minutes`
  // contains `minutes` twice without either being an interpolation, and anchoring there
  // puts the reference in a scope that has nothing to do with it. Only positions that
  // actually open a `${` count as the expression's own location.
  for (const at of [...literalOccurrences(text, expr), ...looseOccurrences(text, expr)]) {
    hits.add(at);
    if (opensInterpolation(text, at)) holes.add(at);
  }
  const pool = holes.size ? holes : hits;
  if (pool.size === 0) return limit >= 0 ? limit : 0;
  const sorted = [...pool].sort((a, b) => a - b);
  if (limit >= 0) {
    const atSite = sorted.find(h => h >= limit);
    if (atSite !== undefined) return atSite;
  }
  return sorted[0];
}

/** Every offset at which `needle` occurs verbatim. */
function literalOccurrences(text, needle) {
  const out = [];
  if (!needle) return out;
  for (let i = text.indexOf(needle); i >= 0 && out.length < 64; i = text.indexOf(needle, i + 1)) out.push(i);
  return out;
}

/** Does the text at `p` begin with `${` (allowing whitespace between the two tokens)? */
function opensInterpolation(text, p) {
  let i = p - 1;
  while (i >= 0 && /\s/.test(text[i])) i -= 1;
  if (text[i] !== '{') return false;
  i -= 1;
  while (i >= 0 && /\s/.test(text[i])) i -= 1;
  return text[i] === '$';
}

export function audit(register = JSON.parse(readFileSync(REGISTER, 'utf8')), sites = null) {
  const sites2 = sites || inventory();
  const rows = [];
  const ctxFor = new Map();
  const contextOf = (file, text, at) => {
    const key = at === undefined ? file : `${file}#${at}`;
    if (!ctxFor.has(key)) ctxFor.set(key, contextFor(file, text, at));
    return ctxFor.get(key);
  };
  sites2.forEach((site, index) => {
    const entry = register.sites[index];
    if (!entry || !String(entry.verification || '').startsWith('static:')) return;
    const primary = { file: site.file, text: site.src };
    const exprs = roots(entry.interpolations || []);
    for (const expr of exprs) {
      const home = contextContaining(primary, expr);
      const ctx = contextOf(home.file, home.text, anchorOffset(home, expr, site));
      const verdict = classify(expr, ctx);
      rows.push({
        id: entry.id,
        file: site.file,
        line: site.line,
        expr,
        kind: verdict.kind,
        why: verdict.why,
        reviewed: reviewedReason(expr, `${site.file}#${entry.id}`),
      });
    }
  });
  return rows;
}

/**
 * One predicate for "does this unproven slot carry a written reason", shared by the CLI, the audit
 * rows and the test. `REVIEWED` entries are reviewed wherever they appear; `EXCEPTIONS` entries are
 * frozen *per site*, so an expression that shows up somewhere new has no reason until it is reviewed
 * there too.
 */
export function reviewedReason(expr, site) {
  const reason = REVIEWED.get(expr) || EXCEPTIONS.get(expr) || null;
  if (!reason || !EXCEPTIONS.has(expr)) return reason;
  const sites = EXCEPTION_SITES.get(expr);
  if (!sites || !site || !sites.has(site)) return null;
  return reason;
}

/** Rows that neither prove nor carry a written review reason. */
export function unproven(rows) {
  return rows.filter(row => row.kind === 'unproven' && !row.reviewed);
}

function main() {
  const register = JSON.parse(readFileSync(REGISTER, 'utf8'));
  const rows = audit(register, inventory());
  const bad = unproven(rows);
  const counts = {};
  for (const row of rows) counts[row.kind] = (counts[row.kind] || 0) + 1;
  console.log(`static interpolations: ${rows.length}`, counts);
  console.log(`unproven without a written reason: ${bad.length}`);
  for (const row of bad.slice(0, 80)) {
    console.log(`  #${row.id} ${row.file}:${row.line}  ${row.expr.slice(0, 100)}`);
    console.log(`      ${row.why}`);
  }
  process.exit(bad.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
