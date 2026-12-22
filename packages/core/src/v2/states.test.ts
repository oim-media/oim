/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readStates, resolveEvent, stateProps, type OimStates, type Resolved } from "./states.js";

const button = {
  initial: "idle",
  transition: { duration: 0.3, easing: "ease-out" },
  list: {
    idle: { layers: { knob: { x: 0 } }, on: { press: "pressed", hover: "hovered" } },
    hovered: { layers: { knob: { x: 20 } }, on: { leave: "idle", press: "pressed" } },
    pressed: { layers: { knob: { x: 300, opacity: 1 } }, on: { press: "idle", "press@knob": { to: "hovered", duration: 0.5 } } },
  },
};
const doc = (states: unknown) => ({ extensions: { "oim:states": states } });

describe("readStates", () => {
  it("reads a valid block", () => {
    expect(readStates(doc(button))?.initial).toBe("idle");
  });
  it("takes keyword, cubic-bezier and steps easings", () => {
    for (const easing of ["linear", "ease-in-out", "cubic-bezier(0.2, 1, 0.3, 1)", "steps(4, end)"])
      expect(readStates(doc({ ...button, transition: { easing } }))).not.toBeNull();
  });
  it("is null when absent", () => {
    expect(readStates({})).toBeNull();
  });
  it.each([
    ["initial not in list", { ...button, initial: "nope" }],
    ["target not in list", { ...button, list: { ...button.list, idle: { on: { press: "nope" } } } }],
    ["too many states", { ...button, list: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`s${i}`, {}])), initial: "s0" }],
    ["duration over 2 s", { ...button, transition: { duration: 3 } }],
    ["unknown property", { ...button, list: { ...button.list, idle: { layers: { knob: { width: 4 } } } } }],
    ["an easing the browser rejects", { ...button, transition: { easing: "bogus" } }],
    ["bad event key", { ...button, list: { ...button.list, idle: { on: { "Press!": "idle" } } } }],
  ])("is null when %s", (_, states) => {
    expect(readStates(doc(states))).toBeNull();
  });
});

describe("resolveEvent", () => {
  const s = readStates(doc(button))!;
  it("goes to the target with the work's transition", () => {
    expect(resolveEvent(s, "idle", "press")).toEqual({ to: "pressed", duration: 0.3, easing: "ease-out" });
  });
  it("a layer-named event wins over the bare one, with its own duration", () => {
    expect(resolveEvent(s, "pressed", "press", "knob")).toEqual({ to: "hovered", duration: 0.5, easing: "ease-out" });
    expect(resolveEvent(s, "pressed", "press", "other")).toEqual({ to: "idle", duration: 0.3, easing: "ease-out" });
  });
  it("is null for an event the state does not take", () => {
    expect(resolveEvent(s, "idle", "leave")).toBeNull();
  });
  it("stateProps gives the layers of a state", () => {
    expect(stateProps(s, "pressed")).toEqual({ knob: { x: 300, opacity: 1 } });
  });
});

// The Flutter and Android engines read the same file.
interface Cases {
  read: Array<{ name: string; valid: boolean; states: unknown }>;
  walk: Array<{ name: string; states: OimStates; steps: Array<{ event: string; layer?: string; expected: Resolved | null }>; final: string }>;
}
const cases = JSON.parse(readFileSync(new URL("../../../spec/states-cases.json", import.meta.url), "utf8")) as Cases;

describe("shared cases", () => {
  it.each(cases.read)("reads: $name", ({ states, valid }) => {
    expect(readStates(doc(states)) !== null).toBe(valid);
  });
  it.each(cases.walk)("walks: $name", ({ states, steps, final }) => {
    let current = states.initial;
    for (const { event, layer, expected } of steps) {
      const r = resolveEvent(states, current, event, layer);
      expect(r).toEqual(expected);
      current = r?.to ?? current;
    }
    expect(current).toBe(final);
  });
});
