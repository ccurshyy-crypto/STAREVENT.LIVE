import {
  get,
  goOffline,
  goOnline,
  onValue,
  ref,
  serverTimestamp,
  set,
  update,
} from 'firebase/database';
import { auth, isRtdbProjectMismatch, rtdb, RTDB_DATABASE_URL } from '../firebase';
import {
  calcRunRate,
  createInitialCricketSuiteState,
  ensureMatchInningsIntegrity,
  formatOvers,
  getActiveTournament,
} from '../data/cricketSampleData';
import { toSafeArray, toSafeTimestampMs, unwrapFirestoreValues } from './safeRender';
import type {
  LiveTournamentSummary,
} from './firestoreLiveSync';
import type {
  CricketMatch,
  CricketSuiteState,
  OverlayControlState,
  OverlayThemeId,
  Team,
  Tournament,
} from '../types/cricketSuite';

export type LiveSyncConnectionStatus =
  | 'connected'
  | 'syncing'
  | 'reconnecting'
  | 'offline'
  | 'permission-error'
  | 'network-error'
  | 'auth-required';

export interface RtdbConnectionSnapshot {
  status: LiveSyncConnectionStatus;
  infoConnected: boolean;
  isWriting: boolean;
  errorKind: 'permission' | 'network' | null;
  errorMessage: string | null;
  lastUpdatedAt: number | null;
  lastLatencyMs: number | null;
  databaseUrl: string;
}

export interface RtdbLiveMatchPayload {
  version: 1;
  roomId: string;
  ownerUid?: string;
  matchId: string;
  activeMatchId: string;
  activeTournamentId: string;
  matchStatus: 'upcoming' | 'live' | 'completed' | 'archived';
  isCompleted?: boolean;
  runs: number;
  wickets: number;
  oversText: string;
  legalBalls: number;
  extrasTotal: number;
  target: number;
  crr: string;
  rrr: string;
  strikerId: string;
  strikerName: string;
  nonStrikerId: string;
  nonStrikerName: string;
  bowlerId: string;
  bowlerName: string;
  battingTeamCode: string;
  bowlingTeamCode: string;
  themeId: OverlayThemeId;
  revision: number;
  seq: number;
  lastActionId: string;
  deviceId: string;
  forceReset?: boolean;
  updatedAtMs: number;
  updatedAt: number | object;
  matchState: CricketMatch;
  teams: Team[];
  overlayState: OverlayControlState;
  tournamentSummary: LiveTournamentSummary;
}

const INVALID_RTDB_KEY_CHARS_RE = /[^a-zA-Z0-9_-]/g;

export function sanitizeRtdbRoomId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(INVALID_RTDB_KEY_CHARS_RE, '_')
    .slice(0, 64);
  return cleaned || 'DEFAULT_ROOM';
}

export function sanitizeRtdbMatchId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(INVALID_RTDB_KEY_CHARS_RE, '_')
    .slice(0, 128);
  return cleaned || 'default_match';
}

export function getRtdbMatchPath(roomId: string, matchId: string): string {
  return `liveMatches/${sanitizeRtdbRoomId(roomId)}/${sanitizeRtdbMatchId(matchId)}`;
}

export function getRtdbRoomActivePath(roomId: string): string {
  return `liveRooms/${sanitizeRtdbRoomId(roomId)}/active`;
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function sanitizeRtdbObjectKey(key: string): string {
  return String(key || 'k').replace(/[.#$\[\]/]/g, '_');
}

function sanitizeForRtdb<T>(value: T): T {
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
      .map((item) => sanitizeForRtdb(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (rawVal === undefined) continue;
    const safeKey = sanitizeRtdbObjectKey(rawKey);
    out[safeKey] = sanitizeForRtdb(rawVal);
  }
  return out as T;
}

function resolveThemeId(raw: unknown): OverlayThemeId {
  if (
    raw === 'lightning-pro' ||
    raw === 'carbon-red-pro' ||
    raw === 'ispl-pro' ||
    raw === 'star-pulse-pro' ||
    raw === 'wc-16x9-pro' ||
    raw === 'cpl-pro'
  ) {
    return raw;
  }
  return 'lightning-pro';
}

function resolveMatchStatus(raw: unknown): 'upcoming' | 'live' | 'completed' | 'archived' {
  if (raw === 'upcoming' || raw === 'not_started') return 'upcoming';
  if (raw === 'completed') return 'completed';
  if (raw === 'archived') return 'archived';
  return 'live';
}

export function isMatchMarkedCompleted(
  match: Partial<CricketMatch> | null | undefined
): boolean {
  if (!match) return false;
  if (match.status === 'completed' || Boolean(match.matchCompletedConfirmed)) {
    return true;
  }
  const inn2 = match.innings?.[1];
  return Boolean(inn2?.completed);
}

/**
 * Strict one-way match status lock:
 * Once a match is marked `completed` (or `matchCompletedConfirmed: true`),
 * no incoming snapshot, page refresh, or re-mount may EVER revert it back to
 * `live`, `innings_break`, `not_started`, or "Match is going on".
 */
export function enforceOneWayMatchStatus(
  incoming: CricketMatch,
  existing?: CricketMatch | null
): CricketMatch {
  const existingCompleted = isMatchMarkedCompleted(existing);
  const incomingCompleted = isMatchMarkedCompleted(incoming);
  if (!existingCompleted && !incomingCompleted) {
    return incoming;
  }
  const safeInnings = ensureMatchInningsIntegrity(incoming).innings;
  const lockedInnings: CricketMatch['innings'] = [
    {
      ...safeInnings[0],
      completed: true,
      pendingBowlerChange: false,
      pendingNewBatter: false,
      pendingBatterSlot: undefined,
    },
    {
      ...safeInnings[1],
      completed: true,
      pendingBowlerChange: false,
      pendingNewBatter: false,
      pendingBatterSlot: undefined,
    },
  ];
  return {
    ...incoming,
    status: 'completed',
    matchCompletedConfirmed: true,
    resultText:
      incoming.resultText?.trim() ||
      existing?.resultText?.trim() ||
      'Match Completed',
    endsAt: incoming.endsAt || existing?.endsAt || '',
    innings: lockedInnings,
  };
}

function findPlayerName(teams: Team[], playerId: string | null | undefined): string {
  if (!playerId) return '';
  for (const team of teams) {
    const found = team.players.find((p) => p.id === playerId);
    if (found) return found.name;
  }
  return '';
}

export function classifyRtdbError(error: unknown): {
  kind: 'permission' | 'network';
  message: string;
} {
  const rawMessage =
    error instanceof Error ? error.message : typeof error === 'string' ? error : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const combined = `${code} ${rawMessage}`.toLowerCase();

  if (
    combined.includes('permission_denied') ||
    combined.includes('permission denied') ||
    combined.includes('unauthorized') ||
    combined.includes('missing or insufficient permissions')
  ) {
    return {
      kind: 'permission',
      message: isRtdbProjectMismatch
        ? `Firebase RTDB Permission Denied on ${RTDB_DATABASE_URL}. Publish rules on that RTDB (note: Auth project differs from RTDB host, so auth.uid rules will reject tokens until both use the same Firebase project).`
        : `Firebase RTDB Permission Denied on ${RTDB_DATABASE_URL}. Check Realtime Database security rules for liveMatches and liveRooms.`,
    };
  }

  if (
    combined.includes('has been deactivated') ||
    combined.includes('deactivated') ||
    combined.includes('423')
  ) {
    return {
      kind: 'permission',
      message: `Firebase RTDB (${RTDB_DATABASE_URL}) is deactivated by Firebase (HTTP 423). Reactivate it in Firebase Console or switch to a new Realtime Database URL.`,
    };
  }

  return {
    kind: 'network',
    message:
      rawMessage.trim() ||
      `Network error reaching Firebase RTDB (${RTDB_DATABASE_URL}). Reconnecting automatically...`,
  };
}

// ============================================================================
// Single shared `.info/connected` + error status manager (no duplicate listeners)
// ============================================================================

const RTDB_PUSH_TIMEOUT_MS = 18_000;
const RTDB_READ_TIMEOUT_MS = 15_000;
const RTDB_DISCONNECT_DEBOUNCE_MS = 4_000;

let sharedInfoConnected = false;
let sharedDisconnectDebounced = false;
let disconnectDebounceTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
let sharedIsWriting = false;
let sharedErrorKind: 'permission' | 'network' | null = null;
let sharedErrorMessage: string | null = null;
let sharedLastUpdatedAt: number | null = null;
let sharedLastLatencyMs: number | null = null;
let infoConnectedUnsub: (() => void) | null = null;
let onlineHandlersAttached = false;
const connectionSubscribers = new Set<(snap: RtdbConnectionSnapshot) => void>();
const reconnectListeners = new Set<() => void>();

function clearDisconnectDebounce(): void {
  if (disconnectDebounceTimer !== null) {
    globalThis.clearTimeout(disconnectDebounceTimer);
    disconnectDebounceTimer = null;
  }
  sharedDisconnectDebounced = false;
}

let sharedDbDeactivated = false;
let deactivationProbeInFlight = false;

function probeRtdbDeactivatedStatus(): void {
  if (sharedDbDeactivated || deactivationProbeInFlight || typeof fetch !== 'function') {
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  deactivationProbeInFlight = true;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? globalThis.setTimeout(() => controller.abort(), 5000) : null;
  fetch(`${RTDB_DATABASE_URL}/.json?shallow=true`, {
    method: 'GET',
    cache: 'no-store',
    signal: controller?.signal,
  })
    .then(async (res) => {
      if (res.status === 423) {
        sharedDbDeactivated = true;
        clearDisconnectDebounce();
        sharedErrorKind = 'permission';
        sharedErrorMessage = `Firebase RTDB (${RTDB_DATABASE_URL}) is deactivated by Firebase (HTTP 423). Reactivate it in Firebase Console or switch to a new Realtime Database URL.`;
        notifyConnectionSubscribers();
        return;
      }
      if (!res.ok && res.status === 404) {
        sharedDbDeactivated = true;
        clearDisconnectDebounce();
        sharedErrorKind = 'permission';
        sharedErrorMessage = `Firebase RTDB (${RTDB_DATABASE_URL}) was not found (HTTP 404). Update VITE_FIREBASE_DATABASE_URL to an active Realtime Database.`;
        notifyConnectionSubscribers();
      }
    })
    .catch(() => {
      // ignore transient network probe error
    })
    .finally(() => {
      deactivationProbeInFlight = false;
      if (timer !== null) globalThis.clearTimeout(timer);
    });
}

function scheduleDisconnectDebounce(): void {
  if (sharedDbDeactivated || sharedInfoConnected || sharedDisconnectDebounced || disconnectDebounceTimer !== null) {
    return;
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  disconnectDebounceTimer = globalThis.setTimeout(() => {
    disconnectDebounceTimer = null;
    if (sharedDbDeactivated || sharedInfoConnected) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    probeRtdbDeactivatedStatus();
    sharedDisconnectDebounced = true;
    if (!sharedErrorKind && !sharedErrorMessage) {
      sharedErrorKind = 'network';
      sharedErrorMessage =
        'Connection to Firebase RTDB interrupted. Tap Retry or wait for auto-reconnect.';
    } else if (sharedErrorKind === 'network' && !sharedErrorMessage) {
      sharedErrorMessage =
        'Connection to Firebase RTDB interrupted. Tap Retry or wait for auto-reconnect.';
    }
    notifyConnectionSubscribers();
  }, RTDB_DISCONNECT_DEBOUNCE_MS);
}

function computeSnapshot(): RtdbConnectionSnapshot {
  const isBrowserOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  let status: LiveSyncConnectionStatus;

  if (isBrowserOffline) {
    status = 'offline';
  } else if (sharedErrorKind === 'permission') {
    status = 'permission-error';
  } else if (sharedInfoConnected) {
    status = sharedIsWriting ? 'syncing' : 'connected';
  } else if (sharedDisconnectDebounced) {
    // Only surface Net Err after `.info/connected` has stayed false for >= 4 seconds
    status = 'network-error';
  } else {
    status = 'reconnecting';
  }

  return {
    status,
    infoConnected: sharedInfoConnected,
    isWriting: sharedIsWriting,
    errorKind: status === 'permission-error' ? 'permission' : status === 'network-error' ? 'network' : null,
    errorMessage:
      status === 'permission-error' || status === 'network-error' ? sharedErrorMessage : null,
    lastUpdatedAt: sharedLastUpdatedAt,
    lastLatencyMs: sharedLastLatencyMs,
    databaseUrl: RTDB_DATABASE_URL,
  };
}

function notifyConnectionSubscribers(): void {
  const snap = computeSnapshot();
  connectionSubscribers.forEach((cb) => {
    try {
      cb(snap);
    } catch {
      // ignore subscriber callback error
    }
  });
}

export function resumeRtdbConnection(): void {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    goOnline(rtdb);
  } catch {
    // ignore SDK transition error
  }
}

export function forceReconnectRtdb(): void {
  if (reconnectTimer !== null) {
    globalThis.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  sharedDbDeactivated = false;
  clearDisconnectDebounce();
  if (sharedErrorKind === 'network' || sharedErrorMessage?.includes('HTTP 423') || sharedErrorMessage?.includes('HTTP 404')) {
    sharedErrorKind = null;
    sharedErrorMessage = null;
  }
  sharedInfoConnected = false;
  notifyConnectionSubscribers();

  try {
    goOffline(rtdb);
  } catch {
    // ignore
  }

  reconnectTimer = globalThis.setTimeout(() => {
    reconnectTimer = null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notifyConnectionSubscribers();
      return;
    }
    try {
      goOnline(rtdb);
    } catch {
      // ignore
    }
    reconnectListeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // ignore listener re-attach error
      }
    });
    scheduleDisconnectDebounce();
    notifyConnectionSubscribers();
  }, 80);
}

function handleBrowserOnline(): void {
  clearDisconnectDebounce();
  if (sharedErrorKind === 'network') {
    sharedErrorKind = null;
    sharedErrorMessage = null;
  }
  resumeRtdbConnection();
  scheduleDisconnectDebounce();
  notifyConnectionSubscribers();
}

function handleBrowserOffline(): void {
  clearDisconnectDebounce();
  sharedInfoConnected = false;
  notifyConnectionSubscribers();
}

function handleVisibilityChange(): void {
  if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  resumeRtdbConnection();
  if (!sharedInfoConnected) {
    scheduleDisconnectDebounce();
  }
}

function ensureConnectionListeners(): void {
  if (!infoConnectedUnsub) {
    try {
      const connectedRef = ref(rtdb, '.info/connected');
      infoConnectedUnsub = onValue(
        connectedRef,
        (snapshot) => {
          const connected = Boolean(snapshot.val());
          sharedInfoConnected = connected;
          if (connected) {
            clearDisconnectDebounce();
            if (sharedErrorKind === 'network') {
              sharedErrorKind = null;
              sharedErrorMessage = null;
            }
          } else {
            scheduleDisconnectDebounce();
          }
          notifyConnectionSubscribers();
        },
        (err) => {
          const classified = classifyRtdbError(err);
          sharedInfoConnected = false;
          if (classified.kind === 'permission') {
            clearDisconnectDebounce();
            sharedErrorKind = 'permission';
            sharedErrorMessage = classified.message;
          } else {
            sharedErrorKind = 'network';
            sharedErrorMessage = classified.message;
            scheduleDisconnectDebounce();
          }
          notifyConnectionSubscribers();
        }
      );
    } catch (err) {
      const classified = classifyRtdbError(err);
      sharedErrorKind = classified.kind;
      sharedErrorMessage = classified.message;
      if (classified.kind === 'network') {
        scheduleDisconnectDebounce();
      }
    }
  }

  if (typeof window !== 'undefined' && !onlineHandlersAttached) {
    onlineHandlersAttached = true;
    window.addEventListener('online', handleBrowserOnline);
    window.addEventListener('offline', handleBrowserOffline);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
  }
}

function teardownConnectionListenersIfIdle(): void {
  if (connectionSubscribers.size > 0) return;
  clearDisconnectDebounce();
  if (reconnectTimer !== null) {
    globalThis.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (infoConnectedUnsub) {
    try {
      infoConnectedUnsub();
    } catch {
      // ignore
    }
    infoConnectedUnsub = null;
  }
  if (typeof window !== 'undefined' && onlineHandlersAttached) {
    onlineHandlersAttached = false;
    window.removeEventListener('online', handleBrowserOnline);
    window.removeEventListener('offline', handleBrowserOffline);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
  }
}

export function getRtdbConnectionSnapshot(): RtdbConnectionSnapshot {
  return computeSnapshot();
}

export function subscribeRtdbConnectionStatus(
  callback: (snap: RtdbConnectionSnapshot) => void
): () => void {
  connectionSubscribers.add(callback);
  ensureConnectionListeners();
  try {
    callback(computeSnapshot());
  } catch {
    // ignore
  }
  return () => {
    connectionSubscribers.delete(callback);
    teardownConnectionListenersIfIdle();
  };
}

function recordRtdbSuccess(updatedAtMs: number, latencyMs?: number): void {
  clearDisconnectDebounce();
  sharedErrorKind = null;
  sharedErrorMessage = null;
  sharedIsWriting = false;
  sharedInfoConnected = true;
  if (updatedAtMs > 0) {
    sharedLastUpdatedAt = Math.max(sharedLastUpdatedAt ?? 0, updatedAtMs);
  }
  if (typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0) {
    sharedLastLatencyMs = Math.round(latencyMs);
  }
  notifyConnectionSubscribers();
}

function recordRtdbFailure(err: unknown): { kind: 'permission' | 'network'; message: string } {
  const classified = classifyRtdbError(err);
  sharedIsWriting = false;
  if (classified.kind === 'permission') {
    clearDisconnectDebounce();
    sharedErrorKind = 'permission';
    sharedErrorMessage = classified.message;
  } else {
    // Keep Net Err strictly tied to `.info/connected` with a 4-second debounce
    sharedErrorKind = 'network';
    sharedErrorMessage = classified.message;
    if (!sharedInfoConnected) {
      scheduleDisconnectDebounce();
    }
  }
  notifyConnectionSubscribers();
  return classified;
}

// ============================================================================
// Payload builder & direct RTDB writes
// ============================================================================

export function buildRtdbLiveMatchPayload(params: {
  state: CricketSuiteState;
  roomId: string;
  actionId: string;
  deviceId: string;
  seq: number;
  forceReset?: boolean;
}): RtdbLiveMatchPayload | null {
  const { state, roomId, actionId, deviceId, seq, forceReset } = params;
  const cleanRoomId = sanitizeRtdbRoomId(roomId);
  if (!cleanRoomId) return null;

  const activeTour = getActiveTournament(state.tournaments, state.activeTournamentId);
  const eligibleMatches = activeTour
    ? state.matches.filter((m) => m.tournamentId === activeTour.id)
    : state.matches;
  const activeMatch =
    eligibleMatches.find((m) => m.id === state.activeMatchId) ?? eligibleMatches[0];
  if (!activeMatch?.id) return null;

  const cleanMatchId = sanitizeRtdbMatchId(activeMatch.id);
  const inn = activeMatch.innings[activeMatch.currentInningsIndex] ?? activeMatch.innings[0];
  const playingTeams = state.teams
    .filter((t) => t.id === activeMatch.team1Id || t.id === activeMatch.team2Id)
    .slice(0, 4);

  const batTeam = playingTeams.find((t) => t.id === inn.battingTeamId) ?? playingTeams[0];
  const bowlTeam = playingTeams.find((t) => t.id === inn.bowlingTeamId) ?? playingTeams[1];

  const extrasTotal =
    (inn.extras?.wd ?? 0) +
    (inn.extras?.nb ?? 0) +
    (inn.extras?.bye ?? 0) +
    (inn.extras?.lb ?? 0) +
    (inn.extras?.penalty ?? 0);

  const crrVal = calcRunRate(inn.runs, inn.legalBalls);
  const oversLimit = inn.maxOvers || activeMatch.oversPerInnings || 20;
  const maxBalls = Math.max(1, oversLimit * 6);
  const ballsRemaining = Math.max(0, maxBalls - inn.legalBalls);
  const targetVal = activeMatch.currentInningsIndex === 1 ? Math.max(0, inn.target ?? 0) : 0;
  const runsNeeded = targetVal > 0 ? Math.max(0, targetVal - inn.runs) : 0;
  const rrrVal =
    targetVal > 0 && ballsRemaining > 0
      ? ((runsNeeded / ballsRemaining) * 6).toFixed(2)
      : '';

  const tournament = state.tournaments.find((t) => t.id === activeMatch.tournamentId);
  const tournamentSummary: LiveTournamentSummary = {
    id: clampString(tournament?.id || activeMatch.tournamentId || 'default', 128),
    name: clampString(tournament?.name || 'Live Tournament', 120),
    format: clampString(tournament?.matchFormat || 'T20', 24),
    oversPerInnings: clampInt(
      tournament?.oversPerInnings ?? activeMatch.oversPerInnings ?? 20,
      1,
      100
    ),
    startDate: clampString(tournament?.startDate || '', 32),
    endDate: clampString(tournament?.endDate || '', 32),
    status: clampString(tournament?.status || 'active', 24),
    isActive: tournament ? Boolean(tournament.isActive) : true,
    venue: clampString(tournament?.location || activeMatch.venue || '', 120),
  };

  // Strip oversized inline base64 data URIs so RTDB updates stay lean and sync in milliseconds
  // (all https:// URLs and cached HD media in applyRtdbPayloadToSuiteState are preserved intact)
  const MAX_INLINE_LOGO_CHARS = 24_000;
  const MAX_INLINE_PLAYER_PHOTO_CHARS = 8_000;
  const leanTeams: Team[] = playingTeams.map((team) => ({
    ...team,
    logoUrl:
      typeof team.logoUrl === 'string' &&
      team.logoUrl.startsWith('data:image/') &&
      team.logoUrl.length > MAX_INLINE_LOGO_CHARS
        ? ''
        : team.logoUrl || '',
    players: Array.isArray(team.players)
      ? team.players.map((p) => ({
          ...p,
          photoUrl:
            typeof p.photoUrl === 'string' &&
            p.photoUrl.startsWith('data:image/') &&
            p.photoUrl.length > MAX_INLINE_PLAYER_PHOTO_CHARS
              ? ''
              : p.photoUrl || '',
        }))
      : [],
  }));

  const trimmedBallsLimit = 180;
  const safeActiveMatch = ensureMatchInningsIntegrity(activeMatch);
  const compactMatch: CricketMatch = {
    ...safeActiveMatch,
    undoStack: [],
    innings: safeActiveMatch.innings.map((inningsItem, idx) => {
      const safeBalls = Array.isArray(inningsItem.balls) ? inningsItem.balls : [];
      return {
        ...inningsItem,
        battingOrder: Array.isArray(inningsItem.battingOrder) ? inningsItem.battingOrder : [],
        balls:
          idx === safeActiveMatch.currentInningsIndex && safeBalls.length > trimmedBallsLimit
            ? safeBalls.slice(-trimmedBallsLimit)
            : safeBalls.slice(-120),
      };
    }) as CricketMatch['innings'],
  };

  const nowMs = Math.max(Date.now(), toSafeTimestampMs(state.updatedAt, 0));
  const revision = Math.max(1, Number(state.revision) || 1);

  return {
    version: 1,
    roomId: cleanRoomId,
    ...(auth.currentUser?.uid ? { ownerUid: auth.currentUser.uid } : {}),
    matchId: cleanMatchId,
    activeMatchId: cleanMatchId,
    activeTournamentId: tournamentSummary.id,
    matchStatus: isMatchMarkedCompleted(safeActiveMatch)
      ? 'completed'
      : resolveMatchStatus(safeActiveMatch.status),
    isCompleted: isMatchMarkedCompleted(safeActiveMatch),
    runs: Math.max(0, Math.floor(inn.runs || 0)),
    wickets: Math.max(0, Math.floor(inn.wickets || 0)),
    oversText: formatOvers(inn.legalBalls),
    legalBalls: Math.max(0, Math.floor(inn.legalBalls || 0)),
    extrasTotal: Math.max(0, Math.floor(extrasTotal)),
    target: Math.max(0, Math.floor(targetVal)),
    crr: crrVal,
    rrr: rrrVal,
    strikerId: inn.strikerId || '',
    strikerName: findPlayerName(playingTeams, inn.strikerId),
    nonStrikerId: inn.nonStrikerId || '',
    nonStrikerName: findPlayerName(playingTeams, inn.nonStrikerId),
    bowlerId: inn.bowlerId || '',
    bowlerName: findPlayerName(playingTeams, inn.bowlerId),
    battingTeamCode: clampString(batTeam?.shortName || batTeam?.name || 'BAT', 12),
    bowlingTeamCode: clampString(bowlTeam?.shortName || bowlTeam?.name || 'BWL', 12),
    themeId: resolveThemeId(state.user?.userTheme),
    revision,
    seq: Math.max(1, Math.floor(seq || revision)),
    lastActionId: actionId,
    deviceId,
    ...(forceReset ? { forceReset: true } : {}),
    updatedAtMs: nowMs,
    updatedAt: serverTimestamp(),
    matchState: compactMatch,
    teams: leanTeams,
    overlayState: {
      ...state.overlay,
      themeUpdatedAt: Math.max(
        0,
        Number(state.user?.userThemeUpdatedAt) ||
          Number(state.overlay?.themeUpdatedAt) ||
          0
      ),
    },
    tournamentSummary,
  };
}

export interface RtdbPushResult {
  ok: boolean;
  offline?: boolean;
  permissionDenied?: boolean;
  errorKind?: 'permission' | 'network';
  error?: string;
  latencyMs?: number;
  updatedAtMs?: number;
}

/**
 * Writes every score, wicket, over, batsman, bowler, and match-status update directly
 * to the active Match ID path (`liveMatches/{ROOM}/{MATCH_ID}`) AND updates the
 * active room pointer (`liveRooms/{ROOM}/active`) so any scoreboard listener on either
 * path receives the change in real time.
 */
export async function pushRtdbMatchState(params: {
  state: CricketSuiteState;
  roomId: string;
  actionId: string;
  deviceId: string;
  seq: number;
  forceReset?: boolean;
}): Promise<RtdbPushResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    notifyConnectionSubscribers();
    return {
      ok: false,
      offline: true,
      errorKind: 'network',
      error: 'Browser is offline — queued for Firebase RTDB reconnect.',
    };
  }

  const built = buildRtdbLiveMatchPayload(params);
  if (!built) {
    return {
      ok: true,
      updatedAtMs: Date.now(),
    };
  }

  const cleanRoomId = sanitizeRtdbRoomId(params.roomId);
  const cleanMatchId = sanitizeRtdbMatchId(built.matchId);
  const sanitizedPayload = sanitizeForRtdb(built);
  // Restore RTDB serverTimestamp placeholder after deep sanitization
  sanitizedPayload.updatedAt = serverTimestamp();

  const matchPath = `liveMatches/${cleanRoomId}/${cleanMatchId}`;
  const roomActivePath = `liveRooms/${cleanRoomId}/active`;

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  sharedIsWriting = true;
  notifyConnectionSubscribers();

  try {
    // Single atomic multi-path update writes both liveMatches & liveRooms/active in 1 round-trip
    // Use generous >= 15s grace period so unstable mobile/VoWiFi handoffs don't trigger premature timeouts
    await withRtdbLiveTimeout(
      update(ref(rtdb), {
        [matchPath]: sanitizedPayload,
        [roomActivePath]: sanitizedPayload,
      }),
      `push:${matchPath}`,
      RTDB_PUSH_TIMEOUT_MS
    );
    const elapsed = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
    );
    recordRtdbSuccess(built.updatedAtMs, elapsed);
    return {
      ok: true,
      latencyMs: elapsed,
      updatedAtMs: built.updatedAtMs,
    };
  } catch (err) {
    // Fallback to HTTPS REST PUT when the WebSocket SDK stalls or times out
    try {
      const restPayload = {
        ...sanitizedPayload,
        updatedAt: { '.sv': 'timestamp' },
      };
      const serialized = JSON.stringify(restPayload);
      const putOne = async (path: string) => {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? globalThis.setTimeout(() => controller.abort(), RTDB_READ_TIMEOUT_MS) : null;
        try {
          const res = await fetch(`${RTDB_DATABASE_URL}/${path}.json`, {
            method: 'PUT',
            cache: 'no-store',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: serialized,
            signal: controller?.signal,
          });
          return res.ok;
        } finally {
          if (timer !== null) globalThis.clearTimeout(timer);
        }
      };
      const [mOk, rOk] = await Promise.all([putOne(matchPath), putOne(roomActivePath)]);
      if (mOk || rOk) {
        const elapsed = Math.max(
          1,
          Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
        );
        recordRtdbSuccess(built.updatedAtMs, elapsed);
        return {
          ok: true,
          latencyMs: elapsed,
          updatedAtMs: built.updatedAtMs,
        };
      }
    } catch {
      // Fall through to record original failure
    }
    const classified = recordRtdbFailure(err);
    return {
      ok: false,
      permissionDenied: classified.kind === 'permission',
      errorKind: classified.kind,
      error: classified.message,
    };
  } finally {
    if (sharedIsWriting) {
      sharedIsWriting = false;
      notifyConnectionSubscribers();
    }
  }
}

/**
 * Atomically updates ONLY the match status/result fields in Firebase RTDB using `update()`
 * (never `set()` with a potentially stale full-match object) so completed status is permanently
 * locked with a server-generated timestamp across mobile and PC/vMix.
 */
export async function updateMatchStatusAtomicallyInRtdb(params: {
  roomId: string;
  userKey?: string;
  matchId: string;
  status: CricketMatch['status'];
  resultText?: string;
  endsAt?: string;
  matchCompletedConfirmed?: boolean;
  updateActiveRoomPointer?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Offline' };
  }
  const cleanRoomId = sanitizeRtdbRoomId(params.roomId);
  const cleanMatchId = sanitizeRtdbMatchId(params.matchId);
  if (!cleanRoomId || !cleanMatchId) {
    return { ok: false, error: 'Missing roomId or matchId' };
  }
  const nowMs = Date.now();
  const isCompleted =
    params.status === 'completed' || Boolean(params.matchCompletedConfirmed);
  const resolvedStatus = isCompleted ? 'completed' : params.status;
  const matchPath = `liveMatches/${cleanRoomId}/${cleanMatchId}`;
  const updates: Record<string, unknown> = {
    [`${matchPath}/matchStatus`]: resolveMatchStatus(resolvedStatus),
    [`${matchPath}/isCompleted`]: isCompleted,
    [`${matchPath}/matchState/status`]: resolvedStatus,
    [`${matchPath}/matchState/matchCompletedConfirmed`]: isCompleted,
    [`${matchPath}/updatedAtMs`]: nowMs,
    [`${matchPath}/updatedAt`]: serverTimestamp(),
  };
  if (typeof params.resultText === 'string' && params.resultText.trim()) {
    updates[`${matchPath}/matchState/resultText`] = params.resultText.trim();
  }
  if (typeof params.endsAt === 'string' && params.endsAt.trim()) {
    updates[`${matchPath}/matchState/endsAt`] = params.endsAt.trim();
  }
  if (isCompleted) {
    updates[`${matchPath}/matchState/innings/0/completed`] = true;
    updates[`${matchPath}/matchState/innings/1/completed`] = true;
    updates[`${matchPath}/matchState/innings/1/pendingBowlerChange`] = false;
    updates[`${matchPath}/matchState/innings/1/pendingNewBatter`] = false;
  }

  if (params.updateActiveRoomPointer) {
    const roomActivePath = `liveRooms/${cleanRoomId}/active`;
    updates[`${roomActivePath}/matchStatus`] = resolveMatchStatus(resolvedStatus);
    updates[`${roomActivePath}/isCompleted`] = isCompleted;
    updates[`${roomActivePath}/matchState/status`] = resolvedStatus;
    updates[`${roomActivePath}/matchState/matchCompletedConfirmed`] = isCompleted;
    updates[`${roomActivePath}/updatedAtMs`] = nowMs;
    updates[`${roomActivePath}/updatedAt`] = serverTimestamp();
    if (typeof params.resultText === 'string' && params.resultText.trim()) {
      updates[`${roomActivePath}/matchState/resultText`] = params.resultText.trim();
    }
    if (typeof params.endsAt === 'string' && params.endsAt.trim()) {
      updates[`${roomActivePath}/matchState/endsAt`] = params.endsAt.trim();
    }
    if (isCompleted) {
      updates[`${roomActivePath}/matchState/innings/0/completed`] = true;
      updates[`${roomActivePath}/matchState/innings/1/completed`] = true;
    }
  }

  if (params.userKey) {
    const safeUserKey = String(params.userKey)
      .trim()
      .toLowerCase()
      .replace(/[.#$[\]/\s]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');
    const safeMatchKey = String(params.matchId)
      .trim()
      .replace(/[.#$[\]/\s]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (safeUserKey && safeMatchKey) {
      updates[`users/${safeUserKey}/matches/${safeMatchKey}/status`] = resolvedStatus;
      updates[`users/${safeUserKey}/matches/${safeMatchKey}/matchCompletedConfirmed`] =
        isCompleted;
      updates[`users/${safeUserKey}/matchSummaries/${safeMatchKey}/status`] = resolvedStatus;
      updates[`users/${safeUserKey}/matchSummaries/${safeMatchKey}/updatedAt`] = nowMs;
      updates[`users/${safeUserKey}/updatedAtServer`] = serverTimestamp();
      if (typeof params.resultText === 'string' && params.resultText.trim()) {
        updates[`users/${safeUserKey}/matches/${safeMatchKey}/resultText`] =
          params.resultText.trim();
        updates[`users/${safeUserKey}/matchSummaries/${safeMatchKey}/resultText`] =
          params.resultText.trim();
      }
      if (typeof params.endsAt === 'string' && params.endsAt.trim()) {
        updates[`users/${safeUserKey}/matches/${safeMatchKey}/endsAt`] = params.endsAt.trim();
      }
      if (isCompleted) {
        updates[`users/${safeUserKey}/matches/${safeMatchKey}/innings/0/completed`] = true;
        updates[`users/${safeUserKey}/matches/${safeMatchKey}/innings/1/completed`] = true;
      }
    }
  }

  try {
    await withRtdbLiveTimeout(update(ref(rtdb), updates), `status:${matchPath}`, RTDB_PUSH_TIMEOUT_MS);
    recordRtdbSuccess(nowMs);
    return { ok: true };
  } catch (err) {
    const classified = recordRtdbFailure(err);
    return { ok: false, error: classified.message };
  }
}

// ============================================================================
// One-shot cold-start fetch & state hydration helper
// ============================================================================

function normalizeRtdbPayload(raw: unknown): RtdbLiveMatchPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const unwrapped = unwrapFirestoreValues(raw as Record<string, unknown>) as Partial<RtdbLiveMatchPayload>;
  if (!unwrapped || !unwrapped.matchState || typeof unwrapped.matchState !== 'object') {
    return null;
  }
  const updatedAtMs = Math.max(
    toSafeTimestampMs(unwrapped.updatedAtMs, 0),
    toSafeTimestampMs(unwrapped.updatedAt, 0)
  );
  const safeMatchState = ensureMatchInningsIntegrity(unwrapped.matchState);
  const safeTeams = Array.isArray(unwrapped.teams)
    ? unwrapped.teams.map((t) => ({
        ...t,
        players: Array.isArray(t?.players) ? t.players : [],
      }))
    : [];
  return {
    ...(unwrapped as RtdbLiveMatchPayload),
    matchState: safeMatchState,
    teams: safeTeams,
    updatedAtMs: updatedAtMs || Date.now(),
  };
}

function withRtdbLiveTimeout<T>(
  promise: Promise<T>,
  label: string,
  ms = RTDB_READ_TIMEOUT_MS
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error(`Firebase RTDB live read timed out (${label}) after ${ms}ms.`));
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
}

export async function fetchRtdbLiveOnce(
  roomId: string,
  matchId?: string
): Promise<RtdbLiveMatchPayload | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const cleanRoomId = sanitizeRtdbRoomId(roomId);
  if (!cleanRoomId) return null;
  const targetPath = matchId
    ? getRtdbMatchPath(cleanRoomId, matchId)
    : getRtdbRoomActivePath(cleanRoomId);

  try {
    const snap = await withRtdbLiveTimeout(
      get(ref(rtdb, targetPath)),
      targetPath,
      RTDB_READ_TIMEOUT_MS
    );
    if (!snap.exists()) return null;
    const normalized = normalizeRtdbPayload(snap.val());
    if (normalized) {
      recordRtdbSuccess(normalized.updatedAtMs);
    }
    return normalized;
  } catch (err) {
    // Fallback to HTTPS REST when WebSocket SDK stalls or is blocked
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? globalThis.setTimeout(() => controller.abort(), RTDB_READ_TIMEOUT_MS)
      : null;
    try {
      let idToken = '';
      if (!isRtdbProjectMismatch && auth.currentUser) {
        try {
          idToken = await withRtdbLiveTimeout(auth.currentUser.getIdToken(), 'id-token', 4000);
        } catch {
          idToken = '';
        }
      }
      const restUrl = `${RTDB_DATABASE_URL}/${targetPath}.json${
        idToken ? `?auth=${encodeURIComponent(idToken)}` : ''
      }`;
      const res = await fetch(restUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      });
      if (res.ok) {
        const raw = await res.json().catch(() => null);
        if (!raw) return null;
        const normalized = normalizeRtdbPayload(raw);
        if (normalized) {
          recordRtdbSuccess(normalized.updatedAtMs);
        }
        return normalized;
      }
    } catch {
      // Fall through to record original RTDB failure
    } finally {
      if (timer !== null) {
        globalThis.clearTimeout(timer);
      }
    }
    recordRtdbFailure(err);
    return null;
  }
}

/**
 * Hydrates a local `CricketSuiteState` using an incoming Firebase RTDB payload,
 * preserving locally cached HD logos/photos, undo stacks, and non-active tournaments.
 */
export function applyRtdbPayloadToSuiteState(
  prevState: CricketSuiteState | null,
  rawPayload: RtdbLiveMatchPayload,
  canonicalRoomId: string,
  options?: { allowRevisionAdopt?: boolean }
): CricketSuiteState {
  const cleanRoom = sanitizeRtdbRoomId(canonicalRoomId || rawPayload.roomId);
  const base = prevState ?? createInitialCricketSuiteState(cleanRoom);
  const unwrapped = unwrapFirestoreValues(rawPayload);

  const liveMatch = unwrapped.matchState;
  const incomingRealTs = Math.max(
    toSafeTimestampMs(unwrapped.updatedAtMs, 0),
    toSafeTimestampMs(unwrapped.updatedAt, 0)
  );
  const prevRealTs = toSafeTimestampMs(base.updatedAt, 0);
  // Ignore any incoming payload carrying a strictly older timestamp so stale scores NEVER overwrite newer scores
  if (
    prevState &&
    !unwrapped.forceReset &&
    incomingRealTs > 0 &&
    prevRealTs > 0 &&
    incomingRealTs < prevRealTs
  ) {
    return base;
  }
  const updatedAtMs = incomingRealTs || prevRealTs || 0;
  const prevRev = typeof base.revision === 'number' ? base.revision : 0;
  const incomingRev = Math.max(
    Number(unwrapped.revision) || 0,
    Number(unwrapped.seq) || 0,
    1
  );
  const adoptedRevision = options?.allowRevisionAdopt
    ? incomingRev
    : Math.max(prevRev, incomingRev);

  const nextTeamsMap = new Map<string, Team>();
  for (const t of toSafeArray<Team>(base.teams)) {
    if (t?.id) {
      nextTeamsMap.set(t.id, { ...t, players: toSafeArray<Team['players'][number]>(t.players) });
    }
  }
  for (const incomingTeam of toSafeArray<Team>(unwrapped.teams)) {
    if (!incomingTeam?.id) continue;
    const prevTeam = nextTeamsMap.get(incomingTeam.id);
    const incomingPlayers = toSafeArray<Team['players'][number]>(incomingTeam.players);
    if (!prevTeam) {
      nextTeamsMap.set(incomingTeam.id, { ...incomingTeam, players: incomingPlayers });
      continue;
    }
    const prevPlayers = toSafeArray<Team['players'][number]>(prevTeam.players);
    const prevPlayerPhotoMap = new Map(prevPlayers.map((p) => [p.id, p.photoUrl]));
    const mergedPlayers =
      incomingPlayers.length === 0 && prevPlayers.length > 0 && !unwrapped.forceReset
        ? prevPlayers
        : (() => {
            if (unwrapped.forceReset) {
              return incomingPlayers.map((p) => ({
                ...p,
                photoUrl: p.photoUrl || prevPlayerPhotoMap.get(p.id) || '',
              }));
            }
            const byId = new Map<string, Team['players'][number]>();
            for (const p of prevPlayers) {
              if (p?.id) byId.set(p.id, p);
            }
            for (const p of incomingPlayers) {
              if (!p?.id) continue;
              const prevP = byId.get(p.id);
              byId.set(p.id, {
                ...(prevP || {}),
                ...p,
                photoUrl: p.photoUrl || prevPlayerPhotoMap.get(p.id) || '',
              });
            }
            return Array.from(byId.values());
          })();
    nextTeamsMap.set(incomingTeam.id, {
      ...prevTeam,
      ...incomingTeam,
      logoUrl: incomingTeam.logoUrl || prevTeam.logoUrl,
      players: mergedPlayers,
    });
  }

  const nextMatchesMap = new Map<string, CricketMatch>();
  for (const m of base.matches) {
    if (m?.id) nextMatchesMap.set(m.id, m);
  }
  if (liveMatch?.id) {
    const safeLiveMatch = ensureMatchInningsIntegrity(liveMatch);
    const prevMatch = nextMatchesMap.get(safeLiveMatch.id);
    const incomingCompletedFlag =
      Boolean(unwrapped.isCompleted) ||
      unwrapped.matchStatus === 'completed' ||
      isMatchMarkedCompleted(safeLiveMatch);
    const normalizedIncoming: CricketMatch = incomingCompletedFlag
      ? {
          ...safeLiveMatch,
          status: 'completed',
          matchCompletedConfirmed: true,
        }
      : safeLiveMatch;
    const lockedMatch = enforceOneWayMatchStatus(normalizedIncoming, prevMatch);
    nextMatchesMap.set(lockedMatch.id, {
      ...lockedMatch,
      undoStack:
        Array.isArray(prevMatch?.undoStack) && lockedMatch.undoStack.length === 0
          ? prevMatch.undoStack
          : lockedMatch.undoStack,
    });
  }

  const nextTournaments: Tournament[] = [...base.tournaments];
  if (unwrapped.tournamentSummary?.id) {
    const sum = unwrapped.tournamentSummary;
    const existingIdx = nextTournaments.findIndex((t) => t.id === sum.id);
    if (existingIdx >= 0) {
      const existing = nextTournaments[existingIdx];
      const nextStatus =
        sum.status === 'active'
          ? 'active'
          : sum.status === 'completed' || sum.status === 'upcoming' || sum.status === 'expired'
            ? sum.status
            : existing.status;
      nextTournaments[existingIdx] = {
        ...existing,
        name: sum.name || existing.name,
        oversPerInnings: sum.oversPerInnings || existing.oversPerInnings,
        location: sum.venue || existing.location,
        startDate: sum.startDate || existing.startDate,
        endDate: sum.endDate || existing.endDate,
        status: nextStatus,
        isActive: nextStatus === 'expired' ? false : existing.isActive || sum.status === 'active',
      };
    } else {
      const incomingTourStatus =
        sum.status === 'expired' || sum.status === 'completed' || sum.status === 'upcoming'
          ? sum.status
          : 'active';
      const activeIsSameOrEmpty = !base.activeTournamentId || incomingTourStatus === 'active';
      const hydratedList = nextTournaments.map((t) =>
        activeIsSameOrEmpty && incomingTourStatus === 'active'
          ? { ...t, isActive: false }
          : t
      );
      hydratedList.unshift({
        id: sum.id,
        name: sum.name,
        shortName: sum.name.slice(0, 12).toUpperCase(),
        logoUrl: '',
        location: sum.venue || '',
        tournamentType: 'League',
        ballType: liveMatch?.ballType || 'Tennis',
        matchFormat: (sum.format as Tournament['matchFormat']) || 'T20',
        oversPerInnings: sum.oversPerInnings || 20,
        startDate: sum.startDate || '',
        endDate: sum.endDate || '',
        status: incomingTourStatus,
        isActive: incomingTourStatus === 'active',
        createdAt: new Date(updatedAtMs).toISOString(),
      });
      nextTournaments.splice(0, nextTournaments.length, ...hydratedList);
    }
  }

  const resolvedActiveMatchId =
    unwrapped.activeMatchId || liveMatch?.id || base.activeMatchId;

  const baseThemeTs = Math.max(
    0,
    Number(base.user?.userThemeUpdatedAt) || 0,
    Number(base.overlay?.themeUpdatedAt) || 0
  );
  const incomingThemeTs = Math.max(
    0,
    Number(unwrapped.overlayState?.themeUpdatedAt) || 0
  );
  const shouldAdoptIncomingTheme =
    !prevState ||
    incomingThemeTs > baseThemeTs ||
    (baseThemeTs === 0 && incomingThemeTs === 0);

  const resolvedTheme = shouldAdoptIncomingTheme
    ? resolveThemeId(unwrapped.themeId)
    : base.user.userTheme;
  const resolvedThemeTs = shouldAdoptIncomingTheme
    ? Math.max(baseThemeTs, incomingThemeTs)
    : baseThemeTs;

  const incomingTourId = unwrapped.tournamentSummary?.id || liveMatch?.tournamentId || '';
  const incomingIsExpiredInBase = Boolean(
    incomingTourId &&
      nextTournaments.some((t) => t.id === incomingTourId && t.status === 'expired')
  );
  const baseActiveIsValid = Boolean(
    base.activeTournamentId &&
      nextTournaments.some((t) => t.id === base.activeTournamentId && t.status !== 'expired')
  );
  const resolvedActiveTournamentId =
    incomingTourId && (!incomingIsExpiredInBase || !baseActiveIsValid)
      ? incomingTourId
      : base.activeTournamentId;

  return {
    ...base,
    version: 2,
    uid: cleanRoom,
    revision: adoptedRevision,
    updatedAt: Math.max(base.updatedAt || 0, updatedAtMs),
    lastModifiedByDevice: unwrapped.deviceId,
    activeMatchId: resolvedActiveMatchId,
    activeTournamentId: resolvedActiveTournamentId,
    tournaments: nextTournaments,
    teams: Array.from(nextTeamsMap.values()),
    matches: Array.from(nextMatchesMap.values()),
    user: {
      ...base.user,
      userTheme: resolvedTheme,
      userThemeUpdatedAt: resolvedThemeTs || undefined,
    },
    overlay: {
      ...base.overlay,
      ...(unwrapped.overlayState || {}),
      themeUpdatedAt: resolvedThemeTs || undefined,
    },
  };
}

// ============================================================================
// Real-time `onValue` subscription with clean Match ID listener teardown
// ============================================================================

export interface RtdbSubscriptionEvent {
  payload: RtdbLiveMatchPayload;
  sourcePath: string;
}

/**
 * Subscribes to Firebase Realtime Database using modular `onValue` listeners:
 * - Always attaches `.info/connected` via shared singleton manager.
 * - If `matchId` is explicitly specified (`?match=<id>`), subscribes strictly to
 *   `liveMatches/{ROOM_ID}/{MATCH_ID}`.
 * - Otherwise, subscribes to `liveRooms/{ROOM_ID}/active` AND dynamically follows
 *   the active Match ID path (`liveMatches/{ROOM_ID}/{activeMatchId}`), immediately
 *   detaching the previous match listener whenever the active Match ID switches.
 */
export function subscribeRtdbMatchAndRoom(params: {
  roomId: string;
  matchId?: string;
  trackedMatchId?: string;
  ignoreDeviceId?: string;
  onData: (event: RtdbSubscriptionEvent) => void;
  onConnectionChange?: (snap: RtdbConnectionSnapshot) => void;
}): () => void {
  const cleanRoomId = sanitizeRtdbRoomId(params.roomId);
  const fixedMatchId = params.matchId ? sanitizeRtdbMatchId(params.matchId) : undefined;
  let currentMatchKey = fixedMatchId || (params.trackedMatchId ? sanitizeRtdbMatchId(params.trackedMatchId) : '');
  let unsubMatch: (() => void) | null = null;
  let unsubRoom: (() => void) | null = null;
  let disposed = false;

  const unsubConn = subscribeRtdbConnectionStatus((snap) => {
    if (!disposed) {
      params.onConnectionChange?.(snap);
    }
  });

  const detachMatchListener = () => {
    if (unsubMatch) {
      try {
        unsubMatch();
      } catch {
        // ignore
      }
      unsubMatch = null;
    }
  };

  const attachMatchListener = (targetMatchId: string) => {
    const cleanTarget = sanitizeRtdbMatchId(targetMatchId);
    if (!cleanTarget || disposed) return;
    detachMatchListener();
    currentMatchKey = cleanTarget;

    const matchPath = getRtdbMatchPath(cleanRoomId, cleanTarget);
    unsubMatch = onValue(
      ref(rtdb, matchPath),
      (snapshot) => {
        if (disposed || !snapshot.exists()) return;
        if (
          params.ignoreDeviceId &&
          snapshot.child('deviceId').val() === params.ignoreDeviceId
        ) {
          return;
        }
        const normalized = normalizeRtdbPayload(snapshot.val());
        if (!normalized) return;
        recordRtdbSuccess(normalized.updatedAtMs);
        params.onData({
          payload: normalized,
          sourcePath: matchPath,
        });
      },
      (err) => {
        if (!disposed) {
          recordRtdbFailure(err);
        }
      }
    );
  };

  const detachRoomListener = () => {
    if (unsubRoom) {
      try {
        unsubRoom();
      } catch {
        // ignore
      }
      unsubRoom = null;
    }
  };

  const attachRoomListener = () => {
    if (disposed || fixedMatchId) return;
    detachRoomListener();

    const roomPath = getRtdbRoomActivePath(cleanRoomId);
    unsubRoom = onValue(
      ref(rtdb, roomPath),
      (snapshot) => {
        if (disposed || !snapshot.exists()) return;
        if (
          params.ignoreDeviceId &&
          snapshot.child('deviceId').val() === params.ignoreDeviceId
        ) {
          return;
        }
        const normalized = normalizeRtdbPayload(snapshot.val());
        if (!normalized) return;
        recordRtdbSuccess(normalized.updatedAtMs);

        const nextDiscoveredMatchId = normalized.activeMatchId || normalized.matchId;
        if (nextDiscoveredMatchId) {
          const cleanNextMatch = sanitizeRtdbMatchId(nextDiscoveredMatchId);
          if (cleanNextMatch && cleanNextMatch !== currentMatchKey) {
            attachMatchListener(cleanNextMatch);
          }
        }

        params.onData({
          payload: normalized,
          sourcePath: roomPath,
        });
      },
      (err) => {
        if (!disposed) {
          recordRtdbFailure(err);
        }
      }
    );
  };

  const attachInitialListeners = () => {
    if (disposed) return;
    if (fixedMatchId) {
      attachMatchListener(fixedMatchId);
    } else {
      if (currentMatchKey) {
        attachMatchListener(currentMatchKey);
      }
      attachRoomListener();
    }
  };

  // Register re-attach handler so `forceReconnectRtdb()` cleanly rebinds `onValue` without page reload
  reconnectListeners.add(attachInitialListeners);
  attachInitialListeners();

  return () => {
    disposed = true;
    reconnectListeners.delete(attachInitialListeners);
    detachMatchListener();
    detachRoomListener();
    unsubConn();
  };
}
