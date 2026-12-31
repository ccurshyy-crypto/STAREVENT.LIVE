import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';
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
  batTeamColor?: string;
  batTeamTextColor?: string;
  bowlTeamName: string;
  bowlTeamCode: string;
  bowlTeamLogo?: string;
  bowlTeamColor?: string;
  bowlTeamTextColor?: string;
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
  batter1Dimmed?: boolean;
  batter2Dimmed?: boolean;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  bowlerPhoto?: string;
  showPlayerPhoto?: boolean;
  balls?: ProScoreboardBallDot[];
  /** True after an over completes and before the next bowler is selected — dims bowler text & ball boxes */
  overCompletedDimmed?: boolean;
  tickerTitle?: string;
  activeEvent?: TataIplEventBanner | null;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  compact?: boolean;
}

/**
 * Exact 1280px stage dimensions matching the user's PNG scoreboard plate (1895x113 ÷ 1.5):
 * All background graphics, silver metallic cards, default avatar cutout, cricket bat,
 * and red leather cricket ball are loaded directly from the user's original PNG assets.
 */
const BASE_WIDTH = 1264;
const BASE_HEIGHT = 75;
const FONT_CONDENSED =
  "'Roboto Condensed', 'Oswald', 'Montserrat', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

const ISPL_ASSETS = {
  frame: '/assets/ispl/ispl-bar-frame.png',
  avatar: '/assets/ispl/ispl-avatar.png',
  bat: '/assets/ispl/ispl-bat.png',
  ball: '/assets/ispl/ispl-ball.png',
  cardBg: '/assets/ispl/ispl-card3.png',
};

const EMPTY_SLOT_FILLS = [
  '#B9B9B9',
  '#B8B8B8',
  '#B4B4B4',
  '#ABABAB',
  '#A1A1A1',
  '#A1A1A1',
];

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
}) {
  const short = (code || name || 'TM').slice(0, 4).toUpperCase();
  const effectiveSrc = showTeamLogo && logo ? logo : STAR_EVENT_LIVE_LOGO;
  return (
    <div
      className="relative z-10 w-[70px] h-[70px] flex items-center justify-center shrink-0"
      style={{ background: 'transparent', border: 'none', borderRadius: 0 }}
    >
      <img
        src={effectiveSrc}
        alt={name || short}
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain block"
        style={{ border: 'none', borderRadius: 0, background: 'transparent' }}
      />
    </div>
  );
}

/**
 * Flush bottom-left portrait popped ~10px above the bar top edge, matching the exact PNG design.
 * Uses the player's uploaded PNG photo when present, otherwise uses the exact cutout from the user's PNG.
 */
function IsplPlayerPortrait({
  name,
  photoUrl,
  showPlayerPhoto,
  animated = false,
  delay = '0s',
}: {
  name: string;
  photoUrl?: string;
  showPlayerPhoto?: boolean;
  animated?: boolean;
  delay?: string;
}) {
  if (!showPlayerPhoto) return null;
  const src = photoUrl || ISPL_ASSETS.avatar;
  return (
    <div
      className="relative z-10 shrink-0 w-[76px] h-[82px] -mt-[13px] ml-[1px] self-end flex items-end justify-center overflow-visible pointer-events-none select-none"
      aria-hidden="true"
    >
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        className={`w-full h-full object-contain object-bottom ${
          animated ? 'ispl-anim-portrait-breathe' : ''
        }`}
        style={animated ? { animationDelay: delay } : undefined}
      />
    </div>
  );
}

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
  batTeamColor,
  batTeamTextColor,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  bowlTeamColor,
  bowlTeamTextColor,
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
  batter1Dimmed = false,
  batter2Dimmed = false,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  bowlerPhoto,
  showPlayerPhoto = false,
  balls = [],
  overCompletedDimmed = false,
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
    }, 6500);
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

  const barContent = (
    <div
      className={`relative select-none ${compact ? '' : 'ispl-anim-bar-in'}`}
      style={{
        width: compact ? BASE_WIDTH : '100%',
        height: BASE_HEIGHT,
        borderRadius: 9,
        fontFamily: FONT_CONDENSED,
      }}
    >
      {/* Literal extracted master PNG background plate (1895x113): exact border, facets & metallic cards */}
      <img
        src={ISPL_ASSETS.frame}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
      />

      {/* Subtle slow live broadcast light sheen & racing edge glints (live overlay only) */}
      {!compact && (
        <div
          className="absolute inset-0 rounded-[9px] overflow-hidden pointer-events-none z-[1]"
          aria-hidden="true"
        >
          <div
            className="ispl-anim-capsule-sheen absolute inset-y-[-25%] w-[290px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0) 100%)',
            }}
          />
          <div
            className="ispl-anim-border-top absolute top-0 left-0 h-[2px] w-[36%]"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.85) 50%, rgba(255,255,255,0) 100%)',
            }}
          />
          <div
            className="ispl-anim-border-bottom absolute bottom-0 left-0 h-[2px] w-[36%]"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.78) 50%, rgba(255,255,255,0) 100%)',
            }}
          />
        </div>
      )}

      {/* Left Team Logo (exact PNG slot x=23..129, NO white stroke or black circle fill when logo is present) */}
      <div
        className="absolute z-10 top-1/2 -translate-y-1/2 flex items-center justify-center"
        style={{ left: '0.53%', width: '5.55%' }}
      >
        <IsplTeamEmblem
          code={batTeamCode}
          name={batTeamName}
          logo={batTeamLogo}
          showTeamLogo={showTeamLogo}
        />
      </div>

      {/* Full-Capsule Banner Mode (Toss / Winner / Versus / Tournament / Message) */}
      {activeBanner ? (
        <div
          key={`ispl-banner-${activeBanner.kind}-${activeBanner.headline}`}
          className={`absolute z-20 flex items-center justify-between gap-4 px-5 rounded-[7px] overflow-hidden ${
            compact ? '' : 'ispl-anim-banner-in'
          }`}
          style={{
            left: '6.6%',
            width: '87.4%',
            top: '3.54%',
            height: '92.92%',
            backgroundImage: `url(${ISPL_ASSETS.cardBg})`,
            backgroundSize: '100% 100%',
          }}
        >
          {activeBanner.badge && (
            <span className="relative z-10 px-3 py-1 rounded bg-[#27272A] text-white font-black uppercase text-[13px] tracking-wider shrink-0">
              {activeBanner.badge}
            </span>
          )}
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
        <>
          {/* Team Name + Score & Overs Zone (exact PNG slot x_bar=117..474) */}
          <div
            className="absolute z-10 inset-y-0 flex items-center justify-between pl-2 pr-4 rounded-l-[7px]"
            style={{
              left: '6.17%',
              width: '18.84%',
              top: batTeamColor ? '3.54%' : 0,
              height: batTeamColor ? '92.92%' : '100%',
              background: batTeamColor
                ? `linear-gradient(180deg, ${batTeamColor}F2 0%, ${batTeamColor}CC 100%)`
                : undefined,
            }}
          >
            <div className="min-w-0 flex-1 flex flex-col items-center justify-center text-center">
              <span
                className="font-black uppercase leading-none truncate w-full tracking-wide"
                style={{
                  fontSize: displayTeamLabel.length > 11 ? 18 : 22,
                  color: batTeamColor && batTeamTextColor ? batTeamTextColor : '#FFFFFF',
                }}
              >
                {displayTeamLabel}
              </span>
              <span
                className="mt-1.5 w-[7px] h-[2.5px]"
                style={{
                  backgroundColor: batTeamColor && batTeamTextColor ? batTeamTextColor : '#FFFFFF',
                }}
                aria-hidden="true"
              />
            </div>

            <div className="flex flex-col items-center justify-center shrink-0 tabular-nums leading-none min-w-[78px]">
              <span
                className="font-black text-[34px] tracking-tight leading-none"
                style={{
                  color: batTeamColor && batTeamTextColor ? batTeamTextColor : '#FFFFFF',
                }}
              >
                {compact ? `${runs}-${wickets}` : <RollingScoreText value={`${runs}-${wickets}`} />}
              </span>
              <span
                className="font-bold text-[18px] mt-1 leading-none"
                style={{
                  color: batTeamColor && batTeamTextColor ? batTeamTextColor : '#FFFFFF',
                }}
              >
                {compact ? oversText : <RollingScoreText value={oversText} />}
              </span>
            </div>
          </div>

          {/* Batter 1 Card (exact PNG slot x_bar=474..761, y_bar=4..109) */}
          <div
            key={`ispl-b1-${batter1Name || 'b1'}`}
            className={`absolute z-10 flex items-center overflow-visible ${
              showPlayerPhoto ? 'pr-2.5' : 'px-3.5'
            } ${compact ? '' : 'ispl-anim-slot-in'}`}
            style={{
              left: '25.01%',
              width: '15.15%',
              top: '3.54%',
              height: '92.92%',
              animationDelay: compact ? undefined : '0.18s',
            }}
          >
            {!compact && (
              <div
                className="absolute inset-0 rounded-[7px] overflow-hidden pointer-events-none"
                aria-hidden="true"
              >
                <div
                  className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[105px]"
                  style={{
                    animationDelay: '0.4s',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.64) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            <IsplPlayerPortrait
              name={batter1Name}
              photoUrl={batter1Photo}
              showPlayerPhoto={showPlayerPhoto}
              animated={!compact}
              delay="0s"
            />
            <div
              className={`relative z-10 min-w-0 flex-1 flex flex-col justify-center leading-none ${
                showPlayerPhoto ? 'items-end text-right -ml-3' : 'items-center text-center'
              }`}
              style={{
                opacity: batter1Dimmed ? 0.42 : 1,
                transition: 'opacity 220ms ease',
              }}
            >
              <div
                className={`flex items-center gap-1 max-w-full ${
                  showPlayerPhoto ? 'justify-end' : 'justify-center'
                }`}
              >
                {strikerIndex === 1 && (
                  <img
                    src={ISPL_ASSETS.bat}
                    alt=""
                    aria-hidden="true"
                    className="w-[18px] h-[18px] object-contain shrink-0"
                  />
                )}
                <span
                  className={`font-black uppercase text-[#09090B] truncate tracking-tight leading-none ${
                    showPlayerPhoto ? 'text-[20px]' : 'text-[21px]'
                  }`}
                >
                  {batter1Name || 'BATTER 1'}
                </span>
              </div>
              <div
                className={`flex items-baseline gap-1.5 mt-1 tabular-nums ${
                  showPlayerPhoto ? 'justify-end' : 'justify-center'
                }`}
              >
                <span className="font-bold text-[#09090B] text-[31px] leading-none">
                  {compact ? batter1Runs : <RollingScoreText value={String(batter1Runs)} />}
                </span>
                <span className="font-semibold text-[#111827] text-[18px] leading-none">
                  {batter1Balls}
                </span>
              </div>
            </div>
          </div>

          {/* Batter 2 Card (exact PNG slot x_bar=781..1085, y_bar=4..109) */}
          <div
            key={`ispl-b2-${batter2Name || 'b2'}`}
            className={`absolute z-10 flex items-center overflow-visible ${
              showPlayerPhoto ? 'pr-2.5' : 'px-3.5'
            } ${compact ? '' : 'ispl-anim-slot-in'}`}
            style={{
              left: '41.21%',
              width: '16.04%',
              top: '3.54%',
              height: '92.92%',
              animationDelay: compact ? undefined : '0.32s',
            }}
          >
            {!compact && (
              <div
                className="absolute inset-0 rounded-[7px] overflow-hidden pointer-events-none"
                aria-hidden="true"
              >
                <div
                  className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[105px]"
                  style={{
                    animationDelay: '2.1s',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.64) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            <IsplPlayerPortrait
              name={batter2Name}
              photoUrl={batter2Photo}
              showPlayerPhoto={showPlayerPhoto}
              animated={!compact}
              delay="1.4s"
            />
            <div
              className={`relative z-10 min-w-0 flex-1 flex flex-col justify-center leading-none ${
                showPlayerPhoto ? 'items-end text-right -ml-3' : 'items-center text-center'
              }`}
              style={{
                opacity: batter2Dimmed ? 0.42 : 1,
                transition: 'opacity 220ms ease',
              }}
            >
              <div
                className={`flex items-center gap-1 max-w-full ${
                  showPlayerPhoto ? 'justify-end' : 'justify-center'
                }`}
              >
                {strikerIndex === 2 && (
                  <img
                    src={ISPL_ASSETS.bat}
                    alt=""
                    aria-hidden="true"
                    className="w-[18px] h-[18px] object-contain shrink-0"
                  />
                )}
                <span
                  className={`font-black uppercase text-[#09090B] truncate tracking-tight leading-none ${
                    showPlayerPhoto ? 'text-[20px]' : 'text-[21px]'
                  }`}
                >
                  {batter2Name || 'BATTER 2'}
                </span>
              </div>
              <div
                className={`flex items-baseline gap-1.5 mt-1 tabular-nums ${
                  showPlayerPhoto ? 'justify-end' : 'justify-center'
                }`}
              >
                <span className="font-bold text-[#09090B] text-[31px] leading-none">
                  {compact ? batter2Runs : <RollingScoreText value={String(batter2Runs)} />}
                </span>
                <span className="font-semibold text-[#111827] text-[18px] leading-none">
                  {batter2Balls}
                </span>
              </div>
            </div>
          </div>

          {/* Center CRR / RR / TARGET Zone (exact PNG slot x_bar=1085..1276) */}
          <div
            className="absolute z-10 flex items-center justify-center overflow-hidden px-1 rounded-[5px]"
            style={{
              left: '57.26%',
              width: '10.08%',
              top: bowlTeamColor || batTeamColor ? '3.54%' : 0,
              height: bowlTeamColor || batTeamColor ? '92.92%' : '100%',
              background: bowlTeamColor
                ? `linear-gradient(180deg, ${bowlTeamColor}EE 0%, ${bowlTeamColor}C8 100%)`
                : batTeamColor
                  ? `linear-gradient(180deg, ${batTeamColor}EE 0%, ${batTeamColor}C8 100%)`
                  : undefined,
            }}
          >
            <div
              key={`ispl-rate-${activeRate.label}-${activeRate.value}`}
              className={`flex flex-col items-center justify-center text-center leading-none tabular-nums w-full ${
                compact ? '' : 'ispl-anim-rate-flip'
              }`}
            >
              <span
                className="font-black uppercase tracking-wide truncate max-w-full leading-none"
                style={{
                  fontSize: activeRate.label.length > 7 ? 14 : 21,
                  color:
                    (bowlTeamColor && bowlTeamTextColor) ||
                    (!bowlTeamColor && batTeamColor && batTeamTextColor)
                      ? bowlTeamColor
                        ? bowlTeamTextColor
                        : batTeamTextColor
                      : '#FFFFFF',
                }}
              >
                {activeRate.label}
              </span>
              <span
                className="font-bold mt-1.5 tracking-wide truncate max-w-full leading-none"
                style={{
                  fontSize: activeRate.value.length > 8 ? 13 : 18,
                  color:
                    (bowlTeamColor && bowlTeamTextColor) ||
                    (!bowlTeamColor && batTeamColor && batTeamTextColor)
                      ? bowlTeamColor
                        ? bowlTeamTextColor
                        : batTeamTextColor
                      : '#FFFFFF',
                }}
              >
                {activeRate.value}
              </span>
            </div>
          </div>

          {/* Bowler Card (exact PNG slot x_bar=1276..1791, y_bar=4..109) */}
          <div
            key={`ispl-bowl-${bowlerName || 'bowl'}`}
            className={`absolute z-10 flex items-center overflow-visible ${
              showPlayerPhoto ? 'pr-2.5' : 'px-4'
            } ${compact ? '' : 'ispl-anim-slot-in'}`}
            style={{
              left: '67.34%',
              width: '27.18%',
              top: '3.54%',
              height: '92.92%',
              animationDelay: compact ? undefined : '0.46s',
            }}
          >
            {!compact && (
              <div
                className="absolute inset-0 rounded-[7px] overflow-hidden pointer-events-none"
                aria-hidden="true"
              >
                <div
                  className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[135px]"
                  style={{
                    animationDelay: '3.8s',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.6) 50%, rgba(255,255,255,0) 100%)',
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
                  animated={!compact}
                  delay="2.8s"
                />
                <div
                  className={`relative z-10 min-w-0 flex-1 flex flex-col justify-center gap-[5px] ${
                    showPlayerPhoto ? '-ml-1' : 'items-center'
                  }`}
                >
                  {/* Top Row INLINE left-to-right: exact PNG red ball + Bowler Name + Figures + Overs */}
                  <div
                    className={`flex items-center gap-2 leading-none min-w-0 ${
                      showPlayerPhoto ? 'justify-start' : 'justify-center'
                    }`}
                    style={{
                      opacity: overCompletedDimmed ? 0.42 : 1,
                      transition: 'opacity 220ms ease',
                    }}
                  >
                    <div className="flex items-center gap-1 min-w-0 shrink">
                      <img
                        src={ISPL_ASSETS.ball}
                        alt=""
                        aria-hidden="true"
                        className="w-[15px] h-[15px] object-contain shrink-0"
                      />
                      <span className="font-black uppercase text-[#09090B] text-[19px] truncate tracking-tight leading-none">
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

                  {/* Bottom Row: 6 exact PNG rounded-square ball slots (28x28px, 4px gap) */}
                  <div
                    className={`flex items-center gap-[4px] overflow-hidden ${
                      showPlayerPhoto ? 'pl-[20px]' : 'justify-center'
                    }`}
                    style={{
                      opacity: overCompletedDimmed ? 0.42 : 1,
                      transition: 'opacity 220ms ease',
                    }}
                  >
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
        </>
      )}

      {/* Right Team Logo (exact PNG slot x=1804..1906, NO white stroke or black circle fill when logo is present) */}
      <div
        className="absolute z-10 top-1/2 -translate-y-1/2 flex items-center justify-center"
        style={{ left: '94.3%', width: '5.55%' }}
      >
        <IsplTeamEmblem
          code={bowlTeamCode}
          name={bowlTeamName}
          logo={bowlTeamLogo}
          showTeamLogo={showTeamLogo}
        />
      </div>

      {/* Full-Bar Event Curtain with repeating kinetic marquee ribbon matching ISPL video frame 01:09 */}
      {eventPreset && (
        <div
          key={`ispl-event-${activeEvent?.id ?? eventPreset.label}`}
          className={`absolute inset-0 z-30 rounded-[9px] overflow-hidden flex items-center justify-between gap-4 px-4 ${
            compact ? 'cr-anim-curtain-instant' : 'ispl-anim-event-ribbon'
          }`}
          style={{ background: eventPreset.bg }}
        >
          {/* Repeating kinetic background word ribbon (FOUR / SIX / WICKET) */}
          {!compact && (
            <div
              className="absolute inset-0 overflow-hidden flex items-center pointer-events-none opacity-25"
              aria-hidden="true"
            >
              <div className="ispl-anim-marquee flex whitespace-nowrap items-center shrink-0">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <span
                    key={`mq-${idx}`}
                    className="font-black uppercase tracking-[0.14em] text-white text-[52px] leading-none mx-6"
                  >
                    {eventPreset.label}
                  </span>
                ))}
              </div>
            </div>
          )}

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
      className="w-full overflow-hidden relative pt-2.5"
      style={{ height: Math.ceil((BASE_HEIGHT + 12) * scale) }}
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
