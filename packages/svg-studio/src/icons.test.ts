/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { normalizeSvg } from "@oim-media/core/v2";
import { DEFAULT_ICON_CONFIG, ICON_PRESETS, generateParametricIconSvg } from "./icons";

const paths = (svg: string) => {
  const r = normalizeSvg(svg);
  if (r.ok === false) throw new Error(r.reason);
  return r.value.paths;
};

describe("generateParametricIconSvg", () => {
  it("outline mode draws no fill and clamps the stroke to 2.5", () => {
    const ps = paths(generateParametricIconSvg({ ...DEFAULT_ICON_CONFIG, presetId: "oim-prism", renderMode: "outline", strokeWidth: 4 }));
    expect(ps.every((p) => p.fill === undefined && p.fillGradient === undefined)).toBe(true);
    expect(ps.every((p) => p.strokeWidth === 2.5 && p.cap === "round" && p.join === "round")).toBe(true);
  });

  it("solid mode keeps the fill colour", () => {
    const ps = paths(generateParametricIconSvg({ ...DEFAULT_ICON_CONFIG, presetId: "oim-prism", renderMode: "solid", fillColor: "#1E293B" }));
    expect(ps.some((p) => p.fill?.toLowerCase() === "#1e293b")).toBe(true);
  });

  it.each(ICON_PRESETS.flatMap((p) => [[p.id, "outline"], [p.id, "solid"]] as const))("%s (%s) is clean", (presetId, renderMode) => {
    const r = normalizeSvg(generateParametricIconSvg({ ...DEFAULT_ICON_CONFIG, presetId, renderMode }));
    expect(r.ok && r.losses).toEqual([]);
  });
});
