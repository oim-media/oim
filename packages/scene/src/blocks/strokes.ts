/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { paintGradient, svgGradientAttrs, type Layer, type PaintColors } from "@oim-media/core/v2";

export type StrokeContext = { colors: PaintColors; isText: boolean; /** A vector figure draws its own stroke (see geometry). */ vector?: boolean; /** The box has rounded corners, which an outline does not follow everywhere. */ rounded?: boolean };

const STROKE_PROPS = ["border", "outline", "outlineOffset", "boxShadow", "WebkitTextStroke"] as const;

/** The layer's first stroke with a colour paint, and that colour; what a text, a mask and a box shadow can draw. */
export function colorStrokeOf(layer: Pick<Layer, "strokes">, colors: PaintColors): (NonNullable<Layer["strokes"]>[number] & { color: string }) | undefined {
  for (const stroke of layer.strokes ?? []) {
    if (!("kind" in stroke.paint) || stroke.paint.kind !== "color") continue;
    const color = colors.css(stroke.paint.value);
    if (color) return { ...stroke, color };
  }
  return undefined;
}

type Gradient = NonNullable<ReturnType<typeof paintGradient>>;
type Stroke = NonNullable<Layer["strokes"]>[number];
/** A stroke drawn as SVG: its flat colour, or its gradient with every colour resolved. */
export type FigureStroke = Stroke & ({ color: string; gradient?: undefined } | { color?: undefined; gradient: Gradient });

/** The stroke of a shape, drawn on its edge: the first with a colour, or a linear or radial gradient. SVG has no conic one. */
export function figureStrokeOf(layer: Pick<Layer, "strokes">, colors: PaintColors): FigureStroke | undefined {
  for (const stroke of layer.strokes ?? []) {
    if (stroke.align || !("kind" in stroke.paint)) continue;
    if (stroke.paint.kind === "gradient" && Number(stroke.width) > 0) {
      const gradient = paintGradient(stroke.paint as never);
      if (gradient && gradient.type !== "conic") return { ...stroke, gradient: { ...gradient, stops: gradient.stops.map((s) => ({ ...s, color: colors.css(s.color) ?? s.color })) } };
    }
    const color = colorStrokeOf({ strokes: [stroke] }, colors)?.color;
    if (color) return { ...stroke, color };
  }
  return undefined;
}

let gradientIds = 0;

/** Paints a path of `svg` with a stroke, `scale` units of its viewBox to a canvas px. A gradient spans the whole viewBox, as a fill spans the box. */
export function strokeFigure(svg: SVGSVGElement, path: Element, stroke: FigureStroke, scale = 1): void {
  let paint = stroke.color;
  if (stroke.gradient) {
    const { tag, attrs, stops } = svgGradientAttrs(stroke.gradient, svg.getAttribute("viewBox")!.trim().split(/[\s,]+/).map(Number));
    const doc = svg.ownerDocument;
    const node = doc.createElementNS(svg.namespaceURI, tag);
    node.id = `oim-stroke-${++gradientIds}`;
    for (const [k, v] of Object.entries({ gradientUnits: "userSpaceOnUse", ...attrs })) node.setAttribute(k, String(v));
    for (const { offset, color } of stops) {
      const stop = node.appendChild(doc.createElementNS(svg.namespaceURI, "stop"));
      stop.setAttribute("offset", offset);
      stop.setAttribute("stop-color", color);
    }
    svg.appendChild(doc.createElementNS(svg.namespaceURI, "defs")).appendChild(node);
    paint = `url(#${node.id})`;
  }
  path.setAttribute("stroke", paint!);
  path.setAttribute("stroke-width", String(+(Number(stroke.width) * scale).toFixed(4)));
  path.setAttribute("stroke-linejoin", stroke.join ?? "round");
  path.setAttribute("stroke-linecap", stroke.cap ?? "round");
  // The dash is in px like the width: in the figure's units it is scaled the same way.
  if (stroke.style === "dashed" && stroke.dash) path.setAttribute("stroke-dasharray", stroke.dash.map((n) => +(n * scale).toFixed(4)).join(","));
  else if (stroke.style === "dashed") path.setAttribute("stroke-dasharray", "6,4");
  else if (stroke.style === "dotted") path.setAttribute("stroke-dasharray", "2,3");
}

/**
 * The CSS of a layer's stroke. A text's stroke outlines its letters. A box's
 * stroke never sizes the box (SPEC_2 §Strokes): centred on its edge as an outline
 * pulled in by half its width (two half shadows on rounded corners), or a box
 * shadow on the inner or outer edge. A vector figure's stroke is drawn on the figure.
 */
export function strokeCss(layer: Pick<Layer, "strokes">, ctx: StrokeContext): Partial<Record<(typeof STROKE_PROPS)[number], string>> {
  const stroke = colorStrokeOf(layer, ctx.colors);
  if (!stroke) return {};
  const width = `${stroke.width}px`;
  if (ctx.isText) return { WebkitTextStroke: `${width} ${stroke.color}` };
  if (ctx.vector) return {};
  if (stroke.align === "inside") return { boxShadow: `inset 0 0 0 ${width} ${stroke.color}` };
  if (stroke.align === "outside") return { boxShadow: `0 0 0 ${width} ${stroke.color}` };
  const half = `${Number(stroke.width) / 2}px`;
  const style = stroke.style ?? "solid";
  // shortcut: a dashed stroke on rounded corners stays an outline, which may not follow the curve in every browser.
  if (ctx.rounded && style === "solid") return { boxShadow: `inset 0 0 0 ${half} ${stroke.color}, 0 0 0 ${half} ${stroke.color}` };
  return { outline: `${width} ${style} ${stroke.color}`, outlineOffset: `-${half}` };
}

/** Puts the stroke on the element, replacing any earlier one. */
export function applyStrokes(el: HTMLElement, layer: Pick<Layer, "strokes">, ctx: StrokeContext): void {
  const style = el.style as unknown as Record<string, string>;
  for (const prop of STROKE_PROPS) style[prop] = "";
  Object.assign(el.style, strokeCss(layer, ctx));
}
