/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Every way 1.x paints something -fill, text colour, pattern, background,
// stroke, text outline- becomes one of two lists: `fills` and `strokes`.

import { admits } from "../layer-blocks.js";
import type { Paint, Stroke } from "../schema.js";
import { asObject, type DraftLayer, type UpgradeContext, type V1Object, type V1Slot } from "./context.js";
import { parseCssGradient } from "./gradient.js";
import { drawsMarkup } from "./svg-paths.js";

export type ColorValue = string | { var: string; fallback?: string };

export const isColor = (value: unknown): value is string =>
  typeof value === "string" && value !== "" && value !== "transparent" && value !== "none";

/**
 * A colour and its role. A known role (a palette's, or one of the dynamic roles
 * a host page can set) becomes a binding that keeps the literal as its fallback,
 * which is what 1.x painted: `var(--oim-color-<role>, <literal>)`.
 */
export function colorOf(ctx: UpgradeContext, owner: V1Object, key: string, roleKey?: string): ColorValue | undefined {
  const literal = ctx.take(owner, key);
  const role = roleKey ? ctx.take(owner, roleKey) : undefined;
  if (typeof role === "string" && ctx.hasRole(role)) return isColor(literal) ? { var: role, fallback: literal } : { var: role };
  return isColor(literal) ? literal : undefined;
}

const numbers = (value: unknown): number[] | undefined =>
  Array.isArray(value) && value.length > 0 && value.every((n) => typeof n === "number") ? (value as number[]) : undefined;

/** The pattern fields that share a prefix: `fillPattern*` on a layer, `backgroundPattern*` on a layer or the canvas. */
function patternOf(ctx: UpgradeContext, owner: V1Object, prefix: string, cssAnimation?: unknown, canvasBackground = false): Paint | undefined {
  const type = ctx.take(owner, `${prefix}Type`);
  // The editor wrote its first figure here too, markup included; `preset` is an id of at most 64.
  const drawn = typeof type === "string" && type.length > 64;
  const preset = drawn ? undefined : type;
  const single = colorOf(ctx, owner, `${prefix}Color`, `${prefix}ColorRole`);
  const bg = colorOf(ctx, owner, `${prefix}BgColor`, `${prefix}BgColorRole`);
  const list = ctx.take(owner, `${prefix}Colors`);
  const scale = ctx.take(owner, `${prefix}Scale`);
  const speed = ctx.take(owner, `${prefix}Speed`);
  const direction = ctx.take(owner, `${prefix}Direction`);
  const svgs = ctx.take(owner, `${prefix}Svgs`);
  const sizes = numbers(ctx.take(owner, `${prefix}Sizes`));
  // The canvas wrote the singular, the layer the plural: the same list.
  const counts = numbers(ctx.take(owner, `${prefix}Counts`)) ?? numbers(ctx.take(owner, `${prefix}Count`));
  const dispersions = numbers(ctx.take(owner, `${prefix}Dispersions`)) ?? numbers(ctx.take(owner, `${prefix}Dispersion`));
  const spread = ctx.take(owner, `${prefix}Spread`);
  const colors: NonNullable<typeof single>[] = Array.isArray(list) ? list.filter(isColor) : [];
  // A raw SVG tile carries no preset: only the colours it is recoloured with, its fit and its motion.
  // Only the canvas background tiles its raw SVG; any other SVG layer is a drawing.
  const tile = canvasBackground && prefix === "backgroundPattern" && typeof owner.svgRawXml === "string" && owner.svgRawXml !== "";
  if ((typeof type !== "string" || !type) && !tile && single === undefined && bg === undefined && colors.length === 0) return undefined;

  const pattern: Extract<Paint, { kind: "pattern" }>["pattern"] = typeof preset === "string" && preset ? { preset } : {};
  // The first colour of the list is the one the role tints.
  if (colors.length > 0 && single !== undefined && typeof single === "object") colors[0] = single;
  if (colors.length > 0) pattern.colors = colors;
  else if (single !== undefined) pattern.colors = [single];
  if (bg !== undefined) pattern.bg = bg;
  if (typeof scale === "number" && scale !== 1) pattern.scale = scale;
  if (sizes) pattern.sizes = sizes;
  if (counts) pattern.counts = counts;
  if (dispersions) pattern.dispersions = dispersions;
  if (typeof spread === "number" && spread > 1) pattern.spread = Math.min(4, Math.floor(spread));
  if (Array.isArray(svgs) && svgs.length > 0) pattern.svgs = svgs.filter((s) => typeof s === "string");
  else if (drawn) pattern.svgs = [type];

  // 1.x said how the pattern moves twice: in these fields and, on the canvas
  // background, as a CSS animation string. Either one is enough.
  const css = typeof cssAnimation === "string" ? /^background-animation-([a-z-]+)\s+([\d.]+)s\b/.exec(cssAnimation) : null;
  const way = typeof direction === "string" && direction !== "none" ? direction : css?.[1];
  // The canvas moved a direction given without a speed at 8 s a cycle.
  const period = typeof speed === "number" && speed > 0 ? speed : css ? Number(css[2]) : prefix === "backgroundPattern" && way ? 8 : undefined;
  if (way && MOTION.has(way) && period) pattern.motion = { direction: way as never, period };
  return { kind: "pattern", pattern };
}

const MOTION = new Set(["right", "left", "up", "down", "zoom-in", "zoom-out", "pulse"]);

function gradientOf(ctx: UpgradeContext, owner: V1Object, key: string, label: string): Paint | undefined {
  const css = ctx.take(owner, key);
  if (css === undefined || css === null || css === "") return undefined;
  const gradient = parseCssGradient(css);
  if (!gradient) {
    ctx.note(`${label}.${key}: gradient not understood`);
    return undefined;
  }
  return { kind: "gradient", gradient };
}

function imageOf(ctx: UpgradeContext, style: V1Object): Paint | undefined {
  const src = ctx.take(style, "fillImage");
  const crop = asObject(ctx.take(style, "fillImageCrop"));
  const flipX = ctx.take(style, "fillImageFlipX");
  const flipY = ctx.take(style, "fillImageFlipY");
  if (typeof src !== "string" || !src) return undefined;
  const paint: Extract<Paint, { kind: "image" }> = { kind: "image", src };
  if (crop) paint.crop = crop as never;
  if (flipX === true) paint.flipX = true;
  if (flipY === true) paint.flipY = true;
  return paint;
}

const TEXT_GRADIENT_PRESETS = new Set(["metallic-chrome", "sunset-gold", "neon-glow", "linear"]);

function fillOf(ctx: UpgradeContext, slot: V1Slot): Paint | Paint[] | undefined {
  const { style } = slot;
  const fillType = ctx.take(style, "fillType");
  const backgroundType = ctx.take(style, "backgroundType");
  // Everything is taken even when it does not win: 1.x writes the fields of
  // every kind of fill and only `fillType` says which one counts.
  // 1.x painted fillColor under `fillColorRole || colorRole`; `color` itself was
  // retired in 1.5.0 and paints nothing, so it is only taken.
  const roleKey = typeof style.fillColorRole === "string" && style.fillColorRole ? "fillColorRole" : "colorRole";
  const color = colorOf(ctx, style, "fillColor", roleKey);
  ctx.take(style, "fillColorRole");
  ctx.take(style, "colorRole");
  ctx.take(style, "color");
  const gradient = gradientOf(ctx, style, "fillGradient", "style");
  const image = imageOf(ctx, style);
  const cssAnimation = style.cssAnimation;
  const fillPattern = patternOf(ctx, style, "fillPattern", cssAnimation);
  const canvasBackground = slot.raw.is_background_pattern === true || slot.raw.id === "background-pattern-slot";
  const backgroundPattern = patternOf(ctx, style, "backgroundPattern", cssAnimation, canvasBackground);
  const generative = asObject(ctx.take(style, "fillGenerative")) ?? asObject(ctx.take(style, "backgroundGenerative"));
  const backgroundFit = ctx.take(style, "backgroundFit");
  const textGradient = ctx.take(style, "textGradientType");

  // A background tile could be stretched over the canvas instead of repeated.
  if (backgroundPattern && backgroundFit === "cover" && "pattern" in backgroundPattern) backgroundPattern.pattern.fit = "cover";
  const pattern = fillPattern ?? backgroundPattern;
  if (pattern && typeof cssAnimation === "string" && /^background-animation-/.test(cssAnimation)) ctx.take(style, "cssAnimation");

  const solid = (): Paint | undefined => {
    return color === undefined ? undefined : { kind: "color", value: color };
  };
  const kind = typeof fillType === "string" ? fillType : typeof backgroundType === "string" ? backgroundType : slot.type === "pattern" || backgroundPattern ? "pattern" : "color";
  if (kind === "none" || kind === "transparent") return undefined;
  if (kind === "gradient") return gradient ?? solid();
  // 1.x kept fillColor under the photo: it shows when the photo does not load.
  if (kind === "image") return image ? (color === undefined ? image : [image, solid()!]) : solid();
  if (kind === "pattern") return pattern ?? solid();
  if (kind === "generative") return generative ? { kind: "generative", generative: generative as never } : solid();
  if ((slot.type === "text" || slot.type === "artistic-text") && typeof textGradient === "string" && TEXT_GRADIENT_PRESETS.has(textGradient) && textGradient !== "linear") {
    return { kind: "gradient", preset: textGradient };
  }
  return solid();
}

function strokeOf(
  ctx: UpgradeContext,
  style: V1Object,
  colorKey: string,
  widthKey: string,
  extra: Partial<Stroke> = {},
  roleKey?: string,
): Stroke | undefined {
  const color = colorOf(ctx, style, colorKey, roleKey);
  const width = ctx.take(style, widthKey);
  // A colour with no width paints nothing: 1.x writes the default colour on every layer.
  if (typeof width !== "number" || !(width > 0) || color === undefined) return undefined;
  return { paint: { kind: "color", value: color }, width, ...extra };
}

/** 1.x painted a text stroke black when it had no colour, under `textStrokeColorRole || strokeColorRole`. */
function textStrokeOf(ctx: UpgradeContext, style: V1Object): Stroke | undefined {
  const roleKey = typeof style.textStrokeColorRole === "string" && style.textStrokeColorRole ? "textStrokeColorRole" : "strokeColorRole";
  const width = style.textStrokeWidth;
  const color = colorOf(ctx, style, "textStrokeColor", roleKey);
  ctx.take(style, "textStrokeColorRole");
  ctx.take(style, "textStrokeWidth");
  if (typeof width !== "number" || !(width > 0)) return undefined;
  return { paint: { kind: "color", value: color ?? "#000000" }, width };
}

export function convertPaints(ctx: UpgradeContext, slot: V1Slot, layer: DraftLayer): void {
  const { style } = slot;
  // A text whose letter 1.x left transparent (only its stroke shows): no fill would paint it black.
  const hollowText = layer.type === "text" && style.fillColor === "transparent" && (style.fillType === undefined || style.fillType === "solid" || style.fillType === "color");

  const fills = fillOf(ctx, slot);
  const fill = Array.isArray(fills) ? fills[0] : fills;
  // The scribble is an open stroke: no colour inside it. A custom path is
  // filled with its colour, as the editor draws it.
  const colourless = slot.type === "geo" && style.geoShape === "scribble" && !!fill && "kind" in fill && fill.kind === "color";
  if (fill && !colourless && admits(layer.type, "fills")) layer.fills = Array.isArray(fills) ? fills : [fill];
  else if (hollowText) layer.fills = [{ kind: "color", value: "transparent" }];

  const strokeStyle = ctx.take(style, "strokeStyle");
  const cap = ctx.take(style, "strokeCap");
  const join = ctx.take(style, "strokeJoin");
  const dash = ctx.take(style, "strokeDash");
  const dashed: Partial<Stroke> = {
    ...(strokeStyle === "dashed" || strokeStyle === "dotted" ? { style: strokeStyle as Stroke["style"] } : {}),
    ...(cap === "butt" || cap === "round" || cap === "square" ? { cap } : {}),
    ...(join === "miter" || join === "round" || join === "bevel" ? { join } : {}),
    ...(strokeStyle === "dashed" && Array.isArray(dash) && dash.length === 2 && dash.every((n) => typeof n === "number" && n >= 0) ? { dash: dash as [number, number] } : {}),
  };
  // 1.x passed borderColor and borderWidth to CSS without a border-style, so
  // they painted nothing unless the file also carried a visible borderStyle.
  const borderStyle = ctx.take(style, "borderStyle");
  const border = strokeOf(ctx, style, "borderColor", "borderWidth",
    borderStyle === "dashed" || borderStyle === "dotted" ? { style: borderStyle } : {});
  // An SVG layer: 1.x tinted every `currentColor` of the drawing with strokeColor, at any
  // width. In 2.0 a path's `currentColor` stroke is the layer's first stroke.
  const markup = drawsMarkup(slot);
  const tint = markup ? colorOf(ctx, style, "strokeColor", "strokeColorRole") : undefined;
  if (markup) ctx.take(style, "strokeWidth");
  // The editor's `strokePaint: "gradient"` paints every stroke of the drawing, or the outline of a shape, with a gradient.
  const painted = markup || (layer.type === "shape" && slot.type !== "mask");
  const gradientStroke = painted && ctx.take(style, "strokePaint") === "gradient" ? gradientOf(ctx, style, "strokeGradient", "style") : undefined;
  if (painted) ctx.take(style, "strokeGradient");
  let outline: Stroke | undefined = gradientStroke && markup ? { paint: gradientStroke, width: 0 }
    : tint !== undefined ? { paint: { kind: "color", value: tint }, width: 0 }
    : strokeOf(ctx, style, "strokeColor", "strokeWidth", dashed, "strokeColorRole");
  // The scribble is an open stroke with no fill: 1.x gave it a stroke of its own when it had
  // none, 2 px wide and in its stroke colour, else its fill colour, else blue.
  if (!outline && style.geoShape === "scribble") {
    const width = typeof style.strokeWidth === "number" && style.strokeWidth > 0 ? style.strokeWidth : 2;
    const color = colorOf(ctx, style, "strokeColor", "strokeColorRole") ?? colorOf(ctx, style, "fillColor", "fillColorRole") ?? "#2563EB";
    outline = { paint: { kind: "color", value: color }, width, ...dashed };
  }
  // No reader draws a conic gradient on a stroke: the colour stays.
  if (gradientStroke && !markup && "gradient" in gradientStroke && gradientStroke.gradient?.type !== "conic") {
    const width = typeof style.strokeWidth === "number" ? style.strokeWidth : 0;
    outline = width > 0 ? { ...outline, ...dashed, paint: gradientStroke, width } : outline && { ...outline, paint: gradientStroke };
  }
  const glyphs = textStrokeOf(ctx, style);
  // On a text the stroke is the outline of the letters. The box border 1.x drew
  // when a text carried strokeColor has no 2.0 meaning and is dropped.
  const outer = strokeOf(ctx, style, "outerStrokeColor", "outerStrokeWidth", { align: "outside" });
  const inner = strokeOf(ctx, style, "innerStrokeColor", "innerStrokeWidth", { align: "inside" });
  const strokes = (layer.type === "text" ? [glyphs, outer, inner] : [
    outline,
    borderStyle === "solid" || borderStyle === "dashed" || borderStyle === "dotted" ? border : undefined,
    glyphs,
    outer,
    inner,
  ]).filter((s): s is Stroke => s !== undefined);
  if (strokes.length > 0 && admits(layer.type, "strokes")) layer.strokes = strokes;
}

const TEXTURE_KEYS: [spanish: string, english: string][] = [
  ["tipo", "type"],
  ["color", "color"],
  ["angulo", "angle"],
  ["cruzada", "crossed"],
  ["grosor", "thickness"],
  ["tamano", "size"],
];

/** The background of the canvas, which 1.x kept in some twenty undeclared root keys. */
export function canvasFills(ctx: UpgradeContext, meta: V1Object): Paint[] {
  const type = ctx.take(meta, "backgroundType");
  // The editor binds the canvas colour to a palette role (`surface` by default), like any fill:
  // without the role the background stays put while the text follows the palette.
  const color = colorOf(ctx, meta, "backgroundColor", "backgroundColorRole");
  const gradient = gradientOf(ctx, meta, "backgroundGradient", "root");
  // The gradient string already says all of this.
  for (const key of ["backgroundGradientAngle", "backgroundGradientStart", "backgroundGradientEnd", "backgroundGradientType"]) {
    ctx.take(meta, key);
  }
  const pattern = patternOf(ctx, meta, "backgroundPattern");
  const generative = asObject(ctx.take(meta, "backgroundGenerative"));
  const texture = asObject(ctx.take(meta, "backgroundTexture"));

  const fills: Paint[] = [];
  const solid = color === undefined ? undefined : ({ kind: "color", value: color } as Paint);
  if (type === "gradient") fills.push(...[gradient ?? solid].filter((p): p is Paint => !!p));
  else if (type === "pattern") fills.push(...[pattern ?? solid].filter((p): p is Paint => !!p));
  else if (type === "generative" && generative) fills.push({ kind: "generative", generative: generative as never });
  // "image": the picture is the file's base PNG, which the player paints under the scene; a fill would cover it.
  else if (type !== "transparent" && type !== "image" && solid) fills.push(solid);

  if (texture && typeof texture.tipo === "string") {
    const drawn: Record<string, unknown> = {};
    for (const [spanish, english] of TEXTURE_KEYS) if (texture[spanish] !== undefined) drawn[english] = texture[spanish];
    const paint: Paint = { kind: "texture", texture: drawn as never };
    if (typeof texture.opacidad === "number") paint.opacity = Math.min(1, Math.max(0, texture.opacidad));
    fills.push(paint);
  }
  return fills;
}
