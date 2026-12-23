/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  contoursToSvgPath,
  getKerningValue,
  resolveGlyphContours,
  type FontProject,
} from '@oim-media/font-studio';
import { serializeCommandsToPath, type EditablePathCommand } from '@oim-media/svg-studio';
import { getNeighborGlyphs, type GlyphTool } from '../glyph-editor-model';
import type { StudioStrings } from '../i18n';
import { useGlyphCanvasDrag } from '../useGlyphCanvasDrag';
import { GlyphEditorNodes } from './GlyphEditorNodes';

export interface GlyphEditorCanvasProps {
  project: FontProject;
  glyphName: string;
  commands: EditablePathCommand[];
  selectedIndex: number | null;
  tool: GlyphTool;
  zoomPercent: number;
  readOnlyComposite: boolean;
  strings: StudioStrings;
  onZoomChange: (nextZoom: number) => void;
  onSelectNode: (index: number | null) => void;
  onMoveAnchorLive: (index: number, x: number, y: number) => void;
  onMoveHandleLive: (index: number, handle: 'cp1' | 'cp2', x: number, y: number) => void;
  onCommitOutlineDrag: () => void;
  onInsertAtPoint: (fontX: number, fontY: number) => void;
  onToggleNode: (index: number) => void;
  onDeleteNode: (index: number) => void;
  onSidebearingDragCommit: (side: 'left' | 'right', deltaX: number) => void;
}

export function GlyphEditorCanvas({
  project,
  glyphName,
  commands,
  selectedIndex,
  tool,
  zoomPercent,
  readOnlyComposite,
  strings,
  onZoomChange,
  onSelectNode,
  onMoveAnchorLive,
  onMoveHandleLive,
  onCommitOutlineDrag,
  onInsertAtPoint,
  onToggleNode,
  onDeleteNode,
  onSidebearingDragCommit,
}: GlyphEditorCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [viewportSize, setViewportSize] = useState({ width: 1136, height: 720 });
  const panRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setViewportSize({ width: r.width, height: r.height });
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  const scale = zoomPercent / 100;
  const vbWidth = Math.round(1760 / scale);
  const vbHeight = Math.round(1260 / scale);
  const centerX = adv / 2;
  const centerY = (capHeight + descender) / 2;

  const getScaleAndOffsets = useCallback(() => {
    const rect = svgRef.current?.getBoundingClientRect();
    const w = rect && rect.width > 0 ? rect.width : viewportSize.width;
    const h = rect && rect.height > 0 ? rect.height : viewportSize.height;
    const left = rect ? rect.left : 0;
    const top = rect ? rect.top : 0;
    const s = Math.min(w / vbWidth, h / vbHeight);
    return {
      s,
      offsetX: left + (w - vbWidth * s) / 2,
      offsetY: top + (h - vbHeight * s) / 2,
      height: h,
    };
  }, [vbWidth, vbHeight, viewportSize.width, viewportSize.height]);

  const clientToFontFloat = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const { s, offsetX, offsetY } = getScaleAndOffsets();
      if (s <= 0) return { x: 0, y: 0 };
      const curVbMinX = Math.round(centerX + panRef.current.x - vbWidth / 2);
      const curVbMinY = Math.round(-centerY + panRef.current.y - vbHeight / 2);
      const svgX = curVbMinX + (clientX - offsetX) / s;
      const svgY = curVbMinY + (clientY - offsetY) / s;
      return { x: svgX, y: -svgY };
    },
    [getScaleAndOffsets, centerX, centerY, vbWidth, vbHeight]
  );

  const {
    pan,
    isPanning,
    bearingPreview,
    startDrag,
    finishDrag,
    handleSvgPointerDown,
    handleSvgPointerMove,
  } = useGlyphCanvasDrag({
    svgRef,
    glyphName,
    tool,
    zoomPercent,
    readOnlyComposite,
    getScaleAndOffsets,
    clientToFontFloat,
    onZoomChange,
    onMoveAnchorLive,
    onMoveHandleLive,
    onCommitOutlineDrag,
    onSidebearingDragCommit,
  });
  panRef.current = pan;

  const vbMinX = Math.round(centerX + pan.x - vbWidth / 2);
  const vbMinY = Math.round(-centerY + pan.y - vbHeight / 2);

  const handleCanvasClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (readOnlyComposite || tool !== 'add') return;
    const pt = clientToFontFloat(ev.clientX, ev.clientY);
    onInsertAtPoint(Math.round(pt.x), Math.round(pt.y));
  };

  const leftDelta = bearingPreview?.side === 'left' ? bearingPreview.deltaX : 0;
  const rightDelta = bearingPreview?.side === 'right' ? bearingPreview.deltaX : 0;
  const nodeSize = Math.round(13 / scale);
  const handleRadius = Math.round(6.5 / scale);
  const guideTop = -ascender - 260;
  const guideBottom = -descender + 260;
  const lineMinX = vbMinX - vbWidth * 2;
  const lineMaxX = vbMinX + vbWidth * 3;

  const metricGuides = [
    { y: capHeight, label: strings.editor.metricCap },
    { y: xHeight, label: strings.editor.metricXHeight },
    { y: 0, label: strings.editor.metricBaseline },
    { y: descender, label: strings.editor.metricDescender },
  ];

  const viewS = Math.min(viewportSize.width / vbWidth, viewportSize.height / vbHeight);
  const viewOffsetY = (viewportSize.height - vbHeight * viewS) / 2;

  return (
    <div ref={wrapRef} className="relative flex-1 overflow-hidden bg-[var(--ui-bg)] select-none">
      <svg
        ref={svgRef}
        viewBox={`${vbMinX} ${vbMinY} ${vbWidth} ${vbHeight}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClick={handleCanvasClick}
        className={`h-full w-full ${
          tool === 'add' && !readOnlyComposite
            ? 'cursor-crosshair'
            : isPanning
              ? 'cursor-grabbing'
              : 'cursor-default'
        }`}
      >
        {/* Edge-to-edge horizontal metric guides */}
        {metricGuides.map((m) => (
          <line
            key={m.label}
            x1={lineMinX}
            x2={lineMaxX}
            y1={-m.y}
            y2={-m.y}
            stroke="var(--ui-border-strong)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {/* Flanking gray neighbor glyphs & active glyph inside Y-up transform */}
        <g transform="scale(1,-1)">
          <g transform={`translate(${leftX + leftDelta}, 0)`}>
            <path d={leftPath} fill="var(--ui-neighbor-fill)" />
          </g>
          <g transform={`translate(${rightX + rightDelta}, 0)`}>
            <path d={rightPath} fill="var(--ui-neighbor-fill)" />
          </g>
          <path
            d={activePathD}
            fill="var(--ui-glyph-fill)"
            stroke="var(--ui-fg)"
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
          />
        </g>

        {/* Draggable dashed sidebearing lines */}
        {(['left', 'right'] as const).map((side) => {
          const x = side === 'left' ? leftDelta : adv + rightDelta;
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
                  const pt = clientToFontFloat(ev.clientX, ev.clientY);
                  startDrag({
                    kind: 'bearing',
                    side,
                    pointerId: ev.pointerId,
                    startClientX: ev.clientX,
                    startClientY: ev.clientY,
                    startFontX: pt.x,
                    deltaX: 0,
                    activated: false,
                  });
                }}
              />
            </g>
          );
        })}

        {/* Bezier control handles & on-curve anchor nodes */}
        {!readOnlyComposite && (
          <GlyphEditorNodes
            commands={commands}
            selectedIndex={selectedIndex}
            tool={tool}
            nodeSize={nodeSize}
            handleRadius={handleRadius}
            nodeLabel={strings.editor.pointTitle}
            onActivateNode={(idx) => {
              if (tool === 'delete') onDeleteNode(idx);
              else if (tool === 'toggle') onToggleNode(idx);
              else onSelectNode(idx);
            }}
            onStartHandleDrag={(ev, cmdIndex, handle, anchorToSelect, originX, originY) => {
              onSelectNode(anchorToSelect);
              const pt = clientToFontFloat(ev.clientX, ev.clientY);
              startDrag({
                kind: 'handle',
                index: cmdIndex,
                handle,
                pointerId: ev.pointerId,
                startClientX: ev.clientX,
                startClientY: ev.clientY,
                startFontX: pt.x,
                startFontY: pt.y,
                originX,
                originY,
                activated: false,
              });
            }}
            onAnchorPointerDown={(ev, idx, originX, originY) => {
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
                const pt = clientToFontFloat(ev.clientX, ev.clientY);
                startDrag({
                  kind: 'anchor',
                  index: idx,
                  pointerId: ev.pointerId,
                  startClientX: ev.clientX,
                  startClientY: ev.clientY,
                  startFontX: pt.x,
                  startFontY: pt.y,
                  originX,
                  originY,
                  activated: false,
                });
              }
            }}
          />
        )}
      </svg>

      {/* Fixed 12 px screen-space metric labels along the left edge */}
      {metricGuides.map((m) => {
        const topPx = viewOffsetY + (-m.y - vbMinY) * viewS - 16;
        if (topPx < 2 || topPx > viewportSize.height - 16) return null;
        return (
          <span
            key={m.label}
            style={{ top: `${Math.round(topPx)}px` }}
            className="pointer-events-none absolute left-3 text-[12px] leading-none text-[var(--ui-fg-muted)]"
          >
            {m.label}
          </span>
        );
      })}
    </div>
  );
}
