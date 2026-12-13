#!/usr/bin/env bash
# Final evidence pass for branch arena/9210d2c0-chuyen-anh.
#
# Runs one job at a time on an otherwise idle machine, against the committed
# build, so no two jobs contend for the two vCPUs. A previous batch was
# discarded because a perf measurement overlapped the mutation matrix.
#
# The 30-minute soak runs first (it is the last long job and must see an idle
# machine); everything else follows in increasing cost order.
#
# Every generator named in scripts/evidence_manifest.py runs here, so the
# manifest can be re-written only after each artifact it binds was actually
# regenerated against the shipped build. The A/Bs compare the shipped page
# with the frozen baseline build (origin/main at dde95a9), and the redraw A/B
# compares the two source trees.
set -u
cd /home/user/Chuyen-Anh || exit 1
export BROWSER_EXECUTABLE=/tmp/chromium
export LD_LIBRARY_PATH=/tmp/al2023/lib
BASELINE_HTML=/home/user/index.html.baseline-dde95a9
BASELINE_TREE=/tmp/baseline-dde95a9
STATUS=/tmp/logs/final3.status
mkdir -p /tmp/logs
: > "$STATUS"
# The ledger decides the result of the pass. Every step records its own
# status, and a step that failed still lets the remaining steps run - their
# output is what says what went wrong - but the pass itself has to report
# the failure. The script used to end with ALLDONE whatever the steps said,
# so a pass whose measurement never wrote its artifact reported success, and
# the evidence was bound to an artifact that was not regenerated.
FAILED=0
step() {
  echo "$1=$2" >> "$STATUS"
  if [ "$2" -ne 0 ]; then FAILED=$((FAILED + 1)); fi
}

wait_idle() {
  # Wait until no perf/browser/mutation process of this repo is running.
  for _ in $(seq 1 120); do
    if ! pgrep -f 'perf_protocol|perf_trace_startup|perf_interaction_latency|perf_ab_page_boot|perf_ab_node_parse|perf_ab_exam_open|perf_ab_render_latency|perf_ab_redraw_path|perf_exam_soak|mutation_critical_paths|a11y-wcag22-gate' >/dev/null; then
      return 0
    fi
    sleep 5
  done
  return 1
}

wait_idle || { echo "still busy" >> "$STATUS"; exit 1; }

node scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60 \
  --json docs/perf/PERF_EXAM_SOAK_PHASE_A.json > /tmp/logs/g_soak.log 2>&1
step soak $?

node scripts/perf_protocol.mjs --runs 10 \
  --json docs/perf/PERF_BASELINE_PHASE_A.json > /tmp/logs/g_protocol.log 2>&1
step protocol $?

node scripts/perf_trace_startup.mjs --runs 10 \
  --json docs/perf/PERF_TRACE_STARTUP_PHASE_A.json > /tmp/logs/g_trace.log 2>&1
step trace $?

node scripts/perf_interaction_latency.mjs --runs 10 \
  --json docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json > /tmp/logs/g_interaction.log 2>&1
step interaction $?

node scripts/perf_ab_node_parse.mjs "$BASELINE_HTML" index.html --samples 21 \
  --json docs/perf/PERF_AB_NODE_PARSE_PHASE_A.json > /tmp/logs/g_ab1.log 2>&1
step node_parse $?

node scripts/perf_ab_page_boot.mjs "$BASELINE_HTML" index.html --samples 31 \
  --json docs/perf/PERF_AB_PAGE_BOOT_PHASE_A.json > /tmp/logs/g_ab2.log 2>&1
step page_boot $?

node --expose-gc scripts/perf_ab_exam_open.mjs "$BASELINE_HTML" index.html --samples 31 \
  --json docs/perf/PERF_AB_EXAM_OPEN_PHASE_A.json > /tmp/logs/g_ab3.log 2>&1
step exam_open $?

# Seven rounds, not three: the three-round run reported a difference that the
# seven-round run could not reproduce, and the noise floor of three rounds is
# wider than the difference it reported. The seven-round protocol is the one
# the committed artifact was measured with.
node scripts/perf_ab_render_latency.mjs "$BASELINE_HTML" index.html --rounds 7 --runs 10 \
  --json docs/perf/PERF_AB_RENDER_LATENCY_2026-12-11.json > /tmp/logs/g_ab4.log 2>&1
step render_latency $?

node scripts/perf_ab_redraw_path.mjs "$BASELINE_TREE" . --samples 21 --iterations 7 \
  --json docs/perf/PERF_AB_REDRAW_PATH_2026-12-12.json > /tmp/logs/g_ab5.log 2>&1
step redraw_path $?

A11Y_REPORT_DIR=/home/user/Chuyen-Anh/docs/phase-a/evidence \
  node tests/a11y-wcag22-gate.cjs > /tmp/logs/g_a11y.log 2>&1
step a11y $?

node scripts/mutation_critical_paths.mjs \
  --json docs/phase-a/evidence/mutation-critical-paths-after.json > /tmp/logs/g_mutation.log 2>&1
step mutation $?

if [ "$FAILED" -ne 0 ]; then
  echo "FAILED=$FAILED" >> "$STATUS"
  exit 1
fi

echo ALLDONE >> "$STATUS"
