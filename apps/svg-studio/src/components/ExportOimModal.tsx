/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useMemo, useState } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
  Image as ImageIcon,
  Send,
  FileCode2,
  Terminal,
  Globe,
} from 'lucide-react';
import type {
  AuditReport,
  LangCode,
  OimColorRole,
  OimExportMetadata,
  OimPluginCommitMessage,
} from '../types/oim';
import { SUPPORTED_LANGS } from '../types/oim';
import {
  buildOimBatchDesignPayload,
  buildOimExportPayload,
  detectOimPlayerUnsupported,
  sanitizeSvgForOimPlayer,
  validateOimAccessibility,
} from '../engine/svgPipeline';
import { rasterizeSvgToPng } from '../engine/domSvgUtils';
import { buildOimSvgCommitMessage } from '../engine/externalBridge';
import { UI_COPY, type UiLocale } from '../engine/uiLocale';

interface ExportOimModalProps {
  open: boolean;
  onClose: () => void;
  svgRawXml: string;
  svgRawXmlByLang: Partial<Record<LangCode, string>>;
  enabledLangs: LangCode[];
  primaryLang: LangCode;
  meta: OimExportMetadata;
  onMetaChange: (patch: Partial<OimExportMetadata>) => void;
  audit: AuditReport;
  loadedLayerId?: string | null;
  onSimulatePluginCommit?: (msg: OimPluginCommitMessage) => void;
  uiLocale?: UiLocale;
}

const COLOR_ROLES: { value: OimColorRole; label: string }[] = [
  { value: 'none', label: 'Sin rol semántico' },
  { value: 'primary', label: 'primary' },
  { value: 'accent', label: 'accent' },
  { value: 'surface', label: 'surface' },
  { value: 'outline', label: 'outline' },
  { value: 'muted', label: 'muted' },
];

type OutputTab = 'clean_svg' | 'mcp_batch' | 'multilang_pack' | 'plugin_sim';

export function ExportOimModal({
  open,
  onClose,
  svgRawXml,
  svgRawXmlByLang,
  enabledLangs,
  primaryLang,
  meta,
  onMetaChange,
  audit,
  loadedLayerId,
  onSimulatePluginCommit,
  uiLocale = 'es',
}: ExportOimModalProps) {
  const t = UI_COPY[uiLocale];
  const [activeOutput, setActiveOutput] = useState<OutputTab>('clean_svg');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pngExporting, setPngExporting] = useState(false);
  const [pluginSentBanner, setPluginSentBanner] = useState<string | null>(null);
  const [playerCompatibleExport, setPlayerCompatibleExport] = useState(true);

  // Strictly validate ONLY active languages (never ask for inactive FR/PT/IT)
  const activeLangs = useMemo(() => {
    const keys = Object.keys(svgRawXmlByLang) as LangCode[];
    if (keys.length > 0) return keys;
    return enabledLangs.length > 0 ? enabledLangs : ([primaryLang] as LangCode[]);
  }, [svgRawXmlByLang, enabledLangs, primaryLang]);

  const playerUnsupported = useMemo(() => {
    const set = new Set<string>(detectOimPlayerUnsupported(svgRawXml));
    for (const langXml of Object.values(svgRawXmlByLang)) {
      if (langXml) {
        for (const feature of detectOimPlayerUnsupported(langXml)) {
          set.add(feature);
        }
      }
    }
    return [...set];
  }, [svgRawXml, svgRawXmlByLang]);

  const effectiveSvgXml = useMemo(() => {
    if (!playerCompatibleExport || playerUnsupported.length === 0) return svgRawXml;
    return sanitizeSvgForOimPlayer(svgRawXml).xml;
  }, [svgRawXml, playerCompatibleExport, playerUnsupported.length]);

  const effectiveSvgXmlByLang = useMemo<Partial<Record<LangCode, string>>>(() => {
    if (!playerCompatibleExport || playerUnsupported.length === 0) return svgRawXmlByLang;
    const next: Partial<Record<LangCode, string>> = {};
    for (const [lang, xml] of Object.entries(svgRawXmlByLang) as [LangCode, string | undefined][]) {
      if (xml) next[lang] = sanitizeSvgForOimPlayer(xml).xml;
    }
    return next;
  }, [svgRawXmlByLang, playerCompatibleExport, playerUnsupported.length]);

  const accessibility = useMemo(
    () => validateOimAccessibility(meta.alt, activeLangs, meta.decorative),
    [meta.alt, activeLangs, meta.decorative]
  );

  const shapePayload = useMemo(
    () => buildOimExportPayload(effectiveSvgXml, meta, effectiveSvgXmlByLang, primaryLang, activeLangs),
    [effectiveSvgXml, meta, effectiveSvgXmlByLang, primaryLang, activeLangs]
  );

  const batchPayload = useMemo(
    () => buildOimBatchDesignPayload(effectiveSvgXml, meta, effectiveSvgXmlByLang, primaryLang, activeLangs),
    [effectiveSvgXml, meta, effectiveSvgXmlByLang, primaryLang, activeLangs]
  );

  const pluginCommitPayload = useMemo<OimPluginCommitMessage>(() => {
    const vbW = audit.viewBox?.width ?? meta.width;
    const vbH = audit.viewBox?.height ?? meta.height;
    return buildOimSvgCommitMessage({
      layerId: loadedLayerId ?? (meta.id.trim() || undefined),
      svg: svgRawXml,
      svgByLang: svgRawXmlByLang,
      viewBox: { width: vbW, height: vbH },
      isOutline: meta.isOutline,
      bytesRaw: audit.metrics.rawBytes,
      bytesDeflateB64: audit.metrics.deflateBase64Bytes,
      alt: shapePayload.alt,
      decorative: meta.decorative,
      playerCompatible: playerCompatibleExport,
    });
  }, [
    loadedLayerId,
    svgRawXml,
    svgRawXmlByLang,
    audit,
    meta,
    shapePayload.alt,
    playerCompatibleExport,
  ]);

  const outputs = useMemo(() => {
    const mcpJson = JSON.stringify(batchPayload, null, 2);
    const multilangPack = JSON.stringify(
      {
        id: shapePayload.id,
        svgRawXmlByLang: shapePayload.svgRawXmlByLang ?? { [primaryLang]: shapePayload.svgRawXml },
        mediaPropioPorIdioma: shapePayload.mediaPropioPorIdioma ?? {},
        alt: shapePayload.alt,
        decorative: shapePayload.decorative,
      },
      null,
      2
    );
    return {
      clean_svg: effectiveSvgXml,
      mcp_batch: mcpJson,
      multilang_pack: multilangPack,
      plugin_sim: JSON.stringify(pluginCommitPayload, null, 2),
    };
  }, [batchPayload, shapePayload, effectiveSvgXml, primaryLang, pluginCommitPayload]);

  if (!open) return null;

  const canExportCleanSvg = !audit.hasTextTags;
  const canExportMcp = accessibility.valid && !audit.hasTextTags;
  const canCopyActive = activeOutput === 'clean_svg' ? canExportCleanSvg : canExportMcp;

  const handleCopy = async (key: string, text: string) => {
    if (!canCopyActive) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadSvg = (xml = effectiveSvgXml, suffix = '') => {
    if (!canExportCleanSvg) return;
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meta.id || 'oim-asset'}${suffix}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadTestPng = async () => {
    setPngExporting(true);
    try {
      const vbW = Math.max(256, Math.round((audit.viewBox?.width ?? 512) * 2));
      const vbH = Math.max(128, Math.round((audit.viewBox?.height ?? 140) * 2));
      const snap = await rasterizeSvgToPng(effectiveSvgXml, Math.min(1600, vbW), Math.min(1200, vbH), 'dark');
      const a = document.createElement('a');
      a.href = snap.dataUrl;
      a.download = `${meta.id || 'oim-asset'}-preview.png`;
      a.click();
    } finally {
      setPngExporting(false);
    }
  };

  const handleDispatchPluginSim = () => {
    onSimulatePluginCommit?.(pluginCommitPayload);
    setPluginSentBanner(
      `Evento OIM_SVG_COMMIT (${pluginCommitPayload.viewBox.width}×${pluginCommitPayload.viewBox.height}, ${pluginCommitPayload.meta.bytesDeflateB64} B deflate) enviado.`
    );
    setTimeout(() => setPluginSentBanner(null), 3500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-oim-title"
      className="fixed inset-0 z-50 bg-[var(--ui-overlay)] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl flex flex-col overflow-hidden shadow-lg">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--ui-border)] flex items-center justify-between">
          <div>
            <h2 id="export-oim-title" className="text-base font-bold text-[var(--ui-fg)]">
              {t.exportTitle}
            </h2>
            <p className="text-xs text-[var(--ui-fg-muted)]">
              {uiLocale === 'en'
                ? 'Download clean SVG, test PNG, MCP payload, or embedded plugin event.'
                : 'Descarga SVG limpio, PNG de prueba, payload MCP o evento plugin.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar modal de exportación"
            onClick={onClose}
            className="p-1.5 rounded text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] hover:bg-[var(--ui-active-bg)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Contract, Outline vs Own-Style, Active-Language Alt */}
          <div className="lg:col-span-5 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-[var(--ui-fg-secondary)]">{t.exportParams}</h3>
                {loadedLayerId && (
                  <span
                    data-testid="export-loaded-layer-id"
                    className="text-[11px] text-[var(--ui-fg-muted)] truncate max-w-[190px]"
                    title={`Capa embebida cargada desde OIM Studio: ${loadedLayerId}`}
                  >
                    Capa: <code className="font-mono text-[var(--ui-fg)]">{loadedLayerId}</code>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="oim-layer-id" className="block text-[11px] text-[var(--ui-fg-muted)] mb-1">
                    ID de capa (slug)
                  </label>
                  <input
                    id="oim-layer-id"
                    type="text"
                    value={meta.id}
                    onChange={(e) => onMetaChange({ id: e.target.value })}
                    className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1.5 text-xs text-[var(--ui-fg)]"
                  />
                </div>
                <div>
                  <label htmlFor="oim-project-id" className="block text-[11px] text-[var(--ui-fg-muted)] mb-1">
                    project_id (MCP)
                  </label>
                  <input
                    id="oim-project-id"
                    type="text"
                    value={meta.projectId}
                    onChange={(e) => onMetaChange({ projectId: e.target.value })}
                    placeholder="<PROJECT_UUID>"
                    className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1.5 text-xs text-[var(--ui-fg)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {(['x', 'y', 'width', 'height'] as const).map((field) => (
                  <div key={field}>
                    <label htmlFor={`oim-meta-${field}`} className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                      {field}
                    </label>
                    <input
                      id={`oim-meta-${field}`}
                      type="number"
                      value={meta[field]}
                      onChange={(e) => onMetaChange({ [field]: Number(e.target.value) || 0 })}
                      className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-xs tabular-nums text-[var(--ui-fg)]"
                    />
                  </div>
                ))}
              </div>

              {/* Strict Outline vs Own-Style Separation */}
              <div className="p-2.5 rounded-lg bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] space-y-2">
                <label className="flex items-center justify-between text-xs text-[var(--ui-fg)] font-medium cursor-pointer">
                  <span>Icono Outline (con stroke/trim externo)</span>
                  <input
                    data-testid="export-is-outline-toggle"
                    type="checkbox"
                    checked={meta.isOutline}
                    onChange={(e) => onMetaChange({ isOutline: e.target.checked })}
                    className="accent-[var(--ui-accent)]"
                  />
                </label>
                <p className="text-[11px] text-[var(--ui-fg-muted)] leading-snug">
                  {meta.isOutline
                    ? 'Emite fillColor: "transparent", strokeColor, strokeWidth, strokeColorRole y trim* en el snippet MCP.'
                    : 'Estilos propios del SVG: omite completamente fillColor, strokeColor, strokeWidth y roles para no contaminar el diseño.'}
                </p>

                {meta.isOutline && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label htmlFor="oim-stroke-role" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        strokeColorRole
                      </label>
                      <select
                        id="oim-stroke-role"
                        value={meta.strokeColorRole}
                        onChange={(e) => onMetaChange({ strokeColorRole: e.target.value as OimColorRole })}
                        className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                      >
                        {COLOR_ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="oim-outline-sw" className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5">
                        strokeWidth
                      </label>
                      <input
                        id="oim-outline-sw"
                        type="number"
                        step={0.5}
                        min={0.5}
                        value={meta.strokeWidth}
                        onChange={(e) => onMetaChange({ strokeWidth: Number(e.target.value) || 2 })}
                        className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded px-2 py-1 text-[11px] text-[var(--ui-fg)]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Active-Languages-Only Accessibility Validation */}
            <div className="border-t border-[var(--ui-border)] pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--ui-fg-secondary)]">
                  Accesibilidad (solo idiomas activos: {activeLangs.map((l) => l.toUpperCase()).join(', ')})
                </h3>
                <label className="flex items-center gap-1.5 text-xs text-[var(--ui-fg-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={meta.decorative}
                    onChange={(e) => onMetaChange({ decorative: e.target.checked })}
                    className="accent-[var(--ui-accent)]"
                  />
                  <span>decorative</span>
                </label>
              </div>

              {!meta.decorative && (
                <div className="space-y-2">
                  {activeLangs.map((lang) => {
                    const langMeta = SUPPORTED_LANGS.find((l) => l.code === lang);
                    const val = meta.alt[lang] ?? '';
                    const over = val.length > 300;
                    return (
                      <div key={lang}>
                        <div className="flex items-center justify-between text-[11px] mb-0.5">
                          <label htmlFor={`alt-input-${lang}`} className="text-[var(--ui-fg-muted)]">
                            alt ({langMeta?.native ?? lang.toUpperCase()})
                          </label>
                          <span className={`tabular-nums ${over ? 'text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)]'}`}>
                            {val.length}/300
                          </span>
                        </div>
                        <input
                          id={`alt-input-${lang}`}
                          data-testid={`alt-input-${lang}`}
                          type="text"
                          value={val}
                          placeholder={`Descripción accesible en ${lang.toUpperCase()}...`}
                          onChange={(e) =>
                            onMetaChange({
                              alt: { ...meta.alt, [lang]: e.target.value },
                            })
                          }
                          className={`w-full bg-[var(--ui-surface-muted)] border rounded px-2.5 py-1.5 text-xs text-[var(--ui-fg)] ${
                            over || !val.trim() ? 'border-[var(--ui-border-strong)]' : 'border-[var(--ui-border)]'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {!accessibility.valid && (
                <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-xs text-[var(--ui-fg)] space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Falta alt en idioma(s) activo(s)</span>
                  </div>
                  {accessibility.errors.map((err, i) => (
                    <p key={i} className="text-[11px]">
                      {err}
                    </p>
                  ))}
                </div>
              )}

              {audit.hasTextTags && (
                <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-xs text-[var(--ui-fg)]">
                  Bloqueado: el SVG contiene &lt;text&gt;. Expande la tipografía a trazados antes de exportar.
                </div>
              )}

              {playerUnsupported.length > 0 && (
                <div
                  data-testid="export-player-warning"
                  className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-xs text-[var(--ui-fg)] space-y-2"
                >
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        Efectos no soportados por el player de OIM
                      </div>
                      <p className="text-[11px] text-[var(--ui-fg-secondary)] leading-snug">
                        Detectado: {playerUnsupported.join(', ')}. El player no dibuja estos efectos.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-start gap-2 text-[11px] text-[var(--ui-fg)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      data-testid="export-player-compat-toggle"
                      checked={playerCompatibleExport}
                      onChange={(e) => setPlayerCompatibleExport(e.target.checked)}
                      className="mt-0.5 accent-[var(--ui-accent)]"
                    />
                    <span>
                      {playerCompatibleExport
                        ? 'Exportando copia compatible (efectos omitidos solo en la exportación; el editor conserva tu diseño).'
                        : 'Manteniendo efectos no soportados (el SVG exportado depende de ellos).'}
                    </span>
                  </label>
                </div>
              )}

              {canExportMcp && (
                <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-xs text-[var(--ui-fg)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {playerUnsupported.length > 0 && !playerCompatibleExport
                      ? 'Listo para exportar con advertencias de compatibilidad del player.'
                      : t.exportReady}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Primary Clean SVG + Secondary MCP Snippet + Plugin Sim */}
          <div className="lg:col-span-7 flex flex-col min-h-[380px]">
            <div className="grid grid-cols-4 gap-1 bg-[var(--ui-surface-muted)] p-1 rounded-lg border border-[var(--ui-border)] mb-3">
              {(
                [
                  { id: 'clean_svg', label: t.exportTabClean, icon: FileCode2 },
                  { id: 'mcp_batch', label: t.exportTabMcp, icon: Terminal },
                  { id: 'multilang_pack', label: t.exportTabMultilang, icon: Globe },
                  { id: 'plugin_sim', label: t.exportTabPlugin, icon: Send },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`export-tab-${tab.id}`}
                    onClick={() => setActiveOutput(tab.id)}
                    className={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      activeOutput === tab.id
                        ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                        : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded-lg p-3 overflow-auto font-mono text-[11px] leading-relaxed text-[var(--ui-fg-secondary)] max-h-[340px]">
              <pre data-testid="export-output-pre" className="whitespace-pre-wrap break-all">
                {outputs[activeOutput]}
              </pre>
            </div>

            {pluginSentBanner && (
              <div className="mt-2 p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)]">
                {pluginSentBanner}
              </div>
            )}

            {/* Per-language quick SVG downloads when multilang is active */}
            {activeOutput === 'clean_svg' && Object.keys(effectiveSvgXmlByLang).length > 1 && (
              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-[var(--ui-fg-muted)]">Descargar por idioma:</span>
                {(Object.entries(effectiveSvgXmlByLang) as [LangCode, string][]).map(([lang, xml]) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleDownloadSvg(xml, `-${lang}`)}
                    className="px-2 py-0.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] text-[11px] text-[var(--ui-fg)] cursor-pointer"
                  >
                    .svg ({lang.toUpperCase()})
                  </button>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] tabular-nums text-[var(--ui-fg-muted)]">
                Raw: {audit.metrics.rawBytes} B · Opt: {audit.metrics.optimizedBytes} B · Deflate+B64:{' '}
                {audit.metrics.deflateBase64Bytes} B
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={!canCopyActive}
                  onClick={() => handleCopy(activeOutput, outputs[activeOutput])}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--ui-border)] bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] disabled:opacity-40 text-xs font-medium text-[var(--ui-fg)] cursor-pointer"
                >
                  {copiedKey === activeOutput ? (
                    <Check className="w-3.5 h-3.5 text-[var(--ui-fg)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === activeOutput ? 'Copiado' : 'Copiar'}</span>
                </button>

                <button
                  type="button"
                  disabled={pngExporting}
                  onClick={handleDownloadTestPng}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--ui-border)] bg-[var(--ui-surface-muted)] hover:border-[var(--ui-accent)] text-xs font-medium text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{pngExporting ? 'PNG...' : 'PNG prueba'}</span>
                </button>

                {activeOutput === 'plugin_sim' ? (
                  <button
                    type="button"
                    onClick={handleDispatchPluginSim}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-xs font-bold text-[var(--ui-accent-fg)] cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Simular OIM_SVG_COMMIT</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canExportCleanSvg}
                    onClick={() => handleDownloadSvg()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] disabled:opacity-40 text-xs font-bold text-[var(--ui-accent-fg)] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar .svg</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
