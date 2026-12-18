/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React from "react";
import { findLayerById, type VectorAction, type VectorState } from "@oim-media/svg-studio";

/** Right-click actions on the selection; items that do not apply are disabled, not hidden. */
export function ContextMenu({ at, state, dispatch, onClose }: {
  at: { x: number; y: number };
  state: VectorState;
  dispatch: (a: VectorAction) => void;
  onClose: () => void;
}) {
  const ids = state.selection;
  const one = ids.length === 1 ? findLayerById(state.doc.layers, ids[0]) : null;
  const items: { label: string; keys?: string; action: VectorAction | null }[] = [
    { label: "Duplicate", keys: "Ctrl+D", action: ids.length ? { type: "duplicate", ids } : null },
    { label: "Delete", keys: "Del", action: ids.length ? { type: "deleteLayers", ids } : null },
    { label: "Bring to front", action: one ? { type: "arrange", layerId: one.id, to: "front" } : null },
    { label: "Send to back", action: one ? { type: "arrange", layerId: one.id, to: "back" } : null },
    { label: "Group", keys: "Ctrl+G", action: ids.length ? { type: "group", ids } : null },
    { label: "Ungroup", keys: "Ctrl+Shift+G", action: one?.kind === "group" ? { type: "ungroup", layerId: one.id } : null },
    { label: "Convert to path", action: one && one.kind !== "path" && one.kind !== "group" ? { type: "convertToPath", layerId: one.id } : null },
  ];
  return (
    <div role="menu" className="absolute z-10 min-w-48 rounded-md border border-[var(--border)] bg-[var(--bg-card)] py-1 shadow-lg"
      style={{ left: at.x, top: at.y }} onPointerDown={(e) => e.stopPropagation()}>
      {items.map((it) => (
        <button key={it.label} type="button" role="menuitem" disabled={!it.action}
          className="flex w-full items-center justify-between gap-6 px-3 py-1.5 text-left hover:bg-[var(--bg-elevated)] disabled:text-[var(--text-secondary)] disabled:opacity-50 disabled:hover:bg-transparent"
          onClick={() => { if (it.action) dispatch(it.action); onClose(); }}>
          <span>{it.label}</span>
          {it.keys && <span className="text-[var(--text-secondary)]">{it.keys}</span>}
        </button>
      ))}
    </div>
  );
}
