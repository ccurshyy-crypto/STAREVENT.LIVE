import { useEffect } from 'react';
import { Lock } from 'lucide-react';
import { useAuctionStore } from '../../types/auction';
import {
  AUCTION_UNLOCK_PRICE_INR,
  AUCTION_UNLOCK_THEME_ID,
  useThemeQrUnlocks,
} from '../../lib/themeQrUnlock';
import { AuctionScoreboardStage } from './AuctionScoreboardStage';

interface StandaloneAuctionOverlayPageProps {
  uid: string;
}

export function StandaloneAuctionOverlayPage({ uid }: StandaloneAuctionOverlayPageProps) {
  const { state } = useAuctionStore(uid, { readOnly: true });
  const { loading, isThemeActive } = useThemeQrUnlocks(uid);
  const isUnlocked = isThemeActive(AUCTION_UNLOCK_THEME_ID);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bg = params.get('bg');
    const cls =
      bg === 'green'
        ? 'overlay-chroma-green'
        : bg === 'blue'
          ? 'overlay-chroma-blue'
          : 'overlay-transparent';

    document.documentElement.classList.add(cls);
    document.body.classList.add(cls);

    return () => {
      document.documentElement.classList.remove(cls);
      document.body.classList.remove(cls);
    };
  }, []);

  if (loading) {
    return null;
  }

  if (!isUnlocked) {
    return (
      <div className="fixed inset-0 w-screen h-screen flex items-center justify-center bg-transparent p-6">
        <div className="rounded-2xl bg-[#070E2B]/95 border border-[#F59E0B]/70 px-7 py-5 text-white shadow-2xl flex items-center gap-4">
          <Lock className="w-8 h-8 text-[#FBBF24] shrink-0" aria-hidden="true" />
          <div>
            <p className="font-display text-lg font-black uppercase tracking-wide text-[#FBBF24]">
              Auction Scoreboard Locked
            </p>
            <p className="text-xs text-blue-100/85">
              Unlock inside dashboard for ₹{AUCTION_UNLOCK_PRICE_INR.toLocaleString('en-IN')} (Account:{' '}
              {uid})
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (state.players.length === 0 && state.teams.length === 0) {
    return (
      <div className="overlay-instant-render fixed inset-0 w-screen h-screen overflow-hidden bg-transparent" />
    );
  }

  return (
    <div className="overlay-instant-render fixed inset-0 w-screen h-screen overflow-hidden bg-transparent flex items-center justify-center">
      <AuctionScoreboardStage
        state={state}
        stageBackground="transparent"
        className="w-full h-full max-w-full max-h-full"
      />
    </div>
  );
}
