'use strict';
// UNI-733: the prefilter may only skip a selector cheerio would not match. Every case here runs the selector
// through cheerio itself and asserts: matched => couldMatch; and where the page provably lacks a required
// token, the selector is skipped.
const test = require('node:test');
const assert = require('node:assert');
const cheerio = require('cheerio');
const { selectorRequirements, pageTokens, couldMatch } = require('../src/selector-prefilter.js');
const { evidenceFromHtml } = require('../src/evidence-from-html.js');

const PAGE = `<!doctype html><html><head><meta name="generator" content="x"></head><body>
  <div id="Main" class="Hero\tWide&nbsp;x">hi</div>
  <a href="/apply" rel="nofollow">Apply</a><a href="/x">X</a>
  <svg viewBox="0 0 1 1"><foreignObject><p class="in-svg">s</p></foreignObject><rect/></svg>
  <template><span class="in-template">t</span></template>
  <input DATA-Track="1" type="text">
</body></html>`;

const $ = cheerio.load(PAGE);
const tokens = pageTokens($);
const matches = (sel) => { try { return $(sel).length > 0; } catch { return false; } };

const CASES = [
  'div#Main', 'div#main', '#MAIN', '.hero', '.Hero', '.Wide', '.x', '.wide x',
  'a[rel!=nofollow]', 'a[rel!=other]', 'a[href^="/app"]', ':not(.nope)', 'p:not(.in-svg)',
  'svg rect', 'foreignObject p', 'foreignobject', '[viewBox]', '[viewbox]', 'rect, nav', 'nav, rect',
  '[data-track]', '[DATA-TRACK]', 'input[type=text i]', '.in-template', 'template span', 'span',
  'body > div.hero', 'div ~ a', 'meta[name="generator"]', '[class="Hero Wide"]', '*', 'html',
];

test('never skips a selector cheerio matches', () => {
  for (const sel of CASES) {
    if (matches(sel)) assert.ok(couldMatch({ selector: sel }, tokens), `${sel} matches but was skipped`);
  }
});

test('skips selectors whose required tokens are absent', () => {
  for (const sel of ['nav', '#footer', '.does-not-exist', 'div.hero > video', '[data-absent]', 'nav, aside', 'x-widget[foo]']) {
    assert.equal(matches(sel), false, `${sel} should not match the page`);
    assert.equal(couldMatch({ selector: sel }, tokens), false, `${sel} should be skipped`);
  }
});

test('selectors the filter cannot reason about always run', () => {
  assert.equal(selectorRequirements('svg|rect'), null);
  assert.equal(selectorRequirements('a[[['), null);
  assert.ok(couldMatch({ selector: 'svg|rect' }, new Set()));
  assert.ok(couldMatch({ selector: ':not(.a)' }, new Set()));
  assert.ok(couldMatch({ selector: 'a[rel!=x]' }, new Set(['<a'])));
});

test('evidenceFromHtml output is unchanged by the filter', () => {
  const plan = CASES.concat(['nav', '#footer', 'a[[[']).map((selector) => ({ selector, text: true, attrs: ['class', 'href'], props: [] }));
  const { domNodes } = evidenceFromHtml(PAGE, plan);
  const expected = {};
  for (const spec of plan) {
    let els;
    try { els = $(spec.selector); } catch { continue; }
    if (!els.length) continue;
    expected[spec.selector] = els.slice(0, 25).map((_, el) => {
      const node = { text: ($(el).text() || '').slice(0, 500), attributes: {} };
      for (const a of spec.attrs) { const v = $(el).attr(a); if (v !== undefined) node.attributes[a] = v; }
      return node;
    }).get();
  }
  assert.deepStrictEqual(domNodes, expected);
});

// A css-what upgrade or a new selector shape could silently turn the filter off (every selector "must run"):
// output would stay correct and the speed-up would vanish. Pin that the shipped plan is analyzable and that the
// filter skips selectors on a real fixture page.
test('the shipped domPlan is analyzable and the filter is active', () => {
  const fs = require('fs');
  const path = require('path');
  const DeTECHtor = require('../src/detechtor.js');
  const plan = new DeTECHtor().domPlan;
  const unanalyzable = plan.filter((s) => selectorRequirements(s.selector) === null).map((s) => s.selector);
  assert.deepStrictEqual(unanalyzable, [], 'every domPlan selector parses into requirements');
  const html = fs.readFileSync(path.join(__dirname, 'fixtures/pages/generic-university.html'), 'utf8');
  const t = pageTokens(cheerio.load(html));
  const skipped = plan.filter((s) => !couldMatch(s, t)).length;
  assert.ok(skipped > plan.length / 4, `skipped ${skipped} of ${plan.length} on generic-university.html`);
});
