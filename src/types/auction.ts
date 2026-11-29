import { useCallback, useEffect, useRef, useState } from 'react';

export type AuctionStyleId = 'three-plate' | 'two-plate' | 'compact';

export type AuctionPlayerStatus = '' | 'SOLD' | 'UNSOLD';

export type AuctionRedFlashMode = 'none' | 'pulse' | 'full-strike';

export interface AuctionPlayer {
  id: string;
  name: string;
  basePts: number;
  currPts: number;
  role: string;
  age: string;
  loc: string;
  prev: string;
  photo: string;
  status: AuctionPlayerStatus;
  soldTo: string;
}

export interface AuctionBoardState {
  version: 1;
  uid: string;
  updatedAt: number;
  boardVisible: boolean;
  style: AuctionStyleId;
  players: AuctionPlayer[];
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

export const AUCTION_STYLE_THEMES: ReadonlyArray<{
  id: AuctionStyleId;
  code: string;
  name: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'three-plate',
    code: 'STYLE: 3-PLATE',
    name: '3-Plate Trapezoid Bar',
    shortLabel: '3-PLATE',
    description:
      'Metallic 3-plate trapezoid bar (Base Points · Player Name · Current Points) with big player PNG cutout inside the rotating gold gavel ring.',
  },
  {
    id: 'two-plate',
    code: 'STYLE: 2-PLATE',
    name: '2-Plate Metallic Card',
    shortLabel: '2-PLATE',
    description:
      'Bold two-plate angled chrome card (Current Points · Player Name) paired with the big player PNG cutout and gold gavel ring.',
  },
  {
    id: 'compact',
    code: 'STYLE: COMPACT',
    name: 'Compact Single-Line Strip',
    shortLabel: 'COMPACT',
    description:
      'Clean full-width single-line auction ticker strip with gold-trimmed name, live current points, and bottom player bio strip.',
  },
];

// Built-in crisp cricket player silhouette PNG-style SVG data URI (never breaks offline or in sandbox)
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
        <!-- Shoulders & Jersey -->
        <path d="M58 270 C62 206, 98 176, 134 170 L160 184 L186 170 C222 176, 258 206, 262 270 Z" fill="url(#jerseyGrad)" stroke="url(#goldTrim)" stroke-width="3.5"/>
        <!-- Jersey V-Collar & Stripes -->
        <path d="M132 170 L160 206 L188 170" fill="none" stroke="url(#goldTrim)" stroke-width="5" stroke-linejoin="round"/>
        <path d="M104 205 L126 270 M216 205 L194 270" stroke="rgba(255,215,0,0.35)" stroke-width="4"/>
        <!-- Crest Badge -->
        <circle cx="195" cy="218" r="11" fill="rgba(0,0,0,0.45)" stroke="#ffd700" stroke-width="2"/>
        <text x="195" y="222" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="9" fill="#ffd700">SE</text>
        <!-- Neck -->
        <rect x="144" y="138" width="32" height="36" rx="12" fill="url(#skinGrad)"/>
        <!-- Head -->
        <ellipse cx="160" cy="100" rx="40" ry="48" fill="url(#skinGrad)"/>
        <!-- Ears -->
        <ellipse cx="119" cy="104" rx="7" ry="12" fill="#d49b72"/>
        <ellipse cx="201" cy="104" rx="7" ry="12" fill="#d49b72"/>
        <!-- Athletic Hair -->
        <path d="M118 92 C117 55, 136 42, 160 42 C185 42, 204 56, 202 92 C196 74, 184 66, 160 66 C136 66, 124 74, 118 92 Z" fill="#18181b"/>
        <!-- Cap visor accent -->
        <path d="M126 62 C142 50, 178 50, 194 62" fill="none" stroke="#ffd700" stroke-width="2.5" opacity="0.5"/>
        <!-- Subtle facial shadow -->
        <path d="M142 97 Q148 94 154 97 M166 97 Q172 94 178 97" stroke="#27272a" stroke-width="2.5" stroke-linecap="round" fill="none"/>
        <path d="M147 122 Q160 130 173 122" stroke="#7c4a2d" stroke-width="2.5" stroke-linecap="round" fill="none"/>
      </g>
    </svg>`
  );

export function createInitialAuctionState(uid: string): AuctionBoardState {
  const initialPlayers: AuctionPlayer[] = [
    {
      id: 'auc_p1',
      name: 'SATVIK DESWAL',
      basePts: 100,
      currPts: 100,
      role: 'ALL-ROUNDER',
      age: '24',
      loc: 'KARJAT',
      prev: 'CATEGORY A+',
      photo: DEFAULT_AUCTION_PLAYER_PHOTO,
      status: '',
      soldTo: '',
    },
    {
      id: 'auc_p2',
      name: 'SURAJ KHADKE',
      basePts: 100,
      currPts: 100,
      role: 'ALL-ROUNDER',
      age: '26',
      loc: 'NERAL',
      prev: 'ICON PLAYER',
      photo: DEFAULT_AUCTION_PLAYER_PHOTO,
      status: '',
      soldTo: '',
    },
    {
      id: 'auc_p3',
      name: 'PAPYA KHADKE',
      basePts: 100,
      currPts: 100,
      role: 'BATSMAN',
      age: '25',
      loc: 'MAMDAPUR',
      prev: 'CATEGORY A',
      photo: DEFAULT_AUCTION_PLAYER_PHOTO,
      status: '',
      soldTo: '',
    },
  ];

  return {
    version: 1,
    uid,
    updatedAt: Date.now(),
    boardVisible: true,
    style: 'three-plate',
    players: initialPlayers,
    activeIdx: 0,
    soldTeamInput: 'SAHYADRI XI',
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

function getAuctionStorageKey(uid: string): string {
  const safeUid = (uid || 'STAR-AUCTION').trim().toUpperCase();
  return `starevent_auction_board_v1:${safeUid}`;
}

function getAuctionChannelName(uid: string): string {
  const safeUid = (uid || 'STAR-AUCTION').trim().toUpperCase();
  return `starevent_auction_bc_v1:${safeUid}`;
}

function loadStoredAuctionState(uid: string): AuctionBoardState {
  const fallback = createInitialAuctionState(uid);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(getAuctionStorageKey(uid));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AuctionBoardState>;
    if (!parsed || !Array.isArray(parsed.players) || parsed.players.length === 0) {
      return fallback;
    }
    const safeIdx = Math.max(
      0,
      Math.min(parsed.players.length - 1, Number(parsed.activeIdx) || 0)
    );
    const activePlayer = parsed.players[safeIdx];
    return {
      ...fallback,
      ...parsed,
      uid,
      activeIdx: safeIdx,
      players: parsed.players.map((p, idx) => ({
        id: p.id || `auc_p_${idx + 1}`,
        name: String(p.name || 'PLAYER').toUpperCase(),
        basePts: Number(p.basePts) || 100,
        currPts: Number(p.currPts) || 100,
        role: String(p.role || 'ALL-ROUNDER').toUpperCase(),
        age: String(p.age || '--'),
        loc: String(p.loc || 'LOCAL').toUpperCase(),
        prev: String(p.prev || 'AUCTION POOL').toUpperCase(),
        photo: p.photo || DEFAULT_AUCTION_PLAYER_PHOTO,
        status: p.status === 'SOLD' || p.status === 'UNSOLD' ? p.status : '',
        soldTo: String(p.soldTo || ''),
      })),
      bannerState: parsed.bannerState ?? {
        status: activePlayer.status || '',
        team: activePlayer.soldTo || '',
        playerName: activePlayer.name,
        pts: activePlayer.currPts,
      },
    };
  } catch {
    return fallback;
  }
}

export function useAuctionStore(uid: string, options?: { readOnly?: boolean }) {
  const readOnly = Boolean(options?.readOnly);
  const [state, setState] = useState<AuctionBoardState>(() =>
    loadStoredAuctionState(uid)
  );
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    setState(loadStoredAuctionState(uid));
  }, [uid]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const storageKey = getAuctionStorageKey(uid);
    const channelName = getAuctionChannelName(uid);

    let bc: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel(channelName);
        bc.onmessage = (evt: MessageEvent) => {
          const incoming = evt.data as AuctionBoardState | undefined;
          if (incoming && incoming.version === 1 && Array.isArray(incoming.players)) {
            setState((prev) =>
              incoming.updatedAt >= prev.updatedAt ? incoming : prev
            );
          }
        };
      } catch {
        bc = null;
      }
    }
    channelRef.current = bc;

    const handleStorage = (evt: StorageEvent) => {
      if (evt.key !== storageKey || !evt.newValue) return;
      try {
        const parsed = JSON.parse(evt.newValue) as AuctionBoardState;
        if (parsed && parsed.version === 1 && Array.isArray(parsed.players)) {
          setState(parsed);
        }
      } catch {
        // ignore invalid storage payload
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore close error
        }
      }
      channelRef.current = null;
    };
  }, [uid]);

  const updateState = useCallback(
    (updater: (prev: AuctionBoardState) => AuctionBoardState) => {
      if (readOnly) return;
      setState((prev) => {
        const next: AuctionBoardState = {
          ...updater(prev),
          uid,
          updatedAt: Date.now(),
        };
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(
              getAuctionStorageKey(uid),
              JSON.stringify(next)
            );
          } catch {
            // Quota fallback if large PNGs were uploaded
            try {
              const trimmed = {
                ...next,
                players: next.players.map((p, idx) =>
                  idx === next.activeIdx
                    ? p
                    : { ...p, photo: p.photo.length > 80_000 ? DEFAULT_AUCTION_PLAYER_PHOTO : p.photo }
                ),
              };
              window.localStorage.setItem(
                getAuctionStorageKey(uid),
                JSON.stringify(trimmed)
              );
            } catch {
              // ignore storage quota errors
            }
          }
          try {
            channelRef.current?.postMessage(next);
          } catch {
            // ignore broadcast errors
          }
        }
        return next;
      });
    },
    [readOnly, uid]
  );

  return { state, updateState };
}
