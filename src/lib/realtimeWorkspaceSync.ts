import type { CricketSuiteState } from '../types/cricketSuite';
import type { FirestoreConnectionStatus } from './firestoreLiveSync';
import { normalizeCloudUserKey } from './supabaseWorkspaceSync';

export interface ServerWorkspaceFetchResult {
  ok: boolean;
  exists?: boolean;
  roomId?: string;
  revision?: number;
  updatedAt?: number;
  deviceId?: string;
  state: CricketSuiteState | null;
  offline?: boolean;
  error?: string;
}

export interface ServerWorkspacePushResult {
  ok: boolean;
  roomId?: string;
  revision?: number;
  updatedAt?: number;
  deduplicated?: boolean;
  stale?: boolean;
  preservedExisting?: boolean;
  existingState?: CricketSuiteState | null;
  subscribers?: number;
  latencyMs?: number;
  offline?: boolean;
  status?: number;
  error?: string;
}

export interface ServerWorkspaceEvent {
  roomId: string;
  revision: number;
  updatedAt: number;
  deviceId: string;
  actionId?: string;
  explicitDeletion?: boolean;
  workspace: CricketSuiteState;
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

const WORKSPACE_SYNC_COOLDOWN_MS = 15_000;
let serverWorkspaceEndpointSupported: boolean | null = null;
let serverWorkspaceCooldownUntil = 0;

function isServerWorkspaceInCooldown(): boolean {
  return serverWorkspaceEndpointSupported === false && Date.now() < serverWorkspaceCooldownUntil;
}

function markWorkspaceUnavailable(): void {
  serverWorkspaceEndpointSupported = false;
  serverWorkspaceCooldownUntil = Date.now() + WORKSPACE_SYNC_COOLDOWN_MS;
}

function markWorkspaceAvailable(): void {
  serverWorkspaceEndpointSupported = true;
  serverWorkspaceCooldownUntil = 0;
}

export function isServerWorkspaceSyncSupported(): boolean {
  return !isServerWorkspaceInCooldown();
}

function detectStaticHtmlOrMissingApi(res: Response): boolean {
  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return true;
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    return true;
  }
  return false;
}

/**
 * Fetches the latest shared cloud workspace (all tournaments, teams, matches, groups)
 * from the server sync store using the canonical normalized user key.
 */
export async function fetchServerWorkspace(
  roomId: string
): Promise<ServerWorkspaceFetchResult> {
  if (typeof window === 'undefined') {
    return { ok: false, state: null };
  }
  if (isServerWorkspaceInCooldown()) {
    return { ok: false, state: null, error: 'Server workspace endpoint temporarily cooling down.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, state: null, error: 'Device is offline.' };
  }

  const cleanRoomId = normalizeCloudUserKey(roomId);
  try {
    const res = await fetchWithTimeout(
      `/api/workspace-sync/${encodeURIComponent(cleanRoomId)}`,
      {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      },
      3500
    );

    if (detectStaticHtmlOrMissingApi(res)) {
      markWorkspaceUnavailable();
      return {
        ok: false,
        state: null,
        error: 'Server workspace endpoint unavailable on host.',
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        state: null,
        error: `Cloud fetch failed (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      exists?: boolean;
      roomId?: string;
      revision?: number;
      updatedAt?: number;
      deviceId?: string;
      workspace?: CricketSuiteState | null;
      error?: string;
    } | null;

    if (!data?.ok) {
      return {
        ok: false,
        state: null,
        error: data?.error || 'Invalid cloud workspace response.',
      };
    }

    markWorkspaceAvailable();
    return {
      ok: true,
      exists: Boolean(data.exists && data.workspace),
      roomId: data.roomId || cleanRoomId,
      revision: typeof data.revision === 'number' ? data.revision : 0,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : 0,
      deviceId: typeof data.deviceId === 'string' ? data.deviceId : undefined,
      state:
        data.workspace && typeof data.workspace === 'object'
          ? {
              ...data.workspace,
              uid: cleanRoomId,
            }
          : null,
    };
  } catch {
    return {
      ok: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
      state: null,
      error: 'Unable to reach cloud sync server.',
    };
  }
}

/**
 * Strips bulky undo stacks from non-active matches before uploading so workspace
 * sync payloads stay fast on mobile 4G networks while preserving 100% of teams,
 * players, matches, scorecards, and tournaments.
 */
function prepareWorkspacePayloadForUpload(
  state: CricketSuiteState,
  cleanRoomId: string
): CricketSuiteState {
  const activeMatchId = state.activeMatchId;
  return {
    ...state,
    version: 2,
    uid: cleanRoomId,
    matches: state.matches.map((m) => ({
      ...m,
      undoStack:
        m.id === activeMatchId && Array.isArray(m.undoStack)
          ? m.undoStack.slice(-10)
          : [],
    })),
  };
}

/**
 * Best-effort keepalive flush for pagehide/beforeunload/refresh so the last tapped ball,
 * match switch, or tournament update survives an immediate browser reload.
 */
export function beaconPushServerWorkspace(params: {
  roomId: string;
  state: CricketSuiteState;
  deviceId: string;
  actionId: string;
  allowDestructiveReset?: boolean;
  explicitDeletion?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  if (isServerWorkspaceInCooldown()) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const cleanRoomId = normalizeCloudUserKey(params.roomId);
  if (!cleanRoomId) return;

  const payload = prepareWorkspacePayloadForUpload(params.state, cleanRoomId);
  const bodyStr = JSON.stringify({
    workspace: payload,
    deviceId: params.deviceId,
    actionId: params.actionId,
    allowDestructiveReset: Boolean(params.allowDestructiveReset),
    explicitDeletion: Boolean(params.explicitDeletion),
  });
  const url = `/api/workspace-sync/${encodeURIComponent(cleanRoomId)}`;

  // Browsers cap `fetch(..., { keepalive: true })` at 64 KB; use keepalive when it fits,
  // otherwise fire a standard non-keepalive POST as best-effort.
  const canKeepalive = bodyStr.length <= 58_000;
  try {
    void fetch(url, {
      method: 'POST',
      credentials: 'include',
      keepalive: canKeepalive,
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

/**
 * Commits the full workspace (teams, matches, tournaments, settings) to the shared
 * cloud sync server and awaits durable persistence + real-time SSE fan-out.
 */
export async function pushServerWorkspace(params: {
  roomId: string;
  state: CricketSuiteState;
  deviceId: string;
  actionId: string;
  allowDestructiveReset?: boolean;
  explicitDeletion?: boolean;
}): Promise<ServerWorkspacePushResult> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Not running in browser.' };
  }
  if (isServerWorkspaceInCooldown()) {
    return { ok: false, error: 'Server workspace endpoint temporarily cooling down.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, error: 'Device is offline.' };
  }

  const cleanRoomId = normalizeCloudUserKey(params.roomId);
  const startedAt = performance.now();
  const payload = prepareWorkspacePayloadForUpload(params.state, cleanRoomId);

  try {
    const bodyStr = JSON.stringify({
      workspace: payload,
      deviceId: params.deviceId,
      actionId: params.actionId,
      allowDestructiveReset: Boolean(params.allowDestructiveReset),
      explicitDeletion: Boolean(params.explicitDeletion),
    });

    const res = await fetchWithTimeout(
      `/api/workspace-sync/${encodeURIComponent(cleanRoomId)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: bodyStr,
      },
      7000
    );

    if (detectStaticHtmlOrMissingApi(res)) {
      markWorkspaceUnavailable();
      return {
        ok: false,
        status: res.status,
        error: 'Server workspace endpoint unavailable on host.',
      };
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      roomId?: string;
      revision?: number;
      updatedAt?: number;
      deduplicated?: boolean;
      stale?: boolean;
      preservedExisting?: boolean;
      workspace?: CricketSuiteState | null;
      subscribers?: number;
      error?: string;
    } | null;

    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          data?.error ||
          (res.status === 403
            ? 'Session expired — log in again with your Access ID to save to cloud.'
            : `Cloud save failed (HTTP ${res.status}).`),
      };
    }
    markWorkspaceAvailable();

    return {
      ok: true,
      roomId: data.roomId || cleanRoomId,
      revision:
        typeof data.revision === 'number'
          ? data.revision
          : Math.max(1, Number(params.state.revision) || 1),
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      deduplicated: Boolean(data.deduplicated),
      stale: Boolean(data.stale),
      preservedExisting: Boolean(data.preservedExisting),
      existingState:
        (data.preservedExisting || data.stale) && data.workspace ? data.workspace : null,
      subscribers: typeof data.subscribers === 'number' ? data.subscribers : 0,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch {
    return {
      ok: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
      error: 'Network error while saving to cloud.',
    };
  }
}

/**
 * Self-healing SSE stream for full workspace sync across devices (Mobile <-> PC).
 * Immediately delivers newly created teams, matches, and tournaments without reload.
 */
export function subscribeServerWorkspaceStream(params: {
  roomId: string;
  onWorkspace: (event: ServerWorkspaceEvent) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
  onHeartbeat?: (serverTs: number) => void;
}): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const cleanRoomId = normalizeCloudUserKey(params.roomId);
  const url = `/api/workspace-sync/${encodeURIComponent(cleanRoomId)}/stream`;

  let closed = false;
  let es: EventSource | null = null;
  let retryTimer: number | null = null;
  let watchdogTimer: number | null = null;
  let retryDelayMs = 800;
  let hasConnectedOnce = false;

  const WATCHDOG_TIMEOUT_MS = 38_000;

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
    void fetchServerWorkspace(cleanRoomId).then((res) => {
      if (closed || !res.ok || !res.state) return;
      params.onWorkspace({
        roomId: res.roomId || cleanRoomId,
        revision: res.revision || res.state.revision || 1,
        updatedAt: res.updatedAt || res.state.updatedAt || Date.now(),
        deviceId: res.deviceId || res.state.lastModifiedByDevice || '',
        workspace: res.state,
      });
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
    retryDelayMs = Math.min(5000, Math.round(retryDelayMs * 1.5));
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
      pullLatestSafely();
      scheduleReconnect();
    }, WATCHDOG_TIMEOUT_MS);
  };

  const handlePayload = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as Partial<ServerWorkspaceEvent>;
      if (parsed && parsed.workspace && typeof parsed.workspace === 'object') {
        params.onWorkspace({
          roomId: parsed.roomId || cleanRoomId,
          revision: Math.max(1, Number(parsed.revision) || 1),
          updatedAt: Number(parsed.updatedAt) || Date.now(),
          deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : '',
          actionId: typeof parsed.actionId === 'string' ? parsed.actionId : undefined,
          explicitDeletion: Boolean(parsed.explicitDeletion),
          workspace: {
            ...parsed.workspace,
            uid: cleanRoomId,
          },
        });
      }
    } catch {
      // ignore malformed event
    }
  };

  const connect = () => {
    if (closed) return;
    if (isServerWorkspaceInCooldown()) {
      clearRetry();
      const waitMs = Math.max(1500, serverWorkspaceCooldownUntil - Date.now());
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        connect();
      }, waitMs);
      return;
    }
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
      markWorkspaceAvailable();
      retryDelayMs = 800;
      armWatchdog();
      params.onStatusChange?.('connected');
      params.onHeartbeat?.(Date.now());
      if (hasConnectedOnce) {
        pullLatestSafely();
      }
      hasConnectedOnce = true;
    });

    source.addEventListener('ping', (evt) => {
      if (closed) return;
      markWorkspaceAvailable();
      retryDelayMs = 800;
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

    source.addEventListener('workspace_snapshot', (evt) => {
      if (closed) return;
      markWorkspaceAvailable();
      retryDelayMs = 800;
      armWatchdog();
      params.onStatusChange?.('connected');
      handlePayload((evt as MessageEvent).data);
    });

    source.addEventListener('workspace_update', (evt) => {
      if (closed) return;
      markWorkspaceAvailable();
      retryDelayMs = 800;
      armWatchdog();
      params.onStatusChange?.('connected');
      handlePayload((evt as MessageEvent).data);
    });

    source.onopen = () => {
      if (closed) return;
      markWorkspaceAvailable();
      retryDelayMs = 800;
      armWatchdog();
      params.onStatusChange?.('connected');
    };

    source.onerror = () => {
      if (isServerWorkspaceInCooldown()) {
        clearWatchdog();
        try {
          es?.close();
        } catch {
          // ignore
        }
        es = null;
        clearRetry();
        const waitMs = Math.max(2000, serverWorkspaceCooldownUntil - Date.now());
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          connect();
        }, waitMs);
        return;
      }
      void fetchServerWorkspace(cleanRoomId).then((res) => {
        if (closed) return;
        if (res.ok && res.state) {
          params.onWorkspace({
            roomId: res.roomId || cleanRoomId,
            revision: res.revision || res.state.revision || 1,
            updatedAt: res.updatedAt || res.state.updatedAt || Date.now(),
            deviceId: res.deviceId || res.state.lastModifiedByDevice || '',
            workspace: res.state,
          });
        }
        scheduleReconnect();
      });
    };
  };

  const onOnline = () => {
    if (closed) return;
    serverWorkspaceCooldownUntil = 0;
    retryDelayMs = 800;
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

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  connect();

  return () => {
    closed = true;
    clearRetry();
    clearWatchdog();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
  };
}
