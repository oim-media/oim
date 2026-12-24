/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
/** Ported from the SVG Studio prototype (src/engine/svgDocumentModel.ts). */
/**
 * Bidirectional Editable SVG Document Model & Canonical OIM-SVG v1 Serializer
 * Works identically in Browser and Node.js (zero DOM dependency for core model/parser/serializer).
 */

import {
  computeCommandsBBox,
  parsePathToCommands,
  primitiveShapeToPathCommands,
  roundCoord,
  serializeCommandsToPath,
  transformCommands,
  type BBox,
  type EditablePathCommand,
} from './path-editor';
import {
  findCanvasPreset,
  type CanvasAnchor9,
  type NewDocumentOptions,
  type ResizeCanvasOptions,
} from './canvas-presets';
import { normalizeSvg, pathsToSvg } from '@oim-media/core/v2';

export type PreserveAspectRatioAlign =
  | 'none'
  | 'xMinYMin'
  | 'xMidYMin'
  | 'xMaxYMin'
  | 'xMinYMid'
  | 'xMidYMid'
  | 'xMaxYMid'
  | 'xMinYMax'
  | 'xMidYMax'
  | 'xMaxYMax';

export interface SvgGlobalAttributes {
  id: string;
  viewBox: { minX: number; minY: number; width: number; height: number };
  responsiveMode: boolean; // When true, omits fixed width/height on root <svg>
  width: string;
  height: string;
  preserveAspectRatioAlign: PreserveAspectRatioAlign;
  preserveAspectRatioMeetOrSlice: 'meet' | 'slice';
  overflow: 'hidden' | 'visible';
  shapeRendering: 'auto' | 'optimizeSpeed' | 'crispEdges' | 'geometricPrecision';
  colorRendering: 'auto' | 'optimizeSpeed' | 'optimizeQuality';
  colorInterpolation: 'auto' | 'sRGB' | 'linearRGB';
  colorInterpolationFilters: 'sRGB' | 'linearRGB';
  color: string; // currentColor
  fill: string;
  fillRule: '' | 'nonzero' | 'evenodd';
  stroke: string;
  strokeWidth: string;
  strokeLinecap: '' | 'butt' | 'round' | 'square';
  strokeLinejoin: '' | 'miter' | 'round' | 'bevel';
  vectorEffect: '' | 'none' | 'non-scaling-stroke';
  role: 'img' | 'presentation';
  ariaHidden: boolean;
  title: string;
  desc: string;
}

export type LayerKind =
  | 'group'
  | 'path'
  | 'rect'
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'polygon'
  | 'use';

export interface SvgLayerNode {
  id: string;
  kind: LayerKind;
  name: string;
  visible: boolean;
  locked: boolean;
  // Geometry (by kind)
  d?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rx?: number;
  cx?: number;
  cy?: number;
  r?: number;
  ry?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  points?: string;
  href?: string;
  // Local transform & OIM pivot
  tx: number;
  ty: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  pivot?: { x: number; y: number };
  // Paint & Stroke attributes
  fill?: string;
  fillOpacity?: string;
  fillRule?: '' | 'nonzero' | 'evenodd';
  stroke?: string;
  strokeWidth?: string;
  strokeOpacity?: string;
  strokeLinecap?: '' | 'butt' | 'round' | 'square';
  strokeLinejoin?: '' | 'miter' | 'round' | 'bevel';
  strokeMiterlimit?: string;
  strokeDasharray?: string;
  strokeDashoffset?: string;
  vectorEffect?: '' | 'none' | 'non-scaling-stroke';
  paintOrder?: '' | 'normal' | 'fill stroke' | 'stroke fill';
  opacity?: string;
  mixBlendMode?: string;
  filter?: string;
  clipPath?: string;
  mask?: string;
  // OIM Semantic metadata
  oimRole?: string;
  oimGlyph?: string;
  isExtrusion?: boolean;
  isTextureOverlay?: boolean;
  // Children for groups
  children?: SvgLayerNode[];
}

export interface SvgDocument {
  global: SvgGlobalAttributes;
  defsXml: string;
  layers: SvgLayerNode[];
}

export const DEFAULT_GLOBAL_ATTRIBUTES: SvgGlobalAttributes = {
  id: '',
  viewBox: { minX: 0, minY: 0, width: 512, height: 140 },
  responsiveMode: true,
  width: '512',
  height: '140',
  preserveAspectRatioAlign: 'xMidYMid',
  preserveAspectRatioMeetOrSlice: 'meet',
  overflow: 'visible',
  shapeRendering: 'auto',
  colorRendering: 'auto',
  colorInterpolation: 'auto',
  colorInterpolationFilters: 'sRGB',
  color: '#E6ECF5',
  fill: '',
  fillRule: '',
  stroke: '',
  strokeWidth: '',
  strokeLinecap: '',
  strokeLinejoin: '',
  vectorEffect: '',
  role: 'img',
  ariaHidden: false,
  title: '',
  desc: '',
};

let layerSeq = 1;
export function createLayerId(prefix = 'layer'): string {
  return `${prefix}-${layerSeq++}`;
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeXmlText(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unescapeXml(val: string): string {
  return val
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseAttributesMap(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1]] = unescapeXml(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function parsePivotAttr(val?: string): { x: number; y: number } | undefined {
  if (!val) return undefined;
  const nums = val.trim().split(/[\s,]+/).map(Number);
  if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1])) {
    return { x: nums[0], y: nums[1] };
  }
  return undefined;
}

function parseTransformAttr(val?: string): {
  tx: number;
  ty: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
} {
  const res = { tx: 0, ty: 0, scaleX: 1, scaleY: 1, rotation: 0 };
  if (!val) return res;

  const translateMatches = [...val.matchAll(/translate\(\s*([^)]+)\)/gi)].map((m) => {
    const parts = m[1].trim().split(/[\s,]+/).map(Number);
    return {
      x: Number.isFinite(parts[0]) ? parts[0] : 0,
      y: Number.isFinite(parts[1]) ? parts[1] : 0,
    };
  });

  const rMatch = val.match(/rotate\(\s*([^)]+)\)/i);
  if (rMatch) {
    const parts = rMatch[1].trim().split(/[\s,]+/).map(Number);
    if (Number.isFinite(parts[0])) res.rotation = parts[0];
  }

  const sMatch = val.match(/scale\(\s*([^)]+)\)/i);
  if (sMatch) {
    const parts = sMatch[1].trim().split(/[\s,]+/).map(Number);
    if (Number.isFinite(parts[0])) {
      res.scaleX = parts[0];
      res.scaleY = Number.isFinite(parts[1]) ? parts[1] : parts[0];
    }
  }

  if (translateMatches.length >= 2 && (sMatch || rMatch)) {
    const first = translateMatches[0];
    const last = translateMatches[translateMatches.length - 1];
    res.tx = roundCoord(first.x + last.x, 2);
    res.ty = roundCoord(first.y + last.y, 2);
  } else if (translateMatches.length === 1) {
    res.tx = translateMatches[0].x;
    res.ty = translateMatches[0].y;
  }

  return res;
}

/**
 * Resolve a `<defs><path id="...">` lookup table so `<use>` layers can compute their BBox or be expanded.
 */
export function extractDefsPathMap(defsXml: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const m of defsXml.matchAll(/<path\b([^>]*?)\/?>/gi)) {
    const attrs = parseAttributesMap(m[1]);
    if (attrs.id && attrs.d) {
      map[attrs.id] = attrs.d;
    }
  }
  return map;
}

/**
 * Compute raw (untransformed local) BBox of a single layer or group.
 */
export function computeRawLayerBBox(
  layer: SvgLayerNode,
  defsPathMap: Record<string, string> = {}
): BBox {
  let rawBox: BBox = { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 };

  if (layer.kind === 'group') {
    const children = layer.children ?? [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ch of children) {
      if (!ch.visible) continue;
      const b = computeLayerBBox(ch, defsPathMap);
      if (b.width === 0 && b.height === 0 && b.minX === 0 && b.minY === 0) continue;
      minX = Math.min(minX, b.minX);
      minY = Math.min(minY, b.minY);
      maxX = Math.max(maxX, b.maxX);
      maxY = Math.max(maxY, b.maxY);
    }
    if (Number.isFinite(minX)) {
      rawBox = {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX,
        height: maxY - minY,
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
      };
    }
  } else if (layer.kind === 'path' && layer.d) {
    rawBox = computeCommandsBBox(parsePathToCommands(layer.d));
  } else if (layer.kind === 'rect') {
    const x = layer.x ?? 0;
    const y = layer.y ?? 0;
    const w = layer.width ?? 0;
    const h = layer.height ?? 0;
    rawBox = { minX: x, minY: y, maxX: x + w, maxY: y + h, width: w, height: h, cx: x + w / 2, cy: y + h / 2 };
  } else if (layer.kind === 'circle') {
    const cx = layer.cx ?? 0;
    const cy = layer.cy ?? 0;
    const r = layer.r ?? 0;
    rawBox = { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r, width: r * 2, height: r * 2, cx, cy };
  } else if (layer.kind === 'ellipse') {
    const cx = layer.cx ?? 0;
    const cy = layer.cy ?? 0;
    const rx = layer.rx ?? 0;
    const ry = layer.ry ?? 0;
    rawBox = { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry, width: rx * 2, height: ry * 2, cx, cy };
  } else if (layer.kind === 'line') {
    const x1 = layer.x1 ?? 0;
    const y1 = layer.y1 ?? 0;
    const x2 = layer.x2 ?? 0;
    const y2 = layer.y2 ?? 0;
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    const maxX = Math.max(x1, x2);
    const maxY = Math.max(y1, y2);
    rawBox = { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
  } else if (layer.kind === 'polygon' && layer.points) {
    const cmds = primitiveShapeToPathCommands({ type: 'polygon', points: layer.points });
    rawBox = computeCommandsBBox(cmds);
  } else if (layer.kind === 'use' && layer.href) {
    const refId = layer.href.replace(/^#/, '');
    const refD = defsPathMap[refId];
    if (refD) {
      const base = computeCommandsBBox(parsePathToCommands(refD));
      const ux = layer.x ?? 0;
      const uy = layer.y ?? 0;
      rawBox = {
        minX: base.minX + ux,
        minY: base.minY + uy,
        maxX: base.maxX + ux,
        maxY: base.maxY + uy,
        width: base.width,
        height: base.height,
        cx: base.cx + ux,
        cy: base.cy + uy,
      };
    }
  }

  return rawBox;
}

/**
 * Resolve the effective local pivot of a layer (explicit pivot or raw geometry centroid).
 */
export function getLayerLocalPivot(
  layer: SvgLayerNode,
  defsPathMap: Record<string, string> = {},
  rawBoxOverride?: BBox
): { x: number; y: number } {
  if (layer.pivot) return layer.pivot;
  const rawBox = rawBoxOverride ?? computeRawLayerBBox(layer, defsPathMap);
  return { x: rawBox.cx, y: rawBox.cy };
}

/**
 * Map a point from layer-local coordinates to SVG world coordinates (exact match with serialized SVG transform).
 */
export function layerLocalToWorldPoint(
  pt: { x: number; y: number },
  layer: SvgLayerNode,
  piv: { x: number; y: number }
): { x: number; y: number } {
  const tx = layer.tx || 0;
  const ty = layer.ty || 0;
  const sx = layer.scaleX ?? 1;
  const sy = layer.scaleY ?? 1;
  const rot = layer.rotation || 0;
  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = (pt.x - piv.x) * sx;
  const dy = (pt.y - piv.y) * sy;
  return {
    x: dx * cos - dy * sin + piv.x + tx,
    y: dx * sin + dy * cos + piv.y + ty,
  };
}

/**
 * Inverse-map a point from SVG world coordinates into layer-local coordinates.
 */
export function worldToLayerLocalPoint(
  pt: { x: number; y: number },
  layer: SvgLayerNode,
  piv: { x: number; y: number }
): { x: number; y: number } {
  const tx = layer.tx || 0;
  const ty = layer.ty || 0;
  const sx = layer.scaleX ?? 1;
  const sy = layer.scaleY ?? 1;
  const rot = layer.rotation || 0;
  const rad = (-rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const wx = pt.x - piv.x - tx;
  const wy = pt.y - piv.y - ty;
  const ux = wx * cos - wy * sin;
  const uy = wx * sin + wy * cos;
  return {
    x: (Math.abs(sx) > 1e-4 ? ux / sx : ux) + piv.x,
    y: (Math.abs(sy) > 1e-4 ? uy / sy : uy) + piv.y,
  };
}

/**
 * Compute BBox of any single layer or group in document coordinates.
 */
export function computeLayerBBox(
  layer: SvgLayerNode,
  defsPathMap: Record<string, string> = {}
): BBox {
  const rawBox = computeRawLayerBBox(layer, defsPathMap);

  const tx = layer.tx || 0;
  const ty = layer.ty || 0;
  const sx = layer.scaleX ?? 1;
  const sy = layer.scaleY ?? 1;
  const rot = layer.rotation || 0;
  if (tx === 0 && ty === 0 && sx === 1 && sy === 1 && rot === 0) {
    return rawBox;
  }

  const piv = getLayerLocalPivot(layer, defsPathMap, rawBox);
  const corners = [
    { x: rawBox.minX, y: rawBox.minY },
    { x: rawBox.maxX, y: rawBox.minY },
    { x: rawBox.maxX, y: rawBox.maxY },
    { x: rawBox.minX, y: rawBox.maxY },
  ];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    const mapped = layerLocalToWorldPoint(pt, layer, piv);
    minX = Math.min(minX, mapped.x);
    minY = Math.min(minY, mapped.y);
    maxX = Math.max(maxX, mapped.x);
    maxY = Math.max(maxY, mapped.y);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function computeDocumentContentBBox(doc: SvgDocument): BBox {
  const defsMap = extractDefsPathMap(doc.defsXml);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const visit = (nodes: SvgLayerNode[]) => {
    for (const n of nodes) {
      if (!n.visible || n.isTextureOverlay) continue;
      const b = computeLayerBBox(n, defsMap);
      if (b.width === 0 && b.height === 0 && b.minX === 0 && b.minY === 0) continue;
      const sw = parseFloat(n.strokeWidth || '0') || 0;
      const pad = sw * 0.6;
      minX = Math.min(minX, b.minX - pad);
      minY = Math.min(minY, b.minY - pad);
      maxX = Math.max(maxX, b.maxX + pad);
      maxY = Math.max(maxY, b.maxY + pad);
    }
  };
  visit(doc.layers);

  if (!Number.isFinite(minX)) {
    return {
      minX: 0,
      minY: 0,
      maxX: doc.global.viewBox.width,
      maxY: doc.global.viewBox.height,
      width: doc.global.viewBox.width,
      height: doc.global.viewBox.height,
      cx: doc.global.viewBox.width / 2,
      cy: doc.global.viewBox.height / 2,
    };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

/**
 * Simple deterministic XML tokenizer/tree-builder for SVG elements (works in Node & Browser).
 */
interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
  rawInner: string;
}

/** What an imported <defs> may keep: paint servers and plain geometry. Nothing that runs or loads. */
const DEFS_TAGS = new Set([
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
]);


/**
 * Rebuilds imported <defs> from the parsed tree instead of copying its text, so the canvas
 * (which renders the document as markup) never receives scripts, handlers or outside links.
 */
function rebuildDefs(nodes: XmlNode[]): string {
  return nodes
    .filter((n) => DEFS_TAGS.has(n.tag))
    .map((n) => {
      const attrs = Object.entries(n.attrs)
        .filter(([k, v]) => !/^on/i.test(k) && k !== 'style' && (!/(^|:)href$/i.test(k) || v.trim().startsWith('#')))
        .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
        .join('');
      const inner = rebuildDefs(n.children);
      return inner ? `<${n.tag}${attrs}>${inner}</${n.tag}>` : `<${n.tag}${attrs}/>`;
    })
    .join('');
}

function parseSimpleXmlChildren(xml: string): XmlNode[] {
  const roots: XmlNode[] = [];
  const stack: { node: XmlNode; innerStart: number }[] = [];
  const tagRe = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^>"']*(?:"[^"]*"|'[^']*'))*\s*)\/?>/g;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(xml)) !== null) {
    const full = m[0];
    if (full.startsWith('<!--')) continue;

    if (m[1]) {
      // Closing tag
      const closeName = m[1];
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].node.tag.toLowerCase() === closeName.toLowerCase()) {
          const popped = stack.splice(s)[0];
          popped.node.rawInner = xml.slice(popped.innerStart, m.index);
          if (popped.node.children.length === 0) {
            popped.node.text = unescapeXml(popped.node.rawInner.trim());
          }
          break;
        }
      }
      continue;
    }

    const openTag = m[2];
    const attrStr = m[3] || '';
    const selfClosing = full.endsWith('/>');
    const node: XmlNode = {
      tag: openTag,
      attrs: parseAttributesMap(attrStr),
      children: [],
      text: '',
      rawInner: '',
    };

    if (stack.length > 0) {
      stack[stack.length - 1].node.children.push(node);
    } else {
      roots.push(node);
    }

    if (!selfClosing) {
      stack.push({ node, innerStart: m.index + full.length });
    }
  }

  return roots;
}

function xmlNodeToLayer(node: XmlNode, idx: number): SvgLayerNode | null {
  const tag = node.tag.toLowerCase();
  const a = node.attrs;

  const baseTransform = parseTransformAttr(a.transform);
  const stylePairs = (a.style || '').split(';').reduce<Record<string, string>>((acc, pair) => {
    const [k, v] = pair.split(':');
    if (k && v) acc[k.trim().toLowerCase()] = v.trim();
    return acc;
  }, {});

  const common: Omit<SvgLayerNode, 'kind'> = {
    id: a.id || createLayerId(tag),
    name:
      a['data-oim-layer-name'] ||
      (a['data-oim-glyph'] ? `Glifo "${a['data-oim-glyph']}"` : '') ||
      a.id ||
      `${tag}-${idx + 1}`,
    visible: a.display !== 'none' && a.visibility !== 'hidden',
    locked: a['data-oim-locked'] === 'true',
    tx: baseTransform.tx,
    ty: baseTransform.ty,
    scaleX: baseTransform.scaleX,
    scaleY: baseTransform.scaleY,
    rotation: baseTransform.rotation,
    pivot: parsePivotAttr(a['data-oim-pivot']),
    fill: a.fill,
    fillOpacity: a['fill-opacity'],
    fillRule: (a['fill-rule'] as SvgLayerNode['fillRule']) || undefined,
    stroke: a.stroke,
    strokeWidth: a['stroke-width'],
    strokeOpacity: a['stroke-opacity'],
    strokeLinecap: (a['stroke-linecap'] as SvgLayerNode['strokeLinecap']) || undefined,
    strokeLinejoin: (a['stroke-linejoin'] as SvgLayerNode['strokeLinejoin']) || undefined,
    strokeMiterlimit: a['stroke-miterlimit'],
    strokeDasharray: a['stroke-dasharray'],
    strokeDashoffset: a['stroke-dashoffset'],
    vectorEffect: (a['vector-effect'] as SvgLayerNode['vectorEffect']) || undefined,
    paintOrder: (a['paint-order'] as SvgLayerNode['paintOrder']) || undefined,
    opacity: a.opacity,
    mixBlendMode: a['mix-blend-mode'] || stylePairs['mix-blend-mode'],
    filter: a.filter,
    clipPath: a['clip-path'],
    mask: a.mask,
    oimRole: a['data-oim-role'],
    oimGlyph: a['data-oim-glyph'],
    isExtrusion: a['data-oim-extrusion'] === 'true' || a['data-role'] === 'extrusion',
    isTextureOverlay: a['data-oim-texture-overlay'] === 'true',
  };

  if (tag === 'g') {
    const children = node.children
      .map((ch, cIdx) => xmlNodeToLayer(ch, cIdx))
      .filter((x): x is SvgLayerNode => x !== null);
    return {
      ...common,
      kind: 'group',
      name: common.isExtrusion ? 'Extrusión 3D' : common.name,
      children,
    };
  }
  if (tag === 'path') {
    return { ...common, kind: 'path', d: a.d || '' };
  }
  if (tag === 'rect') {
    return {
      ...common,
      kind: 'rect',
      x: parseFloat(a.x || '0') || 0,
      y: parseFloat(a.y || '0') || 0,
      width: parseFloat(a.width || '0') || 0,
      height: parseFloat(a.height || '0') || 0,
      rx: a.rx ? parseFloat(a.rx) || 0 : undefined,
    };
  }
  if (tag === 'circle') {
    return {
      ...common,
      kind: 'circle',
      cx: parseFloat(a.cx || '0') || 0,
      cy: parseFloat(a.cy || '0') || 0,
      r: parseFloat(a.r || '0') || 0,
    };
  }
  if (tag === 'ellipse') {
    return {
      ...common,
      kind: 'ellipse',
      cx: parseFloat(a.cx || '0') || 0,
      cy: parseFloat(a.cy || '0') || 0,
      rx: parseFloat(a.rx || '0') || 0,
      ry: parseFloat(a.ry || '0') || 0,
    };
  }
  if (tag === 'line') {
    return {
      ...common,
      kind: 'line',
      x1: parseFloat(a.x1 || '0') || 0,
      y1: parseFloat(a.y1 || '0') || 0,
      x2: parseFloat(a.x2 || '0') || 0,
      y2: parseFloat(a.y2 || '0') || 0,
    };
  }
  if (tag === 'polygon' || tag === 'polyline') {
    return { ...common, kind: 'polygon', points: a.points || '' };
  }
  if (tag === 'use') {
    return {
      ...common,
      kind: 'use',
      href: a.href || a['xlink:href'] || '',
      x: a.x !== undefined ? parseFloat(a.x) || 0 : 0,
      y: a.y !== undefined ? parseFloat(a.y) || 0 : 0,
    };
  }
  return null;
}

/**
 * Hydrate any sanitized SVG XML string into a fully editable SvgDocument.
 */
export function hydrateDocumentFromSvg(svgXml: string): SvgDocument {
  // The module never opens what the core would refuse: it could not export it.
  const check = normalizeSvg(svgXml);
  if (check.ok === false) throw new Error(`This SVG cannot be opened: ${check.reason}`);
  const refused = check.losses.filter((l) => l.kind === 'refused');
  if (refused.length > 0) throw new Error(`This SVG has parts OIM cannot draw: ${refused.map((l) => l.reason).join('; ')}`);
  const roots = parseSimpleXmlChildren(svgXml);
  const svgRoot = roots.find((r) => r.tag.toLowerCase() === 'svg');
  if (!svgRoot) {
    return {
      global: { ...DEFAULT_GLOBAL_ATTRIBUTES },
      defsXml: '',
      layers: [],
    };
  }

  const a = svgRoot.attrs;
  const vbParts = (a.viewBox || a.viewbox || '').trim().split(/[\s,]+/).map(Number);
  const hasVb = vbParts.length === 4 && vbParts.every((n) => Number.isFinite(n));
  const wNum = parseFloat(a.width || '') || 512;
  const hNum = parseFloat(a.height || '') || 140;

  const parParts = (a.preserveAspectRatio || a.preserveaspectratio || 'xMidYMid meet')
    .trim()
    .split(/\s+/);
  const parAlign = (parParts[0] || 'xMidYMid') as PreserveAspectRatioAlign;
  const parMode = parParts[1] === 'slice' ? 'slice' : 'meet';

  let defsXml = '';
  let titleText = '';
  let descText = '';
  const layers: SvgLayerNode[] = [];

  svgRoot.children.forEach((child, idx) => {
    const t = child.tag.toLowerCase();
    if (t === 'defs') {
      defsXml += rebuildDefs(child.children);
    } else if (t === 'title') {
      titleText = child.text;
    } else if (t === 'desc') {
      descText = child.text;
    } else {
      const layer = xmlNodeToLayer(child, idx);
      if (layer) layers.push(layer);
    }
  });

  const global: SvgGlobalAttributes = {
    id: a.id || '',
    viewBox: hasVb
      ? { minX: vbParts[0], minY: vbParts[1], width: vbParts[2], height: vbParts[3] }
      : { minX: 0, minY: 0, width: wNum, height: hNum },
    responsiveMode: !a.width && !a.height,
    width: a.width || String(hasVb ? Math.round(vbParts[2]) : wNum),
    height: a.height || String(hasVb ? Math.round(vbParts[3]) : hNum),
    preserveAspectRatioAlign: parAlign,
    preserveAspectRatioMeetOrSlice: parMode,
    overflow: a.overflow === 'hidden' ? 'hidden' : 'visible',
    shapeRendering: (a['shape-rendering'] as SvgGlobalAttributes['shapeRendering']) || 'auto',
    colorRendering: (a['color-rendering'] as SvgGlobalAttributes['colorRendering']) || 'auto',
    colorInterpolation: (a['color-interpolation'] as SvgGlobalAttributes['colorInterpolation']) || 'auto',
    colorInterpolationFilters:
      a['color-interpolation-filters'] === 'linearRGB' ? 'linearRGB' : 'sRGB',
    color: a.color || '',
    fill: a.fill || '',
    fillRule: (a['fill-rule'] as SvgGlobalAttributes['fillRule']) || '',
    stroke: a.stroke || '',
    strokeWidth: a['stroke-width'] || '',
    strokeLinecap: (a['stroke-linecap'] as SvgGlobalAttributes['strokeLinecap']) || '',
    strokeLinejoin: (a['stroke-linejoin'] as SvgGlobalAttributes['strokeLinejoin']) || '',
    vectorEffect: (a['vector-effect'] as SvgGlobalAttributes['vectorEffect']) || '',
    role: a.role === 'presentation' ? 'presentation' : 'img',
    ariaHidden: a['aria-hidden'] === 'true',
    title: titleText,
    desc: descText,
  };

  return { global, defsXml, layers };
}

/**
 * Bake a layer's static transform into its geometry (for canonical OIM-SVG v1 export or manual commit).
 */
export function bakeLayerTransform(
  layer: SvgLayerNode,
  precision = 1,
  defsPathMap: Record<string, string> = {}
): SvgLayerNode {
  if (layer.kind === 'group') {
    const hasTransform =
      layer.tx !== 0 || layer.ty !== 0 || layer.scaleX !== 1 || layer.scaleY !== 1 || layer.rotation !== 0;
    const baked = (layer.children ?? []).map((ch) => bakeLayerTransform(ch, precision, defsPathMap));
    if (!hasTransform) return { ...layer, children: baked };
    // The group's transform turns about the group's own pivot, so it is applied to the
    // children's path data as one transform, not added to each child's (that turns each child in place).
    const piv = getLayerLocalPivot(layer, defsPathMap);
    const k = Math.sqrt(Math.abs(layer.scaleX * layer.scaleY));
    const apply = (l: SvgLayerNode): SvgLayerNode => {
      if (l.kind === 'group') return { ...l, children: (l.children ?? []).map(apply) };
      const p = l.kind === 'path' ? l : convertLayerToPath(l, defsPathMap);
      const cmds = transformCommands(parsePathToCommands(p.d ?? ''), layer.tx, layer.ty, layer.scaleX, layer.scaleY, layer.rotation, piv.x, piv.y);
      const sw = Number(p.strokeWidth);
      return {
        ...p,
        id: l.id,
        name: l.name,
        d: serializeCommandsToPath(cmds, precision),
        strokeWidth: p.strokeWidth && Number.isFinite(sw) ? String(roundCoord(sw * k, 3)) : p.strokeWidth,
        pivot: undefined,
      };
    };
    const children = baked.map(apply);
    return { ...layer, tx: 0, ty: 0, scaleX: 1, scaleY: 1, rotation: 0, children };
  }

  const hasTransform =
    layer.tx !== 0 || layer.ty !== 0 || layer.scaleX !== 1 || layer.scaleY !== 1 || layer.rotation !== 0;
  if (!hasTransform) return layer;

  if (layer.kind === 'path' && layer.d) {
    const cmds = parsePathToCommands(layer.d);
    const box = computeCommandsBBox(cmds);
    const piv = layer.pivot ?? { x: box.cx, y: box.cy };
    const baked = transformCommands(cmds, layer.tx, layer.ty, layer.scaleX, layer.scaleY, layer.rotation, piv.x, piv.y);
    const nextBox = computeCommandsBBox(baked);
    // The transform scaled the outline too, unless it is told not to.
    const sw = Number(layer.strokeWidth);
    const scalesStroke = layer.strokeWidth && Number.isFinite(sw) && layer.vectorEffect !== 'non-scaling-stroke';
    return {
      ...layer,
      d: serializeCommandsToPath(baked, precision),
      strokeWidth: scalesStroke ? String(roundCoord(sw * Math.sqrt(Math.abs(layer.scaleX * layer.scaleY)), 3)) : layer.strokeWidth,
      tx: 0,
      ty: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      pivot: { x: roundCoord(nextBox.cx, precision), y: roundCoord(nextBox.cy, precision) },
    };
  }

  // Convert primitive to path if rotated/scaled non-trivially, else shift coordinates directly
  if (layer.rotation === 0 && layer.scaleX === 1 && layer.scaleY === 1) {
    if (layer.kind === 'rect') {
      return { ...layer, x: roundCoord((layer.x ?? 0) + layer.tx, precision), y: roundCoord((layer.y ?? 0) + layer.ty, precision), tx: 0, ty: 0 };
    }
    if (layer.kind === 'circle' || layer.kind === 'ellipse') {
      return { ...layer, cx: roundCoord((layer.cx ?? 0) + layer.tx, precision), cy: roundCoord((layer.cy ?? 0) + layer.ty, precision), tx: 0, ty: 0 };
    }
    if (layer.kind === 'line') {
      return {
        ...layer,
        x1: roundCoord((layer.x1 ?? 0) + layer.tx, precision),
        y1: roundCoord((layer.y1 ?? 0) + layer.ty, precision),
        x2: roundCoord((layer.x2 ?? 0) + layer.tx, precision),
        y2: roundCoord((layer.y2 ?? 0) + layer.ty, precision),
        tx: 0,
        ty: 0,
      };
    }
  }

  const asPath = convertLayerToPath(layer, defsPathMap, precision);
  if (asPath.kind === 'path') {
    return bakeLayerTransform(asPath, precision, defsPathMap);
  }
  return layer;
}

/**
 * Convert a primitive shape or `<use>` layer into a directly editable `<path>` layer.
 */
export function convertLayerToPath(
  layer: SvgLayerNode,
  defsPathMap: Record<string, string> = {},
  precision = 1
): SvgLayerNode {
  if (layer.kind === 'path' || layer.kind === 'group') return layer;

  let cmds: EditablePathCommand[] = [];
  if (layer.kind === 'rect') {
    cmds = primitiveShapeToPathCommands({
      type: 'rect',
      x: layer.x ?? 0,
      y: layer.y ?? 0,
      width: layer.width ?? 40,
      height: layer.height ?? 40,
      rx: layer.rx,
    });
  } else if (layer.kind === 'circle') {
    cmds = primitiveShapeToPathCommands({
      type: 'circle',
      cx: layer.cx ?? 0,
      cy: layer.cy ?? 0,
      r: layer.r ?? 20,
    });
  } else if (layer.kind === 'ellipse') {
    cmds = primitiveShapeToPathCommands({
      type: 'ellipse',
      cx: layer.cx ?? 0,
      cy: layer.cy ?? 0,
      rx: layer.rx ?? 30,
      ry: layer.ry ?? 20,
    });
  } else if (layer.kind === 'line') {
    cmds = primitiveShapeToPathCommands({
      type: 'line',
      x1: layer.x1 ?? 0,
      y1: layer.y1 ?? 0,
      x2: layer.x2 ?? 40,
      y2: layer.y2 ?? 40,
    });
  } else if (layer.kind === 'polygon' && layer.points) {
    cmds = primitiveShapeToPathCommands({ type: 'polygon', points: layer.points });
  } else if (layer.kind === 'use' && layer.href) {
    const refId = layer.href.replace(/^#/, '');
    const refD = defsPathMap[refId];
    if (refD) {
      const parsed = parsePathToCommands(refD);
      cmds = transformCommands(parsed, layer.x ?? 0, layer.y ?? 0);
    }
  }

  if (cmds.length === 0) return layer;
  const box = computeCommandsBBox(cmds);
  return {
    ...layer,
    kind: 'path',
    d: serializeCommandsToPath(cmds, precision),
    x: undefined,
    y: undefined,
    width: undefined,
    height: undefined,
    rx: undefined,
    cx: undefined,
    cy: undefined,
    r: undefined,
    ry: undefined,
    x1: undefined,
    y1: undefined,
    x2: undefined,
    y2: undefined,
    points: undefined,
    href: undefined,
    pivot: layer.pivot ?? { x: roundCoord(box.cx, precision), y: roundCoord(box.cy, precision) },
  };
}

/**
 * Shift every layer & reusable `<defs><path>` in a document by (dx, dy) and set integer/normalized viewBox.
 */
export function shiftDocumentGeometry(
  doc: SvgDocument,
  dx: number,
  dy: number,
  newWidth: number,
  newHeight: number,
  precision = 1
): SvgDocument {
  const shiftNode = (n: SvgLayerNode): SvgLayerNode => {
    const next: SvgLayerNode = { ...n };
    if (next.pivot) {
      next.pivot = { x: roundCoord(next.pivot.x + dx, precision), y: roundCoord(next.pivot.y + dy, precision) };
    }
    if (next.kind === 'group') {
      next.children = (next.children ?? []).map(shiftNode);
    } else if (next.kind === 'path' && next.d) {
      const shifted = transformCommands(parsePathToCommands(next.d), dx, dy);
      next.d = serializeCommandsToPath(shifted, precision);
    } else if (next.kind === 'rect') {
      if (next.isTextureOverlay) {
        next.x = 0;
        next.y = 0;
        next.width = newWidth;
        next.height = newHeight;
      } else {
        next.x = roundCoord((next.x ?? 0) + dx, precision);
        next.y = roundCoord((next.y ?? 0) + dy, precision);
      }
    } else if (next.kind === 'circle' || next.kind === 'ellipse') {
      next.cx = roundCoord((next.cx ?? 0) + dx, precision);
      next.cy = roundCoord((next.cy ?? 0) + dy, precision);
    } else if (next.kind === 'line') {
      next.x1 = roundCoord((next.x1 ?? 0) + dx, precision);
      next.y1 = roundCoord((next.y1 ?? 0) + dy, precision);
      next.x2 = roundCoord((next.x2 ?? 0) + dx, precision);
      next.y2 = roundCoord((next.y2 ?? 0) + dy, precision);
    } else if (next.kind === 'polygon' && next.points) {
      const nums = (next.points.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      const pts: string[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        pts.push(`${roundCoord(nums[i] + dx, precision)},${roundCoord(nums[i + 1] + dy, precision)}`);
      }
      next.points = pts.join(' ');
    }
    return next;
  };

  // Shift reusable <path> inside <defs> (keeping <use> relative offsets intact!)
  let nextDefs = doc.defsXml;
  if (nextDefs && (Math.abs(dx) > 1e-4 || Math.abs(dy) > 1e-4)) {
    nextDefs = nextDefs.replace(/<path\b([^>]*?)>/gi, (tag) =>
      tag.replace(/\bd\s*=\s*(["'])([\s\S]*?)\1/i, (_m, q: string, dVal: string) => {
        const shifted = transformCommands(parsePathToCommands(dVal), dx, dy);
        return `d=${q}${serializeCommandsToPath(shifted, precision)}${q}`;
      })
    );
  }

  const intW = Math.max(8, Math.ceil(newWidth));
  const intH = Math.max(8, Math.ceil(newHeight));

  return {
    global: {
      ...doc.global,
      viewBox: { minX: 0, minY: 0, width: intW, height: intH },
      width: String(intW),
      height: String(intH),
    },
    defsXml: nextDefs,
    layers: doc.layers.map(shiftNode),
  };
}

/**
 * Canonical OIM-SVG v1 Normalization:
 * - Bakes static transforms into path nodes
 * - Quantizes viewBox to exact integers (0 0 W H) with optional padding
 * - Writes real BBox centroid as `data-oim-pivot="cx cy"` on every semantic layer/group
 * - Preserves `data-oim-glyph`
 * - If `outlineMode: true`, resolves `<use>` into direct `<path fill="none">` for full `trimDuration` support
 */
export function normalizeDocumentCanonical(
  doc: SvgDocument,
  options: { padding?: number; decimalPrecision?: number; outlineMode?: boolean } = {}
): SvgDocument {
  const padding = options.padding ?? 16;
  const precision = options.decimalPrecision ?? 1;
  const defsMap = extractDefsPathMap(doc.defsXml);

  // 1. Bake transforms and (if outlineMode) convert <use> to direct <path fill="none">
  const processLayer = (n: SvgLayerNode): SvgLayerNode => {
    let cur = bakeLayerTransform(n, precision, defsMap);
    if (options.outlineMode && cur.kind === 'use' && !cur.isExtrusion) {
      cur = convertLayerToPath(cur, defsMap, precision);
      cur.fill = 'none';
      if (!cur.stroke || cur.stroke === 'none') cur.stroke = '#E8FF00';
      if (!cur.strokeWidth) cur.strokeWidth = '2';
      cur.strokeLinecap = 'round';
      cur.strokeLinejoin = 'round';
    }
    if (cur.kind === 'group') {
      cur = { ...cur, children: (cur.children ?? []).map(processLayer) };
    }
    return cur;
  };

  let working: SvgDocument = {
    ...doc,
    layers: doc.layers.map(processLayer),
  };

  // 2. Measure content BBox and translate so viewBox is exact integers `0 0 W H`
  const box = computeDocumentContentBBox(working);
  const dx = -(box.minX - padding);
  const dy = -(box.minY - padding);
  const intW = Math.max(16, Math.ceil(box.width + padding * 2));
  const intH = Math.max(16, Math.ceil(box.height + padding * 2));

  working = shiftDocumentGeometry(working, dx, dy, intW, intH, precision);

  // 3. Compute & stamp real `data-oim-pivot="cx cy"` centroid on every semantic layer/group
  const updatedDefsMap = extractDefsPathMap(working.defsXml);
  const stampPivot = (n: SvgLayerNode): SvgLayerNode => {
    const children = n.kind === 'group' ? (n.children ?? []).map(stampPivot) : undefined;
    const nodeWithChildren = children ? { ...n, children } : n;
    if (n.isExtrusion || n.isTextureOverlay) return nodeWithChildren;
    const b = computeLayerBBox(nodeWithChildren, updatedDefsMap);
    return {
      ...nodeWithChildren,
      pivot: n.pivot ?? { x: roundCoord(b.cx, precision), y: roundCoord(b.cy, precision) },
    };
  };

  return {
    ...working,
    global: {
      ...working.global,
      colorInterpolationFilters: 'sRGB',
    },
    layers: working.layers.map(stampPivot),
  };
}

function serializeLayerNode(
  layer: SvgLayerNode,
  precision = 1,
  includeCanonicalPivot = true,
  defsPathMap: Record<string, string> = {}
): string {
  const attrs: string[] = [];
  if (layer.id) attrs.push(`id="${escapeAttr(layer.id)}"`);
  if (!layer.visible) attrs.push('display="none"');
  if (layer.oimRole) attrs.push(`data-oim-role="${escapeAttr(layer.oimRole)}"`);
  if (layer.oimGlyph) attrs.push(`data-oim-glyph="${escapeAttr(layer.oimGlyph)}"`);
  if (layer.isExtrusion) attrs.push('data-oim-extrusion="true"');
  if (layer.isTextureOverlay) attrs.push('data-oim-texture-overlay="true"');
  if (includeCanonicalPivot && layer.pivot) {
    attrs.push(
      `data-oim-pivot="${roundCoord(layer.pivot.x, precision)} ${roundCoord(layer.pivot.y, precision)}"`
    );
  }

  // Transform attribute if non-identity — always scale & rotate around layer pivot so SVG matches BBox 1:1
  const tfParts: string[] = [];
  const hasScale = layer.scaleX !== 1 || layer.scaleY !== 1;
  const hasRot = Boolean(layer.rotation);
  const hasTrans = Boolean(layer.tx || layer.ty);

  if (hasScale) {
    const piv = getLayerLocalPivot(layer, defsPathMap);
    const px = roundCoord(piv.x, precision);
    const py = roundCoord(piv.y, precision);
    const outX = roundCoord(layer.tx + px, precision);
    const outY = roundCoord(layer.ty + py, precision);
    if (outX !== 0 || outY !== 0) {
      tfParts.push(`translate(${outX} ${outY})`);
    }
    if (hasRot) {
      tfParts.push(`rotate(${roundCoord(layer.rotation, precision)})`);
    }
    tfParts.push(`scale(${roundCoord(layer.scaleX, 2)} ${roundCoord(layer.scaleY, 2)})`);
    if (px !== 0 || py !== 0) {
      tfParts.push(`translate(${roundCoord(-px, precision)} ${roundCoord(-py, precision)})`);
    }
  } else {
    if (hasTrans) {
      tfParts.push(`translate(${roundCoord(layer.tx, precision)} ${roundCoord(layer.ty, precision)})`);
    }
    if (hasRot) {
      const piv = getLayerLocalPivot(layer, defsPathMap);
      const px = roundCoord(piv.x, precision);
      const py = roundCoord(piv.y, precision);
      tfParts.push(`rotate(${roundCoord(layer.rotation, precision)} ${px} ${py})`);
    }
  }
  if (tfParts.length > 0) {
    attrs.push(`transform="${tfParts.join(' ')}"`);
  }

  // Paint / Stroke / Compositing attributes
  if (layer.fill !== undefined && layer.fill !== '') attrs.push(`fill="${escapeAttr(layer.fill)}"`);
  if (layer.fillOpacity && layer.fillOpacity !== '1') attrs.push(`fill-opacity="${escapeAttr(layer.fillOpacity)}"`);
  if (layer.fillRule && layer.fillRule !== 'nonzero') attrs.push(`fill-rule="${escapeAttr(String(layer.fillRule))}"`);
  if (layer.stroke !== undefined && layer.stroke !== '') attrs.push(`stroke="${escapeAttr(layer.stroke)}"`);
  if (layer.strokeWidth !== undefined && layer.strokeWidth !== '') attrs.push(`stroke-width="${escapeAttr(layer.strokeWidth)}"`);
  if (layer.strokeOpacity && layer.strokeOpacity !== '1') attrs.push(`stroke-opacity="${escapeAttr(layer.strokeOpacity)}"`);
  if (layer.strokeLinecap) attrs.push(`stroke-linecap="${escapeAttr(String(layer.strokeLinecap))}"`);
  if (layer.strokeLinejoin) attrs.push(`stroke-linejoin="${escapeAttr(String(layer.strokeLinejoin))}"`);
  if (layer.strokeMiterlimit && layer.strokeMiterlimit !== '4') attrs.push(`stroke-miterlimit="${escapeAttr(layer.strokeMiterlimit)}"`);
  if (layer.strokeDasharray && layer.strokeDasharray !== 'none') attrs.push(`stroke-dasharray="${escapeAttr(layer.strokeDasharray)}"`);
  if (layer.strokeDashoffset && layer.strokeDashoffset !== '0') attrs.push(`stroke-dashoffset="${escapeAttr(layer.strokeDashoffset)}"`);
  if (layer.vectorEffect && layer.vectorEffect !== 'none') attrs.push(`vector-effect="${escapeAttr(String(layer.vectorEffect))}"`);
  if (layer.paintOrder && layer.paintOrder !== 'normal') attrs.push(`paint-order="${escapeAttr(String(layer.paintOrder))}"`);
  if (layer.opacity && layer.opacity !== '1') attrs.push(`opacity="${escapeAttr(layer.opacity)}"`);
  if (layer.mixBlendMode && layer.mixBlendMode !== 'normal') attrs.push(`style="mix-blend-mode:${escapeAttr(layer.mixBlendMode)}"`);
  if (layer.filter) attrs.push(`filter="${escapeAttr(layer.filter)}"`);
  if (layer.clipPath) attrs.push(`clip-path="${escapeAttr(layer.clipPath)}"`);
  if (layer.mask) attrs.push(`mask="${escapeAttr(layer.mask)}"`);

  if (layer.kind === 'group') {
    const inner = (layer.children ?? [])
      .map((ch) => serializeLayerNode(ch, precision, includeCanonicalPivot, defsPathMap))
      .join('');
    return `<g${attrs.length ? ' ' + attrs.join(' ') : ''}>${inner}</g>`;
  }

  if (layer.kind === 'path') {
    const dClean = layer.d
      ? serializeCommandsToPath(parsePathToCommands(layer.d), precision)
      : '';
    return `<path d="${dClean}"${attrs.length ? ' ' + attrs.join(' ') : ''}/>`;
  }
  if (layer.kind === 'rect') {
    const geom = [
      `x="${roundCoord(layer.x ?? 0, precision)}"`,
      `y="${roundCoord(layer.y ?? 0, precision)}"`,
      `width="${roundCoord(layer.width ?? 0, precision)}"`,
      `height="${roundCoord(layer.height ?? 0, precision)}"`,
      ...(layer.rx ? [`rx="${roundCoord(layer.rx, precision)}"`] : []),
    ];
    return `<rect ${geom.join(' ')}${attrs.length ? ' ' + attrs.join(' ') : ''}/>`;
  }
  if (layer.kind === 'circle') {
    const geom = [
      `cx="${roundCoord(layer.cx ?? 0, precision)}"`,
      `cy="${roundCoord(layer.cy ?? 0, precision)}"`,
      `r="${roundCoord(layer.r ?? 0, precision)}"`,
    ];
    return `<circle ${geom.join(' ')}${attrs.length ? ' ' + attrs.join(' ') : ''}/>`;
  }
  if (layer.kind === 'ellipse') {
    const geom = [
      `cx="${roundCoord(layer.cx ?? 0, precision)}"`,
      `cy="${roundCoord(layer.cy ?? 0, precision)}"`,
      `rx="${roundCoord(layer.rx ?? 0, precision)}"`,
      `ry="${roundCoord(layer.ry ?? 0, precision)}"`,
    ];
    return `<ellipse ${geom.join(' ')}${attrs.length ? ' ' + attrs.join(' ') : ''}/>`;
  }
  if (layer.kind === 'line') {
    const geom = [
      `x1="${roundCoord(layer.x1 ?? 0, precision)}"`,
      `y1="${roundCoord(layer.y1 ?? 0, precision)}"`,
      `x2="${roundCoord(layer.x2 ?? 0, precision)}"`,
      `y2="${roundCoord(layer.y2 ?? 0, precision)}"`,
    ];
    return `<line ${geom.join(' ')}${attrs.length ? ' ' + attrs.join(' ') : ''}/>`;
  }
  if (layer.kind === 'polygon') {
    return `<polygon points="${escapeAttr(layer.points || '')}"${attrs.length ? ' ' + attrs.join(' ') : ''}/>`;
  }
  if (layer.kind === 'use') {
    const geom = [`href="${escapeAttr(layer.href || '')}"`];
    if (layer.x) geom.push(`x="${roundCoord(layer.x, precision)}"`);
    if (layer.y) geom.push(`y="${roundCoord(layer.y, precision)}"`);
    return `<use ${geom.join(' ')}${attrs.length ? ' ' + attrs.join(' ') : ''}/>`;
  }
  return '';
}

/**
 * Serialize SvgDocument back to clean, standards-compliant SVG XML preserving ALL global & per-layer attributes.
 */
export function serializeDocumentToSvg(
  doc: SvgDocument,
  options: { decimalPrecision?: number; includeCanonicalPivot?: boolean } = {}
): string {
  const precision = options.decimalPrecision ?? 1;
  const g = doc.global;
  const rootAttrs: string[] = ['xmlns="http://www.w3.org/2000/svg"'];

  if (g.id.trim()) rootAttrs.push(`id="${escapeAttr(g.id.trim())}"`);

  const vb = g.viewBox;
  rootAttrs.push(
    `viewBox="${roundCoord(vb.minX, precision)} ${roundCoord(vb.minY, precision)} ${roundCoord(vb.width, precision)} ${roundCoord(vb.height, precision)}"`
  );

  if (!g.responsiveMode) {
    if (g.width.trim()) rootAttrs.push(`width="${escapeAttr(g.width.trim())}"`);
    if (g.height.trim()) rootAttrs.push(`height="${escapeAttr(g.height.trim())}"`);
  }

  const parStr =
    g.preserveAspectRatioAlign === 'none'
      ? 'none'
      : `${g.preserveAspectRatioAlign} ${g.preserveAspectRatioMeetOrSlice}`;
  if (parStr !== 'xMidYMid meet') {
    rootAttrs.push(`preserveAspectRatio="${parStr}"`);
  }

  if (g.overflow && g.overflow !== 'visible') rootAttrs.push(`overflow="${escapeAttr(String(g.overflow))}"`);
  if (g.shapeRendering && g.shapeRendering !== 'auto') rootAttrs.push(`shape-rendering="${escapeAttr(String(g.shapeRendering))}"`);
  if (g.colorRendering && g.colorRendering !== 'auto') rootAttrs.push(`color-rendering="${escapeAttr(String(g.colorRendering))}"`);
  if (g.colorInterpolation && g.colorInterpolation !== 'auto') rootAttrs.push(`color-interpolation="${escapeAttr(String(g.colorInterpolation))}"`);
  if (g.colorInterpolationFilters) rootAttrs.push(`color-interpolation-filters="${escapeAttr(String(g.colorInterpolationFilters))}"`);
  if (g.color.trim() && g.color !== '#E6ECF5') rootAttrs.push(`color="${escapeAttr(g.color.trim())}"`);
  if (g.fill.trim()) rootAttrs.push(`fill="${escapeAttr(g.fill.trim())}"`);
  if (g.fillRule) rootAttrs.push(`fill-rule="${escapeAttr(String(g.fillRule))}"`);
  if (g.stroke.trim()) rootAttrs.push(`stroke="${escapeAttr(g.stroke.trim())}"`);
  if (g.strokeWidth.trim()) rootAttrs.push(`stroke-width="${escapeAttr(g.strokeWidth.trim())}"`);
  if (g.strokeLinecap) rootAttrs.push(`stroke-linecap="${escapeAttr(String(g.strokeLinecap))}"`);
  if (g.strokeLinejoin) rootAttrs.push(`stroke-linejoin="${escapeAttr(String(g.strokeLinejoin))}"`);
  if (g.vectorEffect && g.vectorEffect !== 'none') rootAttrs.push(`vector-effect="${escapeAttr(String(g.vectorEffect))}"`);

  if (g.ariaHidden) {
    rootAttrs.push('role="presentation"');
    rootAttrs.push('aria-hidden="true"');
  } else if (g.role) {
    rootAttrs.push(`role="${escapeAttr(String(g.role))}"`);
  }

  const parts: string[] = [];
  if (g.title.trim()) parts.push(`<title>${escapeXmlText(g.title.trim())}</title>`);
  if (g.desc.trim()) parts.push(`<desc>${escapeXmlText(g.desc.trim())}</desc>`);
  if (doc.defsXml.trim()) parts.push(`<defs>${doc.defsXml.trim()}</defs>`);
  const defsMap = doc.defsXml ? extractDefsPathMap(doc.defsXml) : {};
  for (const layer of doc.layers) {
    parts.push(serializeLayerNode(layer, precision, options.includeCanonicalPivot ?? true, defsMap));
  }

  return `<svg ${rootAttrs.join(' ')}>${parts.join('')}</svg>`;
}

// ============================================================================
// Pure Immutable Layer Tree Helpers (for Undo/Redo & Atomic Agent Commands)
// ============================================================================

export function findLayerById(layers: SvgLayerNode[], id: string): SvgLayerNode | null {
  for (const l of layers) {
    if (l.id === id) return l;
    if (l.children) {
      const found = findLayerById(l.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function updateLayerInTree(
  layers: SvgLayerNode[],
  id: string,
  updater: (layer: SvgLayerNode) => SvgLayerNode
): SvgLayerNode[] {
  return layers.map((l) => {
    if (l.id === id) return updater(l);
    if (l.children) {
      return { ...l, children: updateLayerInTree(l.children, id, updater) };
    }
    return l;
  });
}

export function deleteLayerFromTree(layers: SvgLayerNode[], id: string): SvgLayerNode[] {
  return layers
    .filter((l) => l.id !== id)
    .map((l) => (l.children ? { ...l, children: deleteLayerFromTree(l.children, id) } : l));
}

export function duplicateLayerInTree(
  layers: SvgLayerNode[],
  id: string
): { layers: SvgLayerNode[]; clonedId: string | null } {
  let clonedId: string | null = null;
  const cloneNode = (n: SvgLayerNode): SvgLayerNode => {
    const nid = createLayerId(n.id.replace(/-\d+$/, ''));
    return {
      ...n,
      id: nid,
      name: `${n.name} copia`,
      tx: n.tx + 12,
      ty: n.ty + 12,
      children: n.children?.map(cloneNode),
    };
  };

  const walk = (list: SvgLayerNode[]): SvgLayerNode[] => {
    const out: SvgLayerNode[] = [];
    for (const item of list) {
      out.push(item.children ? { ...item, children: walk(item.children) } : item);
      if (item.id === id) {
        const copy = cloneNode(item);
        clonedId = copy.id;
        out.push(copy);
      }
    }
    return out;
  };

  return { layers: walk(layers), clonedId };
}

export function reorderLayerInTree(
  layers: SvgLayerNode[],
  id: string,
  direction: 'up' | 'down'
): SvgLayerNode[] {
  const idx = layers.findIndex((l) => l.id === id);
  if (idx !== -1) {
    const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= layers.length) return layers;
    const next = layers.slice();
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    return next;
  }
  return layers.map((l) =>
    l.children ? { ...l, children: reorderLayerInTree(l.children, id, direction) } : l
  );
}

export function groupLayersInTree(
  layers: SvgLayerNode[],
  ids: string[]
): { layers: SvgLayerNode[]; groupId: string | null } {
  const idSet = new Set(ids);
  const matched = layers.filter((l) => idSet.has(l.id));
  if (matched.length < 1) return { layers, groupId: null };

  const groupId = createLayerId('group');
  const firstIdx = layers.findIndex((l) => idSet.has(l.id));
  const remaining = layers.filter((l) => !idSet.has(l.id));
  const groupNode: SvgLayerNode = {
    id: groupId,
    kind: 'group',
    name: "Group",
    visible: true,
    locked: false,
    tx: 0,
    ty: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    children: matched,
  };
  remaining.splice(firstIdx, 0, groupNode);
  return { layers: remaining, groupId };
}

export function ungroupLayerInTree(layers: SvgLayerNode[], groupId: string): SvgLayerNode[] {
  const out: SvgLayerNode[] = [];
  for (const l of layers) {
    if (l.id === groupId && l.kind === 'group' && l.children) {
      for (const ch of l.children) {
        out.push({
          ...ch,
          tx: ch.tx + l.tx,
          ty: ch.ty + l.ty,
        });
      }
    } else if (l.children) {
      out.push({ ...l, children: ungroupLayerInTree(l.children, groupId) });
    } else {
      out.push(l);
    }
  }
  return out;
}

export function flattenAllLayers(layers: SvgLayerNode[]): SvgLayerNode[] {
  const result: SvgLayerNode[] = [];
  const walk = (list: SvgLayerNode[]) => {
    for (const n of list) {
      result.push(n);
      if (n.children) walk(n.children);
    }
  };
  walk(layers);
  return result;
}

// ============================================================================
// New Document Creation, Advanced Canvas Resize, and Context Menu Helpers
// ============================================================================

export function createNewDocument(options: NewDocumentOptions = {}): SvgDocument {
  const preset = findCanvasPreset(options.preset);
  const rawW = options.width ?? preset?.width ?? 512;
  const rawH = options.height ?? preset?.height ?? 512;
  const intW = Math.max(8, Math.round(rawW));
  const intH = Math.max(8, Math.round(rawH));
  const isOutlineTemplate = options.startMode === 'outline_template';
  const cleanId =
    (options.id ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '-') || 'oim-svg-canvas';

  return {
    global: {
      ...DEFAULT_GLOBAL_ATTRIBUTES,
      id: cleanId,
      viewBox: { minX: 0, minY: 0, width: intW, height: intH },
      responsiveMode: options.responsiveMode ?? true,
      width: String(intW),
      height: String(intH),
      fill: isOutlineTemplate ? 'none' : '',
      stroke: isOutlineTemplate ? '#E8FF00' : '',
      strokeWidth: isOutlineTemplate ? '2' : '',
      strokeLinecap: isOutlineTemplate ? 'round' : '',
      strokeLinejoin: isOutlineTemplate ? 'round' : '',
      colorInterpolationFilters: 'sRGB',
    },
    defsXml: '',
    layers: [],
  };
}

export function computeAnchorOffset(
  oldWidth: number,
  oldHeight: number,
  newWidth: number,
  newHeight: number,
  anchor: CanvasAnchor9 = 'c'
): { dx: number; dy: number } {
  const dw = newWidth - oldWidth;
  const dh = newHeight - oldHeight;

  let dx = dw / 2;
  if (anchor === 'nw' || anchor === 'w' || anchor === 'sw') dx = 0;
  else if (anchor === 'ne' || anchor === 'e' || anchor === 'se') dx = dw;

  let dy = dh / 2;
  if (anchor === 'nw' || anchor === 'n' || anchor === 'ne') dy = 0;
  else if (anchor === 'sw' || anchor === 's' || anchor === 'se') dy = dh;

  return { dx, dy };
}

function scaleLayerGeometryUniform(
  node: SvgLayerNode,
  scale: number,
  padX: number,
  padY: number,
  minX: number,
  minY: number,
  precision: number
): SvgLayerNode {
  const mapX = (x: number) => roundCoord((x - minX) * scale + padX, precision);
  const mapY = (y: number) => roundCoord((y - minY) * scale + padY, precision);
  const mapLen = (v: number) => roundCoord(v * scale, precision);

  const next: SvgLayerNode = {
    ...node,
    tx: node.tx ? roundCoord(node.tx * scale, precision) : 0,
    ty: node.ty ? roundCoord(node.ty * scale, precision) : 0,
    pivot: node.pivot ? { x: mapX(node.pivot.x), y: mapY(node.pivot.y) } : undefined,
    children: node.children?.map((ch) =>
      scaleLayerGeometryUniform(ch, scale, padX, padY, minX, minY, precision)
    ),
  };

  if (next.strokeWidth) {
    const sw = parseFloat(next.strokeWidth);
    if (Number.isFinite(sw) && sw > 0) {
      next.strokeWidth = String(roundCoord(Math.max(0.25, sw * scale), 2));
    }
  }

  if (next.kind === 'path' && next.d) {
    const cmds = parsePathToCommands(next.d);
    const shiftedToZero = transformCommands(cmds, -minX, -minY, 1, 1);
    const scaled = transformCommands(shiftedToZero, padX, padY, scale, scale);
    next.d = serializeCommandsToPath(scaled, precision);
  } else if (next.kind === 'rect') {
    next.x = mapX(next.x ?? 0);
    next.y = mapY(next.y ?? 0);
    next.width = Math.max(1, mapLen(next.width ?? 0));
    next.height = Math.max(1, mapLen(next.height ?? 0));
    if (next.rx !== undefined) next.rx = mapLen(next.rx);
    if (next.ry !== undefined) next.ry = mapLen(next.ry);
  } else if (next.kind === 'circle') {
    next.cx = mapX(next.cx ?? 0);
    next.cy = mapY(next.cy ?? 0);
    next.r = Math.max(0.5, mapLen(next.r ?? 0));
  } else if (next.kind === 'ellipse') {
    next.cx = mapX(next.cx ?? 0);
    next.cy = mapY(next.cy ?? 0);
    next.rx = Math.max(0.5, mapLen(next.rx ?? 0));
    next.ry = Math.max(0.5, mapLen(next.ry ?? 0));
  } else if (next.kind === 'line') {
    next.x1 = mapX(next.x1 ?? 0);
    next.y1 = mapY(next.y1 ?? 0);
    next.x2 = mapX(next.x2 ?? 0);
    next.y2 = mapY(next.y2 ?? 0);
  } else if (next.kind === 'polygon' && next.points) {
    const nums = (next.points.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const pts: string[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      pts.push(`${mapX(nums[i])},${mapY(nums[i + 1])}`);
    }
    next.points = pts.join(' ');
  } else if (next.kind === 'use') {
    if (next.x !== undefined) next.x = mapLen(next.x);
    if (next.y !== undefined) next.y = mapLen(next.y);
  }

  return next;
}

export function resizeCanvasDocument(
  doc: SvgDocument,
  options: ResizeCanvasOptions
): SvgDocument {
  const intW = Math.max(8, Math.round(options.width));
  const intH = Math.max(8, Math.round(options.height));
  const precision = options.decimalPrecision ?? 1;
  const mode = options.mode ?? 'crop';
  const anchor = options.anchor ?? 'c';

  const vb = doc.global.viewBox;
  const oldW = Math.max(1, vb.width);
  const oldH = Math.max(1, vb.height);

  if (mode === 'crop') {
    const { dx: anchorDx, dy: anchorDy } = computeAnchorOffset(oldW, oldH, intW, intH, anchor);
    // Normalize minX/minY back to 0 0 while applying anchor shift
    const dx = -vb.minX + anchorDx;
    const dy = -vb.minY + anchorDy;
    return shiftDocumentGeometry(doc, dx, dy, intW, intH, precision);
  }

  // Proportional aspect-preserving scale centered inside the new canvas
  const scale = Math.min(intW / oldW, intH / oldH);
  const scaledW = oldW * scale;
  const scaledH = oldH * scale;
  const padX = (intW - scaledW) / 2;
  const padY = (intH - scaledH) / 2;

  let nextDefs = doc.defsXml;
  if (nextDefs) {
    nextDefs = nextDefs.replace(/<path\b([^>]*?)>/gi, (tag) =>
      tag.replace(/\bd\s*=\s*(["'])([\s\S]*?)\1/i, (_m, q: string, dVal: string) => {
        const cmds = parsePathToCommands(dVal);
        const shiftedToZero = transformCommands(cmds, -vb.minX, -vb.minY, 1, 1);
        const scaled = transformCommands(shiftedToZero, padX, padY, scale, scale);
        return `d=${q}${serializeCommandsToPath(scaled, precision)}${q}`;
      })
    );
  }

  return {
    global: {
      ...doc.global,
      viewBox: { minX: 0, minY: 0, width: intW, height: intH },
      width: String(intW),
      height: String(intH),
    },
    defsXml: nextDefs,
    layers: doc.layers.map((layer) =>
      scaleLayerGeometryUniform(layer, scale, padX, padY, vb.minX, vb.minY, precision)
    ),
  };
}

export function reorderLayerExtremeInTree(
  layers: SvgLayerNode[],
  id: string,
  position: 'front' | 'back'
): SvgLayerNode[] {
  const idx = layers.findIndex((l) => l.id === id);
  if (idx !== -1) {
    const next = layers.slice();
    const [moved] = next.splice(idx, 1);
    if (position === 'front') next.push(moved);
    else next.unshift(moved);
    return next;
  }
  return layers.map((l) =>
    l.children ? { ...l, children: reorderLayerExtremeInTree(l.children, id, position) } : l
  );
}

export function flipLayersInTree(
  layers: SvgLayerNode[],
  ids: string[],
  axis: 'h' | 'v',
  defsPathMap?: Record<string, string>,
  precision = 1
): SvgLayerNode[] {
  const idSet = new Set(ids);
  const flipNode = (node: SvgLayerNode): SvgLayerNode => {
    if (!idSet.has(node.id)) {
      return node.children ? { ...node, children: node.children.map(flipNode) } : node;
    }
    const bbox = computeLayerBBox(node, defsPathMap);
    const cx = bbox.cx;
    const cy = bbox.cy;

    if (node.kind === 'path' && node.d) {
      const cmds = parsePathToCommands(node.d);
      const sx = axis === 'h' ? -1 : 1;
      const sy = axis === 'v' ? -1 : 1;
      const centered = transformCommands(cmds, -cx, -cy, 1, 1);
      const flipped = transformCommands(centered, cx, cy, sx, sy);
      return {
        ...node,
        d: serializeCommandsToPath(flipped, precision),
      };
    }

    if (node.kind === 'line') {
      return axis === 'h'
        ? { ...node, x1: roundCoord(2 * cx - (node.x1 ?? 0), precision), x2: roundCoord(2 * cx - (node.x2 ?? 0), precision) }
        : { ...node, y1: roundCoord(2 * cy - (node.y1 ?? 0), precision), y2: roundCoord(2 * cy - (node.y2 ?? 0), precision) };
    }

    if (node.kind === 'polygon' && node.points) {
      const nums = (node.points.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      const pts: string[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const nx = axis === 'h' ? roundCoord(2 * cx - nums[i], precision) : nums[i];
        const ny = axis === 'v' ? roundCoord(2 * cy - nums[i + 1], precision) : nums[i + 1];
        pts.push(`${nx},${ny}`);
      }
      return { ...node, points: pts.join(' ') };
    }

    return {
      ...node,
      scaleX: axis === 'h' ? roundCoord(-node.scaleX, 2) : node.scaleX,
      scaleY: axis === 'v' ? roundCoord(-node.scaleY, 2) : node.scaleY,
      pivot: node.pivot ?? { x: roundCoord(cx, precision), y: roundCoord(cy, precision) },
    };
  };

  return layers.map(flipNode);
}

export function alignLayersToCanvas(
  doc: SvgDocument,
  ids: string[],
  mode: 'center-h' | 'center-v',
  precision = 1
): SvgDocument {
  if (ids.length === 0) return doc;
  const defsMap = extractDefsPathMap(doc.defsXml);
  const vb = doc.global.viewBox;
  const targetCx = vb.minX + vb.width / 2;
  const targetCy = vb.minY + vb.height / 2;
  const idSet = new Set(ids);

  const alignNode = (node: SvgLayerNode): SvgLayerNode => {
    if (!idSet.has(node.id)) {
      return node.children ? { ...node, children: node.children.map(alignNode) } : node;
    }
    const bbox = computeLayerBBox(node, defsMap);
    const dx = mode === 'center-h' ? roundCoord(targetCx - bbox.cx, precision) : 0;
    const dy = mode === 'center-v' ? roundCoord(targetCy - bbox.cy, precision) : 0;
    return {
      ...node,
      tx: roundCoord(node.tx + dx, precision),
      ty: roundCoord(node.ty + dy, precision),
      pivot: node.pivot
        ? { x: roundCoord(node.pivot.x + dx, precision), y: roundCoord(node.pivot.y + dy, precision) }
        : undefined,
    };
  };

  return {
    ...doc,
    layers: doc.layers.map(alignNode),
  };
}

function deepCloneLayerFreshIds(
  node: SvgLayerNode,
  dx: number,
  dy: number,
  precision = 1
): SvgLayerNode {
  const newId = createLayerId(node.id.replace(/-\d+$/, '') || node.kind);
  return {
    ...node,
    id: newId,
    name: node.name.endsWith('copia') ? node.name : `${node.name} copia`,
    tx: roundCoord(node.tx + dx, precision),
    ty: roundCoord(node.ty + dy, precision),
    pivot: node.pivot
      ? { x: roundCoord(node.pivot.x + dx, precision), y: roundCoord(node.pivot.y + dy, precision) }
      : undefined,
    children: node.children?.map((ch) => deepCloneLayerFreshIds(ch, 0, 0, precision)),
  };
}

export function cloneLayersForClipboard(layers: SvgLayerNode[], ids: string[]): SvgLayerNode[] {
  const out: SvgLayerNode[] = [];
  for (const id of ids) {
    const found = findLayerById(layers, id);
    if (found) out.push(JSON.parse(JSON.stringify(found)) as SvgLayerNode);
  }
  return out;
}

export function pasteClipboardLayers(
  layers: SvgLayerNode[],
  clipboard: SvgLayerNode[],
  defsPathMap?: Record<string, string>,
  targetPos?: { x: number; y: number },
  precision = 1
): { layers: SvgLayerNode[]; pastedIds: string[] } {
  if (clipboard.length === 0) return { layers, pastedIds: [] };

  let dx = 12;
  let dy = 12;
  if (targetPos) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const item of clipboard) {
      const b = computeLayerBBox(item, defsPathMap);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    if (Number.isFinite(minX) && Number.isFinite(maxX)) {
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      dx = roundCoord(targetPos.x - cx, precision);
      dy = roundCoord(targetPos.y - cy, precision);
    }
  }

  const cloned = clipboard.map((item) => deepCloneLayerFreshIds(item, dx, dy, precision));
  return {
    layers: [...layers, ...cloned],
    pastedIds: cloned.map((c) => c.id),
  };
}


/**
 * The only SVG that leaves the module: the document through normalizeSvg and
 * pathsToSvg, flat paths with nothing the .oim would lose. serializeDocumentToSvg
 * stays the editing format (groups, layer names, pivots).
 */
export function exportCleanSvg(doc: SvgDocument): string {
  const vb = doc.global.viewBox;
  if (doc.layers.length === 0) return pathsToSvg({ viewBox: [vb.minX, vb.minY, vb.width, vb.height], paths: [] });
  // Filters are not made here (textures are layer effects), so their colour space is noise the core reports.
  const defs = extractDefsPathMap(doc.defsXml);
  // Plain path data out: every layer transform is baked in.
  const layers = doc.layers.map((l) => bakeLayerTransform(l, 2, defs));
  const exportable = { ...doc, layers, global: { ...doc.global, colorInterpolationFilters: '' as never } };
  const r = normalizeSvg(serializeDocumentToSvg(exportable, { includeCanonicalPivot: false }));
  if (r.ok === false) throw new Error(`The document cannot be exported: ${r.reason}`);
  if (r.losses.length > 0) throw new Error(`The export would lose: ${r.losses.map((l) => l.reason).join('; ')}`);
  return pathsToSvg(r.value);
}
