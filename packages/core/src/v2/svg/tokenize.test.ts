/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { parseSvgXml } from "./tokenize.js";

const MAX = 512 * 1024;
const ok = (xml: string) => {
  const r = parseSvgXml(xml, MAX);
  if (!r.ok) throw new Error(r.reason);
  return r.root;
};
const reasonOf = (xml: string, max = MAX) => {
  const r = parseSvgXml(xml, max);
  return r.ok ? "" : r.reason;
};

describe("parseSvgXml", () => {
  it("parses nested elements and attributes with both quote styles", () => {
    const root = ok(`<?xml version="1.0"?><svg viewBox='0 0 10 10'><g fill="red"><path d='M0 0'/></g></svg>`);
    expect(root.name).toBe("svg");
    expect(root.attrs.viewBox).toBe("0 0 10 10");
    expect(root.children[0].name).toBe("g");
    expect(root.children[0].attrs.fill).toBe("red");
    expect(root.children[0].children[0].attrs.d).toBe("M0 0");
  });
  it("decodes the five XML entities and numeric references", () => {
    expect(ok(`<svg a="a&amp;b&lt;c&#x41;&#66;&quot;&apos;&gt;"/>`).attrs.a).toBe(`a&b<cAB"'>`);
  });
  it("keeps CDATA text of <style> and skips comments", () => {
    const root = ok(`<svg><!-- <g> --><style><![CDATA[.a{fill:red}]]></style></svg>`);
    expect(root.children).toHaveLength(1);
    expect(root.children[0].text).toBe(".a{fill:red}");
  });
  it("accepts the standard SVG 1.1 DOCTYPE, which declares nothing", () =>
    expect(reasonOf(`<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg/>`)).toBe(""));
  it("refuses a DOCTYPE with an internal subset", () =>
    expect(reasonOf(`<!DOCTYPE svg [<!ENTITY a "b">]><svg/>`)).toContain("DOCTYPE"));
  it("refuses ENTITY", () => expect(reasonOf(`<!ENTITY x "y"><svg/>`)).toContain("ENTITY"));
  it("refuses a custom entity reference", () => expect(reasonOf(`<svg a="&lol;"/>`)).toContain("entity"));
  it("refuses processing instructions other than the xml declaration", () =>
    expect(reasonOf(`<svg><?php x ?></svg>`)).toContain("processing instruction"));
  it("refuses input over maxBytes", () => expect(reasonOf("x".repeat(11), 10)).toContain("too large"));
  it("refuses unbalanced tags", () => expect(reasonOf(`<svg><g></svg>`)).not.toBe(""));
  it("refuses an unterminated tag", () => expect(reasonOf(`<svg><g`)).not.toBe(""));
});
