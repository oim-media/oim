/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildCodepointMap,
  contoursToSvgPath,
  getKerningValue,
  layoutLine,
  type Contour,
  type FontProject,
} from '@oim-media/font-studio';
import { MAX_PROOF_TEXT_LENGTH, SECONDARY_PROOF_TEXT, glyphDisplayChar } from '../document';
import type { StudioStrings } from '../i18n';

export interface ProofPanelProps {
  project: FontProject;
  proofText: string;
  proofSize: number;
  strings: StudioStrings;
  onProofTextChange: (next: string) => void;
  onProofSizeChange: (next: number) => void;
  /** Drawn dimmed: nobody has worked on them yet. */
  pending?: ReadonlySet<string>;
  /** Without it, the space between letters cannot be changed. */
  onSetKerningPair?: (left: string, right: string, value: number | null) => void;
  onAdjustKerningPair?: (left: string, right: string, delta: number) => void;
}

interface PairSlot {
  key: string;
  left: string;
  right: string;
  leftChar: string;
  rightChar: string;
  boundaryX: number;
}

interface RenderedLine {
  width: number;
  height: number;
  baselineY: number;
  scale: number;
  items: Array<{ key: string; x: number; d: string; dim: boolean }>;
  pairSlots: PairSlot[];
}

function buildLineRender(
  project: FontProject,
  cpMap: ReadonlyMap<number, string>,
  contourCache: Map<string, Contour[]>,
  pathCache: Map<readonly Contour[], string>,
  text: string,
  size: number,
  collectPairs: boolean,
  pending?: ReadonlySet<string>
): RenderedLine {
  const safeText = text.length > 0 ? text : ' ';
  const { glyphs, endX } = layoutLine(project, cpMap, contourCache, safeText, 0, size, true);
  const scale = size / project.metrics.unitsPerEm;
  const ascent = project.metrics.ascender * scale;
  const descent = -project.metrics.descender * scale;
  const baselineY = Math.ceil(ascent + size * 0.06);
  const height = Math.ceil(baselineY + descent + size * 0.08);

  // The layout names no glyphs, but it takes the outlines of each from the cache.
  const dimmed = new Set<readonly Contour[] | undefined>([...(pending ?? [])].map((name) => contourCache.get(name)));
  const items: RenderedLine['items'] = [];
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i];
    let d = pathCache.get(g.contours);
    if (d === undefined) {
      d = contoursToSvgPath(g.contours);
      pathCache.set(g.contours, d);
    }
    if (d) items.push({ key: `${i}`, x: g.x, d, dim: dimmed.has(g.contours) });
  }

  const pairSlots: PairSlot[] = [];
  if (collectPairs) {
    let cursorX = 0;
    let prevName: string | null = null;
    let pairIdx = 0;
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const glyphName = cpMap.get(cp) ?? '.notdef';
      const g = project.glyphs[glyphName];
      if (!g) continue;
      if (prevName) {
        const kern = getKerningValue(project, prevName, glyphName);
        cursorX += kern * scale;
        if (prevName !== 'space' && glyphName !== 'space' && prevName !== '.notdef' && glyphName !== '.notdef') {
          pairSlots.push({
            key: `${pairIdx++}-${prevName}-${glyphName}`,
            left: prevName,
            right: glyphName,
            leftChar: glyphDisplayChar(project, prevName),
            rightChar: glyphDisplayChar(project, glyphName),
            boundaryX: cursorX,
          });
        }
      }
      cursorX += g.advanceWidth * scale;
      prevName = glyphName;
    }
  }

  return {
    width: Math.max(10, Math.ceil(endX + 8)),
    height: Math.max(24, height),
    baselineY,
    scale,
    items,
    pairSlots,
  };
}

export function ProofPanel({
  project,
  proofText,
  proofSize,
  strings,
  pending,
  onProofTextChange,
  onProofSizeChange,
  onSetKerningPair,
  onAdjustKerningPair,
}: ProofPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [activePair, setActivePair] = useState<{ left: string; right: string } | null>(null);
  const [kernInput, setKernInput] = useState('0');
  const [kernDirty, setKernDirty] = useState(false);

  const editable = Boolean(onSetKerningPair);

  const { primary, secondary } = useMemo(() => {
    const cpMap = buildCodepointMap(project);
    const contourCache = new Map<string, Contour[]>();
    const pathCache = new Map<readonly Contour[], string>();
    const primaryLine = buildLineRender(
      project,
      cpMap,
      contourCache,
      pathCache,
      proofText,
      proofSize,
      editable,
      pending
    );
    const secondarySize = Math.max(28, Math.round(proofSize * 0.42));
    const secondaryLine = buildLineRender(
      project,
      cpMap,
      contourCache,
      pathCache,
      SECONDARY_PROOF_TEXT,
      secondarySize,
      false,
      pending
    );
    return { primary: primaryLine, secondary: secondaryLine };
  }, [project, proofText, proofSize, editable, pending]);

  const currentKern = activePair
    ? getKerningValue(project, activePair.left, activePair.right)
    : 0;
  const isManualPair = activePair
    ? Boolean(
        project.kerning.pairs.find(
          (p) => p.left === activePair.left && p.right === activePair.right && p.manual
        )
      )
    : false;

  useEffect(() => {
    setKernInput(String(currentKern));
    setKernDirty(false);
  }, [currentKern, activePair]);

  const applyKernValue = (nextVal: number | null) => {
    if (!activePair) return;
    setKernDirty(false);
    onSetKerningPair?.(activePair.left, activePair.right, nextVal);
  };

  const commitKernInput = () => {
    if (!kernDirty) return;
    const n = Number(kernInput);
    if (!Number.isFinite(n)) {
      setKernInput(String(currentKern));
      setKernDirty(false);
      return;
    }
    const rounded = Math.round(n);
    setKernDirty(false);
    applyKernValue(rounded);
  };

  return (
    <section className="relative shrink-0 border-b border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3.5 md:px-6 md:pt-3.5 md:pb-5">
      {/* Top editable caption + Size control */}
      <div className="mb-1 flex items-center justify-between gap-4">
        <input
          ref={inputRef}
          type="text"
          maxLength={MAX_PROOF_TEXT_LENGTH}
          value={proofText}
          onChange={(e) => onProofTextChange(e.target.value)}
          aria-label={strings.proofInputLabel}
          placeholder={strings.proofInputLabel}
          className="min-h-11 w-full max-w-md bg-transparent text-[12.5px] text-[var(--ui-fg-muted)] outline-none placeholder:text-[var(--ui-fg-muted)] focus:text-[var(--ui-fg)] md:min-h-0"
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

      {/* Large live proof line rendered with SVG <path> inside <g transform="scale(1,-1)"> + clickable kerning pairs */}
      <div className="overflow-hidden">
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
              <path d={item.d} fill="currentColor" opacity={item.dim ? 0.3 : undefined} />
            </g>
          ))}

          {/* Clickable kerning pair boundaries between adjacent letters */}
          {primary.pairSlots.map((slot) => {
            const isSelected =
              activePair?.left === slot.left && activePair?.right === slot.right;
            const hitW = Math.max(14, Math.round(proofSize * 0.16));
            return (
              <g key={slot.key}>
                {isSelected && (
                  <line
                    x1={slot.boundaryX}
                    x2={slot.boundaryX}
                    y1={4}
                    y2={primary.height - 4}
                    stroke="var(--ui-hand-dot)"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                )}
                <rect
                  x={slot.boundaryX - hitW / 2}
                  y={0}
                  width={hitW}
                  height={primary.height}
                  fill="transparent"
                  role="button"
                  tabIndex={0}
                  aria-label={strings.kerning.pairLabel(slot.leftChar, slot.rightChar)}
                  data-kern-pair={`${slot.left}:${slot.right}`}
                  className="cursor-col-resize outline-none hover:fill-[rgba(37,99,235,0.08)] focus-visible:stroke-[var(--ui-hand-dot)]"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setActivePair({ left: slot.left, right: slot.right });
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      setActivePair({ left: slot.left, right: slot.right });
                    }
                  }}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Inline kerning pair popover (Screen 3) */}
      {editable && activePair && (
        <div
          role="dialog"
          aria-label={strings.kerning.pairLabel(
            glyphDisplayChar(project, activePair.left),
            glyphDisplayChar(project, activePair.right)
          )}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setActivePair(null);
          }}
          className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-2 text-[12.5px] shadow-md"
        >
          <span className="font-semibold text-[var(--ui-fg)]">
            {glyphDisplayChar(project, activePair.left)}
            {glyphDisplayChar(project, activePair.right)}
          </span>
          {isManualPair && (
            <span className="rounded bg-[var(--ui-hover)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ui-fg-secondary)]">
              {strings.kerning.manualBadge}
            </span>
          )}
          <div className="flex items-center gap-1">
            {[-10, -2].map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() => onAdjustKerningPair?.(activePair.left, activePair.right, delta)}
                className="h-7 rounded-md border border-[var(--ui-border)] px-2 text-[12px] font-medium tabular-nums hover:bg-[var(--ui-hover)]"
              >
                {delta}
              </button>
            ))}
            <input
              type="number"
              aria-label={strings.kerning.valueLabel}
              value={kernInput}
              onChange={(e) => {
                setKernInput(e.target.value);
                setKernDirty(true);
              }}
              onBlur={commitKernInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitKernInput();
              }}
              className="h-7 w-16 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] text-center text-[12.5px] tabular-nums outline-none focus:border-[var(--ui-fg)]"
            />
            {[2, 10].map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() => onAdjustKerningPair?.(activePair.left, activePair.right, delta)}
                className="h-7 rounded-md border border-[var(--ui-border)] px-2 text-[12px] font-medium tabular-nums hover:bg-[var(--ui-hover)]"
              >
                +{delta}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => applyKernValue(null)}
            className="h-7 rounded-md border border-[var(--ui-border)] px-2.5 text-[12px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
          >
            {strings.kerning.autoButton}
          </button>
          <button
            type="button"
            aria-label={strings.close}
            onClick={() => setActivePair(null)}
            className="h-7 rounded-md px-2 text-[12px] text-[var(--ui-fg-muted)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)]"
          >
            ×
          </button>
        </div>
      )}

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
              <path d={item.d} fill="currentColor" opacity={item.dim ? 0.3 : undefined} />
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}
