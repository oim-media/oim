/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useState } from 'react';
import {
  X,
  FilePlus2,
  ArrowLeftRight,
  Sparkles,
  Square,
  Spline,
  Layers,
} from 'lucide-react';
import type { CanvasBackdrop } from '../types/oim';
import {
  CANVAS_PRESETS,
  type CanvasPresetId,
  type NewDocumentOptions,
  type NewDocumentStartMode,
} from '../engine/canvasPresets';
import { UI_COPY, type UiLocale } from '../engine/uiLocale';

interface NewDocumentModalProps {
  open: boolean;
  onClose: () => void;
  onCreateDocument: (options: NewDocumentOptions) => void;
  /** Opens an existing .svg instead of starting a new document. */
  onOpenFile?: (file: File) => void;
  uiLocale?: UiLocale;
}

const START_MODES: {
  id: NewDocumentStartMode;
  label: string;
  desc: string;
  icon: typeof Square;
}[] = [
  {
    id: 'empty',
    label: 'Lienzo vacío (0 capas)',
    desc: 'Documento completamente en blanco, sin capas ni <defs>.',
    icon: Square,
  },
  {
    id: 'outline_template',
    label: 'Plantilla Icono Outline',
    desc: 'Hereda fill="none" y stroke-width="2" en el <svg> raíz.',
    icon: Spline,
  },
  {
    id: 'sample_lettering',
    label: 'Ejemplo: Titular vectorial',
    desc: 'Carga el titular vectorial Bézier preconfigurado.',
    icon: Sparkles,
  },
  {
    id: 'sample_icon',
    label: 'Ejemplo: Icono Outline',
    desc: 'Carga un icono geométrico paramétrico listo para Trim.',
    icon: Layers,
  },
];

const INITIAL_BACKDROPS: { id: CanvasBackdrop; label: string }[] = [
  { id: 'checkerboard', label: 'Transparencia' },
  { id: 'dark', label: 'Oscuro' },
  { id: 'light', label: 'Claro' },
];

export function NewDocumentModal({
  open,
  onClose,
  onCreateDocument,
  onOpenFile,
  uiLocale = 'es',
}: NewDocumentModalProps) {
  const t = UI_COPY[uiLocale];
  const [presetId, setPresetId] = useState<CanvasPresetId | 'custom'>('sticker-512');
  const [width, setWidth] = useState<number>(512);
  const [height, setHeight] = useState<number>(512);
  const [startMode, setStartMode] = useState<NewDocumentStartMode>('empty');
  const [backdrop, setBackdrop] = useState<CanvasBackdrop>('checkerboard');
  const [docId, setDocId] = useState<string>('svg-asset');
  const [responsiveMode, setResponsiveMode] = useState<boolean>(true);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSelectPreset = (id: CanvasPresetId) => {
    const preset = CANVAS_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setPresetId(id);
    setWidth(preset.width);
    setHeight(preset.height);
  };

  const handleSwapOrientation = () => {
    setPresetId('custom');
    setWidth(height);
    setHeight(width);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanW = Math.max(8, Math.min(8192, Math.round(width) || 512));
    const cleanH = Math.max(8, Math.min(8192, Math.round(height) || 512));
    const cleanId = docId.trim().replace(/[^a-zA-Z0-9_-]/g, '-') || 'oim-asset';
    onCreateDocument({
      width: cleanW,
      height: cleanH,
      preset: presetId === 'custom' ? undefined : presetId,
      startMode,
      backdrop,
      id: cleanId,
      responsiveMode,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-doc-modal-title"
      data-testid="new-document-modal"
      className="fixed inset-0 z-50 bg-[var(--ui-overlay)] backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[600px] max-h-[90vh] bg-[var(--ui-surface)] border border-[var(--ui-border-strong)] rounded-xl shadow-lg flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--ui-border)] flex items-center justify-between bg-[var(--ui-surface-subtle)]">
          <div className="flex items-center gap-2">
            <FilePlus2 className="w-4 h-4 text-[var(--ui-fg)]" aria-hidden="true" />
            <h2
              id="new-doc-modal-title"
              className="text-sm font-bold text-[var(--ui-fg)] tracking-tight"
            >
              {t.newDocTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="p-1 rounded text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] hover:bg-[var(--ui-active-bg)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          {/* Quick Presets */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--ui-fg-secondary)]">
                {t.newDocPresets}
              </span>
              <span className="text-[10px] text-[var(--ui-fg-muted)] tabular-nums">
                viewBox: 0 0 {Math.max(8, Math.round(width) || 0)}{' '}
                {Math.max(8, Math.round(height) || 0)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {CANVAS_PRESETS.map((preset) => {
                const active = presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`new-doc-preset-${preset.id}`}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)] text-[var(--ui-fg)]'
                        : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] text-[var(--ui-fg-secondary)] hover:border-[var(--ui-accent)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] font-semibold truncate ${
                          active ? 'text-[var(--ui-fg)]' : 'text-[var(--ui-fg)]'
                        }`}
                      >
                        {preset.name}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10px] tabular-nums text-[var(--ui-fg-muted)]">
                      <span>{preset.shortLabel}</span>
                      {preset.recommendedGridStep === 1 && (
                        <span className="text-[var(--ui-fg)]">1px snap</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Custom Dimensions + Orientation Swap */}
          <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
            <span className="font-semibold text-[var(--ui-fg-secondary)]">Dimensiones exactas (enteros)</span>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label
                  htmlFor="new-doc-width"
                  className="block text-[10px] text-[var(--ui-fg-muted)] mb-1"
                >
                  Ancho (px)
                </label>
                <input
                  id="new-doc-width"
                  data-testid="new-doc-width"
                  type="number"
                  min={8}
                  max={8192}
                  step={1}
                  value={width}
                  onChange={(e) => {
                    setPresetId('custom');
                    setWidth(Math.max(1, Math.round(Number(e.target.value) || 0)));
                  }}
                  className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] focus:border-[var(--ui-accent)] rounded px-2.5 py-1.5 text-xs tabular-nums text-[var(--ui-fg)] focus:outline-none"
                />
              </div>

              <button
                type="button"
                data-testid="new-doc-swap"
                onClick={handleSwapOrientation}
                title="Intercambiar orientación (W ↔ H)"
                aria-label="Intercambiar ancho y alto"
                className="mb-0.5 px-2.5 py-1.5 rounded border border-[var(--ui-border)] bg-[var(--ui-surface-muted)] hover:border-[var(--ui-accent)] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="text-[10px]">W↔H</span>
              </button>

              <div className="flex-1">
                <label
                  htmlFor="new-doc-height"
                  className="block text-[10px] text-[var(--ui-fg-muted)] mb-1"
                >
                  Alto (px)
                </label>
                <input
                  id="new-doc-height"
                  data-testid="new-doc-height"
                  type="number"
                  min={8}
                  max={8192}
                  step={1}
                  value={height}
                  onChange={(e) => {
                    setPresetId('custom');
                    setHeight(Math.max(1, Math.round(Number(e.target.value) || 0)));
                  }}
                  className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] focus:border-[var(--ui-accent)] rounded px-2.5 py-1.5 text-xs tabular-nums text-[var(--ui-fg)] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Start Mode */}
          <section className="space-y-2 border-t border-[var(--ui-border)] pt-3">
            <span className="font-semibold text-[var(--ui-fg-secondary)]">Modo de inicio</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {START_MODES.map((m) => {
                const Icon = m.icon;
                const active = startMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`new-doc-mode-${m.id}`}
                    onClick={() => setStartMode(m.id)}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)] text-[var(--ui-fg)]'
                        : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] text-[var(--ui-fg-secondary)] hover:border-[var(--ui-accent)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-[var(--ui-fg)]' : 'text-[var(--ui-fg-muted)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-semibold">{m.label}</span>
                    </div>
                    <p className="text-[10px] text-[var(--ui-fg-muted)] mt-0.5 leading-snug">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Initial Options */}
          <section className="space-y-2.5 border-t border-[var(--ui-border)] pt-3">
            <span className="font-semibold text-[var(--ui-fg-secondary)]">Opciones iniciales</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-[10px] text-[var(--ui-fg-muted)] mb-1">
                  Fondo de vista previa
                </span>
                <div className="grid grid-cols-3 gap-1 bg-[var(--ui-surface-muted)] p-0.5 rounded border border-[var(--ui-border)]">
                  {INITIAL_BACKDROPS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBackdrop(b.id)}
                      className={`py-1 rounded text-[11px] cursor-pointer transition-colors ${
                        backdrop === b.id
                          ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] font-semibold'
                          : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-doc-id"
                  className="block text-[10px] text-[var(--ui-fg-muted)] mb-1"
                >
                  Nombre / ID del SVG
                </label>
                <input
                  id="new-doc-id"
                  data-testid="new-doc-id"
                  type="text"
                  value={docId}
                  onChange={(e) => setDocId(e.target.value)}
                  placeholder="svg-asset"
                  className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] focus:border-[var(--ui-accent)] rounded px-2.5 py-1 text-xs text-[var(--ui-fg)] focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center justify-between pt-1 text-[11px] text-[var(--ui-fg-secondary)] cursor-pointer">
              <span>{t.newDocResponsive}</span>
              <input
                type="checkbox"
                checked={responsiveMode}
                onChange={(e) => setResponsiveMode(e.target.checked)}
                className="accent-[var(--ui-accent)]"
              />
            </label>
          </section>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] flex items-center justify-between gap-2">
          {onOpenFile ? (
            <label className="px-3 py-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface-muted)] hover:bg-[var(--ui-active-bg)] text-xs text-[var(--ui-fg-secondary)] cursor-pointer">
              {uiLocale === 'en' ? 'Open an .svg file' : 'Abrir un .svg'}
              <input
                type="file"
                accept=".svg,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  onOpenFile(f);
                  onClose();
                }}
              />
            </label>
          ) : (
            <span className="text-[11px] text-[var(--ui-fg-muted)]">
              Reinicia capas, &lt;defs&gt; e historial Undo/Redo.
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface-muted)] hover:bg-[var(--ui-active-bg)] text-xs text-[var(--ui-fg-secondary)] cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              data-testid="new-doc-confirm"
              className="px-3.5 py-1.5 rounded-md bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] text-xs font-bold cursor-pointer"
            >
              {t.newDocConfirm}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
