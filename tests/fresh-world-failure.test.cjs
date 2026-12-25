'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { withFreshWorldScenario } = require('./helpers/fresh_world.cjs');
const { createFailureCapture } = require('./helpers/failure_capture.cjs');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function observeLifecycle(run) {
  const events = [];
  const failure = new Error('scenario failure');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fresh-world-failure-'));
  const screenshotPath = path.join(dir, 'failure.png');
  let captureError = null;
  let screenshotWritten = false;
  let scenarioWorld = null;
  let receivedFailure = null;
  const page = {
    closed: false,
    async screenshot(options) {
      events.push('screenshot');
      if (page.closed) throw new Error('Target page, context or browser has been closed');
      fs.writeFileSync(options.path, PNG_SIGNATURE);
      screenshotWritten = true;
      return PNG_SIGNATURE;
    }
  };
  const world = {
    page,
    ownBrowser: {
      close: async () => {
        events.push('close');
        page.closed = true;
      }
    }
  };
  const createWorld = async () => world;
  const scenario = async currentWorld => {
    scenarioWorld = currentWorld;
    events.push('scenario');
    throw failure;
  };
  const capture = async error => {
    receivedFailure = error;
    events.push('capture');
    try {
      await page.screenshot({ path: screenshotPath, fullPage: true });
    } catch (error) {
      captureError = error;
      throw error;
    }
  };
  let reportedError = null;
  try {
    await run(createWorld, scenario, capture);
  } catch (error) {
    reportedError = error;
  }
  return {
    events, failure, dir, screenshotPath, captureError, screenshotWritten,
    scenarioWorld, world, receivedFailure, reportedError
  };
}

async function assertFailureOrder(run) {
  const result = await observeLifecycle(run);
  try {
    assert.equal(result.reportedError, result.failure, 'the scenario error remains the reported failure');
    assert.equal(result.scenarioWorld, result.world, 'the failing scenario owns the browser being captured');
    assert.equal(result.receivedFailure, result.failure, 'capture receives the original scenario error');
    assert.equal(result.captureError, null, 'failure capture must run while the scenario page remains open');
    assert.equal(result.screenshotWritten, true, 'the live page writes the failure screenshot');
    assert.deepEqual(fs.readFileSync(result.screenshotPath).subarray(0, PNG_SIGNATURE.length), PNG_SIGNATURE);
    assert.deepEqual(result.events, ['scenario', 'capture', 'screenshot', 'close']);
  } finally {
    fs.rmSync(result.dir, { recursive: true, force: true });
  }
}

test('each fresh-world scenario captures a screenshot before its browser closes', async () => {
  await assertFailureOrder(withFreshWorldScenario);
});

test('the ordering guard rejects a close-before-capture negative control', async () => {
  const unsafeMutation = async (createWorld, scenario, capture) => {
    const world = await createWorld();
    try {
      return await scenario(world);
    } catch (error) {
      await world.ownBrowser.close();
      try {
        await capture(error);
      } catch {
        // The real screenshot helper treats diagnostics as best-effort and keeps the scenario error.
      }
      throw error;
    }
  };
  await assert.rejects(assertFailureOrder(unsafeMutation), assert.AssertionError);
});

test('successful fresh-world scenarios close once without capturing a failure', async () => {
  const events = [];
  const result = await withFreshWorldScenario(
    async () => ({ ownBrowser: { close: async () => { events.push('close'); } } }),
    async () => { events.push('scenario'); return 'ok'; },
    async () => { events.push('capture'); }
  );
  assert.equal(result, 'ok');
  assert.deepEqual(events, ['scenario', 'close']);
});

test('a diagnostic capture error cannot hide the scenario failure or skip cleanup', async () => {
  const events = [];
  const failure = new Error('scenario failure');
  await assert.rejects(
    withFreshWorldScenario(
      async () => ({ ownBrowser: { close: async () => { events.push('close'); } } }),
      async () => { events.push('scenario'); throw failure; },
      async () => { events.push('capture'); throw new Error('capture failure'); }
    ),
    error => error === failure
  );
  assert.deepEqual(events, ['scenario', 'capture', 'close']);
});

// ---------------------------------------------------------------------------
// The capture hook itself (tests/helpers/failure_capture.cjs).
//
// Run 47028583473's firefox shard 4 printed two capture lines for one failure: the
// fresh-world catch wrote the screenshot, then main()'s catch retried after that
// scenario's browser had closed and reported `could not capture a failure screenshot:
// Target page, context or browser has been closed`. That second line reads like a
// crash, and docs/phase-a/RT04_ROOT_CAUSE.md records that the cause could not be
// separated from a crash for want of the distinction. These tests pin the behaviour
// that removes it, and the last one keeps a genuine screenshot failure visible.
// ---------------------------------------------------------------------------

function makeHook(page, dir = null, engine = 'firefox') {
  const lines = [];
  const hook = createFailureCapture({
    getDir: () => dir,
    getEngine: () => engine,
    getPage: () => page,
    log: line => lines.push(line),
  });
  return { hook, lines };
}

const closedTargetError = () =>
  new Error('page.screenshot: Target page, context or browser has been closed');

test('a target closed by the scenario\'s own cleanup is a named skip, never a crash-shaped line', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-closed-'));
  try {
    const page = {
      closed: false,
      isClosed() { return this.closed; },
      async screenshot() { throw closedTargetError(); },
    };
    const { hook, lines } = makeHook(page, dir);
    const outcome = await hook();
    assert.equal(outcome.status, 'skipped');
    assert.match(outcome.line, /^failure screenshot skipped: /);
    assert.equal(lines.some(line => line.startsWith('could not capture a failure screenshot:')), false,
      'a closed target must not be reported as a capture failure: that is the line that made '
      + 'run 47028583473 look like a crash');
    assert.match(outcome.line, /context or its browser was already closed/);
    assert.ok(fs.existsSync(path.join(dir, 'learning-firefox-no-screenshot.txt')),
      'the artifact directory must state what happened even with no screenshot');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a page object that still answers isClosed() false but whose browser is gone is caught too', async () => {
  // Playwright words the condition three ways and `isClosed()` is not always the one that
  // fires, so the guard cannot rely on it alone.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-stale-'));
  try {
    const page = {
      isClosed() { return false; },
      async screenshot() { throw new Error('Target closed'); },
    };
    const { hook, lines } = makeHook(page, dir);
    const outcome = await hook();
    assert.equal(outcome.status, 'skipped');
    assert.equal(lines.some(line => line.startsWith('could not capture')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the second capture attempt after a successful one reports the screenshot it already has', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-twice-'));
  try {
    let attempts = 0;
    const page = {
      isClosed() { return false; },
      async screenshot() { attempts += 1; },
    };
    const { hook, lines } = makeHook(page, dir);
    const first = await hook();
    const second = await hook();
    assert.equal(first.status, 'written');
    assert.equal(second.status, 'skipped');
    assert.match(second.line, /already written to/);
    assert.equal(attempts, 1, 'the retry must not photograph a page that is already gone');
    assert.equal(lines.filter(line => line.startsWith('could not capture')).length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a failure before any page opened names the load-time case instead of leaving an empty artifact', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-nopage-'));
  try {
    const { hook } = makeHook(null, dir);
    const outcome = await hook();
    assert.equal(outcome.status, 'skipped');
    assert.match(outcome.line, /no page was opened before the failure/);
    assert.match(outcome.line, /crash or setup failure/);
    assert.ok(fs.existsSync(path.join(dir, 'learning-firefox-no-screenshot.txt')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a page already closed before the capture is named rather than attempted', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-isclosed-'));
  try {
    let attempted = false;
    const page = {
      isClosed() { return true; },
      async screenshot() { attempted = true; },
    };
    const { hook } = makeHook(page, dir);
    const outcome = await hook();
    assert.equal(outcome.status, 'skipped');
    assert.match(outcome.line, /page was already closed/);
    assert.equal(attempted, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('no screenshot directory is reported, not silently swallowed', async () => {
  const { hook, lines } = makeHook({ screenshot: async () => {} }, null);
  const outcome = await hook();
  assert.equal(outcome.status, 'skipped');
  assert.equal(outcome.line, 'failure screenshot skipped: BROWSER_SCREENSHOT_DIR is not set');
  assert.deepEqual(lines, [outcome.line]);
});

test('a genuine screenshot failure still surfaces as a capture failure', async () => {
  // The closed-target skip must not become a blanket way to lose real reasons.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-real-'));
  try {
    const page = {
      isClosed() { return false; },
      async screenshot() { throw new Error('EACCES: permission denied, open'); },
    };
    const { hook, lines } = makeHook(page, dir);
    const outcome = await hook();
    assert.equal(outcome.status, 'failed');
    assert.match(outcome.line, /^could not capture a failure screenshot: EACCES/);
    assert.equal(lines.filter(line => line.startsWith('could not capture')).length, 1);
    const note = fs.readFileSync(path.join(dir, 'learning-firefox-no-screenshot.txt'), 'utf8');
    assert.match(note, /screenshot attempt failed: EACCES/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the capture hook never throws, so a diagnostic error cannot replace the scenario failure', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-nothrow-'));
  try {
    const cases = [
      makeHook(null, dir).hook,
      makeHook({ isClosed: () => true, screenshot: async () => { throw closedTargetError(); } }, dir).hook,
      makeHook({ isClosed: () => false, screenshot: async () => { throw closedTargetError(); } }, dir).hook,
      makeHook({ isClosed: () => false, screenshot: async () => { throw new Error('disk full'); } }, dir).hook,
      makeHook({ isClosed: () => false, screenshot: async () => {} }, dir).hook,
      makeHook(null, null).hook,
    ];
    for (const hook of cases) {
      await assert.doesNotReject(hook);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
