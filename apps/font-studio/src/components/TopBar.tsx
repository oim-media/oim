/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { AlertTriangle, CheckCircle2, Download, Info, Moon, Redo2, Sun, Undo2 } from 'lucide-react';
import type { WeightKey } from '../document';
import type { StudioStrings } from '../i18n';
import type { DocumentSummary } from '../storage';
import type { UiTheme } from '../theme';
import type { AgentFont } from '../useAgentFonts';
import { FamilyMenu } from './FamilyMenu';

export interface TopBarProps {
  family: string;
  activeWeight: WeightKey;
  hasBold: boolean;
  canUndo: boolean;
  canRedo: boolean;
  saveStatus: 'saved' | 'saving' | 'error';
  saveError: string | null;
  /** Without it there is no warnings button. */
  warningCount?: number;
  savedList: DocumentSummary[];
  activeDocId: string;
  theme: UiTheme;
  strings: StudioStrings;
  onSelectWeight: (weight: WeightKey) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSelectDocument: (id: string) => void;
  onCreateDocument: () => void;
  onRenameFamily: (name: string) => void;
  onDeleteDocument: (id: string) => void;
  onSaveCopy: () => void;
  onOpenProjectFile: (file: File) => void;
  onToggleTheme: () => void;
  onOpenAbout: () => void;
  onJumpToWarnings: () => void;
  /** Without it there is no export button. */
  onOpenExport?: () => void;
  /** Where the open font is kept, when that is not this browser. */
  savedLabel?: string;
  /** The agent's fonts, for the menu. */
  agentFonts?: readonly AgentFont[];
  activeAgentFontId?: string | null;
  onSelectAgentFont?: (id: string) => void;
}

export function TopBar({
  family,
  activeWeight,
  hasBold,
  canUndo,
  canRedo,
  saveStatus,
  saveError,
  warningCount,
  savedList,
  activeDocId,
  theme,
  strings,
  onSelectWeight,
  onUndo,
  onRedo,
  onSelectDocument,
  onCreateDocument,
  onRenameFamily,
  onDeleteDocument,
  onSaveCopy,
  onOpenProjectFile,
  onToggleTheme,
  onOpenAbout,
  onJumpToWarnings,
  onOpenExport,
  savedLabel,
  agentFonts,
  activeAgentFontId = null,
  onSelectAgentFont,
}: TopBarProps) {
  const themeLabel = theme === 'dark' ? strings.switchToLight : strings.switchToDark;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 md:px-5">
      <div className="flex min-w-0 items-center gap-2 md:gap-3.5">
        {/* Brand mark (desktop/tablet) — icono-font-studio.svg */}
        <div className="hidden items-center gap-2 md:flex">
          <svg
            width="22"
            height="22"
            viewBox="0 0 256 256"
            aria-hidden="true"
            className="shrink-0 text-[var(--ui-fg)]"
          >
            <g fill="currentColor">
              <path
                fillRule="evenodd"
                d="M84 15H172A69 69 0 0 1 241 84V172A69 69 0 0 1 172 241H84A69 69 0 0 1 15 172V84A69 69 0 0 1 84 15ZM84 33H172A51 51 0 0 1 223 84V172A51 51 0 0 1 172 223H84A51 51 0 0 1 33 172V84A51 51 0 0 1 84 33Z"
              />
              <path
                fill="none"
                stroke="currentColor"
                strokeWidth="18"
                strokeLinecap="round"
                d="M162 88V172"
              />
              <circle
                cx="120"
                cy="130"
                r="42"
                fill="none"
                stroke="currentColor"
                strokeWidth="18"
              />
            </g>
          </svg>
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--ui-fg)]">
            {strings.appName}
          </span>
        </div>

        {/* Saved fonts dropdown */}
        <FamilyMenu
          family={family}
          savedList={savedList}
          activeDocId={activeDocId}
          strings={strings}
          onSelectDocument={onSelectDocument}
          onCreateDocument={onCreateDocument}
          onRenameFamily={onRenameFamily}
          onDeleteDocument={onDeleteDocument}
          onSaveCopy={onSaveCopy}
          onOpenProjectFile={onOpenProjectFile}
          onOpenAbout={onOpenAbout}
          agentFonts={agentFonts}
          activeAgentFontId={activeAgentFontId}
          onSelectAgentFont={onSelectAgentFont}
        />

        {/* Normal / Negrita segmented toggle */}
        <div
          role="group"
          aria-label={strings.weightGroupLabel}
          className="hidden items-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-pill-track)] p-0.5 md:inline-flex"
        >
          <button
            type="button"
            aria-pressed={activeWeight === 400}
            onClick={() => onSelectWeight(400)}
            className={`rounded-md px-3 py-1 text-[13px] font-medium transition-colors ${
              activeWeight === 400
                ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] shadow-xs'
                : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            {strings.regular}
          </button>
          <button
            type="button"
            aria-pressed={activeWeight === 700}
            onClick={() => onSelectWeight(700)}
            disabled={activeAgentFontId !== null && !hasBold}
            className={`disabled:opacity-40 rounded-md px-3 py-1 text-[13px] font-medium transition-colors ${
              activeWeight === 700
                ? 'bg-[var(--ui-active-bg)] text-[var(--ui-fg)] shadow-xs'
                : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
            }`}
          >
            {strings.bold}
          </button>
        </div>

        {/* Undo / Redo (desktop) */}
        <div className="hidden items-center gap-1.5 md:flex">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label={strings.undo}
            title={strings.undo}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label={strings.redo}
            title={strings.redo}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5 md:gap-2.5">
        {saveStatus === 'error' && !savedLabel ? (
          <span
            role="alert"
            className="max-w-[220px] truncate rounded-md border border-[var(--ui-error-border)] bg-[var(--ui-error-bg)] px-2 py-0.5 text-[12px] font-medium text-[var(--ui-error-fg)]"
            title={saveError ?? undefined}
          >
            {strings.saveErrorPrefix} {saveError}
          </span>
        ) : (
          <span
            aria-live="polite"
            className="hidden text-[12.5px] text-[var(--ui-fg-muted)] lg:inline"
          >
            {savedLabel ?? (saveStatus === 'saving' ? strings.saving : strings.savedInBrowser)}
          </span>
        )}

        {/* Mobile undo button (44x44 touch target) */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label={strings.undo}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] disabled:opacity-40 md:hidden"
        >
          <Undo2 className="h-4 w-4" />
        </button>

        {/* Light / Dark theme toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={themeLabel}
          title={themeLabel}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] md:h-8 md:w-8"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 md:h-3.5 md:w-3.5" /> : <Moon className="h-4 w-4 md:h-3.5 md:w-3.5" />}
        </button>

        {/* On phones this is in the font menu: the bar has no room left. */}
        <button
          type="button"
          onClick={onOpenAbout}
          aria-label={strings.about.title}
          title={strings.about.title}
          className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] md:flex"
        >
          <Info className="h-3.5 w-3.5" />
        </button>

        {/* Warning count button (desktop/tablet) */}
        {warningCount !== undefined && <button
          type="button"
          onClick={onJumpToWarnings}
          aria-live="polite"
          className={`hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium md:inline-flex ${
            warningCount > 0
              ? 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]'
              : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg-muted)]'
          }`}
        >
          {warningCount > 0 ? (
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--ui-warn-fg)]" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-75" />
          )}
          <span>{warningCount > 0 ? strings.warningsCount(warningCount) : strings.noWarnings}</span>
        </button>}

        {/* Export button (44px tall on mobile) */}
        {onOpenExport && <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-[var(--ui-accent)] px-4 text-[13px] font-semibold text-[var(--ui-accent-fg)] hover:opacity-90 md:h-9"
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>{strings.exportButton}</span>
        </button>}
      </div>
    </header>
  );
}
