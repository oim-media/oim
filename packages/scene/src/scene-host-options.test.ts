/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Layer, OimDocument } from "@oim-media/core/v2";
import { afterEach, describe, expect, it, vi } from "vitest";

const registered = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./blocks/fonts.js", async (real) => ({
  ...(await real<typeof import("./blocks/fonts.js")>()),
  registerEmbeddedFonts: async () => { registered.calls++; },
}));
import { mount } from "./index.js";
import { getStylesText } from "./runtime/styles.js";

const shape = (o: Partial<Layer>): Layer => ({ type: "shape", box: { x: 0, y: 0, width: 100, height: 100 }, geometry: { kind: "rect" }, ...o } as Layer);
const doc = (layers: Layer[], extra: object = {}): OimDocument =>
  ({ oim: "2.0.0-draft.1", canvas: { width: 1000, height: 500 }, languages: ["es", "en"], layers, ...extra }) as OimDocument;
const showOnPress = () => doc([
  shape({ id: "panel", visible: false }),
  shape({ id: "btn", interactions: [{ on: "press", actions: [{ type: "show", target: "panel" }] }] } as Partial<Layer>),
]);

describe("what the host decides", () => {
  const realAnimate = HTMLElement.prototype.animate;
  afterEach(() => { HTMLElement.prototype.animate = realAnimate; registered.calls = 0; });

  it("disableActions: a press changes nothing and the host hears nothing", () => {
    const onAction = vi.fn(() => true);
    const scene = mount(document.createElement("div"), showOnPress(), { disableActions: true, onAction });
    scene.elementOf("btn")!.click();
    expect(scene.elementOf("panel")!.style.display).toBe("none");
    expect(onAction).not.toHaveBeenCalled();
    expect(scene.elementOf("btn")!.style.cursor).toBe("");
    expect(scene.elementOf("btn")!.style.minWidth).toBe("");
  });

  it("an action whose target does not exist warns once, not on every press", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const scene = mount(document.createElement("div"), doc([
      shape({ id: "btn", interactions: [{ on: "press", actions: [{ type: "show", target: "ghost" }] }] } as Partial<Layer>),
    ]));
    scene.elementOf("btn")!.click();
    scene.elementOf("btn")!.click();
    expect(warn.mock.calls.filter((c) => String(c[0]).includes("ghost"))).toHaveLength(1);
    warn.mockRestore();
  });

  it("the host hears each action and can veto it", () => {
    const onAction = vi.fn(() => false);
    const scene = mount(document.createElement("div"), showOnPress(), { onAction });
    scene.elementOf("btn")!.click();
    expect(onAction).toHaveBeenCalledWith({ source: "btn", trigger: "press", actions: [{ type: "show", target: "panel" }] });
    expect(scene.elementOf("panel")!.style.display).toBe("none");
    onAction.mockReturnValue(true);
    scene.elementOf("btn")!.click();
    expect(scene.elementOf("panel")!.style.display).toBe("");
  });

  it("setMode switches the language in place", () => {
    const text = { id: "t", type: "text", box: { x: 0, y: 0 }, text: { content: { es: "Hola", en: "Hello" } } } as Layer;
    const scene = mount(document.createElement("div"), doc([text]), { language: "es" });
    const node = scene.elementOf("t");
    scene.setMode({ language: "en" });
    expect(scene.elementOf("t")).toBe(node);
    expect(node!.textContent).toBe("Hello");
  });

  it("disableAnimations: born still, and play does not start it", () => {
    const runs: { play: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }[] = [];
    HTMLElement.prototype.animate = function () {
      const run = { play: vi.fn(), pause: vi.fn(), cancel: vi.fn(), finish: vi.fn() };
      runs.push(run);
      return run as unknown as Animation;
    } as typeof HTMLElement.prototype.animate;
    const loop = shape({ id: "a", animations: [{ on: "loop", tracks: [{ property: "opacity", keyframes: [{ t: 0, v: 0 }, { t: 1, v: 1 }] }], duration: 500, iterations: Infinity }] } as unknown as Partial<Layer>);
    const scene = mount(document.createElement("div"), doc([loop]), { disableAnimations: true });
    const root = scene.elementOf("a")!.parentElement!;
    root.getAnimations = () => runs as unknown as Animation[];
    scene.play();
    expect(runs.length).toBeGreaterThan(0);
    expect(runs[0].pause).toHaveBeenCalled();
    expect(runs[0].play).not.toHaveBeenCalled();
  });

  it("disableAnimations: a loop that fades in rests where it is seen, not at its invisible first frame", () => {
    const runs: { currentTime: number | null; pause: ReturnType<typeof vi.fn> }[] = [];
    HTMLElement.prototype.animate = function () {
      const run = { currentTime: null, play: vi.fn(), pause: vi.fn(), cancel: vi.fn(), finish: vi.fn() };
      runs.push(run);
      return run as unknown as Animation;
    } as typeof HTMLElement.prototype.animate;
    const keyframes = [{ t: 0, v: 0 }, { t: 0.25, v: 1 }, { t: 0.75, v: 1 }, { t: 1, v: 0 }];
    const loop = shape({ id: "a", animations: [{ on: "loop", tracks: [{ property: "opacity", keyframes }], duration: 8000, iterations: Infinity }] } as unknown as Partial<Layer>);
    mount(document.createElement("div"), doc([loop]), { disableAnimations: true });
    expect(runs[0].currentTime).toBe(2000);
    // An elastic entrance passes 1 before it settles there: it rests settled.
    runs.length = 0;
    const elastic = [{ t: 0, v: 0 }, { t: 0.1, v: 1.3 }, { t: 0.2, v: 0.9 }, { t: 0.5, v: 1 }];
    mount(document.createElement("div"), doc([{ ...loop, animations: [{ on: "loop", tracks: [{ property: "opacity", keyframes: elastic }], duration: 8000 }] } as unknown as Layer]), { disableAnimations: true });
    expect(runs[0].currentTime).toBe(4000);
    // Paused only to wait for the viewport, the same loop still starts from its beginning.
    runs.length = 0;
    mount(document.createElement("div"), doc([loop]), { paused: true });
    expect(runs[0].currentTime).toBeNull();
  });

  it("disableAnimations: CSS animations never start, and a text keeps its words and marks", () => {
    const pattern = shape({ id: "p", fills: [{ kind: "pattern", pattern: { figures: ["●"], motion: { direction: "left", period: 10 } } }] } as unknown as Partial<Layer>);
    const text = (preset: string) => ({
      id: preset, type: "text", box: { x: 0, y: 0 }, animations: [{ on: "load", preset, target: "chars" }],
      text: { content: { en: "All {m}good{/m}" }, marks: { m: { color: "#ff0000" } } },
    }) as unknown as Layer;
    const layers = [pattern, text("wave-chars"), text("typewriter"), text("fade-chars")];
    const container = document.body.appendChild(document.createElement("div"));
    const still = mount(container, doc(layers), { disableAnimations: true });
    // The test page computes no animations: the rule that turns them off is what can be seen here.
    expect(getStylesText()).toContain(".oim-still * { animation: none !important; }");
    expect(still.elementOf("p")!.closest(".oim-still")).not.toBeNull();
    for (const { id } of layers.slice(1)) {
      expect(still.elementOf(id)!.textContent).toBe("All good");
      expect(still.elementOf(id)!.querySelector<HTMLElement>("span")!.style.color).toBe("#ff0000");
    }
    still.destroy();

    // Paused only for now, the same work has them.
    const paused = mount(container, doc(layers), { paused: true });
    expect(paused.elementOf("p")!.closest(".oim-still")).toBeNull();
    expect(paused.elementOf("wave-chars")!.querySelectorAll("span").length).toBeGreaterThan(4);
    container.remove();
  });

  it("registerFonts: false leaves the fonts to the host", () => {
    const fonts = [{ family: "Inter", name: "oim-f-Inter", weight: 400, style: "normal", format: "woff", data: "d09GRgABAAAA" }];
    mount(document.createElement("div"), doc([], { fonts }), { registerFonts: false });
    expect(registered.calls).toBe(0);
    mount(document.createElement("div"), doc([], { fonts }));
    expect(registered.calls).toBe(1);
  });
});
