/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { loopJumps, seamlessTrack } from "./seamless-track.js";

// 161 linear frames of a spin whose last frame was written as 0 instead of 360.
const vinyl = {
  property: "rotation" as const,
  keyframes: Array.from({ length: 161 }, (_, i) => ({ t: i / 160, v: i === 160 ? 0 : (i * 2.25) % 360 })),
};

describe("seamlessTrack", () => {
  it("unwraps a forever rotation that would spin back", () => {
    const out = seamlessTrack(vinyl, "forever");
    expect(out.keyframes.at(-1)?.v).toBe(360);
    out.keyframes.slice(1).forEach((k, i) => expect(k.v - out.keyframes[i].v).toBeCloseTo(2.25));
  });
  it("leaves a real full turn, a once track and other properties as they are", () => {
    const turn = { property: "rotation" as const, keyframes: [{ t: 0, v: 0 }, { t: 1, v: 360 }] };
    const fade = { property: "opacity" as const, keyframes: [{ t: 0, v: 1 }, { t: 1, v: 0 }] };
    expect(seamlessTrack(turn, "forever")).toBe(turn);
    expect(seamlessTrack(vinyl, "once")).toBe(vinyl);
    expect(seamlessTrack(fade, "forever")).toBe(fade);
  });
});

describe("loopJumps", () => {
  it("is true when the last value differs from the first, rotation counted in whole turns", () => {
    expect(loopJumps({ property: "opacity", keyframes: [{ t: 0, v: 1 }, { t: 1, v: 0 }] })).toBe(true);
    expect(loopJumps({ property: "rotation", keyframes: [{ t: 0, v: 0 }, { t: 1, v: 360 }] })).toBe(false);
    expect(loopJumps({ property: "opacity", keyframes: [{ t: 0, v: 1 }, { t: 0.5, v: 0 }, { t: 1, v: 1 }] })).toBe(false);
  });
});

it("the animation-loop-rotation vector upgrades to a forever load whose last step turns forward", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { extractOIM } = await import("../binary.js");
  const { upgrade } = await import("./upgrade.js");
  const { animationCycle } = await import("./animation-cycle.js");
  const file = join(__dirname, "..", "..", "..", "spec", "vectors", "animation-loop-rotation.oim.png");
  const { metadata } = await extractOIM(new Blob([readFileSync(file)]));
  const spinner = upgrade(metadata).document.layers.find((l) => l.id === "spinner");
  const anim = spinner?.animations?.[0];
  expect(anim && animationCycle(anim)).toEqual({ trigger: "load", repeat: "forever" });
  const track = seamlessTrack(anim!.tracks![0], "forever");
  expect(track.keyframes.map((k) => k.v)).toEqual([0, 90, 180, 270, 360]);
});
