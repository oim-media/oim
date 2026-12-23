/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useMemo, useRef } from 'react';
import {
  buildCodepointMap,
  contoursToSvgPath,
  layoutLine,
  type Contour,
  type FontProject,
} from '@oim-media/font-studio';
import { SECONDARY_PROOF_TEXT } from '../document';
import type { StudioStrings } from '../i18n';

export interface ProofPanelProps {
  project: FontProject;
  proofText: string;
  proofSize: number;
  strings: StudioStrings;
  onProofTextChange: (next: string) => void;
  onProofSizeChange: (next: number) => void;
}

interface RenderedLine {
  width: number;
  height: number;
  baselineY: number;
  scale: number;
  items: Array<{ key: string; x: number; d: string }>;
}

function buildLineRender(
  project: FontProject,
  cpMap: ReadonlyMap<number, string>,
  contourCache: Map<string, Contour[]>,
  pathCache: Map<readonly Contour[], string>,
  text: string,
  size: number
): RenderedLine {
  const safeText = text.length > 0 ? text : ' ';
  const { glyphs, endX } = layoutLine(project, cpMap, contourCache, safeText, 0, size, true);
  const scale = size / project.metrics.unitsPerEm;
  const ascent = project.metrics.ascender * scale;
  const descent = -project.metrics.descender * scale;
  const baselineY = Math.ceil(ascent + size * 0.06);
  const height = Math.ceil(baselineY + descent + size * 0.08);

  const items: Array<{ key: string; x: number; d: string }> = [];
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    let d = pathCache.get(g.contours);
    if (d === undefined) {
      d = contoursToSvgPath(g.contours);
      pathCache.set(g.contours, d);
    }
    if (d) items.push({ key: `${i}`, x: g.x, d });
  }

  return {
    width: Math.max(10, Math.ceil(endX + 8)),
    height: Math.max(24, height),
    baselineY,
    scale,
    items,
  };
}

export function ProofPanel({
  project,
  proofText,
  proofSize,
  strings,
  onProofTextChange,
  onProofSizeChange,
}: ProofPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const { primary, secondary } = useMemo(() => {
    const cpMap = buildCodepointMap(project);
    const contourCache = new Map<string, Contour[]>();
    const pathCache = new Map<readonly Contour[], string>();
    const primaryLine = buildLineRender(project, cpMap, contourCache, pathCache, proofText, proofSize);
    const secondarySize = Math.max(28, Math.round(proofSize * 0.42));
    const secondaryLine = buildLineRender(
      project,
      cpMap,
      contourCache,
      pathCache,
      SECONDARY_PROOF_TEXT,
      secondarySize
    );
    return { primary: primaryLine, secondary: secondaryLine };
  }, [project, proofText, proofSize]);

  return (
    <section className="shrink-0 border-b border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3.5 md:px-6 md:pt-3.5 md:pb-5">
      {/* Top editable caption + Size control */}
      <div className="mb-1 flex items-center justify-between gap-4">
        <input
          ref={inputRef}
          type="text"
          value={proofText}
          onChange={(e) => onProofTextChange(e.target.value)}
          aria-label={strings.proofInputLabel}
          placeholder={strings.proofInputLabel}
          className="w-full max-w-md bg-transparent text-[12.5px] text-[var(--ui-fg-muted)] outline-none placeholder:text-[var(--ui-fg-muted)] focus:text-[var(--ui-fg)]"
        />
        <label className="hidden shrink-0 items-center gap-2 text-[12.5px] text-[var(--ui-fg-muted)] md:flex">
          <span>{strings.sizeLabel}</span>
          <input
            type="number"
            min={48}
            max={200}
            step={4}
            value={proofSize}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) onProofSizeChange(Math.min(200, Math.max(48, Math.round(n))));
            }}
            aria-label={strings.sizeLabel}
            className="h-7 w-14 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] text-center text-[13px] text-[var(--ui-fg)] tabular-nums outline-none focus:border-[var(--ui-fg)]"
          />
        </label>
      </div>

      {/* Large live proof line rendered with SVG <path> inside <g transform="scale(1,-1)"> */}
      <div
        onClick={() => inputRef.current?.focus()}
        className="cursor-text overflow-hidden"
      >
        <svg
          role="img"
          aria-label={proofText}
          width={primary.width}
          height={primary.height}
          viewBox={`0 0 ${primary.width} ${primary.height}`}
          className="block h-auto max-w-full text-[var(--ui-fg)]"
        >
          {primary.items.map((item) => (
            <g
              key={item.key}
              transform={`translate(${item.x}, ${primary.baselineY}) scale(${primary.scale}, ${-primary.scale})`}
            >
              <path d={item.d} fill="currentColor" />
            </g>
          ))}
        </svg>
      </div>

      {/* Secondary fixed proof line with Spanish accents & figures (desktop/tablet) */}
      <div className="mt-1.5 hidden overflow-hidden md:block">
        <svg
          role="img"
          aria-label={SECONDARY_PROOF_TEXT}
          width={secondary.width}
          height={secondary.height}
          viewBox={`0 0 ${secondary.width} ${secondary.height}`}
          className="block h-auto max-w-full text-[var(--ui-fg)]"
        >
          {secondary.items.map((item) => (
            <g
              key={item.key}
              transform={`translate(${item.x}, ${secondary.baselineY}) scale(${secondary.scale}, ${-secondary.scale})`}
            >
              <path d={item.d} fill="currentColor" />
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}
