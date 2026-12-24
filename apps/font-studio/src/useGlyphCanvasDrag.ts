/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  snapPointToGrid,
  type FontMetrics,
  type GridConfig,
  type Point,
  type SnapGuideLine,
} from '@oim-media/font-studio';
import { getSegmentStartPoint, type EditablePathCommand } from '@oim-media/svg-studio';
import { collectReferenceAnchorPoints, type GlyphTool } from './glyph-editor-model';

const DRAG_THRESHOLD_PX = 3;

export interface DragHudInfo {
  x: number;
  y: number;
  dx: number;
  dy: number;
  snapLabel: string | null;
}

export type CanvasDragMode =
  | {
      kind: 'anchor';
      index: number;
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startFontX: number;
      startFontY: number;
      originX: number;
      originY: number;
      refPoints: Point[];
      activated: boolean;
    }
  | {
      kind: 'handle';
      index: number;
      handle: 'cp1' | 'cp2';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startFontX: number;
      startFontY: number;
      originX: number;
      originY: number;
      parentAnchor: Point;
      activated: boolean;
    }
  | {
      kind: 'bearing';
      side: 'left' | 'right';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startFontX: number;
      deltaX: number;
      activated: boolean;
    }
  | {
      kind: 'pan';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      originPanX: number;
      originPanY: number;
      activated: boolean;
    };

export interface GlyphCanvasDragDeps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  glyphName: string;
  tool: GlyphTool;
  zoomPercent: number;
  readOnlyComposite: boolean;
  snapEnabled: boolean;
  grid: GridConfig;
  metrics: FontMetrics;
  overshoot: number;
  advanceWidth: number;
  commands: EditablePathCommand[];
  resetViewSignal?: number;
  getScaleAndOffsets: () => { s: number; offsetX: number; offsetY: number; height: number };
  clientToFontFloat: (clientX: number, clientY: number) => { x: number; y: number };
  onZoomChange: (nextZoom: number) => void;
  onMoveAnchorLive: (index: number, x: number, y: number) => void;
  onMoveHandleLive: (index: number, handle: 'cp1' | 'cp2', x: number, y: number) => void;
  onCommitOutlineDrag: () => void;
  onSidebearingDragCommit: (side: 'left' | 'right', deltaX: number) => void;
}

/**
 * Manages pointer drags (anchors, Bezier handles, sidebearings, background pan) with a 3 px
 * threshold, grab-offset preservation, precision typographic snapping (metrics, overshoot,
 * other points, rectilinear/dots/isometric/italic grids), Shift axis locking, Alt bypass,
 * pointer capture, global pointer-up release, and wheel pan / Ctrl+wheel zoom.
 */
export function useGlyphCanvasDrag({
  svgRef,
  glyphName,
  tool,
  zoomPercent,
  readOnlyComposite,
  snapEnabled,
  grid,
  metrics,
  overshoot,
  advanceWidth,
  commands,
  resetViewSignal = 0,
  getScaleAndOffsets,
  clientToFontFloat,
  onZoomChange,
  onMoveAnchorLive,
  onMoveHandleLive,
  onCommitOutlineDrag,
  onSidebearingDragCommit,
}: GlyphCanvasDragDeps) {
  const dragRef = useRef<CanvasDragMode | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [bearingPreview, setBearingPreview] = useState<{
    side: 'left' | 'right';
    deltaX: number;
  } | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuideLine[]>([]);
  const [dragHud, setDragHud] = useState<DragHudInfo | null>(null);

  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setBearingPreview(null);
    setSnapGuides([]);
    setDragHud(null);
  }, [glyphName, resetViewSignal]);

  const finishDrag = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setSnapGuides([]);
    setDragHud(null);
    try {
      svgRef.current?.releasePointerCapture?.(drag.pointerId);
    } catch {
      // Ignore if pointer capture was not active
    }
    if (drag.kind === 'pan') {
      setIsPanning(false);
    } else if (drag.kind === 'bearing') {
      setBearingPreview(null);
      if (drag.activated && drag.deltaX !== 0) {
        onSidebearingDragCommit(drag.side, drag.deltaX);
      }
    } else if (drag.activated) {
      onCommitOutlineDrag();
    }
  }, [svgRef, onCommitOutlineDrag, onSidebearingDragCommit]);

  useEffect(() => {
    const onGlobalUp = () => {
      if (dragRef.current) finishDrag();
    };
    window.addEventListener('pointerup', onGlobalUp);
    window.addEventListener('pointercancel', onGlobalUp);
    return () => {
      window.removeEventListener('pointerup', onGlobalUp);
      window.removeEventListener('pointercancel', onGlobalUp);
    };
  }, [finishDrag]);

  const zoomRef = useRef(zoomPercent);
  zoomRef.current = zoomPercent;
  const sRef = useRef(1);
  sRef.current = getScaleAndOffsets().s;
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      if (ev.ctrlKey || ev.metaKey) {
        const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
        const next = Math.min(300, Math.max(50, Math.round((zoomRef.current * factor) / 5) * 5));
        if (next !== zoomRef.current) onZoomChange(next);
        return;
      }
      const s = sRef.current || 1;
      setPan((p) => ({ x: p.x + ev.deltaX / s, y: p.y + ev.deltaY / s }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [svgRef, onZoomChange]);

  const startDrag = useCallback(
    (mode: CanvasDragMode) => {
      svgRef.current?.setPointerCapture?.(mode.pointerId);
      dragRef.current = mode;
    },
    [svgRef]
  );

  const startAnchorDrag = useCallback(
    (ev: React.PointerEvent<SVGRectElement>, index: number, originX: number, originY: number) => {
      const pt = clientToFontFloat(ev.clientX, ev.clientY);
      startDrag({
        kind: 'anchor',
        index,
        pointerId: ev.pointerId,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        startFontX: pt.x,
        startFontY: pt.y,
        originX,
        originY,
        refPoints: collectReferenceAnchorPoints(commands, index),
        activated: false,
      });
    },
    [clientToFontFloat, startDrag, commands]
  );

  const startHandleDrag = useCallback(
    (
      ev: React.PointerEvent<SVGCircleElement>,
      index: number,
      handle: 'cp1' | 'cp2',
      originX: number,
      originY: number
    ) => {
      const pt = clientToFontFloat(ev.clientX, ev.clientY);
      const cmd = commands[index];
      const parentAnchor =
        handle === 'cp1'
          ? getSegmentStartPoint(commands, index)
          : { x: cmd?.x ?? originX, y: cmd?.y ?? originY };
      startDrag({
        kind: 'handle',
        index,
        handle,
        pointerId: ev.pointerId,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        startFontX: pt.x,
        startFontY: pt.y,
        originX,
        originY,
        parentAnchor,
        activated: false,
      });
    },
    [clientToFontFloat, startDrag, commands]
  );

  const handleSvgPointerDown = useCallback(
    (ev: React.PointerEvent<SVGSVGElement>) => {
      if (ev.button !== 0 && ev.button !== 1) return;
      if (tool === 'add' && !readOnlyComposite && ev.button === 0) return;
      startDrag({
        kind: 'pan',
        pointerId: ev.pointerId,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        originPanX: pan.x,
        originPanY: pan.y,
        activated: false,
      });
    },
    [tool, readOnlyComposite, startDrag, pan.x, pan.y]
  );

  const handleSvgPointerMove = useCallback(
    (ev: React.PointerEvent<SVGSVGElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      if ((ev.buttons & 1) === 0 && (ev.buttons & 4) === 0) {
        finishDrag();
        return;
      }
      if (!drag.activated) {
        const dist = Math.hypot(ev.clientX - drag.startClientX, ev.clientY - drag.startClientY);
        if (dist < DRAG_THRESHOLD_PX) return;
        drag.activated = true;
        if (drag.kind === 'pan') setIsPanning(true);
      }
      const s = getScaleAndOffsets().s || 1;
      if (drag.kind === 'pan') {
        setPan({
          x: drag.originPanX - (ev.clientX - drag.startClientX) / s,
          y: drag.originPanY - (ev.clientY - drag.startClientY) / s,
        });
        return;
      }
      const cur = clientToFontFloat(ev.clientX, ev.clientY);
      if (drag.kind === 'bearing') {
        let deltaX = Math.round(cur.x - drag.startFontX);
        if (snapEnabled && !ev.altKey && grid.kind !== 'none') {
          const step = Math.max(1, grid.step);
          deltaX = Math.round(deltaX / step) * step;
        }
        drag.deltaX = deltaX;
        setBearingPreview({ side: drag.side, deltaX });
        return;
      }

      const rawX = drag.originX + (cur.x - drag.startFontX);
      const rawY = drag.originY + (cur.y - drag.startFontY);
      const allowSnap = snapEnabled && !ev.altKey;
      // Zoom-aware snap tolerance (~7 screen pixels, clamped 4..10 font units)
      const tol = Math.max(4, Math.min(10, Math.round(7 / s)));

      if (drag.kind === 'anchor') {
        const res = snapPointToGrid(
          { x: rawX, y: rawY },
          {
            enabled: allowSnap,
            tolerance: tol,
            grid,
            metrics,
            overshoot,
            advanceWidth,
            referencePoints: drag.refPoints,
            constrainAxis: ev.shiftKey,
            constrainOrigin: { x: drag.originX, y: drag.originY },
          }
        );
        setSnapGuides(res.guides);
        setDragHud({
          x: res.x,
          y: res.y,
          dx: Math.round((res.x - drag.originX) * 10) / 10,
          dy: Math.round((res.y - drag.originY) * 10) / 10,
          snapLabel: res.snapLabel,
        });
        onMoveAnchorLive(drag.index, res.x, res.y);
      } else {
        const res = snapPointToGrid(
          { x: rawX, y: rawY },
          {
            enabled: allowSnap,
            tolerance: tol,
            grid,
            referencePoints: [drag.parentAnchor],
            constrainAxis: ev.shiftKey,
            constrainOrigin: drag.parentAnchor,
          }
        );
        setSnapGuides(res.guides);
        setDragHud({
          x: res.x,
          y: res.y,
          dx: Math.round((res.x - drag.originX) * 10) / 10,
          dy: Math.round((res.y - drag.originY) * 10) / 10,
          snapLabel: res.snapLabel,
        });
        onMoveHandleLive(drag.index, drag.handle, res.x, res.y);
      }
    },
    [
      finishDrag,
      getScaleAndOffsets,
      clientToFontFloat,
      snapEnabled,
      grid,
      metrics,
      overshoot,
      advanceWidth,
      onMoveAnchorLive,
      onMoveHandleLive,
    ]
  );

  return {
    pan,
    isPanning,
    bearingPreview,
    snapGuides,
    dragHud,
    startDrag,
    startAnchorDrag,
    startHandleDrag,
    finishDrag,
    handleSvgPointerDown,
    handleSvgPointerMove,
  };
}
