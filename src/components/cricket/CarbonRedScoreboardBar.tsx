import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
  tournamentName?: string;
  tossText?: string;
  brandTitle?: string;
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
      bg: 'linear-gradient(90deg, #050505 0%, #991b1b 24%, #dc2626 50%, #991b1b 76%, #050505 100%)',
      badgeBg: '#ffffff',
      badgeText: '#991b1b',
    };
  }
  if (normalized === 'SIX' || normalized === '6') {
    return {
      badge: `${batTeamCode} · 6 RUNS`,
      label: 'SIX',
      caption: cleanCaption || `${strikerName} · MAXIMUM SIX`,
      bg: 'linear-gradient(90deg, #050505 0%, #c2410c 22%, #f97316 50%, #c2410c 78%, #050505 100%)',
      badgeBg: '#fef08a',
      badgeText: '#09090b',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      badge: `${batTeamCode} · 4 RUNS`,
      label: 'FOUR',
      caption: cleanCaption || `${strikerName} · BOUNDARY FOUR`,
      bg: 'linear-gradient(90deg, #050505 0%, #1d4ed8 24%, #2563eb 50%, #1d4ed8 76%, #050505 100%)',
      badgeBg: '#fef08a',
      badgeText: '#09090b',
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
      bg: 'linear-gradient(90deg, #050505 0%, #15803d 24%, #16a34a 50%, #15803d 76%, #050505 100%)',
      badgeBg: '#ffffff',
      badgeText: '#052e16',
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

function getBallBoxStyle(ball: ProScoreboardBallDot | null): {
  bg: string;
  color: string;
  border: string;
} {
  if (!ball) {
    return {
      bg: 'rgba(255, 255, 255, 0.94)',
      color: '#09090b',
      border: 'rgba(255, 255, 255, 0.9)',
    };
  }
  const upper = String(ball.label || '')
    .trim()
    .toUpperCase();
  const isWide = upper.includes('WD') || upper.includes('WIDE');

  // Exact ball color coding:
  // 4 -> Orange, 6 -> Orange, Wicket -> Red, Wide -> Green, Normal/Dot -> Crisp White + Dark Ink
  if (ball.isWicket || upper === 'W' || upper.startsWith('W+') || upper.includes('OUT')) {
    return {
      bg: '#DC2626',
      color: '#FFFFFF',
      border: '#F87171',
    };
  }
  if (ball.isBoundary6 || upper === '6' || ball.isBoundary4 || upper === '4') {
    return {
      bg: '#F97316',
      color: '#FFFFFF',
      border: '#FDBA74',
    };
  }
  if (isWide) {
    return {
      bg: '#16A34A',
      color: '#FFFFFF',
      border: '#4ADE80',
    };
  }
  if (ball.isExtra) {
    return {
      bg: '#16A34A',
      color: '#FFFFFF',
      border: '#4ADE80',
    };
  }
  return {
    bg: '#FFFFFF',
    color: '#09090B',
    border: '#E4E4E7',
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
        className="w-[46px] h-[46px] object-contain rounded-full bg-black/60 p-[2px]"
        style={{
          filter: 'drop-shadow(0 2px 6px rgba(0, 0, 0, 0.9))',
        }}
      />
    );
  }
  return (
    <div
      className="w-[42px] h-[42px] rounded-full flex items-center justify-center font-black uppercase tracking-tight text-white"
      style={{
        fontSize: 13,
        background: 'radial-gradient(circle at 30% 25%, #27272a 0%, #050507 85%)',
        border: '1.5px solid rgba(255, 255, 255, 0.45)',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.9)',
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
  inningsNumber = 1,
  projectedScore = 0,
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
  tournamentName,
  tossText,
  brandTitle = 'STAR EVENT LIVE',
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
  const BASE_HEIGHT = 76;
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

  const cleanTournamentName = (tournamentName || tickerTitle || 'TOURNAMENT')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const cleanTossText = (tossText || `${batTeamCode} WON TOSS`)
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const cleanBrandTitle = (brandTitle || 'STAR EVENT LIVE')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const displayTeamLabel = (batTeamName || batTeamCode || 'TEAM')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const displayBowlTeamLabel = (bowlTeamName || bowlTeamCode || 'BOWLING')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const resolvedProjected = Math.max(runs, Math.round(projectedScore || 0));

  // Rotating info slides rendered inside the center metallic white/silver block
  const infoSlides = useMemo(() => {
    const slides: Array<{
      key: string;
      label: string;
      value: string;
      isNumeric: boolean;
    }> = [];

    if (target !== null && target > 0) {
      slides.push({
        key: 'target',
        label: 'TARGET',
        value: String(target),
        isNumeric: true,
      });
      if (needRuns !== null) {
        slides.push({
          key: 'need',
          label: `NEED ${needRuns}`,
          value: `${needBalls ?? 0} BALLS`,
          isNumeric: false,
        });
      }
    } else {
      slides.push({
        key: 'projected',
        label: 'PROJECT SCORE',
        value: String(resolvedProjected),
        isNumeric: true,
      });
    }

    slides.push(
      {
        key: 'toss',
        label: 'TOSS',
        value: cleanTossText,
        isNumeric: false,
      },
      {
        key: 'tournament',
        label: 'TOURNAMENT',
        value: cleanTournamentName,
        isNumeric: false,
      }
    );

    return slides;
  }, [target, needRuns, needBalls, resolvedProjected, cleanTossText, cleanTournamentName]);

  const [infoIdx, setInfoIdx] = useState(0);
  useEffect(() => {
    setInfoIdx(0);
  }, [inningsNumber]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setInfoIdx((prev) => (prev + 1) % infoSlides.length);
    }, 4200);
    return () => window.clearInterval(id);
  }, [infoSlides.length]);

  const activeInfoSlide = infoSlides[infoIdx % infoSlides.length] ?? infoSlides[0];

  // Only render balls that have actually been bowled (no static empty white boxes)
  const recentBalls = useMemo(() => {
    return balls.length > 6 ? balls.slice(-6) : balls;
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

  const formattedOversParens = `(${oversText || '0.0'})`;
  const formattedBowlerOversParens = `(${bowlerOvers || '0.0'})`;

  const barContent = (
    <div
      className="w-full relative overflow-hidden select-none"
      style={{
        width: compact ? BASE_WIDTH : '100%',
        height: BASE_HEIGHT,
        fontFamily: "'Plus Jakarta Sans', 'Oswald', system-ui, sans-serif",
        boxShadow: '0 8px 26px rgba(0, 0, 0, 0.6)',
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

      {/* ================= FULL-BAR EVENT BANNER / PATI BANNER / LIVE SCORE SLOTS ================= */}
      <AnimatePresence mode="wait">
        {eventPreset ? (
          <motion.div
            key={`cr-event-${activeEvent?.id ?? eventPreset.label}`}
            initial={{ opacity: 0, scaleX: 0.28 }}
            animate={{ opacity: 1, scaleX: 1 }}
            exit={{ opacity: 0, scaleX: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            className="absolute inset-0 z-20 flex items-center justify-between px-8 overflow-hidden"
            style={{
              background: eventPreset.bg,
              borderTop: '1px solid rgba(255,255,255,0.28)',
              borderBottom: '3px solid #ef4444',
            }}
          >
            <motion.div
              aria-hidden="true"
              initial={{ x: '-120%' }}
              animate={{ x: '220%' }}
              transition={{ duration: 1.15, repeat: Infinity, repeatDelay: 0.35, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-y-0 w-1/3"
              style={{
                background:
                  'linear-gradient(110deg, transparent 0%, rgba(255,255,255,0.26) 50%, transparent 100%)',
              }}
            />
            <TeamCircleEmblem
              code={batTeamCode}
              name={batTeamName}
              logo={batTeamLogo}
              showTeamLogo={showTeamLogo}
            />
            <div className="relative z-10 flex items-center justify-center gap-5 min-w-0 px-4">
              <motion.span
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.05, duration: 0.22 }}
                className="px-3.5 py-1 rounded font-black uppercase tracking-wider shrink-0"
                style={{
                  fontSize: 13,
                  background: eventPreset.badgeBg,
                  color: eventPreset.badgeText,
                }}
              >
                {eventPreset.badge}
              </motion.span>
              <motion.span
                initial={{ opacity: 0, scale: 0.45 }}
                animate={{ opacity: 1, scale: [1.18, 0.96, 1.06, 1] }}
                transition={{ duration: 0.55, ease: 'easeOut' }}
                className="font-black italic uppercase tracking-[0.14em] truncate"
                style={{
                  fontSize: eventPreset.label === 'SIX' || eventPreset.label === 'FOUR' ? 44 : 32,
                  color: eventPreset.label === 'SIX' || eventPreset.label === 'FOUR' ? '#fef08a' : '#ffffff',
                  textShadow: '0 4px 14px rgba(0,0,0,0.75)',
                }}
              >
                {eventPreset.label}
              </motion.span>
              <motion.span
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.08, duration: 0.22 }}
                className="font-extrabold uppercase tracking-wider text-zinc-100 truncate max-w-[300px]"
                style={{ fontSize: 14 }}
              >
                {eventPreset.caption}
              </motion.span>
            </div>
            <TeamCircleEmblem
              code={bowlTeamCode}
              name={bowlTeamName}
              logo={bowlTeamLogo}
              showTeamLogo={showTeamLogo}
            />
          </motion.div>
        ) : activeBanner ? (
          /* ================= FULL-BAR PATI BANNER (WINNER / VERSUS / TOSS / MESSAGE) ================= */
          <motion.div
            key={`cr-banner-${activeBanner.kind}-${activeBanner.headline}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 z-20 flex items-center justify-between px-8"
            style={{
              background:
                'linear-gradient(90deg, #040406 0%, #141418 24%, #060609 50%, #141418 76%, #040406 100%)',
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
                  className="font-bold uppercase tracking-wider text-zinc-200 truncate max-w-full mt-0.5"
                  style={{ fontSize: 12.5 }}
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
          </motion.div>
        ) : (
          /* ================= PIXEL-ALIGNED OVERLAY CONTENT SLOTS ON THE PNG BAR ================= */
          <motion.div
            key="cr-live-score-slots"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="absolute inset-0 z-10"
          >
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

          {/* 2. DARKENED TEAM ("SARA XI") + "STAR EVENT LIVE" + SCORE & OVERS ZONE */}
          <div
            className="absolute flex items-center justify-between gap-2 pl-2.5 pr-4 rounded-sm"
            style={{
              left: '9.65%',
              width: '20.75%',
              top: '5%',
              height: '86%',
              background:
                'linear-gradient(180deg, rgba(2, 2, 4, 0.94) 0%, rgba(0, 0, 0, 0.97) 100%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
            }}
          >
            {/* Left Stack: Team Name ("SARA XI") + "STAR EVENT LIVE" slightly downward at ~45% opacity, matching font size */}
            <div className="flex flex-col justify-center min-w-0 flex-1 pr-1">
              <span
                className="font-black uppercase tracking-tight text-white truncate leading-none"
                style={{ fontSize: 13 }}
              >
                {displayTeamLabel}
              </span>
              <span
                className="font-black uppercase tracking-tight text-white truncate leading-none mt-[7px]"
                style={{ fontSize: 13, opacity: 0.46 }}
              >
                {cleanBrandTitle}
              </span>
            </div>

            {/* Right Score + Overs in Parentheses: slightly smaller & shifted slightly left so it never crowds the divider */}
            <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums mr-1.5">
              <RollingScoreText
                value={`${runs}-${wickets}`}
                className="font-black text-white leading-none"
                style={{
                  fontSize: 25,
                  letterSpacing: '-0.4px',
                  textShadow: '0 2px 8px rgba(0,0,0,0.9)',
                }}
              />
              <RollingScoreText
                value={formattedOversParens}
                className="font-extrabold text-zinc-200 leading-none"
                style={{ fontSize: 13.5 }}
              />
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
              <RollingScoreText
                value={`(${batter1Balls === '' ? 0 : batter1Balls})`}
                className="font-bold text-zinc-300"
                style={{ fontSize: 11.5 }}
              />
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
              <RollingScoreText
                value={`(${batter2Balls === '' ? 0 : batter2Balls})`}
                className="font-bold text-zinc-300"
                style={{ fontSize: 11.5 }}
              />
            </div>
          </div>

          {/* 4. CENTER METALLIC SILVER-WHITE BLOCK (55.35% – 63.28%): Animated Project Score / Target · Toss · Tournament */}
          <div
            className="absolute flex flex-col items-center justify-center text-center px-1.5 overflow-hidden"
            style={{ left: '55.35%', width: '7.93%', top: '4%', height: '90%' }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`cr-info-${activeInfoSlide.key}-${activeInfoSlide.value}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                className="w-full flex flex-col items-center justify-center"
              >
                <span
                  className="font-black uppercase tracking-wide leading-none truncate max-w-full"
                  style={{ fontSize: 9, color: '#b91c1c' }}
                >
                  {activeInfoSlide.label}
                </span>
                <span
                  className={`font-black uppercase leading-tight mt-0.5 max-w-full ${
                    activeInfoSlide.isNumeric ? 'tabular-nums' : 'line-clamp-3 break-words'
                  }`}
                  style={{
                    fontSize: activeInfoSlide.isNumeric ? 22 : 10.5,
                    color: '#09090b',
                    letterSpacing: activeInfoSlide.isNumeric ? '-0.4px' : '-0.01em',
                  }}
                >
                  {activeInfoSlide.value}
                </span>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* 5. DARKENED MIDDLE-RIGHT BOX (63.35% – 72.80%): Bowling Team Name */}
          <div
            className="absolute flex flex-col items-center justify-center text-center px-1.5 rounded-sm"
            style={{
              left: '63.35%',
              width: '9.45%',
              top: '4%',
              height: '88%',
              background:
                'linear-gradient(180deg, rgba(2, 2, 4, 0.96) 0%, rgba(0, 0, 0, 0.99) 100%)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
            }}
          >
            <span
              className="font-black uppercase text-white leading-tight line-clamp-2 max-w-full"
              style={{
                fontSize: displayBowlTeamLabel.length > 14 ? 12.5 : 14.5,
                letterSpacing: '-0.01em',
              }}
            >
              {displayBowlTeamLabel}
            </span>
            <span
              className="font-extrabold uppercase tracking-[0.14em] text-zinc-400 leading-none mt-1"
              style={{ fontSize: 9 }}
            >
              BOWLING
            </span>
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

          {/* 6. FAR-RIGHT BOWLER & BIGGER COLOR-CODED BALL BOXES OR DARKENED BOTTOM NEED ("MORE / BALLS") */}
          {bottomNeed ? (
            <div
              className="absolute flex items-center justify-around px-2.5 rounded-sm"
              style={{
                left: '78.75%',
                width: '16.1%',
                top: '5%',
                height: '86%',
                background:
                  'linear-gradient(180deg, rgba(2, 2, 4, 0.96) 0%, rgba(0, 0, 0, 0.99) 100%)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
              }}
            >
              <div className="flex flex-col items-center leading-none">
                <span
                  className="font-black uppercase text-orange-400 tracking-wider"
                  style={{ fontSize: 11 }}
                >
                  {bottomNeed.middleTop}
                </span>
                <RollingScoreText
                  value={bottomNeed.runsValue}
                  className="font-black text-white tabular-nums mt-0.5"
                  style={{ fontSize: 23 }}
                />
              </div>
              <div className="h-9 w-px bg-white/30" />
              <div className="flex flex-col items-center leading-none">
                <span
                  className="font-black uppercase text-zinc-200 tracking-wider"
                  style={{ fontSize: 11 }}
                >
                  {bottomNeed.rightLabel}
                </span>
                <RollingScoreText
                  value={bottomNeed.ballsValue}
                  className="font-black text-white tabular-nums mt-0.5"
                  style={{ fontSize: 23 }}
                />
              </div>
            </div>
          ) : (
            <div
              className="absolute flex flex-col justify-between px-2 py-[4px] rounded-sm"
              style={{
                left: '78.75%',
                width: '16.1%',
                top: '4%',
                height: '90%',
                background:
                  'linear-gradient(180deg, #060608 0%, #000000 100%)',
              }}
            >
              {/* Bowler Name + Animated Figures & Overs in Parentheses */}
              <div className="flex items-center justify-between gap-1.5 border-b border-white/25 pb-[3px]">
                <span
                  className="font-black uppercase text-white truncate leading-none"
                  style={{ fontSize: 13 }}
                >
                  {bowlerName}
                </span>
                <span
                  className="font-black text-zinc-100 tabular-nums shrink-0 leading-none inline-flex items-baseline gap-1"
                  style={{ fontSize: 12.5 }}
                >
                  <RollingScoreText value={bowlerFigs} />
                  <RollingScoreText
                    value={formattedBowlerOversParens}
                    className="text-zinc-300 font-bold"
                    style={{ fontSize: 11.5 }}
                  />
                </span>
              </div>

              {/* Animated Ball-by-Ball Boxes: Hidden Until Run/Ball Is Updated */}
              <div className="grid grid-cols-6 gap-[4px] pt-[2px] h-[32px] items-center">
                <AnimatePresence mode="popLayout">
                  {recentBalls.map((ball) => {
                    const boxStyle = getBallBoxStyle(ball);
                    const label = ball.label;
                    return (
                      <motion.div
                        key={ball.id}
                        layout
                        initial={{ opacity: 0, scale: 0.35, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.4, y: -8 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                        className="w-full flex items-center justify-center rounded-[3px] font-black tabular-nums leading-none shadow-xs"
                        style={{
                          height: 30,
                          background: boxStyle.bg,
                          color: boxStyle.color,
                          border: `1.5px solid ${boxStyle.border}`,
                          fontSize:
                            label.length > 2 ? 9.5 : label.length > 1 ? 11.5 : 14.5,
                        }}
                      >
                        {label}
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>
            </div>
          )}
          </motion.div>
        )}
      </AnimatePresence>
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
