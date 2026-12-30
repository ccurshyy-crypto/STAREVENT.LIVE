import { useEffect } from 'react';
import { AuctionBroadcastScreen } from '../../types/auctionSystem';
import { useAuctionSystemRoom } from '../../lib/auctionSystemStore';
import { AuctionBroadcastStage } from './AuctionBroadcastStage';

interface StandaloneAuctionBroadcastPageProps {
  auctionId: string;
  screen: AuctionBroadcastScreen;
}

/**
 * OBS & vMix Browser Source Page (1920x1080 transparent, zero scrollbars,
 * zero navigation, zero login screen, real-time SSE updates).
 */
export function StandaloneAuctionBroadcastPage({
  auctionId,
  screen,
}: StandaloneAuctionBroadcastPageProps) {
  const { state } = useAuctionSystemRoom({
    auctionId,
    mode: 'viewer',
  });

  // Enforce clean transparent zero-scrollbar body for OBS/vMix capture
  useEffect(() => {
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    const prevOverflow = document.body.style.overflow;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const isEmpty =
    !String(state.tournament.name || '').trim() &&
    state.teams.length === 0 &&
    state.players.length === 0;

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-transparent m-0 p-0">
      {!isEmpty && <AuctionBroadcastStage state={state} screen={screen} />}
    </div>
  );
}
