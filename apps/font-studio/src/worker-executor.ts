/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { EngineWorkerRequest, EngineWorkerResponse } from './engine.worker';

export type EngineExecutor = (req: EngineWorkerRequest) => Promise<EngineWorkerResponse>;

export interface WorkerLike {
  onmessage: ((ev: MessageEvent<EngineWorkerResponse>) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  postMessage: (msg: EngineWorkerRequest) => void;
  terminate: () => void;
}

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
export function createWorkerExecutor(workerFactory?: () => WorkerLike): WorkerHandle {
  const canSpawn = Boolean(workerFactory) || typeof Worker !== 'undefined';
  if (!canSpawn) {
    return {
      run: async (req) => {
        const { executeEngineRequestAsync } = await import('./engine.worker');
        return executeEngineRequestAsync(req);
      },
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
