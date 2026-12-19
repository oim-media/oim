/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

export type ContextMenuEntry =
  | { type: 'divider'; id?: string }
  | { type: 'label'; label: string; id?: string }
  | {
      type: 'item';
      id: string;
      label: string;
      shortcut?: string;
      icon?: React.ReactNode;
      disabled?: boolean;
      danger?: boolean;
      checked?: boolean;
      onSelect: () => void;
    };

interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  entries: ContextMenuEntry[];
  onClose: () => void;
}

export function ContextMenu({ open, x, y, entries, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });

  useLayoutEffect(() => {
    if (!open) return;
    const el = menuRef.current;
    if (!el) {
      setPos({ left: x, top: y });
      return;
    }
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = x;
    let top = y;
    if (left + rect.width + pad > vw) {
      left = Math.max(pad, vw - rect.width - pad);
    }
    if (top + rect.height + pad > vh) {
      top = Math.max(pad, vh - rect.height - pad);
    }
    if (left < pad) left = pad;
    if (top < pad) top = pad;

    setPos((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
  }, [open, x, y, entries.length]);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handleCloseEvent = () => onClose();

    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('wheel', handleCloseEvent, { passive: true });
    window.addEventListener('resize', handleCloseEvent);
    window.addEventListener('blur', handleCloseEvent);

    return () => {
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('wheel', handleCloseEvent);
      window.removeEventListener('resize', handleCloseEvent);
      window.removeEventListener('blur', handleCloseEvent);
    };
  }, [open, onClose]);

  if (!open || entries.length === 0) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Menú contextual del estudio"
      data-testid="studio-context-menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[60] min-w-[244px] max-w-[300px] max-h-[82vh] overflow-y-auto bg-[var(--ui-surface)] border border-[var(--ui-border-strong)] rounded-lg shadow-lg py-1 text-xs select-none"
    >
      {entries.map((entry, idx) => {
        if (entry.type === 'divider') {
          return (
            <div
              key={entry.id ?? `div-${idx}`}
              role="separator"
              className="my-1 border-t border-[var(--ui-border)]"
            />
          );
        }

        if (entry.type === 'label') {
          return (
            <div
              key={entry.id ?? `lbl-${idx}`}
              className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-[var(--ui-fg-muted)]"
            >
              {entry.label}
            </div>
          );
        }

        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-testid={`ctx-item-${entry.id}`}
            disabled={entry.disabled}
            onClick={() => {
              if (entry.disabled) return;
              onClose();
              entry.onSelect();
            }}
            className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-3 text-left transition-colors ${
              entry.disabled
                ? 'opacity-35 cursor-not-allowed text-[var(--ui-fg-muted)]'
                : entry.danger
                  ? 'text-[var(--ui-fg)] hover:bg-[var(--ui-surface-muted)] cursor-pointer'
                  : 'text-[var(--ui-fg)] hover:bg-[var(--ui-active-bg)] hover:text-[var(--ui-fg)] cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0 text-[var(--ui-fg-muted)]">
                {entry.checked !== undefined ? (
                  entry.checked ? (
                    <Check className="w-3.5 h-3.5 text-[var(--ui-fg)]" aria-hidden="true" />
                  ) : null
                ) : (
                  entry.icon ?? null
                )}
              </span>
              <span className="truncate">{entry.label}</span>
            </span>
            {entry.shortcut && (
              <span className="text-[10px] text-[var(--ui-fg-muted)] shrink-0">
                {entry.shortcut}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
