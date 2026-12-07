import type { RealtimeChannel } from '@supabase/supabase-js';
import type { CricketSuiteState } from '../types/cricketSuite';
import type { FirestoreConnectionStatus } from './firestoreLiveSync';
import {
  buildCompactLiveSnapshot,
  sanitizeLiveRoomId,
  type CompactLiveScoreboardSnapshot,
} from './realtimeLiveSync';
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
const QUOTA_BACKOFF_MS = 60_000;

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
  const obj = raw as Record<string, unknown>;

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
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
}

interface SharedRoomChannel {
  roomId: string;
  channel: RealtimeChannel;
  subscribed: boolean;
  readyPromise: Promise<boolean>;
  listeners: Set<RoomListener>;
}

const roomChannels = new Map<string, SharedRoomChannel>();

function getOrCreateRoomChannel(roomId: string): SharedRoomChannel {
  const cleanRoom = sanitizeLiveRoomId(roomId);
  const existing = roomChannels.get(cleanRoom);
  if (existing) return existing;

  const supabase = getSupabaseClient();
  const listeners = new Set<RoomListener>();

  const deliverToAll = (snap: CompactLiveScoreboardSnapshot | null) => {
    if (!snap) return;
    listeners.forEach((listener) => {
      if (
        listener.matchId &&
        snap.activeMatchId &&
        snap.activeMatchId !== listener.matchId &&
        snap.matchState &&
        snap.matchState.id !== listener.matchId
      ) {
        return;
      }
      listener.onSnapshot(snap);
    });
  };

  let resolveReady: (ok: boolean) => void = () => {};
  const readyPromise = new Promise<boolean>((resolve) => {
    resolveReady = resolve;
  });

  const channel = supabase
    .channel(`cricket-live:${cleanRoom}`, {
      config: {
        broadcast: { self: false, ack: false },
      },
    })
    .on('broadcast', { event: 'score_update' }, (msg) => {
      deliverToAll(parseSupabasePayloadToSnapshot(msg?.payload, cleanRoom));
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

  const entry: SharedRoomChannel = {
    roomId: cleanRoom,
    channel,
    subscribed: false,
    readyPromise,
    listeners,
  };
  roomChannels.set(cleanRoom, entry);

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      entry.subscribed = true;
      resolveReady(true);
      entry.listeners.forEach((l) => l.onStatusChange?.('connected'));
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      entry.subscribed = false;
      resolveReady(false);
      entry.listeners.forEach((l) => l.onStatusChange?.('reconnecting'));
    }
  });

  // Never block rapid scoring taps waiting on WebSocket handshake
  if (typeof window !== 'undefined') {
    window.setTimeout(() => {
      resolveReady(entry.subscribed);
    }, 1500);
  }

  return entry;
}

/**
 * Push a live cricket score update to Supabase:
 * 1. Instant WebSocket Broadcast (`cricket-live:<ROOM>`) for sub-30ms OBS/vMix delivery
 * 2. Durable upsert into `live_scoreboards` (`match_id = <ROOM>`) for cold starts & refreshes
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
  let viaTable = false;
  let restricted = false;
  let errorMessage: string | undefined;

  // 1. Instant Supabase Realtime WebSocket Broadcast
  try {
    const shared = getOrCreateRoomChannel(cleanRoom);
    if (!shared.subscribed) {
      await shared.readyPromise;
    }
    if (shared.subscribed) {
      const sendRes = await shared.channel.send({
        type: 'broadcast',
        event: 'score_update',
        payload: snapshot,
      });
      viaBroadcast = sendRes === 'ok';
    }
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : 'Supabase broadcast failed.';
  }

  // 2. Durable upsert into `live_scoreboards` (skip during quota backoff)
  const shouldWriteTable =
    params.persistToTable !== false && Date.now() >= supabaseTableRestrictedUntil;

  if (shouldWriteTable) {
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from(SUPABASE_SCOREBOARD_TABLE).upsert(
        {
          match_id: cleanRoom,
          sport: 'cricket',
          data: snapshot,
          updated_at: new Date(snapshot.updatedAt).toISOString(),
        },
        { onConflict: 'match_id' }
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
  } else if (Date.now() < supabaseTableRestrictedUntil) {
    restricted = true;
  }

  const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const latencyMs = Math.max(1, Math.round(endedAt - startedAt));

  return {
    ok: viaBroadcast || viaTable,
    roomId: cleanRoom,
    revision: snapshot.revision,
    updatedAt: snapshot.updatedAt,
    latencyMs,
    viaBroadcast,
    viaTable,
    restricted,
    error: viaBroadcast || viaTable ? undefined : errorMessage,
  };
}

/**
 * Cold-start fetch of the latest live scoreboard snapshot from Supabase `live_scoreboards`.
 */
export async function fetchLatestSupabaseScoreboard(
  roomId: string
): Promise<CompactLiveScoreboardSnapshot | null> {
  const cleanRoom = sanitizeLiveRoomId(roomId);
  if (!cleanRoom || Date.now() < supabaseTableRestrictedUntil) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from(SUPABASE_SCOREBOARD_TABLE)
      .select('match_id, data, updated_at')
      .eq('match_id', cleanRoom)
      .maybeSingle();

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
 */
export function subscribeSupabaseScoreboard(params: {
  roomId: string;
  matchId?: string;
  onSnapshot: (snap: CompactLiveScoreboardSnapshot) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
}): () => void {
  const cleanRoom = sanitizeLiveRoomId(params.roomId);
  if (!cleanRoom) return () => {};

  const shared = getOrCreateRoomChannel(cleanRoom);
  const listener: RoomListener = {
    matchId: params.matchId,
    onSnapshot: params.onSnapshot,
    onStatusChange: params.onStatusChange,
  };
  shared.listeners.add(listener);

  if (shared.subscribed) {
    params.onStatusChange?.('connected');
  }

  return () => {
    shared.listeners.delete(listener);
    if (shared.listeners.size === 0) {
      roomChannels.delete(cleanRoom);
      void getSupabaseClient().removeChannel(shared.channel);
    }
  };
}
