/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useMemo } from 'react';
import {
  ArrowLeft,
  Grid3x3,
  Grip,
  Magnet,
  MousePointer2,
  PlusCircle,
  Spline,
  Trash2,
} from 'lucide-react';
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

function GridKindIcon({ kind }: { kind: GridKind }) {
  if (kind === 'dots') {
    return <Grip aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--ui-fg-secondary)]" />;
  }
  if (kind === 'isometric') {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 text-[var(--ui-fg-secondary)]"
      >
        <path d="M8 2L14 5.5V10.5L8 14L2 10.5V5.5L8 2Z" />
        <path d="M8 2V14M2 5.5L14 10.5M14 5.5L2 10.5" opacity="0.7" />
      </svg>
    );
  }
  if (kind === 'italic') {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        aria-hidden="true"
        className="h-3.5 w-3.5 shrink-0 text-[var(--ui-fg-secondary)]"
      >
        <path d="M5.5 2L3 14M10 2L7.5 14M14 2L11.5 14" />
        <path d="M2 5.5H14M2 10.5H14" opacity="0.7" />
      </svg>
    );
  }
  return (
    <Grid3x3
      aria-hidden="true"
      className={`h-3.5 w-3.5 shrink-0 text-[var(--ui-fg-secondary)] ${
        kind === 'none' ? 'opacity-45' : ''
      }`}
    />
  );
}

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

  const toolButtons: Array<{ id: GlyphTool; label: string; Icon: typeof MousePointer2 }> = [
    { id: 'move', label: strings.editor.toolMove, Icon: MousePointer2 },
    { id: 'add', label: strings.editor.toolAdd, Icon: PlusCircle },
    { id: 'toggle', label: strings.editor.toolToggle, Icon: Spline },
    { id: 'delete', label: strings.editor.toolDelete, Icon: Trash2 },
  ];

  return (
    <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-1.5">
      <button
        type="button"
        onClick={onClose}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1 text-[13px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
      >
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        <span>{strings.editor.allLetters}</span>
      </button>

      <div
        role="toolbar"
        aria-label={strings.editor.toolsLabel}
        className="flex flex-wrap items-center gap-1.5"
      >
        {toolButtons.map(({ id, label, Icon }) => {
          const active = tool === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectTool(id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1 text-[13px] font-medium transition-colors ${
                active
                  ? 'border-[var(--ui-border-strong)] bg-[var(--ui-hover)] text-[var(--ui-fg)]'
                  : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)]'
              }`}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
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
          <Magnet aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>{strings.grid.snapToggle}</span>
        </button>

        {/* Grid type selector with dynamic SVG geometry icon */}
        <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] pl-2 pr-1">
          <GridKindIcon kind={grid.kind} />
          <select
            aria-label={strings.grid.gridLabel}
            value={grid.kind}
            onChange={(e) => onChangeGridKind(e.target.value as GridKind)}
            className="h-full bg-transparent pr-1 text-[12.5px] font-medium text-[var(--ui-fg)] outline-none"
          >
            {GRID_KINDS.map((k) => (
              <option key={k} value={k} className="bg-[var(--ui-surface)] text-[var(--ui-fg)]">
                {strings.grid.kinds[k]}
              </option>
            ))}
          </select>
        </div>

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
