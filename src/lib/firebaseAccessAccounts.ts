import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

export const ACCESS_ACCOUNTS_COLLECTION = 'accessAccounts';
const PBKDF2_ITERATIONS = 100000;

export interface FirebaseAccessAccount {
  accessId: string;
  label: string;
  isActive: boolean;
  passwordSalt: string;
  passwordHash: string;
  createdByUid: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function normalizeAccessAccountId(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function generateSaltHex(byteLength = 16): string {
  const arr = new Uint8Array(byteLength);
  window.crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function hashPasswordPbkdf2(
  password: string,
  saltHex: string
): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(saltHex),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPasswordAgainstFirebaseAccount(
  password: string,
  account: Pick<FirebaseAccessAccount, 'passwordSalt' | 'passwordHash'>
): Promise<boolean> {
  if (!password || !account.passwordSalt || !account.passwordHash) return false;
  try {
    const computed = await hashPasswordPbkdf2(password, account.passwordSalt);
    return constantTimeHexEqual(computed.toLowerCase(), account.passwordHash.toLowerCase());
  } catch {
    return false;
  }
}

export async function getFirebaseAccessAccountById(
  rawAccessId: string
): Promise<FirebaseAccessAccount | null> {
  const accessId = normalizeAccessAccountId(rawAccessId);
  if (accessId.length < 3) return null;
  const path = `${ACCESS_ACCOUNTS_COLLECTION}/${accessId}`;
  try {
    const snap = await getDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, accessId));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<FirebaseAccessAccount>;
    if (
      typeof data.accessId !== 'string' ||
      typeof data.passwordSalt !== 'string' ||
      typeof data.passwordHash !== 'string'
    ) {
      return null;
    }
    return {
      accessId: data.accessId,
      label: typeof data.label === 'string' ? data.label : '',
      isActive: data.isActive === true,
      passwordSalt: data.passwordSalt,
      passwordHash: data.passwordHash,
      createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : '',
      createdAt: (data.createdAt as Timestamp | undefined) ?? null,
      updatedAt: (data.updatedAt as Timestamp | undefined) ?? null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function listFirebaseAccessAccounts(): Promise<FirebaseAccessAccount[]> {
  try {
    const q = query(
      collection(db, ACCESS_ACCOUNTS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Partial<FirebaseAccessAccount>;
      return {
        accessId: typeof data.accessId === 'string' ? data.accessId : d.id,
        label: typeof data.label === 'string' ? data.label : '',
        isActive: data.isActive === true,
        passwordSalt: typeof data.passwordSalt === 'string' ? data.passwordSalt : '',
        passwordHash: typeof data.passwordHash === 'string' ? data.passwordHash : '',
        createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : '',
        createdAt: (data.createdAt as Timestamp | undefined) ?? null,
        updatedAt: (data.updatedAt as Timestamp | undefined) ?? null,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ACCESS_ACCOUNTS_COLLECTION);
  }
}

export async function createFirebaseAccessAccount(input: {
  accessId: string;
  password: string;
  label: string;
}): Promise<FirebaseAccessAccount> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error('Sign in with your verified Owner Google account first to save Access IDs.');
  }

  const accessId = normalizeAccessAccountId(input.accessId);
  const password = String(input.password || '').trim().slice(0, 64);
  const label = String(input.label || 'Client Access').trim().slice(0, 80);

  if (accessId.length < 3) {
    throw new Error('Access ID must be at least 3 characters (letters, numbers, - or _).');
  }
  if (password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }

  const docRef = doc(db, ACCESS_ACCOUNTS_COLLECTION, accessId);
  const path = `${ACCESS_ACCOUNTS_COLLECTION}/${accessId}`;
  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      throw new Error(`Access ID "${accessId}" already exists. Use Reset Password or pick another ID.`);
    }

    const passwordSalt = generateSaltHex(16);
    const passwordHash = await hashPasswordPbkdf2(password, passwordSalt);

    await setDoc(docRef, {
      accessId,
      label: label || 'Client Access',
      isActive: true,
      passwordSalt,
      passwordHash,
      createdByUid: currentUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      accessId,
      label: label || 'Client Access',
      isActive: true,
      passwordSalt,
      passwordHash,
      createdByUid: currentUser.uid,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function toggleFirebaseAccessAccount(
  accessId: string,
  nextActive: boolean
): Promise<void> {
  const cleanId = normalizeAccessAccountId(accessId);
  const path = `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`;
  try {
    await updateDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, cleanId), {
      isActive: nextActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function resetFirebaseAccessAccountPassword(
  accessId: string,
  newPassword: string
): Promise<void> {
  const cleanId = normalizeAccessAccountId(accessId);
  const cleanPass = String(newPassword || '').trim().slice(0, 64);
  if (cleanPass.length < 4) {
    throw new Error('New password must be at least 4 characters.');
  }
  const path = `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`;
  try {
    const passwordSalt = generateSaltHex(16);
    const passwordHash = await hashPasswordPbkdf2(cleanPass, passwordSalt);
    await updateDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, cleanId), {
      passwordSalt,
      passwordHash,
      isActive: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFirebaseAccessAccount(accessId: string): Promise<void> {
  const cleanId = normalizeAccessAccountId(accessId);
  const path = `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`;
  try {
    await deleteDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
