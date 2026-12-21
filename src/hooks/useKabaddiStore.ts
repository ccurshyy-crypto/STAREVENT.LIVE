import { useCallback, useEffect, useRef, useState } from 'react';
import {
  pushKabaddiBoardToRtdb,
  sanitizeRtdbKey,
  subscribeKabaddiBoardFromRtdb,
} from '../lib/rtdbDatabase';
import type { FirestoreConnectionStatus } from '../lib/firestoreLiveSync';
import {
  fetchLatestRealtimeRoomPayload,
  pushRealtimeRoomPayload,
  subscribeRealtimeRoomStream,
} from '../lib/realtimeLiveSync';
import { createInitialKabaddiState, KabaddiScoreboardState } from '../types/kabaddi';

const STORAGE_PREFIX = 'starevent_kabaddi_v1:';
const CHANNEL_PREFIX = 'starevent_kabaddi_channel_v1:';

const DEVICE_ID = (() => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback
  }
  return `kbd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
})();

export function sanitizeKabaddiUid(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 48);
  return cleaned || 'STAR-KABADDI';
}

function getKabaddiRoomRowId(uid: string): string {
  return sanitizeRtdbKey(`KABADDI_${sanitizeKabaddiUid(uid)}`, 64);
}

function loadLocalKabaddiState(uid: string): KabaddiScoreboardState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<KabaddiScoreboardState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.teamA || !parsed.teamB) {
      return null;
    }
    const base = createInitialKabaddiState(uid);
    return {
      ...base,
      ...parsed,
      uid,
      teamA: { ...base.teamA, ...parsed.teamA },
      teamB: { ...base.teamB, ...parsed.teamB },
      matchClock: { ...base.matchClock, ...parsed.matchClock },
      raidClock: { ...base.raidClock, ...parsed.raidClock },
    };
  } catch {
    return null;
  }
}

function saveLocalKabaddiState(uid: string, state: KabaddiScoreboardState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

function normalizeRemoteKabaddi(
  raw: unknown,
  uid: string
): KabaddiScoreboardState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<KabaddiScoreboardState>;
  if (!candidate.teamA || !candidate.teamB) return null;
  const base = createInitialKabaddiState(uid);
  return {
    ...base,
    ...candidate,
    uid,
    teamA: { ...base.teamA, ...candidate.teamA },
    teamB: { ...base.teamB, ...candidate.teamB },
    matchClock: { ...base.matchClock, ...candidate.matchClock },
    raidClock: { ...base.raidClock, ...candidate.raidClock },
  };
}

interface KabaddiRealtimeEnvelope extends Record<string, unknown> {
  roomId: string;
  revision: number;
  actionId: string;
  deviceId: string;
  updatedAt: number;
  boardState: KabaddiScoreboardState;
}

/**
 * Real-time synchronized Kabaddi Scoreboard Store.
 * Syncs instantaneously across:
 * 1. Express Real-Time SSE Hub (`/api/live-sync/KABADDI_<UID>`) — works from mobile with zero Google Auth!
 * 2. Firebase Firestore (`/liveKabaddi/KABADDI_<UID>`) — persistent cloud sync when signed in!
 * 3. Same-device tabs (BroadcastChannel + localStorage).
 */
export function useKabaddiStore(rawUid: string, readOnly = false) {
  const uid = sanitizeKabaddiUid(rawUid);
  const rowId = getKabaddiRoomRowId(uid);

  const [state, setState] = useState<KabaddiScoreboardState>(
    () => loadLocalKabaddiState(uid) ?? createInitialKabaddiState(uid)
  );
  const [history, setHistory] = useState<KabaddiScoreboardState[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<FirestoreConnectionStatus>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(
    () => loadLocalKabaddiState(uid)?.updatedAt ?? null
  );
  const [lastSyncSource, setLastSyncSource] = useState<'sse' | 'firestore' | 'both' | 'local' | 'none'>('local');

  const stateRef = useRef<KabaddiScoreboardState>(state);
  stateRef.current = state;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const pushTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const queuedPushRef = useRef<KabaddiScoreboardState | null>(null);
  const inFlightPushRef = useRef(false);
  const lastAppliedActionIdRef = useRef<string>('');

  const pushToCloud = useCallback(
    async (explicitNext?: KabaddiScoreboardState) => {
      if (readOnly) return;
      if (explicitNext) {
        queuedPushRef.current = explicitNext;
      }
      if (inFlightPushRef.current) return;
      const next = queuedPushRef.current;
      if (!next) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionStatus('offline');
        return;
      }

      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      queuedPushRef.current = null;
      inFlightPushRef.current = true;
      setSyncing(true);
      setConnectionStatus('syncing');

      const actionId = `kbd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      let sseOk = false;
      let fsOk = false;
      try {
        const [sseRes, fsRes] = await Promise.all([
          pushRealtimeRoomPayload({
            roomId: rowId,
            snapshot: {
              roomId: rowId,
              revision: next.revision || 1,
              actionId,
              deviceId: DEVICE_ID,
              updatedAt: next.updatedAt || Date.now(),
              boardState: next,
            },
          }),
          pushKabaddiBoardToRtdb(rowId, next, DEVICE_ID).catch(() => false),
        ]);

        sseOk = Boolean(sseRes.ok);
        fsOk = Boolean(fsRes);

        if (sseOk || fsOk) {
          lastAppliedActionIdRef.current = actionId;
          setLastUpdatedAt(sseRes.updatedAt || next.updatedAt || Date.now());
          setLastSyncSource(sseOk && fsOk ? 'both' : sseOk ? 'sse' : 'firestore');
          if (!queuedPushRef.current) {
            setConnectionStatus('connected');
          }
        } else if (sseRes.offline) {
          if (!queuedPushRef.current) queuedPushRef.current = next;
          setConnectionStatus('offline');
        } else {
          if (!queuedPushRef.current) queuedPushRef.current = next;
          setConnectionStatus('reconnecting');
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            if (queuedPushRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
              void pushToCloud();
            }
          }, 1500);
        }
      } finally {
        inFlightPushRef.current = false;
        setSyncing(Boolean(queuedPushRef.current));
        if (
          (sseOk || fsOk) &&
          queuedPushRef.current &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          void pushToCloud();
        }
      }
    },
    [readOnly, rowId]
  );

  // Subscribe to Express SSE Hub + Firebase Firestore + BroadcastChannel + storage events
  useEffect(() => {
    let active = true;
    let sseConnected = false;
    let fsConnected = false;

    const localInitial = loadLocalKabaddiState(uid) ?? createInitialKabaddiState(uid);
    setState(localInitial);
    if (localInitial.updatedAt) {
      setLastUpdatedAt(localInitial.updatedAt);
    }

    const applyIncoming = (
      rawBoard: unknown,
      source: 'sse' | 'firestore' | 'local',
      actionId?: string
    ) => {
      if (!active) return;
      if (actionId && actionId === lastAppliedActionIdRef.current) return;
      const incoming = normalizeRemoteKabaddi(rawBoard, uid);
      if (!incoming) return;
      if (incoming.lastModifiedByDevice === DEVICE_ID && !readOnly) return;

      const curr = stateRef.current;
      const accept =
        readOnly ||
        incoming.revision > curr.revision ||
        incoming.updatedAt > curr.updatedAt ||
        (incoming.lastModifiedByDevice &&
          incoming.lastModifiedByDevice !== curr.lastModifiedByDevice &&
          incoming.updatedAt >= curr.updatedAt);

      if (accept) {
        if (actionId) lastAppliedActionIdRef.current = actionId;
        setState(incoming);
        saveLocalKabaddiState(uid, incoming);
        setLastUpdatedAt(incoming.updatedAt || Date.now());
        setLastSyncSource(source);
      }
    };

    // 1. PRIMARY: Express Real-Time SSE Stream (works in vMix/OBS & mobile with zero auth!)
    const unsubscribeSse = subscribeRealtimeRoomStream<KabaddiRealtimeEnvelope>({
      roomId: rowId,
      onStatusChange: (status) => {
        if (!active) return;
        sseConnected = status === 'connected';
        if (status === 'connected' || !fsConnected) {
          setConnectionStatus(status);
        }
      },
      onSnapshot: (envelope) => {
        if (!active) return;
        sseConnected = true;
        setConnectionStatus('connected');
        applyIncoming(envelope?.boardState, 'sse', envelope?.actionId);
      },
    });

    // Immediate cold-start fetch from SSE hub
    void fetchLatestRealtimeRoomPayload<KabaddiRealtimeEnvelope>(rowId).then((envelope) => {
      if (!active || !envelope?.boardState) return;
      applyIncoming(envelope.boardState, 'sse', envelope.actionId);
    });

    // 2. PRIMARY CLOUD: Firebase Realtime Database live onValue listener
    const unsubscribeRtdb = subscribeKabaddiBoardFromRtdb(
      rowId,
      (rawBoard) => {
        if (!active) return;
        fsConnected = true;
        setConnectionStatus('connected');
        applyIncoming(rawBoard, 'firestore');
      },
      (status) => {
        if (!active) return;
        fsConnected = status === 'connected';
        if (status === 'connected' || !sseConnected) {
          setConnectionStatus(status === 'permission-error' ? 'reconnecting' : status);
        }
      }
    );

    // 3. BroadcastChannel for instant 0ms same-browser sync
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(`${CHANNEL_PREFIX}${uid}`);
      channelRef.current = bc;
      bc.onmessage = (ev: MessageEvent<KabaddiScoreboardState>) => {
        applyIncoming(ev.data, 'local');
      };
    }

    // 4. localStorage event fallback
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== `${STORAGE_PREFIX}${uid}` || !ev.newValue) return;
      try {
        applyIncoming(JSON.parse(ev.newValue), 'local');
      } catch {
        // Ignore malformed
      }
    };
    window.addEventListener('storage', onStorage);

    // 5. Fallback resync ONLY if neither SSE nor Firestore reports connected
    const fallbackTimer = window.setInterval(() => {
      if (!active || sseConnected || fsConnected) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void fetchLatestRealtimeRoomPayload<KabaddiRealtimeEnvelope>(rowId).then((envelope) => {
        if (!active || !envelope?.boardState) return;
        applyIncoming(envelope.boardState, 'sse', envelope.actionId);
      });
    }, 10_000);

    // Push initial controller state once on mount so already-open vMix overlays hydrate immediately
    if (!readOnly) {
      void pushToCloud(localInitial);
    }

    return () => {
      active = false;
      window.clearInterval(fallbackTimer);
      unsubscribeSse();
      unsubscribeRtdb();
      window.removeEventListener('storage', onStorage);
      if (bc) bc.close();
      channelRef.current = null;
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
    };
  }, [uid, rowId, readOnly, pushToCloud]);

  const updateState = useCallback(
    (
      updater: (prev: KabaddiScoreboardState) => KabaddiScoreboardState,
      recordUndo = true
    ) => {
      if (readOnly) return;
      setState((prev) => {
        if (recordUndo) {
          setHistory((h) => [prev, ...h].slice(0, 25));
        }
        const rawNext = updater(prev);
        const next: KabaddiScoreboardState = {
          ...rawNext,
          uid,
          revision: (prev.revision || 0) + 1,
          updatedAt: Date.now(),
          lastModifiedByDevice: DEVICE_ID,
        };
        saveLocalKabaddiState(uid, next);
        try {
          channelRef.current?.postMessage(next);
        } catch {
          // Ignore closed channel
        }
        if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
        // Zero-lag optimistic push (40ms coalesce for rapid taps, never stuck)
        pushTimerRef.current = window.setTimeout(() => {
          void pushToCloud(next);
        }, 40);
        return next;
      });
    },
    [pushToCloud, readOnly, uid]
  );

  const undo = useCallback(() => {
    if (readOnly) return;
    setHistory((prevHist) => {
      if (prevHist.length === 0) return prevHist;
      const [lastState, ...rest] = prevHist;
      const restored: KabaddiScoreboardState = {
        ...lastState,
        revision: (stateRef.current.revision || 0) + 1,
        updatedAt: Date.now(),
        lastModifiedByDevice: DEVICE_ID,
      };
      setState(restored);
      saveLocalKabaddiState(uid, restored);
      try {
        channelRef.current?.postMessage(restored);
      } catch {
        // Ignore
      }
      void pushToCloud(restored);
      return rest;
    });
  }, [pushToCloud, readOnly, uid]);

  const syncNow = useCallback(() => {
    if (readOnly) return;
    void pushToCloud(stateRef.current);
  }, [pushToCloud, readOnly]);

  return {
    uid,
    roomId: rowId,
    state,
    syncing,
    connectionStatus,
    lastUpdatedAt,
    lastSyncSource,
    canUndo: history.length > 0,
    updateState,
    undo,
    syncNow,
  };
}
