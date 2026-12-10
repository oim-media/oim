/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, it, expect } from "vitest";
import { renderField } from "./field.js";
import { createRng } from "../rng.js";
import { createDefsRegistry } from "../svg.js";
import { createColorRamp } from "../ramp.js";
import type { RenderContext } from "../types.js";

const KINDS = ["rings", "waves", "blobs", "fan", "portal"] as const;

function ctxOf(width = 1080, height = 1920, seed = 7, stops = ["#1C1C1C", "#5B4FD6", "#C9F56C"], mode: "monochrome" | "palette" = "palette"): RenderContext {
  return { width, height, bleed: 1, rng: createRng(seed), defs: createDefsRegistry(), ramp: createColorRamp({ mode, stops, direction: "forward" }) };
}
const fills = (svg: string) => [...svg.matchAll(/<path[^>]*fill="([^"]+)"/g)].map((m) => m[1]);
const numbers = (svg: string) => [...svg.matchAll(/d="([^"]+)"/g)].flatMap((m) => (m[1].match(/-?\d+(\.\d+)?/g) ?? []).map(Number));

describe("renderField", () => {
  it("paints one path per band in ramp order", () => {
    for (const kind of KINDS) {
      const ctx = ctxOf();
      const svg = renderField({ kind, bands: 6 }, ctx);
      expect(fills(svg), kind).toEqual([0, 1, 2, 3, 4, 5].map((i) => ctx.ramp(i, 6)));
    }
  });

  it("blurs the bands once, scaled to the canvas", () => {
    const ctx = ctxOf(540, 960);
    const svg = renderField({ kind: "rings", blur: 40 }, ctx);
    expect(svg.match(/filter="url\(#/g)).toHaveLength(1);
    expect(ctx.defs.serialize()).toContain('stdDeviation="20"');
    const big = ctxOf(540, 960);
    renderField({ kind: "rings", blur: 500 }, big);
    expect(big.defs.serialize()).toContain('stdDeviation="40"');
  });

  it("overdraws past the canvas by twice the blur", () => {
    // Outermost ring: d starts at cx - r. It must reach the far corner plus 2 x blur (32 px at 1080).
    const svg = renderField({ kind: "rings", blur: 32, bands: 4 }, ctxOf(1080, 1080));
    const r = 540 - Number(svg.match(/d="M(-?[\d.]+)/)![1]);
    expect(r).toBeGreaterThanOrEqual(Math.hypot(540, 540) + 64 - 0.1);
    // A wave band starts at the far edge and runs past both sides.
    const wave = numbers(renderField({ kind: "waves", blur: 32, bands: 4 }, ctxOf(1080, 1080)));
    expect(Math.min(...wave)).toBeLessThanOrEqual(-64);
    expect(Math.max(...wave)).toBeGreaterThanOrEqual(1080 + 64);
  });

  it("is deterministic for a seed", () => {
    expect(renderField({ kind: "blobs" }, ctxOf())).toBe(renderField({ kind: "blobs" }, ctxOf()));
    expect(renderField({ kind: "blobs" }, ctxOf(1080, 1920, 8))).not.toBe(renderField({ kind: "blobs" }, ctxOf()));
  });

  it("survives partial and odd input", () => {
    for (const kind of KINDS) {
      for (const svg of [
        renderField({ kind }, ctxOf()),
        renderField({ kind, bands: 99 }, ctxOf()),
        renderField({ kind }, ctxOf(200, 200, 1, ["#ff0055"], "monochrome")),
      ]) {
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        expect(numbers(svg).length).toBeGreaterThan(0);
      }
    }
    expect(fills(renderField({ kind: "rings", bands: 99 }, ctxOf()))).toHaveLength(12);
    expect(fills(renderField({ kind: "rings", bands: 1 }, ctxOf()))).toHaveLength(3);
  });
});
