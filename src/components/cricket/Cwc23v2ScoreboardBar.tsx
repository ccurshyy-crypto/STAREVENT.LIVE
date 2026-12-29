import { memo, useEffect, useMemo, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import type {
  ScoreboardPatiBanner,
  TataIplEventBanner,
} from './TataIplScoreboardBar';

export const CWC23V2_COLORS = {
  indigo: '#26075A',
  indigoDark: '#1A0440',
  pink: '#F20F85',
  white: '#FFFFFF',
  ink: '#120B38',
  mutedInk: '#3B355C',
  defaultLeft: '#1565C0',
  defaultRight: '#E5B53A',
  dotGreen: '#16A34A',
  yellow: '#EAB308',
  yellowBorder: '#854D0E',
  green: '#16A34A',
  greenBorder: '#166534',
  blue: '#2563EB',
  blueBorder: '#1E3A8A',
  red: '#DC2626',
  redBorder: '#991B1B',
} as const;

export const CWC23V2_SERIF =
  "'Georgia', 'Noto Serif Devanagari', 'Times New Roman', serif";
export const CWC23V2_SANS =
  "'Plus Jakarta Sans', 'Noto Sans Devanagari', 'Inter', system-ui, sans-serif";

function isHex(value?: string): value is string {
  return typeof value === 'string' && /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/.test(value.trim());
}

export function getCwcLuminance(hex: string): number {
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

export function resolveCwc23v2Palette(leftTeamColor?: string, rightTeamColor?: string) {
  const leftMain = isHex(leftTeamColor) ? leftTeamColor.trim() : CWC23V2_COLORS.defaultLeft;
  const rightMain = isHex(rightTeamColor) ? rightTeamColor.trim() : CWC23V2_COLORS.defaultRight;
  const isLeftLight = getCwcLuminance(leftMain) > 0.45;
  const isRightLight = getCwcLuminance(rightMain) > 0.45;
  return {
    leftMain,
    rightMain,
    leftText: isLeftLight ? '#0A0A0A' : '#FFFFFF',
    rightText: isRightLight ? '#0A0A0A' : '#FFFFFF',
    isLeftLight,
    isRightLight,
    indigo: CWC23V2_COLORS.indigo,
    pink: CWC23V2_COLORS.pink,
    white: CWC23V2_COLORS.white,
    ink: CWC23V2_COLORS.ink,
  };
}

export function getCwc23v2BallStyle(labelRaw: string, flags?: {
  isWicket?: boolean;
  isBoundary4?: boolean;
  isBoundary6?: boolean;
  isExtra?: boolean;
}) {
  const upper = String(labelRaw || '').trim().toUpperCase();
  if (flags?.isWicket || upper === 'W' || upper === 'OUT') {
    return {
      bg: CWC23V2_COLORS.red,
      border: CWC23V2_COLORS.redBorder,
      color: '#FFFFFF',
      isDot: false,
    };
  }
  if (flags?.isBoundary6 || upper === '6' || flags?.isBoundary4 || upper === '4') {
    return {
      bg: CWC23V2_COLORS.yellow,
      border: CWC23V2_COLORS.yellowBorder,
      color: '#0A0A0A',
      isDot: false,
    };
  }
  if (upper.includes('WD') || upper.includes('NB')) {
    return {
      bg: CWC23V2_COLORS.green,
      border: CWC23V2_COLORS.greenBorder,
      color: '#FFFFFF',
      isDot: false,
    };
  }
  if (upper.includes('LB')) {
    return {
      bg: CWC23V2_COLORS.blue,
      border: CWC23V2_COLORS.blueBorder,
      color: '#FFFFFF',
      isDot: false,
    };
  }
  if (flags?.isExtra) {
    return {
      bg: CWC23V2_COLORS.green,
      border: CWC23V2_COLORS.greenBorder,
      color: '#FFFFFF',
      isDot: false,
    };
  }
  if (upper === '0' || upper === '•' || upper === '.') {
    return {
      bg: '#FFFFFF',
      border: CWC23V2_COLORS.indigo,
      color: CWC23V2_COLORS.dotGreen,
      isDot: true,
    };
  }
  return {
    bg: '#FFFFFF',
    border: CWC23V2_COLORS.indigo,
    color: CWC23V2_COLORS.ink,
    isDot: false,
  };
}

/** 4 sharp inward indigo sawtooth triangles matching the exact CWC 23 2.0 reference image */
export function CwcSawtoothEdge({
  direction,
  height = 96,
  color = CWC23V2_COLORS.indigo,
}: {
  direction: 'right' | 'left';
  height?: number;
  color?: string;
}) {
  const width = 20;
  const pts =
    direction === 'right'
      ? '0,0 18,12 0,24 18,36 0,48 18,60 0,72 18,84 0,96'
      : '20,0 2,12 20,24 2,36 20,48 2,60 20,72 2,84 20,96';
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} 96`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <polygon points={pts} fill={color} />
    </svg>
  );
}

export interface Cwc23v2ScoreboardBarProps {
  batTeamName: string;
  batTeamCode: string;
  bowlTeamName: string;
  bowlTeamCode: string;
  leftTeamColor?: string;
  rightTeamColor?: string;
  runs: number;
  wickets: number;
  oversText: string;
  maxOvers?: number;
  crr?: string;
  rrr?: string;
  target?: number | null;
  needRuns?: number | null;
  needBalls?: number;
  inningsNumber?: 1 | 2;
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
  bowlerOvers?: string;
  balls?: ProScoreboardBallDot[];
  currentOverNumber?: number;
  tickerText?: string;
  tournamentName?: string;
  tossWinnerName?: string;
  tossDecision?: string;
  patiBanner?: ScoreboardPatiBanner | null;
  winnerHeadline?: string;
  activeEvent?: (TataIplEventBanner & { label?: string }) | { id: string | number; type: string; label?: string } | null;
  compact?: boolean;
}

export const Cwc23v2ScoreboardBar = memo(function Cwc23v2ScoreboardBar({
  batTeamCode,
  bowlTeamCode,
  leftTeamColor,
  rightTeamColor,
  runs,
  wickets,
  oversText,
  maxOvers = 20,
  crr = '0.00',
  rrr,
  target,
  needRuns,
  needBalls,
  inningsNumber = 1,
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
  bowlerOvers = '0.0',
  balls = [],
  currentOverNumber,
  tickerText,
  tournamentName,
  tossWinnerName,
  tossDecision,
  patiBanner,
  winnerHeadline,
  activeEvent,
  compact = false,
}: Cwc23v2ScoreboardBarProps) {
  const palette = useMemo(
    () => resolveCwc23v2Palette(leftTeamColor, rightTeamColor),
    [leftTeamColor, rightTeamColor]
  );

  const [tickerIdx, setTickerIdx] = useState(0);

  const tickerSlides = useMemo(() => {
    const out: string[] = [];
    if (winnerHeadline?.trim()) {
      out.push(winnerHeadline.trim().toUpperCase());
    }
    if (patiBanner?.headline?.trim()) {
      out.push(patiBanner.headline.trim().toUpperCase());
    }
    if (tossWinnerName?.trim()) {
      const dec = (tossDecision || 'bat').toUpperCase();
      out.push(`${tossWinnerName.trim().toUpperCase()} WON THE TOSS AND OPTED TO ${dec}`);
    }
    if (inningsNumber === 2 && target && target > 0) {
      if (needRuns !== null && needRuns !== undefined && needBalls !== undefined) {
        out.push(`NEED ${Math.max(0, needRuns)} RUNS IN ${Math.max(0, needBalls)} BALLS · TARGET ${target}`);
      } else {
        out.push(`TARGET ${target}${rrr ? ` · RRR ${rrr}` : ''}`);
      }
    }
    if (crr) {
      out.push(`RUN RATE ${crr}`);
    }
    if (tickerText?.trim()) {
      out.push(tickerText.trim().toUpperCase());
    } else if (tournamentName?.trim()) {
      out.push(tournamentName.trim().toUpperCase());
    }
    return out.length > 0 ? out : ['LIVE MATCH'];
  }, [
    winnerHeadline,
    patiBanner?.headline,
    tossWinnerName,
    tossDecision,
    inningsNumber,
    target,
    needRuns,
    needBalls,
    rrr,
    crr,
    tickerText,
    tournamentName,
  ]);

  useEffect(() => {
    if (tickerSlides.length <= 1 || compact) return;
    const id = window.setInterval(() => {
      setTickerIdx((prev) => (prev + 1) % tickerSlides.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [tickerSlides.length, compact]);

  const activeTicker = winnerHeadline?.trim()
    ? winnerHeadline.trim().toUpperCase()
    : tickerSlides[tickerIdx % tickerSlides.length];

  // Derive 1-based over circle number matching reference ("1" during 0.x overs, "2" during 1.x overs)
  const overCircleNum = useMemo(() => {
    if (typeof currentOverNumber === 'number' && currentOverNumber >= 1) {
      return currentOverNumber;
    }
    const wholeOvers = parseInt(String(oversText || '0').split('.')[0] || '0', 10);
    return Number.isFinite(wholeOvers) ? wholeOvers + 1 : 1;
  }, [currentOverNumber, oversText]);

  // Exactly 6 circular ball slots (last 6 balls of current over padded with null)
  const ballSlots = useMemo(() => {
    const clean = balls.slice(-6);
    const slots: Array<ProScoreboardBallDot | null> = [...clean];
    while (slots.length < 6) slots.push(null);
    return slots;
  }, [balls]);

  const cleanBatCode = (batTeamCode || 'BAT').toUpperCase().slice(0, 6);
  const cleanBowlCode = (bowlTeamCode || 'BWL').toUpperCase().slice(0, 6);
  const displayScore = `${runs}-${wickets}`;
  const displayOvers = `${oversText || '0.0'}(${maxOvers})`;

  // Parse bowler figures into "0 - 0" spaced format matching screenshot
  const formattedFigs = useMemo(() => {
    const raw = String(bowlerFigs || '0-0').trim();
    const parts = raw.split(/[-/]/).map((s) => s.trim());
    if (parts.length === 2) return `${parts[0]} - ${parts[1]}`;
    return raw;
  }, [bowlerFigs]);

  const eventBanner = useMemo(() => {
    if (!activeEvent) return null;
    const t = String(activeEvent.type || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (t === 'FOUR' || t === '4') return { text: 'FOUR', bg: CWC23V2_COLORS.yellow, color: '#0A0A0A' };
    if (t === 'SIX' || t === '6') return { text: 'SIX', bg: CWC23V2_COLORS.yellow, color: '#0A0A0A' };
    if (t === 'WICKET' || t === 'OUT' || t === 'W') return { text: 'WICKET', bg: CWC23V2_COLORS.red, color: '#FFFFFF' };
    if (t === 'FREEHIT') return { text: 'FREE HIT', bg: CWC23V2_COLORS.pink, color: '#FFFFFF' };
    if (t === 'WIDE' || t === 'WD') return { text: 'WIDE', bg: CWC23V2_COLORS.green, color: '#FFFFFF' };
    if (t === 'NOBALL' || t === 'NB') return { text: 'NO BALL', bg: CWC23V2_COLORS.green, color: '#FFFFFF' };
    if (activeEvent.label) return { text: activeEvent.label.toUpperCase(), bg: CWC23V2_COLORS.pink, color: '#FFFFFF' };
    return null;
  }, [activeEvent]);

  const content = (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: 96,
        display: 'flex',
        alignItems: 'stretch',
        background: '#FFFFFF',
        overflow: 'hidden',
        fontFamily: CWC23V2_SANS,
        fontSynthesis: 'none',
        WebkitFontSmoothing: 'antialiased',
        borderTop: '2px solid #26075A',
        borderBottom: '2px solid #26075A',
      }}
    >
      {/* ===== 1. FAR LEFT TEAM BLOCK (Batting Team Color, flat matte) ===== */}
      <div
        style={{
          width: 214,
          background: palette.leftMain,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          padding: '0 14px',
        }}
      >
        <span
          style={{
            fontFamily: CWC23V2_SERIF,
            fontWeight: 900,
            fontSize: cleanBatCode.length > 4 ? 32 : 40,
            lineHeight: 1,
            color: palette.leftText,
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
          }}
        >
          {cleanBatCode}
        </span>
      </div>

      {/* Sawtooth seam #1 */}
      <CwcSawtoothEdge direction="right" height={96} color={palette.indigo} />

      {/* ===== 2. LEFT WHITE BATTERS PANEL ===== */}
      <div
        style={{
          width: 444,
          background: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 10,
          padding: '0 30px 0 18px',
          flexShrink: 0,
          marginRight: -34,
          zIndex: 1,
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
              opacity: bat.dimmed ? 0.42 : 1,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 18,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {bat.active && !bat.dimmed ? (
                  <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
                    <polygon points="1,1 15,9 1,17" fill={palette.pink} />
                  </svg>
                ) : null}
              </span>
              <span
                style={{
                  fontFamily: CWC23V2_SANS,
                  fontWeight: 800,
                  fontSize: 30,
                  lineHeight: 1,
                  color: palette.ink,
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  letterSpacing: '0.01em',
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
                gap: 10,
                flexShrink: 0,
                paddingRight: 16,
              }}
            >
              <span
                style={{
                  fontWeight: 800,
                  fontSize: 32,
                  lineHeight: 1,
                  color: palette.ink,
                }}
              >
                {bat.r}
              </span>
              <span
                style={{
                  fontWeight: 600,
                  fontSize: 23,
                  lineHeight: 1,
                  color: CWC23V2_COLORS.mutedInk,
                  minWidth: 16,
                  textAlign: 'right',
                }}
              >
                {bat.b}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* ===== 3. CENTER SHARP CHEVRON BLOCK (Deep Indigo #26075A) ===== */}
      <div
        style={{
          position: 'relative',
          flex: 1,
          minWidth: 590,
          background: palette.indigo,
          clipPath: 'polygon(36px 0%, calc(100% - 36px) 0%, 100% 50%, calc(100% - 36px) 100%, 36px 100%, 0% 50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '6px 46px',
          gap: 7,
          zIndex: 3,
        }}
      >
        {eventBanner ? (
          <div
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                background: eventBanner.bg,
                color: eventBanner.color,
                padding: '10px 56px',
                borderRadius: 999,
                fontFamily: CWC23V2_SERIF,
                fontWeight: 900,
                fontSize: 44,
                letterSpacing: '0.1em',
                lineHeight: 1,
              }}
            >
              {eventBanner.text}
            </div>
          </div>
        ) : (
          <>
            {/* Top row: AUS v IND  [0-0]  0.0(20) */}
            <div
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 22,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 6,
                  color: '#FFFFFF',
                  fontFamily: CWC23V2_SERIF,
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{ fontSize: 28, fontWeight: 700, opacity: 0.94 }}>
                  {cleanBowlCode}
                </span>
                <span style={{ fontSize: 22, fontWeight: 600, opacity: 0.85 }}>v</span>
                <span style={{ fontSize: 38, fontWeight: 900, lineHeight: 0.95 }}>
                  {cleanBatCode}
                </span>
              </div>

              {/* Bright Flat Magenta-Pink Score Pill */}
              <div
                className="tabular-nums"
                style={{
                  background: palette.pink,
                  color: '#FFFFFF',
                  minWidth: 158,
                  padding: '5px 28px',
                  clipPath:
                    'polygon(16px 0%, calc(100% - 16px) 0%, 100% 50%, calc(100% - 16px) 100%, 16px 100%, 0% 50%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: CWC23V2_SANS,
                  fontWeight: 900,
                  fontSize: 38,
                  lineHeight: 1,
                  letterSpacing: '-0.01em',
                }}
              >
                {displayScore}
              </div>

              <span
                className="tabular-nums"
                style={{
                  color: '#FFFFFF',
                  fontFamily: CWC23V2_SANS,
                  fontWeight: 800,
                  fontSize: 30,
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {displayOvers}
              </span>
            </div>

            {/* Bottom row: Bold uppercase white serif ticker */}
            <div
              style={{
                width: '100%',
                textAlign: 'center',
                fontFamily: CWC23V2_SERIF,
                fontWeight: 700,
                fontSize: 18,
                lineHeight: 1.05,
                letterSpacing: '0.03em',
                color: '#FFFFFF',
                textTransform: 'uppercase',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {activeTicker}
            </div>
          </>
        )}
      </div>

      {/* ===== 4. RIGHT WHITE BOWLER PANEL ===== */}
      <div
        style={{
          width: 458,
          background: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 8,
          padding: '0 18px 0 42px',
          flexShrink: 0,
          marginLeft: -34,
          zIndex: 1,
        }}
      >
        {/* Bowler Name + Figures */}
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span
            style={{
              fontFamily: CWC23V2_SANS,
              fontWeight: 800,
              fontSize: 28,
              lineHeight: 1,
              color: palette.ink,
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
              gap: 8,
              flexShrink: 0,
              whiteSpace: 'nowrap',
            }}
          >
            <span
              style={{
                fontWeight: 800,
                fontSize: 29,
                lineHeight: 1,
                color: palette.ink,
              }}
            >
              {formattedFigs}
            </span>
            <span
              style={{
                fontWeight: 600,
                fontSize: 22,
                lineHeight: 1,
                color: CWC23V2_COLORS.mutedInk,
              }}
            >
              {bowlerOvers === '0.0' ? '0' : bowlerOvers}
            </span>
          </div>
        </div>

        {/* Over Number Circle + 6 Crisp Circular Ball Slots */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Solid Deep Indigo Over Circle */}
          <div
            className="tabular-nums"
            style={{
              width: 34,
              height: 34,
              borderRadius: '9999px',
              background: palette.indigo,
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: CWC23V2_SERIF,
              fontWeight: 900,
              fontSize: 21,
              lineHeight: 1,
              flexShrink: 0,
            }}
          >
            {overCircleNum}
          </div>

          {ballSlots.map((slot, idx) => {
            if (!slot) {
              return (
                <div
                  key={`empty-${idx}`}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '9999px',
                    background: '#FFFFFF',
                    border: `2px solid ${palette.indigo}`,
                    flexShrink: 0,
                  }}
                />
              );
            }
            const style = getCwc23v2BallStyle(slot.label, slot);
            return (
              <div
                key={slot.id || `b-${idx}`}
                className="tabular-nums"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '9999px',
                  background: style.bg,
                  border: `2px solid ${style.border}`,
                  color: style.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: CWC23V2_SANS,
                  fontWeight: 800,
                  fontSize: String(slot.label || '').length > 2 ? 10 : 16,
                  lineHeight: 1,
                  flexShrink: 0,
                }}
              >
                {style.isDot ? (
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '9999px',
                      background: CWC23V2_COLORS.dotGreen,
                      display: 'block',
                    }}
                  />
                ) : (
                  slot.label
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Sawtooth seam #2 */}
      <CwcSawtoothEdge direction="left" height={96} color={palette.indigo} />

      {/* ===== 5. FAR RIGHT TEAM BLOCK (Bowling Team Color, flat matte) ===== */}
      <div
        style={{
          width: 214,
          background: palette.rightMain,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          padding: '0 14px',
        }}
      >
        <span
          style={{
            fontFamily: CWC23V2_SERIF,
            fontWeight: 900,
            fontSize: cleanBowlCode.length > 4 ? 32 : 40,
            lineHeight: 1,
            color: palette.rightText,
            letterSpacing: '0.02em',
            whiteSpace: 'nowrap',
          }}
        >
          {cleanBowlCode}
        </span>
      </div>
    </div>
  );

  if (compact) {
    return (
      <div className="w-full overflow-hidden rounded-sm">
        <div
          style={{
            width: '100%',
            aspectRatio: '1920 / 96',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: 1920,
              height: 96,
              transform: 'scale(var(--cwc-scale, 0.35))',
              transformOrigin: 'top left',
              position: 'absolute',
              top: 0,
              left: 0,
            }}
            ref={(el) => {
              if (!el || !el.parentElement) return;
              const parentW = el.parentElement.clientWidth || 680;
              el.style.transform = `scale(${parentW / 1920})`;
            }}
          >
            {content}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full relative overflow-hidden">
      <div
        style={{
          width: '100%',
          height: 96,
          display: 'flex',
          alignItems: 'stretch',
        }}
      >
        {content}
      </div>
    </div>
  );
});
