import { useEffect, useMemo, useState } from 'react';
import {
  loadLocalWeddingFrame,
  subscribeWeddingFrameFromRtdb,
} from '../../lib/weddingFrameSync';
import {
  createDefaultWeddingFrameState,
  type WeddingFrameState,
} from '../../types/weddingFrame';
import { WeddingBottomFrameBar } from './WeddingBottomFrameBar';

interface StandaloneWeddingOverlayPageProps {
  uid: string;
}

const CANONICAL_W = 1920;
const CANONICAL_H = 1080;

/**
 * Public no-login OBS Studio Browser Source & vMix Web Browser Input route:
 * `/wedding-overlay?id=<uid>&bg=transparent|green|blue`
 * Automatically syncs every Groom/Bride/Theme/Font edit from Firebase RTDB live!
 */
export function StandaloneWeddingOverlayPage({ uid }: StandaloneWeddingOverlayPageProps) {
  const [frameState, setFrameState] = useState<WeddingFrameState>(
    () => loadLocalWeddingFrame(uid) ?? createDefaultWeddingFrameState(uid)
  );

  const bgMode = useMemo(() => {
    if (typeof window === 'undefined') return 'transparent' as const;
    const bg = new URLSearchParams(window.location.search).get('bg')?.toLowerCase();
    if (bg === 'green') return 'green' as const;
    if (bg === 'blue') return 'blue' as const;
    return 'transparent' as const;
  }, []);

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth || 1920 : 1920,
    h: typeof window !== 'undefined' ? window.innerHeight || 1080 : 1080,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth || 1920, h: window.innerHeight || 1080 });
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const unsub = subscribeWeddingFrameFromRtdb(uid, (next) => {
      setFrameState(next);
    });
    return unsub;
  }, [uid]);

  useEffect(() => {
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const rootEl = document.getElementById('root');
    const prevHtmlBg = htmlEl.style.background;
    const prevBodyBg = bodyEl.style.background;
    const prevRootBg = rootEl?.style.background ?? '';
    const prevOverflow = bodyEl.style.overflow;

    const targetBg =
      bgMode === 'green' ? '#00B140' : bgMode === 'blue' ? '#0047BB' : 'transparent';

    htmlEl.style.background = targetBg;
    bodyEl.style.background = targetBg;
    bodyEl.style.overflow = 'hidden';
    if (rootEl) rootEl.style.background = targetBg;

    return () => {
      htmlEl.style.background = prevHtmlBg;
      bodyEl.style.background = prevBodyBg;
      bodyEl.style.overflow = prevOverflow;
      if (rootEl) rootEl.style.background = prevRootBg;
    };
  }, [bgMode]);

  const scale = useMemo(
    () => Math.min((viewport.w || 1920) / CANONICAL_W, (viewport.h || 1080) / CANONICAL_H),
    [viewport.w, viewport.h]
  );

  const canvasBg =
    bgMode === 'green' ? '#00B140' : bgMode === 'blue' ? '#0047BB' : 'transparent';

  return (
    <div
      className="fixed inset-0 w-screen h-screen overflow-hidden flex items-end justify-center"
      style={{ background: canvasBg }}
    >
      <div
        className="relative overflow-hidden shrink-0 flex flex-col justify-end"
        style={{
          width: `${CANONICAL_W}px`,
          height: `${CANONICAL_H}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom center',
          background: 'transparent',
        }}
      >
        <WeddingBottomFrameBar state={frameState} />
      </div>
    </div>
  );
}
