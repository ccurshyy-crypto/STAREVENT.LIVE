import {
  get,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { auth, isRtdbProjectMismatch, rtdb, RTDB_DATABASE_URL } from '../firebase';
import {
  createInitialCricketSuiteState,
  ensureMatchInningsIntegrity,
} from '../data/cricketSampleData';
import type {
  CricketMatch,
  CricketSuiteState,
  OverlayControlState,
  Player,
  Team,
  Tournament,
} from '../types/cricketSuite';
import type { KabaddiScoreboardState } from '../types/kabaddi';
import type {
  CreatedTournamentEntry,
  TournamentCodeStatus,
  TournamentUnlockCodeRecord,
} from './tournamentUnlock';
import { TOURNAMENT_PRICE_PER_DAY_INR } from './tournamentUnlock';
import { toSafeArray } from './safeRender';

// ============================================================================
// Shared Key Normalization & Sanitization Helpers
// ============================================================================

const INVALID_RTDB_KEY_RE = /[.#$[\]/\s]/g;

/**
 * Normalizes an account identifier (email, access ID, or room ID) into a single
 * canonical lowercase key so mobile and PC always read/write the exact same record.
 */
export function normalizeCloudUserKey(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .slice(0, 128);
  return cleaned || 'default-room';
}

/**
 * Converts any arbitrary user identifier (including emails with `.` or `@`) into
 * a safe Firebase Realtime Database key segment.
 */
export function sanitizeRtdbKey(raw: string | null | undefined, maxLen = 128): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(INVALID_RTDB_KEY_RE, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
  return cleaned || 'default';
}

export function getRtdbUserScopeKey(raw: string | null | undefined): string {
  const uid = auth.currentUser?.uid;
  if (uid) return sanitizeRtdbKey(uid, 128);
  return sanitizeRtdbKey(normalizeCloudUserKey(raw), 128);
}

export function sanitizeForRtdbDeep<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as unknown as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForRtdbDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    const safeKey = String(k || 'k').replace(/[.#$[\]/]/g, '_');
    out[safeKey] = sanitizeForRtdbDeep(v);
  }
  return out as T;
}

export type RtdbErrorKind = 'permission-error' | 'network-error' | 'offline' | 'auth-required';

export function classifyRtdbDbError(err: unknown): {
  kind: RtdbErrorKind;
  message: string;
} {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      kind: 'offline',
      message: 'Browser is offline — waiting for internet connection.',
    };
  }
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const combined = `${code} ${raw}`.toLowerCase();

  if (
    combined.includes('permission_denied') ||
    combined.includes('permission denied') ||
    combined.includes('unauthorized')
  ) {
    return {
      kind: 'permission-error',
      message: `Firebase RTDB permission denied on ${RTDB_DATABASE_URL}. Check Auth alignment and database.rules.json.`,
    };
  }
  if (
    combined.includes('has been deactivated') ||
    combined.includes('deactivated') ||
    combined.includes('423')
  ) {
    return {
      kind: 'permission-error',
      message: `Firebase RTDB (${RTDB_DATABASE_URL}) is deactivated by Firebase (HTTP 423). Reactivate it in Firebase Console or switch to a new Realtime Database URL.`,
    };
  }
  return {
    kind: 'network-error',
    message: raw.trim() || `Could not reach Firebase RTDB (${RTDB_DATABASE_URL}).`,
  };
}

// ============================================================================
// User Profile (`users/{ownerKey}/profile`)
// ============================================================================

export interface RtdbUserProfile {
  ownerKey: string;
  uid?: string;
  email?: string;
  displayName?: string;
  accessId?: string;
  roomId?: string;
  role?: 'owner_admin' | 'customer';
  updatedAt: number;
}

export async function saveUserProfileToRtdb(
  ownerKey: string,
  profile: Omit<RtdbUserProfile, 'ownerKey' | 'updatedAt'>
): Promise<{ ok: boolean; error?: string }> {
  const safeKey = sanitizeRtdbKey(ownerKey);
  const cleanProfile: Record<string, unknown> = {
    ownerKey: safeKey,
    uid: profile.uid || auth.currentUser?.uid || '',
    email: profile.email || '',
    displayName: (profile.displayName || '').slice(0, 120),
    accessId: (profile.accessId || '').slice(0, 64),
    roomId: (profile.roomId || '').slice(0, 64),
    updatedAt: Date.now(),
    updatedAtServer: serverTimestamp(),
  };
  // Never store plaintext passwords or allow client self-escalation of role
  try {
    await update(ref(rtdb, `users/${safeKey}/profile`), cleanProfile);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: classifyRtdbDbError(err).message };
  }
}

export async function getUserProfileFromRtdb(
  ownerKey: string
): Promise<{ ok: boolean; profile: RtdbUserProfile | null; error?: string }> {
  const safeKey = sanitizeRtdbKey(ownerKey);
  try {
    const snap = await get(ref(rtdb, `users/${safeKey}/profile`));
    if (!snap.exists()) return { ok: true, profile: null };
    return { ok: true, profile: snap.val() as RtdbUserProfile };
  } catch (err) {
    return { ok: false, profile: null, error: classifyRtdbDbError(err).message };
  }
}

// ============================================================================
// Match Summary Extractor (`users/{ownerKey}/matchSummaries/{matchId}`)
// ============================================================================

export interface RtdbMatchSummary {
  matchId: string;
  tournamentId: string;
  team1Id: string;
  team2Id: string;
  team1Name: string;
  team2Name: string;
  status: CricketMatch['status'];
  resultText: string;
  venue: string;
  date: string;
  oversPerInnings: number;
  inningsScores: {
    battingTeamId: string;
    battingTeamName: string;
    runs: number;
    wickets: number;
    legalBalls: number;
  }[];
  updatedAt: number;
}

export function buildMatchSummary(match: CricketMatch, teams: Team[]): RtdbMatchSummary {
  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const t1 = teamMap.get(match.team1Id);
  const t2 = teamMap.get(match.team2Id);
  const inningsScores = (match.innings || []).map((inn) => {
    const bat = teamMap.get(inn.battingTeamId);
    return {
      battingTeamId: inn.battingTeamId,
      battingTeamName: bat?.name || bat?.shortName || 'Team',
      runs: Number(inn.runs) || 0,
      wickets: Number(inn.wickets) || 0,
      legalBalls: Number(inn.legalBalls) || 0,
    };
  });
  return {
    matchId: match.id,
    tournamentId: match.tournamentId,
    team1Id: match.team1Id,
    team2Id: match.team2Id,
    team1Name: t1?.name || 'Team 1',
    team2Name: t2?.name || 'Team 2',
    status: match.status,
    resultText: match.resultText || '',
    venue: match.venue || '',
    date: match.dateLabel || match.startsAt || '',
    oversPerInnings: Number(match.oversPerInnings) || 20,
    inningsScores,
    updatedAt: Date.now(),
  };
}

// ============================================================================
// Full User Workspace Persistence (`users/{ownerKey}/...`)
// Stores: workspace metadata, tournaments, teams, players, matches, matchSummaries
// ============================================================================

export interface RtdbWorkspaceLoadResult {
  ok: boolean;
  exists: boolean;
  offline?: boolean;
  permissionDenied?: boolean;
  authRequired?: boolean;
  state: CricketSuiteState | null;
  revision: number;
  updatedAt: number;
  deviceId?: string;
  error?: string;
}

export interface RtdbWorkspaceSaveResult {
  ok: boolean;
  offline?: boolean;
  permissionDenied?: boolean;
  authRequired?: boolean;
  revision: number;
  updatedAt: number;
  error?: string;
}

function recordMapToList<T extends { id?: string }>(raw: unknown): T[] {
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

function stripHeavyMediaForWorkspace(state: CricketSuiteState): CricketSuiteState {
  const MAX_DATA_URL_BYTES = 180_000;
  const trimUrl = (url: string | undefined) => {
    if (!url) return '';
    if (url.startsWith('data:') && url.length > MAX_DATA_URL_BYTES) return '';
    return url;
  };
  return {
    ...state,
    tournaments: (state.tournaments || []).map((t) => ({
      ...t,
      logoUrl: trimUrl(t.logoUrl),
    })),
    teams: (state.teams || []).map((team) => ({
      ...team,
      logoUrl: trimUrl(team.logoUrl),
      players: (team.players || []).map((p) => ({
        ...p,
        photoUrl: trimUrl(p.photoUrl),
      })),
    })),
    matches: (state.matches || []).map((m) => ({
      ...m,
      // Keep compact undo stack (latest 5) in workspace cloud sync
      undoStack: Array.isArray(m.undoStack) ? m.undoStack.slice(-5) : [],
    })),
  };
}

function assembleStateFromRtdbNode(
  node: Record<string, unknown>,
  roomId: string,
  userLabel?: string
): {
  state: CricketSuiteState;
  revision: number;
  updatedAt: number;
  deviceId: string;
} | null {
  const ws = (node.workspace || {}) as Record<string, unknown>;
  const tournaments = recordMapToList<Tournament>(node.tournaments);
  const teams = recordMapToList<Team>(node.teams);
  const matches = recordMapToList<CricketMatch>(node.matches)
    .map((m) => ensureMatchInningsIntegrity(m))
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  const playersList = recordMapToList<Player>(node.players);

  const hasContent =
    tournaments.length > 0 ||
    teams.length > 0 ||
    matches.length > 0 ||
    Boolean(ws.revision) ||
    Boolean(ws.activeTournamentId);
  if (!hasContent) return null;

  // Hydrate any missing player details AND recover players linked via teamId from normalized `players/` collection
  const playerMap = new Map(playersList.map((p) => [p.id, p]));
  const playersByTeamId = new Map<string, Player[]>();
  for (const p of playersList as Array<Player & { teamId?: string }>) {
    if (!p?.id || !p.teamId) continue;
    const list = playersByTeamId.get(p.teamId) || [];
    list.push(p);
    playersByTeamId.set(p.teamId, list);
  }
  const hydratedTeams = teams.map((team) => {
    const mergedMap = new Map<string, Player>();
    for (const p of Array.isArray(team.players) ? team.players : []) {
      if (!p?.id) continue;
      const fromMap = playerMap.get(p.id);
      mergedMap.set(
        p.id,
        fromMap ? { ...fromMap, ...p, photoUrl: p.photoUrl || fromMap.photoUrl } : p
      );
    }
    for (const linked of playersByTeamId.get(team.id) || []) {
      if (linked?.id && !mergedMap.has(linked.id)) {
        mergedMap.set(linked.id, linked);
      }
    }
    return {
      ...team,
      players: Array.from(mergedMap.values()),
    };
  });

  const base = createInitialCricketSuiteState(roomId, userLabel);
  const revision = Math.max(0, Number(ws.revision) || 0);
  const updatedAt = Math.max(0, Number(ws.updatedAt) || 0);
  const deviceId = typeof ws.lastModifiedByDevice === 'string' ? ws.lastModifiedByDevice : '';
  const overlayRaw = (ws.overlay || {}) as Partial<OverlayControlState>;
  const userRaw = (ws.user || {}) as Partial<CricketSuiteState['user']>;

  const assembled: CricketSuiteState = {
    ...base,
    uid: roomId,
    revision,
    updatedAt,
    lastModifiedByDevice: deviceId,
    user: {
      ...base.user,
      ...userRaw,
    },
    overlay: {
      ...base.overlay,
      ...overlayRaw,
    },
    tournaments,
    teams: hydratedTeams,
    matches,
    groups: recordMapToList(ws.groups).map((g) => ({
      ...(g as CricketSuiteState['groups'][number]),
      teamIds: toSafeArray<string>((g as { teamIds?: unknown }).teamIds),
    })),
    pointTableOverrides: toSafeArray<CricketSuiteState['pointTableOverrides'][number]>(
      ws.pointTableOverrides
    ),
    pointTableAuditLog: toSafeArray<CricketSuiteState['pointTableAuditLog'][number]>(
      ws.pointTableAuditLog
    ),
    fieldPositions: (() => {
      const parsed = toSafeArray<CricketSuiteState['fieldPositions'][number]>(ws.fieldPositions);
      return parsed.length > 0 ? parsed : base.fieldPositions;
    })(),
    activeTournamentId:
      typeof ws.activeTournamentId === 'string' ? ws.activeTournamentId : base.activeTournamentId,
    activeMatchId:
      typeof ws.activeMatchId === 'string' ? ws.activeMatchId : base.activeMatchId,
  };

  return { state: assembled, revision, updatedAt, deviceId };
}

const RTDB_READ_TIMEOUT_MS = 3500;
const RTDB_WRITE_TIMEOUT_MS = 5500;
const RTDB_REST_TIMEOUT_MS = 5500;
const MAX_FUTURE_CLOCK_SKEW_MS = 5 * 60 * 1000;

function clampSkewedTimestamp(ts: unknown, referenceNow = Date.now()): number {
  const n = Math.floor(Number(ts) || 0);
  if (n <= 0) return 0;
  return n > referenceNow + MAX_FUTURE_CLOCK_SKEW_MS ? referenceNow : n;
}

function withRtdbTimeout<T>(promise: Promise<T>, label: string, ms = RTDB_READ_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      const err = new Error(`Firebase RTDB operation timed out (${label}) after ${ms}ms.`);
      (err as { code?: string }).code = 'network-timeout';
      reject(err);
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

async function fetchRtdbJsonViaRest(
  path: string,
  timeoutMs = RTDB_REST_TIMEOUT_MS
): Promise<{
  ok: boolean;
  exists: boolean;
  status: number;
  data: unknown;
  permissionDenied?: boolean;
  error?: string;
}> {
  const cleanPath = path.replace(/^\/+/, '').replace(/\.json$/i, '');
  let idToken = '';
  if (!isRtdbProjectMismatch) {
    try {
      if (auth.currentUser) {
        idToken = await withRtdbTimeout(auth.currentUser.getIdToken(), 'auth-token', 1800);
      }
    } catch {
      idToken = '';
    }
  }
  const url = `${RTDB_DATABASE_URL}/${cleanPath}.json${
    idToken ? `?auth=${encodeURIComponent(idToken)}` : ''
  }`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        exists: false,
        status: res.status,
        data: null,
        permissionDenied: true,
        error: `Firebase RTDB permission denied (HTTP ${res.status}) on ${RTDB_DATABASE_URL}. Check Auth alignment and database.rules.json.`,
      };
    }
    if (res.status === 404) {
      return { ok: true, exists: false, status: 404, data: null };
    }
    if (!res.ok) {
      return {
        ok: false,
        exists: false,
        status: res.status,
        data: null,
        error: `Firebase RTDB REST returned HTTP ${res.status}.`,
      };
    }
    const parsed = await res.json().catch(() => null);
    if (parsed === null || parsed === undefined) {
      return { ok: true, exists: false, status: res.status, data: null };
    }
    return { ok: true, exists: true, status: res.status, data: parsed };
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    return {
      ok: false,
      exists: false,
      status: 0,
      data: null,
      error: isAbort
        ? `Firebase RTDB request timed out after ${timeoutMs}ms.`
        : classifyRtdbDbError(err).message,
    };
  } finally {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  }
}

async function writeRtdbJsonViaRest(
  path: string,
  method: 'PATCH' | 'PUT',
  body: unknown,
  timeoutMs = RTDB_REST_TIMEOUT_MS
): Promise<{
  ok: boolean;
  status: number;
  permissionDenied?: boolean;
  error?: string;
}> {
  const cleanPath = path.replace(/^\/+/, '').replace(/\.json$/i, '');
  let idToken = '';
  if (!isRtdbProjectMismatch) {
    try {
      if (auth.currentUser) {
        idToken = await withRtdbTimeout(auth.currentUser.getIdToken(), 'auth-token-write', 1800);
      }
    } catch {
      idToken = '';
    }
  }
  const url = `${RTDB_DATABASE_URL}/${cleanPath}.json${
    idToken ? `?auth=${encodeURIComponent(idToken)}` : ''
  }`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: res.status,
        permissionDenied: true,
        error: `Firebase RTDB permission denied (HTTP ${res.status}) on ${RTDB_DATABASE_URL}. Check Auth alignment and database.rules.json.`,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: `Firebase RTDB REST write returned HTTP ${res.status}.`,
      };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === 'AbortError' || err.message.toLowerCase().includes('abort'));
    return {
      ok: false,
      status: 0,
      error: isAbort
        ? `Firebase RTDB REST write timed out after ${timeoutMs}ms.`
        : classifyRtdbDbError(err).message,
    };
  } finally {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  }
}

/**
 * Best-effort keepalive HTTPS REST flush directly to Firebase Realtime Database
 * for `pagehide` / `beforeunload` / `visibilitychange: hidden` so scoring actions
 * and newly added players survive an immediate browser refresh.
 */
export function beaconSaveWorkspaceToRtdb(params: {
  userKey: string;
  state: CricketSuiteState;
  deviceId: string;
  allowDeletes?: boolean;
  allowTournamentDeletes?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const safeKey = sanitizeRtdbKey(params.userKey);
  if (!safeKey) return;

  try {
    const { workspaceMeta, tournamentsMap, teamsMap, playersMap, matchesMap, matchSummariesMap } =
      buildWorkspaceRtdbMaps(params.state, params.deviceId);
    const cleanPath = `users/${safeKey}`;
    const url = `${RTDB_DATABASE_URL}/${cleanPath}.json`;
    const canReplaceEntireNode = Boolean(params.allowDeletes && params.allowTournamentDeletes);
    const restBody: Record<string, unknown> = {
      workspace: workspaceMeta,
      updatedAtServer: { '.sv': 'timestamp' },
    };
    if (canReplaceEntireNode) {
      restBody.tournaments = tournamentsMap;
      restBody.teams = teamsMap;
      restBody.players = playersMap;
      restBody.matches = matchesMap;
      restBody.matchSummaries = matchSummariesMap;
    } else {
      for (const [k, v] of Object.entries(tournamentsMap)) {
        restBody[`tournaments/${k}`] = v;
      }
      for (const [k, v] of Object.entries(teamsMap)) {
        restBody[`teams/${k}`] = v;
      }
      for (const [k, v] of Object.entries(playersMap)) {
        restBody[`players/${k}`] = v;
      }
      for (const [k, v] of Object.entries(matchesMap)) {
        restBody[`matches/${k}`] = v;
      }
      for (const [k, v] of Object.entries(matchSummariesMap)) {
        restBody[`matchSummaries/${k}`] = v;
      }
    }
    const serialized = JSON.stringify(restBody);
    const canKeepalive = serialized.length <= 58_000;
    void fetch(url, {
      method: canReplaceEntireNode ? 'PUT' : 'PATCH',
      keepalive: canKeepalive,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: serialized,
    }).catch(() => {});
  } catch {
    // ignore unload flush errors
  }
}

function buildTargetedRtdbPatchPayload(params: {
  state: CricketSuiteState;
  deviceId: string;
  changedTeamIds?: string[];
  changedMatchIds?: string[];
  includeWorkspacePointers?: boolean;
}): {
  revision: number;
  nowMs: number;
  updates: Record<string, unknown>;
  hasEntityChanges: boolean;
} {
  const compact = stripHeavyMediaForWorkspace(params.state);
  const realNow = Date.now();
  const safeStateTs = clampSkewedTimestamp(compact.updatedAt, realNow);
  const nowMs = Math.max(realNow, safeStateTs);
  const revision = Math.max(1, Number(compact.revision) || 1);
  const updates: Record<string, unknown> = {};
  let hasEntityChanges = false;

  const teamIdSet = new Set((params.changedTeamIds || []).filter(Boolean));
  const matchIdSet = new Set((params.changedMatchIds || []).filter(Boolean));

  for (const team of compact.teams || []) {
    if (!team?.id || !teamIdSet.has(team.id)) continue;
    const tKey = sanitizeRtdbKey(team.id);
    const safePlayers = Array.isArray(team.players) ? team.players : [];
    // Never overwrite a team's players node with nothing — write full team object only when safe
    updates[`teams/${tKey}`] = sanitizeForRtdbDeep({
      ...team,
      players: safePlayers,
    });
    for (const player of safePlayers) {
      if (!player?.id) continue;
      updates[`players/${sanitizeRtdbKey(player.id)}`] = sanitizeForRtdbDeep({
        ...player,
        teamId: team.id,
        teamName: team.name,
        updatedAt: nowMs,
      });
    }
    hasEntityChanges = true;
  }

  for (const match of compact.matches || []) {
    if (!match?.id || !matchIdSet.has(match.id)) continue;
    const mKey = sanitizeRtdbKey(match.id);
    updates[`matches/${mKey}`] = sanitizeForRtdbDeep(match);
    updates[`matchSummaries/${mKey}`] = sanitizeForRtdbDeep(
      buildMatchSummary(match, compact.teams || [])
    );
    hasEntityChanges = true;
  }

  if (params.includeWorkspacePointers || hasEntityChanges) {
    updates['workspace/revision'] = revision;
    updates['workspace/updatedAt'] = nowMs;
    updates['workspace/lastModifiedByDevice'] = params.deviceId;
    if (compact.activeTournamentId) {
      updates['workspace/activeTournamentId'] = compact.activeTournamentId;
    }
    if (compact.activeMatchId) {
      updates['workspace/activeMatchId'] = compact.activeMatchId;
    }
    updates['updatedAtServer'] = { '.sv': 'timestamp' };
  }

  return { revision, nowMs, updates, hasEntityChanges };
}

/**
 * Lightweight atomic Firebase RTDB PATCH for ONLY the changed teams, players,
 * and matches (~1–8 KB instead of uploading the entire 1+ MB workspace).
 * Ensures every added player, lineup selection, and scored ball persists
 * immediately in Firebase RTDB even on slow mobile connections.
 */
export async function saveTargetedChangesToRtdb(params: {
  userKey: string;
  state: CricketSuiteState;
  deviceId: string;
  changedTeamIds?: string[];
  changedMatchIds?: string[];
  includeWorkspacePointers?: boolean;
}): Promise<RtdbWorkspaceSaveResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      offline: true,
      revision: Number(params.state.revision) || 0,
      updatedAt: Date.now(),
      error: 'Browser is offline.',
    };
  }

  const safeKey = sanitizeRtdbKey(params.userKey);
  if (!safeKey) {
    return {
      ok: false,
      revision: Number(params.state.revision) || 0,
      updatedAt: Date.now(),
      error: 'Missing user key for RTDB save.',
    };
  }

  const { revision, nowMs, updates } = buildTargetedRtdbPatchPayload(params);
  if (Object.keys(updates).length === 0) {
    return { ok: true, revision, updatedAt: nowMs };
  }

  const basePath = `users/${safeKey}`;
  // Direct HTTPS REST PATCH first for tiny payloads: avoids WebSocket stall/auth-mismatch hangs
  // and completes reliably in ~80–250ms, falling back to SDK `update()` if REST fails.
  const restRes = await writeRtdbJsonViaRest(basePath, 'PATCH', updates, RTDB_REST_TIMEOUT_MS);
  if (restRes.ok) {
    return { ok: true, revision, updatedAt: nowMs };
  }

  try {
    const sdkUpdates: Record<string, unknown> = {};
    for (const [relPath, val] of Object.entries(updates)) {
      sdkUpdates[`${basePath}/${relPath}`] =
        relPath === 'updatedAtServer' ? serverTimestamp() : val;
    }
    await withRtdbTimeout(update(ref(rtdb), sdkUpdates), `patch:${basePath}`, RTDB_WRITE_TIMEOUT_MS);
    return { ok: true, revision, updatedAt: nowMs };
  } catch (sdkErr) {
    const classified = classifyRtdbDbError(sdkErr);
    return {
      ok: false,
      offline: classified.kind === 'offline',
      permissionDenied: Boolean(restRes.permissionDenied || classified.kind === 'permission-error'),
      revision,
      updatedAt: nowMs,
      error: restRes.error || classified.message,
    };
  }
}

/**
 * Tiny (~1–8 KB) `keepalive: true` HTTPS REST PATCH for `pagehide` / `beforeunload` /
 * `visibilitychange: hidden`, guaranteeing the latest players and active match score
 * reach Firebase RTDB even when the user refreshes immediately after clicking.
 */
export function beaconSaveTargetedChangesToRtdb(params: {
  userKey: string;
  state: CricketSuiteState;
  deviceId: string;
  changedTeamIds?: string[];
  changedMatchIds?: string[];
}): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const safeKey = sanitizeRtdbKey(params.userKey);
  if (!safeKey) return;

  try {
    const { updates } = buildTargetedRtdbPatchPayload({
      ...params,
      includeWorkspacePointers: true,
    });
    if (Object.keys(updates).length === 0) return;
    const serialized = JSON.stringify(updates);
    if (serialized.length > 60_000) return;
    const url = `${RTDB_DATABASE_URL}/users/${safeKey}.json`;
    void fetch(url, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: serialized,
    }).catch(() => {});
  } catch {
    // ignore unload flush errors
  }
}

/**
 * Explicitly deletes a single match from EVERY Firebase RTDB node so deleted matches
 * never linger in `matchSummaries`, `liveMatches`, `liveRooms/active`, or resurrect on refresh:
 * - `users/{safeKey}/matches/{mKey}`
 * - `users/{safeKey}/matchSummaries/{mKey}`
 * - `users/{safeKey}/workspace/activeMatchId` (updated if provided)
 * - `liveMatches/{ROOM}/{MATCH}`
 * - `liveRooms/{ROOM}/active` (cleared only if it currently points to the deleted match)
 */
export async function deleteMatchFromRtdb(params: {
  userKey: string;
  roomId?: string;
  matchId: string;
  nextActiveMatchId?: string;
  revision?: number;
  deviceId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const safeKey = sanitizeRtdbKey(params.userKey);
  const rawMatchId = String(params.matchId || '').trim();
  if (!safeKey || !rawMatchId) {
    return { ok: false, error: 'Missing userKey or matchId.' };
  }
  const mKey = sanitizeRtdbKey(rawMatchId);
  const liveMatchKey = rawMatchId.replace(/[.#$[\]/]/g, '_').slice(0, 128) || mKey;
  const nowMs = Date.now();

  const roomCandidates = new Set<string>();
  const pushRoom = (val?: string) => {
    const clean = String(val || '')
      .trim()
      .toUpperCase()
      .replace(/[.#$[\]/\s]/g, '_')
      .slice(0, 64);
    if (clean) roomCandidates.add(clean);
  };
  pushRoom(params.roomId);
  pushRoom(params.userKey);

  const userPatch: Record<string, unknown> = {
    [`matches/${mKey}`]: null,
    [`matchSummaries/${mKey}`]: null,
    updatedAtServer: { '.sv': 'timestamp' },
  };
  if (params.nextActiveMatchId !== undefined) {
    userPatch['workspace/activeMatchId'] = params.nextActiveMatchId || '';
  }
  if (params.revision !== undefined) {
    userPatch['workspace/revision'] = Math.max(1, Math.floor(Number(params.revision) || 1));
  }
  userPatch['workspace/updatedAt'] = nowMs;
  if (params.deviceId) {
    userPatch['workspace/lastModifiedByDevice'] = params.deviceId;
  }

  let userOk = false;
  let lastError = '';

  const userRestRes = await writeRtdbJsonViaRest(
    `users/${safeKey}`,
    'PATCH',
    userPatch,
    RTDB_REST_TIMEOUT_MS
  );
  if (userRestRes.ok) {
    userOk = true;
  } else {
    lastError = userRestRes.error || 'RTDB REST match delete failed.';
    try {
      const sdkUpdates: Record<string, unknown> = {};
      for (const [relPath, val] of Object.entries(userPatch)) {
        sdkUpdates[`users/${safeKey}/${relPath}`] =
          relPath === 'updatedAtServer' ? serverTimestamp() : val;
      }
      await withRtdbTimeout(
        update(ref(rtdb), sdkUpdates),
        `delMatch:users/${safeKey}/${mKey}`,
        RTDB_WRITE_TIMEOUT_MS
      );
      userOk = true;
    } catch (sdkErr) {
      lastError = classifyRtdbDbError(sdkErr).message || lastError;
    }
  }

  // Also clear liveMatches/{ROOM}/{matchId} and stale liveRooms/{ROOM}/active pointers in parallel
  const liveTasks = Array.from(roomCandidates).map(async (cleanRoom) => {
    const liveMatchPath = `liveMatches/${cleanRoom}/${liveMatchKey}`;
    try {
      await fetch(`${RTDB_DATABASE_URL}/${liveMatchPath}.json`, {
        method: 'DELETE',
        keepalive: true,
        headers: { Accept: 'application/json' },
      });
    } catch {
      try {
        await withRtdbTimeout(
          remove(ref(rtdb, liveMatchPath)),
          `del:${liveMatchPath}`,
          RTDB_WRITE_TIMEOUT_MS
        );
      } catch {
        // non-fatal
      }
    }

    const activePath = `liveRooms/${cleanRoom}/active`;
    try {
      const activeRes = await fetchRtdbJsonViaRest(activePath, RTDB_READ_TIMEOUT_MS);
      if (activeRes.ok && activeRes.exists && activeRes.data && typeof activeRes.data === 'object') {
        const rec = activeRes.data as Record<string, unknown>;
        const activeMid = String(rec.matchId || rec.activeMatchId || '').trim();
        const activeSanitized = activeMid.replace(/[.#$[\]/]/g, '_').slice(0, 128);
        if (
          activeMid === rawMatchId ||
          activeMid === mKey ||
          activeSanitized === liveMatchKey
        ) {
          await fetch(`${RTDB_DATABASE_URL}/${activePath}.json`, {
            method: 'DELETE',
            keepalive: true,
            headers: { Accept: 'application/json' },
          });
        }
      }
    } catch {
      // non-fatal
    }
  });

  await Promise.allSettled(liveTasks);
  return userOk ? { ok: true } : { ok: false, error: lastError };
}

async function readSingleRtdbUserNode(safeKey: string): Promise<{
  ok: boolean;
  exists: boolean;
  raw: Record<string, unknown> | null;
  offline?: boolean;
  permissionDenied?: boolean;
  error?: string;
}> {
  const path = `users/${safeKey}`;
  try {
    const snap = await withRtdbTimeout(get(ref(rtdb, path)), path, RTDB_READ_TIMEOUT_MS);
    if (!snap.exists()) {
      return { ok: true, exists: false, raw: null };
    }
    const val = snap.val();
    if (!val || typeof val !== 'object') {
      return { ok: true, exists: false, raw: null };
    }
    return { ok: true, exists: true, raw: val as Record<string, unknown> };
  } catch (sdkErr) {
    const sdkClassified = classifyRtdbDbError(sdkErr);
    // Fallback to HTTPS REST when WebSocket SDK times out or hits network errors
    const restRes = await fetchRtdbJsonViaRest(path, RTDB_REST_TIMEOUT_MS);
    if (restRes.ok) {
      if (!restRes.exists || !restRes.data || typeof restRes.data !== 'object') {
        return { ok: true, exists: false, raw: null };
      }
      return { ok: true, exists: true, raw: restRes.data as Record<string, unknown> };
    }
    return {
      ok: false,
      exists: false,
      raw: null,
      offline: sdkClassified.kind === 'offline',
      permissionDenied: Boolean(restRes.permissionDenied || sdkClassified.kind === 'permission-error'),
      error: restRes.error || sdkClassified.message,
    };
  }
}

export async function loadWorkspaceFromRtdb(
  userKey: string,
  roomId: string,
  userLabel?: string
): Promise<RtdbWorkspaceLoadResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      exists: false,
      offline: true,
      state: null,
      revision: 0,
      updatedAt: 0,
      error: 'Browser is offline.',
    };
  }

  const primaryKey = sanitizeRtdbKey(userKey);
  const roomLowerKey = sanitizeRtdbKey(String(roomId || '').toLowerCase());
  const roomUpperKey = sanitizeRtdbKey(String(roomId || '').toUpperCase());
  const authUidKey =
    !isRtdbProjectMismatch && auth.currentUser?.uid
      ? sanitizeRtdbKey(auth.currentUser.uid, 128)
      : '';
  const candidateKeys = Array.from(
    new Set([primaryKey, roomLowerKey, roomUpperKey, authUidKey].filter((k) => Boolean(k)))
  );

  const results = await Promise.all(
    candidateKeys.map(async (key) => ({
      key,
      res: await readSingleRtdbUserNode(key),
    }))
  );

  let anyOk = false;
  let lastError: string | undefined;
  let lastOffline = false;
  let lastPermissionDenied = false;

  const assembledCandidates: Array<{
    state: CricketSuiteState;
    revision: number;
    updatedAt: number;
    deviceId: string;
    richness: number;
  }> = [];

  for (const { res } of results) {
    if (res.ok) {
      anyOk = true;
      if (res.exists && res.raw) {
        const assembled = assembleStateFromRtdbNode(res.raw, roomId, userLabel);
        if (assembled) {
          const totalPlayers = assembled.state.teams.reduce(
            (sum, t) => sum + (Array.isArray(t.players) ? t.players.length : 0),
            0
          );
          const richness =
            assembled.state.tournaments.length * 1000 +
            assembled.state.matches.length * 100 +
            assembled.state.teams.length * 10 +
            totalPlayers;
          assembledCandidates.push({
            ...assembled,
            richness,
          });
        }
      }
    } else {
      lastError = res.error;
      lastOffline = Boolean(res.offline);
      lastPermissionDenied = Boolean(res.permissionDenied);
    }
  }

  if (assembledCandidates.length > 0) {
    const nowRef = Date.now();
    assembledCandidates.sort((a, b) => {
      // Revision-first ordering so a device with a fast/skewed clock (+2h ahead of UTC)
      // can NEVER override a strictly higher revision saved by another device.
      if (b.revision !== a.revision) {
        return b.revision - a.revision;
      }
      const aTs = clampSkewedTimestamp(a.updatedAt, nowRef);
      const bTs = clampSkewedTimestamp(b.updatedAt, nowRef);
      if (bTs !== aTs) {
        return bTs - aTs;
      }
      return b.richness - a.richness;
    });
    const best = assembledCandidates[0];
    // Union-merge tournaments, teams, and matches across ALL candidate keys so older/expired
    // tournaments stored under any case/UID key variant are NEVER hidden or dropped!
    if (assembledCandidates.length > 1) {
      const tourMap = new Map<string, Tournament>();
      const teamMap = new Map<string, Team>();
      const matchMap = new Map<string, CricketMatch>();
      // Iterate oldest -> newest so newest copy wins on field conflicts while keeping unique old items
      for (const cand of [...assembledCandidates].reverse()) {
        for (const t of cand.state.tournaments || []) {
          if (!t?.id) continue;
          const prevT = tourMap.get(t.id);
          tourMap.set(
            t.id,
            prevT
              ? { ...prevT, ...t, logoUrl: t.logoUrl || prevT.logoUrl || '' }
              : t
          );
        }
        for (const tm of cand.state.teams || []) {
          if (!tm?.id) continue;
          const prevTm = teamMap.get(tm.id);
          if (!prevTm) {
            teamMap.set(tm.id, tm);
          } else {
            const pMap = new Map<string, Player>();
            for (const p of prevTm.players || []) if (p?.id) pMap.set(p.id, p);
            for (const p of tm.players || []) {
              if (!p?.id) continue;
              const prevP = pMap.get(p.id);
              pMap.set(
                p.id,
                prevP ? { ...prevP, ...p, photoUrl: p.photoUrl || prevP.photoUrl } : p
              );
            }
            teamMap.set(tm.id, {
              ...prevTm,
              ...tm,
              logoUrl: tm.logoUrl || prevTm.logoUrl || '',
              players: Array.from(pMap.values()),
            });
          }
        }
        for (const m of cand.state.matches || []) {
          if (!m?.id) continue;
          if (!matchMap.has(m.id)) {
            matchMap.set(m.id, m);
          } else {
            const existingM = matchMap.get(m.id)!;
            const mBalls =
              (existingM.innings?.[0]?.balls?.length || 0) +
              (existingM.innings?.[1]?.balls?.length || 0);
            const nextBalls =
              (m.innings?.[0]?.balls?.length || 0) + (m.innings?.[1]?.balls?.length || 0);
            if (
              m.status === 'completed' ||
              nextBalls > mBalls ||
              (Number(m.createdAt) || 0) >= (Number(existingM.createdAt) || 0)
            ) {
              matchMap.set(m.id, m);
            }
          }
        }
      }
      best.state = {
        ...best.state,
        tournaments: Array.from(tourMap.values()),
        teams: Array.from(teamMap.values()),
        matches: Array.from(matchMap.values()).sort(
          (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
        ),
      };
    }
    return {
      ok: true,
      exists: true,
      state: best.state,
      revision: best.revision,
      updatedAt: best.updatedAt,
      deviceId: best.deviceId,
    };
  }

  if (anyOk) {
    return {
      ok: true,
      exists: false,
      state: null,
      revision: 0,
      updatedAt: 0,
    };
  }

  return {
    ok: false,
    exists: false,
    offline: lastOffline,
    permissionDenied: lastPermissionDenied,
    state: null,
    revision: 0,
    updatedAt: 0,
    error: lastError || `Could not reach Firebase RTDB (${RTDB_DATABASE_URL}).`,
  };
}

function buildWorkspaceRtdbMaps(state: CricketSuiteState, deviceId: string) {
  const compact = stripHeavyMediaForWorkspace(state);
  const realNow = Date.now();
  const nowMs = Math.max(realNow, clampSkewedTimestamp(compact.updatedAt, realNow));
  const revision = Math.max(1, Number(compact.revision) || 1);

  const tournamentsMap: Record<string, unknown> = {};
  for (const t of compact.tournaments || []) {
    if (!t?.id) continue;
    tournamentsMap[sanitizeRtdbKey(t.id)] = sanitizeForRtdbDeep(t);
  }

  const teamsMap: Record<string, unknown> = {};
  const playersMap: Record<string, unknown> = {};
  for (const team of compact.teams || []) {
    if (!team?.id) continue;
    teamsMap[sanitizeRtdbKey(team.id)] = sanitizeForRtdbDeep(team);
    for (const player of team.players || []) {
      if (!player?.id) continue;
      playersMap[sanitizeRtdbKey(player.id)] = sanitizeForRtdbDeep({
        ...player,
        teamId: team.id,
        teamName: team.name,
        updatedAt: nowMs,
      });
    }
  }

  const matchesMap: Record<string, unknown> = {};
  const matchSummariesMap: Record<string, unknown> = {};
  for (const match of compact.matches || []) {
    if (!match?.id) continue;
    const mKey = sanitizeRtdbKey(match.id);
    matchesMap[mKey] = sanitizeForRtdbDeep(match);
    matchSummariesMap[mKey] = sanitizeForRtdbDeep(buildMatchSummary(match, compact.teams || []));
  }

  const workspaceMeta = sanitizeForRtdbDeep({
    activeTournamentId:
      compact.activeTournamentId || compact.tournaments?.[0]?.id || '',
    activeMatchId: compact.activeMatchId || '',
    user: compact.user || {},
    overlay: compact.overlay || {},
    groups: compact.groups || [],
    pointTableOverrides: compact.pointTableOverrides || {},
    pointTableAuditLog: compact.pointTableAuditLog || [],
    fieldPositions: compact.fieldPositions || {},
    revision,
    updatedAt: nowMs,
    lastModifiedByDevice: deviceId,
  });

  return {
    nowMs,
    revision,
    workspaceMeta,
    tournamentsMap,
    teamsMap,
    playersMap,
    matchesMap,
    matchSummariesMap,
  };
}

export async function saveWorkspaceToRtdb(params: {
  userKey: string;
  state: CricketSuiteState;
  deviceId: string;
  allowDeletes?: boolean;
  allowTournamentDeletes?: boolean;
}): Promise<RtdbWorkspaceSaveResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      offline: true,
      revision: Number(params.state.revision) || 0,
      updatedAt: Date.now(),
      error: 'Browser is offline.',
    };
  }

  const safeKey = sanitizeRtdbKey(params.userKey);
  const {
    nowMs,
    revision,
    workspaceMeta,
    tournamentsMap,
    teamsMap,
    playersMap,
    matchesMap,
    matchSummariesMap,
  } = buildWorkspaceRtdbMaps(params.state, params.deviceId);
  const basePath = `users/${safeKey}`;
  // Never replace the entire node (which would wipe old/expired tournaments)
  // unless tournament deletion or full workspace reset was explicitly requested.
  const canReplaceEntireNode = Boolean(params.allowDeletes && params.allowTournamentDeletes);

  try {
    if (canReplaceEntireNode) {
      await withRtdbTimeout(
        set(ref(rtdb, basePath), {
          workspace: workspaceMeta,
          tournaments: tournamentsMap,
          teams: teamsMap,
          players: playersMap,
          matches: matchesMap,
          matchSummaries: matchSummariesMap,
          updatedAtServer: serverTimestamp(),
        }),
        `set:${basePath}`,
        RTDB_WRITE_TIMEOUT_MS
      );
    } else {
      const updates: Record<string, unknown> = {
        [`${basePath}/workspace`]: workspaceMeta,
        [`${basePath}/updatedAtServer`]: serverTimestamp(),
      };
      for (const [k, v] of Object.entries(tournamentsMap)) {
        updates[`${basePath}/tournaments/${k}`] = v;
      }
      for (const [k, v] of Object.entries(teamsMap)) {
        updates[`${basePath}/teams/${k}`] = v;
      }
      for (const [k, v] of Object.entries(playersMap)) {
        updates[`${basePath}/players/${k}`] = v;
      }
      for (const [k, v] of Object.entries(matchesMap)) {
        updates[`${basePath}/matches/${k}`] = v;
      }
      for (const [k, v] of Object.entries(matchSummariesMap)) {
        updates[`${basePath}/matchSummaries/${k}`] = v;
      }
      await withRtdbTimeout(
        update(ref(rtdb), updates),
        `update:${basePath}`,
        RTDB_WRITE_TIMEOUT_MS
      );
    }

    return {
      ok: true,
      revision,
      updatedAt: nowMs,
    };
  } catch (sdkErr) {
    // Fallback to HTTPS REST API whenever the WebSocket SDK stalls, times out, or fails
    // (critical when RTDB is on a different project than Firebase Auth or on strict networks).
    const restBody: Record<string, unknown> = {
      workspace: workspaceMeta,
      updatedAtServer: { '.sv': 'timestamp' },
    };
    if (canReplaceEntireNode) {
      restBody.tournaments = tournamentsMap;
      restBody.teams = teamsMap;
      restBody.players = playersMap;
      restBody.matches = matchesMap;
      restBody.matchSummaries = matchSummariesMap;
    } else {
      for (const [k, v] of Object.entries(tournamentsMap)) {
        restBody[`tournaments/${k}`] = v;
      }
      for (const [k, v] of Object.entries(teamsMap)) {
        restBody[`teams/${k}`] = v;
      }
      for (const [k, v] of Object.entries(playersMap)) {
        restBody[`players/${k}`] = v;
      }
      for (const [k, v] of Object.entries(matchesMap)) {
        restBody[`matches/${k}`] = v;
      }
      for (const [k, v] of Object.entries(matchSummariesMap)) {
        restBody[`matchSummaries/${k}`] = v;
      }
    }

    const restRes = await writeRtdbJsonViaRest(
      basePath,
      canReplaceEntireNode ? 'PUT' : 'PATCH',
      restBody,
      RTDB_REST_TIMEOUT_MS
    );
    if (restRes.ok) {
      return {
        ok: true,
        revision,
        updatedAt: nowMs,
      };
    }

    const classified = classifyRtdbDbError(sdkErr);
    return {
      ok: false,
      offline: classified.kind === 'offline',
      permissionDenied: Boolean(restRes.permissionDenied || classified.kind === 'permission-error'),
      revision,
      updatedAt: nowMs,
      error: restRes.error || classified.message,
    };
  }
}

export function subscribeWorkspaceFromRtdb(params: {
  userKey: string;
  roomId: string;
  deviceId: string;
  userLabel?: string;
  onUpdate: (evt: {
    workspace: CricketSuiteState;
    revision: number;
    updatedAt: number;
    deviceId: string;
  }) => void;
  onError?: (err: { kind: RtdbErrorKind; message: string }) => void;
}): () => void {
  const safeKey = sanitizeRtdbKey(params.userKey);
  const metaRef = ref(rtdb, `users/${safeKey}/workspace`);
  let disposed = false;
  let fetching = false;
  let lastSeenRevision = 0;
  let lastSeenUpdatedAt = 0;
  let initialized = false;

  const unsubscribe = onValue(
    metaRef,
    (snap) => {
      if (disposed || !snap.exists()) {
        initialized = true;
        return;
      }
      const meta = (snap.val() as Record<string, unknown> | null) || {};
      const deviceId =
        typeof meta.lastModifiedByDevice === 'string' ? meta.lastModifiedByDevice : '';
      const revision = Number(meta.revision) || 0;
      const updatedAt = Number(meta.updatedAt) || 0;

      // Instant O(1) skip for our own writes — NEVER downloads or parses the full DB tree!
      if (deviceId && deviceId === params.deviceId) {
        lastSeenRevision = Math.max(lastSeenRevision, revision);
        lastSeenUpdatedAt = Math.max(lastSeenUpdatedAt, updatedAt);
        initialized = true;
        return;
      }

      if (
        initialized &&
        revision <= lastSeenRevision &&
        updatedAt <= lastSeenUpdatedAt + 500
      ) {
        return;
      }

      initialized = true;
      lastSeenRevision = Math.max(lastSeenRevision, revision);
      lastSeenUpdatedAt = Math.max(lastSeenUpdatedAt, updatedAt);

      // Only pull the full workspace when a DIFFERENT device actually wrote newer data
      if (fetching) return;
      fetching = true;
      void loadWorkspaceFromRtdb(params.userKey, params.roomId, params.userLabel)
        .then((res) => {
          if (disposed || !res.ok || !res.state) return;
          if (res.deviceId && res.deviceId === params.deviceId) return;
          params.onUpdate({
            workspace: res.state,
            revision: res.revision || revision,
            updatedAt: res.updatedAt || updatedAt,
            deviceId: res.deviceId || deviceId,
          });
        })
        .catch(() => {
          // ignore transient fetch errors; next meta update or reconnect will retry
        })
        .finally(() => {
          fetching = false;
        });
    },
    (err) => {
      if (!disposed) {
        params.onError?.(classifyRtdbDbError(err));
      }
    }
  );

  return () => {
    disposed = true;
    unsubscribe();
  };
}

// ============================================================================
// Persistent Tournament Unlock Codes (`tournamentCodes/{code}`)
// Survives refresh & redeployment; atomic redemption via `runTransaction`.
// ============================================================================

function computeCodeExpiryState(record: TournamentUnlockCodeRecord): TournamentUnlockCodeRecord {
  const nowMs = Date.now();
  const expiresMs = record.expires_at ? Date.parse(record.expires_at) : NaN;
  const isExpired = Number.isFinite(expiresMs) && nowMs >= expiresMs;
  const remainingDays = Number.isFinite(expiresMs)
    ? Math.max(0, Math.ceil((expiresMs - nowMs) / 86_400_000))
    : record.duration_days;
  const createdList = Array.isArray(record.created_tournaments) ? record.created_tournaments : [];
  return {
    ...record,
    created_tournaments: createdList,
    tournaments_created_count: createdList.length,
    is_expired: isExpired,
    remaining_days: isExpired ? 0 : remainingDays,
  };
}

export async function listTournamentCodesFromRtdb(): Promise<TournamentUnlockCodeRecord[]> {
  const snap = await get(ref(rtdb, 'tournamentCodes'));
  if (!snap.exists()) return [];
  const raw = snap.val() as Record<string, TournamentUnlockCodeRecord>;
  return Object.values(raw)
    .filter((r): r is TournamentUnlockCodeRecord => Boolean(r && r.code))
    .map(computeCodeExpiryState)
    .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));
}

export async function createTournamentCodeInRtdb(input: {
  code: string;
  durationDays: number;
  assignedCustomerId?: string | null;
  customerLabel?: string;
  createdBy: string;
}): Promise<TournamentUnlockCodeRecord> {
  const safeDays = Math.max(1, Math.min(365, Math.floor(input.durationDays || 1)));
  const cleanCode = input.code.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  const nowIso = new Date().toISOString();
  const record: TournamentUnlockCodeRecord = {
    code: cleanCode,
    duration_days: safeDays,
    price_per_day_inr: TOURNAMENT_PRICE_PER_DAY_INR,
    total_price_inr: safeDays * TOURNAMENT_PRICE_PER_DAY_INR,
    assigned_customer_id: input.assignedCustomerId?.trim().toUpperCase() || null,
    customer_label: (input.customerLabel || '').trim().slice(0, 120),
    status: 'ACTIVE' as TournamentCodeStatus,
    created_by: input.createdBy.slice(0, 64),
    created_at: nowIso,
    redeemed_by_customer_id: null,
    redeemed_by_name: null,
    redeemed_at: null,
    consumed_tournament_id: null,
    consumed_tournament_name: null,
    consumed_dates: null,
    consumed_at: null,
    revoked_at: null,
    updated_at: nowIso,
    expires_at: null,
    created_tournaments: [],
    tournaments_created_count: 0,
  };
  await set(ref(rtdb, `tournamentCodes/${sanitizeRtdbKey(cleanCode, 40)}`), sanitizeForRtdbDeep(record));
  return computeCodeExpiryState(record);
}

export async function revokeTournamentCodeInRtdb(code: string): Promise<void> {
  const cleanCode = code.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  const nowIso = new Date().toISOString();
  await update(ref(rtdb, `tournamentCodes/${sanitizeRtdbKey(cleanCode, 40)}`), {
    status: 'REVOKED',
    revoked_at: nowIso,
    updated_at: nowIso,
  });
}

export async function redeemTournamentCodeInRtdb(params: {
  code: string;
  customerId: string;
  customerName: string;
}): Promise<{ ok: boolean; pass?: TournamentUnlockCodeRecord; error?: string }> {
  const cleanCode = params.code.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  const cleanCustomer = params.customerId.trim().toUpperCase();
  const codeRef = ref(rtdb, `tournamentCodes/${sanitizeRtdbKey(cleanCode, 40)}`);
  let errorMsg = '';

  const result = await runTransaction(codeRef, (current: TournamentUnlockCodeRecord | null) => {
    if (!current || !current.code) {
      errorMsg = 'Tournament Unlock Code not found.';
      return current;
    }
    if (current.status === 'REVOKED') {
      errorMsg = 'This Tournament Unlock Code has been revoked by Admin.';
      return undefined;
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    if (current.status === 'REDEEMED' || current.status === 'USED') {
      if (current.redeemed_by_customer_id?.toUpperCase() !== cleanCustomer) {
        errorMsg = 'This code has already been redeemed by another account.';
        return undefined;
      }
      const expMs = current.expires_at ? Date.parse(current.expires_at) : NaN;
      if (Number.isFinite(expMs) && nowMs >= expMs) {
        errorMsg = 'This Tournament Unlock Code has expired.';
        return undefined;
      }
      return current;
    }
    const expiresAtIso = new Date(nowMs + current.duration_days * 86_400_000).toISOString();
    return {
      ...current,
      status: 'REDEEMED',
      redeemed_by_customer_id: cleanCustomer,
      redeemed_by_name: params.customerName || cleanCustomer,
      redeemed_at: nowIso,
      expires_at: expiresAtIso,
      updated_at: nowIso,
    };
  });

  if (errorMsg || !result.committed || !result.snapshot.exists()) {
    return { ok: false, error: errorMsg || 'Could not redeem unlock code.' };
  }
  return {
    ok: true,
    pass: computeCodeExpiryState(result.snapshot.val() as TournamentUnlockCodeRecord),
  };
}

export async function recordTournamentCreatedWithCodeInRtdb(params: {
  code: string;
  customerId: string;
  tournamentId: string;
  tournamentName: string;
  selectedDates: string[];
}): Promise<{ ok: boolean; pass?: TournamentUnlockCodeRecord; error?: string }> {
  const cleanCode = params.code.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  const cleanCustomer = params.customerId.trim().toUpperCase();
  const codeRef = ref(rtdb, `tournamentCodes/${sanitizeRtdbKey(cleanCode, 40)}`);
  let errorMsg = '';

  const result = await runTransaction(codeRef, (current: TournamentUnlockCodeRecord | null) => {
    if (!current || !current.code) {
      errorMsg = 'Tournament Unlock Code not found.';
      return current;
    }
    if (current.status === 'REVOKED') {
      errorMsg = 'This code was revoked by Admin.';
      return undefined;
    }
    if (current.redeemed_by_customer_id?.toUpperCase() !== cleanCustomer) {
      errorMsg = 'This code belongs to a different account.';
      return undefined;
    }
    const expMs = current.expires_at ? Date.parse(current.expires_at) : NaN;
    if (!Number.isFinite(expMs) || Date.now() >= expMs) {
      errorMsg = 'This Tournament Unlock Pass has expired.';
      return undefined;
    }
    const nowIso = new Date().toISOString();
    const entry: CreatedTournamentEntry = {
      id: params.tournamentId,
      name: params.tournamentName,
      dates: params.selectedDates || [],
      created_at: nowIso,
    };
    const existingList = Array.isArray(current.created_tournaments)
      ? current.created_tournaments
      : [];
    const nextList = existingList.some((x) => x.id === params.tournamentId)
      ? existingList
      : [...existingList, entry];
    return {
      ...current,
      consumed_tournament_id: params.tournamentId,
      consumed_tournament_name: params.tournamentName,
      consumed_dates: params.selectedDates || [],
      consumed_at: nowIso,
      created_tournaments: nextList,
      tournaments_created_count: nextList.length,
      updated_at: nowIso,
    };
  });

  if (errorMsg || !result.committed || !result.snapshot.exists()) {
    return { ok: false, error: errorMsg || 'Could not record tournament under unlock code.' };
  }
  return {
    ok: true,
    pass: computeCodeExpiryState(result.snapshot.val() as TournamentUnlockCodeRecord),
  };
}

// ============================================================================
// Kabaddi Live Board (`liveKabaddi/{roomId}`)
// ============================================================================

export async function pushKabaddiBoardToRtdb(
  roomId: string,
  state: KabaddiScoreboardState,
  deviceId: string
): Promise<boolean> {
  const safeRoom = sanitizeRtdbKey(roomId.toUpperCase(), 64);
  try {
    await set(
      ref(rtdb, `liveKabaddi/${safeRoom}`),
      sanitizeForRtdbDeep({
        roomId: safeRoom,
        ownerUid: auth.currentUser?.uid || '',
        boardState: state,
        revision: Number(state.revision) || 1,
        updatedAt: Date.now(),
        deviceId,
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function subscribeKabaddiBoardFromRtdb(
  roomId: string,
  onData: (board: KabaddiScoreboardState) => void,
  onStatus?: (status: 'connected' | 'reconnecting' | 'permission-error') => void
): () => void {
  const safeRoom = sanitizeRtdbKey(roomId.toUpperCase(), 64);
  const boardRef = ref(rtdb, `liveKabaddi/${safeRoom}`);
  return onValue(
    boardRef,
    (snap) => {
      onStatus?.('connected');
      if (!snap.exists()) return;
      const val = snap.val() as { boardState?: KabaddiScoreboardState };
      if (val?.boardState) {
        onData(val.boardState);
      }
    },
    (err) => {
      const classified = classifyRtdbDbError(err);
      onStatus?.(classified.kind === 'permission-error' ? 'permission-error' : 'reconnecting');
    }
  );
}

// ============================================================================
// Theme Unlocks Live Listener (`userThemeUnlocks/{userId}`)
// ============================================================================

export function subscribeUserThemeUnlocksRtdb(
  userId: string,
  onUnlocks: (rawUnlockedThemes: Record<string, unknown>) => void
): () => void {
  const safeId = sanitizeRtdbKey(userId.toUpperCase(), 64);
  const unlockRef = ref(rtdb, `userThemeUnlocks/${safeId}/unlockedThemes`);
  return onValue(
    unlockRef,
    (snap) => {
      if (!snap.exists()) return;
      const val = snap.val();
      if (val && typeof val === 'object') {
        onUnlocks(val as Record<string, unknown>);
      }
    },
    () => {
      // Non-fatal if node doesn't exist yet or rules restrict reads
    }
  );
}

// ============================================================================
// Access Accounts Cleanup Helper
// ============================================================================

export async function removeRtdbNode(path: string): Promise<void> {
  await remove(ref(rtdb, path));
}
