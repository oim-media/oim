/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from "vitest";
import { resolveRefs, shareTextureImages } from "./resources.js";
import { DOCUMENT_VERSION, documentSchema, type OimDocument } from "./schema.js";

const box = { x: 0, y: 0, width: 100, height: 40 };
const shape = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: "shape", box, geometry: { kind: "rect" }, ...extra });
const group = (id: string, children: unknown[]) => ({ id, type: "group", box, children });
const doc = (extra: Record<string, unknown>) =>
  documentSchema.parse({ oim: DOCUMENT_VERSION, canvas: { width: 1080, height: 1350 }, languages: ["es"], ...extra }) as OimDocument;

const red = { kind: "color", value: "#ff0000" };
const blue = { kind: "color", value: "#0000ff" };

describe("resolveRefs", () => {
  it("replaces a ref by its resource", () => {
    const input = doc({ resources: { res_1: red }, layers: [shape("a", { fills: [{ ref: "res_1" }] })] });
    const { document, missing } = resolveRefs(input);
    expect(document.layers[0].fills).toEqual([red]);
    expect(missing).toEqual([]);
  });

  it("drops a missing ref and reports it", () => {
    const input = doc({ layers: [shape("a", { fills: [{ ref: "nope" }, blue] })] });
    const { document, missing } = resolveRefs(input);
    expect(document.layers[0].fills).toEqual([blue]);
    expect(missing).toEqual(["nope"]);
  });

  it("resolves inside group children two levels deep", () => {
    const input = doc({
      resources: { res_1: red },
      layers: [group("outer", [group("inner", [shape("leaf", { fills: [{ ref: "res_1" }] })])])],
    });
    const { document, missing } = resolveRefs(input);
    const leaf = document.layers[0].children?.[0].children?.[0];
    expect(leaf?.fills).toEqual([red]);
    expect(missing).toEqual([]);
  });

  it("resolves a ref inside a stroke paint", () => {
    const input = doc({
      resources: { res_1: red },
      layers: [shape("a", { strokes: [{ paint: { ref: "res_1" }, width: 2 }] })],
    });
    const { document } = resolveRefs(input);
    expect(document.layers[0].strokes).toEqual([{ paint: red, width: 2 }]);
  });

  it("resolves the picture of a texture, and without one leaves its preset", () => {
    const texture = (ref: string) => ({ kind: "texture", preset: "fine-noise", image: { src: { ref }, width: 64, height: 32 } });
    const input = doc({
      resources: { paper: { kind: "image", src: "data:image/webp;base64,AAAA" }, red },
      layers: [shape("a", { effects: [texture("paper")] }), group("g", [shape("b", { effects: [texture("paper")] })]), shape("c", { effects: [texture("red")] }), shape("d", { effects: [texture("nope")] })],
    });
    const { document, missing } = resolveRefs(input);
    const painted = { kind: "texture", preset: "fine-noise", image: { src: "data:image/webp;base64,AAAA", width: 64, height: 32 } };
    expect(document.layers[0].effects).toEqual([painted]);
    expect(document.layers[1].children?.[0].effects).toEqual([painted]);
    expect(document.layers[2].effects).toEqual([{ kind: "texture", preset: "fine-noise" }]);
    expect(document.layers[3].effects).toEqual([{ kind: "texture", preset: "fine-noise" }]);
    expect(missing).toEqual(["red", "nope"]);
  });

  it("leaves a document without resources untouched", () => {
    const input = doc({ layers: [shape("a", { fills: [red] })] });
    const before = structuredClone(input);
    const { document, missing } = resolveRefs(input);
    expect(document).toEqual(input);
    expect(input).toEqual(before);
    expect(missing).toEqual([]);
  });
});

describe("resolveRefs on image src", () => {
  const photo = { kind: "image", src: "https://x.test/a.png" };

  it("resolves an image src ref to the resource src", () => {
    const input = doc({ resources: { res_1: photo }, layers: [{ id: "p", type: "image", box, image: { src: { ref: "res_1" } } }] });
    const { document, missing } = resolveRefs(input);
    expect(document.layers[0].image?.src).toBe("https://x.test/a.png");
    expect(missing).toEqual([]);
  });

  it("reports a ref to a non-image resource as missing", () => {
    const input = doc({ resources: { res_1: red }, layers: [{ id: "p", type: "image", box, image: { src: { ref: "res_1" } } }] });
    const { document, missing } = resolveRefs(input);
    expect(document.layers[0].image).toBeUndefined();
    expect(missing).toEqual(["res_1"]);
  });

  it("resolves the same ref used by two layers", () => {
    const input = doc({
      resources: { res_1: photo },
      layers: [
        { id: "p", type: "image", box, image: { src: { ref: "res_1" } } },
        group("g", [{ id: "q", type: "image", box, image: { src: { ref: "res_1" } } }]),
      ],
    });
    const { document, missing } = resolveRefs(input);
    expect(document.layers[0].image?.src).toBe("https://x.test/a.png");
    expect(document.layers[1].children?.[0].image?.src).toBe("https://x.test/a.png");
    expect(missing).toEqual([]);
  });
});

describe("shareTextureImages", () => {
  const texture = (src: string, width = 64) => ({ effects: [{ kind: "texture", preset: "fine-noise", image: { src, width, height: 32 } }] });
  const [paper, ink] = ["data:image/webp;base64,AAAA", "data:image/webp;base64,BBBB"];

  it("stores each picture once, next to the resources there were, and resolveRefs brings them back", () => {
    const input = doc({
      resources: { "texture-1": red },
      layers: [shape("a", texture(paper)), group("g", [shape("b", texture(paper, 128)), shape("c", texture(ink))])],
    });
    const before = structuredClone(input);
    const shared = shareTextureImages(input);
    expect(input).toEqual(before);
    expect(shared.resources).toEqual({ "texture-1": red, "texture-2": { kind: "image", src: paper }, "texture-3": { kind: "image", src: ink } });
    expect(JSON.stringify(shared).split(paper)).toHaveLength(2);
    expect(documentSchema.safeParse(shared).success).toBe(true);
    expect(resolveRefs(shared)).toEqual({ document: { ...input, resources: shared.resources }, missing: [] });
  });

  it("adds nothing to a document without texture pictures", () => {
    const input = doc({ layers: [shape("a", { fills: [red] })] });
    expect(shareTextureImages(input)).toEqual(input);
  });
});
