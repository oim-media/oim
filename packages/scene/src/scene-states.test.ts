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

describe("the words of a state", () => {
  const words = (text: unknown, more: object = {}): OimDocument => ({
    oim: "2.0.0", canvas: { width: 1000, height: 500 }, languages: ["en", "es"],
    layers: [
      { id: "label", type: "text", box: { x: 0, y: 0 }, text: { content: { en: "Save", es: "Guardar" } }, ...more } as unknown as Layer,
      shape({ id: "set", interactions: [{ on: "press", actions: [{ type: "setText", target: "label", value: { en: "Retry", es: "Reintentar" } }] }] } as Partial<Layer>),
    ],
    extensionsUsed: ["oim:states"],
    extensions: { "oim:states": { initial: "idle", list: { idle: { on: { go: "saved" } }, saved: { layers: { label: { text } }, on: { back: "idle" }, after: { to: "idle" } } } } },
  }) as OimDocument;
  const open = async (d: OimDocument, options = {}) => {
    const scene = mount(document.createElement("div"), d, { language: "en", ...options });
    await settle();
    return { scene, label: () => scene.elementOf("label")!.textContent };
  };

  it("show while in it and give back the layer's own, in the language on screen", async () => {
    const { scene, label } = await open(words({ en: "Saved", es: "Guardado" }));
    expect(label()).toBe("Save");
    scene.fire("go");
    expect(label()).toBe("Saved");
    expect(scene.wordsOf("label")).toEqual({ en: "Saved", es: "Guardado" });
    scene.setMode({ language: "es" });
    expect(label()).toBe("Guardado");
    scene.fire("back");
    expect(label()).toBe("Guardar");
  });

  it("one text is for every language", async () => {
    const { scene, label } = await open(words("OK"));
    scene.fire("go");
    scene.setMode({ language: "es" });
    expect(label()).toBe("OK");
  });

  it("leave what an action wrote: it shows once the state is left", async () => {
    const { scene, label } = await open(words({ en: "Saved", es: "Guardado" }));
    scene.fire("go");
    scene.elementOf("set")!.click();
    expect(label()).toBe("Saved");
    scene.fire("back");
    expect(label()).toBe("Retry");
  });

  it("go back by themselves after 4 seconds, in a still scene too, and not while paused", async () => {
    const { scene, label } = await open(words("OK"), { disableAnimations: true });
    vi.useFakeTimers();
    try {
      scene.fire("go");
      vi.advanceTimersByTime(2000);
      scene.pause();
      vi.advanceTimersByTime(60000);
      expect(label()).toBe("OK");
      scene.play();
      vi.advanceTimersByTime(1999);
      expect(label()).toBe("OK");
      vi.advanceTimersByTime(1);
      expect(label()).toBe("Save");
    } finally { vi.useRealTimers(); }
  });

  it("a scene mounted paused does not count until it plays", async () => {
    const { scene, label } = await open(words("OK"), { paused: true });
    vi.useFakeTimers();
    try {
      scene.fire("go");
      vi.advanceTimersByTime(60000);
      expect(label()).toBe("OK");
      scene.play();
      vi.advanceTimersByTime(4000);
      expect(label()).toBe("Save");
    } finally { vi.useRealTimers(); }
  });

  it("keep the letter animation, from its start and without its delay", async () => {
    const starts: number[] = [];
    vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(((_: unknown, t: KeyframeAnimationOptions) => {
      starts.push(Number(t.delay));
      return { finished: Promise.resolve(), cancel() {}, pause() {} };
    }) as never);
    try {
      const { scene } = await open(words("OK"), {});
      expect(starts).toHaveLength(0);
      const moving = await open(words("OK", { animations: [{ on: "load", target: "chars", preset: "fade-chars", duration: 0, delay: 2000 }] }));
      expect(starts).toHaveLength(4);
      expect(starts[0]).toBe(2000);
      moving.scene.fire("go");
      expect(starts).toHaveLength(6);
      expect(starts[4]).toBe(0);
      moving.scene.fire("back");
      expect(starts).toHaveLength(10);
      moving.scene.elementOf("set")!.click();
      expect(starts).toHaveLength(15);
      expect(moving.scene.elementOf("label")!.querySelectorAll("span")).toHaveLength(5);
      scene.destroy();
    } finally { vi.restoreAllMocks(); }
  });
});
