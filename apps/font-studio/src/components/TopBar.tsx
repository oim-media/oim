/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FolderOpen, Plus, Redo2, Trash2, Undo2 } from 'lucide-react';
import { MAX_FAMILY_NAME_LENGTH, type WeightKey } from '../document';
import type { StudioStrings } from '../i18n';
import type { DocumentSummary } from '../storage';

export interface TopBarProps {
  family: string;
  activeWeight: WeightKey;
  hasBold: boolean;
  canUndo: boolean;
  canRedo: boolean;
  saveStatus: 'saved' | 'saving' | 'error';
  saveError: string | null;
  warningCount: number;
  savedList: DocumentSummary[];
  activeDocId: string;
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
  onJumpToWarnings: () => void;
  onOpenExport: () => void;
}

export function TopBar({
  family,
  activeWeight,
  canUndo,
  canRedo,
  saveStatus,
  saveError,
  warningCount,
  savedList,
  activeDocId,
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
  onJumpToWarnings,
  onOpenExport,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [draftName, setDraftName] = useState(family);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftName(family);
  }, [family]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== family) {
      onRenameFamily(trimmed);
    } else {
      setDraftName(family);
    }
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 md:px-5">
      <div className="flex min-w-0 items-center gap-2.5 md:gap-3.5">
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
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[14px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] focus-visible:outline-2 focus-visible:outline-[var(--ui-hand-dot)]"
          >
            <span className="max-w-[140px] truncate md:max-w-[200px]">{family}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--ui-fg-muted)]" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5 shadow-lg"
            >
              <div className="mb-2 border-b border-[var(--ui-border)] pb-2.5">
                <label className="mb-1 block text-[11px] font-medium text-[var(--ui-fg-muted)]">
                  {strings.familyNameLabel}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={MAX_FAMILY_NAME_LENGTH}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitRename();
                        setMenuOpen(false);
                      }
                    }}
                    className="h-8 flex-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 text-[13px] text-[var(--ui-fg)] outline-none focus:border-[var(--ui-fg)]"
                  />
                </div>
              </div>

              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-[11px] font-medium text-[var(--ui-fg-muted)]">
                  {strings.savedFontsTitle}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onCreateDocument();
                    setMenuOpen(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {strings.newFont}
                </button>
              </div>

              <ul className="max-h-56 space-y-0.5 overflow-y-auto">
                {savedList.map((item) => {
                  const isCurrent = item.id === activeDocId;
                  return (
                    <li key={item.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onSelectDocument(item.id);
                          setMenuOpen(false);
                        }}
                        className={`flex flex-1 items-center justify-between rounded-lg px-2 py-1.5 text-left text-[13px] ${
                          isCurrent
                            ? 'bg-[var(--ui-hover)] font-semibold text-[var(--ui-fg)]'
                            : 'text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)]'
                        }`}
                      >
                        <span className="truncate">{item.family}</span>
                        {item.hasBold && (
                          <span className="ml-2 text-[11px] text-[var(--ui-fg-muted)]">
                            400/700
                          </span>
                        )}
                      </button>
                      {savedList.length > 1 && (
                        <button
                          type="button"
                          aria-label={`${strings.deleteFont} ${item.family}`}
                          onClick={() => onDeleteDocument(item.id)}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--ui-fg-muted)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-error-fg)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="mt-2 flex flex-col gap-0.5 border-t border-[var(--ui-border)] pt-2">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSaveCopy();
                    setMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{strings.saveCopy}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    fileInputRef.current?.click();
                    setMenuOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)]"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>{strings.openProject}</span>
                </button>
              </div>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.fontstudio.json,application/json"
            aria-label={strings.openProject}
            className="hidden"
            onChange={(ev) => {
              const file = ev.target.files?.[0];
              ev.currentTarget.value = '';
              if (file) onOpenProjectFile(file);
            }}
          />
        </div>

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
            className={`rounded-md px-3 py-1 text-[13px] font-medium transition-colors ${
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
      <div className="flex items-center gap-2 md:gap-3">
        {saveStatus === 'error' ? (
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
            {saveStatus === 'saving' ? strings.saving : strings.savedInBrowser}
          </span>
        )}

        {/* Mobile undo button (matching phone.png) */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label={strings.undo}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] disabled:opacity-40 md:hidden"
        >
          <Undo2 className="h-4 w-4" />
        </button>

        {/* Warning count button (desktop/tablet) */}
        <button
          type="button"
          onClick={onJumpToWarnings}
          className={`hidden h-8 items-center rounded-lg border px-2.5 text-[12.5px] font-medium md:inline-flex ${
            warningCount > 0
              ? 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]'
              : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg-muted)]'
          }`}
        >
          {warningCount > 0 ? strings.warningsCount(warningCount) : strings.noWarnings}
        </button>

        {/* Export button (Screen 4) */}
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex h-9 items-center rounded-lg bg-[var(--ui-accent)] px-4 text-[13px] font-semibold text-[var(--ui-accent-fg)] hover:opacity-90"
        >
          {strings.exportButton}
        </button>
      </div>
    </header>
  );
}
