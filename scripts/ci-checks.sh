#!/usr/bin/env bash
# This repo's checks. ~/LLM/benchmark-claude/bin/bm-ci runs them in a clean copy of a commit and marks it on GitHub.
# node: 22
set -euxo pipefail
# The pattern gates never launch a browser.
PUPPETEER_SKIP_DOWNLOAD=true npm ci
# lint-pattern-cost measures time per regex; its 250 ms default is for an idle machine. A quadratic pattern takes
# seconds, far over this. (GitHub Actions used the same budget.)
PATTERN_COST_BUDGET_MS=1000 npm test
