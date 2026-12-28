import { useMemo } from 'react';
import {
  AuctionSystemPlayer,
  AuctionSystemTeam,
} from '../../types/auctionSystem';
import {
  ComputedTeamMetrics,
  DEFAULT_PLAYER_SILHOUETTE,
  DEFAULT_TEAM_CREST,
  formatPoints,
} from '../../lib/auctionPointsEngine';

interface AuctionTeamsAutoScrollTableProps {
  teamMetrics: ComputedTeamMetrics[];
  activeBidderTeamId?: string | null;
  showTeamLogo?: boolean;
  className?: string;
  maxVisibleRows?: number;
}

/**
 * Top-right live TEAMS | BALANCE | PLAYERS broadcast leaderboard matching the
 * vertical auto-scrolling marquee table from the live auction reference video.
 */
export function AuctionTeamsAutoScrollTable({
  teamMetrics,
  activeBidderTeamId,
  showTeamLogo = true,
  className = '',
  maxVisibleRows = 5,
}: AuctionTeamsAutoScrollTableProps) {
  const rowHeight = 56;
  const rowGap = 6;
  const slotHeight = rowHeight + rowGap;
  const shouldScroll = teamMetrics.length > maxVisibleRows;
  const listHeight = Math.min(Math.max(teamMetrics.length, 1), maxVisibleRows) * slotHeight - rowGap;

  // Duplicate rows for seamless infinite vertical marquee loop when > maxVisibleRows
  const renderedRows = useMemo(() => {
    if (!shouldScroll) return teamMetrics.map((m, i) => ({ m, idx: i + 1, key: `${m.team.id}-a` }));
    return [
      ...teamMetrics.map((m, i) => ({ m, idx: i + 1, key: `${m.team.id}-a` })),
      ...teamMetrics.map((m, i) => ({ m, idx: i + 1, key: `${m.team.id}-b` })),
    ];
  }, [shouldScroll, teamMetrics]);

  // Smooth readable scroll speed (~2.2s per team row)
  const durationSec = Math.max(12, teamMetrics.length * 2.4);

  return (
    <div
      className={`w-[680px] rounded-xl overflow-hidden border-2 border-[#facc15]/85 shadow-[0_18px_50px_rgba(0,0,0,0.85)] bg-[#090406]/92 ${className}`}
    >
      {/* Fixed Gold/Black Header Strip */}
      <div className="grid grid-cols-[1fr_148px_122px] items-center h-[46px] px-4 bg-gradient-to-r from-[#facc15] via-[#f59e0b] to-[#facc15] text-black font-black text-[18px] tracking-[0.14em] uppercase border-b-2 border-[#7f1d1d]">
        <div className="pl-1">TEAMS</div>
        <div className="text-center">BALANCE</div>
        <div className="text-center">PLAYERS</div>
      </div>

      {/* Viewport with seamless vertical auto-scroll */}
      <div
        className="relative overflow-hidden px-2.5 py-2.5"
        style={{ height: listHeight + 20 }}
      >
        {teamMetrics.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[18px] font-black text-amber-200/70 uppercase tracking-widest">
            NO TEAMS ADDED YET
          </div>
        ) : (
          <div
            className={shouldScroll ? 'auc-sys-teams-marquee flex flex-col' : 'flex flex-col'}
            style={{
              gap: rowGap,
              ...(shouldScroll ? { animationDuration: `${durationSec}s` } : {}),
            }}
          >
            {renderedRows.map(({ m, idx, key }) => {
              const isActiveBidder = Boolean(activeBidderTeamId && m.team.id === activeBidderTeamId);
              return (
                <div
                  key={key}
                  className={`grid grid-cols-[1fr_148px_122px] items-center rounded-md overflow-hidden border transition-colors ${
                    isActiveBidder
                      ? 'auc-sys-bidder-active border-[#fde047] bg-gradient-to-r from-[#991b1b] via-[#b91c1c] to-[#7f1d1d]'
                      : 'border-[#f59e0b]/35 bg-gradient-to-r from-[#18070a] via-[#26090e] to-[#130507]'
                  }`}
                  style={{ height: rowHeight }}
                >
                  {/* Rank + Team Name */}
                  <div className="flex items-center gap-2.5 px-3 min-w-0 h-full">
                    <span
                      className={`text-[18px] font-black tabular-nums shrink-0 ${
                        isActiveBidder ? 'text-[#fde047]' : 'text-[#f59e0b]'
                      }`}
                    >
                      {String(idx).padStart(2, '0')}
                    </span>
                    <span className="text-[19px] font-black text-white uppercase tracking-tight truncate">
                      {m.team.name}
                    </span>
                  </div>

                  {/* Balance Points Box (Gold High Contrast) */}
                  <div className="h-full flex items-center justify-center bg-gradient-to-b from-[#fde047] via-[#facc15] to-[#eab308] text-black font-black text-[23px] tabular-nums border-x-2 border-black/70">
                    {formatPoints(m.remainingPoints)}
                  </div>

                  {/* Players Count + Team Logo */}
                  <div className="h-full flex items-center justify-between px-2.5 bg-black/70">
                    <span className="min-w-[36px] h-[34px] px-1.5 rounded bg-[#991b1b] border border-[#facc15]/60 text-white font-black text-[20px] tabular-nums flex items-center justify-center">
                      {m.playersPurchased}
                    </span>
                    {showTeamLogo && (
                      <img
                        src={m.team.logo || DEFAULT_TEAM_CREST}
                        alt={m.team.name}
                        className="w-[42px] h-[42px] rounded-full object-contain bg-black/80 border border-[#facc15]/70 p-0.5 shrink-0"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface AuctionSoldPlayersTickerProps {
  players: AuctionSystemPlayer[];
  teams: AuctionSystemTeam[];
  tournamentName: string;
  showTeamLogo?: boolean;
  className?: string;
  heightClassName?: string;
}

/**
 * Full-width bottom SOLD PLAYERS horizontal marquee ticker matching the exact
 * continuous auto-scrolling sold strip from the reference video.
 */
export function AuctionSoldPlayersTicker({
  players,
  teams,
  tournamentName,
  showTeamLogo = true,
  className = '',
  heightClassName = 'h-[56px]',
}: AuctionSoldPlayersTickerProps) {
  const soldPlayers = useMemo(
    () =>
      players
        .filter((p) => p.status === 'sold')
        .sort((a, b) => (b.soldAt || 0) - (a.soldAt || 0)),
    [players]
  );

  const teamById = useMemo(() => {
    const map = new Map<string, AuctionSystemTeam>();
    for (const t of teams) map.set(t.id, t);
    return map;
  }, [teams]);

  // Ensure enough items so the infinite marquee never shows an empty gap
  const tickerItems = useMemo(() => {
    if (soldPlayers.length === 0) return [];
    const minCount = 8;
    const base: AuctionSystemPlayer[] = [];
    while (base.length < minCount) {
      base.push(...soldPlayers);
    }
    return base;
  }, [soldPlayers]);

  const durationSec = Math.max(22, tickerItems.length * 4.2);

  return (
    <div
      className={`${heightClassName} w-full flex items-stretch overflow-hidden border-t-2 border-b-2 border-[#facc15] bg-[#0a0406]/95 shadow-[0_-10px_34px_rgba(0,0,0,0.85)] ${className}`}
    >
      {/* Fixed Left SOLD PLAYERS Label */}
      <div className="shrink-0 px-6 flex items-center justify-center bg-gradient-to-r from-[#facc15] via-[#f59e0b] to-[#facc15] text-black font-black text-[20px] tracking-[0.14em] uppercase border-r-2 border-black z-10 shadow-[6px_0_18px_rgba(0,0,0,0.6)]">
        SOLD PLAYERS
      </div>

      {/* Infinite Smooth Horizontal Marquee */}
      <div className="flex-1 overflow-hidden relative flex items-center">
        {soldPlayers.length === 0 ? (
          <div
            className="auc-sys-sold-ticker-track flex items-center whitespace-nowrap"
            style={{ animationDuration: '28s' }}
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex items-center gap-8 px-10 text-[20px] font-black tracking-[0.2em] text-amber-200 uppercase"
              >
                <span className="text-[#facc15]">★ STAR EVENT LIVE ★</span>
                <span className="text-white">{tournamentName}</span>
                <span className="text-red-400">• LIVE AUCTION IN PROGRESS •</span>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="auc-sys-sold-ticker-track flex items-center whitespace-nowrap"
            style={{ animationDuration: `${durationSec}s` }}
          >
            {[0, 1].map((pass) => (
              <div key={pass} className="flex items-center">
                {tickerItems.map((p, idx) => {
                  const winTeam = p.soldToTeamId ? teamById.get(p.soldToTeamId) : undefined;
                  const teamLabel = winTeam?.name || p.soldToTeamName || 'TEAM';
                  return (
                    <div
                      key={`${pass}-${p.id}-${idx}`}
                      className="flex items-center h-[42px] mr-5 rounded-md overflow-hidden border border-[#f59e0b]/70 bg-gradient-to-r from-[#1c070b] to-[#0b0406] shrink-0"
                    >
                      <span className="px-4 text-[18px] font-black text-white uppercase tracking-wide">
                        {p.name}
                      </span>
                      <span className="h-full px-3.5 flex items-center bg-gradient-to-b from-[#fde047] to-[#eab308] text-black font-black text-[19px] tabular-nums border-x border-black/60">
                        {formatPoints(p.soldPoints)}
                      </span>
                      <span className="h-full px-3.5 flex items-center gap-2 bg-gradient-to-r from-[#991b1b] to-[#7f1d1d] text-white font-black text-[16px] uppercase tracking-wide">
                        {showTeamLogo && winTeam?.logo && (
                          <img
                            src={winTeam.logo}
                            alt={teamLabel}
                            className="w-6 h-6 rounded-full object-contain bg-black/70 border border-[#facc15]/60 p-0.5"
                          />
                        )}
                        <span>{teamLabel}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface AuctionPlayerLowerThirdProps {
  player: AuctionSystemPlayer;
  currentBidDisplay: number;
  bidStarted: boolean;
  isSold: boolean;
  isUnsold: boolean;
  winningTeam: AuctionSystemTeam | null;
  bidPulseKey: number;
  bidDeltaBadge: number | null;
  soldCelebrationKey: number;
  showTeamLogo?: boolean;
}

/**
 * Bottom-left broadcast player card matching the reference video's slanted
 * entrance choreography:
 * 1) Player photo rises into its rounded frame.
 * 2) Role pill pops in above the name strip.
 * 3) White/Red name & city bars wipe left-to-right.
 * 4) Left price badge slides out showing BASE POINTS -> flips to CURRENT BID
 *    (with floating +DELTA PTS) -> flips to SOLD TO (with winning team crest
 *    stamp!) or UNSOLD.
 */
export function AuctionPlayerLowerThird({
  player,
  currentBidDisplay,
  bidStarted,
  isSold,
  isUnsold,
  winningTeam,
  bidPulseKey,
  bidDeltaBadge,
  soldCelebrationKey,
  showTeamLogo = true,
}: AuctionPlayerLowerThirdProps) {
  const badgePhase: 'base' | 'bid' | 'sold' | 'unsold' = isSold
    ? 'sold'
    : isUnsold
    ? 'unsold'
    : bidStarted || currentBidDisplay > (player.customBasePoints || 0)
    ? 'bid'
    : 'base';

  const badgeTitle =
    badgePhase === 'sold'
      ? 'SOLD TO'
      : badgePhase === 'unsold'
      ? 'STATUS'
      : badgePhase === 'bid'
      ? 'CURRENT BID'
      : 'BASE POINTS';

  const badgeHeaderClass =
    badgePhase === 'sold'
      ? 'bg-gradient-to-r from-[#16a34a] via-[#22c55e] to-[#16a34a] text-white'
      : badgePhase === 'unsold'
      ? 'bg-gradient-to-r from-[#dc2626] via-[#ef4444] to-[#dc2626] text-white'
      : badgePhase === 'bid'
      ? 'bg-gradient-to-r from-[#dc2626] via-[#b91c1c] to-[#dc2626] text-[#fde047]'
      : 'bg-gradient-to-r from-[#facc15] via-[#f59e0b] to-[#facc15] text-black';

  return (
    <div
      key={`player-lt-${player.id}`}
      className="relative flex items-end z-20"
    >
      {/* Left Sliding / Flipping Price Badge (BASE POINTS -> CURRENT BID -> SOLD TO -> UNSOLD) */}
      <div className="auc-sys-price-slide relative mb-[10px] -mr-[18px] z-10">
        <div
          key={`badge-${badgePhase}-${bidPulseKey}-${soldCelebrationKey}`}
          className={`auc-sys-badge-flip relative w-[212px] rounded-l-xl overflow-hidden border-2 shadow-[0_14px_40px_rgba(0,0,0,0.85)] ${
            badgePhase === 'sold'
              ? 'border-[#4ade80] shadow-[0_0_32px_rgba(34,197,94,0.65)]'
              : badgePhase === 'unsold'
              ? 'border-red-500 shadow-[0_0_28px_rgba(220,38,38,0.65)]'
              : 'border-[#facc15]'
          }`}
        >
          {bidDeltaBadge !== null && badgePhase === 'bid' && (
            <div className="auc-sys-delta-float absolute -top-9 left-1/2 -translate-x-1/2 px-3.5 py-0.5 rounded-full bg-[#facc15] text-black font-black text-[20px] shadow-[0_4px_18px_rgba(250,204,21,0.75)] whitespace-nowrap z-30">
              +{formatPoints(bidDeltaBadge)}
            </div>
          )}

          {/* Badge Header */}
          <div
            className={`px-3 py-1.5 text-center text-[17px] font-black tracking-[0.14em] uppercase ${badgeHeaderClass}`}
          >
            {badgeTitle}
          </div>

          {/* Badge Value */}
          <div className="relative bg-gradient-to-b from-[#0b0406] via-[#1c070b] to-[#080304] px-3 py-3 text-center min-h-[78px] flex flex-col items-center justify-center">
            {badgePhase === 'unsold' ? (
              <div className="text-[36px] font-black tracking-[0.12em] text-red-500 leading-none uppercase">
                UNSOLD
              </div>
            ) : (
              <>
                <div
                  className={`font-black tabular-nums leading-none drop-shadow-[0_4px_14px_rgba(0,0,0,0.8)] ${
                    badgePhase === 'sold' ? 'text-[46px] text-[#fde047]' : 'text-[46px] text-white'
                  }`}
                >
                  {formatPoints(currentBidDisplay)}
                </div>
                <div className="text-[11px] font-black tracking-[0.24em] text-amber-300 uppercase mt-1">
                  {badgePhase === 'sold' ? 'SOLD POINTS' : 'POINTS'}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Player Photo Frame (rises smoothly above the horizontal bar) */}
      <div className="relative w-[228px] h-[256px] shrink-0 rounded-2xl overflow-hidden border-[3px] border-[#facc15] bg-gradient-to-b from-[#2b0c12] to-[#080304] shadow-[0_18px_48px_rgba(0,0,0,0.9)] z-20 auc-sys-photo-rise">
        <img
          src={player.photo || DEFAULT_PLAYER_SILHOUETTE}
          alt={player.name}
          className={`w-full h-full object-cover object-top ${
            isUnsold ? 'grayscale contrast-125 opacity-75' : ''
          }`}
        />

        {/* Jersey Number Pill */}
        <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-[#dc2626] border border-[#fde047] text-white font-black text-[16px] tracking-widest shadow">
          #{player.number || '01'}
        </div>

        {/* SOLD Team Logo Stamp overlay on photo (matches 00:25-00:27 of reference video) */}
        {isSold && (
          <div
            key={`crest-${soldCelebrationKey}`}
            className="auc-sys-sold-crest absolute bottom-2 right-2 flex items-center gap-2 px-2 py-1.5 rounded-xl bg-black/88 border-2 border-[#4ade80] shadow-[0_0_24px_rgba(74,222,128,0.6)]"
          >
            {showTeamLogo && (
              <img
                src={winningTeam?.logo || DEFAULT_TEAM_CREST}
                alt={winningTeam?.name || 'Sold'}
                className="w-11 h-11 rounded-lg object-contain bg-black p-0.5"
              />
            )}
            <span className="text-[14px] font-black tracking-[0.14em] text-[#4ade80] uppercase pr-1">
              SOLD
            </span>
          </div>
        )}

        {/* UNSOLD stamp on photo */}
        {isUnsold && (
          <div
            key={`unsold-photo-${soldCelebrationKey}`}
            className="auc-sys-sold-crest absolute inset-x-3 bottom-3 py-1.5 rounded-lg bg-red-600/95 border-2 border-white text-center font-black text-[22px] tracking-[0.2em] text-white uppercase shadow-lg"
          >
            UNSOLD
          </div>
        )}
      </div>

      {/* Right Slanted Info Stack (Role Pill + Name Wipe + City/Team Bar) */}
      <div className="relative flex flex-col justify-end mb-[10px] -ml-[10px] z-10 min-w-[460px] max-w-[660px]">
        {/* Role Pill floating above Name Bar */}
        <div className="pl-7 mb-1.5 flex items-center gap-2">
          <span className="auc-sys-role-pop inline-block px-5 py-1 rounded-t-md bg-gradient-to-r from-[#facc15] via-[#fde047] to-[#facc15] text-black font-black text-[18px] tracking-[0.16em] uppercase border-2 border-black shadow-md">
            {player.category || 'CRICKETER'}
          </span>
          {player.age && (
            <span className="auc-sys-role-pop inline-block px-3 py-1 rounded-t-md bg-black/90 border border-[#f59e0b]/60 text-amber-200 font-black text-[15px] uppercase tracking-wider">
              AGE {player.age}
            </span>
          )}
        </div>

        {/* Name Bar (horizontal left-to-right wipe!) */}
        <div className="auc-sys-card-wipe relative overflow-hidden bg-gradient-to-r from-white via-[#fef3c7] to-white border-y-2 border-r-4 border-[#facc15] pl-8 pr-8 py-2.5 shadow-[0_12px_34px_rgba(0,0,0,0.8)] rounded-tr-xl">
          <div className="auc-sys-sheen pointer-events-none" />
          <h1 className="text-[44px] font-black text-[#0a0406] uppercase tracking-tight leading-none truncate">
            {player.name}
          </h1>
        </div>

        {/* Bottom Sub Bar (City / Stats / Winning Team when sold or bidding!) */}
        <div className="auc-sys-card-wipe-delay relative overflow-hidden flex items-center justify-between gap-4 bg-gradient-to-r from-[#991b1b] via-[#dc2626] to-[#7f1d1d] border-b-2 border-r-4 border-[#facc15] pl-8 pr-6 py-2 rounded-br-xl shadow-[0_10px_28px_rgba(0,0,0,0.8)]">
          <div className="text-[22px] font-black text-white uppercase tracking-[0.12em] truncate">
            {isSold && winningTeam
              ? `SOLD TO • ${winningTeam.name}`
              : winningTeam && badgePhase === 'bid'
              ? `HIGHEST BID • ${winningTeam.name}`
              : player.city || player.stats || 'LIVE AUCTION PLAYER'}
          </div>
          {winningTeam && showTeamLogo && (isSold || badgePhase === 'bid') && (
            <img
              src={winningTeam.logo || DEFAULT_TEAM_CREST}
              alt={winningTeam.name}
              className="w-8 h-8 rounded-full object-contain bg-black/80 border border-[#facc15] p-0.5 shrink-0"
            />
          )}
        </div>
      </div>
    </div>
  );
}
