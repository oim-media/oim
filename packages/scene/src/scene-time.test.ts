/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Switching the language or the theme started a piece's animations over, or left
// a text without its entrance. The scene keeps a clock: a language change runs the
// text's units again at that time, and a new scene (a theme change) seeks to it.

import type { Layer, OimDocument } from "@oim-media/core/v2";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "./index.js";
import { applyTypewriterText } from "./blocks/text-timed.js";

type Run = { currentTime: number | null; effect: { target: Element }; finish: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; finished: Promise<void> };

const runs: Run[] = [];
const realAnimate = HTMLElement.prototype.animate;
const realGetAnimations = (HTMLElement.prototype as { getAnimations?: unknown }).getAnimations;
let now = 0;

beforeEach(() => {
  now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  HTMLElement.prototype.animate = function (this: HTMLElement) {
    const run: Run = { currentTime: null, effect: { target: this }, finish: vi.fn(), cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), finished: Promise.resolve() };
    runs.push(run);
    return run as unknown as Animation;
  } as typeof HTMLElement.prototype.animate;
  (HTMLElement.prototype as { getAnimations?: unknown }).getAnimations = function (this: HTMLElement, opts?: { subtree?: boolean }) {
    return runs.filter((r) => r.effect.target === this || (opts?.subtree && this.contains(r.effect.target))) as unknown as Animation[];
  };
});

afterEach(() => {
  HTMLElement.prototype.animate = realAnimate;
  (HTMLElement.prototype as { getAnimations?: unknown }).getAnimations = realGetAnimations;
  runs.length = 0;
  vi.restoreAllMocks();
});

const headline = (preset = "fade-chars") =>
  ({ id: "t", type: "text", box: { x: 0, y: 0 }, text: { content: { es: "Hola", en: "Hi" } },
    animations: [{ on: "load", target: "chars", preset, duration: 0 }] }) as unknown as Layer;
const doc = (layers: Layer[]): OimDocument =>
  ({ oim: "2.0.0-draft.1", canvas: { width: 1000, height: 500 }, languages: ["es", "en"], layers }) as OimDocument;

describe("the scene's clock", () => {
  it("counts while playing and stops while paused", () => {
    const scene = mount(document.createElement("div"), doc([]));
    now = 1600;
    expect(scene.time()).toBe(600);
    scene.pause();
    now = 5000;
    expect(scene.time()).toBe(600);
    scene.play();
    now = 5100;
    expect(scene.time()).toBe(700);
  });

  it("seek puts every animation at that time and keeps a paused scene paused", () => {
    const scene = mount(document.createElement("div"), doc([headline()]), { paused: true });
    scene.seek(450);
    expect(runs.length).toBeGreaterThan(0);
    for (const run of runs) {
      expect(run.currentTime).toBe(450);
      expect(run.pause).toHaveBeenCalled();
    }
    expect(scene.time()).toBe(450);
  });
});

describe("a language change", () => {
  it("runs the text's entrance again on the new words, at the scene's time", () => {
    const host = document.createElement("div");
    const scene = mount(host, doc([headline()]), { language: "es" });
    expect(runs).toHaveLength(4);
    now = 1600;
    scene.setMode({ language: "en" });
    const el = scene.elementOf("t")!;
    expect(el.querySelectorAll("span")).toHaveLength(2);
    const fresh = runs.slice(4);
    expect(fresh).toHaveLength(2);
    for (const run of fresh) expect(run.currentTime).toBe(600);
  });

  it("in a scene that never played, leaves the new units at rest like the old ones", () => {
    const scene = mount(document.createElement("div"), doc([headline()]), { language: "es", paused: true });
    scene.setMode({ language: "en" });
    const fresh = runs.slice(4);
    expect(fresh).toHaveLength(2);
    for (const run of fresh) {
      expect(run.finish).toHaveBeenCalled();
      expect(run.currentTime).toBeNull();
    }
  });

  it("replaces the typewriter's timer instead of adding a second one", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const scene = mount(document.createElement("div"), doc([headline("typewriter")]), { language: "es" });
      expect(vi.getTimerCount()).toBe(1);
      now = 2000;
      scene.setMode({ language: "en" });
      expect(vi.getTimerCount()).toBe(1);
      // A second in, the default speed has typed all of "Hi".
      expect(scene.elementOf("t")!.textContent).toContain("Hi");
      scene.destroy();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});

describe("timed text seek", () => {
  it("draws the moment it is moved to, playing or paused", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const el = document.createElement("div");
      const run = applyTypewriterText(el, "Hola", 10, 0, false);
      run.seek(200);
      expect(el.textContent).toBe("Ho");
      run.pause();
      run.seek(1000);
      expect(el.textContent).toBe("Hola");
      run.stop();
    } finally { vi.useRealTimers(); }
  });
});
