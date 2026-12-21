import { memo } from 'react';
import type {
  ScoreboardBottomNeedInfo,
  ScoreboardPatiBanner,
  TataIplEventBanner,
  TataIplWinnerInfo,
} from './TataIplScoreboardBar';
import type { ProScoreboardBallDot } from './ProScoreboardBar';

export const ICE_BLUE_DEFAULT_LOGO_URL =
  '/assets/aistudio/STAR_EVENT_2.0_LOGO_PNG_0ff1b333.png';

export interface IceBlueProScoreboardBarProps {
  batTeamName: string;
  batTeamCode: string;
  batTeamLogo?: string;
  bowlTeamName: string;
  bowlTeamCode: string;
  bowlTeamLogo?: string;
  showTeamLogo?: boolean;
  runs: number;
  wickets: number;
  oversText: string;
  maxOvers?: number;
  crr: string;
  rrr?: string;
  target?: number | null;
  needRuns?: number | null;
  needBalls?: number | null;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  balls: ProScoreboardBallDot[];
  showBalls?: boolean;
  /** Preview / zero-pad formatting: shows 00-0, OVERS 00, 00 runs/balls, 0-00 */
  zeroPadScores?: boolean;
  /** Always render the Star Event 2.0 circular logo on both left and right wings */
  forceDefaultLogo?: boolean;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  activeEvent?: TataIplEventBanner | null;
  compact?: boolean;
}

function padTwo(value: number): string {
  const safe = Math.max(0, Math.floor(Number(value) || 0));
  return safe < 10 ? `0${safe}` : String(safe);
}

function renderWingLogo(
  logoUrl: string | undefined,
  alt: string,
  compact: boolean,
  forceDefaultLogo: boolean
) {
  const resolved = forceDefaultLogo
    ? ICE_BLUE_DEFAULT_LOGO_URL
    : logoUrl?.trim() || ICE_BLUE_DEFAULT_LOGO_URL;
  const imgSize = compact ? 'h-10 w-10 sm:h-11 sm:w-11' : 'h-[58px] w-[58px]';
  return (
    <div
      className="relative flex items-center justify-center h-full w-full overflow-hidden"
      style={{
        background:
          'linear-gradient(155deg, #FFFFFF 0%, #E7EEF8 42%, #CAD7E9 74%, #F2F6FC 100%)',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(125deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.0) 42%, rgba(12,74,166,0.12) 48%, rgba(255,255,255,0.5) 68%, rgba(255,255,255,0.0) 100%)',
        }}
      />
      <img
        src={resolved}
        alt={alt}
        loading="eager"
        decoding="async"
        className={`${imgSize} relative z-10 rounded-full object-contain drop-shadow-[0_2px_4px_rgba(0,18,56,0.3)]`}
      />
    </div>
  );
}

function renderBallBadge(ball: ProScoreboardBallDot, compact: boolean) {
  const raw = String(ball.label || '0').trim().toUpperCase();
  const isDot =
    (raw === '0' || raw === '•' || raw === '.') &&
    !ball.isWicket &&
    !ball.isBoundary4 &&
    !ball.isBoundary6 &&
    !ball.isExtra;

  if (isDot) {
    return (
      <span
        key={ball.id}
        className={`inline-flex items-center justify-center shrink-0 rounded-full ${
          compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
        }`}
        style={{
          background:
            'radial-gradient(circle at 35% 30%, #FEF08A 0%, #F59E0B 55%, #B45309 100%)',
          boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.65), 0 1px 2px rgba(0,0,0,0.28)',
        }}
        title="Dot ball"
      />
    );
  }

  let bg = 'linear-gradient(180deg, #FFFFFF 0%, #DDE6F2 100%)';
  let border = '#475569';
  let color = '#09090B';

  if (ball.isBoundary4 || raw === '4') {
    bg = 'linear-gradient(180deg, #FDE047 0%, #F59E0B 100%)';
    border = '#B45309';
    color = '#09090B';
  } else if (ball.isBoundary6 || raw === '6') {
    bg = 'linear-gradient(180deg, #22C55E 0%, #15803D 100%)';
    border = '#14532D';
    color = '#FFFFFF';
  } else if (ball.isWicket || raw === 'W' || raw === 'OUT') {
    bg = 'linear-gradient(180deg, #EF4444 0%, #B91C1C 100%)';
    border = '#7F1D1D';
    color = '#FFFFFF';
  } else if (ball.isExtra || raw.includes('WD') || raw.includes('NB')) {
    bg = 'linear-gradient(180deg, #3B82F6 0%, #1D4ED8 100%)';
    border = '#1E3A8A';
    color = '#FFFFFF';
  }

  return (
    <span
      key={ball.id}
      className={`inline-flex items-center justify-center shrink-0 font-display font-black leading-none tabular-nums ${
        compact
          ? 'min-w-[20px] h-[20px] px-1 text-[11px] rounded-[4px]'
          : 'min-w-[26px] h-[25px] px-1.5 text-[14px] rounded-[5px]'
      }`}
      style={{
        background: bg,
        border: `1.5px solid ${border}`,
        color,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6), 0 1px 2px rgba(0,18,56,0.22)',
      }}
    >
      {raw}
    </span>
  );
}

function IceBlueProScoreboardBarInner({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  showTeamLogo = true,
  runs,
  wickets,
  oversText,
  crr,
  batter1Name,
  batter1Runs,
  batter1Balls,
  batter2Name,
  batter2Runs,
  batter2Balls,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  balls,
  showBalls = true,
  zeroPadScores = false,
  forceDefaultLogo = false,
  winnerInfo,
  patiBanner,
  bottomNeed,
  activeEvent,
  compact = false,
}: IceBlueProScoreboardBarProps) {
  const safeBatCode = (batTeamCode || 'MWD').trim().toUpperCase().slice(0, 6);
  const scoreRunsText = zeroPadScores ? padTwo(runs) : String(Math.max(0, runs));
  const scoreText = `${scoreRunsText}-${Math.max(0, wickets)}`;
  const displayOvers =
    zeroPadScores && (oversText === '0.0' || oversText === '0' || !oversText)
      ? '00'
      : oversText || '00';
  const displayCrr = crr && crr !== 'NaN' ? crr : '0.00';

  const b1Name = (batter1Name || 'PAPYA').toUpperCase();
  const b2Name = (batter2Name || 'SURAJ').toUpperCase();
  const b1Runs = zeroPadScores ? padTwo(batter1Runs) : String(Math.max(0, batter1Runs));
  const b1Balls = zeroPadScores ? padTwo(batter1Balls) : String(Math.max(0, batter1Balls));
  const b2Runs = zeroPadScores ? padTwo(batter2Runs) : String(Math.max(0, batter2Runs));
  const b2Balls = zeroPadScores ? padTwo(batter2Balls) : String(Math.max(0, batter2Balls));

  const safeBowler = (bowlerName || 'CRUSHYY').toUpperCase();
  const displayFigs = zeroPadScores && (!bowlerFigs || bowlerFigs === '0-0') ? '0-00' : bowlerFigs || '0-00';
  const displayBowlerOvers = bowlerOvers || '0.0';

  const visibleBalls = balls.slice(-6);

  const eventBanner = activeEvent
    ? (() => {
        const u = activeEvent.type.replace(/!+/g, '').toUpperCase();
        if (u === 'FOUR' || u === '4') return { label: 'FOUR · 4 RUNS', bg: 'linear-gradient(90deg, #002D7A, #F59E0B, #002D7A)', color: '#FFFFFF' };
        if (u === 'SIX' || u === '6') return { label: 'SIX · MAXIMUM', bg: 'linear-gradient(90deg, #064E3B, #16A34A, #064E3B)', color: '#FFFFFF' };
        if (u === 'WICKET' || u === 'OUT') return { label: 'WICKET!', bg: 'linear-gradient(90deg, #7F1D1D, #DC2626, #7F1D1D)', color: '#FFFFFF' };
        if (u.includes('NO')) return { label: 'NO BALL · FREE HIT', bg: 'linear-gradient(90deg, #002D7A, #2563EB, #002D7A)', color: '#FFFFFF' };
        if (u.includes('WIDE')) return { label: 'WIDE BALL', bg: 'linear-gradient(90deg, #002D7A, #0284C7, #002D7A)', color: '#FFFFFF' };
        return { label: u, bg: 'linear-gradient(90deg, #001B4E, #0057C2, #001B4E)', color: '#FFFFFF' };
      })()
    : null;

  const bottomStripText =
    winnerInfo?.summaryLine ||
    winnerInfo?.headline ||
    (bottomNeed
      ? `${bottomNeed.middleTop} ${bottomNeed.runsValue} ${bottomNeed.middleBottom} ${bottomNeed.ballsValue}`
          .replace(/\s+/g, ' ')
          .trim()
      : null);

  return (
    <div
      className={`w-full mx-auto select-none font-display ${
        compact ? 'max-w-[920px]' : 'max-w-[1440px]'
      }`}
      style={{ contain: 'layout style' }}
    >
      {/* Optional full-bar event/pati banner above main pill */}
      {(eventBanner || patiBanner) && !compact && (
        <div className="mb-1.5 flex justify-center">
          <div
            className="px-6 py-1 rounded-full border border-sky-200/80 shadow-lg text-sm font-black uppercase tracking-wider"
            style={{
              background: eventBanner?.bg || 'linear-gradient(90deg, #001D52 0%, #0052B4 50%, #001D52 100%)',
              color: eventBanner?.color || '#FFFFFF',
            }}
          >
            {eventBanner ? eventBanner.label : patiBanner?.headline}
          </div>
        </div>
      )}

      {/* Main Glossy Ice-Silver & Royal-Navy Pill Bar */}
      <div
        className={`relative w-full overflow-hidden flex items-stretch ${
          compact ? 'h-[62px] rounded-[12px] p-[2.5px]' : 'h-[82px] rounded-[16px] p-[3px]'
        }`}
        style={{
          background:
            'linear-gradient(180deg, #0D3566 0%, #00153A 28%, #000B24 72%, #0B2D5C 100%)',
          border: '2px solid #0E294D',
          boxShadow:
            'inset 0 1px 0 rgba(219,234,254,0.85), inset 0 -1px 0 rgba(125,211,252,0.45), 0 10px 26px rgba(0,10,36,0.55)',
        }}
      >
        {/* Top subtle glossy glass rim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-4 h-[2px] rounded-full opacity-80"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(224,242,254,0.95) 20%, rgba(255,255,255,1) 50%, rgba(224,242,254,0.95) 80%, transparent 100%)',
          }}
        />

        <div className="relative z-10 flex w-full h-full items-stretch gap-[3px]">
          {/* 1. LEFT WING: Team / Star Event 2.0 Logo */}
          {showTeamLogo && (
            <div
              className={`shrink-0 overflow-hidden ${
                compact
                  ? 'w-[74px] sm:w-[92px] rounded-l-[9px] rounded-r-[4px]'
                  : 'w-[128px] rounded-l-[12px] rounded-r-[6px]'
              }`}
              style={{
                border: '1px solid #C5D4E8',
                boxShadow: 'inset 0 1px 0 #FFFFFF',
              }}
            >
              {renderWingLogo(batTeamLogo, batTeamName || safeBatCode, compact, forceDefaultLogo)}
            </div>
          )}

          {/* 2. LEFT-CENTER: Team Code + Score + OVERS + CRR */}
          <div className="flex flex-col shrink-0 min-w-0" style={{ width: compact ? '31%' : '30%' }}>
            {/* Top half: White Score Box fused with Glossy Royal-Blue OVERS tab */}
            <div className="flex items-stretch flex-1 min-h-0">
              <div
                className={`flex items-center justify-between gap-1.5 flex-[1.15] min-w-0 ${
                  compact ? 'px-2' : 'px-3.5'
                } ${showTeamLogo ? '' : compact ? 'rounded-tl-[9px]' : 'rounded-tl-[12px]'}`}
                style={{
                  background:
                    'linear-gradient(180deg, #FFFFFF 0%, #EEF4FC 54%, #CBD7E8 100%)',
                  boxShadow: 'inset 0 1px 0 #FFFFFF',
                }}
              >
                <span
                  className={`font-black uppercase tracking-tight text-[#071127] shrink-0 ${
                    compact ? 'text-[12px] sm:text-[13px]' : 'text-[19px]'
                  }`}
                >
                  {safeBatCode}
                </span>
                <span
                  className={`font-black tracking-tight leading-none text-[#071127] tabular-nums whitespace-nowrap ${
                    compact ? 'text-[18px] sm:text-[21px]' : 'text-[34px]'
                  }`}
                >
                  {scoreText}
                </span>
              </div>

              <div
                className={`relative flex items-center justify-center gap-1.5 flex-[0.95] min-w-0 overflow-hidden ${
                  compact ? 'px-2 rounded-tr-[6px] rounded-bl-[4px]' : 'px-3 rounded-tr-[10px] rounded-bl-[6px]'
                }`}
                style={{
                  background:
                    'linear-gradient(180deg, #0077E6 0%, #0054BF 44%, #002F82 100%)',
                  boxShadow:
                    'inset 0 1px 0 rgba(191,219,254,0.85), inset 0 -1px 0 rgba(0,18,64,0.6)',
                }}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 inset-x-0 h-[44%]"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.03) 100%)',
                  }}
                />
                <span
                  className={`relative z-10 font-extrabold uppercase tracking-wide text-white/95 ${
                    compact ? 'text-[9px] sm:text-[10px]' : 'text-[14px]'
                  }`}
                >
                  OVERS
                </span>
                <span
                  className={`relative z-10 font-black leading-none text-white tabular-nums ${
                    compact ? 'text-[14px] sm:text-[16px]' : 'text-[23px]'
                  }`}
                >
                  {displayOvers}
                </span>
              </div>
            </div>

            {/* Bottom half: Deep Midnight Navy CURRENT RUN RATE bar */}
            <div
              className={`flex items-center justify-center gap-2 ${
                compact ? 'h-[20px] px-2 text-[9px] sm:text-[10px]' : 'h-[26px] px-3 text-[13px]'
              }`}
              style={{
                background:
                  'linear-gradient(180deg, #021C4D 0%, #000E2B 100%)',
              }}
            >
              {bottomStripText ? (
                <span className="italic font-extrabold uppercase tracking-wider text-[#FDE047] truncate">
                  {bottomStripText}
                </span>
              ) : (
                <>
                  <span className="italic font-extrabold uppercase tracking-wider text-white/95">
                    CURRENT RUN RATE
                  </span>
                  <span className="font-black text-white tabular-nums">
                    {displayCrr}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* 3. CENTER: Crisp White/Silver Batters Card */}
          <div
            className={`flex flex-col flex-1 min-w-0 overflow-hidden ${
              compact ? 'rounded-[7px]' : 'rounded-[10px]'
            }`}
            style={{
              background: '#FFFFFF',
              border: '1px solid #C5D4E8',
              boxShadow: 'inset 0 1px 0 #FFFFFF',
            }}
          >
            {/* Batter 1 */}
            <div
              className={`flex-1 min-h-0 flex items-center justify-between gap-2 ${
                compact ? 'px-2.5' : 'px-4'
              }`}
              style={{
                background:
                  strikerIndex === 1
                    ? 'linear-gradient(180deg, #FFFFFF 0%, #EFF4FC 100%)'
                    : 'linear-gradient(180deg, #E8EFF8 0%, #DCE6F2 100%)',
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`inline-block shrink-0 ${
                    strikerIndex === 1 ? 'opacity-100' : 'opacity-0'
                  } ${compact ? 'text-[9px]' : 'text-[12px]'} text-[#0A0F1F]`}
                >
                  ▶
                </span>
                <span
                  className={`font-black uppercase tracking-tight text-[#071127] truncate ${
                    compact ? 'text-[11px] sm:text-[13px]' : 'text-[20px]'
                  }`}
                >
                  {b1Name}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                <span
                  className={`font-black leading-none text-[#071127] ${
                    compact ? 'text-[14px] sm:text-[16px]' : 'text-[25px]'
                  }`}
                >
                  {b1Runs}
                </span>
                <span
                  className={`font-bold leading-none text-[#1E293B] ${
                    compact ? 'text-[10px] sm:text-[11px] min-w-[16px]' : 'text-[16px] min-w-[24px]'
                  } text-right`}
                >
                  {b1Balls}
                </span>
              </div>
            </div>

            <div className="h-[1px] w-full bg-[#C7D4E5]" />

            {/* Batter 2 */}
            <div
              className={`flex-1 min-h-0 flex items-center justify-between gap-2 ${
                compact ? 'px-2.5' : 'px-4'
              }`}
              style={{
                background:
                  strikerIndex === 2
                    ? 'linear-gradient(180deg, #FFFFFF 0%, #EFF4FC 100%)'
                    : 'linear-gradient(180deg, #E2EBF6 0%, #D3DFEE 100%)',
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`inline-block shrink-0 ${
                    strikerIndex === 2 ? 'opacity-100' : 'opacity-0'
                  } ${compact ? 'text-[9px]' : 'text-[12px]'} text-[#0A0F1F]`}
                >
                  ▶
                </span>
                <span
                  className={`font-black uppercase tracking-tight text-[#071127] truncate ${
                    compact ? 'text-[11px] sm:text-[13px]' : 'text-[20px]'
                  }`}
                >
                  {b2Name}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                <span
                  className={`font-black leading-none text-[#071127] ${
                    compact ? 'text-[14px] sm:text-[16px]' : 'text-[25px]'
                  }`}
                >
                  {b2Runs}
                </span>
                <span
                  className={`font-bold leading-none text-[#1E293B] ${
                    compact ? 'text-[10px] sm:text-[11px] min-w-[16px]' : 'text-[16px] min-w-[24px]'
                  } text-right`}
                >
                  {b2Balls}
                </span>
              </div>
            </div>
          </div>

          {/* 4. RIGHT-CENTER: Glossy Royal-Blue Bowler Header + Ball Badges */}
          <div
            className={`flex flex-col shrink-0 overflow-hidden ${
              compact ? 'w-[28%] rounded-[7px]' : 'w-[26%] rounded-[10px]'
            }`}
            style={{
              border: '1px solid #93C5FD',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45)',
            }}
          >
            {/* Top half: Bowler header */}
            <div
              className={`relative flex-1 min-h-0 flex items-center justify-between gap-2 overflow-hidden ${
                compact ? 'px-2.5' : 'px-3.5'
              }`}
              style={{
                background:
                  'linear-gradient(180deg, #0077E6 0%, #004EB5 48%, #002C7A 100%)',
              }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 inset-x-0 h-[44%]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.02) 100%)',
                }}
              />
              <span
                className={`relative z-10 font-black uppercase tracking-tight text-white truncate ${
                  compact ? 'text-[11px] sm:text-[13px]' : 'text-[19px]'
                }`}
              >
                {safeBowler}
              </span>
              <div className="relative z-10 flex items-baseline gap-1.5 shrink-0 tabular-nums">
                <span
                  className={`font-black leading-none text-white ${
                    compact ? 'text-[13px] sm:text-[15px]' : 'text-[23px]'
                  }`}
                >
                  {displayFigs}
                </span>
                <span
                  className={`font-bold leading-none text-sky-100 ${
                    compact ? 'text-[10px] sm:text-[11px]' : 'text-[15px]'
                  }`}
                >
                  {displayBowlerOvers}
                </span>
              </div>
            </div>

            {/* Bottom half: White/Silver Ball Badges strip */}
            <div
              className={`flex-1 min-h-0 flex items-center gap-1.5 overflow-hidden ${
                compact ? 'px-2' : 'px-3'
              }`}
              style={{
                background:
                  'linear-gradient(180deg, #FFFFFF 0%, #E7EEF8 60%, #CFDCEB 100%)',
              }}
            >
              {showBalls && visibleBalls.length > 0 ? (
                visibleBalls.map((ball) => renderBallBadge(ball, compact))
              ) : (
                <span
                  className={`font-extrabold uppercase tracking-wider text-slate-500 ${
                    compact ? 'text-[9px]' : 'text-[12px]'
                  }`}
                >
                  THIS OVER · 0.0
                </span>
              )}
            </div>
          </div>

          {/* 5. RIGHT WING: Bowling Team / Star Event 2.0 Logo */}
          {showTeamLogo && (
            <div
              className={`shrink-0 overflow-hidden ${
                compact
                  ? 'w-[74px] sm:w-[92px] rounded-r-[9px] rounded-l-[4px]'
                  : 'w-[128px] rounded-r-[12px] rounded-l-[6px]'
              }`}
              style={{
                border: '1px solid #C5D4E8',
                boxShadow: 'inset 0 1px 0 #FFFFFF',
              }}
            >
              {renderWingLogo(bowlTeamLogo, bowlTeamName || bowlTeamCode, compact, forceDefaultLogo)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const IceBlueProScoreboardBar = memo(IceBlueProScoreboardBarInner);
