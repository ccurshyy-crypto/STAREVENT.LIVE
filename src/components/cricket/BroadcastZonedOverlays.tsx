import { motion } from 'motion/react';
import { Award, Shield, Sparkles, Target, Trophy } from 'lucide-react';
import {
  BallEvent,
  CricketMatch,
  CricketSuiteState,
  FieldPositionSpot,
  InningsState,
  Player,
  Team,
  Tournament,
  TransitionOverlayType,
} from '../../types/cricketSuite';
import {
  BroadcastThemeConfig,
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  computeTournamentStats,
  formatOvers,
  getBallPillLabel,
  getTeamColorHex,
  getTeamTextColorHex,
} from '../../data/cricketSampleData';

const DEFAULT_CHANNEL_LOGO = '/assets/aistudio/STAR_EVENT_2.0_LOGO_PNG_0ff1b333.png';

const SECTORS = [
  { label: 'COVER', start: -45, end: 0 },
  { label: 'LONG OFF', start: 0, end: 45 },
  { label: 'LONG ON', start: 45, end: 90 },
  { label: 'MID WKT', start: 90, end: 135 },
  { label: 'SQ LEG', start: 135, end: 180 },
  { label: 'FINE LEG', start: 180, end: 225 },
  { label: '3RD MAN', start: 225, end: 270 },
  { label: 'POINT', start: 270, end: 315 },
];

function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a < -45) a += 360;
  if (a >= 315) a -= 360;
  return a;
}

function getSectorStats(balls: BallEvent[]) {
  const buckets = SECTORS.map((s) => ({ ...s, runs: 0, fours: 0, sixes: 0, count: 0 }));
  for (const b of balls) {
    if (b.runsOffBat <= 0) continue;
    const angle = normalizeAngle(b.wagonAngle);
    const idx = buckets.findIndex((s) => angle >= s.start && angle < s.end);
    const target = buckets[idx >= 0 ? idx : 0];
    target.runs += b.runsOffBat;
    target.count += 1;
    if (b.isBoundary4) target.fours += 1;
    if (b.isBoundary6) target.sixes += 1;
  }
  return buckets;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeSectorPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}

// ================= TOP-RIGHT BROADCASTER WATERMARK (User Channel Logo) =================
export function ChannelWatermark({
  logoUrl,
  channelTitle,
}: {
  logoUrl?: string;
  channelTitle?: string;
}) {
  const src = logoUrl?.trim() || DEFAULT_CHANNEL_LOGO;
  const title = (channelTitle || 'STAR EVENT LIVE').toUpperCase();
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="absolute top-[18px] right-[26px] z-30 pointer-events-none flex items-center gap-2.5 px-3 py-1.5 rounded-xl border shadow-2xl"
      style={{
        background: 'linear-gradient(135deg, rgba(10,10,14,0.92), rgba(38,6,10,0.92))',
        borderColor: 'rgba(250,204,21,0.55)',
      }}
    >
      <img
        src={src}
        alt={title}
        referrerPolicy="no-referrer"
        className="w-9 h-9 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]"
      />
      <div className="leading-tight pr-1">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          <span className="text-[9px] font-black uppercase tracking-[0.2em] text-amber-300">
            LIVE BROADCAST
          </span>
        </div>
        <p className="font-display font-black text-xs text-white tracking-wider truncate max-w-[160px]">
          {title}
        </p>
      </div>
    </motion.div>
  );
}

// ================= ZONE F: CENTER EVENT TRANSITION WIPE (IDs 38-43 & 78) =================
export function CenterTransitionWipe({
  type,
  eventId,
  channelTitle,
}: {
  type: TransitionOverlayType;
  eventId: number;
  channelTitle?: string;
}) {
  const cfg = (() => {
    switch (type) {
      case 'Six':
        return {
          badge: 'MAXIMUM',
          headline: 'SIX!',
          sub: '6 RUNS ADDED TO THE TOTAL',
          grad: 'linear-gradient(120deg, #450A0A 0%, #B91C1C 45%, #F59E0B 100%)',
          border: '#FDE047',
          accent: '#FEF08A',
        };
      case 'Four':
        return {
          badge: 'BOUNDARY',
          headline: 'FOUR!',
          sub: 'CRACKING SHOT TO THE FENCE',
          grad: 'linear-gradient(120deg, #0C1A3E 0%, #1D4ED8 50%, #0EA5E9 100%)',
          border: '#7DD3FC',
          accent: '#FDE047',
        };
      case 'Wicket':
        return {
          badge: 'BREAKTHROUGH',
          headline: 'WICKET!',
          sub: 'BATTER HAS TO WALK BACK',
          grad: 'linear-gradient(120deg, #1F0407 0%, #991B1B 50%, #DC2626 100%)',
          border: '#FCA5A5',
          accent: '#FEF08A',
        };
      case 'Wide':
        return {
          badge: 'EXTRA RUN',
          headline: 'WIDE BALL',
          sub: '+1 EXTRA · BALL TO BE RE-BOWLED',
          grad: 'linear-gradient(120deg, #1E1B4B 0%, #6D28D9 55%, #C026D3 100%)',
          border: '#E9D5FF',
          accent: '#FDE047',
        };
      case 'Noball':
        return {
          badge: 'OVERSTEPPED',
          headline: 'NO BALL',
          sub: '+1 EXTRA · FREE HIT COMING UP',
          grad: 'linear-gradient(120deg, #431407 0%, #C2410C 55%, #EA580C 100%)',
          border: '#FDBA74',
          accent: '#FEF08A',
        };
      case 'Free Hit':
        return {
          badge: 'BONUS DELIVERY',
          headline: 'FREE HIT',
          sub: 'BATTER CAN SWING FREELY',
          grad: 'linear-gradient(120deg, #022C22 0%, #047857 55%, #10B981 100%)',
          border: '#6EE7B7',
          accent: '#FEF08A',
        };
      default:
        return {
          badge: 'UMPIRE CALL',
          headline: 'FAIR DELIVERY',
          sub: (channelTitle || 'STAR EVENT LIVE').toUpperCase(),
          grad: 'linear-gradient(120deg, #0F172A 0%, #1E293B 55%, #334155 100%)',
          border: '#FACC15',
          accent: '#FDE047',
        };
    }
  })();

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none px-8 pb-20">
      <motion.div
        key={eventId}
        initial={{ opacity: 0, scale: 0.72, skewX: -8 }}
        animate={{ opacity: 1, scale: 1, skewX: -8 }}
        exit={{ opacity: 0, scale: 1.08 }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
        className="relative overflow-hidden rounded-2xl border-2 px-14 py-7 shadow-[0_24px_65px_rgba(0,0,0,0.75)] min-w-[420px] max-w-[740px] text-center"
        style={{ background: cfg.grad, borderColor: cfg.border }}
      >
        <motion.div
          initial={{ x: '-120%' }}
          animate={{ x: '220%' }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent"
        />
        <div className="relative z-10" style={{ transform: 'skewX(8deg)' }}>
          <span
            className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-md text-[11px] font-black uppercase tracking-[0.25em] text-slate-950 shadow-sm"
            style={{ background: cfg.accent }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {cfg.badge}
          </span>
          <h2 className="mt-2 font-display font-black text-6xl tracking-wider text-white drop-shadow-[0_4px_14px_rgba(0,0,0,0.65)]">
            {cfg.headline}
          </h2>
          <p className="mt-1.5 text-xs font-extrabold uppercase tracking-[0.24em] text-white/90">
            {cfg.sub}
          </p>
        </div>
      </motion.div>
    </div>
  );
}

// ================= ZONE B: BOTTOM-RIGHT COMPACT MINI PODS (IDs 56, 57, 51) =================
export function BottomCornerMiniPod({
  mode,
  theme,
  partnership,
  strikerName,
  nonStrikerName,
  strikerRuns,
  nonStrikerRuns,
  inn1,
  inn2,
  team1,
  team2,
  bowlTeam,
  fieldPositions,
}: {
  mode: 'Mini Curr. Partnership' | 'Mini Match Comparison' | 'Mini Player Position';
  theme: BroadcastThemeConfig;
  partnership: { runs: number; balls: number; fours: number; sixes: number };
  strikerName: string;
  nonStrikerName: string;
  strikerRuns: number;
  nonStrikerRuns: number;
  inn1?: InningsState;
  inn2?: InningsState;
  team1?: Team;
  team2?: Team;
  bowlTeam?: Team;
  fieldPositions: FieldPositionSpot[];
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 24, y: 12 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      className="absolute bottom-[28px] right-[32px] z-30 pointer-events-none w-[328px] rounded-2xl overflow-hidden border-2 shadow-[0_18px_42px_rgba(0,0,0,0.65)] text-white"
      style={{
        background: 'linear-gradient(155deg, rgba(12,12,18,0.96), rgba(34,7,12,0.95))',
        borderColor: theme.accent,
      }}
    >
      <div
        className="px-4 py-2 flex items-center justify-between border-b border-white/15"
        style={{
          background: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary})`,
        }}
      >
        <span className="font-display font-black text-[11px] uppercase tracking-[0.18em] text-white">
          {mode === 'Mini Curr. Partnership'
            ? 'CURRENT PARTNERSHIP'
            : mode === 'Mini Match Comparison'
              ? 'MATCH COMPARISON'
              : 'FIELD POSITIONS'}
        </span>
        <span
          className="px-2 py-0.5 rounded text-[9px] font-black uppercase text-slate-950"
          style={{ background: theme.accent }}
        >
          MINI
        </span>
      </div>

      {mode === 'Mini Curr. Partnership' && (
        <div className="p-4 space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <p
                className="font-display font-black text-3xl leading-none tabular-nums"
                style={{ color: theme.accent }}
              >
                {partnership.runs}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/70 mt-0.5">
                RUNS ({partnership.balls} BALLS)
              </p>
            </div>
            <div className="text-right text-xs font-bold text-white/85 tabular-nums">
              <div>
                4s: <span className="text-amber-300 font-black">{partnership.fours}</span>
              </div>
              <div>
                6s: <span className="text-amber-300 font-black">{partnership.sixes}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-xs">
            <div className="rounded-lg bg-white/8 px-2.5 py-1.5">
              <p className="text-[10px] text-white/65 truncate">{strikerName}*</p>
              <p className="font-black text-sm tabular-nums">{strikerRuns} runs</p>
            </div>
            <div className="rounded-lg bg-white/8 px-2.5 py-1.5 text-right">
              <p className="text-[10px] text-white/65 truncate">{nonStrikerName}</p>
              <p className="font-black text-sm tabular-nums">{nonStrikerRuns} runs</p>
            </div>
          </div>
        </div>
      )}

      {mode === 'Mini Match Comparison' && (
        <div className="p-4 space-y-2.5">
          {[
            { label: '1ST INN', team: team1, inn: inn1 },
            { label: '2ND INN', team: team2, inn: inn2 },
          ].map((row, i) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-lg bg-white/8 px-3 py-2"
            >
              <div>
                <p className="text-[9px] font-bold uppercase tracking-wider text-amber-300">
                  {row.label}
                </p>
                <p className="font-display font-black text-sm truncate max-w-[140px]">
                  {row.team?.shortName || `T${i + 1}`}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="font-display font-black text-lg" style={{ color: theme.accent }}>
                  {row.inn?.runs ?? 0}/{row.inn?.wickets ?? 0}
                </p>
                <p className="text-[10px] text-white/70">
                  {formatOvers(row.inn?.legalBalls ?? 0)} ov · RR{' '}
                  {calcRunRate(row.inn?.runs ?? 0, row.inn?.legalBalls ?? 0)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {mode === 'Mini Player Position' && (
        <div className="p-3 flex flex-col items-center gap-1.5">
          <svg viewBox="0 0 260 190" className="w-full h-40">
            <ellipse
              cx="130"
              cy="95"
              rx="116"
              ry="84"
              fill="#14532D"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            <ellipse
              cx="130"
              cy="95"
              rx="64"
              ry="46"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.45"
              strokeDasharray="4 3"
            />
            <rect x="126" y="79" width="8" height="32" rx="2" fill="#E5C07B" />
            {fieldPositions.map((spot) => (
              <g key={spot.id}>
                <circle
                  cx={spot.x * 2.6}
                  cy={spot.y * 1.9}
                  r="4.5"
                  fill={theme.accent}
                  stroke="#09090B"
                  strokeWidth="1.2"
                />
                <text
                  x={spot.x * 2.6}
                  y={spot.y * 1.9 - 6}
                  textAnchor="middle"
                  fontSize="6.5"
                  fill="#FFFFFF"
                  fontWeight="800"
                >
                  {spot.label}
                </text>
              </g>
            ))}
          </svg>
          <p className="text-[10px] font-bold uppercase tracking-wider text-white/75">
            FIELDING: {bowlTeam?.name || 'BOWLING TEAM'}
          </p>
        </div>
      )}
    </motion.div>
  );
}

// ================= ZONE A: LAST 15 BALLS DEDICATED STRIP (ID 36) =================
export function Last15BallsStrip({
  balls,
  batTeamShort,
  scoreText,
  oversText,
  theme,
}: {
  balls: BallEvent[];
  batTeamShort: string;
  scoreText: string;
  oversText: string;
  theme: BroadcastThemeConfig;
}) {
  const recentRuns = balls.reduce((sum, b) => sum + b.totalRuns, 0);
  const recentWkts = balls.filter((b) => b.isWicket).length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      className="absolute bottom-[26px] inset-x-8 z-30 pointer-events-none"
    >
      <div
        className="mx-auto max-w-[1180px] rounded-xl overflow-hidden border-2 shadow-[0_18px_42px_rgba(0,0,0,0.7)] text-white"
        style={{
          background: 'linear-gradient(90deg, rgba(10,10,16,0.97), rgba(32,6,12,0.97))',
          borderColor: theme.accent,
        }}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-3 shrink-0 pr-4 border-r border-white/15">
            <span
              className="px-2.5 py-1 rounded-md font-display font-black text-xs uppercase text-slate-950"
              style={{ background: theme.accent }}
            >
              LAST 15 BALLS
            </span>
            <div>
              <p className="font-display font-black text-lg leading-none tabular-nums">
                {batTeamShort} {scoreText}
              </p>
              <p className="text-[10px] font-bold text-white/70 tabular-nums mt-0.5">
                {oversText} OV · {recentRuns}/{recentWkts} IN LAST {balls.length}B
              </p>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center gap-1.5 overflow-hidden">
            {balls.length === 0 ? (
              <span className="text-xs font-bold text-white/60 uppercase tracking-widest">
                NO DELIVERIES BOWLED YET
              </span>
            ) : (
              balls.map((b) => {
                const label = getBallPillLabel(b);
                let bg = '#1E293B';
                let color = '#FFFFFF';
                let ring = 'rgba(255,255,255,0.22)';
                if (b.isWicket) {
                  bg = '#DC2626';
                  ring = '#FCA5A5';
                } else if (b.isBoundary6) {
                  bg = '#7C3AED';
                  ring = '#FDE047';
                } else if (b.isBoundary4) {
                  bg = '#FACC15';
                  color = '#09090B';
                  ring = '#FEF08A';
                } else if (b.extraType !== 'none') {
                  bg = '#16A34A';
                  ring = '#86EFAC';
                }
                return (
                  <span
                    key={b.id}
                    className="inline-flex items-center justify-center min-w-[34px] h-9 px-1.5 rounded-full font-display font-black text-xs shadow-md border"
                    style={{ background: bg, color, borderColor: ring }}
                  >
                    {label}
                  </span>
                );
              })
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ================= ZONE A: LOWER-THIRD PLAYER / POTM NAME PLATES (IDs 97, 98, 99) =================
export function LowerThirdNamePlate({
  badge,
  name,
  subtitle,
  statLine,
  jerseyNo,
  photoUrl,
  showPhoto,
  team,
  showTeamLogo,
  theme,
  centered = false,
}: {
  badge: string;
  name: string;
  subtitle: string;
  statLine?: string;
  jerseyNo?: number;
  photoUrl?: string;
  showPhoto: boolean;
  team?: Team;
  showTeamLogo: boolean;
  theme: BroadcastThemeConfig;
  centered?: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      className={`absolute bottom-[30px] z-30 pointer-events-none ${
        centered ? 'inset-x-0 flex justify-center px-8' : 'left-[40px]'
      }`}
    >
      <div
        className="flex items-center gap-4 rounded-2xl overflow-hidden border-2 shadow-[0_18px_46px_rgba(0,0,0,0.72)] pr-6 pl-3 py-2.5 min-w-[440px] max-w-[740px] text-white"
        style={{
          background: 'linear-gradient(100deg, rgba(10,10,16,0.97) 0%, rgba(44,7,14,0.97) 65%, rgba(16,12,18,0.97) 100%)',
          borderColor: theme.accent,
        }}
      >
        {showPhoto && photoUrl ? (
          <img
            src={photoUrl}
            alt={name}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-xl object-cover border-2 shrink-0"
            style={{ borderColor: theme.accent }}
          />
        ) : (
          <div
            className="w-14 h-14 rounded-xl flex items-center justify-center font-display font-black text-xl text-slate-950 shrink-0 shadow-inner"
            style={{ background: theme.accent }}
          >
            {centered ? <Trophy className="w-7 h-7" /> : `#${jerseyNo ?? 1}`}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-[0.2em] text-slate-950"
              style={{ background: theme.accent }}
            >
              {badge}
            </span>
            {showTeamLogo && team && (
              <span
                className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider"
                style={{
                  background: team.customColor ? getTeamColorHex(team) : theme.secondary,
                  color: team.customColor ? getTeamTextColorHex(team) : '#FFFFFF',
                }}
              >
                {team.shortName}
              </span>
            )}
          </div>
          <p className="font-display font-black text-2xl uppercase tracking-wide truncate mt-0.5">
            {name}
          </p>
          <p className="text-xs font-bold text-amber-200/90 truncate">
            {subtitle}
            {statLine ? ` · ${statLine}` : ''}
          </p>
        </div>
      </div>
    </motion.div>
  );
}

// ================= ZONE C: VERTICAL SIDE PLAYER & POTM CARDS (IDs 12-17, 50, 53, 63, 67, 68, 95) =================
export function SidePlayerProfileCard({
  side,
  badge,
  modeLabel,
  player,
  team,
  showPhoto,
  theme,
  metrics,
  againstRows,
  recentBalls,
  footerNote,
}: {
  side: 'left' | 'right';
  badge: string;
  modeLabel: string;
  player?: Player;
  team?: Team;
  showPhoto: boolean;
  theme: BroadcastThemeConfig;
  metrics: { label: string; value: string | number; highlight?: boolean }[];
  againstRows?: { opponent: string; statA: string; statB: string }[];
  recentBalls?: BallEvent[];
  footerNote?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: side === 'right' ? 36 : -36 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 26 }}
      className={`absolute top-1/2 -translate-y-1/2 z-25 pointer-events-none w-[364px] rounded-2xl overflow-hidden border-2 shadow-[0_24px_56px_rgba(0,0,0,0.75)] text-white ${
        side === 'right' ? 'right-[36px]' : 'left-[36px]'
      }`}
      style={{
        background: 'linear-gradient(165deg, rgba(10,10,16,0.97) 0%, rgba(36,6,12,0.96) 100%)',
        borderColor: theme.accent,
      }}
    >
      {/* Header */}
      <div
        className="px-4 py-2.5 flex items-center justify-between border-b border-white/15"
        style={{
          background: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary})`,
        }}
      >
        <span className="font-display font-black text-[11px] uppercase tracking-[0.18em]">
          {badge}
        </span>
        <span
          className="px-2 py-0.5 rounded text-[10px] font-black uppercase text-slate-950"
          style={{ background: theme.accent }}
        >
          {modeLabel}
        </span>
      </div>

      {/* Player identity */}
      <div className="p-4 flex items-center gap-3.5 border-b border-white/10">
        {showPhoto && player?.photoUrl ? (
          <img
            src={player.photoUrl}
            alt={player.name}
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-xl object-cover border-2 shrink-0"
            style={{ borderColor: theme.accent }}
          />
        ) : (
          <div
            className="w-16 h-16 rounded-xl flex items-center justify-center font-display font-black text-2xl text-slate-950 shrink-0"
            style={{ background: theme.accent }}
          >
            {badge.includes('PLAYER OF') ? (
              <Award className="w-8 h-8" />
            ) : (
              `#${player?.jerseyNo ?? 1}`
            )}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-display font-black text-xl uppercase leading-tight truncate">
            {player?.name || 'Select Player'}
          </p>
          <p className="text-xs font-bold uppercase tracking-wider mt-0.5" style={{ color: theme.accent }}>
            {team?.name || 'Tournament Squad'}
          </p>
          <p className="text-[11px] text-white/70 truncate mt-0.5">
            {player?.role || 'Player'}
            {player?.battingStyle ? ` · ${player.battingStyle}` : ''}
          </p>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="rounded-xl px-3 py-2 bg-white/7 border border-white/10"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/65">
                {m.label}
              </p>
              <p
                className="font-display font-black text-xl tabular-nums mt-0.5"
                style={{ color: m.highlight ? theme.accent : '#FFFFFF' }}
              >
                {m.value}
              </p>
            </div>
          ))}
        </div>

        {/* Against Teams Table */}
        {againstRows && (
          <div className="rounded-xl bg-black/35 border border-white/10 overflow-hidden">
            <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider bg-white/8 text-amber-300 flex justify-between">
              <span>OPPONENT</span>
              <span>RECORD</span>
            </div>
            <div className="divide-y divide-white/10 text-xs">
              {againstRows.length === 0 ? (
                <p className="px-3 py-2.5 text-white/60 text-center">No opponent records yet</p>
              ) : (
                againstRows.slice(0, 4).map((row) => (
                  <div key={row.opponent} className="px-3 py-1.5 flex items-center justify-between">
                    <span className="font-bold truncate max-w-[160px]">{row.opponent}</span>
                    <span className="font-black tabular-nums text-amber-200">
                      {row.statA}{' '}
                      <span className="text-white/65 font-semibold text-[11px]">{row.statB}</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Recent Balls */}
        {recentBalls && recentBalls.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/65">
              RECENT DELIVERIES
            </p>
            <div className="flex flex-wrap gap-1.5">
              {recentBalls.slice(-8).map((b) => (
                <span
                  key={b.id}
                  className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-full text-[11px] font-black"
                  style={{
                    background: b.isWicket
                      ? '#DC2626'
                      : b.isBoundary6
                        ? '#7C3AED'
                        : b.isBoundary4
                          ? '#FACC15'
                          : '#1E293B',
                    color: b.isBoundary4 ? '#09090B' : '#FFFFFF',
                  }}
                >
                  {getBallPillLabel(b)}
                </span>
              ))}
            </div>
          </div>
        )}

        {footerNote && (
          <p className="text-[11px] font-bold text-white/75 border-t border-white/10 pt-2 truncate">
            {footerNote}
          </p>
        )}
      </div>
    </motion.div>
  );
}

// ================= ZONE D: CENTER HEAD-TO-HEAD PANEL (IDs 61, 62, 64, 65, 66) =================
export function CenterHeadToHeadContent({
  titleLabel,
  leftName,
  leftSub,
  rightName,
  rightSub,
  stats,
  lastBall,
  theme,
}: {
  titleLabel: string;
  leftName: string;
  leftSub: string;
  rightName: string;
  rightSub: string;
  stats: { label: string; value: string | number }[];
  lastBall?: BallEvent;
  theme: BroadcastThemeConfig;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="rounded-xl bg-white/10 border border-white/15 p-4 text-left">
          <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
            BATTER
          </p>
          <p className="font-display font-black text-2xl uppercase truncate mt-0.5">
            {leftName}
          </p>
          <p className="text-xs font-semibold text-white/75 truncate">{leftSub}</p>
        </div>

        <div className="flex flex-col items-center gap-1">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center font-display font-black text-base text-slate-950 shadow-lg"
            style={{ background: theme.accent }}
          >
            VS
          </div>
          <span className="text-[9px] font-black uppercase tracking-widest text-white/70">
            {titleLabel}
          </span>
        </div>

        <div className="rounded-xl bg-white/10 border border-white/15 p-4 text-right">
          <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
            BOWLER
          </p>
          <p className="font-display font-black text-2xl uppercase truncate mt-0.5">
            {rightName}
          </p>
          <p className="text-xs font-semibold text-white/75 truncate">{rightSub}</p>
        </div>
      </div>

      {lastBall && (
        <div className="rounded-xl bg-black/40 border border-amber-400/40 px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              LAST BALL RESULT · OVER {lastBall.over}.{lastBall.ballInOver}
            </p>
            <p className="text-sm font-bold text-white mt-0.5">
              {lastBall.isWicket
                ? `WICKET (${lastBall.wicketType || 'OUT'})`
                : lastBall.isBoundary6
                  ? 'MASSIVE SIX — 6 RUNS'
                  : lastBall.isBoundary4
                    ? 'BOUNDARY FOUR — 4 RUNS'
                    : lastBall.extraType !== 'none'
                      ? `${lastBall.extraType.toUpperCase()} (+${lastBall.totalRuns})`
                      : `${lastBall.runsOffBat} RUN${lastBall.runsOffBat === 1 ? '' : 'S'}`}
            </p>
          </div>
          <span
            className="px-4 py-1.5 rounded-lg font-display font-black text-xl text-slate-950"
            style={{ background: theme.accent }}
          >
            {getBallPillLabel(lastBall)}
          </span>
        </div>
      )}

      <div className="grid grid-cols-5 gap-2.5 text-center">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-white/10 border border-white/10 py-3 px-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/70">
              {s.label}
            </p>
            <p
              className="font-display font-black text-2xl tabular-nums mt-0.5"
              style={{ color: theme.accent }}
            >
              {s.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ================= ZONE E: 8-SECTOR RUNS MAP (IDs 88/89) & RUNS WAGONWHEEL (IDs 90/91) =================
export function RunsMapChart({
  balls,
  title,
  theme,
}: {
  balls: BallEvent[];
  title: string;
  theme: BroadcastThemeConfig;
}) {
  const sectors = getSectorStats(balls);
  const maxRuns = Math.max(6, ...sectors.map((s) => s.runs));
  const totalRuns = sectors.reduce((sum, s) => sum + s.runs, 0);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
      <svg viewBox="0 0 260 260" className="w-60 h-60 drop-shadow-xl shrink-0">
        <circle cx="130" cy="130" r="118" fill="#0F3D23" stroke="#FFFFFF" strokeWidth="2.5" />
        {sectors.map((s) => {
          const intensity = s.runs > 0 ? 0.25 + (s.runs / maxRuns) * 0.65 : 0.06;
          const midAngle = (s.start + s.end) / 2;
          const textPt = polarToCartesian(130, 130, 78, midAngle);
          const lblPt = polarToCartesian(130, 130, 102, midAngle);
          return (
            <g key={s.label}>
              <path
                d={describeSectorPath(130, 130, 116, s.start, s.end)}
                fill={s.runs > 0 ? theme.accent : '#14532D'}
                fillOpacity={intensity}
                stroke="#FFFFFF"
                strokeOpacity="0.45"
                strokeWidth="1"
              />
              <text
                x={textPt.x}
                y={textPt.y + 4}
                textAnchor="middle"
                fontSize="13"
                fontWeight="900"
                fill="#FFFFFF"
              >
                {s.runs}
              </text>
              <text
                x={lblPt.x}
                y={lblPt.y + 2}
                textAnchor="middle"
                fontSize="6.5"
                fontWeight="800"
                fill="#FEF08A"
              >
                {s.label}
              </text>
            </g>
          );
        })}
        <rect x="125" y="112" width="10" height="36" rx="2" fill="#E5C07B" stroke="#78350F" />
      </svg>

      <div className="flex-1 w-full space-y-2">
        <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
          <span className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5" /> {title}
          </span>
          <span className="text-sm font-black tabular-nums">{totalRuns} BAT RUNS</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-xs">
          {sectors.map((s) => (
            <div
              key={s.label}
              className="flex items-center justify-between rounded-lg bg-white/8 px-2.5 py-1.5"
            >
              <span className="text-white/80 font-bold text-[11px]">{s.label}</span>
              <span className="font-black tabular-nums" style={{ color: theme.accent }}>
                {s.runs}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function RunsWagonWheelChart({
  balls,
  title,
  theme,
}: {
  balls: BallEvent[];
  title: string;
  theme: BroadcastThemeConfig;
}) {
  const sectors = getSectorStats(balls);
  const ones = balls.filter((b) => b.runsOffBat === 1).length;
  const twos = balls.filter((b) => b.runsOffBat === 2).length;
  const threes = balls.filter((b) => b.runsOffBat === 3).length;
  const fours = balls.filter((b) => b.isBoundary4).length;
  const sixes = balls.filter((b) => b.isBoundary6).length;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
      <svg viewBox="0 0 260 260" className="w-60 h-60 drop-shadow-xl shrink-0">
        <circle cx="130" cy="130" r="118" fill="#15803D" stroke="#FFFFFF" strokeWidth="2.5" />
        <circle
          cx="130"
          cy="130"
          r="66"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeDasharray="4 4"
          opacity="0.65"
        />
        {sectors.map((s) => {
          const edge = polarToCartesian(130, 130, 118, s.start);
          const badgePt = polarToCartesian(130, 130, 102, (s.start + s.end) / 2);
          return (
            <g key={s.label}>
              <line
                x1="130"
                y1="130"
                x2={edge.x}
                y2={edge.y}
                stroke="#FFFFFF"
                strokeOpacity="0.22"
                strokeWidth="1"
              />
              {s.runs > 0 && (
                <g>
                  <circle cx={badgePt.x} cy={badgePt.y} r="11" fill="rgba(10,10,16,0.8)" />
                  <text
                    x={badgePt.x}
                    y={badgePt.y + 3.5}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="900"
                    fill="#FDE047"
                  >
                    {s.runs}
                  </text>
                </g>
              )}
            </g>
          );
        })}
        <rect x="125" y="112" width="10" height="36" rx="2" fill="#E5C07B" />
        {balls
          .filter((b) => b.runsOffBat > 0)
          .map((b) => {
            const rad = (b.wagonAngle * Math.PI) / 180;
            const len = Math.min(1, Math.max(0.2, b.wagonDistance)) * 108;
            const x2 = 130 + Math.cos(rad) * len;
            const y2 = 130 + Math.sin(rad) * len;
            const stroke = b.isBoundary6
              ? '#FACC15'
              : b.isBoundary4
                ? '#38BDF8'
                : '#FFFFFF';
            return (
              <line
                key={b.id}
                x1="130"
                y1="130"
                x2={x2}
                y2={y2}
                stroke={stroke}
                strokeWidth={b.isBoundary6 ? 3 : b.isBoundary4 ? 2.4 : 1.5}
                strokeLinecap="round"
                opacity="0.95"
              />
            );
          })}
      </svg>

      <div className="flex-1 w-full space-y-3">
        <p className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5" /> {title}
        </p>
        <div className="grid grid-cols-5 gap-2 text-center">
          {[
            { k: '1s', v: ones, c: '#FFFFFF' },
            { k: '2s', v: twos, c: '#FFFFFF' },
            { k: '3s', v: threes, c: '#FFFFFF' },
            { k: '4s', v: fours, c: '#38BDF8' },
            { k: '6s', v: sixes, c: '#FACC15' },
          ].map((item) => (
            <div key={item.k} className="rounded-lg bg-white/10 py-2 px-1">
              <p className="text-[10px] font-bold text-white/70">{item.k}</p>
              <p className="font-display font-black text-xl tabular-nums" style={{ color: item.c }}>
                {item.v}
              </p>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 text-[11px] font-bold text-white/85 pt-1">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-1 bg-[#FACC15] inline-block" /> Sixes
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-1 bg-[#38BDF8] inline-block" /> Fours
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-1 bg-white inline-block" /> 1s–3s
          </span>
        </div>
        <p className="text-[11px] text-white/65">
          Outer badges display total runs scored in each field sector.
        </p>
      </div>
    </div>
  );
}

// Helper: compute player stats against opponent teams across tournament matches
export function computePlayerAgainstTeams(
  state: CricketSuiteState,
  playerId: string,
  role: 'batting' | 'bowling',
  tournamentId?: string
): { opponent: string; statA: string; statB: string }[] {
  const teamMap = new Map(state.teams.map((t) => [t.id, t]));
  const bucket = new Map<
    string,
    { oppName: string; runs: number; balls: number; fours: number; sixes: number; wickets: number; conceded: number; legalBowled: number }
  >();

  for (const m of state.matches) {
    if (tournamentId && m.tournamentId !== tournamentId) continue;
    for (const inn of m.innings) {
      if (role === 'batting') {
        const faced = inn.balls.filter((b) => b.strikerId === playerId);
        if (faced.length === 0) continue;
        const opp = teamMap.get(inn.bowlingTeamId);
        const oppId = opp?.id || inn.bowlingTeamId;
        const cur = bucket.get(oppId) || {
          oppName: opp?.name || 'Opponent',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          wickets: 0,
          conceded: 0,
          legalBowled: 0,
        };
        for (const b of faced) {
          cur.runs += b.runsOffBat;
          if (b.extraType !== 'WD') cur.balls += 1;
          if (b.isBoundary4) cur.fours += 1;
          if (b.isBoundary6) cur.sixes += 1;
        }
        bucket.set(oppId, cur);
      } else {
        const bowled = inn.balls.filter((b) => b.bowlerId === playerId);
        if (bowled.length === 0) continue;
        const opp = teamMap.get(inn.battingTeamId);
        const oppId = opp?.id || inn.battingTeamId;
        const cur = bucket.get(oppId) || {
          oppName: opp?.name || 'Opponent',
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          wickets: 0,
          conceded: 0,
          legalBowled: 0,
        };
        for (const b of bowled) {
          if (b.isLegal) cur.legalBowled += 1;
          if (b.extraType !== 'BYE' && b.extraType !== 'LB') cur.conceded += b.totalRuns;
          if (b.isWicket && b.wicketType !== 'Run Out') cur.wickets += 1;
        }
        bucket.set(oppId, cur);
      }
    }
  }

  return Array.from(bucket.values()).map((v) =>
    role === 'batting'
      ? {
          opponent: v.oppName,
          statA: `${v.runs} (${v.balls}b)`,
          statB: `${v.fours}x4 ${v.sixes}x6`,
        }
      : {
          opponent: v.oppName,
          statA: `${v.wickets}/${v.conceded}`,
          statB: `(${formatOvers(v.legalBowled)} ov)`,
        }
  );
}

// Helper: get player's match batting & bowling line from a specific match
export function getPlayerMatchSummary(
  match: CricketMatch | undefined,
  playerId: string,
  teamMap: Map<string, Team>,
  state: CricketSuiteState,
  tournament?: Tournament
) {
  let batRow: ReturnType<typeof computeBattingCard>[number] | undefined;
  let bowlRow: ReturnType<typeof computeBowlingCard>[number] | undefined;
  if (match) {
    for (const inn of match.innings) {
      const bCard = computeBattingCard(inn, teamMap.get(inn.battingTeamId));
      const foundBat = bCard.find((r) => r.playerId === playerId && (r.balls > 0 || r.runs > 0));
      if (foundBat) batRow = foundBat;
      const bwCard = computeBowlingCard(inn, teamMap.get(inn.bowlingTeamId));
      const foundBowl = bwCard.find((r) => r.playerId === playerId);
      if (foundBowl) bowlRow = foundBowl;
    }
  }
  const tourStat = computeTournamentStats(state, tournament?.id).find(
    (s) => s.playerId === playerId
  );
  return { batRow, bowlRow, tourStat };
}
