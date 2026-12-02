'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildDictionary } = require(path.resolve(__dirname, '../scripts/emit-dictionary.js'));
const { CANONICAL_CATEGORIES, SIGNAL_CATEGORIES } = require(path.resolve(__dirname, '../src/category-mapping.js'));

test('dictionary carries every loaded technology with canonical categories only', () => {
  const d = buildDictionary({ version: 'test' });
  assert.equal(d.detechtor_version, 'test');
  assert.equal(d.pattern_count, d.technologies.length);
  assert.ok(d.technologies.length > 6000);
  for (const t of d.technologies) {
    for (const c of t.categories) assert.ok(CANONICAL_CATEGORIES.has(c), `${t.name}: ${c} not canonical`);
    assert.ok(!t.categories.includes('Unknown'));
    assert.equal(t.is_signal, t.categories.some((c) => SIGNAL_CATEGORIES.has(c)));
  }
});

test('overrides, higher_ed and aliases are reflected', () => {
  const d = buildDictionary({ version: 'test' });
  const byName = Object.fromEntries(d.technologies.map((t) => [t.name, t]));
  assert.deepEqual(byName['Accessibility Toolbar Plugin'].categories, ['Accessibility']); // category override
  assert.equal(byName['TerminalFour'].is_higher_ed, true);
  assert.equal(byName['WordPress'].is_higher_ed, false);   // promoted into higher-ed-cms.json but NOT specialist
  assert.equal(byName['WordPress'].curated, true);
  assert.equal(d.aliases['Omni CMS'], 'Modern Campus CMS');
  assert.ok(!byName['Omni CMS'], 'alias names are not technologies');
  assert.equal(d.categories.length, CANONICAL_CATEGORIES.size);
});

// Joel 2026-12-02: SharePoint is not a CMS (this supersedes the UNI-223 R30/R31 last-resort ruling).
// It is a genuine intranet/document platform (Business Software) that some institutions also use to
// serve their public site, so it files under Website Platform. Neither is a signal category, so the
// dictionary load no longer puts it back under CMS.
test('Microsoft SharePoint files under Business Software and Website Platform, never CMS', () => {
  const d = buildDictionary({ version: 'test' });
  const sp = d.technologies.find((t) => t.name === 'Microsoft SharePoint');
  assert.ok(sp, 'Microsoft SharePoint is in the dictionary');
  assert.deepEqual([...sp.categories].sort(), ['Business Software', 'Website Platform']);
  assert.ok(!sp.categories.includes('CMS'), `expected no CMS in ${JSON.stringify(sp.categories)}`);
  assert.equal(sp.is_signal, false);
});
