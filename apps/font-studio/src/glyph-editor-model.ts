/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  computeContoursBBox,
  contoursToSvgPath,
  parseSvgPathToContours,
  type Contour,
  type ContourCommand,
  type FontProject,
} from '@oim-media/font-studio';
import {
  convertSegmentType,
  deletePathNode,
  findNearestSegment,
  getSegmentStartPoint,
  insertNodeOnSegment,
  moveCommandAnchor,
  moveControlHandle,
  parsePathToCommands,
  serializeCommandsToPath,
  toggleNodeHandleMode,
  type EditablePathCommand,
} from '@oim-media/svg-studio';

export type GlyphTool = 'move' | 'add' | 'toggle' | 'delete';

/**
 * Convert `FontProject` contours into `@oim-media/svg-studio` editable commands
 * while preserving exact font coordinates (2-decimal precision, well below 0.1u tolerance).
 */
export function contoursToEditable(contours: readonly Contour[]): EditablePathCommand[] {
  if (contours.length === 0) return [];
  const d = contoursToSvgPath(contours, 2);
  return parsePathToCommands(d);
}

/**
 * Serialize edited commands back to validated `FontProject` contours,
 * stripping all transient `@oim-media/svg-studio` command `id` fields.
 */
export function editableToContours(cmds: readonly EditablePathCommand[]): Contour[] {
  if (cmds.length === 0) return [];
  const d = serializeCommandsToPath([...cmds], 2);
  if (!d.trim()) return [];
  return parseSvgPathToContours(d);
}

interface SubpathInfo {
  start: number;
  end: number;
  closed: boolean;
  lastDrawable: number;
  welded: boolean;
}

function getSubpathInfo(cmds: readonly EditablePathCommand[], index: number): SubpathInfo {
  let start = index;
  while (start > 0 && cmds[start].type !== 'M') start--;
  let end = index;
  while (end + 1 < cmds.length && cmds[end + 1].type !== 'M') end++;
  const closed = cmds[end]?.type === 'Z';
  const lastDrawable = closed ? end - 1 : end;
  const startCmd = cmds[start];
  const lastCmd = cmds[lastDrawable];
  const welded =
    closed &&
    lastDrawable > start &&
    startCmd?.type === 'M' &&
    Boolean(lastCmd) &&
    lastCmd.type !== 'Z' &&
    Math.hypot((lastCmd.x ?? 0) - (startCmd.x ?? 0), (lastCmd.y ?? 0) - (startCmd.y ?? 0)) < 0.05;
  return { start, end, closed, lastDrawable, welded };
}

/**
 * Return true when `index` is the duplicate closing vertex of a welded closed subpath
 * (same coordinates as its `M` anchor), so the canvas renders only one anchor square.
 */
export function isWeldedClosingIndex(cmds: readonly EditablePathCommand[], index: number): boolean {
  const cmd = cmds[index];
  if (!cmd || cmd.type === 'M' || cmd.type === 'Z') return false;
  const info = getSubpathInfo(cmds, index);
  return info.welded && index === info.lastDrawable;
}

/**
 * Resolve a welded closing vertex index back to its visible `M` anchor index.
 */
export function canonicalAnchorIndex(cmds: readonly EditablePathCommand[], index: number): number {
  const info = getSubpathInfo(cmds, index);
  if (info.welded && index === info.lastDrawable) return info.start;
  return index;
}

/**
 * Move anchor at `index` (and its attached handles) to `(newX, newY)`.
 * On closed contours whose final segment ends on the exact `M` point,
 * keeps the closing endpoint welded to `M` so the outline stays closed cleanly.
 */
export function moveGlyphAnchor(
  cmds: EditablePathCommand[],
  index: number,
  newX: number,
  newY: number
): EditablePathCommand[] {
  const target = cmds[index];
  if (!target || target.type === 'Z') return cmds;

  const { start, lastDrawable, welded } = getSubpathInfo(cmds, index);
  const startCmd = cmds[start];
  const lastCmd = cmds[lastDrawable];

  let next = moveCommandAnchor(cmds, index, newX, newY);

  if (welded) {
    if (index === start) {
      const dx = newX - (startCmd.x ?? 0);
      const dy = newY - (startCmd.y ?? 0);
      next = next.map((c, idx) => {
        if (idx !== lastDrawable) return c;
        const copy: EditablePathCommand = { ...c, x: newX, y: newY };
        if (c.type === 'C' && c.cp2x !== undefined && c.cp2y !== undefined) {
          copy.cp2x = c.cp2x + dx;
          copy.cp2y = c.cp2y + dy;
        }
        return copy;
      });
    } else if (index === lastDrawable) {
      const dx = newX - (lastCmd.x ?? 0);
      const dy = newY - (lastCmd.y ?? 0);
      next = next.map((c, idx) => {
        if (idx === start) return { ...c, x: newX, y: newY };
        if (idx === start + 1 && c.type === 'C' && c.cp1x !== undefined && c.cp1y !== undefined) {
          return { ...c, cp1x: c.cp1x + dx, cp1y: c.cp1y + dy };
        }
        return c;
      });
    }
  }

  return next;
}

export function moveGlyphHandle(
  cmds: EditablePathCommand[],
  cmdIndex: number,
  handle: 'cp1' | 'cp2',
  newX: number,
  newY: number
): EditablePathCommand[] {
  return moveControlHandle(cmds, cmdIndex, handle, newX, newY);
}

export function insertGlyphNode(
  cmds: EditablePathCommand[],
  fontX: number,
  fontY: number,
  maxDist = 42
): { commands: EditablePathCommand[]; insertedIndex: number } | null {
  const hit = findNearestSegment(cmds, fontX, fontY, maxDist);
  if (!hit) return null;
  return insertNodeOnSegment(cmds, hit.segmentIndex, hit.t);
}

export function findGlyphSegmentNear(
  cmds: EditablePathCommand[],
  fontX: number,
  fontY: number,
  maxDist = 24
): { segmentIndex: number; t: number; segmentType: 'L' | 'C' | 'Q' } | null {
  const hit = findNearestSegment(cmds, fontX, fontY, maxDist);
  if (!hit) return null;
  const seg = cmds[hit.segmentIndex];
  if (!seg || (seg.type !== 'L' && seg.type !== 'C' && seg.type !== 'Q')) return null;
  return { segmentIndex: hit.segmentIndex, t: hit.t, segmentType: seg.type };
}

export function insertGlyphNodeOnSegment(
  cmds: EditablePathCommand[],
  segmentIndex: number,
  t: number
): { commands: EditablePathCommand[]; insertedIndex: number } {
  return insertNodeOnSegment(cmds, segmentIndex, t);
}

export function convertGlyphSegmentType(
  cmds: EditablePathCommand[],
  segmentIndex: number,
  targetType: 'L' | 'C'
): EditablePathCommand[] {
  return convertSegmentType(cmds, segmentIndex, targetType);
}

export function canDeleteGlyphNode(cmds: readonly EditablePathCommand[], index: number): boolean {
  const target = cmds[index];
  if (!target || target.type === 'Z') return false;
  const { start, lastDrawable, welded } = getSubpathInfo(cmds, index);
  const distinctAnchors = welded ? lastDrawable - start : lastDrawable - start + 1;
  return distinctAnchors > 3;
}

/**
 * Collect all other distinct on-curve anchor positions on the glyph for smart alignment.
 */
export function collectReferenceAnchorPoints(
  cmds: readonly EditablePathCommand[],
  excludeIndex: number
): Array<{ x: number; y: number }> {
  const excl = canonicalAnchorIndex(cmds, excludeIndex);
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < cmds.length; i++) {
    const c = cmds[i];
    if (c.type === 'Z' || c.x === undefined || c.y === undefined) continue;
    if (isWeldedClosingIndex(cmds, i)) continue;
    if (i === excl) continue;
    pts.push({ x: c.x, y: c.y });
  }
  return pts;
}

export function toggleGlyphNodeMode(
  cmds: EditablePathCommand[],
  index: number
): EditablePathCommand[] {
  const info = getSubpathInfo(cmds, index);
  if (info.welded && (index === info.start || index === info.lastDrawable)) {
    // Toggle on the incoming closing segment (`lastDrawable`) and sync handleMode with `M`
    const toggled = toggleNodeHandleMode(cmds, info.lastDrawable);
    const mode = toggled[info.lastDrawable]?.handleMode ?? 'corner';
    const next = toggled.map((c, idx) => (idx === info.start ? { ...c, handleMode: mode } : c));
    // When smooth, align closing segment's cp2 with first outgoing segment's cp1 around M
    const inc = next[info.lastDrawable];
    const out = next[info.start + 1];
    if (mode === 'smooth' && inc?.type === 'C' && out?.type === 'C') {
      const ax = next[info.start].x ?? 0;
      const ay = next[info.start].y ?? 0;
      const inDx = ax - (inc.cp2x ?? ax);
      const inDy = ay - (inc.cp2y ?? ay);
      const outDx = (out.cp1x ?? ax) - ax;
      const outDy = (out.cp1y ?? ay) - ay;
      const avgDx = (inDx + outDx) / 2;
      const avgDy = (inDy + outDy) / 2;
      if (Math.hypot(avgDx, avgDy) > 1e-3) {
        next[info.lastDrawable] = { ...inc, cp2x: ax - avgDx, cp2y: ay - avgDy };
        next[info.start + 1] = { ...out, cp1x: ax + avgDx, cp1y: ay + avgDy };
      }
    }
    return next;
  }
  return toggleNodeHandleMode(cmds, index);
}

/**
 * Delete a node from a contour while preserving all remaining vertices and smooth curves.
 * On welded closed subpaths, deleting either `M` or its closing duplicate removes both
 * copies and reconnects the previous vertex smoothly to the next vertex.
 */
export function deleteGlyphNode(
  cmds: EditablePathCommand[],
  index: number
): EditablePathCommand[] {
  const target = cmds[index];
  if (!target || target.type === 'Z') return cmds;

  const { start, end, lastDrawable, welded } = getSubpathInfo(cmds, index);
  const distinctAnchors = welded ? lastDrawable - start : lastDrawable - start + 1;
  // Never collapse a closed contour below 3 distinct anchors
  if (distinctAnchors <= 3) return cmds;

  if (welded && (index === start || index === lastDrawable)) {
    const seg1 = cmds[start + 1];
    const segLast = cmds[lastDrawable];
    const p1x = seg1.x ?? 0;
    const p1y = seg1.y ?? 0;
    const prevStart = getSegmentStartPoint(cmds, lastDrawable);

    const newMove: EditablePathCommand = {
      id: cmds[start].id,
      type: 'M',
      x: p1x,
      y: p1y,
      handleMode: seg1.handleMode ?? 'corner',
    };

    const newClosing: EditablePathCommand =
      segLast.type === 'C' || seg1.type === 'C'
        ? {
            id: segLast.id,
            type: 'C',
            cp1x:
              segLast.type === 'C' && segLast.cp1x !== undefined
                ? segLast.cp1x
                : prevStart.x + (p1x - prevStart.x) / 3,
            cp1y:
              segLast.type === 'C' && segLast.cp1y !== undefined
                ? segLast.cp1y
                : prevStart.y + (p1y - prevStart.y) / 3,
            cp2x:
              seg1.type === 'C' && seg1.cp2x !== undefined
                ? seg1.cp2x
                : prevStart.x + ((p1x - prevStart.x) * 2) / 3,
            cp2y:
              seg1.type === 'C' && seg1.cp2y !== undefined
                ? seg1.cp2y
                : prevStart.y + ((p1y - prevStart.y) * 2) / 3,
            x: p1x,
            y: p1y,
            handleMode: seg1.handleMode ?? 'smooth',
          }
        : {
            id: segLast.id,
            type: 'L',
            x: p1x,
            y: p1y,
            handleMode: 'corner',
          };

    const middle = cmds.slice(start + 2, lastDrawable);
    return [...cmds.slice(0, start), newMove, ...middle, newClosing, cmds[end], ...cmds.slice(end + 1)];
  }

  return deletePathNode(cmds, index);
}

/**
 * Flip a pasted SVG path from Y-down to font Y-up, scale uniformly to match the replaced
 * glyph's vertical bounds (preserving aspect ratio), and place its left edge at `targetLsb`.
 */
export function normalizePastedSvgContours(
  contours: readonly Contour[],
  targetBox: { minY: number; maxY: number },
  targetLsb: number
): Contour[] {
  const srcBox = computeContoursBBox(contours);
  if (!srcBox) return [...contours];
  const srcW = srcBox.maxX - srcBox.minX;
  const srcH = srcBox.maxY - srcBox.minY;
  const dstH = Math.max(10, targetBox.maxY - targetBox.minY);
  const scale = srcH > 1e-3 ? dstH / srcH : srcW > 1e-3 ? dstH / srcW : 1;

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const mapX = (x: number) => round2(targetLsb + (x - srcBox.minX) * scale);
  const mapY = (y: number) => round2(targetBox.minY + (srcBox.maxY - y) * scale);

  return contours.map((c) => ({
    commands: c.commands.map((cmd): ContourCommand => {
      if (cmd.type === 'Z') return { type: 'Z' };
      if (cmd.type === 'M') return { type: 'M', x: mapX(cmd.x), y: mapY(cmd.y) };
      if (cmd.type === 'L') return { type: 'L', x: mapX(cmd.x), y: mapY(cmd.y) };
      return {
        type: 'C',
        cp1x: mapX(cmd.cp1x),
        cp1y: mapY(cmd.cp1y),
        cp2x: mapX(cmd.cp2x),
        cp2y: mapY(cmd.cp2y),
        x: mapX(cmd.x),
        y: mapY(cmd.y),
      };
    }),
  }));
}

/**
 * Pick contextual neighbor glyphs for spacing judgment (matching `letter.png`: O / o for uppercase).
 */
export function getNeighborGlyphs(
  project: FontProject,
  glyphName: string
): { left: string; right: string } {
  const g = project.glyphs[glyphName];
  const cp = g?.codepoints[0] ?? 0;
  const pick = (preferred: string, fallback: string) =>
    project.glyphs[preferred] ? preferred : project.glyphs[fallback] ? fallback : glyphName;

  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0xc0 && cp <= 0xde)) {
    return { left: pick('O', 'H'), right: pick('o', 'O') };
  }
  if ((cp >= 0x61 && cp <= 0x7a) || (cp >= 0xdf && cp <= 0xff)) {
    return { left: pick('n', 'o'), right: pick('o', 'n') };
  }
  if (cp >= 0x30 && cp <= 0x39) {
    return { left: pick('zero', 'H'), right: pick('zero', 'H') };
  }
  return { left: pick('H', 'O'), right: pick('H', 'O') };
}

/**
 * Return the primary base glyph name for composite glyphs (e.g. 'n' for 'ntilde', 'a' for 'aacute'),
 * or null if the glyph has independent contours.
 */
export function getPrimaryComponentBase(project: FontProject, glyphName: string): string | null {
  const g = project.glyphs[glyphName];
  if (!g?.components || g.components.length === 0) return null;
  const baseName = g.components[0].glyph;
  if (baseName === 'dotlessi' && project.glyphs.i) return 'dotlessi';
  return project.glyphs[baseName] ? baseName : null;
}

/**
 * Find the first selectable anchor index in an EditablePathCommand array.
 */
export function firstAnchorIndex(cmds: readonly EditablePathCommand[]): number | null {
  for (let i = 0; i < cmds.length; i++) {
    if (cmds[i].type !== 'Z') return i;
  }
  return null;
}
