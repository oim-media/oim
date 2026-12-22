/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Text, geometry, SVG, animations, mask and variables.
import { describe, expect, it } from "vitest";
import { documentSchema } from "../schema.js";
import { upgrade } from "../upgrade.js";
import { svgToPaths } from "./svg-paths.js";

type Extra = { content?: unknown; root?: object; slot?: object };
const doc = (style: object, type = "geo", extra: Extra = {}) => ({
  oim: "1.27.9",
  canvas: { natural_width: 1000, natural_height: 1000 },
  languages: ["es", "en"],
  slots: [{ id: "a", type, position: [0, 0], content: extra.content, style: { width: 10, height: 10, ...style }, ...extra.slot }],
  ...extra.root,
});
const run = (style: object, type?: string, extra?: Extra) => upgrade(doc(style, type, extra));
const layer = (style: object, type?: string, extra?: Extra) => run(style, type, extra).document.layers[1];
const valid = (style: object, type?: string, extra?: Extra) => {
  const parsed = documentSchema.safeParse(run(style, type, extra).document);
  return parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
};

describe("text", () => {
  it("content is always a map by language", () => {
    expect(layer({}, "text", { content: { es: "Hola", en: "Hello" } }).text?.content).toEqual({ es: "Hola", en: "Hello" });
    expect(layer({}, "text", { content: "Hola" }).text?.content).toEqual({ es: "Hola" });
  });

  it("font: family, size in canvas units, weight and italic; the defaults are not written", () => {
    expect(layer({ fontFamily: "Inter", fontSize: "6.4cqw", fontWeight: 700, fontStyle: "italic" }, "text").text?.font).toEqual({
      family: "Inter", size: 64, weight: 700, italic: true,
    });
    expect(layer({ fontFamily: "Inter", fontWeight: 400, fontStyle: "normal" }, "text").text?.font).toEqual({ family: "Inter" });
    expect(layer({ fontWeight: "700" }, "text").text?.font).toEqual({ weight: 700 });
  });

  // Ruling (13 Nov): retired in 1.5.0, the player ignores them, so they carry nothing.
  it("the retired bold, italic and underline flags paint nothing", () => {
    expect(layer({ bold: true, italic: true, underline: true }, "text").text).toEqual({ content: {} });
  });

  it("alignment comes from textAlign or the layer's align; left is the default", () => {
    expect(layer({ textAlign: "center" }, "text").text?.align).toBe("center");
    expect(layer({}, "text", { slot: { align: "right" } }).text?.align).toBe("right");
    expect(layer({ textAlign: "left" }, "text").text).not.toHaveProperty("align");
  });

  it("spacing, transform, decoration and width: only what differs from the default", () => {
    expect(layer({ lineHeight: 1.3, letterSpacing: "2px", textTransform: "uppercase", textDecoration: "none", maxWidth: "50.0cqw" }, "text").text).toEqual({
      content: {}, lineHeight: 1.3, letterSpacing: 2, transform: "uppercase", maxWidth: 500,
    });
  });

  // Ruling (13 Nov): a bare number was invalid CSS in 1.x and painted no spacing
  // (golden background-pattern-order), so it carries none into 2.0.
  it("a letterSpacing with no unit painted nothing, and carries nothing", () => {
    expect(layer({ letterSpacing: 24 }, "text").text).not.toHaveProperty("letterSpacing");
  });

  it("a size per language becomes an exception by mode; the main language is the value", () => {
    expect(layer({ fontSize: "6cqw", fontSizes: { en: "5cqw", ja: "6cqw" } }, "text").text?.font?.size).toEqual({ value: 60, modes: { en: 50 } });
    expect(layer({ fontSize: "6cqw", fontSizes: { es: "8cqw" } }, "text").text?.font?.size).toBe(80);
    expect(layer({ maxWidth: "90cqw", maxWidths: { en: "70cqw" } }, "text").text?.maxWidth).toEqual({ value: 900, modes: { en: 700 } });
  });

  it("marks and runs travel as they are", () => {
    const marks = { accent: { color: "#A83214", italic: true } };
    const textRuns = { es: { fontSize: 148, lineHeight: 136.2, lines: [{ text: "HOLA", width: 400, yOffset: 0 }] } };
    const text = layer({ marks, textRuns }, "text").text;
    expect(text?.marks).toEqual(marks);
    expect(text?.runs).toEqual(textRuns);
    expect(valid({ marks, textRuns }, "text")).toEqual([]);
  });

  it("artistic text is a text with an artistic block", () => {
    const text = layer({ artisticPreset: "retro-wave-3d", curveType: "arc", curveAmount: 24, extrusionDepth: 10, extrusionAngle: 135, extrusionColor: "#e76f51", extrusionShading: true }, "artistic-text", { content: { es: "RETRO" } });
    expect(text.type).toBe("text");
    expect(text.text?.artistic).toEqual({ preset: "retro-wave-3d", curve: { type: "arc", amount: 24 }, extrusion: { depth: 10, angle: 135, color: "#e76f51", shading: true } });
    expect(layer({ curveType: "arc", curveAmount: 0 }, "artistic-text").text?.artistic).toEqual({});
  });

  it("typography on a layer that is not a text is noise: dropped, not reported", () => {
    const result = run({ fontFamily: "Inter", fontSize: "1.4815cqw", textAlign: "left", textDecoration: "none", fontStyle: "normal", fontWeight: 400, maxWidth: "93cqw" }, "geo", { slot: { align: "left" } });
    expect(result.document.layers[1]).not.toHaveProperty("text");
    expect(result.unhandled).toEqual([]);
  });
});

describe("svgToPaths", () => {
  const lucide = '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="lucide" aria-hidden="true"><path d="M12 3v18"/><circle cx="12" cy="12" r="3"/></svg>';

  it("reads an outline icon: stroke inherited from the root, no fill", () => {
    const result = svgToPaths(lucide);
    expect(result).toEqual({
      ok: true,
      value: {
        viewBox: [0, 0, 24, 24],
        paths: [
          { d: "M12 3v18", stroke: "currentColor", strokeWidth: 1.5, cap: "round", join: "round" },
          { d: "M9 12A3 3 0 1 0 15 12A3 3 0 1 0 9 12Z", stroke: "currentColor", strokeWidth: 1.5, cap: "round", join: "round" },
        ],
      },
    });
  });

  it("a filled path with no fill attribute is black, as SVG says", () => {
    const result = svgToPaths('<svg viewBox="0 0 10 10"><path d="M0 0h10v10z" fill-rule="evenodd"/></svg>');
    expect(result.ok && result.value.paths).toEqual([{ d: "M0 0h10v10z", fill: "black", fillRule: "evenodd" }]);
  });

  it("basic shapes become path data", () => {
    const d = (xml: string) => {
      const result = svgToPaths(`<svg viewBox="0 0 10 10">${xml}</svg>`);
      return result.ok ? result.value.paths.map((p) => p.d) : result.reason;
    };
    expect(d('<rect x="1" y="2" width="4" height="3"/>')).toEqual(["M1 2H5V5H1Z"]);
    expect(d('<rect width="4" height="4" rx="1"/>')).toEqual(["M1 0H3A1 1 0 0 1 4 1V3A1 1 0 0 1 3 4H1A1 1 0 0 1 0 3V1A1 1 0 0 1 1 0Z"]);
    expect(d('<ellipse cx="5" cy="5" rx="2" ry="1"/>')).toEqual(["M3 5A2 1 0 1 0 7 5A2 1 0 1 0 3 5Z"]);
    expect(d('<line x1="0" y1="0" x2="4" y2="4"/>')).toEqual(["M0 0L4 4"]);
    expect(d('<polygon points="0,0 4,0 2,3"/>')).toEqual(["M0 0L4 0L2 3Z"]);
    expect(d('<polyline points="0,0 4,0 2,3"/>')).toEqual(["M0 0L4 0L2 3"]);
  });

  it("a group passes its transform and its paint to its children", () => {
    const result = svgToPaths('<svg viewBox="0 0 10 10"><g transform="translate(2 3)" fill="#f00"><g transform="scale(2)"><path d="M0 0h1"/></g></g><path d="M0 0h2"/></svg>');
    expect(result.ok && result.value.paths).toEqual([
      { d: "M0 0h1", fill: "#f00", transform: [2, 0, 0, 2, 2, 3] },
      { d: "M0 0h2", fill: "black" },
    ]);
  });

  it("the size, when there is no viewBox and it is in units", () => {
    const sized = svgToPaths('<svg width="24" height="12"><path d="M0 0h1"/></svg>');
    expect(sized.ok && sized.value.viewBox).toEqual([0, 0, 24, 12]);
    expect(svgToPaths('<svg width="100%" height="100%"><path d="M0 0h1"/></svg>')).toEqual({ ok: false, reason: "the <svg> declares no viewBox nor a size in units" });
  });

  it("title and desc are skipped; comments too", () => {
    const result = svgToPaths('<?xml version="1.0"?><!-- x --><svg viewBox="0 0 1 1"><title>Sun <b>x</b></title><path d="M0 0h1"/></svg>');
    expect(result.ok && result.value.paths).toHaveLength(1);
  });

  it.each([
    ['<svg viewBox="0 0 1 1"><text>hi</text></svg>', "nothing could be drawn: SVG text is not drawn; convert it to outlines with oim_create_vector_lettering"],
    ['<svg viewBox="0 0 1 1"><filter id="f"/></svg>', "nothing to draw"],
    ['<svg viewBox="0 0 1 1"><use href="#a"/></svg>', "nothing to draw"],
    ['<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>', "nothing could be drawn: <script> is not drawn"],
    ['<svg viewBox="0 0 1 1"><path d="M0 0h1" fill="url(#g)"/></svg>', "nothing could be drawn: fill uses #g, which is not a gradient that can be read"],
    ['<svg viewBox="0 0 1 1"><g transform="warp(3)"><path d="M0 0h1"/></g></svg>', 'nothing could be drawn: the transform "warp(3)" cannot be read'],
    ['<svg viewBox="0 0 1 1"></svg>', "nothing to draw"],
    ["<div/>", "the root element is not <svg>"],
    ["", "not an SVG string"],
  ])("refuses %s", (xml, reason) => {
    expect(svgToPaths(xml)).toEqual({ ok: false, reason });
  });

  it("reads a style attribute, and an event handler never reaches the drawing (spec 16 Dec: the door rebuilds, it does not filter)", () => {
    expect(svgToPaths('<svg viewBox="0 0 1 1"><path d="M0 0" style="fill:red"/></svg>')).toEqual({ ok: true, value: { viewBox: [0, 0, 1, 1], paths: [{ d: "M0 0", fill: "red" }] } });
    expect(JSON.stringify(svgToPaths('<svg viewBox="0 0 1 1" onload="x()"><path d="M0 0h1"/></svg>'))).not.toContain("x()");
  });
});

describe("geometry, corners and images", () => {
  it("the named figures: three have their own kind, the rest are presets", () => {
    expect(layer({ geoShape: "rectangle" }).geometry).toEqual({ kind: "rect" });
    expect(layer({ geoShape: "circle" }).geometry).toEqual({ kind: "ellipse" });
    expect(layer({ geoShape: "line" }).geometry).toEqual({ kind: "line" });
    expect(layer({ geoShape: "star" }).geometry).toEqual({ kind: "preset", name: "star" });
    // Ruling (13 Nov): the 1.x player ignored geoType and painted the box.
    expect(layer({ geoType: "triangle" }).geometry).not.toEqual({ kind: "preset", name: "triangle" });
    expect(layer({}).geometry).toEqual({ kind: "rect" });
  });

  it("a custom figure keeps its path and view box", () => {
    expect(layer({ geoShape: "custom", svgPath: "M12 2L22 22H2Z", svgViewBox: "0 0 24 24" }).geometry).toEqual({
      kind: "paths", viewBox: [0, 0, 24, 24], paths: [{ d: "M12 2L22 22H2Z" }],
    });
  });

  it("a custom path keeps the editable points it was drawn from, and drops a malformed set", () => {
    const network = {
      vertices: [{ x: 0, y: 0, cornerRadius: 4 }, { x: 24, y: 0 }, { x: 12, y: 20, mirror: "none" }],
      segments: [{ start: 0, end: 1, tangentStart: [0, 0], tangentEnd: [0, 0] }, { start: 1, end: 2, tangentStart: [0, 0], tangentEnd: [0, 0] }],
    };
    const style = { geoShape: "custom", svgPath: "M0 0L24 0L12 20", svgViewBox: "0 0 24 24", pathNetwork: network };
    expect(layer(style).geometry).toEqual({ kind: "paths", viewBox: [0, 0, 24, 24], paths: [{ d: "M0 0L24 0L12 20" }], network });
    expect(valid(style)).toEqual([]);
    const broken = { ...network, segments: [{ start: 0, end: 9, tangentStart: [0, 0], tangentEnd: [0, 0] }] };
    expect(layer({ ...style, pathNetwork: broken }).geometry).not.toHaveProperty("network");
  });

  // The editor draws a path with no view box in the layer's own pixels.
  it("a custom path without a view box is drawn in the box's pixels", () => {
    const slot = { slot: { width_px: 300, height_px: 420 } };
    const size = { width: "300px", height: "420px" };
    expect(layer({ ...size, geoShape: "custom", svgPath: "M 0,0 L 300,420 Z" }, "geo", slot).geometry).toEqual({
      kind: "paths", viewBox: [0, 0, 300, 420], paths: [{ d: "M 0,0 L 300,420 Z" }],
    });
  });

  // Only the canvas background tiles its raw SVG: an icon with fillColor transparent paints no fill (flyer_cafe cup).
  it("an SVG icon with a transparent fill is no pattern", () => {
    expect(layer({ svgRawXml: '<svg viewBox="0 0 24 24"><path d="M3 10h14"/></svg>', fillColor: "transparent" }, "svg")).not.toHaveProperty("fills");
  });

  it("the canvas background's drawing becomes its pattern's tile, on a plain rect", () => {
    const xml = '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="4" fill="#ff0000"/></svg>';
    const bg = layer({ svgRawXml: xml, backgroundType: "pattern", backgroundPatternColor: "#ff0000", backgroundPatternBgColor: "#ffffff" }, "svg", { slot: { id: "background-pattern-slot" } });
    expect(bg.geometry).toEqual({ kind: "rect" });
    const paint = bg.fills?.[0] as { pattern: { tile?: { viewBox: number[]; paths: unknown[] } } };
    expect(paint.pattern.tile?.viewBox).toEqual([0, 0, 20, 20]);
    expect(paint.pattern.tile?.paths.length).toBe(1);
    expect(valid({ svgRawXml: xml, backgroundType: "pattern", backgroundPatternColor: "#ff0000" }, "svg", { slot: { id: "background-pattern-slot" } })).toEqual([]);
    // Any other SVG with a pattern is an icon: the fill is cut to its paths.
    const icon = layer({ svgRawXml: xml, fillType: "pattern", fillPatternType: "dots" }, "svg");
    expect(icon.geometry?.kind).toBe("paths");
    expect((icon.fills?.[0] as { pattern: object }).pattern).not.toHaveProperty("tile");
  });

  it("an SVG layer becomes paths, from svgRawXml or from its content", () => {
    const xml = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 1a2 2 0 0 1 2 2"/></svg>';
    const expected = { kind: "paths", viewBox: [0, 0, 24, 24], paths: [{ d: "M8 1a2 2 0 0 1 2 2", fill: "currentColor" }] };
    expect(layer({ svgRawXml: xml }, "svg").geometry).toEqual(expected);
    expect(layer({}, "svg", { content: { "*": xml } }).geometry).toEqual(expected);
    expect(valid({ svgRawXml: xml }, "svg")).toEqual([]);
  });

  it("an SVG layer draws its content, not svgRawXml: 1.x painted the content (flyer_cafe cup)", () => {
    const raw = '<svg viewBox="0 0 24 24" stroke-width="1.5"><path d="M3 10h14"/></svg>';
    const content = '<svg viewBox="0 0 24 24" stroke-width="1.5"><path d="M3 10h14" stroke="#c84b31" stroke-width="2"/></svg>';
    const paths = layer({ svgRawXml: raw }, "svg", { content: { "*": content } }).geometry.paths;
    expect(paths[0]).toMatchObject({ stroke: "#c84b31", strokeWidth: 2 });
  });

  it("an icon whose exported markup bakes its gradient or pattern falls back to its original SVG (cards, 16 Nov)", () => {
    const raw = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 10h14"/></svg>';
    const baked = '<svg viewBox="0 0 24 24"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient></defs><path d="M3 10h14" fill="url(#g)"/></svg>';
    const fillGradient = "linear-gradient(135deg, #FDE68A 0%, #D97706 100%)";
    const icon = layer({ svgRawXml: raw, fillType: "gradient", fillGradient }, "svg", { content: { "*": baked } });
    expect(icon.geometry).toEqual({ kind: "paths", viewBox: [0, 0, 24, 24], paths: [{ d: "M3 10h14", fill: "currentColor" }] });
    expect(icon.fills[0].kind).toBe("gradient");
  });

  it("a custom SVG with internal <defs><linearGradient> preserves its per-path gradients in v2", () => {
    const xml = '<svg viewBox="0 0 1280 960"><defs><linearGradient id="b0" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#05060F"/><stop offset="100%" stop-color="#FF4E68" stop-opacity="0.9"/></linearGradient></defs><rect x="0" y="0" width="128" height="960" fill="url(#b0)"/></svg>';
    const g = layer({ svgRawXml: xml }, "svg").geometry;
    expect(g).toEqual({
      kind: "paths",
      viewBox: [0, 0, 1280, 960],
      paths: [
        {
          d: "M0 0H128V960H0Z",
          fillGradient: {
            type: "linear",
            x1: 0,
            y1: 0,
            x2: 0,
            y2: 1,
            stops: [
              { offset: 0, color: "#05060F" },
              { offset: 1, color: "#FF4E68", opacity: 0.9 },
            ],
          },
        },
      ],
    });
    expect(valid({ svgRawXml: xml }, "svg")).toEqual([]);
  });

  it("an SVG referencing an unknown or external url() is still refused", () => {
    const missing = '<svg viewBox="0 0 24 24"><rect width="24" height="24" fill="url(#nope)"/></svg>';
    const external = '<svg viewBox="0 0 24 24"><rect width="24" height="24" fill="url(https://evil.test/g.svg#g)"/></svg>';
    expect(layer({ svgRawXml: missing }, "svg").geometry).toEqual({ kind: "rect" });
    expect(layer({ svgRawXml: external }, "svg").geometry).toEqual({ kind: "rect" });
  });

  it("the decomposed layers win over the raw XML: they carry the edited colours", () => {
    const svgLayers = [{ d: "M0 0h1", fill: "#ff0000", animationType: "none" }, { d: "M0 0v1", stroke: "#00f", strokeWidth: 2 }];
    expect(layer({ svgLayers, svgRawXml: '<svg viewBox="0 0 9 9"><path d="M9 9"/></svg>', svgViewBox: "0 0 16 16" }, "svg").geometry).toEqual({
      kind: "paths", viewBox: [0, 0, 16, 16], paths: [{ d: "M0 0h1", fill: "#ff0000" }, { d: "M0 0v1", stroke: "#00f", strokeWidth: 2 }],
    });
  });

  it("a decomposed path with no paint of its own keeps what the original <svg> gave it (store icon, 15 Nov)", () => {
    const svgLayers = [{ d: "M0 0h1" }, { d: "M0 0v1", fill: "#ff0000" }];
    const raw = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M0 0h1"/><path d="M0 0v1"/></svg>';
    expect(layer({ svgLayers, svgRawXml: raw, svgViewBox: "0 0 24 24" }, "svg").geometry.paths).toEqual([
      { d: "M0 0h1", fill: "currentColor" }, { d: "M0 0v1", fill: "#ff0000" },
    ]);
  });

  it("an SVG layer's resolved content wins over its decomposed layers: the editor writes the colours there", () => {
    const svgLayers = [{ d: "M0 0h1", fillColor: "#ff0000", originalFillColor: "#000" }];
    const content = '<svg viewBox="0 0 24 24"><path d="M0 0h1" fill="#ff0000" stroke="#00ff00" stroke-width="2"/></svg>';
    expect(layer({ svgLayers, svgViewBox: "0 0 24 24" }, "svg", { content: { "*": content } }).geometry.paths).toEqual([
      { d: "M0 0h1", fill: "#ff0000", stroke: "#00ff00", strokeWidth: 2 },
    ]);
  });

  it("an SVG outside the profile keeps its layer and says why", () => {
    const result = run({ svgRawXml: '<svg viewBox="0 0 1 1"><text>hi</text></svg>' }, "svg");
    expect(result.document.layers[1].geometry).toEqual({ kind: "rect" });
    expect(result.document.layers[1].box).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    expect(result.unhandled).toEqual([
      "style.svgRawXml: nothing could be drawn: SVG text is not drawn; convert it to outlines with oim_create_vector_lettering",
    ]);
  });

  it("corners: one number in canvas units, four when they differ, none when zero", () => {
    expect(layer({ borderRadius: "2.5cqw" }).corners).toBe(25);
    expect(layer({ borderRadius: "0.0cqw" })).not.toHaveProperty("corners");
    expect(layer({ borderRadius: 10, borderRadiusTL: 0, borderRadiusBR: 30 }).corners).toEqual([0, 10, 30, 10]);
    // A hollow text: 1.x painted only its stroke, so the letter stays transparent (flyer_drop «07»).
    const hollow = upgrade({ oim: "1.27.9", slots: [{ id: "t", type: "text", position: [0, 0], content: { es: "07" }, style: { fillColor: "transparent", textStrokeColor: "#090a0f", textStrokeWidth: 4 } }] }).document.layers[1];
    expect(hollow.fills).toEqual([{ kind: "color", value: "transparent" }]);
    // The CSS shorthand, as the editor writes per-side corners (asymmetric-borders vector).
    expect(layer({ borderRadius: "10px 25px 50px 0px" }).corners).toEqual([10, 25, 50, 0]);
    expect(layer({ borderRadius: "10px 20px" }).corners).toEqual([10, 20, 10, 20]);
    expect(layer({ borderRadius: "10px 20px 30px" }).corners).toEqual([10, 20, 30, 20]);
    expect(layer({ borderRadius: 10 }, "text")).not.toHaveProperty("corners");
  });

  it("an image: its source from content, fit and crop; cover is the default", () => {
    const crop = { x: 7.1, y: 0, zoom: 3.8 };
    expect(layer({ objectFit: "contain", imageCrop: crop }, "image", { content: { "*": "data:image/png;base64,AA" } }).image).toEqual({
      src: "data:image/png;base64,AA", fit: "contain", crop,
    });
    expect(layer({ objectFit: "cover" }, "image", { content: { "*": "https://cdn.oim.media/demos/crop.png" } }).image).toEqual({ src: "https://cdn.oim.media/demos/crop.png" });
  });

  it("an image with no source of its own points at the PNG of the file", () => {
    expect(layer({}, "image").image).toEqual({ src: "oim:base" });
    expect(layer({}, "image", { content: { es: "" } }).image).toEqual({ src: "oim:base" });
  });

  it("flip is part of the box, on any layer", () => {
    expect(layer({ flipX: true }, "image").box).toMatchObject({ flipX: true });
    expect(layer({ flipY: true }, "geo").box).toMatchObject({ flipY: true });
    expect(layer({ flipX: false }, "geo").box).not.toHaveProperty("flipX");
  });

  it("alternative text and decorative, where the layer admits them", () => {
    expect(layer({ alt: { es: "Foto", en: "Photo" } }, "image").a11y).toEqual({ alt: { es: "Foto", en: "Photo" } });
    expect(layer({ decorative: true }, "svg").a11y).toEqual({ decorative: true });
    expect(layer({ decorative: true }, "text")).not.toHaveProperty("a11y");
  });

  it("empty content on a shape or a group is nothing; it is not reported", () => {
    expect(run({}, "geo", { content: { es: "" } }).unhandled).toEqual([]);
    expect(run({}, "group", { content: {} }).unhandled).toEqual([]);
  });
});

describe("animations, motion and interactions", () => {
  const frames = [{ t: 0, o: 0, y: 35, s: 1, r: 0, x: 0 }, { t: 0.45, o: 0, y: 35, e: [0.16, 1, 0.3, 1] }, { t: 2, o: 1, y: 0 }];

  it("keyframes: one track per property that leaves its rest value, time from 0 to 1", () => {
    expect(layer({ animation: { duration: 2, keyframes: frames } }).animations).toEqual([
      {
        on: "load", repeat: "forever",
        duration: 2000,
        tracks: [
          { property: "opacity", keyframes: [{ t: 0, v: 0 }, { t: 0.225, v: 0, e: [0.16, 1, 0.3, 1] }, { t: 1, v: 1 }] },
          { property: "y", keyframes: [{ t: 0, v: 35 }, { t: 0.225, v: 35, e: [0.16, 1, 0.3, 1] }, { t: 1, v: 0 }] },
        ],
      },
    ]);
    expect(valid({ animation: { duration: 2, keyframes: frames } })).toEqual([]);
  });

  it("keyframes that never leave rest animate nothing", () => {
    expect(layer({ animation: { duration: 2, keyframes: [{ t: 0, o: 1, s: 1 }, { t: 2, o: 1, s: 1 }] } })).not.toHaveProperty("animations");
  });

  // Ruling (13 Nov): what the 1.x player ran wins. A timeline never waited (the
  // delay was the named loop's alone), ran 8 seconds when it said no duration,
  // needed two keyframes, and drew position, scale and rotation at rest on a
  // frame that left them out.
  it("a timeline that says its trigger and repeat keeps them (1.48.0)", () => {
    const kf = [{ t: 0, r: 0 }, { t: 1, r: 90 }];
    const of = (animation: object) => layer({ animation: { duration: 1, keyframes: kf, ...animation } }).animations?.[0];
    expect(of({ trigger: "press", repeat: "once" })).toMatchObject({ on: "press", repeat: "once" });
    expect(of({ trigger: "hover", repeat: "forever" })).toMatchObject({ on: "hover", repeat: "forever" });
    expect(of({ trigger: "action", repeat: "forever" })).toMatchObject({ on: "action", repeat: "forever" });
    expect(of({ repeat: "once" })).toMatchObject({ on: "load", repeat: "once" });
    expect(of({ trigger: "press" })).toEqual(expect.objectContaining({ on: "press" }));
    expect(of({ trigger: "press" })).not.toHaveProperty("repeat"); // older press: plays and resets
  });

  it("a trigger of action plays once when something starts it; the delay belongs to the named loop", () => {
    const anims = layer({ animation: { duration: 1, delay: 0.5, trigger: "action", loop: "pulse", keyframes: [{ t: 0, s: 1 }, { t: 1, s: 2 }] } }).animations;
    expect(anims?.[0]).toMatchObject({ on: "action", duration: 1000 });
    expect(anims?.[0]).not.toHaveProperty("delay");
    expect(anims?.[1]).toEqual({ on: "load", repeat: "forever", preset: "pulse", duration: 1000, delay: 500 });
  });

  it("a timeline as 1.x ran it: 8 seconds unsaid, two keyframes at least, silent frames at rest", () => {
    expect(layer({ animation: { keyframes: [{ t: 0, x: 10 }, { t: 4 }, { t: 8, x: 10, o: 0.5 }] } }).animations).toEqual([
      {
        on: "load", repeat: "forever",
        duration: 8000,
        tracks: [
          // A lone opacity keyframe: from the layer's own value to it.
          { property: "opacity", keyframes: [{ t: 0, v: 1 }, { t: 1, v: 0.5 }] },
          { property: "x", keyframes: [{ t: 0, v: 10 }, { t: 0.5, v: 0 }, { t: 1, v: 10 }] },
        ],
      },
    ]);
    expect(layer({ animation: { duration: 2, keyframes: [{ t: 0, x: 10 }] } })).not.toHaveProperty("animations");
    expect(layer({ animation: { loop: "pulse" } }).animations).toEqual([{ on: "load", repeat: "forever", preset: "pulse", duration: 0 }]);
  });

  it("the named loop and hover presets", () => {
    expect(layer({ animation: { loop: "pulse", hover: "grow", duration: 3 } }).animations).toEqual([
      { on: "load", repeat: "forever", preset: "pulse", duration: 3000 },
      { on: "hover", preset: "grow", duration: 200 },
    ]);
    expect(layer({ animation: { loop: "none", hover: "none" } })).not.toHaveProperty("animations");
  });

  it("raw CSS inside an animation is reported, not carried", () => {
    expect(run({ animation: { custom_loop_css: "x 1s infinite" } }).unhandled).toEqual(["style.animation.custom_loop_css: raw CSS is not carried to 2.0"]);
    expect(run({ cssAnimation: "spin 1s linear infinite" }).unhandled).toEqual(["style.cssAnimation: raw CSS is not carried to 2.0"]);
  });

  it("a text animation is a preset over characters, words or lines", () => {
    expect(layer({ textAnimationType: "fade-chars", textAnimationSpeed: 1.1, textAnimationDelay: 0 }, "text").animations).toEqual([
      { on: "load", target: "chars", preset: "fade-chars", params: { speed: 1.1 }, duration: 0 },
    ]);
    expect(layer({ textAnimationType: "rise-words", textAnimationDelay: 2 }, "text").animations?.[0]).toMatchObject({ target: "words", delay: 2000 });
    expect(layer({ textAnimationType: "typewriter", typewriterCursor: true, textAnimationIntensity: 50 }, "text").animations?.[0].params).toEqual({ intensity: 50, cursor: true });
    // Ruling (13 Nov): the 1.x typewriter drew its cursor unless told not to.
    expect(layer({ textAnimationType: "typewriter", typewriterCursor: false }, "text").animations?.[0].params).toEqual({ cursor: false });
    expect(layer({ textAnimationType: "none" }, "text")).not.toHaveProperty("animations");
    expect(layer({ textAnimationType: "fade-chars" }, "geo")).not.toHaveProperty("animations");
    expect(valid({ textAnimationType: "fade-chars" }, "text")).toEqual([]);
  });

  it("reveal is an entrance", () => {
    expect(layer({ reveal: { effect: "slide-up", duration: 400, easing: [0.22, 1, 0.36, 1] } }).animations).toEqual([
      { on: "enter", preset: "slide-up", duration: 400, easing: [0.22, 1, 0.36, 1] },
    ]);
  });

  // Ruling (13 Nov): what the 1.x player drew wins. It trimmed only the SVG it
  // drew itself, with a stroke width; a trim with no duration was drawn still.
  // Contract (13 Nov): the trim at rest is `geometry.trim`.
  const icon = { content: '<svg viewBox="0 0 10 10"><path d="M0 0h10"/></svg>' };
  it("the drawing of a stroke is a track over trimEnd", () => {
    expect(layer({ strokeWidth: 2, trimStart: 0, trimEnd: 100, trimDuration: 2.2 }, "svg", icon).animations).toEqual([
      { on: "load", duration: 2200, tracks: [{ property: "trimEnd", keyframes: [{ t: 0, v: 0 }, { t: 1, v: 1 }] }] },
    ]);
  });

  it("a still trim rests in the geometry, with no animation", () => {
    const still = layer({ strokeWidth: 2, trimStart: 25, trimEnd: 75 }, "svg", icon);
    expect(still.geometry?.trim).toEqual({ start: 0.25, end: 0.75 });
    expect(still).not.toHaveProperty("animations");
    expect(valid({ strokeWidth: 2, trimStart: 25, trimEnd: 75 }, "svg", icon)).toEqual([]);
  });

  it("a trim drawn over time grows from its start to its end at rest", () => {
    const drawn = layer({ strokeWidth: 2, trimStart: 25, trimDuration: 2 }, "svg", icon);
    expect(drawn.geometry?.trim).toEqual({ start: 0.25 });
    expect(drawn.animations).toEqual([{ on: "load", duration: 2000, tracks: [{ property: "trimEnd", keyframes: [{ t: 0, v: 0.25 }, { t: 1, v: 1 }] }] }]);
  });

  it("a trim 1.x never drew is not written", () => {
    const whole = layer({ strokeWidth: 2, trimStart: 0, trimEnd: 100 }, "svg", icon);
    expect(whole).not.toHaveProperty("animations");
    expect(whole.geometry).not.toHaveProperty("trim");
    const noWidth = layer({ trimStart: 25, trimDuration: 2 }, "svg", icon);
    expect(noWidth).not.toHaveProperty("animations");
    expect(noWidth.geometry).not.toHaveProperty("trim");
    expect(layer({ strokeWidth: 2, trimStart: 25, trimDuration: 2 }).geometry).not.toHaveProperty("trim");
  });

  // Ruling (13 Nov): what the 1.x player drew wins. A hover look counted only
  // on a layer marked interactive, set its values outright, and `active` never
  // had a look. Decision (13 Nov): the transition is in milliseconds, as the
  // editor writes it; the 1.x player read it as seconds.
  it("a hover look is an animation from the layer's own values; the scale was a percentage", () => {
    const on = { isInteractive: true };
    expect(layer({ ...on, states: { hover: { scale: 105, transitionDuration: 200 } } }).animations).toEqual([
      { on: "hover", duration: 200, tracks: [{ property: "scale", keyframes: [{ t: 0, v: 1 }, { t: 1, v: 1.05 }] }] },
    ]);
    expect(layer({ ...on, states: { hover: { scale: 1.05 } } }).animations).toEqual([
      { on: "hover", duration: 0, tracks: [{ property: "scale", keyframes: [{ t: 0, v: 1 }, { t: 1, v: 1.05 }] }] },
    ]);
    expect(layer({ ...on, rotation: 30, opacity: 80, states: { hover: { rotation: 0, opacity: 50 } } }).animations?.[0].tracks).toEqual([
      { property: "rotation", keyframes: [{ t: 0, v: 30 }, { t: 1, v: 0 }] },
      { property: "opacity", keyframes: [{ t: 0, v: 0.8 }, { t: 1, v: 0.5 }] },
    ]);
  });

  it("the slot's own states win over the style's", () => {
    const both = layer({ isInteractive: true, states: { hover: { scale: 105 } } }, "geo", { slot: { states: { hover: { scale: 120 } } } });
    expect(both.animations?.[0].tracks?.[0].keyframes[1].v).toBe(1.2);
  });

  it("a look 1.x never drew is not written", () => {
    expect(layer({ states: { hover: { scale: 105 } } })).not.toHaveProperty("animations");
    expect(layer({ isInteractive: true, states: { active: { opacity: 50, rotation: 10 } } })).not.toHaveProperty("animations");
    expect(layer({ isInteractive: true, opacity: 50, states: { hover: { opacity: 50, scale: 100 } } })).not.toHaveProperty("animations");
    expect(layer({ states: { hover: { scale: 105 } } }, "geo", { slot: { isInteractive: true } }).animations).toHaveLength(1);
    expect(run({ isInteractive: true, states: { hover: { color: "#f00", scale: 105 } } }).unhandled).toEqual(["style.states.hover.color: a hover colour is not carried to 2.0"]);
  });

  // Ruling (13 Nov): what the 1.x player ran wins: a state's actions only on a layer marked interactive.
  it("actions on a layer not marked interactive are not carried", () => {
    expect(layer({ states: { active: { actions: [{ target: "g1", type: "toggle" }] } } })).not.toHaveProperty("interactions");
    expect(layer({ states: { active: { actions: [{ target: "g1", type: "toggle" }] } } }, "geo", { slot: { isInteractive: true } }).interactions).toHaveLength(1);
  });

  it("a setText with one text per language is carried as is", () => {
    const value = { es: "Hola", en: "Hi" };
    const result = layer({ isInteractive: true, states: { active: { actions: [{ target: "t", type: "setText", value }] } } });
    expect(result.interactions?.[0].actions[0]).toEqual({ type: "setText", target: "t", value });
  });

  it("a fire action (experimental states) is carried with its event name", () => {
    const result = layer({ isInteractive: true, states: { active: { actions: [{ target: "btn", type: "fire", value: "open" }] } } });
    expect(result.interactions?.[0].actions[0]).toEqual({ type: "fire", target: "btn", value: "open" });
  });

  it("a state that acts on other layers is an interaction, not an animation", () => {
    const result = layer({ isInteractive: true, states: { hover: { actions: [{ target: "g1", type: "toggle" }], transitionDuration: 0 } } });
    expect(result.interactions).toEqual([{ on: "hover", actions: [{ type: "toggle", target: "g1" }] }]);
    expect(result).not.toHaveProperty("animations");
  });

  it("the old toggle of the layer shows and hides on press", () => {
    expect(layer({}, "geo", { slot: { interaction: { action_type: "toggle_elements", target: { show_slots: ["a1"], hide_slots: ["b1", "b2"] } } } }).interactions).toEqual([
      { on: "press", actions: [{ type: "show", target: "a1" }, { type: "hide", target: "b1" }, { type: "hide", target: "b2" }] },
    ]);
  });

  // Decision (13 Nov): 2.0 keeps only the endless scroll; the pointer parallax is retired.
  it("an endless scroll is the layer's loop, wherever 1.x wrote it", () => {
    const parallax = { enabled: true, mode: "infinite_horizontal", infinite: { enabled: true, speed_px_sec: 35, direction: "left_to_right", seamless_tile: false } };
    const loop = { speedPxSec: 35, direction: "left_to_right", mirror: false };
    expect(layer({}, "image", { slot: { parallax } }).motion).toEqual({ loop });
    expect(layer({ parallax }, "image").motion).toEqual({ loop });
    for (const direction of ["top_to_bottom", "bottom_to_top"]) {
      const vertical = { ...parallax, infinite: { ...parallax.infinite, direction } };
      expect(layer({ parallax: vertical }, "image").motion).toEqual({ loop: { ...loop, direction } });
      expect(valid({ parallax: vertical }, "image")).toEqual([]);
    }
    expect(layer({ parallax: { enabled: true, mode: "infinite_horizontal" } }, "image").motion).toEqual({ loop: { speedPxSec: 20 } });
    expect(valid({ parallax }, "image")).toEqual([]);
  });

  it("a scroll that does not move, and the pointer parallax, are not carried", () => {
    expect(layer({ parallax: { enabled: false, mode: "infinite_horizontal" } }, "image")).not.toHaveProperty("motion");
    expect(layer({ parallax: { enabled: true, mode: "infinite_horizontal", infinite: { enabled: false, speed_px_sec: 35 } } }, "image")).not.toHaveProperty("motion");
    expect(layer({ parallax: { enabled: true, depth: 0.8, mode: "mouse" } }, "image")).not.toHaveProperty("motion");
    const pointer = run({ parallax: { enabled: true, depth: 0.8, mode: "mouse" } });
    expect(pointer.unhandled).toEqual([]);
    expect(pointer.retired.some((key) => key.endsWith(".parallax"))).toBe(true);
    expect(layer({ sceneLoop: { speedPxSec: 3 }, loopDepth: 0.2 }, "group")).not.toHaveProperty("motion");
  });
});

describe("the picture of an image", () => {
  const img = (content: object) => upgrade({ oim: "1.27.9", languages: ["es", "en"], canvas: { natural_width: 100, natural_height: 100 }, slots: [{ id: "a", type: "image", position: [0, 0], content, style: { width: 10, height: 10 } }] }).document.layers[1].image;

  it("a language with its own picture is an exception; an empty one shows none", () => {
    expect(img({ "*": "data:image/png;base64,AA", en: "data:image/png;base64,BB", fr: "" })?.src).toEqual({
      value: "data:image/png;base64,AA",
      modes: { en: "data:image/png;base64,BB", fr: "" },
    });
  });

  it("one picture for every language stays a plain source", () => {
    expect(img({ "*": "data:image/png;base64,AA", en: "data:image/png;base64,AA" })?.src).toBe("data:image/png;base64,AA");
    expect(img({})?.src).toBe("oim:base");
  });
});

describe("mask and the merged layer types", () => {
  // Ruling (13 Nov): what the 1.x player drew wins. It never drew an inverted
  // mask; it covered the canvas unless told "container"; a cutout only clips;
  // and a window painted its frame and outline with its own default colours.
  it("a mask is a shape that takes the role, with its own figure, fill and stroke", () => {
    const window = layer({ maskFeather: 12, maskCoverage: "container", maskShape: "circle", maskBgColor: "#000", maskStrokeColor: "#fff", maskStrokeWidth: 2 }, "mask");
    expect(window).toMatchObject({
      type: "shape",
      mask: { feather: 12, scope: "group" },
      geometry: { kind: "ellipse" },
      fills: [{ kind: "color", value: "#000" }],
      strokes: [{ paint: { kind: "color", value: "#fff" }, width: 2 }],
    });
    const cutout = layer({ maskMode: "cutout", maskInvert: true, maskCoverage: "canvas", maskShape: "star", maskBgColor: "#000", maskStrokeWidth: 2 }, "mask");
    expect(cutout.mask).toEqual({ mode: "cutout" });
    expect(cutout).not.toHaveProperty("fills");
    expect(cutout).not.toHaveProperty("strokes");
    expect(valid({ maskMode: "window", maskShape: "star" }, "mask")).toEqual([]);
  });

  it("a window with no colours of its own takes the player's", () => {
    const bare = layer({ maskStrokeWidth: 3 }, "mask");
    expect(bare.fills).toEqual([{ kind: "color", value: "#38BDF8" }]);
    expect(bare.strokes).toEqual([{ paint: { kind: "color", value: "#FFFFFF" }, width: 3 }]);
    expect(bare.geometry).toEqual({ kind: "ellipse" });
    expect(layer({ fillColorRole: "primary", maskBgColor: "#123456" }, "mask").fills).toEqual([{ kind: "color", value: { var: "primary", fallback: "#123456" } }]);
  });

  it("a named shape wins over a drawn path, and a path draws only alone or as custom", () => {
    expect(layer({ maskShape: "rectangle", maskSvgPath: "M0 0Z" }, "mask").geometry).toEqual({ kind: "rect" });
    expect(layer({ maskShape: "custom", maskSvgPath: "M0 0Z" }, "mask").geometry).toMatchObject({ kind: "paths", paths: [{ d: "M0 0Z" }] });
    expect(layer({ maskSvgPath: "M0 0Z" }, "mask").geometry).toMatchObject({ kind: "paths" });
  });

  it("the default mask of 1.x is the empty block", () => {
    expect(layer({ maskMode: "window", maskInvert: false }, "mask").mask).toEqual({});
  });

  it("maskCoverage and maskInvert on a layer that is not a mask are noise", () => {
    const result = run({ maskCoverage: "canvas", maskInvert: false });
    expect(result.document.layers[1]).not.toHaveProperty("mask");
    expect(result.unhandled).toEqual([]);
  });

  it("a pattern layer is a shape painted with a pattern", () => {
    expect(layer({ fillType: "pattern", fillPatternType: "clouds", fillPatternColor: "#fff" }, "pattern")).toMatchObject({
      type: "shape", geometry: { kind: "rect" }, fills: [{ kind: "pattern", pattern: { preset: "clouds", colors: ["#fff"] } }],
    });
  });
});

describe("variables", () => {
  const palettes = { day: { accent: "#f59e0b", surface: "#fff" }, night: { accent: "#fbbf24", surface: "#18181b" } };

  it("named palettes become variables with one value per palette", () => {
    expect(run({}, "geo", { root: { palettes, defaultPalette: "night" } }).document.variables).toEqual({
      modes: { palette: ["day", "night"], language: ["es", "en"] },
      defaults: { palette: "night" },
      values: { accent: { day: "#f59e0b", night: "#fbbf24" }, surface: { day: "#fff", night: "#18181b" } },
    });
  });

  it("no palettes, no variables; a default that names no palette is ignored", () => {
    expect(run({}, "geo", { root: { palettes: {} } }).document).not.toHaveProperty("variables");
    expect(run({}, "geo", { root: { palettes, defaultPalette: "ghost" } }).document.variables).not.toHaveProperty("defaults");
  });

  it("a document with palettes and bound colours is valid 2.0", () => {
    expect(valid({ fillColor: "#000", fillColorRole: "accent", strokeColor: "#000", strokeColorRole: "surface", strokeWidth: 1 }, "geo", { root: { palettes } })).toEqual([]);
  });
});
