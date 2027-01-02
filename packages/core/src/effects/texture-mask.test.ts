/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// A layer's texture goes on the layer's own pixels, not its box.
import { describe, it, expect } from "vitest";
import { presetPath } from "../preset-path.js";
import { layerTextureMask } from "./texture-mask.js";

describe("layerTextureMask", () => {
  it("an SVG layer is masked by its own markup, stretched to the box", () => {
    const m = layerTextureMask({ type: "svg", svg: '<svg viewBox="0 0 10 10"><path d="M0 0h10"/></svg>' })!;
    expect(m.image.startsWith('url("data:image/svg+xml;charset=utf-8,%3Csvg')).toBe(true);
    expect(m.image).not.toContain('"/>'); // the markup is encoded, so it cannot close the url("…")
    expect(m.size).toBe("100% 100%");
  });

  it("an image layer is masked by its picture with the same fit", () => {
    expect(layerTextureMask({ type: "image", image: "data:image/png;base64,AAA", fit: "contain" })).toEqual({ image: 'url("data:image/png;base64,AAA")', size: "contain" });
    expect(layerTextureMask({ type: "image", image: "blob:http://x/1" })!.size).toBe("cover");
    expect(layerTextureMask({ type: "image", image: "blob:http://x/1", fit: "fill" })!.size).toBe("100% 100%");
  });

  it("an image source that could break out of url() gets no mask", () => {
    expect(layerTextureMask({ type: "image", image: 'data:image/png;base64,A")' })).toBeNull();
    expect(layerTextureMask({ type: "image", image: "javascript:alert(1)" })).toBeNull();
    expect(layerTextureMask({ type: "image", image: "http://insecure/x.png" })).toBeNull();
  });

  it("shapes and containers keep the box (it is their silhouette)", () => {
    expect(layerTextureMask({ type: "geo" })).toBeNull();
    expect(layerTextureMask({ type: "container" })).toBeNull();
    expect(layerTextureMask({ type: "svg", svg: "not svg" })).toBeNull();
  });

  // 10 Dec 2026: a blurred circle got its grain as a sharp rectangle in the editor and the player.
  it("a geometric shape is masked by its silhouette, not its box", () => {
    const m = layerTextureMask({ type: "shape", geoShape: "circle", width: 200, height: 100 })!;
    const svg = decodeURIComponent(m.image.slice('url("data:image/svg+xml;charset=utf-8,'.length, -2));
    expect(svg).toContain('viewBox="0 0 200 100"');
    expect(svg).toMatch(/<path d="M/);
    expect(m.size).toBe("100% 100%");
  });

  // 1 Jan 2027: a picture over a heart left a strip of it bare; the mask was another drawing of a heart.
  it.each(["heart", "star", "arch", "drop"])("a %s is masked by the very path it is drawn with", (geoShape) => {
    const m = layerTextureMask({ type: "shape", geoShape, width: 300, height: 200 })!;
    expect(decodeURIComponent(m.image)).toContain(`<path d="${presetPath(geoShape, 300, 200)!.d}"/>`);
  });

  it("a rectangle keeps its box, and a line or an unknown shape gets no mask", () => {
    expect(layerTextureMask({ type: "shape", geoShape: "rectangle", width: 200, height: 100 })).toBeNull();
    expect(layerTextureMask({ type: "shape", geoShape: "line", width: 200, height: 100 })).toBeNull();
    expect(layerTextureMask({ type: "shape", geoShape: "nope", width: 200, height: 100 })).toBeNull();
    expect(layerTextureMask({ type: "shape", geoShape: "circle" })).toBeNull();
  });

  // 13 Dec 2026: a heart converted to a path got its grain over the whole box.
  it("a free path is masked by the path, in its own viewBox, stretched to the box", () => {
    const m = layerTextureMask({ type: "geo", svgPath: "M 50 10 L 90 90 L 10 90 Z", svgViewBox: "0 0 100 100", width: 200, height: 300 })!;
    const svg = decodeURIComponent(m.image.slice('url("data:image/svg+xml;charset=utf-8,'.length, -2));
    expect(svg).toContain('viewBox="0 0 100 100"');
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain('<path d="M 50 10 L 90 90 L 10 90 Z"/>');
    expect(m.size).toBe("100% 100%");
  });

  it("a catalogue shape wins over a path, and a path that is not path data gets no mask", () => {
    const circle = layerTextureMask({ type: "shape", geoShape: "circle", svgPath: "M0 0L1 1Z", width: 200, height: 100 })!;
    expect(decodeURIComponent(circle.image)).toContain('viewBox="0 0 200 100"');
    expect(layerTextureMask({ type: "geo", svgPath: '"/><script>', width: 200, height: 100 })).toBeNull();
    expect(layerTextureMask({ type: "geo", svgPath: "M0 0L10 10Z", svgViewBox: "bad", width: 200, height: 100 })!.image).toContain(encodeURIComponent('viewBox="0 0 100 100"'));
  });
});
