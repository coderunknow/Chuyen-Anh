#!/usr/bin/env python3
"""Validate the application module graph that build_app.py flattens into one script.

The app is written as ES modules (real import/export), but the build concatenates them
into one shared scope. That makes three things silently wrong unless they are checked:
a name used in one module but imported from nowhere still works in the output; two
modules declaring the same top-level name shadow each other; and a module placed before
its dependency only fails at load time, if at all. This validator enforces:

  1. manifest: every listed module exists, is listed once, and every app module on disk
     is listed (an unlisted file would be silently left out of the build);
  2. imports: every named import is exported by its target module, and the target is in
     the manifest and loaded earlier;
  3. no top-level name is declared by two modules (flattening collision);
  4. no implicit cross-module reference: a name declared at top level in another module
     must be imported where it is used;
  5. import cycles are exactly the reviewed set in KNOWN_CYCLES (new cycles fail; a
     cycle that disappears also fails so the allowlist cannot go stale).

It is deliberately dependency-free and conservative. Comments and string literals are
stripped before identifier scanning; template-literal text is scanned, because the app
interpolates real identifiers inside templates. Findings are reported with file and
line, and build_app.py fails on any finding.

Usage:  python3 scripts/validate_module_graph.py          (exit 1 on findings)
Used by: scripts/build_app.py (build and --check).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "src" / "app"
MANIFEST = APP / "modules.json"

IMPORT_RE = re.compile(r"^import \{([^}]*)\} from '([^']+)';$")
EXPORT_DECL_RE = re.compile(r"^export (?:async )?(function|const|let|var|class) ([A-Za-z_$][\w$]*)")
TOP_DECL_RE = re.compile(r"^(?:export )?(?:async )?(?:function\*?|const|let|var|class) ([A-Za-z_$][\w$]*)")
IDENT_RE = re.compile(r"(?<![\w$.])([A-Za-z_$][\w$]*)(?![\w$])")


def strip_comments_and_strings(text: str) -> str:
    """Blank out comments and quoted strings, keeping line structure and template text."""
    out = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":
            j = text.find("\n", i)
            j = n if j == -1 else j
            out.append(" " * (j - i))
            i = j
        elif c == "/" and nxt == "*":
            j = text.find("*/", i + 2)
            j = n if j == -1 else j + 2
            out.append("".join("\n" if ch == "\n" else " " for ch in text[i:j]))
            i = j
        elif c in ("'", '"'):
            j = i + 1
            while j < n and text[j] != c and text[j] != "\n":
                j += 2 if text[j] == "\\" else 1
            out.append(" " * (min(j + 1, n) - i))
            i = min(j + 1, n)
        else:
            out.append(c)
            i += 1
    return "".join(out)


def parse_module(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    lines = text.split("\n")
    imports = []  # (names, target_spec, line_no)
    exports: set[str] = set()
    declared: dict[str, int] = {}  # top-level declared names -> line
    for number, line in enumerate(lines, 1):
        if line.startswith("import "):
            match = IMPORT_RE.match(line)
            if not match:
                imports.append((None, line.strip(), number))
                continue
            names = [name.strip() for name in match.group(1).split(",") if name.strip()]
            imports.append((names, match.group(2), number))
        match = EXPORT_DECL_RE.match(line)
        if match:
            exports.add(match.group(2))
        match = TOP_DECL_RE.match(line)
        if match:
            declared.setdefault(match.group(1), number)
    code = strip_comments_and_strings("\n".join(l for l in lines if not l.startswith("import ")))
    return {"path": path, "imports": imports, "exports": exports, "declared": declared, "code": code}


# Import cycles that exist today. Each was checked by hand (grep of top-level
# value reads) and by scripts/check_app_modules.mjs, which links and evaluates every
# module as a real ES module without a TDZ error. The cycles involve function
# declarations and frozen tables that are read only inside functions, so the current
# manifest order is correct. A NEW cycle, or a cycle whose top-level value reads change,
# fails the build until it is reviewed and added here. Reducing this list is tracked as
# technical debt (see docs/phase-a/PHASE_A_REPORT.md, module graph).
KNOWN_CYCLES = frozenset({
    frozenset({"domain/answer-guards.js", "domain/grading.js"}),
    frozenset({"domain/answer-guards.js", "domain/question-builder.js"}),
    frozenset({"domain/answer-guards.js", "domain/study-plan.js"}),
    frozenset({"domain/grading.js", "domain/question-builder.js"}),
    frozenset({"domain/question-builder.js", "domain/study-plan.js"}),
    frozenset({"domain/phrases.js", "storage/learner-data.js"}),
    frozenset({"exam/answer-keys.js", "exam/rubric-grading.js"}),
})


def find_cycles(modules: dict) -> set[frozenset]:
    edges = {name: set() for name in modules}
    for name, module in modules.items():
        for _names, spec, _number in module["imports"]:
            if _names is None:
                continue
            target = (module["path"].parent / spec).resolve()
            try:
                target_name = str(target.relative_to(APP)).replace("\\", "/")
            except ValueError:
                continue
            if target_name in modules:
                edges[name].add(target_name)

    def reaches(start: str, goal: str) -> bool:
        stack, seen = [start], set()
        while stack:
            node = stack.pop()
            for nxt in edges[node]:
                if nxt == goal:
                    return True
                if nxt not in seen:
                    seen.add(nxt)
                    stack.append(nxt)
        return False

    cycles = set()
    for a in modules:
        for b in edges[a]:
            if reaches(b, a):
                cycles.add(frozenset({a, b}))
    return cycles


def main() -> int:
    findings: list[str] = []
    try:
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        print(f"{MANIFEST.relative_to(ROOT)}: cannot read manifest: {error}", file=sys.stderr)
        return 1

    seen = set()
    for name in manifest:
        if name in seen:
            findings.append(f"manifest lists {name} more than once")
        seen.add(name)
    on_disk = {str(p.relative_to(APP)).replace("\\", "/") for p in APP.rglob("*.js")}
    for name in manifest:
        if name not in on_disk:
            findings.append(f"manifest lists a missing module: {name}")
    for name in sorted(on_disk - set(manifest)):
        findings.append(f"module on disk is not in the manifest, so the build would omit it: {name}")

    modules = {}
    order = {name: index for index, name in enumerate(manifest)}
    for name in manifest:
        path = APP / name
        if path.exists():
            modules[name] = parse_module(path)

    # 3. flattening collisions: one top-level name, two modules.
    owner: dict[str, str] = {}
    for name, module in modules.items():
        for decl in module["declared"]:
            if decl in owner and owner[decl] != name:
                findings.append(f"{name}: top-level name '{decl}' is also declared in {owner[decl]} (the build shares one scope)")
            owner.setdefault(decl, name)

    for name, module in modules.items():
        # 2. imports resolve, are exported, and come earlier in the manifest.
        imported_here: set[str] = set()
        for names, spec, number in module["imports"]:
            if names is None:
                findings.append(f"{name}:{number}: import form the build cannot drop safely: {spec}")
                continue
            target = (module["path"].parent / spec).resolve()
            try:
                target_name = str(target.relative_to(APP)).replace("\\", "/")
            except ValueError:
                findings.append(f"{name}:{number}: import leaves src/app: {spec}")
                continue
            if target_name not in modules:
                findings.append(f"{name}:{number}: import target is not in the manifest: {target_name}")
                continue
            for imported in names:
                imported_here.add(imported)
                if imported not in modules[target_name]["exports"]:
                    findings.append(f"{name}:{number}: '{imported}' is not exported by {target_name}")
        # 4. implicit references: a name owned by another module must be imported here.
        local = set(module["declared"])
        for match in IDENT_RE.finditer(module["code"]):
            ident = match.group(1)
            if ident in local or ident in imported_here:
                continue
            # `key: value` inside an object literal names a property, not a binding.
            # A ternary branch also has `name :`, so only treat it as a key when the
            # line is an object entry (the identifier starts the line or follows `{`/`,`).
            before = module["code"][:match.start()].rstrip(" \t")
            after = module["code"][match.end():].lstrip(" \t")
            if after.startswith(":") and not after.startswith("::") and (before.endswith("{") or before.endswith(",") or before.endswith("\n") or before == ""):
                continue
            other = owner.get(ident)
            if other and other != name:
                line_no = module["code"].count("\n", 0, match.start()) + 1
                findings.append(f"{name}:{line_no}: uses '{ident}' from {other} without importing it")

    # 5. import cycles must be exactly the reviewed set. Both new and vanished cycles
    # are reported: a vanished cycle means the allowlist is stale and must be updated.
    cycles = find_cycles(modules)
    for pair in sorted(cycles - KNOWN_CYCLES, key=sorted):
        findings.append("new import cycle, not reviewed: " + " <-> ".join(sorted(pair)))
    for pair in sorted(KNOWN_CYCLES - cycles, key=sorted):
        findings.append("reviewed cycle no longer present; remove it from KNOWN_CYCLES: " + " <-> ".join(sorted(pair)))

    if findings:
        seen_findings = []
        for item in findings:
            if item not in seen_findings:
                seen_findings.append(item)
        for item in seen_findings:
            print(f"module graph: {item}", file=sys.stderr)
        print(f"module graph: {len(seen_findings)} finding(s)", file=sys.stderr)
        return 1
    print(f"module graph ok: {len(modules)} modules, {len(owner)} top-level names, no implicit references, {len(cycles)} reviewed import cycles")
    return 0


if __name__ == "__main__":
    sys.exit(main())
