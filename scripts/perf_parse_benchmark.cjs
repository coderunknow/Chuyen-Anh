// Reproducible Node JSON-parse microbenchmark; not browser startup or renderer memory.
// Usage: node scripts/perf_parse_benchmark.cjs [--rounds N] [--html file] [--json out.json]
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = (() => {
  const i = process.argv.indexOf('--html');
  return i === -1 ? path.join(ROOT, 'index.html') : path.resolve(process.argv[i + 1]);
})();
const JSON_OUT = (() => {
  const i = process.argv.indexOf('--json');
  return i === -1 ? null : process.argv[i + 1];
})();
const INPUT_COMMIT = (() => {
  const i = process.argv.indexOf('--input-commit');
  return i === -1 ? null : process.argv[i + 1];
})();
const BENCHMARK_COMMIT = (() => {
  const i = process.argv.indexOf('--benchmark-commit');
  return i === -1 ? null : process.argv[i + 1];
})();
const roundsArg = Number(process.argv[process.argv.indexOf('--rounds') + 1]);
const ROUNDS = process.argv.includes('--rounds') && Number.isInteger(roundsArg) && roundsArg > 0 ? roundsArg : 7;
const CANONICAL_FILES = [
  'data/vocabulary.json',
  'data/phrases.json',
  'data/exam-answer-keys.json',
  'data/exam-curated-keys.json'
];
const BLOCKS = [
  ['vocabulary-data', 'embedded:vocabulary-data'],
  ['phrase-data', 'embedded:phrase-data'],
  ['exam-data', 'embedded:exam-data']
];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function embeddedPayloads() {
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  return Object.fromEntries(BLOCKS.map(([id, key]) => {
    const match = html.match(new RegExp(`<script\\s+id="${id}"[^>]*>([\\s\\S]*?)</script>`));
    if (!match) throw new Error(`embedded block #${id} not found in ${HTML_PATH}`);
    return [key, match[1]];
  }));
}

function measureGroup(payloads, samples, round) {
  const names = Object.keys(payloads);
  const order = round % 2 === 0 ? names : [...names].reverse();
  let totalMs = 0;
  for (const name of order) {
    // Collect between samples, then count only the JSON.parse interval. GC and
    // harness overhead are not parse latency and must not enter group totals.
    if (global.gc) global.gc();
    const before = process.hrtime.bigint();
    JSON.parse(payloads[name]);
    const parseMs = Number(process.hrtime.bigint() - before) / 1e6;
    samples[name].push(parseMs);
    totalMs += parseMs;
  }
  return { totalMs, order };
}

function summarize(values) {
  return { min: Math.min(...values), median: median(values), max: Math.max(...values) };
}

function sha256(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function main() {
  const canonicalPayloads = Object.fromEntries(CANONICAL_FILES.map(file => [
    `canonical:${file}`,
    fs.readFileSync(path.join(ROOT, file), 'utf8')
  ]));
  const embedded = embeddedPayloads();
  const canonicalSamples = Object.fromEntries(Object.keys(canonicalPayloads).map(key => [key, []]));
  const embeddedSamples = Object.fromEntries(Object.keys(embedded).map(key => [key, []]));
  const canonicalTotals = [];
  const embeddedTotals = [];
  const orders = [];

  for (let round = 0; round < ROUNDS; round += 1) {
    // Alternate group order to reduce systematic warm-up/order bias. Within
    // each group, key order also alternates; retain it for reproducibility.
    const sequence = round % 2 === 0 ? ['canonical', 'embedded'] : ['embedded', 'canonical'];
    const row = { round: round + 1, groupOrder: sequence };
    for (const group of sequence) {
      const result = group === 'canonical'
        ? measureGroup(canonicalPayloads, canonicalSamples, round)
        : measureGroup(embedded, embeddedSamples, round);
      (group === 'canonical' ? canonicalTotals : embeddedTotals).push(result.totalMs);
      row[`${group}PayloadOrder`] = result.order;
    }
    orders.push(row);
  }

  const result = {
    tool: 'scripts/perf_parse_benchmark.cjs',
    node: process.version,
    explicitGcBetweenSamples: typeof global.gc === 'function',
    rounds: ROUNDS,
    inputHtml: path.relative(ROOT, HTML_PATH) || path.basename(HTML_PATH),
    inputCommit: INPUT_COMMIT,
    benchmarkCommit: BENCHMARK_COMMIT,
    inputHtmlSha256: sha256(HTML_PATH),
    benchmarkScriptSha256: sha256(__filename),
    indexHtmlBytes: fs.statSync(HTML_PATH).size,
    totalParseTimeDefinition: 'sum of measured JSON.parse durations; forced GC and harness overhead excluded',
    canonicalFiles: CANONICAL_FILES,
    canonicalFileSha256: Object.fromEntries(CANONICAL_FILES.map(file => [file, sha256(path.join(ROOT, file))])),
    embeddedBlocks: BLOCKS.map(([id]) => id),
    canonicalFileParseMs: Object.fromEntries(Object.entries(canonicalSamples).map(([key, values]) => [key, summarize(values)])),
    canonicalFilesTotalParseMs: summarize(canonicalTotals),
    canonicalRoundTotalParseMs: canonicalTotals,
    embeddedBlockParseMs: Object.fromEntries(Object.entries(embeddedSamples).map(([key, values]) => [key, summarize(values)])),
    embeddedBlocksTotalParseMs: summarize(embeddedTotals),
    embeddedRoundTotalParseMs: embeddedTotals,
    executionOrder: orders
  };

  if (JSON_OUT) fs.writeFileSync(path.resolve(JSON_OUT), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}

main();
