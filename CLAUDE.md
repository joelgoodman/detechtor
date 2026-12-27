# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

deTECHtor is a Node.js technology detection engine that identifies web technologies on websites, with **specialized patterns for higher education systems** (LMS, SIS, CRM, CMS). It uses Puppeteer for headless browser scanning and pattern matching against HTML, headers, scripts, cookies, and JavaScript objects.

This powers the **technology stack analysis** feature of Benchmark, enabling competitive intelligence like:
- "Which universities use Canvas vs Blackboard?"
- "What CMS is gaining market share in higher ed?"
- "Track when a competitor switches their tech stack"

## Ecosystem Context

This is part of the Benchmark competitive intelligence platform:

| Repository | Language | Purpose |
|------------|----------|---------|
| **detechtor** (this repo) | Node.js | Technology detection - identifies tech stacks |
| **benchmark-agent** (`~/LLM/benchmark-agent`) | Ruby | Data collection - weekly Lighthouse and AXE scans |
| **speedyu-benchmark** (`~/LLM/speedyu-benchmark`) | Python | Intelligence platform and database schema owner |

**The weekly scans do not run deTECHtor.** benchmark-agent can call the CLI, but detection is switched off in the scan
fleet. Detections reach the database only as reviewed loads, generated and applied as migrations in speedyu-benchmark
(`backend/scripts/generate_detechtor_load*.py`). A pattern change here therefore changes no published data until the next
load. Technology names and categories feed those loads, so treat renaming or re-categorizing one as a data change.

**This repository is public.** Don't commit credentials, database details, client names or scan data.

## Common Commands

```bash
# Install dependencies
npm install

# Scan a URL
node cli.js --url "https://mit.edu" --verbose

# Scan and save output to a file
node cli.js --url "https://harvard.edu" --output results.json

# Run pattern tests
npm test

# Update patterns from WebappAnalyzer
npm run update-patterns

# View pattern import report
npm run patterns-report
```

## Architecture

### Core Files
- `cli.js` - Command-line interface with yargs
- `src/detechtor.js` - Main DeTECHtor class with browser management and scanning logic
- `src/config.js` - Configuration (timeouts, paths, browser options, strategic paths)
- `src/category-mapping.js` - Maps numeric WebappAnalyzer categories to strings

### Pattern Files (in `patterns/`)

Loaded in order by `src/config.js` — later files override earlier ones on name collisions, so higher-ed files take precedence over the WebAppAnalyzer base.

- `generated/webappanalyzer-merged.json` - Base: ~6,400 patterns imported from WebAppAnalyzer. Build artifact — never hand-edit (UNI-237): `.claude/settings.json` denies edits and `npm test` gates on `scripts/lint-generated.js`. Only `npm run update-patterns` writes it.
- `general-analytics-extensions.json` - GA4, Adobe Analytics, and other general patterns not in the base
- `fediverse-social-patterns.json` - Fediverse / social networking overrides
- `higher-ed-cms.json` - Higher-ed CMSes (TerminalFour, Cascade, Modern Campus CMS, Ingeniux, Finalsite, etc.)
- `higher-ed-lms.json` - LMSes + assessment / proctoring / courseware (Canvas, Blackboard, Moodle, D2L Brightspace, Turnitin, Respondus, Pearson, etc.)
- `higher-ed-sis.json` - Student info / ERP / financial aid / admissions / curriculum (Banner, Colleague, PeopleSoft, Workday Student, Anthology Student, Slate, DegreeWorks, etc.)
- `higher-ed-infra.json` - Auth, library, advancement, events, payments, video, search, safety, BI, research
- `higher-ed-accessibility.json` - Accessibility overlays and QA (UserWay, accessiBe, Monsido, Siteimprove)
- `higher-ed-chat.json` - Chatbot and live-chat vendors (LiveChat, Zendesk, Intercom, tawk.to, Mainstay, Gecko Chat)
- `higher-ed-marketing.json` - Marketing automation (HubSpot, Pardot, Marketo, Mautic, SharpSpring, Merit Pages)
- `higher-ed-crm.json` - CRMs (Slate, Salesforce, TargetX, Element451)

Rebrands are tracked on each canonical tech via a `_legacy_names` field (e.g., `Modern Campus CMS` lists `"OmniCMS"` as a legacy name and retains the old `omniupdate` / `omni-cms` detection patterns).

Deprecated pattern files are preserved under `patterns/_archive/` for reference only and are NOT loaded at runtime.

### Detection Flow
1. `detectTechnologies(url)` launches Puppeteer browser
2. `scanSinglePage()` navigates to URL with stealth settings (hides webdriver detection)
3. `collectEvidence()` gathers HTML, headers, scripts, meta tags, cookies, DOM elements, JS objects
4. `discoverAdditionalPages()` finds strategic paths (/login, /portal, /student, etc.)
5. `matchPatterns()` evaluates all patterns against evidence
6. `mergeTechnologies()` deduplicates results across pages

### Evidence Collection
The scanner collects:
- HTML content
- Response headers
- Script sources (with version detection)
- Meta tags
- Cookies
- DOM elements and classes
- JavaScript global objects (Banner, Blackboard, Canvas, D2L, Moodle, etc.)
- API endpoints

### Pattern Format
```json
{
  "Technology Name": {
    "categories": ["CMS"],
    "html": ["regex-pattern"],
    "scripts": ["script-pattern\\.js"],
    "headers": { "X-Header": "pattern" },
    "meta": { "generator": "pattern" },
    "js": { "GlobalObject": "" },
    "cookies": { "cookie_name": "pattern" },
    "higher_ed": true,
    "description": "Description text"
  }
}
```

## Configuration

Key settings in `src/config.js`:
- `timeout` - Page load timeout (default: 30000ms)
- `maxPagesToScan` - Pages to crawl per site (default: 5)
- `strategicPaths` - Priority paths to discover (/login, /portal, /student, /canvas, etc.)
- `browserOptions` - Puppeteer launch options including Chrome path

## Adding New Patterns

1. Add patterns to the appropriate higher-ed file by domain:
   - CMS → `patterns/higher-ed-cms.json`
   - LMS / assessment / courseware → `patterns/higher-ed-lms.json`
   - Student info / ERP / financial aid / admissions / curriculum → `patterns/higher-ed-sis.json`
   - CRM → `patterns/higher-ed-crm.json`
   - Marketing automation → `patterns/higher-ed-marketing.json`
   - Chatbot / live chat → `patterns/higher-ed-chat.json`
   - Accessibility overlay / QA → `patterns/higher-ed-accessibility.json`
   - Auth / library / events / payments / video / etc. → `patterns/higher-ed-infra.json`
2. Use an appropriate category from existing patterns
3. Set `higher_ed: true` for university-specific systems
4. For rebranded products, use the canonical (current) name as the key and list prior names in `_legacy_names: ["Old Name"]`; keep detection patterns for both old and new identifiers
5. Include multiple detection methods (html, scripts, headers, js) for reliability
6. Run `npm test` to validate patterns (`~/LLM/benchmark-claude/bin/bm-ci` runs it and marks the commit; merge with
   `~/LLM/benchmark-claude/bin/bm-merge <pr>`, there is no GitHub Actions CI). For a technology in a ledger
   category (CMS, CRM, Marketing Automation, Chatbot, Accessibility, Site Search) that means two more gates:
   - `scripts/lint-ledger-categories.js`: the technology needs an entry in `patterns/ledger-category-review.json`
     whose `ledger_categories` agree with the engine. A new technology in the six, or a changed category, fails
     until someone reviews it.
   - `scripts/lint-script-negcorpus.js`: every `scripts`/`scriptSrc` rule runs against real `<script src>` values
     (`tests/fixtures/negcorpus/script-urls.tsv.gz`). A rule whose matches land on domains that are not the vendor's
     and do not name the vendor host fails (`Script: force` matched `workforce`). Fix the rule, declare the vendor's
     other domains in `_hosts` (or `patterns/vendor-hosts.json` for a generated technology), or, for self-hosted
     software paths, add an entry with a reason to `patterns/script-negcorpus-allowlist.json`.

## Pattern Quality Rules

**See full guidelines at:** `docs/PATTERN_GUIDELINES.md`

### Unbounded wildcards are banned outright (`npm test` enforces it)

An unbounded `.*` / `.+` / `[^x]*` / `\s*` / `\w+` / `{n,}` in a detection regex is a runtime-cost bug, not
a style problem: V8 retries it from every start position, so on a minified one-line page it is
quadratic (`i.*clicker` was 67% of all match CPU; one 3.35 MB page took 124 s). It has been "fixed"
several times by judging pattern text; `scripts/lint-pattern-cost.js` now bans the *construct* on what the
engine actually loads, and measures every regex on 1 MB adversarial inputs.

- Write `[^<>\n]{0,80}` (tag-local) or `.{0,80}`, never `.*`. A wildcard that is the first or last thing in
  a branch is redundant for `RegExp#test`: drop it. A single wildcard inside a `^`-anchored branch is fine.
- `scripts/rewrite-unbounded-wildcards.js` does it with corpus evidence; the importer refuses to write an
  artifact that brings the construct back. Details, the rules and what the gate cannot catch:
  `docs/WILDCARD_GATE.md`.
- Generated technologies are fixed through `patterns/pattern-rewrites.json` (a load-time layer naming the
  exact original text), curated ones in place. Never hand-edit `patterns/generated/`.

### Quick Reference - Patterns to AVOID

| Anti-Pattern | Example | Why Bad |
|--------------|---------|---------|
| Single English words | `"colleague"`, `"banner"` | Matches natural text |
| Short strings (<4 chars) | `"t4"`, `"PS"`, `"bb"` | Matches hashes, IDs |
| Generic CSS classes | `class=".*btn-"` | Matches Bootstrap everywhere |
| Single-letter JS objects | `"s"`, `"ga"` | Too common in minified code |
| Broad wildcards | `".*canvas.*"` | Matches unrelated content, and an unbounded `.*` is quadratic (banned by the cost gate) |

### Pattern Quality Tiers

| Tier | Confidence | Examples |
|------|------------|----------|
| A (80-100) | Unique identifiers | `X-Canvas-User-Id` header, `generator="WordPress"` |
| B (40-60) | Product-specific paths | `/terminalfour/`, `instructure.com` |
| C (10-30) | Generic (needs corroboration) | Product names in content |

### Testing Commands

```bash
# All pattern gates (the same chain bm-ci runs)
npm test

# Run regression tests against known sites
npm run test:regression

# Dry run - just show what would be tested
npm run test:regression:dry
```

## Environment Variables

- `CHROME_EXECUTABLE_PATH` - Path to Chrome/Chromium binary (default: the installed Chrome or Chromium on macOS, `/usr/bin/chromium` elsewhere)
