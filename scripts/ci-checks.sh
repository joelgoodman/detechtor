#!/usr/bin/env bash
# This repo's checks. ~/LLM/benchmark-claude/bin/bm-ci runs them in a clean copy of a commit and marks it on GitHub.
# node: 22
set -euxo pipefail
# The pattern gates never launch a browser.
PUPPETEER_SKIP_DOWNLOAD=true npm ci
npm test
