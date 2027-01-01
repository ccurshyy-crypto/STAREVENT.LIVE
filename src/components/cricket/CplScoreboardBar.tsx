import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Team } from '../../types/cricketSuite';
import type { ScoreboardBottomNeedInfo, ScoreboardPatiBanner } from './TataIplScoreboardBar';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

export interface CplBallEvent {
  id: string;
  label: string;
  isBoundary4?: boolean;
  isBoundary6?: boolean;
  isWicket?: boolean;
  isExtra?: boolean;
}

export interface CplScoreboardBarProps {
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
  isPowerplay?: boolean;
  crr: string;
  rrr?: string;
  target?: number | null;
  needRuns?: number | null;
  needBalls?: number | null;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter1Dimmed?: boolean;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  batter2Dimmed?: boolean;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  overCompletedDimmed?: boolean;
  balls: CplBallEvent[];
  tossText?: string;
  tournamentName?: string;
  tickerTitle?: string;
  winnerInfo?: {
    headline: string;
    badge?: string;
    summaryLine?: string;
  } | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  activeEvent?: {
    id: string | number;
    type: string;
    label?: string;
  } | null;
  compact?: boolean;
}

const BASE_W = 1920;
const BAR_H = 88;
const STAGE_H = 126; // extra vertical headroom so oversized team logos pop above & below bar cleanly
const BAR_TOP = 19; // centers 88px bar inside 126px stage

const CPL_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

function cleanOversLabel(oversText: string): string {
  const s = String(oversText || '0.0').trim();
  if (s.endsWith('.0')) {
    return s.slice(0, -2) || '0';
  }
  return s;
}

function getTeamMonogram(code: string, name: string): string {
  const c = (code || name || 'TM').trim().toUpperCase();
  return c.slice(0, 4);
}

function isIndicText(text: string): boolean {
  return /[\u0900-\u0DFF]/.test(text);
}

function CplCrestBadge({
  logoUrl,
  code,
  name,
  side,
}: {
  logoUrl?: string;
  code: string;
  name: string;
  side: 'left' | 'right';
}) {
  const isLeft = side === 'left';
  if (logoUrl) {
    return (
      <div
        className="flex items-center justify-center shrink-0 pointer-events-none select-none"
        style={{
          width: 118,
          height: 118,
          filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.58))',
        }}
      >
        <img
          src={logoUrl}
          alt={code || name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain block"
        />
      </div>
    );
  }

  return (
    <div
      className="flex flex-col items-center justify-center shrink-0 pointer-events-none select-none"
      style={{
        width: 96,
        height: 108,
        clipPath: 'polygon(50% 0%, 96% 16%, 90% 72%, 50% 100%, 10% 72%, 4% 16%)',
        background: isLeft
          ? 'linear-gradient(160deg, #111827 0%, #05070B 55%, #1E293B 100%)'
          : 'linear-gradient(160deg, #1E1B24 0%, #050507 55%, #2D1014 100%)',
        border: isLeft ? '3px solid #F6D32D' : '3px solid #00D4FF',
        boxShadow: '0 8px 20px rgba(0,0,0,0.6)',
        filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.58))',
      }}
    >
      <span
        style={{
          fontSize: 13,
          fontWeight: 900,
          color: isLeft ? '#F6D32D' : '#00D4FF',
          letterSpacing: '0.08em',
          lineHeight: 1,
          marginBottom: 4,
        }}
      >
        {isLeft ? 'BAT' : 'BWL'}
      </span>
      <span
        style={{
          fontSize: 28,
          fontWeight: 900,
          color: '#FFFFFF',
          letterSpacing: '0.03em',
          lineHeight: 1,
        }}
      >
        {getTeamMonogram(code, name)}
      </span>
    </div>
  );
}

function CplBallPill({ ball, index }: { ball: CplBallEvent; index: number }) {
  const raw = String(ball.label ?? '').trim().toUpperCase();
  const isDot =
    !ball.isWicket &&
    !ball.isBoundary4 &&
    !ball.isBoundary6 &&
    !ball.isExtra &&
    (raw === '0' || raw === '.' || raw === '•' || raw === '');
  const isExtra = Boolean(
    ball.isExtra ||
      raw.includes('WD') ||
      raw.includes('NB') ||
      raw.includes('LB') ||
      raw === 'B' ||
      raw.endsWith('B')
  );
  const isWicket = Boolean(ball.isWicket || raw === 'W' || raw.includes('W+'));
  const isFour = Boolean(!isWicket && (ball.isBoundary4 || raw === '4'));
  const isSix = Boolean(!isWicket && (ball.isBoundary6 || raw === '6'));
  const isWidePill = isExtra && raw.length >= 2;

  if (isDot) {
    return (
      <div
        className="cpl-anim-ball flex items-center justify-center rounded-full shrink-0"
        style={
          {
            width: 31,
            height: 31,
            background: '#FFFFFF',
            border: '2px solid rgba(255,255,255,0.9)',
            boxShadow: '0 2px 6px rgba(0,0,0,0.32)',
            animationDelay: `${Math.min(index * 28, 220)}ms`,
          } as React.CSSProperties
        }
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: '9999px',
            background: '#0038FF',
            border: '2px solid #FFFFFF',
            boxShadow: '0 0 0 1.5px #0038FF',
          }}
        />
      </div>
    );
  }

  if (isFour) {
    return (
      <div
        className="cpl-anim-ball flex items-center justify-center rounded-full shrink-0"
        style={
          {
            width: 31,
            height: 31,
            background: 'linear-gradient(180deg, #1652FF 0%, #002ECC 100%)',
            border: '2px solid #FFFFFF',
            boxShadow: '0 2px 8px rgba(0,46,204,0.55)',
            animationDelay: `${Math.min(index * 28, 220)}ms`,
          } as React.CSSProperties
        }
      >
        <span className="tabular-nums" style={{ fontSize: 19, fontWeight: 900, color: '#FFFFFF', lineHeight: 1 }}>
          4
        </span>
      </div>
    );
  }

  if (isSix) {
    return (
      <div
        className="cpl-anim-ball flex items-center justify-center rounded-full shrink-0"
        style={
          {
            width: 31,
            height: 31,
            background: 'linear-gradient(180deg, #27272A 0%, #050507 100%)',
            border: '2px solid #FFFFFF',
            boxShadow: '0 2px 8px rgba(0,0,0,0.55)',
            animationDelay: `${Math.min(index * 28, 220)}ms`,
          } as React.CSSProperties
        }
      >
        <span className="tabular-nums" style={{ fontSize: 19, fontWeight: 900, color: '#FFFFFF', lineHeight: 1 }}>
          6
        </span>
      </div>
    );
  }

  if (isWicket) {
    return (
      <div
        className="cpl-anim-ball flex items-center justify-center rounded-full shrink-0"
        style={
          {
            minWidth: 31,
            height: 31,
            padding: raw.length > 1 ? '0 7px' : 0,
            background: 'linear-gradient(180deg, #FFF033 0%, #FACC15 100%)',
            border: '2px solid #09090B',
            boxShadow: '0 0 0 1.5px #FFFFFF, 0 2px 8px rgba(0,0,0,0.45)',
            animationDelay: `${Math.min(index * 28, 220)}ms`,
          } as React.CSSProperties
        }
      >
        <span className="tabular-nums" style={{ fontSize: raw.length > 2 ? 14 : 18, fontWeight: 900, color: '#09090B', lineHeight: 1 }}>
          {raw || 'W'}
        </span>
      </div>
    );
  }

  return (
    <div
      className="cpl-anim-ball flex items-center justify-center shrink-0"
      style={
        {
          minWidth: isWidePill ? 48 : 31,
          height: 31,
          padding: isWidePill ? '0 9px' : 0,
          borderRadius: 9999,
          background: '#FFFFFF',
          border: '2px solid rgba(255,255,255,0.9)',
          boxShadow: '0 2px 6px rgba(0,0,0,0.32)',
          animationDelay: `${Math.min(index * 28, 220)}ms`,
        } as React.CSSProperties
      }
    >
      <span
        className="tabular-nums"
        style={{
          fontSize: raw.length >= 3 ? 15 : 19,
          fontWeight: 900,
          color: '#0A0A0C',
          lineHeight: 1,
          letterSpacing: raw.length >= 3 ? '-0.02em' : 0,
        }}
      >
        {raw || '0'}
      </span>
    </div>
  );
}

/**
 * Triple crisp white forward chevron striker marker (>>>) matching the CPL screenshot.
 */
function StrikerChevrons() {
  return (
    <svg
      width="24"
      height="16"
      viewBox="0 0 24 16"
      fill="none"
      aria-hidden="true"
      className="cpl-anim-chevron shrink-0"
    >
      <path d="M2 2.5L7.5 8L2 13.5" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 2.5L15 8L9.5 13.5" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 2.5L22.5 8L17 13.5" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const CplScoreboardBar = memo(function CplScoreboardBar({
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
  isPowerplay = false,
  crr,
  rrr,
  target,
  needRuns,
  needBalls,
  batter1Name,
  batter1Runs,
  batter1Balls,
  batter1Dimmed = false,
  batter2Name,
  batter2Runs,
  batter2Balls,
  batter2Dimmed = false,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  overCompletedDimmed = false,
  balls,
  tossText,
  tournamentName,
  tickerTitle,
  winnerInfo,
  patiBanner,
  bottomNeed,
  activeEvent,
  compact = false,
}: CplScoreboardBarProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(compact ? 0.45 : 1);
  const [subIdx, setSubIdx] = useState(0);
  const [scorePulse, setScorePulse] = useState(false);
  const prevScoreRef = useRef(`${runs}-${wickets}`);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || BASE_W;
      setScale(Math.max(0.18, w / BASE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cur = `${runs}-${wickets}`;
    if (cur !== prevScoreRef.current) {
      prevScoreRef.current = cur;
      setScorePulse(true);
      const t = window.setTimeout(() => setScorePulse(false), 680);
      return () => window.clearTimeout(t);
    }
  }, [runs, wickets]);

  // Build crisp bottom-center cycling lines
  const subLines: string[] = [];
  if (winnerInfo?.headline) {
    subLines.push(winnerInfo.headline.toUpperCase());
  } else if (bottomNeed) {
    subLines.push(
      `NEED ${bottomNeed.runsValue} ${bottomNeed.middleTop} ${bottomNeed.middleBottom} ${bottomNeed.ballsValue} ${bottomNeed.rightLabel}`.toUpperCase()
    );
  } else {
    subLines.push(`RUN RATE ${crr}`);
    if (needRuns !== null && needRuns !== undefined && needRuns > 0 && needBalls !== null && needBalls !== undefined) {
      subLines.push(`NEED ${needRuns} OFF ${needBalls} BALLS`);
    }
    if (target && target > 0) {
      subLines.push(`TARGET ${target}${rrr ? ` · RRR ${rrr}` : ''}`);
    } else if (tossText && !compact) {
      subLines.push(tossText.toUpperCase());
    }
    if (tournamentName && !compact) {
      subLines.push(tournamentName.toUpperCase());
    }
  }
  const activeSubLine = subLines[subIdx % Math.max(1, subLines.length)] || `RUN RATE ${crr}`;

  useEffect(() => {
    if (compact || subLines.length <= 1) return;
    const id = window.setInterval(() => {
      setSubIdx((prev) => (prev + 1) % subLines.length);
    }, 4200);
    return () => window.clearInterval(id);
  }, [compact, subLines.length]);

  const bCode = (batTeamCode || batTeamName || 'T1').trim().toUpperCase().slice(0, 4);
  const wCode = (bowlTeamCode || bowlTeamName || 'T2').trim().toUpperCase().slice(0, 4);
  const displayOvers = cleanOversLabel(oversText);
  const displayBowlerOvers = cleanOversLabel(bowlerOvers);
  const visibleBalls = balls.slice(-7);

  // Event flash palette
  const evType = (activeEvent?.type || '').toUpperCase();
  const evLabel = (activeEvent?.label || evType || '').toUpperCase();
  const evBg =
    evType.includes('WICKET') || evType === 'W'
      ? 'linear-gradient(90deg, #B91C1C 0%, #EF4444 45%, #FACC15 100%)'
      : evType.includes('SIX') || evType === '6'
        ? 'linear-gradient(90deg, #0038FF 0%, #09090B 50%, #DC0000 100%)'
        : evType.includes('FOUR') || evType === '4'
          ? 'linear-gradient(90deg, #009900 0%, #0038FF 52%, #00D4FF 100%)'
          : 'linear-gradient(90deg, #009900 0%, #FACC15 50%, #DC0000 100%)';

  const b1Indic = isIndicText(batter1Name);
  const b2Indic = isIndicText(batter2Name);
  const bwIndic = isIndicText(bowlerName);

  const showPatiHeadline = Boolean(patiBanner && !activeEvent);

  return (
    <div
      ref={hostRef}
      className="w-full relative pointer-events-none select-none overflow-hidden"
      style={{ height: STAGE_H * scale, fontFamily: CPL_FONT }}
    >
      <div
        style={{
          width: BASE_W,
          height: STAGE_H,
          position: 'relative',
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <div className="cpl-anim-rise relative w-full h-full">
        {/* Main Full-Width CPL Bar (88px tall, vertically centered inside 126px stage so logos pop out!) */}
        <div
          className="absolute inset-x-0 flex items-stretch overflow-hidden"
          style={{
            top: BAR_TOP,
            height: BAR_H,
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.48)',
            background: '#FFFFFF',
          }}
        >
          {/* ================= LEFT BATTING PANEL (CPL EMERALD GREEN) ================= */}
          <div
            className="relative flex items-center shrink-0 overflow-hidden"
            style={{
              width: 716,
              background: 'linear-gradient(100deg, #007A00 0%, #009900 45%, #008200 100%)',
            }}
          >
            {/* Organic Fluid Swirl SVG Texture + Left Yellow/Gold Ribbons */}
            <svg
              viewBox="0 0 716 88"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              {/* Soft tonal dark-green fluid shapes */}
              <path
                d="M170 -10 C230 22, 265 56, 330 98 L430 98 C350 48, 305 18, 255 -10 Z"
                fill="rgba(0, 65, 0, 0.24)"
              />
              <path
                d="M360 -10 C425 28, 490 50, 560 98 L650 98 C575 45, 510 15, 445 -10 Z"
                fill="rgba(0, 210, 40, 0.14)"
              />
              <path
                d="M475 88 C520 52, 575 34, 640 -10 L690 -10 C625 40, 580 58, 535 88 Z"
                fill="rgba(0, 55, 0, 0.22)"
              />
              {/* Far-left bright gold/yellow CPL dynamic ribbons */}
              <path
                d="M0 4 C32 4, 52 24, 90 52 C110 66, 128 78, 152 88 L112 88 C86 72, 60 52, 28 32 C16 25, 8 22, 0 22 Z"
                fill="#F5E600"
              />
              <path
                d="M0 36 C26 36, 48 56, 86 88 L56 88 C32 68, 16 56, 0 56 Z"
                fill="#E3C800"
              />
              <path
                d="M22 -4 C54 12, 74 28, 114 54 L132 54 C96 28, 72 8, 44 -4 Z"
                fill="#FFEE33"
                opacity="0.9"
              />
              <path
                d="M0 68 C16 68, 28 76, 42 88 L0 88 Z"
                fill="#FFF466"
                opacity="0.9"
              />
            </svg>

            {/* Space reserved for popping team logo on far left */}
            <div style={{ width: showTeamLogo ? 222 : 76 }} className="shrink-0" />

            {/* Two-Row Batter Stack */}
            <div className="relative z-10 flex-1 min-w-0 flex flex-col justify-center pr-12 gap-[2px]">
              {/* Batter 1 */}
              <div
                className="flex items-center justify-between gap-3"
                style={{
                  height: 36,
                  opacity: batter1Dimmed ? 0.56 : 1,
                }}
              >
                <span
                  data-indic-text={b1Indic ? 'true' : undefined}
                  className="truncate uppercase"
                  style={{
                    fontSize: b1Indic ? 24 : 29,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    letterSpacing: b1Indic ? 0 : '0.02em',
                    lineHeight: 1.05,
                    textShadow: '0 2px 6px rgba(0,0,0,0.28)',
                  }}
                >
                  {batter1Name || 'BATTER 1'}
                </span>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  {strikerIndex === 1 && !batter1Dimmed && <StrikerChevrons />}
                  <span
                    style={{
                      fontSize: 33,
                      fontWeight: 900,
                      color: '#FFFFFF',
                      lineHeight: 1,
                      minWidth: 42,
                      textAlign: 'right',
                      textShadow: '0 2px 6px rgba(0,0,0,0.28)',
                    }}
                  >
                    {batter1Runs}
                  </span>
                  <span
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: 'rgba(255,255,255,0.94)',
                      lineHeight: 1,
                      minWidth: 28,
                      textAlign: 'right',
                    }}
                  >
                    {batter1Balls}
                  </span>
                </div>
              </div>

              {/* Batter 2 */}
              <div
                className="flex items-center justify-between gap-3"
                style={{
                  height: 36,
                  opacity: batter2Dimmed ? 0.56 : 1,
                }}
              >
                <span
                  data-indic-text={b2Indic ? 'true' : undefined}
                  className="truncate uppercase"
                  style={{
                    fontSize: b2Indic ? 24 : 29,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    letterSpacing: b2Indic ? 0 : '0.02em',
                    lineHeight: 1.05,
                    textShadow: '0 2px 6px rgba(0,0,0,0.28)',
                  }}
                >
                  {batter2Name || 'BATTER 2'}
                </span>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  {strikerIndex === 2 && !batter2Dimmed && <StrikerChevrons />}
                  <span
                    style={{
                      fontSize: 33,
                      fontWeight: 900,
                      color: '#FFFFFF',
                      lineHeight: 1,
                      minWidth: 42,
                      textAlign: 'right',
                      textShadow: '0 2px 6px rgba(0,0,0,0.28)',
                    }}
                  >
                    {batter2Runs}
                  </span>
                  <span
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: 'rgba(255,255,255,0.94)',
                      lineHeight: 1,
                      minWidth: 28,
                      textAlign: 'right',
                    }}
                  >
                    {batter2Balls}
                  </span>
                </div>
              </div>
            </div>

            {/* Iconic Left Curved White/Green Triple Wave Divider */}
            <svg
              viewBox="0 0 88 88"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 h-full"
              style={{ width: 88, zIndex: 4 }}
            >
              <path d="M52 0 C12 22, 18 56, 88 88 L88 0 Z" fill="#FFFFFF" />
              <path
                d="M40 0 C4 26, 12 60, 74 88 L62 88 C6 60, -2 26, 32 0 Z"
                fill="#FFFFFF"
              />
              <path
                d="M28 0 C-6 26, 4 62, 56 88 L46 88 C-2 60, -10 26, 22 0 Z"
                fill="#008A00"
              />
              <path
                d="M16 0 C-14 26, -6 62, 36 88 L26 88 C-10 60, -18 26, 10 0 Z"
                fill="#FFFFFF"
              />
            </svg>
          </div>

          {/* ================= CENTER PURE WHITE SCORE BLOCK ================= */}
          <div
            className="relative flex-1 min-w-0 flex flex-col items-center justify-center px-3 overflow-hidden"
            style={{
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 62%, #EEF2F6 100%)',
              zIndex: 5,
            }}
          >
            {/* Subtle glossy diagonal sheen sweep */}
            <div
              aria-hidden="true"
              className="cpl-anim-sheen pointer-events-none absolute inset-y-0 left-0 w-36"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.85) 50%, transparent 100%)',
              }}
            />

            {showPatiHeadline && patiBanner ? (
              <div
                key={`cpl-pati-${patiBanner.kind}-${patiBanner.headline}`}
                className="cpl-anim-cycle flex flex-col items-center justify-center w-full text-center px-2"
              >
                <span
                  style={{
                    fontSize: 16,
                    fontWeight: 900,
                    color: '#0033FF',
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    lineHeight: 1.05,
                  }}
                >
                  {patiBanner.badge || patiBanner.kind}
                </span>
                <span
                  className="truncate max-w-full uppercase"
                  style={{
                    fontSize: patiBanner.headline.length > 26 ? 22 : 28,
                    fontWeight: 900,
                    color: '#0A0A0C',
                    lineHeight: 1.15,
                    letterSpacing: '0.01em',
                  }}
                >
                  {patiBanner.headline}
                </span>
              </div>
            ) : (
              <>
                {/* Top Score Row: JK v ABF  46-2  5 OVERS [P] */}
                <div className="flex items-center justify-center gap-4 w-full">
                  <span
                    className="uppercase shrink-0"
                    style={{
                      fontSize: 27,
                      fontWeight: 900,
                      color: '#0033FF',
                      letterSpacing: '0.01em',
                      lineHeight: 1,
                    }}
                  >
                    {bCode}
                    <span style={{ textTransform: 'lowercase', fontWeight: 800, margin: '0 4px' }}>v</span>
                    {wCode}
                  </span>

                  <span
                    className={`tabular-nums shrink-0 ${scorePulse ? 'cpl-anim-score-pop' : ''}`}
                    style={{
                      fontSize: 50,
                      fontWeight: 900,
                      color: '#09090B',
                      letterSpacing: '-0.025em',
                      lineHeight: 0.9,
                    }}
                  >
                    {`${runs}-${wickets}`}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="tabular-nums uppercase"
                      style={{
                        fontSize: 24,
                        fontWeight: 900,
                        color: '#0033FF',
                        letterSpacing: '0.01em',
                        lineHeight: 1,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {`${displayOvers} ${displayOvers === '1' ? 'OVER' : 'OVERS'}`}
                    </span>
                    {isPowerplay && (
                      <span
                        className="flex items-center justify-center shrink-0"
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 3,
                          background: '#09090B',
                          color: '#FFFFFF',
                          fontSize: 19,
                          fontWeight: 900,
                          lineHeight: 1,
                        }}
                      >
                        P
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Animated Ticker Line: RUN RATE 9.20 / NEED X / TARGET X */}
                <div
                  className="w-full flex items-center justify-center overflow-hidden"
                  style={{ height: 24, marginTop: 2 }}
                >
                  <span
                    key={`cpl-sub-${activeSubLine}`}
                    className="cpl-anim-cycle tabular-nums uppercase truncate max-w-full"
                    style={{
                      fontSize: activeSubLine.length > 32 ? 17 : 21,
                      fontWeight: 900,
                      color: '#0A0A0C',
                      letterSpacing: '0.03em',
                      lineHeight: 1.05,
                    }}
                  >
                    {activeSubLine || tickerTitle || `RUN RATE ${crr}`}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* ================= RIGHT BOWLING PANEL (CPL CRIMSON RED) ================= */}
          <div
            className="relative flex items-center shrink-0 overflow-hidden"
            style={{
              width: 716,
              background: 'linear-gradient(260deg, #B80000 0%, #DC0000 50%, #C20000 100%)',
            }}
          >
            {/* Iconic Right Curved White/Red Triple Wave Divider */}
            <svg
              viewBox="0 0 88 88"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-full"
              style={{ width: 88, zIndex: 4 }}
            >
              <path d="M36 0 C76 22, 70 56, 0 88 L0 0 Z" fill="#FFFFFF" />
              <path
                d="M48 0 C84 26, 76 60, 14 88 L26 88 C82 60, 90 26, 56 0 Z"
                fill="#FFFFFF"
              />
              <path
                d="M60 0 C94 26, 84 62, 32 88 L42 88 C90 60, 98 26, 66 0 Z"
                fill="#C40000"
              />
              <path
                d="M72 0 C102 26, 94 62, 52 88 L62 88 C98 60, 106 26, 78 0 Z"
                fill="#FFFFFF"
              />
            </svg>

            {/* Organic Fluid Swirl SVG Texture + Far-Right Electric Cyan Ribbons */}
            <svg
              viewBox="0 0 716 88"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <path
                d="M120 -10 C190 26, 250 54, 315 98 L405 98 C330 48, 275 18, 210 -10 Z"
                fill="rgba(120, 0, 0, 0.25)"
              />
              <path
                d="M320 98 C385 45, 455 24, 525 -10 L600 -10 C525 32, 465 56, 400 98 Z"
                fill="rgba(255, 80, 80, 0.14)"
              />
              {/* Far-right electric cyan CPL dynamic ribbons */}
              <path
                d="M716 4 C682 14, 662 34, 636 68 C624 80, 616 86, 608 88 L636 88 C652 72, 672 48, 696 32 C704 26, 710 24, 716 24 Z"
                fill="#00D4FF"
              />
              <path
                d="M668 -4 C644 12, 622 30, 594 58 L612 58 C638 34, 658 16, 686 -4 Z"
                fill="#29E2FF"
                opacity="0.92"
              />
              <path
                d="M716 44 C692 50, 672 68, 654 88 L684 88 C696 74, 706 66, 716 64 Z"
                fill="#00B8E6"
              />
            </svg>

            {/* Bowler Stats + Ball Pills */}
            <div
              className="relative z-10 flex-1 min-w-0 flex flex-col justify-center pl-24 pr-4 gap-1.5"
              style={{ opacity: overCompletedDimmed ? 0.6 : 1 }}
            >
              {/* Top Row: Bowler Name | Figures | Overs */}
              <div className="flex items-center justify-between gap-3" style={{ height: 34 }}>
                <span
                  data-indic-text={bwIndic ? 'true' : undefined}
                  className="truncate uppercase"
                  style={{
                    fontSize: bwIndic ? 24 : 30,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    letterSpacing: bwIndic ? 0 : '0.02em',
                    lineHeight: 1.05,
                    textShadow: '0 2px 6px rgba(0,0,0,0.32)',
                  }}
                >
                  {bowlerName || 'BOWLER'}
                </span>
                <div className="flex items-baseline gap-4 shrink-0 tabular-nums">
                  <span
                    style={{
                      fontSize: 34,
                      fontWeight: 900,
                      color: '#FFFFFF',
                      lineHeight: 1,
                      textShadow: '0 2px 6px rgba(0,0,0,0.32)',
                    }}
                  >
                    {bowlerFigs || '0-0'}
                  </span>
                  <span
                    style={{
                      fontSize: 23,
                      fontWeight: 800,
                      color: 'rgba(255,255,255,0.95)',
                      lineHeight: 1,
                      minWidth: 26,
                      textAlign: 'right',
                    }}
                  >
                    {displayBowlerOvers}
                  </span>
                </div>
              </div>

              {/* Bottom Row: CPL Over Ball Pills */}
              <div className="flex items-center gap-2 overflow-hidden" style={{ height: 34 }}>
                {visibleBalls.map((b, i) => (
                  <CplBallPill key={b.id || `cpl-b-${i}`} ball={b} index={i} />
                ))}
              </div>
            </div>

            {/* Space reserved for popping bowling team logo on far right */}
            <div style={{ width: showTeamLogo ? 210 : 72 }} className="shrink-0" />
          </div>

          {/* Live Event Flash Banner (FOUR / SIX / WICKET / FREE HIT / NO BALL / WIDE) */}
          {activeEvent && (
            <div
              key={`cpl-ev-${activeEvent.id}`}
              className="cpl-anim-event absolute inset-0 flex items-center justify-center overflow-hidden"
              style={{
                background: evBg,
                zIndex: 30,
                boxShadow: 'inset 0 0 0 3px #FFFFFF',
              }}
            >
              <span
                className="uppercase"
                style={{
                  fontSize: 54,
                  fontWeight: 900,
                  color: '#FFFFFF',
                  letterSpacing: '0.12em',
                  textShadow: '0 4px 16px rgba(0,0,0,0.55)',
                }}
              >
                {evLabel}
              </span>
            </div>
          )}
        </div>

        {/* Floating Oversized Team Logos (break cleanly above & below the bar just like CPL screenshot!) */}
        {showTeamLogo && (
          <>
            <div
              className="absolute flex items-center justify-center pointer-events-none"
              style={{
                left: 84,
                top: 4,
                width: 120,
                height: 118,
                zIndex: 18,
              }}
            >
              <CplCrestBadge
                logoUrl={batTeamLogo}
                code={bCode}
                name={batTeamName}
                side="left"
              />
            </div>

            <div
              className="absolute flex items-center justify-center pointer-events-none"
              style={{
                right: 84,
                top: 4,
                width: 120,
                height: 118,
                zIndex: 18,
              }}
            >
              <CplCrestBadge
                logoUrl={bowlTeamLogo}
                code={wCode}
                name={bowlTeamName}
                side="right"
              />
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
});

/**
 * CPL Versus / Versus With Logo Lower-Third Strip
 * Matches the Green | White | Red curved-wave visual language.
 */
export const CplVersusStrip = memo(function CplVersusStrip({
  team1,
  team2,
  tournamentName,
  venueText,
  showTeamLogo = false,
}: {
  team1?: Team;
  team2?: Team;
  tournamentName?: string;
  venueText?: string;
  showTeamLogo?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || BASE_W;
      setScale(Math.max(0.18, w / BASE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const t1Name = (team1?.name || team1?.shortName || 'TEAM 1').toUpperCase();
  const t2Name = (team2?.name || team2?.shortName || 'TEAM 2').toUpperCase();
  const totalH = showTeamLogo ? 198 : 138;
  const subText = [tournamentName, venueText ? `LIVE FROM ${venueText}` : '']
    .filter(Boolean)
    .join(' · ')
    .toUpperCase();

  return (
    <div
      ref={hostRef}
      className="absolute inset-x-0 bottom-0 pointer-events-none select-none overflow-hidden"
      style={{ height: totalH * scale, fontFamily: CPL_FONT }}
    >
      <div
        style={{
          width: BASE_W,
          height: totalH,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          position: 'relative',
        }}
      >
        <div
          className="cpl-anim-rise w-full h-full"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
          }}
        >
        {showTeamLogo && (
          <div className="flex items-end justify-around px-36 -mb-4 relative z-20">
            <div
              className="flex items-center justify-center rounded-full bg-white p-2 shadow-2xl"
              style={{ width: 108, height: 108, border: '4px solid #009900' }}
            >
              <img
                src={team1?.logoUrl || STAR_EVENT_LIVE_LOGO}
                alt={t1Name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain block"
              />
            </div>
            <div
              className="flex items-center justify-center rounded-full bg-white p-2 shadow-2xl"
              style={{ width: 108, height: 108, border: '4px solid #DC0000' }}
            >
              <img
                src={team2?.logoUrl || STAR_EVENT_LIVE_LOGO}
                alt={t2Name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain block"
              />
            </div>
          </div>
        )}

        <div
          className="relative flex items-stretch overflow-hidden"
          style={{
            height: 82,
            boxShadow: '0 -8px 26px rgba(0,0,0,0.45)',
            borderTop: '3px solid #FFFFFF',
          }}
        >
          <div
            className="flex-1 flex items-center justify-center px-14"
            style={{ background: 'linear-gradient(100deg, #007A00 0%, #009900 100%)' }}
          >
            <span
              className="truncate uppercase"
              style={{ fontSize: t1Name.length > 22 ? 32 : 40, fontWeight: 900, color: '#FFFFFF' }}
            >
              {t1Name}
            </span>
          </div>
          <div
            className="flex items-center justify-center shrink-0"
            style={{
              width: 150,
              background: '#FFFFFF',
              borderLeft: '6px solid #007A00',
              borderRight: '6px solid #B80000',
            }}
          >
            <span style={{ fontSize: 38, fontWeight: 900, color: '#0033FF', letterSpacing: '0.04em' }}>
              VS
            </span>
          </div>
          <div
            className="flex-1 flex items-center justify-center px-14"
            style={{ background: 'linear-gradient(260deg, #B80000 0%, #DC0000 100%)' }}
          >
            <span
              className="truncate uppercase"
              style={{ fontSize: t2Name.length > 22 ? 32 : 40, fontWeight: 900, color: '#FFFFFF' }}
            >
              {t2Name}
            </span>
          </div>
        </div>

        <div
          className="flex items-center justify-center px-10"
          style={{
            height: 44,
            background: '#FFFFFF',
            borderTop: '2px solid #0033FF',
            borderBottom: '3px solid #0A0A0C',
          }}
        >
          <span
            className="truncate uppercase"
            style={{ fontSize: 22, fontWeight: 900, color: '#0A0A0C', letterSpacing: '0.04em' }}
          >
            {subText || 'CARIBBEAN PREMIER LEAGUE'}
          </span>
        </div>
        </div>
      </div>
    </div>
  );
});

/**
 * CPL Toss Strip
 */
export const CplTossStrip = memo(function CplTossStrip({
  tossWinnerName,
  decision,
  team1,
  team2,
}: {
  tossWinnerName: string;
  decision: string;
  team1?: Team;
  team2?: Team;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || BASE_W;
      setScale(Math.max(0.18, w / BASE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const decWord = decision.toUpperCase().includes('BOWL') || decision.toUpperCase().includes('FIELD') ? 'BOWL' : 'BAT';
  const tossLine = `${(tossWinnerName || 'TEAM').toUpperCase()} WON THE TOSS & CHOSE TO ${decWord}`;

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden pointer-events-none select-none"
      style={{ height: 112 * scale, fontFamily: CPL_FONT }}
    >
      <div
        style={{
          width: BASE_W,
          height: 112,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <div
          className="cpl-anim-rise w-full h-full"
          style={{
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 8px 26px rgba(0,0,0,0.45)',
          }}
        >
        <div
          className="flex items-center justify-center px-16"
          style={{
            height: 60,
            background: 'linear-gradient(90deg, #008A00 0%, #FFFFFF 22%, #FFFFFF 78%, #CC0000 100%)',
            borderTop: '3px solid #FFFFFF',
          }}
        >
          <span
            className="truncate uppercase"
            style={{ fontSize: 32, fontWeight: 900, color: '#0A0A0C', letterSpacing: '0.02em' }}
          >
            {`${(team1?.name || team1?.shortName || 'TEAM 1').toUpperCase()}   `}
            <span style={{ color: '#0033FF' }}>VS</span>
            {`   ${(team2?.name || team2?.shortName || 'TEAM 2').toUpperCase()}`}
          </span>
        </div>
        <div
          className="flex items-center justify-center px-10"
          style={{
            height: 52,
            background: 'linear-gradient(90deg, #007A00 0%, #0033FF 50%, #B80000 100%)',
            borderTop: '2px solid #FFFFFF',
          }}
        >
          <span
            className="truncate uppercase"
            style={{ fontSize: tossLine.length > 52 ? 22 : 26, fontWeight: 900, color: '#FFFFFF', letterSpacing: '0.04em' }}
          >
            {tossLine}
          </span>
        </div>
        </div>
      </div>
    </div>
  );
});

/**
 * CPL Tournament Name Bar
 */
export const CplTournamentBar = memo(function CplTournamentBar({
  tournamentName,
}: {
  tournamentName: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || BASE_W;
      setScale(Math.max(0.18, w / BASE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clean = (tournamentName || 'TOURNAMENT').trim().toUpperCase();

  return (
    <div
      ref={hostRef}
      className="absolute inset-x-0 bottom-0 pointer-events-none select-none overflow-hidden"
      style={{ height: 86 * scale, fontFamily: CPL_FONT }}
    >
      <div
        style={{
          width: BASE_W,
          height: 86,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <div
          className="cpl-anim-rise w-full h-full flex items-center justify-center"
          style={{
            background: 'linear-gradient(90deg, #009900 0%, #009900 10%, #FFFFFF 18%, #FFFFFF 82%, #DC0000 90%, #DC0000 100%)',
            borderTop: '3px solid #F5E600',
            borderBottom: '3px solid #00D4FF',
            boxShadow: '0 -6px 24px rgba(0,0,0,0.42)',
          }}
        >
          <span
            className="truncate uppercase px-48"
            style={{
              fontSize: clean.length > 36 ? 34 : 44,
              fontWeight: 900,
              color: '#0A0A0C',
              letterSpacing: '0.05em',
            }}
          >
            {clean}
          </span>
        </div>
      </div>
    </div>
  );
});
