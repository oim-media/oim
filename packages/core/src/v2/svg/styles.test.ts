/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { applyStyles } from "./styles.js";
import { parseSvgXml, type SvgNode } from "./tokenize.js";
import type { SvgLoss } from "./types.js";

const styled = (xml: string) => {
  const r = parseSvgXml(xml, 1 << 20);
  if (!r.ok) throw new Error(r.reason);
  const losses: SvgLoss[] = [];
  applyStyles(r.root, losses);
  const first = (n: SvgNode, name: string): SvgNode | undefined =>
    n.name === name ? n : n.children.map((c) => first(c, name)).find(Boolean);
  return { path: (name = "path") => first(r.root, name)!, losses };
};

describe("applyStyles", () => {
  it("class rule paints the path", () => {
    const { path } = styled(`<svg><style>.st0{fill:#f00}</style><path class="st0" d="M0 0"/></svg>`);
    expect(path().attrs.fill).toBe("#f00");
  });
  it("style attribute beats class beats attribute", () => {
    const s = styled(`<svg><style>.a{fill:blue;stroke:green}</style><path class="a" fill="red" stroke="red" style="fill: black" d="M0 0"/></svg>`);
    expect(s.path().attrs.fill).toBe("black");
    expect(s.path().attrs.stroke).toBe("green");
    expect(s.path().attrs.style).toBeUndefined();
  });
  it("id beats class regardless of order", () => {
    expect(styled(`<svg><style>#p{fill:red} .a{fill:blue}</style><path id="p" class="a" d="M0 0"/></svg>`).path().attrs.fill).toBe("red");
  });
  it("comma list applies to both", () => {
    const s = styled(`<svg><style>path, circle{stroke:red}</style><path d="M0 0"/><circle r="1"/></svg>`);
    expect(s.path().attrs.stroke).toBe("red");
    expect(s.path("circle").attrs.stroke).toBe("red");
  });
  it("@media is dropped with a loss", () => {
    const s = styled(`<svg><style>@media (min-width:1px){path{fill:red}} path{stroke:blue}</style><path d="M0 0"/></svg>`);
    expect(s.path().attrs.fill).toBeUndefined();
    expect(s.path().attrs.stroke).toBe("blue");
    expect(s.losses).toContainEqual(expect.objectContaining({ kind: "dropped", element: "style" }));
  });
  it("pseudo-classes and combinators are dropped with a loss", () => {
    const s = styled(`<svg><style>path:hover{fill:red} g path{fill:blue}</style><g><path d="M0 0"/></g></svg>`);
    expect(s.path().attrs.fill).toBeUndefined();
    expect(s.losses.filter((l) => l.kind === "dropped")).toHaveLength(2);
  });
  it("@import is refused", () => {
    expect(styled(`<svg><style>@import url(x.css);</style><path d="M0 0"/></svg>`).losses).toContainEqual(
      expect.objectContaining({ kind: "refused", element: "style" }),
    );
  });
  it("url(http://x) in a style attribute is refused and not applied", () => {
    const s = styled(`<svg><path style="fill:url(http://x/a.svg#g)" d="M0 0"/></svg>`);
    expect(s.path().attrs.fill).toBeUndefined();
    expect(s.losses).toContainEqual(expect.objectContaining({ kind: "refused", attribute: "fill" }));
  });
  it("a local url(#id) is kept", () => {
    expect(styled(`<svg><path style="fill:url(#g)" d="M0 0"/></svg>`).path().attrs.fill).toBe("url(#g)");
  });
});
