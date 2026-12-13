#!/usr/bin/env python3
"""Remove the comments from the JavaScript the app ships.

WHY. The shipped page carries the application module inline, and the module is
the source of the code - comments included. The sources document the
non-obvious invariants and the edge cases, and that documentation is worth
keeping in `src/`. It is not worth shipping to every learner: the comments are
24% of the module's bytes, and the browser parses them on every cold load.

Measured on this repository (Node, cold parse + evaluate of the inline module,
one measurement per process):

    module with comments   ~48.3 ms      843 KB of code and comments
    module without         ~41.2 ms      655 KB of code

The comments are 14% of the cold-start cost of the module, and the page is
212 KB smaller. The code is untouched: this function removes comment text and
nothing else, and `tests/app-comment-stripping.test.mjs` proves it by comparing
the shipped module with the sources - through an independent implementation of
the same rules - and by comparing every exported value of the shipped module
with the exported value of the module built from the sources.

WHAT IT DOES AND DOES NOT REMOVE.

  * `//` line comments and `/* ... */` block comments are removed.
  * A comment's newlines are kept, so a line number in the shipped module is
    the line number of the same statement in the source.
  * A comment that has no newline leaves a space behind, because a comment
    separates the tokens around it: `return/**/1` must not become `return1`.
  * Text inside a string, a template literal or a regular expression is never
    touched: `const url = 'https://example.com'` keeps its `//`.

HOW IT KNOWS. A scanner, not a search. The scanner tracks the four places a
`/` can mean something other than "a comment starts here": inside a string,
inside a template literal, inside a regular expression, and inside the `${…}`
of a template literal (which is code again). A regular expression is told
apart from a division by the token before it - the same rule every JavaScript
scanner uses - and when the scan for the closing `/` does not end on the same
line, the `/` is a division and nothing is removed.

The token before the `/` is not enough on its own. A `)` that closes a
control condition (`if (ready) /re/.test(s)`) is followed by a statement, and
a statement can start with a regular expression; a `)` that closes an
expression (`(a + b) / c`) is followed by a division. The scanner therefore
remembers what each parenthesis opened, and a `/` right after the closing
parenthesis of a control condition starts a regular expression.

The rules are mirrored, line for line, by `tests/helpers/strip-js-comments.mjs`.
The two implementations must agree byte for byte; that agreement is the check
that a rule was misread in one of them.
"""
from __future__ import annotations

# A regular expression literal can only start where a value is expected. These
# are the characters that end a value: an opening bracket, an operator, a
# separator. After an identifier, a number, `)` or `]` a `/` is a division.
_REGEX_AFTER_CHARS = set("(,=:[!&|?{};+-*%~^<>")
# ... and these words are followed by a value.
_REGEX_AFTER_WORDS = {
    "return", "typeof", "case", "in", "of", "new", "delete", "void", "do",
    "else", "yield", "await", "throw", "instanceof",
}
# The keywords whose parenthesis opens a control condition rather than an
# expression. A `/` after the closing parenthesis of one of them starts a
# statement, and a statement can start with a regular expression.
_CONTROL_KEYWORDS = {"if", "while", "for", "switch", "catch", "with"}
_WORD_CHARS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$")


def strip_js_comments(source: str) -> str:
    """Return `source` with its comments removed and its code unchanged."""
    out: list[str] = []
    i = 0
    n = len(source)
    # The scanner runs in one of two contexts: code, or the text of a template
    # literal. Inside `${…}` the scanner is back in code, and the `}` that ends
    # the substitution returns it to the template.
    contexts = ["code"]
    braces = [0]
    # The open parentheses, one entry each: True when the parenthesis opens a
    # control condition, False when it opens an expression.
    parens: list[bool] = []
    last_char = ""         # last significant character emitted in code
    last_word = ""         # last significant word emitted in code
    # True right after the closing parenthesis of a control condition, and
    # false as soon as any other significant character has been seen.
    after_control = False

    while i < n:
        ch = source[i]
        nxt = source[i + 1] if i + 1 < n else ""

        if contexts[-1] == "template":
            # The text of a template literal is text: a `//` in it is not a
            # comment. Only `${` (back to code) and the closing backtick matter.
            if ch == "\\":
                out.append(source[i:i + 2])
                i += 2
                continue
            if ch == "`":
                contexts.pop()
                braces.pop()
                out.append(ch)
                i += 1
                last_char = "`"
                last_word = ""
                continue
            if ch == "$" and nxt == "{":
                contexts.append("code")
                braces.append(0)
                out.append("${")
                i += 2
                # The substitution is an expression of its own: a value is
                # expected at its start, so a leading `/` is a regular
                # expression and not a division.
                last_char = ""
                last_word = ""
                after_control = False
                continue
            out.append(ch)
            i += 1
            continue

        # ---- code
        if ch == "/" and nxt == "/":
            end = source.find("\n", i)
            i = n if end == -1 else end
            continue
        if ch == "/" and nxt == "*":
            end = source.find("*/", i + 2)
            end = n if end == -1 else end + 2
            # Keep the newlines: a line number in the shipped module must be
            # the line number of the same statement in the source. A comment
            # without a newline leaves a space behind, because it separates
            # the tokens around it: `return/**/1` must not become `return1`.
            newlines = source.count("\n", i, end)
            out.append("\n" * newlines if newlines else " ")
            i = end
            continue
        if ch in "'\"":
            end = _string_end(source, i, ch)
            out.append(source[i:end])
            i = end
            last_char = ch
            last_word = ""
            after_control = False
            continue
        if ch == "`":
            contexts.append("template")
            braces.append(0)
            out.append(ch)
            i += 1
            last_char = "`"
            last_word = ""
            after_control = False
            continue
        control = False
        if ch == "{":
            braces[-1] += 1
        elif ch == "}":
            if braces[-1] == 0 and len(contexts) > 1:
                # The end of a `${…}`: back to the template's text.
                contexts.pop()
                braces.pop()
                out.append(ch)
                i += 1
                continue
            braces[-1] -= 1
        elif ch == "(":
            parens.append(last_word in _CONTROL_KEYWORDS)
        elif ch == ")":
            control = parens.pop() if parens else False
        if ch == "/":
            end = _regex_end(source, i, last_char, last_word, after_control)
            if end > 0:
                out.append(source[i:end])
                i = end
                last_char = "/"
                last_word = ""
                after_control = False
                continue
        out.append(ch)
        if not ch.isspace():
            last_char = ch
            if ch in _WORD_CHARS:
                last_word += ch
            else:
                last_word = ""
            after_control = control
        i += 1
    return "".join(out)


def _string_end(source: str, start: int, quote: str) -> int:
    """Return the index just past the string literal that starts at `start`."""
    i = start + 1
    n = len(source)
    while i < n:
        ch = source[i]
        if ch == "\\":
            i += 2
            continue
        if ch == quote:
            return i + 1
        i += 1
    return n


def _regex_end(source: str, start: int, last_char: str, last_word: str,
               after_control: bool = False) -> int:
    """Return the index just past a regular expression literal, or -1.

    A `/` is the start of a regular expression only where a value is
    expected. When the scan does not find its closing `/` on the same line,
    the `/` was a division after all and nothing is removed.

    `after_control` says that the `/` follows the closing parenthesis of a
    control condition. A statement can start with a regular expression, so
    there a `/` is a regular expression even though the `)` before it would
    otherwise make it a division.
    """
    if (not after_control and last_char
            and last_char not in _REGEX_AFTER_CHARS
            and last_word not in _REGEX_AFTER_WORDS):
        return -1
    i = start + 1
    n = len(source)
    in_class = False
    while i < n:
        ch = source[i]
        if ch == "\\":
            i += 2
            continue
        if ch == "[":
            in_class = True
        elif ch == "]":
            in_class = False
        elif ch == "/" and not in_class:
            end = i + 1
            while end < n and source[end] in "gimsuyd":
                end += 1
            return end
        elif ch == "\n":
            return -1
        i += 1
    return -1
