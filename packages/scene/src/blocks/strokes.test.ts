/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Layer } from "@oim-media/core/v2";
import { describe, expect, it } from "vitest";
import { applyStrokes, strokeCss } from "./strokes.js";

const colors = { css: (v: unknown) => (typeof v === "string" ? v : undefined), literal: (v: unknown) => (typeof v === "string" ? v : undefined) };
const stroke = (o: Record<string, unknown> = {}) => ({ paint: { kind: "color", value: "#f00" }, width: 2, ...o }) as NonNullable<Layer["strokes"]>[number];
const paint = (strokes: Layer["strokes"], isText = false) => {
  const el = document.createElement("div");
  applyStrokes(el, { strokes }, { colors, isText });
  return el;
};
// The CSS of a stroke, not the element's style: the test DOM does not keep every property (-webkit-text-stroke).
const css = (strokes: Layer["strokes"], isText = false) => strokeCss({ strokes }, { colors, isText });

describe("applyStrokes", () => {
  it("a centred stroke sits on the box edge, half in and half out, and never sizes the box (SPEC_2 §Strokes)", () => {
    expect(css([stroke()])).toEqual({ outline: "2px solid #f00", outlineOffset: "-1px" });
    expect(paint([stroke()]).style.border).toBe("");
  });

  it("dashed and dotted styles reach the centred outline", () => {
    expect(css([stroke({ style: "dashed" })])).toEqual({ outline: "2px dashed #f00", outlineOffset: "-1px" });
  });

  it("a solid centred stroke on rounded corners follows them: two box shadows of half the width", () => {
    expect(strokeCss({ strokes: [stroke()] }, { colors, isText: false, rounded: true })).toEqual({ boxShadow: "inset 0 0 0 1px #f00, 0 0 0 1px #f00" });
  });

  it("an inside or outside stroke is a box shadow on the inner or outer edge", () => {
    expect(paint([stroke({ align: "inside" })]).style.boxShadow).toBe("inset 0 0 0 2px #f00");
    expect(paint([stroke({ align: "outside" })]).style.boxShadow).toBe("0 0 0 2px #f00");
  });

  it("a text's stroke outlines its letters", () => {
    expect(css([stroke()], true)).toEqual({ WebkitTextStroke: "2px #f00" });
  });

  it("a stroke whose paint is missing or not a colour draws nothing", () => {
    expect(css([stroke({ paint: { ref: "nope" } })])).toEqual({});
  });

  describe("over a picture", () => {
    const pictured = (strokes: Layer["strokes"], overflow = "") => {
      const el = document.createElement("div");
      el.innerHTML = "<img data-oim-fill>";
      el.style.overflow = overflow;
      applyStrokes(el, { strokes }, { colors, isText: false, rounded: true });
      return { el, over: el.querySelector<HTMLElement>(":scope > img + [data-oim-stroke]")! };
    };

    it("goes above it in one piece, following its corners, and the layer keeps none", () => {
      const { el, over } = pictured([stroke()]);
      expect([over.style.outlineWidth, over.style.outlineOffset, over.style.boxShadow]).toEqual(["2px", "-1px", ""]);
      expect(over.style.borderRadius).toBe("inherit");
      expect([el.style.outline, el.style.boxShadow]).toEqual(["", ""]);
    });

    it("an inside or outside stroke goes above it too", () => {
      expect(pictured([stroke({ align: "inside" })]).over.style.boxShadow).toBe("inset 0 0 0 2px #f00");
      expect(pictured([stroke({ align: "outside" })]).over.style.boxShadow).toBe("0 0 0 2px #f00");
    });

    it("a layer that clips a cropped picture paints the outer half itself", () => {
      const { el, over } = pictured([stroke()], "hidden");
      expect(over.style.outlineWidth).toBe("2px");
      expect(el.style.boxShadow).toBe("inset 0 0 0 1px #f00, 0 0 0 1px #f00");
    });

    it("applying again leaves one node, and none without a stroke", () => {
      const { el } = pictured([stroke()]);
      applyStrokes(el, { strokes: [stroke()] }, { colors, isText: false });
      expect(el.querySelectorAll("[data-oim-stroke]")).toHaveLength(1);
      applyStrokes(el, {}, { colors, isText: false });
      expect(el.querySelectorAll("[data-oim-stroke]")).toHaveLength(0);
    });
  });

  it("applying again replaces the earlier stroke", () => {
    const el = paint([stroke()]);
    applyStrokes(el, { strokes: [stroke({ width: 4 })] }, { colors, isText: false });
    expect(el.style.outlineWidth).toBe("4px");
  });
});
