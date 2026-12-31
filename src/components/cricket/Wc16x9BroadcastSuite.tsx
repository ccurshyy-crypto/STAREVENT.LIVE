import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { computeBattingCard, formatOvers } from '../../data/cricketSampleData';
import type { BallEvent, CricketMatch, InningsState, Team, Tournament } from '../../types/cricketSuite';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

const STAGE_W = 1920;
const STAGE_H = 1080;

function splitNameParts(fullName: string): { first: string; last: string } {
  const clean = (fullName || '').trim().toUpperCase();
  if (!clean) return { first: '', last: 'PLAYER' };
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { first: '', last: parts[0] };
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1],
  };
}

function teamCode(team?: Team, fallback = 'TEAM'): string {
  return (team?.shortName || team?.name || fallback).trim().toUpperCase().slice(0, 5);
}

/**
 * Splits a dismissal string into left part (e.g., "c AXAR", "st PANT", "lbw", "run out")
 * and bowler part (e.g., "b KULDEEP") for clean broadcast column alignment.
 */
function parseDismissalParts(
  ball: BallEvent | undefined,
  fallbackText: string,
  bowlTeam: Team | undefined,
  isOut: boolean
): { methodPart: string; bowlerPart: string; singleLine: string } {
  if (!isOut) {
    const clean = (fallbackText || 'NOT OUT').trim().toUpperCase();
    return { methodPart: clean, bowlerPart: '', singleLine: clean };
  }

  const bowlerPlayer = ball?.bowlerId
    ? bowlTeam?.players?.find((p) => p.id === ball.bowlerId)
    : undefined;
  const bowlerLast = bowlerPlayer?.name
    ? bowlerPlayer.name.trim().split(/\s+/).slice(-1)[0].toUpperCase()
    : '';
  const fielderLast = ball?.fielderName
    ? ball.fielderName.trim().split(/\s+/).slice(-1)[0].toUpperCase()
    : '';

  const wt = (ball?.wicketType || '').trim().toLowerCase();
  if (wt.includes('caught') || wt === 'c') {
    if (wt.includes('bowled') || wt === 'c & b') {
      const m = 'c & b';
      const b = bowlerLast;
      return { methodPart: m, bowlerPart: b, singleLine: `${m} ${b}`.trim() };
    }
    const m = fielderLast ? `c ${fielderLast}` : 'c';
    const b = bowlerLast ? `b ${bowlerLast}` : '';
    return { methodPart: m, bowlerPart: b, singleLine: [m, b].filter(Boolean).join('  ') };
  }
  if (wt.includes('lbw')) {
    const b = bowlerLast ? `b ${bowlerLast}` : '';
    return { methodPart: 'lbw', bowlerPart: b, singleLine: ['lbw', b].filter(Boolean).join('  ') };
  }
  if (wt.includes('stump')) {
    const m = fielderLast ? `st ${fielderLast}` : 'st';
    const b = bowlerLast ? `b ${bowlerLast}` : '';
    return { methodPart: m, bowlerPart: b, singleLine: [m, b].filter(Boolean).join('  ') };
  }
  if (wt.includes('run out') || wt === 'runout') {
    const m = fielderLast ? `run out (${fielderLast})` : 'run out';
    return { methodPart: m, bowlerPart: '', singleLine: m };
  }
  if (wt.includes('bowled')) {
    const b = bowlerLast ? `b ${bowlerLast}` : 'bowled';
    return { methodPart: '', bowlerPart: b, singleLine: b };
  }
  if (wt.includes('hit wicket')) {
    const b = bowlerLast ? `b ${bowlerLast}` : '';
    return { methodPart: 'hit wkt', bowlerPart: b, singleLine: ['hit wkt', b].filter(Boolean).join('  ') };
  }

  const upper = (fallbackText || 'OUT').trim().toUpperCase();
  return { methodPart: upper, bowlerPart: '', singleLine: upper };
}

function getExtrasTotal(inn: InningsState): number {
  const ex = inn.extras;
  if (!ex) return 0;
  return (
    (Number(ex.wd) || 0) +
    (Number(ex.nb) || 0) +
    (Number(ex.lb) || 0) +
    (Number(ex.bye) || 0) +
    (Number(ex.penalty) || 0)
  );
}

/** Sunburst colorful fan arcs for the left dark carbon sidebar of the Batting Card */
function SunburstFanSvg() {
  const colors = [
    '#2563EB',
    '#1D4ED8',
    '#0EA5E9',
    '#14B8A6',
    '#22C55E',
    '#84CC16',
    '#EAB308',
    '#F97316',
    '#EF4444',
    '#EC4899',
    '#9333EA',
  ];
  return (
    <svg
      width="160"
      height="250"
      viewBox="0 0 160 250"
      style={{ display: 'block', flexShrink: 0, pointerEvents: 'none' }}
      aria-hidden="true"
    >
      {colors.map((c, idx) => {
        const startAngle = (-78 + idx * 14) * (Math.PI / 180);
        const endAngle = (-78 + (idx + 1) * 14) * (Math.PI / 180);
        const rOuter = 205;
        const cx = -24;
        const cy = 126;
        const x1 = cx + Math.cos(startAngle) * rOuter;
        const y1 = cy + Math.sin(startAngle) * rOuter;
        const x2 = cx + Math.cos(endAngle) * rOuter;
        const y2 = cy + Math.sin(endAngle) * rOuter;
        const d = `M ${cx} ${cy} Q ${cx + Math.cos((startAngle + endAngle) / 2) * (rOuter * 0.52)} ${
          cy + Math.sin((startAngle + endAngle) / 2) * (rOuter * 0.52) - 18
        } ${x1} ${y1} L ${x2} ${y2} Z`;
        return <path key={idx} d={d} fill={c} opacity={0.86} />;
      })}
      {/* Dark inner curves to give broadcast petal depth */}
      <circle cx="-36" cy="126" r="88" fill="none" stroke="rgba(10,12,24,0.45)" strokeWidth="26" />
      <circle cx="-36" cy="126" r="134" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2" />
    </svg>
  );
}

/** Crisp white mini cricket stumps icon for the Fall of Wickets footer */
function MiniStumpsSvg() {
  return (
    <svg width="46" height="82" viewBox="0 0 46 82" aria-hidden="true" style={{ flexShrink: 0 }}>
      <g fill="none" stroke="#FFFFFF" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
        {/* Left stump tilted out */}
        <line x1="15" y1="76" x2="7" y2="20" />
        {/* Middle stump */}
        <line x1="23" y1="76" x2="23" y2="14" />
        {/* Right stump tilted */}
        <line x1="31" y1="76" x2="39" y2="22" />
        {/* Flying bails */}
        <line x1="6" y1="12" x2="18" y2="6" strokeWidth="3.5" />
        <line x1="28" y1="6" x2="40" y2="14" strokeWidth="3.5" />
      </g>
    </svg>
  );
}

export interface Wc16x9LastWicketCardProps {
  batterName: string;
  dismissalText: string;
  runs: number;
  balls: number;
  team?: Team;
  showTeamLogo?: boolean;
}

/**
 * Exact `World Asia Cup 2025` (`wc-16x9-pro`) Last Wicket lower-third card.
 * Lavender patterned logo wing + royal-blue/violet center + angled deep-indigo score block.
 */
export const Wc16x9LastWicketCard = memo(function Wc16x9LastWicketCard({
  batterName,
  dismissalText,
  runs,
  balls,
  team,
  showTeamLogo = true,
}: Wc16x9LastWicketCardProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  // 0: initial hidden slightly low | 1: compact wing + score rises in | 2: full horizontal expand
  const [phase, setPhase] = useState<0 | 1 | 2>(0);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      setScale(Math.max(0.2, w / STAGE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setPhase(0);
    let raf1 = 0;
    let raf2 = 0;
    let timer = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setPhase(1);
        timer = window.setTimeout(() => setPhase(2), 340);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (timer) window.clearTimeout(timer);
    };
  }, [batterName, dismissalText, runs, balls]);

  const { first, last } = splitNameParts(batterName);
  const logoSrc = showTeamLogo && team?.logoUrl ? team.logoUrl : STAR_EVENT_LIVE_LOGO;
  const isCollapsed = phase < 2;
  const isVisible = phase >= 1;

  return (
    <div
      ref={hostRef}
      className="absolute bottom-4 inset-x-0 z-10 pointer-events-none select-none overflow-hidden"
      style={{
        height: 224 * scale,
        fontFamily: "'Montserrat', 'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: '50%',
          width: STAGE_W,
          height: 224,
          transform: `translateX(-50%) scale(${scale})`,
          transformOrigin: 'bottom center',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          paddingBottom: 80,
        }}
      >
        <div
          style={{
            width: isCollapsed ? 404 : 1054,
            height: 128,
            borderRadius: 16,
            border: '2.5px solid #4A66D8',
            boxShadow: '0 18px 46px rgba(4, 6, 36, 0.62)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'stretch',
            background: '#1E0E8E',
            position: 'relative',
            opacity: isVisible ? 1 : 0,
            transform: isVisible ? 'translateY(0px)' : 'translateY(30px)',
            transition:
              'width 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out, transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'width, transform, opacity',
          }}
        >
          {/* Left Lavender Patterned Wing + Logo Frame */}
          <div
            style={{
              width: 196,
              flexShrink: 0,
              position: 'relative',
              background: 'linear-gradient(135deg, #ADA4CE 0%, #8E84B5 52%, #7E75A8 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRight: '3px solid rgba(110, 145, 255, 0.65)',
              overflow: 'hidden',
              zIndex: 2,
            }}
          >
            {/* Subtle Lavender Swirl Pattern */}
            <svg
              width="196"
              height="128"
              viewBox="0 0 196 128"
              style={{ position: 'absolute', inset: 0, opacity: 0.25, pointerEvents: 'none' }}
              aria-hidden="true"
            >
              <path d="M-18 124 Q34 38 118 134" fill="none" stroke="#FFFFFF" strokeWidth="14" />
              <path d="M40 -10 Q112 52 206 16" fill="none" stroke="#E9D5FF" strokeWidth="11" />
              <path d="M126 138 Q152 62 212 88" fill="none" stroke="#4C1D95" strokeWidth="10" />
            </svg>

            <div
              style={{
                position: 'relative',
                zIndex: 1,
                width: 158,
                height: 108,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={logoSrc}
                alt={teamCode(team)}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 4px 12px rgba(10, 12, 36, 0.42))',
                }}
              />
            </div>
          </div>

          {/* Center Royal-Blue / Violet Name & Dismissal Strip (shutter-revealed as card expands) */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              position: 'relative',
              background: 'linear-gradient(90deg, #1E3BB8 0%, #261BB0 45%, #34089A 100%)',
              display: 'flex',
              alignItems: 'center',
              overflow: 'hidden',
            }}
          >
            {/* Subtle Broadcast Sweep Lines */}
            <svg
              width="650"
              height="128"
              viewBox="0 0 650 128"
              style={{ position: 'absolute', inset: 0, opacity: 0.28, pointerEvents: 'none' }}
              aria-hidden="true"
            >
              <path d="M-20 112 Q240 60 660 126" fill="none" stroke="#E879F9" strokeWidth="2.5" />
              <path d="M120 128 Q390 78 670 102" fill="none" stroke="#38BDF8" strokeWidth="2" />
            </svg>

            <div
              style={{
                width: 660,
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                padding: '0 44px 0 44px',
                gap: 8,
                position: 'relative',
                zIndex: 1,
                opacity: isCollapsed ? 0 : 1,
                transition: 'opacity 320ms ease-out 180ms',
              }}
            >
              {/* Player Name: First regular, LAST bold */}
              <div
                style={{
                  fontSize: first.length + last.length > 18 ? 36 : 46,
                  lineHeight: 1.02,
                  color: '#FFFFFF',
                  letterSpacing: '0.02em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {first && <span style={{ fontWeight: 400, marginRight: 12 }}>{first}</span>}
                <span style={{ fontWeight: 900 }}>{last}</span>
              </div>

              {/* Dismissal Line */}
              <div
                style={{
                  fontSize: dismissalText.length > 26 ? 24 : 30,
                  fontWeight: 700,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  opacity: 0.96,
                }}
              >
                {dismissalText}
              </div>
            </div>
          </div>

          {/* Right Angled Deep-Indigo Runs / Balls Block */}
          <div
            style={{
              width: 244,
              flexShrink: 0,
              marginLeft: -56,
              clipPath: 'polygon(26% 0%, 100% 0%, 100% 100%, 0% 100%)',
              background: 'linear-gradient(180deg, #1E0594 0%, #2B038A 58%, #16026A 100%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              paddingLeft: 38,
              color: '#FFFFFF',
              fontVariantNumeric: 'tabular-nums',
              position: 'relative',
              zIndex: 2,
            }}
          >
            <span style={{ fontSize: 66, fontWeight: 900, lineHeight: 0.94, letterSpacing: '-0.02em' }}>
              {runs}
            </span>
            <span style={{ fontSize: 29, fontWeight: 500, lineHeight: 1.05, marginTop: 4, opacity: 0.94 }}>
              {balls}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});

export interface Wc16x9LastBowlerCardProps {
  bowlerName: string;
  subtitleText: string;
  figures: string;
  overs: string;
  team?: Team;
  showTeamLogo?: boolean;
}

/**
 * Exact `World Asia Cup 2025` (`wc-16x9-pro`) Last Bowler lower-third card.
 * Matches `Wc16x9LastWicketCard` identically: lavender logo wing + royal-blue/violet center + angled indigo figures block.
 */
export const Wc16x9LastBowlerCard = memo(function Wc16x9LastBowlerCard({
  bowlerName,
  subtitleText,
  figures,
  overs,
  team,
  showTeamLogo = true,
}: Wc16x9LastBowlerCardProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  // 0: initial hidden slightly low | 1: compact wing + figures rises in | 2: full horizontal expand
  const [phase, setPhase] = useState<0 | 1 | 2>(0);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      setScale(Math.max(0.2, w / STAGE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setPhase(0);
    let raf1 = 0;
    let raf2 = 0;
    let timer = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setPhase(1);
        timer = window.setTimeout(() => setPhase(2), 340);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (timer) window.clearTimeout(timer);
    };
  }, [bowlerName, subtitleText, figures, overs]);

  const { first, last } = splitNameParts(bowlerName);
  const logoSrc = showTeamLogo && team?.logoUrl ? team.logoUrl : STAR_EVENT_LIVE_LOGO;
  const figText = (figures || '0-0').trim();
  const ovText = (overs || '0.0').trim();
  const isCollapsed = phase < 2;
  const isVisible = phase >= 1;

  return (
    <div
      ref={hostRef}
      className="absolute bottom-4 inset-x-0 z-10 pointer-events-none select-none overflow-hidden"
      style={{
        height: 224 * scale,
        fontFamily: "'Montserrat', 'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: '50%',
          width: STAGE_W,
          height: 224,
          transform: `translateX(-50%) scale(${scale})`,
          transformOrigin: 'bottom center',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          paddingBottom: 80,
        }}
      >
        <div
          style={{
            width: isCollapsed ? 404 : 1054,
            height: 128,
            borderRadius: 16,
            border: '2.5px solid #4A66D8',
            boxShadow: '0 18px 46px rgba(4, 6, 36, 0.62)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'stretch',
            background: '#1E0E8E',
            position: 'relative',
            opacity: isVisible ? 1 : 0,
            transform: isVisible ? 'translateY(0px)' : 'translateY(30px)',
            transition:
              'width 620ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out, transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'width, transform, opacity',
          }}
        >
          {/* Left Lavender Patterned Wing + Transparent Enlarged Logo */}
          <div
            style={{
              width: 196,
              flexShrink: 0,
              position: 'relative',
              background: 'linear-gradient(135deg, #ADA4CE 0%, #8E84B5 52%, #7E75A8 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRight: '3px solid rgba(110, 145, 255, 0.65)',
              overflow: 'hidden',
              zIndex: 2,
            }}
          >
            <svg
              width="196"
              height="128"
              viewBox="0 0 196 128"
              style={{ position: 'absolute', inset: 0, opacity: 0.25, pointerEvents: 'none' }}
              aria-hidden="true"
            >
              <path d="M-18 124 Q34 38 118 134" fill="none" stroke="#FFFFFF" strokeWidth="14" />
              <path d="M40 -10 Q112 52 206 16" fill="none" stroke="#E9D5FF" strokeWidth="11" />
              <path d="M126 138 Q152 62 212 88" fill="none" stroke="#4C1D95" strokeWidth="10" />
            </svg>

            <div
              style={{
                position: 'relative',
                zIndex: 1,
                width: 158,
                height: 108,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img
                src={logoSrc}
                alt={teamCode(team)}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 4px 12px rgba(10, 12, 36, 0.42))',
                }}
              />
            </div>
          </div>

          {/* Center Royal-Blue / Violet Name & Stats Strip (shutter-revealed as card expands) */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              position: 'relative',
              background: 'linear-gradient(90deg, #1E3BB8 0%, #261BB0 45%, #34089A 100%)',
              display: 'flex',
              alignItems: 'center',
              overflow: 'hidden',
            }}
          >
            <svg
              width="650"
              height="128"
              viewBox="0 0 650 128"
              style={{ position: 'absolute', inset: 0, opacity: 0.28, pointerEvents: 'none' }}
              aria-hidden="true"
            >
              <path d="M-20 112 Q240 60 660 126" fill="none" stroke="#E879F9" strokeWidth="2.5" />
              <path d="M120 128 Q390 78 670 102" fill="none" stroke="#38BDF8" strokeWidth="2" />
            </svg>

            <div
              style={{
                width: 660,
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                padding: '0 44px 0 44px',
                gap: 8,
                position: 'relative',
                zIndex: 1,
                opacity: isCollapsed ? 0 : 1,
                transition: 'opacity 320ms ease-out 180ms',
              }}
            >
              {/* Bowler Name: First regular, LAST bold */}
              <div
                style={{
                  fontSize: first.length + last.length > 18 ? 36 : 46,
                  lineHeight: 1.02,
                  color: '#FFFFFF',
                  letterSpacing: '0.02em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {first && <span style={{ fontWeight: 400, marginRight: 12 }}>{first}</span>}
                <span style={{ fontWeight: 900 }}>{last}</span>
              </div>

              {/* Stats Line */}
              <div
                style={{
                  fontSize: subtitleText.length > 26 ? 24 : 29,
                  fontWeight: 700,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  opacity: 0.96,
                }}
              >
                {subtitleText}
              </div>
            </div>
          </div>

          {/* Right Angled Deep-Indigo Figures / Overs Block */}
          <div
            style={{
              width: 244,
              flexShrink: 0,
              marginLeft: -56,
              clipPath: 'polygon(26% 0%, 100% 0%, 100% 100%, 0% 100%)',
              background: 'linear-gradient(180deg, #1E0594 0%, #2B038A 58%, #16026A 100%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              paddingLeft: 38,
              color: '#FFFFFF',
              fontVariantNumeric: 'tabular-nums',
              position: 'relative',
              zIndex: 2,
            }}
          >
            <span
              style={{
                fontSize: figText.length >= 5 ? 46 : 56,
                fontWeight: 900,
                lineHeight: 0.98,
                letterSpacing: '-0.02em',
              }}
            >
              {figText}
            </span>
            <span
              style={{
                fontSize: 28,
                fontWeight: 500,
                lineHeight: 1.05,
                marginTop: 5,
                opacity: 0.94,
              }}
            >
              {ovText}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});

export interface Wc16x9BattingCardOverlayProps {
  match: CricketMatch;
  innings: InningsState;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

/**
 * Exact `World Asia Cup 2025` (`wc-16x9-pro`) 16:9 Full Batting Card Overlay.
 * Left dark carbon sidebar + 4 tabs + 11 rows (active NOT OUT rows highlighted green) + FOW/Score footer.
 */
export const Wc16x9BattingCardOverlay = memo(function Wc16x9BattingCardOverlay({
  match,
  innings,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9BattingCardOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      const h = el.clientHeight || STAGE_H;
      setScale(Math.min(w / STAGE_W, h / STAGE_H));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const batTeam = teamMap.get(innings.battingTeamId) || teamMap.get(match.team1Id);
  const bowlTeam = teamMap.get(innings.bowlingTeamId) || teamMap.get(match.team2Id);
  const team1 = teamMap.get(match.team1Id) || batTeam;
  const team2 = teamMap.get(match.team2Id) || bowlTeam;

  const t1Code = teamCode(team1, 'T1');
  const t2Code = teamCode(team2, 'T2');
  const batCode = teamCode(batTeam, 'BAT');

  const cardRows = computeBattingCard(innings, batTeam);
  // Build up to 11 rows: batters who batted/are at crease first, padded from squad if needed
  const squadPlayers = Array.isArray(batTeam?.players) ? batTeam.players : [];
  const rowById = new Map(cardRows.map((r) => [r.playerId, r]));
  const orderedIds = cardRows.map((r) => r.playerId);
  for (const p of squadPlayers) {
    if (p?.id && !orderedIds.includes(p.id)) orderedIds.push(p.id);
  }
  const displayRows = orderedIds.slice(0, 11).map((pid) => {
    const existing = rowById.get(pid);
    if (existing) return existing;
    const player = squadPlayers.find((p) => p.id === pid);
    return {
      playerId: pid,
      playerName: player?.name || 'PLAYER',
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      sr: '0.0',
      isOut: false,
      dismissalText: '',
      isStriker: false,
      isNonStriker: false,
    };
  });

  // Lookup wicket ball per dismissed player for crisp `c FIELDER  b BOWLER` split
  const wicketBallByPlayer = new Map<string, BallEvent>();
  for (const b of innings.balls || []) {
    if (b.isWicket) {
      const outId = b.dismissedPlayerId || b.strikerId;
      wicketBallByPlayer.set(outId, b);
    }
  }

  const safeFow = Array.isArray(innings.fallOfWickets) ? innings.fallOfWickets : [];
  const fowByNum = new Map(safeFow.map((f) => [f.wicketNumber, f]));
  const extrasTotal = getExtrasTotal(innings);
  const oversDisplay = formatOvers(innings.legalBalls);

  const headerTitleParts = [
    tournament?.name || channelTitle,
    match.stageBadge,
    match.matchLabel,
  ].filter(Boolean);
  const headerTitle = (headerTitleParts.join(': ') || 'STAR EVENT LIVE').toUpperCase();

  const logoSrc = showTeamLogo && batTeam?.logoUrl ? batTeam.logoUrl : STAR_EVENT_LIVE_LOGO;

  const tabs: Array<{ label: string; active?: boolean }> = [
    { label: 'BATTING', active: true },
    { label: "P'SHIPS" },
    { label: 'BOWLING' },
    { label: 'SUMMARY' },
  ];

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden"
      style={{ fontFamily: "'Montserrat', 'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif" }}
    >
      <style>{`
        @keyframes wc16x9CardWipeIn {
          0% { clip-path: inset(100% 0% 0% 0% round 22px); opacity: 0.2; transform: scale(0.985); }
          100% { clip-path: inset(0% 0% 0% 0% round 22px); opacity: 1; transform: scale(1); }
        }
        @keyframes wc16x9LaserLineSweep {
          0% { transform: translateY(480px); opacity: 0; }
          20% { opacity: 1; }
          80% { opacity: 0.95; }
          100% { transform: translateY(-490px); opacity: 0; }
        }
        @keyframes wc16x9RowCascade {
          0% { opacity: 0; transform: translateX(-22px); }
          100% { opacity: 1; transform: translateX(0px); }
        }
      `}</style>
      <div
        style={{
          width: STAGE_W,
          height: STAGE_H,
          flexShrink: 0,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 40,
          position: 'relative',
        }}
      >
        {/* Glowing Cyan -> Magenta -> Violet Laser Sweep Line */}
        <svg
          width="1920"
          height="140"
          viewBox="0 0 1920 140"
          style={{
            position: 'absolute',
            left: 0,
            top: '50%',
            marginTop: -70,
            zIndex: 30,
            pointerEvents: 'none',
            filter: 'drop-shadow(0 0 16px rgba(232, 121, 249, 0.95)) drop-shadow(0 0 28px rgba(56, 189, 248, 0.85))',
            animation: 'wc16x9LaserLineSweep 680ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="wcBatLaserGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(56,189,248,0)" />
              <stop offset="22%" stopColor="#38BDF8" />
              <stop offset="52%" stopColor="#FFFFFF" />
              <stop offset="76%" stopColor="#E879F9" />
              <stop offset="100%" stopColor="rgba(232,121,249,0)" />
            </linearGradient>
          </defs>
          <path
            d="M 0 118 Q 920 12 1920 82"
            fill="none"
            stroke="url(#wcBatLaserGrad)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M 0 124 Q 960 22 1920 90"
            fill="none"
            stroke="#E879F9"
            strokeWidth="2.5"
            opacity="0.7"
          />
        </svg>

        <div
          style={{
            width: 1796,
            height: 896,
            borderRadius: 22,
            overflow: 'hidden',
            display: 'flex',
            boxShadow: '0 28px 80px rgba(3, 5, 28, 0.72)',
            background: '#0F1038',
            animation: 'wc16x9CardWipeIn 620ms cubic-bezier(0.22, 1, 0.36, 1) both',
            willChange: 'clip-path, transform, opacity',
          }}
        >
          {/* Left Dark Carbon Sidebar */}
          <div
            style={{
              width: 162,
              flexShrink: 0,
              background:
                'repeating-linear-gradient(135deg, #17191E 0px, #17191E 3px, #1F2229 3px, #1F2229 6px)',
              borderRight: '2px solid rgba(255,255,255,0.16)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingBottom: 24,
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Top Colorful Sunburst Fan */}
            <SunburstFanSvg />

            {/* Vertical Rotated TEAM1 v TEAM2 */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
              }}
            >
              <div
                style={{
                  transform: 'rotate(-90deg)',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 22,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                }}
              >
                <span style={{ fontSize: 64, fontWeight: 900 }}>{t1Code}</span>
                <span style={{ fontSize: 38, fontWeight: 400, opacity: 0.9, textTransform: 'lowercase' }}>
                  v
                </span>
                <span style={{ fontSize: 64, fontWeight: 900 }}>{t2Code}</span>
              </div>
            </div>

            {/* Bottom Compact Brand Mark */}
            <div
              style={{
                width: 118,
                height: 62,
                borderRadius: 10,
                background: 'rgba(6, 7, 14, 0.88)',
                border: '1px solid rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 8,
                overflow: 'hidden',
              }}
            >
              <img
                src={STAR_EVENT_LIVE_LOGO}
                alt={channelTitle}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>
          </div>

          {/* Right Main Content Panel */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              background: 'linear-gradient(125deg, #27136C 0%, #170F6E 46%, #022C7D 100%)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Subtle Sweeping Broadcast Wave Curves Behind Table */}
            <svg
              width="1634"
              height="740"
              viewBox="0 0 1634 740"
              style={{ position: 'absolute', left: 0, top: 76, pointerEvents: 'none', opacity: 0.24 }}
              aria-hidden="true"
            >
              <path d="M-40 460 Q480 280 1660 660" fill="none" stroke="#E879F9" strokeWidth="3.5" />
              <path d="M120 620 Q720 350 1660 540" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
              <path d="M980 20 Q1320 260 1660 140" fill="none" stroke="#A855F7" strokeWidth="28" opacity="0.22" />
            </svg>

            {/* Top Tab Bar + Tournament Title + Batting Team Logo */}
            <div
              style={{
                height: 76,
                flexShrink: 0,
                background: 'linear-gradient(90deg, #5B1075 0%, #240B6B 34%, #061466 72%, #002F7D 100%)',
                borderBottom: '2px solid rgba(255,255,255,0.22)',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                padding: '0 24px 0 32px',
                gap: 20,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 18 }}>
                {tabs.map((tab) => (
                  <div
                    key={tab.label}
                    style={{
                      width: 170,
                      height: 46,
                      borderTopLeftRadius: 8,
                      borderTopRightRadius: 8,
                      background: tab.active
                        ? 'linear-gradient(180deg, #0080FF 0%, #0058CC 100%)'
                        : 'linear-gradient(180deg, #43454C 0%, #26282E 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: tab.active ? '#FFFFFF' : 'rgba(255,255,255,0.78)',
                      fontSize: 21,
                      fontWeight: tab.active ? 800 : 600,
                      letterSpacing: '0.04em',
                      boxShadow: tab.active ? '0 -2px 14px rgba(0,128,255,0.35)' : 'none',
                    }}
                  >
                    {tab.label}
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 24,
                  paddingBottom: 10,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontSize: headerTitle.length > 42 ? 22 : 26,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    letterSpacing: '0.025em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: 660,
                  }}
                >
                  {headerTitle}
                </span>
                <div
                  style={{
                    width: 108,
                    height: 64,
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={logoSrc}
                    alt={batCode}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      filter: 'drop-shadow(0 3px 10px rgba(0, 0, 0, 0.42))',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* 11-Row Batting Table */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                zIndex: 1,
              }}
            >
              {displayRows.map((row, idx) => {
                const isAtCrease =
                  !row.isOut &&
                  (row.playerId === innings.strikerId ||
                    row.playerId === innings.nonStrikerId ||
                    row.isStriker ||
                    row.isNonStriker);
                const hasBatted =
                  row.isOut || row.balls > 0 || row.runs > 0 || isAtCrease;
                const isHighlightedNotOut = !row.isOut && (isAtCrease || (hasBatted && !innings.completed));

                const { first, last } = splitNameParts(row.playerName);
                const wBall = wicketBallByPlayer.get(row.playerId);
                const dismissal = hasBatted
                  ? parseDismissalParts(
                      wBall,
                      row.dismissalText || (isAtCrease ? 'NOT OUT' : ''),
                      bowlTeam,
                      row.isOut
                    )
                  : { methodPart: 'YET TO BAT', bowlerPart: '', singleLine: 'YET TO BAT' };

                const rowBg = isHighlightedNotOut
                  ? 'linear-gradient(90deg, #00B442 0%, #00A23A 56%, #008E32 100%)'
                  : idx % 2 === 0
                    ? 'rgba(54, 46, 128, 0.42)'
                    : 'rgba(18, 22, 92, 0.42)';

                return (
                  <div
                    key={row.playerId || idx}
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      padding: '0 40px 0 30px',
                      background: rowBg,
                      borderBottom: '1px solid rgba(255,255,255,0.14)',
                      color: '#FFFFFF',
                      minHeight: 0,
                      animation: `wc16x9RowCascade 360ms cubic-bezier(0.22, 1, 0.36, 1) ${180 + idx * 35}ms both`,
                    }}
                  >
                    {/* Batter Name (First regular, LAST bold) */}
                    <div
                      style={{
                        width: 560,
                        flexShrink: 0,
                        fontSize: 31,
                        letterSpacing: '0.02em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        paddingRight: 20,
                      }}
                    >
                      {first && (
                        <span style={{ fontWeight: 400, marginRight: 10 }}>{first}</span>
                      )}
                      <span style={{ fontWeight: 900 }}>{last}</span>
                    </div>

                    {/* Dismissal Method / Fielder Column */}
                    <div
                      style={{
                        width: 460,
                        flexShrink: 0,
                        fontSize: 27,
                        fontWeight: isHighlightedNotOut ? 600 : 500,
                        letterSpacing: '0.02em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        opacity: hasBatted ? 0.96 : 0.48,
                        paddingRight: 16,
                      }}
                    >
                      {dismissal.methodPart}
                    </div>

                    {/* Bowler Column (`b HARDIK`) */}
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 27,
                        fontWeight: 500,
                        letterSpacing: '0.02em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        opacity: 0.96,
                      }}
                    >
                      {dismissal.bowlerPart}
                    </div>

                    {/* Runs & Balls */}
                    <div
                      style={{
                        width: 146,
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'flex-end',
                        gap: 20,
                        fontVariantNumeric: 'tabular-nums',
                        opacity: hasBatted ? 1 : 0.35,
                      }}
                    >
                      <span style={{ fontSize: 35, fontWeight: 900, minWidth: 52, textAlign: 'right' }}>
                        {hasBatted ? row.runs : ''}
                      </span>
                      <span style={{ fontSize: 24, fontWeight: 500, opacity: 0.94, minWidth: 42, textAlign: 'right' }}>
                        {hasBatted ? row.balls : ''}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Footer: Fall of Wickets Grid + Neon-Green Team Total */}
            <div
              style={{
                height: 148,
                flexShrink: 0,
                background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
                borderTop: '2px solid rgba(255,255,255,0.22)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 44px 0 36px',
                position: 'relative',
                zIndex: 2,
              }}
            >
              {/* Left: Stumps + FALL OF WICKETS Pill + 1..10 Grid */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
                <MiniStumpsSvg />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '4px 16px',
                        borderRadius: 6,
                        background: 'linear-gradient(90deg, #22E3FF 0%, #00B8E6 100%)',
                        color: '#061B44',
                        fontSize: 20,
                        fontWeight: 900,
                        letterSpacing: '0.04em',
                      }}
                    >
                      FALL OF WICKETS
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(10, 62px)',
                      columnGap: 6,
                      rowGap: 4,
                      fontVariantNumeric: 'tabular-nums',
                      color: '#FFFFFF',
                    }}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <div
                        key={`w-num-${num}`}
                        style={{
                          textAlign: 'center',
                          fontSize: 25,
                          fontWeight: 500,
                          opacity: fowByNum.has(num) ? 0.96 : 0.62,
                        }}
                      >
                        {num}
                      </div>
                    ))}
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                      const f = fowByNum.get(num);
                      return (
                        <div
                          key={`w-score-${num}`}
                          style={{
                            textAlign: 'center',
                            fontSize: 26,
                            fontWeight: 700,
                            minHeight: 30,
                          }}
                        >
                          {f ? f.scoreAtFall : ''}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Vertical Subtle Divider */}
              <div
                style={{
                  width: 1.5,
                  height: 112,
                  background: 'rgba(255,255,255,0.2)',
                  margin: '0 24px',
                }}
              />

              {/* Right: Neon Green Team Score + Overs | Extras */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  gap: 6,
                  minWidth: 420,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 28,
                    color: '#57FF00',
                    lineHeight: 0.95,
                  }}
                >
                  <span style={{ fontSize: 58, fontWeight: 700, letterSpacing: '0.02em' }}>
                    {batCode}
                  </span>
                  <span style={{ fontSize: 64, fontWeight: 800, letterSpacing: '-0.015em' }}>
                    {innings.runs}-{innings.wickets}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 27,
                    fontWeight: 500,
                    color: '#FFFFFF',
                    letterSpacing: '0.04em',
                    opacity: 0.95,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {oversDisplay} OVERS &nbsp;|&nbsp; {extrasTotal} EXTRAS
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export interface Wc16x9TossStripProps {
  tossWinnerTeam?: Team;
  opponentTeam?: Team;
  decision?: string;
  showTeamLogo?: boolean;
}

/**
 * Exact `World Asia Cup 2025` (`wc-16x9-pro`) full-width TOSS bar.
 * Lavender end caps with transparent enlarged logos + slanted white TOSS box + winner text + neon slash + yellow ELECTED TO BAT/BOWL.
 */
export const Wc16x9TossStrip = memo(function Wc16x9TossStrip({
  tossWinnerTeam,
  opponentTeam,
  decision = 'BAT',
  showTeamLogo = true,
}: Wc16x9TossStripProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      setScale(Math.max(0.15, w / STAGE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const winnerName = (
    tossWinnerTeam?.name ||
    tossWinnerTeam?.shortName ||
    'TEAM'
  )
    .trim()
    .toUpperCase();
  const cleanDecision = (decision || 'BAT').trim().toUpperCase();
  const leftLogoSrc =
    showTeamLogo && tossWinnerTeam?.logoUrl ? tossWinnerTeam.logoUrl : STAR_EVENT_LIVE_LOGO;
  const rightLogoSrc =
    showTeamLogo && opponentTeam?.logoUrl ? opponentTeam.logoUrl : STAR_EVENT_LIVE_LOGO;
  const BAR_H = 68;

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden select-none"
      style={{
        height: BAR_H * scale,
        lineHeight: 1.05,
        fontFamily: "'Montserrat', 'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
      }}
    >
      <style>{`
        @keyframes wcTossBarRise {
          0% { opacity: 0; transform: translateY(20px); }
          100% { opacity: 1; transform: translateY(0px); }
        }
        @keyframes wcTossSlashGlow {
          0% { opacity: 0; transform: translateX(-18px); }
          100% { opacity: 1; transform: translateX(0px); }
        }
      `}</style>
      <div
        style={{
          width: STAGE_W,
          height: BAR_H,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          padding: '0 36px',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            width: '100%',
            height: BAR_H,
            borderRadius: 12,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'stretch',
            boxShadow: '0 10px 28px rgba(4, 6, 36, 0.58)',
            background: '#08084A',
            animation: 'wcTossBarRise 420ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
        >
          {/* Far Left Lavender End Cap (transparent enlarged logo) */}
          <div
            style={{
              width: 78,
              flexShrink: 0,
              background: 'linear-gradient(135deg, #CFC9E3 0%, #ABA3C8 55%, #8D84AF 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRight: '1px solid rgba(255,255,255,0.28)',
              padding: '0 6px',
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
                alt={winnerName}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 2px 5px rgba(10, 12, 36, 0.35))',
                }}
              />
            </div>
          </div>

          {/* Slanted White TOSS Panel + Deep Royal-Blue/Violet Winner & Decision Bar */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              position: 'relative',
              background:
                'linear-gradient(90deg, #0D066E 0%, #260094 34%, #3D009E 54%, #1A0076 76%, #070644 100%)',
              display: 'flex',
              alignItems: 'stretch',
              overflow: 'hidden',
            }}
          >
            {/* Slanted White TOSS Label */}
            <div
              style={{
                width: 224,
                flexShrink: 0,
                background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 68%, #DCE2EC 100%)',
                clipPath: 'polygon(0% 0%, 100% 0%, 86% 100%, 0% 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingRight: 18,
                position: 'relative',
                zIndex: 3,
              }}
            >
              <span
                style={{
                  fontSize: 31,
                  fontWeight: 900,
                  color: '#0A1038',
                  letterSpacing: '0.04em',
                }}
              >
                TOSS
              </span>
            </div>

            {/* Left Winner Wing */}
            <div
              style={{
                flex: 1.05,
                minWidth: 0,
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 28px 0 38px',
                overflow: 'hidden',
                animation: 'wcTossSlashGlow 480ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both',
              }}
            >
              {/* Soft Violet Fan Accent */}
              <svg
                width="130"
                height="68"
                viewBox="0 0 130 68"
                style={{ position: 'absolute', left: -24, top: 0, pointerEvents: 'none', opacity: 0.42 }}
                aria-hidden="true"
              >
                <path d="M-10 68 Q34 12 108 68 Z" fill="#C026D3" />
                <path d="M0 52 Q30 16 74 68" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
              </svg>

              <span
                style={{
                  position: 'relative',
                  zIndex: 1,
                  fontSize: winnerName.length > 14 ? 26 : 33,
                  fontWeight: 900,
                  color: '#FFFFFF',
                  letterSpacing: '0.025em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {winnerName} WON THE TOSS
              </span>
            </div>

            {/* Glowing Slanted Center Slash Divider */}
            <svg
              width="66"
              height="68"
              viewBox="0 0 66 68"
              style={{
                flexShrink: 0,
                marginLeft: -16,
                marginRight: -16,
                position: 'relative',
                zIndex: 3,
                pointerEvents: 'none',
              }}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="wcTossSlashGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="48%" stopColor="#FFFFFF" />
                  <stop offset="100%" stopColor="#E879F9" />
                </linearGradient>
              </defs>
              <path
                d="M44 -4 L22 72"
                fill="none"
                stroke="url(#wcTossSlashGrad)"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <path
                d="M52 -4 L30 72"
                fill="none"
                stroke="rgba(232,121,249,0.55)"
                strokeWidth="2.5"
              />
            </svg>

            {/* Right Decision Wing */}
            <div
              style={{
                flex: 1,
                minWidth: 0,
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 44px 0 36px',
                overflow: 'hidden',
                animation: 'wcTossSlashGlow 480ms cubic-bezier(0.22, 1, 0.36, 1) 180ms both',
              }}
            >
              {/* Left Fan Glow */}
              <svg
                width="130"
                height="68"
                viewBox="0 0 130 68"
                style={{ position: 'absolute', left: -8, top: 0, pointerEvents: 'none', opacity: 0.36 }}
                aria-hidden="true"
              >
                <path d="M-6 68 Q36 16 102 68 Z" fill="#A855F7" />
              </svg>
              {/* Right Corner Soft Magenta Glow */}
              <svg
                width="130"
                height="68"
                viewBox="0 0 130 68"
                style={{ position: 'absolute', right: 0, top: 0, pointerEvents: 'none', opacity: 0.35 }}
                aria-hidden="true"
              >
                <path d="M22 0 Q78 24 130 4 L130 68 L62 68 Z" fill="#EC4899" />
              </svg>

              <span
                style={{
                  position: 'relative',
                  zIndex: 1,
                  fontSize: 33,
                  fontWeight: 900,
                  letterSpacing: '0.025em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                <span style={{ color: '#FFE600', marginRight: 10 }}>ELECTED</span>
                <span style={{ color: '#FFFFFF' }}>TO {cleanDecision}</span>
              </span>
            </div>
          </div>

          {/* Far Right Lavender End Cap (transparent enlarged logo) */}
          <div
            style={{
              width: 78,
              flexShrink: 0,
              background: 'linear-gradient(225deg, #CFC9E3 0%, #ABA3C8 55%, #8D84AF 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderLeft: '1px solid rgba(255,255,255,0.28)',
              padding: '0 6px',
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
                alt={teamCode(opponentTeam)}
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
      </div>
    </div>
  );
});
