/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import opentype from "opentype.js";
import { normalizeSvg } from "@oim-media/core/v2";
import { letteringSvg, MissingGlyphsError } from "./lettering";

const buf = readFileSync(new URL("./__fixtures__/Bangers-Regular.ttf", import.meta.url));
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const base = { fontSize: 100, fill: "#111111" };
const viewBox = (svg: string) => svg.match(/viewBox="([^"]+)"/)![1].split(" ").map(Number);

describe("letteringSvg", () => {
  it("outlines text as paths only, with no loss", () => {
    const svg = letteringSvg(font, { ...base, text: "HOLA" });
    expect(svg).not.toMatch(/<text|<tspan|<use/);
    const r = normalizeSvg(svg);
    expect(r.ok && r.losses).toEqual([]);
    expect(r.ok && r.value.paths.length).toBeGreaterThan(0);
  });

  it("stacks lines by lineHeight", () => {
    const one = viewBox(letteringSvg(font, { ...base, text: "A", lineHeight: 1.2 }))[3];
    const two = viewBox(letteringSvg(font, { ...base, text: "A\nB", lineHeight: 1.2 }))[3];
    expect(two - one).toBeCloseTo(120, 0);
  });

  it("letterSpacing widens by spacing per gap", () => {
    const tight = viewBox(letteringSvg(font, { ...base, text: "HHHH" }))[2];
    const loose = viewBox(letteringSvg(font, { ...base, text: "HHHH", letterSpacing: 10 }))[2];
    expect(loose - tight).toBeCloseTo(30, 0);
  });

  it("names the characters the font lacks", () => {
    try {
      letteringSvg(font, { ...base, text: "Aあ" });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(MissingGlyphsError);
      expect((e as MissingGlyphsError).chars).toEqual(["あ"]);
    }
  });

  it("refuses empty text", () => expect(() => letteringSvg(font, { ...base, text: "  \n " })).toThrow());
  it("refuses text over 200 characters", () => expect(() => letteringSvg(font, { ...base, text: "A".repeat(201) })).toThrow(/200/));

  it("refuses colours that are not plain colours", () => {
    expect(() => letteringSvg(font, { ...base, text: "A", fill: '#000" opacity="0' })).toThrow(/colour/);
    expect(() => letteringSvg(font, { ...base, text: "A", stroke: "url(#x)" })).toThrow(/colour/);
  });

  it("writes the stroke when asked", () => {
    const r = normalizeSvg(letteringSvg(font, { ...base, text: "A", stroke: "#ff0000", strokeWidth: 4 }));
    expect(r.ok && r.value.paths[0]).toMatchObject({ stroke: "#ff0000", strokeWidth: 4 });
  });
});
