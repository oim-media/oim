/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  getSegmentStartPoint,
  type EditablePathCommand,
} from '@oim-media/svg-studio';
import {
  canonicalAnchorIndex,
  isWeldedClosingIndex,
  type GlyphTool,
} from '../glyph-editor-model';

export interface GlyphEditorNodesProps {
  commands: EditablePathCommand[];
  selectedIndex: number | null;
  tool: GlyphTool;
  nodeSize: number;
  handleRadius: number;
  onStartHandleDrag: (
    ev: React.PointerEvent<SVGCircleElement>,
    cmdIndex: number,
    handle: 'cp1' | 'cp2',
    anchorToSelect: number,
    originX: number,
    originY: number
  ) => void;
  onAnchorPointerDown: (
    ev: React.PointerEvent<SVGRectElement>,
    idx: number,
    originX: number,
    originY: number
  ) => void;
  nodeLabel: string;
  onActivateNode: (idx: number) => void;
  onAnchorContextMenu?: (ev: React.MouseEvent<SVGRectElement>, idx: number) => void;
}

/**
 * Renders Bezier control handles and on-curve anchor squares inside `<g transform="scale(1,-1)">`,
 * skipping duplicate closing vertices on welded closed contours.
 */
export function GlyphEditorNodes({
  commands,
  selectedIndex,
  tool,
  nodeSize,
  handleRadius,
  onStartHandleDrag,
  onAnchorPointerDown,
  nodeLabel,
  onActivateNode,
  onAnchorContextMenu,
}: GlyphEditorNodesProps) {
  return (
    <g transform="scale(1,-1)">
      {commands.map((cmd, idx) => {
        if (cmd.type !== 'C' && cmd.type !== 'Q') return null;
        const start = getSegmentStartPoint(commands, idx);
        const ex = cmd.x ?? start.x;
        const ey = cmd.y ?? start.y;
        return (
          <g key={`h-${idx}`}>
            {cmd.cp1x !== undefined && cmd.cp1y !== undefined && (
              <>
                <line
                  x1={start.x}
                  y1={start.y}
                  x2={cmd.cp1x}
                  y2={cmd.cp1y}
                  stroke="var(--ui-hand-dot)"
                  strokeWidth={1.1}
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx={cmd.cp1x}
                  cy={cmd.cp1y}
                  r={handleRadius}
                  fill="var(--ui-surface)"
                  stroke="var(--ui-hand-dot)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  className="cursor-grab"
                  data-handle={`cp1-${idx}`}
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    if (tool !== 'move') return;
                    const anchorIdx = canonicalAnchorIndex(commands, idx > 0 ? idx - 1 : idx);
                    onStartHandleDrag(ev, idx, 'cp1', anchorIdx, cmd.cp1x!, cmd.cp1y!);
                  }}
                />
              </>
            )}
            {cmd.type === 'C' && cmd.cp2x !== undefined && cmd.cp2y !== undefined && (
              <>
                <line
                  x1={ex}
                  y1={ey}
                  x2={cmd.cp2x}
                  y2={cmd.cp2y}
                  stroke="var(--ui-hand-dot)"
                  strokeWidth={1.1}
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx={cmd.cp2x}
                  cy={cmd.cp2y}
                  r={handleRadius}
                  fill="var(--ui-surface)"
                  stroke="var(--ui-hand-dot)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                  className="cursor-grab"
                  data-handle={`cp2-${idx}`}
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    if (tool !== 'move') return;
                    const anchorIdx = canonicalAnchorIndex(commands, idx);
                    onStartHandleDrag(ev, idx, 'cp2', anchorIdx, cmd.cp2x!, cmd.cp2y!);
                  }}
                />
              </>
            )}
          </g>
        );
      })}

      {commands.map((cmd, idx) => {
        if (cmd.type === 'Z' || cmd.x === undefined || cmd.y === undefined) return null;
        if (isWeldedClosingIndex(commands, idx)) return null;
        const isSelected = selectedIndex === idx;
        return (
          <rect
            key={`a-${idx}`}
            x={cmd.x - nodeSize / 2}
            y={cmd.y - nodeSize / 2}
            width={nodeSize}
            height={nodeSize}
            rx={1.5}
            fill={isSelected ? 'var(--ui-hand-dot)' : 'var(--ui-surface)'}
            stroke="var(--ui-hand-dot)"
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
            className="cursor-pointer"
            data-node-index={idx}
            role="button"
            tabIndex={0}
            aria-label={`${nodeLabel}: ${Math.round(cmd.x)}, ${Math.round(cmd.y)}`}
            aria-pressed={isSelected}
            onKeyDown={(ev) => {
              if (ev.key !== 'Enter' && ev.key !== ' ') return;
              ev.preventDefault();
              onActivateNode(idx);
            }}
            onPointerDown={(ev) => onAnchorPointerDown(ev, idx, cmd.x!, cmd.y!)}
            onContextMenu={(ev) => onAnchorContextMenu?.(ev, idx)}
          />
        );
      })}
    </g>
  );
}
