import { memo, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  computeOversBreakdown,
  formatOvers,
} from '../../data/cricketSampleData';
import type {
  BallEvent,
  CricketMatch,
  FieldPositionSpot,
  InningsState,
  Player,
  Team,
  Tournament,
} from '../../types/cricketSuite';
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

function buildHeaderTitle(
  tournament: Tournament | undefined,
  match: CricketMatch,
  channelTitle: string
): string {
  const parts = [tournament?.name || channelTitle, match.stageBadge, match.matchLabel].filter(
    Boolean
  );
  return (parts.join(': ') || 'STAR EVENT LIVE').toUpperCase();
}

function getShotColor(b: BallEvent): string {
  if (b.isWicket) return '#FF3B5C';
  if (b.isBoundary6) return '#E879F9';
  if (b.isBoundary4) return '#FFD600';
  if (b.runsOffBat === 3) return '#FB923C';
  if (b.runsOffBat === 2) return '#38BDF8';
  if (b.runsOffBat === 1) return '#FFFFFF';
  return '#64748B';
}

function useStageScale(ref: React.RefObject<HTMLDivElement | null>) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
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
  }, [ref]);
  return scale;
}

/** Sunburst colorful fan arcs for the left dark carbon sidebar */
function SunburstFanSvg({ width = 162, height = 250 }: { width?: number; height?: number }) {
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
      width={width}
      height={height}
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

/** Shared World Asia Cup 2025 transparent logo box (zero white background / border) */
function TransparentTeamLogo({
  team,
  showTeamLogo = true,
  width = 108,
  height = 64,
  alt = 'TEAM',
}: {
  team?: Team;
  showTeamLogo?: boolean;
  width?: number;
  height?: number;
  alt?: string;
}) {
  const logoSrc = showTeamLogo && team?.logoUrl ? team.logoUrl : STAR_EVENT_LIVE_LOGO;
  return (
    <div
      style={{
        width,
        height,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <img
        src={logoSrc}
        alt={alt}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          filter: 'drop-shadow(0 4px 12px rgba(0, 0, 0, 0.45))',
        }}
      />
    </div>
  );
}

interface ShellTabItem {
  label: string;
  active?: boolean;
}

interface Wc16x9CardShellProps {
  t1Code: string;
  t2Code: string;
  channelTitle: string;
  headerTitle: string;
  tabs: ShellTabItem[];
  rightLogoTeam?: Team;
  showTeamLogo?: boolean;
  compact?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Shared 16:9 `World Asia Cup 2025` card shell matching `Wc16x9BattingCardOverlay` &
 * `Wc16x9MatchSummaryOverlay` identically (dark carbon sidebar + sunburst fan + vertical
 * `TEAM1 v TEAM2` + Star Event Live badge + 4-tab bar + violet/blue gradient body +
 * wave curves + glowing cyan->magenta laser sweep wipe animation).
 */
function Wc16x9CardShell({
  t1Code,
  t2Code,
  channelTitle,
  headerTitle,
  tabs,
  rightLogoTeam,
  showTeamLogo = true,
  compact = false,
  footer,
  children,
}: Wc16x9CardShellProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(hostRef);

  const cardW = compact ? 1320 : 1796;
  const cardH = compact ? 660 : 896;
  const sideW = compact ? 126 : 162;
  const tabBarH = compact ? 64 : 76;
  const tabW = compact ? 148 : 170;
  const tabH = compact ? 40 : 46;
  const gradId = compact ? 'wcStatsMiniLaserGrad' : 'wcStatsFullLaserGrad';

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden"
      style={{ fontFamily: "'Montserrat', 'Inter', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif" }}
    >
      <style>{`
        @keyframes wc16x9StatsWipeIn {
          0% { clip-path: inset(100% 0% 0% 0% round 22px); opacity: 0.2; transform: scale(0.985); }
          100% { clip-path: inset(0% 0% 0% 0% round 22px); opacity: 1; transform: scale(1); }
        }
        @keyframes wc16x9StatsLaserSweep {
          0% { transform: translateY(480px); opacity: 0; }
          20% { opacity: 1; }
          80% { opacity: 0.95; }
          100% { transform: translateY(-490px); opacity: 0; }
        }
        @keyframes wc16x9StatsRowCascade {
          0% { opacity: 0; transform: translateX(-20px); }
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
        {/* Glowing Cyan -> Magenta -> Violet Curved Laser Sweep Line */}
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
            filter:
              'drop-shadow(0 0 16px rgba(232, 121, 249, 0.95)) drop-shadow(0 0 28px rgba(56, 189, 248, 0.85))',
            animation: 'wc16x9StatsLaserSweep 680ms cubic-bezier(0.22, 1, 0.36, 1) both',
          }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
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
            stroke={`url(#${gradId})`}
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
            width: cardW,
            height: cardH,
            borderRadius: 22,
            overflow: 'hidden',
            display: 'flex',
            boxShadow: '0 28px 80px rgba(3, 5, 28, 0.72)',
            background: '#0F1038',
            animation: 'wc16x9StatsWipeIn 620ms cubic-bezier(0.22, 1, 0.36, 1) both',
            willChange: 'clip-path, transform, opacity',
          }}
        >
          {/* Left Dark Carbon Sidebar */}
          <div
            style={{
              width: sideW,
              flexShrink: 0,
              background:
                'repeating-linear-gradient(135deg, #17191E 0px, #17191E 3px, #1F2229 3px, #1F2229 6px)',
              borderRight: '2px solid rgba(255,255,255,0.16)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingBottom: compact ? 18 : 24,
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <SunburstFanSvg width={sideW} height={compact ? 190 : 250} />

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
                  gap: compact ? 14 : 22,
                  color: '#FFFFFF',
                  letterSpacing: '0.03em',
                }}
              >
                <span style={{ fontSize: compact ? 44 : 64, fontWeight: 900 }}>{t1Code}</span>
                <span
                  style={{
                    fontSize: compact ? 28 : 38,
                    fontWeight: 400,
                    opacity: 0.9,
                    textTransform: 'lowercase',
                  }}
                >
                  v
                </span>
                <span style={{ fontSize: compact ? 44 : 64, fontWeight: 900 }}>{t2Code}</span>
              </div>
            </div>

            <div
              style={{
                width: compact ? 96 : 118,
                height: compact ? 52 : 62,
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
              width={cardW - sideW}
              height={cardH - tabBarH}
              viewBox="0 0 1634 820"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                left: 0,
                top: tabBarH,
                pointerEvents: 'none',
                opacity: 0.22,
              }}
              aria-hidden="true"
            >
              <path d="M-40 420 Q480 260 1660 640" fill="none" stroke="#E879F9" strokeWidth="3.5" />
              <path d="M120 620 Q720 380 1660 540" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
              <path
                d="M980 20 Q1320 260 1660 140"
                fill="none"
                stroke="#A855F7"
                strokeWidth="28"
                opacity="0.24"
              />
            </svg>

            {/* Top Tab Bar + Tournament Title + Optional Transparent Team Logo */}
            <div
              style={{
                height: tabBarH,
                flexShrink: 0,
                background:
                  'linear-gradient(90deg, #5B1075 0%, #240B6B 34%, #061466 72%, #002F7D 100%)',
                borderBottom: '2px solid rgba(255,255,255,0.22)',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                padding: compact ? '0 22px 0 24px' : '0 28px 0 32px',
                gap: 16,
                position: 'relative',
                zIndex: 2,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: compact ? 12 : 18 }}>
                {tabs.map((tab) => (
                  <div
                    key={tab.label}
                    style={{
                      width: tab.label.length > 12 ? tabW + 46 : tabW,
                      height: tabH,
                      borderTopLeftRadius: 8,
                      borderTopRightRadius: 8,
                      background: tab.active
                        ? 'linear-gradient(180deg, #0080FF 0%, #0058CC 100%)'
                        : 'linear-gradient(180deg, #43454C 0%, #26282E 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: tab.active ? '#FFFFFF' : 'rgba(255,255,255,0.78)',
                      fontSize: compact ? 17 : 20,
                      fontWeight: tab.active ? 800 : 600,
                      letterSpacing: '0.04em',
                      boxShadow: tab.active ? '0 -2px 14px rgba(0,128,255,0.35)' : 'none',
                      whiteSpace: 'nowrap',
                      padding: '0 10px',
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
                  gap: 20,
                  paddingBottom: compact ? 8 : 10,
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontSize: compact
                      ? headerTitle.length > 36
                        ? 17
                        : 20
                      : headerTitle.length > 42
                        ? 22
                        : 25,
                    fontWeight: 800,
                    color: '#FFFFFF',
                    letterSpacing: '0.025em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: compact ? 420 : 660,
                  }}
                >
                  {headerTitle}
                </span>
                {rightLogoTeam && (
                  <TransparentTeamLogo
                    team={rightLogoTeam}
                    showTeamLogo={showTeamLogo}
                    width={compact ? 84 : 108}
                    height={compact ? 52 : 64}
                    alt={teamCode(rightLogoTeam)}
                  />
                )}
              </div>
            </div>

            {/* Body */}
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
              {children}
            </div>

            {/* Optional Footer Bar */}
            {footer && (
              <div
                style={{
                  flexShrink: 0,
                  position: 'relative',
                  zIndex: 2,
                }}
              >
                {footer}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. MINI BATTING CARD                                                       */
/* -------------------------------------------------------------------------- */

export interface Wc16x9MiniBattingCardProps {
  match: CricketMatch;
  innings: InningsState;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

export const Wc16x9MiniBattingCard = memo(function Wc16x9MiniBattingCard({
  match,
  innings,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9MiniBattingCardProps) {
  const batTeam = teamMap.get(innings.battingTeamId) || teamMap.get(match.team1Id);
  const bowlTeam = teamMap.get(innings.bowlingTeamId) || teamMap.get(match.team2Id);
  const team1 = teamMap.get(match.team1Id) || batTeam;
  const team2 = teamMap.get(match.team2Id) || bowlTeam;
  const batCode = teamCode(batTeam, 'BAT');

  const allRows = computeBattingCard(innings, batTeam);
  const activeRows = allRows.filter(
    (r) =>
      !r.isOut &&
      (r.isStriker || r.isNonStriker || r.playerId === innings.strikerId || r.playerId === innings.nonStrikerId)
  );
  const topOthers = allRows
    .filter((r) => !activeRows.some((a) => a.playerId === r.playerId) && (r.balls > 0 || r.runs > 0 || r.isOut))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const rows = [...activeRows, ...topOthers].slice(0, 5);

  const extrasTotal = getExtrasTotal(innings);

  return (
    <Wc16x9CardShell
      compact
      t1Code={teamCode(team1, 'T1')}
      t2Code={teamCode(team2, 'T2')}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      rightLogoTeam={batTeam}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: 'BATTING', active: true },
        { label: 'BOWLING' },
        { label: 'SUMMARY' },
      ]}
      footer={
        <div
          style={{
            height: 92,
            background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
            borderTop: '2px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 34px',
            color: '#FFFFFF',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: 'rgba(255,255,255,0.9)',
            }}
          >
            {formatOvers(innings.legalBalls)} OVERS &nbsp;|&nbsp; {extrasTotal} EXTRAS &nbsp;|&nbsp; CRR{' '}
            {calcRunRate(innings.runs, innings.legalBalls)}
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 22, color: '#57FF00' }}>
            <span style={{ fontSize: 42, fontWeight: 700 }}>{batCode}</span>
            <span style={{ fontSize: 50, fontWeight: 900 }}>
              {innings.runs}-{innings.wickets}
            </span>
          </div>
        </div>
      }
    >
      {/* Column Header */}
      <div
        style={{
          height: 52,
          flexShrink: 0,
          display: 'grid',
          gridTemplateColumns: '1fr 90px 80px 70px 70px 100px',
          alignItems: 'center',
          padding: '0 34px',
          background: 'rgba(10, 14, 64, 0.55)',
          borderBottom: '1px solid rgba(255,255,255,0.2)',
          color: '#22E3FF',
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '0.06em',
        }}
      >
        <span>BATTER</span>
        <span style={{ textAlign: 'right' }}>R</span>
        <span style={{ textAlign: 'right' }}>B</span>
        <span style={{ textAlign: 'right' }}>4s</span>
        <span style={{ textAlign: 'right' }}>6s</span>
        <span style={{ textAlign: 'right' }}>SR</span>
      </div>

      {/* Up to 5 Rows */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {rows.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(255,255,255,0.65)',
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            NO BATTING DATA YET
          </div>
        ) : (
          rows.map((row, idx) => {
            const isAtCrease =
              !row.isOut &&
              (row.playerId === innings.strikerId ||
                row.playerId === innings.nonStrikerId ||
                row.isStriker ||
                row.isNonStriker);
            const { first, last } = splitNameParts(row.playerName);
            const rowBg = isAtCrease
              ? 'linear-gradient(90deg, #00B442 0%, #00A23A 56%, #008E32 100%)'
              : idx % 2 === 0
                ? 'rgba(54, 46, 128, 0.42)'
                : 'rgba(18, 22, 92, 0.42)';

            return (
              <div
                key={row.playerId || idx}
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'grid',
                  gridTemplateColumns: '1fr 90px 80px 70px 70px 100px',
                  alignItems: 'center',
                  padding: '0 34px',
                  background: rowBg,
                  borderBottom: '1px solid rgba(255,255,255,0.14)',
                  color: '#FFFFFF',
                  fontVariantNumeric: 'tabular-nums',
                  animation: `wc16x9StatsRowCascade 360ms cubic-bezier(0.22, 1, 0.36, 1) ${180 + idx * 45}ms both`,
                }}
              >
                <div
                  style={{
                    fontSize: 29,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    paddingRight: 16,
                  }}
                >
                  {first && <span style={{ fontWeight: 400, marginRight: 10 }}>{first}</span>}
                  <span style={{ fontWeight: 900 }}>{last}</span>
                  {row.isStriker && (
                    <span style={{ marginLeft: 10, color: '#FFD600', fontWeight: 900 }}>*</span>
                  )}
                </div>
                <span style={{ textAlign: 'right', fontSize: 34, fontWeight: 900 }}>{row.runs}</span>
                <span style={{ textAlign: 'right', fontSize: 26, fontWeight: 500, opacity: 0.92 }}>
                  {row.balls}
                </span>
                <span style={{ textAlign: 'right', fontSize: 25, fontWeight: 600, opacity: 0.9 }}>
                  {row.fours}
                </span>
                <span style={{ textAlign: 'right', fontSize: 25, fontWeight: 600, opacity: 0.9 }}>
                  {row.sixes}
                </span>
                <span style={{ textAlign: 'right', fontSize: 25, fontWeight: 700, opacity: 0.95 }}>
                  {row.sr}
                </span>
              </div>
            );
          })
        )}
      </div>
    </Wc16x9CardShell>
  );
});

/* -------------------------------------------------------------------------- */
/* 2. FULL BOWLING CARD (`Bowling card` & `1st inn Bowling card`)             */
/* -------------------------------------------------------------------------- */

export interface Wc16x9BowlingCardOverlayProps {
  match: CricketMatch;
  innings: InningsState;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

export const Wc16x9BowlingCardOverlay = memo(function Wc16x9BowlingCardOverlay({
  match,
  innings,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9BowlingCardOverlayProps) {
  const batTeam = teamMap.get(innings.battingTeamId) || teamMap.get(match.team1Id);
  const bowlTeam = teamMap.get(innings.bowlingTeamId) || teamMap.get(match.team2Id);
  const team1 = teamMap.get(match.team1Id) || batTeam;
  const team2 = teamMap.get(match.team2Id) || bowlTeam;
  const batCode = teamCode(batTeam, 'BAT');

  const bowlers = computeBowlingCard(innings, bowlTeam).slice(0, 8);
  const extrasTotal = getExtrasTotal(innings);

  // Dot balls per bowler
  const dotMap = new Map<string, number>();
  for (const b of innings.balls || []) {
    if (b.isLegal && b.totalRuns === 0 && !b.isWicket) {
      dotMap.set(b.bowlerId, (dotMap.get(b.bowlerId) ?? 0) + 1);
    }
  }

  return (
    <Wc16x9CardShell
      t1Code={teamCode(team1, 'T1')}
      t2Code={teamCode(team2, 'T2')}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      rightLogoTeam={bowlTeam}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: 'BATTING' },
        { label: "P'SHIPS" },
        { label: 'BOWLING', active: true },
        { label: 'SUMMARY' },
      ]}
      footer={
        <div
          style={{
            height: 126,
            background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
            borderTop: '2px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 44px',
            color: '#FFFFFF',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
            <span
              style={{
                padding: '6px 18px',
                borderRadius: 6,
                background: 'linear-gradient(90deg, #22E3FF 0%, #00B8E6 100%)',
                color: '#061B44',
                fontSize: 20,
                fontWeight: 900,
                letterSpacing: '0.04em',
              }}
            >
              EXTRAS BREAKDOWN
            </span>
            <span style={{ fontSize: 26, fontWeight: 600, letterSpacing: '0.03em', opacity: 0.94 }}>
              WD {innings.extras?.wd ?? 0} &nbsp;|&nbsp; NB {innings.extras?.nb ?? 0} &nbsp;|&nbsp; LB{' '}
              {innings.extras?.lb ?? 0} &nbsp;|&nbsp; B {innings.extras?.bye ?? 0}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 26, color: '#57FF00', lineHeight: 0.95 }}>
              <span style={{ fontSize: 54, fontWeight: 700 }}>{batCode}</span>
              <span style={{ fontSize: 60, fontWeight: 800 }}>
                {innings.runs}-{innings.wickets}
              </span>
            </div>
            <span style={{ fontSize: 24, fontWeight: 500, letterSpacing: '0.04em', opacity: 0.94 }}>
              {formatOvers(innings.legalBalls)} OVERS &nbsp;|&nbsp; {extrasTotal} EXTRAS
            </span>
          </div>
        </div>
      }
    >
      {/* Column Header */}
      <div
        style={{
          height: 62,
          flexShrink: 0,
          display: 'grid',
          gridTemplateColumns: '1fr 110px 100px 110px 110px 130px 110px 120px',
          alignItems: 'center',
          padding: '0 44px 0 36px',
          background: 'rgba(10, 14, 64, 0.56)',
          borderBottom: '1.5px solid rgba(255,255,255,0.2)',
          color: '#22E3FF',
          fontSize: 21,
          fontWeight: 800,
          letterSpacing: '0.06em',
        }}
      >
        <span>BOWLER</span>
        <span style={{ textAlign: 'right' }}>O</span>
        <span style={{ textAlign: 'right' }}>M</span>
        <span style={{ textAlign: 'right' }}>R</span>
        <span style={{ textAlign: 'right' }}>W</span>
        <span style={{ textAlign: 'right' }}>ECON</span>
        <span style={{ textAlign: 'right' }}>DOTS</span>
        <span style={{ textAlign: 'right' }}>WD/NB</span>
      </div>

      {/* Bowler Rows */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {bowlers.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(255,255,255,0.65)',
              fontSize: 32,
              fontWeight: 700,
              letterSpacing: '0.05em',
            }}
          >
            NO BOWLING DATA RECORDED YET
          </div>
        ) : (
          bowlers.map((row, idx) => {
            const { first, last } = splitNameParts(row.playerName);
            const isActive = row.isCurrentBowler && !innings.completed;
            const rowBg = isActive
              ? 'linear-gradient(90deg, #00B442 0%, #00A23A 56%, #008E32 100%)'
              : idx % 2 === 0
                ? 'rgba(54, 46, 128, 0.42)'
                : 'rgba(18, 22, 92, 0.42)';

            return (
              <div
                key={row.playerId || idx}
                style={{
                  flex: 1,
                  maxHeight: 82,
                  minHeight: 0,
                  display: 'grid',
                  gridTemplateColumns: '1fr 110px 100px 110px 110px 130px 110px 120px',
                  alignItems: 'center',
                  padding: '0 44px 0 36px',
                  background: rowBg,
                  borderBottom: '1px solid rgba(255,255,255,0.14)',
                  color: '#FFFFFF',
                  fontVariantNumeric: 'tabular-nums',
                  animation: `wc16x9StatsRowCascade 360ms cubic-bezier(0.22, 1, 0.36, 1) ${180 + idx * 45}ms both`,
                }}
              >
                <div
                  style={{
                    fontSize: 33,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    paddingRight: 16,
                  }}
                >
                  {first && <span style={{ fontWeight: 400, marginRight: 10 }}>{first}</span>}
                  <span style={{ fontWeight: 900 }}>{last}</span>
                </div>
                <span style={{ textAlign: 'right', fontSize: 30, fontWeight: 600 }}>{row.overs}</span>
                <span style={{ textAlign: 'right', fontSize: 29, fontWeight: 500, opacity: 0.9 }}>
                  {row.maidens}
                </span>
                <span style={{ textAlign: 'right', fontSize: 32, fontWeight: 700 }}>{row.runs}</span>
                <span
                  style={{
                    textAlign: 'right',
                    fontSize: 36,
                    fontWeight: 900,
                    color: row.wickets > 0 ? '#FFD600' : '#FFFFFF',
                  }}
                >
                  {row.wickets}
                </span>
                <span style={{ textAlign: 'right', fontSize: 29, fontWeight: 700 }}>{row.economy}</span>
                <span style={{ textAlign: 'right', fontSize: 28, fontWeight: 500, opacity: 0.92 }}>
                  {dotMap.get(row.playerId) ?? 0}
                </span>
                <span style={{ textAlign: 'right', fontSize: 26, fontWeight: 500, opacity: 0.88 }}>
                  {row.wides}/{row.noBalls}
                </span>
              </div>
            );
          })
        )}
      </div>
    </Wc16x9CardShell>
  );
});

/* -------------------------------------------------------------------------- */
/* 3. MINI BOWLING CARD                                                       */
/* -------------------------------------------------------------------------- */

export const Wc16x9MiniBowlingCard = memo(function Wc16x9MiniBowlingCard({
  match,
  innings,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9BowlingCardOverlayProps) {
  const batTeam = teamMap.get(innings.battingTeamId) || teamMap.get(match.team1Id);
  const bowlTeam = teamMap.get(innings.bowlingTeamId) || teamMap.get(match.team2Id);
  const team1 = teamMap.get(match.team1Id) || batTeam;
  const team2 = teamMap.get(match.team2Id) || bowlTeam;
  const batCode = teamCode(batTeam, 'BAT');

  const bowlers = [...computeBowlingCard(innings, bowlTeam)]
    .sort((a, b) => Number(b.isCurrentBowler) - Number(a.isCurrentBowler) || b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 5);

  return (
    <Wc16x9CardShell
      compact
      t1Code={teamCode(team1, 'T1')}
      t2Code={teamCode(team2, 'T2')}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      rightLogoTeam={bowlTeam}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: 'BATTING' },
        { label: 'BOWLING', active: true },
        { label: 'SUMMARY' },
      ]}
      footer={
        <div
          style={{
            height: 92,
            background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
            borderTop: '2px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 34px',
            color: '#FFFFFF',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span style={{ fontSize: 22, fontWeight: 700, letterSpacing: '0.04em', opacity: 0.92 }}>
            {teamCode(bowlTeam, 'BOWL')} BOWLING FIGURES &nbsp;|&nbsp; {formatOvers(innings.legalBalls)} OVERS
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 22, color: '#57FF00' }}>
            <span style={{ fontSize: 42, fontWeight: 700 }}>{batCode}</span>
            <span style={{ fontSize: 50, fontWeight: 900 }}>
              {innings.runs}-{innings.wickets}
            </span>
          </div>
        </div>
      }
    >
      <div
        style={{
          height: 52,
          flexShrink: 0,
          display: 'grid',
          gridTemplateColumns: '1fr 90px 80px 90px 90px 110px',
          alignItems: 'center',
          padding: '0 34px',
          background: 'rgba(10, 14, 64, 0.55)',
          borderBottom: '1px solid rgba(255,255,255,0.2)',
          color: '#22E3FF',
          fontSize: 18,
          fontWeight: 800,
          letterSpacing: '0.06em',
        }}
      >
        <span>BOWLER</span>
        <span style={{ textAlign: 'right' }}>O</span>
        <span style={{ textAlign: 'right' }}>M</span>
        <span style={{ textAlign: 'right' }}>R</span>
        <span style={{ textAlign: 'right' }}>W</span>
        <span style={{ textAlign: 'right' }}>ECON</span>
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {bowlers.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(255,255,255,0.65)',
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            NO BOWLING DATA YET
          </div>
        ) : (
          bowlers.map((row, idx) => {
            const { first, last } = splitNameParts(row.playerName);
            const isActive = row.isCurrentBowler && !innings.completed;
            const rowBg = isActive
              ? 'linear-gradient(90deg, #00B442 0%, #00A23A 56%, #008E32 100%)'
              : idx % 2 === 0
                ? 'rgba(54, 46, 128, 0.42)'
                : 'rgba(18, 22, 92, 0.42)';
            return (
              <div
                key={row.playerId || idx}
                style={{
                  flex: 1,
                  minHeight: 0,
                  display: 'grid',
                  gridTemplateColumns: '1fr 90px 80px 90px 90px 110px',
                  alignItems: 'center',
                  padding: '0 34px',
                  background: rowBg,
                  borderBottom: '1px solid rgba(255,255,255,0.14)',
                  color: '#FFFFFF',
                  fontVariantNumeric: 'tabular-nums',
                  animation: `wc16x9StatsRowCascade 360ms cubic-bezier(0.22, 1, 0.36, 1) ${180 + idx * 45}ms both`,
                }}
              >
                <div
                  style={{
                    fontSize: 29,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    paddingRight: 16,
                  }}
                >
                  {first && <span style={{ fontWeight: 400, marginRight: 10 }}>{first}</span>}
                  <span style={{ fontWeight: 900 }}>{last}</span>
                </div>
                <span style={{ textAlign: 'right', fontSize: 27, fontWeight: 600 }}>{row.overs}</span>
                <span style={{ textAlign: 'right', fontSize: 26, fontWeight: 500, opacity: 0.9 }}>
                  {row.maidens}
                </span>
                <span style={{ textAlign: 'right', fontSize: 29, fontWeight: 700 }}>{row.runs}</span>
                <span
                  style={{
                    textAlign: 'right',
                    fontSize: 33,
                    fontWeight: 900,
                    color: row.wickets > 0 ? '#FFD600' : '#FFFFFF',
                  }}
                >
                  {row.wickets}
                </span>
                <span style={{ textAlign: 'right', fontSize: 26, fontWeight: 700 }}>{row.economy}</span>
              </div>
            );
          })
        )}
      </div>
    </Wc16x9CardShell>
  );
});

/* -------------------------------------------------------------------------- */
/* 4. PLAYING XI (`Batting Playing XI`, `Bowling Playing XI`, `Both Playing XI`) */
/* -------------------------------------------------------------------------- */

export interface Wc16x9PlayingXIOverlayProps {
  mode: 'Both Playing XI' | 'Batting Playing XI' | 'Bowling Playing XI';
  match: CricketMatch;
  leftTeam?: Team;
  rightTeam?: Team;
  tournament?: Tournament;
  tossWinnerTeam?: Team;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

function getOrderedXI(team: Team | undefined, xiIds: string[] | undefined): Player[] {
  const players = Array.isArray(team?.players) ? team.players : [];
  if (Array.isArray(xiIds) && xiIds.length > 0) {
    const byId = new Map(players.map((p) => [p.id, p]));
    const picked: Player[] = [];
    for (const id of xiIds) {
      const p = byId.get(id);
      if (p) picked.push(p);
    }
    for (const p of players) {
      if (picked.length >= 11) break;
      if (!picked.some((x) => x.id === p.id)) picked.push(p);
    }
    return picked.slice(0, 11);
  }
  return players.slice(0, 11);
}

function PlayingXIColumn({
  team,
  players,
  showTeamLogo = true,
}: {
  team?: Team;
  players: Player[];
  showTeamLogo?: boolean;
}) {
  const code = teamCode(team, 'TEAM');
  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
      }}
    >
      {/* Team Header */}
      <div
        style={{
          height: 86,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          padding: '0 32px',
          background:
            'linear-gradient(90deg, rgba(60, 26, 128, 0.58) 0%, rgba(28, 12, 118, 0.66) 60%, rgba(8, 22, 128, 0.7) 100%)',
          borderBottom: '1.5px solid rgba(255,255,255,0.22)',
        }}
      >
        <TransparentTeamLogo team={team} showTeamLogo={showTeamLogo} width={96} height={64} alt={code} />
        <span
          style={{
            fontSize: 38,
            fontWeight: 900,
            color: '#FFFFFF',
            letterSpacing: '0.03em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {(team?.name || code).toUpperCase()}
        </span>
      </div>

      {/* 11 Player Rows */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {Array.from({ length: 11 }).map((_, idx) => {
          const p = players[idx];
          const { first, last } = p ? splitNameParts(p.name) : { first: '', last: '' };
          const rowBg =
            idx % 2 === 0 ? 'rgba(54, 46, 128, 0.42)' : 'rgba(18, 22, 92, 0.42)';
          return (
            <div
              key={p?.id || idx}
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 18,
                padding: '0 32px',
                background: rowBg,
                borderBottom: '1px solid rgba(255,255,255,0.12)',
                color: '#FFFFFF',
                animation: `wc16x9StatsRowCascade 340ms cubic-bezier(0.22, 1, 0.36, 1) ${180 + idx * 30}ms both`,
              }}
            >
              <span
                style={{
                  width: 38,
                  height: 32,
                  borderRadius: 6,
                  background: 'rgba(34, 227, 255, 0.16)',
                  border: '1px solid rgba(34, 227, 255, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 18,
                  fontWeight: 800,
                  color: '#22E3FF',
                  flexShrink: 0,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {idx + 1}
              </span>

              {p ? (
                <>
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 27,
                      letterSpacing: '0.02em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {first && <span style={{ fontWeight: 400, marginRight: 9 }}>{first}</span>}
                    <span style={{ fontWeight: 900 }}>{last}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {p.isCaptain && (
                      <span
                        style={{
                          padding: '2px 10px',
                          borderRadius: 5,
                          background: '#FFD600',
                          color: '#061B44',
                          fontSize: 16,
                          fontWeight: 900,
                        }}
                      >
                        C
                      </span>
                    )}
                    {p.isWicketKeeper && (
                      <span
                        style={{
                          padding: '2px 10px',
                          borderRadius: 5,
                          background: '#22E3FF',
                          color: '#061B44',
                          fontSize: 16,
                          fontWeight: 900,
                        }}
                      >
                        WK
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: 16,
                        fontWeight: 600,
                        color: 'rgba(255,255,255,0.68)',
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                      }}
                    >
                      {p.role === 'Wicket-Keeper'
                        ? 'WK'
                        : p.role === 'All-Rounder'
                          ? 'AR'
                          : p.role === 'Bowler'
                            ? 'BWL'
                            : 'BAT'}
                    </span>
                  </div>
                </>
              ) : (
                <span style={{ fontSize: 22, opacity: 0.3 }}>—</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const Wc16x9PlayingXIOverlay = memo(function Wc16x9PlayingXIOverlay({
  mode,
  match,
  leftTeam,
  rightTeam,
  tournament,
  tossWinnerTeam,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9PlayingXIOverlayProps) {
  const isBoth = mode === 'Both Playing XI';
  const targetTeam = mode === 'Bowling Playing XI' ? rightTeam : leftTeam;
  const leftXI = getOrderedXI(
    leftTeam,
    leftTeam?.id === match.team1Id ? match.playingXI1 : match.playingXI2
  );
  const rightXI = getOrderedXI(
    rightTeam,
    rightTeam?.id === match.team2Id ? match.playingXI2 : match.playingXI1
  );
  const singleXI = mode === 'Bowling Playing XI' ? rightXI : leftXI;

  const footerText = tossWinnerTeam
    ? `${(tossWinnerTeam.name || tossWinnerTeam.shortName || 'TEAM').toUpperCase()} WON THE TOSS & ELECTED TO ${(
        match.tossDecision || 'BAT'
      ).toUpperCase()}`
    : `${teamCode(leftTeam, 'T1')} v ${teamCode(rightTeam, 'T2')} · ${match.venue || match.matchLabel || 'PLAYING XI'}`.toUpperCase();

  return (
    <Wc16x9CardShell
      t1Code={teamCode(leftTeam, 'T1')}
      t2Code={teamCode(rightTeam, 'T2')}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      rightLogoTeam={isBoth ? undefined : targetTeam}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: 'BATTING XI', active: mode === 'Batting Playing XI' },
        { label: 'BOWLING XI', active: mode === 'Bowling Playing XI' },
        { label: 'BOTH XI', active: isBoth },
      ]}
      footer={
        <div
          style={{
            height: 76,
            background: 'linear-gradient(90deg, #1B0E58 0%, #0A256E 50%, #041A58 100%)',
            borderTop: '2px solid rgba(255,255,255,0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 40px',
          }}
        >
          <span
            style={{
              fontSize: footerText.length > 48 ? 24 : 30,
              fontWeight: 800,
              color: '#6CFF7A',
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {footerText}
          </span>
        </div>
      }
    >
      {isBoth ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <PlayingXIColumn team={leftTeam} players={leftXI} showTeamLogo={showTeamLogo} />
          <div style={{ width: 2, background: 'rgba(255,255,255,0.24)', flexShrink: 0 }} />
          <PlayingXIColumn team={rightTeam} players={rightXI} showTeamLogo={showTeamLogo} />
        </div>
      ) : (
        <PlayingXIColumn team={targetTeam} players={singleXI} showTeamLogo={showTeamLogo} />
      )}
    </Wc16x9CardShell>
  );
});

/* -------------------------------------------------------------------------- */
/* 5. WAGONWHEEL & RUNS WAGONWHEEL                                            */
/* -------------------------------------------------------------------------- */

export interface Wc16x9WagonwheelOverlayProps {
  title: string;
  match: CricketMatch;
  innings: InningsState;
  team?: Team;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
  showZoneTotals?: boolean;
}

export const Wc16x9WagonwheelOverlay = memo(function Wc16x9WagonwheelOverlay({
  title,
  match,
  innings,
  team,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
  showZoneTotals = false,
}: Wc16x9WagonwheelOverlayProps) {
  const team1 = teamMap.get(match.team1Id) || team;
  const team2 = teamMap.get(match.team2Id);
  const batCode = teamCode(team, 'BAT');

  const balls = Array.isArray(innings.balls) ? innings.balls : [];
  const scoringBalls = balls.filter(
    (b) => b.runsOffBat > 0 || b.isBoundary4 || b.isBoundary6 || b.isWicket
  );

  let count1 = 0;
  let count2 = 0;
  let count3 = 0;
  let count4 = 0;
  let count6 = 0;
  let countW = 0;
  const zoneRuns = Array(8).fill(0) as number[];

  for (const b of scoringBalls) {
    if (b.isWicket) countW += 1;
    else if (b.isBoundary6) count6 += 1;
    else if (b.isBoundary4) count4 += 1;
    else if (b.runsOffBat === 3) count3 += 1;
    else if (b.runsOffBat === 2) count2 += 1;
    else if (b.runsOffBat === 1) count1 += 1;

    if (b.runsOffBat > 0) {
      const ang = ((Number(b.wagonAngle) || 0) % 360 + 360) % 360;
      const idx = Math.floor(ang / 45) % 8;
      zoneRuns[idx] += b.runsOffBat;
    }
  }

  const CX = 310;
  const CY = 310;
  const R = 264;

  const legend = [
    { label: '1s', value: count1, color: '#FFFFFF' },
    { label: '2s', value: count2, color: '#38BDF8' },
    { label: '3s', value: count3, color: '#FB923C' },
    { label: '4s', value: count4, color: '#FFD600' },
    { label: '6s', value: count6, color: '#E879F9' },
    { label: 'WKTS', value: countW, color: '#FF3B5C' },
  ];

  return (
    <Wc16x9CardShell
      t1Code={teamCode(team1, 'T1')}
      t2Code={teamCode(team2, 'T2')}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      rightLogoTeam={team}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: showZoneTotals ? 'RUNS WHEEL' : 'WAGONWHEEL', active: true },
        { label: 'RUNS MAP' },
        { label: 'COMPARISON' },
      ]}
      footer={
        <div
          style={{
            height: 98,
            background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
            borderTop: '2px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 44px',
            color: '#FFFFFF',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: '0.05em', color: '#22E3FF' }}>
            {title.toUpperCase()}
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 26 }}>
            <span style={{ fontSize: 26, fontWeight: 600, opacity: 0.9 }}>
              {formatOvers(innings.legalBalls)} OVERS
            </span>
            <span style={{ fontSize: 52, fontWeight: 900, color: '#57FF00' }}>
              {batCode} {innings.runs}-{innings.wickets}
            </span>
          </div>
        </div>
      }
    >
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 72,
          padding: '20px 56px',
        }}
      >
        {/* Oval Ground + Rays */}
        <svg width="620" height="620" viewBox="0 0 620 620" style={{ flexShrink: 0 }}>
          <defs>
            <radialGradient id="wcFieldGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0E5C45" />
              <stop offset="58%" stopColor="#083F4B" />
              <stop offset="100%" stopColor="#0A1B4E" />
            </radialGradient>
          </defs>
          {/* Outer Ground */}
          <circle
            cx={CX}
            cy={CY}
            r={R}
            fill="url(#wcFieldGrad)"
            stroke="#22E3FF"
            strokeWidth="4"
          />
          {/* Sector Spokes */}
          {Array.from({ length: 8 }).map((_, idx) => {
            const rad = (idx * 45 - 90) * (Math.PI / 180);
            return (
              <line
                key={`sp-${idx}`}
                x1={CX}
                y1={CY}
                x2={CX + Math.cos(rad) * R}
                y2={CY + Math.sin(rad) * R}
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="1.5"
              />
            );
          })}
          {/* 30-yard Circle */}
          <circle
            cx={CX}
            cy={CY}
            r={R * 0.48}
            fill="none"
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="2"
            strokeDasharray="10 8"
          />
          {/* Pitch */}
          <rect
            x={CX - 14}
            y={CY - 44}
            width="28"
            height="88"
            rx="4"
            fill="#C9AD7F"
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="1.5"
          />
          {/* Shot Rays */}
          {scoringBalls.map((b, idx) => {
            const angDeg = Number(b.wagonAngle) || (idx * 47) % 360;
            const dist = Math.min(0.96, Math.max(0.24, Number(b.wagonDistance) || 0.7));
            const rad = (angDeg - 90) * (Math.PI / 180);
            const ex = CX + Math.cos(rad) * (R - 10) * dist;
            const ey = CY + Math.sin(rad) * (R - 10) * dist;
            const col = getShotColor(b);
            return (
              <g key={b.id || idx}>
                <line
                  x1={CX}
                  y1={CY}
                  x2={ex}
                  y2={ey}
                  stroke={col}
                  strokeWidth={b.isBoundary6 ? 5 : b.isBoundary4 ? 4 : 2.8}
                  strokeLinecap="round"
                  opacity={0.92}
                />
                <circle cx={ex} cy={ey} r={b.isBoundary6 || b.isBoundary4 || b.isWicket ? 6 : 4} fill={col} />
              </g>
            );
          })}
          {/* Zone Run Badges for Runs Wagonwheel */}
          {showZoneTotals &&
            zoneRuns.map((runs, idx) => {
              const rad = (idx * 45 + 22.5 - 90) * (Math.PI / 180);
              const bx = CX + Math.cos(rad) * (R * 0.78);
              const by = CY + Math.sin(rad) * (R * 0.78);
              return (
                <g key={`zn-${idx}`}>
                  <circle
                    cx={bx}
                    cy={by}
                    r="26"
                    fill="rgba(10, 14, 54, 0.88)"
                    stroke={runs > 0 ? '#57FF00' : 'rgba(255,255,255,0.28)'}
                    strokeWidth="2.5"
                  />
                  <text
                    x={bx}
                    y={by + 8}
                    textAnchor="middle"
                    fill={runs > 0 ? '#FFFFFF' : 'rgba(255,255,255,0.5)'}
                    fontSize="22"
                    fontWeight="900"
                  >
                    {runs}
                  </text>
                </g>
              );
            })}
        </svg>

        {/* Right Side Legend & Breakdown Panel */}
        <div
          style={{
            width: 560,
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 4 }}>
            <TransparentTeamLogo team={team} showTeamLogo={showTeamLogo} width={104} height={72} alt={batCode} />
            <div>
              <div style={{ fontSize: 38, fontWeight: 900, color: '#FFFFFF', lineHeight: 1.05 }}>
                {(team?.name || batCode).toUpperCase()}
              </div>
              <div style={{ fontSize: 22, fontWeight: 600, color: '#22E3FF', letterSpacing: '0.05em' }}>
                {scoringBalls.length} SCORING / WICKET SHOTS
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 16,
            }}
          >
            {legend.map((item) => (
              <div
                key={item.label}
                style={{
                  height: 84,
                  borderRadius: 14,
                  background: 'rgba(18, 22, 92, 0.65)',
                  border: `1.5px solid ${item.color}66`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 26px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: item.color,
                      boxShadow: `0 0 12px ${item.color}`,
                    }}
                  />
                  <span style={{ fontSize: 24, fontWeight: 700, color: 'rgba(255,255,255,0.88)' }}>
                    {item.label}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 38,
                    fontWeight: 900,
                    color: item.color,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Wc16x9CardShell>
  );
});

/* -------------------------------------------------------------------------- */
/* 6. RUNS MAP (Over-by-over vertical glowing bar chart)                      */
/* -------------------------------------------------------------------------- */

export interface Wc16x9RunsMapOverlayProps {
  title: string;
  match: CricketMatch;
  innings: InningsState;
  team?: Team;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

export const Wc16x9RunsMapOverlay = memo(function Wc16x9RunsMapOverlay({
  title,
  match,
  innings,
  team,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9RunsMapOverlayProps) {
  const team1 = teamMap.get(match.team1Id) || team;
  const team2 = teamMap.get(match.team2Id);
  const batCode = teamCode(team, 'BAT');
  const overs = computeOversBreakdown(innings);
  const maxRuns = Math.max(12, ...overs.map((o) => o.runsInOver));
  const fours = (innings.balls || []).filter((b) => b.isBoundary4).length;
  const sixes = (innings.balls || []).filter((b) => b.isBoundary6).length;
  const extrasTotal = getExtrasTotal(innings);

  const summaryStats = [
    { label: 'RUNS', value: innings.runs, color: '#57FF00' },
    { label: 'WICKETS', value: innings.wickets, color: '#FF3B5C' },
    { label: 'CRR', value: calcRunRate(innings.runs, innings.legalBalls), color: '#22E3FF' },
    { label: 'FOURS', value: fours, color: '#FFD600' },
    { label: 'SIXES', value: sixes, color: '#E879F9' },
    { label: 'EXTRAS', value: extrasTotal, color: '#FFFFFF' },
  ];

  const chartW = 1480;
  const chartH = 420;
  const padL = 64;
  const padR = 30;
  const padT = 56;
  const padB = 56;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const slotCount = Math.max(overs.length, Math.min(match.oversPerInnings || 6, 12));
  const barGap = slotCount > 12 ? 8 : 16;
  const barW = Math.min(72, Math.max(20, (innerW - barGap * (slotCount - 1)) / slotCount));

  return (
    <Wc16x9CardShell
      t1Code={teamCode(team1, 'T1')}
      t2Code={teamCode(team2, 'T2')}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      rightLogoTeam={team}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: 'WAGONWHEEL' },
        { label: 'RUNS MAP', active: true },
        { label: 'COMPARISON' },
      ]}
      footer={
        <div
          style={{
            height: 98,
            background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
            borderTop: '2px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 44px',
            color: '#FFFFFF',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: '0.05em', color: '#22E3FF' }}>
            {title.toUpperCase()}
          </span>
          <span style={{ fontSize: 50, fontWeight: 900, color: '#57FF00' }}>
            {batCode} {innings.runs}-{innings.wickets} ({formatOvers(innings.legalBalls)})
          </span>
        </div>
      }
    >
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '28px 56px 26px 56px',
        }}
      >
        {/* Top Summary Stat Boxes */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 18 }}>
          {summaryStats.map((st) => (
            <div
              key={st.label}
              style={{
                height: 102,
                borderRadius: 14,
                background: 'rgba(18, 22, 92, 0.65)',
                border: '1.5px solid rgba(255,255,255,0.18)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
              }}
            >
              <span style={{ fontSize: 17, fontWeight: 700, letterSpacing: '0.08em', color: 'rgba(255,255,255,0.7)' }}>
                {st.label}
              </span>
              <span style={{ fontSize: 40, fontWeight: 900, color: st.color, fontVariantNumeric: 'tabular-nums' }}>
                {st.value}
              </span>
            </div>
          ))}
        </div>

        {/* Over-by-Over Glowing Bar Chart */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 18,
            background: 'rgba(8, 12, 52, 0.5)',
            borderRadius: 16,
            border: '1.5px solid rgba(255,255,255,0.16)',
            padding: '16px 20px',
          }}
        >
          {overs.length === 0 ? (
            <span style={{ fontSize: 30, fontWeight: 700, color: 'rgba(255,255,255,0.58)' }}>
              NO OVERS RECORDED YET
            </span>
          ) : (
            <svg width={chartW} height={chartH} viewBox={`0 0 ${chartW} ${chartH}`}>
              <defs>
                <linearGradient id="wcRunsBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22E3FF" />
                  <stop offset="55%" stopColor="#0080FF" />
                  <stop offset="100%" stopColor="#7C3AED" />
                </linearGradient>
              </defs>
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padT + innerH * (1 - t);
                return (
                  <g key={`gl-${t}`}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="rgba(255,255,255,0.14)"
                      strokeWidth="1.5"
                    />
                    <text
                      x={padL - 14}
                      y={y + 6}
                      textAnchor="end"
                      fill="rgba(255,255,255,0.65)"
                      fontSize="18"
                      fontWeight="600"
                    >
                      {Math.round(maxRuns * t)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {overs.map((ov, idx) => {
                const totalBarsW = overs.length * barW + (overs.length - 1) * barGap;
                const startX = padL + (innerW - totalBarsW) / 2;
                const x = startX + idx * (barW + barGap);
                const h = Math.max(8, (ov.runsInOver / maxRuns) * innerH);
                const y = padT + innerH - h;
                return (
                  <g key={`ov-${ov.overNumber}`}>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={h}
                      rx="7"
                      fill="url(#wcRunsBarGrad)"
                      stroke="rgba(255,255,255,0.35)"
                      strokeWidth="1.5"
                    />
                    <text
                      x={x + barW / 2}
                      y={y - 12}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="22"
                      fontWeight="900"
                    >
                      {ov.runsInOver}
                    </text>
                    {/* Wicket dots above bar */}
                    {Array.from({ length: ov.wicketsInOver }).map((_, wi) => (
                      <circle
                        key={`wk-${ov.overNumber}-${wi}`}
                        cx={x + barW / 2 + (wi - (ov.wicketsInOver - 1) / 2) * 18}
                        cy={y - 42}
                        r="7.5"
                        fill="#FF3B5C"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                    ))}
                    <text
                      x={x + barW / 2}
                      y={chartH - 16}
                      textAnchor="middle"
                      fill="#22E3FF"
                      fontSize="20"
                      fontWeight="800"
                    >
                      {ov.overNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>
    </Wc16x9CardShell>
  );
});

/* -------------------------------------------------------------------------- */
/* 7. PLAYER POSITION                                                         */
/* -------------------------------------------------------------------------- */

export interface Wc16x9PlayerPositionOverlayProps {
  match: CricketMatch;
  innings: InningsState;
  bowlTeam?: Team;
  batTeam?: Team;
  fieldPositions: FieldPositionSpot[];
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

export const Wc16x9PlayerPositionOverlay = memo(function Wc16x9PlayerPositionOverlay({
  match,
  innings,
  bowlTeam,
  batTeam,
  fieldPositions,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9PlayerPositionOverlayProps) {
  const team1 = teamMap.get(match.team1Id) || batTeam;
  const team2 = teamMap.get(match.team2Id) || bowlTeam;

  const striker = batTeam?.players?.find((p) => p.id === innings.strikerId);
  const bowler = bowlTeam?.players?.find((p) => p.id === innings.bowlerId);

  const CX = 310;
  const CY = 310;
  const R = 264;

  const spots = Array.isArray(fieldPositions) ? fieldPositions : [];

  return (
    <Wc16x9CardShell
      t1Code={teamCode(team1, 'T1')}
      t2Code={teamCode(team2, 'T2')}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      rightLogoTeam={bowlTeam}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: 'WAGONWHEEL' },
        { label: 'FIELD MAP', active: true },
        { label: 'COMPARISON' },
      ]}
      footer={
        <div
          style={{
            height: 92,
            background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
            borderTop: '2px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 44px',
            color: '#FFFFFF',
          }}
        >
          <span style={{ fontSize: 28, fontWeight: 800, color: '#22E3FF', letterSpacing: '0.05em' }}>
            FIELDING POSITIONS — {(bowlTeam?.name || teamCode(bowlTeam, 'BOWL')).toUpperCase()}
          </span>
          <span style={{ fontSize: 26, fontWeight: 700 }}>
            {spots.length} FIELDERS SET
          </span>
        </div>
      }
    >
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 72,
          padding: '16px 56px',
        }}
      >
        <svg width="620" height="620" viewBox="0 0 620 620" style={{ flexShrink: 0 }}>
          <defs>
            <radialGradient id="wcPosFieldGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0E5C45" />
              <stop offset="60%" stopColor="#083F4B" />
              <stop offset="100%" stopColor="#0A1B4E" />
            </radialGradient>
          </defs>
          <circle cx={CX} cy={CY} r={R} fill="url(#wcPosFieldGrad)" stroke="#22E3FF" strokeWidth="4" />
          <circle
            cx={CX}
            cy={CY}
            r={R * 0.48}
            fill="none"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="2.5"
            strokeDasharray="10 8"
          />
          <rect
            x={CX - 14}
            y={CY - 44}
            width="28"
            height="88"
            rx="4"
            fill="#C9AD7F"
            stroke="rgba(255,255,255,0.8)"
            strokeWidth="1.5"
          />
          {/* Striker & Bowler markers */}
          <circle cx={CX} cy={CY - 32} r="7" fill="#57FF00" stroke="#061B44" strokeWidth="2" />
          <circle cx={CX} cy={CY + 34} r="7" fill="#E879F9" stroke="#061B44" strokeWidth="2" />

          {/* Fielders */}
          {spots.map((spot) => {
            const nx = (Number(spot.x) - 50) / 50;
            const ny = (Number(spot.y) - 50) / 50;
            const len = Math.hypot(nx, ny);
            const clampedScale = len > 0.9 ? 0.9 / len : 1;
            const px = CX + nx * clampedScale * (R - 18);
            const py = CY + ny * clampedScale * (R - 18);
            return (
              <g key={spot.id}>
                <circle
                  cx={px}
                  cy={py}
                  r="13"
                  fill="#FFD600"
                  stroke="#0A1B4E"
                  strokeWidth="3"
                  style={{ filter: 'drop-shadow(0 0 8px rgba(255,214,0,0.65))' }}
                />
                {spot.label && (
                  <text
                    x={px}
                    y={py + 28}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="13"
                    fontWeight="800"
                    style={{ textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}
                  >
                    {spot.label.toUpperCase()}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Right Info Panel */}
        <div style={{ width: 520, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <TransparentTeamLogo
              team={bowlTeam}
              showTeamLogo={showTeamLogo}
              width={108}
              height={74}
              alt={teamCode(bowlTeam)}
            />
            <div>
              <div style={{ fontSize: 36, fontWeight: 900, color: '#FFFFFF' }}>
                {(bowlTeam?.name || teamCode(bowlTeam, 'BOWL')).toUpperCase()}
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#FFD600', letterSpacing: '0.06em' }}>
                FIELD SETTING
              </div>
            </div>
          </div>

          <div
            style={{
              borderRadius: 14,
              background: 'rgba(18, 22, 92, 0.65)',
              border: '1.5px solid rgba(87, 255, 0, 0.45)',
              padding: '22px 26px',
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 700, color: '#57FF00', letterSpacing: '0.08em' }}>
              ON STRIKE
            </div>
            <div style={{ fontSize: 32, fontWeight: 900, color: '#FFFFFF', marginTop: 4 }}>
              {(striker?.name || 'STRIKER').toUpperCase()}
            </div>
          </div>

          <div
            style={{
              borderRadius: 14,
              background: 'rgba(18, 22, 92, 0.65)',
              border: '1.5px solid rgba(232, 121, 249, 0.45)',
              padding: '22px 26px',
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 700, color: '#E879F9', letterSpacing: '0.08em' }}>
              BOWLER
            </div>
            <div style={{ fontSize: 32, fontWeight: 900, color: '#FFFFFF', marginTop: 4 }}>
              {(bowler?.name || 'BOWLER').toUpperCase()}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {spots.slice(0, 9).map((s) => (
              <span
                key={s.id}
                style={{
                  padding: '6px 14px',
                  borderRadius: 8,
                  background: 'rgba(34,227,255,0.14)',
                  border: '1px solid rgba(34,227,255,0.35)',
                  fontSize: 16,
                  fontWeight: 700,
                  color: '#FFFFFF',
                }}
              >
                {s.label.toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Wc16x9CardShell>
  );
});

/* -------------------------------------------------------------------------- */
/* 8. MATCH COMPARISON (Worm line graph + side-by-side stats)                 */
/* -------------------------------------------------------------------------- */

export interface Wc16x9MatchComparisonOverlayProps {
  match: CricketMatch;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

export const Wc16x9MatchComparisonOverlay = memo(function Wc16x9MatchComparisonOverlay({
  match,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
  showTeamLogo = true,
}: Wc16x9MatchComparisonOverlayProps) {
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const t1 = teamMap.get(inn1.battingTeamId) || teamMap.get(match.team1Id);
  const t2 = teamMap.get(inn2?.battingTeamId || match.team2Id) || teamMap.get(match.team2Id);
  const t1Code = teamCode(t1, 'T1');
  const t2Code = teamCode(t2, 'T2');

  const ov1 = computeOversBreakdown(inn1);
  const ov2 = inn2 ? computeOversBreakdown(inn2) : [];
  const maxOv = Math.max(1, ov1.length, ov2.length, match.oversPerInnings || 6);
  const maxCum = Math.max(20, inn1.runs, inn2?.runs ?? 0);

  const f1 = (inn1.balls || []).filter((b) => b.isBoundary4).length;
  const f2 = (inn2?.balls || []).filter((b) => b.isBoundary4).length;
  const s1 = (inn1.balls || []).filter((b) => b.isBoundary6).length;
  const s2 = (inn2?.balls || []).filter((b) => b.isBoundary6).length;

  const compRows = [
    { label: 'RUNS', v1: inn1.runs, v2: inn2?.runs ?? 0 },
    { label: 'WICKETS', v1: inn1.wickets, v2: inn2?.wickets ?? 0 },
    {
      label: 'RUN RATE',
      v1: calcRunRate(inn1.runs, inn1.legalBalls),
      v2: inn2 ? calcRunRate(inn2.runs, inn2.legalBalls) : '0.00',
    },
    { label: 'FOURS', v1: f1, v2: f2 },
    { label: 'SIXES', v1: s1, v2: s2 },
    { label: 'EXTRAS', v1: getExtrasTotal(inn1), v2: inn2 ? getExtrasTotal(inn2) : 0 },
  ];

  const svgW = 860;
  const svgH = 440;
  const pL = 62;
  const pR = 26;
  const pT = 36;
  const pB = 50;
  const iW = svgW - pL - pR;
  const iH = svgH - pT - pB;

  const toPt = (ovNum: number, runs: number) => ({
    x: pL + (ovNum / maxOv) * iW,
    y: pT + iH - (runs / maxCum) * iH,
  });

  const line1Pts = [`${pL},${pT + iH}`, ...ov1.map((o) => {
    const p = toPt(o.overNumber, o.cumulativeRuns);
    return `${p.x},${p.y}`;
  })].join(' ');
  const line2Pts = [`${pL},${pT + iH}`, ...ov2.map((o) => {
    const p = toPt(o.overNumber, o.cumulativeRuns);
    return `${p.x},${p.y}`;
  })].join(' ');

  return (
    <Wc16x9CardShell
      t1Code={t1Code}
      t2Code={t2Code}
      channelTitle={channelTitle}
      headerTitle={buildHeaderTitle(tournament, match, channelTitle)}
      showTeamLogo={showTeamLogo}
      tabs={[
        { label: 'BATTING' },
        { label: 'BOWLING' },
        { label: 'COMPARISON', active: true },
        { label: 'SUMMARY' },
      ]}
      footer={
        <div
          style={{
            height: 90,
            background: 'linear-gradient(90deg, #1E135A 0%, #093C62 46%, #042E5E 100%)',
            borderTop: '2px solid rgba(255,255,255,0.22)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 54,
            color: '#FFFFFF',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span style={{ fontSize: 32, fontWeight: 900, color: '#22E3FF' }}>
            {t1Code}: {inn1.runs}-{inn1.wickets} ({formatOvers(inn1.legalBalls)})
          </span>
          <span style={{ fontSize: 28, fontWeight: 700, opacity: 0.6 }}>VS</span>
          <span style={{ fontSize: 32, fontWeight: 900, color: '#FFD600' }}>
            {t2Code}: {inn2?.runs ?? 0}-{inn2?.wickets ?? 0} ({formatOvers(inn2?.legalBalls ?? 0)})
          </span>
        </div>
      }
    >
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 36,
          padding: '28px 44px',
        }}
      >
        {/* Left: Worm Line Chart */}
        <div
          style={{
            flex: 1.35,
            height: '100%',
            background: 'rgba(8, 12, 52, 0.56)',
            borderRadius: 18,
            border: '1.5px solid rgba(255,255,255,0.18)',
            display: 'flex',
            flexDirection: 'column',
            padding: '18px 20px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, padding: '0 12px' }}>
            <span style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', letterSpacing: '0.05em' }}>
              RUN PROGRESSION (WORM)
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 800, color: '#22E3FF' }}>
                <span style={{ width: 16, height: 5, borderRadius: 3, background: '#22E3FF' }} />
                {t1Code}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 18, fontWeight: 800, color: '#FFD600' }}>
                <span style={{ width: 16, height: 5, borderRadius: 3, background: '#FFD600' }} />
                {t2Code}
              </span>
            </div>
          </div>

          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} style={{ maxWidth: '100%', maxHeight: '100%' }}>
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = pT + iH * (1 - t);
                return (
                  <g key={`cg-${t}`}>
                    <line x1={pL} y1={y} x2={svgW - pR} y2={y} stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />
                    <text x={pL - 12} y={y + 6} textAnchor="end" fill="rgba(255,255,255,0.65)" fontSize="18" fontWeight="600">
                      {Math.round(maxCum * t)}
                    </text>
                  </g>
                );
              })}

              {ov1.length > 0 && (
                <>
                  <polyline
                    fill="none"
                    stroke="#22E3FF"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={line1Pts}
                  />
                  {ov1.map((o) => {
                    const p = toPt(o.overNumber, o.cumulativeRuns);
                    return o.wicketsInOver > 0 ? (
                      <circle key={`w1-${o.overNumber}`} cx={p.x} cy={p.y} r="8" fill="#FF3B5C" stroke="#FFFFFF" strokeWidth="2.5" />
                    ) : null;
                  })}
                </>
              )}

              {ov2.length > 0 && (
                <>
                  <polyline
                    fill="none"
                    stroke="#FFD600"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={line2Pts}
                  />
                  {ov2.map((o) => {
                    const p = toPt(o.overNumber, o.cumulativeRuns);
                    return o.wicketsInOver > 0 ? (
                      <circle key={`w2-${o.overNumber}`} cx={p.x} cy={p.y} r="8" fill="#FF3B5C" stroke="#FFD600" strokeWidth="2.5" />
                    ) : null;
                  })}
                </>
              )}

              {Array.from({ length: maxOv }).map((_, i) => {
                const ov = i + 1;
                if (maxOv > 12 && ov % 2 !== 0 && ov !== maxOv) return null;
                const x = pL + (ov / maxOv) * iW;
                return (
                  <text key={`ox-${ov}`} x={x} y={svgH - 14} textAnchor="middle" fill="rgba(255,255,255,0.72)" fontSize="18" fontWeight="700">
                    {ov}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right: Side-by-Side Stat Comparison */}
        <div
          style={{
            flex: 1,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Team Logos Row */}
          <div
            style={{
              height: 86,
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'center',
              gap: 16,
              padding: '0 22px',
              background: 'rgba(18, 22, 92, 0.56)',
              borderRadius: 14,
              border: '1.5px solid rgba(255,255,255,0.18)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <TransparentTeamLogo team={t1} showTeamLogo={showTeamLogo} width={76} height={54} alt={t1Code} />
              <span style={{ fontSize: 30, fontWeight: 900, color: '#22E3FF' }}>{t1Code}</span>
            </div>
            <span style={{ fontSize: 18, fontWeight: 800, color: 'rgba(255,255,255,0.55)' }}>STAT</span>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 14 }}>
              <span style={{ fontSize: 30, fontWeight: 900, color: '#FFD600' }}>{t2Code}</span>
              <TransparentTeamLogo team={t2} showTeamLogo={showTeamLogo} width={76} height={54} alt={t2Code} />
            </div>
          </div>

          {compRows.map((row, idx) => (
            <div
              key={row.label}
              style={{
                height: 76,
                display: 'grid',
                gridTemplateColumns: '1fr 160px 1fr',
                alignItems: 'center',
                padding: '0 26px',
                borderRadius: 12,
                background: idx % 2 === 0 ? 'rgba(54, 46, 128, 0.48)' : 'rgba(18, 22, 92, 0.52)',
                border: '1px solid rgba(255,255,255,0.14)',
                fontVariantNumeric: 'tabular-nums',
                animation: `wc16x9StatsRowCascade 340ms cubic-bezier(0.22, 1, 0.36, 1) ${180 + idx * 45}ms both`,
              }}
            >
              <span style={{ fontSize: 36, fontWeight: 900, color: '#22E3FF' }}>{row.v1}</span>
              <span
                style={{
                  textAlign: 'center',
                  fontSize: 18,
                  fontWeight: 800,
                  color: 'rgba(255,255,255,0.8)',
                  letterSpacing: '0.07em',
                }}
              >
                {row.label}
              </span>
              <span style={{ textAlign: 'right', fontSize: 36, fontWeight: 900, color: '#FFD600' }}>
                {row.v2}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Wc16x9CardShell>
  );
});
