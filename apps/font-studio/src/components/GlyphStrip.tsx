/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useMemo, useRef } from 'react';
import {
  contoursToSvgPath,
  resolveGlyphContours,
  type FontProject,
} from '@oim-media/font-studio';
import { glyphDisplayChar, groupProjectGlyphs } from '../document';

export interface GlyphStripProps {
  project: FontProject;
  activeGlyphName: string;
  onSelectGlyph: (glyphName: string) => void;
}

export function GlyphStrip({
  project,
  activeGlyphName,
  onSelectGlyph,
}: GlyphStripProps) {
  const stripGlyphs = useMemo(() => {
    const groups = groupProjectGlyphs(project);
    return groups.flatMap((g) => g.glyphNames).map((name) => {
      const g = project.glyphs[name];
      const d = contoursToSvgPath(resolveGlyphContours(project, name), 2);
      const tx = Math.round((1000 - (g?.advanceWidth ?? 500) * 0.68) / 2);
      return {
        name,
        label: glyphDisplayChar(project, name),
        d,
        tx,
        handEdited: Boolean(g?.handEdited),
      };
    });
  }, [project]);

  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [activeGlyphName]);

  return (
    <div className="flex h-20 shrink-0 items-center gap-2 overflow-x-auto border-t border-[var(--ui-border)] bg-[var(--ui-surface)] px-4">
      {stripGlyphs.map((item) => {
        const isActive = item.name === activeGlyphName;
        return (
          <button
            key={item.name}
            ref={isActive ? activeRef : undefined}
            type="button"
            aria-label={item.label}
            aria-current={isActive ? 'true' : undefined}
            onClick={() => onSelectGlyph(item.name)}
            className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-[var(--ui-surface)] text-[var(--ui-fg)] transition-colors ${
              isActive
                ? 'border-[1.5px] border-[var(--ui-fg)]'
                : 'border border-[var(--ui-border)] hover:border-[var(--ui-border-strong)]'
            }`}
          >
            {item.handEdited && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--ui-hand-dot)]"
              />
            )}
            <svg viewBox="0 0 1000 1000" aria-hidden="true" className="h-[88%] w-[88%]">
              <g transform={`translate(${item.tx}, 760) scale(0.68, -0.68)`}>
                <path d={item.d} fill="currentColor" />
              </g>
            </svg>
          </button>
        );
      })}
    </div>
  );
}
