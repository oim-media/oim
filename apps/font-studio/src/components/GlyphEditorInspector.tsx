/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useState } from 'react';
import {
  ClipboardPaste,
  MoveHorizontal,
  Pencil,
  RotateCcw,
  Unlink,
} from 'lucide-react';
import {
  computeContoursBBox,
  parseSvgPathToContours,
  resolveGlyphContours,
  type Contour,
  type FontProject,
} from '@oim-media/font-studio';
import { glyphDisplayChar } from '../document';
import type { EngineFailure } from '../engine-client';
import { normalizePastedSvgContours } from '../glyph-editor-model';
import { translateSvgPathError, type StudioStrings } from '../i18n';
import type { GlyphMutationResult } from '../useGlyphActions';

export interface GlyphEditorInspectorProps {
  project: FontProject;
  glyphName: string;
  baseComponentName: string | null;
  selectedPoint: { x: number; y: number } | null;
  engineError: EngineFailure | null;
  strings: StudioStrings;
  onSetSidebearings: (left: number, right: number) => void;
  onMoveSelectedPoint: (x: number, y: number) => void;
  onAutoSpaceGlyph: () => void;
  onPasteSvgContours: (
    contours: Contour[],
    leftSideBearing?: number,
    rightSideBearing?: number
  ) => Promise<GlyphMutationResult>;
  onResetGlyph: () => void;
  onEditBaseGlyph: (baseName: string) => void;
  onDetachFromBase: () => void;
}

export function GlyphEditorInspector({
  project,
  glyphName,
  baseComponentName,
  selectedPoint,
  engineError,
  strings,
  onSetSidebearings,
  onMoveSelectedPoint,
  onAutoSpaceGlyph,
  onPasteSvgContours,
  onResetGlyph,
  onEditBaseGlyph,
  onDetachFromBase,
}: GlyphEditorInspectorProps) {
  const glyph = project.glyphs[glyphName];
  const charLabel = glyphDisplayChar(project, glyphName);
  const baseChar = baseComponentName ? glyphDisplayChar(project, baseComponentName) : null;

  const [lsbText, setLsbText] = useState(String(Math.round(glyph?.leftSideBearing ?? 0)));
  const [rsbText, setRsbText] = useState(String(Math.round(glyph?.rightSideBearing ?? 0)));
  const [ptXText, setPtXText] = useState(selectedPoint ? String(Math.round(selectedPoint.x)) : '');
  const [ptYText, setPtYText] = useState(selectedPoint ? String(Math.round(selectedPoint.y)) : '');

  const [pasteOpen, setPasteOpen] = useState(false);
  const [svgInput, setSvgInput] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  useEffect(() => {
    setLsbText(String(Math.round(glyph?.leftSideBearing ?? 0)));
    setRsbText(String(Math.round(glyph?.rightSideBearing ?? 0)));
  }, [glyph?.leftSideBearing, glyph?.rightSideBearing, glyphName]);

  useEffect(() => {
    setPtXText(selectedPoint ? String(Math.round(selectedPoint.x)) : '');
    setPtYText(selectedPoint ? String(Math.round(selectedPoint.y)) : '');
  }, [selectedPoint]);

  useEffect(() => {
    setPasteOpen(false);
    setSvgInput('');
    setPasteError(null);
  }, [glyphName]);

  const commitBearings = () => {
    const l = Number(lsbText);
    const r = Number(rsbText);
    if (!Number.isFinite(l) || !Number.isFinite(r)) {
      setLsbText(String(Math.round(glyph?.leftSideBearing ?? 0)));
      setRsbText(String(Math.round(glyph?.rightSideBearing ?? 0)));
      return;
    }
    if (
      Math.round(l) !== Math.round(glyph?.leftSideBearing ?? 0) ||
      Math.round(r) !== Math.round(glyph?.rightSideBearing ?? 0)
    ) {
      onSetSidebearings(Math.round(l), Math.round(r));
    }
  };

  const commitPointCoords = () => {
    if (!selectedPoint) return;
    const nx = Number(ptXText);
    const ny = Number(ptYText);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
      setPtXText(String(Math.round(selectedPoint.x)));
      setPtYText(String(Math.round(selectedPoint.y)));
      return;
    }
    if (
      Math.round(nx) !== Math.round(selectedPoint.x) ||
      Math.round(ny) !== Math.round(selectedPoint.y)
    ) {
      onMoveSelectedPoint(Math.round(nx), Math.round(ny));
    }
  };

  const handleApplySvg = async () => {
    let rawContours: Contour[];
    try {
      rawContours = parseSvgPathToContours(svgInput);
    } catch (err) {
      setPasteError(translateSvgPathError(err, strings));
      return;
    }
    if (rawContours.length === 0) {
      setPasteError(strings.editor.svgErrors.noContours);
      return;
    }
    const hasOpen = rawContours.some(
      (c) => c.commands.length === 0 || c.commands[c.commands.length - 1].type !== 'Z'
    );
    if (hasOpen) {
      setPasteError(strings.editor.svgErrors.openContour);
      return;
    }

    const existingBox = computeContoursBBox(resolveGlyphContours(project, glyphName));
    const targetBox = existingBox
      ? { minY: existingBox.minY, maxY: existingBox.maxY }
      : { minY: 0, maxY: project.metrics.capHeight };
    const targetLsb = Math.round(glyph?.leftSideBearing ?? 50);
    const targetRsb = Math.round(glyph?.rightSideBearing ?? 50);
    const normalized = normalizePastedSvgContours(rawContours, targetBox, targetLsb);

    setPasteError(null);
    const outcome = await onPasteSvgContours(normalized, targetLsb, targetRsb);
    if (outcome.ok) {
      setPasteOpen(false);
      setSvgInput('');
      setPasteError(null);
    } else {
      setPasteError(translateSvgPathError(outcome.error ?? '', strings));
    }
  };

  return (
    <aside
      aria-label={strings.editor.letterTitle(charLabel)}
      className="w-[304px] shrink-0 overflow-y-auto border-l border-[var(--ui-border)] bg-[var(--ui-surface)] px-5 py-4"
    >
      <h2 className="mb-4 text-[14px] font-semibold text-[var(--ui-fg)]">
        {strings.editor.letterTitle(charLabel)}
      </h2>

      {/* Component / accented letter prompt (e.g. ñ follows n, i follows ı) */}
      {baseComponentName && baseChar && (
        <div className="mb-4 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 text-[12.5px]">
          <p className="mb-2.5 text-[var(--ui-fg-secondary)]">
            {strings.editor.followsBase(baseChar)}
          </p>
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => onEditBaseGlyph(baseComponentName)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[var(--ui-accent)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ui-accent-fg)] hover:opacity-90"
            >
              <Pencil aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>{strings.editor.editBase(baseChar)}</span>
            </button>
            <button
              type="button"
              onClick={onDetachFromBase}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
            >
              <Unlink aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>{strings.editor.detachFromBase(baseChar)}</span>
            </button>
          </div>
        </div>
      )}

      {/* Sidebearings */}
      <div className="mb-4 grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="block text-[12px] text-[var(--ui-fg-secondary)]">
            {strings.editor.leftBearing}
          </span>
          <input
            type="number"
            aria-label={strings.editor.leftBearing}
            value={lsbText}
            onChange={(e) => setLsbText(e.target.value)}
            onBlur={commitBearings}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitBearings();
            }}
            className="h-8 w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 text-[13px] text-[var(--ui-fg)] tabular-nums outline-none focus:border-[var(--ui-fg)]"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[12px] text-[var(--ui-fg-secondary)]">
            {strings.editor.rightBearing}
          </span>
          <input
            type="number"
            aria-label={strings.editor.rightBearing}
            value={rsbText}
            onChange={(e) => setRsbText(e.target.value)}
            onBlur={commitBearings}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitBearings();
            }}
            className="h-8 w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 text-[13px] text-[var(--ui-fg)] tabular-nums outline-none focus:border-[var(--ui-fg)]"
          />
        </label>
      </div>

      {/* Selected anchor coordinates */}
      <div className="mb-5">
        <h3 className="mb-2 text-[13px] font-semibold text-[var(--ui-fg)]">
          {strings.editor.pointTitle}
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="block text-[12px] text-[var(--ui-fg-secondary)]">X</span>
            <input
              type="number"
              aria-label={`${strings.editor.pointTitle} X`}
              disabled={!selectedPoint || Boolean(baseComponentName)}
              value={ptXText}
              onChange={(e) => setPtXText(e.target.value)}
              onBlur={commitPointCoords}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitPointCoords();
              }}
              className="h-8 w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 text-[13px] text-[var(--ui-fg)] tabular-nums outline-none focus:border-[var(--ui-fg)] disabled:opacity-50"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[12px] text-[var(--ui-fg-secondary)]">Y</span>
            <input
              type="number"
              aria-label={`${strings.editor.pointTitle} Y`}
              disabled={!selectedPoint || Boolean(baseComponentName)}
              value={ptYText}
              onChange={(e) => setPtYText(e.target.value)}
              onBlur={commitPointCoords}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitPointCoords();
              }}
              className="h-8 w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 text-[13px] text-[var(--ui-fg)] tabular-nums outline-none focus:border-[var(--ui-fg)] disabled:opacity-50"
            />
          </label>
        </div>
      </div>

      {/* Action buttons matching letter.png */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onAutoSpaceGlyph}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
        >
          <MoveHorizontal aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span>{strings.editor.autoSpace}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setPasteOpen((o) => !o);
            setPasteError(null);
          }}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
        >
          <ClipboardPaste aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span>{strings.editor.pasteSvg}</span>
        </button>

        {pasteOpen && (
          <div className="space-y-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-2.5">
            <textarea
              rows={3}
              aria-label={strings.editor.pasteSvg}
              placeholder={strings.editor.pasteSvgPlaceholder}
              value={svgInput}
              onChange={(e) => setSvgInput(e.target.value)}
              className="w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2 text-[12px] text-[var(--ui-fg)] outline-none focus:border-[var(--ui-fg)]"
            />
            {pasteError && (
              <p
                role="alert"
                className="rounded-md border border-[var(--ui-error-border)] bg-[var(--ui-error-bg)] p-2 text-[12px] text-[var(--ui-error-fg)]"
              >
                {pasteError}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleApplySvg()}
                className="flex-1 rounded-md bg-[var(--ui-accent)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ui-accent-fg)]"
              >
                {strings.editor.applySvg}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteOpen(false);
                  setPasteError(null);
                }}
                className="rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-[12px] text-[var(--ui-fg)]"
              >
                {strings.editor.cancel}
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onResetGlyph}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span>{strings.editor.resetLetter}</span>
        </button>
      </div>

      {glyph?.handEdited && (
        <p className="mt-4 text-[12.5px] leading-snug text-[var(--ui-fg-muted)]">
          {strings.editor.handDrawnNote}
        </p>
      )}

      {engineError && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-[var(--ui-error-border)] bg-[var(--ui-error-bg)] p-3 text-[12px] text-[var(--ui-error-fg)]"
        >
          <p className="font-semibold">{engineError.message}</p>
        </div>
      )}
    </aside>
  );
}
