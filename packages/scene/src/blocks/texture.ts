/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { geometryOutline, type Effect, type Layer, type PaintColors } from "@oim-media/core/v2";
import { cropCss } from "@oim-media/core";
import { TEXTURE_CATALOG } from "../../../core/src/effects/catalog.js";
import type { TexturePreset } from "../../../core/src/effects/types.js";
import { layerTextureMask } from "../../../core/src/effects/texture-mask.js";
import { inkMargin } from "../../../core/src/typography.js";
import { paintCss } from "../../../core/src/v2/paint-css.js";
import { drawingSvg } from "./drawing.js";

type Texture = Omit<Extract<Effect, { kind: "texture" }>, "color"> & { color?: string };

export type TextureContext = {
  /** A text takes the texture inside its glyphs; any other layer, over its own pixels. */
  text: boolean;
  /** The layer's first fill: under a text's texture, its colour or gradient shows. */
  under: unknown;
  colors: PaintColors;
  /** The text's resolved line height, for the ink margin of a clipped fill. */
  lineHeight?: number;
  /** What `layerTextureMask` needs to keep the texture on the layer's pixels. */
  mask: Parameters<typeof layerTextureMask>[0];
  /** A photo's crop: its mask is framed as the photo is. */
  crop?: Parameters<typeof cropCss>[0];
  /** Canvas pixels in the painter's length (px in the player, cqw in the scene). */
  len: (px: number) => string;
};

/**
 * What keeps a layer's texture inside its figure: a preset by name, a free path
 * (a shape converted to a path) by its path data. A path with no fill is an open
 * stroke with no inside, so its grain stays on the box, as a line preset's does.
 * A drawing of several paths (an SVG) by the paths it paints.
 * A photo, `picture`, by its own pixels: on a transparent one the texture came out as a square.
 */
export function textureMaskOf(layer: Pick<Layer, "type" | "geometry" | "box" | "fills" | "image">, picture?: string): TextureContext["mask"] {
  const box = { type: layer.type, width: layer.box.width, height: layer.box.height };
  // Only a picture that travels inside the file, as pictureNode. A JPEG is opaque: it needs no mask unless it leaves bands.
  const opaque = picture?.startsWith("data:image/jpeg") && layer.image?.fit !== "contain";
  if (layer.type === "image" && picture?.startsWith("data:image/") && !opaque) return { ...box, image: picture, fit: layer.image?.fit };
  if (layer.type !== "shape") return box;
  const outline = geometryOutline(layer.geometry, layer.box);
  if (outline.preset) return { ...box, geoShape: outline.preset };
  if (outline.path && (layer.fills?.length ?? 0) > 0) return { ...box, svgPath: outline.path.d, svgViewBox: outline.path.viewBox };
  if (layer.geometry?.kind === "paths" && !outline.path) return { ...box, svg: drawingSvg(layer.geometry, { fill: "#000", stroke: "#000" }, true) };
  return box;
}

/** The picture of a texture is inside the file: nothing is fetched, and it cannot leave the CSS `url()`. */
const PICTURE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** A texture effect: the author's picture or a tile from the core's catalogue, blended over the layer. Shared by the 1.x painter and the scene. */
export function applyTextureEffect(el: HTMLElement, eff: Texture, ctx: TextureContext): void {
  const texDef = TEXTURE_CATALOG[eff.preset as TexturePreset];
  const src = eff.image?.src;
  const picture = typeof src === "string" && PICTURE.test(src) ? eff.image : undefined;
  if (!texDef && !picture) return;
  const scale = eff.scale || 1.0;
  const width = (picture?.width ?? texDef.tileWidth) * scale;
  const height = (picture?.height ?? texDef.tileHeight) * scale;
  const [w, h] = [ctx.len(width), ctx.len(height)];
  const strength = (eff.intensity ?? (picture ? 100 : texDef.defaultIntensity)) / 100;
  // Inside the glyphs the tile is a background, which has no opacity of its own: an SVG gives it one.
  const tile = !picture
    ? `url("${texDef.getDataUri(eff.color, eff.intensity)}")`
    : ctx.text && strength < 1
      ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><image href="${src}" width="${width}" height="${height}" preserveAspectRatio="none" opacity="${strength}"/></svg>`)}")`
      : `url("${src}")`;
  const blend = eff.blend || (picture ? "multiply" : texDef.defaultBlend) || "overlay";
  if (ctx.text) {
    // Under the grain: the layer's colour, or its gradient.
    const under = ctx.under as { kind?: string; value?: never } | undefined;
    const baseColor = (under?.kind === "color" && ctx.colors.css(under.value as never)) || "#18181b";
    const underGradient = under?.kind === "gradient" ? paintCss(under as never, { colors: ctx.colors }).backgroundImage : undefined;
    el.style.backgroundImage = `${tile}, ${underGradient ?? `linear-gradient(${baseColor}, ${baseColor})`}`;
    el.style.backgroundRepeat = "repeat, no-repeat";
    el.style.backgroundSize = `${w} ${h}, 100% 100%`;
    el.style.backgroundBlendMode = underGradient ? `${blend}, normal` : blend;
    Object.assign(el.style, { webkitBackgroundClip: "text", backgroundClip: "text", webkitTextFillColor: "transparent", color: "transparent" });
    // Same margin as a clipped fill: without it the descenders of a tight line
    // height (a «p» at line height 1) were left unfilled while the stroke drew them.
    const ink = ctx.lineHeight === undefined ? 0 : inkMargin(ctx.lineHeight);
    if (ink > 0) {
      el.style.setProperty("padding-top", `${ink}em`, "important");
      el.style.setProperty("padding-bottom", `${ink}em`, "important");
    }
    return;
  }
  const overlay = el.ownerDocument.createElement("div");
  overlay.className = "oim-effect-texture";
  Object.assign(overlay.style, {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
    borderRadius: "inherit",
    mixBlendMode: blend,
    opacity: String(strength),
    backgroundImage: tile,
    backgroundRepeat: "repeat",
    backgroundSize: `${w} ${h}`,
    zIndex: "1",
  });
  // On the layer's own pixels, not its box (core layerTextureMask): an SVG with
  // a transparent background came out as a coloured square.
  const mask = layerTextureMask(ctx.mask);
  if (mask) {
    for (const prefix of ["", "-webkit-"]) {
      overlay.style.setProperty(`${prefix}mask-image`, mask.image);
      overlay.style.setProperty(`${prefix}mask-size`, mask.size);
      overlay.style.setProperty(`${prefix}mask-repeat`, "no-repeat");
      overlay.style.setProperty(`${prefix}mask-position`, ctx.crop ? cropCss(ctx.crop).objectPosition : "center");
    }
    // A zoomed photo: the overlay, with its mask, takes the photo's zoom, and the tile inside undoes it.
    if (ctx.crop && ctx.crop.zoom !== 1) {
      const { transform, transformOrigin } = cropCss(ctx.crop);
      const inner = el.ownerDocument.createElement("div");
      const { backgroundImage, backgroundRepeat, backgroundSize } = overlay.style;
      Object.assign(inner.style, { position: "absolute", inset: "0", backgroundImage, backgroundRepeat, backgroundSize, transform: `scale(${1 / ctx.crop.zoom})`, transformOrigin });
      Object.assign(overlay.style, { backgroundImage: "", backgroundSize: "", transform, transformOrigin });
      overlay.appendChild(inner);
    }
  }
  el.appendChild(overlay);
}
