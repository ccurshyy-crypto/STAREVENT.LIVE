import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';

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
  compact?: boolean;
}

const BASE_WIDTH = 1920;
const BAR_HEIGHT = 112;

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

function shadeColor(hex: string, percent: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 255) * (1 + percent))));
  const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 255) * (1 + percent))));
  const b = Math.min(255, Math.max(0, Math.round((num & 255) * (1 + percent))));
  return `rgb(${r}, ${g}, ${b})`;
}

function formatTeamCode(code: string, name: string): string {
  const clean = (code || name || '').trim().toUpperCase();
  return clean.slice(0, 5) || 'TEAM';
}

function formatFigures(figs: string): string {
  const cleaned = (figs || '0-0').trim().replace(/\s*-\s*/g, ' - ');
  return cleaned || '0 - 0';
}

function formatBowlerOvers(ov: string): string {
  const raw = String(ov ?? '0').trim();
  if (!raw) return '(0)';
  const stripped = raw.endsWith('.0') ? raw.slice(0, -2) : raw;
  return `(${stripped})`;
}

function renderBallCircle(ball: ProScoreboardBallDot | null, key: string) {
  if (!ball) {
    return (
      <span
        key={key}
        style={{
          width: 38,
          height: 38,
          borderRadius: '50%',
          border: '2px solid #26006B',
          background: 'rgba(255,255,255,0.45)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      />
    );
  }

  const rawLabel = String(ball.label ?? '').trim().toUpperCase();
  const isDot =
    !ball.isWicket &&
    !ball.isBoundary4 &&
    !ball.isBoundary6 &&
    !ball.isExtra &&
    (rawLabel === '0' || rawLabel === '•' || rawLabel === '.');

  if (isDot) {
    return (
      <span
        key={key}
        style={{
          width: 38,
          height: 38,
          borderRadius: '50%',
          border: '2px solid #26006B',
          background: '#FFFFFF',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: '#26006B',
            display: 'block',
          }}
        />
      </span>
    );
  }

  let bg = '#26006B';
  let color = '#FFFFFF';
  let border = 'none';
  if (ball.isWicket || rawLabel === 'W') {
    bg = '#DC2626';
  } else if (ball.isBoundary4 || rawLabel === '4') {
    bg = '#FF008E';
  } else if (ball.isBoundary6 || rawLabel === '6') {
    bg = '#0099EE';
  } else if (ball.isExtra) {
    bg = '#3F0E87';
    border = '1.5px solid #FF008E';
  }

  const fontSize = rawLabel.length >= 3 ? 12 : rawLabel.length === 2 ? 15 : 21;

  return (
    <span
      key={key}
      style={{
        width: 38,
        height: 38,
        borderRadius: '50%',
        background: bg,
        color,
        border,
        fontSize,
        fontWeight: 800,
        lineHeight: 1,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontVariantNumeric: 'tabular-nums',
        flexShrink: 0,
      }}
    >
      {rawLabel || '0'}
    </span>
  );
}

/**
 * World Cup 16:9 (`wc-16x9-pro`) Broadcast Scoreboard Bar.
 * Matches the flat, crisp royal-navy / icy-white / magenta-purple / golden-yellow 16:9 bar.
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
  maxOvers,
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

  const hasLeftCustom = isValidHex(leftTeamColor);
  const hasRightCustom = isValidHex(rightTeamColor);
  const leftBg = hasLeftCustom
    ? `linear-gradient(135deg, ${shadeColor(leftTeamColor, 0.08)} 0%, ${shadeColor(leftTeamColor, -0.22)} 100%)`
    : 'linear-gradient(135deg, #00287D 0%, #00144F 100%)';
  const leftTextColor = hasLeftCustom
    ? getHexLuminance(leftTeamColor) > 0.55
      ? '#0A0A0A'
      : '#FFFFFF'
    : '#FFFFFF';

  const rightBg = hasRightCustom
    ? `linear-gradient(135deg, ${shadeColor(rightTeamColor, 0.06)} 0%, ${shadeColor(rightTeamColor, -0.18)} 100%)`
    : 'linear-gradient(135deg, #F6D03B 0%, #E7AD1E 100%)';
  const rightTextColor = hasRightCustom
    ? getHexLuminance(rightTeamColor) > 0.45
      ? '#0A0A0A'
      : '#FFFFFF'
    : '#0A0A0A';

  const leftCode = formatTeamCode(batTeamCode, batTeamName);
  const rightCode = formatTeamCode(bowlTeamCode, bowlTeamName);
  const isDefaultTricolor = !hasLeftCustom || leftCode === 'IND';
  const leftTriTop = isDefaultTricolor ? '#F97316' : shadeColor(leftTeamColor, 0.35);
  const leftTriMid = '#FFFFFF';
  const leftTriBot = isDefaultTricolor ? '#16A34A' : shadeColor(leftTeamColor, -0.25);

  const displayBalls: Array<ProScoreboardBallDot | null> = balls.slice(-10);
  while (displayBalls.length < 6) {
    displayBalls.push(null);
  }

  const oversDisplay =
    typeof maxOvers === 'number' && maxOvers > 0
      ? `${oversText} (${maxOvers})`
      : oversText;

  const stripText = (bottomText || `${leftCode} TO BAT`).trim().toUpperCase();

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden select-none"
      style={{
        height: BAR_HEIGHT * scale,
        lineHeight: 1.05,
        fontFamily: "'Montserrat', 'Inter', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          width: BASE_WIDTH,
          height: BAR_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          display: 'flex',
          alignItems: 'stretch',
          background: 'linear-gradient(90deg, #FFFFFF 0%, #EEF1FA 50%, #FFFFFF 100%)',
          overflow: 'hidden',
        }}
      >
        {/* 1. Left Team Block */}
        <div
          style={{
            width: 198,
            flexShrink: 0,
            background: leftBg,
            color: leftTextColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: '0 12px',
          }}
        >
          {showTeamLogo && batTeamLogo && (
            <img
              src={batTeamLogo}
              alt={leftCode}
              style={{
                width: 48,
                height: 48,
                objectFit: 'contain',
                flexShrink: 0,
              }}
            />
          )}
          <span
            style={{
              fontSize: leftCode.length >= 4 ? 34 : 40,
              fontWeight: 800,
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
            }}
          >
            {leftCode}
          </span>
        </div>

        {/* 2. Left 3-Triangle Accent (pointing right) */}
        <div
          style={{
            width: 22,
            height: BAR_HEIGHT,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            background: '#FFFFFF',
          }}
        >
          <span
            style={{
              flex: 1,
              background: leftTriTop,
              clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
              display: 'block',
            }}
          />
          <span
            style={{
              flex: 1,
              background: leftTriMid,
              clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
              display: 'block',
            }}
          />
          <span
            style={{
              flex: 1,
              background: leftTriBot,
              clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
              display: 'block',
            }}
          />
        </div>

        {/* 3. Batter Panel (2 stacked rows on crisp icy-white) */}
        <div
          style={{
            width: 392,
            flexShrink: 0,
            background: 'linear-gradient(90deg, #FFFFFF 0%, #EEF1FA 62%, #DCE1F2 100%)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            padding: '0 20px 0 16px',
          }}
        >
          {/* Batter 1 */}
          <div
            style={{
              height: 55,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              opacity: batter1Dimmed ? 0.52 : 1,
              paddingRight: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  flexShrink: 0,
                  display: 'inline-block',
                  background: strikerIndex === 1 ? '#0038C8' : 'transparent',
                  clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
                }}
              />
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: '#1A086E',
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
                gap: 10,
                flexShrink: 0,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ fontSize: 30, fontWeight: 800, color: '#1A086E' }}>
                {batter1Runs}
              </span>
              <span style={{ fontSize: 23, fontWeight: 500, color: '#2D1F7A', minWidth: 28, textAlign: 'right' }}>
                {batter1Balls}
              </span>
            </div>
          </div>

          {/* Crisp Hairline Divider */}
          <div
            style={{
              height: 1.5,
              background: '#C4CBE4',
              marginLeft: 24,
              marginRight: 8,
            }}
          />

          {/* Batter 2 */}
          <div
            style={{
              height: 55,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              opacity: batter2Dimmed ? 0.52 : 1,
              paddingRight: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
              <span
                style={{
                  width: 14,
                  height: 14,
                  flexShrink: 0,
                  display: 'inline-block',
                  background: strikerIndex === 2 ? '#0038C8' : 'transparent',
                  clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
                }}
              />
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: '#1A086E',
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
                gap: 10,
                flexShrink: 0,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ fontSize: 30, fontWeight: 800, color: '#1A086E' }}>
                {batter2Runs}
              </span>
              <span style={{ fontSize: 23, fontWeight: 500, color: '#2D1F7A', minWidth: 28, textAlign: 'right' }}>
                {batter2Balls}
              </span>
            </div>
          </div>
        </div>

        {/* 4. Center Hexagonal Score & Status Banner */}
        <div
          style={{
            width: 606,
            flexShrink: 0,
            position: 'relative',
            clipPath:
              'polygon(28px 0%, calc(100% - 28px) 0%, 100% 50%, calc(100% - 28px) 100%, 28px 100%, 0% 50%)',
            display: 'flex',
            flexDirection: 'column',
            zIndex: 5,
          }}
        >
          {/* Top Gradient Row: AUS v IND [156 - 2] 15.2 (20) */}
          <div
            style={{
              height: 70,
              background:
                'linear-gradient(90deg, #B5006E 0%, #6A0473 36%, #2F0773 56%, #002F96 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
              padding: '0 34px',
              color: '#FFFFFF',
            }}
          >
            {/* Matchup Label */}
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 8,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              <span style={{ fontSize: 28, fontWeight: 500, letterSpacing: '0.02em' }}>
                {rightCode}
              </span>
              <span style={{ fontSize: 22, fontWeight: 400, opacity: 0.9 }}>v</span>
              <span style={{ fontSize: 33, fontWeight: 800, letterSpacing: '0.02em' }}>
                {leftCode}
              </span>
            </div>

            {/* Vibrant Magenta Score Pill (hexagonal ends) */}
            <div
              style={{
                minWidth: 196,
                height: 52,
                padding: '0 24px',
                background: 'linear-gradient(90deg, #FF008E 0%, #EC0080 100%)',
                clipPath:
                  'polygon(15px 0%, calc(100% - 15px) 0%, 100% 50%, calc(100% - 15px) 100%, 15px 100%, 0% 50%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                fontSize: 42,
                fontWeight: 900,
                letterSpacing: '0.01em',
                fontVariantNumeric: 'tabular-nums',
                flexShrink: 0,
              }}
            >
              {compact ? (
                <span>
                  {runs} - {wickets}
                </span>
              ) : (
                <RollingScoreText value={`${runs} - ${wickets}`} />
              )}
            </div>

            {/* Overs Readout */}
            <span
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: '#FFFFFF',
                whiteSpace: 'nowrap',
                fontVariantNumeric: 'tabular-nums',
                flexShrink: 0,
              }}
            >
              {oversDisplay}
            </span>
          </div>

          {/* Bottom Indigo Ticker Strip */}
          <div
            style={{
              flex: 1,
              background: 'linear-gradient(90deg, #240066 0%, #310078 50%, #240066 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 40px',
              color: '#FFFFFF',
            }}
          >
            <span
              style={{
                fontSize: stripText.length > 40 ? 17 : 20,
                fontWeight: 700,
                letterSpacing: '0.03em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {stripText}
            </span>
          </div>
        </div>

        {/* 5. Bowler & Ball-by-Ball Panel */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            background: 'linear-gradient(90deg, #DCE1F2 0%, #EEF1FA 32%, #FFFFFF 100%)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            padding: '0 24px 0 22px',
            opacity: overCompletedDimmed ? 0.62 : 1,
          }}
        >
          {/* Top Row: Bowler Name + Figures (Overs) */}
          <div
            style={{
              height: 48,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <span
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: '#1A086E',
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
                gap: 8,
                flexShrink: 0,
                fontVariantNumeric: 'tabular-nums',
                color: '#1A086E',
              }}
            >
              <span style={{ fontSize: 27, fontWeight: 800 }}>
                {formatFigures(bowlerFigs)}
              </span>
              <span style={{ fontSize: 22, fontWeight: 500 }}>
                {formatBowlerOvers(bowlerOvers)}
              </span>
            </div>
          </div>

          {/* Bottom Row: Ball-by-Ball Circles */}
          <div
            style={{
              height: 54,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              overflow: 'hidden',
            }}
          >
            {displayBalls.map((ball, idx) =>
              renderBallCircle(ball, ball?.id || `empty-${idx}`)
            )}
          </div>
        </div>

        {/* 6. Right 3-Triangle Accent (pointing left, deep indigo) */}
        <div
          style={{
            width: 22,
            height: BAR_HEIGHT,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            background: '#FFFFFF',
          }}
        >
          <span
            style={{
              flex: 1,
              background: '#2A006B',
              clipPath: 'polygon(100% 0, 0 50%, 100% 100%)',
              display: 'block',
            }}
          />
          <span
            style={{
              flex: 1,
              background: '#2A006B',
              clipPath: 'polygon(100% 0, 0 50%, 100% 100%)',
              display: 'block',
            }}
          />
          <span
            style={{
              flex: 1,
              background: '#2A006B',
              clipPath: 'polygon(100% 0, 0 50%, 100% 100%)',
              display: 'block',
            }}
          />
        </div>

        {/* 7. Right Team Block */}
        <div
          style={{
            width: 198,
            flexShrink: 0,
            background: rightBg,
            color: rightTextColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: '0 12px',
          }}
        >
          {showTeamLogo && bowlTeamLogo && (
            <img
              src={bowlTeamLogo}
              alt={rightCode}
              style={{
                width: 48,
                height: 48,
                objectFit: 'contain',
                flexShrink: 0,
              }}
            />
          )}
          <span
            style={{
              fontSize: rightCode.length >= 4 ? 34 : 40,
              fontWeight: 800,
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
            }}
          >
            {rightCode}
          </span>
        </div>
      </div>
    </div>
  );
});
