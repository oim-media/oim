/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { Contour, DesignParams, FontProject, ValidationReport } from '@oim-media/font-studio';
import type { AgentDraft, CompiledAgentDraft } from './agent-draft';
import type { CreateStudioDocumentOptions, StudioDocument, WeightKey } from './document';
import type { EngineWorkerRequest } from './engine.worker';
import type { ExportFamilyInput, ExportFamilyResult } from './export-pipeline';
import {
  createWorkerExecutor,
  type EngineExecutor,
  type WorkerHandle,
  type WorkerLike,
} from './worker-executor';

export { createWorkerExecutor, type EngineExecutor, type WorkerHandle, type WorkerLike };

export type EngineWorkerPayload =
  | {
      type: 'update-params';
      project: FontProject;
      patch: Partial<DesignParams>;
      skipValidation?: boolean;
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
    }
  | {
      type: 'compile-draft';
      draft: AgentDraft;
    }
  | {
      type: 'export-family';
      input: ExportFamilyInput;
    };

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
  exportResult?: ExportFamilyResult;
  agentDraft?: CompiledAgentDraft;
}

export interface EngineErrorResult {
  ok: false;
  failure: EngineFailure;
}

export type EngineOutcome = EngineSuccess | EngineErrorResult;

export interface QueuedParamJob {
  kind: 'param';
  sessionId: number;
  docId: string;
  weight: WeightKey;
  patch: Partial<DesignParams>;
  skipValidation?: boolean;
  resolveBaseProject: () => FontProject | null;
}

export interface QueuedMutationJob {
  kind: 'mutation';
  docId: string;
  weight: WeightKey;
  coalesceKey?: string;
  resolveBaseProject: () => FontProject | null;
  buildPayload: (project: FontProject) => EngineWorkerPayload;
  onSuccess: (project: FontProject, validation: ValidationReport) => void;
  onError: (failure: EngineFailure) => void;
  onSettled?: (ok: boolean) => void;
}

type QueuedJob = QueuedParamJob | QueuedMutationJob;

export interface CoalescedParamCallbacks {
  onSuccess: (job: QueuedParamJob, project: FontProject, validation: ValidationReport) => void;
  onError: (job: QueuedParamJob, failure: EngineFailure) => void;
  onSessionIdle?: (sessionId: number) => void;
}

/**
 * Ordered engine mutation queue shared by parameter drags, glyph edits, and kerning edits:
 * - Processes distinct jobs strictly in FIFO order so back-to-back edits across settings,
 *   glyphs, kerning pairs, or weights never overwrite each other.
 * - Coalesces intermediate patches ONLY within the SAME `sessionId` (or matching `coalesceKey`).
 * - Resolves each job's base project right before execution so every job builds on the
 *   latest committed result of its `(docId, weight)`.
 */
export class ParamUpdateQueue {
  private nextId = 1;
  private inFlight = false;
  private queue: QueuedJob[] = [];
  private activeSessionId: number | null = null;
  private disposed = false;

  constructor(
    private readonly executor: EngineExecutor,
    private readonly callbacks: CoalescedParamCallbacks
  ) {}

  enqueue(job: Omit<QueuedParamJob, 'kind'>): void {
    if (this.disposed) return;
    const entry: QueuedParamJob = { ...job, kind: 'param' };
    const existingIdx = this.queue.findIndex(
      (j) => j.kind === 'param' && j.sessionId === entry.sessionId
    );
    if (existingIdx >= 0) {
      this.queue[existingIdx] = entry;
    } else {
      this.queue.push(entry);
    }
    if (!this.inFlight) {
      void this.drain();
    }
  }

  enqueueMutation(job: Omit<QueuedMutationJob, 'kind'>): void {
    if (this.disposed) return;
    const entry: QueuedMutationJob = { ...job, kind: 'mutation' };
    if (entry.coalesceKey) {
      const existingIdx = this.queue.findIndex(
        (j) => j.kind === 'mutation' && j.coalesceKey === entry.coalesceKey
      );
      if (existingIdx >= 0) {
        const replaced = this.queue[existingIdx] as QueuedMutationJob;
        replaced.onSettled?.(true);
        this.queue[existingIdx] = entry;
        if (!this.inFlight) void this.drain();
        return;
      }
    }
    this.queue.push(entry);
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
        exportResult: res.exportResult,
        agentDraft: res.agentDraft,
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
      this.activeSessionId === sessionId ||
      this.queue.some((j) => j.kind === 'param' && j.sessionId === sessionId)
    );
  }

  cancelDoc(docId: string): void {
    const kept: QueuedJob[] = [];
    for (const j of this.queue) {
      if (j.docId === docId) {
        if (j.kind === 'mutation') j.onSettled?.(false);
      } else {
        kept.push(j);
      }
    }
    this.queue = kept;
  }

  dispose(): void {
    this.disposed = true;
    for (const j of this.queue) {
      if (j.kind === 'mutation') j.onSettled?.(false);
    }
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
          if (job.kind === 'param') {
            this.callbacks.onSessionIdle?.(job.sessionId);
          } else {
            job.onSettled?.(false);
          }
          continue;
        }
        if (job.kind === 'param') {
          this.activeSessionId = job.sessionId;
          const res = await this.executor({
            id: this.nextId++,
            type: 'update-params',
            project: baseProject,
            patch: job.patch,
            ...(job.skipValidation ? { skipValidation: true } : {}),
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
          if (!this.queue.some((j) => j.kind === 'param' && j.sessionId === finishedSession)) {
            this.callbacks.onSessionIdle?.(finishedSession);
          }
        } else {
          const payload = job.buildPayload(baseProject);
          const res = await this.executor({ ...payload, id: this.nextId++ });
          if (this.disposed) break;
          if (res.ok) {
            job.onSuccess(res.project, res.validation);
            job.onSettled?.(true);
          } else {
            job.onError({
              message: res.error,
              failingGlyph: res.failingGlyph,
              workerFailed: res.workerFailed,
            });
            job.onSettled?.(false);
          }
        }
      }
    } finally {
      this.inFlight = false;
      this.activeSessionId = null;
    }
  }
}
