import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuctionBoardState,
  AuctionPlayer,
  AuctionStyleId,
  AuctionTeam,
  DEFAULT_AUCTION_PLAYER_PHOTO,
  DEFAULT_AUCTION_TEAM_COLORS,
  DEFAULT_AUCTION_TEAM_LOGO,
} from '../../types/auction';
import { useIndicTextAutoFix } from '../../lib/indicText';

interface AuctionScoreboardStageProps {
  state: AuctionBoardState;
  overrideStyle?: AuctionStyleId;
  stageBackground?: 'transparent' | 'arena' | 'checker';
  className?: string;
  onPlayerProfileClick?: (player: AuctionPlayer, idx: number) => void;
}

export function AuctionScoreboardStage({
  state,
  overrideStyle,
  stageBackground = 'transparent',
  className = '',
  onPlayerProfileClick,
}: AuctionScoreboardStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);

  const activeStyle: AuctionStyleId = overrideStyle ?? state.style;
  const activePlayerList = Array.isArray(state.players) ? state.players : [];
  const activePlayer = activePlayerList[state.activeIdx] ?? activePlayerList[0];
  const activeView = overrideStyle ? 'auction' : state.activeView || 'auction';
  const allCleared = !overrideStyle && Boolean(state.allCleared);
  const showTicker = !overrideStyle && !allCleared && state.tickerVisible !== false;
  useIndicTextAutoFix(containerRef, [state, activeStyle, activeView]);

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

  const safePlayers = useMemo(
    () => (Array.isArray(state.players) ? state.players : []),
    [state.players]
  );

  // Compute live team balances, sold lists & Top 5 Highest Bids
  const teamStatsList = useMemo(() => {
    const teams: AuctionTeam[] = Array.isArray(state.teams) ? state.teams : [];
    return teams.map((t, idx) => {
      const key = t.name.trim().toUpperCase();
      const bought = safePlayers.filter(
        (p) =>
          p.status === 'SOLD' &&
          (p.soldToTeamId === t.id || p.soldTo.trim().toUpperCase() === key)
      );
      const spent = bought.reduce((acc, p) => acc + (Number(p.currPts) || 0), 0);
      const remaining = t.pursePts > 0 ? Math.max(0, t.pursePts - spent) : 0;
      const isExhausted = t.pursePts > 0 && remaining <= 0;
      return {
        ...t,
        color:
          t.color ||
          DEFAULT_AUCTION_TEAM_COLORS[idx % DEFAULT_AUCTION_TEAM_COLORS.length],
        logo: t.logo || DEFAULT_AUCTION_TEAM_LOGO,
        bought,
        spent,
        remaining,
        isExhausted,
      };
    });
  }, [safePlayers, state.teams]);

  const soldPlayers = useMemo(
    () => safePlayers.filter((p) => p.status === 'SOLD'),
    [safePlayers]
  );

  const top5SoldPlayers = useMemo(() => {
    return [...soldPlayers]
      .sort((a, b) => (Number(b.currPts) || 0) - (Number(a.currPts) || 0))
      .slice(0, 5);
  }, [soldPlayers]);

  const selectedSquadTeam = useMemo(() => {
    if (teamStatsList.length === 0) return null;
    return (
      teamStatsList.find((t) => t.id === state.selectedSquadTeamId) ??
      teamStatsList[0]
    );
  }, [state.selectedSquadTeamId, teamStatsList]);

  const findTeamForPlayer = (soldTo: string, soldToTeamId?: string) => {
    const clean = String(soldTo || '').trim().toUpperCase();
    return (
      teamStatsList.find((t) => soldToTeamId && t.id === soldToTeamId) ||
      teamStatsList.find((t) => t.name.trim().toUpperCase() === clean) ||
      null
    );
  };

  const tickerText = useMemo(() => {
    if (soldPlayers.length === 0) {
      return `• NO PLAYERS SOLD YET — ${(state.brandText || 'STAR EVENT LIVE').toUpperCase()} AUCTION •`;
    }
    return soldPlayers
      .map(
        (p) =>
          `★ ${p.name} — SOLD TO ${p.soldTo || 'TEAM'} (${p.currPts} PTS)`
      )
      .join('    •    ');
  }, [soldPlayers, state.brandText]);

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
  const isUnsoldBanner =
    state.bannerState.status === 'UNSOLD' || activePlayer?.status === 'UNSOLD';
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
  const matchedSoldTeam = isSoldState
    ? findTeamForPlayer(bannerTeam, activePlayer?.soldToTeamId)
    : null;
  const soldAccentColor = matchedSoldTeam?.color || '#16a34a';

  const bannerInitials = isUnsoldBanner
    ? '—'
    : bannerTeam
        .split(/\s+/)
        .map((w) => w[0] || '')
        .join('')
        .slice(0, 3) || 'XI';

  // Live animation state for bid increments, hammer strikes, confetti & team purchases
  const prevBidRef = useRef<{ playerId: string; pts: number; nonce: number }>({
    playerId: activePlayer?.id || '',
    pts: currPts,
    nonce: state.bidFlashNonce || 0,
  });
  const [bidBurst, setBidBurst] = useState<{ key: number; delta: number } | null>(null);

  useEffect(() => {
    const prev = prevBidRef.current;
    const pid = activePlayer?.id || '';
    const nonce = state.bidFlashNonce || 0;
    const samePlayer = prev.playerId === pid;
    const ptsIncreased = samePlayer && currPts > prev.pts;
    const nonceBumped = nonce > prev.nonce;

    if (samePlayer && (ptsIncreased || nonceBumped) && currPts > 0) {
      const delta = ptsIncreased ? currPts - prev.pts : 0;
      const key = Date.now() + Math.random();
      setBidBurst({ key, delta });
      const timer = window.setTimeout(() => {
        setBidBurst((cur) => (cur?.key === key ? null : cur));
      }, 980);
      prevBidRef.current = { playerId: pid, pts: currPts, nonce };
      return () => window.clearTimeout(timer);
    }

    prevBidRef.current = { playerId: pid, pts: currPts, nonce };
  }, [activePlayer?.id, currPts, state.bidFlashNonce]);

  const prevStrikeNonceRef = useRef<number>(state.hammerStrikeNonce || 0);
  const [strikeKey, setStrikeKey] = useState<number>(0);
  const [isStriking, setIsStriking] = useState<boolean>(false);

  useEffect(() => {
    const nonce = state.hammerStrikeNonce || 0;
    if (nonce > prevStrikeNonceRef.current) {
      prevStrikeNonceRef.current = nonce;
      const nextKey = Date.now() + nonce;
      setStrikeKey(nextKey);
      setIsStriking(true);
      const timer = window.setTimeout(() => {
        setIsStriking(false);
      }, 1450);
      return () => window.clearTimeout(timer);
    }
    prevStrikeNonceRef.current = nonce;
  }, [state.hammerStrikeNonce]);

  const prevTeamCountsRef = useRef<Record<string, number>>({});
  const [flashedTeamId, setFlashedTeamId] = useState<{ id: string; key: number } | null>(null);

  useEffect(() => {
    const prev = prevTeamCountsRef.current;
    let newlyBoughtId: string | null = null;
    const nextCounts: Record<string, number> = {};
    for (const t of teamStatsList) {
      nextCounts[t.id] = t.bought.length;
      if (prev[t.id] !== undefined && t.bought.length > prev[t.id]) {
        newlyBoughtId = t.id;
      }
    }
    prevTeamCountsRef.current = nextCounts;
    if (newlyBoughtId) {
      const key = Date.now();
      setFlashedTeamId({ id: newlyBoughtId, key });
      const timer = window.setTimeout(() => {
        setFlashedTeamId((cur) => (cur?.key === key ? null : cur));
      }, 1050);
      return () => window.clearTimeout(timer);
    }
  }, [teamStatsList]);

  // Deterministic lightweight GPU confetti burst on SOLD hammer strike
  const confettiSpecs = useMemo(() => {
    const palette = ['#ffd700', '#fef08a', soldAccentColor, '#ffffff', '#f59e0b'];
    return Array.from({ length: 14 }, (_, i) => {
      const angle = ((i / 13) * 160 - 80) * (Math.PI / 180);
      const dist = 210 + (i % 3) * 135;
      const tx = Math.round(Math.sin(angle) * dist);
      const ty = Math.round(-Math.cos(angle) * (120 + (i % 4) * 32));
      const rot = (i % 2 === 0 ? 1 : -1) * (240 + (i % 4) * 95);
      return {
        id: i,
        color: palette[i % palette.length],
        tx: `${tx}px`,
        ty: `${ty}px`,
        rot: `${rot}deg`,
        delay: `${(i % 5) * 0.035}s`,
        w: i % 3 === 0 ? '16px' : '12px',
        h: i % 2 === 0 ? '8px' : '10px',
      };
    });
  }, [soldAccentColor]);

  const playerAnimKey = `${activePlayer?.id || 'p'}-${activeStyle}`;
  const showBidPop = Boolean(bidBurst);
  const showBidPulse = Boolean(bidBurst && !isStriking);
  const showStrikeFlash = isStriking && (state.redFlashMode === 'full-strike' || showBanner);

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
      className={`overlay-instant-render relative w-full aspect-video overflow-hidden flex items-center justify-center ${className}`}
    >
      <div
        className="auction-canvas-root shrink-0"
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        {/* Live Bid Pulse & Hammer Full-Strike Flash Backdrop */}
        {!overrideStyle && showBidPulse && (
          <div
            key={`bid-flash-${bidBurst?.key}`}
            className="auction-red-flash is-active auc-anim-bid-flash"
          />
        )}
        {!overrideStyle && showStrikeFlash && (
          <div
            key={`strike-flash-${strikeKey}`}
            className="auction-red-flash is-full-strike auc-anim-strike-flash"
          />
        )}

        {/* ================= VIEW 1: AUCTION STAGE + RIGHT TEAM BALANCE ================= */}
        {!allCleared && activeView === 'auction' && (
          <>
            {/* Right-Side 2-Column Team Balance Sidebar */}
            {!overrideStyle &&
              state.teamBalanceVisible !== false &&
              teamStatsList.length > 0 && (
                <div className="auc-right-teams-sidebar">
                  {teamStatsList.slice(0, 10).map((team, tIdx) => {
                    const isTeamJustBought = flashedTeamId?.id === team.id;
                    return (
                      <div
                        key={isTeamJustBought ? `${team.id}-${flashedTeamId.key}` : team.id}
                        className={`auc-sidebar-team-frame ${
                          isTeamJustBought ? 'auc-anim-team-buy' : 'auc-anim-team-in'
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${team.color} 0%, #090d16 140%)`,
                          animationDelay: isTeamJustBought ? '0ms' : `${tIdx * 45}ms`,
                        }}
                      >
                        <div className="auc-sidebar-team-logo">
                          <img
                            src={team.logo}
                            alt={team.name}
                            onError={(e) => {
                              if (e.currentTarget.src !== DEFAULT_AUCTION_TEAM_LOGO) {
                                e.currentTarget.src = DEFAULT_AUCTION_TEAM_LOGO;
                              }
                            }}
                          />
                        </div>
                        <div className="auc-sidebar-team-info">
                          <div className="auc-sidebar-team-name">{team.name}</div>
                          <div className="auc-sidebar-team-strip">
                            <span
                              className="auc-sidebar-team-purse tabular-nums"
                              style={team.isExhausted ? { color: '#fca5a5' } : undefined}
                            >
                              {team.pursePts > 0
                                ? team.isExhausted
                                  ? '0 LOCKED'
                                  : `${team.remaining}`
                                : `${team.spent} PTS`}
                            </span>
                            <span className="auc-sidebar-team-count">
                              {team.bought.length}P
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

            {/* Bottom-Docked Multi-Style Auction Lower-Third */}
            <div
              className={`auction-stage ${
                overrideStyle || state.boardVisible ? 'auc-anim-stage-enter' : 'is-hidden-board'
              } ${showTicker ? 'auc-stage-with-ticker' : ''}`}
            >
              {/* Yellow/Gold Auction Hammer */}
              <svg
                key={isStriking ? `hammer-${strikeKey}` : 'hammer-idle'}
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
                <div
                  className="auction-player-showcase"
                  onClick={
                    onPlayerProfileClick && activePlayer
                      ? () => onPlayerProfileClick(activePlayer, state.activeIdx)
                      : undefined
                  }
                  style={onPlayerProfileClick ? { cursor: 'pointer' } : undefined}
                  title={
                    onPlayerProfileClick
                      ? 'Click player profile for 1. Re-Auction · 2. Edit · 3. Delete'
                      : undefined
                  }
                >
                  <div className="auction-gavel-ring" />
                  {!overrideStyle && isStriking && (
                    <div
                      key={`shockwave-${strikeKey}`}
                      className="auc-anim-shockwave"
                    />
                  )}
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
                    className="auction-player-photo auc-anim-player-photo"
                    style={{ transform: `scale(${photoScale})` }}
                  />
                </div>
              )}

              {/* STYLE 1: 3-PLATE TRAPEZOID BAR */}
              {activeStyle === 'three-plate' && (
                <div key={playerAnimKey} className="auction-three-plate-bar">
                  <div className="auction-t-plate auction-plate-left auc-anim-plate-left">
                    <div className="auction-t-inner">
                      <div className="auction-lbl-top">BASE POINTS</div>
                      <div className="auction-val-pts tabular-nums">{basePts} PTS</div>
                    </div>
                  </div>

                  <div
                    className="auction-t-plate auction-plate-center auc-anim-plate-center"
                    style={
                      isSoldState
                        ? {
                            background: `linear-gradient(135deg, ${soldAccentColor} 0%, #090d16 145%)`,
                            boxShadow: `0 0 28px ${soldAccentColor}99`,
                          }
                        : undefined
                    }
                  >
                    <div className="auction-t-inner">
                      <div className="auction-player-title">{playerName}</div>
                      {isSoldState && (
                        <div
                          className="auc-name-sold-pop"
                          style={{
                            marginTop: '4px',
                            padding: '2px 14px',
                            borderRadius: '5px',
                            background: soldAccentColor,
                            border: '1.5px solid #ffffff',
                            fontSize: '13px',
                            fontWeight: 900,
                            letterSpacing: '1.1px',
                            color: '#ffffff',
                            textTransform: 'uppercase',
                            maxWidth: '300px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          SOLD TO {bannerTeam} • {currPts} PTS
                        </div>
                      )}
                      {!isSoldState && isUnsoldBanner && (
                        <div
                          className="auc-name-sold-pop"
                          style={{
                            marginTop: '4px',
                            padding: '2px 14px',
                            borderRadius: '5px',
                            background: '#dc2626',
                            border: '1px solid #fca5a5',
                            fontSize: '13px',
                            fontWeight: 900,
                            letterSpacing: '1.4px',
                            color: '#ffffff',
                            textTransform: 'uppercase',
                          }}
                        >
                          UNSOLD
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    key={showBidPop ? `r-plate-${bidBurst?.key}` : 'r-plate-idle'}
                    className={`auction-t-plate auction-plate-right ${
                      showBidPop ? 'auc-anim-bid-plate-glow' : 'auc-anim-plate-right'
                    }`}
                  >
                    <div className="auction-t-inner">
                      <div className="auction-lbl-top" style={{ color: '#ffd700' }}>
                        {isSoldState ? 'SOLD POINTS' : 'CURRENT POINTS'}
                      </div>
                      <div
                        key={showBidPop ? `pts-3p-${bidBurst?.key}` : 'pts-3p'}
                        className={`auction-val-pts tabular-nums ${
                          showBidPop ? 'is-bid-flash auc-anim-bid-pop' : ''
                        }`}
                      >
                        {currPts} PTS
                      </div>
                    </div>
                  </div>
                  {!overrideStyle && bidBurst && bidBurst.delta > 0 && (
                    <span
                      key={`delta-3p-${bidBurst.key}`}
                      className="auc-anim-bid-delta"
                      style={{ left: '84%', top: '-12px' }}
                    >
                      +{bidBurst.delta} PTS
                    </span>
                  )}
                </div>
              )}

              {/* STYLE 2: TWO-PLATE METALLIC CARD */}
              {activeStyle === 'two-plate' && (
                <div key={playerAnimKey} className="auction-two-plate-bar">
                  <div
                    key={showBidPop ? `2l-plate-${bidBurst?.key}` : '2l-plate-idle'}
                    className={`auction-t-plate auction-two-left ${
                      showBidPop ? 'auc-anim-bid-plate-glow' : 'auc-anim-plate-left'
                    }`}
                  >
                    <div className="auction-t-inner">
                      <div className="auction-lbl-top" style={{ color: '#ffd700' }}>
                        {isSoldState ? 'SOLD POINTS' : 'CURRENT POINTS'}
                      </div>
                      <div
                        key={showBidPop ? `pts-2p-${bidBurst?.key}` : 'pts-2p'}
                        className={`auction-val-pts tabular-nums ${
                          showBidPop ? 'is-bid-flash auc-anim-bid-pop' : ''
                        }`}
                      >
                        {currPts} PTS
                      </div>
                    </div>
                  </div>
                  {!overrideStyle && bidBurst && bidBurst.delta > 0 && (
                    <span
                      key={`delta-2p-${bidBurst.key}`}
                      className="auc-anim-bid-delta"
                      style={{ left: '24%', top: '-12px' }}
                    >
                      +{bidBurst.delta} PTS
                    </span>
                  )}

                  <div
                    className="auction-t-plate auction-two-right auc-anim-plate-right"
                    style={
                      isSoldState
                        ? {
                            background: `linear-gradient(135deg, ${soldAccentColor} 0%, #090d16 145%)`,
                            boxShadow: `0 0 28px ${soldAccentColor}99`,
                          }
                        : undefined
                    }
                  >
                    <div className="auction-t-inner">
                      <div className="auction-player-title">{playerName}</div>
                      {isSoldState && (
                        <div
                          className="auc-name-sold-pop"
                          style={{
                            marginTop: '4px',
                            padding: '2px 14px',
                            borderRadius: '5px',
                            background: soldAccentColor,
                            border: '1.5px solid #ffffff',
                            fontSize: '13px',
                            fontWeight: 900,
                            letterSpacing: '1.1px',
                            color: '#ffffff',
                            textTransform: 'uppercase',
                            maxWidth: '320px',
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
                <div
                  key={playerAnimKey}
                  className={`auction-compact-strip-wrap auc-anim-compact-in ${
                    showBidPop ? 'auc-anim-bid-plate-glow' : ''
                  }`}
                >
                  {!overrideStyle && bidBurst && bidBurst.delta > 0 && (
                    <span
                      key={`delta-cp-${bidBurst.key}`}
                      className="auc-anim-bid-delta"
                      style={{ left: '84%', top: '-14px' }}
                    >
                      +{bidBurst.delta} PTS
                    </span>
                  )}
                  <div className="auction-compact-strip">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '16px',
                        minWidth: 0,
                      }}
                    >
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
                            background: soldAccentColor,
                            border: '1.5px solid #ffffff',
                            fontSize: '16px',
                            fontWeight: 900,
                            letterSpacing: '1.2px',
                            color: '#ffffff',
                            textTransform: 'uppercase',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          SOLD TO {bannerTeam}
                        </div>
                      )}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: '10px',
                        flexShrink: 0,
                      }}
                    >
                      <span className="auction-lbl-top" style={{ margin: 0 }}>
                        {isSoldState ? 'SOLD' : 'POINTS'}
                      </span>
                      <span
                        key={showBidPop ? `pts-cp-${bidBurst?.key}` : 'pts-cp'}
                        className={`tabular-nums ${
                          showBidPop ? 'auc-anim-bid-pop' : ''
                        }`}
                        style={{
                          fontSize: '36px',
                          fontWeight: 900,
                          color: '#ffd700',
                          display: 'inline-block',
                        }}
                      >
                        {currPts} PTS
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Celebratory Gold + Team-Color Confetti Burst on SOLD Hammer Strike */}
              {!overrideStyle && isStriking && !isUnsoldBanner && (isSoldState || state.bannerState.status === 'SOLD') && (
                <div key={`confetti-${strikeKey}`} aria-hidden="true">
                  {confettiSpecs.map((c) => (
                    <span
                      key={c.id}
                      className="auc-confetti-particle"
                      style={
                        {
                          width: c.w,
                          height: c.h,
                          backgroundColor: c.color,
                          animationDelay: c.delay,
                          '--tx': c.tx,
                          '--ty': c.ty,
                          '--rot': c.rot,
                        } as CSSProperties
                      }
                    />
                  ))}
                </div>
              )}

              {/* Team-Colored SOLD / Slate UNSOLD Wipe Banner */}
              <div
                key={showBanner ? `banner-${state.bannerState.status}-${state.bannerState.playerName}-${strikeKey}` : 'banner-off'}
                className={`auction-sold-banner ${showBanner ? 'is-active' : ''} ${
                  isUnsoldBanner ? 'is-unsold' : ''
                }`}
                style={{
                  ...(activeStyle === 'compact'
                    ? { height: '82px', width: '1080px', padding: '0 48px' }
                    : {}),
                  ...(!isUnsoldBanner && matchedSoldTeam
                    ? {
                        background: `linear-gradient(90deg, #090d16 0%, ${soldAccentColor} 35%, ${soldAccentColor} 65%, #090d16 100%)`,
                      }
                    : {}),
                }}
              >
                {showBanner && <div className="auc-sold-sheen" aria-hidden="true" />}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '18px',
                    minWidth: 0,
                  }}
                >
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
                      overflow: 'hidden',
                      flexShrink: 0,
                      boxShadow: '0 0 18px rgba(255, 215, 0, 0.45)',
                    }}
                  >
                    {!isUnsoldBanner &&
                    matchedSoldTeam?.logo &&
                    matchedSoldTeam.logo !== DEFAULT_AUCTION_TEAM_LOGO ? (
                      <img
                        src={matchedSoldTeam.logo}
                        alt={bannerTeam}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      bannerInitials
                    )}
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
              <div
                key={`bottom-${playerAnimKey}`}
                className="auction-bottom-strip-wrap auc-anim-bottom-in"
              >
                <div className="auction-bottom-strip">
                  <div>
                    <span style={{ fontWeight: 700, color: '#ffffff' }}>{role}</span>
                  </div>
                  <div
                    style={{
                      width: '2px',
                      height: '22px',
                      background:
                        'linear-gradient(180deg, transparent, #8b95a8, transparent)',
                    }}
                  />
                  <div style={{ color: '#cbd5e1' }}>
                    AGE{' '}
                    <span style={{ fontWeight: 700, color: '#ffffff', marginLeft: '4px' }}>
                      {age}
                    </span>
                  </div>
                  <div
                    style={{
                      width: '2px',
                      height: '22px',
                      background:
                        'linear-gradient(180deg, transparent, #8b95a8, transparent)',
                    }}
                  />
                  <div style={{ color: '#cbd5e1' }}>
                    VILLAGE{' '}
                    <span style={{ fontWeight: 700, color: '#ffffff', marginLeft: '4px' }}>
                      {loc}
                    </span>
                  </div>
                  <div
                    style={{
                      width: '2px',
                      height: '22px',
                      background:
                        'linear-gradient(180deg, transparent, #8b95a8, transparent)',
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
                      SOLD TO:{' '}
                      <span style={{ color: '#ffffff', fontWeight: 900 }}>
                        {bannerTeam}
                      </span>
                    </div>
                  ) : (
                    <div style={{ color: '#cbd5e1' }}>{prevCat}</div>
                  )}
                  <div
                    style={{
                      width: '2px',
                      height: '22px',
                      background:
                        'linear-gradient(180deg, transparent, #8b95a8, transparent)',
                    }}
                  />
                  <div
                    style={{
                      fontFamily: "'Montserrat', 'Noto Sans Devanagari', 'Noto Sans Gujarati', sans-serif",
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
          </>
        )}

        {/* ================= VIEW 2: FULL-SCREEN PLAYER PROFILE ================= */}
        {!allCleared && activeView === 'profile' && (
          <div
            key={`profile-${activePlayer?.id || 'p'}`}
            className="auc-profile-layout"
            onClick={
              onPlayerProfileClick && activePlayer
                ? () => onPlayerProfileClick(activePlayer, state.activeIdx)
                : undefined
            }
            style={onPlayerProfileClick ? { cursor: 'pointer' } : undefined}
            title={
              onPlayerProfileClick
                ? 'Click player profile for 1. Re-Auction · 2. Edit · 3. Delete'
                : undefined
            }
          >
            <div className="auc-profile-left">
              <img
                src={photoSrc}
                alt={playerName}
                onError={(e) => {
                  if (e.currentTarget.src !== DEFAULT_AUCTION_PLAYER_PHOTO) {
                    e.currentTarget.src = DEFAULT_AUCTION_PLAYER_PHOTO;
                  }
                }}
              />
            </div>
            <div className="auc-profile-right">
              <div className="auc-profile-header-title">PLAYER PROFILE</div>
              <div className="auc-profile-big-name">{playerName}</div>
              <div className="auc-profile-village">{loc}</div>
              <div className="auc-profile-role-pill">{role}</div>
              <div className="auc-profile-bids-row">
                <div>
                  <div className="auc-profile-bid-label">BASE PRIZE</div>
                  <div className="auc-profile-bid-val tabular-nums">{basePts}</div>
                </div>
                <div>
                  <div className="auc-profile-bid-label">
                    {isSoldState ? 'SOLD BID' : 'CURRENT BID'}
                  </div>
                  <div className="auc-profile-bid-val tabular-nums">{currPts}</div>
                </div>
              </div>
              {isSoldState && (
                <div
                  className="auc-name-sold-pop"
                  style={{
                    marginTop: '26px',
                    padding: '10px 28px',
                    borderRadius: '10px',
                    background: soldAccentColor,
                    border: '2px solid #ffffff',
                    fontFamily: "'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', sans-serif",
                    fontSize: '30px',
                    fontWeight: 700,
                    letterSpacing: '1.6px',
                    color: '#ffffff',
                    textTransform: 'uppercase',
                  }}
                >
                  SOLD TO {bannerTeam} • {currPts} PTS
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= VIEW 3: TEAM SQUAD 3x5 GRID (TOP 15) ================= */}
        {!allCleared && activeView === 'squad' && (
          <div
            key={`squad-${selectedSquadTeam?.id || 'empty'}`}
            className="auc-squad-container"
          >
            <div
              className="auc-squad-banner auc-anim-squad-banner"
              style={{
                background: selectedSquadTeam
                  ? `linear-gradient(135deg, ${selectedSquadTeam.color} 0%, #090d16 140%)`
                  : 'linear-gradient(135deg, #1d4ed8 0%, #090d16 140%)',
              }}
            >
              <div className="auc-squad-banner-logo">
                <img
                  src={selectedSquadTeam?.logo || DEFAULT_AUCTION_TEAM_LOGO}
                  alt={selectedSquadTeam?.name || 'TEAM'}
                />
              </div>
              <span>
                {selectedSquadTeam
                  ? `${selectedSquadTeam.name} SQUAD (${selectedSquadTeam.bought.length}/15)`
                  : 'ADD AUCTION TEAMS TO VIEW SQUAD GRID'}
              </span>
            </div>

            <div className="auc-squad-3x5-grid">
              {Array.from({ length: 15 }, (_, slotIdx) => {
                const player = selectedSquadTeam?.bought[slotIdx];
                const slotColor = selectedSquadTeam?.color || '#1d4ed8';
                return (
                  <div
                    key={slotIdx}
                    className="auc-anim-squad-slot"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      animationDelay: `${60 + slotIdx * 28}ms`,
                    }}
                  >
                    <div
                      className="auc-squad-slot-top"
                      style={{
                        background: player
                          ? `linear-gradient(135deg, ${slotColor} 0%, #090d16 155%)`
                          : 'linear-gradient(135deg, #1e293b 0%, #0b0f19 100%)',
                        opacity: player ? 1 : 0.55,
                      }}
                    >
                      <span>
                        {player
                          ? `${slotIdx + 1}. ${player.name}`
                          : `SLOT ${slotIdx + 1}`}
                      </span>
                    </div>
                    <div className="auc-squad-slot-bottom">
                      <span>
                        {player
                          ? `${player.currPts} PTS · ${player.role}`
                          : 'AVAILABLE'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= VIEW 4: TOP 5 HIGHEST BIDS ================= */}
        {!allCleared && activeView === 'top5' && (
          <div
            className={`auc-top5-container ${
              state.top5Mode === 'full' ? 'mode-full' : 'mode-lower'
            }`}
          >
            <div className="auc-top5-panel-box">
              <div className="auc-top5-header">TOP 5 HIGHEST BIDS</div>
              <div className="auc-top5-list">
                {top5SoldPlayers.length === 0 ? (
                  <div
                    style={{
                      padding: state.top5Mode === 'full' ? '40px' : '16px',
                      textAlign: 'center',
                      color: '#cbd5e1',
                      fontWeight: 800,
                      fontSize: state.top5Mode === 'full' ? '26px' : '14px',
                    }}
                  >
                    NO PLAYERS SOLD YET
                  </div>
                ) : (
                  top5SoldPlayers.map((p, idx) => {
                    const team = findTeamForPlayer(p.soldTo, p.soldToTeamId);
                    const rowColor =
                      team?.color ||
                      DEFAULT_AUCTION_TEAM_COLORS[
                        idx % DEFAULT_AUCTION_TEAM_COLORS.length
                      ];
                    return (
                      <div
                        key={p.id}
                        className="auc-top5-row"
                        style={{
                          background: `linear-gradient(110deg, ${rowColor} 0%, #090d16 145%)`,
                          animationDelay: `${idx * 75}ms`,
                        }}
                      >
                        <div className="auc-top5-team-logo">
                          <img
                            src={team?.logo || DEFAULT_AUCTION_TEAM_LOGO}
                            alt={p.soldTo || 'TEAM'}
                          />
                        </div>
                        <div className="auc-top5-player-pic">
                          <img
                            src={p.photo || DEFAULT_AUCTION_PLAYER_PHOTO}
                            alt={p.name}
                          />
                        </div>
                        <div style={{ flex: 1, minWidth: 0, paddingRight: '12px' }}>
                          <div
                            className="auc-top5-player-name"
                            style={{
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            #{idx + 1} {p.name}
                          </div>
                          <div className="auc-top5-team-sub">
                            {p.soldTo || 'TEAM'}
                          </div>
                        </div>
                        <div className="auc-top5-price tabular-nums">
                          {p.currPts}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= BOTTOM "PLAYERS SOLD" TICKER BAR ================= */}
        {showTicker && (
          <div className="auc-sold-ticker-bar">
            <div className="auc-ticker-badge">PLAYERS SOLD</div>
            <div className="auc-ticker-track-wrapper">
              <div className="auc-ticker-marquee">{tickerText}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
