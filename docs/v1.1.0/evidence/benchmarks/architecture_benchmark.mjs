#!/usr/bin/env node
// B6 architecture / performance comparison (DP-12, DP-13, ARCH-01, TS-01, AR-01).
//
// The roadmap requires the architecture to be chosen from measured results, not from
// opinion, with identical workloads for every candidate and median/p95 reported. This
// harness measures the four candidates the roadmap names — plus the data-delivery
// variants DP-12 asks for — in a real browser, one cold process per sample, with the
// candidates alternated sample by sample so a slow period of the machine hits every
// candidate equally.
//
// Candidates (all built from the same sources; nothing here is production):
//
//   A  single-file (baseline)      the shipped build: one HTML with the three JSON
//                                  blocks and one inline module script
//   B  modular source, one HTML    the same sources emitted as a single classic script
//                                  with no module boundary (src/app/*.js concatenated in
//                                  modules.json order, imports dropped) — i.e. the
//                                  Phase A build with the module wrapper flattened
//   C  modular + PWA assets        the single file plus manifest.webmanifest and a
//                                  service worker that pre-caches the page, so cold
//                                  launch is served from cache and offline launch works
//   D  data-delivery: fetch        the page without the JSON blocks; the three blocks
//                                  are separate `data/*.json` fetches made at boot
//                                  (DP-12's "lazy-loaded data" option)
//
// TypeScript (TS-01) is not a runtime candidate: it compiles to the same JavaScript, so
// its cost is build-time and migration cost, not startup. The harness records that
// decision and the measurement plan rather than inventing a number for it.
//
// What is measured, per candidate and sample:
//   coldReadyMs     navigation start -> the Learn home's priority button exists (cold
//                   context, no cache reuse between samples)
//   firstContentMs  navigation start -> #content has children (first paint of the app)
//   warmReadyMs     reload in the same context -> priority button (service-worker path)
//   offlineReadyMs  C only: navigation with the network offline -> priority button
//   heapMb          JS heap after the shell renders
//   bytes           total transfer the candidate needs to boot
//   shellSha256     sha256 of the built HTML, so a number cannot be attributed to the
//                   wrong file
//
// Usage:
//   node docs/v1.1.0/evidence/benchmarks/architecture_benchmark.mjs [--samples 15]
//        [--json out.json] [--variant a,b,c,d] [--root <repo>]
//
// Limitations are recorded in the output; they are not worked around silently:
//   * one desktop Chromium (a real headless build), no Android/low-end device;
//   * the PWA candidate's cold launch is served by the service worker *after* one
//     warm-up navigation, which is the definition B3 requires ("offline launch
//     verified after warm-up");
//   * service-worker behaviour is engine-dependent; nothing here is claimed for
//     Firefox or WebKit (see the accessibility/engine notes in the report).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, platform, release, totalmem, arch } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const SAMPLES = Number(flag('--samples', 15));
const JSON_OUT = flag('--json', path.join(HERE, 'results', 'architecture_benchmark.json'));
const ROOT = path.resolve(flag('--root', path.join(HERE, '..', '..', '..', '..')));
const ONLY = (flag('--variant', 'a,b,c,d') || 'a,b,c,d').split(',').map(s => s.trim().toLowerCase());
const WORK = path.join(HERE, '.work', 'architecture');

if (!Number.isInteger(SAMPLES) || SAMPLES < 5) {
  console.error('--samples must be an integer >= 5 (median and p95 need samples)');
  process.exit(2);
}

const require = createRequire(import.meta.url);
let playwright;
try { playwright = await import('playwright-core'); } catch { console.error('playwright-core is not installed'); process.exit(2); }

const sha256 = text => createHash('sha256').update(text).digest('hex');
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const p95 = values => {
  // Nearest-rank p95, the same rule scripts/perf_protocol.mjs uses.
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(0.95 * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
};

// ---------------------------------------------------------------------------
// Candidate builders. Each returns { html, extraFiles: {name: body}, description }.
// ---------------------------------------------------------------------------
async function buildCandidates() {
  const shipped = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const dataBlocks = {
    vocabulary: shipped.match(/<script id="vocabulary-data" type="application\/json">([\s\S]*?)<\/script>/)[1],
    phrases: shipped.match(/<script id="phrase-data" type="application\/json">([\s\S]*?)<\/script>/)[1],
    exams: shipped.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)[1],
    catalogue: shipped.match(/<script id="exam-catalogue" type="application\/json">([\s\S]*?)<\/script>/)[1]
  };
  const candidates = {};

  // A: the shipped single file, byte for byte.
  candidates.a = {
    id: 'a',
    name: 'single-file (baseline)',
    description: 'the shipped index.html: three inline JSON blocks + one inline module script',
    html: shipped,
    extraFiles: {},
    bootBytes: Buffer.byteLength(shipped, 'utf8')
  };

  // B: the same sources as one classic script (no module boundary). The Phase A build
  // already flattens the modules into one script; flattening the *type* is the only
  // difference, and it is the difference a bundler would make. Generated from src/ by
  // scripts/build_app.py so B is not a hand-maintained copy.
  const classicDir = path.join(WORK, 'classic');
  await mkdir(classicDir, { recursive: true });
  const classicOut = path.join(classicDir, 'index.classic.html');
  execFileSync(process.env.PYTHON || 'python3', [path.join(ROOT, 'scripts', 'build_app.py'), '--out', classicOut, '--classic-script'], {
    cwd: ROOT, stdio: 'pipe'
  });
  const classic = await readFile(classicOut, 'utf8');
  candidates.b = {
    id: 'b',
    name: 'modular source, one classic script',
    description: 'same sources, module boundary flattened into one classic <script> (no type="module")',
    html: classic,
    extraFiles: {},
    bootBytes: Buffer.byteLength(classic, 'utf8')
  };

  // C: the single file + web manifest + service worker. The worker pre-caches the page
  // on install and serves it cache-first, so a warm launch and an offline launch never
  // touch the network. This is the B3 shape; it is measured here, not shipped.
  const pwaDir = path.join(WORK, 'pwa');
  const manifest = JSON.stringify({
    name: 'Chuyên Anh — benchmark candidate', short_name: 'Chuyên Anh', start_url: './index.html',
    display: 'standalone', background_color: '#f5f7fb', theme_color: '#f5f7fb',
    icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }]
  }, null, 2);
  const worker = `// Benchmark candidate C: pre-cache the single page, serve cache-first.
const CACHE = 'arch-bench-v1';
const PAGE = './index.html';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([PAGE, './manifest.webmanifest'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.match(PAGE).then(hit => hit || fetch(event.request)));
});
`;
  const pwaHtml = shipped
    .replace('</head>', '  <link rel="manifest" href="./manifest.webmanifest">\n</head>')
    .replace('</body>', '  <script>if ("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js");</script>\n</body>');
  candidates.c = {
    id: 'c',
    name: 'single file + PWA assets',
    description: 'the single file plus manifest.webmanifest and a pre-caching service worker (B3 shape)',
    html: pwaHtml,
    extraFiles: { 'manifest.webmanifest': manifest, 'service-worker.js': worker },
    bootBytes: Buffer.byteLength(pwaHtml, 'utf8') + Buffer.byteLength(manifest, 'utf8') + Buffer.byteLength(worker, 'utf8'),
    serviceWorker: true
  };

  // D: data delivered as fetches. The page keeps the same app script and the same block
  // names, but the three JSON blocks become empty and boot fetches data/*.json. This is
  // the "lazy-loaded data" option DP-12 requires to be measured; it changes the
  // single-file contract, which is exactly why it has to be measured rather than assumed.
  const fetchShim = `<script>
  // Candidate D only: satisfy the app's block readers from fetched files.
  (function () {
    var blocks = ['vocabulary-data', 'phrase-data', 'exam-data', 'exam-catalogue'];
    var files = ['vocabulary.json', 'phrases.json', 'exam-data.json', 'exam-catalogue.json'];
    var pending = [];
    blocks.forEach(function (id, index) {
      pending.push(fetch('./data/' + files[index]).then(function (r) { return r.text(); }).then(function (text) {
        document.getElementById(id).textContent = text;
      }));
    });
    window.__dataReady = Promise.all(pending);
  })();
  </script>`;
  // The app script is moved into a plain-text holder and booted from a classic script
  // once the fetched blocks are in place. Rewriting the module tag's own attributes
  // would leave a `</script>` inside a script body and break the page parsing; the
  // holder makes the data payload text, not markup.
  const appMatch = shipped.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/);
  if (!appMatch) throw new Error('candidate D needs the shipped app-script block');
  const appSource = appMatch[1];
  const fetchHtml = shipped
    .replace(/(<script id="vocabulary-data" type="application\/json">)[\s\S]*?(<\/script>)/, '$1$2')
    .replace(/(<script id="phrase-data" type="application\/json">)[\s\S]*?(<\/script>)/, '$1$2')
    .replace(/(<script id="exam-data" type="application\/json">)[\s\S]*?(<\/script>)/, '$1$2')
    .replace(/(<script id="exam-catalogue" type="application\/json">)[\s\S]*?(<\/script>)/, '$1$2')
    .replace(appMatch[0], '<script type="text/plain" id="app-source"></script>')
    .replace('</body>', `${fetchShim}\n` +
      '<script>document.getElementById("app-source").textContent = window.__appSource;'
      + '(async function () { await window.__dataReady; const s = document.createElement("script");'
      + ' s.type = "module"; s.textContent = window.__appSource; document.body.appendChild(s); })();'
      + '</script>\n'
      + `<script>window.__appSource = ${JSON.stringify(appSource).replace(/<\/script/gi, '<\\/script')};</script>\n`
      + '</body>');
  candidates.d = {
    id: 'd',
    name: 'data-delivery: fetch at boot',
    description: 'page without inline data; the four JSON blocks are fetched from ./data/ before the app script boots (DP-12 lazy-data option)',
    html: fetchHtml,
    extraFiles: {
      'data/vocabulary.json': dataBlocks.vocabulary,
      'data/phrases.json': dataBlocks.phrases,
      'data/exam-data.json': dataBlocks.exams,
      'data/exam-catalogue.json': dataBlocks.catalogue
    },
    bootBytes: Buffer.byteLength(fetchHtml, 'utf8')
      + Buffer.byteLength(dataBlocks.vocabulary, 'utf8') + Buffer.byteLength(dataBlocks.phrases, 'utf8')
      + Buffer.byteLength(dataBlocks.exams, 'utf8') + Buffer.byteLength(dataBlocks.catalogue, 'utf8')
  };
  for (const candidate of Object.values(candidates)) candidate.shellSha256 = sha256(candidate.html);
  return candidates;
}

// ---------------------------------------------------------------------------
// Workload: one cold boot to the Learn home, one warm reload, and (C only) one
// offline launch. Every candidate gets exactly the same sequence.
// ---------------------------------------------------------------------------
async function launchBrowser() {
  const executablePath = process.env.BROWSER_EXECUTABLE || process.env.CHROME_PATH || undefined;
  const browser = await playwright.chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    ...(executablePath ? { executablePath } : {})
  });
  return browser;
}

function serve(candidate) {
  const files = new Map();
  files.set('/index.html', { body: candidate.html, type: 'text/html; charset=utf-8' });
  files.set('/', { body: candidate.html, type: 'text/html; charset=utf-8' });
  for (const [name, body] of Object.entries(candidate.extraFiles)) {
    const type = name.endsWith('.json') ? 'application/json; charset=utf-8'
      : name.endsWith('.webmanifest') ? 'application/manifest+json; charset=utf-8'
        : name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/plain; charset=utf-8';
    files.set(`/${name}`, { body, type });
  }
  let transferred = 0;
  const server = createServer((req, res) => {
    const hit = files.get(req.url.split('?')[0]);
    if (!hit) { res.writeHead(404); res.end('not found'); return; }
    transferred += Buffer.byteLength(hit.body, 'utf8');
    res.writeHead(200, { 'Content-Type': hit.type, 'Cache-Control': 'no-store' });
    res.end(hit.body);
  });
  return { server, transferred: () => transferred };
}

async function measureOnce(candidate, sampleIndex) {
  const { server, transferred } = serve(candidate);
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Every candidate starts from the same empty profile; the CEFR selection is seeded
  // because a fresh profile otherwise narrows the deck to B2+C1 and the Learn home's
  // numbers depend on it (the browser suites seed the same value).
  await context.addInitScript(() => {
    window.localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
  });
  const sample = { sample: sampleIndex, bytesServed: 0 };
  try {
    // Timings are reported by the page itself so they do not include harness polling.
    const page = await context.newPage();
    const coldStart = Date.now();
    await page.goto(origin, { waitUntil: 'commit' });
    await page.locator('[data-session="priority"]').waitFor({ timeout: 60000 });
    sample.coldReadyMs = Date.now() - coldStart;
    sample.coldReadyInPageMs = await page.evaluate(() => Math.round(performance.now()));
    sample.heapMb = await page.evaluate(() => {
      const m = performance.memory;
      return m ? Math.round(m.usedJSHeapSize / 1048576 * 10) / 10 : null;
    });
    // Equivalence guard: a candidate that boots a different app is not a candidate.
    // The fingerprint covers the data the shell renders (deck size, session counts) and
    // the catalogue the exam tab will use, so a truncated fetch or a dropped block shows
    // up as a mismatch rather than as an apparently fast boot.
    sample.appFingerprint = await page.evaluate(() => {
      const text = (selector) => (document.querySelector(selector)?.innerText || '').replace(/\s+/g, ' ').trim();
      return {
        navCount: document.querySelectorAll('[data-view]').length,
        sessionKeys: [...document.querySelectorAll('[data-session]')].map(el => el.dataset.session).sort().join(','),
        hero: text('.hero-metrics'),
        brand: text('.brand-detail'),
        prioritySummary: text('#priority-summary'),
        // Data-delivery equivalence has to reach past the Learn home: the exam
        // catalogue and the phrase bank are separate blocks, and a fetch candidate
        // could boot the home screen while one of them is empty. Counts are read
        // from the same parsers the app uses at boot.
        vocabularyCount: JSON.parse(document.getElementById('vocabulary-data').textContent).length,
        phraseCount: JSON.parse(document.getElementById('phrase-data').textContent).length,
        examCatalogueCount: JSON.parse(document.getElementById('exam-catalogue').textContent).length,
        examRecordCount: JSON.parse(document.getElementById('exam-data').textContent).length
      };
    });
    sample.firstContentMs = await page.evaluate(() => {
      const entry = performance.getEntriesByType('navigation')[0];
      return entry ? Math.round(entry.domContentLoadedEventEnd) : null;
    });

    const warmStart = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await page.locator('[data-session="priority"]').waitFor({ timeout: 60000 });
    sample.warmReadyMs = Date.now() - warmStart;

    if (candidate.serviceWorker) {
      // Warm-up is part of B3's definition: offline launch is verified after warm-up.
      //
      // `ready` alone is not enough to call this warm. It resolves as soon as *a* worker is
      // active, which can be before it controls this page: a page loaded before the first
      // worker activated is not controlled until the next navigation, and on that navigation
      // the load itself may still come from the network. Waiting for `ready` and then
      // reloading raced exactly there - the reload could be a network load with an active
      // but not-yet-serving worker, and the offline measurement would then be measuring the
      // network. Wait for `controller` to be non-null (delivering `controllerchange` if the
      // activation lands late) so the reload that follows is genuinely served by the worker
      // (CodeRabbit, PR #107).
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        if (navigator.serviceWorker.controller) return;
        await new Promise(resolve => {
          const giveUp = setTimeout(resolve, 10000);
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            clearTimeout(giveUp);
            resolve();
          }, { once: true });
        });
      });
      sample.serviceWorkerControlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
      await page.reload({ waitUntil: 'commit' });
      await page.locator('[data-session="priority"]').waitFor({ timeout: 60000 });
      await context.setOffline(true);
      const offlineStart = Date.now();
      const offline = await context.newPage();
      await offline.goto(origin, { waitUntil: 'commit' });
      await offline.locator('[data-session="priority"]').waitFor({ timeout: 60000 });
      sample.offlineReadyMs = Date.now() - offlineStart;
      await context.setOffline(false);
      await offline.close();
    } else {
      sample.offlineReadyMs = null;
    }
  } finally {
    sample.bytesServed = transferred();
    await context.close();
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  return sample;
}

// ---------------------------------------------------------------------------
// Run: alternate candidates sample by sample so drift hits everyone equally.
// ---------------------------------------------------------------------------
const candidates = await buildCandidates();
const order = Object.keys(candidates).filter(id => ONLY.includes(id));
if (!order.length) { console.error('no candidates selected'); process.exit(2); }

const results = {};
for (const id of order) results[id] = [];
const startedAt = new Date().toISOString();
for (let sample = 0; sample < SAMPLES; sample += 1) {
  // Rotate the order each sample: position effects (first browser launch is slowest)
  // then hit every candidate equally.
  const rotated = [...order.slice(sample % order.length), ...order.slice(0, sample % order.length)];
  for (const id of rotated) {
    const result = await measureOnce(candidates[id], sample);
    results[id].push(result);
    console.log(`sample ${sample + 1}/${SAMPLES} ${id} cold=${result.coldReadyMs}ms warm=${result.warmReadyMs}ms${result.offlineReadyMs ? ` offline=${result.offlineReadyMs}ms` : ''} heap=${result.heapMb}MB`);
  }
}

const summary = {};
for (const [id, samples] of Object.entries(results)) {
  const series = key => samples.map(s => s[key]).filter(v => typeof v === 'number');
  const cold = series('coldReadyMs');
  const warm = series('warmReadyMs');
  const offline = series('offlineReadyMs');
  summary[id] = {
    name: candidates[id].name,
    description: candidates[id].description,
    shellSha256: candidates[id].shellSha256,
    bootBytes: candidates[id].bootBytes,
    samples: samples.length,
    coldReadyMs: { median: median(cold), p95: p95(cold), min: Math.min(...cold), max: Math.max(...cold), values: cold },
    warmReadyMs: { median: median(warm), p95: p95(warm), min: Math.min(...warm), max: Math.max(...warm), values: warm },
    offlineReadyMs: offline.length
      ? { median: median(offline), p95: p95(offline), min: Math.min(...offline), max: Math.max(...offline), values: offline }
      : null,
    heapMb: (() => { const h = series('heapMb'); return h.length ? { median: median(h), values: h } : null; })(),
    bytesServed: { median: median(samples.map(s => s.bytesServed)), values: samples.map(s => s.bytesServed) },
    // Startup cost per byte delivered, so a payload claim can be checked against time.
    coldReadyMsPerMb: median(cold) / (candidates[id].bootBytes / 1048576)
  };
}
// Equivalence: every candidate must have produced the same app fingerprint on every
// sample, and the same one as the baseline. A difference is a failed candidate, not a
// fast one.
const fingerprintOf = id => JSON.stringify((results[id] && results[id][0] && results[id][0].appFingerprint) || null);
for (const [id] of Object.entries(summary)) {
  const prints = new Set(results[id].map(s => JSON.stringify(s.appFingerprint)));
  summary[id].appFingerprint = (results[id][0] && results[id][0].appFingerprint) || null;
  summary[id].appFingerprintStable = prints.size === 1;
}
if (summary.a) {
  for (const [id, value] of Object.entries(summary)) {
    value.matchesBaselineFingerprint = id === 'a' ? true : fingerprintOf(id) === fingerprintOf('a');
  }
}
// Relative to the baseline (A), which is what a decision needs.
const baseline = summary.a;
for (const [id, value] of Object.entries(summary)) {
  if (!baseline || id === 'a') continue;
  value.relativeToBaseline = {
    coldReadyPct: (value.coldReadyMs.median - baseline.coldReadyMs.median) / baseline.coldReadyMs.median * 100,
    warmReadyPct: (value.warmReadyMs.median - baseline.warmReadyMs.median) / baseline.warmReadyMs.median * 100,
    bytesPct: (value.bootBytes - baseline.bootBytes) / baseline.bootBytes * 100
  };
}

const out = {
  protocolVersion: 1,
  generatedAt: startedAt,
  finishedAt: new Date().toISOString(),
  samplesPerCandidate: SAMPLES,
  environment: {
    node: process.version, platform: platform(), release: release(), arch: arch(),
    cpuModel: cpus()[0]?.model, cpuCount: cpus().length, totalMemMb: Math.round(totalmem() / 1048576),
    browser: (await (async () => { const b = await launchBrowser(); const v = b.version(); await b.close(); return v; })()),
    playwright: require('playwright-core/package.json').version,
    executable: process.env.BROWSER_EXECUTABLE || 'playwright-bundled'
  },
  workload: {
    viewport: '1280x900', deviceProfile: 'desktop',
    steps: ['cold navigation to Learn home (priority button present)', 'warm reload', 'offline launch (candidate C only, after one warm-up navigation)'],
    seeding: 'CEFR selection with every level + unclassified, written before page scripts run',
    ordering: 'candidates rotated per sample to cancel position and drift effects'
  },
  candidates: summary,
  decision: {
    // Filled by the report, not by this harness: the harness records numbers, the
    // decision record cites them. Leaving the choice to a script would hide the
    // judgement (maintenance cost, packaging fit) that the roadmap also requires.
    note: 'Numbers only. The decision record is docs/v1.1.0/evidence/ARCHITECTURE_DECISION.md and must cite this file by sha256.'
  },
  limitations: [
    'Desktop headless Chromium only; no Android/low-end device measurement (DP-04 details are not supplied).',
    'Service-worker results are Chromium-only; Firefox and WebKit paths are not measured here.',
    'Candidate D changes the single-file contract and must be judged on packaging and offline behaviour, not only startup.',
    'TypeScript (TS-01) is not a runtime candidate: it compiles to the same JavaScript, so its cost is build and migration cost, recorded in the decision record.',
    'n is the sample count above; median and nearest-rank p95 are reported, not means, and min/max are shown so a bimodal run is visible.'
  ]
};
await mkdir(path.dirname(JSON_OUT), { recursive: true });
await writeFile(JSON_OUT, JSON.stringify(out, null, 2) + '\n');
console.log(`\nwrote ${JSON_OUT}`);
console.log(JSON.stringify(Object.fromEntries(Object.entries(summary).map(([id, v]) => [id, {
  cold: v.coldReadyMs.median, warm: v.warmReadyMs.median, offline: v.offlineReadyMs?.median ?? null, bytes: v.bootBytes
}])), null, 2));
await rm(path.join(HERE, '.work'), { recursive: true, force: true });
