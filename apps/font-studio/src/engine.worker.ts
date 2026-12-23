/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  updateDesignParams,
  validateFont,
  type DesignParams,
  type FontProject,
  type ValidationReport,
} from '@oim-media/font-studio';
import {
  createBoldProjectFromRegular,
  createStudioDocument,
  extractFailingGlyph,
  type CreateStudioDocumentOptions,
  type StudioDocument,
} from './document';

export type EngineWorkerRequest =
  | {
      id: number;
      type: 'update-params';
      project: FontProject;
      patch: Partial<DesignParams>;
    }
  | {
      id: number;
      type: 'validate';
      project: FontProject;
    }
  | {
      id: number;
      type: 'create-bold';
      regular: FontProject;
    }
  | {
      id: number;
      type: 'create-document';
      options?: CreateStudioDocumentOptions;
    };

export type EngineWorkerResponse =
  | {
      id: number;
      ok: true;
      project: FontProject;
      validation: ValidationReport;
      document?: StudioDocument;
    }
  | {
      id: number;
      ok: false;
      error: string;
      failingGlyph: string | null;
      workerFailed?: boolean;
    };

export function executeEngineRequest(req: EngineWorkerRequest): EngineWorkerResponse {
  try {
    if (req.type === 'create-document') {
      const document = createStudioDocument(req.options);
      const validation = validateFont(document.weights[400]);
      return { id: req.id, ok: true, project: document.weights[400], validation, document };
    }
    if (req.type === 'update-params') {
      const project = updateDesignParams(req.project, req.patch);
      const validation = validateFont(project);
      return { id: req.id, ok: true, project, validation };
    }
    if (req.type === 'create-bold') {
      const project = createBoldProjectFromRegular(req.regular);
      const validation = validateFont(project);
      return { id: req.id, ok: true, project, validation };
    }
    const validation = validateFont(req.project);
    return { id: req.id, ok: true, project: req.project, validation };
  } catch (err) {
    return {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      failingGlyph: extractFailingGlyph(err),
    };
  }
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<EngineWorkerRequest>) => void) | null;
  postMessage: (msg: EngineWorkerResponse) => void;
};

if (typeof workerScope.postMessage === 'function' && typeof window === 'undefined') {
  workerScope.onmessage = (ev: MessageEvent<EngineWorkerRequest>) => {
    workerScope.postMessage(executeEngineRequest(ev.data));
  };
}
