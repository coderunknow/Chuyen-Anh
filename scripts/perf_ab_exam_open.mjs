// A/B benchmark for opening the exam tab.
//
// perf_ab_page_boot.mjs measures the boot of the vocabulary app. This harness measures a different
// user wait: a learner taps "Exams" and waits for the list of 106 papers. Before the two-tier
// archive, that wait includes JSON.parse of the whole exam block (10.8 MB, 70.9% of the page) and
// the validation of all 106 transcripts and answer keys - work the list does not use.
//
// It measures the four stages that wait is made of, in the order the browser does them:
//
//   extract     pull the exam block out of the page
//   parse       JSON.parse it
//   validate    loadExamArchive / loadExamCatalogue over it (validation included)
//   retain      what the result holds after a forced GC, in MB
//
// Usage:
//   node --expose-gc scripts/perf_ab_exam_open.mjs <before.html> <after.html> [--samples 31] [--json out.json]
//
// Both sides are measured through the same entry point name so the comparison is like for like:
// the child asks the build for `loadExamCatalogue` if it exists (the new tier) and falls back to
// `loadExamArchive` (the old behaviour), which is exactly the change under test. A build that lacks
// the catalogue simply runs the old path, so this harness also works on the baseline.
//
// Exit status is 0 for a successful measurement: this reports, it does not gate.
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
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
  console.error('usage: node --expose-gc scripts/perf_ab_exam_open.mjs <before.html> <after.html> [--samples 31] [--json out.json]');
  process.exit(2);
}

// One sample, in a cold process, so V8's own caches cannot favour whichever side ran second.
const CHILD = `
import fs from 'node:fs';
const html = fs.readFileSync(process.argv[2], 'utf8');
const started = performance.now();
// Plain string slicing rather than a regex: the closing tag inside a nested template literal is
// escaping hell, and a regex here has already failed once for that reason.
const slice = (id) => {
  const open = '<script id="' + id + '" type="application/json">';
  const from = html.indexOf(open);
  if (from < 0) return null;
  return html.slice(from + open.length, html.indexOf('<\\/script>', from));
};
const APP_OPEN = '<script type="module" id="app-script">';
const appFrom = html.indexOf(APP_OPEN);
const appRaw = html.slice(appFrom + APP_OPEN.length, html.indexOf('<\\/script>', appFrom));
const app = await import('data:text/javascript;base64,' + Buffer.from(appRaw, 'utf8').toString('base64'));
// Measure the block the build's own loader reads: the catalogue when the page ships one, else the
// archive. Parsing exam-data on the candidate side would measure work the app no longer does.
const tier = typeof app.loadExamCatalogue === 'function' ? 'catalogue' : 'full';
const blockId = typeof app.loadExamCatalogue === 'function' ? 'exam-catalogue' : 'exam-data';
const raw = slice(blockId);
if (raw === null) throw new Error('missing ' + blockId + ' block');
const extracted = performance.now();
JSON.parse(raw);
const parsed = performance.now();
const entry = typeof app.loadExamCatalogue === 'function' ? app.loadExamCatalogue : app.loadExamArchive;
if (typeof entry !== 'function') throw new Error('no exam loader exported');
// Baseline AFTER the HTML string and the module are resident, BEFORE the archive is built, so the
// difference below is the archive's own retained heap rather than the whole child process (review thread 16).
if (global.gc) { global.gc(); global.gc(); }
const baselineBytes = process.memoryUsage().heapUsed;
const records = entry(raw);
const validated = performance.now();
if (!Array.isArray(records) || records.length === 0) throw new Error('loader returned no records');
const gc = () => { if (global.gc) { global.gc(); global.gc(); } return process.memoryUsage().heapUsed; };
const retainedBytes = gc();
process.stdout.write(JSON.stringify({
  extractMs: extracted - started,
  parseMs: parsed - extracted,
  validateMs: validated - parsed,
  totalMs: validated - started,
  // Total post-GC process heap: includes the HTML string, the app module source and the harness.
  processHeapMb: Math.round(retainedBytes / 104857.6) / 10,
  // The archive's own retained heap: post-GC heap after the load minus the post-GC baseline before it.
  archiveAttributableMb: Math.round((retainedBytes - baselineBytes) / 104857.6) / 10,
  baselineHeapMb: Math.round(baselineBytes / 104857.6) / 10,
  records: records.length,
  examBytes: raw.length,
  tier,
}));
`;

const dir = await mkdtemp(join(tmpdir(), 'ab-exam-open-'));
const childPath = join(dir, 'sample.mjs');
await writeFile(childPath, CHILD);

const failures = [];
process.on('unhandledRejection', (error) => failures.push(String((error && error.stack) || error)));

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
    const order = rng() < 0.5 ? ['before', 'after'] : ['after', 'before'];
    for (const side of order) {
      const file = files[side === 'before' ? 0 : 1];
      const { stdout } = await run(process.execPath, ['--expose-gc', childPath, file]);
      const value = JSON.parse(stdout.trim());
      if (!Number.isFinite(value.totalMs)) throw new Error(`sample ${side}-${sample}: not a number: ${stdout}`);
      times[side].push(value.totalMs);
      stage[side].push(value);
      facts[side] = { records: value.records, examBytes: value.examBytes, tier: value.tier, processHeapMb: value.processHeapMb, archiveAttributableMb: value.archiveAttributableMb, retainedMb: value.processHeapMb };
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}

// The statistics live in scripts/ab-stats.mjs: four harnesses used to carry their own copy and
// the same two defects (a one-standard-error band labelled as a 95% interval, and the upper of
// the two middle values as the median of an even sample) were in every copy.
const { stats, median, separated } = await import('./ab-stats.mjs');
const round = (v) => Math.round(v * 100) / 100;
const stageMedian = (side, key) => round(median(stage[side].map(s => s[key])));

const before = stats(times.before);
const after = stats(times.after);
const medianShiftPct = round((after.medianMs / before.medianMs - 1) * 100);
const isSeparated = separated(before, after);

const summary = {
  files: { before: files[0], after: files[1] },
  samplesPerSide: SAMPLES,
  method: 'one measurement per child process (cold V8 each time, --expose-gc), builds alternated sample by sample from a seeded coin; each sample extracts the exam block, JSON.parses it, then runs the build\'s own exam loader and reports what it retains',
  stages: {
    extractMs: { before: stageMedian('before', 'extractMs'), after: stageMedian('after', 'extractMs') },
    parseMs: { before: stageMedian('before', 'parseMs'), after: stageMedian('after', 'parseMs') },
    validateMs: { before: stageMedian('before', 'validateMs'), after: stageMedian('after', 'validateMs') },
  },
  payload: {
    examBytesBefore: facts.before.examBytes,
    examBytesAfter: facts.after.examBytes,
    recordsBefore: facts.before.records,
    recordsAfter: facts.after.records,
    tierBefore: facts.before.tier,
    tierAfter: facts.after.tier,
    processHeapMbBefore: facts.before.processHeapMb,
    processHeapMbAfter: facts.after.processHeapMb,
    archiveAttributableMbBefore: facts.before.archiveAttributableMb,
    archiveAttributableMbAfter: facts.after.archiveAttributableMb,
  },
  before,
  after,
  medianShiftPct,
  distinguishableFromNoise: isSeparated,
  reading: isSeparated
    ? `the two 95% intervals do not overlap; the ${medianShiftPct >= 0 ? 'increase' : 'decrease'} is measurable at this sample size`
    : 'the two 95% intervals overlap; this sample size does not separate the change from noise',
  scope: 'opening the exam tab: exam-block extraction, JSON.parse, and the archive load the list awaits; no browser, no network, no layout',
  note: 'processHeapMb is total post-GC heap of the sample process (HTML string, module source, harness and archive). archiveAttributableMb is an ESTIMATE: the delta over a post-GC baseline taken before the archive is built. The baseline can hold transient objects that are freed later, so the delta can be near zero or negative (a smoke run gave -0.9 MB); read it only with that caveat. Neither figure is browser renderer memory.',
  failures,
};

if (JSON_OUT) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(JSON_OUT, JSON.stringify(summary, null, 2) + '\n');
}

const line = (label, b, a, unit = 'ms') => {
  const change = b ? (((a - b) / b) * 100).toFixed(1) : 'n/a';
  console.log(`  ${label.padEnd(26)} ${String(b).padStart(10)} -> ${String(a).padStart(10)} ${unit}  ${change === 'n/a' ? '' : (change > 0 ? '+' : '') + change + '%'}`);
};
console.log(`exam tab, ${SAMPLES} samples a side (cold process each, seeded order)`);
line('extract', summary.stages.extractMs.before, summary.stages.extractMs.after);
line('JSON.parse', summary.stages.parseMs.before, summary.stages.parseMs.after);
line('validate + load', summary.stages.validateMs.before, summary.stages.validateMs.after);
line('total', before.medianMs, after.medianMs);
line('process heap (total, post-GC)', facts.before.processHeapMb, facts.after.processHeapMb, 'MB');
line('archive-attributable heap', facts.before.archiveAttributableMb, facts.after.archiveAttributableMb, 'MB');
console.log(`  tiers: ${facts.before.tier} -> ${facts.after.tier}`);
console.log(`  records: ${facts.before.records} -> ${facts.after.records}`);
console.log(`  total: ${before.medianMs} ms [${before.ci95Ms.join(', ')}] -> ${after.medianMs} ms [${after.ci95Ms.join(', ')}] = ${medianShiftPct}%`);
console.log(`  ${summary.reading}`);
if (failures.length) {
  console.error('  failures inside the measured app:');
  failures.forEach(f => console.error('   ', f.split('\n')[0]));
}
