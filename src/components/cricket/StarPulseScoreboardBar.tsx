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
  GOLD_BORDER_COLOR,
  GOLD_GRADIENT,
  SP_CONSTANTS,
  SP_FONT_CONDENSED,
  SP_FONT_DISPLAY,
  STAR_EVENT_LIVE_LOGO,
  type StarPulseColorVariant,
  getBroadcastBallVisual,
  hexWithAlpha,
  resolveStarPulsePalette,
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
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  balls?: ProScoreboardBallDot[];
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

const BASE_WIDTH = 1380;
const BAR_HEIGHT = 76;

interface StretchEventSpec {
  kind: 'FOUR' | 'SIX' | 'WICKET' | 'EVENT';
  headline: string;
  subline: string;
  badge: string;
  bgGradient: string;
  edgeColor: string;
  badgeBg: string;
  badgeText: string;
  textColor: string;
}

function resolveStretchEvent(
  type: string,
  batTeamCode: string,
  bowlTeamCode: string,
  strikerName: string,
  bowlerName: string,
  leftBase: string,
  rightBase: string,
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
      badge: `${batTeamCode} • 6`,
      bgGradient: `linear-gradient(90deg, ${leftBase} 0%, ${SP_CONSTANTS.goldDeep} 24%, #FFF3B0 50%, ${SP_CONSTANTS.goldDeep} 76%, ${rightBase} 100%)`,
      edgeColor: '#FFF3B0',
      badgeBg: '#050A14',
      badgeText: SP_CONSTANTS.goldLight,
      textColor: '#050A14',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      kind: 'FOUR',
      headline: 'FOUR',
      subline: cleanCaption || `${strikerName.toUpperCase()} • CRISP BOUNDARY 4`,
      badge: `${batTeamCode} • 4`,
      bgGradient: `linear-gradient(90deg, ${leftBase} 0%, #F5C542 28%, #FFFFFF 50%, #F5C542 72%, ${leftBase} 100%)`,
      edgeColor: '#FFFFFF',
      badgeBg: '#050A14',
      badgeText: '#FFE066',
      textColor: '#050A14',
    };
  }
  if (normalized === 'WICKET' || normalized === 'W' || normalized === 'OUT') {
    return {
      kind: 'WICKET',
      headline: 'WICKET',
      subline: cleanCaption || `${bowlerName.toUpperCase()} STRIKES`,
      badge: `${bowlTeamCode} • OUT`,
      bgGradient: `linear-gradient(90deg, ${SP_CONSTANTS.wicketMaroon} 0%, #B91C1C 30%, #FFFFFF 50%, #B91C1C 70%, ${SP_CONSTANTS.wicketMaroon} 100%)`,
      edgeColor: '#FECDD3',
      badgeBg: '#FFFFFF',
      badgeText: SP_CONSTANTS.wicketMaroon,
      textColor: '#050A14',
    };
  }
  return {
    kind: 'EVENT',
    headline: String(type || 'LIVE').toUpperCase().slice(0, 18),
    subline: cleanCaption || `${batTeamCode} VS ${bowlTeamCode}`,
    badge: 'STAR EVENT LIVE',
    bgGradient: `linear-gradient(90deg, ${leftBase} 0%, #050A14 50%, ${rightBase} 100%)`,
    edgeColor: SP_CONSTANTS.goldMid,
    badgeBg: SP_CONSTANTS.goldMid,
    badgeText: '#050A14',
    textColor: '#FFFFFF',
  };
}

function CircularLogoFrame({
  logoUrl,
  fallbackCode,
  ringColor,
  innerBg,
  glowColor,
  isPulsing,
  isWicket,
  size = 82,
}: {
  logoUrl?: string;
  fallbackCode: string;
  ringColor: string;
  innerBg: string;
  glowColor: string;
  isPulsing?: boolean;
  isWicket?: boolean;
  size?: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const showImg = Boolean(logoUrl && logoUrl.trim() && !imgFailed);

  return (
    <div
      className={`sep-anim-logo-zoom ${isWicket ? 'sep-anim-wicket-pulse' : isPulsing ? 'sep-anim-ring-pulse' : ''}`}
      style={{
        width: size,
        height: size,
        borderRadius: '9999px',
        padding: 3.5,
        background: `linear-gradient(135deg, #FFF3B0 0%, ${GOLD_BORDER_COLOR} 38%, ${ringColor} 72%, #FFF3B0 100%)`,
        boxShadow: `0 6px 22px rgba(0, 0, 0, 0.62), 0 0 18px ${glowColor}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        position: 'relative',
        zIndex: 8,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: '9999px',
          background: showImg ? '#FFFFFF' : innerBg,
          border: '2px solid rgba(255,255,255,0.92)',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {showImg ? (
          <img
            src={logoUrl}
            alt={fallbackCode}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            style={{
              width: '88%',
              height: '88%',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        ) : (
          <span
            style={{
              fontFamily: SP_FONT_DISPLAY,
              fontWeight: 900,
              fontSize: fallbackCode.length > 3 ? 17 : 22,
              letterSpacing: '0.04em',
              color: '#FFFFFF',
              textShadow: '0 2px 6px rgba(0,0,0,0.5)',
              lineHeight: 1,
            }}
          >
            {fallbackCode.slice(0, 4).toUpperCase()}
          </span>
        )}
      </div>
    </div>
  );
}

function VerticalDivider({ accent }: { accent?: string }) {
  return (
    <div
      aria-hidden="true"
      style={{
        width: 2,
        height: 48,
        borderRadius: 999,
        flexShrink: 0,
        background: `linear-gradient(180deg, rgba(245,197,66,0) 0%, ${accent || SP_CONSTANTS.goldMid} 30%, #FFFFFF 52%, ${accent || SP_CONSTANTS.goldMid} 74%, rgba(245,197,66,0) 100%)`,
        opacity: 0.85,
      }}
    />
  );
}

/**
 * Star Event Pulse Pro (#1) — 1920x1080 transparent live cricket scoreboard bar.
 * Dynamically recolors left wing (Team A) and right wing (Team B) from actual match team colors,
 * keeping Dark Navy (#050A14) center & Metallic Broadcast Gold (#F5C542 / #EAB308) accents.
 * Signature animation: FOUR / SIX / WICKET stretches horizontally inside the bar.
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
  isPowerplay = false,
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
  colorVariant = 'blue-pink',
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

  const palette = useMemo(
    () => resolveStarPulsePalette(leftTeamColor, rightTeamColor, colorVariant),
    [leftTeamColor, rightTeamColor, colorVariant]
  );

  const cleanBrandTitle = (brandTitle || 'STAR EVENT LIVE').toUpperCase();
  const cleanTournament = (tournamentName || tickerTitle || cleanBrandTitle).toUpperCase();
  const cleanBatCode = (batTeamCode || batTeamName || 'BAT').toUpperCase().slice(0, 5);
  const cleanBowlCode = (bowlTeamCode || bowlTeamName || 'BWL').toUpperCase().slice(0, 5);

  const displayBalls = useMemo(() => balls.slice(-6), [balls]);
  const emptySlotCount = Math.max(0, 6 - displayBalls.length);

  const stretchEvent = useMemo(() => {
    if (!activeEvent?.type) return null;
    const strikerName = strikerIndex === 2 ? batter2Name : batter1Name;
    return resolveStretchEvent(
      activeEvent.type,
      cleanBatCode,
      cleanBowlCode,
      strikerName || 'BATTER',
      bowlerName || 'BOWLER',
      palette.leftBase,
      palette.rightBase,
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
    palette.leftBase,
    palette.rightBase,
  ]);

  const eventAnimKey = activeEvent ? `${activeEvent.id}-${activeEvent.type}` : 'none';

  const topLeftInfo = useMemo(() => {
    if (inningsNumber === 2 && rrr && Number(rrr) > 0) {
      return `CRR ${crr || '0.00'} • RRR ${rrr}`;
    }
    return `CRR ${crr || '0.00'}`;
  }, [inningsNumber, crr, rrr]);

  const topRightInfo = useMemo(() => {
    if (tossText && tossText.trim()) {
      return tossText.toUpperCase();
    }
    return `INN ${inningsNumber}`;
  }, [tossText, inningsNumber]);

  const bottomBannerContent = useMemo(() => {
    if (patiBanner) {
      return `${patiBanner.badge ? `${patiBanner.badge} · ` : ''}${patiBanner.headline}${patiBanner.subline ? ` — ${patiBanner.subline}` : ''}`;
    }
    if (winnerInfo?.headline) {
      return `${winnerInfo.badge ? `${winnerInfo.badge} · ` : ''}${winnerInfo.headline}${winnerInfo.summaryLine ? ` — ${winnerInfo.summaryLine}` : ''}`;
    }
    if (bottomNeed?.runsValue && bottomNeed?.ballsValue) {
      return `${bottomNeed.middleTop} ${bottomNeed.runsValue} ${bottomNeed.middleBottom} ${bottomNeed.ballsValue} ${bottomNeed.rightLabel}`.toUpperCase();
    }
    if (inningsNumber === 2 && needRuns && needRuns > 0 && needBalls && needBalls > 0) {
      return `${cleanBatCode} NEED ${needRuns} RUNS FROM ${needBalls} BALLS`;
    }
    return `${cleanTournament} • ${cleanBrandTitle}`;
  }, [
    patiBanner,
    winnerInfo,
    bottomNeed,
    inningsNumber,
    needRuns,
    needBalls,
    cleanBatCode,
    cleanTournament,
    cleanBrandTitle,
  ]);

  const totalStageHeight = compact ? 114 : 122;

  return (
    <div
      ref={wrapperRef}
      style={{
        width: '100%',
        height: Math.round(totalStageHeight * scale),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        overflow: 'visible',
        position: 'relative',
      }}
    >
      <div
        className="sep-anim-strip-in"
        style={{
          width: BASE_WIDTH,
          height: totalStageHeight,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        {/* Top Slim Broadcast Info Hood */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: BASE_WIDTH - 160,
            height: 22,
            marginBottom: -4,
            zIndex: 6,
            padding: '0 8px',
          }}
        >
          <div
            style={{
              background: `linear-gradient(90deg, ${palette.leftDark} 0%, ${palette.center} 55%, ${palette.rightDark} 100%)`,
              border: `1.5px solid ${GOLD_BORDER_COLOR}`,
              borderBottom: 'none',
              borderRadius: '10px 10px 0 0',
              padding: '2px 16px 3px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              boxShadow: '0 -4px 12px rgba(0,0,0,0.45)',
            }}
          >
            <span
              className="tabular-nums"
              style={{
                fontFamily: SP_FONT_CONDENSED,
                fontWeight: 800,
                fontSize: 12,
                letterSpacing: '0.09em',
                color: SP_CONSTANTS.goldLight,
                whiteSpace: 'nowrap',
              }}
            >
              {topLeftInfo}
            </span>
            <span style={{ width: 1, height: 11, background: 'rgba(245,197,66,0.45)' }} />
            <span
              style={{
                fontFamily: SP_FONT_CONDENSED,
                fontWeight: 700,
                fontSize: 11.5,
                letterSpacing: '0.07em',
                color: '#FFFFFF',
                whiteSpace: 'nowrap',
              }}
            >
              {topRightInfo}
            </span>
          </div>

          <div
            style={{
              background: GOLD_GRADIENT,
              border: '1.5px solid #FFF3B0',
              borderBottom: 'none',
              borderRadius: '10px 10px 0 0',
              padding: '2px 14px 3px',
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              boxShadow: '0 -4px 12px rgba(0,0,0,0.38)',
            }}
          >
            <img
              src={STAR_EVENT_LIVE_LOGO}
              alt="Star Event Live"
              referrerPolicy="no-referrer"
              style={{ width: 14, height: 14, objectFit: 'contain', display: 'block' }}
            />
            <span
              style={{
                fontFamily: SP_FONT_DISPLAY,
                fontWeight: 900,
                fontSize: 11,
                letterSpacing: '0.12em',
                color: '#050A14',
                whiteSpace: 'nowrap',
              }}
            >
              {cleanBrandTitle}
            </span>
          </div>
        </div>

        {/* Main Full-Width Live Scoreboard Strip */}
        <div
          style={{
            position: 'relative',
            width: BASE_WIDTH,
            height: BAR_HEIGHT,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Left Circular Team A Logo Frame */}
          <CircularLogoFrame
            logoUrl={showTeamLogo ? batTeamLogo : undefined}
            fallbackCode={cleanBatCode}
            ringColor={palette.leftLight}
            innerBg={palette.leftBg}
            glowColor={palette.leftGlow}
            isPulsing={Boolean(stretchEvent && (stretchEvent.kind === 'FOUR' || stretchEvent.kind === 'SIX'))}
            isWicket={Boolean(stretchEvent && stretchEvent.kind === 'WICKET')}
            size={82}
          />

          {/* Central Dynamic Team A → Dark Navy → Team B Bar */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              height: BAR_HEIGHT - 6,
              marginLeft: -22,
              marginRight: -22,
              borderRadius: 14,
              background: palette.stripBg,
              borderTop: `2.5px solid ${GOLD_BORDER_COLOR}`,
              borderBottom: `2.5px solid ${GOLD_BORDER_COLOR}`,
              borderLeft: '2px solid rgba(255,255,255,0.65)',
              borderRight: '2px solid rgba(255,255,255,0.65)',
              boxShadow: `0 12px 32px rgba(0,0,0,0.65), 0 0 26px ${hexWithAlpha(palette.leftBase, 0.32)}, inset 0 1px 0 rgba(255,255,255,0.35)`,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingLeft: 32,
              paddingRight: 32,
              gap: 12,
              zIndex: 3,
            }}
          >
            {/* Subtle top glass gloss */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: '0 0 54% 0',
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.02) 100%)',
                pointerEvents: 'none',
              }}
            />

            {/* Diagonal sheen sweep every 7 seconds */}
            <div
              aria-hidden="true"
              className="sep-anim-sheen-7s"
              style={{
                position: 'absolute',
                top: -12,
                bottom: -12,
                left: 0,
                width: '22%',
                background:
                  'linear-gradient(90deg, rgba(255,243,176,0) 0%, rgba(255,243,176,0.55) 50%, rgba(255,243,176,0) 100%)',
                pointerEvents: 'none',
                zIndex: 1,
              }}
            />

            {/* Zone 1: Team A Code + Gold Score + Powerplay (P) + Overs */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                minWidth: 235,
                maxWidth: 270,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <div style={{ minWidth: 66, maxWidth: 92 }}>
                <div
                  style={{
                    fontFamily: SP_FONT_DISPLAY,
                    fontWeight: 900,
                    fontSize: 22,
                    lineHeight: 0.98,
                    color: palette.leftText,
                    letterSpacing: '0.03em',
                    textShadow: palette.isLightLeft ? 'none' : '0 2px 5px rgba(0,0,0,0.6)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {cleanBatCode}
                </div>
                <div
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 700,
                    fontSize: 11.5,
                    lineHeight: 1.15,
                    color: palette.isLightLeft ? '#1E293B' : 'rgba(255,255,255,0.88)',
                    letterSpacing: '0.06em',
                    marginTop: 2,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  VS {cleanBowlCode}
                </div>
              </div>

              {/* Metallic Gold Score Panel */}
              <div
                style={{
                  background: 'linear-gradient(180deg, rgba(5,10,20,0.92) 0%, rgba(10,18,34,0.96) 100%)',
                  border: `2px solid ${GOLD_BORDER_COLOR}`,
                  borderRadius: 9,
                  padding: '3px 12px',
                  minWidth: 132,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.5)',
                }}
              >
                <div
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 900,
                    fontSize: 33,
                    lineHeight: 0.92,
                    color: SP_CONSTANTS.goldLight,
                    textShadow: '0 2px 8px rgba(245,197,66,0.35)',
                    display: 'flex',
                    alignItems: 'baseline',
                  }}
                >
                  <RollingScoreText value={`${runs}-${wickets}`} />
                </div>
                <div
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 800,
                    fontSize: 12,
                    lineHeight: 1.05,
                    color: '#FFFFFF',
                    marginTop: 2,
                    letterSpacing: '0.06em',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  {isPowerplay && (
                    <span
                      style={{
                        background: GOLD_GRADIENT,
                        color: '#050A14',
                        padding: '0 4px',
                        borderRadius: 3,
                        fontSize: 10,
                        fontWeight: 900,
                        lineHeight: 1.25,
                      }}
                    >
                      P
                    </span>
                  )}
                  <span>
                    {oversText}
                    {maxOvers ? ` / ${maxOvers} OV` : ' OV'}
                  </span>
                </div>
              </div>
            </div>

            <VerticalDivider />

            {/* Zone 2: Batters Pair with Striker Arrow ➤ */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 4,
                minWidth: 235,
                maxWidth: 280,
                flex: 1,
                position: 'relative',
                zIndex: 2,
              }}
            >
              {[
                { name: batter1Name, r: batter1Runs, b: batter1Balls, active: strikerIndex === 1 },
                { name: batter2Name, r: batter2Runs, b: batter2Balls, active: strikerIndex === 2 },
              ].map((bat, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '1px 7px',
                    borderRadius: 5,
                    background: bat.active ? 'rgba(245,197,66,0.16)' : 'transparent',
                    transition: 'background 220ms ease',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 14,
                        fontSize: 11,
                        fontWeight: 900,
                        color: bat.active ? SP_CONSTANTS.goldLight : 'transparent',
                        lineHeight: 1,
                        flexShrink: 0,
                        transition: 'color 220ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                        transform: bat.active ? 'translateX(0)' : 'translateX(-4px)',
                      }}
                    >
                      ➤
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_CONDENSED,
                        fontWeight: bat.active ? 900 : 700,
                        fontSize: 18,
                        lineHeight: 1.05,
                        letterSpacing: '0.03em',
                        color: bat.active ? '#FFFFFF' : 'rgba(255,255,255,0.78)',
                        textTransform: 'uppercase',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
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
                      gap: 3,
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: SP_FONT_CONDENSED,
                        fontWeight: 900,
                        fontSize: 20,
                        lineHeight: 1,
                        color: bat.active ? SP_CONSTANTS.goldLight : '#FFFFFF',
                      }}
                    >
                      {bat.r}
                    </span>
                    <span
                      style={{
                        fontFamily: SP_FONT_CONDENSED,
                        fontWeight: 700,
                        fontSize: 13,
                        lineHeight: 1,
                        color: 'rgba(255,255,255,0.74)',
                      }}
                    >
                      ({bat.b})
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <VerticalDivider />

            {/* Zone 3: Center Target Badge or Star Event Live Crest */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 96,
                position: 'relative',
                zIndex: 2,
              }}
            >
              {inningsNumber === 2 && target && target > 0 ? (
                <div
                  style={{
                    background: GOLD_GRADIENT,
                    border: '1.5px solid #FFF3B0',
                    borderRadius: 8,
                    padding: '3px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 14px rgba(245,197,66,0.35)',
                  }}
                >
                  <span
                    style={{
                      fontFamily: SP_FONT_CONDENSED,
                      fontWeight: 800,
                      fontSize: 10.5,
                      letterSpacing: '0.12em',
                      color: '#050A14',
                      lineHeight: 1,
                    }}
                  >
                    TARGET
                  </span>
                  <span
                    className="tabular-nums"
                    style={{
                      fontFamily: SP_FONT_CONDENSED,
                      fontWeight: 900,
                      fontSize: 27,
                      lineHeight: 0.94,
                      color: '#050A14',
                    }}
                  >
                    {target}
                  </span>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '9999px',
                      background: '#FFFFFF',
                      border: `2px solid ${GOLD_BORDER_COLOR}`,
                      boxShadow: '0 0 14px rgba(245,197,66,0.45)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    <img
                      src={STAR_EVENT_LIVE_LOGO}
                      alt="Star Event Live"
                      referrerPolicy="no-referrer"
                      style={{ width: '88%', height: '88%', objectFit: 'contain', display: 'block' }}
                    />
                  </div>
                  <span
                    style={{
                      fontFamily: SP_FONT_CONDENSED,
                      fontWeight: 900,
                      fontSize: 9.5,
                      letterSpacing: '0.12em',
                      color: SP_CONSTANTS.goldLight,
                      marginTop: 2,
                      lineHeight: 1,
                    }}
                  >
                    LIVE
                  </span>
                </>
              )}
            </div>

            <VerticalDivider />

            {/* Zone 4: Bowler Panel */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                minWidth: 175,
                maxWidth: 215,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 800,
                    fontSize: 11,
                    letterSpacing: '0.11em',
                    color: SP_CONSTANTS.goldLight,
                    textTransform: 'uppercase',
                  }}
                >
                  BOWLER
                </span>
                <span
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 800,
                    fontSize: 12.5,
                    color: palette.isLightRight ? '#0A1222' : 'rgba(255,255,255,0.88)',
                  }}
                >
                  {bowlerOvers || '0.0'} OV
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginTop: 1,
                }}
              >
                <span
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 900,
                    fontSize: 19,
                    lineHeight: 1.05,
                    letterSpacing: '0.03em',
                    color: palette.rightText,
                    textTransform: 'uppercase',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    textShadow: palette.isLightRight ? 'none' : '0 2px 4px rgba(0,0,0,0.45)',
                  }}
                >
                  {bowlerName || 'BOWLER'}
                </span>
                <span
                  className="tabular-nums"
                  style={{
                    fontFamily: SP_FONT_CONDENSED,
                    fontWeight: 900,
                    fontSize: 22,
                    lineHeight: 1,
                    color: SP_CONSTANTS.goldLight,
                    flexShrink: 0,
                  }}
                >
                  {bowlerFigs || '0-0'}
                </span>
              </div>
            </div>

            <VerticalDivider />

            {/* Zone 5: 6 Dynamic Ball-by-Ball Boxes (Maroon W, White+Green Dot, Gold 4, Blue/Gold 6) */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                minWidth: 210,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <span
                style={{
                  fontFamily: SP_FONT_CONDENSED,
                  fontWeight: 800,
                  fontSize: 10,
                  letterSpacing: '0.14em',
                  color: palette.rightText,
                  lineHeight: 1,
                  textShadow: palette.isLightRight ? 'none' : '0 1px 3px rgba(0,0,0,0.45)',
                }}
              >
                THIS OVER
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5.5 }}>
                {displayBalls.map((ball, idx) => {
                  const box = getBroadcastBallVisual(ball, palette.leftBase);
                  return (
                    <div
                      key={ball.id || `${ball.label}-${idx}`}
                      className={`sep-anim-ball-pop tabular-nums ${box.isWicket ? 'sep-anim-wicket-pulse' : ''}`}
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 6,
                        background: box.bg,
                        border: `1.5px solid ${box.border}`,
                        boxShadow: box.glow || '0 2px 6px rgba(0,0,0,0.38)',
                        color: box.color,
                        fontFamily: SP_FONT_CONDENSED,
                        fontWeight: 900,
                        fontSize: ball.label.length > 2 ? 10 : ball.label.length > 1 ? 12 : 17,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        lineHeight: 1,
                      }}
                    >
                      {box.isDot ? (
                        <span
                          aria-label="Dot ball"
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '9999px',
                            background: SP_CONSTANTS.dotGreen,
                            display: 'block',
                          }}
                        />
                      ) : (
                        ball.label
                      )}
                    </div>
                  );
                })}
                {Array.from({ length: emptySlotCount }).map((_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 6,
                      background: 'rgba(255, 255, 255, 0.14)',
                      border: '1.5px dashed rgba(255, 255, 255, 0.45)',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Signature Stretch FOUR / SIX / WICKET Overlay Inside the Scoreboard Bar */}
            {stretchEvent && (
              <div
                key={eventAnimKey}
                className="sep-anim-stretch-curtain"
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 20,
                  background: stretchEvent.bgGradient,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 44px',
                  overflow: 'hidden',
                  borderRadius: 11,
                }}
              >
                <div
                  aria-hidden="true"
                  className="sep-anim-stripes"
                  style={{
                    position: 'absolute',
                    inset: -24,
                    background:
                      'repeating-linear-gradient(-35deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 12px, transparent 12px, transparent 28px)',
                    pointerEvents: 'none',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="sep-anim-sheen"
                  style={{
                    position: 'absolute',
                    top: -10,
                    bottom: -10,
                    left: 0,
                    width: '28%',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.75) 50%, rgba(255,255,255,0) 100%)',
                    pointerEvents: 'none',
                  }}
                />

                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '9999px',
                      background: '#FFFFFF',
                      border: `2px solid ${stretchEvent.edgeColor}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      boxShadow: '0 3px 10px rgba(0,0,0,0.38)',
                    }}
                  >
                    <img
                      src={STAR_EVENT_LIVE_LOGO}
                      alt="Star Event Live"
                      referrerPolicy="no-referrer"
                      style={{ width: '88%', height: '88%', objectFit: 'contain' }}
                    />
                  </div>
                  <span
                    style={{
                      background: stretchEvent.badgeBg,
                      color: stretchEvent.badgeText,
                      padding: '4px 12px',
                      borderRadius: 6,
                      fontFamily: SP_FONT_CONDENSED,
                      fontWeight: 900,
                      fontSize: 15,
                      letterSpacing: '0.09em',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.32)',
                    }}
                  >
                    {stretchEvent.badge}
                  </span>
                </div>

                <div
                  className="sep-anim-stretch-text"
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                  }}
                >
                  <span
                    style={{
                      fontFamily: SP_FONT_DISPLAY,
                      fontWeight: 900,
                      fontSize: 44,
                      lineHeight: 0.9,
                      color: stretchEvent.textColor,
                      textShadow:
                        stretchEvent.textColor === '#050A14'
                          ? '0 2px 0 rgba(255,255,255,0.72)'
                          : '0 3px 10px rgba(0,0,0,0.48)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {stretchEvent.headline}
                  </span>
                </div>

                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    textAlign: 'right',
                    maxWidth: 340,
                  }}
                >
                  <div
                    style={{
                      fontFamily: SP_FONT_CONDENSED,
                      fontWeight: 900,
                      fontSize: 16,
                      letterSpacing: '0.06em',
                      color: '#FFFFFF',
                      textShadow: '0 2px 6px rgba(0,0,0,0.55)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {stretchEvent.subline}
                  </div>
                  <div
                    style={{
                      fontFamily: SP_FONT_CONDENSED,
                      fontWeight: 800,
                      fontSize: 11,
                      letterSpacing: '0.12em',
                      color: '#FFF3B0',
                    }}
                  >
                    {cleanBrandTitle}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Circular Team B / Brand Logo Frame */}
          <CircularLogoFrame
            logoUrl={showTeamLogo && bowlTeamLogo ? bowlTeamLogo : STAR_EVENT_LIVE_LOGO}
            fallbackCode={cleanBowlCode}
            ringColor={palette.rightLight}
            innerBg={palette.rightBg}
            glowColor={palette.rightGlow}
            isPulsing={Boolean(stretchEvent && stretchEvent.kind === 'FOUR')}
            isWicket={Boolean(stretchEvent && stretchEvent.kind === 'WICKET')}
            size={82}
          />
        </div>

        {/* Bottom Dynamic Target / Tournament Ticker */}
        <div
          style={{
            marginTop: -4,
            zIndex: 5,
            maxWidth: BASE_WIDTH - 240,
            padding: '2px 26px 3px',
            borderRadius: '0 0 11px 11px',
            background: `linear-gradient(90deg, ${palette.leftDark} 0%, ${palette.center} 50%, ${palette.rightDark} 100%)`,
            border: `1.5px solid ${GOLD_BORDER_COLOR}`,
            borderTop: 'none',
            boxShadow: '0 6px 18px rgba(0,0,0,0.52)',
          }}
        >
          <span
            style={{
              fontFamily: SP_FONT_CONDENSED,
              fontWeight: 800,
              fontSize: 13.5,
              letterSpacing: '0.1em',
              color: '#FFFFFF',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              display: 'block',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {bottomBannerContent}
          </span>
        </div>
      </div>
    </div>
  );
});
