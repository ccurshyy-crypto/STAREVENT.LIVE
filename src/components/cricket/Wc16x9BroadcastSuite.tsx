import { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  calcRunRate,
  computeBattingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type {
  CricketMatch,
  InningsState,
  Team,
  Tournament,
} from '../../types/cricketSuite';

const STAGE_W = 1920;
const STAGE_H = 1080;
const WCV_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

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

/* ============================================================================
 * 1. LAST WICKET CARD (video 01:10-01:16)
 * ============================================================================ */
export interface Wc16x9LastWicketCardProps {
  batterName: string;
  dismissalText: string;
  runs: number;
  balls: number;
  fours?: number;
  sixes?: number;
  strikeRate?: string;
  team?: Team;
  showTeamLogo?: boolean;
}

export const Wc16x9LastWicketCard = memo(function Wc16x9LastWicketCard({
  batterName,
  dismissalText,
  runs,
  balls,
  fours,
  sixes,
  strikeRate,
}: Wc16x9LastWicketCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);
  const computedSr =
    strikeRate || (balls > 0 ? ((runs / balls) * 100).toFixed(2) : '0.00');

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-end justify-start overflow-hidden"
      style={{ zIndex: 26 }}
    >
      <div
        className="relative shrink-0"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'left bottom',
          fontFamily: WCV_FONT,
        }}
      >
        <div
          className="wcv-anim-slide-l absolute overflow-hidden shadow-2xl flex items-stretch"
          style={{
            left: 48,
            bottom: 122,
            width: 780,
            height: 126,
            background: 'linear-gradient(180deg, #373E4A 0%, #141820 52%, #05070B 100%)',
            border: '2px solid rgba(255,255,255,0.68)',
            borderRadius: 2,
          }}
        >
      {/* Left Info Block */}
      <div className="flex-1 min-w-0 flex flex-col justify-center px-6 py-2">
        <div
          style={{
            fontSize: 38,
            fontWeight: 900,
            color: '#FFFFFF',
            textTransform: 'uppercase',
            lineHeight: 1.05,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {batterName || 'BATTER'}
        </div>
        <div
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: 'rgba(255,255,255,0.88)',
            textTransform: 'uppercase',
            lineHeight: 1.15,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            marginTop: 2,
          }}
        >
          {dismissalText || 'OUT'}
        </div>
        <div
          className="tabular-nums flex items-center gap-6 mt-1.5"
          style={{
            fontSize: 19,
            fontWeight: 800,
            color: '#E2E8F0',
            letterSpacing: '0.04em',
            whiteSpace: 'nowrap',
          }}
        >
          <span>{`4S : ${fours ?? 0}`}</span>
          <span>{`6S : ${sixes ?? 0}`}</span>
          <span>{`STRIKE RATE : ${computedSr}`}</span>
        </div>
      </div>

      {/* Right Vibrant Yellow Runs/Balls Block */}
      <div
        className="shrink-0 flex flex-col items-center justify-center px-8"
        style={{
          minWidth: 168,
          background: 'linear-gradient(180deg, #FFF033 0%, #E5C808 100%)',
          color: '#0A0E17',
          borderLeft: '2px solid rgba(255,255,255,0.55)',
        }}
      >
        <span className="tabular-nums" style={{ fontSize: 64, fontWeight: 900, lineHeight: 0.92 }}>
          {runs}
        </span>
        <span className="tabular-nums mt-1" style={{ fontSize: 21, fontWeight: 900, letterSpacing: '0.05em' }}>
          {`BALLS  ${balls}`}
        </span>
      </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 2. LAST BOWLER CARD (video 01:18-01:24)
 * ============================================================================ */
export interface Wc16x9LastBowlerCardProps {
  bowlerName: string;
  subtitleText?: string;
  figures: string;
  overs: string;
  maidens?: number;
  dots?: number;
  runs?: number;
  wickets?: number;
  economy?: string;
  team?: Team;
  showTeamLogo?: boolean;
}

export const Wc16x9LastBowlerCard = memo(function Wc16x9LastBowlerCard({
  bowlerName,
  figures,
  overs,
  maidens,
  dots,
  runs,
  wickets,
  economy,
  team,
}: Wc16x9LastBowlerCardProps) {
  const parts = String(figures || '0-0').split(/[-/]/);
  const parsedWkts = wickets ?? (Number(parts[0]) || 0);
  const parsedRuns = runs ?? (Number(parts[1]) || 0);
  const ovParts = String(overs || '0.0').split('.');
  const totalOvers = (Number(ovParts[0]) || 0) + (Number(ovParts[1]) || 0) / 6;
  const computedEcon = economy || (totalOvers > 0 ? (parsedRuns / totalOvers).toFixed(2) : '0.00');
  const teamLabel = (team?.name || team?.shortName || '').toUpperCase();

  const cols = [
    { label: 'OVERS', val: overs || '0.0' },
    { label: 'MAIDEN', val: maidens ?? 0 },
    { label: 'DOTS', val: dots ?? 0 },
    { label: 'RUNS', val: parsedRuns },
    { label: 'WICKETS', val: parsedWkts },
    { label: 'ECONOMY', val: computedEcon },
  ];

  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-end justify-start overflow-hidden"
      style={{ zIndex: 26 }}
    >
      <div
        className="relative shrink-0"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'left bottom',
          fontFamily: WCV_FONT,
        }}
      >
        <div
          className="wcv-anim-slide-l absolute overflow-hidden shadow-2xl"
          style={{
            left: 48,
            bottom: 122,
            width: 820,
            border: '2px solid rgba(255,255,255,0.68)',
            borderRadius: 2,
          }}
        >
      {/* Top Dark Chrome Bowler Header */}
      <div
        className="flex items-center justify-between px-6 py-2.5"
        style={{
          background: 'linear-gradient(180deg, #373E4A 0%, #141820 60%, #05070B 100%)',
        }}
      >
        <div className="flex items-baseline gap-4 min-w-0">
          <span
            style={{
              fontSize: 36,
              fontWeight: 900,
              color: '#FFFFFF',
              textTransform: 'uppercase',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {bowlerName || 'BOWLER'}
          </span>
          {teamLabel && (
            <span
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: 'rgba(255,255,255,0.78)',
                whiteSpace: 'nowrap',
              }}
            >
              {teamLabel}
            </span>
          )}
        </div>
        <span
          className="tabular-nums shrink-0 pl-4"
          style={{ fontSize: 42, fontWeight: 900, color: '#FFFFFF', lineHeight: 1 }}
        >
          {`${parsedWkts}-${parsedRuns}`}
        </span>
      </div>

      {/* Bottom Vibrant Hot-Pink Stats Strip */}
      <div
        className="grid grid-cols-6 py-2.5 px-3"
        style={{
          background: 'linear-gradient(180deg, #F43F98 0%, #DC1178 100%)',
          borderTop: '2px solid rgba(255,255,255,0.45)',
        }}
      >
        {cols.map((c) => (
          <div key={c.label} className="flex flex-col items-center justify-center text-center">
            <span
              style={{
                fontSize: 15,
                fontWeight: 800,
                color: 'rgba(255,255,255,0.94)',
                letterSpacing: '0.05em',
              }}
            >
              {c.label}
            </span>
            <span
              className="tabular-nums"
              style={{ fontSize: 30, fontWeight: 900, color: '#0A0E17', lineHeight: 1.08 }}
            >
              {c.val}
            </span>
          </div>
        ))}
      </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 3. FULL BATTING CARD OVERLAY (video 01:29-01:31 & 01:41)
 * ============================================================================ */
export interface Wc16x9BattingCardOverlayProps {
  match: CricketMatch;
  innings: InningsState;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

export const Wc16x9BattingCardOverlay = memo(function Wc16x9BattingCardOverlay({
  match,
  innings,
  tournament,
  teamMap,
  channelTitle = 'STAR EVENT LIVE',
}: Wc16x9BattingCardOverlayProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

  const batTeam = teamMap.get(innings.battingTeamId) ?? teamMap.get(match.team1Id);
  const isSecondInn = match.innings[1]?.battingTeamId === innings.battingTeamId && match.innings[1] === innings;
  const rows = computeBattingCard(innings, batTeam).slice(0, 10);
  const extrasTotal = getExtrasTotal(innings);
  const oversStr = formatOvers(innings.legalBalls);
  const rr = calcRunRate(innings.runs, innings.legalBalls);

  const rowBg = isSecondInn
    ? 'linear-gradient(90deg, #F43F98 0%, #EC1582 50%, #C8106C 100%)'
    : 'linear-gradient(90deg, #FFF033 0%, #F5EC14 55%, #DEC40A 100%)';
  const rowText = isSecondInn ? '#FFFFFF' : '#0A0E17';

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-center justify-center overflow-hidden"
    >
      <div
        className="shrink-0 relative flex flex-col items-center justify-center"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: WCV_FONT,
        }}
      >
        <div
          className="wcv-anim-card-zoom relative flex flex-col overflow-hidden shadow-2xl"
          style={{
            width: 1460,
            padding: '28px 46px 32px',
            background: 'rgba(226, 232, 240, 0.22)',
            border: '2px solid rgba(255,255,255,0.6)',
            boxShadow: '0 24px 68px rgba(0,0,0,0.82)',
            backdropFilter: 'blur(8px)',
          }}
        >
          {/* Dark Chrome Header */}
          <div
            className="flex flex-col items-center justify-center py-4 px-8 mb-4 shadow-xl"
            style={{
              background: 'linear-gradient(180deg, #373E4A 0%, #10141B 60%, #05070B 100%)',
              border: '2px solid rgba(255,255,255,0.45)',
            }}
          >
            <span style={{ fontSize: 48, fontWeight: 900, color: '#FFFFFF', letterSpacing: '0.03em', lineHeight: 1.05 }}>
              {(batTeam?.name || batTeam?.shortName || 'BATTING').toUpperCase()}
            </span>
            <span style={{ fontSize: 24, fontWeight: 700, color: 'rgba(255,255,255,0.88)', letterSpacing: '0.04em' }}>
              {(tournament?.name || channelTitle).toUpperCase()}
            </span>
          </div>

          {/* Batting Rows */}
          <div className="flex flex-col gap-1.5">
            {rows.map((r, idx) => (
              <div
                key={r.playerId || idx}
                className="wcv-anim-row flex items-center px-6"
                style={
                  {
                    height: 50,
                    background: rowBg,
                    color: rowText,
                    borderBottom: '1px solid rgba(255,255,255,0.35)',
                    '--wcv-delay': `${idx * 38}ms`,
                  } as React.CSSProperties
                }
              >
                <span
                  style={{
                    width: 440,
                    fontSize: 26,
                    fontWeight: 900,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {r.playerName}
                </span>
                <span
                  style={{
                    flex: 1,
                    fontSize: 22,
                    fontWeight: 700,
                    fontStyle: 'italic',
                    textAlign: 'center',
                    opacity: 0.92,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {r.isOut ? r.dismissalText || 'OUT' : 'Not Out'}
                </span>
                <div className="tabular-nums flex items-baseline justify-end gap-4 w-[140px] shrink-0">
                  <span style={{ fontSize: 32, fontWeight: 900 }}>
                    {r.isOut ? r.runs : `${r.runs}*`}
                  </span>
                  <span style={{ fontSize: 22, fontWeight: 700, opacity: 0.85, minWidth: 28, textAlign: 'right' }}>
                    {r.balls}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Footer Bar (Run Rate / Extras / Overs / Blue Score Box) */}
          <div
            className="flex items-stretch mt-4 shadow-xl"
            style={{
              height: 68,
              background: 'linear-gradient(180deg, #F8FAFC 0%, #CBD5E1 100%)',
              border: '2px solid rgba(255,255,255,0.72)',
              color: '#0A0E17',
            }}
          >
            <div className="flex-1 flex items-center justify-around px-6 tabular-nums">
              <span style={{ fontSize: 28, fontWeight: 900 }}>{`RUN RATE  ${rr}`}</span>
              <span style={{ fontSize: 28, fontWeight: 900 }}>{`EXTRAS  ${extrasTotal}`}</span>
              <span style={{ fontSize: 28, fontWeight: 900 }}>{`OVERS  ${oversStr}`}</span>
            </div>
            <div
              className="flex items-center justify-center px-12"
              style={{
                background: 'linear-gradient(180deg, #0D2DFF 0%, #06149C 100%)',
                color: '#FFFFFF',
                minWidth: 220,
              }}
            >
              <span className="tabular-nums" style={{ fontSize: 44, fontWeight: 900, lineHeight: 1 }}>
                {`${innings.runs}-${innings.wickets}`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 4. TOSS STRIP (video 00:16-00:18)
 * ============================================================================ */
export interface Wc16x9TossStripProps {
  tossWinnerTeam?: Team;
  opponentTeam?: Team;
  decision?: string;
  showTeamLogo?: boolean;
}

export const Wc16x9TossStrip = memo(function Wc16x9TossStrip({
  tossWinnerTeam,
  opponentTeam,
  decision = 'BAT',
}: Wc16x9TossStripProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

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

  const winName = (tossWinnerTeam?.name || tossWinnerTeam?.shortName || 'TEAM 1').toUpperCase();
  const oppName = (opponentTeam?.name || opponentTeam?.shortName || 'TEAM 2').toUpperCase();
  const decWord = decision.toUpperCase().includes('BOWL') || decision.toUpperCase().includes('FIELD') ? 'BOWL' : 'BAT';
  const tossLine = `${winName} WON THE TOSS AND CHOSE TO ${decWord}`;
  const tossLineSize = tossLine.length > 58 ? 21 : tossLine.length > 46 ? 24 : 27;

  return (
    <div
      ref={hostRef}
      className="w-full overflow-hidden pointer-events-none select-none"
      style={{ height: 126 * scale, fontFamily: WCV_FONT }}
    >
      <div
        style={{
          width: STAGE_W,
          height: 126,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <div
          className="wcv-anim-rise"
          style={{
            width: STAGE_W,
            height: 126,
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 10px 30px rgba(0,0,0,0.8)',
          }}
        >
          {/* Top Chrome Teams Bar */}
          <div
            className="flex items-center px-16"
            style={{
              height: 74,
              background: 'linear-gradient(180deg, #323947 0%, #0D1017 55%, #040507 100%)',
              borderTop: '3px solid #F5EC14',
            }}
          >
            <div className="flex-1 flex items-center justify-center min-w-0 px-4">
              <span
                style={{
                  fontSize: winName.length > 22 ? 28 : 34,
                  fontWeight: 900,
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {winName}
              </span>
            </div>
            <div
              className="wcv-anim-card-zoom flex items-center justify-center rounded-full shrink-0 mx-6"
              style={{
                width: 64,
                height: 64,
                background: 'radial-gradient(circle at 35% 30%, #FFFFFF 0%, #CBD5E1 100%)',
                border: '3px solid #090C12',
                boxShadow: '0 0 0 2px rgba(255,255,255,0.75)',
              }}
            >
              <span style={{ fontSize: 26, fontWeight: 900, color: '#090C12' }}>VS</span>
            </div>
            <div className="flex-1 flex items-center justify-center min-w-0 px-4">
              <span
                style={{
                  fontSize: oppName.length > 22 ? 28 : 34,
                  fontWeight: 900,
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {oppName}
              </span>
            </div>
          </div>

          {/* Bottom Toss Result Strip */}
          <div
            className="flex items-center justify-center px-10 overflow-hidden"
            style={{
              height: 52,
              background: 'linear-gradient(90deg, #040B4D 0%, #091BFF 50%, #040B4D 100%)',
              borderTop: '1px solid rgba(255,255,255,0.45)',
              borderBottom: '2px solid #EC1582',
            }}
          >
            <span
              style={{
                fontSize: tossLineSize,
                fontWeight: 900,
                color: '#FFE800',
                letterSpacing: '0.04em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '94%',
              }}
            >
              {tossLine}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
