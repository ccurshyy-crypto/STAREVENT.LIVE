import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  createInitialCricketSuiteState,
  ensureMatchInningsIntegrity,
  isTournamentExpired,
  isTournamentUpcoming,
  reconcileMatchCompletion,
} from '../data/cricketSampleData';
import {
  auth,
  signInWithGooglePopup,
  signOutFirebaseAuth,
  subscribeFirebaseAuth,
} from '../firebase';
import {
  applyLiveDocToSuiteState,
  clearLiveFirestoreCache,
  commitLiveScoreboardTransaction,
  fetchLiveScoreboardDocOnce,
  generateActionId,
  subscribeLiveScoreboardDoc,
  type FirestoreLiveMatchDoc,
  type FirestoreLiveScoreboardDoc,
} from '../lib/firestoreLiveSync';
import {
  applyRtdbPayloadToSuiteState,
  enforceOneWayMatchStatus,
  fetchRtdbLiveOnce,
  forceReconnectRtdb,
  getRtdbConnectionSnapshot,
  isMatchMarkedCompleted,
  pushRtdbMatchState,
  resumeRtdbConnection,
  subscribeRtdbConnectionStatus,
  subscribeRtdbMatchAndRoom,
  updateMatchStatusAtomicallyInRtdb,
  type LiveSyncConnectionStatus,
  type RtdbLiveMatchPayload,
} from '../lib/rtdbLiveSync';
import {
  clearWorkspaceSyncCache,
  loadWorkspaceFromFirestore,
  saveWorkspaceToFirestore,
  subscribeWorkspaceRevision,
  subscribeWorkspaceTournaments,
} from '../lib/firestoreWorkspaceSync';
import {
  applyCompactLiveSnapshotToSuiteState,
  applyMinimalLiveScoreDeltaToSuiteState,
  beaconPushRealtimeScoreDelta,
  beaconPushRealtimeScoreboardUpdate,
  buildMinimalLiveScoreDelta,
  fetchLatestRealtimeSnapshot,
  pushRealtimeScoreDelta,
  pushRealtimeScoreboardUpdate,
  sanitizeLiveRoomId,
  subscribeRealtimeScoreboardStream,
  type MinimalLiveScoreDelta,
} from '../lib/realtimeLiveSync';
import {
  beaconPushServerWorkspace,
  fetchServerWorkspace,
  pushServerWorkspace,
  subscribeServerWorkspaceStream,
} from '../lib/realtimeWorkspaceSync';
import {
  beaconSaveTargetedChangesToRtdb,
  beaconSaveWorkspaceToRtdb,
  deleteMatchFromRtdb,
  loadWorkspaceFromRtdb,
  normalizeCloudUserKey,
  saveTargetedChangesToRtdb,
  saveWorkspaceToRtdb,
  subscribeWorkspaceFromRtdb,
} from '../lib/rtdbDatabase';
import {
  toSafeArray,
  toSafeErrorMessage,
  toSafeIsoDateString,
  toSafeNumber,
  toSafeText,
  toSafeTimestampMs,
  toSafeYmdString,
  unwrapFirestoreValues,
} from '../lib/safeRender';
import { CricketSuiteState, OverlayThemeId } from '../types/cricketSuite';

const WORKSPACE_BACKUP_PREFIX = 'starevent_workspace_backup_v1:';
const TOURNAMENT_BACKUP_PREFIX = 'starevent_tournaments_backup_v1:';
const LIVE_SCORE_BACKUP_PREFIX = 'starevent_live_score_v1:';
const LIVE_SEQ_PREFIX = 'starevent_live_seq_v1:';
const PENDING_SYNC_PREFIX = 'starevent_pending_sync_v1:';
const ACTIVE_MATCH_BACKUP_PREFIX = 'starevent_active_match_v1:';
const DELETED_TOURNAMENTS_PREFIX = 'starevent_deleted_tournaments_v1:';
const DELETED_MATCHES_PREFIX = 'starevent_deleted_matches_v1:';
const DELETED_TEAMS_PREFIX = 'starevent_deleted_teams_v1:';
const CHANNEL_PREFIX = 'starevent_cricket_overlay_v2:';

// Stable per-tab device identifier persisted in sessionStorage (survives page refresh
// in the same tab so our own pre-refresh SSE/Supabase replays are never mistaken for
// another device, while keeping every tab/device distinct for real-time sync).
const CLIENT_DEVICE_ID = (() => {
  const SESSION_KEY = 'starevent_tab_device_id_v1';
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(SESSION_KEY);
      if (existing && existing.trim().length >= 8) {
        return existing.trim();
      }
    }
  } catch {
    // ignore storage errors
  }
  let generated = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      generated = crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  if (!generated) {
    generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_KEY, generated);
    }
  } catch {
    // ignore storage errors
  }
  return generated;
})();

export type WorkspaceLoadStatus = 'loading' | 'ready' | 'offline-cache' | 'error';

export function sanitizeUid(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 48);
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function getBackupStorageKeys(cloudUserKey: string, uid: string): string[] {
  const keys = new Set<string>();
  const normCloud = normalizeCloudUserKey(cloudUserKey);
  const normUid = normalizeCloudUserKey(uid);
  if (normCloud) keys.add(normCloud);
  if (normUid) keys.add(normUid);
  return Array.from(keys);
}

const pendingSyncTimerMap = new Map<string, number>();
const pendingSyncLatestMap = new Map<string, { keys: string[]; payload: string }>();

function flushPendingSyncMarker(storageGroupKey: string): void {
  if (typeof window === 'undefined') return;
  const timer = pendingSyncTimerMap.get(storageGroupKey);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    pendingSyncTimerMap.delete(storageGroupKey);
  }
  const entry = pendingSyncLatestMap.get(storageGroupKey);
  if (!entry) return;
  pendingSyncLatestMap.delete(storageGroupKey);
  for (const key of entry.keys) {
    try {
      window.localStorage.setItem(`${PENDING_SYNC_PREFIX}${key}`, entry.payload);
    } catch {
      // ignore storage errors
    }
  }
}

function markPendingSync(
  cloudUserKey: string,
  uid: string,
  revision: number,
  updatedAt: number,
  immediate = false
): void {
  if (typeof window === 'undefined') return;
  const keys = getBackupStorageKeys(cloudUserKey, uid);
  if (keys.length === 0) return;
  const payload = JSON.stringify({
    revision: Math.max(1, revision || 1),
    updatedAt: Math.max(Date.now(), updatedAt || 0),
  });
  const groupKey = keys[0];
  pendingSyncLatestMap.set(groupKey, { keys, payload });
  if (immediate) {
    flushPendingSyncMarker(groupKey);
    return;
  }
  if (!pendingSyncTimerMap.has(groupKey)) {
    const timerId = window.setTimeout(() => {
      flushPendingSyncMarker(groupKey);
    }, 600);
    pendingSyncTimerMap.set(groupKey, timerId);
  }
}

function clearPendingSync(cloudUserKey: string, uid: string): void {
  if (typeof window === 'undefined') return;
  const keys = getBackupStorageKeys(cloudUserKey, uid);
  if (keys.length > 0) {
    const groupKey = keys[0];
    const timer = pendingSyncTimerMap.get(groupKey);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      pendingSyncTimerMap.delete(groupKey);
    }
    pendingSyncLatestMap.delete(groupKey);
  }
  for (const key of keys) {
    try {
      window.localStorage.removeItem(`${PENDING_SYNC_PREFIX}${key}`);
    } catch {
      // ignore storage errors
    }
  }
}

function hasPendingSyncMarker(cloudUserKey: string, uid: string): boolean {
  if (typeof window === 'undefined') return false;
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      if (window.localStorage.getItem(`${PENDING_SYNC_PREFIX}${key}`)) {
        return true;
      }
    } catch {
      // ignore storage errors
    }
  }
  return false;
}

const lastSavedActiveMatchIdCache = new Map<string, string>();

function saveLocalActiveMatchId(cloudUserKey: string, uid: string, matchId: string): void {
  if (typeof window === 'undefined' || !matchId) return;
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    if (lastSavedActiveMatchIdCache.get(key) === matchId) continue;
    lastSavedActiveMatchIdCache.set(key, matchId);
    try {
      window.localStorage.setItem(`${ACTIVE_MATCH_BACKUP_PREFIX}${key}`, matchId);
    } catch {
      // ignore storage errors
    }
  }
}

function loadLocalActiveMatchId(cloudUserKey: string, uid: string): string {
  if (typeof window === 'undefined') return '';
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      const val = window.localStorage.getItem(`${ACTIVE_MATCH_BACKUP_PREFIX}${key}`);
      if (val && val.trim()) {
        const trimmed = val.trim();
        lastSavedActiveMatchIdCache.set(key, trimmed);
        return trimmed;
      }
    } catch {
      // ignore storage errors
    }
  }
  return '';
}

function clearLocalActiveMatchId(cloudUserKey: string, uid: string): void {
  if (typeof window === 'undefined') return;
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    lastSavedActiveMatchIdCache.delete(key);
    try {
      window.localStorage.removeItem(`${ACTIVE_MATCH_BACKUP_PREFIX}${key}`);
    } catch {
      // ignore storage errors
    }
  }
}

function clearLocalLiveMatchScoreBackup(
  cloudUserKey: string,
  uid: string,
  matchIds?: ReadonlySet<string>
): void {
  if (typeof window === 'undefined') return;
  const keys = getBackupStorageKeys(cloudUserKey, uid);
  for (const [mapKey, entry] of Array.from(pendingLiveBackupWrites.entries())) {
    if (!matchIds || matchIds.has(entry.payload.matchId)) {
      pendingLiveBackupWrites.delete(mapKey);
    }
  }
  for (const key of keys) {
    const storageKey = `${LIVE_SCORE_BACKUP_PREFIX}${key}`;
    try {
      if (!matchIds) {
        window.localStorage.removeItem(storageKey);
        continue;
      }
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { matchId?: string } | null;
      if (!parsed?.matchId || matchIds.has(String(parsed.matchId))) {
        window.localStorage.removeItem(storageKey);
      }
    } catch {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // ignore storage errors
      }
    }
  }
}

function convertMaybeMapToList<T extends { id?: string }>(raw: unknown): T[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is T => Boolean(item && typeof item === 'object'));
  }
  if (typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .map(([k, v]) => {
        if (!v || typeof v !== 'object') return null;
        const obj = v as T;
        return obj.id ? obj : ({ ...obj, id: k } as T);
      })
      .filter((item): item is T => Boolean(item));
  }
  return [];
}

const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
function getSafeUpdatedAt(state: CricketSuiteState | null | undefined): number {
  const ts = getUpdatedAt(state);
  if (ts <= 0) return 0;
  const now = Date.now();
  return ts > now + MAX_FUTURE_SKEW_MS ? now : ts;
}

function loadDeletedTournamentIds(cloudUserKey: string, uid: string): Set<string> {
  const result = new Set<string>();
  if (typeof window === 'undefined') return result;
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      const raw = window.localStorage.getItem(`${DELETED_TOURNAMENTS_PREFIX}${key}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string' && id.trim()) {
            result.add(id.trim());
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return result;
}

function updateDeletedTournamentIds(
  cloudUserKey: string,
  uid: string,
  addIds: string[],
  removeIds: string[] = []
): void {
  if (typeof window === 'undefined') return;
  if (addIds.length === 0 && removeIds.length === 0) return;
  const current = loadDeletedTournamentIds(cloudUserKey, uid);
  for (const id of addIds) {
    if (id) current.add(id);
  }
  for (const id of removeIds) {
    if (id) current.delete(id);
  }
  const serialized = JSON.stringify(Array.from(current).slice(-100));
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      window.localStorage.setItem(`${DELETED_TOURNAMENTS_PREFIX}${key}`, serialized);
    } catch {
      // ignore storage quota errors
    }
  }
}

function loadDeletedMatchIds(cloudUserKey: string, uid: string): Set<string> {
  const result = new Set<string>();
  if (typeof window === 'undefined') return result;
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      const raw = window.localStorage.getItem(`${DELETED_MATCHES_PREFIX}${key}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string' && id.trim()) {
            result.add(id.trim());
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return result;
}

function updateDeletedMatchIds(
  cloudUserKey: string,
  uid: string,
  addIds: string[],
  removeIds: string[] = []
): void {
  if (typeof window === 'undefined') return;
  if (addIds.length === 0 && removeIds.length === 0) return;
  const current = loadDeletedMatchIds(cloudUserKey, uid);
  for (const id of addIds) {
    if (id) current.add(id);
  }
  for (const id of removeIds) {
    if (id) current.delete(id);
  }
  const serialized = JSON.stringify(Array.from(current).slice(-300));
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      window.localStorage.setItem(`${DELETED_MATCHES_PREFIX}${key}`, serialized);
    } catch {
      // ignore storage quota errors
    }
  }
}

function loadDeletedTeamIds(cloudUserKey: string, uid: string): Set<string> {
  const result = new Set<string>();
  if (typeof window === 'undefined') return result;
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      const raw = window.localStorage.getItem(`${DELETED_TEAMS_PREFIX}${key}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string' && id.trim()) {
            result.add(id.trim());
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return result;
}

function updateDeletedTeamIds(
  cloudUserKey: string,
  uid: string,
  addIds: string[],
  removeIds: string[] = []
): void {
  if (typeof window === 'undefined') return;
  if (addIds.length === 0 && removeIds.length === 0) return;
  const current = loadDeletedTeamIds(cloudUserKey, uid);
  for (const id of addIds) {
    if (id) current.add(id);
  }
  for (const id of removeIds) {
    if (id) current.delete(id);
  }
  const serialized = JSON.stringify(Array.from(current).slice(-300));
  for (const key of getBackupStorageKeys(cloudUserKey, uid)) {
    try {
      window.localStorage.setItem(`${DELETED_TEAMS_PREFIX}${key}`, serialized);
    } catch {
      // ignore storage quota errors
    }
  }
}

interface LightweightTournamentBackup {
  version: 1;
  userKey: string;
  revision: number;
  updatedAt: number;
  activeTournamentId: string;
  tournaments: CricketSuiteState['tournaments'];
}

function stripHeavyMediaForLocalBackup(state: CricketSuiteState): CricketSuiteState {
  return {
    ...state,
    user: {
      ...state.user,
      channelLogoUrl:
        typeof state.user?.channelLogoUrl === 'string' &&
        state.user.channelLogoUrl.startsWith('data:image/') &&
        state.user.channelLogoUrl.length > 40_000
          ? ''
          : state.user?.channelLogoUrl || '',
    },
    tournaments: state.tournaments.map((t) => ({
      ...t,
      logoUrl:
        typeof t.logoUrl === 'string' && t.logoUrl.startsWith('data:image/') && t.logoUrl.length > 40_000
          ? ''
          : t.logoUrl || '',
    })),
    teams: state.teams.map((tm) => ({
      ...tm,
      logoUrl:
        typeof tm.logoUrl === 'string' && tm.logoUrl.startsWith('data:image/') && tm.logoUrl.length > 30_000
          ? ''
          : tm.logoUrl || '',
      players: Array.isArray(tm.players)
        ? tm.players.map((p) => ({
            ...p,
            photoUrl:
              typeof p.photoUrl === 'string' && p.photoUrl.startsWith('data:image/')
                ? ''
                : p.photoUrl || '',
          }))
        : [],
    })),
    matches: state.matches.map((m) => ({
      ...m,
      undoStack: [],
    })),
  };
}

interface LocalLiveMatchScoreBackup {
  version: 1;
  matchId: string;
  tournamentId: string;
  seq: number;
  revision: number;
  updatedAt: number;
  match: CricketSuiteState['matches'][number];
  teams?: CricketSuiteState['teams'];
}

const liveSeqMemoryCache = new Map<string, number>();
let liveSeqFlushTimer: number | null = null;
const pendingLiveBackupWrites = new Map<
  string,
  {
    keys: string[];
    payload: LocalLiveMatchScoreBackup;
  }
>();
let liveBackupWriteTimer: number | null = null;

function flushPendingLocalLiveBackups(): void {
  if (typeof window === 'undefined') return;
  if (liveBackupWriteTimer !== null) {
    window.clearTimeout(liveBackupWriteTimer);
    liveBackupWriteTimer = null;
  }
  if (liveSeqFlushTimer !== null) {
    window.clearTimeout(liveSeqFlushTimer);
    liveSeqFlushTimer = null;
  }
  liveSeqMemoryCache.forEach((seqVal, cleanRoom) => {
    try {
      window.localStorage.setItem(`${LIVE_SEQ_PREFIX}${cleanRoom}`, String(seqVal));
    } catch {
      // ignore storage quota
    }
  });
  pendingLiveBackupWrites.forEach(({ keys, payload }) => {
    let serialized = '';
    try {
      serialized = JSON.stringify(payload);
    } catch {
      return;
    }
    for (const key of keys) {
      try {
        window.localStorage.setItem(`${LIVE_SCORE_BACKUP_PREFIX}${key}`, serialized);
      } catch {
        // ignore quota errors
      }
    }
  });
  pendingLiveBackupWrites.clear();
}

function readNextLiveSeq(roomId: string, minFloor = 0): number {
  const cleanRoom = sanitizeLiveRoomId(roomId);
  let stored = liveSeqMemoryCache.get(cleanRoom) ?? 0;
  if (stored === 0 && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(`${LIVE_SEQ_PREFIX}${cleanRoom}`);
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) stored = Math.floor(parsed);
    } catch {
      // ignore storage errors
    }
  }
  const next = Math.max(stored, Math.floor(minFloor || 0)) + 1;
  liveSeqMemoryCache.set(cleanRoom, next);
  if (typeof window !== 'undefined' && liveSeqFlushTimer === null) {
    liveSeqFlushTimer = window.setTimeout(() => {
      liveSeqFlushTimer = null;
      liveSeqMemoryCache.forEach((seqVal, key) => {
        try {
          window.localStorage.setItem(`${LIVE_SEQ_PREFIX}${key}`, String(seqVal));
        } catch {
          // ignore storage quota
        }
      });
    }, 600);
  }
  return next;
}

/**
 * Coalesced per-match live score & lineup backup in `localStorage`.
 * Avoids synchronous JSON serialization on rapid taps while flushing immediately
 * on `immediate = true` or `pagehide` / `beforeunload`.
 */
function saveLocalLiveMatchScoreBackup(
  cloudUserKey: string,
  uid: string,
  state: CricketSuiteState,
  seq: number,
  immediate = false
): void {
  if (typeof window === 'undefined') return;
  const keys = getBackupStorageKeys(cloudUserKey, uid);
  if (keys.length === 0) return;
  const activeMatch =
    state.matches.find((m) => m.id === state.activeMatchId) ?? state.matches[0];
  if (!activeMatch?.id) {
    clearLocalLiveMatchScoreBackup(cloudUserKey, uid);
    return;
  }

  const playingTeamIds = new Set(
    [
      activeMatch.team1Id,
      activeMatch.team2Id,
      activeMatch.innings[0]?.battingTeamId,
      activeMatch.innings[0]?.bowlingTeamId,
      activeMatch.innings[1]?.battingTeamId,
      activeMatch.innings[1]?.bowlingTeamId,
    ].filter(Boolean)
  );
  const leanPlayingTeams = state.teams
    .filter((t) => playingTeamIds.has(t.id))
    .map((t) => ({
      ...t,
      logoUrl:
        typeof t.logoUrl === 'string' && t.logoUrl.startsWith('data:image/') && t.logoUrl.length > 6000
          ? ''
          : t.logoUrl || '',
      players: Array.isArray(t.players)
        ? t.players.map((p) => ({
            ...p,
            photoUrl:
              typeof p.photoUrl === 'string' &&
              p.photoUrl.startsWith('data:image/') &&
              p.photoUrl.length > 6000
                ? ''
                : p.photoUrl || '',
          }))
        : [],
    }));

  const payload: LocalLiveMatchScoreBackup = {
    version: 1,
    matchId: activeMatch.id,
    tournamentId: activeMatch.tournamentId || state.activeTournamentId || '',
    seq: Math.max(1, Math.floor(seq || state.revision || 1)),
    revision: Math.max(1, getRevision(state)),
    updatedAt: Math.max(Date.now(), getUpdatedAt(state)),
    match: {
      ...activeMatch,
      undoStack: [],
    },
    teams: leanPlayingTeams,
  };

  pendingLiveBackupWrites.set(keys[0], { keys, payload });
  if (immediate) {
    flushPendingLocalLiveBackups();
    return;
  }
  if (liveBackupWriteTimer === null) {
    liveBackupWriteTimer = window.setTimeout(() => {
      flushPendingLocalLiveBackups();
    }, 1200);
  }
}

function loadLocalLiveMatchScoreBackup(
  cloudUserKey: string,
  uid: string
): LocalLiveMatchScoreBackup | null {
  if (typeof window === 'undefined') return null;
  const keys = getBackupStorageKeys(cloudUserKey, uid);
  let best: LocalLiveMatchScoreBackup | null = null;
  for (const key of keys) {
    try {
      const raw = window.localStorage.getItem(`${LIVE_SCORE_BACKUP_PREFIX}${key}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<LocalLiveMatchScoreBackup> | null;
      if (!parsed || !parsed.matchId || !parsed.match || typeof parsed.match !== 'object') {
        continue;
      }
      const candidate: LocalLiveMatchScoreBackup = {
        version: 1,
        matchId: String(parsed.matchId),
        tournamentId: String(parsed.tournamentId || ''),
        seq: Math.max(1, Number(parsed.seq) || 1),
        revision: Math.max(1, Number(parsed.revision) || 1),
        updatedAt: Number(parsed.updatedAt) || 0,
        match: parsed.match as CricketSuiteState['matches'][number],
        teams: Array.isArray(parsed.teams) ? (parsed.teams as CricketSuiteState['teams']) : undefined,
      };
      if (
        !best ||
        candidate.seq > best.seq ||
        (candidate.seq === best.seq && candidate.updatedAt > best.updatedAt)
      ) {
        best = candidate;
      }
    } catch {
      // ignore corrupted entry
    }
  }
  return best;
}

const backupCountsMemoryCache = new Map<string, { tournaments: number; matches: number }>();

function readExistingBackupCounts(keys: string[]): { tournaments: number; matches: number } {
  if (typeof window === 'undefined') return { tournaments: 0, matches: 0 };
  const cacheKey = keys.join('|');
  const cached = backupCountsMemoryCache.get(cacheKey);
  if (cached) return cached;
  let maxTournaments = 0;
  let maxMatches = 0;
  for (const key of keys) {
    try {
      const rawT = window.localStorage.getItem(`${TOURNAMENT_BACKUP_PREFIX}${key}`);
      if (rawT) {
        const parsed = JSON.parse(rawT) as Partial<LightweightTournamentBackup> | null;
        if (Array.isArray(parsed?.tournaments)) {
          maxTournaments = Math.max(maxTournaments, parsed.tournaments.length);
        }
      }
      const rawW = window.localStorage.getItem(`${WORKSPACE_BACKUP_PREFIX}${key}`);
      if (rawW) {
        const parsed = JSON.parse(rawW) as Partial<CricketSuiteState> | null;
        if (Array.isArray(parsed?.tournaments)) {
          maxTournaments = Math.max(maxTournaments, parsed.tournaments.length);
        }
        if (Array.isArray(parsed?.matches)) {
          maxMatches = Math.max(maxMatches, parsed.matches.length);
        }
      }
    } catch {
      // ignore malformed storage
    }
  }
  const counts = { tournaments: maxTournaments, matches: maxMatches };
  backupCountsMemoryCache.set(cacheKey, counts);
  return counts;
}

/**
 * Persists a non-destructive backup copy of tournaments and workspace in `localStorage`.
 * NEVER overwrites existing backed-up tournaments or matches with an empty list unless
 * `allowEmptyOverwrite` is explicitly true (user deleted items or confirmed a full workspace reset).
 */
function saveLocalWorkspaceBackup(
  cloudUserKey: string,
  uid: string,
  state: CricketSuiteState,
  allowEmptyOverwrite = false
): void {
  if (typeof window === 'undefined') return;
  const keys = getBackupStorageKeys(cloudUserKey, uid);
  if (keys.length === 0) return;

  if (!allowEmptyOverwrite) {
    const existingCounts = readExistingBackupCounts(keys);
    if (
      (state.tournaments.length === 0 && existingCounts.tournaments > 0) ||
      (state.matches.length === 0 && existingCounts.matches > 0)
    ) {
      return;
    }
  }

  const primaryKey = keys[0];
  const lightweightPayload: LightweightTournamentBackup = {
    version: 1,
    userKey: primaryKey,
    revision: Math.max(1, getRevision(state)),
    updatedAt: Math.max(Date.now(), getUpdatedAt(state)),
    activeTournamentId: state.activeTournamentId || '',
    tournaments: state.tournaments.map((t) => ({
      ...t,
      logoUrl:
        typeof t.logoUrl === 'string' && t.logoUrl.startsWith('data:image/') && t.logoUrl.length > 50_000
          ? ''
          : t.logoUrl || '',
    })),
  };

  let serializedLight = '';
  try {
    serializedLight = JSON.stringify(lightweightPayload);
  } catch {
    return;
  }

  let serializedWorkspace = '';
  try {
    const compact = compactStateForPersistence(state);
    const rawWs = JSON.stringify(compact);
    serializedWorkspace =
      rawWs.length <= 900_000 ? rawWs : JSON.stringify(stripHeavyMediaForLocalBackup(compact));
  } catch {
    try {
      serializedWorkspace = JSON.stringify(stripHeavyMediaForLocalBackup(state));
    } catch {
      serializedWorkspace = '';
    }
  }

  // Keep memory cache in sync so subsequent saves never re-parse localStorage
  backupCountsMemoryCache.set(keys.join('|'), {
    tournaments: state.tournaments.length,
    matches: state.matches.length,
  });

  for (const key of keys) {
    try {
      window.localStorage.setItem(`${TOURNAMENT_BACKUP_PREFIX}${key}`, serializedLight);
    } catch {
      // If quota is tight, save without any logo data URIs so tournaments are never lost
      try {
        const ultraLight = JSON.stringify({
          ...lightweightPayload,
          tournaments: lightweightPayload.tournaments.map((t) => ({
            ...t,
            logoUrl: t.logoUrl?.startsWith('data:image/') ? '' : t.logoUrl || '',
          })),
        });
        window.localStorage.setItem(`${TOURNAMENT_BACKUP_PREFIX}${key}`, ultraLight);
      } catch {
        // ignore storage unavailable
      }
    }
    if (serializedWorkspace) {
      try {
        window.localStorage.setItem(`${WORKSPACE_BACKUP_PREFIX}${key}`, serializedWorkspace);
      } catch {
        try {
          window.localStorage.setItem(
            `${WORKSPACE_BACKUP_PREFIX}${key}`,
            JSON.stringify(stripHeavyMediaForLocalBackup(state))
          );
        } catch {
          // Lightweight tournament backup already succeeded above
        }
      }
    }
  }
}

/**
 * Loads the persisted `localStorage` backup copy (both full workspace and lightweight
 * tournament backup) without ever clearing or mutating storage.
 */
function loadLocalWorkspaceBackup(
  cloudUserKey: string,
  uid: string,
  userLabel?: string
): CricketSuiteState | null {
  if (typeof window === 'undefined' || !uid) return null;
  const keys = getBackupStorageKeys(cloudUserKey, uid);
  if (keys.length === 0) return null;

  const workspaceCandidates: CricketSuiteState[] = [];
  const tournamentBackupCandidates: LightweightTournamentBackup[] = [];

  for (const key of keys) {
    try {
      const rawW = window.localStorage.getItem(`${WORKSPACE_BACKUP_PREFIX}${key}`);
      if (rawW) {
        const parsed = JSON.parse(rawW) as Partial<CricketSuiteState> | null;
        const norm = normalizeLoadedState(parsed, uid, userLabel);
        if (norm) workspaceCandidates.push(norm);
      }
    } catch {
      // ignore corrupted entry
    }
    try {
      const rawT = window.localStorage.getItem(`${TOURNAMENT_BACKUP_PREFIX}${key}`);
      if (rawT) {
        const parsed = JSON.parse(rawT) as Partial<LightweightTournamentBackup> | null;
        if (parsed && Array.isArray(parsed.tournaments) && parsed.tournaments.length > 0) {
          tournamentBackupCandidates.push({
            version: 1,
            userKey: typeof parsed.userKey === 'string' ? parsed.userKey : key,
            revision: Math.max(1, Number(parsed.revision) || 1),
            updatedAt: Number(parsed.updatedAt) || 0,
            activeTournamentId:
              typeof parsed.activeTournamentId === 'string' ? parsed.activeTournamentId : '',
            tournaments: parsed.tournaments,
          });
        }
      }
    } catch {
      // ignore corrupted entry
    }
  }

  workspaceCandidates.sort(compareCloudStatesDesc);
  tournamentBackupCandidates.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const bestWorkspace = workspaceCandidates[0] ?? null;
  const bestTourBackup = tournamentBackupCandidates[0] ?? null;

  if (!bestWorkspace && !bestTourBackup) return null;

  // Union-merge tournaments across ALL backup candidates (all storage keys & lightweight backups)
  // so old/expired tournaments cached under any key variant are never lost!
  const allTourMap = new Map<string, CricketSuiteState['tournaments'][number]>();
  for (const ws of [...workspaceCandidates].reverse()) {
    for (const t of ws.tournaments || []) {
      if (!t?.id) continue;
      const prevT = allTourMap.get(t.id);
      allTourMap.set(t.id, prevT ? { ...prevT, ...t, logoUrl: t.logoUrl || prevT.logoUrl || '' } : t);
    }
  }
  for (const tb of [...tournamentBackupCandidates].reverse()) {
    for (const t of tb.tournaments || []) {
      if (!t?.id) continue;
      const prevT = allTourMap.get(t.id);
      allTourMap.set(t.id, prevT ? { ...prevT, ...t, logoUrl: t.logoUrl || prevT.logoUrl || '' } : t);
    }
  }

  if (!bestWorkspace && bestTourBackup) {
    const base = createInitialCricketSuiteState(uid, userLabel);
    return normalizeLoadedState(
      {
        ...base,
        revision: bestTourBackup.revision,
        updatedAt: bestTourBackup.updatedAt,
        activeTournamentId: bestTourBackup.activeTournamentId,
        tournaments: allTourMap.size > 0 ? Array.from(allTourMap.values()) : bestTourBackup.tournaments,
      },
      uid,
      userLabel
    );
  }

  let resolved: CricketSuiteState | null = bestWorkspace;

  if (resolved && allTourMap.size > 0) {
    const existingIds = new Set(resolved.tournaments.map((t) => t.id));
    const added = Array.from(allTourMap.keys()).some((id) => !existingIds.has(id));
    if (added) {
      const reconciled = reconcileActiveTournamentList(
        Array.from(allTourMap.values()),
        bestTourBackup?.activeTournamentId || resolved.activeTournamentId
      );
      resolved = {
        ...resolved,
        updatedAt: Math.max(resolved.updatedAt || 0, bestTourBackup?.updatedAt || 0),
        revision: Math.max(resolved.revision || 1, bestTourBackup?.revision || 1),
        tournaments: reconciled.tournaments,
        activeTournamentId: reconciled.activeTournamentId,
      };
    }
  }

  // Non-destructively overlay the ultra-fast per-match live score & lineup backup ONLY if it
  // has a strictly newer revision/timestamp than the workspace backup (preserving logos & all tournaments).
  if (resolved) {
    const liveMatchBackup = loadLocalLiveMatchScoreBackup(cloudUserKey, uid);
    if (liveMatchBackup?.match?.id) {
      const matchIdx = resolved.matches.findIndex((m) => m.id === liveMatchBackup.matchId);
      const existingMatch = matchIdx >= 0 ? resolved.matches[matchIdx] : null;
      const isLiveNewer =
        liveMatchBackup.updatedAt > (resolved.updatedAt || 0) ||
        liveMatchBackup.revision > (resolved.revision || 0) ||
        (existingMatch &&
          getMatchProgressRank(liveMatchBackup.match) > getMatchProgressRank(existingMatch));
      if (isLiveNewer) {
        let nextTeams = resolved.teams;
        if (Array.isArray(liveMatchBackup.teams) && liveMatchBackup.teams.length > 0) {
          const teamMap = new Map(resolved.teams.map((t) => [t.id, t]));
          for (const liveT of liveMatchBackup.teams) {
            if (!liveT?.id) continue;
            const prevT = teamMap.get(liveT.id);
            if (!prevT) {
              teamMap.set(liveT.id, liveT);
            } else {
              const prevPlayers = Array.isArray(prevT.players) ? prevT.players : [];
              const livePlayers = Array.isArray(liveT.players) ? liveT.players : [];
              // Never replace saved players with an empty array from a stale/partial live backup!
              let mergedPlayers = prevPlayers;
              if (livePlayers.length > 0) {
                const playerMap = new Map<string, typeof prevPlayers[number]>();
                for (const p of prevPlayers) {
                  if (p?.id) playerMap.set(p.id, p);
                }
                for (const lp of livePlayers) {
                  if (!lp?.id) continue;
                  const existingP = playerMap.get(lp.id);
                  playerMap.set(lp.id, {
                    ...(existingP || {}),
                    ...lp,
                    photoUrl: lp.photoUrl || existingP?.photoUrl || '',
                  });
                }
                mergedPlayers = Array.from(playerMap.values());
              }
              teamMap.set(liveT.id, {
                ...prevT,
                ...liveT,
                logoUrl: liveT.logoUrl || prevT.logoUrl,
                players: mergedPlayers,
              });
            }
          }
          nextTeams = Array.from(teamMap.values());
        }

        const reconciledLiveMatch = reconcileMatchCompletion(
          liveMatchBackup.match,
          nextTeams
        );
        const nextMatches = resolved.matches.slice();
        if (matchIdx >= 0) {
          nextMatches[matchIdx] = reconciledLiveMatch;
        } else {
          nextMatches.unshift(reconciledLiveMatch);
        }
        resolved = {
          ...resolved,
          revision: Math.max(resolved.revision || 1, liveMatchBackup.revision),
          updatedAt: Math.max(resolved.updatedAt || 0, liveMatchBackup.updatedAt),
          teams: nextTeams,
          matches: nextMatches,
        };
      }
    }
  }

  return resolved;
}

/**
 * Isolated per-user Supabase `live_scoreboards` room key:
 * `match_id` equals the user's `access_id` directly (e.g. `STAREVENTLIVE35484`).
 */
export function getSupabaseMatchId(uid: string): string {
  return sanitizeUid(uid);
}

function getLegacySupabaseMatchId(uid: string): string {
  return `cricket_suite_v2_${sanitizeUid(uid)}`;
}

function hasMeaningfulUserData(state: CricketSuiteState | null | undefined): boolean {
  if (!state) return false;
  return (
    state.tournaments.length > 0 ||
    state.teams.length > 0 ||
    state.matches.length > 0 ||
    state.groups.length > 0 ||
    state.pointTableOverrides.length > 0 ||
    Boolean(state.user?.channelLogoUrl?.trim()) ||
    state.user?.userTheme === 'lightning-pro' ||
    state.user?.userTheme === 'carbon-red-pro' ||
    state.user?.userTheme === 'ispl-pro' ||
    state.user?.userTheme === 'star-pulse-pro' ||
    state.user?.userTheme === 'wc-16x9-pro' ||
    state.user?.userTheme === 'cpl-pro' ||
    Boolean(state.user?.worldcupUnlockExpiresAt) ||
    Boolean(state.user?.customThemeColors?.enabled)
  );
}

function getRevision(state: CricketSuiteState | null | undefined): number {
  if (!state) return 0;
  return typeof state.revision === 'number' && Number.isFinite(state.revision)
    ? state.revision
    : 0;
}

function getUpdatedAt(state: CricketSuiteState | null | undefined): number {
  if (!state) return 0;
  return typeof state.updatedAt === 'number' && Number.isFinite(state.updatedAt)
    ? state.updatedAt
    : 0;
}

function getTournamentCreatedMs(
  t?: Pick<CricketSuiteState['tournaments'][number], 'id' | 'createdAt'> | null
): number {
  if (!t) return 0;
  if (t.createdAt) {
    const parsed = Date.parse(String(t.createdAt));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const match = /^tour_(\d{10,})/.exec(String(t.id || ''));
  if (match) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

function getActiveTournamentCreatedMs(state: CricketSuiteState | null | undefined): number {
  if (!state || !Array.isArray(state.tournaments) || state.tournaments.length === 0) return 0;
  const active =
    (state.activeTournamentId
      ? state.tournaments.find(
          (t) => t.id === state.activeTournamentId && !isTournamentExpired(t)
        )
      : undefined) ||
    state.tournaments.find((t) => t.isActive && !isTournamentExpired(t)) ||
    state.tournaments.find((t) => !isTournamentExpired(t));
  if (!active) return 0;
  return getTournamentCreatedMs(active);
}

/**
 * Deterministically ensures only a single valid (non-expired) tournament is active:
 * - A tournament expires ONLY when superseded by a newer tournament OR strictly after
 *   its selected calendar date(s) pass.
 * - NEVER auto-reactivates an older tournament if the active tournament expired or on reload.
 */
function reconcileActiveTournamentList(
  tournaments: CricketSuiteState['tournaments'],
  requestedActiveId?: string
): {
  tournaments: CricketSuiteState['tournaments'];
  activeTournamentId: string;
} {
  if (!Array.isArray(tournaments) || tournaments.length === 0) {
    return { tournaments: [], activeTournamentId: '' };
  }

  const now = new Date();
  const nonExpired = tournaments.filter((t) => !isTournamentExpired(t, now));
  const liveNow = nonExpired.filter((t) => !isTournamentUpcoming(t, now));
  let activeTour: CricketSuiteState['tournaments'][number] | undefined;

  if (requestedActiveId) {
    const exactRequested = tournaments.find((t) => t.id === requestedActiveId);
    if (exactRequested && !isTournamentExpired(exactRequested, now) && !isTournamentUpcoming(exactRequested, now)) {
      activeTour = exactRequested;
    }
  }

  if (!activeTour) {
    const flaggedLive = liveNow.filter((t) => Boolean(t.isActive));
    if (flaggedLive.length > 0) {
      activeTour = [...flaggedLive].sort(
        (a, b) => getTournamentCreatedMs(b) - getTournamentCreatedMs(a)
      )[0];
    } else if (liveNow.length > 0) {
      activeTour = [...liveNow].sort(
        (a, b) => getTournamentCreatedMs(b) - getTournamentCreatedMs(a)
      )[0];
    }
  }

  const resolvedActiveId = activeTour?.id || '';

  const reconciled = tournaments.map((t) => {
    const isDateOrExplicitExpired = isTournamentExpired(t, now);
    const isPending = !isDateOrExplicitExpired && isTournamentUpcoming(t, now);
    if (resolvedActiveId && t.id === resolvedActiveId) {
      return {
        ...t,
        isActive: t.status !== 'completed',
        status:
          t.status === 'completed'
            ? ('completed' as const)
            : ('active' as const),
      };
    }
    return {
      ...t,
      isActive: false,
      status: isDateOrExplicitExpired
        ? ('expired' as const)
        : isPending
          ? ('upcoming' as const)
          : t.status === 'expired'
            ? ('active' as const)
            : t.status || ('active' as const),
    };
  });

  // Sort: Active first, then Upcoming (soonest start date first), then Expired (newest first)
  reconciled.sort((a, b) => {
    if (a.id === resolvedActiveId) return -1;
    if (b.id === resolvedActiveId) return 1;
    const aExp = isTournamentExpired(a, now);
    const bExp = isTournamentExpired(b, now);
    const aUp = !aExp && isTournamentUpcoming(a, now);
    const bUp = !bExp && isTournamentUpcoming(b, now);
    const rank = (exp: boolean, up: boolean) => (up ? 1 : !exp ? 0 : 2);
    const diff = rank(aExp, aUp) - rank(bExp, bUp);
    if (diff !== 0) return diff;
    return getTournamentCreatedMs(b) - getTournamentCreatedMs(a);
  });

  return {
    tournaments: reconciled,
    activeTournamentId: resolvedActiveId,
  };
}

/**
 * Ranks cloud workspace candidates from Supabase, Express Server Hub, and Firebase Firestore.
 * Uses `updatedAt` (with 5s clock-skew tolerance) and newest active tournament timestamp
 * BEFORE stale per-backend revision counters so an out-of-date backend from hours ago
 * with a legacy high revision can NEVER overwrite a newly created tournament.
 */
function compareCloudStatesDesc(a: CricketSuiteState, b: CricketSuiteState): number {
  const aHasData = hasMeaningfulUserData(a);
  const bHasData = hasMeaningfulUserData(b);
  if (aHasData !== bHasData) return bHasData ? 1 : -1;

  // Revision-first ordering (immune to devices whose system clock is hours ahead of UTC)
  const revDiff = getRevision(b) - getRevision(a);
  if (revDiff !== 0) return revDiff;

  const aTs = getSafeUpdatedAt(a);
  const bTs = getSafeUpdatedAt(b);
  if (Math.abs(bTs - aTs) > 5_000) {
    return bTs - aTs;
  }

  const aTourMs = getActiveTournamentCreatedMs(a);
  const bTourMs = getActiveTournamentCreatedMs(b);
  if (aTourMs !== bTourMs) {
    return bTourMs - aTourMs;
  }

  return bTs - aTs;
}

function ensureSuiteStateIntegrity(input: CricketSuiteState): CricketSuiteState {
  if (!input || typeof input !== 'object') return input;
  let changed = false;

  const rawTours = input.tournaments;
  const safeTours = toSafeArray<CricketSuiteState['tournaments'][number]>(rawTours);
  if (!Array.isArray(rawTours)) changed = true;

  const rawTeams = input.teams;
  const baseTeams = toSafeArray<CricketSuiteState['teams'][number]>(rawTeams);
  if (!Array.isArray(rawTeams)) changed = true;
  let teamsChanged = false;
  const safeTeams = baseTeams.map((t) => {
    if (!t || typeof t !== 'object') {
      teamsChanged = true;
      return {
        id: '',
        tournamentId: '',
        name: 'Team',
        shortName: 'TM',
        place: '',
        colorTag: 'Defoult' as const,
        logoUrl: '',
        players: [],
      };
    }
    if (!Array.isArray(t.players)) {
      teamsChanged = true;
      return { ...t, players: toSafeArray<CricketSuiteState['teams'][number]['players'][number]>(t.players) };
    }
    return t;
  });
  if (teamsChanged) changed = true;

  const rawMatches = input.matches;
  const baseMatches = toSafeArray<CricketSuiteState['matches'][number]>(rawMatches);
  if (!Array.isArray(rawMatches)) changed = true;
  let matchesChanged = false;
  const safeMatches = baseMatches.map((m) => {
    if (!m || typeof m !== 'object') {
      matchesChanged = true;
      return m;
    }
    const inn0 = Array.isArray(m.innings) ? m.innings[0] : undefined;
    const inn1 = Array.isArray(m.innings) ? m.innings[1] : undefined;
    const needsFix =
      !Array.isArray(m.innings) ||
      m.innings.length < 2 ||
      !Array.isArray(m.playingXI1) ||
      !Array.isArray(m.playingXI2) ||
      !Array.isArray(m.undoStack) ||
      !inn0 ||
      !Array.isArray(inn0.balls) ||
      !Array.isArray(inn0.battingOrder) ||
      !Array.isArray(inn0.fallOfWickets) ||
      !inn1 ||
      !Array.isArray(inn1.balls) ||
      !Array.isArray(inn1.battingOrder) ||
      !Array.isArray(inn1.fallOfWickets);
    if (needsFix) {
      matchesChanged = true;
      return ensureMatchInningsIntegrity(m);
    }
    return m;
  }).filter((m): m is CricketSuiteState['matches'][number] => Boolean(m && typeof m === 'object'));
  if (matchesChanged) changed = true;

  const rawGroups = input.groups;
  const baseGroups = toSafeArray<CricketSuiteState['groups'][number]>(rawGroups);
  if (!Array.isArray(rawGroups)) changed = true;
  let groupsChanged = false;
  const safeGroups = baseGroups.map((g) => {
    if (!g || typeof g !== 'object') {
      groupsChanged = true;
      return { id: '', tournamentId: '', name: 'Group', teamIds: [] };
    }
    if (!Array.isArray(g.teamIds)) {
      groupsChanged = true;
      return { ...g, teamIds: toSafeArray<string>(g.teamIds) };
    }
    return g;
  });
  if (groupsChanged) changed = true;

  const rawOverrides = input.pointTableOverrides;
  const safeOverrides = toSafeArray<CricketSuiteState['pointTableOverrides'][number]>(rawOverrides);
  if (!Array.isArray(rawOverrides)) changed = true;

  const rawAudit = input.pointTableAuditLog;
  const safeAudit = toSafeArray<CricketSuiteState['pointTableAuditLog'][number]>(rawAudit);
  if (!Array.isArray(rawAudit)) changed = true;

  const rawFieldPos = input.fieldPositions;
  const safeFieldPos = toSafeArray<CricketSuiteState['fieldPositions'][number]>(rawFieldPos);
  if (!Array.isArray(rawFieldPos)) changed = true;

  if (!changed) return input;
  return {
    ...input,
    tournaments: safeTours,
    teams: safeTeams,
    matches: safeMatches,
    groups: safeGroups,
    pointTableOverrides: safeOverrides,
    pointTableAuditLog: safeAudit,
    fieldPositions: safeFieldPos,
  };
}

function normalizeLoadedState(
  rawInput: Partial<CricketSuiteState> | null | undefined,
  uid: string,
  userLabel?: string,
  serverUpdatedAtIso?: string | null
): CricketSuiteState | null {
  if (!uid || !rawInput || typeof rawInput !== 'object') {
    return null;
  }
  const hasMatchesField =
    Array.isArray(rawInput.matches) ||
    (rawInput.matches && typeof rawInput.matches === 'object');
  const hasTeamsField =
    Array.isArray(rawInput.teams) ||
    (rawInput.teams && typeof rawInput.teams === 'object');
  if (!hasMatchesField && !hasTeamsField) {
    return null;
  }

  // Recursively unwrap any Firestore Timestamps (`{ seconds, nanoseconds }`) or Date instances
  const rawUnwrapped = unwrapFirestoreValues(rawInput);
  const raw = {
    ...rawUnwrapped,
    tournaments: convertMaybeMapToList<CricketSuiteState['tournaments'][number]>(
      rawUnwrapped.tournaments
    ),
    teams: convertMaybeMapToList<CricketSuiteState['teams'][number]>(rawUnwrapped.teams).map(
      (tm) => ({
        ...tm,
        players: convertMaybeMapToList<CricketSuiteState['teams'][number]['players'][number]>(
          tm?.players
        ),
      })
    ),
    matches: convertMaybeMapToList<CricketSuiteState['matches'][number]>(rawUnwrapped.matches),
  };

  const base = createInitialCricketSuiteState(uid, userLabel);
  const parsedServerTs = serverUpdatedAtIso ? Date.parse(serverUpdatedAtIso) : NaN;
  const rawUpdatedAt = toSafeTimestampMs(raw.updatedAt, 0);
  const resolvedUpdatedAt =
    rawUpdatedAt > 0
      ? rawUpdatedAt
      : Number.isFinite(parsedServerTs)
        ? parsedServerTs
        : 0;

  const rawRevision =
    typeof raw.revision === 'number' && Number.isFinite(raw.revision) && raw.revision >= 0
      ? raw.revision
      : resolvedUpdatedAt > 0
        ? 1
        : 0;

  const normalizedTournaments = Array.isArray(raw.tournaments)
    ? raw.tournaments
        .filter((t): t is CricketSuiteState['tournaments'][number] => Boolean(t && typeof t === 'object'))
        .map((t) => {
          const rawDates = Array.isArray(t.tournamentDates)
            ? t.tournamentDates
                .map((d) => toSafeYmdString(d, ''))
                .filter(Boolean)
            : undefined;
          const safeStart = toSafeYmdString(t.startDate, rawDates?.[0] || '');
          const safeEnd = toSafeYmdString(
            t.endDate,
            rawDates?.[rawDates.length - 1] || safeStart
          );
          const safeValidDays =
            t.validDays !== undefined && t.validDays !== null
              ? Math.max(1, Math.trunc(toSafeNumber(t.validDays, 1)))
              : undefined;
          const safeAmountPaid =
            t.amountPaid !== undefined && t.amountPaid !== null
              ? Math.max(0, toSafeNumber(t.amountPaid, 0))
              : undefined;
          const safePaymentId = toSafeText(t.paymentId, '').trim() || undefined;
          const safeOrderId = toSafeText(t.orderId, '').trim() || undefined;
          const safeUtr = toSafeText(t.utr, '').trim() || undefined;
          const safePin = toSafeText(t.pin, '').trim() || undefined;
          const safeCreatedAt = toSafeIsoDateString(t.createdAt, '') || undefined;
          const safeExpiresAt = toSafeIsoDateString(t.expiresAt, '') || undefined;
          const safeOwnerEmail = toSafeText(t.ownerEmail, '').trim().toLowerCase() || undefined;
          const safeOwnerUserId = toSafeText(t.ownerUserId, '').trim().toLowerCase() || undefined;
          // Preserve 'expired' status strictly so older tournaments NEVER auto-reactivate on reload!
          const rawStatusStr = String(t.status || '');
          const resolvedStatus: CricketSuiteState['tournaments'][number]['status'] =
            rawStatusStr === 'pending'
              ? 'upcoming'
              : t.status === 'expired' || t.status === 'active' || t.status === 'completed' || t.status === 'upcoming'
                ? t.status
                : t.isActive
                  ? 'active'
                  : 'expired';
          const resolvedIsActive =
            resolvedStatus !== 'expired' &&
            resolvedStatus !== 'upcoming' &&
            Boolean(t.isActive);

          return {
            ...t,
            id: toSafeText(t.id, `tour_${Date.now()}`),
            name: toSafeText(t.name, 'Tournament'),
            shortName: toSafeText(t.shortName, toSafeText(t.name, 'TRN').slice(0, 12)),
            logoUrl: toSafeText(t.logoUrl, ''),
            location: toSafeText(t.location, 'Main Ground'),
            oversPerInnings: Math.max(1, Math.trunc(toSafeNumber(t.oversPerInnings, 6))),
            startDate: safeStart,
            endDate: safeEnd,
            tournamentDates: rawDates && rawDates.length > 0 ? rawDates : undefined,
            status: resolvedStatus,
            isActive: resolvedIsActive,
            paymentId: safePaymentId,
            orderId: safeOrderId,
            utr: safeUtr,
            validDays: safeValidDays,
            amountPaid: safeAmountPaid,
            createdAt: safeCreatedAt,
            expiresAt: safeExpiresAt,
            pin: safePin,
            ownerEmail: safeOwnerEmail,
            ownerUserId: safeOwnerUserId,
          };
        })
    : [];

  const requestedActiveTourId = toSafeText(raw.activeTournamentId, '').trim();
  const reconciledTours = reconcileActiveTournamentList(
    normalizedTournaments,
    requestedActiveTourId
  );

  const normalizedTeams = Array.isArray(raw.teams)
    ? raw.teams
        .filter((tm): tm is CricketSuiteState['teams'][number] => Boolean(tm && typeof tm === 'object'))
        .map((tm) => ({
          ...tm,
          id: toSafeText(tm.id, ''),
          name: toSafeText(tm.name, 'Team'),
          shortName: toSafeText(tm.shortName, 'TM'),
          logoUrl: toSafeText(tm.logoUrl, ''),
          players: Array.isArray(tm.players)
            ? tm.players
                .filter((p) => Boolean(p && typeof p === 'object'))
                .map((p) => ({
                  ...p,
                  id: toSafeText(p.id, ''),
                  name: toSafeText(p.name, 'Player'),
                  role: toSafeText(p.role, 'All-Rounder') as typeof p.role,
                  photoUrl: toSafeText(p.photoUrl, ''),
                }))
            : [],
        }))
    : [];

  const normalizedMatches = Array.isArray(raw.matches)
    ? raw.matches
        .filter((m): m is CricketSuiteState['matches'][number] => Boolean(m && typeof m === 'object'))
        .map((m) =>
          reconcileMatchCompletion(
            ensureMatchInningsIntegrity({
              ...m,
              id: toSafeText(m.id, ''),
              dayLabel: toSafeText(m.dayLabel, 'DAY 1'),
              venue: toSafeText(m.venue, ''),
              dateLabel: toSafeText(m.dateLabel, ''),
              startsAt: toSafeText(m.startsAt, ''),
              endsAt: toSafeText(m.endsAt, ''),
              resultText: toSafeText(m.resultText, ''),
              createdAt: toSafeTimestampMs(m.createdAt, 0) || undefined,
            }),
            normalizedTeams
          )
        )
    : [];

  const normalizedAuditLog = Array.isArray(raw.pointTableAuditLog)
    ? raw.pointTableAuditLog
        .filter((entry) => Boolean(entry && typeof entry === 'object'))
        .map((entry) => ({
          ...entry,
          id: toSafeText(entry.id, `audit_${Date.now()}`),
          teamName: toSafeText(entry.teamName, ''),
          actor: toSafeText(entry.actor, ''),
          reason: toSafeText(entry.reason, ''),
          summary: toSafeText(entry.summary, ''),
          timestamp: toSafeTimestampMs(entry.timestamp, Date.now()),
        }))
    : [];

  const normalizedTheme: OverlayThemeId =
    raw.user?.userTheme === 'lightning-pro' ||
    raw.user?.userTheme === 'carbon-red-pro' ||
    raw.user?.userTheme === 'ispl-pro' ||
    raw.user?.userTheme === 'star-pulse-pro' ||
    raw.user?.userTheme === 'wc-16x9-pro' ||
    raw.user?.userTheme === 'cpl-pro'
      ? (raw.user.userTheme as OverlayThemeId)
      : 'lightning-pro';
  const normalizedThemeUpdatedAt = Math.max(
    0,
    toSafeTimestampMs(raw.user?.userThemeUpdatedAt, 0) ||
      toSafeTimestampMs(raw.overlay?.themeUpdatedAt, 0) ||
      0
  );

  const safeRawUser = raw.user && typeof raw.user === 'object' ? raw.user : undefined;
  const safePassExpiresAt =
    toSafeIsoDateString(safeRawUser?.tournamentPassExpiresAt, '') || undefined;
  const resolvedPassStatus: 'active' | 'expired' | undefined = 'active';

  const rawActiveMatchId = toSafeText(raw.activeMatchId, '').trim();
  const activeMatchObj = rawActiveMatchId
    ? normalizedMatches.find((m) => m.id === rawActiveMatchId)
    : undefined;
  const resolvedActiveMatchId =
    reconciledTours.activeTournamentId &&
    activeMatchObj &&
    activeMatchObj.tournamentId &&
    activeMatchObj.tournamentId !== reconciledTours.activeTournamentId
      ? normalizedMatches.find((m) => m.tournamentId === reconciledTours.activeTournamentId)?.id || ''
      : rawActiveMatchId;

  return {
    ...base,
    ...raw,
    version: 2,
    uid,
    updatedAt: resolvedUpdatedAt,
    revision: rawRevision,
    activeTournamentId: reconciledTours.activeTournamentId,
    activeMatchId: resolvedActiveMatchId,
    lastModifiedByDevice:
      typeof raw.lastModifiedByDevice === 'string' ? raw.lastModifiedByDevice : undefined,
    user: {
      ...base.user,
      ...(safeRawUser || {}),
      userName: toSafeText(safeRawUser?.userName, base.user.userName),
      userEmail: toSafeText(safeRawUser?.userEmail, base.user.userEmail),
      userMobile: toSafeText(safeRawUser?.userMobile, base.user.userMobile),
      channelTitle: toSafeText(safeRawUser?.channelTitle, base.user.channelTitle),
      channelLogoUrl: toSafeText(safeRawUser?.channelLogoUrl, base.user.channelLogoUrl),
      subscriptionStartDate: toSafeText(
        safeRawUser?.subscriptionStartDate,
        base.user.subscriptionStartDate
      ),
      subscriptionEndDate: toSafeText(
        safeRawUser?.subscriptionEndDate,
        base.user.subscriptionEndDate
      ),
      worldcupUnlockExpiresAt:
        toSafeIsoDateString(safeRawUser?.worldcupUnlockExpiresAt, '') || undefined,
      tournamentPassValidDays:
        safeRawUser?.tournamentPassValidDays !== undefined
          ? Math.max(0, Math.trunc(toSafeNumber(safeRawUser.tournamentPassValidDays, 0)))
          : undefined,
      tournamentPassCreatedAt:
        toSafeIsoDateString(safeRawUser?.tournamentPassCreatedAt, '') || undefined,
      tournamentPassExpiresAt: safePassExpiresAt,
      tournamentPassPaymentId:
        toSafeText(safeRawUser?.tournamentPassPaymentId, '').trim() || undefined,
      tournamentPassOrderId:
        toSafeText(safeRawUser?.tournamentPassOrderId, '').trim() || undefined,
      tournamentPassAmountPaid:
        safeRawUser?.tournamentPassAmountPaid !== undefined
          ? Math.max(0, toSafeNumber(safeRawUser.tournamentPassAmountPaid, 0))
          : undefined,
      tournamentPassStatus: resolvedPassStatus,
      userTheme: normalizedTheme,
      userThemeUpdatedAt: normalizedThemeUpdatedAt || undefined,
      customThemeColors: {
        ...base.user.customThemeColors,
        ...(safeRawUser?.customThemeColors || {}),
      },
    },
    overlay: {
      ...base.overlay,
      ...(raw.overlay || {}),
      themeUpdatedAt: normalizedThemeUpdatedAt || undefined,
    },
    tournaments: reconciledTours.tournaments,
    groups: toSafeArray<CricketSuiteState['groups'][number]>(raw.groups).map((g) => ({
      ...g,
      teamIds: toSafeArray<string>(g?.teamIds),
    })),
    teams: normalizedTeams,
    matches: normalizedMatches,
    pointTableOverrides: toSafeArray<CricketSuiteState['pointTableOverrides'][number]>(
      raw.pointTableOverrides
    ),
    pointTableAuditLog: normalizedAuditLog,
    fieldPositions: (() => {
      const parsed = toSafeArray<CricketSuiteState['fieldPositions'][number]>(raw.fieldPositions);
      return parsed.length > 0 ? parsed : base.fieldPositions;
    })(),
  };
}

/**
 * Selects the best authoritative cloud state when checking both the direct
 * `match_id = access_id` row and any pre-existing `cricket_suite_v2_<access_id>` row.
 * Guarantees an accidental blank shell never hides real saved tournaments/teams/matches.
 */
function pickBestRemoteState(
  directState: CricketSuiteState | null,
  legacyState: CricketSuiteState | null
): { state: CricketSuiteState | null; fromLegacyOnly: boolean } {
  if (directState && legacyState) {
    const directHasData = hasMeaningfulUserData(directState);
    const legacyHasData = hasMeaningfulUserData(legacyState);

    if (directHasData && !legacyHasData) {
      return { state: directState, fromLegacyOnly: false };
    }
    if (legacyHasData && !directHasData) {
      return { state: legacyState, fromLegacyOnly: true };
    }

    const directRev = getRevision(directState);
    const legacyRev = getRevision(legacyState);
    if (directRev !== legacyRev) {
      return directRev > legacyRev
        ? { state: directState, fromLegacyOnly: false }
        : { state: legacyState, fromLegacyOnly: true };
    }

    return getUpdatedAt(directState) >= getUpdatedAt(legacyState)
      ? { state: directState, fromLegacyOnly: false }
      : { state: legacyState, fromLegacyOnly: true };
  }

  if (directState) return { state: directState, fromLegacyOnly: false };
  if (legacyState) return { state: legacyState, fromLegacyOnly: true };
  return { state: null, fromLegacyOnly: false };
}

/**
 * Merges two states non-destructively by stable record `id` when an offline device
 * reconnects and another device has written newer updates in the meantime.
 */
function mergeById<T extends { id: string }>(remoteList: T[], localList: T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of remoteList) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of localList) {
    if (item?.id) byId.set(item.id, item);
  }
  return Array.from(byId.values());
}

/**
 * Non-destructively merges two team lists while preserving every unique team ID
 * (except explicitly deleted IDs), retaining non-empty logos, and unioning squad players by ID.
 */
function mergeTeamsNonDestructively(
  primaryTeams: CricketSuiteState['teams'],
  secondaryTeams: CricketSuiteState['teams'],
  deletedTeamIds?: Set<string>
): { teams: CricketSuiteState['teams']; addedFromSecondary: boolean } {
  const byId = new Map<string, CricketSuiteState['teams'][number]>();
  let addedFromSecondary = false;

  for (const team of Array.isArray(primaryTeams) ? primaryTeams : []) {
    if (!team?.id || deletedTeamIds?.has(team.id)) continue;
    byId.set(team.id, team);
  }

  for (const sec of Array.isArray(secondaryTeams) ? secondaryTeams : []) {
    if (!sec?.id || deletedTeamIds?.has(sec.id)) continue;
    const pri = byId.get(sec.id);
    if (!pri) {
      byId.set(sec.id, sec);
      addedFromSecondary = true;
      continue;
    }
    const priPlayers = Array.isArray(pri.players) ? pri.players : [];
    const secPlayers = Array.isArray(sec.players) ? sec.players : [];
    const playerMap = new Map<string, CricketSuiteState['teams'][number]['players'][number]>();
    let playersAdded = false;
    for (const p of priPlayers) {
      if (p?.id) playerMap.set(p.id, p);
    }
    for (const sp of secPlayers) {
      if (!sp?.id) continue;
      const pp = playerMap.get(sp.id);
      if (!pp) {
        playerMap.set(sp.id, sp);
        playersAdded = true;
      } else if (!pp.photoUrl && sp.photoUrl) {
        playerMap.set(sp.id, { ...pp, photoUrl: sp.photoUrl });
        playersAdded = true;
      }
    }
    if (playersAdded || (!pri.logoUrl && sec.logoUrl)) {
      addedFromSecondary = true;
      byId.set(sec.id, {
        ...pri,
        logoUrl: pri.logoUrl || sec.logoUrl || '',
        players: Array.from(playerMap.values()),
      });
    }
  }

  return { teams: Array.from(byId.values()), addedFromSecondary };
}

/**
 * Keeps persisted state compact & fast for IndexedDB, localStorage, and Supabase cloud upsert:
 * - Only the single currently active live match keeps up to 5 undo snapshots
 * - All completed matches and all non-active matches strip undoStack to []
 * Guarantees 100+ matches save effortlessly and upload quickly on mobile connections.
 */
function compactStateForPersistence(state: CricketSuiteState): CricketSuiteState {
  const activeId = state.activeMatchId || state.matches[0]?.id || '';
  const compactMatches = state.matches.map((m) => {
    const isActiveLive = m.id === activeId && m.status !== 'completed' && !m.matchCompletedConfirmed;
    const maxUndo = isActiveLive ? 5 : 0;
    const currentUndo = Array.isArray(m.undoStack) ? m.undoStack : [];
    if (currentUndo.length <= maxUndo) return m;
    return {
      ...m,
      undoStack: maxUndo === 0 ? [] : currentUndo.slice(-maxUndo),
    };
  });
  return {
    ...state,
    matches: compactMatches,
  };
}

function isLargeInlineDataUrl(val: string | undefined): boolean {
  return typeof val === 'string' && val.startsWith('data:image/') && val.length > 4096;
}

/**
 * Restores any base64 logos/photos that were omitted from a lightweight `localStorage` fallback
 * using the full reference copy from Supabase / IndexedDB.
 */
function restoreMissingMedia(
  target: CricketSuiteState,
  reference: CricketSuiteState | null | undefined
): CricketSuiteState {
  if (!reference) return target;
  const refTourMap = new Map(reference.tournaments.map((t) => [t.id, t]));
  const refTeamMap = new Map(reference.teams.map((t) => [t.id, t]));

  return {
    ...target,
    user: {
      ...target.user,
      channelLogoUrl: target.user?.channelLogoUrl || reference.user?.channelLogoUrl || '',
    },
    tournaments: target.tournaments.map((t) => {
      if (t.logoUrl) return t;
      const refT = refTourMap.get(t.id);
      return refT?.logoUrl ? { ...t, logoUrl: refT.logoUrl } : t;
    }),
    teams: target.teams.map((tm) => {
      const refTm = refTeamMap.get(tm.id);
      if (!refTm) return tm;
      const refPlayers = Array.isArray(refTm.players) ? refTm.players : [];
      const curPlayers = Array.isArray(tm.players) ? tm.players : [];
      const refPlayerMap = new Map(refPlayers.map((p) => [p.id, p]));
      return {
        ...tm,
        logoUrl: tm.logoUrl || refTm.logoUrl,
        players: curPlayers.map((p) => {
          if (p.photoUrl) return p;
          const refP = refPlayerMap.get(p.id);
          return refP?.photoUrl ? { ...p, photoUrl: refP.photoUrl } : p;
        }),
      };
    }),
  };
}

function getMatchProgressRank(m: CricketSuiteState['matches'][number]): number {
  const inn0 = m?.innings?.[0];
  const inn1 = m?.innings?.[1];
  const ballsCount =
    (Array.isArray(inn0?.balls) ? inn0.balls.length : 0) +
    (Array.isArray(inn1?.balls) ? inn1.balls.length : 0);
  const legalBallsCount = (Number(inn0?.legalBalls) || 0) + (Number(inn1?.legalBalls) || 0);
  const runsTotal = (Number(inn0?.runs) || 0) + (Number(inn1?.runs) || 0);
  const wicketsTotal = (Number(inn0?.wickets) || 0) + (Number(inn1?.wickets) || 0);
  const lineupBonus =
    (inn0?.strikerId ? 2 : 0) +
    (inn0?.nonStrikerId ? 2 : 0) +
    (inn0?.bowlerId ? 2 : 0) +
    (inn1?.strikerId ? 2 : 0) +
    (inn1?.nonStrikerId ? 2 : 0) +
    (inn1?.bowlerId ? 2 : 0) +
    (m?.tossWinnerId ? 1 : 0);
  const completedBonus =
    m?.status === 'completed' ? (m.matchCompletedConfirmed ? 100000 : 50000) : 0;
  const inn1DoneBonus = inn0?.completed ? 10000 : 0;
  return (
    completedBonus +
    inn1DoneBonus +
    ballsCount * 100 +
    legalBallsCount * 50 +
    runsTotal +
    wicketsTotal * 10 +
    lineupBonus
  );
}

function mergeMatchesNonDestructively(
  primaryMatches: CricketSuiteState['matches'],
  secondaryMatches: CricketSuiteState['matches'],
  deletedMatchIds?: ReadonlySet<string>
): {
  matches: CricketSuiteState['matches'];
  addedFromSecondary: boolean;
} {
  const map = new Map<string, CricketSuiteState['matches'][number]>();
  for (const m of primaryMatches) {
    if (!m?.id || deletedMatchIds?.has(m.id)) continue;
    map.set(m.id, enforceOneWayMatchStatus(m));
  }
  let addedFromSecondary = false;
  for (const m of secondaryMatches) {
    if (!m?.id || deletedMatchIds?.has(m.id)) continue;
    const existing = map.get(m.id);
    if (!existing) {
      map.set(m.id, enforceOneWayMatchStatus(m));
      addedFromSecondary = true;
    } else if (getMatchProgressRank(m) > getMatchProgressRank(existing)) {
      map.set(m.id, enforceOneWayMatchStatus(m, existing));
      addedFromSecondary = true;
    } else if (isMatchMarkedCompleted(existing) && !isMatchMarkedCompleted(m)) {
      map.set(m.id, enforceOneWayMatchStatus(existing, m));
    }
  }
  const merged = Array.from(map.values()).sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );
  return { matches: merged, addedFromSecondary };
}

function mergeTournamentsNonDestructively(
  primaryTournaments: CricketSuiteState['tournaments'],
  secondaryTournaments: CricketSuiteState['tournaments'],
  deletedTournamentIds?: ReadonlySet<string>
): {
  tournaments: CricketSuiteState['tournaments'];
  addedFromSecondary: boolean;
} {
  const map = new Map<string, CricketSuiteState['tournaments'][number]>();
  for (const t of secondaryTournaments) {
    if (!t?.id || deletedTournamentIds?.has(t.id)) continue;
    map.set(t.id, t);
  }
  const primaryIds = new Set<string>();
  for (const t of primaryTournaments) {
    if (!t?.id || deletedTournamentIds?.has(t.id)) continue;
    primaryIds.add(t.id);
    const prevT = map.get(t.id);
    map.set(
      t.id,
      prevT
        ? { ...prevT, ...t, logoUrl: t.logoUrl || prevT.logoUrl || '' }
        : t
    );
  }
  let addedFromSecondary = false;
  for (const id of map.keys()) {
    if (!primaryIds.has(id)) {
      addedFromSecondary = true;
      break;
    }
  }
  return {
    tournaments: Array.from(map.values()),
    addedFromSecondary,
  };
}

function mergeStatesNonDestructively(
  remote: CricketSuiteState,
  localPending: CricketSuiteState,
  uid: string
): CricketSuiteState {
  const hydratedLocal = restoreMissingMedia(localPending, remote);

  // Merge tournaments authoritatively: newest created active tournament ALWAYS wins
  // and previously superseded tournaments NEVER un-expire back to active!
  const tourById = new Map<string, CricketSuiteState['tournaments'][number]>();
  const remoteIsNewer = compareCloudStatesDesc(remote, hydratedLocal) <= 0;
  const primaryList = remoteIsNewer ? remote.tournaments : hydratedLocal.tournaments;
  const secondaryList = remoteIsNewer ? hydratedLocal.tournaments : remote.tournaments;
  for (const item of secondaryList) {
    if (item?.id) tourById.set(item.id, item);
  }
  for (const item of primaryList) {
    if (!item?.id) continue;
    const prevItem = tourById.get(item.id);
    tourById.set(item.id, prevItem ? { ...prevItem, ...item } : item);
  }

  const remoteActiveMs = getActiveTournamentCreatedMs(remote);
  const localActiveMs = getActiveTournamentCreatedMs(hydratedLocal);
  const preferredActiveTournamentId =
    remoteActiveMs > localActiveMs
      ? remote.activeTournamentId
      : localActiveMs > remoteActiveMs
        ? hydratedLocal.activeTournamentId
        : remoteIsNewer
          ? remote.activeTournamentId || hydratedLocal.activeTournamentId
          : hydratedLocal.activeTournamentId || remote.activeTournamentId;

  const reconciledTours = reconcileActiveTournamentList(
    Array.from(tourById.values()),
    preferredActiveTournamentId
  );

  const mergedGroups = mergeById(remote.groups, hydratedLocal.groups);
  // Prefer the newer state's team & player names while preserving any unique teams/players from both
  const mergedTeams = remoteIsNewer
    ? mergeTeamsNonDestructively(remote.teams, hydratedLocal.teams).teams
    : mergeTeamsNonDestructively(hydratedLocal.teams, remote.teams).teams;

  // For matches, keep every match from both remote & local pending (newest-first order)
  // and for matching IDs, always prefer the more progressed / completed copy!
  const matchesMap = new Map<string, CricketSuiteState['matches'][number]>();
  for (const localMatch of hydratedLocal.matches) {
    if (localMatch?.id) matchesMap.set(localMatch.id, localMatch);
  }
  for (const remoteMatch of remote.matches) {
    if (!remoteMatch?.id) continue;
    const existingLocal = matchesMap.get(remoteMatch.id);
    if (!existingLocal) {
      matchesMap.set(remoteMatch.id, remoteMatch);
    } else if (getMatchProgressRank(remoteMatch) > getMatchProgressRank(existingLocal)) {
      matchesMap.set(remoteMatch.id, remoteMatch);
    }
  }

  const mergedMatches = Array.from(matchesMap.values()).sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );

  const activeTourMatches = reconciledTours.activeTournamentId
    ? mergedMatches.filter((m) => m.tournamentId === reconciledTours.activeTournamentId)
    : mergedMatches;
  const candidateMatchId =
    (remoteIsNewer ? remote.activeMatchId : hydratedLocal.activeMatchId) ||
    hydratedLocal.activeMatchId ||
    remote.activeMatchId ||
    '';
  const resolvedActiveMatchId = activeTourMatches.some((m) => m.id === candidateMatchId)
    ? candidateMatchId
    : activeTourMatches[0]?.id || '';

  const remoteThemeTs = Math.max(
    0,
    Number(remote.user?.userThemeUpdatedAt) ||
      Number(remote.overlay?.themeUpdatedAt) ||
      0
  );
  const localThemeTs = Math.max(
    0,
    Number(hydratedLocal.user?.userThemeUpdatedAt) ||
      Number(hydratedLocal.overlay?.themeUpdatedAt) ||
      0
  );
  const preferRemoteTheme = remoteThemeTs > localThemeTs;
  const resolvedTheme = preferRemoteTheme
    ? remote.user.userTheme
    : hydratedLocal.user.userTheme;
  const resolvedThemeTs = Math.max(remoteThemeTs, localThemeTs);
  const resolvedCustomThemeColors = preferRemoteTheme
    ? remote.user.customThemeColors
    : hydratedLocal.user.customThemeColors;

  return compactStateForPersistence({
    ...remote,
    ...hydratedLocal,
    version: 2,
    uid,
    revision: Math.max(getRevision(remote), getRevision(hydratedLocal)) + 1,
    updatedAt: Math.max(Date.now(), getUpdatedAt(remote) + 1),
    lastModifiedByDevice: CLIENT_DEVICE_ID,
    user: {
      ...remote.user,
      ...hydratedLocal.user,
      userTheme: resolvedTheme,
      userThemeUpdatedAt: resolvedThemeTs || undefined,
      customThemeColors: resolvedCustomThemeColors,
    },
    overlay: {
      ...remote.overlay,
      ...hydratedLocal.overlay,
      themeUpdatedAt: resolvedThemeTs || undefined,
    },
    tournaments: reconciledTours.tournaments,
    groups: mergedGroups,
    teams: mergedTeams,
    matches: mergedMatches,
    activeTournamentId: reconciledTours.activeTournamentId,
    activeMatchId: resolvedActiveMatchId,
  });
}

function getLockedThemeStorageKey(uid: string): string {
  return `cricket_suite_locked_theme_${sanitizeLiveRoomId(uid)}`;
}

function saveLockedTheme(uid: string, theme: OverlayThemeId, updatedAt: number): void {
  if (typeof window === 'undefined' || !uid || !updatedAt) return;
  try {
    window.localStorage.setItem(
      getLockedThemeStorageKey(uid),
      JSON.stringify({ theme, updatedAt })
    );
  } catch {
    // ignore storage errors
  }
}

function loadLockedTheme(uid: string): { theme: OverlayThemeId; updatedAt: number } | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getLockedThemeStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { theme?: string; updatedAt?: number } | null;
    if (
      parsed &&
      (parsed.theme === 'lightning-pro' ||
        parsed.theme === 'carbon-red-pro' ||
        parsed.theme === 'ispl-pro' ||
        parsed.theme === 'star-pulse-pro' ||
        parsed.theme === 'wc-16x9-pro' ||
        parsed.theme === 'cpl-pro') &&
      typeof parsed.updatedAt === 'number' &&
      parsed.updatedAt > 0
    ) {
      return { theme: parsed.theme, updatedAt: parsed.updatedAt };
    }
    return null;
  } catch {
    return null;
  }
}

function preserveNewerTheme(
  incoming: CricketSuiteState,
  reference: CricketSuiteState | null | undefined,
  uid?: string
): CricketSuiteState {
  const incomingTs = Math.max(
    0,
    Number(incoming.user?.userThemeUpdatedAt) ||
      Number(incoming.overlay?.themeUpdatedAt) ||
      0
  );
  const refTs = Math.max(
    0,
    Number(reference?.user?.userThemeUpdatedAt) ||
      Number(reference?.overlay?.themeUpdatedAt) ||
      0
  );
  const locked = uid ? loadLockedTheme(uid) : null;
  const lockedTs = locked?.updatedAt ?? 0;

  let bestTheme = incoming.user.userTheme;
  let bestTs = incomingTs;
  let bestCustom = incoming.user.customThemeColors;

  if (reference && refTs > bestTs) {
    bestTheme = reference.user.userTheme;
    bestTs = refTs;
    bestCustom = reference.user.customThemeColors;
  }
  if (locked && lockedTs > bestTs) {
    bestTheme = locked.theme;
    bestTs = lockedTs;
  }

  if (bestTheme === incoming.user.userTheme && bestTs === incomingTs) {
    return incoming;
  }

  return {
    ...incoming,
    user: {
      ...incoming.user,
      userTheme: bestTheme,
      userThemeUpdatedAt: bestTs || undefined,
      customThemeColors: bestCustom,
    },
    overlay: {
      ...incoming.overlay,
      themeUpdatedAt: bestTs || undefined,
    },
  };
}

interface PendingSyncRecord {
  state: CricketSuiteState;
  baseRevision: number;
  allowDestructiveReset?: boolean;
  explicitDeletion?: boolean;
  allowTournamentDeletes?: boolean;
  forceFullSync?: boolean;
  queuedAt: number;
}

interface RemoteFetchResult {
  ok: boolean;
  state: CricketSuiteState | null;
  fromLegacyOnly: boolean;
  canonicalMatchId: string;
  errorMessage?: string;
}

/**
 * Best-effort, READ-ONLY one-time legacy recovery from Supabase `live_scoreboards`.
 * Used ONLY if Firebase Firestore and local IndexedDB/localStorage are both completely empty,
 * so previously saved matches migrate seamlessly to Firebase without ever writing to Supabase.
 */
async function fetchLegacySupabaseReadOnly(
  uid: string,
  _userLabel?: string
): Promise<RemoteFetchResult> {
  return {
    ok: true,
    state: null,
    fromLegacyOnly: false,
    canonicalMatchId: getSupabaseMatchId(uid),
  };
}

/**
 * Cloud-first, per-user isolated Cricket Suite store.
 *
 * Guarantees:
 * 1. Waits for Supabase (`live_scoreboards`, `match_id = access_id`) hydration BEFORE allowing edits.
 * 2. Never initializes an empty `Date.now()` state over existing cloud data.
 * 3. Protects against destructive empty overwrites and clock skew using monotonic revisions + device IDs.
 * 4. Preserves pending edits offline and auto-syncs safely when internet reconnects.
 */
export type WorkspaceSyncStatus = 'synced' | 'syncing' | 'pending' | 'offline' | 'error';

export interface CloudSaveResult {
  ok: boolean;
  offline?: boolean;
  error?: string;
  targets: {
    server: boolean;
    firebase: boolean;
  };
}

function buildTournamentsSignature(state: CricketSuiteState): string {
  return state.tournaments
    .map(
      (t) =>
        `${t.id}|${t.name}|${t.shortName}|${t.location}|${t.status}|${t.isActive ? 1 : 0}|${t.startDate}|${t.endDate}|${(t.tournamentDates || []).join(',')}|${t.oversPerInnings}|${t.expiresAt || 0}`
    )
    .join(';;');
}

function buildTeamsSignature(state: CricketSuiteState): string {
  return state.teams
    .map(
      (t) =>
        `${t.id}|${t.name}|${t.shortName}|${t.colorTag || ''}|${t.customColor || ''}|${t.textColor || ''}|${(t.players || [])
          .map((p) => `${p.id}:${p.name}:${p.role || ''}:${p.isCaptain ? 1 : 0}:${p.isWicketKeeper ? 1 : 0}`)
          .join(',')}`
    )
    .join(';;');
}

function formatStatOffsetsSig(
  offsets: Record<string, { runs?: number; balls?: number; fours?: number; sixes?: number; overs?: number; maidens?: number; wickets?: number }> | undefined
): string {
  if (!offsets) return '';
  const keys = Object.keys(offsets);
  if (keys.length === 0) return '';
  keys.sort();
  let out = '';
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = offsets[k];
    if (!v) continue;
    out += `${k}=${v.runs ?? 0},${v.balls ?? 0},${v.fours ?? 0},${v.sixes ?? 0},${v.overs ?? 0},${v.maidens ?? 0},${v.wickets ?? 0};`;
  }
  return out;
}

function buildActiveLineupSignature(state: CricketSuiteState): string {
  const m = state.matches.find((item) => item.id === state.activeMatchId) ?? state.matches[0];
  if (!m) return '';
  return [
    m.id,
    m.team1Id,
    m.team2Id,
    m.status || '',
    m.resultText || '',
    String(m.oversPerInnings ?? ''),
    m.tossWinnerId || '',
    m.tossDecision || '',
    (m.playingXI1 || []).join(','),
    (m.playingXI2 || []).join(','),
    m.currentInningsIndex,
    ...m.innings.map((inn) =>
      [
        inn.battingTeamId,
        inn.bowlingTeamId,
        String(inn.target ?? ''),
        inn.strikerId || '',
        inn.nonStrikerId || '',
        inn.bowlerId || '',
        (inn.battingOrder || []).join(','),
        formatStatOffsetsSig(inn.battingStatOffsets),
        formatStatOffsetsSig(inn.bowlingStatOffsets),
      ].join(':')
    ),
  ].join('|');
}

function hasWorkspaceEntityDifference(a: CricketSuiteState, b: CricketSuiteState): boolean {
  if (
    a.teams.length !== b.teams.length ||
    a.matches.length !== b.matches.length ||
    a.tournaments.length !== b.tournaments.length ||
    a.activeMatchId !== b.activeMatchId ||
    a.activeTournamentId !== b.activeTournamentId
  ) {
    return true;
  }
  if (buildTournamentsSignature(a) !== buildTournamentsSignature(b)) {
    return true;
  }
  if (buildTeamsSignature(a) !== buildTeamsSignature(b)) {
    return true;
  }
  if (buildActiveLineupSignature(a) !== buildActiveLineupSignature(b)) {
    return true;
  }
  const aTeamIds = new Set(a.teams.map((t) => t.id));
  for (const t of b.teams) {
    if (!aTeamIds.has(t.id)) return true;
  }
  const aMatchIds = new Set(a.matches.map((m) => m.id));
  for (const m of b.matches) {
    if (!aMatchIds.has(m.id)) return true;
  }
  return false;
}

export function useCricketSuiteStore(
  rawUid: string,
  userLabel?: string,
  rawCloudUserKey?: string,
  fallbackCloudKeys?: string[]
) {
  const rawSanitizedUid = sanitizeUid(rawUid);
  const canonicalRoomId = rawSanitizedUid ? sanitizeLiveRoomId(rawSanitizedUid) : '';
  const uid = canonicalRoomId;
  const cloudUserKey = normalizeCloudUserKey(rawCloudUserKey || rawUid || canonicalRoomId);
  const extraCloudFallbackKey = (fallbackCloudKeys || [])
    .map((k) => normalizeCloudUserKey(k))
    .filter((k) => Boolean(k) && k !== cloudUserKey)
    .join('|');
  const userLabelRef = useRef<string | undefined>(userLabel);
  userLabelRef.current = userLabel;

  const [state, setState] = useState<CricketSuiteState>(
    () =>
      loadLocalWorkspaceBackup(cloudUserKey, uid, userLabel) ??
      createInitialCricketSuiteState(uid, userLabel)
  );
  // Cache-first: NEVER block the UI with a full-screen loading or error screen.
  const [loadStatus, setLoadStatus] = useState<WorkspaceLoadStatus>('ready');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBackgroundSyncing, setIsBackgroundSyncing] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<WorkspaceSyncStatus>('synced');
  const [lastCloudError, setLastCloudError] = useState<string | null>(null);
  const [lastCloudSavedAt, setLastCloudSavedAt] = useState<number | null>(null);
  const [cloudTargets, setCloudTargets] = useState<{ server: boolean; firebase: boolean }>({
    server: false,
    firebase: false,
  });
  const cloudTargetsRef = useRef(cloudTargets);
  cloudTargetsRef.current = cloudTargets;
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [hasPendingSync, setHasPendingSync] = useState<boolean>(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const firebaseUserUid = firebaseUser?.uid || '';
  const firebaseUserEmailVerified = Boolean(firebaseUser?.emailVerified);
  const [firestoreStatus, setFirestoreStatus] = useState<LiveSyncConnectionStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
  );
  const [lastSyncLatencyMs, setLastSyncLatencyMs] = useState<number | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastSyncSource, setLastSyncSource] = useState<
    'supabase' | 'sse' | 'firestore' | 'rtdb' | 'both' | 'local'
  >('local');
  const [rtdbStatus, setRtdbStatus] = useState<LiveSyncConnectionStatus>(() =>
    getRtdbConnectionSnapshot().status
  );
  const [rtdbError, setRtdbError] = useState<string | null>(
    () => getRtdbConnectionSnapshot().errorMessage
  );
  const [rtdbLastUpdatedAt, setRtdbLastUpdatedAt] = useState<number | null>(
    () => getRtdbConnectionSnapshot().lastUpdatedAt
  );
  const syncStatusRef = useRef<WorkspaceSyncStatus>(syncStatus);
  syncStatusRef.current = syncStatus;
  const hasPendingSyncRef = useRef<boolean>(hasPendingSync);
  hasPendingSyncRef.current = hasPendingSync;
  const firestoreStatusRef = useRef<LiveSyncConnectionStatus>(firestoreStatus);
  firestoreStatusRef.current = firestoreStatus;
  const rtdbStatusRef = useRef<LiveSyncConnectionStatus>(rtdbStatus);
  rtdbStatusRef.current = rtdbStatus;
  const rtdbErrorRef = useRef<string | null>(rtdbError);
  rtdbErrorRef.current = rtdbError;
  const lastSyncSourceRef = useRef(lastSyncSource);
  lastSyncSourceRef.current = lastSyncSource;
  const lastSyncMetaPaintAtRef = useRef<number>(0);

  const isHydratedRef = useRef(false);
  const isHydratingRef = useRef(false);
  const hydrationRunIdRef = useRef(0);
  const hydrateRetryCountRef = useRef(0);
  const hydrateRetryTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);
  const remoteRevisionRef = useRef(0);
  const remoteHasDataRef = useRef(false);
  const stateRef = useRef<CricketSuiteState>(state);
  stateRef.current = state;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const localBackupTimerRef = useRef<number | null>(null);
  const retryPushTimerRef = useRef<number | null>(null);
  const sseRetryTimerRef = useRef<number | null>(null);
  const sbRetryTimerRef = useRef<number | null>(null);
  const sbTableTimerRef = useRef<number | null>(null);
  const fsLiveCoalesceTimerRef = useRef<number | null>(null);
  const rtdbCoalesceTimerRef = useRef<number | null>(null);
  const pendingRecordRef = useRef<PendingSyncRecord | null>(null);
  const isPushingRef = useRef(false);
  const isPushingStartedAtRef = useRef(0);
  const inFlightPushPromiseRef = useRef<Promise<CloudSaveResult> | null>(null);
  const needsRepushRef = useRef(false);
  const wasOfflineRef = useRef(false);
  const dirtyTeamIdsRef = useRef<Set<string>>(new Set());
  const dirtyMatchIdsRef = useRef<Set<string>>(new Set());
  const targetedRtdbTimerRef = useRef<number | null>(null);
  const postCommitSyncTimerRef = useRef<number | null>(null);
  const postCommitBaselineRef = useRef<CricketSuiteState | null>(null);
  const postCommitMetaRef = useRef<{
    actionId: string;
    baseRev: number;
    seq: number;
    isUndoOrBallDecrease: boolean;
    forceImmediate: boolean;
  } | null>(null);

  // Adaptive retry backoff counters for slow 2G/3G networks (reset immediately on success/online)
  const sseRetryDelayRef = useRef(450);
  const sbRetryDelayRef = useRef(800);
  const fsLiveRetryDelayRef = useRef(900);
  const rtdbRetryDelayRef = useRef(700);
  const wsRetryDelayRef = useRef(2000);

  // Track last full-snapshot context so normal ball-by-ball taps send ultra-light ~1 KB deltas
  const lastFullBroadcastContextRef = useRef<string>('');
  const lastLiveSeqRef = useRef<number>(0);

  // Automatic zero-debounce SSE real-time queue (<50-150ms OBS/vMix fan-out, latest-wins)
  const sseInFlightRef = useRef(false);
  const sseInFlightStartedAtRef = useRef(0);
  const sseQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
    seq: number;
    delta?: MinimalLiveScoreDelta | null;
    forceFull?: boolean;
    forceReset?: boolean;
  } | null>(null);
  const sseConnectedRef = useRef(false);

  // Primary ultra-fast Supabase Realtime Broadcast (0ms non-blocking) + decoupled background live_scoreboards persistence
  const sbInFlightRef = useRef(false);
  const sbInFlightStartedAtRef = useRef(0);
  const sbQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
    seq: number;
    forceReset?: boolean;
  } | null>(null);
  const sbConnectedRef = useRef(false);

  // Secondary cloud live sync: Firebase Firestore `/liveScoreboards/{ROOM}` (publicly readable by vMix CEF!)
  const fsLiveInFlightRef = useRef(false);
  const fsLiveInFlightStartedAtRef = useRef(0);
  const fsLiveQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
    seq: number;
  } | null>(null);
  const fsLiveRetryTimerRef = useRef<number | null>(null);
  const fsLiveConnectedRef = useRef(false);

  // Firebase Realtime Database (`https://stareventlive-e85fd-default-rtdb.firebaseio.com`):
  // Direct Match ID writes (`liveMatches/{ROOM}/{MATCH_ID}` + `liveRooms/{ROOM}/active`)
  const rtdbInFlightRef = useRef(false);
  const rtdbInFlightStartedAtRef = useRef(0);
  const rtdbQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
    seq: number;
    forceReset?: boolean;
  } | null>(null);
  const rtdbRetryTimerRef = useRef<number | null>(null);
  const rtdbConnectedRef = useRef(false);

  const lastCommittedActionIdRef = useRef<string>('');
  const recentLocalActionIdsRef = useRef<Set<string>>(new Set());
  const lastLocalMutationAtRef = useRef<number>(0);
  const shouldSeedLiveOnHydrateRef = useRef<boolean>(false);
  const lastCloudPullAtRef = useRef<number>(0);

  const trackLocalActionId = useCallback((actionId: string) => {
    if (!actionId) return;
    const set = recentLocalActionIdsRef.current;
    set.add(actionId);
    if (set.size > 100) {
      const oldest = set.values().next().value;
      if (oldest) set.delete(oldest);
    }
  }, []);

  const shouldAcceptRemoteUpdate = useCallback(
    (
      incoming: CricketSuiteState,
      current: CricketSuiteState,
      fromCloudAuthoritative = false,
      explicitDeletion = false
    ): boolean => {
      // NEVER let this browser tab's own pushed state echo back and overwrite newer local state
      if (incoming.lastModifiedByDevice === CLIENT_DEVICE_ID) {
        return false;
      }

      // Never let a blank uninitialized template replace real saved data unless it is an explicit deletion/reset
      if (
        !explicitDeletion &&
        !hasMeaningfulUserData(incoming) &&
        hasMeaningfulUserData(current) &&
        getRevision(incoming) <= getRevision(current)
      ) {
        return false;
      }

      const incomingRev = getRevision(incoming);
      const currentRev = getRevision(current);
      const incomingTs = getSafeUpdatedAt(incoming);
      const currentTs = getSafeUpdatedAt(current);
      const fromOtherDevice =
        Boolean(incoming.lastModifiedByDevice) &&
        incoming.lastModifiedByDevice !== CLIENT_DEVICE_ID;

      // Guard against an older stale replay reverting activeTournamentId unless the
      // incoming snapshot is genuinely newer by revision or timestamp.
      const incomingActiveTourMs = getActiveTournamentCreatedMs(incoming);
      const currentActiveTourMs = getActiveTournamentCreatedMs(current);
      if (
        !explicitDeletion &&
        currentActiveTourMs > 0 &&
        incomingActiveTourMs < currentActiveTourMs &&
        incomingRev <= currentRev &&
        incomingTs <= currentTs + 5_000
      ) {
        return false;
      }

      // Revision-first ordering so a device with a skewed/fast clock can NEVER
      // overwrite a strictly higher revision from this or another device!
      if (incomingRev > currentRev) return true;
      if (incomingRev < currentRev && currentRev > 0) return false;

      // Same revision: reject strictly stale snapshots, accept strictly newer safe timestamps
      if (incomingTs > 0 && currentTs > 0 && incomingTs < currentTs - 5_000) {
        return false;
      }
      if (incomingTs > currentTs) return true;
      if (
        fromOtherDevice &&
        fromCloudAuthoritative &&
        (explicitDeletion ||
          (incomingTs >= currentTs - 5_000 && hasWorkspaceEntityDifference(incoming, current)))
      ) {
        return true;
      }
      return false;
    },
    []
  );

  const flushPendingToCloud = useCallback(
    async (explicitRecord?: PendingSyncRecord): Promise<CloudSaveResult> => {
      if (!uid || !cloudUserKey || !isHydratedRef.current) {
        return {
          ok: false,
          error: 'Workspace is still loading.',
          targets: { server: false, firebase: false },
        };
      }
      if (isPushingRef.current) {
        // Safety release if a browser suspended a fetch promise for >14s on mobile
        if (Date.now() - isPushingStartedAtRef.current < 14_000) {
          if (explicitRecord) {
            pendingRecordRef.current = explicitRecord;
          }
          needsRepushRef.current = true;
          const inFlight = inFlightPushPromiseRef.current;
          if (inFlight) {
            const firstRes = await inFlight;
            // If a newer pending record (e.g., new tournament or match) was queued while the
            // previous push was in flight, flush it BEFORE resolving so callers like
            // `await onFlushCloudSave()` never return early!
            if (pendingRecordRef.current && !isPushingRef.current) {
              return flushPendingToCloud(pendingRecordRef.current);
            }
            return firstRes;
          }
          return {
            ok: true,
            targets: { server: true, firebase: Boolean(auth.currentUser?.emailVerified) },
          };
        }
        isPushingRef.current = false;
        inFlightPushPromiseRef.current = null;
      }

      const record = explicitRecord ?? pendingRecordRef.current;
      if (!record) {
        setHasPendingSync(false);
        return {
          ok: true,
          targets: cloudTargetsRef.current,
        };
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setSyncStatus('offline');
        setHasPendingSync(true);
        setLastCloudError('Offline — waiting for connection to save directly to cloud.');
        return {
          ok: false,
          offline: true,
          error: 'Offline — waiting for connection to save directly to cloud.',
          targets: { server: false, firebase: false },
        };
      }

      if (retryPushTimerRef.current) {
        window.clearTimeout(retryPushTimerRef.current);
        retryPushTimerRef.current = null;
      }

      isPushingRef.current = true;
      isPushingStartedAtRef.current = Date.now();
      needsRepushRef.current = false;
      const pushedRevision = getRevision(record.state);
      const pushedQueuedAt = record.queuedAt;
      const allowDestructiveOrDelete = Boolean(
        record.allowDestructiveReset || record.explicitDeletion
      );
      if (record.forceFullSync || allowDestructiveOrDelete || syncStatusRef.current !== 'synced') {
        setSyncStatus('syncing');
      }

      const runPush = async (): Promise<CloudSaveResult> => {
        try {
          let didNonDestructiveMerge = false;
          let candidateState = compactStateForPersistence({
            ...record.state,
            uid,
          });

          // Guard 1: Never allow an accidental blank payload to wipe existing cloud data
          // unless the user explicitly deleted items or confirmed a full workspace reset.
          if (
            !allowDestructiveOrDelete &&
            remoteHasDataRef.current &&
            !hasMeaningfulUserData(candidateState)
          ) {
            pendingRecordRef.current = null;
            setHasPendingSync(false);
            const [sbCheck, serverCheck, fsCheck] = await Promise.all([
              loadWorkspaceFromRtdb(cloudUserKey, uid, userLabelRef.current),
              fetchServerWorkspace(cloudUserKey),
              auth.currentUser?.emailVerified
                ? loadWorkspaceFromFirestore(uid, userLabelRef.current)
                : Promise.resolve({ ok: false, state: null as CricketSuiteState | null }),
            ]);
            const sbNorm =
              sbCheck.ok && sbCheck.state
                ? normalizeLoadedState(sbCheck.state, uid, userLabelRef.current)
                : null;
            const restored =
              sbNorm || (fsCheck.ok && fsCheck.state ? fsCheck.state : serverCheck.state);
            if (restored) {
              remoteRevisionRef.current = getRevision(restored);
              remoteHasDataRef.current = hasMeaningfulUserData(restored);
              stateRef.current = restored;
              setState(restored);
            }
            setSyncStatus('synced');
            setLastCloudError(null);
            return {
              ok: true,
              targets: { server: Boolean(sbCheck.ok || serverCheck.ok), firebase: fsCheck.ok },
            };
          }

          // Guard 2: Optimistic merge check before overwriting when recovering from offline
          // (skipped on explicit deletion/reset so deleted tournaments are never resurrected!).
          const needsPreWriteMergeCheck =
            !allowDestructiveOrDelete &&
            (wasOfflineRef.current || record.baseRevision < remoteRevisionRef.current);

          if (needsPreWriteMergeCheck) {
            const [sbCheck, serverCheck, fsCheck] = await Promise.all([
              loadWorkspaceFromRtdb(cloudUserKey, uid, userLabelRef.current),
              fetchServerWorkspace(cloudUserKey),
              auth.currentUser?.emailVerified
                ? loadWorkspaceFromFirestore(uid, userLabelRef.current)
                : Promise.resolve({ ok: false, state: null as CricketSuiteState | null }),
            ]);
            const sbNorm =
              sbCheck.ok && sbCheck.state
                ? normalizeLoadedState(sbCheck.state, uid, userLabelRef.current)
                : null;
            const candidates = [
              sbNorm,
              serverCheck.ok && serverCheck.state ? serverCheck.state : null,
              fsCheck.ok && fsCheck.state ? fsCheck.state : null,
            ].filter((x): x is CricketSuiteState => Boolean(x));
            candidates.sort(compareCloudStatesDesc);
            const currentRemote = candidates[0] ?? null;

            if (currentRemote) {
              const latestRemoteRev = getRevision(currentRemote);
              remoteHasDataRef.current =
                remoteHasDataRef.current || hasMeaningfulUserData(currentRemote);

              if (
                latestRemoteRev > record.baseRevision &&
                currentRemote.lastModifiedByDevice !== CLIENT_DEVICE_ID
              ) {
                candidateState = mergeStatesNonDestructively(
                  currentRemote,
                  candidateState,
                  uid
                );
                didNonDestructiveMerge = true;
              } else {
                const nextRev = Math.max(latestRemoteRev, getRevision(candidateState)) + 1;
                candidateState = {
                  ...candidateState,
                  revision: nextRev,
                  lastModifiedByDevice: CLIENT_DEVICE_ID,
                };
              }
            }
          }

          const hasVerifiedFirebase = Boolean(auth.currentUser?.emailVerified);
          const actionId = generateActionId('ws');

          // PRIMARY PERSISTENCE: Save full workspace (tournaments, teams, players, matches, matchSummaries)
          // directly to Firebase Realtime Database (`users/{cloudUserKey}`) + Worker/Server SSE bridge.
          const rtdbSaveWithGuard = new Promise<Awaited<ReturnType<typeof saveWorkspaceToRtdb>>>(
            (resolve) => {
              const timer = globalThis.setTimeout(() => {
                resolve({
                  ok: false,
                  revision: getRevision(candidateState),
                  updatedAt: Date.now(),
                  error: 'Firebase RTDB save timed out — retrying automatically.',
                });
              }, 12_000);
              saveWorkspaceToRtdb({
                userKey: cloudUserKey,
                state: candidateState,
                deviceId: CLIENT_DEVICE_ID,
                allowDeletes: allowDestructiveOrDelete,
                allowTournamentDeletes: Boolean(
                  record.allowDestructiveReset || record.allowTournamentDeletes
                ),
              }).then(
                (res) => {
                  globalThis.clearTimeout(timer);
                  resolve(res);
                },
                (err) => {
                  globalThis.clearTimeout(timer);
                  resolve({
                    ok: false,
                    revision: getRevision(candidateState),
                    updatedAt: Date.now(),
                    error: err instanceof Error ? err.message : 'Firebase RTDB save error.',
                  });
                }
              );
            }
          );

          const [rtdbWsRes, serverRes, fsRes] = await Promise.all([
            rtdbSaveWithGuard,
            pushServerWorkspace({
              roomId: cloudUserKey,
              state: candidateState,
              deviceId: CLIENT_DEVICE_ID,
              actionId,
              allowDestructiveReset: Boolean(record.allowDestructiveReset),
              explicitDeletion: allowDestructiveOrDelete,
            }),
            hasVerifiedFirebase
              ? saveWorkspaceToFirestore({
                  roomId: uid,
                  state: candidateState,
                  deviceId: CLIENT_DEVICE_ID,
                  forceFullSync: Boolean(allowDestructiveOrDelete || record.forceFullSync),
                  allowDeletes: allowDestructiveOrDelete,
                  allowTournamentDeletes: Boolean(
                    record.allowDestructiveReset || record.allowTournamentDeletes
                  ),
                })
              : Promise.resolve(null),
          ]);
          const sbRes = {
            ok: rtdbWsRes.ok,
            viaTable: rtdbWsRes.ok,
            offline: rtdbWsRes.offline,
            error: rtdbWsRes.error,
          };

          const serverAcceptedWrite = Boolean(serverRes.ok && !serverRes.stale);

          // If server preserved existing cloud data against an accidental empty write, adopt it
          if (
            !allowDestructiveOrDelete &&
            serverRes.ok &&
            serverRes.preservedExisting &&
            serverRes.existingState
          ) {
            const adopted = normalizeLoadedState(
              serverRes.existingState,
              uid,
              userLabelRef.current
            );
            if (adopted) {
              remoteRevisionRef.current = getRevision(adopted);
              remoteHasDataRef.current = hasMeaningfulUserData(adopted);
              stateRef.current = adopted;
              setState(adopted);
              saveLocalWorkspaceBackup(cloudUserKey, uid, adopted, false);
              pendingRecordRef.current = null;
              clearPendingSync(cloudUserKey, uid);
              setHasPendingSync(false);
              setSyncStatus('synced');
              setLastCloudError(null);
              return {
                ok: true,
                targets: { server: true, firebase: Boolean(fsRes?.ok) },
              };
            }
          }

          const cloudDbOk = Boolean(serverAcceptedWrite || sbRes.viaTable);
          const firebaseOk = Boolean(rtdbWsRes.ok || fsRes?.ok);
          const anyCloudSaved = cloudDbOk || firebaseOk;

          setCloudTargets({ server: cloudDbOk, firebase: firebaseOk });

          if (!anyCloudSaved) {
            const isNowOffline = Boolean(
              sbRes.offline ||
                serverRes.offline ||
                fsRes?.offline ||
                (typeof navigator !== 'undefined' && !navigator.onLine)
            );
            const errMsg =
              sbRes.error ||
              serverRes.error ||
              fsRes?.error ||
              'Cloud save failed — retrying automatically.';
            setLastCloudError(errMsg);
            setIsOffline(isNowOffline);
            setSyncStatus(isNowOffline ? 'offline' : 'error');
            setHasPendingSync(true);
            if (
              !isNowOffline &&
              !retryPushTimerRef.current &&
              (typeof navigator === 'undefined' || navigator.onLine)
            ) {
              const delay = wsRetryDelayRef.current;
              wsRetryDelayRef.current = Math.min(6000, Math.round(delay * 1.5));
              retryPushTimerRef.current = window.setTimeout(() => {
                retryPushTimerRef.current = null;
                void flushPendingToCloud();
              }, delay);
            }
            return {
              ok: false,
              offline: isNowOffline,
              error: errMsg,
              targets: { server: false, firebase: false },
            };
          }

          // Align revision with authoritative server revision if returned
          if (
            serverRes.ok &&
            typeof serverRes.revision === 'number' &&
            serverRes.revision > getRevision(candidateState)
          ) {
            candidateState = {
              ...candidateState,
              revision: serverRes.revision,
              updatedAt: serverRes.updatedAt || candidateState.updatedAt,
            };
          }

          wsRetryDelayRef.current = 2000;
          const savedTimestamp = Date.now();
          setLastCloudSavedAt(savedTimestamp);
          setLastSyncedAt(savedTimestamp);

          const firebaseWarning = !rtdbWsRes.ok
            ? rtdbWsRes.error || 'Firebase RTDB save failed.'
            : hasVerifiedFirebase && fsRes && !fsRes.ok && !fsRes.authRequired
              ? fsRes.error || 'Firebase backup failed.'
              : null;
          setLastCloudError(firebaseWarning);

          remoteRevisionRef.current = Math.max(
            remoteRevisionRef.current,
            getRevision(candidateState)
          );
          remoteHasDataRef.current = hasMeaningfulUserData(candidateState);

          // Only clear pending in-memory record if no newer edit was queued while this write was in flight
          const latestPending = pendingRecordRef.current;
          const hasNewerPending =
            Boolean(latestPending) &&
            (getRevision(latestPending?.state) > pushedRevision ||
              (latestPending?.queuedAt ?? 0) > pushedQueuedAt);

          if (hasNewerPending) {
            needsRepushRef.current = true;
            setHasPendingSync(true);
            markPendingSync(
              cloudUserKey,
              uid,
              getRevision(latestPending?.state),
              latestPending?.queuedAt || Date.now()
            );
          } else if (rtdbWsRes.ok) {
            pendingRecordRef.current = null;
            clearPendingSync(cloudUserKey, uid);
            setHasPendingSync(false);
            setIsOffline(false);
            wasOfflineRef.current = false;
            setSyncStatus('synced');
          } else {
            // Firebase RTDB write failed even if Worker/Server HTTP succeeded:
            // keep pending marker and schedule retry so data is never lost silently!
            if (!rtdbWsRes.permissionDenied) {
              markPendingSync(
                cloudUserKey,
                uid,
                getRevision(candidateState),
                savedTimestamp
              );
              pendingRecordRef.current = {
                ...record,
                state: candidateState,
              };
              setHasPendingSync(true);
              if (
                !retryPushTimerRef.current &&
                (typeof navigator === 'undefined' || navigator.onLine)
              ) {
                const delay = wsRetryDelayRef.current;
                wsRetryDelayRef.current = Math.min(6000, Math.round(delay * 1.5));
                retryPushTimerRef.current = window.setTimeout(() => {
                  retryPushTimerRef.current = null;
                  void flushPendingToCloud();
                }, delay);
              }
            }
            setIsOffline(Boolean(rtdbWsRes.offline));
            setSyncStatus(rtdbWsRes.offline ? 'offline' : 'error');
          }

          if (
            didNonDestructiveMerge &&
            !hasNewerPending &&
            getRevision(stateRef.current) <= pushedRevision
          ) {
            stateRef.current = candidateState;
            setState(candidateState);
            try {
              channelRef.current?.postMessage(candidateState);
            } catch {
              // ignore
            }
          }

          return {
            ok: true,
            error: firebaseWarning || undefined,
            targets: { server: cloudDbOk, firebase: firebaseOk },
          };
        } catch (err) {
          const isNowOffline = typeof navigator !== 'undefined' && !navigator.onLine;
          const errMsg =
            err instanceof Error ? err.message : 'Unexpected cloud sync error.';
          setLastCloudError(errMsg);
          setSyncStatus(isNowOffline ? 'offline' : 'error');
          setHasPendingSync(true);
          if (
            !retryPushTimerRef.current &&
            (typeof navigator === 'undefined' || navigator.onLine)
          ) {
            const delay = wsRetryDelayRef.current;
            wsRetryDelayRef.current = Math.min(6000, Math.round(delay * 1.5));
            retryPushTimerRef.current = window.setTimeout(() => {
              retryPushTimerRef.current = null;
              void flushPendingToCloud();
            }, delay);
          }
          return {
            ok: false,
            offline: isNowOffline,
            error: errMsg,
            targets: { server: false, firebase: false },
          };
        } finally {
          isPushingRef.current = false;
          inFlightPushPromiseRef.current = null;
          if (needsRepushRef.current) {
            needsRepushRef.current = false;
            window.setTimeout(() => {
              void flushPendingToCloud();
            }, 80);
          }
        }
      };

      const promise = runPush();
      inFlightPushPromiseRef.current = promise;
      return promise;
    },
    [uid, cloudUserKey]
  );

  const scheduleCloudPush = useCallback(
    (
      nextState: CricketSuiteState,
      baseRevision: number,
      allowDestructiveReset = false,
      immediate = false,
      explicitDeletion = false,
      forceFullSync = false,
      allowTournamentDeletes = false
    ) => {
      if (!uid || !cloudUserKey || !isHydratedRef.current) return;

      const now = Date.now();
      const record: PendingSyncRecord = {
        state: nextState,
        baseRevision,
        allowDestructiveReset,
        explicitDeletion,
        allowTournamentDeletes,
        forceFullSync,
        queuedAt: now,
      };
      pendingRecordRef.current = record;
      if (!hasPendingSyncRef.current && immediate) {
        hasPendingSyncRef.current = true;
        setHasPendingSync(true);
      } else {
        hasPendingSyncRef.current = true;
      }
      markPendingSync(cloudUserKey, uid, getRevision(nextState), now);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        if (syncStatusRef.current !== 'offline') setSyncStatus('offline');
        setLastCloudError('Offline — queued to save directly to cloud when reconnected.');
        return;
      }

      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (immediate) {
        if (syncStatusRef.current !== 'syncing') setSyncStatus('syncing');
        void flushPendingToCloud(record);
      } else {
        // Coalesce heavy full-workspace cloud uploads (3500ms) so rapid score taps stay instant;
        // live overlay updates & targeted RTDB patches still fire immediately.
        pushTimerRef.current = window.setTimeout(() => {
          pushTimerRef.current = null;
          void flushPendingToCloud();
        }, 3500);
      }
    },
    [uid, cloudUserKey, flushPendingToCloud]
  );

  // Non-Destructive Cloud-First Hydration with Instant localStorage Backup Recovery:
  // 1. Immediately displays backed-up tournaments from localStorage so page refreshes never flash empty.
  // 2. Fetches all active (non-expired) tournaments & workspace directly from Firebase Firestore,
  //    Supabase, and the Server Hub filtered by the logged-in user's normalized lowercase email/UID.
  // 3. NEVER clears or overwrites existing tournaments in the cloud DB or localStorage on mount/refresh;
  //    unions any tournaments present in cloud or local backup (excluding explicitly deleted IDs) and
  //    automatically backfills any unsynced tournaments permanently to the cloud DB!
  const hydrateFromCloud = useCallback(async () => {
    const runId = ++hydrationRunIdRef.current;
    const isStale = () => runId !== hydrationRunIdRef.current;
    isHydratingRef.current = true;
    if (hydrateRetryTimerRef.current !== null) {
      globalThis.clearTimeout(hydrateRetryTimerRef.current);
      hydrateRetryTimerRef.current = null;
    }

    if (!uid || !cloudUserKey) {
      isHydratingRef.current = false;
      setIsBackgroundSyncing(false);
      setLoadStatus('offline-cache');
      setLoadError('No active Account ID found.');
      return;
    }

    const withStageTimeout = <T,>(promise: Promise<T>, fallback: T, ms: number): Promise<T> =>
      new Promise<T>((resolve) => {
        const timer = globalThis.setTimeout(() => resolve(fallback), ms);
        promise.then(
          (val) => {
            globalThis.clearTimeout(timer);
            resolve(val);
          },
          () => {
            globalThis.clearTimeout(timer);
            resolve(fallback);
          }
        );
      });

    const scheduleSilentRetry = () => {
      if (hydrateRetryCountRef.current >= 1) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      // Never re-run heavy cloud hydration while the user is actively scoring
      if (Date.now() - lastLocalMutationAtRef.current < 8000) return;
      hydrateRetryCountRef.current += 1;
      if (hydrateRetryTimerRef.current !== null) {
        globalThis.clearTimeout(hydrateRetryTimerRef.current);
      }
      hydrateRetryTimerRef.current = globalThis.setTimeout(() => {
        hydrateRetryTimerRef.current = null;
        if (isStale() || Date.now() - lastLocalMutationAtRef.current < 5000) return;
        void hydrateFromCloud();
      }, 4000);
    };

    let localBackup: CricketSuiteState | null = null;
    const hardStopTimer = globalThis.setTimeout(() => {
      if (isStale() || !isHydratingRef.current) return;
      // Silent timeout fallback: keep current/cached UI interactive — NEVER block screen!
      const preserved =
        localBackup || stateRef.current || createInitialCricketSuiteState(uid, userLabelRef.current);
      if (localBackup && hasMeaningfulUserData(localBackup)) {
        isHydratedRef.current = true;
        stateRef.current = preserved;
        setState(preserved);
      }
      setLoadStatus('offline-cache');
      setSyncStatus('offline');
      setIsBackgroundSyncing(false);
      setLoadError('Offline - Local Mode');
      isHydratingRef.current = false;
      scheduleSilentRetry();
    }, 4_000);

    try {
      // Cache-first (stale-while-revalidate): render cached data immediately, then sync cloud silently
      localBackup = loadLocalWorkspaceBackup(cloudUserKey, uid, userLabelRef.current);
      const deletedTournamentIds = loadDeletedTournamentIds(cloudUserKey, uid);

      if (localBackup && hasMeaningfulUserData(localBackup) && !hasMeaningfulUserData(stateRef.current)) {
        stateRef.current = localBackup;
        setState(localBackup);
      }

      setIsBackgroundSyncing(true);
      setLoadError(null);
      setSyncStatus('syncing');

    const firestoreFetchPromise = (async () => {
      try {
        await Promise.race([
          auth.authStateReady(),
          new Promise<void>((resolve) => globalThis.setTimeout(resolve, 700)),
        ]);
      } catch {
        // Continue safely
      }
      if (!auth.currentUser?.emailVerified) return null;
      return loadWorkspaceFromFirestore(uid, userLabelRef.current);
    })();

    const [rtdbWsResult, serverResult, firestoreResult, realtimeLiveSnap, rtdbLiveSnap] =
      await Promise.all([
        withStageTimeout(
          loadWorkspaceFromRtdb(cloudUserKey, uid, userLabelRef.current),
          {
            ok: false,
            exists: false,
            state: null,
            revision: 0,
            updatedAt: 0,
            error: 'Firebase Realtime Database request timed out. Please retry.',
          },
          12500
        ),
        withStageTimeout(
          fetchServerWorkspace(cloudUserKey),
          {
            ok: false,
            state: null,
            error: 'Sync server request timed out.',
          },
          5000
        ),
        withStageTimeout(firestoreFetchPromise, null, 7500),
        withStageTimeout(fetchLatestRealtimeSnapshot(uid).catch(() => null), null, 3500),
        withStageTimeout(fetchRtdbLiveOnce(uid).catch(() => null), null, 8000),
      ]);

    if (isStale()) return;

    const supabaseResult = {
      ...rtdbWsResult,
      fromLegacyKey: false,
    };
    const supabaseLiveSnap = null as typeof realtimeLiveSnap;

    const hasVerifiedFirebase = Boolean(auth.currentUser?.emailVerified);

    const supabaseState =
      supabaseResult.ok && supabaseResult.state
        ? normalizeLoadedState(supabaseResult.state, uid, userLabelRef.current)
        : null;
    const serverState =
      serverResult.ok && serverResult.state
        ? normalizeLoadedState(serverResult.state, uid, userLabelRef.current)
        : null;
    const firebaseState =
      firestoreResult?.ok && firestoreResult.state
        ? normalizeLoadedState(firestoreResult.state, uid, userLabelRef.current)
        : null;
    const rtdbHydratedState = rtdbLiveSnap
      ? applyRtdbPayloadToSuiteState(null, rtdbLiveSnap, uid, { allowRevisionAdopt: true })
      : null;

    const anyCloudReachable = Boolean(
      supabaseResult.ok || serverResult.ok || firestoreResult?.ok || rtdbLiveSnap !== null
    );
    const firebaseError =
      hasVerifiedFirebase && firestoreResult && !firestoreResult.ok && !firestoreResult.authRequired
        ? firestoreResult.error || null
        : null;

    if (!anyCloudReachable) {
      const offlineFlag = Boolean(
        supabaseResult.offline ||
          serverResult.offline ||
          firestoreResult?.offline ||
          (typeof navigator !== 'undefined' && !navigator.onLine)
      );
      const errMsg =
        supabaseResult.error ||
        serverResult.error ||
        firestoreResult?.error ||
        'Offline - Local Mode';
      const safeErrMsg = toSafeErrorMessage(errMsg, 'Offline - Local Mode');
      setLastCloudError(safeErrMsg);

      // NEVER block the screen with an error/retry overlay! Always render cached or clean default UI.
      const preservedFallback =
        (localBackup && hasMeaningfulUserData(localBackup) ? localBackup : null) ||
        stateRef.current ||
        createInitialCricketSuiteState(uid, userLabelRef.current);
      isHydratedRef.current = Boolean(hasMeaningfulUserData(preservedFallback));
      stateRef.current = preservedFallback;
      setState(preservedFallback);
      setIsOffline(offlineFlag);
      setSyncStatus('offline');
      setLoadError(safeErrMsg);
      setLoadStatus('offline-cache');
      setIsBackgroundSyncing(false);
      scheduleSilentRetry();
      return;
    }

    // Cloud database responded cleanly — reset retry counter!
    hydrateRetryCountRef.current = 0;
    setIsOffline(false);
    setIsBackgroundSyncing(false);
    setCloudTargets({
      server: Boolean(supabaseResult.ok || serverResult.ok),
      firebase: Boolean(firestoreResult?.ok || rtdbLiveSnap !== null),
    });
    setLastCloudError(firebaseError ? toSafeErrorMessage(firebaseError, '') : null);

    // Cloud DBs (Supabase, Express Server Hub, Firebase Firestore / RTDB) are the authoritative
    // Single Source of Truth on page load/refresh! Only adopt `localBackup` ahead of cloud
    // if NO cloud record exists yet, OR if this exact device has a strictly newer unflushed
    // local edit (e.g. user refreshed 100ms after editing before the HTTP write finished).
    // Full workspaces (RTDB workspace, Server Hub, Firestore) are authoritative sources.
    // The partial RTDB live snapshot (`rtdbHydratedState`) only holds 1 match & 2 playing teams,
    // so NEVER let it replace a real full workspace as `primaryState` — only use it as a fallback
    // or to union missing live match progress/teams afterwards.
    const fullCloudCandidates = [supabaseState, serverState, firebaseState].filter(
      (s): s is CricketSuiteState => Boolean(s && hasMeaningfulUserData(s))
    );
    fullCloudCandidates.sort(compareCloudStatesDesc);
    const cloudCandidates =
      fullCloudCandidates.length > 0
        ? [
            ...fullCloudCandidates,
            ...(rtdbHydratedState && hasMeaningfulUserData(rtdbHydratedState)
              ? [rtdbHydratedState]
              : []),
          ]
        : rtdbHydratedState && hasMeaningfulUserData(rtdbHydratedState)
          ? [rtdbHydratedState]
          : [];
    const bestCloudState = fullCloudCandidates[0] ?? cloudCandidates[0] ?? null;

    const localHasPendingQueue = hasPendingSyncMarker(cloudUserKey, uid);
    // CRITICAL: Never allow a cached localStorage object to beat Firebase RTDB/cloud
    // or push stale state back into Firebase RTDB after a page refresh!
    const allCandidates: CricketSuiteState[] = bestCloudState
      ? cloudCandidates
      : localBackup && hasMeaningfulUserData(localBackup)
        ? [localBackup]
        : [];

    const primaryState: CricketSuiteState | null = allCandidates[0] ?? null;
    let needsCanonicalBackfill = Boolean(supabaseResult.fromLegacyKey);

    if (primaryState) {
      // Non-destructively union ALL tournaments (active, upcoming, completed, and expired)
      // across ALL cloud backends AND localStorage backup so old/expired tournaments never disappear,
      // while still respecting explicitly deleted tournament IDs.
      let mergedState: CricketSuiteState = primaryState;
      const tourMap = new Map<string, CricketSuiteState['tournaments'][number]>();
      const tourUnionSources =
        localBackup && localBackup.tournaments.length > 0
          ? [...allCandidates, localBackup]
          : allCandidates;
      for (const candidate of [...tourUnionSources].reverse()) {
        for (const t of candidate.tournaments) {
          if (!t?.id || deletedTournamentIds.has(t.id)) continue;
          const prevT = tourMap.get(t.id);
          tourMap.set(
            t.id,
            prevT
              ? { ...prevT, ...t, logoUrl: t.logoUrl || prevT.logoUrl || '' }
              : t
          );
        }
      }

      if (tourMap.size > 0) {
        const unionTours = Array.from(tourMap.values());
        const reconciledUnion = reconcileActiveTournamentList(
          unionTours,
          primaryState.activeTournamentId
        );
        const primaryTourIds = new Set(primaryState.tournaments.map((t) => t.id));
        const addedFromOtherSource = reconciledUnion.tournaments.some(
          (t) => !primaryTourIds.has(t.id)
        );
        if (
          addedFromOtherSource ||
          reconciledUnion.activeTournamentId !== primaryState.activeTournamentId
        ) {
          mergedState = {
            ...primaryState,
            tournaments: reconciledUnion.tournaments,
            activeTournamentId: reconciledUnion.activeTournamentId,
          };
          needsCanonicalBackfill = true;
        }
      }

      // Non-destructively union teams & players across ALL cloud backends (and strictly newer local
      // edits) so a partial live snapshot or lagging backend can NEVER make added teams disappear!
      const deletedTeamIds = loadDeletedTeamIds(cloudUserKey, uid);
      let unionTeams = (Array.isArray(mergedState.teams) ? mergedState.teams : []).filter(
        (t) => t?.id && !deletedTeamIds.has(t.id)
      );
      let teamsChangedByUnion = unionTeams.length !== mergedState.teams.length;
      for (const candidate of allCandidates) {
        if (candidate === primaryState) continue;
        const mergeTeamsRes = mergeTeamsNonDestructively(
          unionTeams,
          candidate.teams,
          deletedTeamIds
        );
        if (mergeTeamsRes.addedFromSecondary) {
          unionTeams = mergeTeamsRes.teams;
          teamsChangedByUnion = true;
        }
      }
      if (teamsChangedByUnion) {
        mergedState = {
          ...mergedState,
          teams: unionTeams,
        };
        needsCanonicalBackfill = true;
      }

      // Non-destructively union matches across ALL cloud backends (and strictly newer local edits)
      // so a lagging backend snapshot can NEVER make matches disappear on refresh,
      // while still respecting explicitly deleted match IDs.
      const deletedMatchIds = loadDeletedMatchIds(cloudUserKey, uid);
      let unionMatches = mergedState.matches.filter((m) => m?.id && !deletedMatchIds.has(m.id));
      let matchesChangedByUnion = unionMatches.length !== mergedState.matches.length;
      for (const candidate of allCandidates) {
        if (candidate === primaryState) continue;
        const mergeRes = mergeMatchesNonDestructively(
          unionMatches,
          candidate.matches,
          deletedMatchIds
        );
        if (mergeRes.addedFromSecondary) {
          unionMatches = mergeRes.matches;
          matchesChangedByUnion = true;
        }
      }
      if (matchesChangedByUnion) {
        mergedState = {
          ...mergedState,
          matches: unionMatches,
        };
        needsCanonicalBackfill = true;
      }

      // Never merge stale localStorage cache back into cloud-loaded state or trigger a backfill write.

      const isBackendBehind = (other: CricketSuiteState | null): boolean => {
        if (!other) return true;
        if (other.activeTournamentId !== mergedState.activeTournamentId) return true;
        if (buildTournamentsSignature(other) !== buildTournamentsSignature(mergedState)) return true;
        if (buildTeamsSignature(other) !== buildTeamsSignature(mergedState)) return true;
        if (buildActiveLineupSignature(other) !== buildActiveLineupSignature(mergedState)) return true;
        if (getUpdatedAt(other) + 5_000 < getUpdatedAt(mergedState)) return true;
        return false;
      };

      if (supabaseResult.ok && (!supabaseResult.exists || isBackendBehind(supabaseState))) {
        needsCanonicalBackfill = true;
      }
      if (serverResult.ok && (!serverResult.exists || isBackendBehind(serverState))) {
        needsCanonicalBackfill = true;
      }
      if (
        hasVerifiedFirebase &&
        firestoreResult?.ok &&
        (!firestoreResult.exists || isBackendBehind(firebaseState))
      ) {
        needsCanonicalBackfill = true;
      }

      let resolvedState = compactStateForPersistence({
        ...mergedState,
        uid,
      });

      // Reconcile any brand-new balls / match score that were pushed to the 0ms live channel
      // or Firebase RTDB just before a page refresh (strictly scoped to the SAME active tournament!).
      const liveCandidates = [realtimeLiveSnap, supabaseLiveSnap]
        .filter((s): s is NonNullable<typeof s> => Boolean(s && s.matchState?.id))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

      const bestLiveSnap = liveCandidates[0];
      const rtdbTs = rtdbLiveSnap?.updatedAtMs || 0;
      const bestLiveSnapTs = bestLiveSnap ? Number(bestLiveSnap.updatedAt) || 0 : 0;

      if (rtdbLiveSnap && rtdbLiveSnap.matchState && resolvedState.activeTournamentId && rtdbTs >= bestLiveSnapTs) {
        const rtdbTourId =
          rtdbLiveSnap.activeTournamentId ||
          rtdbLiveSnap.tournamentSummary?.id ||
          rtdbLiveSnap.matchState.tournamentId ||
          '';
        const sameActiveTour =
          Boolean(rtdbTourId) && rtdbTourId === resolvedState.activeTournamentId;
        const wsUpdatedAt = getSafeUpdatedAt(resolvedState);
        const existingMatch = resolvedState.matches.find(
          (m) => m.id === rtdbLiveSnap.matchState?.id
        );
        const rtdbAhead = Boolean(
          existingMatch &&
            getMatchProgressRank(rtdbLiveSnap.matchState) > getMatchProgressRank(existingMatch)
        );
        const rtdbSafeTs =
          rtdbTs > Date.now() + MAX_FUTURE_SKEW_MS ? Date.now() : rtdbTs;
        if (sameActiveTour && (rtdbSafeTs > wsUpdatedAt + 150 || rtdbAhead)) {
          const mergedRtdb = applyRtdbPayloadToSuiteState(
            resolvedState,
            rtdbLiveSnap,
            uid
          );
          resolvedState = compactStateForPersistence({
            ...mergedRtdb,
            uid,
            activeTournamentId: resolvedState.activeTournamentId,
            tournaments: resolvedState.tournaments,
          });
          needsCanonicalBackfill = true;
        }
      } else if (bestLiveSnap && bestLiveSnap.matchState && resolvedState.activeTournamentId) {
        const liveTourId =
          bestLiveSnap.activeTournamentId ||
          bestLiveSnap.tournamentSummary?.id ||
          bestLiveSnap.matchState.tournamentId ||
          '';
        const sameActiveTournament =
          Boolean(liveTourId) && liveTourId === resolvedState.activeTournamentId;
        const wsUpdatedAt = getUpdatedAt(resolvedState);
        const liveUpdatedAt = Number(bestLiveSnap.updatedAt) || 0;
        const existingMatch = resolvedState.matches.find(
          (m) => m.id === bestLiveSnap.matchState?.id
        );
        const liveMatchIsStrictlyAhead = Boolean(
          existingMatch &&
            getMatchProgressRank(bestLiveSnap.matchState) > getMatchProgressRank(existingMatch) &&
            liveUpdatedAt >= wsUpdatedAt - 2_000
        );
        const liveTimestampIsStrictlyNewer = liveUpdatedAt > wsUpdatedAt + 150;

        if (sameActiveTournament && (liveTimestampIsStrictlyNewer || liveMatchIsStrictlyAhead)) {
          const mergedLive = applyCompactLiveSnapshotToSuiteState(
            resolvedState,
            bestLiveSnap,
            uid
          );
          resolvedState = compactStateForPersistence({
            ...mergedLive,
            uid,
            activeTournamentId: resolvedState.activeTournamentId,
            tournaments: resolvedState.tournaments,
          });
          needsCanonicalBackfill = true;
        }
      }

      // Preserve explicit theme lock preference and enforce one-way completed status lock.
      // NEVER restore a stale `activeMatchId` from localStorage over Firebase RTDB!
      resolvedState = preserveNewerTheme(resolvedState, undefined, uid);
      resolvedState = {
        ...resolvedState,
        matches: resolvedState.matches.map((m) => enforceOneWayMatchStatus(m)),
      };
      // Clear any stale cached live score backup whenever active match/tournament differs or is completed.
      const completedMatchIdsOnBoot = new Set(
        resolvedState.matches.filter((m) => isMatchMarkedCompleted(m)).map((m) => m.id)
      );
      if (completedMatchIdsOnBoot.size > 0) {
        clearLocalLiveMatchScoreBackup(cloudUserKey, uid, completedMatchIdsOnBoot);
      }
      if (resolvedState.activeMatchId && completedMatchIdsOnBoot.has(resolvedState.activeMatchId)) {
        clearLocalLiveMatchScoreBackup(cloudUserKey, uid);
      }
      if (resolvedState.activeMatchId) {
        saveLocalActiveMatchId(cloudUserKey, uid, resolvedState.activeMatchId);
      } else {
        clearLocalActiveMatchId(cloudUserKey, uid);
      }
      void localHasPendingQueue;
      const latestRemoteLiveTs = Math.max(bestLiveSnapTs, rtdbTs);
      const remoteLiveFloorSeq = Math.max(
        lastLiveSeqRef.current,
        Number(bestLiveSnap?.seq) || 0,
        Number(rtdbLiveSnap?.seq) || 0,
        getRevision(resolvedState)
      );
      lastLiveSeqRef.current = remoteLiveFloorSeq;

      const remoteActiveMatchId =
        rtdbLiveSnap?.activeMatchId ||
        bestLiveSnap?.activeMatchId ||
        bestLiveSnap?.matchState?.id ||
        '';
      const activeMatchMismatch = Boolean(
        resolvedState.activeMatchId &&
          remoteActiveMatchId &&
          resolvedState.activeMatchId.toLowerCase() !== remoteActiveMatchId.toLowerCase() &&
          getUpdatedAt(resolvedState) >= latestRemoteLiveTs - 500
      );

      shouldSeedLiveOnHydrateRef.current = Boolean(
        (!bestLiveSnap && !rtdbLiveSnap) ||
          needsCanonicalBackfill ||
          activeMatchMismatch ||
          getUpdatedAt(resolvedState) > latestRemoteLiveTs + 1500
      );

      const remoteRev = getRevision(resolvedState);
      if (needsCanonicalBackfill) {
        const bumpedRev =
          Math.max(
            remoteRev,
            getRevision(supabaseState),
            getRevision(serverState),
            getRevision(firebaseState),
            getRevision(localBackup)
          ) + 1;
        const bumpedState: CricketSuiteState = {
          ...resolvedState,
          revision: bumpedRev,
          updatedAt: Math.max(Date.now(), getUpdatedAt(resolvedState) + 1),
          lastModifiedByDevice: CLIENT_DEVICE_ID,
        };
        remoteRevisionRef.current = bumpedRev;
        remoteHasDataRef.current = hasMeaningfulUserData(bumpedState);
        isHydratedRef.current = true;
        stateRef.current = bumpedState;
        setState(bumpedState);
        saveLocalWorkspaceBackup(cloudUserKey, uid, bumpedState, false);
        setLoadStatus('ready');
        setLastCloudSavedAt(bumpedState.updatedAt);

        const backfillRecord: PendingSyncRecord = {
          state: bumpedState,
          baseRevision: remoteRev,
          forceFullSync: true,
          queuedAt: Date.now(),
        };
        pendingRecordRef.current = backfillRecord;
        setHasPendingSync(true);
        void flushPendingToCloud(backfillRecord);
      } else {
        remoteRevisionRef.current = remoteRev;
        remoteHasDataRef.current = hasMeaningfulUserData(resolvedState);
        isHydratedRef.current = true;
        stateRef.current = resolvedState;
        setState(resolvedState);
        saveLocalWorkspaceBackup(cloudUserKey, uid, resolvedState, false);
        setLoadStatus('ready');
        setLastCloudSavedAt(getUpdatedAt(resolvedState) || Date.now());
        pendingRecordRef.current = null;
        clearPendingSync(cloudUserKey, uid);
        setHasPendingSync(false);
        setSyncStatus('synced');
      }
      return;
    }

    // One-time legacy fallback read if an older pre-workspace Supabase row exists
    try {
      const legacy = await fetchLegacySupabaseReadOnly(uid, userLabelRef.current);
      if (legacy.ok && legacy.state && hasMeaningfulUserData(legacy.state)) {
        const migrated = compactStateForPersistence({
          ...legacy.state,
          uid,
          revision: Math.max(1, getRevision(legacy.state)),
          updatedAt: Math.max(Date.now(), getUpdatedAt(legacy.state)),
          lastModifiedByDevice: CLIENT_DEVICE_ID,
        });
        const migrationRecord: PendingSyncRecord = {
          state: migrated,
          baseRevision: 0,
          forceFullSync: true,
          queuedAt: Date.now(),
        };
        pendingRecordRef.current = migrationRecord;
        isHydratedRef.current = true;
        remoteRevisionRef.current = 0;
        remoteHasDataRef.current = false;
        stateRef.current = migrated;
        setState(migrated);
        saveLocalWorkspaceBackup(cloudUserKey, uid, migrated, false);
        setLoadStatus('ready');
        setHasPendingSync(true);
        void flushPendingToCloud(migrationRecord);
        return;
      }
    } catch {
      // Ignore legacy fallback failures
    }

    // Truly new account with zero cloud or local data — do NOT write blank state to DB or localStorage!
    const freshBlank = createInitialCricketSuiteState(uid, userLabelRef.current);
    isHydratedRef.current = true;
    remoteRevisionRef.current = 0;
    remoteHasDataRef.current = false;
    stateRef.current = freshBlank;
    setState(freshBlank);
    setLoadStatus('ready');
    setHasPendingSync(false);
    setSyncStatus('synced');
    } catch (err) {
      if (isStale()) return;
      const rawErr =
        err instanceof Error ? err.message : 'Unexpected error while loading tournament data.';
      const safeErrMsg = toSafeErrorMessage(
        rawErr,
        'Unexpected error while loading your tournament data. Your saved data is safe — please tap Retry.'
      );
      if (typeof console !== 'undefined') {
        console.error('[useCricketSuiteStore] hydrateFromCloud failed:', err);
      }
      setLastCloudError(safeErrMsg);
      setLoadError(safeErrMsg);
      setSyncStatus('error');

      const preservedFallback =
        (localBackup && hasMeaningfulUserData(localBackup) ? localBackup : null) ||
        stateRef.current ||
        createInitialCricketSuiteState(uid, userLabelRef.current);
      isHydratedRef.current = Boolean(hasMeaningfulUserData(preservedFallback));
      stateRef.current = preservedFallback;
      setState(preservedFallback);
      setLoadStatus('offline-cache');
      setIsBackgroundSyncing(false);
      scheduleSilentRetry();
    } finally {
      globalThis.clearTimeout(hardStopTimer);
      if (!isStale()) {
        isHydratingRef.current = false;
        setIsBackgroundSyncing(false);
      }
    }
  }, [uid, rawSanitizedUid, cloudUserKey, extraCloudFallbackKey, flushPendingToCloud]);

  // Run initial cloud hydration whenever authenticated `uid` changes
  useEffect(() => {
    hydrateRetryCountRef.current = 0;
    void hydrateFromCloud();
    return () => {
      isHydratedRef.current = false;
      if (hydrateRetryTimerRef.current !== null) {
        globalThis.clearTimeout(hydrateRetryTimerRef.current);
        hydrateRetryTimerRef.current = null;
      }
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (localBackupTimerRef.current) {
        window.clearTimeout(localBackupTimerRef.current);
        localBackupTimerRef.current = null;
      }
      if (retryPushTimerRef.current) {
        window.clearTimeout(retryPushTimerRef.current);
        retryPushTimerRef.current = null;
      }
      if (sseRetryTimerRef.current) {
        window.clearTimeout(sseRetryTimerRef.current);
        sseRetryTimerRef.current = null;
      }
      if (sbRetryTimerRef.current) {
        window.clearTimeout(sbRetryTimerRef.current);
        sbRetryTimerRef.current = null;
      }
      if (sbTableTimerRef.current) {
        window.clearTimeout(sbTableTimerRef.current);
        sbTableTimerRef.current = null;
      }
      if (fsLiveRetryTimerRef.current) {
        window.clearTimeout(fsLiveRetryTimerRef.current);
        fsLiveRetryTimerRef.current = null;
      }
      if (fsLiveCoalesceTimerRef.current) {
        window.clearTimeout(fsLiveCoalesceTimerRef.current);
        fsLiveCoalesceTimerRef.current = null;
      }
      if (rtdbRetryTimerRef.current) {
        window.clearTimeout(rtdbRetryTimerRef.current);
        rtdbRetryTimerRef.current = null;
      }
      if (rtdbCoalesceTimerRef.current) {
        window.clearTimeout(rtdbCoalesceTimerRef.current);
        rtdbCoalesceTimerRef.current = null;
      }
    };
  }, [hydrateFromCloud]);

  // Firebase RTDB real-time channels connect automatically on mount via `subscribeRtdbMatchAndRoom`
  useEffect(() => {
    if (!uid) return;
  }, [uid]);

  // Automatic zero-debounce push to Express Real-Time SSE Hub (sends ~1 KB score_delta on ball taps,
  // latest-wins coalescing + capped exponential-backoff retry so slow internet never blocks UI!)
  const flushRealtimeQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (sseInFlightRef.current) {
      // Safety unlock if a slow mobile network stalled a fetch promise for >5.5s
      if (Date.now() - sseInFlightStartedAtRef.current < 5_500) {
        return;
      }
      sseInFlightRef.current = false;
    }

    const nextItem = sseQueuedCommitRef.current;
    if (!nextItem) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFirestoreStatus('offline');
      return;
    }

    if (sseRetryTimerRef.current) {
      window.clearTimeout(sseRetryTimerRef.current);
      sseRetryTimerRef.current = null;
    }

    sseQueuedCommitRef.current = null;
    sseInFlightRef.current = true;
    sseInFlightStartedAtRef.current = Date.now();
    if (!sbConnectedRef.current && firestoreStatusRef.current !== 'connected' && firestoreStatusRef.current !== 'syncing') {
      setFirestoreStatus('syncing');
    }

    let succeeded = false;
    try {
      const res =
        nextItem.delta && !nextItem.forceFull && !nextItem.forceReset
          ? await pushRealtimeScoreDelta({
              roomId: uid,
              delta: nextItem.delta,
            })
          : await pushRealtimeScoreboardUpdate({
              roomId: uid,
              state: nextItem.state,
              actionId: nextItem.actionId,
              deviceId: CLIENT_DEVICE_ID,
              seq: nextItem.seq,
              forceReset: nextItem.forceReset,
            });

      if (res.ok) {
        succeeded = true;
        sseRetryDelayRef.current = 250;
        lastCommittedActionIdRef.current = nextItem.actionId;
        sseConnectedRef.current = true;
        if (typeof res.revision === 'number') {
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, res.revision);
        }
        const nowPaint = Date.now();
        if (nowPaint - lastSyncMetaPaintAtRef.current >= 2500) {
          lastSyncMetaPaintAtRef.current = nowPaint;
          setLastSyncedAt(res.updatedAt ?? nowPaint);
          setLastSyncSource(sbConnectedRef.current ? 'both' : 'sse');
          if (typeof res.latencyMs === 'number' && !sbConnectedRef.current) {
            setLastSyncLatencyMs(res.latencyMs);
          }
        }
        if (
          !sseQueuedCommitRef.current &&
          !sbQueuedCommitRef.current &&
          firestoreStatusRef.current !== 'connected'
        ) {
          setFirestoreStatus('connected');
        }
      } else if (res.offline) {
        // Keep latest-wins item queued for auto-flush on reconnect
        const queuedAfter = sseQueuedCommitRef.current as typeof nextItem | null;
        if (!queuedAfter || nextItem.seq > queuedAfter.seq) {
          sseQueuedCommitRef.current = nextItem;
        }
        sseConnectedRef.current = false;
        setFirestoreStatus('offline');
      } else {
        const queuedAfter = sseQueuedCommitRef.current as typeof nextItem | null;
        if (!queuedAfter || nextItem.seq > queuedAfter.seq) {
          sseQueuedCommitRef.current = nextItem;
        }
        sseConnectedRef.current = false;
        setFirestoreStatus(sbConnectedRef.current ? 'connected' : 'reconnecting');
        const delay = sseRetryDelayRef.current;
        sseRetryDelayRef.current = Math.min(3500, Math.round(delay * 1.6));
        sseRetryTimerRef.current = window.setTimeout(() => {
          sseRetryTimerRef.current = null;
          if (sseQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
            void flushRealtimeQueue();
          }
        }, delay);
      }
    } finally {
      sseInFlightRef.current = false;
      if (
        sseQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        if (succeeded) {
          void flushRealtimeQueue();
        } else if (!sseRetryTimerRef.current) {
          const delay = sseRetryDelayRef.current;
          sseRetryDelayRef.current = Math.min(3500, Math.round(delay * 1.6));
          sseRetryTimerRef.current = window.setTimeout(() => {
            sseRetryTimerRef.current = null;
            if (sseQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void flushRealtimeQueue();
            }
          }, delay);
        }
      }
    }
  }, [uid]);

  // Background durable scoreboard persistence now runs through Firebase RTDB (`flushRtdbQueue`).
  // Kept as a no-op callback so existing hook dependency arrays remain stable.
  const flushSupabaseQueue = useCallback(async () => {
    sbQueuedCommitRef.current = null;
    sbConnectedRef.current = rtdbConnectedRef.current;
  }, []);

  // CLOUD MIRROR: Firebase Firestore `/liveScoreboards/{ROOM}` so vMix overlays read the exact same live path
  const flushFirestoreLiveQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      fsLiveQueuedCommitRef.current = null;
      return;
    }
    if (fsLiveInFlightRef.current) {
      if (Date.now() - fsLiveInFlightStartedAtRef.current < 6_500) {
        return;
      }
      fsLiveInFlightRef.current = false;
    }

    const nextItem = fsLiveQueuedCommitRef.current;
    if (!nextItem) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    if (fsLiveRetryTimerRef.current) {
      window.clearTimeout(fsLiveRetryTimerRef.current);
      fsLiveRetryTimerRef.current = null;
    }

    fsLiveQueuedCommitRef.current = null;
    fsLiveInFlightRef.current = true;
    fsLiveInFlightStartedAtRef.current = Date.now();

    let succeeded = false;
    try {
      const res = await commitLiveScoreboardTransaction({
        roomId: uid,
        state: nextItem.state,
        actionId: nextItem.actionId,
        deviceId: CLIENT_DEVICE_ID,
      });
      if (res.ok) {
        succeeded = true;
        fsLiveRetryDelayRef.current = 900;
        fsLiveConnectedRef.current = true;
        lastCommittedActionIdRef.current = nextItem.actionId;
        if (typeof res.committedRevision === 'number') {
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, res.committedRevision);
        }
        setLastSyncedAt(Date.now());
        if (!sbConnectedRef.current && !sseConnectedRef.current) {
          setLastSyncSource('firestore');
          if (typeof res.latencyMs === 'number') {
            setLastSyncLatencyMs(res.latencyMs);
          }
          setFirestoreStatus('connected');
        }
      } else if (res.permissionDenied) {
        fsLiveConnectedRef.current = false;
      } else {
        const queuedAfter = fsLiveQueuedCommitRef.current as typeof nextItem | null;
        if (!queuedAfter || nextItem.seq > queuedAfter.seq) {
          fsLiveQueuedCommitRef.current = nextItem;
        }
        if (typeof navigator === 'undefined' || navigator.onLine) {
          const delay = fsLiveRetryDelayRef.current;
          fsLiveRetryDelayRef.current = Math.min(4500, Math.round(delay * 1.6));
          fsLiveRetryTimerRef.current = window.setTimeout(() => {
            fsLiveRetryTimerRef.current = null;
            if (fsLiveQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void flushFirestoreLiveQueue();
            }
          }, delay);
        }
      }
    } finally {
      fsLiveInFlightRef.current = false;
      if (
        fsLiveQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        if (succeeded) {
          void flushFirestoreLiveQueue();
        } else if (!fsLiveRetryTimerRef.current) {
          const delay = fsLiveRetryDelayRef.current;
          fsLiveRetryDelayRef.current = Math.min(4500, Math.round(delay * 1.6));
          fsLiveRetryTimerRef.current = window.setTimeout(() => {
            fsLiveRetryTimerRef.current = null;
            if (fsLiveQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void flushFirestoreLiveQueue();
            }
          }, delay);
        }
      }
    }
  }, [uid]);

  // PRIMARY FIREBASE REALTIME DATABASE MIRROR: `liveMatches/{ROOM}/{MATCH_ID}` + `liveRooms/{ROOM}/active`
  const flushRtdbQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (rtdbInFlightRef.current) {
      if (Date.now() - rtdbInFlightStartedAtRef.current < 6_000) {
        return;
      }
      rtdbInFlightRef.current = false;
    }

    const nextItem = rtdbQueuedCommitRef.current;
    if (!nextItem) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setRtdbStatus('offline');
      return;
    }

    if (rtdbRetryTimerRef.current) {
      window.clearTimeout(rtdbRetryTimerRef.current);
      rtdbRetryTimerRef.current = null;
    }

    rtdbQueuedCommitRef.current = null;
    rtdbInFlightRef.current = true;
    rtdbInFlightStartedAtRef.current = Date.now();
    if (rtdbStatusRef.current !== 'connected' && rtdbStatusRef.current !== 'syncing') {
      setRtdbStatus('syncing');
    }

    let succeeded = false;
    let stopRetry = false;
    try {
      const res = await pushRtdbMatchState({
        roomId: uid,
        state: nextItem.state,
        actionId: nextItem.actionId,
        deviceId: CLIENT_DEVICE_ID,
        seq: nextItem.seq,
        forceReset: nextItem.forceReset,
      });

      if (res.ok) {
        succeeded = true;
        rtdbRetryDelayRef.current = 350;
        rtdbConnectedRef.current = true;
        lastCommittedActionIdRef.current = nextItem.actionId;
        const ts = res.updatedAtMs || Date.now();
        if (rtdbStatusRef.current !== 'connected') {
          setRtdbStatus('connected');
        }
        if (rtdbErrorRef.current !== null) {
          setRtdbError(null);
        }
        const nowPaint = Date.now();
        if (nowPaint - lastSyncMetaPaintAtRef.current >= 2500) {
          lastSyncMetaPaintAtRef.current = nowPaint;
          setRtdbLastUpdatedAt(ts);
          setLastSyncedAt(ts);
          if (typeof res.latencyMs === 'number') {
            setLastSyncLatencyMs(res.latencyMs);
          }
        }
        if (!sbConnectedRef.current && !sseConnectedRef.current) {
          if (lastSyncSourceRef.current !== 'rtdb') setLastSyncSource('rtdb');
          if (firestoreStatusRef.current !== 'connected') {
            setFirestoreStatus('connected');
          }
        }
      } else if (res.permissionDenied) {
        stopRetry = true;
        rtdbConnectedRef.current = false;
        setRtdbStatus('permission-error');
        setRtdbError(
          res.error ||
            'Permission denied writing to Firebase RTDB. Check Realtime Database rules.'
        );
        if (!sbConnectedRef.current && !sseConnectedRef.current) {
          setFirestoreStatus('permission-error');
        }
      } else if (res.offline) {
        const queuedAfter = rtdbQueuedCommitRef.current as typeof nextItem | null;
        if (!queuedAfter || nextItem.seq > queuedAfter.seq) {
          rtdbQueuedCommitRef.current = nextItem;
        }
        rtdbConnectedRef.current = false;
        setRtdbStatus('offline');
      } else {
        const queuedAfter = rtdbQueuedCommitRef.current as typeof nextItem | null;
        if (!queuedAfter || nextItem.seq > queuedAfter.seq) {
          rtdbQueuedCommitRef.current = nextItem;
        }
        // Keep Net Err strictly tied to `.info/connected` (with 4s debounce) instead of
        // flashing a red error banner on a single slow mobile/VoWiFi write.
        const snap = getRtdbConnectionSnapshot();
        rtdbConnectedRef.current = snap.infoConnected;
        setRtdbStatus(snap.status);
        setRtdbError(snap.errorMessage);
      }
    } finally {
      rtdbInFlightRef.current = false;
      if (
        !stopRetry &&
        rtdbQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        if (succeeded) {
          void flushRtdbQueue();
        } else if (!rtdbRetryTimerRef.current) {
          const delay = rtdbRetryDelayRef.current;
          rtdbRetryDelayRef.current = Math.min(4000, Math.round(delay * 1.6));
          rtdbRetryTimerRef.current = window.setTimeout(() => {
            rtdbRetryTimerRef.current = null;
            if (rtdbQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void flushRtdbQueue();
            }
          }, delay);
        }
      }
    }
  }, [uid]);

  const enqueueLiveCommit = useCallback(
    (
      nextState: CricketSuiteState,
      actionId: string,
      forceReset = false,
      options?: { seq?: number; forceFullSnapshot?: boolean }
    ) => {
      if (!uid || !isHydratedRef.current) return;
      trackLocalActionId(actionId);

      const seq =
        options?.seq ??
        readNextLiveSeq(uid, Math.max(lastLiveSeqRef.current, getRevision(nextState)));
      lastLiveSeqRef.current = Math.max(lastLiveSeqRef.current, seq);

      const activeMatch =
        nextState.matches.find((m) => m.id === nextState.activeMatchId) ?? nextState.matches[0];
      const innIdx = activeMatch?.currentInningsIndex ?? 0;
      const activeInn = activeMatch?.innings?.[innIdx];
      const activeBatTeam = activeInn
        ? nextState.teams.find((t) => t.id === activeInn.battingTeamId)
        : undefined;
      const activeBowlTeam = activeInn
        ? nextState.teams.find((t) => t.id === activeInn.bowlingTeamId)
        : undefined;
      const strikerName = activeInn?.strikerId
        ? activeBatTeam?.players.find((p) => p.id === activeInn.strikerId)?.name || ''
        : '';
      const nonStrikerName = activeInn?.nonStrikerId
        ? activeBatTeam?.players.find((p) => p.id === activeInn.nonStrikerId)?.name || ''
        : '';
      const bowlerName = activeInn?.bowlerId
        ? activeBowlTeam?.players.find((p) => p.id === activeInn.bowlerId)?.name || ''
        : '';
      const mainCardKind = nextState.overlay?.mainCard?.kind ?? 'NONE';
      const mainCardMode =
        nextState.overlay?.mainCard && 'mode' in nextState.overlay.mainCard
          ? nextState.overlay.mainCard.mode
          : '';
      const contextSig = activeMatch
        ? [
            activeMatch.id,
            activeMatch.tournamentId,
            activeMatch.team1Id,
            activeMatch.team2Id,
            activeBatTeam?.name || '',
            activeBowlTeam?.name || '',
            activeBatTeam?.players.length ?? 0,
            activeBowlTeam?.players.length ?? 0,
            activeInn?.strikerId || '',
            strikerName,
            activeInn?.nonStrikerId || '',
            nonStrikerName,
            activeInn?.bowlerId || '',
            bowlerName,
            formatStatOffsetsSig(activeInn?.battingStatOffsets),
            formatStatOffsetsSig(activeInn?.bowlingStatOffsets),
            innIdx,
            nextState.user?.userTheme || '',
            mainCardKind,
            mainCardMode,
            nextState.overlay?.customMsgHeading || '',
            nextState.overlay?.customMsgDescription || '',
          ].join('|')
        : '';

      const canSendUltraLightDelta = Boolean(
        !forceReset &&
          !options?.forceFullSnapshot &&
          activeMatch &&
          contextSig &&
          contextSig === lastFullBroadcastContextRef.current
      );

      if (canSendUltraLightDelta) {
        const delta = buildMinimalLiveScoreDelta({
          state: nextState,
          roomId: uid,
          actionId,
          deviceId: CLIENT_DEVICE_ID,
          seq,
        });
        if (delta) {
          // INSTANT FALLBACK (0ms, ~1 KB): Express/Worker SSE Hub delta push (latest-wins queue)
          sseQueuedCommitRef.current = {
            state: nextState,
            actionId,
            seq,
            delta,
            forceFull: false,
            forceReset: false,
          };
          void flushRealtimeQueue();
        }
      } else {
        if (contextSig) {
          lastFullBroadcastContextRef.current = contextSig;
        }
        // INSTANT FALLBACK (0ms): Express/Worker Real-Time SSE Hub full snapshot
        sseQueuedCommitRef.current = {
          state: nextState,
          actionId,
          seq,
          delta: null,
          forceFull: true,
          forceReset,
        };
        void flushRealtimeQueue();
      }

      // 3. FIREBASE REALTIME DATABASE: `liveMatches/{ROOM}/{MATCH_ID}` + `liveRooms/{ROOM}/active`
      //    Dispatch IMMEDIATELY (0ms). In-flight latest-wins queue (`rtdbInFlightRef`) automatically
      //    coalesces rapid multi-taps without introducing artificial idle latency.
      rtdbQueuedCommitRef.current = { state: nextState, actionId, seq, forceReset };
      if (rtdbCoalesceTimerRef.current) {
        window.clearTimeout(rtdbCoalesceTimerRef.current);
        rtdbCoalesceTimerRef.current = null;
      }
      void flushRtdbQueue();

      // 4. CLOUD MIRROR: Firebase Firestore `/liveScoreboards/{ROOM}` (when Google Auth signed in)
      //    Dispatch immediately (0ms) so vMix / OBS Firestore listeners stay in lockstep.
      if (auth.currentUser?.emailVerified) {
        fsLiveQueuedCommitRef.current = { state: nextState, actionId, seq };
        if (fsLiveCoalesceTimerRef.current) {
          window.clearTimeout(fsLiveCoalesceTimerRef.current);
          fsLiveCoalesceTimerRef.current = null;
        }
        void flushFirestoreLiveQueue();
      }
    },
    [
      uid,
      trackLocalActionId,
      flushSupabaseQueue,
      flushFirestoreLiveQueue,
      flushRealtimeQueue,
      flushRtdbQueue,
    ]
  );

  // Track Firebase Auth state for Workspace / Tournament persistence (Score Control stays on Supabase!)
  const prevAuthUidRef = useRef<string | null>(auth.currentUser?.uid ?? null);
  useEffect(() => {
    const unsubscribe = subscribeFirebaseAuth((user) => {
      setFirebaseUser(user);
      const nextAuthUid = user?.emailVerified ? user.uid : null;
      const authChangedToSignedIn = Boolean(nextAuthUid) && nextAuthUid !== prevAuthUidRef.current;
      prevAuthUidRef.current = nextAuthUid;

      if (authChangedToSignedIn && uid) {
        clearWorkspaceSyncCache(uid);
        clearLiveFirestoreCache(uid);
        if (
          !isHydratingRef.current &&
          (!isHydratedRef.current ||
            (!pendingRecordRef.current && lastLocalMutationAtRef.current === 0))
        ) {
          void hydrateFromCloud();
        } else if (isHydratedRef.current) {
          fsLiveQueuedCommitRef.current = {
            state: stateRef.current,
            actionId: generateActionId('fs_auth'),
            seq: Math.max(1, lastLiveSeqRef.current, getRevision(stateRef.current)),
          };
          void flushFirestoreLiveQueue();
        }
      }
    });
    return unsubscribe;
  }, [uid, hydrateFromCloud, flushFirestoreLiveQueue]);

  // Push hydrated state to live overlay channel ONLY when cloud live snapshot was missing
  // or local/workspace data is newer, so opening the dashboard on a second device never
  // clobbers active live scoring from another device.
  useEffect(() => {
    if (
      loadStatus === 'ready' &&
      uid &&
      isHydratedRef.current &&
      stateRef.current.activeTournamentId &&
      shouldSeedLiveOnHydrateRef.current
    ) {
      shouldSeedLiveOnHydrateRef.current = false;
      enqueueLiveCommit(stateRef.current, generateActionId('hydrate'));
    }
  }, [loadStatus, uid, enqueueLiveCommit]);

  const connectFirebaseLive = useCallback(async () => {
    try {
      const user = await signInWithGooglePopup();
      setFirebaseUser(user);
      if (user?.emailVerified && uid) {
        clearWorkspaceSyncCache(uid);
        clearLiveFirestoreCache(uid);
        await hydrateFromCloud();
      }
      return { ok: true as const, user };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Google Sign-In was cancelled.',
      };
    }
  }, [uid, hydrateFromCloud]);

  const disconnectFirebaseLive = useCallback(async () => {
    await signOutFirebaseAuth();
    clearWorkspaceSyncCache(uid);
    clearLiveFirestoreCache(uid);
  }, [uid]);

  // Automatic real-time listener for multi-device scorer sync (Supabase Realtime primary + SSE fallback)
  useEffect(() => {
    if (!uid) return;
    let mounted = true;

    const applyIncomingLiveSnapshot = (
      snap: Parameters<typeof applyCompactLiveSnapshotToSuiteState>[1],
      source: 'supabase' | 'sse'
    ) => {
      if (!mounted || !isHydratedRef.current) return;
      // CRITICAL: Unconditionally ignore our own browser tab's echo (even across F5 refresh!)
      if (
        snap.deviceId === CLIENT_DEVICE_ID ||
        (snap.actionId &&
          (snap.actionId === lastCommittedActionIdRef.current ||
            recentLocalActionIdsRef.current.has(snap.actionId)))
      ) {
        return;
      }
      // Do not let an in-flight background snapshot clobber an active local scoring tap
      if (
        (sbInFlightRef.current ||
          Boolean(sbQueuedCommitRef.current) ||
          sseInFlightRef.current ||
          Boolean(sseQueuedCommitRef.current) ||
          Boolean(pendingRecordRef.current)) &&
        snap.revision <= getRevision(stateRef.current)
      ) {
        return;
      }
      setState((prev) => {
        const currentRev = getRevision(prev);
        const prevUpdatedAt = getUpdatedAt(prev);
        const snapUpdatedAt = Number(snap.updatedAt) || 0;

        // Reject strictly older live replays so page refresh NEVER switches back to an older
        // match or older score cached in the live stream!
        if (!snap.forceReset) {
          if (snapUpdatedAt > 0 && prevUpdatedAt > 0 && snapUpdatedAt < prevUpdatedAt - 1_500) {
            return prev;
          }
          if (snap.revision < currentRev && currentRev > 0) {
            return prev;
          }
          if (snap.revision === currentRev && snapUpdatedAt <= prevUpdatedAt) {
            return prev;
          }
        }

        // Accept live packets from a non-expired tournament on the other device when strictly
        // newer, while ignoring stale packets from already-expired tournaments.
        const snapTourId =
          snap.activeTournamentId || snap.tournamentSummary?.id || snap.matchState?.tournamentId || '';
        const matchingIncomingTour = snapTourId
          ? prev.tournaments.find((t) => t.id === snapTourId)
          : undefined;
        const incomingTourExpired = matchingIncomingTour
          ? isTournamentExpired(matchingIncomingTour)
          : snap.tournamentSummary
            ? isTournamentExpired({
                ...snap.tournamentSummary,
                status: snap.tournamentSummary.status as CricketSuiteState['tournaments'][number]['status'],
              })
            : false;
        const prevActiveTour = prev.activeTournamentId
          ? prev.tournaments.find(
              (t) => t.id === prev.activeTournamentId && !isTournamentExpired(t)
            )
          : undefined;
        const isStrictlyNewerPacket =
          Boolean(snap.forceReset) ||
          snap.revision > currentRev ||
          snapUpdatedAt > prevUpdatedAt + 500;
        if (
          prevActiveTour &&
          snapTourId &&
          snapTourId !== prevActiveTour.id &&
          (incomingTourExpired || !isStrictlyNewerPacket)
        ) {
          return prev;
        }

        // Prevent a stale live packet from regressing balls/score on the currently active match
        if (!snap.forceReset && snap.matchState?.id) {
          const prevMatch = prev.matches.find((m) => m.id === snap.matchState?.id);
          if (
            prevMatch &&
            getMatchProgressRank(snap.matchState) < getMatchProgressRank(prevMatch) &&
            snapUpdatedAt <= prevUpdatedAt + 1_500
          ) {
            return prev;
          }
        }

        const mergedRaw = applyCompactLiveSnapshotToSuiteState(prev, snap, uid);
        const merged: CricketSuiteState =
          prevActiveTour &&
          mergedRaw.activeTournamentId !== prevActiveTour.id &&
          (incomingTourExpired || !isStrictlyNewerPacket)
            ? {
                ...mergedRaw,
                activeTournamentId: prevActiveTour.id,
                tournaments: prev.tournaments,
              }
            : mergedRaw;
        stateRef.current = merged;
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(merged));
        remoteHasDataRef.current =
          remoteHasDataRef.current || hasMeaningfulUserData(merged);
        saveLocalLiveMatchScoreBackup(
          cloudUserKey,
          uid,
          merged,
          Math.max(Number(snap.seq) || 0, getRevision(merged))
        );
        try {
          channelRef.current?.postMessage(merged);
        } catch {
          // ignore
        }
        return merged;
      });
      setLastSyncedAt(snap.updatedAt || Date.now());
      setLastSyncSource(source);
    };

    const applyIncomingLiveDelta = (
      delta: MinimalLiveScoreDelta,
      source: 'supabase' | 'sse'
    ) => {
      if (!mounted || !isHydratedRef.current) return;
      if (
        delta.deviceId === CLIENT_DEVICE_ID ||
        (delta.actionId &&
          (delta.actionId === lastCommittedActionIdRef.current ||
            recentLocalActionIdsRef.current.has(delta.actionId)))
      ) {
        return;
      }
      if (
        (sbInFlightRef.current ||
          Boolean(sbQueuedCommitRef.current) ||
          sseInFlightRef.current ||
          Boolean(sseQueuedCommitRef.current) ||
          Boolean(pendingRecordRef.current)) &&
        delta.seq <= Math.max(lastLiveSeqRef.current, getRevision(stateRef.current))
      ) {
        return;
      }

      setState((prev) => {
        const prevUpdatedAt = getUpdatedAt(prev);
        const currentSeq = Math.max(lastLiveSeqRef.current, getRevision(prev));
        if (delta.seq < currentSeq && delta.updatedAt <= prevUpdatedAt + 1_500) {
          return prev;
        }
        if (delta.seq === currentSeq && delta.updatedAt <= prevUpdatedAt) {
          return prev;
        }
        const prevActiveTour = prev.activeTournamentId
          ? prev.tournaments.find(
              (t) => t.id === prev.activeTournamentId && !isTournamentExpired(t)
            )
          : undefined;
        const deltaTour = delta.activeTournamentId
          ? prev.tournaments.find((t) => t.id === delta.activeTournamentId)
          : undefined;
        const isStrictlyNewerDelta =
          delta.seq > currentSeq || delta.updatedAt > prevUpdatedAt + 500;
        if (
          prevActiveTour &&
          delta.activeTournamentId &&
          delta.activeTournamentId !== prevActiveTour.id &&
          (!deltaTour || isTournamentExpired(deltaTour) || !isStrictlyNewerDelta)
        ) {
          return prev;
        }

        const mergedRes = applyMinimalLiveScoreDeltaToSuiteState(prev, delta, uid);
        if (!mergedRes) return prev;
        const merged = mergedRes.state;
        stateRef.current = merged;
        lastLiveSeqRef.current = Math.max(lastLiveSeqRef.current, delta.seq);
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(merged));
        saveLocalLiveMatchScoreBackup(cloudUserKey, uid, merged, delta.seq);
        try {
          channelRef.current?.postMessage(merged);
        } catch {
          // ignore
        }
        return merged;
      });
      setLastSyncedAt(delta.updatedAt || Date.now());
      setLastSyncSource(source);
    };

    const unsubscribeSupabase = () => {};

    const unsubscribeStream = subscribeRealtimeScoreboardStream({
      roomId: uid,
      onStatusChange: (status) => {
        if (!mounted) return;
        sseConnectedRef.current = status === 'connected';
        if (status === 'connected') {
          setFirestoreStatus(sseInFlightRef.current ? 'syncing' : 'connected');
          if (sseQueuedCommitRef.current) {
            void flushRealtimeQueue();
          }
        } else if (!sbConnectedRef.current) {
          setFirestoreStatus(status);
        }
      },
      onSnapshot: (snap) => {
        applyIncomingLiveSnapshot(snap, 'sse');
      },
      onDelta: (delta) => {
        applyIncomingLiveDelta(delta, 'sse');
      },
    });

    const unsubscribeFirestoreLive = subscribeLiveScoreboardDoc({
      roomId: uid,
      onStatusChange: (status) => {
        if (!mounted) return;
        fsLiveConnectedRef.current = status === 'connected';
        if (status === 'connected' && !sbConnectedRef.current && !sseConnectedRef.current) {
          setFirestoreStatus(fsLiveInFlightRef.current ? 'syncing' : 'connected');
        }
      },
      onData: ({ doc: liveDoc }) => {
        if (!mounted || !isHydratedRef.current) return;
        fsLiveConnectedRef.current = true;
        if (
          liveDoc.deviceId === CLIENT_DEVICE_ID ||
          (liveDoc.lastActionId &&
            (liveDoc.lastActionId === lastCommittedActionIdRef.current ||
              recentLocalActionIdsRef.current.has(liveDoc.lastActionId)))
        ) {
          return;
        }
        if (
          (sbInFlightRef.current ||
            Boolean(sbQueuedCommitRef.current) ||
            sseInFlightRef.current ||
            Boolean(sseQueuedCommitRef.current) ||
            Boolean(pendingRecordRef.current)) &&
          (Number(liveDoc.revision) || 0) <= getRevision(stateRef.current)
        ) {
          return;
        }
        const docUpdatedAt = toSafeTimestampMs(liveDoc.updatedAt, Date.now());
        setState((prev) => {
          const prevRev = getRevision(prev);
          const prevUpdatedAt = getUpdatedAt(prev);
          const docRev = Number(liveDoc.revision) || 0;
          if (docRev < prevRev && docUpdatedAt <= prevUpdatedAt + 1_500) {
            return prev;
          }
          if (docRev === prevRev && docUpdatedAt <= prevUpdatedAt) {
            return prev;
          }
          const incomingTourId = liveDoc.tournamentSummary?.id || liveDoc.matchState?.tournamentId || '';
          const matchingIncomingTour = incomingTourId
            ? prev.tournaments.find((t) => t.id === incomingTourId)
            : undefined;
          const incomingTourExpired = matchingIncomingTour
            ? isTournamentExpired(matchingIncomingTour)
            : liveDoc.tournamentSummary
              ? isTournamentExpired({
                  ...liveDoc.tournamentSummary,
                  status: liveDoc.tournamentSummary.status as CricketSuiteState['tournaments'][number]['status'],
                })
              : false;
          const prevActiveTour = prev.activeTournamentId
            ? prev.tournaments.find(
                (t) => t.id === prev.activeTournamentId && !isTournamentExpired(t)
              )
            : undefined;
          const isStrictlyNewerDoc = docRev > prevRev || docUpdatedAt > prevUpdatedAt + 500;
          if (
            prevActiveTour &&
            incomingTourId &&
            incomingTourId !== prevActiveTour.id &&
            (incomingTourExpired || !isStrictlyNewerDoc)
          ) {
            return prev;
          }
          const mergedRaw = applyLiveDocToSuiteState(prev, liveDoc, uid);
          const merged: CricketSuiteState =
            prevActiveTour &&
            mergedRaw.activeTournamentId !== prevActiveTour.id &&
            (incomingTourExpired || !isStrictlyNewerDoc)
              ? {
                  ...mergedRaw,
                  activeTournamentId: prevActiveTour.id,
                  tournaments: prev.tournaments,
                }
              : mergedRaw;
          stateRef.current = merged;
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(merged));
          saveLocalLiveMatchScoreBackup(cloudUserKey, uid, merged, Math.max(docRev, getRevision(merged)));
          return merged;
        });
        if (localBackupTimerRef.current) {
          window.clearTimeout(localBackupTimerRef.current);
        }
        localBackupTimerRef.current = window.setTimeout(() => {
          localBackupTimerRef.current = null;
          saveLocalWorkspaceBackup(cloudUserKey, uid, stateRef.current, false);
        }, 700);
        setLastSyncedAt(docUpdatedAt || Date.now());
        setLastSyncSource('firestore');
      },
    });

    return () => {
      mounted = false;
      unsubscribeSupabase();
      unsubscribeStream();
      unsubscribeFirestoreLive();
    };
  }, [uid, cloudUserKey, flushSupabaseQueue, flushRealtimeQueue]);

  // Dedicated Firebase Realtime Database `onValue` listener for the active Match ID path
  // (`liveMatches/{ROOM}/{MATCH_ID}`) & room pointer (`liveRooms/{ROOM}/active`).
  // Automatically detaches previous match listener whenever activeMatchId or uid changes.
  const activeMatchIdForRtdb = state.activeMatchId || state.matches[0]?.id || '';
  useEffect(() => {
    if (!uid) return;
    let mounted = true;

    const applyIncomingRtdbPayload = (payload: RtdbLiveMatchPayload) => {
      if (!mounted || !isHydratedRef.current) return;
      rtdbConnectedRef.current = true;
      if (
        payload.deviceId === CLIENT_DEVICE_ID ||
        (payload.lastActionId &&
          (payload.lastActionId === lastCommittedActionIdRef.current ||
            recentLocalActionIdsRef.current.has(payload.lastActionId)))
      ) {
        return;
      }
      if (
        (rtdbInFlightRef.current ||
          Boolean(rtdbQueuedCommitRef.current) ||
          sbInFlightRef.current ||
          Boolean(sbQueuedCommitRef.current) ||
          sseInFlightRef.current ||
          Boolean(sseQueuedCommitRef.current) ||
          Boolean(pendingRecordRef.current)) &&
        (Number(payload.seq) || Number(payload.revision) || 0) <=
          Math.max(lastLiveSeqRef.current, getRevision(stateRef.current))
      ) {
        return;
      }

      const payloadUpdatedAt = Number(payload.updatedAtMs) || Date.now();
      let applied = false;
      setState((prev) => {
        const prevRev = getRevision(prev);
        const prevSeq = Math.max(lastLiveSeqRef.current, prevRev);
        const prevUpdatedAt = getUpdatedAt(prev);
        const incomingSeq = Math.max(Number(payload.seq) || 0, Number(payload.revision) || 0);
        const incomingRev = Number(payload.revision) || 0;

        if (!payload.forceReset) {
          if (payloadUpdatedAt > 0 && prevUpdatedAt > 0 && payloadUpdatedAt < prevUpdatedAt - 1_500) {
            return prev;
          }
          if (incomingSeq < prevSeq && payloadUpdatedAt <= prevUpdatedAt + 1_500) {
            return prev;
          }
          if (incomingRev === prevRev && incomingSeq === prevSeq && payloadUpdatedAt <= prevUpdatedAt) {
            return prev;
          }
        }

        const incomingTourId = payload.activeTournamentId || payload.tournamentSummary?.id || payload.matchState?.tournamentId || '';
        const matchingIncomingTour = incomingTourId
          ? prev.tournaments.find((t) => t.id === incomingTourId)
          : undefined;
        const incomingTourExpired = matchingIncomingTour
          ? isTournamentExpired(matchingIncomingTour)
          : payload.tournamentSummary
            ? isTournamentExpired({
                ...payload.tournamentSummary,
                status: payload.tournamentSummary.status as CricketSuiteState['tournaments'][number]['status'],
              })
            : false;
        const prevActiveTour = prev.activeTournamentId
          ? prev.tournaments.find(
              (t) => t.id === prev.activeTournamentId && !isTournamentExpired(t)
            )
          : undefined;
        const isStrictlyNewerPacket =
          Boolean(payload.forceReset) ||
          incomingSeq > prevSeq ||
          incomingRev > prevRev ||
          payloadUpdatedAt > prevUpdatedAt + 500;
        if (
          prevActiveTour &&
          incomingTourId &&
          incomingTourId !== prevActiveTour.id &&
          (incomingTourExpired || !isStrictlyNewerPacket)
        ) {
          return prev;
        }

        if (!payload.forceReset && payload.matchState?.id) {
          const prevMatch = prev.matches.find((m) => m.id === payload.matchState?.id);
          if (
            prevMatch &&
            getMatchProgressRank(payload.matchState) < getMatchProgressRank(prevMatch) &&
            payloadUpdatedAt <= prevUpdatedAt + 1_500
          ) {
            return prev;
          }
        }

        const mergedRaw = applyRtdbPayloadToSuiteState(prev, payload, uid);
        const merged: CricketSuiteState =
          prevActiveTour &&
          mergedRaw.activeTournamentId !== prevActiveTour.id &&
          (incomingTourExpired || !isStrictlyNewerPacket)
            ? {
                ...mergedRaw,
                activeTournamentId: prevActiveTour.id,
                tournaments: prev.tournaments,
              }
            : mergedRaw;
        applied = true;
        stateRef.current = merged;
        lastLiveSeqRef.current = Math.max(lastLiveSeqRef.current, incomingSeq);
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(merged));
        remoteHasDataRef.current = remoteHasDataRef.current || hasMeaningfulUserData(merged);
        saveLocalLiveMatchScoreBackup(cloudUserKey, uid, merged, Math.max(incomingSeq, getRevision(merged)));
        try {
          channelRef.current?.postMessage(merged);
        } catch {
          // ignore
        }
        return merged;
      });

      if (applied) {
        setRtdbLastUpdatedAt(payloadUpdatedAt);
        setLastSyncedAt(payloadUpdatedAt);
        if (!sbConnectedRef.current && !sseConnectedRef.current) {
          setLastSyncSource('rtdb');
        }
      }
    };

    const unsubscribeRtdb = subscribeRtdbMatchAndRoom({
      roomId: uid,
      trackedMatchId: activeMatchIdForRtdb || undefined,
      ignoreDeviceId: CLIENT_DEVICE_ID,
      onConnectionChange: (connSnap) => {
        if (!mounted) return;
        rtdbConnectedRef.current = connSnap.infoConnected;
        const suppressSyncingFlicker =
          connSnap.status === 'syncing' && rtdbStatusRef.current === 'connected';
        if (!suppressSyncingFlicker && connSnap.status !== rtdbStatusRef.current) {
          setRtdbStatus(connSnap.status);
        }
        if (connSnap.errorMessage !== rtdbErrorRef.current) {
          setRtdbError(connSnap.errorMessage);
        }
        const nowPaint = Date.now();
        if (nowPaint - lastSyncMetaPaintAtRef.current >= 2500) {
          if (connSnap.lastUpdatedAt) {
            setRtdbLastUpdatedAt((prev) => Math.max(prev ?? 0, connSnap.lastUpdatedAt ?? 0));
          }
          if (typeof connSnap.lastLatencyMs === 'number') {
            setLastSyncLatencyMs((prev) => prev ?? connSnap.lastLatencyMs);
          }
        }
        if (connSnap.status === 'permission-error') {
          if (firestoreStatusRef.current !== 'permission-error') {
            setFirestoreStatus('permission-error');
          }
        } else if (
          connSnap.status === 'connected' &&
          !sbConnectedRef.current &&
          !sseConnectedRef.current &&
          firestoreStatusRef.current !== 'connected'
        ) {
          setFirestoreStatus('connected');
        }
      },
      onData: ({ payload }) => {
        applyIncomingRtdbPayload(payload);
      },
    });

    return () => {
      mounted = false;
      unsubscribeRtdb();
    };
  }, [uid, cloudUserKey, activeMatchIdForRtdb]);

  // Same-browser instant cross-tab sync (Dashboard <-> /overlay?id=<access_id>)
  useEffect(() => {
    if (!uid || typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`${CHANNEL_PREFIX}${uid.toUpperCase()}`);
    channelRef.current = ch;

    ch.onmessage = (evt) => {
      if (!isHydratedRef.current) return;
      const raw = evt.data as Record<string, unknown> | undefined;
      if (raw && raw.__kind === 'active_match_patch' && raw.match && typeof raw.match === 'object') {
        const patchRev = Number(raw.revision) || 0;
        const patchUpdatedAt = Number(raw.updatedAt) || Date.now();
        const patchDevice = typeof raw.lastModifiedByDevice === 'string' ? raw.lastModifiedByDevice : '';
        if (patchDevice === CLIENT_DEVICE_ID) return;
        const patchMatch = raw.match as CricketSuiteState['matches'][number];
        setState((prev) => {
          if (patchRev <= getRevision(prev) && patchUpdatedAt <= getUpdatedAt(prev)) return prev;
          const nextMatches = prev.matches.some((m) => m.id === patchMatch.id)
            ? prev.matches.map((m) => (m.id === patchMatch.id ? patchMatch : m))
            : prev.matches;
          const nextMerged: CricketSuiteState = {
            ...prev,
            revision: Math.max(getRevision(prev), patchRev),
            updatedAt: Math.max(getUpdatedAt(prev), patchUpdatedAt),
            lastModifiedByDevice: patchDevice || prev.lastModifiedByDevice,
            matches: nextMatches,
            overlay:
              raw.overlay && typeof raw.overlay === 'object'
                ? (raw.overlay as CricketSuiteState['overlay'])
                : prev.overlay,
          };
          stateRef.current = nextMerged;
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(nextMerged));
          return nextMerged;
        });
        return;
      }
      const incoming = normalizeLoadedState(
        raw as Partial<CricketSuiteState> | undefined,
        uid,
        userLabelRef.current
      );
      if (!incoming) return;
      setState((prev) => {
        if (!shouldAcceptRemoteUpdate(incoming, prev)) return prev;
        const themeSafe = preserveNewerTheme(incoming, prev, uid);
        stateRef.current = themeSafe;
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(themeSafe));
        remoteHasDataRef.current =
          remoteHasDataRef.current || hasMeaningfulUserData(themeSafe);
        return themeSafe;
      });
    };

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [uid, shouldAcceptRemoteUpdate]);

  // Multi-device real-time cloud workspace sync (PC <-> Mobile, www <-> non-www):
  // 1. Direct Supabase Realtime Broadcast + Postgres Changes (`ws:<normalized_lowercase_user_key>`)
  // 2. Shared Server Workspace SSE stream (`/api/workspace-sync/<normalized_lowercase_user_key>/stream`)
  // 3. Firebase Firestore revision listener (`/cricketWorkspaces/:ROOM`) when signed into Google
  // 4. Instant cloud pull on reconnect, tab visibility, and window focus
  useEffect(() => {
    if (!uid || !cloudUserKey) return;
    let mounted = true;

    const applyIncomingRemote = (
      rawPayload: Partial<CricketSuiteState> | null | undefined,
      fromCloudAuthoritative = false,
      explicitDeletion = false
    ) => {
      if (!mounted || !isHydratedRef.current) return;
      const incoming = normalizeLoadedState(
        rawPayload,
        uid,
        userLabelRef.current
      );
      if (!incoming) return;

      const activePending = pendingRecordRef.current;

      let applied = false;
      setState((prev) => {
        if (activePending) {
          if (incoming.lastModifiedByDevice === CLIENT_DEVICE_ID) {
            return prev;
          }
          if (
            !explicitDeletion &&
            getRevision(incoming) <= getRevision(prev) &&
            !hasWorkspaceEntityDifference(incoming, prev)
          ) {
            return prev;
          }
          applied = true;
          const merged = explicitDeletion
            ? compactStateForPersistence({ ...incoming, uid })
            : mergeStatesNonDestructively(incoming, prev, uid);
          const mergedRecord: PendingSyncRecord = {
            state: merged,
            baseRevision: Math.max(getRevision(incoming), getRevision(prev)),
            explicitDeletion,
            queuedAt: Date.now(),
          };
          pendingRecordRef.current = mergedRecord;
          void flushPendingToCloud(mergedRecord);
          return merged;
        }

        if (!shouldAcceptRemoteUpdate(incoming, prev, fromCloudAuthoritative, explicitDeletion)) {
          return prev;
        }
        applied = true;
        const deletedTournamentIds = loadDeletedTournamentIds(cloudUserKey, uid);
        const deletedMatchIds = loadDeletedMatchIds(cloudUserKey, uid);
        const deletedTeamIds = loadDeletedTeamIds(cloudUserKey, uid);
        const tourMerge = mergeTournamentsNonDestructively(
          incoming.tournaments,
          prev.tournaments,
          deletedTournamentIds
        );
        const reconciledRemoteTours = tourMerge.addedFromSecondary
          ? reconcileActiveTournamentList(
              tourMerge.tournaments,
              incoming.activeTournamentId || prev.activeTournamentId
            )
          : null;
        const safeMatches = explicitDeletion
          ? incoming.matches.filter((m) => m?.id && !deletedMatchIds.has(m.id))
          : mergeMatchesNonDestructively(incoming.matches, prev.matches, deletedMatchIds).matches;
        const safeTeams = explicitDeletion
          ? incoming.teams.filter((t) => t?.id && !deletedTeamIds.has(t.id))
          : mergeTeamsNonDestructively(incoming.teams, prev.teams, deletedTeamIds).teams;
        const incomingWithSafeData =
          !reconciledRemoteTours &&
          safeMatches === incoming.matches &&
          safeTeams === incoming.teams
            ? incoming
            : {
                ...incoming,
                ...(reconciledRemoteTours
                  ? {
                      tournaments: reconciledRemoteTours.tournaments,
                      activeTournamentId: reconciledRemoteTours.activeTournamentId,
                    }
                  : {}),
                matches: safeMatches,
                teams: safeTeams,
              };
        const withLocalMedia = preserveNewerTheme(
          restoreMissingMedia(incomingWithSafeData, prev),
          prev,
          uid
        );
        stateRef.current = withLocalMedia;
        remoteRevisionRef.current = Math.max(
          remoteRevisionRef.current,
          getRevision(withLocalMedia)
        );
        remoteHasDataRef.current = hasMeaningfulUserData(withLocalMedia);
        try {
          channelRef.current?.postMessage(withLocalMedia);
        } catch {
          // ignore
        }
        return withLocalMedia;
      });
      if (applied) {
        if (explicitDeletion) {
          if (localBackupTimerRef.current) {
            window.clearTimeout(localBackupTimerRef.current);
            localBackupTimerRef.current = null;
          }
          saveLocalWorkspaceBackup(cloudUserKey, uid, stateRef.current, true);
        } else {
          if (localBackupTimerRef.current) {
            window.clearTimeout(localBackupTimerRef.current);
          }
          localBackupTimerRef.current = window.setTimeout(() => {
            localBackupTimerRef.current = null;
            saveLocalWorkspaceBackup(cloudUserKey, uid, stateRef.current, false);
          }, 700);
        }
      }
      if (applied && !activePending) {
        setSyncStatus('synced');
        setLastCloudSavedAt(Date.now());
        setLastSyncedAt(Date.now());
        setIsOffline(false);
      }
    };

    const pullLatestFromCloud = async (force = false) => {
      if (!mounted || !isHydratedRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const nowMs = Date.now();
      if (!force && nowMs - lastCloudPullAtRef.current < 2_500) {
        return;
      }

      if (
        pendingRecordRef.current ||
        sseInFlightRef.current ||
        Boolean(sseQueuedCommitRef.current)
      ) {
        if (pendingRecordRef.current) {
          await flushPendingToCloud();
        }
        return;
      }
      if (nowMs - lastLocalMutationAtRef.current < 1500) {
        return;
      }

      lastCloudPullAtRef.current = nowMs;
      const fetchStartedAt = nowMs;
      const lookupFallbacks = [
        uid,
        ...(extraCloudFallbackKey ? extraCloudFallbackKey.split('|').filter(Boolean) : []),
      ];
      const [sbRes, serverRes, fsRes] = await Promise.all([
        loadWorkspaceFromRtdb(cloudUserKey, uid, userLabelRef.current),
        fetchServerWorkspace(cloudUserKey),
        auth.currentUser?.emailVerified
          ? loadWorkspaceFromFirestore(uid, userLabelRef.current)
          : Promise.resolve(null),
      ]);
      if (!mounted) return;

      if (
        lastLocalMutationAtRef.current >= fetchStartedAt ||
        pendingRecordRef.current ||
        sseInFlightRef.current ||
        Boolean(sseQueuedCommitRef.current)
      ) {
        return;
      }

      const normalizedCandidates = [
        sbRes.ok && sbRes.state
          ? normalizeLoadedState(sbRes.state, uid, userLabelRef.current)
          : null,
        serverRes.ok && serverRes.state
          ? normalizeLoadedState(serverRes.state, uid, userLabelRef.current)
          : null,
        fsRes?.ok && fsRes.state
          ? normalizeLoadedState(fsRes.state, uid, userLabelRef.current)
          : null,
      ].filter((s): s is CricketSuiteState => Boolean(s));
      if (normalizedCandidates.length === 0) return;

      normalizedCandidates.sort(compareCloudStatesDesc);
      const deletedTournamentIds = loadDeletedTournamentIds(cloudUserKey, uid);
      const deletedTeamIds = loadDeletedTeamIds(cloudUserKey, uid);
      const deletedMatchIds = loadDeletedMatchIds(cloudUserKey, uid);
      let best = normalizedCandidates[0];
      let mergedTournaments = best.tournaments.filter(
        (t) => t?.id && !deletedTournamentIds.has(t.id)
      );
      let mergedTeams = best.teams.filter((t) => t?.id && !deletedTeamIds.has(t.id));
      let mergedMatches = best.matches.filter((m) => m?.id && !deletedMatchIds.has(m.id));
      for (let i = 1; i < normalizedCandidates.length; i += 1) {
        mergedTournaments = mergeTournamentsNonDestructively(
          mergedTournaments,
          normalizedCandidates[i].tournaments,
          deletedTournamentIds
        ).tournaments;
        mergedTeams = mergeTeamsNonDestructively(
          mergedTeams,
          normalizedCandidates[i].teams,
          deletedTeamIds
        ).teams;
        mergedMatches = mergeMatchesNonDestructively(
          mergedMatches,
          normalizedCandidates[i].matches,
          deletedMatchIds
        ).matches;
      }
      const reconciledPulledTours = reconcileActiveTournamentList(
        mergedTournaments,
        best.activeTournamentId
      );
      best = {
        ...best,
        tournaments: reconciledPulledTours.tournaments,
        activeTournamentId: reconciledPulledTours.activeTournamentId,
        teams: mergedTeams,
        matches: mergedMatches,
      };
      applyIncomingRemote(best, true, false);
    };

    // 1. PRIMARY REAL-TIME: Firebase Realtime Database Workspace Sync (`users/{cloudUserKey}`)
    const unsubscribeSupabaseWorkspace = subscribeWorkspaceFromRtdb({
      userKey: cloudUserKey,
      roomId: uid,
      deviceId: CLIENT_DEVICE_ID,
      userLabel: userLabelRef.current,
      onUpdate: (evt) => {
        if (!mounted || !isHydratedRef.current) return;
        if (evt.deviceId && evt.deviceId === CLIENT_DEVICE_ID) return;
        applyIncomingRemote(
          {
            ...evt.workspace,
            revision: evt.revision,
            updatedAt: evt.updatedAt,
            lastModifiedByDevice: evt.deviceId || evt.workspace.lastModifiedByDevice,
          },
          true,
          false
        );
      },
    });

    // 2. Real-time Server Workspace SSE stream (delivers PC <-> Mobile changes instantly!)
    const unsubscribeServerWorkspace = subscribeServerWorkspaceStream({
      roomId: cloudUserKey,
      onWorkspace: (evt) => {
        if (!mounted || !isHydratedRef.current) return;
        if (evt.deviceId && evt.deviceId === CLIENT_DEVICE_ID) return;
        applyIncomingRemote(
          {
            ...evt.workspace,
            revision: evt.revision,
            updatedAt: evt.updatedAt,
            lastModifiedByDevice: evt.deviceId || evt.workspace.lastModifiedByDevice,
          },
          true,
          Boolean(evt.explicitDeletion)
        );
      },
    });

    // 3. Firebase `/cricketWorkspaces/{ROOM}` revision + tournaments subcollection real-time listeners
    const unsubscribeWorkspace = firebaseUserEmailVerified
      ? subscribeWorkspaceRevision({
          roomId: uid,
          onRemoteChange: ({ revision, deviceId, updatedAtMs }) => {
            if (!mounted || !isHydratedRef.current) return;
            if (deviceId === CLIENT_DEVICE_ID) return;
            if (
              revision > remoteRevisionRef.current ||
              revision > getRevision(stateRef.current) ||
              updatedAtMs > getUpdatedAt(stateRef.current) + 500
            ) {
              void pullLatestFromCloud();
            }
          },
        })
      : () => {};

    const unsubscribeFirestoreTournaments = firebaseUserEmailVerified
      ? subscribeWorkspaceTournaments({
          roomId: uid,
          onTournaments: (remoteTournaments) => {
            if (!mounted || !isHydratedRef.current || remoteTournaments.length === 0) return;
            const deletedIds = loadDeletedTournamentIds(cloudUserKey, uid);
            let tournamentsUpdated = false;
            setState((prev) => {
              const tourMap = new Map(prev.tournaments.map((t) => [t.id, t]));
              let changed = false;
              for (const rt of remoteTournaments) {
                if (!rt?.id || deletedIds.has(rt.id)) continue;
                const existing = tourMap.get(rt.id);
                if (
                  !existing ||
                  existing.name !== rt.name ||
                  existing.status !== rt.status ||
                  Boolean(existing.isActive) !== Boolean(rt.isActive) ||
                  existing.oversPerInnings !== rt.oversPerInnings ||
                  existing.startDate !== rt.startDate ||
                  existing.endDate !== rt.endDate
                ) {
                  tourMap.set(rt.id, existing ? { ...existing, ...rt } : rt);
                  changed = true;
                }
              }
              if (!changed) return prev;
              tournamentsUpdated = true;
              const reconciled = reconcileActiveTournamentList(
                Array.from(tourMap.values()),
                prev.activeTournamentId
              );
              const next: CricketSuiteState = {
                ...prev,
                tournaments: reconciled.tournaments,
                activeTournamentId: reconciled.activeTournamentId,
              };
              stateRef.current = next;
              return next;
            });
            if (tournamentsUpdated) {
              if (localBackupTimerRef.current) {
                window.clearTimeout(localBackupTimerRef.current);
              }
              localBackupTimerRef.current = window.setTimeout(() => {
                localBackupTimerRef.current = null;
                saveLocalWorkspaceBackup(cloudUserKey, uid, stateRef.current, false);
              }, 700);
            }
          },
        })
      : () => {};

    const onOnline = () => {
      setIsOffline(false);
      wasOfflineRef.current = true;
      sseRetryDelayRef.current = 450;
      sbRetryDelayRef.current = 800;
      fsLiveRetryDelayRef.current = 900;
      rtdbRetryDelayRef.current = 700;
      wsRetryDelayRef.current = 2000;
      setFirestoreStatus('reconnecting');
      setRtdbStatus('reconnecting');
      if (sbQueuedCommitRef.current) {
        void flushSupabaseQueue();
      }
      if (rtdbQueuedCommitRef.current) {
        void flushRtdbQueue();
      }
      if (fsLiveQueuedCommitRef.current) {
        void flushFirestoreLiveQueue();
      }
      if (sseQueuedCommitRef.current) {
        void flushRealtimeQueue();
      } else if (!sbQueuedCommitRef.current && isHydratedRef.current) {
        enqueueLiveCommit(stateRef.current, generateActionId('reconnect'), false, {
          forceFullSnapshot: true,
        });
      }
      if (!isHydratedRef.current) {
        void hydrateFromCloud();
      } else if (pendingRecordRef.current) {
        void flushPendingToCloud();
      } else {
        void pullLatestFromCloud();
      }
    };

    const onOffline = () => {
      setIsOffline(true);
      wasOfflineRef.current = true;
      setSyncStatus('offline');
      sseConnectedRef.current = false;
      sbConnectedRef.current = false;
      rtdbConnectedRef.current = false;
      setFirestoreStatus('offline');
      setRtdbStatus('offline');
    };

    const fireUnloadKeepaliveFlush = () => {
      if (!isHydratedRef.current) return;
      if (localBackupTimerRef.current) {
        window.clearTimeout(localBackupTimerRef.current);
        localBackupTimerRef.current = null;
      }
      // Guarantee latest workspace + active match live score are in localStorage BEFORE refresh
      if (hasMeaningfulUserData(stateRef.current)) {
        saveLocalLiveMatchScoreBackup(
          cloudUserKey,
          uid,
          stateRef.current,
          Math.max(1, lastLiveSeqRef.current, getRevision(stateRef.current)),
          true
        );
        saveLocalWorkspaceBackup(cloudUserKey, uid, stateRef.current, false);
      } else {
        flushPendingLocalLiveBackups();
      }

      const pending = pendingRecordRef.current;
      const recentEdit = Date.now() - lastLocalMutationAtRef.current < 15_000;
      const latestState = pending?.state ?? (recentEdit ? stateRef.current : null);
      if (!latestState) return;

      const unloadActionId = generateActionId('unload');
      const unloadSeq = Math.max(1, lastLiveSeqRef.current, getRevision(latestState));
      if (cloudUserKey && hasMeaningfulUserData(latestState)) {
        markPendingSync(
          cloudUserKey,
          uid,
          Math.max(1, getRevision(latestState)),
          getSafeUpdatedAt(latestState) || Date.now(),
          true
        );
        const activeMatchId = latestState.activeMatchId || latestState.matches[0]?.id || '';
        const activeMatchObj = latestState.matches.find((m) => m.id === activeMatchId);
        const beaconTeamIds = new Set<string>(Array.from(dirtyTeamIdsRef.current));
        if (activeMatchObj?.team1Id) beaconTeamIds.add(activeMatchObj.team1Id);
        if (activeMatchObj?.team2Id) beaconTeamIds.add(activeMatchObj.team2Id);
        const beaconMatchIds = new Set<string>(Array.from(dirtyMatchIdsRef.current));
        if (activeMatchId) beaconMatchIds.add(activeMatchId);
        // Tiny (~2–8 KB) keepalive:true PATCH guaranteed to survive immediate browser refresh!
        beaconSaveTargetedChangesToRtdb({
          userKey: cloudUserKey,
          state: latestState,
          deviceId: CLIENT_DEVICE_ID,
          changedTeamIds: Array.from(beaconTeamIds),
          changedMatchIds: Array.from(beaconMatchIds),
        });
        beaconSaveWorkspaceToRtdb({
          userKey: cloudUserKey,
          state: latestState,
          deviceId: CLIENT_DEVICE_ID,
          allowDeletes: Boolean(pending?.explicitDeletion || pending?.allowDestructiveReset),
          allowTournamentDeletes: Boolean(
            pending?.allowTournamentDeletes || pending?.allowDestructiveReset
          ),
        });
      }
      if (uid && latestState.activeTournamentId) {
        const tinyDelta = buildMinimalLiveScoreDelta({
          state: latestState,
          roomId: uid,
          actionId: unloadActionId,
          deviceId: CLIENT_DEVICE_ID,
          seq: unloadSeq,
        });
        if (tinyDelta) {
          beaconPushRealtimeScoreDelta({ roomId: uid, delta: tinyDelta });
        } else {
          beaconPushRealtimeScoreboardUpdate({
            roomId: uid,
            state: latestState,
            actionId: unloadActionId,
            deviceId: CLIENT_DEVICE_ID,
          });
        }
      }
      if (cloudUserKey) {
        beaconPushServerWorkspace({
          roomId: cloudUserKey,
          state: latestState,
          deviceId: CLIENT_DEVICE_ID,
          actionId: unloadActionId,
          allowDestructiveReset: Boolean(pending?.allowDestructiveReset),
          explicitDeletion: Boolean(pending?.explicitDeletion),
        });
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        fireUnloadKeepaliveFlush();
        if (pushTimerRef.current) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
          void flushPendingToCloud();
        }
        if (sbTableTimerRef.current) {
          window.clearTimeout(sbTableTimerRef.current);
          sbTableTimerRef.current = null;
        }
        if (sbQueuedCommitRef.current) {
          void flushSupabaseQueue();
        }
        if (rtdbCoalesceTimerRef.current) {
          window.clearTimeout(rtdbCoalesceTimerRef.current);
          rtdbCoalesceTimerRef.current = null;
        }
        if (rtdbQueuedCommitRef.current) {
          void flushRtdbQueue();
        }
        if (fsLiveCoalesceTimerRef.current) {
          window.clearTimeout(fsLiveCoalesceTimerRef.current);
          fsLiveCoalesceTimerRef.current = null;
        }
        if (fsLiveQueuedCommitRef.current) {
          void flushFirestoreLiveQueue();
        }
        if (sseQueuedCommitRef.current) {
          void flushRealtimeQueue();
        }
      } else if (document.visibilityState === 'visible') {
        if (rtdbQueuedCommitRef.current) {
          void flushRtdbQueue();
        }
        if (sseQueuedCommitRef.current) {
          void flushRealtimeQueue();
        }
        // Always pull latest cloud tournaments/matches when returning to app on Mobile or PC
        void pullLatestFromCloud();
      }
    };

    const onWindowFocus = () => {
      void pullLatestFromCloud();
    };

    const onPageHide = () => {
      fireUnloadKeepaliveFlush();
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (sbTableTimerRef.current) {
        window.clearTimeout(sbTableTimerRef.current);
        sbTableTimerRef.current = null;
        void flushSupabaseQueue();
      }
      if (rtdbCoalesceTimerRef.current) {
        window.clearTimeout(rtdbCoalesceTimerRef.current);
        rtdbCoalesceTimerRef.current = null;
        void flushRtdbQueue();
      }
      if (pendingRecordRef.current) {
        void flushPendingToCloud();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);

    const fallbackPollId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (rtdbConnectedRef.current) return;
      if (Date.now() - lastLocalMutationAtRef.current < 30_000) return;
      if (!sbConnectedRef.current && !sseConnectedRef.current) {
        void pullLatestFromCloud();
      }
    }, 20_000);

    return () => {
      mounted = false;
      window.clearInterval(fallbackPollId);
      if (localBackupTimerRef.current) {
        window.clearTimeout(localBackupTimerRef.current);
        localBackupTimerRef.current = null;
      }
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (targetedRtdbTimerRef.current) {
        window.clearTimeout(targetedRtdbTimerRef.current);
        targetedRtdbTimerRef.current = null;
      }
      if (hydrateRetryTimerRef.current !== null) {
        globalThis.clearTimeout(hydrateRetryTimerRef.current);
        hydrateRetryTimerRef.current = null;
      }
      if (postCommitSyncTimerRef.current !== null) {
        window.clearTimeout(postCommitSyncTimerRef.current);
        postCommitSyncTimerRef.current = null;
      }
      unsubscribeSupabaseWorkspace();
      unsubscribeServerWorkspace();
      unsubscribeWorkspace();
      unsubscribeFirestoreTournaments();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    uid,
    cloudUserKey,
    extraCloudFallbackKey,
    firebaseUserUid,
    firebaseUserEmailVerified,
    shouldAcceptRemoteUpdate,
    flushPendingToCloud,
    hydrateFromCloud,
    flushRealtimeQueue,
    flushSupabaseQueue,
    flushFirestoreLiveQueue,
    flushRtdbQueue,
    enqueueLiveCommit,
  ]);

  // Optimistic UI update: paints React state IMMEDIATELY (<1ms) on the very next frame,
  // then coalesces all backup, BroadcastChannel, and Firebase writes asynchronously in the background.
  const updateState = useCallback(
    (
      updater: (prev: CricketSuiteState) => CricketSuiteState,
      options?: { actionId?: string }
    ) => {
      if (!uid || !cloudUserKey || !isHydratedRef.current) return;

      const prev = stateRef.current;
      const nextRaw = updater(prev);
      if (nextRaw === prev) return;

      const nowMs = Date.now();
      const themeChanged =
        nextRaw.user.userTheme !== prev.user.userTheme ||
        Boolean(nextRaw.user.customThemeColors?.enabled) !==
          Boolean(prev.user.customThemeColors?.enabled);
      const nextThemeUpdatedAt = themeChanged
        ? nowMs
        : Math.max(
            0,
            Number(nextRaw.user.userThemeUpdatedAt) ||
              Number(prev.user.userThemeUpdatedAt) ||
              Number(prev.overlay.themeUpdatedAt) ||
              0
          );

      const baseRev = Math.max(remoteRevisionRef.current, getRevision(prev));
      const actionId = options?.actionId || generateActionId('upd');
      const nextRevision = baseRev + 1;
      const next: CricketSuiteState = {
        ...nextRaw,
        version: 2,
        uid,
        revision: nextRevision,
        updatedAt: nowMs,
        lastModifiedByDevice: CLIENT_DEVICE_ID,
        user:
          nextRaw.user.userThemeUpdatedAt === nextThemeUpdatedAt
            ? nextRaw.user
            : {
                ...nextRaw.user,
                userThemeUpdatedAt: nextThemeUpdatedAt || undefined,
              },
        overlay:
          nextRaw.overlay.themeUpdatedAt === nextThemeUpdatedAt
            ? nextRaw.overlay
            : {
                ...nextRaw.overlay,
                themeUpdatedAt: nextThemeUpdatedAt || undefined,
              },
      };

      const nextSeq = readNextLiveSeq(
        uid,
        Math.max(lastLiveSeqRef.current, nextRevision - 1)
      );
      lastLiveSeqRef.current = nextSeq;

      // 1. UPDATE UI STATE FIRST (0ms perceived latency — ZERO blocking I/O, cloning, or JSON.stringify!)
      lastLocalMutationAtRef.current = nowMs;
      stateRef.current = next;
      setState(next);

      // Capture the baseline `prev` from the start of a rapid tap burst so diffs stay exact
      if (!postCommitBaselineRef.current) {
        postCommitBaselineRef.current = prev;
      }

      const prevMatch =
        prev.matches.find((m) => m.id === prev.activeMatchId) ?? prev.matches[0];
      const nextMatch =
        next.matches.find((m) => m.id === next.activeMatchId) ?? next.matches[0];
      const prevBallsCount = prevMatch
        ? (Array.isArray(prevMatch.innings?.[0]?.balls) ? prevMatch.innings[0].balls.length : 0) +
          (Array.isArray(prevMatch.innings?.[1]?.balls) ? prevMatch.innings[1].balls.length : 0)
        : 0;
      const nextBallsCount = nextMatch
        ? (Array.isArray(nextMatch.innings?.[0]?.balls) ? nextMatch.innings[0].balls.length : 0) +
          (Array.isArray(nextMatch.innings?.[1]?.balls) ? nextMatch.innings[1].balls.length : 0)
        : 0;
      const isUndoOrBallDecrease = nextBallsCount < prevBallsCount;
      const structuralHint =
        themeChanged ||
        next.tournaments.length !== prev.tournaments.length ||
        next.teams.length !== prev.teams.length ||
        next.matches.length !== prev.matches.length ||
        next.activeMatchId !== prev.activeMatchId ||
        next.activeTournamentId !== prev.activeTournamentId;

      postCommitMetaRef.current = {
        actionId,
        baseRev: postCommitMetaRef.current?.baseRev ?? baseRev,
        seq: nextSeq,
        isUndoOrBallDecrease:
          Boolean(postCommitMetaRef.current?.isUndoOrBallDecrease) || isUndoOrBallDecrease,
        forceImmediate: Boolean(postCommitMetaRef.current?.forceImmediate) || structuralHint,
      };

      // 2. Coalesce all heavy work (localStorage backup, BroadcastChannel, Firebase sync) off the click path.
      //    Rapid multi-taps within 28ms automatically merge into ONE background write + broadcast.
      if (postCommitSyncTimerRef.current !== null) {
        window.clearTimeout(postCommitSyncTimerRef.current);
      }
      const flushDelay = structuralHint ? 16 : 28;
      postCommitSyncTimerRef.current = window.setTimeout(() => {
        postCommitSyncTimerRef.current = null;
        const base = postCommitBaselineRef.current;
        const meta = postCommitMetaRef.current;
        postCommitBaselineRef.current = null;
        postCommitMetaRef.current = null;
        const latest = stateRef.current;
        if (!base || !meta) return;

        const latestThemeChanged =
          latest.user.userTheme !== base.user.userTheme ||
          Boolean(latest.user.customThemeColors?.enabled) !==
            Boolean(base.user.customThemeColors?.enabled);
        if (latestThemeChanged && (latest.user.userThemeUpdatedAt || 0) > 0) {
          saveLockedTheme(uid, latest.user.userTheme, latest.user.userThemeUpdatedAt || Date.now());
        }

        const matchCompletionChanged = latest.matches.some((nm) => {
          const pm = base.matches.find((m) => m.id === nm.id);
          if (!pm) return true;
          return (
            nm.status !== pm.status ||
            Boolean(nm.matchCompletedConfirmed) !== Boolean(pm.matchCompletedConfirmed) ||
            Boolean(nm.innings[0]?.completed) !== Boolean(pm.innings[0]?.completed) ||
            Boolean(nm.innings[1]?.completed) !== Boolean(pm.innings[1]?.completed)
          );
        });

        const tournamentsChanged =
          latest.tournaments.length !== base.tournaments.length ||
          latest.activeTournamentId !== base.activeTournamentId ||
          buildTournamentsSignature(latest) !== buildTournamentsSignature(base);

        const explicitTournamentDeletion =
          latest.tournaments.length < base.tournaments.length;

        const explicitDeletion =
          explicitTournamentDeletion ||
          latest.teams.length < base.teams.length ||
          latest.matches.length < base.matches.length;

        const teamsOrLineupChanged =
          buildTeamsSignature(latest) !== buildTeamsSignature(base) ||
          buildActiveLineupSignature(latest) !== buildActiveLineupSignature(base);

        const isImmediateFlush =
          meta.forceImmediate ||
          latestThemeChanged ||
          tournamentsChanged ||
          teamsOrLineupChanged ||
          explicitDeletion ||
          matchCompletionChanged;

        // Track explicitly deleted vs newly created IDs only when list lengths actually changed
        if (
          latest.tournaments !== base.tournaments ||
          latest.tournaments.length !== base.tournaments.length
        ) {
          const nextTourIds = new Set(latest.tournaments.map((t) => t.id));
          const prevTourIds = new Set(base.tournaments.map((t) => t.id));
          const removedTourIds = base.tournaments
            .filter((t) => !nextTourIds.has(t.id))
            .map((t) => t.id);
          const addedTourIds = latest.tournaments
            .filter((t) => !prevTourIds.has(t.id))
            .map((t) => t.id);
          if (removedTourIds.length > 0 || addedTourIds.length > 0) {
            updateDeletedTournamentIds(cloudUserKey, uid, removedTourIds, addedTourIds);
          }
        }

        if (latest.matches.length !== base.matches.length) {
          const nextMatchIds = new Set(latest.matches.map((m) => m.id));
          const prevMatchIds = new Set(base.matches.map((m) => m.id));
          const removedMatchIds = base.matches
            .filter((m) => m?.id && !nextMatchIds.has(m.id))
            .map((m) => m.id);
          const addedMatchIds = latest.matches
            .filter((m) => m?.id && !prevMatchIds.has(m.id))
            .map((m) => m.id);
          if (removedMatchIds.length > 0 || addedMatchIds.length > 0) {
            updateDeletedMatchIds(cloudUserKey, uid, removedMatchIds, addedMatchIds);
          }
          if (removedMatchIds.length > 0) {
            const removedSet = new Set(removedMatchIds);
            for (const mid of removedMatchIds) {
              dirtyMatchIdsRef.current.delete(mid);
            }
            clearLocalLiveMatchScoreBackup(cloudUserKey, uid, removedSet);
            if (!latest.activeMatchId || removedSet.has(base.activeMatchId)) {
              if (latest.activeMatchId) {
                saveLocalActiveMatchId(cloudUserKey, uid, latest.activeMatchId);
              } else {
                clearLocalActiveMatchId(cloudUserKey, uid);
              }
            }
            for (const mid of removedMatchIds) {
              void deleteMatchFromRtdb({
                userKey: cloudUserKey,
                roomId: uid,
                matchId: mid,
                nextActiveMatchId: latest.activeMatchId || '',
                revision: latest.revision,
                deviceId: CLIENT_DEVICE_ID,
              });
            }
          }
        }

        if (latest.teams.length !== base.teams.length) {
          const nextTeamIds = new Set(latest.teams.map((t) => t.id));
          const prevTeamIds = new Set(base.teams.map((t) => t.id));
          const removedTeamIds = base.teams
            .filter((t) => t?.id && !nextTeamIds.has(t.id))
            .map((t) => t.id);
          const addedTeamIds = latest.teams
            .filter((t) => t?.id && !prevTeamIds.has(t.id))
            .map((t) => t.id);
          if (removedTeamIds.length > 0 || addedTeamIds.length > 0) {
            updateDeletedTeamIds(cloudUserKey, uid, removedTeamIds, addedTeamIds);
          }
        }

        const switchedMatchOrTournament =
          base.activeMatchId !== latest.activeMatchId ||
          base.activeTournamentId !== latest.activeTournamentId;
        const newlyCompletedMatches = latest.matches.filter((nm) => {
          const pm = base.matches.find((m) => m.id === nm.id);
          return isMatchMarkedCompleted(nm) && (!pm || !isMatchMarkedCompleted(pm));
        });
        if (switchedMatchOrTournament) {
          clearLocalLiveMatchScoreBackup(cloudUserKey, uid);
        }
        if (newlyCompletedMatches.length > 0) {
          clearLocalLiveMatchScoreBackup(
            cloudUserKey,
            uid,
            new Set(newlyCompletedMatches.map((m) => m.id))
          );
          for (const cm of newlyCompletedMatches) {
            void updateMatchStatusAtomicallyInRtdb({
              roomId: uid,
              userKey: cloudUserKey,
              matchId: cm.id,
              status: 'completed',
              resultText: cm.resultText,
              endsAt: cm.endsAt,
              matchCompletedConfirmed: true,
              updateActiveRoomPointer: cm.id === latest.activeMatchId,
            });
          }
        }

        const latestActiveMatch =
          latest.matches.find((m) => m.id === latest.activeMatchId) ?? latest.matches[0];
        if (!latestActiveMatch || !isMatchMarkedCompleted(latestActiveMatch)) {
          saveLocalLiveMatchScoreBackup(cloudUserKey, uid, latest, meta.seq, false);
        }

        if (isImmediateFlush && explicitDeletion) {
          if (localBackupTimerRef.current) {
            window.clearTimeout(localBackupTimerRef.current);
            localBackupTimerRef.current = null;
          }
          saveLocalWorkspaceBackup(cloudUserKey, uid, latest, true);
        } else {
          if (hydrateRetryTimerRef.current !== null) {
            globalThis.clearTimeout(hydrateRetryTimerRef.current);
            hydrateRetryTimerRef.current = null;
          }
          if (localBackupTimerRef.current) {
            window.clearTimeout(localBackupTimerRef.current);
          }
          localBackupTimerRef.current = window.setTimeout(() => {
            localBackupTimerRef.current = null;
            saveLocalWorkspaceBackup(cloudUserKey, uid, stateRef.current, false);
          }, 2500);
        }

        // Compact only for outbound broadcast/persistence (never mutating UI critical path)
        const outbound = compactStateForPersistence(latest);

        try {
          if (!isImmediateFlush && latestActiveMatch) {
            // Ultra-light (<4 KB) BroadcastChannel patch during ball-by-ball scoring
            // so we never structured-clone multi-MB base64 logos/photos or historical matches!
            const outboundActiveMatch =
              outbound.matches.find((m) => m.id === latestActiveMatch.id) ?? latestActiveMatch;
            channelRef.current?.postMessage({
              __kind: 'active_match_patch',
              uid,
              revision: outbound.revision,
              updatedAt: outbound.updatedAt,
              lastModifiedByDevice: CLIENT_DEVICE_ID,
              activeMatchId: outbound.activeMatchId,
              activeTournamentId: outbound.activeTournamentId,
              match: outboundActiveMatch,
              overlay: outbound.overlay,
            });
          } else {
            channelRef.current?.postMessage(outbound);
          }
        } catch {
          // Ignore closed channel
        }
        enqueueLiveCommit(outbound, meta.actionId, false, {
          seq: meta.seq,
          forceFullSnapshot: isImmediateFlush || meta.isUndoOrBallDecrease,
        });

        const prevTeamMap = new Map(base.teams.map((t) => [t.id, t]));
        const changedTeamIds: string[] = [];
        for (const nt of outbound.teams) {
          if (!nt?.id) continue;
          const pt = prevTeamMap.get(nt.id);
          if (!pt || pt !== nt) {
            if (
              !pt ||
              pt.name !== nt.name ||
              pt.shortName !== nt.shortName ||
              pt.logoUrl !== nt.logoUrl ||
              pt.customColor !== nt.customColor ||
              pt.textColor !== nt.textColor ||
              (pt.players !== nt.players &&
                ((pt.players || []).length !== (nt.players || []).length ||
                  JSON.stringify(pt.players || []) !== JSON.stringify(nt.players || [])))
            ) {
              changedTeamIds.push(nt.id);
            }
          }
        }
        const prevMatchMap = new Map(base.matches.map((m) => [m.id, m]));
        const changedMatchIds: string[] = [];
        for (const nm of outbound.matches) {
          if (!nm?.id) continue;
          const pm = prevMatchMap.get(nm.id);
          if (!pm || pm !== nm) {
            changedMatchIds.push(nm.id);
          }
        }
        if (outbound.activeMatchId) {
          saveLocalActiveMatchId(cloudUserKey, uid, outbound.activeMatchId);
        } else {
          clearLocalActiveMatchId(cloudUserKey, uid);
        }
        for (const tid of changedTeamIds) dirtyTeamIdsRef.current.add(tid);
        for (const mid of changedMatchIds) dirtyMatchIdsRef.current.add(mid);

        if (
          !explicitDeletion &&
          (changedTeamIds.length > 0 ||
            changedMatchIds.length > 0 ||
            outbound.activeMatchId !== base.activeMatchId)
        ) {
          const dispatchTargetedPatch = () => {
            const teamIdsToSend = Array.from(dirtyTeamIdsRef.current);
            const matchIdsToSend = Array.from(dirtyMatchIdsRef.current);
            const latestSnap = compactStateForPersistence(stateRef.current);
            void saveTargetedChangesToRtdb({
              userKey: cloudUserKey,
              state: latestSnap,
              deviceId: CLIENT_DEVICE_ID,
              changedTeamIds: teamIdsToSend,
              changedMatchIds: matchIdsToSend,
              includeWorkspacePointers: true,
            }).then((res) => {
              if (res.ok) {
                for (const tid of teamIdsToSend) dirtyTeamIdsRef.current.delete(tid);
                for (const mid of matchIdsToSend) dirtyMatchIdsRef.current.delete(mid);
              }
            });
          };
          if (targetedRtdbTimerRef.current) {
            window.clearTimeout(targetedRtdbTimerRef.current);
          }
          targetedRtdbTimerRef.current = window.setTimeout(() => {
            targetedRtdbTimerRef.current = null;
            dispatchTargetedPatch();
          }, 90);
        }

        scheduleCloudPush(
          outbound,
          meta.baseRev,
          false,
          isImmediateFlush,
          explicitDeletion,
          tournamentsChanged,
          explicitTournamentDeletion
        );
      }, flushDelay);
    },
    [uid, cloudUserKey, enqueueLiveCommit, scheduleCloudPush]
  );

  // Explicit user-confirmed full workspace reset (never triggered automatically on login)
  const resetAllData = useCallback(() => {
    if (!uid || !cloudUserKey || !isHydratedRef.current) return;
    const baseRev = Math.max(remoteRevisionRef.current, getRevision(stateRef.current));
    const freshBase = createInitialCricketSuiteState(uid, userLabelRef.current);
    const fresh: CricketSuiteState = {
      ...freshBase,
      revision: baseRev + 1,
      updatedAt: Date.now(),
      lastModifiedByDevice: CLIENT_DEVICE_ID,
    };
    const allPrevTourIds = stateRef.current.tournaments.map((t) => t.id);
    if (allPrevTourIds.length > 0) {
      updateDeletedTournamentIds(cloudUserKey, uid, allPrevTourIds, []);
    }
    stateRef.current = fresh;
    setState(fresh);
    saveLocalWorkspaceBackup(cloudUserKey, uid, fresh, true);
    try {
      channelRef.current?.postMessage(fresh);
    } catch {
      // ignore
    }
    enqueueLiveCommit(fresh, generateActionId('reset'), true);
    scheduleCloudPush(fresh, baseRev, true, true, true, true, true);
  }, [uid, cloudUserKey, enqueueLiveCommit, scheduleCloudPush]);

  const syncNow = useCallback(() => {
    forceReconnectRtdb();
    if (uid && isHydratedRef.current) {
      enqueueLiveCommit(stateRef.current, generateActionId('sync'), false, {
        forceFullSnapshot: true,
      });
    }
    if (!isHydratedRef.current) {
      void hydrateFromCloud();
      return;
    }
    if (pendingRecordRef.current) {
      void flushPendingToCloud();
    } else {
      void hydrateFromCloud();
    }
  }, [uid, hydrateFromCloud, flushPendingToCloud, enqueueLiveCommit]);

  const flushCloudSave = useCallback(async (): Promise<CloudSaveResult> => {
    if (pushTimerRef.current) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    return flushPendingToCloud();
  }, [flushPendingToCloud]);

  // Safety cap: never allow any "syncing" status indicator to spin/stall indefinitely (>3.5s)
  useEffect(() => {
    if (syncStatus !== 'syncing' && rtdbStatus !== 'syncing' && !isBackgroundSyncing) return;
    const timer = window.setTimeout(() => {
      const online = typeof navigator === 'undefined' || navigator.onLine;
      setIsBackgroundSyncing(false);
      setSyncStatus((prev) => (prev === 'syncing' ? (online ? 'synced' : 'offline') : prev));
      setRtdbStatus((prev) =>
        prev === 'syncing'
          ? online
            ? getRtdbConnectionSnapshot().status === 'connected'
              ? 'connected'
              : 'reconnecting'
            : 'offline'
          : prev
      );
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [syncStatus, rtdbStatus, isBackgroundSyncing]);

  // All tournaments are free and unlimited — no automatic expiration watcher needed.

  const safeState = useMemo(
    () => (state ? ensureSuiteStateIntegrity(state) : state),
    [state]
  );

  return {
    uid,
    canonicalRoomId,
    state: safeState,
    loadStatus,
    loadError,
    isBackgroundSyncing,
    isHydrated: loadStatus === 'ready' || loadStatus === 'offline-cache',
    syncStatus,
    lastCloudError,
    lastCloudSavedAt,
    cloudTargets,
    isOffline,
    hasPendingSync,
    firebaseUser,
    firestoreStatus,
    rtdbStatus,
    rtdbError,
    rtdbLastUpdatedAt,
    lastSyncLatencyMs,
    lastSyncedAt,
    lastSyncSource,
    connectFirebaseLive,
    disconnectFirebaseLive,
    updateState,
    flushCloudSave,
    resetDemoData: resetAllData,
    retryLoad: hydrateFromCloud,
    syncNow,
  };
}

/**
 * Computes a compact semantic fingerprint of the visible scoreboard state so
 * genuine score / ball / overlay / theme updates are NEVER mistakenly dropped
 * by revision skew across Supabase, Firebase Firestore, and Express SSE.
 */
function computeOverlayContentFingerprint(
  state: CricketSuiteState | null,
  preferredMatchId?: string
): string {
  if (!state) return '';
  const targetMatchId = (preferredMatchId || state.activeMatchId || '').trim().toLowerCase();
  const match =
    state.matches.find((m) => m.id.toLowerCase() === targetMatchId) ??
    state.matches.find((m) => m.id === state.activeMatchId) ??
    state.matches[0];
  const innIdx = match?.currentInningsIndex ?? 0;
  const inn = match?.innings?.[innIdx];
  const ballsCount = inn?.balls?.length ?? 0;
  const lastBall = ballsCount > 0 ? inn?.balls[ballsCount - 1] : null;
  const tr = state.overlay?.activeTransition;
  const mainCard = state.overlay?.mainCard;
  const mainCardKey = mainCard
    ? 'mode' in mainCard
      ? `${mainCard.kind}:${mainCard.mode}`
      : mainCard.kind
    : '';
  const batTeam = inn ? state.teams.find((t) => t.id === inn.battingTeamId) : undefined;
  const bowlTeam = inn ? state.teams.find((t) => t.id === inn.bowlingTeamId) : undefined;
  const strikerName = inn?.strikerId
    ? batTeam?.players.find((p) => p.id === inn.strikerId)?.name ?? ''
    : '';
  const nonStrikerName = inn?.nonStrikerId
    ? batTeam?.players.find((p) => p.id === inn.nonStrikerId)?.name ?? ''
    : '';
  const bowlerName = inn?.bowlerId
    ? bowlTeam?.players.find((p) => p.id === inn.bowlerId)?.name ?? ''
    : '';
  return [
    state.activeMatchId || '',
    match?.id || '',
    match?.status || '',
    innIdx,
    inn?.runs ?? 0,
    inn?.wickets ?? 0,
    inn?.legalBalls ?? 0,
    ballsCount,
    lastBall?.id ?? '',
    batTeam?.name ?? '',
    bowlTeam?.name ?? '',
    inn?.strikerId ?? '',
    strikerName,
    inn?.nonStrikerId ?? '',
    nonStrikerName,
    inn?.bowlerId ?? '',
    bowlerName,
    formatStatOffsetsSig(inn?.battingStatOffsets),
    formatStatOffsetsSig(inn?.bowlingStatOffsets),
    state.user?.userTheme ?? '',
    state.overlay?.bottomScoreMode ?? '',
    state.overlay?.showTeamLogo === false ? '0' : '1',
    state.overlay?.showPlayerPhoto ? '1' : '0',
    match?.tossWinnerId ?? '',
    match?.tossDecision ?? '',
    match?.oversPerInnings ?? 0,
    batTeam?.logoUrl ? '1' : '0',
    bowlTeam?.logoUrl ? '1' : '0',
    mainCardKey,
    tr ? `${tr.id}:${tr.type}` : '',
    state.overlay?.fullScreenEventOverlay ? '1' : '0',
    state.overlay?.customMsgHeading ?? '',
    state.overlay?.customMsgDescription ?? '',
  ].join('|');
}

/**
 * Public real-time listener for `/overlay?id=<access_id>` (also supports `?uid=<access_id>&match=<matchId>`).
 * Works WITHOUT login inside vMix / OBS Studio and stays 100% transparent when no id or no data exists.
 *
 * Multi-tier real-time transport:
 * 1. PRIMARY: Supabase Realtime Broadcast (`cricket-live:<ROOM>`) + `live_scoreboards` Postgres Changes
 * 2. CLOUD REAL-TIME: Firebase Firestore `onSnapshot` on `/liveScoreboards/{ROOM}` (public exact-key read!)
 * 3. FALLBACK: Express SSE Hub (`/api/live-sync/:ROOM/stream`) with heartbeat watchdog + `/latest` reconciliation
 * 4. Instant same-browser BroadcastChannel + localStorage fallback
 */
export function useCricketOverlayListener(
  rawUid: string,
  rawMatchId?: string,
  rawTournamentId?: string
) {
  const requestedUid = sanitizeUid(rawUid);
  const canonicalRoomId = requestedUid ? sanitizeLiveRoomId(requestedUid) : '';
  const requestedMatchId = rawMatchId ? sanitizeUid(rawMatchId) : undefined;
  const requestedTournamentId = rawTournamentId ? sanitizeUid(rawTournamentId) : undefined;
  const [state, setState] = useState<CricketSuiteState | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<LiveSyncConnectionStatus>('reconnecting');
  const [rtdbStatus, setRtdbStatus] = useState<LiveSyncConnectionStatus>(() =>
    getRtdbConnectionSnapshot().status
  );
  const [rtdbError, setRtdbError] = useState<string | null>(
    () => getRtdbConnectionSnapshot().errorMessage
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [lastSyncSource, setLastSyncSource] = useState<
    'supabase' | 'sse' | 'firestore' | 'rtdb' | 'local' | 'none'
  >('none');
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number | null>(null);

  const currentStateRef = useRef<CricketSuiteState | null>(null);
  const lastAppliedActionIdRef = useRef<string>('');
  const lastAppliedFingerprintRef = useRef<string>('');
  const lastAppliedSeqRef = useRef<number>(0);
  const lastAppliedTimestampRef = useRef<number>(0);
  const lastAppliedMatchIdRef = useRef<string>('');
  const lastAppliedSourceRef = useRef<
    'supabase' | 'sse' | 'firestore' | 'rtdb' | 'local' | 'none'
  >('none');
  const lastRtdbFrameAtRef = useRef<number>(0);
  const supabaseActiveRef = useRef(false);
  const firestoreActiveRef = useRef(false);
  const rtdbActiveRef = useRef(false);

  useEffect(() => {
    if (!canonicalRoomId) {
      currentStateRef.current = null;
      lastAppliedActionIdRef.current = '';
      lastAppliedFingerprintRef.current = '';
      lastAppliedSeqRef.current = 0;
      lastAppliedTimestampRef.current = 0;
      lastAppliedMatchIdRef.current = '';
      lastAppliedSourceRef.current = 'none';
      lastRtdbFrameAtRef.current = 0;
      setState(null);
      setLastUpdatedAt(null);
      setLastSyncSource('none');
      return;
    }

    currentStateRef.current = null;
    lastAppliedActionIdRef.current = '';
    lastAppliedFingerprintRef.current = '';
    lastAppliedSeqRef.current = 0;
    lastAppliedTimestampRef.current = 0;
    lastAppliedMatchIdRef.current = '';
    lastAppliedSourceRef.current = 'none';
    lastRtdbFrameAtRef.current = 0;

    let mounted = true;
    supabaseActiveRef.current = false;
    firestoreActiveRef.current = false;
    rtdbActiveRef.current = false;
    let sseStreamConnected = false;
    let lastDataFrameAt = 0;
    let deltaHydrateTimer: number | null = null;
    let latestRtdbConnStatus: LiveSyncConnectionStatus = getRtdbConnectionSnapshot().status;

    const updateAggregatedStatus = (
      source: 'supabase' | 'firestore' | 'sse' | 'rtdb',
      status: LiveSyncConnectionStatus
    ) => {
      if (!mounted) return;
      if (source === 'supabase') supabaseActiveRef.current = status === 'connected';
      if (source === 'firestore') firestoreActiveRef.current = status === 'connected';
      if (source === 'sse') sseStreamConnected = status === 'connected';
      if (source === 'rtdb') {
        rtdbActiveRef.current = status === 'connected';
        latestRtdbConnStatus = status;
      }

      if (latestRtdbConnStatus === 'permission-error') {
        setConnectionStatus('permission-error');
        return;
      }

      if (
        rtdbActiveRef.current ||
        supabaseActiveRef.current ||
        firestoreActiveRef.current ||
        sseStreamConnected
      ) {
        setConnectionStatus('connected');
      } else {
        setConnectionStatus(status);
      }
    };

    const matchesRequestedMatch = (
      incomingActiveMatchId?: string,
      incomingMatchStateId?: string,
      incomingTournamentId?: string
    ): boolean => {
      if (requestedTournamentId && incomingTournamentId) {
        if (
          incomingTournamentId.trim().toLowerCase() !==
          requestedTournamentId.trim().toLowerCase()
        ) {
          return false;
        }
      }
      if (!requestedMatchId) return true;
      const target = requestedMatchId.trim().toLowerCase();
      const active = (incomingActiveMatchId || '').trim().toLowerCase();
      const stateId = (incomingMatchStateId || '').trim().toLowerCase();
      if (!active && !stateId) return true;
      return active === target || stateId === target;
    };

    const recentAppliedActionIds = new Set<string>();
    const rememberAppliedActionId = (actionId?: string) => {
      if (!actionId) return;
      recentAppliedActionIds.add(actionId);
      if (recentAppliedActionIds.size > 64) {
        const oldest = recentAppliedActionIds.values().next().value;
        if (oldest) recentAppliedActionIds.delete(oldest);
      }
    };

    const shouldAcceptOverlayUpdate = (
      prev: CricketSuiteState | null,
      meta: {
        source: 'supabase' | 'sse' | 'firestore' | 'rtdb' | 'local';
        seq?: number;
        revision: number;
        updatedAt: number;
        hasRealTimestamp: boolean;
        deviceId?: string;
        actionId?: string;
        activeMatchId?: string;
        forceReset?: boolean;
        nextFingerprint?: string;
      }
    ): { accept: boolean; allowRevisionAdopt: boolean } => {
      if (!prev) return { accept: true, allowRevisionAdopt: true };

      if (
        meta.actionId &&
        (meta.actionId === lastAppliedActionIdRef.current ||
          recentAppliedActionIds.has(meta.actionId))
      ) {
        return { accept: false, allowRevisionAdopt: false };
      }

      const prevUpdatedAt = Math.max(
        getUpdatedAt(prev),
        lastAppliedTimestampRef.current
      );
      const prevRev = getRevision(prev);
      const prevSeq = Math.max(lastAppliedSeqRef.current, prevRev);
      const incomingSeq = Math.max(0, Number(meta.seq) || meta.revision || 0);
      const incomingTs = meta.hasRealTimestamp ? Math.max(0, meta.updatedAt) : 0;

      if (meta.forceReset) {
        const isFreshForceReset =
          (incomingTs > 0 && (prevUpdatedAt === 0 || incomingTs >= prevUpdatedAt)) ||
          (incomingTs === 0 && meta.revision >= prevRev);
        if (!isFreshForceReset) {
          return { accept: false, allowRevisionAdopt: false };
        }
        return { accept: true, allowRevisionAdopt: true };
      }

      // If a packet carries a real timestamp strictly older than what is currently on screen,
      // ALWAYS reject it — never let a lagging channel (Firestore/SSE/local/old RTDB) revert
      // the scoreboard or ping-pong overlays back and forth.
      if (incomingTs > 0 && prevUpdatedAt > 0 && incomingTs < prevUpdatedAt) {
        return { accept: false, allowRevisionAdopt: false };
      }

      const isRtdbRecentlyActive =
        lastRtdbFrameAtRef.current > 0 &&
        Date.now() - lastRtdbFrameAtRef.current < 15_000;
      const isSecondarySource = meta.source !== 'rtdb';

      // Match switch: require strictly newer real timestamp (or higher revision/seq if equal/missing).
      // Never switch matches backwards just because the stale packet arrived within a few seconds.
      if (
        meta.activeMatchId &&
        meta.activeMatchId.toLowerCase() !== (prev.activeMatchId || '').toLowerCase()
      ) {
        if (incomingTs > 0 && prevUpdatedAt > 0) {
          if (incomingTs <= prevUpdatedAt) {
            return { accept: false, allowRevisionAdopt: false };
          }
          // Protect active RTDB stream against minor (<1.5s) clock-skewed secondary packets
          if (
            isSecondarySource &&
            isRtdbRecentlyActive &&
            lastAppliedSourceRef.current === 'rtdb' &&
            incomingTs - prevUpdatedAt < 1_500 &&
            incomingSeq > 0 &&
            prevSeq > 0 &&
            incomingSeq < prevSeq
          ) {
            return { accept: false, allowRevisionAdopt: false };
          }
          return { accept: true, allowRevisionAdopt: true };
        }
        if (incomingSeq > prevSeq || meta.revision > prevRev) {
          return { accept: true, allowRevisionAdopt: true };
        }
        return { accept: false, allowRevisionAdopt: false };
      }

      // Never accept a strictly older sequence number from a lagging/secondary channel.
      if (incomingSeq > 0 && prevSeq > 0 && incomingSeq < prevSeq) {
        const isClearlyNewerTimestamp =
          incomingTs > 0 && prevUpdatedAt > 0 && incomingTs > prevUpdatedAt + 1_500;
        const isSameDevice =
          Boolean(meta.deviceId) &&
          Boolean(prev.lastModifiedByDevice) &&
          meta.deviceId === prev.lastModifiedByDevice;
        // Allow only a genuinely newer (>1.5s) update from a different device (e.g. scorer switched phones)
        // when the secondary source isn't fighting an active RTDB stream.
        if (
          !isClearlyNewerTimestamp ||
          isSameDevice ||
          (isSecondarySource && isRtdbRecentlyActive && lastAppliedSourceRef.current === 'rtdb')
        ) {
          return { accept: false, allowRevisionAdopt: false };
        }
        return { accept: true, allowRevisionAdopt: true };
      }

      // Strictly newer real timestamp wins (with clock-skew protection when RTDB is active).
      if (incomingTs > 0 && prevUpdatedAt > 0 && incomingTs > prevUpdatedAt) {
        const withinClockSkew = incomingTs - prevUpdatedAt <= 1_000;
        if (
          withinClockSkew &&
          isSecondarySource &&
          isRtdbRecentlyActive &&
          lastAppliedSourceRef.current === 'rtdb' &&
          incomingSeq <= prevSeq
        ) {
          return { accept: false, allowRevisionAdopt: false };
        }
        return { accept: true, allowRevisionAdopt: true };
      }

      // Higher sequence or revision with equal/missing timestamp.
      if (incomingSeq > prevSeq || meta.revision > prevRev) {
        return { accept: true, allowRevisionAdopt: false };
      }

      // Identical revision & timestamp: accept only if a brand-new actionId actually changed the view.
      if (
        meta.revision === prevRev &&
        meta.actionId &&
        meta.actionId !== lastAppliedActionIdRef.current &&
        meta.nextFingerprint &&
        meta.nextFingerprint !== lastAppliedFingerprintRef.current &&
        (incomingTs === 0 || incomingTs >= prevUpdatedAt)
      ) {
        return { accept: true, allowRevisionAdopt: false };
      }

      return { accept: false, allowRevisionAdopt: false };
    };

    const commitOverlayState = (
      nextState: CricketSuiteState,
      meta: {
        source: 'supabase' | 'sse' | 'firestore' | 'rtdb' | 'local';
        seq?: number;
        updatedAt: number;
        hasRealTimestamp?: boolean;
        actionId?: string;
        fingerprint: string;
      }
    ) => {
      const hasPrev = Boolean(currentStateRef.current);
      const effectiveUpdatedAt =
        meta.hasRealTimestamp === false ? 0 : Math.max(0, meta.updatedAt || 0);
      if (meta.source === 'rtdb') {
        lastRtdbFrameAtRef.current = Date.now();
      }
      if (meta.actionId) {
        lastAppliedActionIdRef.current = meta.actionId;
        rememberAppliedActionId(meta.actionId);
      }
      const matchIdChanged =
        Boolean(nextState.activeMatchId) &&
        nextState.activeMatchId.toLowerCase() !== lastAppliedMatchIdRef.current.toLowerCase();
      if (matchIdChanged) {
        lastAppliedMatchIdRef.current = nextState.activeMatchId;
        lastAppliedSeqRef.current = Math.max(Number(meta.seq) || 0, getRevision(nextState));
      } else {
        lastAppliedSeqRef.current = Math.max(
          lastAppliedSeqRef.current,
          Number(meta.seq) || 0,
          getRevision(nextState)
        );
      }
      if (effectiveUpdatedAt > 0) {
        lastAppliedTimestampRef.current = Math.max(
          lastAppliedTimestampRef.current,
          effectiveUpdatedAt
        );
      }
      lastAppliedSourceRef.current = meta.source;
      lastDataFrameAt = Date.now();

      // Skip redundant React state updates when visual output is identical (eliminates vMix blinks).
      if (hasPrev && meta.fingerprint === lastAppliedFingerprintRef.current) {
        currentStateRef.current = nextState;
        if (effectiveUpdatedAt > 0) {
          setLastUpdatedAt(effectiveUpdatedAt);
        }
        setLastSyncSource(meta.source);
        return;
      }

      currentStateRef.current = nextState;
      lastAppliedFingerprintRef.current = meta.fingerprint;
      setState(nextState);
      setLastUpdatedAt(effectiveUpdatedAt || Date.now());
      setLastSyncSource(meta.source);

      // Persist compact overlay snapshot locally (debounced) so refreshes keep player names & scores without main-thread lag
      if (typeof window !== 'undefined' && meta.source !== 'local') {
        const win = window as Window & { __overlayCacheTimer?: ReturnType<typeof setTimeout> };
        if (win.__overlayCacheTimer) clearTimeout(win.__overlayCacheTimer);
        const snapToSave = nextState;
        const cacheKey = `starevent_overlay_cache_v1_${canonicalRoomId}${
          requestedMatchId ? `_${requestedMatchId}` : ''
        }`;
        win.__overlayCacheTimer = setTimeout(() => {
          try {
            const compact = compactStateForPersistence(snapToSave);
            const raw = JSON.stringify(compact);
            if (raw.length <= 900_000) {
              window.localStorage.setItem(cacheKey, raw);
            } else {
              window.localStorage.setItem(
                cacheKey,
                JSON.stringify(stripHeavyMediaForLocalBackup(compact))
              );
            }
          } catch {
            // Ignore quota errors silently
          }
        }, 800);
      }
    };

    // Cache-first instant render for OBS/vMix/browser refreshes while RTDB/Firestore/SSE sync in background
    if (typeof window !== 'undefined') {
      try {
        const cacheKey = `starevent_overlay_cache_v1_${canonicalRoomId}${
          requestedMatchId ? `_${requestedMatchId}` : ''
        }`;
        const rawCached = window.localStorage.getItem(cacheKey);
        if (rawCached) {
          const parsed = JSON.parse(rawCached) as Partial<CricketSuiteState> | null;
          const cachedState = normalizeLoadedState(parsed, canonicalRoomId);
          if (cachedState) {
            currentStateRef.current = cachedState;
            lastAppliedFingerprintRef.current = computeOverlayContentFingerprint(
              cachedState,
              requestedMatchId
            );
            lastAppliedSeqRef.current = getRevision(cachedState);
            lastAppliedTimestampRef.current = getUpdatedAt(cachedState);
            lastAppliedSourceRef.current = 'local';
            setState(cachedState);
            setLastUpdatedAt(getUpdatedAt(cachedState) || null);
            setLastSyncSource('local');
          }
        }
      } catch {
        // Ignore corrupted cache entry
      }
    }

    const scheduleBackgroundHydrate = () => {
      if (!mounted || deltaHydrateTimer !== null) return;
      deltaHydrateTimer = window.setTimeout(() => {
        deltaHydrateTimer = null;
        if (!mounted) return;
        void fetchRtdbLiveOnce(canonicalRoomId, requestedMatchId).then((payload) => {
          if (!mounted || !payload) return;
          applyRtdbPayload(payload);
        });
        void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
          if (!mounted || !snap) return;
          applyLiveSnapshot(snap, 'sse');
        });
      }, 250);
    };

    const applyLiveDelta = (
      delta: MinimalLiveScoreDelta,
      source: 'supabase' | 'sse'
    ) => {
      if (!mounted) return;
      if (!matchesRequestedMatch(delta.matchId, delta.matchId)) {
        return;
      }
      const prev = currentStateRef.current;
      const mergedRes = applyMinimalLiveScoreDeltaToSuiteState(prev, delta, canonicalRoomId);
      if (!mergedRes) {
        scheduleBackgroundHydrate();
        return;
      }
      const candidate = mergedRes.state;
      const nextFingerprint = computeOverlayContentFingerprint(candidate, requestedMatchId);
      const rawDeltaTs = Number(delta.updatedAt) || 0;
      const decision = shouldAcceptOverlayUpdate(prev, {
        source,
        seq: delta.seq,
        revision: delta.revision || delta.seq || 1,
        updatedAt: rawDeltaTs,
        hasRealTimestamp: rawDeltaTs > 0,
        deviceId: delta.deviceId,
        actionId: delta.actionId,
        activeMatchId: delta.matchId,
        nextFingerprint,
      });
      if (!decision.accept) return;

      commitOverlayState(candidate, {
        source,
        seq: delta.seq,
        updatedAt: rawDeltaTs,
        hasRealTimestamp: rawDeltaTs > 0,
        actionId: delta.actionId,
        fingerprint: nextFingerprint,
      });

      if (mergedRes.needsFullHydrate) {
        scheduleBackgroundHydrate();
      }
    };

    const applyLiveSnapshot = (
      snap: Parameters<typeof applyCompactLiveSnapshotToSuiteState>[1],
      source: 'supabase' | 'sse'
    ) => {
      if (!mounted) return;
      if (!matchesRequestedMatch(snap.activeMatchId, snap.matchState?.id)) {
        return;
      }
      const prev = currentStateRef.current;
      const rawSnapTs = Number(snap.updatedAt) || 0;
      const snapTourStatus = snap.tournamentSummary?.status;
      if (snapTourStatus === 'expired') {
        const prevHasActive = Boolean(
          prev?.tournaments?.some((t) => t?.status === 'active' || (t?.isActive && t?.status !== 'expired'))
        );
        if (prevHasActive || (prev && rawSnapTs > 0 && getUpdatedAt(prev) > rawSnapTs)) {
          return;
        }
      }
      const candidate = applyCompactLiveSnapshotToSuiteState(prev, snap, canonicalRoomId, {
        allowRevisionAdopt: true,
      });
      const nextFingerprint = computeOverlayContentFingerprint(candidate, requestedMatchId);

      const decision = shouldAcceptOverlayUpdate(prev, {
        source,
        seq: snap.seq || snap.revision || 1,
        revision: snap.revision || 1,
        updatedAt: rawSnapTs,
        hasRealTimestamp: rawSnapTs > 0,
        deviceId: snap.deviceId,
        actionId: snap.actionId,
        activeMatchId: snap.activeMatchId || snap.matchState?.id,
        forceReset: snap.forceReset,
        nextFingerprint,
      });
      if (!decision.accept) return;

      const resolvedState = decision.allowRevisionAdopt
        ? candidate
        : applyCompactLiveSnapshotToSuiteState(prev, snap, canonicalRoomId, {
            allowRevisionAdopt: false,
          });

      commitOverlayState(resolvedState, {
        source,
        seq: snap.seq || snap.revision || 1,
        updatedAt: rawSnapTs,
        hasRealTimestamp: rawSnapTs > 0,
        actionId: snap.actionId,
        fingerprint: nextFingerprint,
      });
    };

    const applyFirestoreDoc = (
      liveDoc: FirestoreLiveScoreboardDoc | FirestoreLiveMatchDoc
    ) => {
      if (!mounted) return;
      const docActiveMatchId =
        'activeMatchId' in liveDoc ? liveDoc.activeMatchId : liveDoc.matchState?.id;
      if (!matchesRequestedMatch(docActiveMatchId, liveDoc.matchState?.id)) {
        return;
      }
      const prev = currentStateRef.current;
      const rawDocTs = toSafeTimestampMs(liveDoc.updatedAt, 0);
      const docTourStatus = liveDoc.tournamentSummary?.status;
      if (docTourStatus === 'expired') {
        const prevHasActive = Boolean(
          prev?.tournaments?.some((t) => t?.status === 'active' || (t?.isActive && t?.status !== 'expired'))
        );
        if (prevHasActive || (prev && rawDocTs > 0 && getUpdatedAt(prev) > rawDocTs)) {
          return;
        }
      }
      const candidate = applyLiveDocToSuiteState(prev, liveDoc, canonicalRoomId, {
        allowRevisionAdopt: true,
      });
      const nextFingerprint = computeOverlayContentFingerprint(candidate, requestedMatchId);
      const docRev = Math.max(1, Number(liveDoc.revision) || 1);

      const decision = shouldAcceptOverlayUpdate(prev, {
        source: 'firestore',
        seq: docRev,
        revision: docRev,
        updatedAt: rawDocTs,
        hasRealTimestamp: rawDocTs > 0,
        deviceId: liveDoc.deviceId,
        actionId: liveDoc.lastActionId,
        activeMatchId: docActiveMatchId,
        nextFingerprint,
      });
      if (!decision.accept) return;

      const resolvedState = decision.allowRevisionAdopt
        ? candidate
        : applyLiveDocToSuiteState(prev, liveDoc, canonicalRoomId, {
            allowRevisionAdopt: false,
          });

      commitOverlayState(resolvedState, {
        source: 'firestore',
        seq: docRev,
        updatedAt: rawDocTs,
        hasRealTimestamp: rawDocTs > 0,
        actionId: liveDoc.lastActionId,
        fingerprint: nextFingerprint,
      });
    };

    const applyRtdbPayload = (payload: RtdbLiveMatchPayload) => {
      if (!mounted) return;
      const incomingTourId =
        payload.activeTournamentId ||
        payload.tournamentSummary?.id ||
        payload.matchState?.tournamentId ||
        '';
      if (
        !matchesRequestedMatch(
          payload.activeMatchId || payload.matchId,
          payload.matchState?.id,
          incomingTourId
        )
      ) {
        return;
      }
      const prev = currentStateRef.current;
      const rawPayloadTs = Math.max(
        toSafeTimestampMs(payload.updatedAtMs, 0),
        toSafeTimestampMs(payload.updatedAt, 0)
      );
      const rtdbTourStatus = payload.tournamentSummary?.status;
      if (rtdbTourStatus === 'expired') {
        const prevHasActive = Boolean(
          prev?.tournaments?.some((t) => t?.status === 'active' || (t?.isActive && t?.status !== 'expired'))
        );
        if (prevHasActive || (prev && rawPayloadTs > 0 && getUpdatedAt(prev) > rawPayloadTs)) {
          return;
        }
      }
      const candidate = applyRtdbPayloadToSuiteState(prev, payload, canonicalRoomId, {
        allowRevisionAdopt: true,
      });
      const nextFingerprint = computeOverlayContentFingerprint(candidate, requestedMatchId);
      const docRev = Math.max(1, Number(payload.revision) || 1);
      const docSeq = Math.max(docRev, Number(payload.seq) || 1);

      const decision = shouldAcceptOverlayUpdate(prev, {
        source: 'rtdb',
        seq: docSeq,
        revision: docRev,
        updatedAt: rawPayloadTs,
        hasRealTimestamp: rawPayloadTs > 0,
        deviceId: payload.deviceId,
        actionId: payload.lastActionId,
        activeMatchId: payload.activeMatchId || payload.matchId,
        forceReset: payload.forceReset,
        nextFingerprint,
      });
      if (!decision.accept) return;

      const resolvedState = decision.allowRevisionAdopt
        ? candidate
        : applyRtdbPayloadToSuiteState(prev, payload, canonicalRoomId, {
            allowRevisionAdopt: false,
          });

      commitOverlayState(resolvedState, {
        source: 'rtdb',
        seq: docSeq,
        updatedAt: rawPayloadTs,
        hasRealTimestamp: rawPayloadTs > 0,
        actionId: payload.lastActionId,
        fingerprint: nextFingerprint,
      });
    };

    // 1. PRIMARY FIREBASE REALTIME DATABASE (`onValue` on Match ID path & active room pointer)
    // Persistent real-time listener lets Firebase SDK handle WebSocket reconnection automatically.
    const unsubscribeRtdb = subscribeRtdbMatchAndRoom({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onConnectionChange: (connSnap) => {
        if (!mounted) return;
        setRtdbStatus(connSnap.status);
        setRtdbError(connSnap.errorMessage);
        updateAggregatedStatus('rtdb', connSnap.status);
      },
      onData: ({ payload }) => {
        if (!mounted) return;
        setRtdbError(null);
        updateAggregatedStatus('rtdb', 'connected');
        applyRtdbPayload(payload);
      },
    });

    const unsubscribeSupabase = () => {};

    // Immediate Firebase RTDB workspace cold-start fallback if no active live pointer yet
    void loadWorkspaceFromRtdb(normalizeCloudUserKey(canonicalRoomId), canonicalRoomId).then(
      (wsRes) => {
        if (!mounted || currentStateRef.current) return;
        if (wsRes.ok && wsRes.state) {
          const norm = normalizeLoadedState(wsRes.state, canonicalRoomId);
          if (norm) {
            commitOverlayState(norm, {
              source: 'rtdb',
              seq: getRevision(norm),
              updatedAt: getUpdatedAt(norm) || Date.now(),
              fingerprint: computeOverlayContentFingerprint(norm, requestedMatchId),
            });
          }
        }
      }
    );

    // 3. CLOUD REAL-TIME: Firebase Firestore `onSnapshot` on `/liveScoreboards/{ROOM}` + instant cold-start read
    const unsubscribeFirestore = subscribeLiveScoreboardDoc({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onStatusChange: (status) => {
        updateAggregatedStatus('firestore', status);
      },
      onData: ({ doc: liveDoc }) => {
        if (!mounted) return;
        updateAggregatedStatus('firestore', 'connected');
        applyFirestoreDoc(liveDoc);
      },
    });
    void fetchLiveScoreboardDocOnce(canonicalRoomId, requestedMatchId).then((liveDoc) => {
      if (!mounted || !liveDoc) return;
      applyFirestoreDoc(liveDoc);
    });

    // 4. AUTOMATIC FALLBACK: Express/Worker Real-Time SSE Stream (<50ms push, supports ~1 KB deltas)
    const unsubscribeSse = subscribeRealtimeScoreboardStream({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onStatusChange: (status) => {
        updateAggregatedStatus('sse', status);
      },
      onHeartbeat: (ts) => {
        if (!mounted) return;
        setLastHeartbeatAt(ts);
      },
      onSnapshot: (snap) => {
        if (!mounted) return;
        updateAggregatedStatus('sse', 'connected');
        applyLiveSnapshot(snap, 'sse');
      },
      onDelta: (delta) => {
        if (!mounted) return;
        updateAggregatedStatus('sse', 'connected');
        applyLiveDelta(delta, 'sse');
      },
    });

    void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then(async (snap) => {
      if (!mounted) return;
      if (snap) {
        applyLiveSnapshot(snap, 'sse');
        return;
      }
      if (!currentStateRef.current) {
        const wsRes = await fetchServerWorkspace(normalizeCloudUserKey(canonicalRoomId));
        if (!mounted || currentStateRef.current) return;
        if (wsRes.ok && wsRes.state) {
          const norm = normalizeLoadedState(wsRes.state, canonicalRoomId);
          if (norm) {
            commitOverlayState(norm, {
              source: 'sse',
              seq: getRevision(norm),
              updatedAt: getUpdatedAt(norm) || Date.now(),
              fingerprint: computeOverlayContentFingerprint(norm, requestedMatchId),
            });
          }
        }
      }
    });

    // 5. INSTANT SAME-BROWSER CHANNEL (0ms when scorer & preview are in same browser)
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(`${CHANNEL_PREFIX}${canonicalRoomId}`);
      ch.onmessage = (evt) => {
        if (!mounted) return;
        const raw = evt.data as Record<string, unknown> | undefined;
        const prev = currentStateRef.current;
        if (
          raw &&
          raw.__kind === 'active_match_patch' &&
          raw.match &&
          typeof raw.match === 'object' &&
          prev
        ) {
          const patchMatch = raw.match as CricketSuiteState['matches'][number];
          const rev = Number(raw.revision) || 0;
          const rawIncomingTs = Number(raw.updatedAt) || Date.now();
          const nextMatches = prev.matches.some((m) => m.id === patchMatch.id)
            ? prev.matches.map((m) => (m.id === patchMatch.id ? patchMatch : m))
            : [...prev.matches, patchMatch];
          const patched: CricketSuiteState = {
            ...prev,
            revision: Math.max(getRevision(prev), rev),
            updatedAt: Math.max(getUpdatedAt(prev), rawIncomingTs),
            lastModifiedByDevice:
              typeof raw.lastModifiedByDevice === 'string'
                ? raw.lastModifiedByDevice
                : prev.lastModifiedByDevice,
            matches: nextMatches,
            overlay:
              raw.overlay && typeof raw.overlay === 'object'
                ? (raw.overlay as CricketSuiteState['overlay'])
                : prev.overlay,
          };
          const nextFingerprint = computeOverlayContentFingerprint(patched, requestedMatchId);
          const decision = shouldAcceptOverlayUpdate(prev, {
            source: 'local',
            seq: rev,
            revision: rev,
            updatedAt: rawIncomingTs,
            hasRealTimestamp: rawIncomingTs > 0,
            deviceId: patched.lastModifiedByDevice,
            activeMatchId: patched.activeMatchId,
            nextFingerprint,
          });
          if (!decision.accept) return;
          commitOverlayState(patched, {
            source: 'local',
            seq: rev,
            updatedAt: rawIncomingTs,
            hasRealTimestamp: rawIncomingTs > 0,
            fingerprint: nextFingerprint,
          });
          return;
        }
        const incoming = normalizeLoadedState(
          raw as Partial<CricketSuiteState> | undefined,
          canonicalRoomId
        );
        if (!incoming) return;
        const nextFingerprint = computeOverlayContentFingerprint(incoming, requestedMatchId);
        const rev = getRevision(incoming);
        const rawIncomingTs = getUpdatedAt(incoming);
        const decision = shouldAcceptOverlayUpdate(prev, {
          source: 'local',
          seq: rev,
          revision: rev,
          updatedAt: rawIncomingTs,
          hasRealTimestamp: rawIncomingTs > 0,
          deviceId: incoming.lastModifiedByDevice,
          activeMatchId: incoming.activeMatchId,
          nextFingerprint,
        });
        if (!decision.accept) return;
        const merged = preserveNewerTheme(incoming, prev, canonicalRoomId);
        commitOverlayState(merged, {
          source: 'local',
          seq: rev,
          updatedAt: rawIncomingTs,
          hasRealTimestamp: rawIncomingTs > 0,
          fingerprint: nextFingerprint,
        });
      };
    }

    const pullFallbackNonRtdb = () => {
      if (!mounted) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
        if (!mounted || !snap) return;
        applyLiveSnapshot(snap, 'sse');
      });
      void fetchLiveScoreboardDocOnce(canonicalRoomId, requestedMatchId).then((liveDoc) => {
        if (!mounted || !liveDoc) return;
        applyFirestoreDoc(liveDoc);
      });
    };

    let lastFallbackPullAt = 0;
    const fallbackTimer = window.setInterval(() => {
      if (!mounted) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      // Do NOT poll Firebase RTDB `get()` — persistent `onValue()` handles reconnects automatically.
      const anyRealtimeConnected =
        rtdbActiveRef.current ||
        supabaseActiveRef.current ||
        firestoreActiveRef.current ||
        sseStreamConnected;
      if (anyRealtimeConnected && currentStateRef.current) return;
      const now = Date.now();
      if (now - lastFallbackPullAt >= 15_000) {
        lastFallbackPullAt = now;
        pullFallbackNonRtdb();
      }
    }, 5_000);

    const onOnline = () => {
      setConnectionStatus('reconnecting');
      resumeRtdbConnection();
      pullFallbackNonRtdb();
    };
    const onOffline = () => {
      setConnectionStatus('offline');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        resumeRtdbConnection();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      if (deltaHydrateTimer !== null) {
        window.clearTimeout(deltaHydrateTimer);
        deltaHydrateTimer = null;
      }
      window.clearInterval(fallbackTimer);
      unsubscribeRtdb();
      unsubscribeSupabase();
      unsubscribeFirestore();
      unsubscribeSse();
      ch?.close();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [requestedUid, canonicalRoomId, requestedMatchId, requestedTournamentId]);

  const retryRtdb = useCallback(() => {
    setRtdbError(null);
    setConnectionStatus('reconnecting');
    forceReconnectRtdb();
  }, []);

  return {
    uid: canonicalRoomId || requestedUid,
    state,
    connectionStatus,
    rtdbStatus,
    rtdbError,
    lastUpdatedAt,
    lastSyncSource,
    lastHeartbeatAt,
    retryRtdb,
  };
}
