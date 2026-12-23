/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
/**
 * Ported from the SVG Studio prototype (src/engine/pathEditor.ts).
 * Pure SVG Path Parser, Bezier Subdivision, Handle Constraint Engine & Transform Baker
 * Zero DOM dependencies — 100% unit-testable in Node & Browser.
 */

export type PathNodeHandleMode = 'corner' | 'smooth' | 'asymmetric';
export type EditableCommandType = 'M' | 'L' | 'Q' | 'C' | 'Z';

export interface EditablePathCommand {
  id: string;
  type: EditableCommandType;
  x?: number;
  y?: number;
  cp1x?: number;
  cp1y?: number;
  cp2x?: number;
  cp2y?: number;
  handleMode?: PathNodeHandleMode;
}

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

let cmdIdCounter = 1;
function nextCmdId(): string {
  return `n${cmdIdCounter++}`;
}

export function roundCoord(val: number, precision = 1): number {
  if (!Number.isFinite(val)) return 0;
  const f = 10 ** precision;
  const r = Math.round(val * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

function fmtNum(val: number, precision = 1): string {
  return String(roundCoord(val, precision));
}

/**
 * Convert an SVG elliptical arc (A) segment into 1..4 cubic Bezier segments
 * following W3C SVG 1.1 F.6.5 / F.6.6 parameterization.
 */
function arcToCubicBeziers(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  angleDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number
): Array<{ cp1x: number; cp1y: number; cp2x: number; cp2y: number; x: number; y: number }> {
  if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) return [];
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6) {
    return [{ cp1x: x1, cp1y: y1, cp2x: x2, cp2y: y2, x: x2, y: y2 }];
  }

  const phi = (angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx2 = (x1 - x2) / 2;
  const dy2 = (y1 - y2) / 2;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;

  const num = Math.max(0, rxSq * rySq - rxSq * y1pSq - rySq * x1pSq);
  const den = rxSq * y1pSq + rySq * x1pSq;
  const coef = (largeArcFlag === sweepFlag ? -1 : 1) * (den > 1e-12 ? Math.sqrt(num / den) : 0);

  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const ratio = len > 1e-12 ? Math.max(-1, Math.min(1, dot / len)) : 1;
    const sign = ux * vy - uy * vx < 0 ? -1 : 1;
    return sign * Math.acos(ratio);
  };

  const theta1 = vecAngle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = vecAngle(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry
  );

  if (!sweepFlag && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweepFlag && dTheta < 0) dTheta += 2 * Math.PI;

  const segs = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const delta = dTheta / segs;
  const alpha = (4 / 3) * Math.tan(delta / 4);

  const mapPt = (px: number, py: number) => ({
    x: cosPhi * (rx * px) - sinPhi * (ry * py) + cx,
    y: sinPhi * (rx * px) + cosPhi * (ry * py) + cy,
  });

  const out: Array<{ cp1x: number; cp1y: number; cp2x: number; cp2y: number; x: number; y: number }> = [];
  for (let i = 0; i < segs; i++) {
    const t1 = theta1 + i * delta;
    const t2 = t1 + delta;
    const cos1 = Math.cos(t1);
    const sin1 = Math.sin(t1);
    const cos2 = Math.cos(t2);
    const sin2 = Math.sin(t2);

    const p1 = mapPt(cos1 - alpha * sin1, sin1 + alpha * cos1);
    const p2 = mapPt(cos2 + alpha * sin2, sin2 - alpha * cos2);
    const pe = mapPt(cos2, sin2);
    out.push({ cp1x: p1.x, cp1y: p1.y, cp2x: p2.x, cp2y: p2.y, x: pe.x, y: pe.y });
  }
  return out;
}

const ARITY: Record<string, number> = {
  M: 2, m: 2, L: 2, l: 2, H: 1, h: 1, V: 1, v: 1,
  C: 6, c: 6, S: 4, s: 4, Q: 4, q: 4, T: 2, t: 2,
  A: 7, a: 7, Z: 0, z: 0,
};

/**
 * Splits path data into command letters and numbers. An arc's two flags are single
 * digits that need no separator, so "a40 40 0 0180 0" gives 0, 1 and 80.
 */
export function tokenizePathData(d: string): string[] {
  const out: string[] = [];
  let arg = 0;
  let isArc = false;
  for (let token of d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g) ?? []) {
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(token)) {
      isArc = token === 'A' || token === 'a';
      arg = 0;
      out.push(token);
      continue;
    }
    while (token) {
      const isFlag = isArc && (arg % 7 === 3 || arg % 7 === 4) && /^[01]/.test(token);
      out.push(isFlag ? token[0] : token);
      token = isFlag ? token.slice(1) : '';
      arg++;
    }
  }
  return out;
}

/**
 * Parse any valid SVG path `d` string into absolute editable commands (M, L, Q, C, Z).
 */
export function parsePathToCommands(d: string): EditablePathCommand[] {
  if (!d || !d.trim()) return [];
  const tokens = tokenizePathData(d);

  const result: EditablePathCommand[] = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let subStartX = 0;
  let subStartY = 0;
  let lastCpX = 0;
  let lastCpY = 0;
  let lastCmdType = '';

  const readNums = (count: number): number[] | null => {
    const nums: number[] = [];
    for (let k = 0; k < count; k++) {
      if (i >= tokens.length || /^[MmLlHhVvCcSsQqTtAaZz]$/.test(tokens[i])) return null;
      nums.push(Number(tokens[i++]));
    }
    return nums;
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[MmLlHhVvCcSsQqTtAaZz]$/.test(tok)) {
      cmd = tok;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        result.push({ id: nextCmdId(), type: 'Z' });
        curX = subStartX;
        curY = subStartY;
        lastCmdType = 'Z';
        continue;
      }
    }

    const arity = ARITY[cmd] ?? 0;
    if (arity === 0) {
      i++;
      continue;
    }

    const nums = readNums(arity);
    if (!nums) break;

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M') {
      const x = isRel ? curX + nums[0] : nums[0];
      const y = isRel ? curY + nums[1] : nums[1];
      result.push({ id: nextCmdId(), type: 'M', x, y, handleMode: 'corner' });
      curX = x;
      curY = y;
      subStartX = x;
      subStartY = y;
      lastCmdType = 'M';
      cmd = isRel ? 'l' : 'L';
    } else if (upper === 'L') {
      const x = isRel ? curX + nums[0] : nums[0];
      const y = isRel ? curY + nums[1] : nums[1];
      result.push({ id: nextCmdId(), type: 'L', x, y, handleMode: 'corner' });
      curX = x;
      curY = y;
      lastCmdType = 'L';
    } else if (upper === 'H') {
      const x = isRel ? curX + nums[0] : nums[0];
      result.push({ id: nextCmdId(), type: 'L', x, y: curY, handleMode: 'corner' });
      curX = x;
      lastCmdType = 'L';
    } else if (upper === 'V') {
      const y = isRel ? curY + nums[0] : nums[0];
      result.push({ id: nextCmdId(), type: 'L', x: curX, y, handleMode: 'corner' });
      curY = y;
      lastCmdType = 'L';
    } else if (upper === 'Q') {
      const cp1x = isRel ? curX + nums[0] : nums[0];
      const cp1y = isRel ? curY + nums[1] : nums[1];
      const x = isRel ? curX + nums[2] : nums[2];
      const y = isRel ? curY + nums[3] : nums[3];
      result.push({ id: nextCmdId(), type: 'Q', cp1x, cp1y, x, y, handleMode: 'smooth' });
      lastCpX = cp1x;
      lastCpY = cp1y;
      curX = x;
      curY = y;
      lastCmdType = 'Q';
    } else if (upper === 'T') {
      const cp1x = lastCmdType === 'Q' ? 2 * curX - lastCpX : curX;
      const cp1y = lastCmdType === 'Q' ? 2 * curY - lastCpY : curY;
      const x = isRel ? curX + nums[0] : nums[0];
      const y = isRel ? curY + nums[1] : nums[1];
      result.push({ id: nextCmdId(), type: 'Q', cp1x, cp1y, x, y, handleMode: 'smooth' });
      lastCpX = cp1x;
      lastCpY = cp1y;
      curX = x;
      curY = y;
      lastCmdType = 'Q';
    } else if (upper === 'C') {
      const cp1x = isRel ? curX + nums[0] : nums[0];
      const cp1y = isRel ? curY + nums[1] : nums[1];
      const cp2x = isRel ? curX + nums[2] : nums[2];
      const cp2y = isRel ? curY + nums[3] : nums[3];
      const x = isRel ? curX + nums[4] : nums[4];
      const y = isRel ? curY + nums[5] : nums[5];
      result.push({
        id: nextCmdId(),
        type: 'C',
        cp1x,
        cp1y,
        cp2x,
        cp2y,
        x,
        y,
        handleMode: 'smooth',
      });
      lastCpX = cp2x;
      lastCpY = cp2y;
      curX = x;
      curY = y;
      lastCmdType = 'C';
    } else if (upper === 'S') {
      const cp1x = lastCmdType === 'C' ? 2 * curX - lastCpX : curX;
      const cp1y = lastCmdType === 'C' ? 2 * curY - lastCpY : curY;
      const cp2x = isRel ? curX + nums[0] : nums[0];
      const cp2y = isRel ? curY + nums[1] : nums[1];
      const x = isRel ? curX + nums[2] : nums[2];
      const y = isRel ? curY + nums[3] : nums[3];
      result.push({
        id: nextCmdId(),
        type: 'C',
        cp1x,
        cp1y,
        cp2x,
        cp2y,
        x,
        y,
        handleMode: 'smooth',
      });
      lastCpX = cp2x;
      lastCpY = cp2y;
      curX = x;
      curY = y;
      lastCmdType = 'C';
    } else if (upper === 'A') {
      const [rx, ry, rot, largeArc, sweep, ex, ey] = nums;
      const targetX = isRel ? curX + ex : ex;
      const targetY = isRel ? curY + ey : ey;
      const cubics = arcToCubicBeziers(curX, curY, rx, ry, rot, largeArc, sweep, targetX, targetY);
      for (const seg of cubics) {
        result.push({
          id: nextCmdId(),
          type: 'C',
          cp1x: seg.cp1x,
          cp1y: seg.cp1y,
          cp2x: seg.cp2x,
          cp2y: seg.cp2y,
          x: seg.x,
          y: seg.y,
          handleMode: 'smooth',
        });
      }
      if (cubics.length > 0) {
        const last = cubics[cubics.length - 1];
        lastCpX = last.cp2x;
        lastCpY = last.cp2y;
      }
      curX = targetX;
      curY = targetY;
      lastCmdType = 'C';
    }
  }

  return result;
}

/**
 * Serialize structured EditablePathCommands back to compact SVG path `d` string.
 */
export function serializeCommandsToPath(cmds: EditablePathCommand[], precision = 1): string {
  const parts: string[] = [];
  for (const c of cmds) {
    if (c.type === 'M' || c.type === 'L') {
      parts.push(`${c.type}${fmtNum(c.x ?? 0, precision)} ${fmtNum(c.y ?? 0, precision)}`);
    } else if (c.type === 'Q') {
      parts.push(
        `Q${fmtNum(c.cp1x ?? 0, precision)} ${fmtNum(c.cp1y ?? 0, precision)} ${fmtNum(c.x ?? 0, precision)} ${fmtNum(c.y ?? 0, precision)}`
      );
    } else if (c.type === 'C') {
      parts.push(
        `C${fmtNum(c.cp1x ?? 0, precision)} ${fmtNum(c.cp1y ?? 0, precision)} ${fmtNum(c.cp2x ?? 0, precision)} ${fmtNum(c.cp2y ?? 0, precision)} ${fmtNum(c.x ?? 0, precision)} ${fmtNum(c.y ?? 0, precision)}`
      );
    } else if (c.type === 'Z') {
      parts.push('Z');
    }
  }
  return parts.join('').replace(/\s+-/g, '-');
}

/**
 * Find the starting anchor (x, y) for segment at `index` in `cmds`.
 */
export function getSegmentStartPoint(
  cmds: EditablePathCommand[],
  index: number
): { x: number; y: number } {
  let subStart = { x: 0, y: 0 };
  let cur = { x: 0, y: 0 };
  for (let i = 0; i < index; i++) {
    const c = cmds[i];
    if (c.type === 'M') {
      cur = { x: c.x ?? 0, y: c.y ?? 0 };
      subStart = { ...cur };
    } else if (c.type === 'Z') {
      cur = { ...subStart };
    } else {
      cur = { x: c.x ?? cur.x, y: c.y ?? cur.y };
    }
  }
  return cur;
}

/**
 * Compute accurate bounding box of EditablePathCommands (sampling curves).
 */
export function computeCommandsBBox(cmds: EditablePathCommand[]): BBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  let curX = 0;
  let curY = 0;
  let subStartX = 0;
  let subStartY = 0;

  for (const c of cmds) {
    if (c.type === 'M') {
      curX = c.x ?? 0;
      curY = c.y ?? 0;
      subStartX = curX;
      subStartY = curY;
      include(curX, curY);
    } else if (c.type === 'L') {
      curX = c.x ?? curX;
      curY = c.y ?? curY;
      include(curX, curY);
    } else if (c.type === 'Q') {
      const x0 = curX;
      const y0 = curY;
      const cx = c.cp1x ?? x0;
      const cy = c.cp1y ?? y0;
      const x1 = c.x ?? x0;
      const y1 = c.y ?? y0;
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const mt = 1 - t;
        include(mt * mt * x0 + 2 * mt * t * cx + t * t * x1, mt * mt * y0 + 2 * mt * t * cy + t * t * y1);
      }
      curX = x1;
      curY = y1;
    } else if (c.type === 'C') {
      const x0 = curX;
      const y0 = curY;
      const c1x = c.cp1x ?? x0;
      const c1y = c.cp1y ?? y0;
      const c2x = c.cp2x ?? x0;
      const c2y = c.cp2y ?? y0;
      const x1 = c.x ?? x0;
      const y1 = c.y ?? y0;
      for (let s = 0; s <= 16; s++) {
        const t = s / 16;
        const mt = 1 - t;
        include(
          mt * mt * mt * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x1,
          mt * mt * mt * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y1
        );
      }
      curX = x1;
      curY = y1;
    } else if (c.type === 'Z') {
      curX = subStartX;
      curY = subStartY;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 };
  }

  const width = maxX - minX;
  const height = maxY - minY;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
  };
}

/**
 * Move anchor point at `index` to (newX, newY), translating its attached incoming/outgoing control handles.
 */
export function moveCommandAnchor(
  cmds: EditablePathCommand[],
  index: number,
  newX: number,
  newY: number
): EditablePathCommand[] {
  const target = cmds[index];
  if (!target || target.type === 'Z') return cmds;
  const dx = newX - (target.x ?? 0);
  const dy = newY - (target.y ?? 0);

  return cmds.map((c, idx) => {
    if (idx === index) {
      const next: EditablePathCommand = { ...c, x: newX, y: newY };
      if (c.type === 'C' && c.cp2x !== undefined && c.cp2y !== undefined) {
        next.cp2x = c.cp2x + dx;
        next.cp2y = c.cp2y + dy;
      } else if (c.type === 'Q' && c.cp1x !== undefined && c.cp1y !== undefined) {
        next.cp1x = c.cp1x + dx * 0.5;
        next.cp1y = c.cp1y + dy * 0.5;
      }
      return next;
    }
    if (idx === index + 1 && c.type === 'C' && c.cp1x !== undefined && c.cp1y !== undefined) {
      return { ...c, cp1x: c.cp1x + dx, cp1y: c.cp1y + dy };
    }
    if (idx === index + 1 && c.type === 'Q' && c.cp1x !== undefined && c.cp1y !== undefined) {
      return { ...c, cp1x: c.cp1x + dx * 0.5, cp1y: c.cp1y + dy * 0.5 };
    }
    return c;
  });
}

/**
 * Move a Bezier control handle (`cp1` or `cp2`) while honoring the anchor's handleMode
 * ('corner' = independent, 'smooth' = colinear + equal length, 'asymmetric' = colinear + own length).
 */
export function moveControlHandle(
  cmds: EditablePathCommand[],
  cmdIndex: number,
  handle: 'cp1' | 'cp2',
  newX: number,
  newY: number
): EditablePathCommand[] {
  const target = cmds[cmdIndex];
  if (!target || (target.type !== 'C' && target.type !== 'Q')) return cmds;

  const next = cmds.map((c) => ({ ...c }));
  if (handle === 'cp1') {
    next[cmdIndex].cp1x = newX;
    next[cmdIndex].cp1y = newY;

    // Anchor associated with cp1 is the PREVIOUS command's endpoint
    const prevIdx = cmdIndex - 1;
    const prev = next[prevIdx];
    if (prev && prev.type !== 'Z') {
      const mode = prev.handleMode ?? 'corner';
      if ((mode === 'smooth' || mode === 'asymmetric') && prev.type === 'C' && prev.cp2x !== undefined && prev.cp2y !== undefined) {
        const ax = prev.x ?? 0;
        const ay = prev.y ?? 0;
        const vx = newX - ax;
        const vy = newY - ay;
        const len = Math.hypot(vx, vy);
        if (len > 1e-4) {
          const oppLen = mode === 'smooth' ? len : Math.hypot(prev.cp2x - ax, prev.cp2y - ay);
          prev.cp2x = ax - (vx / len) * oppLen;
          prev.cp2y = ay - (vy / len) * oppLen;
        }
      }
    }
  } else if (handle === 'cp2' && target.type === 'C') {
    next[cmdIndex].cp2x = newX;
    next[cmdIndex].cp2y = newY;

    // Anchor associated with cp2 is THIS command's endpoint
    const mode = next[cmdIndex].handleMode ?? 'corner';
    const nextSeg = next[cmdIndex + 1];
    if (
      (mode === 'smooth' || mode === 'asymmetric') &&
      nextSeg &&
      nextSeg.type === 'C' &&
      nextSeg.cp1x !== undefined &&
      nextSeg.cp1y !== undefined
    ) {
      const ax = next[cmdIndex].x ?? 0;
      const ay = next[cmdIndex].y ?? 0;
      const vx = newX - ax;
      const vy = newY - ay;
      const len = Math.hypot(vx, vy);
      if (len > 1e-4) {
        const oppLen = mode === 'smooth' ? len : Math.hypot(nextSeg.cp1x - ax, nextSeg.cp1y - ay);
        nextSeg.cp1x = ax - (vx / len) * oppLen;
        nextSeg.cp1y = ay - (vy / len) * oppLen;
      }
    }
  }

  return next;
}

/**
 * Set or toggle handle mode ('corner' | 'smooth' | 'asymmetric') for anchor at `index`.
 * When switching to 'smooth', aligns handles colinearly if adjacent cubic segments exist.
 */
export function setNodeHandleMode(
  cmds: EditablePathCommand[],
  index: number,
  mode: PathNodeHandleMode
): EditablePathCommand[] {
  const target = cmds[index];
  if (!target || target.type === 'Z') return cmds;

  const next = cmds.map((c) => ({ ...c }));
  next[index].handleMode = mode;

  if (mode === 'smooth') {
    const ax = target.x ?? 0;
    const ay = target.y ?? 0;
    const prevPt = getSegmentStartPoint(next, index);
    const nextSeg = next[index + 1];

    // If incoming is L and switching to smooth, upgrade to C with smooth handle
    if (next[index].type === 'L') {
      next[index] = {
        ...next[index],
        type: 'C',
        cp1x: prevPt.x + (ax - prevPt.x) / 3,
        cp1y: prevPt.y + (ay - prevPt.y) / 3,
        cp2x: prevPt.x + ((ax - prevPt.x) * 2) / 3,
        cp2y: prevPt.y + ((ay - prevPt.y) * 2) / 3,
        handleMode: 'smooth',
      };
    }

    if (next[index].type === 'C' && nextSeg && nextSeg.type === 'C') {
      const inDx = ax - (next[index].cp2x ?? ax);
      const inDy = ay - (next[index].cp2y ?? ay);
      const outDx = (nextSeg.cp1x ?? ax) - ax;
      const outDy = (nextSeg.cp1y ?? ay) - ay;
      const avgDx = (inDx + outDx) / 2;
      const avgDy = (inDy + outDy) / 2;
      const avgLen = Math.hypot(avgDx, avgDy);
      if (avgLen > 1e-3) {
        next[index].cp2x = ax - avgDx;
        next[index].cp2y = ay - avgDy;
        nextSeg.cp1x = ax + avgDx;
        nextSeg.cp1y = ay + avgDy;
      }
    }
  }

  return next;
}

export function toggleNodeHandleMode(
  cmds: EditablePathCommand[],
  index: number
): EditablePathCommand[] {
  const target = cmds[index];
  if (!target || target.type === 'Z') return cmds;
  const nextMode: PathNodeHandleMode = target.handleMode === 'smooth' ? 'corner' : 'smooth';
  return setNodeHandleMode(cmds, index, nextMode);
}

/**
 * Exact de Casteljau subdivision: insert a new node along segment `segmentIndex` at parameter `t` (0..1)
 * preserving the exact original curve/line shape.
 */
export function insertNodeOnSegment(
  cmds: EditablePathCommand[],
  segmentIndex: number,
  t = 0.5
): { commands: EditablePathCommand[]; insertedIndex: number } {
  const seg = cmds[segmentIndex];
  if (!seg || seg.type === 'M' || seg.type === 'Z') {
    return { commands: cmds, insertedIndex: segmentIndex };
  }

  const clampedT = Math.max(0.05, Math.min(0.95, t));
  const p0 = getSegmentStartPoint(cmds, segmentIndex);
  const pEnd = { x: seg.x ?? p0.x, y: seg.y ?? p0.y };
  const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

  let first: EditablePathCommand;
  let second: EditablePathCommand;

  if (seg.type === 'L') {
    const mx = lerp(p0.x, pEnd.x, clampedT);
    const my = lerp(p0.y, pEnd.y, clampedT);
    first = { id: nextCmdId(), type: 'L', x: mx, y: my, handleMode: 'corner' };
    second = { ...seg, id: nextCmdId() };
  } else if (seg.type === 'Q') {
    const cpx = seg.cp1x ?? lerp(p0.x, pEnd.x, 0.5);
    const cpy = seg.cp1y ?? lerp(p0.y, pEnd.y, 0.5);
    const q0x = lerp(p0.x, cpx, clampedT);
    const q0y = lerp(p0.y, cpy, clampedT);
    const q1x = lerp(cpx, pEnd.x, clampedT);
    const q1y = lerp(cpy, pEnd.y, clampedT);
    const mx = lerp(q0x, q1x, clampedT);
    const my = lerp(q0y, q1y, clampedT);
    first = { id: nextCmdId(), type: 'Q', cp1x: q0x, cp1y: q0y, x: mx, y: my, handleMode: 'smooth' };
    second = {
      id: nextCmdId(),
      type: 'Q',
      cp1x: q1x,
      cp1y: q1y,
      x: pEnd.x,
      y: pEnd.y,
      handleMode: seg.handleMode ?? 'smooth',
    };
  } else {
    // Cubic Bezier de Casteljau subdivision
    const c1x = seg.cp1x ?? p0.x;
    const c1y = seg.cp1y ?? p0.y;
    const c2x = seg.cp2x ?? pEnd.x;
    const c2y = seg.cp2y ?? pEnd.y;

    const p01x = lerp(p0.x, c1x, clampedT);
    const p01y = lerp(p0.y, c1y, clampedT);
    const p12x = lerp(c1x, c2x, clampedT);
    const p12y = lerp(c1y, c2y, clampedT);
    const p23x = lerp(c2x, pEnd.x, clampedT);
    const p23y = lerp(c2y, pEnd.y, clampedT);

    const p012x = lerp(p01x, p12x, clampedT);
    const p012y = lerp(p01y, p12y, clampedT);
    const p123x = lerp(p12x, p23x, clampedT);
    const p123y = lerp(p12y, p23y, clampedT);

    const mx = lerp(p012x, p123x, clampedT);
    const my = lerp(p012y, p123y, clampedT);

    first = {
      id: nextCmdId(),
      type: 'C',
      cp1x: p01x,
      cp1y: p01y,
      cp2x: p012x,
      cp2y: p012y,
      x: mx,
      y: my,
      handleMode: 'smooth',
    };
    second = {
      id: nextCmdId(),
      type: 'C',
      cp1x: p123x,
      cp1y: p123y,
      cp2x: p23x,
      cp2y: p23y,
      x: pEnd.x,
      y: pEnd.y,
      handleMode: seg.handleMode ?? 'smooth',
    };
  }

  const next = [
    ...cmds.slice(0, segmentIndex),
    first,
    second,
    ...cmds.slice(segmentIndex + 1),
  ];
  return { commands: next, insertedIndex: segmentIndex };
}

/**
 * Delete a node safely while keeping subpaths syntactically valid.
 */
export function deletePathNode(
  cmds: EditablePathCommand[],
  index: number
): EditablePathCommand[] {
  if (index < 0 || index >= cmds.length) return cmds;
  const target = cmds[index];
  if (target.type === 'Z') return cmds;

  const anchorCount = cmds.filter((c) => c.type !== 'Z').length;
  if (anchorCount <= 2) return cmds;

  const next = cmds.slice();
  if (target.type === 'M') {
    // Promote the immediately following drawable command to M
    const follower = next[index + 1];
    if (follower && follower.type !== 'M' && follower.type !== 'Z') {
      next[index + 1] = {
        id: follower.id,
        type: 'M',
        x: follower.x ?? 0,
        y: follower.y ?? 0,
        handleMode: 'corner',
      };
      next.splice(index, 1);
      return next;
    }
    return cmds;
  }

  next.splice(index, 1);
  return next;
}

/**
 * Convert a drawable segment (L <-> Q <-> C) with exact mathematical degree elevation where possible.
 */
export function convertSegmentType(
  cmds: EditablePathCommand[],
  index: number,
  targetType: 'L' | 'Q' | 'C'
): EditablePathCommand[] {
  const seg = cmds[index];
  if (!seg || seg.type === 'M' || seg.type === 'Z' || seg.type === targetType) return cmds;

  const p0 = getSegmentStartPoint(cmds, index);
  const x = seg.x ?? p0.x;
  const y = seg.y ?? p0.y;
  const next = cmds.slice();

  if (targetType === 'L') {
    next[index] = { id: seg.id, type: 'L', x, y, handleMode: 'corner' };
  } else if (targetType === 'Q') {
    if (seg.type === 'L') {
      next[index] = {
        id: seg.id,
        type: 'Q',
        cp1x: (p0.x + x) / 2,
        cp1y: (p0.y + y) / 2,
        x,
        y,
        handleMode: 'smooth',
      };
    } else if (seg.type === 'C') {
      // Best-fit quadratic control point from cubic handles
      const qx = 0.75 * ((seg.cp1x ?? p0.x) + (seg.cp2x ?? x)) - 0.25 * (p0.x + x);
      const qy = 0.75 * ((seg.cp1y ?? p0.y) + (seg.cp2y ?? y)) - 0.25 * (p0.y + y);
      next[index] = { id: seg.id, type: 'Q', cp1x: qx, cp1y: qy, x, y, handleMode: 'smooth' };
    }
  } else if (targetType === 'C') {
    if (seg.type === 'L') {
      next[index] = {
        id: seg.id,
        type: 'C',
        cp1x: p0.x + (x - p0.x) / 3,
        cp1y: p0.y + (y - p0.y) / 3,
        cp2x: p0.x + ((x - p0.x) * 2) / 3,
        cp2y: p0.y + ((y - p0.y) * 2) / 3,
        x,
        y,
        handleMode: 'smooth',
      };
    } else if (seg.type === 'Q') {
      // Exact quadratic -> cubic degree elevation
      const qx = seg.cp1x ?? (p0.x + x) / 2;
      const qy = seg.cp1y ?? (p0.y + y) / 2;
      next[index] = {
        id: seg.id,
        type: 'C',
        cp1x: p0.x + (2 / 3) * (qx - p0.x),
        cp1y: p0.y + (2 / 3) * (qy - p0.y),
        cp2x: x + (2 / 3) * (qx - x),
        cp2y: y + (2 / 3) * (qy - y),
        x,
        y,
        handleMode: 'smooth',
      };
    }
  }

  return next;
}

/**
 * Return true if the subpath containing `index` ends with a `Z` closepath command.
 */
export function isSubpathClosed(cmds: EditablePathCommand[], index: number): boolean {
  if (cmds.length === 0) return false;
  const safeIdx = Math.max(0, Math.min(cmds.length - 1, index));
  let end = safeIdx;
  while (end + 1 < cmds.length && cmds[end + 1].type !== 'M') {
    end++;
  }
  return cmds[end].type === 'Z';
}

/**
 * Toggle closed state (Z) for the subpath containing `index`.
 */
export function toggleSubpathClosed(
  cmds: EditablePathCommand[],
  index: number
): EditablePathCommand[] {
  if (cmds.length === 0) return cmds;
  const safeIdx = Math.max(0, Math.min(cmds.length - 1, index));

  // Find end of this subpath (before next M or end of array)
  let end = safeIdx;
  while (end + 1 < cmds.length && cmds[end + 1].type !== 'M') {
    end++;
  }

  const next = cmds.slice();
  if (next[end].type === 'Z') {
    next.splice(end, 1);
  } else {
    next.splice(end + 1, 0, { id: nextCmdId(), type: 'Z' });
  }
  return next;
}

/**
 * Bake translate / scale / rotate directly into path command coordinates around pivot (pivotX, pivotY).
 */
export function transformCommands(
  cmds: EditablePathCommand[],
  tx: number,
  ty: number,
  scaleX = 1,
  scaleY = 1,
  rotDeg = 0,
  pivotX = 0,
  pivotY = 0
): EditablePathCommand[] {
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const map = (px: number, py: number) => {
    const sx = (px - pivotX) * scaleX;
    const sy = (py - pivotY) * scaleY;
    const rx = sx * cos - sy * sin;
    const ry = sx * sin + sy * cos;
    return { x: rx + pivotX + tx, y: ry + pivotY + ty };
  };

  return cmds.map((c) => {
    if (c.type === 'Z') return { ...c };
    const next: EditablePathCommand = { ...c };
    if (c.x !== undefined && c.y !== undefined) {
      const p = map(c.x, c.y);
      next.x = p.x;
      next.y = p.y;
    }
    if (c.cp1x !== undefined && c.cp1y !== undefined) {
      const p = map(c.cp1x, c.cp1y);
      next.cp1x = p.x;
      next.cp1y = p.y;
    }
    if (c.cp2x !== undefined && c.cp2y !== undefined) {
      const p = map(c.cp2x, c.cp2y);
      next.cp2x = p.x;
      next.cp2y = p.y;
    }
    return next;
  });
}

/**
 * Convert basic SVG shapes (<rect>, <circle>, <ellipse>, <line>, <polygon>) into exact EditablePathCommands.
 */
export function primitiveShapeToPathCommands(
  shape:
    | { type: 'rect'; x: number; y: number; width: number; height: number; rx?: number }
    | { type: 'circle'; cx: number; cy: number; r: number }
    | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
    | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
    | { type: 'polygon'; points: string }
): EditablePathCommand[] {
  const K = 0.55228475; // Exact cubic Bezier circle approximation constant

  if (shape.type === 'rect') {
    const { x, y, width: w, height: h } = shape;
    const r = Math.max(0, Math.min(shape.rx ?? 0, w / 2, h / 2));
    if (r <= 0.1) {
      return [
        { id: nextCmdId(), type: 'M', x, y, handleMode: 'corner' },
        { id: nextCmdId(), type: 'L', x: x + w, y, handleMode: 'corner' },
        { id: nextCmdId(), type: 'L', x: x + w, y: y + h, handleMode: 'corner' },
        { id: nextCmdId(), type: 'L', x, y: y + h, handleMode: 'corner' },
        { id: nextCmdId(), type: 'Z' },
      ];
    }
    const kr = r * K;
    return [
      { id: nextCmdId(), type: 'M', x: x + r, y, handleMode: 'corner' },
      { id: nextCmdId(), type: 'L', x: x + w - r, y, handleMode: 'corner' },
      { id: nextCmdId(), type: 'C', cp1x: x + w - r + kr, cp1y: y, cp2x: x + w, cp2y: y + r - kr, x: x + w, y: y + r, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'L', x: x + w, y: y + h - r, handleMode: 'corner' },
      { id: nextCmdId(), type: 'C', cp1x: x + w, cp1y: y + h - r + kr, cp2x: x + w - r + kr, cp2y: y + h, x: x + w - r, y: y + h, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'L', x: x + r, y: y + h, handleMode: 'corner' },
      { id: nextCmdId(), type: 'C', cp1x: x + r - kr, cp1y: y + h, cp2x: x, cp2y: y + h - r + kr, x, y: y + h - r, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'L', x, y: y + r, handleMode: 'corner' },
      { id: nextCmdId(), type: 'C', cp1x: x, cp1y: y + r - kr, cp2x: x + r - kr, cp2y: y, x: x + r, y, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'Z' },
    ];
  }

  if (shape.type === 'circle' || shape.type === 'ellipse') {
    const cx = shape.cx;
    const cy = shape.cy;
    const rx = shape.type === 'circle' ? shape.r : shape.rx;
    const ry = shape.type === 'circle' ? shape.r : shape.ry;
    const ox = rx * K;
    const oy = ry * K;
    return [
      { id: nextCmdId(), type: 'M', x: cx, y: cy - ry, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'C', cp1x: cx + ox, cp1y: cy - ry, cp2x: cx + rx, cp2y: cy - oy, x: cx + rx, y: cy, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'C', cp1x: cx + rx, cp1y: cy + oy, cp2x: cx + ox, cp2y: cy + ry, x: cx, y: cy + ry, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'C', cp1x: cx - ox, cp1y: cy + ry, cp2x: cx - rx, cp2y: cy + oy, x: cx - rx, y: cy, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'C', cp1x: cx - rx, cp1y: cy - oy, cp2x: cx - ox, cp2y: cy - ry, x: cx, y: cy - ry, handleMode: 'smooth' },
      { id: nextCmdId(), type: 'Z' },
    ];
  }

  if (shape.type === 'line') {
    return [
      { id: nextCmdId(), type: 'M', x: shape.x1, y: shape.y1, handleMode: 'corner' },
      { id: nextCmdId(), type: 'L', x: shape.x2, y: shape.y2, handleMode: 'corner' },
    ];
  }

  // Polygon
  const nums = (shape.points.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  const out: EditablePathCommand[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    out.push({
      id: nextCmdId(),
      type: i === 0 ? 'M' : 'L',
      x: nums[i],
      y: nums[i + 1],
      handleMode: 'corner',
    });
  }
  if (out.length >= 3) {
    out.push({ id: nextCmdId(), type: 'Z' });
  }
  return out;
}

/**
 * Find the closest segment and parameter `t` on a path for a click point (px, py),
 * used for click-on-segment node insertion.
 */
export function findNearestSegment(
  cmds: EditablePathCommand[],
  px: number,
  py: number,
  maxDistance = 12
): { segmentIndex: number; t: number; distance: number } | null {
  let best: { segmentIndex: number; t: number; distance: number } | null = null;

  for (let idx = 1; idx < cmds.length; idx++) {
    const seg = cmds[idx];
    if (seg.type === 'M' || seg.type === 'Z') continue;
    const p0 = getSegmentStartPoint(cmds, idx);
    const x1 = seg.x ?? p0.x;
    const y1 = seg.y ?? p0.y;
    const steps = seg.type === 'L' ? 16 : 24;

    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const mt = 1 - t;
      let sx = 0;
      let sy = 0;
      if (seg.type === 'L') {
        sx = p0.x + (x1 - p0.x) * t;
        sy = p0.y + (y1 - p0.y) * t;
      } else if (seg.type === 'Q') {
        const cx = seg.cp1x ?? (p0.x + x1) / 2;
        const cy = seg.cp1y ?? (p0.y + y1) / 2;
        sx = mt * mt * p0.x + 2 * mt * t * cx + t * t * x1;
        sy = mt * mt * p0.y + 2 * mt * t * cy + t * t * y1;
      } else if (seg.type === 'C') {
        const c1x = seg.cp1x ?? p0.x;
        const c1y = seg.cp1y ?? p0.y;
        const c2x = seg.cp2x ?? x1;
        const c2y = seg.cp2y ?? y1;
        sx = mt * mt * mt * p0.x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x1;
        sy = mt * mt * mt * p0.y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y1;
      }
      const dist = Math.hypot(px - sx, py - sy);
      if (dist <= maxDistance && (!best || dist < best.distance)) {
        best = { segmentIndex: idx, t, distance: dist };
      }
    }
  }

  return best;
}
