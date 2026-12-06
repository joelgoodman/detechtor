#!/usr/bin/env node
/**
 * domNodes golden diff (UNI-733)
 * ==============================
 * Runs `evidenceFromHtml(html, engine.domPlan).domNodes` for every captured page in the corpus and records
 * the sha256 of its JSON, so two engine checkouts can be compared byte for byte:
 *
 *   node scripts/dom-nodes-golden.js --engine-root <base checkout> --corpus <dir> --out base.json
 *   node scripts/dom-nodes-golden.js --engine-root <candidate>     --corpus <dir> --out cand.json
 *   node scripts/dom-nodes-golden.js --compare base.json cand.json        # exit 1 on any difference
 *
 * Also records the evidence-building wall time per page (parse + dom plan), so the same run gives the speed
 * comparison. Pages are spread over worker threads; each thread loads its own engine.
 *
 *   --engine-root DIR   checkout whose src/ is measured (default: this repo)
 *   --corpus DIR        required: <corpus>/<institution id>/<sha>.html
 *   --workers N         default: cpus - 1
 *   --limit N           only the first N files (smoke runs)
 *   --out FILE          JSON: { files: { relPath: { sha, ms, selectors } }, summary }
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

if (!isMainThread) {
  const { root, corpus, files } = workerData;
  const DeTECHtor = require(path.join(root, 'src/detechtor.js'));
  const { evidenceFromHtml } = require(path.join(root, 'src/evidence-from-html.js'));
  const engine = new DeTECHtor();
  const out = {};
  for (const rel of files) {
    const html = fs.readFileSync(path.join(corpus, rel), 'utf8');
    const t0 = process.hrtime.bigint();
    const { domNodes } = evidenceFromHtml(html, engine.domPlan);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const json = JSON.stringify(domNodes);
    out[rel] = { sha: crypto.createHash('sha256').update(json).digest('hex'), ms: Math.round(ms * 10) / 10, selectors: Object.keys(domNodes).length };
  }
  parentPort.postMessage(out);
  return;
}

const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i === -1 ? d : argv[i + 1]; };

if (argv[0] === '--compare') {
  const [a, b] = [argv[1], argv[2]].map((f) => JSON.parse(fs.readFileSync(f, 'utf8')).files);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const diff = [...keys].filter((k) => !a[k] || !b[k] || a[k].sha !== b[k].sha);
  const pct = (xs, p) => xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))];
  const times = (f) => Object.values(f).map((r) => r.ms).sort((x, y) => x - y);
  const [ta, tb] = [times(a), times(b)];
  const sum = (xs) => xs.reduce((s, x) => s + x, 0);
  console.log(`files ${keys.size}, differing domNodes ${diff.length}`);
  for (const k of diff.slice(0, 20)) console.log('  DIFF', k);
  console.log(`evidence ms   p50 ${pct(ta, 50)} -> ${pct(tb, 50)}   p95 ${pct(ta, 95)} -> ${pct(tb, 95)}   max ${ta[ta.length - 1]} -> ${tb[tb.length - 1]}   total ${(sum(ta) / 1000).toFixed(0)}s -> ${(sum(tb) / 1000).toFixed(0)}s`);
  process.exit(diff.length ? 1 : 0);
}

const root = path.resolve(arg('--engine-root', path.join(__dirname, '..')));
const corpus = arg('--corpus');
if (!corpus) { console.error('--corpus <dir> is required'); process.exit(2); }
const out = arg('--out');
const workers = Number(arg('--workers', Math.max(1, os.cpus().length - 1)));
const limit = Number(arg('--limit', Infinity));

const files = [];
for (const d of fs.readdirSync(corpus).filter((x) => /^\d+$/.test(x)).sort((x, y) => x - y)) {
  for (const f of fs.readdirSync(path.join(corpus, d)).filter((x) => x.endsWith('.html')).sort()) files.push(`${d}/${f}`);
}
const todo = files.slice(0, limit);
const chunks = Array.from({ length: workers }, () => []);
todo.forEach((f, i) => chunks[i % workers].push(f));

const t0 = Date.now();
Promise.all(chunks.filter((c) => c.length).map((c) => new Promise((resolve, reject) => {
  const w = new Worker(__filename, { workerData: { root, corpus: path.resolve(corpus), files: c } });
  w.once('message', resolve);
  w.once('error', reject);
}))).then((parts) => {
  const result = Object.assign({}, ...parts);
  const sorted = Object.fromEntries(Object.keys(result).sort().map((k) => [k, result[k]]));
  const summary = { engineRoot: root, files: todo.length, workers, wallSeconds: Math.round((Date.now() - t0) / 1000) };
  if (out) fs.writeFileSync(out, JSON.stringify({ summary, files: sorted }));
  console.log(JSON.stringify(summary));
});
