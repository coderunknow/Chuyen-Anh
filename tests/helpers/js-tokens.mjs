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
// THE RULES ARE JAVASCRIPT'S OWN, and a reference that misreads JavaScript
// is not a reference:
//   * a string, a template literal and a regular expression are one token
//     each, and an identifier or a number is one token;
//   * an operator is read with the longest-token rule, so `a+++b` and
//     `a +++b` are different programs and are tokenized differently;
//   * a `/` is a regular expression only where a value is expected. After a
//     completed operand - a literal, an identifier, a closing parenthesis -
//     it is a division: `return 'x' / 2` is a division, `return /re/` is a
//     regular expression;
//   * the closing parenthesis of a CONTROL CONDITION is followed by a
//     statement, and a statement can start with a regular expression:
//     `if (ready) /re/.test(s)` is a regular expression, while the closing
//     parenthesis of an expression is followed by a division:
//     `(a + b) / c` is a division.

const WORD = /[A-Za-z_$]/;
const WORD_TAIL = /[A-Za-z0-9_$]/;
const DIGIT = /[0-9]/;
const DIGIT_TAIL = /[0-9a-zA-Z_.]/;

// The keywords that are followed by a value. After one of them a `/` starts
// a regular expression.
const BEFORE_VALUE = new Set([
  'return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void', 'do',
  'else', 'yield', 'await', 'throw', 'instanceof',
]);

// The keywords whose parenthesis opens a control condition rather than an
// expression. A `/` right after the closing parenthesis of one of them starts
// a statement, and a statement can start with a regular expression.
const CONTROL_KEYWORDS = new Set(['if', 'while', 'for', 'switch', 'catch', 'with']);

// The operators, longest first: JavaScript reads the longest one that
// applies, and a tokenizer that emitted one character at a time would make
// `a+++b` and `a +++b` the same program.
const OPERATORS = [
  '>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=',
  '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>'
];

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
//
// `state.last` says whether the text before the `/` completed an operand
// ('operand') or expects a value ('expect'). Only a position that expects a
// value can start a regular expression. `afterControl` says the `/` follows
// the closing parenthesis of a control condition, where a statement starts.
function regexEnd(text, start, state) {
  const expectsValue = state.last === 'expect' || state.afterControl;
  if (!expectsValue) return -1;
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

// The operator that starts at `start`, or '' when there is none.
function operatorAt(text, start, end) {
  for (const operator of OPERATORS) {
    if (text.startsWith(operator, start) && start + operator.length <= end) {
      // `a?.5:b` is a conditional expression, not an optional chain: the
      // `?.` is only an operator when a name follows it.
      if (operator === '?.') {
        const next = text[start + 2];
        if (next !== undefined && DIGIT.test(next)) continue;
      }
      return operator;
    }
  }
  return '';
}

// The tokens of the text, as strings. Two texts that differ only in their
// comments produce the same list.
export function tokensOf(text) {
  const out = [];
  // The length comes from the coerced string, not from the argument: a
  // caller that passes `undefined` gets an empty token list, not a throw.
  const source = String(text ?? '');
  readTokens(source, 0, source.length, out, newState());
  return out;
}

// The state of a scan: what the last token was, the last identifier, the
// open parentheses, and whether a control condition was just closed.
function newState() {
  return {
    // 'expect': a value is expected here, so a `/` starts a regular
    // expression. 'operand': the last token completed an operand, so a `/`
    // is a division.
    last: 'expect',
    // The last identifier, to recognise the control keywords.
    word: '',
    // The open parentheses: true when the parenthesis opens a control
    // condition.
    parens: [],
    // True right after the closing parenthesis of a control condition.
    afterControl: false
  };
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
  // A substitution is an expression of its own: a value is expected at its
  // start, so a leading `/` is a regular expression.
  const state = newState();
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
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === '`') {
      i = readTemplate(text, i, out);
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === '{') { depth += 1; out.push(ch); i += 1; state.last = 'expect'; state.word = ''; state.afterControl = false; continue; }
    if (ch === '}') {
      if (depth === 0) return i;
      depth -= 1;
      out.push(ch);
      i += 1;
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === '/' && regexEnd(text, i, state) > 0) {
      const end = regexEnd(text, i, state);
      out.push(text.slice(i, end));
      i = end;
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (WORD.test(ch)) {
      let j = i + 1;
      while (j < text.length && WORD_TAIL.test(text[j])) j += 1;
      const word = text.slice(i, j);
      out.push(word);
      state.word = word;
      state.last = BEFORE_VALUE.has(word) ? 'expect' : 'operand';
      state.afterControl = false;
      i = j;
      continue;
    }
    if (DIGIT.test(ch)) {
      let j = i + 1;
      while (j < text.length && DIGIT_TAIL.test(text[j])) j += 1;
      out.push(text.slice(i, j));
      i = j;
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    const operator = operatorAt(text, i, text.length);
    if (operator) {
      out.push(operator);
      i += operator.length;
      state.last = 'expect';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === '(') {
      state.parens.push(CONTROL_KEYWORDS.has(state.word));
      out.push(ch);
      i += 1;
      state.last = 'expect';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === ')') {
      out.push(ch);
      i += 1;
      state.afterControl = state.parens.length ? state.parens.pop() : false;
      state.last = 'operand';
      state.word = '';
      continue;
    }
    out.push(ch);
    i += 1;
    state.last = 'expect';
    state.word = '';
    state.afterControl = false;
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
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === '`') {
      i = readTemplate(text, i, out);
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === '/' && regexEnd(text, i, state) > 0) {
      const stop = Math.min(regexEnd(text, i, state), end);
      out.push(text.slice(i, stop));
      i = stop;
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (WORD.test(ch)) {
      let j = i + 1;
      while (j < end && WORD_TAIL.test(text[j])) j += 1;
      const word = text.slice(i, j);
      out.push(word);
      state.word = word;
      state.last = BEFORE_VALUE.has(word) ? 'expect' : 'operand';
      state.afterControl = false;
      i = j;
      continue;
    }
    if (DIGIT.test(ch)) {
      let j = i + 1;
      while (j < end && DIGIT_TAIL.test(text[j])) j += 1;
      out.push(text.slice(i, j));
      i = j;
      state.last = 'operand';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    const operator = operatorAt(text, i, end);
    if (operator) {
      out.push(operator);
      i += operator.length;
      state.last = 'expect';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === '(') {
      state.parens.push(CONTROL_KEYWORDS.has(state.word));
      out.push(ch);
      i += 1;
      state.last = 'expect';
      state.word = '';
      state.afterControl = false;
      continue;
    }
    if (ch === ')') {
      out.push(ch);
      i += 1;
      state.afterControl = state.parens.length ? state.parens.pop() : false;
      state.last = 'operand';
      state.word = '';
      continue;
    }
    out.push(ch);
    i += 1;
    state.last = 'expect';
    state.word = '';
    state.afterControl = false;
  }
  return i;
}
