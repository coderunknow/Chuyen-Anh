// The mirror of scripts/strip_js_comments.py, in JavaScript.
//
// WHY TWO IMPLEMENTATIONS. The build strips the comments with the Python one;
// this file is the independent reading of the same rules. The test compares
// the two, byte for byte, over every module of the application. A rule that
// one of them misreads shows up as a disagreement instead of as a corrupted
// build.
//
// The rules, in one place:
//
//   * `//` line comments and `/* ... */` block comments are removed.
//   * A comment's newlines are kept, so the line numbers do not move.
//   * A comment without a newline leaves a space behind: a comment separates
//     the tokens around it, so `return/**/1` must not become `return1`.
//   * Text inside a string, a template literal or a regular expression is
//     never touched.
//   * A `/` is the start of a regular expression only where a value is
//     expected; when the scan for the closing `/` does not end on the same
//     line, the `/` was a division and nothing is removed.
//   * A `)` that closes a control condition (`if (ready) /re/.test(s)`) is
//     followed by a statement, and a statement can start with a regular
//     expression; a `)` that closes an expression (`(a + b) / c`) is followed
//     by a division. The scanner remembers what each parenthesis opened.
//
// The two files are written to be read side by side: same names, same order,
// same decisions.

const REGEX_AFTER_CHARS = new Set('(,=:[!&|?{};+-*%~^<>');
const REGEX_AFTER_WORDS = new Set([
  'return', 'typeof', 'case', 'in', 'of', 'new', 'delete', 'void', 'do',
  'else', 'yield', 'await', 'throw', 'instanceof',
]);
const CONTROL_KEYWORDS = new Set(['if', 'while', 'for', 'switch', 'catch', 'with']);
const WORD_CHARS = new Set('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$');

function stringEnd(source, start, quote) {
  let i = start + 1;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === quote) return i + 1;
    i += 1;
  }
  return n;
}

function regexEnd(source, start, lastChar, lastWord, afterControl = false) {
  if (!afterControl && lastChar
    && !REGEX_AFTER_CHARS.has(lastChar) && !REGEX_AFTER_WORDS.has(lastWord)) return -1;
  let i = start + 1;
  const n = source.length;
  let inClass = false;
  while (i < n) {
    const ch = source[i];
    if (ch === '\\') { i += 2; continue; }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) {
      let end = i + 1;
      while (end < n && 'gimsuyd'.includes(source[end])) end += 1;
      return end;
    } else if (ch === '\n') return -1;
    i += 1;
  }
  return -1;
}

export function stripJsComments(source) {
  const out = [];
  let i = 0;
  const n = source.length;
  const contexts = ['code'];
  const braces = [0];
  // The open parentheses: True when the parenthesis opens a control
  // condition, False when it opens an expression.
  const parens = [];
  let lastChar = '';
  let lastWord = '';
  // True right after the closing parenthesis of a control condition, and
  // false as soon as any other significant character has been seen.
  let afterControl = false;

  while (i < n) {
    const ch = source[i];
    const nxt = i + 1 < n ? source[i + 1] : '';

    if (contexts[contexts.length - 1] === 'template') {
      if (ch === '\\') { out.push(source.slice(i, i + 2)); i += 2; continue; }
      if (ch === '`') {
        contexts.pop(); braces.pop();
        out.push(ch); i += 1; lastChar = '`'; lastWord = '';
        continue;
      }
      if (ch === '$' && nxt === '{') {
        contexts.push('code'); braces.push(0);
        out.push('${'); i += 2;
        // The substitution is an expression of its own: a value is expected
        // at its start, so a leading `/` is a regular expression and not a
        // division.
        lastChar = '';
        lastWord = '';
        afterControl = false;
        continue;
      }
      out.push(ch); i += 1;
      continue;
    }

    if (ch === '/' && nxt === '/') {
      const end = source.indexOf('\n', i);
      i = end === -1 ? n : end;
      continue;
    }
    if (ch === '/' && nxt === '*') {
      let end = source.indexOf('*/', i + 2);
      end = end === -1 ? n : end + 2;
      let kept = '';
      for (let k = i; k < end; k += 1) if (source[k] === '\n') kept += '\n';
      // A comment without a newline leaves a space behind, because it
      // separates the tokens around it: `return/**/1` must not become
      // `return1`.
      out.push(kept || ' ');
      i = end;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const end = stringEnd(source, i, ch);
      out.push(source.slice(i, end));
      i = end; lastChar = ch; lastWord = ''; afterControl = false;
      continue;
    }
    if (ch === '`') {
      contexts.push('template'); braces.push(0);
      out.push(ch); i += 1; lastChar = '`'; lastWord = ''; afterControl = false;
      continue;
    }
    let control = false;
    if (ch === '{') {
      braces[braces.length - 1] += 1;
    } else if (ch === '}') {
      if (braces[braces.length - 1] === 0 && contexts.length > 1) {
        contexts.pop(); braces.pop();
        out.push(ch); i += 1;
        continue;
      }
      braces[braces.length - 1] -= 1;
    } else if (ch === '(') {
      parens.push(CONTROL_KEYWORDS.has(lastWord));
    } else if (ch === ')') {
      control = parens.length ? parens.pop() : false;
    }
    if (ch === '/') {
      const end = regexEnd(source, i, lastChar, lastWord, afterControl);
      if (end > 0) {
        out.push(source.slice(i, end));
        i = end; lastChar = '/'; lastWord = ''; afterControl = false;
        continue;
      }
    }
    out.push(ch);
    if (!/\s/.test(ch)) {
      lastChar = ch;
      if (WORD_CHARS.has(ch)) lastWord += ch;
      else lastWord = '';
      afterControl = control;
    }
    i += 1;
  }
  return out.join('');
}

// The literals of a source, in order: every string, and every piece of the
// static text of every template literal, with the comments and the regular
// expressions left out.
//
// A template literal is reported in pieces: its text, and the literals of the
// expressions in its `${…}`. The code inside `${…}` is code, and the code is
// allowed to change - a comment inside it is removed - so comparing whole
// template literals would report a difference that is not one.
//
// This is the sharpest check available on a comment stripper. A stripper that
// mistakes a `//` inside a string for a comment deletes the rest of that
// string, and the literals of the two modules stop matching. A stripper that
// mistakes a regular expression for code changes what the code means, and the
// exports stop matching. Both show up here first.
export function extractJsLiterals(source) {
  const out = [];
  scanCode(source, 0, source.length, out, { char: '', word: '', parens: [], control: false });
  return out;
}

function scanCode(source, start, end, out, state) {
  let i = start;
  while (i < end) {
    const ch = source[i];
    const nxt = i + 1 < end ? source[i + 1] : '';

    if (ch === '/' && nxt === '/') {
      const stop = source.indexOf('\n', i);
      i = stop === -1 || stop > end ? end : stop;
      continue;
    }
    if (ch === '/' && nxt === '*') {
      let stop = source.indexOf('*/', i + 2);
      stop = stop === -1 ? end : stop + 2;
      i = stop > end ? end : stop;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const stop = Math.min(stringEnd(source, i, ch), end);
      out.push(source.slice(i, stop));
      i = stop;
      state.char = ch;
      state.word = '';
      state.control = false;
      continue;
    }
    if (ch === '`') {
      i = scanTemplate(source, i, end, out);
      state.char = '`';
      state.word = '';
      state.control = false;
      continue;
    }
    let control = false;
    if (ch === '(') {
      state.parens.push(CONTROL_KEYWORDS.has(state.word));
    } else if (ch === ')') {
      control = state.parens.length ? state.parens.pop() : false;
    }
    if (ch === '/') {
      const stop = regexEnd(source, i, state.char, state.word, state.control);
      if (stop > 0 && stop <= end) {
        i = stop;
        state.char = '/';
        state.word = '';
        state.control = false;
        continue;
      }
    }
    if (!/\s/.test(ch)) {
      state.char = ch;
      if (WORD_CHARS.has(ch)) state.word += ch;
      else state.word = '';
      state.control = control;
    }
    i += 1;
  }
  return i;
}

// The end of the `${…}` that starts at `start` (the index of the `{`).
function substitutionEnd(source, start, end) {
  let depth = 0;
  let i = start;
  const state = { char: '', word: '', parens: [], control: false };
  while (i < end) {
    const ch = source[i];
    const nxt = i + 1 < end ? source[i + 1] : '';
    if (ch === '/' && nxt === '/') {
      const stop = source.indexOf('\n', i);
      i = stop === -1 ? end : stop;
      continue;
    }
    if (ch === '/' && nxt === '*') {
      let stop = source.indexOf('*/', i + 2);
      stop = stop === -1 ? end : stop + 2;
      i = stop;
      continue;
    }
    if (ch === "'" || ch === '"') {
      i = stringEnd(source, i, ch);
      continue;
    }
    if (ch === '`') {
      i = scanTemplate(source, i, end, []);
      continue;
    }
    let control = false;
    if (ch === '(') {
      state.parens.push(CONTROL_KEYWORDS.has(state.word));
    } else if (ch === ')') {
      control = state.parens.length ? state.parens.pop() : false;
    }
    if (ch === '/' && regexEnd(source, i, state.char, state.word, state.control) > 0) {
      i = regexEnd(source, i, state.char, state.word, state.control);
      continue;
    }
    if (!/\s/.test(ch)) {
      state.char = ch;
      if (WORD_CHARS.has(ch)) state.word += ch;
      else state.word = '';
      state.control = control;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      if (depth === 0) return i;
      depth -= 1;
    }
    i += 1;
  }
  return end;
}

function scanTemplate(source, start, end, out) {
  let i = start + 1;
  let text = '';
  const flush = () => {
    if (text) {
      out.push(`\`text:${text}`);
      text = '';
    }
  };
  while (i < end) {
    const ch = source[i];
    if (ch === '\\') {
      text += source.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '`') {
      flush();
      i += 1;
      return i;
    }
    if (ch === '$' && source[i + 1] === '{') {
      flush();
      const close = substitutionEnd(source, i + 2, end);
      out.push('${');
      scanCode(source, i + 2, close, out, { char: '', word: '', parens: [], control: false });
      out.push('}');
      i = close + 1;
      continue;
    }
    text += ch;
    i += 1;
  }
  flush();
  return i;
}
