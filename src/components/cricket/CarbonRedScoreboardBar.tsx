import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import type {
  ScoreboardBottomNeedInfo,
  ScoreboardPatiBanner,
  TataIplEventBanner,
  TataIplWinnerInfo,
} from './TataIplScoreboardBar';

const CARBON_RED_BAR_IMAGE =
  '/assets/aistudio/AUCTION__20261130_170055_0000_5c0fd920.png';

// Exact 6 white ball-box x-coordinates measured from the 4000x2250 graphic
const WHITE_BALL_BOX_SLOTS = [
  { leftPct: 79.4, widthPct: 1.68 },
  { leftPct: 81.47, widthPct: 1.7 },
  { leftPct: 83.58, widthPct: 1.67 },
  { leftPct: 85.67, widthPct: 1.68 },
  { leftPct: 87.8, widthPct: 1.68 },
  { leftPct: 89.9, widthPct: 1.67 },
] as const;

export interface CarbonRedScoreboardBarProps {
  batTeamName: string;
  batTeamCode: string;
  batTeamLogo?: string;
  bowlTeamName: string;
  bowlTeamCode: string;
  bowlTeamLogo?: string;
  showTeamLogo?: boolean;
  runs: number;
  wickets: number;
  oversText: string;
  maxOvers?: number;
  inningsNumber?: 1 | 2;
  projectedScore?: number;
  crr: string;
  rrr?: string;
  target?: number | null;
  needRuns?: number | null;
  needBalls?: number | null;
  batter1Name: string;
  batter1Runs?: number | string;
  batter1Balls?: number | string;
  batter2Name: string;
  batter2Runs?: number | string;
  batter2Balls?: number | string;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  balls?: ProScoreboardBallDot[];
  tickerTitle: string;
  activeEvent?: TataIplEventBanner | null;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  compact?: boolean;
}

function resolveCarbonRedEvent(
  type: string,
  batTeamCode: string,
  bowlTeamCode: string,
  strikerName: string,
  bowlerName: string,
  customCaption?: string
): {
  badge: string;
  label: string;
  caption: string;
  bg: string;
  badgeBg: string;
  badgeText: string;
} {
  const normalized = String(type || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const cleanCaption = customCaption ? customCaption.replace(/!+/g, '').trim() : '';

  if (normalized === 'WICKET' || normalized === 'W' || normalized === 'OUT') {
    return {
      badge: `${bowlTeamCode} STRIKES`,
      label: 'WICKET OUT',
      caption: cleanCaption || `${bowlerName} TAKES A WICKET`,
      bg: 'linear-gradient(90deg, #050505 0%, #991b1b 24%, #ef4444 50%, #991b1b 76%, #050505 100%)',
      badgeBg: '#ffffff',
      badgeText: '#991b1b',
    };
  }
  if (normalized === 'SIX' || normalized === '6') {
    return {
      badge: `${batTeamCode} · 6 RUNS`,
      label: 'MAXIMUM SIX',
      caption: cleanCaption || `${strikerName} · HUGE SIX`,
      bg: 'linear-gradient(90deg, #050505 0%, #7f1d1d 22%, #dc2626 50%, #7f1d1d 78%, #050505 100%)',
      badgeBg: '#f8fafc',
      badgeText: '#09090b',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      badge: `${batTeamCode} · 4 RUNS`,
      label: 'CRACKING FOUR',
      caption: cleanCaption || `${strikerName} · BOUNDARY FOUR`,
      bg: 'linear-gradient(90deg, #050505 0%, #1e293b 24%, #475569 50%, #1e293b 76%, #050505 100%)',
      badgeBg: '#ef4444',
      badgeText: '#ffffff',
    };
  }
  if (normalized === 'NOBALL' || normalized === 'NB') {
    return {
      badge: 'FREE HIT NEXT',
      label: 'NO BALL',
      caption: cleanCaption || `${bowlerName} OVERSTEPPED`,
      bg: 'linear-gradient(90deg, #050505 0%, #9a3412 24%, #ea580c 50%, #9a3412 76%, #050505 100%)',
      badgeBg: '#ffffff',
      badgeText: '#09090b',
    };
  }
  if (normalized === 'FREEHIT') {
    return {
      badge: batTeamCode,
      label: 'FREE HIT',
      caption: cleanCaption || `${strikerName} ON STRIKE`,
      bg: 'linear-gradient(90deg, #050505 0%, #b91c1c 24%, #ef4444 50%, #b91c1c 76%, #050505 100%)',
      badgeBg: '#ffffff',
      badgeText: '#09090b',
    };
  }
  if (normalized === 'WIDE' || normalized === 'WD' || normalized === 'WIDEBALL') {
    return {
      badge: 'EXTRA RUN',
      label: 'WIDE BALL',
      caption: cleanCaption || `${bowlerName} · RE-BOWL`,
      bg: 'linear-gradient(90deg, #050505 0%, #27272a 24%, #52525b 50%, #27272a 76%, #050505 100%)',
      badgeBg: '#ef4444',
      badgeText: '#ffffff',
    };
  }
  return {
    badge: batTeamCode,
    label: String(type || 'LIVE').replace(/!+/g, '').toUpperCase(),
    caption: cleanCaption || `${batTeamCode} LIVE`,
    bg: 'linear-gradient(90deg, #050505 0%, #27272a 50%, #050505 100%)',
    badgeBg: '#ef4444',
    badgeText: '#ffffff',
  };
}

function TeamCircleEmblem({
  code,
  name,
  logo,
  showTeamLogo,
}: {
  code: string;
  name: string;
  logo?: string;
  showTeamLogo: boolean;
}) {
  if (showTeamLogo && logo) {
    return (
      <img
        src={logo}
        alt={name}
        referrerPolicy="no-referrer"
        className="w-[46px] h-[46px] object-contain rounded-full bg-black/50 p-[2px]"
        style={{
          filter: 'drop-shadow(0 2px 6px rgba(0, 0, 0, 0.85))',
        }}
      />
    );
  }
  return (
    <div
      className="w-[42px] h-[42px] rounded-full flex items-center justify-center font-black uppercase tracking-tight text-white"
      style={{
        fontSize: 13,
        background: 'radial-gradient(circle at 30% 25%, #3f3f46 0%, #09090b 85%)',
        border: '1.5px solid rgba(255, 255, 255, 0.45)',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.85)',
      }}
    >
      {(code || name || 'TM').slice(0, 3)}
    </div>
  );
}

export function CarbonRedScoreboardBar({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  showTeamLogo = true,
  runs,
  wickets,
  oversText,
  maxOvers,
  inningsNumber = 1,
  projectedScore = 0,
  crr,
  rrr = '0.00',
  target = null,
  needRuns = null,
  needBalls = null,
  batter1Name,
  batter1Runs = 0,
  batter1Balls = 0,
  batter2Name,
  batter2Runs = 0,
  batter2Balls = 0,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  balls = [],
  tickerTitle,
  activeEvent = null,
  winnerInfo = null,
  patiBanner = null,
  bottomNeed = null,
  compact = false,
}: CarbonRedScoreboardBarProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  // Exact proportions from the 4000x2250 graphic where bar spans y=1523..1752 (230px)
  const BASE_WIDTH = 1280;
  const BASE_HEIGHT = 74;
  const IMG_FULL_HEIGHT = (BASE_WIDTH * 2250) / 4000; // 720px
  const IMG_TOP_OFFSET = -((1523 / 2250) * IMG_FULL_HEIGHT); // -487.36px

  useLayoutEffect(() => {
    if (!compact) {
      setScale(1);
      return;
    }
    const el = outerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(Math.min(1, w / BASE_WIDTH));
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [compact]);

  // Center metallic silver hub rotating stats
  const hubItems = useMemo(() => {
    if (target !== null && target > 0) {
      return [
        { label: 'TARGET', value: String(target) },
        { label: 'RRR', value: rrr || '0.00' },
        { label: 'CRR', value: crr || '0.00' },
      ];
    }
    return [
      { label: 'CRR', value: crr || '0.00' },
      {
        label: 'PROJ',
        value: String(Math.max(runs, Math.round(projectedScore || 0))),
      },
      { label: 'OVERS', value: oversText || '0.0' },
    ];
  }, [target, rrr, crr, projectedScore, runs, oversText]);

  const [hubIdx, setHubIdx] = useState(0);
  useEffect(() => {
    setHubIdx(0);
  }, [inningsNumber, Boolean(target)]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setHubIdx((prev) => (prev + 1) % hubItems.length);
    }, 3600);
    return () => window.clearInterval(id);
  }, [hubItems.length]);

  const activeHub = hubItems[hubIdx % hubItems.length] ?? hubItems[0];

  // Show the most recent 6 balls inside the 6 exact white boxes baked into the PNG
  const sixBallSlots = useMemo(() => {
    const recent = balls.length > 6 ? balls.slice(-6) : balls;
    const slots: Array<ProScoreboardBallDot | null> = [...recent];
    while (slots.length < 6) slots.push(null);
    return slots;
  }, [balls]);

  const strikerName = (strikerIndex === 2 ? batter2Name : batter1Name) || 'BATTER';
  const eventPreset = activeEvent
    ? resolveCarbonRedEvent(
        activeEvent.type,
        batTeamCode,
        bowlTeamCode,
        strikerName,
        bowlerName || 'BOWLER',
        activeEvent.caption
      )
    : null;

  const activeBanner: ScoreboardPatiBanner | null = patiBanner
    ? {
        ...patiBanner,
        badge: patiBanner.badge.replace(/!+/g, ''),
        headline: patiBanner.headline.replace(/!+/g, ''),
        subline: patiBanner.subline ? patiBanner.subline.replace(/!+/g, '') : undefined,
      }
    : winnerInfo
      ? {
          kind: 'WINNER',
          badge: (winnerInfo.badge || 'MATCH RESULT').replace(/!+/g, ''),
          headline: winnerInfo.headline.replace(/!+/g, ''),
          subline: winnerInfo.summaryLine.replace(/!+/g, ''),
        }
      : null;

  const cleanTicker = (tickerTitle || `${batTeamCode} VS ${bowlTeamCode}`)
    .replace(/!+/g, '')
    .toUpperCase();

  const barContent = (
    <div
      className="w-full relative overflow-hidden select-none"
      style={{
        width: compact ? BASE_WIDTH : '100%',
        height: BASE_HEIGHT,
        fontFamily: "'Plus Jakarta Sans', 'Oswald', system-ui, sans-serif",
        boxShadow: '0 8px 26px rgba(0, 0, 0, 0.55)',
      }}
    >
      {/* Exact Uploaded Broadcast PNG Graphic (cropped seamlessly to bar region y=1523..1752) */}
      <img
        src={CARBON_RED_BAR_IMAGE}
        alt="Carbon Red Pro Cricket Scoreboard Bar"
        referrerPolicy="no-referrer"
        aria-hidden="true"
        className="pointer-events-none select-none absolute left-0 w-full max-w-none"
        style={{
          top: IMG_TOP_OFFSET,
          height: IMG_FULL_HEIGHT,
          objectFit: 'fill',
        }}
      />

      {/* ================= FULL-BAR EVENT BANNER (FOUR / SIX / WICKET / NB / WD / FREE HIT) ================= */}
      {eventPreset ? (
        <div
          className="absolute inset-0 z-20 flex items-center justify-between px-8"
          style={{
            background: eventPreset.bg,
            borderTop: '1px solid rgba(255,255,255,0.22)',
            borderBottom: '3px solid #ef4444',
          }}
        >
          <TeamCircleEmblem
            code={batTeamCode}
            name={batTeamName}
            logo={batTeamLogo}
            showTeamLogo={showTeamLogo}
          />
          <div className="flex items-center justify-center gap-5 min-w-0 px-4">
            <span
              className="px-3 py-1 rounded font-black uppercase tracking-wider shrink-0"
              style={{
                fontSize: 12,
                background: eventPreset.badgeBg,
                color: eventPreset.badgeText,
              }}
            >
              {eventPreset.badge}
            </span>
            <span
              className="font-black uppercase tracking-wide text-white truncate"
              style={{
                fontSize: 32,
                textShadow: '0 2px 10px rgba(0,0,0,0.65)',
              }}
            >
              {eventPreset.label}
            </span>
            <span
              className="font-extrabold uppercase tracking-wider text-zinc-200 truncate max-w-[300px]"
              style={{ fontSize: 13 }}
            >
              {eventPreset.caption}
            </span>
          </div>
          <TeamCircleEmblem
            code={bowlTeamCode}
            name={bowlTeamName}
            logo={bowlTeamLogo}
            showTeamLogo={showTeamLogo}
          />
        </div>
      ) : activeBanner ? (
        /* ================= FULL-BAR PATI BANNER (WINNER / VERSUS / TOSS / MESSAGE) ================= */
        <div
          className="absolute inset-0 z-20 flex items-center justify-between px-8"
          style={{
            background:
              'linear-gradient(90deg, #050505 0%, #18181b 24%, #09090b 50%, #18181b 76%, #050505 100%)',
            borderTop: '1px solid rgba(255,255,255,0.2)',
            borderBottom: '3px solid #ef4444',
          }}
        >
          <TeamCircleEmblem
            code={batTeamCode}
            name={activeBanner.leftTeamName || batTeamName}
            logo={batTeamLogo}
            showTeamLogo={Boolean(showTeamLogo || activeBanner.forceShowLogos)}
          />
          <div className="flex flex-col items-center justify-center text-center min-w-0 px-4">
            <div className="flex items-center gap-2.5 max-w-full">
              <span
                className="px-2.5 py-0.5 rounded font-black uppercase tracking-wider shrink-0"
                style={{ fontSize: 11, background: '#ef4444', color: '#ffffff' }}
              >
                {activeBanner.badge}
              </span>
              <span
                className="font-black uppercase tracking-wide text-white truncate"
                style={{ fontSize: 22 }}
              >
                {activeBanner.headline}
              </span>
            </div>
            {activeBanner.subline && (
              <p
                className="font-bold uppercase tracking-wider text-zinc-300 truncate max-w-full mt-0.5"
                style={{ fontSize: 12 }}
              >
                {activeBanner.subline}
              </p>
            )}
          </div>
          <TeamCircleEmblem
            code={bowlTeamCode}
            name={activeBanner.rightTeamName || bowlTeamName}
            logo={bowlTeamLogo}
            showTeamLogo={Boolean(showTeamLogo || activeBanner.forceShowLogos)}
          />
        </div>
      ) : (
        /* ================= PIXEL-ALIGNED OVERLAY CONTENT SLOTS ON THE PNG BAR ================= */
        <div className="absolute inset-0 z-10">
          {/* 1. LEFT HALFTONE CIRCLE (Batting Team Emblem directly above left crimson red accent bar) */}
          <div
            className="absolute flex items-center justify-center"
            style={{ left: '3.6%', width: '5.8%', top: '4%', height: '84%' }}
          >
            <TeamCircleEmblem
              code={batTeamCode}
              name={batTeamName}
              logo={batTeamLogo}
              showTeamLogo={showTeamLogo}
            />
          </div>

          {/* 2. LEFT SCORE & OVERS ZONE (between left circle & 30.6% vertical white divider) */}
          <div
            className="absolute flex items-center justify-between gap-2 px-2.5"
            style={{ left: '9.8%', width: '20.4%', top: '6%', height: '84%' }}
          >
            <div className="flex flex-col justify-center min-w-0">
              <span
                className="font-black uppercase tracking-wider text-white truncate leading-none"
                style={{ fontSize: 17 }}
              >
                {batTeamCode}
              </span>
              <span
                className="font-bold uppercase tracking-wider text-zinc-400 truncate mt-1 leading-none"
                style={{ fontSize: 10.5 }}
              >
                {batTeamName}
              </span>
            </div>

            <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
              <RollingScoreText
                value={`${runs}-${wickets}`}
                className="font-black text-white leading-none"
                style={{
                  fontSize: 31,
                  letterSpacing: '-0.5px',
                  textShadow: '0 2px 8px rgba(0,0,0,0.85)',
                }}
              />
              <div className="flex flex-col items-end leading-none">
                <RollingScoreText
                  value={oversText}
                  className="font-black text-zinc-100"
                  style={{ fontSize: 14 }}
                />
                <span
                  className="font-bold uppercase text-red-400 mt-0.5"
                  style={{ fontSize: 9.5 }}
                >
                  {maxOvers ? `/${maxOvers} OV` : 'OVERS'}
                </span>
              </div>
            </div>
          </div>

          {/* 3. MIDDLE-LEFT BATTERS ZONE (aligned right of 30.6% vertical line & split by 47% horizontal line) */}
          {/* Batter 1 (Top Row) */}
          <div
            className="absolute flex items-center justify-between gap-2 px-3"
            style={{ left: '30.9%', width: '23.9%', top: '5%', height: '40%' }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="inline-block w-0 h-0 shrink-0"
                style={{
                  borderTop: '4.5px solid transparent',
                  borderBottom: '4.5px solid transparent',
                  borderLeft:
                    strikerIndex === 1
                      ? '7px solid #ef4444'
                      : '7px solid transparent',
                }}
              />
              <span
                className="font-black uppercase truncate"
                style={{
                  fontSize: 13.5,
                  color: strikerIndex === 1 ? '#ffffff' : '#d4d4d8',
                }}
              >
                {batter1Name}
              </span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <RollingScoreText
                value={batter1Runs === '' ? 0 : batter1Runs}
                className="font-black text-white"
                style={{ fontSize: 15 }}
              />
              <span className="font-bold text-zinc-300" style={{ fontSize: 11.5 }}>
                ({batter1Balls === '' ? 0 : batter1Balls})
              </span>
            </div>
          </div>

          {/* Batter 2 (Bottom Row below 47% horizontal divider) */}
          <div
            className="absolute flex items-center justify-between gap-2 px-3"
            style={{ left: '30.9%', width: '23.9%', top: '50%', height: '42%' }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="inline-block w-0 h-0 shrink-0"
                style={{
                  borderTop: '4.5px solid transparent',
                  borderBottom: '4.5px solid transparent',
                  borderLeft:
                    strikerIndex === 2
                      ? '7px solid #ef4444'
                      : '7px solid transparent',
                }}
              />
              <span
                className="font-black uppercase truncate"
                style={{
                  fontSize: 13.5,
                  color: strikerIndex === 2 ? '#ffffff' : '#d4d4d8',
                }}
              >
                {batter2Name}
              </span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <RollingScoreText
                value={batter2Runs === '' ? 0 : batter2Runs}
                className="font-black text-white"
                style={{ fontSize: 15 }}
              />
              <span className="font-bold text-zinc-300" style={{ fontSize: 11.5 }}>
                ({batter2Balls === '' ? 0 : batter2Balls})
              </span>
            </div>
          </div>

          {/* 4. CENTER METALLIC SILVER-WHITE BLOCK (55.35% – 63.28%) */}
          <div
            className="absolute flex flex-col items-center justify-center text-center px-1"
            style={{ left: '55.35%', width: '7.93%', top: '4%', height: '90%' }}
          >
            <span
              className="font-black uppercase tracking-wider leading-none"
              style={{ fontSize: 10, color: '#dc2626' }}
            >
              {activeHub.label}
            </span>
            <span
              className="font-black tabular-nums leading-tight mt-0.5"
              style={{ fontSize: 22, color: '#09090b', letterSpacing: '-0.4px' }}
            >
              {activeHub.value}
            </span>
          </div>

          {/* 5. MIDDLE-RIGHT STATUS / NEED + BOWLING TEAM CIRCLE (63.4% – 78.4%) */}
          <div
            className="absolute flex flex-col items-center justify-center text-center px-1.5"
            style={{ left: '63.6%', width: '9.1%', top: '6%', height: '84%' }}
          >
            {target !== null && needRuns !== null ? (
              <>
                <span
                  className="font-extrabold uppercase tracking-wider text-red-400 leading-none"
                  style={{ fontSize: 9.5 }}
                >
                  NEED {needRuns}
                </span>
                <span
                  className="font-black text-white tabular-nums leading-tight mt-1"
                  style={{ fontSize: 13 }}
                >
                  {needBalls ?? 0} BALLS
                </span>
              </>
            ) : (
              <>
                <span
                  className="font-extrabold uppercase tracking-wider text-zinc-400 leading-none truncate max-w-full"
                  style={{ fontSize: 9.5 }}
                >
                  {bowlTeamCode} BOWL
                </span>
                <span
                  className="font-black uppercase text-white leading-tight mt-1 truncate max-w-full"
                  style={{ fontSize: 11 }}
                >
                  {cleanTicker}
                </span>
              </>
            )}
          </div>

          {/* Right Halftone Circle (Bowling Team Emblem directly above right crimson red accent bar) */}
          <div
            className="absolute flex items-center justify-center"
            style={{ left: '72.9%', width: '5.5%', top: '4%', height: '84%' }}
          >
            <TeamCircleEmblem
              code={bowlTeamCode}
              name={bowlTeamName}
              logo={bowlTeamLogo}
              showTeamLogo={showTeamLogo}
            />
          </div>

          {/* 6. FAR-RIGHT BOWLER & 6 WHITE BALL BOXES (78.6% – 94.6%) OR BOTTOM NEED */}
          {bottomNeed ? (
            <div
              className="absolute flex items-center justify-around px-2 rounded"
              style={{
                left: '78.8%',
                width: '15.8%',
                top: '8%',
                height: '82%',
                background: 'rgba(9, 9, 11, 0.92)',
              }}
            >
              <div className="flex flex-col items-center leading-none">
                <span className="font-extrabold uppercase text-red-400" style={{ fontSize: 9 }}>
                  {bottomNeed.middleTop}
                </span>
                <RollingScoreText
                  value={bottomNeed.runsValue}
                  className="font-black text-white tabular-nums mt-0.5"
                  style={{ fontSize: 22 }}
                />
              </div>
              <div className="h-8 w-px bg-white/30" />
              <div className="flex flex-col items-center leading-none">
                <span className="font-extrabold uppercase text-zinc-300" style={{ fontSize: 9 }}>
                  {bottomNeed.rightLabel}
                </span>
                <RollingScoreText
                  value={bottomNeed.ballsValue}
                  className="font-black text-white tabular-nums mt-0.5"
                  style={{ fontSize: 22 }}
                />
              </div>
            </div>
          ) : (
            <>
              {/* Bowler Name + Figures on Top Row (above 47% horizontal white divider) */}
              <div
                className="absolute flex items-center justify-between gap-1.5 px-2"
                style={{ left: '78.8%', width: '15.2%', top: '5%', height: '40%' }}
              >
                <span
                  className="font-black uppercase text-white truncate"
                  style={{ fontSize: 13 }}
                >
                  {bowlerName}
                </span>
                <span
                  className="font-black text-zinc-100 tabular-nums shrink-0"
                  style={{ fontSize: 12.5 }}
                >
                  {bowlerFigs}{' '}
                  <span className="text-zinc-400 font-bold" style={{ fontSize: 10.5 }}>
                    ({bowlerOvers})
                  </span>
                </span>
              </div>

              {/* 6 Ball Values aligned DEAD-CENTER inside the 6 White Squares baked into the PNG */}
              {WHITE_BALL_BOX_SLOTS.map((slot, idx) => {
                const ball = sixBallSlots[idx];
                if (!ball) return null;

                let bg = 'transparent';
                let color = '#09090b';

                if (ball.isWicket) {
                  bg = '#dc2626';
                  color = '#ffffff';
                } else if (ball.isBoundary6) {
                  bg = '#09090b';
                  color = '#facc15';
                } else if (ball.isBoundary4) {
                  bg = '#1d4ed8';
                  color = '#ffffff';
                } else if (ball.isExtra) {
                  bg = '#15803d';
                  color = '#ffffff';
                }

                return (
                  <div
                    key={ball.id}
                    className="absolute flex items-center justify-center font-black tabular-nums leading-none"
                    style={{
                      left: `${slot.leftPct}%`,
                      width: `${slot.widthPct}%`,
                      top: '58.4%',
                      height: '36.8%',
                      background: bg,
                      color,
                      fontSize: ball.label.length > 2 ? 8.5 : ball.label.length > 1 ? 10 : 12.5,
                    }}
                  >
                    {ball.label}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );

  if (!compact) {
    return barContent;
  }

  return (
    <div
      ref={outerRef}
      className="w-full overflow-hidden relative"
      style={{ height: Math.ceil(BASE_HEIGHT * scale) }}
    >
      <div
        style={{
          width: BASE_WIDTH,
          height: BASE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {barContent}
      </div>
    </div>
  );
}
