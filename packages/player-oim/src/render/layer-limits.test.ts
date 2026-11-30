/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { documentSchema } from "../../../core/src/v2/schema.js";
import { LAYER_LIST_LIMITS as L } from "../../../core/src/limits.js";
import { validateOimMetadata } from "./security";

const color = { kind: "color", value: "#000000" };
const n = <T>(count: number, item: (i: number) => T) => Array.from({ length: count }, (_, i) => item(i));
const shape = (extra: object) => ({ id: "s", type: "shape", geometry: { kind: "rect" }, box: { x: 0, y: 0, width: 10, height: 10 }, ...extra });
const doc = (layer: object) => ({ oim: "2.0.0", canvas: { width: 100, height: 100 }, languages: ["en"], layers: [layer] });

// Each case: a layer whose list holds `count` entries; at its limit it is valid for the schema.
const cases: Record<string, [number, (count: number) => object]> = {
  fills: [L.fills, (c) => shape({ fills: n(c, () => color) })],
  strokes: [L.strokes, (c) => shape({ strokes: n(c, () => ({ paint: color, width: 1 })) })],
  effects: [L.effects, (c) => shape({ effects: n(c, () => ({ kind: "shadow" })) })],
  keyframes: [L.keyframes, (c) => shape({ animations: [{ on: "load", duration: 1, tracks: [{ property: "opacity", keyframes: n(c, (i) => ({ t: i / c, v: 1 })) }] }] })],
  tracks: [L.tracks, (c) => shape({ animations: [{ on: "load", duration: 1, tracks: n(c, () => ({ property: "opacity", keyframes: [{ t: 0, v: 0 }, { t: 1, v: 1 }] })) }] })],
  stops: [L.stops, (c) => shape({ fills: [{ kind: "gradient", gradient: { type: "linear", stops: n(c, () => ({ color: "#000000" })) } }] })],
  actions: [L.actions, (c) => shape({ interactions: [{ on: "press", actions: n(c, () => ({ type: "show", target: "s" })) }] })],
};

describe("the player refuses a layer list the schema refuses", () => {
  for (const [name, [max, layer]] of Object.entries(cases)) {
    it(name, () => {
      expect(documentSchema.safeParse(doc(layer(max))).success).toBe(true);
      expect(documentSchema.safeParse(doc(layer(max + 1))).success).toBe(false);
      expect(validateOimMetadata(doc(layer(max)))).toEqual([]);
      expect(validateOimMetadata(doc(layer(max + 1))).join()).toContain(`max ${max}`);
    });
  }

  it("checks a group's children too", () => {
    const group = { id: "g", type: "group", box: { x: 0, y: 0, width: 10, height: 10 }, children: [cases.fills[1](L.fills + 1)] };
    expect(validateOimMetadata(doc(group)).join()).toContain(`max ${L.fills} fills`);
  });
});
