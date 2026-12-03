#!/usr/bin/env python3
"""Cross-document checks for the v1.1.0 planning package (docs/v1.1.0).

Read-only. Exit code 0 when no ERROR is found; WARN items need manual review.
Run: python3 docs/v1.1.0/evidence/check_planning_package.py
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.dirname(HERE)                       # docs/v1.1.0
REPO = os.path.abspath(os.path.join(DOCS, "..", ".."))

DOC_FILES = [
    "ROADMAP_V1.1.0.md", "PRODUCT_SPEC_V1.1.0.md", "ARCHITECTURE_PROPOSAL_V1.1.0.md",
    "TECHNICAL_DEBT_AUDIT.md", "PERFORMANCE_AUDIT.md", "UX_ACCESSIBILITY_AUDIT.md",
    "CONTENT_QUALITY_PLAN.md", "RISK_REGISTER.md", "DECISIONS_PENDING.md",
]
REQUIRED = DOC_FILES + ["evidence/REQUIREMENTS_TRACEABILITY.md",
                        "evidence/benchmarks/README.md",
                        "evidence/benchmarks/payload_breakdown.mjs",
                        "evidence/benchmarks/prototype_tasks.mjs",
                        "evidence/benchmarks/results/payload_breakdown.json",
                        "evidence/benchmarks/results/prototype_tasks.json",
                        "evidence/prototypes/proto-a-stacked.html",
                        "evidence/prototypes/proto-b-two-column.html",
                        "evidence/prototypes/proto-c-wizard.html",
                        "evidence/prototypes/common.css"]

errors, warns = [], []
def err(m): errors.append(m)
def warn(m): warns.append(m)

def read(rel):
    with open(os.path.join(DOCS, rel), encoding="utf-8") as f:
        return f.read()

# 1. Files exist
for rel in REQUIRED:
    if not os.path.exists(os.path.join(DOCS, rel)):
        err(f"missing file: docs/v1.1.0/{rel}")

texts = {}
for rel in DOC_FILES + ["evidence/REQUIREMENTS_TRACEABILITY.md"]:
    if os.path.exists(os.path.join(DOCS, rel)):
        texts[rel] = read(rel)

# 2. DP IDs: definitions unique; every reference is defined
dp_text = texts.get("DECISIONS_PENDING.md", "")
dp_defs = re.findall(r"^## (DP-\d+[a-z]?) ", dp_text, re.M)
for d in sorted(set(dp_defs)):
    if dp_defs.count(d) > 1:
        err(f"duplicate DP definition: {d}")
dp_defined = set(dp_defs) | set(re.findall(r"^\| (DP-\d+[a-z]?) \|", dp_text, re.M))
dp_refs = {}
for rel, t in texts.items():
    for m in re.findall(r"DP-\d+[a-z]?", t):
        dp_refs.setdefault(m, set()).add(rel)
for d, where in sorted(dp_refs.items()):
    if d not in dp_defined:
        err(f"{d} referenced in {sorted(where)} but not defined in DECISIONS_PENDING.md")

# 3. R IDs: unique table rows; every reference defined
rr = texts.get("RISK_REGISTER.md", "")
r_rows = re.findall(r"^\| (R-\d+) \|", rr, re.M)
for r in sorted(set(r_rows)):
    if r_rows.count(r) > 1:
        err(f"duplicate risk ID: {r}")
r_refs = {}
for rel, t in texts.items():
    for m in re.findall(r"\bR-\d+\b", t):
        r_refs.setdefault(m, set()).add(rel)
for r, where in sorted(r_refs.items()):
    if r not in r_rows:
        err(f"{r} referenced in {sorted(where)} but not in RISK_REGISTER.md")

# 4. Traceability: every answer 1..80 exactly once; statuses valid
tr = texts.get("evidence/REQUIREMENTS_TRACEABILITY.md", "")
tr_rows = re.findall(r"^\| (\d+) \| ", tr, re.M)
for n in range(1, 81):
    c = tr_rows.count(str(n))
    if c != 1:
        err(f"traceability: answer {n} appears {c} times (expected 1)")
for n in tr_rows:
    if not (1 <= int(n) <= 80):
        err(f"traceability: unexpected answer number {n}")
for n in range(2, 39):
    if not re.search(rf"^\| {n} \|.*Unavailable \(DP-20\)\s*\|$", tr, re.M | re.I):
        err(f"traceability: answer {n} must be marked unavailable")
if not re.search(r"^\| 80 \|.*Unavailable \(DP-20\)\s*\|$", tr, re.M | re.I):
    err("traceability: answer 80 must be marked unavailable")
# every answer number cited in docs must be in the matrix
cited = set()
for t in texts.values():
    for grp in re.findall(r"answers? ((?:\d+(?:[–-]\d+)?(?:, | and | or )?)+)", t):
        for a, b in re.findall(r"(\d+)(?:[–-](\d+))?", grp):
            lo = int(a); hi = int(b) if b else lo
            cited.update(range(lo, hi + 1))
for n in sorted(cited):
    if 1 <= n <= 80 and n not in map(int, tr_rows):
        err(f"answer {n} cited in documents but missing from traceability matrix")
    if n > 80:
        err(f"answer {n} cited but outside 1–80")

# 5. Links and backticked repo paths resolve
link_re = re.compile(r"\]\(([^)\s]+)\)")
path_re = re.compile(r"`((?:docs/|evidence/|scripts/|tests/|data/|\.github/)?[\w./-]+\.(?:md|js|mjs|py|html|json|css|yml|yaml))`")
for rel, t in texts.items():
    base = os.path.dirname(os.path.join(DOCS, rel))
    for tgt in link_re.findall(t):
        if tgt.startswith(("http://", "https://", "#", "mailto:")):
            continue
        p = tgt.split("#")[0]
        if not p:
            continue
        if not (os.path.exists(os.path.join(base, p)) or os.path.exists(os.path.join(REPO, p))):
            err(f"{rel}: broken link {tgt}")
    for p in set(path_re.findall(t)):
        if p.startswith("/"):
            continue  # URL path, e.g. /.well-known/assetlinks.json (served by the site, not a repo file)
        cands = [os.path.join(DOCS, p), os.path.join(REPO, p), os.path.join(DOCS, "evidence", p), base and os.path.join(base, p)]
        if not any(os.path.exists(c) for c in cands):
            # planned-but-absent files must be labelled as planned on the same line
            line = next((l for l in t.split("\n") if f"`{p}`" in l), "")
            if re.search(r"planned|to be created|not yet|proposed", line, re.I):
                warn(f"{rel}: planned file not present yet: {p}")
            else:
                err(f"{rel}: referenced path does not exist: {p}")

# 6. Forbidden or contradictory statements
NEGATION = re.compile(r"\b(not|no|never|declined|decline|only|unless|optional|proposal|rejected|neither|without|alone)\b", re.I)

def grep_all(pattern, label, flags=re.I):
    for rel, t in texts.items():
        for i, line in enumerate(t.split("\n"), 1):
            if re.search(pattern, line, flags) and not NEGATION.search(line):
                warn(f"{rel}:{i}: {label}: {line.strip()[:140]}")

grep_all(r"last[- ]write[- ]wins.*(universal|all data|everything)", "universal LWW (must not be used)")
grep_all(r"school.*(required|mandatory)", "school described as required (answer C: must be proposal)")
grep_all(r"stress[- ]test|soak test", "stress campaign mention: confirm not a mandatory gate")
grep_all(r"axe[- ]core alone|axe.*(conformance|compliant)", "accessibility conformance claimed from axe alone")
grep_all(r"(close|closing|merge).{0,20}#?90|#90.{0,30}(close|merge)", "PR #90 action mention: confirm it is 'keep open'")
grep_all(r"(sync|IELTS|TOEFL|VSTEP|cloud).{0,60}(deferred|out of scope|not in v1\.1\.0)", "in-scope item described as deferred/out of scope")
grep_all(r"Phase 1 planning only", "stale status phrase")
grep_all(r"PR #102 (is|was) (corrected|modified)", "PR #102 described as modified")
grep_all(r"\b(no|not) (verified|verifiable)\b.*\bverified\b", "possible contradictory verification wording")

# 7. Roadmap workstream IDs defined and referenced
rm = texts.get("ROADMAP_V1.1.0.md", "")
ws_def = set(re.findall(r"^- \*\*([A-F]\d[a-z]?) ", rm, re.M))
ws_ref = set(re.findall(r"\b([A-F]\d[a-z]?)\b(?= (?:workstream|gate|track))", rm))
for w in sorted(ws_ref - ws_def):
    warn(f"ROADMAP: workstream {w} referenced but not defined as a bullet")

# 8. Phase exit gates: each phase names an exit criterion
for ph in "ABCDEF":
    if not re.search(rf"^### Phase {ph} —", rm, re.M):
        err(f"ROADMAP: Phase {ph} section missing")

print(f"Checked {len(texts)} documents. Errors: {len(errors)}. Warnings for manual review: {len(warns)}.")
for e in errors:
    print("ERROR:", e)
for w in warns:
    print("WARN:", w)
sys.exit(1 if errors else 0)
