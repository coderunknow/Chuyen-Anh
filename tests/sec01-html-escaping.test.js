// SEC-01: hostile-string tests for the exported HTML renderers.
//
// index.html builds markup with template literals in 31 `innerHTML` sites. The
// audit classifies each one (docs/phase-a/SEC01_INNERHTML_CLASSIFICATION.md). The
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
