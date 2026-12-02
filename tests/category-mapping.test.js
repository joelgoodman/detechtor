const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { mapCategory, isSignalCategory, SIGNAL_CATEGORIES } = require('../src/category-mapping.js');

test('SIGNAL_CATEGORIES is the protected set', () => {
  for (const c of ['CMS', 'LMS', 'SIS', 'CRM', 'Chatbot', 'Site Search', 'Accessibility']) {
    assert.ok(isSignalCategory(c), `${c} must be a signal category`);
  }
  assert.ok(!isSignalCategory('Ecommerce'));
  assert.ok(!isSignalCategory('Widget'));
});

test('mis-mapped ids no longer land plugins/widgets in CMS/LMS', () => {
  const cat = (ids) => ids.map(mapCategory);
  assert.ok(!cat([6, 87]).some(isSignalCategory), 'WooCommerce [6,87] must not be a signal category');
  assert.ok(!cat([5, 87]).some(isSignalCategory), 'Email Encoder [5,87] must not be a signal category');
  assert.ok(!cat([96]).some(isSignalCategory), 'Juicer [96] must not be a signal category');
  assert.ok(!cat([89]).some(isSignalCategory), 'Weglot [89] must not be a signal category');
});

test('real CMS id still resolves to CMS', () => {
  assert.strictEqual(mapCategory(1), 'CMS');
});

test('named polluters resolve to sane non-signal buckets', () => {
  assert.strictEqual(mapCategory(87), 'WordPress Plugin');
  assert.strictEqual(mapCategory(96), 'Widget');
  assert.strictEqual(mapCategory(89), 'Localization');
  assert.strictEqual(mapCategory(5), 'Widget');
});

test('base id 111 (fundraising) no longer resolves to a signal category', () => {
  const name = mapCategory(111);
  assert.ok(!isSignalCategory(name), `mapCategory(111)='${name}' must not be a signal category`);
});

test('curated Accessibility gets a dedicated id, not the fundraising id', () => {
  const dedicated = Object.keys(require('../src/category-mapping.js').categoryMapping)
    .find((id) => require('../src/category-mapping.js').categoryMapping[id] === 'Accessibility' && id !== '111');
  assert.ok(dedicated, 'a dedicated Accessibility id (not 111) must exist in categoryMapping');
  assert.strictEqual(mapCategory(Number(dedicated)), 'Accessibility');
  assert.ok(isSignalCategory(mapCategory(Number(dedicated))));

  const accessibilityPatterns = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../patterns/higher-ed-accessibility.json'), 'utf8')
  );
  for (const [name, def] of Object.entries(accessibilityPatterns)) {
    if (name === '_metadata') continue;
    assert.deepStrictEqual(def.cats, [Number(dedicated)], `${name} must carry the dedicated Accessibility id`);
  }
});

test('Chatbot id 52 is untouched', () => {
  assert.strictEqual(mapCategory(52), 'Chatbot');
});

test('Web Server id 6 is untouched', () => {
  assert.strictEqual(mapCategory(6), 'Web Server');
});

// --- Fix pass: curated-id collisions resolved (29=Site Search, 21=LMS, 98=Ecommerce Marketing, drop 82) ---

test('id 29 is the canonical Site Search id', () => {
  assert.strictEqual(mapCategory(29), 'Site Search');
  assert.ok(isSignalCategory('Site Search'));
});

test('curated search vendors in higher-ed-infra.json resolve to Site Search via id 29', () => {
  const infra = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../patterns/higher-ed-infra.json'), 'utf8')
  );

  // Collect all entries with category id 29
  const searchVendors = Object.entries(infra)
    .filter(([name, def]) => def.cats && def.cats.includes(29))
    .map(([name, def]) => ({ name, ...def }));

  // Assert there are at least 16 curated search vendors
  assert.ok(
    searchVendors.length >= 16,
    `expected at least 16 search vendors with id 29, found ${searchVendors.length}`
  );

  // Assert every search vendor resolves to 'Site Search'
  for (const vendor of searchVendors) {
    const mappedCategories = vendor.cats.map(mapCategory);
    assert.ok(
      mappedCategories.includes('Site Search'),
      `${vendor.name} cats ${JSON.stringify(vendor.cats)} must resolve to 'Site Search', got ${JSON.stringify(mappedCategories)}`
    );
  }
});

test('id 21 is LMS', () => {
  assert.strictEqual(mapCategory(21), 'LMS');
});

test('id 98 is Ecommerce Marketing, not a signal category', () => {
  assert.strictEqual(mapCategory(98), 'Ecommerce Marketing');
  assert.ok(!isSignalCategory(mapCategory(98)));
});

test('id 82 is dropped — mapCategory returns Unknown, a non-signal category', () => {
  assert.strictEqual(mapCategory(82), 'Unknown');
  assert.ok(!isSignalCategory(mapCategory(82)));
  assert.ok(!Object.prototype.hasOwnProperty.call(require('../src/category-mapping.js').categoryMapping, 82));
});

// --- UNI-156: Marketing Automation as 8th signal category ---

test('id 307 is Marketing Automation', () => {
  assert.strictEqual(mapCategory(307), 'Marketing Automation');
});

test('Marketing Automation is a signal category', () => {
  assert.ok(isSignalCategory('Marketing Automation'));
});

test('SIGNAL_CATEGORIES now has 8 members', () => {
  assert.strictEqual(SIGNAL_CATEGORIES.size, 8);
});

// --- UNI-156 Phase 3: dedicated CRM id (303), replacing the remapped 54-56 ---

test('id 303 is CRM', () => {
  assert.strictEqual(mapCategory(303), 'CRM');
});

test('CRM is a signal category', () => {
  assert.ok(isSignalCategory('CRM'));
});

// --- UNI-156 review fix: dedicated SIS id (302), base 53 declassified to Business Software, proctoring->304 ---

test('id 302 is the dedicated SIS id', () => {
  assert.strictEqual(mapCategory(302), 'SIS');
  assert.ok(isSignalCategory('SIS'));
});

test('base id 53 is declassified to Business Software, no longer a signal category', () => {
  assert.strictEqual(mapCategory(53), 'Business Software');
  assert.ok(!isSignalCategory(mapCategory(53)));
});

test('id 304 is Proctoring, not a signal category', () => {
  assert.strictEqual(mapCategory(304), 'Proctoring');
  assert.ok(!isSignalCategory('Proctoring'));
});

test('all curated SIS entries in higher-ed-sis.json carry id 302, not 53', () => {
  const sisPatterns = JSON.parse(
    fs.readFileSync(path.join(__dirname, '../patterns/higher-ed-sis.json'), 'utf8')
  );
  for (const [name, def] of Object.entries(sisPatterns)) {
    if (name === '_metadata') continue;
    assert.ok(def.cats.includes(302), `${name} must carry SIS id 302, got ${JSON.stringify(def.cats)}`);
    assert.ok(!def.cats.includes(53), `${name} must not carry the declassified id 53, got ${JSON.stringify(def.cats)}`);
  }
});

// --- UNI-233: casing and coverage -------------------------------------------------------

test('a STRING category maps to canonical casing, not lowercase', () => {
  // mapCategory used to lowercase strings while returning Title Case for numeric ids, and
  // SIGNAL_CATEGORIES.has() is case-sensitive — so a curated file writing cats:['CMS'] silently
  // stopped being a signal category. Two shipped technologies were affected.
  assert.strictEqual(mapCategory('CMS'), 'CMS');
  assert.strictEqual(mapCategory('cms'), 'CMS');
  assert.strictEqual(mapCategory('SIS'), 'SIS');
  assert.strictEqual(mapCategory('sis'), 'SIS');
  assert.strictEqual(mapCategory('Web Server'), 'Web Server');
  assert.strictEqual(mapCategory('web server'), 'Web Server');
});

test('a string category survives the case-SENSITIVE signal check', () => {
  const { SIGNAL_CATEGORIES } = require(path.resolve(__dirname, '../src/category-mapping.js'));
  // This is the check used across the codebase (tiered-detect, residual-audit, the audits).
  assert.ok(SIGNAL_CATEGORIES.has(mapCategory('cms')));
  assert.ok(SIGNAL_CATEGORIES.has(mapCategory('sis')));
});

test('an unrecognised string category is preserved, not silently mangled', () => {
  assert.strictEqual(mapCategory('Some New Thing'), 'Some New Thing');
});

test('category id 13 resolves instead of falling through to Unknown', () => {
  // 77 technologies carried id 13 with no mapping entry, so they all read as "Unknown".
  // Named empirically from what actually carries it — Jira, Bugzilla, MantisBT, Statuspage,
  // BugHerd, Instatus — not copied from upstream.
  assert.strictEqual(mapCategory(13), 'Issue Tracker');
  assert.ok(!isSignalCategory('Issue Tracker'));
});

test('no shipped technology resolves to Unknown', () => {
  const DeTECHtor = require(path.resolve(__dirname, '../src/detechtor.js'));
  const engine = new DeTECHtor();
  const offenders = [];
  for (const [name, def] of Object.entries(engine.patterns)) {
    if (name === '_metadata' || !def || typeof def !== 'object') continue;
    const cats = (def.categories || def.cats) || [];
    if (cats.map(mapCategory).includes('Unknown')) offenders.push(name);
  }
  assert.deepStrictEqual(offenders.slice(0, 10), [],
    `${offenders.length} technologies resolve to Unknown — an unmapped category id`);
});

test('no shipped technology lists the same category twice', () => {
  const DeTECHtor = require(path.resolve(__dirname, '../src/detechtor.js'));
  const engine = new DeTECHtor();
  const offenders = [];
  for (const [name, def] of Object.entries(engine.patterns)) {
    if (name === '_metadata' || !def || typeof def !== 'object') continue;
    const cats = ((def.categories || def.cats) || []).map(mapCategory);
    if (new Set(cats).size !== cats.length) offenders.push(`${name}: ${JSON.stringify(cats)}`);
  }
  assert.deepStrictEqual(offenders.slice(0, 10), [], `${offenders.length} technologies with duplicate categories`);
});

test('string-only category names are part of the canonical vocabulary', () => {
  // Some categories are only ever written as strings (curated fediverse-social-patterns.json uses
  // 'Fediverse' and 'Social Network'; the base uses 'CSS Framework', 'Student Success' and two
  // others). They are legitimate names with no numeric id, so the vocabulary must include them or
  // the audit reports 21 permanent false positives and stops being trustworthy.
  const { CANONICAL_CATEGORIES } = require(path.resolve(__dirname, '../src/category-mapping.js'));
  for (const name of ['Fediverse', 'Social Network', 'CSS Framework', 'JavaScript Library',
                      'Web Framework', 'Student Success', 'CMS', 'Issue Tracker']) {
    assert.ok(CANONICAL_CATEGORIES.has(name), `${name} must be in the canonical vocabulary`);
  }
});

test('every shipped category resolves to a canonical name', () => {
  const DeTECHtor = require(path.resolve(__dirname, '../src/detechtor.js'));
  const { CANONICAL_CATEGORIES } = require(path.resolve(__dirname, '../src/category-mapping.js'));
  const engine = new DeTECHtor();
  const offenders = new Set();
  for (const [name, def] of Object.entries(engine.patterns)) {
    if (name === '_metadata' || !def || typeof def !== 'object') continue;
    for (const c of ((def.categories || def.cats) || []).map(mapCategory)) {
      if (!CANONICAL_CATEGORIES.has(c)) offenders.add(c);
    }
  }
  assert.deepStrictEqual([...offenders], [], 'categories outside the canonical vocabulary');
});

test('UNI-223: the eight BuiltWith-curated categories absorbed into the vocabulary', () => {
  const { CANONICAL_CATEGORIES, mapCategory } = require(path.resolve(__dirname, '../src/category-mapping.js'));
  const absorbed = ['Authentication', 'Forms', 'Event Management', 'Tag Management',
    'Feedback & UX', 'Maps & Virtual Tours', 'Personalization & CRO', 'AI Tools'];
  for (const name of absorbed) {
    assert.ok(CANONICAL_CATEGORIES.has(name), `${name} must be canonical`);
    assert.equal(mapCategory(name.toLowerCase()), name, `${name} must resolve case-insensitively`);
  }
  assert.equal(CANONICAL_CATEGORIES.size, 72, 'vocabulary is 63 + 8 absorbed + Website Platform');
});

test('Website Platform is canonical and non-signal (Joel 2026-12-02: SharePoint is not a CMS)', () => {
  const { CANONICAL_CATEGORIES, SIGNAL_CATEGORIES, mapCategory } = require(path.resolve(__dirname, '../src/category-mapping.js'));
  assert.ok(CANONICAL_CATEGORIES.has('Website Platform'));
  assert.equal(mapCategory('website platform'), 'Website Platform');
  assert.ok(!SIGNAL_CATEGORIES.has('Website Platform'));
});
