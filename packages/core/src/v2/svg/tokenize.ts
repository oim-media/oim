/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// A small XML reader for SVG, with no DOM: it runs in a Worker, in Node and in
// browsers alike. It refuses what could expand or reach outside the file
// (DOCTYPE, ENTITY, custom entities, processing instructions) before anything
// else reads the markup.

export type SvgNode = { name: string; attrs: Record<string, string>; children: SvgNode[]; text: string };
export type ParseResult = { ok: true; root: SvgNode } | { ok: false; reason: string };

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

class Refusal extends Error {}

function decode(text: string): string {
  return text.replace(/&([^;\s&]*);?/g, (whole, name: string) => {
    if (!whole.endsWith(";")) throw new Refusal("a bare & that is not an entity");
    if (Object.hasOwn(NAMED, name)) return NAMED[name];
    const hex = /^#x([0-9a-f]+)$/i.exec(name);
    const dec = /^#(\d+)$/.exec(name);
    const code = hex ? Number.parseInt(hex[1], 16) : dec ? Number.parseInt(dec[1], 10) : NaN;
    if (!Number.isFinite(code) || code > 0x10ffff) throw new Refusal(`the entity &${name}; is not allowed`);
    return String.fromCodePoint(code);
  });
}

const NAME = /[A-Za-z_:][\w:.-]*/y;
/** Deeper than any real drawing; keeps every recursive reader of the tree within the stack. */
const MAX_DEPTH = 256;

export function parseSvgXml(xml: string, maxBytes: number): ParseResult {
  if (new TextEncoder().encode(xml).length > maxBytes) return { ok: false, reason: `the SVG is too large (over ${maxBytes} bytes)` };
  try {
    return { ok: true, root: read(xml) };
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, reason: e.message };
    throw e;
  }
}

function read(xml: string): SvgNode {
  const stack: SvgNode[] = [];
  let root: SvgNode | undefined;
  let i = 0;
  const n = xml.length;

  const expect = (cond: boolean, why: string) => {
    if (!cond) throw new Refusal(why);
  };
  const appendText = (t: string) => {
    if (stack.length) stack[stack.length - 1].text += t;
  };

  while (i < n) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) {
      appendText(decode(xml.slice(i)));
      break;
    }
    if (lt > i) appendText(decode(xml.slice(i, lt)));
    i = lt;
    if (xml.startsWith("<!--", i)) {
      const end = xml.indexOf("-->", i + 4);
      expect(end >= 0, "an unterminated comment");
      i = end + 3;
    } else if (xml.startsWith("<![CDATA[", i)) {
      const end = xml.indexOf("]]>", i + 9);
      expect(end >= 0, "an unterminated CDATA section");
      appendText(xml.slice(i + 9, end));
      i = end + 3;
    } else if (xml.startsWith("<?", i)) {
      const end = xml.indexOf("?>", i + 2);
      expect(end >= 0, "an unterminated processing instruction");
      const target = /^<\?([\w:.-]+)/.exec(xml.slice(i, i + 40))?.[1] ?? "";
      expect(target.toLowerCase() === "xml" && root === undefined && stack.length === 0, "a processing instruction is not allowed");
      i = end + 2;
    } else if (/^<!DOCTYPE\s/i.test(xml.slice(i, i + 10)) && root === undefined) {
      // A DOCTYPE that only names the SVG DTD declares nothing and is never fetched; one with an
      // internal subset ([...]) could declare entities, so it is refused.
      const end = xml.indexOf(">", i);
      expect(end >= 0 && !xml.slice(i, end).includes("["), "DOCTYPE with declarations is not allowed");
      i = end + 1;
    } else if (xml.startsWith("<!", i)) {
      const word = /^<!([A-Z]+)/i.exec(xml.slice(i, i + 20))?.[1]?.toUpperCase() ?? "declaration";
      throw new Refusal(word === "DOCTYPE" || word === "ENTITY" ? `${word} is not allowed` : `<!${word}> is not allowed`);
    } else if (xml.startsWith("</", i)) {
      NAME.lastIndex = i + 2;
      const m = NAME.exec(xml);
      expect(m !== null, "a closing tag without a name");
      const end = xml.indexOf(">", NAME.lastIndex);
      expect(end >= 0 && xml.slice(NAME.lastIndex, end).trim() === "", "a malformed closing tag");
      const open = stack.pop();
      expect(open?.name === m![0], `</${m![0]}> does not close <${open?.name ?? "nothing"}>`);
      i = end + 1;
    } else {
      NAME.lastIndex = i + 1;
      const m = NAME.exec(xml);
      expect(m !== null, "a tag without a name");
      expect(root === undefined || stack.length > 0, "content after the root element");
      const node: SvgNode = { name: m![0], attrs: {}, children: [], text: "" };
      let j = NAME.lastIndex;
      let selfClosing = false;
      for (;;) {
        while (j < n && /\s/.test(xml[j])) j++;
        expect(j < n, `an unterminated <${node.name}> tag`);
        if (xml[j] === ">") {
          j++;
          break;
        }
        if (xml.startsWith("/>", j)) {
          selfClosing = true;
          j += 2;
          break;
        }
        NAME.lastIndex = j;
        const a = NAME.exec(xml);
        expect(a !== null, `a malformed attribute in <${node.name}>`);
        j = NAME.lastIndex;
        while (j < n && /\s/.test(xml[j])) j++;
        expect(xml[j] === "=", `the attribute ${a![0]} has no value`);
        j++;
        while (j < n && /\s/.test(xml[j])) j++;
        const q = xml[j];
        expect(q === '"' || q === "'", `the attribute ${a![0]} is not quoted`);
        const close = xml.indexOf(q, j + 1);
        expect(close >= 0, `the attribute ${a![0]} is not closed`);
        const raw = xml.slice(j + 1, close);
        expect(!raw.includes("<"), `the attribute ${a![0]} contains <`);
        node.attrs[a![0]] = decode(raw);
        j = close + 1;
      }
      if (stack.length) stack[stack.length - 1].children.push(node);
      else root = node;
      if (!selfClosing) {
        expect(stack.length < MAX_DEPTH, `elements nest deeper than ${MAX_DEPTH} levels`);
        stack.push(node);
      }
      i = j;
    }
  }
  expect(root !== undefined, "no element");
  expect(stack.length === 0, `<${stack[stack.length - 1]?.name}> is never closed`);
  return root!;
}
