/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback } from 'react';
import type { Contour, FontProject } from '@oim-media/font-studio';
import type { StudioDocument, WeightKey } from './document';
import type { EngineOutcome, EngineWorkerPayload } from './engine-client';
import { pushHistory, type HistoryState } from './history';
import type { HistorySnapshot } from './useDocumentActions';

export interface GlyphActionsDeps {
  historyRef: React.MutableRefObject<HistoryState<HistorySnapshot> | null>;
  weightRef: React.MutableRefObject<WeightKey>;
  activeDocIdRef: React.MutableRefObject<string | null>;
  proofTextRef: React.MutableRefObject<string>;
  getWeightProject: (doc: StudioDocument, weight: WeightKey) => FontProject;
  withWeightProject: (
    doc: StudioDocument,
    weight: WeightKey,
    project: FontProject,
    proofText: string
  ) => StudioDocument;
  runOnce: (payload: EngineWorkerPayload) => Promise<EngineOutcome>;
  commitDocumentState: (
    updater: (prev: HistoryState<HistorySnapshot>) => HistoryState<HistorySnapshot>
  ) => void;
}

/**
 * Dispatches glyph outline, sidebearing, component-detach, reset, and kerning pair
 * mutations to the Web Worker and commits each result to the originating document/weight.
 */
export function useGlyphActions({
  historyRef,
  weightRef,
  activeDocIdRef,
  proofTextRef,
  getWeightProject,
  withWeightProject,
  runOnce,
  commitDocumentState,
}: GlyphActionsDeps) {
  const runWeightMutation = useCallback(
    (buildPayload: (project: FontProject) => EngineWorkerPayload) => {
      const h = historyRef.current;
      if (!h) return;
      const targetDocId = h.present.doc.id;
      const targetWeight = weightRef.current;
      const project = getWeightProject(h.present.doc, targetWeight);
      void runOnce(buildPayload(project)).then((outcome) => {
        if (!outcome.ok || activeDocIdRef.current !== targetDocId) return;
        commitDocumentState((prev) => {
          if (prev.present.doc.id !== targetDocId) return prev;
          const nextDoc = withWeightProject(
            prev.present.doc,
            targetWeight,
            outcome.project,
            proofTextRef.current
          );
          return pushHistory(prev, {
            doc: nextDoc,
            validations: { ...prev.present.validations, [targetWeight]: outcome.validation },
          });
        });
      });
    },
    [
      historyRef,
      weightRef,
      getWeightProject,
      runOnce,
      activeDocIdRef,
      commitDocumentState,
      withWeightProject,
      proofTextRef,
    ]
  );

  const onSaveGlyphContours = useCallback(
    (glyphName: string, contours: Contour[], advanceWidth?: number, preserveOrder = false) =>
      runWeightMutation((project) => ({
        type: 'save-glyph',
        project,
        glyphName,
        contours,
        advanceWidth,
        preserveOrder,
      })),
    [runWeightMutation]
  );

  const onSetSidebearings = useCallback(
    (glyphName: string, leftSideBearing: number, rightSideBearing: number) =>
      runWeightMutation((project) => ({
        type: 'set-sidebearings',
        project,
        glyphName,
        leftSideBearing,
        rightSideBearing,
      })),
    [runWeightMutation]
  );

  const onAutoSpaceGlyph = useCallback(
    (glyphName: string) =>
      runWeightMutation((project) => ({ type: 'auto-space-glyph', project, glyphName })),
    [runWeightMutation]
  );

  const onResetGlyph = useCallback(
    (glyphName: string) =>
      runWeightMutation((project) => ({ type: 'reset-glyph', project, glyphName })),
    [runWeightMutation]
  );

  const onDetachGlyph = useCallback(
    (glyphName: string) =>
      runWeightMutation((project) => ({ type: 'detach-glyph', project, glyphName })),
    [runWeightMutation]
  );

  const onSetKerningPair = useCallback(
    (left: string, right: string, value: number | null) =>
      runWeightMutation((project) => ({ type: 'set-kerning-pair', project, left, right, value })),
    [runWeightMutation]
  );

  return {
    onSaveGlyphContours,
    onSetSidebearings,
    onAutoSpaceGlyph,
    onResetGlyph,
    onDetachGlyph,
    onSetKerningPair,
  };
}
