import { memo, useLayoutEffect, useRef, useState } from 'react';
import {
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type { CricketMatch, InningsState, Team, Tournament } from '../../types/cricketSuite';

export interface Wc16x9MatchSummaryOverlayProps {
  match: CricketMatch;
  teamMap: Map<string, Team>;
  tournament?: Tournament;
  channelTitle?: string;
  showTeamLogo?: boolean;
}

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

function SummaryInningsBand({
  team,
  inn,
  batRows,
  bowlRows,
  delayBase = 0,
}: {
  team?: Team;
  inn: InningsState;
  batRows: ReturnType<typeof computeBattingCard>;
  bowlRows: ReturnType<typeof computeBowlingCard>;
  delayBase?: number;
}) {
  return (
    <div
      className="wcv-anim-row flex flex-col gap-2"
      style={{ '--wcv-delay': `${delayBase}ms` } as React.CSSProperties}
    >
      {/* Team Header Strip */}
      <div
        className="flex items-center justify-between px-6"
        style={{
          height: 58,
          background: 'linear-gradient(180deg, #373E4A 0%, #10141B 60%, #05070B 100%)',
          border: '1.5px solid rgba(255,255,255,0.45)',
        }}
      >
        <span
          style={{
            fontSize: 34,
            fontWeight: 900,
            color: '#FFFFFF',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {(team?.name || team?.shortName || 'TEAM').toUpperCase()}
        </span>
        <div className="flex items-center gap-6 shrink-0 tabular-nums">
          <span style={{ fontSize: 22, fontWeight: 700, color: 'rgba(255,255,255,0.88)' }}>
            {`OVERS  ${formatOvers(inn.legalBalls)}`}
          </span>
          <span style={{ fontSize: 40, fontWeight: 900, color: '#FFFFFF', lineHeight: 1 }}>
            {`${inn.runs}-${inn.wickets}`}
          </span>
        </div>
      </div>

      {/* 2 Columns: Top 4 Batters (Yellow) | Top 4 Bowlers (Blue) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          {Array.from({ length: 4 }).map((_, i) => {
            const b = batRows[i];
            return (
              <div
                key={i}
                className="flex items-center justify-between px-4"
                style={{
                  height: 44,
                  background: 'linear-gradient(90deg, #FFF033 0%, #F5EC14 60%, #DEC40A 100%)',
                  color: '#0A0E17',
                }}
              >
                <span
                  style={{
                    fontSize: 24,
                    fontWeight: 900,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {b ? b.playerName : ''}
                </span>
                {b && (
                  <div className="tabular-nums flex items-baseline gap-3 shrink-0">
                    <span style={{ fontSize: 28, fontWeight: 900 }}>
                      {b.isOut ? b.runs : `${b.runs}*`}
                    </span>
                    <span style={{ fontSize: 20, fontWeight: 700, opacity: 0.85 }}>{b.balls}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-col gap-1">
          {Array.from({ length: 4 }).map((_, i) => {
            const bw = bowlRows[i];
            return (
              <div
                key={i}
                className="flex items-center justify-between px-4"
                style={{
                  height: 44,
                  background: 'linear-gradient(90deg, #091BFF 0%, #06149C 100%)',
                  color: '#FFFFFF',
                }}
              >
                <span
                  style={{
                    fontSize: 24,
                    fontWeight: 900,
                    textTransform: 'uppercase',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {bw ? bw.playerName : ''}
                </span>
                {bw && (
                  <div className="tabular-nums flex items-baseline gap-3 shrink-0">
                    <span style={{ fontSize: 28, fontWeight: 900 }}>
                      {`${bw.wickets}-${bw.runs}`}
                    </span>
                    <span style={{ fontSize: 20, fontWeight: 700, opacity: 0.88 }}>{bw.overs}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Video-exact IPL Match Summary Full Overlay (`wc-16x9-pro`, video 01:57-01:59).
 */
export const Wc16x9MatchSummaryOverlay = memo(function Wc16x9MatchSummaryOverlay({
  match,
  teamMap,
  tournament,
  channelTitle = 'STAR EVENT LIVE',
}: Wc16x9MatchSummaryOverlayProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const team1 = teamMap.get(inn1.battingTeamId) ?? teamMap.get(match.team1Id);
  const team2 = teamMap.get(inn2.battingTeamId) ?? teamMap.get(match.team2Id);

  const t1Bat = computeBattingCard(inn1, team1)
    .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 4);
  const t1Bowl = computeBowlingCard(inn1, team2)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 4);

  const t2Bat = computeBattingCard(inn2, team2)
    .filter((r) => r.balls > 0 || r.runs > 0 || r.isOut)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 4);
  const t2Bowl = computeBowlingCard(inn2, team1)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 4);

  const resultLine = (
    match.resultText?.trim() ||
    (match.status === 'completed'
      ? `${inn2.runs > inn1.runs ? team2?.name || 'TEAM 2' : team1?.name || 'TEAM 1'} WON`
      : `${(team1?.shortName || 'T1').toUpperCase()} VS ${(team2?.shortName || 'T2').toUpperCase()} — MATCH SUMMARY`)
  ).toUpperCase();

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-center justify-center overflow-hidden"
    >
      <div
        className="wcv-anim-card-zoom shrink-0 relative flex flex-col items-center justify-center"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: WCV_FONT,
        }}
      >
        <div
          className="relative flex flex-col gap-5 shadow-2xl overflow-hidden"
          style={{
            width: 1460,
            padding: '28px 46px 32px',
            background: 'rgba(226, 232, 240, 0.22)',
            border: '2px solid rgba(255,255,255,0.62)',
            boxShadow: '0 24px 68px rgba(0,0,0,0.85)',
            backdropFilter: 'blur(8px)',
          }}
        >
          {/* Header */}
          <div
            className="flex flex-col items-center justify-center py-4 shadow-xl"
            style={{
              background: 'linear-gradient(180deg, #373E4A 0%, #10141B 60%, #05070B 100%)',
              border: '2px solid rgba(255,255,255,0.45)',
            }}
          >
            <span style={{ fontSize: 52, fontWeight: 900, color: '#FFFFFF', letterSpacing: '0.06em', lineHeight: 1 }}>
              MATCH SUMMARY
            </span>
            <span style={{ fontSize: 22, fontWeight: 700, color: 'rgba(255,255,255,0.88)', letterSpacing: '0.05em', marginTop: 4 }}>
              {(tournament?.name || channelTitle).toUpperCase()}
            </span>
          </div>

          {/* Two Innings Bands */}
          <SummaryInningsBand team={team1} inn={inn1} batRows={t1Bat} bowlRows={t1Bowl} delayBase={60} />
          <SummaryInningsBand team={team2} inn={inn2} batRows={t2Bat} bowlRows={t2Bowl} delayBase={140} />

          {/* Bottom Result Bar */}
          <div
            className="wcv-anim-ribbon-wipe flex items-center justify-center py-3 px-6 shadow-xl"
            style={{
              background: 'linear-gradient(180deg, #F8FAFC 0%, #CBD5E1 100%)',
              border: '2px solid rgba(255,255,255,0.75)',
              color: '#0A0E17',
            }}
          >
            <span
              style={{
                fontSize: 32,
                fontWeight: 900,
                letterSpacing: '0.04em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {resultLine}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
