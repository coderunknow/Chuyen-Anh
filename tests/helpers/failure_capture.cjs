'use strict';

// Failure-capture hook for the browser suites.
//
// Why this is a file of its own rather than a function inside `browser-learning.cjs`: the
// shipped hook has to be what the tests exercise. When this logic lived only inside the
// suite, a behavioural test had to re-implement it, and a change here (a `catch` that
// reported a closed target as a crash, a missing `finally`) would have been invisible to
// that copy. The same reasoning is recorded at the top of `bounded_scenario.cjs`.
//
// What run 47028583473's log left open, and what settles it:
//
//   failure screenshot written to /home/runner/work/_temp/browser-shots
//   could not capture a failure screenshot: page.screenshot: Target page, context or browser has been closed
//   locator.waitFor: Timeout 30000ms exceeded.
//
// One failure produced two capture lines. The fresh-world catch photographs the page
// *before* its `finally` closes that scenario's browser (the first line), then `main()`'s
// catch runs the hook again after the close and the screenshot throws (the second line),
// and only then is the scenario error printed. So the second line is an artifact of the
// retry, not evidence of a crash - but written the way it was, it read exactly like one,
// and `docs/phase-a/RT04_ROOT_CAUSE.md` records that the cause "could not be separated
// from a crash" for want of this distinction. A closed target is therefore a *named skip*
// here, never `could not capture ...`.
//
// Two consequences follow from the same fact and are both worth keeping: the first
// capture succeeding means the page was alive and photographable when the scenario
// failed, so the failure was a render or boot failure rather than the browser dying; and
// because `main()`'s retry can never succeed after that close, a screenshot written once
// is reported as already written instead of being attempted a second time.

const fs = require('node:fs');
const path = require('node:path');

// Playwright words the same condition three ways depending on which of the page, its
// context or the browser has gone. All of them mean "there is nothing left to
// photograph", which is a normal outcome of the retry above and not a diagnostic failure.
const CLOSED_TARGET = /(Target page, context or browser has been closed|Target page.*closed|Target closed|browser has been closed|page has been closed|context has been closed)/i;

function noteFile(engine) {
  return `learning-${engine}-no-screenshot.txt`;
}

/**
 * Build the capture hook. State (whether a screenshot was already written for this
 * failure) belongs to the hook, not to the caller, because the caller that retries is
 * `main()`'s catch and it has no idea a capture already happened.
 *
 * @param {{getDir: () => string|undefined, getEngine: () => string, getPage: () => any, log?: (line: string) => void}} deps
 * @returns {(args?: {dir?: string, engine?: string, page?: any}) => Promise<{status: string, line: string, path?: string}>}
 */
function createFailureCapture({ getDir, getEngine, getPage, log }) {
  const emit = typeof log === 'function' ? log : line => console.error(line);
  let writtenTo = null;

  async function skip(reason, dir, engine) {
    const line = `failure screenshot skipped: ${reason}`;
    if (dir) {
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, noteFile(engine)), `${reason}\n`);
      } catch { /* the log line already carries the reason */ }
    }
    emit(line);
    return { status: 'skipped', line, reason };
  }

  return async function captureFailureScreenshot(overrides = {}) {
    const dir = 'dir' in overrides ? overrides.dir : getDir();
    const engine = ('engine' in overrides ? overrides.engine : getEngine()) || 'chromium';
    const page = 'page' in overrides ? overrides.page : getPage();

    if (!dir) {
      const line = 'failure screenshot skipped: BROWSER_SCREENSHOT_DIR is not set';
      emit(line);
      return { status: 'skipped', line };
    }
    if (writtenTo) {
      return skip(`a screenshot for this failure was already written to ${writtenTo}`, dir, engine);
    }
    if (!page) {
      // A load-time crash (the page never opened, or never reached the first navigation) is
      // the case most likely to fail this way, and it is exactly the case where a screenshot
      // matters - so the absence is named rather than left as an empty artifact.
      return skip(
        'no page was opened before the failure: this is a crash or setup failure, not an '
        + 'assertion on rendered content, so there is nothing to photograph',
        dir, engine,
      );
    }
    if (typeof page.isClosed === 'function' && page.isClosed()) {
      return skip('the page was already closed when the failure was captured', dir, engine);
    }

    const target = path.join(dir, `learning-${engine}-failure.png`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: target, fullPage: true });
      writtenTo = dir;
      const line = `failure screenshot written to ${dir}`;
      emit(line);
      return { status: 'written', line, path: target };
    } catch (shotError) {
      if (CLOSED_TARGET.test(String(shotError && shotError.message))) {
        // The page object can still answer `isClosed() === false` while its context or
        // browser is gone, so the guard above is not sufficient on its own. Reporting this
        // the generic way is what made run 47028583473's tail look like a crash.
        return skip(
          'the page, its context or its browser was already closed when the failure was '
          + 'captured, so there is nothing left to photograph',
          dir, engine,
        );
      }
      // A screenshot that cannot be taken must never mask the real failure, and a genuine
      // reason (a full disk, a bad directory) must not be hidden behind the skip above.
      const line = `could not capture a failure screenshot: ${shotError.message}`;
      emit(line);
      try {
        fs.writeFileSync(path.join(dir, noteFile(engine)),
          `screenshot attempt failed: ${shotError.message}\n`);
      } catch { /* the log line above already carries the reason */ }
      return { status: 'failed', line, reason: String(shotError && shotError.message) };
    }
  };
}

module.exports = { createFailureCapture, CLOSED_TARGET };
