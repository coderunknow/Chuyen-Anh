#!/usr/bin/env node
// Compare two V8 heap snapshots (.heapsnapshot, as written by perf_exam_soak.mjs --snapshot-minutes).
// Aggregates live objects by (node type, name) and reports the largest growth in object count and
// self size, plus detached DOM nodes and listener-like objects. It attributes growth; it does not
// prove why an object is retained. Read the retainers for the top growers in DevTools before concluding.
//
// Detached DOM is counted from the snapshot's `detachedness` field (2 = detached, 1 = attached).
// --retainer-of <regex>: prints the shortest retaining path from the GC root to one detached node
// whose name matches the regex in the AFTER snapshot (weak edges are ignored), to name the holder.
//
// Usage: node scripts/heap_snapshot_diff.mjs before.heapsnapshot after.heapsnapshot [--top 25] [--json out.json] [--retainer-of 'HTMLButtonElement']

import { readFile, writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const files = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const TOP = Number(flag('--top', 25));
const JSON_OUT = flag('--json', null);
const RETAINER = flag('--retainer-of', null);
if (files.length !== 2) {
  console.error('usage: node scripts/heap_snapshot_diff.mjs before.heapsnapshot after.heapsnapshot [--top 25] [--json out.json]');
  process.exit(2);
}

async function aggregate(file, { retainer = null } = {}) {
  const snap = JSON.parse(await readFile(file, 'utf8'));
  const meta = snap.snapshot.meta;
  const fields = meta.node_fields;
  const typeNames = meta.node_types[0];
  const iType = fields.indexOf('type');
  const iName = fields.indexOf('name');
  const iSize = fields.indexOf('self_size');
  const stride = fields.length;
  const strings = snap.strings;
  const nodes = snap.nodes;
  const iDetached = fields.indexOf('detachedness');
  const byKey = new Map();
  const total = { count: 0, size: 0 };
  const detached = { count: 0, size: 0, byName: new Map() };
  let listeners = 0;
  let sampleIndex = -1;
  for (let i = 0; i < nodes.length; i += stride) {
    const type = typeNames[nodes[i + iType]];
    const name = strings[nodes[i + iName]];
    const size = nodes[i + iSize];
    const isDetached = nodes[i + iDetached] === 2;
    if (type === 'hidden' || type === 'synthetic' || type === 'code') continue;
    const key = `${type}|${name.length > 120 ? name.slice(0, 120) : name}`;
    const entry = byKey.get(key) || { type, name: key.split('|').slice(1).join('|'), count: 0, size: 0 };
    entry.count += 1;
    entry.size += size;
    byKey.set(key, entry);
    total.count += 1;
    total.size += size;
    if (isDetached) {
      detached.count += 1;
      detached.size += size;
      detached.byName.set(name, (detached.byName.get(name) || 0) + 1);
      if (retainer && sampleIndex < 0 && new RegExp(retainer).test(name)) sampleIndex = i;
    }
    if (/EventListener|listener/i.test(name)) listeners += 1;
  }
  const path = retainer && sampleIndex >= 0 ? shortestRetainerPath(snap, sampleIndex) : null;
  return { byKey, total, detached, listeners, path };
}

// Breadth-first search from the GC root (node 0) over strong edges; returns the chain to `target`.
function shortestRetainerPath(snap, target) {
  const meta = snap.snapshot.meta;
  const nf = meta.node_fields.length;
  const ef = meta.edge_fields.length;
  const iEdgeCount = meta.node_fields.indexOf('edge_count');
  const iEdgeType = meta.edge_fields.indexOf('type');
  const iEdgeName = meta.edge_fields.indexOf('name_or_index');
  const iToNode = meta.edge_fields.indexOf('to_node');
  const edgeTypes = meta.edge_types[0];
  const nodeTypes = meta.node_types[0];
  const nodes = snap.nodes;
  const edges = snap.edges;
  const nodeCount = nodes.length / nf;
  const firstEdge = new Uint32Array(nodeCount + 1);
  for (let n = 0; n < nodeCount; n += 1) firstEdge[n + 1] = firstEdge[n] + nodes[n * nf + iEdgeCount] * ef;
  const parent = new Int32Array(nodeCount).fill(-1);
  const parentEdge = new Int32Array(nodeCount).fill(-1);
  const seen = new Uint8Array(nodeCount);
  const queue = new Int32Array(nodeCount);
  let head = 0, tail = 0;
  queue[tail++] = 0; seen[0] = 1;
  const targetNode = target / nf;
  while (head < tail) {
    const n = queue[head++];
    if (n === targetNode) break;
    for (let e = firstEdge[n]; e < firstEdge[n + 1]; e += ef) {
      if (edgeTypes[edges[e + iEdgeType]] === 'weak') continue;
      const to = edges[e + iToNode] / nf;
      if (seen[to]) continue;
      seen[to] = 1; parent[to] = n; parentEdge[to] = e; queue[tail++] = to;
    }
  }
  if (!seen[targetNode]) return { found: false };
  const chain = [];
  for (let n = targetNode; n !== 0 && parent[n] >= 0; n = parent[n]) {
    const e = parentEdge[n];
    const et = edgeTypes[edges[e + iEdgeType]];
    const raw = edges[e + iEdgeName];
    const edgeLabel = (et === 'element' || et === 'hidden') ? `[${raw}]` : String(snap.strings[raw]).slice(0, 60);
    const p = parent[n];
    chain.push({ via: `${et}:${edgeLabel}`, from: `${nodeTypes[nodes[p * nf + 0]]} ${snap.strings[nodes[p * nf + 1]].slice(0, 80)}`, to: `${nodeTypes[nodes[n * nf + 0]]} ${snap.strings[nodes[n * nf + 1]].slice(0, 80)}` });
  }
  return { found: true, hops: chain.length, chain: chain.reverse() };
}

const before = await aggregate(files[0]);
const after = await aggregate(files[1], { retainer: RETAINER });
const rows = [];
for (const [key, a] of after.byKey) {
  const b = before.byKey.get(key) || { count: 0, size: 0 };
  rows.push({ type: a.type, name: a.name, countBefore: b.count, countAfter: a.count, countDelta: a.count - b.count, sizeDeltaBytes: a.size - b.size });
}
for (const [key, b] of before.byKey) {
  if (!after.byKey.has(key)) rows.push({ type: b.type, name: b.name, countBefore: b.count, countAfter: 0, countDelta: -b.count, sizeDeltaBytes: -b.size });
}
const bySizeAll = [...rows].sort((x, y) => y.sizeDeltaBytes - x.sizeDeltaBytes);
const byCount = [...rows].sort((x, y) => y.countDelta - x.countDelta).slice(0, TOP);
// The split is computed over EVERY aggregated row, never over the truncated display list: summing
// the top-N rows and calling the result a heap total under-reports it, and the whole point of this
// pair is that the two totals are read as the answer (see the comment on jsHeapGrowth below).
const jsRows = bySizeAll.filter(r => isJs(r.type));
const nativeRows = bySizeAll.filter(r => !isJs(r.type));
const bySize = bySizeAll.slice(0, TOP);
const summary = {
  files: files.map(f => f),
  liveObjects: { before: before.total.count, after: after.total.count, delta: after.total.count - before.total.count },
  selfSizeMB: { before: round(before.total.size / 1048576), after: round(after.total.size / 1048576), delta: round((after.total.size - before.total.size) / 1048576) },
  detachedDom: { before: { count: before.detached.count, sizeKB: round(before.detached.size / 1024) }, after: { count: after.detached.count, sizeKB: round(after.detached.size / 1024) }, topNamesAfter: [...after.detached.byName].sort((a, b) => b[1] - a[1]).slice(0, 40) },
  retainerPathToDetached: after.path,
  listenerLikeObjects: { before: before.listeners, after: after.listeners },
  // The headline pair, split by what it actually is. A snapshot mixes the JavaScript heap with
  // Blink's own objects, and the two must never be added together: `native` rows (anything named
  // `blink::*`, `system / *`, `TaskAttributionTiming`, …) are browser-internal objects reported
  // because the renderer mediates them, not memory the app allocates. Reading a large native
  // growth as a JavaScript leak is the exact mistake this split exists to prevent - it cost a
  // diagnosis on the Phase A soak, where `blink::MediaQuery` looked like a 0.67 MB leak and turned
  // out to be Chromium's mediated CSS objects, 32 B each, that the app never created.
  jsHeapGrowth: rank(jsRows, round),
  nativeGrowth: rank(nativeRows, round),
  topSelfSizeGrowth: bySize.map(fmt),
  topCountGrowth: byCount.map(fmt),
};
function round(v) { return Math.round(v * 100) / 100; }
function fmt(r) { return { type: r.type, name: r.name, countBefore: r.countBefore, countAfter: r.countAfter, countDelta: r.countDelta, sizeDeltaKB: round(r.sizeDeltaBytes / 1024) }; }
// V8 object types are `hidden`, `object`, `string`, `code`, `closure`, `synthetic`, `concatenated
// string`, `sliced string`, `array`, `number`, `regexp`, `symbol`, `bigint` and `object shape`.
// Everything else in a Chromium snapshot is a `native` row (Blink, V8 internals, timers).
function isJs(type) {
  return type !== 'native';
}
// Totals here are exhaustive over every row of that kind, not just the reported `top`. `shares`
// says how many distinct (type, name) rows the totals were summed from, so a reader can tell an
// exhaustive total from a truncated one.
function rank(rows, roundFn) {
  return {
    selfSizeDeltaKB: roundFn(rows.reduce((s, r) => s + r.sizeDeltaBytes, 0) / 1024),
    countDelta: rows.reduce((s, r) => s + r.countDelta, 0),
    rows: rows.length,
    top: rows.slice(0, 5).map(fmt),
  };
}
// Exhaustiveness invariant. Every aggregated row falls in exactly one of the two buckets, so the
// two totals must reproduce the overall delta exactly. If this ever trips, a bucket is truncated or
// a row landed in neither - and a truncated "heap total" is how this report once published the
// wrong number. Fail loudly instead of printing a plausible-looking summary.
const splitCount = summary.jsHeapGrowth.countDelta + summary.nativeGrowth.countDelta;
if (splitCount !== summary.liveObjects.delta) {
  throw new Error(
    `jsHeapGrowth + nativeGrowth countDelta (${splitCount}) must equal liveObjects.delta ` +
    `(${summary.liveObjects.delta}); the split is not exhaustive`
  );
}
const text = JSON.stringify(summary, null, 2);
if (JSON_OUT) await writeFile(JSON_OUT, `${text}\n`, 'utf8');
console.log(text);
