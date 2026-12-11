/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { mount } from "../index.js";

const radial = { kind: "gradient", gradient: { type: "radial", stops: [{ at: 0, color: "#FDBA74" }, { at: 1, color: "#B91C1C" }] } };
const icon = { kind: "paths", viewBox: [0, 0, 24, 24], paths: [{ d: "M2 2L22 2L12 22Z", fill: "currentColor" }] };

function paint(layer: object) {
  const host = document.createElement("div");
  mount(host, { oim: "2.0.0-draft.1", canvas: { width: 400, height: 200 }, languages: ["es"], layers: [{ id: "s", type: "shape", box: { x: 0, y: 0, width: 100, height: 100 }, ...layer }] } as never);
  return host.querySelector<HTMLElement>('[data-oim-id="s"]')!;
}
const mask = (el: HTMLElement) => el.style.getPropertyValue("mask-image") || el.style.getPropertyValue("-webkit-mask-image");

describe("a gradient, pattern or generative fill on a figure is cut to the figure", () => {
  it("a preset with a radial gradient keeps the gradient, masked by its silhouette", () => {
    const el = paint({ geometry: { kind: "preset", name: "cloud" }, fills: [radial] });
    expect(el.style.backgroundImage).toContain("radial-gradient");
    expect(mask(el)).toContain("data:image/svg+xml");
  });

  it("a blurred figure is cut in a child, so the blur on the layer softens the cut past its box", () => {
    const el = paint({ geometry: { kind: "ellipse" }, fills: [radial], effects: [{ kind: "blur", radius: 20 }] });
    expect(el.style.filter).toBe("blur(5cqw)");
    expect(mask(el)).toBe("");
    expect(el.style.backgroundClip).toBe("text");
    const fill = el.querySelector<HTMLElement>(":scope > [data-oim-figure-fill]")!;
    expect(fill.style.backgroundImage).toBe("inherit");
    expect(mask(fill)).toContain("data:image/svg+xml");
  });

  it("without the blur the layer is cut again by its own mask", () => {
    const host = document.createElement("div");
    const doc = (fx: object[]) => ({ oim: "2.0.0-draft.1", canvas: { width: 400, height: 200 }, languages: ["es"], layers: [{ id: "s", type: "shape", box: { x: 0, y: 0, width: 100, height: 100 }, geometry: { kind: "ellipse" }, fills: [radial], effects: fx }] });
    const scene = mount(host, doc([{ kind: "blur", radius: 20 }]) as never);
    scene.update("s", { effects: [] });
    const el = host.querySelector<HTMLElement>('[data-oim-id="s"]')!;
    expect(el.querySelector("[data-oim-figure-fill]")).toBeNull();
    expect(el.style.backgroundClip).toBe("");
    expect(mask(el)).toContain("data:image/svg+xml");
  });

  it("an icon with a gradient keeps the gradient, masked by its paths", () => {
    const el = paint({ geometry: icon, fills: [radial] });
    expect(el.style.backgroundImage).toContain("radial-gradient");
    expect(decodeURIComponent(mask(el))).toContain("M2 2L22 2L12 22Z");
  });

  it("a flat colour needs no mask: the figure itself is filled", () => {
    const el = paint({ geometry: { kind: "preset", name: "cloud" }, fills: [{ kind: "color", value: "#FDBA74" }] });
    expect(mask(el)).toBe("");
    expect(el.querySelector("svg path")!.getAttribute("fill")).toBe("#FDBA74");
  });

  it("a window mask is not cut: its fill is the frame around the outline", () => {
    const el = paint({ geometry: { kind: "preset", name: "cloud" }, fills: [radial], mask: {} });
    expect(mask(el)).toBe("");
  });
});

// The mask also cuts the layer's own filter: a drop-shadow outside the silhouette vanished
// (landing card «Animación», the rocket). The shadow goes on a wrapper outside the mask.
describe("a masked figure keeps its shadow", () => {
  const shadow = { kind: "shadow", x: 0, y: 8, blur: 1, color: "#52525B" };

  it("the shadow is drawn by a wrapper outside the mask, and an interactive layer keeps its pointer", () => {
    const el = paint({ geometry: icon, fills: [radial], effects: [shadow], interactions: [{ on: "press", actions: [{ type: "play", target: "s" }] }] });
    const wrap = el.parentElement!;
    expect(wrap.hasAttribute("data-oim-shadow-lift")).toBe(true);
    expect(wrap.style.filter).toContain("drop-shadow");
    expect(el.style.filter).toBe("");
    expect(el.style.pointerEvents).toBe("auto");
  });

  it("an unmasked figure keeps its shadow on itself, with no wrapper", () => {
    const el = paint({ geometry: icon, fills: [{ kind: "color", value: "#FDBA74" }], effects: [shadow] });
    expect(el.style.filter).toContain("drop-shadow");
    expect(el.parentElement!.hasAttribute("data-oim-shadow-lift")).toBe(false);
  });

  it("a masked figure without a shadow gets no wrapper", () => {
    const el = paint({ geometry: icon, fills: [radial] });
    expect(el.parentElement!.hasAttribute("data-oim-shadow-lift")).toBe(false);
  });
});
