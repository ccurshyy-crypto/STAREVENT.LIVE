import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AuctionRoomState,
  AuctionTournamentMeta,
} from '../types/auctionSystem';
import {
  createDefaultRoomState,
  sanitizeAuctionId,
} from './auctionPointsEngine';

const DEVICE_ID_KEY = 'starevent_auction_v3_device_id';
const ROOM_INDEX_KEY_PREFIX = 'starevent_auction_v3_index_';
const ROOM_DATA_KEY_PREFIX = 'starevent_auction_v3_room_';

function getDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const saved = window.sessionStorage.getItem(DEVICE_ID_KEY);
    if (saved) return saved;
    const id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    window.sessionStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `dev_${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function getLiveSyncRoomKey(auctionId: string): string {
  return `AUCTION_V3_${sanitizeAuctionId(auctionId).replace(/[^A-Z0-9_-]/g, '_')}`.slice(0, 64);
}

function readLocalRoom(auctionId: string): AuctionRoomState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${ROOM_DATA_KEY_PREFIX}${sanitizeAuctionId(auctionId)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuctionRoomState;
    if (parsed && parsed.version === 3 && parsed.tournament) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeLocalRoom(state: AuctionRoomState): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanId = sanitizeAuctionId(state.auctionId);
    // Keep localStorage lean by trimming undo stack to last 20 snapshots
    const lean: AuctionRoomState = {
      ...state,
      undoStack: (state.undoStack || []).slice(0, 20),
    };
    window.localStorage.setItem(`${ROOM_DATA_KEY_PREFIX}${cleanId}`, JSON.stringify(lean));
  } catch {
    // ignore quota errors
  }
}

export interface LocalTournamentIndexItem {
  auctionId: string;
  name: string;
  season: string;
  status: string;
  auctionDate: string;
  updatedAt: number;
  ownerUserId: string;
}

export function readTournamentIndex(ownerUserId: string): LocalTournamentIndexItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const key = `${ROOM_INDEX_KEY_PREFIX}${sanitizeAuctionId(ownerUserId || 'GLOBAL')}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalTournamentIndexItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function upsertTournamentIndex(ownerUserId: string, item: LocalTournamentIndexItem): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${ROOM_INDEX_KEY_PREFIX}${sanitizeAuctionId(ownerUserId || 'GLOBAL')}`;
    const current = readTournamentIndex(ownerUserId);
    const cleanId = sanitizeAuctionId(item.auctionId);
    const next = [
      { ...item, auctionId: cleanId },
      ...current.filter((x) => sanitizeAuctionId(x.auctionId) !== cleanId),
    ].sort((a, b) => b.updatedAt - a.updatedAt);
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function removeFromTournamentIndex(ownerUserId: string, auctionId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${ROOM_INDEX_KEY_PREFIX}${sanitizeAuctionId(ownerUserId || 'GLOBAL')}`;
    const cleanId = sanitizeAuctionId(auctionId);
    const next = readTournamentIndex(ownerUserId).filter(
      (x) => sanitizeAuctionId(x.auctionId) !== cleanId
    );
    window.localStorage.setItem(key, JSON.stringify(next));
    window.localStorage.removeItem(`${ROOM_DATA_KEY_PREFIX}${cleanId}`);
  } catch {
    // ignore
  }
}

function broadcastToSseHub(state: AuctionRoomState): void {
  const roomKey = getLiveSyncRoomKey(state.auctionId);
  // Strip undo stack from wire broadcast to keep SSE super fast (<100ms)
  const wireState: AuctionRoomState = {
    ...state,
    undoStack: [],
  };
  void fetch(`/api/live-sync/${encodeURIComponent(roomKey)}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      snapshot: {
        matchId: sanitizeAuctionId(state.auctionId),
        revision: state.revision,
        seq: state.revision,
        updatedAt: state.updatedAt,
        deviceId: state.lastModifiedByDevice || '',
        payload: wireState,
      },
    }),
  }).catch(() => {
    // Ignore transient network failures
  });
}

async function persistRoomToServer(
  state: AuctionRoomState,
  ownerUserId: string
): Promise<{ ok: boolean; expired?: boolean; error?: string }> {
  const cleanId = sanitizeAuctionId(state.auctionId);
  try {
    const res = await fetch(`/api/auction-system/rooms/${encodeURIComponent(cleanId)}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        ownerUserId,
        state: {
          ...state,
          undoStack: (state.undoStack || []).slice(0, 15),
        },
      }),
    });
    if (res.status === 403) {
      const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
      if (data.code === 'RENTAL_EXPIRED') {
        return { ok: false, expired: true, error: data.error };
      }
    }
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export interface RentalBannerInfo {
  id: string;
  auctionId: string;
  packageName: string;
  startDate: string;
  expiryDate: string;
  active: boolean;
  expired: boolean;
}

export interface UseAuctionSystemRoomOptions {
  auctionId: string;
  ownerUserId?: string;
  mode: 'controller' | 'viewer';
  initialMeta?: Partial<AuctionTournamentMeta>;
}

export function useAuctionSystemRoom({
  auctionId,
  ownerUserId = '',
  mode,
  initialMeta,
}: UseAuctionSystemRoomOptions) {
  const cleanAuctionId = sanitizeAuctionId(auctionId);
  const deviceIdRef = useRef<string>(getDeviceId());
  const channelRef = useRef<BroadcastChannel | null>(null);
  const persistTimerRef = useRef<number | null>(null);
  const lastRevisionRef = useRef<number>(0);

  const [state, setState] = useState<AuctionRoomState>(() => {
    const local = readLocalRoom(cleanAuctionId);
    if (local) {
      lastRevisionRef.current = local.revision || 0;
      return local;
    }
    return createDefaultRoomState(cleanAuctionId, ownerUserId, initialMeta);
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [connected, setConnected] = useState<boolean>(false);
  const [rentalInfo, setRentalInfo] = useState<RentalBannerInfo | null>(null);
  const [rentalBlockedError, setRentalBlockedError] = useState<string | null>(null);

  // Switch active state cleanly when auctionId changes
  useEffect(() => {
    const local = readLocalRoom(cleanAuctionId);
    if (local) {
      lastRevisionRef.current = local.revision || 0;
      setState(local);
    } else {
      const fresh = createDefaultRoomState(cleanAuctionId, ownerUserId, initialMeta);
      lastRevisionRef.current = fresh.revision;
      setState(fresh);
    }
    setRentalBlockedError(null);
    setLoading(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanAuctionId]);

  const applyIncoming = useCallback(
    (incoming: AuctionRoomState | null | undefined, allowSameRevision = false) => {
      if (!incoming || incoming.version !== 3 || !incoming.tournament) return;
      if (sanitizeAuctionId(incoming.auctionId) !== cleanAuctionId) return;
      if (incoming.lastModifiedByDevice && incoming.lastModifiedByDevice === deviceIdRef.current && mode === 'controller') {
        return;
      }
      const nextRev = Number(incoming.revision) || 0;
      if (!allowSameRevision && nextRev < lastRevisionRef.current) return;
      if (!allowSameRevision && nextRev === lastRevisionRef.current && incoming.updatedAt <= (state.updatedAt || 0)) {
        return;
      }
      lastRevisionRef.current = Math.max(lastRevisionRef.current, nextRev);
      setState((prev) => ({
        ...incoming,
        undoStack: mode === 'controller' ? (incoming.undoStack?.length ? incoming.undoStack : prev.undoStack) : [],
      }));
      writeLocalRoom(incoming);
    },
    [cleanAuctionId, mode, state.updatedAt]
  );

  // Load latest persisted state from server on mount/switch + listen for SSE & BroadcastChannel
  useEffect(() => {
    let active = true;
    const roomKey = getLiveSyncRoomKey(cleanAuctionId);

    // 1. Fetch persisted snapshot & rental status from server
    const loadInitial = async () => {
      try {
        const res = await fetch(`/api/auction-system/rooms/${encodeURIComponent(cleanAuctionId)}`, {
          cache: 'no-store',
        });
        if (res.ok && active) {
          const data = (await res.json()) as {
            ok?: boolean;
            room?: { state?: AuctionRoomState };
            rental?: RentalBannerInfo | null;
          };
          if (data.rental) {
            setRentalInfo(data.rental);
            if (data.rental.expired && mode === 'controller') {
              setRentalBlockedError(
                `Rental expired on ${data.rental.expiryDate}. All auction data is safely preserved. Contact Star Event Live admin to reactivate.`
              );
            }
          } else {
            setRentalInfo(null);
          }
          if (data.room?.state && data.room.state.version === 3) {
            const incoming = data.room.state;
            lastRevisionRef.current = Math.max(lastRevisionRef.current, incoming.revision || 0);
            setState(incoming);
            writeLocalRoom(incoming);
          }
        }
      } catch {
        // Offline / local fallback already loaded
      }

      // 2. Also check SSE hub /latest for freshest real-time packet (zero-delay on OBS/vMix load)
      try {
        const latestRes = await fetch(`/api/live-sync/${encodeURIComponent(roomKey)}/latest`, {
          cache: 'no-store',
        });
        if (latestRes.ok && active) {
          const latestData = (await latestRes.json()) as {
            snapshot?: { payload?: AuctionRoomState; revision?: number };
          };
          const snapState = latestData?.snapshot?.payload;
          if (snapState && snapState.version === 3 && (snapState.revision || 0) >= lastRevisionRef.current) {
            lastRevisionRef.current = snapState.revision || lastRevisionRef.current;
            setState((prev) => ({
              ...snapState,
              undoStack: mode === 'controller' ? prev.undoStack : [],
            }));
          }
        }
      } catch {
        // Ignore
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadInitial();

    // 3. Same-browser instant BroadcastChannel sync (<5ms)
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(`starevent_auction_v3_${cleanAuctionId}`);
      channelRef.current = bc;
      bc.onmessage = (event) => {
        const msg = event.data as AuctionRoomState | undefined;
        if (msg && msg.version === 3) {
          applyIncoming(msg);
        }
      };
    }

    // 4. Real-time Server-Sent Events (SSE) stream for cross-device / OBS / vMix / TV Wall
    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/live-sync/${encodeURIComponent(roomKey)}/stream`);
      es.addEventListener('connected', () => {
        if (active) setConnected(true);
      });
      es.addEventListener('snapshot', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { payload?: AuctionRoomState };
          if (parsed?.payload && active) {
            applyIncoming(parsed.payload);
          }
        } catch {
          // ignore malformed packet
        }
      });
      es.addEventListener('ping', () => {
        if (active) setConnected(true);
      });
      es.onerror = () => {
        if (active) setConnected(false);
      };
    } catch {
      if (active) setConnected(false);
    }

    return () => {
      active = false;
      if (es) es.close();
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanAuctionId, mode]);

  const updateRoom = useCallback(
    (updater: (prev: AuctionRoomState) => AuctionRoomState) => {
      setState((prev) => {
        const nextRaw = updater(prev);
        const now = Date.now();
        const nextRev = Math.max((prev.revision || 0) + 1, lastRevisionRef.current + 1);
        lastRevisionRef.current = nextRev;
        const next: AuctionRoomState = {
          ...nextRaw,
          version: 3,
          auctionId: cleanAuctionId,
          revision: nextRev,
          updatedAt: now,
          lastModifiedByDevice: deviceIdRef.current,
          tournament: {
            ...nextRaw.tournament,
            auctionId: cleanAuctionId,
            updatedAt: now,
          },
        };

        writeLocalRoom(next);
        if (ownerUserId || next.tournament.ownerUserId) {
          upsertTournamentIndex(ownerUserId || next.tournament.ownerUserId, {
            auctionId: cleanAuctionId,
            name: next.tournament.name,
            season: next.tournament.season,
            status: next.tournament.status,
            auctionDate: next.tournament.auctionDate,
            updatedAt: now,
            ownerUserId: ownerUserId || next.tournament.ownerUserId,
          });
        }

        // Instant same-browser BroadcastChannel push
        try {
          channelRef.current?.postMessage({ ...next, undoStack: [] });
        } catch {
          // ignore
        }

        // Instant cross-device SSE broadcast
        broadcastToSseHub(next);

        // Debounced durable server save
        if (persistTimerRef.current) window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = window.setTimeout(() => {
          void persistRoomToServer(next, ownerUserId || next.tournament.ownerUserId).then((res) => {
            if (res.expired && res.error) {
              setRentalBlockedError(res.error);
            }
          });
        }, 350);

        return next;
      });
    },
    [cleanAuctionId, ownerUserId]
  );

  const forceSyncNow = useCallback(async () => {
    broadcastToSseHub(state);
    const res = await persistRoomToServer(state, ownerUserId || state.tournament.ownerUserId);
    if (res.expired && res.error) {
      setRentalBlockedError(res.error);
    }
  }, [ownerUserId, state]);

  return {
    state,
    loading,
    connected,
    rentalInfo,
    rentalBlockedError,
    updateRoom,
    forceSyncNow,
  };
}
