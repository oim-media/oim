/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import {
  contoursToSvgPath,
  resolveGlyphContours,
  type FontProject,
  type ValidationReport,
} from '@oim-media/font-studio';

type FontIssue = ValidationReport['warnings'][number];
import { glyphDisplayChar, groupProjectGlyphs } from '../document';
import type { StudioStrings } from '../i18n';
import { prefersReducedMotion } from '../theme';

export interface GlyphGridProps {
  project: FontProject;
  issues: readonly FontIssue[];
  highlightedGlyph: string | null;
  strings: StudioStrings;
  /** Drawn dimmed: nobody has worked on them yet. */
  pending?: ReadonlySet<string>;
  /** Marked as just changed. */
  changed?: ReadonlySet<string>;
  /** Without it, the letters are only shown. */
  onSelectGlyph?: (glyphName: string) => void;
}

interface GlyphTileModel {
  name: string;
  label: string;
  d: string;
  tx: number;
  handEdited: boolean;
}

const TILE_SCALE = 0.72;
const TILE_BASELINE_Y = 760;

export const GlyphGrid = memo(function GlyphGrid({
  project,
  issues,
  highlightedGlyph,
  strings,
  pending,
  changed,
  onSelectGlyph,
}: GlyphGridProps) {
  const tileRefs = useRef<Map<string, HTMLElement>>(new Map());

  const issueGlyphs = useMemo(() => {
    const set = new Set<string>();
    for (const issue of issues) {
      if (issue.glyph) set.add(issue.glyph);
    }
    return set;
  }, [issues]);

  const sections = useMemo(() => {
    const groups = groupProjectGlyphs(project);
    return groups.map((group) => {
      const tiles: GlyphTileModel[] = group.glyphNames.map((name) => {
        const g = project.glyphs[name];
        const contours = resolveGlyphContours(project, name);
        const d = contoursToSvgPath(contours);
        const adv = g?.advanceWidth ?? 500;
        const tx = Math.round((1000 - adv * TILE_SCALE) / 2);
        return {
          name,
          label: glyphDisplayChar(project, name),
          d,
          tx,
          handEdited: Boolean(g?.handEdited),
        };
      });
      return { id: group.id, tiles };
    });
  }, [project]);

  useEffect(() => {
    if (!highlightedGlyph) return;
    const btn = tileRefs.current.get(highlightedGlyph);
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [highlightedGlyph]);

  return (
    // On a phone the panel covers the end of the list; the agent's one is taller and does not fold.
    <div
      className={`flex-1 overflow-y-auto bg-[var(--ui-bg)] px-4 py-4 ${pending ? 'pb-[48vh]' : 'pb-56'} md:px-6 md:py-5 md:pb-8`}
    >
      <div className="space-y-5">
        {sections.map((section) => (
          <section key={section.id} aria-label={strings.sections[section.id]}>
            <h2 className="mb-2.5 text-[12px] font-medium text-[var(--ui-fg-muted)]">
              {strings.sections[section.id]}
            </h2>
            <div className="grid grid-cols-5 gap-2.5 md:grid-cols-[repeat(auto-fill,minmax(64px,1fr))] md:gap-2">
              {section.tiles.map((tile) => {
                const hasWarning = issueGlyphs.has(tile.name);
                const isHighlighted = highlightedGlyph === tile.name;

                let borderClass = 'border border-[var(--ui-border)] hover:border-[var(--ui-border-strong)]';
                if (tile.handEdited) {
                  borderClass = 'border-[1.5px] border-[var(--ui-fg)]';
                } else if (hasWarning) {
                  borderClass = 'border-[1.5px] border-[var(--ui-warn-border)]';
                }
                if (isHighlighted) {
                  borderClass = 'border-[2px] border-[var(--ui-hand-dot)] ring-2 ring-[var(--ui-hand-dot)]/20';
                }

                if (changed?.has(tile.name)) {
                  borderClass = 'border-[2px] border-[var(--ui-agent)]';
                }
                const Tile = onSelectGlyph ? 'button' : 'div';

                return (
                  <Tile
                    key={tile.name}
                    ref={(el: HTMLElement | null) => {
                      if (el) tileRefs.current.set(tile.name, el);
                      else tileRefs.current.delete(tile.name);
                    }}
                    {...(onSelectGlyph
                      ? { type: 'button' as const, onClick: () => onSelectGlyph(tile.name) }
                      : { role: 'img' })}
                    data-glyph={tile.name}
                    data-pending={pending?.has(tile.name) || undefined}
                    data-changed={changed?.has(tile.name) || undefined}
                    aria-label={tile.label}
                    className={`relative flex aspect-square items-center justify-center rounded-lg bg-[var(--ui-surface)] text-[var(--ui-fg)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ui-hand-dot)] ${borderClass}`}
                  >
                    {tile.handEdited && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--ui-hand-dot)]"
                      />
                    )}
                    <svg
                      viewBox="0 0 1000 1000"
                      aria-hidden="true"
                      className={`h-[90%] w-[90%] ${pending?.has(tile.name) ? 'opacity-30' : ''}`}
                    >
                      <g transform={`translate(${tile.tx}, ${TILE_BASELINE_Y}) scale(${TILE_SCALE}, ${-TILE_SCALE})`}>
                        <path d={tile.d} fill="currentColor" />
                      </g>
                    </svg>
                  </Tile>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
});
