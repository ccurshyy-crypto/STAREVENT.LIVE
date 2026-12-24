import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  computeCurrentPartnership,
  formatOvers,
} from '../../data/cricketSampleData';
import type {
  BallEvent,
  CricketMatch,
  FieldPositionSpot,
  InningsState,
  Team,
  Tournament,
} from '../../types/cricketSuite';

const STAGE_W = 1280;
const STAGE_H = 720;

const CONDENSED_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', sans-serif";

/** Carbon Red Pro palette constants (Black / White / Carbon Red) */
const CR = {
  black: '#08080B',
  carbon: '#131318',
  carbonDeep: '#0C0C10',
  panelDark: '#16161C',
  red: '#DC2626',
  redBright: '#EF1A1A',
  redDark: '#7F1D1D',
  redDeep: '#450A0A',
  white: '#FFFFFF',
  silverTop: '#F8FAFC',
  silverBot: '#CBD5E1',
  zincText: '#09090B',
  mutedText: '#3F3F46',
};

function getExtrasTotal(inn: InningsState): number {
  const fromObj =
    (inn.extras?.wd ?? 0) +
    (inn.extras?.nb ?? 0) +
    (inn.extras?.lb ?? 0) +
    (inn.extras?.bye ?? 0) +
    (inn.extras?.penalty ?? 0);
  if (fromObj > 0) return fromObj;
  return (Array.isArray(inn.balls) ? inn.balls : []).reduce(
    (sum, b) => sum + (Number(b.extraRuns) || 0),
    0
  );
}

function getStageSuffix(match: CricketMatch): string {
  const raw = (match.stageBadge || match.matchLabel || '').trim();
  return raw ? ` : ${raw.toUpperCase()}` : '';
}

function CrScaledStage({
  children,
  backdrop = 'transparent',
}: {
  children: ReactNode;
  backdrop?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setScale(Math.min(w / STAGE_W, h / STAGE_H));
      }
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden pointer-events-none select-none"
      style={{ background: backdrop }}
    >
      <div
        className="relative shrink-0 overflow-hidden"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: CONDENSED_FONT,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Shared Full-Screen Carbon Red Pro Outer Frame with diagonal crimson broadcast rays */
function CrFullScreenBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 overflow-hidden pointer-events-none"
      style={{
        background:
          'radial-gradient(circle at 50% 24%, #1F1F28 0%, #0E0E13 55%, #060608 100%)',
      }}
    >
      {/* Subtle diagonal red geometric side rays (matching video motion frame in Carbon Red Pro colors) */}
      <svg
        viewBox="0 0 1280 720"
        className="absolute inset-0 w-full h-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="crRayLeft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#EF1A1A" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#450A0A" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id="crRayRight" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#DC2626" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#18181B" stopOpacity="0.05" />
          </linearGradient>
          <linearGradient id="crWhiteRay" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Left fan stripes */}
        <polygon points="0,0 130,0 320,380 0,210" fill="url(#crRayLeft)" opacity="0.28" />
        <polygon points="0,120 90,120 260,720 0,720" fill="url(#crRayLeft)" opacity="0.22" />
        <polygon points="0,0 44,0 205,720 120,720" fill="url(#crWhiteRay)" />
        {/* Right fan stripes */}
        <polygon points="1280,0 1120,0 950,360 1280,220" fill="url(#crRayRight)" opacity="0.34" />
        <polygon points="1280,140 1185,140 1010,720 1280,720" fill="url(#crRayRight)" opacity="0.24" />
        <polygon points="1280,0 1228,0 1085,720 1165,720" fill="#FFFFFF" opacity="0.08" />
        {/* Fine geometric top red accent line */}
        <rect x="0" y="0" width="1280" height="4" fill="#DC2626" />
        <rect x="0" y="716" width="1280" height="4" fill="#DC2626" />
        {/* Side vertical frame bars */}
        <rect x="0" y="0" width="8" height="720" fill="#EF1A1A" opacity="0.9" />
        <rect x="1272" y="0" width="8" height="720" fill="#EF1A1A" opacity="0.9" />
      </svg>
    </div>
  );
}

/** Shared Full-Screen Top Ribbon + Team Name + Score + OVERS/EXTRAS Header */
function CrFullScreenHeader({
  tournamentTitle,
  teamName,
  teamLogo,
  runs,
  wickets,
  oversText,
  extrasTotal,
}: {
  tournamentTitle: string;
  teamName: string;
  teamLogo?: string;
  runs: number;
  wickets: number;
  oversText: string;
  extrasTotal: number;
}) {
  return (
    <>
      {/* Top Centered Tournament Bar */}
      <div
        className="relative z-10 mx-auto flex items-center justify-center px-6"
        style={{
          marginTop: 18,
          width: 1120,
          height: 44,
          background: `linear-gradient(180deg, ${CR.silverTop} 0%, #E2E8F0 52%, ${CR.silverBot} 100%)`,
          borderBottom: `3px solid ${CR.red}`,
          boxShadow: '0 6px 20px rgba(0,0,0,0.55)',
        }}
      >
        <div
          className="absolute left-0 top-0 bottom-0 w-3"
          style={{ background: CR.red }}
        />
        <div
          className="absolute right-0 top-0 bottom-0 w-3"
          style={{ background: CR.red }}
        />
        <span
          className="font-black uppercase tracking-[0.06em] truncate"
          style={{ fontSize: 23, color: CR.zincText }}
        >
          {tournamentTitle}
        </span>
      </div>

      {/* Main Upper Team Name + Big Score Panel */}
      <div
        className="relative z-10 mx-auto flex items-stretch overflow-hidden"
        style={{
          marginTop: 10,
          width: 1120,
          height: 158,
          background:
            'linear-gradient(125deg, #17171E 0%, #0E0E13 48%, #220A0D 100%)',
          borderTop: '2px solid rgba(255,255,255,0.22)',
          borderBottom: `3px solid ${CR.red}`,
          borderLeft: `4px solid ${CR.white}`,
          borderRight: `4px solid ${CR.white}`,
          boxShadow: '0 10px 28px rgba(0,0,0,0.65)',
        }}
      >
        {/* Diagonal red geometric ribbon behind right score box */}
        <svg
          viewBox="0 0 1120 158"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="none"
        >
          <polygon points="560,0 740,0 640,158 460,158" fill="#DC2626" opacity="0.18" />
          <polygon points="620,0 658,0 558,158 520,158" fill="#FFFFFF" opacity="0.06" />
          <polygon points="940,0 1120,0 1120,158 840,158" fill="#991B1B" opacity="0.28" />
        </svg>

        {/* Left: Team Logo (if present) + Large Team Name */}
        <div className="relative z-10 flex items-center gap-5 px-8 flex-1 min-w-0">
          {teamLogo && (
            <img
              src={teamLogo}
              alt={teamName}
              referrerPolicy="no-referrer"
              className="h-24 w-24 object-contain shrink-0"
              style={{ filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.75))' }}
            />
          )}
          <div className="min-w-0 flex flex-col justify-center">
            <div
              className="w-12 h-1 mb-2"
              style={{ background: CR.redBright }}
            />
            <h1
              className="font-black uppercase leading-none truncate"
              style={{
                fontSize: 52,
                color: CR.white,
                textShadow: '0 4px 12px rgba(0,0,0,0.75)',
                letterSpacing: '0.02em',
              }}
            >
              {teamName}
            </h1>
          </div>
        </div>

        {/* Right: Massive Score + Stacked OVERS & EXTRAS White Pills */}
        <div className="relative z-10 flex flex-col items-center justify-center pr-10 pl-6 shrink-0 min-w-[360px]">
          <div
            className="font-black tabular-nums leading-none"
            style={{
              fontSize: 92,
              color: CR.white,
              textShadow: '0 4px 0 rgba(220,38,38,0.85), 0 8px 20px rgba(0,0,0,0.8)',
              letterSpacing: '-0.02em',
            }}
          >
            {runs}-{wickets}
          </div>
          <div className="flex items-center gap-2.5 mt-2">
            <div
              className="flex items-center gap-2 px-3.5 py-1 tabular-nums"
              style={{
                background: CR.white,
                borderLeft: `4px solid ${CR.red}`,
                boxShadow: '0 3px 8px rgba(0,0,0,0.45)',
              }}
            >
              <span
                className="font-extrabold uppercase tracking-wider"
                style={{ fontSize: 15, color: CR.mutedText }}
              >
                OVERS
              </span>
              <span
                className="font-black leading-none"
                style={{ fontSize: 22, color: CR.zincText }}
              >
                {oversText}
              </span>
            </div>
            <div
              className="flex items-center gap-2 px-3.5 py-1 tabular-nums"
              style={{
                background: CR.white,
                borderLeft: `4px solid ${CR.red}`,
                boxShadow: '0 3px 8px rgba(0,0,0,0.45)',
              }}
            >
              <span
                className="font-extrabold uppercase tracking-wider"
                style={{ fontSize: 15, color: CR.mutedText }}
              >
                EXTRAS
              </span>
              <span
                className="font-black leading-none"
                style={{ fontSize: 22, color: CR.zincText }}
              >
                {extrasTotal}
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ============================================================================
 * 1. FULL-SCREEN BATTING CARD (Batting card / 1st inn Batting card)
 * ============================================================================ */
export function CarbonRedClassicBattingCard({
  match,
  innings,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
}: {
  match: CricketMatch;
  innings: InningsState;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
}) {
  const batTeam = teamMap.get(innings.battingTeamId) ?? teamMap.get(match.team1Id);
  const rawCard = computeBattingCard(innings, batTeam);
  const batted = rawCard.filter(
    (r) => r.balls > 0 || r.runs > 0 || r.isOut || r.isStriker || r.isNonStriker
  );
  const battedIds = new Set(batted.map((r) => r.playerId));
  const remaining = (Array.isArray(batTeam?.players) ? batTeam!.players : [])
    .filter((p) => !battedIds.has(p.id))
    .map((p) => ({
      playerId: p.id,
      playerName: p.name,
      runs: 0,
      balls: 0,
      isOut: false,
      dismissalText: '',
      isStriker: false,
      isNonStriker: false,
      hasBatted: false,
    }));

  const rows = [
    ...batted.map((r) => ({ ...r, hasBatted: true })),
    ...remaining,
  ].slice(0, 11);

  const visibleCount = Math.max(7, Math.min(11, rows.length));
  const displayRows: (typeof rows[number] | null)[] = Array.from(
    { length: visibleCount },
    (_, i) => rows[i] ?? null
  );
  const rowHeight = visibleCount > 8 ? 38 : visibleCount === 8 ? 44 : 49;
  const rowGap = visibleCount > 8 ? 4 : 6;
  const tourTitle = `${(tournament?.name || channelTitle).toUpperCase()}${getStageSuffix(match)}`;

  return (
    <CrScaledStage>
      <div className="relative w-full h-full cr-anim-lw-card">
        <CrFullScreenBackdrop />
        <CrFullScreenHeader
          tournamentTitle={tourTitle}
          teamName={(batTeam?.name || 'BATTING TEAM').toUpperCase()}
          teamLogo={batTeam?.logoUrl}
          runs={innings.runs}
          wickets={innings.wickets}
          oversText={formatOvers(innings.legalBalls)}
          extrasTotal={getExtrasTotal(innings)}
        />

        {/* Batting Rows Container */}
        <div
          className="relative z-10 mx-auto flex flex-col"
          style={{
            marginTop: 18,
            width: 1120,
            gap: rowGap,
          }}
        >
          {displayRows.map((row, idx) => {
            if (!row) {
              return (
                <div
                  key={`empty-bat-${idx}`}
                  style={{
                    height: rowHeight,
                    background: 'rgba(255,255,255,0.88)',
                    borderLeft: `6px solid ${CR.carbon}`,
                    borderRight: '3px solid #27272A',
                  }}
                />
              );
            }
            const isNotOut = row.hasBatted && !row.isOut;
            const bg = isNotOut
              ? 'linear-gradient(90deg, #7F1D1D 0%, #DC2626 52%, #B91C1C 100%)'
              : 'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 100%)';
            const mainText = isNotOut ? CR.white : CR.zincText;
            const subText = isNotOut ? '#FEE2E2' : '#27272A';

            return (
              <div
                key={row.playerId}
                className="flex items-center px-5"
                style={{
                  height: rowHeight,
                  background: bg,
                  borderLeft: isNotOut ? `6px solid ${CR.white}` : `6px solid ${CR.red}`,
                  borderRight: isNotOut ? `4px solid ${CR.white}` : '4px solid #18181B',
                  boxShadow: '0 3px 10px rgba(0,0,0,0.45)',
                }}
              >
                {/* Batter Name */}
                <div className="w-[38%] min-w-0 pr-3 flex items-center gap-2">
                  <span
                    className="font-black uppercase truncate leading-none"
                    style={{ fontSize: visibleCount > 8 ? 22 : 26, color: mainText }}
                  >
                    {row.playerName}
                  </span>
                </div>

                {/* Dismissal / Status */}
                <div className="w-[44%] min-w-0 px-2 flex items-center justify-center">
                  <span
                    className="font-extrabold uppercase truncate leading-none text-center"
                    style={{ fontSize: visibleCount > 8 ? 17 : 20, color: subText }}
                  >
                    {row.hasBatted
                      ? (isNotOut ? 'NOT OUT' : row.dismissalText).toUpperCase()
                      : ''}
                  </span>
                </div>

                {/* Runs & Balls */}
                <div className="w-[18%] flex items-baseline justify-end gap-2.5 tabular-nums pr-2">
                  {row.hasBatted ? (
                    <>
                      <span
                        className="font-black leading-none text-right min-w-[44px]"
                        style={{ fontSize: visibleCount > 8 ? 28 : 34, color: mainText }}
                      >
                        {row.runs}
                      </span>
                      <span
                        className="font-extrabold leading-none text-right min-w-[30px]"
                        style={{ fontSize: visibleCount > 8 ? 18 : 22, color: subText }}
                      >
                        {row.balls}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {/* Entrance wipe sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(220,38,38,0.75) 35%, rgba(255,255,255,0.85) 55%, transparent 100%)',
          }}
        />
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 2. FULL-SCREEN BOWLING CARD (Bowling card / 1st inn Bowling card)
 * ============================================================================ */
export function CarbonRedClassicBowlingCard({
  match,
  innings,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
}: {
  match: CricketMatch;
  innings: InningsState;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
}) {
  const bowlTeam = teamMap.get(innings.bowlingTeamId) ?? teamMap.get(match.team2Id);
  const rows = computeBowlingCard(innings, bowlTeam).slice(0, 6);
  const displayRows: (typeof rows[number] | null)[] = Array.from(
    { length: 6 },
    (_, i) => rows[i] ?? null
  );
  const fowList = Array.isArray(innings.fallOfWickets) ? innings.fallOfWickets : [];
  const fowSlots = Array.from({ length: Math.max(5, Math.min(10, fowList.length)) }, (_, i) => fowList[i] ?? null);
  const ordinal = (n: number) =>
    n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
  const tourTitle = `${(tournament?.name || channelTitle).toUpperCase()}${getStageSuffix(match)}`;

  return (
    <CrScaledStage>
      <div className="relative w-full h-full cr-anim-lw-card">
        <CrFullScreenBackdrop />
        <CrFullScreenHeader
          tournamentTitle={tourTitle}
          teamName={(bowlTeam?.name || 'BOWLING TEAM').toUpperCase()}
          teamLogo={bowlTeam?.logoUrl}
          runs={innings.runs}
          wickets={innings.wickets}
          oversText={formatOvers(innings.legalBalls)}
          extrasTotal={getExtrasTotal(innings)}
        />

        {/* Bowling Table Column Headers */}
        <div
          className="relative z-10 mx-auto flex items-center px-5"
          style={{
            marginTop: 14,
            width: 1120,
            height: 36,
            background: 'linear-gradient(90deg, #09090B 0%, #1F1F26 100%)',
            borderLeft: `6px solid ${CR.red}`,
            borderRight: `4px solid ${CR.white}`,
          }}
        >
          <div className="w-[34%]" />
          {['OVERS', 'MAIDEN', 'RUNS', 'WICKETS', 'ECONOMY'].map((label) => (
            <div
              key={label}
              className="w-[13.2%] text-center font-black uppercase tracking-[0.06em]"
              style={{ fontSize: 18, color: CR.white }}
            >
              {label}
            </div>
          ))}
        </div>

        {/* 6 Crisp White Bowler Rows */}
        <div
          className="relative z-10 mx-auto flex flex-col"
          style={{ marginTop: 4, width: 1120, gap: 4 }}
        >
          {displayRows.map((row, idx) => (
            <div
              key={row ? row.playerId : `empty-bowl-${idx}`}
              className="flex items-center px-5 tabular-nums"
              style={{
                height: 44,
                background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 100%)',
                borderLeft: `6px solid ${row ? CR.red : '#27272A'}`,
                borderRight: '4px solid #18181B',
                boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
              }}
            >
              <div className="w-[34%] min-w-0 pr-3">
                {row && (
                  <span
                    className="font-black uppercase truncate block leading-none"
                    style={{ fontSize: 25, color: CR.zincText }}
                  >
                    {row.playerName}
                  </span>
                )}
              </div>
              <div className="w-[13.2%] text-center font-black" style={{ fontSize: 24, color: CR.zincText }}>
                {row ? row.overs : ''}
              </div>
              <div className="w-[13.2%] text-center font-black" style={{ fontSize: 24, color: CR.zincText }}>
                {row ? row.maidens : ''}
              </div>
              <div className="w-[13.2%] text-center font-black" style={{ fontSize: 24, color: CR.zincText }}>
                {row ? row.runs : ''}
              </div>
              <div className="w-[13.2%] text-center font-black" style={{ fontSize: 26, color: CR.red }}>
                {row ? row.wickets : ''}
              </div>
              <div className="w-[13.2%] text-center font-black" style={{ fontSize: 24, color: CR.zincText }}>
                {row ? row.economy : ''}
              </div>
            </div>
          ))}
        </div>

        {/* FALL OF WICKETS Grid */}
        <div
          className="relative z-10 mx-auto"
          style={{ marginTop: 22, width: 1120 }}
        >
          <div
            className="flex items-center px-5"
            style={{
              height: 36,
              background: `linear-gradient(90deg, ${CR.redDark} 0%, ${CR.red} 45%, #18181B 100%)`,
              borderLeft: `6px solid ${CR.white}`,
            }}
          >
            <span
              className="font-black uppercase tracking-[0.08em]"
              style={{ fontSize: 20, color: CR.white }}
            >
              FALL OF WICKETS
            </span>
          </div>
          <div
            className="grid bg-white border-2 border-zinc-900"
            style={{
              gridTemplateColumns: `repeat(${fowSlots.length}, minmax(0, 1fr))`,
              boxShadow: '0 6px 18px rgba(0,0,0,0.5)',
            }}
          >
            {fowSlots.map((_, i) => (
              <div
                key={`fow-h-${i}`}
                className="text-center font-extrabold py-1.5 border-r border-b border-zinc-300 last:border-r-0"
                style={{ fontSize: 18, background: '#F1F5F9', color: CR.zincText }}
              >
                {ordinal(i + 1)}
              </div>
            ))}
            {fowSlots.map((f, i) => (
              <div
                key={`fow-v-${i}`}
                className="text-center font-black py-2 border-r border-zinc-300 last:border-r-0 tabular-nums"
                style={{ fontSize: 26, color: f ? CR.zincText : '#A1A1AA' }}
              >
                {f ? f.scoreAtFall : '—'}
              </div>
            ))}
          </div>
        </div>

        {/* Entrance wipe sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(220,38,38,0.75) 35%, rgba(255,255,255,0.85) 55%, transparent 100%)',
          }}
        />
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 3. MINI BATTING CARD (Bottom-Left Compact Overlay — Video 00:07)
 * ============================================================================ */
export function CarbonRedMiniBattingCard({
  match,
  innings,
  teamMap,
}: {
  match: CricketMatch;
  innings: InningsState;
  teamMap: Map<string, Team>;
}) {
  const batTeam = teamMap.get(innings.battingTeamId) ?? teamMap.get(match.team1Id);
  const rows = computeBattingCard(innings, batTeam)
    .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut || r.isStriker || r.isNonStriker)
    .slice(0, 7);

  return (
    <CrScaledStage>
      <div
        className="absolute cr-anim-lw-card"
        style={{
          left: 24,
          bottom: 24,
          width: 470,
          boxShadow: '0 14px 36px rgba(0,0,0,0.72)',
          border: `2px solid ${CR.carbon}`,
          borderTop: `3px solid ${CR.red}`,
        }}
      >
        {/* Top Team Name Header with red diagonal accent */}
        <div
          className="relative flex items-center justify-between px-4 overflow-hidden"
          style={{
            height: 52,
            background:
              'linear-gradient(90deg, #FFFFFF 0%, #F1F5F9 66%, #18181B 66%, #09090B 100%)',
            borderBottom: `2px solid ${CR.red}`,
          }}
        >
          <svg
            viewBox="0 0 470 52"
            className="absolute inset-0 w-full h-full pointer-events-none"
            preserveAspectRatio="none"
          >
            <polygon points="300,0 365,0 325,52 260,52" fill="#DC2626" />
            <polygon points="370,0 412,0 372,52 330,52" fill="#991B1B" opacity="0.65" />
          </svg>
          <span
            className="relative z-10 font-black uppercase truncate max-w-[275px]"
            style={{ fontSize: 22, color: CR.zincText }}
          >
            {(batTeam?.name || 'BATTING TEAM').toUpperCase()}
          </span>
          <span
            className="relative z-10 font-black tabular-nums"
            style={{ fontSize: 22, color: CR.white }}
          >
            {innings.runs}-{innings.wickets}
          </span>
        </div>

        {/* Sub-header */}
        <div
          className="px-4 flex items-center justify-between"
          style={{
            height: 28,
            background: 'linear-gradient(90deg, #09090B 0%, #1F1F26 100%)',
          }}
        >
          <span
            className="font-black uppercase tracking-[0.08em]"
            style={{ fontSize: 13.5, color: CR.white }}
          >
            BATTING SUMMARY
          </span>
          <span
            className="font-bold uppercase tracking-wider tabular-nums"
            style={{ fontSize: 12.5, color: '#FCA5A5' }}
          >
            {formatOvers(innings.legalBalls)} OV
          </span>
        </div>

        {/* Rows */}
        <div className="flex flex-col gap-[2px] p-[2px]" style={{ background: CR.black }}>
          {rows.length > 0 ? (
            rows.map((r) => {
              const isNotOut = !r.isOut;
              return (
                <div
                  key={r.playerId}
                  className="flex items-center px-3 tabular-nums"
                  style={{
                    height: 32,
                    background: isNotOut
                      ? 'linear-gradient(90deg, #7F1D1D 0%, #DC2626 100%)'
                      : CR.white,
                    borderLeft: isNotOut ? `4px solid ${CR.white}` : `4px solid ${CR.red}`,
                  }}
                >
                  <span
                    className="w-[48%] font-black uppercase truncate text-left"
                    style={{ fontSize: 15, color: isNotOut ? CR.white : CR.zincText }}
                  >
                    {r.playerName}
                  </span>
                  <span
                    className="w-[26%] text-center font-extrabold uppercase"
                    style={{ fontSize: 12, color: isNotOut ? '#FEE2E2' : '#52525B' }}
                  >
                    {isNotOut ? 'NOT OUT' : 'OUT'}
                  </span>
                  <div className="w-[26%] flex items-baseline justify-end gap-2">
                    <span
                      className="font-black leading-none"
                      style={{ fontSize: 18, color: isNotOut ? CR.white : CR.zincText }}
                    >
                      {r.runs}
                      {isNotOut ? '*' : ''}
                    </span>
                    <span
                      className="font-bold leading-none min-w-[18px] text-right"
                      style={{ fontSize: 13.5, color: isNotOut ? '#FEE2E2' : '#3F3F46' }}
                    >
                      {r.balls}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-3 text-center text-xs font-bold uppercase text-zinc-400">
              NO BATTING DATA YET
            </div>
          )}
        </div>
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 4. MINI BOWLING CARD (Bottom-Right Compact Overlay — Video 00:14)
 * ============================================================================ */
export function CarbonRedMiniBowlingCard({
  match,
  innings,
  teamMap,
}: {
  match: CricketMatch;
  innings: InningsState;
  teamMap: Map<string, Team>;
}) {
  const bowlTeam = teamMap.get(innings.bowlingTeamId) ?? teamMap.get(match.team2Id);
  const rows = computeBowlingCard(innings, bowlTeam).slice(0, 6);

  return (
    <CrScaledStage>
      <div
        className="absolute cr-anim-lw-card"
        style={{
          right: 24,
          bottom: 24,
          width: 470,
          boxShadow: '0 14px 36px rgba(0,0,0,0.72)',
          border: `2px solid ${CR.carbon}`,
          borderTop: `3px solid ${CR.white}`,
        }}
      >
        {/* Red Gradient Bowling Team Header */}
        <div
          className="relative flex items-center justify-center px-4"
          style={{
            height: 48,
            background: `linear-gradient(90deg, ${CR.redDark} 0%, ${CR.red} 50%, #991B1B 100%)`,
            borderBottom: `2px solid ${CR.white}`,
          }}
        >
          <span
            className="font-black uppercase truncate"
            style={{
              fontSize: 22,
              color: CR.white,
              textShadow: '0 2px 6px rgba(0,0,0,0.55)',
            }}
          >
            {(bowlTeam?.name || 'BOWLING TEAM').toUpperCase()}
          </span>
        </div>

        {/* Column Header */}
        <div
          className="flex items-center px-3"
          style={{
            height: 28,
            background: 'linear-gradient(90deg, #09090B 0%, #1F1F26 100%)',
          }}
        >
          <div className="w-[44%]" />
          {['O', 'R', 'W', 'ECO'].map((lbl) => (
            <div
              key={lbl}
              className="w-[14%] text-center font-black uppercase tracking-wider"
              style={{ fontSize: 13.5, color: CR.white }}
            >
              {lbl}
            </div>
          ))}
        </div>

        {/* Rows */}
        <div className="flex flex-col gap-[2px] p-[2px]" style={{ background: CR.black }}>
          {rows.length > 0 ? (
            rows.map((r) => (
              <div
                key={r.playerId}
                className="flex items-center px-3 tabular-nums"
                style={{
                  height: 32,
                  background: CR.white,
                  borderLeft: `4px solid ${CR.red}`,
                }}
              >
                <span
                  className="w-[44%] font-black uppercase truncate"
                  style={{ fontSize: 15, color: CR.zincText }}
                >
                  {r.playerName}
                </span>
                <span
                  className="w-[14%] text-center font-extrabold"
                  style={{ fontSize: 14.5, color: CR.zincText }}
                >
                  {r.overs}
                </span>
                <span
                  className="w-[14%] text-center font-extrabold"
                  style={{ fontSize: 14.5, color: CR.zincText }}
                >
                  {r.runs}
                </span>
                <span
                  className="w-[14%] text-center font-black"
                  style={{ fontSize: 16, color: CR.red }}
                >
                  {r.wickets}
                </span>
                <span
                  className="w-[14%] text-center font-extrabold"
                  style={{ fontSize: 14, color: CR.zincText }}
                >
                  {r.economy}
                </span>
              </div>
            ))
          ) : (
            <div className="py-3 text-center text-xs font-bold uppercase text-zinc-400">
              NO BOWLING DATA YET
            </div>
          )}
        </div>
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 5. FULL-SCREEN STADIUM OVERLAY (Wagonwheel / Player Position / Runs Map / Runs Wagonwheel)
 *    Matches Video 00:24 – 00:51
 * ============================================================================ */
export type CarbonRedStadiumMode =
  | 'wagonwheel'
  | 'player-position'
  | 'runs-map'
  | 'runs-wagonwheel';

const SECTOR_FILLS = [
  'rgba(16,185,129,0.52)',
  'rgba(220,38,38,0.48)',
  'rgba(24,24,27,0.56)',
  'rgba(234,179,8,0.45)',
  'rgba(220,38,38,0.42)',
  'rgba(24,24,27,0.52)',
  'rgba(16,185,129,0.45)',
  'rgba(234,179,8,0.40)',
];

function polarPoint(cx: number, cy: number, r: number, deg: number) {
  // 0 deg = straight up (north), clockwise
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * r,
    y: cy + Math.sin(rad) * r,
  };
}

function sectorPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const p1 = polarPoint(cx, cy, r, startDeg);
  const p2 = polarPoint(cx, cy, r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${r} ${r} 0 ${large} 1 ${p2.x} ${p2.y} Z`;
}

export function CarbonRedStadiumOverlay({
  mode,
  innings,
  team,
  fieldPositions,
}: {
  mode: CarbonRedStadiumMode;
  innings: InningsState;
  team?: Team;
  fieldPositions: FieldPositionSpot[];
}) {
  const CX = 640;
  const CY = 352;
  const GROUND_R = 266;
  const INNER_R = 114;

  const balls = useMemo(
    () => (Array.isArray(innings.balls) ? innings.balls : []),
    [innings.balls]
  );

  // Compute 8 sector run totals + off/on side totals
  const stats = useMemo(() => {
    const sectors = [0, 0, 0, 0, 0, 0, 0, 0];
    let offSideRuns = 0;
    let onSideRuns = 0;

    for (const b of balls) {
      const r = Math.max(0, Number(b.runsOffBat) || 0);
      if (r <= 0) continue;
      const angle = ((Number(b.wagonAngle) || 0) % 360 + 360) % 360;
      const idx = Math.min(7, Math.floor(angle / 45));
      sectors[idx] += r;
      if (angle >= 180) offSideRuns += r;
      else onSideRuns += r;
    }

    return { sectors, offSideRuns, onSideRuns, extras: getExtrasTotal(innings) };
  }, [balls, innings]);

  const showSectors = mode === 'runs-map' || mode === 'runs-wagonwheel';
  const showLines = mode === 'wagonwheel' || mode === 'runs-wagonwheel';
  const showFieldDots = mode === 'player-position';
  const showBottomBar = mode !== 'player-position';
  const showBallLegend = mode === 'wagonwheel' || mode === 'runs-wagonwheel';

  // Build deterministic seating dots/bands around outer stadium rim
  const seatBlocks = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const start = i * 15;
        const end = start + 13.4;
        const color =
          i % 4 === 0
            ? '#B91C1C'
            : i % 4 === 1
              ? '#E2E8F0'
              : i % 4 === 2
                ? '#27272A'
                : '#7F1D1D';
        return { i, start, end, color };
      }),
    []
  );

  return (
    <CrScaledStage backdrop="#050507">
      <div className="relative w-full h-full cr-anim-lw-card">
        <svg viewBox="0 0 1280 720" className="absolute inset-0 w-full h-full">
          <defs>
            <radialGradient id="crStadiumTurf" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#3B8E2C" />
              <stop offset="55%" stopColor="#267326" />
              <stop offset="100%" stopColor="#14532D" />
            </radialGradient>
            <radialGradient id="crStadiumHalo" cx="50%" cy="50%" r="50%">
              <stop offset="56%" stopColor="#09090B" stopOpacity="0" />
              <stop offset="82%" stopColor="#09090B" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#050507" stopOpacity="0.98" />
            </radialGradient>
            <linearGradient id="crPitchGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#C7A66B" />
              <stop offset="50%" stopColor="#E4CAA0" />
              <stop offset="100%" stopColor="#B8925A" />
            </linearGradient>
            <clipPath id="crGroundClip">
              <circle cx={CX} cy={CY} r={GROUND_R} />
            </clipPath>
          </defs>

          {/* Outer dark architectural stadium deck */}
          <rect width="1280" height="720" fill="#09090D" />
          <circle cx={CX} cy={CY} r={490} fill="#16161D" />
          <circle cx={CX} cy={CY} r={460} fill="#0F1117" stroke="#27272A" strokeWidth="4" />

          {/* Tiered 3D stadium seating bowl */}
          {seatBlocks.map((sb) => (
            <g key={sb.i}>
              <path
                d={sectorPath(CX, CY, 445, sb.start, sb.end)}
                fill={sb.color}
                opacity="0.72"
              />
              <path
                d={sectorPath(CX, CY, 392, sb.start, sb.end)}
                fill={sb.i % 2 === 0 ? '#18181B' : '#3F3F46'}
                opacity="0.88"
              />
              <path
                d={sectorPath(CX, CY, 344, sb.start, sb.end)}
                fill={sb.i % 3 === 0 ? '#991B1B' : '#27272A'}
                opacity="0.86"
              />
            </g>
          ))}

          {/* Concentric roof/walkway rings */}
          <circle cx={CX} cy={CY} r={445} fill="none" stroke="#E2E8F0" strokeWidth="8" opacity="0.22" />
          <circle cx={CX} cy={CY} r={392} fill="none" stroke="#FFFFFF" strokeWidth="3" opacity="0.25" />
          <circle cx={CX} cy={CY} r={344} fill="none" stroke="#DC2626" strokeWidth="4" opacity="0.75" />
          <circle cx={CX} cy={CY} r={300} fill="#111827" />
          <circle cx={CX} cy={CY} r={288} fill="#1E293B" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.45" />

          {/* Turf Oval Field */}
          <circle cx={CX} cy={CY} r={GROUND_R} fill="url(#crStadiumTurf)" />

          {/* Mowed grass stripes clipped to ground */}
          <g clipPath="url(#crGroundClip)" opacity="0.16">
            {Array.from({ length: 18 }, (_, i) => (
              <rect
                key={`stripe-${i}`}
                x={CX - GROUND_R + i * 32}
                y={CY - GROUND_R}
                width="16"
                height={GROUND_R * 2}
                fill="#FFFFFF"
              />
            ))}
          </g>

          {/* 30-yard dashed inner circle */}
          <circle
            cx={CX}
            cy={CY}
            r={INNER_R}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeDasharray="6 6"
            opacity="0.85"
          />
          {/* White boundary rope */}
          <circle
            cx={CX}
            cy={CY}
            r={GROUND_R - 4}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4"
            opacity="0.92"
          />

          {/* Central Turf Pitch */}
          <rect
            x={CX - 14}
            y={CY - 44}
            width="28"
            height="88"
            rx="4"
            fill="url(#crPitchGrad)"
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          {/* Popping creases */}
          <line x1={CX - 20} y1={CY - 30} x2={CX + 20} y2={CY - 30} stroke="#FFFFFF" strokeWidth="2" />
          <line x1={CX - 20} y1={CY + 30} x2={CX + 20} y2={CY + 30} stroke="#FFFFFF" strokeWidth="2" />
          {/* Stumps */}
          <rect x={CX - 6} y={CY - 34} width="12" height="3" fill="#09090B" />
          <rect x={CX - 6} y={CY + 31} width="12" height="3" fill="#09090B" />

          {/* OFF / ON field labels */}
          <text
            x={CX - 178}
            y={CY + 8}
            textAnchor="middle"
            fontSize="30"
            fontWeight="900"
            fill="#FFFFFF"
            opacity="0.72"
            style={{ fontFamily: CONDENSED_FONT, letterSpacing: '0.08em' }}
          >
            OFF
          </text>
          <text
            x={CX + 178}
            y={CY + 8}
            textAnchor="middle"
            fontSize="30"
            fontWeight="900"
            fill="#FFFFFF"
            opacity="0.72"
            style={{ fontFamily: CONDENSED_FONT, letterSpacing: '0.08em' }}
          >
            ON
          </text>

          {/* 8 Radial Pie Wedges (Runs Map / Runs Wagonwheel) */}
          {showSectors &&
            stats.sectors.map((runs, idx) => {
              const startDeg = idx * 45;
              const endDeg = startDeg + 45;
              const mid = polarPoint(CX, CY, GROUND_R * 0.63, startDeg + 22.5);
              return (
                <g key={`sec-${idx}`}>
                  <path
                    d={sectorPath(CX, CY, GROUND_R - 4, startDeg, endDeg)}
                    fill={SECTOR_FILLS[idx]}
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                    strokeOpacity="0.9"
                  />
                  <text
                    x={mid.x}
                    y={mid.y + 11}
                    textAnchor="middle"
                    fontSize="34"
                    fontWeight="900"
                    fill="#FFFFFF"
                    style={{
                      fontFamily: CONDENSED_FONT,
                      filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.85))',
                    }}
                  >
                    {runs}
                  </text>
                </g>
              );
            })}

          {/* Wagonwheel Shot Lines */}
          {showLines &&
            balls
              .filter((b) => (Number(b.runsOffBat) || 0) > 0)
              .map((b) => {
                const dist = Math.min(0.97, Math.max(0.28, Number(b.wagonDistance) || 0.72));
                const end = polarPoint(CX, CY, (GROUND_R - 8) * dist, Number(b.wagonAngle) || 0);
                const color = b.isBoundary6
                  ? '#FACC15'
                  : b.isBoundary4
                    ? '#EF4444'
                    : b.runsOffBat >= 2
                      ? '#A855F7'
                      : '#22C55E';
                return (
                  <g key={b.id}>
                    <line
                      x1={CX}
                      y1={CY - 8}
                      x2={end.x}
                      y2={end.y}
                      stroke={color}
                      strokeWidth={b.isBoundary6 || b.isBoundary4 ? 4 : 3}
                      strokeLinecap="round"
                      opacity="0.96"
                    />
                    <circle cx={end.x} cy={end.y} r="4.5" fill={color} stroke="#09090B" strokeWidth="1" />
                  </g>
                );
              })}

          {/* Clean White Fielding Position Dots (Player Position mode — Video 00:31) */}
          {showFieldDots &&
            (fieldPositions || []).map((spot) => {
              // Map 0..100 normalized coordinates into the ground oval
              const nx = (Number(spot.x) - 50) / 50;
              const ny = (Number(spot.y) - 50) / 50;
              const len = Math.hypot(nx, ny);
              const clampedScale = len > 0.9 ? 0.9 / len : 1;
              const px = CX + nx * clampedScale * (GROUND_R - 14);
              const py = CY + ny * clampedScale * (GROUND_R - 14);
              return (
                <circle
                  key={spot.id}
                  cx={px}
                  cy={py}
                  r="11.5"
                  fill="#FFFFFF"
                  stroke="#09090B"
                  strokeWidth="2.5"
                  style={{ filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.75))' }}
                />
              );
            })}

          {/* Subtle cinematic vignette */}
          <circle cx={CX} cy={CY} r={620} fill="url(#crStadiumHalo)" pointerEvents="none" />
        </svg>

        {/* Bottom-Centered Legend / Summary Bar (Carbon Red Pro palette) */}
        {showBottomBar && (
          <div
            className="absolute left-1/2 -translate-x-1/2 overflow-hidden"
            style={{
              bottom: 22,
              minWidth: 580,
              boxShadow: '0 10px 30px rgba(0,0,0,0.75)',
              border: '2px solid #FFFFFF',
            }}
          >
            {/* Top Carbon Red Team Score Strip */}
            <div
              className="flex items-center justify-center px-6 tabular-nums"
              style={{
                height: 36,
                background: `linear-gradient(90deg, ${CR.redDark} 0%, ${CR.red} 50%, ${CR.redDark} 100%)`,
                borderBottom: `2px solid ${CR.white}`,
              }}
            >
              <span
                className="font-black uppercase tracking-wider"
                style={{ fontSize: 20, color: CR.white }}
              >
                {(team?.name || 'TEAM').toUpperCase()} :- {innings.runs}-{innings.wickets} (
                {formatOvers(innings.legalBalls)})
              </span>
            </div>

            {/* Bottom Black Legend / Off-On Strip */}
            <div
              className="flex items-center justify-center gap-7 px-6"
              style={{
                height: 36,
                background: 'linear-gradient(90deg, #09090B 0%, #18181B 50%, #09090B 100%)',
              }}
            >
              {showBallLegend ? (
                <>
                  <LegendItem color="#22C55E" label="1S" />
                  <LegendItem color="#A855F7" label="2S & 3S" />
                  <LegendItem color="#EF4444" label="4S" />
                  <LegendItem color="#FACC15" label="6S" />
                </>
              ) : (
                <>
                  <span className="font-black uppercase tracking-wider tabular-nums" style={{ fontSize: 17, color: CR.white }}>
                    OFF SIDE: <span style={{ color: '#FCA5A5' }}>{stats.offSideRuns}</span>
                  </span>
                  <span className="font-black uppercase tracking-wider tabular-nums" style={{ fontSize: 17, color: CR.white }}>
                    ON SIDE: <span style={{ color: '#FCA5A5' }}>{stats.onSideRuns}</span>
                  </span>
                  <span className="font-black uppercase tracking-wider tabular-nums" style={{ fontSize: 17, color: CR.white }}>
                    EXTRAS: <span style={{ color: '#FCA5A5' }}>{stats.extras}</span>
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </CrScaledStage>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-2 font-black uppercase tracking-wider" style={{ fontSize: 16, color: '#FFFFFF' }}>
      <span
        className="inline-block w-4 h-4 rounded-full border border-white/80"
        style={{ background: color, boxShadow: `0 0 8px ${color}88` }}
      />
      {label}
    </span>
  );
}

/* ============================================================================
 * 6. MATCH COMPARISON COMPACT CARD (Centered Lower-Middle — Video 00:53)
 * ============================================================================ */
export function CarbonRedMatchComparisonCard({
  match,
  teamMap,
}: {
  match: CricketMatch;
  teamMap: Map<string, Team>;
}) {
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const activeInn = match.currentInningsIndex === 1 ? inn2 : inn1;
  const t1 = teamMap.get(inn1.battingTeamId) ?? teamMap.get(match.team1Id);
  const t2 = teamMap.get(inn2.battingTeamId) ?? teamMap.get(match.team2Id);

  return (
    <CrScaledStage>
      <div
        className="absolute left-1/2 -translate-x-1/2 overflow-hidden cr-anim-lw-card"
        style={{
          bottom: 34,
          width: 580,
          boxShadow: '0 14px 36px rgba(0,0,0,0.75)',
          border: `2px solid ${CR.white}`,
        }}
      >
        {/* Top AFTER X.Y OVERS bar */}
        <div
          className="flex items-center justify-center px-5 tabular-nums"
          style={{
            height: 36,
            background: 'linear-gradient(90deg, #09090B 0%, #27272A 50%, #09090B 100%)',
            borderBottom: `3px solid ${CR.red}`,
          }}
        >
          <span
            className="font-black uppercase tracking-[0.08em]"
            style={{ fontSize: 19, color: CR.white }}
          >
            AFTER {formatOvers(activeInn.legalBalls)} OVERS
          </span>
        </div>

        {/* Two-column score split */}
        <div className="grid grid-cols-2">
          {/* Team 1: Crisp White Panel */}
          <div
            className="flex flex-col items-center justify-center py-3 px-4 tabular-nums"
            style={{
              background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 100%)',
              borderRight: `3px solid ${CR.red}`,
            }}
          >
            <span
              className="font-black uppercase truncate max-w-full"
              style={{ fontSize: 20, color: CR.zincText }}
            >
              {(t1?.name || 'TEAM 1').toUpperCase()}
            </span>
            <span
              className="font-black leading-none mt-1"
              style={{ fontSize: 38, color: CR.red }}
            >
              {inn1.runs}-{inn1.wickets}
            </span>
          </div>

          {/* Team 2: Carbon Red Panel */}
          <div
            className="flex flex-col items-center justify-center py-3 px-4 tabular-nums"
            style={{
              background: `linear-gradient(180deg, ${CR.red} 0%, ${CR.redDark} 100%)`,
            }}
          >
            <span
              className="font-black uppercase truncate max-w-full"
              style={{ fontSize: 20, color: CR.white }}
            >
              {(t2?.name || 'TEAM 2').toUpperCase()}
            </span>
            <span
              className="font-black leading-none mt-1"
              style={{ fontSize: 38, color: CR.white }}
            >
              {inn2.runs}-{inn2.wickets}
            </span>
          </div>
        </div>
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 7. BOTTOM BAR — MINI CURR. PARTNERSHIP (Video 01:03 – 01:06)
 * ============================================================================ */
export function CarbonRedMiniPartnershipBar({
  match,
  innings,
  teamMap,
  crr,
  rrr,
}: {
  match: CricketMatch;
  innings: InningsState;
  teamMap: Map<string, Team>;
  crr: string;
  rrr: string;
}) {
  const batTeam = teamMap.get(innings.battingTeamId) ?? teamMap.get(match.team1Id);
  const batCard = computeBattingCard(innings, batTeam);
  const striker = batCard.find((b) => b.playerId === innings.strikerId);
  const nonStriker = batCard.find((b) => b.playerId === innings.nonStrikerId);
  const partnership = computeCurrentPartnership(innings);
  const innLabel = match.currentInningsIndex === 1 ? '2ND INN' : '1ST INN';

  return (
    <CrScaledStage>
      <div
        className="absolute inset-x-0 cr-anim-lw-card"
        style={{
          bottom: 14,
          boxShadow: '0 10px 30px rgba(0,0,0,0.75)',
        }}
      >
        {/* Main Full-Width Strip */}
        <div
          className="flex items-stretch w-full"
          style={{
            height: 68,
            background: 'linear-gradient(90deg, #09090B 0%, #18181B 50%, #09090B 100%)',
            borderTop: `3px solid ${CR.red}`,
            borderBottom: '2px solid rgba(255,255,255,0.28)',
          }}
        >
          {/* Team Code Box */}
          <div
            className="flex items-center justify-center px-5 shrink-0"
            style={{
              width: 140,
              background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 100%)',
              borderRight: `4px solid ${CR.red}`,
            }}
          >
            <span
              className="font-black uppercase truncate"
              style={{ fontSize: 28, color: CR.zincText }}
            >
              {(batTeam?.shortName || batTeam?.name || 'BAT').slice(0, 5).toUpperCase()}
            </span>
          </div>

          {/* Score + Overs */}
          <div
            className="flex flex-col items-center justify-center px-4 shrink-0 tabular-nums"
            style={{
              width: 150,
              background: `linear-gradient(180deg, ${CR.red} 0%, ${CR.redDark} 100%)`,
              borderRight: '2px solid rgba(255,255,255,0.25)',
            }}
          >
            <span className="font-black leading-none" style={{ fontSize: 30, color: CR.white }}>
              {innings.runs}-{innings.wickets}
            </span>
            <span className="font-extrabold uppercase mt-1 leading-none" style={{ fontSize: 13.5, color: '#FEE2E2' }}>
              {innLabel} · {formatOvers(innings.legalBalls)}({innings.maxOvers})
            </span>
          </div>

          {/* CURRENT PARTNERSHIP Label Box */}
          <div
            className="flex flex-col items-center justify-center px-5 shrink-0"
            style={{
              width: 210,
              background: CR.white,
              borderRight: `4px solid ${CR.red}`,
            }}
          >
            <span className="font-black uppercase leading-tight" style={{ fontSize: 19, color: CR.zincText }}>
              CURRENT
            </span>
            <span className="font-black uppercase leading-tight" style={{ fontSize: 19, color: CR.red }}>
              PARTNERSHIP
            </span>
          </div>

          {/* Big Partnership Runs & Balls */}
          <div
            className="flex items-center justify-center gap-3 px-6 shrink-0 tabular-nums"
            style={{
              width: 210,
              background: 'linear-gradient(180deg, #18181B 0%, #09090B 100%)',
              borderRight: '2px solid rgba(255,255,255,0.2)',
            }}
          >
            <span className="font-black leading-none" style={{ fontSize: 48, color: CR.white }}>
              {partnership.runs}
            </span>
            <div className="flex flex-col leading-none">
              <span className="font-extrabold uppercase" style={{ fontSize: 13, color: '#FCA5A5' }}>
                OFF
              </span>
              <span className="font-black" style={{ fontSize: 28, color: CR.white }}>
                {partnership.balls}
              </span>
            </div>
          </div>

          {/* Right Both Batters */}
          <div className="flex-1 flex flex-col justify-center gap-1 px-6 tabular-nums">
            <div className="flex items-center justify-between gap-4">
              <span className="font-black uppercase truncate" style={{ fontSize: 19, color: CR.white }}>
                {striker?.playerName || 'STRIKER'} *
              </span>
              <span className="font-black shrink-0" style={{ fontSize: 20, color: CR.white }}>
                {striker?.runs ?? 0}{' '}
                <span className="font-bold text-zinc-400" style={{ fontSize: 16 }}>
                  {striker?.balls ?? 0}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-extrabold uppercase truncate text-zinc-300" style={{ fontSize: 17.5 }}>
                {nonStriker?.playerName || 'NON-STRIKER'}
              </span>
              <span className="font-black shrink-0 text-zinc-200" style={{ fontSize: 18 }}>
                {nonStriker?.runs ?? 0}{' '}
                <span className="font-bold text-zinc-400" style={{ fontSize: 15 }}>
                  {nonStriker?.balls ?? 0}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Ultra-thin Bottom Ticker */}
        <div
          className="flex items-center justify-center gap-6 px-6 tabular-nums"
          style={{
            height: 22,
            background: '#050507',
            borderBottom: `2px solid ${CR.red}`,
          }}
        >
          <span className="font-black uppercase tracking-widest" style={{ fontSize: 12.5, color: CR.white }}>
            CRR : <span style={{ color: '#FCA5A5' }}>{crr}</span>
          </span>
          {match.currentInningsIndex === 1 && (
            <span className="font-black uppercase tracking-widest" style={{ fontSize: 12.5, color: CR.white }}>
              REQUIRED RR : <span style={{ color: '#FCA5A5' }}>{rrr}</span>
            </span>
          )}
        </div>
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 8. BOTTOM BAR — TOURNAMENT NAME RIBBON (Video 01:10 – 01:12)
 * ============================================================================ */
export function CarbonRedTournamentRibbon({
  tournamentName,
}: {
  tournamentName: string;
}) {
  return (
    <CrScaledStage>
      <div
        className="absolute inset-x-0 flex items-center justify-center cr-anim-lw-card"
        style={{
          bottom: 18,
          height: 50,
          background:
            'linear-gradient(90deg, #09090B 0%, #7F1D1D 20%, #DC2626 50%, #7F1D1D 80%, #09090B 100%)',
          borderTop: `2px solid ${CR.white}`,
          borderBottom: `2px solid ${CR.white}`,
          boxShadow: '0 8px 26px rgba(0,0,0,0.75)',
        }}
      >
        <span
          className="font-black uppercase tracking-[0.06em] truncate px-8"
          style={{
            fontSize: 27,
            color: CR.white,
            textShadow: '0 2px 8px rgba(0,0,0,0.65)',
          }}
        >
          {tournamentName}
        </span>
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 9. BOTTOM BAR — VERSUS (Video 01:13 – 01:15)
 * ============================================================================ */
export function CarbonRedClassicVersusBar({
  team1,
  team2,
  venueText,
}: {
  team1?: Team;
  team2?: Team;
  venueText: string;
}) {
  return (
    <CrScaledStage>
      <div
        className="absolute left-1/2 -translate-x-1/2 overflow-hidden cr-anim-lw-card"
        style={{
          bottom: 18,
          width: 960,
          boxShadow: '0 10px 30px rgba(0,0,0,0.75)',
          border: `2px solid ${CR.white}`,
        }}
      >
        {/* Main Versus Row */}
        <div className="relative flex items-center" style={{ height: 52 }}>
          {/* Left Team (White Metallic) */}
          <div
            className="flex-1 h-full flex items-center justify-center px-6"
            style={{
              background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 100%)',
            }}
          >
            <span
              className="font-black uppercase truncate"
              style={{ fontSize: 26, color: CR.zincText }}
            >
              {(team1?.name || 'TEAM 1').toUpperCase()}
            </span>
          </div>

          {/* Center Bold Red V Badge */}
          <div
            className="flex items-center justify-center h-full shrink-0"
            style={{
              width: 78,
              background: 'linear-gradient(180deg, #09090B 0%, #1F1F26 100%)',
              borderLeft: `3px solid ${CR.red}`,
              borderRight: `3px solid ${CR.red}`,
            }}
          >
            <span
              className="font-black leading-none"
              style={{
                fontSize: 42,
                color: CR.redBright,
                textShadow: '0 2px 10px rgba(239,26,26,0.65)',
              }}
            >
              V
            </span>
          </div>

          {/* Right Team (Carbon Red) */}
          <div
            className="flex-1 h-full flex items-center justify-center px-6"
            style={{
              background: `linear-gradient(180deg, ${CR.red} 0%, ${CR.redDark} 100%)`,
            }}
          >
            <span
              className="font-black uppercase truncate"
              style={{ fontSize: 26, color: CR.white }}
            >
              {(team2?.name || 'TEAM 2').toUpperCase()}
            </span>
          </div>
        </div>

        {/* Venue / Sub-strip */}
        <div
          className="flex items-center justify-center px-6"
          style={{
            height: 26,
            background: '#09090B',
            borderTop: `2px solid ${CR.red}`,
          }}
        >
          <span
            className="font-extrabold uppercase tracking-[0.1em] truncate"
            style={{ fontSize: 14.5, color: CR.white }}
          >
            {venueText}
          </span>
        </div>
      </div>
    </CrScaledStage>
  );
}

/* ============================================================================
 * 10. BOTTOM-LEFT 4's / 6's TOURNAMENT BOUNDARY BADGE (Video 00:03 – 00:09)
 *     Flush above the left side of the Carbon Red Pro Black & White scoreboard bar
 * ============================================================================ */
export function CarbonRedTournamentBoundaryBadge({
  kind,
  count,
}: {
  kind: 'SIXES' | 'FOURS';
  count: number;
}) {
  const isSix = kind === 'SIXES';
  return (
    <div
      key={`cr-boundary-${kind}`}
      className="absolute z-30 pointer-events-none select-none cr-anim-boundary-in"
      style={{
        left: 4,
        bottom: 74,
        width: 248,
        fontFamily: CONDENSED_FONT,
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.8)',
      }}
    >
      {/* Top glossy Black/Carbon panel with diagonal White & Red geometric burst + Huge Number */}
      <div
        className="relative flex items-center justify-center overflow-hidden"
        style={{
          height: 66,
          background:
            'linear-gradient(140deg, #1E1E26 0%, #09090C 52%, #1D090C 100%)',
          borderTop: `2px solid ${CR.white}`,
          borderRight: '2px solid rgba(255,255,255,0.45)',
          borderLeft: `5px solid ${CR.redBright}`,
        }}
      >
        {/* Subtle diagonal geometric light rays matching Carbon Red Pro aesthetic */}
        <svg
          viewBox="0 0 248 66"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="none"
        >
          <polygon points="150,0 248,0 248,66 112,66" fill={CR.red} opacity="0.28" />
          <polygon points="184,0 218,0 176,66 142,66" fill={CR.white} opacity="0.1" />
          <polygon points="0,0 44,0 14,66 0,66" fill={CR.redBright} opacity="0.16" />
        </svg>

        {/* Continuous subtle specular sweep */}
        <div
          aria-hidden="true"
          className="cr-anim-boundary-sheen absolute inset-y-[-10%] w-16 pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.38) 50%, rgba(255,255,255,0) 100%)',
          }}
        />

        {/* Metallic White Giant Counter Number */}
        <span
          className="relative z-10 font-black tabular-nums leading-none cr-anim-boundary-num"
          style={{
            fontSize: 56,
            letterSpacing: '-0.02em',
            color: CR.white,
            textShadow: isSix
              ? '0 3px 0 #DC2626, 0 6px 18px rgba(0, 0, 0, 0.85)'
              : '0 3px 0 #991B1B, 0 6px 18px rgba(0, 0, 0, 0.85)',
          }}
        >
          {count}
        </span>
      </div>

      {/* Bottom White Metallic Ribbon matching the Black & White scoreboard bar */}
      <div
        className="relative flex items-center justify-center gap-1.5 px-3 overflow-hidden"
        style={{
          height: 30,
          background: `linear-gradient(180deg, ${CR.silverTop} 0%, #E2E8F0 60%, ${CR.silverBot} 100%)`,
          borderTop: `2.5px solid ${CR.red}`,
          borderBottom: `2px solid ${CR.black}`,
          borderLeft: `5px solid ${CR.black}`,
          borderRight: `4px solid ${CR.red}`,
        }}
      >
        <span
          className="font-black uppercase tracking-[0.06em] leading-none"
          style={{ fontSize: 16.5, color: CR.zincText }}
        >
          TOURNAMENT
        </span>
        <span
          className="font-black uppercase tracking-[0.06em] leading-none"
          style={{ fontSize: 16.5, color: CR.red }}
        >
          {kind}
        </span>
      </div>
    </div>
  );
}

