/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A free path as points and segments (`style.pathNetwork`, 1.40.0), so an editor can move,
 * add and delete points and round each corner on its own. Modelled on the vector network of
 * Figma and OpenPencil (MIT), without regions: the layer has one fill.
 *
 * CANONICAL: `networkToPathData` is the only way a network becomes an outline. The editor
 * writes its result into `svgPath`, which every renderer already draws, so the player, the
 * static export and the canvas cannot disagree, and a player without this field still shows
 * the rounded shape.
 */

import { normalizePathData } from "./path-data.js";

export type PathVertex = {
  x: number;
  y: number;
  /** Rounds this corner when both of its segments are straight. */
  cornerRadius?: number;
  /** How the editor keeps the two handles of a smooth point together. */
  mirror?: "angle-length" | "angle" | "none";
};

export type PathSegment = {
  start: number;
  end: number;
  /** The first control point, relative to the start point; [0, 0] on a straight segment. */
  tangentStart: [number, number];
  /** The second control point, relative to the end point. */
  tangentEnd: [number, number];
};

/** Coordinates are in the layer's `svgViewBox` units. */
export type PathNetwork = { vertices: PathVertex[]; segments: PathSegment[] };

const isFinitePair = (t: unknown): boolean =>
  Array.isArray(t) && t.length === 2 && t.every((n) => typeof n === "number" && Number.isFinite(n));

/**
 * The value as a network an editor can open, or undefined when it is malformed. The same
 * rules as the schema's `pathNetworkSchema`, without zod, for the upgrade path the player runs.
 */
export function readPathNetwork(value: unknown): PathNetwork | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { vertices, segments } = value as { vertices?: unknown; segments?: unknown };
  if (!Array.isArray(vertices) || !Array.isArray(segments)) return undefined;
  if (vertices.length > MAX_PATH_NETWORK_ITEMS || segments.length > MAX_PATH_NETWORK_ITEMS) return undefined;
  const okVertex = (v: unknown) => {
    if (typeof v !== "object" || v === null) return false;
    const { x, y, cornerRadius, mirror } = v as Record<string, unknown>;
    return typeof x === "number" && Number.isFinite(x) && typeof y === "number" && Number.isFinite(y) &&
      (cornerRadius === undefined || (typeof cornerRadius === "number" && Number.isFinite(cornerRadius) && cornerRadius >= 0)) &&
      (mirror === undefined || mirror === "angle-length" || mirror === "angle" || mirror === "none");
  };
  const okSegment = (s: unknown) => {
    if (typeof s !== "object" || s === null) return false;
    const { start, end, tangentStart, tangentEnd } = s as Record<string, unknown>;
    return Number.isInteger(start) && Number.isInteger(end) && (start as number) >= 0 && (end as number) >= 0 &&
      (start as number) < vertices.length && (end as number) < vertices.length && isFinitePair(tangentStart) && isFinitePair(tangentEnd);
  };
  if (!vertices.every(okVertex) || !segments.every(okSegment)) return undefined;
  return {
    vertices: vertices.map(({ x, y, cornerRadius, mirror }) => ({ x, y, ...(cornerRadius !== undefined ? { cornerRadius } : {}), ...(mirror !== undefined ? { mirror } : {}) })),
    segments: segments.map(({ start, end, tangentStart, tangentEnd }) => ({ start, end, tangentStart: [tangentStart[0], tangentStart[1]], tangentEnd: [tangentEnd[0], tangentEnd[1]] })),
  };
}

/** The most points and segments a network may hold (schema cap). */
export const MAX_PATH_NETWORK_ITEMS = 2000;

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const pt = (x: number, y: number) => `${fmt(x)} ${fmt(y)}`;
const isStraight = (s: PathSegment) =>
  s.tangentStart[0] === 0 && s.tangentStart[1] === 0 && s.tangentEnd[0] === 0 && s.tangentEnd[1] === 0;

/** Segments split into runs that follow each other: each run is one subpath. */
function subpaths(network: PathNetwork): { segs: PathSegment[]; closed: boolean }[] {
  const runs: { segs: PathSegment[]; closed: boolean }[] = [];
  let run: PathSegment[] = [];
  for (const seg of network.segments) {
    if (run.length > 0 && seg.start !== run[run.length - 1].end) {
      runs.push({ segs: run, closed: false });
      run = [];
    }
    run.push(seg);
  }
  if (run.length > 0) runs.push({ segs: run, closed: false });
  for (const r of runs) r.closed = r.segs[r.segs.length - 1].end === r.segs[0].start;
  return runs;
}

type Corner = { inX: number; inY: number; outX: number; outY: number; r: number; sweep: 0 | 1 };

/** The rounded corner between two straight segments meeting at `v`, or null to keep it sharp. */
function corner(network: PathNetwork, before: PathSegment, after: PathSegment): Corner | null {
  const v = network.vertices[before.end];
  const radius = v.cornerRadius ?? 0;
  if (!(radius > 0) || !isStraight(before) || !isStraight(after)) return null;
  const a = network.vertices[before.start];
  const b = network.vertices[after.end];
  const ax = a.x - v.x, ay = a.y - v.y, bx = b.x - v.x, by = b.y - v.y;
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  if (la === 0 || lb === 0) return null;
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
  const angle = Math.acos(cos);
  if (angle < 1e-6 || Math.PI - angle < 1e-6) return null;
  const tanHalf = Math.tan(angle / 2);
  // Each corner may use at most half of a segment, so two neighbours never overlap.
  const t = Math.min(radius / tanHalf, la / 2, lb / 2);
  const r = t * tanHalf;
  const cross = -ax * by + ay * bx; // incoming direction × outgoing direction
  return {
    inX: v.x + (ax / la) * t, inY: v.y + (ay / la) * t,
    outX: v.x + (bx / lb) * t, outY: v.y + (by / lb) * t,
    r, sweep: cross > 0 ? 1 : 0,
  };
}

const arc = (c: Corner) => `A${fmt(c.r)} ${fmt(c.r)} 0 0 ${c.sweep} ${pt(c.outX, c.outY)}`;

function segmentTo(network: PathNetwork, s: PathSegment, x: number, y: number): string {
  if (isStraight(s)) return `L${pt(x, y)}`;
  const a = network.vertices[s.start];
  const b = network.vertices[s.end];
  return `C${pt(a.x + s.tangentStart[0], a.y + s.tangentStart[1])} ${pt(b.x + s.tangentEnd[0], b.y + s.tangentEnd[1])} ${pt(x, y)}`;
}

/** The network as SVG path data (absolute M L C A Z), each corner rounded by its own radius. */
export function networkToPathData(network: PathNetwork): string {
  return subpaths(network).map(({ segs, closed }) => {
    const n = segs.length;
    // corners[i]: the joint at the end of segment i.
    const corners = segs.map((s, i) => (i < n - 1 || closed ? corner(network, s, segs[(i + 1) % n]) : null));
    const first = network.vertices[segs[0].start];
    const startCorner = closed ? corners[n - 1] : null;
    let d = startCorner ? `M${pt(startCorner.outX, startCorner.outY)}` : `M${pt(first.x, first.y)}`;
    segs.forEach((s, i) => {
      const c = corners[i];
      const end = network.vertices[s.end];
      // A straight closing segment into a sharp start point is drawn by Z.
      if (closed && i === n - 1 && !c && isStraight(s)) return;
      d += c ? segmentTo(network, s, c.inX, c.inY) + arc(c) : segmentTo(network, s, end.x, end.y);
    });
    return closed ? d + "Z" : d;
  }).join(" ");
}

/** SVG path data as a network, or null when it is malformed. Arcs and quadratics become cubics. */
export function pathDataToNetwork(d: string): PathNetwork | null {
  const ops = normalizePathData(d);
  if (!ops) return null;
  const vertices: PathVertex[] = [];
  const segments: PathSegment[] = [];
  let start = -1;
  let current = -1;
  const add = (x: number, y: number) => (vertices.push({ x, y }), vertices.length - 1);
  for (const op of ops) {
    const a = op.args;
    if (op.cmd === "M") {
      start = current = add(a[0], a[1]);
    } else if (op.cmd === "L" || op.cmd === "C") {
      const p = vertices[current];
      const [x, y] = op.cmd === "L" ? [a[0], a[1]] : [a[4], a[5]];
      const next = add(x, y);
      segments.push(op.cmd === "L"
        ? { start: current, end: next, tangentStart: [0, 0], tangentEnd: [0, 0] }
        : { start: current, end: next, tangentStart: [a[0] - p.x, a[1] - p.y], tangentEnd: [a[2] - x, a[3] - y] });
      current = next;
    } else if (op.cmd === "Z" && current !== start) {
      const last = segments[segments.length - 1];
      const p = vertices[current], s = vertices[start];
      if (last && last.end === current && p.x === s.x && p.y === s.y) {
        // The path came back to its first point: that point closes it, no duplicate.
        last.end = start;
        vertices.pop();
      } else {
        segments.push({ start: current, end: start, tangentStart: [0, 0], tangentEnd: [0, 0] });
      }
      current = start;
    }
  }
  return { vertices, segments };
}
