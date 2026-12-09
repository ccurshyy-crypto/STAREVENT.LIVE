import type { RealtimeChannel } from '@supabase/supabase-js';
import type { CricketSuiteState } from '../types/cricketSuite';
import type { FirestoreConnectionStatus } from './firestoreLiveSync';
import {
  buildCompactLiveSnapshot,
  isMinimalLiveScoreDelta,
  sanitizeLiveRoomId,
  type CompactLiveScoreboardSnapshot,
  type MinimalLiveScoreDelta,
} from './realtimeLiveSync';
import { unwrapFirestoreValues } from './safeRender';
import { getSupabaseClient, SUPABASE_SCOREBOARD_TABLE } from './supabaseClient';

export interface SupabaseLivePushResult {
  ok: boolean;
  roomId: string;
  revision: number;
  updatedAt: number;
  latencyMs: number;
  viaBroadcast: boolean;
  viaTable: boolean;
  restricted?: boolean;
  offline?: boolean;
  error?: string;
}

const MAX_INLINE_DATA_URI_CHARS = 6_000;
const QUOTA_BACKOFF_MS = 45_000;

let supabaseTableRestrictedUntil = 0;

function isQuotaOrRestrictionError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('exceed_egress_quota') ||
    lower.includes('restricted') ||
    lower.includes('spend cap') ||
    lower.includes('payment required') ||
    lower.includes('quota')
  );
}

/**
 * Keeps live score control payloads ultra-lean (~4–12 KB) so Supabase Realtime Broadcast
 * delivers updates in <30ms and avoids high egress from large base64 images.
 */
export function buildSupabaseScoreboardSnapshot(params: {
  state: CricketSuiteState;
  roomId: string;
  actionId: string;
  deviceId: string;
  seq?: number;
  forceReset?: boolean;
}): CompactLiveScoreboardSnapshot {
  const compact = buildCompactLiveSnapshot(params);
  const leanMatch = compact.matchState
    ? {
        ...compact.matchState,
        undoStack: [],
      }
    : null;

  const leanTeams = compact.teams.map((team) => ({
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

  return {
    ...compact,
    matchState: leanMatch,
    teams: leanTeams,
  };
}

function parseSupabasePayloadToSnapshot(
  raw: unknown,
  roomId: string,
  rowUpdatedAt?: string | null
): CompactLiveScoreboardSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const safeRaw = unwrapFirestoreValues(raw);
  if (!safeRaw || typeof safeRaw !== 'object') return null;
  const obj = safeRaw as Record<string, unknown>;

  // Already a CompactLiveScoreboardSnapshot
  if ('matchState' in obj && 'overlayState' in obj) {
    const snap = obj as unknown as CompactLiveScoreboardSnapshot;
    return {
      ...snap,
      roomId: sanitizeLiveRoomId(snap.roomId || roomId),
      revision: Math.max(1, Number(snap.revision) || 1),
      updatedAt:
        typeof snap.updatedAt === 'number' && Number.isFinite(snap.updatedAt)
          ? snap.updatedAt
          : rowUpdatedAt
            ? Date.parse(rowUpdatedAt) || Date.now()
            : Date.now(),
      teams: Array.isArray(snap.teams) ? snap.teams : [],
    };
  }

  // Legacy full CricketSuiteState stored directly in live_scoreboards.data
  if (Array.isArray(obj.matches) || Array.isArray(obj.teams)) {
    const legacy = obj as unknown as CricketSuiteState;
    const built = buildCompactLiveSnapshot({
      state: legacy,
      roomId,
      actionId: `sb_legacy_${Number(legacy.revision) || 1}`,
      deviceId: legacy.lastModifiedByDevice || 'supabase',
    });
    if (rowUpdatedAt) {
      const parsedTs = Date.parse(rowUpdatedAt);
      if (Number.isFinite(parsedTs)) {
        built.updatedAt = parsedTs;
      }
    }
    return built;
  }

  return null;
}

interface RoomListener {
  matchId?: string;
  onSnapshot: (snap: CompactLiveScoreboardSnapshot) => void;
  onDelta?: (delta: MinimalLiveScoreDelta) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
}

interface SharedRoomChannel {
  roomId: string;
  channel: RealtimeChannel | null;
  subscribed: boolean;
  connecting: boolean;
  failed: boolean;
  retryDelayMs: number;
  reconnectTimer: number | null;
  readyPromise: Promise<boolean>;
  listeners: Set<RoomListener>;
  connect: () => void;
  destroy: () => void;
}

const roomChannels = new Map<string, SharedRoomChannel>();

function matchesOptionalMatchId(
  requestedMatchId: string | undefined,
  snap: CompactLiveScoreboardSnapshot
): boolean {
  if (!requestedMatchId) return true;
  const target = requestedMatchId.trim().toLowerCase();
  const active = (snap.activeMatchId || '').trim().toLowerCase();
  const stateId = (snap.matchState?.id || '').trim().toLowerCase();
  if (!active && !stateId) return true;
  return active === target || stateId === target;
}

function getOrCreateRoomChannel(roomId: string): SharedRoomChannel {
  const cleanRoom = sanitizeLiveRoomId(roomId);
  const existing = roomChannels.get(cleanRoom);
  if (existing) {
    // If previous socket failed and no reconnect is in flight, revive immediately
    if (!existing.subscribed && !existing.connecting && existing.failed) {
      existing.connect();
    }
    return existing;
  }

  const supabase = getSupabaseClient();
  const listeners = new Set<RoomListener>();

  const deliverToAll = (snap: CompactLiveScoreboardSnapshot | null) => {
    if (!snap) return;
    listeners.forEach((listener) => {
      if (!matchesOptionalMatchId(listener.matchId, snap)) {
        return;
      }
      listener.onSnapshot(snap);
    });
  };

  const deliverDeltaToAll = (rawPayload: unknown) => {
    const safeRaw = unwrapFirestoreValues(rawPayload);
    if (!isMinimalLiveScoreDelta(safeRaw)) return;
    const normalizedDelta: MinimalLiveScoreDelta = {
      ...safeRaw,
      roomId: sanitizeLiveRoomId(safeRaw.roomId || cleanRoom),
    };
    listeners.forEach((listener) => {
      if (
        listener.matchId &&
        normalizedDelta.matchId &&
        listener.matchId.trim().toLowerCase() !== normalizedDelta.matchId.trim().toLowerCase()
      ) {
        return;
      }
      listener.onDelta?.(normalizedDelta);
    });
  };

  let closed = false;
  let connectSeq = 0;

  const entry: SharedRoomChannel = {
    roomId: cleanRoom,
    channel: null,
    subscribed: false,
    connecting: false,
    failed: false,
    retryDelayMs: 400,
    reconnectTimer: null,
    readyPromise: Promise.resolve(false),
    listeners,
    connect: () => {},
    destroy: () => {},
  };

  const clearReconnectTimer = () => {
    if (entry.reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (closed || typeof window === 'undefined') return;
    if (entry.reconnectTimer !== null) return;
    const delay = entry.retryDelayMs;
    entry.retryDelayMs = Math.min(4_000, Math.round(entry.retryDelayMs * 1.6));
    entry.reconnectTimer = window.setTimeout(() => {
      entry.reconnectTimer = null;
      if (closed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        entry.listeners.forEach((l) => l.onStatusChange?.('offline'));
        return;
      }
      entry.connect();
    }, delay);
  };

  entry.connect = () => {
    if (closed) return;
    clearReconnectTimer();

    const prevChannel = entry.channel;
    if (prevChannel) {
      entry.channel = null;
      try {
        void supabase.removeChannel(prevChannel);
      } catch {
        // ignore channel cleanup error
      }
    }

    const mySeq = ++connectSeq;
    entry.subscribed = false;
    entry.connecting = true;
    entry.failed = false;

    let resolveReady: (ok: boolean) => void = () => {};
    let settledReady = false;
    const finishReady = (ok: boolean) => {
      if (settledReady) return;
      settledReady = true;
      resolveReady(ok);
    };

    entry.readyPromise = new Promise<boolean>((resolve) => {
      resolveReady = resolve;
    });

    const channel = supabase
      .channel(`cricket-live:${cleanRoom}`, {
        config: {
          broadcast: { self: false, ack: false },
        },
      })
      .on('broadcast', { event: 'score_update' }, (msg) => {
        if (closed || mySeq !== connectSeq) return;
        deliverToAll(parseSupabasePayloadToSnapshot(msg?.payload, cleanRoom));
      })
      .on('broadcast', { event: 'score_delta' }, (msg) => {
        if (closed || mySeq !== connectSeq) return;
        deliverDeltaToAll(msg?.payload);
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: SUPABASE_SCOREBOARD_TABLE,
          filter: `match_id=eq.${cleanRoom}`,
        },
        (payload) => {
          if (closed || mySeq !== connectSeq) return;
          const nextRow = (payload?.new ?? null) as {
            data?: unknown;
            updated_at?: string | null;
          } | null;
          if (!nextRow?.data) return;
          deliverToAll(
            parseSupabasePayloadToSnapshot(
              nextRow.data,
              cleanRoom,
              nextRow.updated_at ?? null
            )
          );
        }
      );

    entry.channel = channel;

    channel.subscribe((status) => {
      if (closed || mySeq !== connectSeq) return;
      if (status === 'SUBSCRIBED') {
        entry.subscribed = true;
        entry.connecting = false;
        entry.failed = false;
        entry.retryDelayMs = 400;
        clearReconnectTimer();
        finishReady(true);
        entry.listeners.forEach((l) => l.onStatusChange?.('connected'));
      } else if (
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT' ||
        status === 'CLOSED'
      ) {
        entry.subscribed = false;
        entry.connecting = false;
        entry.failed = true;
        finishReady(false);
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        entry.listeners.forEach((l) =>
          l.onStatusChange?.(offline ? 'offline' : 'reconnecting')
        );
        scheduleReconnect();
      }
    });

    // Never block rapid scoring taps waiting on WebSocket handshake
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        if (mySeq !== connectSeq) return;
        finishReady(entry.subscribed);
      }, 900);
    }
  };

  entry.destroy = () => {
    closed = true;
    clearReconnectTimer();
    const ch = entry.channel;
    entry.channel = null;
    entry.subscribed = false;
    entry.connecting = false;
    if (ch) {
      try {
        void supabase.removeChannel(ch);
      } catch {
        // ignore
      }
    }
  };

  roomChannels.set(cleanRoom, entry);
  entry.connect();

  return entry;
}

function withPromiseTimeout<T>(promise: PromiseLike<T>, ms: number, fallbackError: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => reject(new Error(fallbackError)), ms)
        : setTimeout(() => reject(new Error(fallbackError)), ms);
    Promise.resolve(promise).then(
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
}

/**
 * Eagerly opens and keeps warm the Supabase Realtime WebSocket channel for a scoring room
 * so the very first ball tap fires over an already-subscribed socket in <25ms.
 */
export function warmSupabaseRoomChannel(roomId: string): void {
  const cleanRoom = sanitizeLiveRoomId(roomId);
  if (!cleanRoom) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  getOrCreateRoomChannel(cleanRoom);
}

/**
 * ZERO-BLOCKING instant Supabase Realtime WebSocket Broadcast (<25ms).
 * Never waits on Postgres HTTP writes — call this immediately on every ball tap!
 */
export async function broadcastSupabaseScoreboardInstant(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
  forceReset?: boolean;
  prebuiltSnapshot?: CompactLiveScoreboardSnapshot;
}): Promise<SupabaseLivePushResult> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cleanRoom = sanitizeLiveRoomId(params.roomId);
  const snapshot =
    params.prebuiltSnapshot ??
    buildSupabaseScoreboardSnapshot({
      state: params.state,
      roomId: cleanRoom,
      actionId: params.actionId,
      deviceId: params.deviceId,
      forceReset: params.forceReset,
    });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      roomId: cleanRoom,
      revision: snapshot.revision,
      updatedAt: snapshot.updatedAt,
      latencyMs: 0,
      viaBroadcast: false,
      viaTable: false,
      offline: true,
    };
  }

  let viaBroadcast = false;
  let errorMessage: string | undefined;

  try {
    const shared = getOrCreateRoomChannel(cleanRoom);
    if (!shared.subscribed) {
      if (shared.failed && !shared.connecting) {
        shared.connect();
      }
      await shared.readyPromise;
    }
    if (shared.subscribed && shared.channel) {
      const sendRes = await withPromiseTimeout(
        shared.channel.send({
          type: 'broadcast',
          event: 'score_update',
          payload: snapshot,
        }),
        1500,
        'Supabase broadcast send timeout'
      );
      viaBroadcast = sendRes === 'ok';
      if (!viaBroadcast) {
        shared.subscribed = false;
        shared.failed = true;
      }
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : 'Supabase broadcast failed.';
  }

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const latencyMs = Math.max(1, Math.round(endedAt - startedAt));

  return {
    ok: viaBroadcast,
    roomId: cleanRoom,
    revision: snapshot.revision,
    updatedAt: snapshot.updatedAt,
    latencyMs,
    viaBroadcast,
    viaTable: false,
    error: viaBroadcast ? undefined : errorMessage,
  };
}

/**
 * ULTRA-LIGHT (~1 KB) instant Supabase WebSocket Broadcast for slow 2G/3G networks.
 * Transmits ONLY minimal score delta fields (`runs`, `wickets`, `overs`, `balls`, `striker`,
 * `nonStriker`, `bowler`, `recentBalls`, `seq`, `updatedAt`) in a single WebSocket frame.
 */
export async function broadcastSupabaseScoreDeltaInstant(params: {
  roomId: string;
  delta: MinimalLiveScoreDelta;
}): Promise<SupabaseLivePushResult> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cleanRoom = sanitizeLiveRoomId(params.roomId);
  const delta: MinimalLiveScoreDelta = {
    ...params.delta,
    roomId: cleanRoom,
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      roomId: cleanRoom,
      revision: delta.revision,
      updatedAt: delta.updatedAt,
      latencyMs: 0,
      viaBroadcast: false,
      viaTable: false,
      offline: true,
    };
  }

  let viaBroadcast = false;
  let errorMessage: string | undefined;

  try {
    const shared = getOrCreateRoomChannel(cleanRoom);
    if (!shared.subscribed) {
      if (shared.failed && !shared.connecting) {
        shared.connect();
      }
      await shared.readyPromise;
    }
    if (shared.subscribed && shared.channel) {
      const sendRes = await withPromiseTimeout(
        shared.channel.send({
          type: 'broadcast',
          event: 'score_delta',
          payload: delta,
        }),
        2000,
        'Supabase score_delta broadcast timeout'
      );
      viaBroadcast = sendRes === 'ok';
      if (!viaBroadcast) {
        shared.subscribed = false;
        shared.failed = true;
      }
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : 'Supabase score_delta broadcast failed.';
  }

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    ok: viaBroadcast,
    roomId: cleanRoom,
    revision: delta.revision,
    updatedAt: delta.updatedAt,
    latencyMs: Math.max(1, Math.round(endedAt - startedAt)),
    viaBroadcast,
    viaTable: false,
    error: viaBroadcast ? undefined : errorMessage,
  };
}

/**
 * Durable background Postgres upsert into `live_scoreboards` with a strict 3.5s timeout
 * so cold-start overlays and browser reloads always load the latest score without ever
 * blocking the real-time WebSocket broadcast lane.
 */
export async function upsertSupabaseScoreboardSnapshot(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
  forceReset?: boolean;
  prebuiltSnapshot?: CompactLiveScoreboardSnapshot;
}): Promise<SupabaseLivePushResult> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cleanRoom = sanitizeLiveRoomId(params.roomId);
  const snapshot =
    params.prebuiltSnapshot ??
    buildSupabaseScoreboardSnapshot({
      state: params.state,
      roomId: cleanRoom,
      actionId: params.actionId,
      deviceId: params.deviceId,
      forceReset: params.forceReset,
    });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      roomId: cleanRoom,
      revision: snapshot.revision,
      updatedAt: snapshot.updatedAt,
      latencyMs: 0,
      viaBroadcast: false,
      viaTable: false,
      offline: true,
    };
  }

  if (Date.now() < supabaseTableRestrictedUntil) {
    return {
      ok: false,
      roomId: cleanRoom,
      revision: snapshot.revision,
      updatedAt: snapshot.updatedAt,
      latencyMs: 1,
      viaBroadcast: false,
      viaTable: false,
      restricted: true,
    };
  }

  let viaTable = false;
  let restricted = false;
  let errorMessage: string | undefined;

  try {
    const supabase = getSupabaseClient();
    const { error } = await withPromiseTimeout(
      supabase.from(SUPABASE_SCOREBOARD_TABLE).upsert(
        {
          match_id: cleanRoom,
          sport: 'cricket',
          data: snapshot,
          updated_at: new Date(snapshot.updatedAt).toISOString(),
        },
        { onConflict: 'match_id' }
      ),
      5500,
      'Supabase table upsert timeout'
    );

    if (!error) {
      viaTable = true;
    } else {
      const msg = error.message || 'Supabase live_scoreboards upsert failed.';
      errorMessage = msg;
      if (isQuotaOrRestrictionError(msg)) {
        restricted = true;
        supabaseTableRestrictedUntil = Date.now() + QUOTA_BACKOFF_MS;
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Supabase upsert error.';
    errorMessage = msg;
    if (isQuotaOrRestrictionError(msg)) {
      restricted = true;
      supabaseTableRestrictedUntil = Date.now() + QUOTA_BACKOFF_MS;
    }
  }

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const latencyMs = Math.max(1, Math.round(endedAt - startedAt));

  return {
    ok: viaTable,
    roomId: cleanRoom,
    revision: snapshot.revision,
    updatedAt: snapshot.updatedAt,
    latencyMs,
    viaBroadcast: false,
    viaTable,
    restricted,
    error: viaTable ? undefined : errorMessage,
  };
}

/**
 * Combined push helper running WebSocket Broadcast + Table upsert in parallel.
 */
export async function pushSupabaseScoreboardUpdate(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
  forceReset?: boolean;
  persistToTable?: boolean;
}): Promise<SupabaseLivePushResult> {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cleanRoom = sanitizeLiveRoomId(params.roomId);
  const snapshot = buildSupabaseScoreboardSnapshot({
    state: params.state,
    roomId: cleanRoom,
    actionId: params.actionId,
    deviceId: params.deviceId,
    forceReset: params.forceReset,
  });

  const [bRes, tRes] = await Promise.all([
    broadcastSupabaseScoreboardInstant({ ...params, roomId: cleanRoom, prebuiltSnapshot: snapshot }),
    params.persistToTable !== false
      ? upsertSupabaseScoreboardSnapshot({ ...params, roomId: cleanRoom, prebuiltSnapshot: snapshot })
      : Promise.resolve<SupabaseLivePushResult>({
          ok: false,
          roomId: cleanRoom,
          revision: snapshot.revision,
          updatedAt: snapshot.updatedAt,
          latencyMs: 0,
          viaBroadcast: false,
          viaTable: false,
        }),
  ]);

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const latencyMs = bRes.viaBroadcast
    ? bRes.latencyMs
    : Math.max(1, Math.round(endedAt - startedAt));

  return {
    ok: bRes.viaBroadcast || tRes.viaTable,
    roomId: cleanRoom,
    revision: snapshot.revision,
    updatedAt: snapshot.updatedAt,
    latencyMs,
    viaBroadcast: bRes.viaBroadcast,
    viaTable: tRes.viaTable,
    restricted: tRes.restricted,
    offline: bRes.offline || tRes.offline,
    error: bRes.viaBroadcast || tRes.viaTable ? undefined : bRes.error || tRes.error,
  };
}

/**
 * Cold-start & safety reconciliation fetch of the latest live scoreboard snapshot
 * from Supabase `live_scoreboards` (with strict 3.5s timeout so recovery never hangs).
 */
export async function fetchLatestSupabaseScoreboard(
  roomId: string
): Promise<CompactLiveScoreboardSnapshot | null> {
  const cleanRoom = sanitizeLiveRoomId(roomId);
  if (!cleanRoom || Date.now() < supabaseTableRestrictedUntil) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await withPromiseTimeout(
      supabase
        .from(SUPABASE_SCOREBOARD_TABLE)
        .select('match_id, data, updated_at')
        .eq('match_id', cleanRoom)
        .maybeSingle(),
      3500,
      'Supabase fetch timeout'
    );

    if (error) {
      if (isQuotaOrRestrictionError(error.message || '')) {
        supabaseTableRestrictedUntil = Date.now() + QUOTA_BACKOFF_MS;
      }
      return null;
    }

    if (!data?.data) return null;
    return parseSupabasePayloadToSnapshot(
      data.data,
      cleanRoom,
      typeof data.updated_at === 'string' ? data.updated_at : null
    );
  } catch {
    return null;
  }
}

/**
 * Subscribe to real-time cricket score updates from Supabase:
 * - Instant Realtime Broadcast (`cricket-live:<ROOM>`, event `score_update`)
 * - Durable Postgres Changes (`live_scoreboards`, `match_id=eq.<ROOM>`)
 * Automatically reconnects on socket error/timeout/close or network recovery.
 */
export function subscribeSupabaseScoreboard(params: {
  roomId: string;
  matchId?: string;
  onSnapshot: (snap: CompactLiveScoreboardSnapshot) => void;
  onDelta?: (delta: MinimalLiveScoreDelta) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
}): () => void {
  const cleanRoom = sanitizeLiveRoomId(params.roomId);
  if (!cleanRoom) return () => {};

  const shared = getOrCreateRoomChannel(cleanRoom);
  const listener: RoomListener = {
    matchId: params.matchId,
    onSnapshot: params.onSnapshot,
    onDelta: params.onDelta,
    onStatusChange: params.onStatusChange,
  };
  shared.listeners.add(listener);

  if (shared.subscribed) {
    params.onStatusChange?.('connected');
  } else if (shared.failed && !shared.connecting) {
    shared.connect();
  }

  const handleOnline = () => {
    const current = roomChannels.get(cleanRoom);
    if (current && !current.subscribed && !current.connecting) {
      current.retryDelayMs = 400;
      current.connect();
    }
  };

  const handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      const current = roomChannels.get(cleanRoom);
      if (current && !current.subscribed && !current.connecting) {
        current.retryDelayMs = 400;
        current.connect();
      }
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    shared.listeners.delete(listener);
    if (shared.listeners.size === 0) {
      roomChannels.delete(cleanRoom);
      shared.destroy();
    }
  };
}

