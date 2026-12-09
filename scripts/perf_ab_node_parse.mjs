#!/usr/bin/env node
// A/B benchmark for the Node parse+evaluate path (the `node` series of perf_protocol.mjs).
//
// WHY THIS EXISTS, and why it is process-isolated.
//
// perf_protocol.mjs imports the app module ten times **in one process**. V8 reuses the compiled code
// and optimised functions after the first import, so the second and later samples are not the same
// measurement as the first: measured here, the first sample is ~40 ms and later ones are ~1.7 ms.
// Summarising that mix gives a median dominated by however many repeats happen to run, which is a
// property of the harness, not of the build.
//
// Comparing two builds with two separate perf_protocol.mjs invocations has the opposite defect: each
// invocation is a different moment on the machine, so drift is attributed to the change. On this
// repository that produced an 11.8% "regression" for a build that differs by 4,316 bytes, then 5-10%
// "improvements" for the same pair depending on which session ran it. Both numbers were the machine.
//
// The fix is to make every sample its own process (so V8 starts cold every time, exactly as a browser
// parses the page once on load) and to alternate the two builds sample by sample, so a slow period hits
// both sides. What remains is reported as a distribution, with the spread shown, because a single
// median shift cannot distinguish a 2% change from noise.
//
// Usage:
//   node scripts/perf_ab_node_parse.mjs <before.html> <after.html> [--samples 21] [--json out.json]
// Exit 0 always: this is a measurement, not a gate. Read the CIs; if they overlap, the change is noise.
import { readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile as writeTmp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const args = process.argv.slice(2);
const files = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const SAMPLES = Number(flag('--samples', 21));
const SEED = Number(flag('--seed', 20260801));
const JSON_OUT = flag('--json', null);
if (files.length !== 2 || SAMPLES < 5) {
  console.error('usage: node scripts/perf_ab_node_parse.mjs <before.html> <after.html> [--samples 21] [--json out.json]');
  process.exit(2);
}

// The child does exactly what perf_protocol.mjs measures - one cold parse + evaluate - and prints the
// elapsed milliseconds. It is written to a temp dir so the harness has no committed helper file.
const CHILD = `
import fs from 'node:fs';
const html = fs.readFileSync(process.argv[2], 'utf8');
const match = html.match(/<script type="module" id="app-script">([\\s\\S]*?)<\\/script>/);
if (!match) throw new Error('no app module script');
const url = 'data:text/javascript;base64,' + Buffer.from(match[1] + '\\n//' + process.argv[3]).toString('base64');
const started = performance.now();
await import(url);
console.log((performance.now() - started).toFixed(3));
`;

const dir = await mkdtemp(join(tmpdir(), 'ab-node-parse-'));
const childPath = join(dir, 'sample.mjs');
await writeTmp(childPath, CHILD);

// A seeded xorshift32, so a run is reproducible from its seed but not patterned like an alternation.
let rngState = SEED >>> 0 || 0x9E3779B9;
function rng() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >>> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 0x100000000;
}

const times = { before: [], after: [] };
try {
  for (let sample = 0; sample < SAMPLES; sample += 1) {
    // Alternate the order from a seeded coin, not from the sample index.
    //
    // With a strict ABAB alternation taken from a fixed starting order, each side's position is
    // always the same relative to the other: whenever `before` runs first, `after` runs second,
    // every time. A machine trend then pushes one side up and the other down in a fixed direction.
    // A seeded coin keeps the two sides balanced in expectation without tying them to the trend.
    // (Measured on an identical file on both sides, under CPU contention, neither arrangement is
    // proven better than the other - the coin is chosen because the alternation's asymmetry is
    // structural and the coin's is not, not because a measurement showed a difference.)
    const order = rng() < 0.5 ? ['before', 'after'] : ['after', 'before'];
    for (const side of order) {
      const { stdout } = await run(process.execPath, [childPath, files[side === 'before' ? 0 : 1], `${side}-${sample}`]);
      const value = Number(stdout.trim());
      if (!Number.isFinite(value)) throw new Error(`sample ${side}-${sample}: not a number: ${stdout}`);
      times[side].push(value);
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const sd = Math.sqrt(sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, sorted.length - 1));
  // 95% CI of the median via the normal approximation to the sampling distribution of the median:
  // 1.2533 * sd / sqrt(n). Good enough at n >= 21 to tell a real 5% shift from run-to-run noise.
  const halfWidth = 1.2533 * sd / Math.sqrt(sorted.length);
  return {
    n: sorted.length,
    medianMs: round(at(0.5)),
    meanMs: round(mean),
    sdMs: round(sd),
    p95Ms: round(at(0.95)),
    ci95Ms: [round(at(0.5) - halfWidth), round(at(0.5) + halfWidth)],
  };
}
function round(v) { return Math.round(v * 100) / 100; }

const before = stats(times.before);
const after = stats(times.after);
const medianShiftPct = round((after.medianMs / before.medianMs - 1) * 100);
// The CIs overlap -> the difference is not separable from noise at this sample size.
//
// The interval test is built for a 5% effect, which is what this harness is used to decide. It is
// NOT a test of equality: two 95% intervals built from noisy samples overlap about 94% of the time
// when the true effect is zero, so at these sample sizes an identical pair separates by chance now
// and then (measured: 1 run in 12 under CPU contention). A caller that needs "these are the same"
// must not read an overlapping pair as proof of it, and a caller running this in CI must not assert
// on it - the exit status is 0 for a measurement and always will be.
const separated = after.ci95Ms[0] > before.ci95Ms[1] || after.ci95Ms[1] < before.ci95Ms[0];
const summary = {
  files,
  samplesPerSide: SAMPLES,
  method: 'one measurement per child process (cold V8 each time), builds alternated sample by sample',
  before,
  after,
  medianShiftPct,
  distinguishableFromNoise: separated,
  reading: separated
    ? `the two 95% intervals do not overlap; the ${medianShiftPct >= 0 ? 'increase' : 'decrease'} is measurable`
    : 'the two 95% intervals overlap; this sample size does not separate the change from noise',
  scope: 'Node cold parse + evaluate of the app module; no browser, no layout',
  note: 'perf_protocol.mjs imports the module repeatedly in ONE process, which shares V8 JIT state; ' +
    'its later samples are ~1.7 ms against ~40 ms for the first, so its `node` median is not comparable across runs. ' +
    'This harness measures the inline app module only: it is blind to the vocabulary and exam data blocks, which are ' +
    'most of the page and most of the boot. For a payload or boot change, use scripts/perf_ab_page_boot.mjs.',
};
const text = JSON.stringify(summary, null, 2);
if (JSON_OUT) await writeFile(JSON_OUT, `${text}\n`, 'utf8');
console.log(text);
