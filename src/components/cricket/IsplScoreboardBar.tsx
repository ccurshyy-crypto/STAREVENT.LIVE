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

const BASE_WIDTH = 1280;
const BASE_HEIGHT = 76;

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
  animated = false,
}: {
  code: string;
  name: string;
  logo?: string;
  showTeamLogo?: boolean;
  animated?: boolean;
}) {
  const short = (code || name || 'TM').slice(0, 4).toUpperCase();
  return (
    <div
      className={`relative z-10 w-[62px] h-[62px] rounded-full flex items-center justify-center overflow-hidden shrink-0 ${
        animated ? 'ispl-anim-logo-glow' : ''
      }`}
      style={{
        background: 'radial-gradient(circle at 35% 30%, #262629 0%, #09090B 72%)',
        border: '2.5px solid #FFFFFF',
        boxShadow: '0 2px 10px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(255,255,255,0.2)',
      }}
    >
      {showTeamLogo && logo ? (
        <img
          src={logo}
          alt={name || short}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain p-1"
        />
      ) : (
        <span
          className="font-black uppercase text-white leading-none tracking-tight text-center px-1"
          style={{ fontSize: short.length > 3 ? 13 : 15 }}
        >
          {short}
        </span>
      )}
    </div>
  );
}

function IsplPlayerAvatar({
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
        className="relative z-10 shrink-0 w-[64px] h-[84px] -mt-[20px] flex items-end justify-center overflow-hidden pointer-events-none select-none"
        aria-hidden="true"
      >
        <img
          src={photoUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-top rounded-b-md"
          style={{
            filter: 'drop-shadow(0 3px 8px rgba(0,0,0,0.42))',
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="relative shrink-0 w-[52px] h-[54px] ml-1.5 rounded-full flex items-center justify-center overflow-hidden border border-white/85"
      style={{
        background: 'linear-gradient(180deg, #4B5563 0%, #1F2937 100%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35)',
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="w-10 h-10 text-white/85" fill="currentColor">
        <circle cx="20" cy="14" r="7.5" />
        <path d="M6 36c0-7.5 6.3-12 14-12s14 4.5 14 12v2H6v-2z" />
      </svg>
    </div>
  );
}

function CricketBatIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-4 h-4 shrink-0 text-[#4B5563]"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M17.2 6.8 20.8 3.2"
        stroke="#1F2937"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M15.1 5.6a1.1 1.1 0 0 1 1.55 0l1.75 1.75a1.1 1.1 0 0 1 0 1.55L9.1 18.2a2.1 2.1 0 0 1-2.97 0l-0.93-0.93a2.1 2.1 0 0 1 0-2.97l9.9-8.7z"
        fill="#A16207"
        stroke="#451A03"
        strokeWidth="1.2"
      />
    </svg>
  );
}

function CricketBallIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-3.5 h-3.5 shrink-0"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" fill="#DC2626" />
      <path
        d="M7 5.5c3.2 4 3.2 9 0 13M17 5.5c-3.2 4-3.2 9 0 13"
        stroke="#FFFFFF"
        strokeWidth="1.3"
        strokeDasharray="2 1.6"
        fill="none"
      />
    </svg>
  );
}

function getBallStyle(b: ProScoreboardBallDot): { bg: string; color: string; border: string } {
  if (b.isWicket) {
    return { bg: '#DC2626', color: '#FFFFFF', border: '#991B1B' };
  }
  if (b.isBoundary6) {
    return { bg: '#6D28D9', color: '#FFFFFF', border: '#4C1D95' };
  }
  if (b.isBoundary4) {
    return { bg: '#1D4ED8', color: '#FFFFFF', border: '#1E3A8A' };
  }
  if (b.isExtra) {
    return { bg: '#059669', color: '#FFFFFF', border: '#065F46' };
  }
  if (b.label === '0' || b.label === '.') {
    return { bg: '#4B5563', color: '#FFFFFF', border: '#374151' };
  }
  return { bg: '#1F2937', color: '#FFFFFF', border: '#111827' };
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
      { label: 'CRR', value: crr || '0.00' },
    ];
    if (inningsNumber === 2 && target !== null && target > 0) {
      list.push({ label: 'TARGET', value: String(target) });
      if (rrr) list.push({ label: 'RRR', value: rrr });
    } else if (needRuns !== null && needBalls !== null) {
      list.push({ label: `NEED ${needRuns}`, value: `${needBalls}B` });
    }
    const cleanTitle = tickerTitle ? tickerTitle.replace(/!+/g, '').trim().toUpperCase() : '';
    if (cleanTitle && cleanTitle !== 'CRR') {
      const words = cleanTitle.split(/\s+/);
      const top = words.slice(0, Math.min(2, words.length)).join(' ').slice(0, 14);
      const bottom = words.slice(Math.min(2, words.length)).join(' ').slice(0, 14) || 'ISPL LIVE';
      list.push({ label: top, value: bottom });
    }
    return list;
  }, [crr, rrr, target, inningsNumber, needRuns, needBalls, tickerTitle]);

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
    value: crr || '0.00',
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

  const capsuleStyle = {
    width: compact ? BASE_WIDTH : '100%',
    height: BASE_HEIGHT,
    borderRadius: 12,
    background:
      'linear-gradient(120deg, #3C3D40 0%, #525357 18%, #343538 38%, #4C4D51 58%, #2E2F32 78%, #47484C 100%)',
    border: '1.5px solid rgba(255,255,255,0.22)',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255,255,255,0.2)',
    fontFamily: "'Montserrat', 'Plus Jakarta Sans', system-ui, sans-serif",
  };

  const silverCardStyle = {
    background:
      'linear-gradient(180deg, #E7EBEF 0%, #CDD3DB 52%, #B2BAC4 100%)',
    border: '2px solid #FFFFFF',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.85), 0 2px 6px rgba(0,0,0,0.32)',
  };

  const barContent = (
    <div
      className={`relative w-full select-none flex items-center gap-2.5 px-2.5 ${
        compact ? '' : 'ispl-anim-bar-in'
      }`}
      style={capsuleStyle}
    >
      {/* Ambient Glossy Sheen & Animated White Border Sweep (live broadcast only) */}
      {!compact && (
        <div
          className="absolute inset-0 rounded-[12px] overflow-hidden pointer-events-none z-0"
          aria-hidden="true"
        >
          <div
            className="ispl-anim-capsule-sheen absolute inset-y-[-20%] w-[240px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0) 100%)',
            }}
          />
          <div
            className="ispl-anim-border-top absolute top-0 left-0 h-[2.5px] w-[38%]"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.95) 50%, rgba(255,255,255,0) 100%)',
            }}
          />
          <div
            className="ispl-anim-border-bottom absolute bottom-0 left-0 h-[2.5px] w-[38%]"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.9) 50%, rgba(255,255,255,0) 100%)',
            }}
          />
        </div>
      )}

      {/* Left Circular Team Logo Ring */}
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
          className={`relative z-10 flex-1 h-[58px] rounded-[9px] flex items-center justify-between gap-4 px-5 overflow-hidden ${
            compact ? '' : 'cr-anim-lw-card'
          }`}
          style={silverCardStyle}
        >
          {!compact && (
            <div
              className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[160px] pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.58) 50%, rgba(255,255,255,0) 100%)',
              }}
              aria-hidden="true"
            />
          )}
          <span className="relative z-10 px-3 py-1 rounded-md bg-[#27272A] text-white font-black uppercase text-[11px] tracking-widest shrink-0">
            {activeBanner.badge}
          </span>
          <div className="relative z-10 min-w-0 flex-1 text-center">
            <p className="font-black uppercase text-[#0F172A] text-xl leading-none truncate tracking-tight">
              {activeBanner.headline}
            </p>
            {activeBanner.subline && (
              <p className="text-[11px] font-bold uppercase text-[#334155] truncate mt-1 tracking-wider">
                {activeBanner.subline}
              </p>
            )}
          </div>
          <span className="relative z-10 text-[11px] font-black uppercase tracking-widest text-[#334155] shrink-0">
            ISPL
          </span>
        </div>
      ) : (
        <>
          {/* Team Name + Score & Overs */}
          <div className="relative z-10 flex items-center justify-between gap-3 w-[238px] shrink-0 px-1.5">
            <div className="min-w-0 flex-1 flex flex-col items-center justify-center text-center">
              <span
                className="font-black uppercase text-white leading-tight truncate w-full tracking-tight"
                style={{ fontSize: displayTeamLabel.length > 12 ? 15 : 18 }}
              >
                {displayTeamLabel}
              </span>
              <span className="mt-0.5 w-3 h-[3px] rounded-full bg-white/85" aria-hidden="true" />
            </div>

            <div className="flex flex-col items-center justify-center shrink-0 tabular-nums leading-none">
              <span className="font-black text-white text-[31px] tracking-tight">
                {compact ? (
                  `${runs}-${wickets}`
                ) : (
                  <RollingScoreText value={`${runs}-${wickets}`} />
                )}
              </span>
              <span className="font-extrabold text-white/95 text-[16px] mt-1 tracking-wide">
                {compact ? oversText : <RollingScoreText value={oversText} />}
              </span>
            </div>
          </div>

          {/* Batter 1 Metallic Silver Card */}
          <div
            className="relative z-10 flex items-center gap-1.5 rounded-[9px] h-[60px] w-[198px] shrink-0 pr-2.5 overflow-visible"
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
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.65) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            <IsplPlayerAvatar
              name={batter1Name}
              photoUrl={batter1Photo}
              showPlayerPhoto={showPlayerPhoto}
            />
            <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center items-end text-right leading-none">
              <div className="flex items-center justify-end gap-1 max-w-full">
                {strikerIndex === 1 && <CricketBatIcon />}
                <span className="font-black uppercase text-[#0F172A] text-[15px] truncate tracking-tight">
                  {batter1Name || 'BATTER 1'}
                </span>
              </div>
              <div className="flex items-baseline justify-end gap-1.5 mt-1 tabular-nums">
                <span className="font-black text-[#09090B] text-[25px] leading-none">
                  {compact ? batter1Runs : <RollingScoreText value={String(batter1Runs)} />}
                </span>
                <span className="font-bold text-[#1E293B] text-[15px] leading-none">
                  {batter1Balls}
                </span>
              </div>
            </div>
          </div>

          {/* Batter 2 Metallic Silver Card */}
          <div
            className="relative z-10 flex items-center gap-1.5 rounded-[9px] h-[60px] w-[198px] shrink-0 pr-2.5 overflow-visible"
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
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.65) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            <IsplPlayerAvatar
              name={batter2Name}
              photoUrl={batter2Photo}
              showPlayerPhoto={showPlayerPhoto}
            />
            <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center items-end text-right leading-none">
              <div className="flex items-center justify-end gap-1 max-w-full">
                {strikerIndex === 2 && <CricketBatIcon />}
                <span className="font-black uppercase text-[#0F172A] text-[15px] truncate tracking-tight">
                  {batter2Name || 'BATTER 2'}
                </span>
              </div>
              <div className="flex items-baseline justify-end gap-1.5 mt-1 tabular-nums">
                <span className="font-black text-[#09090B] text-[25px] leading-none">
                  {compact ? batter2Runs : <RollingScoreText value={String(batter2Runs)} />}
                </span>
                <span className="font-bold text-[#1E293B] text-[15px] leading-none">
                  {batter2Balls}
                </span>
              </div>
            </div>
          </div>

          {/* Center CRR / RR / TARGET / MATCH Dark Pill */}
          <div className="relative z-10 w-[108px] shrink-0 overflow-hidden flex flex-col items-center justify-center text-center leading-none tabular-nums h-[50px]">
            <div
              key={`ispl-rate-${activeRate.label}-${activeRate.value}`}
              className={`flex flex-col items-center justify-center w-full ${
                compact ? '' : 'ispl-anim-rate-flip'
              }`}
            >
              <span
                className="font-black uppercase text-white tracking-wide truncate max-w-full px-0.5"
                style={{ fontSize: activeRate.label.length > 7 ? 12 : 17 }}
              >
                {activeRate.label}
              </span>
              <span
                className="font-black text-white mt-1 tracking-wider truncate max-w-full px-0.5"
                style={{ fontSize: activeRate.value.length > 8 ? 11 : 16 }}
              >
                {activeRate.value}
              </span>
            </div>
          </div>

          {/* Bowler Metallic Silver Card OR Bottom Need Block */}
          <div
            className="relative z-10 flex-1 min-w-0 flex items-center gap-2 rounded-[9px] h-[60px] pr-2.5 overflow-visible"
            style={silverCardStyle}
          >
            {!compact && (
              <div
                className="absolute inset-0 rounded-[7px] overflow-hidden pointer-events-none"
                aria-hidden="true"
              >
                <div
                  className="ispl-anim-card-sheen absolute inset-y-[-10%] w-[110px]"
                  style={{
                    animationDelay: '2.0s',
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.6) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
            {bottomNeed ? (
              <div className="relative z-10 w-full h-full flex items-center justify-center gap-4 px-3 tabular-nums text-[#09090B]">
                <span className="font-black text-3xl leading-none">{bottomNeed.runsValue}</span>
                <div className="h-9 w-[1.5px] bg-[#475569]/50" aria-hidden="true" />
                <div className="flex flex-col items-center leading-tight">
                  <span className="font-black text-[11px] uppercase">{bottomNeed.middleTop}</span>
                  <span className="font-black text-[11px] uppercase">{bottomNeed.middleBottom}</span>
                </div>
                <div className="h-9 w-[1.5px] bg-[#475569]/50" aria-hidden="true" />
                <span className="font-black text-3xl leading-none">{bottomNeed.ballsValue}</span>
                <span className="font-black text-xs uppercase tracking-wider text-[#334155]">
                  {bottomNeed.rightLabel}
                </span>
              </div>
            ) : (
              <>
                <IsplPlayerAvatar
                  name={bowlerName}
                  photoUrl={bowlerPhoto}
                  showPlayerPhoto={showPlayerPhoto}
                />
                <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center gap-1">
                  {/* Top Row: Red Ball + Bowler Name + Figures + Overs */}
                  <div className="flex items-center justify-between gap-2 leading-none">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CricketBallIcon />
                      <span className="font-black uppercase text-[#0F172A] text-[15px] truncate tracking-tight">
                        {bowlerName || 'BOWLER'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                      <span className="font-black text-[#09090B] text-[19px]">
                        {bowlerFigs || '0-0'}
                      </span>
                      <span className="font-bold text-[#1E293B] text-[14px]">
                        {bowlerOvers || '0.0'}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Row: 6 Rounded-Square Ball Slots */}
                  <div className="flex items-center gap-1.5 overflow-hidden">
                    {recentBalls.map((b, idx) => {
                      const style = getBallStyle(b);
                      const isNewest = !compact && idx === recentBalls.length - 1;
                      return (
                        <span
                          key={b.id}
                          className={`inline-flex items-center justify-center rounded-[5px] font-black text-[11px] leading-none shrink-0 tabular-nums ${
                            isNewest ? 'ispl-anim-ball-pop' : ''
                          }`}
                          style={{
                            width: recentBalls.length > 6 ? 24 : 29,
                            height: 24,
                            background: style.bg,
                            color: style.color,
                            border: `1px solid ${style.border}`,
                          }}
                        >
                          {b.label}
                        </span>
                      );
                    })}
                    {Array.from({ length: emptySlotCount }).map((_, idx) => (
                      <span
                        key={`empty-${idx}`}
                        className="inline-block rounded-[5px] shrink-0"
                        style={{
                          width: 29,
                          height: 24,
                          background: 'rgba(130, 136, 144, 0.58)',
                          border: '1px solid rgba(100, 108, 118, 0.42)',
                        }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* Right Circular Team Logo Ring */}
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
          className={`absolute inset-0 z-30 rounded-[12px] overflow-hidden flex items-center justify-between gap-4 px-5 ${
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
