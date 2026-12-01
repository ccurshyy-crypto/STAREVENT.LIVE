import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyBpHGBggeriMaXxylMKpNLsPj1NXFPEmdI',
  authDomain: 'stareventlive-e85fd.firebaseapp.com',
  projectId: 'stareventlive-e85fd',
  storageBucket: 'stareventlive-e85fd.firebasestorage.app',
  messagingSenderId: '382213116965',
  appId: '1:382213116965:web:08d861da476dac629b5bcc',
  measurementId: 'G-ESYXFH3LVR',
} as const;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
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
  console.error('Firestore Error:', {
    code: rawCode || 'unknown',
    message: rawMessage,
    operationType,
    path,
    details: errInfo,
  });
  throw new Error(JSON.stringify(errInfo));
}

export interface GoogleRedirectOutcome {
  user: User | null;
  error: Error | null;
}

const initialRedirectResultPromise: Promise<GoogleRedirectOutcome> =
  typeof window !== 'undefined'
    ? getRedirectResult(auth)
        .then((result) => ({
          user: result?.user ?? null,
          error: null,
        }))
        .catch((err: unknown) => ({
          user: null,
          error: err instanceof Error ? err : new Error(String(err)),
        }))
    : Promise.resolve({ user: null, error: null });

export function getGoogleRedirectResult(): Promise<GoogleRedirectOutcome> {
  return initialRedirectResultPromise;
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, googleProvider);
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
      console.error('Please check your Firebase configuration for project stareventlive-e85fd.');
    }
  }
}

void testConnection();
