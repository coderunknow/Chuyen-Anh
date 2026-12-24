#!/bin/bash
# Mutation evidence for the PR #121 P1 fixes (T-02, T-03, T-05). For each mutant, the named source line is
# changed, the named Node suites run, and the file is restored from a saved copy. A mutant is "killed" when at
# least one suite fails. The restore is verified byte for byte, and the script exits non-zero if any mutant
# survives or the restore does not match.
#
# Usage: scripts/mutate_pr121.sh  (from the repository root)
set -u
cd "$(dirname "$0")/.." || exit 2

run_mutant() {
  local label="$1" file="$2" from="$3" to="$4"
  shift 4
  local backup
  backup="$(mktemp)"
  cp "$file" "$backup"
  python3 - "$file" "$from" "$to" <<'PY'
import sys
path, old, new = sys.argv[1], sys.argv[2], sys.argv[3]
text = open(path, encoding="utf-8").read()
count = text.count(old)
if count != 1:
    sys.exit(f"mutant target must occur exactly once, found {count}: {old!r}")
open(path, "w", encoding="utf-8").write(text.replace(old, new, 1))
PY
  if [ $? -ne 0 ]; then cp "$backup" "$file"; rm -f "$backup"; echo "ERROR $label: target not found"; return 2; fi
  local out fails
  out="$(timeout 600 node --test "$@" 2>&1)"
  fails="$(printf '%s\n' "$out" | grep -E '^# fail ' | awk '{print $3}')"
  cp "$backup" "$file"
  if ! cmp -s "$backup" "$file"; then echo "ERROR $label: restore mismatch"; rm -f "$backup"; return 3; fi
  rm -f "$backup"
  if [ -n "$fails" ] && [ "$fails" -gt 0 ]; then
    echo "KILLED   $label: $fails failing test(s) in $file"
    return 0
  fi
  echo "SURVIVED $label: no suite failed for $file"
  return 1
}

status=0
run_mutant "T-03 corrections keyed by the mock id" src/app/exam/exam-view.js \
  "const effectiveKeys = examApplyCorrections(rawKeys, examResults.corrections, record.id, owners);" \
  "const effectiveKeys = examApplyCorrections(rawKeys, examResults.corrections, record.id, null);" \
  tests/exam-mock-persistence.test.mjs tests/exam-view-controller.test.mjs tests/t06-scorable-population.test.mjs || status=1

run_mutant "T-02 listening transcript not kept per item" src/app/exam/mock-screen.js \
  "transcripts.set(question.id, transcriptByRecord.get(pool.recordId));" \
  "transcripts.set(question.id, '');" \
  tests/exam-mock-persistence.test.mjs tests/exam-mock-screen.test.mjs tests/mock-composition.test.mjs || status=1

run_mutant "T-05 award dropped on the no-history path" src/app/domain/scheduler.js \
  "    if (xpAwards > 0) fresh.xpAwards = xpAwards;" \
  "    // mutant: award not carried" \
  tests/xp-award-persistence.test.mjs tests/recall-xp.test.mjs || status=1

run_mutant "T-01 mock record has no content hash" src/app/exam/mock-screen.js \
  "    contentSha256: mockContentSha256(composed, pools)," \
  "    contentSha256: ''," \
  tests/exam-mock-persistence.test.mjs tests/exam-mock-screen.test.mjs || status=1

run_mutant "T-04 answer phrase rendered before reveal" src/app/app/listening-view.js \
  "    const phrase = revealed" \
  "    const phrase = true" \
  tests/listening-view.test.mjs || status=1

exit $status
