// A/B benchmark for the *page* a learner downloads, parses and boots - not for the app module alone.
//
// The existing perf_ab_node_parse.mjs compares two builds by parsing only the inline app module. That
// was the right instrument while the app code was the thing changing, but it is blind to 94% of the
// page: the vocabulary and exam JSON blocks dominate the bytes and the JSON.parse cost. A change that
// halves the payload can read as "no difference" on that harness, which is exactly what happened when
// the compacted vocabulary was first measured with it.
//
// This harness measures the three stages that a learner waits through, in the order the browser does
// them, with one cold process per sample and the two builds alternated sample by sample:
//
//   extract     read the page, pull the three data blocks out of it
//   parse       JSON.parse each block
//   boot        loadVocabulary() over the vocabulary block (validation included) and build the
//               initial app state from it
//
// Usage:
//   node scripts/perf_ab_page_boot.mjs <before.html> <after.html> [--samples 31] [--json out.json]
//
// Exit status is always 0 for a successful measurement: this reports, it does not gate. Read the CIs;
// an overlapping pair is not evidence of no effect, and a separated pair is not evidence that the
// effect matters to a learner - both are stated in the output.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const args = process.argv.slice(2);
const files = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const SAMPLES = Number(flag('--samples', 31));
const SEED = Number(flag('--seed', 20260801));
const JSON_OUT = flag('--json', null);

if (files.length !== 2 || SAMPLES < 5) {
  console.error('usage: node scripts/perf_ab_page_boot.mjs <before.html> <after.html> [--samples 31] [--json out.json]');
  process.exit(2);
}

// The child measures one build, in a cold process, and prints a JSON line of stage durations.
const CHILD = `
import fs from 'node:fs';
const html = fs.readFileSync(process.argv[2], 'utf8');
const started = performance.now();
const grab = (id) => {
  const match = html.match(new RegExp('<script id="' + id + '" type="application/json">([^]*?)</script>'));
  if (!match) throw new Error('missing data block: ' + id);
  return match[1];
};
const vocabRaw = grab('vocabulary-data');
const phraseRaw = grab('phrase-data');
const examRaw = grab('exam-data');
const appRaw = html.match(/<script type="module" id="app-script">([^]*?)<\\/script>/)[1];
const extracted = performance.now();

JSON.parse(vocabRaw); JSON.parse(phraseRaw); JSON.parse(examRaw);
const parsed = performance.now();

const app = await import('data:text/javascript;base64,' + Buffer.from(appRaw, 'utf8').toString('base64'));
const loaded = await app.loadVocabulary(vocabRaw);
const state = app.buildInitialAppState({
  rows: loaded.data,
  phraseBank: { data: [], version: '' },
  phraseBankError: '',
  storage: app.memorySafeStorage(),
});
if (!state || !Array.isArray(state.deck) || state.deck.length === 0) throw new Error('boot produced no deck');
const booted = performance.now();

process.stdout.write(JSON.stringify({
  extractMs: extracted - started,
  parseMs: parsed - extracted,
  bootMs: booted - parsed,
  totalMs: booted - started,
  deck: state.deck.length,
  // Bytes, not string length: these characters are mostly Vietnamese, so html.length (UTF-16 code
  // units) understates the file by ~2% and vocabRaw.length understates the block by ~2.4%. A payload
  // metric that is not the payload is worse than none.
  vocabBytes: Buffer.byteLength(vocabRaw, 'utf8'),
  pageBytes: Buffer.byteLength(html, 'utf8'),
}));
`;

const dir = await mkdtemp(join(tmpdir(), 'ab-page-boot-'));
const childPath = join(dir, 'sample.mjs');
await writeFile(childPath, CHILD);

// A failure inside the evaluated app would arrive as an unhandled rejection; collect it so a broken
// build reports as a broken build rather than as a slow one.
const failures = [];
process.on('unhandledRejection', (error) => failures.push(String(error && error.stack || error)));

let rngState = SEED >>> 0 || 0x9E3779B9;
function rng() {
  rngState ^= rngState << 13; rngState >>>= 0;
  rngState ^= rngState >>> 17;
  rngState ^= rngState << 5; rngState >>>= 0;
  return rngState / 0x100000000;
}

const times = { before: [], after: [] };
const stage = { before: [], after: [] };
const facts = {};
try {
  for (let sample = 0; sample < SAMPLES; sample += 1) {
    // A seeded coin, not a fixed alternation: a strict alternation couples each side to the position
    // of the other, so any machine trend pushes one side up and the other down by construction.
    const order = rng() < 0.5 ? ['before', 'after'] : ['after', 'before'];
    for (const side of order) {
      const file = files[side === 'before' ? 0 : 1];
      const { stdout } = await run(process.execPath, [childPath, file]);
      const value = JSON.parse(stdout.trim());
      if (!Number.isFinite(value.totalMs)) throw new Error(`sample ${side}-${sample}: not a number: ${stdout}`);
      times[side].push(value.totalMs);
      stage[side].push(value);
      facts[side] = { deck: value.deck, vocabBytes: value.vocabBytes, pageBytes: value.pageBytes };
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
const round = (v) => Math.round(v * 100) / 100;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const stageMedian = (side, key) => round(median(stage[side].map(s => s[key])));

const before = stats(times.before);
const after = stats(times.after);
const medianShiftPct = round((after.medianMs / before.medianMs - 1) * 100);
const separated = after.ci95Ms[0] > before.ci95Ms[1] || after.ci95Ms[1] < before.ci95Ms[0];

const summary = {
  files: { before: files[0], after: files[1] },
  samplesPerSide: SAMPLES,
  method: 'one measurement per child process (cold V8 each time), builds alternated sample by sample from a seeded coin; each sample extracts the three data blocks, parses them, then boots the app over the vocabulary block',
  stages: {
    extractMs: { before: stageMedian('before', 'extractMs'), after: stageMedian('after', 'extractMs') },
    parseMs: { before: stageMedian('before', 'parseMs'), after: stageMedian('after', 'parseMs') },
    bootMs: { before: stageMedian('before', 'bootMs'), after: stageMedian('after', 'bootMs') },
  },
  payload: {
    beforeVocabBytes: facts.before.vocabBytes,
    afterVocabBytes: facts.after.vocabBytes,
    beforePageBytes: facts.before.pageBytes,
    afterPageBytes: facts.after.pageBytes,
    vocabBytesRemoved: facts.before.vocabBytes - facts.after.vocabBytes,
    pageBytesRemoved: facts.before.pageBytes - facts.after.pageBytes,
    deckBefore: facts.before.deck,
    deckAfter: facts.after.deck,
  },
  before,
  after,
  medianShiftPct,
  distinguishableFromNoise: separated,
  reading: separated
    ? `the two 95% intervals do not overlap; the ${medianShiftPct >= 0 ? 'increase' : 'decrease'} is measurable at this sample size`
    : 'the two 95% intervals overlap; this sample size does not separate the change from noise',
  scope: 'the whole page a learner downloads: data-block extraction, JSON.parse of all three blocks, and boot over the vocabulary block; no browser, no network, no layout',
  note: 'perf_ab_node_parse.mjs measures only the inline app module and is blind to the data blocks; read this harness for payload or boot changes.',
  failures,
};
if (JSON_OUT) await writeFile(JSON_OUT, JSON.stringify(summary, null, 2) + '\n');
process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
process.exit(0);
