// Paired A/B of cold and warm boot: the frozen baseline build against the branch build.
//
// Why a separate harness: `perf_protocol.mjs` measures one build per run, so comparing two
// runs mixes the change with whatever the machine was doing between them. Its `warmReady`
// figure moved between -0.9% and +10.3% across four runs of the same page, which is bigger
// than anything this branch could plausibly cause. This harness removes that ambiguity the
// same way `architecture_benchmark.mjs` does: one fresh browser per sample, the two builds
// alternated sample by sample, and a paired difference with a bootstrap confidence interval.
//
// What it measures, identically for both sides: navigation start -> the Learn home's
// `[data-session="priority"]` button exists (cold), then a reload in the same context ->
// the same button (warm). Nothing else. A sample is discarded if the page reports an error.
//
// Usage:
//   node docs/v1.1.0/evidence/benchmarks/boot_ab.mjs <before.html> <after.html> [--samples 21] [--json out.json]
//
// Exit 0 always: this is a measurement, not a gate. Read the paired CI; overlapping zero is
// not evidence of no difference, but it is not evidence of a difference either.
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const playwright = require('playwright-core');

const args = process.argv.slice(2);
const files = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const SAMPLES = Number(flag('--samples', 21));
const JSON_OUT = flag('--json', null);
if (files.length !== 2 || SAMPLES < 5) {
  console.error('usage: node boot_ab.mjs <before.html> <after.html> [--samples 21] [--json out.json]');
  process.exit(2);
}

const [BEFORE, AFTER] = files;
const pages = {
  before: await readFile(BEFORE, 'utf8'),
  after: await readFile(AFTER, 'utf8')
};
const bytes = { before: Buffer.byteLength(pages.before), after: Buffer.byteLength(pages.after) };

// A seeded coin, so the alternation is reproducible from the record and does not depend on
// which side happened to be first.
//
// mulberry32, not the usual `seed * 1103515245 + 12345 & 0x7fffffff`: that product exceeds
// 2^53 for any state above about 8.2 million, so JavaScript rounds away the low bits and the
// sequence repeats after roughly 15.8k values (measured). It is fine for a coin, but the
// bootstrap below needs a generator with no short cycle, and using the same one for both
// keeps the record reproducible from a single seed.
function makeRandom(initial) {
  let state = initial >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const coin = makeRandom(20261209);

async function launch() {
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = executablePath ? ['--no-sandbox'] : ['--no-sandbox'];
  return playwright.chromium.launch({ ...(executablePath ? { executablePath } : {}), args, headless: true });
}

async function measureSide(browser, html) {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // The same seed the browser suites use: a fresh profile otherwise narrows the deck to
  // B2+C1 and the Learn home's numbers differ between runs.
  await context.addInitScript(() => {
    window.localStorage.setItem('chuyen-anh.cefr.v1',
      JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
  });
  const errors = [];
  try {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const coldStart = Date.now();
    await page.goto(origin, { waitUntil: 'commit' });
    await page.locator('[data-session="priority"]').waitFor({ timeout: 60000 });
    const coldMs = Date.now() - coldStart;

    const warmStart = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await page.locator('[data-session="priority"]').waitFor({ timeout: 60000 });
    const warmMs = Date.now() - warmStart;

    return { coldMs, warmMs, errors };
  } finally {
    await context.close();
    await new Promise(resolve => server.close(resolve));
  }
}

const samples = [];
for (let i = 0; i < SAMPLES; i += 1) {
  // Alternate, and start from the coin so an even number of samples cannot always give one
  // side the first (coldest) position.
  const order = coin() < 0.5 ? ['before', 'after'] : ['after', 'before'];
  const row = { sample: i, order };
  for (const side of order) {
    const browser = await launch();
    try {
      const measured = await measureSide(browser, pages[side]);
      row[side] = measured;
    } catch (error) {
      row[side] = { error: error.message };
    } finally {
      await browser.close();
    }
  }
  samples.push(row);
}

// A sample is usable only if both sides booted without an uncaught page error. `measureSide`
// has always collected them; nothing used the list, so a build that threw during boot could
// still contribute a timing as long as the priority button appeared (CodeRabbit, PR #107).
// `discarded` now means something, and the discarded reasons are recorded so a run that
// quietly lost half its samples cannot look like a clean 25.
const pageErrorRows = samples.map(row => ({
  sample: row.sample,
  before: row.before && row.before.errors ? row.before.errors : [],
  after: row.after && row.after.errors ? row.after.errors : []
}));
const usable = samples.filter(row => row.before && row.after && !row.before.error && !row.after.error
  && row.before.errors.length === 0 && row.after.errors.length === 0);
const series = key => ({
  before: usable.map(row => row.before[key]),
  after: usable.map(row => row.after[key])
});
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2 * 10) / 10;
};
const mean = values => Math.round(values.reduce((sum, v) => sum + v, 0) / values.length * 100) / 100;

// Paired difference with a seeded bootstrap CI. Pairing is the point: the two sides of one
// sample shared a machine, a minute and a browser start-up, so their difference is far less
// noisy than either absolute number.
const bootRandom = makeRandom(987654321);
const bootstrapCI = values => {
  const means = [];
  for (let i = 0; i < 4000; i += 1) {
    let sum = 0;
    for (let j = 0; j < values.length; j += 1) sum += values[Math.floor(bootRandom() * values.length)];
    means.push(sum / values.length);
  }
  means.sort((a, b) => a - b);
  return [Math.round(means[100] * 100) / 100, Math.round(means[3899] * 100) / 100];
};
const paired = key => {
  const { before, after } = series(key);
  const diffs = after.map((value, index) => value - before[index]);
  const ci = bootstrapCI(diffs);
  const beforeMedian = median(before);
  return {
    n: usable.length,
    before: { medianMs: beforeMedian, meanMs: mean(before), p95Ms: [...before].sort((a, b) => a - b)[Math.max(0, Math.ceil(before.length * 0.95) - 1)] },
    after: { medianMs: median(after), meanMs: mean(after), p95Ms: [...after].sort((a, b) => a - b)[Math.max(0, Math.ceil(after.length * 0.95) - 1)] },
    pairedMeanDiffMs: mean(diffs),
    pairedDiffCi95Ms: ci,
    medianShiftPct: Math.round((median(after) - beforeMedian) / beforeMedian * 10000) / 100,
    afterFasterIn: diffs.filter(d => d < 0).length,
    separatedFromZero: ci[0] > 0 || ci[1] < 0
  };
};

const result = {
  harness: 'docs/v1.1.0/evidence/benchmarks/boot_ab.mjs',
  files: { before: BEFORE, after: AFTER },
  bytes,
  samplesPerSide: SAMPLES,
  usableSamples: usable.length,
  discarded: samples.length - usable.length,
  // Every sample's page errors, so "discarded: 0" is checkable and a nonzero count says why.
  pageErrors: pageErrorRows.filter(row => row.before.length || row.after.length),
  samplesFailedToBoot: samples.length - usable.length,
  method: 'one fresh browser per sample, two builds alternated sample by sample from a seeded coin; '
    + 'navigation start -> [data-session="priority"] exists (cold), reload -> same (warm)',
  cold: paired('coldMs'),
  warm: paired('warmMs'),
  environment: {
    chromium: (await (async () => { const b = await launch(); const v = b.version(); await b.close(); return v; })()),
    cpus: (await import('node:os')).cpus().length,
    platform: process.platform
  },
  note: 'Paired differences share a machine and a minute; the CI is on the paired difference, not on either side. '
    + 'An interval that contains zero does not prove the two builds are equal, it proves this sample size cannot separate them.'
};
if (JSON_OUT) await writeFile(JSON_OUT, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ cold: result.cold, warm: result.warm }, null, 2));
