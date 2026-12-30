/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useRef } from 'react';
import type { FontProject, LicenseChoice, ValidationReport } from '@oim-media/font-studio';
import {
  MAX_AUTHOR_LENGTH,
  createDocumentId,
  makeUniqueFamilyName,
  sanitizeFamilyName,
  type StudioDocument,
  type WeightKey,
} from './document';
import type { EngineOutcome, EngineWorkerPayload } from './engine-client';
import { createHistory, pushHistory, type HistoryState } from './history';
import { parseStudioDocumentFile } from './project-file';
import type { PersistenceController } from './useDocumentPersistence';

export interface HistorySnapshot {
  doc: StudioDocument;
  validations: Partial<Record<WeightKey, ValidationReport>>;
}

export interface DocumentActionsDeps {
  initialDocument?: StudioDocument;
  persistence: PersistenceController;
  runOnce: (payload: EngineWorkerPayload) => Promise<EngineOutcome>;
  retryWorker: () => void;
  clearError: () => void;
  cancelDocumentSessions: (docId: string) => void;
  clearDragMetaForDoc: (docId: string) => void;
  activeDocIdRef: React.MutableRefObject<string | null>;
  historyRef: React.MutableRefObject<HistoryState<HistorySnapshot> | null>;
  proofTextRef: React.MutableRefObject<string>;
  historyVersionRef: React.MutableRefObject<number>;
  installDocument: (doc: StudioDocument, validations?: Partial<Record<WeightKey, ValidationReport>>) => void;
  commitDocumentState: (
    updater: (prev: HistoryState<HistorySnapshot>) => HistoryState<HistorySnapshot>
  ) => void;
  validateInWorker: (docId: string, weight: WeightKey, project: FontProject) => void;
}

/**
 * Handles document lifecycle operations (initial boot hydration, open, create,
 * rename, delete) while flushing pending saves and detaching in-flight worker jobs
 * before switching documents.
 */
export function useDocumentActions({
  initialDocument,
  persistence,
  runOnce,
  retryWorker,
  clearError,
  cancelDocumentSessions,
  clearDragMetaForDoc,
  activeDocIdRef,
  historyRef,
  proofTextRef,
  historyVersionRef,
  installDocument,
  commitDocumentState,
  validateInWorker,
}: DocumentActionsDeps) {
  const docGenRef = useRef(0);

  const flushAndDetachCurrentDoc = useCallback(() => {
    const curId = activeDocIdRef.current;
    if (curId) {
      cancelDocumentSessions(curId);
      clearDragMetaForDoc(curId);
    }
    void persistence.flushPendingSave();
  }, [activeDocIdRef, cancelDocumentSessions, clearDragMetaForDoc, persistence]);

  const bootStudio = useCallback(() => {
    const myGen = ++docGenRef.current;

    if (initialDocument) {
      activeDocIdRef.current = initialDocument.id;
      void persistence.saveNow(initialDocument);
      validateInWorker(initialDocument.id, 400, initialDocument.weights[400]);
      return;
    }

    void (async () => {
      const items = await persistence.refreshList();
      if (docGenRef.current !== myGen) return;
      if (items.length > 0) {
        try {
          const loaded = await persistence.storage.get(items[0].id);
          if (docGenRef.current !== myGen) return;
          if (loaded && loaded.schemaVersion === 1 && loaded.weights?.[400]) {
            activeDocIdRef.current = loaded.id;
            historyVersionRef.current = 0;
            installDocument(loaded, {});
            validateInWorker(loaded.id, 400, loaded.weights[400]);
            return;
          }
        } catch (err) {
          persistence.reportError(err);
        }
      }
      const outcome = await runOnce({ type: 'create-document' });
      if (docGenRef.current !== myGen) return;
      if (outcome.ok && outcome.document) {
        const fresh = outcome.document;
        activeDocIdRef.current = fresh.id;
        historyVersionRef.current = 0;
        installDocument(fresh, { 400: outcome.validation });
        void persistence.saveNow(fresh);
      }
    })();
  }, [
    initialDocument,
    activeDocIdRef,
    historyVersionRef,
    persistence,
    installDocument,
    validateInWorker,
    runOnce,
  ]);

  const initStartedRef = useRef(false);
  useEffect(() => {
    if (initStartedRef.current) return;
    initStartedRef.current = true;
    bootStudio();
  }, [bootStudio]);

  const onRetryBoot = useCallback(() => {
    retryWorker();
    bootStudio();
  }, [retryWorker, bootStudio]);

  const onSelectDocument = useCallback(
    async (id: string) => {
      if (id === activeDocIdRef.current) return;
      const myGen = ++docGenRef.current;
      try {
        const loaded = await persistence.storage.get(id);
        if (docGenRef.current !== myGen) return;
        if (!loaded || loaded.schemaVersion !== 1 || !loaded.weights?.[400]) {
          persistence.reportError(new Error('No se pudo abrir la fuente seleccionada.'));
          await persistence.refreshList();
          return;
        }
        // Only detach and switch once the target document is confirmed loaded
        flushAndDetachCurrentDoc();
        activeDocIdRef.current = loaded.id;
        historyVersionRef.current = 0;
        installDocument(loaded, {});
        clearError();
        validateInWorker(loaded.id, 400, loaded.weights[400]);
      } catch (err) {
        persistence.reportError(err);
      }
    },
    [
      activeDocIdRef,
      historyVersionRef,
      flushAndDetachCurrentDoc,
      persistence,
      installDocument,
      clearError,
      validateInWorker,
    ]
  );

  const onCreateDocument = useCallback(() => {
    const hadActive = Boolean(activeDocIdRef.current);
    // Flush any pending edit on the current document without detaching it yet
    void persistence.flushPendingSave();
    const myGen = ++docGenRef.current;
    const count = Math.max(persistence.savedList.length, hadActive ? 1 : 0);
    const nextFamily = `Orilla ${count + 1}`;
    void runOnce({ type: 'create-document', options: { family: nextFamily } }).then((outcome) => {
      if (docGenRef.current !== myGen) return;
      if (outcome.ok && outcome.document) {
        // Switch away from the previous document ONLY after the new one succeeds
        flushAndDetachCurrentDoc();
        const fresh = outcome.document;
        activeDocIdRef.current = fresh.id;
        historyVersionRef.current = 0;
        installDocument(fresh, { 400: outcome.validation });
        void persistence.saveNow(fresh);
      }
    });
  }, [
    flushAndDetachCurrentDoc,
    activeDocIdRef,
    historyVersionRef,
    persistence,
    runOnce,
    installDocument,
  ]);

  const onRenameFamily = useCallback(
    (rawName: string) => {
      const family = sanitizeFamilyName(rawName);
      commitDocumentState((prev) => {
        const cur = prev.present.doc;
        const nextWeights: StudioDocument['weights'] = {
          400: { ...cur.weights[400], familyName: family },
          ...(cur.weights[700] ? { 700: { ...cur.weights[700], familyName: family } } : {}),
        };
        return pushHistory(prev, {
          ...prev.present,
          doc: {
            ...cur,
            family,
            weights: nextWeights,
            proofText: proofTextRef.current,
            updatedAt: Date.now(),
          },
        });
      });
    },
    [commitDocumentState, proofTextRef]
  );

  const onUpdateExportMeta = useCallback(
    (patch: { family?: string; author?: string; license?: LicenseChoice | null }) => {
      const prev = historyRef.current;
      if (!prev) return;
      const applyMetaToSnap = (snap: HistorySnapshot): HistorySnapshot => {
        const cur = snap.doc;
        const nextFamily =
          patch.family !== undefined ? sanitizeFamilyName(patch.family) : cur.family;
        const nextAuthor =
          patch.author !== undefined ? patch.author.slice(0, MAX_AUTHOR_LENGTH) : cur.author;
        const nextLicense = patch.license !== undefined ? patch.license : cur.license;
        const effectiveAuthor = nextAuthor.trim() || cur.weights[400].author;
        const licInfo = nextLicense ? { type: nextLicense } : undefined;
        const applyWeightMeta = (proj: FontProject): FontProject => ({
          ...proj,
          familyName: nextFamily,
          author: effectiveAuthor,
          ...(licInfo ? { license: licInfo } : {}),
        });
        const nextWeights: StudioDocument['weights'] = {
          400: applyWeightMeta(cur.weights[400]),
          ...(cur.weights[700] ? { 700: applyWeightMeta(cur.weights[700]) } : {}),
        };
        return {
          ...snap,
          doc: {
            ...cur,
            family: nextFamily,
            author: nextAuthor,
            license: nextLicense,
            weights: nextWeights,
          },
        };
      };
      // Update metadata across all history snapshots WITHOUT pushing a new undo step,
      // so exporting never activates Undo and later undos never lose author or license.
      commitDocumentState((curHist) => ({
        past: curHist.past.map(applyMetaToSnap),
        present: applyMetaToSnap(curHist.present),
        future: curHist.future.map(applyMetaToSnap),
      }));
    },
    [commitDocumentState, historyRef]
  );

  /** Opens a copy of `parsed` as one more document of this browser. */
  const onOpenCopy = useCallback(
    async (parsed: StudioDocument): Promise<void> => {
      await persistence.flushPendingSave();
      const existing = await persistence.storage.list();
      const uniqueFamily = makeUniqueFamilyName(
        parsed.family,
        existing.map((e) => e.family)
      );
      const nextWeights: StudioDocument['weights'] = {
        400: { ...parsed.weights[400], familyName: uniqueFamily },
        ...(parsed.weights[700]
          ? { 700: { ...parsed.weights[700], familyName: uniqueFamily } }
          : {}),
      };
      const imported: StudioDocument = {
        ...parsed,
        id: createDocumentId(),
        family: uniqueFamily,
        weights: nextWeights,
        updatedAt: Date.now(),
      };
      flushAndDetachCurrentDoc();
      activeDocIdRef.current = imported.id;
      historyVersionRef.current = 0;
      installDocument(imported, {});
      clearError();
      await persistence.saveNow(imported);
      validateInWorker(imported.id, 400, imported.weights[400]);
    },
    [
      flushAndDetachCurrentDoc,
      activeDocIdRef,
      historyVersionRef,
      installDocument,
      clearError,
      persistence,
      validateInWorker,
    ]
  );

  const onImportProjectBytes = useCallback(
    // Strictly validate untrusted file BEFORE touching the currently open document
    async (raw: Uint8Array | string): Promise<void> => onOpenCopy(parseStudioDocumentFile(raw)),
    [onOpenCopy]
  );

  const onDeleteDocument = useCallback(
    async (id: string) => {
      const deletingActive = id === activeDocIdRef.current;
      if (deletingActive) flushAndDetachCurrentDoc();
      try {
        await persistence.storage.remove(id);
        const remaining = await persistence.refreshList();
        if (!deletingActive) return;
        const myGen = ++docGenRef.current;
        if (remaining.length > 0) {
          const loaded = await persistence.storage.get(remaining[0].id);
          if (docGenRef.current !== myGen) return;
          if (loaded) {
            activeDocIdRef.current = loaded.id;
            historyVersionRef.current = 0;
            installDocument(loaded, {});
            validateInWorker(loaded.id, 400, loaded.weights[400]);
            return;
          }
        }
        onCreateDocument();
      } catch (err) {
        persistence.reportError(err);
      }
    },
    [
      activeDocIdRef,
      historyVersionRef,
      flushAndDetachCurrentDoc,
      persistence,
      installDocument,
      validateInWorker,
      onCreateDocument,
    ]
  );

  return {
    onRetryBoot,
    onSelectDocument,
    onCreateDocument,
    onRenameFamily,
    onUpdateExportMeta,
    onOpenCopy,
    onImportProjectBytes,
    onDeleteDocument,
  };
}

export { createHistory };
