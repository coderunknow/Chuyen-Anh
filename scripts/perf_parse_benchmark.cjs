// Reproducible Node JSON-parse microbenchmark; not browser startup or renderer memory.
// Usage: node scripts/perf_parse_benchmark.cjs [--rounds N] [--html file] [--json out.json]
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = (() => {
  const i = process.argv.indexOf('--html');
  return i === -1 ? path.join(ROOT, 'index.html') : path.resolve(process.argv[i + 1]);
})();
const JSON_OUT = (() => {
  const i = process.argv.indexOf('--json');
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
  const start = process.hrtime.bigint();
  for (const name of order) {
    // `node --expose-gc` lets the protocol collect between samples so results
    // represent parse work, not an unrelated collection triggered mid-sample.
    if (global.gc) global.gc();
    const before = process.hrtime.bigint();
    JSON.parse(payloads[name]);
    samples[name].push(Number(process.hrtime.bigint() - before) / 1e6);
  }
  return {
    totalMs: Number(process.hrtime.bigint() - start) / 1e6,
    order
  };
}

function summarize(values) {
  return { min: Math.min(...values), median: median(values), max: Math.max(...values) };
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
    indexHtmlBytes: fs.statSync(HTML_PATH).size,
    canonicalFiles: CANONICAL_FILES,
    embeddedBlocks: BLOCKS.map(([id]) => id),
    canonicalFileParseMs: Object.fromEntries(Object.entries(canonicalSamples).map(([key, values]) => [key, summarize(values)])),
    canonicalFilesTotalParseMs: summarize(canonicalTotals),
    embeddedBlockParseMs: Object.fromEntries(Object.entries(embeddedSamples).map(([key, values]) => [key, summarize(values)])),
    embeddedBlocksTotalParseMs: summarize(embeddedTotals),
    executionOrder: orders
  };

  if (JSON_OUT) fs.writeFileSync(path.resolve(JSON_OUT), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}

main();
