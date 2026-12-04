import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { KabaddiScoreboardState } from '../types/kabaddi';
import type { FirestoreConnectionStatus } from './firestoreLiveSync';

const KABADDI_COLLECTION = 'liveKabaddi';

/**
 * Canonical uppercase Kabaddi room ID (`KABADDI_<UID>`) shared identically
 * between Mobile Controller, Express SSE Hub, Firestore `/liveKabaddi/{roomId}`,
 * and vMix `/kabaddi-overlay?id=<uid>`.
 */
export function sanitizeKabaddiRoomId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .slice(0, 64);
  return cleaned || 'KABADDI_DEFAULT';
}

function sanitizeDeviceId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 80);
  return cleaned || 'kbd_client';
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return null as unknown as T;
  if (typeof value === 'number') return (Number.isFinite(value) ? value : 0) as unknown as T;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined && typeof v !== 'function')
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || typeof v === 'function') continue;
      out[k] = stripUndefinedDeep(v);
    }
    return out as T;
  }
  return null as unknown as T;
}

const knownExistingRooms = new Set<string>();

export async function pushKabaddiBoardToFirestore(
  rawRoomId: string,
  boardState: KabaddiScoreboardState,
  deviceId: string
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;

  const roomId = sanitizeKabaddiRoomId(rawRoomId);
  const path = `${KABADDI_COLLECTION}/${roomId}`;
  const ref = doc(db, KABADDI_COLLECTION, roomId);
  const revision = Math.max(1, Math.min(100_000_000, Math.trunc(boardState.revision || 1)));
  const cleanDevice = sanitizeDeviceId(deviceId);
  const cleanState = stripUndefinedDeep(boardState);

  try {
    if (!knownExistingRooms.has(roomId)) {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        knownExistingRooms.add(roomId);
      }
    }

    if (knownExistingRooms.has(roomId)) {
      await updateDoc(ref, {
        revision,
        deviceId: cleanDevice,
        boardState: cleanState,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        roomId,
        ownerUid: user.uid,
        revision,
        deviceId: cleanDevice,
        boardState: cleanState,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownExistingRooms.add(roomId);
    }
    return true;
  } catch (err) {
    knownExistingRooms.delete(roomId);
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      return false;
    }
  }
}

export function subscribeKabaddiBoardFromFirestore(
  rawRoomId: string,
  onBoard: (board: KabaddiScoreboardState) => void,
  onStatusChange?: (status: FirestoreConnectionStatus) => void
): Unsubscribe {
  const roomId = sanitizeKabaddiRoomId(rawRoomId);
  const path = `${KABADDI_COLLECTION}/${roomId}`;
  const ref = doc(db, KABADDI_COLLECTION, roomId);

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.metadata.hasPendingWrites) {
        onStatusChange?.('syncing');
      } else if (snap.metadata.fromCache) {
        onStatusChange?.(
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'offline'
            : 'reconnecting'
        );
      } else {
        onStatusChange?.('connected');
      }
      if (!snap.exists()) return;
      knownExistingRooms.add(roomId);
      const data = snap.data() as { boardState?: KabaddiScoreboardState };
      if (data?.boardState && typeof data.boardState === 'object') {
        onBoard(data.boardState);
      }
    },
    (err) => {
      const msg = err?.message?.toLowerCase() || '';
      if (msg.includes('offline') || msg.includes('unavailable')) {
        onStatusChange?.('offline');
        return;
      }
      onStatusChange?.('reconnecting');
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        // Logged by handleFirestoreError
      }
    }
  );
}
