/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// The 2.0 document. Three rules shape everything below:
//  - one block per idea, the same in every layer that admits it;
//  - an absent field is its default, so no object carries switched-off values;
//  - every object is strict, so a block on the wrong layer type is an error.
// The only open map is `extensions`.

import { z } from "zod";
import { ANCHORS, ANIMATABLE } from "./constants.js";
export { ANCHORS, ANIMATABLE };
import {
  cssColorSchema,
  dropCapSchema,
  embeddedFontSchema,
  generativeFillSchema,
  keyframeEasingSchema,
  textHighlightSchema,
  textMarkSchema,
  textRunsSchema,
} from "../schema.js";
import { LAYER_BLOCKS, type Block, type LayerType } from "./layer-blocks.js";

export { DOCUMENT_VERSION } from "./version.js";
import { DOCUMENT_VERSION } from "./version.js";
import { pathNetworkSchema } from "../path-network-schema.js";

// Ids and names end up in markup and attributes: no angle brackets, quotes or control characters.
const NO_MARKUP = /^[^<>"\x00-\x1f\x7f]*$/;
const NO_MARKUP_MESSAGE = "must not contain <, >, \" or control characters";
const id = z.string().min(1).max(128).regex(NO_MARKUP, NO_MARKUP_MESSAGE);
const unit = z.number().min(0).max(1);
const extensions = z.record(z.string(), z.unknown());

// --- values -----------------------------------------------------------------

const varName = z.string().min(1).max(64);

/**
 * A literal, a binding to a variable, or a literal with per-mode exceptions.
 * A binding may carry a `fallback`: what is painted when nobody (the document's
 * variables or the host page) gives the variable a value.
 */
export function scalar<T extends z.ZodType>(literal: T) {
  const binding = z.object({ var: varName, fallback: literal.optional() }).strict();
  return z.union([literal, binding, z.object({ value: literal, modes: z.record(z.string(), literal) }).strict()]);
}

const color = scalar(cssColorSchema);
const length = scalar(z.number());

// --- paint ------------------------------------------------------------------

const crop = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100), zoom: z.number().min(1).max(10) }).strict();
const fit = z.enum(["contain", "cover", "fill", "none", "scale-down"]);

export const imageFiltersSchema = z
  .object({
    preset: z.string().max(64).optional(),
    blur: z.number().min(0).optional(),
    brightness: z.number().min(0).optional(),
    contrast: z.number().min(0).optional(),
    saturate: z.number().min(0).optional(),
    hueRotate: z.number().optional(),
  })
  .strict();

const gradientStop = z.object({ color, at: unit.optional() }).strict();
export const gradientSchema = z
  .object({
    type: z.enum(["linear", "radial", "conic"]),
    angle: z.number().optional(),
    stops: z.array(gradientStop).min(2).max(32),
  })
  .strict();

const patternMotion = z
  .object({
    direction: z.enum(["right", "left", "up", "down", "zoom-in", "zoom-out", "pulse"]),
    period: z.number().positive().optional(),
    speed: z.number().optional(),
  })
  .strict();

export const patternSchema = z
  .object({
    preset: z.string().max(64).optional(),
    colors: z.array(color).max(16).optional(),
    bg: color.optional(),
    scale: z.number().optional(),
    sizes: z.array(z.number()).max(16).optional(),
    counts: z.array(z.number()).max(16).optional(),
    dispersions: z.array(z.number()).max(16).optional(),
    /** How many 160-unit tiles a side the figures spread over before they repeat. */
    spread: z.number().int().min(1).max(4).optional(),
    svgs: z.array(z.string()).max(16).optional(),
    fit: z.string().max(32).optional(),
    motion: patternMotion.optional(),
    /** The tile is this drawing (a 1.x background's own SVG); with it, preset and svgs are ignored. */
    tile: z.lazy(() => z.object({ viewBox: z.array(z.number()).length(4), paths: z.array(pathEntry).min(1).max(64) }).strict()).optional(),
  })
  .strict();

/** A drawn texture over the canvas: lines or dots, with their own colour. */
export const textureSchema = z
  .object({
    type: z.string().min(1).max(32),
    color: color.optional(),
    angle: z.number().optional(),
    crossed: z.boolean().optional(),
    thickness: z.number().min(0).optional(),
    size: z.number().min(0).optional(),
  })
  .strict();

const paintOpacity = { opacity: unit.optional() };
export const paintSchema = z.union([
  z.object({ kind: z.literal("color"), value: color, ...paintOpacity }).strict(),
  z
    .object({
      kind: z.literal("gradient"),
      gradient: gradientSchema.optional(),
      preset: z.string().max(64).optional(),
      ...paintOpacity,
    })
    .strict()
    .refine((p) => (p.gradient === undefined) !== (p.preset === undefined), "a gradient paint has a gradient or a preset"),
  z
    .object({
      kind: z.literal("image"),
      src: z.string().min(1),
      fit: fit.optional(),
      crop: crop.optional(),
      flipX: z.boolean().optional(),
      flipY: z.boolean().optional(),
      filters: imageFiltersSchema.optional(),
      ...paintOpacity,
    })
    .strict(),
  z.object({ kind: z.literal("pattern"), pattern: patternSchema, ...paintOpacity }).strict(),
  z.object({ kind: z.literal("generative"), generative: generativeFillSchema, ...paintOpacity }).strict(),
  z.object({ kind: z.literal("texture"), texture: textureSchema, ...paintOpacity }).strict(),
  z.object({ ref: id }).strict(),
]);

export const strokeSchema = z
  .object({
    paint: paintSchema,
    width: length,
    align: z.enum(["center", "inside", "outside"]).optional(),
    style: z.enum(["solid", "dashed", "dotted"]).optional(),
    // How the ends of an open figure and its corners are drawn. Absent: round, as before 1.41.
    cap: z.enum(["butt", "round", "square"]).optional(),
    join: z.enum(["miter", "round", "bevel"]).optional(),
    // Dash and gap of a dashed stroke, in px; overrides the fixed pattern of `style`.
    dash: z.tuple([z.number().min(0).max(10000), z.number().min(0).max(10000)]).optional(),
  })
  .strict();

// --- effects ----------------------------------------------------------------

export const effectSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("shadow"),
      x: z.number().optional(),
      y: z.number().optional(),
      blur: z.number().min(0).optional(),
      spread: z.number().optional(),
      color: color.optional(),
      opacity: unit.optional(),
      inner: z.boolean().optional(),
    })
    .strict(),
  z.object({ kind: z.literal("glow"), radius: z.number().min(0), color: color.optional(), intensity: z.number().optional() }).strict(),
  z.object({ kind: z.literal("blur"), radius: z.number().min(0) }).strict(),
  // `backdrop` filters what is behind the layer; `filter`, the layer itself.
  z.object({ kind: z.literal("backdrop") }).extend(imageFiltersSchema.shape).strict(),
  z.object({ kind: z.literal("filter") }).extend(imageFiltersSchema.shape).strict(),
  z
    .object({
      kind: z.literal("grain"),
      intensity: z.number().min(0).max(100).optional(),
      size: z.number().min(0).optional(),
      blend: z.string().max(32).optional(),
      color: color.optional(),
    })
    .strict(),
  z.object({ kind: z.literal("color-grade"), preset: z.string().min(1).max(64), intensity: z.number().min(0).max(100).optional() }).strict(),
  z
    .object({
      kind: z.literal("texture"),
      preset: z.string().min(1).max(64),
      intensity: z.number().min(0).max(100).optional(),
      blend: z.string().max(32).optional(),
      scale: z.number().optional(),
      color: color.optional(),
      // The author's own picture, repeated instead of the preset: the preset is what
      // a reader from before 1.54 paints. `width` and `height` are one repeat in canvas pixels.
      image: z
        .object({
          src: z.union([z.string().min(1), z.object({ ref: id }).strict()]),
          width: z.number().positive(),
          height: z.number().positive(),
        })
        .strict()
        .optional(),
    })
    .strict(),
]);

// --- text -------------------------------------------------------------------

export const textSchema = z
  .object({
    content: z.record(z.string(), z.string()),
    font: z
      .object({
        family: z.string().max(256).regex(NO_MARKUP, NO_MARKUP_MESSAGE).optional(),
        size: length.optional(),
        weight: z.union([z.number(), z.string().max(16)]).optional(),
        italic: z.boolean().optional(),
      })
      .strict()
      .optional(),
    align: z.enum(["left", "center", "right", "justify"]).optional(),
    lineHeight: z.union([z.number(), z.string().max(16)]).optional(),
    letterSpacing: z.number().optional(),
    transform: z.enum(["uppercase", "lowercase", "capitalize"]).optional(),
    decoration: z.string().max(64).optional(),
    maxWidth: length.optional(),
    marks: z.record(z.string(), textMarkSchema).optional(),
    runs: textRunsSchema.optional(),
    highlight: textHighlightSchema.optional(),
    dropCap: dropCapSchema.optional(),
    artistic: z
      .object({
        preset: z.string().max(64).optional(),
        curve: z.object({ type: z.enum(["arc", "wave", "arch"]), amount: z.number() }).strict().optional(),
        extrusion: z
          .object({ depth: z.number().min(0), angle: z.number().optional(), color: color.optional(), shading: z.boolean().optional() })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

// --- geometry ---------------------------------------------------------------

const pathGradientStop = z
  .object({
    offset: unit,
    color: z.string().max(128),
    opacity: unit.optional(),
  })
  .strict();

const pathGradient = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("linear"),
      x1: z.number(),
      y1: z.number(),
      x2: z.number(),
      y2: z.number(),
      units: z.enum(["objectBoundingBox", "userSpaceOnUse"]).optional(),
      stops: z.array(pathGradientStop).min(2).max(32),
    })
    .strict(),
  z
    .object({
      type: z.literal("radial"),
      cx: z.number(),
      cy: z.number(),
      r: z.number().min(0),
      fx: z.number().optional(),
      fy: z.number().optional(),
      units: z.enum(["objectBoundingBox", "userSpaceOnUse"]).optional(),
      stops: z.array(pathGradientStop).min(2).max(32),
    })
    .strict(),
]);

const pathEntry = z
  .object({
    d: z.string().min(1),
    fillRule: z.literal("evenodd").optional(),
    fill: z.string().max(128).optional(),
    fillGradient: pathGradient.optional(),
    stroke: z.string().max(128).optional(),
    strokeGradient: pathGradient.optional(),
    strokeWidth: z.number().min(0).optional(),
    cap: z.enum(["round", "square"]).optional(),
    join: z.enum(["round", "bevel"]).optional(),
    // Dash and gap of this path's stroke, in viewBox units; wins over the layer's stroke.dash.
    dash: z.tuple([z.number().min(0).max(10000), z.number().min(0).max(10000)]).optional(),
    opacity: unit.optional(),
    transform: z.array(z.number()).length(6).optional(),
  })
  .strict();

// How much of the outline is drawn, as shares of its length. It is the value at
// rest: the `trimStart` and `trimEnd` tracks animate towards it, and a reader
// that runs no animation still draws the stroke trimmed.
const trim = z.object({ start: unit.optional(), end: unit.optional() }).strict();

export const geometrySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rect"), trim: trim.optional() }).strict(),
  z.object({ kind: z.literal("ellipse"), trim: trim.optional() }).strict(),
  z.object({ kind: z.literal("line"), trim: trim.optional() }).strict(),
  z.object({ kind: z.literal("polygon"), sides: z.number().int().min(3).max(64), trim: trim.optional() }).strict(),
  z.object({ kind: z.literal("star"), points: z.number().int().min(3).max(64), inner: unit.optional(), trim: trim.optional() }).strict(),
  z.object({ kind: z.literal("preset"), name: z.string().min(1).max(64), trim: trim.optional() }).strict(),
  z
    .object({
      kind: z.literal("paths"),
      viewBox: z.array(z.number()).length(4),
      paths: z.array(pathEntry).min(1).max(2000),
      trim: trim.optional(),
      // The editable points the single path was drawn from (1.x style.pathNetwork), in viewBox
      // units with each corner radius in px of the layer. Only an editor reads it.
      network: pathNetworkSchema.optional(),
    })
    .strict(),
]);

const corners = z.union([z.number().min(0), z.array(z.number().min(0)).length(4)]);

export const imageSchema = z
  .object({
    // "oim:base" is the PNG of the file itself. A language can have its own
    // picture; an empty one means that language shows none. A `{ ref }` names an
    // image paint in `document.resources` (resolved by resolveRefs).
    src: z.union([
      z.string().min(1),
      z.object({ value: z.string().min(1), modes: z.record(z.string(), z.string()) }).strict(),
      z.object({ ref: id }).strict(),
    ]),
    fit: fit.optional(),
    crop: crop.optional(),
    filters: imageFiltersSchema.optional(),
  })
  .strict();

export const maskSchema = z
  .object({
    mode: z.enum(["window", "cutout"]).optional(),
    invert: z.boolean().optional(),
    feather: z.number().min(0).optional(),
    scope: z.enum(["group", "canvas"]).optional(),
  })
  .strict();

// --- animation --------------------------------------------------------------


const track = z
  .object({
    property: z.enum(ANIMATABLE),
    keyframes: z
      .array(z.object({ t: unit, v: z.number(), e: keyframeEasingSchema.optional() }).strict())
      .min(2)
      .max(240),
  })
  .strict();

function animationFor(targets: readonly [string, ...string[]]) {
  return z
    .object({
      on: z.enum(["load", "loop", "enter", "hover", "press", "action"]),
      // How many times it plays once triggered; "loop" is the older spelling of load + forever, read by animationCycle.
      repeat: z.enum(["once", "forever"]).optional(),
      target: z.enum(targets).optional(),
      preset: z.string().min(1).max(64).optional(),
      params: z.record(z.string(), z.unknown()).optional(),
      tracks: z.array(track).min(1).max(16).optional(),
      duration: z.number().min(0),
      delay: z.number().min(0).optional(),
      stagger: z.number().min(0).optional(),
      easing: keyframeEasingSchema.optional(),
    })
    .strict()
    .refine((a) => (a.preset === undefined) !== (a.tracks === undefined), "an animation carries a preset or tracks");
}

export const animationSchema = animationFor(["layer", "chars", "words", "lines"]);
const layerOnlyAnimation = animationFor(["layer"]);

// A layer that scrolls forever, like a background repeating sideways or falling snow. It is
// the only motion 2.0 keeps: the parallax that followed the pointer is retired.
const loop = z
  .object({
    speedPxSec: z.number().min(-500).max(500),
    direction: z.enum(["left_to_right", "right_to_left", "top_to_bottom", "bottom_to_top"]).optional(),
    // Every other copy mirrored, so the seam does not show. On unless said.
    mirror: z.boolean().optional(),
    pauseOnHover: z.boolean().optional(),
  })
  .strict();

export const motionSchema = z.object({ loop: loop.optional() }).strict();

export const interactionSchema = z
  .object({
    on: z.enum(["press", "hover"]),
    actions: z
      .array(
        z
          .object({
            type: z.enum(["show", "hide", "toggle", "setText", "play", "fire"]),
            target: id,
            // setText: one text, or one per language.
            value: z.union([z.string().max(10000), z.record(z.string(), z.string().max(10000))]).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(64),
  })
  .strict();

const a11y = z.object({ alt: z.record(z.string(), z.string()).optional(), decorative: z.boolean().optional() }).strict();

// --- layer ------------------------------------------------------------------

/** Which point of the box sits at `x, y`. Absent is the top-left corner. */

const boxSchema = z
  .object({
    x: z.number(),
    y: z.number(),
    // Left out, the layer fits its content, grown from its anchor. A width alone
    // is a reference width (what an endless loop measures its copies by).
    width: z.number().min(0).optional(),
    height: z.number().min(0).optional(),
    anchor: z.enum(ANCHORS).optional(),
    rotation: z.number().optional(),
    flipX: z.boolean().optional(),
    flipY: z.boolean().optional(),
  })
  .strict();

const BLEND = ["multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "difference"] as const;

function blockShape(type: LayerType): Record<string, z.ZodType> {
  const animations = z.array(type === "text" ? animationSchema : layerOnlyAnimation).max(16);
  const all: Record<Block, z.ZodType> = {
    fills: z.array(paintSchema).max(8),
    strokes: z.array(strokeSchema).max(8),
    effects: z.array(effectSchema).max(16),
    animations,
    motion: motionSchema,
    mask: maskSchema,
    geometry: geometrySchema,
    corners,
    text: textSchema,
    image: imageSchema,
    a11y,
    interactions: z.array(interactionSchema).max(8),
    children: z.array(z.lazy(() => layerSchema)).max(150),
  };
  // What a type cannot exist without is required; every other block is optional.
  const required: Partial<Record<LayerType, Block>> = { text: "text", shape: "geometry", image: "image", group: "children" };
  const shape: Record<string, z.ZodType> = {};
  for (const block of LAYER_BLOCKS[type]) {
    shape[block] = required[type] === block ? all[block] : all[block].optional();
  }
  return shape;
}

function layerOf<T extends LayerType>(type: T, own: Record<string, z.ZodType> = {}) {
  return z
    .object({
      id,
      type: z.literal(type),
      name: z.string().max(256).optional(),
      box: boxSchema,
      opacity: unit.optional(),
      visible: z.boolean().optional(),
      blend: z.enum(BLEND).optional(),
      // Shown only in these languages; absent means every language.
      languages: z.array(z.string().min(1).max(16)).min(1).max(64).optional(),
      extensions: extensions.optional(),
      ...blockShape(type),
      ...own,
    })
    .strict();
}

const lottie = z.object({ src: z.string().min(1).optional(), loop: z.boolean().optional() }).strict();

export const layerSchema: z.ZodType = z.lazy(() =>
  z.discriminatedUnion("type", [
    layerOf("text"),
    layerOf("shape"),
    layerOf("image"),
    layerOf("lottie", { lottie: lottie.optional() }),
    layerOf("group"),
  ]),
);

// --- document ---------------------------------------------------------------

const variableValue = z.union([z.string().max(256), z.number()]);
export const variablesSchema = z
  .object({
    modes: z.record(z.string(), z.array(z.string().min(1).max(64)).min(1).max(64)).optional(),
    defaults: z.record(z.string(), z.string()).optional(),
    values: z.record(z.string(), z.union([variableValue, z.record(z.string(), variableValue)])).optional(),
  })
  .strict();

function duplicatedIds(layers: unknown, seen: Set<string>, out: string[]): void {
  if (!Array.isArray(layers)) return;
  for (const layer of layers) {
    if (!layer || typeof layer !== "object") continue;
    const layerId = (layer as { id?: unknown }).id;
    if (typeof layerId === "string") {
      if (seen.has(layerId)) out.push(layerId);
      seen.add(layerId);
    }
    duplicatedIds((layer as { children?: unknown }).children, seen, out);
  }
}

export const documentSchema = z
  .object({
    oim: z.string().regex(/^2\.\d+\.\d+(-[\w.]+)?$/),
    id: z.string().max(128).regex(NO_MARKUP, NO_MARKUP_MESSAGE).optional(),
    name: z.string().max(256).optional(),
    // What the whole work shows, per language, for screen readers.
    description: z.record(z.string(), z.string().max(1000)).optional(),
    // `fills` is the background of the canvas: the same paints a layer uses.
    canvas: z
      .object({ width: z.number().positive(), height: z.number().positive(), fills: z.array(paintSchema).max(8).optional() })
      .strict(),
    languages: z.array(z.string().min(1).max(16)).min(1).max(64),
    variables: variablesSchema.optional(),
    resources: z.record(z.string(), paintSchema).optional(),
    fonts: z.array(embeddedFontSchema).optional(),
    layers: z.array(layerSchema).max(150),
    reedit: z.enum(["public", "author_only", "sealed"]).optional(),
    extensionsUsed: z.array(z.string().max(64)).optional(),
    extensionsRequired: z.array(z.string().max(64)).optional(),
    extensions: extensions.optional(),
    image_hash: z.string().optional(),
    image_hash_alg: z.string().optional(),
    signature: z.string().optional(),
    key_version: z.string().optional(),
    signed_at: z.string().optional(),
    // Written by the production signer at packaging time; outside the signature (canonical.ts).
    timestamp: z.string().optional(),
  })
  .strict()
  .superRefine((document, ctx) => {
    const repeated: string[] = [];
    duplicatedIds(document.layers, new Set(), repeated);
    for (const layerId of repeated) {
      ctx.addIssue({ code: "custom", path: ["layers"], message: `layer id "${layerId}" is used more than once` });
    }
  });

// --- types ------------------------------------------------------------------
// Written by hand: the layer is recursive, and a readable type is worth more
// to the converters than one inferred through z.lazy.

export type Paint = z.infer<typeof paintSchema>;
export type Stroke = z.infer<typeof strokeSchema>;
export type Effect = z.infer<typeof effectSchema>;
export type TextBlock = z.infer<typeof textSchema>;
export type Geometry = z.infer<typeof geometrySchema>;
export type ImageBlock = z.infer<typeof imageSchema>;
export type Mask = z.infer<typeof maskSchema>;
export type Animation = z.infer<typeof animationSchema>;
export type Motion = z.infer<typeof motionSchema>;
export type Interaction = z.infer<typeof interactionSchema>;
export type Box = z.infer<typeof boxSchema>;
export type Variables = z.infer<typeof variablesSchema>;

export type Layer = {
  id: string;
  type: LayerType;
  name?: string;
  box: Box;
  opacity?: number;
  visible?: boolean;
  blend?: (typeof BLEND)[number];
  languages?: string[];
  extensions?: Record<string, unknown>;
  fills?: Paint[];
  strokes?: Stroke[];
  effects?: Effect[];
  animations?: Animation[];
  motion?: Motion;
  mask?: Mask;
  geometry?: Geometry;
  corners?: number | number[];
  text?: TextBlock;
  image?: ImageBlock;
  a11y?: { alt?: Record<string, string>; decorative?: boolean };
  interactions?: Interaction[];
  lottie?: { src?: string; loop?: boolean };
  children?: Layer[];
};

export type OimDocument = Omit<z.infer<typeof documentSchema>, "layers"> & { layers: Layer[] };
