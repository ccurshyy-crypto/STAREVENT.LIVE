import { memo, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type {
  CricketMatch,
  FieldPositionSpot,
  InningsState,
  Player,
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

function WcvGlassFrame({
  title,
  subtitle,
  children,
  width = 1460,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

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
            width,
            padding: '28px 46px 32px',
            background: 'rgba(226, 232, 240, 0.22)',
            border: '2px solid rgba(255,255,255,0.62)',
            boxShadow: '0 24px 68px rgba(0,0,0,0.85)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <div
            className="flex flex-col items-center justify-center py-4 px-8 mb-4 shadow-xl"
            style={{
              background: 'linear-gradient(180deg, #373E4A 0%, #10141B 60%, #05070B 100%)',
              border: '2px solid rgba(255,255,255,0.45)',
            }}
          >
            <span
              style={{
                fontSize: 48,
                fontWeight: 900,
                color: '#FFFFFF',
                letterSpacing: '0.04em',
                lineHeight: 1.05,
                textTransform: 'uppercase',
              }}
            >
              {title}
            </span>
            {subtitle && (
              <span
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  color: 'rgba(255,255,255,0.88)',
                  letterSpacing: '0.04em',
                  marginTop: 2,
                  textTransform: 'uppercase',
                }}
              >
                {subtitle}
              </span>
            )}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. MINI BATTING CARD (video 01:32-01:34)
 * ============================================================================ */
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
  teamMap,
}: Wc16x9MiniBattingCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);
  const batTeam = teamMap.get(innings.battingTeamId) ?? teamMap.get(match.team1Id);
  const rows = computeBattingCard(innings, batTeam).slice(0, 8);
  const extrasTotal = getExtrasTotal(innings);

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-end justify-start overflow-hidden"
      style={{ zIndex: 25 }}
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
            left: 46,
            bottom: 122,
            width: 540,
            padding: '12px',
            background: 'rgba(226, 232, 240, 0.28)',
            border: '2px solid rgba(255,255,255,0.6)',
            backdropFilter: 'blur(6px)',
          }}
        >
      <div
        className="flex items-center justify-center py-2 px-4 mb-1.5"
        style={{
          background: 'linear-gradient(180deg, #373E4A 0%, #090C12 100%)',
          color: '#FFFFFF',
        }}
      >
        <span style={{ fontSize: 22, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
          {(batTeam?.name || batTeam?.shortName || 'BATTING').toUpperCase()}
        </span>
      </div>
      <div className="flex flex-col gap-0.5">
        {rows.map((r, idx) => (
          <div
            key={r.playerId || idx}
            className="flex items-center px-3"
            style={{
              height: 30,
              background: r.isOut
                ? 'linear-gradient(90deg, #FFF033 0%, #E5C808 100%)'
                : 'linear-gradient(90deg, #091BFF 0%, #06149C 100%)',
              color: r.isOut ? '#0A0E17' : '#FFFFFF',
            }}
          >
            <span className="flex-1 truncate text-[16px] font-black uppercase">{r.playerName}</span>
            <span className="w-[70px] text-center text-[13px] font-bold italic">
              {r.isOut ? 'Out' : 'Not Out'}
            </span>
            <span className="w-[64px] text-right tabular-nums text-[17px] font-black">
              {`${r.isOut ? r.runs : `${r.runs}*`} ${r.balls}`}
            </span>
          </div>
        ))}
      </div>
      <div
        className="flex items-stretch mt-1.5"
        style={{ height: 40, background: '#F8FAFC', color: '#0A0E17' }}
      >
        <div className="flex-1 flex items-center justify-around px-2 tabular-nums text-[14px] font-black">
          <span>{`EXTRAS ${extrasTotal}`}</span>
          <span>{`OVERS ${formatOvers(innings.legalBalls)}`}</span>
        </div>
        <div
          className="flex items-center justify-center px-4"
          style={{ background: '#091BFF', color: '#FFFFFF' }}
        >
          <span className="tabular-nums text-[22px] font-black">{`${innings.runs}-${innings.wickets}`}</span>
        </div>
      </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 2. FULL BOWLING CARD (video 01:35-01:37 & 01:44)
 * ============================================================================ */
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
}: Wc16x9BowlingCardOverlayProps) {
  const batTeam = teamMap.get(innings.battingTeamId);
  const bowlTeam =
    teamMap.get(innings.bowlingTeamId) ??
    teamMap.get(innings.battingTeamId === match.team1Id ? match.team2Id : match.team1Id);
  const isSecondInn = match.innings[1] === innings;
  const rows = computeBowlingCard(innings, bowlTeam).slice(0, 7);
  const extrasTotal = getExtrasTotal(innings);
  const rr = calcRunRate(innings.runs, innings.legalBalls);
  const fowList = Array.isArray(innings.fallOfWickets) ? innings.fallOfWickets.slice(0, 10) : [];

  const rowBg = isSecondInn
    ? 'linear-gradient(90deg, #FFF033 0%, #F5EC14 55%, #DEC40A 100%)'
    : 'linear-gradient(90deg, #F43F98 0%, #EC1582 55%, #C8106C 100%)';
  const rowText = isSecondInn ? '#0A0E17' : '#FFFFFF';

  return (
    <WcvGlassFrame
      title={(bowlTeam?.name || bowlTeam?.shortName || 'BOWLING').toUpperCase()}
      subtitle={`${(tournament?.name || channelTitle).toUpperCase()} · VS ${(batTeam?.shortName || 'BAT').toUpperCase()}`}
    >
      {/* Column Headers */}
      <div
        className="grid items-center px-6 mb-1.5"
        style={{
          gridTemplateColumns: '1fr 120px 120px 120px 120px 140px',
          height: 36,
          color: '#FFFFFF',
          fontSize: 20,
          fontWeight: 900,
          letterSpacing: '0.05em',
        }}
      >
        <span>BOWLER</span>
        <span className="text-center">OVERS</span>
        <span className="text-center">MAIDEN</span>
        <span className="text-center">RUNS</span>
        <span className="text-center">WICKETS</span>
        <span className="text-center">ECONOMY</span>
      </div>

      {/* Rows */}
      <div className="flex flex-col gap-1.5">
        {Array.from({ length: Math.max(6, rows.length) }).map((_, idx) => {
          const bw = rows[idx];
          return (
            <div
              key={bw?.playerId || idx}
              className="wcv-anim-row grid items-center px-6 tabular-nums"
              style={
                {
                  gridTemplateColumns: '1fr 120px 120px 120px 120px 140px',
                  height: 48,
                  background: rowBg,
                  color: rowText,
                  borderBottom: '1px solid rgba(255,255,255,0.3)',
                  '--wcv-delay': `${idx * 42}ms`,
                } as React.CSSProperties
              }
            >
              <span className="text-[26px] font-black uppercase truncate">{bw ? bw.playerName : ''}</span>
              <span className="text-center text-[26px] font-black">{bw ? bw.overs : ''}</span>
              <span className="text-center text-[26px] font-black">{bw ? bw.maidens : ''}</span>
              <span className="text-center text-[26px] font-black">{bw ? bw.runs : ''}</span>
              <span className="text-center text-[26px] font-black">{bw ? bw.wickets : ''}</span>
              <span className="text-center text-[26px] font-black">{bw ? bw.economy : ''}</span>
            </div>
          );
        })}
      </div>

      {/* Fall of Wickets Grid */}
      {fowList.length > 0 && (
        <div
          className="mt-4 flex items-stretch overflow-hidden"
          style={{
            background: '#F8FAFC',
            border: '1.5px solid rgba(255,255,255,0.75)',
            color: '#0A0E17',
          }}
        >
          <div className="flex items-center px-5 font-black text-[20px] uppercase border-r border-slate-300 whitespace-nowrap">
            FALL OF WICKETS
          </div>
          <div className="flex-1 flex items-stretch divide-x divide-slate-300">
            {fowList.map((f, i) => (
              <div key={i} className="flex-1 flex flex-col items-center justify-center py-1.5 tabular-nums">
                <span className="text-[16px] font-bold text-slate-600">{f.wicketNumber}</span>
                <span className="text-[22px] font-black leading-tight">{f.scoreAtFall}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div
        className="flex items-stretch mt-4 shadow-xl"
        style={{
          height: 64,
          background: 'linear-gradient(180deg, #F8FAFC 0%, #CBD5E1 100%)',
          border: '2px solid rgba(255,255,255,0.72)',
          color: '#0A0E17',
        }}
      >
        <div className="flex-1 flex items-center justify-around px-6 tabular-nums">
          <span style={{ fontSize: 28, fontWeight: 900 }}>{`RUN RATE  ${rr}`}</span>
          <span style={{ fontSize: 28, fontWeight: 900 }}>{`EXTRAS  ${extrasTotal}`}</span>
          <span style={{ fontSize: 28, fontWeight: 900 }}>{`OVERS  ${formatOvers(innings.legalBalls)}`}</span>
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
    </WcvGlassFrame>
  );
});

/* ============================================================================
 * 3. MINI BOWLING CARD (video 01:38-01:39)
 * ============================================================================ */
export const Wc16x9MiniBowlingCard = memo(function Wc16x9MiniBowlingCard({
  match,
  innings,
  teamMap,
}: Wc16x9BowlingCardOverlayProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);
  const bowlTeam =
    teamMap.get(innings.bowlingTeamId) ??
    teamMap.get(innings.battingTeamId === match.team1Id ? match.team2Id : match.team1Id);
  const rows = computeBowlingCard(innings, bowlTeam).slice(0, 6);
  const extrasTotal = getExtrasTotal(innings);

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-end justify-end overflow-hidden"
      style={{ zIndex: 25 }}
    >
      <div
        className="relative shrink-0"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'right bottom',
          fontFamily: WCV_FONT,
        }}
      >
        <div
          className="wcv-anim-slide-r absolute overflow-hidden shadow-2xl"
          style={{
            right: 46,
            bottom: 122,
            width: 540,
            padding: '12px',
            background: 'rgba(226, 232, 240, 0.28)',
            border: '2px solid rgba(255,255,255,0.6)',
            backdropFilter: 'blur(6px)',
          }}
        >
      <div
        className="flex items-center justify-center py-2 px-4 mb-1.5"
        style={{
          background: 'linear-gradient(180deg, #373E4A 0%, #090C12 100%)',
          color: '#FFFFFF',
        }}
      >
        <span style={{ fontSize: 22, fontWeight: 900, textTransform: 'uppercase' }}>
          {(bowlTeam?.name || bowlTeam?.shortName || 'BOWLING').toUpperCase()}
        </span>
      </div>
      <div
        className="grid items-center px-3 text-[13px] font-black text-white"
        style={{
          gridTemplateColumns: '1fr 48px 44px 44px 58px',
          height: 26,
          background: '#091BFF',
        }}
      >
        <span>NAME</span>
        <span className="text-center">O</span>
        <span className="text-center">R</span>
        <span className="text-center">W</span>
        <span className="text-center">ECO</span>
      </div>
      <div className="flex flex-col gap-0.5 mt-0.5">
        {rows.map((bw, idx) => (
          <div
            key={bw.playerId || idx}
            className="grid items-center px-3 tabular-nums"
            style={{
              gridTemplateColumns: '1fr 48px 44px 44px 58px',
              height: 30,
              background: 'linear-gradient(90deg, #F43F98 0%, #EC1582 100%)',
              color: '#FFFFFF',
            }}
          >
            <span className="truncate text-[16px] font-black uppercase">{bw.playerName}</span>
            <span className="text-center text-[16px] font-bold">{bw.overs}</span>
            <span className="text-center text-[16px] font-bold">{bw.runs}</span>
            <span className="text-center text-[16px] font-black">{bw.wickets}</span>
            <span className="text-center text-[15px] font-bold">{bw.economy}</span>
          </div>
        ))}
      </div>
      <div
        className="flex items-stretch mt-1.5"
        style={{ height: 40, background: '#F8FAFC', color: '#0A0E17' }}
      >
        <div className="flex-1 flex items-center justify-around px-2 tabular-nums text-[14px] font-black">
          <span>{`EXTRAS ${extrasTotal}`}</span>
          <span>{`OVERS ${formatOvers(innings.legalBalls)}`}</span>
        </div>
        <div
          className="flex items-center justify-center px-4"
          style={{ background: '#091BFF', color: '#FFFFFF' }}
        >
          <span className="tabular-nums text-[22px] font-black">{`${innings.runs}-${innings.wickets}`}</span>
        </div>
      </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 4. PLAYING XI (Single & Both, video 01:48-01:56)
 * ============================================================================ */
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

function PlayerCardTile({ player, accent }: { player: Player; accent: string }) {
  const initial = (player.name || 'P').trim().charAt(0).toUpperCase();
  return (
    <div
      className="flex flex-col items-center overflow-hidden shadow-lg"
      style={{
        width: 176,
        background: 'rgba(255,255,255,0.16)',
        border: '2px solid rgba(255,255,255,0.65)',
        borderRadius: 4,
      }}
    >
      <div
        className="w-full flex items-center justify-center overflow-hidden"
        style={{ height: 158, background: 'linear-gradient(180deg, #E2E8F0 0%, #94A3B8 100%)' }}
      >
        {player.photoUrl ? (
          <img
            src={player.photoUrl}
            alt={player.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <div
            className="w-24 h-24 rounded-full flex items-center justify-center font-black text-4xl shadow-inner"
            style={{ background: accent, color: '#0A0E17', border: '3px solid #FFFFFF' }}
          >
            {initial}
          </div>
        )}
      </div>
      <div
        className="w-full py-1.5 px-2 text-center"
        style={{
          background: 'linear-gradient(180deg, #0D2DFF 0%, #05107A 100%)',
          color: '#FFFFFF',
        }}
      >
        <span className="block truncate text-[16px] font-black uppercase leading-tight">
          {player.name}
        </span>
      </div>
    </div>
  );
}

export const Wc16x9PlayingXIOverlay = memo(function Wc16x9PlayingXIOverlay({
  mode,
  leftTeam,
  rightTeam,
  tournament,
  channelTitle = 'STAR EVENT LIVE',
}: Wc16x9PlayingXIOverlayProps) {
  if (mode === 'Both Playing XI') {
    const p1 = (leftTeam?.players || []).slice(0, 11);
    const p2 = (rightTeam?.players || []).slice(0, 11);
    return (
      <WcvGlassFrame
        title="PLAYING XI"
        subtitle={(tournament?.name || channelTitle).toUpperCase()}
      >
        <div className="grid grid-cols-2 gap-8">
          <div className="flex flex-col gap-1">
            <div className="py-2 text-center font-black text-[26px] text-[#0A0E17] bg-slate-100 uppercase mb-1">
              {(leftTeam?.name || leftTeam?.shortName || 'TEAM 1').toUpperCase()}
            </div>
            {p1.map((p, idx) => (
              <div
                key={p.id || idx}
                className="wcv-anim-row flex items-center justify-center px-4"
                style={
                  {
                    height: 40,
                    background: 'linear-gradient(90deg, #FFF033 0%, #E5C808 100%)',
                    color: '#0A0E17',
                    fontSize: 22,
                    fontWeight: 900,
                    textTransform: 'uppercase',
                    '--wcv-delay': `${idx * 28}ms`,
                  } as React.CSSProperties
                }
              >
                {p.name}
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1">
            <div className="py-2 text-center font-black text-[26px] text-[#0A0E17] bg-slate-100 uppercase mb-1">
              {(rightTeam?.name || rightTeam?.shortName || 'TEAM 2').toUpperCase()}
            </div>
            {p2.map((p, idx) => (
              <div
                key={p.id || idx}
                className="wcv-anim-row flex items-center justify-center px-4"
                style={
                  {
                    height: 40,
                    background: 'linear-gradient(90deg, #F43F98 0%, #DC1178 100%)',
                    color: '#FFFFFF',
                    fontSize: 22,
                    fontWeight: 900,
                    textTransform: 'uppercase',
                    '--wcv-delay': `${idx * 28}ms`,
                  } as React.CSSProperties
                }
              >
                {p.name}
              </div>
            ))}
          </div>
        </div>
      </WcvGlassFrame>
    );
  }

  const targetTeam = mode === 'Bowling Playing XI' ? rightTeam : leftTeam;
  const players = (targetTeam?.players || []).slice(0, 11);
  const accent = mode === 'Bowling Playing XI' ? '#F43F98' : '#FFE800';

  return (
    <WcvGlassFrame
      title={(targetTeam?.name || targetTeam?.shortName || 'PLAYING XI').toUpperCase()}
      subtitle={(tournament?.name || channelTitle).toUpperCase()}
    >
      <div className="flex flex-wrap items-center justify-center gap-6 py-4">
        {players.map((p, idx) => (
          <div
            key={p.id || idx}
            className="wcv-anim-row"
            style={{ '--wcv-delay': `${idx * 35}ms` } as React.CSSProperties}
          >
            <PlayerCardTile player={p} accent={accent} />
          </div>
        ))}
      </div>
    </WcvGlassFrame>
  );
});

/* ============================================================================
 * 5. WAGONWHEEL, RUNS MAP & PLAYER POSITION
 * ============================================================================ */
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
  innings,
  team,
  tournament,
  channelTitle = 'STAR EVENT LIVE',
}: Wc16x9WagonwheelOverlayProps) {
  const balls = (Array.isArray(innings.balls) ? innings.balls : []).filter(
    (b) => b.runsOffBat > 0 || b.isWicket
  );
  return (
    <WcvGlassFrame
      title={title.toUpperCase()}
      subtitle={`${(team?.name || 'TEAM').toUpperCase()} · ${(tournament?.name || channelTitle).toUpperCase()}`}
      width={1260}
    >
      <div className="flex items-center justify-center py-4">
        <div
          className="relative rounded-full flex items-center justify-center shadow-2xl"
          style={{
            width: 520,
            height: 520,
            background: 'radial-gradient(circle, #15803D 0%, #14532D 72%, #052E16 100%)',
            border: '6px solid #FFFFFF',
          }}
        >
          <div
            className="rounded-full border-2 border-dashed border-white/60"
            style={{ width: 280, height: 280 }}
          />
          <svg viewBox="0 0 520 520" className="absolute inset-0 w-full h-full">
            {balls.slice(0, 60).map((b, i) => {
              const angle = ((b.wagonAngle ?? (i * 53) % 360) * Math.PI) / 180;
              const dist = b.isBoundary6 ? 245 : b.isBoundary4 ? 218 : 110 + (i % 4) * 24;
              const tx = 260 + Math.cos(angle) * dist;
              const ty = 260 + Math.sin(angle) * dist;
              const stroke = b.isBoundary6
                ? '#EC1582'
                : b.isBoundary4
                  ? '#FFE800'
                  : b.isWicket
                    ? '#EF4444'
                    : '#38BDF8';
              return (
                <line
                  key={b.id || i}
                  x1="260"
                  y1="260"
                  x2={tx}
                  y2={ty}
                  stroke={stroke}
                  strokeWidth={b.isBoundary6 || b.isBoundary4 ? 4 : 2.2}
                  opacity={0.9}
                />
              );
            })}
          </svg>
        </div>
      </div>
    </WcvGlassFrame>
  );
});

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

export const Wc16x9RunsMapOverlay = memo(function Wc16x9RunsMapOverlay(
  props: Wc16x9RunsMapOverlayProps
) {
  return <Wc16x9WagonwheelOverlay {...props} />;
});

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
  bowlTeam,
  fieldPositions,
  tournament,
  channelTitle = 'STAR EVENT LIVE',
}: Wc16x9PlayerPositionOverlayProps) {
  return (
    <WcvGlassFrame
      title="FIELD POSITIONS"
      subtitle={`${(bowlTeam?.name || 'BOWLING').toUpperCase()} · ${(tournament?.name || channelTitle).toUpperCase()}`}
      width={1260}
    >
      <div className="flex items-center justify-center py-4">
        <div
          className="relative rounded-full flex items-center justify-center shadow-2xl"
          style={{
            width: 520,
            height: 520,
            background: 'radial-gradient(circle, #F43F98 0%, #D61075 68%, #8F044D 100%)',
            border: '6px solid #FFFFFF',
          }}
        >
          <div
            className="rounded-full border-2 border-dashed border-white/65"
            style={{ width: 280, height: 280 }}
          />
          <div
            style={{
              position: 'absolute',
              width: 24,
              height: 82,
              background: '#FFE800',
              border: '2px solid #0A0E17',
            }}
          />
          {fieldPositions.slice(0, 11).map((fp, idx) => (
            <div
              key={fp.id || idx}
              className="absolute flex flex-col items-center"
              style={{
                left: `${Math.max(8, Math.min(92, fp.x))}%`,
                top: `${Math.max(8, Math.min(92, fp.y))}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <div className="w-5 h-5 rounded-full bg-white border-2 border-slate-900 shadow-md" />
              {fp.label && (
                <span className="mt-1 px-1.5 py-0.5 rounded bg-black/80 text-white text-[12px] font-bold whitespace-nowrap">
                  {fp.label}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </WcvGlassFrame>
  );
});

/* ============================================================================
 * 6. MATCH COMPARISON FULL CARD (video 02:00-02:04)
 * ============================================================================ */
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
}: Wc16x9MatchComparisonOverlayProps) {
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const team1 = teamMap.get(inn1.battingTeamId) ?? teamMap.get(match.team1Id);
  const team2 = teamMap.get(inn2.battingTeamId) ?? teamMap.get(match.team2Id);
  const refBalls = match.currentInningsIndex === 1 ? inn2.legalBalls : inn1.legalBalls;
  const ovLabel = formatOvers(refBalls || inn1.legalBalls);

  return (
    <WcvGlassFrame
      title="COMPARISON"
      subtitle={(tournament?.name || channelTitle).toUpperCase()}
      width={1380}
    >
      <div className="flex items-center justify-center gap-10 py-10">
        {/* Left Pink Score Box */}
        <div
          className="wcv-anim-slide-l flex items-center justify-center shadow-2xl"
          style={{
            width: 380,
            height: 204,
            background: 'linear-gradient(180deg, #F43F98 0%, #DC1178 100%)',
            border: '4px solid rgba(255,255,255,0.88)',
            color: '#FFFFFF',
          }}
        >
          <span className="tabular-nums" style={{ fontSize: 108, fontWeight: 900, lineHeight: 1 }}>
            {`${inn1.runs}-${inn1.wickets}`}
          </span>
        </div>

        {/* Center White AFTER OVERS Badge */}
        <div
          className="wcv-anim-card-zoom flex flex-col items-center justify-center px-8 py-4 shadow-xl"
          style={{
            background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 100%)',
            color: '#0A0E17',
            border: '2px solid rgba(255,255,255,0.9)',
          }}
        >
          <span className="tabular-nums" style={{ fontSize: 30, fontWeight: 900, whiteSpace: 'nowrap' }}>
            {`AFTER  ${ovLabel}  OVERS`}
          </span>
        </div>

        {/* Right Yellow Score Box */}
        <div
          className="wcv-anim-slide-r flex items-center justify-center shadow-2xl"
          style={{
            width: 380,
            height: 204,
            background: 'linear-gradient(180deg, #FFF033 0%, #E5C808 100%)',
            border: '4px solid rgba(255,255,255,0.88)',
            color: '#0A0E17',
          }}
        >
          <span className="tabular-nums" style={{ fontSize: 108, fontWeight: 900, lineHeight: 1 }}>
            {`${inn2.runs}-${inn2.wickets}`}
          </span>
        </div>
      </div>

      {/* Bottom VS Names Bar */}
      <div
        className="wcv-anim-rise flex items-center justify-between px-14"
        style={{
          height: 68,
          background: 'linear-gradient(180deg, #323947 0%, #090C12 100%)',
          border: '2px solid rgba(255,255,255,0.5)',
        }}
      >
        <span style={{ fontSize: 34, fontWeight: 900, color: '#FFFFFF', textTransform: 'uppercase' }}>
          {(team1?.name || team1?.shortName || 'TEAM 1').toUpperCase()}
        </span>
        <div
          className="flex items-center justify-center rounded-full"
          style={{
            width: 62,
            height: 62,
            background: '#FFFFFF',
            color: '#0A0E17',
            border: '3px solid #0A0E17',
            fontSize: 24,
            fontWeight: 900,
          }}
        >
          VS
        </div>
        <span style={{ fontSize: 34, fontWeight: 900, color: '#FFFFFF', textTransform: 'uppercase' }}>
          {(team2?.name || team2?.shortName || 'TEAM 2').toUpperCase()}
        </span>
      </div>
    </WcvGlassFrame>
  );
});
