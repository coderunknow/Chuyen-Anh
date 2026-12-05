#!/usr/bin/env node
// DP-12 controlled experiment (planning evidence only; production is not modified).
// 1) Byte breakdown of index.html by embedded block (static, no browser).
// 2) In-browser cost of extracting and JSON.parse-ing each embedded data block,
//    fresh page per run, median and p95 over N runs. Same workload every run.
// Usage: node docs/v1.1.0/evidence/benchmarks/payload_breakdown.mjs [--runs 10]
// Needs playwright-core and BROWSER_EXECUTABLE (see docs/v1.1.0/evidence/benchmarks/README.md).
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { cpus, totalmem } from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const args = process.argv.slice(2);
const RUNS = Number(args[args.indexOf('--runs') + 1] || 10);
const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
const bytes = Buffer.byteLength(html);

// Static breakdown.
const blocks = [];
for (const m of html.matchAll(/<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
  const id = (m[2].match(/id="([^"]+)"/) || [])[1] || m[1];
  blocks.push({ tag: m[1], id, bytes: Buffer.byteLength(m[3]) });
}
const shares = blocks.map(b => ({ ...b, sharePct: Math.round((1000 * b.bytes) / bytes) / 10 }));
const codeBytes = blocks.filter(b => b.id === 'app-script').reduce((s, b) => s + b.bytes, 0);
const dataBytes = blocks.filter(b => /-data$/.test(b.id)).reduce((s, b) => s + b.bytes, 0);

const summarize = xs => {
  const v = xs.filter(Number.isFinite).sort((a, b) => a - b);
  const r = p => v[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)];
  const mid = v.length >> 1;
  const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return { n: v.length, median: Math.round(median * 10) / 10, p95: Math.round(r(95) * 10) / 10 };
};

let chromium;
try { ({ chromium } = await import('playwright-core')); } catch {
  console.error('playwright-core not installed'); process.exit(2);
}
const server = createServer(async (req, res) => {
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); }
  else { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}), args: ['--no-sandbox'] });
const series = { vocabularyExtractMs: [], vocabularyParseMs: [], examExtractMs: [], examParseMs: [], phraseParseMs: [] };
try {
  for (let i = 0; i < RUNS; i++) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const r = await page.evaluate(() => {
      const out = {};
      const measure = (id, key) => {
        const el = document.getElementById(id);
        if (!el) return;
        let t0 = performance.now();
        const text = el.textContent;
        const extract = performance.now() - t0;
        t0 = performance.now();
        JSON.parse(text);
        out[key + 'Extract'] = extract;
        out[key + 'Parse'] = performance.now() - t0;
      };
      measure('vocabulary-data', 'vocabulary');
      measure('exam-data', 'exam');
      measure('phrase-data', 'phrase');
      return out;
    });
    series.vocabularyExtractMs.push(r.vocabularyExtract);
    series.vocabularyParseMs.push(r.vocabularyParse);
    series.examExtractMs.push(r.examExtract);
    series.examParseMs.push(r.examParse);
    series.phraseParseMs.push(r.phraseParse);
    await ctx.close();
  }
  const version = browser.version();
  const out = {
    protocolVersion: 1,
    generatedAt: new Date().toISOString(),
    runs: RUNS,
    environment: { browser: version, cpuModel: cpus()[0]?.model, cpuCount: cpus().length, totalMemMb: Math.round(totalmem() / 1048576), deviceProfile: 'desktop Linux sandbox; NOT a low-end Android device (DP-04 unknown)' },
    appBytes: bytes,
    staticBreakdown: { blocks: shares, codeBytes, dataBytes, dataSharePct: Math.round((1000 * dataBytes) / bytes) / 10, codeSharePct: Math.round((1000 * codeBytes) / bytes) / 10 },
    browserParseMs: Object.fromEntries(Object.entries(series).map(([k, v]) => [k, summarize(v)])),
    limitations: [
      'Measures only extraction and JSON.parse of each embedded block, not full startup, layout or rendering.',
      'Desktop Chromium in a Linux sandbox; low-end Android not measured.',
      'Each run is a fresh context and page load; the first parse in each page is recorded.',
      'Does not measure a modularized candidate: no candidate was built here, so no modular timing is claimed.'
    ]
  };
  await writeFile(path.join(HERE, 'results', 'payload_breakdown.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify({ dataSharePct: out.staticBreakdown.dataSharePct, codeSharePct: out.staticBreakdown.codeSharePct, browserParseMs: out.browserParseMs }, null, 2));
} finally {
  await browser.close();
  server.close();
}
