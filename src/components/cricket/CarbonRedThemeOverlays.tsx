import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type {
  CricketMatch,
  InningsState,
  Player,
  Team,
  Tournament,
} from '../../types/cricketSuite';

const MATCH_SUMMARY_BG = '/assets/aistudio/match_summery_79797bab.png';
const BATTING_CARD_BG = '/assets/aistudio/1st_innings_batting_card_9071b6c4.png';
const VERSUS_LOGO_BG = '/assets/aistudio/verius_with_logo_e8f159cc.png';
const PLAYING_XI_BG = '/assets/aistudio/Playing_xi_9de161e1.png';
const NEED_CARD_BG = '/assets/aistudio/need_13a77d5d.png';

const STAGE_WIDTH = 1280;
const STAGE_HEIGHT = 720;

const BATTING_ROW_BANDS = [
  { top: '23.87%', height: '4.62%' },
  { top: '29.20%', height: '4.62%' },
  { top: '34.53%', height: '4.63%' },
  { top: '39.87%', height: '4.57%' },
  { top: '45.20%', height: '4.58%' },
  { top: '50.49%', height: '4.62%' },
  { top: '55.82%', height: '4.62%' },
  { top: '61.16%', height: '4.62%' },
  { top: '66.49%', height: '4.62%' },
  { top: '71.82%', height: '4.58%' },
  { top: '77.16%', height: '4.57%' },
] as const;

const PLAYING_XI_ROW_BANDS = [
  { top: '27.78%', height: '4.66%' },
  { top: '33.20%', height: '4.67%' },
  { top: '38.62%', height: '4.67%' },
  { top: '44.04%', height: '4.67%' },
  { top: '49.47%', height: '4.66%' },
  { top: '54.89%', height: '4.67%' },
  { top: '60.31%', height: '4.67%' },
  { top: '65.73%', height: '4.67%' },
  { top: '71.16%', height: '4.66%' },
  { top: '76.58%', height: '4.66%' },
  { top: '82.00%', height: '4.67%' },
] as const;

function CarbonRedOverlayStage({
  bgSrc,
  alt,
  children,
}: {
  bgSrc: string;
  alt: string;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setScale(Math.min(w / STAGE_WIDTH, h / STAGE_HEIGHT));
      }
    };
    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden pointer-events-none select-none"
    >
      <div
        className="relative shrink-0 overflow-hidden cr-anim-lw-card"
        style={{
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: "'Plus Jakarta Sans', 'Outfit', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
        }}
      >
        <img
          src={bgSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />
        <div className="absolute inset-0 z-10">{children}</div>
        {/* Broadcast Entrance Wipe Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.75) 35%, rgba(255,255,255,0.85) 55%, transparent 100%)',
          }}
        />
      </div>
    </div>
  );
}

function SilverBoxTeamLogo({
  team,
  fallbackCode,
  large = false,
}: {
  team?: Team;
  fallbackCode: string;
  large?: boolean;
}) {
  const code = (team?.shortName || team?.name || fallbackCode)
    .trim()
    .slice(0, 3)
    .toUpperCase();

  if (team?.logoUrl) {
    return (
      <img
        src={team.logoUrl}
        alt={team.name || code}
        referrerPolicy="no-referrer"
        className={`w-full h-full object-contain ${large ? 'p-2.5' : 'p-1.5'}`}
        style={{ filter: 'drop-shadow(0 3px 6px rgba(0, 0, 0, 0.45))' }}
      />
    );
  }

  return (
    <div
      className="w-full h-full flex items-center justify-center font-black uppercase tracking-tight text-zinc-950"
      style={{
        fontSize: large ? 34 : 22,
        textShadow: '0 1px 0 rgba(255, 255, 255, 0.55)',
      }}
    >
      {code}
    </div>
  );
}

function HalftoneCircleTeamLogo({
  team,
  fallbackCode,
  size,
}: {
  team?: Team;
  fallbackCode: string;
  size: number;
}) {
  const code = (team?.shortName || team?.name || fallbackCode)
    .trim()
    .slice(0, 3)
    .toUpperCase();

  if (team?.logoUrl) {
    return (
      <img
        src={team.logoUrl}
        alt={team.name || code}
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain"
        style={{
          filter: 'drop-shadow(0 10px 22px rgba(0, 0, 0, 0.85))',
        }}
      />
    );
  }

  return (
    <div
      className="rounded-full flex items-center justify-center font-black uppercase tracking-wider text-white"
      style={{
        width: Math.round(size * 0.86),
        height: Math.round(size * 0.86),
        fontSize: Math.round(size * 0.24),
        background: 'radial-gradient(circle at 30% 25%, #27272a 0%, #09090b 85%)',
        border: '3px solid rgba(255, 255, 255, 0.72)',
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.75)',
      }}
    >
      {code}
    </div>
  );
}

function getExtrasBreakdown(inn: InningsState) {
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;
  let penalty = 0;
  for (const b of inn.balls) {
    if (b.extraType === 'WD') wides += b.extraRuns;
    else if (b.extraType === 'NB') noBalls += b.extraRuns;
    else if (b.extraType === 'BYE') byes += b.extraRuns;
    else if (b.extraType === 'LB') legByes += b.extraRuns;
    else if (b.extraType === 'PENALTY') penalty += b.extraRuns;
  }
  return {
    total: wides + noBalls + byes + legByes + penalty,
    wides,
    noBalls,
    byes,
    legByes,
  };
}

function formatRoleBadge(player: Player): string {
  if (player.isCaptain && player.isWicketKeeper) return '(C/WK)';
  if (player.isCaptain) return '(C)';
  if (player.isWicketKeeper) return '(WK)';
  return '';
}

/* ============================================================================
 * 1. MATCH SUMMARY OVERLAY (match_summery_79797bab.png)
 * ============================================================================ */
export interface CarbonRedMatchSummaryOverlayProps {
  match: CricketMatch;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
}

export function CarbonRedMatchSummaryOverlay({
  match,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
}: CarbonRedMatchSummaryOverlayProps) {
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const inn1BatTeam = teamMap.get(inn1.battingTeamId) ?? teamMap.get(match.team1Id);
  const inn1BowlTeam = teamMap.get(inn1.bowlingTeamId) ?? teamMap.get(match.team2Id);
  const inn2BatTeam = teamMap.get(inn2.battingTeamId) ?? teamMap.get(match.team2Id);
  const inn2BowlTeam = teamMap.get(inn2.bowlingTeamId) ?? teamMap.get(match.team1Id);

  const inn1BatCard = computeBattingCard(inn1, inn1BatTeam);
  const inn1BowlCard = computeBowlingCard(inn1, inn1BowlTeam);
  const inn2BatCard = computeBattingCard(inn2, inn2BatTeam);
  const inn2BowlCard = computeBowlingCard(inn2, inn2BowlTeam);

  const topBatters = (card: ReturnType<typeof computeBattingCard>) =>
    [...card]
      .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut || r.isStriker || r.isNonStriker)
      .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
      .slice(0, 4);

  const topBowlers = (card: ReturnType<typeof computeBowlingCard>) =>
    [...card]
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
      .slice(0, 4);

  const inn1TopBat = topBatters(inn1BatCard);
  const inn1TopBowl = topBowlers(inn1BowlCard);
  const inn2Started =
    match.currentInningsIndex === 1 ||
    inn2.legalBalls > 0 ||
    inn2.runs > 0 ||
    inn2.wickets > 0;
  const inn2TopBat = inn2Started ? topBatters(inn2BatCard) : [];
  const inn2TopBowl = inn2Started ? topBowlers(inn2BowlCard) : [];

  const target = inn2.target ?? inn1.runs + 1;
  const remBalls = Math.max(0, inn2.maxOvers * 6 - inn2.legalBalls);
  const needRuns = Math.max(0, target - inn2.runs);

  const footerText = (() => {
    if (match.status === 'completed' || match.resultText?.trim()) {
      const clean = (match.resultText || '').replace(/!+/g, '').trim();
      if (clean) return clean.toUpperCase();
      if (inn1.runs === inn2.runs) return 'MATCH TIED';
      const winner = inn1.runs > inn2.runs ? inn1BatTeam : inn2BatTeam;
      return `${(winner?.name || 'WINNER').toUpperCase()} WON THE MATCH`;
    }
    if (inn2Started) {
      return `${(inn2BatTeam?.name || 'TEAM 2').toUpperCase()} NEED ${needRuns} RUNS FROM ${remBalls} BALLS (TARGET ${target})`;
    }
    return `${(inn1BatTeam?.name || 'TEAM 1').toUpperCase()} ${inn1.runs}/${inn1.wickets} (${formatOvers(inn1.legalBalls)} OV) • CRR ${calcRunRate(inn1.runs, inn1.legalBalls)}`;
  })();

  const headerSubline = `${(inn1BatTeam?.shortName || 'T1').toUpperCase()} VS ${(inn2BatTeam?.shortName || 'T2').toUpperCase()}${match.matchLabel ? ` • ${match.matchLabel.toUpperCase()}` : ''}`;

  return (
    <CarbonRedOverlayStage bgSrc={MATCH_SUMMARY_BG} alt="Match Summary Broadcast Overlay">
      {/* Top-Left Silver Logo Box 1 */}
      <div
        className="absolute flex items-center justify-center overflow-hidden"
        style={{ left: '20.25%', top: '6.27%', width: '6.17%', height: '11.51%' }}
      >
        <SilverBoxTeamLogo team={inn1BatTeam} fallbackCode="T1" />
      </div>

      {/* Top-Left Silver Logo Box 2 */}
      <div
        className="absolute flex items-center justify-center overflow-hidden"
        style={{ left: '28.20%', top: '6.27%', width: '6.20%', height: '11.51%' }}
      >
        <SilverBoxTeamLogo team={inn2BatTeam} fallbackCode="T2" />
      </div>

      {/* Top-Right Header (above thin white divider line at Y=18.44%) */}
      <div
        className="absolute flex flex-col justify-center items-end text-right pr-2"
        style={{ left: '36.2%', top: '4.0%', width: '43.4%', height: '13.4%' }}
      >
        <span
          className="font-extrabold uppercase tracking-[0.16em] truncate max-w-full"
          style={{ fontSize: 12.5, color: '#E5C97B' }}
        >
          {(tournament?.name || channelTitle).toUpperCase()}
        </span>
        <span
          className="font-black uppercase tracking-wide text-white leading-tight mt-0.5"
          style={{ fontSize: 31, textShadow: '0 2px 10px rgba(0,0,0,0.65)' }}
        >
          MATCH SUMMARY
        </span>
        <span
          className="font-bold uppercase tracking-wider text-zinc-300 truncate max-w-full mt-0.5"
          style={{ fontSize: 12 }}
        >
          {headerSubline}
        </span>
      </div>

      {/* INNINGS 1 HEADER BAND (aligned with left accent bar Y=21.29%..28.62%) */}
      <div
        className="absolute flex items-center justify-between gap-4 px-2"
        style={{ left: '20.3%', top: '21.3%', width: '59.0%', height: '7.35%' }}
      >
        <div className="flex flex-col min-w-0">
          <span
            className="font-black uppercase tracking-wide text-white truncate leading-none"
            style={{ fontSize: 22 }}
          >
            {(inn1BatTeam?.name || 'TEAM 1').toUpperCase()}
          </span>
          <span
            className="font-bold uppercase tracking-[0.14em] text-zinc-400 mt-1 leading-none"
            style={{ fontSize: 10.5 }}
          >
            1ST INNINGS
          </span>
        </div>
        <div className="flex items-baseline gap-2.5 shrink-0 tabular-nums">
          <span
            className="font-black text-white leading-none"
            style={{ fontSize: 28 }}
          >
            {inn1.runs}-{inn1.wickets}
          </span>
          <span
            className="font-extrabold uppercase leading-none"
            style={{ fontSize: 13.5, color: '#E5C97B' }}
          >
            ({formatOvers(inn1.legalBalls)} OV)
          </span>
        </div>
      </div>

      {/* INNINGS 1 TOP BATTERS (Left of dashed divider X=49.75%) */}
      <div
        className="absolute flex flex-col justify-between py-1"
        style={{ left: '20.6%', top: '30.3%', width: '27.6%', height: '21.5%' }}
      >
        {inn1TopBat.length > 0 ? (
          inn1TopBat.map((b) => (
            <div
              key={b.playerId}
              className="flex items-center justify-between gap-2 border-b border-white/10 pb-1 last:border-b-0"
            >
              <span
                className="font-bold uppercase text-white truncate"
                style={{ fontSize: 14 }}
              >
                {b.playerName}
                {!b.isOut ? '*' : ''}
              </span>
              <span className="shrink-0 tabular-nums font-black text-white" style={{ fontSize: 15 }}>
                {b.runs}{' '}
                <span className="font-semibold text-zinc-400" style={{ fontSize: 12 }}>
                  ({b.balls})
                </span>
              </span>
            </div>
          ))
        ) : (
          <div className="my-auto text-xs font-bold uppercase tracking-wider text-zinc-400">
            NO BATTING STATS YET
          </div>
        )}
      </div>

      {/* INNINGS 1 TOP BOWLERS (Right of dashed divider X=49.75%) */}
      <div
        className="absolute flex flex-col justify-between py-1"
        style={{ left: '51.4%', top: '30.3%', width: '27.6%', height: '21.5%' }}
      >
        {inn1TopBowl.length > 0 ? (
          inn1TopBowl.map((bw) => (
            <div
              key={bw.playerId}
              className="flex items-center justify-between gap-2 border-b border-white/10 pb-1 last:border-b-0"
            >
              <span
                className="font-bold uppercase text-white truncate"
                style={{ fontSize: 14 }}
              >
                {bw.playerName}
              </span>
              <span className="shrink-0 tabular-nums font-black text-white" style={{ fontSize: 15 }}>
                {bw.wickets}-{bw.runs}{' '}
                <span className="font-semibold text-zinc-400" style={{ fontSize: 12 }}>
                  ({bw.overs})
                </span>
              </span>
            </div>
          ))
        ) : (
          <div className="my-auto text-xs font-bold uppercase tracking-wider text-zinc-400">
            NO BOWLING STATS YET
          </div>
        )}
      </div>

      {/* INNINGS 2 HEADER BAND (aligned with left accent bar Y=55.24%..62.58%) */}
      <div
        className="absolute flex items-center justify-between gap-4 px-2"
        style={{ left: '20.3%', top: '55.25%', width: '59.0%', height: '7.35%' }}
      >
        <div className="flex flex-col min-w-0">
          <span
            className="font-black uppercase tracking-wide text-white truncate leading-none"
            style={{ fontSize: 22 }}
          >
            {(inn2BatTeam?.name || 'TEAM 2').toUpperCase()}
          </span>
          <span
            className="font-bold uppercase tracking-[0.14em] text-zinc-400 mt-1 leading-none"
            style={{ fontSize: 10.5 }}
          >
            2ND INNINGS
          </span>
        </div>
        <div className="flex items-baseline gap-2.5 shrink-0 tabular-nums">
          {inn2Started ? (
            <>
              <span
                className="font-black text-white leading-none"
                style={{ fontSize: 28 }}
              >
                {inn2.runs}-{inn2.wickets}
              </span>
              <span
                className="font-extrabold uppercase leading-none"
                style={{ fontSize: 13.5, color: '#E5C97B' }}
              >
                ({formatOvers(inn2.legalBalls)} OV)
              </span>
            </>
          ) : (
            <span
              className="font-black uppercase tracking-wider text-zinc-300 leading-none"
              style={{ fontSize: 18 }}
            >
              YET TO BAT
            </span>
          )}
        </div>
      </div>

      {/* INNINGS 2 TOP BATTERS (Left of dashed divider X=49.63%) */}
      <div
        className="absolute flex flex-col justify-between py-1"
        style={{ left: '20.6%', top: '65.6%', width: '27.6%', height: '21.5%' }}
      >
        {inn2TopBat.length > 0 ? (
          inn2TopBat.map((b) => (
            <div
              key={b.playerId}
              className="flex items-center justify-between gap-2 border-b border-white/10 pb-1 last:border-b-0"
            >
              <span
                className="font-bold uppercase text-white truncate"
                style={{ fontSize: 14 }}
              >
                {b.playerName}
                {!b.isOut ? '*' : ''}
              </span>
              <span className="shrink-0 tabular-nums font-black text-white" style={{ fontSize: 15 }}>
                {b.runs}{' '}
                <span className="font-semibold text-zinc-400" style={{ fontSize: 12 }}>
                  ({b.balls})
                </span>
              </span>
            </div>
          ))
        ) : (
          <div className="my-auto space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider" style={{ color: '#E5C97B' }}>
              {inn2Started ? 'NO BATTING STATS YET' : `TARGET: ${target} RUNS`}
            </p>
            {!inn2Started && (
              <p className="text-[11px] font-semibold uppercase text-zinc-400">
                IN {inn2.maxOvers} OVERS
              </p>
            )}
          </div>
        )}
      </div>

      {/* INNINGS 2 TOP BOWLERS (Right of dashed divider X=49.63%) */}
      <div
        className="absolute flex flex-col justify-between py-1"
        style={{ left: '51.4%', top: '65.6%', width: '27.6%', height: '21.5%' }}
      >
        {inn2TopBowl.length > 0 ? (
          inn2TopBowl.map((bw) => (
            <div
              key={bw.playerId}
              className="flex items-center justify-between gap-2 border-b border-white/10 pb-1 last:border-b-0"
            >
              <span
                className="font-bold uppercase text-white truncate"
                style={{ fontSize: 14 }}
              >
                {bw.playerName}
              </span>
              <span className="shrink-0 tabular-nums font-black text-white" style={{ fontSize: 15 }}>
                {bw.wickets}-{bw.runs}{' '}
                <span className="font-semibold text-zinc-400" style={{ fontSize: 12 }}>
                  ({bw.overs})
                </span>
              </span>
            </div>
          ))
        ) : (
          <div className="my-auto text-xs font-bold uppercase tracking-wider text-zinc-400">
            {inn2Started ? 'NO BOWLING STATS YET' : '2ND INNINGS YET TO BEGIN'}
          </div>
        )}
      </div>

      {/* BOTTOM METALLIC SILVER BAR (Y=89.91%..95.02%) */}
      <div
        className="absolute flex items-center justify-center px-5"
        style={{ left: '19.0%', top: '89.91%', width: '61.4%', height: '5.11%' }}
      >
        <span
          className="font-black uppercase tracking-wider truncate text-center"
          style={{
            fontSize: 16,
            color: '#09090B',
            textShadow: '0 1px 0 rgba(255,255,255,0.45)',
          }}
        >
          {footerText}
        </span>
      </div>
    </CarbonRedOverlayStage>
  );
}

/* ============================================================================
 * 2. 1ST INNINGS BATTING CARD OVERLAY (1st_innings_batting_card_9071b6c4.png)
 * ============================================================================ */
export interface CarbonRedBattingCardOverlayProps {
  match: CricketMatch;
  innings: InningsState;
  inningsLabel: string;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
}

export function CarbonRedBattingCardOverlay({
  match,
  innings,
  inningsLabel,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
}: CarbonRedBattingCardOverlayProps) {
  const batTeam = teamMap.get(innings.battingTeamId) ?? teamMap.get(match.team1Id);
  const bowlTeam = teamMap.get(innings.bowlingTeamId) ?? teamMap.get(match.team2Id);
  const rawCard = computeBattingCard(innings, batTeam);

  // Show all batters who batted/are at crease first, then remaining XI players up to 11 rows
  const battedRows = rawCard.filter(
    (r) => r.balls > 0 || r.runs > 0 || r.isOut || r.isStriker || r.isNonStriker
  );
  const battedIds = new Set(battedRows.map((r) => r.playerId));
  const remainingPlayers = (batTeam?.players ?? [])
    .filter((p) => !battedIds.has(p.id))
    .map((p) => ({
      playerId: p.id,
      playerName: p.name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      sr: '0.0',
      isOut: false,
      dismissalText: 'did not bat',
      isStriker: false,
      isNonStriker: false,
      hasBatted: false,
    }));

  const rows = [
    ...battedRows.map((r) => ({ ...r, hasBatted: true })),
    ...remainingPlayers,
  ].slice(0, 11);

  const extras = getExtrasBreakdown(innings);
  const crr = calcRunRate(innings.runs, innings.legalBalls);
  const subtitle = `${inningsLabel.toUpperCase()} • ${(tournament?.shortName || tournament?.name || channelTitle).toUpperCase()}`;

  return (
    <CarbonRedOverlayStage bgSrc={BATTING_CARD_BG} alt="1st Innings Batting Card Broadcast Overlay">
      {/* Top-Left Large Silver Logo Box (X=20.20%..30.13%, Y=3.51%..21.16%) */}
      <div
        className="absolute flex items-center justify-center overflow-hidden"
        style={{ left: '20.20%', top: '3.51%', width: '9.93%', height: '17.65%' }}
      >
        <SilverBoxTeamLogo team={batTeam} fallbackCode="BAT" large />
      </div>

      {/* Team Names aligned right around built-in golden "V" (X=57.27%..58.90%, Y=8.36%..10.89%) */}
      <div
        className="absolute flex items-center justify-end pr-2"
        style={{ left: '31.4%', top: '5.8%', width: '25.2%', height: '7.4%' }}
      >
        <span
          className="font-black uppercase tracking-wide text-white truncate text-right"
          style={{ fontSize: 20, textShadow: '0 2px 8px rgba(0,0,0,0.65)' }}
        >
          {(batTeam?.name || 'BATTING TEAM').toUpperCase()}
        </span>
      </div>

      <div
        className="absolute flex items-center justify-start pl-2"
        style={{ left: '59.5%', top: '5.8%', width: '20.4%', height: '7.4%' }}
      >
        <span
          className="font-black uppercase tracking-wide text-zinc-200 truncate text-left"
          style={{ fontSize: 20, textShadow: '0 2px 8px rgba(0,0,0,0.65)' }}
        >
          {(bowlTeam?.name || 'BOWLING TEAM').toUpperCase()}
        </span>
      </div>

      {/* Subtitle above horizontal header line (Y=18.44%) */}
      <div
        className="absolute flex items-center justify-center px-2"
        style={{ left: '47.5%', top: '13.1%', width: '32.4%', height: '4.6%' }}
      >
        <span
          className="font-extrabold uppercase tracking-[0.14em] truncate"
          style={{ fontSize: 11.5, color: '#E5C97B' }}
        >
          {subtitle}
        </span>
      </div>

      {/* Subtle column labels between header line (18.44%) and Row 1 (23.87%) */}
      <div
        className="absolute flex items-center"
        style={{ left: '20.6%', top: '19.5%', width: '59.4%', height: '3.4%' }}
      >
        <span className="w-[44%] font-bold uppercase tracking-widest text-zinc-400" style={{ fontSize: 10 }}>
          BATTER
        </span>
        <span className="w-[35%] font-bold uppercase tracking-widest text-zinc-400" style={{ fontSize: 10 }}>
          STATUS
        </span>
        <span className="w-[11%] text-right font-bold uppercase tracking-widest text-zinc-300" style={{ fontSize: 10 }}>
          R
        </span>
        <span className="w-[10%] text-right font-bold uppercase tracking-widest text-zinc-400 pr-2" style={{ fontSize: 10 }}>
          B
        </span>
      </div>

      {/* 11 PIXEL-ALIGNED BATTER ROWS MATCHING THE 11 RIGHT-SIDE ROW BARS */}
      {BATTING_ROW_BANDS.map((band, idx) => {
        const row = rows[idx];
        if (!row) return null;
        const isNotOutActive = row.hasBatted && !row.isOut;
        return (
          <div
            key={row.playerId}
            className="absolute flex items-center"
            style={{
              left: '20.6%',
              width: '59.4%',
              top: band.top,
              height: band.height,
            }}
          >
            {/* Batter Name */}
            <div className="w-[44%] pr-2 flex items-center gap-1.5 min-w-0">
              <span
                className="font-extrabold uppercase truncate leading-none"
                style={{
                  fontSize: 14.5,
                  color: row.hasBatted ? '#FFFFFF' : '#A1A1AA',
                }}
              >
                {row.playerName}
              </span>
              {isNotOutActive && (
                <span
                  className="font-black shrink-0 leading-none"
                  style={{ fontSize: 15, color: '#E5C97B' }}
                >
                  *
                </span>
              )}
            </div>

            {/* Dismissal / Status */}
            <div className="w-[35%] pr-2 min-w-0">
              <span
                className="block truncate leading-none font-semibold"
                style={{
                  fontSize: 11.5,
                  color: !row.hasBatted
                    ? '#71717A'
                    : isNotOutActive
                      ? '#E5C97B'
                      : '#D4D4D8',
                }}
              >
                {row.hasBatted ? row.dismissalText : 'did not bat'}
              </span>
            </div>

            {/* Runs + Balls aligned cleanly inside the right glowing row bar */}
            <div className="w-[21%] flex items-baseline justify-end gap-2.5 pr-2.5 tabular-nums">
              {row.hasBatted ? (
                <>
                  <span
                    className="font-black text-white leading-none text-right min-w-[34px]"
                    style={{ fontSize: 17.5 }}
                  >
                    {row.runs}
                  </span>
                  <span
                    className="font-bold text-zinc-200 leading-none text-right min-w-[32px]"
                    style={{ fontSize: 13 }}
                  >
                    ({row.balls})
                  </span>
                </>
              ) : (
                <span className="font-bold text-zinc-500 leading-none" style={{ fontSize: 13 }}>
                  —
                </span>
              )}
            </div>
          </div>
        );
      })}

      {/* FOOTER LEFT: Run Rate & Extras Breakdown */}
      <div
        className="absolute flex flex-col justify-center gap-1"
        style={{ left: '20.6%', top: '84.4%', width: '21.8%', height: '8.6%' }}
      >
        <span
          className="font-extrabold uppercase tracking-wider text-zinc-200 tabular-nums leading-none"
          style={{ fontSize: 12.5 }}
        >
          RUN RATE {crr}
        </span>
        <span
          className="font-semibold uppercase tracking-wide text-zinc-400 tabular-nums truncate leading-none"
          style={{ fontSize: 10.5 }}
        >
          WD {extras.wides} · NB {extras.noBalls} · B {extras.byes} · LB {extras.legByes}
        </span>
      </div>

      {/* FOOTER OVERS VALUE (aligned right beside built-in golden "OVERS" at Y=85.02%..87.02%) */}
      <div
        className="absolute flex items-center justify-end pr-2"
        style={{ left: '43.0%', top: '84.2%', width: '9.6%', height: '3.6%' }}
      >
        <span
          className="font-black text-white tabular-nums leading-none"
          style={{ fontSize: 17.5 }}
        >
          {formatOvers(innings.legalBalls)}
        </span>
      </div>

      {/* FOOTER EXTRAS VALUE (aligned right beside built-in golden "EXTRAS" at Y=89.42%..91.42%) */}
      <div
        className="absolute flex items-center justify-end pr-2"
        style={{ left: '43.0%', top: '88.6%', width: '9.6%', height: '3.6%' }}
      >
        <span
          className="font-black text-white tabular-nums leading-none"
          style={{ fontSize: 17.5 }}
        >
          {extras.total}
        </span>
      </div>

      {/* FOOTER TOTAL RUNS (left of built-in white dash at X=73.05%..74.20%, center Y=88.62%) */}
      <div
        className="absolute flex items-center justify-end pr-1"
        style={{ left: '62.0%', top: '84.0%', width: '10.6%', height: '9.2%' }}
      >
        <span
          className="font-black text-white tabular-nums leading-none"
          style={{ fontSize: 44, textShadow: '0 3px 12px rgba(0,0,0,0.65)' }}
        >
          {innings.runs}
        </span>
      </div>

      {/* FOOTER TOTAL WICKETS (right of built-in white dash at X=73.05%..74.20%, center Y=88.62%) */}
      <div
        className="absolute flex items-center justify-start pl-1"
        style={{ left: '74.8%', top: '84.0%', width: '5.4%', height: '9.2%' }}
      >
        <span
          className="font-black text-white tabular-nums leading-none"
          style={{ fontSize: 44, textShadow: '0 3px 12px rgba(0,0,0,0.65)' }}
        >
          {innings.wickets}
        </span>
      </div>
    </CarbonRedOverlayStage>
  );
}

/* ============================================================================
 * 3. VERSUS WITH LOGO OVERLAY (verius_with_logo_e8f159cc.png)
 * ============================================================================ */
export interface CarbonRedVersusWithLogoOverlayProps {
  team1?: Team;
  team2?: Team;
  tournament?: Tournament;
  match?: CricketMatch;
  channelTitle?: string;
}

export function CarbonRedVersusWithLogoOverlay({
  team1,
  team2,
  tournament,
  match,
  channelTitle = 'STAR EVENT LIVE',
}: CarbonRedVersusWithLogoOverlayProps) {
  const tournamentTitle = (tournament?.name || channelTitle).trim().toUpperCase();
  const titleFontSize =
    tournamentTitle.length <= 28
      ? 26
      : tournamentTitle.length <= 44
        ? 22
        : tournamentTitle.length <= 66
          ? 18.5
          : 16;

  const matchMetaParts = [
    match?.matchLabel ? match.matchLabel.trim().toUpperCase() : '',
    match?.stageBadge ? match.stageBadge.trim().toUpperCase() : '',
    match?.venue ? match.venue.trim().toUpperCase() : '',
  ].filter(Boolean);

  const bottomStripText =
    matchMetaParts.length > 0
      ? matchMetaParts.join(' • ')
      : `${(team1?.shortName || team1?.name || 'T1').toUpperCase()} VS ${(team2?.shortName || team2?.name || 'T2').toUpperCase()} • ${channelTitle.toUpperCase()}`;

  return (
    <CarbonRedOverlayStage bgSrc={VERSUS_LOGO_BG} alt="Versus With Logo Broadcast Overlay">
      {/* Tournament Name Header centered directly above the team logos & versus banner */}
      <div
        className="absolute flex items-center justify-center px-6"
        style={{ left: '4%', top: '8.2%', width: '92%', height: '12.6%' }}
      >
        <div
          className="inline-flex max-w-full items-center justify-center rounded-lg px-7 py-2.5"
          style={{
            background:
              'linear-gradient(180deg, rgba(30, 30, 34, 0.96) 0%, rgba(10, 10, 12, 0.98) 100%)',
            border: '1.5px solid rgba(228, 228, 231, 0.72)',
            boxShadow:
              '0 10px 28px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
          }}
        >
          <span
            className="font-black uppercase tracking-[0.06em] text-white text-center leading-snug line-clamp-2"
            style={{
              fontSize: titleFontSize,
              textShadow: '0 2px 10px rgba(0, 0, 0, 0.9)',
            }}
          >
            {tournamentTitle}
          </span>
        </div>
      </div>

      {/* Left Halftone Circle Logo (center X=26.29%, Y=45.6%) */}
      <div
        className="absolute flex items-center justify-center"
        style={{
          left: '26.29%',
          top: '45.6%',
          width: 174,
          height: 174,
          transform: 'translate(-50%, -50%)',
        }}
      >
        <HalftoneCircleTeamLogo team={team1} fallbackCode="T1" size={174} />
      </div>

      {/* Left Team Name cleanly over the dark bottom band of the metallic banner */}
      <div
        className="absolute flex items-center justify-center px-3"
        style={{ left: '9.4%', top: '63.0%', width: '33.8%', height: '9.6%' }}
      >
        <span
          className="font-black uppercase tracking-wide text-white truncate text-center"
          style={{
            fontSize: 25,
            textShadow: '0 3px 14px rgba(0, 0, 0, 0.95)',
          }}
        >
          {(team1?.name || 'TEAM 1').toUpperCase()}
        </span>
      </div>

      {/* Right Halftone Circle Logo (center X=73.20%, Y=45.6%) */}
      <div
        className="absolute flex items-center justify-center"
        style={{
          left: '73.20%',
          top: '45.6%',
          width: 174,
          height: 174,
          transform: 'translate(-50%, -50%)',
        }}
      >
        <HalftoneCircleTeamLogo team={team2} fallbackCode="T2" size={174} />
      </div>

      {/* Right Team Name cleanly over the dark bottom band of the metallic banner */}
      <div
        className="absolute flex items-center justify-center px-3"
        style={{ left: '56.3%', top: '63.0%', width: '33.8%', height: '9.6%' }}
      >
        <span
          className="font-black uppercase tracking-wide text-white truncate text-center"
          style={{
            fontSize: 25,
            textShadow: '0 3px 14px rgba(0, 0, 0, 0.95)',
          }}
        >
          {(team2?.name || 'TEAM 2').toUpperCase()}
        </span>
      </div>

      {/* Bottom Metallic Silver Pill Bar (X=33.17%..66.80%, Y=85.60%..90.36%) */}
      <div
        className="absolute flex items-center justify-center px-5"
        style={{ left: '33.3%', top: '85.60%', width: '33.4%', height: '4.76%' }}
      >
        <span
          className="font-black uppercase tracking-wider truncate text-center"
          style={{
            fontSize: 14.5,
            color: '#09090B',
            textShadow: '0 1px 0 rgba(255,255,255,0.45)',
          }}
        >
          {bottomStripText}
        </span>
      </div>
    </CarbonRedOverlayStage>
  );
}

/* ============================================================================
 * 4. PLAYING XI OVERLAY (Playing_xi_9de161e1.png)
 * ============================================================================ */
export interface CarbonRedPlayingXIOverlayProps {
  mode: 'Both Playing XI' | 'Batting Playing XI' | 'Bowling Playing XI';
  match: CricketMatch;
  leftTeam?: Team;
  rightTeam?: Team;
  tournament?: Tournament;
  tossWinnerTeam?: Team;
  channelTitle?: string;
}

export function CarbonRedPlayingXIOverlay({
  mode,
  match,
  leftTeam,
  rightTeam,
  tournament,
  tossWinnerTeam,
  channelTitle = 'STAR EVENT LIVE',
}: CarbonRedPlayingXIOverlayProps) {
  const leftPlayers = (leftTeam?.players ?? []).slice(0, 11);
  const rightPlayers = (rightTeam?.players ?? []).slice(0, 11);

  const leftDimmed = mode === 'Bowling Playing XI';
  const rightDimmed = mode === 'Batting Playing XI';

  const headingTitle =
    mode === 'Batting Playing XI'
      ? 'BATTING PLAYING XI'
      : mode === 'Bowling Playing XI'
        ? 'BOWLING PLAYING XI'
        : 'PLAYING XI';

  const footerText = (() => {
    const parts: string[] = [];
    if (tossWinnerTeam) {
      parts.push(
        `${(tossWinnerTeam.name || tossWinnerTeam.shortName).toUpperCase()} WON TOSS & CHOSE TO ${match.tossDecision.toUpperCase()}`
      );
    }
    if (match.venue?.trim()) {
      parts.push(match.venue.trim().toUpperCase());
    }
    if (parts.length === 0) {
      parts.push(
        `${(tournament?.name || channelTitle).toUpperCase()}${match.matchLabel ? ` • ${match.matchLabel.toUpperCase()}` : ''}`
      );
    }
    return parts.join(' • ');
  })();

  return (
    <CarbonRedOverlayStage bgSrc={PLAYING_XI_BG} alt="Playing XI Broadcast Overlay">
      {/* Top-Left Silver Logo Box 1 */}
      <div
        className="absolute flex items-center justify-center overflow-hidden"
        style={{ left: '20.25%', top: '6.27%', width: '6.17%', height: '11.51%' }}
      >
        <SilverBoxTeamLogo team={leftTeam} fallbackCode="T1" />
      </div>

      {/* Top-Left Silver Logo Box 2 */}
      <div
        className="absolute flex items-center justify-center overflow-hidden"
        style={{ left: '28.20%', top: '6.27%', width: '6.20%', height: '11.51%' }}
      >
        <SilverBoxTeamLogo team={rightTeam} fallbackCode="T2" />
      </div>

      {/* Top-Right Header (above white line at Y=18.44%) */}
      <div
        className="absolute flex flex-col justify-center items-end text-right pr-2"
        style={{ left: '36.2%', top: '4.0%', width: '43.4%', height: '13.4%' }}
      >
        <span
          className="font-extrabold uppercase tracking-[0.16em] truncate max-w-full"
          style={{ fontSize: 12.5, color: '#E5C97B' }}
        >
          {(tournament?.name || channelTitle).toUpperCase()}
        </span>
        <span
          className="font-black uppercase tracking-wide text-white leading-tight mt-0.5"
          style={{ fontSize: 30, textShadow: '0 2px 10px rgba(0,0,0,0.65)' }}
        >
          {headingTitle}
        </span>
        <span
          className="font-bold uppercase tracking-wider text-zinc-300 truncate max-w-full mt-0.5"
          style={{ fontSize: 12 }}
        >
          {match.matchLabel ? match.matchLabel.toUpperCase() : 'OFFICIAL SQUADS'}
        </span>
      </div>

      {/* Team Column Headers (between header line Y=18.44% and Row 1 Y=27.78%) */}
      <div
        className="absolute flex items-center px-1"
        style={{
          left: '20.8%',
          top: '20.8%',
          width: '28.6%',
          height: '5.5%',
          opacity: leftDimmed ? 0.45 : 1,
        }}
      >
        <span
          className="font-black uppercase tracking-wide truncate"
          style={{ fontSize: 18, color: '#E5C97B' }}
        >
          {(leftTeam?.name || 'TEAM 1').toUpperCase()}
        </span>
      </div>

      <div
        className="absolute flex items-center px-1"
        style={{
          left: '51.6%',
          top: '20.8%',
          width: '26.0%',
          height: '5.5%',
          opacity: rightDimmed ? 0.45 : 1,
        }}
      >
        <span
          className="font-black uppercase tracking-wide truncate"
          style={{ fontSize: 18, color: '#E5C97B' }}
        >
          {(rightTeam?.name || 'TEAM 2').toUpperCase()}
        </span>
      </div>

      {/* 11 PIXEL-ALIGNED PLAYER ROWS IN LEFT & RIGHT COLUMNS */}
      {PLAYING_XI_ROW_BANDS.map((band, idx) => {
        const pLeft = leftPlayers[idx];
        const pRight = rightPlayers[idx];
        const numLabel = String(idx + 1).padStart(2, '0');
        return (
          <div key={idx}>
            {/* Left Team Player Bar */}
            <div
              className="absolute flex items-center justify-between gap-2 px-2.5"
              style={{
                left: '20.8%',
                width: '28.6%',
                top: band.top,
                height: band.height,
                opacity: leftDimmed ? 0.4 : 1,
              }}
            >
              {pLeft ? (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="font-extrabold tabular-nums text-zinc-400 shrink-0"
                      style={{ fontSize: 11.5 }}
                    >
                      {numLabel}
                    </span>
                    <span
                      className="font-extrabold uppercase text-white truncate leading-none"
                      style={{ fontSize: 14 }}
                    >
                      {pLeft.name}
                    </span>
                  </div>
                  {formatRoleBadge(pLeft) && (
                    <span
                      className="font-black uppercase shrink-0 leading-none"
                      style={{ fontSize: 11, color: '#E5C97B' }}
                    >
                      {formatRoleBadge(pLeft)}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs font-bold text-zinc-600 tabular-nums">
                  {numLabel} —
                </span>
              )}
            </div>

            {/* Right Team Player Bar */}
            <div
              className="absolute flex items-center justify-between gap-2 px-2.5"
              style={{
                left: '51.6%',
                width: '26.0%',
                top: band.top,
                height: band.height,
                opacity: rightDimmed ? 0.4 : 1,
              }}
            >
              {pRight ? (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="font-extrabold tabular-nums text-zinc-400 shrink-0"
                      style={{ fontSize: 11.5 }}
                    >
                      {numLabel}
                    </span>
                    <span
                      className="font-extrabold uppercase text-white truncate leading-none"
                      style={{ fontSize: 14 }}
                    >
                      {pRight.name}
                    </span>
                  </div>
                  {formatRoleBadge(pRight) && (
                    <span
                      className="font-black uppercase shrink-0 leading-none"
                      style={{ fontSize: 11, color: '#E5C97B' }}
                    >
                      {formatRoleBadge(pRight)}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs font-bold text-zinc-600 tabular-nums">
                  {numLabel} —
                </span>
              )}
            </div>
          </div>
        );
      })}

      {/* Right Silver Sidebar — Top Halftone Circle Logo (X=89.94%, Y=26.97%) */}
      <div
        className="absolute flex items-center justify-center"
        style={{
          left: '89.94%',
          top: '26.97%',
          width: 132,
          height: 132,
          transform: 'translate(-50%, -50%)',
        }}
      >
        <HalftoneCircleTeamLogo team={leftTeam} fallbackCode="T1" size={132} />
      </div>

      {/* Right Silver Sidebar — Bottom Halftone Circle Logo (X=89.94%, Y=66.97%) */}
      <div
        className="absolute flex items-center justify-center"
        style={{
          left: '89.94%',
          top: '66.97%',
          width: 132,
          height: 132,
          transform: 'translate(-50%, -50%)',
        }}
      >
        <HalftoneCircleTeamLogo team={rightTeam} fallbackCode="T2" size={132} />
      </div>

      {/* BOTTOM METALLIC SILVER BAR (Y=89.91%..95.02%) */}
      <div
        className="absolute flex items-center justify-center px-5"
        style={{ left: '19.0%', top: '89.91%', width: '61.4%', height: '5.11%' }}
      >
        <span
          className="font-black uppercase tracking-wider truncate text-center"
          style={{
            fontSize: 15,
            color: '#09090B',
            textShadow: '0 1px 0 rgba(255,255,255,0.45)',
          }}
        >
          {footerText}
        </span>
      </div>
    </CarbonRedOverlayStage>
  );
}

/* ============================================================================
 * 5. NEED CARD OVERLAY (need_13a77d5d.png) — Shown on "Need" button press
 * ============================================================================ */
export interface CarbonRedNeedCardOverlayProps {
  team?: Team;
  target: number | null;
  oversText: string;
  requireRate: string;
}

export function CarbonRedNeedCardOverlay({
  team,
  target,
  oversText,
  requireRate,
}: CarbonRedNeedCardOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setScale(Math.min(w / STAGE_WIDTH, h / STAGE_HEIGHT));
      }
    };
    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  // Exact bounding box inside 5556x3125 PNG: x=1825..3829 (w=2005), y=2323..2761 (h=439)
  const CARD_WIDTH = 560;
  const CARD_HEIGHT = Math.round((439 / 2005) * CARD_WIDTH); // 123px
  const IMG_SCALE = CARD_WIDTH / 2005;
  const IMG_WIDTH = Math.round(5556 * IMG_SCALE);
  const IMG_HEIGHT = Math.round(3125 * IMG_SCALE);
  const IMG_LEFT = -Math.round(1825 * IMG_SCALE);
  const IMG_TOP = -Math.round(2323 * IMG_SCALE);

  const teamLabel = (team?.name || team?.shortName || 'TEAM')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const teamShort = (team?.shortName || teamLabel.slice(0, 3) || 'TM')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const targetDisplay = target !== null && target > 0 ? String(target) : '00';
  const oversDisplay = oversText && oversText.trim() ? oversText.trim() : '00';
  const rrrDisplay = requireRate && requireRate.trim() ? requireRate.trim() : '0.00';

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden pointer-events-none select-none"
    >
      <div
        className="relative shrink-0 overflow-hidden"
        style={{
          width: STAGE_WIDTH,
          height: STAGE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        <div
          className="absolute left-1/2 -translate-x-1/2 overflow-hidden cr-anim-lw-card"
          style={{
            bottom: 22,
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            fontFamily: "'Plus Jakarta Sans', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.65)',
          }}
        >
        {/* Broadcast Entrance Wipe Sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.85) 35%, rgba(255,255,255,0.9) 55%, transparent 100%)',
          }}
        />
        {/* Original Uploaded 5556x3125 Need Card Graphic cropped to exact card region */}
        <img
          src={NEED_CARD_BG}
          alt="Need Target Card"
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="pointer-events-none select-none absolute max-w-none"
          style={{
            left: IMG_LEFT,
            top: IMG_TOP,
            width: IMG_WIDTH,
            height: IMG_HEIGHT,
            objectFit: 'fill',
          }}
        />

        {/* Top Team Name Plate (masks baked-in "CRUSHYY XI" cleanly, preserves top-right wave & bottom divider) */}
        <div
          className="absolute flex items-center px-2"
          style={{
            left: '10.6%',
            width: '36%',
            top: '6%',
            height: '32%',
            background:
              'linear-gradient(90deg, rgba(24,25,28,0) 0%, #1d1e21 6%, #1f2023 86%, rgba(28,29,33,0) 100%)',
          }}
        >
          <span
            className="font-black uppercase text-white truncate leading-none tracking-wide"
            style={{
              fontSize:
                teamLabel.length > 18
                  ? 18
                  : teamLabel.length > 14
                    ? 21
                    : teamLabel.length > 11
                      ? 24
                      : 27,
              textShadow: '0 2px 6px rgba(0,0,0,0.55)',
            }}
          >
            {teamLabel}
          </span>
        </div>

        {/* Left Circular Logo Slot (aligned strictly to halftone ring center x=7.93%, y=69.93%) */}
        <div
          className="absolute rounded-full flex items-center justify-center overflow-hidden"
          style={{
            left: '7.93%',
            top: '69.93%',
            width: 54,
            height: 54,
            transform: 'translate(-50%, -50%)',
            background: '#050505',
            border: '2px solid #FFFFFF',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.5)',
          }}
        >
          {team?.logoUrl ? (
            <img
              src={team.logoUrl}
              alt={teamLabel}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain p-[2px]"
            />
          ) : (
            <span
              className="font-black uppercase text-white leading-none tracking-tight"
              style={{ fontSize: teamShort.length > 3 ? 11.5 : 14.5 }}
            >
              {teamShort.slice(0, 4)}
            </span>
          )}
        </div>

        {/* Column 1: TARGET (between logo ring and vertical divider at 39.25%) */}
        <div
          className="absolute flex flex-col items-center justify-center text-center px-1"
          style={{
            left: '18.2%',
            width: '20.4%',
            top: '45.5%',
            bottom: '6%',
            background:
              'linear-gradient(90deg, rgba(35,36,40,0) 0%, #26272b 12%, #2c2d31 94%, rgba(44,45,49,0) 100%)',
          }}
        >
          <span
            className="font-black uppercase text-white tracking-wider leading-none"
            style={{ fontSize: 13 }}
          >
            TARGET
          </span>
          <span
            className="font-black text-white tabular-nums leading-none mt-1.5"
            style={{ fontSize: 28, letterSpacing: '-0.02em' }}
          >
            {targetDisplay}
          </span>
        </div>

        {/* Column 2: OVERS (between vertical dividers 39.35% and 61.50%) */}
        <div
          className="absolute flex flex-col items-center justify-center text-center px-1"
          style={{
            left: '40.1%',
            width: '20.8%',
            top: '45.5%',
            bottom: '6%',
            background:
              'linear-gradient(90deg, rgba(44,45,49,0.2) 0%, #2f3034 10%, #2f3034 90%, rgba(44,45,49,0.2) 100%)',
          }}
        >
          <span
            className="font-black uppercase text-white tracking-wider leading-none"
            style={{ fontSize: 13 }}
          >
            OVERS
          </span>
          <span
            className="font-black text-white tabular-nums leading-none mt-1.5"
            style={{ fontSize: 28, letterSpacing: '-0.02em' }}
          >
            {oversDisplay}
          </span>
        </div>

        {/* Column 3: REQUIRE RATE (after vertical divider at 61.60%, leaves right wave + red accent bar visible) */}
        <div
          className="absolute flex flex-col items-center justify-center text-center px-1"
          style={{
            left: '62.2%',
            width: '28.5%',
            top: '45.5%',
            bottom: '6%',
            background:
              'linear-gradient(90deg, rgba(44,45,49,0) 0%, #2c2d31 8%, #28292d 84%, rgba(36,37,40,0) 100%)',
          }}
        >
          <span
            className="font-black uppercase text-white tracking-wider leading-none whitespace-nowrap"
            style={{ fontSize: 13 }}
          >
            REQUIRE RATE
          </span>
          <span
            className="font-black text-white tabular-nums leading-none mt-1.5"
            style={{
              fontSize: rrrDisplay.length > 5 ? 23 : 28,
              letterSpacing: '-0.02em',
            }}
          >
            {rrrDisplay}
          </span>
        </div>
      </div>
      </div>
    </div>
  );
}
