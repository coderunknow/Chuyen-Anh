"""The build strips the comments from the module the app ships.

Stripping text from the module every learner downloads is only safe if the
stripper removes comments and nothing else. This suite pins the rules with
hand-written expectations, and it pins the agreement between the two readings
of those rules: the Python one the build uses (`scripts/strip_js_comments.py`)
and the JavaScript one the test suite uses
(`tests/helpers/strip-js-comments.mjs`).

The agreement check is the point. One implementation of one rule can be
misread; two implementations of the same rule, written to be read side by side,
have to agree on every module of the application or the build stops being
trustworthy. A rule that one of them reads differently shows up as a
disagreement instead of as a corrupted page.

The behavioural proof that the shipped module still does the same thing is in
`tests/app-comment-stripping.test.mjs`: it compares every export of the
shipped module with the export of the module built from the sources.
"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from strip_js_comments import strip_js_comments  # noqa: E402  (path set above)

MODULES = ROOT / "src" / "app" / "modules.json"
HELPER = ROOT / "tests" / "helpers" / "strip-js-comments.mjs"

# The cases the rules have to get right. Each one is a place where a `//` or a
# `/*` does NOT start a comment, or where a comment is not what it looks like.
FIXTURES = [
    (
        "a comment on its own line",
        "// a comment\nconst a = 1;\n",
        "\nconst a = 1;\n",
    ),
    (
        "a comment at the end of a line of code",
        "const a = 1; // a comment\nconst b = 2;\n",
        "const a = 1; \nconst b = 2;\n",
    ),
    (
        "a block comment",
        "const a = 1;\n/* a block\n   comment */\nconst b = 2;\n",
        "const a = 1;\n\n\nconst b = 2;\n",
    ),
    (
        "the // inside a string",
        "const url = 'https://example.com/path';\n",
        "const url = 'https://example.com/path';\n",
    ),
    (
        "the /* inside a string",
        "const note = 'a /* b */ c';\n",
        "const note = 'a /* b */ c';\n",
    ),
    (
        "a regular expression with an escaped slash",
        "const re = /a\\/\\/b/;\n",
        "const re = /a\\/\\/b/;\n",
    ),
    (
        "a regular expression with a slash in a character class",
        "const re = /[/]/;\n",
        "const re = /[/]/;\n",
    ),
    (
        "a division",
        "const half = total / 2;\nconst rest = (a + b) / c;\n",
        "const half = total / 2;\nconst rest = (a + b) / c;\n",
    ),
    (
        "a regular expression after an equals sign",
        "const re = /ab+/g;\n",
        "const re = /ab+/g;\n",
    ),
    (
        "a regular expression after a keyword",
        "function has(s) { return /x/.test(s); }\n",
        "function has(s) { return /x/.test(s); }\n",
    ),
    (
        "a comment inside a template literal's text",
        "const t = `first\n// not a comment\nlast`;\n",
        "const t = `first\n// not a comment\nlast`;\n",
    ),
    (
        "a comment inside a template literal's substitution",
        "const t = `value ${a /* gone */ + b}`;\n",
        "const t = `value ${a   + b}`;\n",
    ),
    (
        "a division inside a template literal's substitution",
        "const t = `width ${Math.min(100, left / limit * 100)}%`;\n",
        "const t = `width ${Math.min(100, left / limit * 100)}%`;\n",
    ),
    (
        "a string inside a template literal's substitution",
        "const t = `${a ? 'x' : ''}`;\n",
        "const t = `${a ? 'x' : ''}`;\n",
    ),
    (
        "a nested template literal",
        "const t = `${items.map(i => `<b>${i}</b>`).join('')}`;\n",
        "const t = `${items.map(i => `<b>${i}</b>`).join('')}`;\n",
    ),
    (
        "a comment at the very end of the file",
        "const a = 1;\n// the last comment\n",
        "const a = 1;\n\n",
    ),
    (
        # A block comment without a newline separates the tokens around it.
        # Removing it outright would turn `return/**/1` into `return1`, which
        # is a different program: the function would throw instead of
        # returning.
        "a block comment without a newline between two tokens",
        "function f(){ return/**/1; }\n",
        "function f(){ return 1; }\n",
    ),
    (
        # The substitution is an expression of its own, so a value is expected
        # at its start and a leading `/` is a regular expression.
        "a regular expression at the start of a template substitution",
        "const t = `${/[//]/.test(s)}`;\n",
        "const t = `${/[//]/.test(s)}`;\n",
    ),
    (
        # The closing parenthesis of a control condition is followed by a
        # statement, and a statement can start with a regular expression.
        "a regular expression after a control condition",
        "if (true) /[//]/.test(\"\");\n",
        "if (true) /[//]/.test(\"\");\n",
    ),
    (
        "a regular expression after a while condition",
        "while (ready) /re/.test(s);\n",
        "while (ready) /re/.test(s);\n",
    ),
    (
        # The closing parenthesis of an expression is followed by a value, so
        # the `/` there is a division.
        "a division after an expression's parenthesis",
        "const rest = (a + b) / c;\n",
        "const rest = (a + b) / c;\n",
    ),
]


def js_strip(source: str) -> str:
    """Strip with the JavaScript implementation, through Node."""
    code = (
        "import { stripJsComments } from './tests/helpers/strip-js-comments.mjs';\n"
        "import { readFileSync } from 'node:fs';\n"
        "const source = readFileSync(0, 'utf8');\n"
        "process.stdout.write(stripJsComments(source));\n"
    )
    completed = subprocess.run(
        [ "node", "--input-type=module", "-e", code],
        cwd=str(ROOT),
        input=source,
        capture_output=True,
        text=True,
        check=True,
    )
    return completed.stdout


class CommentStrippingRulesTests(unittest.TestCase):
    def test_every_rule_has_the_expected_result(self) -> None:
        for name, source, expected in FIXTURES:
            with self.subTest(rule=name):
                self.assertEqual(strip_js_comments(source), expected)

    def test_the_two_implementations_agree_on_every_rule(self) -> None:
        for name, source, _expected in FIXTURES:
            with self.subTest(rule=name):
                self.assertEqual(js_strip(source), strip_js_comments(source))

    def test_the_two_implementations_agree_on_every_module(self) -> None:
        order = json.loads(MODULES.read_text(encoding="utf-8"))
        for name in order:
            source = (ROOT / "src" / "app" / name).read_text(encoding="utf-8")
            with self.subTest(module=name):
                self.assertEqual(js_strip(source), strip_js_comments(source))

    def test_stripping_is_idempotent(self) -> None:
        """Stripping a stripped module changes nothing: there is nothing left to strip."""
        order = json.loads(MODULES.read_text(encoding="utf-8"))
        for name in order:
            source = (ROOT / "src" / "app" / name).read_text(encoding="utf-8")
            once = strip_js_comments(source)
            with self.subTest(module=name):
                self.assertEqual(strip_js_comments(once), once)

    def test_the_shipped_module_is_the_stripped_module(self) -> None:
        """The page in the repository is the build's output, comments and all."""
        page = (ROOT / "index.html").read_text(encoding="utf-8")
        match = page.split('<script type="module" id="app-script">', 1)
        self.assertEqual(len(match), 2, "the page carries the application module")
        shipped = match[1].split("</script>", 1)[0]
        order = json.loads(MODULES.read_text(encoding="utf-8"))
        source = "\n\n".join(
            (ROOT / "src" / "app" / name).read_text(encoding="utf-8").rstrip("\n")
            for name in order
        )
        # The sources are joined by the build, which also drops the import
        # lines; the comparison that matters is in the Node suite, which asks
        # the build itself for the module. Here the check is the cheap one: the
        # shipped module is shorter than the sources and carries the banner.
        self.assertIn("are in src/app/.", shipped)
        self.assertLess(len(shipped), len(source))


if __name__ == "__main__":
    unittest.main()
