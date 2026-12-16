#!/usr/bin/env bash
# Run the real-browser regression suites.
#
# Why a wrapper:
#   * the suites are independent (each starts its own static server on an
#     ephemeral port and launches its own browser), so they can be run one per
#     job or one after another without changing what they prove;
#   * the browser executable has to be found once and exported, so CI, a laptop
#     and the optional @sparticuz/chromium fallback all use the same entry point;
#   * no dependency is added to the app: `playwright-core` is installed by the
#     caller (CI job or a developer) and `index.html` never sees it.
#
# Usage:
#   npm install --no-save --package-lock=false playwright-core@1.55.1 axe-core@4.14.0
#   BROWSER_ENGINE=chromium BROWSER_EXECUTABLE=/usr/bin/google-chrome tests/run-browser-suites.sh
#   tests/run-browser-suites.sh tests/browser-exams.cjs   # just one suite
#
# Without BROWSER_EXECUTABLE on chromium, the suites fall back to @sparticuz/chromium
# or Playwright's installed browser binary.
#
# The default (PART unset) remains the untouched full-suite path: learning, then
# exams, one browser at a time. CI uses five exact source-region shards of the
# learning suite across each engine; part 5 also runs the exam suite once per
# engine. This wrapper generates those files on demand, so local full-suite runs
# do not depend on generated artifacts or change behavior.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$here")"
cd "$root"

if ! node -e "require('playwright-core')" >/dev/null 2>&1; then
  echo "playwright-core is not installed." >&2
  echo "Run: npm install --no-save --package-lock=false playwright-core@1.55.1" >&2
  exit 1
fi

export BROWSER_ENGINE="${BROWSER_ENGINE:-chromium}"

if [ "$BROWSER_ENGINE" = "chromium" ] && [ -z "${BROWSER_EXECUTABLE:-}" ]; then
  for candidate in google-chrome google-chrome-stable chromium chromium-browser chrome; do
    if path="$(command -v "$candidate" 2>/dev/null)"; then
      export BROWSER_EXECUTABLE="$path"
      break
    fi
  done
fi

if [ -n "${BROWSER_EXECUTABLE:-}" ]; then
  echo "browser ($BROWSER_ENGINE): $BROWSER_EXECUTABLE"
else
  echo "browser ($BROWSER_ENGINE): Playwright / @sparticuz/chromium fallback"
fi

if [ "$#" -gt 0 ]; then
  suites=("$@")
elif [ -n "${PART:-}" ]; then
  if [[ ! "$PART" =~ ^[1-5]$ ]]; then
    echo "PART must be an integer from 1 to 5; received: $PART" >&2
    exit 2
  fi
  node scripts/shard_browser_suite.mjs --write tests/.shards
  suites=("tests/.shards/browser-learning.part${PART}.cjs")
  # The full suite's five source regions cover all learning scenarios; the
  # independent exam, hostile-input and PWA offline suites still run once per
  # engine, alongside the last part.
  if [ "$PART" = "5" ]; then
    suites+=("tests/browser-exams.cjs" "tests/browser-pwa.cjs" "tests/browser-hostile-input.cjs" "tests/browser-exam-hostile.cjs" "tests/browser-sec01-learn-hostile.cjs" "tests/browser-sec01-ambiguous-hostile.cjs" "tests/browser-sec01-dashboard-hostile.cjs" "tests/browser-sec01-phrase-hostile.cjs" "tests/browser-sec01-match-hostile.cjs" "tests/browser-sec01-exam-error-hostile.cjs" "tests/browser-sec01-stem-option-hostile.cjs" "tests/browser-availability-report.cjs" "tests/browser-english-ui.cjs" "tests/browser-missed-review.cjs" "tests/browser-review-omission.cjs" "tests/browser-a5-two-tab-save.cjs" "tests/browser-speech.cjs" "tests/browser-exam-clock.cjs" "tests/browser-channel-switch.cjs")
  fi
else
  suites=("tests/browser-learning.cjs" "tests/browser-exams.cjs" "tests/browser-pwa.cjs" "tests/browser-hostile-input.cjs" "tests/browser-exam-hostile.cjs" "tests/browser-sec01-learn-hostile.cjs" "tests/browser-sec01-ambiguous-hostile.cjs" "tests/browser-sec01-dashboard-hostile.cjs" "tests/browser-sec01-phrase-hostile.cjs" "tests/browser-sec01-match-hostile.cjs" "tests/browser-sec01-exam-error-hostile.cjs" "tests/browser-sec01-stem-option-hostile.cjs" "tests/browser-availability-report.cjs" "tests/browser-english-ui.cjs" "tests/browser-missed-review.cjs" "tests/browser-review-omission.cjs" "tests/browser-a5-two-tab-save.cjs" "tests/browser-speech.cjs" "tests/browser-exam-clock.cjs" "tests/browser-channel-switch.cjs")
fi

# Every requested suite must exist: a typo in a CI matrix value must fail the
# job, not silently run nothing and report success.
for suite in "${suites[@]}"; do
  if [ ! -f "$suite" ]; then
    echo "no such browser suite: $suite" >&2
    exit 1
  fi
done

for suite in "${suites[@]}"; do
  echo "---- $suite ($BROWSER_ENGINE)"
  if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
    echo "::group::$suite ($BROWSER_ENGINE)"
  fi
  if node --trace-deprecation "$suite"; then
    status=0
  else
    status=$?
  fi
  if [ "${GITHUB_ACTIONS:-}" = "true" ]; then
    echo "::endgroup::"
  fi
  if [ "$status" -ne 0 ]; then
    echo "::error title=Browser suite failure::$suite failed on $BROWSER_ENGINE (exit code $status)"
    exit "$status"
  fi
done

echo "browser suite(s) passed on $BROWSER_ENGINE: ${suites[*]}"
