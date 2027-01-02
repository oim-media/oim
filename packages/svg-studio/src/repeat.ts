/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  createLayerId,
  extractDefsPathMap,
  getLayerLocalPivot,
  type SvgDocument,
  type SvgLayerNode,
} from './document';

/** How the copies of a layer change one after another. */
export interface RepeatOptions {
  copies: number;
  /** Step between one copy and the next. */
  dx?: number;
  dy?: number;
  /** Degrees each copy turns on top of the one before. */
  rotate?: number;
  /** Point the copies turn around; without it each one turns on its own pivot. */
  around?: { x: number; y: number };
  /** What the last copy reaches: size (1 = same), opacity (0 to 1), colour (hex). */
  scaleTo?: number;
  opacityTo?: number;
  colorTo?: string;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** The plain colour of a layer a repeat can change: its fill, or its stroke when it has no fill. */
export function repeatColor(layer: SvgLayerNode): { field: 'fill' | 'stroke'; color: string } | null {
  const field = !layer.fill || layer.fill === 'none' || layer.fill === 'transparent' ? 'stroke' : 'fill';
  const color = layer[field]?.trim() ?? '';
  return HEX.test(color) ? { field, color } : null;
}

const channels = (hex: string) => {
  const h = hex.length === 4 ? hex.replace(/[^#]/g, '$&$&') : hex;
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
};

const mix = (from: string, to: string, t: number) => {
  const end = channels(to);
  return `#${channels(from)
    .map((c, i) => Math.round(c + (end[i] - c) * t).toString(16).padStart(2, '0'))
    .join('')}`;
};

const withNewIds = (node: SvgLayerNode): SvgLayerNode => ({
  ...node,
  id: createLayerId(node.id.replace(/-\d+$/, '')),
  children: node.children?.map(withNewIds),
});

/** Puts `copies` copies of a layer right above it, each one changed a little more than the one before. */
export function repeatLayer(
  doc: SvgDocument,
  id: string,
  { copies, dx = 0, dy = 0, rotate = 0, around, scaleTo = 1, opacityTo, colorTo }: RepeatOptions
): { doc: SvgDocument; ids: string[] } {
  const ids: string[] = [];
  const defs = extractDefsPathMap(doc.defsXml);

  const copiesOf = (layer: SvgLayerNode): SvgLayerNode[] => {
    const pivot = getLayerLocalPivot(layer, defs);
    const paint = colorTo ? repeatColor(layer) : null;
    return Array.from({ length: copies }, (_, i) => {
      const n = i + 1;
      const t = n / copies;
      const k = 1 + (scaleTo - 1) * t;
      const copy: SvgLayerNode = {
        ...withNewIds(layer),
        name: `${layer.name} ${n + 1}`,
        tx: layer.tx + dx * n,
        ty: layer.ty + dy * n,
        scaleX: layer.scaleX * k,
        scaleY: layer.scaleY * k,
        rotation: (layer.rotation + rotate * n) % 360,
      };
      if (around) {
        const r = (rotate * n * Math.PI) / 180;
        const x = pivot.x + copy.tx - around.x;
        const y = pivot.y + copy.ty - around.y;
        copy.tx += x * Math.cos(r) - y * Math.sin(r) - x;
        copy.ty += x * Math.sin(r) + y * Math.cos(r) - y;
      }
      if (opacityTo !== undefined) {
        const from = Number(layer.opacity || 1);
        copy.opacity = String(Math.round((from + (opacityTo - from) * t) * 1000) / 1000);
      }
      if (paint) copy[paint.field] = mix(paint.color, colorTo!, t);
      ids.push(copy.id);
      return copy;
    });
  };

  const walk = (layers: SvgLayerNode[]): SvgLayerNode[] =>
    layers.flatMap((l) =>
      l.id === id ? [l, ...copiesOf(l)] : [l.children ? { ...l, children: walk(l.children) } : l]
    );

  return { doc: { ...doc, layers: walk(doc.layers) }, ids };
}
