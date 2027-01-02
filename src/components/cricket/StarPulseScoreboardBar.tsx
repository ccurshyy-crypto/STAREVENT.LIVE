import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import type {
  ScoreboardBottomNeedInfo,
  ScoreboardPatiBanner,
  TataIplEventBanner,
  TataIplWinnerInfo,
} from './TataIplScoreboardBar';
import {
  SP_FONT_CONDENSED,
  SP_FONT_DISPLAY,
  STAR_EVENT_LIVE_LOGO,
  type StarPulseColorVariant,
  shadeHex,
} from './StarPulseThemePalette';

export { STAR_EVENT_LIVE_LOGO };
export type { StarPulseColorVariant };

export interface StarPulseScoreboardBarProps {
  batTeamName: string;
  batTeamCode: string;
  batTeamLogo?: string;
  bowlTeamName: string;
  bowlTeamCode: string;
  bowlTeamLogo?: string;
  leftTeamColor?: string;
  rightTeamColor?: string;
  showTeamLogo?: boolean;
  runs: number;
  wickets: number;
  oversText: string;
  maxOvers?: number;
  projectedScore?: number;
  inningsNumber?: 1 | 2;
  isPowerplay?: boolean;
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
  batter1Dimmed?: boolean;
  batter2Dimmed?: boolean;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  balls?: ProScoreboardBallDot[];
  /** True after an over completes and before the next bowler is selected — dims bowler text & ball boxes */
  overCompletedDimmed?: boolean;
  tickerTitle?: string;
  tournamentName?: string;
  tossText?: string;
  tossWinnerName?: string;
  tossDecision?: string;
  brandTitle?: string;
  activeEvent?: TataIplEventBanner | null;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  colorVariant?: StarPulseColorVariant;
  compact?: boolean;
}

const BASE_WIDTH = 1920;
const BAR_HEIGHT = 114;

function isValidHex(value?: string): value is string {
  return typeof value === 'string' && /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/.test(value.trim());
}

function getHexLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function resolveIpl25Colors(leftTeamColor?: string, rightTeamColor?: string) {
  const hasLeft = isValidHex(leftTeamColor);
  const hasRight = isValidHex(rightTeamColor);

  // Exact IPL 25 defaults: Royal Blue (#1665DA) -> Pure Black (#000000) -> Golden Yellow (#E8B92C)
  // Automatically adapts when live Team A / Team B custom colors are set
  const leftMain = hasLeft ? (leftTeamColor as string) : '#1665DA';
  const rightMain = hasRight ? (rightTeamColor as string) : '#E8B92C';

  const leftLum = getHexLuminance(leftMain);
  const rightLum = getHexLuminance(rightMain);
  const isLeftLight = leftLum > 0.45;
  const isRightLight = rightLum > 0.45;

  const leftMidFade = hasLeft ? shadeHex(leftMain, -0.28) : '#1257B6';
  const leftDarkEdge = hasLeft ? shadeHex(leftMain, -0.82) : '#01101E';
  const rightMidFade1 = hasRight ? shadeHex(rightMain, -0.58) : '#5B450E';
  const rightMidFade2 = hasRight ? shadeHex(rightMain, -0.3) : '#A27D1D';
  const rightMidFade3 = hasRight ? shadeHex(rightMain, -0.14) : '#C8A631';

  const leftTopRim = hasLeft ? shadeHex(leftMain, -0.45) : '#0C3C80';
  const leftTopHighlight = hasLeft ? shadeHex(leftMain, 0.2) : '#4396FF';
  const leftBotRim = hasLeft ? shadeHex(leftMain, -0.62) : '#001D52';

  const rightTopRim = hasRight ? shadeHex(rightMain, -0.46) : '#85742B';
  const rightTopHighlight = hasRight ? shadeHex(rightMain, 0.16) : '#F6D365';
  const rightBotRim = hasRight ? shadeHex(rightMain, -0.86) : '#100B00';

  return {
    leftMain,
    rightMain,
    isLeftLight,
    isRightLight,
    scoreColor: !hasLeft ? '#CFC967' : isLeftLight ? '#0D1B4C' : '#E5D36A',
    leftPrimaryText: isLeftLight ? '#0A0A0A' : '#FFFFFF',
    leftSecondaryText: isLeftLight ? '#1F2937' : 'rgba(255, 255, 255, 0.9)',
    leftDivider: isLeftLight ? 'rgba(15, 23, 42, 0.5)' : 'rgba(255, 255, 255, 0.65)',
    rightPrimaryText: isRightLight ? '#0A0A0A' : '#FFFFFF',
    rightSecondaryText: isRightLight ? '#1E1807' : 'rgba(255, 255, 255, 0.92)',
    rightDivider: isRightLight ? 'rgba(42, 30, 4, 0.58)' : 'rgba(255, 255, 255, 0.65)',
    rightEmptyBallBorder: isRightLight ? '#8A670C' : 'rgba(255, 255, 255, 0.5)',
    rightFilledBallBg: isRightLight ? '#E7B82C' : 'rgba(255, 255, 255, 0.18)',
    rightFilledBallBorder: isRightLight ? '#2A1E04' : 'rgba(255, 255, 255, 0.78)',
    rightFilledBallText: isRightLight ? '#0A0A0A' : '#FFFFFF',
    sixBallBg: isRightLight ? '#1665DA' : '#FACC15',
    sixBallBorder: isRightLight ? '#0C3C80' : '#713F12',
    sixBallText: isRightLight ? '#FFFFFF' : '#0A0A0A',
    // Live mode gradient (Left Team Color -> Pure Black Center -> Right Team Color)
    barGradient: `linear-gradient(90deg, ${leftMain} 0%, ${leftMain} 51%, ${leftMidFade} 52.8%, ${leftDarkEdge} 54.6%, #000000 55.6%, #000000 62%, ${rightMidFade1} 64.2%, ${rightMidFade2} 65.5%, ${rightMidFade3} 66.8%, ${rightMain} 68%, ${rightMain} 100%)`,
    // Winner mode gradient (Left Team Color stays through batters, Pure Black spans wider right-center for headline, Right Team Color frames far right)
    winnerBarGradient: `linear-gradient(90deg, ${leftMain} 0%, ${leftMain} 50%, ${leftMidFade} 52%, #000000 56%, #000000 84%, ${rightMidFade1} 88%, ${rightMain} 91%, ${rightMain} 100%)`,
    topBevelGradient: `linear-gradient(90deg, ${leftTopRim} 0%, ${leftTopRim} 55%, #000000 58%, ${rightTopRim} 66%, ${rightTopRim} 100%)`,
    topInnerHighlight: `linear-gradient(90deg, ${leftTopHighlight} 0%, ${leftTopHighlight} 55%, transparent 58%, ${rightTopHighlight} 67%, ${rightTopHighlight} 100%)`,
    botBevelGradient: `linear-gradient(90deg, ${leftBotRim} 0%, ${leftBotRim} 55%, #000000 58%, ${rightBotRim} 66%, ${rightBotRim} 100%)`,
  };
}

interface Ipl25EventSpec {
  headline: string;
  wingColor: string;
  wingHighlight: string;
  watermarkColor: string;
}

function resolveIpl25Event(type: string, leftMain: string): Ipl25EventSpec {
  const normalized = String(type || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (normalized === 'FREEHIT') {
    return {
      headline: 'FREE HIT',
      wingColor: '#1665DA',
      wingHighlight: '#0B4BB5',
      watermarkColor: 'rgba(255, 255, 255, 0.24)',
    };
  }
  if (normalized === 'WICKET' || normalized === 'W' || normalized === 'OUT') {
    return {
      headline: 'WICKET',
      wingColor: '#D9141C',
      wingHighlight: '#960C12',
      watermarkColor: 'rgba(255, 255, 255, 0.28)',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      headline: 'FOUR',
      wingColor: '#0284C7',
      wingHighlight: '#0369A1',
      watermarkColor: 'rgba(255, 255, 255, 0.25)',
    };
  }
  if (normalized === 'SIX' || normalized === '6') {
    return {
      headline: 'SIX',
      wingColor: '#00C8DC',
      wingHighlight: '#008EA3',
      watermarkColor: 'rgba(0, 62, 74, 0.34)',
    };
  }
  if (normalized === 'NOBALL' || normalized === 'NB') {
    return {
      headline: 'NO BALL',
      wingColor: '#EA580C',
      wingHighlight: '#9A3412',
      watermarkColor: 'rgba(255, 255, 255, 0.24)',
    };
  }
  if (normalized === 'WIDE' || normalized === 'WD' || normalized === 'WIDEBALL') {
    return {
      headline: 'WIDE',
      wingColor: '#7C3AED',
      wingHighlight: '#4C1D95',
      watermarkColor: 'rgba(255, 255, 255, 0.24)',
    };
  }
  return {
    headline: String(type || 'LIVE').replace(/!+/g, '').toUpperCase().slice(0, 14),
    wingColor: leftMain,
    wingHighlight: shadeHex(leftMain, -0.35),
    watermarkColor: 'rgba(255, 255, 255, 0.22)',
  };
}

function TeamCornerIdentity({
  code,
  logoUrl,
  showTeamLogo,
}: {
  name: string;
  code: string;
  logoUrl?: string;
  showTeamLogo: boolean;
  textColor: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const effectiveSrc =
    showTeamLogo && logoUrl && logoUrl.trim() && !imgFailed
      ? logoUrl
      : STAR_EVENT_LIVE_LOGO;

  return (
    <img
      src={effectiveSrc}
      alt={code || 'Team Logo'}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!imgFailed) setImgFailed(true);
      }}
      style={{
        width: 88,
        height: 88,
        objectFit: 'contain',
        display: 'block',
        border: 'none',
        borderRadius: 0,
        background: 'transparent',
      }}
    />
  );
}

function toDisplayTitleCase(str: string): string {
  return (str || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function Ipl25DottedHalo({ tone }: { tone: 'yellow' | 'blue' }) {
  const rings = [47, 54, 61, 68, 75, 82];
  return (
    <svg
      width={176}
      height={176}
      viewBox="0 0 176 176"
      className="ipl25-anim-halo-spin"
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        marginLeft: -88,
        marginTop: -88,
        pointerEvents: 'none',
      }}
      aria-hidden="true"
    >
      {rings.map((r, idx) => (
        <circle
          key={r}
          cx={88}
          cy={88}
          r={r}
          fill="none"
          stroke={
            tone === 'yellow'
              ? idx < 2
                ? 'rgba(255, 255, 255, 0.92)'
                : idx < 4
                  ? 'rgba(255, 255, 255, 0.58)'
                  : 'rgba(130, 108, 0, 0.36)'
              : idx < 2
                ? 'rgba(220, 240, 255, 0.92)'
                : idx < 4
                  ? 'rgba(180, 215, 255, 0.58)'
                  : 'rgba(150, 190, 255, 0.34)'
          }
          strokeWidth={idx < 3 ? 2.2 : 1.7}
          strokeDasharray={idx % 2 === 0 ? '2.2 5.2' : '1.9 6.2'}
          strokeLinecap="round"
          opacity={Math.max(0.26, 0.94 - idx * 0.13)}
        />
      ))}
    </svg>
  );
}

function Ipl25FirstInnBatIcon() {
  return (
    <svg
      width={30}
      height={34}
      viewBox="0 0 28 32"
      style={{ display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      <g transform="rotate(26 14 16)">
        <rect
          x="11.2"
          y="1.5"
          width="5.2"
          height="9.4"
          rx="1.8"
          fill="#DC2626"
          stroke="#111827"
          strokeWidth="1.15"
        />
        <rect x="11.8" y="3.8" width="4" height="1.1" fill="#FCA5A5" opacity="0.65" />
        <rect x="11.8" y="6.6" width="4" height="1.1" fill="#FCA5A5" opacity="0.65" />
        <path
          d="M8.8 10.6h10c1 0 1.7 0.7 1.7 1.7v14.8c0 1.4-1.1 2.5-2.5 2.5H9.6c-1.4 0-2.5-1.1-2.5-2.5V12.3c0-1 0.7-1.7 1.7-1.7z"
          fill="#F5D39E"
          stroke="#111827"
          strokeWidth="1.25"
        />
        <line x1="13.8" y1="11.2" x2="13.8" y2="28.2" stroke="#B48349" strokeWidth="1.2" />
      </g>
    </svg>
  );
}

function Ipl25CricketBallIcon() {
  return (
    <svg
      width={28}
      height={28}
      viewBox="0 0 28 28"
      style={{ display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      <circle cx="14" cy="14" r="12" fill="#FFFFFF" stroke="#0B1970" strokeWidth="1.2" />
      <path
        d="M8.5 4.2 Q14 14 19.5 23.8"
        fill="none"
        stroke="#1C34C8"
        strokeWidth="1.2"
        strokeDasharray="2 1.8"
      />
      <path
        d="M11 3.4 Q16.2 13.5 21.4 22.4"
        fill="none"
        stroke="#1C34C8"
        strokeWidth="1"
        strokeDasharray="1.8 2"
      />
    </svg>
  );
}

function Ipl25FirstInnTeamLogo({
  logoUrl,
  code,
  showTeamLogo,
}: {
  logoUrl?: string;
  code: string;
  tone: 'yellow' | 'blue';
  showTeamLogo: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const effectiveSrc =
    showTeamLogo && logoUrl && logoUrl.trim() && !failed
      ? logoUrl
      : STAR_EVENT_LIVE_LOGO;

  return (
    <img
      src={effectiveSrc}
      alt={code || 'Team Logo'}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed) setFailed(true);
      }}
      style={{
        position: 'relative',
        width: 94,
        height: 94,
        objectFit: 'contain',
        display: 'block',
        border: 'none',
        borderRadius: 0,
        background: 'transparent',
        zIndex: 2,
      }}
    />
  );
}

/**
 * IPL 25 (`star-pulse-pro`) Main Live Scoreboard Bar.
 * - 1st Innings: exact video layout (Lemon Yellow -> Pure Black -> Royal Blue, dotted halos, blue score, cricket bat & ball icons, rotating subtitle & center stat box, Toss -> 6 white square ball boxes with dot •, blue 6, black W, cyan SIX / crimson WICKET watermark event wings)
 * - 2nd Innings & Winner Takeover: preserves the full IPL 25 chase & winner layout
 */
export const StarPulseScoreboardBar = memo(function StarPulseScoreboardBar({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  leftTeamColor,
  rightTeamColor,
  showTeamLogo = true,
  runs,
  wickets,
  oversText,
  maxOvers,
  projectedScore,
  inningsNumber = 1,
  crr,
  rrr,
  target,
  needRuns,
  needBalls,
  batter1Name,
  batter1Runs = 0,
  batter1Balls = 0,
  batter2Name,
  batter2Runs = 0,
  batter2Balls = 0,
  batter1Dimmed = false,
  batter2Dimmed = false,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  balls = [],
  overCompletedDimmed = false,
  tournamentName,
  tossText,
  tossWinnerName,
  tossDecision,
  activeEvent = null,
  winnerInfo = null,
  patiBanner = null,
  compact = false,
}: StarPulseScoreboardBarProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [subIdx, setSubIdx] = useState(0);
  const [centerStatIdx, setCenterStatIdx] = useState(0);

  // Smooth rotating subtitle (every 4s) for 1st innings
  useEffect(() => {
    if (inningsNumber !== 1) return;
    const id = window.setInterval(() => {
      setSubIdx((prev) => (prev + 1) % 4);
    }, 4000);
    return () => window.clearInterval(id);
  }, [inningsNumber]);

  // Smooth rotating center pure-black stat box (every 3.8s) for 1st innings: Inning 1st -> Projected -> CRR
  useEffect(() => {
    if (inningsNumber !== 1) return;
    const id = window.setInterval(() => {
      setCenterStatIdx((prev) => (prev + 1) % 3);
    }, 3800);
    return () => window.clearInterval(id);
  }, [inningsNumber]);

  useLayoutEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(Math.min(1.5, w / BASE_WIDTH));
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

  const colors = useMemo(
    () => resolveIpl25Colors(leftTeamColor, rightTeamColor),
    [leftTeamColor, rightTeamColor]
  );

  const cleanBatName = (batTeamName || batTeamCode || 'TEAM A').toUpperCase();
  const cleanBatCode = (batTeamCode || batTeamName || 'TMA').toUpperCase().slice(0, 6);
  const cleanBowlName = (bowlTeamName || bowlTeamCode || 'TEAM B').toUpperCase();
  const cleanBowlCode = (bowlTeamCode || bowlTeamName || 'TMB').toUpperCase().slice(0, 6);
  const displayMaxOvers = maxOvers ?? 20;

  const isTargetChase = inningsNumber === 2 && typeof target === 'number' && target > 0;
  const resolvedRrr = useMemo(() => {
    const clean = String(rrr ?? '').trim();
    if (clean && clean !== '-' && clean !== '0.00' && clean !== 'NaN') return clean;
    if (typeof needRuns === 'number' && typeof needBalls === 'number' && needBalls > 0) {
      return Math.max(0, (needRuns / needBalls) * 6).toFixed(2);
    }
    return clean && clean !== '-' && clean !== 'NaN' ? clean : '0.00';
  }, [rrr, needRuns, needBalls]);
  const subStatusLabel = isTargetChase
    ? `TARGET ${target} · RR ${resolvedRrr}`
    : '1ST INNINGS';

  // Center black band content
  const oversNum = Number(oversText);
  const hasBallBeenBowled =
    (Number.isFinite(oversNum) && oversNum > 0) || runs > 0 || wickets > 0 || balls.length > 0;
  const centerLabel = isTargetChase ? 'TARGET' : hasBallBeenBowled ? 'CRR' : 'TOSS';
  const centerValue = isTargetChase ? String(target) : crr || '0.00';

  const resultHeadline = useMemo(() => {
    if (patiBanner?.kind === 'WINNER' && patiBanner.headline) {
      return patiBanner.headline.toUpperCase();
    }
    if (winnerInfo?.headline) {
      return winnerInfo.headline.toUpperCase();
    }
    return '';
  }, [patiBanner, winnerInfo]);

  const formattedBowlerFigs = useMemo(() => {
    const raw = String(bowlerFigs || '0-0').trim();
    if (raw.includes(' - ')) return raw;
    return raw.replace(/\s*[-/]\s*/, ' - ');
  }, [bowlerFigs]);

  const formattedBowlerOvers = useMemo(() => {
    const raw = String(bowlerOvers || '0.0').trim();
    if (!hasBallBeenBowled && (raw === '0.0' || raw === '0')) return '0';
    return raw;
  }, [bowlerOvers, hasBallBeenBowled]);

  // Dynamic over ball boxes: 6 legal boxes by default; every wide/no-ball adds 1 extra slot so remaining legal empty boxes stay visible, and all boxes auto-shrink to fit seamlessly
  const visibleBallSlots = useMemo(() => {
    const isRebowledExtra = (b: ProScoreboardBallDot) => {
      const upper = String(b.label || '').trim().toUpperCase();
      if (upper.includes('WD') || upper.includes('NB')) return true;
      if (Boolean(b.isExtra) && !upper.includes('LB') && !/^\d*B$/i.test(upper)) return true;
      return false;
    };
    const extraCount = balls.reduce((acc, b) => acc + (isRebowledExtra(b) ? 1 : 0), 0);
    const legalCount = Math.max(0, balls.length - extraCount);
    const remainingLegal = overCompletedDimmed ? 0 : Math.max(0, 6 - legalCount);
    const totalSlots = Math.max(balls.length, balls.length + remainingLegal);
    const out: Array<ProScoreboardBallDot | null> = [...balls];
    while (out.length < totalSlots) {
      out.push(null);
    }
    return out;
  }, [balls, overCompletedDimmed]);

  // Responsive box metrics so 6, 7, 8, 9, 10+ deliveries always fit cleanly inside the bowler panel
  const firstInnSlotCount = Math.max(6, visibleBallSlots.length);
  const firstInnGap = firstInnSlotCount <= 7 ? 7 : firstInnSlotCount <= 9 ? 5 : 4;
  const firstInnBoxW = Math.max(
    24,
    Math.min(52, Math.floor((420 - firstInnGap * (firstInnSlotCount - 1)) / firstInnSlotCount))
  );
  const firstInnBoxH = firstInnSlotCount <= 8 ? 50 : firstInnSlotCount <= 10 ? 44 : 38;

  const secondInnSlotCount = Math.max(6, visibleBallSlots.length);
  const secondInnGap = secondInnSlotCount <= 7 ? 8 : secondInnSlotCount <= 9 ? 5 : 4;
  const secondInnBoxW = Math.max(
    24,
    Math.min(50, Math.floor((452 - secondInnGap * (secondInnSlotCount - 1)) / secondInnSlotCount))
  );
  const secondInnBoxH = secondInnSlotCount <= 9 ? 46 : 40;

  const eventSpec = useMemo(() => {
    if (!activeEvent?.type) return null;
    return resolveIpl25Event(activeEvent.type, colors.leftMain);
  }, [activeEvent, colors.leftMain]);

  const eventAnimKey = activeEvent ? `${activeEvent.id}-${activeEvent.type}` : 'none';
  const showWinnerLayout = Boolean(resultHeadline);

  const eventOverlayNode = eventSpec ? (
    <div
      key={eventAnimKey}
      className="ipl25-anim-event-overlay"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 30,
        background: '#000000',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Left Colored Wing with Scrolling Repeated Watermark */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: '36%',
          background: `linear-gradient(90deg, ${eventSpec.wingColor} 0%, ${eventSpec.wingColor} 78%, ${eventSpec.wingHighlight} 100%)`,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <div
          className="ipl25-anim-marquee-left"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 44,
            whiteSpace: 'nowrap',
            fontFamily: SP_FONT_DISPLAY,
            fontWeight: 700,
            fontSize: 96,
            lineHeight: 1,
            letterSpacing: '0.02em',
            color: eventSpec.watermarkColor,
            textTransform: 'uppercase',
          }}
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <span key={i}>{eventSpec.headline}</span>
          ))}
        </div>
      </div>

      {/* Right Colored Wing with Mirrored Scrolling Repeated Watermark */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 0,
          width: '36%',
          background: `linear-gradient(270deg, ${eventSpec.wingColor} 0%, ${eventSpec.wingColor} 78%, ${eventSpec.wingHighlight} 100%)`,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <div
          className="ipl25-anim-marquee-right"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 44,
            whiteSpace: 'nowrap',
            fontFamily: SP_FONT_DISPLAY,
            fontWeight: 700,
            fontSize: 96,
            lineHeight: 1,
            letterSpacing: '0.02em',
            color: eventSpec.watermarkColor,
            textTransform: 'uppercase',
          }}
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <span key={i}>{eventSpec.headline}</span>
          ))}
        </div>
      </div>

      {/* Feathered Pure Black Center Band */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: '26%',
          right: '26%',
          background:
            'linear-gradient(90deg, rgba(0,0,0,0) 0%, #000000 18%, #000000 82%, rgba(0,0,0,0) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Subtle Red Radial Burst behind WICKET headline (matches video 03:21!) */}
      {eventSpec.headline === 'WICKET' && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: 340,
            height: 114,
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(220,38,38,0.52) 0%, rgba(185,28,28,0.22) 48%, rgba(0,0,0,0) 76%)',
            pointerEvents: 'none',
            zIndex: 3,
          }}
        />
      )}

      {/* Glowing Pure White Center Letter-Stretched Headline */}
      <span
        className="ipl25-anim-center-glow"
        style={{
          position: 'relative',
          zIndex: 5,
          fontFamily: SP_FONT_DISPLAY,
          fontWeight: 700,
          fontSize: eventSpec.headline.length > 7 ? 56 : 64,
          lineHeight: 1,
          color: '#FFFFFF',
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
          textShadow:
            eventSpec.headline === 'WICKET'
              ? '0 0 22px rgba(255, 255, 255, 0.85), 0 0 38px rgba(220, 38, 38, 0.55)'
              : '0 0 22px rgba(255, 255, 255, 0.78), 0 0 42px rgba(255, 255, 255, 0.38)',
        }}
      >
        {eventSpec.headline}
      </span>
    </div>
  ) : null;

  // =========================================================================
  // 1ST INNINGS EXACT VIDEO LAYOUT (Yellow -> Pure Black -> Royal Blue)
  // =========================================================================
  if (inningsNumber === 1 && !showWinnerLayout) {
    const cleanTournamentTitle = (tournamentName || 'TOURNAMENT LIVE').toUpperCase();
    const numericProjected =
      typeof projectedScore === 'number' && Number.isFinite(projectedScore)
        ? projectedScore
        : hasBallBeenBowled
          ? Math.max(runs, Math.round((Number(crr) || 0) * displayMaxOvers))
          : 0;
    const isInitialZeroState = !hasBallBeenBowled && balls.length === 0;

    // Smart toss line ("Toss : Karim Xi" / "elected to bat")
    let displayTossWinner = tossWinnerName ? toDisplayTitleCase(tossWinnerName) : '';
    let displayTossDecision = tossDecision ? `elected to ${tossDecision.toLowerCase()}` : '';
    if (!displayTossWinner && tossText) {
      const m = tossText.match(/^(.+?)\s+WON\s*\((BAT|BOWL|FIELD)\)/i);
      if (m) {
        displayTossWinner = toDisplayTitleCase(m[1]);
        displayTossDecision = `elected to ${m[2].toLowerCase()}`;
      } else {
        displayTossWinner = toDisplayTitleCase(tossText);
      }
    }
    if (!displayTossWinner) {
      displayTossWinner = toDisplayTitleCase(cleanBatName);
    }
    if (!displayTossDecision) {
      displayTossDecision = 'elected to bat';
    }

    // Rotating bottom-left subtitle matching video 00:00–03:32
    const firstInnSubtitleSlides = isInitialZeroState
      ? [
          <span key="t-0" style={{ whiteSpace: 'nowrap' }}>{cleanTournamentTitle}</span>,
          <span key="bat-1" style={{ whiteSpace: 'nowrap' }}>{`Batting : ${cleanBatName}`}</span>,
          <span key="bowl-2" style={{ whiteSpace: 'nowrap' }}>{`Bowling : ${cleanBowlName}`}</span>,
          <span key="t-3" style={{ whiteSpace: 'nowrap' }}>{cleanTournamentTitle}</span>,
        ]
      : [
          <span
            key="proj-crr"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 28, whiteSpace: 'nowrap' }}
          >
            <span>{`Projected Score : ${numericProjected}`}</span>
            <span>{`CRR : ${crr || '0.00'}`}</span>
          </span>,
          <span key="bat" style={{ whiteSpace: 'nowrap' }}>{`Batting : ${cleanBatName}`}</span>,
          <span key="bowl" style={{ whiteSpace: 'nowrap' }}>{`Bowling : ${cleanBowlName}`}</span>,
          <span key="tourney" style={{ whiteSpace: 'nowrap' }}>{cleanTournamentTitle}</span>,
        ];

    // Rotating center pure-black stat box matching video (Inning 1st -> Projected -> CRR)
    const centerSlides = [
      { label: 'Inning', value: '1st', labelSize: 22, valSize: 38 },
      { label: 'Projected', value: String(numericProjected), labelSize: 21, valSize: 38 },
      { label: 'CRR', value: crr || '0.00', labelSize: 22, valSize: 38 },
    ];
    const activeCenterSlide = centerSlides[centerStatIdx % centerSlides.length];

    const firstInnBowlerFigs = String(bowlerFigs || '0-0')
      .trim()
      .replace(/\s*[-/]\s*/, '-');
    const firstInnBowlerOvers = String(bowlerOvers || '0.0').trim() || '0.0';

    const showTossInsteadOfBalls = isInitialZeroState && !overCompletedDimmed;

    const hasCustomLeft = isValidHex(leftTeamColor);
    const hasCustomRight = isValidHex(rightTeamColor);
    const firstLeftMain = hasCustomLeft ? (leftTeamColor as string) : '#FFE838';
    const firstRightMain = hasCustomRight ? (rightTeamColor as string) : '#0D1EFF';
    const firstLeftIsLight = getHexLuminance(firstLeftMain) > 0.45;
    const firstRightIsLight = getHexLuminance(firstRightMain) > 0.45;

    const firstLeftPrimary = firstLeftIsLight ? '#0A0A0A' : '#FFFFFF';
    const firstLeftSecondary = firstLeftIsLight ? '#141414' : 'rgba(255, 255, 255, 0.9)';
    const firstLeftScoreColor = !hasCustomLeft
      ? '#0D20E0'
      : firstLeftIsLight
        ? '#0D1B4C'
        : '#FFE838';
    const firstLeftDivider = firstLeftIsLight
      ? 'rgba(10, 10, 10, 0.85)'
      : 'rgba(255, 255, 255, 0.55)';

    const firstRightPrimary = firstRightIsLight ? '#0A0A0A' : '#FFFFFF';
    const firstRightSecondary = firstRightIsLight ? '#1F2937' : 'rgba(255, 255, 255, 0.95)';
    const firstRightDivider = firstRightIsLight
      ? 'rgba(10, 10, 10, 0.55)'
      : 'rgba(255, 255, 255, 0.9)';

    const firstInnBgGradient =
      hasCustomLeft || hasCustomRight
        ? `linear-gradient(90deg, ${shadeHex(firstLeftMain, -0.1)} 0%, ${firstLeftMain} 9%, ${firstLeftMain} 51%, ${shadeHex(firstLeftMain, -0.14)} 54%, ${shadeHex(firstLeftMain, -0.68)} 56.4%, #000000 57.6%, #000000 63.5%, ${shadeHex(firstRightMain, -0.62)} 66.2%, ${firstRightMain} 69%, ${firstRightMain} 86%, ${shadeHex(firstRightMain, -0.14)} 100%)`
        : 'linear-gradient(90deg, #F5DC2B 0%, #FFE838 9%, #FFF246 51%, #FFEC3D 54%, #5A540E 56.4%, #000000 57.6%, #000000 63.5%, #050966 66.2%, #0D1EFF 69%, #1430FF 86%, #1825E8 100%)';

    return (
      <div
        ref={wrapperRef}
        style={{
          width: '100%',
          height: Math.round(BAR_HEIGHT * scale),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div
          style={{
            width: BASE_WIDTH,
            height: BAR_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
            position: 'relative',
            flexShrink: 0,
          }}
        >
          <div
            className={compact ? '' : 'ipl25-anim-sweep-in'}
            style={{
              width: '100%',
              height: '100%',
              position: 'relative',
              background: firstInnBgGradient,
              overflow: 'hidden',
              boxShadow: '0 8px 28px rgba(0, 0, 0, 0.5)',
              fontFamily: SP_FONT_DISPLAY,
              fontSynthesis: 'none',
              WebkitFontSmoothing: 'antialiased',
              MozOsxFontSmoothing: 'grayscale',
              WebkitTextStroke: '0px transparent',
              textShadow: 'none',
            }}
          >
            {/* Subtle glossy top & bottom bevel edges */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 2,
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.22) 55%, rgba(0,0,0,0.4) 60%, rgba(255,255,255,0.28) 70%, rgba(255,255,255,0.35) 100%)',
                zIndex: 6,
                pointerEvents: 'none',
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                height: 3,
                background:
                  'linear-gradient(90deg, rgba(160,130,0,0.5) 0%, rgba(160,130,0,0.35) 54%, rgba(0,0,0,0.75) 59%, rgba(0,10,90,0.7) 70%, rgba(0,10,90,0.7) 100%)',
                zIndex: 6,
                pointerEvents: 'none',
              }}
            />

            {/* Main Horizontal Content Row */}
            <div
              style={{
                position: 'relative',
                zIndex: 4,
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {/* ZONE 0: Far-Left Circular Logo + White Dotted Radial Halo */}
              <div
                style={{
                  position: 'relative',
                  width: 176,
                  height: '100%',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                <Ipl25DottedHalo tone={firstLeftIsLight ? 'yellow' : 'blue'} />
                <Ipl25FirstInnTeamLogo
                  logoUrl={batTeamLogo}
                  code={cleanBatCode}
                  tone={firstLeftIsLight ? 'yellow' : 'blue'}
                  showTeamLogo={showTeamLogo}
                />
              </div>

              {/* ZONE 1: Team Name + Big Score + Stacked Overs + Rotating Subtitle */}
              <div
                style={{
                  width: 472,
                  height: '100%',
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  paddingLeft: 10,
                  paddingRight: 20,
                  gap: 4,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                    height: 60,
                  }}
                >
                  <span
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 700,
                      fontSize: 38,
                      lineHeight: 1,
                      color: firstLeftPrimary,
                      letterSpacing: '0.015em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      flex: 1,
                      textAlign: 'right',
                      paddingRight: 6,
                    }}
                  >
                    {cleanBatName}
                  </span>

                  <div
                    className="tabular-nums"
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 700,
                      fontSize: 58,
                      lineHeight: 0.94,
                      color: firstLeftScoreColor,
                      letterSpacing: '-0.01em',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'baseline',
                    }}
                  >
                    <RollingScoreText value={`${runs}-${wickets}`} />
                  </div>

                  <div
                    className="tabular-nums"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      lineHeight: 1.02,
                      minWidth: 58,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 700,
                        fontSize: 30,
                        color: firstLeftPrimary,
                      }}
                    >
                      {oversText || '0.0'}
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 19,
                        color: firstLeftSecondary,
                      }}
                    >
                      {`(${displayMaxOvers})`}
                    </span>
                  </div>
                </div>

                {/* Rotating Bottom-Left Subtitle */}
                <div
                  style={{
                    height: 33,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    key={`${isInitialZeroState ? 'pre' : 'live'}-${subIdx}`}
                    className="ipl25-anim-need-text tabular-nums"
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 700,
                      fontSize: 24,
                      lineHeight: 1.1,
                      color: firstLeftPrimary,
                      letterSpacing: '0.01em',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {firstInnSubtitleSlides[subIdx % firstInnSubtitleSlides.length]}
                  </div>
                </div>
              </div>

              {/* Vertical Divider #1 */}
              <div
                aria-hidden="true"
                style={{
                  width: 2,
                  height: 82,
                  background: firstLeftDivider,
                  flexShrink: 0,
                }}
              />

              {/* ZONE 2: Two Batters with Cricket Bat Striker Icon */}
              <div
                style={{
                  width: 446,
                  height: '100%',
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  paddingLeft: 14,
                  paddingRight: 122,
                  gap: 8,
                }}
              >
                {[
                  {
                    name: batter1Name,
                    r: batter1Runs,
                    b: batter1Balls,
                    active: strikerIndex === 1,
                    dimmed: batter1Dimmed,
                  },
                  {
                    name: batter2Name,
                    r: batter2Runs,
                    b: batter2Balls,
                    active: strikerIndex === 2,
                    dimmed: batter2Dimmed,
                  },
                ].map((bat, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      height: 38,
                      opacity: bat.dimmed ? 0.42 : 1,
                      transition: 'opacity 220ms ease',
                    }}
                  >
                    <div style={{ width: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {bat.active && !bat.dimmed ? <Ipl25FirstInnBatIcon /> : null}
                    </div>
                    <span
                      style={{
                        flex: 1,
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 30,
                        lineHeight: 1,
                        color: firstLeftPrimary,
                        letterSpacing: '0.015em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        paddingRight: 12,
                      }}
                    >
                      {bat.name || (idx === 0 ? 'BATTER 1' : 'BATTER 2')}
                    </span>
                    <div
                      className="tabular-nums"
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'flex-end',
                        gap: 9,
                        minWidth: 72,
                        flexShrink: 0,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: SP_FONT_DISPLAY,
                          fontWeight: 700,
                          fontSize: 38,
                          lineHeight: 1,
                          color: firstLeftPrimary,
                        }}
                      >
                        {bat.r}
                      </span>
                      <span
                        style={{
                          fontFamily: SP_FONT_DISPLAY,
                          fontWeight: 600,
                          fontSize: 25,
                          lineHeight: 1,
                          color: firstLeftSecondary,
                          minWidth: 26,
                          textAlign: 'right',
                        }}
                      >
                        {bat.b}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Vertical Divider #2 */}
              <div
                aria-hidden="true"
                style={{
                  width: 2,
                  height: 82,
                  background: firstLeftDivider,
                  flexShrink: 0,
                }}
              />

              {/* ZONE 3: Center Pure-Black Rotating Stat Box (Inning 1st -> Projected -> CRR) */}
              <div
                style={{
                  width: 192,
                  height: '100%',
                  flexShrink: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingLeft: 10,
                  paddingRight: 10,
                }}
              >
                {patiBanner ? (
                  <>
                    {patiBanner.badge && (
                      <span
                        style={{
                          fontFamily: SP_FONT_CONDENSED,
                          fontWeight: 600,
                          fontSize: 16,
                          lineHeight: 1.05,
                          color: '#FFE838',
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                        }}
                      >
                        {patiBanner.badge}
                      </span>
                    )}
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 21,
                        lineHeight: 1.08,
                        color: '#FFFFFF',
                        textTransform: 'uppercase',
                        textAlign: 'center',
                        marginTop: 2,
                        maxWidth: 172,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {patiBanner.headline}
                    </span>
                  </>
                ) : (
                  <div
                    key={centerStatIdx}
                    className="ipl25-anim-need-stat tabular-nums"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      textAlign: 'center',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: activeCenterSlide.labelSize,
                        lineHeight: 1.05,
                        color: '#FFFFFF',
                        letterSpacing: activeCenterSlide.label === 'CRR' ? '0.03em' : '0.01em',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {activeCenterSlide.label}
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 700,
                        fontSize: activeCenterSlide.valSize,
                        lineHeight: 1.02,
                        color: '#FFFFFF',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {activeCenterSlide.value}
                    </span>
                  </div>
                )}
              </div>

              {/* Vertical Divider #3 */}
              <div
                aria-hidden="true"
                style={{
                  width: 2,
                  height: 82,
                  background: firstRightDivider,
                  flexShrink: 0,
                }}
              />

              {/* ZONE 4: Bowler + Toss (before 1st ball) OR 6 Crisp White Square Ball Boxes */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 6,
                  paddingLeft: 20,
                  paddingRight: 18,
                }}
              >
                {/* Bowler Header Row */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    opacity: overCompletedDimmed ? 0.42 : 1,
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <Ipl25CricketBallIcon />
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 700,
                        fontSize: 31,
                        lineHeight: 1,
                        color: firstRightPrimary,
                        letterSpacing: '0.02em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {bowlerName || 'BOWLER'}
                    </span>
                  </div>

                  <div
                    className="tabular-nums"
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 10,
                      flexShrink: 0,
                      color: firstRightPrimary,
                      marginRight: -28,
                      position: 'relative',
                      zIndex: 2,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 700,
                        fontSize: 35,
                        lineHeight: 0.96,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {firstInnBowlerFigs}
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 23,
                        lineHeight: 0.96,
                        color: firstRightSecondary,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {firstInnBowlerOvers}
                    </span>
                  </div>
                </div>

                {/* Bottom Row: Toss info before 1st ball, 6 white square ball boxes during over, blank when new bowler 0.0 */}
                {showTossInsteadOfBalls ? (
                  <div
                    className="ipl25-anim-need-text"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      lineHeight: 1.08,
                      textAlign: 'center',
                      minHeight: 46,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 23,
                        color: firstRightPrimary,
                        letterSpacing: '0.015em',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {`Toss : ${displayTossWinner}`}
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 22,
                        color: firstRightSecondary,
                        letterSpacing: '0.015em',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {displayTossDecision}
                    </span>
                  </div>
                ) : balls.length > 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: firstInnGap,
                      opacity: overCompletedDimmed ? 0.42 : 1,
                      transition: 'opacity 220ms ease',
                      minHeight: 44,
                      maxWidth: '100%',
                      overflow: 'hidden',
                    }}
                  >
                    {visibleBallSlots.map((ball, idx) => {
                      if (!ball) {
                        return (
                          <div
                            key={`empty-f1-${idx}`}
                            style={{
                              width: firstInnBoxW,
                              height: firstInnBoxH,
                              borderRadius: 3,
                              background: '#FFFFFF',
                              border: '1.5px solid rgba(8, 18, 90, 0.25)',
                              flexShrink: 0,
                              transition: 'width 180ms ease, height 180ms ease',
                            }}
                          />
                        );
                      }

                      const rawLabel = String(ball.label || '').trim();
                      const upper = rawLabel.toUpperCase();
                      const isDot = upper === '0' || upper === '•' || upper === '.';
                      const isWicket =
                        Boolean(ball.isWicket) ||
                        upper === 'W' ||
                        upper === 'OUT' ||
                        upper.startsWith('W+') ||
                        upper.includes('OUT');
                      const isWideOrNb = upper.includes('WD') || upper.includes('NB');
                      const isLegBye = upper.includes('LB');
                      const isFour = Boolean(ball.isBoundary4) || upper === '4';
                      const isSix = Boolean(ball.isBoundary6) || upper === '6';
                      const isExtra = Boolean(ball.isExtra) || isWideOrNb || isLegBye;

                      let boxBg = '#FFFFFF';
                      let boxBorder = '1.5px solid rgba(8, 18, 90, 0.35)';
                      let boxText = '#0A0A0A';
                      let displayText = isExtra ? rawLabel.toUpperCase() : upper;

                      if (isWicket) {
                        boxBg = '#DC2626';
                        boxBorder = '1.5px solid #7F1D1D';
                        boxText = '#FFFFFF';
                        displayText = upper.includes('OUT') ? 'W' : upper || 'W';
                      } else if (isWideOrNb) {
                        boxBg = '#16A34A';
                        boxBorder = '1.5px solid #14532D';
                        boxText = '#FFFFFF';
                      } else if (isLegBye) {
                        boxBg = '#2563EB';
                        boxBorder = '1.5px solid #1E3A8A';
                        boxText = '#FFFFFF';
                      } else if (isSix) {
                        boxBg = '#FACC15';
                        boxBorder = '1.5px solid #CA8A04';
                        boxText = '#0A0A0A';
                        displayText = '6';
                      } else if (isFour) {
                        boxBg = '#FACC15';
                        boxBorder = '1.5px solid #CA8A04';
                        boxText = '#0A0A0A';
                        displayText = '4';
                      } else if (isDot) {
                        boxBg = 'rgba(10, 22, 94, 0.9)';
                        boxBorder = '1.5px solid rgba(255, 255, 255, 0.85)';
                        boxText = '#FFFFFF';
                      }

                      const baseFont =
                        displayText.length >= 3
                          ? 16
                          : displayText.length === 2
                            ? 20
                            : isWicket
                              ? 25
                              : 28;
                      const scaledFont = Math.max(
                        12,
                        Math.round((baseFont * firstInnBoxW) / 52)
                      );
                      const dotSize = Math.max(15, Math.round((28 * firstInnBoxW) / 52));

                      return (
                        <div
                          key={ball.id || `${rawLabel}-${idx}`}
                          className="sep-anim-ball-pop tabular-nums"
                          style={{
                            width: firstInnBoxW,
                            height: firstInnBoxH,
                            borderRadius: 3,
                            background: boxBg,
                            border: boxBorder,
                            color: boxText,
                            fontFamily: SP_FONT_DISPLAY,
                            fontWeight: 700,
                            fontSize: scaledFont,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            lineHeight: 1,
                            flexShrink: 0,
                            transition: 'width 180ms ease, height 180ms ease',
                          }}
                        >
                          {isDot ? (
                            <span
                              style={{
                                width: dotSize,
                                height: dotSize,
                                borderRadius: '50%',
                                background: '#FFFFFF',
                                boxShadow: '0 0 0 1px rgba(0,0,0,0.2)',
                                display: 'block',
                              }}
                            />
                          ) : (
                            displayText
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ minHeight: 44 }} />
                )}
              </div>

              {/* ZONE 5: Far-Right Circular Logo + White/Blue Dotted Radial Halo */}
              <div
                style={{
                  position: 'relative',
                  width: 176,
                  height: '100%',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                <Ipl25DottedHalo tone={firstRightIsLight ? 'yellow' : 'blue'} />
                <Ipl25FirstInnTeamLogo
                  logoUrl={bowlTeamLogo}
                  code={cleanBowlCode}
                  tone={firstRightIsLight ? 'yellow' : 'blue'}
                  showTeamLogo={showTeamLogo}
                />
              </div>
            </div>

            {eventOverlayNode}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      style={{
        width: '100%',
        height: Math.round(BAR_HEIGHT * scale),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      <div
        style={{
          width: BASE_WIDTH,
          height: BAR_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <div
          className={compact ? '' : 'ipl25-anim-sweep-in'}
          style={{
            width: '100%',
            height: '100%',
            position: 'relative',
            background: showWinnerLayout ? colors.winnerBarGradient : colors.barGradient,
            overflow: 'hidden',
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.52)',
            fontFamily: SP_FONT_DISPLAY,
            fontSynthesis: 'none',
            WebkitFontSmoothing: 'antialiased',
            MozOsxFontSmoothing: 'grayscale',
            WebkitTextStroke: '0px transparent',
            textShadow: 'none',
          }}
        >
          {/* Glossy Top & Bottom Bevel Edges */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: 2,
              background: colors.topBevelGradient,
              zIndex: 6,
              pointerEvents: 'none',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 2,
              left: 0,
              right: 0,
              height: 2,
              background: colors.topInnerHighlight,
              opacity: 0.45,
              zIndex: 6,
              pointerEvents: 'none',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: 3,
              background: colors.botBevelGradient,
              zIndex: 6,
              pointerEvents: 'none',
            }}
          />

          {/* Main Horizontal Content Row */}
          <div
            style={{
              position: 'relative',
              zIndex: 4,
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {/* ZONE 0: Far-Left Team Logo / Stacked Name (MUMBAI INDIANS) */}
            <div
              style={{
                width: 158,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingLeft: 14,
                paddingRight: 6,
                flexShrink: 0,
              }}
            >
              <TeamCornerIdentity
                name={cleanBatName}
                code={cleanBatCode}
                logoUrl={batTeamLogo}
                showTeamLogo={showTeamLogo}
                textColor={colors.leftPrimaryText}
              />
            </div>

            {/* ZONE 1: Short Code + "v OPP" */}
            <div
              style={{
                width: 98,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                gap: 4,
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: cleanBatCode.length > 3 ? 32 : 39,
                  lineHeight: 1,
                  color: colors.leftPrimaryText,
                  letterSpacing: '0.02em',
                }}
              >
                {cleanBatCode}
              </span>
              <span
                style={{
                  fontFamily: SP_FONT_CONDENSED,
                  fontWeight: 600,
                  fontSize: 22,
                  lineHeight: 1,
                  color: colors.leftSecondaryText,
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                }}
              >
                v {cleanBowlCode}
              </span>
            </div>

            {/* ZONE 2: Big Score + Overs/Max + Bottom Target / 1ST INNINGS */}
            <div
              style={{
                width: 286,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                paddingRight: 16,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 18,
                  height: 60,
                }}
              >
                <div
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 600,
                    fontSize: 60,
                    lineHeight: 0.92,
                    color: colors.scoreColor,
                    letterSpacing: '0.01em',
                    textShadow: '0 2px 3px rgba(0, 0, 0, 0.35)',
                    display: 'flex',
                    alignItems: 'baseline',
                  }}
                >
                  <RollingScoreText value={`${runs}-${wickets}`} />
                </div>
                <span
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 600,
                    fontSize: 31,
                    lineHeight: 1,
                    color: colors.leftPrimaryText,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {oversText}/{displayMaxOvers}
                </span>
              </div>

              <span
                style={{
                  fontFamily: SP_FONT_CONDENSED,
                  fontWeight: 600,
                  fontSize: isTargetChase ? 18 : 20,
                  lineHeight: 1,
                  color: colors.leftPrimaryText,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  marginTop: 3,
                  whiteSpace: 'nowrap',
                }}
              >
                {subStatusLabel}
              </span>
            </div>

            {/* Vertical Divider 1 */}
            <div
              aria-hidden="true"
              style={{
                width: 2,
                height: 82,
                background: colors.leftDivider,
                flexShrink: 0,
              }}
            />

            {/* ZONE 3: Two Batters with Wedge Striker Arrow `▸` */}
            <div
              style={{
                width: 446,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 6,
                paddingLeft: 16,
                paddingRight: 104,
                flexShrink: 0,
              }}
            >
              {[
                {
                  name: batter1Name,
                  r: batter1Runs,
                  b: batter1Balls,
                  active: strikerIndex === 1,
                  dimmed: batter1Dimmed,
                },
                {
                  name: batter2Name,
                  r: batter2Runs,
                  b: batter2Balls,
                  active: strikerIndex === 2,
                  dimmed: batter2Dimmed,
                },
              ].map((bat, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    height: 36,
                    opacity: bat.dimmed ? 0.42 : 1,
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <div
                      aria-hidden="true"
                      style={{
                        width: 34,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {bat.active && !bat.dimmed ? <Ipl25FirstInnBatIcon /> : null}
                    </div>
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 31,
                        lineHeight: 1,
                        color: colors.leftPrimaryText,
                        letterSpacing: '0.025em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {bat.name || (idx === 0 ? 'BATTER 1' : 'BATTER 2')}
                    </span>
                  </div>

                  <div
                    className="tabular-nums"
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 9,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 34,
                        lineHeight: 0.95,
                        color: colors.leftPrimaryText,
                        minWidth: 28,
                        textAlign: 'right',
                      }}
                    >
                      {bat.r}
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_CONDENSED,
                        fontWeight: 400,
                        fontSize: 25,
                        lineHeight: 0.95,
                        color: colors.leftSecondaryText,
                        minWidth: 18,
                        textAlign: 'right',
                      }}
                    >
                      {bat.b}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Vertical Divider 2 */}
            <div
              aria-hidden="true"
              style={{
                width: 2,
                height: 82,
                background: colors.leftDivider,
                flexShrink: 0,
              }}
            />

            {/* ZONE 4 & 5: Winner Takeover Strip (matches video 00:09–00:16!) OR Center Black Status + Bowler/Balls */}
            {showWinnerLayout ? (
              <div
                className="ipl25-anim-result-in"
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingLeft: 28,
                  paddingRight: 28,
                  textAlign: 'center',
                }}
              >
                <span
                  style={{
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 600,
                    fontSize: 32,
                    lineHeight: 1.08,
                    color: '#FFFFFF',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    textShadow: '0 0 18px rgba(255, 255, 255, 0.3)',
                  }}
                >
                  {resultHeadline}
                </span>
              </div>
            ) : (
              <>
                {/* ZONE 4: Center Pure Black Band */}
                <div
                  style={{
                    width: 278,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingLeft: 14,
                    paddingRight: 14,
                    flexShrink: 0,
                  }}
                >
                  {patiBanner ? (
                    <>
                      {patiBanner.badge && (
                        <span
                          style={{
                            fontFamily: SP_FONT_CONDENSED,
                            fontWeight: 600,
                            fontSize: 16,
                            lineHeight: 1.05,
                            color: '#CFC967',
                            letterSpacing: '0.08em',
                            textTransform: 'uppercase',
                          }}
                        >
                          {patiBanner.badge}
                        </span>
                      )}
                      <span
                        style={{
                          fontFamily: SP_FONT_DISPLAY,
                          fontWeight: 600,
                          fontSize: 22,
                          lineHeight: 1.08,
                          color: '#FFFFFF',
                          textTransform: 'uppercase',
                          textAlign: 'center',
                          marginTop: 2,
                          maxWidth: 250,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {patiBanner.headline}
                      </span>
                    </>
                  ) : isTargetChase ? (
                    <div
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 14,
                      }}
                    >
                      <div
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <span
                          style={{
                            fontFamily: SP_FONT_DISPLAY,
                            fontWeight: 600,
                            fontSize: 21,
                            lineHeight: 1.05,
                            color: 'rgba(255, 255, 255, 0.88)',
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                          }}
                        >
                          TARGET
                        </span>
                        <span
                          className="tabular-nums"
                          style={{
                            fontFamily: SP_FONT_DISPLAY,
                            fontWeight: 700,
                            fontSize: 31,
                            lineHeight: 1.02,
                            color: '#FFFFFF',
                            marginTop: 2,
                          }}
                        >
                          {target}
                        </span>
                      </div>

                      <div
                        aria-hidden="true"
                        style={{
                          width: 1.5,
                          height: 48,
                          background: 'rgba(255, 255, 255, 0.35)',
                          flexShrink: 0,
                        }}
                      />

                      <div
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <span
                          style={{
                            fontFamily: SP_FONT_DISPLAY,
                            fontWeight: 600,
                            fontSize: 21,
                            lineHeight: 1.05,
                            color: 'rgba(255, 255, 255, 0.88)',
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                          }}
                        >
                          RR
                        </span>
                        <span
                          className="tabular-nums"
                          style={{
                            fontFamily: SP_FONT_DISPLAY,
                            fontWeight: 700,
                            fontSize: 31,
                            lineHeight: 1.02,
                            color: '#FFE838',
                            marginTop: 2,
                          }}
                        >
                          {resolvedRrr}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <span
                        style={{
                          fontFamily: SP_FONT_DISPLAY,
                          fontWeight: 600,
                          fontSize: 25,
                          lineHeight: 1.05,
                          color: '#FFFFFF',
                          letterSpacing: '0.05em',
                          textTransform: 'uppercase',
                        }}
                      >
                        {centerLabel}
                      </span>
                      <span
                        className="tabular-nums"
                        style={{
                          fontFamily: SP_FONT_DISPLAY,
                          fontWeight: 600,
                          fontSize: 32,
                          lineHeight: 1.02,
                          color: '#FFFFFF',
                          marginTop: 2,
                          letterSpacing: '0.02em',
                        }}
                      >
                        {centerValue}
                      </span>
                    </>
                  )}
                </div>

                {/* Vertical Divider 3 */}
                <div
                  aria-hidden="true"
                  style={{
                    width: 2,
                    height: 82,
                    background: colors.rightDivider,
                    flexShrink: 0,
                  }}
                />

                {/* ZONE 5: Bowler + 6 Square Bordered Ball Boxes */}
                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 6,
                    paddingLeft: 24,
                    paddingRight: 10,
                  }}
                >
                  {/* Bowler Header Row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      opacity: overCompletedDimmed ? 0.42 : 1,
                      transition: 'opacity 220ms ease',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 31,
                        lineHeight: 1,
                        color: colors.rightPrimaryText,
                        letterSpacing: '0.025em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {bowlerName || 'BOWLER'}
                    </span>

                    <div
                      className="tabular-nums"
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 10,
                        flexShrink: 0,
                        color: colors.rightPrimaryText,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: SP_FONT_DISPLAY,
                          fontWeight: 600,
                          fontSize: 34,
                          lineHeight: 0.95,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formattedBowlerFigs}
                      </span>
                      <span
                        style={{
                          fontFamily: SP_FONT_CONDENSED,
                          fontWeight: 500,
                          fontSize: 24,
                          lineHeight: 0.95,
                          color: colors.rightSecondaryText,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formattedBowlerOvers}
                      </span>
                    </div>
                  </div>

                  {/* Dynamic Square Bordered Ball Boxes (6 legal + auto extra boxes for WD/NB) */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: secondInnGap,
                      opacity: overCompletedDimmed ? 0.42 : 1,
                      transition: 'opacity 220ms ease',
                      maxWidth: '100%',
                      overflow: 'hidden',
                    }}
                  >
                    {visibleBallSlots.map((ball, idx) => {
                      if (!ball) {
                        return (
                          <div
                            key={`empty-slot-${idx}`}
                            style={{
                              width: secondInnBoxW,
                              height: secondInnBoxH,
                              borderRadius: 2,
                              background: 'transparent',
                              border: `2px solid ${colors.rightEmptyBallBorder}`,
                              flexShrink: 0,
                              transition: 'width 180ms ease, height 180ms ease',
                            }}
                          />
                        );
                      }

                      const upper = ball.label.trim().toUpperCase();
                      const isDot = upper === '0' || upper === '•' || upper === '.';
                      const isWicket =
                        Boolean(ball.isWicket) ||
                        upper === 'W' ||
                        upper === 'OUT' ||
                        upper.startsWith('W+') ||
                        upper.includes('OUT');
                      const isWideOrNb = upper.includes('WD') || upper.includes('NB');
                      const isLegBye = upper.includes('LB');
                      const isFour = Boolean(ball.isBoundary4) || upper === '4';
                      const isSix = Boolean(ball.isBoundary6) || upper === '6';

                      let boxBg = colors.rightFilledBallBg;
                      let boxBorder = colors.rightFilledBallBorder;
                      let boxText = colors.rightFilledBallText;

                      if (isWicket) {
                        boxBg = '#DC2626';
                        boxBorder = '#7F1D1D';
                        boxText = '#FFFFFF';
                      } else if (isWideOrNb) {
                        boxBg = '#16A34A';
                        boxBorder = '#14532D';
                        boxText = '#FFFFFF';
                      } else if (isLegBye) {
                        boxBg = '#2563EB';
                        boxBorder = '#1E3A8A';
                        boxText = '#FFFFFF';
                      } else if (isSix || isFour) {
                        boxBg = '#FACC15';
                        boxBorder = '#CA8A04';
                        boxText = '#0A0A0A';
                      } else if (isDot) {
                        boxBg = colors.isRightLight
                          ? 'rgba(15, 23, 42, 0.88)'
                          : 'rgba(10, 22, 94, 0.72)';
                        boxBorder = 'rgba(255, 255, 255, 0.85)';
                        boxText = '#FFFFFF';
                      }

                      const baseFont2 = upper.length > 2 ? 15 : upper.length === 2 ? 20 : 27;
                      const scaledFont2 = Math.max(
                        12,
                        Math.round((baseFont2 * secondInnBoxW) / 50)
                      );
                      const dotSize2 = Math.max(14, Math.round((26 * secondInnBoxW) / 50));

                      return (
                        <div
                          key={ball.id || `${ball.label}-${idx}`}
                          className="sep-anim-ball-pop tabular-nums"
                          style={{
                            width: secondInnBoxW,
                            height: secondInnBoxH,
                            borderRadius: 2,
                            background: boxBg,
                            border: `2px solid ${boxBorder}`,
                            color: boxText,
                            fontFamily: SP_FONT_DISPLAY,
                            fontWeight: 600,
                            fontSize: scaledFont2,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            lineHeight: 1,
                            flexShrink: 0,
                            transition: 'width 180ms ease, height 180ms ease',
                          }}
                        >
                          {isDot ? (
                            <span
                              style={{
                                width: dotSize2,
                                height: dotSize2,
                                borderRadius: '50%',
                                background: '#FFFFFF',
                                boxShadow: '0 0 0 1px rgba(0,0,0,0.2)',
                                display: 'block',
                              }}
                            />
                          ) : (
                            upper
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* ZONE 6: Far-Right Team Logo / Stacked Name (CHENNAI SUPER KINGS) */}
            <div
              style={{
                width: 162,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingLeft: 6,
                paddingRight: 16,
                flexShrink: 0,
              }}
            >
              <TeamCornerIdentity
                name={cleanBowlName}
                code={cleanBowlCode}
                logoUrl={bowlTeamLogo}
                showTeamLogo={showTeamLogo}
                textColor={colors.rightPrimaryText}
              />
            </div>
          </div>

          {eventOverlayNode}
        </div>
      </div>
    </div>
  );
});
