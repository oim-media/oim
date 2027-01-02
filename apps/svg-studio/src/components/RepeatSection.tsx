/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useState } from 'react';
import { ColorField } from '@oim-media/color-field';
import { repeatColor, type RepeatOptions, type SvgLayerNode } from '@oim-media/svg-studio';
import { UI_COPY, type UiLocale } from '../engine/uiLocale';

const MAX_COPIES = 100;

/** Degrees per copy that close a full ring, the original included. */
const fullTurn = (copies: number) => Math.round((360 / ((copies || 1) + 1)) * 1000) / 1000;

interface RepeatSectionProps {
  layer: SvgLayerNode;
  /** Centre of the canvas, or null for a layer inside a group: its coordinates are the group's. */
  center: { x: number; y: number } | null;
  /** The layer's own turning point is already there: a ring would leave every copy in place. */
  atCenter: boolean;
  onRepeat: (options: RepeatOptions) => void;
  uiLocale: UiLocale;
}

/** Repeat with progression: copies that turn, grow and change colour little by little. */
export function RepeatSection({ layer, center, atCenter, onRepeat, uiLocale }: RepeatSectionProps) {
  const t = UI_COPY[uiLocale];
  const [values, setValues] = useState({
    copies: 6,
    dx: 20,
    dy: 0,
    rotate: 0,
    scale: 100,
    opacity: Math.round(Number(layer.opacity || 1) * 100),
  });
  const [ring, setRing] = useState(false);
  const [colorTo, setColorTo] = useState<string>();
  const paint = repeatColor(layer);

  const fields = [
    { key: 'copies', label: t.repeatCopies, min: 1, max: MAX_COPIES },
    { key: 'dx', label: t.repeatStepX },
    { key: 'dy', label: t.repeatStepY },
    { key: 'rotate', label: t.repeatRotate },
    { key: 'scale', label: t.repeatScale, min: 1, max: 2000 },
    { key: 'opacity', label: t.repeatOpacity, min: 0, max: 100 },
  ] as const;

  return (
    <form
      className="space-y-2 border-t border-[var(--ui-border)] pt-3"
      aria-labelledby="repeat-title"
      onSubmit={(e) => {
        e.preventDefault();
        onRepeat({
          copies: values.copies,
          dx: values.dx,
          dy: values.dy,
          rotate: values.rotate,
          around: ring && center ? center : undefined,
          scaleTo: values.scale / 100,
          opacityTo: values.opacity / 100,
          colorTo: paint ? colorTo : undefined,
        });
      }}
    >
      <span id="repeat-title" className="font-semibold text-[var(--ui-fg-secondary)]">{t.repeatTitle}</span>

      <div className="grid grid-cols-3 gap-1.5">
        {fields.map((f) => (
          <div key={f.key} className="flex flex-col justify-end">
            <label htmlFor={`repeat-${f.key}`} className="block text-[10px] text-[var(--ui-fg-muted)]">{f.label}</label>
            <input
              id={`repeat-${f.key}`}
              type="number"
              required
              step={f.key === 'copies' ? 1 : 'any'}
              min={'min' in f ? f.min : undefined}
              max={'max' in f ? f.max : undefined}
              value={Number.isNaN(values[f.key]) ? '' : values[f.key]}
              onChange={(e) => {
                const value = e.target.valueAsNumber;
                setValues((v) => ({
                  ...v,
                  [f.key]: value,
                  // A closed ring stays closed with more or fewer copies.
                  ...(ring && f.key === 'copies' && v.rotate === fullTurn(v.copies) ? { rotate: fullTurn(value) } : {}),
                }));
              }}
              className="w-full bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded px-1.5 py-1 text-[11px] tabular-nums text-[var(--ui-fg)]"
            />
          </div>
        ))}
      </div>

      {paint && (
        <div>
          <span className="block text-[10px] text-[var(--ui-fg-muted)]">{t.repeatColor}</span>
          <ColorField compact size="sm" value={colorTo ?? paint.color} onChange={setColorTo} />
        </div>
      )}

      {center && (
        <label className="flex items-center gap-2 text-[11px] text-[var(--ui-fg)] cursor-pointer">
          <input
            type="checkbox"
            checked={ring}
            onChange={(e) => {
              setRing(e.target.checked);
              // A ring closes by itself: no step, and the whole turn shared out.
              if (e.target.checked) {
                setValues((v) => ({ ...v, dx: 0, dy: 0, rotate: fullTurn(v.copies) }));
              }
            }}
          />
          <span>{t.repeatRing}</span>
        </label>
      )}

      {ring && atCenter && <p role="status" className="text-[11px] text-[var(--ui-fg-muted)]">{t.repeatAtCenter}</p>}

      <button
        type="submit"
        className="w-full py-1.5 px-2.5 rounded bg-[var(--ui-active-bg)] hover:bg-[var(--ui-hover-strong)] border border-[var(--ui-accent)] text-[var(--ui-fg)] text-[11px] font-semibold cursor-pointer"
      >
        {t.repeatApply}
      </button>
    </form>
  );
}
