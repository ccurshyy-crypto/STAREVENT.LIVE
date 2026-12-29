import { useEffect } from 'react';
import { sanitizeAuctionId } from '../../lib/auctionPointsEngine';

interface AuctionScoreboardStudioViewProps {
  uid: string;
  adminGrantedAccess?: boolean;
  onToast: (msg: string) => void;
}

const AUCTION_STORAGE_PREFIXES = [
  'starevent_auction_v3_index_',
  'starevent_auction_v3_room_',
  'starevent_auction_board_v2:',
];

function purgeLocalAuctionData(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && AUCTION_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage access issues
  }
  try {
    window.sessionStorage.removeItem('starevent_auction_v3_device_id');
  } catch {
    // ignore sessionStorage access issues
  }
}

export function AuctionScoreboardStudioView({
  uid,
}: AuctionScoreboardStudioViewProps) {
  useEffect(() => {
    purgeLocalAuctionData();
    const ownerId = sanitizeAuctionId(uid || '');
    if (!ownerId || typeof window === 'undefined') return;

    let cancelled = false;
    fetch(`/api/auction-system/rooms?owner=${encodeURIComponent(ownerId)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; rooms?: Array<{ auctionId?: string }> } | null) => {
        if (cancelled || !data?.ok || !Array.isArray(data.rooms)) return;
        for (const room of data.rooms) {
          const roomAuctionId = String(room?.auctionId || '').trim();
          if (!roomAuctionId) continue;
          void fetch(`/api/auction-system/rooms/${encodeURIComponent(roomAuctionId)}`, {
            method: 'DELETE',
          }).catch(() => {});
        }
      })
      .catch(() => {
        // Offline safe
      });

    return () => {
      cancelled = true;
    };
  }, [uid]);

  return <div className="min-h-[60vh] w-full" />;
}
