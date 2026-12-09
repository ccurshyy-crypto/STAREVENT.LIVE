import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import { ScoreboardEventLineStrip } from './ScoreboardEventLineStrip';
import type {
  ScoreboardBottomNeedInfo,
  ScoreboardPatiBanner,
  TataIplEventBanner,
  TataIplWinnerInfo,
} from './TataIplScoreboardBar';

export interface RoyalHexScoreboardBarProps {
  batTeamName: string;
  batTeamCode: string;
  batTeamLogo?: string;
  batTeamColor?: string;
  batTeamTextColor?: string;
  bowlTeamName: string;
  bowlTeamCode: string;
  bowlTeamLogo?: string;
  bowlTeamColor?: string;
  bowlTeamTextColor?: string;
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
  /** True after an over completes and before the next bowler is selected — keeps over balls visible at reduced opacity */
  overCompletedDimmed?: boolean;
  tickerTitle?: string;
  activeEvent?: TataIplEventBanner | null;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  compact?: boolean;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface HexWingPalette {
  baseHex: string;
  wingGradient: string;
  outerWingGradient: string;
  glowRgba: string;
  primaryText: string;
  secondaryText: string;
  mutedText: string;
  dividerLine: string;
  ballCircleBg: string;
  ballCircleBorder: string;
  ballCircleText: string;
  textShadow: string;
  isLightSurface: boolean;
}

const DEFAULT_LEFT_BLUE = '#1652D1';
const DEFAULT_RIGHT_YELLOW = '#F7C200';

function parseHexRgb(hex?: string): RgbColor | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function mixRgb(a: RgbColor, b: RgbColor, weightB: number): RgbColor {
  const w = Math.max(0, Math.min(1, weightB));
  return {
    r: Math.round(a.r * (1 - w) + b.r * w),
    g: Math.round(a.g * (1 - w) + b.g * w),
    b: Math.round(a.b * (1 - w) + b.b * w),
  };
}

function rgbToHex(c: RgbColor): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

function getRelativeLuminance(c: RgbColor): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b);
}

function getContrastRatio(a: RgbColor, b: RgbColor): number {
  const l1 = getRelativeLuminance(a);
  const l2 = getRelativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function resolveHexWingPalette(
  teamColor: string | undefined,
  fallbackHex: string,
  explicitTextColor?: string
): HexWingPalette {
  const baseRgb = parseHexRgb(teamColor) ?? parseHexRgb(fallbackHex) ?? { r: 22, g: 82, b: 209 };
  const white: RgbColor = { r: 255, g: 255, b: 255 };
  const black: RgbColor = { r: 8, g: 12, b: 24 };
  const darkInk: RgbColor = { r: 10, g: 15, b: 28 };

  const lum = getRelativeLuminance(baseRgb);
  const topHighlight = mixRgb(baseRgb, white, lum > 0.45 ? 0.34 : 0.22);
  const midColor = baseRgb;
  const deepShade = mixRgb(baseRgb, black, lum > 0.45 ? 0.16 : 0.36);
  const outerDeep = mixRgb(baseRgb, black, lum > 0.45 ? 0.22 : 0.44);

  const wingGradient = `linear-gradient(180deg, ${rgbToHex(topHighlight)} 0%, ${rgbToHex(midColor)} 48%, ${rgbToHex(deepShade)} 100%)`;
  const outerWingGradient = `linear-gradient(135deg, ${rgbToHex(topHighlight)} 0%, ${rgbToHex(midColor)} 45%, ${rgbToHex(outerDeep)} 100%)`;
  const glowRgba = `rgba(${baseRgb.r}, ${baseRgb.g}, ${baseRgb.b}, 0.55)`;

  const effectiveBg = mixRgb(midColor, deepShade, 0.3);
  const whiteContrast = getContrastRatio(effectiveBg, white);
  const darkContrast = getContrastRatio(effectiveBg, darkInk);
  const autoUseDarkInk = darkContrast > whiteContrast && lum > 0.34;

  const explicitRgb = parseHexRgb(explicitTextColor);
  const explicitReadable =
    explicitRgb !== null && getContrastRatio(effectiveBg, explicitRgb) >= 3.5;

  const primaryText = explicitReadable
    ? rgbToHex(explicitRgb)
    : autoUseDarkInk
      ? '#0A0F1C'
      : '#FFFFFF';

  const resolvedPrimaryRgb = parseHexRgb(primaryText) ?? (autoUseDarkInk ? darkInk : white);
  const isLightInk = getRelativeLuminance(resolvedPrimaryRgb) > 0.45;

  return {
    baseHex: rgbToHex(baseRgb),
    wingGradient,
    outerWingGradient,
    glowRgba,
    primaryText,
    secondaryText: isLightInk ? 'rgba(255, 255, 255, 0.90)' : 'rgba(10, 15, 28, 0.84)',
    mutedText: isLightInk ? 'rgba(255, 255, 255, 0.78)' : 'rgba(10, 15, 28, 0.72)',
    dividerLine: isLightInk ? 'rgba(255, 255, 255, 0.34)' : 'rgba(10, 15, 28, 0.22)',
    ballCircleBg: isLightInk ? 'rgba(255, 255, 255, 0.16)' : 'rgba(10, 15, 28, 0.12)',
    ballCircleBorder: isLightInk ? 'rgba(255, 255, 255, 0.92)' : 'rgba(10, 15, 28, 0.78)',
    ballCircleText: isLightInk ? '#FFFFFF' : '#0A0F1C',
    textShadow: isLightInk ? '0 1px 2px rgba(0, 0, 0, 0.45)' : '0 1px 0 rgba(255, 255, 255, 0.35)',
    isLightSurface: !isLightInk,
  };
}

function resolveHexEventPreset(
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
  accent: string;
  text: string;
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
      bg: 'linear-gradient(90deg, #450A0A 0%, #B91C1C 30%, #DC2626 50%, #B91C1C 70%, #450A0A 100%)',
      accent: '#FEF08A',
      text: '#FFFFFF',
      badgeBg: '#FACC15',
      badgeText: '#0A0F1C',
    };
  }
  if (normalized === 'SIX' || normalized === '6') {
    return {
      badge: `${batTeamCode} · 6 RUNS`,
      label: 'SIX',
      caption: cleanCaption || `${strikerName} · MAXIMUM SIX`,
      bg: 'linear-gradient(90deg, #0D2D7A 0%, #1D4ED8 30%, #F59E0B 50%, #1D4ED8 70%, #0D2D7A 100%)',
      accent: '#FEF08A',
      text: '#FFFFFF',
      badgeBg: '#0A0F1C',
      badgeText: '#FACC15',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      badge: `${batTeamCode} · 4 RUNS`,
      label: 'FOUR',
      caption: cleanCaption || `${strikerName} · BOUNDARY FOUR`,
      bg: 'linear-gradient(90deg, #0A2463 0%, #1652D1 30%, #2563EB 50%, #1652D1 70%, #0A2463 100%)',
      accent: '#FACC15',
      text: '#FFFFFF',
      badgeBg: '#FACC15',
      badgeText: '#0A0F1C',
    };
  }
  if (normalized === 'NOBALL' || normalized === 'NB') {
    return {
      badge: 'FREE HIT NEXT',
      label: 'NO BALL',
      caption: cleanCaption || `${bowlerName} OVERSTEPPED`,
      bg: 'linear-gradient(90deg, #78350F 0%, #D97706 50%, #78350F 100%)',
      accent: '#FEF08A',
      text: '#FFFFFF',
      badgeBg: '#FFFFFF',
      badgeText: '#0A0F1C',
    };
  }
  if (normalized === 'FREEHIT') {
    return {
      badge: batTeamCode,
      label: 'FREE HIT',
      caption: cleanCaption || `${strikerName} ON STRIKE`,
      bg: 'linear-gradient(90deg, #9A3412 0%, #EA580C 50%, #9A3412 100%)',
      accent: '#FEF08A',
      text: '#FFFFFF',
      badgeBg: '#0A0F1C',
      badgeText: '#FACC15',
    };
  }
  if (normalized === 'WIDE' || normalized === 'WD' || normalized === 'WIDEBALL') {
    return {
      badge: 'EXTRA RUN',
      label: 'WIDE BALL',
      caption: cleanCaption || `${bowlerName} · RE-BOWL`,
      bg: 'linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #1E3A8A 100%)',
      accent: '#BFDBFE',
      text: '#FFFFFF',
      badgeBg: '#FACC15',
      badgeText: '#0A0F1C',
    };
  }
  return {
    badge: batTeamCode,
    label: String(type || 'LIVE').replace(/!+/g, '').toUpperCase(),
    caption: cleanCaption || `${batTeamCode} LIVE`,
    bg: 'linear-gradient(90deg, #0D2D7A 0%, #1652D1 50%, #0D2D7A 100%)',
    accent: '#FACC15',
    text: '#FFFFFF',
    badgeBg: '#FACC15',
    badgeText: '#0A0F1C',
  };
}

export function RoyalHexScoreboardBar({
  batTeamName,
  batTeamCode,
  batTeamColor,
  batTeamTextColor,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamColor,
  bowlTeamTextColor,
  runs,
  wickets,
  oversText,
  maxOvers = 20,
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
  overCompletedDimmed = false,
  tickerTitle = 'STAR EVENT LIVE',
  activeEvent = null,
  winnerInfo = null,
  patiBanner = null,
  bottomNeed = null,
  compact = false,
}: RoyalHexScoreboardBarProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  const BASE_WIDTH = 1260;
  const BASE_HEIGHT = 104;

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(compact ? Math.min(1, w / BASE_WIDTH) : Math.min(1.38, w / BASE_WIDTH));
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

  // Score pop micro-animation
  const scoreKey = `${runs}-${wickets}`;
  const prevScoreRef = useRef(scoreKey);
  const [scorePop, setScorePop] = useState(false);

  useEffect(() => {
    if (prevScoreRef.current !== scoreKey) {
      prevScoreRef.current = scoreKey;
      setScorePop(true);
      const t = window.setTimeout(() => setScorePop(false), 320);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [scoreKey]);

  // Dynamic left (batting) & right (bowling) palettes — default Blue & Yellow
  const leftPalette = useMemo(
    () => resolveHexWingPalette(batTeamColor, DEFAULT_LEFT_BLUE, batTeamTextColor),
    [batTeamColor, batTeamTextColor]
  );
  const rightPalette = useMemo(
    () => resolveHexWingPalette(bowlTeamColor, DEFAULT_RIGHT_YELLOW, bowlTeamTextColor),
    [bowlTeamColor, bowlTeamTextColor]
  );

  // Floating top ribbon text
  const topRibbonText = useMemo(() => {
    if (target !== null && target > 0) {
      return `TARGET : ${String(target).padStart(2, '0')}`;
    }
    if (bottomNeed && needRuns !== null && needBalls !== null) {
      return `NEED ${needRuns} OFF ${needBalls}`;
    }
    if (inningsNumber === 2) {
      return `TARGET : ${String(target ?? 0).padStart(2, '0')}`;
    }
    if (projectedScore > 0) {
      return `PROJECTED : ${projectedScore}`;
    }
    return (tickerTitle || 'LIVE SCORE').replace(/!+/g, '').toUpperCase().slice(0, 26);
  }, [target, bottomNeed, needRuns, needBalls, inningsNumber, projectedScore, tickerTitle]);

  // Center bottom metric line
  const showRequiredRate = target !== null && target > 0;
  const centerBottomLeftLabel = showRequiredRate
    ? 'REQUIRED RR'
    : bottomNeed
      ? bottomNeed.rightLabel === 'BALLS'
        ? 'NEED'
        : 'LEFT'
      : 'PROJ SCORE';
  const centerBottomLeftValue = showRequiredRate
    ? rrr || '0.00'
    : bottomNeed
      ? `${bottomNeed.runsValue} (${bottomNeed.ballsValue})`
      : String(Math.max(runs, Math.round(projectedScore || 0)));

  // Only render actual bowled balls — NEVER render empty placeholder circles!
  const visibleBalls = useMemo(() => {
    if (!Array.isArray(balls) || balls.length === 0) return [];
    return balls.length > 8 ? balls.slice(-8) : balls;
  }, [balls]);

  // Full-bar Event / Pati Banner
  const strikerName = (strikerIndex === 2 ? batter2Name : batter1Name) || 'BATTER';
  const eventPreset = activeEvent
    ? resolveHexEventPreset(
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

  const barContent = (
    <div
      className="w-full select-none relative"
      style={{
        height: BASE_HEIGHT,
        fontFamily: "'Outfit', 'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      {/* Floating Top Hexagonal Target / Info Ribbon */}
      {!eventPreset && !activeBanner && (
        <div
          className="absolute left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
          style={{
            top: 2,
            height: 26,
            minWidth: 168,
            padding: '0 22px',
            filter:
              'drop-shadow(0 0 6px rgba(250, 204, 21, 0.55)) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35))',
          }}
        >
          {/* Metallic Gold Bevel Rim */}
          <div
            className="absolute inset-0"
            style={{
              background: 'linear-gradient(90deg, #D97706 0%, #FDE047 50%, #D97706 100%)',
              clipPath:
                'polygon(13px 0%, calc(100% - 13px) 0%, 100% 50%, calc(100% - 13px) 100%, 13px 100%, 0% 50%)',
            }}
          />
          {/* Inner Brushed Silver Ribbon */}
          <div
            className="absolute inset-[1.5px]"
            style={{
              background:
                'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 48%, #D8DEE9 54%, #E8EDF4 100%)',
              clipPath:
                'polygon(12px 0%, calc(100% - 12px) 0%, 100% 50%, calc(100% - 12px) 100%, 12px 100%, 0% 50%)',
            }}
          />
          <span
            className="relative z-10 font-black uppercase tracking-[0.06em] tabular-nums whitespace-nowrap"
            style={{
              fontSize: 13,
              color: '#0A0F1C',
            }}
          >
            {topRibbonText}
          </span>
        </div>
      )}

      {/* Main 5-Wing Interlocking Hexagonal Bar Container */}
      <div
        className="absolute inset-x-0 flex items-stretch"
        style={{
          top: 30,
          height: 70,
        }}
      >
        {eventPreset ? (
          /* ================= FULL-BAR EVENT BANNER ================= */
          <motion.div
            key={`rhx-evt-${activeEvent?.id ?? eventPreset.label}`}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18 }}
            className="relative w-full h-full flex items-center justify-center"
            style={{
              filter:
                'drop-shadow(0 0 10px rgba(250, 204, 21, 0.5)) drop-shadow(0 4px 10px rgba(0, 0, 0, 0.45))',
            }}
          >
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(90deg, #FDE047 0%, #FFFFFF 50%, #FDE047 100%)',
                clipPath:
                  'polygon(24px 0%, calc(100% - 24px) 0%, 100% 50%, calc(100% - 24px) 100%, 24px 100%, 0% 50%)',
              }}
            />
            <div
              className="absolute inset-[2px] flex items-center justify-between px-10 overflow-hidden"
              style={{
                background: eventPreset.bg,
                clipPath:
                  'polygon(23px 0%, calc(100% - 23px) 0%, 100% 50%, calc(100% - 23px) 100%, 23px 100%, 0% 50%)',
              }}
            >
              <span className="font-black uppercase tracking-wider text-white/95 text-sm truncate max-w-[160px]">
                {batTeamName}
              </span>
              <div className="flex-1 h-full overflow-hidden">
                <ScoreboardEventLineStrip
                  eventId={activeEvent?.id}
                  label={eventPreset.label}
                  badge={eventPreset.badge}
                  caption={eventPreset.caption}
                  textColor={eventPreset.text}
                  accentColor={eventPreset.accent}
                  badgeBg={eventPreset.badgeBg}
                  badgeText={eventPreset.badgeText}
                  fontSize={36}
                  compact={compact}
                />
              </div>
              <span className="font-black uppercase tracking-wider text-white/95 text-sm truncate max-w-[160px] text-right">
                {bowlTeamName}
              </span>
            </div>
          </motion.div>
        ) : activeBanner ? (
          /* ================= FULL-BAR PATI / WINNER / VERSUS BANNER ================= */
          <div
            className="relative w-full h-full flex items-center justify-center"
            style={{
              filter: `drop-shadow(0 0 10px ${leftPalette.glowRgba}) drop-shadow(0 4px 10px rgba(0, 0, 0, 0.42))`,
            }}
          >
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(90deg, #FDE047 0%, #FFFFFF 50%, #FDE047 100%)',
                clipPath:
                  'polygon(24px 0%, calc(100% - 24px) 0%, 100% 50%, calc(100% - 24px) 100%, 24px 100%, 0% 50%)',
              }}
            />
            <div
              className="absolute inset-[2px] grid items-center overflow-hidden"
              style={{
                gridTemplateColumns: '190px 1fr 190px',
                background: 'linear-gradient(90deg, #0A1633 0%, #102454 50%, #0A1633 100%)',
                clipPath:
                  'polygon(23px 0%, calc(100% - 23px) 0%, 100% 50%, calc(100% - 23px) 100%, 23px 100%, 0% 50%)',
              }}
            >
              <div
                className="h-full flex items-center justify-center px-6 text-center"
                style={{ background: leftPalette.outerWingGradient }}
              >
                <span
                  className="font-black uppercase leading-tight line-clamp-2"
                  style={{
                    fontSize: 15,
                    color: leftPalette.primaryText,
                    textShadow: leftPalette.textShadow,
                  }}
                >
                  {activeBanner.leftTeamName || batTeamName}
                </span>
              </div>
              <div className="flex flex-col items-center justify-center px-5 text-center overflow-hidden">
                <div className="flex items-center gap-2.5 max-w-full">
                  <span
                    className="px-2.5 py-0.5 rounded font-black uppercase tracking-wider shrink-0"
                    style={{ fontSize: 11, background: '#FACC15', color: '#0A0F1C' }}
                  >
                    {activeBanner.badge}
                  </span>
                  <span
                    className="font-black uppercase tracking-wide truncate"
                    style={{
                      fontSize: 21,
                      color: activeBanner.kind === 'WINNER' ? '#FDE047' : '#FFFFFF',
                      textShadow: '0 1px 4px rgba(0,0,0,0.45)',
                    }}
                  >
                    {activeBanner.headline}
                  </span>
                </div>
                {activeBanner.subline && (
                  <p
                    className="font-bold uppercase tracking-wider truncate max-w-full mt-0.5"
                    style={{
                      fontSize: 12.5,
                      color: activeBanner.kind === 'WINNER' ? '#FEF08A' : '#E2E8F0',
                    }}
                  >
                    {activeBanner.subline}
                  </p>
                )}
              </div>
              <div
                className="h-full flex items-center justify-center px-6 text-center"
                style={{ background: rightPalette.outerWingGradient }}
              >
                <span
                  className="font-black uppercase leading-tight line-clamp-2"
                  style={{
                    fontSize: 15,
                    color: rightPalette.primaryText,
                    textShadow: rightPalette.textShadow,
                  }}
                >
                  {activeBanner.rightTeamName || bowlTeamName}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* ================= MAIN 5-WING HEXAGONAL BROADCAST BAR ================= */
          <div className="relative w-full h-full flex items-stretch">
            {/* ==================== LEFT ASSEMBLY (TEAM WING + BATTERS WING) ==================== */}
            <div
              className="relative flex items-stretch shrink-0"
              style={{
                width: 468,
                zIndex: 10,
                filter: `drop-shadow(0 0 10px ${leftPalette.glowRgba}) drop-shadow(0 4px 8px rgba(0, 0, 0, 0.34))`,
              }}
            >
              {/* Gold/Chrome Outer Rim for Entire Left Assembly */}
              <div
                className="absolute inset-0 transition-[background] duration-300"
                style={{
                  background:
                    'linear-gradient(180deg, #FEF08A 0%, #F59E0B 48%, #FFFBEB 100%)',
                  clipPath:
                    'polygon(24px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 24px 100%, 0% 50%)',
                }}
              />
              {/* Inner Filled Left Assembly */}
              <div
                className="absolute inset-[2px] flex items-stretch overflow-hidden"
                style={{
                  background: leftPalette.wingGradient,
                  clipPath:
                    'polygon(23px 0%, calc(100% - 21px) 0%, 100% 50%, calc(100% - 21px) 100%, 23px 100%, 0% 50%)',
                }}
              >
                {/* Top Gloss Sheen */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 pointer-events-none"
                  style={{
                    height: '46%',
                    background:
                      'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.03) 100%)',
                  }}
                />

                {/* 1. Far-Left Outer Chevron Wing: Batting Team Name */}
                <div
                  className="relative h-full flex items-center justify-center shrink-0"
                  style={{ width: 186 }}
                >
                  {/* Gold Chevron Divider Border */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'linear-gradient(180deg, #FEF08A 0%, #FFFFFF 50%, #F59E0B 100%)',
                      clipPath:
                        'polygon(0% 0%, calc(100% - 19px) 0%, 100% 50%, calc(100% - 19px) 100%, 0% 100%)',
                    }}
                  />
                  {/* Outer Wing Inner Glossy Fill */}
                  <div
                    className="absolute inset-y-0 left-0 right-[2.5px] flex items-center justify-center pl-7 pr-6"
                    style={{
                      background: leftPalette.outerWingGradient,
                      clipPath:
                        'polygon(0% 0%, calc(100% - 19px) 0%, 100% 50%, calc(100% - 19px) 100%, 0% 100%)',
                    }}
                  >
                    {/* Diagonal Metallic Specular Highlight */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'linear-gradient(118deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.14) 100%)',
                      }}
                    />
                    <span
                      className="relative z-10 font-black uppercase text-center leading-[1.15] line-clamp-2 break-words tracking-[0.02em]"
                      style={{
                        fontSize: batTeamName.length > 13 ? 13.5 : 15.5,
                        color: leftPalette.primaryText,
                        textShadow: leftPalette.textShadow,
                      }}
                    >
                      {batTeamName}
                    </span>
                  </div>
                </div>

                {/* 2. Left Batters Wing */}
                <div className="relative flex-1 flex flex-col justify-center pl-3.5 pr-7 min-w-0 z-10">
                  {/* Subtle Center Hairline Divider Between Batters */}
                  <div
                    aria-hidden="true"
                    className="absolute left-2 right-6 top-1/2 -translate-y-1/2 h-[1px] pointer-events-none"
                    style={{
                      background: `linear-gradient(90deg, transparent 0%, ${leftPalette.dividerLine} 14%, ${leftPalette.dividerLine} 86%, transparent 100%)`,
                    }}
                  />

                  {/* Batter 1 */}
                  <div className="flex items-center justify-between gap-2 h-[31px] min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="inline-flex items-center justify-center shrink-0"
                        style={{
                          width: 13,
                          fontSize: 12,
                          color: leftPalette.primaryText,
                          opacity: strikerIndex === 1 ? 1 : 0,
                          textShadow: leftPalette.textShadow,
                        }}
                        aria-hidden="true"
                      >
                        ▶
                      </span>
                      <span
                        className="font-extrabold uppercase truncate tracking-[0.02em]"
                        style={{
                          fontSize: 15.5,
                          color:
                            strikerIndex === 1 ? leftPalette.primaryText : leftPalette.secondaryText,
                          textShadow: leftPalette.textShadow,
                        }}
                      >
                        {batter1Name}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-3 shrink-0 tabular-nums">
                      <RollingScoreText
                        value={batter1Runs === '' ? 0 : batter1Runs}
                        className="font-black leading-none"
                        style={{
                          fontSize: 18,
                          color: leftPalette.primaryText,
                          textShadow: leftPalette.textShadow,
                        }}
                      />
                      <span
                        className="font-bold leading-none min-w-[20px] text-right"
                        style={{
                          fontSize: 13,
                          color: leftPalette.secondaryText,
                          textShadow: leftPalette.textShadow,
                        }}
                      >
                        {batter1Balls === '' ? 0 : batter1Balls}
                      </span>
                    </div>
                  </div>

                  {/* Batter 2 */}
                  <div className="flex items-center justify-between gap-2 h-[31px] min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="inline-flex items-center justify-center shrink-0"
                        style={{
                          width: 13,
                          fontSize: 12,
                          color: leftPalette.primaryText,
                          opacity: strikerIndex === 2 ? 1 : 0,
                          textShadow: leftPalette.textShadow,
                        }}
                        aria-hidden="true"
                      >
                        ▶
                      </span>
                      <span
                        className="font-extrabold uppercase truncate tracking-[0.02em]"
                        style={{
                          fontSize: 15.5,
                          color:
                            strikerIndex === 2 ? leftPalette.primaryText : leftPalette.secondaryText,
                          textShadow: leftPalette.textShadow,
                        }}
                      >
                        {batter2Name}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-3 shrink-0 tabular-nums">
                      <RollingScoreText
                        value={batter2Runs === '' ? 0 : batter2Runs}
                        className="font-black leading-none"
                        style={{
                          fontSize: 18,
                          color: leftPalette.primaryText,
                          textShadow: leftPalette.textShadow,
                        }}
                      />
                      <span
                        className="font-bold leading-none min-w-[20px] text-right"
                        style={{
                          fontSize: 13,
                          color: leftPalette.secondaryText,
                          textShadow: leftPalette.textShadow,
                        }}
                      >
                        {batter2Balls === '' ? 0 : batter2Balls}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ==================== 3. CENTER METALLIC SILVER HEXAGONAL CORE ==================== */}
            <div
              className="relative flex-1 flex items-center justify-center -mx-[16px]"
              style={{
                zIndex: 20,
                filter:
                  'drop-shadow(0 0 8px rgba(255, 255, 255, 0.35)) drop-shadow(0 4px 10px rgba(0, 0, 0, 0.32))',
              }}
            >
              {/* Metallic Bevel Outer Border */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(180deg, #FFFFFF 0%, #94A3B8 50%, #FDE047 100%)',
                  clipPath:
                    'polygon(22px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 22px 100%, 0% 50%)',
                }}
              />
              {/* Brushed Silver-White Inner Plate */}
              <div
                className="absolute inset-[2px] flex flex-col items-center justify-center px-6 overflow-hidden"
                style={{
                  background:
                    'linear-gradient(180deg, #F8FAFC 0%, #E7ECF2 48%, #CFD7E3 52%, #E2E8F0 100%)',
                  clipPath:
                    'polygon(21px 0%, calc(100% - 21px) 0%, 100% 50%, calc(100% - 21px) 100%, 21px 100%, 0% 50%)',
                }}
              >
                {/* Top Row: Team Code + Black Score Capsule + Overs (MaxOvers) */}
                <div className="flex items-center justify-center gap-2.5 w-full mt-0.5">
                  <span
                    className="font-black uppercase tracking-[0.04em] shrink-0"
                    style={{ fontSize: 19, color: '#0A0F1C' }}
                  >
                    {(batTeamCode || 'BAT').slice(0, 4)}
                  </span>

                  {/* Jet-Black Rounded Score Capsule */}
                  <div
                    className="flex items-center justify-center px-4 rounded-lg shrink-0 transition-transform duration-200"
                    style={{
                      height: 32,
                      minWidth: 102,
                      background: 'linear-gradient(180deg, #171B26 0%, #05070B 100%)',
                      border: '1px solid rgba(255, 255, 255, 0.25)',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22), 0 2px 4px rgba(0,0,0,0.35)',
                      transform: scorePop ? 'scale(1.06)' : 'scale(1)',
                    }}
                  >
                    <RollingScoreText
                      value={`${runs} - ${wickets}`}
                      className="font-black tabular-nums leading-none text-white"
                      style={{ fontSize: 22, letterSpacing: '0.02em' }}
                    />
                  </div>

                  {/* Overs + Max Overs */}
                  <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                    <RollingScoreText
                      value={oversText}
                      className="font-black leading-none"
                      style={{ fontSize: 17.5, color: '#0A0F1C' }}
                    />
                    <span
                      className="font-extrabold leading-none"
                      style={{ fontSize: 15, color: '#1E293B' }}
                    >
                      ({maxOvers})
                    </span>
                  </div>
                </div>

                {/* Bottom Row: Required RR / Projected & CRR */}
                <div
                  className="flex items-center justify-center gap-4 mt-1.5 w-full font-extrabold uppercase tracking-[0.04em] tabular-nums whitespace-nowrap"
                  style={{ fontSize: 11.5, color: '#0F172A' }}
                >
                  <span>
                    {centerBottomLeftLabel} : {centerBottomLeftValue}
                  </span>
                  <span>CRR : {crr || '0.00'}</span>
                </div>
              </div>
            </div>

            {/* ==================== RIGHT ASSEMBLY (BOWLER WING + TEAM WING) ==================== */}
            <div
              className="relative flex items-stretch shrink-0"
              style={{
                width: 468,
                zIndex: 10,
                filter: `drop-shadow(0 0 10px ${rightPalette.glowRgba}) drop-shadow(0 4px 8px rgba(0, 0, 0, 0.34))`,
              }}
            >
              {/* Gold/Chrome Outer Rim for Entire Right Assembly */}
              <div
                className="absolute inset-0 transition-[background] duration-300"
                style={{
                  background:
                    'linear-gradient(180deg, #FEF08A 0%, #F59E0B 48%, #FFFBEB 100%)',
                  clipPath:
                    'polygon(22px 0%, calc(100% - 24px) 0%, 100% 50%, calc(100% - 24px) 100%, 22px 100%, 0% 50%)',
                }}
              />
              {/* Inner Filled Right Assembly */}
              <div
                className="absolute inset-[2px] flex items-stretch overflow-hidden"
                style={{
                  background: rightPalette.wingGradient,
                  clipPath:
                    'polygon(21px 0%, calc(100% - 23px) 0%, 100% 50%, calc(100% - 23px) 100%, 21px 100%, 0% 50%)',
                }}
              >
                {/* Top Gloss Sheen */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 pointer-events-none"
                  style={{
                    height: '46%',
                    background:
                      'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.03) 100%)',
                  }}
                />

                {/* 4. Right Bowler & Dynamic Ball Circles Wing */}
                <div className="relative flex-1 flex flex-col justify-center pl-7 pr-3.5 min-w-0 z-10">
                  {/* Top Row: Bowler Name + Figures + Overs */}
                  <div className="flex items-center justify-between gap-2 h-[28px] min-w-0">
                    <span
                      className="font-black uppercase truncate tracking-[0.02em]"
                      style={{
                        fontSize: 15.5,
                        color: rightPalette.primaryText,
                        textShadow: rightPalette.textShadow,
                      }}
                    >
                      {bowlerName || 'BOWLER'}
                    </span>
                    <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                      <span
                        className="font-black leading-none"
                        style={{
                          fontSize: 17,
                          color: rightPalette.primaryText,
                          textShadow: rightPalette.textShadow,
                        }}
                      >
                        {bowlerFigs}
                      </span>
                      <span
                        className="font-bold leading-none"
                        style={{
                          fontSize: 13,
                          color: rightPalette.secondaryText,
                          textShadow: rightPalette.textShadow,
                        }}
                      >
                        {bowlerOvers}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: Dynamic Ball Circles (ONLY bowled balls — ZERO empty placeholders; dims on completed over until new bowler selected) */}
                  <div
                    className="flex items-center gap-[6px] h-[30px] overflow-hidden transition-opacity duration-300"
                    style={{
                      opacity: overCompletedDimmed ? 0.42 : 1,
                    }}
                  >
                    {visibleBalls.map((ball) => {
                      let bg = rightPalette.ballCircleBg;
                      let borderColor = rightPalette.ballCircleBorder;
                      let textColor = rightPalette.ballCircleText;

                      if (ball.isWicket) {
                        bg = '#DC2626';
                        borderColor = '#FFFFFF';
                        textColor = '#FFFFFF';
                      } else if (ball.isBoundary6) {
                        bg = '#7C3AED';
                        borderColor = '#FFFFFF';
                        textColor = '#FFFFFF';
                      } else if (ball.isBoundary4) {
                        bg = '#0F172A';
                        borderColor = '#FACC15';
                        textColor = '#FACC15';
                      } else if (ball.isExtra) {
                        bg = '#15803D';
                        borderColor = '#FFFFFF';
                        textColor = '#FFFFFF';
                      }

                      const isLongLabel = ball.label.length > 2;
                      return (
                        <motion.span
                          key={ball.id}
                          initial={{ scale: 0.55, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="inline-flex items-center justify-center rounded-full font-black tabular-nums shrink-0"
                          style={{
                            minWidth: 25,
                            height: 25,
                            padding: ball.label.length > 1 ? '0 5px' : '0',
                            background: bg,
                            border: `1.8px solid ${borderColor}`,
                            color: textColor,
                            fontSize: isLongLabel ? 9.5 : 12,
                            lineHeight: 1,
                            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.25)',
                          }}
                        >
                          {ball.label}
                        </motion.span>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Far-Right Outer Chevron Wing: Bowling Team Name */}
                <div
                  className="relative h-full flex items-center justify-center shrink-0"
                  style={{ width: 186 }}
                >
                  {/* Gold Chevron Divider Border */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'linear-gradient(180deg, #FEF08A 0%, #FFFFFF 50%, #F59E0B 100%)',
                      clipPath:
                        'polygon(19px 0%, 100% 0%, 100% 100%, 19px 100%, 0% 50%)',
                    }}
                  />
                  {/* Outer Wing Inner Glossy Fill */}
                  <div
                    className="absolute inset-y-0 right-0 left-[2.5px] flex items-center justify-center pl-6 pr-7"
                    style={{
                      background: rightPalette.outerWingGradient,
                      clipPath:
                        'polygon(19px 0%, 100% 0%, 100% 100%, 19px 100%, 0% 50%)',
                    }}
                  >
                    {/* Diagonal Metallic Specular Highlight */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'linear-gradient(242deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.14) 100%)',
                      }}
                    />
                    <span
                      className="relative z-10 font-black uppercase text-center leading-[1.15] line-clamp-2 break-words tracking-[0.02em]"
                      style={{
                        fontSize: bowlTeamName.length > 13 ? 13.5 : 15.5,
                        color: rightPalette.primaryText,
                        textShadow: rightPalette.textShadow,
                      }}
                    >
                      {bowlTeamName}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      ref={outerRef}
      className="w-full overflow-hidden flex justify-center"
      style={{ height: Math.ceil(BASE_HEIGHT * scale) }}
    >
      <div
        style={{
          width: BASE_WIDTH,
          height: BASE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top center',
          flexShrink: 0,
        }}
      >
        {barContent}
      </div>
    </div>
  );
}
