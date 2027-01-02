/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Layer, OimDocument, Paint } from "./schema.js";

// Paints live in three places: `canvas.fills`, each layer's `fills`, and each
// stroke's `paint`. A `{ ref }` in any of them points at `document.resources`.
// A stroke whose ref is missing is dropped, since a stroke has no paint without it.
// An image layer's `src` may be a `{ ref }` to an image paint; if that is missing or
// not an image, the layer loses its `image` block rather than keeping a dead source.
// The picture of a texture effect works the same way.

/** A copy of the document with every `{ ref }` paint replaced by its resource. */
export function resolveRefs(document: OimDocument): { document: OimDocument; missing: string[] } {
  const out = structuredClone(document);
  const missing: string[] = [];
  const resources = document.resources ?? {};

  const one = (paint: Paint): Paint | undefined => {
    if (!("ref" in paint)) return paint;
    if (Object.prototype.hasOwnProperty.call(resources, paint.ref)) return structuredClone(resources[paint.ref]);
    if (!missing.includes(paint.ref)) missing.push(paint.ref);
    return undefined;
  };
  const list = (paints: Paint[]): Paint[] => paints.flatMap((paint) => one(paint) ?? []);

  const picture = (ref: string): string | undefined => {
    const resource = Object.prototype.hasOwnProperty.call(resources, ref) ? resources[ref] : undefined;
    if (resource && "kind" in resource && resource.kind === "image") return resource.src;
    if (!missing.includes(ref)) missing.push(ref);
    return undefined;
  };

  const walk = (layers: Layer[]): void => {
    for (const layer of layers) {
      if (layer.fills) layer.fills = list(layer.fills);
      if (layer.strokes) {
        layer.strokes = layer.strokes.flatMap((stroke) => {
          const paint = one(stroke.paint);
          return paint ? [{ ...stroke, paint }] : [];
        });
      }
      if (layer.image && typeof layer.image.src === "object" && "ref" in layer.image.src) {
        const src = picture(layer.image.src.ref);
        if (src !== undefined) layer.image = { ...layer.image, src };
        else delete layer.image;
      }
      for (const effect of layer.effects ?? []) {
        if (effect.kind !== "texture" || typeof effect.image?.src !== "object") continue;
        const src = picture(effect.image.src.ref);
        if (src !== undefined) effect.image.src = src;
        else delete effect.image; // Its preset is painted.
      }
      if (layer.children) walk(layer.children);
    }
  };

  if (out.canvas.fills) out.canvas.fills = list(out.canvas.fills);
  walk(out.layers);
  return { document: out, missing };
}

/**
 * Moves the pictures of the textures to `resources`, each one once, however many layers use it.
 * For whoever writes a document, before signing it: a reader only needs `resolveRefs`.
 */
export function shareTextureImages(input: OimDocument): OimDocument {
  const document = structuredClone(input);
  const names = new Map<string, string>();
  const resources = { ...document.resources };
  const walk = (layers: Layer[]): void => {
    for (const layer of layers) {
      for (const effect of layer.effects ?? []) {
        if (effect.kind !== "texture" || typeof effect.image?.src !== "string") continue;
        const { src } = effect.image;
        let ref = names.get(src);
        for (let i = 1; !ref; i++) if (!Object.hasOwn(resources, `texture-${i}`)) ref = `texture-${i}`;
        names.set(src, ref);
        resources[ref] = { kind: "image", src };
        effect.image.src = { ref };
      }
      if (layer.children) walk(layer.children);
    }
  };
  walk(document.layers);
  if (names.size > 0) document.resources = resources;
  return document;
}
