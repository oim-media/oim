/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi } from "vitest";
import { readEmbeddedFonts, registerEmbeddedFonts, embeddedFontFamily } from "./fonts";

const WOFF2 = btoa("wOF2" + "x".repeat(40));
const entry = (changes: Record<string, unknown> = {}) => ({
  family: "Lora", name: "oim-3f9a1c2b-Lora", weight: 700, style: "italic", format: "woff2", data: WOFF2, ...changes,
});

describe("readEmbeddedFonts", () => {
  it("returns the valid entries", () => {
    expect(readEmbeddedFonts({ fonts: [entry()] })).toHaveLength(1);
  });

  it("ignores an entry whose format, name, style or content does not match", () => {
    const malas = [
      entry({ format: "ttf" }),
      entry({ name: "Lora" }),
      entry({ style: "oblique" }),
      entry({ data: btoa("NOPE" + "x".repeat(40)) }),
      entry({ weight: 50 }),
    ];
    expect(readEmbeddedFonts({ fonts: malas })).toEqual([]);
  });

  it("drops data that breaks out of the url() after a valid header", () => {
    const injected = entry({ data: WOFF2 + ") , url(https://evil.example/x.woff2" });
    expect(readEmbeddedFonts({ fonts: [injected] })).toEqual([]);
  });

  it("drops data with whitespace, a quote or a semicolon inside the base64", () => {
    const at = (i: number, c: string) => WOFF2.slice(0, i) + c + WOFF2.slice(i + 1);
    const malas = [" ", "\n", "'", '"', ";"].map((c) => entry({ data: at(20, c) }));
    expect(readEmbeddedFonts({ fonts: malas })).toEqual([]);
  });

  it("drops data whose length is not a multiple of 4", () => {
    expect(readEmbeddedFonts({ fonts: [entry({ data: WOFF2 + "A" })] })).toEqual([]);
  });

  it("drops data with an = in the middle", () => {
    const eq = WOFF2.slice(0, 20) + "=" + WOFF2.slice(21);
    expect(readEmbeddedFonts({ fonts: [entry({ data: eq })] })).toEqual([]);
  });

  it("accepts valid base64 with trailing padding", () => {
    const padded = btoa("wOF2" + "x".repeat(39));
    expect(padded.endsWith("==")).toBe(true);
    expect(readEmbeddedFonts({ fonts: [entry({ data: padded })] })).toHaveLength(1);
  });

  it("1.27.0: takes woff, whose content must start wOFF", () => {
    const woff = entry({ format: "woff", data: btoa("wOFF" + "x".repeat(40)) });
    expect(readEmbeddedFonts({ fonts: [woff] })).toEqual([expect.objectContaining({ format: "woff" })]);
    expect(readEmbeddedFonts({ fonts: [entry({ format: "woff" })] })).toEqual([]);
  });

  it("without fonts it returns nothing", () => {
    expect(readEmbeddedFonts({ slots: [] })).toEqual([]);
  });
});

describe("registerEmbeddedFonts", () => {
  it("registers each variant with its internal name and its weight and style", async () => {
    const add = vi.fn();
    const make = vi.fn((name: string, _src: string, desc: any) => ({ name, desc, load: async () => {} }) as any);
    const map = await registerEmbeddedFonts(readEmbeddedFonts({ fonts: [entry()] }), { add } as any, make);
    expect(make).toHaveBeenCalledWith("oim-3f9a1c2b-Lora", expect.stringContaining("data:font/woff2;base64,"), { weight: "700", style: "italic" });
    expect(add).toHaveBeenCalledTimes(1);
    expect(map.get("Lora")).toBe("oim-3f9a1c2b-Lora");
  });

  it("registers a woff with its own MIME type", async () => {
    const make = vi.fn((name: string) => ({ name, load: async () => {} }) as any);
    const fonts = readEmbeddedFonts({ fonts: [entry({ format: "woff", data: btoa("wOFF" + "x".repeat(40)) })] });
    await registerEmbeddedFonts(fonts, { add: vi.fn() } as any, make);
    expect(make).toHaveBeenCalledWith("oim-3f9a1c2b-Lora", expect.stringContaining("data:font/woff;base64,"), expect.anything());
  });

  it("a font that does not load is left out and its layer falls back to Google", async () => {
    const make = vi.fn(() => ({ load: async () => { throw new Error("rota"); } }) as any);
    const map = await registerEmbeddedFonts(readEmbeddedFonts({ fonts: [entry()] }), { add: vi.fn() } as any, make);
    expect(map.size).toBe(0);
  });

  it("registers a variant once per page, however many players mount it", async () => {
    const add = vi.fn();
    const make = vi.fn((name: string) => ({ name, load: async () => {} }) as any);
    const fonts = { add } as any;
    const entries = readEmbeddedFonts({ fonts: [entry()] });
    await registerEmbeddedFonts(entries, fonts, make);
    const map = await registerEmbeddedFonts(entries, fonts, make);
    expect(make).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledTimes(1);
    expect(map.get("Lora")).toBe("oim-3f9a1c2b-Lora");
  });

  it("tries a variant again after it failed to load", async () => {
    const fonts = { add: vi.fn() } as any;
    const entries = readEmbeddedFonts({ fonts: [entry()] });
    await registerEmbeddedFonts(entries, fonts, () => ({ load: async () => { throw new Error("rota"); } }) as any);
    const map = await registerEmbeddedFonts(entries, fonts, (name: string) => ({ name, load: async () => {} }) as any);
    expect(map.get("Lora")).toBe("oim-3f9a1c2b-Lora");
  });
});

describe("embeddedFontFamily", () => {
  it("puts the internal name first and the real family as fallback", () => {
    expect(embeddedFontFamily("Lora", new Map([["Lora", "oim-3f9a1c2b-Lora"]]))).toBe("'oim-3f9a1c2b-Lora', 'Lora', sans-serif");
  });

  it("a non-embedded family returns null", () => {
    expect(embeddedFontFamily("Inter", new Map())).toBeNull();
  });
});
