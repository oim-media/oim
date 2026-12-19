/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// @vitest-environment node
import { readFileSync } from "node:fs";
import { compress } from "woff2-encoder";
import { describe, expect, it, vi } from "vitest";
import { createFontLoader } from "./fonts";

const ttf = readFileSync("../../packages/svg-studio/src/__fixtures__/Bangers-Regular.ttf");
const FILE = "https://fonts.gstatic.com/s/bangers/v1/a.woff2";

const fakeGoogle = async () => {
  const woff2 = await compress(ttf);
  return vi.fn(async (url: string) => {
    if (url.startsWith("https://fonts.googleapis.com/css2?family=Bangers:wght@400")) {
      return new Response(`@font-face { src: url(${FILE}) format('woff2'); }`);
    }
    if (url === FILE) return new Response(woff2 as BodyInit);
    return new Response("", { status: 404 });
  });
};

describe("createFontLoader", () => {
  it("loads a Google font as woff2 and decodes it in the page", async () => {
    const fetchImpl = await fakeGoogle();
    const font = await createFontLoader(fetchImpl as any)("Bangers", 400);
    expect(font.charToGlyph("A").index).toBeGreaterThan(0);
    expect(fetchImpl.mock.calls.every(([u]) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(String(u)))).toBe(true);
  });

  it("fetches a family and weight once", async () => {
    const fetchImpl = await fakeGoogle();
    const load = createFontLoader(fetchImpl as any);
    await Promise.all([load("Bangers", 400), load("Bangers", 400)]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("never follows a file outside fonts.gstatic.com", async () => {
    const fetchImpl = vi.fn(async () => new Response("src: url(https://evil.example/a.woff2)"));
    await expect(createFontLoader(fetchImpl as any)("Bangers", 400)).rejects.toThrow(/Bangers/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a failed load can be retried", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 502 }));
    const load = createFontLoader(fetchImpl as any);
    await expect(load("Bangers", 400)).rejects.toThrow();
    await expect(load("Bangers", 400)).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
