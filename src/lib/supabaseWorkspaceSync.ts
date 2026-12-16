import type { RealtimeChannel } from '@supabase/supabase-js';
import type { CricketSuiteState } from '../types/cricketSuite';
import { getSupabaseClient, SUPABASE_SCOREBOARD_TABLE } from './supabaseClient';
import { unwrapFirestoreValues } from './safeRender';

export const WORKSPACE_SPORT_TAG = 'cricket_workspace';
const WORKSPACE_ROW_PREFIX = 'ws:';
const WORKSPACE_CHANNEL_PREFIX = 'starevent:workspace:';

export interface SupabaseWorkspacePayload {
  version: 2;
  userKey: string;
  revision: number;
  updatedAt: number;
  deviceId: string;
  actionId: string;
  explicitDeletion?: boolean;
  workspace: Partial<CricketSuiteState>;
}

export interface SupabaseWorkspaceFetchResult {
  ok: boolean;
  exists: boolean;
  userKey: string;
  revision: number;
  updatedAt: number;
  deviceId?: string;
  state: Partial<CricketSuiteState> | null;
  fromLegacyKey?: boolean;
  offline?: boolean;
  error?: string;
}

export interface SupabaseWorkspaceSaveResult {
  ok: boolean;
  userKey: string;
  revision: number;
  updatedAt: number;
  viaTable: boolean;
  viaBroadcast: boolean;
  offline?: boolean;
  error?: string;
}

/**
 * Strictly normalizes any user identifier (email, Firebase/Supabase UID, or Access ID)
 * to a single lowercase canonical key shared identically across Mobile, PC, www, and non-www.
 */
export function normalizeCloudUserKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9@._-]/g, '_')
    .slice(0, 96);
}

export function getWorkspaceCloudRowId(userKey: string): string {
  const normalized = normalizeCloudUserKey(userKey);
  return `${WORKSPACE_ROW_PREFIX}${normalized}`;
}

function getWorkspaceBroadcastChannelName(userKey: string): string {
  const normalized = normalizeCloudUserKey(userKey).replace(/[^a-z0-9_-]/g, '_');
  return `${WORKSPACE_CHANNEL_PREFIX}${normalized}`;
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    Promise.resolve(promise)
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function extractWorkspaceFromRowData(
  rawData: unknown,
  rowUpdatedAt?: string | null
): {
  state: Partial<CricketSuiteState>;
  revision: number;
  updatedAt: number;
  deviceId?: string;
} | null {
  if (!rawData || typeof rawData !== 'object') return null;
  const unwrapped = unwrapFirestoreValues(rawData);
  if (!unwrapped || typeof unwrapped !== 'object') return null;
  const obj = unwrapped as Record<string, unknown>;

  // Wrapped SupabaseWorkspacePayload format
  if (obj.workspace && typeof obj.workspace === 'object') {
    const ws = obj.workspace as Partial<CricketSuiteState>;
    const rev = Math.max(1, Number(obj.revision ?? ws.revision) || 1);
    const ts =
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
        ? obj.updatedAt
        : typeof ws.updatedAt === 'number' && Number.isFinite(ws.updatedAt) && ws.updatedAt > 0
          ? ws.updatedAt
          : rowUpdatedAt
            ? Date.parse(rowUpdatedAt) || Date.now()
            : Date.now();
    const dev =
      typeof obj.deviceId === 'string'
        ? obj.deviceId
        : typeof ws.lastModifiedByDevice === 'string'
          ? ws.lastModifiedByDevice
          : undefined;
    return {
      state: {
        ...ws,
        revision: rev,
        updatedAt: ts,
        lastModifiedByDevice: dev ?? ws.lastModifiedByDevice,
      },
      revision: rev,
      updatedAt: ts,
      deviceId: dev,
    };
  }

  // Direct CricketSuiteState format (legacy rows that stored full tournaments/teams/matches)
  if (
    Array.isArray(obj.tournaments) ||
    Array.isArray(obj.teams) ||
    Array.isArray(obj.matches)
  ) {
    const ws = obj as unknown as Partial<CricketSuiteState>;
    const rev = Math.max(1, Number(ws.revision) || 1);
    const ts =
      typeof ws.updatedAt === 'number' && Number.isFinite(ws.updatedAt) && ws.updatedAt > 0
        ? ws.updatedAt
        : rowUpdatedAt
          ? Date.parse(rowUpdatedAt) || Date.now()
          : Date.now();
    return {
      state: {
        ...ws,
        revision: rev,
        updatedAt: ts,
      },
      revision: rev,
      updatedAt: ts,
      deviceId: typeof ws.lastModifiedByDevice === 'string' ? ws.lastModifiedByDevice : undefined,
    };
  }

  return null;
}

interface WorkspaceChannelEntry {
  userKey: string;
  channel: RealtimeChannel | null;
  subscribed: boolean;
  connecting: boolean;
  retryDelayMs: number;
  reconnectTimer: number | null;
  readyPromise: Promise<boolean>;
  listeners: Set<{
    deviceId: string;
    onUpdate: (payload: SupabaseWorkspacePayload) => void;
  }>;
  seenActionIds: Set<string>;
  connect: () => void;
  destroy: () => void;
}

const workspaceChannels = new Map<string, WorkspaceChannelEntry>();

function rememberSeenAction(entry: WorkspaceChannelEntry, actionId: string): boolean {
  if (!actionId) return false;
  if (entry.seenActionIds.has(actionId)) return true;
  entry.seenActionIds.add(actionId);
  if (entry.seenActionIds.size > 120) {
    const oldest = entry.seenActionIds.values().next().value;
    if (oldest) entry.seenActionIds.delete(oldest);
  }
  return false;
}

function getOrCreateWorkspaceChannel(userKey: string): WorkspaceChannelEntry {
  const normalized = normalizeCloudUserKey(userKey);
  const existing = workspaceChannels.get(normalized);
  if (existing) return existing;

  const rowId = getWorkspaceCloudRowId(normalized);
  const channelName = getWorkspaceBroadcastChannelName(normalized);

  let resolveReady: ((ok: boolean) => void) | null = null;
  const resetReadyPromise = () => {
    entry.readyPromise = new Promise<boolean>((resolve) => {
      resolveReady = resolve;
    });
  };

  const entry: WorkspaceChannelEntry = {
    userKey: normalized,
    channel: null,
    subscribed: false,
    connecting: false,
    retryDelayMs: 900,
    reconnectTimer: null,
    readyPromise: Promise.resolve(false),
    listeners: new Set(),
    seenActionIds: new Set(),
    connect: () => {
      if (entry.subscribed || entry.connecting) return;
      entry.connecting = true;
      resetReadyPromise();

      const supabase = getSupabaseClient();
      if (entry.channel) {
        try {
          void supabase.removeChannel(entry.channel);
        } catch {
          // ignore
        }
        entry.channel = null;
      }

      const dispatchPayload = (payload: SupabaseWorkspacePayload) => {
        if (payload.actionId && rememberSeenAction(entry, payload.actionId)) {
          return;
        }
        for (const listener of Array.from(entry.listeners)) {
          if (payload.deviceId && payload.deviceId === listener.deviceId) {
            continue;
          }
          try {
            listener.onUpdate(payload);
          } catch {
            // keep other listeners safe
          }
        }
      };

      const ch = supabase
        .channel(channelName, {
          config: {
            broadcast: { self: false, ack: false },
          },
        })
        .on('broadcast', { event: 'workspace_update' }, (msg) => {
          const raw = msg?.payload as SupabaseWorkspacePayload | undefined;
          if (!raw || typeof raw !== 'object' || !raw.workspace) return;
          dispatchPayload({
            version: 2,
            userKey: normalized,
            revision: Math.max(1, Number(raw.revision) || 1),
            updatedAt: Number(raw.updatedAt) || Date.now(),
            deviceId: typeof raw.deviceId === 'string' ? raw.deviceId : 'remote',
            actionId: typeof raw.actionId === 'string' ? raw.actionId : '',
            explicitDeletion: Boolean(raw.explicitDeletion),
            workspace: raw.workspace,
          });
        })
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: SUPABASE_SCOREBOARD_TABLE,
            filter: `match_id=eq.${rowId}`,
          },
          (change) => {
            const row = change.new as
              | { data?: unknown; updated_at?: string | null }
              | undefined;
            if (!row?.data) return;
            const parsed = extractWorkspaceFromRowData(row.data, row.updated_at);
            if (!parsed) return;
            const rawObj = row.data as Record<string, unknown>;
            const actionId =
              typeof rawObj.actionId === 'string'
                ? rawObj.actionId
                : `pg_${parsed.revision}_${parsed.updatedAt}`;
            dispatchPayload({
              version: 2,
              userKey: normalized,
              revision: parsed.revision,
              updatedAt: parsed.updatedAt,
              deviceId: parsed.deviceId || 'supabase_db',
              actionId,
              explicitDeletion: Boolean(rawObj.explicitDeletion),
              workspace: parsed.state,
            });
          }
        );

      entry.channel = ch;

      ch.subscribe((status) => {
        if (entry.channel !== ch) return;
        if (status === 'SUBSCRIBED') {
          entry.subscribed = true;
          entry.connecting = false;
          entry.retryDelayMs = 900;
          resolveReady?.(true);
          resolveReady = null;
          return;
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          entry.subscribed = false;
          entry.connecting = false;
          resolveReady?.(false);
          resolveReady = null;
          if (entry.listeners.size > 0 && !entry.reconnectTimer && typeof window !== 'undefined') {
            const delay = entry.retryDelayMs;
            entry.retryDelayMs = Math.min(8_000, Math.round(entry.retryDelayMs * 1.6));
            entry.reconnectTimer = window.setTimeout(() => {
              entry.reconnectTimer = null;
              if (entry.listeners.size > 0) {
                entry.connect();
              }
            }, delay);
          }
        }
      });
    },
    destroy: () => {
      if (entry.reconnectTimer && typeof window !== 'undefined') {
        window.clearTimeout(entry.reconnectTimer);
        entry.reconnectTimer = null;
      }
      entry.subscribed = false;
      entry.connecting = false;
      resolveReady?.(false);
      resolveReady = null;
      if (entry.channel) {
        try {
          void getSupabaseClient().removeChannel(entry.channel);
        } catch {
          // ignore
        }
        entry.channel = null;
      }
      workspaceChannels.delete(normalized);
    },
  };

  workspaceChannels.set(normalized, entry);
  entry.connect();
  return entry;
}

/**
 * Fetches the authoritative user workspace (tournaments, teams, matches) directly from Supabase
 * filtered strictly by the logged-in user's normalized lowercase email/UID.
 * Supports one-time fallback read from legacy uppercase/alternate keys so existing data migrates seamlessly.
 */
export async function fetchCloudWorkspaceFromSupabase(
  userKey: string,
  fallbackKeys: string[] = []
): Promise<SupabaseWorkspaceFetchResult> {
  const normalized = normalizeCloudUserKey(userKey);
  if (!normalized) {
    return {
      ok: false,
      exists: false,
      userKey: '',
      revision: 0,
      updatedAt: 0,
      state: null,
      error: 'Missing user identifier.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      exists: false,
      userKey: normalized,
      revision: 0,
      updatedAt: 0,
      state: null,
      offline: true,
      error: 'Device is offline.',
    };
  }

  const canonicalRowId = getWorkspaceCloudRowId(normalized);
  const candidateRowIds = new Set<string>([canonicalRowId]);

  for (const fb of fallbackKeys) {
    const cleanFb = String(fb || '').trim();
    if (!cleanFb) continue;
    const normFb = normalizeCloudUserKey(cleanFb);
    if (normFb && normFb !== normalized) {
      candidateRowIds.add(getWorkspaceCloudRowId(normFb));
    }
    const upperFb = cleanFb.toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 64);
    if (upperFb) {
      candidateRowIds.add(`${WORKSPACE_ROW_PREFIX}${upperFb}`);
      candidateRowIds.add(upperFb);
      candidateRowIds.add(`cricket_suite_${upperFb}`);
    }
  }
  // Also check legacy uppercase/direct versions of the primary key
  const upperPrimary = normalized.toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 64);
  if (upperPrimary) {
    candidateRowIds.add(`${WORKSPACE_ROW_PREFIX}${upperPrimary}`);
    candidateRowIds.add(upperPrimary);
    candidateRowIds.add(`cricket_suite_${upperPrimary}`);
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await withTimeout(
      supabase
        .from(SUPABASE_SCOREBOARD_TABLE)
        .select('match_id, sport, data, updated_at')
        .in('match_id', Array.from(candidateRowIds)),
      7000,
      'Cloud database fetch timed out.'
    );

    if (error) {
      return {
        ok: false,
        exists: false,
        userKey: normalized,
        revision: 0,
        updatedAt: 0,
        state: null,
        error: error.message || 'Could not fetch tournaments from cloud database.',
      };
    }

    const rows = Array.isArray(data)
      ? (data as Array<{
          match_id: string;
          sport?: string | null;
          data?: unknown;
          updated_at?: string | null;
        }>)
      : [];

    const hasWorkspaceContent = (ws: Partial<CricketSuiteState>): boolean =>
      Boolean(
        (Array.isArray(ws.tournaments) && ws.tournaments.length > 0) ||
          (Array.isArray(ws.teams) && ws.teams.length > 0) ||
          (Array.isArray(ws.matches) && ws.matches.length > 0) ||
          (Array.isArray(ws.groups) && ws.groups.length > 0)
      );

    // Compare ALL candidate rows (canonical `ws:<key>` + fallback/legacy keys) and pick
    // the highest-revision populated row so an empty/older shell row NEVER shadows real data.
    let bestCandidate: {
      isCanonical: boolean;
      hasData: boolean;
      state: Partial<CricketSuiteState>;
      revision: number;
      updatedAt: number;
      deviceId?: string;
    } | null = null;

    for (const row of rows) {
      const parsed = extractWorkspaceFromRowData(row.data, row.updated_at);
      if (!parsed) continue;
      const isCanonical = String(row.match_id) === canonicalRowId;
      const hasData = hasWorkspaceContent(parsed.state);

      if (!bestCandidate) {
        bestCandidate = { ...parsed, isCanonical, hasData };
        continue;
      }

      if (hasData !== bestCandidate.hasData) {
        if (hasData) {
          bestCandidate = { ...parsed, isCanonical, hasData };
        }
        continue;
      }

      if (
        parsed.revision > bestCandidate.revision ||
        (parsed.revision === bestCandidate.revision &&
          (parsed.updatedAt > bestCandidate.updatedAt ||
            (parsed.updatedAt === bestCandidate.updatedAt && isCanonical && !bestCandidate.isCanonical)))
      ) {
        bestCandidate = { ...parsed, isCanonical, hasData };
      }
    }

    if (bestCandidate) {
      return {
        ok: true,
        exists: true,
        userKey: normalized,
        revision: bestCandidate.revision,
        updatedAt: bestCandidate.updatedAt,
        deviceId: bestCandidate.deviceId,
        state: bestCandidate.state,
        fromLegacyKey: !bestCandidate.isCanonical,
      };
    }

    return {
      ok: true,
      exists: false,
      userKey: normalized,
      revision: 0,
      updatedAt: 0,
      state: null,
      fromLegacyKey: false,
    };
  } catch (err) {
    return {
      ok: false,
      exists: false,
      userKey: normalized,
      revision: 0,
      updatedAt: 0,
      state: null,
      error: err instanceof Error ? err.message : 'Cloud database network error.',
    };
  }
}

/**
 * Persists the user's tournaments & workspace directly to Supabase (`ws:<normalized_lowercase_uid>`)
 * AND immediately broadcasts the update on the Supabase Realtime channel so all logged-in devices
 * (PC & Mobile) update in real time without manual refresh or cache clearing.
 */
export async function saveCloudWorkspaceToSupabase(params: {
  userKey: string;
  state: CricketSuiteState;
  deviceId: string;
  actionId: string;
  explicitDeletion?: boolean;
  broadcastOnly?: boolean;
}): Promise<SupabaseWorkspaceSaveResult> {
  const normalized = normalizeCloudUserKey(params.userKey);
  const revision = Math.max(1, Number(params.state.revision) || 1);
  const updatedAt = Number(params.state.updatedAt) || Date.now();

  if (!normalized) {
    return {
      ok: false,
      userKey: '',
      revision,
      updatedAt,
      viaTable: false,
      viaBroadcast: false,
      error: 'Missing user identifier.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      userKey: normalized,
      revision,
      updatedAt,
      viaTable: false,
      viaBroadcast: false,
      offline: true,
      error: 'Device is offline.',
    };
  }

  const rowId = getWorkspaceCloudRowId(normalized);
  const payload: SupabaseWorkspacePayload = {
    version: 2,
    userKey: normalized,
    revision,
    updatedAt,
    deviceId: params.deviceId,
    actionId: params.actionId,
    explicitDeletion: Boolean(params.explicitDeletion),
    workspace: {
      ...params.state,
      revision,
      updatedAt,
      lastModifiedByDevice: params.deviceId,
    },
  };

  let viaBroadcast = false;
  let viaTable = false;
  let errorMessage: string | undefined;

  // 1. Fire instant real-time Broadcast so other devices (PC <-> Mobile) see changes in <50ms
  const entry = getOrCreateWorkspaceChannel(normalized);
  rememberSeenAction(entry, params.actionId);

  const broadcastPromise = (async () => {
    try {
      if (!entry.subscribed) {
        entry.connect();
        await withTimeout(entry.readyPromise, 1200, 'Broadcast channel connect timeout').catch(
          () => false
        );
      }
      if (entry.channel && entry.subscribed) {
        const res = await entry.channel.send({
          type: 'broadcast',
          event: 'workspace_update',
          payload,
        });
        if (res === 'ok') {
          viaBroadcast = true;
        }
      }
    } catch {
      // Non-fatal: durable table upsert + postgres_changes + SSE still deliver the update
    }
  })();

  if (params.broadcastOnly) {
    await broadcastPromise;
    return {
      ok: viaBroadcast,
      userKey: normalized,
      revision,
      updatedAt,
      viaTable: false,
      viaBroadcast,
    };
  }

  // 2. Durable direct cloud database upsert in Supabase `live_scoreboards`
  const tablePromise = (async () => {
    try {
      const supabase = getSupabaseClient();
      const { error } = await withTimeout(
        supabase.from(SUPABASE_SCOREBOARD_TABLE).upsert(
          {
            match_id: rowId,
            sport: WORKSPACE_SPORT_TAG,
            data: payload,
            updated_at: new Date(updatedAt).toISOString(),
          },
          { onConflict: 'match_id' }
        ),
        7000,
        'Cloud database save timed out.'
      );
      if (!error) {
        viaTable = true;
      } else {
        errorMessage = error.message || 'Cloud database save failed.';
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : 'Cloud database save failed.';
    }
  })();

  await Promise.all([broadcastPromise, tablePromise]);

  return {
    ok: viaTable,
    userKey: normalized,
    revision,
    updatedAt,
    viaTable,
    viaBroadcast,
    error: viaTable ? undefined : errorMessage,
  };
}

/**
 * Real-time cross-device subscription (PC <-> Mobile) using BOTH Supabase Broadcast (<50ms)
 * and Postgres Changes on `live_scoreboards` filtered strictly to `ws:<normalized_lowercase_uid>`.
 */
export function subscribeCloudWorkspaceRealtime(params: {
  userKey: string;
  deviceId: string;
  onUpdate: (payload: SupabaseWorkspacePayload) => void;
}): () => void {
  const normalized = normalizeCloudUserKey(params.userKey);
  if (!normalized) return () => {};

  const entry = getOrCreateWorkspaceChannel(normalized);
  const listener = {
    deviceId: params.deviceId,
    onUpdate: params.onUpdate,
  };
  entry.listeners.add(listener);
  if (!entry.subscribed && !entry.connecting) {
    entry.connect();
  }

  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size === 0) {
      entry.destroy();
    }
  };
}
