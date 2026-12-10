// Reproducible Node data-parse benchmark (Phase A3 measurement protocol).
//
// Measures JSON.parse wall-clock time and heap/RSS for the four embedded data
// payloads, plus the byte size of index.html. This isolates data cost from
// browser DOM/JS cost; it is NOT a browser measurement (see
// docs/v1.1.0/PERFORMANCE_AUDIT.md §1.2). Browser measurements run in CI via
// tests/speed-benchmark.cjs.
//
// Usage: node scripts/perf_parse_benchmark.cjs [--rounds N] [--json out.json]
// Exit code is 0 on success; results are printed as JSON on stdout.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FILES = [
  'data/vocabulary.json',
  'data/phrases.json',
  'data/exam-answer-keys.json',
  'data/exam-curated-keys.json'
];

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  const v = Number(process.argv[i + 1]);
  return Number.isInteger(v) && v >= 1 ? v : fallback;
}

const ROUNDS = argValue('--rounds', 7);
const JSON_OUT = (() => {
  const i = process.argv.indexOf('--json');
  return i === -1 ? null : process.argv[i + 1];
})();
const HTML_PATH = (() => {
  const i = process.argv.indexOf('--html');
  return i === -1 ? path.join(ROOT, 'index.html') : path.resolve(process.argv[i + 1]);
})();

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function embeddedBlocks() {
  // What the browser actually parses: the JSON inside the three
  // <script type="application/json"> blocks of index.html.
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const out = {};
  for (const [id, file] of [['vocabulary-data', FILES[0]], ['phrase-data', FILES[1]], ['exam-data', FILES[2]]]) {
    const m = html.match(new RegExp(`<script\\s+id="${id}"[^>]*>([\\s\\S]*?)</script>`));
    if (!m) throw new Error(`embedded block #${id} not found`);
    out[file] = m[1];
  }
  out[FILES[3]] = fs.readFileSync(path.join(ROOT, FILES[3]), 'utf8');
  return out;
}

function main() {
  const raws = FILES.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8'));
  const embedded = embeddedBlocks();
  const sizes = Object.fromEntries(FILES.map((f, i) => [f, Buffer.byteLength(raws[i], 'utf8')]));
  const perFile = Object.fromEntries(FILES.map(f => [f, []]));
  const perEmbedded = Object.fromEntries(FILES.map(f => [f, []]));
  const totals = [];
  const embeddedTotals = [];
  const heaps = [];
  const rss = [];

  for (let r = 0; r < ROUNDS; r++) {
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < FILES.length; i++) {
      const s = process.hrtime.bigint();
      JSON.parse(raws[i]);
      const e = process.hrtime.bigint();
      perFile[FILES[i]].push(Number(e - s) / 1e6);
    }
    totals.push(Number(process.hrtime.bigint() - t0) / 1e6);

    const e0 = process.hrtime.bigint();
    for (const f of FILES) {
      const s = process.hrtime.bigint();
      JSON.parse(embedded[f]);
      const e = process.hrtime.bigint();
      perEmbedded[f].push(Number(e - s) / 1e6);
    }
    embeddedTotals.push(Number(process.hrtime.bigint() - e0) / 1e6);

    heaps.push(process.memoryUsage().heapUsed / 1048576);
    rss.push(process.memoryUsage().rss / 1048576);
  }

  const summarize = xs => ({
    min: Math.min(...xs),
    median: median(xs),
    max: Math.max(...xs)
  });

  const result = {
    tool: 'scripts/perf_parse_benchmark.cjs',
    rounds: ROUNDS,
    indexHtmlBytes: fs.statSync(HTML_PATH).size,
    htmlInput: path.relative(ROOT, HTML_PATH) || path.basename(HTML_PATH),
    fileBytes: sizes,
    parseMs: Object.fromEntries(FILES.map(f => [f, summarize(perFile[f])])),
    totalParseMs: summarize(totals),
    embeddedParseMs: Object.fromEntries(FILES.map(f => [f, summarize(perEmbedded[f])])),
    embeddedTotalParseMs: summarize(embeddedTotals),
    heapUsedMB: summarize(heaps),
    rssMB: summarize(rss)
  };

  if (JSON_OUT) {
    fs.writeFileSync(path.resolve(JSON_OUT), JSON.stringify(result, null, 2) + '\n');
  }
  console.log(JSON.stringify(result, null, 2));
}

main();
