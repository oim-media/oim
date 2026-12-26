/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// How each trigger plays once or forever (repeat, contract 1.47.0).
import type { Layer, OimDocument } from "@oim-media/core/v2";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "./index.js";

const shape = (o: Partial<Layer> = {}): Layer =>
  ({ id: "a", type: "shape", box: { x: 100, y: 100, width: 500, height: 100 }, geometry: { kind: "rect" }, ...o }) as Layer;
const doc = (layers: Layer[]): OimDocument => ({ oim: "2.0.0", canvas: { width: 1000, height: 500 }, languages: ["es"], layers }) as OimDocument;
const spin = { property: "rotation" as const, keyframes: [{ t: 0, v: 0 }, { t: 1, v: 360 }] };

type Run = { play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>; reverse: ReturnType<typeof vi.fn>; finish: ReturnType<typeof vi.fn>; currentTime: number | null; playbackRate: number };
type Call = { id: string; timing: KeyframeAnimationOptions; run: Run };
const calls: Call[] = [];
const realAnimate = Element.prototype.animate;
const stub = () => {
  Element.prototype.animate = function (this: Element, _frames: Keyframe[], timing: KeyframeAnimationOptions) {
    const run: Run = { play: vi.fn(), pause: vi.fn(), cancel: vi.fn(), reverse: vi.fn(), finish: vi.fn(), currentTime: 0, playbackRate: 1 };
    (run as unknown as { finished: Promise<void> }).finished = Promise.resolve();
    calls.push({ id: (this as HTMLElement).dataset?.oimId ?? "", timing, run });
    return run as unknown as Animation;
  } as typeof Element.prototype.animate;
};
afterEach(() => { Element.prototype.animate = realAnimate; calls.length = 0; });
const press = (scene: ReturnType<typeof mount>, id = "btn") => scene.elementOf(id)!.dispatchEvent(new Event("pointerdown"));

describe("load", () => {
  it("load + forever loops like the older loop", () => {
    stub();
    mount(document.createElement("div"), doc([shape({ id: "s", animations: [{ on: "load", repeat: "forever", tracks: [spin], duration: 1000 }] } as Partial<Layer>)]));
    expect(calls.find((c) => c.id === "s")?.timing.iterations).toBe(Infinity);
  });
  it("a loop that waits behind an entrance leaves the layer to it: holding its first frame hid the slide", () => {
    const slide = { property: "y" as const, keyframes: [{ t: 0, v: 35 }, { t: 1, v: 0 }] };
    const float = { property: "y" as const, keyframes: [{ t: 0, v: 0 }, { t: 0.5, v: 8 }, { t: 1, v: 0 }] };
    const enter = { on: "load" as const, repeat: "once" as const, tracks: [slide], duration: 1000 };
    const loop = { on: "load" as const, repeat: "forever" as const, tracks: [float], duration: 2500, delay: 1000 };
    stub();
    const fills = (animations: unknown[]) => {
      calls.length = 0;
      mount(document.createElement("div"), doc([shape({ id: "s", animations } as Partial<Layer>)]));
      return calls.map((c) => c.timing.fill);
    };
    expect(fills([enter, loop])).toEqual(["both", "forwards"]);
    // Alone, or two entrances one after the other: the first frame is where the layer starts.
    expect(fills([loop])).toEqual(["both"]);
    expect(fills([enter, { ...enter, delay: 1000 }])).toEqual(["both", "both"]);
  });
});

describe("press with repeat once", () => {
  const layers = () => doc([shape({ id: "btn", animations: [{ on: "press", repeat: "once", tracks: [spin], duration: 1000 }] } as Partial<Layer>)]);
  it("the first press plays and holds the end; the next plays back", () => {
    stub();
    const scene = mount(document.createElement("div"), layers());
    press(scene);
    expect(calls).toHaveLength(1);
    expect(calls[0].timing).toMatchObject({ fill: "both", iterations: 1 });
    press(scene);
    expect(calls).toHaveLength(1);
    expect(calls[0].run.reverse).toHaveBeenCalledTimes(1);
    expect(calls[0].run.cancel).not.toHaveBeenCalled();
    press(scene);
    expect(calls[0].run.reverse).toHaveBeenCalledTimes(2);
  });
});

describe("press with repeat forever", () => {
  const layers = () => doc([shape({ id: "btn", animations: [{ on: "press", repeat: "forever", tracks: [spin], duration: 1000 }] } as Partial<Layer>)]);
  it("the first press starts a loop; the next stops it and eases back to rest; a third starts again", () => {
    stub();
    const scene = mount(document.createElement("div"), layers());
    press(scene);
    expect(calls[0].timing.iterations).toBe(Infinity);
    calls[0].run.currentTime = 2600; // 600 ms into its third turn
    press(scene);
    expect(calls[0].run.cancel).toHaveBeenCalled();
    const rest = calls[1];
    expect(rest.timing).toMatchObject({ iterations: 1, fill: "none" });
    expect(rest.run.currentTime).toBe(600);
    expect(rest.run.playbackRate).toBeCloseTo(-2); // 600 ms of path in 300 ms
    press(scene);
    expect(calls[2].timing.iterations).toBe(Infinity);
  });
});

describe("a press without repeat", () => {
  it("plays as before: from the start on every press, leaving no end state", () => {
    stub();
    const scene = mount(document.createElement("div"), doc([shape({ id: "btn", animations: [{ on: "press", tracks: [spin], duration: 300 }] } as Partial<Layer>)]));
    press(scene);
    press(scene);
    expect(calls).toHaveLength(2);
    expect(calls[0].timing).toMatchObject({ fill: "none" });
    expect(calls[0].run.cancel).toHaveBeenCalled();
  });
});

describe("hover with repeat forever", () => {
  it("loops while hovered and eases back to rest on leave", () => {
    stub();
    const scene = mount(document.createElement("div"), doc([shape({ id: "h", animations: [{ on: "hover", repeat: "forever", tracks: [spin], duration: 1000 }] } as Partial<Layer>)]));
    const el = scene.elementOf("h")!;
    el.dispatchEvent(new Event("pointerenter"));
    expect(calls[0].timing.iterations).toBe(Infinity);
    calls[0].run.currentTime = 100;
    el.dispatchEvent(new Event("pointerleave"));
    expect(calls[0].run.cancel).toHaveBeenCalled();
    expect(calls[1].run.currentTime).toBe(100);
    expect(calls[1].run.playbackRate).toBeCloseTo(-1 / 3);
  });
});

describe("a play action with repeat", () => {
  it("toggles the target like a press", () => {
    stub();
    const scene = mount(document.createElement("div"), doc([
      shape({ id: "icon", animations: [{ on: "action", repeat: "once", tracks: [spin], duration: 600 }] } as Partial<Layer>),
      shape({ id: "btn", interactions: [{ on: "press", actions: [{ type: "play", target: "icon" }] }] } as Partial<Layer>),
    ]));
    scene.elementOf("btn")!.click();
    expect(calls.filter((c) => c.id === "icon")).toHaveLength(1);
    scene.elementOf("btn")!.click();
    expect(calls.filter((c) => c.id === "icon")).toHaveLength(1);
    expect(calls.find((c) => c.id === "icon")!.run.reverse).toHaveBeenCalledTimes(1);
  });
});
