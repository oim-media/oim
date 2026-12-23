/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useMemo, useRef } from 'react';
import {
  contoursToSvgPath,
  getKerningValue,
  resolveGlyphContours,
  type FontProject,
} from '@oim-media/font-studio';
import {
  getSegmentStartPoint,
  serializeCommandsToPath,
  type EditablePathCommand,
} from '@oim-media/svg-studio';
import { getNeighborGlyphs, type GlyphTool } from '../glyph-editor-model';
import type { StudioStrings } from '../i18n';

export interface GlyphEditorCanvasProps {
  project: FontProject;
  glyphName: string;
  commands: EditablePathCommand[];
  selectedIndex: number | null;
  tool: GlyphTool;
  zoomPercent: number;
  readOnlyComposite: boolean;
  strings: StudioStrings;
  onSelectNode: (index: number | null) => void;
  onMoveAnchorLive: (index: number, x: number, y: number) => void;
  onMoveHandleLive: (index: number, handle: 'cp1' | 'cp2', x: number, y: number) => void;
  onCommitOutlineDrag: () => void;
  onInsertAtPoint: (fontX: number, fontY: number) => void;
  onToggleNode: (index: number) => void;
  onDeleteNode: (index: number) => void;
  onSidebearingDragCommit: (side: 'left' | 'right', deltaX: number) => void;
}

type DragMode =
  | { kind: 'anchor'; index: number }
  | { kind: 'handle'; index: number; handle: 'cp1' | 'cp2' }
  | { kind: 'bearing'; side: 'left' | 'right'; startFontX: number };

export function GlyphEditorCanvas({
  project,
  glyphName,
  commands,
  selectedIndex,
  tool,
  zoomPercent,
  readOnlyComposite,
  strings,
  onSelectNode,
  onMoveAnchorLive,
  onMoveHandleLive,
  onCommitOutlineDrag,
  onInsertAtPoint,
  onToggleNode,
  onDeleteNode,
  onSidebearingDragCommit,
}: GlyphEditorCanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragMode | null>(null);
  const movedRef = useRef(false);

  const glyph = project.glyphs[glyphName];
  const adv = glyph?.advanceWidth ?? 550;
  const { ascender, descender, capHeight, xHeight } = project.metrics;

  const { leftPath, rightPath, leftX, rightX } = useMemo(() => {
    const { left, right } = getNeighborGlyphs(project, glyphName);
    const leftGlyph = project.glyphs[left];
    const leftAdv = leftGlyph?.advanceWidth ?? 550;
    const kLeft = getKerningValue(project, left, glyphName);
    const kRight = getKerningValue(project, glyphName, right);
    return {
      leftPath: contoursToSvgPath(resolveGlyphContours(project, left), 2),
      rightPath: contoursToSvgPath(resolveGlyphContours(project, right), 2),
      leftX: -(leftAdv + kLeft),
      rightX: adv + kRight,
    };
  }, [project, glyphName, adv]);

  const activePathD = useMemo(() => serializeCommandsToPath(commands, 2), [commands]);

  // Coordinate space: center the active glyph horizontally with room for both neighbors
  const scale = zoomPercent / 100;
  const vbWidth = Math.round(1760 / scale);
  const vbHeight = Math.round(1260 / scale);
  const centerX = adv / 2;
  const centerY = (capHeight + descender) / 2;
  // In SVG Y-down coords, font point (fx, fy) maps to (fx, -fy) inside <g transform="scale(1,-1)">
  const vbMinX = Math.round(centerX - vbWidth / 2);
  const vbMinY = Math.round(-centerY - vbHeight / 2);

  const clientToFont = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    // Account for preserveAspectRatio="xMidYMid meet"
    const s = Math.min(rect.width / vbWidth, rect.height / vbHeight);
    const renderedW = vbWidth * s;
    const renderedH = vbHeight * s;
    const offsetX = rect.left + (rect.width - renderedW) / 2;
    const offsetY = rect.top + (rect.height - renderedH) / 2;
    const svgX = vbMinX + (clientX - offsetX) / s;
    const svgY = vbMinY + (clientY - offsetY) / s;
    return { x: Math.round(svgX), y: Math.round(-svgY) };
  };

  const handleSvgPointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = clientToFont(ev.clientX, ev.clientY);
    movedRef.current = true;
    if (drag.kind === 'anchor') {
      onMoveAnchorLive(drag.index, pt.x, pt.y);
    } else if (drag.kind === 'handle') {
      onMoveHandleLive(drag.index, drag.handle, pt.x, pt.y);
    }
  };

  const handleSvgPointerUp = (ev: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (drag.kind === 'bearing') {
      const pt = clientToFont(ev.clientX, ev.clientY);
      const dx = Math.round(pt.x - drag.startFontX);
      if (dx !== 0) onSidebearingDragCommit(drag.side, dx);
    } else if (movedRef.current) {
      onCommitOutlineDrag();
    }
    movedRef.current = false;
  };

  const handleCanvasClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (readOnlyComposite) return;
    if (tool === 'add') {
      const pt = clientToFont(ev.clientX, ev.clientY);
      onInsertAtPoint(pt.x, pt.y);
    }
  };

  const nodeSize = Math.round(13 / scale);
  const handleRadius = Math.round(6.5 / scale);
  const guideTop = -ascender - 140;
  const guideBottom = -descender + 140;

  const metricGuides = [
    { y: capHeight, label: strings.editor.metricCap },
    { y: xHeight, label: strings.editor.metricXHeight },
    { y: 0, label: strings.editor.metricBaseline },
    { y: descender, label: strings.editor.metricDescender },
  ];

  return (
    <div className="relative flex-1 overflow-hidden bg-[var(--ui-bg)] select-none">
      <svg
        ref={svgRef}
        viewBox={`${vbMinX} ${vbMinY} ${vbWidth} ${vbHeight}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={handleSvgPointerUp}
        onClick={handleCanvasClick}
        className={`h-full w-full ${tool === 'add' && !readOnlyComposite ? 'cursor-crosshair' : 'cursor-default'}`}
      >
        {/* Horizontal metric guides */}
        {metricGuides.map((m) => (
          <g key={m.label}>
            <line
              x1={vbMinX}
              x2={vbMinX + vbWidth}
              y1={-m.y}
              y2={-m.y}
              stroke="var(--ui-border-strong)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={vbMinX + Math.round(18 / scale)}
              y={-m.y - Math.round(8 / scale)}
              fill="var(--ui-fg-muted)"
              fontSize={Math.round(16 / scale)}
              fontFamily="var(--font-sans)"
            >
              {m.label}
            </text>
          </g>
        ))}

        {/* Flanking gray neighbor glyphs & active glyph inside Y-up transform */}
        <g transform="scale(1,-1)">
          <g transform={`translate(${leftX}, 0)`}>
            <path d={leftPath} fill="#d4d4d8" />
          </g>
          <g transform={`translate(${rightX}, 0)`}>
            <path d={rightPath} fill="#d4d4d8" />
          </g>
          <path
            d={activePathD}
            fill="rgba(17, 17, 17, 0.14)"
            stroke="var(--ui-fg)"
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
          />
        </g>

        {/* Draggable dashed sidebearing lines (x = 0 and x = advanceWidth) */}
        {(['left', 'right'] as const).map((side) => {
          const x = side === 'left' ? 0 : adv;
          return (
            <g key={side}>
              <line
                x1={x}
                x2={x}
                y1={guideTop}
                y2={guideBottom}
                stroke="var(--ui-fg-secondary)"
                strokeWidth={1.25}
                strokeDasharray="6 6"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={x}
                x2={x}
                y1={guideTop}
                y2={guideBottom}
                stroke="transparent"
                strokeWidth={16}
                vectorEffect="non-scaling-stroke"
                className="cursor-ew-resize"
                data-bearing={side}
                onPointerDown={(ev) => {
                  ev.stopPropagation();
                  (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
                  const pt = clientToFont(ev.clientX, ev.clientY);
                  dragRef.current = { kind: 'bearing', side, startFontX: pt.x };
                }}
              />
            </g>
          );
        })}

        {/* Bezier control handles & on-curve anchor nodes */}
        {!readOnlyComposite && (
          <g transform="scale(1,-1)">
            {/* Control handle tangent lines + circles */}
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
                          onSelectNode(idx > 0 ? idx - 1 : idx);
                          dragRef.current = { kind: 'handle', index: idx, handle: 'cp1' };
                          movedRef.current = false;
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
                          onSelectNode(idx);
                          dragRef.current = { kind: 'handle', index: idx, handle: 'cp2' };
                          movedRef.current = false;
                        }}
                      />
                    </>
                  )}
                </g>
              );
            })}

            {/* On-curve anchor squares */}
            {commands.map((cmd, idx) => {
              if (cmd.type === 'Z' || cmd.x === undefined || cmd.y === undefined) return null;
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
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    if (tool === 'delete') {
                      onDeleteNode(idx);
                      return;
                    }
                    if (tool === 'toggle') {
                      onToggleNode(idx);
                      return;
                    }
                    onSelectNode(idx);
                    if (tool === 'move') {
                      dragRef.current = { kind: 'anchor', index: idx };
                      movedRef.current = false;
                    }
                  }}
                />
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}
