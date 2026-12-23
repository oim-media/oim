/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { Contour, DesignParams, FontProject, ValidationReport } from '@oim-media/font-studio';
import type { CreateStudioDocumentOptions, StudioDocument, WeightKey } from './document';
import {
  executeEngineRequest,
  type EngineWorkerRequest,
  type EngineWorkerResponse,
} from './engine.worker';

export type EngineWorkerPayload =
  | {
      type: 'update-params';
      project: FontProject;
      patch: Partial<DesignParams>;
    }
  | {
      type: 'validate';
      project: FontProject;
    }
  | {
      type: 'create-bold';
      regular: FontProject;
    }
  | {
      type: 'create-document';
      options?: CreateStudioDocumentOptions;
    }
  | {
      type: 'save-glyph';
      project: FontProject;
      glyphName: string;
      contours: Contour[];
      advanceWidth?: number;
      leftSideBearing?: number;
      rightSideBearing?: number;
      preserveOrder?: boolean;
    }
  | {
      type: 'set-sidebearings';
      project: FontProject;
      glyphName: string;
      leftSideBearing?: number;
      rightSideBearing?: number;
    }
  | {
      type: 'auto-space-glyph';
      project: FontProject;
      glyphName: string;
    }
  | {
      type: 'reset-glyph';
      project: FontProject;
      glyphName: string;
    }
  | {
      type: 'detach-glyph';
      project: FontProject;
      glyphName: string;
    }
  | {
      type: 'set-kerning-pair';
      project: FontProject;
      left: string;
      right: string;
      value: number | null;
    };

export type EngineExecutor = (req: EngineWorkerRequest) => Promise<EngineWorkerResponse>;

export interface WorkerLike {
  onmessage: ((ev: MessageEvent<EngineWorkerResponse>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage: (msg: EngineWorkerRequest) => void;
  terminate: () => void;
}

export interface EngineFailure {
  message: string;
  failingGlyph: string | null;
  workerFailed?: boolean;
}

export interface EngineSuccess {
  ok: true;
  project: FontProject;
  validation: ValidationReport;
  document?: StudioDocument;
}

export interface EngineErrorResult {
  ok: false;
  failure: EngineFailure;
}

export type EngineOutcome = EngineSuccess | EngineErrorResult;

export interface WorkerHandle {
  run: EngineExecutor;
  retry: () => void;
  dispose: () => void;
}

/**
 * Create a resilient executor backed by the stateless Web Worker in browsers.
 * If the worker fails to load or crashes, pending AND subsequent calls resolve immediately
 * with `workerFailed: true` (never hanging), and `retry()` spawns a fresh worker.
 */
export function createWorkerExecutor(
  workerFactory?: () => WorkerLike
): WorkerHandle {
  const canSpawn = Boolean(workerFactory) || typeof Worker !== 'undefined';
  if (!canSpawn) {
    return {
      run: (req) => Promise.resolve(executeEngineRequest(req)),
      retry: () => {},
      dispose: () => {},
    };
  }

  const spawn = (): WorkerLike =>
    workerFactory
      ? workerFactory()
      : new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });

  let worker: WorkerLike | null = null;
  let failedMessage: string | null = null;
  let disposed = false;
  const pending = new Map<number, (res: EngineWorkerResponse) => void>();

  const failWorker = (message: string) => {
    failedMessage = message;
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // Ignore termination error on broken worker
      }
      worker = null;
    }
    for (const [id, resolve] of pending.entries()) {
      pending.delete(id);
      resolve({ id, ok: false, error: message, failingGlyph: null, workerFailed: true });
    }
  };

  const ensureWorker = (): WorkerLike | null => {
    if (disposed || failedMessage !== null) return null;
    if (worker) return worker;
    try {
      const w = spawn();
      w.onmessage = (ev: MessageEvent<EngineWorkerResponse>) => {
        const resolve = pending.get(ev.data.id);
        if (resolve) {
          pending.delete(ev.data.id);
          resolve(ev.data);
        }
      };
      w.onerror = (ev: ErrorEvent) => {
        const msg = ev?.message || 'Font engine worker failed to load';
        failWorker(msg);
      };
      worker = w;
      return w;
    } catch (err) {
      failWorker(err instanceof Error ? err.message : 'Font engine worker failed to start');
      return null;
    }
  };

  return {
    run: (req) => {
      if (disposed) {
        return Promise.resolve({
          id: req.id,
          ok: false,
          error: 'Font engine worker disposed',
          failingGlyph: null,
          workerFailed: true,
        });
      }
      if (failedMessage !== null) {
        return Promise.resolve({
          id: req.id,
          ok: false,
          error: failedMessage,
          failingGlyph: null,
          workerFailed: true,
        });
      }
      const w = ensureWorker();
      if (!w) {
        return Promise.resolve({
          id: req.id,
          ok: false,
          error: failedMessage ?? 'Font engine worker unavailable',
          failingGlyph: null,
          workerFailed: true,
        });
      }
      return new Promise<EngineWorkerResponse>((resolve) => {
        pending.set(req.id, resolve);
        try {
          w.postMessage(req);
        } catch (err) {
          pending.delete(req.id);
          const msg = err instanceof Error ? err.message : 'Failed to message font engine worker';
          failWorker(msg);
          resolve({ id: req.id, ok: false, error: msg, failingGlyph: null, workerFailed: true });
        }
      });
    },
    retry: () => {
      if (disposed) return;
      failedMessage = null;
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // Ignore
        }
        worker = null;
      }
    },
    dispose: () => {
      disposed = true;
      for (const [id, resolve] of pending.entries()) {
        pending.delete(id);
        resolve({
          id,
          ok: false,
          error: 'Font engine worker disposed',
          failingGlyph: null,
          workerFailed: true,
        });
      }
      if (worker) {
        worker.terminate();
        worker = null;
      }
    },
  };
}

export interface QueuedParamJob {
  sessionId: number;
  docId: string;
  weight: WeightKey;
  patch: Partial<DesignParams>;
  resolveBaseProject: () => FontProject | null;
}

export interface CoalescedParamCallbacks {
  onSuccess: (job: QueuedParamJob, project: FontProject, validation: ValidationReport) => void;
  onError: (job: QueuedParamJob, failure: EngineFailure) => void;
  onSessionIdle?: (sessionId: number) => void;
}

/**
 * Ordered parameter update queue:
 * - Processes distinct sessions strictly in FIFO order so consecutive edits (or edits
 *   on another weight) never overwrite each other.
 * - Coalesces intermediate patches ONLY within the SAME `sessionId`.
 * - Resolves each job's base project right before execution so every job builds on the
 *   latest committed result of its `(docId, weight)`.
 */
export class ParamUpdateQueue {
  private nextId = 1;
  private inFlight = false;
  private queue: QueuedParamJob[] = [];
  private activeSessionId: number | null = null;
  private disposed = false;

  constructor(
    private readonly executor: EngineExecutor,
    private readonly callbacks: CoalescedParamCallbacks
  ) {}

  enqueue(job: QueuedParamJob): void {
    if (this.disposed) return;
    const existingIdx = this.queue.findIndex((j) => j.sessionId === job.sessionId);
    if (existingIdx >= 0) {
      this.queue[existingIdx] = job;
    } else {
      this.queue.push(job);
    }
    if (!this.inFlight) {
      void this.drain();
    }
  }

  async runOnce(req: EngineWorkerPayload): Promise<EngineOutcome> {
    const full: EngineWorkerRequest = { ...req, id: this.nextId++ };
    const res = await this.executor(full);
    if (res.ok) {
      return {
        ok: true,
        project: res.project,
        validation: res.validation,
        document: res.document,
      };
    }
    return {
      ok: false,
      failure: {
        message: res.error,
        failingGlyph: res.failingGlyph,
        workerFailed: res.workerFailed,
      },
    };
  }

  isSessionBusy(sessionId: number): boolean {
    return (
      this.activeSessionId === sessionId || this.queue.some((j) => j.sessionId === sessionId)
    );
  }

  cancelDoc(docId: string): void {
    this.queue = this.queue.filter((j) => j.docId !== docId);
  }

  dispose(): void {
    this.disposed = true;
    this.queue = [];
    this.activeSessionId = null;
  }

  private async drain(): Promise<void> {
    this.inFlight = true;
    try {
      while (this.queue.length > 0 && !this.disposed) {
        const job = this.queue.shift()!;
        const baseProject = job.resolveBaseProject();
        if (!baseProject) {
          this.callbacks.onSessionIdle?.(job.sessionId);
          continue;
        }
        this.activeSessionId = job.sessionId;
        const res = await this.executor({
          id: this.nextId++,
          type: 'update-params',
          project: baseProject,
          patch: job.patch,
        });
        if (this.disposed) break;
        if (res.ok) {
          this.callbacks.onSuccess(job, res.project, res.validation);
        } else {
          this.callbacks.onError(job, {
            message: res.error,
            failingGlyph: res.failingGlyph,
            workerFailed: res.workerFailed,
          });
        }
        const finishedSession = job.sessionId;
        this.activeSessionId = null;
        if (!this.queue.some((j) => j.sessionId === finishedSession)) {
          this.callbacks.onSessionIdle?.(finishedSession);
        }
      }
    } finally {
      this.inFlight = false;
      this.activeSessionId = null;
    }
  }
}
