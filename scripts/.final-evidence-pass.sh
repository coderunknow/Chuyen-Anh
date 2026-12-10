#!/usr/bin/env bash
# Final evidence pass for branch arena/55bace8b-chuyen-anh.
#
# Runs one job at a time on an otherwise idle machine, against the committed
# build, so no two jobs contend for the two vCPUs. A previous batch was
# discarded because a perf measurement overlapped the mutation matrix.
#
# The 30-minute soak runs first (it is the last long job and must see an idle
# machine); everything else follows in increasing cost order.
set -u
cd /home/user/Chuyen-Anh || exit 1
export BROWSER_EXECUTABLE=/tmp/chromium
export LD_LIBRARY_PATH=/tmp/al2023/lib
STATUS=/tmp/logs/final2.status
: > "$STATUS"
step() { echo "$1=$2" >> "$STATUS"; }

wait_idle() {
  # Wait until no perf/browser/mutation process of this repo is running.
  for _ in $(seq 1 120); do
    if ! pgrep -f 'perf_protocol|perf_trace_startup|perf_interaction_latency|perf_ab_page_boot|perf_ab_node_parse|perf_ab_exam_open|perf_exam_soak|mutation_critical_paths|a11y-wcag22-gate' >/dev/null; then
      return 0
    fi
    sleep 5
  done
  return 1
}

wait_idle || { echo "still busy" >> "$STATUS"; exit 1; }

node scripts/perf_exam_soak.mjs --soak-minutes 30 --sample-seconds 60 \
  --json docs/perf/PERF_EXAM_SOAK_PHASE_A.json > /tmp/logs/f_soak.log 2>&1
step soak $?

node scripts/perf_protocol.mjs --runs 10 \
  --json docs/perf/PERF_BASELINE_PHASE_A.json > /tmp/logs/f_protocol.log 2>&1
step protocol $?

node scripts/perf_trace_startup.mjs --runs 10 \
  --json docs/perf/PERF_TRACE_STARTUP_PHASE_A.json > /tmp/logs/f_trace.log 2>&1
step trace $?

node scripts/perf_interaction_latency.mjs --runs 10 \
  --json docs/perf/PERF_INTERACTION_LATENCY_PHASE_A.json > /tmp/logs/f_interaction.log 2>&1
step interaction $?

node scripts/perf_ab_node_parse.mjs /tmp/baseline_51d49eb.html index.html --samples 21 \
  --json docs/perf/PERF_AB_NODE_PARSE_PHASE_A.json > /tmp/logs/f_ab1.log 2>&1
step node_parse $?

node scripts/perf_ab_page_boot.mjs /tmp/baseline_51d49eb.html index.html --samples 31 \
  --json docs/perf/PERF_AB_PAGE_BOOT_PHASE_A.json > /tmp/logs/f_ab2.log 2>&1
step page_boot $?

node --expose-gc scripts/perf_ab_exam_open.mjs /tmp/baseline_51d49eb.html index.html --samples 31 \
  --json docs/perf/PERF_AB_EXAM_OPEN_PHASE_A.json > /tmp/logs/f_ab3.log 2>&1
step exam_open $?

A11Y_REPORT_DIR=/home/user/Chuyen-Anh/docs/phase-a/evidence \
  node tests/a11y-wcag22-gate.cjs > /tmp/logs/f_a11y.log 2>&1
step a11y $?

node scripts/mutation_critical_paths.mjs \
  --json docs/phase-a/evidence/mutation-critical-paths-after.json > /tmp/logs/f_mutation.log 2>&1
step mutation $?

echo ALLDONE >> "$STATUS"
