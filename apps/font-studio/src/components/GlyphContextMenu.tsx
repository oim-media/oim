/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Crosshair,
  Grid3x3,
  Magnet,
  Minus,
  MoveHorizontal,
  PlusCircle,
  RotateCcw,
  Slash,
  Spline,
  Trash2,
} from 'lucide-react';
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

  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return () => {
      // A click outside has already put the focus where the user wants it.
      if (previous?.isConnected && (!document.activeElement || document.activeElement === document.body)) {
        (previous as HTMLElement | SVGElement).focus();
      }
    };
  }, []);

  const moveFocus = (ev: React.KeyboardEvent) => {
    if (ev.key === 'Tab') return onClose();
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[ev.key];
    if (next === undefined) return;
    ev.preventDefault();
    items.at(next % items.length)?.focus();
  };

  const maxX = typeof window !== 'undefined' ? Math.max(12, window.innerWidth - 244) : menu.clientX;
  const maxY = typeof window !== 'undefined' ? Math.max(12, window.innerHeight - 280) : menu.clientY;
  const left = Math.min(menu.clientX, maxX);
  const top = Math.min(menu.clientY, maxY);

  const itemCls =
    'flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-[12.5px] text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] disabled:cursor-not-allowed disabled:opacity-40';
  const labelCls = 'inline-flex items-center gap-2';
  const iconCls = 'h-3.5 w-3.5 shrink-0 opacity-75';

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={cm.ariaLabel}
      onKeyDown={moveFocus}
      style={{ left: `${left}px`, top: `${top}px` }}
      className="fixed z-50 min-w-[244px] rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-1.5 shadow-xl"
    >
      {menu.target.kind === 'node' && !readOnlyComposite && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => onToggleNode(menu.target.kind === 'node' ? menu.target.index : 0))}
            className={itemCls}
          >
            <span className={labelCls}>
              <Spline aria-hidden="true" className={iconCls} />
              <span>{cm.togglePoint}</span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!menu.target.canDelete}
            onClick={() => run(() => onDeleteNode(menu.target.kind === 'node' ? menu.target.index : 0))}
            className={`${itemCls} text-[var(--ui-error-fg)]`}
          >
            <span className={labelCls}>
              <Trash2 aria-hidden="true" className={iconCls} />
              <span>{cm.deletePoint}</span>
            </span>
          </button>
          <div className="my-1 border-t border-[var(--ui-border)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => onAlignNodeY(menu.target.kind === 'node' ? menu.target.index : 0, 0))}
            className={itemCls}
          >
            <span className={labelCls}>
              <ArrowDownToLine aria-hidden="true" className={iconCls} />
              <span>{cm.alignToBaseline}</span>
            </span>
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
            <span className={labelCls}>
              <Minus aria-hidden="true" className={iconCls} />
              <span>{cm.alignToXHeight}</span>
            </span>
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
            <span className={labelCls}>
              <ArrowUpToLine aria-hidden="true" className={iconCls} />
              <span>{cm.alignToCapHeight}</span>
            </span>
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
            <span className={labelCls}>
              <ArrowDownToLine aria-hidden="true" className={iconCls} />
              <span>{cm.alignToDescender}</span>
            </span>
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
            <span className={labelCls}>
              <PlusCircle aria-hidden="true" className={iconCls} />
              <span>{cm.addPointHere}</span>
            </span>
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
            <span className={labelCls}>
              {menu.target.segmentType === 'L' ? (
                <Spline aria-hidden="true" className={iconCls} />
              ) : (
                <Slash aria-hidden="true" className={iconCls} />
              )}
              <span>{menu.target.segmentType === 'L' ? cm.convertToCurve : cm.convertToLine}</span>
            </span>
          </button>
        </>
      )}

      {(menu.target.kind === 'canvas' || readOnlyComposite) && (
        <>
          <button type="button" role="menuitem" onClick={() => run(onToggleSnap)} className={itemCls}>
            <span className={labelCls}>
              <Magnet aria-hidden="true" className={iconCls} />
              <span>{snapEnabled ? cm.toggleSnapOff : cm.toggleSnapOn}</span>
            </span>
          </button>
          {!readOnlyComposite && gridKind !== 'none' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => run(onSnapGlyphToGrid)}
              className={itemCls}
            >
              <span className={labelCls}>
                <Grid3x3 aria-hidden="true" className={iconCls} />
                <span>{cm.snapGlyphToGrid}</span>
              </span>
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => run(onCenterView)} className={itemCls}>
            <span className={labelCls}>
              <Crosshair aria-hidden="true" className={iconCls} />
              <span>{cm.centerView}</span>
            </span>
          </button>
          <div className="my-1 border-t border-[var(--ui-border)]" />
          <button type="button" role="menuitem" onClick={() => run(onAutoSpaceGlyph)} className={itemCls}>
            <span className={labelCls}>
              <MoveHorizontal aria-hidden="true" className={iconCls} />
              <span>{cm.autoSpace}</span>
            </span>
          </button>
          <button type="button" role="menuitem" onClick={() => run(onResetGlyph)} className={itemCls}>
            <span className={labelCls}>
              <RotateCcw aria-hidden="true" className={iconCls} />
              <span>{cm.resetLetter}</span>
            </span>
          </button>
        </>
      )}
    </div>
  );
}
