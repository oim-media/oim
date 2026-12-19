/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { computeLayerBBox, exportCleanSvg, findLayerById } from "./document";
import { openVector, vectorReducer as r, type VectorState } from "./state";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path id="a" d="M10 10L30 10L30 30Z" fill="#f00"/><rect id="b" x="50" y="50" width="10" height="10" fill="#00f"/><g id="g"><rect id="c" x="70" y="70" width="10" height="10" fill="#0f0"/></g></svg>';
const L = (s: VectorState, id: string) => findLayerById(s.doc.layers, id)!;
const top = (s: VectorState) => s.doc.layers.map((l) => l.id);

describe("layer panel actions", () => {
  it("a hidden layer is left out of the export", () => {
    const s = r(openVector(SVG), { type: "setVisible", ids: ["b"], visible: false });
    expect(L(s, "b").visible).toBe(false);
    expect(exportCleanSvg(s.doc)).not.toContain("#00f");
  });
  it("lock and rename are undo steps; renaming to blank or the same name is not", () => {
    let s = r(openVector(SVG), { type: "setLocked", ids: ["a"], locked: true });
    expect(L(s, "a").locked).toBe(true);
    s = r(s, { type: "rename", layerId: "a", name: "  Triangle " });
    expect(L(s, "a").name).toBe("Triangle");
    expect(s.past.length).toBe(2);
    expect(r(s, { type: "rename", layerId: "a", name: "   " })).toBe(s);
    expect(r(s, { type: "rename", layerId: "a", name: "Triangle" })).toBe(s);
  });
  it("moveLayer reorders at the top level", () => {
    const s = r(openVector(SVG), { type: "moveLayer", layerId: "a", parentId: null, index: 2 });
    expect(top(s)).toEqual(["b", "g", "a"]);
  });
  it("moveLayer into a group keeps the layer where it is drawn, even when the group is moved and scaled", () => {
    let s = r(openVector(SVG), { type: "setTransform", layerId: "g", tx: 5, scaleX: 2, scaleY: 2 });
    const before = computeLayerBBox(L(s, "b"));
    s = r(s, { type: "moveLayer", layerId: "b", parentId: "g", index: 0 });
    expect(top(s)).toEqual(["a", "g"]);
    expect(L(s, "g").children!.map((c) => c.id)[0]).toBe("b");
    const g = L(s, "g");
    // Drawn position of b inside g = g's transform applied to b.
    const drawn = computeLayerBBox({ ...g, children: [L(s, "b")] });
    expect(drawn.minX).toBeCloseTo(before.minX, 1);
    expect(drawn.maxY).toBeCloseTo(before.maxY, 1);
  });
  it("moveLayer out of a transformed group keeps the layer where it is drawn", () => {
    let s = r(openVector(SVG), { type: "setTransform", layerId: "g", tx: 5, ty: -5 });
    const before = computeLayerBBox({ ...L(s, "g") });
    s = r(s, { type: "moveLayer", layerId: "c", parentId: null, index: 0 });
    expect(top(s)[0]).toBe("c");
    expect(computeLayerBBox(L(s, "c")).minX).toBeCloseTo(before.minX, 1);
  });
  it("a group cannot be moved into itself or its own child", () => {
    const s0 = openVector(SVG);
    expect(r(s0, { type: "moveLayer", layerId: "g", parentId: "g", index: 0 })).toBe(s0);
  });
});
