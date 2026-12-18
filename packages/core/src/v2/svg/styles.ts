/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// CSS in an SVG, folded into presentation attributes: <style> rules by
// specificity, then the style attribute on top. Only simple selectors are
// read (type, .class, #id, compounds of them, comma lists); anything else is
// named as a loss. A url() that is not a local #id is never applied.

import type { SvgNode } from "./tokenize.js";
import type { SvgLoss } from "./types.js";

type Selector = { tag?: string; id?: string; classes: string[]; specificity: number };
type Rule = { selectors: Selector[]; declarations: [string, string][]; order: number };

const SIMPLE = /^([A-Za-z][\w-]*|\*)?((?:[.#][\w-]+)*)$/;

function parseSelector(text: string): Selector | null {
  const m = SIMPLE.exec(text.trim());
  if (!m || text.trim() === "") return null;
  const tag = m[1] && m[1] !== "*" ? m[1] : undefined;
  const classes: string[] = [];
  let id: string | undefined;
  for (const [, kind, name] of m[2].matchAll(/([.#])([\w-]+)/g)) {
    if (kind === ".") classes.push(name);
    else if (id) return null;
    else id = name;
  }
  return { tag, id, classes, specificity: (id ? 100 : 0) + classes.length * 10 + (tag ? 1 : 0) };
}

const matches = (s: Selector, node: SvgNode): boolean => {
  if (s.tag && s.tag !== node.name) return false;
  if (s.id && node.attrs.id !== s.id) return false;
  const own = (node.attrs.class ?? "").split(/\s+/);
  return s.classes.every((c) => own.includes(c));
};

/** Declarations of a block, refusing remote references. */
function declarationsOf(block: string, element: string, losses: SvgLoss[]): [string, string][] {
  const out: [string, string][] = [];
  for (const part of block.split(";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim().toLowerCase();
    const value = part.slice(colon + 1).replace(/!important/i, "").trim();
    if (!name || !value) continue;
    const urls = [...value.matchAll(/url\(\s*['"]?([^'")]*)['"]?\s*\)/gi)].map((u) => u[1].trim());
    if (urls.some((u) => !/^#[\w.:-]+$/.test(u))) {
      losses.push({ kind: "refused", element, attribute: name, reason: `${name} points outside the file; only local #id references are read` });
      if (name === "fill" || name === "stroke") out.push([name, "none"]);
      continue;
    }
    out.push([name, value]);
  }
  return out;
}

/** Rules of one stylesheet; at-rules and selectors it cannot read become losses. */
function parseSheet(css: string, losses: SvgLoss[], order: { n: number }): Rule[] {
  const rules: Rule[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    const semi = text.indexOf(";", i);
    const head = text.slice(i, open < 0 ? text.length : open).trim();
    if (head.startsWith("@") && (open < 0 || (semi >= 0 && semi < open))) {
      // A statement at-rule such as @import or @charset.
      const statement = text.slice(i, semi < 0 ? text.length : semi).trim();
      if (/^@import/i.test(statement)) losses.push({ kind: "refused", element: "style", reason: "@import loads another file; it is not followed" });
      else losses.push({ kind: "dropped", element: "style", reason: `${statement.split(/\s/)[0]} is not read` });
      i = semi < 0 ? text.length : semi + 1;
      continue;
    }
    if (open < 0) break;
    // Find the matching close, so nested blocks (@media) are skipped whole.
    let depth = 0;
    let close = open;
    for (; close < text.length; close++) {
      if (text[close] === "{") depth++;
      else if (text[close] === "}" && --depth === 0) break;
    }
    const body = text.slice(open + 1, close);
    i = close + 1;
    if (head.startsWith("@")) {
      losses.push({ kind: "dropped", element: "style", reason: `${head.split(/\s/)[0]} rules are not read` });
      continue;
    }
    const selectors: Selector[] = [];
    for (const raw of head.split(",")) {
      const s = parseSelector(raw);
      if (s) selectors.push(s);
      else losses.push({ kind: "dropped", element: "style", reason: `the selector "${raw.trim()}" is not read; only type, .class and #id are` });
    }
    if (selectors.length) rules.push({ selectors, declarations: declarationsOf(body, "style", losses), order: order.n++ });
  }
  return rules;
}

function collectSheets(node: SvgNode, out: string[]): void {
  if (node.name === "style") out.push(node.text);
  for (const c of node.children) collectSheets(c, out);
}

export function applyStyles(root: SvgNode, losses: SvgLoss[]): void {
  const sheets: string[] = [];
  collectSheets(root, sheets);
  const order = { n: 0 };
  const rules = sheets.flatMap((css) => parseSheet(css, losses, order));

  const visit = (node: SvgNode) => {
    if (node.name !== "style") {
      const hits: { specificity: number; order: number; decl: [string, string][] }[] = [];
      for (const rule of rules) {
        const best = Math.max(-1, ...rule.selectors.filter((s) => matches(s, node)).map((s) => s.specificity));
        if (best >= 0) hits.push({ specificity: best, order: rule.order, decl: rule.declarations });
      }
      hits.sort((a, b) => a.specificity - b.specificity || a.order - b.order);
      for (const h of hits) for (const [k, v] of h.decl) node.attrs[k] = v;
      const inline = node.attrs.style;
      if (inline !== undefined) {
        delete node.attrs.style;
        for (const [k, v] of declarationsOf(inline, node.name, losses)) node.attrs[k] = v;
      }
      // An attribute value can also point outside the file. Such a paint is none, as SVG
      // paints a missing paint server; clip-path, mask and filter keep the value so the
      // drawing reports them as it would any other.
      for (const key of ["fill", "stroke"]) {
        const v = node.attrs[key];
        if (v && /url\(/i.test(v) && declarationsOf(`${key}:${v}`, node.name, losses).length === 0) node.attrs[key] = "none";
      }
    }
    for (const c of node.children) visit(c);
  };
  visit(root);
}
