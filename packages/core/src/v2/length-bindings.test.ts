/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveLengthBinding, resolveLengthBindings } from "./length-bindings";
import { typographyCss } from "./typography";

type Case = { name: string; variables: never; binding: { var: string; fallback?: number }; expected: unknown };
const CASES: Case[] = JSON.parse(readFileSync(join(__dirname, "..", "..", "..", "spec", "length-binding-cases.json"), "utf8"));

describe("length bindings", () => {
  it.each(CASES)("$name", ({ variables, binding, expected }) => {
    expect(resolveLengthBinding(binding, variables) ?? null).toEqual(expected);
  });

  it("resolve a font size, a maxWidth and a stroke width, nested in groups, without touching the input", () => {
    const doc = {
      variables: { values: { s: 40, w: { es: 300, en: 260 } } },
      layers: [
        {
          id: "g",
          type: "group",
          children: [
            { id: "t", type: "text", text: { font: { size: { var: "s" } }, maxWidth: { var: "w" } }, strokes: [{ paint: {}, width: { var: "none" } }, { paint: {}, width: { var: "w" } }] },
          ],
        },
      ],
    };
    const out = resolveLengthBindings(doc) as typeof doc;
    const t = out.layers[0].children[0];
    expect(t.text.font.size).toBe(40);
    expect(t.strokes[0]).not.toHaveProperty("width");
    expect(t.strokes[1].width).toBe(300);
    expect(typographyCss(t as never, "es")).toMatchObject({ fontSize: "40px", maxWidth: "300px" });
    expect(doc.layers[0].children[0].text.font.size).toEqual({ var: "s" });
  });
});
