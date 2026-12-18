// SEC-01 code-level invariant: every `${…}` slot of a static-reasoned innerHTML site
// is either proved by scripts/sec01_invariants.mjs, or frozen in its exception list
// with the reason the classifier could not prove it.
//
// The companion test in sec01-static-interpolations.test.mjs answers "did the reviewed
// list change?". This one answers the second question: "is what is in the list safe?".
// It reads the shipped source, classifies every slot of every static site, and fails
// when a slot is neither proved nor explicitly excepted — so a new expression cannot
// ship in a static site merely because somebody recorded it.
//
// The exception list is a reviewable artefact: it is bounded, every entry must still
// occur in shipped source, and the two negative controls below show that an injected
// raw interpolation and a removed escaper both fail the gate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const inv = await import(pathToFileURL(path.join(here, '..', 'scripts', 'sec01_invariants.mjs')).href);
const scan = await import(pathToFileURL(path.join(here, '..', 'scripts', 'sec01_interpolations.mjs')).href);

const register = JSON.parse(readFileSync(scan.REGISTER, 'utf8'));
const STATIC_CLASSES = new Set(['constant', 'numeric', 'escaped']);
const isStatic = entry => STATIC_CLASSES.has(entry.classification) && String(entry.verification || '').startsWith('static:');

const sites = scan.inventory();

function failuresOf(reg, list) {
  return inv.audit(reg, list).filter(row =>
    row.kind === 'unproven' && !row.reviewed && !inv.EXCEPTIONS.has(row.expr));
}

test('SEC-01 invariants: every static site slot is classified, none skipped', () => {
  const rows = inv.audit(register, sites);
  const staticSites = register.sites.filter(isStatic).length;
  assert.ok(staticSites >= 16, `expected at least 16 static sites, found ${staticSites}`);
  assert.ok(rows.length >= 300, `expected to classify every static slot, got ${rows.length}`);
  for (const row of rows) {
    assert.ok(row.kind && row.why, `slot ${row.expr} produced no verdict`);
  }
});

test('SEC-01 invariants: every static slot is proved or frozen with a reason', () => {
  const bad = failuresOf(register, sites);
  assert.deepEqual(
    bad.map(row => `${row.file} #${row.id}: ${row.expr}`),
    [],
    'an interpolation is neither proved by the classifier nor in EXCEPTIONS');
});

test('SEC-01 invariants: the exception list is bounded and still matches shipped source', () => {
  assert.ok(inv.EXCEPTIONS.size <= 45, `exception list grew to ${inv.EXCEPTIONS.size}`);
  const shipped = new Set();
  for (const site of sites) shipped.add(site.src);
  for (const [expr, reason] of inv.EXCEPTIONS) {
    assert.ok(reason && reason.length > 40, `exception has no written reason: ${expr}`);
    const flat = expr.replace(/\s+/g, ' ').trim();
    assert.ok(
      [...shipped].some(text => text.replace(/\s+/g, ' ').includes(flat)),
      `stale exception, no longer in shipped source: ${expr.slice(0, 80)}`);
  }
});

test('SEC-01 invariants: the classifier is deterministic', () => {
  const first = inv.audit(register, sites).map(r => `${r.kind}|${r.expr}`).join('\n');
  const second = inv.audit(register, sites).map(r => `${r.kind}|${r.expr}`).join('\n');
  assert.equal(first, second);
});

// ---- Negative controls -----------------------------------------------------

test('SEC-01 invariants negative control: an injected raw interpolation fails the gate', () => {
  const index = register.sites.findIndex(entry => entry.id === 1);
  assert.ok(index >= 0, 'the error shell (site id 1) is in the register');
  const site = sites[index];
  assert.ok(site.src.includes('<main class='), 'the tamper target is the error shell markup');
  const tampered = { ...site, src: site.src.replace('<main class=', '<main data-x="${entry.word}" class=') };
  const list = sites.map((s, i) => (i === index ? tampered : s));
  const reg = structuredClone(register);
  reg.sites[index].interpolations = scan.siteInterpolations(tampered, reg.sites[index].templateFunctions || []);
  const bad = failuresOf(reg, list);
  assert.ok(
    bad.some(row => row.expr === 'entry.word'),
    'the injected raw slot must be neither proved nor excepted');
});

test('SEC-01 invariants negative control: dropping the escaper inside a helper fails the gate', () => {
  // sessionCard() writes its title through escapeHtml(); interpolating the parameter
  // directly leaves a slot the classifier cannot prove, and it is not in EXCEPTIONS.
  const index = sites.findIndex(s => s.file === 'src/app/app/learn-view.js');
  assert.ok(index >= 0, 'learn-view.js is inventoried');
  const anchor = '${escapeHtml(title)}';
  assert.ok(sites[index].src.includes(anchor), 'the escaper anchor exists in sessionCard');
  // Replacing the escaper with an unknown function leaves a slot no rule can prove.
  const tampered = { ...sites[index], src: sites[index].src.replace(anchor, '${rawText(title)}') };
  const list = sites.map((s, i) => (i === index ? tampered : s));
  const reg = structuredClone(register);
  reg.sites[index].interpolations = scan.siteInterpolations(tampered, reg.sites[index].templateFunctions || []);
  const bad = failuresOf(reg, list);
  assert.ok(
    bad.some(row => row.expr === 'rawText(title)'),
    'the slot whose escaper was removed must be neither proved nor excepted');
});
