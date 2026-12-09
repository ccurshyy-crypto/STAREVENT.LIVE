import {
  calcRunRate,
  createInitialCricketSuiteState,
  formatOvers,
  getActiveTournament,
} from '../data/cricketSampleData';
import type {
  CricketMatch,
  CricketSuiteState,
  CustomThemeColors,
  OverlayControlState,
  OverlayThemeId,
  Team,
  Tournament,
} from '../types/cricketSuite';
import type {
  FirestoreConnectionStatus,
  LiveTournamentSummary,
} from './firestoreLiveSync';
import { unwrapFirestoreValues } from './safeRender';

const ID_CLEAN_RE = /[^a-zA-Z0-9_-]/g;

/**
 * Canonical case-normalized room key shared across Mobile Controller,
 * Express SSE Hub (`/api/live-sync/:roomId`), Firebase Firestore live docs,
 * and vMix/OBS Overlay URLs (`?id=...` / `?uid=...`).
 */
export function sanitizeLiveRoomId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(ID_CLEAN_RE, '_')
    .slice(0, 64);
  return cleaned || 'DEFAULT_ROOM';
}

export interface CompactLiveScoreboardSnapshot {
  roomId: string;
  activeMatchId: string;
  activeTournamentId?: string;
  revision: number;
  actionId: string;
  deviceId: string;
  updatedAt: number;
  forceReset?: boolean;
  runs: number;
  wickets: number;
  oversText: string;
  crr: string;
  target: number;
  themeId: OverlayThemeId;
  themeUpdatedAt?: number;
  watermarkText?: string;
  channelTitle?: string;
  customThemeColors?: CustomThemeColors;
  matchState: CricketMatch | null;
  teams: Team[];
  overlayState: OverlayControlState;
  tournamentSummary: LiveTournamentSummary | null;
}

export interface LivePushResult {
  ok: boolean;
  roomId?: string;
  revision?: number;
  updatedAt?: number;
  deduplicated?: boolean;
  subscribers?: number;
  latencyMs?: number;
  offline?: boolean;
  status?: number;
}

export function buildCompactLiveSnapshot(params: {
  state: CricketSuiteState;
  roomId: string;
  actionId: string;
  deviceId: string;
  forceReset?: boolean;
}): CompactLiveScoreboardSnapshot {
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const { state } = params;
  const activeTour = getActiveTournament(state.tournaments, state.activeTournamentId);
  const eligibleMatches = activeTour
    ? state.matches.filter((m) => m.tournamentId === activeTour.id)
    : state.matches;
  const activeMatch =
    eligibleMatches.find((m) => m.id === state.activeMatchId) ??
    eligibleMatches[0] ??
    null;

  const playingTeams = activeMatch
    ? state.teams
        .filter((t) => t.id === activeMatch.team1Id || t.id === activeMatch.team2Id)
        .slice(0, 4)
    : state.teams.slice(0, 4);

  const inn = activeMatch
    ? activeMatch.innings[activeMatch.currentInningsIndex] ?? activeMatch.innings[0]
    : null;

  const targetVal =
    activeMatch && activeMatch.currentInningsIndex === 1 && inn
      ? Math.max(0, inn.target ?? 0)
      : 0;

  const tournament =
    activeTour ??
    (activeMatch
      ? state.tournaments.find((t) => t.id === activeMatch.tournamentId)
      : state.tournaments[0]);

  const tournamentSummary: LiveTournamentSummary | null = tournament
    ? {
        id: tournament.id,
        name: tournament.name || 'Live Tournament',
        format: tournament.matchFormat || 'T20',
        oversPerInnings: tournament.oversPerInnings || activeMatch?.oversPerInnings || 20,
        startDate: tournament.startDate || '',
        endDate: tournament.endDate || '',
        status: tournament.status || 'active',
        isActive: Boolean(tournament.isActive),
        venue: tournament.location || activeMatch?.venue || '',
      }
    : activeMatch
      ? {
          id: activeMatch.tournamentId || 'default',
          name: state.user?.channelTitle || 'Live Tournament',
          format: 'T20',
          oversPerInnings: activeMatch.oversPerInnings || 20,
          startDate: '',
          endDate: '',
          status: 'active',
          isActive: true,
          venue: activeMatch.venue || '',
        }
      : null;

  // Keep payload ultra-lean (~4-10 KB) so every ball pushes in <50ms across mobile 4G & OBS/vMix.
  // Large inline base64 logos/photos are omitted from rapid live ball packets; overlay receivers
  // preserve already-loaded logos/photos automatically when merging snapshots.
  const MAX_INLINE_DATA_URI_CHARS = 6_000;
  const leanTeams: Team[] = playingTeams.map((team) => ({
    ...team,
    logoUrl:
      typeof team.logoUrl === 'string' &&
      team.logoUrl.startsWith('data:image/') &&
      team.logoUrl.length > MAX_INLINE_DATA_URI_CHARS
        ? ''
        : team.logoUrl,
    players: Array.isArray(team.players)
      ? team.players.map((p) => ({
          ...p,
          photoUrl:
            typeof p.photoUrl === 'string' &&
            p.photoUrl.startsWith('data:image/') &&
            p.photoUrl.length > MAX_INLINE_DATA_URI_CHARS
              ? ''
              : p.photoUrl,
        }))
      : [],
  }));

  const leanMatch: CricketMatch | null = activeMatch
    ? {
        ...activeMatch,
        undoStack: [],
      }
    : null;

  return {
    roomId: cleanRoomId,
    activeMatchId: activeMatch?.id || '',
    activeTournamentId: activeTour?.id || state.activeTournamentId || '',
    revision: Math.max(1, Number(state.revision) || 1),
    actionId: params.actionId,
    deviceId: params.deviceId,
    updatedAt: Date.now(),
    forceReset: Boolean(params.forceReset),
    runs: inn ? inn.runs : 0,
    wickets: inn ? inn.wickets : 0,
    oversText: inn ? formatOvers(inn.legalBalls) : '0.0',
    crr: inn ? calcRunRate(inn.runs, inn.legalBalls) : '0.00',
    target: targetVal,
    themeId: state.user?.userTheme || 'tata-ipl-2022',
    themeUpdatedAt: Math.max(
      0,
      Number(state.user?.userThemeUpdatedAt) ||
        Number(state.overlay?.themeUpdatedAt) ||
        0
    ),
    watermarkText: state.user?.watermarkText,
    channelTitle: state.user?.channelTitle,
    customThemeColors: state.user?.customThemeColors,
    matchState: leanMatch,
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

export function applyCompactLiveSnapshotToSuiteState(
  prevState: CricketSuiteState | null,
  rawSnap: CompactLiveScoreboardSnapshot,
  roomId: string,
  options?: { allowRevisionAdopt?: boolean }
): CricketSuiteState {
  const snap = unwrapFirestoreValues(rawSnap) as CompactLiveScoreboardSnapshot;
  const base =
    snap.forceReset || !prevState
      ? createInitialCricketSuiteState(roomId)
      : prevState;
  const liveMatch = snap.matchState;
  const liveTeams = Array.isArray(snap.teams) ? snap.teams : [];

  const nextTeamsMap = new Map<string, Team>();
  for (const t of base.teams) {
    if (t?.id) nextTeamsMap.set(t.id, t);
  }
  for (const t of liveTeams) {
    if (!t?.id) continue;
    const prevTeam = nextTeamsMap.get(t.id);
    if (!prevTeam) {
      nextTeamsMap.set(t.id, t);
      continue;
    }
    const prevPhotos = new Map<string, string>();
    for (const p of prevTeam.players || []) {
      if (p?.id && p.photoUrl) prevPhotos.set(p.id, p.photoUrl);
    }
    nextTeamsMap.set(t.id, {
      ...t,
      logoUrl: t.logoUrl || prevTeam.logoUrl,
      players: Array.isArray(t.players)
        ? t.players.map((p) => ({
            ...p,
            photoUrl: p.photoUrl || prevPhotos.get(p.id) || '',
          }))
        : prevTeam.players,
    });
  }

  const nextMatchesMap = new Map<string, CricketMatch>();
  for (const m of base.matches) {
    if (m?.id) nextMatchesMap.set(m.id, m);
  }
  if (liveMatch?.id) {
    nextMatchesMap.set(liveMatch.id, liveMatch);
  }

  const nextTournaments = [...base.tournaments];
  if (
    snap.tournamentSummary?.id &&
    !nextTournaments.some((t) => t.id === snap.tournamentSummary?.id)
  ) {
    const sum = snap.tournamentSummary;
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
    snap.activeMatchId || liveMatch?.id || base.activeMatchId;

  const adoptedRevision =
    snap.forceReset || options?.allowRevisionAdopt
      ? Math.max(1, snap.revision || 1)
      : Math.max(base.revision || 0, snap.revision || 1);

  const baseThemeTs = Math.max(
    0,
    Number(base.user?.userThemeUpdatedAt) ||
      Number(base.overlay?.themeUpdatedAt) ||
      0
  );
  const incomingThemeTs = Math.max(
    0,
    Number(snap.themeUpdatedAt) ||
      Number(snap.overlayState?.themeUpdatedAt) ||
      0
  );
  const shouldAdoptIncomingTheme =
    Boolean(snap.forceReset) ||
    !prevState ||
    incomingThemeTs > baseThemeTs ||
    (baseThemeTs === 0 && incomingThemeTs === 0 && Boolean(snap.themeId));

  const resolvedTheme = shouldAdoptIncomingTheme
    ? snap.themeId || base.user.userTheme
    : base.user.userTheme;
  const resolvedThemeTs = shouldAdoptIncomingTheme
    ? Math.max(baseThemeTs, incomingThemeTs)
    : baseThemeTs;
  const resolvedCustomColors = shouldAdoptIncomingTheme
    ? snap.customThemeColors ?? base.user.customThemeColors
    : base.user.customThemeColors;

  const candidateTourId =
    snap.activeTournamentId || snap.tournamentSummary?.id || liveMatch?.tournamentId || '';
  const candidateIsExpiredInBase = Boolean(
    candidateTourId &&
      nextTournaments.some((t) => t.id === candidateTourId && t.status === 'expired')
  );
  const baseActiveIsValid = Boolean(
    base.activeTournamentId &&
      nextTournaments.some((t) => t.id === base.activeTournamentId && t.status !== 'expired')
  );
  // If base already has a valid active tournament and the incoming live packet belongs
  // to a DIFFERENT tournament (not a forceReset), keep base's active tournament & match!
  const isCrossTournamentPacket = Boolean(
    !snap.forceReset &&
      baseActiveIsValid &&
      candidateTourId &&
      candidateTourId !== base.activeTournamentId
  );
  const resolvedActiveTournamentId =
    !isCrossTournamentPacket && candidateTourId && (!candidateIsExpiredInBase || !baseActiveIsValid)
      ? candidateTourId
      : base.activeTournamentId;
  const finalActiveMatchId = isCrossTournamentPacket
    ? base.activeMatchId
    : resolvedActiveMatchId;

  return {
    ...base,
    version: 2,
    uid: sanitizeLiveRoomId(roomId),
    revision: adoptedRevision,
    updatedAt: Math.max(base.updatedAt || 0, snap.updatedAt || Date.now()),
    lastModifiedByDevice: snap.deviceId || base.lastModifiedByDevice,
    activeMatchId: finalActiveMatchId,
    activeTournamentId: resolvedActiveTournamentId,
    tournaments: nextTournaments,
    teams: Array.from(nextTeamsMap.values()),
    matches: Array.from(nextMatchesMap.values()),
    user: {
      ...base.user,
      userTheme: resolvedTheme,
      userThemeUpdatedAt: resolvedThemeTs || undefined,
      watermarkText: snap.watermarkText ?? base.user.watermarkText,
      channelTitle: snap.channelTitle ?? base.user.channelTitle,
      customThemeColors: resolvedCustomColors,
    },
    overlay: {
      ...base.overlay,
      ...(snap.overlayState || {}),
      themeUpdatedAt: resolvedThemeTs || undefined,
    },
  };
}

/**
 * Tiny (~6 KB) keepalive flush of the active live match snapshot on pagehide/beforeunload
 * so even an instant refresh right after tapping a ball never loses the latest score.
 */
export function beaconPushRealtimeScoreboardUpdate(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
}): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  if (!cleanRoomId) return;

  const snapshot = buildCompactLiveSnapshot({
    state: params.state,
    roomId: cleanRoomId,
    actionId: params.actionId,
    deviceId: params.deviceId,
    forceReset: false,
  });
  const bodyStr = JSON.stringify({
    snapshot: {
      ...snapshot,
      roomId: cleanRoomId,
    },
    forceReset: false,
  });
  if (bodyStr.length > 58_000) return;
  try {
    void fetch(`/api/live-sync/${encodeURIComponent(cleanRoomId)}`, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: bodyStr,
    }).catch(() => {});
  } catch {
    // ignore unload errors
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Generic room payload publisher for Cricket, Kabaddi, and Auction SSE rooms.
 * Never uses `keepalive: true` on active scoring pushes because browsers enforce a
 * strict 64 KB global in-flight keepalive quota that fails mid-match once payloads grow.
 */
export async function pushRealtimeRoomPayload<T extends Record<string, unknown>>(params: {
  roomId: string;
  snapshot: T;
  forceReset?: boolean;
}): Promise<LivePushResult> {
  if (typeof window === 'undefined') return { ok: false };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true };
  }

  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const startedAt = performance.now();
  const bodyStr = JSON.stringify({
    snapshot: {
      ...params.snapshot,
      roomId: cleanRoomId,
    },
    forceReset: Boolean(params.forceReset),
  });

  try {
    const res = await fetchWithTimeout(
      `/api/live-sync/${encodeURIComponent(cleanRoomId)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: bodyStr,
      },
      3000
    );

    if (!res.ok) {
      return { ok: false, status: res.status };
    }

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      roomId?: string;
      revision?: number;
      updatedAt?: number;
      deduplicated?: boolean;
      subscribers?: number;
    };

    return {
      ok: Boolean(data.ok),
      roomId: data.roomId || cleanRoomId,
      revision:
        typeof data.revision === 'number'
          ? data.revision
          : Number(params.snapshot.revision) || 1,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      deduplicated: Boolean(data.deduplicated),
      subscribers: typeof data.subscribers === 'number' ? data.subscribers : 0,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch {
    return {
      ok: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    };
  }
}

export async function fetchLatestRealtimeRoomPayload<T = Record<string, unknown>>(
  roomId: string,
  matchId?: string
): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  const cleanRoomId = sanitizeLiveRoomId(roomId);
  const qs = matchId ? `?match=${encodeURIComponent(matchId)}` : '';
  try {
    const res = await fetchWithTimeout(
      `/api/live-sync/${encodeURIComponent(cleanRoomId)}/latest${qs}`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      },
      3000
    );
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      snapshot?: T | null;
    } | null;
    return data?.ok && data.snapshot ? data.snapshot : null;
  } catch {
    return null;
  }
}

/**
 * Self-healing Server-Sent Events (SSE) stream with a 30-second heartbeat watchdog
 * and automatic `/latest` resync on reconnect. Built specifically for vMix CEF,
 * OBS Browser Source, and mobile browsers where silent TCP drops can otherwise
 * leave `EventSource` frozen without firing `onerror`.
 */
export function subscribeRealtimeRoomStream<T extends object>(params: {
  roomId: string;
  matchId?: string;
  onSnapshot: (snapshot: T) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
  onHeartbeat?: (serverTs: number) => void;
}): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const qs = params.matchId ? `?match=${encodeURIComponent(params.matchId)}` : '';
  const url = `/api/live-sync/${encodeURIComponent(cleanRoomId)}/stream${qs}`;

  let closed = false;
  let es: EventSource | null = null;
  let retryTimer: number | null = null;
  let watchdogTimer: number | null = null;
  let retryDelayMs = 350;
  let hasConnectedOnce = false;

  const WATCHDOG_TIMEOUT_MS = 12_000;

  const clearRetry = () => {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const clearWatchdog = () => {
    if (watchdogTimer !== null) {
      window.clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  const pullLatestSafely = () => {
    void fetchLatestRealtimeRoomPayload<T>(cleanRoomId, params.matchId).then((snap) => {
      if (closed || !snap) return;
      params.onSnapshot(snap);
    });
  };

  const scheduleReconnect = () => {
    if (closed) return;
    clearWatchdog();
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      params.onStatusChange?.('offline');
      return;
    }
    params.onStatusChange?.('reconnecting');
    clearRetry();
    const delay = retryDelayMs;
    retryDelayMs = Math.min(2500, Math.round(retryDelayMs * 1.5));
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  };

  const armWatchdog = () => {
    clearWatchdog();
    if (closed) return;
    watchdogTimer = window.setTimeout(() => {
      watchdogTimer = null;
      if (closed) return;
      // No heartbeat/event received for 30s — stream is likely half-open in vMix CEF.
      // Pull /latest immediately so zero updates are missed, then cleanly reconnect SSE.
      pullLatestSafely();
      scheduleReconnect();
    }, WATCHDOG_TIMEOUT_MS);
  };

  const handlePayload = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as T;
      if (parsed && typeof parsed === 'object') {
        params.onSnapshot(parsed);
      }
    } catch {
      // ignore malformed SSE frame
    }
  };

  const connect = () => {
    if (closed) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      params.onStatusChange?.('offline');
      return;
    }

    try {
      es?.close();
    } catch {
      // ignore
    }

    const source = new EventSource(url);
    es = source;
    armWatchdog();

    source.addEventListener('connected', () => {
      if (closed) return;
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      params.onHeartbeat?.(Date.now());
      if (hasConnectedOnce) {
        // After any reconnect, immediately reconcile with /latest so no ball was missed during gap
        pullLatestSafely();
      }
      hasConnectedOnce = true;
    });

    source.addEventListener('ping', (evt) => {
      if (closed) return;
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      let ts = Date.now();
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as { ts?: number };
        if (typeof parsed?.ts === 'number') ts = parsed.ts;
      } catch {
        // ignore
      }
      params.onHeartbeat?.(ts);
    });

    source.addEventListener('snapshot', (evt) => {
      if (closed) return;
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      handlePayload((evt as MessageEvent).data);
    });

    source.addEventListener('update', (evt) => {
      if (closed) return;
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      handlePayload((evt as MessageEvent).data);
    });

    source.onopen = () => {
      if (closed) return;
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
    };

    source.onerror = () => {
      scheduleReconnect();
    };
  };

  const onOnline = () => {
    if (closed) return;
    retryDelayMs = 350;
    params.onStatusChange?.('reconnecting');
    clearRetry();
    pullLatestSafely();
    connect();
  };

  const onOffline = () => {
    if (closed) return;
    clearRetry();
    clearWatchdog();
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
    params.onStatusChange?.('offline');
  };

  const onVisibility = () => {
    if (closed || document.visibilityState !== 'visible') return;
    pullLatestSafely();
    if (!es || es.readyState === EventSource.CLOSED) {
      retryDelayMs = 350;
      clearRetry();
      connect();
    }
  };

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisibility);

  connect();

  return () => {
    closed = true;
    clearRetry();
    clearWatchdog();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisibility);
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
  };
}

/**
 * Pushes a compact Cricket live scoreboard update to the Express Real-Time Broadcast Hub.
 */
export async function pushRealtimeScoreboardUpdate(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
  forceReset?: boolean;
}): Promise<LivePushResult> {
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const snapshot = buildCompactLiveSnapshot({
    state: params.state,
    roomId: cleanRoomId,
    actionId: params.actionId,
    deviceId: params.deviceId,
    forceReset: params.forceReset,
  });

  return pushRealtimeRoomPayload({
    roomId: cleanRoomId,
    snapshot: snapshot as unknown as Record<string, unknown>,
    forceReset: params.forceReset,
  });
}

export async function fetchLatestRealtimeSnapshot(
  roomId: string,
  matchId?: string
): Promise<CompactLiveScoreboardSnapshot | null> {
  return fetchLatestRealtimeRoomPayload<CompactLiveScoreboardSnapshot>(roomId, matchId);
}

export function subscribeRealtimeScoreboardStream(params: {
  roomId: string;
  matchId?: string;
  onSnapshot: (snapshot: CompactLiveScoreboardSnapshot) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
  onHeartbeat?: (serverTs: number) => void;
}): () => void {
  return subscribeRealtimeRoomStream<CompactLiveScoreboardSnapshot>({
    roomId: params.roomId,
    matchId: params.matchId,
    onSnapshot: (snap) => {
      if (snap && snap.roomId) {
        params.onSnapshot(snap);
      }
    },
    onStatusChange: params.onStatusChange,
    onHeartbeat: params.onHeartbeat,
  });
}
