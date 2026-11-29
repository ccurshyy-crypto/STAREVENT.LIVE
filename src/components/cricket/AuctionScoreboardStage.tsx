import { useEffect, useRef, useState } from 'react';
import {
  AuctionBoardState,
  AuctionStyleId,
  DEFAULT_AUCTION_PLAYER_PHOTO,
} from '../../types/auction';

interface AuctionScoreboardStageProps {
  state: AuctionBoardState;
  overrideStyle?: AuctionStyleId;
  stageBackground?: 'transparent' | 'arena' | 'checker';
  className?: string;
}

export function AuctionScoreboardStage({
  state,
  overrideStyle,
  stageBackground = 'transparent',
  className = '',
}: AuctionScoreboardStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const [isBidFlashing, setIsBidFlashing] = useState(false);
  const [isStriking, setIsStriking] = useState(false);
  const [isStyleSwitching, setIsStyleSwitching] = useState(false);
  const prevStyleRef = useRef<AuctionStyleId>(overrideStyle ?? state.style);
  const prevBidNonceRef = useRef<number>(state.bidFlashNonce);
  const prevHammerNonceRef = useRef<number>(state.hammerStrikeNonce);

  const activeStyle: AuctionStyleId = overrideStyle ?? state.style;
  const activePlayer = state.players[state.activeIdx] ?? state.players[0];

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const sx = rect.width / 1920;
      const sy = rect.height / 1080;
      setScale(Math.min(sx, sy));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (overrideStyle) return;
    if (prevStyleRef.current !== activeStyle) {
      prevStyleRef.current = activeStyle;
      setIsStyleSwitching(true);
      const t = window.setTimeout(() => setIsStyleSwitching(false), 480);
      return () => window.clearTimeout(t);
    }
  }, [activeStyle, overrideStyle]);

  useEffect(() => {
    if (overrideStyle) return;
    if (state.bidFlashNonce !== prevBidNonceRef.current) {
      prevBidNonceRef.current = state.bidFlashNonce;
      setIsBidFlashing(true);
      const t = window.setTimeout(() => setIsBidFlashing(false), 300);
      return () => window.clearTimeout(t);
    }
  }, [state.bidFlashNonce, overrideStyle]);

  useEffect(() => {
    if (overrideStyle) return;
    if (state.hammerStrikeNonce !== prevHammerNonceRef.current) {
      prevHammerNonceRef.current = state.hammerStrikeNonce;
      setIsStriking(true);
      const t = window.setTimeout(() => setIsStriking(false), 680);
      return () => window.clearTimeout(t);
    }
  }, [state.hammerStrikeNonce, overrideStyle]);

  const playerName = activePlayer?.name || 'PLAYER NAME';
  const basePts = activePlayer?.basePts ?? 100;
  const currPts = activePlayer?.currPts ?? 100;
  const role = activePlayer?.role || 'ALL-ROUNDER';
  const age = activePlayer?.age || '24';
  const loc = activePlayer?.loc || 'KARJAT';
  const prevCat = activePlayer?.prev || 'CATEGORY A+';
  const photoSrc = activePlayer?.photo || DEFAULT_AUCTION_PLAYER_PHOTO;
  const photoScale = Math.max(0.8, Math.min(1.55, (state.photoZoom || 115) / 100));

  const showBanner =
    !overrideStyle &&
    (state.bannerState.status === 'SOLD' || state.bannerState.status === 'UNSOLD');
  const isUnsoldBanner = state.bannerState.status === 'UNSOLD';
  const isSoldState =
    !overrideStyle &&
    (state.bannerState.status === 'SOLD' || activePlayer?.status === 'SOLD');
  const bannerTeam = (
    (state.bannerState.status === 'SOLD'
      ? state.bannerState.team
      : activePlayer?.soldTo) ||
    state.soldTeamInput ||
    'WINNING TEAM'
  )
    .trim()
    .toUpperCase();
  const bannerInitials = isUnsoldBanner
    ? '—'
    : bannerTeam
        .split(/\s+/)
        .map((w) => w[0] || '')
        .join('')
        .slice(0, 3) || 'XI';

  const bgStyle =
    stageBackground === 'arena'
      ? {
          background:
            'radial-gradient(ellipse at 50% 35%, #1d2538 0%, #0b1020 55%, #05070e 100%)',
        }
      : stageBackground === 'checker'
        ? {
            backgroundColor: '#0f172a',
            backgroundImage:
              'linear-gradient(45deg, #1e293b 25%, transparent 25%), linear-gradient(-45deg, #1e293b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1e293b 75%), linear-gradient(-45deg, transparent 75%, #1e293b 75%)',
            backgroundSize: '24px 24px',
            backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0px',
          }
        : undefined;

  return (
    <div
      ref={containerRef}
      style={bgStyle}
      className={`relative w-full aspect-video overflow-hidden flex items-center justify-center ${className}`}
    >
      <div
        className="auction-canvas-root shrink-0"
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        {/* Video Red Glow / Flash Layer */}
        {!overrideStyle && (
          <div
            className={`auction-red-flash ${
              state.redFlashMode === 'full-strike'
                ? 'is-full-strike'
                : state.redFlashMode === 'pulse'
                  ? 'is-active'
                  : ''
            }`}
          />
        )}

        {/* Center Multi-Style Auction Stage */}
        <div
          className={`auction-stage ${
            !overrideStyle && !state.boardVisible ? 'is-hidden-board' : ''
          } ${isStyleSwitching ? 'is-switching' : ''}`}
        >
          {/* Video Yellow/Gold Auction Hammer */}
          <svg
            key={state.hammerStrikeNonce}
            className={`auction-gavel-hammer ${isStriking ? 'is-striking' : ''}`}
            viewBox="0 0 110 110"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="auctionHammerHeadGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fff078" />
                <stop offset="50%" stopColor="#eab308" />
                <stop offset="100%" stopColor="#a16207" />
              </linearGradient>
              <linearGradient id="auctionHammerHandleGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fde047" />
                <stop offset="100%" stopColor="#854d0e" />
              </linearGradient>
            </defs>
            <rect
              x="49"
              y="42"
              width="12"
              height="58"
              rx="4"
              fill="url(#auctionHammerHandleGrad)"
              stroke="#422006"
              strokeWidth="2.5"
            />
            <rect
              x="20"
              y="14"
              width="70"
              height="30"
              rx="6"
              fill="url(#auctionHammerHeadGrad)"
              stroke="#422006"
              strokeWidth="2.5"
            />
            <rect
              x="13"
              y="11"
              width="10"
              height="36"
              rx="3"
              fill="#fef08a"
              stroke="#422006"
              strokeWidth="2"
            />
            <rect
              x="87"
              y="11"
              width="10"
              height="36"
              rx="3"
              fill="#fef08a"
              stroke="#422006"
              strokeWidth="2"
            />
          </svg>

          {/* Large Player PNG Cutout & Rotating Dashed Gold Ring (Styles 1 & 2) */}
          {activeStyle !== 'compact' && (
            <div className="auction-player-showcase">
              <div className="auction-gavel-ring" />
              <img
                key={`${activePlayer?.id || 'p'}-${photoSrc.length}-${photoSrc.slice(-24)}`}
                src={photoSrc}
                alt={playerName}
                loading="eager"
                decoding="sync"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.src !== DEFAULT_AUCTION_PLAYER_PHOTO) {
                    img.src = DEFAULT_AUCTION_PLAYER_PHOTO;
                  }
                }}
                className="auction-player-photo"
                style={{ transform: `scale(${photoScale})` }}
              />
            </div>
          )}

          {/* STYLE 1: VIDEO 3-PLATE TRAPEZOID BAR */}
          {activeStyle === 'three-plate' && (
            <div className="auction-three-plate-bar">
              <div className="auction-t-plate auction-plate-left">
                <div className="auction-t-inner">
                  <div className="auction-lbl-top">BASE POINTS</div>
                  <div className="auction-val-pts tabular-nums">{basePts} PTS</div>
                </div>
              </div>

              <div className="auction-t-plate auction-plate-center">
                <div className="auction-t-inner">
                  <div className="auction-player-title">{playerName}</div>
                  {isSoldState && (
                    <div
                      style={{
                        marginTop: '4px',
                        padding: '2px 12px',
                        borderRadius: '4px',
                        background: 'rgba(220, 38, 38, 0.92)',
                        border: '1px solid #ffd700',
                        fontSize: '12px',
                        fontWeight: 900,
                        letterSpacing: '1.1px',
                        color: '#ffd700',
                        textTransform: 'uppercase',
                        maxWidth: '280px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      SOLD TO {bannerTeam}
                    </div>
                  )}
                </div>
              </div>

              <div className="auction-t-plate auction-plate-right">
                <div className="auction-t-inner">
                  <div className="auction-lbl-top" style={{ color: '#ffd700' }}>
                    {isSoldState ? 'SOLD POINTS' : 'CURRENT POINTS'}
                  </div>
                  <div
                    className={`auction-val-pts tabular-nums ${
                      isBidFlashing ? 'is-bid-flash' : ''
                    }`}
                  >
                    {currPts} PTS
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STYLE 2: TWO-PLATE METALLIC CARD */}
          {activeStyle === 'two-plate' && (
            <div className="auction-two-plate-bar">
              <div className="auction-t-plate auction-two-left">
                <div className="auction-t-inner">
                  <div className="auction-lbl-top" style={{ color: '#ffd700' }}>
                    {isSoldState ? 'SOLD POINTS' : 'CURRENT POINTS'}
                  </div>
                  <div
                    className={`auction-val-pts tabular-nums ${
                      isBidFlashing ? 'is-bid-flash' : ''
                    }`}
                  >
                    {currPts} PTS
                  </div>
                </div>
              </div>

              <div className="auction-t-plate auction-two-right">
                <div className="auction-t-inner">
                  <div className="auction-player-title">{playerName}</div>
                  {isSoldState && (
                    <div
                      style={{
                        marginTop: '4px',
                        padding: '2px 12px',
                        borderRadius: '4px',
                        background: 'rgba(220, 38, 38, 0.92)',
                        border: '1px solid #ffd700',
                        fontSize: '12px',
                        fontWeight: 900,
                        letterSpacing: '1.1px',
                        color: '#ffd700',
                        textTransform: 'uppercase',
                        maxWidth: '300px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      SOLD TO {bannerTeam}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STYLE 3: COMPACT SINGLE-LINE STRIP */}
          {activeStyle === 'compact' && (
            <div className="auction-compact-strip-wrap">
              <div className="auction-compact-strip">
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '32px',
                      fontWeight: 900,
                      color: '#ffffff',
                      letterSpacing: '1.5px',
                      textTransform: 'uppercase',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {playerName}
                  </div>
                  {isSoldState && (
                    <div
                      style={{
                        padding: '4px 14px',
                        borderRadius: '6px',
                        background: 'linear-gradient(90deg, #b91c1c 0%, #ef4444 100%)',
                        border: '1.5px solid #ffd700',
                        fontSize: '16px',
                        fontWeight: 900,
                        letterSpacing: '1.2px',
                        color: '#ffd700',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      SOLD TO {bannerTeam}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexShrink: 0 }}>
                  <span className="auction-lbl-top" style={{ margin: 0 }}>
                    {isSoldState ? 'SOLD' : 'POINTS'}
                  </span>
                  <span
                    className={`tabular-nums ${isBidFlashing ? 'is-bid-flash' : ''}`}
                    style={{
                      fontSize: '36px',
                      fontWeight: 900,
                      color: '#ffd700',
                      transition: 'transform 0.2s ease',
                      transform: isBidFlashing ? 'scale(1.16)' : 'scale(1)',
                    }}
                  >
                    {currPts} PTS
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Video Red SOLD / Slate UNSOLD Wipe Banner */}
          <div
            className={`auction-sold-banner ${showBanner ? 'is-active' : ''} ${
              isUnsoldBanner ? 'is-unsold' : ''
            }`}
            style={
              activeStyle === 'compact'
                ? { height: '82px', width: '1080px', padding: '0 48px' }
                : undefined
            }
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '18px', minWidth: 0 }}>
              <div
                style={{
                  width: activeStyle === 'compact' ? '54px' : '64px',
                  height: activeStyle === 'compact' ? '54px' : '64px',
                  borderRadius: '50%',
                  background: 'rgba(0, 0, 0, 0.48)',
                  border: '2.5px solid #ffd700',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: '16px',
                  color: '#ffd700',
                  textAlign: 'center',
                  padding: '4px',
                  flexShrink: 0,
                  boxShadow: '0 0 18px rgba(255, 215, 0, 0.45)',
                }}
              >
                {bannerInitials}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <div
                  style={{
                    fontSize: activeStyle === 'compact' ? '14px' : '18px',
                    fontWeight: 700,
                    color: '#ffe4e6',
                    letterSpacing: '1.5px',
                    textTransform: 'uppercase',
                  }}
                >
                  {state.bannerState.playerName || playerName}
                </div>
                <div
                  style={{
                    fontSize: activeStyle === 'compact' ? '30px' : '38px',
                    fontWeight: 900,
                    color: '#ffffff',
                    letterSpacing: '2px',
                    textTransform: 'uppercase',
                    textShadow: '0 3px 12px rgba(0,0,0,0.75)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {isUnsoldBanner ? 'PLAYER UNSOLD' : `SOLD TO ${bannerTeam}`}
                </div>
              </div>
            </div>
            <div
              className="tabular-nums"
              style={{
                fontSize: activeStyle === 'compact' ? '36px' : '44px',
                fontWeight: 900,
                color: '#ffd700',
                letterSpacing: '1px',
                flexShrink: 0,
                marginLeft: '18px',
                textShadow: '0 3px 15px rgba(0,0,0,0.85)',
              }}
            >
              {state.bannerState.pts ?? currPts} PTS
            </div>
          </div>

          {/* Bottom Details & Branding Strip */}
          <div className="auction-bottom-strip-wrap">
            <div className="auction-bottom-strip">
              <div>
                <span style={{ fontWeight: 700, color: '#ffffff' }}>{role}</span>
              </div>
              <div
                style={{
                  width: '2px',
                  height: '22px',
                  background: 'linear-gradient(180deg, transparent, #8b95a8, transparent)',
                }}
              />
              <div style={{ color: '#cbd5e1' }}>
                AGE <span style={{ fontWeight: 700, color: '#ffffff', marginLeft: '4px' }}>{age}</span>
              </div>
              <div
                style={{
                  width: '2px',
                  height: '22px',
                  background: 'linear-gradient(180deg, transparent, #8b95a8, transparent)',
                }}
              />
              <div style={{ color: '#cbd5e1' }}>
                VILLAGE <span style={{ fontWeight: 700, color: '#ffffff', marginLeft: '4px' }}>{loc}</span>
              </div>
              <div
                style={{
                  width: '2px',
                  height: '22px',
                  background: 'linear-gradient(180deg, transparent, #8b95a8, transparent)',
                }}
              />
              {isSoldState ? (
                <div
                  style={{
                    color: '#ffd700',
                    fontWeight: 800,
                    letterSpacing: '1.2px',
                  }}
                >
                  SOLD TO: <span style={{ color: '#ffffff', fontWeight: 900 }}>{bannerTeam}</span>
                </div>
              ) : (
                <div style={{ color: '#cbd5e1' }}>{prevCat}</div>
              )}
              <div
                style={{
                  width: '2px',
                  height: '22px',
                  background: 'linear-gradient(180deg, transparent, #8b95a8, transparent)',
                }}
              />
              <div
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontSize: '16px',
                  fontWeight: 800,
                  letterSpacing: '0.8px',
                  color: '#ffd700',
                  textTransform: 'lowercase',
                }}
              >
                {state.brandText || 'starevent.live'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
