// SEC-01 executable invariant for the static-reasoned innerHTML sites.
//
// The register (docs/phase-a/sec01-innerhtml-register.json) records, for each
// static-reasoned site, the reviewed list of every ${…} expression that reaches its
// markup (`interpolations`). This test re-extracts the list from the shipped source
// with scripts/sec01_interpolations.mjs and requires an exact match. A new or
// changed interpolation in a static site therefore fails until it is reviewed and
// recorded; a runtime-verified site is not part of this check.
//
// Negative controls at the end show that the comparison catches an injected raw
// interpolation and an unreviewed change in a helper that a site calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const mod = await import(pathToFileURL(path.join(here, '..', 'scripts', 'sec01_interpolations.mjs')).href);
const register = JSON.parse(readFileSync(mod.REGISTER, 'utf8'));

const STATIC_CLASSES = new Set(['constant', 'numeric', 'escaped']);
const isStatic = entry => STATIC_CLASSES.has(entry.classification) && String(entry.verification || '').startsWith('static:');

// Returns [{ index, recorded, actual }] for every static site whose list differs.
function mismatches(sites = mod.inventory()) {
  const out = [];
  if (sites.length !== register.sites.length) return [{ index: -1, recorded: null, actual: null, reason: 'site count' }];
  sites.forEach((site, index) => {
    const entry = register.sites[index];
    if (!isStatic(entry)) return;
    const actual = mod.siteInterpolations(site, entry.templateFunctions || []);
    const recorded = entry.interpolations;
    if (!Array.isArray(recorded)) { out.push({ index, recorded, actual, reason: 'not recorded' }); return; }
    if (JSON.stringify(recorded) !== JSON.stringify(actual)) out.push({ index, recorded, actual, reason: 'changed' });
  });
  return out;
}

test('SEC-01 static: every static-reasoned site has a recorded, reviewed interpolation list', () => {
  const staticIds = register.sites.filter(isStatic).length;
  assert.ok(staticIds >= 16, `expected at least 16 static-reasoned sites, found ${staticIds}`);
  for (const entry of register.sites.filter(isStatic)) {
    assert.ok(Array.isArray(entry.interpolations), `site ${entry.id} has no reviewed interpolation list`);
  }
});

test('SEC-01 static: the shipped source matches each recorded interpolation list exactly', () => {
  assert.deepEqual(mismatches(), [], 'a static site changed; review its new interpolations and re-record them');
});

test('SEC-01 static: no static site interpolates a raw field name it has not reviewed', () => {
  // A field name that carries learner or vocabulary data must never appear bare in a static site.
  const RAW = /\$\{\s*(entry|item|record|sense|exam|question|turn)\.(word|meaning|text|example|en|vi|notes|province)\b/;
  for (const entry of register.sites.filter(isStatic)) {
    for (const expr of entry.interpolations) {
      assert.equal(RAW.test('${' + expr + '}'), false, `site ${entry.id} interpolates raw data: ${expr}`);
    }
  }
});

// ---- Negative controls -----------------------------------------------------

test('SEC-01 static negative control: an injected raw interpolation in a static site is detected', () => {
  const sites = mod.inventory();
  // Site id 1: the top-level error shell (static, escaped). It is located by its stable id, not by its
  // position, because the register is ordered by file and a moved site changes positions.
  const index = register.sites.findIndex(entry => entry.id === 1);
  assert.ok(index >= 0, 'the error shell (site id 1) is in the register');
  const site = sites[index];
  assert.ok(site.src.includes('<main class='), 'the tamper target is the error shell markup');
  const tampered = { ...site, src: site.src.replace('<main class=', '<main data-x="${entry.word}" class=') };
  const list = mod.siteInterpolations(tampered, register.sites[index].templateFunctions || []);
  assert.ok(list.includes('entry.word'), 'the scanner must see the injected expression');
  const sitesTampered = sites.map((s, i) => (i === index ? tampered : s));
  const found = mismatches(sitesTampered);
  assert.ok(found.some(m => m.index === index), 'the comparison must flag the tampered site');
});

test('SEC-01 static negative control: an unreviewed change inside a helper the site calls is detected', () => {
  const sites = mod.inventory();
  // The shell site (renderShellView) calls navButton/miniStat/interfaceSwitchMarkup: their templates are part of its list.
  const index = sites.findIndex(site => site.file === 'src/app/app/shell-view.js');
  assert.ok(index >= 0, 'the shell site is inventoried in shell-view.js');
  const site = sites[index];
  const helperAnchor = 'function miniStat(value, label) { return `<div class=\"mini-stat\"><strong>${value}</strong>';
  assert.ok(site.src.includes(helperAnchor), 'control anchor must exist in the shipped helper');
  const tamperedSrc = site.src.replace(helperAnchor, helperAnchor.replace('${value}', '${value}${currentStats.raw}'));
  const tampered = { ...site, src: tamperedSrc };
  const sitesTampered = sites.map((s, i) => (i === index ? tampered : s));
  assert.ok(mismatches(sitesTampered).some(m => m.index === index), 'a helper change must break the recorded list');
});

test('SEC-01 static: the sink inventory sees every innerHTML assignment form', () => {
  // The register is only as complete as the scanner that builds it. Matching a single
  // `el.innerHTML = ` form would let `el.innerHTML += untrusted` or `el['innerHTML'] = untrusted`
  // ship without ever being classified, so each form has to be recognised as a sink.
  const sinks = [
    'node.innerHTML = `<b>${raw}</b>`;',
    'node.innerHTML += `<b>${raw}</b>`;',
    "node['innerHTML'] = `<b>${raw}</b>`;",
    'node["innerHTML"] += `<b>${raw}</b>`;',
    '  el.innerHTML = `<p>${value}</p>`;',
    // A brand-new element's innerHTML is '', so each logical assignment really does write the
    // right-hand side into the HTML. Missing them let `node.innerHTML ||= userInput` ship without
    // ever entering the register.
    'node.innerHTML ||= userInput;',
    'node.innerHTML &&= userInput;',
    'node.innerHTML ??= userInput;',
    "node['innerHTML'] ||= userInput;",
  ];
  assert.deepEqual(mod.sinkLines(sinks), [0, 1, 2, 3, 4, 5, 6, 7, 8], 'all nine sink forms are inventoried');
  const notSinks = [
    'if (node.innerHTML == other) {',
    'if (node.innerHTML === other) {',
    'const before = node.innerHTML;',
    "if (node['innerHTML'] === value) {",
    'node.title = `<b>${raw}</b>`;',
    'const html = node.innerHTML + suffix;',
  ];
  assert.deepEqual(mod.sinkLines(notSinks), [], 'comparisons, reads and other attributes are not sinks');
});
