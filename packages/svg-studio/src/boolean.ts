/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Unite, subtract and intersect shapes. Its own entry point: path-bool is only for who combines.
import { FillRule, PathBoolean, PathBooleanOperation, pathFromPathData, pathToPathData } from "path-bool";
import { bakeLayerTransform, convertLayerToPath, extractDefsPathMap, type SvgDocument, type SvgLayerNode } from "./document";
import { computeCommandsBBox, parsePathToCommands, serializeCommandsToPath, type EditablePathCommand } from "./path-editor";

export type CombineOp = "unite" | "subtract" | "intersect";

/** Why the shapes cannot be combined. `empty` and `failed` are only known after trying. */
export type CombineProblem = "few" | "parents" | "locked" | "hidden" | "effects" | "open" | "empty" | "failed";

export type CombineResult = { ok: true; doc: SvgDocument; id: string } | { ok: false; problem: CombineProblem };

const OPERATIONS = {
  unite: PathBooleanOperation.Union,
  subtract: PathBooleanOperation.Difference,
  intersect: PathBooleanOperation.Intersection,
} as const;

// The engine's default of 1 decimal is visible on a 24 px icon.
const DECIMALS = 3;

const INHERITED = [
  "fill", "fillOpacity", "fillRule", "stroke", "strokeWidth", "strokeOpacity", "strokeLinecap", "strokeLinejoin",
  "strokeMiterlimit", "strokeDasharray", "strokeDashoffset", "paintOrder",
] as const satisfies readonly (keyof SvgLayerNode)[];

/** The list that holds every one of the ids, or null when they live in different groups. */
function siblingsOf(layers: SvgLayerNode[], ids: string[]): SvgLayerNode[] | null {
  if (ids.every((id) => layers.some((l) => l.id === id))) return layers;
  for (const l of layers) {
    const found = l.children && siblingsOf(l.children, ids);
    if (found) return found;
  }
  return null;
}

/** A layer as paths in its parent's space, each with the paint its group gives it. */
function outlinesOf(layer: SvgLayerNode, defs: Record<string, string>): SvgLayerNode[] {
  if (layer.kind !== "group") return [bakeLayerTransform(convertLayerToPath(layer, defs, DECIMALS), DECIMALS, defs)];
  return (bakeLayerTransform(layer, DECIMALS, defs).children ?? []).flatMap((child) => {
    const painted = { ...child, opacity: String(Number(child.opacity ?? 1) * Number(layer.opacity ?? 1)) };
    for (const key of INHERITED) if (!painted[key]) Object.assign(painted, { [key]: layer[key] });
    return outlinesOf(painted, defs);
  });
}

function subpathsOf(path: SvgLayerNode): EditablePathCommand[][] {
  const subpaths: EditablePathCommand[][] = [];
  for (const cmd of parsePathToCommands(path.d ?? "")) {
    if (cmd.type === "M" || subpaths.length === 0) subpaths.push([]);
    subpaths[subpaths.length - 1].push(cmd);
  }
  return subpaths;
}

const isUnfilled = (path: SvgLayerNode, doc: SvgDocument) => ["none", "transparent"].includes(path.fill || doc.global.fill);

function layerProblem(layer: SvgLayerNode, doc: SvgDocument, defs: Record<string, string>): CombineProblem | null {
  if (layer.locked) return "locked";
  if (!layer.visible) return "hidden";
  if ([layer.clipPath, layer.mask, layer.filter].some((v) => v && v !== "none")) return "effects";
  if (layer.kind === "group") {
    for (const child of layer.children ?? []) {
      const problem = layerProblem(child, doc, defs);
      if (problem) return problem;
    }
  }
  const outlines = outlinesOf(layer, defs);
  // An open path has an area only when it is filled: SVG closes it to paint the fill.
  const hasArea = (path: SvgLayerNode) => {
    const subpaths = path.kind === "path" ? subpathsOf(path) : [];
    return subpaths.length > 0 && (!isUnfilled(path, doc) || subpaths.every((s) => s[s.length - 1].type === "Z"));
  };
  return outlines.length > 0 && layer.kind !== "line" && outlines.every(hasArea) ? null : "open";
}

/** Why the selected layers cannot be combined, or null when they can. */
export function combineProblem(doc: SvgDocument, ids: string[]): CombineProblem | null {
  if (ids.length < 2) return "few";
  const siblings = siblingsOf(doc.layers, ids);
  if (!siblings) return "parents";
  const defs = extractDefsPathMap(doc.defsXml);
  for (const layer of siblings) {
    const problem = ids.includes(layer.id) ? layerProblem(layer, doc, defs) : null;
    if (problem) return problem;
  }
  return null;
}

/** Paths as one path-bool input. Every subpath is closed, as its fill is painted. */
function regionOf(outlines: SvgLayerNode[], doc: SvgDocument) {
  const inputs = outlines.map((path) => ({
    path: [...pathFromPathData(subpathsOf(path).map((s) => `${serializeCommandsToPath(s, DECIMALS)}${s[s.length - 1].type === "Z" ? "" : "Z"}`).join(" "))],
    fillRule: (path.fillRule || doc.global.fillRule) === "evenodd" ? FillRule.EvenOdd : FillRule.NonZero,
  }));
  if (inputs.length === 1) return inputs[0];
  return { path: new PathBoolean(inputs).get(PathBooleanOperation.Union).flat(), fillRule: FillRule.EvenOdd };
}

/**
 * Combines sibling layers into one path, which takes the place, name and look of the bottom one.
 * The document comes back untouched when they cannot be combined or nothing is left.
 */
export function combineLayers(doc: SvgDocument, ids: string[], op: CombineOp): CombineResult {
  const problem = combineProblem(doc, ids);
  if (problem) return { ok: false, problem };
  const siblings = siblingsOf(doc.layers, ids)!;
  const defs = extractDefsPathMap(doc.defsXml);
  const chosen = siblings.filter((l) => ids.includes(l.id));
  const outlines = chosen.map((layer) => outlinesOf(layer, defs));

  let commands: EditablePathCommand[];
  try {
    const regions = new PathBoolean(outlines.map((o) => regionOf(o, doc))).get(OPERATIONS[op]);
    commands = parsePathToCommands(regions.map((r) => pathToPathData(r)).join(" "));
  } catch {
    return { ok: false, problem: "failed" };
  }
  const box = commands.length > 0 ? computeCommandsBBox(commands) : null;
  if (!box || !(box.maxX - box.minX > 0) || !(box.maxY - box.minY > 0)) return { ok: false, problem: "empty" };

  const [bottom] = chosen;
  const result: SvgLayerNode = {
    ...outlines[0][0],
    id: bottom.id,
    name: bottom.name,
    d: serializeCommandsToPath(commands, DECIMALS),
    // Holes do not depend on which way each outline was drawn.
    fillRule: "evenodd",
    pivot: { x: box.cx, y: box.cy },
    oimGlyph: undefined,
  };
  const replace = (layers: SvgLayerNode[]): SvgLayerNode[] =>
    layers === siblings
      ? layers.filter((l) => l === bottom || !ids.includes(l.id)).map((l) => (l === bottom ? result : l))
      : layers.map((l) => (l.children ? { ...l, children: replace(l.children) } : l));
  return { ok: true, doc: { ...doc, layers: replace(doc.layers) }, id: result.id };
}
