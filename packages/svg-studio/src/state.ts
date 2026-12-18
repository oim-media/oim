/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  bakeLayerTransform,
  convertLayerToPath,
  createLayerId,
  createNewDocument,
  deleteLayerFromTree,
  duplicateLayerInTree,
  groupLayersInTree,
  reorderLayerExtremeInTree,
  ungroupLayerInTree,
  extractDefsPathMap,
  findLayerById,
  hydrateDocumentFromSvg,
  reorderLayerInTree,
  updateLayerInTree,
  type SvgDocument,
  type SvgLayerNode,
} from "./document";
import {
  deletePathNode,
  insertNodeOnSegment,
  moveCommandAnchor,
  moveControlHandle,
  parsePathToCommands,
  serializeCommandsToPath,
  transformCommands,
  type EditablePathCommand,
} from "./path-editor";

/** The vector mode's state: the document plus its own undo, separate from the editor's. */
export type VectorState = { doc: SvgDocument; selection: string[]; past: SvgDocument[]; future: SvgDocument[] };

export type VectorAction =
  | { type: "select"; ids: string[] }
  | { type: "moveNode"; layerId: string; index: number; x: number; y: number }
  | { type: "moveHandle"; layerId: string; index: number; handle: "cp1" | "cp2"; x: number; y: number }
  | { type: "insertNode"; layerId: string; segmentIndex: number; t?: number }
  | { type: "deleteNode"; layerId: string; index: number }
  | { type: "setLayerPaint"; layerId: string; fill?: string; stroke?: string; strokeWidth?: string }
  | { type: "addLayerFromSvg"; svg: string; name?: string }
  | { type: "deleteLayer"; layerId: string }
  | { type: "reorderLayer"; layerId: string; direction: "up" | "down" }
  | { type: "addShape"; shape: ShapeKind; x: number; y: number; w: number; h: number }
  | { type: "addPath"; d: string }
  | { type: "moveLayers"; ids: string[]; dx: number; dy: number }
  | { type: "setTransform"; layerId: string; tx?: number; ty?: number; scaleX?: number; scaleY?: number; rotation?: number }
  | { type: "duplicate"; ids: string[] }
  | { type: "deleteLayers"; ids: string[] }
  | { type: "arrange"; layerId: string; to: "front" | "back" }
  | { type: "group"; ids: string[] }
  | { type: "ungroup"; layerId: string }
  | { type: "convertToPath"; layerId: string }
  | { type: "setVisible"; ids: string[]; visible: boolean }
  | { type: "setLocked"; ids: string[]; locked: boolean }
  | { type: "rename"; layerId: string; name: string }
  | { type: "moveLayer"; layerId: string; parentId: string | null; index: number }
  | { type: "undo" }
  | { type: "redo" };

export type ShapeKind = "rect" | "ellipse" | "line" | "polygon";

const BASE = { visible: true, locked: false, tx: 0, ty: 0, scaleX: 1, scaleY: 1, rotation: 0 };

/** A new shape filling the box (x, y, w, h) in document units. */
function shapeLayer(shape: ShapeKind, x: number, y: number, w: number, h: number): SvgLayerNode {
  const id = createLayerId(shape);
  const fill = { fill: "#d4d4d8", stroke: "#18181b", strokeWidth: "2" };
  switch (shape) {
    case "rect":
      return { ...BASE, ...fill, id, kind: "rect", name: "Rectangle", x, y, width: w, height: h };
    case "ellipse":
      return { ...BASE, ...fill, id, kind: "ellipse", name: "Ellipse", cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 };
    case "line":
      return { ...BASE, id, kind: "line", name: "Line", x1: x, y1: y, x2: x + w, y2: y + h, fill: "none", stroke: "#18181b", strokeWidth: "2" };
    case "polygon": {
      // A hexagon inscribed in the box.
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        return `${+(x + w / 2 + (w / 2) * Math.cos(a)).toFixed(2)},${+(y + h / 2 + (h / 2) * Math.sin(a)).toFixed(2)}`;
      });
      return { ...BASE, ...fill, id, kind: "polygon", name: "Polygon", points: pts.join(" ") };
    }
  }
}

/** Ids at the top level of the selection whose layers exist and are not locked. */
function editable(doc: SvgDocument, ids: string[]): string[] {
  return ids.filter((id) => {
    const l = findLayerById(doc.layers, id);
    return l && !l.locked;
  });
}

function parentOf(layers: SvgLayerNode[], id: string, parent: SvgLayerNode | null = null): SvgLayerNode | null | undefined {
  for (const l of layers) {
    if (l.id === id) return parent;
    if (l.children) {
      const p = parentOf(l.children, id, l);
      if (p !== undefined) return p;
    }
  }
  return undefined;
}

const isIdentity = (l: SvgLayerNode) => l.tx === 0 && l.ty === 0 && l.scaleX === 1 && l.scaleY === 1 && l.rotation === 0;

/** Moves a layer to index in parentId's children (null = top level), keeping where it is drawn. */
function moveLayer(doc: SvgDocument, id: string, parentId: string | null, index: number): SvgDocument {
  const layer = findLayerById(doc.layers, id);
  const target = parentId === null ? null : findLayerById(doc.layers, parentId);
  if (!layer || (parentId !== null && target?.kind !== "group")) return doc;
  if (target && findLayerById([layer], target.id)) return doc; // into itself or its own child
  const defs = extractDefsPathMap(doc.defsXml);
  let layers = doc.layers;
  // A group's transform would apply to a layer entering or leaving it: bake both groups first.
  for (const g of [parentOf(layers, id), target]) {
    if (g && !isIdentity(g)) layers = updateLayerInTree(layers, g.id, (x) => bakeLayerTransform(x, 2, defs));
  }
  const node = findLayerById(layers, id)!;
  layers = deleteLayerFromTree(layers, id);
  const insert = (list: SvgLayerNode[]) => {
    const out = [...list];
    out.splice(Math.max(0, Math.min(index, out.length)), 0, node);
    return out;
  };
  layers = parentId === null ? insert(layers) : updateLayerInTree(layers, parentId, (g) => ({ ...g, children: insert(g.children ?? []) }));
  return { ...doc, layers };
}

/** Undo keeps this many steps; a long session must not grow without bound. */
const MAX_UNDO = 100;

/** Opens an SVG (or an empty document of the layer's size). Throws with the engine's reason. */
export function openVector(svgXml?: string, size?: { w: number; h: number }): VectorState {
  const doc = svgXml ? hydrateDocumentFromSvg(svgXml) : createNewDocument({ width: size?.w ?? 512, height: size?.h ?? 512 });
  return { doc, selection: [], past: [], future: [] };
}

/** Node edits work on path data: a rect or circle becomes a path the first time its nodes move. */
function editPath(doc: SvgDocument, layerId: string, edit: (cmds: EditablePathCommand[]) => EditablePathCommand[]): SvgDocument {
  const layer = findLayerById(doc.layers, layerId);
  if (!layer || layer.kind === "group") return doc;
  const defs = extractDefsPathMap(doc.defsXml);
  // Nodes are edited where they are drawn: the layer's own transform goes into its path data first.
  const asPath = bakeLayerTransform(layer.kind === "path" ? layer : convertLayerToPath(layer, defs), 2, defs);
  const before = parsePathToCommands(asPath.d ?? "");
  const after = edit(before);
  if (after === before && asPath === layer) return doc;
  const d = serializeCommandsToPath(after, 2);
  return { ...doc, layers: updateLayerInTree(doc.layers, layerId, () => ({ ...asPath, d })) };
}

/** Scale k then translate (tx, ty), baked into path data; strokes scale with the drawing. */
function fitLayers(layers: SvgLayerNode[], k: number, tx: number, ty: number): SvgLayerNode[] {
  return layers.map((l) => {
    const id = createLayerId(l.kind);
    if (l.kind === "group") return { ...l, id, children: fitLayers(l.children ?? [], k, tx, ty) };
    const p = l.kind === "path" ? l : convertLayerToPath(l);
    const d = serializeCommandsToPath(transformCommands(parsePathToCommands(p.d ?? ""), tx, ty, k, k), 2);
    const sw = Number(p.strokeWidth);
    return { ...p, id, d, strokeWidth: Number.isFinite(sw) && p.strokeWidth ? String(+(sw * k).toFixed(3)) : p.strokeWidth };
  });
}

/** An added drawing keeps its proportions and fills 80% of the document, centred. */
function addFitted(doc: SvgDocument, svg: string, name?: string): SvgLayerNode[] {
  const src = hydrateDocumentFromSvg(svg);
  const a = src.global.viewBox, b = doc.global.viewBox;
  const k = 0.8 * Math.min(b.width / a.width, b.height / a.height);
  const tx = b.minX + b.width / 2 - k * (a.minX + a.width / 2);
  const ty = b.minY + b.height / 2 - k * (a.minY + a.height / 2);
  const fitted = fitLayers(src.layers, k, tx, ty);
  return name ? fitted.map((l, i) => ({ ...l, name: fitted.length > 1 ? `${name} ${i + 1}` : name })) : fitted;
}

function edit(doc: SvgDocument, action: VectorAction): SvgDocument {
  switch (action.type) {
    case "moveNode":
      return editPath(doc, action.layerId, (c) => moveCommandAnchor(c, action.index, action.x, action.y));
    case "moveHandle":
      return editPath(doc, action.layerId, (c) => moveControlHandle(c, action.index, action.handle, action.x, action.y));
    case "insertNode":
      return editPath(doc, action.layerId, (c) => insertNodeOnSegment(c, action.segmentIndex, action.t).commands);
    case "deleteNode":
      return editPath(doc, action.layerId, (c) => deletePathNode(c, action.index));
    case "setLayerPaint": {
      if (!findLayerById(doc.layers, action.layerId)) return doc;
      const { type: _t, layerId: _l, ...paint } = action;
      const set = Object.fromEntries(Object.entries(paint).filter(([, v]) => v !== undefined));
      return { ...doc, layers: updateLayerInTree(doc.layers, action.layerId, (l) => ({ ...l, ...set })) };
    }
    case "addLayerFromSvg": {
      const added = addFitted(doc, action.svg, action.name);
      return { ...doc, layers: [...doc.layers, ...added] };
    }
    case "deleteLayer":
      return findLayerById(doc.layers, action.layerId) ? { ...doc, layers: deleteLayerFromTree(doc.layers, action.layerId) } : doc;
    case "reorderLayer":
      return { ...doc, layers: reorderLayerInTree(doc.layers, action.layerId, action.direction) };
    case "addShape": {
      const w = Math.abs(action.w), h = Math.abs(action.h);
      if (w === 0 || (h === 0 && action.shape !== "line")) return doc;
      const x = action.w < 0 ? action.x + action.w : action.x;
      const y = action.h < 0 ? action.y + action.h : action.y;
      return { ...doc, layers: [...doc.layers, shapeLayer(action.shape, x, y, w, action.shape === "line" ? action.h : h)] };
    }
    case "addPath":
      return action.d.trim()
        ? { ...doc, layers: [...doc.layers, { ...BASE, id: createLayerId("path"), kind: "path", name: "Path", d: action.d, fill: "none", stroke: "#18181b", strokeWidth: "2" }] }
        : doc;
    case "moveLayers": {
      const ids = editable(doc, action.ids);
      if (ids.length === 0 || (action.dx === 0 && action.dy === 0)) return doc;
      let layers = doc.layers;
      for (const id of ids) layers = updateLayerInTree(layers, id, (l) => ({ ...l, tx: l.tx + action.dx, ty: l.ty + action.dy }));
      return { ...doc, layers };
    }
    case "setTransform": {
      const l = findLayerById(doc.layers, action.layerId);
      if (!l || l.locked) return doc;
      const { type: _t, layerId: _l, ...t } = action;
      const set = Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined && Number.isFinite(v)));
      return { ...doc, layers: updateLayerInTree(doc.layers, action.layerId, (x) => ({ ...x, ...set })) };
    }
    case "duplicate": {
      let layers = doc.layers;
      for (const id of action.ids) layers = duplicateLayerInTree(layers, id).layers;
      return layers === doc.layers ? doc : { ...doc, layers };
    }
    case "deleteLayers": {
      let layers = doc.layers;
      for (const id of editable(doc, action.ids)) layers = deleteLayerFromTree(layers, id);
      return layers === doc.layers ? doc : { ...doc, layers };
    }
    case "arrange":
      return findLayerById(doc.layers, action.layerId) ? { ...doc, layers: reorderLayerExtremeInTree(doc.layers, action.layerId, action.to) } : doc;
    case "group": {
      const g = groupLayersInTree(doc.layers, action.ids);
      return g.groupId ? { ...doc, layers: g.layers } : doc;
    }
    case "ungroup": {
      const g = findLayerById(doc.layers, action.layerId);
      if (!g || g.kind !== "group") return doc;
      // The group's own transform goes into its children first, so nothing moves.
      const baked = bakeLayerTransform(g, 2, extractDefsPathMap(doc.defsXml));
      return { ...doc, layers: ungroupLayerInTree(updateLayerInTree(doc.layers, g.id, () => baked), g.id) };
    }
    case "convertToPath": {
      const l = findLayerById(doc.layers, action.layerId);
      if (!l || l.kind === "path" || l.kind === "group") return doc;
      const p = convertLayerToPath(l, extractDefsPathMap(doc.defsXml));
      return { ...doc, layers: updateLayerInTree(doc.layers, l.id, () => ({ ...p, id: l.id, name: l.name })) };
    }
    case "setVisible":
    case "setLocked": {
      const key = action.type === "setVisible" ? "visible" : "locked";
      const value = action.type === "setVisible" ? action.visible : action.locked;
      const ids = action.ids.filter((id) => findLayerById(doc.layers, id)?.[key] !== value);
      if (ids.length === 0) return doc;
      let layers = doc.layers;
      for (const id of ids) layers = updateLayerInTree(layers, id, (l) => ({ ...l, [key]: value }));
      return { ...doc, layers };
    }
    case "rename": {
      const name = action.name.trim();
      const l = findLayerById(doc.layers, action.layerId);
      if (!l || !name || l.name === name) return doc;
      return { ...doc, layers: updateLayerInTree(doc.layers, l.id, (x) => ({ ...x, name })) };
    }
    case "moveLayer":
      return moveLayer(doc, action.layerId, action.parentId, action.index);
    default:
      return doc;
  }
}

/** What is selected after an edit: new layers, a new group, or what survived. */
function nextSelection(prev: VectorState, doc: SvgDocument, action: VectorAction): string[] {
  const before = new Set(prev.doc.layers.map((l) => l.id));
  const added = doc.layers.filter((l) => !before.has(l.id)).map((l) => l.id);
  if (["addLayerFromSvg", "addShape", "addPath", "duplicate", "group"].includes(action.type)) return added;
  if (action.type === "ungroup") return doc.layers.filter((l) => !before.has(l.id) || l.id === action.layerId).map((l) => l.id);
  return prev.selection.filter((id) => findLayerById(doc.layers, id));
}

export function vectorReducer(state: VectorState, action: VectorAction): VectorState {
  switch (action.type) {
    case "select":
      return { ...state, selection: action.ids };
    case "undo": {
      const prev = state.past.at(-1);
      return prev ? { ...state, doc: prev, past: state.past.slice(0, -1), future: [state.doc, ...state.future] } : state;
    }
    case "redo": {
      const [next, ...rest] = state.future;
      return next ? { ...state, doc: next, past: [...state.past, state.doc], future: rest } : state;
    }
    default: {
      const doc = edit(state.doc, action);
      if (doc === state.doc) return state;
      const selection = nextSelection(state, doc, action);
      return { doc, selection, past: [...state.past, state.doc].slice(-MAX_UNDO), future: [] };
    }
  }
}
