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
  it("going back to a state that leaves a property out returns it to the layer's own value", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const s = readStates({ extensions: { "oim:states": { initial: "idle", list: {
      idle: { on: { press: "pressed" } }, pressed: { layers: { knob: { opacity: 0.5, y: 20 } }, on: { press: "idle" } } } } } })!;
    bindStates(s, h);
    knob.click();
    knob.click();
    expect(calls[1].frames[1]).toMatchObject({ opacity: "1", translate: "0px 0px" });
  });

  it("a click on a moved child inside a moved group presses once", () => {
    stubAnimate();
    const group = document.createElement("div");
    const child = document.createElement("div");
    group.appendChild(child);
    document.body.appendChild(group);
    const s = readStates({ extensions: { "oim:states": { initial: "idle", list: {
      idle: { layers: { g: { x: 0 }, c: { x: 0 } }, on: { press: "pressed" } },
      pressed: { layers: { g: { x: 10 }, c: { x: 5 } }, on: { press: "idle" } } } } } })!;
    const run = bindStates(s, { elementOf: (id) => (id === "g" ? group : id === "c" ? child : null), len: (px) => `${px}px`, kindOf: () => "shape", still: false });
    child.click();
    expect(run.current()).toBe("pressed");
  });

  it("a running animation that cannot commit (hidden layer) does not stop the change", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const run = bindStates(states, h);
    knob.click();
    calls[0].anim.commitStyles.mockImplementation(() => { throw new DOMException("not rendered", "InvalidStateError"); });
    expect(() => knob.click()).not.toThrow();
    expect(run.current()).toBe("idle");
    expect(calls).toHaveLength(2);
  });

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

  describe("a state that leaves by itself", () => {
    const timed = readStates({ extensions: { "oim:states": { initial: "idle", list: {
      idle: { on: { press: "saved" } }, saved: { layers: { knob: { x: 5 } }, on: { press: "idle" }, after: { to: "idle", seconds: 4 } } } } } })!;
    const start = (still = false) => {
      vi.useFakeTimers();
      stubAnimate();
      const { knob, host: h } = host(still);
      return { knob, run: bindStates(timed, h) };
    };
    afterEach(() => { vi.useRealTimers(); });

    it("goes back after its seconds, and stays there", () => {
      const { knob, run } = start();
      knob.click();
      vi.advanceTimersByTime(3999);
      expect(run.current()).toBe("saved");
      vi.advanceTimersByTime(1);
      expect(run.current()).toBe("idle");
      expect(vi.getTimerCount()).toBe(0);
    });

    it("with reduced motion it still goes back, with no tween", () => {
      const { knob, run } = start(true);
      knob.click();
      vi.advanceTimersByTime(4000);
      expect(run.current()).toBe("idle");
      expect(calls).toHaveLength(0);
    });

    it("an event that changes the state cancels the wait", () => {
      const { knob, run } = start();
      knob.click();
      vi.advanceTimersByTime(3000);
      knob.click();
      knob.click();
      vi.advanceTimersByTime(3000);
      expect(run.current()).toBe("saved");
    });

    it("the clock stops while paused and goes on from there", () => {
      const { knob, run } = start();
      knob.click();
      vi.advanceTimersByTime(3000);
      run.pause();
      vi.advanceTimersByTime(60000);
      expect(run.current()).toBe("saved");
      run.play();
      vi.advanceTimersByTime(999);
      expect(run.current()).toBe("saved");
      vi.advanceTimersByTime(1);
      expect(run.current()).toBe("idle");
    });

    it("entered while paused, it waits for play to start counting", () => {
      const { knob, run } = start();
      run.pause();
      knob.click();
      vi.advanceTimersByTime(60000);
      expect(run.current()).toBe("saved");
      run.play();
      vi.advanceTimersByTime(4000);
      expect(run.current()).toBe("idle");
    });

    it("destroy stops the wait", () => {
      const { knob, run } = start();
      knob.click();
      run.destroy();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it("a finger does not hover: the tap that enters and leaves changes nothing, a mouse does", () => {
    stubAnimate();
    const { knob, host: h } = host();
    const s = readStates({ extensions: { "oim:states": { initial: "idle", list: {
      idle: { on: { "hover@knob": "over" } }, over: { layers: { knob: { x: 5 } }, on: { "leave@knob": "idle" } } } } } })!;
    const run = bindStates(s, h);
    const send = (type: string, pointerType: string) => knob.dispatchEvent(Object.assign(new Event(type), { pointerType }));
    send("pointerenter", "touch");
    expect(run.current()).toBe("idle");
    send("pointerenter", "mouse");
    expect(run.current()).toBe("over");
    send("pointerleave", "touch");
    expect(run.current()).toBe("over");
    send("pointerleave", "mouse");
    expect(run.current()).toBe("idle");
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

describe("bindStates fill on a figure", () => {
  it("a circle drawn as SVG takes the state's colour on its shape, not on its box", () => {
    stubAnimate();
    const knob = document.createElement("div");
    knob.innerHTML = '<svg data-oim-figure=""><path data-oim-fill="" fill="#a3e635"/></svg>';
    document.body.appendChild(knob);
    const path = knob.querySelector("path")!;
    const s = readStates({ extensions: { "oim:states": { initial: "off", list: {
      off: { on: { press: "on" } }, on: { layers: { knob: { fill: "#f97316" } }, on: { press: "off" } } } } } })!;
    bindStates(s, { elementOf: (id) => (id === "knob" ? knob : null), len: (px) => `${px}px`, kindOf: () => "shape", still: true });
    knob.click();
    expect(path.style.fill).toBe("#f97316");
    expect(knob.style.backgroundColor).toBe("");
    knob.click();
    expect(path.style.fill).toBe("#a3e635");
  });
});
