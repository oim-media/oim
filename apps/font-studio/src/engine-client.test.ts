/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from 'vitest';
import { createStudioDocument } from './document';
import { createWorkerExecutor, type WorkerLike } from './engine-client';
import { executeEngineRequest, type EngineWorkerRequest } from './engine.worker';

describe('createWorkerExecutor failure and retry recovery', () => {
  it('resolves pending and subsequent requests when worker onerror fires, and recovers on retry', async () => {
    const doc = createStudioDocument({ family: 'Worker Test' });
    let spawnCount = 0;

    const factory = (): WorkerLike => {
      spawnCount += 1;
      const attempt = spawnCount;
      const fake: WorkerLike = {
        onmessage: null,
        onerror: null,
        postMessage(req: EngineWorkerRequest) {
          if (attempt === 1) {
            queueMicrotask(() => {
              fake.onerror?.({ message: 'Failed to load worker script' } as ErrorEvent);
            });
          } else {
            queueMicrotask(() => {
              fake.onmessage?.({ data: executeEngineRequest(req) } as MessageEvent);
            });
          }
        },
        terminate() {},
      };
      return fake;
    };

    const handle = createWorkerExecutor(factory);

    // 1. First request fails when worker crashes on load
    const r1 = await handle.run({
      id: 1,
      type: 'update-params',
      project: doc.weights[400],
      patch: { verticalStem: 104 },
    });
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.workerFailed).toBe(true);
      expect(r1.error).toContain('Failed to load worker script');
    }

    // 2. Subsequent request MUST resolve immediately (not hang forever!) while failed
    const r2 = await handle.run({
      id: 2,
      type: 'update-params',
      project: doc.weights[400],
      patch: { verticalStem: 110 },
    });
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.workerFailed).toBe(true);
    }

    // 3. After retry(), a fresh worker spawns and succeeds
    handle.retry();
    const r3 = await handle.run({
      id: 3,
      type: 'update-params',
      project: doc.weights[400],
      patch: { verticalStem: 110 },
    });
    expect(r3.ok).toBe(true);
    if (r3.ok) {
      expect(r3.project.params.verticalStem).toBe(110);
    }
    expect(spawnCount).toBe(2);

    handle.dispose();
  });
});
