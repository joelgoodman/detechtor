// src/selector-prefilter.js — answer DOM-plan selectors without a full DOM walk each (UNI-733).
//
// evidenceFromHtml runs every domPlan selector (~1,600) through cheerio, and each `$(selector)` is a full DOM
// walk whose cost barely depends on page size. One walk of the page instead builds an index: for every token
// (`<tag`, `[attr`, `#id`, `.class`, case-folded) the elements that carry it, in document order. Then:
//
//   phase 1  a selector is SKIPPED when every comma alternative requires a token the page lacks;
//   phase 2  otherwise, when every alternative's rightmost compound names a token, the selector is answered by
//            cheerio's own `.filter(selector)` over just the elements carrying that alternative's rarest token
//            (unioned, document order). Matching semantics stay cheerio's; only the search is narrowed.
//
// Soundness is the whole contract:
//   * the index over-reports: names and id/class values are case-folded and classes are split exactly as
//     css-select splits them, so every element css-select could match is listed under the token;
//   * requirements under-report: only plain tag / attribute-presence / id / class parts count. `[a!=b]`
//     (matches elements WITHOUT the attribute) adds nothing; a namespaced part or a selector css-what cannot
//     parse disables both phases for that selector, and any pseudo-class disables phase 2 (positional and
//     scope pseudos behave differently under `.filter` than under `$()`). Such selectors run exactly as before;
//   * the walk follows `children` exactly as css-select's findAll does (template content included), in
//     pre-order, so candidates are the reachable elements in the order `$()` returns them.
// scripts/dom-nodes-golden.js proves it on the whole corpus: domNodes byte-identical with and without it.
'use strict';
const { parse } = require('css-what');

const COMBINATORS = new Set(['adjacent', 'child', 'descendant', 'parent', 'sibling', 'column-combinator']);
const planCache = new WeakMap(); // domPlan spec -> { required: string[][] | null, subject: string[][] | null }

function tokensOf(part) {
  if (part.type === 'tag') return [`<${part.name.toLowerCase()}`];
  if (part.type !== 'attribute' || part.action === 'not') return []; // [a!=b] matches elements without a
  const name = part.name.toLowerCase();
  const tokens = [`[${name}`];
  if (name === 'id' && part.action === 'equals' && part.value) tokens.push(`#${part.value.toLowerCase()}`);
  if (name === 'class' && part.action === 'element' && part.value && !/\s/.test(part.value)) {
    tokens.push(`.${part.value.toLowerCase()}`);
  }
  return tokens;
}

/**
 * required: tokens per comma alternative (all compounds), or null when nothing can be said.
 * subject:  tokens of each alternative's rightmost compound, or null when phase 2 cannot answer the selector.
 */
function compileSelector(selector) {
  let ast;
  try {
    ast = parse(selector);
  } catch {
    return { required: null, subject: null }; // cheerio would throw too; let it, as before
  }
  const required = [];
  let subject = [];
  for (const alternative of ast) {
    if (alternative.some((p) => p.namespace)) return { required: null, subject: null };
    if (alternative.some((p) => p.type === 'pseudo' || p.type === 'pseudo-element')) subject = null;
    required.push(alternative.flatMap(tokensOf));
    if (subject) {
      let last = alternative.length;
      while (last > 0 && !COMBINATORS.has(alternative[last - 1].type)) last--;
      const own = alternative.slice(last).flatMap(tokensOf);
      if (own.length) subject.push(own);
      else subject = null; // `*`, `[a!=b]` alone: no element list to start from
    }
  }
  return { required, subject };
}

/** Required tokens per comma alternative, or null when the selector must always run. */
function selectorRequirements(selector) {
  return compileSelector(selector).required;
}

function planFor(spec) {
  if (!planCache.has(spec)) planCache.set(spec, compileSelector(spec.selector));
  return planCache.get(spec);
}

/**
 * One pre-order walk of the parsed document: token -> elements carrying it (document order, each once), plus
 * every element's document position. The returned Map answers `.has(token)` for couldMatch.
 */
function pageTokens($) {
  const index = new Map();
  const position = new Map();
  const add = (token, el) => {
    const list = index.get(token);
    if (!list) index.set(token, [el]);
    else if (list[list.length - 1] !== el) list.push(el);
  };
  const stack = $.root().toArray().reverse();
  while (stack.length) {
    const node = stack.pop();
    if (node.attribs && node.name) {
      position.set(node, position.size);
      add(`<${node.name.toLowerCase()}`, node);
      for (const [key, value] of Object.entries(node.attribs)) {
        const name = key.toLowerCase();
        add(`[${name}`, node);
        if (name === 'id') add(`#${value.toLowerCase()}`, node);
        else if (name === 'class') for (const c of value.split(/\s+/)) if (c) add(`.${c.toLowerCase()}`, node);
      }
    }
    if (node.children) for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  index.position = position;
  return index;
}

/** false only when the selector provably cannot match a page with this index. */
function couldMatch(spec, index) {
  const { required } = planFor(spec);
  if (!required) return true;
  return required.some((tokens) => tokens.every((t) => index.has(t)));
}

/**
 * Elements, in document order, that include every element the selector can match; null when phase 2 cannot
 * answer it (the caller then runs the full `$()` search).
 */
function candidateElements(spec, index) {
  const { subject } = planFor(spec);
  if (!subject) return null;
  const lists = [];
  for (const tokens of subject) {
    let best = null;
    for (const t of tokens) {
      const list = index.get(t) || [];
      if (!best || list.length < best.length) best = list;
      if (!best.length) break;
    }
    if (best.length) lists.push(best);
  }
  if (lists.length <= 1) return lists[0] || [];
  const position = index.position;
  return [...new Set(lists.flat())].sort((a, b) => position.get(a) - position.get(b));
}

module.exports = { selectorRequirements, compileSelector, pageTokens, couldMatch, candidateElements };
