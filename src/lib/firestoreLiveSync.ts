import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  type FieldValue,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  calcRunRate,
  createInitialCricketSuiteState,
  ensureMatchInningsIntegrity,
  formatOvers,
  getActiveTournament,
  mergeMatchLineupIfMissing,
} from '../data/cricketSampleData';
import { toSafeTimestampMs, unwrapFirestoreValues } from './safeRender';
import type {
  CricketMatch,
  CricketSuiteState,
  OverlayControlState,
  OverlayThemeId,
  Team,
  Tournament,
} from '../types/cricketSuite';

const ID_CLEAN_RE = /[^a-zA-Z0-9_-]/g;

/**
 * Sanitizes generic Firestore document IDs (match IDs, action IDs, device IDs)
 * while preserving exact case.
 */
export function sanitizeFirestoreDocId(raw: string, maxLen = 64): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(ID_CLEAN_RE, '_')
    .slice(0, maxLen);
  return cleaned || 'default_room';
}

/**
 * Canonical uppercase room ID for `/liveScoreboards/{roomId}` so Mobile Controller
 * and vMix/OBS Overlay URLs (`?id=abc` vs `?id=ABC`) ALWAYS resolve to the exact
 * same Firestore document.
 */
export function sanitizeLiveFirestoreRoomId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(ID_CLEAN_RE, '_')
    .slice(0, 64);
  return cleaned || 'DEFAULT_ROOM';
}

function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedDeep(v);
    }
  }
  return out as T;
}

export interface LiveTournamentSummary {
  id: string;
  name: string;
  format: string;
  oversPerInnings: number;
  startDate: string;
  endDate: string;
  status: string;
  isActive: boolean;
  venue: string;
}

export interface FirestoreLiveScoreboardDoc {
  roomId: string;
  ownerUid: string;
  activeMatchId: string;
  matchStatus: 'upcoming' | 'live' | 'completed' | 'archived';
  runs: number;
  wickets: number;
  oversText: string;
  legalBalls: number;
  extrasTotal: number;
  target: number;
  crr: string;
  rrr: string;
  strikerName: string;
  nonStrikerName: string;
  bowlerName: string;
  battingTeamCode: string;
  bowlingTeamCode: string;
  themeId: OverlayThemeId;
  revision: number;
  lastActionId: string;
  deviceId: string;
  matchState: CricketMatch;
  teams: Team[];
  overlayState: OverlayControlState;
  tournamentSummary: LiveTournamentSummary;
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
}

export interface FirestoreLiveMatchDoc
  extends Omit<FirestoreLiveScoreboardDoc, 'activeMatchId'> {
  matchId: string;
}

export type FirestoreConnectionStatus =
  | 'connected'
  | 'syncing'
  | 'reconnecting'
  | 'offline'
  | 'auth-required';

export function generateActionId(prefix = 'act'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return sanitizeFirestoreDocId(`${prefix}_${Date.now().toString(36)}_${rand}`, 80);
}

function resolveThemeId(raw: unknown): OverlayThemeId {
  if (
    raw === 'worldcup' ||
    raw === 'lightning-pro' ||
    raw === 'star-navy-orange' ||
    raw === 'carbon-red-pro' ||
    raw === 'royal-hex-pro' ||
    raw === 'ispl-pro' ||
    raw === 'star-pulse-pro' ||
    raw === 'tata-ipl-2022'
  ) {
    return raw;
  }
  return 'tata-ipl-2022';
}

function resolveMatchStatus(raw: unknown): 'upcoming' | 'live' | 'completed' | 'archived' {
  if (raw === 'upcoming' || raw === 'not_started') return 'upcoming';
  if (raw === 'completed') return 'completed';
  if (raw === 'archived') return 'archived';
  return 'live';
}

function findPlayerName(teams: Team[], playerId: string | null | undefined): string {
  if (!playerId) return '';
  for (const team of teams) {
    const found = team.players.find((p) => p.id === playerId);
    if (found) return found.name;
  }
  return '';
}

function buildCoreScoreboardPayload(
  state: CricketSuiteState,
  roomId: string,
  ownerUid: string,
  actionId: string,
  deviceId: string,
  revision: number
): {
  activeMatchId: string;
  core: Omit<FirestoreLiveScoreboardDoc, 'activeMatchId' | 'createdAt' | 'updatedAt'>;
} | null {
  const activeTour = getActiveTournament(state.tournaments, state.activeTournamentId);
  const eligibleMatches = activeTour
    ? state.matches.filter((m) => m.tournamentId === activeTour.id)
    : state.matches;
  const activeMatch =
    eligibleMatches.find((m) => m.id === state.activeMatchId) ?? eligibleMatches[0];
  if (!activeMatch) return null;

  const activeMatchId = sanitizeFirestoreDocId(activeMatch.id, 128);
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

  // Keep Firestore live doc ultra-compact (<15KB) for fast broadcast sync
  // while preserving cached logos/photos on overlay receivers.
  const MAX_INLINE_LOGO_CHARS = 36_000;
  const MAX_INLINE_PLAYER_PHOTO_CHARS = 36_000;
  const leanTeams: Team[] = playingTeams.map((team) => ({
    ...team,
    logoUrl:
      typeof team.logoUrl === 'string' &&
      team.logoUrl.startsWith('data:image/') &&
      team.logoUrl.length > MAX_INLINE_LOGO_CHARS
        ? ''
        : team.logoUrl,
    players: Array.isArray(team.players)
      ? team.players.map((p) => ({
          ...p,
          photoUrl:
            typeof p.photoUrl === 'string' &&
            p.photoUrl.startsWith('data:image/') &&
            p.photoUrl.length > MAX_INLINE_PLAYER_PHOTO_CHARS
              ? ''
              : p.photoUrl,
        }))
      : [],
  }));

  const leanMatch: CricketMatch = {
    ...activeMatch,
    undoStack: [],
  };

  const cleanMatch = stripUndefinedDeep(leanMatch);
  const cleanTeams = stripUndefinedDeep(leanTeams);
  const resolvedThemeUpdatedAt = Math.max(
    0,
    Number(state.user?.userThemeUpdatedAt) ||
      Number(state.overlay?.themeUpdatedAt) ||
      0
  );
  const cleanOverlay = stripUndefinedDeep({
    ...state.overlay,
    ...(resolvedThemeUpdatedAt > 0 ? { themeUpdatedAt: resolvedThemeUpdatedAt } : {}),
  });

  return {
    activeMatchId,
    core: {
      roomId: sanitizeLiveFirestoreRoomId(roomId),
      ownerUid: sanitizeFirestoreDocId(ownerUid, 128),
      matchStatus: resolveMatchStatus(activeMatch.status),
      runs: clampInt(inn.runs, 0, 9999),
      wickets: clampInt(inn.wickets, 0, 10),
      oversText: clampString(formatOvers(inn.legalBalls) || '0.0', 16),
      legalBalls: clampInt(inn.legalBalls, 0, 6000),
      extrasTotal: clampInt(extrasTotal, 0, 999),
      target: clampInt(targetVal, 0, 9999),
      crr: clampString(crrVal || '0.00', 12),
      rrr: clampString(rrrVal, 12),
      strikerName: clampString(findPlayerName(playingTeams, inn.strikerId), 80),
      nonStrikerName: clampString(findPlayerName(playingTeams, inn.nonStrikerId), 80),
      bowlerName: clampString(findPlayerName(playingTeams, inn.bowlerId), 80),
      battingTeamCode: clampString(batTeam?.shortName || '', 16),
      bowlingTeamCode: clampString(bowlTeam?.shortName || '', 16),
      themeId: resolveThemeId(state.user?.userTheme),
      revision: clampInt(revision, 1, 100000000),
      lastActionId: sanitizeFirestoreDocId(actionId, 80),
      deviceId: sanitizeFirestoreDocId(deviceId, 80),
      matchState: cleanMatch,
      teams: cleanTeams,
      overlayState: cleanOverlay,
      tournamentSummary,
    },
  };
}

export interface TransactionCommitResult {
  ok: boolean;
  deduplicated?: boolean;
  committedRevision?: number;
  latencyMs?: number;
  offline?: boolean;
  permissionDenied?: boolean;
  skippedNoMatch?: boolean;
}

const knownExistingRooms = new Set<string>();
const knownExistingMatches = new Set<string>();
const lastSyncedRoomSnapshot = new Map<string, Record<string, unknown>>();
const lastSyncedMatchSnapshot = new Map<string, Record<string, unknown>>();
const lastSyncedRoomRevision = new Map<string, number>();

export function clearLiveFirestoreCache(rawRoomId?: string): void {
  if (!rawRoomId) {
    knownExistingRooms.clear();
    knownExistingMatches.clear();
    lastSyncedRoomSnapshot.clear();
    lastSyncedMatchSnapshot.clear();
    lastSyncedRoomRevision.clear();
    return;
  }
  const cleanRoomId = sanitizeLiveFirestoreRoomId(rawRoomId);
  knownExistingRooms.delete(cleanRoomId);
  lastSyncedRoomSnapshot.delete(cleanRoomId);
  lastSyncedRoomRevision.delete(cleanRoomId);
  for (const key of Array.from(knownExistingMatches)) {
    if (key.startsWith(`${cleanRoomId}/`)) {
      knownExistingMatches.delete(key);
      lastSyncedMatchSnapshot.delete(key);
    }
  }
}

function computeChangedFields(
  prev: Record<string, unknown>,
  next: Record<string, unknown>
): Record<string, unknown> {
  const diff: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(next)) {
    const prevVal = prev[key];
    if (prevVal === val) continue;
    if (
      typeof val === 'object' &&
      val !== null &&
      typeof prevVal === 'object' &&
      prevVal !== null
    ) {
      if (JSON.stringify(prevVal) === JSON.stringify(val)) continue;
    }
    diff[key] = val;
  }
  return diff;
}

/**
 * Atomic, low-latency Firestore live scoreboard writer:
 * - Checks document existence ONCE per room/match via `getDoc` (preventing the
 *   Firestore Rules `permission-denied` error thrown when `updateDoc` runs on a
 *   non-existent document).
 * - Commits BOTH `/liveScoreboards/{roomId}` AND `/liveScoreboards/{roomId}/matches/{matchId}`
 *   atomically in a single `writeBatch` so both room-level (`/overlay?id=ROOM`) and
 *   match-specific (`/overlay?id=ROOM&match=MATCH_ID`) vMix overlays update in real time.
 * - Sends minimal partial field diffs on subsequent ball-by-ball updates with zero reads.
 */
export async function commitLiveScoreboardTransaction(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
}): Promise<TransactionCommitResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return { ok: false, permissionDenied: true };
  }

  const cleanRoomId = sanitizeLiveFirestoreRoomId(params.roomId);
  const activeMatchPreview =
    params.state.matches.find((m) => m.id === params.state.activeMatchId) ??
    params.state.matches[0];
  if (!activeMatchPreview) {
    return { ok: true, skippedNoMatch: true };
  }

  const cleanMatchId = sanitizeFirestoreDocId(activeMatchPreview.id, 128);
  const matchCacheKey = `${cleanRoomId}/${cleanMatchId}`;
  const roomPath = `liveScoreboards/${cleanRoomId}`;
  const roomRef = doc(db, 'liveScoreboards', cleanRoomId);
  const matchRef = doc(db, 'liveScoreboards', cleanRoomId, 'matches', cleanMatchId);
  const startedAt = performance.now();

  const prevRoomSnap = lastSyncedRoomSnapshot.get(cleanRoomId);
  if (prevRoomSnap && prevRoomSnap.lastActionId === params.actionId) {
    return {
      ok: true,
      deduplicated: true,
      committedRevision: lastSyncedRoomRevision.get(cleanRoomId) || Math.max(1, params.state.revision || 1),
      latencyMs: 1,
    };
  }

  const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer =
        typeof window !== 'undefined'
          ? window.setTimeout(() => reject(new Error(`Firestore ${label} timeout (offline)`)), ms)
          : setTimeout(() => reject(new Error(`Firestore ${label} timeout (offline)`)), ms);
      promise.then(
        (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        }
      );
    });

  try {
    // One-time existence checks per room & match (zero reads on subsequent ball pushes!)
    if (!knownExistingRooms.has(cleanRoomId)) {
      const existingRoom = await withTimeout(getDoc(roomRef), 3500, 'room lookup');
      if (existingRoom.exists()) {
        knownExistingRooms.add(cleanRoomId);
        const remoteRev = Number(existingRoom.data()?.revision || 0);
        const curPrevRev = lastSyncedRoomRevision.get(cleanRoomId) || 0;
        if (Number.isFinite(remoteRev) && remoteRev > curPrevRev) {
          lastSyncedRoomRevision.set(cleanRoomId, remoteRev);
        }
      }
    }

    if (!knownExistingMatches.has(matchCacheKey)) {
      const existingMatch = await withTimeout(getDoc(matchRef), 3500, 'match lookup');
      if (existingMatch.exists()) {
        knownExistingMatches.add(matchCacheKey);
      }
    }

    const prevRev = lastSyncedRoomRevision.get(cleanRoomId) || 0;
    const stateRev = Math.max(1, params.state.revision || 1);
    // Latest-wins guard: never let a delayed slow-internet retry overwrite a newer committed score
    if (prevRev > 0 && stateRev < prevRev && knownExistingRooms.has(cleanRoomId)) {
      return {
        ok: true,
        deduplicated: true,
        committedRevision: prevRev,
        latencyMs: 1,
      };
    }
    const nextRevision = stateRev > prevRev ? stateRev : prevRev + 1;

    const built = buildCoreScoreboardPayload(
      params.state,
      cleanRoomId,
      currentUser.uid,
      params.actionId,
      params.deviceId,
      nextRevision
    );
    if (!built) {
      return { ok: true, skippedNoMatch: true };
    }

    const fullRoomFields: Record<string, unknown> = {
      ...built.core,
      activeMatchId: cleanMatchId,
      revision: nextRevision,
    };

    const fullMatchFields: Record<string, unknown> = {
      ...built.core,
      matchId: cleanMatchId,
      revision: nextRevision,
    };

    const nowStamp = serverTimestamp();
    const batch = writeBatch(db);
    let opsAdded = 0;

    // 1. Room document: `/liveScoreboards/{roomId}`
    if (!knownExistingRooms.has(cleanRoomId)) {
      batch.set(roomRef, {
        ...fullRoomFields,
        createdAt: nowStamp,
        updatedAt: nowStamp,
      });
      opsAdded += 1;
    } else if (prevRoomSnap) {
      const roomDiff = computeChangedFields(prevRoomSnap, fullRoomFields);
      delete roomDiff.roomId;
      delete roomDiff.ownerUid;
      if (Object.keys(roomDiff).length > 0) {
        roomDiff.updatedAt = nowStamp;
        batch.update(roomRef, roomDiff);
        opsAdded += 1;
      }
    } else {
      const roomUpdate: Record<string, unknown> = {
        ...fullRoomFields,
        updatedAt: nowStamp,
      };
      delete roomUpdate.roomId;
      delete roomUpdate.ownerUid;
      batch.update(roomRef, roomUpdate);
      opsAdded += 1;
    }

    // 2. Match snapshot subdocument: `/liveScoreboards/{roomId}/matches/{matchId}`
    const prevMatchSnap = lastSyncedMatchSnapshot.get(matchCacheKey);
    if (!knownExistingMatches.has(matchCacheKey)) {
      batch.set(matchRef, {
        ...fullMatchFields,
        createdAt: nowStamp,
        updatedAt: nowStamp,
      });
      opsAdded += 1;
    } else if (prevMatchSnap) {
      const matchDiff = computeChangedFields(prevMatchSnap, fullMatchFields);
      delete matchDiff.roomId;
      delete matchDiff.matchId;
      delete matchDiff.ownerUid;
      if (Object.keys(matchDiff).length > 0) {
        matchDiff.updatedAt = nowStamp;
        batch.update(matchRef, matchDiff);
        opsAdded += 1;
      }
    } else {
      const matchUpdate: Record<string, unknown> = {
        ...fullMatchFields,
        updatedAt: nowStamp,
      };
      delete matchUpdate.roomId;
      delete matchUpdate.matchId;
      delete matchUpdate.ownerUid;
      batch.update(matchRef, matchUpdate);
      opsAdded += 1;
    }

    if (opsAdded === 0) {
      return {
        ok: true,
        deduplicated: true,
        committedRevision: prevRev || nextRevision,
        latencyMs: 1,
      };
    }

    await withTimeout(batch.commit(), 6000, 'batch commit');

    knownExistingRooms.add(cleanRoomId);
    knownExistingMatches.add(matchCacheKey);
    lastSyncedRoomSnapshot.set(cleanRoomId, fullRoomFields);
    lastSyncedMatchSnapshot.set(matchCacheKey, fullMatchFields);
    lastSyncedRoomRevision.set(cleanRoomId, nextRevision);

    return {
      ok: true,
      deduplicated: false,
      committedRevision: nextRevision,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    const isTransientTimeoutOrNetwork =
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('timeout') ||
      msg.includes('failed to get document because the client is offline') ||
      msg.includes('network');

    // Only invalidate existence cache if it was NOT a transient slow-network timeout,
    // avoiding extra getDoc round-trips when retrying on slow 2G/3G mobile data.
    if (!isTransientTimeoutOrNetwork) {
      knownExistingRooms.delete(cleanRoomId);
      knownExistingMatches.delete(matchCacheKey);
    }

    if (isTransientTimeoutOrNetwork) {
      return { ok: false, offline: true };
    }
    if (msg.includes('permission') || msg.includes('insufficient')) {
      try {
        handleFirestoreError(error, OperationType.WRITE, roomPath);
      } catch {
        return { ok: false, permissionDenied: true };
      }
    }
    return { ok: false };
  }
}

/**
 * Converts a lean Firestore live broadcast document into a complete
 * `CricketSuiteState` suitable for `BroadcastOverlayCanvas` or merging into
 * an already-loaded scorer workspace without touching other matches/tournaments.
 */
export function applyLiveDocToSuiteState(
  prevState: CricketSuiteState | null,
  liveDoc: FirestoreLiveScoreboardDoc | FirestoreLiveMatchDoc,
  roomId: string,
  options?: { allowRevisionAdopt?: boolean }
): CricketSuiteState {
  const canonicalRoom = sanitizeLiveFirestoreRoomId(roomId);
  const base = prevState ?? createInitialCricketSuiteState(canonicalRoom);
  const updatedAtMs = toSafeTimestampMs(liveDoc.updatedAt, 0);
  const unwrapped = unwrapFirestoreValues(liveDoc) as
    | FirestoreLiveScoreboardDoc
    | FirestoreLiveMatchDoc;
  const liveMatch = unwrapped.matchState;
  const liveTeams = Array.isArray(unwrapped.teams) ? unwrapped.teams : [];

  const nextTeamsMap = new Map<string, Team>();
  for (const t of base.teams) {
    if (t?.id) nextTeamsMap.set(t.id, t);
  }
  for (const t of liveTeams) {
    if (!t?.id) continue;
    const prevTeam = nextTeamsMap.get(t.id);
    if (!prevTeam) {
      nextTeamsMap.set(t.id, { ...t, players: Array.isArray(t.players) ? t.players : [] });
      continue;
    }
    const prevPlayers = Array.isArray(prevTeam.players) ? prevTeam.players : [];
    const incomingPlayers = Array.isArray(t.players) ? t.players : [];
    const playerMap = new Map<string, Team['players'][number]>();
    for (const pp of prevPlayers) {
      if (pp?.id) playerMap.set(pp.id, pp);
    }
    for (const p of incomingPlayers) {
      if (!p?.id) continue;
      const prevP = playerMap.get(p.id);
      playerMap.set(p.id, {
        ...(prevP || {}),
        ...p,
        photoUrl: p.photoUrl || prevP?.photoUrl || '',
      });
    }
    nextTeamsMap.set(t.id, {
      ...prevTeam,
      ...t,
      logoUrl: t.logoUrl || prevTeam.logoUrl,
      players: Array.from(playerMap.values()),
    });
  }

  const nextMatchesMap = new Map<string, CricketMatch>();
  for (const m of base.matches) {
    if (m?.id) nextMatchesMap.set(m.id, m);
  }
  if (liveMatch?.id) {
    const safeLiveMatch = ensureMatchInningsIntegrity(liveMatch);
    const prevMatch = nextMatchesMap.get(safeLiveMatch.id);
    const preservedLineup = prevMatch
      ? mergeMatchLineupIfMissing(safeLiveMatch, prevMatch).match
      : safeLiveMatch;
    nextMatchesMap.set(safeLiveMatch.id, preservedLineup);
  }

  const nextTournaments = [...base.tournaments];
  if (
    unwrapped.tournamentSummary?.id &&
    !nextTournaments.some((t) => t.id === unwrapped.tournamentSummary.id)
  ) {
    const sum = unwrapped.tournamentSummary;
    const synthesized: Tournament = {
      id: sum.id,
      name: sum.name || 'Live Tournament',
      shortName: (sum.name || 'LIVE').slice(0, 8).toUpperCase(),
      location: sum.venue || '',
      tournamentType: 'League + Knockout',
      ballType: 'Tennis',
      matchFormat: (sum.format as Tournament['matchFormat']) || 'T20',
      oversPerInnings: sum.oversPerInnings || 20,
      startDate: sum.startDate || '',
      endDate: sum.endDate || '',
      tournamentDates: sum.startDate ? [sum.startDate] : [],
      status: (sum.status as Tournament['status']) || 'active',
      isActive: sum.isActive ?? true,
    };
    nextTournaments.push(synthesized);
  }

  const resolvedActiveMatchId =
    liveMatch?.id ||
    ('activeMatchId' in unwrapped && unwrapped.activeMatchId
      ? unwrapped.activeMatchId
      : base.activeMatchId);

  const adoptedRevision = options?.allowRevisionAdopt
    ? Math.max(1, Number(unwrapped.revision) || 1)
    : Math.max(base.revision || 0, Number(unwrapped.revision) || 1);

  const baseThemeTs = Math.max(
    0,
    Number(base.user?.userThemeUpdatedAt) ||
      Number(base.overlay?.themeUpdatedAt) ||
      0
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
    uid: canonicalRoom,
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

export interface LiveSnapshotEvent {
  doc: FirestoreLiveScoreboardDoc | FirestoreLiveMatchDoc;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

/**
 * Attaches a single-document real-time `onSnapshot` listener ONLY to the
 * canonical room document (`/liveScoreboards/{ROOM_ID}`) or specific match document
 * (`/liveScoreboards/{ROOM_ID}/matches/{matchId}`).
 */
export function subscribeLiveScoreboardDoc(params: {
  roomId: string;
  matchId?: string;
  onData: (event: LiveSnapshotEvent) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
}): () => void {
  const cleanRoomId = sanitizeLiveFirestoreRoomId(params.roomId);
  const cleanMatchId = params.matchId
    ? sanitizeFirestoreDocId(params.matchId, 128)
    : undefined;

  const targetPath = cleanMatchId
    ? `liveScoreboards/${cleanRoomId}/matches/${cleanMatchId}`
    : `liveScoreboards/${cleanRoomId}`;

  const docRef = cleanMatchId
    ? doc(db, 'liveScoreboards', cleanRoomId, 'matches', cleanMatchId)
    : doc(db, 'liveScoreboards', cleanRoomId);

  const unsubscribe = onSnapshot(
    docRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      const fromCache = snapshot.metadata.fromCache;
      const hasPendingWrites = snapshot.metadata.hasPendingWrites;

      if (hasPendingWrites) {
        params.onStatusChange?.('syncing');
      } else if (fromCache) {
        params.onStatusChange?.(
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'offline'
            : 'reconnecting'
        );
      } else {
        params.onStatusChange?.('connected');
      }

      if (!snapshot.exists()) return;
      knownExistingRooms.add(cleanRoomId);
      if (cleanMatchId) {
        knownExistingMatches.add(`${cleanRoomId}/${cleanMatchId}`);
      }
      const raw = snapshot.data() as FirestoreLiveScoreboardDoc | FirestoreLiveMatchDoc;
      if (!raw || typeof raw !== 'object' || !raw.matchState) return;

      params.onData({
        doc: raw,
        fromCache,
        hasPendingWrites,
      });
    },
    (error) => {
      const msg = error?.message?.toLowerCase() || '';
      if (msg.includes('offline') || msg.includes('unavailable')) {
        params.onStatusChange?.('offline');
        return;
      }
      params.onStatusChange?.('reconnecting');
      try {
        handleFirestoreError(error, OperationType.GET, targetPath);
      } catch {
        // Logged via structured FirestoreErrorInfo without blanking live overlay
      }
    }
  );

  return unsubscribe;
}

/**
 * Public one-shot Firestore `getDoc` read for vMix / OBS cold-start & recovery
 * (works without Firebase Auth per `/liveScoreboards/{roomId}` public exact-key rule).
 */
export async function fetchLiveScoreboardDocOnce(
  roomId: string,
  matchId?: string
): Promise<FirestoreLiveScoreboardDoc | FirestoreLiveMatchDoc | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  const cleanRoomId = sanitizeLiveFirestoreRoomId(roomId);
  if (!cleanRoomId) return null;
  const cleanMatchId = matchId ? sanitizeFirestoreDocId(matchId, 128) : undefined;
  const docRef = cleanMatchId
    ? doc(db, 'liveScoreboards', cleanRoomId, 'matches', cleanMatchId)
    : doc(db, 'liveScoreboards', cleanRoomId);

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) return null;
    const raw = snap.data() as FirestoreLiveScoreboardDoc | FirestoreLiveMatchDoc;
    if (!raw || typeof raw !== 'object' || !raw.matchState) return null;
    return raw;
  } catch {
    return null;
  }
}
