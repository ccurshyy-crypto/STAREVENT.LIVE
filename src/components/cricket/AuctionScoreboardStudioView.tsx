import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { sanitizeAuctionId } from '../../lib/auctionPointsEngine';

interface AuctionScoreboardStudioViewProps {
  uid: string;
  adminGrantedAccess?: boolean;
  onToast: (msg: string) => void;
}

const AUCTION_POSTER_SRC = '/assets/aistudio/image_4fc65467.png';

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
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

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

  useEffect(() => {
    if (!fullscreenOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreenOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenOpen]);

  return (
    <div className="min-h-[calc(100vh-140px)] w-full flex items-center justify-center p-2 sm:p-4">
      <button
        type="button"
        onClick={() => setFullscreenOpen(true)}
        className="group relative max-w-4xl w-full flex items-center justify-center rounded-2xl overflow-hidden border border-white/15 bg-[#040D24] shadow-[0_24px_70px_rgba(0,0,0,0.6)] cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[#3B82F6]"
        title="Click to view full screen"
      >
        <img
          src={AUCTION_POSTER_SRC}
          alt="Player Auction - Kerala Cricket League"
          className="w-full h-auto max-h-[82vh] object-contain block"
        />
      </button>

      {fullscreenOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/92 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setFullscreenOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Player Auction Poster"
        >
          <button
            type="button"
            onClick={() => setFullscreenOpen(false)}
            className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close full screen image"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
          <img
            src={AUCTION_POSTER_SRC}
            alt="Player Auction - Kerala Cricket League"
            className="max-w-full max-h-full object-contain rounded-xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
