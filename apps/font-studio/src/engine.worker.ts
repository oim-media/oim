/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  autoKernProject,
  autoSpaceProject,
  computeContoursBBox,
  refreshLettersFromN,
  resetGlyph,
  resolveGlyphContours,
  setCustomGlyph,
  setGlyphSidebearings,
  setKerningPair,
  updateDesignParams,
  validateFont,
  type Contour,
  type DesignParams,
  type FontProject,
  type ValidationReport,
} from '@oim-media/font-studio';
import { compileAgentDraft, type AgentDraft, type CompiledAgentDraft } from './agent-draft';
import {
  createBoldProjectFromRegular,
  createStudioDocument,
  extractFailingGlyph,
  type CreateStudioDocumentOptions,
  type StudioDocument,
} from './document';
import {
  exportFamily,
  type ExportFamilyInput,
  type ExportFamilyResult,
} from './export-pipeline';

export type EngineWorkerRequest =
  | {
      id: number;
      type: 'update-params';
      project: FontProject;
      patch: Partial<DesignParams>;
      skipValidation?: boolean;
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
    }
  | {
      id: number;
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
      id: number;
      type: 'set-sidebearings';
      project: FontProject;
      glyphName: string;
      leftSideBearing?: number;
      rightSideBearing?: number;
    }
  | {
      id: number;
      type: 'auto-space-glyph';
      project: FontProject;
      glyphName: string;
    }
  | {
      id: number;
      type: 'reset-glyph';
      project: FontProject;
      glyphName: string;
    }
  | {
      id: number;
      type: 'detach-glyph';
      project: FontProject;
      glyphName: string;
    }
  | {
      id: number;
      type: 'set-kerning-pair';
      project: FontProject;
      left: string;
      right: string;
      value: number | null;
    }
  | {
      id: number;
      type: 'compile-draft';
      draft: AgentDraft;
    }
  | {
      id: number;
      type: 'export-family';
      input: ExportFamilyInput;
    };

export type EngineWorkerResponse =
  | {
      id: number;
      ok: true;
      project: FontProject;
      validation: ValidationReport;
      document?: StudioDocument;
      exportResult?: ExportFamilyResult;
      agentDraft?: CompiledAgentDraft;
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
    if (req.type === 'compile-draft') {
      const agentDraft = compileAgentDraft(req.draft);
      const project = agentDraft.document.weights[400];
      return { id: req.id, ok: true, project, validation: validateFont(project), agentDraft };
    }
    if (req.type === 'update-params') {
      const project = updateDesignParams(req.project, req.patch);
      const validation = req.skipValidation
        ? { ok: true, errors: [], warnings: [] }
        : validateFont(project);
      return { id: req.id, ok: true, project, validation };
    }
    if (req.type === 'create-bold') {
      const project = createBoldProjectFromRegular(req.regular);
      const validation = validateFont(project);
      return { id: req.id, ok: true, project, validation };
    }
    if (req.type === 'save-glyph') {
      const next = structuredClone(req.project);
      if (req.preserveOrder) {
        const existing = next.glyphs[req.glyphName];
        const box = computeContoursBBox(req.contours);
        const lsb = req.leftSideBearing ?? (box ? Math.round(box.minX) : 0);
        const adv =
          req.advanceWidth ??
          (box ? Math.round(box.maxX + Math.max(20, lsb)) : existing?.advanceWidth ?? 500);
        const rsb = req.rightSideBearing ?? (box ? Math.round(adv - box.maxX) : 0);
        next.glyphs[req.glyphName] = {
          name: req.glyphName,
          codepoints: existing?.codepoints ?? [],
          contours: req.contours,
          ...(existing?.anchors ? { anchors: existing.anchors } : {}),
          advanceWidth: adv,
          leftSideBearing: lsb,
          rightSideBearing: rsb,
          handEdited: true,
        };
        next.history.push({ op: 'edit-glyph', target: req.glyphName });
        if (req.glyphName === 'n') refreshLettersFromN(next);
      } else {
        setCustomGlyph(next, req.glyphName, req.contours, {
          ...(req.advanceWidth !== undefined ? { advanceWidth: req.advanceWidth } : {}),
          ...(req.leftSideBearing !== undefined ? { leftSideBearing: req.leftSideBearing } : {}),
          ...(req.rightSideBearing !== undefined ? { rightSideBearing: req.rightSideBearing } : {}),
        });
      }
      autoSpaceProject(next, { respectHandEdited: true });
      autoKernProject(next);
      const validation = validateFont(next);
      return { id: req.id, ok: true, project: next, validation };
    }
    if (req.type === 'set-sidebearings') {
      const next = structuredClone(req.project);
      setGlyphSidebearings(next, req.glyphName, {
        ...(req.leftSideBearing !== undefined ? { leftSideBearing: req.leftSideBearing } : {}),
        ...(req.rightSideBearing !== undefined ? { rightSideBearing: req.rightSideBearing } : {}),
      });
      autoKernProject(next);
      const validation = validateFont(next);
      return { id: req.id, ok: true, project: next, validation };
    }
    if (req.type === 'auto-space-glyph') {
      const next = structuredClone(req.project);
      const g = next.glyphs[req.glyphName];
      if (!g) throw new Error(`Glyph "${req.glyphName}" not found`);
      const wasHandEdited = g.handEdited;
      g.handEdited = false;
      autoSpaceProject(next, { respectHandEdited: true });
      g.handEdited = wasHandEdited;
      autoKernProject(next);
      const validation = validateFont(next);
      return { id: req.id, ok: true, project: next, validation };
    }
    if (req.type === 'reset-glyph') {
      const next = resetGlyph(req.project, req.glyphName);
      const validation = validateFont(next);
      return { id: req.id, ok: true, project: next, validation };
    }
    if (req.type === 'detach-glyph') {
      const next = structuredClone(req.project);
      const existing = next.glyphs[req.glyphName];
      if (!existing) throw new Error(`Glyph "${req.glyphName}" not found`);
      const resolved = resolveGlyphContours(next, req.glyphName);
      const box = computeContoursBBox(resolved);
      next.glyphs[req.glyphName] = {
        name: existing.name,
        codepoints: [...existing.codepoints],
        contours: resolved,
        ...(existing.anchors ? { anchors: existing.anchors } : {}),
        advanceWidth: existing.advanceWidth,
        leftSideBearing: box ? Math.round(box.minX) : existing.leftSideBearing,
        rightSideBearing: box ? Math.round(existing.advanceWidth - box.maxX) : existing.rightSideBearing,
        handEdited: true,
      };
      next.history.push({ op: 'detach-glyph', target: req.glyphName });
      const validation = validateFont(next);
      return { id: req.id, ok: true, project: next, validation };
    }
    if (req.type === 'set-kerning-pair') {
      const next = structuredClone(req.project);
      setKerningPair(next, req.left, req.right, req.value);
      const validation = validateFont(next);
      return { id: req.id, ok: true, project: next, validation };
    }
    if (req.type === 'export-family') {
      throw new Error('export-family must be executed via executeEngineRequestAsync');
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

export async function executeEngineRequestAsync(
  req: EngineWorkerRequest
): Promise<EngineWorkerResponse> {
  if (req.type === 'export-family') {
    const exportResult = await exportFamily(req.input);
    return {
      id: req.id,
      ok: true,
      project: req.input.regular,
      validation: { ok: true, errors: [], warnings: [] },
      exportResult,
    };
  }
  return executeEngineRequest(req);
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<EngineWorkerRequest>) => void) | null;
  postMessage: (msg: EngineWorkerResponse) => void;
};

if (typeof workerScope.postMessage === 'function' && typeof window === 'undefined') {
  workerScope.onmessage = (ev: MessageEvent<EngineWorkerRequest>) => {
    void executeEngineRequestAsync(ev.data).then((res) => workerScope.postMessage(res));
  };
}
