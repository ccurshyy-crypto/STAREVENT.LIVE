import {
  get as rtdbGet,
  ref as rtdbRef,
  remove as rtdbRemove,
  set as rtdbSet,
  update as rtdbUpdate,
} from 'firebase/database';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, rtdb } from '../firebase';

export const ACCESS_ACCOUNTS_COLLECTION = 'accessAccounts';
const PBKDF2_ITERATIONS = 100000;

export interface FirebaseAccessAccount {
  accessId: string;
  label: string;
  isActive: boolean;
  passwordSalt: string;
  passwordHash: string;
  createdByUid: string;
  createdAt?: Timestamp | number | null;
  updatedAt?: Timestamp | number | null;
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

function normalizeRecord(raw: Partial<FirebaseAccessAccount>, fallbackId: string): FirebaseAccessAccount | null {
  if (typeof raw.passwordSalt !== 'string' || typeof raw.passwordHash !== 'string') {
    return null;
  }
  return {
    accessId: typeof raw.accessId === 'string' && raw.accessId ? raw.accessId : fallbackId,
    label: typeof raw.label === 'string' ? raw.label : '',
    isActive: raw.isActive === true,
    passwordSalt: raw.passwordSalt,
    passwordHash: raw.passwordHash,
    createdByUid: typeof raw.createdByUid === 'string' ? raw.createdByUid : '',
    createdAt: (raw.createdAt as Timestamp | number | undefined) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | number | undefined) ?? null,
  };
}

/**
 * Primary read from Firebase Realtime Database (`accessAccounts/{accessId}`),
 * with graceful fallback read from legacy Firestore records so existing logins never break.
 */
export async function getFirebaseAccessAccountById(
  rawAccessId: string
): Promise<FirebaseAccessAccount | null> {
  const accessId = normalizeAccessAccountId(rawAccessId);
  if (accessId.length < 3) return null;

  // 1. Primary: Firebase Realtime Database
  try {
    const snap = await rtdbGet(rtdbRef(rtdb, `${ACCESS_ACCOUNTS_COLLECTION}/${accessId}`));
    if (snap.exists()) {
      const normalized = normalizeRecord(snap.val() as Partial<FirebaseAccessAccount>, accessId);
      if (normalized) return normalized;
    }
  } catch {
    // Fall through to legacy Firestore read
  }

  // 2. Migration fallback: Legacy Firestore record
  const path = `${ACCESS_ACCOUNTS_COLLECTION}/${accessId}`;
  try {
    const snap = await getDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, accessId));
    if (!snap.exists()) return null;
    return normalizeRecord(snap.data() as Partial<FirebaseAccessAccount>, accessId);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function listFirebaseAccessAccounts(): Promise<FirebaseAccessAccount[]> {
  const merged = new Map<string, FirebaseAccessAccount>();

  // 1. Primary: Firebase Realtime Database
  let rtdbErr: unknown = null;
  try {
    const snap = await rtdbGet(rtdbRef(rtdb, ACCESS_ACCOUNTS_COLLECTION));
    if (snap.exists()) {
      const raw = snap.val() as Record<string, Partial<FirebaseAccessAccount>>;
      for (const [id, data] of Object.entries(raw)) {
        if (!data || typeof data !== 'object') continue;
        const normalized = normalizeRecord(data, id);
        if (normalized) merged.set(normalized.accessId, normalized);
      }
    }
  } catch (err) {
    rtdbErr = err;
  }

  // 2. Merge any legacy Firestore records not yet migrated to RTDB
  try {
    const q = query(
      collection(db, ACCESS_ACCOUNTS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(200)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const normalized = normalizeRecord(d.data() as Partial<FirebaseAccessAccount>, d.id);
      if (normalized && !merged.has(normalized.accessId)) {
        merged.set(normalized.accessId, normalized);
      }
    }
  } catch (err) {
    if (merged.size === 0 && rtdbErr) {
      handleFirestoreError(err, OperationType.LIST, ACCESS_ACCOUNTS_COLLECTION);
    }
  }

  const getTs = (val: FirebaseAccessAccount['createdAt']): number => {
    if (typeof val === 'number') return val;
    if (val && typeof val === 'object' && 'toMillis' in val && typeof val.toMillis === 'function') {
      return val.toMillis();
    }
    return 0;
  };

  return Array.from(merged.values()).sort((a, b) => getTs(b.createdAt) - getTs(a.createdAt));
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

  const targetRef = rtdbRef(rtdb, `${ACCESS_ACCOUNTS_COLLECTION}/${accessId}`);
  const existingSnap = await rtdbGet(targetRef).catch(() => null);
  if (existingSnap?.exists()) {
    throw new Error(`Access ID "${accessId}" already exists. Use Reset Password or pick another ID.`);
  }

  const passwordSalt = generateSaltHex(16);
  const passwordHash = await hashPasswordPbkdf2(password, passwordSalt);
  const now = Date.now();

  const record: FirebaseAccessAccount = {
    accessId,
    label: label || 'Client Access',
    isActive: true,
    passwordSalt,
    passwordHash,
    createdByUid: currentUser.uid,
    createdAt: now,
    updatedAt: now,
  };

  await rtdbSet(targetRef, record);
  return record;
}

export async function toggleFirebaseAccessAccount(
  accessId: string,
  nextActive: boolean
): Promise<void> {
  const cleanId = normalizeAccessAccountId(accessId);
  await rtdbUpdate(rtdbRef(rtdb, `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`), {
    isActive: nextActive,
    updatedAt: Date.now(),
  });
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
  const passwordSalt = generateSaltHex(16);
  const passwordHash = await hashPasswordPbkdf2(cleanPass, passwordSalt);
  await rtdbUpdate(rtdbRef(rtdb, `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`), {
    passwordSalt,
    passwordHash,
    isActive: true,
    updatedAt: Date.now(),
  });
}

export async function deleteFirebaseAccessAccount(accessId: string): Promise<void> {
  const cleanId = normalizeAccessAccountId(accessId);
  await rtdbRemove(rtdbRef(rtdb, `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`)).catch(() => {});
  // Also clean up any legacy Firestore copy quietly
  await deleteDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, cleanId)).catch(() => {});
}
