import { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
  getBallPillLabel,
  getCustomTeamColorHex,
} from '../../data/cricketSampleData';
import type { BallEvent, CricketMatch, InningsState, Team } from '../../types/cricketSuite';

export interface Wc16x9MatchSummaryOverlayProps {
  match: CricketMatch;
  teamMap: Map<string, Team>;
  showTeamLogo?: boolean;
}

const BASE_W = 1920;
const BASE_H = 1080;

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

function teamShort(team?: Team, fallback = 'TEAM'): string {
  return (team?.shortName || team?.name || fallback).trim().toUpperCase().slice(0, 6);
}

function formatBowlerOversExact(ov: string): string {
  const raw = String(ov ?? '0.0').trim();
  if (!raw) return '(0.0)';
  return `(${raw.includes('.') ? raw : `${raw}.0`})`;
}

function renderSummaryBallCircle(ball: BallEvent | null, key: string) {
  if (!ball) {
    return (
      <span
        key={key}
        style={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          border: '2.5px solid #001B63',
          background: 'transparent',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      />
    );
  }

  const label = getBallPillLabel(ball).trim().toUpperCase();
  const isDot =
    !ball.isWicket &&
    ball.extraType !== 'WD' &&
    ball.extraType !== 'NB' &&
    ball.extraType !== 'PENALTY' &&
    (label === '0' || label === '•' || label === '.');

  if (isDot) {
    return (
      <span
        key={key}
        style={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          border: '2.5px solid #001B63',
          background: '#FFFFFF',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            width: 12,
            height: 12,
            borderRadius: '50%',
            background: '#001B63',
            display: 'block',
          }}
        />
      </span>
    );
  }

  const bg = ball.isWicket ? '#DC2626' : '#001B63';
  const fontSize = label.length >= 3 ? 13 : label.length === 2 ? 17 : 23;

  return (
    <span
      key={key}
      style={{
        width: 44,
        height: 44,
        borderRadius: '50%',
        background: bg,
        color: '#FFFFFF',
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
      {label || '0'}
    </span>
  );
}

interface InningsSummaryCardProps {
  inn: InningsState;
  team?: Team;
  isRightCard: boolean;
  isLiveInnings: boolean;
  hasStarted: boolean;
  teamMap: Map<string, Team>;
  showTeamLogo?: boolean;
}

function InningsSummaryCard({
  inn,
  team,
  isRightCard,
  isLiveInnings,
  hasStarted,
  teamMap,
  showTeamLogo,
}: InningsSummaryCardProps) {
  const code = teamShort(team, isRightCard ? 'T2' : 'T1');
  const customHex = getCustomTeamColorHex(team);
  const hasCustom = isValidHex(customHex);

  const headerBg = hasCustom
    ? `linear-gradient(135deg, ${shadeColor(customHex, 0.08)} 0%, ${shadeColor(customHex, -0.2)} 100%)`
    : isRightCard
      ? 'linear-gradient(135deg, #F6D03B 0%, #E7AD1E 100%)'
      : 'linear-gradient(135deg, #00287D 0%, #00144F 100%)';

  const headerText = hasCustom
    ? getHexLuminance(customHex) > 0.5
      ? '#0A0A0A'
      : '#FFFFFF'
    : isRightCard
      ? '#0B1E5B'
      : '#FFFFFF';

  const isDefaultTricolor = !isRightCard && (!hasCustom || code === 'IND');
  const tri1 = isRightCard
    ? '#001B63'
    : isDefaultTricolor
      ? '#F97316'
      : hasCustom
        ? shadeColor(customHex, 0.35)
        : '#F97316';
  const tri2 = isRightCard ? '#001B63' : '#FFFFFF';
  const tri3 = isRightCard
    ? '#001B63'
    : isDefaultTricolor
      ? '#16A34A'
      : hasCustom
        ? shadeColor(customHex, -0.25)
        : '#16A34A';

  const batTeamObj = (inn.battingTeamId ? teamMap.get(inn.battingTeamId) : undefined) ?? team;
  const bowlTeamObj = inn.bowlingTeamId ? teamMap.get(inn.bowlingTeamId) : undefined;
  const batRows = hasStarted ? computeBattingCard(inn, batTeamObj) : [];
  const bowlRows = hasStarted ? computeBowlingCard(inn, bowlTeamObj) : [];

  const activeStrikerRow = isLiveInnings
    ? batRows.find((r) => r.playerId === inn.strikerId)
    : undefined;
  const activeNonStrikerRow = isLiveInnings
    ? batRows.find((r) => r.playerId === inn.nonStrikerId && r.playerId !== inn.strikerId)
    : undefined;

  const displayBatters =
    isLiveInnings && (activeStrikerRow || activeNonStrikerRow)
      ? [activeStrikerRow, activeNonStrikerRow].filter((x): x is NonNullable<typeof x> => Boolean(x))
      : [...batRows]
          .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
          .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
          .slice(0, 2);

  const activeBowlerRow = isLiveInnings
    ? bowlRows.find((r) => r.playerId === inn.bowlerId)
    : undefined;
  const displayBowler =
    activeBowlerRow ||
    [...bowlRows]
      .filter((r) => r.legalBalls > 0 || r.runs > 0 || r.wickets > 0)
      .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] ||
    null;

  const currentOverIdx = Math.floor(inn.legalBalls / 6);
  const thisOverBalls = inn.balls.filter((b) => b.over === currentOverIdx);
  const prevOverBalls = currentOverIdx > 0 ? inn.balls.filter((b) => b.over === currentOverIdx - 1) : [];
  const sourceBalls =
    thisOverBalls.length > 0 ? thisOverBalls : prevOverBalls.length > 0 ? prevOverBalls : inn.balls.slice(-6);
  const displayBalls: Array<BallEvent | null> = sourceBalls.slice(-6);
  while (displayBalls.length < 6) displayBalls.push(null);

  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 22px 54px rgba(0, 12, 48, 0.24)',
        overflow: 'hidden',
      }}
    >
      {/* Card Header */}
      <div
        style={{
          height: 112,
          position: 'relative',
          background: headerBg,
          color: headerText,
          display: 'flex',
          alignItems: 'center',
          justifyContent: hasStarted ? 'space-between' : 'center',
          padding: hasStarted ? (isRightCard ? '0 44px 0 40px' : '0 40px 0 64px') : '0 40px',
        }}
      >
        {/* Left or Right 3-Triangle Edge Accent */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            [isRightCard ? 'right' : 'left']: 0,
            width: 24,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {[tri1, tri2, tri3].map((color, i) => (
            <span
              key={i}
              style={{
                flex: 1,
                background: color,
                clipPath: isRightCard
                  ? 'polygon(100% 0, 0 50%, 100% 100%)'
                  : 'polygon(0 0, 100% 50%, 0 100%)',
                display: 'block',
              }}
            />
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
          {showTeamLogo && team?.logoUrl && (
            <img
              src={team.logoUrl}
              alt={code}
              style={{ width: 58, height: 58, objectFit: 'contain', flexShrink: 0 }}
            />
          )}
          <span
            style={{
              fontSize: code.length >= 5 ? 46 : 56,
              fontWeight: 900,
              letterSpacing: '0.025em',
              whiteSpace: 'nowrap',
            }}
          >
            {code}
          </span>
        </div>

        {hasStarted && (
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 18,
              flexShrink: 0,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span style={{ fontSize: 58, fontWeight: 900, letterSpacing: '-0.01em' }}>
              {inn.runs} - {inn.wickets}
            </span>
            <span style={{ fontSize: 29, fontWeight: 500, opacity: 0.94 }}>
              ({formatOvers(inn.legalBalls)} Overs)
            </span>
          </div>
        )}
      </div>

      {/* Card Body */}
      {!hasStarted ? (
        <div
          style={{
            height: 364,
            background: 'linear-gradient(180deg, #FFFFFF 0%, #EEF1F8 58%, #DFE4F2 100%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            color: '#0B1E5B',
            padding: 32,
          }}
        >
          <span
            style={{
              fontSize: 56,
              fontWeight: 900,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
            }}
          >
            YET TO BAT
          </span>
          <span
            style={{
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              opacity: 0.92,
            }}
          >
            {isRightCard ? '2ND INNINGS' : '1ST INNINGS'}
          </span>
        </div>
      ) : (
        <div
          style={{
            height: 364,
            background: 'linear-gradient(180deg, #FFFFFF 0%, #EEF1F8 58%, #DFE4F2 100%)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Batting Rows */}
          <div
            style={{
              padding: '24px 44px 16px 38px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              flex: 1,
            }}
          >
            {displayBatters.length === 0 ? (
              <p
                style={{
                  fontSize: 32,
                  fontWeight: 700,
                  color: '#0B1E5B',
                  opacity: 0.6,
                  textAlign: 'center',
                }}
              >
                NO BATTING DATA
              </p>
            ) : (
              displayBatters.map((b, idx) => {
                const isStrikerRow = isLiveInnings && b.playerId === inn.strikerId;
                return (
                  <div key={b.playerId || idx}>
                    {idx > 0 && (
                      <div
                        style={{
                          height: 1.5,
                          background: '#C8D0E4',
                          margin: '16px 0 16px 32px',
                        }}
                      />
                    )}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 18,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                        <span
                          style={{
                            width: 18,
                            height: 20,
                            flexShrink: 0,
                            display: 'inline-block',
                            background: isStrikerRow ? '#0038C8' : 'transparent',
                            clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
                          }}
                        />
                        <span
                          style={{
                            fontSize: 37,
                            fontWeight: 800,
                            color: '#0B1E5B',
                            letterSpacing: '0.015em',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            textTransform: 'uppercase',
                          }}
                        >
                          {b.playerName || 'BATTER'}
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 12,
                          flexShrink: 0,
                          fontVariantNumeric: 'tabular-nums',
                          color: '#0B1E5B',
                        }}
                      >
                        <span style={{ fontSize: 40, fontWeight: 900 }}>{b.runs}</span>
                        <span style={{ fontSize: 28, fontWeight: 600 }}>({b.balls})</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Crisp Section Separator Band */}
          <div
            style={{
              borderTop: '4px solid #FFFFFF',
              padding: '22px 44px 28px 70px',
              background: 'linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(223,228,242,0.5) 100%)',
              display: 'flex',
              flexDirection: 'column',
              gap: 18,
            }}
          >
            {/* Bowler Row */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <span
                style={{
                  fontSize: 36,
                  fontWeight: 800,
                  color: '#0B1E5B',
                  letterSpacing: '0.015em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  textTransform: 'uppercase',
                }}
              >
                {displayBowler?.playerName || 'BOWLER'}
              </span>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 12,
                  flexShrink: 0,
                  fontVariantNumeric: 'tabular-nums',
                  color: '#0B1E5B',
                }}
              >
                <span style={{ fontSize: 38, fontWeight: 900 }}>
                  {displayBowler ? `${displayBowler.wickets} - ${displayBowler.runs}` : '0 - 0'}
                </span>
                <span style={{ fontSize: 28, fontWeight: 600 }}>
                  {formatBowlerOversExact(displayBowler?.overs || '0.0')}
                </span>
              </div>
            </div>

            {/* Ball-by-Ball Circles */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                overflow: 'hidden',
              }}
            >
              {displayBalls.map((ball, idx) =>
                renderSummaryBallCircle(ball, ball?.id || `sum-ball-${idx}`)
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Exact World Cup 16:9 Match Summary Overlay matching the user's reference graphic.
 * Rendered at 1920x1080 transparent for OBS / vMix broadcast overlays.
 */
export const Wc16x9MatchSummaryOverlay = memo(function Wc16x9MatchSummaryOverlay({
  match,
  teamMap,
  showTeamLogo = false,
}: Wc16x9MatchSummaryOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || BASE_W;
      const h = el.clientHeight || BASE_H;
      setScale(Math.min(w / BASE_W, h / BASE_H));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const team1 = teamMap.get(inn1.battingTeamId) || teamMap.get(match.team1Id);
  const team2 = teamMap.get(inn2?.battingTeamId || match.team2Id) || teamMap.get(match.team2Id);
  const code1 = teamShort(team1, 'T1');
  const code2 = teamShort(team2, 'T2');

  const inn1Started = inn1.legalBalls > 0 || inn1.runs > 0 || inn1.wickets > 0 || inn1.balls.length > 0;
  const inn2Started = Boolean(
    inn2 && (inn2.legalBalls > 0 || inn2.runs > 0 || inn2.wickets > 0 || inn2.balls.length > 0)
  );

  const tossWinner = teamMap.get(match.tossWinnerId) || team1;
  const tossText = tossWinner
    ? `${teamShort(tossWinner, code1)} WON THE TOSS AND OPTED TO ${(match.tossDecision || 'BAT').toUpperCase()}`
    : `${code1} v ${code2}`;

  const isCompleted = match.status === 'completed';
  const target = inn1.runs + 1;
  const needRuns = Math.max(0, target - (inn2?.runs ?? 0));
  const remBalls = Math.max(0, (inn2?.maxOvers ?? inn1.maxOvers) * 6 - (inn2?.legalBalls ?? 0));

  const bottomText = isCompleted && match.resultText?.trim()
    ? match.resultText.trim().toUpperCase()
    : match.currentInningsIndex === 1 && inn2Started && needRuns > 0
      ? `${code2} NEED ${needRuns} RUNS FROM ${remBalls} BALLS TO WIN`
      : tossText;

  return (
    <div
      ref={hostRef}
      className="fixed inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden"
      style={{ fontFamily: "'Montserrat', 'Inter', system-ui, sans-serif" }}
    >
      <div
        style={{
          width: BASE_W,
          height: BASE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '64px 104px',
          gap: 64,
        }}
      >
        {/* 1. Top MATCH SUMMARY Ribbon with Double-Chevron Wings */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: 1120,
          }}
        >
          {/* Left Outer Navy Chevron Wing */}
          <svg
            width="106"
            height="176"
            viewBox="0 0 106 176"
            style={{ position: 'absolute', left: -32, top: 8, pointerEvents: 'none' }}
            aria-hidden="true"
          >
            <polygon points="82,0 102,0 44,88 102,176 82,176 24,88" fill="#001B63" />
          </svg>
          {/* Left Inner Pink Chevron Wing */}
          <svg
            width="130"
            height="176"
            viewBox="0 0 130 176"
            style={{ position: 'absolute', left: 10, top: 8, pointerEvents: 'none' }}
            aria-hidden="true"
          >
            <polygon points="74,0 130,0 72,88 130,176 74,176 16,88" fill="#FF008E" />
          </svg>
          {/* Right Outer Navy Chevron Wing */}
          <svg
            width="106"
            height="176"
            viewBox="0 0 106 176"
            style={{ position: 'absolute', right: -32, top: 8, pointerEvents: 'none' }}
            aria-hidden="true"
          >
            <polygon points="24,0 4,0 62,88 4,176 24,176 82,88" fill="#001B63" />
          </svg>
          {/* Right Inner Pink Chevron Wing */}
          <svg
            width="130"
            height="176"
            viewBox="0 0 130 176"
            style={{ position: 'absolute', right: 10, top: 8, pointerEvents: 'none' }}
            aria-hidden="true"
          >
            <polygon points="56,0 0,0 58,88 0,176 56,176 114,88" fill="#FF008E" />
          </svg>

          {/* Main Navy Header Box */}
          <div
            style={{
              width: 960,
              height: 112,
              background: 'linear-gradient(180deg, #00287D 0%, #001858 100%)',
              clipPath: 'polygon(42px 0%, calc(100% - 42px) 0%, 100% 62%, calc(100% - 26px) 100%, 26px 100%, 0% 62%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              position: 'relative',
              zIndex: 2,
            }}
          >
            <span
              style={{
                fontSize: 66,
                fontWeight: 900,
                letterSpacing: '0.03em',
                textTransform: 'uppercase',
              }}
            >
              MATCH SUMMARY
            </span>
          </div>

          {/* Sub Pink Matchup Ribbon (IND v AUS) */}
          <div
            style={{
              width: 820,
              height: 70,
              marginTop: -6,
              background: '#FF008E',
              clipPath: 'polygon(0% 0%, 100% 0%, calc(100% - 42px) 100%, 42px 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              position: 'relative',
              zIndex: 3,
              overflow: 'hidden',
            }}
          >
            {/* Left Navy Zigzag Accent */}
            <svg
              width="72"
              height="70"
              viewBox="0 0 72 70"
              style={{ position: 'absolute', left: 36, bottom: 0 }}
              aria-hidden="true"
            >
              <polygon points="0,70 28,28 52,70" fill="#001B63" />
              <polygon points="28,70 0,0 26,0 56,70" fill="#001B63" />
            </svg>
            {/* Right Navy Zigzag Accent */}
            <svg
              width="72"
              height="70"
              viewBox="0 0 72 70"
              style={{ position: 'absolute', right: 36, bottom: 0 }}
              aria-hidden="true"
            >
              <polygon points="72,70 44,28 20,70" fill="#001B63" />
              <polygon points="44,70 72,0 46,0 16,70" fill="#001B63" />
            </svg>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 14,
                fontSize: 44,
                fontWeight: 900,
                letterSpacing: '0.03em',
                position: 'relative',
                zIndex: 1,
              }}
            >
              <span>{code1}</span>
              <span style={{ fontSize: 32, fontWeight: 500, opacity: 0.95 }}>v</span>
              <span>{code2}</span>
            </div>
          </div>
        </div>

        {/* 2. Side-by-Side Innings Cards */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'stretch',
            gap: 64,
          }}
        >
          <InningsSummaryCard
            inn={inn1}
            team={team1}
            isRightCard={false}
            isLiveInnings={match.currentInningsIndex === 0 && !isCompleted}
            hasStarted={inn1Started || true}
            teamMap={teamMap}
            showTeamLogo={showTeamLogo}
          />
          {inn2 && (
            <InningsSummaryCard
              inn={inn2}
              team={team2}
              isRightCard
              isLiveInnings={match.currentInningsIndex === 1 && !isCompleted}
              hasStarted={inn2Started}
              teamMap={teamMap}
              showTeamLogo={showTeamLogo}
            />
          )}
        </div>

        {/* 3. Bottom Navy Status Ribbon with Magenta Corner Wedges */}
        <div
          style={{
            width: '100%',
            height: 82,
            background: 'linear-gradient(90deg, #001858 0%, #00287D 50%, #001858 100%)',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 84px',
            boxShadow: '0 18px 42px rgba(0, 12, 48, 0.25)',
            overflow: 'hidden',
          }}
        >
          <span
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              width: 62,
              background: '#FF008E',
              clipPath: 'polygon(0 0, 100% 100%, 0 100%)',
            }}
          />
          <span
            style={{
              position: 'absolute',
              right: 0,
              top: 0,
              bottom: 0,
              width: 62,
              background: '#FF008E',
              clipPath: 'polygon(100% 0, 100% 100%, 0 100%)',
            }}
          />
          <span
            style={{
              fontSize: bottomText.length > 52 ? 24 : 31,
              fontWeight: 700,
              color: '#FFFFFF',
              letterSpacing: '0.045em',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {bottomText}
          </span>
        </div>
      </div>
    </div>
  );
});
