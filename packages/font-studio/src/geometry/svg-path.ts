/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { parsePathToCommands } from '@oim-media/svg-studio';
import { assertNotFontPayload } from '../guardrails/font-sniff.js';
import type { Contour, ContourCommand } from '../schema/types.js';

export interface SvgPathLimits {
  maxLength?: number;
  maxPoints?: number;
  maxCoord?: number;
}

const DEFAULT_LIMITS: Required<SvgPathLimits> = {
  maxLength: 65536,
  maxPoints: 4000,
  maxCoord: 100000,
};

export class SvgPathParseError extends Error {
  readonly position: number;

  constructor(message: string, position: number) {
    super(`${message} at position ${position}`);
    this.name = 'SvgPathParseError';
    this.position = position;
  }
}

const COMMAND_SET = new Set('MmLlHhVvCcSsQqTtAaZz'.split(''));
const NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
const WS_OR_COMMA = /^[\s,]+/;
const WS_ONLY = /^\s+/;

function skipWs(d: string, pos: number): number {
  const m = WS_ONLY.exec(d.slice(pos));
  return m ? pos + m[0].length : pos;
}

function skipSep(d: string, pos: number): number {
  const m = WS_OR_COMMA.exec(d.slice(pos));
  return m ? pos + m[0].length : pos;
}

function readStrictNumber(d: string, pos: number, maxCoord: number): { value: number; text: string; nextPos: number } {
  const slice = d.slice(pos);
  const m = NUMBER_RE.exec(slice);
  if (!m) {
    throw new SvgPathParseError(`Expected number`, pos);
  }
  const text = m[0];
  const value = Number(text);
  if (!Number.isFinite(value)) {
    throw new SvgPathParseError(`Non-finite coordinate "${text}"`, pos);
  }
  if (Math.abs(value) > maxCoord) {
    throw new SvgPathParseError(`Coordinate ${text} exceeds limit ${maxCoord}`, pos);
  }
  return { value, text, nextPos: pos + text.length };
}

function readArcFlag(d: string, pos: number): { flag: '0' | '1'; nextPos: number } {
  const ch = d[pos];
  if (ch !== '0' && ch !== '1') {
    throw new SvgPathParseError(`Expected arc flag '0' or '1'`, pos);
  }
  return { flag: ch, nextPos: pos + 1 };
}

function isNumberStart(ch: string | undefined): boolean {
  if (!ch) return false;
  return (ch >= '0' && ch <= '9') || ch === '+' || ch === '-' || ch === '.';
}

/**
 * Strictly validate an SVG path `d` string according to the SVG path grammar
 * and return a canonical space-separated representation (with compact arc flags
 * split cleanly) that `parsePathToCommands` from `@oim-media/svg-studio` can
 * consume safely without silent truncation.
 */
export function validateAndNormalizeSvgPath(d: string, limits?: SvgPathLimits): string {
  const cfg = { ...DEFAULT_LIMITS, ...limits };
  if (typeof d !== 'string') {
    throw new SvgPathParseError('Path data must be a string', 0);
  }
  assertNotFontPayload(d, 'SVG path data');
  if (d.length > cfg.maxLength) {
    throw new SvgPathParseError(`Path length ${d.length} exceeds limit ${cfg.maxLength}`, cfg.maxLength);
  }

  let pos = skipWs(d, 0);
  if (pos >= d.length) {
    throw new SvgPathParseError('Path data is empty', 0);
  }

  const first = d[pos];
  if (first !== 'M' && first !== 'm') {
    throw new SvgPathParseError(`Path must start with 'M' or 'm', found '${first}'`, pos);
  }

  const tokens: string[] = [];
  let pointCount = 0;

  while (pos < d.length) {
    pos = skipWs(d, pos);
    if (pos >= d.length) break;

    const cmdPos = pos;
    const cmd = d[pos];
    if (!COMMAND_SET.has(cmd)) {
      throw new SvgPathParseError(`Unexpected character '${cmd}'`, cmdPos);
    }
    pos++;
    tokens.push(cmd);

    const upper = cmd.toUpperCase();
    if (upper === 'Z') {
      pos = skipWs(d, pos);
      if (pos < d.length && !COMMAND_SET.has(d[pos])) {
        throw new SvgPathParseError(`Unexpected token after '${cmd}'`, pos);
      }
      continue;
    }

    let tupleCount = 0;
    while (true) {
      const beforeSep = pos;
      pos = tupleCount === 0 ? skipWs(d, pos) : skipSep(d, pos);
      if (pos >= d.length) {
        if (tupleCount === 0) {
          throw new SvgPathParseError(`Command '${cmd}' is missing parameters`, beforeSep);
        }
        break;
      }
      // Reject stray comma before next command letter (e.g. "M0,0,L10,10").
      if (COMMAND_SET.has(d[pos])) {
        if (tupleCount === 0) {
          throw new SvgPathParseError(`Command '${cmd}' is missing parameters`, pos);
        }
        if (d.slice(beforeSep, pos).includes(',')) {
          throw new SvgPathParseError(`Trailing comma before command '${d[pos]}'`, beforeSep);
        }
        break;
      }
      if (!isNumberStart(d[pos])) {
        throw new SvgPathParseError(`Unexpected character '${d[pos]}' in '${cmd}' parameters`, pos);
      }

      if (upper === 'A') {
        // rx ry x-axis-rotation large-arc-flag sweep-flag x y
        const rx = readStrictNumber(d, pos, cfg.maxCoord);
        pos = skipSep(d, rx.nextPos);
        const ry = readStrictNumber(d, pos, cfg.maxCoord);
        pos = skipSep(d, ry.nextPos);
        const rot = readStrictNumber(d, pos, cfg.maxCoord);
        pos = skipSep(d, rot.nextPos);
        const fA = readArcFlag(d, pos);
        pos = skipSep(d, fA.nextPos);
        const fS = readArcFlag(d, pos);
        pos = skipSep(d, fS.nextPos);
        const ex = readStrictNumber(d, pos, cfg.maxCoord);
        pos = skipSep(d, ex.nextPos);
        const ey = readStrictNumber(d, pos, cfg.maxCoord);
        pos = ey.nextPos;
        tokens.push(rx.text, ry.text, rot.text, fA.flag, fS.flag, ex.text, ey.text);
        pointCount += 4; // Arc may expand up to 4 cubics.
      } else {
        const arity =
          upper === 'H' || upper === 'V'
            ? 1
            : upper === 'M' || upper === 'L' || upper === 'T'
              ? 2
              : upper === 'S' || upper === 'Q'
                ? 4
                : 6; // C
        for (let k = 0; k < arity; k++) {
          if (k > 0) pos = skipSep(d, pos);
          const n = readStrictNumber(d, pos, cfg.maxCoord);
          tokens.push(n.text);
          pos = n.nextPos;
        }
        pointCount += 1;
      }

      if (pointCount > cfg.maxPoints) {
        throw new SvgPathParseError(`Point count exceeds limit ${cfg.maxPoints}`, pos);
      }
      tupleCount++;
    }
  }

  return tokens.join(' ');
}

/**
 * Parse an SVG path `d` string strictly into clean, ID-free cubic `Contour[]`.
 * Delegates command expansion to `@oim-media/svg-studio`'s `parsePathToCommands`
 * after strict grammar validation and compact-arc normalization, then elevates
 * quadratics to cubics and strips transient editor IDs.
 */
export function parseSvgPathToContours(d: string, limits?: SvgPathLimits): Contour[] {
  const cfg = { ...DEFAULT_LIMITS, ...limits };
  const normalized = validateAndNormalizeSvgPath(d, cfg);
  const raw = parsePathToCommands(normalized);

  const contours: Contour[] = [];
  let current: ContourCommand[] | null = null;
  let curX = 0;
  let curY = 0;
  let subStartX = 0;
  let subStartY = 0;
  let totalPoints = 0;

  for (const cmd of raw) {
    if (cmd.type === 'M') {
      if (current && current.length > 0) {
        contours.push({ commands: current });
      }
      const x = cmd.x ?? 0;
      const y = cmd.y ?? 0;
      current = [{ type: 'M', x, y }];
      curX = x;
      curY = y;
      subStartX = x;
      subStartY = y;
      totalPoints++;
    } else if (cmd.type === 'L') {
      if (!current) continue;
      const x = cmd.x ?? 0;
      const y = cmd.y ?? 0;
      current.push({ type: 'L', x, y });
      curX = x;
      curY = y;
      totalPoints++;
    } else if (cmd.type === 'Q') {
      if (!current) continue;
      const qx = cmd.cp1x ?? 0;
      const qy = cmd.cp1y ?? 0;
      const x = cmd.x ?? 0;
      const y = cmd.y ?? 0;
      // Exact degree elevation from quadratic to cubic Bezier.
      const cp1x = curX + (2 / 3) * (qx - curX);
      const cp1y = curY + (2 / 3) * (qy - curY);
      const cp2x = x + (2 / 3) * (qx - x);
      const cp2y = y + (2 / 3) * (qy - y);
      current.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x, y });
      curX = x;
      curY = y;
      totalPoints++;
    } else if (cmd.type === 'C') {
      if (!current) continue;
      const cp1x = cmd.cp1x ?? 0;
      const cp1y = cmd.cp1y ?? 0;
      const cp2x = cmd.cp2x ?? 0;
      const cp2y = cmd.cp2y ?? 0;
      const x = cmd.x ?? 0;
      const y = cmd.y ?? 0;
      current.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x, y });
      curX = x;
      curY = y;
      totalPoints++;
    } else if (cmd.type === 'Z') {
      if (!current) continue;
      current.push({ type: 'Z' });
      curX = subStartX;
      curY = subStartY;
    }

    if (totalPoints > cfg.maxPoints) {
      throw new SvgPathParseError(`Expanded point count exceeds limit ${cfg.maxPoints}`, normalized.length);
    }
  }

  if (current && current.length > 0) {
    contours.push({ commands: current });
  }

  return contours;
}

export function contoursToSvgPath(contours: readonly Contour[], precision = 2): string {
  const fmt = (n: number) => {
    const f = 10 ** precision;
    const r = Math.round(n * f) / f;
    return String(Object.is(r, -0) ? 0 : r);
  };
  const parts: string[] = [];
  for (const c of contours) {
    for (const cmd of c.commands) {
      if (cmd.type === 'M' || cmd.type === 'L') {
        parts.push(`${cmd.type}${fmt(cmd.x)} ${fmt(cmd.y)}`);
      } else if (cmd.type === 'C') {
        parts.push(
          `C${fmt(cmd.cp1x)} ${fmt(cmd.cp1y)} ${fmt(cmd.cp2x)} ${fmt(cmd.cp2y)} ${fmt(cmd.x)} ${fmt(cmd.y)}`
        );
      } else {
        parts.push('Z');
      }
    }
  }
  return parts.join(' ');
}
