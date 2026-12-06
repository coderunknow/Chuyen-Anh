#!/usr/bin/env python3
"""Reproducible probes behind the rev-3 audit findings (read-only).

Writes docs/v1.1.0/evidence/audit/audit_probe_results.json. Each number is
recomputed from the repository; nothing is copied from prose.
Run from the repository root: python3 docs/v1.1.0/evidence/audit/audit_probe.py
"""
import collections, json, os, re, subprocess

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
OUT = os.path.join(os.path.dirname(__file__), "audit_probe_results.json")

def load(rel):
    with open(os.path.join(REPO, rel), encoding="utf-8") as f:
        return f.read()

html = load("index.html")
lines = html.split("\n")
app_start = next(i for i, l in enumerate(lines) if 'id="app-script"' in l) + 1  # 1-based line after tag
app_end = next(i for i in range(app_start, len(lines)) if lines[i].strip() == "</script>") + 1
app = "\n".join(lines[app_start:app_end - 1])
app_lines = app.split("\n")

def app_line_of(pattern):
    for i, l in enumerate(app_lines):
        if re.search(pattern, l):
            return app_start + i + 1  # 1-based index.html line number
    return None

probe = {"repository_head_note": "results recomputed from the working tree"}

# 1. Payload and app-script size
probe["index_html_bytes"] = os.path.getsize(os.path.join(REPO, "index.html"))
probe["app_script_lines"] = len(app_lines)

# 2. CEFR evidence in data/vocabulary.json (headword senses)
vocab = json.loads(load("data/vocabulary.json"))
senses = [s for it in vocab for s in (it.get("senses") or [])]
probe["cefr"] = {
    "headwords": len(vocab),
    "senses": len(senses),
    "evidence_counts": dict(collections.Counter(s["evidence"] for s in senses)),
    "cefr_counts": dict(collections.Counter(s["cefr"] for s in senses)),
    "needs_independent_validation": sum(1 for s in senses if s.get("needsIndependentValidation")),
    "confidence_counts": dict(collections.Counter(s["confidence"] for s in senses)),
}

# 3. innerHTML sites and whether the same line interpolates without escapeHtml
inner = [(i, l) for i, l in enumerate(app_lines) if "innerHTML" in l]
probe["innerhtml_sites_in_app_script"] = len(inner)
probe["innerhtml_lines_with_interpolation_without_escape_on_same_line"] = sum(
    1 for _, l in inner if "${" in l and "escapeHtml" not in l)

# 4. Exam timer wiring: definitions versus call sites in the app script
for name in ["createExamAttempt", "examClockState", "sanitizeExamAttempt"]:
    sites = [app_start + i + 1 for i, l in enumerate(app_lines) if re.search(rf"\b{name}\(", l)]
    probe[f"call_sites_{name}"] = sites
probe["exam_timer_definition_line"] = app_line_of(r"export function createExamAttempt")
probe["unit_test_references_examClockState"] = len(re.findall(
    r"examClockState", load("tests/static-app.test.js")))

# 5. Learn-session timer: where expiry ends a session
probe["learn_session_expiry_lines"] = [app_start + i + 1 for i, l in enumerate(app_lines)
                                       if re.search(r"sessionStats\.expired = true|finishSession\(\{ expired: true", l)]

# 6. Import validator location and the fail-whole-file behaviour
probe["validateImportPayload_line"] = app_line_of(r"export function validateImportPayload")
probe["import_progress_loop_throws_before_id_filter"] = bool(re.search(
    r"if \(!value \|\| typeof value !== 'object' \|\| !VALID_STATES\.has\(value\.state\)\) throw",
    app))

# 7. Service worker / manifest presence
probe["service_worker_registration_refs"] = len(re.findall(r"serviceWorker", app))
probe["manifest_link_in_index_html"] = bool(re.search(r'rel="manifest"', html))

# 8. Storage keys and version suffixes
keys = sorted(set(re.findall(r"'(chuyen-anh\.[a-z-]+\.v\d+)'", app)))
probe["storage_keys"] = keys

# 9. Exam-data test coupling: how tests obtain the app
probe["tests_load_app_from_inline_script"] = [
    f for f in ["tests/static-app.test.js", "tests/critical-path-invariants.test.js", "tests/exam-scoring.test.js"]
    if "app-script" in load(f)]

# 10. Repro of the import defect (runs the node script)
try:
    out = subprocess.run(["node", "docs/v1.1.0/evidence/audit/repro_import_validation.mjs"],
                         cwd=REPO, capture_output=True, text=True, timeout=120)
    probe["import_repro_stdout"] = out.stdout.strip().split("\n")
except Exception as e:  # pragma: no cover
    probe["import_repro_stdout"] = [f"not run: {e}"]

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(probe, f, ensure_ascii=False, indent=2)
print(json.dumps({k: probe[k] for k in ["cefr", "innerhtml_sites_in_app_script", "call_sites_createExamAttempt",
                                        "call_sites_examClockState", "validateImportPayload_line",
                                        "service_worker_registration_refs", "import_repro_stdout"]},
                 ensure_ascii=False, indent=1))
