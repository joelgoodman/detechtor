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

// Joel 2026-12-02: the three known-mismatch corrections from the 2026-11 detection review.
test('RockRMS files under Business Software only, never CMS', () => {
  const d = buildDictionary({ version: 'test' });
  const rock = d.technologies.find((t) => t.name === 'RockRMS');
  assert.ok(rock, 'RockRMS is in the dictionary');
  assert.deepEqual(rock.categories, ['Business Software']);
  assert.equal(rock.is_signal, false);
});

test('WhatsApp click-to-chat buttons file under Widget, never Chatbot; Joinchat folds into WhatsApp Business Chat', () => {
  const d = buildDictionary({ version: 'test' });
  const byName = Object.fromEntries(d.technologies.map((t) => [t.name, t]));
  for (const name of ['WhatsApp Business Chat', 'PushDaddy Whatsapp Chat', 'WidgetWhats']) {
    assert.ok(byName[name], `${name} is in the dictionary`);
    assert.deepEqual(byName[name].categories, ['Widget'], name);
    assert.equal(byName[name].is_signal, false, name);
  }
  assert.equal(d.aliases['Joinchat'], 'WhatsApp Business Chat');
  assert.ok(!byName['Joinchat'], 'Joinchat is an alias, not a technology');
});

test('MailChimp for WordPress folds into Mailchimp (Marketing Automation)', () => {
  const d = buildDictionary({ version: 'test' });
  const byName = Object.fromEntries(d.technologies.map((t) => [t.name, t]));
  assert.equal(d.aliases['MailChimp for WordPress'], 'Mailchimp');
  assert.ok(!byName['MailChimp for WordPress'], 'MailChimp for WordPress is an alias, not a technology');
  assert.deepEqual(byName['Mailchimp'].categories, ['Marketing Automation']);
});

test('the aliases union evidence: the plugin rules survive on the canonical, bounded by the moved rewrite', () => {
  const { loadEffective } = require(path.resolve(__dirname, '../scripts/lib/pattern-channels.js'));
  const p = loadEffective();
  assert.ok(!p['MailChimp for WordPress'] && !p['Joinchat']);
  const mc = p['Mailchimp'];
  assert.ok('mc4wp' in (mc.js || {}), 'the mc4wp global moved to Mailchimp');
  assert.ok(mc.scriptSrc.includes('/wp-content/plugins/mailchimp-for-wp/.{1,80}\\.js(?:\\?ver=(\\d+(?:\\.\\d+)+))?'));
  assert.ok(!mc.scriptSrc.some((s) => s.startsWith('/wp-content/plugins/mailchimp-for-wp/.+')), 'the unbounded form is rewritten');
  assert.ok(mc.scriptSrc.includes('chimpstatic\\.com/mcjs-connected'), 'Mailchimp keeps its own rules');
  const wa = p['WhatsApp Business Chat'];
  assert.ok('joinchat_obj' in (wa.js || {}), 'the joinchat_obj global moved to WhatsApp Business Chat');
  assert.ok(wa.scriptSrc.includes('/js/joinchat\\.min\\.js'));
  assert.ok(wa.scriptSrc.includes('/plugins/creame-whatsapp-me.{0,80}joinchat\\.min\\.js'));
});
