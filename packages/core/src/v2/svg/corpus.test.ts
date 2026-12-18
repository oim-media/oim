/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizeSvg } from "./normalize.js";

// Every fixture's outcome is pinned in expected.json. To regenerate after a deliberate
// change: OIM_UPDATE_SVG_CORPUS=1 pnpm exec vitest run src/v2/svg/corpus.test.ts, then read the diff.
const dir = fileURLToPath(new URL("./__fixtures__/", import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
const outcome = (file: string) => {
  const r = normalizeSvg(readFileSync(dir + file, "utf8"));
  return r.ok
    ? { ok: true, paths: r.value.paths.length, ...(r.layerPaint ? { layerPaint: r.layerPaint } : {}), losses: r.losses }
    : { ok: false, reason: r.reason, losses: r.losses };
};

describe("SVG corpus", () => {
  it("has at least 40 fixtures", () => expect(files.length).toBeGreaterThanOrEqual(40));

  if (process.env.OIM_UPDATE_SVG_CORPUS) {
    writeFileSync(dir + "expected.json", JSON.stringify(Object.fromEntries(files.map((f) => [f, outcome(f)])), null, 2) + "\n");
  }
  const expected = JSON.parse(readFileSync(dir + "expected.json", "utf8")) as Record<string, unknown>;
  it.each(files)("%s", (file) => expect(outcome(file)).toEqual(expected[file]));

  it("a 2000-shape drawing near the size limit normalizes quickly", () => {
    const body = Array.from({ length: 2000 }, (_, i) => `<path d="M${i % 50} ${i % 40}h10v10h-10z" fill="#${(i * 4567).toString(16).slice(-6).padStart(6, "0")}"/>`).join("");
    const start = performance.now();
    const r = normalizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`);
    expect(r.ok && r.value.paths.length).toBe(2000);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
