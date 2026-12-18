/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { fitView, resizeBox, rotationFor, screenToDoc, zoomAt } from "./geometry";
import { penEscape, penToD, type PenPoint } from "./pen";

describe("viewport", () => {
  it("maps screen to document units at any zoom", () => {
    expect(screenToDoc({ zoom: 2, x: 10, y: 20 }, 110, 220)).toEqual({ x: 50, y: 100 });
  });
  it("zooming at a point keeps that point under the pointer", () => {
    const v = zoomAt({ zoom: 1, x: 0, y: 0 }, 100, 50, 2);
    expect(screenToDoc(v, 100, 50)).toEqual({ x: 100, y: 50 });
    expect(v.zoom).toBe(2);
  });
  it("zoom stays between 5% and 6400%", () => {
    expect(zoomAt({ zoom: 60, x: 0, y: 0 }, 0, 0, 2).zoom).toBe(64);
    expect(zoomAt({ zoom: 0.06, x: 0, y: 0 }, 0, 0, 0.5).zoom).toBe(0.05);
  });
  it("fit centres the document with a margin", () => {
    const v = fitView({ minX: 0, minY: 0, width: 100, height: 50 }, 400, 400, 40);
    expect(v.zoom).toBe(3.2);
    expect(screenToDoc(v, 200, 200)).toEqual({ x: 50, y: 25 });
  });
});

describe("resize handles", () => {
  const b = { minX: 0, minY: 0, maxX: 100, maxY: 50 };
  it("dragging a corner moves only that corner", () => {
    expect(resizeBox(b, "se", 20, 10, false)).toEqual({ minX: 0, minY: 0, maxX: 120, maxY: 60 });
    expect(resizeBox(b, "nw", 20, 10, false)).toEqual({ minX: 20, minY: 10, maxX: 100, maxY: 50 });
  });
  it("Shift keeps the aspect ratio", () => {
    const r = resizeBox(b, "se", 100, 0, true);
    expect((r.maxX - r.minX) / (r.maxY - r.minY)).toBeCloseTo(2);
    expect(r.maxX).toBe(200);
  });
  it("a side handle changes one axis", () => {
    expect(resizeBox(b, "e", 30, 99, false)).toEqual({ minX: 0, minY: 0, maxX: 130, maxY: 50 });
  });
  it("never collapses to zero", () => {
    const r = resizeBox(b, "se", -500, -500, false);
    expect(r.maxX - r.minX).toBeGreaterThan(0);
    expect(r.maxY - r.minY).toBeGreaterThan(0);
  });
  it("rotation follows the pointer around the centre and snaps to 15° with Shift", () => {
    expect(rotationFor({ x: 0, y: 0 }, { x: 0, y: -10 }, { x: 10, y: 0 }, 0, false)).toBeCloseTo(90);
    expect(rotationFor({ x: 0, y: 0 }, { x: 0, y: -10 }, { x: 10, y: -9 }, 0, true) % 15).toBe(0);
  });
});

describe("pen", () => {
  const P = (x: number, y: number, out?: { x: number; y: number }): PenPoint => ({ x, y, out });
  it("clicks make corners", () => {
    expect(penToD([P(0, 0), P(10, 0), P(10, 10)], false)).toBe("M0 0L10 0L10 10");
  });
  it("a drag makes a curve with a mirrored handle", () => {
    expect(penToD([P(0, 0), P(10, 0, { x: 15, y: 5 }), P(20, 0)], false)).toBe("M0 0C0 0 5 -5 10 0C15 5 20 0 20 0");
  });
  it("closing joins the last point to the first", () => {
    expect(penToD([P(0, 0), P(10, 0), P(10, 10)], true)).toBe("M0 0L10 0L10 10Z");
  });
  it("Esc keeps the points placed so far as an open path; a second Esc drops the tool", () => {
    const first = penEscape([P(0, 0), P(10, 0)]);
    expect(first).toEqual({ commit: "M0 0L10 0", dropTool: false });
    expect(penEscape([])).toEqual({ commit: null, dropTool: true });
  });
  it("Esc with one point keeps nothing and stays in the pen", () => {
    expect(penEscape([P(0, 0)])).toEqual({ commit: null, dropTool: false });
  });
});
