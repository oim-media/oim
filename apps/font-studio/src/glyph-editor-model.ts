/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  contoursToSvgPath,
  parseSvgPathToContours,
  type Contour,
  type FontProject,
} from '@oim-media/font-studio';
import {
  deletePathNode,
  findNearestSegment,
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

function findSubpathBounds(cmds: readonly EditablePathCommand[], index: number): {
  start: number;
  end: number;
  closed: boolean;
} {
  let start = index;
  while (start > 0 && cmds[start].type !== 'M') start--;
  let end = index;
  while (end + 1 < cmds.length && cmds[end + 1].type !== 'M') end++;
  const closed = cmds[end]?.type === 'Z';
  return { start, end, closed };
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

  const { start, end, closed } = findSubpathBounds(cmds, index);
  const lastDrawable = closed ? end - 1 : end;
  const startCmd = cmds[start];
  const lastCmd = cmds[lastDrawable];

  const isWeldedEnd =
    closed &&
    lastDrawable > start &&
    startCmd?.type === 'M' &&
    lastCmd &&
    lastCmd.type !== 'Z' &&
    Math.hypot((lastCmd.x ?? 0) - (startCmd.x ?? 0), (lastCmd.y ?? 0) - (startCmd.y ?? 0)) < 0.05;

  let next = moveCommandAnchor(cmds, index, newX, newY);

  if (isWeldedEnd) {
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

export function toggleGlyphNodeMode(
  cmds: EditablePathCommand[],
  index: number
): EditablePathCommand[] {
  return toggleNodeHandleMode(cmds, index);
}

export function deleteGlyphNode(
  cmds: EditablePathCommand[],
  index: number
): EditablePathCommand[] {
  const { start, end } = findSubpathBounds(cmds, index);
  const subpathAnchors = cmds
    .slice(start, end + 1)
    .filter((c) => c.type !== 'Z').length;
  // Never collapse a closed contour below 3 anchors
  if (subpathAnchors <= 3) return cmds;
  return deletePathNode(cmds, index);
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
