// Time-bounding for the fresh-world browser scenarios (DEF-07 / RT-04).
//
// Extracted from tests/browser-learning.cjs so the *shipped* wrapper is what the tests
// exercise. When this logic lived only inside the suite, the behavioural test had to
// re-implement it, and a change here (a `catch` that returns instead of rethrowing, a
// missing `finally`) would have been invisible to that copy (CodeRabbit, PR #107).
//
// Why a scenario needs a bound at all: this scenario class launches its own browser and
// runs real timed-practice waits, one of which is a 60-second session by design. On a slow
// engine one stuck wait can consume the shard's whole budget and the job then ends with no
// named cause - run 47028583473's firefox shard 4 stopped after 111 s where a passing shard
// on the same commit takes 5 m 40 s. The deadline turns that into a failure that says how
// long it ran.
//
// The bound is caller-supplied: the suite passes 120 000 (about 4x the measured 32 s cost of
// the RT-04 phase on the reference Chromium) and the tests pass a few tens of milliseconds.

/**
 * @param {number} deadlineMs how long a scenario may run before it is failed
 * @returns {<T>(scenario: (world: any) => Promise<T>) => (world: any) => Promise<T>}
 */
function makeBoundedScenario(deadlineMs) {
  return function boundedScenario(scenario) {
    return async function run(world) {
      const startedAt = Date.now();
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(
          `fresh-world scenario exceeded its ${deadlineMs} ms deadline `
          + `(ran ${Date.now() - startedAt} ms); failing here instead of consuming the shard's budget`
        )), deadlineMs);
        // Never keep the process alive just to deliver a deadline nobody is waiting for.
        if (typeof timer.unref === 'function') timer.unref();
      });
      try {
        // The scenario's own rejection wins whenever it comes first: `race` settles on the
        // first result, so a real assertion is never replaced by the deadline.
        return await Promise.race([scenario(world), deadline]);
      } finally {
        clearTimeout(timer);
      }
    };
  };
}

module.exports = { makeBoundedScenario };
