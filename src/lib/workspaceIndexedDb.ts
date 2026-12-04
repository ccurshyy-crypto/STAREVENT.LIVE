import type { CricketSuiteState } from '../types/cricketSuite';

const DB_NAME = 'starevent_cricket_suite_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspaces';

export interface IndexedDbWorkspaceRecord {
  uid: string;
  state: CricketSuiteState;
  pendingSync: boolean;
  baseRevision: number;
  allowDestructiveReset?: boolean;
  queuedAt: number;
  updatedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openWorkspaceDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function loadWorkspaceFromIndexedDB(
  uid: string
): Promise<IndexedDbWorkspaceRecord | null> {
  if (!uid) return null;
  const db = await openWorkspaceDb();
  if (!db) return null;

  return new Promise<IndexedDbWorkspaceRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(uid);
      req.onsuccess = () => {
        const val = req.result as IndexedDbWorkspaceRecord | undefined;
        resolve(val && val.state ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveWorkspaceToIndexedDB(
  record: IndexedDbWorkspaceRecord
): Promise<boolean> {
  if (!record?.uid) return false;
  const db = await openWorkspaceDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
