import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AuctionRoomState,
  AuctionTvScreen,
} from '../../types/auctionSystem';
import {
  DEFAULT_PLAYER_SILHOUETTE,
  DEFAULT_TEAM_CREST,
  STAR_EVENT_DEFAULT_LOGO,
  computeAllTeamMetrics,
  computeAuctionStats,
  formatPoints,
} from '../../lib/auctionPointsEngine';
import {
  AuctionSoldPlayersTicker,
  AuctionTeamsAutoScrollTable,
} from './AuctionLiveBroadcastWidgets';

interface AuctionTvStageProps {
  state: AuctionRoomState;
  /** Route screen slug; when 'main', automatically follows TV controller & live events */
  screen: AuctionTvScreen;
}

const AUTO_CYCLE_ORDER: AuctionTvScreen[] = [
  'purse',
  'top5',
  'stats',
  'sponsor',
  'results',
];

const LED_CONFETTI = Array.from({ length: 42 }, (_, i) => ({
  id: i,
  left: `${(i * 2.4) % 100}%`,
  delay: `${(i % 10) * 0.08}s`,
  duration: `${2.3 + (i % 5) * 0.35}s`,
  color: i % 3 === 0 ? '#facc15' : i % 3 === 1 ? '#ef4444' : '#ffffff',
  size: `${12 + (i % 4) * 5}px`,
}));

export function AuctionTvStage({ state, screen }: AuctionTvStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [cycleIdx, setCycleIdx] = useState(0);
  const [bidPopKey, setBidPopKey] = useState(0);
  const prevBidNonceRef = useRef(state.bid.bidFlashNonce);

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

  useEffect(() => {
    if (state.bid.bidFlashNonce !== prevBidNonceRef.current) {
      prevBidNonceRef.current = state.bid.bidFlashNonce;
      setBidPopKey((k) => k + 1);
    }
  }, [state.bid.bidFlashNonce]);

  // Optional auto-cycle timer when main TV display is idle and autoCycleEnabled is on
  useEffect(() => {
    if (screen !== 'main' || !state.tv.autoCycleEnabled || state.tv.mode === 'manual') return;
    const ms = Math.max(4, Math.min(120, Number(state.tv.screenDurationSec) || 12)) * 1000;
    const timer = window.setInterval(() => {
      setCycleIdx((i) => (i + 1) % AUTO_CYCLE_ORDER.length);
    }, ms);
    return () => window.clearInterval(timer);
  }, [screen, state.tv.autoCycleEnabled, state.tv.mode, state.tv.screenDurationSec]);

  const activePlayer = useMemo(
    () =>
      state.players.find((p) => p.id === state.activePlayerId) ||
      state.players.find((p) => p.status === 'live') ||
      state.players[0] ||
      null,
    [state.activePlayerId, state.players]
  );

  // Resolve what the MAIN TV URL displays dynamically
  const resolvedScreen: AuctionTvScreen = useMemo(() => {
    if (screen !== 'main') return screen;
    if (state.tv.mode === 'manual' && state.tv.activeScreen !== 'main') {
      return state.tv.activeScreen;
    }
    if (state.tournament.status === 'completed') return 'completed';
    if (state.tv.activeScreen !== 'main' && state.tv.mode === 'auto' && ['welcome', 'starting-soon', 'break', 'sponsor', 'purse', 'squad', 'list', 'top5', 'results', 'stats', 'summary', 'completed'].includes(state.tv.activeScreen)) {
      return state.tv.activeScreen;
    }
    if (state.bid.lastEventType === 'sold' || activePlayer?.status === 'sold') return 'sold';
    if (state.bid.lastEventType === 'unsold' || activePlayer?.status === 'unsold') return 'unsold';
    if (state.bid.bidStarted && activePlayer) return 'live-bid';
    if (state.tv.autoCycleEnabled) return AUTO_CYCLE_ORDER[cycleIdx];
    if (activePlayer) return 'player';
    return 'welcome';
  }, [
    activePlayer,
    cycleIdx,
    screen,
    state.bid.bidStarted,
    state.bid.lastEventType,
    state.tournament.status,
    state.tv.activeScreen,
    state.tv.autoCycleEnabled,
    state.tv.mode,
  ]);

  const teamMetrics = useMemo(
    () => computeAllTeamMetrics(state.teams, state.players),
    [state.teams, state.players]
  );
  const stats = useMemo(
    () => computeAuctionStats(state.teams, state.players),
    [state.teams, state.players]
  );
  const highestTeam = useMemo(
    () =>
      state.teams.find((t) => t.id === state.bid.highestBidderTeamId) ||
      (activePlayer?.soldToTeamId
        ? state.teams.find((t) => t.id === activePlayer.soldToTeamId)
        : undefined) ||
      null,
    [activePlayer?.soldToTeamId, state.bid.highestBidderTeamId, state.teams]
  );
  const squadMetric = useMemo(
    () =>
      teamMetrics.find(
        (m) => m.team.id === (state.tv.selectedSquadTeamId || state.selectedSquadTeamId)
      ) ||
      teamMetrics[0] ||
      null,
    [state.selectedSquadTeamId, state.tv.selectedSquadTeamId, teamMetrics]
  );

  const showSponsor = state.tv.showSponsor !== false;
  const showLogo = state.tv.showTeamLogo !== false;
  const brandLogo = state.tournament.logo || STAR_EVENT_DEFAULT_LOGO;
  const currentBid =
    activePlayer?.status === 'sold'
      ? activePlayer.soldPoints
      : state.bid.currentBid > 0
      ? state.bid.currentBid
      : activePlayer?.customBasePoints || 0;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none bg-[#060304]"
    >
      {/* Full 1920x1080 Arena Backdrop (NOT transparent) */}
      <div
        className="absolute left-1/2 top-1/2 origin-top-left overflow-hidden"
        style={{
          width: 1920,
          height: 1080,
          transform: `translate(-50%, -50%) scale(${scale})`,
          background:
            'radial-gradient(circle at 18% 12%, rgba(220,38,38,0.34), transparent 44%), radial-gradient(circle at 84% 18%, rgba(245,158,11,0.28), transparent 42%), radial-gradient(circle at 50% 92%, rgba(185,28,28,0.3), transparent 52%), linear-gradient(155deg, #070304 0%, #140508 48%, #050203 100%)',
        }}
      >
        {/* Subtle arena grid + spotlight sweep */}
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, #facc15 1px, transparent 1px), linear-gradient(to bottom, #facc15 1px, transparent 1px)',
            backgroundSize: '80px 80px',
          }}
        />
        <div className="auc-sys-tv-glow pointer-events-none" />

        {/* Persistent Top Arena Header */}
        <header className="absolute top-0 inset-x-0 h-[112px] px-14 flex items-center justify-between border-b-2 border-[#f59e0b]/45 bg-black/50 backdrop-blur-sm z-20">
          <div className="flex items-center gap-5">
            <img
              src={brandLogo}
              alt="Star Event Live"
              className="w-[74px] h-[74px] rounded-2xl object-contain bg-black border-2 border-[#facc15] p-1.5"
            />
            <div>
              <div className="text-[15px] font-black tracking-[0.34em] text-[#facc15] uppercase">
                STAR EVENT LIVE • {state.tournament.season}
              </div>
              <div className="text-[36px] font-black text-white uppercase tracking-tight leading-none mt-1">
                {state.tournament.name}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-8">
            <div className="text-right">
              <div className="text-[14px] font-bold tracking-[0.22em] text-red-400 uppercase">
                AUCTION ID
              </div>
              <div className="text-[28px] font-black text-[#fde047] font-mono">
                {state.tournament.auctionId}
              </div>
            </div>
            {showSponsor && state.tournament.sponsorLogo && (
              <img
                src={state.tournament.sponsorLogo}
                alt="Sponsor"
                className="h-[68px] max-w-[190px] object-contain rounded-xl bg-white/95 p-2"
              />
            )}
          </div>
        </header>

        {/* MAIN STAGE AREA */}
        <main className="absolute inset-x-0 top-[112px] bottom-[68px] p-14 flex flex-col">
          {/* WELCOME / STARTING SOON / BREAK / SPONSOR / COMPLETED */}
          {(resolvedScreen === 'welcome' ||
            resolvedScreen === 'starting-soon' ||
            resolvedScreen === 'break' ||
            resolvedScreen === 'sponsor' ||
            resolvedScreen === 'completed') && (
            <div className="flex-1 flex flex-col items-center justify-center text-center auc-sys-enter-bottom">
              <div className="w-[240px] h-[240px] rounded-[40px] border-4 border-[#facc15] bg-black/75 p-5 shadow-[0_0_90px_rgba(250,204,21,0.35)] flex items-center justify-center mb-10">
                <img
                  src={
                    resolvedScreen === 'sponsor' && state.tournament.sponsorLogo
                      ? state.tournament.sponsorLogo
                      : brandLogo
                  }
                  alt="Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="px-8 py-2 rounded-full bg-red-600/90 border border-[#facc15] text-[22px] font-black tracking-[0.34em] text-white uppercase mb-6">
                {resolvedScreen === 'welcome'
                  ? 'OFFICIAL LIVE AUCTION'
                  : resolvedScreen === 'starting-soon'
                  ? 'GET READY'
                  : resolvedScreen === 'break'
                  ? 'INTERMISSION'
                  : resolvedScreen === 'sponsor'
                  ? 'PROUD EVENT SPONSOR'
                  : 'GRAND FINALE'}
              </div>
              <h1 className="text-[106px] font-black text-white uppercase leading-[0.98] tracking-tight drop-shadow-[0_10px_34px_rgba(0,0,0,0.85)] max-w-[1600px]">
                {resolvedScreen === 'welcome'
                  ? state.tv.welcomeHeadline || state.tournament.name
                  : resolvedScreen === 'starting-soon'
                  ? state.tournament.name
                  : resolvedScreen === 'break'
                  ? state.tv.breakHeadline
                  : resolvedScreen === 'sponsor'
                  ? state.tournament.sponsorName
                  : ''}
              </h1>
              <p className="mt-7 text-[38px] font-extrabold text-[#fde047] uppercase tracking-[0.2em]">
                {resolvedScreen === 'welcome'
                  ? state.tv.welcomeSubtitle || [state.tournament.venue, state.tournament.auctionDate].filter(Boolean).join(' • ')
                  : resolvedScreen === 'starting-soon'
                  ? [state.tournament.auctionDate, state.tournament.startTime].filter(Boolean).join(' • ')
                  : resolvedScreen === 'break'
                  ? state.tv.breakSubtitle
                  : resolvedScreen === 'sponsor'
                  ? state.tournament.name
                  : stats.soldCount > 0
                  ? `${stats.soldCount} PLAYERS SOLD • ${formatPoints(stats.totalUsedPoints)} POINTS SPENT`
                  : ''}
              </p>
            </div>
          )}

          {/* PLAYER INTRO */}
          {resolvedScreen === 'player' && activePlayer && (
            <div
              key={`tv-player-${activePlayer.id}`}
              className="flex-1 flex items-center gap-10 auc-sys-enter-bottom"
            >
              <div className="relative w-[490px] h-[690px] rounded-[36px] overflow-hidden border-[5px] border-[#facc15] bg-black shadow-[0_30px_100px_rgba(0,0,0,0.9)] shrink-0">
                <img
                  src={activePlayer.photo || DEFAULT_PLAYER_SILHOUETTE}
                  alt={activePlayer.name}
                  className="w-full h-full object-cover object-top auc-sys-photo-rise"
                />
                <div className="absolute top-6 left-6 px-5 py-2 rounded-2xl bg-[#dc2626] border-2 border-[#fde047] text-[34px] font-black text-white">
                  #{activePlayer.number || '01'}
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="auc-sys-role-pop inline-block px-6 py-1.5 rounded-xl bg-red-600 text-[22px] font-black tracking-[0.28em] text-white uppercase mb-5">
                  CURRENT PLAYER
                </div>
                <div className="auc-sys-card-wipe">
                  <h1 className="text-[78px] font-black text-white uppercase leading-[1.02] tracking-tight break-words">
                    {activePlayer.name}
                  </h1>
                </div>
                <div className="mt-4 text-[34px] font-black text-[#facc15] uppercase tracking-wider">
                  {activePlayer.category} {activePlayer.city ? `• ${activePlayer.city}` : ''}
                </div>
                <div className="mt-6 p-6 rounded-3xl bg-black/55 border-2 border-[#f59e0b]/40 text-[28px] font-bold text-amber-100 uppercase">
                  {activePlayer.stats || 'READY FOR LIVE BIDDING'}
                </div>
                <div className="auc-sys-badge-flip mt-8 inline-flex items-baseline gap-5 px-10 py-5 rounded-3xl bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#7f1d1d] border-4 border-[#facc15]">
                  <span className="text-[22px] font-black tracking-[0.24em] text-[#fde047] uppercase">
                    BASE POINTS
                  </span>
                  <span className="text-[78px] font-black text-white tabular-nums leading-none">
                    {formatPoints(activePlayer.customBasePoints)}
                  </span>
                </div>
              </div>
              <div className="w-[578px] shrink-0 flex items-center justify-end">
                <div className="origin-right scale-[0.85]">
                  <AuctionTeamsAutoScrollTable
                    teamMetrics={teamMetrics}
                    activeBidderTeamId={state.bid.highestBidderTeamId || activePlayer.soldToTeamId || null}
                    showTeamLogo={showLogo}
                    maxVisibleRows={6}
                  />
                </div>
              </div>
            </div>
          )}

          {/* LIVE BIDDING SCREEN */}
          {resolvedScreen === 'live-bid' && activePlayer && (
            <div
              key={`tv-livebid-${activePlayer.id}`}
              className="flex-1 flex items-center gap-8 auc-sys-enter-bottom"
            >
              <div className="relative w-[420px] h-[710px] rounded-[32px] overflow-hidden border-[5px] border-[#facc15] bg-black shrink-0 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
                <img
                  src={activePlayer.photo || DEFAULT_PLAYER_SILHOUETTE}
                  alt={activePlayer.name}
                  className="w-full h-full object-cover object-top auc-sys-photo-rise"
                />
                <div className="absolute bottom-0 inset-x-0 p-5 bg-gradient-to-t from-black via-black/90 to-transparent">
                  <div className="text-[20px] font-black tracking-[0.2em] text-[#fde047] uppercase">
                    #{activePlayer.number} • {activePlayer.category}
                  </div>
                  <div className="text-[38px] font-black text-white uppercase leading-tight truncate">
                    {activePlayer.name}
                  </div>
                </div>
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-between h-[710px]">
                <div
                  key={`tvbid-${bidPopKey}`}
                  className="rounded-[34px] p-10 bg-gradient-to-br from-[#991b1b] via-[#dc2626] to-[#450a0a] border-[6px] border-[#facc15] text-center shadow-[0_0_90px_rgba(220,38,38,0.45)] auc-sys-bid-pop"
                >
                  <div className="text-[28px] font-black tracking-[0.3em] text-[#fde047] uppercase">
                    CURRENT BID
                  </div>
                  <div className="text-[148px] font-black text-white tabular-nums leading-[0.95] mt-2 drop-shadow-[0_10px_28px_rgba(0,0,0,0.75)]">
                    {formatPoints(currentBid)}
                  </div>
                  <div className="text-[30px] font-black tracking-[0.28em] text-amber-200 uppercase mt-2">
                    POINTS
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  <div className="rounded-3xl px-7 py-6 bg-black/75 border-2 border-[#f59e0b]/60 flex items-center gap-5">
                    {highestTeam && showLogo && (
                      <img
                        src={highestTeam.logo || DEFAULT_TEAM_CREST}
                        alt={highestTeam.name}
                        className="w-24 h-24 rounded-2xl object-contain bg-black border-2 border-[#facc15] p-1.5 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[17px] font-black tracking-[0.24em] text-[#facc15] uppercase">
                        HIGHEST BIDDER
                      </div>
                      <div className="text-[40px] font-black text-white uppercase leading-tight truncate mt-1">
                        {highestTeam ? highestTeam.name : 'OPENING BID'}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-3xl px-7 py-5 bg-black/75 border-2 border-red-500/50 flex items-center justify-between">
                    <span className="text-[18px] font-black tracking-[0.22em] text-red-400 uppercase">
                      BASE / INCREMENT
                    </span>
                    <span className="text-[36px] font-black text-white tabular-nums">
                      {formatPoints(activePlayer.customBasePoints)}{' '}
                      <span className="text-[#fde047] text-[28px]">
                        / +{formatPoints(state.bid.customIncrement)}
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="w-[578px] shrink-0 flex items-center justify-end">
                <div className="origin-right scale-[0.85]">
                  <AuctionTeamsAutoScrollTable
                    teamMetrics={teamMetrics}
                    activeBidderTeamId={state.bid.highestBidderTeamId || activePlayer.soldToTeamId || null}
                    showTeamLogo={showLogo}
                    maxVisibleRows={6}
                  />
                </div>
              </div>
            </div>
          )}

          {/* SOLD FULL SCREEN */}
          {resolvedScreen === 'sold' && (
            <div className="flex-1 flex items-center justify-center relative overflow-hidden">
              <div className="absolute inset-0 pointer-events-none">
                {LED_CONFETTI.map((c) => (
                  <span
                    key={c.id}
                    className="auc-sys-confetti absolute -top-10 rounded"
                    style={{
                      left: c.left,
                      width: c.size,
                      height: c.size,
                      background: c.color,
                      animationDelay: c.delay,
                      animationDuration: c.duration,
                    }}
                  />
                ))}
              </div>
              <div className="auc-sys-stamp-slam flex items-center gap-16 w-full max-w-[1680px] rounded-[44px] p-16 bg-gradient-to-br from-[#0e0406]/95 via-[#32070e]/95 to-[#0e0406]/95 border-[8px] border-[#facc15] shadow-[0_0_130px_rgba(250,204,21,0.5)]">
                <div className="w-[460px] h-[580px] rounded-[32px] overflow-hidden border-4 border-[#facc15] shrink-0 bg-black">
                  <img
                    src={activePlayer?.photo || DEFAULT_PLAYER_SILHOUETTE}
                    alt={activePlayer?.name || 'Sold'}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="flex-1 text-center">
                  <div className="inline-block px-14 py-3 rounded-2xl bg-gradient-to-r from-[#dc2626] via-[#facc15] to-[#dc2626] text-[56px] font-black tracking-[0.3em] text-black uppercase mb-6">
                    ★ SOLD ★
                  </div>
                  <div className="text-[92px] font-black text-white uppercase leading-none truncate">
                    {state.bid.lastEventPlayerName || activePlayer?.name || 'PLAYER'}
                  </div>
                  <div className="mt-8 flex items-center justify-center gap-6">
                    {highestTeam && showLogo && (
                      <img
                        src={highestTeam.logo || DEFAULT_TEAM_CREST}
                        alt={highestTeam.name}
                        className="w-32 h-32 rounded-3xl object-contain bg-black border-4 border-[#facc15] p-2"
                      />
                    )}
                    <div className="text-left">
                      <div className="text-[22px] font-black tracking-[0.26em] text-[#fde047] uppercase">
                        SOLD TO
                      </div>
                      <div className="text-[64px] font-black text-white uppercase leading-none">
                        {state.bid.lastEventTeamName || activePlayer?.soldToTeamName || highestTeam?.name || '—'}
                      </div>
                    </div>
                  </div>
                  <div className="mt-10 inline-flex items-baseline gap-6 px-14 py-5 rounded-3xl bg-gradient-to-r from-[#991b1b] to-[#dc2626] border-4 border-[#fde047]">
                    <span className="text-[28px] font-black text-[#fde047] uppercase tracking-[0.22em]">
                      SOLD POINTS
                    </span>
                    <span className="text-[116px] font-black text-white tabular-nums leading-none">
                      {formatPoints(state.bid.lastEventPoints || activePlayer?.soldPoints || currentBid)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* UNSOLD FULL SCREEN */}
          {resolvedScreen === 'unsold' && (
            <div className="flex-1 flex items-center justify-center">
              <div className="auc-sys-stamp-slam flex items-center gap-16 max-w-[1520px] w-full rounded-[44px] p-16 bg-black/92 border-[8px] border-red-600 shadow-[0_0_120px_rgba(220,38,38,0.5)]">
                <div className="w-[420px] h-[520px] rounded-[32px] overflow-hidden border-4 border-red-600 grayscale bg-black shrink-0">
                  <img
                    src={activePlayer?.photo || DEFAULT_PLAYER_SILHOUETTE}
                    alt={activePlayer?.name || 'Unsold'}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="flex-1 text-center">
                  <div className="inline-block px-16 py-4 rounded-2xl bg-red-600 text-[92px] font-black tracking-[0.24em] text-white uppercase">
                    UNSOLD
                  </div>
                  <div className="mt-8 text-[86px] font-black text-white uppercase leading-tight truncate">
                    {state.bid.lastEventPlayerName || activePlayer?.name || 'PLAYER'}
                  </div>
                  <div className="mt-4 text-[34px] font-bold text-amber-200 uppercase">
                    BASE POINTS: {formatPoints(activePlayer?.customBasePoints || 0)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TEAM PURSE / RESULTS */}
          {(resolvedScreen === 'purse' || resolvedScreen === 'results') && (
            <div className="flex-1 flex flex-col auc-sys-enter-bottom">
              <TvSectionHeading
                title={resolvedScreen === 'purse' ? 'TEAM POINTS PURSE' : 'TEAM-WISE AUCTION RESULTS'}
                right={`${stats.soldCount} SOLD • ${formatPoints(stats.totalRemainingPoints)} PTS LEFT`}
              />
              <div className="grid grid-cols-2 gap-6 mt-8 flex-1 overflow-hidden">
                {teamMetrics.slice(0, 8).map((m) => (
                  <div
                    key={m.team.id}
                    className="rounded-3xl p-7 bg-black/68 border-2 border-[#f59e0b]/45 flex items-center gap-6"
                    style={{ borderLeftWidth: 12, borderLeftColor: m.team.color || '#dc2626' }}
                  >
                    {showLogo && (
                      <img
                        src={m.team.logo || DEFAULT_TEAM_CREST}
                        alt={m.team.name}
                        className="w-24 h-24 rounded-2xl object-contain bg-black p-2 border-2 border-[#facc15] shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[38px] font-black text-white uppercase truncate">
                        {m.team.name}
                      </div>
                      <div className="flex gap-6 text-[20px] font-bold uppercase mt-1">
                        <span className="text-slate-300">TOTAL {formatPoints(m.totalPoints)}</span>
                        <span className="text-red-400">USED {formatPoints(m.usedPoints)}</span>
                        <span className="text-emerald-400">BOUGHT {m.playersPurchased}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[15px] font-black tracking-[0.2em] text-[#facc15] uppercase">
                        REMAINING
                      </div>
                      <div className="text-[58px] font-black text-white tabular-nums leading-none">
                        {formatPoints(m.remainingPoints)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SQUAD */}
          {resolvedScreen === 'squad' && squadMetric && (
            <div className="flex-1 flex flex-col auc-sys-enter-bottom">
              <div className="flex items-center justify-between pb-6 border-b-2 border-[#f59e0b]/50">
                <div className="flex items-center gap-6">
                  {showLogo && (
                    <img
                      src={squadMetric.team.logo || DEFAULT_TEAM_CREST}
                      alt={squadMetric.team.name}
                      className="w-24 h-24 rounded-2xl object-contain bg-black border-2 border-[#facc15] p-2"
                    />
                  )}
                  <div>
                    <div className="text-[20px] font-black tracking-[0.28em] text-[#facc15] uppercase">
                      OFFICIAL SQUAD ({squadMetric.playersPurchased})
                    </div>
                    <h2 className="text-[64px] font-black text-white uppercase leading-none">
                      {squadMetric.team.name}
                    </h2>
                  </div>
                </div>
                <div className="flex gap-10 text-right">
                  <div>
                    <div className="text-[16px] font-bold text-red-400 uppercase">USED POINTS</div>
                    <div className="text-[50px] font-black text-white tabular-nums leading-none">
                      {formatPoints(squadMetric.usedPoints)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[16px] font-bold text-[#facc15] uppercase">REMAINING POINTS</div>
                    <div className="text-[50px] font-black text-[#fde047] tabular-nums leading-none">
                      {formatPoints(squadMetric.remainingPoints)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-5 mt-8">
                {squadMetric.squad.slice(0, 12).map((p) => (
                  <div key={p.id} className="rounded-2xl p-5 bg-black/68 border border-[#f59e0b]/40 flex items-center gap-4">
                    <img
                      src={p.photo || DEFAULT_PLAYER_SILHOUETTE}
                      alt={p.name}
                      className="w-20 h-20 rounded-xl object-cover object-top border-2 border-[#facc15]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-[28px] font-black text-white uppercase truncate">{p.name}</div>
                      <div className="text-[17px] font-bold text-amber-200 uppercase">{p.category}</div>
                    </div>
                    <div className="text-[36px] font-black text-[#fde047] tabular-nums">
                      {formatPoints(p.soldPoints)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PLAYER LIST */}
          {resolvedScreen === 'list' && (
            <div className="flex-1 flex flex-col auc-sys-enter-bottom">
              <TvSectionHeading title="AUCTION PLAYER LIST" right={`${state.players.length} PLAYERS`} />
              <div className="grid grid-cols-2 gap-4 mt-7 overflow-hidden">
                {state.players.slice(0, 12).map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-7 py-4 rounded-2xl bg-black/70 border border-[#f59e0b]/30">
                    <div className="min-w-0 flex items-center gap-5">
                      <span className="text-[26px] font-black text-[#facc15]">#{p.number}</span>
                      <div className="min-w-0">
                        <div className="text-[32px] font-black text-white uppercase truncate">{p.name}</div>
                        <div className="text-[18px] font-bold text-amber-200 uppercase">
                          {p.category} • BASE {formatPoints(p.customBasePoints)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 text-[28px] font-black uppercase">
                      {p.status === 'sold' ? (
                        <span className="text-emerald-400">{formatPoints(p.soldPoints)} PTS</span>
                      ) : p.status === 'unsold' ? (
                        <span className="text-red-500">UNSOLD</span>
                      ) : (
                        <span className="text-amber-300">UPCOMING</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TOP 5 EXPENSIVE */}
          {resolvedScreen === 'top5' && (
            <div className="flex-1 flex flex-col auc-sys-enter-bottom">
              <TvSectionHeading title="TOP EXPENSIVE PLAYERS" right="HIGHEST SOLD POINTS" />
              <div className="space-y-5 mt-8">
                {stats.top5Sold.map((p, idx) => (
                  <div key={p.id} className="flex items-center gap-8 px-10 py-5 rounded-3xl bg-black/72 border-2 border-[#f59e0b]/55">
                    <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#facc15] to-[#b45309] text-black font-black text-[48px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </div>
                    <img
                      src={p.photo || DEFAULT_PLAYER_SILHOUETTE}
                      alt={p.name}
                      className="w-24 h-24 rounded-2xl object-cover object-top border-2 border-[#facc15]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-[46px] font-black text-white uppercase truncate">{p.name}</div>
                      <div className="text-[26px] font-bold text-[#fbbf24] uppercase">
                        {p.category} • {p.soldToTeamName}
                      </div>
                    </div>
                    <div className="text-[72px] font-black text-[#fde047] tabular-nums">
                      {formatPoints(p.soldPoints)} <span className="text-[28px]">PTS</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STATS / SUMMARY */}
          {(resolvedScreen === 'stats' || resolvedScreen === 'summary') && (
            <div className="flex-1 flex flex-col justify-between auc-sys-enter-bottom">
              <TvSectionHeading
                title={resolvedScreen === 'stats' ? 'AUCTION STATISTICS' : 'AUCTION SUMMARY'}
                right={state.tournament.season}
              />
              <div className="grid grid-cols-4 gap-7 my-auto">
                <TvKpi label="TEAMS" value={String(stats.totalTeams)} />
                <TvKpi label="SOLD" value={String(stats.soldCount)} color="text-emerald-400" />
                <TvKpi label="UNSOLD" value={String(stats.unsoldCount)} color="text-red-500" />
                <TvKpi label="PENDING" value={String(stats.pendingCount)} color="text-amber-300" />
                <TvKpi label="TOTAL POINTS" value={formatPoints(stats.totalLeaguePoints)} />
                <TvKpi label="USED POINTS" value={formatPoints(stats.totalUsedPoints)} color="text-red-400" />
                <TvKpi label="REMAINING" value={formatPoints(stats.totalRemainingPoints)} color="text-[#facc15]" />
                <TvKpi label="AVG SOLD PTS" value={formatPoints(stats.averageSoldPoints)} color="text-[#fde047]" />
              </div>
            </div>
          )}
        </main>

        {/* Bottom Scrolling SOLD PLAYERS Marquee Ticker */}
        <div className="absolute bottom-0 inset-x-0 z-20">
          <AuctionSoldPlayersTicker
            players={state.players}
            teams={state.teams}
            tournamentName={state.tournament.name}
            showTeamLogo={showLogo}
            heightClassName="h-[68px]"
          />
        </div>
      </div>
    </div>
  );
}

function TvSectionHeading({ title, right }: { title: string; right: string }) {
  return (
    <div className="flex items-end justify-between pb-5 border-b-2 border-[#f59e0b]/60">
      <h2 className="text-[64px] font-black text-white uppercase tracking-tight leading-none">
        {title}
      </h2>
      <div className="text-[28px] font-black text-[#facc15] uppercase tracking-[0.2em]">
        {right}
      </div>
    </div>
  );
}

function TvKpi({ label, value, color = 'text-white' }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-3xl p-10 bg-black/70 border-2 border-[#f59e0b]/45 text-center">
      <div className="text-[22px] font-black tracking-[0.24em] text-[#fbbf24] uppercase">
        {label}
      </div>
      <div className={`text-[84px] font-black tabular-nums leading-tight mt-2 ${color}`}>
        {value}
      </div>
    </div>
  );
}
