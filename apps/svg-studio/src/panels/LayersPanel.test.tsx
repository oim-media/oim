/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openVector, type VectorAction, type VectorState } from "@oim-media/svg-studio";
import { dropZone, LayersPanel } from "./LayersPanel";

afterEach(cleanup);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect id="a" x="0" y="0" width="5" height="5"/><rect id="b" x="10" y="10" width="5" height="5"/><g id="g"><rect id="c" x="20" y="20" width="5" height="5"/></g></svg>';

function setup(state: VectorState = openVector(SVG)) {
  const dispatch = vi.fn<(a: VectorAction) => void>();
  render(<LayersPanel state={state} dispatch={dispatch} />);
  const row = (id: string) => document.querySelector(`[data-layer="${id}"]`)!;
  return { dispatch, row };
}
// happy-dom drops clientY from DragEvent's init, so it is set on the event itself.
const dragAt = (el: Element, type: "dragover" | "drop", clientY: number) =>
  fireEvent(el, Object.assign(new Event(type, { bubbles: true, cancelable: true }), { clientY, dataTransfer: null }));
const rowBox = (el: Element) => vi.spyOn(el, "getBoundingClientRect").mockReturnValue({ top: 0, height: 32, left: 0, width: 200, bottom: 32, right: 200, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);

describe("dropZone", () => {
  it("splits a row in halves, a group row in quarters with the middle for 'into'", () => {
    expect([dropZone(5, 32, false), dropZone(20, 32, false)]).toEqual(["before", "after"]);
    expect([dropZone(4, 32, true), dropZone(16, 32, true), dropZone(30, 32, true)]).toEqual(["before", "into", "after"]);
  });
});

describe("LayersPanel", () => {
  it("lists the frontmost layer first", () => {
    setup();
    expect([...document.querySelectorAll("[data-layer]")].map((e) => e.getAttribute("data-layer"))).toEqual(["g", "b", "a"]);
  });
  it("the eye hides, the lock locks", () => {
    const { dispatch } = setup();
    fireEvent.click(document.querySelector('[data-layer="b"] button[aria-label^="Hide"]')!);
    expect(dispatch).toHaveBeenCalledWith({ type: "setVisible", ids: ["b"], visible: false });
    fireEvent.click(document.querySelector('[data-layer="a"] button[aria-label^="Lock"]')!);
    expect(dispatch).toHaveBeenCalledWith({ type: "setLocked", ids: ["a"], locked: true });
  });
  it("double-click renames; Enter commits, Esc cancels without a rename", () => {
    const { dispatch, row } = setup();
    fireEvent.doubleClick(row("a"));
    const input = screen.getByLabelText("Layer name");
    fireEvent.change(input, { target: { value: "Square" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(dispatch).toHaveBeenCalledWith({ type: "rename", layerId: "a", name: "Square" });
    dispatch.mockClear();
    fireEvent.doubleClick(row("b"));
    fireEvent.keyDown(screen.getByLabelText("Layer name"), { key: "Escape" });
    expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: "rename" }));
  });
  it("Shift-click selects the range shown between two rows", () => {
    const { dispatch, row } = setup();
    fireEvent.click(row("g"));
    fireEvent.click(row("a"), { shiftKey: true });
    expect(dispatch).toHaveBeenLastCalledWith({ type: "select", ids: ["g", "b", "a"] });
  });
  it("dropping on the middle of a group moves the layer into it, at the top", () => {
    const { dispatch, row } = setup();
    rowBox(row("g"));
    fireEvent.dragStart(row("a"));
    dragAt(row("g"), "dragover", 16);
    dragAt(row("g"), "drop", 16);
    expect(dispatch).toHaveBeenCalledWith({ type: "moveLayer", layerId: "a", parentId: "g", index: 1 });
  });
  it("dropping above a row puts the layer in front of it", () => {
    const { dispatch, row } = setup();
    rowBox(row("b"));
    fireEvent.dragStart(row("a"));
    dragAt(row("b"), "dragover", 2);
    dragAt(row("b"), "drop", 2);
    // Paint order a,b,g; without a: b,g; in front of b = index 1.
    expect(dispatch).toHaveBeenCalledWith({ type: "moveLayer", layerId: "a", parentId: null, index: 1 });
  });
});
