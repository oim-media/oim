/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GRADIENT_PRESETS, paintGradient } from "./gradient-presets";
import { paintCss } from "./paint-css";

const colors = { css: (v: unknown) => (typeof v === "string" ? v : undefined), literal: (v: unknown) => (typeof v === "string" ? v : undefined) };

describe("gradient presets", () => {
  it("match the copy in the spec that the Android and Flutter tests read", () => {
    const spec = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "spec", "gradient-presets.json"), "utf8"));
    expect(spec).toEqual(GRADIENT_PRESETS);
  });

  it("paint a preset on a shape fill, not only on artistic text", () => {
    expect(paintCss({ kind: "gradient", preset: "neon-glow" }, { colors }).backgroundImage).toBe(
      "linear-gradient(90deg, #67E8F9 0%, #A5F3FC 100%)",
    );
  });

  it("keep an explicit gradient over the preset table, and draw nothing for an unknown preset", () => {
    const own = { type: "radial" as const, stops: [{ color: "#000" }, { color: "#fff" }] };
    expect(paintGradient({ gradient: own })).toBe(own);
    expect(paintGradient({ preset: "toString" })).toBeUndefined();
    expect(paintCss({ kind: "gradient", preset: "nope" }, { colors })).toEqual({});
  });
});
