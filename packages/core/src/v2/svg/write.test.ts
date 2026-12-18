/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizeSvg } from "./normalize.js";
import { pathsToSvg } from "./write.js";

const dir = fileURLToPath(new URL("./__fixtures__/", import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();

describe("pathsToSvg", () => {
  const clean = files.filter((f) => {
    const r = normalizeSvg(readFileSync(dir + f, "utf8"));
    return r.ok && r.losses.length === 0;
  });

  it("has clean fixtures to round-trip", () => expect(clean.length).toBeGreaterThan(5));

  it.each(clean)("round-trips %s with no loss", (f) => {
    const r = normalizeSvg(readFileSync(dir + f, "utf8"));
    if (!r.ok) throw new Error("unreachable");
    const again = normalizeSvg(pathsToSvg(r.value));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.losses).toEqual([]);
    expect(again.value).toEqual(r.value);
  });

  it("writes the viewBox and xmlns", () => {
    expect(pathsToSvg({ viewBox: [0, 0, 10, 10], paths: [] })).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 10 10">/);
  });

  it("writes gradients as defs with unique ids", () => {
    const g = { type: "linear" as const, x1: 0, y1: 0, x2: 1, y2: 0, stops: [{ offset: 0, color: "#f00" }, { offset: 1, color: "#00f" }] };
    const value = { viewBox: [0, 0, 10, 10], paths: [{ d: "M0 0L10 0L10 10Z", fillGradient: g }, { d: "M0 0L5 5Z", fillGradient: g }] };
    const svg = pathsToSvg(value);
    expect(svg).toContain('id="g0"');
    expect(svg).toContain('id="g1"');
    expect(svg).toContain('fill="url(#g1)"');
    const again = normalizeSvg(svg);
    expect(again.ok && again.losses).toEqual([]);
    expect(again.ok && again.value.paths.map((p) => p.fillGradient)).toEqual([g, g]);
  });

  it("refuses markup characters in values", () => {
    expect(() => pathsToSvg({ viewBox: [0, 0, 1, 1], paths: [{ d: 'M0 0"/><script/>' }] })).toThrow();
    expect(() => pathsToSvg({ viewBox: [0, 0, 1, 1], paths: [{ d: "M0 0", fill: "red<" }] })).toThrow();
  });
});
