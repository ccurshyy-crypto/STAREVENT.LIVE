import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { createInitialCricketSuiteState } from '../data/cricketSampleData';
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
  generateActionId,
  subscribeLiveScoreboardDoc,
  type FirestoreConnectionStatus,
} from '../lib/firestoreLiveSync';
import {
  clearWorkspaceSyncCache,
  loadWorkspaceFromFirestore,
  saveWorkspaceToFirestore,
  subscribeWorkspaceRevision,
} from '../lib/firestoreWorkspaceSync';
import {
  applyCompactLiveSnapshotToSuiteState,
  fetchLatestRealtimeSnapshot,
  pushRealtimeScoreboardUpdate,
  sanitizeLiveRoomId,
  subscribeRealtimeScoreboardStream,
} from '../lib/realtimeLiveSync';
import {
  getSupabaseClient,
  SUPABASE_SCOREBOARD_TABLE,
} from '../lib/supabaseClient';
import {
  loadWorkspaceFromIndexedDB,
  saveWorkspaceToIndexedDB,
} from '../lib/workspaceIndexedDb';
import { CricketSuiteState, OverlayThemeId } from '../types/cricketSuite';

const CACHE_STORAGE_PREFIX = 'starevent_cricket_suite_v2:';
const PENDING_STORAGE_PREFIX = 'starevent_cricket_pending_v2:';
const CHANNEL_PREFIX = 'starevent_cricket_overlay_v2:';

// Unique per-tab device identifier so Realtime echoes from this tab are ignored
// while updates from any other device (Desktop <-> Mobile) are applied immediately
// regardless of device clock skew.
const CLIENT_DEVICE_ID = (() => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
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

function getCacheStorageKey(uid: string): string {
  return `${CACHE_STORAGE_PREFIX}${sanitizeUid(uid)}`;
}

function getPendingStorageKey(uid: string): string {
  return `${PENDING_STORAGE_PREFIX}${sanitizeUid(uid)}`;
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
    state.user?.userTheme === 'worldcup' ||
    state.user?.userTheme === 'lightning-pro' ||
    state.user?.userTheme === 'star-navy-orange' ||
    state.user?.userTheme === 'carbon-red-pro' ||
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

function normalizeLoadedState(
  raw: Partial<CricketSuiteState> | null | undefined,
  uid: string,
  userLabel?: string,
  serverUpdatedAtIso?: string | null
): CricketSuiteState | null {
  if (
    !uid ||
    !raw ||
    typeof raw !== 'object' ||
    !Array.isArray(raw.matches) ||
    !Array.isArray(raw.teams)
  ) {
    return null;
  }

  const base = createInitialCricketSuiteState(uid, userLabel);
  const parsedServerTs = serverUpdatedAtIso ? Date.parse(serverUpdatedAtIso) : NaN;
  const rawUpdatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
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

  return {
    ...base,
    ...raw,
    version: 2,
    uid,
    updatedAt: resolvedUpdatedAt,
    revision: rawRevision,
    lastModifiedByDevice:
      typeof raw.lastModifiedByDevice === 'string' ? raw.lastModifiedByDevice : undefined,
    user: {
      ...base.user,
      ...(raw.user || {}),
      userTheme:
        raw.user?.userTheme === 'worldcup' ||
        raw.user?.userTheme === 'lightning-pro' ||
        raw.user?.userTheme === 'star-navy-orange' ||
        raw.user?.userTheme === 'carbon-red-pro' ||
        raw.user?.userTheme === 'tata-ipl-2022'
          ? (raw.user.userTheme as OverlayThemeId)
          : 'tata-ipl-2022',
      customThemeColors: {
        ...base.user.customThemeColors,
        ...(raw.user?.customThemeColors || {}),
      },
    },
    overlay: {
      ...base.overlay,
      ...(raw.overlay || {}),
    },
    tournaments: Array.isArray(raw.tournaments) ? raw.tournaments : [],
    groups: Array.isArray(raw.groups) ? raw.groups : [],
    teams: Array.isArray(raw.teams) ? raw.teams : [],
    matches: Array.isArray(raw.matches) ? raw.matches : [],
    pointTableOverrides: Array.isArray(raw.pointTableOverrides) ? raw.pointTableOverrides : [],
    pointTableAuditLog: Array.isArray(raw.pointTableAuditLog) ? raw.pointTableAuditLog : [],
    fieldPositions:
      Array.isArray(raw.fieldPositions) && raw.fieldPositions.length > 0
        ? raw.fieldPositions
        : base.fieldPositions,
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
 * Emergency lightweight clone for `localStorage` fallback ONLY when huge base64 logos
 * exceed the 5 MB `localStorage` limit. Full logos remain intact in IndexedDB & Supabase.
 */
function stripLargeMediaForLocalFallback(state: CricketSuiteState): CricketSuiteState {
  return {
    ...state,
    user: {
      ...state.user,
      channelLogoUrl: isLargeInlineDataUrl(state.user?.channelLogoUrl)
        ? ''
        : state.user?.channelLogoUrl || '',
    },
    tournaments: state.tournaments.map((t) =>
      isLargeInlineDataUrl(t.logoUrl) ? { ...t, logoUrl: '' } : t
    ),
    teams: state.teams.map((tm) => ({
      ...tm,
      logoUrl: isLargeInlineDataUrl(tm.logoUrl) ? '' : tm.logoUrl,
      players: tm.players.map((p) =>
        isLargeInlineDataUrl(p.photoUrl) ? { ...p, photoUrl: '' } : p
      ),
    })),
    matches: state.matches.map((m) => ({ ...m, undoStack: [] })),
  };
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
      const refPlayerMap = new Map(refTm.players.map((p) => [p.id, p]));
      return {
        ...tm,
        logoUrl: tm.logoUrl || refTm.logoUrl,
        players: tm.players.map((p) => {
          if (p.photoUrl) return p;
          const refP = refPlayerMap.get(p.id);
          return refP?.photoUrl ? { ...p, photoUrl: refP.photoUrl } : p;
        }),
      };
    }),
  };
}

function getMatchProgressRank(m: CricketSuiteState['matches'][number]): number {
  const balls = (m.innings[0]?.balls.length || 0) + (m.innings[1]?.balls.length || 0);
  const completedBonus =
    m.status === 'completed' ? (m.matchCompletedConfirmed ? 10000 : 5000) : 0;
  const inn1DoneBonus = m.innings[0]?.completed ? 1000 : 0;
  return completedBonus + inn1DoneBonus + balls;
}

function mergeStatesNonDestructively(
  remote: CricketSuiteState,
  localPending: CricketSuiteState,
  uid: string
): CricketSuiteState {
  const hydratedLocal = restoreMissingMedia(localPending, remote);
  const mergedTournaments = mergeById(remote.tournaments, hydratedLocal.tournaments);
  const mergedGroups = mergeById(remote.groups, hydratedLocal.groups);
  const mergedTeams = mergeById(remote.teams, hydratedLocal.teams);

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

  return compactStateForPersistence({
    ...remote,
    ...hydratedLocal,
    version: 2,
    uid,
    revision: Math.max(getRevision(remote), getRevision(hydratedLocal)) + 1,
    updatedAt: Math.max(Date.now(), getUpdatedAt(remote) + 1),
    lastModifiedByDevice: CLIENT_DEVICE_ID,
    tournaments: mergedTournaments,
    groups: mergedGroups,
    teams: mergedTeams,
    matches: mergedMatches,
    activeTournamentId:
      hydratedLocal.activeTournamentId ||
      remote.activeTournamentId ||
      mergedTournaments[0]?.id ||
      '',
    activeMatchId:
      hydratedLocal.activeMatchId ||
      remote.activeMatchId ||
      mergedMatches[0]?.id ||
      '',
  });
}

function loadFromLocalCache(uid: string, userLabel?: string): CricketSuiteState | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getCacheStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CricketSuiteState> | null;
    return normalizeLoadedState(parsed, uid, userLabel);
  } catch {
    return null;
  }
}

function saveToLocalCache(uid: string, state: CricketSuiteState): void {
  if (typeof window === 'undefined' || !uid) return;
  const compact = compactStateForPersistence(state);
  try {
    window.localStorage.setItem(getCacheStorageKey(uid), JSON.stringify(compact));
  } catch {
    try {
      const ultraLean: CricketSuiteState = {
        ...compact,
        matches: compact.matches.map((m) => ({ ...m, undoStack: [] })),
      };
      window.localStorage.setItem(getCacheStorageKey(uid), JSON.stringify(ultraLean));
    } catch {
      // Last-resort fallback: strip huge base64 logos so matches/scores ALWAYS persist in localStorage
      try {
        const mediaLean = stripLargeMediaForLocalFallback(compact);
        window.localStorage.setItem(getCacheStorageKey(uid), JSON.stringify(mediaLean));
      } catch {
        // IndexedDB still stores the complete state with all logos
      }
    }
  }
}

interface PendingSyncRecord {
  state: CricketSuiteState;
  baseRevision: number;
  allowDestructiveReset?: boolean;
  queuedAt: number;
}

function loadPendingSync(uid: string, userLabel?: string): PendingSyncRecord | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = window.localStorage.getItem(getPendingStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingSyncRecord> | null;
    if (!parsed?.state) return null;
    const normalized = normalizeLoadedState(parsed.state, uid, userLabel);
    if (!normalized) return null;
    return {
      state: normalized,
      baseRevision:
        typeof parsed.baseRevision === 'number' && Number.isFinite(parsed.baseRevision)
          ? parsed.baseRevision
          : 0,
      allowDestructiveReset: Boolean(parsed.allowDestructiveReset),
      queuedAt:
        typeof parsed.queuedAt === 'number' && Number.isFinite(parsed.queuedAt)
          ? parsed.queuedAt
          : Date.now(),
    };
  } catch {
    return null;
  }
}

function savePendingSync(uid: string, record: PendingSyncRecord | null): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    if (record) {
      const compactRecord: PendingSyncRecord = {
        ...record,
        state: compactStateForPersistence(record.state),
      };
      window.localStorage.setItem(getPendingStorageKey(uid), JSON.stringify(compactRecord));
    } else {
      window.localStorage.removeItem(getPendingStorageKey(uid));
    }
  } catch {
    if (record) {
      try {
        const ultraLeanRecord: PendingSyncRecord = {
          ...record,
          state: {
            ...compactStateForPersistence(record.state),
            matches: record.state.matches.map((m) => ({ ...m, undoStack: [] })),
          },
        };
        window.localStorage.setItem(getPendingStorageKey(uid), JSON.stringify(ultraLeanRecord));
      } catch {
        try {
          const mediaLeanRecord: PendingSyncRecord = {
            ...record,
            state: stripLargeMediaForLocalFallback(compactStateForPersistence(record.state)),
          };
          window.localStorage.setItem(getPendingStorageKey(uid), JSON.stringify(mediaLeanRecord));
        } catch {
          // IndexedDB + pendingRecordRef still guarantee persistence and cloud sync
        }
      }
    }
  }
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
  userLabel?: string
): Promise<RemoteFetchResult> {
  const matchRowId = getSupabaseMatchId(uid);
  const legacyRowId = getLegacySupabaseMatchId(uid);
  const supabase = getSupabaseClient();

  try {
    // Single round-trip query for both direct `access_id` and any pre-existing legacy row
    const { data, error } = await supabase
      .from(SUPABASE_SCOREBOARD_TABLE)
      .select('match_id, data, updated_at')
      .in('match_id', [matchRowId, legacyRowId]);

    if (error) {
      return {
        ok: false,
        state: null,
        fromLegacyOnly: false,
        canonicalMatchId: matchRowId,
        errorMessage: error.message || 'Could not reach cloud database.',
      };
    }

    const rows = Array.isArray(data) ? data : [];
    const directRow = rows.find((r) => String(r.match_id) === matchRowId);
    const legacyRow = rows.find((r) => String(r.match_id) === legacyRowId);

    const directState = directRow
      ? normalizeLoadedState(
          directRow.data as Partial<CricketSuiteState> | undefined,
          uid,
          userLabel,
          typeof directRow.updated_at === 'string' ? directRow.updated_at : null
        )
      : null;

    const legacyState = legacyRow
      ? normalizeLoadedState(
          legacyRow.data as Partial<CricketSuiteState> | undefined,
          uid,
          userLabel,
          typeof legacyRow.updated_at === 'string' ? legacyRow.updated_at : null
        )
      : null;

    const picked = pickBestRemoteState(directState, legacyState);
    if (picked.state) {
      return {
        ok: true,
        state: picked.state,
        fromLegacyOnly: picked.fromLegacyOnly,
        canonicalMatchId: matchRowId,
      };
    }

    // Case-insensitive safety lookup (in case a record was saved with different letter casing)
    const ilikeRes = await supabase
      .from(SUPABASE_SCOREBOARD_TABLE)
      .select('match_id, data, updated_at')
      .ilike('match_id', escapeLikePattern(matchRowId));

    if (ilikeRes.error) {
      return {
        ok: false,
        state: null,
        fromLegacyOnly: false,
        canonicalMatchId: matchRowId,
        errorMessage: ilikeRes.error.message || 'Could not verify cloud data.',
      };
    }

    const ilikeRows = Array.isArray(ilikeRes.data) ? ilikeRes.data : [];
    const exactCaseInsensitive = ilikeRows.find(
      (r) => String(r.match_id || '').trim().toLowerCase() === matchRowId.toLowerCase()
    );
    if (exactCaseInsensitive?.data) {
      const normalized = normalizeLoadedState(
        exactCaseInsensitive.data as Partial<CricketSuiteState>,
        uid,
        userLabel,
        typeof exactCaseInsensitive.updated_at === 'string'
          ? exactCaseInsensitive.updated_at
          : null
      );
      return {
        ok: true,
        state: normalized,
        fromLegacyOnly: false,
        canonicalMatchId: String(exactCaseInsensitive.match_id || matchRowId),
      };
    }

    // Confirmed by cloud database: no record exists yet for this account
    return {
      ok: true,
      state: null,
      fromLegacyOnly: false,
      canonicalMatchId: matchRowId,
    };
  } catch (err) {
    return {
      ok: false,
      state: null,
      fromLegacyOnly: false,
      canonicalMatchId: matchRowId,
      errorMessage:
        err instanceof Error ? err.message : 'Network error while loading cloud data.',
    };
  }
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
export function useCricketSuiteStore(rawUid: string, userLabel?: string) {
  const uid = sanitizeUid(rawUid);
  const userLabelRef = useRef<string | undefined>(userLabel);
  userLabelRef.current = userLabel;

  const [state, setState] = useState<CricketSuiteState>(() =>
    createInitialCricketSuiteState(uid, userLabel)
  );
  const [loadStatus, setLoadStatus] = useState<WorkspaceLoadStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'pending' | 'offline'>(
    'syncing'
  );
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [hasPendingSync, setHasPendingSync] = useState<boolean>(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [firestoreStatus, setFirestoreStatus] = useState<FirestoreConnectionStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
  );
  const [lastSyncLatencyMs, setLastSyncLatencyMs] = useState<number | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [lastSyncSource, setLastSyncSource] = useState<'sse' | 'firestore' | 'both' | 'local'>('local');

  const isHydratedRef = useRef(false);
  const remoteRevisionRef = useRef(0);
  const remoteHasDataRef = useRef(false);
  const stateRef = useRef<CricketSuiteState>(state);
  stateRef.current = state;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const retryPushTimerRef = useRef<number | null>(null);
  const sseRetryTimerRef = useRef<number | null>(null);
  const fsRetryTimerRef = useRef<number | null>(null);
  const pendingRecordRef = useRef<PendingSyncRecord | null>(null);
  const isPushingRef = useRef(false);
  const needsRepushRef = useRef(false);
  const wasOfflineRef = useRef(false);

  // Automatic zero-debounce SSE real-time push queue (<50-150ms OBS/vMix fan-out)
  const sseInFlightRef = useRef(false);
  const sseQueuedCommitRef = useRef<{
    state: CricketSuiteState;
    actionId: string;
    forceReset?: boolean;
  } | null>(null);
  const sseConnectedRef = useRef(false);

  // Parallel Firestore transaction queue (runs automatically when Firebase Auth is active)
  const fsInFlightRef = useRef(false);
  const fsQueuedCommitRef = useRef<{ state: CricketSuiteState; actionId: string } | null>(null);
  const fsConnectedRef = useRef(false);
  const lastCommittedActionIdRef = useRef<string>('');

  const shouldAcceptRemoteUpdate = useCallback(
    (incoming: CricketSuiteState, current: CricketSuiteState): boolean => {
      // Ignore echo of our own exact push from this same browser tab
      if (
        incoming.lastModifiedByDevice === CLIENT_DEVICE_ID &&
        getRevision(incoming) <= getRevision(current)
      ) {
        return false;
      }

      // Never let a blank uninitialized template replace real saved data
      if (
        !hasMeaningfulUserData(incoming) &&
        hasMeaningfulUserData(current) &&
        getRevision(incoming) <= getRevision(current)
      ) {
        return false;
      }

      const incomingRev = getRevision(incoming);
      const currentRev = getRevision(current);

      // Prefer monotonic revision (immune to Mobile vs Desktop clock skew!)
      if (incomingRev > currentRev) return true;
      if (incomingRev < currentRev && currentRev > 0) return false;

      // Same revision (e.g. legacy rows without revision): only accept if strictly newer timestamp
      return getUpdatedAt(incoming) > getUpdatedAt(current);
    },
    []
  );

  const flushPendingToCloud = useCallback(
    async (explicitRecord?: PendingSyncRecord) => {
      if (!uid || !isHydratedRef.current) return;
      if (isPushingRef.current) {
        needsRepushRef.current = true;
        return;
      }

      const record =
        explicitRecord ??
        pendingRecordRef.current ??
        loadPendingSync(uid, userLabelRef.current);
      if (!record) {
        setHasPendingSync(false);
        return;
      }

      // Firebase Firestore writes require a verified Firebase Auth user
      if (!auth.currentUser || !auth.currentUser.emailVerified) {
        setSyncStatus('pending');
        setHasPendingSync(true);
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setSyncStatus('offline');
        setHasPendingSync(true);
        return;
      }

      if (retryPushTimerRef.current) {
        window.clearTimeout(retryPushTimerRef.current);
        retryPushTimerRef.current = null;
      }

      isPushingRef.current = true;
      needsRepushRef.current = false;
      const pushedRevision = getRevision(record.state);
      const pushedQueuedAt = record.queuedAt;
      setSyncStatus('syncing');

      try {
        let candidateState = compactStateForPersistence(record.state);

        // Guard 1: Never allow an accidental blank payload to wipe existing Firebase data
        // unless the user explicitly confirmed a full workspace reset.
        if (
          !record.allowDestructiveReset &&
          remoteHasDataRef.current &&
          !hasMeaningfulUserData(candidateState)
        ) {
          savePendingSync(uid, null);
          setHasPendingSync(false);
          const refreshed = await loadWorkspaceFromFirestore(uid, userLabelRef.current);
          if (refreshed.ok && refreshed.state) {
            remoteRevisionRef.current = getRevision(refreshed.state);
            remoteHasDataRef.current = hasMeaningfulUserData(refreshed.state);
            setState(refreshed.state);
            saveToLocalCache(uid, refreshed.state);
          }
          setSyncStatus('synced');
          return;
        }

        // Guard 2: Optimistic Firebase check before overwriting ONLY when recovering from
        // offline or when local baseRevision may lag another device.
        const needsPreWriteMergeCheck =
          !record.allowDestructiveReset &&
          (wasOfflineRef.current || record.baseRevision < remoteRevisionRef.current);

        if (needsPreWriteMergeCheck) {
          const check = await loadWorkspaceFromFirestore(uid, userLabelRef.current);
          if (check.ok && check.state) {
            const currentRemote = check.state;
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

        // Save directly to Firebase Firestore (`/cricketWorkspaces/{roomId}` + subcollections)
        const saveRes = await saveWorkspaceToFirestore({
          roomId: uid,
          state: candidateState,
          deviceId: CLIENT_DEVICE_ID,
          forceFullSync: Boolean(record.allowDestructiveReset),
        });

        if (!saveRes.ok) {
          setSyncStatus(saveRes.offline ? 'offline' : 'pending');
          setHasPendingSync(true);
          if (
            !saveRes.authRequired &&
            !retryPushTimerRef.current &&
            (typeof navigator === 'undefined' || navigator.onLine)
          ) {
            retryPushTimerRef.current = window.setTimeout(() => {
              retryPushTimerRef.current = null;
              void flushPendingToCloud();
            }, 3000);
          }
          return;
        }

        remoteRevisionRef.current = Math.max(
          remoteRevisionRef.current,
          getRevision(candidateState)
        );
        remoteHasDataRef.current = hasMeaningfulUserData(candidateState);
        saveToLocalCache(uid, candidateState);

        // Only clear the pending queue if no newer edit was queued while this write was in flight
        const latestPending = pendingRecordRef.current ?? loadPendingSync(uid, userLabelRef.current);
        const hasNewerPending =
          Boolean(latestPending) &&
          (getRevision(latestPending?.state) > pushedRevision ||
            (latestPending?.queuedAt ?? 0) > pushedQueuedAt);

        if (hasNewerPending) {
          needsRepushRef.current = true;
          setHasPendingSync(true);
        } else {
          pendingRecordRef.current = null;
          savePendingSync(uid, null);
          void saveWorkspaceToIndexedDB({
            uid,
            state: candidateState,
            pendingSync: false,
            baseRevision: getRevision(candidateState),
            queuedAt: 0,
            updatedAt: Date.now(),
          });
          setHasPendingSync(false);
          setIsOffline(false);
          wasOfflineRef.current = false;
          setSyncStatus('synced');
        }

        // Keep local React state aligned if a non-destructive merge occurred and no newer local edits exist
        if (!hasNewerPending && candidateState !== record.state) {
          stateRef.current = candidateState;
          setState(candidateState);
          try {
            channelRef.current?.postMessage(candidateState);
          } catch {
            // ignore
          }
        }
      } catch {
        setSyncStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'pending'
        );
        setHasPendingSync(true);
        if (!retryPushTimerRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
          retryPushTimerRef.current = window.setTimeout(() => {
            retryPushTimerRef.current = null;
            void flushPendingToCloud();
          }, 3000);
        }
      } finally {
        isPushingRef.current = false;
        if (needsRepushRef.current) {
          needsRepushRef.current = false;
          window.setTimeout(() => {
            void flushPendingToCloud();
          }, 80);
        }
      }
    },
    [uid]
  );

  const scheduleCloudPush = useCallback(
    (
      nextState: CricketSuiteState,
      baseRevision: number,
      allowDestructiveReset = false,
      immediate = false
    ) => {
      if (!uid || !isHydratedRef.current) return;

      const compactNext = compactStateForPersistence(nextState);
      const now = Date.now();
      const record: PendingSyncRecord = {
        state: compactNext,
        baseRevision,
        allowDestructiveReset,
        queuedAt: now,
      };
      pendingRecordRef.current = record;
      savePendingSync(uid, record);
      void saveWorkspaceToIndexedDB({
        uid,
        state: compactNext,
        pendingSync: true,
        baseRevision,
        allowDestructiveReset,
        queuedAt: now,
        updatedAt: now,
      });
      setHasPendingSync(true);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setSyncStatus('offline');
        return;
      }

      if (!auth.currentUser || !auth.currentUser.emailVerified) {
        setSyncStatus('pending');
        return;
      }

      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      setSyncStatus('syncing');
      if (immediate) {
        void flushPendingToCloud(record);
      } else {
        pushTimerRef.current = window.setTimeout(() => {
          pushTimerRef.current = null;
          void flushPendingToCloud();
        }, 120);
      }
    },
    [uid, flushPendingToCloud]
  );

  // Hydrate from Firebase Firestore + high-capacity IndexedDB + localStorage backup BEFORE enabling editing
  const hydrateFromCloud = useCallback(async () => {
    if (!uid) {
      setLoadStatus('error');
      setLoadError('No active Account ID found. Please sign in again.');
      return;
    }

    isHydratedRef.current = false;
    setLoadStatus('loading');
    setLoadError(null);
    setSyncStatus('syncing');

    // Wait for Firebase Auth to restore any persisted Google Sign-In session before querying Firestore
    try {
      await auth.authStateReady();
    } catch {
      // Continue safely
    }

    const idbRaw = await loadWorkspaceFromIndexedDB(uid);
    const pending = loadPendingSync(uid, userLabelRef.current);
    const cached = loadFromLocalCache(uid, userLabelRef.current);
    const idbNormalized = idbRaw?.state
      ? normalizeLoadedState(idbRaw.state, uid, userLabelRef.current)
      : null;

    type LocalCandidate = {
      state: CricketSuiteState;
      pendingSync: boolean;
      baseRevision: number;
      allowDestructiveReset?: boolean;
      hasFullMedia: boolean;
    };

    const localCandidates: LocalCandidate[] = [];
    if (idbNormalized) {
      localCandidates.push({
        state: idbNormalized,
        pendingSync: Boolean(idbRaw?.pendingSync),
        baseRevision:
          typeof idbRaw?.baseRevision === 'number' && Number.isFinite(idbRaw.baseRevision)
            ? idbRaw.baseRevision
            : 0,
        allowDestructiveReset: Boolean(idbRaw?.allowDestructiveReset),
        hasFullMedia: true,
      });
    }
    if (pending?.state) {
      localCandidates.push({
        state: pending.state,
        pendingSync: true,
        baseRevision: pending.baseRevision,
        allowDestructiveReset: pending.allowDestructiveReset,
        hasFullMedia: false,
      });
    }
    if (cached) {
      localCandidates.push({
        state: cached,
        pendingSync: false,
        baseRevision: 0,
        hasFullMedia: false,
      });
    }

    localCandidates.sort((a, b) => {
      const revDiff = getRevision(b.state) - getRevision(a.state);
      if (revDiff !== 0) return revDiff;
      if (a.pendingSync !== b.pendingSync) return a.pendingSync ? -1 : 1;
      const tsDiff = getUpdatedAt(b.state) - getUpdatedAt(a.state);
      if (tsDiff !== 0) return tsDiff;
      if (a.hasFullMedia !== b.hasFullMedia) return a.hasFullMedia ? -1 : 1;
      return 0;
    });

    const bestLocal = localCandidates[0] ?? null;

    // If user is not signed in to Firebase yet, hydrate cleanly from local IndexedDB/localStorage
    // (never block with error screen!) and automatically sync to Firebase as soon as they connect Google.
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      const initialState = bestLocal?.state
        ? compactStateForPersistence(bestLocal.state)
        : createInitialCricketSuiteState(uid, userLabelRef.current);

      isHydratedRef.current = true;
      remoteRevisionRef.current = getRevision(initialState);
      remoteHasDataRef.current = hasMeaningfulUserData(initialState);
      stateRef.current = initialState;
      setState(initialState);
      if (hasMeaningfulUserData(initialState)) {
        pendingRecordRef.current = {
          state: initialState,
          baseRevision: bestLocal?.baseRevision ?? 0,
          allowDestructiveReset: bestLocal?.allowDestructiveReset,
          queuedAt: Date.now(),
        };
        setHasPendingSync(true);
      } else {
        setHasPendingSync(false);
      }
      setIsOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
      setSyncStatus('pending');
      setLoadStatus('ready');
      return;
    }

    const result = await loadWorkspaceFromFirestore(uid, userLabelRef.current);

    if (!result.ok) {
      if (bestLocal && (bestLocal.pendingSync || hasMeaningfulUserData(bestLocal.state))) {
        const offlineState = compactStateForPersistence(bestLocal.state);
        isHydratedRef.current = true;
        remoteRevisionRef.current = bestLocal.pendingSync
          ? bestLocal.baseRevision
          : getRevision(offlineState);
        remoteHasDataRef.current = hasMeaningfulUserData(offlineState);
        stateRef.current = offlineState;
        setState(offlineState);
        if (bestLocal.pendingSync) {
          pendingRecordRef.current = {
            state: offlineState,
            baseRevision: bestLocal.baseRevision,
            allowDestructiveReset: bestLocal.allowDestructiveReset,
            queuedAt: Date.now(),
          };
          setHasPendingSync(true);
        }
        setIsOffline(Boolean(result.offline));
        setSyncStatus(result.offline ? 'offline' : 'pending');
        setLoadStatus('offline-cache');
        setLoadError(result.error || 'Offline — showing saved local data.');
        return;
      }

      if (result.offline) {
        const fallbackBlank = createInitialCricketSuiteState(uid, userLabelRef.current);
        isHydratedRef.current = true;
        stateRef.current = fallbackBlank;
        setState(fallbackBlank);
        setIsOffline(true);
        setSyncStatus('offline');
        setLoadStatus('offline-cache');
        setLoadError(result.error || 'Offline — new matches will sync to Firebase when online.');
        return;
      }

      setIsOffline(true);
      setSyncStatus('offline');
      setLoadStatus('error');
      setLoadError(
        result.error ||
          'Unable to connect to Firebase Firestore right now. Please check your connection and retry.'
      );
      return;
    }

    // Firebase Firestore fetch succeeded!
    setIsOffline(false);

    if (result.state) {
      let resolvedState = compactStateForPersistence(result.state);
      const remoteRev = getRevision(result.state);
      remoteRevisionRef.current = remoteRev;
      remoteHasDataRef.current = hasMeaningfulUserData(result.state);

      // Reconcile IndexedDB + localStorage pending/cache against Firebase so refreshing
      // right after creating, scoring, or completing a match NEVER drops any match!
      const localIsNewer =
        Boolean(bestLocal) &&
        hasMeaningfulUserData(bestLocal.state) &&
        (bestLocal.pendingSync ||
          getRevision(bestLocal.state) > remoteRev ||
          (getRevision(bestLocal.state) === remoteRev &&
            getUpdatedAt(bestLocal.state) > getUpdatedAt(result.state)));

      if (bestLocal && localIsNewer) {
        const isStrictLocalDescendant =
          bestLocal.pendingSync &&
          bestLocal.baseRevision > 0 &&
          remoteRev <= bestLocal.baseRevision;

        if (isStrictLocalDescendant) {
          const restored = restoreMissingMedia(bestLocal.state, result.state);
          resolvedState = compactStateForPersistence({
            ...restored,
            revision: Math.max(remoteRev, getRevision(restored)) + 1,
            updatedAt: Math.max(Date.now(), getUpdatedAt(result.state) + 1),
            lastModifiedByDevice: CLIENT_DEVICE_ID,
          });
        } else {
          resolvedState = mergeStatesNonDestructively(result.state, bestLocal.state, uid);
        }

        const mergedRecord: PendingSyncRecord = {
          state: resolvedState,
          baseRevision: remoteRev,
          allowDestructiveReset: bestLocal.allowDestructiveReset,
          queuedAt: Date.now(),
        };
        pendingRecordRef.current = mergedRecord;
        savePendingSync(uid, mergedRecord);
        saveToLocalCache(uid, resolvedState);
        void saveWorkspaceToIndexedDB({
          uid,
          state: resolvedState,
          pendingSync: true,
          baseRevision: remoteRev,
          allowDestructiveReset: bestLocal.allowDestructiveReset,
          queuedAt: mergedRecord.queuedAt,
          updatedAt: Date.now(),
        });
        isHydratedRef.current = true;
        stateRef.current = resolvedState;
        setState(resolvedState);
        setLoadStatus('ready');
        setHasPendingSync(true);
        void flushPendingToCloud(mergedRecord);
        return;
      }

      isHydratedRef.current = true;
      stateRef.current = resolvedState;
      setState(resolvedState);
      saveToLocalCache(uid, resolvedState);
      void saveWorkspaceToIndexedDB({
        uid,
        state: resolvedState,
        pendingSync: false,
        baseRevision: getRevision(resolvedState),
        queuedAt: 0,
        updatedAt: Date.now(),
      });
      setLoadStatus('ready');
      setHasPendingSync(false);
      setSyncStatus('synced');
      return;
    }

    // Firebase Firestore confirmed NO saved workspace exists yet for this account.
    // 1. Recover from IndexedDB / localStorage if user already has matches/teams on this device!
    if (bestLocal && hasMeaningfulUserData(bestLocal.state)) {
      const compactedRecovery = compactStateForPersistence(bestLocal.state);
      const recoveryRecord: PendingSyncRecord = {
        state: compactedRecovery,
        baseRevision: 0,
        queuedAt: Date.now(),
      };
      pendingRecordRef.current = recoveryRecord;
      savePendingSync(uid, recoveryRecord);
      saveToLocalCache(uid, compactedRecovery);
      void saveWorkspaceToIndexedDB({
        uid,
        state: compactedRecovery,
        pendingSync: true,
        baseRevision: 0,
        queuedAt: recoveryRecord.queuedAt,
        updatedAt: Date.now(),
      });
      isHydratedRef.current = true;
      remoteRevisionRef.current = 0;
      remoteHasDataRef.current = false;
      stateRef.current = compactedRecovery;
      setState(compactedRecovery);
      setLoadStatus('ready');
      void flushPendingToCloud(recoveryRecord);
      return;
    }

    // 2. One-time silent read-only migration from legacy Supabase if readable (ZERO Supabase writes)
    try {
      const legacy = await fetchLegacySupabaseReadOnly(uid, userLabelRef.current);
      if (legacy.ok && legacy.state && hasMeaningfulUserData(legacy.state)) {
        const migrated = compactStateForPersistence({
          ...legacy.state,
          revision: Math.max(1, getRevision(legacy.state)),
          updatedAt: Math.max(Date.now(), getUpdatedAt(legacy.state)),
          lastModifiedByDevice: CLIENT_DEVICE_ID,
        });
        const migrationRecord: PendingSyncRecord = {
          state: migrated,
          baseRevision: 0,
          queuedAt: Date.now(),
        };
        pendingRecordRef.current = migrationRecord;
        savePendingSync(uid, migrationRecord);
        saveToLocalCache(uid, migrated);
        void saveWorkspaceToIndexedDB({
          uid,
          state: migrated,
          pendingSync: true,
          baseRevision: 0,
          queuedAt: migrationRecord.queuedAt,
          updatedAt: Date.now(),
        });
        isHydratedRef.current = true;
        remoteRevisionRef.current = 0;
        remoteHasDataRef.current = false;
        stateRef.current = migrated;
        setState(migrated);
        setLoadStatus('ready');
        void flushPendingToCloud(migrationRecord);
        return;
      }
    } catch {
      // Ignore legacy Supabase read failures completely
    }

    const freshBlank = createInitialCricketSuiteState(uid, userLabelRef.current);
    isHydratedRef.current = true;
    remoteRevisionRef.current = 0;
    remoteHasDataRef.current = false;
    stateRef.current = freshBlank;
    setState(freshBlank);
    setLoadStatus('ready');
    setHasPendingSync(false);
    setSyncStatus('synced');
  }, [uid, flushPendingToCloud]);

  // Run initial cloud hydration whenever authenticated `uid` changes
  useEffect(() => {
    void hydrateFromCloud();
    return () => {
      isHydratedRef.current = false;
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (retryPushTimerRef.current) {
        window.clearTimeout(retryPushTimerRef.current);
        retryPushTimerRef.current = null;
      }
      if (sseRetryTimerRef.current) {
        window.clearTimeout(sseRetryTimerRef.current);
        sseRetryTimerRef.current = null;
      }
      if (fsRetryTimerRef.current) {
        window.clearTimeout(fsRetryTimerRef.current);
        fsRetryTimerRef.current = null;
      }
    };
  }, [hydrateFromCloud]);

  // Automatic zero-debounce push to Express Real-Time SSE Hub (works without popups on all devices!)
  const flushRealtimeQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (sseInFlightRef.current) return;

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
    setFirestoreStatus('syncing');

    let succeeded = false;
    try {
      const res = await pushRealtimeScoreboardUpdate({
        roomId: uid,
        state: nextItem.state,
        actionId: nextItem.actionId,
        deviceId: CLIENT_DEVICE_ID,
        forceReset: nextItem.forceReset,
      });

      if (res.ok) {
        succeeded = true;
        lastCommittedActionIdRef.current = nextItem.actionId;
        sseConnectedRef.current = true;
        setLastSyncedAt(res.updatedAt ?? Date.now());
        setLastSyncSource(fsConnectedRef.current ? 'both' : 'sse');
        if (typeof res.latencyMs === 'number') {
          setLastSyncLatencyMs(res.latencyMs);
        }
        if (!sseQueuedCommitRef.current) {
          setFirestoreStatus('connected');
        }
      } else if (res.offline) {
        if (!sseQueuedCommitRef.current) {
          sseQueuedCommitRef.current = nextItem;
        }
        sseConnectedRef.current = false;
        setFirestoreStatus('offline');
      } else {
        if (!sseQueuedCommitRef.current) {
          sseQueuedCommitRef.current = nextItem;
        }
        sseConnectedRef.current = false;
        setFirestoreStatus(fsConnectedRef.current ? 'connected' : 'reconnecting');
        sseRetryTimerRef.current = window.setTimeout(() => {
          sseRetryTimerRef.current = null;
          if (sseQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
            void flushRealtimeQueue();
          }
        }, 1200);
      }
    } finally {
      sseInFlightRef.current = false;
      // Always drain newly queued score updates immediately after a successful push
      if (
        succeeded &&
        sseQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        void flushRealtimeQueue();
      }
    }
  }, [uid]);

  // Parallel Firestore atomic batch queue (writes both /liveScoreboards/{ROOM} and /matches/{matchId})
  const flushFirestoreQueue = useCallback(async () => {
    if (!uid || !isHydratedRef.current) return;
    if (fsInFlightRef.current) return;

    const currentAuthUser = auth.currentUser;
    if (!currentAuthUser || !currentAuthUser.emailVerified) {
      return;
    }

    const nextItem = fsQueuedCommitRef.current;
    if (!nextItem) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    if (fsRetryTimerRef.current) {
      window.clearTimeout(fsRetryTimerRef.current);
      fsRetryTimerRef.current = null;
    }

    fsQueuedCommitRef.current = null;
    fsInFlightRef.current = true;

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
        fsConnectedRef.current = true;
        setLastSyncedAt(Date.now());
        setLastSyncSource(sseConnectedRef.current ? 'both' : 'firestore');
        if (typeof res.committedRevision === 'number') {
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, res.committedRevision);
        }
        if (typeof res.latencyMs === 'number' && !sseConnectedRef.current) {
          setLastSyncLatencyMs(res.latencyMs);
        }
        if (!sseQueuedCommitRef.current && !fsQueuedCommitRef.current) {
          setFirestoreStatus('connected');
        }
      } else if (res.offline) {
        if (!fsQueuedCommitRef.current) {
          fsQueuedCommitRef.current = nextItem;
        }
        fsConnectedRef.current = false;
      } else if (!res.permissionDenied) {
        if (!fsQueuedCommitRef.current) {
          fsQueuedCommitRef.current = nextItem;
        }
        fsConnectedRef.current = false;
        fsRetryTimerRef.current = window.setTimeout(() => {
          fsRetryTimerRef.current = null;
          if (fsQueuedCommitRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
            void flushFirestoreQueue();
          }
        }, 1800);
      } else {
        fsConnectedRef.current = false;
      }
    } finally {
      fsInFlightRef.current = false;
      if (
        succeeded &&
        fsQueuedCommitRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        void flushFirestoreQueue();
      }
    }
  }, [uid]);

  const enqueueLiveCommit = useCallback(
    (nextState: CricketSuiteState, actionId: string, forceReset = false) => {
      if (!uid || !isHydratedRef.current) return;
      // 1. Primary automatic zero-debounce SSE live fan-out
      sseQueuedCommitRef.current = { state: nextState, actionId, forceReset };
      void flushRealtimeQueue();
      // 2. Parallel Firebase Firestore atomic live batch (when signed into Firebase Auth)
      if (auth.currentUser?.emailVerified) {
        fsQueuedCommitRef.current = { state: nextState, actionId };
        void flushFirestoreQueue();
      }
    },
    [uid, flushRealtimeQueue, flushFirestoreQueue]
  );

  // Track Firebase Auth state: when user signs in, automatically hydrate & merge Firebase workspace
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
        void hydrateFromCloud();
      } else if (
        user &&
        user.emailVerified &&
        uid &&
        isHydratedRef.current &&
        stateRef.current.matches.length > 0
      ) {
        fsQueuedCommitRef.current = {
          state: stateRef.current,
          actionId: generateActionId('fs_init'),
        };
        void flushFirestoreQueue();
      }
    });
    return unsubscribe;
  }, [uid, hydrateFromCloud, flushFirestoreQueue]);

  // Immediately push hydrated state to the live SSE + Firestore hub on load so open OBS/vMix overlays sync instantly
  useEffect(() => {
    if ((loadStatus === 'ready' || loadStatus === 'offline-cache') && uid && isHydratedRef.current) {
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
        fsQueuedCommitRef.current = {
          state: stateRef.current,
          actionId: generateActionId('connect'),
        };
        void flushFirestoreQueue();
      }
      return { ok: true as const, user };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Google Sign-In was cancelled.',
      };
    }
  }, [uid, hydrateFromCloud, flushFirestoreQueue]);

  const disconnectFirebaseLive = useCallback(async () => {
    await signOutFirebaseAuth();
    clearWorkspaceSyncCache(uid);
    clearLiveFirestoreCache(uid);
    fsConnectedRef.current = false;
  }, [uid]);

  // Automatic real-time SSE listener for multi-device scorer sync (Mobile <-> Desktop)
  useEffect(() => {
    if (!uid) return;
    let mounted = true;

    const unsubscribeStream = subscribeRealtimeScoreboardStream({
      roomId: uid,
      onStatusChange: (status) => {
        if (!mounted) return;
        sseConnectedRef.current = status === 'connected';
        if (status === 'connected') {
          setFirestoreStatus(sseInFlightRef.current ? 'syncing' : 'connected');
          // Flush any queued update immediately upon reconnect
          if (sseQueuedCommitRef.current) {
            void flushRealtimeQueue();
          }
        } else {
          setFirestoreStatus(status);
        }
      },
      onSnapshot: (snap) => {
        if (!mounted || !isHydratedRef.current) return;
        if (
          snap.deviceId === CLIENT_DEVICE_ID &&
          (snap.actionId === lastCommittedActionIdRef.current ||
            snap.revision <= getRevision(stateRef.current))
        ) {
          return;
        }
        setState((prev) => {
          const currentRev = getRevision(prev);
          if (snap.revision <= currentRev && snap.deviceId === CLIENT_DEVICE_ID) {
            return prev;
          }
          if (snap.revision < currentRev && currentRev > 0) {
            return prev;
          }
          const merged = applyCompactLiveSnapshotToSuiteState(prev, snap, uid);
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(merged));
          remoteHasDataRef.current =
            remoteHasDataRef.current || hasMeaningfulUserData(merged);
          saveToLocalCache(uid, merged);
          try {
            channelRef.current?.postMessage(merged);
          } catch {
            // ignore
          }
          return merged;
        });
      },
    });

    // Also keep single-document Firebase Cloud Firestore listener active in parallel
    const unsubscribeFirestore = subscribeLiveScoreboardDoc({
      roomId: uid,
      onStatusChange: (status) => {
        if (!mounted) return;
        fsConnectedRef.current = status === 'connected' && Boolean(auth.currentUser?.emailVerified);
      },
      onData: ({ doc: liveDoc }) => {
        if (!mounted || !isHydratedRef.current) return;
        if (
          liveDoc.deviceId === CLIENT_DEVICE_ID &&
          (liveDoc.lastActionId === lastCommittedActionIdRef.current ||
            liveDoc.revision <= getRevision(stateRef.current))
        ) {
          return;
        }
        setState((prev) => {
          const currentRev = getRevision(prev);
          if (liveDoc.revision <= currentRev && liveDoc.deviceId === CLIENT_DEVICE_ID) {
            return prev;
          }
          if (liveDoc.revision < currentRev && currentRev > 0) {
            return prev;
          }
          const merged = applyLiveDocToSuiteState(prev, liveDoc, uid);
          remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(merged));
          remoteHasDataRef.current =
            remoteHasDataRef.current || hasMeaningfulUserData(merged);
          saveToLocalCache(uid, merged);
          try {
            channelRef.current?.postMessage(merged);
          } catch {
            // ignore
          }
          return merged;
        });
      },
    });

    return () => {
      mounted = false;
      unsubscribeStream();
      unsubscribeFirestore();
    };
  }, [uid, flushRealtimeQueue]);

  // Same-browser instant cross-tab sync (Dashboard <-> /overlay?id=<access_id>)
  useEffect(() => {
    if (!uid || typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`${CHANNEL_PREFIX}${uid.toUpperCase()}`);
    channelRef.current = ch;

    ch.onmessage = (evt) => {
      if (!isHydratedRef.current) return;
      const incoming = normalizeLoadedState(
        evt.data as Partial<CricketSuiteState> | undefined,
        uid,
        userLabelRef.current
      );
      if (!incoming) return;
      setState((prev) => {
        if (!shouldAcceptRemoteUpdate(incoming, prev)) return prev;
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(incoming));
        remoteHasDataRef.current =
          remoteHasDataRef.current || hasMeaningfulUserData(incoming);
        saveToLocalCache(uid, incoming);
        return incoming;
      });
    };

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [uid, shouldAcceptRemoteUpdate]);

  // Firebase Firestore multi-device workspace sync + reconnect resync (ZERO Supabase calls)
  useEffect(() => {
    if (!uid) return;
    let mounted = true;

    const applyIncomingRemote = (
      rawPayload: Partial<CricketSuiteState> | null | undefined
    ) => {
      if (!mounted || !isHydratedRef.current) return;
      const incoming = normalizeLoadedState(
        rawPayload,
        uid,
        userLabelRef.current
      );
      if (!incoming) return;

      const activePending =
        pendingRecordRef.current ?? loadPendingSync(uid, userLabelRef.current);

      setState((prev) => {
        if (activePending) {
          if (
            incoming.lastModifiedByDevice === CLIENT_DEVICE_ID ||
            getRevision(incoming) <= getRevision(prev)
          ) {
            return prev;
          }
          const merged = mergeStatesNonDestructively(incoming, prev, uid);
          const mergedRecord: PendingSyncRecord = {
            state: merged,
            baseRevision: getRevision(incoming),
            queuedAt: Date.now(),
          };
          pendingRecordRef.current = mergedRecord;
          savePendingSync(uid, mergedRecord);
          saveToLocalCache(uid, merged);
          void flushPendingToCloud(mergedRecord);
          return merged;
        }

        if (!shouldAcceptRemoteUpdate(incoming, prev)) return prev;
        remoteRevisionRef.current = Math.max(remoteRevisionRef.current, getRevision(incoming));
        remoteHasDataRef.current =
          remoteHasDataRef.current || hasMeaningfulUserData(incoming);
        saveToLocalCache(uid, incoming);
        try {
          channelRef.current?.postMessage(incoming);
        } catch {
          // ignore
        }
        return incoming;
      });
      if (!activePending) {
        setSyncStatus('synced');
        setIsOffline(false);
      }
    };

    const pullLatestFromCloud = async () => {
      if (!mounted || !isHydratedRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!auth.currentUser || !auth.currentUser.emailVerified) return;

      if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
        await flushPendingToCloud();
        return;
      }

      const res = await loadWorkspaceFromFirestore(uid, userLabelRef.current);
      if (!mounted || !res.ok || !res.state) return;
      applyIncomingRemote(res.state);
    };

    // Listen to Firebase `/cricketWorkspaces/{roomId}` revision updates for cross-device sync
    const unsubscribeWorkspace = firebaseUser?.emailVerified
      ? subscribeWorkspaceRevision({
          roomId: uid,
          onRemoteChange: ({ revision, deviceId }) => {
            if (!mounted || !isHydratedRef.current) return;
            if (deviceId === CLIENT_DEVICE_ID) return;
            if (revision > getRevision(stateRef.current)) {
              void pullLatestFromCloud();
            }
          },
        })
      : () => {};

    const onOnline = () => {
      setIsOffline(false);
      wasOfflineRef.current = true;
      setFirestoreStatus('reconnecting');
      if (sseQueuedCommitRef.current) {
        void flushRealtimeQueue();
      } else if (isHydratedRef.current) {
        enqueueLiveCommit(stateRef.current, generateActionId('reconnect'));
      }
      if (auth.currentUser?.emailVerified && fsQueuedCommitRef.current) {
        void flushFirestoreQueue();
      }
      if (!isHydratedRef.current) {
        void hydrateFromCloud();
      } else if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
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
      fsConnectedRef.current = false;
      setFirestoreStatus('offline');
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (pushTimerRef.current) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
          void flushPendingToCloud();
        }
        if (sseQueuedCommitRef.current) {
          void flushRealtimeQueue();
        }
        if (fsQueuedCommitRef.current) {
          void flushFirestoreQueue();
        }
      } else if (document.visibilityState === 'visible') {
        if (sseQueuedCommitRef.current) {
          void flushRealtimeQueue();
        } else if (!sseConnectedRef.current && !fsConnectedRef.current) {
          void pullLatestFromCloud();
        }
        if (fsQueuedCommitRef.current) {
          void flushFirestoreQueue();
        }
      }
    };

    const onWindowFocus = () => {
      if (!sseConnectedRef.current && !fsConnectedRef.current) {
        void pullLatestFromCloud();
      }
    };

    const onPageHide = () => {
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
        void flushPendingToCloud();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      unsubscribeWorkspace();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    uid,
    firebaseUser,
    shouldAcceptRemoteUpdate,
    flushPendingToCloud,
    hydrateFromCloud,
    flushRealtimeQueue,
    flushFirestoreQueue,
    enqueueLiveCommit,
  ]);

  // Optimistic local UI update + instant zero-debounce SSE live push + IndexedDB & cloud save
  const updateState = useCallback(
    (
      updater: (prev: CricketSuiteState) => CricketSuiteState,
      options?: { actionId?: string }
    ) => {
      if (!uid || !isHydratedRef.current) return;

      const prev = stateRef.current;
      const nextRaw = updater(prev);
      if (nextRaw === prev) return;

      const baseRev = Math.max(remoteRevisionRef.current, getRevision(prev));
      const actionId = options?.actionId || generateActionId('upd');
      const nextRevision = baseRev + 1;
      const next: CricketSuiteState = compactStateForPersistence({
        ...nextRaw,
        version: 2,
        uid,
        revision: nextRevision,
        updatedAt: Date.now(),
        lastModifiedByDevice: CLIENT_DEVICE_ID,
      });

      const matchCompletionChanged = next.matches.some((nm) => {
        const pm = prev.matches.find((m) => m.id === nm.id);
        if (!pm) return true;
        return (
          nm.status !== pm.status ||
          Boolean(nm.matchCompletedConfirmed) !== Boolean(pm.matchCompletedConfirmed) ||
          Boolean(nm.innings[0]?.completed) !== Boolean(pm.innings[0]?.completed) ||
          Boolean(nm.innings[1]?.completed) !== Boolean(pm.innings[1]?.completed)
        );
      });

      const isImmediateFlush =
        next.matches.length !== prev.matches.length ||
        next.tournaments.length !== prev.tournaments.length ||
        next.teams.length !== prev.teams.length ||
        next.activeMatchId !== prev.activeMatchId ||
        matchCompletionChanged;

      // Update ref & React state synchronously so back-to-back calls see the latest state immediately
      stateRef.current = next;
      setState(next);

      saveToLocalCache(uid, next);
      try {
        channelRef.current?.postMessage(next);
      } catch {
        // Ignore closed channel
      }
      // Immediate automatic zero-debounce real-time push (SSE + optional Firestore)
      enqueueLiveCommit(next, actionId, false);
      // Immediate cloud + IndexedDB persistence on match create/complete/delete so refresh NEVER loses matches
      scheduleCloudPush(next, baseRev, false, isImmediateFlush);
    },
    [uid, enqueueLiveCommit, scheduleCloudPush]
  );

  // Explicit user-confirmed full workspace reset (never triggered automatically on login)
  const resetAllData = useCallback(() => {
    if (!uid || !isHydratedRef.current) return;
    const baseRev = Math.max(remoteRevisionRef.current, getRevision(stateRef.current));
    const freshBase = createInitialCricketSuiteState(uid, userLabelRef.current);
    const fresh: CricketSuiteState = {
      ...freshBase,
      revision: baseRev + 1,
      updatedAt: Date.now(),
      lastModifiedByDevice: CLIENT_DEVICE_ID,
    };
    stateRef.current = fresh;
    setState(fresh);
    saveToLocalCache(uid, fresh);
    try {
      channelRef.current?.postMessage(fresh);
    } catch {
      // ignore
    }
    enqueueLiveCommit(fresh, generateActionId('reset'), true);
    scheduleCloudPush(fresh, baseRev, true, true);
  }, [uid, enqueueLiveCommit, scheduleCloudPush]);

  const syncNow = useCallback(() => {
    if (uid && isHydratedRef.current) {
      enqueueLiveCommit(stateRef.current, generateActionId('sync'), false);
    }
    if (!isHydratedRef.current) {
      void hydrateFromCloud();
      return;
    }
    if (pendingRecordRef.current || loadPendingSync(uid, userLabelRef.current)) {
      void flushPendingToCloud();
    } else {
      void hydrateFromCloud();
    }
  }, [uid, hydrateFromCloud, flushPendingToCloud, enqueueLiveCommit]);

  return {
    uid,
    canonicalRoomId: sanitizeLiveRoomId(uid),
    state,
    loadStatus,
    loadError,
    isHydrated: loadStatus === 'ready' || loadStatus === 'offline-cache',
    syncStatus,
    isOffline,
    hasPendingSync,
    firebaseUser,
    firestoreStatus,
    lastSyncLatencyMs,
    lastSyncedAt,
    lastSyncSource,
    connectFirebaseLive,
    disconnectFirebaseLive,
    updateState,
    resetDemoData: resetAllData,
    retryLoad: hydrateFromCloud,
    syncNow,
  };
}

/**
 * Public real-time listener for `/overlay?id=<access_id>` (also supports `?uid=<access_id>&match=<matchId>`).
 * Works WITHOUT login inside vMix / OBS Studio and stays 100% transparent when no id or no data exists.
 *
 * Dual real-time transport:
 * 1. Express SSE Hub (`/api/live-sync/:ROOM/stream`) with 30s heartbeat watchdog + `/latest` reconciliation
 * 2. Firebase Cloud Firestore single-document `onSnapshot` (`/liveScoreboards/{ROOM}` or `/matches/{matchId}`)
 * 3. Instant same-browser BroadcastChannel + localStorage fallback
 */
export function useCricketOverlayListener(rawUid: string, rawMatchId?: string) {
  const requestedUid = sanitizeUid(rawUid);
  const canonicalRoomId = requestedUid ? sanitizeLiveRoomId(requestedUid) : '';
  const requestedMatchId = rawMatchId ? sanitizeUid(rawMatchId) : undefined;
  const [state, setState] = useState<CricketSuiteState | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<FirestoreConnectionStatus>('reconnecting');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [lastSyncSource, setLastSyncSource] = useState<'sse' | 'firestore' | 'local' | 'none'>('none');
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number | null>(null);

  const lastAppliedActionIdRef = useRef<string>('');
  const firestoreActiveRef = useRef(false);

  useEffect(() => {
    if (!canonicalRoomId) {
      setState(null);
      setLastUpdatedAt(null);
      setLastSyncSource('none');
      return;
    }

    let mounted = true;
    firestoreActiveRef.current = false;
    let sseStreamConnected = false;

    const shouldAcceptOverlayUpdate = (
      prev: CricketSuiteState | null,
      meta: {
        revision: number;
        updatedAt: number;
        deviceId?: string;
        actionId?: string;
        activeMatchId?: string;
        forceReset?: boolean;
      }
    ): { accept: boolean; allowRevisionAdopt: boolean } => {
      if (!prev) return { accept: true, allowRevisionAdopt: true };
      if (meta.actionId && meta.actionId === lastAppliedActionIdRef.current) {
        return { accept: false, allowRevisionAdopt: false };
      }
      if (meta.forceReset) {
        return { accept: true, allowRevisionAdopt: true };
      }
      if (meta.activeMatchId && meta.activeMatchId !== prev.activeMatchId) {
        return { accept: true, allowRevisionAdopt: true };
      }
      const prevRev = getRevision(prev);
      if (meta.revision > prevRev) {
        return { accept: true, allowRevisionAdopt: false };
      }
      // Cross-device handoff (e.g., mobile starts scoring while vMix had older high revision cached)
      const prevUpdatedAt = getUpdatedAt(prev);
      if (
        meta.deviceId &&
        meta.deviceId !== prev.lastModifiedByDevice &&
        meta.updatedAt > prevUpdatedAt
      ) {
        return { accept: true, allowRevisionAdopt: true };
      }
      // Same revision but new actionId with >= timestamp (e.g., rapid toggle or reconnect replay)
      if (
        meta.revision === prevRev &&
        meta.actionId &&
        meta.actionId !== lastAppliedActionIdRef.current &&
        meta.updatedAt >= prevUpdatedAt
      ) {
        return { accept: true, allowRevisionAdopt: false };
      }
      return { accept: false, allowRevisionAdopt: false };
    };

    const applySseSnapshot = (snap: Parameters<typeof applyCompactLiveSnapshotToSuiteState>[1]) => {
      if (!mounted) return;
      let applied = false;
      setState((prev) => {
        const decision = shouldAcceptOverlayUpdate(prev, {
          revision: snap.revision || 1,
          updatedAt: snap.updatedAt || Date.now(),
          deviceId: snap.deviceId,
          actionId: snap.actionId,
          activeMatchId: snap.activeMatchId,
          forceReset: snap.forceReset,
        });
        if (!decision.accept) return prev;
        applied = true;
        if (snap.actionId) lastAppliedActionIdRef.current = snap.actionId;
        return applyCompactLiveSnapshotToSuiteState(prev, snap, canonicalRoomId, {
          allowRevisionAdopt: decision.allowRevisionAdopt,
        });
      });
      if (applied) {
        setLastUpdatedAt(snap.updatedAt || Date.now());
        setLastSyncSource('sse');
      }
    };

    // Show cached copy immediately if available on same browser (zero blank frame)
    const cached =
      loadFromLocalCache(canonicalRoomId) ?? loadFromLocalCache(requestedUid);
    if (cached) {
      setState((prev) => prev ?? cached);
      if (cached.updatedAt) {
        setLastUpdatedAt(cached.updatedAt);
        setLastSyncSource('local');
      }
    }

    // 1. PRIMARY: Automatic Express Real-Time SSE Stream (<50ms push to OBS / vMix, zero auth!)
    const unsubscribeSse = subscribeRealtimeScoreboardStream({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onStatusChange: (status) => {
        if (!mounted) return;
        sseStreamConnected = status === 'connected';
        if (status === 'connected' || !firestoreActiveRef.current) {
          setConnectionStatus(status);
        }
      },
      onHeartbeat: (ts) => {
        if (!mounted) return;
        setLastHeartbeatAt(ts);
      },
      onSnapshot: (snap) => {
        if (!mounted) return;
        sseStreamConnected = true;
        setConnectionStatus('connected');
        applySseSnapshot(snap);
      },
    });

    // Immediate latest SSE snapshot check for sub-50ms cold start
    void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
      if (!mounted || !snap) return;
      applySseSnapshot(snap);
    });

    // 2. PARALLEL: Firebase Cloud Firestore single-document `onSnapshot` listener
    const unsubscribeFirestore = subscribeLiveScoreboardDoc({
      roomId: canonicalRoomId,
      matchId: requestedMatchId,
      onStatusChange: (status) => {
        if (!mounted) return;
        firestoreActiveRef.current = status === 'connected';
        if (status === 'connected' || !sseStreamConnected) {
          setConnectionStatus(status);
        }
      },
      onData: ({ doc: liveDoc }) => {
        if (!mounted) return;
        firestoreActiveRef.current = true;
        setConnectionStatus('connected');
        const docUpdatedAt =
          liveDoc.updatedAt &&
          typeof (liveDoc.updatedAt as { toMillis?: () => number }).toMillis === 'function'
            ? (liveDoc.updatedAt as { toMillis: () => number }).toMillis()
            : Date.now();
        const docActiveMatchId =
          'activeMatchId' in liveDoc && liveDoc.activeMatchId
            ? liveDoc.activeMatchId
            : liveDoc.matchState?.id;
        let applied = false;
        setState((prev) => {
          const decision = shouldAcceptOverlayUpdate(prev, {
            revision: liveDoc.revision || 1,
            updatedAt: docUpdatedAt,
            deviceId: liveDoc.deviceId,
            actionId: liveDoc.lastActionId,
            activeMatchId: docActiveMatchId,
          });
          if (!decision.accept) return prev;
          applied = true;
          if (liveDoc.lastActionId) lastAppliedActionIdRef.current = liveDoc.lastActionId;
          return applyLiveDocToSuiteState(prev, liveDoc, canonicalRoomId, {
            allowRevisionAdopt: decision.allowRevisionAdopt,
          });
        });
        if (applied) {
          setLastUpdatedAt(docUpdatedAt);
          setLastSyncSource('firestore');
        }
      },
    });

    // 3. INSTANT SAME-BROWSER CHANNEL (0ms when scorer & preview are in same browser)
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(`${CHANNEL_PREFIX}${canonicalRoomId}`);
      ch.onmessage = (evt) => {
        const incoming = normalizeLoadedState(
          evt.data as Partial<CricketSuiteState> | undefined,
          canonicalRoomId
        );
        if (!incoming) return;
        setState((prev) => {
          const decision = shouldAcceptOverlayUpdate(prev, {
            revision: getRevision(incoming),
            updatedAt: getUpdatedAt(incoming) || Date.now(),
            deviceId: incoming.lastModifiedByDevice,
            activeMatchId: incoming.activeMatchId,
          });
          if (!decision.accept) return prev;
          return incoming;
        });
        setLastUpdatedAt(incoming.updatedAt || Date.now());
        setLastSyncSource('local');
      };
    }

    const onStorage = (evt: StorageEvent) => {
      if (
        evt.key !== getCacheStorageKey(canonicalRoomId) &&
        evt.key !== getCacheStorageKey(requestedUid)
      ) {
        return;
      }
      if (!evt.newValue) return;
      try {
        const parsed = normalizeLoadedState(
          JSON.parse(evt.newValue) as Partial<CricketSuiteState>,
          canonicalRoomId
        );
        if (parsed) {
          setState((prev) => {
            if (!prev || getRevision(parsed) >= getRevision(prev)) return parsed;
            return prev;
          });
          setLastUpdatedAt(parsed.updatedAt || Date.now());
          setLastSyncSource('local');
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('storage', onStorage);

    // 4. Safety fallback resync (ONLY runs when neither SSE nor Firestore reports connected)
    const fallbackTimer = window.setInterval(() => {
      if (!mounted) return;
      if (sseStreamConnected || firestoreActiveRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
        if (!mounted || !snap) return;
        applySseSnapshot(snap);
      });
    }, 10_000);

    // 5. Online / Visibility reconnect hooks
    const onOnline = () => {
      setConnectionStatus('reconnecting');
      void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
        if (!mounted || !snap) return;
        applySseSnapshot(snap);
      });
    };
    const onOffline = () => {
      setConnectionStatus('offline');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchLatestRealtimeSnapshot(canonicalRoomId, requestedMatchId).then((snap) => {
          if (!mounted || !snap) return;
          applySseSnapshot(snap);
        });
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      window.clearInterval(fallbackTimer);
      unsubscribeSse();
      unsubscribeFirestore();
      ch?.close();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [requestedUid, canonicalRoomId, requestedMatchId]);

  return {
    uid: canonicalRoomId || requestedUid,
    state,
    connectionStatus,
    lastUpdatedAt,
    lastSyncSource,
    lastHeartbeatAt,
  };
}
