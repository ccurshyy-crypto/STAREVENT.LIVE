import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AuctionBroadcastScreen,
  AuctionRoomState,
} from '../../types/auctionSystem';
import {
  DEFAULT_PLAYER_SILHOUETTE,
  DEFAULT_TEAM_CREST,
  STAR_EVENT_DEFAULT_LOGO,
  computeAllTeamMetrics,
  computeAuctionStats,
  formatPoints,
} from '../../lib/auctionPointsEngine';

interface AuctionBroadcastStageProps {
  state: AuctionRoomState;
  screen: AuctionBroadcastScreen;
  /** Optional scale override; defaults to fitting parent viewport cleanly */
  fitMode?: 'contain' | 'cover';
  /** If true, renders subtle dark studio backdrop (used inside controller previews only) */
  previewBg?: boolean;
}

const CONFETTI_PIECES = Array.from({ length: 34 }, (_, i) => ({
  id: i,
  left: `${(i * 2.95) % 100}%`,
  delay: `${(i % 9) * 0.09}s`,
  duration: `${2.2 + (i % 5) * 0.35}s`,
  color: i % 3 === 0 ? '#facc15' : i % 3 === 1 ? '#dc2626' : '#fef3c7',
  size: `${10 + (i % 4) * 4}px`,
  rotate: `${(i * 47) % 360}deg`,
}));

export function AuctionBroadcastStage({
  state,
  screen,
  previewBg = false,
}: AuctionBroadcastStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [bidDeltaBadge, setBidDeltaBadge] = useState<number | null>(null);
  const [bidPulseKey, setBidPulseKey] = useState(0);
  const [soldCelebrationKey, setSoldCelebrationKey] = useState(0);

  const prevBidNonceRef = useRef(state.bid.bidFlashNonce);
  const prevHammerNonceRef = useRef(state.bid.hammerStrikeNonce);

  // Smooth 1920x1080 auto-scale (zero scrollbars, zero clipping in OBS/vMix)
  useEffect(() => {
    const updateScale = () => {
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth || window.innerWidth;
      const h = el.clientHeight || window.innerHeight;
      setScale(Math.min(w / 1920, h / 1080));
    };
    updateScale();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScale) : null;
    if (ro && containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', updateScale);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, []);

  // Trigger bid pop + floating +DELTA PTS animation
  useEffect(() => {
    if (state.bid.bidFlashNonce !== prevBidNonceRef.current) {
      prevBidNonceRef.current = state.bid.bidFlashNonce;
      const delta = Math.max(0, (state.bid.currentBid || 0) - (state.bid.previousBid || 0));
      setBidPulseKey((k) => k + 1);
      if (delta > 0) {
        setBidDeltaBadge(delta);
        const t = window.setTimeout(() => setBidDeltaBadge(null), 1700);
        return () => window.clearTimeout(t);
      }
    }
  }, [state.bid.bidFlashNonce, state.bid.currentBid, state.bid.previousBid]);

  // Trigger hammer / SOLD / UNSOLD shockwave animation
  useEffect(() => {
    if (state.bid.hammerStrikeNonce !== prevHammerNonceRef.current) {
      prevHammerNonceRef.current = state.bid.hammerStrikeNonce;
      setSoldCelebrationKey((k) => k + 1);
    }
  }, [state.bid.hammerStrikeNonce]);

  const activePlayer = useMemo(() => {
    return (
      state.players.find((p) => p.id === state.activePlayerId) ||
      state.players.find((p) => p.status === 'live') ||
      state.players[0] ||
      null
    );
  }, [state.activePlayerId, state.players]);

  const teamMetrics = useMemo(
    () => computeAllTeamMetrics(state.teams, state.players),
    [state.teams, state.players]
  );

  const stats = useMemo(
    () => computeAuctionStats(state.teams, state.players),
    [state.teams, state.players]
  );

  const highestBidderTeam = useMemo(
    () =>
      state.teams.find((t) => t.id === state.bid.highestBidderTeamId) ||
      (activePlayer?.soldToTeamId
        ? state.teams.find((t) => t.id === activePlayer.soldToTeamId)
        : undefined) ||
      null,
    [activePlayer?.soldToTeamId, state.bid.highestBidderTeamId, state.teams]
  );

  const squadTeamMetric = useMemo(() => {
    return (
      teamMetrics.find((m) => m.team.id === state.selectedSquadTeamId) ||
      teamMetrics[0] ||
      null
    );
  }, [state.selectedSquadTeamId, teamMetrics]);

  const showLiveTeamLogo = state.tv?.showTeamLogo !== false;
  const showSponsor = state.tv?.showSponsor !== false;
  const brandLogo = state.tournament.logo || STAR_EVENT_DEFAULT_LOGO;

  const isPlayerSold =
    screen === 'sold' ||
    (screen === 'live' && activePlayer?.status === 'sold') ||
    (screen === 'live' && state.bid.lastEventType === 'sold');
  const isPlayerUnsold =
    screen === 'unsold' ||
    (screen === 'live' && activePlayer?.status === 'unsold') ||
    (screen === 'live' && state.bid.lastEventType === 'unsold');

  const currentBidDisplay =
    activePlayer?.status === 'sold'
      ? activePlayer.soldPoints
      : state.bid.currentBid > 0
      ? state.bid.currentBid
      : activePlayer?.customBasePoints || 0;

  return (
    <div
      ref={containerRef}
      className={`auc-sys-stage-root relative w-full h-full overflow-hidden select-none ${
        previewBg ? 'bg-[#090406]' : 'bg-transparent'
      }`}
    >
      <div
        className="auc-sys-canvas origin-top-left absolute left-1/2 top-1/2"
        style={{
          width: 1920,
          height: 1080,
          transform: `translate(-50%, -50%) scale(${scale})`,
          background: 'transparent',
        }}
      >
        {/* Top subtle broadcast brand bug (shown on live / intro / bid / lists) */}
        {state.broadcastOverlayVisible && screen !== 'sold' && screen !== 'unsold' && (
          <div className="auc-sys-enter-top absolute top-8 left-12 right-12 flex items-center justify-between pointer-events-none z-20">
            <div className="flex items-center gap-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#090506]/95 via-[#1c090d]/95 to-[#090506]/90 border-l-4 border-[#f59e0b] shadow-[0_12px_36px_rgba(0,0,0,0.7)]">
              <img
                src={brandLogo}
                alt="Star Event Live"
                className="w-12 h-12 rounded-lg object-contain bg-black/60 border border-[#f59e0b]/60 p-1"
              />
              <div>
                <div className="text-[13px] font-black tracking-[0.28em] text-[#facc15] uppercase">
                  STAR EVENT LIVE
                </div>
                <div className="text-[22px] font-black tracking-wide text-white uppercase leading-tight">
                  {state.tournament.name}
                </div>
              </div>
              <div className="ml-4 pl-4 border-l border-[#f59e0b]/35 text-[14px] font-extrabold tracking-[0.2em] text-red-400 uppercase">
                {state.tournament.season}
              </div>
            </div>

            {showSponsor && (state.tournament.sponsorLogo || state.tournament.sponsorName) && (
              <div className="flex items-center gap-3 px-5 py-2 rounded-xl bg-[#090506]/92 border border-[#f59e0b]/45 shadow-[0_10px_28px_rgba(0,0,0,0.65)]">
                <div className="text-right">
                  <div className="text-[11px] font-bold tracking-[0.22em] text-[#fbbf24] uppercase">
                    SPONSOR
                  </div>
                  <div className="text-[17px] font-black text-white uppercase">
                    {state.tournament.sponsorName || 'OFFICIAL PARTNER'}
                  </div>
                </div>
                {state.tournament.sponsorLogo && (
                  <img
                    src={state.tournament.sponsorLogo}
                    alt="Sponsor"
                    className="h-11 max-w-[140px] object-contain rounded bg-white/95 p-1"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== 1. MAIN AUCTION OVERLAY ==================== */}
        {screen === 'live' && activePlayer && (
          <div className="absolute inset-x-12 bottom-10 z-10 auc-sys-enter-bottom">
            <div className="relative flex items-stretch rounded-2xl overflow-hidden border-2 border-[#f59e0b]/85 shadow-[0_24px_80px_rgba(0,0,0,0.9)] bg-gradient-to-r from-[#070405] via-[#1c070b] to-[#0a0506]">
              {/* Animated gold top edge sheen */}
              <div className="auc-sys-sheen pointer-events-none" />

              {/* Left Player Cutout Frame */}
              <div className="relative w-[330px] h-[300px] shrink-0 bg-gradient-to-b from-[#2b0c12] to-[#090406] border-r-2 border-[#f59e0b]/60 overflow-hidden">
                <img
                  src={activePlayer.photo || DEFAULT_PLAYER_SILHOUETTE}
                  alt={activePlayer.name}
                  className="w-full h-full object-cover object-top auc-sys-photo-rise"
                />
                <div className="absolute top-3 left-3 px-3 py-1 rounded bg-[#dc2626] border border-[#fde047] text-white font-black text-[18px] tracking-widest">
                  #{activePlayer.number || '01'}
                </div>
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black via-black/80 to-transparent px-4 py-2 text-[14px] font-black tracking-[0.2em] text-[#fde047] uppercase text-center">
                  {activePlayer.category || 'CRICKETER'}
                </div>
              </div>

              {/* Center Player Details & Base Points */}
              <div className="flex-1 flex flex-col justify-between px-9 py-6">
                <div>
                  <div className="flex items-center gap-3 mb-1">
                    <span className="px-3 py-0.5 rounded bg-red-600/90 text-[14px] font-black tracking-[0.24em] text-white uppercase">
                      LIVE AUCTION
                    </span>
                    <span className="text-[15px] font-bold tracking-[0.18em] text-[#fbbf24] uppercase">
                      {state.tournament.auctionId}
                    </span>
                  </div>
                  <h1 className="text-[64px] font-black text-white uppercase tracking-tight leading-[1.02] drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] truncate">
                    {activePlayer.name}
                  </h1>
                  <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-[22px] font-bold text-amber-100/90 uppercase">
                    <span>{activePlayer.stats || 'FEATURED PLAYER'}</span>
                    {activePlayer.city && <span className="text-red-400">• {activePlayer.city}</span>}
                    {activePlayer.age && <span className="text-amber-300">• AGE {activePlayer.age}</span>}
                  </div>
                </div>

                {/* Base Points & Bid Stats Strip */}
                <div className="flex items-center gap-8 pt-4 border-t border-[#f59e0b]/30">
                  <div>
                    <div className="text-[14px] font-black tracking-[0.22em] text-[#fbbf24] uppercase">
                      BASE POINTS
                    </div>
                    <div className="text-[38px] font-black text-white tabular-nums leading-none mt-1">
                      {formatPoints(activePlayer.customBasePoints)}
                    </div>
                  </div>
                  <div className="h-12 w-px bg-[#f59e0b]/35" />
                  <div>
                    <div className="text-[14px] font-black tracking-[0.22em] text-red-400 uppercase">
                      BID INCREMENT
                    </div>
                    <div className="text-[38px] font-black text-amber-200 tabular-nums leading-none mt-1">
                      +{formatPoints(state.bid.customIncrement)}
                    </div>
                  </div>
                  {highestBidderTeam && (
                    <>
                      <div className="h-12 w-px bg-[#f59e0b]/35" />
                      <div className="flex items-center gap-3">
                        {showLiveTeamLogo && (
                          <img
                            src={highestBidderTeam.logo || DEFAULT_TEAM_CREST}
                            alt={highestBidderTeam.name}
                            className="w-16 h-16 rounded-xl object-contain bg-black/70 border-2 border-[#facc15] p-1"
                          />
                        )}
                        <div>
                          <div className="text-[13px] font-black tracking-[0.2em] text-[#facc15] uppercase">
                            {isPlayerSold ? 'SOLD TO' : 'HIGHEST BIDDER'}
                          </div>
                          <div className="text-[32px] font-black text-white uppercase leading-tight truncate max-w-[340px]">
                            {highestBidderTeam.name}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Right Current Bid Mega Counter */}
              <div
                key={`bid-${bidPulseKey}`}
                className="relative w-[430px] shrink-0 flex flex-col items-center justify-center px-8 py-6 bg-gradient-to-br from-[#7f1d1d] via-[#b91c1c] to-[#450a0a] border-l-4 border-[#facc15] auc-sys-bid-pop"
              >
                {bidDeltaBadge !== null && (
                  <div className="auc-sys-delta-float absolute -top-9 right-8 px-4 py-1 rounded-full bg-[#facc15] text-black font-black text-[26px] shadow-[0_6px_24px_rgba(250,204,21,0.7)]">
                    +{formatPoints(bidDeltaBadge)} PTS
                  </div>
                )}
                <div className="text-[19px] font-black tracking-[0.28em] text-[#fde047] uppercase">
                  {isPlayerSold ? 'SOLD POINTS' : 'CURRENT BID'}
                </div>
                <div className="mt-2 text-[94px] font-black text-white tabular-nums leading-none drop-shadow-[0_6px_20px_rgba(0,0,0,0.8)]">
                  {formatPoints(currentBidDisplay)}
                </div>
                <div className="mt-2 text-[22px] font-black tracking-[0.28em] text-amber-200 uppercase">
                  POINTS
                </div>
              </div>

              {/* Mini stamp overlay if SOLD/UNSOLD triggered on live view */}
              {isPlayerSold && (
                <div
                  key={`sold-stamp-${soldCelebrationKey}`}
                  className="auc-sys-stamp-slam absolute inset-0 bg-black/55 flex items-center justify-center z-30 pointer-events-none"
                >
                  <div className="px-16 py-5 rounded-2xl border-4 border-[#facc15] bg-gradient-to-r from-[#991b1b] via-[#dc2626] to-[#991b1b] shadow-[0_0_90px_rgba(250,204,21,0.75)] -rotate-3">
                    <div className="text-[88px] font-black tracking-[0.22em] text-[#fde047] leading-none">
                      SOLD!
                    </div>
                  </div>
                </div>
              )}
              {isPlayerUnsold && (
                <div
                  key={`unsold-stamp-${soldCelebrationKey}`}
                  className="auc-sys-stamp-slam absolute inset-0 bg-black/65 flex items-center justify-center z-30 pointer-events-none"
                >
                  <div className="px-16 py-5 rounded-2xl border-4 border-red-500 bg-black/95 shadow-[0_0_80px_rgba(220,38,38,0.65)] rotate-3">
                    <div className="text-[82px] font-black tracking-[0.22em] text-red-500 leading-none">
                      UNSOLD
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 2. PLAYER INTRODUCTION ==================== */}
        {screen === 'intro' && activePlayer && (
          <div className="absolute inset-x-20 bottom-16 flex items-end justify-between gap-10 auc-sys-enter-bottom">
            <div className="relative w-[480px] h-[640px] rounded-3xl overflow-hidden border-4 border-[#f59e0b] bg-gradient-to-b from-[#2b0c12] to-[#080406] shadow-[0_28px_90px_rgba(0,0,0,0.9)]">
              <img
                src={activePlayer.photo || DEFAULT_PLAYER_SILHOUETTE}
                alt={activePlayer.name}
                className="w-full h-full object-cover object-top auc-sys-photo-rise"
              />
              <div className="absolute top-6 left-6 px-5 py-2 rounded-xl bg-[#dc2626] border-2 border-[#fde047] text-[30px] font-black text-white">
                #{activePlayer.number || '01'}
              </div>
            </div>
            <div className="flex-1 rounded-3xl p-12 border-2 border-[#f59e0b]/85 bg-gradient-to-r from-[#090406]/95 via-[#22080d]/95 to-[#090406]/90 shadow-[0_24px_80px_rgba(0,0,0,0.9)]">
              <div className="inline-block px-5 py-1.5 rounded bg-red-600 text-[18px] font-black tracking-[0.28em] text-white uppercase mb-4">
                PLAYER INTRODUCTION
              </div>
              <h1 className="text-[84px] font-black text-white uppercase leading-[1.02] tracking-tight">
                {activePlayer.name}
              </h1>
              <div className="mt-4 text-[34px] font-extrabold text-[#facc15] uppercase tracking-wider">
                {activePlayer.category} {activePlayer.city ? `• ${activePlayer.city}` : ''}
              </div>
              <div className="mt-6 p-6 rounded-2xl bg-black/55 border border-[#f59e0b]/35 text-[28px] font-bold text-amber-100 uppercase">
                {activePlayer.stats || 'READY FOR LIVE BIDDING'}
              </div>
              <div className="mt-8 flex items-center gap-10">
                <div className="px-8 py-4 rounded-2xl bg-gradient-to-r from-[#991b1b] to-[#dc2626] border-2 border-[#facc15]">
                  <div className="text-[16px] font-black tracking-[0.26em] text-[#fde047] uppercase">
                    BASE POINTS
                  </div>
                  <div className="text-[58px] font-black text-white tabular-nums leading-tight">
                    {formatPoints(activePlayer.customBasePoints)}
                  </div>
                </div>
                {activePlayer.previousTeam && (
                  <div>
                    <div className="text-[16px] font-bold tracking-[0.22em] text-amber-300 uppercase">
                      PREVIOUS TEAM
                    </div>
                    <div className="text-[36px] font-black text-white uppercase">
                      {activePlayer.previousTeam}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== 3. LIVE BIDDING FOCUS ==================== */}
        {screen === 'bid' && activePlayer && (
          <div className="absolute inset-x-28 bottom-14 auc-sys-enter-bottom">
            <div className="rounded-3xl overflow-hidden border-4 border-[#facc15] bg-gradient-to-r from-[#070405]/95 via-[#24070c]/95 to-[#070405]/95 shadow-[0_26px_90px_rgba(0,0,0,0.92)] flex items-center">
              <div className="flex-1 px-12 py-8">
                <div className="text-[18px] font-black tracking-[0.28em] text-red-400 uppercase">
                  LIVE BIDDING • #{activePlayer.number || '01'}
                </div>
                <div className="text-[56px] font-black text-white uppercase leading-tight truncate">
                  {activePlayer.name}
                </div>
                <div className="mt-3 flex items-center gap-5">
                  {highestBidderTeam && showLiveTeamLogo && (
                    <img
                      src={highestBidderTeam.logo || DEFAULT_TEAM_CREST}
                      alt={highestBidderTeam.name}
                      className="w-16 h-16 rounded-xl object-contain border-2 border-[#facc15] bg-black p-1"
                    />
                  )}
                  <div className="text-[34px] font-black text-[#fde047] uppercase">
                    {highestBidderTeam ? highestBidderTeam.name : 'WAITING FOR OPENING BID'}
                  </div>
                </div>
              </div>
              <div
                key={`bidfocus-${bidPulseKey}`}
                className="relative px-14 py-9 bg-gradient-to-br from-[#dc2626] via-[#991b1b] to-[#450a0a] border-l-4 border-[#facc15] text-center min-w-[460px] auc-sys-bid-pop"
              >
                {bidDeltaBadge !== null && (
                  <div className="auc-sys-delta-float absolute -top-8 left-1/2 -translate-x-1/2 px-5 py-1 rounded-full bg-[#facc15] text-black font-black text-[26px]">
                    +{formatPoints(bidDeltaBadge)} PTS
                  </div>
                )}
                <div className="text-[20px] font-black tracking-[0.28em] text-[#fde047] uppercase">
                  CURRENT BID
                </div>
                <div className="text-[106px] font-black text-white tabular-nums leading-none mt-1">
                  {formatPoints(currentBidDisplay)}
                </div>
                <div className="text-[22px] font-black tracking-[0.26em] text-amber-200 uppercase">
                  POINTS
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 4. PLAYER SOLD ANIMATION ==================== */}
        {screen === 'sold' && (
          <div
            key={`sold-full-${soldCelebrationKey}`}
            className="absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            {/* Confetti burst */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {CONFETTI_PIECES.map((c) => (
                <span
                  key={c.id}
                  className="auc-sys-confetti absolute -top-8 rounded-sm"
                  style={{
                    left: c.left,
                    width: c.size,
                    height: c.size,
                    background: c.color,
                    animationDelay: c.delay,
                    animationDuration: c.duration,
                    transform: `rotate(${c.rotate})`,
                  }}
                />
              ))}
            </div>
            <div className="auc-sys-stamp-slam relative w-[1440px] rounded-[36px] overflow-hidden border-[6px] border-[#facc15] bg-gradient-to-br from-[#0b0406]/96 via-[#2a070d]/96 to-[#090406]/96 shadow-[0_0_120px_rgba(250,204,21,0.55)] p-14 flex items-center gap-12">
              <div className="auc-sys-sheen pointer-events-none" />
              <div className="w-[360px] h-[440px] rounded-3xl overflow-hidden border-4 border-[#facc15] shrink-0 bg-black">
                <img
                  src={activePlayer?.photo || DEFAULT_PLAYER_SILHOUETTE}
                  alt={activePlayer?.name || 'Sold Player'}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="flex-1 text-center">
                <div className="inline-block px-10 py-2 rounded-xl bg-gradient-to-r from-[#dc2626] via-[#f59e0b] to-[#dc2626] text-[42px] font-black tracking-[0.3em] text-black uppercase mb-4 shadow-lg">
                  ★ SOLD ★
                </div>
                <div className="text-[74px] font-black text-white uppercase leading-tight truncate">
                  {state.bid.lastEventPlayerName || activePlayer?.name || 'PLAYER'}
                </div>
                <div className="mt-5 flex items-center justify-center gap-5">
                  {highestBidderTeam && showLiveTeamLogo && (
                    <img
                      src={highestBidderTeam.logo || DEFAULT_TEAM_CREST}
                      alt={highestBidderTeam.name}
                      className="w-24 h-24 rounded-2xl object-contain bg-black border-2 border-[#facc15] p-1.5"
                    />
                  )}
                  <div className="text-left">
                    <div className="text-[18px] font-black tracking-[0.26em] text-[#fde047] uppercase">
                      WINNING TEAM
                    </div>
                    <div className="text-[48px] font-black text-white uppercase leading-none">
                      {state.bid.lastEventTeamName ||
                        activePlayer?.soldToTeamName ||
                        highestBidderTeam?.name ||
                        '—'}
                    </div>
                  </div>
                </div>
                <div className="mt-8 inline-flex items-baseline gap-4 px-12 py-4 rounded-2xl bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#7f1d1d] border-4 border-[#fde047]">
                  <span className="text-[22px] font-black tracking-[0.24em] text-[#fde047] uppercase">
                    SOLD POINTS
                  </span>
                  <span className="text-[84px] font-black text-white tabular-nums leading-none">
                    {formatPoints(
                      state.bid.lastEventPoints ||
                        activePlayer?.soldPoints ||
                        currentBidDisplay
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 5. PLAYER UNSOLD ANIMATION ==================== */}
        {screen === 'unsold' && (
          <div
            key={`unsold-full-${soldCelebrationKey}`}
            className="absolute inset-0 flex items-center justify-center"
          >
            <div className="auc-sys-stamp-slam relative w-[1240px] rounded-[36px] border-[6px] border-red-600 bg-gradient-to-br from-[#0a0406]/96 via-[#1e060a]/96 to-black/96 shadow-[0_0_120px_rgba(220,38,38,0.6)] p-14 flex items-center gap-12">
              <div className="w-[320px] h-[380px] rounded-3xl overflow-hidden border-4 border-red-600 shrink-0 grayscale contrast-125 bg-black">
                <img
                  src={activePlayer?.photo || DEFAULT_PLAYER_SILHOUETTE}
                  alt={activePlayer?.name || 'Unsold Player'}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="flex-1 text-center">
                <div className="inline-block px-12 py-3 rounded-xl bg-red-600 text-[68px] font-black tracking-[0.26em] text-white uppercase shadow-[0_0_40px_rgba(220,38,38,0.7)]">
                  UNSOLD
                </div>
                <div className="mt-6 text-[68px] font-black text-white uppercase leading-tight truncate">
                  {state.bid.lastEventPlayerName || activePlayer?.name || 'PLAYER'}
                </div>
                <div className="mt-3 text-[28px] font-bold text-amber-200 uppercase tracking-widest">
                  BASE POINTS: {formatPoints(activePlayer?.customBasePoints || 0)}
                </div>
                <div className="mt-4 text-[20px] font-bold tracking-[0.22em] text-red-300 uppercase">
                  NO POINTS DEDUCTED
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 6. TEAM PURSE ==================== */}
        {screen === 'purse' && (
          <div className="absolute inset-x-12 top-32 bottom-10 rounded-3xl p-10 bg-gradient-to-b from-[#090406]/95 to-[#16060a]/95 border-2 border-[#f59e0b]/80 shadow-[0_24px_80px_rgba(0,0,0,0.9)] flex flex-col auc-sys-enter-bottom">
            <BroadcastPanelTitle title="TEAM POINTS PURSE" subtitle="LIVE REMAINING & USED POINTS" />
            <div className="grid grid-cols-2 gap-4 mt-6 overflow-hidden">
              {teamMetrics.slice(0, 10).map((m) => (
                <div
                  key={m.team.id}
                  className="flex items-center gap-5 px-6 py-4 rounded-2xl bg-black/65 border border-[#f59e0b]/40"
                  style={{ borderLeftWidth: 8, borderLeftColor: m.team.color || '#dc2626' }}
                >
                  {showLiveTeamLogo && (
                    <img
                      src={m.team.logo || DEFAULT_TEAM_CREST}
                      alt={m.team.name}
                      className="w-16 h-16 rounded-xl object-contain bg-black p-1 border border-[#f59e0b]/50 shrink-0"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-[28px] font-black text-white uppercase truncate">
                      {m.team.name}
                    </div>
                    <div className="flex gap-6 text-[15px] font-bold uppercase mt-1">
                      <span className="text-slate-300">TOTAL: {formatPoints(m.totalPoints)}</span>
                      <span className="text-red-400">USED: {formatPoints(m.usedPoints)}</span>
                      <span className="text-amber-300">BOUGHT: {m.playersPurchased}</span>
                    </div>
                    <div className="mt-2 h-2.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#facc15] to-[#dc2626] transition-all duration-500"
                        style={{ width: `${m.usagePercent}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[12px] font-black tracking-[0.22em] text-[#facc15] uppercase">
                      REMAINING
                    </div>
                    <div className="text-[40px] font-black text-white tabular-nums leading-none">
                      {formatPoints(m.remainingPoints)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 7. TEAM SQUAD ==================== */}
        {screen === 'squad' && squadTeamMetric && (
          <div className="absolute inset-x-12 top-32 bottom-10 rounded-3xl p-10 bg-gradient-to-b from-[#090406]/95 to-[#1a070b]/95 border-2 border-[#f59e0b]/85 flex flex-col auc-sys-enter-bottom">
            <div className="flex items-center justify-between pb-6 border-b border-[#f59e0b]/40">
              <div className="flex items-center gap-6">
                {showLiveTeamLogo && (
                  <img
                    src={squadTeamMetric.team.logo || DEFAULT_TEAM_CREST}
                    alt={squadTeamMetric.team.name}
                    className="w-24 h-24 rounded-2xl object-contain bg-black border-2 border-[#facc15] p-1.5"
                  />
                )}
                <div>
                  <div className="text-[16px] font-black tracking-[0.26em] text-[#facc15] uppercase">
                    TEAM SQUAD
                  </div>
                  <h2 className="text-[54px] font-black text-white uppercase leading-tight">
                    {squadTeamMetric.team.name}
                  </h2>
                </div>
              </div>
              <div className="flex gap-8 text-right">
                <StatPill label="TOTAL POINTS" value={formatPoints(squadTeamMetric.totalPoints)} color="text-white" />
                <StatPill label="USED POINTS" value={formatPoints(squadTeamMetric.usedPoints)} color="text-red-400" />
                <StatPill label="REMAINING POINTS" value={formatPoints(squadTeamMetric.remainingPoints)} color="text-[#facc15]" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4 mt-6 overflow-hidden">
              {squadTeamMetric.squad.slice(0, 12).map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-center gap-4 px-5 py-3.5 rounded-2xl bg-black/65 border border-[#f59e0b]/35"
                >
                  <div className="text-[20px] font-black text-[#facc15] w-8">{idx + 1}</div>
                  <img
                    src={p.photo || DEFAULT_PLAYER_SILHOUETTE}
                    alt={p.name}
                    className="w-14 h-14 rounded-xl object-cover object-top border border-[#f59e0b]/50"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[22px] font-black text-white uppercase truncate">{p.name}</div>
                    <div className="text-[14px] font-bold text-amber-200 uppercase">{p.category}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] font-bold text-red-400 uppercase">SOLD</div>
                    <div className="text-[26px] font-black text-[#fde047] tabular-nums">
                      {formatPoints(p.soldPoints)}
                    </div>
                  </div>
                </div>
              ))}
              {squadTeamMetric.squad.length === 0 && (
                <div className="col-span-3 py-24 text-center text-[32px] font-black text-amber-200/70 uppercase tracking-widest">
                  NO PLAYERS PURCHASED YET
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 8. PLAYER AUCTION LIST ==================== */}
        {screen === 'list' && (
          <div className="absolute inset-x-12 top-32 bottom-10 rounded-3xl p-10 bg-[#090406]/95 border-2 border-[#f59e0b]/80 flex flex-col auc-sys-enter-bottom">
            <BroadcastPanelTitle title="PLAYER AUCTION LIST" subtitle={`${stats.soldCount} SOLD • ${stats.unsoldCount} UNSOLD • ${stats.pendingCount} UPCOMING`} />
            <div className="grid grid-cols-2 gap-3 mt-6 overflow-hidden">
              {state.players.slice(0, 14).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-5 py-3 rounded-xl bg-black/65 border border-white/10"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="text-[18px] font-black text-[#facc15] w-12">#{p.number}</span>
                    <div className="min-w-0">
                      <div className="text-[24px] font-black text-white uppercase truncate">{p.name}</div>
                      <div className="text-[14px] font-bold text-amber-200/80 uppercase">
                        {p.category} • BASE {formatPoints(p.customBasePoints)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {p.status === 'sold' ? (
                      <>
                        <div className="text-[15px] font-black text-emerald-400 uppercase">SOLD</div>
                        <div className="text-[22px] font-black text-white tabular-nums">
                          {formatPoints(p.soldPoints)}
                        </div>
                      </>
                    ) : p.status === 'unsold' ? (
                      <div className="text-[18px] font-black text-red-500 uppercase">UNSOLD</div>
                    ) : (
                      <div className="text-[16px] font-black text-amber-400 uppercase">PENDING</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 9. TOP 5 EXPENSIVE PLAYERS ==================== */}
        {screen === 'top5' && (
          <div className="absolute inset-x-20 top-32 bottom-12 rounded-3xl p-12 bg-gradient-to-b from-[#090406]/96 to-[#21070c]/96 border-4 border-[#f59e0b] flex flex-col auc-sys-enter-bottom">
            <BroadcastPanelTitle title="TOP 5 EXPENSIVE PLAYERS" subtitle="HIGHEST SOLD POINTS LEADERBOARD" />
            <div className="space-y-4 mt-8">
              {stats.top5Sold.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-center gap-7 px-8 py-4 rounded-2xl bg-black/75 border-2 border-[#f59e0b]/45"
                >
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#facc15] to-[#b45309] text-black font-black text-[38px] flex items-center justify-center shrink-0">
                    {idx + 1}
                  </div>
                  <img
                    src={p.photo || DEFAULT_PLAYER_SILHOUETTE}
                    alt={p.name}
                    className="w-20 h-20 rounded-2xl object-cover object-top border-2 border-[#facc15]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[36px] font-black text-white uppercase truncate">{p.name}</div>
                    <div className="text-[20px] font-bold text-[#fbbf24] uppercase">
                      {p.category} • {p.soldToTeamName}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[14px] font-black tracking-[0.22em] text-red-400 uppercase">
                      SOLD POINTS
                    </div>
                    <div className="text-[52px] font-black text-[#fde047] tabular-nums leading-none">
                      {formatPoints(p.soldPoints)}
                    </div>
                  </div>
                </div>
              ))}
              {stats.top5Sold.length === 0 && (
                <div className="py-24 text-center text-[36px] font-black text-amber-200/70 uppercase">
                  NO PLAYERS SOLD YET
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 10. MOST PLAYERS PURCHASED ==================== */}
        {screen === 'most-players' && (
          <div className="absolute inset-x-20 top-32 bottom-12 rounded-3xl p-12 bg-gradient-to-b from-[#090406]/96 to-[#1c070b]/96 border-2 border-[#f59e0b] flex flex-col auc-sys-enter-bottom">
            <BroadcastPanelTitle title="MOST PLAYERS PURCHASED" subtitle="FRANCHISE SQUAD LEADERBOARD" />
            <div className="space-y-4 mt-8">
              {stats.mostPlayersTeams.slice(0, 6).map((m, idx) => (
                <div
                  key={m.team.id}
                  className="flex items-center gap-6 px-8 py-4 rounded-2xl bg-black/70 border border-[#f59e0b]/40"
                >
                  <div className="text-[38px] font-black text-[#facc15] w-14">#{idx + 1}</div>
                  {showLiveTeamLogo && (
                    <img
                      src={m.team.logo || DEFAULT_TEAM_CREST}
                      alt={m.team.name}
                      className="w-16 h-16 rounded-xl object-contain bg-black p-1 border border-[#facc15]"
                    />
                  )}
                  <div className="flex-1 text-[34px] font-black text-white uppercase truncate">
                    {m.team.name}
                  </div>
                  <div className="text-right pr-8 border-r border-white/15">
                    <div className="text-[13px] font-bold text-amber-300 uppercase">USED POINTS</div>
                    <div className="text-[30px] font-black text-red-400 tabular-nums">
                      {formatPoints(m.usedPoints)}
                    </div>
                  </div>
                  <div className="text-right min-w-[160px]">
                    <div className="text-[13px] font-bold text-[#fde047] uppercase">PLAYERS</div>
                    <div className="text-[52px] font-black text-white tabular-nums leading-none">
                      {m.playersPurchased}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 11. AUCTION STATISTICS ==================== */}
        {screen === 'stats' && (
          <div className="absolute inset-x-16 top-36 bottom-16 rounded-3xl p-12 bg-gradient-to-br from-[#090406]/96 via-[#1e070c]/96 to-[#090406]/96 border-2 border-[#f59e0b] auc-sys-enter-bottom flex flex-col justify-between">
            <BroadcastPanelTitle title="AUCTION STATISTICS" subtitle="REAL-TIME TOURNAMENT ANALYTICS" />
            <div className="grid grid-cols-4 gap-6 mt-8">
              <KpiTile label="TOTAL TEAMS" value={String(stats.totalTeams)} accent="border-[#facc15]" />
              <KpiTile label="TOTAL PLAYERS" value={String(stats.totalPlayers)} accent="border-amber-400" />
              <KpiTile label="PLAYERS SOLD" value={String(stats.soldCount)} accent="border-emerald-500" />
              <KpiTile label="PLAYERS UNSOLD" value={String(stats.unsoldCount)} accent="border-red-500" />
              <KpiTile label="TOTAL POINTS" value={formatPoints(stats.totalLeaguePoints)} accent="border-[#facc15]" />
              <KpiTile label="USED POINTS" value={formatPoints(stats.totalUsedPoints)} accent="border-red-500" />
              <KpiTile label="REMAINING POINTS" value={formatPoints(stats.totalRemainingPoints)} accent="border-amber-400" />
              <KpiTile label="AVG SOLD POINTS" value={formatPoints(stats.averageSoldPoints)} accent="border-[#fde047]" />
            </div>
            {stats.highestSoldPlayer && (
              <div className="mt-8 flex items-center justify-between px-10 py-6 rounded-2xl bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#7f1d1d] border-2 border-[#facc15]">
                <div>
                  <div className="text-[16px] font-black tracking-[0.26em] text-[#fde047] uppercase">
                    HIGHEST SIGNING
                  </div>
                  <div className="text-[44px] font-black text-white uppercase leading-tight">
                    {stats.highestSoldPlayer.name} — {stats.highestSoldPlayer.soldToTeamName}
                  </div>
                </div>
                <div className="text-[64px] font-black text-[#fde047] tabular-nums">
                  {formatPoints(stats.highestSoldPlayer.soldPoints)} PTS
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== 12. AUCTION SUMMARY ==================== */}
        {screen === 'summary' && (
          <div className="absolute inset-x-12 top-32 bottom-10 rounded-3xl p-10 bg-gradient-to-b from-[#090406]/96 to-[#1c070b]/96 border-2 border-[#f59e0b] auc-sys-enter-bottom flex flex-col">
            <BroadcastPanelTitle title="AUCTION SUMMARY" subtitle={state.tournament.name} />
            <div className="grid grid-cols-5 gap-4 mt-6">
              <KpiTile label="SOLD" value={String(stats.soldCount)} accent="border-emerald-500" compact />
              <KpiTile label="UNSOLD" value={String(stats.unsoldCount)} accent="border-red-500" compact />
              <KpiTile label="PENDING" value={String(stats.pendingCount)} accent="border-amber-400" compact />
              <KpiTile label="USED POINTS" value={formatPoints(stats.totalUsedPoints)} accent="border-red-500" compact />
              <KpiTile label="REMAINING" value={formatPoints(stats.totalRemainingPoints)} accent="border-[#facc15]" compact />
            </div>
            <div className="grid grid-cols-2 gap-6 mt-6 flex-1 overflow-hidden">
              <div className="rounded-2xl bg-black/60 border border-[#f59e0b]/35 p-6">
                <div className="text-[20px] font-black tracking-[0.22em] text-[#facc15] uppercase mb-4">
                  TOP 3 SIGNINGS
                </div>
                {stats.top5Sold.slice(0, 3).map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between py-3 border-b border-white/10">
                    <div className="text-[26px] font-black text-white uppercase truncate">
                      {idx + 1}. {p.name}
                    </div>
                    <div className="text-[28px] font-black text-[#fde047] tabular-nums">
                      {formatPoints(p.soldPoints)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl bg-black/60 border border-[#f59e0b]/35 p-6">
                <div className="text-[20px] font-black tracking-[0.22em] text-[#facc15] uppercase mb-4">
                  TEAM STANDINGS
                </div>
                {teamMetrics.slice(0, 4).map((m) => (
                  <div key={m.team.id} className="flex items-center justify-between py-3 border-b border-white/10">
                    <div className="text-[24px] font-black text-white uppercase truncate">
                      {m.team.name} ({m.playersPurchased})
                    </div>
                    <div className="text-[26px] font-black text-amber-300 tabular-nums">
                      {formatPoints(m.remainingPoints)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== 13-16. HOLDING / BREAK / SPONSOR / COMPLETED ==================== */}
        {(screen === 'starting-soon' ||
          screen === 'break' ||
          screen === 'sponsor' ||
          screen === 'completed') && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="auc-sys-enter-bottom w-[1420px] rounded-[36px] p-16 text-center border-4 border-[#f59e0b] bg-gradient-to-br from-[#090406]/96 via-[#23070c]/96 to-[#090406]/96 shadow-[0_30px_110px_rgba(0,0,0,0.92)] relative overflow-hidden">
              <div className="auc-sys-sheen pointer-events-none" />
              <img
                src={screen === 'sponsor' && state.tournament.sponsorLogo ? state.tournament.sponsorLogo : brandLogo}
                alt="Star Event Live"
                className="w-40 h-40 mx-auto rounded-3xl object-contain bg-black/75 border-2 border-[#facc15] p-3 mb-8"
              />
              <div className="text-[22px] font-black tracking-[0.34em] text-[#facc15] uppercase">
                STAR EVENT LIVE • {state.tournament.season}
              </div>
              <h1 className="mt-4 text-[82px] font-black text-white uppercase tracking-tight leading-none">
                {screen === 'starting-soon'
                  ? 'AUCTION STARTING SOON'
                  : screen === 'break'
                  ? state.tv.breakHeadline || 'AUCTION BREAK'
                  : screen === 'sponsor'
                  ? state.tournament.sponsorName || 'OFFICIAL SPONSOR'
                  : 'AUCTION COMPLETED'}
              </h1>
              <p className="mt-5 text-[32px] font-bold text-amber-200 uppercase tracking-widest">
                {screen === 'starting-soon'
                  ? `${state.tournament.name} • ${state.tournament.auctionDate}`
                  : screen === 'break'
                  ? state.tv.breakSubtitle || 'BIDDING RESUMES SHORTLY'
                  : screen === 'sponsor'
                  ? `PROUD PARTNER OF ${state.tournament.name}`
                  : `${stats.soldCount} PLAYERS SOLD • ${formatPoints(stats.totalUsedPoints)} POINTS SPENT`}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BroadcastPanelTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex items-end justify-between pb-4 border-b-2 border-[#f59e0b]/60">
      <div>
        <div className="text-[14px] font-black tracking-[0.3em] text-red-400 uppercase">
          STAR EVENT LIVE
        </div>
        <h2 className="text-[52px] font-black text-white uppercase tracking-tight leading-none">
          {title}
        </h2>
      </div>
      <div className="text-[20px] font-black tracking-[0.22em] text-[#facc15] uppercase">
        {subtitle}
      </div>
    </div>
  );
}

function StatPill({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div>
      <div className="text-[13px] font-black tracking-[0.2em] text-amber-300 uppercase">
        {label}
      </div>
      <div className={`text-[40px] font-black tabular-nums leading-none ${color}`}>
        {value}
      </div>
    </div>
  );
}

function KpiTile({
  label,
  value,
  accent,
  compact = false,
}: {
  label: string;
  value: string;
  accent: string;
  compact?: boolean;
}) {
  return (
    <div className={`rounded-2xl bg-black/70 border-l-4 ${accent} ${compact ? 'px-5 py-4' : 'px-7 py-6'} border border-white/10`}>
      <div className={`${compact ? 'text-[14px]' : 'text-[17px]'} font-black tracking-[0.2em] text-amber-300 uppercase`}>
        {label}
      </div>
      <div className={`${compact ? 'text-[44px]' : 'text-[66px]'} font-black text-white tabular-nums leading-tight mt-1`}>
        {value}
      </div>
    </div>
  );
}
