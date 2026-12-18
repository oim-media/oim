/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openVector, type VectorAction, type VectorState } from "@oim-media/svg-studio";
import { Canvas, type Tool } from "./Canvas";

afterEach(cleanup);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect id="a" x="10" y="10" width="20" height="20"/><rect id="b" x="50" y="50" width="20" height="20"/></svg>';

function setup(tool: Tool, state: VectorState = openVector(SVG)) {
  const dispatch = vi.fn<(a: VectorAction) => void>();
  const setTool = vi.fn();
  render(<Canvas state={state} dispatch={dispatch} tool={tool} setTool={setTool} />);
  return { dispatch, setTool, canvas: screen.getByTestId("canvas") };
}
const drag = (el: Element, from: [number, number], to: [number, number]) => {
  fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1], button: 0 });
  act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: to[0], clientY: to[1] })); });
  act(() => { window.dispatchEvent(new PointerEvent("pointerup", { clientX: to[0], clientY: to[1] })); });
};

describe("Canvas", () => {
  it("a rectangle drawn at 200% zoom has its size in document units, then the tool goes back to select", () => {
    const { dispatch, setTool, canvas } = setup("rect");
    // happy-dom drops ctrlKey from WheelEvent's init, so it is set on the event itself.
    fireEvent(canvas, Object.assign(new Event("wheel", { bubbles: true }), { clientX: 0, clientY: 0, deltaX: 0, deltaY: -300 * Math.log(2), ctrlKey: true }));
    drag(canvas, [20, 40], [120, 100]);
    expect(dispatch).toHaveBeenCalledWith({ type: "addShape", shape: "rect", x: 10, y: 20, w: 50, h: 30 });
    expect(setTool).toHaveBeenCalledWith("select");
  });

  it("moving a layer commits one action on release, not one per pointer move", () => {
    const { dispatch, canvas } = setup("select");
    const a = canvas.querySelector("#a")!;
    fireEvent.pointerDown(a, { clientX: 15, clientY: 15, button: 0 });
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 20, clientY: 15 })); });
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 25, clientY: 20 })); });
    act(() => { window.dispatchEvent(new PointerEvent("pointerup", {})); });
    const moves = dispatch.mock.calls.filter(([x]) => x.type === "moveLayers");
    expect(moves).toEqual([[{ type: "moveLayers", ids: ["a"], dx: 10, dy: 5 }]]);
  });

  it("Esc during a drag cancels it: nothing is committed", () => {
    const { dispatch, canvas } = setup("select");
    fireEvent.pointerDown(canvas.querySelector("#a")!, { clientX: 15, clientY: 15, button: 0 });
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 40, clientY: 15 })); });
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    act(() => { window.dispatchEvent(new PointerEvent("pointerup", {})); });
    expect(dispatch.mock.calls.some(([x]) => x.type === "moveLayers")).toBe(false);
  });

  it("a locked layer is not picked", () => {
    const s = openVector(SVG);
    const locked = { ...s, doc: { ...s.doc, layers: s.doc.layers.map((l) => (l.id === "a" ? { ...l, locked: true } : l)) } };
    const { dispatch, canvas } = setup("select", locked);
    fireEvent.pointerDown(canvas.querySelector("#a")!, { clientX: 15, clientY: 15, button: 0 });
    expect(dispatch).toHaveBeenCalledWith({ type: "select", ids: [] });
  });

  it("an unfilled path is picked by its box when the click misses its thin stroke", () => {
    const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path id="p" d="M10 10L90 90" fill="none" stroke="#000"/></svg>';
    const { dispatch, canvas } = setup("select", openVector(open));
    fireEvent.pointerDown(canvas, { clientX: 30, clientY: 60, button: 0 });
    expect(dispatch).toHaveBeenCalledWith({ type: "select", ids: ["p"] });
  });

  it("pen: Esc keeps the path drawn so far, a second Esc leaves the pen", () => {
    const { dispatch, setTool, canvas } = setup("pen");
    for (const [x, y] of [[0, 0], [10, 0]]) {
      fireEvent.pointerDown(canvas, { clientX: x, clientY: y, button: 0 });
      fireEvent.pointerUp(canvas);
    }
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(dispatch).toHaveBeenCalledWith({ type: "addPath", d: "M0 0L10 0" });
    expect(setTool).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(setTool).toHaveBeenCalledWith("select");
  });

  it("pen: clicking the first point closes the path", () => {
    const { dispatch, canvas } = setup("pen");
    for (const [x, y] of [[0, 0], [40, 0], [40, 40], [2, 1]]) {
      fireEvent.pointerDown(canvas, { clientX: x, clientY: y, button: 0 });
      fireEvent.pointerUp(canvas);
    }
    expect(dispatch).toHaveBeenCalledWith({ type: "addPath", d: "M0 0L40 0L40 40Z" });
  });

  it("the context menu acts on the right-clicked layer", () => {
    const { dispatch, canvas } = setup("select");
    fireEvent.contextMenu(canvas.querySelector("#b")!, { clientX: 55, clientY: 55 });
    expect(dispatch).toHaveBeenCalledWith({ type: "select", ids: ["b"] });
  });

  it("resize handle with Shift keeps proportions (one action on release)", () => {
    const s = { ...openVector(SVG), selection: ["a"] };
    const { dispatch, canvas } = setup("select", s);
    const se = canvas.querySelector('[data-handle="se"]')!;
    fireEvent.pointerDown(se, { clientX: 30, clientY: 30, button: 0, shiftKey: true });
    act(() => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 50, clientY: 31, shiftKey: true })); });
    act(() => { window.dispatchEvent(new PointerEvent("pointerup", {})); });
    const t = dispatch.mock.calls.map(([x]) => x).find((x) => x.type === "setTransform") as Extract<VectorAction, { type: "setTransform" }>;
    expect(t.scaleX).toBeCloseTo(2);
    expect(t.scaleY).toBeCloseTo(2);
  });
});
