/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useRef, useState } from 'react';
import {
  Layers,
  Sparkles,
  Code2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  FolderPlus,
  FolderOpen,
  Spline,
  Upload,
  Globe,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Square,
  Circle,
  Minus,
  Hexagon,
  Folder,
  Link2,
} from 'lucide-react';
import type {
  AuditReport,
  IconConfig,
  LangCode,
  LeftStudioTab,
  LetteringConfig,
  OimColorRole,
  PipelineOptions,
  TextureConfig,
  TexturePresetId,
} from '../types/oim';
import { SUPPORTED_LANGS } from '../types/oim';
import type { FontCatalogEntry } from '../engine/fontCatalog';
import { ICON_PRESETS } from '../engine/iconGenerator';
import { TEXTURE_PRESETS } from '../engine/textureGenerator';
import { findLayerById, type SvgDocument, type SvgLayerNode } from '../engine/svgDocumentModel';
import { UI_COPY, type UiLocale } from '../engine/uiLocale';

interface LeftStudioPanelProps {
  activeTab: LeftStudioTab;
  onTabChange: (tab: LeftStudioTab) => void;
  // Document & Layer Tree
  doc: SvgDocument;
  selectedLayerIds: string[];
  onSelectLayers: (ids: string[]) => void;
  onUpdateLayer: (id: string, patch: Partial<SvgLayerNode>, commitHistory?: boolean) => void;
  onDeleteLayer: (id: string) => void;
  onDuplicateLayer: (id: string) => void;
  onReorderLayer: (id: string, dir: 'up' | 'down') => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onConvertSelectedToPath?: () => void;
  onExpandLetteringToGlyphs: () => void;
  onLayerContextMenu: (layerId: string, clientX: number, clientY: number) => void;
  // Create Sub-modules
  createSubTab: 'lettering' | 'icons' | 'textures';
  onCreateSubTabChange: (sub: 'lettering' | 'icons' | 'textures') => void;
  lettering: LetteringConfig;
  onLetteringChange: (patch: Partial<LetteringConfig>) => void;
  fontCatalog: FontCatalogEntry[];
  fontWarning: string | null;
  onUploadFontFile: (file: File) => void;
  onGenerateAllLanguages: () => void;
  multilangCount: number;
  iconConfig: IconConfig;
  onIconConfigChange: (patch: Partial<IconConfig>) => void;
  onGenerateIconNow: () => void;
  totalPathLength: number;
  onSimplifyLottie: () => void;
  textureConfig: TextureConfig;
  onTextureConfigChange: (patch: Partial<TextureConfig>) => void;
  // XML / AST
  rawXmlDraft: string;
  onRawXmlDraftChange: (v: string) => void;
  onApplyRawXml: () => void;
  onHardenFilters: () => void;
  onNormalizeCanonical?: () => void;
  pipelineOptions: PipelineOptions;
  onPipelineOptionsChange: (patch: Partial<PipelineOptions>) => void;
  pipelineBlockedError: string | null;
  audit: AuditReport;
  uiLocale?: UiLocale;
}

const LETTERING_PRESETS: { name: string; patch: Partial<LetteringConfig> }[] = [
  {
    name: 'Titular',
    patch: {
      fontSize: 82,
      curveMode: 'none',
      fillMode: 'linear',
      fillColor: '#E8FF00',
      fillColor2: '#38BDF8',
      extrudeDepth: 4,
      doubleStroke: false,
    },
  },
  {
    name: 'Arco Editorial',
    patch: {
      fontSize: 74,
      curveMode: 'arc',
      curveIntensity: 28,
      fillMode: 'solid',
      fillColor: '#F8FAFC',
      strokeWidth: 2.5,
      strokeColor: '#0B0D12',
      doubleStroke: true,
      innerStrokeColor: '#E8FF00',
      extrudeDepth: 0,
    },
  },
  {
    name: 'Onda Cinética',
    patch: {
      fontSize: 76,
      curveMode: 'wave',
      curveIntensity: 22,
      fillMode: 'linear',
      fillColor: '#38BDF8',
      fillColor2: '#E8FF00',
      extrudeDepth: 6,
      extrudeColor: '#1E293B',
      doubleStroke: false,
    },
  },
  {
    name: 'Sello 3D',
    patch: {
      fontSize: 88,
      curveMode: 'none',
      fillMode: 'radial',
      fillColor: '#E8FF00',
      fillColor2: '#A3E635',
      extrudeDepth: 8,
      extrudeAngle: 125,
      extrudeColor: '#0F172A',
      doubleStroke: true,
    },
  },
];

const COLOR_ROLES: OimColorRole[] = ['none', 'primary', 'accent', 'surface', 'outline', 'muted'];

function LayerKindIcon({ kind }: { kind: SvgLayerNode['kind'] }) {
  switch (kind) {
    case 'group':
      return <Folder className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0" aria-hidden="true" />;
    case 'path':
      return <Spline className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0" aria-hidden="true" />;
    case 'rect':
      return <Square className="w-3.5 h-3.5 text-[var(--ui-fg-muted)] shrink-0" aria-hidden="true" />;
    case 'circle':
    case 'ellipse':
      return <Circle className="w-3.5 h-3.5 text-[var(--ui-fg-muted)] shrink-0" aria-hidden="true" />;
    case 'line':
      return <Minus className="w-3.5 h-3.5 text-[var(--ui-fg-muted)] shrink-0" aria-hidden="true" />;
    case 'polygon':
      return <Hexagon className="w-3.5 h-3.5 text-[var(--ui-fg-muted)] shrink-0" aria-hidden="true" />;
    case 'use':
      return <Link2 className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0" aria-hidden="true" />;
  }
}

export function LeftStudioPanel({
  activeTab,
  onTabChange,
  doc,
  selectedLayerIds,
  onSelectLayers,
  onUpdateLayer,
  onDeleteLayer,
  onDuplicateLayer,
  onReorderLayer,
  onGroupSelected,
  onUngroupSelected,
  onExpandLetteringToGlyphs,
  onLayerContextMenu,
  createSubTab,
  onCreateSubTabChange,
  lettering,
  onLetteringChange,
  fontCatalog,
  fontWarning,
  onUploadFontFile,
  onGenerateAllLanguages,
  multilangCount,
  iconConfig,
  onIconConfigChange,
  onGenerateIconNow,
  totalPathLength,
  onSimplifyLottie,
  textureConfig,
  onTextureConfigChange,
  rawXmlDraft,
  onRawXmlDraftChange,
  onApplyRawXml,
  onHardenFilters,
  pipelineOptions,
  onPipelineOptionsChange,
  pipelineBlockedError,
  audit,
  uiLocale = 'es',
}: LeftStudioPanelProps) {
  const t = UI_COPY[uiLocale];
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editingIdLayer, setEditingIdLayer] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const primarySelected =
    selectedLayerIds.length === 1 ? findLayerById(doc.layers, selectedLayerIds[0]) : null;

  const handleFontDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFontFile(file);
  };

  const toggleEnabledLang = (code: LangCode) => {
    const exists = lettering.enabledLangs.includes(code);
    if (exists && lettering.enabledLangs.length <= 1) return;
    const next = exists
      ? lettering.enabledLangs.filter((c) => c !== code)
      : [...lettering.enabledLangs, code];
    onLetteringChange({
      enabledLangs: next,
      activeLang: next.includes(lettering.activeLang) ? lettering.activeLang : next[0],
    });
  };

  const commitRename = (layerId: string) => {
    const clean = renameDraft.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
    if (clean) {
      onUpdateLayer(layerId, { id: clean, name: clean }, true);
      onSelectLayers([clean]);
    }
    setEditingIdLayer(null);
  };

  const renderLayerTree = (nodes: SvgLayerNode[], depth = 0): React.ReactNode => {
    // Render top-most paint order first (reverse of SVG document order)
    const reversed = nodes.slice().reverse();
    return reversed.map((layer) => {
      const isSelected = selectedLayerIds.includes(layer.id);
      const isEditing = editingIdLayer === layer.id;

      return (
        <div key={layer.id}>
          <div
            data-testid={`layer-row-${layer.id}`}
            onClick={(e) => {
              if (e.shiftKey) {
                const exists = selectedLayerIds.includes(layer.id);
                onSelectLayers(
                  exists
                    ? selectedLayerIds.filter((x) => x !== layer.id)
                    : [...selectedLayerIds, layer.id]
                );
              } else {
                onSelectLayers([layer.id]);
              }
            }}
            onDoubleClick={() => {
              setEditingIdLayer(layer.id);
              setRenameDraft(layer.id);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onLayerContextMenu(layer.id, e.clientX, e.clientY);
            }}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            className={`group flex items-center gap-1.5 pr-1.5 py-1.5 rounded text-xs cursor-pointer transition-colors ${
              isSelected
                ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] border border-[var(--ui-accent)]'
                : 'text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)] border border-transparent'
            }`}
          >
            <LayerKindIcon kind={layer.kind} />

            {isEditing ? (
              <input
                type="text"
                autoFocus
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={() => commitRename(layer.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(layer.id);
                  if (e.key === 'Escape') setEditingIdLayer(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="flex-1 min-w-0 bg-[var(--ui-surface-muted)] border border-[var(--ui-accent)] rounded px-1 py-0.5 text-[11px] text-[var(--ui-fg)]"
              />
            ) : (
              <div className="flex-1 min-w-0 flex items-center gap-1.5">
                <span className="truncate font-medium text-[11px]">{layer.name || layer.id}</span>
                {layer.oimGlyph && (
                  <span className="text-[10px] px-1 rounded bg-[var(--ui-surface-muted)] text-[var(--ui-fg)] border border-[var(--ui-border)] shrink-0">
                    {layer.oimGlyph}
                  </span>
                )}
              </div>
            )}

            <div
              className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                title="Subir capa (z-index +)"
                aria-label={`Subir ${layer.id}`}
                onClick={() => onReorderLayer(layer.id, 'up')}
                className="p-0.5 rounded hover:bg-[var(--ui-surface-muted)] text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Bajar capa (z-index -)"
                aria-label={`Bajar ${layer.id}`}
                onClick={() => onReorderLayer(layer.id, 'down')}
                className="p-0.5 rounded hover:bg-[var(--ui-surface-muted)] text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
              <button
                type="button"
                title={layer.visible ? 'Ocultar capa' : 'Mostrar capa'}
                aria-label={layer.visible ? `Ocultar ${layer.id}` : `Mostrar ${layer.id}`}
                onClick={() => onUpdateLayer(layer.id, { visible: !layer.visible }, true)}
                className={`p-0.5 rounded hover:bg-[var(--ui-surface-muted)] cursor-pointer ${
                  layer.visible ? 'text-[var(--ui-fg-muted)]' : 'text-[var(--ui-fg)]'
                }`}
              >
                {layer.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              </button>
              <button
                type="button"
                title={layer.locked ? 'Desbloquear capa' : 'Bloquear capa'}
                aria-label={layer.locked ? `Desbloquear ${layer.id}` : `Bloquear ${layer.id}`}
                onClick={() => onUpdateLayer(layer.id, { locked: !layer.locked }, true)}
                className={`p-0.5 rounded hover:bg-[var(--ui-surface-muted)] cursor-pointer ${
                  layer.locked ? 'text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)]'
                }`}
              >
                {layer.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              </button>
            </div>
          </div>

          {layer.kind === 'group' && layer.children && layer.children.length > 0 && (
            <div className="mt-0.5 space-y-0.5">{renderLayerTree(layer.children, depth + 1)}</div>
          )}
        </div>
      );
    });
  };

  return (
    <aside className="w-[292px] shrink-0 bg-[var(--ui-surface)] border-r border-[var(--ui-border)] flex flex-col overflow-hidden">
      {/* 3 Primary Studio Tabs */}
      <div
        role="tablist"
        aria-label="Panel izquierdo del estudio"
        className="h-11 shrink-0 border-b border-[var(--ui-border)] px-2 flex items-center gap-1"
      >
        {(
          [
            { id: 'layers', label: t.tabLayers, icon: Layers },
            { id: 'create', label: t.tabCreate, icon: Sparkles },
            { id: 'xml', label: t.tabXml, icon: Code2 },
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
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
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

      {/* ==================== TAB 1: HIERARCHICAL LAYERS ==================== */}
      {activeTab === 'layers' && (
        <div className="flex-1 flex flex-col overflow-hidden text-xs">
          {/* Layer Quick Actions */}
          <div className="p-2.5 border-b border-[var(--ui-border)] space-y-2">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={selectedLayerIds.length === 0}
                  onClick={onGroupSelected}
                  title="Agrupar capas seleccionadas en <g>"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] disabled:opacity-35 text-[11px] text-[var(--ui-fg-secondary)] cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3" />
                  <span>{t.group}</span>
                </button>
                <button
                  type="button"
                  disabled={primarySelected?.kind !== 'group'}
                  onClick={onUngroupSelected}
                  title="Desagrupar <g>"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] disabled:opacity-35 text-[11px] text-[var(--ui-fg-secondary)] cursor-pointer"
                >
                  <FolderOpen className="w-3 h-3" />
                  <span>{t.ungroup}</span>
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!primarySelected}
                  onClick={() => primarySelected && onDuplicateLayer(primarySelected.id)}
                  title="Duplicar capa"
                  aria-label="Duplicar capa seleccionada"
                  className="p-1 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] disabled:opacity-35 text-[var(--ui-fg-secondary)] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={!primarySelected}
                  onClick={() => primarySelected && onDeleteLayer(primarySelected.id)}
                  title="Eliminar capa"
                  aria-label="Eliminar capa seleccionada"
                  className="p-1 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-border-strong)] disabled:opacity-35 text-[var(--ui-fg)] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Layer Tree List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {doc.layers.length === 0 ? (
              <div className="p-4 text-center text-[11px] text-[var(--ui-fg-muted)]">
                {t.emptyLayers}
              </div>
            ) : (
              renderLayerTree(doc.layers, 0)
            )}
          </div>

          {/* Footer metadata (duplicate actions merged into TopBar, Crear -> Lettering, and Inspector) */}
          <div className="px-2.5 py-2 border-t border-[var(--ui-border)] bg-[var(--ui-surface-subtle)]">
            <div className="flex items-center justify-between text-[10px] text-[var(--ui-fg-muted)]">
              <span>{t.doubleClickRename}</span>
              <span className="tabular-nums">{doc.layers.length} {t.rootCount}</span>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: CREATE (LETTERING / ICONS / TEXTURES) ==================== */}
      {activeTab === 'create' && (
        <div className="flex-1 flex flex-col overflow-hidden text-xs">
          <div className="px-2.5 py-2 border-b border-[var(--ui-border)] grid grid-cols-3 gap-1 bg-[var(--ui-surface-subtle)]">
            {(
              [
                { id: 'lettering', label: t.subLettering },
                { id: 'icons', label: t.subIcons },
                { id: 'textures', label: t.subTextures },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => onCreateSubTabChange(sub.id)}
                className={`py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  createSubTab === sub.id
                    ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                    : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* SUB-TAB A: LETTERING */}
            {createSubTab === 'lettering' && (
              <>
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ui-fg-secondary)]">Idiomas activos</span>
                    <span className="text-[10px] text-[var(--ui-fg-muted)] tabular-nums">
                      {multilangCount} generados
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {SUPPORTED_LANGS.map((lang) => {
                      const isActive = lettering.activeLang === lang.code;
                      const isEnabled = lettering.enabledLangs.includes(lang.code);
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => {
                            if (!isEnabled) {
                              onLetteringChange({
                                enabledLangs: [...lettering.enabledLangs, lang.code],
                                activeLang: lang.code,
                              });
                            } else {
                              onLetteringChange({ activeLang: lang.code });
                            }
                          }}
                          className={`px-2 py-1 rounded text-[11px] transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] font-bold'
                              : isEnabled
                                ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] border border-[var(--ui-border-strong)]'
                                : 'bg-[var(--ui-surface-muted)] text-[var(--ui-fg-muted)] border border-[var(--ui-border)] hover:text-[var(--ui-fg-secondary)]'
                          }`}
                        >
                          {lang.label}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="lettering-text-input" className="text-[11px] text-[var(--ui-fg-muted)]">
                        Texto ({lettering.activeLang.toUpperCase()})
                      </label>
                      {lettering.enabledLangs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => toggleEnabledLang(lettering.activeLang)}
                          className="text-[10px] text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
                        >
                          Quitar idioma
                        </button>
                      )}
                    </div>
                    <textarea
                      id="lettering-text-input"
                      rows={2}
                      value={lettering.textsByLang[lettering.activeLang] ?? ''}
                      onChange={(e) =>
                        onLetteringChange({
                          textsByLang: {
                            ...lettering.textsByLang,
                            [lettering.activeLang]: e.target.value,
                          },
                        })
                      }
                      className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2.5 py-1.5 text-xs text-[var(--ui-fg)] focus:outline-none focus:border-[var(--ui-accent)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={onExpandLetteringToGlyphs}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] font-bold text-[11px] cursor-pointer"
                    >
                      <Spline className="w-3.5 h-3.5" />
                      <span>Expandir letras a nodos editables</span>
                    </button>
                    <button
                      type="button"
                      onClick={onGenerateAllLanguages}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] border border-[var(--ui-border-strong)] text-[var(--ui-fg)] font-semibold text-[11px] cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Generar todos los idiomas ({lettering.enabledLangs.length})</span>
                    </button>
                  </div>
                </section>

                {/* Font Selector */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <label htmlFor="font-catalog-select" className="block font-semibold text-[var(--ui-fg-secondary)]">
                    Fuente vectorial (opentype.js)
                  </label>
                  <select
                    id="font-catalog-select"
                    value={lettering.fontId}
                    onChange={(e) => onLetteringChange({ fontId: e.target.value })}
                    className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2.5 py-1.5 text-xs text-[var(--ui-fg)]"
                  >
                    {fontCatalog.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleFontDrop}
                    className="border border-dashed border-[var(--ui-border-strong)] hover:border-[var(--ui-accent)] rounded-lg p-2 bg-[var(--ui-surface-muted)] text-center"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".ttf,.otf,.woff"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUploadFontFile(file);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ui-fg)] hover:underline cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Cargar .TTF / .OTF / .WOFF</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-[var(--ui-fg-muted)] tabular-nums">
                    <span>
                      Bézier (Q/C): <strong className="text-[var(--ui-fg)]">{audit.bezierCurveCount}</strong>
                    </span>
                    <span>
                      Nodos: <strong className="text-[var(--ui-fg)]">{audit.nodeCount}</strong>
                    </span>
                  </div>

                  {fontWarning && (
                    <div className="p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] flex gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{fontWarning}</span>
                    </div>
                  )}
                </section>

                {/* Presets */}
                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Presets rápidos</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {LETTERING_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => onLetteringChange(preset.patch)}
                        className="px-2 py-1.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] text-[11px] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] text-left cursor-pointer"
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Typography & Style */}
                <section className="space-y-2.5 border-t border-[var(--ui-border)] pt-3">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <label htmlFor="letter-size" className="text-[var(--ui-fg-muted)]">Tamaño</label>
                      <span className="tabular-nums">{lettering.fontSize}px</span>
                    </div>
                    <input
                      id="letter-size"
                      type="range"
                      min={28}
                      max={140}
                      value={lettering.fontSize}
                      onChange={(e) => onLetteringChange({ fontSize: Number(e.target.value) })}
                      className="w-full accent-[var(--ui-accent)]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <label htmlFor="letter-tracking" className="text-[var(--ui-fg-muted)]">Tracking</label>
                        <span className="tabular-nums">{lettering.letterSpacing}</span>
                      </div>
                      <input
                        id="letter-tracking"
                        type="range"
                        min={-6}
                        max={28}
                        value={lettering.letterSpacing}
                        onChange={(e) => onLetteringChange({ letterSpacing: Number(e.target.value) })}
                        className="w-full accent-[var(--ui-accent)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <label htmlFor="extrude-depth" className="text-[var(--ui-fg-muted)]">Extrusión 3D</label>
                        <span className="tabular-nums">{lettering.extrudeDepth}</span>
                      </div>
                      <input
                        id="extrude-depth"
                        type="range"
                        min={0}
                        max={12}
                        value={lettering.extrudeDepth}
                        onChange={(e) => onLetteringChange({ extrudeDepth: Number(e.target.value) })}
                        className="w-full accent-[var(--ui-accent)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1 bg-[var(--ui-surface-muted)] p-0.5 rounded border border-[var(--ui-border)]">
                    {(
                      [
                        { id: 'none', label: 'Recto' },
                        { id: 'arc', label: 'Arco' },
                        { id: 'wave', label: 'Onda' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onLetteringChange({ curveMode: c.id })}
                        className={`py-1 rounded text-[11px] cursor-pointer ${
                          lettering.curveMode === c.id
                            ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] font-semibold'
                            : 'text-[var(--ui-fg-muted)]'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>

                  {lettering.curveMode !== 'none' && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <label htmlFor="curve-intensity" className="text-[var(--ui-fg-muted)]">Curvatura</label>
                        <span className="tabular-nums">{lettering.curveIntensity}</span>
                      </div>
                      <input
                        id="curve-intensity"
                        type="range"
                        min={-50}
                        max={50}
                        value={lettering.curveIntensity}
                        onChange={(e) => onLetteringChange({ curveIntensity: Number(e.target.value) })}
                        className="w-full accent-[var(--ui-accent)]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-1 bg-[var(--ui-surface-muted)] p-0.5 rounded border border-[var(--ui-border)]">
                    {(
                      [
                        { id: 'solid', label: 'Sólido' },
                        { id: 'linear', label: 'Lineal' },
                        { id: 'radial', label: 'Radial' },
                      ] as const
                    ).map((fm) => (
                      <button
                        key={fm.id}
                        type="button"
                        onClick={() => onLetteringChange({ fillMode: fm.id })}
                        className={`py-1 rounded text-[11px] cursor-pointer ${
                          lettering.fillMode === fm.id
                            ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] font-semibold'
                            : 'text-[var(--ui-fg-muted)]'
                        }`}
                      >
                        {fm.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1">
                      <span className="text-[11px] text-[var(--ui-fg-muted)]">Color 1</span>
                      <input
                        type="color"
                        value={lettering.fillColor}
                        onChange={(e) => onLetteringChange({ fillColor: e.target.value })}
                        className="w-6 h-5 bg-transparent cursor-pointer"
                      />
                    </label>
                    {lettering.fillMode !== 'solid' && (
                      <label className="flex items-center justify-between bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1">
                        <span className="text-[11px] text-[var(--ui-fg-muted)]">Color 2</span>
                        <input
                          type="color"
                          value={lettering.fillColor2}
                          onChange={(e) => onLetteringChange({ fillColor2: e.target.value })}
                          className="w-6 h-5 bg-transparent cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                </section>
              </>
            )}

            {/* SUB-TAB B: ICONS */}
            {createSubTab === 'icons' && (
              <>
                <section className="space-y-2">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Outline vs Sólido</span>
                  <div className="grid grid-cols-2 gap-1 bg-[var(--ui-surface-muted)] p-0.5 rounded border border-[var(--ui-border)]">
                    <button
                      type="button"
                      onClick={() =>
                        onIconConfigChange({
                          renderMode: 'outline',
                          fillColorRole: 'none',
                          strokeWidth: Math.max(1.5, Math.min(2.5, iconConfig.strokeWidth)),
                        })
                      }
                      className={`py-1.5 rounded text-xs font-medium cursor-pointer ${
                        iconConfig.renderMode === 'outline'
                          ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                          : 'text-[var(--ui-fg-muted)]'
                      }`}
                    >
                      Outline (Trim)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onIconConfigChange({
                          renderMode: 'solid',
                          fillColorRole: 'primary',
                        })
                      }
                      className={`py-1.5 rounded text-xs font-medium cursor-pointer ${
                        iconConfig.renderMode === 'solid'
                          ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                          : 'text-[var(--ui-fg-muted)]'
                      }`}
                    >
                      Sólido / Propio
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--ui-fg-muted)]">
                    {iconConfig.renderMode === 'outline'
                      ? 'Emite <path fill="none"> directos aptos para trimDuration y strokeColorRole.'
                      : 'Estilos propios integrados en el SVG (omite fillColor/strokeColor externos en MCP).'}
                  </p>
                </section>

                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Presets paramétricos</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ICON_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onIconConfigChange({
                            presetId: preset.id,
                            category: preset.category,
                          })
                        }
                        className={`p-2 rounded border text-left cursor-pointer ${
                          iconConfig.presetId === preset.id
                            ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)] text-[var(--ui-fg)]'
                            : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] text-[var(--ui-fg-secondary)] hover:border-[var(--ui-accent)]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold truncate">{preset.name}</div>
                        <div className="text-[10px] text-[var(--ui-fg-muted)] capitalize">{preset.category}</div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <label htmlFor="icon-stroke-w" className="text-[var(--ui-fg-muted)]">Grosor</label>
                        <span className="tabular-nums">{iconConfig.strokeWidth}</span>
                      </div>
                      <input
                        id="icon-stroke-w"
                        type="range"
                        min={iconConfig.renderMode === 'outline' ? 1.5 : 0}
                        max={iconConfig.renderMode === 'outline' ? 2.5 : 5}
                        step={0.1}
                        value={iconConfig.strokeWidth}
                        onChange={(e) => onIconConfigChange({ strokeWidth: Number(e.target.value) })}
                        className="w-full accent-[var(--ui-accent)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <label htmlFor="icon-sides" className="text-[var(--ui-fg-muted)]">Lados</label>
                        <span className="tabular-nums">{iconConfig.sides}</span>
                      </div>
                      <input
                        id="icon-sides"
                        type="range"
                        min={3}
                        max={12}
                        value={iconConfig.sides}
                        onChange={(e) => onIconConfigChange({ sides: Number(e.target.value) })}
                        className="w-full accent-[var(--ui-accent)]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-2 py-1">
                      <span className="text-[11px] text-[var(--ui-fg-muted)]">Stroke</span>
                      <input
                        type="color"
                        value={iconConfig.strokeColor}
                        onChange={(e) => onIconConfigChange({ strokeColor: e.target.value })}
                        className="w-6 h-5 bg-transparent cursor-pointer"
                      />
                    </label>
                    <select
                      aria-label="strokeColorRole"
                      value={iconConfig.strokeColorRole}
                      onChange={(e) =>
                        onIconConfigChange({ strokeColorRole: e.target.value as OimColorRole })
                      }
                      className="bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] text-[var(--ui-fg)]"
                    >
                      {COLOR_ROLES.map((r) => (
                        <option key={r} value={r}>
                          rol: {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={onGenerateIconNow}
                    className="w-full py-1.5 px-3 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] font-bold text-[11px] cursor-pointer"
                  >
                    Cargar icono en el lienzo
                  </button>
                </section>

                <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--ui-fg-secondary)]">Trim &amp; Lottie</span>
                    <span className="text-[11px] text-[var(--ui-fg)] tabular-nums">
                      {totalPathLength}u
                    </span>
                  </div>
                  {audit.lottieCompatible ? (
                    <div className="p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Compatible con Lottie y trimDuration.</span>
                    </div>
                  ) : (
                    <div className="p-2 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] space-y-1.5">
                      <div>Bloqueadores: {audit.lottieBlockers.join(', ')}.</div>
                      <button
                        type="button"
                        onClick={onSimplifyLottie}
                        className="w-full py-1 px-2 rounded bg-[var(--ui-surface-muted)] hover:bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[var(--ui-fg)] font-semibold cursor-pointer"
                      >
                        Simplificar a Hex limpio
                      </button>
                    </div>
                  )}
                </section>
              </>
            )}

            {/* SUB-TAB C: TEXTURES */}
            {createSubTab === 'textures' && (
              <>
                <section className="space-y-1.5">
                  <span className="font-semibold text-[var(--ui-fg-secondary)]">Filtros y Patrones (Safari sRGB)</span>
                  {TEXTURE_PRESETS.map((preset) => {
                    const active = textureConfig.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onTextureConfigChange({
                            preset: preset.id as TexturePresetId,
                            applyMode: preset.kind === 'pattern' ? 'pattern_overlay' : 'filter',
                          })
                        }
                        className={`w-full p-2 rounded border text-left cursor-pointer ${
                          active
                            ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)]'
                            : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] hover:border-[var(--ui-accent)]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className={`text-xs font-semibold ${active ? 'text-[var(--ui-fg)]' : 'text-[var(--ui-fg)]'}`}>
                            {preset.name}
                          </span>
                          <span className="text-[10px] text-[var(--ui-fg-muted)]">
                            {preset.kind === 'pattern' ? '<pattern>' : '<filter>'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--ui-fg-muted)] mt-0.5">{preset.description}</p>
                      </button>
                    );
                  })}
                </section>

                {textureConfig.preset !== 'none' && (
                  <section className="space-y-2.5 border-t border-[var(--ui-border)] pt-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <label htmlFor="tex-intensity" className="text-[var(--ui-fg-muted)]">Intensidad</label>
                        <span className="tabular-nums">{Math.round(textureConfig.intensity * 100)}%</span>
                      </div>
                      <input
                        id="tex-intensity"
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={textureConfig.intensity}
                        onChange={(e) => onTextureConfigChange({ intensity: Number(e.target.value) })}
                        className="w-full accent-[var(--ui-accent)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <label htmlFor="tex-octaves" className="text-[var(--ui-fg-muted)]">numOctaves (máx. 3)</label>
                        <span className="tabular-nums text-[var(--ui-fg)]">{textureConfig.octaves}</span>
                      </div>
                      <input
                        id="tex-octaves"
                        type="range"
                        min={1}
                        max={3}
                        step={1}
                        value={textureConfig.octaves}
                        onChange={(e) => onTextureConfigChange({ octaves: Number(e.target.value) })}
                        className="w-full accent-[var(--ui-accent)]"
                      />
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 3: BIDIRECTIONAL XML / AST ==================== */}
      {activeTab === 'xml' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="raw-xml-editor" className="font-semibold text-[var(--ui-fg-secondary)]">
                Código SVG Bidireccional
              </label>
              <span className="text-[10px] text-[var(--ui-fg-muted)] tabular-nums">
                {rawXmlDraft.length} chars
              </span>
            </div>
            <textarea
              id="raw-xml-editor"
              rows={11}
              value={rawXmlDraft}
              onChange={(e) => onRawXmlDraftChange(e.target.value)}
              spellCheck={false}
              className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded-lg p-2.5 font-mono text-[11px] leading-relaxed text-[var(--ui-fg)] focus:outline-none focus:border-[var(--ui-accent)]"
            />
          </div>

          {pipelineBlockedError && (
            <div className="p-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border-strong)] text-[11px] text-[var(--ui-fg)] flex gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{pipelineBlockedError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onApplyRawXml}
            className="w-full py-2 px-3 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] font-bold text-xs cursor-pointer"
          >
            {t.applyXml}
          </button>

          <div className="grid grid-cols-1 gap-1.5 border-t border-[var(--ui-border)] pt-3">
            <button
              type="button"
              onClick={onHardenFilters}
              className="w-full py-1.5 px-2.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] text-[var(--ui-fg)] text-[11px] cursor-pointer"
            >
              {t.hardenFilters}
            </button>
          </div>

          <section className="space-y-2.5 border-t border-[var(--ui-border)] pt-3">
            <span className="font-semibold text-[var(--ui-fg-secondary)]">Opciones AST &amp; Seguridad</span>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <label htmlFor="ast-precision" className="text-[var(--ui-fg-muted)]">Precisión decimal</label>
                <span className="tabular-nums">{pipelineOptions.decimalPrecision}</span>
              </div>
              <input
                id="ast-precision"
                type="range"
                min={0}
                max={3}
                step={1}
                value={pipelineOptions.decimalPrecision}
                onChange={(e) =>
                  onPipelineOptionsChange({ decimalPrecision: Number(e.target.value) })
                }
                className="w-full accent-[var(--ui-accent)]"
              />
            </div>

            <label className="flex items-center justify-between text-[11px] text-[var(--ui-fg-secondary)] cursor-pointer">
              <span>Prefijado automático prefixIds</span>
              <input
                type="checkbox"
                checked={pipelineOptions.enablePrefixIds}
                onChange={(e) => onPipelineOptionsChange({ enablePrefixIds: e.target.checked })}
                className="accent-[var(--ui-accent)]"
              />
            </label>
          </section>
        </div>
      )}
    </aside>
  );
}
