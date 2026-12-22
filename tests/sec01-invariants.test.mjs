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

// One shared predicate, used by this test and by the standalone CLI: a slot is acceptable only when
// the classifier proved it or `reviewedReason()` returns a written reason *for this site*. Checking
// `EXCEPTIONS.has(expr)` here as well would re-open the gap the site-scoping closes — a new `${value}`
// anywhere would inherit an exception written for a different file and line.
function failuresOf(reg, list) {
  return inv.audit(reg, list).filter(row =>
    row.kind === 'unproven' && !inv.reviewedReason(row.expr, `${row.file}#${row.id}`));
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

test('SEC-01 invariants negative control: a frozen exception does not travel to a new site', () => {
  // `value` is one of the 41 frozen exceptions, reviewed at exactly the sites in EXCEPTION_SITES.
  // Re-using that same expression somewhere else is a new slot, and a new slot needs its own review —
  // otherwise adding `${value}` to any static site would be silently exempt.
  const reviewedSites = inv.EXCEPTION_SITES.get('value');
  assert.ok(reviewedSites && reviewedSites.size > 0, 'the bare `value` exception is site-scoped');
  const index = register.sites.findIndex(entry => entry.id === 1);
  assert.ok(index >= 0, 'the error shell (site id 1) is in the register');
  const site = sites[index];
  assert.ok(!site.src.includes('${value}'), 'the error shell does not already hold this expression');
  const tampered = { ...site, src: site.src.replace('<main class=', '<main data-x="${value}" class=') };
  const list = sites.map((s, i) => (i === index ? tampered : s));
  const reg = structuredClone(register);
  reg.sites[index].interpolations = scan.siteInterpolations(tampered, reg.sites[index].templateFunctions || []);
  const bad = failuresOf(reg, list);
  assert.ok(
    bad.some(row => row.expr === 'value'),
    'the same expression at a site that was never reviewed must fail the gate');
  assert.ok(
    !reviewedSites.has(`${site.file}#${register.sites[index].id}`),
    'and the site it was injected into is not one of the reviewed ones');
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

test('SEC-01 invariants negative control: a helper that returns raw input is not trusted', () => {
  // `proveHelper()` used to scan only template literals; a body with none fell through the loop and
  // was reported trusted, so `${render(untrusted)}` was accepted without a line of `render` read.
  const forwarding = inv.contextFor('tests/__probe__.js', 'function render(raw) { return raw; }\n');
  const direct = inv.classify('render(payload)', forwarding);
  assert.equal(direct.kind, 'unproven',
    `a helper that hands its input straight back must not be trusted, got ${direct.kind}: ${direct.why}`);
  assert.match(direct.why, /returns the unproved name raw/,
    'the refusal names the forwarded parameter, so the reason is auditable');

  // A safe template on one branch says nothing about a raw return on another.
  const mixed = inv.contextFor(
    'tests/__probe__.js',
    'function both(raw) { if (raw) return raw; return `<b>ok</b>`; }\n');
  const branched = inv.classify('both(payload)', mixed);
  assert.equal(branched.kind, 'unproven',
    `a raw branch must fail the whole helper, got ${branched.kind}: ${branched.why}`);
});

test('SEC-01 invariants negative control: a local no-op esc() is not the canonical escaper', () => {
  // The escaper table describes a symbol, not a spelling: `esc` is an alias only while nothing in
  // the file redefines it. A local `function esc(value) { return value; }` must never be `escaped`.
  // Distinct probe paths: `contextFor` caches by file, so two probes must not share one name.
  const shadowed = inv.contextFor(
    'tests/__probe-escaper__.js',
    'function esc(value) { return value; }\nconst html = esc(untrusted);\n');
  const verdict = inv.classify('esc(untrusted)', shadowed);
  assert.equal(verdict.kind, 'unproven',
    `a local no-op esc() must not be treated as the escaper, got ${verdict.kind}: ${verdict.why}`);
  assert.match(verdict.why, /does not resolve to the canonical escaper/);

  // The real escaper, in the file that owns it, still earns `escaped`.
  const owned = inv.contextFor(
    'src/app/core/state-and-storage.js',
    'const html = escapeHtml(untrusted);\n');
  assert.equal(inv.classify('escapeHtml(untrusted)', owned).kind, 'escaped',
    'the canonical escapeHtml() is unchanged by the binding check');
});

test('SEC-01 invariants negative control: a numeric leaf on an undeclared receiver fails closed', () => {
  // The allowlist is a statement about application schema, not about spelling. `payload.count` may
  // legally hold a string, and `payload.items` is an array rather than a count at all.
  assert.ok(!inv.NUMERIC_PROPS.has('items') && !inv.NUMERIC_PROPS.has('entries')
    && !inv.NUMERIC_PROPS.has('rows') && !inv.NUMERIC_PROPS.has('cards')
    && !inv.NUMERIC_PROPS.has('pairs'),
  'collection-shaped names are not numeric and must not be in the allowlist');

  const undeclared = inv.contextFor('tests/__probe-numeric__.js', 'const html = `${payload.count}`;\n');
  const count = inv.classify('payload.count', undeclared);
  assert.equal(count.kind, 'unproven',
    `a count on a receiver this file does not declare must fail closed, got ${count.kind}: ${count.why}`);
  const items = inv.classify('payload.items', undeclared);
  assert.equal(items.kind, 'unproven',
    `an array-valued items leaf must not be read as a number, got ${items.kind}: ${items.why}`);

  // A receiver the file does own keeps proving exactly as before.
  const owned = inv.contextFor('tests/__probe-numeric-owned__.js', 'const summary = { total: 1 };\n');
  assert.equal(inv.classify('summary.total', owned).kind, 'number',
    'a numeric leaf on a declared application object is unchanged');
});

test('SEC-01 invariants negative control: shorthand and spread members are not proved scalars', () => {
  // `{ userText }` and `{ ...untrustedFields }` used to be skipped by the object-literal loop, so the
  // object still reported "every value is a proved scalar" and `values[key]` inherited that verdict.
  const shorthand = inv.contextFor(
    'tests/__probe-shorthand__.js',
    'const values = { userText };\nconst picked = values[key];\n');
  const spread = inv.contextFor(
    'tests/__probe-spread__.js',
    'const values = { ...untrustedFields };\nconst picked = values[key];\n');
  for (const [label, ctx] of [['shorthand', shorthand], ['spread', spread]]) {
    const object = inv.classify('values', ctx);
    assert.equal(object.kind, 'unproven',
      `${label} member must not be reported as a uniform scalar object, got ${object.kind}: ${object.why}`);
    const picked = inv.classify('values[key]', ctx);
    assert.equal(picked.kind, 'unproven',
      `computed indexing of a ${label}-built object must fail closed, got ${picked.kind}: ${picked.why}`);
  }
});

test('SEC-01 invariants negative control: a shadowed Math is not the intrinsic', () => {
  // `if (receiver === 'Math') return number` used to run before any binding check, so a helper
  // parameter named `Math` could supply an object whose `.max()` returns attacker-controlled markup.
  const shadowed = inv.contextFor(
    'tests/__probe-math__.js',
    'function scaled(Math) { return Math.max(lower, upper); }\n');
  const verdict = inv.classify('Math.max(lower, upper)', shadowed);
  assert.equal(verdict.kind, 'unproven',
    `a local Math must not inherit the intrinsic table, got ${verdict.kind}: ${verdict.why}`);
  assert.match(verdict.why, /shadowed here by a local binding/);

  const plain = inv.contextFor('tests/__probe-math-plain__.js', 'const top = Math.max(lower, upper);\n');
  assert.equal(inv.classify('Math.max(lower, upper)', plain).kind, 'number',
    'the unshadowed Math.max() is unchanged');
});

test('SEC-01 invariants negative control: a literal const does not answer for a parameter', () => {
  // `localBindings()` scans the whole module, so `const value = 'safe'` in one function used to be
  // the binding for `function render(value)` in another and the slot proved as a safe literal while
  // the runtime value was caller-controlled. Without positions the two declarations cannot be told
  // apart, so the collision fails closed instead of picking a winner.
  const ctx = inv.contextFor(
    'tests/__probe-ambiguous__.js',
    'function first() { const value = "safe"; return value; }\nfunction render(value) { return value; }\n');
  const verdict = inv.classify('value', ctx);
  assert.equal(verdict.kind, 'unproven',
    `a name declared as a literal and as a parameter must not prove, got ${verdict.kind}: ${verdict.why}`);
  assert.match(verdict.why, /declared both as a literal and as a parameter/);

  // The ordinary single-declaration path is untouched.
  const plain = inv.contextFor('tests/__probe-single__.js', 'const total = 3;\nconst shown = total;\n');
  assert.equal(inv.classify('total', plain).kind, 'number', 'a lone literal const still proves');
});

// --- Controls for the five P2 findings on argument/key/callee proof (2026-12-20) ---

function probe(name, src) {
  return inv.contextFor(`tests/__probe-${name}__.js`, src);
}

test('SEC-01 control: a proved receiver does not prove the arguments spliced into it', () => {
  const ctx = probe('string-args', 'function render(userInput) { return userInput; }\n');
  for (const expr of [
    "'<div>'.concat(userInput)",
    "'<div>'.replace('x', userInput)",
    "'a'.padStart(8, userInput)",
    "'a'.slice(userInput)",
  ]) {
    const v = inv.classify(expr, ctx);
    assert.equal(v.kind, 'unproven', `${expr} must not prove, got ${v.kind}: ${v.why}`);
    assert.match(v.why, /argument|shadowed|proved/);
  }
  // Positive control: proved arguments still prove, so the gate did not simply close.
  for (const expr of ["'<div>'.concat('ok')", "'a'.padStart(8, '0')", "'a'.slice(1, 2)"]) {
    const v = inv.classify(expr, ctx);
    assert.equal(v.kind, 'literal', `${expr} should still prove, got ${v.kind}: ${v.why}`);
  }
});

test('SEC-01 control: join proves the separator, not just the array', () => {
  const ctx = probe('join-sep', 'function render(userInput) { return userInput; }\n');
  const bad = inv.classify("['safe'].join(userInput)", ctx);
  assert.equal(bad.kind, 'unproven', `join of an unproved separator must not prove: ${bad.why}`);
  assert.match(bad.why, /separator/);
  // Positive controls: the default separator and a literal one are both safe.
  assert.equal(inv.classify("['a', 'b'].join()", ctx).kind, 'literal');
  assert.equal(inv.classify("['a', 'b'].join(', ')", ctx).kind, 'literal');
});

test('SEC-01 control: reduce proves the empty-array answer as well as the callback', () => {
  const ctx = probe('reduce-init', 'function render(userInput) { return userInput; }\n');
  const noInit = inv.classify('[1, 2].reduce((acc, n) => acc + n)', ctx);
  assert.equal(noInit.kind, 'unproven',
    `reduce without an initial value must fail closed: ${noInit.why}`);
  const empty = inv.classify('[].reduce(() => 1, userInput)', ctx);
  assert.equal(empty.kind, 'unproven',
    `an unproved initial value is the empty-array answer: ${empty.why}`);
  // Positive control: a proved initial value whose kind matches the callback still proves.
  // The callback has to be one the classifier can prove on its own -- an accumulator that
  // threads `acc` through arithmetic was already unproven before this change, and still is.
  const good = inv.classify('[1, 2].reduce(() => 1, 0)', ctx);
  assert.equal(good.kind, 'number', `expected a proved number, got ${good.kind}: ${good.why}`);
  const threaded = inv.classify('[1, 2].reduce((acc, n) => acc + n, 0)', ctx);
  assert.equal(threaded.kind, 'unproven',
    `an accumulator with no proved source must stay unproven: ${threaded.why}`);
});

test('SEC-01 control: an allowlisted callee is resolved, not matched by its final name', () => {
  const shadowed = probe('callee-shadow',
    'function render(String, userInput) { return String(userInput); }\n');
  const v = inv.classify('String(userInput)', shadowed);
  assert.equal(v.kind, 'unproven', `a local String must not resolve to the global: ${v.why}`);
  assert.match(v.why, /shadowed/);
  const plain = probe('callee-plain', 'const shown = 1;\n');
  assert.equal(inv.classify('String(1)', plain).kind, 'literal',
    'the real global String still proves');
});

test('SEC-01 control: a computed object key stops the object proving uniform', () => {
  const ctx = probe('computed-key', 'function render(payload) { return payload; }\n');
  const dynamic = inv.classify('{ [payload.name]: "safe" }', ctx);
  assert.equal(dynamic.kind, 'unproven',
    `an attacker-chosen key must not yield "every value is a proved scalar": ${dynamic.why}`);
  assert.match(dynamic.why, /computed object key/);
  // A proved computed key does not prove the value wrong, but it does stop the object
  // claiming uniformity, which is what a later values[key] inherits.
  const proved = inv.classify('{ ["a"]: "safe" }', ctx);
  assert.equal(proved.kind, 'literal', `static keys still prove: ${proved.why}`);
  assert.equal(proved.uniform, false,
    'a computed key makes the member name dynamic, so the object is not uniform');
});

test('SEC-01 control: concat, slice and at report the kind an array receiver really returns', () => {
  const ctx = probe('array-receiver-kinds', 'function render(userInput) { return userInput; }\n');
  // All three names also sit in STRING_METHODS, and that table used to answer first, so an
  // array receiver came back `literal` with a "returns text" reason: the element kind was
  // thrown away and a `${…}` holding an array was approved as text.
  for (const expr of ["['a'].concat(['z'])", "['a'].slice(0, 1)", "['a'].concat(['ok'])"]) {
    const v = inv.classify(expr, ctx);
    assert.equal(v.kind, 'array', `${expr} must stay an array, got ${v.kind}: ${v.why}`);
    assert.ok(!/returns text/.test(v.why),
      `${expr} must not be answered by the string table: ${v.why}`);
  }
  // `.at()` reads one element, so it must answer with that element's kind, not with text.
  const at = inv.classify("['a', 'b'].at(0)", ctx);
  assert.equal(at.kind, 'literal', `at() must yield the element kind: ${at.why}`);
  assert.ok(!/returns text/.test(at.why), `at() must not be answered by the string table: ${at.why}`);
  // The receiver dispatch proves arguments exactly as the string path does, so moving these
  // three across must not have opened an argument hole.
  for (const expr of ["['safe'].concat(userInput)", "['a'].slice(userInput)", "['a'].at(userInput)",
    "['a'].concat(userInput)"]) {
    const v = inv.classify(expr, ctx);
    assert.equal(v.kind, 'unproven', `${expr} must not prove: ${v.kind}: ${v.why}`);
    assert.match(v.why, /argument/, `${expr} must fail on the argument, not incidentally: ${v.why}`);
  }
});

test('SEC-01 control: element proof is required only of a receiver known to be an array', () => {
  const ctx = probe('array-element-boundary',
    'function groups() { return []; }\nfunction render(userInput) { return userInput; }\nconst blocked = groups();\n');
  // The receiver is an array literal, so this verdict asserts its elements — an unproved
  // callback has to fail closed. This is the shape `join` used to launder into `literal`.
  const hostile = inv.classify("['a'].map(() => userInput)", ctx);
  assert.equal(hostile.kind, 'unproven', `known-array receiver must fail closed: ${hostile.why}`);
  assert.match(hostile.why, /elements are not proved/, hostile.why);
  const laundered = inv.classify("['a'].map(() => userInput).join(',')", ctx);
  assert.equal(laundered.kind, 'unproven', `join must not launder it: ${laundered.why}`);
  // A proved callback on the same receiver still proves: the rule is not a blanket ban.
  assert.equal(inv.classify("['a'].map(() => 'ok')", ctx).kind, 'array');
  // Deliberately narrower than a blanket check, pinned so the boundary cannot drift. A
  // receiver typed only `trusted` carries no element information at all, so there is nothing
  // to require of it; failing there would freeze every helper-typed `.map()` for a reason
  // unrelated to its elements and move A11.4 off 280 proved / 41 EXCEPTIONS. The residual is
  // bounded: the template branch rejects any array verdict, so it still cannot be interpolated.
  const untyped = inv.classify('blocked.map(() => userInput)', ctx);
  assert.equal(untyped.kind, 'array',
    `helper-typed receivers are the accepted residual and must stay unfrozen: ${untyped.why}`);
  const tpl = inv.classify('`x${blocked.map(() => userInput)}y`', ctx);
  assert.equal(tpl.kind, 'unproven', `an array verdict must not interpolate: ${tpl.why}`);
});

test('SEC-01 negative control: a const in one function does not answer for a parameter in another', () => {
  // The finding: `localBindings()` scanned the module and kept the first declaration per name,
  // and the parameter pass only registered a name it did not already have -- so
  // `const value = 'safe'` in one function owned `value` for every `value => ...` and every
  // object method elsewhere, and the caller-controlled parameter was approved as safe text.
  const ctx = probe('scope-cross-function',
    "function helper() { const value = 'safe'; return value; }\n"
    + "function render(value) { return `<b>${value}</b>`; }\n"
    + "const arrow = value => `<i>${value}</i>`;\n"
    + "const obj = { method(value) { return `<u>${value}</u>`; } };\n");
  const v = inv.classify('value', ctx);
  assert.equal(v.kind, 'unproven', `cross-function shadowing must fail closed: ${v.why}`);
  assert.match(v.why, /declared both as a literal and as a parameter/, v.why);
  // Positive control: the same const with no parameter of the same name still proves, so the
  // ambiguity check did not simply start rejecting the const.
  const solo = probe('scope-cross-function-solo',
    "function helper() { const value = 'safe'; return value; }\n");
  assert.equal(inv.classify('value', solo).kind, 'literal',
    `an uncontested const must still prove: ${inv.classify('value', solo).why}`);
});

test('SEC-01 negative control: a reassigned let does not answer with its initialiser', () => {
  // The finding: only the first declaration's initialiser was recorded, so
  // `let value = 'safe'; value = userInput;` still proved `value` as safe text even though the
  // assignment is what runs on every pass.
  for (const keyword of ['let', 'var']) {
    const ctx = probe(`scope-mutation-${keyword}`,
      `function render(userInput) { ${keyword} value = 'safe'; value = userInput; return \`<b>\${value}</b>\`; }\n`);
    const v = inv.classify('value', ctx);
    assert.equal(v.kind, 'unproven', `${keyword} reassigned must fail closed: ${v.why}`);
    assert.match(v.why, /reassigned after its declaration/, v.why);
  }
  // Positive control: a binding whose assignments all say the same thing is still provable, so
  // this is not a blanket ban on `let` -- the rule is "the assignments must agree".
  const agrees = probe('scope-mutation-agrees',
    "function render() { let value = 'safe'; value = 'also safe'; return value; }\n");
  const ok = inv.classify('value', agrees);
  assert.equal(ok.kind, 'literal', `agreeing assignments must still prove: ${ok.why}`);
  assert.match(ok.why, /every assignment agrees/, ok.why);
  // And a mutable binding whose assignments disagree on kind still fails closed.
  const disagrees = probe('scope-mutation-disagrees',
    "function render() { let value = 1; value = 'text'; return value; }\n");
  const bad = inv.classify('value', disagrees);
  assert.equal(bad.kind, 'unproven', `disagreeing assignments must fail closed: ${bad.why}`);
  assert.match(bad.why, /assignments disagree/, bad.why);
});

// --- AC4: lexical-scope and positional binding resolution (2026-12-18) ---------------
//
// A verdict about a reference is a statement about where the reference sits. These controls
// build a source, locate the `${…}` that carries the expression, and classify it at that
// offset -- which is what `audit()` now does. The union form (`contextFor(file, src)`) is
// still what an isolated probe sees, so every control asserts against the positional form.

function scoped(name, src, expr) {
  const file = `tests/__probe-scope-${name}__.js`;
  const at = src.indexOf('${' + expr + '}');
  assert.ok(at >= 0, `probe source must interpolate \${${expr}} verbatim`);
  return inv.contextFor(file, src, at);
}

test('SEC-01 AC4: a declaration in one function does not answer for a sibling function', () => {
  // The reported defect: `const xp` inside `a` proved `${xp}` inside `b`, where `xp` is not
  // in scope at all and the reference throws at runtime.
  for (const keyword of ['const', 'let', 'var']) {
    const src = `function a(){ ${keyword} xp = 'safe'; }\nfunction b(){ return \`<i>\${xp}</i>\`; }`;
    const verdict = inv.classify('xp', scoped(`sibling-${keyword}`, src, 'xp'));
    assert.equal(verdict.kind, 'unproven',
      `${keyword} xp declared in a sibling function must not prove, got ${verdict.kind}: ${verdict.why}`);
    assert.match(verdict.why, /no local binding/);
  }
  // Positive control: the very same declaration proves where it is in scope, so the gate
  // closed on visibility rather than on the declaration itself.
  for (const keyword of ['const', 'let', 'var']) {
    const src = `function a(){ ${keyword} xp = 'safe'; return \`<i>\${xp}</i>\`; }`;
    const verdict = inv.classify('xp', scoped(`inscope-${keyword}`, src, 'xp'));
    assert.equal(verdict.kind, 'literal',
      `${keyword} xp must still prove inside its own function, got ${verdict.kind}: ${verdict.why}`);
  }
});

test('SEC-01 AC4: module scope, closures and nesting are resolved positionally', () => {
  const moduleScope = `const xp = 'safe';\nfunction b(){ return \`<i>\${xp}</i>\`; }`;
  assert.equal(inv.classify('xp', scoped('module', moduleScope, 'xp')).kind, 'literal',
    'a module-level const is visible to every function in the file');

  const closure = `function o(){ const xp = 'safe'; function i(){ return \`<i>\${xp}</i>\`; } return i; }`;
  assert.equal(inv.classify('xp', scoped('closure', closure, 'xp')).kind, 'literal',
    'a nested function sees the const of the function that encloses it');

  // The reverse direction: a const declared inside the nested function is not visible to
  // code that runs before it, and not to its siblings.
  const escaped = `function o(){ function i(){ const xp = 'safe'; } return \`<i>\${xp}</i>\`; }`;
  const verdict = inv.classify('xp', scoped('escaped', escaped, 'xp'));
  assert.equal(verdict.kind, 'unproven',
    `a const declared in a nested function must not escape it, got ${verdict.kind}: ${verdict.why}`);
});

test('SEC-01 AC4: an inner scope shadows the outer one instead of inheriting it', () => {
  // Outer is a proved literal; the inner binding reads an unproved name. Union resolution
  // reported the outer literal for the inner reference, which is the shadowing defect.
  const src = `const xp = 'outer';\nfunction o(){ const xp = untrusted; return \`<i>\${xp}</i>\`; }`;
  const verdict = inv.classify('xp', scoped('shadow', src, 'xp'));
  assert.equal(verdict.kind, 'unproven',
    `the inner binding must win and fail closed, got ${verdict.kind}: ${verdict.why}`);
  assert.doesNotMatch(verdict.why, /outer/,
    'the outer literal must not be offered as the reason for the inner reference');

  // Positive control: the outer binding is still proved where it is the innermost one.
  const outer = `const xp = 'outer';\nfunction o(){ return \`<i>\${xp}</i>\`; }`;
  assert.equal(inv.classify('xp', scoped('shadow-outer', outer, 'xp')).kind, 'literal');
});

test('SEC-01 AC4: parameters, method parameters and arrow parameters stay in their function', () => {
  const named = `function a(xp){ return \`<i>\${xp}</i>\`; }\nfunction b(){ const xp = 'safe'; return \`<i>\${xp}</i>\`; }`;
  const inA = inv.classify('xp', scoped('param-a', named, 'xp'));
  assert.equal(inA.kind, 'unproven',
    `a parameter with no proved source must fail closed, got ${inA.kind}: ${inA.why}`);
  // The `${xp}` that belongs to `b` is the second one, so resolve it by its own offset.
  const atB = named.lastIndexOf('${xp}');
  const inB = inv.classify('xp', inv.contextFor('tests/__probe-scope-param-b__.js', named, atB));
  assert.equal(inB.kind, 'literal',
    `a const in a sibling function must not be shadowed by an unrelated parameter, got ${inB.kind}: ${inB.why}`);

  const method = `const o = { m(xp){ return \`<i>\${xp}</i>\`; } };\nfunction b(){ const xp = 'safe'; return \`<i>\${xp}</i>\`; }`;
  assert.equal(inv.classify('xp', scoped('method', method, 'xp')).kind, 'unproven',
    'a method parameter must not borrow a same-named const from another function');

  const arrow = `const f = (xp) => \`<i>\${xp}</i>\`;\nfunction b(){ const xp = 'safe'; return \`<i>\${xp}</i>\`; }`;
  assert.equal(inv.classify('xp', scoped('arrow', arrow, 'xp')).kind, 'unproven',
    'an arrow parameter must not borrow a same-named const from another function');
});

test('SEC-01 AC4: declaration order and the temporal dead zone fail closed', () => {
  const after = `function f(){ const r = \`<i>\${total}</i>\`; const total = 3; return r; }`;
  const verdict = inv.classify('total', scoped('tdz', after, 'total'));
  assert.equal(verdict.kind, 'unproven',
    `a read before the declaration must not adopt the later initialiser, got ${verdict.kind}: ${verdict.why}`);

  const before = `function f(){ const total = 3; return \`<i>\${total}</i>\`; }`;
  assert.equal(inv.classify('total', scoped('order', before, 'total')).kind, 'number',
    'the same declaration proves once the read follows it');

  // `var` hoists to the function but is still `undefined` before its initialiser runs.
  const hoisted = `function f(){ const r = \`<i>\${total}</i>\`; var total = 3; return r; }`;
  assert.equal(inv.classify('total', scoped('hoisted', hoisted, 'total')).kind, 'unproven',
    'a var read before its initialiser must fail closed too');
});

test('SEC-01 AC4: a reassigned binding never proves from its initialiser', () => {
  const src = `function f(){ let value = 'safe'; value = untrusted; return \`<i>\${value}</i>\`; }`;
  const verdict = inv.classify('value', scoped('reassign', src, 'value'));
  assert.equal(verdict.kind, 'unproven',
    `a reassigned let must fail closed, got ${verdict.kind}: ${verdict.why}`);
  // And the mutation must not travel: the sibling that never reassigns still proves.
  const sibling = `function a(){ let value = 'safe'; value = untrusted; }\nfunction b(){ const value = 'safe'; return \`<i>\${value}</i>\`; }`;
  const atB = sibling.lastIndexOf('${value}');
  const clean = inv.classify('value', inv.contextFor('tests/__probe-scope-reassign-b__.js', sibling, atB));
  assert.equal(clean.kind, 'literal',
    `a mutable binding in one function must not taint a const in another, got ${clean.kind}: ${clean.why}`);
});

test('SEC-01 AC4: loop and catch variables do not escape the statement that declares them', () => {
  const caught = `function a(){ try { run(); } catch (xp) { return \`<i>\${xp}</i>\`; } }\nfunction b(){ const xp = 'safe'; return \`<i>\${xp}</i>\`; }`;
  assert.equal(inv.classify('xp', scoped('catch', caught, 'xp')).kind, 'unproven',
    'a catch binding has no proved source');

  const braced = `function a(){ for (const xp of items) { sink(\`\${xp}\`); } }\nfunction b(){ const xp = 'safe'; return \`<i>\${xp}</i>\`; }`;
  const atLoop = braced.indexOf('${xp}');
  const loopCtx = inv.contextFor('tests/__probe-scope-for-braced__.js', braced, atLoop);
  assert.equal(inv.classify('xp', loopCtx).kind, 'unproven',
    'a loop variable has no proved source');

  const atB = braced.lastIndexOf('${xp}');
  const inB = inv.classify('xp', inv.contextFor('tests/__probe-scope-for-b__.js', braced, atB));
  assert.equal(inB.kind, 'literal',
    'the const in the sibling function is unaffected by the loop variable');

  const braceless = `function a(){ for (const xp of items) sink(\`\${xp}\`); }\nfunction b(){ const xp = 'safe'; return \`<i>\${xp}</i>\`; }`;
  const atBraceless = braceless.indexOf('${xp}');
  assert.equal(
    inv.classify('xp', inv.contextFor('tests/__probe-scope-for-braceless__.js', braceless, atBraceless)).kind,
    'unproven',
    'a brace-less loop body bounds the variable to that single statement');
});

test('SEC-01 AC4: an unsupported or ambiguous resolution fails closed', () => {
  // Nothing declares `mystery`: no constant, no call site, no allow-list entry.
  const bare = `function a(){ return \`<i>\${mystery}</i>\`; }`;
  assert.equal(inv.classify('mystery', scoped('bare', bare, 'mystery')).kind, 'unproven',
    'an undeclared identifier must fail closed');

  // Where a literal declaration and a parameter are *both* in scope the name is genuinely
  // undecidable and must fail closed. (The position-less union still answers file-wide; that
  // is the AC1 control above.)
  const overlap = `function a(value) { const r = \`<i>\${value}</i>\`; const value = 'safe'; return r; }`;
  const verdict = inv.classify('value', scoped('ambiguous', overlap, 'value'));
  assert.equal(verdict.kind, 'unproven',
    `a literal-plus-parameter name must fail closed, got ${verdict.kind}: ${verdict.why}`);
  assert.match(verdict.why, /declared both as a literal and as a parameter/);

  // The same two declarations in *unrelated* functions are not ambiguous: each reference
  // resolves to the declaration that encloses it, and neither borrows the other's.
  const apart = `function a(){ const value = 'safe'; return \`<i>\${value}</i>\`; }\nfunction b(value){ return \`<i>\${value}</i>\`; }`;
  assert.equal(inv.classify('value', scoped('apart-a', apart, 'value')).kind, 'literal',
    "the const proves where it is the only declaration in scope");
  const atB = apart.lastIndexOf('${value}');
  const inB = inv.classify('value', inv.contextFor('tests/__probe-scope-apart-b__.js', apart, atB));
  assert.equal(inB.kind, 'unproven',
    `the parameter fails closed where it is the only declaration in scope, got ${inB.kind}: ${inB.why}`);
  assert.doesNotMatch(inB.why, /declared both/,
    'a sibling const must not make an unrelated parameter ambiguous');
});


test('SEC-01 invariants negative control: a helper that builds text from raw input is not trusted', () => {
  // The first fix only refused a bare `return raw`. A computed return was skipped on the theory
  // that the template evidence had judged it — but a body with no backtick has no template
  // evidence at all, so `return '<div>' + raw + '</div>'` reached `trusted` with `raw` never
  // examined. Every value the return hands back has to prove before the helper may be trusted.
  const ctx = probe('helper-concat', "function render(raw) { return '<div>' + raw + '</div>'; }\n");
  const verdict = inv.classify('render(payload)', ctx);
  assert.equal(verdict.kind, 'unproven',
    `a helper that splices its input into text must not be trusted, got ${verdict.kind}: ${verdict.why}`);
  assert.match(verdict.why, /unproved name raw|unproved value/, verdict.why);

  // A helper that assembles a number from arithmetic it cannot evaluate is NOT the same claim:
  // `return total + sessions * RULE` hands back a number, not text, and refusing it would report a
  // proof the classifier does not have about arithmetic it does not model. The rule is scoped to
  // text-building returns so the register does not have to freeze arithmetic it cannot read.
  const numeric = probe('helper-arithmetic',
    'function score(total, sessions) { return total + sessions * 25; }\n');
  assert.notEqual(inv.classify('score(a, b)', numeric).kind, 'unproven',
    'an arithmetic return is not a text-building return and must not be refused by this rule');
});

test('SEC-01 invariants negative control: a wrapper that discards the escaped result is not the escaper', () => {
  // `escaperIsCanonical` accepted a local wrapper on the strength of `escapeHtml(` appearing in
  // its body. The wrapper below contains the call, throws the result away and returns the raw
  // input, so presence is not forwarding: every value the wrapper returns has to BE the escaped
  // result.
  const ctx = probe('escaper-wrapper',
    'function esc(raw) { escapeHtml(raw); return raw; }\n');
  const verdict = inv.classify('esc(userInput)', ctx);
  assert.equal(verdict.kind, 'unproven',
    `a wrapper that returns raw input must not be the escaper, got ${verdict.kind}: ${verdict.why}`);
  assert.match(verdict.why, /does not resolve to the canonical escaper/, verdict.why);

  // Positive control: a wrapper that returns what the escaper returned still counts.
  const forwarding = probe('escaper-wrapper-ok',
    'function esc(raw) { return escapeHtml(raw); }\n');
  assert.equal(inv.classify('esc(userInput)', forwarding).kind, 'escaped',
    'a wrapper whose return IS the escaped result must still be accepted');
});

test('SEC-01 invariants negative control: a bare parameter owns no shape for its fields', () => {
  // `localBindings()` records function parameters, so `rootOwned` used to be true for
  // `function render(payload)` purely because `payload` appeared in the signature — and
  // `payload.count` was typed a number even though the object may legally hold
  // `count: '<img src=x onerror=alert(1)>'`.
  const bare = probe('param-shape',
    'function render(payload) { return `<div>${payload.count}</div>`; }\n');
  const verdict = inv.classify('payload.count', bare);
  assert.equal(verdict.kind, 'unproven',
    `a count on a bare parameter must fail closed, got ${verdict.kind}: ${verdict.why}`);
  assert.match(verdict.why, /parameter with no proved shape/, verdict.why);

  // Positive control: an object-destructured dependency (`createLearnView({ state, data })`) is a
  // different claim — the caller has named the properties it supplies — so the app's own injected
  // state keeps the numeric verdict it has always had, and the register does not have to freeze
  // every field of every view.
  const structured = probe('param-shape-object',
    'function createView({ state }) { return `<div>${state.streak.current}</div>`; }\n');
  assert.equal(inv.classify('state.streak.current', structured).kind, 'number',
    'a field of an object-destructured dependency must keep its numeric verdict');
});
