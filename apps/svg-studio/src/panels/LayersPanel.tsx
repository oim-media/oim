/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from "react";
import { ChevronDown, ChevronRight, Eye, EyeOff, Folder, Group, Lock, LockOpen, Spline, Ungroup } from "lucide-react";
import { findLayerById, type SvgLayerNode, type VectorAction, type VectorState } from "@oim-media/svg-studio";

export type DropZone = "before" | "after" | "into";

/** Where a drop lands on a row: top quarter above, bottom quarter below, groups take the middle. */
export function dropZone(y: number, height: number, isGroup: boolean): DropZone {
  const f = height > 0 ? y / height : 0.5;
  if (isGroup) return f < 0.25 ? "before" : f > 0.75 ? "after" : "into";
  return f < 0.5 ? "before" : "after";
}

type Row = { layer: SvgLayerNode; depth: number; parentId: string | null };

/** Rows in display order: frontmost first, so each list is shown reversed. */
function rows(layers: SvgLayerNode[], open: Set<string>, depth = 0, parentId: string | null = null): Row[] {
  return [...layers].reverse().flatMap((layer) => [
    { layer, depth, parentId },
    ...(layer.kind === "group" && open.has(layer.id) ? rows(layer.children ?? [], open, depth + 1, layer.id) : []),
  ]);
}

function siblings(state: VectorState, parentId: string | null): SvgLayerNode[] {
  return parentId === null ? state.doc.layers : findLayerById(state.doc.layers, parentId)?.children ?? [];
}

export function LayersPanel({ state, dispatch }: { state: VectorState; dispatch: (a: VectorAction) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; zone: DropZone } | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const list = rows(state.doc.layers, open);
  const sel = new Set(state.selection);
  const one = state.selection.length === 1 ? findLayerById(state.doc.layers, state.selection[0]) : null;

  const select = (id: string, e: React.MouseEvent) => {
    if (e.shiftKey && anchor) {
      const ids = list.map((r) => r.layer.id);
      const [a, b] = [ids.indexOf(anchor), ids.indexOf(id)].sort((x, y) => x - y);
      dispatch({ type: "select", ids: a >= 0 ? ids.slice(a, b + 1) : [id] });
      return;
    }
    if (e.ctrlKey || e.metaKey) dispatch({ type: "select", ids: sel.has(id) ? state.selection.filter((x) => x !== id) : [...state.selection, id] });
    else dispatch({ type: "select", ids: [id] });
    setAnchor(id);
  };

  const drop = (target: Row, zone: DropZone) => {
    const id = dragId;
    setDragId(null);
    setOver(null);
    if (!id || id === target.layer.id) return;
    if (zone === "into") {
      dispatch({ type: "moveLayer", layerId: id, parentId: target.layer.id, index: target.layer.children?.length ?? 0 });
      setOpen((o) => new Set(o).add(target.layer.id));
      return;
    }
    // Index in the target list once the dragged layer is out of it; "before" in display = later in paint order.
    const rest = siblings(state, target.parentId).filter((l) => l.id !== id);
    const j = rest.findIndex((l) => l.id === target.layer.id);
    dispatch({ type: "moveLayer", layerId: id, parentId: target.parentId, index: zone === "before" ? j + 1 : j });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <span className="font-medium">Layers</span>
        <div className="flex gap-0.5">
          <button type="button" aria-label="Group" title="Group (Ctrl+G)" disabled={state.selection.length === 0}
            className="grid h-7 w-7 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            onClick={() => dispatch({ type: "group", ids: state.selection })}><Group size={15} /></button>
          <button type="button" aria-label="Ungroup" title="Ungroup (Ctrl+Shift+G)" disabled={one?.kind !== "group"}
            className="grid h-7 w-7 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            onClick={() => one && dispatch({ type: "ungroup", layerId: one.id })}><Ungroup size={15} /></button>
        </div>
      </div>
      {list.length === 0 && <p className="px-3 py-4 text-[var(--text-secondary)]">No layers yet. Draw with the tools on the left.</p>}
      <ul role="tree" aria-label="Layers" aria-multiselectable className="min-h-0 flex-1 overflow-auto py-1">
        {list.map((row) => {
          const { layer, depth } = row;
          const isGroup = layer.kind === "group";
          const mark = over?.id === layer.id ? over.zone : null;
          return (
            <li key={layer.id} role="treeitem" aria-selected={sel.has(layer.id)} aria-expanded={isGroup ? open.has(layer.id) : undefined}
              data-layer={layer.id} draggable={editing !== layer.id}
              className={`group relative flex h-8 cursor-default items-center gap-1 pr-1 ${sel.has(layer.id) ? "bg-[var(--bg-elevated)]" : "hover:bg-[var(--bg-elevated)]"} ${mark === "into" ? "outline outline-1 -outline-offset-1 outline-[var(--text)]" : ""} ${layer.visible ? "" : "text-[var(--text-secondary)]"}`}
              style={{ paddingLeft: 8 + depth * 14 }}
              onClick={(e) => select(layer.id, e)}
              onDoubleClick={() => setEditing(layer.id)}
              onDragStart={(e) => { setDragId(layer.id); e.dataTransfer?.setData("text/plain", layer.id); }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                setOver({ id: layer.id, zone: dropZone(e.clientY - r.top, r.height, isGroup) });
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); drop(row, dropZone(e.clientY - r.top, r.height, isGroup)); }}
              onDragEnd={() => { setDragId(null); setOver(null); }}>
              {mark === "before" && <span className="absolute inset-x-0 top-0 h-px bg-[var(--text)]" />}
              {mark === "after" && <span className="absolute inset-x-0 bottom-0 h-px bg-[var(--text)]" />}
              {isGroup ? (
                <button type="button" aria-label={open.has(layer.id) ? "Collapse" : "Expand"} className="grid h-5 w-5 place-items-center text-[var(--text-secondary)]"
                  onClick={(e) => { e.stopPropagation(); setOpen((o) => { const n = new Set(o); if (n.has(layer.id)) n.delete(layer.id); else n.add(layer.id); return n; }); }}>
                  {open.has(layer.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              ) : <span className="w-5" />}
              {isGroup ? <Folder size={14} className="shrink-0 text-[var(--text-secondary)]" /> : <Spline size={14} className="shrink-0 text-[var(--text-secondary)]" />}
              {editing === layer.id ? (
                <input autoFocus aria-label="Layer name" defaultValue={layer.name}
                  className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--bg-card)] px-1"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") { dispatch({ type: "rename", layerId: layer.id, name: e.currentTarget.value }); setEditing(null); }
                    if (e.key === "Escape") setEditing(null);
                  }}
                  onBlur={(e) => { dispatch({ type: "rename", layerId: layer.id, name: e.currentTarget.value }); setEditing(null); }} />
              ) : <span className="min-w-0 flex-1 truncate">{layer.name || layer.id}</span>}
              <button type="button" aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`} aria-pressed={layer.locked}
                className={`grid h-6 w-6 place-items-center rounded text-[var(--text-secondary)] hover:text-[var(--text)] ${layer.locked ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
                onClick={(e) => { e.stopPropagation(); dispatch({ type: "setLocked", ids: [layer.id], locked: !layer.locked }); }}>
                {layer.locked ? <Lock size={13} /> : <LockOpen size={13} />}
              </button>
              <button type="button" aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`} aria-pressed={!layer.visible}
                className={`grid h-6 w-6 place-items-center rounded text-[var(--text-secondary)] hover:text-[var(--text)] ${layer.visible ? "opacity-0 group-hover:opacity-100 focus:opacity-100" : ""}`}
                onClick={(e) => { e.stopPropagation(); dispatch({ type: "setVisible", ids: [layer.id], visible: !layer.visible }); }}>
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-[var(--border)] px-3 py-2 text-[var(--text-secondary)]">Double-click to rename. Drag to reorder or into a group.</p>
    </div>
  );
}
