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
} from '@oim-media/font-studio';
import {
  INITIAL_PARAMS,
  type AdjustableParamKey,
  type StudioDocument,
  type WeightKey,
} from './document';
import { pushHistory, type HistoryState } from './history';
import type { HistorySnapshot } from './useDocumentActions';
import type { DragCommitResult } from './useEngineSession';

export interface DragSessionMeta {
  docId: string;
  weight: WeightKey;
  baseSnapshot: HistorySnapshot;
  baseProject: FontProject | null;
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
    resolveBaseProject: () => FontProject | null,
    patch: Partial<DesignParams>
  ) => number;
  enqueueSingleCommit: (
    docId: string,
    weight: WeightKey,
    resolveBaseProject: () => FontProject | null,
    patch: Partial<DesignParams>
  ) => number;
  releaseDragSession: () => void;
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
  enqueueSingleCommit,
  releaseDragSession,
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
          // A drag skips validation: keep the last notices until the new ones arrive.
          validations: result.needsValidation
            ? prev.present.validations
            : { ...prev.present.validations, [result.weight]: result.validation },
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
      baseProject: null, // Lazily captured from latest committed weight when the session's first job runs
      baseHistoryVersion: historyVersionRef.current,
      patch: {},
    };
    dragMetaRef.current.set(sid, meta);
    return { sid, meta };
  }, [historyRef, weightRef, startDragSession, historyVersionRef]);

  const onParamDragStart = useCallback(() => {
    ensureDragMeta();
  }, [ensureDragMeta]);

  const onParamInput = useCallback(
    (key: AdjustableParamKey, value: number) => {
      const active = ensureDragMeta();
      if (!active) return;
      active.meta.patch = { ...active.meta.patch, [key]: value };
      const liveCur = historyRef.current
        ? getWeightProject(historyRef.current.present.doc, active.meta.weight).params
        : INITIAL_PARAMS;
      setDisplayParams({ ...liveCur, ...active.meta.patch });
      const { sid, meta } = active;
      enqueueDragPatch(
        meta.docId,
        meta.weight,
        () => {
          if (activeDocIdRef.current !== meta.docId) return null;
          const cur = historyRef.current;
          if (!cur || cur.present.doc.id !== meta.docId) return null;
          // Freeze this session's base project when its first job actually starts running,
          // so it builds on top of any preceding session that just committed!
          if (!meta.baseProject) {
            meta.baseProject = getWeightProject(cur.present.doc, meta.weight);
            meta.baseSnapshot = cur.present;
            meta.baseHistoryVersion = historyVersionRef.current;
          }
          return meta.baseProject;
        },
        { ...meta.patch }
      );
      void sid;
    },
    [ensureDragMeta, historyRef, getWeightProject, setDisplayParams, enqueueDragPatch, activeDocIdRef, historyVersionRef]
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
      const previewParams = getWeightProject(h.present.doc, targetWeight).params;
      setDisplayParams({ ...previewParams, ...patch });
      enqueueSingleCommit(
        targetDocId,
        targetWeight,
        () => {
          if (activeDocIdRef.current !== targetDocId) return null;
          const cur = historyRef.current;
          if (!cur || cur.present.doc.id !== targetDocId) return null;
          return getWeightProject(cur.present.doc, targetWeight);
        },
        patch
      );
    },
    [historyRef, weightRef, getWeightProject, setDisplayParams, enqueueSingleCommit, activeDocIdRef]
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
