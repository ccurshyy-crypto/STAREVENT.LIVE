import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
const BAR_HEIGHT = 123;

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

  // Exact pixel-sampled IPL 25 defaults from attached 1920x123 PNG:
  // Royal Blue (#1665DA) -> Pure Black (#000000) -> Golden Yellow (#E8B92C)
  const leftMain = hasLeft ? (leftTeamColor as string) : '#1665DA';
  const rightMain = hasRight ? (rightTeamColor as string) : '#E8B92C';

  const leftLum = getHexLuminance(leftMain);
  const rightLum = getHexLuminance(rightMain);
  const isLeftLight = leftLum > 0.45;
  const isRightLight = rightLum > 0.45;

  const leftMidFade = hasLeft ? shadeHex(leftMain, -0.25) : '#1257B6';
  const leftDarkEdge = hasLeft ? shadeHex(leftMain, -0.82) : '#01101E';
  const rightMidFade1 = hasRight ? shadeHex(rightMain, -0.54) : '#6A5213';
  const rightMidFade2 = hasRight ? shadeHex(rightMain, -0.3) : '#A27D1D';
  const rightMidFade3 = hasRight ? shadeHex(rightMain, -0.14) : '#C8A631';

  const leftTopRim = hasLeft ? shadeHex(leftMain, -0.45) : '#0C3C80';
  const leftTopHighlight = hasLeft ? shadeHex(leftMain, 0.16) : '#2669C9';
  const leftBotHighlight = hasLeft ? shadeHex(leftMain, 0.14) : '#2564BA';
  const leftBotRim = hasLeft ? shadeHex(leftMain, -0.62) : '#001D52';

  const rightTopRim = hasRight ? shadeHex(rightMain, -0.46) : '#85742B';
  const rightTopHighlight = hasRight ? shadeHex(rightMain, 0.14) : '#EFC449';
  const rightBotHighlight = hasRight ? shadeHex(rightMain, 0.16) : '#E4C85D';
  const rightBotRim = hasRight ? shadeHex(rightMain, -0.86) : '#100B00';

  return {
    leftMain,
    rightMain,
    isLeftLight,
    isRightLight,
    // Exact metallic pale champagne gold score (#CFC967) on blue; crisp contrast on custom colors
    scoreColor: !hasLeft ? '#CFC967' : isLeftLight ? '#0D1B4C' : '#E5D36A',
    leftPrimaryText: isLeftLight ? '#0A0A0A' : '#FFFFFF',
    leftSecondaryText: isLeftLight ? '#1F2937' : 'rgba(255, 255, 255, 0.88)',
    leftDivider: isLeftLight ? 'rgba(15, 23, 42, 0.5)' : 'rgba(255, 255, 255, 0.62)',
    rightPrimaryText: isRightLight ? '#0A0A0A' : '#FFFFFF',
    rightSecondaryText: isRightLight ? '#1E1807' : 'rgba(255, 255, 255, 0.9)',
    rightDivider: isRightLight ? 'rgba(42, 30, 4, 0.6)' : 'rgba(255, 255, 255, 0.62)',
    rightEmptyBallBorder: isRightLight ? '#8A670C' : 'rgba(255, 255, 255, 0.48)',
    rightFilledBallBg: isRightLight ? '#E7B82C' : 'rgba(255, 255, 255, 0.92)',
    rightFilledBallBorder: isRightLight ? '#2A1E04' : 'rgba(255, 255, 255, 0.72)',
    rightFilledBallText: '#0A0A0A',
    barGradient: `linear-gradient(90deg, ${leftMain} 0%, ${leftMain} 52.1%, ${leftMidFade} 53.5%, ${leftDarkEdge} 55.2%, #000000 56.2%, #000000 60.4%, #1A1507 62.5%, ${rightMidFade1} 64.1%, ${rightMidFade2} 65.1%, ${rightMidFade3} 66.1%, ${rightMain} 67.2%, ${rightMain} 100%)`,
    topBevelGradient: `linear-gradient(90deg, ${leftTopRim} 0%, ${leftTopRim} 55%, #000000 58%, ${rightTopRim} 66%, ${rightTopRim} 100%)`,
    topInnerHighlight: `linear-gradient(90deg, ${leftTopHighlight} 0%, ${leftTopHighlight} 55%, transparent 58%, ${rightTopHighlight} 67%, ${rightTopHighlight} 100%)`,
    botInnerHighlight: `linear-gradient(90deg, ${leftBotHighlight} 0%, ${leftBotHighlight} 55%, transparent 58%, ${rightBotHighlight} 67%, ${rightBotHighlight} 100%)`,
    botBevelGradient: `linear-gradient(90deg, ${leftBotRim} 0%, ${leftBotRim} 55%, #000000 58%, ${rightBotRim} 66%, ${rightBotRim} 100%)`,
  };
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
      subline: cleanCaption || `${strikerName.toUpperCase()} • MAXIMUM 6`,
      bgGradient: `linear-gradient(90deg, ${leftMain} 0%, #0A2E7A 26%, #E8B92C 50%, #9E770F 74%, ${leftMain} 100%)`,
      textColor: '#0A0A0A',
      badgeBg: '#0A0A0A',
      badgeText: '#FDE047',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      kind: 'FOUR',
      headline: 'FOUR',
      subline: cleanCaption || `${strikerName.toUpperCase()} • BOUNDARY 4`,
      bgGradient: `linear-gradient(90deg, ${leftMain} 0%, #1D4ED8 28%, #55A1BC 50%, ${rightMain} 78%, #1A1507 100%)`,
      textColor: '#FFFFFF',
      badgeBg: '#0A0A0A',
      badgeText: '#FDE047',
    };
  }
  if (normalized === 'WICKET' || normalized === 'W' || normalized === 'OUT') {
    return {
      kind: 'WICKET',
      headline: 'WICKET',
      subline: cleanCaption || `${bowlerName.toUpperCase()} STRIKES`,
      bgGradient: 'linear-gradient(90deg, #050507 0%, #7F1D1D 28%, #B91C1C 50%, #7F1D1D 72%, #050507 100%)',
      textColor: '#FFFFFF',
      badgeBg: '#050507',
      badgeText: '#FCA5A5',
    };
  }
  return {
    kind: 'EVENT',
    headline: String(type || 'LIVE').toUpperCase().slice(0, 18),
    subline: cleanCaption || `${batTeamCode} VS ${bowlTeamCode}`,
    bgGradient: `linear-gradient(90deg, ${leftMain} 0%, #000000 50%, ${rightMain} 100%)`,
    textColor: '#FFFFFF',
    badgeBg: '#E8B92C',
    badgeText: '#0A0A0A',
  };
}

/**
 * IPL 25 (`star-pulse-pro`) Main Live Scoreboard Bar.
 * Pixel-faithful 1920x123 broadcast strip matching the uploaded IPL 25 PNG:
 * - Royal Blue (#1665DA) left -> pure Black (#000000) center -> Golden Yellow (#E8B92C) right
 * - Exact glossy top & bottom metallic bevel edges
 * - Exact vertical dividers at x=561, x=986, x=1277
 * - Left team code | champagne-gold score + overs/max + innings label | 2 batters | center TOSS/TARGET/CRR block | bowler + 6 square ball boxes | right team code
 * - Supports dynamic team color overrides, batter/bowler dimmed states, and inside-bar FOUR/SIX/WICKET stretch animation
 */
export const StarPulseScoreboardBar = memo(function StarPulseScoreboardBar({
  batTeamName,
  batTeamCode,
  bowlTeamName,
  bowlTeamCode,
  leftTeamColor,
  rightTeamColor,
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

  const cleanBatCode = (batTeamCode || batTeamName || 'IND').toUpperCase().slice(0, 6);
  const cleanBowlCode = (bowlTeamCode || bowlTeamName || 'AUS').toUpperCase().slice(0, 6);
  const displayMaxOvers = maxOvers ?? 20;
  const inningsLabel = inningsNumber === 2 ? '2ND INNINGS' : '1ST INNINGS';

  // Center black band: matches IPL 25 PNG (TOSS / 0.00 before first ball, CRR in 1st inn live, TARGET in 2nd inn)
  const oversNum = Number(oversText);
  const hasBallBeenBowled = (Number.isFinite(oversNum) && oversNum > 0) || runs > 0 || wickets > 0 || balls.length > 0;
  const showTargetCenter = inningsNumber === 2 && typeof target === 'number' && target > 0;
  const centerLabel = showTargetCenter ? 'TARGET' : hasBallBeenBowled ? 'CRR' : 'TOSS';
  const centerValue = showTargetCenter ? String(target) : crr || '0.00';

  // Format bowler figures cleanly like reference: "0 - 0"
  const formattedBowlerFigs = useMemo(() => {
    const raw = String(bowlerFigs || '0-0').trim();
    if (raw.includes(' - ')) return raw;
    return raw.replace(/\s*[-/]\s*/, ' - ');
  }, [bowlerFigs]);

  // Format bowler overs: show "0" when 0.0 on fresh innings like reference, else exact overs string
  const formattedBowlerOvers = useMemo(() => {
    const raw = String(bowlerOvers || '0.0').trim();
    if (!hasBallBeenBowled && (raw === '0.0' || raw === '0')) return '0';
    return raw;
  }, [bowlerOvers, hasBallBeenBowled]);

  // Exactly 6 square ball boxes (like IPL 25 reference)
  const visibleBallSlots = useMemo(() => {
    const slotCount = 6;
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
            overflow: 'hidden',
            boxShadow: '0 8px 26px rgba(0, 0, 0, 0.5)',
            fontFamily: SP_FONT_DISPLAY,
            fontSynthesis: 'none',
            WebkitFontSmoothing: 'antialiased',
            MozOsxFontSmoothing: 'grayscale',
            WebkitTextStroke: '0px transparent',
            textShadow: 'none',
          }}
        >
          {/* Exact Top & Bottom Glossy Bevel Edges (matches IPL 25 PNG border rows) */}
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
              height: 3,
              background: colors.topInnerHighlight,
              opacity: 0.55,
              zIndex: 6,
              pointerEvents: 'none',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              bottom: 3,
              left: 0,
              right: 0,
              height: 3,
              background: colors.botInnerHighlight,
              opacity: 0.5,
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

          {/* Main Horizontal Content Layout (exact pixel coordinates matching 1920x123 PNG) */}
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
            {/* ZONE 0: Left Team Short Code (IND) */}
            <div
              style={{
                width: 186,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingLeft: 12,
                paddingRight: 8,
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: cleanBatCode.length > 4 ? 36 : 42,
                  lineHeight: 1,
                  color: colors.leftPrimaryText,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                {cleanBatCode}
              </span>
            </div>

            {/* ZONE 1: Champagne-Gold Score + Overs/Max + Innings Label (ends at x=561) */}
            <div
              style={{
                width: 375,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                paddingRight: 18,
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingLeft: 26,
                  paddingRight: 8,
                  height: 68,
                }}
              >
                <div
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 600,
                    fontSize: 68,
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

                <div
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 600,
                    fontSize: 33,
                    lineHeight: 1,
                    color: colors.leftPrimaryText,
                    letterSpacing: '0.01em',
                    whiteSpace: 'nowrap',
                    paddingTop: 2,
                  }}
                >
                  <span>{oversText}</span>
                  <span style={{ opacity: 0.92 }}>/{displayMaxOvers}</span>
                </div>
              </div>

              <div
                style={{
                  width: '100%',
                  textAlign: 'center',
                  paddingLeft: 32,
                  marginTop: 2,
                  fontFamily: SP_FONT_CONDENSED,
                  fontWeight: 600,
                  fontSize: 22,
                  lineHeight: 1,
                  color: colors.leftPrimaryText,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                {inningsLabel}
              </div>
            </div>

            {/* Vertical Divider 1 (x = 561) */}
            <div
              aria-hidden="true"
              style={{
                width: 2,
                height: 82,
                background: colors.leftDivider,
                flexShrink: 0,
              }}
            />

            {/* ZONE 2: Two Batters (x = 563 -> 986) */}
            <div
              style={{
                width: 423,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 6,
                paddingLeft: 26,
                paddingRight: 24,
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
                    height: 38,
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
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 33,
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
                    {bat.active && !bat.dimmed && (
                      <span
                        aria-hidden="true"
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: colors.scoreColor,
                          flexShrink: 0,
                        }}
                      />
                    )}
                  </div>

                  <div
                    className="tabular-nums"
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 10,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: 36,
                        lineHeight: 0.95,
                        color: colors.leftPrimaryText,
                        minWidth: 24,
                        textAlign: 'right',
                      }}
                    >
                      {bat.r}
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_CONDENSED,
                        fontWeight: 400,
                        fontSize: 27,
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

            {/* Vertical Divider 2 (x = 986) */}
            <div
              aria-hidden="true"
              style={{
                width: 2,
                height: 82,
                background: colors.leftDivider,
                flexShrink: 0,
              }}
            />

            {/* ZONE 3: Center Pure Black Band (x = 988 -> 1277) */}
            <div
              style={{
                width: 289,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                paddingLeft: 10,
                paddingRight: 10,
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: 26,
                  lineHeight: 1.05,
                  color: '#FFFFFF',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                {centerLabel}
              </span>
              <span
                className="tabular-nums"
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: 34,
                  lineHeight: 1.02,
                  color: '#FFFFFF',
                  marginTop: 2,
                  letterSpacing: '0.02em',
                  whiteSpace: 'nowrap',
                }}
              >
                {centerValue}
              </span>
            </div>

            {/* Vertical Divider 3 (x = 1277, dark gold-brown line inside yellow zone) */}
            <div
              aria-hidden="true"
              style={{
                width: 2,
                height: 82,
                background: colors.rightDivider,
                flexShrink: 0,
              }}
            />

            {/* ZONE 4: Bowler + 6 Square Ball Boxes (x = 1279 -> 1732) */}
            <div
              style={{
                width: 453,
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 7,
                paddingLeft: 26,
                paddingRight: 18,
                flexShrink: 0,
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
                    fontSize: 33,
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
                      fontSize: 35,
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
                      fontSize: 25,
                      lineHeight: 0.95,
                      color: colors.rightSecondaryText,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formattedBowlerOvers}
                  </span>
                </div>
              </div>

              {/* 6 Square Bordered Ball Boxes (Exact IPL 25 styling) */}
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
                  const isExtra = Boolean(ball.isExtra) || upper.startsWith('WD') || upper.startsWith('NB');

                  let boxBg = colors.rightFilledBallBg;
                  let boxBorder = colors.rightFilledBallBorder;
                  let boxText = colors.rightFilledBallText;

                  if (isWicket) {
                    boxBg = '#B91C1C';
                    boxBorder = '#450A0A';
                    boxText = '#FFFFFF';
                  } else if (isSix) {
                    boxBg = '#1665DA';
                    boxBorder = '#0C3C80';
                    boxText = '#FFFFFF';
                  } else if (isFour || isExtra) {
                    // Exact sky-blue box (#55A1BC) seen in the IPL 25 reference PNG
                    boxBg = '#55A1BC';
                    boxBorder = '#1C3E4D';
                    boxText = '#0A0A0A';
                  }

                  const displayLbl = upper === 'WD' ? 'WD' : ball.label;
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
                        fontSize: displayLbl.length > 2 ? 15 : displayLbl.length === 2 ? 19 : 25,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        lineHeight: 1,
                        flexShrink: 0,
                      }}
                    >
                      {displayLbl}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ZONE 5: Right Team Short Code (AUS) */}
            <div
              style={{
                flex: 1,
                minWidth: 0,
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingLeft: 8,
                paddingRight: 18,
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_DISPLAY,
                  fontWeight: 600,
                  fontSize: cleanBowlCode.length > 4 ? 36 : 42,
                  lineHeight: 1,
                  color: colors.rightPrimaryText,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                {cleanBowlCode}
              </span>
            </div>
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
                    'repeating-linear-gradient(-35deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 14px, transparent 14px, transparent 32px)',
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
                    'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.24) 50%, rgba(255,255,255,0) 100%)',
                  pointerEvents: 'none',
                }}
              />
              <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 14 }}>
                <span
                  style={{
                    background: stretchEvent.badgeBg,
                    color: stretchEvent.badgeText,
                    padding: '6px 18px',
                    borderRadius: 4,
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 600,
                    fontSize: 22,
                    letterSpacing: '0.08em',
                    whiteSpace: 'nowrap',
                    border: `1.5px solid ${hexWithAlpha('#FFFFFF', 0.25)}`,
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
                    fontSize: 68,
                    lineHeight: 0.9,
                    color: stretchEvent.textColor,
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
