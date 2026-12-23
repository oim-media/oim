/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  boldParams,
  validateFont,
  type DesignParams,
  type FontProject,
  type ValidationReport,
} from '@oim-media/font-studio';
import {
  INITIAL_PARAMS,
  createStudioDocument,
  sanitizeFamilyName,
  type AdjustableParamKey,
  type StudioDocument,
  type WeightKey,
} from './document';
import {
  ParamUpdateQueue,
  createWorkerExecutor,
  type EngineExecutor,
  type EngineFailure,
} from './engine-client';
import {
  canRedo,
  canUndo,
  commitFromBaseline,
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
  type HistoryState,
} from './history';
import {
  AUTOSAVE_DEBOUNCE_MS,
  createIndexedDbStorage,
  type DocumentStorage,
  type DocumentSummary,
} from './storage';

export interface StudioStateOptions {
  storage?: DocumentStorage;
  engineExecutor?: EngineExecutor;
  initialDocument?: StudioDocument;
  autosaveDebounceMs?: number;
}

function getActiveProject(doc: StudioDocument, weight: WeightKey): FontProject {
  return weight === 700 && doc.weights[700] ? doc.weights[700] : doc.weights[400];
}

function withUpdatedWeight(
  doc: StudioDocument,
  weight: WeightKey,
  project: FontProject
): StudioDocument {
  return {
    ...doc,
    weights: { ...doc.weights, [weight]: project },
    updatedAt: Date.now(),
  };
}

export function useStudioState({
  storage: storageProp,
  engineExecutor,
  initialDocument,
  autosaveDebounceMs = AUTOSAVE_DEBOUNCE_MS,
}: StudioStateOptions) {
  const storageRef = useRef<DocumentStorage | null>(null);
  if (!storageRef.current) {
    storageRef.current = storageProp ?? createIndexedDbStorage();
  }

  const [history, setHistory] = useState<HistoryState<StudioDocument>>(() =>
    createHistory(initialDocument ?? createStudioDocument())
  );
  const [activeWeight, setActiveWeight] = useState<WeightKey>(400);
  const [validation, setValidation] = useState<ValidationReport>(() =>
    validateFont(getActiveProject(history.present, 400))
  );
  const [engineError, setEngineError] = useState<EngineFailure | null>(null);
  const [savedList, setSavedList] = useState<DocumentSummary[]>([]);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(Boolean(initialDocument));

  const doc = history.present;
  const activeProject = getActiveProject(doc, activeWeight);
  const [displayParams, setDisplayParams] = useState<DesignParams>(activeProject.params);

  const docRef = useRef(doc);
  docRef.current = doc;
  const weightRef = useRef(activeWeight);
  weightRef.current = activeWeight;
  const dragBaseDocRef = useRef<StudioDocument | null>(null);
  const dragPatchedRef = useRef<Partial<DesignParams>>({});
  const dragHadSuccessRef = useRef(false);

  useEffect(() => {
    if (!dragBaseDocRef.current) {
      setDisplayParams(activeProject.params);
    }
  }, [activeProject]);

  const queueRef = useRef<ParamUpdateQueue | null>(null);
  useEffect(() => {
    const workerHandle = engineExecutor ? null : createWorkerExecutor();
    const run = engineExecutor ?? workerHandle!.run;
    const queue = new ParamUpdateQueue(run, {
      onSuccess: (nextProject, nextValidation) => {
        dragHadSuccessRef.current = true;
        setEngineError(null);
        setValidation(nextValidation);
        const w = weightRef.current;
        setHistory((prev) => replacePresent(prev, withUpdatedWeight(prev.present, w, nextProject)));
      },
      onError: (failure) => {
        setEngineError(failure);
        setDisplayParams(getActiveProject(docRef.current, weightRef.current).params);
      },
    });
    queueRef.current = queue;
    return () => {
      queue.dispose();
      workerHandle?.dispose();
    };
  }, [engineExecutor]);

  const refreshSavedList = useCallback(async () => {
    try {
      setSavedList(await storageRef.current!.list());
    } catch {
      // Storage errors are surfaced by the save/load handlers
    }
  }, []);

  // Load most recent saved document on mount
  useEffect(() => {
    if (initialDocument) {
      setSavedList([
        {
          id: initialDocument.id,
          family: initialDocument.family,
          updatedAt: initialDocument.updatedAt,
          hasBold: Boolean(initialDocument.weights[700]),
        },
      ]);
      void storageRef.current!.save(initialDocument).then(refreshSavedList).catch(() => {});
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const items = await storageRef.current!.list();
        if (cancelled) return;
        if (items.length > 0) {
          const loaded = await storageRef.current!.get(items[0].id);
          if (!cancelled && loaded && loaded.schemaVersion === 1 && loaded.weights?.[400]) {
            setHistory(createHistory(loaded));
            setActiveWeight(400);
            setValidation(validateFont(loaded.weights[400]));
            setDisplayParams(loaded.weights[400].params);
            setSavedList(items);
            setHydrated(true);
            return;
          }
        }
        await storageRef.current!.save(docRef.current);
        if (!cancelled) {
          await refreshSavedList();
          setHydrated(true);
        }
      } catch (err) {
        if (!cancelled) {
          setSaveStatus('error');
          setSaveError(err instanceof Error ? err.message : String(err));
          setHydrated(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialDocument, refreshSavedList]);

  // Debounced autosave (500 ms after last edit)
  const skipFirstSaveRef = useRef(true);
  useEffect(() => {
    if (!hydrated) return;
    if (skipFirstSaveRef.current) {
      skipFirstSaveRef.current = false;
      return;
    }
    setSaveStatus('saving');
    setSaveError(null);
    const timer = window.setTimeout(() => {
      void storageRef.current!
        .save(doc)
        .then(async () => {
          setSaveStatus('saved');
          setSaveError(null);
          await refreshSavedList();
        })
        .catch((err) => {
          setSaveStatus('error');
          setSaveError(err instanceof Error ? err.message : String(err));
        });
    }, autosaveDebounceMs);
    return () => window.clearTimeout(timer);
  }, [doc, hydrated, autosaveDebounceMs, refreshSavedList]);

  const onParamDragStart = useCallback(() => {
    if (!dragBaseDocRef.current) {
      dragBaseDocRef.current = docRef.current;
      dragPatchedRef.current = {};
      dragHadSuccessRef.current = false;
    }
  }, []);

  const onParamInput = useCallback((key: AdjustableParamKey, value: number) => {
    if (!dragBaseDocRef.current) {
      dragBaseDocRef.current = docRef.current;
      dragPatchedRef.current = {};
      dragHadSuccessRef.current = false;
    }
    dragPatchedRef.current = { ...dragPatchedRef.current, [key]: value };
    const baseProject = getActiveProject(dragBaseDocRef.current, weightRef.current);
    setDisplayParams({ ...baseProject.params, ...dragPatchedRef.current });
    queueRef.current?.enqueue(baseProject, { ...dragPatchedRef.current });
  }, []);

  const onParamDragEnd = useCallback(() => {
    const baseDoc = dragBaseDocRef.current;
    if (!baseDoc) return;
    const queue = queueRef.current;
    void (queue ? queue.whenIdle() : Promise.resolve()).then(() => {
      dragBaseDocRef.current = null;
      dragPatchedRef.current = {};
      if (!dragHadSuccessRef.current) return;
      dragHadSuccessRef.current = false;
      setHistory((prev) => commitFromBaseline(prev, baseDoc, prev.present));
    });
  }, []);

  const commitParamPatch = useCallback((patch: Partial<DesignParams>) => {
    const baseDoc = docRef.current;
    const w = weightRef.current;
    const baseProject = getActiveProject(baseDoc, w);
    setDisplayParams({ ...baseProject.params, ...patch });
    void queueRef.current
      ?.runOnce({ type: 'update-params', project: baseProject, patch })
      .then((outcome) => {
        if (outcome.ok) {
          setEngineError(null);
          setValidation(outcome.validation);
          setHistory((prev) =>
            pushHistory(prev, withUpdatedWeight(baseDoc, w, outcome.project))
          );
        } else {
          setEngineError(outcome.failure);
          setDisplayParams(baseProject.params);
        }
      });
  }, []);

  const onParamCommitSingle = useCallback(
    (key: AdjustableParamKey, value: number) => commitParamPatch({ [key]: value }),
    [commitParamPatch]
  );

  const onResetParams = useCallback(() => {
    const target = weightRef.current === 700 ? boldParams(INITIAL_PARAMS) : INITIAL_PARAMS;
    commitParamPatch(target);
  }, [commitParamPatch]);

  const onSelectWeight = useCallback((nextWeight: WeightKey) => {
    if (nextWeight === weightRef.current) return;
    const currentDoc = docRef.current;
    if (nextWeight === 700 && !currentDoc.weights[700]) {
      void queueRef.current
        ?.runOnce({ type: 'create-bold', regular: currentDoc.weights[400] })
        .then((outcome) => {
          if (outcome.ok) {
            setEngineError(null);
            setValidation(outcome.validation);
            setHistory((prev) =>
              pushHistory(prev, withUpdatedWeight(prev.present, 700, outcome.project))
            );
            setActiveWeight(700);
          } else {
            setEngineError(outcome.failure);
          }
        });
      return;
    }
    setActiveWeight(nextWeight);
    setEngineError(null);
    setValidation(validateFont(getActiveProject(currentDoc, nextWeight)));
  }, []);

  const onUndo = useCallback(() => {
    setEngineError(null);
    setHistory((prev) => {
      const next = undoHistory(prev);
      const w = next.present.weights[weightRef.current] ? weightRef.current : 400;
      if (w !== weightRef.current) setActiveWeight(w);
      setValidation(validateFont(getActiveProject(next.present, w)));
      return next;
    });
  }, []);

  const onRedo = useCallback(() => {
    setEngineError(null);
    setHistory((prev) => {
      const next = redoHistory(prev);
      const w = next.present.weights[weightRef.current] ? weightRef.current : 400;
      if (w !== weightRef.current) setActiveWeight(w);
      setValidation(validateFont(getActiveProject(next.present, w)));
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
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
  }, [onUndo, onRedo]);

  const onSelectDocument = useCallback(async (id: string) => {
    if (id === docRef.current.id) return;
    try {
      const loaded = await storageRef.current!.get(id);
      if (!loaded) return;
      setHistory(createHistory(loaded));
      setActiveWeight(400);
      setEngineError(null);
      setValidation(validateFont(loaded.weights[400]));
    } catch (err) {
      setSaveStatus('error');
      setSaveError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const onCreateDocument = useCallback(() => {
    const nextDoc = createStudioDocument({ family: `Orilla ${savedList.length + 1}` });
    setHistory(createHistory(nextDoc));
    setActiveWeight(400);
    setEngineError(null);
    setValidation(validateFont(nextDoc.weights[400]));
  }, [savedList.length]);

  const onRenameFamily = useCallback((rawName: string) => {
    const family = sanitizeFamilyName(rawName);
    setHistory((prev) => {
      const cur = prev.present;
      const nextWeights: StudioDocument['weights'] = {
        400: { ...cur.weights[400], familyName: family },
        ...(cur.weights[700] ? { 700: { ...cur.weights[700], familyName: family } } : {}),
      };
      return pushHistory(prev, { ...cur, family, weights: nextWeights, updatedAt: Date.now() });
    });
  }, []);

  const onDeleteDocument = useCallback(async (id: string) => {
    try {
      await storageRef.current!.remove(id);
      const remaining = await storageRef.current!.list();
      setSavedList(remaining);
      if (id === docRef.current.id) {
        const nextDoc =
          remaining.length > 0
            ? (await storageRef.current!.get(remaining[0].id)) ?? createStudioDocument()
            : createStudioDocument();
        setHistory(createHistory(nextDoc));
        setActiveWeight(400);
        setValidation(validateFont(nextDoc.weights[400]));
      }
    } catch (err) {
      setSaveStatus('error');
      setSaveError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const onProofTextChange = useCallback((proofText: string) => {
    setHistory((prev) =>
      replacePresent(prev, { ...prev.present, proofText, updatedAt: Date.now() })
    );
  }, []);

  const allIssues = useMemo(
    () => [...validation.errors, ...validation.warnings],
    [validation]
  );

  const handEditedCount = useMemo(
    () => Object.values(activeProject.glyphs).filter((g) => g.handEdited).length,
    [activeProject]
  );

  return {
    doc,
    activeWeight,
    activeProject,
    displayParams,
    allIssues,
    engineError,
    handEditedCount,
    savedList,
    saveStatus,
    saveError,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    onParamDragStart,
    onParamInput,
    onParamDragEnd,
    onParamCommitSingle,
    onResetParams,
    onSelectWeight,
    onUndo,
    onRedo,
    onSelectDocument,
    onCreateDocument,
    onRenameFamily,
    onDeleteDocument,
    onProofTextChange,
  };
}
