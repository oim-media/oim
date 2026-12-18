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
  | { type: "undo" }
  | { type: "redo" };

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
    default:
      return doc;
  }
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
      const selection = action.type === "addLayerFromSvg"
        ? doc.layers.slice(state.doc.layers.length).map((l) => l.id)
        : state.selection.filter((id) => findLayerById(doc.layers, id));
      return { doc, selection, past: [...state.past, state.doc].slice(-MAX_UNDO), future: [] };
    }
  }
}
