/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { writeGradient, type FillGradient } from './engine/gradientFill';
import { toCleanSvg } from './engine/cleanExport';
import { editorOrigins, hostWindow, isFromHost, postToHost } from './bridge';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  ClipboardPaste,
  Scissors,
  Trash2,
  Layers,
  Group,
  Ungroup,
  SquaresIntersect,
  SquaresSubtract,
  SquaresUnite,
  CornerDownRight,
  Sparkles,
  FlipHorizontal2,
  FlipVertical2,
  Crosshair,
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  ArrowUpToLine,
  ArrowUp,
  ArrowDown,
  ArrowDownToLine,
  Square,
  Circle,
  Minus,
  Type,
  Maximize2,
  Crop,
  FilePlus2,
  PlusCircle,
  Spline,
  Ruler,
  ScanLine,
  Magnet,
  Grid,
  ZoomIn,
} from 'lucide-react';
import type {
  AuditReport,
  CanvasBackdrop,
  EditorTool,
  IconConfig,
  LangCode,
  LeftStudioTab,
  LetteringConfig,
  OimExportMetadata,
  OimPluginCommitMessage,
  OimStudioBridgeAPI,
  PipelineOptions,
  PipelineResult,
  RightPanelTab,
  TextureConfig,
} from './types/oim';
import {
  DEFAULT_PIPELINE_OPTIONS,
  auditSvgForOim,
  buildOimBatchDesignPayload,
  buildOimExportPayload,
  estimateDeflateBase64Bytes,
  hardenSvgFiltersForSafari,
  runSvgSecurityPipeline,
  validateOimAccessibility,
} from './engine/svgPipeline';
import {
  measureSvgTotalPathLength,
  rasterizeSvgToPng,
} from './engine/domSvgUtils';
import { BUNDLED_WOFF_URLS } from './engine/bundledFontUrls';
import {
  BUILTIN_AND_CDN_FONTS,
  loadFontById,
  registerBundledFontUrls,
  registerUploadedFont,
  type FontCatalogEntry,
} from './engine/fontCatalog';
import {
  DEFAULT_LETTERING_CONFIG,
  letteringText,
  generateAllLanguagesLettering,
  generateExpandedGlyphLetteringSvg,
  generateVectorLetteringSvg,
} from './engine/letteringGenerator';
import {
  DEFAULT_ICON_CONFIG,
  generateParametricIconSvg,
} from './engine/iconGenerator';
import {
  DEFAULT_TEXTURE_CONFIG,
  injectTextureIntoSvg,
} from './engine/textureGenerator';
import { repeatLayer, type RepeatOptions } from '@oim-media/svg-studio';
import { combineLayers, combineProblem, type CombineOp } from '@oim-media/svg-studio/boolean';
import {
  alignLayersToCanvas,
  bakeLayerTransform,
  cloneLayersForClipboard,
  computeDocumentContentBBox,
  computeLayerBBox,
  convertLayerToPath,
  createLayerId,
  createNewDocument,
  deleteLayerFromTree,
  duplicateLayerInTree,
  extractDefsPathMap,
  findLayerById,
  flattenAllLayers,
  flipLayersInTree,
  groupLayersInTree,
  hydrateDocumentFromSvg,
  normalizeDocumentCanonical,
  pasteClipboardLayers,
  reorderLayerExtremeInTree,
  reorderLayerInTree,
  resizeCanvasDocument,
  serializeDocumentToSvg,
  shiftDocumentGeometry,
  ungroupLayerInTree,
  updateLayerInTree,
  type SvgDocument,
  type SvgGlobalAttributes,
  type SvgLayerNode,
} from './engine/svgDocumentModel';
import {
  findCanvasPreset,
  type NewDocumentOptions,
  type ResizeCanvasOptions,
} from './engine/canvasPresets';
import {
  convertSegmentType,
  deletePathNode,
  insertNodeOnSegment,
  isSubpathClosed,
  parsePathToCommands,
  roundCoord,
  serializeCommandsToPath,
  setNodeHandleMode,
  toggleSubpathClosed,
  type EditablePathCommand,
} from './engine/pathEditor';
import {
  buildOimSvgCommitMessage,
  executeBridgeCommand,
  parseOimSvgLoadMessage,
  type BridgeCommandRequest,
} from './engine/externalBridge';
import { AboutDialog } from './components/AboutDialog';
import { TopBar } from './components/TopBar';
import { LeftStudioPanel } from './components/LeftStudioPanel';
import { VectorCanvas } from './components/VectorCanvas';
import { RightInspectorPanel } from './components/RightInspectorPanel';
import { ExportOimModal } from './components/ExportOimModal';
import { NewDocumentModal } from './components/NewDocumentModal';
import { ContextMenu, type ContextMenuEntry } from './components/ContextMenu';
import {
  applyThemeToDocument,
  persistTheme,
  readStoredTheme,
  toggleUiTheme,
  type UiTheme,
} from './engine/theme';
import {
  applyUiLocaleToDocument,
  persistUiLocale,
  UI_COPY,
  readStoredUiLocale,
  type UiLocale,
} from './engine/uiLocale';

registerBundledFontUrls(BUNDLED_WOFF_URLS);

// The app opens on a blank 512 × 512 canvas; the new-document dialog picks the real one.
const BOOTSTRAP_DOC = createNewDocument({});
const BOOTSTRAP_SVG = serializeDocumentToSvg(BOOTSTRAP_DOC);
const INITIAL_AUDIT: AuditReport = auditSvgForOim(
  BOOTSTRAP_SVG,
  BOOTSTRAP_SVG.length,
  Math.round(BOOTSTRAP_SVG.length * 0.25),
  [],
  ''
);

const DEFAULT_EXPORT_META: OimExportMetadata = {
  id: 'svg-asset',
  projectId: '<PROJECT_UUID>',
  isOutline: false,
  x: 100,
  y: 100,
  width: 512,
  height: 140,
  fillColor: 'transparent',
  strokeColor: '#e8ff00',
  strokeWidth: 2,
  fillColorRole: 'none',
  strokeColorRole: 'outline',
  trimStart: 0,
  trimEnd: 100,
  trimDuration: 1.2,
  decorative: false,
  alt: {},
};

function detectPluginMode(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'plugin' || params.get('from') === 'oim') return true;
  if (params.get('standalone') === '1') return false;
  try {
    return (
      window.self !== window.top &&
      typeof document !== 'undefined' &&
      /^https:\/\/([a-z0-9-]+\.)?oim\.media(\/|$)/i.test(document.referrer || '')
    );
  } catch {
    return false;
  }
}

interface HistoryState {
  past: SvgDocument[];
  present: SvgDocument;
  future: SvgDocument[];
}

export default function App() {
  const [isPluginMode, setIsPluginMode] = useState<boolean>(() => detectPluginMode());
  const [loadedLayerId, setLoadedLayerId] = useState<string | null>(null);
  const pluginHostOriginRef = useRef<string | null>(null);
  const [uiTheme, setUiTheme] = useState<UiTheme>(() => readStoredTheme());
  const [uiLocale, setUiLocale] = useState<UiLocale>(() => readStoredUiLocale());

  useEffect(() => {
    applyThemeToDocument(uiTheme);
    persistTheme(uiTheme);
  }, [uiTheme]);

  useEffect(() => {
    applyUiLocaleToDocument(uiLocale);
    persistUiLocale(uiLocale);
  }, [uiLocale]);

  const handleToggleTheme = useCallback(() => {
    setUiTheme((prev) => toggleUiTheme(prev));
  }, []);

  // Studio UI Navigation
  const [leftTab, setLeftTab] = useState<LeftStudioTab>('layers');
  const [createSubTab, setCreateSubTab] = useState<'lettering' | 'icons' | 'textures'>('lettering');
  const [rightTab, setRightTab] = useState<RightPanelTab>('inspector');
  const [activeTool, setActiveTool] = useState<EditorTool>('select');

  // Canvas Display Preferences
  const [backdrop, setBackdrop] = useState<CanvasBackdrop>('checkerboard');
  const [showRulers, setShowRulers] = useState(true);
  const [showSafeGuides, setShowSafeGuides] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [snapGridStep, setSnapGridStep] = useState<number>(4);
  const [fitTrigger, setFitTrigger] = useState<number>(0);
  const [zoom100Trigger, setZoom100Trigger] = useState<number>(0);

  // Editable Vector Document + Undo/Redo History
  const [history, setHistory] = useState<HistoryState>({
    past: [],
    present: BOOTSTRAP_DOC,
    future: [],
  });
  const doc = history.present;
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>([]);
  const [selectedNodeIndex, setSelectedNodeIndex] = useState<number | null>(null);
  const [clipboardLayers, setClipboardLayers] = useState<SvgLayerNode[]>([]);

  // Generator Module States
  const [fontCatalog, setFontCatalog] = useState<FontCatalogEntry[]>(BUILTIN_AND_CDN_FONTS);
  const [fontWarning, setFontWarning] = useState<string | null>(null);
  const [lettering, setLettering] = useState<LetteringConfig>(DEFAULT_LETTERING_CONFIG);
  const [iconConfig, setIconConfig] = useState<IconConfig>(DEFAULT_ICON_CONFIG);
  const [textureConfig, setTextureConfig] = useState<TextureConfig>(DEFAULT_TEXTURE_CONFIG);
  const [pipelineOptions, setPipelineOptions] = useState<PipelineOptions>(DEFAULT_PIPELINE_OPTIONS);

  // Synced SVG XML, Multilang Pack, Audit & Telemetry
  const [activeSvgXml, setActiveSvgXml] = useState<string>(BOOTSTRAP_SVG);
  const [rawXmlDraft, setRawXmlDraft] = useState<string>(BOOTSTRAP_SVG);
  const [svgRawXmlByLang, setSvgRawXmlByLang] = useState<Partial<Record<LangCode, string>>>({});
  const [activePreviewLang, setActivePreviewLang] = useState<LangCode>('es');
  const [audit, setAudit] = useState<AuditReport>(INITIAL_AUDIT);
  const [pipelineBlockedError, setPipelineBlockedError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [pathMetrics, setPathMetrics] = useState({ totalLength: 0, segmentCount: 0 });
  const [edgeWarnings, setEdgeWarnings] = useState<string[]>([]);

  // Export, Vectorizer, New Document, Canvas Size & Context Menu states
  const [exportMeta, setExportMeta] = useState<OimExportMetadata>(DEFAULT_EXPORT_META);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  // Opened on its own, it starts by asking what to create; from the editor, the layer comes instead.
  const [newDocumentModalOpen, setNewDocumentModalOpen] = useState(() => hostWindow(window) === null);
  const [canvasSizePopoverOpen, setCanvasSizePopoverOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<
    | null
    | {
        kind: 'layer';
        x: number;
        y: number;
        layerId: string;
        svgX?: number;
        svgY?: number;
      }
    | {
        kind: 'node';
        x: number;
        y: number;
        layerId: string;
        nodeIndex: number;
        segmentIndex?: number;
        segmentT?: number;
        svgX?: number;
        svgY?: number;
      }
    | {
        kind: 'canvas';
        x: number;
        y: number;
        svgX: number;
        svgY: number;
      }
  >(null);
  const [allowedOrigins] = useState<string[]>(() => editorOrigins(import.meta.env.DEV));

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Ref for latest values inside bridge / plugin / keyboard / undo handlers
  const latestStateRef = useRef({
    history,
    doc,
    activeSvgXml,
    svgRawXmlByLang,
    audit,
    lettering,
    iconConfig,
    textureConfig,
    pipelineOptions,
    exportMeta,
    selectedLayerIds,
    activeTool,
    fontCatalog,
    clipboardLayers,
    loadedLayerId,
  });
  latestStateRef.current = {
    history,
    doc,
    activeSvgXml,
    svgRawXmlByLang,
    audit,
    lettering,
    iconConfig,
    textureConfig,
    pipelineOptions,
    exportMeta,
    selectedLayerIds,
    activeTool,
    fontCatalog,
    clipboardLayers,
    loadedLayerId,
  };

  const auditTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (auditTimerRef.current) clearTimeout(auditTimerRef.current);
    };
  }, []);

  // Sync serialized XML + live audit whenever document changes interactively
  const syncXmlAndAuditFromDoc = useCallback(
    async (
      nextDoc: SvgDocument,
      rawBytesOverride?: number,
      options?: { deferAudit?: boolean }
    ) => {
      const xml = serializeDocumentToSvg(nextDoc, {
        decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        includeCanonicalPivot: true,
      });
      latestStateRef.current.doc = nextDoc;
      latestStateRef.current.activeSvgXml = xml;
      setActiveSvgXml((prev) => (prev === xml ? prev : xml));
      setRawXmlDraft((prev) => (prev === xml ? prev : xml));
      setPipelineBlockedError((prev) => (prev === null ? prev : null));

      const nextW = Math.max(16, Math.round(nextDoc.global.viewBox.width));
      const nextH = Math.max(16, Math.round(nextDoc.global.viewBox.height));
      setExportMeta((prev) =>
        prev.width === nextW && prev.height === nextH
          ? prev
          : { ...prev, width: nextW, height: nextH }
      );

      const seq = ++syncSeqRef.current;
      const runAudit = async () => {
        const deflateB64 = await estimateDeflateBase64Bytes(xml);
        if (seq !== syncSeqRef.current) return latestStateRef.current.audit;
        const rawLen = rawBytesOverride ?? new TextEncoder().encode(xml).length;
        const nextAudit = auditSvgForOim(xml, rawLen, deflateB64, [], '');
        latestStateRef.current.audit = nextAudit;
        setAudit(nextAudit);
        return nextAudit;
      };

      if (auditTimerRef.current) {
        clearTimeout(auditTimerRef.current);
        auditTimerRef.current = null;
      }

      if (options?.deferAudit) {
        auditTimerRef.current = setTimeout(() => {
          auditTimerRef.current = null;
          void runAudit();
        }, 180);
        return { xml, audit: latestStateRef.current.audit };
      }

      const nextAudit = await runAudit();
      return { xml, audit: nextAudit };
    },
    []
  );

  // Commit a document mutation (with optional Undo history push)
  const applyDocMutation = useCallback(
    (updater: (prev: SvgDocument) => SvgDocument, commitHistory = true) => {
      const curHistory = latestStateRef.current.history;
      const nextDoc = updater(latestStateRef.current.doc);
      const nextHistory: HistoryState = commitHistory
        ? {
            past: [...curHistory.past.slice(-39), curHistory.present],
            present: nextDoc,
            future: [],
          }
        : {
            ...curHistory,
            present: nextDoc,
          };
      latestStateRef.current.history = nextHistory;
      latestStateRef.current.doc = nextDoc;
      setHistory(nextHistory);
      void syncXmlAndAuditFromDoc(nextDoc, undefined, { deferAudit: !commitHistory });
      return nextDoc;
    },
    [syncXmlAndAuditFromDoc]
  );

  const handleUndo = useCallback(() => {
    const h = latestStateRef.current.history;
    if (h.past.length === 0) return;
    const prevDoc = h.past[h.past.length - 1];
    const nextHistory: HistoryState = {
      past: h.past.slice(0, -1),
      present: prevDoc,
      future: [h.present, ...h.future.slice(0, 39)],
    };
    latestStateRef.current.history = nextHistory;
    latestStateRef.current.doc = prevDoc;
    setHistory(nextHistory);
    setSelectedNodeIndex(null);
    void syncXmlAndAuditFromDoc(prevDoc);
  }, [syncXmlAndAuditFromDoc]);

  const handleRedo = useCallback(() => {
    const h = latestStateRef.current.history;
    if (h.future.length === 0) return;
    const nextDoc = h.future[0];
    const nextHistory: HistoryState = {
      past: [...h.past.slice(-39), h.present],
      present: nextDoc,
      future: h.future.slice(1),
    };
    latestStateRef.current.history = nextHistory;
    latestStateRef.current.doc = nextDoc;
    setHistory(nextHistory);
    setSelectedNodeIndex(null);
    void syncXmlAndAuditFromDoc(nextDoc);
  }, [syncXmlAndAuditFromDoc]);

  // Run full 4-stage security pipeline on external/generated XML and hydrate into editable SvgDocument
  const ingestRawSvg = useCallback(
    async (
      rawXml: string,
      optsOverride?: Partial<PipelineOptions>,
      options?: { commitHistory?: boolean; preserveSelection?: boolean; selectFirstPath?: boolean }
    ): Promise<PipelineResult> => {
      const mergedOpts: PipelineOptions = {
        ...latestStateRef.current.pipelineOptions,
        ...optsOverride,
      };
      const result = await runSvgSecurityPipeline(rawXml, mergedOpts);
      if (!result.ok) {
        setPipelineBlockedError(result.blockedReason ?? 'SVG bloqueado por el guardia de seguridad.');
        setAudit(result.audit);
        return result;
      }

      let hydrated: SvgDocument;
      try {
        hydrated = hydrateDocumentFromSvg(result.optimizedXml);
      } catch (err) {
        // The engine refuses what OIM cannot draw; say why instead of failing silently.
        const reason = err instanceof Error ? err.message : String(err);
        setPipelineBlockedError(reason);
        showToast(reason);
        setAudit(result.audit);
        return { ...result, ok: false, blockedReason: reason };
      }
      setPipelineBlockedError(null);
      const curHistory = latestStateRef.current.history;
      const nextHistory: HistoryState = {
        past: options?.commitHistory === false ? curHistory.past : [...curHistory.past.slice(-39), curHistory.present],
        present: hydrated,
        future: [],
      };
      latestStateRef.current.history = nextHistory;
      latestStateRef.current.doc = hydrated;
      latestStateRef.current.activeSvgXml = result.optimizedXml;
      latestStateRef.current.audit = result.audit;

      setHistory(nextHistory);
      setActiveSvgXml((prev) => (prev === result.optimizedXml ? prev : result.optimizedXml));
      setRawXmlDraft((prev) => (prev === result.optimizedXml ? prev : result.optimizedXml));
      setAudit(result.audit);

      if (options?.selectFirstPath) {
        const firstPath = flattenAllLayers(hydrated.layers).find((l) => l.kind === 'path');
        setSelectedLayerIds(firstPath ? [firstPath.id] : []);
      } else if (!options?.preserveSelection) {
        setSelectedLayerIds((prev) => (prev.length === 0 ? prev : []));
      }
      setSelectedNodeIndex((prev) => (prev === null ? prev : null));

      if (result.audit.viewBox) {
        const nextW = Math.max(16, Math.round(result.audit.viewBox.width));
        const nextH = Math.max(16, Math.round(result.audit.viewBox.height));
        setExportMeta((prev) =>
          prev.width === nextW && prev.height === nextH
            ? prev
            : { ...prev, width: nextW, height: nextH }
        );
      }
      return result;
    },
    [showToast]
  );

  // Measure real SVG path lengths & edge margins when activeSvgXml updates (debounced during rapid drags)
  useEffect(() => {
    let cancelled = false;
    const measureTimer = setTimeout(() => {
      if (cancelled) return;
      const measured = measureSvgTotalPathLength(activeSvgXml);
      setPathMetrics((prev) =>
        prev.totalLength === measured.totalLength && prev.segmentCount === measured.segmentCount
          ? prev
          : measured
      );
    }, 60);

    const rasterTimer = setTimeout(() => {
      rasterizeSvgToPng(activeSvgXml, 320, 180, 'dark')
        .then((res) => {
          if (cancelled) return;
          setEdgeWarnings((prev) =>
            prev.length === res.edgeWarnings.length &&
            prev.every((w, i) => w === res.edgeWarnings[i])
              ? prev
              : res.edgeWarnings
          );
        })
        .catch(() => {
          // ignore
        });
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(measureTimer);
      clearTimeout(rasterTimer);
    };
  }, [activeSvgXml]);

  // Helper to regenerate lettering with real opentype.js WOFF font
  const runLetteringRebuild = useCallback(
    async (
      nextLettering: LetteringConfig,
      nextTexture: TextureConfig = latestStateRef.current.textureConfig,
      expandedGlyphs = false
    ) => {
      const loaded = await loadFontById(nextLettering.fontId, latestStateRef.current.fontCatalog);
      setFontWarning(loaded.warning ?? null);
      const activeText = letteringText(nextLettering, nextLettering.activeLang);
      // Nothing written yet: a change of font or color must not draw on the canvas.
      if (!activeText) return;

      const generated = expandedGlyphs
        ? generateExpandedGlyphLetteringSvg(activeText, loaded.font, nextLettering, nextTexture)
        : generateVectorLetteringSvg(activeText, loaded.font, nextLettering, nextTexture);

      await ingestRawSvg(
        generated,
        { enablePrefixIds: !expandedGlyphs && latestStateRef.current.pipelineOptions.enablePrefixIds },
        { commitHistory: true, selectFirstPath: expandedGlyphs }
      );
      setExportMeta((prev) => (prev.isOutline === false ? prev : { ...prev, isOutline: false }));
    },
    [ingestRawSvg]
  );


  // ==================== NEW DOCUMENT, CANVAS RESIZE & CLIPBOARD ====================

  const handleCreateNewDocument = useCallback(
    async (options: NewDocumentOptions = {}) => {
      const preset = findCanvasPreset(options.preset);
      const startMode = options.startMode ?? 'empty';

      if (options.backdrop) {
        setBackdrop(options.backdrop);
      }

      if (preset?.recommendedSnap) {
        setSnapToGrid(true);
        setSnapGridStep(preset.recommendedGridStep ?? 1);
      } else {
        setSnapGridStep(4);
      }

      setSvgRawXmlByLang({});
      setTextureConfig(DEFAULT_TEXTURE_CONFIG);
      setSelectedLayerIds([]);
      setSelectedNodeIndex(null);
      setContextMenu(null);
      setCanvasSizePopoverOpen(false);

      if (startMode === 'sample_lettering') {
        const sample: LetteringConfig = {
          ...DEFAULT_LETTERING_CONFIG,
          textsByLang: { ...DEFAULT_LETTERING_CONFIG.textsByLang, es: 'Tu texto', en: 'Your text' },
        };
        setLettering(sample);
        const loaded = await loadFontById(
          sample.fontId,
          latestStateRef.current.fontCatalog
        );
        const generated = generateVectorLetteringSvg(
          letteringText(sample, sample.activeLang),
          loaded.font,
          sample
        );
        const res = await runSvgSecurityPipeline(generated, {
          ...latestStateRef.current.pipelineOptions,
          enablePrefixIds: false,
        });
        const hydrated = hydrateDocumentFromSvg(res.ok ? res.optimizedXml : generated);
        const resetHistory: HistoryState = { past: [], present: hydrated, future: [] };
        latestStateRef.current.history = resetHistory;
        latestStateRef.current.doc = hydrated;
        setHistory(resetHistory);
        await syncXmlAndAuditFromDoc(hydrated);
        setExportMeta((prev) => ({
          ...prev,
          id: (options.id || '').trim() || 'svg-asset',
          isOutline: false,
        }));
        setFitTrigger((n) => n + 1);
        showToast('Nuevo documento creado con un titular de ejemplo.');
        return hydrated;
      }

      if (startMode === 'sample_icon') {
        const generated = generateParametricIconSvg(DEFAULT_ICON_CONFIG);
        const res = await runSvgSecurityPipeline(generated, {
          ...latestStateRef.current.pipelineOptions,
          enablePrefixIds: false,
        });
        const hydrated = hydrateDocumentFromSvg(res.ok ? res.optimizedXml : generated);
        const resetHistory: HistoryState = { past: [], present: hydrated, future: [] };
        latestStateRef.current.history = resetHistory;
        latestStateRef.current.doc = hydrated;
        setHistory(resetHistory);
        await syncXmlAndAuditFromDoc(hydrated);
        setExportMeta((prev) => ({
          ...prev,
          id: (options.id || '').trim() || 'oim-icon-outline',
          isOutline: true,
        }));
        setFitTrigger((n) => n + 1);
        showToast('Nuevo documento creado con ejemplo Icono Outline.');
        return hydrated;
      }

      const freshDoc = createNewDocument(options);
      const resetHistory: HistoryState = { past: [], present: freshDoc, future: [] };
      latestStateRef.current.history = resetHistory;
      latestStateRef.current.doc = freshDoc;
      setHistory(resetHistory);
      await syncXmlAndAuditFromDoc(freshDoc);
      setExportMeta((prev) => ({
        ...prev,
        id: freshDoc.global.id,
        isOutline: startMode === 'outline_template',
        width: freshDoc.global.viewBox.width,
        height: freshDoc.global.viewBox.height,
      }));
      setActiveTool('select');
      setFitTrigger((n) => n + 1);
      showToast(
        `Nuevo lienzo ${freshDoc.global.viewBox.width} × ${freshDoc.global.viewBox.height} px listo (0 capas).`
      );
      return freshDoc;
    },
    [showToast, syncXmlAndAuditFromDoc]
  );

  const handleResizeCanvas = useCallback(
    (options: ResizeCanvasOptions) => {
      const nextDoc = applyDocMutation(
        (prev) =>
          resizeCanvasDocument(prev, {
            ...options,
            decimalPrecision:
              options.decimalPrecision ?? latestStateRef.current.pipelineOptions.decimalPrecision,
          }),
        true
      );
      setFitTrigger((n) => n + 1);
      const vb = nextDoc.global.viewBox;
      showToast(
        `Lienzo redimensionado a ${vb.width} × ${vb.height} px (${
          options.mode === 'scale' ? 'contenido escalado' : 'área ajustada'
        }).`
      );
      return nextDoc;
    },
    [applyDocMutation, showToast]
  );

  const handleCopySelected = useCallback(
    (explicitIds?: string[]) => {
      const ids = explicitIds ?? latestStateRef.current.selectedLayerIds;
      if (ids.length === 0) return;
      const cloned = cloneLayersForClipboard(latestStateRef.current.doc.layers, ids);
      if (cloned.length > 0) {
        setClipboardLayers(cloned);
        latestStateRef.current.clipboardLayers = cloned;
        showToast(
          cloned.length === 1
            ? `Capa "${cloned[0].name}" copiada.`
            : `${cloned.length} capas copiadas.`
        );
      }
    },
    [showToast]
  );

  const handleCutSelected = useCallback(
    (explicitIds?: string[]) => {
      const ids = explicitIds ?? latestStateRef.current.selectedLayerIds;
      if (ids.length === 0) return;
      const cloned = cloneLayersForClipboard(latestStateRef.current.doc.layers, ids);
      if (cloned.length === 0) return;
      setClipboardLayers(cloned);
      latestStateRef.current.clipboardLayers = cloned;
      applyDocMutation((prev) => {
        let layers = prev.layers;
        for (const id of ids) layers = deleteLayerFromTree(layers, id);
        return { ...prev, layers };
      }, true);
      setSelectedLayerIds([]);
      setSelectedNodeIndex(null);
      showToast(
        cloned.length === 1
          ? `Capa "${cloned[0].name}" cortada.`
          : `${cloned.length} capas cortadas.`
      );
    },
    [applyDocMutation, showToast]
  );

  const handlePasteClipboard = useCallback(
    (targetPos?: { x: number; y: number }) => {
      const clip = latestStateRef.current.clipboardLayers;
      if (clip.length === 0) return;
      let pastedIds: string[] = [];
      applyDocMutation((prev) => {
        const defsMap = extractDefsPathMap(prev.defsXml);
        const res = pasteClipboardLayers(
          prev.layers,
          clip,
          defsMap,
          targetPos,
          latestStateRef.current.pipelineOptions.decimalPrecision
        );
        pastedIds = res.pastedIds;
        return { ...prev, layers: res.layers };
      }, true);
      if (pastedIds.length > 0) {
        setSelectedLayerIds(pastedIds);
        setSelectedNodeIndex(null);
      }
      showToast(
        pastedIds.length === 1 ? 'Capa pegada en el lienzo.' : `${pastedIds.length} capas pegadas.`
      );
    },
    [applyDocMutation, showToast]
  );

  const handleDuplicateSelected = useCallback(
    (explicitIds?: string[]) => {
      const ids = explicitIds ?? latestStateRef.current.selectedLayerIds;
      if (ids.length === 0) return;
      const newIds: string[] = [];
      applyDocMutation((prev) => {
        let layers = prev.layers;
        for (const id of ids) {
          const res = duplicateLayerInTree(layers, id);
          layers = res.layers;
          if (res.clonedId) newIds.push(res.clonedId);
        }
        return { ...prev, layers };
      }, true);
      if (newIds.length > 0) {
        setSelectedLayerIds(newIds);
        setSelectedNodeIndex(null);
      }
    },
    [applyDocMutation]
  );

  const handleReorderLayerExtreme = useCallback(
    (id: string, position: 'front' | 'back') => {
      applyDocMutation(
        (prev) => ({
          ...prev,
          layers: reorderLayerExtremeInTree(prev.layers, id, position),
        }),
        true
      );
    },
    [applyDocMutation]
  );

  const handleFlipLayers = useCallback(
    (ids: string[], axis: 'h' | 'v') => {
      if (ids.length === 0) return;
      applyDocMutation((prev) => {
        const defsMap = extractDefsPathMap(prev.defsXml);
        return {
          ...prev,
          layers: flipLayersInTree(
            prev.layers,
            ids,
            axis,
            defsMap,
            latestStateRef.current.pipelineOptions.decimalPrecision
          ),
        };
      }, true);
    },
    [applyDocMutation]
  );

  const handleAlignLayersToCanvas = useCallback(
    (ids: string[], mode: 'center-h' | 'center-v') => {
      if (ids.length === 0) return;
      applyDocMutation(
        (prev) =>
          alignLayersToCanvas(
            prev,
            ids,
            mode,
            latestStateRef.current.pipelineOptions.decimalPrecision
          ),
        true
      );
    },
    [applyDocMutation]
  );

  const handleInsertShapeAt = useCallback(
    (shape: 'rect' | 'ellipse' | 'line', svgX: number, svgY: number) => {
      const vb = latestStateRef.current.doc.global.viewBox;
      const minSide = Math.min(vb.width, vb.height);
      const baseSize = Math.max(4, Math.round(minSide * 0.35));
      const strokeW =
        latestStateRef.current.doc.global.strokeWidth ||
        (minSide <= 32 ? '1.5' : minSide <= 96 ? '2' : '2.5');
      const isOutlineDoc = latestStateRef.current.doc.global.fill === 'none';

      if (shape === 'rect') {
        const id = createLayerId('rect');
        const w = baseSize;
        const h = baseSize;
        const x = roundCoord(svgX - w / 2, 1);
        const y = roundCoord(svgY - h / 2, 1);
        const layer: SvgLayerNode = {
          id,
          kind: 'rect',
          name: 'Rectángulo',
          visible: true,
          locked: false,
          x,
          y,
          width: w,
          height: h,
          rx: 0,
          tx: 0,
          ty: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          pivot: { x: roundCoord(svgX, 1), y: roundCoord(svgY, 1) },
          fill: isOutlineDoc ? 'none' : '#38BDF8',
          fillOpacity: isOutlineDoc ? undefined : '0.28',
          stroke: '#E8FF00',
          strokeWidth: strokeW,
        };
        applyDocMutation((prev) => ({ ...prev, layers: [...prev.layers, layer] }), true);
        setSelectedLayerIds([id]);
        setSelectedNodeIndex(null);
      } else if (shape === 'ellipse') {
        const id = createLayerId('ellipse');
        const rx = roundCoord(baseSize / 2, 1);
        const ry = roundCoord(baseSize / 2, 1);
        const layer: SvgLayerNode = {
          id,
          kind: 'ellipse',
          name: 'Elipse',
          visible: true,
          locked: false,
          cx: roundCoord(svgX, 1),
          cy: roundCoord(svgY, 1),
          rx,
          ry,
          tx: 0,
          ty: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          pivot: { x: roundCoord(svgX, 1), y: roundCoord(svgY, 1) },
          fill: isOutlineDoc ? 'none' : '#38BDF8',
          fillOpacity: isOutlineDoc ? undefined : '0.28',
          stroke: '#E8FF00',
          strokeWidth: strokeW,
        };
        applyDocMutation((prev) => ({ ...prev, layers: [...prev.layers, layer] }), true);
        setSelectedLayerIds([id]);
        setSelectedNodeIndex(null);
      } else {
        const id = createLayerId('line');
        const half = roundCoord(baseSize * 0.65, 1);
        const layer: SvgLayerNode = {
          id,
          kind: 'line',
          name: 'Línea',
          visible: true,
          locked: false,
          x1: roundCoord(svgX - half, 1),
          y1: roundCoord(svgY, 1),
          x2: roundCoord(svgX + half, 1),
          y2: roundCoord(svgY, 1),
          tx: 0,
          ty: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          pivot: { x: roundCoord(svgX, 1), y: roundCoord(svgY, 1) },
          fill: 'none',
          stroke: '#E8FF00',
          strokeWidth: strokeW,
          strokeLinecap: 'round',
        };
        applyDocMutation((prev) => ({ ...prev, layers: [...prev.layers, layer] }), true);
        setSelectedLayerIds([id]);
        setSelectedNodeIndex(null);
      }
      setActiveTool('select');
    },
    [applyDocMutation]
  );

  // Global keyboard shortcuts (New Doc, Undo/Redo, Copy/Paste/Cut/Duplicate, Group, Zoom, Tool switching, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Delete with a dialog open would remove the layer behind it.
      if (document.querySelector('[aria-modal="true"]')) return;
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const lower = e.key.toLowerCase();

      // Ctrl+Alt+N -> New Document Modal
      if ((e.metaKey || e.ctrlKey) && e.altKey && lower === 'n') {
        e.preventDefault();
        setNewDocumentModalOpen(true);
        return;
      }

      if (inEditable) return;

      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (lower === 'z') {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
          return;
        }
        if (lower === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
        if (lower === 'd') {
          e.preventDefault();
          handleDuplicateSelected();
          return;
        }
        if (lower === 'c') {
          if (latestStateRef.current.selectedLayerIds.length > 0) {
            e.preventDefault();
            handleCopySelected();
          }
          return;
        }
        if (lower === 'x') {
          if (latestStateRef.current.selectedLayerIds.length > 0) {
            e.preventDefault();
            handleCutSelected();
          }
          return;
        }
        if (lower === 'v') {
          if (latestStateRef.current.clipboardLayers.length > 0) {
            e.preventDefault();
            handlePasteClipboard();
          }
          return;
        }
        if (lower === 'g') {
          e.preventDefault();
          if (e.shiftKey) {
            const sel = latestStateRef.current.selectedLayerIds;
            if (sel.length === 1) {
              applyDocMutation(
                (prev) => ({ ...prev, layers: ungroupLayerInTree(prev.layers, sel[0]) }),
                true
              );
              setSelectedLayerIds([]);
            }
          } else {
            const sel = latestStateRef.current.selectedLayerIds;
            if (sel.length >= 1) {
              let gid: string | null = null;
              applyDocMutation((prev) => {
                const res = groupLayersInTree(prev.layers, sel);
                gid = res.groupId;
                return { ...prev, layers: res.layers };
              }, true);
              if (gid) setSelectedLayerIds([gid]);
            }
          }
          return;
        }
        return;
      }

      if (e.altKey) return;

      // Shift+1 -> Fit zoom, Shift+0 -> 100% zoom
      if (e.shiftKey && (e.code === 'Digit1' || e.key === '!')) {
        e.preventDefault();
        setFitTrigger((n) => n + 1);
        return;
      }
      if (e.shiftKey && (e.code === 'Digit0' || e.key === ')')) {
        e.preventDefault();
        setZoom100Trigger((n) => n + 1);
        return;
      }

      if (lower === 'v') setActiveTool('select');
      else if (lower === 'a') setActiveTool('node');
      else if (lower === 'p') setActiveTool('pen');
      else if (lower === 'r') setActiveTool('rect');
      else if (lower === 'o') setActiveTool('ellipse');
      else if (lower === 'l') setActiveTool('line');
      else if (lower === 'g') setActiveTool('polygon');
      else if (lower === 't') {
        setActiveTool('text');
        setLeftTab('create');
        setCreateSubTab('lettering');
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && latestStateRef.current.activeTool === 'select') {
        const sel = latestStateRef.current.selectedLayerIds;
        if (sel.length > 0) {
          e.preventDefault();
          applyDocMutation((prev) => {
            let layers = prev.layers;
            for (const id of sel) layers = deleteLayerFromTree(layers, id);
            return { ...prev, layers };
          }, true);
          setSelectedLayerIds([]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleCopySelected,
    handleCutSelected,
    handlePasteClipboard,
    applyDocMutation,
  ]);

  // ==================== INTERACTIVE DOCUMENT HANDLERS ====================

  const handleUpdateGlobal = useCallback(
    (patch: Partial<SvgGlobalAttributes>, commitHistory = true) => {
      applyDocMutation(
        (prev) => ({
          ...prev,
          global: { ...prev.global, ...patch },
        }),
        commitHistory
      );
    },
    [applyDocMutation]
  );

  const handleNormalizeCanonical = useCallback(() => {
    applyDocMutation(
      (prev) =>
        normalizeDocumentCanonical(prev, {
          padding: 16,
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
          outlineMode: latestStateRef.current.exportMeta.isOutline,
        }),
      true
    );
    showToast('Normalizado a Canónico OIM-SVG v1 (0 0 W H enteros + pivotes sellados).');
  }, [applyDocMutation, showToast]);

  const handleNormalizeViewBoxZero = useCallback(() => {
    applyDocMutation((prev) => {
      const vb = prev.global.viewBox;
      const dx = -vb.minX;
      const dy = -vb.minY;
      const intW = Math.max(16, Math.ceil(vb.width));
      const intH = Math.max(16, Math.ceil(vb.height));
      return shiftDocumentGeometry(
        prev,
        dx,
        dy,
        intW,
        intH,
        latestStateRef.current.pipelineOptions.decimalPrecision
      );
    }, true);
    showToast('viewBox normalizado a 0 0 con dimensiones enteras.');
  }, [applyDocMutation, showToast]);

  const handleFitViewBoxToContent = useCallback(() => {
    applyDocMutation((prev) => {
      const box = computeDocumentContentBBox(prev);
      const pad = 16;
      const dx = -(box.minX - pad);
      const dy = -(box.minY - pad);
      const intW = Math.max(16, Math.ceil(box.width + pad * 2));
      const intH = Math.max(16, Math.ceil(box.height + pad * 2));
      return shiftDocumentGeometry(
        prev,
        dx,
        dy,
        intW,
        intH,
        latestStateRef.current.pipelineOptions.decimalPrecision
      );
    }, true);
    showToast('viewBox ajustado al contenido (+16px de margen).');
  }, [applyDocMutation, showToast]);

  const handleUpdateLayer = useCallback(
    (id: string, patch: Partial<SvgLayerNode>, commitHistory = true) => {
      applyDocMutation(
        (prev) => ({
          ...prev,
          layers: updateLayerInTree(prev.layers, id, (l) => ({ ...l, ...patch })),
        }),
        commitHistory
      );
      if (patch.id && patch.id !== id) {
        setSelectedLayerIds((prev) => prev.map((x) => (x === id ? patch.id! : x)));
      }
    },
    [applyDocMutation]
  );

  const handleSetLayerGradient = useCallback(
    (layerId: string, gradientId: string, gradient: FillGradient) => {
      applyDocMutation(
        (prev) => ({
          ...prev,
          defsXml: writeGradient(prev.defsXml, gradientId, gradient),
          layers: updateLayerInTree(prev.layers, layerId, (l) => ({ ...l, fill: `url(#${gradientId})` })),
        }),
        true
      );
    },
    [applyDocMutation]
  );

  const handleUpdatePathCommands = useCallback(
    (id: string, commands: EditablePathCommand[], commitHistory = true) => {
      const dStr = serializeCommandsToPath(
        commands,
        latestStateRef.current.pipelineOptions.decimalPrecision
      );
      applyDocMutation(
        (prev) => ({
          ...prev,
          layers: updateLayerInTree(prev.layers, id, (l) => ({ ...l, d: dStr })),
        }),
        commitHistory
      );
    },
    [applyDocMutation]
  );

  const handleAddLayer = useCallback(
    (layer: SvgLayerNode) => {
      applyDocMutation(
        (prev) => ({
          ...prev,
          layers: [...prev.layers, layer],
        }),
        true
      );
      setSelectedLayerIds([layer.id]);
      setSelectedNodeIndex(null);
    },
    [applyDocMutation]
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      applyDocMutation(
        (prev) => ({
          ...prev,
          layers: deleteLayerFromTree(prev.layers, id),
        }),
        true
      );
      setSelectedLayerIds((prev) => prev.filter((x) => x !== id));
      setSelectedNodeIndex(null);
    },
    [applyDocMutation]
  );

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      let clonedId: string | null = null;
      applyDocMutation((prev) => {
        const res = duplicateLayerInTree(prev.layers, id);
        clonedId = res.clonedId;
        return { ...prev, layers: res.layers };
      }, true);
      if (clonedId) setSelectedLayerIds([clonedId]);
    },
    [applyDocMutation]
  );

  const handleReorderLayer = useCallback(
    (id: string, dir: 'up' | 'down') => {
      applyDocMutation(
        (prev) => ({
          ...prev,
          layers: reorderLayerInTree(prev.layers, id, dir),
        }),
        true
      );
    },
    [applyDocMutation]
  );

  const handleGroupSelected = useCallback(() => {
    const sel = latestStateRef.current.selectedLayerIds;
    if (sel.length === 0) return;
    let gid: string | null = null;
    applyDocMutation((prev) => {
      const res = groupLayersInTree(prev.layers, sel);
      gid = res.groupId;
      return { ...prev, layers: res.layers };
    }, true);
    if (gid) setSelectedLayerIds([gid]);
  }, [applyDocMutation]);

  const handleUngroupSelected = useCallback(() => {
    const sel = latestStateRef.current.selectedLayerIds;
    if (sel.length !== 1) return;
    applyDocMutation(
      (prev) => ({
        ...prev,
        layers: ungroupLayerInTree(prev.layers, sel[0]),
      }),
      true
    );
    setSelectedLayerIds([]);
  }, [applyDocMutation]);

  const handleRepeatLayer = useCallback(
    (id: string, options: RepeatOptions) => {
      const res = repeatLayer(latestStateRef.current.doc, id, options);
      applyDocMutation(() => res.doc, true);
      setSelectedLayerIds([id, ...res.ids]);
      setSelectedNodeIndex(null);
    },
    [applyDocMutation]
  );

  const handleCombine = useCallback(
    (op: CombineOp, ids = latestStateRef.current.selectedLayerIds) => {
      const res = combineLayers(latestStateRef.current.doc, ids, op);
      if (!res.ok) {
        showToast(UI_COPY[uiLocale][`combineProblem_${res.problem}`]);
        return;
      }
      applyDocMutation(() => res.doc, true);
      setSelectedLayerIds([res.id]);
      setSelectedNodeIndex(null);
    },
    [applyDocMutation, showToast, uiLocale]
  );

  const handleConvertLayerToPath = useCallback(
    (id: string) => {
      applyDocMutation((prev) => {
        const defsMap = extractDefsPathMap(prev.defsXml);
        return {
          ...prev,
          layers: updateLayerInTree(prev.layers, id, (l) =>
            convertLayerToPath(l, defsMap, latestStateRef.current.pipelineOptions.decimalPrecision)
          ),
        };
      }, true);
      setActiveTool('node');
      setSelectedNodeIndex(0);
      showToast('Capa convertida a <path> con nodos Bézier editables.');
    },
    [applyDocMutation, showToast]
  );

  const handleConvertSelectedToPath = useCallback(() => {
    const sel = latestStateRef.current.selectedLayerIds;
    if (sel.length === 1) {
      handleConvertLayerToPath(sel[0]);
    }
  }, [handleConvertLayerToPath]);

  const handleCenterLayerPivot = useCallback(
    (id: string) => {
      applyDocMutation((prev) => {
        const defsMap = extractDefsPathMap(prev.defsXml);
        return {
          ...prev,
          layers: updateLayerInTree(prev.layers, id, (l) => {
            const b = computeLayerBBox(l, defsMap);
            return { ...l, pivot: { x: roundCoord(b.cx, 1), y: roundCoord(b.cy, 1) } };
          }),
        };
      }, true);
    },
    [applyDocMutation]
  );

  const handleBakeLayerTransform = useCallback(
    (id: string) => {
      applyDocMutation((prev) => {
        const defsMap = extractDefsPathMap(prev.defsXml);
        return {
          ...prev,
          layers: updateLayerInTree(prev.layers, id, (l) =>
            bakeLayerTransform(l, latestStateRef.current.pipelineOptions.decimalPrecision, defsMap)
          ),
        };
      }, true);
      showToast('Transformación horneada en las coordenadas de los nodos.');
    },
    [applyDocMutation, showToast]
  );

  // ==================== CREATE & GENERATOR HANDLERS ====================

  const handleLetteringChange = useCallback(
    (patch: Partial<LetteringConfig>) => {
      const next = { ...latestStateRef.current.lettering, ...patch };
      setLettering(next);
      setActivePreviewLang(next.activeLang);
      void runLetteringRebuild(next, latestStateRef.current.textureConfig, false);
    },
    [runLetteringRebuild]
  );

  const handleExpandLetteringToGlyphs = useCallback(async () => {
    await runLetteringRebuild(
      latestStateRef.current.lettering,
      latestStateRef.current.textureConfig,
      true
    );
    setActiveTool('node');
    setSelectedNodeIndex(0);
    setLeftTab('layers');
    setRightTab('inspector');
    showToast('Letras expandidas a glifos <path data-oim-glyph> con nodos Bézier editables.');
  }, [runLetteringRebuild, showToast]);

  const handleUploadFontFile = async (file: File) => {
    try {
      const buffer = await file.arrayBuffer();
      const { entry } = registerUploadedFont(file.name, buffer);
      setFontCatalog((prev) => [...prev, entry]);
      handleLetteringChange({ fontId: entry.id });
      showToast(`Fuente ${entry.name} cargada con opentype.js.`);
    } catch (err) {
      setFontWarning(err instanceof Error ? err.message : 'No se pudo cargar la fuente.');
    }
  };

  const handleGenerateAllLanguages = async () => {
    const cur = latestStateRef.current.lettering;
    const loaded = await loadFontById(cur.fontId, fontCatalog);
    setFontWarning(loaded.warning ?? null);

    const rawByLang = generateAllLanguagesLettering(
      loaded.font,
      cur,
      latestStateRef.current.textureConfig
    );
    const cleanedByLang: Partial<Record<LangCode, string>> = {};
    for (const lang of cur.enabledLangs) {
      const xml = rawByLang[lang];
      if (!xml) continue;
      const res = await runSvgSecurityPipeline(xml, {
        ...latestStateRef.current.pipelineOptions,
        customPrefix: `oim-${lang}-`,
      });
      if (res.ok) cleanedByLang[lang] = res.optimizedXml;
    }

    setSvgRawXmlByLang(cleanedByLang);
    const activeXml = cleanedByLang[cur.activeLang] ?? Object.values(cleanedByLang)[0];
    if (activeXml) {
      await ingestRawSvg(activeXml, { enablePrefixIds: false });
      setActivePreviewLang(cur.activeLang);
    }
    showToast(`Generadas ${Object.keys(cleanedByLang).length} variantes de idioma.`);
  };

  const handleIconConfigChange = (patch: Partial<IconConfig>) => {
    const next = { ...latestStateRef.current.iconConfig, ...patch };
    setIconConfig(next);
    const baseSvg = generateParametricIconSvg(next);
    const generated =
      latestStateRef.current.textureConfig.preset !== 'none'
        ? injectTextureIntoSvg(baseSvg, latestStateRef.current.textureConfig)
        : baseSvg;
    void ingestRawSvg(generated, { enablePrefixIds: false });
    setExportMeta((prev) => ({
      ...prev,
      isOutline: next.renderMode === 'outline',
      strokeColor: next.strokeColor,
      strokeWidth: next.strokeWidth,
      strokeColorRole: next.strokeColorRole,
    }));
  };

  const handleGenerateIconNow = () => {
    const cur = latestStateRef.current.iconConfig;
    const baseSvg = generateParametricIconSvg(cur);
    const generated =
      latestStateRef.current.textureConfig.preset !== 'none'
        ? injectTextureIntoSvg(baseSvg, latestStateRef.current.textureConfig)
        : baseSvg;
    void ingestRawSvg(generated, { enablePrefixIds: false });
    setExportMeta((prev) => ({
      ...prev,
      isOutline: cur.renderMode === 'outline',
      strokeColor: cur.strokeColor,
      strokeWidth: cur.strokeWidth,
      strokeColorRole: cur.strokeColorRole,
    }));
    showToast(`Icono ${cur.renderMode === 'outline' ? 'Outline' : 'Sólido'} cargado en el lienzo.`);
  };

  const handleTextureConfigChange = (patch: Partial<TextureConfig>) => {
    const next = { ...latestStateRef.current.textureConfig, ...patch };
    setTextureConfig(next);
    const injected = injectTextureIntoSvg(latestStateRef.current.activeSvgXml, next);
    void ingestRawSvg(injected, { enablePrefixIds: false });
  };

  const handleImportSvgFile = async (file: File) => {
    try {
      const text = await file.text();
      const res = await ingestRawSvg(text, { enablePrefixIds: true });
      if (res.ok) {
        setLeftTab('layers');
        showToast(`SVG "${file.name}" sanitizado e importado en capas editables.`);
      }
    } catch {
      showToast('No se pudo leer el archivo .svg.');
    }
  };

  const handleApplyRawXml = async () => {
    const res = await ingestRawSvg(rawXmlDraft, { enablePrefixIds: false });
    if (res.ok) {
      showToast('XML sanitizado y sincronizado con las capas del lienzo.');
    }
  };

  const handleHardenFilters = async () => {
    const hardened = hardenSvgFiltersForSafari(latestStateRef.current.activeSvgXml);
    await ingestRawSvg(hardened, { enablePrefixIds: false });
    showToast('Filtros endurecidos con color-interpolation-filters="sRGB".');
  };

  const handleAutoFixIssue = async (issueId: string) => {
    if (issueId === 'missing-viewbox' || issueId === 'negative-viewbox') {
      handleNormalizeCanonical();
    } else if (issueId === 'safari-srgb' || issueId === 'high-octaves') {
      await handleHardenFilters();
    } else if (issueId === 'fixed-dimensions') {
      handleUpdateGlobal({ responsiveMode: true }, true);
    } else if (issueId === 'text-tag-detected') {
      setLeftTab('create');
      setCreateSubTab('lettering');
      await handleExpandLetteringToGlyphs();
    }
  };

  // ==================== PLUGIN MODE (studio.oim.media postMessage) ====================

  const buildPluginCommitMessage = useCallback((): OimPluginCommitMessage => {
    const st = latestStateRef.current;
    const canonicalDoc = normalizeDocumentCanonical(st.doc, {
      padding: 16,
      decimalPrecision: st.pipelineOptions.decimalPrecision,
      outlineMode: st.exportMeta.isOutline,
    });
    const rawCleanSvg = serializeDocumentToSvg(canonicalDoc, {
      decimalPrecision: st.pipelineOptions.decimalPrecision,
      includeCanonicalPivot: true,
    });
    const vb = canonicalDoc.global.viewBox;
    const activeLangs =
      Object.keys(st.svgRawXmlByLang).length > 0
        ? (Object.keys(st.svgRawXmlByLang) as LangCode[])
        : st.lettering.enabledLangs;
    const filteredAlt: Partial<Record<LangCode, string>> = {};
    for (const l of activeLangs) {
      if (st.exportMeta.alt[l]?.trim()) filteredAlt[l] = st.exportMeta.alt[l]!.trim();
    }
    return buildOimSvgCommitMessage({
      layerId: st.loadedLayerId ?? (st.exportMeta.id.trim() || undefined),
      svg: rawCleanSvg,
      svgByLang: st.svgRawXmlByLang,
      viewBox: { width: vb.width, height: vb.height },
      isOutline: st.exportMeta.isOutline,
      bytesRaw: st.audit.metrics.rawBytes,
      bytesDeflateB64: st.audit.metrics.deflateBase64Bytes,
      alt: filteredAlt,
      decorative: st.exportMeta.decorative,
      playerCompatible: true,
    });
  }, []);

  const dispatchPluginCommit = useCallback(
    (explicitMsg?: OimPluginCommitMessage) => {
      // Only the core's clean SVG goes back to the editor.
      const st = latestStateRef.current;
      const clean = toCleanSvg(
        serializeDocumentToSvg(st.doc, { decimalPrecision: st.pipelineOptions.decimalPrecision })
      );
      if (!clean.ok) {
        showToast(clean.reason);
        return;
      }
      const msg = explicitMsg ?? { ...buildPluginCommitMessage(), svg: clean.xml };
      const origin = pluginHostOriginRef.current;
      if (!origin || postToHost(window, msg, origin) === 'closed') {
        showToast(
          uiLocale === 'en'
            ? 'The OIM editor is no longer open. Download the SVG instead.'
            : 'El editor de OIM ya no está abierto. Descarga el SVG.'
        );
        setExportModalOpen(true);
        return;
      }
      const layerTag = msg.layerId ? ` · ${msg.layerId}` : '';
      showToast(
        uiLocale === 'en'
          ? `Sent to the OIM editor${layerTag}.`
          : `Enviado al editor de OIM${layerTag}.`
      );
    },
    [buildPluginCommitMessage, showToast, uiLocale]
  );

  // Tell the editor we are ready. Its origin is not known yet, so post to each trusted
  // origin: the browser delivers only to the one that matches the host window.
  useEffect(() => {
    if (!isPluginMode) return;
    const host = hostWindow(window);
    if (!host) return;
    // A message sent while the editor is still settling can be lost: repeat until it answers.
    let tries = 0;
    const announce = () => {
      if (pluginHostOriginRef.current || tries++ >= 20) return window.clearInterval(timer);
      for (const origin of allowedOrigins) {
        host.postMessage({ type: 'OIM_SVG_PLUGIN_READY', version: '2.0.0' }, origin);
      }
    };
    const timer = window.setInterval(announce, 500);
    announce();
    return () => window.clearInterval(timer);
  }, [isPluginMode, allowedOrigins]);

  // ==================== ATOMIC AGENT API (window.OIM_SVG_STUDIO + OIM_SVG_FORGE) ====================

  useEffect(() => {
    const api: OimStudioBridgeAPI = {
      version: '2.0.0',

      getDocument: async () => latestStateRef.current.doc,

      newDocument: async (options) => {
        const nextDoc = await handleCreateNewDocument(options ?? {});
        const xml = serializeDocumentToSvg(nextDoc, {
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        });
        return { ok: true, document: nextDoc, svg: xml };
      },

      resizeCanvas: async (options) => {
        const nextDoc = handleResizeCanvas(options);
        const xml = serializeDocumentToSvg(nextDoc, {
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        });
        return { ok: true, document: nextDoc, svg: xml, viewBox: nextDoc.global.viewBox };
      },

      setGlobalAttributes: async (attrs) => {
        const nextDoc: SvgDocument = {
          ...latestStateRef.current.doc,
          global: { ...latestStateRef.current.doc.global, ...attrs },
        };
        applyDocMutation(() => nextDoc, true);
        const xml = serializeDocumentToSvg(nextDoc, {
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        });
        return { ok: true, svg: xml };
      },

      addLayer: async (spec) => {
        const id = spec.id || createLayerId(spec.kind);
        const newLayer: SvgLayerNode = {
          ...spec,
          id,
          kind: spec.kind,
          name: spec.name || id,
          visible: spec.visible ?? true,
          locked: spec.locked ?? false,
          tx: spec.tx ?? 0,
          ty: spec.ty ?? 0,
          scaleX: spec.scaleX ?? 1,
          scaleY: spec.scaleY ?? 1,
          rotation: spec.rotation ?? 0,
        };
        const nextDoc: SvgDocument = {
          ...latestStateRef.current.doc,
          layers: [...latestStateRef.current.doc.layers, newLayer],
        };
        applyDocMutation(() => nextDoc, true);
        setSelectedLayerIds([id]);
        const xml = serializeDocumentToSvg(nextDoc, {
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        });
        return { ok: true, id, svg: xml };
      },

      patchLayer: async (id, patch) => {
        const existing = findLayerById(latestStateRef.current.doc.layers, id);
        if (!existing) {
          throw new Error(`Capa "${id}" no encontrada.`);
        }
        const nextDoc: SvgDocument = {
          ...latestStateRef.current.doc,
          layers: updateLayerInTree(latestStateRef.current.doc.layers, id, (l) => ({
            ...l,
            ...patch,
          })),
        };
        applyDocMutation(() => nextDoc, true);
        const xml = serializeDocumentToSvg(nextDoc, {
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        });
        return { ok: true, svg: xml };
      },

      updatePathNodes: async (id, commands) => {
        const d = serializeCommandsToPath(
          commands,
          latestStateRef.current.pipelineOptions.decimalPrecision
        );
        return api.patchLayer(id, { d });
      },

      setPivot: async (id, cx, cy) => api.patchLayer(id, { pivot: { x: cx, y: cy } }),

      deleteLayer: async (id) => {
        const nextDoc: SvgDocument = {
          ...latestStateRef.current.doc,
          layers: deleteLayerFromTree(latestStateRef.current.doc.layers, id),
        };
        applyDocMutation(() => nextDoc, true);
        setSelectedLayerIds((prev) => prev.filter((x) => x !== id));
        const xml = serializeDocumentToSvg(nextDoc, {
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        });
        return { ok: true, svg: xml };
      },

      loadSvg: async (xml) => ingestRawSvg(xml, { enablePrefixIds: false }),

      setVectorText: async (_id, textByLang, style) => {
        const cur = latestStateRef.current.lettering;
        const langs = Object.keys(textByLang) as LangCode[];
        const merged: LetteringConfig = {
          ...cur,
          ...style,
          textsByLang: { ...cur.textsByLang, ...textByLang },
          enabledLangs: langs.length > 0 ? langs : cur.enabledLangs,
          activeLang: langs[0] ?? cur.activeLang,
        };
        setLettering(merged);
        const loaded = await loadFontById(merged.fontId, latestStateRef.current.fontCatalog);
        const rawByLang = generateAllLanguagesLettering(loaded.font, merged, latestStateRef.current.textureConfig);
        const cleaned: Partial<Record<LangCode, string>> = {};
        for (const l of merged.enabledLangs) {
          const x = rawByLang[l];
          if (!x) continue;
          const r = await runSvgSecurityPipeline(x, { ...latestStateRef.current.pipelineOptions, customPrefix: `oim-${l}-` });
          if (r.ok) cleaned[l] = r.optimizedXml;
        }
        setSvgRawXmlByLang(cleaned);
        const primaryXml = cleaned[merged.activeLang] ?? Object.values(cleaned)[0] ?? latestStateRef.current.activeSvgXml;
        const mainRes = await ingestRawSvg(primaryXml, { enablePrefixIds: false });
        return { svgRawXml: mainRes.optimizedXml, svgRawXmlByLang: cleaned, audit: mainRes.audit };
      },

      applyTexture: async (layerIdOrConfig, presetArg) => {
        const cur = latestStateRef.current.textureConfig;
        const next: TextureConfig =
          typeof layerIdOrConfig === 'string'
            ? { ...cur, preset: presetArg ?? 'grain_35mm' }
            : { ...cur, ...layerIdOrConfig };
        setTextureConfig(next);
        const injected = injectTextureIntoSvg(latestStateRef.current.activeSvgXml, next);
        return ingestRawSvg(injected, { enablePrefixIds: false });
      },

      normalizeCanonical: async (padding = 16) => {
        const canon = normalizeDocumentCanonical(latestStateRef.current.doc, {
          padding,
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
          outlineMode: latestStateRef.current.exportMeta.isOutline,
        });
        applyDocMutation(() => canon, true);
        const xml = serializeDocumentToSvg(canon, {
          decimalPrecision: latestStateRef.current.pipelineOptions.decimalPrecision,
        });
        return runSvgSecurityPipeline(xml, {
          ...latestStateRef.current.pipelineOptions,
          enablePrefixIds: false,
        });
      },

      renderSnapshotPng: async (scale = 1, background = 'dark') => {
        const vb = latestStateRef.current.doc.global.viewBox;
        const w = Math.min(1600, Math.max(128, Math.round(vb.width * scale)));
        const h = Math.min(1200, Math.max(128, Math.round(vb.height * scale)));
        const res = await rasterizeSvgToPng(latestStateRef.current.activeSvgXml, w, h, background);
        return { dataUrl: res.dataUrl, width: res.width, height: res.height, edgeWarnings: res.edgeWarnings };
      },

      exportCleanSvg: async () => {
        const st = latestStateRef.current;
        const canon = normalizeDocumentCanonical(st.doc, {
          padding: 16,
          decimalPrecision: st.pipelineOptions.decimalPrecision,
          outlineMode: st.exportMeta.isOutline,
        });
        const rawSvg = serializeDocumentToSvg(canon, {
          decimalPrecision: st.pipelineOptions.decimalPrecision,
          includeCanonicalPivot: true,
        });
        // The editor only ever receives the core's clean output.
        const clean = toCleanSvg(rawSvg);
        if (!clean.ok) throw new Error(clean.reason);
        const svg = clean.xml;
        const svgByLang: Partial<Record<LangCode, string>> = {};
        for (const [l, xml] of Object.entries(st.svgRawXmlByLang) as [LangCode, string | undefined][]) {
          const r = xml ? toCleanSvg(xml) : null;
          if (r?.ok) svgByLang[l] = r.xml;
        }
        return { svg, svgByLang, audit: st.audit };
      },

      // Backward-compatible OIM_SVG_FORGE aliases
      getState: async () => ({
        document: latestStateRef.current.doc,
        svgRawXml: latestStateRef.current.activeSvgXml,
        svgRawXmlByLang: latestStateRef.current.svgRawXmlByLang,
        audit: latestStateRef.current.audit,
      }),

      generateLettering: async (cfg) => api.setVectorText('lettering', cfg.textsByLang ?? {}, cfg),

      normalizeViewBox: async (padding = 16) => api.normalizeCanonical(padding),

      audit: async () => latestStateRef.current.audit,

      rasterizePng: async (width = 512, height = 320, background = 'dark') => {
        const res = await rasterizeSvgToPng(latestStateRef.current.activeSvgXml, width, height, background);
        return { dataUrl: res.dataUrl, width: res.width, height: res.height, edgeWarnings: res.edgeWarnings };
      },

      exportOimPayload: async () => {
        const st = latestStateRef.current;
        const langs =
          Object.keys(st.svgRawXmlByLang).length > 0
            ? (Object.keys(st.svgRawXmlByLang) as LangCode[])
            : st.lettering.enabledLangs;
        const acc = validateOimAccessibility(st.exportMeta.alt, langs, st.exportMeta.decorative);
        const payload = buildOimExportPayload(
          st.activeSvgXml,
          st.exportMeta,
          st.svgRawXmlByLang,
          st.lettering.activeLang,
          langs
        );
        const batchDesign = buildOimBatchDesignPayload(
          st.activeSvgXml,
          st.exportMeta,
          st.svgRawXmlByLang,
          st.lettering.activeLang,
          langs
        );
        return { valid: acc.valid && !st.audit.hasTextTags, errors: acc.errors, payload, batchDesign };
      },
    };

    window.OIM_SVG_STUDIO = api;
    window.OIM_SVG_FORGE = api;

    const handlePostMessage = async (event: MessageEvent) => {
      if (!isFromHost(event, window, allowedOrigins)) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== 'object') return;

      // Plugin Host Load Event: OIM_SVG_LOAD (preserves layerId and exact trusted origin)
      if (data.type === 'OIM_SVG_LOAD') {
        const loadMsg = parseOimSvgLoadMessage(data);
        if (!loadMsg) return;
        pluginHostOriginRef.current = event.origin;
        setIsPluginMode(true);
        if (loadMsg.layerId) {
          latestStateRef.current.loadedLayerId = loadMsg.layerId;
          setLoadedLayerId(loadMsg.layerId);
        }
        setExportMeta((prev) => ({
          ...prev,
          ...(loadMsg.layerId ? { id: loadMsg.layerId } : {}),
          ...(typeof loadMsg.isOutline === 'boolean' ? { isOutline: loadMsg.isOutline } : {}),
          ...(typeof loadMsg.decorative === 'boolean' ? { decorative: loadMsg.decorative } : {}),
          ...(loadMsg.alt ? { alt: { ...prev.alt, ...loadMsg.alt } } : {}),
        }));
        await ingestRawSvg(loadMsg.svg, { enablePrefixIds: false });
        if (loadMsg.svgByLang) {
          const cleanedByLang: Partial<Record<LangCode, string>> = {};
          for (const [lang, xml] of Object.entries(loadMsg.svgByLang) as [
            LangCode,
            string | undefined,
          ][]) {
            if (!xml) continue;
            const res = await runSvgSecurityPipeline(xml, {
              ...latestStateRef.current.pipelineOptions,
              enablePrefixIds: false,
            });
            if (res.ok) {
              cleanedByLang[lang] = res.optimizedXml;
            }
          }
          if (Object.keys(cleanedByLang).length > 0) {
            setSvgRawXmlByLang(cleanedByLang);
          }
        }
        showToast(
          loadMsg.layerId
            ? `Capa "${loadMsg.layerId}" cargada desde el host OIM.`
            : 'SVG cargado desde el host OIM.'
        );
        return;
      }

      // Agent Bridge Command Events
      if (
        (data.type === 'OIM_SVG_STUDIO_CMD' || data.type === 'OIM_SVG_FORGE_CMD') &&
        typeof data.method === 'string' &&
        typeof data.requestId === 'string'
      ) {
        const resp = await executeBridgeCommand(data as unknown as BridgeCommandRequest, api);
        const target = event.source as Window | null;
        if (target && typeof target.postMessage === 'function') {
          target.postMessage(resp, event.origin);
        }
      }
    };

    window.addEventListener('message', handlePostMessage);
    return () => {
      window.removeEventListener('message', handlePostMessage);
    };
  }, [
    allowedOrigins,
    applyDocMutation,
    ingestRawSvg,
    showToast,
    handleCreateNewDocument,
    handleResizeCanvas,
  ]);

  const availableLangs = Object.keys(svgRawXmlByLang) as LangCode[];

  // Build context-aware entries for right-click menu
  const contextMenuEntries = useMemo<ContextMenuEntry[]>(() => {
    if (!contextMenu) return [];

    // Context 2: Bezier Node / Segment in Node Edit mode
    if (contextMenu.kind === 'node') {
      const layer = findLayerById(doc.layers, contextMenu.layerId);
      if (!layer || layer.kind !== 'path' || !layer.d) return [];
      const cmds = parsePathToCommands(layer.d);
      const cmd = cmds[contextMenu.nodeIndex];
      if (!cmd) return [];

      const closed = isSubpathClosed(cmds, contextMenu.nodeIndex);
      const entries: ContextMenuEntry[] = [
        { type: 'label', label: `Nodo #${contextMenu.nodeIndex} · ${layer.name}` },
        {
          type: 'item',
          id: 'node-mode-corner',
          label: 'Esquina (independiente)',
          checked: (cmd.handleMode ?? 'corner') === 'corner',
          icon: <Spline className="w-3.5 h-3.5" />,
          onSelect: () =>
            handleUpdatePathCommands(
              layer.id,
              setNodeHandleMode(cmds, contextMenu.nodeIndex, 'corner'),
              true
            ),
        },
        {
          type: 'item',
          id: 'node-mode-smooth',
          label: 'Suave (Simétrico)',
          checked: cmd.handleMode === 'smooth',
          icon: <Spline className="w-3.5 h-3.5" />,
          onSelect: () =>
            handleUpdatePathCommands(
              layer.id,
              setNodeHandleMode(cmds, contextMenu.nodeIndex, 'smooth'),
              true
            ),
        },
        {
          type: 'item',
          id: 'node-mode-asymmetric',
          label: 'Asimétrico',
          checked: cmd.handleMode === 'asymmetric',
          icon: <Spline className="w-3.5 h-3.5" />,
          onSelect: () =>
            handleUpdatePathCommands(
              layer.id,
              setNodeHandleMode(cmds, contextMenu.nodeIndex, 'asymmetric'),
              true
            ),
        },
      ];

      if (cmd.type !== 'M' && cmd.type !== 'Z') {
        entries.push(
          { type: 'divider' },
          { type: 'label', label: 'Segmento' },
          {
            type: 'item',
            id: 'seg-to-line',
            label: 'Convertir a Línea (L)',
            checked: cmd.type === 'L',
            onSelect: () =>
              handleUpdatePathCommands(
                layer.id,
                convertSegmentType(cmds, contextMenu.nodeIndex, 'L'),
                true
              ),
          },
          {
            type: 'item',
            id: 'seg-to-cubic',
            label: 'Convertir a Curva Cúbica (C)',
            checked: cmd.type === 'C',
            onSelect: () =>
              handleUpdatePathCommands(
                layer.id,
                convertSegmentType(cmds, contextMenu.nodeIndex, 'C'),
                true
              ),
          },
          {
            type: 'item',
            id: 'seg-to-quad',
            label: 'Convertir a Curva Cuadrática (Q)',
            checked: cmd.type === 'Q',
            onSelect: () =>
              handleUpdatePathCommands(
                layer.id,
                convertSegmentType(cmds, contextMenu.nodeIndex, 'Q'),
                true
              ),
          }
        );

        if (contextMenu.segmentIndex !== undefined) {
          entries.push({
            type: 'item',
            id: 'seg-insert-node',
            label: 'Insertar nodo aquí',
            icon: <PlusCircle className="w-3.5 h-3.5" />,
            onSelect: () => {
              const { commands, insertedIndex } = insertNodeOnSegment(
                cmds,
                contextMenu.segmentIndex!,
                contextMenu.segmentT ?? 0.5
              );
              handleUpdatePathCommands(layer.id, commands, true);
              setSelectedNodeIndex(insertedIndex);
            },
          });
        }
      }

      entries.push(
        { type: 'divider' },
        {
          type: 'item',
          id: 'path-toggle-close',
          label: closed ? 'Abrir trazado' : 'Cerrar trazado (Z)',
          onSelect: () =>
            handleUpdatePathCommands(layer.id, toggleSubpathClosed(cmds, contextMenu.nodeIndex), true),
        },
        {
          type: 'item',
          id: 'node-delete',
          label: 'Eliminar nodo',
          shortcut: 'Supr',
          danger: true,
          icon: <Trash2 className="w-3.5 h-3.5" />,
          onSelect: () => {
            const next = deletePathNode(cmds, contextMenu.nodeIndex);
            handleUpdatePathCommands(layer.id, next, true);
            setSelectedNodeIndex(Math.max(0, contextMenu.nodeIndex - 1));
          },
        }
      );

      return entries;
    }

    // Context 1: Layer / Multi-selection (from canvas or layer tree)
    if (contextMenu.kind === 'layer') {
      const targetIds = selectedLayerIds.includes(contextMenu.layerId)
        ? selectedLayerIds
        : [contextMenu.layerId];
      const primary = findLayerById(doc.layers, contextMenu.layerId);
      if (!primary) return [];

      const isGroup = primary.kind === 'group';
      const canConvertToPath =
        targetIds.length === 1 && primary.kind !== 'path' && primary.kind !== 'group';
      const hasExpandable =
        primary.kind === 'use' ||
        primary.id.includes('glyph-path') ||
        flattenAllLayers(doc.layers).some((l) => l.kind === 'use' || l.id.includes('glyph-path'));

      const entries: ContextMenuEntry[] = [
        {
          type: 'label',
          label: targetIds.length > 1 ? `${targetIds.length} capas seleccionadas` : primary.name,
        },
        {
          type: 'item',
          id: 'ctx-duplicate',
          label: 'Duplicar',
          shortcut: 'Ctrl+D',
          icon: <Layers className="w-3.5 h-3.5" />,
          onSelect: () => handleDuplicateSelected(targetIds),
        },
        {
          type: 'item',
          id: 'ctx-copy',
          label: 'Copiar',
          shortcut: 'Ctrl+C',
          icon: <Copy className="w-3.5 h-3.5" />,
          onSelect: () => handleCopySelected(targetIds),
        },
        {
          type: 'item',
          id: 'ctx-paste',
          label: 'Pegar',
          shortcut: 'Ctrl+V',
          disabled: clipboardLayers.length === 0,
          icon: <ClipboardPaste className="w-3.5 h-3.5" />,
          onSelect: () =>
            handlePasteClipboard(
              contextMenu.svgX !== undefined && contextMenu.svgY !== undefined
                ? { x: contextMenu.svgX, y: contextMenu.svgY }
                : undefined
            ),
        },
        {
          type: 'item',
          id: 'ctx-cut',
          label: 'Cortar',
          shortcut: 'Ctrl+X',
          icon: <Scissors className="w-3.5 h-3.5" />,
          onSelect: () => handleCutSelected(targetIds),
        },
        { type: 'divider' },
        {
          type: 'item',
          id: 'ctx-z-front',
          label: 'Traer al frente',
          icon: <ArrowUpToLine className="w-3.5 h-3.5" />,
          onSelect: () => handleReorderLayerExtreme(primary.id, 'front'),
        },
        {
          type: 'item',
          id: 'ctx-z-up',
          label: 'Subir un nivel',
          icon: <ArrowUp className="w-3.5 h-3.5" />,
          onSelect: () => handleReorderLayer(primary.id, 'up'),
        },
        {
          type: 'item',
          id: 'ctx-z-down',
          label: 'Bajar un nivel',
          icon: <ArrowDown className="w-3.5 h-3.5" />,
          onSelect: () => handleReorderLayer(primary.id, 'down'),
        },
        {
          type: 'item',
          id: 'ctx-z-back',
          label: 'Enviar al fondo',
          icon: <ArrowDownToLine className="w-3.5 h-3.5" />,
          onSelect: () => handleReorderLayerExtreme(primary.id, 'back'),
        },
        { type: 'divider' },
        ...(isGroup && targetIds.length === 1
          ? [
              {
                type: 'item' as const,
                id: 'ctx-ungroup',
                label: 'Desagrupar',
                shortcut: 'Ctrl+Shift+G',
                icon: <Ungroup className="w-3.5 h-3.5" />,
                onSelect: () => {
                  setSelectedLayerIds([primary.id]);
                  latestStateRef.current.selectedLayerIds = [primary.id];
                  handleUngroupSelected();
                },
              },
            ]
          : [
              {
                type: 'item' as const,
                id: 'ctx-group',
                label: 'Agrupar',
                shortcut: 'Ctrl+G',
                icon: <Group className="w-3.5 h-3.5" />,
                onSelect: () => {
                  setSelectedLayerIds(targetIds);
                  latestStateRef.current.selectedLayerIds = targetIds;
                  handleGroupSelected();
                },
              },
            ]),
        ...(targetIds.length > 1
          ? (
              [
                ['unite', 'combineUnite', SquaresUnite],
                ['subtract', 'combineSubtract', SquaresSubtract],
                ['intersect', 'combineIntersect', SquaresIntersect],
              ] as const
            ).map(([op, label, Icon]) => ({
              type: 'item' as const,
              id: `ctx-combine-${op}`,
              label: UI_COPY[uiLocale][label],
              icon: <Icon className="w-3.5 h-3.5" />,
              disabled: combineProblem(doc, targetIds) !== null,
              onSelect: () => handleCombine(op, targetIds),
            }))
          : []),
        ...(canConvertToPath
          ? [
              {
                type: 'item' as const,
                id: 'ctx-convert-path',
                label: 'Convertir a trazado editable (<path>)',
                icon: <CornerDownRight className="w-3.5 h-3.5" />,
                onSelect: () => handleConvertLayerToPath(primary.id),
              },
            ]
          : []),
        ...(hasExpandable
          ? [
              {
                type: 'item' as const,
                id: 'ctx-expand-lettering',
                label: 'Expandir letras a nodos editables',
                icon: <Sparkles className="w-3.5 h-3.5" />,
                onSelect: () => {
                  void handleExpandLetteringToGlyphs();
                },
              },
            ]
          : []),
        { type: 'divider' },
        {
          type: 'item',
          id: 'ctx-flip-h',
          label: 'Voltear horizontal',
          icon: <FlipHorizontal2 className="w-3.5 h-3.5" />,
          onSelect: () => handleFlipLayers(targetIds, 'h'),
        },
        {
          type: 'item',
          id: 'ctx-flip-v',
          label: 'Voltear vertical',
          icon: <FlipVertical2 className="w-3.5 h-3.5" />,
          onSelect: () => handleFlipLayers(targetIds, 'v'),
        },
        {
          type: 'item',
          id: 'ctx-center-pivot',
          label: 'Centrar pivote al BBox',
          icon: <Crosshair className="w-3.5 h-3.5" />,
          onSelect: () => handleCenterLayerPivot(primary.id),
        },
        {
          type: 'item',
          id: 'ctx-align-h',
          label: 'Alinear al lienzo: Centrar H',
          icon: <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" />,
          onSelect: () => handleAlignLayersToCanvas(targetIds, 'center-h'),
        },
        {
          type: 'item',
          id: 'ctx-align-v',
          label: 'Alinear al lienzo: Centrar V',
          icon: <AlignVerticalJustifyCenter className="w-3.5 h-3.5" />,
          onSelect: () => handleAlignLayersToCanvas(targetIds, 'center-v'),
        },
        { type: 'divider' },
        {
          type: 'item',
          id: 'ctx-toggle-lock',
          label: primary.locked ? 'Desbloquear capa' : 'Bloquear capa',
          icon: primary.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />,
          onSelect: () => handleUpdateLayer(primary.id, { locked: !primary.locked }, true),
        },
        {
          type: 'item',
          id: 'ctx-toggle-visible',
          label: primary.visible ? 'Ocultar capa' : 'Mostrar capa',
          icon: primary.visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />,
          onSelect: () => handleUpdateLayer(primary.id, { visible: !primary.visible }, true),
        },
        { type: 'divider' },
        {
          type: 'item',
          id: 'ctx-delete',
          label: targetIds.length > 1 ? `Eliminar (${targetIds.length} capas)` : 'Eliminar',
          shortcut: 'Supr',
          danger: true,
          icon: <Trash2 className="w-3.5 h-3.5" />,
          onSelect: () => {
            applyDocMutation((prev) => {
              let layers = prev.layers;
              for (const id of targetIds) layers = deleteLayerFromTree(layers, id);
              return { ...prev, layers };
            }, true);
            setSelectedLayerIds([]);
            setSelectedNodeIndex(null);
          },
        },
      ];

      return entries;
    }

    // Context 3: Empty Canvas Area
    return [
      { type: 'label', label: 'Lienzo SVG' },
      {
        type: 'item',
        id: 'canvas-paste-here',
        label: 'Pegar en esta posición',
        shortcut: 'Ctrl+V',
        disabled: clipboardLayers.length === 0,
        icon: <ClipboardPaste className="w-3.5 h-3.5" />,
        onSelect: () => handlePasteClipboard({ x: contextMenu.svgX, y: contextMenu.svgY }),
      },
      { type: 'divider' },
      { type: 'label', label: 'Insertar aquí' },
      {
        type: 'item',
        id: 'canvas-insert-rect',
        label: 'Insertar Rectángulo',
        icon: <Square className="w-3.5 h-3.5" />,
        onSelect: () => handleInsertShapeAt('rect', contextMenu.svgX, contextMenu.svgY),
      },
      {
        type: 'item',
        id: 'canvas-insert-ellipse',
        label: 'Insertar Elipse',
        icon: <Circle className="w-3.5 h-3.5" />,
        onSelect: () => handleInsertShapeAt('ellipse', contextMenu.svgX, contextMenu.svgY),
      },
      {
        type: 'item',
        id: 'canvas-insert-line',
        label: 'Insertar Línea',
        icon: <Minus className="w-3.5 h-3.5" />,
        onSelect: () => handleInsertShapeAt('line', contextMenu.svgX, contextMenu.svgY),
      },
      {
        type: 'item',
        id: 'canvas-insert-text',
        label: 'Texto vectorial...',
        icon: <Type className="w-3.5 h-3.5" />,
        onSelect: () => {
          setLeftTab('create');
          setCreateSubTab('lettering');
          setActiveTool('text');
        },
      },
      { type: 'divider' },
      {
        type: 'item',
        id: 'canvas-open-size',
        label: 'Tamaño del lienzo...',
        icon: <Maximize2 className="w-3.5 h-3.5" />,
        onSelect: () => setCanvasSizePopoverOpen(true),
      },
      {
        type: 'item',
        id: 'canvas-fit-content',
        label: 'Ajustar lienzo al contenido',
        icon: <Crop className="w-3.5 h-3.5" />,
        onSelect: () => handleFitViewBoxToContent(),
      },
      {
        type: 'item',
        id: 'canvas-zoom-fit',
        label: 'Zoom para encajar',
        shortcut: 'Shift+1',
        icon: <ZoomIn className="w-3.5 h-3.5" />,
        onSelect: () => setFitTrigger((n) => n + 1),
      },
      {
        type: 'item',
        id: 'canvas-zoom-100',
        label: 'Zoom 100%',
        shortcut: 'Shift+0',
        icon: <ZoomIn className="w-3.5 h-3.5" />,
        onSelect: () => setZoom100Trigger((n) => n + 1),
      },
      { type: 'divider' },
      {
        type: 'item',
        id: 'canvas-toggle-rulers',
        label: 'Reglas',
        checked: showRulers,
        icon: <Ruler className="w-3.5 h-3.5" />,
        onSelect: () => setShowRulers((v) => !v),
      },
      {
        type: 'item',
        id: 'canvas-toggle-guides',
        label: 'Guías de seguridad',
        checked: showSafeGuides,
        icon: <ScanLine className="w-3.5 h-3.5" />,
        onSelect: () => setShowSafeGuides((v) => !v),
      },
      {
        type: 'item',
        id: 'canvas-toggle-snap',
        label: 'Snap a cuadrícula',
        checked: snapToGrid,
        icon: <Magnet className="w-3.5 h-3.5" />,
        onSelect: () => setSnapToGrid((v) => !v),
      },
      {
        type: 'item',
        id: 'canvas-toggle-wireframe',
        label: 'Modo Wireframe',
        checked: wireframe,
        icon: <Grid className="w-3.5 h-3.5" />,
        onSelect: () => setWireframe((v) => !v),
      },
      { type: 'divider' },
      {
        type: 'item',
        id: 'canvas-new-doc',
        label: 'Nuevo documento vacío...',
        shortcut: 'Ctrl+Alt+N',
        icon: <FilePlus2 className="w-3.5 h-3.5" />,
        onSelect: () => setNewDocumentModalOpen(true),
      },
    ];
  }, [
    contextMenu,
    doc.layers,
    selectedLayerIds,
    clipboardLayers.length,
    showRulers,
    showSafeGuides,
    snapToGrid,
    wireframe,
    applyDocMutation,
    handleAlignLayersToCanvas,
    handleCenterLayerPivot,
    handleConvertLayerToPath,
    handleCopySelected,
    handleCutSelected,
    handleDuplicateSelected,
    handleExpandLetteringToGlyphs,
    handleFitViewBoxToContent,
    handleFlipLayers,
    handleGroupSelected,
    handleCombine,
    uiLocale,
    handleInsertShapeAt,
    handlePasteClipboard,
    handleReorderLayer,
    handleReorderLayerExtreme,
    handleUngroupSelected,
    handleUpdateLayer,
    handleUpdatePathCommands,
  ]);

  return (
    <div
      className="h-screen w-screen bg-[var(--ui-bg)] text-[var(--ui-fg)] flex flex-col overflow-hidden select-none"
      // Dropping an .svg file anywhere opens it, like «Importar .svg». Other files (fonts) are left to their own drop zones.
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = [...e.dataTransfer.files].find((f) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name));
        if (!file) return;
        e.preventDefault();
        void handleImportSvgFile(file);
      }}
    >
      <TopBar
        isPluginMode={isPluginMode}
        loadedLayerId={loadedLayerId}
        uiTheme={uiTheme}
        onToggleTheme={handleToggleTheme}
        onOpenAbout={() => setAboutOpen(true)}
        uiLocale={uiLocale}
        onLocaleChange={setUiLocale}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenNewDocument={() => setNewDocumentModalOpen(true)}
        onImportSvgFile={handleImportSvgFile}
        audit={audit}
        onOpenExport={() => setExportModalOpen(true)}
        onPluginCommit={() => dispatchPluginCommit()}
        onSelectAuditTab={() => setRightTab('audit')}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <LeftStudioPanel
          activeTab={leftTab}
          onTabChange={setLeftTab}
          doc={doc}
          selectedLayerIds={selectedLayerIds}
          onSelectLayers={(ids) => {
            setSelectedLayerIds(ids);
            setSelectedNodeIndex(null);
          }}
          onUpdateLayer={handleUpdateLayer}
          onDeleteLayer={handleDeleteLayer}
          onDuplicateLayer={handleDuplicateLayer}
          onReorderLayer={handleReorderLayer}
          onGroupSelected={handleGroupSelected}
          onUngroupSelected={handleUngroupSelected}
          onConvertSelectedToPath={handleConvertSelectedToPath}
          onExpandLetteringToGlyphs={handleExpandLetteringToGlyphs}
          onLayerContextMenu={(layerId, clientX, clientY) => {
            if (!selectedLayerIds.includes(layerId)) {
              setSelectedLayerIds([layerId]);
            }
            setContextMenu({
              kind: 'layer',
              x: clientX,
              y: clientY,
              layerId,
            });
          }}
          createSubTab={createSubTab}
          onCreateSubTabChange={setCreateSubTab}
          lettering={lettering}
          onLetteringChange={handleLetteringChange}
          fontCatalog={fontCatalog}
          fontWarning={fontWarning}
          onUploadFontFile={handleUploadFontFile}
          onGenerateAllLanguages={handleGenerateAllLanguages}
          multilangCount={availableLangs.length}
          iconConfig={iconConfig}
          onIconConfigChange={handleIconConfigChange}
          onGenerateIconNow={handleGenerateIconNow}
          totalPathLength={pathMetrics.totalLength}
          textureConfig={textureConfig}
          onTextureConfigChange={handleTextureConfigChange}
          rawXmlDraft={rawXmlDraft}
          onRawXmlDraftChange={setRawXmlDraft}
          onApplyRawXml={handleApplyRawXml}
          onHardenFilters={handleHardenFilters}
          onNormalizeCanonical={handleNormalizeCanonical}
          pipelineOptions={pipelineOptions}
          onPipelineOptionsChange={(patch) =>
            setPipelineOptions((prev) => ({ ...prev, ...patch }))
          }
          pipelineBlockedError={pipelineBlockedError}
          audit={audit}
          uiLocale={uiLocale}
        />

        <VectorCanvas
          doc={doc}
          svgXml={activeSvgXml}
          activeTool={activeTool}
          onToolChange={(t) => {
            setActiveTool(t);
            if (t === 'text') {
              setLeftTab('create');
              setCreateSubTab('lettering');
            }
          }}
          selectedLayerIds={selectedLayerIds}
          onSelectLayers={setSelectedLayerIds}
          selectedNodeIndex={selectedNodeIndex}
          onSelectNodeIndex={setSelectedNodeIndex}
          onUpdateLayer={handleUpdateLayer}
          onUpdatePathCommands={handleUpdatePathCommands}
          onAddLayer={handleAddLayer}
          onConvertSelectedToPath={handleConvertSelectedToPath}
          onExpandLetteringToGlyphs={handleExpandLetteringToGlyphs}
          onFocusCreateLettering={() => {
            setLeftTab('create');
            setCreateSubTab('lettering');
          }}
          backdrop={backdrop}
          onBackdropChange={setBackdrop}
          showRulers={showRulers}
          onToggleRulers={() => setShowRulers((v) => !v)}
          showSafeGuides={showSafeGuides}
          onToggleSafeGuides={() => setShowSafeGuides((v) => !v)}
          wireframe={wireframe}
          onToggleWireframe={() => setWireframe((v) => !v)}
          snapToGrid={snapToGrid}
          onToggleSnapToGrid={() => setSnapToGrid((v) => !v)}
          gridStep={snapGridStep}
          onNormalizeViewBox={handleNormalizeCanonical}
          canvasSizePopoverOpen={canvasSizePopoverOpen}
          onToggleCanvasSizePopover={() => setCanvasSizePopoverOpen((v) => !v)}
          onCloseCanvasSizePopover={() => setCanvasSizePopoverOpen(false)}
          onResizeCanvas={handleResizeCanvas}
          fitTrigger={fitTrigger}
          zoom100Trigger={zoom100Trigger}
          onContextMenuCanvas={({ clientX, clientY, svgX, svgY }) =>
            setContextMenu({ kind: 'canvas', x: clientX, y: clientY, svgX, svgY })
          }
          onContextMenuLayer={({ clientX, clientY, layerId, svgX, svgY }) =>
            setContextMenu({ kind: 'layer', x: clientX, y: clientY, layerId, svgX, svgY })
          }
          onContextMenuNode={({ clientX, clientY, layerId, nodeIndex, segmentIndex, segmentT, svgX, svgY }) =>
            setContextMenu({
              kind: 'node',
              x: clientX,
              y: clientY,
              layerId,
              nodeIndex,
              segmentIndex,
              segmentT,
              svgX,
              svgY,
            })
          }
          trimStart={exportMeta.trimStart}
          trimEnd={exportMeta.trimEnd}
          trimDuration={exportMeta.trimDuration}
          onTrimChange={(next) => setExportMeta((prev) => ({ ...prev, ...next }))}
          totalPathLength={pathMetrics.totalLength}
          pathSegmentCount={pathMetrics.segmentCount}
          edgeWarnings={edgeWarnings}
          availableLangs={availableLangs}
          activePreviewLang={activePreviewLang}
          onSelectPreviewLang={(lang) => {
            setActivePreviewLang(lang);
            const xml = svgRawXmlByLang[lang];
            if (xml) void ingestRawSvg(xml, { enablePrefixIds: false });
          }}
          uiLocale={uiLocale}
        />

        <RightInspectorPanel
          activeTab={rightTab}
          onTabChange={setRightTab}
          doc={doc}
          selectedLayerIds={selectedLayerIds}
          activeTool={activeTool}
          selectedNodeIndex={selectedNodeIndex}
          onSelectNodeIndex={setSelectedNodeIndex}
          onUpdateGlobal={handleUpdateGlobal}
          onSetLayerGradient={handleSetLayerGradient}
          onNormalizeViewBoxZero={handleNormalizeViewBoxZero}
          onFitViewBoxToContent={handleFitViewBoxToContent}
          onOpenCanvasSize={() => setCanvasSizePopoverOpen(true)}
          onUpdateLayer={handleUpdateLayer}
          onUpdatePathCommands={handleUpdatePathCommands}
          onCenterLayerPivot={handleCenterLayerPivot}
          onBakeLayerTransform={handleBakeLayerTransform}
          onConvertLayerToPath={handleConvertLayerToPath}
          onCombine={handleCombine}
          onRepeatLayer={handleRepeatLayer}
          onSwitchToNodeEdit={() => {
            setActiveTool('node');
            setSelectedNodeIndex(0);
          }}
          audit={audit}
          onAutoFixIssue={handleAutoFixIssue}
          onNormalizeCanonical={handleNormalizeCanonical}
          loadedLayerId={loadedLayerId}
          enabledLangs={lettering.enabledLangs}
          primaryLang={lettering.activeLang}
          svgRawXml={activeSvgXml}
          svgRawXmlByLang={svgRawXmlByLang}
          exportMeta={exportMeta}
          isPluginMode={isPluginMode}
          onOpenExportModal={() => setExportModalOpen(true)}
          onPluginCommit={() => dispatchPluginCommit()}
          uiLocale={uiLocale}
        />
      </div>

      {/* Live Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-md bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] border border-[var(--ui-border-strong)] text-xs font-medium shadow-md"
        >
          {toastMessage}
        </div>
      )}

      {aboutOpen && <AboutDialog uiLocale={uiLocale} onClose={() => setAboutOpen(false)} />}

      <ExportOimModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        svgRawXml={activeSvgXml}
        svgRawXmlByLang={svgRawXmlByLang}
        enabledLangs={lettering.enabledLangs}
        primaryLang={lettering.activeLang}
        meta={exportMeta}
        onMetaChange={(patch) => setExportMeta((prev) => ({ ...prev, ...patch }))}
        audit={audit}
        loadedLayerId={loadedLayerId}
        onSimulatePluginCommit={(msg) => dispatchPluginCommit(msg)}
        uiLocale={uiLocale}
      />

      <NewDocumentModal
        open={newDocumentModalOpen}
        onClose={() => setNewDocumentModalOpen(false)}
        onCreateDocument={(opts) => {
          void handleCreateNewDocument(opts);
        }}
        onOpenFile={(f) => void handleImportSvgFile(f)}
        uiLocale={uiLocale}
      />

      <ContextMenu
        open={contextMenu !== null}
        x={contextMenu?.x ?? 0}
        y={contextMenu?.y ?? 0}
        entries={contextMenuEntries}
        onClose={() => setContextMenu(null)}
      />
    </div>
  );
}
