/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef } from 'react';
import type { FontMetrics, GridKind } from '@oim-media/font-studio';
import type { StudioStrings } from '../i18n';

export type GlyphContextTarget =
  | { kind: 'node'; index: number; canDelete: boolean }
  | { kind: 'segment'; segmentIndex: number; t: number; segmentType: 'L' | 'C' | 'Q' }
  | { kind: 'canvas'; fontX: number; fontY: number };

export interface GlyphContextMenuState {
  clientX: number;
  clientY: number;
  target: GlyphContextTarget;
}

export interface GlyphContextMenuProps {
  menu: GlyphContextMenuState;
  metrics: FontMetrics;
  snapEnabled: boolean;
  gridKind: GridKind;
  readOnlyComposite: boolean;
  strings: StudioStrings;
  onClose: () => void;
  onToggleNode: (index: number) => void;
  onDeleteNode: (index: number) => void;
  onAlignNodeY: (index: number, y: number) => void;
  onAddPointOnSegment: (segmentIndex: number, t: number) => void;
  onConvertSegment: (segmentIndex: number, targetType: 'L' | 'C') => void;
  onToggleSnap: () => void;
  onSnapGlyphToGrid: () => void;
  onCenterView: () => void;
  onAutoSpaceGlyph: () => void;
  onResetGlyph: () => void;
}

/**
 * Target-aware right-click context menu for the glyph point canvas:
 * - On an anchor point: toggle curve/corner, delete point, align to exact metric lines.
 * - On a contour segment: add point at exact click location, convert line <-> curve.
 * - On empty canvas: snap toggle, snap letter to grid, center view, auto-space, reset.
 */
export function GlyphContextMenu({
  menu,
  metrics,
  snapEnabled,
  gridKind,
  readOnlyComposite,
  strings,
  onClose,
  onToggleNode,
  onDeleteNode,
  onAlignNodeY,
  onAddPointOnSegment,
  onConvertSegment,
  onToggleSnap,
  onSnapGlyphToGrid,
  onCenterView,
  onAutoSpaceGlyph,
  onResetGlyph,
}: GlyphContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const cm = strings.contextMenu;

  useEffect(() => {
    const onPointerDown = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) onClose();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const maxX = typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 244) : menu.clientX;
  const maxY = typeof window !== 'undefined' ? Math.max(12, window.innerHeight - 280) : menu.clientY;
  const left = Math.min(menu.clientX, maxX);
  const top = Math.min(menu.clientY, maxY);

  const itemCls =
    'flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[12.5px] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] disabled:cursor-not-allowed disabled:opacity-40';

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={cm.ariaLabel}
      style={{ left: `${left}px`, top: `${top}px` }}
      className="fixed z-50 min-w-[228px] rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-1.5 shadow-xl"
    >
      {menu.target.kind === 'node' && !readOnlyComposite && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => onToggleNode(menu.target.kind === 'node' ? menu.target.index : 0))}
            className={itemCls}
          >
            {cm.togglePoint}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!menu.target.canDelete}
            onClick={() => run(() => onDeleteNode(menu.target.kind === 'node' ? menu.target.index : 0))}
            className={`${itemCls} text-[var(--ui-error-fg)]`}
          >
            {cm.deletePoint}
          </button>
          <div className="my-1 border-t border-[var(--ui-border)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => onAlignNodeY(menu.target.kind === 'node' ? menu.target.index : 0, 0))}
            className={itemCls}
          >
            <span>{cm.alignToBaseline}</span>
            <span className="text-[11px] text-[var(--ui-fg-muted)] tabular-nums">0</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              run(() => onAlignNodeY(menu.target.kind === 'node' ? menu.target.index : 0, metrics.xHeight))
            }
            className={itemCls}
          >
            <span>{cm.alignToXHeight}</span>
            <span className="text-[11px] text-[var(--ui-fg-muted)] tabular-nums">{metrics.xHeight}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              run(() => onAlignNodeY(menu.target.kind === 'node' ? menu.target.index : 0, metrics.capHeight))
            }
            className={itemCls}
          >
            <span>{cm.alignToCapHeight}</span>
            <span className="text-[11px] text-[var(--ui-fg-muted)] tabular-nums">{metrics.capHeight}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              run(() => onAlignNodeY(menu.target.kind === 'node' ? menu.target.index : 0, metrics.descender))
            }
            className={itemCls}
          >
            <span>{cm.alignToDescender}</span>
            <span className="text-[11px] text-[var(--ui-fg-muted)] tabular-nums">{metrics.descender}</span>
          </button>
        </>
      )}

      {menu.target.kind === 'segment' && !readOnlyComposite && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              run(() => {
                if (menu.target.kind === 'segment') {
                  onAddPointOnSegment(menu.target.segmentIndex, menu.target.t);
                }
              })
            }
            className={itemCls}
          >
            {cm.addPointHere}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() =>
              run(() => {
                if (menu.target.kind === 'segment') {
                  onConvertSegment(
                    menu.target.segmentIndex,
                    menu.target.segmentType === 'L' ? 'C' : 'L'
                  );
                }
              })
            }
            className={itemCls}
          >
            {menu.target.segmentType === 'L' ? cm.convertToCurve : cm.convertToLine}
          </button>
        </>
      )}

      {(menu.target.kind === 'canvas' || readOnlyComposite) && (
        <>
          <button type="button" role="menuitem" onClick={() => run(onToggleSnap)} className={itemCls}>
            {snapEnabled ? cm.toggleSnapOff : cm.toggleSnapOn}
          </button>
          {!readOnlyComposite && gridKind !== 'none' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => run(onSnapGlyphToGrid)}
              className={itemCls}
            >
              {cm.snapGlyphToGrid}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => run(onCenterView)} className={itemCls}>
            {cm.centerView}
          </button>
          <div className="my-1 border-t border-[var(--ui-border)]" />
          <button type="button" role="menuitem" onClick={() => run(onAutoSpaceGlyph)} className={itemCls}>
            {cm.autoSpace}
          </button>
          <button type="button" role="menuitem" onClick={() => run(onResetGlyph)} className={itemCls}>
            {cm.resetLetter}
          </button>
        </>
      )}
    </div>
  );
}
