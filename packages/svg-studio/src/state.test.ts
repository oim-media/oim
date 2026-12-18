/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { parsePathToCommands } from "./path-editor";
import { findLayerById } from "./document";
import { openVector, vectorReducer, type VectorState } from "./state";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path id="a" d="M10 10L90 10L90 90Z" fill="#f00"/><rect id="b" x="20" y="20" width="10" height="10" fill="#00f"/></svg>';

const layer = (s: VectorState, id: string) => findLayerById(s.doc.layers, id)!;
const anchors = (s: VectorState, id: string) => parsePathToCommands(layer(s, id).d ?? "");

describe("openVector", () => {
  it("opens an SVG as layers", () => {
    const s = openVector(SVG);
    expect(s.doc.layers.map((l) => l.id)).toEqual(["a", "b"]);
    expect(s.past).toEqual([]);
  });
  it("refuses what the engine refuses", () => {
    expect(() => openVector('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="9" height="9"/><text>x</text></svg>')).toThrow(/cannot draw/);
  });
  it("an empty open is a 512×512 document", () => {
    const vb = openVector().doc.global.viewBox;
    expect([vb.width, vb.height]).toEqual([512, 512]);
  });
  it("an empty open takes the layer's size", () => {
    const vb = openVector(undefined, { w: 300, h: 120 }).doc.global.viewBox;
    expect([vb.width, vb.height]).toEqual([300, 120]);
  });
});

describe("vectorReducer", () => {
  it("select only changes the selection", () => {
    const s0 = openVector(SVG);
    const s1 = vectorReducer(s0, { type: "select", ids: ["a"] });
    expect(s1.selection).toEqual(["a"]);
    expect(s1.doc).toBe(s0.doc);
    expect(s1.past).toEqual([]);
  });

  it("moveNode moves one anchor of one layer", () => {
    const s = vectorReducer(openVector(SVG), { type: "moveNode", layerId: "a", index: 1, x: 80, y: 20 });
    expect(anchors(s, "a")[1]).toMatchObject({ x: 80, y: 20 });
    expect(anchors(s, "a")[0]).toMatchObject({ x: 10, y: 10 });
    expect(layer(s, "b")).toEqual(layer(openVector(SVG), "b"));
  });

  it("editing nodes of a rect turns it into a path first", () => {
    const s = vectorReducer(openVector(SVG), { type: "moveNode", layerId: "b", index: 0, x: 0, y: 0 });
    expect(layer(s, "b").kind).toBe("path");
    expect(anchors(s, "b")[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("insertNode and deleteNode change the anchor count by one", () => {
    const s0 = openVector(SVG);
    const n = anchors(s0, "a").length;
    const s1 = vectorReducer(s0, { type: "insertNode", layerId: "a", segmentIndex: 1 });
    expect(anchors(s1, "a").length).toBe(n + 1);
    const s2 = vectorReducer(s1, { type: "deleteNode", layerId: "a", index: 1 });
    expect(anchors(s2, "a").length).toBe(n);
  });

  it("setLayerPaint changes only the paint", () => {
    const s = vectorReducer(openVector(SVG), { type: "setLayerPaint", layerId: "a", fill: "#0f0" });
    expect(layer(s, "a").fill).toBe("#0f0");
    expect(layer(s, "a").d).toBe(layer(openVector(SVG), "a").d);
  });

  it("addLayerFromSvg appends the SVG's layers and selects them", () => {
    const s = vectorReducer(openVector(SVG), { type: "addLayerFromSvg", svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L5 5Z"/></svg>' });
    expect(s.doc.layers.length).toBe(3);
    expect(s.selection).toEqual([s.doc.layers[2].id]);
  });

  it("deleteLayer and reorderLayer", () => {
    const s1 = vectorReducer(openVector(SVG), { type: "reorderLayer", layerId: "b", direction: "down" });
    expect(s1.doc.layers.map((l) => l.id)).toEqual(["b", "a"]);
    const s2 = vectorReducer(s1, { type: "deleteLayer", layerId: "a" });
    expect(s2.doc.layers.map((l) => l.id)).toEqual(["b"]);
  });

  it("undo after three edits restores the first document exactly; redo replays", () => {
    const s0 = openVector(SVG);
    let s = vectorReducer(s0, { type: "moveNode", layerId: "a", index: 1, x: 80, y: 20 });
    s = vectorReducer(s, { type: "setLayerPaint", layerId: "b", fill: "#000" });
    const s3 = vectorReducer(s, { type: "deleteLayer", layerId: "a" });
    let u = vectorReducer(vectorReducer(vectorReducer(s3, { type: "undo" }), { type: "undo" }), { type: "undo" });
    expect(u.doc).toEqual(s0.doc);
    expect(vectorReducer(u, { type: "undo" }).doc).toEqual(s0.doc);
    u = vectorReducer(vectorReducer(vectorReducer(u, { type: "redo" }), { type: "redo" }), { type: "redo" });
    expect(u.doc).toEqual(s3.doc);
  });

  it("a new edit after undo drops the redo stack", () => {
    const s1 = vectorReducer(openVector(SVG), { type: "deleteLayer", layerId: "a" });
    const s2 = vectorReducer(vectorReducer(s1, { type: "undo" }), { type: "deleteLayer", layerId: "b" });
    expect(s2.future).toEqual([]);
  });

  it("an edit that changes nothing is not an undo step", () => {
    const s = vectorReducer(openVector(SVG), { type: "deleteLayer", layerId: "nope" });
    expect(s.past).toEqual([]);
  });

  it("an added drawing is fitted inside the document and named", () => {
    const big = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 200"><path d="M0 0L1000 0L1000 200Z" stroke="#000" stroke-width="10"/></svg>';
    const s = vectorReducer(openVector(SVG), { type: "addLayerFromSvg", svg: big, name: "Lettering" });
    const added = s.doc.layers[2];
    expect(added.name).toBe("Lettering");
    const xs = anchors(s, added.id).filter((c) => c.type !== "Z");
    for (const c of xs) {
      expect(c.x!).toBeGreaterThanOrEqual(0); expect(c.x!).toBeLessThanOrEqual(100);
      expect(c.y!).toBeGreaterThanOrEqual(0); expect(c.y!).toBeLessThanOrEqual(100);
    }
    // 1000 wide into 80% of 100: scale 0.08, so the stroke shrinks with it.
    expect(Number(added.strokeWidth)).toBeCloseTo(0.8);
  });

  it("editing nodes of a transformed layer bakes the transform first, so nodes are where they are drawn", () => {
    const T = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path id="t" d="M0 0L10 0L10 10Z" transform="translate(50 20)"/></svg>';
    const s0 = openVector(T);
    const s = vectorReducer(s0, { type: "moveNode", layerId: "t", index: 1, x: 70, y: 20 });
    const l = layer(s, "t");
    expect([l.tx, l.ty, l.scaleX, l.scaleY, l.rotation]).toEqual([0, 0, 1, 1, 0]);
    expect(anchors(s, "t")[0]).toMatchObject({ x: 50, y: 20 });
    expect(anchors(s, "t")[1]).toMatchObject({ x: 70, y: 20 });
  });
});
