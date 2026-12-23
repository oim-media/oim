/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { StudioDocument } from './document';

export const DB_NAME = 'oim-font-studio';
export const DB_VERSION = 1;
export const STORE_NAME = 'documents';
export const AUTOSAVE_DEBOUNCE_MS = 500;

export interface DocumentSummary {
  id: string;
  family: string;
  updatedAt: number;
  hasBold: boolean;
}

export interface DocumentStorage {
  list(): Promise<DocumentSummary[]>;
  get(id: string): Promise<StudioDocument | null>;
  save(doc: StudioDocument): Promise<void>;
  remove(id: string): Promise<void>;
}

function openStudioDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this browser'));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open IndexedDB'));
  });
}

function summarize(doc: StudioDocument): DocumentSummary {
  return {
    id: doc.id,
    family: doc.family,
    updatedAt: doc.updatedAt,
    hasBold: Boolean(doc.weights[700]),
  };
}

export function createIndexedDbStorage(): DocumentStorage {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const getDb = () => {
    if (!dbPromise) dbPromise = openStudioDb();
    return dbPromise;
  };

  return {
    async list(): Promise<DocumentSummary[]> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const docs = (req.result as StudioDocument[]).filter(
            (d) => d && d.schemaVersion === 1 && typeof d.id === 'string'
          );
          docs.sort((a, b) => b.updatedAt - a.updatedAt);
          resolve(docs.map(summarize));
        };
        req.onerror = () => reject(req.error ?? new Error('Could not read saved fonts'));
      });
    },

    async get(id: string): Promise<StudioDocument | null> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve((req.result as StudioDocument | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error('Could not load saved font'));
      });
    },

    async save(doc: StudioDocument): Promise<void> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(doc);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Could not save font to IndexedDB'));
        tx.onabort = () => reject(tx.error ?? new Error('Save transaction was aborted'));
      });
    },

    async remove(id: string): Promise<void> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Could not delete saved font'));
      });
    },
  };
}

/**
 * In-memory storage adapter for deterministic unit tests (simulates close/reopen persistence
 * by storing deep JSON clones just like IndexedDB structured cloning).
 */
export function createMemoryStorage(initial: StudioDocument[] = []): DocumentStorage {
  const map = new Map<string, string>();
  for (const d of initial) map.set(d.id, JSON.stringify(d));

  return {
    async list(): Promise<DocumentSummary[]> {
      const docs = [...map.values()].map((s) => JSON.parse(s) as StudioDocument);
      docs.sort((a, b) => b.updatedAt - a.updatedAt);
      return docs.map(summarize);
    },
    async get(id: string): Promise<StudioDocument | null> {
      const raw = map.get(id);
      return raw ? (JSON.parse(raw) as StudioDocument) : null;
    },
    async save(doc: StudioDocument): Promise<void> {
      map.set(doc.id, JSON.stringify(doc));
    },
    async remove(id: string): Promise<void> {
      map.delete(id);
    },
  };
}
