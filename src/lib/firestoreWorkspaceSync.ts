import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { createInitialCricketSuiteState } from '../data/cricketSampleData';
import {
  toSafeErrorMessage,
  toSafeTimestampMs,
  unwrapFirestoreValues,
} from './safeRender';
import type {
  CricketMatch,
  CricketSuiteState,
  OverlayThemeId,
} from '../types/cricketSuite';

type CricketTournament = CricketSuiteState['tournaments'][number];
type CricketTeam = CricketSuiteState['teams'][number];
type TournamentGroup = CricketSuiteState['groups'][number];
type PointTableManualOverride = CricketSuiteState['pointTableOverrides'][number];
type PointTableAuditEntry = CricketSuiteState['pointTableAuditLog'][number];
type FieldingMarker = CricketSuiteState['fieldPositions'][number];

const WORKSPACES_COLLECTION = 'cricketWorkspaces';
const TOURNAMENTS_SUBCOLLECTION = 'tournaments';
const TEAMS_SUBCOLLECTION = 'teams';
const MATCHES_SUBCOLLECTION = 'matches';
const MAX_BATCH_OPS = 380;

interface RoomSyncCache {
  ownerUid: string;
  workspaceExists: boolean;
  tournamentIds: Set<string>;
  teamIds: Set<string>;
  matchIds: Set<string>;
  workspaceFingerprint: string;
  tournamentFingerprints: Map<string, string>;
  teamFingerprints: Map<string, string>;
  matchFingerprints: Map<string, string>;
}

const roomSyncCache = new Map<string, RoomSyncCache>();

export function sanitizeWorkspaceRoomId(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .slice(0, 64);
  return cleaned || 'DEFAULT_ROOM';
}

function sanitizeLegacyMixedCaseRoomId(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 64);
  return cleaned || 'default-room';
}

export function sanitizeWorkspaceDocId(raw: string | null | undefined, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now().toString(36)}`;
}

function sanitizeDeviceId(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 80);
  return cleaned || 'web_client';
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function clampInt(val: unknown, min: number, max: number, fallback = min): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.trunc(val) : fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeMatchStatus(val: unknown): 'upcoming' | 'live' | 'completed' | 'archived' {
  if (val === 'upcoming' || val === 'live' || val === 'completed' || val === 'archived') {
    return val;
  }
  return 'live';
}

function isOfflineFirestoreError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch')
  );
}

function isPermissionOrNotFoundError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

/**
 * Recursively converts a JS object into a clean Firestore-native Map/List value:
 * strips `undefined`, functions, and non-finite numbers (`NaN` / `Infinity`).
 */
function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as unknown as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined && typeof item !== 'function')
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || typeof v === 'function') continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out as T;
  }
  return null as unknown as T;
}

/**
 * Ensures individual documents stay comfortably under Firestore's 1 MiB document ceiling
 * by trimming oversized base64 data URIs ONLY if a document would otherwise overflow.
 */
function approxByteSize(value: unknown): number {
  try {
    return JSON.stringify(value).length;
  } catch {
    return 0;
  }
}

function prepareTournamentForDoc(t: CricketTournament): CricketTournament {
  const clean = sanitizeForFirestore(t);
  if (approxByteSize(clean) <= 650_000) return clean;
  return {
    ...clean,
    logoUrl:
      typeof clean.logoUrl === 'string' && clean.logoUrl.startsWith('data:image/')
        ? ''
        : clean.logoUrl,
  };
}

function prepareTeamForDoc(team: CricketTeam): CricketTeam {
  const clean = sanitizeForFirestore(team);
  if (approxByteSize(clean) <= 650_000) return clean;
  return {
    ...clean,
    logoUrl:
      typeof clean.logoUrl === 'string' && clean.logoUrl.startsWith('data:image/') && clean.logoUrl.length > 80_000
        ? ''
        : clean.logoUrl,
    players: Array.isArray(clean.players)
      ? clean.players.map((p) => ({
          ...p,
          photoUrl:
            typeof p.photoUrl === 'string' && p.photoUrl.startsWith('data:image/')
              ? ''
              : p.photoUrl,
        }))
      : [],
  };
}

function prepareMatchForDoc(match: CricketMatch, isActiveLive: boolean): CricketMatch {
  const undoStack =
    isActiveLive && Array.isArray(match.undoStack) ? match.undoStack.slice(-3) : [];
  const base = sanitizeForFirestore({
    ...match,
    undoStack,
  });
  if (approxByteSize(base) <= 700_000) return base;
  return {
    ...base,
    undoStack: [],
  };
}

function prepareUserSettingsForDoc(
  user: CricketSuiteState['user']
): Record<string, unknown> {
  const clean = sanitizeForFirestore(user) as unknown as Record<string, unknown>;
  if (approxByteSize(clean) <= 350_000) return clean;
  return {
    ...clean,
    channelLogoUrl:
      typeof clean.channelLogoUrl === 'string' &&
      clean.channelLogoUrl.startsWith('data:image/')
        ? ''
        : clean.channelLogoUrl,
  };
}

function buildWorkspaceMetaPayload(
  roomId: string,
  ownerUid: string,
  state: CricketSuiteState,
  deviceId: string
) {
  return {
    roomId,
    ownerUid,
    activeTournamentId: clampString(state.activeTournamentId, 128),
    activeMatchId: clampString(state.activeMatchId, 128),
    revision: clampInt(state.revision, 1, 100_000_000, 1),
    updatedAtMs: clampInt(state.updatedAt || Date.now(), 0, 9_999_999_999_999, Date.now()),
    lastModifiedByDevice: sanitizeDeviceId(state.lastModifiedByDevice || deviceId),
    userSettings: prepareUserSettingsForDoc(state.user),
    overlay: sanitizeForFirestore(state.overlay) as unknown as Record<string, unknown>,
    groups: sanitizeForFirestore((state.groups || []).slice(0, 100)),
    pointTableOverrides: sanitizeForFirestore((state.pointTableOverrides || []).slice(0, 200)),
    pointTableAuditLog: sanitizeForFirestore((state.pointTableAuditLog || []).slice(0, 200)),
    fieldPositions: sanitizeForFirestore((state.fieldPositions || []).slice(0, 30)),
  };
}

function getCacheKey(roomId: string, ownerUid: string): string {
  return `${roomId}::${ownerUid}`;
}

function getOrCreateCache(roomId: string, ownerUid: string): RoomSyncCache {
  const key = getCacheKey(roomId, ownerUid);
  let entry = roomSyncCache.get(key);
  if (!entry) {
    entry = {
      ownerUid,
      workspaceExists: false,
      tournamentIds: new Set<string>(),
      teamIds: new Set<string>(),
      matchIds: new Set<string>(),
      workspaceFingerprint: '',
      tournamentFingerprints: new Map<string, string>(),
      teamFingerprints: new Map<string, string>(),
      matchFingerprints: new Map<string, string>(),
    };
    roomSyncCache.set(key, entry);
  }
  return entry;
}

export function clearWorkspaceSyncCache(roomId?: string): void {
  if (!roomId) {
    roomSyncCache.clear();
    return;
  }
  const safeRoom = sanitizeWorkspaceRoomId(roomId);
  for (const key of Array.from(roomSyncCache.keys())) {
    if (key.startsWith(`${safeRoom}::`)) {
      roomSyncCache.delete(key);
    }
  }
}

export interface LoadWorkspaceResult {
  ok: boolean;
  authRequired?: boolean;
  offline?: boolean;
  exists?: boolean;
  state: CricketSuiteState | null;
  error?: string;
}

/**
 * Loads the complete Cricket Suite workspace (settings, overlay, groups, point table,
 * plus all tournaments, teams, and matches from subcollections) from Firebase Firestore.
 */
export async function loadWorkspaceFromFirestore(
  rawRoomId: string,
  userLabel?: string
): Promise<LoadWorkspaceResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return {
      ok: false,
      authRequired: true,
      state: null,
      error: 'Sign in with Google to load and save match data in Firebase.',
    };
  }

  const canonicalRoomId = sanitizeWorkspaceRoomId(rawRoomId);
  const legacyRoomId = sanitizeLegacyMixedCaseRoomId(rawRoomId);
  const ownerUid = currentUser.uid;
  let activeDocRoomId = canonicalRoomId;
  let workspacePath = `${WORKSPACES_COLLECTION}/${activeDocRoomId}`;
  const workspaceRef = doc(db, WORKSPACES_COLLECTION, canonicalRoomId);

  const withFirestoreTimeout = <T,>(promise: Promise<T>, label: string, ms = 6_000): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = globalThis.setTimeout(() => {
        const err = new Error(`Firestore read timed out (${label}) after ${ms}ms.`);
        (err as { code?: string }).code = 'unavailable';
        reject(err);
      }, ms);
      promise.then(
        (val) => {
          globalThis.clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          globalThis.clearTimeout(timer);
          reject(err);
        }
      );
    });

  const withSilentRetry = async <T,>(
    fn: () => Promise<T>,
    retries = 1,
    baseDelayMs = 1500
  ): Promise<T> => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (!isOfflineFirestoreError(err) || attempt >= retries) {
          throw err;
        }
        await new Promise<void>((res) => globalThis.setTimeout(res, baseDelayMs));
      }
    }
    throw lastErr;
  };

  try {
    let wsSnap = await withSilentRetry(() => withFirestoreTimeout(getDoc(workspaceRef), 'workspace'));
    let loadedFromLegacyCase = false;

    // One-time fallback for older workspaces previously written under mixed-case IDs
    if (!wsSnap.exists() && legacyRoomId !== canonicalRoomId) {
      const legacyRef = doc(db, WORKSPACES_COLLECTION, legacyRoomId);
      try {
        const legacySnap = await withFirestoreTimeout(getDoc(legacyRef), 'workspace-legacy', 4000);
        if (legacySnap.exists()) {
          wsSnap = legacySnap;
          activeDocRoomId = legacyRoomId;
          workspacePath = `${WORKSPACES_COLLECTION}/${activeDocRoomId}`;
          loadedFromLegacyCase = true;
        }
      } catch {
        // Ignore legacy lookup failure and proceed with canonical room ID
      }
    }

    const cache = getOrCreateCache(canonicalRoomId, ownerUid);

    if (!wsSnap.exists()) {
      cache.workspaceExists = false;
      cache.tournamentIds.clear();
      cache.teamIds.clear();
      cache.matchIds.clear();
      cache.workspaceFingerprint = '';
      cache.tournamentFingerprints.clear();
      cache.teamFingerprints.clear();
      cache.matchFingerprints.clear();
      return {
        ok: true,
        exists: false,
        state: null,
      };
    }

    const wsData = unwrapFirestoreValues(wsSnap.data() as Record<string, unknown>);
    const docOwnerUid = typeof wsData.ownerUid === 'string' ? wsData.ownerUid : ownerUid;

    // Pillar 8 compliant queries: explicitly scope by `ownerUid` matching `allow list` rules
    const [tournamentsSnap, teamsSnap, matchesSnap] = await Promise.all([
      withFirestoreTimeout(
        getDocs(
          query(
            collection(db, WORKSPACES_COLLECTION, activeDocRoomId, TOURNAMENTS_SUBCOLLECTION),
            where('ownerUid', '==', docOwnerUid),
            limit(100)
          )
        ),
        'tournaments'
      ),
      withFirestoreTimeout(
        getDocs(
          query(
            collection(db, WORKSPACES_COLLECTION, activeDocRoomId, TEAMS_SUBCOLLECTION),
            where('ownerUid', '==', docOwnerUid),
            limit(200)
          )
        ),
        'teams'
      ),
      withFirestoreTimeout(
        getDocs(
          query(
            collection(db, WORKSPACES_COLLECTION, activeDocRoomId, MATCHES_SUBCOLLECTION),
            where('ownerUid', '==', docOwnerUid),
            limit(250)
          )
        ),
        'matches'
      ),
    ]);

    // If loaded from a legacy mixed-case path, mark canonical cache as not yet created
    // so the next save automatically migrates all docs to the canonical UPPERCASE path.
    cache.workspaceExists = !loadedFromLegacyCase;
    cache.tournamentIds.clear();
    cache.teamIds.clear();
    cache.matchIds.clear();
    cache.tournamentFingerprints.clear();
    cache.teamFingerprints.clear();
    cache.matchFingerprints.clear();

    const tournaments: CricketTournament[] = [];
    tournamentsSnap.forEach((docSnap) => {
      const data = unwrapFirestoreValues(
        docSnap.data() as { tournamentData?: CricketTournament }
      );
      if (!loadedFromLegacyCase) {
        cache.tournamentIds.add(docSnap.id);
      }
      if (data?.tournamentData && typeof data.tournamentData === 'object') {
        tournaments.push(data.tournamentData);
        if (!loadedFromLegacyCase) {
          cache.tournamentFingerprints.set(docSnap.id, JSON.stringify(data.tournamentData));
        }
      }
    });

    const getTourSortMs = (t: CricketTournament): number => {
      if (t.createdAt) {
        const parsed = Date.parse(String(t.createdAt));
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
      const m = /^tour_(\d{10,})/.exec(String(t.id || ''));
      return m ? Number(m[1]) || 0 : 0;
    };
    tournaments.sort((a, b) => getTourSortMs(b) - getTourSortMs(a));

    const teams: CricketTeam[] = [];
    teamsSnap.forEach((docSnap) => {
      const data = unwrapFirestoreValues(docSnap.data() as { teamData?: CricketTeam });
      if (!loadedFromLegacyCase) {
        cache.teamIds.add(docSnap.id);
      }
      if (data?.teamData && typeof data.teamData === 'object') {
        teams.push(data.teamData);
        if (!loadedFromLegacyCase) {
          cache.teamFingerprints.set(docSnap.id, JSON.stringify(data.teamData));
        }
      }
    });

    const matches: CricketMatch[] = [];
    matchesSnap.forEach((docSnap) => {
      const data = unwrapFirestoreValues(docSnap.data() as { matchData?: CricketMatch });
      if (!loadedFromLegacyCase) {
        cache.matchIds.add(docSnap.id);
      }
      if (data?.matchData && typeof data.matchData === 'object') {
        matches.push(data.matchData);
        if (!loadedFromLegacyCase) {
          cache.matchFingerprints.set(docSnap.id, JSON.stringify(data.matchData));
        }
      }
    });

    matches.sort(
      (a, b) => toSafeTimestampMs(b.createdAt, 0) - toSafeTimestampMs(a.createdAt, 0)
    );

    const base = createInitialCricketSuiteState(canonicalRoomId, userLabel);
    const rawUser = (wsData.userSettings && typeof wsData.userSettings === 'object'
      ? wsData.userSettings
      : {}) as Partial<CricketSuiteState['user']>;
    const rawOverlay = (wsData.overlay && typeof wsData.overlay === 'object'
      ? wsData.overlay
      : {}) as Partial<CricketSuiteState['overlay']>;

    const validTheme: OverlayThemeId =
      rawUser.userTheme === 'lightning-pro' ||
      rawUser.userTheme === 'carbon-red-pro' ||
      rawUser.userTheme === 'ispl-pro' ||
      rawUser.userTheme === 'star-pulse-pro' ||
      rawUser.userTheme === 'wc-16x9-pro' ||
      rawUser.userTheme === 'cpl-pro'
        ? rawUser.userTheme
        : 'lightning-pro';

    const loadedState: CricketSuiteState = {
      ...base,
      version: 2,
      uid: canonicalRoomId,
      revision: clampInt(wsData.revision, 1, 100_000_000, 1),
      updatedAt: clampInt(wsData.updatedAtMs, 0, 9_999_999_999_999, Date.now()),
      lastModifiedByDevice:
        typeof wsData.lastModifiedByDevice === 'string'
          ? wsData.lastModifiedByDevice
          : undefined,
      activeTournamentId:
        typeof wsData.activeTournamentId === 'string' && wsData.activeTournamentId.trim()
          ? wsData.activeTournamentId
          : tournaments.find((t) => t.isActive && t.status !== 'expired')?.id ||
            tournaments.find((t) => t.status !== 'expired')?.id ||
            '',
      activeMatchId:
        typeof wsData.activeMatchId === 'string'
          ? wsData.activeMatchId
          : '',
      user: {
        ...base.user,
        ...rawUser,
        userTheme: validTheme,
        customThemeColors: {
          ...base.user.customThemeColors,
          ...(rawUser.customThemeColors || {}),
        },
      },
      overlay: {
        ...base.overlay,
        ...rawOverlay,
      },
      tournaments,
      teams,
      matches,
      groups: Array.isArray(wsData.groups) ? (wsData.groups as TournamentGroup[]) : [],
      pointTableOverrides: Array.isArray(wsData.pointTableOverrides)
        ? (wsData.pointTableOverrides as PointTableManualOverride[])
        : [],
      pointTableAuditLog: Array.isArray(wsData.pointTableAuditLog)
        ? (wsData.pointTableAuditLog as PointTableAuditEntry[])
        : [],
      fieldPositions:
        Array.isArray(wsData.fieldPositions) && wsData.fieldPositions.length > 0
          ? (wsData.fieldPositions as FieldingMarker[])
          : base.fieldPositions,
    };

    if (!loadedFromLegacyCase) {
      const meta = buildWorkspaceMetaPayload(
        canonicalRoomId,
        docOwnerUid,
        loadedState,
        loadedState.lastModifiedByDevice || 'web_client'
      );
      cache.workspaceFingerprint = JSON.stringify(meta);
    }

    return {
      ok: true,
      exists: true,
      state: loadedState,
    };
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return {
        ok: false,
        offline: true,
        state: null,
        error: 'Offline — showing local saved data until connection returns.',
      };
    }
    const errCode = isPermissionOrNotFoundError(err);
    try {
      handleFirestoreError(err, OperationType.GET, workspacePath);
    } catch (wrapped) {
      return {
        ok: false,
        state: null,
        error:
          errCode === 'permission-denied'
            ? 'Firebase access denied — this ID is linked to a different Google account. Sign in with the same Google account on both devices.'
            : toSafeErrorMessage(wrapped, 'Failed to load workspace from Firebase.'),
      };
    }
  }
}

interface BatchOp {
  type: 'set' | 'update' | 'delete';
  ref: DocumentReference;
  data?: Record<string, unknown>;
}

async function commitChunkedBatches(ops: BatchOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set' && op.data) {
        batch.set(op.ref, op.data);
      } else if (op.type === 'update' && op.data) {
        batch.update(op.ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }
}

export interface SaveWorkspaceResult {
  ok: boolean;
  authRequired?: boolean;
  offline?: boolean;
  writtenOps?: number;
  error?: string;
}

async function refreshExistingSubcollectionIds(
  roomId: string,
  ownerUid: string,
  cache: RoomSyncCache
): Promise<void> {
  const wsRef = doc(db, WORKSPACES_COLLECTION, roomId);
  const wsSnap = await getDoc(wsRef);
  cache.workspaceExists = wsSnap.exists();
  if (!wsSnap.exists()) {
    cache.tournamentIds.clear();
    cache.teamIds.clear();
    cache.matchIds.clear();
    return;
  }

  const [tSnap, tmSnap, mSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, WORKSPACES_COLLECTION, roomId, TOURNAMENTS_SUBCOLLECTION),
        where('ownerUid', '==', ownerUid)
      )
    ),
    getDocs(
      query(
        collection(db, WORKSPACES_COLLECTION, roomId, TEAMS_SUBCOLLECTION),
        where('ownerUid', '==', ownerUid)
      )
    ),
    getDocs(
      query(
        collection(db, WORKSPACES_COLLECTION, roomId, MATCHES_SUBCOLLECTION),
        where('ownerUid', '==', ownerUid)
      )
    ),
  ]);

  cache.tournamentIds = new Set(tSnap.docs.map((d) => d.id));
  cache.teamIds = new Set(tmSnap.docs.map((d) => d.id));
  cache.matchIds = new Set(mSnap.docs.map((d) => d.id));
}

/**
 * Saves only changed/created/deleted tournaments, teams, matches, and workspace metadata
 * into Firebase Firestore subcollections using atomic writeBatches.
 */
export async function saveWorkspaceToFirestore(params: {
  roomId: string;
  state: CricketSuiteState;
  deviceId: string;
  forceFullSync?: boolean;
  allowDeletes?: boolean;
  allowTournamentDeletes?: boolean;
}): Promise<SaveWorkspaceResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return {
      ok: false,
      authRequired: true,
      error: 'Sign in with Google to save match data to Firebase.',
    };
  }

  const roomId = sanitizeWorkspaceRoomId(params.roomId);
  const ownerUid = currentUser.uid;
  const workspacePath = `${WORKSPACES_COLLECTION}/${roomId}`;
  const cache = getOrCreateCache(roomId, ownerUid);

  const attemptSave = async (isRetry: boolean): Promise<SaveWorkspaceResult> => {
    const ops: BatchOp[] = [];
    const workspaceRef = doc(db, WORKSPACES_COLLECTION, roomId);
    const meta = buildWorkspaceMetaPayload(roomId, ownerUid, params.state, params.deviceId);
    const metaFp = JSON.stringify(meta);

    if (!cache.workspaceExists) {
      ops.push({
        type: 'set',
        ref: workspaceRef,
        data: {
          ...meta,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    } else if (params.forceFullSync || isRetry || metaFp !== cache.workspaceFingerprint) {
      ops.push({
        type: 'update',
        ref: workspaceRef,
        data: {
          activeTournamentId: meta.activeTournamentId,
          activeMatchId: meta.activeMatchId,
          revision: meta.revision,
          updatedAtMs: meta.updatedAtMs,
          lastModifiedByDevice: meta.lastModifiedByDevice,
          userSettings: meta.userSettings,
          overlay: meta.overlay,
          groups: meta.groups,
          pointTableOverrides: meta.pointTableOverrides,
          pointTableAuditLog: meta.pointTableAuditLog,
          fieldPositions: meta.fieldPositions,
          updatedAt: serverTimestamp(),
        },
      });
    }

    // 1. Diff Tournaments subcollection
    const nextTournamentIds = new Set<string>();
    const nextTournamentFingerprints = new Map<string, string>();
    for (const tournament of params.state.tournaments) {
      const docId = sanitizeWorkspaceDocId(tournament.id, 'trn');
      nextTournamentIds.add(docId);
      const prepared = prepareTournamentForDoc(tournament);
      const fp = JSON.stringify(prepared);
      nextTournamentFingerprints.set(docId, fp);

      const existsInCloud = cache.tournamentIds.has(docId);
      if (!existsInCloud) {
        ops.push({
          type: 'set',
          ref: doc(db, WORKSPACES_COLLECTION, roomId, TOURNAMENTS_SUBCOLLECTION, docId),
          data: {
            id: docId,
            roomId,
            ownerUid,
            name: clampString(prepared.name, 160),
            tournamentData: prepared,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      } else if (
        params.forceFullSync ||
        isRetry ||
        cache.tournamentFingerprints.get(docId) !== fp
      ) {
        ops.push({
          type: 'update',
          ref: doc(db, WORKSPACES_COLLECTION, roomId, TOURNAMENTS_SUBCOLLECTION, docId),
          data: {
            name: clampString(prepared.name, 160),
            tournamentData: prepared,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }
    const canDeleteTournaments = Boolean(
      params.allowTournamentDeletes ?? params.allowDeletes
    );
    if (canDeleteTournaments) {
      for (const existingId of Array.from(cache.tournamentIds)) {
        if (!nextTournamentIds.has(existingId)) {
          ops.push({
            type: 'delete',
            ref: doc(db, WORKSPACES_COLLECTION, roomId, TOURNAMENTS_SUBCOLLECTION, existingId),
          });
        }
      }
    }

    // 2. Diff Teams subcollection
    const nextTeamIds = new Set<string>();
    const nextTeamFingerprints = new Map<string, string>();
    for (const team of params.state.teams) {
      const docId = sanitizeWorkspaceDocId(team.id, 'tm');
      nextTeamIds.add(docId);
      const prepared = prepareTeamForDoc(team);
      const fp = JSON.stringify(prepared);
      nextTeamFingerprints.set(docId, fp);

      const existsInCloud = cache.teamIds.has(docId);
      if (!existsInCloud) {
        ops.push({
          type: 'set',
          ref: doc(db, WORKSPACES_COLLECTION, roomId, TEAMS_SUBCOLLECTION, docId),
          data: {
            id: docId,
            roomId,
            ownerUid,
            name: clampString(prepared.name, 140),
            teamData: prepared,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      } else if (params.forceFullSync || isRetry || cache.teamFingerprints.get(docId) !== fp) {
        ops.push({
          type: 'update',
          ref: doc(db, WORKSPACES_COLLECTION, roomId, TEAMS_SUBCOLLECTION, docId),
          data: {
            name: clampString(prepared.name, 140),
            teamData: prepared,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }
    if (params.allowDeletes) {
      for (const existingId of Array.from(cache.teamIds)) {
        if (!nextTeamIds.has(existingId)) {
          ops.push({
            type: 'delete',
            ref: doc(db, WORKSPACES_COLLECTION, roomId, TEAMS_SUBCOLLECTION, existingId),
          });
        }
      }
    }

    // 3. Diff Matches subcollection (live + completed matches each stored as their own doc!)
    const activeId = params.state.activeMatchId || params.state.matches[0]?.id || '';
    const nextMatchIds = new Set<string>();
    const nextMatchFingerprints = new Map<string, string>();
    for (const match of params.state.matches) {
      const docId = sanitizeWorkspaceDocId(match.id, 'mtc');
      nextMatchIds.add(docId);
      const isActiveLive =
        match.id === activeId && match.status !== 'completed' && !match.matchCompletedConfirmed;
      const prepared = prepareMatchForDoc(match, isActiveLive);
      const fp = JSON.stringify(prepared);
      nextMatchFingerprints.set(docId, fp);

      const existsInCloud = cache.matchIds.has(docId);
      if (!existsInCloud) {
        ops.push({
          type: 'set',
          ref: doc(db, WORKSPACES_COLLECTION, roomId, MATCHES_SUBCOLLECTION, docId),
          data: {
            id: docId,
            roomId,
            ownerUid,
            tournamentId: clampString(prepared.tournamentId, 128),
            status: normalizeMatchStatus(prepared.status),
            matchData: prepared,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      } else if (params.forceFullSync || isRetry || cache.matchFingerprints.get(docId) !== fp) {
        ops.push({
          type: 'update',
          ref: doc(db, WORKSPACES_COLLECTION, roomId, MATCHES_SUBCOLLECTION, docId),
          data: {
            tournamentId: clampString(prepared.tournamentId, 128),
            status: normalizeMatchStatus(prepared.status),
            matchData: prepared,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }
    if (params.allowDeletes) {
      for (const existingId of Array.from(cache.matchIds)) {
        if (!nextMatchIds.has(existingId)) {
          ops.push({
            type: 'delete',
            ref: doc(db, WORKSPACES_COLLECTION, roomId, MATCHES_SUBCOLLECTION, existingId),
          });
        }
      }
    }

    if (ops.length === 0) {
      return { ok: true, writtenOps: 0 };
    }

    await commitChunkedBatches(ops);

    // Commit succeeded — update local diff cache (preserve non-deleted cloud IDs)
    cache.workspaceExists = true;
    cache.workspaceFingerprint = metaFp;
    if (canDeleteTournaments) {
      cache.tournamentIds = nextTournamentIds;
      cache.tournamentFingerprints = nextTournamentFingerprints;
    } else {
      for (const id of nextTournamentIds) cache.tournamentIds.add(id);
      for (const [k, v] of nextTournamentFingerprints) cache.tournamentFingerprints.set(k, v);
    }
    if (params.allowDeletes) {
      cache.teamIds = nextTeamIds;
      cache.teamFingerprints = nextTeamFingerprints;
      cache.matchIds = nextMatchIds;
      cache.matchFingerprints = nextMatchFingerprints;
    } else {
      for (const id of nextTeamIds) cache.teamIds.add(id);
      for (const [k, v] of nextTeamFingerprints) cache.teamFingerprints.set(k, v);
      for (const id of nextMatchIds) cache.matchIds.add(id);
      for (const [k, v] of nextMatchFingerprints) cache.matchFingerprints.set(k, v);
    }

    return { ok: true, writtenOps: ops.length };
  };

  try {
    return await attemptSave(false);
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return {
        ok: false,
        offline: true,
        error: 'Offline — edits queued locally and will save to Firebase when online.',
      };
    }

    // If local cache was stale (e.g. another device created/deleted a doc), refresh IDs once and retry
    const code = isPermissionOrNotFoundError(err);
    if (code === 'not-found' || code === 'permission-denied' || code === 'already-exists') {
      try {
        await refreshExistingSubcollectionIds(roomId, ownerUid, cache);
        return await attemptSave(true);
      } catch (retryErr) {
        if (isOfflineFirestoreError(retryErr)) {
          return {
            ok: false,
            offline: true,
            error: 'Offline — edits queued locally.',
          };
        }
        const retryCode = isPermissionOrNotFoundError(retryErr);
        try {
          handleFirestoreError(retryErr, OperationType.WRITE, workspacePath);
        } catch (wrapped) {
          return {
            ok: false,
            error:
              retryCode === 'permission-denied'
                ? 'Firebase write blocked — this ID is owned by a different Google account. Sign in with the same Google account on both devices.'
                : toSafeErrorMessage(retryErr, 'Firebase workspace save failed.'),
          };
        }
      }
    }

    try {
      handleFirestoreError(err, OperationType.WRITE, workspacePath);
    } catch (wrapped) {
      return {
        ok: false,
        error:
          code === 'permission-denied'
            ? 'Firebase write blocked — this ID is owned by a different Google account.'
            : toSafeErrorMessage(wrapped, 'Firebase workspace save failed.'),
      };
    }
  }
}

/**
 * Subscribes to the parent CricketWorkspace document for multi-device synchronization
 * (Mobile <-> Desktop signed into the same verified Google account).
 */
export function subscribeWorkspaceRevision(params: {
  roomId: string;
  onRemoteChange: (meta: { revision: number; deviceId: string; updatedAtMs: number }) => void;
}): Unsubscribe {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return () => {};
  }

  const roomId = sanitizeWorkspaceRoomId(params.roomId);
  const workspacePath = `${WORKSPACES_COLLECTION}/${roomId}`;
  const workspaceRef = doc(db, WORKSPACES_COLLECTION, roomId);

  return onSnapshot(
    workspaceRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      const revision = clampInt(data.revision, 0, 100_000_000, 0);
      const deviceId =
        typeof data.lastModifiedByDevice === 'string' ? data.lastModifiedByDevice : '';
      const updatedAtMs = clampInt(data.updatedAtMs, 0, 9_999_999_999_999, 0);
      params.onRemoteChange({ revision, deviceId, updatedAtMs });
    },
    (err) => {
      if (!isOfflineFirestoreError(err)) {
        try {
          handleFirestoreError(err, OperationType.GET, workspacePath);
        } catch {
          // Logged cleanly by handleFirestoreError
        }
      }
    }
  );
}

/**
 * Real-time Firestore listener on `/cricketWorkspaces/{roomId}/tournaments` scoped strictly
 * by `ownerUid` (Pillar 8 compliant) so newly created or updated tournaments stay in sync
 * across tabs and devices immediately.
 */
export function subscribeWorkspaceTournaments(params: {
  roomId: string;
  onTournaments: (tournaments: CricketTournament[]) => void;
}): Unsubscribe {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return () => {};
  }

  const roomId = sanitizeWorkspaceRoomId(params.roomId);
  const colPath = `${WORKSPACES_COLLECTION}/${roomId}/${TOURNAMENTS_SUBCOLLECTION}`;
  const q = query(
    collection(db, WORKSPACES_COLLECTION, roomId, TOURNAMENTS_SUBCOLLECTION),
    where('ownerUid', '==', currentUser.uid),
    limit(100)
  );

  let isFirstSnapshot = true;
  return onSnapshot(
    q,
    (snap) => {
      if (isFirstSnapshot) {
        isFirstSnapshot = false;
        if (snap.empty) return;
      }
      const list: CricketTournament[] = [];
      snap.forEach((docSnap) => {
        const data = unwrapFirestoreValues(
          docSnap.data() as { tournamentData?: CricketTournament }
        );
        if (data?.tournamentData && typeof data.tournamentData === 'object') {
          list.push(data.tournamentData);
        }
      });
      if (list.length > 0) {
        params.onTournaments(list);
      }
    },
    (err) => {
      if (!isOfflineFirestoreError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, colPath);
        } catch {
          // Logged cleanly by handleFirestoreError
        }
      }
    }
  );
}

/**
 * Lightweight lazy loader for initial `/overlays` boot:
 * Fetches ONLY the workspace metadata, tournament list metadata, and the single
 * currently active match document (skips every historical match/team/player doc).
 */
export async function loadWorkspaceMetadataFromFirestore(
  rawRoomId: string,
  userLabel?: string
): Promise<LoadWorkspaceResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return {
      ok: false,
      authRequired: true,
      state: null,
      error: 'Sign in with Google to load and save match data in Firebase.',
    };
  }

  const canonicalRoomId = sanitizeWorkspaceRoomId(rawRoomId);
  const workspaceRef = doc(db, WORKSPACES_COLLECTION, canonicalRoomId);
  const withTimeout = <T,>(p: Promise<T>, ms = 15_000): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = globalThis.setTimeout(() => {
        const err = new Error(`Firestore metadata read timed out after ${ms}ms.`);
        (err as { code?: string }).code = 'unavailable';
        reject(err);
      }, ms);
      p.then(
        (v) => {
          globalThis.clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          globalThis.clearTimeout(timer);
          reject(e);
        }
      );
    });

  try {
    const wsSnap = await withTimeout(getDoc(workspaceRef));
    if (!wsSnap.exists()) {
      return { ok: true, exists: false, state: null };
    }

    const wsData = unwrapFirestoreValues(wsSnap.data() as Record<string, unknown>);
    const docOwnerUid = typeof wsData.ownerUid === 'string' ? wsData.ownerUid : currentUser.uid;
    const activeMatchId =
      typeof wsData.activeMatchId === 'string' ? wsData.activeMatchId.trim() : '';

    const [tournamentsSnap, activeMatchSnap] = await Promise.all([
      withTimeout(
        getDocs(
          query(
            collection(db, WORKSPACES_COLLECTION, canonicalRoomId, TOURNAMENTS_SUBCOLLECTION),
            where('ownerUid', '==', docOwnerUid),
            limit(50)
          )
        )
      ),
      activeMatchId
        ? withTimeout(
            getDoc(
              doc(
                db,
                WORKSPACES_COLLECTION,
                canonicalRoomId,
                MATCHES_SUBCOLLECTION,
                sanitizeWorkspaceDocId(activeMatchId, 'mtc')
              )
            )
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    const tournaments: CricketTournament[] = [];
    tournamentsSnap.forEach((docSnap) => {
      const data = unwrapFirestoreValues(
        docSnap.data() as { tournamentData?: CricketTournament }
      );
      if (data?.tournamentData && typeof data.tournamentData === 'object') {
        tournaments.push(data.tournamentData);
      }
    });

    const matches: CricketMatch[] = [];
    if (activeMatchSnap && activeMatchSnap.exists()) {
      const mData = unwrapFirestoreValues(
        activeMatchSnap.data() as { matchData?: CricketMatch }
      );
      if (mData?.matchData && typeof mData.matchData === 'object') {
        matches.push(mData.matchData);
      }
    }

    const base = createInitialCricketSuiteState(canonicalRoomId, userLabel);
    const rawUser = (wsData.userSettings && typeof wsData.userSettings === 'object'
      ? wsData.userSettings
      : {}) as Partial<CricketSuiteState['user']>;
    const rawOverlay = (wsData.overlay && typeof wsData.overlay === 'object'
      ? wsData.overlay
      : {}) as Partial<CricketSuiteState['overlay']>;

    const state: CricketSuiteState = {
      ...base,
      version: 2,
      uid: canonicalRoomId,
      revision: clampInt(wsData.revision, 1, 100_000_000, 1),
      updatedAt: clampInt(wsData.updatedAtMs, 0, 9_999_999_999_999, Date.now()),
      activeTournamentId:
        typeof wsData.activeTournamentId === 'string' && wsData.activeTournamentId.trim()
          ? wsData.activeTournamentId
          : tournaments.find((t) => t.isActive && t.status !== 'expired')?.id ||
            tournaments[0]?.id ||
            '',
      activeMatchId,
      user: {
        ...base.user,
        ...rawUser,
      },
      overlay: {
        ...base.overlay,
        ...rawOverlay,
      },
      tournaments,
      matches,
      teams: [],
    };

    return { ok: true, exists: true, state };
  } catch (err) {
    if (isOfflineFirestoreError(err)) {
      return {
        ok: false,
        offline: true,
        state: null,
        error: 'Offline - Local Mode',
      };
    }
    return {
      ok: false,
      state: null,
      error: toSafeErrorMessage(err, 'Could not refresh tournament metadata.'),
    };
  }
}

/**
 * Lazy-loads full team/player lists and matches for a specific tournament when opened.
 */
export async function loadTournamentEntitiesFromFirestore(
  rawRoomId: string,
  tournamentId: string
): Promise<{
  ok: boolean;
  teams: CricketTeam[];
  matches: CricketMatch[];
  offline?: boolean;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !tournamentId) {
    return { ok: false, teams: [], matches: [] };
  }

  const canonicalRoomId = sanitizeWorkspaceRoomId(rawRoomId);
  const ownerUid = currentUser.uid;
  try {
    const [teamsSnap, matchesSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, WORKSPACES_COLLECTION, canonicalRoomId, TEAMS_SUBCOLLECTION),
          where('ownerUid', '==', ownerUid),
          limit(200)
        )
      ),
      getDocs(
        query(
          collection(db, WORKSPACES_COLLECTION, canonicalRoomId, MATCHES_SUBCOLLECTION),
          where('ownerUid', '==', ownerUid),
          where('tournamentId', '==', clampString(tournamentId, 128)),
          limit(150)
        )
      ),
    ]);

    const teams: CricketTeam[] = [];
    teamsSnap.forEach((docSnap) => {
      const data = unwrapFirestoreValues(docSnap.data() as { teamData?: CricketTeam });
      if (data?.teamData && typeof data.teamData === 'object') {
        teams.push(data.teamData);
      }
    });

    const matches: CricketMatch[] = [];
    matchesSnap.forEach((docSnap) => {
      const data = unwrapFirestoreValues(docSnap.data() as { matchData?: CricketMatch });
      if (data?.matchData && typeof data.matchData === 'object') {
        matches.push(data.matchData);
      }
    });

    return { ok: true, teams, matches };
  } catch (err) {
    return {
      ok: false,
      teams: [],
      matches: [],
      offline: isOfflineFirestoreError(err),
    };
  }
}
