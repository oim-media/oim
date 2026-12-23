/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { DesignParams, FontProject, ValidationReport } from '@oim-media/font-studio';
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
    };

export type EngineExecutor = (req: EngineWorkerRequest) => Promise<EngineWorkerResponse>;

export interface EngineFailure {
  message: string;
  failingGlyph: string | null;
}

export interface EngineSuccess {
  ok: true;
  project: FontProject;
  validation: ValidationReport;
}

export interface EngineErrorResult {
  ok: false;
  failure: EngineFailure;
}

export type EngineOutcome = EngineSuccess | EngineErrorResult;

/**
 * Create an executor backed by the stateless Web Worker in browsers,
 * falling back to an async microtask executor when Worker is unavailable (e.g. unit tests).
 */
export function createWorkerExecutor(): {
  run: EngineExecutor;
  dispose: () => void;
} {
  if (typeof Worker === 'undefined') {
    return {
      run: (req) => Promise.resolve(executeEngineRequest(req)),
      dispose: () => {},
    };
  }

  const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), {
    type: 'module',
  });
  const pending = new Map<number, (res: EngineWorkerResponse) => void>();

  worker.onmessage = (ev: MessageEvent<EngineWorkerResponse>) => {
    const resolve = pending.get(ev.data.id);
    if (resolve) {
      pending.delete(ev.data.id);
      resolve(ev.data);
    }
  };

  worker.onerror = (ev: ErrorEvent) => {
    const message = ev.message || 'Font engine worker failed';
    for (const [id, resolve] of pending.entries()) {
      pending.delete(id);
      resolve({ id, ok: false, error: message, failingGlyph: null });
    }
  };

  return {
    run: (req) =>
      new Promise<EngineWorkerResponse>((resolve) => {
        pending.set(req.id, resolve);
        worker.postMessage(req);
      }),
    dispose: () => {
      pending.clear();
      worker.terminate();
    },
  };
}

export interface CoalescedParamCallbacks {
  onSuccess: (project: FontProject, validation: ValidationReport, patch: Partial<DesignParams>) => void;
  onError: (failure: EngineFailure) => void;
  onIdle?: () => void;
}

/**
 * Coalescing parameter update queue for live slider dragging:
 * - Always starts from `baseProject` (the project at drag start) so values never drift.
 * - While the worker is busy, drops intermediate queued patches and computes ONLY the latest one.
 * - On engine error, calls `onError` with the failing glyph and never replaces the last valid font.
 */
export class ParamUpdateQueue {
  private nextId = 1;
  private inFlight = false;
  private latestJob: { baseProject: FontProject; patch: Partial<DesignParams> } | null = null;
  private idleResolvers: Array<() => void> = [];
  private disposed = false;

  constructor(
    private readonly executor: EngineExecutor,
    private readonly callbacks: CoalescedParamCallbacks
  ) {}

  enqueue(baseProject: FontProject, patch: Partial<DesignParams>): void {
    if (this.disposed) return;
    this.latestJob = { baseProject, patch };
    if (!this.inFlight) {
      void this.drain();
    }
  }

  async runOnce(req: EngineWorkerPayload): Promise<EngineOutcome> {
    const full: EngineWorkerRequest = { ...req, id: this.nextId++ };
    const res = await this.executor(full);
    if (res.ok) {
      return { ok: true, project: res.project, validation: res.validation };
    }
    return { ok: false, failure: { message: res.error, failingGlyph: res.failingGlyph } };
  }

  whenIdle(): Promise<void> {
    if (!this.inFlight && !this.latestJob) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.idleResolvers.push(resolve);
    });
  }

  clearPending(): void {
    this.latestJob = null;
  }

  dispose(): void {
    this.disposed = true;
    this.latestJob = null;
    for (const r of this.idleResolvers.splice(0)) r();
  }

  private async drain(): Promise<void> {
    this.inFlight = true;
    try {
      while (this.latestJob && !this.disposed) {
        const job = this.latestJob;
        this.latestJob = null;
        const res = await this.executor({
          id: this.nextId++,
          type: 'update-params',
          project: job.baseProject,
          patch: job.patch,
        });
        if (this.disposed) break;
        if (res.ok) {
          this.callbacks.onSuccess(res.project, res.validation, job.patch);
        } else {
          this.callbacks.onError({
            message: res.error,
            failingGlyph: res.failingGlyph,
          });
        }
      }
    } finally {
      this.inFlight = false;
      this.callbacks.onIdle?.();
      for (const r of this.idleResolvers.splice(0)) r();
    }
  }
}
