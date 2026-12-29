import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, Tv } from 'lucide-react';
import { useAuctionStore } from '../../types/auction';
import {
  AUCTION_UNLOCK_THEME_ID,
  useThemeQrUnlocks,
} from '../../lib/themeQrUnlock';
import { AuctionLockGate } from './AuctionLockGate';
import { AuctionScoreboardStage } from './AuctionScoreboardStage';

interface StandaloneAuctionTvPageProps {
  uid: string;
}

/**
 * Dedicated Fullscreen TV / LED Wall Live Auction Display (`/auction-tv?id=<uid>`).
 * Syncs live in real time with the Auction Operator Console (bids, SOLD/UNSOLD hammer,
 * uploaded/locked player photos, Team Balance sidebar, Profile, Team 15, Top 5 Bids & Ticker).
 */
export function StandaloneAuctionTvPage({ uid }: StandaloneAuctionTvPageProps) {
  const { state } = useAuctionStore(uid, { readOnly: true });
  const {
    userId: unlockUserId,
    loading: unlockLoading,
    isThemeActive,
    getThemeEntry,
    refreshUnlocks,
  } = useThemeQrUnlocks(uid);
  const isUnlocked = isThemeActive(AUCTION_UNLOCK_THEME_ID);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevBg = document.body.style.backgroundColor;
    document.body.style.overflow = 'hidden';
    document.body.style.backgroundColor = '#05070e';

    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);

    let hideTimer: number | null = null;
    const bumpControls = () => {
      setControlsVisible(true);
      if (hideTimer) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3200);
    };

    bumpControls();
    window.addEventListener('mousemove', bumpControls);
    window.addEventListener('touchstart', bumpControls);
    window.addEventListener('keydown', bumpControls);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.backgroundColor = prevBg;
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('mousemove', bumpControls);
      window.removeEventListener('touchstart', bumpControls);
      window.removeEventListener('keydown', bumpControls);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser blocked fullscreen request (user can press F11 on TV/laptop)
    }
  };

  if (unlockLoading || !isUnlocked) {
    return (
      <div
        className="fixed inset-0 w-screen h-screen overflow-y-auto flex items-center justify-center p-4"
        style={{
          background:
            'radial-gradient(ellipse at 50% 35%, #1d2538 0%, #0b1020 55%, #05070e 100%)',
        }}
      >
        <AuctionLockGate
          userId={unlockUserId || uid}
          loading={unlockLoading}
          currentUnlockEntry={getThemeEntry(AUCTION_UNLOCK_THEME_ID)}
          refreshUnlocks={refreshUnlocks}
          compact
        />
      </div>
    );
  }

  const isEmpty = state.players.length === 0 && state.teams.length === 0;

  return (
    <div
      className="overlay-instant-render fixed inset-0 w-screen h-screen overflow-hidden flex items-center justify-center select-none"
      style={{
        background:
          'radial-gradient(ellipse at 50% 35%, #1d2538 0%, #0b1020 55%, #05070e 100%)',
      }}
    >
      {!isEmpty && (
        <AuctionScoreboardStage
          state={state}
          stageBackground="arena"
          className="w-full h-full max-w-full max-h-full"
        />
      )}

      {/* Auto-hiding TV Fullscreen control pill (vanishes automatically during broadcast) */}
      <div
        className={`fixed top-4 right-4 z-50 flex items-center gap-2 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950/80 border border-[#FFD700]/40 text-[#FFD700] text-xs font-extrabold backdrop-blur-xs">
          <Tv className="w-3.5 h-3.5" aria-hidden="true" />
          <span>LIVE TV SYNC</span>
        </span>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#FFD700] hover:bg-[#F3CE52] text-slate-950 text-xs font-black shadow-lg cursor-pointer"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>EXIT FULLSCREEN</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>FULLSCREEN TV</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
