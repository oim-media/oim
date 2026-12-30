/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { geometryOutline, type Layer, type PaintColors } from "@oim-media/core/v2";
import { describe, expect, it } from "vitest";
import { applyGeometry } from "./geometry.js";

const colors: PaintColors = { css: (v) => (typeof v === "string" ? v : undefined), literal: (v) => (typeof v === "string" ? v : undefined) };
const shape = (geometry: Layer["geometry"], extra: Partial<Layer> = {}) => ({ geometry, fills: [{ kind: "color", value: "#00ff00" }], ...extra }) as Layer;

describe("applyGeometry", () => {
  it("a rectangle is the box itself: nothing is drawn over it", () => {
    const el = document.createElement("div");
    expect(applyGeometry(el, shape({ kind: "rect" }), { colors }).silhouette).toBeNull();
    expect(el.querySelector("svg")).toBeNull();
  });

  it("a preset is drawn as the figure its outline gives, filled with the colour of its first colour fill", () => {
    const el = document.createElement("div");
    expect(applyGeometry(el, shape({ kind: "preset", name: "star" }), { colors }).silhouette).not.toBeNull();
    const svg = el.querySelector("svg")!;
    const figure = svg.firstElementChild!;
    const expected = geometryOutline({ kind: "preset", name: "star" } as Layer["geometry"]).silhouette!;
    expect(svg.getAttribute("viewBox")).toBe(expected.viewBox);
    expect(figure.getAttribute(expected.points ? "points" : "d")).toBe(expected.points ?? expected.d);
    expect(figure.getAttribute("fill")).toBe("#00ff00");
    expect(figure.hasAttribute("data-oim-fill")).toBe(true);
  });

  it("a preset is drawn in the pixels of the layer's box, not stretched to it", () => {
    const el = document.createElement("div");
    applyGeometry(el, shape({ kind: "preset", name: "arch" }, { box: { x: 0, y: 0, width: 320, height: 480 } }), { colors });
    const svg = el.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 320 480");
    expect(svg.firstElementChild!.getAttribute("d")).toContain("L0 160");
  });

  it("the stroke's cap, join and dash are drawn; absent, ends and corners stay round", () => {
    const box = { x: 0, y: 0, width: 200, height: 100 };
    const geometry = { kind: "paths", viewBox: [0, 0, 400, 200], paths: [{ d: "M0 0L400 200" }] } as Layer["geometry"];
    const el = document.createElement("div");
    applyGeometry(el, shape(geometry, { box, strokes: [{ paint: { kind: "color", value: "#000" }, width: 2, style: "dashed", cap: "butt", join: "miter", dash: [10, 4] }] } as Partial<Layer>), { colors });
    const path = el.querySelector("svg path")!;
    expect(path.getAttribute("stroke-linecap")).toBe("butt");
    expect(path.getAttribute("stroke-linejoin")).toBe("miter");
    // In the figure's units: the viewBox is twice the box, so is the dash.
    expect(path.getAttribute("stroke-dasharray")).toBe("20,8");
    const plain = document.createElement("div");
    applyGeometry(plain, shape(geometry, { box, strokes: [{ paint: { kind: "color", value: "#000" }, width: 2 }] } as Partial<Layer>), { colors });
    expect(plain.querySelector("svg path")!.getAttribute("stroke-linecap")).toBe("round");
    expect(plain.querySelector("svg path")!.getAttribute("stroke-linejoin")).toBe("round");
  });

  it("a stroked preset is drawn half its stroke inside the box, so the stroke is not cut at the edge", () => {
    const el = document.createElement("div");
    const box = { x: 0, y: 0, width: 128, height: 126 };
    applyGeometry(el, shape({ kind: "preset", name: "burst" }, { box, strokes: [{ paint: { kind: "color", value: "#fdba74" }, width: 10 }] } as Partial<Layer>), { colors });
    const d = el.querySelector("svg")!.firstElementChild!.getAttribute("d")!;
    expect(d).toBe(geometryOutline({ kind: "preset", name: "burst" } as Layer["geometry"], box, 5).silhouette!.d);
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(4.5);
  });

  it("a star or polygon with its own kind is a box until the core has its outline", () => {
    const el = document.createElement("div");
    expect(applyGeometry(el, shape({ kind: "star", points: 5 } as Layer["geometry"]), { colors }).silhouette).toBeNull();
    expect(el.querySelector("svg")).toBeNull();
  });

  it("applying again replaces the figure", () => {
    const el = document.createElement("div");
    applyGeometry(el, shape({ kind: "preset", name: "star" }), { colors });
    applyGeometry(el, shape({ kind: "preset", name: "star" }), { colors });
    expect(el.querySelectorAll("svg")).toHaveLength(1);
  });

  it("a picture on a figure is clipped to the figure's silhouette, in the box's own units", () => {
    const el = document.createElement("div");
    const img = el.appendChild(document.createElement("img"));
    img.dataset.oimFill = "";
    applyGeometry(el, shape({ kind: "preset", name: "star" }, { fills: [{ kind: "image", src: "data:image/png;base64,AA==" }] }), { colors });
    const box = img.parentElement!;
    expect(box).not.toBe(el);
    const id = /url\(#(.+)\)/.exec(box.style.clipPath)![1];
    const clip = el.querySelector(`clipPath#${id}`)!;
    expect(clip.getAttribute("clipPathUnits")).toBe("objectBoundingBox");
    const expected = geometryOutline({ kind: "preset", name: "star" } as Layer["geometry"]).silhouette!;
    expect(clip.firstElementChild!.getAttribute("d")).toBe(expected.d ?? "M " + expected.points!.split(" ").join(" L ") + " Z");
  });
  describe("a drawing (several paths, or paths that carry their own colour)", () => {
    const icon = {
      kind: "paths", viewBox: [0, 0, 24, 24],
      paths: [{ d: "M16 18a2 2 0 0 1 2 2", stroke: "#090a0d", strokeWidth: 2.2, cap: "round", join: "round" }],
    } as Layer["geometry"];
    // What upgrade writes next to the per-path stroke: a layer stroke of width 0.
    const layer = shape(icon, { fills: undefined, strokes: [{ paint: { kind: "color", value: "#090a0d" }, width: 0 }] as Layer["strokes"] });

    it("paints each path with its own stroke; the layer's zero-width stroke does not hide it", () => {
      const el = document.createElement("div");
      applyGeometry(el, layer, { colors });
      const svg = el.querySelector("svg[data-oim-figure]")!;
      expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
      const path = svg.querySelector("path")!;
      expect(path.getAttribute("d")).toBe("M16 18a2 2 0 0 1 2 2");
      expect(path.style.getPropertyValue("stroke")).toBe("#090a0d");
      expect(path.getAttribute("stroke-width")).toBe("2.2");
    });

    it("applying again replaces the drawing", () => {
      const el = document.createElement("div");
      applyGeometry(el, layer, { colors });
      applyGeometry(el, layer, { colors });
      expect(el.querySelectorAll("svg")).toHaveLength(1);
    });
  });
});

describe("a dash per path", () => {
  const drawing = (dashes: ([number, number] | undefined)[], trim?: { end: number }) => ({
    kind: "paths", viewBox: [0, 0, 100, 60],
    paths: dashes.map((dash, i) => ({ d: `M10 ${10 + i * 20}H90`, stroke: "#0f172a", strokeWidth: 2, ...(dash ? { dash } : {}) })),
    ...(trim ? { trim } : {}),
  }) as Layer["geometry"];
  const drawn = (g: Layer["geometry"]) => {
    const el = document.createElement("div");
    applyGeometry(el, shape(g), { colors });
    return el;
  };

  it("each path draws its own dash, and a path without one is solid", () => {
    const paths = [...drawn(drawing([[6, 4], [2, 2], undefined])).querySelectorAll("svg > path")];
    expect(paths.map((p) => p.getAttribute("stroke-dasharray"))).toEqual(["6 4", "2 2", null]);
  });

  it("a 0 0 dash draws solid", () => {
    expect(drawn(drawing([[0, 0]])).querySelector("svg > path")!.hasAttribute("stroke-dasharray")).toBe(false);
  });

  it("a trim keeps the path's dash and cuts it with a mask", () => {
    const el = drawn(drawing([[6, 4]], { end: 0.5 }));
    const path = el.querySelector("svg > path")!;
    expect(path.getAttribute("stroke-dasharray")).toBe("6 4");
    expect(el.querySelector("mask path")?.getAttribute("pathLength")).toBe("1");
  });
});

describe("a gradient stroke", () => {
  const gradient = { type: "linear", angle: 90, stops: [{ color: "#ff0000", at: 0 }, { color: "#0000ff", at: 1 }] };
  const stroke = (o: object = {}) => ({ paint: { kind: "gradient", gradient }, width: 8, ...o });
  const drawn = (geometry: Layer["geometry"], extra: object = {}) => {
    const el = document.createElement("div");
    const layer = shape(geometry, { box: { x: 0, y: 0, width: 200, height: 100 }, strokes: [stroke()], ...extra } as Partial<Layer>);
    const outline = applyGeometry(el, layer, { colors });
    return { el, outline, layer, path: el.querySelector("svg[data-oim-figure] > path"), stops: [...el.querySelectorAll("stop")].map((s) => s.getAttribute("stop-color")) };
  };

  it("draws a figure's outline with the gradient, half its width inside the box as a colour does", () => {
    const { el, path, stops, outline } = drawn({ kind: "preset", name: "hexagon" });
    expect(path!.getAttribute("stroke")).toBe(`url(#${el.querySelector("linearGradient")!.id})`);
    expect(path!.getAttribute("stroke-width")).toBe("8");
    expect(stops).toEqual(["#ff0000", "#0000ff"]);
    expect(outline.silhouette!.d).toBe(geometryOutline({ kind: "preset", name: "hexagon" } as Layer["geometry"], { width: 200, height: 100 }, 4).silhouette!.d);
  });

  it("rings a rectangle on its edge, following its corners, and leaves its fill alone", () => {
    const { el, path, stops } = drawn({ kind: "rect" }, { corners: 20 });
    expect(path!.getAttribute("d")).toBe("M20 0H180A20 20 0 0 1 200 20V80A20 20 0 0 1 180 100H20A20 20 0 0 1 0 80V20A20 20 0 0 1 20 0Z");
    expect(path!.getAttribute("fill")).toBe("none");
    expect(path!.getAttribute("stroke")).toMatch(/^url\(#/);
    expect(stops).toEqual(["#ff0000", "#0000ff"]);
    expect(el.style.backgroundColor).toBe("");
  });

  it("two layers never share a gradient id", () => {
    const id = () => drawn({ kind: "rect" }).el.querySelector("linearGradient")!.id;
    expect(id()).not.toBe(id());
  });

  it("with no width, or conic (SVG has none), draws nothing", () => {
    expect(drawn({ kind: "rect" }, { strokes: [stroke({ width: 0 })] }).path).toBeNull();
    expect(drawn({ kind: "rect" }, { strokes: [stroke({ paint: { kind: "gradient", gradient: { ...gradient, type: "conic" } } })] }).path).toBeNull();
    expect(drawn({ kind: "ellipse" }, { strokes: [stroke({ paint: { kind: "gradient", gradient: { ...gradient, type: "conic" } } })] }).path!.hasAttribute("stroke")).toBe(false);
  });

  it("is dashed like a colour stroke", () => {
    expect(drawn({ kind: "rect" }, { strokes: [stroke({ style: "dashed", dash: [10, 5] })] }).path!.getAttribute("stroke-dasharray")).toBe("10,5");
  });

  it("the first stroke wins: a colour before a gradient keeps the colour", () => {
    const flat = { paint: { kind: "color", value: "#123456" }, width: 2 };
    expect(drawn({ kind: "ellipse" }, { strokes: [flat, stroke()] }).path!.getAttribute("stroke")).toBe("#123456");
  });
});
