/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useRef, useState } from 'react';
import { Lock, Unlock, ArrowLeftRight, X, Maximize2, Crop } from 'lucide-react';
import {
  CANVAS_PRESETS,
  type CanvasAnchor9,
  type CanvasResizeMode,
  type ResizeCanvasOptions,
} from '../engine/canvasPresets';

interface CanvasSizePopoverProps {
  open: boolean;
  currentWidth: number;
  currentHeight: number;
  onClose: () => void;
  onApplyResize: (options: ResizeCanvasOptions) => void;
}

const ANCHOR_CELLS: { id: CanvasAnchor9; label: string }[] = [
  { id: 'nw', label: 'Arriba izquierda' },
  { id: 'n', label: 'Arriba centro' },
  { id: 'ne', label: 'Arriba derecha' },
  { id: 'w', label: 'Izquierda centro' },
  { id: 'c', label: 'Centro' },
  { id: 'e', label: 'Derecha centro' },
  { id: 'sw', label: 'Abajo izquierda' },
  { id: 's', label: 'Abajo centro' },
  { id: 'se', label: 'Abajo derecha' },
];

export function CanvasSizePopover({
  open,
  currentWidth,
  currentHeight,
  onClose,
  onApplyResize,
}: CanvasSizePopoverProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(Math.max(8, Math.round(currentWidth)));
  const [height, setHeight] = useState<number>(Math.max(8, Math.round(currentHeight)));
  const [lockRatio, setLockRatio] = useState<boolean>(false);
  const [mode, setMode] = useState<CanvasResizeMode>('crop');
  const [anchor, setAnchor] = useState<CanvasAnchor9>('c');

  useEffect(() => {
    if (!open) return;
    setWidth(Math.max(8, Math.round(currentWidth)));
    setHeight(Math.max(8, Math.round(currentHeight)));
  }, [open, currentWidth, currentHeight]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const aspectRatio = currentWidth > 0 && currentHeight > 0 ? currentWidth / currentHeight : 1;

  const handleWidthChange = (raw: string) => {
    const nextW = Math.max(1, Math.round(Number(raw) || 0));
    setWidth(nextW);
    if (lockRatio && nextW > 0) {
      setHeight(Math.max(8, Math.round(nextW / aspectRatio)));
    }
  };

  const handleHeightChange = (raw: string) => {
    const nextH = Math.max(1, Math.round(Number(raw) || 0));
    setHeight(nextH);
    if (lockRatio && nextH > 0) {
      setWidth(Math.max(8, Math.round(nextH * aspectRatio)));
    }
  };

  const handleSwap = () => {
    setWidth(height);
    setHeight(width);
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanW = Math.max(8, Math.min(8192, Math.round(width) || currentWidth));
    const cleanH = Math.max(8, Math.min(8192, Math.round(height) || currentHeight));
    onApplyResize({
      width: cleanW,
      height: cleanH,
      mode,
      anchor,
    });
    onClose();
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Tamaño del lienzo"
      data-testid="canvas-size-popover"
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute right-2 top-11 z-40 w-[336px] bg-[var(--ui-surface)] border border-[var(--ui-border-strong)] rounded-xl shadow-lg text-xs overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] flex items-center justify-between">
        <span className="font-semibold text-[var(--ui-fg)]">Tamaño del lienzo</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar tamaño del lienzo"
          className="p-0.5 rounded text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form onSubmit={handleApply} className="p-3 space-y-3">
        {/* Quick Presets */}
        <div className="space-y-1.5">
          <span className="text-[10px] text-[var(--ui-fg-muted)]">Presets rápidos</span>
          <div className="grid grid-cols-2 gap-1">
            {CANVAS_PRESETS.map((p) => {
              const matched = width === p.width && height === p.height;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`canvas-size-preset-${p.id}`}
                  onClick={() => {
                    setWidth(p.width);
                    setHeight(p.height);
                  }}
                  className={`px-2 py-1 rounded border text-left transition-colors cursor-pointer ${
                    matched
                      ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)] text-[var(--ui-fg)]'
                      : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] text-[var(--ui-fg-secondary)] hover:border-[var(--ui-accent)]'
                  }`}
                >
                  <div className="text-[10px] font-medium truncate">{p.name}</div>
                  <div className="text-[10px] text-[var(--ui-fg-muted)] tabular-nums">
                    {p.shortLabel}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dimensions + Lock Aspect Ratio */}
        <div className="flex items-end gap-1.5 border-t border-[var(--ui-border)] pt-2.5">
          <div className="flex-1">
            <label
              htmlFor="canvas-size-width"
              className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5"
            >
              Ancho
            </label>
            <input
              id="canvas-size-width"
              data-testid="canvas-size-width"
              type="number"
              min={8}
              max={8192}
              step={1}
              value={width}
              onChange={(e) => handleWidthChange(e.target.value)}
              className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] focus:border-[var(--ui-accent)] rounded px-2 py-1 text-xs tabular-nums text-[var(--ui-fg)] focus:outline-none"
            />
          </div>

          <button
            type="button"
            data-testid="canvas-size-lock-ratio"
            onClick={() => setLockRatio((v) => !v)}
            aria-pressed={lockRatio}
            title={lockRatio ? 'Desbloquear relación de aspecto' : 'Bloquear relación de aspecto'}
            className={`mb-0.5 p-1.5 rounded border cursor-pointer transition-colors ${
              lockRatio
                ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)] text-[var(--ui-fg)]'
                : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            {lockRatio ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleSwap}
            title="Intercambiar ancho y alto"
            aria-label="Intercambiar ancho y alto"
            className="mb-0.5 p-1.5 rounded border border-[var(--ui-border)] bg-[var(--ui-surface-muted)] text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] hover:border-[var(--ui-accent)] cursor-pointer transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          <div className="flex-1">
            <label
              htmlFor="canvas-size-height"
              className="block text-[10px] text-[var(--ui-fg-muted)] mb-0.5"
            >
              Alto
            </label>
            <input
              id="canvas-size-height"
              data-testid="canvas-size-height"
              type="number"
              min={8}
              max={8192}
              step={1}
              value={height}
              onChange={(e) => handleHeightChange(e.target.value)}
              className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] focus:border-[var(--ui-accent)] rounded px-2 py-1 text-xs tabular-nums text-[var(--ui-fg)] focus:outline-none"
            />
          </div>
        </div>

        {/* Resize Behavior Modes */}
        <div className="space-y-2 border-t border-[var(--ui-border)] pt-2.5">
          <span className="text-[10px] text-[var(--ui-fg-muted)]">
            Comportamiento al redimensionar
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              data-testid="canvas-size-mode-crop"
              onClick={() => setMode('crop')}
              className={`p-2 rounded border text-left cursor-pointer transition-colors ${
                mode === 'crop'
                  ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)] text-[var(--ui-fg)]'
                  : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] text-[var(--ui-fg-secondary)]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                <Crop className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0" />
                <span>Solo cambiar área de lienzo (recortar/ampliar)</span>
              </div>
              <p className="text-[10px] text-[var(--ui-fg-muted)] mt-0.5">
                Mantiene la escala exacta de las capas y usa el punto de anclaje 3×3.
              </p>
            </button>

            <button
              type="button"
              data-testid="canvas-size-mode-scale"
              onClick={() => setMode('scale')}
              className={`p-2 rounded border text-left cursor-pointer transition-colors ${
                mode === 'scale'
                  ? 'bg-[var(--ui-active-bg)] border-[var(--ui-accent)] text-[var(--ui-fg)]'
                  : 'bg-[var(--ui-surface-muted)] border-[var(--ui-border)] text-[var(--ui-fg-secondary)]'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                <Maximize2 className="w-3.5 h-3.5 text-[var(--ui-fg)] shrink-0" />
                <span>Escalar contenido al nuevo tamaño</span>
              </div>
              <p className="text-[10px] text-[var(--ui-fg-muted)] mt-0.5">
                Escala proporcionalmente capas, trazados y pivotes.
              </p>
            </button>
          </div>
        </div>

        {/* 3x3 Anchor Grid (only in Crop/Expand mode) */}
        {mode === 'crop' && (
          <div className="flex items-center justify-between gap-3 bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded-lg p-2">
            <div>
              <div className="text-[11px] font-semibold text-[var(--ui-fg-secondary)]">Anclaje 3×3</div>
              <div className="text-[10px] text-[var(--ui-fg-muted)]">
                Punto fijo del contenido actual
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Anclaje del lienzo"
              className="grid grid-cols-3 gap-1 p-1 bg-[var(--ui-surface)] rounded border border-[var(--ui-border)]"
            >
              {ANCHOR_CELLS.map((cell) => {
                const selected = anchor === cell.id;
                return (
                  <button
                    key={cell.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={cell.label}
                    title={cell.label}
                    data-testid={`canvas-size-anchor-${cell.id}`}
                    onClick={() => setAnchor(cell.id)}
                    className={`w-5 h-5 rounded-xs flex items-center justify-center cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-fg)]'
                        : 'bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        selected ? 'bg-[var(--ui-surface-muted)]' : 'bg-[var(--ui-fg-muted)]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-1.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1.5 rounded border border-[var(--ui-border)] bg-[var(--ui-surface-muted)] hover:bg-[var(--ui-active-bg)] text-[11px] text-[var(--ui-fg-secondary)] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="canvas-size-apply"
            className="px-3 py-1.5 rounded bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] text-[11px] font-bold cursor-pointer"
          >
            Aplicar ({Math.max(8, Math.round(width))}×{Math.max(8, Math.round(height))})
          </button>
        </div>
      </form>
    </div>
  );
}
