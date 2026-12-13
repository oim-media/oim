/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Where a layer's texture effect goes: on the layer's own pixels, never on
 * its whole box. The bug that settled it: an SVG with a transparent
 * background came out as a coloured square in the editor and the player (the
 * texture covered the box) and as a faint shape in the static export (which
 * already masked it). One rule for the three renderers: the texture overlay
 * is masked with the layer's content. Portable: a native renderer draws the
 * texture with "source-in" over the layer's alpha.
 *
 * Text layers keep their own path (the texture fills the glyphs).
 */

import { filterClipPath } from "../filter-shape.js";
import { frameSilhouette } from "../frame-silhouette.js";

export interface TextureMask {
  /** CSS `mask-image` value. */
  image: string;
  /** CSS `mask-size` value. */
  size: string;
}

/** A source that is safe inside `url("…")`: data, blob or https, no quotes or breaks. */
const SAFE_URL = /^(data:image\/|blob:|https:\/\/)[^"'\\\n\r()]*$/;

/**
 * The CSS mask for a layer's texture overlay, or `null` when the layer's box
 * is already its silhouette (a rectangle, a container).
 * `svg` is the layer's SVG markup; `image` its picture source with `fit`;
 * `geoShape` with `width`/`height` a geometric shape, masked by its outline
 * (the same one a filter clips to). `svgPath` with its `svgViewBox` is a
 * shape drawn as a free path (a preset converted to a path): masked by that
 * path, stretched to the box as the figure is drawn. A caller leaves it out
 * for an open stroke with no fill, which has no inside to keep the grain in.
 */
export function layerTextureMask(layer: {
  type?: string;
  svg?: string;
  image?: string;
  fit?: "cover" | "contain" | "fill" | string;
  geoShape?: string;
  svgPath?: string;
  svgViewBox?: string;
  width?: number;
  height?: number;
}): TextureMask | null {
  if (layer.svg && /<svg[\s>]/i.test(layer.svg)) {
    return { image: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(layer.svg)}")`, size: "100% 100%" };
  }
  if (layer.type === "image" && layer.image && SAFE_URL.test(layer.image)) {
    const size = layer.fit === "contain" ? "contain" : layer.fit === "fill" ? "100% 100%" : "cover";
    return { image: `url("${layer.image}")`, size };
  }
  const { geoShape, width, height } = layer;
  // A free path with no catalogue shape: frameSilhouette checks the path data and the viewBox.
  if ((!geoShape || geoShape === "custom") && layer.svgPath) {
    const figure = frameSilhouette({ svgPath: layer.svgPath, svgViewBox: layer.svgViewBox });
    if (figure?.d) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${figure.viewBox}" preserveAspectRatio="none"><path d="${figure.d}"/></svg>`;
      return { image: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`, size: "100% 100%" };
    }
  }
  if (geoShape && geoShape !== "rect" && geoShape !== "rectangle" && width && height) {
    const d = filterClipPath({ geoShape }, { x: 0, y: 0, width, height });
    if (d) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><path d="${d}"/></svg>`;
      return { image: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`, size: "100% 100%" };
    }
  }
  return null;
}
