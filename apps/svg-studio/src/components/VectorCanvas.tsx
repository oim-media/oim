/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MousePointer2,
  Spline,
  PenTool,
  Square,
  Circle as CircleIcon,
  Minus,
  Hexagon,
  Type,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Grid,
  Ruler,
  ScanLine,
  Play,
  Pause,
  RotateCcw,
  AlertTriangle,
  Magnet,
  Trash2,
  CornerDownRight,
  CircleDot,
  Lock,
  Sparkles,
  ChevronDown,
  Crosshair,
} from 'lucide-react';
import type { CanvasBackdrop, EditorTool, LangCode } from '../types/oim';
import type { ResizeCanvasOptions } from '../engine/canvasPresets';
import { CanvasSizePopover } from './CanvasSizePopover';
import { UI_COPY, type UiLocale } from '../engine/uiLocale';
import {
  computeLayerBBox,
  computeRawLayerBBox,
  createLayerId,
  extractDefsPathMap,
  findLayerById,
  flattenAllLayers,
  getLayerLocalPivot,
  layerLocalToWorldPoint,
  worldToLayerLocalPoint,
  type SvgDocument,
  type SvgLayerNode,
} from '../engine/svgDocumentModel';
import {
  convertSegmentType,
  deletePathNode,
  findNearestSegment,
  getSegmentStartPoint,
  insertNodeOnSegment,
  moveCommandAnchor,
  moveControlHandle,
  parsePathToCommands,
  roundCoord,
  serializeCommandsToPath,
  setNodeHandleMode,
  toggleNodeHandleMode,
  toggleSubpathClosed,
  type EditablePathCommand,
  type PathNodeHandleMode,
} from '../engine/pathEditor';

interface VectorCanvasProps {
  doc: SvgDocument;
  svgXml: string;
  activeTool: EditorTool;
  onToolChange: (tool: EditorTool) => void;
  selectedLayerIds: string[];
  onSelectLayers: (ids: string[]) => void;
  selectedNodeIndex: number | null;
  onSelectNodeIndex: (idx: number | null) => void;
  onUpdateLayer: (id: string, patch: Partial<SvgLayerNode>, commitHistory?: boolean) => void;
  onUpdatePathCommands: (id: string, commands: EditablePathCommand[], commitHistory?: boolean) => void;
  onAddLayer: (layer: SvgLayerNode) => void;
  onConvertSelectedToPath: () => void;
  onExpandLetteringToGlyphs: () => void;
  onFocusCreateLettering: () => void;
  backdrop: CanvasBackdrop;
  onBackdropChange: (b: CanvasBackdrop) => void;
  showRulers: boolean;
  onToggleRulers: () => void;
  showSafeGuides: boolean;
  onToggleSafeGuides: () => void;
  wireframe: boolean;
  onToggleWireframe: () => void;
  snapToGrid: boolean;
  onToggleSnapToGrid: () => void;
  gridStep?: number;
  onNormalizeViewBox?: () => void;
  canvasSizePopoverOpen: boolean;
  onToggleCanvasSizePopover: () => void;
  onCloseCanvasSizePopover: () => void;
  onResizeCanvas: (options: ResizeCanvasOptions) => void;
  fitTrigger?: number;
  zoom100Trigger?: number;
  onContextMenuCanvas?: (info: { clientX: number; clientY: number; svgX: number; svgY: number }) => void;
  onContextMenuLayer?: (info: { clientX: number; clientY: number; layerId: string; svgX: number; svgY: number }) => void;
  onContextMenuNode?: (info: {
    clientX: number;
    clientY: number;
    layerId: string;
    nodeIndex: number;
    segmentIndex?: number;
    segmentT?: number;
    svgX: number;
    svgY: number;
  }) => void;
  trimStart: number;
  trimEnd: number;
  trimDuration: number;
  onTrimChange: (next: { trimStart?: number; trimEnd?: number; trimDuration?: number }) => void;
  totalPathLength: number;
  pathSegmentCount: number;
  edgeWarnings: string[];
  availableLangs: LangCode[];
  activePreviewLang: LangCode;
  onSelectPreviewLang: (lang: LangCode) => void;
  uiLocale?: UiLocale;
}

const TOOL_BUTTONS: { id: EditorTool; label: string; keyHint: string; icon: typeof MousePointer2 }[] = [
  { id: 'select', label: 'Selección (V)', keyHint: 'V', icon: MousePointer2 },
  { id: 'node', label: 'Edición de Nodos (A)', keyHint: 'A', icon: Spline },
  { id: 'pen', label: 'Pluma / Trazo (P)', keyHint: 'P', icon: PenTool },
  { id: 'rect', label: 'Rectángulo (R)', keyHint: 'R', icon: Square },
  { id: 'ellipse', label: 'Elipse (O)', keyHint: 'O', icon: CircleIcon },
  { id: 'line', label: 'Línea (L)', keyHint: 'L', icon: Minus },
  { id: 'polygon', label: 'Polígono / Estrella', keyHint: 'G', icon: Hexagon },
  { id: 'text', label: 'Texto Vectorial (T)', keyHint: 'T', icon: Type },
];

type DragSession =
  | { kind: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
  | { kind: 'marquee'; startX: number; startY: number; curX: number; curY: number }
  | { kind: 'move-layer'; layerId: string; startX: number; startY: number; origTx: number; origTy: number }
  | {
      kind: 'scale-layer';
      layerId: string;
      layerKind: SvgLayerNode['kind'];
      handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
      startX: number;
      startY: number;
      origTx: number;
      origTy: number;
      origScaleX: number;
      origScaleY: number;
      origRotation: number;
      origWidth: number;
      origHeight: number;
      origRawMinX: number;
      origRawMinY: number;
      origRawMaxX: number;
      origRawMaxY: number;
      pivX: number;
      pivY: number;
    }
  | { kind: 'rotate-layer'; layerId: string; pivotX: number; pivotY: number; startAngle: number; origRot: number }
  | { kind: 'move-pivot'; layerId: string; origTx: number; origTy: number }
  | { kind: 'drag-node'; layerId: string; nodeIdx: number; cmds: EditablePathCommand[] }
  | { kind: 'drag-handle'; layerId: string; cmdIdx: number; handle: 'cp1' | 'cp2'; cmds: EditablePathCommand[] }
  | { kind: 'draw-shape'; tool: 'rect' | 'ellipse' | 'line' | 'polygon'; startX: number; startY: number; curX: number; curY: number }
  | {
      kind: 'resize-canvas';
      startClientX: number;
      startClientY: number;
      origWidth: number;
      origHeight: number;
      curWidth: number;
      curHeight: number;
      pxPerUnitX: number;
      pxPerUnitY: number;
    };

export function VectorCanvas({
  doc,
  svgXml,
  activeTool,
  onToolChange,
  selectedLayerIds,
  onSelectLayers,
  selectedNodeIndex,
  onSelectNodeIndex,
  onUpdateLayer,
  onUpdatePathCommands,
  onAddLayer,
  onConvertSelectedToPath,
  onExpandLetteringToGlyphs,
  onFocusCreateLettering,
  backdrop,
  onBackdropChange,
  showRulers,
  onToggleRulers,
  showSafeGuides,
  onToggleSafeGuides,
  wireframe,
  onToggleWireframe,
  snapToGrid,
  onToggleSnapToGrid,
  gridStep = 4,
  canvasSizePopoverOpen,
  onToggleCanvasSizePopover,
  onCloseCanvasSizePopover,
  onResizeCanvas,
  fitTrigger = 0,
  zoom100Trigger = 0,
  onContextMenuCanvas,
  onContextMenuLayer,
  onContextMenuNode,
  trimStart,
  trimEnd,
  trimDuration,
  onTrimChange,
  totalPathLength,
  pathSegmentCount,
  edgeWarnings,
  availableLangs,
  activePreviewLang,
  onSelectPreviewLang,
  uiLocale = 'es',
}: VectorCanvasProps) {
  const t = UI_COPY[uiLocale];
  const backdropOptions: { id: CanvasBackdrop; label: string }[] = useMemo(
    () => [
      { id: 'checkerboard', label: t.backdropChecker },
      { id: 'dark', label: t.backdropDark },
      { id: 'light', label: t.backdropLight },
      { id: 'oim_light', label: t.backdropLightPalette },
      { id: 'oim_dark', label: t.backdropDarkPalette },
      { id: 'oim_high_contrast', label: t.backdropHighContrast },
    ],
    [t]
  );
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [altPressed, setAltPressed] = useState(false);
  const [pivotEditMode, setPivotEditMode] = useState(false);
  const [dragSession, setDragSession] = useState<DragSession | null>(null);

  // Pen tool live drawing buffer
  const [penCommands, setPenCommands] = useState<EditablePathCommand[]>([]);
  const [penDraggingHandle, setPenDraggingHandle] = useState(false);
  const [penCursor, setPenCursor] = useState<{ x: number; y: number } | null>(null);

  // Path Trim animation player
  const [isPlayingTrim, setIsPlayingTrim] = useState(false);
  const [trimPlayProgress, setTrimPlayProgress] = useState<number | null>(null);

  const svgHostRef = useRef<HTMLDivElement | null>(null);
  const overlaySvgRef = useRef<SVGSVGElement | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingDragActionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
      }
    };
  }, []);

  // Auto-fit zoom/pan when triggered by New Document, Canvas Resize, or Shift+1
  useEffect(() => {
    if (fitTrigger <= 0) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [fitTrigger]);

  // Reset to 100% zoom when triggered by Shift+0 or context menu
  useEffect(() => {
    if (zoom100Trigger <= 0) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [zoom100Trigger]);

  const vb = doc.global.viewBox;
  const defsPathMap = useMemo(() => extractDefsPathMap(doc.defsXml), [doc.defsXml]);

  const primarySelectedId = selectedLayerIds[0] ?? null;
  const selectedLayer = useMemo(
    () => (primarySelectedId ? findLayerById(doc.layers, primarySelectedId) : null),
    [doc.layers, primarySelectedId]
  );

  const selectedLayerRawBBox = useMemo(() => {
    if (!selectedLayer) return null;
    return computeRawLayerBBox(selectedLayer, defsPathMap);
  }, [selectedLayer, defsPathMap]);

  const selectedLayerBBox = useMemo(() => {
    if (!selectedLayer) return null;
    return computeLayerBBox(selectedLayer, defsPathMap);
  }, [selectedLayer, defsPathMap]);

  const selectedLayerLocalPivot = useMemo(() => {
    if (!selectedLayer) return { x: 0, y: 0 };
    return getLayerLocalPivot(selectedLayer, defsPathMap, selectedLayerRawBBox ?? undefined);
  }, [selectedLayer, defsPathMap, selectedLayerRawBBox]);

  const selectedLayerWorldPivot = useMemo(() => {
    if (!selectedLayer) return { x: 0, y: 0 };
    return {
      x: selectedLayerLocalPivot.x + (selectedLayer.tx || 0),
      y: selectedLayerLocalPivot.y + (selectedLayer.ty || 0),
    };
  }, [selectedLayer, selectedLayerLocalPivot]);

  const selectedPathCommands = useMemo(() => {
    if (!selectedLayer || selectedLayer.kind !== 'path' || !selectedLayer.d) return [];
    return parsePathToCommands(selectedLayer.d);
  }, [selectedLayer]);

  const hasExpandableLettering = useMemo(() => {
    const flat = flattenAllLayers(doc.layers);
    return flat.some((l) => l.kind === 'use' || l.id.includes('glyph-path'));
  }, [doc.layers]);

  // Global keyboard shortcuts (Space pan, Pen Enter/Esc, Node Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Alt') {
        setAltPressed(true);
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      if (e.key === 'Enter' && activeTool === 'pen' && penCommands.length >= 2) {
        e.preventDefault();
        finalizePenPath(false);
        return;
      }
      if (e.key === 'Escape' && activeTool === 'pen' && penCommands.length > 0) {
        setPenCommands([]);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && activeTool === 'node' && selectedLayer?.kind === 'path' && selectedNodeIndex !== null) {
        e.preventDefault();
        const nextCmds = deletePathNode(selectedPathCommands, selectedNodeIndex);
        onUpdatePathCommands(selectedLayer.id, nextCmds, true);
        onSelectNodeIndex(Math.max(0, selectedNodeIndex - 1));
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
      if (e.key === 'Alt') setAltPressed(false);
    };
    const onWindowBlur = () => {
      setSpacePressed(false);
      setAltPressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool, penCommands, selectedLayer, selectedNodeIndex, selectedPathCommands]);

  // Safely parse & mount sanitized SVG into DOM ref (zero dangerouslySetInnerHTML)
  useEffect(() => {
    const container = svgHostRef.current;
    if (!container) return;
    container.replaceChildren();
    if (!svgXml.trim()) return;

    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(svgXml, 'image/svg+xml');
    const root = parsedDoc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') return;

    const imported = document.importNode(root, true) as unknown as SVGSVGElement;
    imported.style.width = '100%';
    imported.style.height = '100%';
    imported.style.display = 'block';
    imported.style.overflow = doc.global.overflow || 'visible';
    if (backdrop === 'oim_high_contrast') {
      imported.style.filter = 'contrast(1.35) saturate(1.15)';
    }
    container.appendChild(imported);
  }, [svgXml, backdrop, doc.global.overflow]);

  // Apply Path Trim dasharray/dashoffset
  useEffect(() => {
    const container = svgHostRef.current;
    if (!container) return;
    const svgEl = container.querySelector('svg');
    if (!svgEl) return;

    const effectiveEnd = trimPlayProgress !== null ? trimPlayProgress : trimEnd;
    const isTrimActive = trimStart > 0 || effectiveEnd < 100 || isPlayingTrim;

    const shapes = svgEl.querySelectorAll('path, circle, ellipse, rect, polygon, polyline, line, use');
    shapes.forEach((el) => {
      if (el.closest('defs, pattern, clipPath, mask')) return;
      if (el.closest('[data-oim-extrusion="true"], [data-role="extrusion"]')) return;
      if (el.getAttribute('data-oim-texture-overlay') === 'true') return;

      const targetStyled = el as unknown as SVGElement;
      let geom: SVGGeometryElement | null = null;
      if (el.tagName.toLowerCase() === 'use') {
        const refId = (el.getAttribute('href') || el.getAttribute('xlink:href') || '').replace(/^#/, '');
        const refEl = refId ? svgEl.getElementById(refId) : null;
        if (refEl && typeof (refEl as unknown as SVGGeometryElement).getTotalLength === 'function') {
          geom = refEl as unknown as SVGGeometryElement;
        }
      } else if (typeof (el as unknown as SVGGeometryElement).getTotalLength === 'function') {
        geom = el as unknown as SVGGeometryElement;
      }
      if (!geom) return;

      try {
        const len = geom.getTotalLength();
        if (!Number.isFinite(len) || len <= 0) return;
        if (!isTrimActive) {
          targetStyled.style.strokeDasharray = '';
          targetStyled.style.strokeDashoffset = '';
          return;
        }
        const startFrac = Math.max(0, Math.min(1, trimStart / 100));
        const endFrac = Math.max(startFrac, Math.min(1, effectiveEnd / 100));
        const visibleLen = Math.max(0.001, (endFrac - startFrac) * len);
        const gapLen = Math.max(0.001, len - visibleLen + 4);
        targetStyled.style.strokeDasharray = `${visibleLen} ${gapLen}`;
        targetStyled.style.strokeDashoffset = `${-startFrac * len}`;
      } catch {
        // Ignore unmeasurable
      }
    });
  }, [svgXml, trimStart, trimEnd, trimPlayProgress, isPlayingTrim]);

  // Animate Path Trim draw loop
  useEffect(() => {
    if (!isPlayingTrim) {
      setTrimPlayProgress((prev) => (prev === null ? prev : null));
      return;
    }
    let rafId = 0;
    const startTime = performance.now();
    const durationMs = Math.max(200, trimDuration * 1000);
    const tick = (now: number) => {
      const elapsed = (now - startTime) % (durationMs + 450);
      const frac = Math.min(1, elapsed / durationMs);
      const nextProgress = Math.round((trimStart + (trimEnd - trimStart) * frac) * 2) / 2;
      setTrimPlayProgress((prev) => (prev === nextProgress ? prev : nextProgress));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlayingTrim, trimStart, trimEnd, trimDuration]);

  const frameDimensions = useMemo(() => {
    if (!vb || vb.width <= 0 || vb.height <= 0) return { w: 580, h: 280 };
    const maxW = 660;
    const maxH = 400;
    const ratio = vb.width / vb.height;
    if (ratio >= maxW / maxH) {
      return { w: maxW, h: Math.max(130, Math.round(maxW / ratio)) };
    }
    return { w: Math.max(150, Math.round(maxH * ratio)), h: maxH };
  }, [vb]);

  // Screen-constant overlay sizing: handles always render at crisp ~7-8 CSS px on ANY canvas size (24px..1920px) & ANY zoom
  const pxPerSvgUnit = useMemo(() => {
    const scaleX = (frameDimensions.w * zoom) / Math.max(0.1, vb.width);
    const scaleY = (frameDimensions.h * zoom) / Math.max(0.1, vb.height);
    return Math.min(scaleX, scaleY);
  }, [frameDimensions.w, frameDimensions.h, zoom, vb.width, vb.height]);

  const handleUnit = useMemo(() => 6 / Math.max(0.05, pxPerSvgUnit), [pxPerSvgUnit]);

  const effectiveGridStep = Math.max(1, gridStep);
  const snap = (v: number) =>
    snapToGrid ? Math.round(v / effectiveGridStep) * effectiveGridStep : roundCoord(v, 2);

  const clientToSvgPointRaw = (clientX: number, clientY: number) => {
    const svg = overlaySvgRef.current;
    if (!svg) {
      return { x: roundCoord(vb.minX + vb.width / 2, 2), y: roundCoord(vb.minY + vb.height / 2, 2) };
    }
    const ctm = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
    if (ctm && typeof DOMPoint !== 'undefined') {
      try {
        const inv = ctm.inverse();
        const pt = new DOMPoint(clientX, clientY).matrixTransform(inv);
        if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
          return { x: roundCoord(pt.x, 2), y: roundCoord(pt.y, 2) };
        }
      } catch {
        // Fallback to rect math below
      }
    }
    const rect = svg.getBoundingClientRect();
    const rx = (clientX - rect.left) / Math.max(1, rect.width);
    const ry = (clientY - rect.top) / Math.max(1, rect.height);
    return {
      x: roundCoord(vb.minX + rx * vb.width, 2),
      y: roundCoord(vb.minY + ry * vb.height, 2),
    };
  };

  const clientToSvgPoint = (clientX: number, clientY: number) => {
    const raw = clientToSvgPointRaw(clientX, clientY);
    return {
      x: snap(raw.x),
      y: snap(raw.y),
    };
  };

  const finalizePenPath = (closed: boolean) => {
    if (penCommands.length < 2) {
      setPenCommands([]);
      return;
    }
    const finalCmds: EditablePathCommand[] = closed
      ? [...penCommands, { id: `z-${Date.now()}`, type: 'Z' }]
      : penCommands;
    const d = serializeCommandsToPath(finalCmds, 1);
    const id = createLayerId('path');
    onAddLayer({
      id,
      kind: 'path',
      name: `Trazo Pluma ${id.split('-').pop()}`,
      visible: true,
      locked: false,
      d,
      tx: 0,
      ty: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      fill: closed ? '#38BDF8' : 'none',
      fillOpacity: closed ? '0.22' : undefined,
      stroke: '#E8FF00',
      strokeWidth: '2.5',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    });
    setPenCommands([]);
    setPenDraggingHandle(false);
    onSelectLayers([id]);
    onToolChange('node');
  };

  // Hit-test topmost visible, unlocked leaf layer at SVG point (x, y)
  const hitTestLayerAt = (px: number, py: number): SvgLayerNode | null => {
    const flat = flattenAllLayers(doc.layers).filter(
      (l) => l.kind !== 'group' && l.visible && !l.locked && !l.isTextureOverlay && !l.isExtrusion
    );
    for (let i = flat.length - 1; i >= 0; i--) {
      const layer = flat[i];
      const b = computeLayerBBox(layer, defsPathMap);
      const sw = parseFloat(layer.strokeWidth || '0') || 0;
      const pad = Math.max(handleUnit * 0.8, sw * 0.6);
      if (px >= b.minX - pad && px <= b.maxX + pad && py >= b.minY - pad && py <= b.maxY + pad) {
        return layer;
      }
    }
    return null;
  };

  const handleStageMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (spacePressed || e.button === 1) {
      setDragSession({
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      });
    }
  };

  const handleOverlayMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (spacePressed || e.button === 1 || e.button === 2) return;
    e.stopPropagation();
    const rawPt = clientToSvgPointRaw(e.clientX, e.clientY);
    const pt = { x: snap(rawPt.x), y: snap(rawPt.y) };

    if (activeTool === 'text') {
      onFocusCreateLettering();
      return;
    }

    if (activeTool === 'pen') {
      if (penCommands.length >= 2) {
        const first = penCommands[0];
        if (Math.hypot(pt.x - (first.x ?? 0), pt.y - (first.y ?? 0)) <= handleUnit * 1.6) {
          finalizePenPath(true);
          return;
        }
      }
      const nextCmd: EditablePathCommand =
        penCommands.length === 0
          ? { id: `p-${Date.now()}`, type: 'M', x: pt.x, y: pt.y, handleMode: 'corner' }
          : { id: `p-${Date.now()}`, type: 'L', x: pt.x, y: pt.y, handleMode: 'corner' };
      setPenCommands((prev) => [...prev, nextCmd]);
      setPenDraggingHandle(true);
      return;
    }

    if (activeTool === 'rect' || activeTool === 'ellipse' || activeTool === 'line' || activeTool === 'polygon') {
      setDragSession({
        kind: 'draw-shape',
        tool: activeTool,
        startX: pt.x,
        startY: pt.y,
        curX: pt.x,
        curY: pt.y,
      });
      return;
    }

    if (activeTool === 'node') {
      // If a path is selected, check if click is on a segment to insert a new node (in layer-local coords!)
      if (selectedLayer?.kind === 'path' && selectedPathCommands.length >= 2) {
        const localPt = worldToLayerLocalPoint(rawPt, selectedLayer, selectedLayerLocalPivot);
        const segTolerance = handleUnit * 1.35 / Math.max(0.2, Math.min(Math.abs(selectedLayer.scaleX || 1), Math.abs(selectedLayer.scaleY || 1)));
        const hitSeg = findNearestSegment(selectedPathCommands, localPt.x, localPt.y, segTolerance);
        if (hitSeg) {
          const { commands, insertedIndex } = insertNodeOnSegment(
            selectedPathCommands,
            hitSeg.segmentIndex,
            hitSeg.t
          );
          onUpdatePathCommands(selectedLayer.id, commands, true);
          onSelectNodeIndex(insertedIndex);
          return;
        }
      }
      // Otherwise pick layer under pointer
      const hit = hitTestLayerAt(rawPt.x, rawPt.y);
      if (hit) {
        onSelectLayers([hit.id]);
        onSelectNodeIndex(0);
      } else {
        onSelectLayers([]);
        onSelectNodeIndex(null);
      }
      return;
    }

    // Selection tool (V)
    const hit = hitTestLayerAt(rawPt.x, rawPt.y);
    if (hit) {
      if (e.shiftKey) {
        const exists = selectedLayerIds.includes(hit.id);
        onSelectLayers(exists ? selectedLayerIds.filter((id) => id !== hit.id) : [...selectedLayerIds, hit.id]);
      } else {
        onSelectLayers([hit.id]);
        setDragSession({
          kind: 'move-layer',
          layerId: hit.id,
          startX: rawPt.x,
          startY: rawPt.y,
          origTx: hit.tx,
          origTy: hit.ty,
        });
      }
    } else {
      onSelectLayers([]);
      onSelectNodeIndex(null);
      setDragSession({
        kind: 'marquee',
        startX: rawPt.x,
        startY: rawPt.y,
        curX: rawPt.x,
        curY: rawPt.y,
      });
    }
  };

  const scheduleDragAction = (fn: () => void) => {
    pendingDragActionRef.current = fn;
    if (dragRafRef.current !== null) return;
    dragRafRef.current = requestAnimationFrame(() => {
      dragRafRef.current = null;
      const action = pendingDragActionRef.current;
      pendingDragActionRef.current = null;
      if (action) action();
    });
  };

  const processPointerMove = (clientX: number, clientY: number, shiftKey: boolean) => {
    if (activeTool !== 'pen' && !dragSession) return;
    const rawPt = clientToSvgPointRaw(clientX, clientY);
    const pt = { x: snap(rawPt.x), y: snap(rawPt.y) };

    if (activeTool === 'pen') {
      setPenCursor((prev) => (prev && prev.x === pt.x && prev.y === pt.y ? prev : pt));
      if (penDraggingHandle && penCommands.length >= 2) {
        setPenCommands((prev) => {
          const next = prev.slice();
          const idx = next.length - 1;
          const anchor = next[idx];
          const prevPt = getSegmentStartPoint(next, idx);
          const dx = pt.x - (anchor.x ?? 0);
          const dy = pt.y - (anchor.y ?? 0);
          if (Math.hypot(dx, dy) > handleUnit * 0.6) {
            next[idx] = {
              ...anchor,
              type: 'C',
              cp1x: prevPt.x + ((anchor.x ?? 0) - prevPt.x) * 0.35,
              cp1y: prevPt.y + ((anchor.y ?? 0) - prevPt.y) * 0.35,
              cp2x: (anchor.x ?? 0) - dx,
              cp2y: (anchor.y ?? 0) - dy,
              handleMode: 'smooth',
            };
          }
          return next;
        });
      }
      return;
    }

    if (!dragSession) return;

    if (dragSession.kind === 'pan') {
      const nextX = dragSession.startPanX + (clientX - dragSession.startClientX);
      const nextY = dragSession.startPanY + (clientY - dragSession.startClientY);
      setPan((prev) => (prev.x === nextX && prev.y === nextY ? prev : { x: nextX, y: nextY }));
      return;
    }

    if (dragSession.kind === 'resize-canvas') {
      const dxPx = clientX - dragSession.startClientX;
      const dyPx = clientY - dragSession.startClientY;
      let nextW = Math.max(8, Math.round(dragSession.origWidth + dxPx / Math.max(0.05, dragSession.pxPerUnitX)));
      let nextH = Math.max(8, Math.round(dragSession.origHeight + dyPx / Math.max(0.05, dragSession.pxPerUnitY)));
      if (shiftKey) {
        const ratio = dragSession.origWidth / Math.max(1, dragSession.origHeight);
        nextH = Math.max(8, Math.round(nextW / ratio));
      }
      if (dragSession.curWidth === nextW && dragSession.curHeight === nextH) return;
      setDragSession({ ...dragSession, curWidth: nextW, curHeight: nextH });
      return;
    }

    if (dragSession.kind === 'marquee') {
      if (dragSession.curX === rawPt.x && dragSession.curY === rawPt.y) return;
      setDragSession({ ...dragSession, curX: rawPt.x, curY: rawPt.y });
      return;
    }

    if (dragSession.kind === 'draw-shape') {
      let cx = pt.x;
      let cy = pt.y;
      if (shiftKey && dragSession.tool !== 'line') {
        const side = Math.max(Math.abs(cx - dragSession.startX), Math.abs(cy - dragSession.startY));
        cx = dragSession.startX + Math.sign(cx - dragSession.startX || 1) * side;
        cy = dragSession.startY + Math.sign(cy - dragSession.startY || 1) * side;
      }
      if (dragSession.curX === cx && dragSession.curY === cy) return;
      setDragSession({ ...dragSession, curX: cx, curY: cy });
      return;
    }

    if (dragSession.kind === 'move-layer') {
      const dx = rawPt.x - dragSession.startX;
      const dy = rawPt.y - dragSession.startY;
      const layerId = dragSession.layerId;
      const nextTx = snapToGrid
        ? Math.round((dragSession.origTx + dx) / effectiveGridStep) * effectiveGridStep
        : roundCoord(dragSession.origTx + dx, 1);
      const nextTy = snapToGrid
        ? Math.round((dragSession.origTy + dy) / effectiveGridStep) * effectiveGridStep
        : roundCoord(dragSession.origTy + dy, 1);
      scheduleDragAction(() => onUpdateLayer(layerId, { tx: nextTx, ty: nextTy }, false));
      return;
    }

    if (dragSession.kind === 'scale-layer') {
      const dx = rawPt.x - dragSession.startX;
      const dy = rawPt.y - dragSession.startY;
      const sxSign = dragSession.handle.includes('w') ? -1 : dragSession.handle.includes('e') ? 1 : 0;
      const sySign = dragSession.handle.includes('n') ? -1 : dragSession.handle.includes('s') ? 1 : 0;
      const minSize = Math.max(1, roundCoord(Math.min(vb.width, vb.height) * 0.03, 1));
      const layerId = dragSession.layerId;

      // Case A: Unrotated, unscaled rect -> directly edit x/y/width/height with exact opposite-edge anchoring
      if (
        dragSession.layerKind === 'rect' &&
        dragSession.origRotation === 0 &&
        dragSession.origScaleX === 1 &&
        dragSession.origScaleY === 1
      ) {
        let minX = dragSession.origRawMinX;
        let maxX = dragSession.origRawMaxX;
        let minY = dragSession.origRawMinY;
        let maxY = dragSession.origRawMaxY;

        if (sxSign === 1) maxX = Math.max(minX + minSize, snap(maxX + dx));
        else if (sxSign === -1) minX = Math.min(maxX - minSize, snap(minX + dx));

        if (sySign === 1) maxY = Math.max(minY + minSize, snap(maxY + dy));
        else if (sySign === -1) minY = Math.min(maxY - minSize, snap(minY + dy));

        if (shiftKey && sxSign !== 0 && sySign !== 0) {
          const origRatio = Math.max(0.05, dragSession.origWidth / Math.max(0.5, dragSession.origHeight));
          const curW = maxX - minX;
          const curH = maxY - minY;
          if (curW / Math.max(0.5, curH) > origRatio) {
            const targetH = curW / origRatio;
            if (sySign === 1) maxY = minY + targetH;
            else minY = maxY - targetH;
          } else {
            const targetW = curH * origRatio;
            if (sxSign === 1) maxX = minX + targetW;
            else minX = maxX - targetW;
          }
        }

        const nx = roundCoord(minX, 1);
        const ny = roundCoord(minY, 1);
        const nw = roundCoord(Math.max(minSize, maxX - minX), 1);
        const nh = roundCoord(Math.max(minSize, maxY - minY), 1);
        scheduleDragAction(() =>
          onUpdateLayer(
            layerId,
            {
              x: nx,
              y: ny,
              width: nw,
              height: nh,
              pivot: { x: roundCoord(nx + nw / 2, 1), y: roundCoord(ny + nh / 2, 1) },
            },
            false
          )
        );
        return;
      }

      // Case B: Unrotated, unscaled ellipse / circle -> directly edit cx/cy/rx/ry with opposite-edge anchoring
      if (
        (dragSession.layerKind === 'ellipse' || dragSession.layerKind === 'circle') &&
        dragSession.origRotation === 0 &&
        dragSession.origScaleX === 1 &&
        dragSession.origScaleY === 1
      ) {
        let minX = dragSession.origRawMinX;
        let maxX = dragSession.origRawMaxX;
        let minY = dragSession.origRawMinY;
        let maxY = dragSession.origRawMaxY;

        if (sxSign === 1) maxX = Math.max(minX + minSize, snap(maxX + dx));
        else if (sxSign === -1) minX = Math.min(maxX - minSize, snap(minX + dx));

        if (sySign === 1) maxY = Math.max(minY + minSize, snap(maxY + dy));
        else if (sySign === -1) minY = Math.min(maxY - minSize, snap(minY + dy));

        if (dragSession.layerKind === 'circle' || (shiftKey && sxSign !== 0 && sySign !== 0)) {
          const side = Math.max(minSize, Math.max(maxX - minX, maxY - minY));
          if (sxSign === -1) minX = maxX - side;
          else maxX = minX + side;
          if (sySign === -1) minY = maxY - side;
          else maxY = minY + side;
        }

        const cx = roundCoord((minX + maxX) / 2, 1);
        const cy = roundCoord((minY + maxY) / 2, 1);
        const rx = roundCoord(Math.max(minSize / 2, (maxX - minX) / 2), 1);
        const ry = roundCoord(Math.max(minSize / 2, (maxY - minY) / 2), 1);
        const patch: Partial<SvgLayerNode> =
          dragSession.layerKind === 'circle'
            ? { cx, cy, r: Math.max(rx, ry), pivot: { x: cx, y: cy } }
            : { cx, cy, rx, ry, pivot: { x: cx, y: cy } };
        scheduleDragAction(() => onUpdateLayer(layerId, patch, false));
        return;
      }

      // Case C: General layer (path, polygon, group, use, or rotated/scaled) with exact opposite-edge anchor compensation
      const baseW = Math.max(0.5, dragSession.origWidth);
      const baseH = Math.max(0.5, dragSession.origHeight);
      const rawFactorX = sxSign !== 0 ? Math.max(0.1, (baseW + sxSign * dx) / baseW) : 1;
      const rawFactorY = sySign !== 0 ? Math.max(0.1, (baseH + sySign * dy) / baseH) : 1;

      let factorX = rawFactorX;
      let factorY = rawFactorY;
      if (shiftKey && sxSign !== 0 && sySign !== 0) {
        const uniform = (rawFactorX + rawFactorY) / 2;
        factorX = uniform;
        factorY = uniform;
      }

      const nextSx = roundCoord(dragSession.origScaleX * factorX, 2);
      const nextSy = roundCoord(dragSession.origScaleY * factorY, 2);

      let nextTx = dragSession.origTx;
      let nextTy = dragSession.origTy;
      if (dragSession.origRotation === 0) {
        if (sxSign === 1) {
          nextTx = roundCoord(
            dragSession.origTx - (dragSession.origRawMinX - dragSession.pivX) * (nextSx - dragSession.origScaleX),
            1
          );
        } else if (sxSign === -1) {
          nextTx = roundCoord(
            dragSession.origTx - (dragSession.origRawMaxX - dragSession.pivX) * (nextSx - dragSession.origScaleX),
            1
          );
        }
        if (sySign === 1) {
          nextTy = roundCoord(
            dragSession.origTy - (dragSession.origRawMinY - dragSession.pivY) * (nextSy - dragSession.origScaleY),
            1
          );
        } else if (sySign === -1) {
          nextTy = roundCoord(
            dragSession.origTy - (dragSession.origRawMaxY - dragSession.pivY) * (nextSy - dragSession.origScaleY),
            1
          );
        }
      }

      scheduleDragAction(() =>
        onUpdateLayer(layerId, { scaleX: nextSx, scaleY: nextSy, tx: nextTx, ty: nextTy }, false)
      );
      return;
    }

    if (dragSession.kind === 'rotate-layer') {
      const curAngle = (Math.atan2(rawPt.y - dragSession.pivotY, rawPt.x - dragSession.pivotX) * 180) / Math.PI;
      let nextRot = dragSession.origRot + (curAngle - dragSession.startAngle);
      if (shiftKey) nextRot = Math.round(nextRot / 15) * 15;
      const layerId = dragSession.layerId;
      const rot = roundCoord(nextRot, 1);
      scheduleDragAction(() => onUpdateLayer(layerId, { rotation: rot }, false));
      return;
    }

    if (dragSession.kind === 'move-pivot') {
      const layerId = dragSession.layerId;
      const px = roundCoord(pt.x - dragSession.origTx, 1);
      const py = roundCoord(pt.y - dragSession.origTy, 1);
      scheduleDragAction(() => onUpdateLayer(layerId, { pivot: { x: px, y: py } }, false));
      return;
    }

    if (dragSession.kind === 'drag-node') {
      const layerId = dragSession.layerId;
      const layer = findLayerById(doc.layers, layerId);
      const localPt = layer
        ? worldToLayerLocalPoint(rawPt, layer, getLayerLocalPivot(layer, defsPathMap))
        : rawPt;
      const targetPt = { x: snap(localPt.x), y: snap(localPt.y) };
      const updated = moveCommandAnchor(dragSession.cmds, dragSession.nodeIdx, targetPt.x, targetPt.y);
      scheduleDragAction(() => onUpdatePathCommands(layerId, updated, false));
      return;
    }

    if (dragSession.kind === 'drag-handle') {
      const layerId = dragSession.layerId;
      const layer = findLayerById(doc.layers, layerId);
      const localPt = layer
        ? worldToLayerLocalPoint(rawPt, layer, getLayerLocalPivot(layer, defsPathMap))
        : rawPt;
      const targetPt = { x: snap(localPt.x), y: snap(localPt.y) };
      const updated = moveControlHandle(dragSession.cmds, dragSession.cmdIdx, dragSession.handle, targetPt.x, targetPt.y);
      scheduleDragAction(() => onUpdatePathCommands(layerId, updated, false));
    }
  };

  const handleGlobalMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    processPointerMove(e.clientX, e.clientY, e.shiftKey);
  };

  const handleGlobalMouseUp = () => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
      const pending = pendingDragActionRef.current;
      pendingDragActionRef.current = null;
      if (pending) pending();
    }
    if (penDraggingHandle) {
      setPenDraggingHandle(false);
    }
    if (!dragSession) return;

    if (dragSession.kind === 'marquee') {
      const x1 = Math.min(dragSession.startX, dragSession.curX);
      const y1 = Math.min(dragSession.startY, dragSession.curY);
      const x2 = Math.max(dragSession.startX, dragSession.curX);
      const y2 = Math.max(dragSession.startY, dragSession.curY);
      const minMarquee = handleUnit * 0.5;
      if (x2 - x1 > minMarquee || y2 - y1 > minMarquee) {
        const matched = flattenAllLayers(doc.layers)
          .filter((l) => l.kind !== 'group' && l.visible && !l.locked && !l.isTextureOverlay && !l.isExtrusion)
          .filter((l) => {
            const b = computeLayerBBox(l, defsPathMap);
            return b.maxX >= x1 && b.minX <= x2 && b.maxY >= y1 && b.minY <= y2;
          })
          .map((l) => l.id);
        onSelectLayers(matched);
      }
    } else if (dragSession.kind === 'draw-shape') {
      const x1 = Math.min(dragSession.startX, dragSession.curX);
      const y1 = Math.min(dragSession.startY, dragSession.curY);
      const w = Math.abs(dragSession.curX - dragSession.startX);
      const h = Math.abs(dragSession.curY - dragSession.startY);
      const minSide = Math.min(vb.width, vb.height);
      const minDrag = Math.max(0.5, Math.min(4, minSide * 0.025));
      const minDim = Math.max(1, roundCoord(minSide * 0.04, 1));
      const isOutlineDoc = doc.global.fill === 'none';
      const defaultStrokeW =
        doc.global.strokeWidth || (minSide <= 32 ? '1.5' : minSide <= 96 ? '2' : '2.5');
      const defaultFill = isOutlineDoc ? 'none' : '#38BDF8';
      const defaultFillOpacity = isOutlineDoc ? undefined : '0.25';

      if (w > minDrag || h > minDrag) {
        if (dragSession.tool === 'rect') {
          const id = createLayerId('rect');
          const rw = roundCoord(Math.max(minDim, w), 1);
          const rh = roundCoord(Math.max(minDim, h), 1);
          const rx0 = roundCoord(x1, 1);
          const ry0 = roundCoord(y1, 1);
          onAddLayer({
            id,
            kind: 'rect',
            name: 'Rectángulo',
            visible: true,
            locked: false,
            x: rx0,
            y: ry0,
            width: rw,
            height: rh,
            rx: 0,
            tx: 0,
            ty: 0,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            pivot: { x: roundCoord(rx0 + rw / 2, 1), y: roundCoord(ry0 + rh / 2, 1) },
            fill: defaultFill,
            fillOpacity: defaultFillOpacity,
            stroke: '#E8FF00',
            strokeWidth: defaultStrokeW,
          });
          onSelectLayers([id]);
        } else if (dragSession.tool === 'ellipse') {
          const id = createLayerId('ellipse');
          const rw = Math.max(minDim, w);
          const rh = Math.max(minDim, h);
          const cx = roundCoord(x1 + rw / 2, 1);
          const cy = roundCoord(y1 + rh / 2, 1);
          onAddLayer({
            id,
            kind: 'ellipse',
            name: 'Elipse',
            visible: true,
            locked: false,
            cx,
            cy,
            rx: roundCoord(Math.max(minDim / 2, rw / 2), 1),
            ry: roundCoord(Math.max(minDim / 2, rh / 2), 1),
            tx: 0,
            ty: 0,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            pivot: { x: cx, y: cy },
            fill: defaultFill,
            fillOpacity: defaultFillOpacity,
            stroke: '#E8FF00',
            strokeWidth: defaultStrokeW,
          });
          onSelectLayers([id]);
        } else if (dragSession.tool === 'line') {
          const id = createLayerId('line');
          onAddLayer({
            id,
            kind: 'line',
            name: 'Línea',
            visible: true,
            locked: false,
            x1: roundCoord(dragSession.startX, 1),
            y1: roundCoord(dragSession.startY, 1),
            x2: roundCoord(dragSession.curX, 1),
            y2: roundCoord(dragSession.curY, 1),
            tx: 0,
            ty: 0,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            pivot: {
              x: roundCoord((dragSession.startX + dragSession.curX) / 2, 1),
              y: roundCoord((dragSession.startY + dragSession.curY) / 2, 1),
            },
            fill: 'none',
            stroke: '#E8FF00',
            strokeWidth: defaultStrokeW,
            strokeLinecap: 'round',
          });
          onSelectLayers([id]);
        } else if (dragSession.tool === 'polygon') {
          const id = createLayerId('poly');
          const cx = x1 + w / 2;
          const cy = y1 + h / 2;
          const rad = Math.max(minDim / 2, Math.min(w, h) / 2);
          const sides = 6;
          const pts: string[] = [];
          for (let i = 0; i < sides; i++) {
            const ang = (i * 2 * Math.PI) / sides - Math.PI / 2;
            pts.push(`${roundCoord(cx + Math.cos(ang) * rad, 1)},${roundCoord(cy + Math.sin(ang) * rad, 1)}`);
          }
          onAddLayer({
            id,
            kind: 'polygon',
            name: 'Polígono',
            visible: true,
            locked: false,
            points: pts.join(' '),
            tx: 0,
            ty: 0,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            pivot: { x: roundCoord(cx, 1), y: roundCoord(cy, 1) },
            fill: isOutlineDoc ? 'none' : '#E8FF00',
            fillOpacity: isOutlineDoc ? undefined : '0.2',
            stroke: '#E8FF00',
            strokeWidth: defaultStrokeW,
            strokeLinejoin: 'round',
          });
          onSelectLayers([id]);
        }
        onToolChange('select');
      }
    } else if (dragSession.kind === 'move-layer' || dragSession.kind === 'scale-layer' || dragSession.kind === 'rotate-layer' || dragSession.kind === 'move-pivot') {
      const cur = findLayerById(doc.layers, dragSession.layerId);
      if (cur) onUpdateLayer(cur.id, {}, true);
    } else if (dragSession.kind === 'drag-node' || dragSession.kind === 'drag-handle') {
      const cur = findLayerById(doc.layers, dragSession.layerId);
      if (cur?.kind === 'path' && cur.d) {
        onUpdatePathCommands(cur.id, parsePathToCommands(cur.d), true);
      }
    } else if (dragSession.kind === 'resize-canvas') {
      if (
        dragSession.curWidth !== dragSession.origWidth ||
        dragSession.curHeight !== dragSession.origHeight
      ) {
        onResizeCanvas({
          width: dragSession.curWidth,
          height: dragSession.curHeight,
          mode: 'crop',
          anchor: 'nw',
        });
      }
    }

    setDragSession(null);
  };

  // Capture pointer drags at window level so fast drags past the stage border never drop
  const dragMoveRef = useRef(processPointerMove);
  const dragUpRef = useRef(handleGlobalMouseUp);
  dragMoveRef.current = processPointerMove;
  dragUpRef.current = handleGlobalMouseUp;

  const isDragging = dragSession !== null;
  useEffect(() => {
    if (!isDragging) return;
    const onWinMove = (e: MouseEvent) => dragMoveRef.current(e.clientX, e.clientY, e.shiftKey);
    const onWinUp = () => dragUpRef.current();
    window.addEventListener('mousemove', onWinMove);
    window.addEventListener('mouseup', onWinUp);
    return () => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
    };
  }, [isDragging]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      setZoom((z) => Math.max(0.3, Math.min(5, Math.round((z + delta) * 100) / 100)));
    }
  };

  // OIM CSS Palette Variables preview on stage
  const oimCssVars = useMemo((): React.CSSProperties => {
    if (backdrop === 'oim_light') {
      return {
        ['--oim-primary' as string]: '#0F172A',
        ['--oim-accent' as string]: '#0284C7',
        ['--oim-outline' as string]: '#334155',
        ['--oim-text-primary' as string]: '#0F172A',
      };
    }
    if (backdrop === 'oim_high_contrast') {
      return {
        ['--oim-primary' as string]: '#FFFFFF',
        ['--oim-accent' as string]: '#E8FF00',
        ['--oim-outline' as string]: '#38BDF8',
        ['--oim-text-primary' as string]: '#FFFFFF',
      };
    }
    return {
      ['--oim-primary' as string]: '#F3F6FC',
      ['--oim-accent' as string]: '#E8FF00',
      ['--oim-outline' as string]: '#38BDF8',
      ['--oim-text-primary' as string]: '#E6ECF5',
    };
  }, [backdrop]);

  const backdropSurfaceClass = useMemo(() => {
    switch (backdrop) {
      case 'dark':
        return 'bg-[#080A0F]';
      case 'light':
        return 'bg-[#F1F5F9]';
      case 'oim_light':
        return 'bg-[#FAF9F6]';
      case 'oim_dark':
        return 'bg-[#10141F]';
      case 'oim_high_contrast':
        return 'bg-[#000000]';
      default:
        return 'checkerboard-bg';
    }
  }, [backdrop]);

  const activeNodeCmd =
    selectedNodeIndex !== null && selectedPathCommands[selectedNodeIndex]
      ? selectedPathCommands[selectedNodeIndex]
      : null;

  const vbLabel = `${roundCoord(vb.minX, 1)} ${roundCoord(vb.minY, 1)} ${roundCoord(vb.width, 1)} ${roundCoord(vb.height, 1)}`;

  return (
    <main className="flex-1 min-w-0 flex flex-col bg-[var(--ui-bg)] overflow-hidden">
      {/* Top Canvas Toolbar */}
      <div className="h-10 shrink-0 bg-[var(--ui-surface)] border-b border-[var(--ui-border)] px-2.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <label htmlFor="canvas-backdrop-select" className="sr-only">
            {t.backdropAria}
          </label>
          <select
            id="canvas-backdrop-select"
            value={backdrop}
            onChange={(e) => onBackdropChange(e.target.value as CanvasBackdrop)}
            className="bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)] focus:outline-none focus:border-[var(--ui-accent)]"
          >
            {backdropOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleRulers}
            aria-pressed={showRulers}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${
              showRulers ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            <Ruler className="w-3 h-3" aria-hidden="true" />
            <span>{t.rulers}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSafeGuides}
            aria-pressed={showSafeGuides}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${
              showSafeGuides ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            <ScanLine className="w-3 h-3" aria-hidden="true" />
            <span>{t.guides}</span>
          </button>

          <button
            type="button"
            onClick={onToggleWireframe}
            aria-pressed={wireframe}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${
              wireframe ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            <Grid className="w-3 h-3" aria-hidden="true" />
            <span>{t.wireframe}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSnapToGrid}
            aria-pressed={snapToGrid}
            title="Snap to grid"
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${
              snapToGrid ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            <Magnet className="w-3 h-3" aria-hidden="true" />
            <span>{t.snap}</span>
          </button>

          <button
            type="button"
            onClick={() => setPivotEditMode((v) => !v)}
            aria-pressed={pivotEditMode}
            title={
              uiLocale === 'en'
                ? 'Move pivot (or hold Alt and drag pivot)'
                : 'Mover pivote (o mantén Alt y arrastrar el pivote)'
            }
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] whitespace-nowrap cursor-pointer ${
              pivotEditMode ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            <Crosshair className="w-3 h-3" aria-hidden="true" />
            <span>{t.pivot}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {availableLangs.length > 1 && (
            <div className="flex items-center gap-0.5 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded p-0.5">
              {availableLangs.map((lc) => (
                <button
                  key={lc}
                  type="button"
                  onClick={() => onSelectPreviewLang(lc)}
                  className={`px-1.5 py-0.5 text-[10px] rounded cursor-pointer ${
                    activePreviewLang === lc
                      ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] font-semibold'
                      : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
                  }`}
                >
                  {lc.toUpperCase()}
                </button>
              ))}
            </div>
          )}

          {/* Clickable Canvas Size Pill + Popover */}
          <div className="relative">
            <button
              type="button"
              data-testid="canvas-size-pill"
              onClick={onToggleCanvasSizePopover}
              aria-expanded={canvasSizePopoverOpen}
              title="Cambiar tamaño del lienzo (presets, recorte con anclaje o escalado proporcional)"
              className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
                canvasSizePopoverOpen
                  ? 'border-[var(--ui-accent)] bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                  : 'border-[var(--ui-border)] bg-[var(--ui-surface-muted)] text-[var(--ui-fg)] hover:border-[var(--ui-accent)] hover:text-[var(--ui-fg)]'
              }`}
            >
              <span>
                {Math.round(vb.width)} × {Math.round(vb.height)} px
              </span>
              <ChevronDown className="w-3 h-3 opacity-70" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1 py-0.5">
            <button
              type="button"
              aria-label="Alejar lienzo"
              onClick={() => setZoom((z) => Math.max(0.3, Math.round((z - 0.15) * 100) / 100))}
              className="p-0.5 text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] tabular-nums text-[var(--ui-fg-secondary)] w-9 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Acercar lienzo"
              onClick={() => setZoom((z) => Math.min(5, Math.round((z + 0.15) * 100) / 100))}
              className="p-0.5 text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Restablecer zoom y encuadre"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-0.5 text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Anchored Canvas Size Popover (positioned below top bar, never clipped by overflow-x-auto) */}
      {canvasSizePopoverOpen && (
        <div className="relative z-40 h-0">
          <div className="absolute right-24 top-1">
            <CanvasSizePopover
              open={canvasSizePopoverOpen}
              currentWidth={vb.width}
              currentHeight={vb.height}
              onClose={onCloseCanvasSizePopover}
              onApplyResize={(opts) => {
                onResizeCanvas(opts);
                onCloseCanvasSizePopover();
              }}
            />
          </div>
        </div>
      )}

      {/* Contextual Action Bar (Node Mode / Pen Mode / Expand Lettering) */}
      {(activeTool === 'node' || activeTool === 'pen') && (
        <div className="h-9 shrink-0 bg-[var(--ui-surface-subtle)] border-b border-[var(--ui-border)] px-3 flex items-center justify-between gap-2 text-[11px] overflow-x-auto">
          {activeTool === 'pen' ? (
            <div className="flex items-center gap-2.5 text-[var(--ui-fg-secondary)] whitespace-nowrap">
              <span className="text-[var(--ui-fg)] font-semibold">Pluma activa:</span>
              <span>Clic = línea L · Arrastrar = curva C · Clic primer nodo = cerrar · Enter = finalizar abierto</span>
              {penCommands.length >= 2 && (
                <>
                  <button
                    type="button"
                    onClick={() => finalizePenPath(false)}
                    className="px-2 py-0.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] text-[var(--ui-fg)] cursor-pointer"
                  >
                    Finalizar abierto
                  </button>
                  <button
                    type="button"
                    onClick={() => finalizePenPath(true)}
                    className="px-2 py-0.5 rounded bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] font-semibold cursor-pointer"
                  >
                    Cerrar trazado (Z)
                  </button>
                </>
              )}
            </div>
          ) : selectedLayer?.kind === 'path' ? (
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span className="text-[var(--ui-fg-muted)]">
                {selectedLayer.name} ({selectedPathCommands.length} cmds)
              </span>
              {activeNodeCmd && activeNodeCmd.type !== 'Z' && (
                <>
                  <span className="text-[var(--ui-border-strong)]">|</span>
                  <span className="text-[var(--ui-fg-muted)]">Nodo #{selectedNodeIndex}:</span>
                  {(['corner', 'smooth', 'asymmetric'] as PathNodeHandleMode[]).map((hm) => (
                    <button
                      key={hm}
                      type="button"
                      onClick={() =>
                        onUpdatePathCommands(
                          selectedLayer.id,
                          setNodeHandleMode(selectedPathCommands, selectedNodeIndex!, hm),
                          true
                        )
                      }
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        (activeNodeCmd.handleMode ?? 'corner') === hm
                          ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] font-semibold'
                          : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
                      }`}
                    >
                      {hm === 'corner' ? 'Esquina' : hm === 'smooth' ? 'Suave' : 'Asimétrico'}
                    </button>
                  ))}

                  {activeNodeCmd.type !== 'M' && (
                    <>
                      <span className="text-[var(--ui-border-strong)]">|</span>
                      <span className="text-[var(--ui-fg-muted)]">Seg:</span>
                      {(['L', 'Q', 'C'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            onUpdatePathCommands(
                              selectedLayer.id,
                              convertSegmentType(selectedPathCommands, selectedNodeIndex!, t),
                              true
                            )
                          }
                          className={`px-1.5 py-0.5 rounded cursor-pointer ${
                            activeNodeCmd.type === t
                              ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] font-bold'
                              : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const next = toggleSubpathClosed(selectedPathCommands, selectedNodeIndex!);
                      onUpdatePathCommands(selectedLayer.id, next, true);
                    }}
                    className="px-2 py-0.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] text-[var(--ui-fg-secondary)] cursor-pointer"
                  >
                    Abrir/Cerrar Z
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = deletePathNode(selectedPathCommands, selectedNodeIndex!);
                      onUpdatePathCommands(selectedLayer.id, next, true);
                      onSelectNodeIndex(Math.max(0, selectedNodeIndex! - 1));
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--ui-surface-muted)] hover:bg-[var(--ui-surface-muted)] text-[var(--ui-fg)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Eliminar</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2.5 text-[var(--ui-fg-secondary)] whitespace-nowrap">
              <span>Selecciona un &lt;path&gt; o convierte la capa activa para editar puntos Bézier:</span>
              {selectedLayer && selectedLayer.kind !== 'group' && (
                <button
                  type="button"
                  onClick={onConvertSelectedToPath}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] text-[var(--ui-fg)] font-semibold cursor-pointer"
                >
                  <CornerDownRight className="w-3 h-3" />
                  <span>Convertir a trazado</span>
                </button>
              )}
              {hasExpandableLettering && (
                <button
                  type="button"
                  onClick={onExpandLetteringToGlyphs}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] border border-[var(--ui-accent)] text-[var(--ui-fg)] font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Expandir letras a nodos editables</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Workspace Body: Left Vertical Tool Rail + Interactive Stage */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Vertical Editing Tool Rail */}
        <div
          role="toolbar"
          aria-label="Herramientas de edición vectorial"
          className="w-11 shrink-0 bg-[var(--ui-surface)] border-r border-[var(--ui-border)] py-2 flex flex-col items-center gap-1"
        >
          {TOOL_BUTTONS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                aria-label={tool.label}
                aria-pressed={active}
                title={tool.label}
                onClick={() => onToolChange(tool.id)}
                className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-fg)]'
                    : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] hover:bg-[var(--ui-active-bg)]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        {/* Main Interactive Stage */}
        <div
          data-testid="svg-canvas-stage"
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleGlobalMouseMove}
          onMouseUp={handleGlobalMouseUp}
          onWheel={handleWheel}
          onContextMenu={(e) => {
            e.preventDefault();
            const pt = clientToSvgPointRaw(e.clientX, e.clientY);
            onContextMenuCanvas?.({
              clientX: e.clientX,
              clientY: e.clientY,
              svgX: pt.x,
              svgY: pt.y,
            });
          }}
          className={`relative flex-1 overflow-hidden flex items-center justify-center select-none studio-stage-bg ${
            spacePressed
              ? 'cursor-grab'
              : activeTool === 'select'
                ? 'cursor-default'
                : 'cursor-crosshair'
          }`}
        >
          {/* Quiet Top Metadata Readout */}
          <div className="absolute top-2.5 left-3 z-10 flex items-center gap-2 text-[11px] tabular-nums text-[var(--ui-fg-muted)] pointer-events-none">
            <span>viewBox: {vbLabel}</span>
            <span aria-hidden="true">·</span>
            <span>trazo total: {totalPathLength}u</span>
            {selectedLayer && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[var(--ui-fg)]">{selectedLayer.name}</span>
              </>
            )}
          </div>

          {/* 4-Edge Clipping Alert */}
          {edgeWarnings.length > 0 && (
            <div className="absolute top-2.5 right-3 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[var(--ui-fg)] text-xs">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{edgeWarnings.join(' · ')}</span>
            </div>
          )}

          {/* Zoomable & Pannable Artboard */}
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative"
          >
            {/* Top & Left ViewBox Rulers */}
            {showRulers && (
              <>
                <div
                  style={{ width: frameDimensions.w }}
                  className="h-5 mb-1 border-b border-[var(--ui-border)] flex items-end justify-between text-[10px] tabular-nums text-[var(--ui-fg-muted)] px-0.5"
                >
                  <span>{roundCoord(vb.minX, 1)}</span>
                  <span>{roundCoord(vb.minX + vb.width / 2, 1)}</span>
                  <span>{roundCoord(vb.minX + vb.width, 1)}</span>
                </div>
                <div
                  style={{ height: frameDimensions.h }}
                  className="absolute -left-7 top-6 w-6 border-r border-[var(--ui-border)] flex flex-col justify-between items-end pr-1 text-[10px] tabular-nums text-[var(--ui-fg-muted)]"
                >
                  <span>{roundCoord(vb.minY, 1)}</span>
                  <span>{roundCoord(vb.minY + vb.height / 2, 1)}</span>
                  <span>{roundCoord(vb.minY + vb.height, 1)}</span>
                </div>
              </>
            )}

            {/* SVG Artboard Frame */}
            <div
              data-testid="svg-artboard"
              style={{
                width: frameDimensions.w,
                height: frameDimensions.h,
                boxShadow: 'var(--ui-artboard-shadow)',
                ...oimCssVars,
              }}
              className={`relative border border-[var(--ui-border-strong)] overflow-visible ${backdropSurfaceClass} ${
                wireframe ? 'svg-wireframe' : ''
              }`}
            >
              {/* Safe Margin Guides */}
              {showSafeGuides && (
                <div
                  aria-hidden="true"
                  className={`absolute inset-2 pointer-events-none border border-dashed ${
                    edgeWarnings.length > 0
                      ? 'border-[var(--ui-fg)]'
                      : 'border-[var(--ui-border-strong)]'
                  }`}
                />
              )}

              {/* Mounted Sanitized SVG Container */}
              <div ref={svgHostRef} className="w-full h-full relative z-[1] pointer-events-none" />

              {/* Interactive Direct-Manipulation Overlay SVG (exact same viewBox!) */}
              <svg
                ref={overlaySvgRef}
                data-testid="vector-editor-overlay"
                viewBox={`${vb.minX} ${vb.minY} ${vb.width} ${vb.height}`}
                preserveAspectRatio={
                  doc.global.preserveAspectRatioAlign === 'none'
                    ? 'none'
                    : `${doc.global.preserveAspectRatioAlign} ${doc.global.preserveAspectRatioMeetOrSlice}`
                }
                onMouseDown={handleOverlayMouseDown}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const pt = clientToSvgPointRaw(e.clientX, e.clientY);

                  if (activeTool === 'node' && selectedLayer?.kind === 'path' && selectedPathCommands.length >= 2) {
                    const localPt = worldToLayerLocalPoint(pt, selectedLayer, selectedLayerLocalPivot);
                    const segTol = handleUnit * 1.6 / Math.max(0.2, Math.min(Math.abs(selectedLayer.scaleX || 1), Math.abs(selectedLayer.scaleY || 1)));
                    const hitSeg = findNearestSegment(
                      selectedPathCommands,
                      localPt.x,
                      localPt.y,
                      segTol
                    );
                    if (hitSeg) {
                      onSelectNodeIndex(hitSeg.segmentIndex);
                      onContextMenuNode?.({
                        clientX: e.clientX,
                        clientY: e.clientY,
                        layerId: selectedLayer.id,
                        nodeIndex: hitSeg.segmentIndex,
                        segmentIndex: hitSeg.segmentIndex,
                        segmentT: hitSeg.t,
                        svgX: pt.x,
                        svgY: pt.y,
                      });
                      return;
                    }
                  }

                  const hit = hitTestLayerAt(pt.x, pt.y);
                  if (hit) {
                    if (!selectedLayerIds.includes(hit.id)) {
                      onSelectLayers([hit.id]);
                    }
                    onContextMenuLayer?.({
                      clientX: e.clientX,
                      clientY: e.clientY,
                      layerId: hit.id,
                      svgX: pt.x,
                      svgY: pt.y,
                    });
                    return;
                  }

                  onContextMenuCanvas?.({
                    clientX: e.clientX,
                    clientY: e.clientY,
                    svgX: pt.x,
                    svgY: pt.y,
                  });
                }}
                className="absolute inset-0 w-full h-full z-[3] overflow-visible"
              >
                {/* Snap-to-grid visual dots when snap enabled */}
                {snapToGrid && (
                  <defs>
                    <pattern
                      id="oim-snap-grid"
                      width={Math.max(1, effectiveGridStep * (vb.width <= 32 ? 1 : 4))}
                      height={Math.max(1, effectiveGridStep * (vb.width <= 32 ? 1 : 4))}
                      patternUnits="userSpaceOnUse"
                    >
                      <circle
                        cx={vb.width <= 32 ? 0.5 : 1}
                        cy={vb.width <= 32 ? 0.5 : 1}
                        r={vb.width <= 32 ? 0.15 : 0.7}
                        fill="var(--ui-gizmo-stroke)"
                        fillOpacity="0.28"
                      />
                    </pattern>
                  </defs>
                )}
                {snapToGrid && (
                  <rect
                    x={vb.minX}
                    y={vb.minY}
                    width={vb.width}
                    height={vb.height}
                    fill="url(#oim-snap-grid)"
                    pointerEvents="none"
                  />
                )}

                {/* Marquee Box Preview */}
                {dragSession?.kind === 'marquee' && (
                  <rect
                    x={Math.min(dragSession.startX, dragSession.curX)}
                    y={Math.min(dragSession.startY, dragSession.curY)}
                    width={Math.abs(dragSession.curX - dragSession.startX)}
                    height={Math.abs(dragSession.curY - dragSession.startY)}
                    fill="var(--ui-gizmo-tint)"
                    stroke="var(--ui-gizmo-stroke)"
                    strokeWidth={handleUnit * 0.28}
                    strokeDasharray={`${handleUnit} ${handleUnit * 0.7}`}
                    pointerEvents="none"
                  />
                )}

                {/* Basic Shape Drawing Draft Preview */}
                {dragSession?.kind === 'draw-shape' && (
                  <>
                    {dragSession.tool === 'rect' && (
                      <rect
                        x={Math.min(dragSession.startX, dragSession.curX)}
                        y={Math.min(dragSession.startY, dragSession.curY)}
                        width={Math.abs(dragSession.curX - dragSession.startX)}
                        height={Math.abs(dragSession.curY - dragSession.startY)}
                        fill="var(--ui-gizmo-tint)"
                        stroke="var(--ui-gizmo-stroke)"
                        strokeWidth={handleUnit * 0.35}
                        strokeDasharray={`${handleUnit} ${handleUnit * 0.6}`}
                      />
                    )}
                    {dragSession.tool === 'ellipse' && (
                      <ellipse
                        cx={(dragSession.startX + dragSession.curX) / 2}
                        cy={(dragSession.startY + dragSession.curY) / 2}
                        rx={Math.abs(dragSession.curX - dragSession.startX) / 2}
                        ry={Math.abs(dragSession.curY - dragSession.startY) / 2}
                        fill="var(--ui-gizmo-tint)"
                        stroke="var(--ui-gizmo-stroke)"
                        strokeWidth={handleUnit * 0.35}
                        strokeDasharray={`${handleUnit} ${handleUnit * 0.6}`}
                      />
                    )}
                    {dragSession.tool === 'line' && (
                      <line
                        x1={dragSession.startX}
                        y1={dragSession.startY}
                        x2={dragSession.curX}
                        y2={dragSession.curY}
                        stroke="var(--ui-gizmo-stroke)"
                        strokeWidth={handleUnit * 0.45}
                        strokeDasharray={`${handleUnit} ${handleUnit * 0.6}`}
                      />
                    )}
                    {dragSession.tool === 'polygon' && (
                      <circle
                        cx={(dragSession.startX + dragSession.curX) / 2}
                        cy={(dragSession.startY + dragSession.curY) / 2}
                        r={Math.min(Math.abs(dragSession.curX - dragSession.startX), Math.abs(dragSession.curY - dragSession.startY)) / 2}
                        fill="var(--ui-gizmo-tint)"
                        stroke="var(--ui-gizmo-stroke)"
                        strokeWidth={handleUnit * 0.35}
                        strokeDasharray={`${handleUnit} ${handleUnit * 0.6}`}
                      />
                    )}
                  </>
                )}

                {/* Live Pen Tool Preview */}
                {activeTool === 'pen' && penCommands.length > 0 && (
                  <g pointerEvents="none">
                    <path
                      d={serializeCommandsToPath(penCommands, 1)}
                      fill="none"
                      stroke="var(--ui-gizmo-stroke)"
                      strokeWidth={handleUnit * 0.45}
                    />
                    {penCursor && (
                      <line
                        x1={penCommands[penCommands.length - 1].x ?? 0}
                        y1={penCommands[penCommands.length - 1].y ?? 0}
                        x2={penCursor.x}
                        y2={penCursor.y}
                        stroke="var(--ui-gizmo-stroke)"
                        strokeOpacity="0.6"
                        strokeWidth={handleUnit * 0.25}
                        strokeDasharray={`${handleUnit * 0.8} ${handleUnit * 0.6}`}
                      />
                    )}
                    {penCommands.map((c, idx) => (
                      <circle
                        key={c.id}
                        cx={c.x ?? 0}
                        cy={c.y ?? 0}
                        r={idx === 0 ? handleUnit * 0.85 : handleUnit * 0.65}
                        fill={idx === 0 ? 'var(--ui-gizmo-stroke)' : 'var(--ui-gizmo-fill)'}
                        stroke={idx === 0 ? 'var(--ui-gizmo-fill)' : 'var(--ui-gizmo-stroke)'}
                        strokeWidth={handleUnit * 0.28}
                      />
                    ))}
                  </g>
                )}

                {/* SELECTION TOOL (V): 8 Resize Handles + Top Rotate Knob + Draggable Pivot Crosshair */}
                {activeTool === 'select' && selectedLayer && selectedLayerBBox && selectedLayerBBox.width >= 0 && (
                  <g data-testid="selection-transform-gizmo">
                    <rect
                      x={selectedLayerBBox.minX}
                      y={selectedLayerBBox.minY}
                      width={Math.max(handleUnit * 0.5, selectedLayerBBox.width)}
                      height={Math.max(handleUnit * 0.5, selectedLayerBBox.height)}
                      fill="none"
                      stroke="var(--ui-gizmo-stroke)"
                      strokeWidth={handleUnit * 0.25}
                      pointerEvents="none"
                    />

                    {/* Rotation stem + knob */}
                    <line
                      x1={selectedLayerBBox.cx}
                      y1={selectedLayerBBox.minY}
                      x2={selectedLayerBBox.cx}
                      y2={selectedLayerBBox.minY - handleUnit * 3.5}
                      stroke="var(--ui-gizmo-stroke)"
                      strokeWidth={handleUnit * 0.22}
                      pointerEvents="none"
                    />
                    <circle
                      data-testid="rotate-handle"
                      cx={selectedLayerBBox.cx}
                      cy={selectedLayerBBox.minY - handleUnit * 3.5}
                      r={handleUnit * 0.85}
                      fill="var(--ui-gizmo-fill)"
                      stroke="var(--ui-gizmo-stroke)"
                      strokeWidth={handleUnit * 0.3}
                      className="cursor-grab"
                      onMouseDown={(e) => {
                        if (e.button === 2) return;
                        e.stopPropagation();
                        if (selectedLayer.locked) return;
                        const pt = clientToSvgPointRaw(e.clientX, e.clientY);
                        const wp = selectedLayerWorldPivot;
                        setDragSession({
                          kind: 'rotate-layer',
                          layerId: selectedLayer.id,
                          pivotX: wp.x,
                          pivotY: wp.y,
                          startAngle: (Math.atan2(pt.y - wp.y, pt.x - wp.x) * 180) / Math.PI,
                          origRot: selectedLayer.rotation,
                        });
                      }}
                    />

                    {/* 8 Scale Handles */}
                    {(
                      [
                        { id: 'nw', x: selectedLayerBBox.minX, y: selectedLayerBBox.minY, cursor: 'cursor-nwse-resize' },
                        { id: 'n', x: selectedLayerBBox.cx, y: selectedLayerBBox.minY, cursor: 'cursor-ns-resize' },
                        { id: 'ne', x: selectedLayerBBox.maxX, y: selectedLayerBBox.minY, cursor: 'cursor-nesw-resize' },
                        { id: 'e', x: selectedLayerBBox.maxX, y: selectedLayerBBox.cy, cursor: 'cursor-ew-resize' },
                        { id: 'se', x: selectedLayerBBox.maxX, y: selectedLayerBBox.maxY, cursor: 'cursor-nwse-resize' },
                        { id: 's', x: selectedLayerBBox.cx, y: selectedLayerBBox.maxY, cursor: 'cursor-ns-resize' },
                        { id: 'sw', x: selectedLayerBBox.minX, y: selectedLayerBBox.maxY, cursor: 'cursor-nesw-resize' },
                        { id: 'w', x: selectedLayerBBox.minX, y: selectedLayerBBox.cy, cursor: 'cursor-ew-resize' },
                      ] as const
                    ).map((h) => (
                      <rect
                        key={h.id}
                        data-testid={`scale-handle-${h.id}`}
                        x={h.x - handleUnit * 0.65}
                        y={h.y - handleUnit * 0.65}
                        width={handleUnit * 1.3}
                        height={handleUnit * 1.3}
                        fill="var(--ui-gizmo-fill)"
                        stroke="var(--ui-gizmo-stroke)"
                        strokeWidth={handleUnit * 0.26}
                        className={h.cursor}
                        onMouseDown={(e) => {
                          if (e.button === 2) return;
                          e.stopPropagation();
                          if (selectedLayer.locked || !selectedLayerRawBBox) return;
                          const pt = clientToSvgPointRaw(e.clientX, e.clientY);
                          setDragSession({
                            kind: 'scale-layer',
                            layerId: selectedLayer.id,
                            layerKind: selectedLayer.kind,
                            handle: h.id,
                            startX: pt.x,
                            startY: pt.y,
                            origTx: selectedLayer.tx,
                            origTy: selectedLayer.ty,
                            origScaleX: selectedLayer.scaleX,
                            origScaleY: selectedLayer.scaleY,
                            origRotation: selectedLayer.rotation,
                            origWidth: selectedLayerBBox.width,
                            origHeight: selectedLayerBBox.height,
                            origRawMinX: selectedLayerRawBBox.minX,
                            origRawMinY: selectedLayerRawBBox.minY,
                            origRawMaxX: selectedLayerRawBBox.maxX,
                            origRawMaxY: selectedLayerRawBBox.maxY,
                            pivX: selectedLayerLocalPivot.x,
                            pivY: selectedLayerLocalPivot.y,
                          });
                        }}
                      />
                    ))}

                    {/* Pivot Crosshair (visual by default so dragging center moves the layer; Alt+drag or Pivote toggle moves data-oim-pivot) */}
                    {(() => {
                      const piv = selectedLayerWorldPivot;
                      const pivotInteractive = pivotEditMode || altPressed;
                      return (
                        <g
                          data-testid="pivot-handle"
                          pointerEvents={pivotInteractive ? 'all' : 'none'}
                          opacity={pivotInteractive ? 1 : 0.78}
                          className={pivotInteractive ? 'cursor-crosshair' : undefined}
                          onMouseDown={(e) => {
                            if (!pivotInteractive) return;
                            if (e.button === 2) return;
                            e.stopPropagation();
                            if (selectedLayer.locked) return;
                            setDragSession({
                              kind: 'move-pivot',
                              layerId: selectedLayer.id,
                              origTx: selectedLayer.tx,
                              origTy: selectedLayer.ty,
                            });
                          }}
                        >
                          {pivotInteractive && (
                            <circle
                              cx={piv.x}
                              cy={piv.y}
                              r={handleUnit * 1.9}
                              fill="var(--ui-gizmo-tint)"
                              stroke="var(--ui-gizmo-stroke)"
                              strokeWidth={handleUnit * 0.16}
                              strokeDasharray={`${handleUnit * 0.45} ${handleUnit * 0.3}`}
                            />
                          )}
                          <circle
                            cx={piv.x}
                            cy={piv.y}
                            r={handleUnit * 0.9}
                            fill="var(--ui-gizmo-fill)"
                            fillOpacity="0.6"
                            stroke="var(--ui-gizmo-stroke)"
                            strokeWidth={handleUnit * 0.24}
                          />
                          <line
                            x1={piv.x - handleUnit * 1.35}
                            y1={piv.y}
                            x2={piv.x + handleUnit * 1.35}
                            y2={piv.y}
                            stroke="var(--ui-gizmo-stroke)"
                            strokeWidth={handleUnit * 0.2}
                          />
                          <line
                            x1={piv.x}
                            y1={piv.y - handleUnit * 1.35}
                            x2={piv.x}
                            y2={piv.y + handleUnit * 1.35}
                            stroke="var(--ui-gizmo-stroke)"
                            strokeWidth={handleUnit * 0.2}
                          />
                        </g>
                      );
                    })()}
                  </g>
                )}

                {/* NODE EDIT TOOL (A): Path Outline + Bezier Tangent Handles + Draggable Anchors (world-space aligned!) */}
                {activeTool === 'node' && selectedLayer?.kind === 'path' && selectedPathCommands.length > 0 && (() => {
                  const toWorld = (p: { x: number; y: number }) =>
                    layerLocalToWorldPoint(p, selectedLayer, selectedLayerLocalPivot);
                  const px = selectedLayerLocalPivot.x;
                  const py = selectedLayerLocalPivot.y;
                  const outlineTf =
                    selectedLayer.tx || selectedLayer.ty || selectedLayer.rotation || selectedLayer.scaleX !== 1 || selectedLayer.scaleY !== 1
                      ? `translate(${selectedLayer.tx + px} ${selectedLayer.ty + py}) rotate(${selectedLayer.rotation}) scale(${selectedLayer.scaleX} ${selectedLayer.scaleY}) translate(${-px} ${-py})`
                      : undefined;
                  const avgScale = Math.max(0.2, (Math.abs(selectedLayer.scaleX || 1) + Math.abs(selectedLayer.scaleY || 1)) / 2);

                  return (
                  <g data-testid="path-node-editor-overlay">
                    {/* Highlight editable path skeleton */}
                    <path
                      d={serializeCommandsToPath(selectedPathCommands, 2)}
                      transform={outlineTf}
                      fill="none"
                      stroke="var(--ui-gizmo-stroke)"
                      strokeWidth={(handleUnit * 0.3) / avgScale}
                      pointerEvents="none"
                    />

                    {/* Tangent arms and Bezier control handles */}
                    {selectedPathCommands.map((cmd, idx) => {
                      if (cmd.type !== 'C' && cmd.type !== 'Q') return null;
                      const p0 = toWorld(getSegmentStartPoint(selectedPathCommands, idx));
                      const endW = toWorld({ x: cmd.x ?? 0, y: cmd.y ?? 0 });
                      const cp1W =
                        cmd.cp1x !== undefined && cmd.cp1y !== undefined
                          ? toWorld({ x: cmd.cp1x, y: cmd.cp1y })
                          : null;
                      const cp2W =
                        cmd.type === 'C' && cmd.cp2x !== undefined && cmd.cp2y !== undefined
                          ? toWorld({ x: cmd.cp2x, y: cmd.cp2y })
                          : null;
                      const isRelevant =
                        selectedNodeIndex === null ||
                        selectedNodeIndex === idx ||
                        selectedNodeIndex === idx - 1;
                      if (!isRelevant && selectedPathCommands.length > 30) return null;

                      return (
                        <g key={`h-${cmd.id}`}>
                          {cp1W && (
                            <>
                              <line
                                x1={p0.x}
                                y1={p0.y}
                                x2={cp1W.x}
                                y2={cp1W.y}
                                stroke="var(--ui-gizmo-stroke)"
                                strokeOpacity="0.65"
                                strokeWidth={handleUnit * 0.22}
                                pointerEvents="none"
                              />
                              <circle
                                data-testid={`bezier-handle-${idx}-cp1`}
                                cx={cp1W.x}
                                cy={cp1W.y}
                                r={handleUnit * 0.65}
                                fill="var(--ui-gizmo-stroke)"
                                stroke="var(--ui-gizmo-fill)"
                                strokeWidth={handleUnit * 0.22}
                                className="cursor-grab"
                                onMouseDown={(e) => {
                                  if (e.button === 2) return;
                                  e.stopPropagation();
                                  onSelectNodeIndex(idx);
                                  setDragSession({
                                    kind: 'drag-handle',
                                    layerId: selectedLayer.id,
                                    cmdIdx: idx,
                                    handle: 'cp1',
                                    cmds: selectedPathCommands,
                                  });
                                }}
                              />
                            </>
                          )}
                          {cp2W && (
                            <>
                              <line
                                x1={endW.x}
                                y1={endW.y}
                                x2={cp2W.x}
                                y2={cp2W.y}
                                stroke="var(--ui-gizmo-stroke)"
                                strokeOpacity="0.65"
                                strokeWidth={handleUnit * 0.22}
                                pointerEvents="none"
                              />
                              <circle
                                data-testid={`bezier-handle-${idx}-cp2`}
                                cx={cp2W.x}
                                cy={cp2W.y}
                                r={handleUnit * 0.65}
                                fill="var(--ui-gizmo-stroke)"
                                stroke="var(--ui-gizmo-fill)"
                                strokeWidth={handleUnit * 0.22}
                                className="cursor-grab"
                                onMouseDown={(e) => {
                                  if (e.button === 2) return;
                                  e.stopPropagation();
                                  onSelectNodeIndex(idx);
                                  setDragSession({
                                    kind: 'drag-handle',
                                    layerId: selectedLayer.id,
                                    cmdIdx: idx,
                                    handle: 'cp2',
                                    cmds: selectedPathCommands,
                                  });
                                }}
                              />
                            </>
                          )}
                        </g>
                      );
                    })}

                    {/* Anchor Points */}
                    {selectedPathCommands.map((cmd, idx) => {
                      if (cmd.type === 'Z' || cmd.x === undefined || cmd.y === undefined) return null;
                      const ptW = toWorld({ x: cmd.x, y: cmd.y });
                      const isSel = selectedNodeIndex === idx;
                      const mode = cmd.handleMode ?? 'corner';
                      const r = isSel ? handleUnit * 0.92 : handleUnit * 0.68;

                      const onAnchorDown = (e: React.MouseEvent) => {
                        if (e.button === 2) return;
                        e.stopPropagation();
                        onSelectNodeIndex(idx);
                        setDragSession({
                          kind: 'drag-node',
                          layerId: selectedLayer.id,
                          nodeIdx: idx,
                          cmds: selectedPathCommands,
                        });
                      };

                      const onAnchorContextMenu = (e: React.MouseEvent) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onSelectNodeIndex(idx);
                        const pt = clientToSvgPointRaw(e.clientX, e.clientY);
                        onContextMenuNode?.({
                          clientX: e.clientX,
                          clientY: e.clientY,
                          layerId: selectedLayer.id,
                          nodeIndex: idx,
                          svgX: pt.x,
                          svgY: pt.y,
                        });
                      };

                      const onAnchorDblClick = (e: React.MouseEvent) => {
                        e.stopPropagation();
                        const toggled = toggleNodeHandleMode(selectedPathCommands, idx);
                        onUpdatePathCommands(selectedLayer.id, toggled, true);
                      };

                      if (mode === 'smooth') {
                        return (
                          <circle
                            key={`a-${cmd.id}`}
                            data-testid={`path-node-${idx}`}
                            cx={ptW.x}
                            cy={ptW.y}
                            r={r}
                            fill={isSel ? 'var(--ui-gizmo-stroke)' : 'var(--ui-gizmo-fill)'}
                            stroke={isSel ? 'var(--ui-gizmo-fill)' : 'var(--ui-gizmo-stroke)'}
                            strokeWidth={handleUnit * 0.28}
                            className="cursor-move"
                            onMouseDown={onAnchorDown}
                            onContextMenu={onAnchorContextMenu}
                            onDoubleClick={onAnchorDblClick}
                          />
                        );
                      }

                      return (
                        <rect
                          key={`a-${cmd.id}`}
                          data-testid={`path-node-${idx}`}
                          x={ptW.x - r}
                          y={ptW.y - r}
                          width={r * 2}
                          height={r * 2}
                          transform={mode === 'asymmetric' ? `rotate(45 ${ptW.x} ${ptW.y})` : undefined}
                          fill={isSel ? 'var(--ui-gizmo-stroke)' : 'var(--ui-gizmo-fill)'}
                          stroke={isSel ? 'var(--ui-gizmo-fill)' : 'var(--ui-gizmo-stroke)'}
                          strokeWidth={handleUnit * 0.28}
                          className="cursor-move"
                          onMouseDown={onAnchorDown}
                          onContextMenu={onAnchorContextMenu}
                          onDoubleClick={onAnchorDblClick}
                        />
                      );
                    })}
                  </g>
                  );
                })()}
              </svg>

              {/* Discrete bottom-right Artboard Resize Handle (visible when no layer is selected) */}
              {selectedLayerIds.length === 0 && (
                <button
                  type="button"
                  data-testid="canvas-resize-handle"
                  aria-label="Redimensionar área del lienzo arrastrando"
                  title="Arrastra para redimensionar el lienzo (Shift mantiene proporción)"
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    const pxPerUnitX = (frameDimensions.w * zoom) / Math.max(1, vb.width);
                    const pxPerUnitY = (frameDimensions.h * zoom) / Math.max(1, vb.height);
                    setDragSession({
                      kind: 'resize-canvas',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origWidth: Math.round(vb.width),
                      origHeight: Math.round(vb.height),
                      curWidth: Math.round(vb.width),
                      curHeight: Math.round(vb.height),
                      pxPerUnitX,
                      pxPerUnitY,
                    });
                  }}
                  className="absolute -right-2 -bottom-2 z-[6] w-3.5 h-3.5 rounded-sm bg-[var(--ui-surface)] border border-[var(--ui-accent)] hover:bg-[var(--ui-accent)] transition-colors cursor-nwse-resize shadow-md"
                />
              )}

              {/* Live Readout Badge while dragging artboard resize handle */}
              {dragSession?.kind === 'resize-canvas' && (
                <div
                  data-testid="canvas-resize-live-readout"
                  className="absolute -bottom-8 right-0 z-[7] px-2 py-0.5 rounded bg-[var(--ui-surface-subtle)] border border-[var(--ui-accent)] text-[11px] tabular-nums text-[var(--ui-fg)] shadow-lg pointer-events-none whitespace-nowrap"
                >
                  {dragSession.curWidth} × {dragSession.curHeight} px
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Path Trim Simulator Bar */}
      <div className="h-11 shrink-0 bg-[var(--ui-surface)] border-t border-[var(--ui-border)] px-3 flex items-center justify-between gap-2.5 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPlayingTrim((p) => !p)}
            aria-label={isPlayingTrim ? 'Pausar simulación Path Trim' : 'Reproducir simulación Path Trim'}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] text-[var(--ui-fg)] text-[11px] font-medium cursor-pointer whitespace-nowrap"
          >
            {isPlayingTrim ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlayingTrim ? 'Pausar' : 'Simular Draw'}</span>
          </button>

          <button
            type="button"
            aria-label="Restablecer Path Trim"
            onClick={() => {
              setIsPlayingTrim(false);
              setTrimPlayProgress(null);
              onTrimChange({ trimStart: 0, trimEnd: 100 });
            }}
            className="p-1.5 rounded text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] hover:bg-[var(--ui-active-bg)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-3 flex-1 min-w-0 max-w-xl">
          <div className="flex items-center gap-1.5 flex-1 min-w-[100px]">
            <label htmlFor="trim-start-range" className="text-[11px] text-[var(--ui-fg-muted)]">
              start
            </label>
            <input
              id="trim-start-range"
              type="range"
              min={0}
              max={95}
              value={trimStart}
              onChange={(e) => {
                const nextStart = Number(e.target.value);
                onTrimChange({ trimStart: nextStart, trimEnd: Math.max(nextStart + 5, trimEnd) });
              }}
              className="w-full accent-[var(--ui-accent)] cursor-pointer"
            />
            <span className="text-[11px] tabular-nums text-[var(--ui-fg)] w-8 text-right">
              {trimStart}%
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-1 min-w-[100px]">
            <label htmlFor="trim-end-range" className="text-[11px] text-[var(--ui-fg-muted)]">
              end
            </label>
            <input
              id="trim-end-range"
              type="range"
              min={5}
              max={100}
              value={trimEnd}
              onChange={(e) => {
                const nextEnd = Number(e.target.value);
                onTrimChange({ trimEnd: nextEnd, trimStart: Math.min(trimStart, nextEnd - 5) });
              }}
              className="w-full accent-[var(--ui-accent)] cursor-pointer"
            />
            <span className="text-[11px] tabular-nums text-[var(--ui-fg)] w-9 text-right">
              {Math.round(trimPlayProgress !== null ? trimPlayProgress : trimEnd)}%
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <label htmlFor="trim-duration-input" className="text-[11px] text-[var(--ui-fg-muted)]">
              dur
            </label>
            <input
              id="trim-duration-input"
              type="number"
              min={0.2}
              max={10}
              step={0.1}
              value={trimDuration}
              onChange={(e) =>
                onTrimChange({
                  trimDuration: Math.max(0.2, Math.min(10, Number(e.target.value) || 1.2)),
                })
              }
              className="w-13 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-0.5 text-[11px] tabular-nums text-[var(--ui-fg)]"
            />
            <span className="text-[11px] text-[var(--ui-fg-muted)]">s</span>
          </div>
        </div>

        <div className="hidden xl:flex items-center gap-1.5 text-[11px] tabular-nums text-[var(--ui-fg-muted)] shrink-0">
          {selectedLayer?.locked && <Lock className="w-3 h-3 text-[var(--ui-fg)]" />}
          <CircleDot className="w-3 h-3 text-[var(--ui-fg)]" aria-hidden="true" />
          <span>
            {pathSegmentCount} {pathSegmentCount === 1 ? 'trazo' : 'trazos'}
          </span>
          <span aria-hidden="true">·</span>
          <span>L={Math.round(totalPathLength)}</span>
        </div>
      </div>
    </main>
  );
}
