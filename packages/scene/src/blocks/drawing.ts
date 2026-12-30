/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// A 2.0 drawing (`geometry.kind: 'paths'`) as SVG markup, coloured from its layer.
import type { Geometry, Layer } from '../../../core/src/v2/schema.js';
import { svgGradientAttrs } from '../../../core/src/v2/svg-gradient.js';
import type { Gradient } from '../../../core/src/v2/upgrade/gradient.js';
import { paintGradient } from '../../../core/src/v2/gradient-presets.js';

type Paths = Extract<Geometry, { kind: 'paths' }>;

// A path's colour comes from the file unvalidated: nothing that could end the declaration
// or load a resource reaches a style, whatever the CSSOM of the host does with it.
const safeColor = (c: string | undefined) => (c && !/[;{}<>"]|url\(|expression\(/i.test(c) ? c : undefined);

/**
 * A 2.0 drawing as SVG markup. A path's `currentColor` is the layer's colour: as a
 * fill its first fill, else its first stroke; as a stroke the other way round.
 * Colours go through CSSOM: a role is a var(), and an invalid value is dropped,
 * not injected into the markup.
 */
let gradientIds = 0;

/** Adds a gradient over a whole viewBox to `defs` and returns the paint that uses it: a drawing's stroke, or a shape's (strokes.ts). */
export function gradientUrl(defs: Element, gradient: Gradient, viewBox: number[]): string {
  const add = (parent: Element, tag: string, attrs: object) => {
    const node = parent.appendChild(parent.ownerDocument.createElementNS(parent.namespaceURI, tag));
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    return node;
  };
  const { tag, attrs, stops } = svgGradientAttrs(gradient, viewBox);
  const id = `oim-sg-${++gradientIds}`;
  const node = add(defs, tag, { id, gradientUnits: 'userSpaceOnUse', ...attrs });
  for (const st of stops) add(node, 'stop', { offset: st.offset, 'stop-color': safeColor(st.color) ?? '#000' });
  return `url(#${id})`;
}

export function drawingSvg(geometry: Paths, link: DrawingLink, tile = false): string {
  return drawingElement(document, geometry, link, tile).outerHTML;
}

/** The drawing as a node of `doc`: colours reach it through CSSOM, which a strict style CSP lets through. */
export function drawingElement(doc: Document, geometry: Paths, link: DrawingLink, tile = false): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', geometry.viewBox.join(' '));
  // A tile is an image: it needs its own size, and literal colours the pattern recolouring can find.
  svg.setAttribute('width', tile ? String(geometry.viewBox[2]) : '100%');
  svg.setAttribute('height', tile ? String(geometry.viewBox[3]) : '100%');
  if (tile) svg.setAttribute('xmlns', NS);
  else {
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.style.setProperty('display', 'block');
  }
  // Lazily created <defs> shared by layer strokeGradient and per-path gradients.
  let defsEl: SVGDefsElement | undefined;
  const ensureDefs = () => (defsEl ??= svg.appendChild(doc.createElementNS(NS, 'defs')) as SVGDefsElement);
  const appendPathGradient = (g: NonNullable<Paths['paths'][number]['fillGradient']>): string => {
    const tag = g.type === 'radial' ? 'radialGradient' : 'linearGradient';
    const grad = ensureDefs().appendChild(doc.createElementNS(NS, tag));
    grad.id = `oim-pg-${++gradientIds}`;
    if (g.units) grad.setAttribute('gradientUnits', g.units);
    if (g.type === 'linear') {
      grad.setAttribute('x1', String(g.x1));
      grad.setAttribute('y1', String(g.y1));
      grad.setAttribute('x2', String(g.x2));
      grad.setAttribute('y2', String(g.y2));
    } else {
      grad.setAttribute('cx', String(g.cx));
      grad.setAttribute('cy', String(g.cy));
      grad.setAttribute('r', String(g.r));
      if (g.fx !== undefined) grad.setAttribute('fx', String(g.fx));
      if (g.fy !== undefined) grad.setAttribute('fy', String(g.fy));
    }
    for (const st of g.stops) {
      const stop = grad.appendChild(doc.createElementNS(NS, 'stop'));
      stop.setAttribute('offset', `${Math.round(st.offset * 10000) / 100}%`);
      stop.setAttribute('stop-color', safeColor(st.color) ?? '#000');
      if (st.opacity !== undefined) stop.setAttribute('stop-opacity', String(st.opacity));
    }
    return `url(#${grad.id})`;
  };

  // A gradient stroke goes on every path, one gradient across the viewBox, as the editor draws it.
  const strokeUrl = link.strokeGradient && gradientUrl(ensureDefs(), link.strokeGradient, geometry.viewBox);
  for (const p of geometry.paths) {
    const el = doc.createElementNS(NS, 'path');
    el.setAttribute('d', p.d);
    const fill = p.fillGradient
      ? appendPathGradient(p.fillGradient)
      : safeColor(p.fill === 'currentColor' ? link.fill ?? 'currentColor' : p.fill);
    const stroke = strokeUrl
      ?? (p.strokeGradient
        ? appendPathGradient(p.strokeGradient)
        : safeColor(p.stroke === 'currentColor' ? link.stroke ?? 'currentColor' : p.stroke));
    if (tile) {
      // Inside a data URI an attribute cannot reach the page.
      el.setAttribute('fill', fill ?? 'none');
      if (stroke) el.setAttribute('stroke', stroke);
    } else {
      el.setAttribute('fill', 'none');
      if (fill) el.style.setProperty('fill', fill);
      // Painted with the layer's colour: a state that changes `fill` paints this path (blocks/states.ts).
      if (fill && p.fill === 'currentColor' && !p.fillGradient) el.dataset.oimFill = '';
      if (stroke) el.style.setProperty('stroke', stroke);
    }
    if (p.strokeWidth !== undefined) el.setAttribute('stroke-width', String(p.strokeWidth));
    if (p.fillRule) el.setAttribute('fill-rule', p.fillRule);
    if (p.cap) el.setAttribute('stroke-linecap', p.cap);
    if (p.join) el.setAttribute('stroke-linejoin', p.join);
    // A 0 0 dash would hide the stroke in some browsers: it draws solid.
    if (p.dash?.some((v) => v > 0)) el.setAttribute('stroke-dasharray', p.dash.join(' '));
    if (p.opacity !== undefined) el.setAttribute('opacity', String(p.opacity));
    if (p.transform) el.setAttribute('transform', `matrix(${p.transform.join(' ')})`);
    svg.appendChild(el);
  }
  return svg;
}

/** A drawing whose first fill is not a flat colour: the fill layer would paint it, cut to the paths. */
export function paintedByFillLayer(layer: Layer): boolean {
  const kind = (layer.fills?.[0] as { kind?: unknown } | undefined)?.kind;
  return kind === 'gradient' || kind === 'pattern' || kind === 'generative';
}

/** The colour a drawing's `currentColor` takes, as CSS or as a literal for a baked tile. */
export type DrawingLink = { fill?: string; stroke?: string; strokeGradient?: Gradient };

export function drawingLink(layer: Layer, color: (v: unknown) => string | undefined): DrawingLink {
  const flat = (paint: unknown) => (paint && typeof paint === 'object' && (paint as { kind?: unknown }).kind === 'color' ? color((paint as { value: unknown }).value) : undefined);
  const fill = flat(layer.fills?.[0]);
  const paint = layer.strokes?.[0]?.paint as { kind?: string; gradient?: Gradient; preset?: string } | undefined;
  const stroke = flat(paint);
  // shortcut: a conic stroke falls back to the flat colour, add it if an editor ever offers one.
  const resolved = paint?.kind === 'gradient' ? paintGradient(paint) : undefined;
  const g = resolved?.type !== 'conic' ? resolved : undefined;
  const strokeGradient = g && { ...g, stops: g.stops.map((s) => ({ ...s, color: color(s.color) ?? s.color })) };
  return { fill: fill ?? stroke, stroke: stroke ?? fill, ...(strokeGradient && { strokeGradient }) };
}
