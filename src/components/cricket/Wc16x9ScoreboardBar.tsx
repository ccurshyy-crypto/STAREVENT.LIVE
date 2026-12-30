import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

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
const BAR_HEIGHT = 68;
const TOP_HOOD_HEIGHT = 44;
const SUB_STRIP_HEIGHT = 32;

function formatTeamCode(code: string, name: string): string {
  const clean = (code || name || '').trim().toUpperCase();
  return clean.slice(0, 5) || 'TEAM';
}

function formatScorePair(runs: number, wickets: number): string {
  return `${runs}-${wickets}`;
}

function formatFiguresCompact(figs: string): string {
  const cleaned = (figs || '0-0').trim().replace(/\s*-\s*/g, '-');
  return cleaned || '0-0';
}

function formatBowlerOversClean(ov: string): string {
  const raw = String(ov ?? '0.0').trim();
  if (!raw) return '0.0';
  return raw.includes('.') ? raw : `${raw}.0`;
}

function computeFallbackCrr(runs: number, oversText: string): string {
  const parts = String(oversText || '0').split('.');
  const completedOvers = Number(parts[0]) || 0;
  const extraBalls = Number(parts[1]) || 0;
  const totalOvers = completedOvers + extraBalls / 6;
  if (totalOvers <= 0) return '0.00';
  return (runs / totalOvers).toFixed(2);
}

/** Sleek tilted golden cricket bat icon for the active striker */
function YellowBatIcon() {
  return (
    <svg
      width="18"
      height="32"
      viewBox="0 0 18 32"
      style={{ display: 'inline-block', flexShrink: 0, transform: 'rotate(18deg)' }}
      aria-hidden="true"
    >
      {/* Bat Handle */}
      <rect x="7.5" y="1" width="3" height="9" rx="1.2" fill="#FDE047" />
      <rect x="7.2" y="1" width="3.6" height="3.2" rx="1" fill="#FACC15" />
      {/* Bat Blade */}
      <path
        d="M5.5 10.5C5.5 9.8 6.1 9.3 6.8 9.3H11.2C11.9 9.3 12.5 9.8 12.5 10.5L13.4 26.8C13.4 28.4 12.1 29.8 10.4 29.8H7.6C5.9 29.8 4.6 28.4 4.6 26.8L5.5 10.5Z"
        fill="#FFE600"
      />
      {/* Subtle blade ridge */}
      <line x1="9" y1="11" x2="9" y2="27" stroke="#EAB308" strokeWidth="1" opacity="0.65" />
    </svg>
  );
}

/**
 * Sleek Midnight-Indigo / Electric-Violet / Cyan / Gold Broadcast Scoreboard Strip (`wc-16x9-pro`).
 * Keeps full live English match details (Team, Score, Overs, P badge, CRR, Batters + yellow bat, Bowler).
 */
export const Wc16x9ScoreboardBar = memo(function Wc16x9ScoreboardBar({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  showTeamLogo = false,
  runs,
  wickets,
  oversText,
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
  overCompletedDimmed = false,
  bottomText,
  showSubStrip = false,
  bannerMessage,
  topHoodStats,
  activeEvent,
  inningsFours = 0,
  inningsSixes = 0,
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

  const leftCode = formatTeamCode(batTeamCode, batTeamName);
  const rightCode = formatTeamCode(bowlTeamCode, bowlTeamName);
  const displayCrr = crr && crr.trim() ? crr.trim() : computeFallbackCrr(runs, oversText);
  const leftLogoSrc = showTeamLogo && batTeamLogo ? batTeamLogo : STAR_EVENT_LIVE_LOGO;
  const rightLogoSrc = showTeamLogo && bowlTeamLogo ? bowlTeamLogo : STAR_EVENT_LIVE_LOGO;
  const hasTopHood = Boolean(topHoodStats && topHoodStats.title);
  const hasSubStrip = Boolean(showSubStrip && bottomText && bottomText.trim());
  const totalHeight =
    BAR_HEIGHT +
    (hasTopHood ? TOP_HOOD_HEIGHT : 0) +
    (hasSubStrip ? SUB_STRIP_HEIGHT + 4 : 0);

  const rawEventType = (activeEvent?.type || '').trim().toUpperCase();
  const hasActiveEvent = Boolean(activeEvent && rawEventType && rawEventType !== 'NONE');
  const isFourEvent = rawEventType.includes('FOUR') || rawEventType === '4';
  const isSixEvent = rawEventType.includes('SIX') || rawEventType === '6';
  const isWicketEvent = rawEventType.includes('WICKET') || rawEventType === 'OUT';

  const eventLabel = rawEventType.replace(/_/g, ' ');
  const eventColor = isWicketEvent
    ? '#FFF033'
    : isSixEvent
      ? '#22E3FF'
      : '#FFE600';
  const eventGlow = isWicketEvent
    ? '0 0 22px rgba(255, 240, 51, 0.92), 0 0 42px rgba(255, 200, 0, 0.58), 0 3px 10px rgba(40, 0, 90, 0.85)'
    : isSixEvent
      ? '0 0 24px rgba(34, 227, 255, 0.88), 0 0 42px rgba(34, 227, 255, 0.45), 0 3px 10px rgba(0, 10, 60, 0.85)'
      : '0 0 22px rgba(255, 230, 0, 0.88), 0 0 42px rgba(255, 190, 0, 0.5), 0 3px 10px rgba(40, 0, 90, 0.85)';
  const eventGlyph = isFourEvent ? '4' : isSixEvent ? '6' : isWicketEvent ? 'W' : '';
  // Video 00:02-00:04 shows WICKET as a clean full-bar laser sweep with no top counter pill
  const eventCounterPill = isFourEvent
    ? { label: 'FOURS - THIS INNINGS', value: inningsFours, accent: '#FFE600' }
    : isSixEvent
      ? { label: 'SIXES - THIS INNINGS', value: inningsSixes, accent: '#22E3FF' }
      : null;

  const extraPillHeight = hasActiveEvent && eventCounterPill ? 76 : 0;
  const renderHeight = Math.max(totalHeight, BAR_HEIGHT + extraPillHeight);

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden select-none"
      style={{
        height: renderHeight * scale,
        lineHeight: 1.05,
        fontFamily: "'Montserrat', 'Inter', system-ui, sans-serif",
      }}
    >
      <style>{`
        @keyframes wcScoreBarRise {
          0% { opacity: 0; transform: translateY(18px); }
          100% { opacity: 1; transform: translateY(0px); }
        }
        @keyframes wcEventStageTimeline {
          0% { opacity: 0; clip-path: inset(0 100% 0 0); }
          11% { opacity: 1; clip-path: inset(0 0% 0 0); }
          84% { opacity: 1; clip-path: inset(0 0% 0 0); }
          100% { opacity: 0; clip-path: inset(0 0 0 100%); }
        }
        @keyframes wcEventBgGradientShift {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes wcEventCoreGlow {
          0% { opacity: 0; transform: scaleX(0.4); }
          16% { opacity: 0.95; transform: scaleX(1.05); }
          50% { opacity: 0.8; transform: scaleX(0.95); }
          80% { opacity: 0.95; transform: scaleX(1.08); }
          100% { opacity: 0; transform: scaleX(1.25); }
        }
        @keyframes wcLaserStreamWhipA {
          0% { stroke-dashoffset: 1850; opacity: 0; }
          10% { opacity: 1; }
          35% { stroke-dashoffset: 0; opacity: 1; }
          78% { stroke-dashoffset: -120; opacity: 0.92; }
          100% { stroke-dashoffset: -1900; opacity: 0; }
        }
        @keyframes wcLaserStreamWhipB {
          0% { stroke-dashoffset: -1850; opacity: 0; }
          12% { opacity: 0.95; }
          42% { stroke-dashoffset: 0; opacity: 1; }
          76% { stroke-dashoffset: 140; opacity: 0.9; }
          100% { stroke-dashoffset: 1900; opacity: 0; }
        }
        @keyframes wcEventShimmerSweep {
          0% { transform: translateX(-420px) skewX(-28deg); opacity: 0; }
          18% { opacity: 0.95; }
          48% { transform: translateX(1820px) skewX(-28deg); opacity: 0.85; }
          58% { opacity: 0; }
          72% { transform: translateX(-420px) skewX(-28deg); opacity: 0; }
          82% { opacity: 0.9; }
          100% { transform: translateX(1820px) skewX(-28deg); opacity: 0; }
        }
        @keyframes wcEventTextPopHoldExit {
          0% { opacity: 0; transform: scale(0.76); letter-spacing: 0.28em; }
          12% { opacity: 1; transform: scale(1.08); letter-spacing: 0.06em; }
          20% { opacity: 1; transform: scale(1); letter-spacing: 0.08em; }
          80% { opacity: 1; transform: scale(1.02); letter-spacing: 0.09em; }
          100% { opacity: 0; transform: scale(1.18); letter-spacing: 0.16em; }
        }
        @keyframes wcGlyphSideDriftLeft {
          0% { transform: translateX(36px) skewX(-12deg); opacity: 0; }
          16% { opacity: 0.34; }
          80% { transform: translateX(-18px) skewX(-12deg); opacity: 0.28; }
          100% { transform: translateX(-54px) skewX(-12deg); opacity: 0; }
        }
        @keyframes wcGlyphSideDriftRight {
          0% { transform: translateX(-36px) skewX(-12deg); opacity: 0; }
          16% { opacity: 0.34; }
          80% { transform: translateX(18px) skewX(-12deg); opacity: 0.28; }
          100% { transform: translateX(54px) skewX(-12deg); opacity: 0; }
        }
        @keyframes wcStatPillRise {
          0% { opacity: 0; transform: translateY(28px) scale(0.92); }
          100% { opacity: 1; transform: translateY(0px) scale(1); }
        }
      `}</style>
      <div
        style={{
          width: BASE_WIDTH,
          height: renderHeight,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          padding: '0 36px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 0,
          position: 'relative',
        }}
      >
        {/* Floating Left Event Counter Pill (e.g. FOURS - THIS INNINGS / 7) matching broadcast video */}
        {hasActiveEvent && activeEvent && eventCounterPill && (
          <div
            key={`wc-pill-${activeEvent.id}`}
            style={{
              position: 'absolute',
              left: 114,
              bottom: BAR_HEIGHT + (hasSubStrip ? SUB_STRIP_HEIGHT + 4 : 0),
              width: 266,
              height: 70,
              borderTopLeftRadius: 12,
              borderTopRightRadius: 12,
              background:
                'linear-gradient(135deg, #2D0B86 0%, #4E0A99 52%, #1D0B64 100%)',
              borderTop: `2.5px solid ${eventCounterPill.accent}`,
              borderLeft: '1.5px solid rgba(255,255,255,0.4)',
              borderRight: '1.5px solid rgba(255,255,255,0.4)',
              boxShadow: '0 -8px 26px rgba(24, 6, 86, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '4px 12px',
              gap: 2,
              zIndex: 25,
              animation: 'wcStatPillRise 440ms cubic-bezier(0.22, 1, 0.36, 1) 220ms both',
            }}
          >
            <span
              style={{
                fontSize: 15,
                fontWeight: 800,
                color: '#FFFFFF',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                opacity: 0.94,
              }}
            >
              {eventCounterPill.label}
            </span>
            <span
              style={{
                fontSize: 38,
                fontWeight: 900,
                color: '#FFFFFF',
                lineHeight: 0.95,
                fontVariantNumeric: 'tabular-nums',
                textShadow: `0 0 14px ${eventCounterPill.accent}66`,
              }}
            >
              {eventCounterPill.value}
            </span>
          </div>
        )}
        {/* Optional White/Silver Top Stats Hood (e.g. LAST 15 BALLS) */}
        {hasTopHood && topHoodStats && (
          <div
            style={{
              width: 'calc(100% - 156px)',
              height: TOP_HOOD_HEIGHT,
              borderTopLeftRadius: 10,
              borderTopRightRadius: 10,
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 65%, #DCE2EC 100%)',
              borderBottom: '1px solid rgba(10, 16, 56, 0.14)',
              boxShadow: '0 -4px 16px rgba(4, 6, 36, 0.25)',
              display: 'flex',
              alignItems: 'center',
              padding: '0 26px',
              color: '#0A1038',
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
                fontSize: 25,
                fontWeight: 900,
                letterSpacing: '0.025em',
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
                  borderLeft: '2px solid rgba(10, 16, 56, 0.72)',
                  height: 28,
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    letterSpacing: '0.02em',
                    textTransform: 'uppercase',
                    opacity: 0.92,
                  }}
                >
                  {item.label}
                </span>
                <span
                  style={{
                    fontSize: 27,
                    fontWeight: 900,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Main Sleek Rounded Broadcast Bar */}
        <div
          style={{
            width: '100%',
            height: BAR_HEIGHT,
            borderRadius: 12,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'stretch',
            boxShadow: '0 10px 28px rgba(4, 6, 36, 0.55)',
            background: '#08084A',
            position: 'relative',
            animation: compact ? undefined : 'wcScoreBarRise 380ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
        >
          {/* Inline Event Sweep Overlay (exact video-matched WICKET / FOUR / SIX laser speed-stream) */}
          {hasActiveEvent && activeEvent && (
            <div
              key={activeEvent.id}
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 78,
                right: 78,
                zIndex: 20,
                overflow: 'hidden',
                background:
                  'linear-gradient(90deg, rgba(16, 12, 74, 0.9) 0%, rgba(56, 12, 128, 0.94) 18%, rgba(168, 22, 224, 0.96) 44%, rgba(224, 38, 255, 0.96) 54%, rgba(102, 18, 198, 0.95) 76%, rgba(18, 24, 122, 0.92) 100%)',
                backgroundSize: '140% 100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation:
                  'wcEventStageTimeline 3550ms cubic-bezier(0.22, 1, 0.36, 1) both, wcEventBgGradientShift 3200ms ease-in-out both',
              }}
            >
              {/* Hot Magenta-Pink Radial Center Flare */}
              <div
                style={{
                  position: 'absolute',
                  left: '18%',
                  right: '18%',
                  top: -22,
                  bottom: -22,
                  background:
                    'radial-gradient(ellipse at 50% 50%, rgba(248, 72, 255, 0.78) 0%, rgba(196, 28, 240, 0.42) 48%, rgba(44, 0, 120, 0) 76%)',
                  pointerEvents: 'none',
                  animation: 'wcEventCoreGlow 3550ms ease-in-out both',
                }}
              />

              {/* Giant Tilted Outlined Side Watermark Glyphs (exact match to video 00:02-00:03) */}
              {eventGlyph && (
                <>
                  <div
                    style={{
                      position: 'absolute',
                      left: 16,
                      top: -12,
                      bottom: -12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 78,
                      pointerEvents: 'none',
                      fontSize: 98,
                      fontWeight: 900,
                      lineHeight: 1,
                      color: 'transparent',
                      WebkitTextStroke: '3px rgba(255, 255, 255, 0.52)',
                      animation: 'wcGlyphSideDriftLeft 3550ms cubic-bezier(0.22, 1, 0.36, 1) both',
                    }}
                    aria-hidden="true"
                  >
                    <span>{eventGlyph}</span>
                    <span>{eventGlyph}</span>
                    <span>{eventGlyph}</span>
                  </div>
                  <div
                    style={{
                      position: 'absolute',
                      right: 16,
                      top: -12,
                      bottom: -12,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 78,
                      pointerEvents: 'none',
                      fontSize: 98,
                      fontWeight: 900,
                      lineHeight: 1,
                      color: 'transparent',
                      WebkitTextStroke: '3px rgba(255, 255, 255, 0.52)',
                      animation: 'wcGlyphSideDriftRight 3550ms cubic-bezier(0.22, 1, 0.36, 1) both',
                    }}
                    aria-hidden="true"
                  >
                    <span>{eventGlyph}</span>
                    <span>{eventGlyph}</span>
                    <span>{eventGlyph}</span>
                  </div>
                </>
              )}

              {/* Multi-Layer Whipping Neon Laser Speed-Stream Ribbons (White / Magenta / Cyan) */}
              <svg
                width="1692"
                height="68"
                viewBox="0 0 1692 68"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  filter:
                    'drop-shadow(0 0 8px rgba(240, 66, 255, 0.85)) drop-shadow(0 0 14px rgba(34, 227, 255, 0.65))',
                }}
                aria-hidden="true"
              >
                {/* Electric Magenta / Fuchsia sweeping ribbons */}
                <path
                  d="M-40 16 Q460 0 980 28 T1740 52"
                  fill="none"
                  stroke="#F042FF"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeDasharray="1850"
                  style={{ animation: 'wcLaserStreamWhipA 3550ms cubic-bezier(0.22, 1, 0.36, 1) both' }}
                />
                <path
                  d="M-40 54 Q520 6 1060 36 T1740 18"
                  fill="none"
                  stroke="#FF33CC"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray="1850"
                  style={{ animation: 'wcLaserStreamWhipB 3550ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both' }}
                />
                {/* Crisp Bright White high-speed laser streaks */}
                <path
                  d="M-20 8 Q540 18 1100 50 T1720 62"
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray="1850"
                  style={{ animation: 'wcLaserStreamWhipA 3550ms cubic-bezier(0.22, 1, 0.36, 1) 70ms both' }}
                />
                <path
                  d="M120 4 Q620 26 1160 12 T1740 44"
                  fill="none"
                  stroke="rgba(255,255,255,0.92)"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeDasharray="1850"
                  style={{ animation: 'wcLaserStreamWhipB 3550ms cubic-bezier(0.22, 1, 0.36, 1) 110ms both' }}
                />
                <path
                  d="M-30 34 Q480 48 1020 22 T1740 60"
                  fill="none"
                  stroke="rgba(255,255,255,0.85)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeDasharray="1850"
                  style={{ animation: 'wcLaserStreamWhipA 3550ms cubic-bezier(0.22, 1, 0.36, 1) 160ms both' }}
                />
                {/* Electric Cyan / Sky lower & right-edge curved speed streaks */}
                <path
                  d="M-20 64 Q600 52 1140 28 T1740 6"
                  fill="none"
                  stroke="#22E3FF"
                  strokeWidth="3.8"
                  strokeLinecap="round"
                  strokeDasharray="1850"
                  style={{ animation: 'wcLaserStreamWhipA 3550ms cubic-bezier(0.22, 1, 0.36, 1) 90ms both' }}
                />
                <path
                  d="M260 66 Q820 40 1320 56 T1740 34"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeDasharray="1850"
                  style={{ animation: 'wcLaserStreamWhipB 3550ms cubic-bezier(0.22, 1, 0.36, 1) 140ms both' }}
                />
              </svg>

              {/* Moving Neon Shimmer Sweep Flash (Enter + Exit) */}
              <div
                style={{
                  position: 'absolute',
                  top: -12,
                  bottom: -12,
                  left: 0,
                  width: 340,
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(34,227,255,0.38) 30%, rgba(255,255,255,0.68) 50%, rgba(240,66,255,0.65) 70%, transparent 100%)',
                  pointerEvents: 'none',
                  animation: 'wcEventShimmerSweep 3550ms cubic-bezier(0.22, 1, 0.36, 1) both',
                }}
              />

              {/* Centered Bold Bright Yellow Event Text (WICKET / FOUR / SIX) */}
              <span
                style={{
                  position: 'relative',
                  zIndex: 2,
                  fontSize: eventLabel.length > 10 ? 36 : 52,
                  fontWeight: 900,
                  color: eventColor,
                  textShadow: eventGlow,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                  animation: 'wcEventTextPopHoldExit 3550ms cubic-bezier(0.22, 1, 0.36, 1) both',
                }}
              >
                {eventLabel}
              </span>
            </div>
          )}
          {/* 1. Far Left Lavender End Cap with Rectangular Logo / Badge */}
          <div
            style={{
              width: 78,
              flexShrink: 0,
              background: 'linear-gradient(135deg, #CFC9E3 0%, #ABA3C8 55%, #8D84AF 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRight: '1px solid rgba(255,255,255,0.28)',
              padding: '0 8px',
            }}
          >
            <div
              style={{
                width: 64,
                height: 54,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={leftLogoSrc}
                alt={leftCode}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 2px 5px rgba(10, 12, 36, 0.35))',
                }}
              />
            </div>
          </div>

          {/* 2. Team / Score / Overs / Powerplay Block */}
          <div
            style={{
              width: 356,
              flexShrink: 0,
              position: 'relative',
              background: 'linear-gradient(90deg, #1F1275 0%, #0C0D5C 58%, #070B46 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 28px 0 22px',
              overflow: 'hidden',
            }}
          >
            {/* Subtle Magenta Glow Swoosh Bottom Left */}
            <svg
              width="140"
              height="36"
              viewBox="0 0 140 36"
              style={{ position: 'absolute', left: -12, bottom: -6, pointerEvents: 'none', opacity: 0.72 }}
              aria-hidden="true"
            >
              <path
                d="M0 34 Q48 4 132 32"
                fill="none"
                stroke="#D946EF"
                strokeWidth="3.2"
              />
              <path
                d="M0 36 Q42 14 118 36"
                fill="rgba(217, 70, 239, 0.28)"
              />
            </svg>

            {/* Powerplay 'P' Badge (top-right corner) */}
            {isPowerplay && (
              <span
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  width: 24,
                  height: 24,
                  background: '#C0267A',
                  color: '#FFFFFF',
                  fontSize: 15,
                  fontWeight: 900,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderBottomLeftRadius: 5,
                  zIndex: 2,
                }}
              >
                P
              </span>
            )}

            {/* Batting Team Code (Cyan) */}
            <span
              style={{
                fontSize: leftCode.length >= 4 ? 24 : 29,
                fontWeight: 900,
                color: '#22D3EE',
                letterSpacing: '0.02em',
                position: 'relative',
                zIndex: 1,
                whiteSpace: 'nowrap',
              }}
            >
              {leftCode}
            </span>

            {/* Score (Vibrant Gold-Yellow) */}
            <span
              style={{
                fontSize: 42,
                fontWeight: 900,
                color: '#FFE600',
                letterSpacing: '-0.015em',
                fontVariantNumeric: 'tabular-nums',
                position: 'relative',
                zIndex: 1,
                whiteSpace: 'nowrap',
              }}
            >
              {compact ? (
                <span>{formatScorePair(runs, wickets)}</span>
              ) : (
                <RollingScoreText value={formatScorePair(runs, wickets)} />
              )}
            </span>

            {/* Overs (Cyan) */}
            <span
              style={{
                fontSize: 28,
                fontWeight: 800,
                color: '#22D3EE',
                fontVariantNumeric: 'tabular-nums',
                position: 'relative',
                zIndex: 1,
                whiteSpace: 'nowrap',
                paddingTop: 2,
              }}
            >
              {oversText}
            </span>
          </div>

          {/* 3. White Center Info Panel (TOSS / Team OR CRR / Rate) */}
          <div
            style={{
              width: 174,
              flexShrink: 0,
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 68%, #DCE2EC 100%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 8px',
              color: '#0A1038',
              gap: 2,
              overflow: 'hidden',
            }}
          >
            {centerTopLabel !== '' && (
              <span
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: '#0F172A',
                  whiteSpace: 'nowrap',
                }}
              >
                {centerTopLabel || 'CRR'}
              </span>
            )}
            <span
              style={{
                fontSize:
                  centerTopLabel === ''
                    ? (centerBottomLabel || '').length > 10
                      ? 18
                      : 22
                    : (centerBottomLabel || displayCrr).length > 8
                      ? 17
                      : (centerBottomLabel || displayCrr).length > 5
                        ? 20
                        : 28,
                fontWeight: 900,
                letterSpacing:
                  centerTopLabel === '' || (centerBottomLabel || '').length > 5
                    ? '0.02em'
                    : '-0.01em',
                fontVariantNumeric: 'tabular-nums',
                color: '#0A1038',
                lineHeight: 1.05,
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '100%',
              }}
            >
              {centerBottomLabel || displayCrr}
            </span>
          </div>

          {/* 4. Deep Royal-Blue / Electric-Violet Batters + Bowler Strip */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              position: 'relative',
              background:
                'linear-gradient(90deg, #09066C 0%, #1F008A 26%, #3B0099 54%, #1C0078 78%, #070644 100%)',
              display: 'flex',
              alignItems: 'center',
              overflow: 'hidden',
              padding: '0 26px 0 34px',
            }}
          >
            {/* Left Soft Wing Swoosh */}
            <svg
              width="120"
              height="68"
              viewBox="0 0 120 68"
              style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', opacity: 0.4 }}
              aria-hidden="true"
            >
              <path d="M-10 68 Q28 24 88 68 Z" fill="#C026D3" />
              <path d="M-10 52 Q20 12 62 68" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
            </svg>

            {/* Right Soft Magenta Swoosh behind bowler */}
            <svg
              width="130"
              height="68"
              viewBox="0 0 130 68"
              style={{ position: 'absolute', right: 0, top: 0, pointerEvents: 'none', opacity: 0.36 }}
              aria-hidden="true"
            >
              <path d="M22 0 Q78 24 130 4 L130 68 L62 68 Z" fill="#EC4899" />
            </svg>

            {bannerMessage && bannerMessage.trim() ? (
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  zIndex: 2,
                  padding: '0 24px',
                }}
              >
                <span
                  style={{
                    fontSize: bannerMessage.length > 42 ? 24 : 30,
                    fontWeight: 900,
                    color: '#FFFFFF',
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
                {/* Batter 1 */}
                <div
                  style={{
                    flex: 1.05,
                    minWidth: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingRight: 28,
                    opacity: batter1Dimmed ? 0.55 : 1,
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    {strikerIndex === 1 && <YellowBatIcon />}
                    <span
                      style={{
                        fontSize: 28,
                        fontWeight: 800,
                        color: '#FFFFFF',
                        letterSpacing: '0.015em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        textTransform: 'uppercase',
                      }}
                    >
                      {batter1Name || 'BATTER 1'}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 9,
                      flexShrink: 0,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#FFFFFF',
                    }}
                  >
                    <span style={{ fontSize: 33, fontWeight: 900 }}>{batter1Runs}</span>
                    <span style={{ fontSize: 21, fontWeight: 600, opacity: 0.92 }}>
                      {batter1Balls}
                    </span>
                  </div>
                </div>

                {/* Batter 2 */}
                <div
                  style={{
                    flex: 1.05,
                    minWidth: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingLeft: 18,
                    paddingRight: 34,
                    opacity: batter2Dimmed ? 0.55 : 1,
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    {strikerIndex === 2 && <YellowBatIcon />}
                    <span
                      style={{
                        fontSize: 28,
                        fontWeight: 800,
                        color: '#FFFFFF',
                        letterSpacing: '0.015em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        textTransform: 'uppercase',
                      }}
                    >
                      {batter2Name || 'BATTER 2'}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 9,
                      flexShrink: 0,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#FFFFFF',
                    }}
                  >
                    <span style={{ fontSize: 33, fontWeight: 900 }}>{batter2Runs}</span>
                    <span style={{ fontSize: 21, fontWeight: 600, opacity: 0.92 }}>
                      {batter2Balls}
                    </span>
                  </div>
                </div>

                {/* Diagonal Pink/Blue Arc Divider between Batters and Bowler */}
                <svg
                  width="72"
                  height="68"
                  viewBox="0 0 72 68"
                  style={{
                    position: 'relative',
                    flexShrink: 0,
                    marginLeft: -22,
                    marginRight: -6,
                    zIndex: 2,
                    pointerEvents: 'none',
                  }}
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="wcSlashGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#EC4899" />
                      <stop offset="55%" stopColor="#A855F7" />
                      <stop offset="100%" stopColor="#38BDF8" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M12 -4 Q40 24 64 72"
                    fill="none"
                    stroke="url(#wcSlashGrad)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M4 -4 Q32 28 54 72"
                    fill="none"
                    stroke="rgba(236, 72, 153, 0.38)"
                    strokeWidth="2.5"
                  />
                </svg>

                {/* Bowler Slot */}
                <div
                  style={{
                    width: 382,
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                    paddingLeft: 10,
                    opacity: overCompletedDimmed ? 0.58 : 1,
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <span
                    style={{
                      fontSize: 28,
                      fontWeight: 800,
                      color: '#FFFFFF',
                      letterSpacing: '0.015em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      textTransform: 'uppercase',
                    }}
                  >
                    {bowlerName || 'BOWLER'}
                  </span>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 9,
                      flexShrink: 0,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#FFFFFF',
                    }}
                  >
                    <span style={{ fontSize: 33, fontWeight: 900, color: '#FFFFFF' }}>
                      {formatFiguresCompact(bowlerFigs)}
                    </span>
                    <span style={{ fontSize: 21, fontWeight: 600, color: '#FFFFFF', opacity: 0.94 }}>
                      {formatBowlerOversClean(bowlerOvers)}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 5. Far Right Lavender End Cap with Rectangular Logo / Badge */}
          <div
            style={{
              width: 78,
              flexShrink: 0,
              background: 'linear-gradient(225deg, #CFC9E3 0%, #ABA3C8 55%, #8D84AF 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderLeft: '1px solid rgba(255,255,255,0.28)',
              padding: '0 8px',
            }}
          >
            <div
              style={{
                width: 64,
                height: 54,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={rightLogoSrc}
                alt={rightCode}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 2px 5px rgba(10, 12, 36, 0.35))',
                }}
              />
            </div>
          </div>
        </div>

        {/* Optional slim status strip shown only during Winner / Need / Info modes */}
        {hasSubStrip && (
          <div
            style={{
              height: SUB_STRIP_HEIGHT,
              marginTop: 4,
              padding: '0 32px',
              borderRadius: 8,
              background: 'linear-gradient(90deg, #070B46 0%, #240066 50%, #070B46 100%)',
              border: '1px solid rgba(236, 72, 153, 0.45)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              fontSize: 17,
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
