import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import { ScoreboardEventLineStrip } from './ScoreboardEventLineStrip';
import type {
  ScoreboardBottomNeedInfo,
  ScoreboardPatiBanner,
  TataIplEventBanner,
  TataIplWinnerInfo,
} from './TataIplScoreboardBar';

export interface IsplScoreboardBarProps {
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
  inningsNumber?: 1 | 2;
  crr: string;
  rrr?: string;
  target?: number | null;
  needRuns?: number | null;
  needBalls?: number | null;
  batter1Name: string;
  batter1Runs?: number | string;
  batter1Balls?: number | string;
  batter1Photo?: string;
  batter2Name: string;
  batter2Runs?: number | string;
  batter2Balls?: number | string;
  batter2Photo?: string;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  bowlerPhoto?: string;
  showPlayerPhoto?: boolean;
  balls?: ProScoreboardBallDot[];
  tickerTitle?: string;
  activeEvent?: TataIplEventBanner | null;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  compact?: boolean;
}

/**
 * Exact 1280px stage measurements derived directly from the reference 1920x1080 PNG (÷ 1.5):
 * - Visible bar width: 1895px → 1264px (centered on 1280px stage)
 * - Bar height: 113px → 75px, rounded 9px, crisp 1px outer white edge
 * - Team logo slots: 70px (rendered cleanly without circle fill or stroke border when logo exists)
 * - Team zone: 357px → 238px | Card 1: 287px → 191px | Gap: 20px → 13px
 * - Card 2: 304px → 203px | Center CRR zone: 191px → 127px | Card 3 (Bowler): 515px → 343px
 * - Silver cards: h=105px → 70px (flush inner 69px), bright pearl-left (#F5F4F2) → cool slate-right (#C5CACD)
 * - 6 ball slots: 42px → 28px squares, 6px → 4px gap, rounded 4px, subtle left-to-right matte gray
 */
const BASE_WIDTH = 1264;
const BASE_HEIGHT = 75;
const FONT_CONDENSED = "'Roboto Condensed', 'Oswald', 'Montserrat', system-ui, sans-serif";

function resolveIsplEvent(
  type: string,
  batTeamCode: string,
  bowlTeamCode: string,
  strikerName: string,
  bowlerName: string,
  customCaption?: string
): {
  label: string;
  badge: string;
  caption: string;
  bg: string;
  badgeBg: string;
  badgeText: string;
} {
  const normalized = String(type || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const cleanCaption = customCaption ? customCaption.replace(/!+/g, '').trim() : '';

  if (normalized === 'WICKET' || normalized === 'W' || normalized === 'OUT') {
    return {
      label: 'WICKET',
      badge: `${bowlTeamCode} STRIKES`,
      caption: cleanCaption || `${bowlerName} TAKES A WICKET`,
      bg: 'linear-gradient(90deg, #7F1D1D 0%, #DC2626 50%, #7F1D1D 100%)',
      badgeBg: '#FFFFFF',
      badgeText: '#991B1B',
    };
  }
  if (normalized === 'SIX' || normalized === '6') {
    return {
      label: 'SIX',
      badge: `${batTeamCode} · 6 RUNS`,
      caption: cleanCaption || `${strikerName} · MAXIMUM SIX`,
      bg: 'linear-gradient(90deg, #4C1D95 0%, #7C3AED 50%, #4C1D95 100%)',
      badgeBg: '#FACC15',
      badgeText: '#0F172A',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      label: 'FOUR',
      badge: `${batTeamCode} · 4 RUNS`,
      caption: cleanCaption || `${strikerName} · BOUNDARY`,
      bg: 'linear-gradient(90deg, #1E3A8A 0%, #2563EB 50%, #1E3A8A 100%)',
      badgeBg: '#FFFFFF',
      badgeText: '#1E3A8A',
    };
  }
  if (normalized.includes('FREE')) {
    return {
      label: 'FREE HIT',
      badge: 'BONUS BALL',
      caption: cleanCaption || 'NO DISMISSAL OFF THE BAT',
      bg: 'linear-gradient(90deg, #065F46 0%, #059669 50%, #065F46 100%)',
      badgeBg: '#FEF08A',
      badgeText: '#064E3B',
    };
  }
  if (normalized.includes('NO')) {
    return {
      label: 'NO BALL',
      badge: 'EXTRA +1',
      caption: cleanCaption || 'FREE HIT COMING UP',
      bg: 'linear-gradient(90deg, #9A3412 0%, #EA580C 50%, #9A3412 100%)',
      badgeBg: '#FFFFFF',
      badgeText: '#9A3412',
    };
  }
  if (normalized.includes('WIDE')) {
    return {
      label: 'WIDE BALL',
      badge: 'EXTRA +1',
      caption: cleanCaption || '+1 EXTRA RUN',
      bg: 'linear-gradient(90deg, #334155 0%, #475569 50%, #334155 100%)',
      badgeBg: '#FACC15',
      badgeText: '#0F172A',
    };
  }
  return {
    label: String(type || 'EVENT').replace(/!+/g, '').toUpperCase(),
    badge: 'ISPL LIVE',
    caption: cleanCaption || `${batTeamCode} VS ${bowlTeamCode}`,
    bg: 'linear-gradient(90deg, #27272A 0%, #52525B 50%, #27272A 100%)',
    badgeBg: '#FACC15',
    badgeText: '#09090B',
  };
}

function IsplTeamEmblem({
  code,
  name,
  logo,
  showTeamLogo,
}: {
  code: string;
  name: string;
  logo?: string;
  showTeamLogo?: boolean;
  animated?: boolean;
}) {
  const short = (code || name || 'TM').slice(0, 4).toUpperCase();
  const hasLogo = Boolean(showTeamLogo && logo);
  return (
    <div
      className="relative z-10 w-[70px] h-[70px] flex items-center justify-center overflow-hidden shrink-0"
      style={
        hasLogo
          ? { background: 'transparent' }
          : { background: '#18181B', borderRadius: '9999px' }
      }
    >
      {hasLogo ? (
        <img
          src={logo}
          alt={name || short}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain"
        />
      ) : (
        <span
          className="font-black uppercase text-white leading-none tracking-tight text-center px-1"
          style={{ fontSize: short.length > 3 ? 16 : 18 }}
        >
          {short}
        </span>
      )}
    </div>
  );
}

/**
 * Flush bottom-left portrait with NO circular container box, matching the exact PNG cutout feel.
 * Pops cleanly ~9px above the bar top edge (13px at 1920px) when a real photo is supplied.
 */
function IsplPlayerPortrait({
  name,
  photoUrl,
  showPlayerPhoto,
}: {
  name: string;
  photoUrl?: string;
  showPlayerPhoto?: boolean;
}) {
  if (showPlayerPhoto && photoUrl) {
    return (
      <div
        className="relative z-10 shrink-0 w-[68px] h-[79px] -mt-[10px] self-end flex items-end justify-center overflow-hidden pointer-events-none select-none"
        aria-hidden="true"
      >
        <img
          src={photoUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain object-bottom"
          style={{
            filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.22))',
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="relative z-10 shrink-0 w-[62px] h-[69px] self-end flex items-end justify-center overflow-hidden pointer-events-none select-none"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 72"
        className="w-[62px] h-[66px]"
        fill="none"
      >
        <defs>
          <linearGradient id="isplBustGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4B5563" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#1F2937" stopOpacity="0.94" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="24" r="13.5" fill="url(#isplBustGrad)" />
        <path
          d="M7 72c0-15.5 11.2-25.5 25-25.5S57 56.5 57 72H7z"
          fill="url(#isplBustGrad)"
        />
      </svg>
    </div>
  );
}

function CricketBatIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-[17px] h-[17px] shrink-0"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M17.2 6.8 21.2 2.8"
        stroke="#4B3B2B"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M18.2 5.8 20.6 3.4"
        stroke="#27272A"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M14.7 5.5a1.2 1.2 0 0 1 1.7 0l2.1 2.1a1.2 1.2 0 0 1 0 1.7L8.4 19.4a2.2 2.2 0 0 1-3.1 0l-0.7-0.7a2.2 2.2 0 0 1 0-3.1l10.1-10.1z"
        fill="#D6C2A3"
        stroke="#6B5A45"
        strokeWidth="1.2"
      />
      <path
        d="M15.4 7.8 7.6 15.6"
        stroke="#F5EBDC"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CricketBallIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-[13px] h-[13px] shrink-0"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10.5" fill="#C81E1E" />
      <ellipse cx="9" cy="8.5" rx="3" ry="1.8" fill="#EF4444" opacity="0.55" transform="rotate(-35 9 8.5)" />
      <path
        d="M7.1 5.0c3.1 4.3 3.1 9.7 0 14.0M16.9 5.0c-3.1 4.3-3.1 9.7 0 14.0"
        stroke="#FFFFFF"
        strokeWidth="1.35"
        strokeDasharray="1.8 1.5"
        fill="none"
      />
    </svg>
  );
}

const EMPTY_SLOT_FILLS = [
  '#B9B9B9',
  '#B8B8B8',
  '#B4B4B4',
  '#ABABAB',
  '#A1A1A1',
  '#A1A1A1',
];

function getBallStyle(b: ProScoreboardBallDot): { bg: string; color: string } {
  if (b.isWicket) return { bg: '#DC2626', color: '#FFFFFF' };
  if (b.isBoundary6) return { bg: '#6D28D9', color: '#FFFFFF' };
  if (b.isBoundary4) return { bg: '#1D4ED8', color: '#FFFFFF' };
  if (b.isExtra) return { bg: '#059669', color: '#FFFFFF' };
  if (b.label === '0' || b.label === '.') return { bg: '#52525B', color: '#FFFFFF' };
  return { bg: '#18181B', color: '#FFFFFF' };
}

function IsplScoreboardBarInner({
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
  inningsNumber = 1,
  crr,
  rrr,
  target = null,
  needRuns = null,
  needBalls = null,
  batter1Name,
  batter1Runs = 0,
  batter1Balls = 0,
  batter1Photo,
  batter2Name,
  batter2Runs = 0,
  batter2Balls = 0,
  batter2Photo,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  bowlerPhoto,
  showPlayerPhoto = false,
  balls = [],
  tickerTitle,
  activeEvent = null,
  winnerInfo = null,
  patiBanner = null,
  bottomNeed = null,
  compact = false,
}: IsplScoreboardBarProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    if (!compact) {
      setScale(1);
      return;
    }
    const el = outerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(Math.min(1, w / BASE_WIDTH));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [compact]);

  const rateSlides = useMemo(() => {
    const list: Array<{ label: string; value: string }> = [
      { label: 'CRR', value: crr || '00.00' },
    ];
    if (inningsNumber === 2 && target !== null && target > 0) {
      list.push({ label: 'TARGET', value: String(target) });
      if (rrr) list.push({ label: 'RRR', value: rrr });
    } else if (needRuns !== null && needBalls !== null) {
      list.push({ label: `NEED ${needRuns}`, value: `${needBalls}B` });
    }
    if (!compact && tickerTitle) {
      const cleanTitle = tickerTitle.replace(/!+/g, '').trim().toUpperCase();
      if (cleanTitle && cleanTitle !== 'CRR' && cleanTitle !== 'ISPL LIVE') {
        const words = cleanTitle.split(/\s+/);
        const top = words.slice(0, Math.min(2, words.length)).join(' ').slice(0, 14);
        const bottom = words.slice(Math.min(2, words.length)).join(' ').slice(0, 14) || 'LIVE';
        list.push({ label: top, value: bottom });
      }
    }
    return list;
  }, [crr, rrr, target, inningsNumber, needRuns, needBalls, tickerTitle, compact]);

  const [rateIdx, setRateIdx] = useState(0);
  useEffect(() => {
    setRateIdx(0);
  }, [inningsNumber]);
  useEffect(() => {
    if (compact || rateSlides.length <= 1) return;
    const id = window.setInterval(() => {
      setRateIdx((prev) => (prev + 1) % rateSlides.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [compact, rateSlides.length]);

  const activeRate = rateSlides[rateIdx % Math.max(1, rateSlides.length)] || {
    label: 'CRR',
    value: crr || '00.00',
  };

  const recentBalls = useMemo(() => {
    return balls.length > 8 ? balls.slice(-8) : balls;
  }, [balls]);

  const emptySlotCount = Math.max(0, 6 - recentBalls.length);

  const displayTeamLabel = (batTeamName || batTeamCode || 'TEAM')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();

  const strikerName = (strikerIndex === 2 ? batter2Name : batter1Name) || 'BATTER';
  const eventPreset = activeEvent
    ? resolveIsplEvent(
        activeEvent.type,
        batTeamCode,
        bowlTeamCode,
        strikerName,
        bowlerName || 'BOWLER',
        activeEvent.caption
      )
    : null;

  const activeBanner: ScoreboardPatiBanner | null = patiBanner
    ? {
        ...patiBanner,
        badge: patiBanner.badge.replace(/!+/g, ''),
        headline: patiBanner.headline.replace(/!+/g, ''),
        subline: patiBanner.subline ? patiBanner.subline.replace(/!+/g, '') : undefined,
      }
    : winnerInfo
      ? {
          kind: 'WINNER',
          badge: (winnerInfo.badge || 'WINNER').replace(/!+/g, ''),
          headline: winnerInfo.headline.replace(/!+/g, ''),
          subline: winnerInfo.summaryLine.replace(/!+/g, ''),
        }
      : null;

  // Exact charcoal bar gradient sampled from reference PNG (#4A4A4A left -> #323232 center-right)
  // with crisp 1px outer white edge matching y=949 / y=1061 / x=13 / x=1907 of the PNG.
  const capsuleStyle = {
    width: compact ? BASE_WIDTH : '100%',
    height: BASE_HEIGHT,
    borderRadius: 9,
    border: '1px solid rgba(255, 255, 255, 0.92)',
    background:
      'linear-gradient(90deg, #4A4A4A 0%, #4A4A4A 54%, #373737 61%, #323232 100%)',
    fontFamily: FONT_CONDENSED,
  };

  // Exact metallic pearl-silver gradient sampled directly from the PNG 4 corners:
  // Left (behind portrait & lower edge) bright pearl #F5F4F2 -> Right cool slate #C5CACD / #CBD0D3
  const silverCardStyle = {
    background:
      'linear-gradient(108deg, #F5F4F2 0%, #F0EEEC 30%, #E3E4E5 54%, #C5CACD 86%, #D3D7DA 100%)',
    borderRadius: 7,
  };

  const barContent = (
    <div
      className={`relative w-full select-none flex items-center pl-[5px] pr-[3px] ${
        compact ? '' : 'ispl-anim-bar-in'
      }`}
      style={capsuleStyle}
    >
      {/* Exact subtle static diagonal geometric facets matching the reference PNG charcoal texture */}
      <div
        className="absolute inset-0 rounded-[8px] overflow-hidden pointer-events-none z-0"
        aria-hidden="true"
      >
        <div
          className="absolute bottom-[-8px] left-[7%] w-[8.5%] h-[58%]"
          style={{
            background: 'rgba(255,255,255,0.085)',
            transform: 'skewX(-36deg)',
          }}
        />
        <div
          className="absolute inset-y-[-10px] left-[55%] w-[6.5%]"
          style={{
            background: 'rgba(255,255,255,0.065)',
            transform: 'skewX(-36deg)',
          }}
        />
        <div
          className="absolute top-[-8px] left-[62%] w-[5.5%] h-[56%]"
          style={{
            background: 'rgba(255,255,255,0.045)',
            transform: 'skewX(-36deg)',
          }}
        />
        <div
          className="absolute bottom-[-8px] left-[59%] w-[8.5%] h-[42%]"
          style={{
            background: 'rgba(255,255,255,0.05)',
            transform: 'skewX(-36deg)',
          }}
        />

        {/* Subtle live broadcast light sheen & thin edge glint (live overlay only) */}
        {!compact && (
          <>
            <div
              className="ispl-anim-capsule-sheen absolute inset-y-[-20%] w-[240px]"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.18) 50%, rgba(255,255,255,0) 100%)',
              }}
            />
            <div
              className="ispl-anim-border-top absolute top-0 left-0 h-[1.5px] w-[32%]"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.6) 50%, rgba(255,255,255,0) 100%)',
              }}
            />
            <div
              className="ispl-anim-border-bottom absolute bottom-0 left-0 h-[1.5px] w-[32%]"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0) 100%)',
              }}
            />
          </>
        )}
      </div>

      {/* Left Circular Team Logo Ring (70px, #000000 fill, 1.5px crisp white border) */}
      <IsplTeamEmblem
        code={batTeamCode}
        name={batTeamName}
        logo={batTeamLogo}
        showTeamLogo={showTeamLogo}
        animated={!compact}
      />

      {/* Full-Capsule Banner Mode (Toss / Winner / Versus / Tournament / Message) */}
      {activeBanner ? (
        <div
          key={`ispl-banner-${activeBanner.kind}-${activeBanner.headline}`}
          className={`relative z-10 flex-1 mx-2.5 h-[68px] flex items-center justify-between gap-4 px-5 overflow-hidden ${
            compact ? '' : 'cr-anim-lw-card'
          }`}
          style={silverCardStyle}
        >
          {!compact && (
            <div
              className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[160px] pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0) 100%)',
              }}
              aria-hidden="true"
            />
          )}
          <span className="relative z-10 px-3 py-1 rounded bg-[#27272A] text-white font-black uppercase text-[13px] tracking-wider shrink-0">
            {activeBanner.badge}
          </span>
          <div className="relative z-10 min-w-0 flex-1 text-center">
            <p className="font-black uppercase text-[#09090B] text-[24px] leading-none truncate tracking-tight">
              {activeBanner.headline}
            </p>
            {activeBanner.subline && (
              <p className="text-[13px] font-bold uppercase text-[#334155] truncate mt-0.5 tracking-wide">
                {activeBanner.subline}
              </p>
            )}
          </div>
          <span className="relative z-10 text-[13px] font-black uppercase tracking-widest text-[#334155] shrink-0">
            ISPL
          </span>
        </div>
      ) : (
        <div className="relative z-10 flex-1 min-w-0 flex items-center h-full">
          {/* Team Name + Score & Overs Zone (exact 238px matching x=130..486) */}
          <div className="flex items-center justify-between gap-2 w-[238px] shrink-0 pl-1.5 pr-4">
            <div className="min-w-0 flex-1 flex flex-col items-center justify-center text-center">
              <span
                className="font-black uppercase text-white leading-none truncate w-full tracking-wide"
                style={{ fontSize: displayTeamLabel.length > 11 ? 18 : 22 }}
              >
                {displayTeamLabel}
              </span>
              <span
                className="mt-1.5 w-[7px] h-[2.5px] bg-white"
                aria-hidden="true"
              />
            </div>

            <div className="flex flex-col items-center justify-center shrink-0 tabular-nums leading-none min-w-[78px]">
              <span className="font-black text-white text-[34px] tracking-tight leading-none">
                {compact ? (
                  `${runs}-${wickets}`
                ) : (
                  <RollingScoreText value={`${runs}-${wickets}`} />
                )}
              </span>
              <span className="font-bold text-white text-[18px] mt-1 leading-none">
                {compact ? oversText : <RollingScoreText value={oversText} />}
              </span>
            </div>
          </div>

          {/* Batter 1 Silver Card (exact 191px × 69px matching x=487..773) */}
          <div
            className="relative flex items-center h-[69px] w-[191px] shrink-0 pr-3.5 overflow-visible"
            style={silverCardStyle}
          >
            {!compact && (
              <div
                className="absolute inset-0 rounded-[7px] overflow-hidden pointer-events-none"
                aria-hidden="true"
              >
                <div
                  className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[90px]"
                  style={{
                    animationDelay: '0.2s',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.62) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            <IsplPlayerPortrait
              name={batter1Name}
              photoUrl={batter1Photo}
              showPlayerPhoto={showPlayerPhoto}
            />
            <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center items-end text-right leading-none">
              <div className="flex items-center justify-end gap-1 max-w-full">
                {strikerIndex === 1 && <CricketBatIcon />}
                <span className="font-black uppercase text-[#09090B] text-[18px] truncate tracking-tight leading-none">
                  {batter1Name || 'BATTER 1'}
                </span>
              </div>
              <div className="flex items-baseline justify-end gap-2 mt-1.5 tabular-nums">
                <span className="font-bold text-[#09090B] text-[31px] leading-none">
                  {compact ? batter1Runs : <RollingScoreText value={String(batter1Runs)} />}
                </span>
                <span className="font-semibold text-[#111827] text-[18px] leading-none">
                  {batter1Balls}
                </span>
              </div>
            </div>
          </div>

          {/* Exact 13px Dark Gap matching x=774..793 */}
          <div className="w-[13px] shrink-0" aria-hidden="true" />

          {/* Batter 2 Silver Card (exact 203px × 69px matching x=794..1097) */}
          <div
            className="relative flex items-center h-[69px] w-[203px] shrink-0 pr-3.5 overflow-visible"
            style={silverCardStyle}
          >
            {!compact && (
              <div
                className="absolute inset-0 rounded-[7px] overflow-hidden pointer-events-none"
                aria-hidden="true"
              >
                <div
                  className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[90px]"
                  style={{
                    animationDelay: '1.1s',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.62) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            <IsplPlayerPortrait
              name={batter2Name}
              photoUrl={batter2Photo}
              showPlayerPhoto={showPlayerPhoto}
            />
            <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center items-end text-right leading-none">
              <div className="flex items-center justify-end gap-1.5 max-w-full">
                {strikerIndex === 2 && <CricketBatIcon />}
                <span className="font-black uppercase text-[#09090B] text-[18px] truncate tracking-tight leading-none">
                  {batter2Name || 'BATTER 2'}
                </span>
              </div>
              <div className="flex items-baseline justify-end gap-2 mt-1.5 tabular-nums">
                <span className="font-bold text-[#09090B] text-[31px] leading-none">
                  {compact ? batter2Runs : <RollingScoreText value={String(batter2Runs)} />}
                </span>
                <span className="font-semibold text-[#111827] text-[18px] leading-none">
                  {batter2Balls}
                </span>
              </div>
            </div>
          </div>

          {/* Center CRR / RR / TARGET Dark Zone (exact 127px matching x=1098..1288) */}
          <div className="w-[127px] shrink-0 overflow-hidden flex flex-col items-center justify-center text-center leading-none tabular-nums h-[56px] px-1">
            <div
              key={`ispl-rate-${activeRate.label}-${activeRate.value}`}
              className={`flex flex-col items-center justify-center w-full ${
                compact ? '' : 'ispl-anim-rate-flip'
              }`}
            >
              <span
                className="font-black uppercase text-white tracking-wide truncate max-w-full leading-none"
                style={{ fontSize: activeRate.label.length > 7 ? 14 : 21 }}
              >
                {activeRate.label}
              </span>
              <span
                className="font-bold text-white mt-1.5 tracking-wide truncate max-w-full leading-none"
                style={{ fontSize: activeRate.value.length > 8 ? 13 : 18 }}
              >
                {activeRate.value}
              </span>
            </div>
          </div>

          {/* Bowler Silver Card (exact 343px × 69px matching x=1289..1803) OR Bottom Need Block */}
          <div
            className="relative flex-1 min-w-0 flex items-center h-[69px] pr-2.5 overflow-visible"
            style={silverCardStyle}
          >
            {!compact && (
              <div
                className="absolute inset-0 rounded-[7px] overflow-hidden pointer-events-none"
                aria-hidden="true"
              >
                <div
                  className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[115px]"
                  style={{
                    animationDelay: '2.0s',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.58) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            {bottomNeed ? (
              <div className="relative z-10 w-full h-full flex items-center justify-center gap-4 px-3 tabular-nums text-[#09090B]">
                <span className="font-black text-[34px] leading-none">{bottomNeed.runsValue}</span>
                <div className="h-9 w-[1.5px] bg-[#52525B]/50" aria-hidden="true" />
                <div className="flex flex-col items-center leading-tight">
                  <span className="font-black text-[12px] uppercase">{bottomNeed.middleTop}</span>
                  <span className="font-black text-[12px] uppercase">{bottomNeed.middleBottom}</span>
                </div>
                <div className="h-9 w-[1.5px] bg-[#52525B]/50" aria-hidden="true" />
                <span className="font-black text-[34px] leading-none">{bottomNeed.ballsValue}</span>
                <span className="font-black text-[13px] uppercase tracking-wider text-[#334155]">
                  {bottomNeed.rightLabel}
                </span>
              </div>
            ) : (
              <>
                <IsplPlayerPortrait
                  name={bowlerName}
                  photoUrl={bowlerPhoto}
                  showPlayerPhoto={showPlayerPhoto}
                />
                <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center gap-[5px] pl-1">
                  {/* Top Row INLINE left-to-right matching PNG: Red Ball + Bowler Name + Figures + Overs */}
                  <div className="flex items-center justify-start gap-2.5 leading-none min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 shrink">
                      <CricketBallIcon />
                      <span className="font-black uppercase text-[#09090B] text-[18px] truncate tracking-tight leading-none">
                        {bowlerName || 'BOWLER'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums pl-1">
                      <span className="font-bold text-[#09090B] text-[25px] leading-none">
                        {bowlerFigs || '0-0'}
                      </span>
                      <span className="font-semibold text-[#111827] text-[19px] leading-none">
                        {bowlerOvers || '0'}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: 6 Rounded-Square Ball Slots (28×28px, 4px gap) aligned cleanly under bowler name */}
                  <div className="flex items-center gap-[4px] overflow-hidden pl-[22px]">
                    {recentBalls.map((b, idx) => {
                      const style = getBallStyle(b);
                      const isNewest = !compact && idx === recentBalls.length - 1;
                      return (
                        <span
                          key={b.id}
                          className={`inline-flex items-center justify-center rounded-[4px] font-black text-[12px] leading-none shrink-0 tabular-nums ${
                            isNewest ? 'ispl-anim-ball-pop' : ''
                          }`}
                          style={{
                            width: recentBalls.length > 6 ? 24 : 28,
                            height: 28,
                            background: style.bg,
                            color: style.color,
                          }}
                        >
                          {b.label}
                        </span>
                      );
                    })}
                    {Array.from({ length: emptySlotCount }).map((_, idx) => {
                      const slotIndex = recentBalls.length + idx;
                      return (
                        <span
                          key={`empty-${idx}`}
                          className="inline-block rounded-[4px] shrink-0"
                          style={{
                            width: 28,
                            height: 28,
                            background:
                              EMPTY_SLOT_FILLS[Math.min(slotIndex, EMPTY_SLOT_FILLS.length - 1)],
                          }}
                          aria-hidden="true"
                        />
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Right Circular Team Logo Ring (70px, #000000 fill, 1.5px crisp white border) */}
      <IsplTeamEmblem
        code={bowlTeamCode}
        name={bowlTeamName}
        logo={bowlTeamLogo}
        showTeamLogo={showTeamLogo}
        animated={!compact}
      />

      {/* Full-Bar Event Curtain (4 / 6 / Wicket / NB / WD / Free Hit) */}
      {eventPreset && (
        <div
          key={`ispl-event-${activeEvent?.id ?? eventPreset.label}`}
          className={`absolute inset-0 z-30 rounded-[9px] overflow-hidden flex items-center justify-between gap-4 px-4 ${
            compact ? 'cr-anim-curtain-instant' : 'cr-anim-curtain'
          }`}
          style={{ background: eventPreset.bg }}
        >
          <IsplTeamEmblem
            code={batTeamCode}
            name={batTeamName}
            logo={batTeamLogo}
            showTeamLogo={showTeamLogo}
          />
          <div className="relative z-10 flex-1 h-full min-w-0 overflow-hidden">
            <ScoreboardEventLineStrip
              eventId={activeEvent?.id}
              label={eventPreset.label}
              badge={eventPreset.badge}
              caption={eventPreset.caption}
              textColor="#FFFFFF"
              accentColor="#FACC15"
              badgeBg={eventPreset.badgeBg}
              badgeText={eventPreset.badgeText}
              fontSize={38}
              compact={compact}
            />
          </div>
          <IsplTeamEmblem
            code={bowlTeamCode}
            name={bowlTeamName}
            logo={bowlTeamLogo}
            showTeamLogo={showTeamLogo}
          />
        </div>
      )}
    </div>
  );

  if (!compact) {
    return barContent;
  }

  return (
    <div
      ref={outerRef}
      className="w-full overflow-hidden relative pt-2"
      style={{ height: Math.ceil((BASE_HEIGHT + 10) * scale) }}
    >
      <div
        style={{
          width: BASE_WIDTH,
          height: BASE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {barContent}
      </div>
    </div>
  );
}

export const IsplScoreboardBar = memo(IsplScoreboardBarInner);
