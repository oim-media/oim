/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback } from 'react';
import { getKerningValue, type Contour, type FontProject } from '@oim-media/font-studio';
import type { StudioDocument, WeightKey } from './document';
import type { EngineFailure, EngineWorkerPayload, QueuedMutationJob } from './engine-client';
import { pushHistory, type HistoryState } from './history';
import type { HistorySnapshot } from './useDocumentActions';

export interface GlyphMutationResult {
  ok: boolean;
  error?: string;
}

export interface SaveGlyphOptions {
  advanceWidth?: number;
  leftSideBearing?: number;
  rightSideBearing?: number;
  preserveOrder?: boolean;
  coalesceKey?: string;
  onSettled?: (ok: boolean) => void;
}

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
  enqueueMutation: (
    job: Omit<QueuedMutationJob, 'kind' | 'onError'> & { onError?: (failure: EngineFailure) => void }
  ) => void;
  commitDocumentState: (
    updater: (prev: HistoryState<HistorySnapshot>) => HistoryState<HistorySnapshot>
  ) => void;
}

/**
 * Dispatches glyph outline, sidebearing, component-detach, reset, and kerning pair
 * mutations through the shared FIFO worker queue, resolving each job's base project
 * right when it runs and committing strictly to the originating `(docId, weight)`.
 */
export function useGlyphActions({
  historyRef,
  weightRef,
  activeDocIdRef,
  proofTextRef,
  getWeightProject,
  withWeightProject,
  enqueueMutation,
  commitDocumentState,
}: GlyphActionsDeps) {
  const runWeightMutation = useCallback(
    (
      buildPayload: (project: FontProject) => EngineWorkerPayload,
      options?: { coalesceKey?: string; onSettled?: (ok: boolean) => void }
    ): Promise<GlyphMutationResult> => {
      const h = historyRef.current;
      if (!h) {
        options?.onSettled?.(false);
        return Promise.resolve({ ok: false, error: 'No active document' });
      }
      const targetDocId = h.present.doc.id;
      const targetWeight = weightRef.current;

      return new Promise<GlyphMutationResult>((resolve) => {
        let settled = false;
        const finish = (res: GlyphMutationResult) => {
          if (settled) return;
          settled = true;
          options?.onSettled?.(res.ok);
          resolve(res);
        };

        enqueueMutation({
          docId: targetDocId,
          weight: targetWeight,
          coalesceKey: options?.coalesceKey,
          resolveBaseProject: () => {
            if (activeDocIdRef.current !== targetDocId) return null;
            const cur = historyRef.current;
            if (!cur || cur.present.doc.id !== targetDocId) return null;
            return getWeightProject(cur.present.doc, targetWeight);
          },
          buildPayload,
          onSuccess: (project, validation) => {
            if (activeDocIdRef.current !== targetDocId) {
              finish({ ok: false });
              return;
            }
            commitDocumentState((prev) => {
              if (prev.present.doc.id !== targetDocId) return prev;
              const nextDoc = withWeightProject(
                prev.present.doc,
                targetWeight,
                project,
                proofTextRef.current
              );
              return pushHistory(prev, {
                doc: nextDoc,
                validations: { ...prev.present.validations, [targetWeight]: validation },
              });
            });
            finish({ ok: true });
          },
          onError: (failure) => {
            finish({ ok: false, error: failure.message });
          },
          onSettled: (ok) => {
            finish({ ok });
          },
        });
      });
    },
    [
      historyRef,
      weightRef,
      getWeightProject,
      enqueueMutation,
      activeDocIdRef,
      commitDocumentState,
      withWeightProject,
      proofTextRef,
    ]
  );

  const onSaveGlyphContours = useCallback(
    (glyphName: string, contours: Contour[], options?: SaveGlyphOptions) =>
      runWeightMutation(
        (project) => ({
          type: 'save-glyph',
          project,
          glyphName,
          contours,
          ...(options?.advanceWidth !== undefined ? { advanceWidth: options.advanceWidth } : {}),
          ...(options?.leftSideBearing !== undefined
            ? { leftSideBearing: options.leftSideBearing }
            : {}),
          ...(options?.rightSideBearing !== undefined
            ? { rightSideBearing: options.rightSideBearing }
            : {}),
          preserveOrder: options?.preserveOrder ?? false,
        }),
        { coalesceKey: options?.coalesceKey, onSettled: options?.onSettled }
      ),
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

  const onAdjustKerningPair = useCallback(
    (left: string, right: string, delta: number) =>
      runWeightMutation((project) => {
        const current = getKerningValue(project, left, right);
        return { type: 'set-kerning-pair', project, left, right, value: current + delta };
      }),
    [runWeightMutation]
  );

  return {
    onSaveGlyphContours,
    onSetSidebearings,
    onAutoSpaceGlyph,
    onResetGlyph,
    onDetachGlyph,
    onSetKerningPair,
    onAdjustKerningPair,
  };
}
