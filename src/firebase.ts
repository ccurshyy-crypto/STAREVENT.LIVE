import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseAppletConfig from '../firebase-applet-config.json';

const env = (typeof import.meta !== 'undefined' && import.meta.env) || ({} as Record<string, string | undefined>);

const resolvedProjectId = (env.VITE_FIREBASE_PROJECT_ID || firebaseAppletConfig.projectId || '').trim();
const resolvedDatabaseUrl = (
  env.VITE_FIREBASE_DATABASE_URL ||
  'https://newuserdb-default-rtdb.firebaseio.com'
)
  .trim()
  .replace(/\/+$/, '');

export const RTDB_DATABASE_URL = resolvedDatabaseUrl;

export const firebaseConfig = {
  apiKey: (env.VITE_FIREBASE_API_KEY || firebaseAppletConfig.apiKey || '').trim(),
  authDomain: (env.VITE_FIREBASE_AUTH_DOMAIN || firebaseAppletConfig.authDomain || '').trim(),
  databaseURL: RTDB_DATABASE_URL,
  projectId: resolvedProjectId,
  storageBucket: (env.VITE_FIREBASE_STORAGE_BUCKET || firebaseAppletConfig.storageBucket || '').trim(),
  messagingSenderId: (
    env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    firebaseAppletConfig.messagingSenderId ||
    ''
  ).trim(),
  appId: (env.VITE_FIREBASE_APP_ID || firebaseAppletConfig.appId || '').trim(),
} as const;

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
export const db =
  !env.VITE_FIREBASE_PROJECT_ID && firebaseAppletConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseAppletConfig.firestoreDatabaseId)
    : getFirestore(app);
export const rtdb: Database = getDatabase(app, RTDB_DATABASE_URL);
export const auth = getAuth(app);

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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration for project quirky-pride-xf900.');
    }
  }
}

void testConnection();
