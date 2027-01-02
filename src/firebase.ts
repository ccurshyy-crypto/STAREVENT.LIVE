import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../firebase-applet-config.json';

const env = (typeof import.meta !== 'undefined' && import.meta.env) || ({} as Record<string, string | undefined>);

const appletProjectId = (firebaseAppletConfig.projectId || '').trim();
const envProjectId = (env.VITE_FIREBASE_PROJECT_ID || '').trim();
const resolvedProjectId = (envProjectId || appletProjectId).trim();
const useAppletProjectConfig = !envProjectId || envProjectId === appletProjectId;

const resolvedDatabaseUrl = (
  env.VITE_FIREBASE_DATABASE_URL ||
  'https://stareventlive-e85fd-default-rtdb.firebaseio.com'
)
  .trim()
  .replace(/\/+$/, '');

export const RTDB_DATABASE_URL = resolvedDatabaseUrl;

export const firebaseConfig = {
  apiKey: (env.VITE_FIREBASE_API_KEY || (useAppletProjectConfig ? firebaseAppletConfig.apiKey : '') || '').trim(),
  authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN || (useAppletProjectConfig ? firebaseAppletConfig.authDomain : '') || '').trim(),
  databaseURL: RTDB_DATABASE_URL,
  projectId: resolvedProjectId,
  storageBucket: (env.VITE_FIREBASE_STORAGE_BUCKET || (useAppletProjectConfig ? firebaseAppletConfig.storageBucket : '') || '').trim(),
  messagingSenderId: (
    env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    (useAppletProjectConfig ? firebaseAppletConfig.messagingSenderId : '') ||
    ''
  ).trim(),
  appId: (env.VITE_FIREBASE_APP_ID || (useAppletProjectConfig ? firebaseAppletConfig.appId : '') || '').trim(),
} as const;

const resolvedFirestoreDatabaseId = (
  env.VITE_FIREBASE_DATABASE_ID ||
  (useAppletProjectConfig ? firebaseAppletConfig.firestoreDatabaseId : '') ||
  ''
).trim();

export const isRtdbProjectMismatch = (() => {
  try {
    const host = new URL(RTDB_DATABASE_URL).hostname.toLowerCase();
    const match = host.match(/^([a-z0-9-]+?)(?:-default-rtdb)?\.(?:[a-z0-9-]+\.)?firebaseio\.com$/);
    if (!match || !resolvedProjectId) return false;
    return match[1].toLowerCase() !== resolvedProjectId.toLowerCase();
  } catch {
    return false;
  }
})();

if (isRtdbProjectMismatch && typeof console !== 'undefined') {
  console.warn(
    `[Firebase Config Warning] Auth projectId "${resolvedProjectId}" differs from RTDB host "${RTDB_DATABASE_URL}". Align Auth and RTDB to the same Firebase project for authenticated security rules to pass.`
  );
}

const app = initializeApp(firebaseConfig);
const rtdbHostProjectId = (() => {
  try {
    const host = new URL(RTDB_DATABASE_URL).hostname.toLowerCase();
    const match = host.match(/^([a-z0-9-]+?)(?:-default-rtdb)?\.(?:[a-z0-9-]+\.)?firebaseio\.com$/);
    return match ? match[1] : '';
  } catch {
    return '';
  }
})();

const rtdbApp = isRtdbProjectMismatch
  ? initializeApp(
      {
        databaseURL: RTDB_DATABASE_URL,
        ...(rtdbHostProjectId ? { projectId: rtdbHostProjectId } : {}),
      },
      'rtdb-live-standalone'
    )
  : app;

/**
 * Safely removes stale Firestore multi-tab coordination keys from localStorage
 * before initializing Firestore so a full quota never triggers internal assertion b815.
 */
function cleanupStaleFirestoreLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const storage = window.localStorage;
    if (!storage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (
        key &&
        (key.startsWith('firestore_clients_') || key.startsWith('firestore_targets_'))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      try {
        storage.removeItem(key);
      } catch {
        // Ignore individual removal failures if storage is blocked or restricted
      }
    }
  } catch {
    // Ignore storage access errors (private browsing / blocked storage / quota errors)
  }
}

function initFirestoreSafe(): Firestore {
  cleanupStaleFirestoreLocalStorage();

  const dbId = resolvedFirestoreDatabaseId || undefined;
  const settings = {
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
    localCache: memoryLocalCache(),
  };

  try {
    return dbId
      ? initializeFirestore(app, settings, dbId)
      : initializeFirestore(app, settings);
  } catch {
    // Fallback if Firestore instance was already initialized (e.g. hot reload)
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db: Firestore = initFirestoreSafe();
export const rtdb: Database = getDatabase(rtdbApp, RTDB_DATABASE_URL);
export const auth = getAuth(app);

// Explicitly enforce permanent browser persistence across reloads, tabs, and restarts
const authPersistencePromise: Promise<void> =
  typeof window !== 'undefined'
    ? setPersistence(auth, indexedDBLocalPersistence)
        .catch(() => setPersistence(auth, browserLocalPersistence))
        .catch(() => {})
    : Promise.resolve();

export async function waitForFirebaseAuthReady(): Promise<User | null> {
  await authPersistencePromise;
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => {});
  }
  return auth.currentUser;
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  code?: string;
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawCode =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : undefined;
  const rawMessage = error instanceof Error ? error.message : String(error);

  const errInfo: FirestoreErrorInfo = {
    ...(rawCode ? { code: rawCode } : {}),
    error: rawMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGooglePopup(): Promise<User> {
  await authPersistencePromise;
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutFirebaseAuth(): Promise<void> {
  await signOut(auth);
}

export function subscribeFirebaseAuth(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, callback);
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    const msg = error instanceof Error ? error.message : String(error ?? '');
    if (code === 'invalid-api-key' || code === 'not-found' || msg.includes('API key not valid')) {
      console.error(
        `Firebase configuration error for project ${resolvedProjectId} (${code || 'config'}): ${msg}`
      );
    } else if (msg.includes('the client is offline') || code === 'unavailable') {
      console.warn(
        `Firebase Firestore temporarily unreachable for project ${resolvedProjectId} (${code || 'offline'}). Retrying when online.`
      );
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {});
  });
  // Run connection check after initial load tick so it doesn't stall boot hydration
  window.setTimeout(() => {
    void testConnection();
  }, 500);
}
