/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { paintColors } from "@oim-media/core/v2";
import { describe, expect, it, vi } from "vitest";
import { TEXTURE_CATALOG } from "../../../core/src/effects/catalog.js";
import { applyTextureEffect, textureMaskOf } from "./texture.js";

const ctx = (text: boolean) => ({ text, under: { kind: "color", value: "#ff0000" }, colors: paintColors({}), lineHeight: 1.2, mask: { type: text ? "text" : "shape" }, len: (px: number) => `${px / 10}cqw` });

describe("applyTextureEffect", () => {
  it("a shape gets an overlay of the catalogue tile, scaled in the painter's lengths, blended and as strong as its intensity", () => {
    const el = document.createElement("div");
    const def = TEXTURE_CATALOG["vintage-paper"];
    const spy = vi.spyOn(def, "getDataUri");
    applyTextureEffect(el, { kind: "texture", preset: "vintage-paper", intensity: 40, blend: "multiply", scale: 2 }, ctx(false));
    const overlay = el.querySelector<HTMLElement>(".oim-effect-texture")!;
    expect(overlay.style.opacity).toBe("0.4");
    expect(overlay.style.mixBlendMode).toBe("multiply");
    expect(overlay.style.backgroundSize).toBe(`${(def.tileWidth * 2) / 10}cqw ${(def.tileHeight * 2) / 10}cqw`);
    spy.mockRestore();
  });

  it("a text takes the tile inside its glyphs, over its own colour", () => {
    const el = document.createElement("div");
    applyTextureEffect(el, { kind: "texture", preset: "halftone-dots" }, ctx(true));
    expect(el.children.length).toBe(0);
    expect(el.style.backgroundImage).toContain("linear-gradient(");
    expect(el.style.color).toBe("transparent");
  });

  describe("with the author's picture", () => {
    const image = { src: "data:image/webp;base64,AAAA", width: 200, height: 100 };

    it("a shape repeats it at its own size, multiplied and at full strength unless told otherwise", () => {
      const el = document.createElement("div");
      applyTextureEffect(el, { kind: "texture", preset: "nope", scale: 2, image }, ctx(false));
      const { style } = el.querySelector<HTMLElement>(".oim-effect-texture")!;
      expect(style.backgroundImage).toBe(`url("${image.src}")`);
      expect([style.backgroundSize, style.backgroundRepeat, style.mixBlendMode, style.opacity]).toEqual(["40cqw 20cqw", "repeat", "multiply", "1"]);
    });

    it("a text takes it inside its glyphs, as strong as its intensity", () => {
      const el = document.createElement("div");
      applyTextureEffect(el, { kind: "texture", preset: "fine-noise", intensity: 30, image }, ctx(true));
      expect(decodeURIComponent(el.style.backgroundImage)).toMatch(/viewBox="0 0 200 100"><image href="data:image\/webp;base64,AAAA"[^>]*opacity="0.3"/);
      expect(el.style.backgroundSize).toBe("20cqw 10cqw, 100% 100%");
    });

    it("anything but a picture inside the file is not fetched: the preset is painted", () => {
      for (const src of ["https://example.com/a.png", 'data:image/png;base64,AA") , url("https://example.com/a.png', "data:image/svg+xml;base64,AAAA"]) {
        const el = document.createElement("div");
        applyTextureEffect(el, { kind: "texture", preset: "halftone-dots", image: { ...image, src } }, ctx(false));
        const { backgroundImage } = el.querySelector<HTMLElement>(".oim-effect-texture")!.style;
        expect(backgroundImage).toContain("data:image/svg+xml;utf8,");
        expect(backgroundImage).not.toContain("example.com");
      }
    });
  });

  it("an unknown preset paints nothing", () => {
    const el = document.createElement("div");
    applyTextureEffect(el, { kind: "texture", preset: "nope" } as never, ctx(false));
    expect(el.children.length).toBe(0);
  });
});

describe("textureMaskOf", () => {
  const box = { x: 0, y: 0, width: 200, height: 300 };
  const path = { kind: "paths" as const, viewBox: [0, 0, 100, 100], paths: [{ d: "M 50 10 L 90 90 L 10 90 Z" }] };

  it("a filled free path keeps its grain inside the path", () => {
    expect(textureMaskOf({ type: "shape", box, geometry: path, fills: [{ kind: "color", value: "#f00" }] } as never)).toEqual({
      type: "shape", width: 200, height: 300, svgPath: "M 50 10 L 90 90 L 10 90 Z", svgViewBox: "0 0 100 100",
    });
  });

  it("a drawing that brings its own colours keeps its grain on the paths it paints", () => {
    const drawing = { kind: "paths", viewBox: [0, 0, 80, 84], paths: [{ d: "M4 3L76 3L76 81L4 81Z", fill: "#ffffff" }, { d: "M0 0L80 84", stroke: { color: "#ff0000", width: 2 } }] };
    const mask = textureMaskOf({ type: "shape", box, geometry: drawing } as never);
    expect(mask.svg).toContain("M4 3L76 3L76 81L4 81Z");
    expect(mask.svg).toContain('viewBox="0 0 80 84"');
  });

  it("a path with no fill is an open stroke: its grain stays on the box", () => {
    expect(textureMaskOf({ type: "shape", box, geometry: path } as never)).toEqual({ type: "shape", width: 200, height: 300 });
  });

  it("a photo goes by its own pixels; an opaque one that fills its box, and one that is not in the file, by the box", () => {
    const png = "data:image/png;base64,aGk=";
    const photo = (fit?: string) => ({ type: "image", box, image: { src: png, fit } }) as never;
    expect(textureMaskOf(photo("contain"), png)).toEqual({ type: "image", width: 200, height: 300, image: png, fit: "contain" });
    expect(textureMaskOf(photo(), "data:image/jpeg;base64,aGk=")).not.toHaveProperty("image");
    expect(textureMaskOf(photo("contain"), "data:image/jpeg;base64,aGk=")).toHaveProperty("image");
    expect(textureMaskOf(photo(), "https://example.com/a.png")).not.toHaveProperty("image");
  });

  it("the mask of a zoomed photo takes its crop, and the tile keeps its size", () => {
    const el = document.createElement("div");
    const image = "data:image/png;base64,aGk=";
    applyTextureEffect(el, { kind: "texture", preset: "vintage-paper", image: { src: image, width: 10, height: 10 } }, { ...ctx(false), mask: { type: "image", image }, crop: { x: 20, y: 80, zoom: 2 } });
    const overlay = el.querySelector<HTMLElement>(".oim-effect-texture")!;
    const inner = overlay.firstElementChild as HTMLElement;
    expect([overlay.style.transform, overlay.style.transformOrigin]).toEqual(["scale(2)", "20% 80%"]);
    expect([inner.style.transform, inner.style.transformOrigin]).toEqual(["scale(0.5)", "20% 80%"]);
    expect(overlay.style.backgroundImage).toBe("");
    expect(inner.style.backgroundImage).toContain("url(");
  });

  it("a preset goes by name, and a layer that is not a shape by its box", () => {
    expect(textureMaskOf({ type: "shape", box, geometry: { kind: "preset", name: "heart" } } as never)).toMatchObject({ geoShape: "heart" });
    expect(textureMaskOf({ type: "image", box } as never)).toEqual({ type: "image", width: 200, height: 300 });
  });
});
