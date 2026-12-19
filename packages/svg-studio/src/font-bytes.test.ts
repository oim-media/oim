/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it, vi } from "vitest";
import { fetchFontTtf } from "./font-bytes";

const css = (src: string) => `@font-face { font-family: 'Inter'; src: url(${src}) format('truetype'); }`;

describe("fetchFontTtf", () => {
  it("reads the TTF that Google's CSS names", async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const fetchImpl = vi.fn(async (url: string) =>
      url.startsWith("https://fonts.googleapis.com/css2?family=Inter:wght@700")
        ? new Response(css("https://fonts.gstatic.com/s/inter/v1/a.ttf"))
        : url === "https://fonts.gstatic.com/s/inter/v1/a.ttf" ? new Response(bytes) : new Response("", { status: 404 }));
    expect(new Uint8Array(await fetchFontTtf("Inter", 700, fetchImpl as any))).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("refuses a CSS with no TTF, naming the family", async () => {
    const fetchImpl = async () => new Response(css("https://fonts.gstatic.com/s/inter/v1/a.woff2"));
    await expect(fetchFontTtf("Inter", 700, fetchImpl as any)).rejects.toThrow(/Inter/);
  });

  it("refuses an HTTP error, naming the family", async () => {
    const fetchImpl = async () => new Response("", { status: 400 });
    await expect(fetchFontTtf("Inter", 700, fetchImpl as any)).rejects.toThrow(/Inter/);
  });

  it("only follows TTF links on Google's font host", async () => {
    const fetchImpl = async () => new Response(css("https://evil.example/a.ttf"));
    await expect(fetchFontTtf("Inter", 700, fetchImpl as any)).rejects.toThrow(/Inter/);
  });
});
