import { useEffect } from 'react';
import { AuctionTvScreen } from '../../types/auctionSystem';
import { useAuctionSystemRoom } from '../../lib/auctionSystemStore';
import { AuctionTvStage } from './AuctionTvStage';

interface StandaloneAuctionTvDisplayPageProps {
  auctionId: string;
  screen: AuctionTvScreen;
}

/**
 * Full-Screen 16:9 TV / LCD / LED Wall Display Route
 * (/auction/tv/:auctionId/:screen)
 * No controller buttons, no nav, no scrollbars, full designed Black/Red/Gold backdrop.
 */
export function StandaloneAuctionTvDisplayPage({
  auctionId,
  screen,
}: StandaloneAuctionTvDisplayPageProps) {
  const { state } = useAuctionSystemRoom({
    auctionId,
    mode: 'viewer',
  });

  useEffect(() => {
    const prevBg = document.body.style.background;
    const prevOverflow = document.body.style.overflow;
    document.body.style.background = '#050203';
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.background = prevBg;
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const isEmpty =
    !String(state.tournament.name || '').trim() &&
    state.teams.length === 0 &&
    state.players.length === 0;

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#050203] m-0 p-0">
      {!isEmpty && <AuctionTvStage state={state} screen={screen} />}
    </div>
  );
}
