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
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType, rtdb } from '../firebase';

export const ACCESS_ACCOUNTS_COLLECTION = 'accessAccounts';
const PBKDF2_ITERATIONS = 100000;

export const ALLOWED_ACCESS_PERMISSIONS = [
  'scoreboard',
  'overlay_control',
  'scoring',
  'match_setup',
  'tournament_manage',
] as const;

export type AccessAccountPermission = (typeof ALLOWED_ACCESS_PERMISSIONS)[number];

export const DEFAULT_ACCESS_PERMISSIONS: AccessAccountPermission[] = [
  'scoreboard',
  'overlay_control',
];

const OWNER_ADMIN_EMAILS = new Set<string>([
  'ccurshyy@gmail.com',
  'crushyyphotography@gmail.com',
]);

export function isOwnerGoogleUser(user: User | null | undefined): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return OWNER_ADMIN_EMAILS.has(user.email.trim().toLowerCase());
}

export interface FirebaseAccessAccount {
  accessId: string;
  label: string;
  isActive: boolean;
  passwordSalt: string;
  passwordHash: string;
  createdByUid: string;
  workspaceUid?: string;
  permissions?: AccessAccountPermission[];
  expiresAt?: Timestamp | number | string | null;
  createdAt?: Timestamp | number | string | null;
  updatedAt?: Timestamp | number | string | null;
  storageSource?: 'firestore' | 'rtdb' | 'server';
}

export function normalizeAccessAccountId(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function sanitizePermissions(input?: readonly string[] | null): AccessAccountPermission[] {
  if (!Array.isArray(input) || input.length === 0) {
    return [...DEFAULT_ACCESS_PERMISSIONS];
  }
  const allowed = new Set<string>(ALLOWED_ACCESS_PERMISSIONS);
  const out: AccessAccountPermission[] = [];
  for (const item of input) {
    if (typeof item === 'string' && allowed.has(item) && !out.includes(item as AccessAccountPermission)) {
      out.push(item as AccessAccountPermission);
      if (out.length >= 8) break;
    }
  }
  return out.length > 0 ? out : [...DEFAULT_ACCESS_PERMISSIONS];
}

export function toEpochMillis(val: Timestamp | number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof val === 'object' && 'toMillis' in val && typeof val.toMillis === 'function') {
    try {
      const ms = val.toMillis();
      return Number.isFinite(ms) ? ms : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function isAccessAccountExpired(
  account: Pick<FirebaseAccessAccount, 'expiresAt'>,
  nowMs = Date.now()
): boolean {
  const expiryMs = toEpochMillis(account.expiresAt);
  return expiryMs !== null && expiryMs <= nowMs;
}

export function getAccessAccountWorkspaceUid(
  account: Pick<FirebaseAccessAccount, 'accessId' | 'workspaceUid'>
): string {
  const candidate = normalizeAccessAccountId(account.workspaceUid || '');
  return candidate.length >= 3 ? candidate : normalizeAccessAccountId(account.accessId);
}

export function getAccountScoreboardUrls(
  account: Pick<FirebaseAccessAccount, 'accessId' | 'workspaceUid'>,
  origin?: string
): { workspaceUid: string; overlayUrl: string; controlUrl: string } {
  const resolvedOrigin =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://www.starevent.live');
  const workspaceUid = getAccessAccountWorkspaceUid(account);
  return {
    workspaceUid,
    overlayUrl: `${resolvedOrigin}/overlay?id=${encodeURIComponent(workspaceUid)}`,
    controlUrl: `${resolvedOrigin}/control?id=${encodeURIComponent(workspaceUid)}`,
  };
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

function normalizeRecord(
  raw: Partial<FirebaseAccessAccount>,
  fallbackId: string,
  source: 'firestore' | 'rtdb'
): FirebaseAccessAccount | null {
  if (typeof raw.passwordSalt !== 'string' || typeof raw.passwordHash !== 'string') {
    return null;
  }
  const accessId =
    typeof raw.accessId === 'string' && raw.accessId.trim()
      ? normalizeAccessAccountId(raw.accessId)
      : normalizeAccessAccountId(fallbackId);
  if (accessId.length < 3) return null;

  const workspaceUid =
    typeof raw.workspaceUid === 'string' && normalizeAccessAccountId(raw.workspaceUid).length >= 3
      ? normalizeAccessAccountId(raw.workspaceUid)
      : accessId;

  return {
    accessId,
    label: typeof raw.label === 'string' ? raw.label : '',
    isActive: raw.isActive === true,
    passwordSalt: raw.passwordSalt,
    passwordHash: raw.passwordHash,
    createdByUid: typeof raw.createdByUid === 'string' ? raw.createdByUid : '',
    workspaceUid,
    permissions: sanitizePermissions(Array.isArray(raw.permissions) ? raw.permissions : null),
    expiresAt: (raw.expiresAt as Timestamp | number | string | null | undefined) ?? null,
    createdAt: (raw.createdAt as Timestamp | number | string | undefined) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | number | string | undefined) ?? null,
    storageSource: source,
  };
}

function requireVerifiedOwnerAdmin(): User {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error(
      'Sign in with your verified Owner Google account (ccurshyy@gmail.com) first to save or manage users permanently.'
    );
  }
  if (!isOwnerGoogleUser(currentUser)) {
    throw new Error(
      `Signed in as ${currentUser.email || 'another account'}. Please sign in with your Owner Google account (ccurshyy@gmail.com).`
    );
  }
  return currentUser;
}

/**
 * Primary read from Firebase Firestore (`accessAccounts/{accessId}`),
 * with fallback read from legacy RTDB records so unmigrated logins never break.
 */
export async function getFirebaseAccessAccountById(
  rawAccessId: string
): Promise<FirebaseAccessAccount | null> {
  const accessId = normalizeAccessAccountId(rawAccessId);
  if (accessId.length < 3) return null;

  // 1. Primary: Firebase Firestore (permanent source of truth)
  const path = `${ACCESS_ACCOUNTS_COLLECTION}/${accessId}`;
  try {
    const snap = await getDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, accessId));
    if (snap.exists()) {
      const normalized = normalizeRecord(
        snap.data() as Partial<FirebaseAccessAccount>,
        accessId,
        'firestore'
      );
      if (normalized) return normalized;
    }
  } catch (err) {
    // Fall through to legacy RTDB check before failing hard
    try {
      const rtdbSnap = await rtdbGet(rtdbRef(rtdb, path));
      if (rtdbSnap.exists()) {
        const normalized = normalizeRecord(
          rtdbSnap.val() as Partial<FirebaseAccessAccount>,
          accessId,
          'rtdb'
        );
        if (normalized) return normalized;
      }
    } catch {
      // Throw original Firestore error below
    }
    handleFirestoreError(err, OperationType.GET, path);
  }

  // 2. Fallback: legacy RTDB record (if doc was not in Firestore yet)
  try {
    const snap = await rtdbGet(rtdbRef(rtdb, path));
    if (snap.exists()) {
      return normalizeRecord(snap.val() as Partial<FirebaseAccessAccount>, accessId, 'rtdb');
    }
  } catch {
    // Ignore RTDB mismatch/rules error when Firestore returned not-found
  }
  return null;
}

const FIRESTORE_LIST_TIMEOUT_MS = 8000;
const RTDB_LEGACY_LIST_TIMEOUT_MS = 2500;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
    promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Fetches all saved accounts from Firebase Firestore primary storage,
 * merging any legacy RTDB-only records without clearing or overwriting Firestore rows.
 * Runs both sources in parallel with bounded timeouts so a slow or mismatched RTDB
 * endpoint never stalls the accounts list.
 */
export async function listFirebaseAccessAccounts(): Promise<FirebaseAccessAccount[]> {
  const merged = new Map<string, FirebaseAccessAccount>();

  const firestorePromise = withTimeout(
    getDocs(query(collection(db, ACCESS_ACCOUNTS_COLLECTION), limit(200))),
    FIRESTORE_LIST_TIMEOUT_MS,
    'Firestore account lookup'
  );
  const rtdbPromise = withTimeout(
    rtdbGet(rtdbRef(rtdb, ACCESS_ACCOUNTS_COLLECTION)),
    RTDB_LEGACY_LIST_TIMEOUT_MS,
    'Legacy RTDB lookup'
  );

  const [firestoreResult, rtdbResult] = await Promise.allSettled([
    firestorePromise,
    rtdbPromise,
  ]);

  // 1. Primary: Firebase Firestore
  let firestoreFailed: unknown = null;
  if (firestoreResult.status === 'fulfilled') {
    for (const d of firestoreResult.value.docs) {
      const normalized = normalizeRecord(
        d.data() as Partial<FirebaseAccessAccount>,
        d.id,
        'firestore'
      );
      if (normalized) {
        merged.set(normalized.accessId, normalized);
      }
    }
  } else {
    firestoreFailed = firestoreResult.reason;
  }

  // 2. Merge any legacy RTDB-only records that were created before Firestore primary migration
  if (rtdbResult.status === 'fulfilled' && rtdbResult.value.exists()) {
    const raw = rtdbResult.value.val() as Record<string, Partial<FirebaseAccessAccount>>;
    if (raw && typeof raw === 'object') {
      for (const [id, data] of Object.entries(raw)) {
        if (!data || typeof data !== 'object') continue;
        const normalized = normalizeRecord(data, id, 'rtdb');
        if (normalized && !merged.has(normalized.accessId)) {
          merged.set(normalized.accessId, normalized);
        }
      }
    }
  }

  if (firestoreFailed && merged.size === 0) {
    const msg = firestoreFailed instanceof Error ? firestoreFailed.message : '';
    if (msg.includes('timed out')) {
      throw new Error('Database took too long to respond. Please check your internet connection.');
    }
    handleFirestoreError(firestoreFailed, OperationType.LIST, ACCESS_ACCOUNTS_COLLECTION);
  }

  const getSortTs = (item: FirebaseAccessAccount): number =>
    toEpochMillis(item.createdAt) ?? toEpochMillis(item.updatedAt) ?? 0;

  return Array.from(merged.values()).sort((a, b) => getSortTs(b) - getSortTs(a));
}

export interface CreateAccessAccountInput {
  accessId: string;
  password: string;
  label: string;
  workspaceUid?: string;
  permissions?: readonly string[];
  expiresAtMs?: number | null;
}

export async function createFirebaseAccessAccount(
  input: CreateAccessAccountInput
): Promise<FirebaseAccessAccount> {
  const currentUser = requireVerifiedOwnerAdmin();

  const accessId = normalizeAccessAccountId(input.accessId);
  const password = String(input.password || '').trim().slice(0, 128);
  const label = String(input.label || 'Authorized Operator').trim().slice(0, 80);
  const rawWorkspace = normalizeAccessAccountId(input.workspaceUid || accessId);
  const workspaceUid = rawWorkspace.length >= 3 ? rawWorkspace : accessId;
  const permissions = sanitizePermissions(input.permissions);
  const expiresAtTs =
    typeof input.expiresAtMs === 'number' && Number.isFinite(input.expiresAtMs)
      ? Timestamp.fromMillis(input.expiresAtMs)
      : null;

  if (accessId.length < 3) {
    throw new Error('Login ID must be at least 3 characters (letters, numbers, - or _).');
  }
  if (password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }

  const docPath = `${ACCESS_ACCOUNTS_COLLECTION}/${accessId}`;
  const docRef = doc(db, ACCESS_ACCOUNTS_COLLECTION, accessId);

  // Check Firestore first so existing accounts are NEVER overwritten
  const existingSnap = await getDoc(docRef);
  if (existingSnap.exists()) {
    throw new Error(
      `Login ID "${accessId}" already exists. Use Edit / Reset Password or pick another ID.`
    );
  }

  const passwordSalt = generateSaltHex(16);
  const passwordHash = await hashPasswordPbkdf2(password, passwordSalt);
  const nowMs = Date.now();

  const firestorePayload = {
    accessId,
    label: label || 'Authorized Operator',
    isActive: true,
    passwordSalt,
    passwordHash,
    createdByUid: currentUser.uid,
    workspaceUid,
    permissions,
    expiresAt: expiresAtTs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, firestorePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }

  // Best-effort legacy RTDB mirror so older RTDB-only readers stay aligned (Firestore is already committed)
  void rtdbSet(rtdbRef(rtdb, docPath), {
    accessId,
    label: label || 'Authorized Operator',
    isActive: true,
    passwordSalt,
    passwordHash,
    createdByUid: currentUser.uid,
    workspaceUid,
    permissions,
    expiresAt: expiresAtTs ? expiresAtTs.toMillis() : null,
    createdAt: nowMs,
    updatedAt: nowMs,
  }).catch(() => {});

  return {
    accessId,
    label: label || 'Authorized Operator',
    isActive: true,
    passwordSalt,
    passwordHash,
    createdByUid: currentUser.uid,
    workspaceUid,
    permissions,
    expiresAt: expiresAtTs,
    createdAt: nowMs,
    updatedAt: nowMs,
    storageSource: 'firestore',
  };
}

export interface UpdateAccessAccountPatch {
  label?: string;
  workspaceUid?: string;
  permissions?: readonly string[];
  expiresAtMs?: number | null;
  isActive?: boolean;
  newPassword?: string;
}

export async function updateFirebaseAccessAccount(
  accessId: string,
  patch: UpdateAccessAccountPatch
): Promise<FirebaseAccessAccount> {
  const currentUser = requireVerifiedOwnerAdmin();
  const cleanId = normalizeAccessAccountId(accessId);
  if (cleanId.length < 3) {
    throw new Error('Invalid Login ID.');
  }

  const docPath = `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`;
  const docRef = doc(db, ACCESS_ACCOUNTS_COLLECTION, cleanId);
  const existingSnap = await getDoc(docRef);

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const rtdbUpdates: Record<string, unknown> = {
    updatedAt: Date.now(),
  };

  if (typeof patch.label === 'string') {
    const cleanLabel = patch.label.trim().slice(0, 80) || 'Authorized Operator';
    updates.label = cleanLabel;
    rtdbUpdates.label = cleanLabel;
  }
  if (typeof patch.workspaceUid === 'string') {
    const cleanUid = normalizeAccessAccountId(patch.workspaceUid);
    if (cleanUid.length >= 3) {
      updates.workspaceUid = cleanUid;
      rtdbUpdates.workspaceUid = cleanUid;
    }
  }
  if (Array.isArray(patch.permissions)) {
    const cleanPerms = sanitizePermissions(patch.permissions);
    updates.permissions = cleanPerms;
    rtdbUpdates.permissions = cleanPerms;
  }
  if (patch.expiresAtMs !== undefined) {
    const nextExpiry =
      typeof patch.expiresAtMs === 'number' && Number.isFinite(patch.expiresAtMs)
        ? Timestamp.fromMillis(patch.expiresAtMs)
        : null;
    updates.expiresAt = nextExpiry;
    rtdbUpdates.expiresAt = nextExpiry ? nextExpiry.toMillis() : null;
  }
  if (typeof patch.isActive === 'boolean') {
    updates.isActive = patch.isActive;
    rtdbUpdates.isActive = patch.isActive;
  }
  if (typeof patch.newPassword === 'string' && patch.newPassword.trim().length > 0) {
    const cleanPass = patch.newPassword.trim().slice(0, 128);
    if (cleanPass.length < 4) {
      throw new Error('New password must be at least 4 characters.');
    }
    const passwordSalt = generateSaltHex(16);
    const passwordHash = await hashPasswordPbkdf2(cleanPass, passwordSalt);
    updates.passwordSalt = passwordSalt;
    updates.passwordHash = passwordHash;
    rtdbUpdates.passwordSalt = passwordSalt;
    rtdbUpdates.passwordHash = passwordHash;
  }

  if (existingSnap.exists()) {
    try {
      await updateDoc(docRef, updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  } else {
    // Migrate legacy RTDB-only record into permanent Firestore document on first edit
    const rtdbSnap = await rtdbGet(rtdbRef(rtdb, docPath)).catch(() => null);
    if (!rtdbSnap?.exists()) {
      throw new Error(`Account "${cleanId}" was not found in the database.`);
    }
    const legacy = normalizeRecord(
      rtdbSnap.val() as Partial<FirebaseAccessAccount>,
      cleanId,
      'rtdb'
    );
    if (!legacy) {
      throw new Error(`Account "${cleanId}" has invalid stored credentials.`);
    }
    try {
      await setDoc(docRef, {
        accessId: cleanId,
        label: (updates.label as string) ?? legacy.label ?? 'Authorized Operator',
        isActive: (updates.isActive as boolean) ?? legacy.isActive,
        passwordSalt: (updates.passwordSalt as string) ?? legacy.passwordSalt,
        passwordHash: (updates.passwordHash as string) ?? legacy.passwordHash,
        createdByUid: currentUser.uid,
        workspaceUid: (updates.workspaceUid as string) ?? legacy.workspaceUid ?? cleanId,
        permissions: (updates.permissions as AccessAccountPermission[]) ?? legacy.permissions ?? [...DEFAULT_ACCESS_PERMISSIONS],
        expiresAt:
          patch.expiresAtMs !== undefined
            ? updates.expiresAt
            : toEpochMillis(legacy.expiresAt) !== null
              ? Timestamp.fromMillis(toEpochMillis(legacy.expiresAt)!)
              : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    }
  }

  // Best-effort RTDB mirror
  void rtdbUpdate(rtdbRef(rtdb, docPath), rtdbUpdates).catch(() => {});

  const refreshed = await getDoc(docRef);
  if (!refreshed.exists()) {
    throw new Error('Database update verification failed. Please refresh and check.');
  }
  const normalized = normalizeRecord(
    refreshed.data() as Partial<FirebaseAccessAccount>,
    cleanId,
    'firestore'
  );
  if (!normalized) {
    throw new Error('Saved record could not be read back from the database.');
  }
  return normalized;
}

export async function toggleFirebaseAccessAccount(
  accessId: string,
  nextActive: boolean
): Promise<void> {
  await updateFirebaseAccessAccount(accessId, { isActive: nextActive });
}

export async function resetFirebaseAccessAccountPassword(
  accessId: string,
  newPassword: string
): Promise<void> {
  await updateFirebaseAccessAccount(accessId, { newPassword, isActive: true });
}

export async function deleteFirebaseAccessAccount(accessId: string): Promise<void> {
  requireVerifiedOwnerAdmin();
  const cleanId = normalizeAccessAccountId(accessId);
  if (cleanId.length < 3) {
    throw new Error('Invalid Login ID.');
  }
  const docPath = `${ACCESS_ACCOUNTS_COLLECTION}/${cleanId}`;
  try {
    await deleteDoc(doc(db, ACCESS_ACCOUNTS_COLLECTION, cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
  // Best-effort cleanup of any legacy RTDB copy
  void rtdbRemove(rtdbRef(rtdb, docPath)).catch(() => {});
}
