import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import type {
  ScoreboardBottomNeedInfo,
  ScoreboardPatiBanner,
  TataIplEventBanner,
  TataIplWinnerInfo,
} from './TataIplScoreboardBar';

export const STAR_EVENT_LIVE_LOGO = '/assets/aistudio/STAR_EVENT_2.0_LOGO_PNG_0ff1b333.png';

export type StarPulseColorVariant = 'orange-white' | 'blue-pink';

export interface StarPulseScoreboardBarProps {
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

const BASE_WIDTH = 1256;
const BAR_HEIGHT = 76;
const FONT_CONDENSED = "'Roboto Condensed', 'Oswald', 'Montserrat', system-ui, sans-serif";
const FONT_DISPLAY = "'Montserrat', 'Plus Jakarta Sans', system-ui, sans-serif";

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
      bgGradient:
        'linear-gradient(90deg, #C2410C 0%, #FF6B00 22%, #FFFFFF 50%, #FF6B00 78%, #C2410C 100%)',
      edgeColor: '#FFFFFF',
      badgeBg: '#0F172A',
      badgeText: '#FFFFFF',
      textColor: '#0F172A',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      kind: 'FOUR',
      headline: 'FOUR',
      subline: cleanCaption || `${strikerName.toUpperCase()} • CRISP BOUNDARY 4`,
      badge: `${batTeamCode} • 4`,
      bgGradient:
        'linear-gradient(90deg, #EA580C 0%, #FF8A00 28%, #FFF7ED 50%, #FF8A00 72%, #EA580C 100%)',
      edgeColor: '#FFFFFF',
      badgeBg: '#0F172A',
      badgeText: '#FFEDD5',
      textColor: '#0F172A',
    };
  }
  if (normalized === 'WICKET' || normalized === 'W' || normalized === 'OUT') {
    return {
      kind: 'WICKET',
      headline: 'WICKET',
      subline: cleanCaption || `${bowlerName.toUpperCase()} STRIKES`,
      badge: `${bowlTeamCode} • OUT`,
      bgGradient:
        'linear-gradient(90deg, #7F1D1D 0%, #DC2626 30%, #FFFFFF 50%, #DC2626 70%, #7F1D1D 100%)',
      edgeColor: '#FEE2E2',
      badgeBg: '#FFFFFF',
      badgeText: '#991B1B',
      textColor: '#0F172A',
    };
  }
  return {
    kind: 'EVENT',
    headline: String(type || 'LIVE').toUpperCase().slice(0, 18),
    subline: cleanCaption || `${batTeamCode} VS ${bowlTeamCode}`,
    badge: 'STAR EVENT LIVE',
    bgGradient:
      'linear-gradient(90deg, #EA580C 0%, #FF6B00 35%, #111827 50%, #FF6B00 65%, #EA580C 100%)',
    edgeColor: '#FFFFFF',
    badgeBg: '#FFFFFF',
    badgeText: '#C2410C',
    textColor: '#FFFFFF',
  };
}

function getBallBoxStyle(ball: ProScoreboardBallDot): {
  bg: string;
  border: string;
  color: string;
  glow?: string;
} {
  if (ball.isWicket) {
    return {
      bg: 'linear-gradient(180deg, #EF4444 0%, #991B1B 100%)',
      border: '#FEE2E2',
      color: '#FFFFFF',
      glow: '0 0 10px rgba(239, 68, 68, 0.55)',
    };
  }
  if (ball.isBoundary6) {
    return {
      bg: 'linear-gradient(180deg, #FFFFFF 0%, #FFEDD5 55%, #FDBA74 100%)',
      border: '#FFFFFF',
      color: '#C2410C',
      glow: '0 0 12px rgba(255, 255, 255, 0.72)',
    };
  }
  if (ball.isBoundary4) {
    return {
      bg: 'linear-gradient(180deg, #FF8A00 0%, #EA580C 100%)',
      border: '#FFF7ED',
      color: '#FFFFFF',
      glow: '0 0 10px rgba(255, 138, 0, 0.6)',
    };
  }
  if (ball.isExtra) {
    return {
      bg: 'linear-gradient(180deg, #FACC15 0%, #CA8A04 100%)',
      border: '#FEF9C3',
      color: '#0F172A',
    };
  }
  if (ball.label === '0' || ball.label === '.') {
    return {
      bg: 'rgba(15, 23, 42, 0.85)',
      border: 'rgba(255, 255, 255, 0.45)',
      color: 'rgba(255, 255, 255, 0.85)',
    };
  }
  return {
    bg: 'rgba(255, 255, 255, 0.94)',
    border: '#FFFFFF',
    color: '#0F172A',
  };
}

function CircularLogoFrame({
  logoUrl,
  fallbackCode,
  ringColor,
  innerBg,
  glowColor,
  isPulsing,
  size = 76,
}: {
  logoUrl?: string;
  fallbackCode: string;
  ringColor: string;
  innerBg: string;
  glowColor: string;
  isPulsing?: boolean;
  size?: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const showImg = Boolean(logoUrl && logoUrl.trim() && !imgFailed);

  return (
    <div
      className={isPulsing ? 'sep-anim-ring-pulse' : ''}
      style={{
        width: size,
        height: size,
        borderRadius: '9999px',
        padding: 3,
        background: `linear-gradient(135deg, #FFFFFF 0%, ${ringColor} 55%, #FFFFFF 100%)`,
        boxShadow: `0 6px 20px rgba(0, 0, 0, 0.52), 0 0 18px ${glowColor}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        position: 'relative',
        zIndex: 6,
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: '9999px',
          background: showImg ? '#FFFFFF' : innerBg,
          border: '2px solid rgba(255,255,255,0.9)',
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
            onError={() => setImgFailed(true)}
            style={{
              width: '90%',
              height: '90%',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        ) : (
          <span
            style={{
              fontFamily: FONT_DISPLAY,
              fontWeight: 900,
              fontSize: fallbackCode.length > 3 ? 17 : 21,
              letterSpacing: '0.04em',
              color: '#FFFFFF',
              textShadow: '0 2px 6px rgba(0,0,0,0.45)',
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

function VerticalDivider({ accent }: { accent: string }) {
  return (
    <div
      aria-hidden="true"
      style={{
        width: 2,
        height: 48,
        borderRadius: 999,
        flexShrink: 0,
        background: `linear-gradient(180deg, rgba(255,255,255,0) 0%, #FFFFFF 28%, ${accent} 55%, #FFFFFF 76%, rgba(255,255,255,0) 100%)`,
        opacity: 0.9,
      }}
    />
  );
}

/**
 * Star Event Pulse Pro — 1920x1080 transparent broadcast cricket scoreboard overlay.
 * Default palette: Orange & White (high-contrast broadcast finish with Star Event Live logo & name).
 * Also supports 'blue-pink' gradient variant (Blue -> Black -> Pink).
 * Signature animation: FOUR / SIX / WICKET stretches horizontally inside the scoreboard bar.
 */
export const StarPulseScoreboardBar = memo(function StarPulseScoreboardBar({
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
  colorVariant = 'orange-white',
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

  // Theme colors: default Orange & White, optional Blue -> Black -> Pink
  const palette = useMemo(() => {
    if (colorVariant === 'blue-pink') {
      return {
        barBg:
          'linear-gradient(90deg, #1D4ED8 0%, #0F172A 28%, #05050A 50%, #1F091A 72%, #DB2777 100%)',
        outerBorder: 'rgba(255, 255, 255, 0.92)',
        leftAccent: '#60A5FA',
        rightAccent: '#F472B6',
        dividerAccent: '#F472B6',
        glow: 'rgba(219, 39, 119, 0.45)',
        scoreBg: 'linear-gradient(180deg, #FFFFFF 0%, #E0E7FF 100%)',
        scoreText: '#0F172A',
        strikerDot: '#F472B6',
        pillBg: 'linear-gradient(90deg, #1E3A8A 0%, #09090B 50%, #9D174D 100%)',
        leftCircleInner: 'linear-gradient(135deg, #2563EB 0%, #1E3A8A 100%)',
        rightCircleInner: 'linear-gradient(135deg, #EC4899 0%, #9D174D 100%)',
        leftGlow: 'rgba(59, 130, 246, 0.55)',
        rightGlow: 'rgba(236, 72, 153, 0.55)',
      };
    }
    // Default: Orange & White (Star Event Live signature look)
    return {
      barBg:
        'linear-gradient(90deg, #EA580C 0%, #FF6B00 18%, #16181F 34%, #0B0D14 50%, #16181F 66%, #FF6B00 82%, #EA580C 100%)',
      outerBorder: 'rgba(255, 255, 255, 0.95)',
      leftAccent: '#FF8A00',
      rightAccent: '#FFFFFF',
      dividerAccent: '#FF7A1A',
      glow: 'rgba(255, 107, 0, 0.48)',
      scoreBg: 'linear-gradient(180deg, #FFFFFF 0%, #FFF1E6 100%)',
      scoreText: '#0F172A',
      strikerDot: '#FF7A00',
      pillBg: 'linear-gradient(90deg, #C2410C 0%, #0F172A 28%, #0B0D14 72%, #C2410C 100%)',
      leftCircleInner: 'linear-gradient(135deg, #FF7A00 0%, #C2410C 100%)',
      rightCircleInner: 'linear-gradient(135deg, #FF8A00 0%, #EA580C 100%)',
      leftGlow: 'rgba(255, 107, 0, 0.6)',
      rightGlow: 'rgba(255, 107, 0, 0.55)',
    };
  }, [colorVariant]);

  const cleanBrandTitle = (brandTitle || 'STAR EVENT LIVE').toUpperCase();
  const cleanTournament = (tournamentName || tickerTitle || cleanBrandTitle).toUpperCase();
  const cleanBatCode = (batTeamCode || batTeamName || 'BAT').toUpperCase().slice(0, 5);
  const cleanBowlCode = (bowlTeamCode || bowlTeamName || 'BWL').toUpperCase().slice(0, 5);

  // Recent 6 deliveries (current over slots)
  const displayBalls = useMemo(() => balls.slice(-6), [balls]);
  const emptySlotCount = Math.max(0, 6 - displayBalls.length);

  // Active inside-bar stretch event (FOUR / SIX / WICKET)
  const stretchEvent = useMemo(() => {
    if (!activeEvent?.type) return null;
    const strikerName = strikerIndex === 2 ? batter2Name : batter1Name;
    return resolveStretchEvent(
      activeEvent.type,
      cleanBatCode,
      cleanBowlCode,
      strikerName || 'BATTER',
      bowlerName || 'BOWLER',
      activeEvent.caption
    );
  }, [activeEvent, cleanBatCode, cleanBowlCode, strikerIndex, batter1Name, batter2Name, bowlerName]);

  const eventAnimKey = activeEvent
    ? `${activeEvent.id}-${activeEvent.type}`
    : 'none';

  const topLeftInfo = useMemo(() => {
    if (inningsNumber === 2 && target && target > 0) {
      return `TARGET ${target}`;
    }
    return `CRR ${crr || '0.00'}`;
  }, [inningsNumber, target, crr]);

  const topRightInfo = useMemo(() => {
    if (inningsNumber === 2 && rrr && Number(rrr) > 0) {
      return `RRR ${rrr}`;
    }
    if (tossText && tossText.trim()) {
      return tossText.toUpperCase();
    }
    return `INN ${inningsNumber}`;
  }, [inningsNumber, rrr, tossText]);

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

  const totalStageHeight = compact ? 114 : 118;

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
        {/* ================= TOP SLIM BROADCAST INFO PILL ================= */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: BASE_WIDTH - 144,
            height: 22,
            marginBottom: -4,
            zIndex: 5,
            padding: '0 8px',
          }}
        >
          <div
            style={{
              background: palette.pillBg,
              border: '1.5px solid rgba(255,255,255,0.85)',
              borderBottom: 'none',
              borderRadius: '10px 10px 0 0',
              padding: '2px 16px 3px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              boxShadow: '0 -4px 12px rgba(0,0,0,0.35)',
            }}
          >
            <span
              style={{
                fontFamily: FONT_CONDENSED,
                fontWeight: 900,
                fontSize: 12,
                letterSpacing: '0.1em',
                color: '#FFFFFF',
                whiteSpace: 'nowrap',
              }}
            >
              {topLeftInfo}
            </span>
            <span style={{ width: 1, height: 11, background: 'rgba(255,255,255,0.45)' }} />
            <span
              style={{
                fontFamily: FONT_CONDENSED,
                fontWeight: 800,
                fontSize: 11.5,
                letterSpacing: '0.08em',
                color: '#FFE4CC',
                whiteSpace: 'nowrap',
              }}
            >
              {topRightInfo}
            </span>
          </div>

          <div
            style={{
              background: 'linear-gradient(90deg, #FFFFFF 0%, #FFF7ED 50%, #FFFFFF 100%)',
              border: `1.5px solid ${palette.leftAccent}`,
              borderBottom: 'none',
              borderRadius: '10px 10px 0 0',
              padding: '2px 16px 3px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              boxShadow: '0 -4px 12px rgba(0,0,0,0.28)',
            }}
          >
            <img
              src={STAR_EVENT_LIVE_LOGO}
              alt="Star Event Live"
              style={{ width: 14, height: 14, objectFit: 'contain', display: 'block' }}
            />
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontWeight: 900,
                fontSize: 11,
                letterSpacing: '0.12em',
                color: '#C2410C',
                whiteSpace: 'nowrap',
              }}
            >
              {cleanBrandTitle}
            </span>
          </div>
        </div>

        {/* ================= MAIN 1920x1080 SCOREBOARD STRIP + CIRCULAR LOGO FRAMES ================= */}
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
          {/* Left Circular Team Logo Frame */}
          <CircularLogoFrame
            logoUrl={showTeamLogo ? batTeamLogo : undefined}
            fallbackCode={cleanBatCode}
            ringColor={palette.leftAccent}
            innerBg={palette.leftCircleInner}
            glowColor={palette.leftGlow}
            isPulsing={Boolean(stretchEvent && (stretchEvent.kind === 'FOUR' || stretchEvent.kind === 'SIX'))}
            size={80}
          />

          {/* Central Rounded Gradient Scoreboard Bar */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              height: BAR_HEIGHT - 8,
              marginLeft: -22,
              marginRight: -22,
              borderRadius: 16,
              background: palette.barBg,
              border: `2.5px solid ${palette.outerBorder}`,
              boxShadow: `0 12px 30px rgba(0,0,0,0.58), 0 0 24px ${palette.glow}, inset 0 1px 0 rgba(255,255,255,0.45)`,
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
            {/* Subtle top glass shine */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: '0 0 54% 0',
                background:
                  'linear-gradient(180deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.03) 100%)',
                pointerEvents: 'none',
              }}
            />

            {/* Zone 1: Team Name + Score + Overs */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                minWidth: 215,
                maxWidth: 245,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <div style={{ minWidth: 74, maxWidth: 96 }}>
                <div
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontWeight: 900,
                    fontSize: 17,
                    lineHeight: 1.05,
                    color: '#FFFFFF',
                    letterSpacing: '0.03em',
                    textShadow: '0 2px 4px rgba(0,0,0,0.5)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {cleanBatCode}
                </div>
                <div
                  style={{
                    fontFamily: FONT_CONDENSED,
                    fontWeight: 700,
                    fontSize: 10.5,
                    lineHeight: 1.15,
                    color: 'rgba(255,255,255,0.9)',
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

              {/* High-contrast White Score Box */}
              <div
                style={{
                  background: palette.scoreBg,
                  border: `2px solid ${palette.leftAccent}`,
                  borderRadius: 10,
                  padding: '4px 12px',
                  minWidth: 118,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                }}
              >
                <div
                  className="tabular-nums"
                  style={{
                    fontFamily: FONT_CONDENSED,
                    fontWeight: 900,
                    fontSize: 28,
                    lineHeight: 0.96,
                    color: palette.scoreText,
                    display: 'flex',
                    alignItems: 'baseline',
                  }}
                >
                  <RollingScoreText value={`${runs}-${wickets}`} />
                </div>
                <div
                  className="tabular-nums"
                  style={{
                    fontFamily: FONT_CONDENSED,
                    fontWeight: 800,
                    fontSize: 11.5,
                    lineHeight: 1.05,
                    color: '#C2410C',
                    marginTop: 1,
                    letterSpacing: '0.05em',
                  }}
                >
                  {oversText}
                  {maxOvers ? ` / ${maxOvers} OV` : ' OV'}
                </div>
              </div>
            </div>

            <VerticalDivider accent={palette.dividerAccent} />

            {/* Zone 2: Dynamic Batsmen Pair */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 4,
                minWidth: 215,
                maxWidth: 255,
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
                    padding: '1px 6px',
                    borderRadius: 6,
                    background: bat.active ? 'rgba(255,255,255,0.12)' : 'transparent',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '9999px',
                        flexShrink: 0,
                        background: bat.active ? palette.strikerDot : 'rgba(255,255,255,0.28)',
                        boxShadow: bat.active ? `0 0 8px ${palette.strikerDot}` : 'none',
                      }}
                    />
                    <span
                      style={{
                        fontFamily: FONT_CONDENSED,
                        fontWeight: bat.active ? 900 : 700,
                        fontSize: 15.5,
                        lineHeight: 1.1,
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
                        fontFamily: FONT_CONDENSED,
                        fontWeight: 900,
                        fontSize: 17,
                        lineHeight: 1,
                        color: bat.active ? '#FFE4CC' : '#FFFFFF',
                      }}
                    >
                      {bat.r}
                    </span>
                    <span
                      style={{
                        fontFamily: FONT_CONDENSED,
                        fontWeight: 700,
                        fontSize: 11.5,
                        lineHeight: 1,
                        color: 'rgba(255,255,255,0.7)',
                      }}
                    >
                      ({bat.b})
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <VerticalDivider accent={palette.dividerAccent} />

            {/* Zone 3: Center Star Event Live Logo Crest */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 74,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: '9999px',
                  background: '#FFFFFF',
                  border: `2px solid ${palette.leftAccent}`,
                  boxShadow: '0 0 14px rgba(255, 107, 0, 0.55)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                <img
                  src={STAR_EVENT_LIVE_LOGO}
                  alt="Star Event Live"
                  style={{
                    width: '88%',
                    height: '88%',
                    objectFit: 'contain',
                    display: 'block',
                  }}
                />
              </div>
              <span
                style={{
                  fontFamily: FONT_CONDENSED,
                  fontWeight: 900,
                  fontSize: 9,
                  letterSpacing: '0.1em',
                  color: '#FFFFFF',
                  marginTop: 2,
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                LIVE
              </span>
            </div>

            <VerticalDivider accent={palette.dividerAccent} />

            {/* Zone 4: Bowler Panel */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                minWidth: 155,
                maxWidth: 190,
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
                    fontFamily: FONT_CONDENSED,
                    fontWeight: 800,
                    fontSize: 10,
                    letterSpacing: '0.1em',
                    color: '#FFE4CC',
                    textTransform: 'uppercase',
                  }}
                >
                  BOWLER
                </span>
                <span
                  className="tabular-nums"
                  style={{
                    fontFamily: FONT_CONDENSED,
                    fontWeight: 800,
                    fontSize: 11.5,
                    color: 'rgba(255,255,255,0.85)',
                  }}
                >
                  ({bowlerOvers || '0.0'})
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
                    fontFamily: FONT_CONDENSED,
                    fontWeight: 900,
                    fontSize: 16.5,
                    lineHeight: 1.08,
                    letterSpacing: '0.03em',
                    color: '#FFFFFF',
                    textTransform: 'uppercase',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {bowlerName || 'BOWLER'}
                </span>
                <span
                  className="tabular-nums"
                  style={{
                    fontFamily: FONT_CONDENSED,
                    fontWeight: 900,
                    fontSize: 18,
                    lineHeight: 1,
                    color: '#FFFFFF',
                    flexShrink: 0,
                  }}
                >
                  {bowlerFigs || '0-0'}
                </span>
              </div>
            </div>

            <VerticalDivider accent={palette.dividerAccent} />

            {/* Zone 5: Dynamic 6-Slot Ball-by-Ball Boxes */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                minWidth: 196,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <span
                style={{
                  fontFamily: FONT_CONDENSED,
                  fontWeight: 800,
                  fontSize: 9.5,
                  letterSpacing: '0.14em',
                  color: '#FFFFFF',
                  lineHeight: 1,
                  textShadow: '0 1px 3px rgba(0,0,0,0.4)',
                }}
              >
                THIS OVER
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                {displayBalls.map((ball, idx) => {
                  const box = getBallBoxStyle(ball);
                  return (
                    <div
                      key={ball.id || `${ball.label}-${idx}`}
                      className="sep-anim-ball-pop tabular-nums"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 7,
                        background: box.bg,
                        border: `1.5px solid ${box.border}`,
                        boxShadow: box.glow || '0 2px 6px rgba(0,0,0,0.35)',
                        color: box.color,
                        fontFamily: FONT_CONDENSED,
                        fontWeight: 900,
                        fontSize: ball.label.length > 2 ? 9.5 : ball.label.length > 1 ? 11 : 14,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        lineHeight: 1,
                      }}
                    >
                      {ball.label}
                    </div>
                  );
                })}
                {Array.from({ length: emptySlotCount }).map((_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 7,
                      background: 'rgba(255, 255, 255, 0.14)',
                      border: '1.5px dashed rgba(255, 255, 255, 0.45)',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* ================= SIGNATURE STRETCH FOUR / SIX / WICKET OVERLAY INSIDE SCOREBOARD ================= */}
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
                  padding: '0 40px',
                  overflow: 'hidden',
                  borderRadius: 13,
                }}
              >
                {/* Animated diagonal kinetic speed stripes */}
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
                {/* Glossy light sweep sheen */}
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

                {/* Left badge + Star Event Live logo */}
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
                      width: 38,
                      height: 38,
                      borderRadius: '9999px',
                      background: '#FFFFFF',
                      border: `2px solid ${stretchEvent.edgeColor}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      boxShadow: '0 3px 10px rgba(0,0,0,0.35)',
                    }}
                  >
                    <img
                      src={STAR_EVENT_LIVE_LOGO}
                      alt="Star Event Live"
                      style={{ width: '88%', height: '88%', objectFit: 'contain' }}
                    />
                  </div>
                  <span
                    style={{
                      background: stretchEvent.badgeBg,
                      color: stretchEvent.badgeText,
                      padding: '4px 12px',
                      borderRadius: 999,
                      fontFamily: FONT_CONDENSED,
                      fontWeight: 900,
                      fontSize: 13,
                      letterSpacing: '0.08em',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.28)',
                    }}
                  >
                    {stretchEvent.badge}
                  </span>
                </div>

                {/* Center stretching FOUR / SIX / WICKET headline */}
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
                      fontFamily: FONT_DISPLAY,
                      fontWeight: 900,
                      fontSize: 40,
                      lineHeight: 0.9,
                      color: stretchEvent.textColor,
                      textShadow:
                        stretchEvent.textColor === '#0F172A'
                          ? '0 2px 0 rgba(255,255,255,0.7)'
                          : '0 3px 10px rgba(0,0,0,0.45)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {stretchEvent.headline}
                  </span>
                </div>

                {/* Right striker / context caption */}
                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    textAlign: 'right',
                    maxWidth: 320,
                  }}
                >
                  <div
                    style={{
                      fontFamily: FONT_CONDENSED,
                      fontWeight: 900,
                      fontSize: 14,
                      letterSpacing: '0.06em',
                      color: '#FFFFFF',
                      textShadow: '0 2px 6px rgba(0,0,0,0.45)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {stretchEvent.subline}
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_CONDENSED,
                      fontWeight: 800,
                      fontSize: 10.5,
                      letterSpacing: '0.12em',
                      color: '#FFF7ED',
                    }}
                  >
                    {cleanBrandTitle}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Circular Team / Brand Logo Frame */}
          <CircularLogoFrame
            logoUrl={showTeamLogo && bowlTeamLogo ? bowlTeamLogo : STAR_EVENT_LIVE_LOGO}
            fallbackCode={cleanBowlCode}
            ringColor={palette.rightAccent}
            innerBg={palette.rightCircleInner}
            glowColor={palette.rightGlow}
            isPulsing={Boolean(stretchEvent && stretchEvent.kind === 'WICKET')}
            size={80}
          />
        </div>

        {/* ================= BOTTOM DYNAMIC TARGET / TOURNAMENT TICKER ================= */}
        <div
          style={{
            marginTop: -4,
            zIndex: 4,
            maxWidth: BASE_WIDTH - 220,
            padding: '2px 24px 3px',
            borderRadius: '0 0 12px 12px',
            background: palette.pillBg,
            border: '1.5px solid rgba(255,255,255,0.88)',
            borderTop: 'none',
            boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
          }}
        >
          <span
            style={{
              fontFamily: FONT_CONDENSED,
              fontWeight: 900,
              fontSize: 12.5,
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
