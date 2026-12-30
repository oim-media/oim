/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FolderOpen, Info, Plus, Trash2 } from 'lucide-react';
import { MAX_FAMILY_NAME_LENGTH } from '../document';
import type { StudioStrings } from '../i18n';
import type { DocumentSummary } from '../storage';
import type { AgentFont } from '../useAgentFonts';
import { AgentMark } from './AgentBar';

export interface FamilyMenuProps {
  family: string;
  savedList: DocumentSummary[];
  activeDocId: string;
  strings: StudioStrings;
  onSelectDocument: (id: string) => void;
  onCreateDocument: () => void;
  onRenameFamily: (name: string) => void;
  onDeleteDocument: (id: string) => void;
  onSaveCopy: () => void;
  onOpenProjectFile: (file: File) => void;
  onOpenAbout: () => void;
  agentFonts?: readonly AgentFont[];
  /** Set while one of them is on screen: the menu then has no document to rename or save. */
  activeAgentFontId?: string | null;
  onSelectAgentFont?: (id: string) => void;
}

/**
 * Document switcher menu with inline family rename, saved fonts list, Save a copy,
 * Open project file, Escape-to-close with focus restoration, and 44 px mobile touch target.
 */
export function FamilyMenu({
  family,
  savedList,
  activeDocId,
  strings,
  onSelectDocument,
  onCreateDocument,
  onRenameFamily,
  onDeleteDocument,
  onSaveCopy,
  onOpenProjectFile,
  onOpenAbout,
  agentFonts = [],
  activeAgentFontId = null,
  onSelectAgentFont,
}: FamilyMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [draftName, setDraftName] = useState(family);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftName(family);
  }, [family]);

  useEffect(() => {
    if (!menuOpen) return;
    nameInputRef.current?.focus();

    const handleClickOutside = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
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
    <div className="relative" ref={menuRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className="flex min-h-11 items-center gap-1 rounded-md px-2 py-1 text-[14px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] md:min-h-8 md:px-1.5"
      >
        <span className="max-w-[140px] truncate md:max-w-[200px]">{family}</span>
        <ChevronDown className="h-3.5 w-3.5 text-[var(--ui-fg-muted)]" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute left-0 top-full z-40 mt-1.5 w-72 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5 shadow-lg"
        >
          {!activeAgentFontId && <div className="mb-2 border-b border-[var(--ui-border)] pb-2.5">
            <label className="mb-1 block text-[11px] font-medium text-[var(--ui-fg-muted)]">
              {strings.familyNameLabel}
            </label>
            <div className="flex gap-1.5">
              <input
                ref={nameInputRef}
                type="text"
                maxLength={MAX_FAMILY_NAME_LENGTH}
                aria-label={strings.familyNameLabel}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitRename();
                    setMenuOpen(false);
                    triggerRef.current?.focus();
                  }
                }}
                className="h-11 flex-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 text-[13px] text-[var(--ui-fg)] outline-none focus:border-[var(--ui-fg)] md:h-8"
              />
            </div>
          </div>}

          {agentFonts.length > 0 && (
            <div className="mb-2 border-b border-[var(--ui-border)] pb-2">
              <p className="mb-1 px-1 text-[11px] font-medium text-[var(--ui-fg-muted)]">
                {strings.agent.menuTitle}
              </p>
              <ul className="max-h-44 space-y-0.5 overflow-y-auto">
                {agentFonts.map((font) => (
                  <li key={font.id}>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSelectAgentFont?.(font.id);
                        setMenuOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] md:min-h-8 ${
                        font.id === activeAgentFontId
                          ? 'bg-[var(--ui-hover)] font-semibold text-[var(--ui-fg)]'
                          : 'text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)]'
                      }`}
                    >
                      <AgentMark size={18} working={font.working} />
                      <span className="min-w-0 flex-1 truncate">{font.family}</span>
                      {font.working && (
                        <span className="shrink-0 text-[11px] font-normal text-[var(--ui-fg-muted)]">
                          {strings.agent.workingNow}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="text-[11px] font-medium text-[var(--ui-fg-muted)]">
              {strings.savedFontsTitle}
            </span>
            <button
              type="button"
              onClick={() => {
                onCreateDocument();
                setMenuOpen(false);
                triggerRef.current?.focus();
              }}
              className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] md:min-h-7"
            >
              <Plus className="h-3.5 w-3.5" />
              {strings.newFont}
            </button>
          </div>

          <ul className="max-h-56 space-y-0.5 overflow-y-auto">
            {savedList.map((item) => {
              const isCurrent = !activeAgentFontId && item.id === activeDocId;
              return (
                <li key={item.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSelectDocument(item.id);
                      setMenuOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`flex min-h-11 flex-1 items-center justify-between rounded-lg px-2 py-1.5 text-left text-[13px] md:min-h-8 ${
                      isCurrent
                        ? 'bg-[var(--ui-hover)] font-semibold text-[var(--ui-fg)]'
                        : 'text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)]'
                    }`}
                  >
                    <span className="truncate">{item.family}</span>
                    {item.hasBold && (
                      <span className="ml-2 text-[11px] text-[var(--ui-fg-muted)]">400/700</span>
                    )}
                  </button>
                  {savedList.length > 1 && !activeAgentFontId && (
                    <button
                      type="button"
                      aria-label={`${strings.deleteFont} ${item.family}`}
                      onClick={() => onDeleteDocument(item.id)}
                      className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--ui-fg-muted)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-error-fg)] md:h-7 md:w-7"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-2 flex flex-col gap-0.5 border-t border-[var(--ui-border)] pt-2">
            {!activeAgentFontId && <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSaveCopy();
                setMenuOpen(false);
                triggerRef.current?.focus();
              }}
              className="flex min-h-11 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)] md:min-h-8"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{strings.saveCopy}</span>
            </button>}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                fileInputRef.current?.click();
                setMenuOpen(false);
              }}
              className="flex min-h-11 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)] md:min-h-8"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>{strings.openProject}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                // The dialog gives the focus back to whatever had it when it opened.
                triggerRef.current?.focus();
                onOpenAbout();
              }}
              className="flex min-h-11 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)] md:hidden"
            >
              <Info className="h-3.5 w-3.5" />
              <span>{strings.about.title}</span>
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
  );
}
