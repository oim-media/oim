/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { readStates } from "../../../core/src/v2/states.js";
import { bindStates } from "./states.js";

const states = readStates({
  extensions: {
    "oim:states": {
      initial: "idle",
      transition: { duration: 0.3, easing: "ease-out" },
      list: {
        idle: { layers: { knob: { x: 0 }, ghost: { opacity: 1 } }, on: { press: "pressed" } },
        pressed: { layers: { knob: { x: 300, opacity: 0.5 } }, on: { press: "idle", open: "idle" } },
      },
    },
  },
})!;

type Call = { el: HTMLElement; frames: Keyframe[]; opts: KeyframeAnimationOptions; anim: { cancel: ReturnType<typeof vi.fn>; commitStyles: ReturnType<typeof vi.fn> } };
let calls: Call[] = [];
function stubAnimate() {
  calls = [];
  vi.spyOn(Element.prototype, "animate").mockImplementation(function (this: HTMLElement, frames, opts) {
    const anim = { cancel: vi.fn(), commitStyles: vi.fn(), finished: new Promise<void>(() => {}) };
    calls.push({ el: this, frames: frames as Keyframe[], opts: opts as KeyframeAnimationOptions, anim });
    return anim as unknown as Animation;
  });
}

function host(still = false) {
  const knob = document.createElement("div");
  document.body.appendChild(knob);
  return { knob, host: { elementOf: (id: string) => (id === "knob" ? knob : null), len: (px: number) => `${px}px`, kindOf: () => "shape", still } };
}

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ""; });

describe("bindStates", () => {
  it("shows the initial state at once, with no tween, and skips a missing layer", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const run = bindStates(states, h);
    expect(calls).toHaveLength(0);
    expect(knob.style.translate).toBe("0px 0px");
    expect(run.current()).toBe("idle");
  });

  it("a press tweens to the next state once and holds it", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const run = bindStates(states, h);
    knob.click();
    expect(run.current()).toBe("pressed");
    expect(calls).toHaveLength(1);
    expect(calls[0].frames[1]).toMatchObject({ translate: "300px 0px", opacity: "0.5" });
    expect(calls[0].opts).toMatchObject({ duration: 300, easing: "ease-out", fill: "forwards" });
  });

  it("an event mid-transition commits where it is and goes on from there", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const run = bindStates(states, h);
    knob.click();
    knob.click();
    expect(run.current()).toBe("idle");
    expect(calls[0].anim.commitStyles).toHaveBeenCalled();
    expect(calls[0].anim.cancel).toHaveBeenCalled();
    expect(calls).toHaveLength(2);
  });

  it("a named event fires through fire()", () => {
    stubAnimate();
    const { host: h } = host();
    const run = bindStates(states, h);
    run.fire("press");
    run.fire("open");
    expect(run.current()).toBe("idle");
  });

  it("still (reduced motion) jumps with no tween", () => {
    stubAnimate();
    const { knob, host: h } = host(true);
    bindStates(states, h);
    knob.click();
    expect(calls).toHaveLength(0);
    expect(knob.style.translate).toBe("300px 0px");
  });

  it("a pressable layer is a keyboard button", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const run = bindStates(states, h);
    expect(knob.getAttribute("role")).toBe("button");
    knob.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(run.current()).toBe("pressed");
  });

  it("destroy removes the listeners and cancels what runs", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const run = bindStates(states, h);
    knob.click();
    run.destroy();
    expect(calls[0].anim.cancel).toHaveBeenCalled();
    knob.click();
    expect(run.current()).toBe("pressed");
  });
});
