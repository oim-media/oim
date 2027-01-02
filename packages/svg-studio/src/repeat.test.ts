/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { computeLayerBBox, findLayerById, hydrateDocumentFromSvg } from "./document";
import { repeatColor, repeatLayer } from "./repeat";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="p"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect id="a" x="40" y="0" width="20" height="10" fill="#000"/><g id="g"><circle id="c" cx="50" cy="50" r="5" fill="none" stroke="#ffffff"/></g><rect id="z" x="0" y="0" width="5" height="5" fill="url(#p)"/></svg>';
const doc = hydrateDocumentFromSvg(SVG);
const centre = (d: typeof doc, id: string) => {
  const b = computeLayerBBox(findLayerById(d.layers, id)!);
  return [Math.round(b.cx * 100) / 100, Math.round(b.cy * 100) / 100];
};

describe("repeatLayer", () => {
  it("puts the copies right above the layer, one step further each", () => {
    const res = repeatLayer(doc, "a", { copies: 2, dx: 10, dy: 5 });
    expect(res.doc.layers.map((l) => l.id)).toEqual(["a", ...res.ids, "g", "z"]);
    expect(new Set(res.ids).size).toBe(2);
    expect(res.ids.map((id) => centre(res.doc, id))).toEqual([[60, 10], [70, 15]]);
    expect(doc.layers).toHaveLength(3);
  });

  it("makes a ring around a point, clockwise", () => {
    const res = repeatLayer(doc, "a", { copies: 3, rotate: 90, around: { x: 50, y: 50 } });
    expect(res.ids.map((id) => centre(res.doc, id))).toEqual([[95, 50], [50, 95], [5, 50]]);
    expect(findLayerById(res.doc.layers, res.ids[0])!.rotation).toBe(90);
  });

  it("changes size, opacity and colour little by little up to the last copy", () => {
    const res = repeatLayer(doc, "a", { copies: 2, scaleTo: 0.5, opacityTo: 0.2, colorTo: "#ff8000" });
    const [half, last] = res.ids.map((id) => findLayerById(res.doc.layers, id)!);
    expect(half).toMatchObject({ scaleX: 0.75, scaleY: 0.75, opacity: "0.6", fill: "#804000" });
    expect(last).toMatchObject({ scaleX: 0.5, scaleY: 0.5, opacity: "0.2", fill: "#ff8000" });
    expect(centre(res.doc, last.id)).toEqual([50, 5]);
  });

  it("repeats a layer inside its group, and a group with new ids for what it holds", () => {
    const inside = repeatLayer(doc, "c", { copies: 2, dx: 10 });
    expect(inside.ids).toHaveLength(2);
    expect(findLayerById(inside.doc.layers, "g")!.children!.map((l) => l.id)).toEqual(["c", ...inside.ids]);
    const group = repeatLayer(doc, "g", { copies: 1, dx: 10 });
    const copy = findLayerById(group.doc.layers, group.ids[0])!;
    expect(copy.children![0].id).not.toBe("c");
    expect(copy.children![0].tx).toBe(0);
  });

  it("knows which colour can change: the stroke without fill, none with a gradient or in a group without its own", () => {
    const of = (id: string) => repeatColor(findLayerById(doc.layers, id)!);
    expect(of("a")).toEqual({ field: "fill", color: "#000" });
    expect(of("c")).toEqual({ field: "stroke", color: "#ffffff" });
    expect(of("z")).toBeNull();
    expect(of("g")).toBeNull();
  });
});
