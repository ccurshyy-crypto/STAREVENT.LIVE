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
  hexWithAlpha,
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
  brandTitle?: string;
  activeEvent?: TataIplEventBanner | null;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  colorVariant?: StarPulseColorVariant;
  compact?: boolean;
}

const BASE_WIDTH = 1920;
const BAR_HEIGHT = 104;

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

function resolveMainStripColors(leftTeamColor?: string, rightTeamColor?: string) {
  const hasLeft = isValidHex(leftTeamColor);
  const hasRight = isValidHex(rightTeamColor);

  // Exact reference screenshot defaults: vibrant Yellow (left) -> Black (center) -> Royal Blue (right)
  const leftMain = hasLeft ? (leftTeamColor as string) : '#FFEA1A';
  const rightMain = hasRight ? (rightTeamColor as string) : '#0B1EFF';

  const leftLum = getHexLuminance(leftMain);
  const rightLum = getHexLuminance(rightMain);
  const isLeftLight = leftLum > 0.45;
  const isRightLight = rightLum > 0.45;

  const leftDarkEdge = hasLeft ? shadeHex(leftMain, -0.35) : '#4A4300';
  const rightDarkEdge = hasRight ? shadeHex(rightMain, -0.35) : '#040B63';

  return {
    leftMain,
    rightMain,
    isLeftLight,
    isRightLight,
    // Score color: vibrant electric blue on yellow (exact screenshot match); crisp white/gold otherwise
    scoreColor: !hasLeft ? '#1500FF' : isLeftLight ? '#0D1B4C' : '#FFE066',
    leftPrimaryText: isLeftLight ? '#111827' : '#FFFFFF',
    leftSecondaryText: isLeftLight ? '#111827' : 'rgba(255,255,255,0.92)',
    leftSubText: isLeftLight ? '#0A0A0A' : 'rgba(255,255,255,0.92)',
    leftRingTint: isLeftLight ? 'rgba(202, 138, 4, 0.48)' : 'rgba(255, 255, 255, 0.38)',
    rightPrimaryText: isRightLight ? '#0A0A0A' : '#FFFFFF',
    rightSecondaryText: isRightLight ? '#111827' : 'rgba(255,255,255,0.96)',
    rightRingTint: isRightLight ? 'rgba(15, 23, 42, 0.35)' : 'rgba(253, 224, 71, 0.62)',
    barGradient: `linear-gradient(90deg, ${leftMain} 0%, ${leftMain} 55.2%, ${leftDarkEdge} 58.6%, #050507 61%, #050507 64.2%, ${rightDarkEdge} 67%, ${rightMain} 70.2%, ${rightMain} 100%)`,
    leftShieldBg: `linear-gradient(180deg, ${shadeHex(leftMain, -0.18)} 0%, #111827 100%)`,
    rightShieldBg: `linear-gradient(180deg, #DC2626 0%, ${shadeHex(rightMain, -0.25)} 100%)`,
  };
}

function CricketBatIcon({ isLightBg }: { isLightBg: boolean }) {
  return (
    <svg
      viewBox="0 0 36 36"
      aria-hidden="true"
      style={{
        width: 30,
        height: 30,
        flexShrink: 0,
        transform: 'rotate(-2deg)',
        filter: isLightBg ? 'drop-shadow(0 1px 1px rgba(0,0,0,0.28))' : 'drop-shadow(0 1px 2px rgba(0,0,0,0.55))',
      }}
    >
      {/* Handle */}
      <rect
        x="4"
        y="25"
        width="5"
        height="11"
        rx="1.8"
        transform="rotate(-45 6.5 30.5)"
        fill="#1F2937"
        stroke="#0F172A"
        strokeWidth="1.2"
      />
      {/* Bat Blade */}
      <path
        d="M11 22 L24 9 C26 7 29.5 7 31 8.5 C32.5 10 32.5 13.5 30.5 15.5 L17.5 28.5 C16.2 29.8 14 29.8 12.6 28.4 L11 26.8 C9.6 25.4 9.6 23.4 11 22 Z"
        fill="#D9A066"
        stroke="#3E2723"
        strokeWidth="1.6"
      />
      {/* Blade highlight */}
      <path d="M14.5 24 L27.5 11" stroke="#F3D5B5" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
    </svg>
  );
}

function CricketBallIcon() {
  return (
    <svg
      viewBox="0 0 36 36"
      aria-hidden="true"
      style={{
        width: 30,
        height: 30,
        flexShrink: 0,
        filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.4))',
      }}
    >
      <circle cx="18" cy="18" r="15.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
      <path
        d="M7 9.5 C13 13 21 20 27.5 28.5"
        fill="none"
        stroke="#1F2937"
        strokeWidth="1.7"
        strokeDasharray="2.4 2.2"
      />
      <path
        d="M10.5 6.5 C16.5 10 24.5 17 30.5 25"
        fill="none"
        stroke="#1F2937"
        strokeWidth="1.7"
        strokeDasharray="2.4 2.2"
      />
    </svg>
  );
}

function RadialLogoHalo({
  side,
  ringColor,
}: {
  side: 'left' | 'right';
  ringColor: string;
}) {
  const cx = side === 'left' ? 76 : 114;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 190 104"
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        [side]: 0,
        width: 190,
        height: 104,
        pointerEvents: 'none',
        zIndex: 1,
      }}
    >
      {[48, 56, 64, 72, 80, 88, 96].map((r, idx) => (
        <circle
          key={r}
          cx={cx}
          cy={52}
          r={r}
          fill="none"
          stroke={ringColor}
          strokeWidth={idx % 2 === 0 ? 1.8 : 1.1}
          strokeDasharray={idx % 2 === 0 ? '3 5' : '2 7'}
          opacity={Math.max(0.28, 0.85 - idx * 0.08)}
        />
      ))}
    </svg>
  );
}

function TeamShieldLogo({
  logoUrl,
  code,
  shieldBg,
  showTeamLogo,
  fallbackCodeColor = '#FDE047',
  accentBorder = '#F5C542',
}: {
  logoUrl?: string;
  code: string;
  shieldBg: string;
  showTeamLogo: boolean;
  fallbackCodeColor?: string;
  accentBorder?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const showImg = Boolean(showTeamLogo && logoUrl && logoUrl.trim() && !imgFailed);

  return (
    <div
      style={{
        position: 'relative',
        zIndex: 4,
        width: 84,
        height: 84,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {showImg ? (
        <img
          src={logoUrl}
          alt={code}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{
            width: 84,
            height: 84,
            objectFit: 'contain',
            filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.45))',
            display: 'block',
          }}
        />
      ) : (
        <div
          style={{
            width: 78,
            height: 82,
            clipPath: 'polygon(50% 0%, 96% 18%, 88% 72%, 50% 100%, 12% 72%, 4% 18%)',
            background: `linear-gradient(180deg, #FFF3B0 0%, ${accentBorder} 50%, #92400E 100%)`,
            padding: 3.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.45))',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              clipPath: 'polygon(50% 0%, 96% 18%, 88% 72%, 50% 100%, 12% 72%, 4% 18%)',
              background: shieldBg,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              padding: '0 6px',
            }}
          >
            <img
              src={STAR_EVENT_LIVE_LOGO}
              alt="Star Event Live"
              referrerPolicy="no-referrer"
              style={{ width: 26, height: 26, objectFit: 'contain' }}
            />
            <span
              style={{
                fontFamily: SP_FONT_CONDENSED,
                fontWeight: 500,
                fontSize: code.length > 4 ? 12 : 14,
                letterSpacing: '0.04em',
                color: fallbackCodeColor,
                lineHeight: 1,
                textAlign: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              {code.slice(0, 6).toUpperCase()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

interface StretchEventSpec {
  kind: 'FOUR' | 'SIX' | 'WICKET' | 'EVENT';
  headline: string;
  subline: string;
  bgGradient: string;
  textColor: string;
  badgeBg: string;
  badgeText: string;
}

function resolveStretchEvent(
  type: string,
  batTeamCode: string,
  bowlTeamCode: string,
  strikerName: string,
  bowlerName: string,
  leftMain: string,
  rightMain: string,
  customCaption?: string
): StretchEventSpec {
  const normalized = String(type || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const cleanCaption = customCaption ? customCaption.replace(/!+/g, '').trim() : '';

  if (normalized === 'SIX' || normalized === '6') {
    return {
      kind: 'SIX',
      headline: 'SIX',
      subline: cleanCaption || `${strikerName.toUpperCase()} • MASSIVE 6 RUNS`,
      bgGradient: `linear-gradient(90deg, ${leftMain} 0%, #D97706 28%, #FACC15 50%, ${rightMain} 78%, #050507 100%)`,
      textColor: '#050507',
      badgeBg: '#050507',
      badgeText: '#FDE047',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      kind: 'FOUR',
      headline: 'FOUR',
      subline: cleanCaption || `${strikerName.toUpperCase()} • BOUNDARY 4`,
      bgGradient: `linear-gradient(90deg, ${leftMain} 0%, #D97706 30%, #FACC15 50%, #D97706 70%, ${leftMain} 100%)`,
      textColor: '#050507',
      badgeBg: '#0D1B4C',
      badgeText: '#FDE047',
    };
  }
  if (normalized === 'WICKET' || normalized === 'W' || normalized === 'OUT') {
    return {
      kind: 'WICKET',
      headline: 'WICKET',
      subline: cleanCaption || `${bowlerName.toUpperCase()} STRIKES`,
      bgGradient: `linear-gradient(90deg, #050507 0%, #7F1D1D 28%, #B91C1C 50%, #7F1D1D 72%, #050507 100%)`,
      textColor: '#FFFFFF',
      badgeBg: '#050507',
      badgeText: '#FCA5A5',
    };
  }
  return {
    kind: 'EVENT',
    headline: String(type || 'LIVE').toUpperCase().slice(0, 18),
    subline: cleanCaption || `${batTeamCode} VS ${bowlTeamCode}`,
    bgGradient: `linear-gradient(90deg, ${leftMain} 0%, #050507 50%, ${rightMain} 100%)`,
    textColor: '#FFFFFF',
    badgeBg: '#FDE047',
    badgeText: '#050507',
  };
}

/**
 * Fourth Theme (`star-pulse-pro`) Main Live Scoreboard Bar.
 * Matches the attached reference scoreboard EXACTLY:
 * - Single clean 1920px-wide horizontal strip (Yellow -> Black -> Royal Blue)
 * - Radial dot-ring halos around left & right shield logos
 * - Left team name, electric-blue score, stacked overs (max), Projected Score & CRR underneath
 * - White vertical dividers separating Batters (bat icon + bold runs/balls), Center Black Projected/Target block, and Bowler (ball icon + bold figs/overs + rounded white/black ball boxes)
 * - Dynamically switches colors if live teams have custom colors set; preserves inside-bar FOUR/SIX/WICKET stretch animation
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
  target,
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
  activeEvent = null,
  compact = false,
}: StarPulseScoreboardBarProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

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
    () => resolveMainStripColors(leftTeamColor, rightTeamColor),
    [leftTeamColor, rightTeamColor]
  );

  const cleanBatName = (batTeamName || batTeamCode || 'TEAM A').toUpperCase();
  const cleanBatCode = (batTeamCode || batTeamName || 'TMA').toUpperCase();
  const cleanBowlCode = (bowlTeamCode || bowlTeamName || 'TMB').toUpperCase();

  // Compute projected score if not passed directly
  const computedProjected = useMemo(() => {
    if (typeof projectedScore === 'number' && Number.isFinite(projectedScore) && projectedScore > 0) {
      return Math.round(projectedScore);
    }
    const crrNum = Number(crr);
    if (Number.isFinite(crrNum) && crrNum > 0 && maxOvers && maxOvers > 0) {
      return Math.max(runs, Math.round(crrNum * maxOvers));
    }
    return runs;
  }, [projectedScore, crr, maxOvers, runs]);

  const showTargetCenter = inningsNumber === 2 && typeof target === 'number' && target > 0;
  const centerLabel = showTargetCenter ? 'Target' : 'Projected';
  const centerValue = showTargetCenter ? target : computedProjected;

  // Show at least 7 boxes (6 balls + 1 empty white-bordered slot like the reference screenshot), up to 8 for extras
  const visibleBallSlots = useMemo(() => {
    const slotCount = Math.max(7, Math.min(8, balls.length + (balls.length < 7 ? 1 : 0)));
    const trimmed = balls.slice(-slotCount);
    const out: Array<ProScoreboardBallDot | null> = [...trimmed];
    while (out.length < slotCount) {
      out.push(null);
    }
    return out;
  }, [balls]);

  const stretchEvent = useMemo(() => {
    if (!activeEvent?.type) return null;
    const strikerName = strikerIndex === 2 ? batter2Name : batter1Name;
    return resolveStretchEvent(
      activeEvent.type,
      cleanBatCode,
      cleanBowlCode,
      strikerName || 'BATTER',
      bowlerName || 'BOWLER',
      colors.leftMain,
      colors.rightMain,
      activeEvent.caption
    );
  }, [
    activeEvent,
    cleanBatCode,
    cleanBowlCode,
    strikerIndex,
    batter1Name,
    batter2Name,
    bowlerName,
    colors.leftMain,
    colors.rightMain,
  ]);

  const eventAnimKey = activeEvent ? `${activeEvent.id}-${activeEvent.type}` : 'none';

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
          className={compact ? '' : 'sep-anim-strip-in'}
          style={{
            width: '100%',
            height: '100%',
            position: 'relative',
            background: colors.barGradient,
            display: 'flex',
            alignItems: 'center',
            overflow: 'hidden',
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.45)',
            fontFamily: SP_FONT_CONDENSED,
            fontSynthesis: 'none',
            WebkitFontSmoothing: 'antialiased',
            MozOsxFontSmoothing: 'grayscale',
            WebkitTextStroke: '0px transparent',
            textShadow: 'none',
          }}
        >
        {/* Left & Right Curved Radial Halos */}
        <RadialLogoHalo side="left" ringColor={colors.leftRingTint} />
        <RadialLogoHalo side="right" ringColor={colors.rightRingTint} />

        {/* Subtle glossy sheen */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: '0 0 56% 0',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0) 100%)',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        />

        {/* FAR LEFT: Team A Shield / Logo */}
        <div
          style={{
            width: 152,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            paddingLeft: 18,
            position: 'relative',
            zIndex: 4,
            flexShrink: 0,
          }}
        >
          <TeamShieldLogo
            logoUrl={batTeamLogo}
            code={cleanBatCode}
            shieldBg={colors.leftShieldBg}
            showTeamLogo={showTeamLogo}
            fallbackCodeColor="#FDE047"
            accentBorder="#F5C542"
          />
        </div>

        {/* ZONE 1: Team Name + Big Score + Stacked Overs / Bottom Projected & CRR */}
        <div
          style={{
            width: 472,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            paddingLeft: 12,
            paddingRight: 24,
            position: 'relative',
            zIndex: 4,
            flexShrink: 0,
          }}
        >
          {/* Top Row: Team Name | Big Blue Score | Stacked Overs */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 20,
              height: 60,
            }}
          >
            <span
              style={{
                fontFamily: SP_FONT_CONDENSED,
                fontWeight: 500,
                fontSize: 33,
                lineHeight: 1,
                color: colors.leftPrimaryText,
                letterSpacing: '0.03em',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: 215,
              }}
            >
              {cleanBatName}
            </span>

            <div
              className="tabular-nums"
              style={{
                fontFamily: SP_FONT_CONDENSED,
                fontWeight: 600,
                fontSize: 58,
                lineHeight: 0.9,
                color: colors.scoreColor,
                letterSpacing: '0.01em',
                display: 'flex',
                alignItems: 'baseline',
                flexShrink: 0,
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
                lineHeight: 0.95,
                color: colors.leftPrimaryText,
                flexShrink: 0,
                minWidth: 52,
              }}
            >
              <span style={{ fontSize: 28, fontWeight: 500 }}>{oversText}</span>
              <span style={{ fontSize: 19, fontWeight: 400, marginTop: 1 }}>
                ({maxOvers ?? 20})
              </span>
            </div>
          </div>

          {/* Bottom Row: Projected Score : XX     CRR : XX.XX */}
          <div
            className="tabular-nums"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-start',
              gap: 44,
              marginTop: 1,
              paddingLeft: 6,
            }}
          >
            <span
              style={{
                fontSize: 23,
                fontWeight: 400,
                color: colors.leftSubText,
                letterSpacing: '0.025em',
                whiteSpace: 'nowrap',
              }}
            >
              Projected Score : {computedProjected}
            </span>
            <span
              style={{
                fontSize: 23,
                fontWeight: 400,
                color: colors.leftSubText,
                letterSpacing: '0.025em',
                whiteSpace: 'nowrap',
              }}
            >
              CRR : {crr || '0.00'}
            </span>
          </div>
        </div>

        {/* White Vertical Divider 1 */}
        <div
          aria-hidden="true"
          style={{
            width: 3,
            height: 74,
            background: 'rgba(255,255,255,0.68)',
            borderRadius: 2,
            flexShrink: 0,
            zIndex: 4,
          }}
        />

        {/* ZONE 2: Two Batters (Bat icon + name + bold runs + smaller balls) */}
        <div
          style={{
            width: 444,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 4,
            paddingLeft: 26,
            paddingRight: 24,
            position: 'relative',
            zIndex: 4,
            flexShrink: 0,
          }}
        >
          {[
            { name: batter1Name, r: batter1Runs, b: batter1Balls, active: strikerIndex === 1, dimmed: batter1Dimmed },
            { name: batter2Name, r: batter2Runs, b: batter2Balls, active: strikerIndex === 2, dimmed: batter2Dimmed },
          ].map((bat, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                height: 40,
                opacity: bat.dimmed ? 0.42 : 1,
                transition: 'opacity 220ms ease',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <div style={{ width: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {bat.active && <CricketBatIcon isLightBg={colors.isLeftLight} />}
                </div>
                <span
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 400,
                    fontSize: 32,
                    lineHeight: 1,
                    color: colors.leftPrimaryText,
                    letterSpacing: '0.03em',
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
                  gap: 16,
                  flexShrink: 0,
                  color: colors.leftPrimaryText,
                }}
              >
                <span style={{ fontSize: 38, fontWeight: 600, lineHeight: 0.92, minWidth: 34, textAlign: 'right' }}>
                  {bat.r}
                </span>
                <span style={{ fontSize: 26, fontWeight: 400, lineHeight: 0.92, minWidth: 24, textAlign: 'right' }}>
                  {bat.b}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* White Vertical Divider 2 */}
        <div
          aria-hidden="true"
          style={{
            width: 3,
            height: 74,
            background: 'rgba(255,255,255,0.68)',
            borderRadius: 2,
            flexShrink: 0,
            zIndex: 4,
          }}
        />

        {/* ZONE 3: Center Dark Band — Projected / Target */}
        <div
          style={{
            width: 222,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            zIndex: 4,
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_CONDENSED,
              fontWeight: 400,
              fontSize: 27,
              lineHeight: 1,
              color: '#FFFFFF',
              letterSpacing: '0.03em',
            }}
          >
            {centerLabel}
          </span>
          <span
            className="tabular-nums"
            style={{
              fontFamily: SP_FONT_CONDENSED,
              fontWeight: 600,
              fontSize: 44,
              lineHeight: 0.95,
              color: '#FFFFFF',
              marginTop: 2,
            }}
          >
            {centerValue}
          </span>
        </div>

        {/* White Vertical Divider 3 */}
        <div
          aria-hidden="true"
          style={{
            width: 3,
            height: 74,
            background: 'rgba(255,255,255,0.68)',
            borderRadius: 2,
            flexShrink: 0,
            zIndex: 4,
          }}
        />

        {/* ZONE 4: Right Section — Bowler + White/Black Rounded Ball Boxes */}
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
            paddingRight: 10,
            position: 'relative',
            zIndex: 4,
          }}
        >
          {/* Bowler Header Row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              paddingRight: 14,
              opacity: overCompletedDimmed ? 0.42 : 1,
              transition: 'opacity 220ms ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
              <CricketBallIcon />
              <span
                style={{
                  fontFamily: SP_FONT_CONDENSED,
                  fontWeight: 400,
                  fontSize: 33,
                  lineHeight: 1,
                  color: colors.rightPrimaryText,
                  letterSpacing: '0.03em',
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
                gap: 14,
                flexShrink: 0,
                color: colors.rightPrimaryText,
              }}
            >
              <span style={{ fontSize: 36, fontWeight: 600, lineHeight: 0.94 }}>
                {bowlerFigs || '0-0'}
              </span>
              <span style={{ fontSize: 25, fontWeight: 400, lineHeight: 0.94 }}>
                {bowlerOvers || '0.0'}
              </span>
            </div>
          </div>

          {/* Rounded Ball Boxes (White=Runs/Extras, Black+White border=W, Outlined=Empty) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              opacity: overCompletedDimmed ? 0.42 : 1,
              transition: 'opacity 220ms ease',
            }}
          >
            {visibleBallSlots.map((ball, idx) => {
              if (!ball) {
                return (
                  <div
                    key={`empty-slot-${idx}`}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 5,
                      background: 'transparent',
                      border: `1.5px solid ${hexWithAlpha(colors.rightPrimaryText, 0.48)}`,
                      flexShrink: 0,
                    }}
                  />
                );
              }
              const isWicket = ball.isWicket || ball.label.toUpperCase() === 'W';
              const displayLbl = ball.label.toUpperCase() === 'WD' ? 'wd' : ball.label;
              return (
                <div
                  key={ball.id || `${ball.label}-${idx}`}
                  className="sep-anim-ball-pop tabular-nums"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 5,
                    background: isWicket ? '#050507' : '#F1F5F9',
                    border: isWicket ? '1.5px solid rgba(255,255,255,0.75)' : '1px solid rgba(255,255,255,0.55)',
                    color: isWicket ? '#FFFFFF' : '#0A0A0A',
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 600,
                    fontSize: displayLbl.length > 2 ? 15 : displayLbl.length === 2 ? 21 : 27,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1,
                    flexShrink: 0,
                    boxShadow: '0 2px 5px rgba(0,0,0,0.28)',
                  }}
                >
                  {displayLbl}
                </div>
              );
            })}
          </div>
        </div>

        {/* FAR RIGHT: Team B Shield / Logo */}
        <div
          style={{
            width: 162,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            paddingRight: 18,
            position: 'relative',
            zIndex: 4,
            flexShrink: 0,
          }}
        >
          <TeamShieldLogo
            logoUrl={bowlTeamLogo}
            code={cleanBowlCode}
            shieldBg={colors.rightShieldBg}
            showTeamLogo={showTeamLogo}
            fallbackCodeColor="#FDE047"
            accentBorder="#F5C542"
          />
        </div>

        {/* Signature Inside-Bar Stretch FOUR / SIX / WICKET Overlay */}
        {stretchEvent && (
          <div
            key={eventAnimKey}
            className="sep-anim-stretch-curtain"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 25,
              background: stretchEvent.bgGradient,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 72px',
              overflow: 'hidden',
            }}
          >
            <div
              aria-hidden="true"
              className="sep-anim-stripes"
              style={{
                position: 'absolute',
                inset: -30,
                background:
                  'repeating-linear-gradient(-35deg, rgba(255,255,255,0.09) 0px, rgba(255,255,255,0.09) 14px, transparent 14px, transparent 32px)',
                pointerEvents: 'none',
              }}
            />
            <div
              aria-hidden="true"
              className="sep-anim-sheen"
              style={{
                position: 'absolute',
                top: -12,
                bottom: -12,
                left: 0,
                width: '28%',
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0) 100%)',
                pointerEvents: 'none',
              }}
            />
            <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 14 }}>
              <span
                style={{
                  background: stretchEvent.badgeBg,
                  color: stretchEvent.badgeText,
                  padding: '6px 18px',
                  borderRadius: 6,
                  fontFamily: SP_FONT_CONDENSED,
                  fontWeight: 600,
                  fontSize: 22,
                  letterSpacing: '0.08em',
                  whiteSpace: 'nowrap',
                }}
              >
                {cleanBatCode}
              </span>
            </div>
            <div
              className="sep-anim-stretch-text"
              style={{ position: 'relative', zIndex: 2, textAlign: 'center' }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: 64,
                  lineHeight: 0.9,
                  color: stretchEvent.textColor,
                  textShadow: 'none',
                }}
              >
                {stretchEvent.headline}
              </span>
            </div>
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                fontFamily: SP_FONT_CONDENSED,
                fontWeight: 500,
                fontSize: 24,
                letterSpacing: '0.05em',
                color: '#FFFFFF',
                textShadow: '0 2px 8px rgba(0,0,0,0.55)',
                whiteSpace: 'nowrap',
              }}
            >
              {stretchEvent.subline}
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
});
