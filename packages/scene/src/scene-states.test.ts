/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Layer, OimDocument } from "@oim-media/core/v2";
import { describe, expect, it, vi } from "vitest";
import { mount } from "./index.js";

const shape = (o: Partial<Layer>): Layer => ({ type: "shape", box: { x: 0, y: 0, width: 100, height: 100 }, geometry: { kind: "rect" }, ...o } as Layer);
const doc = (): OimDocument => ({
  oim: "2.0.0", canvas: { width: 1000, height: 500 }, languages: ["es"],
  layers: [
    shape({ id: "knob" }),
    shape({ id: "btn", interactions: [{ on: "press", actions: [{ type: "fire", target: "btn", value: "open" }] }] } as Partial<Layer>),
  ],
  extensionsUsed: ["oim:states"],
  extensions: { "oim:states": { initial: "idle", list: { idle: { layers: { knob: { x: 0 } }, on: { open: "open" } }, open: { layers: { knob: { x: 200 } }, on: { close: "idle" } } } } },
}) as OimDocument;
// The module the scene imports, then a turn for its then(): waits on the load, not on the clock.
const settle = async () => { await import("./blocks/states.js"); await new Promise((r) => setTimeout(r, 0)); };

describe("experimental oim:states in a scene", () => {
  it("fire() and a fire action move the state and report it", async () => {
    const seen: string[] = [];
    const host = document.createElement("div");
    const scene = mount(host, doc(), { onState: (s) => seen.push(s), disableAnimations: true });
    await settle();
    scene.fire("open");
    scene.fire("close");
    (scene.elementOf("btn") as HTMLElement).click();
    expect(seen).toEqual(["open", "idle", "open"]);
  });

  it("with disable-actions nothing loads and fire does nothing", async () => {
    const seen: string[] = [];
    const scene = mount(document.createElement("div"), doc(), { onState: (s) => seen.push(s), disableActions: true });
    await settle();
    scene.fire("open");
    expect(seen).toEqual([]);
  });

  it("destroy before the module arrives binds nothing", async () => {
    const onState = vi.fn();
    const scene = mount(document.createElement("div"), doc(), { onState });
    scene.destroy();
    await settle();
    scene.fire("open");
    expect(onState).not.toHaveBeenCalled();
  });
});
