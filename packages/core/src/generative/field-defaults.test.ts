/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, it, expect } from "vitest";
import { renderGenerativeSVG } from "./index.js";
import snapshots from "./__baseline_snapshots__.json";

const svgOf = (generatorId: string, extra: object = {}) =>
  decodeURIComponent(renderGenerativeSVG({ generatorId, ...extra } as never, { width: 400, height: 300 } as never));

describe("generator default colours", () => {
  it("a field without colours opens with its own ramp", () => {
    const svg = svgOf("field-rings").toLowerCase();
    // The ramp interpolates between stops; its ends are the first and last stop.
    expect(svg).toContain("#1c1c1c");
    expect(svg).toContain("#c9f56c");
    expect(svg).not.toContain("#3b82f6");
  });

  it("given colours win over the defaults", () => {
    const svg = svgOf("field-rings", { colors: { mode: "monochrome", stops: ["#ff0055"] } }).toLowerCase();
    expect(svg).not.toContain("#c9f56c");
  });

  it("generators without defaultColors keep the blue", () => {
    expect(svgOf("stacked-waves").toLowerCase()).toContain("#3b82f6");
    expect(Object.keys(snapshots).length).toBeGreaterThan(0);
  });
});
