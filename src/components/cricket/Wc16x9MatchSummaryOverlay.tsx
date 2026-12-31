import { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type { CricketMatch, InningsState, Team, Tournament } from '../../types/cricketSuite';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

export interface Wc16x9MatchSummaryOverlayProps {
  match: CricketMatch;
  teamMap: Map<string, Team>;
  tournament?: Tournament;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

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

/** Sunburst colorful fan arcs for the left dark carbon sidebar */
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
      width="162"
      height="250"
      viewBox="0 0 162 250"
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
      <circle cx="-36" cy="126" r="88" fill="none" stroke="rgba(10,12,24,0.45)" strokeWidth="26" />
      <circle cx="-36" cy="126" r="134" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="2" />
    </svg>
  );
}

interface SummaryInningsBandProps {
  inn: InningsState;
  team?: Team;
  oppTeam?: Team;
  hasStarted: boolean;
  showTeamLogo?: boolean;
  inningsLabel: string;
}

function SummaryInningsBand({
  inn,
  team,
  oppTeam,
  hasStarted,
  showTeamLogo = true,
  inningsLabel,
}: SummaryInningsBandProps) {
  const code = teamCode(team, 'TEAM');
  const logoSrc = showTeamLogo && team?.logoUrl ? team.logoUrl : STAR_EVENT_LIVE_LOGO;

  const batRows = hasStarted
    ? [...computeBattingCard(inn, team)]
        .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
        .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
        .slice(0, 3)
    : [];

  const bowlRows = hasStarted
    ? [...computeBowlingCard(inn, oppTeam)]
        .filter((r) => r.legalBalls > 0 || r.runs > 0 || r.wickets > 0)
        .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
        .slice(0, 3)
    : [];

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        borderBottom: '1px solid rgba(255,255,255,0.16)',
      }}
    >
      {/* Band Header Strip: Flag + TEAM  runs-wkts  overs OVERS */}
      <div
        style={{
          height: 98,
          flexShrink: 0,
          position: 'relative',
          background:
            'linear-gradient(90deg, rgba(60, 26, 128, 0.52) 0%, rgba(28, 12, 118, 0.62) 48%, rgba(8, 22, 128, 0.66) 100%)',
          borderBottom: '1.5px solid rgba(255,255,255,0.22)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 44px 0 30px',
          overflow: 'hidden',
        }}
      >
        {/* Subtle Sweeping Header Glow Arcs */}
        <svg
          width="1634"
          height="98"
          viewBox="0 0 1634 98"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.45 }}
          aria-hidden="true"
        >
          <path d="M180 0 Q920 26 1634 98" fill="none" stroke="#E879F9" strokeWidth="2.5" />
          <path d="M620 0 Q1180 40 1634 72" fill="none" stroke="#38BDF8" strokeWidth="2" />
          <path d="M980 0 Q1380 56 1634 22 L1634 98 L1280 98 Z" fill="rgba(168,85,247,0.16)" />
        </svg>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 28,
            position: 'relative',
            zIndex: 1,
            minWidth: 0,
          }}
        >
          {/* Team Logo (transparent, no white box or border) */}
          <div
            style={{
              width: 120,
              height: 82,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <img
              src={logoSrc}
              alt={code}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                filter: 'drop-shadow(0 4px 12px rgba(0, 0, 0, 0.45))',
              }}
            />
          </div>

          <span
            style={{
              fontSize: 64,
              fontWeight: 800,
              color: '#FFFFFF',
              letterSpacing: '0.02em',
              lineHeight: 1,
              whiteSpace: 'nowrap',
            }}
          >
            {code}
          </span>

          {hasStarted ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: 26,
                fontVariantNumeric: 'tabular-nums',
                color: '#FFFFFF',
                marginLeft: 12,
              }}
            >
              <span
                style={{
                  fontSize: 66,
                  fontWeight: 900,
                  letterSpacing: '-0.015em',
                  lineHeight: 1,
                }}
              >
                {inn.runs}-{inn.wickets}
              </span>
              <span
                style={{
                  fontSize: 36,
                  fontWeight: 500,
                  letterSpacing: '0.02em',
                  opacity: 0.96,
                }}
              >
                {formatOvers(inn.legalBalls)} OVERS
              </span>
            </div>
          ) : (
            <span
              style={{
                fontSize: 34,
                fontWeight: 600,
                color: 'rgba(255,255,255,0.72)',
                letterSpacing: '0.05em',
                marginLeft: 14,
              }}
            >
              YET TO BAT ({inningsLabel})
            </span>
          )}
        </div>
      </div>

      {/* Top 3 Batters | Top 3 Bowlers */}
      {hasStarted ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: '10px 44px 12px 30px',
            background:
              'linear-gradient(90deg, rgba(22, 16, 86, 0.56) 0%, rgba(11, 14, 102, 0.6) 52%, rgba(4, 24, 96, 0.58) 100%)',
          }}
        >
          {/* Column Sub-Headers */}
          <div
            style={{
              height: 36,
              flexShrink: 0,
              display: 'grid',
              gridTemplateColumns: '1fr 2px 1fr',
              columnGap: 32,
              alignItems: 'center',
            }}
          >
            <span
              style={{
                fontSize: 22,
                fontWeight: 500,
                letterSpacing: '0.05em',
                color: 'rgba(255,255,255,0.72)',
              }}
            >
              BATTERS
            </span>
            <span style={{ height: 22, background: 'rgba(255,255,255,0.22)' }} />
            <span
              style={{
                fontSize: 22,
                fontWeight: 500,
                letterSpacing: '0.05em',
                color: 'rgba(255,255,255,0.72)',
              }}
            >
              BOWLERS
            </span>
          </div>

          {/* 3 Performer Rows */}
          {[0, 1, 2].map((idx) => {
            const batter = batRows[idx];
            const bowler = bowlRows[idx];
            const batName = batter ? splitNameParts(batter.playerName) : null;
            const bowlName = bowler ? splitNameParts(bowler.playerName) : null;

            return (
              <div
                key={idx}
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'grid',
                  gridTemplateColumns: '1fr 2px 1fr',
                  columnGap: 32,
                  alignItems: 'center',
                  borderTop: '1px solid rgba(255,255,255,0.16)',
                  color: '#FFFFFF',
                }}
              >
                {/* Batter Entry */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    minWidth: 0,
                  }}
                >
                  {batName ? (
                    <>
                      <span
                        style={{
                          fontSize: 30,
                          letterSpacing: '0.02em',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {batName.first && (
                          <span style={{ fontWeight: 400, marginRight: 10 }}>{batName.first}</span>
                        )}
                        <span style={{ fontWeight: 800 }}>{batName.last}</span>
                      </span>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 12,
                          flexShrink: 0,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <span style={{ fontSize: 33, fontWeight: 900 }}>
                          {batter.runs}
                          {!batter.isOut ? '*' : ''}
                        </span>
                        <span
                          style={{
                            fontSize: 25,
                            fontWeight: 500,
                            opacity: 0.9,
                            minWidth: 56,
                            textAlign: 'right',
                          }}
                        >
                          ({batter.balls})
                        </span>
                      </div>
                    </>
                  ) : (
                    <span style={{ fontSize: 24, opacity: 0.35 }}>—</span>
                  )}
                </div>

                {/* Vertical Center Divider */}
                <span
                  style={{
                    height: '100%',
                    background: 'rgba(255,255,255,0.2)',
                  }}
                />

                {/* Bowler Entry */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    minWidth: 0,
                  }}
                >
                  {bowlName ? (
                    <>
                      <span
                        style={{
                          fontSize: 30,
                          letterSpacing: '0.02em',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {bowlName.first && (
                          <span style={{ fontWeight: 400, marginRight: 10 }}>{bowlName.first}</span>
                        )}
                        <span style={{ fontWeight: 800 }}>{bowlName.last}</span>
                      </span>
                      <span
                        style={{
                          fontSize: 33,
                          fontWeight: 900,
                          flexShrink: 0,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {bowler.wickets}-{bowler.runs}
                      </span>
                    </>
                  ) : (
                    <span style={{ fontSize: 24, opacity: 0.35 }}>—</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.55)',
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: '0.06em',
          }}
        >
          SECOND INNINGS NOT STARTED YET
        </div>
      )}
    </div>
  );
}

/**
 * Exact `World Asia Cup 2025` (`wc-16x9-pro`) 16:9 Match Summary Overlay (`SUMMARY` tab).
 * Matches the carbon sidebar + sunburst + 4-tab bar + 2-innings BATTERS|BOWLERS + neon-green footer.
 */
export const Wc16x9MatchSummaryOverlay = memo(function Wc16x9MatchSummaryOverlay({
  match,
  teamMap,
  tournament,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9MatchSummaryOverlayProps) {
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

  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const batTeam1 = teamMap.get(inn1.battingTeamId) || teamMap.get(match.team1Id);
  const bowlTeam1 = teamMap.get(inn1.bowlingTeamId) || teamMap.get(match.team2Id);
  const batTeam2 = inn2
    ? teamMap.get(inn2.battingTeamId) || teamMap.get(match.team2Id)
    : teamMap.get(match.team2Id);
  const bowlTeam2 = inn2
    ? teamMap.get(inn2.bowlingTeamId) || teamMap.get(match.team1Id)
    : batTeam1;

  const team1 = teamMap.get(match.team1Id) || batTeam1;
  const team2 = teamMap.get(match.team2Id) || batTeam2;
  const t1Code = teamCode(team1, 'T1');
  const t2Code = teamCode(team2, 'T2');

  const inn1Started =
    inn1.legalBalls > 0 || inn1.runs > 0 || inn1.wickets > 0 || inn1.balls.length > 0;
  const inn2Started = Boolean(
    inn2 && (inn2.legalBalls > 0 || inn2.runs > 0 || inn2.wickets > 0 || inn2.balls.length > 0)
  );

  const tossWinner = teamMap.get(match.tossWinnerId) || team1;
  const tossText = tossWinner
    ? `${(tossWinner.name || tossWinner.shortName || t1Code).toUpperCase()} WON THE TOSS & ELECTED TO ${(
        match.tossDecision || 'BAT'
      ).toUpperCase()}`
    : `${t1Code} v ${t2Code}`;

  const isCompleted = match.status === 'completed';
  const target = inn1.runs + 1;
  const needRuns = Math.max(0, target - (inn2?.runs ?? 0));
  const remBalls = Math.max(0, (inn2?.maxOvers ?? inn1.maxOvers) * 6 - (inn2?.legalBalls ?? 0));
  const chasingTeamName = (batTeam2?.name || batTeam2?.shortName || t2Code).toUpperCase();

  const footerText =
    isCompleted && match.resultText?.trim()
      ? match.resultText.trim().toUpperCase()
      : match.currentInningsIndex === 1 && inn2Started && needRuns > 0
        ? `${chasingTeamName} NEED ${needRuns} RUNS OFF ${remBalls} BALLS`
        : match.currentInningsIndex === 1 && !inn2Started
          ? `TARGET ${target} RUNS`
          : tossText;

  const headerTitleParts = [
    tournament?.name || channelTitle,
    match.stageBadge,
    match.matchLabel,
  ].filter(Boolean);
  const headerTitle = (headerTitleParts.join(': ') || 'STAR EVENT LIVE').toUpperCase();

  const tabs: Array<{ label: string; active?: boolean }> = [
    { label: 'BATTING' },
    { label: "P'SHIPS" },
    { label: 'BOWLING' },
    { label: 'SUMMARY', active: true },
  ];

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden"
      style={{ fontFamily: "'Montserrat', 'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif" }}
    >
      <style>{`
        @keyframes wc16x9SumWipeIn {
          0% { clip-path: inset(100% 0% 0% 0% round 22px); opacity: 0.2; transform: scale(0.985); }
          100% { clip-path: inset(0% 0% 0% 0% round 22px); opacity: 1; transform: scale(1); }
        }
        @keyframes wc16x9SumLaserSweep {
          0% { transform: translateY(480px); opacity: 0; }
          20% { opacity: 1; }
          80% { opacity: 0.95; }
          100% { transform: translateY(-490px); opacity: 0; }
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
            animation: 'wc16x9SumLaserSweep 680ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="wcSumLaserGrad" x1="0%" y1="0%" x2="100%" y2="0%">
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
            stroke="url(#wcSumLaserGrad)"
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
            animation: 'wc16x9SumWipeIn 620ms cubic-bezier(0.22, 1, 0.36, 1) both',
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
            <SunburstFanSvg />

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
                <span
                  style={{
                    fontSize: 38,
                    fontWeight: 400,
                    opacity: 0.9,
                    textTransform: 'lowercase',
                  }}
                >
                  v
                </span>
                <span style={{ fontSize: 64, fontWeight: 900 }}>{t2Code}</span>
              </div>
            </div>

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
            {/* Subtle Sweeping Wave Curves Behind Body */}
            <svg
              width="1634"
              height="820"
              viewBox="0 0 1634 820"
              style={{ position: 'absolute', left: 0, top: 76, pointerEvents: 'none', opacity: 0.22 }}
              aria-hidden="true"
            >
              <path d="M-40 420 Q480 260 1660 640" fill="none" stroke="#E879F9" strokeWidth="3.5" />
              <path d="M120 620 Q720 380 1660 540" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
              <path d="M980 20 Q1320 260 1660 140" fill="none" stroke="#A855F7" strokeWidth="28" opacity="0.24" />
            </svg>

            {/* Top Tab Bar + Tournament Title */}
            <div
              style={{
                height: 76,
                flexShrink: 0,
                background: 'linear-gradient(90deg, #5B1075 0%, #240B6B 34%, #061466 72%, #002F7D 100%)',
                borderBottom: '2px solid rgba(255,255,255,0.22)',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                padding: '0 32px 0 32px',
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

              <span
                style={{
                  fontSize: headerTitle.length > 42 ? 22 : 26,
                  fontWeight: 800,
                  color: '#FFFFFF',
                  letterSpacing: '0.025em',
                  paddingBottom: 12,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 740,
                }}
              >
                {headerTitle}
              </span>
            </div>

            {/* Two Innings Summary Bands */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                zIndex: 1,
              }}
            >
              <SummaryInningsBand
                inn={inn1}
                team={batTeam1}
                oppTeam={bowlTeam1}
                hasStarted={inn1Started}
                showTeamLogo={showTeamLogo}
                inningsLabel="1ST INNINGS"
              />
              {inn2 && (
                <SummaryInningsBand
                  inn={inn2}
                  team={batTeam2}
                  oppTeam={bowlTeam2}
                  hasStarted={inn2Started}
                  showTeamLogo={showTeamLogo}
                  inningsLabel="2ND INNINGS"
                />
              )}
            </div>

            {/* Bottom Result / Chase Neon-Green Footer Bar */}
            <div
              style={{
                height: 108,
                flexShrink: 0,
                background: 'linear-gradient(90deg, #1B0E58 0%, #0A256E 50%, #041A58 100%)',
                borderTop: '2px solid rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 84px',
                position: 'relative',
                zIndex: 2,
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  fontSize: footerText.length > 44 ? 32 : 44,
                  fontWeight: 800,
                  color: '#6CFF7A',
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  textAlign: 'center',
                }}
              >
                {footerText}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
