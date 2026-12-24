/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useMemo } from 'react';
import { Magnet } from 'lucide-react';
import type { GridConfig, GridKind } from '@oim-media/font-studio';
import type { GlyphTool } from '../glyph-editor-model';
import type { StudioStrings } from '../i18n';

export interface GlyphEditorToolbarProps {
  tool: GlyphTool;
  zoomPercent: number;
  snapEnabled: boolean;
  grid: GridConfig;
  strings: StudioStrings;
  onClose: () => void;
  onSelectTool: (tool: GlyphTool) => void;
  onToggleSnap: () => void;
  onChangeGridKind: (kind: GridKind) => void;
  onChangeGridStep: (step: number) => void;
  onChangeZoom: (zoom: number) => void;
}

const BASE_ZOOM_OPTIONS = [50, 75, 100, 150, 200, 300];
const GRID_KINDS: readonly GridKind[] = ['none', 'rectilinear', 'dots', 'isometric', 'italic'];
const GRID_STEPS = [5, 10, 20, 50];

/**
 * Secondary toolbar for the glyph editor: back button, point tools, precision snap magnet,
 * selectable grid kind/step (rectilinear, dots, isometric, italic), and zoom selector.
 */
export function GlyphEditorToolbar({
  tool,
  zoomPercent,
  snapEnabled,
  grid,
  strings,
  onClose,
  onSelectTool,
  onToggleSnap,
  onChangeGridKind,
  onChangeGridStep,
  onChangeZoom,
}: GlyphEditorToolbarProps) {
  const zoomOptions = useMemo(() => {
    if (BASE_ZOOM_OPTIONS.includes(zoomPercent)) return BASE_ZOOM_OPTIONS;
    return [...BASE_ZOOM_OPTIONS, zoomPercent].sort((a, b) => a - b);
  }, [zoomPercent]);

  const toolButtons: Array<{ id: GlyphTool; label: string }> = [
    { id: 'move', label: strings.editor.toolMove },
    { id: 'add', label: strings.editor.toolAdd },
    { id: 'toggle', label: strings.editor.toolToggle },
    { id: 'delete', label: strings.editor.toolDelete },
  ];

  return (
    <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-1.5">
      <button
        type="button"
        onClick={onClose}
        className="whitespace-nowrap rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1 text-[13px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
      >
        ← {strings.editor.allLetters}
      </button>

      <div
        role="toolbar"
        aria-label={strings.editor.toolsLabel}
        className="flex flex-wrap items-center gap-1.5"
      >
        {toolButtons.map((tb) => {
          const active = tool === tb.id;
          return (
            <button
              key={tb.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectTool(tb.id)}
              className={`whitespace-nowrap rounded-lg border px-3 py-1 text-[13px] font-medium transition-colors ${
                active
                  ? 'border-[var(--ui-border-strong)] bg-[var(--ui-hover)] text-[var(--ui-fg)]'
                  : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)]'
              }`}
            >
              {tb.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {/* Precision snap magnet toggle */}
        <button
          type="button"
          aria-pressed={snapEnabled}
          title={strings.grid.snapTooltip}
          onClick={onToggleSnap}
          className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors ${
            snapEnabled
              ? 'border-[var(--ui-hand-dot)] bg-[var(--ui-hover)] text-[var(--ui-fg)]'
              : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg-muted)] hover:bg-[var(--ui-hover)]'
          }`}
        >
          <Magnet className="h-3.5 w-3.5" />
          <span>{strings.grid.snapToggle}</span>
        </button>

        {/* Grid type selector */}
        <select
          aria-label={strings.grid.gridLabel}
          value={grid.kind}
          onChange={(e) => onChangeGridKind(e.target.value as GridKind)}
          className="h-8 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 text-[12.5px] font-medium text-[var(--ui-fg)] outline-none"
        >
          {GRID_KINDS.map((k) => (
            <option key={k} value={k}>
              {strings.grid.kinds[k]}
            </option>
          ))}
        </select>

        {/* Grid step selector (visible when a geometric grid is active) */}
        {grid.kind !== 'none' && (
          <select
            aria-label={strings.grid.stepLabel}
            value={grid.step}
            onChange={(e) => onChangeGridStep(Number(e.target.value))}
            className="h-8 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 text-[12.5px] font-medium text-[var(--ui-fg)] tabular-nums outline-none"
          >
            {GRID_STEPS.map((st) => (
              <option key={st} value={st}>
                {st} u
              </option>
            ))}
          </select>
        )}

        {/* Zoom selector */}
        <select
          aria-label={strings.editor.zoomLabel}
          value={zoomPercent}
          onChange={(e) => onChangeZoom(Number(e.target.value))}
          className="h-8 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 text-[12.5px] font-medium text-[var(--ui-fg)] outline-none"
        >
          {zoomOptions.map((z) => (
            <option key={z} value={z}>
              {z} %
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
