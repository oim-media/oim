/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useRef } from 'react';
import {
  boldParams,
  type DesignParams,
  type FontProject,
  type ValidationReport,
} from '@oim-media/font-studio';
import {
  INITIAL_PARAMS,
  type AdjustableParamKey,
  type StudioDocument,
  type WeightKey,
} from './document';
import type { EngineOutcome, EngineWorkerPayload } from './engine-client';
import { pushHistory, type HistoryState } from './history';
import type { HistorySnapshot } from './useDocumentActions';
import type { DragCommitResult } from './useEngineSession';

export interface DragSessionMeta {
  docId: string;
  weight: WeightKey;
  baseSnapshot: HistorySnapshot;
  baseProject: FontProject;
  baseHistoryVersion: number;
  patch: Partial<DesignParams>;
}

export interface ParamControlsDeps {
  historyRef: React.MutableRefObject<HistoryState<HistorySnapshot> | null>;
  weightRef: React.MutableRefObject<WeightKey>;
  activeDocIdRef: React.MutableRefObject<string | null>;
  proofTextRef: React.MutableRefObject<string>;
  historyVersionRef: React.MutableRefObject<number>;
  getWeightProject: (doc: StudioDocument, weight: WeightKey) => FontProject;
  withWeightProject: (
    doc: StudioDocument,
    weight: WeightKey,
    project: FontProject,
    proofText: string
  ) => StudioDocument;
  setDisplayParams: (params: DesignParams) => void;
  startDragSession: (docId: string, weight: WeightKey) => number;
  enqueueDragPatch: (
    docId: string,
    weight: WeightKey,
    baseProject: FontProject,
    patch: Partial<DesignParams>
  ) => number;
  releaseDragSession: () => void;
  runOnce: (payload: EngineWorkerPayload) => Promise<EngineOutcome>;
  commitDocumentState: (
    updater: (prev: HistoryState<HistorySnapshot>) => HistoryState<HistorySnapshot>
  ) => void;
}

/**
 * Coordinates parameter drag sessions, single-value numeric commits, and resets,
 * tagging every update with its originating `(docId, weight, baseSnapshot)` so
 * concurrent weight switches, doc switches, and undos never corrupt or drop steps.
 */
export function useParamControls({
  historyRef,
  weightRef,
  activeDocIdRef,
  proofTextRef,
  historyVersionRef,
  getWeightProject,
  withWeightProject,
  setDisplayParams,
  startDragSession,
  enqueueDragPatch,
  releaseDragSession,
  runOnce,
  commitDocumentState,
}: ParamControlsDeps) {
  const dragMetaRef = useRef<Map<number, DragSessionMeta>>(new Map());
  const currentDragSessionIdRef = useRef<number | null>(null);

  const clearDragMetaForDoc = useCallback((docId: string) => {
    for (const [sid, meta] of dragMetaRef.current.entries()) {
      if (meta.docId === docId) dragMetaRef.current.delete(sid);
    }
    currentDragSessionIdRef.current = null;
  }, []);

  const handleDragCommit = useCallback(
    (result: DragCommitResult) => {
      const meta = dragMetaRef.current.get(result.sessionId);
      dragMetaRef.current.delete(result.sessionId);
      if (currentDragSessionIdRef.current === result.sessionId) {
        currentDragSessionIdRef.current = null;
      }
      if (activeDocIdRef.current !== result.docId) return;

      commitDocumentState((prev) => {
        if (prev.present.doc.id !== result.docId) return prev;
        const nextDoc = withWeightProject(
          prev.present.doc,
          result.weight,
          result.project,
          proofTextRef.current
        );
        const nextSnap: HistorySnapshot = {
          doc: nextDoc,
          validations: { ...prev.present.validations, [result.weight]: result.validation },
        };
        if (
          meta &&
          meta.baseHistoryVersion !== historyVersionRef.current &&
          meta.baseSnapshot.doc.id === prev.present.doc.id &&
          meta.baseSnapshot !== prev.present
        ) {
          const withBase = pushHistory(prev, meta.baseSnapshot);
          return pushHistory(withBase, nextSnap);
        }
        return pushHistory(prev, nextSnap);
      });
    },
    [activeDocIdRef, commitDocumentState, withWeightProject, proofTextRef, historyVersionRef]
  );

  const ensureDragMeta = useCallback(() => {
    const h = historyRef.current;
    if (!h) return null;
    const w = weightRef.current;
    const docId = h.present.doc.id;
    const existingSid = currentDragSessionIdRef.current;
    const existing = existingSid !== null ? dragMetaRef.current.get(existingSid) : undefined;
    if (existing && existing.docId === docId && existing.weight === w) {
      return { sid: existingSid!, meta: existing };
    }
    const sid = startDragSession(docId, w);
    currentDragSessionIdRef.current = sid;
    const meta: DragSessionMeta = {
      docId,
      weight: w,
      baseSnapshot: h.present,
      baseProject: getWeightProject(h.present.doc, w),
      baseHistoryVersion: historyVersionRef.current,
      patch: {},
    };
    dragMetaRef.current.set(sid, meta);
    return { sid, meta };
  }, [historyRef, weightRef, startDragSession, getWeightProject, historyVersionRef]);

  const onParamDragStart = useCallback(() => {
    ensureDragMeta();
  }, [ensureDragMeta]);

  const onParamInput = useCallback(
    (key: AdjustableParamKey, value: number) => {
      const active = ensureDragMeta();
      if (!active) return;
      active.meta.patch = { ...active.meta.patch, [key]: value };
      setDisplayParams({ ...active.meta.baseProject.params, ...active.meta.patch });
      enqueueDragPatch(
        active.meta.docId,
        active.meta.weight,
        active.meta.baseProject,
        { ...active.meta.patch }
      );
    },
    [ensureDragMeta, setDisplayParams, enqueueDragPatch]
  );

  const onParamDragEnd = useCallback(() => {
    if (currentDragSessionIdRef.current === null) return;
    currentDragSessionIdRef.current = null;
    releaseDragSession();
  }, [releaseDragSession]);

  const commitSinglePatch = useCallback(
    (patch: Partial<DesignParams>) => {
      const h = historyRef.current;
      if (!h) return;
      const targetDocId = h.present.doc.id;
      const targetWeight = weightRef.current;
      const baseProject = getWeightProject(h.present.doc, targetWeight);
      setDisplayParams({ ...baseProject.params, ...patch });
      void runOnce({ type: 'update-params', project: baseProject, patch }).then((outcome) => {
        if (activeDocIdRef.current !== targetDocId) return;
        if (outcome.ok) {
          commitDocumentState((prev) => {
            if (prev.present.doc.id !== targetDocId) return prev;
            const nextDoc = withWeightProject(
              prev.present.doc,
              targetWeight,
              outcome.project,
              proofTextRef.current
            );
            const validations: Partial<Record<WeightKey, ValidationReport>> = {
              ...prev.present.validations,
              [targetWeight]: outcome.validation,
            };
            return pushHistory(prev, { doc: nextDoc, validations });
          });
        } else if (weightRef.current === targetWeight) {
          setDisplayParams(baseProject.params);
        }
      });
    },
    [
      historyRef,
      weightRef,
      getWeightProject,
      setDisplayParams,
      runOnce,
      activeDocIdRef,
      commitDocumentState,
      withWeightProject,
      proofTextRef,
    ]
  );

  const onParamCommitSingle = useCallback(
    (key: AdjustableParamKey, value: number) => commitSinglePatch({ [key]: value }),
    [commitSinglePatch]
  );

  const onResetParams = useCallback(() => {
    const target = weightRef.current === 700 ? boldParams(INITIAL_PARAMS) : INITIAL_PARAMS;
    commitSinglePatch(target);
  }, [weightRef, commitSinglePatch]);

  return {
    currentDragSessionIdRef,
    clearDragMetaForDoc,
    handleDragCommit,
    onParamDragStart,
    onParamInput,
    onParamDragEnd,
    onParamCommitSingle,
    onResetParams,
  };
}
