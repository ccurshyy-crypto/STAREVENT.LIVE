import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import { STAR_EVENT_LIVE_LOGO, shadeHex } from './StarPulseThemePalette';

export interface Wc16x9InBarPartnership {
  runs: number;
  balls: number;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
}

export interface Wc16x9InBarComparison {
  leftTeamName: string;
  leftScore: string;
  rightTeamName: string;
  rightScore: string;
  afterOversText: string;
}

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
  rrr?: string;
  needRuns?: number;
  needBalls?: number;
  tossWinnerLabel?: string;
  tournamentName?: string;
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
  /** Video-style inline right-panel takeover mode */
  inBarMode?:
    | 'NORMAL'
    | 'RATES'
    | 'TIMELINE'
    | 'RESULT'
    | 'MINI_PARTNERSHIP'
    | 'MINI_COMPARISON';
  miniPartnership?: Wc16x9InBarPartnership;
  miniComparison?: Wc16x9InBarComparison;
  /** Floating hot-pink circular field radar badge above left edge (video 00:48) */
  showMiniFieldBadge?: boolean;
  fieldSpots?: Array<{ x: number; y: number; label?: string }>;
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
const BAR_HEIGHT = 96;
const TOP_HOOD_HEIGHT = 44;

const WCV_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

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
  return clean.slice(0, 6) || 'TEAM';
}

function formatFiguresCompact(figs: string): string {
  const raw = String(figs || '0-0').trim();
  if (!raw) return '0-0';
  return raw.replace(/\s*[-/]\s*/, '-');
}

function computeFallbackCrr(runs: number, oversText: string): string {
  const parts = String(oversText || '0').split('.');
  const completedOvers = Number(parts[0]) || 0;
  const extraBalls = Number(parts[1]) || 0;
  const totalOvers = completedOvers + extraBalls / 6;
  if (totalOvers <= 0) return '0.00';
  return (runs / totalOvers).toFixed(2);
}

/** Crisp dark cricket bat icon on yellow striker row (matches video 00:00-00:15) */
function WcvStrikerBatIcon({ color = '#0A0A0A' }: { color?: string }) {
  return (
    <svg
      width={18}
      height={24}
      viewBox="0 0 18 24"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0, transform: 'rotate(24deg)' }}
    >
      <rect x="7.6" y="1" width="2.8" height="7" rx="1" fill={color} />
      <path
        d="M5.6 8.2h6.8c.8 0 1.4.6 1.4 1.4v11.6c0 1.1-.9 2-2 2H6.2c-1.1 0-2-.9-2-2V9.6c0-.8.6-1.4 1.4-1.4z"
        fill={color}
      />
      <line x1="9" y1="8.8" x2="9" y2="21.5" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
    </svg>
  );
}

function WcvCapLogo({
  src,
  alt,
  showTeamLogo,
}: {
  src?: string;
  alt: string;
  showTeamLogo: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const effective = showTeamLogo && src && src.trim() && !failed ? src : STAR_EVENT_LIVE_LOGO;
  return (
    <img
      src={effective}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failed) setFailed(true);
      }}
      style={{
        width: 68,
        height: 68,
        objectFit: 'contain',
        display: 'block',
        filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.85))',
      }}
    />
  );
}

/** Floating hot-pink circular field radar badge shown in Mini Player Position mode (video 00:48-00:52) */
function WcvMiniFieldDisc({
  spots,
}: {
  spots?: Array<{ x: number; y: number; label?: string }>;
}) {
  const defaultSpots = [
    { x: 50, y: 18 },
    { x: 24, y: 34 },
    { x: 76, y: 34 },
    { x: 18, y: 60 },
    { x: 82, y: 60 },
    { x: 34, y: 80 },
    { x: 66, y: 80 },
    { x: 50, y: 38 },
    { x: 50, y: 68 },
  ];
  const pts = spots && spots.length > 0 ? spots : defaultSpots;

  return (
    <div
      className="wcv-anim-card-zoom"
      style={{
        position: 'absolute',
        left: 24,
        bottom: BAR_HEIGHT + 16,
        width: 196,
        height: 152,
        borderRadius: '50%',
        background:
          'radial-gradient(ellipse at 50% 45%, #F43F98 0%, #D61075 62%, #8F044D 100%)',
        border: '3px solid rgba(255,255,255,0.78)',
        boxShadow: '0 14px 36px rgba(0,0,0,0.72), 0 0 24px rgba(236,72,153,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 25,
        pointerEvents: 'none',
      }}
    >
      {/* Inner 30-yard dashed ring */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 22,
          borderRadius: '50%',
          border: '1.5px dashed rgba(255,255,255,0.55)',
        }}
      />
      {/* OFF / ON labels */}
      <span
        style={{
          position: 'absolute',
          left: 16,
          top: '50%',
          transform: 'translateY(-50%)',
          fontSize: 13,
          fontWeight: 900,
          color: '#FFFFFF',
          letterSpacing: '0.06em',
        }}
      >
        OFF
      </span>
      <span
        style={{
          position: 'absolute',
          right: 18,
          top: '50%',
          transform: 'translateY(-50%)',
          fontSize: 13,
          fontWeight: 900,
          color: '#FFFFFF',
          letterSpacing: '0.06em',
        }}
      >
        ON
      </span>
      {/* Yellow center pitch rectangle */}
      <div
        aria-hidden="true"
        style={{
          width: 12,
          height: 36,
          borderRadius: 2,
          background: '#FFE800',
          border: '1px solid #0B1120',
          boxShadow: '0 0 8px rgba(255,232,0,0.65)',
        }}
      />
      {/* Fielder dots */}
      {pts.slice(0, 11).map((p, idx) => (
        <div
          key={idx}
          style={{
            position: 'absolute',
            left: `${Math.max(10, Math.min(90, p.x))}%`,
            top: `${Math.max(10, Math.min(90, p.y))}%`,
            width: 10,
            height: 10,
            marginLeft: -5,
            marginTop: -5,
            borderRadius: '50%',
            background: '#FFFFFF',
            border: '1.5px solid #0A0A0A',
            boxShadow: '0 1px 4px rgba(0,0,0,0.6)',
          }}
        />
      ))}
    </div>
  );
}

/**
 * IPL Broadcast Scoreboard Strip (`wc-16x9-pro`) matching video `20261231-1801-28.7680610_9ce553a7.mp4`.
 * Features glossy black logo caps, vibrant yellow batters/score blocks, royal-blue stat column,
 * hot-pink bowler/balls strip, plus inline takeovers for Rates, Timeline, Result,
 * Mini Partnership, Mini Comparison, Mini Field Position, and 3D lightning-blue event sweeps.
 */
export const Wc16x9ScoreboardBar = memo(function Wc16x9ScoreboardBar({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  leftTeamColor: _leftTeamColor,
  rightTeamColor: _rightTeamColor,
  showTeamLogo = true,
  runs,
  wickets,
  oversText,
  maxOvers = 20,
  crr,
  rrr,
  needRuns,
  needBalls,
  tossWinnerLabel,
  tournamentName,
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
  bannerMessage,
  inBarMode = 'NORMAL',
  miniPartnership,
  miniComparison,
  showMiniFieldBadge = false,
  fieldSpots,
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

  // Keep IPL theme colors strictly fixed (never overridden by per-team colors)
  const pal = useMemo(() => {
    const t1 = '#F5EC14';
    const t2 = '#EC1582';
    return {
      t1,
      t1Dark: shadeHex(t1, -0.14),
      t1Text: '#0B0F19',
      t1Sub: '#1E293B',
      t2,
      t2Dark: shadeHex(t2, -0.16),
      t2Text: '#FFFFFF',
      t2Sub: 'rgba(255,255,255,0.92)',
      blueMain: '#091BFF',
      blueDark: '#040C9E',
    };
  }, []);

  const leftCode = formatTeamCode(batTeamCode, batTeamName);
  const rightCode = formatTeamCode(bowlTeamCode, bowlTeamName);
  const displayCrr = crr && crr.trim() ? crr.trim() : computeFallbackCrr(runs, oversText);
  const displayRrr = rrr && rrr.trim() ? rrr.trim() : '0';
  const cleanOvers = oversText && oversText.trim() ? oversText.trim() : '0.0';
  const cleanMaxOvers = maxOvers || 20;

  const hasTopHood = Boolean(topHoodStats && topHoodStats.title);
  const stageHeight = BAR_HEIGHT + (hasTopHood ? TOP_HOOD_HEIGHT : 0) + (showMiniFieldBadge ? 172 : 0);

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
  const ballSize = Math.max(24, Math.min(44, Math.floor((410 - ballGap * (slotCount - 1)) / slotCount)));
  const ballHeight = Math.min(38, Math.max(24, ballSize - 4));

  const rawEventType = (activeEvent?.type || '').trim().toUpperCase();
  const hasActiveEvent = Boolean(activeEvent && rawEventType && rawEventType !== 'NONE');
  const eventLabel = rawEventType.replace(/_/g, ' ');
  const isWicketEvent = rawEventType.includes('WICKET') || rawEventType === 'OUT';

  const centerTop = (centerTopLabel ?? 'CRR').toUpperCase();
  const centerBottom = (centerBottomLabel ?? displayCrr).toUpperCase();
  const isTargetChase = centerTop === 'TARGET';
  const resolvedRrr = useMemo(() => {
    const clean = String(rrr ?? '').trim();
    if (clean && clean !== '-' && clean !== '0' && clean !== '0.00' && clean !== 'NaN') return clean;
    if (typeof needRuns === 'number' && typeof needBalls === 'number' && needBalls > 0) {
      return Math.max(0, (needRuns / needBalls) * 6).toFixed(2);
    }
    return clean && clean !== '-' && clean !== 'NaN' ? clean : '0.00';
  }, [rrr, needRuns, needBalls]);

  // Animated rotating center box slides: TOSS -> CRR -> TOURNAMENT (one at a time)
  const centerSlides = useMemo(() => {
    const canCycle =
      centerTop === 'TOSS' ||
      centerTop === 'CRR' ||
      centerTop === 'TOURNAMENT';
    if (!canCycle) {
      return [
        {
          key: `${centerTop}-${centerBottom}`,
          label: centerTop,
          value: centerBottom,
          kind: 'DEFAULT' as const,
        },
      ];
    }
    const items: Array<{
      key: string;
      label: string;
      value: string;
      kind: 'TOSS' | 'CRR' | 'TOURNAMENT' | 'DEFAULT';
    }> = [];
    const cleanToss = (tossWinnerLabel || (centerTop === 'TOSS' ? centerBottom : '')).trim().toUpperCase();
    const cleanTour = (tournamentName || '').trim().toUpperCase();
    if (cleanToss) {
      items.push({ key: 'TOSS', label: 'TOSS', value: cleanToss, kind: 'TOSS' });
    }
    items.push({ key: 'CRR', label: 'CRR', value: displayCrr, kind: 'CRR' });
    if (cleanTour) {
      items.push({ key: 'TOURNAMENT', label: 'TOURNAMENT', value: cleanTour, kind: 'TOURNAMENT' });
    }
    return items;
  }, [centerTop, centerBottom, tossWinnerLabel, tournamentName, displayCrr]);

  const [centerSlideIdx, setCenterSlideIdx] = useState(0);
  useEffect(() => {
    if (compact || centerSlides.length <= 1) {
      setCenterSlideIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCenterSlideIdx((prev) => (prev + 1) % centerSlides.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [compact, centerSlides.length]);

  const activeCenterSlide = centerSlides[centerSlideIdx % centerSlides.length] ?? {
    key: 'CRR',
    label: centerTop,
    value: centerBottom,
    kind: 'DEFAULT' as const,
  };
  const useWideCenterBox =
    isTargetChase || centerSlides.some((s) => s.kind === 'TOSS' || s.kind === 'TOURNAMENT');

  const resolvedMode =
    bannerMessage && bannerMessage.trim() && inBarMode === 'NORMAL'
      ? 'RESULT'
      : inBarMode;

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden select-none"
      style={{
        height: stageHeight * scale,
        lineHeight: 1.05,
        fontFamily: WCV_FONT,
      }}
    >
      <div
        style={{
          width: BASE_WIDTH,
          height: stageHeight,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        {/* Floating Mini Player Position Hot-Pink Pitch Radar Badge (video 00:48) */}
        {showMiniFieldBadge && <WcvMiniFieldDisc spots={fieldSpots} />}

        {/* Optional Top Stats Hood (e.g. LAST 15 BALLS) */}
        {hasTopHood && topHoodStats && (
          <div
            className={compact ? '' : 'wcv-anim-rise'}
            style={{
              width: 'calc(100% - 372px)',
              height: TOP_HOOD_HEIGHT,
              borderTopLeftRadius: 6,
              borderTopRightRadius: 6,
              background: 'linear-gradient(180deg, #1E2430 0%, #090C12 100%)',
              border: '1.5px solid rgba(255,255,255,0.45)',
              borderBottom: 'none',
              display: 'flex',
              alignItems: 'center',
              padding: '0 24px',
              color: '#FFFFFF',
              boxShadow: '0 -4px 18px rgba(0,0,0,0.55)',
              zIndex: 2,
            }}
          >
            <div
              style={{
                flex: 1.25,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 22,
                fontWeight: 900,
                letterSpacing: '0.04em',
                color: '#FFE800',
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
                  gap: 9,
                  borderLeft: '1.5px solid rgba(255,255,255,0.28)',
                  height: 26,
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{ fontSize: 17, fontWeight: 700, opacity: 0.85 }}>{item.label}</span>
                <span style={{ fontSize: 24, fontWeight: 900, color: '#FFFFFF' }}>{item.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Main Sleek Video-Exact Bottom Score Bar */}
        <div
          className={compact ? '' : 'wcv-anim-rise'}
          style={{
            width: '100%',
            height: BAR_HEIGHT,
            position: 'relative',
            display: 'flex',
            alignItems: 'stretch',
            overflow: 'hidden',
            background: '#05070C',
            borderTop: '2px solid rgba(255,255,255,0.48)',
            borderBottom: '2px solid rgba(255,255,255,0.28)',
            boxShadow: '0 10px 30px rgba(0,0,0,0.75)',
          }}
        >
          {/* 3D Electric Blue Lightning Event Takeover Sweep (video 02:05-02:24) */}
          {hasActiveEvent && activeEvent && (
            <div
              key={activeEvent.id}
              className="wcv-anim-event-bg"
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 30,
                overflow: 'hidden',
                background: isWicketEvent
                  ? 'linear-gradient(105deg, #2B0712 0%, #881337 32%, #0B46B8 62%, #050C2E 100%)'
                  : 'linear-gradient(105deg, #031546 0%, #0744B8 40%, #0EA5E9 58%, #041954 88%, #02091E 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {/* Diagonal lightning accent flashes */}
              <div
                aria-hidden="true"
                className="wcv-anim-shimmer"
                style={{
                  position: 'absolute',
                  top: -20,
                  bottom: -20,
                  left: 0,
                  width: 300,
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(125,211,252,0.55) 45%, rgba(255,255,255,0.9) 52%, transparent 100%)',
                }}
              />
              <span
                className="wcv-anim-event-text"
                style={{
                  position: 'relative',
                  zIndex: 2,
                  fontSize: eventLabel.length > 10 ? 44 : 62,
                  fontWeight: 900,
                  fontStyle: 'italic',
                  color: '#FFFFFF',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  whiteSpace: 'nowrap',
                  textShadow:
                    '0 4px 0 #075985, 0 8px 20px rgba(0,0,0,0.75), 0 0 28px rgba(56,189,248,0.85)',
                }}
              >
                {eventLabel}
              </span>
            </div>
          )}

          {/* Subtle animated top specular border flow across full score bar */}
          {!compact && (
            <div
              aria-hidden="true"
              className="wcv-anim-border-flow pointer-events-none"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 3,
                zIndex: 14,
                backgroundImage:
                  'linear-gradient(90deg, rgba(255,255,255,0.28) 0%, #FACC15 25%, #FFFFFF 44%, #0B5CF5 65%, #F59E0B 82%, rgba(255,255,255,0.28) 100%)',
              }}
            />
          )}

          {/* Periodic glossy broadcast light sheen sweep across the entire bar */}
          {!compact && (
            <div
              aria-hidden="true"
              className="wcv-anim-bar-sheen pointer-events-none"
              style={{
                position: 'absolute',
                top: -20,
                bottom: -20,
                left: 0,
                width: 240,
                zIndex: 12,
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.24) 50%, transparent 100%)',
              }}
            />
          )}

          {/* 1. Far-Left Dark Metallic Team Wing with Chevrons + Logo + Team Code */}
          <div
            style={{
              width: 186,
              flexShrink: 0,
              position: 'relative',
              overflow: 'hidden',
              background: 'linear-gradient(180deg, #1E2430 0%, #0A0D14 52%, #040508 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-start',
              gap: 10,
              paddingLeft: 18,
              paddingRight: 10,
              borderRight: '1.5px solid rgba(255,255,255,0.18)',
            }}
          >
            {/* Subtle yellow/royal-blue diagonal chevron accents behind left logo */}
            <svg
              viewBox="0 0 186 96"
              aria-hidden="true"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            >
              <polygon points="0,0 72,0 32,96 0,96" fill="#0B5CF5" opacity="0.52" />
              <polygon points="0,12 52,48 0,84" fill="#FACC15" opacity="0.92" />
              <polygon points="0,0 24,0 60,48 24,96 0,96 34,48" fill="#0B5CF5" opacity="0.72" />
            </svg>
            <div className="relative z-10 flex items-center justify-center shrink-0">
              <WcvCapLogo src={batTeamLogo} alt={leftCode} showTeamLogo={showTeamLogo} />
            </div>
            <span
              className="relative z-10 uppercase"
              style={{
                fontSize: leftCode.length > 4 ? 22 : 27,
                fontWeight: 900,
                color: '#FFFFFF',
                letterSpacing: '0.03em',
                whiteSpace: 'nowrap',
                textShadow: '0 2px 6px rgba(0,0,0,0.65)',
              }}
            >
              {leftCode}
            </span>
          </div>

          {/* 2. Dark Charcoal Team Score Panel + Royal-Blue Score Box + Overs + Sub-Line */}
          <div
            className={compact ? '' : 'wcv-anim-slide-l'}
            style={{
              width: 454,
              flexShrink: 0,
              background:
                'linear-gradient(180deg, #2B313C 0%, #171B24 46%, #0B0E14 100%)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              padding: '0 18px',
              gap: 4,
              position: 'relative',
              borderRight: '2px solid rgba(255,255,255,0.22)',
            }}
          >
            {/* Subtle diagonal metallic gloss streak */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(118deg, transparent 0%, transparent 56%, rgba(255,255,255,0.12) 64%, transparent 74%)',
                pointerEvents: 'none',
              }}
            />
            <div className="relative z-10" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.02 }}>
                <span
                  style={{
                    fontSize: leftCode.length > 4 ? 25 : 30,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {leftCode}
                </span>
                <span
                  style={{
                    fontSize: 18,
                    fontWeight: 800,
                    color: 'rgba(255,255,255,0.86)',
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                    marginTop: 2,
                  }}
                >
                  {`v ${rightCode}`}
                </span>
              </div>

              {/* Bright Royal-Blue Score Box matching image_781d2143.png */}
              <div
                key={`wcv-score-${runs}-${wickets}`}
                className={compact ? '' : 'wcv-anim-score-pulse'}
                style={{
                  minWidth: 184,
                  height: 50,
                  padding: '0 22px',
                  background: 'linear-gradient(180deg, #1E6BFF 0%, #0952E6 55%, #0638B5 100%)',
                  borderRadius: 3,
                  border: '1.5px solid rgba(191,219,254,0.45)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.42), 0 4px 12px rgba(0,0,0,0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                }}
              >
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 44,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    lineHeight: 1,
                    whiteSpace: 'nowrap',
                    textShadow: '0 2px 4px rgba(0,0,0,0.35)',
                  }}
                >
                  {compact ? <span>{`${runs}-${wickets}`}</span> : <RollingScoreText value={`${runs}-${wickets}`} />}
                </span>
                {isPowerplay && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 3,
                      right: 5,
                      fontSize: 12,
                      fontWeight: 900,
                      color: '#FFE838',
                      lineHeight: 1,
                    }}
                  >
                    P
                  </span>
                )}
              </div>

              <span
                className="tabular-nums"
                style={{
                  fontSize: 27,
                  fontWeight: 900,
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap',
                }}
              >
                {`${cleanOvers}/${cleanMaxOvers}`}
              </span>
            </div>

            {/* Clean Bottom Ticker Line (TARGET + RR in 2nd inn, CRR + Team/Tournament in 1st inn) */}
            <div
              className="relative z-10"
              style={{
                fontSize: 18,
                fontWeight: 800,
                color: 'rgba(255,255,255,0.92)',
                letterSpacing: '0.03em',
                textAlign: 'center',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                lineHeight: 1.15,
              }}
            >
              {bottomText ||
                (isTargetChase
                  ? `TARGET ${centerBottom}  ·  RR ${resolvedRrr}`
                  : `CRR ${displayCrr}  ·  ${tournamentName ? tournamentName.toUpperCase() : batTeamName.toUpperCase()}`)}
            </div>
          </div>

          {/* 3. Right Dynamic Area (Switches cleanly between Normal / Rates / Timeline / Result / Mini Partnership / Mini Comparison) */}
          {resolvedMode === 'MINI_PARTNERSHIP' && miniPartnership ? (
            <div className="flex-1 min-w-0 flex items-stretch wcv-anim-flip-x">
              {/* Yellow Label Block */}
              <div
                style={{
                  width: 320,
                  background: `linear-gradient(180deg, ${pal.t1} 0%, ${pal.t1Dark} 100%)`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: pal.t1Text,
                }}
              >
                <span style={{ fontSize: 25, fontWeight: 900, letterSpacing: '0.03em' }}>CURRENT</span>
                <span style={{ fontSize: 28, fontWeight: 900, letterSpacing: '0.03em' }}>PARTNERSHIP</span>
              </div>
              {/* Blue Big Runs/Balls */}
              <div
                style={{
                  width: 240,
                  background: `linear-gradient(180deg, ${pal.blueMain} 0%, ${pal.blueDark} 100%)`,
                  borderLeft: '2px solid rgba(255,255,255,0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 14,
                  color: '#FFFFFF',
                }}
              >
                <span className="tabular-nums" style={{ fontSize: 52, fontWeight: 900, lineHeight: 1 }}>
                  {miniPartnership.runs}
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1 }}>
                  <span style={{ fontSize: 18, fontWeight: 700, opacity: 0.9 }}>OFF</span>
                  <span className="tabular-nums" style={{ fontSize: 34, fontWeight: 900 }}>
                    {miniPartnership.balls}
                  </span>
                </div>
              </div>
              {/* Blue 2-Row Batter Contributions */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  background: `linear-gradient(180deg, ${pal.blueMain} 0%, ${pal.blueDark} 100%)`,
                  borderLeft: '2px solid rgba(255,255,255,0.28)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  padding: '0 26px',
                  gap: 4,
                  color: '#FFFFFF',
                }}
              >
                {[
                  { name: miniPartnership.batter1Name, r: miniPartnership.batter1Runs, b: miniPartnership.batter1Balls },
                  { name: miniPartnership.batter2Name, r: miniPartnership.batter2Runs, b: miniPartnership.batter2Balls },
                ].map((p, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <span style={{ fontSize: 27, fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name}
                    </span>
                    <div className="tabular-nums" style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexShrink: 0 }}>
                      <span style={{ fontSize: 30, fontWeight: 900 }}>{p.r}</span>
                      <span style={{ fontSize: 21, fontWeight: 600, opacity: 0.88 }}>{p.b}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : resolvedMode === 'MINI_COMPARISON' && miniComparison ? (
            <div className="flex-1 min-w-0 flex items-stretch wcv-anim-flip-x">
              {/* Yellow Label Block */}
              <div
                style={{
                  width: 300,
                  background: `linear-gradient(180deg, ${pal.t1} 0%, ${pal.t1Dark} 100%)`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: pal.t1Text,
                }}
              >
                <span style={{ fontSize: 24, fontWeight: 900, letterSpacing: '0.04em' }}>MATCH</span>
                <span style={{ fontSize: 26, fontWeight: 900, letterSpacing: '0.03em' }}>COMPARISON</span>
              </div>
              {/* Left Team Blue Block */}
              <div
                style={{
                  flex: 1,
                  background: `linear-gradient(180deg, ${pal.blueMain} 0%, ${pal.blueDark} 100%)`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  padding: '0 16px',
                }}
              >
                <span style={{ fontSize: 20, fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                  {miniComparison.leftTeamName}
                </span>
                <span className="tabular-nums" style={{ fontSize: 38, fontWeight: 900, lineHeight: 1.05 }}>
                  {miniComparison.leftScore}
                </span>
              </div>
              {/* White Center Overs Pill */}
              <div
                style={{
                  width: 196,
                  background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 100%)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#0B0F19',
                  borderLeft: '2px solid rgba(0,0,0,0.12)',
                  borderRight: '2px solid rgba(0,0,0,0.12)',
                }}
              >
                <span style={{ fontSize: 19, fontWeight: 900, letterSpacing: '0.04em' }}>AFTER</span>
                <span className="tabular-nums" style={{ fontSize: 25, fontWeight: 900 }}>
                  {miniComparison.afterOversText}
                </span>
              </div>
              {/* Right Team Blue Block */}
              <div
                style={{
                  flex: 1,
                  background: `linear-gradient(180deg, ${pal.blueMain} 0%, ${pal.blueDark} 100%)`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  padding: '0 16px',
                }}
              >
                <span style={{ fontSize: 20, fontWeight: 800, textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                  {miniComparison.rightTeamName}
                </span>
                <span className="tabular-nums" style={{ fontSize: 38, fontWeight: 900, lineHeight: 1.05 }}>
                  {miniComparison.rightScore}
                </span>
              </div>
            </div>
          ) : (
            <>
              {/* Royal-Blue Batters Panel matching image_781d2143.png */}
              <div
                style={{
                  width: 440,
                  flexShrink: 0,
                  background: 'linear-gradient(180deg, #0D5CFF 0%, #0744D6 55%, #042FA1 100%)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  padding: '0 22px',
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
                      height: 44,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      opacity: bat.dimmed ? 0.5 : 1,
                      transition: 'opacity 200ms ease',
                      borderTop: idx === 1 ? '1.5px solid rgba(147,224,255,0.72)' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                      <div style={{ width: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        {bat.active && !bat.dimmed ? (
                          <div className={compact ? '' : 'wcv-anim-bat-pulse'}>
                            <WcvStrikerBatIcon color="#FFE838" />
                          </div>
                        ) : null}
                      </div>
                      <span
                        style={{
                          fontSize: 29,
                          fontWeight: 900,
                          color: '#FFFFFF',
                          textTransform: 'uppercase',
                          letterSpacing: '0.02em',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {bat.name}
                      </span>
                    </div>
                    <div className="tabular-nums" style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexShrink: 0, color: '#FFFFFF' }}>
                      <span style={{ fontSize: 34, fontWeight: 900, lineHeight: 1 }}>{bat.r}</span>
                      <span style={{ fontSize: 23, fontWeight: 700, lineHeight: 1, color: 'rgba(224,242,254,0.92)', minWidth: 24, textAlign: 'right' }}>
                        {bat.b}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {resolvedMode === 'RESULT' && bannerMessage ? (
                /* Blue Full-Width Winner Result Takeover (video 00:09-00:12) */
                <div
                  className="flex-1 min-w-0 flex items-center justify-center px-8 relative overflow-hidden wcv-anim-ribbon-wipe"
                  style={{
                    background: `linear-gradient(90deg, ${pal.blueMain} 0%, ${pal.blueDark} 60%, #05082A 100%)`,
                    borderLeft: '2px solid rgba(255,255,255,0.28)',
                  }}
                >
                  <div
                    aria-hidden="true"
                    className="wcv-anim-shimmer"
                    style={{
                      position: 'absolute',
                      top: -10,
                      bottom: -10,
                      left: 0,
                      width: 240,
                      background:
                        'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.28) 50%, transparent 100%)',
                    }}
                  />
                  <span
                    style={{
                      position: 'relative',
                      zIndex: 2,
                      fontSize: bannerMessage.length > 34 ? 26 : 34,
                      fontWeight: 900,
                      color: '#FFFFFF',
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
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
                  {/* Warm Amber-Gold Center Info Block matching image_781d2143.png (shows TARGET | RR in 2nd inn) */}
                  {(() => {
                    const slide = activeCenterSlide;
                    const isTextSlide = slide.kind === 'TOSS' || slide.kind === 'TOURNAMENT';
                    const valLen = slide.value.length;
                    const textFontSize =
                      valLen > 28 ? 13 : valLen > 20 ? 14.5 : valLen > 14 ? 16 : valLen > 9 ? 18 : 21;
                    const numericFontSize =
                      valLen > 14 ? 15 : valLen > 10 ? 19 : valLen > 7 ? 24 : 35;
                    return (
                      <div
                        style={{
                          width: useWideCenterBox ? 228 : 196,
                          flexShrink: 0,
                          overflow: 'hidden',
                          boxSizing: 'border-box',
                          background: 'linear-gradient(180deg, #FFD447 0%, #F59E0B 100%)',
                          borderLeft: '2px solid rgba(0,0,0,0.22)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: isTextSlide ? '4px 10px' : '2px 8px',
                          color: '#0A0A0A',
                          textAlign: 'center',
                          perspective: 420,
                        }}
                      >
                        {isTargetChase ? (
                          <div
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 10,
                            }}
                          >
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                              <span
                                style={{
                                  fontSize: 17,
                                  fontWeight: 900,
                                  letterSpacing: '0.04em',
                                  lineHeight: 1.05,
                                  color: '#0A0A0A',
                                }}
                              >
                                TARGET
                              </span>
                              <span
                                className="tabular-nums"
                                style={{
                                  fontSize: 32,
                                  fontWeight: 900,
                                  lineHeight: 1.02,
                                  color: '#0A0A0A',
                                  marginTop: 2,
                                }}
                              >
                                {centerBottom}
                              </span>
                            </div>
                            <div
                              aria-hidden="true"
                              style={{
                                width: 1.5,
                                height: 48,
                                background: 'rgba(10,10,10,0.28)',
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                              <span
                                style={{
                                  fontSize: 17,
                                  fontWeight: 900,
                                  letterSpacing: '0.04em',
                                  lineHeight: 1.05,
                                  color: '#0A0A0A',
                                }}
                              >
                                RR
                              </span>
                              <span
                                className="tabular-nums"
                                style={{
                                  fontSize: 32,
                                  fontWeight: 900,
                                  lineHeight: 1.02,
                                  color: '#0A2599',
                                  marginTop: 2,
                                }}
                              >
                                {resolvedRrr}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div
                            key={slide.key}
                            className={compact ? '' : 'wcv-anim-slot'}
                            style={{
                              width: '100%',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: isTextSlide ? 3 : 1,
                            }}
                          >
                            <span
                              style={{
                                fontSize: isTextSlide ? 15 : slide.label.length > 8 ? 17 : 21,
                                fontWeight: 900,
                                letterSpacing: '0.05em',
                                lineHeight: 1.05,
                                color: '#0A0A0A',
                                whiteSpace: 'nowrap',
                                maxWidth: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {slide.label}
                            </span>
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: isTextSlide ? textFontSize : numericFontSize,
                                fontWeight: 900,
                                lineHeight: isTextSlide ? 1.14 : 1.02,
                                color: '#0A0A0A',
                                maxWidth: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                display: isTextSlide ? '-webkit-box' : 'block',
                                WebkitLineClamp: isTextSlide ? 2 : undefined,
                                WebkitBoxOrient: isTextSlide ? 'vertical' : undefined,
                                whiteSpace: isTextSlide ? 'normal' : 'nowrap',
                                wordBreak: isTextSlide ? 'break-word' : undefined,
                              }}
                            >
                              {slide.value}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Solid Hot-Pink Right Block (NEED RUNS / BALLS OR Bowler + 6 Balls OR TIMELINE) */}
                  {resolvedMode === 'RATES' ? (
                    <div
                      className="flex-1 min-w-0 flex items-stretch wcv-anim-flip-x"
                      style={{
                        background: `linear-gradient(180deg, ${pal.t2} 0%, ${pal.t2Dark} 100%)`,
                        borderLeft: '2px solid rgba(255,255,255,0.22)',
                        color: pal.t2Text,
                      }}
                    >
                      <div className="flex-1 flex flex-col items-center justify-center px-4">
                        <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: '0.05em' }}>
                          NEED RUNS
                        </span>
                        <span
                          className="tabular-nums"
                          style={{ fontSize: 38, fontWeight: 900, lineHeight: 1, color: '#FFE800' }}
                        >
                          {Math.max(0, needRuns ?? 0)}
                        </span>
                      </div>
                      <div className="flex-1 flex flex-col items-center justify-center px-4 border-l border-white/25">
                        <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: '0.05em' }}>
                          BALLS
                        </span>
                        <span className="tabular-nums" style={{ fontSize: 38, fontWeight: 900, lineHeight: 1 }}>
                          {Math.max(0, needBalls ?? 0)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: 'linear-gradient(180deg, #FFF275 0%, #FACC15 55%, #EAB308 100%)',
                        borderLeft: '2px solid rgba(0,0,0,0.18)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        padding: '0 18px',
                        gap: 5,
                      }}
                    >
                      {/* Top Header: Bowler Name + Figs OR TIMELINE Badge */}
                      {resolvedMode === 'TIMELINE' ? (
                        <div className="flex items-center justify-start">
                          <span
                            style={{
                              padding: '2px 12px',
                              borderRadius: 2,
                              background: '#0A0A0A',
                              color: '#FFE800',
                              fontSize: 20,
                              fontWeight: 900,
                              letterSpacing: '0.05em',
                            }}
                          >
                            TIMELINE
                          </span>
                        </div>
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            opacity: overCompletedDimmed ? 0.5 : 1,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 29,
                              fontWeight: 900,
                              color: '#0A0A0A',
                              textTransform: 'uppercase',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {bowlerName || 'BOWLER'}
                          </span>
                          <div className="tabular-nums" style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexShrink: 0, color: '#0A0A0A' }}>
                            <span style={{ fontSize: 31, fontWeight: 900, lineHeight: 1 }}>
                              {formatFiguresCompact(bowlerFigs)}
                            </span>
                            <span style={{ fontSize: 22, fontWeight: 800, lineHeight: 1, color: '#1E293B' }}>
                              {bowlerOvers || '0.0'}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Bigger Ball-by-Ball Boxes with BIG pure WHITE dot for dot balls */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: ballGap,
                          opacity: overCompletedDimmed ? 0.5 : 1,
                        }}
                      >
                        {visibleBallSlots.map((ball, idx) => {
                          if (!ball) {
                            return (
                              <div
                                key={`wcv-empty-${idx}`}
                                style={{
                                  width: ballSize,
                                  height: ballHeight,
                                  background: '#FFFDF0',
                                  border: '1.5px solid rgba(10,10,10,0.28)',
                                  borderRadius: 3,
                                  flexShrink: 0,
                                }}
                              />
                            );
                          }

                          const upper = String(ball.label || '0').trim().toUpperCase();
                          const isWicket =
                            Boolean(ball.isWicket) || upper === 'W' || upper === 'OUT' || upper.startsWith('W+');
                          const isFour = Boolean(ball.isBoundary4) || upper === '4';
                          const isSix = Boolean(ball.isBoundary6) || upper === '6';
                          const isExtra = upper.includes('WD') || upper.includes('NB');
                          const isDot = upper === '0' || upper === '•' || upper === '.';

                          let bg = '#FFFFFF';
                          let fg = '#0A0A0A';
                          let border = '1.5px solid #0A0A0A';

                          if (isWicket) {
                            bg = '#DC2626';
                            fg = '#FFFFFF';
                            border = '1.5px solid #7F1D1D';
                          } else if (isSix) {
                            bg = '#0952E6';
                            fg = '#FFFFFF';
                            border = '1.5px solid #1E3A8A';
                          } else if (isFour) {
                            bg = '#16A34A';
                            fg = '#FFFFFF';
                            border = '1.5px solid #14532D';
                          } else if (isExtra) {
                            bg = '#1E293B';
                            fg = '#FFFFFF';
                            border = '1.5px solid #0A0A0A';
                          } else if (isDot) {
                            bg = '#0F172A';
                            fg = '#FFFFFF';
                            border = '1.5px solid #FFFFFF';
                          }

                          const baseFont = upper.length > 2 ? 13 : upper.length === 2 ? 17 : 24;
                          const fontSize = Math.max(11, Math.round((baseFont * ballSize) / 44));
                          const dotDiameter = Math.max(14, Math.round((22 * ballHeight) / 38));

                          return (
                            <div
                              key={ball.id || `${upper}-${idx}`}
                              className={compact ? 'tabular-nums' : 'tabular-nums wcv-anim-ball'}
                              style={{
                                width: ballSize,
                                height: ballHeight,
                                background: bg,
                                color: fg,
                                border,
                                borderRadius: 3,
                                fontSize,
                                fontWeight: 900,
                                lineHeight: 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {isDot ? (
                                <span
                                  aria-label="Dot ball"
                                  style={{
                                    width: dotDiameter,
                                    height: dotDiameter,
                                    borderRadius: '50%',
                                    background: '#FFFFFF',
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
                  )}
                </>
              )}
            </>
          )}

          {/* 4. Far-Right Dark Metallic Team Wing with Chevrons + Team Code + Logo */}
          <div
            style={{
              width: 186,
              flexShrink: 0,
              position: 'relative',
              overflow: 'hidden',
              background: 'linear-gradient(180deg, #1E2430 0%, #0A0D14 52%, #040508 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 10,
              paddingLeft: 10,
              paddingRight: 18,
              borderLeft: '1.5px solid rgba(255,255,255,0.18)',
            }}
          >
            {/* Subtle yellow/royal-blue diagonal chevron accents behind right logo */}
            <svg
              viewBox="0 0 186 96"
              aria-hidden="true"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            >
              <polygon points="186,0 114,0 154,96 186,96" fill="#0B5CF5" opacity="0.52" />
              <polygon points="186,12 134,48 186,84" fill="#FACC15" opacity="0.92" />
              <polygon points="186,0 162,0 126,48 162,96 186,96 152,48" fill="#0B5CF5" opacity="0.72" />
            </svg>
            <span
              className="relative z-10 uppercase"
              style={{
                fontSize: rightCode.length > 4 ? 22 : 27,
                fontWeight: 900,
                color: '#FFFFFF',
                letterSpacing: '0.03em',
                whiteSpace: 'nowrap',
                textShadow: '0 2px 6px rgba(0,0,0,0.65)',
              }}
            >
              {rightCode}
            </span>
            <div className="relative z-10 flex items-center justify-center shrink-0">
              <WcvCapLogo src={bowlTeamLogo} alt={rightCode} showTeamLogo={showTeamLogo} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
