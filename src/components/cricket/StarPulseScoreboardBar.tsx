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
      wingColor: '#DC2626',
      wingHighlight: '#991B1B',
      watermarkColor: 'rgba(255, 255, 255, 0.24)',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      headline: 'FOUR',
      wingColor: '#0284C7',
      wingHighlight: '#0369A1',
      watermarkColor: 'rgba(255, 255, 255, 0.24)',
    };
  }
  if (normalized === 'SIX' || normalized === '6') {
    return {
      headline: 'SIX',
      wingColor: '#D97706',
      wingHighlight: '#92400E',
      watermarkColor: 'rgba(255, 255, 255, 0.25)',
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
  name,
  code,
  logoUrl,
  showTeamLogo,
  textColor,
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

  const showImg = Boolean(showTeamLogo && logoUrl && logoUrl.trim() && !imgFailed);
  if (showImg) {
    return (
      <img
        src={logoUrl}
        alt={code}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        style={{
          width: 78,
          height: 78,
          objectFit: 'contain',
          display: 'block',
          filter: 'drop-shadow(0 3px 8px rgba(0, 0, 0, 0.35))',
        }}
      />
    );
  }

  const words = (name || code || 'TEAM').toUpperCase().trim().split(/\s+/).filter(Boolean);
  const lines = words.length <= 1 ? [words[0] || code] : words.slice(0, 3);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        lineHeight: 0.96,
        color: textColor,
        fontFamily: SP_FONT_DISPLAY,
        fontWeight: 600,
        letterSpacing: '0.025em',
        textTransform: 'uppercase',
        maxWidth: 146,
      }}
    >
      {lines.map((line, i) => (
        <span
          key={i}
          style={{
            fontSize: lines.length === 1 ? 34 : lines.length === 2 ? 23 : 19,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '100%',
          }}
        >
          {line}
        </span>
      ))}
    </div>
  );
}

/**
 * IPL 25 (`star-pulse-pro`) Main Live Scoreboard Bar.
 * Matches the attached video 100% identically:
 * - Left-to-right broadcast sweep reveal entry
 * - Edge-to-edge 1920x114 strip: Left Team Color -> Pure Black Center -> Right Team Color (default Royal Blue & Golden Yellow)
 * - Stacked Team Name / Logo at both far corners, bold short code + "v OPP", metallic score, overs/max, TARGET / 1ST INNINGS
 * - Wedge striker arrow `▸`, two batters with big runs + smaller balls, dimmed at 0.42 when out before next batter added
 * - Center black block shows TOSS / CRR / TARGET — or expands smoothly for Winner headline ("MUMBAI INDIANS WON BY 9 WICKETS")
 * - Bowler + 6 crisp bordered square ball boxes, dimmed at 0.42 on over completion
 * - Iconic FREE HIT / WICKET / FOUR / SIX / NO BALL / WIDE scrolling watermark wings + glowing white center letter-stretched headline overlay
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
  winnerInfo = null,
  patiBanner = null,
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
    () => resolveIpl25Colors(leftTeamColor, rightTeamColor),
    [leftTeamColor, rightTeamColor]
  );

  const cleanBatName = (batTeamName || batTeamCode || 'TEAM A').toUpperCase();
  const cleanBatCode = (batTeamCode || batTeamName || 'TMA').toUpperCase().slice(0, 6);
  const cleanBowlName = (bowlTeamName || bowlTeamCode || 'TEAM B').toUpperCase();
  const cleanBowlCode = (bowlTeamCode || bowlTeamName || 'TMB').toUpperCase().slice(0, 6);
  const displayMaxOvers = maxOvers ?? 20;

  const isTargetChase = inningsNumber === 2 && typeof target === 'number' && target > 0;
  const subStatusLabel = isTargetChase ? `TARGET - ${target}` : '1ST INNINGS';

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

  // Exactly 6 crisp square ball boxes
  const visibleBallSlots = useMemo(() => {
    const slotCount = 6;
    const trimmed = balls.slice(-slotCount);
    const out: Array<ProScoreboardBallDot | null> = [...trimmed];
    while (out.length < slotCount) {
      out.push(null);
    }
    return out;
  }, [balls]);

  const eventSpec = useMemo(() => {
    if (!activeEvent?.type) return null;
    return resolveIpl25Event(activeEvent.type, colors.leftMain);
  }, [activeEvent, colors.leftMain]);

  const eventAnimKey = activeEvent ? `${activeEvent.id}-${activeEvent.type}` : 'none';
  const showWinnerLayout = Boolean(resultHeadline);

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
                  fontSize: cleanBatCode.length > 3 ? 28 : 34,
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
                  fontWeight: 500,
                  fontSize: 18,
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
                  fontSize: 20,
                  lineHeight: 1,
                  color: colors.leftPrimaryText,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  marginTop: 3,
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
                paddingLeft: 20,
                paddingRight: 22,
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
                    <span
                      aria-hidden="true"
                      style={{
                        width: 14,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 20,
                        lineHeight: 1,
                        color: bat.active && !bat.dimmed ? colors.leftPrimaryText : 'transparent',
                        flexShrink: 0,
                        transform: 'translateY(-1px)',
                      }}
                    >
                      ▸
                    </span>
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
                    paddingRight: 18,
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

                  {/* 6 Square Bordered Ball Boxes */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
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
                              height: 36,
                              borderRadius: 2,
                              background: 'transparent',
                              border: `2px solid ${colors.rightEmptyBallBorder}`,
                              flexShrink: 0,
                            }}
                          />
                        );
                      }

                      const upper = ball.label.toUpperCase();
                      const isWicket = Boolean(ball.isWicket) || upper === 'W';
                      const isFour = Boolean(ball.isBoundary4) || upper === '4';
                      const isSix = Boolean(ball.isBoundary6) || upper === '6';
                      const isExtra =
                        Boolean(ball.isExtra) || upper.startsWith('WD') || upper.startsWith('NB');

                      let boxBg = colors.rightFilledBallBg;
                      let boxBorder = colors.rightFilledBallBorder;
                      let boxText = colors.rightFilledBallText;

                      if (isWicket) {
                        boxBg = '#DC2626';
                        boxBorder = '#450A0A';
                        boxText = '#FFFFFF';
                      } else if (isSix) {
                        boxBg = colors.sixBallBg;
                        boxBorder = colors.sixBallBorder;
                        boxText = colors.sixBallText;
                      } else if (isFour || isExtra) {
                        boxBg = '#55A1BC';
                        boxBorder = '#1C3E4D';
                        boxText = '#0A0A0A';
                      }

                      return (
                        <div
                          key={ball.id || `${ball.label}-${idx}`}
                          className="sep-anim-ball-pop tabular-nums"
                          style={{
                            width: 40,
                            height: 36,
                            borderRadius: 2,
                            background: boxBg,
                            border: `2px solid ${boxBorder}`,
                            color: boxText,
                            fontFamily: SP_FONT_DISPLAY,
                            fontWeight: 600,
                            fontSize: upper.length > 2 ? 15 : upper.length === 2 ? 19 : 25,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            lineHeight: 1,
                            flexShrink: 0,
                          }}
                        >
                          {upper}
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

          {/* ICONIC IPL 25 VIDEO EVENT OVERLAY:
              Scrolling semi-transparent repeated watermark wings + pure black feathered center + glowing white letter-stretched headline
              (Exact match to FREE HIT 00:19–00:23 and WICKET 00:26–00:30 in uploaded video!) */}
          {eventSpec && (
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
                    fontWeight: 600,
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
                    fontWeight: 600,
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

              {/* Glowing Pure White Center Letter-Stretched Headline */}
              <span
                className="ipl25-anim-center-glow"
                style={{
                  position: 'relative',
                  zIndex: 5,
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: eventSpec.headline.length > 7 ? 56 : 64,
                  lineHeight: 1,
                  color: '#FFFFFF',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  textShadow:
                    '0 0 22px rgba(255, 255, 255, 0.78), 0 0 42px rgba(255, 255, 255, 0.38)',
                }}
              >
                {eventSpec.headline}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
