// The tokens of a piece of JavaScript: the comments left out, and the token
// boundaries kept.
//
// WHY THIS EXISTS. The comment-stripping suite checks that the shipped
// module still MEANS what the source module means, by comparing the exported
// functions. It used to make that comparison by running both sides through
// the stripper it was checking: the source function's text and the shipped
// function's text were both "the function's text with the comments removed",
// and the stripper that removed them was the one under test. A stripper that
// joins two tokens - `return/**/1` becomes `return1`, which is a different
// program - changed both sides in the same way, and the comparison could not
// see it.
//
// This tokenizer reads a text apart into tokens on its own. The comments are
// skipped; everything else keeps its boundary. Two texts that differ only in
// their comments produce the same tokens, and two texts that differ in what
// they mean do not - a token that vanished, or two tokens that became one,
// shows up as a difference.
//
// The rules are the ordinary ones for reading JavaScript: a string, a
// template literal and a regular expression are one token each, an
// identifier or a number is one token, and every other character is a token
// of its own. A regular expression is told apart from a division by the
// token before it, the way every JavaScript reader does it.

const WORD = /[A-Za-z_$]/;
const WORD_TAIL = /[A-Za-z0-9_$]/;
const DIGIT = /[0-9]/;
const DIGIT_TAIL = /[0-9a-zA-Z_.]/;

// The characters that end a value. After one of them a `/` starts a regular
// expression; after an identifier, a number, `)` or `]` it is a division.
const AFTER_VALUE = new Set('(,=:[!&|?{};+-*%~^<>');
// The words that are followed by a value.
const BEFORE_VALUE = new Set([
  'return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void', 'do',
  'else', 'yield', 'await', 'throw', 'instanceof',
]);

// The end of the string literal that starts at `start`.
function stringEnd(text, start, quote) {
  let i = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === quote) return i + 1;
    i += 1;
  }
  return text.length;
}

// The end of the regular expression literal that starts at `start`, or -1
// when the `/` is a division.
function regexEnd(text, start, previous) {
  if (previous && previous !== 'value' && !AFTER_VALUE.has(previous) && !BEFORE_VALUE.has(previous)) {
    return -1;
  }
  let i = start + 1;
  let inClass = false;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) {
      let end = i + 1;
      while (end < text.length && 'gimsuyd'.includes(text[end])) end += 1;
      return end;
    } else if (ch === '\n') return -1;
    i += 1;
  }
  return -1;
}

// The tokens of the text, as strings. Two texts that differ only in their
// comments produce the same list.
export function tokensOf(text) {
  const out = [];
  // The length comes from the coerced string, not from the argument: a
  // caller that passes `undefined` gets an empty token list, not a throw.
  const source = String(text ?? '');
  readTokens(source, 0, source.length, out, { last: '' });
  return out;
}

// The tokens of the template literal that starts at `start`. The text of the
// template is one token; the expressions in its substitutions are read as
// code, so a comment inside a substitution is skipped and a comment inside
// the text is not.
function readTemplate(text, start, out) {
  let i = start + 1;
  let chunk = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === '`') {
      if (i > chunk) out.push(`text:${text.slice(chunk, i)}`);
      out.push('`');
      return i + 1;
    }
    if (ch === '$' && text[i + 1] === '{') {
      if (i > chunk) out.push(`text:${text.slice(chunk, i)}`);
      out.push('${');
      const close = readSubstitution(text, i + 2, out);
      out.push('}');
      i = close + 1;
      chunk = i;
      continue;
    }
    i += 1;
  }
  if (text.length > chunk) out.push(`text:${text.slice(chunk)}`);
  return i;
}

// The index of the `}` that ends the substitution, reading the tokens of the
// expression on the way.
function readSubstitution(text, start, out) {
  const state = { last: '' };
  let i = start;
  let depth = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i += 1; continue; }
    if (ch === '/' && text[i + 1] === '/') {
      const stop = text.indexOf('\n', i);
      i = stop === -1 ? text.length : stop;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const stop = text.indexOf('*/', i + 2);
      i = stop === -1 ? text.length : stop + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = stringEnd(text, i, ch);
      out.push(text.slice(i, end));
      i = end;
      state.last = 'value';
      continue;
    }
    if (ch === '`') {
      i = readTemplate(text, i, out);
      state.last = 'value';
      continue;
    }
    if (ch === '{') { depth += 1; out.push(ch); i += 1; state.last = '{'; continue; }
    if (ch === '}') {
      if (depth === 0) return i;
      depth -= 1;
      out.push(ch);
      i += 1;
      state.last = 'value';
      continue;
    }
    if (ch === '/' && regexEnd(text, i, state.last) > 0) {
      const end = regexEnd(text, i, state.last);
      out.push(text.slice(i, end));
      i = end;
      state.last = 'value';
      continue;
    }
    if (WORD.test(ch)) {
      let j = i + 1;
      while (j < text.length && WORD_TAIL.test(text[j])) j += 1;
      const word = text.slice(i, j);
      out.push(word);
      state.last = BEFORE_VALUE.has(word) ? 'value' : 'word';
      i = j;
      continue;
    }
    if (DIGIT.test(ch)) {
      let j = i + 1;
      while (j < text.length && DIGIT_TAIL.test(text[j])) j += 1;
      out.push(text.slice(i, j));
      i = j;
      state.last = 'word';
      continue;
    }
    out.push(ch);
    i += 1;
    state.last = ch;
  }
  return i;
}

// The tokens of the code between `start` and `end`.
function readTokens(text, start, end, out, state) {
  let i = start;
  while (i < end) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i += 1; continue; }
    if (ch === '/' && text[i + 1] === '/') {
      const stop = text.indexOf('\n', i);
      i = stop === -1 ? end : stop;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const stop = text.indexOf('*/', i + 2);
      i = stop === -1 ? end : stop + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const stop = Math.min(stringEnd(text, i, ch), end);
      out.push(text.slice(i, stop));
      i = stop;
      state.last = 'value';
      continue;
    }
    if (ch === '`') {
      i = readTemplate(text, i, out);
      state.last = 'value';
      continue;
    }
    if (ch === '/' && regexEnd(text, i, state.last) > 0) {
      const stop = Math.min(regexEnd(text, i, state.last), end);
      out.push(text.slice(i, stop));
      i = stop;
      state.last = 'value';
      continue;
    }
    if (WORD.test(ch)) {
      let j = i + 1;
      while (j < end && WORD_TAIL.test(text[j])) j += 1;
      const word = text.slice(i, j);
      out.push(word);
      state.last = BEFORE_VALUE.has(word) ? 'value' : 'word';
      i = j;
      continue;
    }
    if (DIGIT.test(ch)) {
      let j = i + 1;
      while (j < end && DIGIT_TAIL.test(text[j])) j += 1;
      out.push(text.slice(i, j));
      i = j;
      state.last = 'word';
      continue;
    }
    out.push(ch);
    i += 1;
    state.last = ch;
  }
  return i;
}
