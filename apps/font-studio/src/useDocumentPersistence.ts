/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioDocument } from './document';
import {
  AUTOSAVE_DEBOUNCE_MS,
  createIndexedDbStorage,
  type DocumentStorage,
  type DocumentSummary,
} from './storage';

export interface PersistenceOptions {
  storage?: DocumentStorage;
  autosaveDebounceMs?: number;
}

export interface PersistenceController {
  storage: DocumentStorage;
  savedList: DocumentSummary[];
  saveStatus: 'saved' | 'saving' | 'error';
  saveError: string | null;
  refreshList: () => Promise<DocumentSummary[]>;
  saveNow: (doc: StudioDocument) => Promise<void>;
  scheduleSave: (doc: StudioDocument) => void;
  flushPendingSave: () => Promise<void>;
  markSaved: () => void;
  reportError: (err: unknown) => void;
}

/**
 * Manages IndexedDB document persistence:
 * - Debounced autosave (500 ms after last change)
 * - Explicit synchronous flush before switching/creating/deleting documents
 * - Automatic flush on `pagehide` and when the tab becomes hidden (`visibilitychange`)
 * - Surfaces all storage errors visibly (never fails silently)
 */
export function useDocumentPersistence({
  storage: storageProp,
  autosaveDebounceMs = AUTOSAVE_DEBOUNCE_MS,
}: PersistenceOptions): PersistenceController {
  const storageRef = useRef<DocumentStorage | null>(null);
  if (!storageRef.current) {
    storageRef.current = storageProp ?? createIndexedDbStorage();
  }

  const [savedList, setSavedList] = useState<DocumentSummary[]>([]);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const pendingDocRef = useRef<StudioDocument | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const reportError = useCallback((err: unknown) => {
    if (!mountedRef.current) return;
    setSaveStatus('error');
    setSaveError(err instanceof Error ? err.message : String(err));
  }, []);

  const refreshList = useCallback(async (): Promise<DocumentSummary[]> => {
    try {
      const items = await storageRef.current!.list();
      if (mountedRef.current) setSavedList(items);
      return items;
    } catch (err) {
      reportError(err);
      return [];
    }
  }, [reportError]);

  const saveNow = useCallback(
    async (doc: StudioDocument): Promise<void> => {
      if (pendingDocRef.current?.id === doc.id && timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
        pendingDocRef.current = null;
      }
      try {
        await storageRef.current!.save(doc);
        if (!mountedRef.current) return;
        setSaveStatus('saved');
        setSaveError(null);
        const items = await storageRef.current!.list();
        if (mountedRef.current) setSavedList(items);
      } catch (err) {
        reportError(err);
      }
    },
    [reportError]
  );

  const flushPendingSave = useCallback(async (): Promise<void> => {
    const pending = pendingDocRef.current;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingDocRef.current = null;
    if (!pending) return;
    await saveNow(pending);
  }, [saveNow]);

  const scheduleSave = useCallback(
    (doc: StudioDocument) => {
      pendingDocRef.current = doc;
      setSaveStatus('saving');
      setSaveError(null);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        const toSave = pendingDocRef.current;
        pendingDocRef.current = null;
        if (toSave) {
          void saveNow(toSave);
        }
      }, autosaveDebounceMs);
    },
    [autosaveDebounceMs, saveNow]
  );

  const markSaved = useCallback(() => {
    if (!mountedRef.current) return;
    setSaveStatus('saved');
    setSaveError(null);
  }, []);

  // Flush any pending unsaved edit when the page is hidden or unloaded
  useEffect(() => {
    const onPageHide = () => {
      void flushPendingSave();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingSave();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushPendingSave]);

  return {
    storage: storageRef.current,
    savedList,
    saveStatus,
    saveError,
    refreshList,
    saveNow,
    scheduleSave,
    flushPendingSave,
    markSaved,
    reportError,
  };
}
