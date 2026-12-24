/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  resolveGlyphContours,
  snapContoursToGrid,
  type Contour,
  type FontProject,
  type GridConfig,
  type GridKind,
} from '@oim-media/font-studio';
import type { EditablePathCommand } from '@oim-media/svg-studio';
import type { EngineFailure } from '../engine-client';
import {
  contoursToEditable,
  convertGlyphSegmentType,
  deleteGlyphNode,
  editableToContours,
  firstAnchorIndex,
  getPrimaryComponentBase,
  insertGlyphNode,
  insertGlyphNodeOnSegment,
  moveGlyphAnchor,
  moveGlyphHandle,
  toggleGlyphNodeMode,
  type GlyphTool,
} from '../glyph-editor-model';
import type { StudioStrings } from '../i18n';
import type { GlyphMutationResult, SaveGlyphOptions } from '../useGlyphActions';
import { GlyphContextMenu, type GlyphContextMenuState } from './GlyphContextMenu';
import { GlyphEditorCanvas } from './GlyphEditorCanvas';
import { GlyphEditorInspector } from './GlyphEditorInspector';
import { GlyphEditorToolbar } from './GlyphEditorToolbar';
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
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [gridKind, setGridKind] = useState<GridKind>('none');
  const [gridStep, setGridStep] = useState(10);
  const [resetViewSignal, setResetViewSignal] = useState(0);
  const [contextMenu, setContextMenu] = useState<GlyphContextMenuState | null>(null);

  const gridConfig: GridConfig = useMemo(
    () => ({
      kind: gridKind,
      step: gridStep,
      slantDeg: Math.abs(project.params.slant) > 0.1 ? project.params.slant : 12,
    }),
    [gridKind, gridStep, project.params.slant]
  );

  const commandsRef = useRef(commands);
  commandsRef.current = commands;

  // Monotonic sequence counters prevent stale worker responses from overwriting newer local edits.
  // The settled one is state, not a ref: it must reach the effect below in the same render as the
  // contours it belongs to, or on a slow computer an older outline replaces the last key presses.
  const outlineSeqRef = useRef(0);
  const [settledOutlineSeq, setSettledOutlineSeq] = useState(0);
  const syncedGlyphRef = useRef(glyphName);

  // Resync editable commands when the glyph changes, a save settles (a failed one goes back to the
  // last valid outline) or an external action finishes (undo/redo/reset/paste/detach)
  useEffect(() => {
    const switchedGlyph = syncedGlyphRef.current !== glyphName;
    if (switchedGlyph) {
      syncedGlyphRef.current = glyphName;
      setContextMenu(null);
    } else if (settledOutlineSeq < outlineSeqRef.current) {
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
  }, [resolvedContours, glyphName, settledOutlineSeq]);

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
          onSettled: () => setSettledOutlineSeq((n) => Math.max(n, seq)),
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

  const handleAddPointOnSegment = useCallback(
    (segmentIndex: number, t: number) => {
      const res = insertGlyphNodeOnSegment(commandsRef.current, segmentIndex, t);
      commandsRef.current = res.commands;
      setCommands(res.commands);
      setSelectedIndex(res.insertedIndex);
      commitCommands(res.commands);
    },
    [commitCommands]
  );

  const handleConvertSegment = useCallback(
    (segmentIndex: number, targetType: 'L' | 'C') => {
      const next = convertGlyphSegmentType(commandsRef.current, segmentIndex, targetType);
      commandsRef.current = next;
      setCommands(next);
      commitCommands(next);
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

  const handleAlignNodeY = useCallback(
    (index: number, targetY: number) => {
      const cur = commandsRef.current[index];
      if (!cur || cur.type === 'Z' || cur.x === undefined) return;
      const next = moveGlyphAnchor(commandsRef.current, index, cur.x, targetY);
      commandsRef.current = next;
      setCommands(next);
      setSelectedIndex(index);
      commitCommands(next);
    },
    [commitCommands]
  );

  const handleSnapGlyphToGrid = useCallback(() => {
    if (baseComponentName || gridConfig.kind === 'none') return;
    try {
      const currentContours = editableToContours(commandsRef.current);
      const snapped = snapContoursToGrid(
        currentContours,
        gridConfig,
        project.metrics,
        project.params.overshoot
      );
      const nextCmds = contoursToEditable(snapped);
      commandsRef.current = nextCmds;
      setCommands(nextCmds);
      commitCommands(nextCmds);
    } catch {
      // Ignore if current path cannot be quantized cleanly
    }
  }, [baseComponentName, gridConfig, project.metrics, project.params.overshoot, commitCommands]);

  // Keyboard shortcuts: Arrows (1u / Shift 10u), Delete/Backspace, Esc -> back to grid
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      // An open dialog or menu owns the keyboard.
      if (contextMenu || ev.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        if (ev.key === 'Escape') target.blur();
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
  }, [contextMenu, baseComponentName, selectedIndex, onClose, commitCommands, handleDeleteNode]);

  const selectedPoint = useMemo(() => {
    if (selectedIndex === null) return null;
    const c = commands[selectedIndex];
    if (!c || c.type === 'Z' || c.x === undefined || c.y === undefined) return null;
    return { x: c.x, y: c.y };
  }, [commands, selectedIndex]);

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <GlyphEditorToolbar
          tool={tool}
          zoomPercent={zoomPercent}
          snapEnabled={snapEnabled}
          grid={gridConfig}
          strings={strings}
          onClose={onClose}
          onSelectTool={setTool}
          onToggleSnap={() => setSnapEnabled((v) => !v)}
          onChangeGridKind={setGridKind}
          onChangeGridStep={setGridStep}
          onChangeZoom={setZoomPercent}
        />

        <GlyphEditorCanvas
          project={project}
          glyphName={glyphName}
          commands={commands}
          selectedIndex={selectedIndex}
          tool={tool}
          zoomPercent={zoomPercent}
          snapEnabled={snapEnabled}
          grid={gridConfig}
          resetViewSignal={resetViewSignal}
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
          onOpenContextMenu={setContextMenu}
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

        <GlyphStrip
          project={project}
          activeGlyphName={glyphName}
          onSelectGlyph={onSelectGlyph}
        />
      </div>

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
        onPasteSvgContours={(contours, lsb, rsb) =>
          onSaveGlyphContours(glyphName, contours, {
            leftSideBearing: lsb,
            rightSideBearing: rsb,
            preserveOrder: false,
          })
        }
        onResetGlyph={() => onResetGlyph(glyphName)}
        onEditBaseGlyph={onSelectGlyph}
        onDetachFromBase={() => onDetachGlyph(glyphName)}
      />

      {contextMenu && (
        <GlyphContextMenu
          menu={contextMenu}
          metrics={project.metrics}
          snapEnabled={snapEnabled}
          gridKind={gridKind}
          readOnlyComposite={Boolean(baseComponentName)}
          strings={strings}
          onClose={() => setContextMenu(null)}
          onToggleNode={handleToggleNode}
          onDeleteNode={handleDeleteNode}
          onAlignNodeY={handleAlignNodeY}
          onAddPointOnSegment={handleAddPointOnSegment}
          onConvertSegment={handleConvertSegment}
          onToggleSnap={() => setSnapEnabled((v) => !v)}
          onSnapGlyphToGrid={handleSnapGlyphToGrid}
          onCenterView={() => {
            setZoomPercent(100);
            setResetViewSignal((n) => n + 1);
          }}
          onAutoSpaceGlyph={() => onAutoSpaceGlyph(glyphName)}
          onResetGlyph={() => {
            setSettledOutlineSeq(outlineSeqRef.current);
            onResetGlyph(glyphName);
          }}
        />
      )}
    </div>
  );
}
