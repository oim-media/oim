/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DesignParams, FontProject, ValidationReport } from '@oim-media/font-studio';
import type { WeightKey } from './document';
import {
  ParamUpdateQueue,
  createWorkerExecutor,
  type EngineExecutor,
  type EngineFailure,
  type EngineOutcome,
  type EngineWorkerPayload,
  type QueuedMutationJob,
  type QueuedParamJob,
  type WorkerHandle,
} from './engine-client';

export interface LivePreview {
  sessionId: number;
  docId: string;
  weight: WeightKey;
  project: FontProject;
  validation: ValidationReport;
  needsValidation?: boolean;
}

export interface DragCommitResult {
  sessionId: number;
  docId: string;
  weight: WeightKey;
  project: FontProject;
  validation: ValidationReport;
  needsValidation?: boolean;
}

export interface EngineSessionOptions {
  engineExecutor?: EngineExecutor;
  onDragCommit: (result: DragCommitResult) => void;
  onEngineError: (job: QueuedParamJob, failure: EngineFailure) => void;
}

/**
 * Owns the Web Worker handle, coalescing drag queue, and live preview state.
 * Keeps in-flight drag results isolated from committed undo history until release + completion.
 */
export function useEngineSession({
  engineExecutor,
  onDragCommit,
  onEngineError,
}: EngineSessionOptions) {
  const [preview, setPreview] = useState<LivePreview | null>(null);
  const [engineError, setEngineError] = useState<EngineFailure | null>(null);

  const onDragCommitRef = useRef(onDragCommit);
  onDragCommitRef.current = onDragCommit;
  const onEngineErrorRef = useRef(onEngineError);
  onEngineErrorRef.current = onEngineError;

  const workerHandleRef = useRef<WorkerHandle | null>(null);
  const queueRef = useRef<ParamUpdateQueue | null>(null);
  const nextSessionIdRef = useRef(1);
  const activeSessionRef = useRef<{
    id: number;
    docId: string;
    weight: WeightKey;
    released: boolean;
    lastResult: DragCommitResult | null;
  } | null>(null);
  const releasedSessionsRef = useRef<
    Map<number, { docId: string; weight: WeightKey; lastResult: DragCommitResult | null }>
  >(new Map());

  const finalizeReleasedSession = useCallback((sessionId: number) => {
    const info = releasedSessionsRef.current.get(sessionId);
    if (!info) return;
    releasedSessionsRef.current.delete(sessionId);
    setPreview((cur) => (cur?.sessionId === sessionId ? null : cur));
    if (info.lastResult) {
      onDragCommitRef.current(info.lastResult);
    }
  }, []);

  if (!queueRef.current) {
    const handle = engineExecutor ? null : createWorkerExecutor();
    workerHandleRef.current = handle;
    const run = engineExecutor ?? handle!.run;
    queueRef.current = new ParamUpdateQueue(run, {
      onSuccess: (job, project, validation) => {
        setEngineError(null);
        const result: DragCommitResult = {
          sessionId: job.sessionId,
          docId: job.docId,
          weight: job.weight,
          project,
          validation,
          needsValidation: Boolean(job.skipValidation),
        };
        if (activeSessionRef.current?.id === job.sessionId) {
          activeSessionRef.current.lastResult = result;
          setPreview(result);
        } else if (releasedSessionsRef.current.has(job.sessionId)) {
          releasedSessionsRef.current.get(job.sessionId)!.lastResult = result;
        }
      },
      onError: (job, failure) => {
        setEngineError(failure);
        if (activeSessionRef.current?.id === job.sessionId) {
          setPreview((cur) => (cur?.sessionId === job.sessionId ? null : cur));
        }
        onEngineErrorRef.current(job, failure);
      },
      onSessionIdle: (sessionId) => {
        if (releasedSessionsRef.current.has(sessionId)) {
          finalizeReleasedSession(sessionId);
        }
      },
    });
  }

  useEffect(() => {
    return () => {
      queueRef.current?.dispose();
      workerHandleRef.current?.dispose();
    };
  }, []);

  const startDragSession = useCallback((docId: string, weight: WeightKey): number => {
    if (
      activeSessionRef.current &&
      activeSessionRef.current.docId === docId &&
      activeSessionRef.current.weight === weight &&
      !activeSessionRef.current.released
    ) {
      return activeSessionRef.current.id;
    }
    const id = nextSessionIdRef.current++;
    activeSessionRef.current = { id, docId, weight, released: false, lastResult: null };
    return id;
  }, []);

  const enqueueDragPatch = useCallback(
    (
      docId: string,
      weight: WeightKey,
      resolveBaseProject: () => FontProject | null,
      patch: Partial<DesignParams>
    ): number => {
      const sessionId = startDragSession(docId, weight);
      queueRef.current!.enqueue({
        sessionId,
        docId,
        weight,
        resolveBaseProject,
        patch,
        skipValidation: true,
      });
      return sessionId;
    },
    [startDragSession]
  );

  const enqueueSingleCommit = useCallback(
    (
      docId: string,
      weight: WeightKey,
      resolveBaseProject: () => FontProject | null,
      patch: Partial<DesignParams>
    ): number => {
      const sessionId = nextSessionIdRef.current++;
      releasedSessionsRef.current.set(sessionId, { docId, weight, lastResult: null });
      queueRef.current!.enqueue({ sessionId, docId, weight, resolveBaseProject, patch });
      return sessionId;
    },
    []
  );

  const releaseDragSession = useCallback(() => {
    const cur = activeSessionRef.current;
    if (!cur) return;
    activeSessionRef.current = null;
    releasedSessionsRef.current.set(cur.id, {
      docId: cur.docId,
      weight: cur.weight,
      lastResult: cur.lastResult,
    });
    if (!queueRef.current!.isSessionBusy(cur.id)) {
      finalizeReleasedSession(cur.id);
    }
  }, [finalizeReleasedSession]);

  const cancelDocumentSessions = useCallback((docId: string) => {
    queueRef.current?.cancelDoc(docId);
    if (activeSessionRef.current?.docId === docId) {
      activeSessionRef.current = null;
    }
    for (const [sid, info] of releasedSessionsRef.current.entries()) {
      if (info.docId === docId) releasedSessionsRef.current.delete(sid);
    }
    setPreview((cur) => (cur?.docId === docId ? null : cur));
  }, []);

  const enqueueMutation = useCallback(
    (job: Omit<QueuedMutationJob, 'kind' | 'onError'> & { onError?: (failure: EngineFailure) => void }) => {
      queueRef.current!.enqueueMutation({
        ...job,
        onSuccess: (project, validation) => {
          setEngineError(null);
          job.onSuccess(project, validation);
        },
        onError: (failure) => {
          setEngineError(failure);
          job.onError?.(failure);
        },
      });
    },
    []
  );

  const runOnce = useCallback(async (payload: EngineWorkerPayload): Promise<EngineOutcome> => {
    const outcome = await queueRef.current!.runOnce(payload);
    if (!outcome.ok) {
      setEngineError(outcome.failure);
    } else if (payload.type !== 'validate') {
      setEngineError(null);
    }
    return outcome;
  }, []);

  /** For work that is not the open document's: its failure is not the document's either. */
  const runApart = useCallback(
    (payload: EngineWorkerPayload): Promise<EngineOutcome> => queueRef.current!.runOnce(payload),
    []
  );

  const retryWorker = useCallback(() => {
    workerHandleRef.current?.retry();
    setEngineError(null);
  }, []);

  const clearError = useCallback(() => setEngineError(null), []);

  return {
    preview,
    engineError,
    startDragSession,
    enqueueDragPatch,
    enqueueSingleCommit,
    releaseDragSession,
    cancelDocumentSessions,
    enqueueMutation,
    runOnce,
    runApart,
    retryWorker,
    clearError,
  };
}
