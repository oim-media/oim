/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { DesignParams, FontProject, ValidationReport } from '@oim-media/font-studio';

type FontIssue = ValidationReport['warnings'][number];
import {
  PARAM_SPECS,
  clampParamValue,
  glyphDisplayChar,
  type AdjustableParamKey,
  type WeightKey,
} from '../document';
import type { EngineFailure } from '../engine-client';
import {
  formatParamValue,
  parseLocalizedNumber,
  type Locale,
  type StudioStrings,
} from '../i18n';

export interface ControlsPanelProps {
  project: FontProject;
  displayParams: DesignParams;
  activeWeight: WeightKey;
  issues: readonly FontIssue[];
  engineError: EngineFailure | null;
  handEditedCount: number;
  locale: Locale;
  strings: StudioStrings;
  warningsRef?: React.RefObject<HTMLDivElement | null>;
  onSelectWeight: (weight: WeightKey) => void;
  onParamDragStart: () => void;
  onParamInput: (key: AdjustableParamKey, value: number) => void;
  onParamDragEnd: () => void;
  onParamCommitSingle: (key: AdjustableParamKey, value: number) => void;
  onResetParams: () => void;
  onViewGlyph: (glyphName: string) => void;
  onRetryWorker?: () => void;
}

const SLIDER_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

export function ControlsPanel({
  project,
  displayParams,
  activeWeight,
  issues,
  engineError,
  handEditedCount,
  locale,
  strings,
  warningsRef,
  onSelectWeight,
  onParamDragStart,
  onParamInput,
  onParamDragEnd,
  onParamCommitSingle,
  onResetParams,
  onViewGlyph,
  onRetryWorker,
}: ControlsPanelProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [editingText, setEditingText] = useState<Partial<Record<AdjustableParamKey, string>>>({});
  const dragHeldRef = useRef(false);

  // Clear local numeric text drafts whenever project params change externally (undo/redo/reset)
  useEffect(() => {
    setEditingText({});
  }, [displayParams]);

  const renderSliderRow = (spec: (typeof PARAM_SPECS)[number], index: number) => {
    const val = displayParams[spec.key];
    const pct = Math.max(0, Math.min(100, ((val - spec.min) / (spec.max - spec.min)) * 100));
    const formatted = formatParamValue(val, spec.decimals, locale, spec.unit);
    const inputText = editingText[spec.key] ?? formatted;
    const hideWhenCollapsedMobile = !mobileExpanded && index >= 3;

    const commitNumericInput = () => {
      const parsed = parseLocalizedNumber(inputText);
      setEditingText((prev) => {
        const next = { ...prev };
        delete next[spec.key];
        return next;
      });
      if (Number.isFinite(parsed)) {
        const clamped = clampParamValue(spec.key, parsed);
        if (clamped !== val) {
          onParamCommitSingle(spec.key, clamped);
        }
      }
    };

    return (
      <div
        key={spec.key}
        className={`space-y-1 ${hideWhenCollapsedMobile ? 'hidden md:block' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`param-${spec.key}`}
            className="text-[13px] font-normal text-[var(--ui-fg)]"
          >
            {strings.params[spec.key]}
          </label>
          <input
            type="text"
            inputMode="decimal"
            aria-label={strings.paramValueLabel(strings.params[spec.key])}
            value={inputText}
            onChange={(e) =>
              setEditingText((prev) => ({ ...prev, [spec.key]: e.target.value }))
            }
            onBlur={commitNumericInput}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitNumericInput();
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="h-11 w-16 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] text-center text-[12.5px] text-[var(--ui-fg)] tabular-nums outline-none focus:border-[var(--ui-fg)] md:h-6.5 md:w-14"
          />
        </div>
        <div className="relative flex h-11 items-center md:h-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 h-1 rounded-full"
            style={{
              background: `linear-gradient(to right, var(--ui-fg) 0%, var(--ui-fg) ${pct}%, var(--ui-border) ${pct}%, var(--ui-border) 100%)`,
            }}
          />
          <input
            id={`param-${spec.key}`}
            type="range"
            min={spec.min}
            max={spec.max}
            step={spec.step}
            value={val}
            onPointerDown={() => {
              dragHeldRef.current = true;
              onParamDragStart();
            }}
            onKeyDown={(e) => {
              if (SLIDER_KEYS.has(e.key)) {
                dragHeldRef.current = true;
                onParamDragStart();
              }
            }}
            onChange={(e) => {
              const nextVal = clampParamValue(spec.key, Number(e.target.value));
              if (dragHeldRef.current) {
                onParamInput(spec.key, nextVal);
              } else {
                onParamCommitSingle(spec.key, nextVal);
              }
            }}
            onPointerUp={() => {
              dragHeldRef.current = false;
              onParamDragEnd();
            }}
            onPointerCancel={() => {
              dragHeldRef.current = false;
              onParamDragEnd();
            }}
            onBlur={() => {
              dragHeldRef.current = false;
              onParamDragEnd();
            }}
            onKeyUp={(e) => {
              if (SLIDER_KEYS.has(e.key)) {
                dragHeldRef.current = false;
                onParamDragEnd();
              }
            }}
            className="font-slider relative z-10"
          />
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label={strings.settingsTitle}
      className={`fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 pt-2 pb-4 shadow-[0_-6px_24px_rgba(0,0,0,0.08)] md:static md:z-auto md:max-h-none md:w-[304px] md:shrink-0 md:rounded-none md:border-t-0 md:border-l md:px-5 md:py-4 md:shadow-none ${
        mobileExpanded ? 'max-h-[76vh]' : 'max-h-[44vh]'
      }`}
    >
      {/* Mobile bottom-sheet drag handle (44px touch target) */}
      <button
        type="button"
        onClick={() => setMobileExpanded((v) => !v)}
        aria-expanded={mobileExpanded}
        aria-label={strings.settingsTitle}
        className="mx-auto -mt-1 mb-1 flex min-h-11 w-24 items-center justify-center md:hidden"
      >
        <span className="h-1 w-9 rounded-full bg-[var(--ui-border-strong)]" />
      </button>

      <div className="mb-3 flex items-center justify-between md:mb-3">
        <h2 className="text-[15px] font-semibold text-[var(--ui-fg)] md:text-[14px]">
          {strings.settingsTitle}
        </h2>
        {mobileExpanded && (
          <div className="inline-flex items-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-pill-track)] p-0.5 md:hidden">
            <button
              type="button"
              aria-pressed={activeWeight === 400}
              onClick={() => onSelectWeight(400)}
              className={`min-h-11 rounded-md px-3 py-1 text-[12.5px] font-medium ${
                activeWeight === 400
                  ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                  : 'text-[var(--ui-fg-muted)]'
              }`}
            >
              {strings.regular}
            </button>
            <button
              type="button"
              aria-pressed={activeWeight === 700}
              onClick={() => onSelectWeight(700)}
              className={`min-h-11 rounded-md px-3 py-1 text-[12.5px] font-medium ${
                activeWeight === 700
                  ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)]'
                  : 'text-[var(--ui-fg-muted)]'
              }`}
            >
              {strings.bold}
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3 overflow-y-auto pb-1">
        {PARAM_SPECS.map((spec, idx) => renderSliderRow(spec, idx))}

        <div className={`space-y-3 pt-1.5 ${mobileExpanded ? '' : 'hidden md:block'}`}>
          <button
            type="button"
            onClick={onResetParams}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--ui-fg)] transition-colors hover:bg-[var(--ui-hover)] focus-visible:outline-2 focus-visible:outline-[var(--ui-hand-dot)] md:min-h-8"
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-80" />
            <span>{strings.resetParams}</span>
          </button>

          {handEditedCount > 0 && (
            <p className="text-[12.5px] leading-snug text-[var(--ui-fg-muted)]">
              {strings.handEditedNote(handEditedCount)}
            </p>
          )}

          {issues.length > 0 && (
            <div ref={warningsRef} aria-live="polite" className="space-y-2">
              {issues.slice(0, 8).map((issue, idx) => {
                const glyphName = issue.glyph;
                const charLabel = glyphName ? glyphDisplayChar(project, glyphName) : null;
                const humanMsg = strings.warningMessages[issue.code] ?? issue.message;
                return (
                  <div
                    key={`${issue.code}-${glyphName ?? idx}-${idx}`}
                    className="rounded-lg border border-[var(--ui-warn-border)]/60 bg-[var(--ui-warn-bg)] p-3 text-[12.5px] leading-snug text-[var(--ui-warn-fg)]"
                  >
                    <p>
                      {charLabel && <strong className="font-semibold">{charLabel}</strong>}
                      {charLabel ? ' — ' : ''}
                      {humanMsg}
                    </p>
                    {glyphName && (
                      <button
                        type="button"
                        onClick={() => onViewGlyph(glyphName)}
                        className="mt-1 font-medium underline underline-offset-2 hover:opacity-80"
                      >
                        {strings.viewLetter}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Always show engine error alert even on compact phone sheet */}
        {engineError && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--ui-error-border)] bg-[var(--ui-error-bg)] p-3 text-[12.5px] leading-snug text-[var(--ui-error-fg)]"
          >
            <p className="font-semibold">
              {engineError.workerFailed
                ? strings.workerFailedTitle
                : strings.engineErrorTitle(engineError.failingGlyph)}
            </p>
            <p className="mt-0.5">{strings.engineErrorKept}</p>
            {engineError.workerFailed && onRetryWorker && (
              <button
                type="button"
                onClick={onRetryWorker}
                className="mt-2 rounded-md border border-[var(--ui-error-border)] bg-[var(--ui-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--ui-error-fg)] hover:opacity-90"
              >
                {strings.retryButton}
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
