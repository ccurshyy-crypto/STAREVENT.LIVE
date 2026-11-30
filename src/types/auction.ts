import { useCallback, useEffect, useRef, useState } from 'react';
import {
  pushFullAuctionBoardToFirestore,
  pushNewBidToFirestore,
  subscribeLiveAuctionFromFirestore,
} from '../lib/firestoreAuctionSync';
import { getSupabaseClient, SUPABASE_SCOREBOARD_TABLE } from '../lib/supabaseClient';

export type AuctionStyleId = 'three-plate' | 'two-plate' | 'compact';

export type AuctionPlayerStatus = '' | 'SOLD' | 'UNSOLD';

export type AuctionRedFlashMode = 'none' | 'pulse' | 'full-strike';

export type AuctionScreenView = 'auction' | 'profile' | 'squad' | 'top5';

export type AuctionTop5Mode = 'lower' | 'full';

export interface AuctionPlayer {
  id: string;
  serial?: string;
  name: string;
  basePts: number;
  currPts: number;
  role: string;
  age: string;
  loc: string;
  prev: string;
  photo: string;
  photoLocked?: boolean;
  photoFileName?: string;
  status: AuctionPlayerStatus;
  soldTo: string;
  soldToTeamId?: string;
}

export interface AuctionTeam {
  id: string;
  name: string;
  pursePts: number;
  color: string;
  logo?: string;
  pdfFileName?: string;
  pdfUpdatedAt?: number;
}

export interface AuctionBoardState {
  version: 2;
  uid: string;
  revision: number;
  updatedAt: number;
  lastModifiedByDevice?: string;
  boardVisible: boolean;
  allCleared: boolean;
  activeView: AuctionScreenView;
  teamBalanceVisible: boolean;
  tickerVisible: boolean;
  top5Mode: AuctionTop5Mode;
  selectedSquadTeamId: string;
  increments: [number, number, number, number];
  style: AuctionStyleId;
  players: AuctionPlayer[];
  teams: AuctionTeam[];
  activeIdx: number;
  soldTeamInput: string;
  brandText: string;
  photoZoom: number; // 80..155
  redFlashMode: AuctionRedFlashMode;
  hammerStrikeNonce: number;
  bidFlashNonce: number;
  bannerState: {
    status: AuctionPlayerStatus;
    team: string;
    playerName: string;
    pts: number;
  };
}

export const DEFAULT_AUCTION_TEAM_COLORS = [
  '#0284c7',
  '#ca8a04',
  '#dc2626',
  '#0d9488',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#16a34a',
  '#475569',
] as const;

export const DEFAULT_AUCTION_TEAM_LOGO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100">
      <rect width="120" height="100" rx="10" fill="#0f172a"/>
      <rect x="10" y="10" width="100" height="80" rx="8" fill="#1e293b" stroke="#f6d365" stroke-width="4"/>
      <polygon points="60,22 70,44 94,46 76,62 81,84 60,72 39,84 44,62 26,46 50,44" fill="#f6d365"/>
    </svg>`
  );

export const AUCTION_STYLE_THEMES: ReadonlyArray<{
  id: AuctionStyleId;
  code: string;
  name: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'three-plate',
    code: 'THEME: 3-PLATE',
    name: '3-Plate Trapezoid Bar',
    shortLabel: '3-PLATE',
    description:
      'Metallic 3-plate trapezoid bar (Base Points · Player Name · Current Points) with big player PNG cutout inside the rotating gold gavel ring.',
  },
  {
    id: 'two-plate',
    code: 'THEME: 2-PLATE',
    name: '2-Plate Metallic Card',
    shortLabel: '2-PLATE',
    description:
      'Bold two-plate angled chrome card (Current Points · Player Name) paired with the big player PNG cutout and gold gavel ring.',
  },
  {
    id: 'compact',
    code: 'THEME: COMPACT',
    name: 'Compact Single-Line Strip',
    shortLabel: 'COMPACT',
    description:
      'Clean full-width single-line auction ticker strip with gold-trimmed name, live current points, and bottom player bio strip.',
  },
];

// Built-in crisp cricket player silhouette PNG-style SVG data URI (never breaks offline or in vMix)
export const DEFAULT_AUCTION_PLAYER_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 270">
      <defs>
        <linearGradient id="jerseyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1d4ed8"/>
          <stop offset="55%" stop-color="#0f2366"/>
          <stop offset="100%" stop-color="#060c24"/>
        </linearGradient>
        <linearGradient id="goldTrim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="50%" stop-color="#eab308"/>
          <stop offset="100%" stop-color="#a16207"/>
        </linearGradient>
        <radialGradient id="skinGrad" cx="50%" cy="38%" r="55%">
          <stop offset="0%" stop-color="#f5cba7"/>
          <stop offset="100%" stop-color="#c98c63"/>
        </radialGradient>
      </defs>
      <g>
        <path d="M58 270 C62 206, 98 176, 134 170 L160 184 L186 170 C222 176, 258 206, 262 270 Z" fill="url(#jerseyGrad)" stroke="url(#goldTrim)" stroke-width="3.5"/>
        <path d="M132 170 L160 206 L188 170" fill="none" stroke="url(#goldTrim)" stroke-width="5" stroke-linejoin="round"/>
        <path d="M104 205 L126 270 M216 205 L194 270" stroke="rgba(255,215,0,0.35)" stroke-width="4"/>
        <circle cx="195" cy="218" r="11" fill="rgba(0,0,0,0.45)" stroke="#ffd700" stroke-width="2"/>
        <text x="195" y="222" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="9" fill="#ffd700">CR</text>
        <rect x="144" y="138" width="32" height="36" rx="12" fill="url(#skinGrad)"/>
        <ellipse cx="160" cy="100" rx="40" ry="48" fill="url(#skinGrad)"/>
        <ellipse cx="119" cy="104" rx="7" ry="12" fill="#d49b72"/>
        <ellipse cx="201" cy="104" rx="7" ry="12" fill="#d49b72"/>
        <path d="M118 92 C117 55, 136 42, 160 42 C185 42, 204 56, 202 92 C196 74, 184 66, 160 66 C136 66, 124 74, 118 92 Z" fill="#18181b"/>
        <path d="M126 62 C142 50, 178 50, 194 62" fill="none" stroke="#ffd700" stroke-width="2.5" opacity="0.5"/>
        <path d="M142 97 Q148 94 154 97 M166 97 Q172 94 178 97" stroke="#27272a" stroke-width="2.5" stroke-linecap="round" fill="none"/>
        <path d="M147 122 Q160 130 173 122" stroke="#7c4a2d" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      </g>
    </svg>`
  );

export function convertGoogleDriveImageUrl(rawUrl: string): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  const match =
    url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w1000`;
  }
  return url;
}

const DEVICE_ID = (() => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback
  }
  return `auc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
})();

export function sanitizeAuctionUid(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 48);
  return cleaned || 'STAR-AUCTION';
}

function getAuctionRoomId(uid: string): string {
  return `auction_${sanitizeAuctionUid(uid)}`;
}

function getAuctionStorageKey(uid: string): string {
  return `starevent_auction_board_v2:${sanitizeAuctionUid(uid).toUpperCase()}`;
}

function getAuctionChannelName(uid: string): string {
  return `starevent_auction_bc_v2:${sanitizeAuctionUid(uid).toUpperCase()}`;
}

const LEGACY_SAMPLE_NAMES = new Set(['SATVIK DESWAL', 'SURAJ KHADKE', 'PAPYA KHADKE']);

export function createInitialAuctionState(uid: string): AuctionBoardState {
  const initialPlayers: AuctionPlayer[] = [
    {
      id: 'auc_crushyy_1',
      serial: '1',
      name: 'CRUSHYY',
      basePts: 100,
      currPts: 100,
      role: 'ALL-ROUNDER',
      age: '24',
      loc: 'KARJAT',
      prev: 'ICON PLAYER',
      photo: DEFAULT_AUCTION_PLAYER_PHOTO,
      status: '',
      soldTo: '',
    },
  ];

  return {
    version: 2,
    uid: sanitizeAuctionUid(uid),
    revision: 1,
    updatedAt: Date.now(),
    boardVisible: true,
    allCleared: false,
    activeView: 'auction',
    teamBalanceVisible: true,
    tickerVisible: true,
    top5Mode: 'lower',
    selectedSquadTeamId: '',
    increments: [10, 20, 50, 100],
    style: 'three-plate',
    players: initialPlayers,
    teams: [],
    activeIdx: 0,
    soldTeamInput: 'CRUSHYY XI',
    brandText: 'starevent.live',
    photoZoom: 115,
    redFlashMode: 'none',
    hammerStrikeNonce: 0,
    bidFlashNonce: 0,
    bannerState: {
      status: '',
      team: '',
      playerName: initialPlayers[0].name,
      pts: initialPlayers[0].currPts,
    },
  };
}

/**
 * Resizes & optimizes uploaded player PNG/JPG cutouts while preserving full alpha transparency
 * so every uploaded player photo syncs cleanly in <100ms to vMix & OBS Browser Sources.
 */
export function compressAuctionPlayerPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Empty image data.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          const renderAtMaxDim = (maxDim: number): string => {
            let targetW = img.naturalWidth || img.width || maxDim;
            let targetH = img.naturalHeight || img.height || maxDim;
            if (targetW > maxDim || targetH > maxDim) {
              const ratio = Math.min(maxDim / targetW, maxDim / targetH);
              targetW = Math.max(1, Math.round(targetW * ratio));
              targetH = Math.max(1, Math.round(targetH * ratio));
            }
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) return rawDataUrl;
            ctx.clearRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const isJpeg = /^image\/jpe?g$/i.test(file.type);
            return isJpeg
              ? canvas.toDataURL('image/jpeg', 0.84)
              : canvas.toDataURL('image/png');
          };

          let out = renderAtMaxDim(500);
          if (out.length > 260_000) {
            out = renderAtMaxDim(360);
          }
          resolve(out || rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function normalizeIncrements(raw: unknown): [number, number, number, number] {
  if (Array.isArray(raw) && raw.length >= 4) {
    return [
      Math.max(1, Number(raw[0]) || 10),
      Math.max(1, Number(raw[1]) || 20),
      Math.max(1, Number(raw[2]) || 50),
      Math.max(1, Number(raw[3]) || 100),
    ];
  }
  return [10, 20, 50, 100];
}

function normalizeAuctionState(raw: unknown, uid: string): AuctionBoardState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<AuctionBoardState>;
  if (!Array.isArray(parsed.players) || parsed.players.length === 0) return null;

  const fallback = createInitialAuctionState(uid);

  // Auto-remove any legacy Cricket Scoreboard players previously imported via auc_tm_*
  const nonCricketPlayers = parsed.players.filter(
    (p) => !String(p?.id || '').startsWith('auc_tm_')
  );
  if (nonCricketPlayers.length === 0) {
    return fallback;
  }

  // Auto-clean old legacy sample names if roster only has untouched default placeholders
  const allLegacyUntouched = nonCricketPlayers.every((p) =>
    LEGACY_SAMPLE_NAMES.has(String(p?.name || '').toUpperCase())
  );
  if (allLegacyUntouched) {
    return fallback;
  }

  const cleanPlayers: AuctionPlayer[] = nonCricketPlayers.map((p, idx) => ({
    id: p.id || `auc_p_${idx + 1}`,
    serial: p.serial ? String(p.serial) : String(idx + 1),
    name: String(p.name || 'CRUSHYY').toUpperCase(),
    basePts: Math.max(0, Number(p.basePts) || 0),
    currPts: Math.max(0, Number(p.currPts) || 0),
    role: String(p.role || 'ALL-ROUNDER').toUpperCase(),
    age: String(p.age || '--'),
    loc: String(p.loc || 'LOCAL').toUpperCase(),
    prev: String(p.prev || 'ICON PLAYER').toUpperCase(),
    photo: p.photo || DEFAULT_AUCTION_PLAYER_PHOTO,
    photoLocked: Boolean(p.photoLocked),
    photoFileName: typeof p.photoFileName === 'string' ? p.photoFileName : undefined,
    status: p.status === 'SOLD' || p.status === 'UNSOLD' ? p.status : '',
    soldTo: String(p.soldTo || ''),
    soldToTeamId: p.soldToTeamId ? String(p.soldToTeamId) : undefined,
  }));

  const safeIdx = Math.max(
    0,
    Math.min(cleanPlayers.length - 1, Number(parsed.activeIdx) || 0)
  );
  const activePlayer = cleanPlayers[safeIdx];

  const cleanTeams: AuctionTeam[] = Array.isArray(parsed.teams)
    ? parsed.teams
        .filter((t) => t && typeof t === 'object' && String(t.name || '').trim())
        .map((t, idx) => ({
          id: String(t.id || `auc_team_${idx + 1}`),
          name: String(t.name).trim().toUpperCase(),
          pursePts: Math.max(0, Number(t.pursePts) || 0),
          color:
            typeof t.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(t.color)
              ? t.color
              : DEFAULT_AUCTION_TEAM_COLORS[idx % DEFAULT_AUCTION_TEAM_COLORS.length],
          logo: typeof t.logo === 'string' && t.logo ? t.logo : undefined,
          pdfFileName: typeof t.pdfFileName === 'string' ? t.pdfFileName : undefined,
          pdfUpdatedAt:
            typeof t.pdfUpdatedAt === 'number' && Number.isFinite(t.pdfUpdatedAt)
              ? t.pdfUpdatedAt
              : undefined,
        }))
    : [];

  const activeView: AuctionScreenView =
    parsed.activeView === 'profile' ||
    parsed.activeView === 'squad' ||
    parsed.activeView === 'top5'
      ? parsed.activeView
      : 'auction';

  const top5Mode: AuctionTop5Mode = parsed.top5Mode === 'full' ? 'full' : 'lower';

  return {
    ...fallback,
    ...parsed,
    version: 2,
    uid: sanitizeAuctionUid(uid),
    revision: Math.max(1, Number(parsed.revision) || 1),
    updatedAt: Number(parsed.updatedAt) || Date.now(),
    allCleared: Boolean(parsed.allCleared),
    activeView,
    teamBalanceVisible: parsed.teamBalanceVisible !== false,
    tickerVisible: parsed.tickerVisible !== false,
    top5Mode,
    selectedSquadTeamId: String(parsed.selectedSquadTeamId || cleanTeams[0]?.id || ''),
    increments: normalizeIncrements(parsed.increments),
    activeIdx: safeIdx,
    players: cleanPlayers,
    teams: cleanTeams,
    soldTeamInput: String(parsed.soldTeamInput || cleanTeams[0]?.name || 'CRUSHYY XI'),
    brandText: String(parsed.brandText || 'starevent.live'),
    photoZoom: Math.max(80, Math.min(155, Number(parsed.photoZoom) || 115)),
    bannerState: parsed.bannerState ?? {
      status: activePlayer.status || '',
      team: activePlayer.soldTo || '',
      playerName: activePlayer.name,
      pts: activePlayer.currPts,
    },
  };
}

function loadLocalAuctionState(uid: string): AuctionBoardState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getAuctionStorageKey(uid));
    if (!raw) return null;
    return normalizeAuctionState(JSON.parse(raw), uid);
  } catch {
    return null;
  }
}

function saveLocalAuctionState(uid: string, state: AuctionBoardState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getAuctionStorageKey(uid), JSON.stringify(state));
  } catch {
    // Quota fallback: keep active player's photo intact while trimming non-active large photos
    try {
      const trimmed: AuctionBoardState = {
        ...state,
        players: state.players.map((p, idx) =>
          idx === state.activeIdx
            ? p
            : {
                ...p,
                photo:
                  p.photo.length > 120_000 ? DEFAULT_AUCTION_PLAYER_PHOTO : p.photo,
              }
        ),
      };
      window.localStorage.setItem(getAuctionStorageKey(uid), JSON.stringify(trimmed));
    } catch {
      // ignore
    }
  }
}

/**
 * Build a compact live snapshot for vMix/OBS so the active player's uploaded PNG photo
 * is ALWAYS included at full quality while keeping network transfer ultra-fast.
 */
function buildRemoteAuctionPayload(state: AuctionBoardState): AuctionBoardState {
  return {
    ...state,
    players: state.players.map((p, idx) => {
      if (idx === state.activeIdx) return p;
      if (p.photo && p.photo.length > 450_000) {
        return { ...p, photo: DEFAULT_AUCTION_PLAYER_PHOTO };
      }
      return p;
    }),
  };
}

/**
 * Real-time synchronized Auction Scoreboard Store.
 * Syncs instantaneously across:
 * 1. Firebase Firestore `liveAuctions/{roomId}` (instant bid-only `pushNewBid` + full `onSnapshot` push)
 * 2. Express Real-Time Broadcast Hub (`/api/live-sync/auction_<uid>`) via SSE + POST (~20ms to vMix/OBS)
 * 3. Supabase Cloud `live_scoreboards` (permanent cross-device & vMix persistence + Realtime + safety poll)
 * 4. Same-browser `BroadcastChannel` + `localStorage` (0ms local sync)
 */
export function useAuctionStore(rawUid: string, options?: { readOnly?: boolean }) {
  const uid = sanitizeAuctionUid(rawUid);
  const roomId = getAuctionRoomId(uid);
  const readOnly = Boolean(options?.readOnly);

  const [state, setState] = useState<AuctionBoardState>(
    () => loadLocalAuctionState(uid) ?? createInitialAuctionState(uid)
  );
  const stateRef = useRef<AuctionBoardState>(state);
  stateRef.current = state;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const serverPushTimerRef = useRef<number | null>(null);
  const cloudPushTimerRef = useRef<number | null>(null);

  const pushToServerHub = useCallback(
    async (next: AuctionBoardState) => {
      if (readOnly || typeof window === 'undefined') return;
      try {
        const payload = buildRemoteAuctionPayload(next);
        await fetch(`/api/live-sync/${encodeURIComponent(roomId)}`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            snapshot: {
              ...payload,
              actionId: `auc_${next.revision}_${next.updatedAt}`,
            },
          }),
        });
      } catch {
        // Offline or transient network issue
      }
    },
    [readOnly, roomId]
  );

  const pushToCloud = useCallback(
    async (next: AuctionBoardState) => {
      if (readOnly || typeof window === 'undefined') return;
      try {
        const payload = buildRemoteAuctionPayload(next);
        const supabase = getSupabaseClient();
        await supabase.from(SUPABASE_SCOREBOARD_TABLE).upsert(
          {
            match_id: roomId,
            data: payload,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'match_id' }
        );
      } catch {
        // Offline or Supabase hiccup — Firebase + Express SSE remain active
      }
    },
    [readOnly, roomId]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;

    const initial = loadLocalAuctionState(uid) ?? createInitialAuctionState(uid);
    setState(initial);

    let hasHydratedRemote = false;

    const applyIncoming = (incoming: AuctionBoardState | null) => {
      if (!active || !incoming) return;
      if (incoming.lastModifiedByDevice === DEVICE_ID && !readOnly) return;
      const curr = stateRef.current;
      const isFirstRemoteForOverlay = readOnly && !hasHydratedRemote;
      const isNewer =
        incoming.revision > curr.revision || incoming.updatedAt > curr.updatedAt;
      if (isFirstRemoteForOverlay || isNewer) {
        hasHydratedRemote = true;
        setState(incoming);
        saveLocalAuctionState(uid, incoming);
      }
    };

    // 1. Firebase Firestore live onSnapshot listener (instant push updates for vMix / OBS!)
    const unsubscribeFirestore = subscribeLiveAuctionFromFirestore(uid, (patch) => {
      if (!active) return;
      if (patch.deviceId === DEVICE_ID && !readOnly) return;
      setState((prev) => {
        if (!readOnly && patch.revision <= prev.revision && patch.updatedAtMs <= prev.updatedAt) {
          return prev;
        }
        const safeIdx = Math.max(0, Math.min(prev.players.length - 1, patch.activeIdx));
        const nextPlayers = prev.players.map((p, i) => {
          if (i !== safeIdx) return p;
          return {
            ...p,
            name: patch.playerName || p.name,
            basePts: patch.basePts,
            currPts: patch.currentBid,
            role: patch.playerRole || p.role,
            age: patch.playerAge || p.age,
            loc: patch.playerLoc || p.loc,
            prev: patch.playerPrev || p.prev,
            status: patch.playerStatus,
            soldTo: patch.playerStatus === 'SOLD' ? patch.leadingTeam : p.soldTo,
            photo: patch.playerPhoto || p.photo,
          };
        });
        const merged: AuctionBoardState = {
          ...prev,
          revision: Math.max(prev.revision, patch.revision),
          updatedAt: Math.max(prev.updatedAt, patch.updatedAtMs),
          activeIdx: safeIdx,
          players: nextPlayers,
          soldTeamInput: patch.leadingTeam || prev.soldTeamInput,
          style: patch.style,
          boardVisible: patch.boardVisible,
          brandText: patch.brandText || prev.brandText,
          photoZoom: patch.photoZoom,
          hammerStrikeNonce: Math.max(prev.hammerStrikeNonce, patch.hammerStrikeNonce),
          bidFlashNonce: Math.max(prev.bidFlashNonce, patch.bidFlashNonce),
          bannerState: {
            status: patch.playerStatus,
            team: patch.leadingTeam,
            playerName: patch.playerName,
            pts: patch.currentBid,
          },
        };
        saveLocalAuctionState(uid, merged);
        return merged;
      });
    });

    // 2. Hydrate from Express Live Sync Hub (`/latest`) — fastest for vMix/OBS!
    const hydrateFromServerHub = async (): Promise<boolean> => {
      try {
        const res = await fetch(
          `/api/live-sync/${encodeURIComponent(roomId)}/latest`,
          { cache: 'no-store' }
        );
        if (!res.ok) return false;
        const json = (await res.json()) as { ok?: boolean; snapshot?: unknown };
        if (json?.snapshot) {
          applyIncoming(normalizeAuctionState(json.snapshot, uid));
          return true;
        }
        return false;
      } catch {
        return false;
      }
    };

    // 3. Hydrate from Supabase Cloud (`live_scoreboards`) — survives server restarts
    const hydrateFromCloud = async (): Promise<boolean> => {
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase
          .from(SUPABASE_SCOREBOARD_TABLE)
          .select('data')
          .eq('match_id', roomId)
          .maybeSingle();
        if (!active || error || !data?.data) return false;
        applyIncoming(normalizeAuctionState(data.data, uid));
        return true;
      } catch {
        return false;
      }
    };

    void (async () => {
      const [hubHadData, cloudHadData] = await Promise.all([
        hydrateFromServerHub(),
        hydrateFromCloud(),
      ]);
      if (active && !readOnly) {
        if (!hubHadData) {
          void pushToServerHub(stateRef.current);
        }
        if (!cloudHadData) {
          void pushToCloud(stateRef.current);
        }
        void pushFullAuctionBoardToFirestore(uid, stateRef.current, DEVICE_ID);
      }
    })();

    // 4. Express SSE live stream (`/stream`) for sub-100ms push into vMix & OBS
    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        es = new EventSource(
          `/api/live-sync/${encodeURIComponent(roomId)}/stream`
        );
        es.addEventListener('snapshot', (evt: MessageEvent) => {
          try {
            const parsed = JSON.parse(String(evt.data || '{}'));
            applyIncoming(normalizeAuctionState(parsed, uid));
          } catch {
            // ignore malformed event
          }
        });
      } catch {
        es = null;
      }
    }

    // 5. BroadcastChannel for 0ms same-browser tab sync
    let bc: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel(getAuctionChannelName(uid));
        channelRef.current = bc;
        bc.onmessage = (evt: MessageEvent) => {
          applyIncoming(normalizeAuctionState(evt.data, uid));
        };
      } catch {
        bc = null;
      }
    }

    // 6. localStorage event fallback
    const storageKey = getAuctionStorageKey(uid);
    const handleStorage = (evt: StorageEvent) => {
      if (evt.key !== storageKey || !evt.newValue) return;
      try {
        applyIncoming(normalizeAuctionState(JSON.parse(evt.newValue), uid));
      } catch {
        // ignore
      }
    };
    window.addEventListener('storage', handleStorage);

    // 7. Supabase Realtime subscription for cross-device / vMix sync
    const supabase = getSupabaseClient();
    const realtimeChannel = supabase
      .channel(`auction_live_${roomId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: SUPABASE_SCOREBOARD_TABLE,
          filter: `match_id=eq.${roomId}`,
        },
        (payload) => {
          const row = payload.new as { data?: unknown } | undefined;
          applyIncoming(normalizeAuctionState(row?.data, uid));
        }
      )
      .subscribe();

    // 8. Safety poll for standalone vMix/OBS overlays (every 2.5s)
    const pollId = readOnly
      ? window.setInterval(() => {
          void hydrateFromServerHub();
          void hydrateFromCloud();
        }, 2500)
      : null;

    return () => {
      active = false;
      unsubscribeFirestore();
      window.removeEventListener('storage', handleStorage);
      if (es) {
        try {
          es.close();
        } catch {
          // ignore
        }
      }
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
      channelRef.current = null;
      void supabase.removeChannel(realtimeChannel);
      if (pollId) window.clearInterval(pollId);
      if (serverPushTimerRef.current) window.clearTimeout(serverPushTimerRef.current);
      if (cloudPushTimerRef.current) window.clearTimeout(cloudPushTimerRef.current);
    };
  }, [uid, roomId, readOnly]);

  const updateState = useCallback(
    (updater: (prev: AuctionBoardState) => AuctionBoardState) => {
      if (readOnly) return;
      setState((prev) => {
        const next: AuctionBoardState = {
          ...updater(prev),
          version: 2,
          uid,
          revision: (prev.revision || 0) + 1,
          updatedAt: Date.now(),
          lastModifiedByDevice: DEVICE_ID,
        };
        saveLocalAuctionState(uid, next);
        try {
          channelRef.current?.postMessage(next);
        } catch {
          // ignore
        }

        // Fast Firebase Firestore push: bid-only partial update when only bid/leading team changed!
        const prevActive = prev.players[prev.activeIdx];
        const nextActive = next.players[next.activeIdx];
        const isBidOnlyChange =
          prev.activeIdx === next.activeIdx &&
          prev.style === next.style &&
          prev.boardVisible === next.boardVisible &&
          prev.photoZoom === next.photoZoom &&
          prev.hammerStrikeNonce === next.hammerStrikeNonce &&
          prevActive?.id === nextActive?.id &&
          prevActive?.status === nextActive?.status &&
          prevActive?.photo === nextActive?.photo &&
          prevActive?.name === nextActive?.name &&
          (prevActive?.currPts !== nextActive?.currPts ||
            prev.soldTeamInput !== next.soldTeamInput);

        if (isBidOnlyChange && nextActive) {
          void pushNewBidToFirestore(
            uid,
            nextActive.currPts,
            nextActive.soldTo || next.soldTeamInput,
            {
              bidFlashNonce: next.bidFlashNonce,
              revision: next.revision,
              deviceId: DEVICE_ID,
              fullStateFallback: next,
            }
          );
        } else {
          void pushFullAuctionBoardToFirestore(uid, next, DEVICE_ID);
        }

        // Push immediately to Express SSE hub (vMix/OBS instant sync)
        if (serverPushTimerRef.current) window.clearTimeout(serverPushTimerRef.current);
        serverPushTimerRef.current = window.setTimeout(() => {
          void pushToServerHub(next);
        }, 30);

        // Persist to Supabase cloud (cross-session / server restart persistence)
        if (cloudPushTimerRef.current) window.clearTimeout(cloudPushTimerRef.current);
        cloudPushTimerRef.current = window.setTimeout(() => {
          void pushToCloud(next);
        }, 140);

        return next;
      });
    },
    [pushToCloud, pushToServerHub, readOnly, uid]
  );

  return { state, updateState };
}
