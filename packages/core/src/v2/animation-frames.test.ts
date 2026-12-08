/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import * as v2 from "./index.js";

describe("animation frames on the public v2 surface", () => {
  it("lets an exporter sample a named loop with the player's own frames and timing", () => {
    const a = { on: "loop", preset: "float" } as v2.Animation;
    expect(v2.canAnimate(a)).toBe(true);
    expect(v2.animationFrames(a, (px) => `${px}px`)[1]).toEqual({ transform: "translateY(-6px)" });
    expect(v2.animationTiming(a)).toMatchObject({ duration: 3000, iterations: Infinity, easing: "ease-in-out" });
  });
});
