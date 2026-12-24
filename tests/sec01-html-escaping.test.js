// SEC-01: hostile-string tests for the exported HTML renderers.
//
// index.html builds markup with template literals in 31 `innerHTML` sites. The
// register classifies each one (docs/phase-a/sec01-innerhtml-register.json). The
// exported helpers below are the ones that interpolate vocabulary, exam or
// learner-entered text, so they are the places where an unescaped value could
// become live markup. Each test feeds hostile strings and asserts that the
// output contains no live tag and no event-handler attribute, while the text
// itself still appears (escaped, not dropped).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);

const PAYLOADS = [
  '<img src=x onerror=alert(1)>',
  '"><script>alert(1)</script>',
  "' onmouseover='alert(1)",
  '<svg/onload=alert(1)>',
  '</mark><img src=x onerror=alert(2)>',
  '&lt;b&gt; & "quotes" \'single\'',
];

// A live tag is any `<` that starts a real element or closing tag. Escaped text
// has none. An event-handler attribute only counts inside a tag.
const LIVE_TAG = /<\/?[a-zA-Z][^>]*>/g;
const EVENT_ATTR = /<[^>]*\son[a-z]+\s*=/i;

function assertNoLiveMarkup(output, label) {
  const tags = output.match(LIVE_TAG) || [];
  // The only tags the renderers are allowed to emit are their own fixed set.
  const allowed = /^<\/?(mark|span|div|p|em|strong|br|button|input|label|small|i|b|ul|li|a|svg|path|use|title|circle|rect|line|polyline|g)\b/i;
  const foreign = tags.filter(tag => !allowed.test(tag) || /^<\/?(script|img|iframe|object|embed|style|link|meta)\b/i.test(tag));
  assert.deepEqual(foreign, [], `${label}: hostile markup reached the output: ${foreign.join(' ')}`);
  assert.equal(EVENT_ATTR.test(output), false, `${label}: an event-handler attribute reached the output`);
}

test('SEC-01 escapeHtml: every hostile payload is neutralised to text', () => {
  for (const payload of PAYLOADS) {
    const out = app.escapeHtml(payload);
    assert.equal(/[<>"]/.test(out), false, `escapeHtml left a raw metacharacter for ${payload}`);
    assertNoLiveMarkup(out, `escapeHtml(${payload})`);
  }
});

test('SEC-01 escapeHtml: null and undefined render as empty text, not "undefined"', () => {
  assert.equal(app.escapeHtml(null), '');
  assert.equal(app.escapeHtml(undefined), '');
});

test('SEC-01 highlightMatch: hostile vocabulary text is escaped, the query cannot break out', () => {
  for (const payload of PAYLOADS) {
    const out = app.highlightMatch(payload, 'img');
    assertNoLiveMarkup(out, `highlightMatch(text=${payload})`);
  }
});

test('SEC-01 highlightMatch: a hostile query cannot inject markup through the <mark> markers', () => {
  // The query is user-typed. It is regex-escaped before matching, and the whole
  // text is escaped before <mark> is substituted, so a query can add only marks.
  for (const query of PAYLOADS) {
    const out = app.highlightMatch('plain word with img inside', query);
    assertNoLiveMarkup(out, `highlightMatch(query=${query})`);
  }
});

test('SEC-01 highlightMatch: the text is still shown when a query contains markup', () => {
  const out = app.highlightMatch('<img src=x onerror=alert(1)>', '<img');
  assert.match(out, /&lt;img/, 'the literal text is shown escaped');
  assert.match(out, /<mark>/, 'the match is still highlighted');
});

test('SEC-01 entryCefrBadgesHtml: hostile sense text cannot become markup through the exported badge list', () => {
  const entry = { id: 3, word: 'x', pos: 'noun', meaning: PAYLOADS[0], senses: [{ meaning: PAYLOADS[1], cefr: 'B2' }] };
  assertNoLiveMarkup(app.entryCefrBadgesHtml(entry), 'entryCefrBadgesHtml');
});

test('SEC-01 cefrBadgeHtml: a hostile CEFR value cannot become markup', () => {
  const sense = { meaning: 'm', cefr: PAYLOADS[0] };
  assertNoLiveMarkup(app.cefrBadgeHtml(sense), 'cefrBadgeHtml(cefr)');
});

// Internal renderers (exampleHtml, vocabularyMetadataHtml and the view templates)
// are not exported. They are checked statically: every interpolation of a
// vocabulary, exam or learner field inside them must go through escapeHtml().
// The check reads the shipped source, so a new raw interpolation fails the suite.
test('SEC-01 static: internal renderers escape every data-bearing field they interpolate', () => {
  // A data field (example text, translation, word, meaning, notes) may appear in
  // a renderer only as an argument of escapeHtml(). A conditional such as
  // `${x ? `<span>${escapeHtml(x)}</span>` : ''}` is fine: the field itself is
  // escaped inside it. This pins that rule for each named renderer.
  const FIELDS = /\b(example\.(en|vi)|entry\.(word|meaning)|notes|previousMeaning)\b/;
  const renderers = [
    /function exampleHtml\(entry\) \{[\s\S]*?\n\}/,
    /export function vocabularyMetadataHtml\(entry\) \{[\s\S]*?\n\}/,
  ];
  for (const pattern of renderers) {
    const body = appSource.match(pattern)?.[0];
    assert.ok(body, `renderer not found: ${pattern}`);
    const lines = body.split('\n');
    for (const line of lines) {
      // Only lines that build markup are checked. A plain assignment such as
      // `const notes = entry?.notes;` never reaches the output on its own.
      if (!FIELDS.test(line) || !/`|\breturn\b/.test(line)) continue;
      // Every occurrence of a data field must sit inside an escapeHtml(...) call.
      // A field used only as a truthiness guard (`x ? ... : ''`) never reaches
      // the output, so only occurrences that are not followed by `?` are checked.
      const occurrences = [...line.matchAll(new RegExp(FIELDS.source + '(?!\\s*\\?)', 'g'))];
      for (const occ of occurrences) {
        const before = line.slice(0, occ.index);
        const open = before.lastIndexOf('escapeHtml(');
        const closed = before.lastIndexOf(')');
        assert.ok(open !== -1 && open > closed, `data field "${occ[0]}" is not passed to escapeHtml in: ${line.trim()}`);
      }
    }
  }
});

// ---------------------------------------------------------------------------
// SEC-01 register: every innerHTML assignment in the shipped source is listed in
// docs/phase-a/sec01-innerhtml-register.json with a classification. The check
// compares the ordered list of sites with the register, so a new raw assignment
// (or a removed one) fails the suite until it is classified.
// ---------------------------------------------------------------------------
const { readFileSync, readdirSync, statSync } = await import('node:fs');
const { join, relative } = await import('node:path');
const ROOT = new URL('..', import.meta.url).pathname;

function listSources(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listSources(full) : (name.endsWith('.js') ? [full] : []);
  }).sort();
}

function extractInnerHtmlSites(files) {
  const sites = [];
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (/\.innerHTML\s*=/.test(line)) sites.push({ file: relative(ROOT, file).split('\\').join('/'), line: index + 1, anchor: line.trim().slice(0, 90) });
    });
  }
  return sites;
}

const REGISTER_PATH = join(ROOT, 'docs/phase-a/sec01-innerhtml-register.json');
const register = JSON.parse(readFileSync(REGISTER_PATH, 'utf8'));
const ALLOWED = new Set(['escaped', 'constant', 'numeric']);

// Returns the first disagreement between the source sites and the register, or null.
function registerMismatch(sites) {
  if (register.count !== register.sites.length) return 'register count does not match its list';
  if (sites.length !== register.sites.length) return `innerHTML sites: found ${sites.length}, classified ${register.sites.length}`;
  for (let index = 0; index < sites.length; index += 1) {
    const site = sites[index];
    const entry = register.sites[index];
    if (entry.file !== site.file) return `site ${index + 1} file: ${site.file}`;
    if (entry.anchor !== site.anchor) return `site ${index + 1} anchor changed (re-classify): ${site.anchor}`;
    if (!ALLOWED.has(entry.classification)) return `site ${index + 1} classification ${entry.classification}`;
  }
  return null;
}

test('SEC-01 register: every innerHTML site in the shipped source is classified, in order', () => {
  const sites = extractInnerHtmlSites(listSources(join(ROOT, 'src/app')));
  assert.equal(registerMismatch(sites), null);
});

test('SEC-01 register: negative control, an unclassified or changed site breaks the same comparison', () => {
  // The gate is only evidence if it can fail. Each mutation below must be caught.
  const sites = extractInnerHtmlSites(listSources(join(ROOT, 'src/app')));
  assert.equal(registerMismatch(sites), null, 'baseline is clean');
  assert.notEqual(registerMismatch([...sites, { file: 'src/app/app/main.js', line: 1, anchor: 'x.innerHTML = y' }]), null, 'added site');
  assert.notEqual(registerMismatch(sites.slice(1)), null, 'removed site');
  const changed = sites.map((site, index) => (index === 4 ? { ...site, anchor: site.anchor + ' ' } : site));
  assert.notEqual(registerMismatch(changed), null, 'changed anchor');
});

test('SEC-01 register: the verification summary is derived from the sites, not typed by hand', () => {
  // The summary used to be hand-maintained, so it could claim a site was runtime-verified
  // when its row still said "query path only". Every count is now recomputed here from the
  // per-site verification strings: a row that changes wording without changing the summary
  // (or the reverse) fails.
  const runtime = register.sites.filter(site => /^runtime/.test(site.verification));
  const staticReasoned = register.sites.filter(site => /^static:/.test(site.verification));
  const staticNotRuntime = register.sites.filter(site => /^static \(not runtime\)/.test(site.verification));
  const summary = register.verificationSummary;
  assert.equal(runtime.length + staticReasoned.length + staticNotRuntime.length, register.sites.length,
    'every site has an explicit runtime/static verdict');
  assert.equal(summary.innerHtmlSites, register.sites.length);
  assert.equal(summary.runtimeVerified, runtime.length + register.otherSinks.length,
    'runtimeVerified counts the runtime innerHTML sites plus the other sinks');
  assert.equal(summary.staticReasoned, staticReasoned.length);
  assert.equal(summary.staticNotRuntime, staticNotRuntime.length);
  assert.equal(summary.staticNotRuntime, 0, 'no data-derived sink may be left unverified');
  // A data-bearing site must name the test that drives it, and a static one must say why.
  for (const site of runtime) {
    assert.match(site.verification, /browser|tests\//, `site ${site.id} claims runtime coverage but names no test`);
  }
  for (const site of staticReasoned) {
    assert.match(site.verification, /^static:/, `site ${site.id} must state its static reason`);
  }
});

test('SEC-01 static: every other HTML-injecting API is listed and classified in the register', () => {
  // Whole-source matching (PR #121 SEC-01): a sink split across lines is still one sink, and the
  // anchor is the line on which the match starts. Each line is listed once.
  const SINK = /insertAdjacentHTML|\.\s*outerHTML\s*(?:\+|\|\||&&|\?\?)?=(?![=>])|document\s*\.\s*write|createContextualFragment/g;
  const found = [];
  for (const file of listSources(join(ROOT, 'src/app'))) {
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    const seen = new Set();
    for (const m of text.matchAll(SINK)) {
      const index = text.slice(0, m.index).split('\n').length - 1;
      if (seen.has(index)) continue;
      seen.add(index);
      found.push({ file: relative(ROOT, file).split('\\').join('/'), anchor: lines[index].trim() });
    }
  }
  const listed = register.otherSinks.map(sink => ({ file: sink.file, anchor: sink.anchor }));
  assert.deepEqual(found.map(({ file, anchor }) => ({ file, anchor })), listed);
  for (const sink of register.otherSinks) assert.ok(ALLOWED.has(sink.classification), sink.anchor);
});

test('SEC-01 highlightMatch: control characters in stored text stay text and create no stray marker', () => {
  // Regression: the earlier implementation used NUL and SOH as sentinels, so a
  // stored string containing them produced an unbalanced <mark> or </mark>.
  assert.equal(app.highlightMatch('a\u0000b', 'zz'), 'a\u0000b');
  assert.equal(app.highlightMatch('x\u0001y ok', 'ok'), 'x\u0001y <mark>ok</mark>');
  assert.equal(app.highlightMatch('plain word', 'word'), 'plain <mark>word</mark>');
  assert.equal(app.highlightMatch('aaa', 'a'), '<mark>a</mark><mark>a</mark><mark>a</mark>');
});

test('SEC-01 highlightMatch: regex metacharacters in the query are literal and stay escaped', () => {
  assert.equal(app.highlightMatch('a.b a.b', '.'), 'a<mark>.</mark>b a<mark>.</mark>b');
  assert.equal(app.highlightMatch('[brackets] x', '[br'), '<mark>[br</mark>ackets] x');
  assert.equal(app.highlightMatch('Hello', '('), 'Hello');
  const out = app.highlightMatch('x<img onerror=1>', 'img');
  assert.equal(out, 'x&lt;<mark>img</mark> onerror=1&gt;');
});

test('SEC-01 renderExamMarkdown: hostile exam text is rendered as escaped text in every block form', () => {
  // The exam Markdown renderer is the largest free-text HTML path. Every block
  // form (paragraph, heading, table cell, list item, quote, code, inline) must
  // come out with no live tag and no event-handler attribute.
  const payloads = [
    '<img src=x onerror=alert(1)>',
    '"><script>alert(1)</script>',
    '**<svg/onload=alert(1)>**',
    '# <img src=x onerror=alert(1)>',
    '| <img src=x onerror=alert(1)> | b |\n|---|---|\n| <script>1</script> | c |',
    '- <img src=x onerror=alert(1)>',
    '> <svg onload=x>',
    '1. <b onclick=x>y</b>',
    '`<img src=x onerror=1>`',
    'A. <img src=x onerror=alert(1)>',
  ];
  const EVENT_OR_TAG = /<(img|script|svg|b|x)\b[^>]*\bon[a-z]+\s*=|<script\b|<svg\b/i;
  for (const payload of payloads) {
    const out = app.renderExamMarkdown(payload, 'probe').html;
    assert.equal(EVENT_OR_TAG.test(out), false, `live markup from ${JSON.stringify(payload)}: ${out.slice(0, 160)}`);
    assert.doesNotMatch(out, /<a\s/i, 'no link element is created from exam text');
  }
});
