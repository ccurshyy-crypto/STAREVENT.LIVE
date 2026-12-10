import { useEffect } from 'react';
import { useAuctionStore } from '../../types/auction';
import { AuctionScoreboardStage } from './AuctionScoreboardStage';

interface StandaloneAuctionOverlayPageProps {
  uid: string;
}

export function StandaloneAuctionOverlayPage({ uid }: StandaloneAuctionOverlayPageProps) {
  const { state } = useAuctionStore(uid, { readOnly: true });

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
