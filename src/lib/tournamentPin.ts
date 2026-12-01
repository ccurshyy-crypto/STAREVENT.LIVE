import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { Tournament } from '../types/cricketSuite';

export const PIN_ADMIN_EMAIL = 'starevent01@gmail.com';
export const TOURNAMENTS_COLLECTION = 'tournaments';
export const MAX_PIN_FAILED_ATTEMPTS = 3;

const SESSION_UNLOCK_PREFIX = 'starevent_tour_pin_unlocked_v1:';
const DOC_ID_CLEAN_RE = /[^a-zA-Z0-9_-]/g;

export interface TournamentPinState {
  pinCode: string;
  isPinEnabled: boolean;
  isPinLocked: boolean;
  failedAttempts: number;
}

export interface FirestoreTournamentRecord extends TournamentPinState {
  id: string;
  name: string;
  shortName: string;
  location: string;
  tournamentType: string;
  ballType: string;
  matchFormat: string;
  oversPerInnings: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  status: string;
  ownerUid?: string;
}

export function isPinAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === PIN_ADMIN_EMAIL;
}

/**
 * Checks whether the current user is the authorized Admin (`starevent01@gmail.com`).
 * Supports both Firebase Auth sign-in and OverlayAccess email session.
 */
export function isPinAdminUser(
  fbUser?: User | null,
  sessionEmail?: string | null
): boolean {
  if (fbUser?.email && isPinAdminEmail(fbUser.email)) {
    return true;
  }
  if (sessionEmail && isPinAdminEmail(sessionEmail)) {
    return true;
  }
  return false;
}

export function sanitizeTournamentDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(DOC_ID_CLEAN_RE, '_')
    .slice(0, 128);
  return cleaned || `tour_${Date.now()}`;
}

export function sanitizeSixDigitPin(raw: string): string {
  return String(raw || '')
    .replace(/\D/g, '')
    .slice(0, 6);
}

export function isValidSixDigitPin(pin: string | undefined | null): boolean {
  return typeof pin === 'string' && /^\d{6}$/.test(pin);
}

export function generateSixDigitPin(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    const num = 100000 + (arr[0] % 900000);
    return String(num);
  }
  return String(100000 + Math.floor(Math.random() * 900000));
}

export function getTournamentPinState(
  tournament?: Partial<Tournament> | Partial<FirestoreTournamentRecord> | null
): TournamentPinState {
  const pinCode = sanitizeSixDigitPin(tournament?.pinCode || '');
  const isPinEnabled = Boolean(tournament?.isPinEnabled);
  const failedAttempts = Math.max(
    0,
    Math.min(MAX_PIN_FAILED_ATTEMPTS, Math.floor(Number(tournament?.failedAttempts) || 0))
  );
  const isPinLocked =
    Boolean(tournament?.isPinLocked) || failedAttempts >= MAX_PIN_FAILED_ATTEMPTS;

  return {
    pinCode,
    isPinEnabled,
    isPinLocked,
    failedAttempts,
  };
}

export function buildTournamentPinWhatsAppUrl(
  tournamentName: string,
  pinCode: string
): string {
  const cleanName = String(tournamentName || 'Cricket Tournament').trim();
  const cleanPin = sanitizeSixDigitPin(pinCode);
  const text =
    `Star Event Live — Tournament Access PIN\n` +
    `Tournament: ${cleanName}\n` +
    `6-Digit PIN: ${cleanPin}\n` +
    `Enter this PIN to unlock and open the tournament.`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// ==================== SESSION STORAGE UNLOCK CACHE ====================
// Stores unlocked state per tournament in sessionStorage so live scoring and
// overlay updates never re-prompt or perform redundant Firestore reads.

export function isTournamentPinUnlockedInSession(
  tournamentId: string,
  currentPinCode?: string
): boolean {
  if (typeof window === 'undefined' || !tournamentId) return false;
  try {
    const saved = window.sessionStorage.getItem(
      `${SESSION_UNLOCK_PREFIX}${tournamentId}`
    );
    if (!saved) return false;
    if (currentPinCode && isValidSixDigitPin(currentPinCode)) {
      return saved === currentPinCode;
    }
    return saved.length > 0;
  } catch {
    return false;
  }
}

export function markTournamentPinUnlockedInSession(
  tournamentId: string,
  pinCode: string
): void {
  if (typeof window === 'undefined' || !tournamentId) return;
  try {
    window.sessionStorage.setItem(
      `${SESSION_UNLOCK_PREFIX}${tournamentId}`,
      sanitizeSixDigitPin(pinCode) || 'unlocked'
    );
  } catch {
    // Ignore sessionStorage privacy restrictions
  }
}

export function clearTournamentPinSessionUnlock(tournamentId: string): void {
  if (typeof window === 'undefined' || !tournamentId) return;
  try {
    window.sessionStorage.removeItem(`${SESSION_UNLOCK_PREFIX}${tournamentId}`);
  } catch {
    // Ignore sessionStorage errors
  }
}

// ==================== ERROR EXTRACTION ====================

export function extractFirebaseError(error: unknown): {
  code: string;
  message: string;
} {
  let code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  let message =
    error instanceof Error ? error.message : String(error ?? 'Unknown error');

  if (message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(message) as { code?: string; error?: string };
      if (parsed.code) code = parsed.code;
      if (parsed.error) message = parsed.error;
    } catch {
      // Keep original message
    }
  }

  return { code: code || 'unknown', message };
}

// ==================== LIGHTWEIGHT FIRESTORE WRITES ====================

/**
 * Saves tournament details + 6-digit PIN fields directly on `tournaments/{tournamentId}`
 * in a single lightweight write (0 pre-reads, no extra collections).
 */
export async function saveTournamentToFirestore(
  tournament: Tournament
): Promise<{ ok: boolean; skippedNoAuth?: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return { ok: false, skippedNoAuth: true };
  }

  const docId = sanitizeTournamentDocId(tournament.id);
  const ref = doc(db, TOURNAMENTS_COLLECTION, docId);
  const pin = getTournamentPinState(tournament);

  const payload = {
    id: docId,
    name: String(tournament.name || '').trim().slice(0, 140),
    shortName: String(tournament.shortName || '').trim().slice(0, 32),
    location: String(tournament.location || '').trim().slice(0, 120),
    tournamentType: String(tournament.tournamentType || 'League + Knockout').slice(0, 40),
    ballType: String(tournament.ballType || 'Tennis').slice(0, 32),
    matchFormat: String(tournament.matchFormat || 'T10').slice(0, 32),
    oversPerInnings: Math.max(1, Math.min(50, Math.floor(Number(tournament.oversPerInnings) || 6))),
    startDate: String(tournament.startDate || '').slice(0, 20),
    endDate: String(tournament.endDate || '').slice(0, 20),
    isActive: Boolean(tournament.isActive),
    status: String(tournament.status || 'active').slice(0, 20),
    pinCode: pin.pinCode,
    isPinEnabled: pin.isPinEnabled,
    isPinLocked: pin.isPinLocked,
    failedAttempts: pin.failedAttempts,
    ownerUid: currentUser.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload, { merge: true });
    return { ok: true };
  } catch (err) {
    const details = extractFirebaseError(err);
    console.error('[TournamentPin] Failed to save tournament:', details);
    try {
      handleFirestoreError(err, OperationType.WRITE, `${TOURNAMENTS_COLLECTION}/${docId}`);
    } catch {
      // Logged with structured error info
    }
    return {
      ok: false,
      error: `${details.code}: ${details.message}`,
    };
  }
}

/**
 * Updates ONLY the changed PIN fields on `tournaments/{tournamentId}` in a single
 * lightweight `updateDoc` write (falls back to single `setDoc(..., { merge: true })`
 * only if the document did not exist yet).
 */
export async function updateTournamentPinInFirestore(
  tournamentId: string,
  patch: Partial<TournamentPinState>,
  fallbackTournament?: Partial<Tournament> | Partial<FirestoreTournamentRecord>
): Promise<{ ok: boolean; skippedNoAuth?: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return { ok: false, skippedNoAuth: true };
  }

  const docId = sanitizeTournamentDocId(tournamentId);
  const ref = doc(db, TOURNAMENTS_COLLECTION, docId);

  const fields: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.pinCode !== undefined) {
    fields.pinCode = sanitizeSixDigitPin(patch.pinCode);
  }
  if (patch.isPinEnabled !== undefined) {
    fields.isPinEnabled = Boolean(patch.isPinEnabled);
  }
  if (patch.isPinLocked !== undefined) {
    fields.isPinLocked = Boolean(patch.isPinLocked);
  }
  if (patch.failedAttempts !== undefined) {
    fields.failedAttempts = Math.max(
      0,
      Math.min(MAX_PIN_FAILED_ATTEMPTS, Math.floor(Number(patch.failedAttempts) || 0))
    );
  }

  try {
    await updateDoc(ref, fields);
    return { ok: true };
  } catch (err) {
    const details = extractFirebaseError(err);
    // If document doesn't exist in Firestore yet, write it once with merge: true
    if (
      details.code === 'not-found' ||
      details.message.toLowerCase().includes('no document to update')
    ) {
      try {
        const basePin = getTournamentPinState({
          ...fallbackTournament,
          ...patch,
        });
        await setDoc(
          ref,
          {
            id: docId,
            name: String(fallbackTournament?.name || docId).trim().slice(0, 140),
            shortName: String(fallbackTournament?.shortName || '').trim().slice(0, 32),
            location: String(fallbackTournament?.location || '').trim().slice(0, 120),
            tournamentType: String(fallbackTournament?.tournamentType || 'League + Knockout').slice(0, 40),
            ballType: String(fallbackTournament?.ballType || 'Tennis').slice(0, 32),
            matchFormat: String(fallbackTournament?.matchFormat || 'T10').slice(0, 32),
            oversPerInnings: Math.max(
              1,
              Math.min(50, Math.floor(Number(fallbackTournament?.oversPerInnings) || 6))
            ),
            startDate: String(fallbackTournament?.startDate || '').slice(0, 20),
            endDate: String(fallbackTournament?.endDate || '').slice(0, 20),
            isActive: Boolean(fallbackTournament?.isActive ?? true),
            status: String(fallbackTournament?.status || 'active').slice(0, 20),
            pinCode: basePin.pinCode,
            isPinEnabled: basePin.isPinEnabled,
            isPinLocked: basePin.isPinLocked,
            failedAttempts: basePin.failedAttempts,
            ownerUid: currentUser.uid,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        return { ok: true };
      } catch (innerErr) {
        const innerDetails = extractFirebaseError(innerErr);
        console.error('[TournamentPin] Failed to create/merge tournament PIN:', innerDetails);
        return { ok: false, error: `${innerDetails.code}: ${innerDetails.message}` };
      }
    }

    console.error('[TournamentPin] Failed to update tournament PIN:', details);
    try {
      handleFirestoreError(err, OperationType.UPDATE, `${TOURNAMENTS_COLLECTION}/${docId}`);
    } catch {
      // Logged with structured error info
    }
    return {
      ok: false,
      error: `${details.code}: ${details.message}`,
    };
  }
}

/**
 * One-shot load of tournaments for the Admin panel (`starevent01@gmail.com`).
 * Uses a single bounded `getDocs` (no polling loops or continuous listeners).
 */
export async function fetchAllTournamentsForAdminOnce(): Promise<FirestoreTournamentRecord[]> {
  const currentUser = auth.currentUser;
  if (!currentUser || !isPinAdminEmail(currentUser.email)) {
    return [];
  }

  try {
    const q = query(collection(db, TOURNAMENTS_COLLECTION), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const pin = getTournamentPinState({
        pinCode: typeof data.pinCode === 'string' ? data.pinCode : '',
        isPinEnabled: Boolean(data.isPinEnabled),
        isPinLocked: Boolean(data.isPinLocked),
        failedAttempts: Number(data.failedAttempts) || 0,
      });
      return {
        id: String(data.id || d.id),
        name: String(data.name || d.id),
        shortName: String(data.shortName || ''),
        location: String(data.location || ''),
        tournamentType: String(data.tournamentType || 'League + Knockout'),
        ballType: String(data.ballType || 'Tennis'),
        matchFormat: String(data.matchFormat || 'T10'),
        oversPerInnings: Math.max(1, Math.floor(Number(data.oversPerInnings) || 6)),
        startDate: String(data.startDate || ''),
        endDate: String(data.endDate || ''),
        isActive: Boolean(data.isActive),
        status: String(data.status || 'active'),
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : undefined,
        ...pin,
      };
    });
  } catch (err) {
    const details = extractFirebaseError(err);
    console.error('[TournamentPin] Failed to load tournaments:', details);
    handleFirestoreError(err, OperationType.LIST, TOURNAMENTS_COLLECTION);
  }
}
