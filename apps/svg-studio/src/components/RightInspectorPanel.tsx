/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  Sliders,
  ShieldCheck,
  Bot,
  FileCode2,
  AlertTriangle,
  AlertCircle,
  Info,
  Copy,
  Check,
  Download,
  Wrench,
  Crosshair,
  Spline,
  Sparkles,
  Maximize,
  Globe,
} from 'lucide-react';
import type {
  AuditReport,
  EditorTool,
  LangCode,
  OimExportMetadata,
  RightPanelTab,
} from '../types/oim';
import {
  computeLayerBBox,
  extractDefsPathMap,
  findLayerById,
  type PreserveAspectRatioAlign,
  type SvgDocument,
  type SvgGlobalAttributes,
  type SvgLayerNode,
} from '../engine/svgDocumentModel';
import {
  convertSegmentType,
  deletePathNode,
  parsePathToCommands,
  roundCoord,
  setNodeHandleMode,
  toggleSubpathClosed,
  type EditablePathCommand,
  type PathNodeHandleMode,
} from '../engine/pathEditor';
import {
  buildOimBatchDesignPayload,
  detectOimPlayerUnsupported,
  sanitizeSvgForOimPlayer,
  validateOimAccessibility,
} from '../engine/svgPipeline';
import {
  OIM_MCP_ENDPOINT,
  OIM_MCP_EXISTING_TOOLS,
  OIM_MCP_MISSING_TOOLS,
  buildOimMcpBatchDesignCall,
  buildOimMcpConfigSnippet,
} from '../engine/oimMcp';
import { UI_COPY, type UiLocale } from '../engine/uiLocale';

interface RightInspectorPanelProps {
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  // Document & Selection
  doc: SvgDocument;
  selectedLayerIds: string[];
  activeTool: EditorTool;
  selectedNodeIndex: number | null;
  onSelectNodeIndex: (idx: number | null) => void;
  onUpdateGlobal: (patch: Partial<SvgGlobalAttributes>, commitHistory?: boolean) => void;
  onNormalizeViewBoxZero: () => void;
  onFitViewBoxToContent: () => void;
  onOpenCanvasSize?: () => void;
  onUpdateLayer: (id: string, patch: Partial<SvgLayerNode>, commitHistory?: boolean) => void;
  onUpdatePathCommands: (id: string, commands: EditablePathCommand[], commitHistory?: boolean) => void;
  onCenterLayerPivot: (id: string) => void;
  onBakeLayerTransform: (id: string) => void;
  onConvertLayerToPath: (id: string) => void;
  onSwitchToNodeEdit: () => void;
  // Audit
  audit: AuditReport;
  onAutoFixIssue: (issueId: string) => void;
  onNormalizeCanonical?: () => void;
  // Official OIM MCP (no fake backend or model SDK)
  loadedLayerId?: string | null;
  enabledLangs: LangCode[];
  primaryLang: LangCode;
  // Output
  svgRawXml: string;
  svgRawXmlByLang: Partial<Record<LangCode, string>>;
  exportMeta: OimExportMetadata;
  isPluginMode: boolean;
  onOpenExportModal: () => void;
  onPluginCommit: () => void;
  uiLocale?: UiLocale;
}

const PAR_ALIGNMENTS: PreserveAspectRatioAlign[] = [
  'xMidYMid',
  'none',
  'xMinYMin',
  'xMidYMin',
  'xMaxYMin',
  'xMinYMid',
  'xMaxYMid',
  'xMinYMax',
  'xMidYMax',
  'xMaxYMax',
];

const OIM_PALETTE_VARS = [
  { label: 'primary', value: 'var(--oim-primary, #E8FF00)', swatch: '#E8FF00' },
  { label: 'accent', value: 'var(--oim-accent, #38BDF8)', swatch: '#38BDF8' },
  { label: 'outline', value: 'var(--oim-outline, #CBD5E1)', swatch: '#CBD5E1' },
  { label: 'text', value: 'var(--oim-text-primary, #F3F6FC)', swatch: '#F3F6FC' },
];

const BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'difference',
];

export function RightInspectorPanel({
  activeTab,
  onTabChange,
  doc,
  selectedLayerIds,
  activeTool,
  selectedNodeIndex,
  onSelectNodeIndex,
  onUpdateGlobal,
  onNormalizeViewBoxZero,
  onFitViewBoxToContent,
  onUpdateLayer,
  onUpdatePathCommands,
  onCenterLayerPivot,
  onBakeLayerTransform,
  onConvertLayerToPath,
  onSwitchToNodeEdit,
  audit,
  onAutoFixIssue,
  loadedLayerId,
  enabledLangs,
  primaryLang,
  svgRawXml,
  svgRawXmlByLang,
  exportMeta,
  isPluginMode,
  onOpenExportModal,
  onPluginCommit,
  uiLocale = 'es',
}: RightInspectorPanelProps) {
  const t = UI_COPY[uiLocale];
  const [inspectorScope, setInspectorScope] = useState<'global' | 'layer'>('global');
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [copiedMcpKey, setCopiedMcpKey] = useState<'config' | 'call' | null>(null);
  const [playerCompatibleQuickExport, setPlayerCompatibleQuickExport] = useState(true);

  const selectedLayer = useMemo(() => {
    if (selectedLayerIds.length !== 1) return null;
    return findLayerById(doc.layers, selectedLayerIds[0]);
  }, [doc.layers, selectedLayerIds]);

  const defsPathMap = useMemo(() => extractDefsPathMap(doc.defsXml), [doc.defsXml]);

  // Automatically switch scope when a layer is selected or deselected
  useEffect(() => {
    const nextScope: 'global' | 'layer' = selectedLayer ? 'layer' : 'global';
    setInspectorScope((prev) => (prev === nextScope ? prev : nextScope));
  }, [selectedLayer?.id]);

  // Parse path commands for numeric node inspector
  const pathCommands = useMemo(() => {
    if (selectedLayer?.kind === 'path' && selectedLayer.d) {
      return parsePathToCommands(selectedLayer.d);
    }
    return [];
  }, [selectedLayer]);

  const activeNodeCmd =
    selectedNodeIndex !== null && pathCommands[selectedNodeIndex]
      ? pathCommands[selectedNodeIndex]
      : null;

  const selectedLayerBox = useMemo(() => {
    if (!selectedLayer) return null;
    return computeLayerBBox(selectedLayer, defsPathMap);
  }, [selectedLayer, defsPathMap]);

  const handleNodeFieldChange = (
    field: 'x' | 'y' | 'cp1x' | 'cp1y' | 'cp2x' | 'cp2y',
    rawVal: string
  ) => {
    if (!selectedLayer || selectedNodeIndex === null || !activeNodeCmd) return;
    const num = parseFloat(rawVal);
    if (!Number.isFinite(num)) return;
    const next = pathCommands.map((c, idx) =>
      idx === selectedNodeIndex ? { ...c, [field]: num } : c
    );
    onUpdatePathCommands(selectedLayer.id, next, true);
  };

  const quickPlayerUnsupported = useMemo(
    () => detectOimPlayerUnsupported(svgRawXml),
    [svgRawXml]
  );

  const quickExportSvgXml = useMemo(() => {
    if (!playerCompatibleQuickExport || quickPlayerUnsupported.length === 0) return svgRawXml;
    return sanitizeSvgForOimPlayer(svgRawXml).xml;
  }, [svgRawXml, playerCompatibleQuickExport, quickPlayerUnsupported.length]);

  const mcpActiveLangs = useMemo(() => {
    const keys = Object.keys(svgRawXmlByLang) as LangCode[];
    if (keys.length > 0) return keys;
    return enabledLangs.length > 0 ? enabledLangs : ([primaryLang] as LangCode[]);
  }, [svgRawXmlByLang, enabledLangs, primaryLang]);

  const mcpAccessibility = useMemo(
    () => validateOimAccessibility(exportMeta.alt, mcpActiveLangs, exportMeta.decorative),
    [exportMeta.alt, mcpActiveLangs, exportMeta.decorative]
  );

  const mcpBatchCallJson = useMemo(() => {
    const safeMain = sanitizeSvgForOimPlayer(svgRawXml).xml;
    const safeByLang: Partial<Record<LangCode, string>> = {};
    for (const [lang, xml] of Object.entries(svgRawXmlByLang) as [LangCode, string | undefined][]) {
      if (xml) safeByLang[lang] = sanitizeSvgForOimPlayer(xml).xml;
    }
    const payload = buildOimBatchDesignPayload(
      safeMain,
      exportMeta,
      safeByLang,
      primaryLang,
      mcpActiveLangs
    );
    return JSON.stringify(buildOimMcpBatchDesignCall(payload), null, 2);
  }, [svgRawXml, svgRawXmlByLang, exportMeta, primaryLang, mcpActiveLangs]);

  const mcpConfigJson = useMemo(() => JSON.stringify(buildOimMcpConfigSnippet(), null, 2), []);

  const copyMcpText = async (key: 'config' | 'call', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMcpKey(key);
      setTimeout(() => setCopiedMcpKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const quickCopySvg = async () => {
    try {
      await navigator.clipboard.writeText(quickExportSvgXml);
      setCopiedSvg(true);
      setTimeout(() => setCopiedSvg(false), 1500);
    } catch {
      // ignore
    }
  };

  const quickDownloadSvg = () => {
    const blob = new Blob([quickExportSvgXml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportMeta.id || 'oim-asset'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const g = doc.global;

  return (
    <aside className="w-[332px] shrink-0 bg-[var(--ui-surface)] border-l border-[var(--ui-border)] flex flex-col overflow-hidden">
      {/* 4-Tab Header */}
      <div
        role="tablist"
        aria-label="Panel inspector derecho"
        className="h-11 shrink-0 border-b border-[var(--ui-border)] px-1.5 flex items-center gap-0.5"
      >
        {(
          [
            { id: 'inspector', label: t.tabInspector, icon: Sliders },
            { id: 'audit', label: t.tabAudit, icon: ShieldCheck },
            { id: 'agent', label: t.tabAgent, icon: Bot },
            { id: 'export', label: t.tabOutput, icon: FileCode2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                  : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: GLOBAL <SVG> + LAYER + NODE INSPECTOR ==================== */}
      {activeTab === 'inspector' && (
        <div className="flex-1 flex flex-col overflow-hidden text-xs">
          {/* Sub-toggle: Global <svg> vs Layer */}
          <div className="p-2 border-b border-[var(--ui-border)] grid grid-cols-2 gap-1 bg-[var(--ui-surface-subtle)]">
            <button
              type="button"
              data-testid="inspector-tab-global"
              onClick={() => setInspectorScope('global')}
              className={`py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                inspectorScope === 'global'
                  ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                  : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
              }`}
            >
              {t.scopeGlobal}
            </button>
            <button
              type="button"
              data-testid="inspector-tab-layer"
              disabled={!selectedLayer}
              onClick={() => setInspectorScope('layer')}
              className={`py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer transition-colors truncate disabled:opacity-35 ${
                inspectorScope === 'layer' && selectedLayer
                  ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                  : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
              }`}
            >
              {selectedLayer ? `${selectedLayer.id}` : t.scopeLayerNone}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* ---------- SCOPE A: GLOBAL <svg> INSPECTOR ---------- */}
            {inspectorScope === 'global' && (
              <>
                {/* viewBox & Dimensions */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ui-fg-secondary)]">{t.viewBoxTitle}</span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { key: 'minX', label: 'minX' },
                        { key: 'minY', label: 'minY' },
                        { key: 'width', label: 'width' },
                        { key: 'height', label: 'height' },
                      ] as const
                    ).map((f) => (
                      <div key={f.key}>
                        <label htmlFor={`global-vb-${f.key}`} className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                          {f.label}
                        </label>
                        <input
                          id={`global-vb-${f.key}`}
                          data-testid={`global-vb-${f.key}`}
                          type="number"
                          value={g.viewBox[f.key]}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (!Number.isFinite(val)) return;
                            onUpdateGlobal(
                              { viewBox: { ...g.viewBox, [f.key]: val } },
                              true
                            );
                          }}
                          className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={onNormalizeViewBoxZero}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] font-medium cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{t.normalizeZero}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onFitViewBoxToContent}
                      className="flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-[var(--ui-surface-muted)] hover:border-[var(--ui-accent)] border border-[var(--ui-border)] text-[11px] text-[var(--ui-fg)] cursor-pointer"
                    >
                      <Maximize className="w-3 h-3" />
                      <span>{t.fitContent}</span>
                    </button>
                  </div>

                  <label className="flex items-center justify-between text-[11px] text-[var(--ui-fg-secondary)] cursor-pointer pt-1">
                    <span>{t.responsiveMode}</span>
                    <input
                      type="checkbox"
                      checked={g.responsiveMode}
                      onChange={(e) => onUpdateGlobal({ responsiveMode: e.target.checked }, true)}
                      className="accent-[var(--ui-accent)]"
                    />
                  </label>

                  {!g.responsiveMode && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="global-svg-width" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                          width
                        </label>
                        <input
                          id="global-svg-width"
                          type="text"
                          value={g.width}
                          onChange={(e) => onUpdateGlobal({ width: e.target.value }, true)}
                          className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                        />
                      </div>
                      <div>
                        <label htmlFor="global-svg-height" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                          height
                        </label>
                        <input
                          id="global-svg-height"
                          type="text"
                          value={g.height}
                          onChange={(e) => onUpdateGlobal({ height: e.target.value }, true)}
                          className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                        />
                      </div>
                    </div>
                  )}
                </section>

                {/* preserveAspectRatio & overflow */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Encuadre &amp; Overflow</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="col-span-2">
                      <label htmlFor="global-par-align" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        preserveAspectRatio
                      </label>
                      <select
                        id="global-par-align"
                        data-testid="global-par-align"
                        value={g.preserveAspectRatioAlign}
                        onChange={(e) =>
                          onUpdateGlobal(
                            { preserveAspectRatioAlign: e.target.value as PreserveAspectRatioAlign },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        {PAR_ALIGNMENTS.map((al) => (
                          <option key={al} value={al}>
                            {al}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="global-par-mode" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        modo
                      </label>
                      <select
                        id="global-par-mode"
                        data-testid="global-par-mode"
                        disabled={g.preserveAspectRatioAlign === 'none'}
                        value={g.preserveAspectRatioMeetOrSlice}
                        onChange={(e) =>
                          onUpdateGlobal(
                            { preserveAspectRatioMeetOrSlice: e.target.value as 'meet' | 'slice' },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)] disabled:opacity-40"
                      >
                        <option value="meet">meet</option>
                        <option value="slice">slice</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="global-overflow" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        overflow
                      </label>
                      <select
                        id="global-overflow"
                        value={g.overflow}
                        onChange={(e) =>
                          onUpdateGlobal({ overflow: e.target.value as 'visible' | 'hidden' }, true)
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="visible">visible</option>
                        <option value="hidden">hidden</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="global-shape-rendering" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        shape-rendering
                      </label>
                      <select
                        id="global-shape-rendering"
                        value={g.shapeRendering}
                        onChange={(e) =>
                          onUpdateGlobal(
                            { shapeRendering: e.target.value as SvgGlobalAttributes['shapeRendering'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="auto">auto</option>
                        <option value="geometricPrecision">geometricPrecision</option>
                        <option value="crispEdges">crispEdges</option>
                        <option value="optimizeSpeed">optimizeSpeed</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="global-color-rendering" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        color-rendering
                      </label>
                      <select
                        id="global-color-rendering"
                        value={g.colorRendering}
                        onChange={(e) =>
                          onUpdateGlobal(
                            { colorRendering: e.target.value as SvgGlobalAttributes['colorRendering'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="auto">auto</option>
                        <option value="optimizeQuality">optimizeQuality</option>
                        <option value="optimizeSpeed">optimizeSpeed</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="global-cif" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        color-interpolation-filters
                      </label>
                      <select
                        id="global-cif"
                        value={g.colorInterpolationFilters}
                        onChange={(e) =>
                          onUpdateGlobal(
                            {
                              colorInterpolationFilters: e.target.value as 'sRGB' | 'linearRGB',
                            },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="sRGB">sRGB (Safari)</option>
                        <option value="linearRGB">linearRGB</option>
                      </select>
                    </div>
                  </div>
                </section>

                {/* Inherited Global Paint & OIM CSS Vars */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">{t.paintSection}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="global-color" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        color (currentColor)
                      </label>
                      <input
                        id="global-color"
                        type="text"
                        value={g.color}
                        placeholder="#E6ECF5"
                        onChange={(e) => onUpdateGlobal({ color: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="global-vector-effect" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        vector-effect
                      </label>
                      <select
                        id="global-vector-effect"
                        value={g.vectorEffect}
                        onChange={(e) =>
                          onUpdateGlobal(
                            { vectorEffect: e.target.value as SvgGlobalAttributes['vectorEffect'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">heredado</option>
                        <option value="none">none</option>
                        <option value="non-scaling-stroke">non-scaling-stroke</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="global-fill" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        fill global
                      </label>
                      <input
                        id="global-fill"
                        type="text"
                        value={g.fill}
                        placeholder="(sin definir)"
                        onChange={(e) => onUpdateGlobal({ fill: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="global-stroke" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        stroke global
                      </label>
                      <input
                        id="global-stroke"
                        type="text"
                        value={g.stroke}
                        placeholder="(sin definir)"
                        onChange={(e) => onUpdateGlobal({ stroke: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label htmlFor="global-sw" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        stroke-w
                      </label>
                      <input
                        id="global-sw"
                        type="text"
                        value={g.strokeWidth}
                        placeholder="-"
                        onChange={(e) => onUpdateGlobal({ strokeWidth: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="global-linecap" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        linecap
                      </label>
                      <select
                        id="global-linecap"
                        value={g.strokeLinecap}
                        onChange={(e) =>
                          onUpdateGlobal(
                            { strokeLinecap: e.target.value as SvgGlobalAttributes['strokeLinecap'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">-</option>
                        <option value="round">round</option>
                        <option value="butt">butt</option>
                        <option value="square">square</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="global-linejoin" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        linejoin
                      </label>
                      <select
                        id="global-linejoin"
                        value={g.strokeLinejoin}
                        onChange={(e) =>
                          onUpdateGlobal(
                            { strokeLinejoin: e.target.value as SvgGlobalAttributes['strokeLinejoin'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">-</option>
                        <option value="round">round</option>
                        <option value="miter">miter</option>
                        <option value="bevel">bevel</option>
                      </select>
                    </div>
                  </div>

                  {/* Quick OIM CSS Variable chips */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-[var(--ui-fg-muted)]">{t.cssVarHint}</span>
                    <div className="flex flex-wrap gap-1">
                      {OIM_PALETTE_VARS.map((v) => (
                        <button
                          key={v.label}
                          type="button"
                          title={v.value}
                          onClick={() => onUpdateGlobal({ color: v.value }, true)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] text-[10px] text-[var(--ui-fg-secondary)] cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: v.swatch }}
                          />
                          <span>{v.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Accessibility & Root Metadata */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Metadatos &amp; Accesibilidad Raíz</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="global-svg-id" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        id raíz
                      </label>
                      <input
                        id="global-svg-id"
                        type="text"
                        value={g.id}
                        placeholder="svg-graphic"
                        onChange={(e) => onUpdateGlobal({ id: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="global-svg-role" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        role
                      </label>
                      <select
                        id="global-svg-role"
                        value={g.role}
                        onChange={(e) =>
                          onUpdateGlobal({ role: e.target.value as 'img' | 'presentation' }, true)
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="img">img</option>
                        <option value="presentation">presentation</option>
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center justify-between text-[11px] text-[var(--ui-fg-secondary)] cursor-pointer">
                    <span>aria-hidden=&quot;true&quot; (decorativo)</span>
                    <input
                      type="checkbox"
                      checked={g.ariaHidden}
                      onChange={(e) => onUpdateGlobal({ ariaHidden: e.target.checked }, true)}
                      className="accent-[var(--ui-accent)]"
                    />
                  </label>

                  <div>
                    <label htmlFor="global-svg-title" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                      &lt;title&gt; accesible
                    </label>
                    <input
                      id="global-svg-title"
                      type="text"
                      value={g.title}
                      placeholder="Título descriptivo del SVG"
                      onChange={(e) => onUpdateGlobal({ title: e.target.value }, true)}
                      className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="global-svg-desc" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                      &lt;desc&gt;
                    </label>
                    <textarea
                      id="global-svg-desc"
                      rows={2}
                      value={g.desc}
                      placeholder="Descripción larga opcional"
                      onChange={(e) => onUpdateGlobal({ desc: e.target.value }, true)}
                      className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                    />
                  </div>
                </section>
              </>
            )}

            {/* ---------- SCOPE B: SELECTED LAYER & NUMERIC NODE INSPECTOR ---------- */}
            {inspectorScope === 'layer' && selectedLayer && (
              <>
                {/* NUMERIC NODE INSPECTOR (when in Node Edit mode with active node) */}
                {selectedLayer.kind === 'path' && activeTool === 'node' && activeNodeCmd && selectedNodeIndex !== null && (
                  <section
                    data-testid="numeric-node-inspector"
                    className="p-2.5 rounded-lg bg-[var(--ui-surface-muted)] border border-[var(--ui-accent)] space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--ui-fg)]">
                        Nodo #{selectedNodeIndex} ({activeNodeCmd.type})
                      </span>
                      <div className="flex items-center gap-1">
                        {(['corner', 'smooth', 'asymmetric'] as PathNodeHandleMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              onUpdatePathCommands(
                                selectedLayer.id,
                                setNodeHandleMode(pathCommands, selectedNodeIndex, m),
                                true
                              )
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                              (activeNodeCmd.handleMode ?? 'corner') === m
                                ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] font-bold'
                                : 'bg-[var(--ui-surface)] text-[var(--ui-fg-muted)]'
                            }`}
                          >
                            {m === 'corner' ? 'Esq' : m === 'smooth' ? 'Suav' : 'Asim'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {activeNodeCmd.type !== 'Z' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label htmlFor="node-x-input" className="block text-[10px] text-[var(--ui-fg-muted)]">
                            x
                          </label>
                          <input
                            id="node-x-input"
                            data-testid="node-x-input"
                            type="number"
                            step={0.5}
                            value={roundCoord(activeNodeCmd.x ?? 0, 1)}
                            onChange={(e) => handleNodeFieldChange('x', e.target.value)}
                            className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="node-y-input" className="block text-[10px] text-[var(--ui-fg-muted)]">
                            y
                          </label>
                          <input
                            id="node-y-input"
                            data-testid="node-y-input"
                            type="number"
                            step={0.5}
                            value={roundCoord(activeNodeCmd.y ?? 0, 1)}
                            onChange={(e) => handleNodeFieldChange('y', e.target.value)}
                            className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                          />
                        </div>
                      </div>
                    )}

                    {(activeNodeCmd.type === 'C' || activeNodeCmd.type === 'Q') && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label htmlFor="node-cp1x-input" className="block text-[10px] text-[var(--ui-fg)]">
                            cp1x
                          </label>
                          <input
                            id="node-cp1x-input"
                            type="number"
                            step={0.5}
                            value={roundCoord(activeNodeCmd.cp1x ?? 0, 1)}
                            onChange={(e) => handleNodeFieldChange('cp1x', e.target.value)}
                            className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="node-cp1y-input" className="block text-[10px] text-[var(--ui-fg)]">
                            cp1y
                          </label>
                          <input
                            id="node-cp1y-input"
                            type="number"
                            step={0.5}
                            value={roundCoord(activeNodeCmd.cp1y ?? 0, 1)}
                            onChange={(e) => handleNodeFieldChange('cp1y', e.target.value)}
                            className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                          />
                        </div>
                      </div>
                    )}

                    {activeNodeCmd.type === 'C' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label htmlFor="node-cp2x-input" className="block text-[10px] text-[var(--ui-fg)]">
                            cp2x
                          </label>
                          <input
                            id="node-cp2x-input"
                            type="number"
                            step={0.5}
                            value={roundCoord(activeNodeCmd.cp2x ?? 0, 1)}
                            onChange={(e) => handleNodeFieldChange('cp2x', e.target.value)}
                            className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="node-cp2y-input" className="block text-[10px] text-[var(--ui-fg)]">
                            cp2y
                          </label>
                          <input
                            id="node-cp2y-input"
                            type="number"
                            step={0.5}
                            value={roundCoord(activeNodeCmd.cp2y ?? 0, 1)}
                            onChange={(e) => handleNodeFieldChange('cp2y', e.target.value)}
                            className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1 pt-1">
                      <div className="flex items-center gap-1">
                        {(['L', 'Q', 'C'] as const).map((segType) => (
                          <button
                            key={segType}
                            type="button"
                            disabled={activeNodeCmd.type === 'M' || activeNodeCmd.type === 'Z'}
                            onClick={() =>
                              onUpdatePathCommands(
                                selectedLayer.id,
                                convertSegmentType(pathCommands, selectedNodeIndex, segType),
                                true
                              )
                            }
                            className={`px-2 py-0.5 rounded text-[10px] cursor-pointer disabled:opacity-35 ${
                              activeNodeCmd.type === segType
                                ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] font-bold'
                                : 'bg-[var(--ui-surface)] text-[var(--ui-fg-secondary)]'
                            }`}
                          >
                            {segType}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePathCommands(
                              selectedLayer.id,
                              toggleSubpathClosed(pathCommands, selectedNodeIndex),
                              true
                            )
                          }
                          className="px-2 py-0.5 rounded text-[10px] bg-[var(--ui-surface)] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] cursor-pointer"
                        >
                          Z
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = deletePathNode(pathCommands, selectedNodeIndex);
                          onUpdatePathCommands(selectedLayer.id, next, true);
                          onSelectNodeIndex(null);
                        }}
                        className="px-2 py-0.5 rounded bg-[var(--ui-surface-muted)] text-[var(--ui-fg)] text-[10px] cursor-pointer"
                      >
                        Eliminar
                      </button>
                    </div>
                  </section>
                )}

                {/* Layer Identity & Semantics */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ui-fg-secondary)]">{t.layerIdentity}</span>
                    <span className="text-[10px] text-[var(--ui-fg)]">&lt;{selectedLayer.kind}&gt;</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="layer-id-input" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        id semántico
                      </label>
                      <input
                        id="layer-id-input"
                        type="text"
                        value={selectedLayer.id}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, { id: e.target.value, name: e.target.value }, true)
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="layer-oim-role" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        data-oim-role
                      </label>
                      <input
                        id="layer-oim-role"
                        type="text"
                        value={selectedLayer.oimRole || ''}
                        placeholder="logo, glyph, accent..."
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { oimRole: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>

                  {selectedLayer.oimGlyph && (
                    <div className="flex items-center justify-between p-1.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] text-[11px]">
                      <span className="text-[var(--ui-fg-muted)]">data-oim-glyph</span>
                      <span className="font-bold text-[var(--ui-fg)]">{selectedLayer.oimGlyph}</span>
                    </div>
                  )}

                  {selectedLayer.kind === 'path' ? (
                    <button
                      type="button"
                      onClick={onSwitchToNodeEdit}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] border border-[var(--ui-accent)] text-[var(--ui-fg)] text-[11px] font-semibold cursor-pointer"
                    >
                      <Spline className="w-3.5 h-3.5" />
                      <span>Editar nodos Bézier ({pathCommands.length} comandos)</span>
                    </button>
                  ) : selectedLayer.kind !== 'group' ? (
                    <button
                      type="button"
                      onClick={() => onConvertLayerToPath(selectedLayer.id)}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] border border-[var(--ui-accent)] text-[var(--ui-fg)] text-[11px] font-semibold cursor-pointer"
                    >
                      <Spline className="w-3.5 h-3.5" />
                      <span>Convertir a trazado (&lt;path&gt;)</span>
                    </button>
                  ) : null}
                </section>

                {/* Transform & OIM Pivot */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ui-fg-secondary)]">Transformación &amp; Pivote</span>
                    <button
                      type="button"
                      onClick={() => onBakeLayerTransform(selectedLayer.id)}
                      className="text-[10px] text-[var(--ui-fg)] hover:underline cursor-pointer"
                    >
                      Hornear nodos
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { k: 'tx', label: 'X' },
                        { k: 'ty', label: 'Y' },
                        { k: 'rotation', label: 'Rot °' },
                      ] as const
                    ).map((f) => (
                      <div key={f.k}>
                        <label htmlFor={`layer-tf-${f.k}`} className="block text-[10px] text-[var(--ui-fg-muted)]">
                          {f.label}
                        </label>
                        <input
                          id={`layer-tf-${f.k}`}
                          type="number"
                          step={1}
                          value={roundCoord(selectedLayer[f.k], 1)}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) onUpdateLayer(selectedLayer.id, { [f.k]: v }, true);
                          }}
                          className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label htmlFor="layer-sx" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        scaleX
                      </label>
                      <input
                        id="layer-sx"
                        type="number"
                        step={0.05}
                        value={roundCoord(selectedLayer.scaleX, 2)}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) onUpdateLayer(selectedLayer.id, { scaleX: v }, true);
                        }}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="layer-sy" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        scaleY
                      </label>
                      <input
                        id="layer-sy"
                        type="number"
                        step={0.05}
                        value={roundCoord(selectedLayer.scaleY, 2)}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v)) onUpdateLayer(selectedLayer.id, { scaleY: v }, true);
                        }}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>

                  {/* Pivot */}
                  <div className="p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[var(--ui-fg)]">data-oim-pivot</span>
                      <button
                        type="button"
                        onClick={() => onCenterLayerPivot(selectedLayer.id)}
                        className="inline-flex items-center gap-1 text-[10px] text-[var(--ui-fg)] hover:underline cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3" />
                        <span>Centrar al BBox</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        aria-label="Pivot X"
                        type="number"
                        step={0.5}
                        value={roundCoord(selectedLayer.pivot?.x ?? selectedLayerBox?.cx ?? 0, 1)}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isFinite(v)) return;
                          onUpdateLayer(
                            selectedLayer.id,
                            {
                              pivot: {
                                x: v,
                                y: selectedLayer.pivot?.y ?? selectedLayerBox?.cy ?? 0,
                              },
                            },
                            true
                          );
                        }}
                        className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                      />
                      <input
                        aria-label="Pivot Y"
                        type="number"
                        step={0.5}
                        value={roundCoord(selectedLayer.pivot?.y ?? selectedLayerBox?.cy ?? 0, 1)}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isFinite(v)) return;
                          onUpdateLayer(
                            selectedLayer.id,
                            {
                              pivot: {
                                x: selectedLayer.pivot?.x ?? selectedLayerBox?.cx ?? 0,
                                y: v,
                              },
                            },
                            true
                          );
                        }}
                        className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>
                </section>

                {/* Fill & Stroke */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Relleno &amp; Trazo</span>

                  <div className="grid grid-cols-3 gap-1.5 items-end">
                    <div className="col-span-2">
                      <label htmlFor="layer-fill" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        fill (hex / none / currentColor / var)
                      </label>
                      <div className="flex items-center gap-1 mt-0.5">
                        <input
                          type="color"
                          aria-label="Selector color fill"
                          value={
                            selectedLayer.fill?.startsWith('#') && selectedLayer.fill.length === 7
                              ? selectedLayer.fill
                              : '#E8FF00'
                          }
                          onChange={(e) => onUpdateLayer(selectedLayer.id, { fill: e.target.value }, true)}
                          className="w-6 h-6 bg-transparent cursor-pointer shrink-0"
                        />
                        <input
                          id="layer-fill"
                          type="text"
                          value={selectedLayer.fill ?? ''}
                          placeholder="none"
                          onChange={(e) => onUpdateLayer(selectedLayer.id, { fill: e.target.value }, true)}
                          className="flex-1 min-w-0 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="layer-fill-op" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        fill-op
                      </label>
                      <input
                        id="layer-fill-op"
                        type="number"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedLayer.fillOpacity ?? '1'}
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { fillOpacity: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>

                  {/* Quick OIM CSS Palette chips for fill */}
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => onUpdateLayer(selectedLayer.id, { fill: 'none' }, true)}
                      className="px-1.5 py-0.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] text-[10px] text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
                    >
                      none
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateLayer(selectedLayer.id, { fill: 'currentColor' }, true)}
                      className="px-1.5 py-0.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] text-[10px] text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
                    >
                      currentColor
                    </button>
                    {OIM_PALETTE_VARS.slice(0, 2).map((v) => (
                      <button
                        key={v.label}
                        type="button"
                        title={v.value}
                        onClick={() => onUpdateLayer(selectedLayer.id, { fill: v.value }, true)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] text-[10px] text-[var(--ui-fg-secondary)] cursor-pointer"
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: v.swatch }} />
                        <span>{v.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 items-end pt-1">
                    <div className="col-span-2">
                      <label htmlFor="layer-stroke" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        stroke
                      </label>
                      <div className="flex items-center gap-1 mt-0.5">
                        <input
                          type="color"
                          aria-label="Selector color stroke"
                          value={
                            selectedLayer.stroke?.startsWith('#') && selectedLayer.stroke.length === 7
                              ? selectedLayer.stroke
                              : '#38BDF8'
                          }
                          onChange={(e) => onUpdateLayer(selectedLayer.id, { stroke: e.target.value }, true)}
                          className="w-6 h-6 bg-transparent cursor-pointer shrink-0"
                        />
                        <input
                          id="layer-stroke"
                          type="text"
                          value={selectedLayer.stroke ?? ''}
                          placeholder="none"
                          onChange={(e) => onUpdateLayer(selectedLayer.id, { stroke: e.target.value }, true)}
                          className="flex-1 min-w-0 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="layer-stroke-w" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        width
                      </label>
                      <input
                        id="layer-stroke-w"
                        type="number"
                        min={0}
                        step={0.5}
                        value={selectedLayer.strokeWidth ?? ''}
                        placeholder="0"
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { strokeWidth: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label htmlFor="layer-linecap" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        linecap
                      </label>
                      <select
                        id="layer-linecap"
                        value={selectedLayer.strokeLinecap ?? ''}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { strokeLinecap: e.target.value as SvgLayerNode['strokeLinecap'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">auto</option>
                        <option value="round">round</option>
                        <option value="butt">butt</option>
                        <option value="square">square</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="layer-linejoin" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        linejoin
                      </label>
                      <select
                        id="layer-linejoin"
                        value={selectedLayer.strokeLinejoin ?? ''}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { strokeLinejoin: e.target.value as SvgLayerNode['strokeLinejoin'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">auto</option>
                        <option value="round">round</option>
                        <option value="miter">miter</option>
                        <option value="bevel">bevel</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="layer-fill-rule" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        fill-rule
                      </label>
                      <select
                        id="layer-fill-rule"
                        value={selectedLayer.fillRule ?? ''}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { fillRule: e.target.value as SvgLayerNode['fillRule'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">nonzero</option>
                        <option value="evenodd">evenodd</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label htmlFor="layer-dasharray" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        dasharray
                      </label>
                      <input
                        id="layer-dasharray"
                        type="text"
                        value={selectedLayer.strokeDasharray ?? ''}
                        placeholder="4 2"
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { strokeDasharray: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="layer-dashoffset" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        dashoffset
                      </label>
                      <input
                        id="layer-dashoffset"
                        type="text"
                        value={selectedLayer.strokeDashoffset ?? ''}
                        placeholder="0"
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { strokeDashoffset: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="layer-miterlimit" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        miter
                      </label>
                      <input
                        id="layer-miterlimit"
                        type="text"
                        value={selectedLayer.strokeMiterlimit ?? ''}
                        placeholder="4"
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { strokeMiterlimit: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label htmlFor="layer-paint-order" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        paint-order
                      </label>
                      <select
                        id="layer-paint-order"
                        value={selectedLayer.paintOrder ?? ''}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { paintOrder: e.target.value as SvgLayerNode['paintOrder'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">normal</option>
                        <option value="stroke fill">stroke fill</option>
                        <option value="fill stroke">fill stroke</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="layer-vector-effect" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        vector-effect
                      </label>
                      <select
                        id="layer-vector-effect"
                        value={selectedLayer.vectorEffect ?? ''}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { vectorEffect: e.target.value as SvgLayerNode['vectorEffect'] },
                            true
                          )
                        }
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        <option value="">none</option>
                        <option value="non-scaling-stroke">non-scaling-stroke</option>
                      </select>
                    </div>
                  </div>
                </section>

                {/* Compositing & Effects */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Composición &amp; Efectos</span>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="layer-opacity" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        opacity
                      </label>
                      <input
                        id="layer-opacity"
                        type="number"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedLayer.opacity ?? '1'}
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { opacity: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="layer-blend" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        mix-blend-mode
                      </label>
                      <select
                        id="layer-blend"
                        value={selectedLayer.mixBlendMode ?? 'normal'}
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { mixBlendMode: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        {BLEND_MODES.map((bm) => (
                          <option key={bm} value={bm}>
                            {bm}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label htmlFor="layer-filter" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        filter
                      </label>
                      <input
                        id="layer-filter"
                        type="text"
                        value={selectedLayer.filter ?? ''}
                        placeholder="url(#...)"
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { filter: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[10px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="layer-clip" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        clip-path
                      </label>
                      <input
                        id="layer-clip"
                        type="text"
                        value={selectedLayer.clipPath ?? ''}
                        placeholder="url(#...)"
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { clipPath: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[10px] text-[var(--ui-fg)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="layer-mask" className="block text-[10px] text-[var(--ui-fg-muted)]">
                        mask
                      </label>
                      <input
                        id="layer-mask"
                        type="text"
                        value={selectedLayer.mask ?? ''}
                        placeholder="url(#...)"
                        onChange={(e) => onUpdateLayer(selectedLayer.id, { mask: e.target.value }, true)}
                        className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[10px] text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: OIM & SECURITY AUDITOR ==================== */}
      {activeTab === 'audit' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--ui-fg-secondary)]">{t.auditSection}</span>
              <span
                className={`font-bold tabular-nums ${
                  audit.status === 'green'
                    ? 'text-[var(--ui-fg)]'
                    : audit.status === 'amber'
                      ? 'text-[var(--ui-fg)]'
                      : 'text-[var(--ui-fg)]'
                }`}
              >
                {audit.score}/100
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)]">
                <div className="text-[10px] text-[var(--ui-fg-muted)]">Bytes Raw / Opt</div>
                <div className="tabular-nums text-xs font-semibold text-[var(--ui-fg)] mt-0.5">
                  {audit.metrics.rawBytes} → {audit.metrics.optimizedBytes} B
                </div>
                <div className="text-[10px] text-[var(--ui-fg)] tabular-nums">
                  -{audit.metrics.savedPercent}% ahorro AST
                </div>
              </div>

              <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)]">
                <div className="text-[10px] text-[var(--ui-fg-muted)]">Deflate + Base64</div>
                <div className="tabular-nums text-xs font-semibold text-[var(--ui-fg)] mt-0.5">
                  {audit.metrics.deflateBase64Bytes} B
                </div>
                <div className="text-[10px] text-[var(--ui-fg-muted)]">deflate + base64</div>
              </div>

              <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)]">
                <div className="text-[10px] text-[var(--ui-fg-muted)]">Geometría (Path AST)</div>
                <div className="tabular-nums text-xs font-semibold text-[var(--ui-fg)] mt-0.5">
                  {audit.nodeCount} nodos · {audit.pathCount}{' '}
                  {audit.pathCount === 1 ? 'trazo' : 'trazos'}
                </div>
                <div className="text-[10px] text-[var(--ui-fg)] tabular-nums truncate">
                  {audit.bezierCurveCount} Bézier (Q/C)
                </div>
              </div>

              <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)]">
                <div className="text-[10px] text-[var(--ui-fg-muted)]">Coste GPU Filtros</div>
                <div
                  className={`tabular-nums text-xs font-semibold mt-0.5 ${
                    audit.gpuCost.level === 'Bajo'
                      ? 'text-[var(--ui-fg)]'
                      : audit.gpuCost.level === 'Medio'
                        ? 'text-[var(--ui-fg)]'
                        : 'text-[var(--ui-fg)]'
                  }`}
                >
                  {audit.gpuCost.level} ({audit.gpuCost.score}/100)
                </div>
                <div className="text-[10px] text-[var(--ui-fg-muted)] tabular-nums">
                  oct:{audit.gpuCost.maxOctaves} · blur:{audit.gpuCost.maxBlurStdDev}
                </div>
              </div>
            </div>

          </section>

          <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
            <span className="font-semibold text-[var(--ui-fg-secondary)]">
              Hallazgos de Auditoría ({audit.issues.length})
            </span>

            {audit.issues.length === 0 ? (
              <div className="p-3 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[var(--ui-fg)] text-xs">
                {t.auditZeroIssues}
              </div>
            ) : (
              <div className="space-y-2">
                {audit.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`p-2.5 rounded border space-y-1.5 ${
                      issue.severity === 'error'
                        ? 'bg-[var(--ui-surface-muted)] border-[var(--ui-border-strong)]'
                        : issue.severity === 'warning'
                          ? 'bg-[var(--ui-surface-muted)] border-[var(--ui-border-strong)]'
                          : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5">
                        {issue.severity === 'error' ? (
                          <AlertCircle className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0 mt-0.5" />
                        ) : issue.severity === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0 mt-0.5" />
                        ) : (
                          <Info className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0 mt-0.5" />
                        )}
                        <span className="font-semibold text-[var(--ui-fg)] text-[11px]">
                          {issue.title}
                        </span>
                      </div>
                      {issue.autoFixable && (
                        <button
                          type="button"
                          onClick={() => onAutoFixIssue(issue.id)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] text-[10px] text-[var(--ui-fg)] shrink-0 cursor-pointer"
                        >
                          <Wrench className="w-2.5 h-2.5" />
                          <span>Corregir</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--ui-fg-muted)] leading-snug">{issue.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {audit.neutralized.length > 0 && (
            <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
              <span className="font-semibold text-[var(--ui-fg)]">
                Elementos Neutralizados ({audit.neutralized.length})
              </span>
              <ul className="space-y-1.5">
                {audit.neutralized.map((item, idx) => (
                  <li
                    key={idx}
                    className="p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] text-[11px] text-[var(--ui-fg-secondary)]"
                  >
                    <span className="text-[var(--ui-fg)]">[{item.stage}]</span> {item.detail}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* ==================== TAB 3: OFFICIAL OIM MCP ==================== */}
      {activeTab === 'agent' && (
        <div
          data-testid="agent-mcp-panel"
          className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs"
        >
          <section className="p-2.5 rounded-lg bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--ui-fg)]">{t.mcpTitle}</span>
            </div>
            <p className="text-[11px] text-[var(--ui-fg-muted)] leading-snug">
              {t.mcpDesc}
            </p>
            <code
              data-testid="agent-mcp-endpoint"
              className="block w-full px-2 py-1.5 rounded bg-[var(--ui-surface)] border border-[var(--ui-border)] font-mono text-[11px] text-[var(--ui-fg)] break-all"
            >
              {OIM_MCP_ENDPOINT}
            </code>
            <button
              type="button"
              data-testid="agent-copy-mcp-config"
              onClick={() => copyMcpText('config', mcpConfigJson)}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] text-[11px] font-medium text-[var(--ui-fg)] cursor-pointer"
            >
              {copiedMcpKey === 'config' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedMcpKey === 'config' ? t.mcpConfigCopied : t.mcpCopyConfig}</span>
            </button>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[var(--ui-fg-secondary)]">
                {t.mcpAvailable}
              </h3>
              <code className="font-mono text-[10px] text-[var(--ui-fg)]">
                {OIM_MCP_EXISTING_TOOLS[0].name}
              </code>
            </div>
            <p className="text-[11px] text-[var(--ui-fg-muted)] leading-snug">
              {OIM_MCP_EXISTING_TOOLS[0].purpose} El payload se genera con la copia compatible con el player.
            </p>

            {quickPlayerUnsupported.length > 0 && (
              <div className="p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Omitidos en el payload MCP (no soportados por player): {quickPlayerUnsupported.join(', ')}.
                </span>
              </div>
            )}

            {!mcpAccessibility.valid && (
              <div className="p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Falta texto <code className="font-mono">alt</code> en idioma(s) activo(s) antes de enviar a OIM.
                </span>
              </div>
            )}

            <pre
              data-testid="agent-mcp-batch-pre"
              className="max-h-52 overflow-auto p-2.5 rounded-lg bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] font-mono text-[10px] leading-relaxed text-[var(--ui-fg-secondary)] whitespace-pre-wrap break-all"
            >
              {mcpBatchCallJson}
            </pre>

            <button
              type="button"
              data-testid="agent-copy-batch-call"
              onClick={() => copyMcpText('call', mcpBatchCallJson)}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] text-xs font-semibold cursor-pointer"
            >
              {copiedMcpKey === 'call' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>
                {copiedMcpKey === 'call' ? t.mcpCallCopied : t.mcpCopyCall}
              </span>
            </button>
          </section>

          <section
            data-testid="agent-mcp-missing-tools"
            className="p-2.5 rounded-lg bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] space-y-2"
          >
            <div className="flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--ui-fg)]" />
              <div className="space-y-0.5">
                <h3 className="text-[11px] font-semibold text-[var(--ui-fg)]">
                  {t.mcpMissingTitle}
                </h3>
                <p className="text-[11px] text-[var(--ui-fg-secondary)] leading-snug">
                  {t.mcpMissingDesc}
                </p>
              </div>
            </div>

            {loadedLayerId && (
              <div className="px-2 py-1 rounded bg-[var(--ui-surface)] border border-[var(--ui-border)] text-[11px] text-[var(--ui-fg-secondary)]">
                Capa embebida activa: <code className="font-mono text-[var(--ui-fg)]">{loadedLayerId}</code>
              </div>
            )}

            <ul className="space-y-1.5">
              {OIM_MCP_MISSING_TOOLS.map((tool) => (
                <li
                  key={tool.name}
                  className="p-2 rounded bg-[var(--ui-surface)] border border-[var(--ui-border)] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-[11px] font-semibold text-[var(--ui-fg)]">
                      {tool.name}
                    </code>
                    <span className="text-[10px] text-[var(--ui-fg-muted)]">Pendiente MCP</span>
                  </div>
                  <p className="text-[11px] text-[var(--ui-fg-secondary)] leading-snug">
                    {tool.purpose}
                  </p>
                  {tool.fallbackNote && (
                    <p className="text-[10px] text-[var(--ui-fg-muted)] leading-snug">
                      {tool.fallbackNote}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {/* ==================== TAB 4: QUICK CLEAN SVG & PLUGIN OUTPUT ==================== */}
      {activeTab === 'export' && (
        <div className="flex-1 flex flex-col overflow-hidden p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--ui-fg-secondary)]">{t.outputTitle}</span>
            <span className="inline-flex items-center gap-1 text-[10px] text-[var(--ui-fg)]">
              <Globe className="w-3 h-3" />
              {Object.keys(svgRawXmlByLang).length || 1} idioma(s)
            </span>
          </div>

          {quickPlayerUnsupported.length > 0 && (
            <div
              data-testid="quick-export-player-warning"
              className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] space-y-1.5"
            >
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  No soportado por el player de OIM: {quickPlayerUnsupported.join(', ')}.
                </span>
              </div>
              <label className="flex items-center gap-1.5 text-[10px] text-[var(--ui-fg-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={playerCompatibleQuickExport}
                  onChange={(e) => setPlayerCompatibleQuickExport(e.target.checked)}
                  className="accent-[var(--ui-accent)]"
                />
                <span>Omitir en la exportación (el editor conserva los efectos)</span>
              </label>
            </div>
          )}

          <pre className="flex-1 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded-lg p-2.5 font-mono text-[10px] leading-relaxed text-[var(--ui-fg-secondary)] overflow-auto whitespace-pre-wrap break-all">
            {quickExportSvgXml}
          </pre>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={quickCopySvg}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] border border-[var(--ui-border-strong)] text-xs font-medium text-[var(--ui-fg)] cursor-pointer"
            >
              {copiedSvg ? <Check className="w-3.5 h-3.5 text-[var(--ui-fg)]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSvg ? t.copied : t.copySvg}</span>
            </button>
            <button
              type="button"
              onClick={quickDownloadSvg}
              className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-[var(--ui-surface-muted)] hover:border-[var(--ui-accent)] border border-[var(--ui-border)] text-xs font-medium text-[var(--ui-fg)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.downloadSvg}</span>
            </button>
          </div>

          {isPluginMode ? (
            <button
              type="button"
              onClick={onPluginCommit}
              className="w-full py-2 px-3 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] font-bold text-xs cursor-pointer"
            >
              {t.sendToOim}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenExportModal}
              className="w-full py-2 px-3 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] font-bold text-xs cursor-pointer"
            >
              {t.openExporter}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
