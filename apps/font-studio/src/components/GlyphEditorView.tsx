/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  resolveGlyphContours,
  type Contour,
  type FontProject,
} from '@oim-media/font-studio';
import type { EditablePathCommand } from '@oim-media/svg-studio';
import type { EngineFailure } from '../engine-client';
import {
  contoursToEditable,
  deleteGlyphNode,
  editableToContours,
  firstAnchorIndex,
  getPrimaryComponentBase,
  insertGlyphNode,
  moveGlyphAnchor,
  moveGlyphHandle,
  toggleGlyphNodeMode,
  type GlyphTool,
} from '../glyph-editor-model';
import type { StudioStrings } from '../i18n';
import type { GlyphMutationResult, SaveGlyphOptions } from '../useGlyphActions';
import { GlyphEditorCanvas } from './GlyphEditorCanvas';
import { GlyphEditorInspector } from './GlyphEditorInspector';
import { GlyphStrip } from './GlyphStrip';

export interface GlyphEditorViewProps {
  project: FontProject;
  glyphName: string;
  engineError: EngineFailure | null;
  strings: StudioStrings;
  onClose: () => void;
  onSelectGlyph: (glyphName: string) => void;
  onSaveGlyphContours: (
    glyphName: string,
    contours: Contour[],
    options?: SaveGlyphOptions
  ) => Promise<GlyphMutationResult>;
  onSetSidebearings: (glyphName: string, left: number, right: number) => void;
  onAutoSpaceGlyph: (glyphName: string) => void;
  onResetGlyph: (glyphName: string) => void;
  onDetachGlyph: (glyphName: string) => void;
}

const BASE_ZOOM_OPTIONS = [50, 75, 100, 150, 200, 300];

export function GlyphEditorView({
  project,
  glyphName,
  engineError,
  strings,
  onClose,
  onSelectGlyph,
  onSaveGlyphContours,
  onSetSidebearings,
  onAutoSpaceGlyph,
  onResetGlyph,
  onDetachGlyph,
}: GlyphEditorViewProps) {
  const glyph = project.glyphs[glyphName];
  const baseComponentName = useMemo(
    () => getPrimaryComponentBase(project, glyphName),
    [project, glyphName]
  );

  const resolvedContours = useMemo(
    () => resolveGlyphContours(project, glyphName),
    [project, glyphName]
  );

  const [commands, setCommands] = useState<EditablePathCommand[]>(() =>
    contoursToEditable(resolvedContours)
  );
  const [selectedIndex, setSelectedIndex] = useState<number | null>(() =>
    firstAnchorIndex(contoursToEditable(resolvedContours))
  );
  const [tool, setTool] = useState<GlyphTool>('move');
  const [zoomPercent, setZoomPercent] = useState(100);

  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  const resolvedContoursRef = useRef(resolvedContours);
  resolvedContoursRef.current = resolvedContours;

  // Monotonic sequence counters prevent stale worker responses from overwriting newer local edits
  const outlineSeqRef = useRef(0);
  const settledOutlineSeqRef = useRef(0);
  const syncedGlyphRef = useRef(glyphName);

  // Resync editable commands when glyph changes or external actions finish (undo/redo/reset/paste/detach)
  useEffect(() => {
    const switchedGlyph = syncedGlyphRef.current !== glyphName;
    if (switchedGlyph) {
      syncedGlyphRef.current = glyphName;
      outlineSeqRef.current = 0;
      settledOutlineSeqRef.current = 0;
    } else if (settledOutlineSeqRef.current < outlineSeqRef.current) {
      // Newer local outline edits are still in flight; keep local commands untouched
      return;
    }
    const next = contoursToEditable(resolvedContours);
    commandsRef.current = next;
    setCommands(next);
    setSelectedIndex((prev) =>
      !switchedGlyph && prev !== null && prev < next.length && next[prev].type !== 'Z'
        ? prev
        : firstAnchorIndex(next)
    );
  }, [resolvedContours, glyphName]);

  const commitCommands = useCallback(
    (nextCmds: EditablePathCommand[]) => {
      try {
        const contours = editableToContours(nextCmds);
        const seq = ++outlineSeqRef.current;
        const targetGlyph = glyphName;
        void onSaveGlyphContours(targetGlyph, contours, {
          advanceWidth: glyph?.advanceWidth,
          preserveOrder: true,
          coalesceKey: `outline:${targetGlyph}`,
          onSettled: (ok) => {
            if (syncedGlyphRef.current !== targetGlyph) return;
            settledOutlineSeqRef.current = Math.max(settledOutlineSeqRef.current, seq);
            if (!ok && settledOutlineSeqRef.current >= outlineSeqRef.current) {
              // Latest outline save failed: revert canvas to last valid project contours
              const reverted = contoursToEditable(resolvedContoursRef.current);
              commandsRef.current = reverted;
              setCommands(reverted);
            }
          },
        });
      } catch {
        // Keep local commands stable if serialization hits an invalid intermediate state
      }
    },
    [glyphName, glyph?.advanceWidth, onSaveGlyphContours]
  );

  const handleMoveAnchorLive = useCallback((index: number, x: number, y: number) => {
    const next = moveGlyphAnchor(commandsRef.current, index, x, y);
    commandsRef.current = next;
    setCommands(next);
  }, []);

  const handleMoveHandleLive = useCallback(
    (index: number, handle: 'cp1' | 'cp2', x: number, y: number) => {
      const next = moveGlyphHandle(commandsRef.current, index, handle, x, y);
      commandsRef.current = next;
      setCommands(next);
    },
    []
  );

  const handleCommitOutlineDrag = useCallback(() => {
    commitCommands(commandsRef.current);
  }, [commitCommands]);

  const handleInsertAtPoint = useCallback(
    (fontX: number, fontY: number) => {
      const res = insertGlyphNode(commandsRef.current, fontX, fontY);
      if (!res) return;
      commandsRef.current = res.commands;
      setCommands(res.commands);
      setSelectedIndex(res.insertedIndex);
      commitCommands(res.commands);
    },
    [commitCommands]
  );

  const handleToggleNode = useCallback(
    (index: number) => {
      const next = toggleGlyphNodeMode(commandsRef.current, index);
      commandsRef.current = next;
      setCommands(next);
      setSelectedIndex(index);
      commitCommands(next);
    },
    [commitCommands]
  );

  const handleDeleteNode = useCallback(
    (index: number) => {
      const next = deleteGlyphNode(commandsRef.current, index);
      if (next === commandsRef.current) return;
      commandsRef.current = next;
      setCommands(next);
      setSelectedIndex(firstAnchorIndex(next));
      commitCommands(next);
    },
    [commitCommands]
  );

  // Keyboard shortcuts: Arrows (1u / Shift 10u), Delete/Backspace, Esc -> back to grid
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      // An open dialog or menu owns the keyboard.
      if (ev.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        if (ev.key === 'Escape') {
          target.blur();
        }
        return;
      }

      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
        return;
      }

      if (baseComponentName || selectedIndex === null) return;
      const cur = commandsRef.current[selectedIndex];
      if (!cur || cur.type === 'Z' || cur.x === undefined || cur.y === undefined) return;

      const step = ev.shiftKey ? 10 : 1;
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const next = moveGlyphAnchor(commandsRef.current, selectedIndex, cur.x - step, cur.y);
        commandsRef.current = next;
        setCommands(next);
        commitCommands(next);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        const next = moveGlyphAnchor(commandsRef.current, selectedIndex, cur.x + step, cur.y);
        commandsRef.current = next;
        setCommands(next);
        commitCommands(next);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        const next = moveGlyphAnchor(commandsRef.current, selectedIndex, cur.x, cur.y + step);
        commandsRef.current = next;
        setCommands(next);
        commitCommands(next);
      } else if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        const next = moveGlyphAnchor(commandsRef.current, selectedIndex, cur.x, cur.y - step);
        commandsRef.current = next;
        setCommands(next);
        commitCommands(next);
      } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
        ev.preventDefault();
        handleDeleteNode(selectedIndex);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [baseComponentName, selectedIndex, onClose, commitCommands, handleDeleteNode]);

  const selectedPoint = useMemo(() => {
    if (selectedIndex === null) return null;
    const c = commands[selectedIndex];
    if (!c || c.type === 'Z' || c.x === undefined || c.y === undefined) return null;
    return { x: c.x, y: c.y };
  }, [commands, selectedIndex]);

  const zoomOptions = useMemo(() => {
    if (BASE_ZOOM_OPTIONS.includes(zoomPercent)) return BASE_ZOOM_OPTIONS;
    return [...BASE_ZOOM_OPTIONS, zoomPercent].sort((a, b) => a - b);
  }, [zoomPercent]);

  const toolButtons: Array<{ id: GlyphTool; label: string }> = [
    { id: 'move', label: strings.editor.toolMove },
    { id: 'add', label: strings.editor.toolAdd },
    { id: 'toggle', label: strings.editor.toolToggle },
    { id: 'delete', label: strings.editor.toolDelete },
  ];

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Editor secondary toolbar matching letter.png */}
        <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-1.5">
          <button
            type="button"
            onClick={onClose}
            className="whitespace-nowrap rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1 text-[13px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)]"
          >
            ← {strings.editor.allLetters}
          </button>

          <div
            role="toolbar"
            aria-label={strings.editor.toolsLabel}
            className="flex flex-wrap items-center gap-1.5"
          >
            {toolButtons.map((tb) => {
              const active = tool === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTool(tb.id)}
                  className={`whitespace-nowrap rounded-lg border px-3 py-1 text-[13px] font-medium transition-colors ${
                    active
                      ? 'border-[var(--ui-border-strong)] bg-[var(--ui-hover)] text-[var(--ui-fg)]'
                      : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-fg-secondary)] hover:bg-[var(--ui-hover)]'
                  }`}
                >
                  {tb.label}
                </button>
              );
            })}
          </div>

          <select
            aria-label={strings.editor.zoomLabel}
            value={zoomPercent}
            onChange={(e) => setZoomPercent(Number(e.target.value))}
            className="h-8 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 text-[12.5px] font-medium text-[var(--ui-fg)] outline-none"
          >
            {zoomOptions.map((z) => (
              <option key={z} value={z}>
                {z} %
              </option>
            ))}
          </select>
        </div>

        {/* Main point canvas */}
        <GlyphEditorCanvas
          project={project}
          glyphName={glyphName}
          commands={commands}
          selectedIndex={selectedIndex}
          tool={tool}
          zoomPercent={zoomPercent}
          readOnlyComposite={Boolean(baseComponentName)}
          strings={strings}
          onZoomChange={setZoomPercent}
          onSelectNode={setSelectedIndex}
          onMoveAnchorLive={handleMoveAnchorLive}
          onMoveHandleLive={handleMoveHandleLive}
          onCommitOutlineDrag={handleCommitOutlineDrag}
          onInsertAtPoint={handleInsertAtPoint}
          onToggleNode={handleToggleNode}
          onDeleteNode={handleDeleteNode}
          onSidebearingDragCommit={(side, deltaX) => {
            const curL = Math.round(glyph?.leftSideBearing ?? 0);
            const curR = Math.round(glyph?.rightSideBearing ?? 0);
            if (side === 'left') {
              onSetSidebearings(glyphName, curL - deltaX, curR);
            } else {
              onSetSidebearings(glyphName, curL, curR + deltaX);
            }
          }}
        />

        {/* Bottom scrollable glyph strip matching letter.png */}
        <GlyphStrip
          project={project}
          activeGlyphName={glyphName}
          onSelectGlyph={onSelectGlyph}
        />
      </div>

      {/* Right inspector panel matching letter.png */}
      <GlyphEditorInspector
        project={project}
        glyphName={glyphName}
        baseComponentName={baseComponentName}
        selectedPoint={selectedPoint}
        engineError={engineError}
        strings={strings}
        onSetSidebearings={(l, r) => onSetSidebearings(glyphName, l, r)}
        onMoveSelectedPoint={(nx, ny) => {
          if (selectedIndex === null) return;
          const next = moveGlyphAnchor(commandsRef.current, selectedIndex, nx, ny);
          commandsRef.current = next;
          setCommands(next);
          commitCommands(next);
        }}
        onAutoSpaceGlyph={() => onAutoSpaceGlyph(glyphName)}
        onPasteSvgContours={(contours, lsb, rsb) => {
          settledOutlineSeqRef.current = outlineSeqRef.current;
          return onSaveGlyphContours(glyphName, contours, {
            leftSideBearing: lsb,
            rightSideBearing: rsb,
            preserveOrder: false,
          });
        }}
        onResetGlyph={() => {
          settledOutlineSeqRef.current = outlineSeqRef.current;
          onResetGlyph(glyphName);
        }}
        onEditBaseGlyph={onSelectGlyph}
        onDetachFromBase={() => {
          settledOutlineSeqRef.current = outlineSeqRef.current;
          onDetachGlyph(glyphName);
        }}
      />
    </div>
  );
}
