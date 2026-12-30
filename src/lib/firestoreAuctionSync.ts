import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type FieldValue,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AuctionBoardState,
  AuctionPlayerStatus,
  AuctionStyleId,
} from '../types/auction';

const COLLECTION = 'liveAuctions';
const ROOM_CLEAN_RE = /[^a-zA-Z0-9_-]/g;

export interface FirestoreLiveAuctionDoc {
  roomId: string;
  ownerUid: string;
  currentBid: number;
  leadingTeam: string;
  basePts: number;
  playerName: string;
  playerRole: string;
  playerAge: string;
  playerLoc: string;
  playerPrev: string;
  playerStatus: AuctionPlayerStatus;
  style: AuctionStyleId;
  boardVisible: boolean;
  brandText: string;
  photoZoom: number;
  activeIdx: number;
  playerPhoto: string;
  hammerStrikeNonce: number;
  bidFlashNonce: number;
  revision: number;
  deviceId: string;
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
}

export interface LiveAuctionRemotePatch {
  currentBid: number;
  leadingTeam: string;
  basePts: number;
  playerName: string;
  playerRole: string;
  playerAge: string;
  playerLoc: string;
  playerPrev: string;
  playerStatus: AuctionPlayerStatus;
  style: AuctionStyleId;
  boardVisible: boolean;
  brandText: string;
  photoZoom: number;
  activeIdx: number;
  playerPhoto: string;
  hammerStrikeNonce: number;
  bidFlashNonce: number;
  revision: number;
  deviceId: string;
  updatedAtMs: number;
}

function sanitizeRoomId(rawUid: string): string {
  const cleaned = `auction_${String(rawUid || 'STAR-AUCTION').trim()}`
    .replace(ROOM_CLEAN_RE, '_')
    .slice(0, 64);
  return cleaned || 'auction_STAR-AUCTION';
}

function sanitizeDeviceId(raw: string): string {
  const cleaned = String(raw || 'operator')
    .replace(ROOM_CLEAN_RE, '_')
    .slice(0, 80);
  return cleaned || 'operator';
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function safeStyle(raw: unknown): AuctionStyleId {
  if (raw === 'two-plate' || raw === 'compact' || raw === 'three-plate') {
    return raw;
  }
  return 'three-plate';
}

function safeStatus(raw: unknown): AuctionPlayerStatus {
  if (raw === 'SOLD' || raw === 'UNSOLD') return raw;
  return '';
}

function canWriteFirestore(): boolean {
  const user = auth.currentUser;
  return Boolean(user && user.uid && user.emailVerified);
}

// Track which rooms already exist in Firestore so bid-only pushes can use ultra-fast updateDoc()
const createdRoomsCache = new Set<string>();

function buildFullPayload(
  roomId: string,
  ownerUid: string,
  state: AuctionBoardState,
  deviceId: string,
  includeCreatedAt: boolean
): Omit<FirestoreLiveAuctionDoc, 'createdAt'> & { createdAt?: FieldValue } {
  const activePlayer = state.players[state.activeIdx] ?? state.players[0];
  const rawPhoto = String(activePlayer?.photo || '');
  // Strictly respect Firestore 380KB photo ceiling declared in firebase-blueprint.json
  const safePhoto = rawPhoto.length <= 380000 ? rawPhoto : '';
  const leadingTeam = clampString(
    activePlayer?.soldTo || state.soldTeamInput || '',
    120
  );

  const base: Omit<FirestoreLiveAuctionDoc, 'createdAt'> & { createdAt?: FieldValue } = {
    roomId,
    ownerUid,
    currentBid: clampInt(activePlayer?.currPts ?? 0, 0, 100000000),
    leadingTeam,
    basePts: clampInt(activePlayer?.basePts ?? 0, 0, 100000000),
    playerName: clampString(activePlayer?.name || '', 120),
    playerRole: clampString(activePlayer?.role || '', 80),
    playerAge: clampString(activePlayer?.age || '', 16),
    playerLoc: clampString(activePlayer?.loc || '', 80),
    playerPrev: clampString(activePlayer?.prev || '', 80),
    playerStatus: safeStatus(activePlayer?.status),
    style: safeStyle(state.style),
    boardVisible: Boolean(state.boardVisible),
    brandText: clampString(state.brandText || '', 80),
    photoZoom: clampInt(state.photoZoom ?? 115, 80, 155),
    activeIdx: clampInt(state.activeIdx ?? 0, 0, 5000),
    playerPhoto: safePhoto,
    hammerStrikeNonce: clampInt(state.hammerStrikeNonce ?? 0, 0, 100000000),
    bidFlashNonce: clampInt(state.bidFlashNonce ?? 0, 0, 100000000),
    revision: clampInt(state.revision ?? 1, 1, 100000000),
    deviceId: sanitizeDeviceId(deviceId),
    updatedAt: serverTimestamp(),
  };

  if (includeCreatedAt) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

/**
 * Operator console: Instant bid-only push (writes ONLY currentBid + leadingTeam + nonces)
 * when the room doc already exists, falling back cleanly to full upsert on first write.
 */
export async function pushNewBidToFirestore(
  rawUid: string,
  amount: number,
  teamName: string,
  meta: {
    bidFlashNonce: number;
    revision: number;
    deviceId: string;
    fullStateFallback: AuctionBoardState;
  }
): Promise<boolean> {
  if (!canWriteFirestore()) return false;
  const fallbackPlayer =
    meta.fullStateFallback.players[meta.fullStateFallback.activeIdx] ??
    meta.fullStateFallback.players[0];
  if (!fallbackPlayer || !String(fallbackPlayer.name || '').trim()) return false;
  const roomId = sanitizeRoomId(rawUid);
  const path = `${COLLECTION}/${roomId}`;
  const docRef = doc(db, COLLECTION, roomId);

  if (!createdRoomsCache.has(roomId)) {
    return pushFullAuctionBoardToFirestore(rawUid, meta.fullStateFallback, meta.deviceId);
  }

  try {
    await updateDoc(docRef, {
      currentBid: clampInt(amount, 0, 100000000),
      leadingTeam: clampString(teamName, 120),
      bidFlashNonce: clampInt(meta.bidFlashNonce, 0, 100000000),
      revision: clampInt(meta.revision, 1, 100000000),
      deviceId: sanitizeDeviceId(meta.deviceId),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'not-found') {
      createdRoomsCache.delete(roomId);
      return pushFullAuctionBoardToFirestore(rawUid, meta.fullStateFallback, meta.deviceId);
    }
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch {
      // Structured error logged; SSE & Supabase fallbacks remain active
    }
    return false;
  }
}

/**
 * Operator console: Full live auction board push (player switch, photo, hammer SOLD/UNSOLD, theme).
 */
export async function pushFullAuctionBoardToFirestore(
  rawUid: string,
  state: AuctionBoardState,
  deviceId: string
): Promise<boolean> {
  if (!canWriteFirestore()) return false;
  const user = auth.currentUser;
  if (!user) return false;
  const activePlayer = state.players[state.activeIdx] ?? state.players[0];
  if (!activePlayer || !String(activePlayer.name || '').trim()) return false;

  const roomId = sanitizeRoomId(rawUid);
  const path = `${COLLECTION}/${roomId}`;
  const docRef = doc(db, COLLECTION, roomId);

  try {
    let exists = createdRoomsCache.has(roomId);
    if (!exists) {
      const snap = await getDoc(docRef);
      exists = snap.exists();
      if (exists) {
        createdRoomsCache.add(roomId);
      }
    }

    if (exists) {
      const updatePayload = buildFullPayload(roomId, user.uid, state, deviceId, false);
      // Do not send immutable roomId/ownerUid on update if room owned by another admin-managed record
      const { roomId: _r, ownerUid: _o, ...mutableFields } = updatePayload;
      void _r;
      void _o;
      await updateDoc(docRef, mutableFields);
    } else {
      const createPayload = buildFullPayload(roomId, user.uid, state, deviceId, true);
      await setDoc(docRef, createPayload);
      createdRoomsCache.add(roomId);
    }
    return true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      // Structured error logged; SSE & Supabase remain active
    }
    return false;
  }
}

/**
 * Scoreboard screen (vMix / OBS): Real-time Firebase Firestore onSnapshot listener
 * delivering instant push updates whenever the operator updates bids, team, player, or hammer.
 */
export function subscribeLiveAuctionFromFirestore(
  rawUid: string,
  onRemoteUpdate: (patch: LiveAuctionRemotePatch) => void
): () => void {
  const roomId = sanitizeRoomId(rawUid);
  const path = `${COLLECTION}/${roomId}`;
  const docRef = doc(db, COLLECTION, roomId);

  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data() as Partial<FirestoreLiveAuctionDoc>;
      if (!data || typeof data.currentBid !== 'number') return;

      const updatedAtRaw = data.updatedAt as Timestamp | undefined;
      const updatedAtMs =
        updatedAtRaw && typeof updatedAtRaw.toMillis === 'function'
          ? updatedAtRaw.toMillis()
          : Date.now();

      onRemoteUpdate({
        currentBid: clampInt(data.currentBid, 0, 100000000),
        leadingTeam: clampString(data.leadingTeam || '', 120),
        basePts: clampInt(data.basePts ?? 0, 0, 100000000),
        playerName: clampString(data.playerName || '', 120),
        playerRole: clampString(data.playerRole || '', 80),
        playerAge: clampString(data.playerAge || '', 16),
        playerLoc: clampString(data.playerLoc || '', 80),
        playerPrev: clampString(data.playerPrev || '', 80),
        playerStatus: safeStatus(data.playerStatus),
        style: safeStyle(data.style),
        boardVisible: data.boardVisible !== false,
        brandText: clampString(data.brandText || '', 80),
        photoZoom: clampInt(data.photoZoom ?? 115, 80, 155),
        activeIdx: clampInt(data.activeIdx ?? 0, 0, 5000),
        playerPhoto: String(data.playerPhoto || ''),
        hammerStrikeNonce: clampInt(data.hammerStrikeNonce ?? 0, 0, 100000000),
        bidFlashNonce: clampInt(data.bidFlashNonce ?? 0, 0, 100000000),
        revision: clampInt(data.revision ?? 1, 1, 100000000),
        deviceId: String(data.deviceId || ''),
        updatedAtMs,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Structured error logged; SSE/Supabase remain active
      }
    }
  );
}
