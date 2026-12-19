/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// The SVG door. Every SVG that enters a 2.0 document passes here once: it
// becomes path data, and everything that does not survive exactly is named
// as a loss. The output is rebuilt from parsed values, never filtered markup,
// so nothing the door did not read can reach a reader.

import type { PathEntry, PathGradient, SvgPaths } from "../upgrade/svg-paths.js";
import { IDENTITY, gradCoord, multiply, numbersIn, parseTransform, parseUnitPercent, shapeToPath, type Matrix } from "./shapes.js";
import { applyStyles } from "./styles.js";
import { parseSvgXml, type SvgNode } from "./tokenize.js";
import type { LayerPaintHint, NormalizeOptions, SvgLoss } from "./types.js";

export type { LayerPaintHint, NormalizeOptions, SvgLoss } from "./types.js";

export type NormalizeResult =
  | { ok: true; value: SvgPaths; layerPaint?: LayerPaintHint; losses: SvgLoss[]; alt?: string }
  | { ok: false; reason: string; losses: SvgLoss[] };

const SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const GROUPS = new Set(["g", "a", "svg"]);
/** Never drawn on their own; read only when something points at them. */
const DEFINITIONS = new Set(["defs", "symbol", "linearGradient", "radialGradient", "clipPath", "mask", "pattern", "filter", "marker", "style"]);
const QUIET = new Set(["title", "desc", "metadata"]);
const ANIMATION = new Set(["animate", "animateMotion", "animateTransform", "animateColor", "set", "mpath"]);
const TEXT = new Set(["text", "tspan", "textPath"]);

const INHERITED = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "fill-rule", "color", "fill-opacity", "stroke-opacity", "stroke-dasharray", "stroke-dashoffset", "visibility"] as const;

/** Attributes that are read somewhere below, or that never change pixels. */
const READ = new Set([
  ...INHERITED, "id", "class", "transform", "opacity", "display", "clip-path", "mask", "filter", "d", "x", "y", "width", "height",
  "cx", "cy", "r", "rx", "ry", "x1", "y1", "x2", "y2", "points", "href", "viewBox", "preserveAspectRatio", "version", "baseProfile",
  "role", "focusable", "tabindex", "lang", "fill-rule", "clip-rule", "overflow", "enable-background",
]);
/** Read nowhere: named as dropped, so the loss is visible. */
const silentAttribute = (name: string) => name.includes(":") || name.startsWith("xmlns") || name.startsWith("data-") || name.startsWith("aria-");

const MAX_VISITS = 100_000;
const EM = 16;
const UNITS: Record<string, number> = { "": 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, em: EM, ex: EM / 2, rem: EM };
const HORIZONTAL = new Set(["x", "width", "cx", "rx", "x1", "x2", "dx"]);
const VERTICAL = new Set(["y", "height", "cy", "ry", "y1", "y2", "dy"]);

type Paint = { color?: string; gradient?: PathGradient };
type State = { matrix: Matrix; attrs: Record<string, string>; opacity: number; uses: string[] };

class Context {
  losses: SvgLoss[] = [];
  fatal: string | undefined;
  paths: PathEntry[] = [];
  boxes: [number, number, number, number][] = [];
  dashes: { index: number; dash: number[] | null; offset: boolean }[] = [];
  ids = new Map<string, SvgNode>();
  gradients = new Map<string, PathGradient | null>();
  /** Every element walked, <use> copies included: a small file cannot expand without limit. */
  visits = 0;
  constructor(
    public viewBox: number[],
    public maxPaths: number,
    public maxUseDepth: number,
  ) {}

  lose(loss: SvgLoss): void {
    const same = this.losses.some((l) => l.kind === loss.kind && l.element === loss.element && l.attribute === loss.attribute && l.reason === loss.reason);
    if (!same) this.losses.push(loss);
  }

  length(raw: string | undefined, name: string, element: string): number {
    if (raw === undefined) return 0;
    const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(raw);
    if (!m) {
      this.lose({ kind: "refused", element, attribute: name, reason: `${name}="${raw}" is not a length` });
      return 0;
    }
    const value = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === "%") {
      const [w, h] = [this.viewBox[2], this.viewBox[3]];
      const ref = HORIZONTAL.has(name) ? w : VERTICAL.has(name) ? h : Math.sqrt((w * w + h * h) / 2);
      return (value / 100) * ref;
    }
    if (!Object.hasOwn(UNITS, unit)) {
      this.lose({ kind: "refused", element, attribute: name, reason: `the unit "${unit}" in ${name} cannot be resolved` });
      return 0;
    }
    return value * UNITS[unit];
  }
}

export function normalizeSvg(xml: string, opts: NormalizeOptions = {}): NormalizeResult {
  const maxBytes = opts.maxBytes ?? 512 * 1024;
  const parsed = typeof xml === "string" ? parseSvgXml(xml, maxBytes) : { ok: false as const, reason: "not an SVG string" };
  if (!parsed.ok) return { ok: false, reason: parsed.reason, losses: [{ kind: "refused", element: "svg", reason: parsed.reason }] };
  const root = parsed.root;
  if (root.name !== "svg") return fail("the root element is not <svg>", []);

  const early: SvgLoss[] = [];
  applyStyles(root, early);
  const viewBox = viewBoxOf(root);
  if (!viewBox) return fail("the <svg> declares no viewBox nor a size in units", early);

  const ctx = new Context(viewBox, opts.maxPaths ?? 2000, opts.maxUseDepth ?? 8);
  for (const l of early) ctx.lose(l);
  index(root, ctx.ids);

  const alt = root.children.find((c) => c.name === "title")?.text.trim() || undefined;
  walk(root, { matrix: IDENTITY, attrs: {}, opacity: 1, uses: [] }, ctx, true);

  if (ctx.fatal) return fail(ctx.fatal, ctx.losses);
  if (ctx.paths.length === 0) {
    const refused = ctx.losses.find((l) => l.kind === "refused");
    return fail(refused ? `nothing could be drawn: ${refused.reason}` : "nothing to draw", ctx.losses);
  }
  const layerPaint = settleDashes(ctx);
  return { ok: true, value: { viewBox, paths: ctx.paths }, ...(layerPaint ? { layerPaint } : {}), losses: ctx.losses, ...(alt ? { alt } : {}) };
}

const fail = (reason: string, losses: SvgLoss[]): NormalizeResult => ({ ok: false, reason, losses });

function viewBoxOf(root: SvgNode): number[] | undefined {
  const box = numbersIn(root.attrs.viewBox ?? "");
  if (box.length === 4 && box[2] > 0 && box[3] > 0) return box;
  const size = (v: string | undefined) => {
    const m = /^\s*([\d.]+)\s*([a-z]*)\s*$/i.exec(v ?? "");
    return m && Object.hasOwn(UNITS, m[2].toLowerCase()) ? Number(m[1]) * UNITS[m[2].toLowerCase()] : NaN;
  };
  const [w, h] = [size(root.attrs.width), size(root.attrs.height)];
  return w > 0 && h > 0 ? [0, 0, w, h] : undefined;
}

function index(node: SvgNode, ids: Map<string, SvgNode>): void {
  const stack = [node];
  while (stack.length) {
    const n = stack.pop()!;
    if (n.attrs.id && !ids.has(n.attrs.id)) ids.set(n.attrs.id, n);
    for (const child of n.children) stack.push(child);
  }
}

const localRef = (value: string | undefined): string | undefined => /^\s*url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/i.exec(value ?? "")?.[1];
const hrefOf = (node: SvgNode): string | undefined => node.attrs.href ?? node.attrs["xlink:href"];

function walk(node: SvgNode, parent: State, ctx: Context, isRoot = false): void {
  if (ctx.fatal || node.name.includes(":")) return;
  if (++ctx.visits > MAX_VISITS) {
    ctx.fatal = `the SVG expands to more than ${MAX_VISITS} elements`;
    return;
  }
  const { name } = node;
  if (QUIET.has(name) || DEFINITIONS.has(name)) return;
  if (ANIMATION.has(name)) return ctx.lose({ kind: "dropped", element: name, reason: "SVG animation is not carried; animate the layer in OIM instead" });
  if (TEXT.has(name)) return ctx.lose({ kind: "refused", element: name, reason: "SVG text is not drawn; convert it to outlines with oim_create_vector_lettering" });
  if (!SHAPES.has(name) && !GROUPS.has(name) && name !== "use") {
    return ctx.lose({ kind: "refused", element: name, reason: `<${name}> is not drawn` });
  }
  if (node.attrs.display === "none") return;

  checkAttributes(node, ctx, isRoot);
  if (!isRoot && !referencesOk(node, ctx)) return;

  const own = node.attrs.transform === undefined ? IDENTITY : parseTransform(node.attrs.transform);
  if (!own) {
    ctx.lose({ kind: "refused", element: name, attribute: "transform", reason: `the transform "${node.attrs.transform}" cannot be read` });
    return;
  }
  const attrs = { ...parent.attrs };
  for (const key of INHERITED) if (node.attrs[key] !== undefined) attrs[key] = node.attrs[key];
  const opacity = parent.opacity * parseUnitPercent(node.attrs.opacity, 1);
  let matrix = isRoot ? own : multiply(parent.matrix, own);

  if (name === "use") return expandUse(node, { matrix, attrs, opacity, uses: parent.uses }, ctx);
  if (name === "svg" && !isRoot) {
    matrix = multiply(matrix, [1, 0, 0, 1, ctx.length(node.attrs.x, "x", name), ctx.length(node.attrs.y, "y", name)]);
    if (node.attrs.viewBox) ctx.lose({ kind: "approximated", element: "svg", attribute: "viewBox", reason: "a nested <svg> viewport is drawn without its own scale and clip" });
  }

  const state: State = { matrix, attrs, opacity, uses: parent.uses };
  if (SHAPES.has(name)) {
    // A shape holds no drawing of its own children; only animations and text for people live there.
    for (const child of node.children) {
      if (ANIMATION.has(child.name)) walk(child, state, ctx);
      else if (!QUIET.has(child.name) && !child.name.includes(":")) ctx.lose({ kind: "dropped", element: child.name, reason: `<${child.name}> inside a <${name}> is not drawn` });
    }
    return drawShape(node, state, ctx);
  }

  const first = ctx.paths.length;
  for (const child of node.children) walk(child, state, ctx);
  if (parseUnitPercent(node.attrs.opacity, 1) < 1 && overlaps(ctx.boxes.slice(first))) {
    ctx.lose({ kind: "approximated", element: name, attribute: "opacity", reason: "group opacity is applied to each shape; where shapes overlap the overlap looks darker" });
  }
}

function checkAttributes(node: SvgNode, ctx: Context, isRoot: boolean): void {
  for (const key of Object.keys(node.attrs)) {
    if (READ.has(key) || silentAttribute(key)) continue;
    if (key === "xlink:href") continue;
    if (node.name === "a" && key === "target") continue;
    ctx.lose({ kind: "dropped", element: node.name, attribute: key, reason: `${key} is not carried` });
  }
  if (node.name === "a" && hrefOf(node)) ctx.lose({ kind: "dropped", element: "a", attribute: "href", reason: "links inside an SVG are not carried" });
  if (!isRoot && node.name !== "use" && node.name !== "a" && hrefOf(node)) {
    ctx.lose({ kind: "dropped", element: node.name, attribute: "href", reason: "href is only read on <use>" });
  }
}

/** clip-path, mask and filter: a frame clip is free; the rest are named. False when the element must not draw. */
function referencesOk(node: SvgNode, ctx: Context): boolean {
  const clip = node.attrs["clip-path"];
  if (clip && clip !== "none" && !isFrameClip(ctx.ids.get(localRef(clip) ?? ""), ctx)) {
    ctx.lose({ kind: "refused", element: node.name, attribute: "clip-path", reason: "clipping other than the frame is not carried; the drawing would show what it hides" });
    ctx.fatal ??= "the SVG uses a clip path that cannot be carried";
    return false;
  }
  const mask = node.attrs.mask;
  if (mask && mask !== "none") {
    ctx.lose({ kind: "refused", element: node.name, attribute: "mask", reason: "masks are not carried; the drawing would show what the mask hides" });
    ctx.fatal ??= "the SVG uses a mask";
    return false;
  }
  if (node.attrs.filter && node.attrs.filter !== "none") {
    ctx.lose({ kind: "refused", element: node.name, attribute: "filter", reason: "SVG filters are not drawn; use the layer's OIM effects instead" });
  }
  return true;
}

/** A clipPath whose only child is a rect covering the whole viewBox (Figma's frame clip). */
function isFrameClip(clip: SvgNode | undefined, ctx: Context): boolean {
  if (!clip || clip.name !== "clipPath" || clip.children.length !== 1) return false;
  const shape = clip.children[0];
  const r = shape.attrs;
  if (r.transform) return false;
  const [vx, vy, vw, vh] = ctx.viewBox;
  if (shape.name === "path") {
    const box = singleBox(r.d ?? "");
    return box !== null && box[0] <= vx && box[1] <= vy && box[2] >= vx + vw && box[3] >= vy + vh;
  }
  if (shape.name !== "rect") return false;
  const n = (v: string | undefined, key: string) => ctx.length(v, key, "rect");
  return n(r.x, "x") <= vx && n(r.y, "y") <= vy && n(r.x, "x") + n(r.width, "width") >= vx + vw && n(r.y, "y") + n(r.height, "height") >= vy + vh;
}

/** The bounds of a path that is exactly one closed axis-aligned rectangle, or null. */
function singleBox(d: string): [number, number, number, number] | null {
  const commands = [...d.matchAll(/([MmHhVvZz])([^MmHhVvZz]*)/g)];
  if (/[^\sMmHhVvZz\d.,eE+-]/.test(d) || commands.length < 5 || commands[0][1].toUpperCase() !== "M") return null;
  const start = numbersIn(commands[0][2]);
  if (start.length !== 2) return null;
  const points: [number, number][] = [[start[0], start[1]]];
  let [x, y] = start;
  let closed = false;
  for (const [, cmd, args] of commands.slice(1)) {
    if (closed) return null;
    if (cmd === "Z" || cmd === "z") {
      closed = true;
      continue;
    }
    const n = numbersIn(args);
    if (n.length !== 1 || cmd === "M" || cmd === "m") return null;
    if (cmd === "H") x = n[0];
    else if (cmd === "h") x += n[0];
    else if (cmd === "V") y = n[0];
    else y += n[0];
    points.push([x, y]);
  }
  if (points.length === 5 && points[4][0] === points[0][0] && points[4][1] === points[0][1]) points.pop();
  if (points.length !== 4 || !(closed || commands.length === 5)) return null;
  const xs = new Set(points.map((p) => p[0]));
  const ys = new Set(points.map((p) => p[1]));
  if (xs.size !== 2 || ys.size !== 2 || new Set(points.map(String)).size !== 4) return null;
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function expandUse(node: SvgNode, state: State, ctx: Context): void {
  const href = hrefOf(node);
  const id = /^#(.+)$/.exec(href?.trim() ?? "")?.[1];
  if (!id) {
    ctx.lose({ kind: "refused", element: "use", attribute: "href", reason: "<use> points outside the file; it is not followed" });
    return;
  }
  if (state.uses.includes(id)) return ctx.lose({ kind: "refused", element: "use", reason: `<use> of #${id} refers back to itself` });
  if (state.uses.length >= ctx.maxUseDepth) return ctx.lose({ kind: "refused", element: "use", reason: `<use> nests deeper than ${ctx.maxUseDepth} levels` });
  const target = ctx.ids.get(id);
  if (!target) return ctx.lose({ kind: "dropped", element: "use", reason: `<use> points at #${id}, which does not exist` });

  let matrix = multiply(state.matrix, [1, 0, 0, 1, ctx.length(node.attrs.x, "x", "use"), ctx.length(node.attrs.y, "y", "use")]);
  const inner: State = { ...state, matrix, uses: [...state.uses, id] };
  if (target.name === "symbol") {
    const vb = numbersIn(target.attrs.viewBox ?? "");
    // A missing size is 100% of the viewport, as in a browser.
    const [w, h] = [node.attrs.width, node.attrs.height].map((v, i) => (v === undefined ? ctx.viewBox[2 + i] : ctx.length(v, i ? "height" : "width", "use")));
    const aspect = target.attrs.preserveAspectRatio?.trim();
    if (aspect && aspect !== "xMidYMid meet" && aspect !== "xMidYMid") {
      ctx.lose({ kind: "approximated", element: "symbol", attribute: "preserveAspectRatio", reason: `preserveAspectRatio "${aspect}" is drawn as xMidYMid meet` });
    }
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0 && w > 0 && h > 0) {
      const s = Math.min(w / vb[2], h / vb[3]);
      matrix = multiply(matrix, [s, 0, 0, s, (w - vb[2] * s) / 2 - vb[0] * s, (h - vb[3] * s) / 2 - vb[1] * s]);
    }
    for (const child of target.children) walk(child, { ...inner, matrix }, ctx);
    return;
  }
  // A non-symbol target draws as if it stood here; definitions are not reachable this way.
  if (DEFINITIONS.has(target.name)) return ctx.lose({ kind: "refused", element: "use", reason: `<use> of a <${target.name}> is not drawn` });
  walk(target, inner, ctx);
}

function drawShape(node: SvgNode, state: State, ctx: Context): void {
  const { name, attrs: a } = node;
  if (state.attrs.visibility === "hidden" || state.attrs.visibility === "collapse") return;
  const lengths: Record<string, string> = {};
  for (const key of ["x", "y", "width", "height", "cx", "cy", "r", "rx", "ry", "x1", "y1", "x2", "y2"]) {
    if (a[key] !== undefined && a[key] !== "auto") lengths[key] = String(ctx.length(a[key], key, name));
  }
  const d = shapeToPath(name, { ...a, ...lengths });
  if (!d) return;
  if (!PATH_DATA.test(d)) {
    ctx.lose({ kind: "refused", element: name, attribute: "d", reason: "the path data holds characters that are not path commands or numbers" });
    return;
  }

  const entry: PathEntry = { d };
  const s = state.attrs;
  const fill = paint(s.fill ?? "black", s.color, parseUnitPercent(s["fill-opacity"], 1), name, "fill", ctx);
  if (fill.gradient) entry.fillGradient = fill.gradient;
  else if (fill.color) entry.fill = fill.color;
  const stroke = paint(s.stroke ?? "none", s.color, parseUnitPercent(s["stroke-opacity"], 1), name, "stroke", ctx);
  if (stroke.gradient || stroke.color) {
    if (stroke.gradient) entry.strokeGradient = stroke.gradient;
    else entry.stroke = stroke.color;
    entry.strokeWidth = s["stroke-width"] === undefined ? 1 : ctx.length(s["stroke-width"], "stroke-width", name);
    if (s["stroke-linecap"] === "round" || s["stroke-linecap"] === "square") entry.cap = s["stroke-linecap"];
    if (s["stroke-linejoin"] === "round" || s["stroke-linejoin"] === "bevel") entry.join = s["stroke-linejoin"];
  }
  if (!entry.fill && !entry.fillGradient && !entry.stroke && !entry.strokeGradient) return;
  if (s["fill-rule"] === "evenodd") entry.fillRule = "evenodd";
  if (state.opacity < 1) entry.opacity = Number(state.opacity.toFixed(4));
  if (state.matrix.some((v, i) => Math.abs(v - IDENTITY[i]) > 1e-9)) entry.transform = state.matrix.map((v) => Number(v.toFixed(6)));

  if (ctx.paths.length >= ctx.maxPaths) {
    ctx.fatal ??= `the SVG has more than ${ctx.maxPaths} shapes`;
    return;
  }
  ctx.paths.push(entry);
  ctx.boxes.push(boxOf(d, state.matrix));
  if (entry.stroke || entry.strokeGradient) {
    const raw = s["stroke-dasharray"];
    const list = raw === undefined || raw.trim() === "none" ? null : numbersIn(raw);
    // SVG voids a dasharray with a negative value (drawn solid); the format caps a dash at 10000.
    const dash = list && list.every((v) => v >= 0) ? list.map((v) => Math.min(v, 10000)) : null;
    const offset = s["stroke-dashoffset"] !== undefined && Number.parseFloat(s["stroke-dashoffset"]) !== 0;
    ctx.dashes.push({ index: ctx.paths.length - 1, dash, offset });
  }
}

/** A paint value as a colour or a gradient. Opacity folds into the colour. */
function paint(value: string, color: string | undefined, alpha: number, element: string, attribute: string, ctx: Context): Paint {
  const v = value.trim();
  if (v === "none" || v === "transparent") return {};
  const ref = localRef(v);
  if (ref) {
    const gradient = gradientOf(ref, ctx, element);
    if (gradient) return { gradient: alpha < 1 ? withAlpha(gradient, alpha) : gradient };
    const fallback = v.replace(/^url\([^)]*\)\s*/, "");
    ctx.lose({ kind: "refused", element, attribute, reason: `${attribute} uses #${ref}, which is not a gradient that can be read` });
    return fallback ? paint(fallback, color, alpha, element, attribute, ctx) : {};
  }
  // Left as currentColor when the SVG sets no colour: the layer tints it in OIM.
  const base = v === "currentColor" ? (color ?? "currentColor") : v;
  if (NOT_A_COLOUR.test(base)) {
    ctx.lose({ kind: "refused", element, attribute, reason: `${attribute} has a value that is not a colour` });
    return {};
  }
  if (alpha >= 1) return { color: base };
  const rgba = toRgba(base, alpha);
  if (rgba) return { color: rgba };
  ctx.lose({ kind: "approximated", element, attribute: `${attribute}-opacity`, reason: `${attribute}-opacity could not be folded into "${base}"` });
  return { color: base };
}

function withAlpha(g: PathGradient, alpha: number): PathGradient {
  return { ...g, stops: g.stops.map((s) => ({ ...s, opacity: Number(((s.opacity ?? 1) * alpha).toFixed(4)) })) };
}

/** A gradient by id, following local href chains; null when it cannot be read. */
function gradientOf(id: string, ctx: Context, element: string): PathGradient | null {
  if (ctx.gradients.has(id)) return ctx.gradients.get(id)!;
  ctx.gradients.set(id, null);
  const chain: SvgNode[] = [];
  let node = ctx.ids.get(id);
  while (node && (node.name === "linearGradient" || node.name === "radialGradient") && !chain.includes(node) && chain.length < 16) {
    chain.push(node);
    const next = /^#(.+)$/.exec(hrefOf(node)?.trim() ?? "")?.[1];
    if (!next && hrefOf(node)) ctx.lose({ kind: "refused", element: node.name, attribute: "href", reason: "a gradient points outside the file" });
    node = next ? ctx.ids.get(next) : undefined;
  }
  if (chain.length === 0) return null;
  const own = chain[0];
  const attr = (key: string) => chain.find((n) => n.attrs[key] !== undefined)?.attrs[key];
  const stopsNode = chain.find((n) => n.children.some((c) => c.name === "stop"));
  const stops = (stopsNode?.children ?? [])
    .filter((c) => c.name === "stop")
    .slice(0, 32)
    .map((c) => {
      const opacity = parseUnitPercent(c.attrs["stop-opacity"], 1);
      let color = (c.attrs["stop-color"] ?? "black").trim();
      if (NOT_A_COLOUR.test(color)) {
        ctx.lose({ kind: "refused", element: "stop", attribute: "stop-color", reason: "stop-color has a value that is not a colour" });
        color = "black";
      }
      return { offset: parseUnitPercent(c.attrs.offset, 0), color, ...(opacity < 1 ? { opacity } : {}) };
    });
  if (stops.length === 0) return null;
  if (stops.length === 1) stops.push({ ...stops[0], offset: 1 });
  const units = attr("gradientUnits") === "userSpaceOnUse" ? "userSpaceOnUse" : "objectBoundingBox";
  const c = (key: string, fallback: number) => {
    const raw = attr(key);
    // In user space a percentage is of the viewBox.
    if (units === "userSpaceOnUse" && raw?.trim().endsWith("%")) return ctx.length(raw, key, own.name);
    return gradCoord(raw, fallback, units);
  };
  let gradient: PathGradient =
    own.name === "linearGradient"
      ? { type: "linear", x1: c("x1", 0), y1: c("y1", 0), x2: c("x2", units === "objectBoundingBox" ? 1 : 0), y2: c("y2", 0), ...(units === "userSpaceOnUse" ? { units } : {}), stops }
      : {
          type: "radial",
          cx: c("cx", 0.5),
          cy: c("cy", 0.5),
          r: Math.max(0, c("r", 0.5)),
          ...(attr("fx") !== undefined ? { fx: c("fx", 0.5) } : {}),
          ...(attr("fy") !== undefined ? { fy: c("fy", 0.5) } : {}),
          ...(units === "userSpaceOnUse" ? { units } : {}),
          stops,
        };
  const spread = attr("spreadMethod");
  if (spread && spread !== "pad") ctx.lose({ kind: "approximated", element: own.name, attribute: "spreadMethod", reason: `spreadMethod="${spread}" is drawn as pad` });
  const transform = attr("gradientTransform");
  if (transform) gradient = transformGradient(gradient, parseTransform(transform), own.name, ctx);
  ctx.gradients.set(id, gradient);
  return gradient;
}

/** Bakes an axis-aligned gradientTransform into the coordinates; anything else is approximated. */
function transformGradient(g: PathGradient, m: Matrix | null, element: string, ctx: Context): PathGradient {
  const lose = () => {
    ctx.lose({ kind: "approximated", element, attribute: "gradientTransform", reason: "a rotated, skewed or stretched gradient is drawn without its transform" });
    return g;
  };
  if (!m || Math.abs(m[1]) > 1e-9 || Math.abs(m[2]) > 1e-9) return lose();
  const [a, , , d, e, f] = m;
  if (g.type === "linear") return { ...g, x1: a * g.x1 + e, y1: d * g.y1 + f, x2: a * g.x2 + e, y2: d * g.y2 + f };
  if (Math.abs(Math.abs(a) - Math.abs(d)) > 1e-9) return lose();
  return {
    ...g,
    cx: a * g.cx + e,
    cy: d * g.cy + f,
    r: Math.abs(a) * g.r,
    ...(g.fx !== undefined ? { fx: a * g.fx + e } : {}),
    ...(g.fy !== undefined ? { fy: d * g.fy + f } : {}),
  };
}

const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], yellow: [255, 255, 0],
  gray: [128, 128, 128], grey: [128, 128, 128], orange: [255, 165, 0], purple: [128, 0, 128], cyan: [0, 255, 255], magenta: [255, 0, 255],
};

/** Characters and functions no colour contains: a value with them could break out of CSS or markup. */
const NOT_A_COLOUR = /[;{}<>"'\\]|url\(|expression\(/i;

/** A colour with an alpha folded in, or undefined when the colour is not one it can read. */
function toRgba(color: string, alpha: number): string | undefined {
  const c = color.trim().toLowerCase();
  let rgb: number[] | undefined;
  let a = 1;
  const hex = /^#([0-9a-f]{3,8})$/.exec(c)?.[1];
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length <= 4 ? [...hex].map((h) => h + h).join("") : hex;
    rgb = [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
    if (full.length === 8) a = Number.parseInt(full.slice(6, 8), 16) / 255;
  } else if (/^rgba?\(/.test(c)) {
    const n = numbersIn(c);
    if (n.length >= 3) {
      rgb = n.slice(0, 3);
      if (n.length >= 4) a = c.includes("%") && c.trim().endsWith("%)") ? n[3] / 100 : n[3];
    }
  } else if (Object.hasOwn(NAMED, c)) rgb = NAMED[c];
  if (!rgb) return undefined;
  return `rgba(${rgb.join(", ")}, ${Number((a * alpha).toFixed(4))})`;
}

/** Bounds of a path after its transform; a superset (control points count), enough for an overlap test. */
function boxOf(d: string, m: Matrix): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const add = (px: number, py: number) => {
    const tx = m[0] * px + m[2] * py + m[4];
    const ty = m[1] * px + m[3] * py + m[5];
    [x0, y0, x1, y1] = [Math.min(x0, tx), Math.min(y0, ty), Math.max(x1, tx), Math.max(y1, ty)];
  };
  for (const [, cmd, args] of d.matchAll(/([MLHVCSQTAZmlhvcsqtaz])([^MLHVCSQTAZmlhvcsqtaz]*)/g)) {
    const n = numbersIn(args);
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const step = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7, Z: 0 }[C] ?? 2;
    if (C === "Z") {
      [x, y] = [sx, sy];
      continue;
    }
    for (let i = 0; i + step <= n.length; i += step) {
      const k = n.slice(i, i + step);
      const ox = rel ? x : 0;
      const oy = rel ? y : 0;
      if (C === "H") x = k[0] + ox;
      else if (C === "V") y = k[0] + oy;
      else if (C === "A") {
        // The arc stays within its radii of both ends.
        const [rx, ry] = [Math.abs(k[0]), Math.abs(k[1])];
        add(x - rx, y - ry);
        add(x + rx, y + ry);
        [x, y] = [k[5] + ox, k[6] + oy];
        add(x - rx, y - ry);
        add(x + rx, y + ry);
      } else {
        for (let j = 0; j < step - 2; j += 2) add(k[j] + ox, k[j + 1] + oy);
        [x, y] = [k[step - 2] + ox, k[step - 1] + oy];
      }
      add(x, y);
      if (C === "M" && i === 0) [sx, sy] = [x, y];
    }
  }
  return x0 === Infinity ? [0, 0, 0, 0] : [x0, y0, x1, y1];
}

/** Only path commands, numbers and separators: output that a reader may paste into markup. */
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/;

/** Past this many shapes a group's opacity is reported without checking: the check is quadratic. */
const MAX_OVERLAP_CHECK = 256;

function overlaps(boxes: [number, number, number, number][]): boolean {
  if (boxes.length > MAX_OVERLAP_CHECK) return true;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]) return true;
    }
  }
  return false;
}

/** One two-value dash shared by every stroked path moves to the layer; anything else is approximated. */
function settleDashes(ctx: Context): LayerPaintHint | undefined {
  const dashed = ctx.dashes.filter((s) => s.dash && s.dash.length > 0 && s.dash.some((v) => v > 0));
  if (dashed.length === 0) return undefined;
  // SVG repeats an odd list to make it even; a pair is all the format holds.
  const even = (v: number[]) => (v.length % 2 ? [...v, ...v] : v);
  const pair = (v: number[]): [number, number] => [even(v)[0], even(v)[1]];
  const first = pair(dashed[0].dash!);
  const shared =
    dashed.length === ctx.dashes.length &&
    dashed.every((s) => !s.offset && even(s.dash!).length === 2 && pair(s.dash!).join() === first.join());
  if (shared) return { dash: first };
  for (const s of dashed) {
    ctx.paths[s.index].dash = pair(s.dash!);
    if (even(s.dash!).length > 2) ctx.lose({ kind: "approximated", element: "path", attribute: "stroke-dasharray", reason: "a dash with more than two values keeps its first dash and gap" });
    if (s.offset) ctx.lose({ kind: "approximated", element: "path", attribute: "stroke-dashoffset", reason: "the dash offset is not carried; the dash starts at the path start" });
  }
  return undefined;
}
