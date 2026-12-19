/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { ColorField } from '@oim-media/color-field';
import { Plus, X } from 'lucide-react';
import type { FillGradient, GradientStop } from '../engine/gradientFill';

interface GradientFillEditorProps {
  value: FillGradient;
  onChange: (next: FillGradient) => void;
}

const SEGMENT =
  'flex-1 px-2 py-1 rounded text-[10px] cursor-pointer border border-transparent';
const SEGMENT_ON = 'bg-[var(--ui-surface)] border-[var(--ui-border)] text-[var(--ui-fg)]';
const SEGMENT_OFF = 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]';
const NUMBER_INPUT =
  'w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]';

/** CSS preview of the stops; the bar always reads left to right, whatever the angle. */
function previewCss(stops: GradientStop[]): string {
  const parts = [...stops]
    .sort((a, b) => a.offset - b.offset)
    .map((s) => `color-mix(in srgb, ${s.color} ${Math.round(s.opacity * 100)}%, transparent) ${Math.round(s.offset * 100)}%`);
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

export function GradientFillEditor({ value, onChange }: GradientFillEditorProps) {
  const setStop = (i: number, patch: Partial<GradientStop>) =>
    onChange({ ...value, stops: value.stops.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  const addStop = () => {
    const sorted = [...value.stops].sort((a, b) => a.offset - b.offset);
    const a = sorted[sorted.length - 2] ?? sorted[0];
    const b = sorted[sorted.length - 1];
    onChange({ ...value, stops: [...value.stops, { ...a, offset: (a.offset + b.offset) / 2 }] });
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-1 p-0.5 rounded bg-[var(--ui-surface-muted)]">
        {(['linear', 'radial'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={value.type === t}
            onClick={() => onChange({ ...value, type: t })}
            className={`${SEGMENT} ${value.type === t ? SEGMENT_ON : SEGMENT_OFF}`}
          >
            {t === 'linear' ? 'Lineal' : 'Radial'}
          </button>
        ))}
      </div>

      <div className="h-3 rounded border border-[var(--ui-border)]" style={{ background: previewCss(value.stops) }} />

      {value.type === 'linear' && (
        <label className="flex items-center gap-2 text-[10px] text-[var(--ui-fg-muted)]">
          <span className="shrink-0">Ángulo</span>
          <input
            type="number"
            step={15}
            value={Math.round(value.angle)}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onChange({ ...value, angle: ((v % 360) + 360) % 360 });
            }}
            className={NUMBER_INPUT}
          />
          <span>°</span>
        </label>
      )}

      <ul className="space-y-1.5">
        {value.stops.map((s, i) => (
          <li key={i} className="space-y-1">
            <div>
              <ColorField
                compact
                size="sm"
                value={s.color}
                onChange={(c) => setStop(i, { color: c })}
                opacityValue={Math.round(s.opacity * 100)}
                onOpacityChange={(o) => setStop(i, { opacity: o / 100 })}
              />
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-[var(--ui-fg-muted)]">
            <span className="shrink-0">Posición</span>
            <input
              type="number"
              min={0}
              max={100}
              aria-label="Posición (%)"
              value={Math.round(s.offset * 100)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) setStop(i, { offset: Math.min(100, Math.max(0, v)) / 100 });
              }}
              className={`${NUMBER_INPUT} w-14`}
            />
            <span className="flex-1">%</span>
            <button
              type="button"
              aria-label="Quitar parada"
              disabled={value.stops.length <= 2}
              onClick={() => onChange({ ...value, stops: value.stops.filter((_, j) => j !== i) })}
              className="p-1 rounded text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            >
              <X size={12} />
            </button>
            </div>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={addStop}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] text-[10px] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] cursor-pointer"
      >
        <Plus size={11} /> Añadir parada
      </button>
    </div>
  );
}
