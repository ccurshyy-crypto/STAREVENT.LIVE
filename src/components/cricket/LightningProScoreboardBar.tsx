import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';
import type { ProScoreboardBallDot } from './ProScoreboardBar';
import type {
  ScoreboardBottomNeedInfo,
  ScoreboardPatiBanner,
  TataIplEventBanner,
  TataIplWinnerInfo,
} from './TataIplScoreboardBar';

export interface LightningProScoreboardBarProps {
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
  maxOvers: number;
  batter1Name: string;
  batter1Runs?: number | string;
  batter1Balls?: number | string;
  batter1Dimmed?: boolean;
  batter2Name: string;
  batter2Runs?: number | string;
  batter2Balls?: number | string;
  batter2Dimmed?: boolean;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  overCompletedDimmed?: boolean;
  balls?: ProScoreboardBallDot[];
  showBalls?: boolean;
  crr?: string;
  rrr?: string;
  target?: number | null;
  inningsNumber?: 1 | 2;
  projectedScore?: number | null;
  topHoodText: string;
  bottomTickerText: string;
  winnerInfo?: TataIplWinnerInfo | null;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  activeEvent?: TataIplEventBanner | null;
  compact?: boolean;
}

interface LightningEventPreset {
  badge: string;
  headline: string;
  bgGradient: string;
  lineColor: string;
  accentColor: string;
  badgeBg: string;
  badgeText: string;
  textColor: string;
  glowColor: string;
}

function resolveLightningEventPreset(
  rawType: string | undefined,
  caption?: string
): LightningEventPreset | null {
  if (!rawType) return null;
  const key = rawType.replace(/!+/g, '').trim().toUpperCase();

  if (key.includes('FOUR') || key === '4') {
    return {
      badge: '4',
      headline: (caption || 'FOUR').replace(/!+/g, '').toUpperCase(),
      bgGradient:
        'linear-gradient(90deg, #422006 0%, #A16207 24%, #EAB308 50%, #A16207 76%, #422006 100%)',
      lineColor: '#FEF08A',
      accentColor: '#FDE047',
      badgeBg: '#09154A',
      badgeText: '#FEF08A',
      textColor: '#09154A',
      glowColor: 'rgba(250, 204, 21, 0.85)',
    };
  }
  if (key.includes('SIX') || key === '6') {
    return {
      badge: '6',
      headline: (caption || 'SIX').replace(/!+/g, '').toUpperCase(),
      bgGradient:
        'linear-gradient(90deg, #4A044E 0%, #9D174D 25%, #EC4899 50%, #9D174D 75%, #4A044E 100%)',
      lineColor: '#FBCFE8',
      accentColor: '#FEF08A',
      badgeBg: '#FEF08A',
      badgeText: '#4A044E',
      textColor: '#FFFFFF',
      glowColor: 'rgba(244, 114, 182, 0.9)',
    };
  }
  if (key.includes('WICKET') || key === 'OUT' || key === 'W') {
    return {
      badge: 'W',
      headline: (caption || 'OUT').replace(/!+/g, '').toUpperCase(),
      bgGradient:
        'linear-gradient(90deg, #450A0A 0%, #991B1B 24%, #DC2626 50%, #991B1B 76%, #450A0A 100%)',
      lineColor: '#FECACA',
      accentColor: '#FACC15',
      badgeBg: '#FFFFFF',
      badgeText: '#991B1B',
      textColor: '#FFFFFF',
      glowColor: 'rgba(239, 68, 68, 0.9)',
    };
  }
  if (key.includes('NO BALL') || key.includes('NOBALL') || key === 'NB') {
    return {
      badge: 'NB',
      headline: (caption || 'NO BALL').replace(/!+/g, '').toUpperCase(),
      bgGradient:
        'linear-gradient(90deg, #431407 0%, #C2410C 24%, #F97316 50%, #C2410C 76%, #431407 100%)',
      lineColor: '#FED7AA',
      accentColor: '#FEF08A',
      badgeBg: '#09154A',
      badgeText: '#FDBA74',
      textColor: '#FFFFFF',
      glowColor: 'rgba(249, 115, 22, 0.9)',
    };
  }
  if (key.includes('WIDE') || key === 'WD') {
    return {
      badge: 'WD',
      headline: (caption || 'WIDE BALL').replace(/!+/g, '').toUpperCase(),
      bgGradient:
        'linear-gradient(90deg, #082F49 0%, #0369A1 24%, #0EA5E9 50%, #0369A1 76%, #082F49 100%)',
      lineColor: '#BAE6FD',
      accentColor: '#7DD3FC',
      badgeBg: '#FFFFFF',
      badgeText: '#075985',
      textColor: '#FFFFFF',
      glowColor: 'rgba(56, 189, 248, 0.9)',
    };
  }
  if (key.includes('FREE HIT') || key === 'FH') {
    return {
      badge: 'FH',
      headline: (caption || 'FREE HIT').replace(/!+/g, '').toUpperCase(),
      bgGradient:
        'linear-gradient(90deg, #064E3B 0%, #047857 25%, #10B981 50%, #047857 75%, #064E3B 100%)',
      lineColor: '#A7F3D0',
      accentColor: '#FEF08A',
      badgeBg: '#FEF08A',
      badgeText: '#064E3B',
      textColor: '#FFFFFF',
      glowColor: 'rgba(16, 185, 129, 0.9)',
    };
  }
  return null;
}

function formatTwoDigit(val: number | string | undefined): string {
  if (val === undefined || val === '') return '00';
  const num = Number(val);
  if (Number.isFinite(num) && num >= 0 && num < 10) {
    return `0${Math.floor(num)}`;
  }
  return String(val);
}

function getWingTeamFontSize(name: string): string {
  const len = name.length;
  const maxWordLen = name.split(/\s+/).reduce((max, w) => Math.max(max, w.length), 0);
  if (len <= 8 && maxWordLen <= 8) return '20px';
  if (len <= 13 && maxWordLen <= 10) return '17.5px';
  if (len <= 18 && maxWordLen <= 12) return '16px';
  if (len <= 24 && maxWordLen <= 14) return '15px';
  return '13.5px';
}

function getVersusTeamFontSize(left: string, right: string): string {
  const total = left.length + right.length;
  if (total <= 18) return '22px';
  if (total <= 28) return '19px';
  if (total <= 38) return '16px';
  return '14px';
}

function LpFlipNumber({
  value,
  className = '',
  style,
}: {
  value: string | number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const str = String(value);
  return (
    <span
      className={`inline-flex items-center justify-center align-middle whitespace-nowrap tabular-nums overflow-hidden ${className}`}
      style={{ lineHeight: 1.08, ...style }}
    >
      <span key={str} className="lp-anim-odometer">
        {str}
      </span>
    </span>
  );
}

function LightningDivider({ uid, flip = false }: { uid: string; flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 28 74"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="h-full w-[22px] shrink-0 -mx-[10px] relative z-20 pointer-events-none lp-anim-bolt-idle"
      style={{
        transform: flip ? 'scaleX(-1)' : undefined,
        filter: 'drop-shadow(0 0 5px rgba(245, 158, 11, 0.78))',
      }}
    >
      <defs>
        <linearGradient id={`boltGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="42%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
      </defs>
      <polygon
        points="21,0 27,0 16,32 23,32 7,74 1,74 13,40 6,40"
        fill={`url(#boltGrad-${uid})`}
      />
    </svg>
  );
}

function LightningProScoreboardBarInner({
  batTeamName,
  batTeamCode,
  batTeamLogo,
  bowlTeamName,
  bowlTeamCode,
  bowlTeamLogo,
  showTeamLogo = false,
  runs,
  wickets,
  oversText,
  maxOvers,
  batter1Name,
  batter1Runs,
  batter1Balls,
  batter1Dimmed = false,
  batter2Name,
  batter2Runs,
  batter2Balls,
  batter2Dimmed = false,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  overCompletedDimmed = false,
  balls = [],
  showBalls = true,
  crr,
  rrr,
  target = null,
  inningsNumber,
  projectedScore = null,
  topHoodText,
  bottomTickerText,
  winnerInfo = null,
  patiBanner = null,
  bottomNeed = null,
  activeEvent = null,
  compact = false,
}: LightningProScoreboardBarProps) {
  const uid = useId().replace(/:/g, '');
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  const BASE_WIDTH = 1200;
  const BASE_HEIGHT = 104;

  useLayoutEffect(() => {
    if (!compact) {
      setScale(1);
      return;
    }
    const el = outerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(Math.min(1, w / BASE_WIDTH));
      }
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


  const isSecondInningsChase =
    inningsNumber === 2 ||
    (inningsNumber === undefined && target !== null && target !== undefined && target > 0);
  const validTarget =
    isSecondInningsChase && target !== null && target !== undefined && target > 0
      ? target
      : null;

  const hoodSlides: Array<{
    key: string;
    label: string;
    value: string;
    valueColor: string;
  }> =
    crr !== undefined
      ? isSecondInningsChase
        ? [
            { key: 'crr', label: 'CRR', value: crr, valueColor: '#FACC15' },
            { key: 'rr', label: 'RR', value: rrr ?? '0.00', valueColor: '#7DD3FC' },
            ...(validTarget !== null
              ? [{ key: 'target', label: 'TARGET', value: String(validTarget), valueColor: '#FACC15' }]
              : []),
          ]
        : [
            { key: 'crr', label: 'CRR', value: crr, valueColor: '#FACC15' },
            ...(projectedScore !== null && projectedScore !== undefined && projectedScore > 0
              ? [{ key: 'proj', label: 'PROJ', value: String(projectedScore), valueColor: '#7DD3FC' }]
              : []),
          ]
      : [];

  const [hoodSlideIdx, setHoodSlideIdx] = useState(0);
  useEffect(() => {
    setHoodSlideIdx(0);
  }, [hoodSlides.length, isSecondInningsChase]);

  useEffect(() => {
    if (hoodSlides.length <= 1) return undefined;
    const id = window.setInterval(() => {
      setHoodSlideIdx((prev) => (prev + 1) % hoodSlides.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [hoodSlides.length]);

  const activeHoodSlide = hoodSlides[hoodSlideIdx % Math.max(1, hoodSlides.length)];
  const eventPreset = activeEvent
    ? resolveLightningEventPreset(activeEvent.type, activeEvent.caption)
    : null;

  const cleanBatName = (batTeamName || batTeamCode || 'TEAM A').trim().toUpperCase();
  const cleanBatCode = (batTeamCode || 'TMA').trim().toUpperCase();
  const cleanBowlName = (bowlTeamName || bowlTeamCode || 'TEAM B').trim().toUpperCase();
  const cleanBowlCode = (bowlTeamCode || 'TMB').trim().toUpperCase();

  const effectiveBanner: ScoreboardPatiBanner | null =
    patiBanner ??
    (winnerInfo
      ? {
          kind: 'WINNER',
          badge: winnerInfo.badge,
          headline: winnerInfo.headline,
          subline: winnerInfo.summaryLine,
        }
      : null);
  const effectiveShowLogo = Boolean(showTeamLogo || effectiveBanner?.forceShowLogos);

  const visibleBalls = showBalls ? balls.slice(-6) : [];
  const totalBallSlots = Math.max(6, visibleBalls.length);

  // Track newly added balls so only fresh deliveries play the ripple pop
  const prevBallIdsRef = useRef<Set<string>>(new Set());
  const ballMountedRef = useRef(false);
  const newBallIds = new Set<string>();
  if (ballMountedRef.current) {
    visibleBalls.forEach((b) => {
      if (!prevBallIdsRef.current.has(b.id)) newBallIds.add(b.id);
    });
  }
  useEffect(() => {
    ballMountedRef.current = true;
    prevBallIdsRef.current = new Set(visibleBalls.map((b) => b.id));
  }, [visibleBalls]);

  // Smooth strike rotation slide indicator (also pulses cleanly when batter names swap)
  const [batSlideRow, setBatSlideRow] = useState<0 | 1>(strikerIndex === 2 ? 1 : 0);
  const prevBatPairRef = useRef<{ b1: string; b2: string }>({
    b1: batter1Name,
    b2: batter2Name,
  });
  useEffect(() => {
    const prev = prevBatPairRef.current;
    if (strikerIndex === 2) {
      setBatSlideRow(1);
    } else if (
      prev.b1 &&
      prev.b2 &&
      prev.b1 === batter2Name &&
      prev.b2 === batter1Name
    ) {
      // Names swapped on strike change -> slide briefly from row 2 up to row 1
      setBatSlideRow(1);
      const raf = window.requestAnimationFrame(() => setBatSlideRow(0));
      prevBatPairRef.current = { b1: batter1Name, b2: batter2Name };
      return () => window.cancelAnimationFrame(raf);
    } else {
      setBatSlideRow(0);
    }
    prevBatPairRef.current = { b1: batter1Name, b2: batter2Name };
    return undefined;
  }, [strikerIndex, batter1Name, batter2Name]);

  const isFourEvt = eventPreset?.badge === '4';
  const isSixEvt = eventPreset?.badge === '6';
  const isWicketEvt = eventPreset?.badge === 'W';
  const isFreeHitOrPowerplay =
    eventPreset?.badge === 'FH' ||
    /FREE\s*HIT|POWER\s*PLAY|\bPP\b/i.test(`${topHoodText} ${bottomTickerText}`);
  const isInBarEvent = isFourEvt || isSixEvt || isWicketEvt;

  const content = (
    <div
      className="mx-auto select-none relative"
      style={{
        width: compact ? `${BASE_WIDTH}px` : '100%',
        maxWidth: compact ? `${BASE_WIDTH}px` : '1260px',
        height: `${BASE_HEIGHT}px`,
        fontFamily: '"Roboto Condensed", "Oswald", "Noto Sans Devanagari", "Noto Sans Gujarati", var(--font-display), sans-serif',
      }}
    >
      {/* ================= TOP CENTER PURPLE TARGET / STATUS HOOD ================= */}
      <div className="flex items-end justify-center h-[28px] relative z-20 -mb-[2px] lp-anim-hood-drop">
        {/* Left stepped purple ear */}
        <div
          aria-hidden="true"
          className="h-[13px] w-[18px] -mr-[6px]"
          style={{
            background: 'linear-gradient(180deg, #7E22CE 0%, #3B0764 100%)',
            clipPath: 'polygon(38% 0%, 100% 0%, 100% 100%, 0% 100%)',
            borderTop: '1.5px solid #E879F9',
          }}
        />
        {/* Main central purple trapezoid hood */}
        <div
          className={`relative px-7 h-[28px] flex items-center justify-center shadow-lg overflow-hidden ${
            isFreeHitOrPowerplay ? 'lp-anim-hood-breathe' : ''
          }`}
          style={{
            minWidth: '188px',
            background: 'linear-gradient(180deg, #6B12B8 0%, #43087A 52%, #240347 100%)',
            clipPath: 'polygon(14px 0%, calc(100% - 14px) 0%, 100% 100%, 0% 100%)',
            boxShadow: 'inset 0 2px 0 rgba(240, 171, 252, 0.75)',
          }}
        >
          {eventPreset ? (
            <span
              key={`hood-event-${activeEvent?.id ?? eventPreset.badge}`}
              className={`lightning-hood-slide font-black uppercase tracking-wider text-white whitespace-nowrap tabular-nums inline-flex items-center gap-1.5 ${
                isWicketEvt ? 'lp-anim-lw-shake' : ''
              }`}
              style={{
                fontSize: '15px',
                lineHeight: 1,
                color: eventPreset.accentColor,
                textShadow: `0 0 10px ${eventPreset.glowColor}`,
              }}
            >
              {eventPreset.headline}
            </span>
          ) : effectiveBanner && effectiveBanner.badge ? (
            <span
              className="font-black uppercase italic tracking-wider whitespace-nowrap tabular-nums"
              style={{
                fontSize: '15px',
                lineHeight: 1,
                color: effectiveBanner.kind === 'WINNER' ? '#FACC15' : '#FFFFFF',
                textShadow: '0 1px 4px rgba(0,0,0,0.65)',
              }}
            >
              {effectiveBanner.kind === 'WINNER' ? 'MATCH RESULT' : effectiveBanner.badge}
            </span>
          ) : activeHoodSlide ? (
            <span
              key={`hood-${activeHoodSlide.key}-${activeHoodSlide.value}`}
              className="lightning-hood-slide font-black uppercase tracking-wider text-white whitespace-nowrap tabular-nums inline-flex items-center gap-1.5"
              style={{
                fontSize: '15px',
                lineHeight: 1,
                textShadow: '0 1px 4px rgba(0,0,0,0.65)',
              }}
            >
              <span>{activeHoodSlide.label}</span>
              <span className="text-fuchsia-300">-</span>
              <span style={{ color: activeHoodSlide.valueColor }}>
                {activeHoodSlide.value}
              </span>
            </span>
          ) : (
            <span
              className="font-black uppercase tracking-wider text-white whitespace-nowrap tabular-nums"
              style={{
                fontSize: '15px',
                lineHeight: 1,
                textShadow: '0 1px 4px rgba(0,0,0,0.65)',
              }}
            >
              {topHoodText}
            </span>
          )}
        </div>
        {/* Right stepped purple ear */}
        <div
          aria-hidden="true"
          className="h-[13px] w-[18px] -ml-[6px]"
          style={{
            background: 'linear-gradient(180deg, #7E22CE 0%, #3B0764 100%)',
            clipPath: 'polygon(0% 0%, 62% 0%, 100% 100%, 0% 100%)',
            borderTop: '1.5px solid #E879F9',
          }}
        />
      </div>

      {/* ================= MAIN HEXAGONAL CHEVRON FRAME ================= */}
      <div
        className="relative w-full h-[76px] p-[3px]"
        style={{
          background:
            'linear-gradient(180deg, #091344 0%, #1E1B4B 48%, #9333EA 82%, #D946EF 100%)',
          clipPath:
            'polygon(22px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 22px 100%, 0% 50%)',
          boxShadow: '0 8px 26px rgba(15, 23, 42, 0.55)',
        }}
      >
        {/* In-bar Event Edge Glow Overlays (FOUR: Green/Cyan, SIX: Gold/Orange, WICKET: Red) */}
        {isFourEvt && (
          <div
            key={`lp-four-edge-${activeEvent?.id}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 lp-anim-edge-glow"
            style={{
              boxShadow: 'inset 0 0 0 3px #22D3EE, inset 0 0 24px rgba(34, 197, 94, 0.78)',
              clipPath:
                'polygon(22px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 22px 100%, 0% 50%)',
            }}
          />
        )}
        {isSixEvt && (
          <div
            key={`lp-six-edge-${activeEvent?.id}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 lp-anim-edge-glow"
            style={{
              boxShadow: 'inset 0 0 0 3px #FACC15, inset 0 0 28px rgba(249, 115, 22, 0.85)',
              clipPath:
                'polygon(22px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 22px 100%, 0% 50%)',
            }}
          />
        )}
        {isWicketEvt && (
          <div
            key={`lp-wkt-edge-${activeEvent?.id}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 lp-anim-edge-glow"
            style={{
              boxShadow: 'inset 0 0 0 3px #EF4444, inset 0 0 28px rgba(220, 38, 38, 0.85)',
              clipPath:
                'polygon(22px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 22px 100%, 0% 50%)',
            }}
          />
        )}

        <div
          className="relative w-full h-full flex items-stretch overflow-hidden"
          style={{
            background: '#08123D',
            clipPath:
              'polygon(20px 0%, calc(100% - 20px) 0%, 100% 50%, calc(100% - 20px) 100%, 20px 100%, 0% 50%)',
          }}
        >
          {/* Fast diagonal cyan/green sweep across the bar on FOUR */}
          {isFourEvt && (
            <div
              key={`lp-four-sweep-${activeEvent?.id}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-[28%] z-30 lp-anim-four-sweep"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(34, 211, 238, 0.55) 45%, rgba(74, 222, 128, 0.72) 55%, transparent 100%)',
              }}
            />
          )}

          {/* Electric gold/orange border surge rails on SIX */}
          {isSixEvt && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[4px] z-30 overflow-hidden"
                style={{ background: 'rgba(250,204,21,0.28)' }}
              >
                <div
                  className="lightning-event-line-fast h-full w-2/5 rounded-full"
                  style={{
                    background: 'linear-gradient(90deg, transparent 0%, #F97316 45%, #FEF08A 100%)',
                    boxShadow: '0 0 12px #FACC15',
                  }}
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[4px] z-30 overflow-hidden"
                style={{ background: 'rgba(250,204,21,0.28)' }}
              >
                <div
                  className="lightning-event-line-slow h-full w-2/5 rounded-full"
                  style={{
                    background: 'linear-gradient(90deg, #FEF08A 0%, #F97316 55%, transparent 100%)',
                    boxShadow: '0 0 12px #FACC15',
                  }}
                />
              </div>
            </>
          )}

          {/* 1. FAR LEFT WHITE WING: BATTING TEAM NAME */}
          <div
            className="w-[218px] shrink-0 flex items-center justify-center pl-5 pr-1.5 relative overflow-hidden lp-anim-wing-l"
            style={{
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 56%, #DCE4F0 100%)',
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0 w-full">
              <img
                src={effectiveShowLogo && batTeamLogo ? batTeamLogo : STAR_EVENT_LIVE_LOGO}
                alt={cleanBatCode}
                referrerPolicy="no-referrer"
                className="w-9 h-9 object-contain shrink-0 block"
                style={{ border: 'none', borderRadius: 0, background: 'transparent' }}
              />
              <span
                className="font-black uppercase tracking-tight leading-[1.08] text-left break-words min-w-0 flex-1 line-clamp-2"
                style={{
                  color: '#09154A',
                  fontSize: getWingTeamFontSize(cleanBatName),
                }}
              >
                {cleanBatName}
              </span>
            </div>
          </div>

          <LightningDivider uid={`${uid}-1`} />

          {eventPreset && !isInBarEvent ? (
            (
              <div
                key={`lp-event-${activeEvent?.id ?? eventPreset.badge}`}
                className="lightning-event-wipe flex-1 min-w-0 relative overflow-hidden flex items-center"
                style={{
                  background: eventPreset.bgGradient,
                  boxShadow: `inset 0 0 28px ${eventPreset.glowColor}`,
                }}
                role="status"
                aria-live="assertive"
              >
                {/* Top glowing speed line traveling across the bar */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[4px] overflow-hidden"
                  style={{ background: 'rgba(255,255,255,0.22)' }}
                >
                  <div
                    className="lightning-event-line-fast h-full w-2/5 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, transparent 0%, ${eventPreset.lineColor} 50%, #FFFFFF 100%)`,
                      boxShadow: `0 0 10px ${eventPreset.lineColor}`,
                    }}
                  />
                </div>

                {/* Bottom glowing speed line traveling opposite for kinetic rail feel */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[4px] overflow-hidden"
                  style={{ background: 'rgba(255,255,255,0.22)' }}
                >
                  <div
                    className="lightning-event-line-slow h-full w-2/5 rounded-full"
                    style={{
                      background: `linear-gradient(90deg, #FFFFFF 0%, ${eventPreset.lineColor} 50%, transparent 100%)`,
                      boxShadow: `0 0 10px ${eventPreset.lineColor}`,
                    }}
                  />
                </div>

                {/* Diagonal sweeping light streak */}
                <div
                  aria-hidden="true"
                  className="lightning-event-beam pointer-events-none absolute inset-y-0 left-0 w-1/4"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
                  }}
                />

                {/* Inline horizontal traveling marquee line strictly inside the scoreboard patti */}
                <div className="relative z-10 w-full overflow-hidden">
                  <div className="lightning-event-marquee-track">
                    {[0, 1].map((dup) => (
                      <div
                        key={dup}
                        aria-hidden={dup === 1}
                        className="flex items-center shrink-0 gap-7 pr-7"
                      >
                        {[0, 1, 2].map((idx) => (
                          <div key={idx} className="inline-flex items-center gap-3.5 shrink-0">
                            <span
                              className="inline-flex items-center justify-center rounded-md px-3 h-[42px] font-black italic tabular-nums shrink-0 shadow-md"
                              style={{
                                background: eventPreset.badgeBg,
                                color: eventPreset.badgeText,
                                fontSize: eventPreset.badge.length > 1 ? '21px' : '28px',
                                lineHeight: 1,
                                minWidth: '48px',
                                transform: 'skewX(-12deg)',
                              }}
                            >
                              {eventPreset.badge}
                            </span>
                            <span
                              className="font-black italic uppercase tracking-[0.06em] whitespace-nowrap"
                              style={{
                                color: eventPreset.textColor,
                                fontSize: '36px',
                                lineHeight: 1,
                                textShadow:
                                  eventPreset.textColor === '#FFFFFF'
                                    ? `0 2px 10px rgba(0,0,0,0.55), 0 0 18px ${eventPreset.glowColor}`
                                    : '0 2px 0 rgba(255,255,255,0.4)',
                              }}
                            >
                              {eventPreset.headline}
                            </span>
                            <span
                              aria-hidden="true"
                              className="inline-block w-[5px] h-[28px] rounded-[1px] shrink-0 opacity-80"
                              style={{
                                background: eventPreset.accentColor,
                                transform: 'skewX(-22deg)',
                                boxShadow: `0 0 8px ${eventPreset.accentColor}`,
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          ) : effectiveBanner && !isInBarEvent ? (
            effectiveBanner.kind === 'WINNER' ? (
              <div
                className="flex-1 min-w-0 flex flex-col items-center justify-start overflow-hidden relative lp-anim-winner-zoom"
                style={{
                  background:
                    'linear-gradient(180deg, #0044C7 0%, #002882 44%, #001A5C 60%, #000E3A 100%)',
                }}
                role="status"
                aria-live="polite"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-amber-300/90 to-transparent"
                />
                {/* Shimmering golden shine sweep across winner strip */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-[26%] lp-anim-winner-shine z-20"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(254,240,138,0.45) 50%, transparent 100%)',
                  }}
                />
                {/* Centered hot-pink tapered WINNER badge */}
                <div
                  className="px-7 h-[30px] flex items-center justify-center shrink-0 rounded-b-sm shadow-lg"
                  style={{
                    minWidth: '156px',
                    background:
                      'linear-gradient(180deg, #F61A9A 0%, #D10B7F 55%, #8F0457 100%)',
                    clipPath: 'polygon(0% 0%, 100% 0%, 91% 100%, 9% 100%)',
                    boxShadow:
                      '0 4px 14px rgba(219, 39, 119, 0.55), inset 0 1px 0 rgba(255,255,255,0.45)',
                  }}
                >
                  <span
                    className="font-black uppercase tracking-wider text-white whitespace-nowrap"
                    style={{ fontSize: '18px', lineHeight: 1 }}
                  >
                    {effectiveBanner.badge || 'WINNER'}
                  </span>
                </div>

                {/* Winner headline with gold-highlighted numbers */}
                <div className="flex-1 w-full flex items-center justify-center px-6 pb-1 overflow-hidden">
                  <span
                    className="font-black uppercase tracking-wide text-center truncate tabular-nums"
                    style={{
                      fontSize: '23px',
                      lineHeight: 1.15,
                      textShadow: '0 2px 10px rgba(0,0,0,0.6)',
                    }}
                  >
                    {String(effectiveBanner.headline || '')
                      .split(/(\d+)/)
                      .map((part, idx) =>
                        /^\d+$/.test(part) ? (
                          <span key={idx} style={{ color: '#FACC15' }}>
                            {part}
                          </span>
                        ) : (
                          <span key={idx} className="text-white">
                            {part}
                          </span>
                        )
                      )}
                  </span>
                </div>
              </div>
            ) : (
              <div
                className="flex-1 min-w-0 flex flex-col justify-between overflow-hidden relative"
                style={{
                  background:
                    effectiveBanner.kind === 'HIGHLIGHT'
                      ? 'linear-gradient(180deg, #43087A 0%, #002882 48%, #001040 100%)'
                      : 'linear-gradient(180deg, #0044C7 0%, #002882 44%, #001A5C 52%, #001040 100%)',
                }}
                role="status"
                aria-live="polite"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-300/80 to-transparent"
                />
                {/* Upper Headline Row */}
                <div className="flex-1 flex items-center justify-center gap-4 px-6 overflow-hidden">
                  {effectiveBanner.kind === 'VERSUS' ? (
                    <>
                      <span
                        className="font-black uppercase italic text-white tracking-wide text-center leading-tight break-words"
                        style={{
                          fontSize: getVersusTeamFontSize(
                            effectiveBanner.leftTeamName || cleanBatName,
                            effectiveBanner.rightTeamName || cleanBowlName
                          ),
                        }}
                      >
                        {effectiveBanner.leftTeamName || cleanBatName}
                      </span>
                      <span
                        className="px-4 py-1 rounded-md font-black italic uppercase text-white text-[18px] tracking-wider shrink-0 shadow-md"
                        style={{
                          background:
                            'linear-gradient(180deg, #F61A9A 0%, #CC0A7B 55%, #8E0456 100%)',
                          clipPath: 'polygon(0% 0%, 100% 0%, 90% 100%, 10% 100%)',
                        }}
                      >
                        VS
                      </span>
                      <span
                        className="font-black uppercase italic text-white tracking-wide text-center leading-tight break-words"
                        style={{
                          fontSize: getVersusTeamFontSize(
                            effectiveBanner.leftTeamName || cleanBatName,
                            effectiveBanner.rightTeamName || cleanBowlName
                          ),
                        }}
                      >
                        {effectiveBanner.rightTeamName || cleanBowlName}
                      </span>
                    </>
                  ) : (
                    <>
                      {effectiveBanner.badge && (
                        <span
                          className="px-3 py-0.5 rounded font-black uppercase tracking-wider shrink-0 shadow-sm"
                          style={{
                            background:
                              effectiveBanner.kind === 'HIGHLIGHT'
                                ? 'linear-gradient(180deg, #FEF08A 0%, #FACC15 100%)'
                                : 'linear-gradient(180deg, #F61A9A 0%, #CC0A7B 100%)',
                            color:
                              effectiveBanner.kind === 'HIGHLIGHT'
                                ? '#09154A'
                                : '#FFFFFF',
                            fontSize: '12px',
                          }}
                        >
                          {effectiveBanner.badge}
                        </span>
                      )}
                      <span
                        className="font-black uppercase italic tracking-wide truncate text-white"
                        style={{
                          fontSize: '21px',
                          lineHeight: 1.1,
                        }}
                      >
                        {effectiveBanner.headline}
                      </span>
                    </>
                  )}
                </div>

                {/* Lower Pearl-White Ticker Row with Magenta Accent Slashes */}
                <div
                  className="h-[22px] flex items-center justify-center gap-2 px-4 shrink-0"
                  style={{
                    background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 100%)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block w-[4px] h-[13px] shrink-0 rounded-[1px]"
                    style={{ background: '#D946EF', transform: 'skewX(22deg)' }}
                  />
                  <span
                    className="font-black uppercase tracking-wide truncate"
                    style={{ color: '#09154A', fontSize: '13px', lineHeight: 1 }}
                  >
                    {effectiveBanner.subline || bottomTickerText}
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-block w-[4px] h-[13px] shrink-0 rounded-[1px]"
                    style={{ background: '#D946EF', transform: 'skewX(-22deg)' }}
                  />
                </div>
              </div>
            )
          ) : (
            <>
          {/* 2. LEFT-CENTER ROYAL BLUE METALLIC PANEL: BATTERS */}
          <div
            className="flex-1 min-w-[214px] flex flex-col justify-center px-3.5 relative overflow-hidden lp-anim-blue-panel-l"
            style={{
              background:
                'linear-gradient(180deg, #0044C7 0%, #002882 44%, #001A5C 52%, #001040 100%)',
            }}
          >
            {/* Glossy top sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-300/80 to-transparent"
            />
            {winnerInfo ? (
              <div className="flex items-center justify-center text-center px-2">
                <span className="font-black uppercase italic text-[#FACC15] text-[18px] tracking-wide truncate">
                  {winnerInfo.headline}
                </span>
              </div>
            ) : (
              <div className="relative flex flex-col">
                {/* Sliding electric cyan bat strike icon (moves smoothly vertically on strike rotation) */}
                <span
                  aria-hidden="true"
                  className="lp-bat-slider pointer-events-none absolute left-0 top-[14px] inline-block w-[16px] h-[5px] rounded-full z-10"
                  style={{
                    transform: `translate3d(0, ${batSlideRow * 33}px, 0) rotate(-42deg)`,
                    background: 'linear-gradient(90deg, #7DD3FC 0%, #0EA5E9 100%)',
                    boxShadow: '0 0 8px rgba(56, 189, 248, 0.95)',
                  }}
                />
                {/* Batter 1 */}
                <div
                  className="flex items-center justify-between gap-2 h-[33px] border-b border-sky-400/35"
                  style={{
                    opacity: batter1Dimmed ? 0.42 : 1,
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0 pl-[24px]">
                    <span
                      className="font-black uppercase italic text-white truncate tracking-wide"
                      style={{ fontSize: '19px', lineHeight: 1 }}
                    >
                      {batter1Name}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2.5 shrink-0 tabular-nums">
                    <LpFlipNumber
                      value={formatTwoDigit(batter1Runs)}
                      className="font-black"
                      style={{ color: '#FACC15', fontSize: '21px', lineHeight: 1 }}
                    />
                    <span
                      className="font-extrabold text-white/95"
                      style={{ fontSize: '14px', lineHeight: 1 }}
                    >
                      {formatTwoDigit(batter1Balls)}
                    </span>
                  </div>
                </div>

                {/* Batter 2 */}
                <div
                  className="flex items-center justify-between gap-2 h-[33px]"
                  style={{
                    opacity: batter2Dimmed ? 0.42 : 1,
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0 pl-[24px]">
                    <span
                      className="font-black uppercase italic text-white/95 truncate tracking-wide"
                      style={{ fontSize: '19px', lineHeight: 1 }}
                    >
                      {batter2Name}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2.5 shrink-0 tabular-nums">
                    <LpFlipNumber
                      value={formatTwoDigit(batter2Runs)}
                      className="font-black"
                      style={{ color: '#FACC15', fontSize: '21px', lineHeight: 1 }}
                    />
                    <span
                      className="font-extrabold text-white/95"
                      style={{ fontSize: '14px', lineHeight: 1 }}
                    >
                      {formatTwoDigit(batter2Balls)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <LightningDivider uid={`${uid}-2`} flip />

          {/* 3. CENTER PEARL-WHITE SCORE & MAGENTA SCORE PILL PANEL */}
          <div
            className="w-[308px] shrink-0 flex flex-col justify-between px-3 py-[3px] relative overflow-hidden lp-anim-center-pill"
            style={{
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 58%, #E2E8F0 100%)',
            }}
          >
            {/* WICKET deep red pulse wave radiating outward from the score box */}
            {isWicketEvt && (
              <div
                key={`lp-wkt-wave-${activeEvent?.id}`}
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-[21px] w-[96px] h-[96px] -ml-[48px] -mt-[48px] rounded-full z-20 lp-anim-wicket-wave"
                style={{
                  border: '4px solid #EF4444',
                  background: 'radial-gradient(circle, rgba(220,38,38,0.5) 0%, transparent 70%)',
                }}
              />
            )}

            {/* Upper Row: Team v Team | Magenta Score Pill | Overs (MaxOvers) */}
            <div className="relative z-10 flex items-center justify-between gap-1.5 h-[42px]">
              <span
                className="font-black uppercase tracking-tight whitespace-nowrap"
                style={{ color: '#09154A', fontSize: '15px', lineHeight: 1 }}
              >
                {cleanBatCode.slice(0, 5)} v {cleanBowlCode.slice(0, 5)}
              </span>

              {/* Iconic Hot-Pink / Magenta Tapered Score Badge with FOUR/SIX/WICKET animations */}
              <div
                key={isInBarEvent ? `lp-pill-${activeEvent?.id}` : 'lp-pill-live'}
                className={`relative px-3.5 h-[38px] flex items-center justify-center rounded-md overflow-hidden ${
                  isFourEvt
                    ? 'lp-anim-score-flip-four'
                    : isSixEvt
                      ? 'lp-anim-six-bounce'
                      : isWicketEvt
                        ? 'lp-anim-lw-shake'
                        : ''
                }`}
                style={{
                  minWidth: '108px',
                  background: isWicketEvt
                    ? 'linear-gradient(180deg, #EF4444 0%, #B91C1C 60%, #7F1D1D 100%)'
                    : 'linear-gradient(180deg, #F61A9A 0%, #CC0A7B 55%, #8E0456 100%)',
                  clipPath: 'polygon(0% 0%, 100% 0%, 92% 100%, 8% 100%)',
                  boxShadow:
                    '0 3px 10px rgba(219, 39, 119, 0.45), inset 0 1.5px 0 rgba(255,255,255,0.45)',
                }}
              >
                <span
                  className="font-black text-white tabular-nums tracking-tight whitespace-nowrap"
                  style={{
                    fontSize: '27px',
                    lineHeight: 1,
                    textShadow: '0 2px 4px rgba(0,0,0,0.4)',
                  }}
                >
                  <LpFlipNumber value={`${runs} - ${wickets}`} />
                </span>

                {/* FOUR flip-reveal stamp */}
                {isFourEvt && (
                  <span
                    key={`lp-four-stamp-${activeEvent?.id}`}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center font-black italic uppercase tracking-wider lp-anim-score-badge-four"
                    style={{
                      background: 'linear-gradient(180deg, #10B981 0%, #06B6D4 100%)',
                      color: '#052E16',
                      fontSize: '23px',
                      lineHeight: 1,
                    }}
                  >
                    FOUR
                  </span>
                )}

                {/* SIX slide-up stamp */}
                {isSixEvt && (
                  <span
                    key={`lp-six-stamp-${activeEvent?.id}`}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center font-black italic uppercase tracking-wider lp-anim-six-slide"
                    style={{
                      background: 'linear-gradient(180deg, #FACC15 0%, #F97316 100%)',
                      color: '#431407',
                      fontSize: '24px',
                      lineHeight: 1,
                    }}
                  >
                    SIX
                  </span>
                )}

                {/* WICKET stamp */}
                {isWicketEvt && (
                  <span
                    key={`lp-wkt-stamp-${activeEvent?.id}`}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center font-black italic uppercase tracking-wide text-white"
                    style={{
                      background: 'linear-gradient(180deg, #DC2626 0%, #7F1D1D 100%)',
                      fontSize: '20px',
                      lineHeight: 1,
                      textShadow: '0 2px 6px rgba(0,0,0,0.55)',
                    }}
                  >
                    WICKET
                  </span>
                )}
              </div>

              <span
                className="font-black tabular-nums whitespace-nowrap inline-flex items-baseline gap-1"
                style={{ color: '#09154A', fontSize: '15px', lineHeight: 1 }}
              >
                <LpFlipNumber value={oversText} /> ({maxOvers})
              </span>
            </div>

            {/* Lower Row: Slanted Magenta Accent Slashes + Need / Info Ticker */}
            <div className="h-[22px] flex items-center justify-center gap-2 border-t border-slate-200/80 px-1">
              <span
                aria-hidden="true"
                className="inline-block w-[4px] h-[14px] shrink-0 rounded-[1px]"
                style={{
                  background: '#D946EF',
                  transform: 'skewX(22deg)',
                }}
              />
              <span
                className="font-black uppercase tracking-wide truncate tabular-nums"
                style={{ color: '#0B154A', fontSize: '13.5px', lineHeight: 1 }}
              >
                {winnerInfo ? winnerInfo.summaryLine : bottomTickerText}
              </span>
              <span
                aria-hidden="true"
                className="inline-block w-[4px] h-[14px] shrink-0 rounded-[1px]"
                style={{
                  background: '#D946EF',
                  transform: 'skewX(-22deg)',
                }}
              />
            </div>
          </div>

          <LightningDivider uid={`${uid}-3`} />

          {/* 4. RIGHT-CENTER ROYAL BLUE METALLIC PANEL: BOWLER & OVER BALLS OR OVERSIZED BOTTOM NEED */}
          <div
            className={`flex-1 min-w-[214px] flex flex-col justify-center relative overflow-hidden lp-anim-blue-panel-r ${
              bottomNeed ? 'px-2.5' : 'px-3.5'
            }`}
            style={{
              background:
                'linear-gradient(180deg, #0044C7 0%, #002882 44%, #001A5C 52%, #001040 100%)',
            }}
          >
            {/* Glossy top sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-300/80 to-transparent"
            />
            {bottomNeed ? (
              <div
                className="w-full h-full flex items-center justify-between tabular-nums"
                aria-label={`${bottomNeed.runsValue} ${bottomNeed.middleTop} ${bottomNeed.middleBottom} ${bottomNeed.ballsValue} ${bottomNeed.rightLabel}`}
              >
                <div className="flex-1 flex items-center justify-center px-1">
                  <span
                    className="font-black italic leading-none tracking-tight"
                    style={{
                      color: '#FACC15',
                      fontSize: '36px',
                      textShadow: '0 2px 10px rgba(250, 204, 21, 0.45)',
                    }}
                  >
                    {bottomNeed.runsValue}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-[68%] w-[2px] shrink-0"
                  style={{ background: 'rgba(125, 211, 252, 0.55)' }}
                />
                <div className="flex flex-col items-center justify-center px-2 leading-none shrink-0">
                  <span
                    className="font-black uppercase tracking-wider text-white"
                    style={{ fontSize: '12px', lineHeight: 1.12 }}
                  >
                    {bottomNeed.middleTop}
                  </span>
                  <span
                    className="font-black uppercase tracking-wider text-sky-200"
                    style={{ fontSize: '12px', lineHeight: 1.12 }}
                  >
                    {bottomNeed.middleBottom}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-[68%] w-[2px] shrink-0"
                  style={{ background: 'rgba(125, 211, 252, 0.55)' }}
                />
                <div className="flex-1 flex items-center justify-center px-1">
                  <span
                    className="font-black italic leading-none tracking-tight"
                    style={{
                      color: '#FACC15',
                      fontSize: '36px',
                      textShadow: '0 2px 10px rgba(250, 204, 21, 0.45)',
                    }}
                  >
                    {bottomNeed.ballsValue}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-[68%] w-[2px] shrink-0"
                  style={{ background: 'rgba(125, 211, 252, 0.55)' }}
                />
                <div className="flex items-center justify-center pl-2.5 pr-1 shrink-0">
                  <span
                    className="font-black uppercase tracking-wider text-white"
                    style={{ fontSize: '15px', lineHeight: 1 }}
                  >
                    {bottomNeed.rightLabel}
                  </span>
                </div>
              </div>
            ) : (
              <>
            {/* Top Row: Bowler Name + Figures + Overs */}
            <div
              className="flex items-center justify-between gap-2 h-[33px] border-b border-sky-400/35"
              style={{
                opacity: overCompletedDimmed ? 0.42 : 1,
                transition: 'opacity 220ms ease',
              }}
            >
              <span
                className="font-black uppercase italic text-white truncate tracking-wide"
                style={{ fontSize: '19px', lineHeight: 1 }}
              >
                {bowlerName}
              </span>
              <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                <LpFlipNumber
                  value={bowlerFigs}
                  className="font-black whitespace-nowrap"
                  style={{ color: '#FACC15', fontSize: '20px', lineHeight: 1 }}
                />
                <LpFlipNumber
                  value={bowlerOvers}
                  className="font-extrabold text-white/95 whitespace-nowrap"
                  style={{ fontSize: '14px', lineHeight: 1 }}
                />
              </div>
            </div>

            {/* Bottom Row: Glowing Neon-Blue Over Ball Circles */}
            <div
              className="flex items-center gap-1.5 h-[33px]"
              style={{
                opacity: overCompletedDimmed ? 0.42 : 1,
                transition: 'opacity 220ms ease',
              }}
            >
              {Array.from({ length: totalBallSlots }).map((_, idx) => {
                const ball = visibleBalls[idx];
                if (!ball) {
                  return (
                    <span
                      key={`empty-ball-${idx}`}
                      className="inline-flex items-center justify-center rounded-full shrink-0"
                      style={{
                        width: '21px',
                        height: '21px',
                        border: '2px solid #38BDF8',
                        background: 'rgba(2, 132, 199, 0.14)',
                        boxShadow: 'inset 0 0 4px rgba(56, 189, 248, 0.45)',
                      }}
                    />
                  );
                }

                const raw = String(ball.label || '0').trim().toUpperCase();
                const isDot = raw === '•' || raw === '0' || raw === '.';
                const isWicket = Boolean(ball.isWicket) || raw === 'W' || raw.startsWith('W+');
                const isSix = !isWicket && Boolean(ball.isBoundary6);
                const isFour = !isWicket && !isSix && Boolean(ball.isBoundary4);

                let bg = 'radial-gradient(circle at 35% 30%, #38BDF8 0%, #06B6D4 65%, #0284C7 100%)';
                let border = '1.5px solid #7DD3FC';
                let color = '#FFFFFF';
                let glow = '0 0 7px rgba(56, 189, 248, 0.75)';

                if (isWicket) {
                  bg = 'radial-gradient(circle at 35% 30%, #F87171 0%, #DC2626 62%, #991B1B 100%)';
                  border = '1.8px solid #FECACA';
                  color = '#FFFFFF';
                  glow = '0 0 9px rgba(239, 68, 68, 0.9)';
                } else if (isSix) {
                  bg = 'radial-gradient(circle at 35% 30%, #FEF08A 0%, #EAB308 65%, #CA8A04 100%)';
                  border = '1.8px solid #FEF9C3';
                  color = '#09090B';
                  glow = '0 0 9px rgba(250, 204, 21, 0.9)';
                } else if (isFour) {
                  bg = 'radial-gradient(circle at 35% 30%, #4ADE80 0%, #16A34A 68%, #15803D 100%)';
                  border = '1.8px solid #BBF7D0';
                  color = '#FFFFFF';
                  glow = '0 0 9px rgba(34, 197, 94, 0.88)';
                } else if (isDot) {
                  bg = 'radial-gradient(circle at 35% 30%, #F8FAFC 0%, #CBD5E1 70%, #94A3B8 100%)';
                  border = '1.5px solid #FFFFFF';
                  color = '#0F172A';
                  glow = '0 0 5px rgba(226, 232, 240, 0.55)';
                }

                const isNewBall = newBallIds.has(ball.id);
                return (
                  <span
                    key={ball.id}
                    className={`inline-flex items-center justify-center rounded-full font-black leading-none shrink-0 tabular-nums ${
                      isNewBall ? 'lp-anim-ball-pop' : ''
                    }`}
                    style={{
                      minWidth: '21px',
                      height: '21px',
                      padding: raw.length > 1 ? '0 4px' : undefined,
                      background: bg,
                      border,
                      color,
                      boxShadow: glow,
                      fontSize: raw.length > 2 ? '9px' : raw.length === 2 ? '10px' : '12px',
                    }}
                  >
                    {isDot ? '' : raw}
                  </span>
                );
              })}
            </div>
              </>
            )}
          </div>
            </>
          )}

          <LightningDivider uid={`${uid}-4`} flip />

          {/* 5. FAR RIGHT WHITE WING: BOWLING TEAM NAME + SHORT CODE */}
          <div
            className="w-[218px] shrink-0 flex items-center justify-center pl-1.5 pr-5 relative overflow-hidden lp-anim-wing-r"
            style={{
              background: 'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 56%, #DCE4F0 100%)',
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0 w-full justify-end">
              <div className="min-w-0 flex-1 text-right">
                <div
                  className="font-black uppercase tracking-tight leading-[1.08] break-words line-clamp-2"
                  style={{
                    color: '#09154A',
                    fontSize: getWingTeamFontSize(cleanBowlName),
                  }}
                >
                  {cleanBowlName}
                </div>
                {cleanBowlName.length <= 15 && cleanBowlCode && cleanBowlCode !== cleanBowlName && (
                  <div
                    className="font-extrabold uppercase tracking-wider mt-0.5 whitespace-nowrap"
                    style={{ color: '#1E293B', fontSize: '10px', lineHeight: 1 }}
                  >
                    {cleanBowlCode}
                  </div>
                )}
              </div>
              <img
                src={effectiveShowLogo && bowlTeamLogo ? bowlTeamLogo : STAR_EVENT_LIVE_LOGO}
                alt={cleanBowlCode}
                referrerPolicy="no-referrer"
                className="w-9 h-9 object-contain shrink-0 block"
                style={{ border: 'none', borderRadius: 0, background: 'transparent' }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (!compact) {
    return <div className="w-full">{content}</div>;
  }

  return (
    <div
      ref={outerRef}
      className="w-full overflow-hidden flex justify-center"
      style={{ height: `${Math.ceil(BASE_HEIGHT * scale)}px` }}
    >
      <div
        style={{
          width: `${BASE_WIDTH}px`,
          height: `${BASE_HEIGHT}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top center',
          flexShrink: 0,
        }}
      >
        {content}
      </div>
    </div>
  );
}

export const LightningProScoreboardBar = memo(LightningProScoreboardBarInner);
