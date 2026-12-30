/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DesignParams, FontProject, ValidationReport } from '@oim-media/font-studio';
import {
  INITIAL_PARAMS,
  MAX_PROOF_TEXT_LENGTH,
  type StudioDocument,
  type WeightKey,
  unusedGlyphs,
} from './document';
import type { EngineExecutor } from './engine-client';
import type { ExportFamilyInput, ExportFamilyResult } from './export-pipeline';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './history';
import type { DocumentStorage } from './storage';
import { useDocumentActions, type HistorySnapshot } from './useDocumentActions';
import { useDocumentPersistence } from './useDocumentPersistence';
import { useEngineSession, type DragCommitResult } from './useEngineSession';
import { useGlyphActions } from './useGlyphActions';
import { useParamControls } from './useParamControls';

export interface StudioStateOptions {
  storage?: DocumentStorage;
  engineExecutor?: EngineExecutor;
  initialDocument?: StudioDocument;
  autosaveDebounceMs?: number;
  /** While true, the undo keys belong to what covers the document. */
  undoKeysPausedRef?: { readonly current: boolean };
}

const EMPTY_VALIDATION: ValidationReport = { ok: true, errors: [], warnings: [] };

function getWeightProject(doc: StudioDocument, weight: WeightKey): FontProject {
  return weight === 700 && doc.weights[700] ? doc.weights[700] : doc.weights[400];
}

function withWeightProject(
  doc: StudioDocument,
  weight: WeightKey,
  project: FontProject,
  proofText: string
): StudioDocument {
  return {
    ...doc,
    proofText,
    weights: { ...doc.weights, [weight]: project },
    updatedAt: Date.now(),
  };
}

/**
 * Top-level state coordinator combining document persistence, Web Worker engine
 * sessions, parameter drag controls, weight switching, and undo/redo history.
 */
export function useStudioState({
  storage,
  engineExecutor,
  initialDocument,
  autosaveDebounceMs,
  undoKeysPausedRef,
}: StudioStateOptions) {
  const persistence = useDocumentPersistence({ storage, autosaveDebounceMs });

  const [history, setHistory] = useState<HistoryState<HistorySnapshot> | null>(() =>
    initialDocument ? createHistory({ doc: initialDocument, validations: {} }) : null
  );
  const [proofText, setProofText] = useState<string>(
    () => initialDocument?.proofText ?? 'Orilla del mar'
  );
  const [activeWeight, setActiveWeight] = useState<WeightKey>(400);
  const [displayParams, setDisplayParams] = useState<DesignParams>(
    () => initialDocument?.weights[400].params ?? INITIAL_PARAMS
  );

  const historyRef = useRef(history);
  historyRef.current = history;
  const proofTextRef = useRef(proofText);
  proofTextRef.current = proofText;
  const weightRef = useRef(activeWeight);
  weightRef.current = activeWeight;
  const activeDocIdRef = useRef<string | null>(initialDocument?.id ?? null);
  const historyVersionRef = useRef(0);
  const onDragCommitBridgeRef = useRef<(result: DragCommitResult) => void>(() => {});

  const installDocument = useCallback(
    (doc: StudioDocument, validations: Partial<Record<WeightKey, ValidationReport>> = {}) => {
      const next = createHistory({ doc, validations });
      historyRef.current = next;
      setHistory(next);
      proofTextRef.current = doc.proofText;
      setProofText(doc.proofText);
      weightRef.current = 400;
      setActiveWeight(400);
      setDisplayParams(doc.weights[400].params);
    },
    []
  );

  const commitDocumentState = useCallback(
    (updater: (prev: HistoryState<HistorySnapshot>) => HistoryState<HistorySnapshot>) => {
      const prev = historyRef.current;
      if (!prev) return;
      const next = updater(prev);
      if (next === prev) return;
      // Always stamp a fresh updatedAt so undo/redo keeps the most recently edited font first
      const freshDoc: StudioDocument = {
        ...next.present.doc,
        proofText: proofTextRef.current,
        updatedAt: Date.now(),
      };
      const stamped: HistoryState<HistorySnapshot> = {
        ...next,
        present: { ...next.present, doc: freshDoc },
      };
      historyRef.current = stamped;
      historyVersionRef.current += 1;
      setHistory(stamped);
      persistence.scheduleSave(freshDoc);
    },
    [persistence]
  );

  const engine = useEngineSession({
    engineExecutor,
    onDragCommit: (result) => onDragCommitBridgeRef.current(result),
    onEngineError: (job) => {
      if (
        activeDocIdRef.current === job.docId &&
        weightRef.current === job.weight &&
        historyRef.current
      ) {
        setDisplayParams(getWeightProject(historyRef.current.present.doc, job.weight).params);
      }
    },
  });

  const params = useParamControls({
    historyRef,
    weightRef,
    activeDocIdRef,
    proofTextRef,
    historyVersionRef,
    getWeightProject,
    withWeightProject,
    setDisplayParams,
    startDragSession: engine.startDragSession,
    enqueueDragPatch: engine.enqueueDragPatch,
    enqueueSingleCommit: engine.enqueueSingleCommit,
    releaseDragSession: engine.releaseDragSession,
    commitDocumentState,
  });
  const validateInWorker = useCallback(
    (docId: string, weight: WeightKey, project: FontProject) => {
      void engine.runOnce({ type: 'validate', project }).then((outcome) => {
        if (!outcome.ok || activeDocIdRef.current !== docId) return;
        const prev = historyRef.current;
        if (!prev || prev.present.doc.id !== docId) return;
        // Apply it to every step that holds this exact project: the user may have moved on already.
        const apply = (snap: HistorySnapshot): HistorySnapshot =>
          getWeightProject(snap.doc, weight) === project
            ? { ...snap, validations: { ...snap.validations, [weight]: outcome.validation } }
            : snap;
        const next: HistoryState<HistorySnapshot> = {
          past: prev.past.map(apply),
          present: apply(prev.present),
          future: prev.future.map(apply),
        };
        historyRef.current = next;
        setHistory(next);
      });
    },
    [engine]
  );

  onDragCommitBridgeRef.current = (result) => {
    params.handleDragCommit(result);
    if (result.needsValidation) {
      validateInWorker(result.docId, result.weight, result.project);
    }
  };

  const docActions = useDocumentActions({
    initialDocument,
    persistence,
    runOnce: engine.runOnce,
    retryWorker: engine.retryWorker,
    clearError: engine.clearError,
    cancelDocumentSessions: engine.cancelDocumentSessions,
    clearDragMetaForDoc: params.clearDragMetaForDoc,
    activeDocIdRef,
    historyRef,
    proofTextRef,
    historyVersionRef,
    installDocument,
    commitDocumentState,
    validateInWorker,
  });

  const presentDoc = history?.present.doc ?? null;
  const livePreview =
    engine.preview &&
    presentDoc &&
    engine.preview.docId === presentDoc.id &&
    engine.preview.weight === activeWeight
      ? engine.preview
      : null;

  const activeProject = presentDoc
    ? livePreview
      ? livePreview.project
      : getWeightProject(presentDoc, activeWeight)
    : null;

  useEffect(() => {
    if (!presentDoc) return;
    if (params.currentDragSessionIdRef.current === null) {
      setDisplayParams(getWeightProject(presentDoc, activeWeight).params);
    }
  }, [presentDoc, activeWeight, params.currentDragSessionIdRef]);

  const onSelectWeight = useCallback(
    (nextWeight: WeightKey) => {
      const h = historyRef.current;
      if (!h || nextWeight === weightRef.current) return;
      const targetDocId = h.present.doc.id;
      if (nextWeight === 700 && !h.present.doc.weights[700]) {
        void engine
          .runOnce({ type: 'create-bold', regular: h.present.doc.weights[400] })
          .then((outcome) => {
            if (!outcome.ok || activeDocIdRef.current !== targetDocId) return;
            commitDocumentState((prev) => {
              if (prev.present.doc.id !== targetDocId) return prev;
              const nextDoc = withWeightProject(
                prev.present.doc,
                700,
                outcome.project,
                proofTextRef.current
              );
              return pushHistory(prev, {
                doc: nextDoc,
                validations: { ...prev.present.validations, 700: outcome.validation },
              });
            });
            weightRef.current = 700;
            setActiveWeight(700);
          });
        return;
      }
      weightRef.current = nextWeight;
      setActiveWeight(nextWeight);
      engine.clearError();
      if (!h.present.validations[nextWeight]) {
        validateInWorker(targetDocId, nextWeight, getWeightProject(h.present.doc, nextWeight));
      }
    },
    [engine, commitDocumentState, validateInWorker]
  );

  const stepHistory = useCallback(
    (dir: 'undo' | 'redo') => {
      engine.clearError();
      commitDocumentState((prev) => {
        const next = dir === 'undo' ? undoHistory(prev) : redoHistory(prev);
        if (next === prev) return prev;
        const w = next.present.doc.weights[weightRef.current] ? weightRef.current : 400;
        if (w !== weightRef.current) {
          weightRef.current = w;
          setActiveWeight(w);
        }
        return next;
      });
    },
    [engine, commitDocumentState]
  );

  const onUndo = useCallback(() => stepHistory('undo'), [stepHistory]);
  const onRedo = useCallback(() => stepHistory('redo'), [stepHistory]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (undoKeysPausedRef?.current || document.querySelector('[aria-modal="true"]')) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        if (ev.shiftKey) onRedo();
        else onUndo();
      } else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        onRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onUndo, onRedo, undoKeysPausedRef]);

  const onProofTextChange = useCallback(
    (nextText: string) => {
      const clamped = nextText.slice(0, MAX_PROOF_TEXT_LENGTH);
      proofTextRef.current = clamped;
      setProofText(clamped);
      const h = historyRef.current;
      if (!h) return;
      persistence.scheduleSave({ ...h.present.doc, proofText: clamped, updatedAt: Date.now() });
    },
    [persistence]
  );

  const glyphActions = useGlyphActions({
    historyRef,
    weightRef,
    activeDocIdRef,
    proofTextRef,
    getWeightProject,
    withWeightProject,
    enqueueMutation: engine.enqueueMutation,
    commitDocumentState,
  });

  const onExportFamily = useCallback(
    async (input: ExportFamilyInput): Promise<ExportFamilyResult> => {
      const outcome = await engine.runOnce({ type: 'export-family', input });
      if (outcome.ok && outcome.exportResult) {
        return outcome.exportResult;
      }
      return {
        ok: false,
        code: 'export-failed',
        message: outcome.ok ? 'Missing export result' : outcome.failure.message,
      };
    },
    [engine]
  );

  const activeValidation =
    livePreview && !livePreview.needsValidation
      ? livePreview.validation
      : history?.present.validations[activeWeight] ?? EMPTY_VALIDATION;

  const allIssues = useMemo(() => {
    const { errors, warnings } = activeValidation;
    // Errors always show: they stop the export.
    if (!activeProject || warnings.length === 0) return [...errors, ...warnings];
    const unused = unusedGlyphs(activeProject);
    return [...errors, ...warnings.filter((w) => !unused.has(w.glyph))];
  }, [activeValidation, activeProject]);

  const handEditedCount = useMemo(
    () =>
      activeProject ? Object.values(activeProject.glyphs).filter((g) => g.handEdited).length : 0,
    [activeProject]
  );

  return {
    doc: presentDoc,
    proofText,
    activeWeight,
    activeProject,
    displayParams,
    allIssues,
    engineError: engine.engineError,
    handEditedCount,
    savedList: persistence.savedList,
    saveStatus: persistence.saveStatus,
    saveError: persistence.saveError,
    canUndo: history ? canUndo(history) : false,
    canRedo: history ? canRedo(history) : false,
    onParamDragStart: params.onParamDragStart,
    onParamInput: params.onParamInput,
    onParamDragEnd: params.onParamDragEnd,
    onParamCommitSingle: params.onParamCommitSingle,
    onResetParams: params.onResetParams,
    onSelectWeight,
    onUndo,
    onRedo,
    onProofTextChange,
    onExportFamily,
    runApart: engine.runApart,
    ...glyphActions,
    onRetryWorker: engine.retryWorker,
    ...docActions,
  };
}
