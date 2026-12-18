/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { computeLayerBBox, exportCleanSvg, findLayerById } from "./document";
import { openVector, vectorReducer as r, type VectorState } from "./state";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path id="a" d="M10 10L30 10L30 30Z" fill="#f00"/><rect id="b" x="50" y="50" width="10" height="10" fill="#00f"/></svg>';
const L = (s: VectorState, id: string) => findLayerById(s.doc.layers, id)!;
const box = (s: VectorState, id: string) => computeLayerBBox(L(s, id));
const ids = (s: VectorState) => s.doc.layers.map((l) => l.id);

describe("drawing tools", () => {
  it("addShape adds a layer of the given box in document units and selects it", () => {
    const s = r(openVector(SVG), { type: "addShape", shape: "rect", x: 5, y: 6, w: 40, h: 20 });
    const id = s.selection[0];
    expect(ids(s).at(-1)).toBe(id);
    expect(box(s, id)).toMatchObject({ minX: 5, minY: 6, maxX: 45, maxY: 26 });
    expect(s.past.length).toBe(1);
  });
  it("each shape kind exports as clean SVG", () => {
    let s = openVector(SVG);
    for (const shape of ["rect", "ellipse", "line", "polygon"] as const) s = r(s, { type: "addShape", shape, x: 10, y: 10, w: 30, h: 20 });
    expect(s.doc.layers.length).toBe(6);
    expect(() => exportCleanSvg(s.doc)).not.toThrow();
  });
  it("a zero-size shape is not added", () => {
    const s0 = openVector(SVG);
    expect(r(s0, { type: "addShape", shape: "rect", x: 5, y: 5, w: 0, h: 10 })).toBe(s0);
  });
  it("addPath adds a pen path with a default stroke", () => {
    const s = r(openVector(SVG), { type: "addPath", d: "M0 0C10 0 10 10 20 10" });
    const l = L(s, s.selection[0]);
    expect(l.d).toBe("M0 0C10 0 10 10 20 10");
    expect(l.stroke).toBeTruthy();
  });
});

describe("transforming layers", () => {
  it("moveLayers shifts every selected layer by one undo step", () => {
    const s = r(openVector(SVG), { type: "moveLayers", ids: ["a", "b"], dx: 5, dy: -5 });
    expect(box(s, "a")).toMatchObject({ minX: 15, minY: 5 });
    expect(box(s, "b")).toMatchObject({ minX: 55, minY: 45 });
    expect(s.past.length).toBe(1);
  });
  it("moveLayers skips locked layers", () => {
    let s = openVector(SVG);
    s = { ...s, doc: { ...s.doc, layers: s.doc.layers.map((l) => (l.id === "b" ? { ...l, locked: true } : l)) } };
    s = r(s, { type: "moveLayers", ids: ["a", "b"], dx: 5, dy: 0 });
    expect(box(s, "b").minX).toBe(50);
  });
  it("setTransform scales and rotates, and the export has no transform attribute", () => {
    const s = r(openVector(SVG), { type: "setTransform", layerId: "b", scaleX: 2, scaleY: 2, rotation: 45 });
    expect(L(s, "b")).toMatchObject({ scaleX: 2, rotation: 45 });
    expect(exportCleanSvg(s.doc)).not.toContain("transform");
  });
});

describe("context menu actions", () => {
  it("duplicate adds a copy right above and selects it", () => {
    const s = r(openVector(SVG), { type: "duplicate", ids: ["a"] });
    expect(s.doc.layers.length).toBe(3);
    expect(ids(s).indexOf(s.selection[0])).toBe(1);
  });
  it("arrange to front and back", () => {
    let s = r(openVector(SVG), { type: "arrange", layerId: "a", to: "front" });
    expect(ids(s)).toEqual(["b", "a"]);
    s = r(s, { type: "arrange", layerId: "a", to: "back" });
    expect(ids(s)).toEqual(["a", "b"]);
  });
  it("group then ungroup keeps every layer where it is drawn, even after the group moved and scaled", () => {
    let s = r(openVector(SVG), { type: "group", ids: ["a", "b"] });
    const g = s.selection[0];
    expect(ids(s)).toEqual([g]);
    s = r(s, { type: "setTransform", layerId: g, tx: 10, scaleX: 2, scaleY: 2 });
    const drawn = computeLayerBBox(L(s, g));
    s = r(s, { type: "ungroup", layerId: g });
    expect(ids(s).length).toBe(2);
    const minX = Math.min(...s.doc.layers.map((l) => computeLayerBBox(l).minX));
    const maxX = Math.max(...s.doc.layers.map((l) => computeLayerBBox(l).maxX));
    expect(minX).toBeCloseTo(drawn.minX, 1);
    expect(maxX).toBeCloseTo(drawn.maxX, 1);
  });
  it("convertToPath turns a rect into a path at the same place", () => {
    const s = r(openVector(SVG), { type: "convertToPath", layerId: "b" });
    expect(L(s, "b").kind).toBe("path");
    expect(box(s, "b")).toMatchObject({ minX: 50, minY: 50, maxX: 60, maxY: 60 });
  });
  it("deleteLayers removes every selected layer at once", () => {
    const s = r(openVector(SVG), { type: "deleteLayers", ids: ["a", "b"] });
    expect(s.doc.layers).toEqual([]);
    expect(s.past.length).toBe(1);
  });
});
