/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { geometryOutline, type Layer, type Outline, type PaintColors } from "@oim-media/core/v2";
import { silhouetteClip, silhouettePath } from "./silhouette-clip.js";
import { drawingElement, drawingLink, drawingSvg, paintedByFillLayer } from "./drawing.js";
import { colorStrokeOf } from "./strokes.js";
import { trimDash } from "@oim-media/core/v2";

const SVG = "http://www.w3.org/2000/svg";

/**
 * The figure of a shape. A box (rectangle, or a shape with no outline yet) is the
 * element itself. Any other figure is an SVG drawn over the box, filled with the
 * colour of the first fill and stroked with the first colour stroke, as the player
 * draws it. The element's own background is then transparent. Returns the outline,
 * so the caller knows whether the figure carries the stroke and rounds the box.
 */
/** Half the width of the colour stroke a figure carries: the preset is drawn that far inside its box, so the stroke is not cut. */
export function strokeInset(layer: Pick<Layer, "strokes">, colors: PaintColors): number {
  return Number(colorStrokeOf({ strokes: (layer.strokes ?? []).filter((s) => !s.align) }, colors)?.width ?? 0) / 2;
}

/** The trim dash of a layer: its `geometry.trim`, or a full dash a trim track animates; undefined when untrimmed. */
function trimOf(layer: Pick<Layer, "geometry" | "animations">): { dasharray: string; dashoffset: number } | undefined {
  // A trim track animates the dash too, so the outline is prepared even when nothing is trimmed at rest.
  const tracksTrim = layer.animations?.some((a) => a.tracks?.some((t) => t.property === "trimStart" || t.property === "trimEnd"));
  return trimDash(layer.geometry?.trim) ?? (tracksTrim ? { dasharray: "1 2", dashoffset: 0 } : undefined);
}

let maskIds = 0;

/**
 * A trim is a dash over an outline of length 1. A dashed or dotted stroke keeps its dashes: it is
 * cut by a mask that draws the trimmed share of the same outline. The trimmed path (the one a trim
 * track animates) is the one with `pathLength` 1.
 */
function setTrim(path: Element, dash: { dasharray: string; dashoffset: number }): void {
  const trimmed = path.hasAttribute("stroke-dasharray") ? maskOf(path) : path;
  trimmed.setAttribute("pathLength", "1");
  trimmed.setAttribute("stroke-dasharray", dash.dasharray);
  trimmed.setAttribute("stroke-dashoffset", String(dash.dashoffset));
}

function maskOf(path: Element): Element {
  const doc = path.ownerDocument;
  const mask = doc.createElementNS(SVG, "mask");
  const id = `oim-trim-${++maskIds}`;
  mask.setAttribute("id", id);
  mask.setAttribute("maskUnits", "userSpaceOnUse");
  for (const [k, v] of Object.entries({ x: "-50%", y: "-50%", width: "200%", height: "200%" })) mask.setAttribute(k, v);
  const cut = doc.createElementNS(SVG, "path");
  cut.setAttribute("d", path.getAttribute("d") ?? "");
  if (path.getAttribute("transform")) cut.setAttribute("transform", path.getAttribute("transform")!);
  cut.setAttribute("fill", "none");
  cut.setAttribute("stroke", "#fff");
  // Wider than the stroke, so the mask never thins it; round caps so a dash at the cut is not clipped square.
  cut.setAttribute("stroke-width", String(Number(path.getAttribute("stroke-width") ?? 1) * 2 + 2));
  cut.setAttribute("stroke-linecap", "butt");
  mask.appendChild(cut);
  path.parentNode!.insertBefore(mask, path);
  path.setAttribute("mask", `url(#${id})`);
  return cut;
}

/** A rectangle's outline as a path, so a trim can draw part of it: inset by half the stroke, rounded by its corners. */
function boxOutline(el: HTMLElement, layer: Pick<Layer, "box" | "corners">, stroke: { color: string; width?: unknown; style?: string }): SVGSVGElement {
  const w = layer.box.width ?? 0, h = layer.box.height ?? 0, half = Number(stroke.width) / 2;
  // shortcut: four different corners round with the first; add per-corner arcs if a file needs them.
  const r = Math.max(0, Math.min([layer.corners ?? 0].flat()[0] ?? 0, w / 2, h / 2) - half);
  const [x0, y0, x1, y1] = [half, half, w - half, h - half];
  const d = r > 0
    ? `M${x0 + r} ${y0}H${x1 - r}A${r} ${r} 0 0 1 ${x1} ${y0 + r}V${y1 - r}A${r} ${r} 0 0 1 ${x1 - r} ${y1}H${x0 + r}A${r} ${r} 0 0 1 ${x0} ${y1 - r}V${y0 + r}A${r} ${r} 0 0 1 ${x0 + r} ${y0}Z`
    : `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
  const svg = el.ownerDocument.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("preserveAspectRatio", "none");
  Object.assign(svg.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", display: "block", overflow: "visible" });
  const path = el.ownerDocument.createElementNS(SVG, "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", stroke.color);
  path.setAttribute("stroke-width", String(Number(stroke.width)));
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);
  return svg;
}

export function applyGeometry(el: HTMLElement, layer: Pick<Layer, "geometry" | "fills" | "strokes" | "box" | "animations" | "corners" | "effects">, ctx: { colors: PaintColors }): Outline {
  el.querySelectorAll(":scope > svg[data-oim-figure]").forEach((node) => node.remove());
  // A picture clipped earlier goes back to the layer before the figure is drawn again.
  el.querySelectorAll(":scope > [data-oim-figure-clip]").forEach((box) => box.replaceWith(...box.querySelectorAll(":scope > img")));
  setMask(el, undefined);
  // A blurred figure moved its fill to a child (setBlurredFigure): the layer paints its own again.
  const moved = el.querySelectorAll(":scope > [data-oim-figure-fill]");
  if (moved.length) Object.assign(el.style, { backgroundClip: "", WebkitBackgroundClip: "" });
  moved.forEach((node) => node.remove());
  const stroke = colorStrokeOf({ strokes: (layer.strokes ?? []).filter((s) => !s.align) }, ctx.colors);
  const outline = geometryOutline(layer.geometry, layer.box, strokeInset(layer, ctx.colors));
  // A gradient, pattern or generative fill is painted by applyFills on the element: kept, and cut to the figure.
  // A window mask is not: it paints its fill as a frame around the outline (applyWindowMask).
  const rich = paintedByFillLayer(layer as Layer) && !(layer as Layer).mask;
  if (outline.round && !outline.silhouette) el.style.borderRadius = "50%";
  const figure = outline.silhouette;
  const dash = trimOf(layer);
  // A trimmed rectangle draws its stroke as a path (the CSS border cannot be cut); the box keeps its fill.
  if (!figure && dash && stroke && (!layer.geometry || layer.geometry.kind === "rect")) {
    const svg = boxOutline(el, layer, stroke);
    setTrim(svg.firstElementChild!, dash);
    svg.dataset.oimFigure = "";
    el.appendChild(svg);
    return outline;
  }
  if (!figure) {
    // Paths that paint themselves (an icon, an SVG) are no silhouette: each path brings its own colours.
    if (layer.geometry?.kind === "paths" && !outline.path) {
      const link = drawingLink(layer as Layer, ctx.colors.css);
      if (rich) setMask(el, drawingSvg(layer.geometry, { fill: "#000", stroke: "#000" }, true));
      else {
        el.style.backgroundColor = "transparent";
        el.style.backgroundImage = "";
      }
      const svg = drawingElement(el.ownerDocument, layer.geometry, rich ? { ...link, fill: "none" } : link);
      // Each path of a drawing is trimmed by the same share of its own length.
      if (dash) svg.querySelectorAll("path").forEach((path) => setTrim(path, dash));
      svg.dataset.oimFigure = "";
      el.appendChild(svg);
    }
    return outline;
  }

  const first = layer.fills?.[0];
  const fill = outline.fillable && first && "kind" in first && first.kind === "color" ? ctx.colors.css(first.value) : undefined;
  if (rich) {
    const d = silhouettePath(figure).replace(/[^\d\sMmLlHhVvCcSsQqTtAaZzEe.,+-]/g, "");
    const svg = `<svg xmlns="${SVG}" viewBox="${figure.viewBox}" preserveAspectRatio="none"><path d="${d}"/></svg>`;
    if (blurRadius(layer) > 0) setBlurredFigure(el, svg);
    else setMask(el, svg);
  }
  else {
    el.style.backgroundColor = "transparent";
    el.style.backgroundImage = "";
  }

  const svg = el.ownerDocument.createElementNS(SVG, "svg");
  svg.dataset.oimFigure = "";
  svg.setAttribute("viewBox", figure.viewBox);
  svg.setAttribute("preserveAspectRatio", "none");
  Object.assign(svg.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", display: "block", overflow: "visible" });
  const shape = el.ownerDocument.createElementNS(SVG, "path");
  svg.appendChild(shape);
  shape.setAttribute("d", figure.d!);
  shape.setAttribute("fill", fill ?? "none");
  // The layer's own colour: a state that changes `fill` paints this path (blocks/states.ts).
  if (fill) shape.dataset.oimFill = "";
  if (stroke) {
    shape.setAttribute("stroke", stroke.color);
    // The stroke is in the figure's units, so it grows with the layer like everything else: in screen
    // pixels (non-scaling-stroke) its share of the figure changed with the display size (Josué, 21 Nov 2026).
    // shortcut: a figure stretched unevenly draws a slightly uneven stroke; fine until a file shows it.
    const [, , vbW, vbH] = figure.viewBox.trim().split(" ").map(Number);
    const scale = ((vbW / (layer.box.width || vbW)) + (vbH / (layer.box.height || vbH))) / 2;
    shape.setAttribute("stroke-width", String(+(Number(stroke.width) * scale).toFixed(4)));
    shape.setAttribute("stroke-linejoin", stroke.join ?? "round");
    shape.setAttribute("stroke-linecap", stroke.cap ?? "round");
    // The dash is in px like the width: in the figure's units it is scaled the same way.
    if (stroke.style === "dashed" && stroke.dash) shape.setAttribute("stroke-dasharray", stroke.dash.map((n) => +(n * scale).toFixed(4)).join(","));
    else if (stroke.style === "dashed") shape.setAttribute("stroke-dasharray", "6,4");
    else if (stroke.style === "dotted") shape.setAttribute("stroke-dasharray", "2,3");
    if (dash) setTrim(shape, dash);
  }
  el.appendChild(svg);
  clipPictures(el, figure);
  return outline;
}

/** The pictures of a figure sit in a box clipped by its silhouette, under the stroke drawing. The crop transform stays on the picture, inside the clip. */
function clipPictures(el: HTMLElement, figure: { d?: string; viewBox: string }): void {
  const pictures = el.querySelectorAll<HTMLImageElement>(":scope > img[data-oim-fill]");
  if (!pictures.length) return;
  const { svg, clipPath } = silhouetteClip(el.ownerDocument, { d: silhouettePath(figure), viewBox: figure.viewBox });
  const box = el.ownerDocument.createElement("div");
  box.dataset.oimFigureClip = "";
  Object.assign(box.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", overflow: "hidden", pointerEvents: "none", clipPath });
  box.append(svg, ...pictures);
  el.insertBefore(box, el.firstChild);
}

/** Cuts the element (its painted fills) to an SVG's shape, stretched to the box; undefined removes the cut. */
function setMask(el: HTMLElement, svg: string | undefined): void {
  const image = svg ? `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")` : "";
  for (const prefix of ["", "-webkit-"]) {
    el.style.setProperty(`${prefix}mask-image`, image);
    el.style.setProperty(`${prefix}mask-size`, svg ? "100% 100%" : "");
    el.style.setProperty(`${prefix}mask-repeat`, svg ? "no-repeat" : "");
  }
}

/** The layer's own blur radius in px (the sum of its blur effects), 0 without one. */
function blurRadius(layer: Pick<Layer, "effects">): number {
  return (layer.effects ?? []).reduce((r, fx) => r + (fx.kind === "blur" ? Number(fx.radius) || 0 : 0), 0);
}

/**
 * CSS applies the mask after the filter, and Chrome clips what a mask lets through
 * to the box: a blurred figure cut by its own mask comes out with a hard edge. So
 * the cut fill moves to a child that inherits the layer's background (animation
 * included), the layer stops painting its own (background-clip: text, and a shape
 * has no text), and the blur on the layer softens the cut figure past its box.
 */
function setBlurredFigure(el: HTMLElement, svg: string): void {
  const fill = el.ownerDocument.createElement("div");
  fill.dataset.oimFigureFill = "";
  Object.assign(fill.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", pointerEvents: "none", backgroundColor: "inherit", backgroundImage: "inherit", backgroundSize: "inherit", backgroundPosition: "inherit", backgroundRepeat: "inherit" });
  setMask(fill, svg);
  Object.assign(el.style, { backgroundClip: "text", WebkitBackgroundClip: "text" });
  el.insertBefore(fill, el.firstChild);
}
