import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import { shadeHex } from './StarPulseThemePalette';

export interface Wc16x9ScoreboardBarProps {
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
  crr?: string;
  centerTopLabel?: string;
  centerBottomLabel?: string;
  isPowerplay?: boolean;
  batter1Name: string;
  batter1Runs?: number | string;
  batter1Balls?: number | string;
  batter1Dimmed?: boolean;
  batter2Name: string;
  batter2Runs?: number | string;
  batter2Balls?: number | string;
  batter2Dimmed?: boolean;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  balls?: ProScoreboardBallDot[];
  overCompletedDimmed?: boolean;
  bottomText?: string;
  showSubStrip?: boolean;
  bannerMessage?: string;
  topHoodStats?: {
    title: string;
    items: Array<{ label: string; value: string | number }>;
  };
  activeEvent?: {
    id: number;
    type: string;
    caption?: string;
  } | null;
  inningsFours?: number;
  inningsSixes?: number;
  compact?: boolean;
}

const BASE_WIDTH = 1920;
const BAR_HEIGHT = 82;
const TOP_HOOD_HEIGHT = 44;
const SUB_STRIP_HEIGHT = 32;

const IPL_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";
const IPL_SERIF =
  "'Georgia', 'Times New Roman', 'Noto Sans Devanagari', 'Noto Sans Gujarati', serif";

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

function formatTeamCode(code: string, name: string): string {
  const clean = (code || name || '').trim().toUpperCase();
  return clean.slice(0, 5) || 'TEAM';
}

function formatScorePair(runs: number, wickets: number): string {
  return `${runs}-${wickets}`;
}

function formatFiguresSpaced(figs: string): string {
  const raw = String(figs || '0-0').trim();
  if (!raw) return '0 - 0';
  if (raw.includes(' - ')) return raw;
  return raw.replace(/\s*[-/]\s*/, ' - ');
}

function formatBowlerOversCompact(ov: string): string {
  const raw = String(ov ?? '0').trim();
  if (!raw || raw === '0.0') return '0';
  return raw.endsWith('.0') ? raw.slice(0, -2) : raw;
}

function computeFallbackCrr(runs: number, oversText: string): string {
  const parts = String(oversText || '0').split('.');
  const completedOvers = Number(parts[0]) || 0;
  const extraBalls = Number(parts[1]) || 0;
  const totalOvers = completedOvers + extraBalls / 6;
  if (totalOvers <= 0) return '0.00';
  return (runs / totalOvers).toFixed(2);
}

/** Sharp diagonal sunburst rays fanning inward inside the left/right black end caps */
function BurstRaysSvg({
  color,
  highlight,
  side,
}: {
  color: string;
  highlight: string;
  side: 'left' | 'right';
}) {
  const rays = [
    '0,6 76,20 0,13',
    '0,17 94,30 0,25',
    '0,29 108,38 0,36',
    '0,40 100,47 0,48',
    '0,51 92,58 0,58',
    '0,62 78,72 0,68',
    '0,72 56,82 0,78',
    '0,0 52,14 0,4',
  ];
  return (
    <svg
      viewBox="0 0 116 82"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        [side]: 0,
        width: 112,
        height: '100%',
        transform: side === 'right' ? 'scaleX(-1)' : undefined,
        pointerEvents: 'none',
        opacity: 0.92,
      }}
    >
      {rays.map((pts, i) => (
        <polygon key={i} points={pts} fill={i % 2 === 0 ? color : highlight} opacity={0.84 - (i % 3) * 0.14} />
      ))}
    </svg>
  );
}

function EndCapBadge({
  logoUrl,
  code,
  showTeamLogo,
}: {
  logoUrl?: string;
  code: string;
  showTeamLogo: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  if (showTeamLogo && logoUrl && logoUrl.trim() && !imgFailed) {
    return (
      <img
        src={logoUrl}
        alt={code}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        style={{
          position: 'relative',
          zIndex: 2,
          width: 56,
          height: 56,
          objectFit: 'contain',
          display: 'block',
          filter: 'drop-shadow(0 2px 6px rgba(0, 0, 0, 0.72))',
        }}
      />
    );
  }

  return (
    <span
      style={{
        position: 'relative',
        zIndex: 2,
        fontFamily: IPL_SERIF,
        fontWeight: 900,
        fontSize: code.length > 4 ? 22 : code.length === 4 ? 26 : 31,
        lineHeight: 1,
        color: '#FFFFFF',
        letterSpacing: '0.03em',
        textShadow: '0 2px 8px rgba(0, 0, 0, 0.85)',
        whiteSpace: 'nowrap',
      }}
    >
      {code}
    </span>
  );
}

/**
 * IPL Classic Broadcast Scoreboard Strip (replaces `World Asia Cup 2025`, theme id: `wc-16x9-pro`).
 * Matches the sleek black burst end-caps, glossy charcoal score strip, royal blue score & batters block,
 * amber-gold center info block, warm golden bowler/balls strip, and smooth event animations.
 */
export const Wc16x9ScoreboardBar = memo(function Wc16x9ScoreboardBar({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  leftTeamColor,
  rightTeamColor,
  showTeamLogo = false,
  runs,
  wickets,
  oversText,
  maxOvers = 20,
  crr,
  centerTopLabel,
  centerBottomLabel,
  isPowerplay = false,
  batter1Name,
  batter1Runs = 0,
  batter1Balls = 0,
  batter1Dimmed = false,
  batter2Name,
  batter2Runs = 0,
  batter2Balls = 0,
  batter2Dimmed = false,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  balls = [],
  overCompletedDimmed = false,
  bottomText,
  showSubStrip = false,
  bannerMessage,
  topHoodStats,
  activeEvent,
  compact = false,
}: Wc16x9ScoreboardBarProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || BASE_WIDTH;
      setScale(Math.max(0.15, w / BASE_WIDTH));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const palette = useMemo(() => {
    const hasLeft = isValidHex(leftTeamColor);
    const hasRight = isValidHex(rightTeamColor);
    const leftMain = hasLeft ? (leftTeamColor as string) : '#135CE0';
    const rightMain = hasRight ? (rightTeamColor as string) : '#F5C642';
    const isLeftLight = getHexLuminance(leftMain) > 0.45;
    const isRightLight = getHexLuminance(rightMain) > 0.45;
    const centerBase = hasRight ? shadeHex(rightMain, -0.06) : '#F5A514';
    const isCenterLight = getHexLuminance(centerBase) > 0.36;

    return {
      leftMain,
      leftDark: shadeHex(leftMain, -0.26),
      leftLight: shadeHex(leftMain, 0.2),
      leftRay: hasLeft ? leftMain : '#1C6CFF',
      leftRayHi: hasLeft ? shadeHex(leftMain, 0.22) : '#3B82F6',
      leftText: isLeftLight ? '#0B1220' : '#FFFFFF',
      leftSubText: isLeftLight ? '#1E293B' : 'rgba(255,255,255,0.92)',
      leftDivider: isLeftLight ? 'rgba(15,23,42,0.35)' : 'rgba(255,255,255,0.45)',
      centerBg: hasRight
        ? `linear-gradient(135deg, ${shadeHex(rightMain, 0.08)} 0%, ${centerBase} 52%, ${shadeHex(rightMain, -0.2)} 100%)`
        : 'linear-gradient(135deg, #FBBF24 0%, #F59E0B 52%, #E58C0A 100%)',
      centerText: isCenterLight ? '#0B0F1A' : '#FFFFFF',
      rightMain,
      rightLight: hasRight ? shadeHex(rightMain, 0.2) : '#FCE282',
      rightDark: hasRight ? shadeHex(rightMain, -0.18) : '#E0A81E',
      rightRay: hasRight ? rightMain : '#EAB82E',
      rightRayHi: hasRight ? shadeHex(rightMain, 0.26) : '#FDE068',
      rightText: isRightLight ? '#0B0F1A' : '#FFFFFF',
      rightSubText: isRightLight ? '#1E293B' : 'rgba(255,255,255,0.9)',
      ballEmptyBg: isRightLight ? 'rgba(255, 252, 238, 0.88)' : 'rgba(255, 255, 255, 0.22)',
      ballEmptyBorder: isRightLight ? 'rgba(180, 130, 10, 0.42)' : 'rgba(255, 255, 255, 0.4)',
    };
  }, [leftTeamColor, rightTeamColor]);

  const leftCode = formatTeamCode(batTeamCode, batTeamName);
  const rightCode = formatTeamCode(bowlTeamCode, bowlTeamName);
  const displayCrr = crr && crr.trim() ? crr.trim() : computeFallbackCrr(runs, oversText);
  const cleanOvers = oversText && oversText.trim() ? oversText.trim() : '0.0';
  const cleanMaxOvers = maxOvers || 20;

  const hasTopHood = Boolean(topHoodStats && topHoodStats.title);
  const hasSubStrip = Boolean(showSubStrip && bottomText && bottomText.trim());
  const totalHeight =
    BAR_HEIGHT +
    (hasTopHood ? TOP_HOOD_HEIGHT : 0) +
    (hasSubStrip ? SUB_STRIP_HEIGHT + 4 : 0);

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
    const totalSlots = Math.max(6, balls.length + remainingLegal);
    const out: Array<ProScoreboardBallDot | null> = [...balls];
    while (out.length < totalSlots) out.push(null);
    return out;
  }, [balls, overCompletedDimmed]);

  const slotCount = visibleBallSlots.length;
  const ballGap = slotCount <= 7 ? 7 : slotCount <= 9 ? 5 : 4;
  const ballSize = Math.max(22, Math.min(34, Math.floor((392 - ballGap * (slotCount - 1)) / slotCount)));

  const rawEventType = (activeEvent?.type || '').trim().toUpperCase();
  const hasActiveEvent = Boolean(activeEvent && rawEventType && rawEventType !== 'NONE');
  const isFourEvent = rawEventType.includes('FOUR') || rawEventType === '4';
  const isSixEvent = rawEventType.includes('SIX') || rawEventType === '6';
  const isWicketEvent = rawEventType.includes('WICKET') || rawEventType === 'OUT';
  const eventLabel = rawEventType.replace(/_/g, ' ');

  const eventBg = isWicketEvent
    ? 'linear-gradient(90deg, #450A0A 0%, #B91C1C 38%, #DC2626 55%, #991B1B 75%, #2D0606 100%)'
    : isSixEvent
      ? 'linear-gradient(90deg, #1E1B4B 0%, #1D4ED8 30%, #F59E0B 52%, #1D4ED8 74%, #0B1120 100%)'
      : isFourEvent
        ? 'linear-gradient(90deg, #06214D 0%, #0284C7 34%, #2563EB 54%, #0369A1 76%, #06183A 100%)'
        : 'linear-gradient(90deg, #0B194E 0%, #135CE0 38%, #F5A514 55%, #135CE0 74%, #0B194E 100%)';

  const centerTop =
    centerTopLabel === '' ? '' : (centerTopLabel || 'CRR').toUpperCase();
  const centerBottom = (centerBottomLabel || displayCrr).toUpperCase();

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden select-none"
      style={{
        height: totalHeight * scale,
        lineHeight: 1.05,
        fontFamily: IPL_FONT,
      }}
    >
      <style>{`
        @keyframes iplClassicRise {
          0% { opacity: 0; transform: translate3d(0, 16px, 0); }
          100% { opacity: 1; transform: translate3d(0, 0, 0); }
        }
        @keyframes iplClassicEventTimeline {
          0% { opacity: 0; }
          12% { opacity: 1; }
          84% { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes iplClassicTextPop {
          0% { opacity: 0; transform: scale(0.76); letter-spacing: 0.24em; }
          16% { opacity: 1; transform: scale(1.06); letter-spacing: 0.06em; }
          80% { opacity: 1; transform: scale(1); letter-spacing: 0.07em; }
          100% { opacity: 0; transform: scale(1.12); letter-spacing: 0.14em; }
        }
        @keyframes iplClassicSweep {
          0% { transform: translate3d(-320px, 0, 0) skewX(-24deg); opacity: 0; }
          20% { opacity: 0.72; }
          80% { opacity: 0.55; }
          100% { transform: translate3d(1850px, 0, 0) skewX(-24deg); opacity: 0; }
        }
        @keyframes iplClassicBallPop {
          0% { opacity: 0; transform: scale(0.4); }
          65% { opacity: 1; transform: scale(1.18); }
          100% { opacity: 1; transform: scale(1); }
        }
      `}</style>

      <div
        style={{
          width: BASE_WIDTH,
          height: totalHeight,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          padding: '0 22px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 0,
          position: 'relative',
        }}
      >
        {/* Optional Top Stats Hood (LAST 15 BALLS etc.) */}
        {hasTopHood && topHoodStats && (
          <div
            style={{
              width: 'calc(100% - 220px)',
              height: TOP_HOOD_HEIGHT,
              borderTopLeftRadius: 8,
              borderTopRightRadius: 8,
              background: 'linear-gradient(180deg, #1E293B 0%, #0F172A 100%)',
              border: '1px solid rgba(251, 191, 36, 0.5)',
              borderBottom: 'none',
              boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.45)',
              display: 'flex',
              alignItems: 'center',
              padding: '0 24px',
              color: '#FFFFFF',
              position: 'relative',
              zIndex: 2,
            }}
          >
            <div
              style={{
                flex: 1.25,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 23,
                fontWeight: 900,
                letterSpacing: '0.03em',
                color: '#FCD34D',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
              }}
            >
              {topHoodStats.title}
            </div>
            {topHoodStats.items.map((item, idx) => (
              <div
                key={item.label || idx}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  borderLeft: '1.5px solid rgba(255,255,255,0.28)',
                  height: 26,
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{ fontSize: 18, fontWeight: 700, opacity: 0.85, textTransform: 'uppercase' }}>
                  {item.label}
                </span>
                <span style={{ fontSize: 24, fontWeight: 900, color: '#FFFFFF' }}>{item.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Main IPL Scoreboard Strip */}
        <div
          style={{
            width: '100%',
            height: BAR_HEIGHT,
            position: 'relative',
            display: 'flex',
            alignItems: 'stretch',
            overflow: 'hidden',
            background: '#050811',
            borderTop: '2px solid rgba(226, 232, 240, 0.58)',
            borderBottom: '2px solid rgba(15, 23, 42, 0.92)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255,255,255,0.25)',
            animation: compact ? undefined : 'iplClassicRise 360ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
        >
          {/* Event Takeover Sweep (FOUR / SIX / WICKET / FREE HIT) */}
          {hasActiveEvent && activeEvent && (
            <div
              key={activeEvent.id}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 138,
                right: 138,
                zIndex: 24,
                overflow: 'hidden',
                background: eventBg,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: 'iplClassicEventTimeline 3400ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: -10,
                  bottom: -10,
                  left: 0,
                  width: 280,
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.58) 50%, transparent 100%)',
                  animation: 'iplClassicSweep 1350ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both',
                }}
              />
              <span
                style={{
                  position: 'relative',
                  zIndex: 2,
                  fontSize: eventLabel.length > 10 ? 38 : 54,
                  fontWeight: 900,
                  fontStyle: 'italic',
                  color: '#FFFFFF',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  textShadow: '0 4px 18px rgba(0, 0, 0, 0.65), 0 0 24px rgba(253, 224, 71, 0.55)',
                  animation: 'iplClassicTextPop 3400ms cubic-bezier(0.22, 1, 0.36, 1) both',
                }}
              >
                {eventLabel}
              </span>
            </div>
          )}

          {/* 1. Far-Left Black End Cap with Blue Diagonal Burst Rays */}
          <div
            style={{
              width: 138,
              flexShrink: 0,
              position: 'relative',
              background: 'linear-gradient(90deg, #020408 0%, #060B16 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              paddingLeft: 18,
            }}
          >
            <BurstRaysSvg color={palette.leftRay} highlight={palette.leftRayHi} side="left" />
            <EndCapBadge logoUrl={batTeamLogo} code={leftCode} showTeamLogo={showTeamLogo} />
          </div>

          {/* 2. Glossy Dark Charcoal/Steel Score Section (Team vs Team + Blue Score Box + Overs + CRR) */}
          <div
            style={{
              width: 500,
              flexShrink: 0,
              position: 'relative',
              background:
                'linear-gradient(108deg, #0B1018 0%, #1C2330 34%, #2F3744 50%, #151A24 68%, #0E131D 100%)',
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 12,
              paddingRight: 18,
              gap: 14,
              overflow: 'hidden',
              borderRight: '2px solid rgba(255,255,255,0.34)',
            }}
          >
            {/* Subtle diagonal metallic glossy stripe */}
            <svg
              viewBox="0 0 500 82"
              preserveAspectRatio="none"
              aria-hidden="true"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            >
              <polygon points="315,0 385,0 310,82 240,82" fill="rgba(255,255,255,0.08)" />
              <polygon points="405,0 448,0 375,82 332,82" fill="rgba(255,255,255,0.12)" />
              <path
                d="M0 0 Q180 42 500 26 L500 0 Z"
                fill="rgba(255,255,255,0.12)"
              />
            </svg>

            {/* Stacked Team v Opp */}
            <div
              style={{
                width: 96,
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                zIndex: 2,
                gap: 4,
              }}
            >
              <span
                style={{
                  fontFamily: IPL_SERIF,
                  fontWeight: 900,
                  fontSize: leftCode.length > 4 ? 22 : 28,
                  lineHeight: 1,
                  color: '#FFFFFF',
                  letterSpacing: '0.02em',
                  whiteSpace: 'nowrap',
                }}
              >
                {leftCode}
              </span>
              <span
                style={{
                  fontFamily: IPL_SERIF,
                  fontWeight: 700,
                  fontStyle: 'italic',
                  fontSize: 18,
                  lineHeight: 1,
                  color: 'rgba(255,255,255,0.9)',
                  whiteSpace: 'nowrap',
                }}
              >
                v {rightCode}
              </span>
            </div>

            {/* Score Box + Overs + Bottom CRR Line */}
            <div
              style={{
                flex: 1,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                zIndex: 2,
                gap: 3,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 14,
                  width: '100%',
                }}
              >
                {/* Solid Royal Blue Score Rectangle */}
                <div
                  style={{
                    minWidth: 162,
                    height: 46,
                    padding: '0 20px',
                    background: `linear-gradient(180deg, ${palette.leftLight} 0%, ${palette.leftMain} 42%, ${palette.leftDark} 100%)`,
                    boxShadow:
                      '0 3px 10px rgba(0, 0, 0, 0.52), inset 0 1.5px 0 rgba(255,255,255,0.34)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: 40,
                      fontWeight: 900,
                      lineHeight: 1,
                      color: palette.leftText,
                      letterSpacing: '0.01em',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {compact ? (
                      <span>{formatScorePair(runs, wickets)}</span>
                    ) : (
                      <RollingScoreText value={formatScorePair(runs, wickets)} />
                    )}
                  </span>
                  {isPowerplay && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 2,
                        right: 4,
                        fontSize: 12,
                        fontWeight: 900,
                        color: '#FDE047',
                        lineHeight: 1,
                      }}
                    >
                      P
                    </span>
                  )}
                </div>

                {/* Overs / Max Overs */}
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 28,
                    fontWeight: 800,
                    lineHeight: 1,
                    color: '#FFFFFF',
                    whiteSpace: 'nowrap',
                    textShadow: '0 2px 6px rgba(0,0,0,0.6)',
                  }}
                >
                  {cleanOvers}/{cleanMaxOvers}
                </span>
              </div>

              {/* Clean bottom CRR / match label */}
              <span
                className="tabular-nums"
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  lineHeight: 1,
                  letterSpacing: '0.06em',
                  color: 'rgba(255,255,255,0.92)',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                }}
              >
                {`CRR ${displayCrr}`}
              </span>
            </div>
          </div>

          {/* 3. Solid Royal Blue Stacked Batters Panel (or Banner Message) */}
          {bannerMessage && bannerMessage.trim() ? (
            <div
              style={{
                flex: 1,
                minWidth: 0,
                background: `linear-gradient(90deg, ${palette.leftMain} 0%, ${palette.leftDark} 50%, #0F172A 100%)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 32px',
              }}
            >
              <span
                style={{
                  fontSize: bannerMessage.length > 42 ? 25 : 32,
                  fontWeight: 900,
                  color: palette.leftText,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {bannerMessage}
              </span>
            </div>
          ) : (
            <>
              <div
                style={{
                  width: 452,
                  flexShrink: 0,
                  background: `linear-gradient(180deg, ${palette.leftMain} 0%, ${palette.leftDark} 100%)`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  padding: '0 20px',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
                }}
              >
                {[
                  {
                    name: batter1Name || 'BATTER 1',
                    r: batter1Runs,
                    b: batter1Balls,
                    active: strikerIndex === 1,
                    dimmed: batter1Dimmed,
                  },
                  {
                    name: batter2Name || 'BATTER 2',
                    r: batter2Runs,
                    b: batter2Balls,
                    active: strikerIndex === 2,
                    dimmed: batter2Dimmed,
                  },
                ].map((bat, idx) => (
                  <div
                    key={idx}
                    style={{
                      height: 39,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      borderTop: idx === 1 ? `1px solid ${palette.leftDivider}` : undefined,
                      opacity: bat.dimmed ? 0.5 : 1,
                      transition: 'opacity 200ms ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 10,
                          fontSize: 16,
                          fontWeight: 900,
                          color: bat.active && !bat.dimmed ? '#FDE047' : 'transparent',
                          lineHeight: 1,
                          flexShrink: 0,
                        }}
                      >
                        ▸
                      </span>
                      <span
                        style={{
                          fontSize: 28,
                          fontWeight: 800,
                          lineHeight: 1,
                          color: palette.leftText,
                          letterSpacing: '0.02em',
                          textTransform: 'uppercase',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {bat.name}
                      </span>
                    </div>
                    <div
                      className="tabular-nums"
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 8,
                        flexShrink: 0,
                        color: palette.leftText,
                      }}
                    >
                      <span style={{ fontSize: 31, fontWeight: 900, lineHeight: 1 }}>{bat.r}</span>
                      <span
                        style={{
                          fontSize: 20,
                          fontWeight: 600,
                          lineHeight: 1,
                          color: palette.leftSubText,
                          minWidth: 20,
                          textAlign: 'right',
                        }}
                      >
                        {bat.b}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* 4. Center Amber-Gold Info Block (TOSS WIN / CRR / TARGET) */}
              <div
                style={{
                  width: 192,
                  flexShrink: 0,
                  position: 'relative',
                  background: palette.centerBg,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0 10px',
                  overflow: 'hidden',
                  borderLeft: '2px solid rgba(255,255,255,0.28)',
                  gap: 2,
                }}
              >
                {/* Subtle angled gloss polygon */}
                <svg
                  viewBox="0 0 192 82"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                >
                  <polygon points="115,0 192,0 192,82 145,82" fill="rgba(255,255,255,0.16)" />
                </svg>

                {centerTop && (
                  <span
                    style={{
                      position: 'relative',
                      zIndex: 2,
                      fontFamily: IPL_SERIF,
                      fontWeight: 800,
                      fontSize: centerTop.length > 9 ? 16 : 19,
                      lineHeight: 1.05,
                      color: palette.centerText,
                      letterSpacing: '0.02em',
                      textTransform: 'uppercase',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: '100%',
                    }}
                  >
                    {centerTop}
                  </span>
                )}
                <span
                  className="tabular-nums"
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    fontFamily: IPL_SERIF,
                    fontWeight: 900,
                    fontSize: centerBottom.length > 10 ? 17 : centerBottom.length > 6 ? 21 : 25,
                    lineHeight: 1.05,
                    color: palette.centerText,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: '100%',
                  }}
                >
                  {centerBottom}
                </span>
              </div>

              {/* 5. Golden-Yellow Bowler + Dynamic Square Ball Boxes Panel */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  position: 'relative',
                  background: `linear-gradient(125deg, ${palette.rightMain} 0%, ${palette.rightLight} 46%, ${palette.rightDark} 100%)`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  padding: '0 22px 0 20px',
                  gap: 5,
                  overflow: 'hidden',
                }}
              >
                {/* Subtle diamond/diagonal sheen overlay */}
                <svg
                  viewBox="0 0 460 82"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
                >
                  <polygon points="85,0 165,0 245,82 165,82" fill="rgba(255,255,255,0.16)" />
                  <polygon points="210,0 295,0 190,82 105,82" fill="rgba(255,255,255,0.1)" />
                  <polygon points="360,0 440,0 380,82 300,82" fill="rgba(255,255,255,0.14)" />
                </svg>

                {/* Bowler Header Row */}
                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    opacity: overCompletedDimmed ? 0.5 : 1,
                    transition: 'opacity 200ms ease',
                  }}
                >
                  <span
                    style={{
                      fontSize: 27,
                      fontWeight: 900,
                      lineHeight: 1,
                      color: palette.rightText,
                      letterSpacing: '0.02em',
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
                      gap: 7,
                      flexShrink: 0,
                      color: palette.rightText,
                    }}
                  >
                    <span style={{ fontSize: 28, fontWeight: 900, lineHeight: 1, whiteSpace: 'nowrap' }}>
                      {formatFiguresSpaced(bowlerFigs)}
                    </span>
                    <span
                      style={{
                        fontSize: 19,
                        fontWeight: 700,
                        lineHeight: 1,
                        color: palette.rightSubText,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatBowlerOversCompact(bowlerOvers)}
                    </span>
                  </div>
                </div>

                {/* Square Ball Boxes Row */}
                <div
                  style={{
                    position: 'relative',
                    zIndex: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: ballGap,
                    opacity: overCompletedDimmed ? 0.5 : 1,
                    transition: 'opacity 200ms ease',
                  }}
                >
                  {visibleBallSlots.map((ball, idx) => {
                    if (!ball) {
                      return (
                        <div
                          key={`ipl-empty-${idx}`}
                          style={{
                            width: ballSize,
                            height: Math.min(31, ballSize),
                            background: palette.ballEmptyBg,
                            border: `1.5px solid ${palette.ballEmptyBorder}`,
                            borderRadius: 1,
                            flexShrink: 0,
                          }}
                        />
                      );
                    }

                    const upper = String(ball.label || '0').trim().toUpperCase();
                    const isWicket =
                      Boolean(ball.isWicket) ||
                      upper === 'W' ||
                      upper === 'OUT' ||
                      upper.startsWith('W+');
                    const isFour = Boolean(ball.isBoundary4) || upper === '4';
                    const isSix = Boolean(ball.isBoundary6) || upper === '6';
                    const isExtra = upper.includes('WD') || upper.includes('NB');
                    const isFirstBallHighlight = idx === 0 && !isWicket && !isFour && !isSix && !isExtra;

                    let bg = '#FFFDF5';
                    let fg = '#0F172A';
                    let border = '1.5px solid rgba(15, 23, 42, 0.25)';

                    if (isWicket) {
                      bg = '#DC2626';
                      fg = '#FFFFFF';
                      border = '1.5px solid #7F1D1D';
                    } else if (isSix) {
                      bg = '#6D28D9';
                      fg = '#FFFFFF';
                      border = '1.5px solid #4C1D95';
                    } else if (isFour) {
                      bg = '#0284C7';
                      fg = '#FFFFFF';
                      border = '1.5px solid #075985';
                    } else if (isExtra) {
                      bg = '#16A34A';
                      fg = '#FFFFFF';
                      border = '1.5px solid #14532D';
                    } else if (isFirstBallHighlight) {
                      bg = '#2490E0';
                      fg = '#0A1020';
                      border = '1.5px solid rgba(12, 74, 110, 0.55)';
                    }

                    const baseFont = upper.length > 2 ? 12 : upper.length === 2 ? 15 : 21;
                    const fontSize = Math.max(10, Math.round((baseFont * ballSize) / 34));

                    return (
                      <div
                        key={ball.id || `${upper}-${idx}`}
                        className="tabular-nums"
                        style={{
                          width: ballSize,
                          height: Math.min(31, ballSize),
                          background: bg,
                          color: fg,
                          border,
                          borderRadius: 1,
                          fontSize,
                          fontWeight: 900,
                          lineHeight: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          boxShadow: '0 1px 3px rgba(0,0,0,0.22)',
                          animation: compact ? undefined : 'iplClassicBallPop 240ms cubic-bezier(0.22, 1, 0.36, 1) both',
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

          {/* 6. Far-Right Black End Cap with Gold Diagonal Burst Rays */}
          <div
            style={{
              width: 138,
              flexShrink: 0,
              position: 'relative',
              background: 'linear-gradient(270deg, #020408 0%, #0D0A03 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              paddingRight: 18,
              borderLeft: '2px solid rgba(15, 23, 42, 0.65)',
            }}
          >
            <BurstRaysSvg color={palette.rightRay} highlight={palette.rightRayHi} side="right" />
            <EndCapBadge logoUrl={bowlTeamLogo} code={rightCode} showTeamLogo={showTeamLogo} />
          </div>
        </div>

        {/* Optional slim bottom strip shown only during special modes */}
        {hasSubStrip && (
          <div
            style={{
              height: SUB_STRIP_HEIGHT,
              marginTop: 4,
              padding: '0 32px',
              borderRadius: 4,
              background: 'linear-gradient(90deg, #091326 0%, #135CE0 50%, #091326 100%)',
              border: '1px solid rgba(251, 191, 36, 0.65)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              fontSize: 16,
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
            }}
          >
            {bottomText}
          </div>
        )}
      </div>
    </div>
  );
});
