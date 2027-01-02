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
  batTeamColor?: string;
  bowlTeamName: string;
  bowlTeamCode: string;
  bowlTeamLogo?: string;
  bowlTeamColor?: string;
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
  atThisStageText?: string;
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
const STAGE_H = 140; // generous headroom so large borderless team logos pop cleanly above & below bar
const BAR_TOP = 26;

const CPL_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

function cleanOversLabel(oversText: string): string {
  const s = String(oversText || '0.0').trim();
  if (s.endsWith('.0')) {
    return s.slice(0, -2) || '0';
  }
  return s;
}

function isIndicText(text: string): boolean {
  return /[\u0900-\u0DFF]/.test(text);
}

const CPL_WIDE_FONT =
  "'Orbitron', 'Montserrat', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

function splitCplTeamNameTwoLines(raw: string): [string, string | null] {
  const clean = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!clean) return ['TEAM', null];
  const words = clean.split(' ');
  if (words.length <= 1 || clean.length <= 11) return [clean, null];
  // Balance characters across 2 lines cleanly (e.g., "ANTIGUA & BARBUDA" / "FALCONS", "JAMAICA" / "KINGSMEN")
  let bestIdx = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(' ');
    const l2 = words.slice(i).join(' ');
    const diff = Math.abs(l1.length - l2.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return [words.slice(0, bestIdx).join(' '), words.slice(bestIdx).join(' ')];
}

export function normalizeCplHex(hex: string | undefined, fallback: string): string {
  const raw = String(hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    const [, r, g, b] = raw;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function cplHexToRgb(hex: string): [number, number, number] {
  const clean = normalizeCplHex(hex, '#008A00').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function shadeCplHex(hex: string, pct: number): string {
  const [r, g, b] = cplHexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const adjust = (c: number) => (pct >= 0 ? c + (255 - c) * (pct / 100) : c * (1 + pct / 100));
  const toHex = (n: number) => clamp(adjust(n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function getCplRelativeLuminance(hex: string): number {
  const [r, g, b] = cplHexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Automatic opposite contrast text color for CPL team-colored surfaces:
 * Light/white/yellow backgrounds -> crisp black (#0A0A0C)
 * Dark/red/green/blue/black backgrounds -> crisp white (#FFFFFF)
 */
export function getCplContrastTextColor(hex: string): '#0A0A0C' | '#FFFFFF' {
  return getCplRelativeLuminance(hex) > 0.36 ? '#0A0A0C' : '#FFFFFF';
}

export function buildCplPanelGradient(hex: string, side: 'left' | 'right'): string {
  const base = normalizeCplHex(hex, '#008A00');
  const lum = getCplRelativeLuminance(base);
  const darkStop = lum > 0.85 ? shadeCplHex(base, -8) : shadeCplHex(base, -18);
  const brightStop = lum < 0.06 ? shadeCplHex(base, 14) : shadeCplHex(base, 8);
  const angle = side === 'left' ? 100 : 260;
  return `linear-gradient(${angle}deg, ${darkStop} 0%, ${brightStop} 46%, ${shadeCplHex(base, lum > 0.85 ? -4 : -10)} 100%)`;
}

export function getCplRibbonAccents(hex: string, fallbackSet: 'gold' | 'cyan'): [string, string, string, string] {
  const base = normalizeCplHex(hex, '#008A00');
  const lum = getCplRelativeLuminance(base);
  if (lum > 0.72) {
    // Very light/white team panel -> rich dark-slate/indigo accents stay bold
    return ['#4F46E5', '#3730A3', '#6366F1', '#818CF8'];
  }
  if (fallbackSet === 'gold') {
    return ['#F5E600', '#E3C800', '#FFEE33', '#FFF466'];
  }
  return ['#00D4FF', '#00B8E6', '#38E8FF', '#67E8F9'];
}

/**
 * Pure uploaded logo only — NO shield template, NO border/stroke, NO background plate.
 * Renders null when no logo URL is available.
 */
function CplPureLogo({
  logoUrl,
  alt,
}: {
  logoUrl?: string;
  alt: string;
}) {
  if (!logoUrl || !logoUrl.trim()) return null;
  return (
    <img
      src={logoUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className="object-contain block pointer-events-none select-none"
      style={{
        width: 136,
        height: 136,
        filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.45))',
      }}
    />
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
            background: 'linear-gradient(180deg, #991B1B 0%, #580606 100%)',
            border: '2.5px solid #FFFFFF',
            boxShadow: '0 2px 8px rgba(0,0,0,0.45)',
            animationDelay: `${Math.min(index * 28, 220)}ms`,
          } as React.CSSProperties
        }
      >
        <span
          className="tabular-nums"
          style={{ fontSize: raw.length > 2 ? 14 : 18, fontWeight: 900, color: '#FFFFFF', lineHeight: 1 }}
        >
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

function StrikerChevrons({ color = '#FFFFFF' }: { color?: string }) {
  return (
    <svg
      width="24"
      height="16"
      viewBox="0 0 24 16"
      fill="none"
      aria-hidden="true"
      className="cpl-anim-chevron shrink-0"
    >
      <path d="M2 2.5L7.5 8L2 13.5" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 2.5L15 8L9.5 13.5" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 2.5L22.5 8L17 13.5" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Single sleek concave crescent arrowhead matching CPL broadcast (`20270102-1726-41.3189032_fb4ea957.mp4`).
 * Three stacked individually-animated crescents fly outward from the center and nest tightly on each side.
 */
function CplSingleCrescent({
  gradId,
  className,
  left,
  right,
  zIndex,
}: {
  gradId: string;
  className: string;
  left?: number;
  right?: number;
  zIndex: number;
}) {
  return (
    <svg
      width="32"
      height="66"
      viewBox="0 0 32 66"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{
        position: 'absolute',
        top: '50%',
        marginTop: -33,
        left,
        right,
        zIndex,
        pointerEvents: 'none',
        filter: 'drop-shadow(0 1px 1.5px rgba(48, 28, 165, 0.28))',
      }}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7255FA" />
          <stop offset="50%" stopColor="#5F42EE" />
          <stop offset="100%" stopColor="#4B30CF" />
        </linearGradient>
      </defs>
      {/* Sharp pointed crescent arrowhead: curved outer bevel + smooth concave inner horn arc */}
      <path
        d="M29 3 C19 15, 11 24, 2 33 C11 42, 19 51, 29 63 C20 49, 18 40, 18 33 C18 26, 20 17, 29 3 Z"
        fill={`url(#${gradId})`}
      />
      {/* Subtle crisp top specular gloss edge */}
      <path
        d="M28 5 C19.5 16, 12 24.5, 4.2 33 C12 25.2, 18.8 18, 26.5 8 Z"
        fill="rgba(255,255,255,0.22)"
      />
    </svg>
  );
}

function CplCenterEventCrescents({ eventKey }: { eventKey: string | number }) {
  const safeId = String(eventKey).replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <>
      {/* Left 3 concave crescent arrowheads pointing LEFT (◀◀◀) */}
      <CplSingleCrescent
        gradId={`cpl-cg-l1-${safeId}`}
        className="cpl-anim-cresc-l1"
        left={2}
        zIndex={3}
      />
      <CplSingleCrescent
        gradId={`cpl-cg-l2-${safeId}`}
        className="cpl-anim-cresc-l2"
        left={20}
        zIndex={2}
      />
      <CplSingleCrescent
        gradId={`cpl-cg-l3-${safeId}`}
        className="cpl-anim-cresc-l3"
        left={38}
        zIndex={1}
      />
      {/* Right 3 concave crescent arrowheads pointing RIGHT (▶▶▶) */}
      <CplSingleCrescent
        gradId={`cpl-cg-r1-${safeId}`}
        className="cpl-anim-cresc-r1"
        right={2}
        zIndex={3}
      />
      <CplSingleCrescent
        gradId={`cpl-cg-r2-${safeId}`}
        className="cpl-anim-cresc-r2"
        right={20}
        zIndex={2}
      />
      <CplSingleCrescent
        gradId={`cpl-cg-r3-${safeId}`}
        className="cpl-anim-cresc-r3"
        right={38}
        zIndex={1}
      />
    </>
  );
}

function CplFluidSwirlLeft({ isRed, baseColor }: { isRed: boolean; baseColor: string }) {
  const isDarkText = getCplContrastTextColor(baseColor) === '#0A0A0C';
  const [r1, r2, r3, r4] = getCplRibbonAccents(baseColor, isRed ? 'cyan' : 'gold');
  const shadeA = isDarkText ? 'rgba(0, 0, 0, 0.08)' : shadeCplHex(baseColor, -34) + '55';
  const shadeB = isDarkText ? 'rgba(0, 0, 0, 0.05)' : shadeCplHex(baseColor, 34) + '32';
  const shadeC = isDarkText ? 'rgba(0, 0, 0, 0.09)' : shadeCplHex(baseColor, -40) + '44';

  return (
    <svg
      viewBox="0 0 716 88"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    >
      <path
        d="M170 -10 C230 22, 265 56, 330 98 L430 98 C350 48, 305 18, 255 -10 Z"
        fill={shadeA}
      />
      <path
        d="M360 -10 C425 28, 490 50, 560 98 L650 98 C575 45, 510 15, 445 -10 Z"
        fill={shadeB}
      />
      <path
        d="M475 88 C520 52, 575 34, 640 -10 L690 -10 C625 40, 580 58, 535 88 Z"
        fill={shadeC}
      />
      <path
        d="M0 4 C32 4, 52 24, 90 52 C110 66, 128 78, 152 88 L112 88 C86 72, 60 52, 28 32 C16 25, 8 22, 0 22 Z"
        fill={r1}
      />
      <path
        d="M0 36 C26 36, 48 56, 86 88 L56 88 C32 68, 16 56, 0 56 Z"
        fill={r2}
      />
      <path
        d="M22 -4 C54 12, 74 28, 114 54 L132 54 C96 28, 72 8, 44 -4 Z"
        fill={r3}
        opacity="0.92"
      />
      <path
        d="M0 68 C16 68, 28 76, 42 88 L0 88 Z"
        fill={r4}
        opacity="0.9"
      />
    </svg>
  );
}

function CplFluidSwirlRight({ isGreen, baseColor }: { isGreen: boolean; baseColor: string }) {
  const isDarkText = getCplContrastTextColor(baseColor) === '#0A0A0C';
  const [r1, r2, r3] = getCplRibbonAccents(baseColor, isGreen ? 'gold' : 'cyan');
  const shadeA = isDarkText ? 'rgba(0, 0, 0, 0.08)' : shadeCplHex(baseColor, -34) + '55';
  const shadeB = isDarkText ? 'rgba(0, 0, 0, 0.05)' : shadeCplHex(baseColor, 34) + '32';

  return (
    <svg
      viewBox="0 0 716 88"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    >
      <path
        d="M120 -10 C190 26, 250 54, 315 98 L405 98 C330 48, 275 18, 210 -10 Z"
        fill={shadeA}
      />
      <path
        d="M320 98 C385 45, 455 24, 525 -10 L600 -10 C525 32, 465 56, 400 98 Z"
        fill={shadeB}
      />
      <path
        d="M716 4 C682 14, 662 34, 636 68 C624 80, 616 86, 608 88 L636 88 C652 72, 672 48, 696 32 C704 26, 710 24, 716 24 Z"
        fill={r1}
      />
      <path
        d="M668 -4 C644 12, 622 30, 594 58 L612 58 C638 34, 658 16, 686 -4 Z"
        fill={r3}
        opacity="0.92"
      />
      <path
        d="M716 44 C692 50, 672 68, 654 88 L684 88 C696 74, 706 66, 716 64 Z"
        fill={r2}
      />
    </svg>
  );
}

export const CplScoreboardBar = memo(function CplScoreboardBar({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  batTeamColor,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  bowlTeamColor,
  showTeamLogo = true,
  runs,
  wickets,
  oversText,
  inningsNumber = 1,
  isPowerplay = false,
  crr,
  rrr,
  target,
  needRuns,
  needBalls,
  atThisStageText,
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
  const [showStageLine, setShowStageLine] = useState(false);
  const [scorePulse, setScorePulse] = useState(false);
  const prevScoreRef = useRef(`${runs}-${wickets}`);

  const isSecondInn = inningsNumber === 2;
  const hasLeftLogo = Boolean(showTeamLogo && batTeamLogo && batTeamLogo.trim());
  const hasRightLogo = Boolean(showTeamLogo && bowlTeamLogo && bowlTeamLogo.trim());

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

  // Center bottom ticker line (in Bottom Need mode, right panel shows TO WIN | BALLS so center shows tournament name!)
  const subLines: string[] = [];
  if (winnerInfo?.headline) {
    subLines.push(winnerInfo.headline.toUpperCase());
  } else if (bottomNeed) {
    subLines.push((tournamentName || tickerTitle || `RUN RATE ${crr}`).toUpperCase());
  } else if (
    isSecondInn &&
    needRuns !== null &&
    needRuns !== undefined &&
    needRuns > 0 &&
    needBalls !== null &&
    needBalls !== undefined
  ) {
    subLines.push(`TO WIN ${needRuns} OFF ${needBalls}`);
    subLines.push(`RUN RATE ${crr}${rrr ? ` · RRR ${rrr}` : ''}`);
  } else {
    subLines.push(`RUN RATE ${crr}`);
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

  useEffect(() => {
    if (compact || !atThisStageText) {
      setShowStageLine(false);
      return;
    }
    if (balls.length === 0) {
      setShowStageLine(true);
      return;
    }
    const id = window.setInterval(() => {
      setShowStageLine((prev) => !prev);
    }, 5200);
    return () => window.clearInterval(id);
  }, [compact, atThisStageText, balls.length]);

  const bCode = (batTeamCode || batTeamName || 'T1').trim().toUpperCase().slice(0, 4);
  const wCode = (bowlTeamCode || bowlTeamName || 'T2').trim().toUpperCase().slice(0, 4);
  const displayOvers = cleanOversLabel(oversText);
  const displayBowlerOvers = cleanOversLabel(bowlerOvers);
  const visibleBalls = balls.slice(-7);

  const leftDefaultHex = isSecondInn ? '#C40000' : '#008A00';
  const rightDefaultHex = isSecondInn ? '#008A00' : '#C40000';
  const leftBaseHex = batTeamColor ? normalizeCplHex(batTeamColor, leftDefaultHex) : leftDefaultHex;
  const rightBaseHex = bowlTeamColor ? normalizeCplHex(bowlTeamColor, rightDefaultHex) : rightDefaultHex;
  const leftTextColor = getCplContrastTextColor(leftBaseHex);
  const rightTextColor = getCplContrastTextColor(rightBaseHex);
  const leftIsDarkText = leftTextColor === '#0A0A0C';
  const rightIsDarkText = rightTextColor === '#0A0A0C';
  const leftSubTextColor = leftIsDarkText ? 'rgba(10,10,12,0.88)' : 'rgba(255,255,255,0.96)';
  const rightSubTextColor = rightIsDarkText ? 'rgba(10,10,12,0.88)' : 'rgba(255,255,255,0.96)';
  const leftTextShadow = leftIsDarkText ? 'none' : '0 2px 6px rgba(0,0,0,0.32)';
  const rightTextShadow = rightIsDarkText ? 'none' : '0 2px 6px rgba(0,0,0,0.32)';
  const rightDividerColor = rightIsDarkText ? 'rgba(10,10,12,0.62)' : 'rgba(255,255,255,0.88)';

  const leftPanelBg = buildCplPanelGradient(leftBaseHex, 'left');
  const rightPanelBg = buildCplPanelGradient(rightBaseHex, 'right');
  const leftWaveMidColor =
    getCplRelativeLuminance(leftBaseHex) > 0.85 ? shadeCplHex(leftBaseHex, -35) : leftBaseHex;
  const rightWaveMidColor =
    getCplRelativeLuminance(rightBaseHex) > 0.85 ? shadeCplHex(rightBaseHex, -35) : rightBaseHex;

  const evType = (activeEvent?.type || '').toUpperCase();
  const evDisplayText = (() => {
    const rawLbl = (activeEvent?.label || evType || '').trim().toUpperCase();
    if (rawLbl === '4' || rawLbl.includes('FOUR')) return 'FOUR';
    if (rawLbl === '6' || rawLbl.includes('SIX')) return 'SIX';
    if (rawLbl === 'W' || rawLbl.includes('WICKET') || rawLbl.includes('OUT')) return 'WICKET';
    if (rawLbl.includes('FREE')) return 'FREE HIT';
    if (rawLbl.includes('NO')) return 'NO BALL';
    if (rawLbl.includes('WIDE')) return 'WIDE';
    return rawLbl || 'EVENT';
  })();
  const evWordFontSize =
    evDisplayText.length >= 7
      ? 33
      : evDisplayText.length >= 6
        ? 40
        : evDisplayText.length >= 4
          ? 52
          : 58;
  const evDisplayFont =
    "'Orbitron', 'Montserrat', 'Plus Jakarta Sans', system-ui, sans-serif";

  const b1Indic = isIndicText(batter1Name);
  const b2Indic = isIndicText(batter2Name);
  const bwIndic = isIndicText(bowlerName);

  const showPatiHeadline = Boolean(patiBanner && !activeEvent);
  const renderAtThisStage = Boolean(atThisStageText && (showStageLine || visibleBalls.length === 0));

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
          {/* Main Full-Width CPL Bar */}
          <div
            className="absolute inset-x-0 flex items-stretch overflow-hidden"
            style={{
              top: BAR_TOP,
              height: BAR_H,
              boxShadow: '0 8px 28px rgba(0, 0, 0, 0.48)',
              background: '#FFFFFF',
            }}
          >
            {/* ================= LEFT BATTING PANEL ================= */}
            <div
              className="relative flex items-center shrink-0 overflow-hidden"
              style={{
                width: 720,
                background: leftPanelBg,
              }}
            >
              <CplFluidSwirlLeft isRed={isSecondInn} baseColor={leftBaseHex} />

              {/* Left spacer: larger only when an actual uploaded logo is shown */}
              <div style={{ width: hasLeftLogo ? 228 : 114 }} className="shrink-0" />

              {/* Two-Row Batter Stack — generous right padding so balls NEVER overlap curved wave SVG */}
              <div className="relative z-10 flex-1 min-w-0 flex flex-col justify-center pr-[104px] gap-[2px]">
                {/* Batter 1 */}
                <div
                  className="flex items-center justify-between gap-3"
                  style={{ height: 36, opacity: batter1Dimmed ? 0.56 : 1 }}
                >
                  <span
                    data-indic-text={b1Indic ? 'true' : undefined}
                    className="truncate uppercase"
                    style={{
                      fontSize: b1Indic ? 24 : 29,
                      fontWeight: 900,
                      color: leftTextColor,
                      letterSpacing: b1Indic ? 0 : '0.02em',
                      lineHeight: 1.05,
                      textShadow: leftTextShadow,
                    }}
                  >
                    {batter1Name || 'BATTER 1'}
                  </span>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    {strikerIndex === 1 && !batter1Dimmed && <StrikerChevrons color={leftTextColor} />}
                    <span
                      style={{
                        fontSize: 33,
                        fontWeight: 900,
                        color: leftTextColor,
                        lineHeight: 1,
                        minWidth: 42,
                        textAlign: 'right',
                        textShadow: leftTextShadow,
                      }}
                    >
                      {batter1Runs}
                    </span>
                    <span
                      style={{
                        fontSize: 22,
                        fontWeight: 800,
                        color: leftSubTextColor,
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
                  style={{ height: 36, opacity: batter2Dimmed ? 0.56 : 1 }}
                >
                  <span
                    data-indic-text={b2Indic ? 'true' : undefined}
                    className="truncate uppercase"
                    style={{
                      fontSize: b2Indic ? 24 : 29,
                      fontWeight: 900,
                      color: leftTextColor,
                      letterSpacing: b2Indic ? 0 : '0.02em',
                      lineHeight: 1.05,
                      textShadow: leftTextShadow,
                    }}
                  >
                    {batter2Name || 'BATTER 2'}
                  </span>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    {strikerIndex === 2 && !batter2Dimmed && <StrikerChevrons color={leftTextColor} />}
                    <span
                      style={{
                        fontSize: 33,
                        fontWeight: 900,
                        color: leftTextColor,
                        lineHeight: 1,
                        minWidth: 42,
                        textAlign: 'right',
                        textShadow: leftTextShadow,
                      }}
                    >
                      {batter2Runs}
                    </span>
                    <span
                      style={{
                        fontSize: 22,
                        fontWeight: 800,
                        color: leftSubTextColor,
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

              {/* Left Curved Triple Wave Divider */}
              <svg
                viewBox="0 0 88 88"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 h-full"
                style={{ width: 88, zIndex: 4 }}
              >
                <path d="M52 0 C12 22, 18 56, 88 88 L88 0 Z" fill="#FFFFFF" />
                <path d="M40 0 C4 26, 12 60, 74 88 L62 88 C6 60, -2 26, 32 0 Z" fill="#FFFFFF" />
                <path d="M28 0 C-6 26, 4 62, 56 88 L46 88 C-2 60, -10 26, 22 0 Z" fill={leftWaveMidColor} />
                <path d="M16 0 C-14 26, -6 62, 36 88 L26 88 C-10 60, -18 26, 10 0 Z" fill="#FFFFFF" />
              </svg>
            </div>

            {/* ================= CENTER PURE WHITE SCORE BLOCK ================= */}
            <div
              className="relative flex-1 min-w-0 flex flex-col items-center justify-center px-2 overflow-hidden"
              style={{
                background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 62%, #EEF2F6 100%)',
                zIndex: 5,
              }}
            >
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
                  {/* Top Score Row */}
                  <div className="flex items-center justify-center gap-4 w-full">
                    <span
                      className="uppercase shrink-0"
                      style={{
                        fontSize: 31,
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

                  {/* Bottom Animated Ticker Line */}
                  <div
                    className="w-full flex items-center justify-center overflow-hidden"
                    style={{ height: 28, marginTop: 1 }}
                  >
                    <span
                      key={`cpl-sub-${activeSubLine}`}
                      className="cpl-anim-cycle tabular-nums uppercase truncate max-w-full"
                      style={{
                        fontSize: activeSubLine.length > 32 ? 20 : 24,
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

              {/* 100% Video-Exact CPL Center-Only Event Overlay (SIX / FOUR / WICKET) */}
              {activeEvent && (
                <div
                  key={`cpl-ev-${activeEvent.id}`}
                  className="cpl-anim-event-bg absolute inset-0 flex items-center justify-center overflow-hidden"
                  style={{
                    background: '#FFFFFF',
                    zIndex: 25,
                  }}
                >
                  {/* 3 Left (◀◀◀) & 3 Right (▶▶▶) flying concave crescent arrowheads */}
                  <CplCenterEventCrescents eventKey={activeEvent.id} />

                  {/* Layered Double-Echo Futuristic Display Wordmark (exact CPL SIX / FOUR / WICKET look) */}
                  <div className="relative z-10 flex items-center justify-center pointer-events-none select-none w-full h-full">
                    {/* Left Ghost Outline/Echo Layer */}
                    <span
                      aria-hidden="true"
                      className="cpl-anim-ev-echo-l absolute uppercase whitespace-nowrap text-center"
                      style={{
                        fontFamily: evDisplayFont,
                        fontSize: evWordFontSize,
                        fontWeight: 800,
                        letterSpacing: evDisplayText.length >= 6 ? '0.04em' : '0.06em',
                        lineHeight: 1,
                        color: 'rgba(210, 204, 244, 0.42)',
                        WebkitTextStroke: '1.5px rgba(142, 128, 218, 0.56)',
                      }}
                    >
                      {evDisplayText}
                    </span>

                    {/* Right Ghost Outline/Echo Layer */}
                    <span
                      aria-hidden="true"
                      className="cpl-anim-ev-echo-r absolute uppercase whitespace-nowrap text-center"
                      style={{
                        fontFamily: evDisplayFont,
                        fontSize: evWordFontSize,
                        fontWeight: 800,
                        letterSpacing: evDisplayText.length >= 6 ? '0.04em' : '0.06em',
                        lineHeight: 1,
                        color: 'rgba(210, 204, 244, 0.42)',
                        WebkitTextStroke: '1.5px rgba(142, 128, 218, 0.56)',
                      }}
                    >
                      {evDisplayText}
                    </span>

                    {/* Primary Sharp Indigo-Violet Gradient Wordmark */}
                    <span
                      className="cpl-anim-ev-word relative uppercase whitespace-nowrap text-center"
                      style={{
                        fontFamily: evDisplayFont,
                        fontSize: evWordFontSize,
                        fontWeight: 800,
                        letterSpacing: evDisplayText.length >= 6 ? '0.04em' : '0.06em',
                        lineHeight: 1,
                        backgroundImage:
                          'linear-gradient(180deg, #7458FF 0%, #5F42EE 48%, #4A2FD0 100%)',
                        WebkitBackgroundClip: 'text',
                        backgroundClip: 'text',
                        color: 'transparent',
                        WebkitTextFillColor: 'transparent',
                        filter: 'drop-shadow(0 1px 1px rgba(72, 48, 200, 0.28))',
                      }}
                    >
                      {evDisplayText}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* ================= RIGHT BOWLING / BOTTOM NEED PANEL ================= */}
            <div
              className="relative flex items-center shrink-0 overflow-hidden"
              style={{
                width: 720,
                background: rightPanelBg,
              }}
            >
              {/* Right Curved Triple Wave Divider */}
              <svg
                viewBox="0 0 88 88"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-0 h-full"
                style={{ width: 88, zIndex: 4 }}
              >
                <path d="M36 0 C76 22, 70 56, 0 88 L0 0 Z" fill="#FFFFFF" />
                <path d="M48 0 C84 26, 76 60, 14 88 L26 88 C82 60, 90 26, 56 0 Z" fill="#FFFFFF" />
                <path d="M60 0 C94 26, 84 62, 32 88 L42 88 C90 60, 98 26, 66 0 Z" fill={rightWaveMidColor} />
                <path d="M72 0 C102 26, 94 62, 52 88 L62 88 C98 60, 106 26, 78 0 Z" fill="#FFFFFF" />
              </svg>

              <CplFluidSwirlRight isGreen={isSecondInn} baseColor={rightBaseHex} />

              {bottomNeed ? (
                /* Image-matched CPL Bottom Need Right Panel: TO WIN  12  |  BALLS  24 */
                <div className="relative z-10 flex-1 min-w-0 flex items-center justify-center pl-[98px] pr-6 h-full">
                  <div className="flex-1 flex flex-col items-center justify-center">
                    <span
                      className="uppercase"
                      style={{
                        fontSize: 23,
                        fontWeight: 800,
                        color: rightSubTextColor,
                        letterSpacing: '0.03em',
                        lineHeight: 1.05,
                        textShadow: rightTextShadow,
                      }}
                    >
                      {bottomNeed.rightLabel === 'CRR' ? 'BALLS LEFT' : 'TO WIN'}
                    </span>
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: 34,
                        fontWeight: 900,
                        color: rightTextColor,
                        lineHeight: 1.02,
                        textShadow: rightTextShadow,
                      }}
                    >
                      {bottomNeed.runsValue}
                    </span>
                  </div>

                  {/* Crisp vertical divider matching `image_bd06eb3b.png` (auto-contrast) */}
                  <div
                    aria-hidden="true"
                    style={{
                      width: 2.5,
                      height: 54,
                      background: rightDividerColor,
                      borderRadius: 999,
                      flexShrink: 0,
                    }}
                  />

                  <div className="flex-1 flex flex-col items-center justify-center">
                    <span
                      className="uppercase"
                      style={{
                        fontSize: 23,
                        fontWeight: 800,
                        color: rightSubTextColor,
                        letterSpacing: '0.03em',
                        lineHeight: 1.05,
                        textShadow: rightTextShadow,
                      }}
                    >
                      {bottomNeed.rightLabel === 'CRR' ? 'CRR' : 'BALLS'}
                    </span>
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: 34,
                        fontWeight: 900,
                        color: rightTextColor,
                        lineHeight: 1.02,
                        textShadow: rightTextShadow,
                      }}
                    >
                      {bottomNeed.ballsValue}
                    </span>
                  </div>
                </div>
              ) : (
                /* Bowler Stats + Over Balls / AT THIS STAGE */
                <div
                  className="relative z-10 flex-1 min-w-0 flex flex-col justify-center pl-[106px] pr-4 gap-1.5"
                  style={{ opacity: overCompletedDimmed ? 0.6 : 1 }}
                >
                  <div className="flex items-center justify-between gap-3" style={{ height: 34 }}>
                    <span
                      data-indic-text={bwIndic ? 'true' : undefined}
                      className="truncate uppercase"
                      style={{
                        fontSize: bwIndic ? 24 : 30,
                        fontWeight: 900,
                        color: rightTextColor,
                        letterSpacing: bwIndic ? 0 : '0.02em',
                        lineHeight: 1.05,
                        textShadow: rightTextShadow,
                      }}
                    >
                      {bowlerName || 'BOWLER'}
                    </span>
                    <div className="flex items-baseline gap-4 shrink-0 tabular-nums">
                      <span
                        style={{
                          fontSize: 34,
                          fontWeight: 900,
                          color: rightTextColor,
                          lineHeight: 1,
                          textShadow: rightTextShadow,
                        }}
                      >
                        {bowlerFigs || '0-0'}
                      </span>
                      <span
                        style={{
                          fontSize: 23,
                          fontWeight: 800,
                          color: rightSubTextColor,
                          lineHeight: 1,
                          minWidth: 26,
                          textAlign: 'right',
                        }}
                      >
                        {displayBowlerOvers}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: Cycles between AT THIS STAGE (2nd inn comparison) and Live Over Ball Pills */}
                  <div className="flex items-center overflow-hidden" style={{ height: 34 }}>
                    {renderAtThisStage && atThisStageText ? (
                      <span
                        key={`cpl-stage-${atThisStageText}`}
                        className="cpl-anim-cycle truncate uppercase tabular-nums"
                        style={{
                          fontSize: 24,
                          fontWeight: 900,
                          color: rightTextColor,
                          letterSpacing: '0.025em',
                          lineHeight: 1,
                          textShadow: rightTextShadow,
                        }}
                      >
                        {atThisStageText}
                      </span>
                    ) : (
                      <div className="flex items-center gap-2 overflow-hidden">
                        {visibleBalls.map((b, i) => (
                          <CplBallPill key={b.id || `cpl-b-${i}`} ball={b} index={i} />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Center white swap flash (plays once on live bar mount, matches v1_swap.png) */}
              {!compact && (
                <div
                  aria-hidden="true"
                  className="cpl-anim-swap-flash pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2"
                  style={{
                    width: 520,
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 50%, rgba(255,255,255,0) 100%)',
                    zIndex: 14,
                  }}
                />
              )}

              {/* Right spacer: larger only when an actual uploaded logo is shown */}
              <div style={{ width: hasRightLogo ? 220 : 108 }} className="shrink-0" />
            </div>
          </div>

          {/* Pure Uploaded Team Logos (BIG, ZERO border/stroke, clash at center then slide outward on mount!) */}
          {hasLeftLogo && (
            <div
              className={`absolute flex items-center justify-center pointer-events-none ${compact ? '' : 'cpl-anim-logo-clash-l'}`}
              style={{ left: 74, top: 2, width: 138, height: 136, zIndex: 18 }}
            >
              <CplPureLogo logoUrl={batTeamLogo} alt={bCode} />
            </div>
          )}

          {hasRightLogo && (
            <div
              className={`absolute flex items-center justify-center pointer-events-none ${compact ? '' : 'cpl-anim-logo-clash-r'}`}
              style={{ right: 74, top: 2, width: 138, height: 136, zIndex: 18 }}
            >
              <CplPureLogo logoUrl={bowlTeamLogo} alt={wCode} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

/**
 * Shared exact CPL Matchup Full-Width Bar used by:
 * - Versus With Logo (`image_817e0fd6.png`)
 * - Toss (`image_81a422b7.png`)
 * - Tournament Name cycling intro (`20270102-1729-46.8777531_47dc6740.mp4`)
 */
function CplMatchupBarShell({
  team1,
  team2,
  team1Color,
  team2Color,
  showEdgeLogos = true,
  children,
}: {
  team1?: Team;
  team2?: Team;
  team1Color?: string;
  team2Color?: string;
  showEdgeLogos?: boolean;
  children: React.ReactNode;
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
  const [t1L1, t1L2] = splitCplTeamNameTwoLines(t1Name);
  const [t2L1, t2L2] = splitCplTeamNameTwoLines(t2Name);

  const leftHex = team1Color ? normalizeCplHex(team1Color, '#CC0000') : '#CC0000';
  const rightHex = team2Color ? normalizeCplHex(team2Color, '#008A00') : '#008A00';
  const leftText = getCplContrastTextColor(leftHex);
  const rightText = getCplContrastTextColor(rightHex);
  const leftShadow = leftText === '#0A0A0C' ? 'none' : '0 2px 6px rgba(0,0,0,0.34)';
  const rightShadow = rightText === '#0A0A0C' ? 'none' : '0 2px 6px rgba(0,0,0,0.34)';
  const leftWaveMid =
    getCplRelativeLuminance(leftHex) > 0.85 ? shadeCplHex(leftHex, -35) : leftHex;
  const rightWaveMid =
    getCplRelativeLuminance(rightHex) > 0.85 ? shadeCplHex(rightHex, -35) : rightHex;

  const hasT1Logo = showEdgeLogos && Boolean(team1?.logoUrl && team1.logoUrl.trim());
  const hasT2Logo = showEdgeLogos && Boolean(team2?.logoUrl && team2.logoUrl.trim());

  const t1FontSize = Math.max(t1L1.length, (t1L2 || '').length) > 16 ? 25 : t1L2 ? 30 : 34;
  const t2FontSize = Math.max(t2L1.length, (t2L2 || '').length) > 16 ? 25 : t2L2 ? 30 : 34;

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
          {/* Full-Width 88px CPL Matchup Bar */}
          <div
            className="absolute inset-x-0 flex items-stretch overflow-hidden"
            style={{
              top: BAR_TOP,
              height: BAR_H,
              background: '#FFFFFF',
              boxShadow: '0 8px 28px rgba(0,0,0,0.48)',
            }}
          >
            {/* LEFT TEAM PANEL (Team 1) */}
            <div
              className="relative flex items-center shrink-0 overflow-hidden"
              style={{
                width: 685,
                background: buildCplPanelGradient(leftHex, 'left'),
              }}
            >
              <CplFluidSwirlLeft isRed={leftHex !== '#008A00'} baseColor={leftHex} />
              <div style={{ width: hasT1Logo ? 210 : 72 }} className="shrink-0" />
              <div className="relative z-10 flex-1 min-w-0 flex flex-col items-center justify-center text-center pr-[96px]">
                <span
                  data-indic-text={isIndicText(t1L1) ? 'true' : undefined}
                  className="truncate max-w-full uppercase leading-[1.05]"
                  style={{
                    fontFamily: isIndicText(t1L1) ? CPL_FONT : CPL_WIDE_FONT,
                    fontSize: t1FontSize,
                    fontWeight: 800,
                    color: leftText,
                    letterSpacing: isIndicText(t1L1) ? 0 : '0.03em',
                    textShadow: leftShadow,
                  }}
                >
                  {t1L1}
                </span>
                {t1L2 && (
                  <span
                    data-indic-text={isIndicText(t1L2) ? 'true' : undefined}
                    className="truncate max-w-full uppercase leading-[1.05]"
                    style={{
                      fontFamily: isIndicText(t1L2) ? CPL_FONT : CPL_WIDE_FONT,
                      fontSize: t1FontSize,
                      fontWeight: 800,
                      color: leftText,
                      letterSpacing: isIndicText(t1L2) ? 0 : '0.03em',
                      textShadow: leftShadow,
                    }}
                  >
                    {t1L2}
                  </span>
                )}
              </div>

              {/* Left Curved Triple Wave Divider */}
              <svg
                viewBox="0 0 88 88"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 h-full"
                style={{ width: 88, zIndex: 4 }}
              >
                <path d="M52 0 C12 22, 18 56, 88 88 L88 0 Z" fill="#FFFFFF" />
                <path d="M40 0 C4 26, 12 60, 74 88 L62 88 C6 60, -2 26, 32 0 Z" fill="#FFFFFF" />
                <path d="M28 0 C-6 26, 4 62, 56 88 L46 88 C-2 60, -10 26, 22 0 Z" fill={leftWaveMid} />
                <path d="M16 0 C-14 26, -6 62, 36 88 L26 88 C-10 60, -18 26, 10 0 Z" fill="#FFFFFF" />
              </svg>
            </div>

            {/* CENTER PURE-WHITE PANEL (550px wide — content injected by Versus / Toss / Tournament) */}
            <div
              className="relative flex-1 min-w-0 flex items-center justify-center px-3 overflow-visible"
              style={{
                background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 65%, #EEF2F6 100%)',
                zIndex: 5,
              }}
            >
              {children}
            </div>

            {/* RIGHT TEAM PANEL (Team 2) */}
            <div
              className="relative flex items-center shrink-0 overflow-hidden"
              style={{
                width: 685,
                background: buildCplPanelGradient(rightHex, 'right'),
              }}
            >
              {/* Right Curved Triple Wave Divider */}
              <svg
                viewBox="0 0 88 88"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-0 h-full"
                style={{ width: 88, zIndex: 4 }}
              >
                <path d="M36 0 C76 22, 70 56, 0 88 L0 0 Z" fill="#FFFFFF" />
                <path d="M48 0 C84 26, 76 60, 14 88 L26 88 C82 60, 90 26, 56 0 Z" fill="#FFFFFF" />
                <path d="M60 0 C94 26, 84 62, 32 88 L42 88 C90 60, 98 26, 66 0 Z" fill={rightWaveMid} />
                <path d="M72 0 C102 26, 94 62, 52 88 L62 88 C98 60, 106 26, 78 0 Z" fill="#FFFFFF" />
              </svg>

              <CplFluidSwirlRight isGreen={rightHex === '#008A00'} baseColor={rightHex} />

              <div className="relative z-10 flex-1 min-w-0 flex flex-col items-center justify-center text-center pl-[96px]">
                <span
                  data-indic-text={isIndicText(t2L1) ? 'true' : undefined}
                  className="truncate max-w-full uppercase leading-[1.05]"
                  style={{
                    fontFamily: isIndicText(t2L1) ? CPL_FONT : CPL_WIDE_FONT,
                    fontSize: t2FontSize,
                    fontWeight: 800,
                    color: rightText,
                    letterSpacing: isIndicText(t2L1) ? 0 : '0.03em',
                    textShadow: rightShadow,
                  }}
                >
                  {t2L1}
                </span>
                {t2L2 && (
                  <span
                    data-indic-text={isIndicText(t2L2) ? 'true' : undefined}
                    className="truncate max-w-full uppercase leading-[1.05]"
                    style={{
                      fontFamily: isIndicText(t2L2) ? CPL_FONT : CPL_WIDE_FONT,
                      fontSize: t2FontSize,
                      fontWeight: 800,
                      color: rightText,
                      letterSpacing: isIndicText(t2L2) ? 0 : '0.03em',
                      textShadow: rightShadow,
                    }}
                  >
                    {t2L2}
                  </span>
                )}
              </div>
              <div style={{ width: hasT2Logo ? 210 : 72 }} className="shrink-0" />
            </div>
          </div>

          {/* Big Borderless Edge Team Logos popping cleanly above & below bar */}
          {hasT1Logo && (
            <div
              className="absolute flex items-center justify-center pointer-events-none"
              style={{ left: 66, top: 2, width: 138, height: 136, zIndex: 18 }}
            >
              <CplPureLogo logoUrl={team1?.logoUrl} alt={t1Name} />
            </div>
          )}
          {hasT2Logo && (
            <div
              className="absolute flex items-center justify-center pointer-events-none"
              style={{ right: 66, top: 2, width: 138, height: 136, zIndex: 18 }}
            >
              <CplPureLogo logoUrl={team2?.logoUrl} alt={t2Name} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Exact CPL Versus / Versus With Logo Lower-Third Strip (`image_817e0fd6.png`)
 * Matches full-width red/green CPL bar with big edge logos, stacked Orbitron team names,
 * and BOTH team logos side-by-side popping out of the white center block!
 */
export const CplVersusStrip = memo(function CplVersusStrip({
  team1,
  team2,
  team1Color,
  team2Color,
  showTeamLogo = false,
}: {
  team1?: Team;
  team2?: Team;
  team1Color?: string;
  team2Color?: string;
  tournamentName?: string;
  venueText?: string;
  showTeamLogo?: boolean;
}) {
  const showCenterLogos = showTeamLogo && Boolean(team1?.logoUrl || team2?.logoUrl);

  return (
    <div className="absolute bottom-3 inset-x-0 pointer-events-none">
      <CplMatchupBarShell
        team1={team1}
        team2={team2}
        team1Color={team1Color}
        team2Color={team2Color}
        showEdgeLogos={showTeamLogo}
      >
        {showCenterLogos ? (
          <div
            className="cpl-anim-matchup-slide flex items-center justify-center gap-6 pointer-events-none"
            style={{ position: 'relative', zIndex: 22 }}
          >
            {(team2?.logoUrl || team1?.logoUrl) && (
              <div className="flex items-center justify-center" style={{ width: 132, height: 132 }}>
                <img
                  src={team2?.logoUrl || STAR_EVENT_LIVE_LOGO}
                  alt={team2?.name || 'T2'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain block"
                  style={{ filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.45))' }}
                />
              </div>
            )}
            {(team1?.logoUrl || team2?.logoUrl) && (
              <div className="flex items-center justify-center" style={{ width: 132, height: 132 }}>
                <img
                  src={team1?.logoUrl || STAR_EVENT_LIVE_LOGO}
                  alt={team1?.name || 'T1'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain block"
                  style={{ filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.45))' }}
                />
              </div>
            )}
          </div>
        ) : (
          <span
            className="cpl-anim-matchup-slide uppercase"
            style={{
              fontFamily: CPL_WIDE_FONT,
              fontSize: 42,
              fontWeight: 900,
              color: '#0A0A0C',
              letterSpacing: '0.12em',
            }}
          >
            VS
          </span>
        )}
      </CplMatchupBarShell>
    </div>
  );
});

/**
 * Exact CPL Toss Strip (`image_81a422b7.png`)
 * Matches full-width red/green CPL bar with big edge logos, stacked Orbitron team names,
 * and clean crisp 2-line Toss decision centered in the white panel!
 */
export const CplTossStrip = memo(function CplTossStrip({
  tossWinnerName,
  decision,
  team1,
  team2,
  team1Color,
  team2Color,
}: {
  tossWinnerName: string;
  decision: string;
  team1?: Team;
  team2?: Team;
  team1Color?: string;
  team2Color?: string;
}) {
  const decWord =
    decision.toUpperCase().includes('BOWL') || decision.toUpperCase().includes('FIELD')
      ? 'BOWL'
      : 'BAT';
  const winnerLine = (tossWinnerName || 'TEAM').trim().toUpperCase();
  const actionLine = `WON THE TOSS & ELECTED TO ${decWord}`;

  return (
    <CplMatchupBarShell
      team1={team1}
      team2={team2}
      team1Color={team1Color}
      team2Color={team2Color}
      showEdgeLogos
    >
      <div className="cpl-anim-matchup-slide flex flex-col items-center justify-center text-center w-full px-3">
        <span
          className="truncate max-w-full uppercase leading-[1.08]"
          style={{
            fontSize: winnerLine.length > 26 ? 21 : 25,
            fontWeight: 900,
            color: '#0A0A0C',
            letterSpacing: '0.02em',
          }}
        >
          {winnerLine}
        </span>
        <span
          className="truncate max-w-full uppercase leading-[1.08] mt-[1px]"
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: '#0A0A0C',
            letterSpacing: '0.015em',
          }}
        >
          {actionLine}
        </span>
      </div>
    </CplMatchupBarShell>
  );
});

/**
 * Exact CPL Tournament Name Bar (`20270102-1729-46.8777531_47dc6740.mp4` frames 0s -> 5.3s -> 7.3s):
 * Full-width red/green CPL bar cycling cleanly in the white center block:
 *   1) Tournament Name
 *   2) LIVE FROM / Venue
 *   3) Toss Winner / WON THE TOSS & ELECTED TO BAT|BOWL
 */
export const CplTournamentBar = memo(function CplTournamentBar({
  tournamentName,
  venueText,
  tossWinnerName,
  tossDecision,
  team1,
  team2,
  team1Color,
  team2Color,
}: {
  tournamentName: string;
  venueText?: string;
  tossWinnerName?: string;
  tossDecision?: string;
  team1?: Team;
  team2?: Team;
  team1Color?: string;
  team2Color?: string;
}) {
  const cleanTour = (tournamentName || 'TOURNAMENT').trim().toUpperCase();
  const cleanVenue = (venueText || '').trim().toUpperCase();
  const cleanTossWin = (tossWinnerName || '').trim().toUpperCase();
  const decWord =
    String(tossDecision || '').toUpperCase().includes('BOWL') ||
    String(tossDecision || '').toUpperCase().includes('FIELD')
      ? 'BOWL'
      : 'BAT';

  const slides: Array<{ key: string; l1: string; l2?: string }> = [
    { key: 'tour', l1: cleanTour },
  ];
  if (cleanVenue) {
    slides.push({ key: 'venue', l1: 'LIVE FROM', l2: cleanVenue });
  }
  if (cleanTossWin) {
    slides.push({
      key: 'toss',
      l1: cleanTossWin,
      l2: `WON THE TOSS & ELECTED TO ${decWord}`,
    });
  }

  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (slides.length <= 1) return;
    const id = window.setInterval(() => {
      setIdx((p) => (p + 1) % slides.length);
    }, 3400);
    return () => window.clearInterval(id);
  }, [slides.length]);

  const active = slides[idx % slides.length] || slides[0];

  return (
    <div className="absolute bottom-3 inset-x-0 pointer-events-none">
      <CplMatchupBarShell
        team1={team1}
        team2={team2}
        team1Color={team1Color}
        team2Color={team2Color}
        showEdgeLogos
      >
        <div
          key={`cpl-tour-slide-${active.key}-${active.l1}`}
          className="cpl-anim-matchup-slide flex flex-col items-center justify-center text-center w-full px-3"
        >
          <span
            className="truncate max-w-full uppercase leading-[1.08]"
            style={{
              fontSize: active.l2 ? 24 : active.l1.length > 30 ? 22 : 27,
              fontWeight: 900,
              color: '#0A0A0C',
              letterSpacing: '0.02em',
            }}
          >
            {active.l1}
          </span>
          {active.l2 && (
            <span
              className="truncate max-w-full uppercase leading-[1.08] mt-[1px]"
              style={{
                fontSize: active.l2.length > 32 ? 20 : 23,
                fontWeight: 800,
                color: '#0A0A0C',
                letterSpacing: '0.015em',
              }}
            >
              {active.l2}
            </span>
          )}
        </div>
      </CplMatchupBarShell>
    </div>
  );
});

/**
 * Shared CPL Mini White Score Pill hanging beneath Last Wicket / Last Bowler (`image_dd2b5645.png`)
 */
function CplMiniScorePill({
  batCode,
  bowlCode,
  runs,
  wickets,
  oversText,
  isPowerplay,
  leftHex,
  rightHex,
}: {
  batCode: string;
  bowlCode: string;
  runs: number;
  wickets: number;
  oversText: string;
  isPowerplay?: boolean;
  leftHex: string;
  rightHex: string;
}) {
  const bCode = (batCode || 'T1').trim().toUpperCase().slice(0, 4);
  const wCode = (bowlCode || 'T2').trim().toUpperCase().slice(0, 4);
  const displayOvers = cleanOversLabel(oversText);

  return (
    <div
      className="relative flex items-center justify-center overflow-hidden mx-auto"
      style={{
        width: 740,
        height: 54,
        background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 65%, #E8EDF4 100%)',
        boxShadow: '0 8px 22px rgba(0, 0, 0, 0.42)',
        borderRadius: 2,
      }}
    >
      {/* Left curved green wave accent */}
      <svg
        viewBox="0 0 88 54"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 h-full"
        style={{ width: 88 }}
      >
        <path d="M0 0 L28 0 C6 18, 12 38, 66 54 L0 54 Z" fill={leftHex} opacity="0.95" />
        <path d="M18 0 C-2 18, 6 40, 56 54 L46 54 C0 38, -8 18, 12 0 Z" fill="#FFFFFF" />
        <path d="M28 0 C8 18, 16 40, 68 54 L59 54 C10 38, 2 18, 22 0 Z" fill="#FFFFFF" opacity="0.92" />
      </svg>

      {/* Center Mini Score Text */}
      <div className="relative z-10 flex items-center justify-center gap-7 px-16 tabular-nums">
        <span
          className="uppercase shrink-0"
          style={{
            fontSize: 28,
            fontWeight: 900,
            color: '#4A35D6',
            letterSpacing: '0.02em',
            lineHeight: 1,
          }}
        >
          {bCode}
          <span style={{ textTransform: 'lowercase', fontWeight: 800, margin: '0 4px' }}>v</span>
          {wCode}
        </span>

        <span
          style={{
            fontSize: 42,
            fontWeight: 900,
            color: '#09090B',
            letterSpacing: '-0.02em',
            lineHeight: 0.95,
          }}
        >
          {`${runs}-${wickets}`}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className="uppercase"
            style={{
              fontSize: 24,
              fontWeight: 900,
              color: '#4A35D6',
              letterSpacing: '0.02em',
              lineHeight: 1,
            }}
          >
            {`${displayOvers} ${displayOvers === '1' ? 'OVER' : 'OVERS'}`}
          </span>
          {isPowerplay && (
            <span
              className="flex items-center justify-center shrink-0"
              style={{
                width: 24,
                height: 24,
                borderRadius: 3,
                background: '#09090B',
                color: '#FFFFFF',
                fontSize: 16,
                fontWeight: 900,
                lineHeight: 1,
              }}
            >
              P
            </span>
          )}
        </div>
      </div>

      {/* Right curved red wave accent */}
      <svg
        viewBox="0 0 88 54"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 h-full"
        style={{ width: 88 }}
      >
        <path d="M88 0 L60 0 C82 18, 76 38, 22 54 L88 54 Z" fill={rightHex} opacity="0.95" />
        <path d="M70 0 C90 18, 82 40, 32 54 L42 54 C88 38, 96 18, 76 0 Z" fill="#FFFFFF" />
        <path d="M60 0 C80 18, 72 40, 20 54 L29 54 C78 38, 86 18, 66 0 Z" fill="#FFFFFF" opacity="0.92" />
      </svg>
    </div>
  );
}

/**
 * Exact CPL Last Wicket Card (`image_dd2b5645.png`)
 */
export const CplLastWicketCard = memo(function CplLastWicketCard({
  batterName,
  dismissalText,
  runs,
  balls,
  teamLogo,
  teamColor,
  oppColor,
  batCode,
  bowlCode,
  scoreRuns,
  scoreWickets,
  oversText,
  isPowerplay,
}: {
  batterName: string;
  dismissalText: string;
  runs: number;
  balls: number;
  teamLogo?: string;
  teamColor?: string;
  oppColor?: string;
  batCode: string;
  bowlCode: string;
  scoreRuns: number;
  scoreWickets: number;
  oversText: string;
  isPowerplay?: boolean;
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

  const leftHex = teamColor ? normalizeCplHex(teamColor, '#008A00') : '#008A00';
  const rightHex = oppColor ? normalizeCplHex(oppColor, '#CC0000') : '#CC0000';
  const topText = getCplContrastTextColor(leftHex);
  const topSubText = topText === '#0A0A0C' ? 'rgba(10,10,12,0.85)' : 'rgba(255,255,255,0.92)';
  const hasLogo = Boolean(teamLogo && teamLogo.trim());
  const cleanName = (batterName || 'BATTER').trim().toUpperCase();
  const cleanDismissal = (dismissalText || 'OUT').trim();

  return (
    <div
      ref={hostRef}
      className="absolute inset-x-0 bottom-3 pointer-events-none select-none overflow-hidden flex justify-center"
      style={{ height: 196 * scale, fontFamily: CPL_FONT }}
    >
      <div
        style={{
          width: BASE_W,
          height: 196,
          transform: `scale(${scale})`,
          transformOrigin: 'top center',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        <div className="cpl-anim-lw-in relative flex flex-col items-center">
          {/* Main 2-Row Last Wicket Card (1200px wide) */}
          <div className="relative" style={{ width: 1200 }}>
            {/* Big Overlapping Team Logo on Left */}
            {hasLogo && (
              <div
                className="absolute flex items-center justify-center pointer-events-none"
                style={{ left: -14, top: -18, width: 148, height: 148, zIndex: 20 }}
              >
                <img
                  src={teamLogo}
                  alt={batCode}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain block"
                  style={{ filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.52))' }}
                />
              </div>
            )}

            <div
              className="w-full overflow-hidden"
              style={{ boxShadow: '0 10px 28px rgba(0,0,0,0.5)' }}
            >
              {/* Top Row: Team-Color Batter Name + Runs & Balls */}
              <div
                className="flex items-center justify-between pr-9"
                style={{
                  height: 70,
                  paddingLeft: hasLogo ? 156 : 36,
                  background: buildCplPanelGradient(leftHex, 'left'),
                }}
              >
                <span
                  data-indic-text={isIndicText(cleanName) ? 'true' : undefined}
                  className="truncate uppercase leading-none"
                  style={{
                    fontFamily: isIndicText(cleanName) ? CPL_FONT : CPL_WIDE_FONT,
                    fontSize: cleanName.length > 22 ? 32 : 40,
                    fontWeight: 700,
                    color: topText,
                    letterSpacing: isIndicText(cleanName) ? 0 : '0.03em',
                    textShadow: topText === '#0A0A0C' ? 'none' : '0 2px 6px rgba(0,0,0,0.32)',
                  }}
                >
                  {cleanName}
                </span>

                <div className="flex items-baseline gap-4 shrink-0 tabular-nums ml-6">
                  <span
                    style={{
                      fontFamily: CPL_WIDE_FONT,
                      fontSize: 44,
                      fontWeight: 800,
                      color: topText,
                      lineHeight: 1,
                    }}
                  >
                    {runs}
                  </span>
                  <span
                    style={{
                      fontFamily: CPL_WIDE_FONT,
                      fontSize: 27,
                      fontWeight: 700,
                      color: topSubText,
                      lineHeight: 1,
                    }}
                  >
                    {balls}
                  </span>
                </div>
              </div>

              {/* Bottom Row: Deep CPL Royal Indigo-Purple Dismissal Bar */}
              <div
                className="flex items-center pr-9"
                style={{
                  height: 46,
                  paddingLeft: hasLogo ? 156 : 36,
                  background: 'linear-gradient(90deg, #2C1E70 0%, #241963 58%, #1A1249 100%)',
                  borderTop: '1px solid rgba(255,255,255,0.18)',
                }}
              >
                <span
                  className="truncate leading-none"
                  style={{
                    fontFamily: CPL_WIDE_FONT,
                    fontSize: cleanDismissal.length > 36 ? 20 : 24,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    letterSpacing: '0.04em',
                  }}
                >
                  {cleanDismissal}
                </span>
              </div>
            </div>
          </div>

          {/* Hanging Mini Pure-White Curved-Wave Score Pill */}
          <div style={{ marginTop: 4 }}>
            <CplMiniScorePill
              batCode={batCode}
              bowlCode={bowlCode}
              runs={scoreRuns}
              wickets={scoreWickets}
              oversText={oversText}
              isPowerplay={isPowerplay}
              leftHex={leftHex}
              rightHex={rightHex}
            />
          </div>
        </div>
      </div>
    </div>
  );
});

/**
 * Matching CPL Last Bowler Card (same clean aesthetic as `CplLastWicketCard`)
 */
export const CplLastBowlerCard = memo(function CplLastBowlerCard({
  bowlerName,
  wickets,
  runs,
  overs,
  economy,
  teamLogo,
  teamColor,
  oppColor,
  batCode,
  bowlCode,
  scoreRuns,
  scoreWickets,
  oversText,
  isPowerplay,
}: {
  bowlerName: string;
  wickets: number;
  runs: number;
  overs: string;
  economy?: string;
  teamLogo?: string;
  teamColor?: string;
  oppColor?: string;
  batCode: string;
  bowlCode: string;
  scoreRuns: number;
  scoreWickets: number;
  oversText: string;
  isPowerplay?: boolean;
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

  const bowlHex = teamColor ? normalizeCplHex(teamColor, '#CC0000') : '#CC0000';
  const batHex = oppColor ? normalizeCplHex(oppColor, '#008A00') : '#008A00';
  const topText = getCplContrastTextColor(bowlHex);
  const topSubText = topText === '#0A0A0C' ? 'rgba(10,10,12,0.85)' : 'rgba(255,255,255,0.92)';
  const hasLogo = Boolean(teamLogo && teamLogo.trim());
  const cleanName = (bowlerName || 'BOWLER').trim().toUpperCase();

  return (
    <div
      ref={hostRef}
      className="absolute inset-x-0 bottom-3 pointer-events-none select-none overflow-hidden flex justify-center"
      style={{ height: 196 * scale, fontFamily: CPL_FONT }}
    >
      <div
        style={{
          width: BASE_W,
          height: 196,
          transform: `scale(${scale})`,
          transformOrigin: 'top center',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        <div className="cpl-anim-lw-in relative flex flex-col items-center">
          <div className="relative" style={{ width: 1200 }}>
            {hasLogo && (
              <div
                className="absolute flex items-center justify-center pointer-events-none"
                style={{ left: -14, top: -18, width: 148, height: 148, zIndex: 20 }}
              >
                <img
                  src={teamLogo}
                  alt={bowlCode}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain block"
                  style={{ filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.52))' }}
                />
              </div>
            )}

            <div
              className="w-full overflow-hidden"
              style={{ boxShadow: '0 10px 28px rgba(0,0,0,0.5)' }}
            >
              <div
                className="flex items-center justify-between pr-9"
                style={{
                  height: 70,
                  paddingLeft: hasLogo ? 156 : 36,
                  background: buildCplPanelGradient(bowlHex, 'right'),
                }}
              >
                <span
                  data-indic-text={isIndicText(cleanName) ? 'true' : undefined}
                  className="truncate uppercase leading-none"
                  style={{
                    fontFamily: isIndicText(cleanName) ? CPL_FONT : CPL_WIDE_FONT,
                    fontSize: cleanName.length > 22 ? 32 : 40,
                    fontWeight: 700,
                    color: topText,
                    letterSpacing: isIndicText(cleanName) ? 0 : '0.03em',
                    textShadow: topText === '#0A0A0C' ? 'none' : '0 2px 6px rgba(0,0,0,0.32)',
                  }}
                >
                  {cleanName}
                </span>

                <div className="flex items-baseline gap-4 shrink-0 tabular-nums ml-6">
                  <span
                    style={{
                      fontFamily: CPL_WIDE_FONT,
                      fontSize: 44,
                      fontWeight: 800,
                      color: topText,
                      lineHeight: 1,
                    }}
                  >
                    {`${wickets}-${runs}`}
                  </span>
                  <span
                    style={{
                      fontFamily: CPL_WIDE_FONT,
                      fontSize: 27,
                      fontWeight: 700,
                      color: topSubText,
                      lineHeight: 1,
                    }}
                  >
                    {cleanOversLabel(overs)}
                  </span>
                </div>
              </div>

              <div
                className="flex items-center justify-between pr-9"
                style={{
                  height: 46,
                  paddingLeft: hasLogo ? 156 : 36,
                  background: 'linear-gradient(90deg, #2C1E70 0%, #241963 58%, #1A1249 100%)',
                  borderTop: '1px solid rgba(255,255,255,0.18)',
                }}
              >
                <span
                  className="uppercase leading-none"
                  style={{
                    fontFamily: CPL_WIDE_FONT,
                    fontSize: 22,
                    fontWeight: 700,
                    color: '#FFFFFF',
                    letterSpacing: '0.06em',
                  }}
                >
                  LAST BOWLER
                </span>
                {economy && (
                  <span
                    className="tabular-nums uppercase leading-none"
                    style={{
                      fontFamily: CPL_WIDE_FONT,
                      fontSize: 22,
                      fontWeight: 700,
                      color: '#E2E8F0',
                      letterSpacing: '0.05em',
                    }}
                  >
                    {`ECON ${economy}`}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 4 }}>
            <CplMiniScorePill
              batCode={batCode}
              bowlCode={bowlCode}
              runs={scoreRuns}
              wickets={scoreWickets}
              oversText={oversText}
              isPowerplay={isPowerplay}
              leftHex={batHex}
              rightHex={bowlHex}
            />
          </div>
        </div>
      </div>
    </div>
  );
});
