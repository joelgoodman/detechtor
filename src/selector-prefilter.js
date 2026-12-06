// src/selector-prefilter.js — skip DOM-plan selectors that cannot match a page (UNI-733).
//
// evidenceFromHtml runs every domPlan selector (~1,600) through cheerio, and each is a full DOM walk whose cost
// barely depends on page size. Most of them name a tag, attribute, id or class the page does not contain at
// all. This module answers "could this selector match?" from one walk of the page, so those are never run.
//
// Soundness is the whole contract: a selector is skipped only when EVERY comma alternative requires a token
// the page provably lacks. Two rules keep that true:
//   * the page index over-reports: names and id/class values are case-folded, classes are split exactly as
//     css-select splits them, so the index holds every token css-select could match (and some it could not);
//   * the requirements under-report: only plain tag / attribute-presence / id / class parts of the top-level
//     compounds count. Pseudo-classes (`:not(...)`, `:has(...)`) add nothing, `[a!=b]` (matches elements
//     WITHOUT the attribute) adds nothing, a namespaced part or a selector css-what cannot parse disables the
//     filter for that selector (it then runs exactly as before).
// scripts/dom-nodes-golden.js proves it on the whole corpus: domNodes byte-identical with and without it.
'use strict';
const { parse } = require('css-what');

const requirementsCache = new WeakMap(); // domPlan spec -> string[][] | null

/** Required tokens per comma alternative, or null when the selector must always run. */
function selectorRequirements(selector) {
  let ast;
  try {
    ast = parse(selector);
  } catch {
    return null; // cheerio would throw too; let it, as before
  }
  const alternatives = [];
  for (const alternative of ast) {
    const tokens = [];
    for (const part of alternative) {
      if (part.namespace) return null;
      if (part.type === 'tag') tokens.push(`<${part.name.toLowerCase()}`);
      else if (part.type === 'attribute') {
        if (part.action === 'not') continue; // [a!=b] matches elements without the attribute
        const name = part.name.toLowerCase();
        tokens.push(`[${name}`);
        if (name === 'id' && part.action === 'equals' && part.value) tokens.push(`#${part.value.toLowerCase()}`);
        if (name === 'class' && part.action === 'element' && part.value && !/\s/.test(part.value)) {
          tokens.push(`.${part.value.toLowerCase()}`);
        }
      }
      // combinators, universal, pseudo-classes and pseudo-elements require nothing
    }
    alternatives.push(tokens);
  }
  return alternatives;
}

function requirementsFor(spec) {
  if (!requirementsCache.has(spec)) requirementsCache.set(spec, selectorRequirements(spec.selector));
  return requirementsCache.get(spec);
}

/** Every token any element of the parsed document carries: `<tag`, `[attr`, `#id`, `.class`, case-folded. */
function pageTokens($) {
  const tokens = new Set();
  const stack = [...$.root().toArray()];
  while (stack.length) {
    const node = stack.pop();
    if (node.attribs && node.name) {
      tokens.add(`<${node.name.toLowerCase()}`);
      for (const [key, value] of Object.entries(node.attribs)) {
        const name = key.toLowerCase();
        tokens.add(`[${name}`);
        if (name === 'id') tokens.add(`#${value.toLowerCase()}`);
        else if (name === 'class') for (const c of value.split(/\s+/)) if (c) tokens.add(`.${c.toLowerCase()}`);
      }
    }
    if (node.children) for (const child of node.children) stack.push(child);
  }
  return tokens;
}

/** false only when the selector provably cannot match a page with these tokens. */
function couldMatch(spec, tokens) {
  const alternatives = requirementsFor(spec);
  if (!alternatives) return true;
  return alternatives.some((required) => required.every((t) => tokens.has(t)));
}

module.exports = { selectorRequirements, pageTokens, couldMatch };
