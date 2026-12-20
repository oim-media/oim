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

describe("timing follows repeat", () => {
  it("a load that repeats forever plays its named loop forever, and an action plays once", () => {
    const loop = v2.animationTiming({ on: "load", repeat: "forever", preset: "float", duration: 0 } as v2.Animation);
    expect(loop.iterations).toBe(Infinity);
    expect(loop.duration).toBeGreaterThan(0);
    expect(v2.animationTiming({ on: "action", duration: 1000, tracks: [] } as never).iterations).toBe(1);
  });
});

describe("looping rotation", () => {
  const tracks = [{ property: "rotation" as const, keyframes: [0, 90, 180, 270, 0].map((v, i) => ({ t: i / 4, v })) }];
  const len = (px: number) => `${px}px`;
  it("a forever rotation that ends where it starts keeps turning forward; a once track is untouched", () => {
    expect(v2.animationFrames({ on: "load", repeat: "forever", duration: 2000, tracks } as v2.Animation, len).at(-1)?.rotate).toBe("360deg");
    expect(v2.animationFrames({ on: "load", duration: 2000, tracks } as v2.Animation, len).at(-1)?.rotate).toBe("0deg");
  });
});
