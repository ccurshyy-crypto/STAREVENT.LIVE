import { type CSSProperties, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

const CARBON_RED_BAR_IMAGE =
  '/assets/aistudio/AUCTION__20261130_170055_0000_5c0fd920.png';
const CARBON_RED_TOSS_BAR_IMAGE =
  '/assets/aistudio/toss_png_by_crushyy_4539e08f.png';
const CARBON_RED_WINNER_BAR_IMAGE =
  '/assets/aistudio/WINNER_BOTTEM_71cf5f04.png';
const CARBON_RED_TOURNAMENT_BAR_IMAGE =
  '/assets/aistudio/Purple_and_Green_Modern_Cricket_Best_Moment_Video_f90cd9b7.png';

export interface CarbonRedScoreboardBarProps {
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
  projectedScore?: number;
  crr: string;
  rrr?: string;
  target?: number | null;
  needRuns?: number | null;
  needBalls?: number | null;
  batter1Name: string;
  batter1Runs?: number | string;
  batter1Balls?: number | string;
  batter2Name: string;
  batter2Runs?: number | string;
  batter2Balls?: number | string;
  batter1Dimmed?: boolean;
  batter2Dimmed?: boolean;
  strikerIndex?: 1 | 2;
  bowlerName: string;
  bowlerFigs: string;
  bowlerOvers: string;
  balls?: ProScoreboardBallDot[];
  /** True after an over completes and before the next bowler is selected — dims bowler text & ball boxes */
  overCompletedDimmed?: boolean;
  tickerTitle: string;
  tournamentName?: string;
  tossText?: string;
  brandTitle?: string;
  activeEvent?: TataIplEventBanner | null;
  winnerInfo?: TataIplWinnerInfo | null;
  winnerTeamCode?: string;
  winnerTeamLogo?: string;
  patiBanner?: ScoreboardPatiBanner | null;
  bottomNeed?: ScoreboardBottomNeedInfo | null;
  compact?: boolean;
}

function crIsLightHex(hex?: string): boolean {
  if (!hex) return false;
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(clean)) return false;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.5;
}

function crShadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(clean)) return hex;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const adjust = (c: number) =>
    amount >= 0 ? clamp(c + (255 - c) * amount) : clamp(c * (1 + amount));
  const r = adjust((n >> 16) & 255);
  const g = adjust((n >> 8) & 255);
  const b = adjust(n & 255);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function resolveCarbonRedEvent(
  type: string,
  batTeamCode: string,
  bowlTeamCode: string,
  strikerName: string,
  bowlerName: string,
  customCaption?: string
): {
  kind: 'SIX' | 'FOUR' | 'WICKET' | 'WIDE' | 'NOBALL' | 'FREEHIT' | 'OTHER';
  badge: string;
  label: string;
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
      kind: 'WICKET',
      badge: `${bowlTeamCode} STRIKES`,
      label: 'WICKET',
      caption: cleanCaption || `${bowlerName} TAKES A WICKET`,
      bg: 'linear-gradient(180deg, #DC2626 0%, #991B1B 48%, #7F1D1D 56%, #B91C1C 100%)',
      badgeBg: '#ffffff',
      badgeText: '#991b1b',
    };
  }
  if (normalized === 'SIX' || normalized === '6') {
    return {
      kind: 'SIX',
      badge: `${batTeamCode} · 6 RUNS`,
      label: 'SIX',
      caption: cleanCaption || `${strikerName} · MAXIMUM SIX`,
      bg: 'linear-gradient(180deg, #E3BF8F 0%, #C7965D 36%, #A5723D 58%, #BB8952 82%, #D7AB78 100%)',
      badgeBg: '#09090b',
      badgeText: '#fef08a',
    };
  }
  if (normalized === 'FOUR' || normalized === '4') {
    return {
      kind: 'FOUR',
      badge: `${batTeamCode} · 4 RUNS`,
      label: 'FOUR',
      caption: cleanCaption || `${strikerName} · BOUNDARY FOUR`,
      bg: 'linear-gradient(180deg, #E3BF8F 0%, #C7965D 36%, #A5723D 58%, #BB8952 82%, #D7AB78 100%)',
      badgeBg: '#09090b',
      badgeText: '#fef08a',
    };
  }
  if (normalized === 'NOBALL' || normalized === 'NB') {
    return {
      kind: 'NOBALL',
      badge: 'FREE HIT NEXT',
      label: 'NO BALL',
      caption: cleanCaption || `${bowlerName} OVERSTEPPED`,
      bg: 'linear-gradient(180deg, #FB923C 0%, #EA580C 46%, #9A3412 58%, #C2410C 82%, #F97316 100%)',
      badgeBg: '#ffffff',
      badgeText: '#09090b',
    };
  }
  if (normalized === 'FREEHIT') {
    return {
      kind: 'FREEHIT',
      badge: batTeamCode,
      label: 'FREE HIT',
      caption: cleanCaption || `${strikerName} ON STRIKE`,
      bg: 'linear-gradient(180deg, #FACC15 0%, #EAB308 42%, #A16207 58%, #CA8A04 82%, #FDE047 100%)',
      badgeBg: '#09090b',
      badgeText: '#fef08a',
    };
  }
  if (normalized === 'WIDE' || normalized === 'WD' || normalized === 'WIDEBALL') {
    return {
      kind: 'WIDE',
      badge: 'EXTRA RUN',
      label: 'WIDE BALL',
      caption: cleanCaption || `${bowlerName} · RE-BOWL`,
      bg: 'linear-gradient(180deg, #22C55E 0%, #16A34A 46%, #14532D 58%, #15803D 82%, #22C55E 100%)',
      badgeBg: '#ffffff',
      badgeText: '#052e16',
    };
  }
  return {
    kind: 'OTHER',
    badge: batTeamCode,
    label: String(type || 'LIVE').replace(/!+/g, '').toUpperCase(),
    caption: cleanCaption || `${batTeamCode} LIVE`,
    bg: 'linear-gradient(90deg, #050505 0%, #27272a 50%, #050505 100%)',
    badgeBg: '#ef4444',
    badgeText: '#ffffff',
  };
}

const BOUNDARY_MARQUEE_REPEATS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function BroadcastBoundaryMarqueeRibbon({
  word,
  bg,
  lightText = false,
}: {
  word: string;
  bg: string;
  lightText?: boolean;
}) {
  const isLongWord = word.length > 5;
  const wordGap = word === 'SIX' ? 58 : isLongWord ? 54 : 48;
  const renderStrip = (suffix: string) => (
    <div
      className="flex items-center shrink-0"
      style={{
        gap: wordGap,
        paddingRight: wordGap,
      }}
    >
      {BOUNDARY_MARQUEE_REPEATS.map((idx) => (
        <span
          key={`${suffix}-${idx}`}
          className="font-black uppercase shrink-0 leading-none select-none whitespace-nowrap"
          style={{
            fontFamily: "'Oswald', 'Plus Jakarta Sans', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
            fontSize: isLongWord ? 48 : 54,
            letterSpacing: word === 'SIX' ? '0.07em' : '0.05em',
            color: lightText ? '#FFFFFF' : '#0B0C11',
            textShadow: lightText
              ? '0 3px 10px rgba(0, 0, 0, 0.58)'
              : '0 1px 0 rgba(255, 240, 214, 0.45), 0 3px 6px rgba(0, 0, 0, 0.22)',
            transform: isLongWord ? 'scaleX(1.08)' : 'scaleX(1.16)',
            display: 'inline-block',
          }}
        >
          {word}
        </span>
      ))}
    </div>
  );

  return (
    <div
      className="relative w-full h-full flex items-center overflow-hidden"
      style={{
        background: bg,
        boxShadow:
          'inset 0 2px 0 rgba(255, 245, 224, 0.6), inset 0 -2px 0 rgba(22, 12, 4, 0.72), 0 6px 20px rgba(0, 0, 0, 0.55)',
      }}
    >
      {/* Subtle metallic highlight bands across top & center */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[36%]"
        style={{
          background:
            'linear-gradient(180deg, rgba(255, 250, 238, 0.36) 0%, rgba(255, 250, 238, 0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[26%] cr-anim-sheen"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255, 248, 230, 0.52) 50%, transparent 100%)',
        }}
      />

      {/* Seamless horizontal repeating marquee track */}
      <div className="relative z-10 flex items-center w-max cr-anim-marquee">
        {renderStrip('a')}
        {renderStrip('b')}
      </div>
    </div>
  );
}

const HALFTONE_RAYS = Array.from({ length: 8 }, (_, rayIdx) => {
  const spread = rayIdx / 7; // 0 = steepest vertical inner fan, 1 = widest diagonal sweep
  return Array.from({ length: 12 }, (_, dotIdx) => {
    const t = dotIdx / 11; // 0 = top-inner tightly packed, 1 = bottom-outer fanning out
    // Curved 3D perspective fan matching the Carbon Red side halftone motif
    const cx = 8 + spread * 46 + t * (10 + spread * 62) + t * t * (10 + spread * 14);
    const cy = 6 + t * 88 - spread * t * 24;
    const rx = Math.max(1.0, 2.7 - spread * 0.9 - t * 0.7);
    const ry = Math.max(0.65, 1.45 - spread * 0.42 - t * 0.35);
    const rot = Number((-24 + spread * 18 + t * 8).toFixed(1));
    // Staggered diagonal wave sweeping outward along the rays
    const delaySec = Number((t * 1.15 + spread * 0.55).toFixed(2));
    const isAccent = rayIdx % 3 === 1 && dotIdx >= 2 && dotIdx <= 8;
    return {
      cx: Number(cx.toFixed(1)),
      cy: Number(cy.toFixed(1)),
      rx: Number(rx.toFixed(2)),
      ry: Number(ry.toFixed(2)),
      rot,
      delaySec,
      isAccent,
    };
  });
}).flat();

function HalftoneWavePattern({
  side,
  isLight = false,
  hasCustomColor = false,
}: {
  side: 'left' | 'right';
  isLight?: boolean;
  hasCustomColor?: boolean;
}) {
  const dotColor = isLight ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.95)';
  const edgeMask =
    'linear-gradient(90deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.92) 56%, rgba(0,0,0,0.22) 86%, rgba(0,0,0,0) 100%)';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 bottom-0 overflow-hidden"
      style={{
        left: side === 'left' ? 0 : undefined,
        right: side === 'right' ? 0 : undefined,
        width: '10.6%',
        // Mirror strictly on the outer non-animated wrapper so crHalftoneDrift never overrides scaleX(-1)
        transform: side === 'right' ? 'scaleX(-1)' : undefined,
        WebkitMaskImage: edgeMask,
        maskImage: edgeMask,
        background: hasCustomColor
          ? undefined
          : 'linear-gradient(90deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.58) 54%, rgba(0,0,0,0) 100%)',
      }}
    >
      {/* Subtle non-glare traveling wave tint moving along the curved dot fan */}
      {!isLight && (
        <div
          className="pointer-events-none absolute -inset-y-4 w-[58%] cr-anim-halftone-energy"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(239, 68, 68, 0.28) 0%, rgba(255, 255, 255, 0.14) 42%, transparent 72%)',
          }}
        />
      )}

      <svg
        viewBox="0 0 120 100"
        preserveAspectRatio="none"
        className="w-full h-full cr-anim-halftone-drift"
      >
        {HALFTONE_RAYS.map((dot, idx) => {
          const useAccent = !isLight && dot.isAccent;
          return (
            <g key={idx} transform={`rotate(${dot.rot} ${dot.cx} ${dot.cy})`}>
              <ellipse
                cx={dot.cx}
                cy={dot.cy}
                rx={dot.rx}
                ry={dot.ry}
                fill={dotColor}
                className={useAccent ? 'cr-anim-halftone-dot-accent' : 'cr-anim-halftone-dot'}
                style={{ '--ht-delay': `${dot.delaySec}s` } as CSSProperties}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function getBallBoxStyle(ball: ProScoreboardBallDot | null): {
  bg: string;
  color: string;
  border: string;
} {
  if (!ball) {
    return {
      bg: 'rgba(255, 255, 255, 0.94)',
      color: '#09090b',
      border: 'rgba(255, 255, 255, 0.9)',
    };
  }
  const upper = String(ball.label || '')
    .trim()
    .toUpperCase();
  const isWide = upper.includes('WD') || upper.includes('WIDE');

  // Exact ball color coding:
  // 4 -> Orange, 6 -> Orange, Wicket -> Red, Wide -> Green, Normal/Dot -> Crisp White + Dark Ink
  if (ball.isWicket || upper === 'W' || upper.startsWith('W+') || upper.includes('OUT')) {
    return {
      bg: '#DC2626',
      color: '#FFFFFF',
      border: '#F87171',
    };
  }
  if (ball.isBoundary6 || upper === '6' || ball.isBoundary4 || upper === '4') {
    return {
      bg: '#F97316',
      color: '#FFFFFF',
      border: '#FDBA74',
    };
  }
  if (isWide) {
    return {
      bg: '#16A34A',
      color: '#FFFFFF',
      border: '#4ADE80',
    };
  }
  if (ball.isExtra) {
    return {
      bg: '#16A34A',
      color: '#FFFFFF',
      border: '#4ADE80',
    };
  }
  return {
    bg: '#FFFFFF',
    color: '#09090B',
    border: '#E4E4E7',
  };
}

function TeamCircleEmblem({
  name,
  logo,
  showTeamLogo,
}: {
  code: string;
  name: string;
  logo?: string;
  showTeamLogo: boolean;
}) {
  const effectiveSrc = showTeamLogo && logo ? logo : STAR_EVENT_LIVE_LOGO;
  return (
    <img
      src={effectiveSrc}
      alt={name || 'Team Logo'}
      referrerPolicy="no-referrer"
      className="w-[52px] h-[52px] object-contain shrink-0 block"
      style={{
        border: 'none',
        borderRadius: 0,
        background: 'transparent',
      }}
    />
  );
}

function CarbonRedScoreboardBarInner({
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
  projectedScore = 0,
  target = null,
  needRuns = null,
  needBalls = null,
  batter1Name,
  batter1Runs = 0,
  batter1Balls = 0,
  batter2Name,
  batter2Runs = 0,
  batter2Balls = 0,
  batter1Dimmed = false,
  batter2Dimmed = false,
  strikerIndex = 1,
  bowlerName,
  bowlerFigs,
  bowlerOvers,
  balls = [],
  overCompletedDimmed = false,
  tickerTitle,
  tournamentName,
  tossText,
  brandTitle = 'STAR EVENT LIVE',
  activeEvent = null,
  winnerInfo = null,
  winnerTeamCode,
  winnerTeamLogo,
  patiBanner = null,
  bottomNeed = null,
  compact = false,
}: CarbonRedScoreboardBarProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  // Exact proportions from the 4000x2250 graphic where bar spans y=1523..1752 (230px)
  const BASE_WIDTH = 1280;
  const BASE_HEIGHT = 76;
  const IMG_FULL_HEIGHT = (BASE_WIDTH * 2250) / 4000; // 720px
  const IMG_TOP_OFFSET = -((1523 / 2250) * IMG_FULL_HEIGHT); // -487.36px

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

  const cleanTournamentName = (tournamentName || tickerTitle || 'TOURNAMENT')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const cleanTossText = (tossText || `${batTeamCode} WON TOSS`)
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const cleanBrandTitle = (brandTitle || 'STAR EVENT LIVE')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const displayTeamLabel = (batTeamName || batTeamCode || 'TEAM')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const displayBowlTeamLabel = (bowlTeamName || bowlTeamCode || 'BOWLING')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const resolvedProjected = Math.max(runs, Math.round(projectedScore || 0));

  // Rotating info slides rendered inside the center metallic white/silver block
  const infoSlides = useMemo(() => {
    const slides: Array<{
      key: string;
      label: string;
      value: string;
      isNumeric: boolean;
    }> = [];

    if (target !== null && target > 0) {
      slides.push({
        key: 'target',
        label: 'TARGET',
        value: String(target),
        isNumeric: true,
      });
      if (needRuns !== null) {
        slides.push({
          key: 'need',
          label: `NEED ${needRuns}`,
          value: `${needBalls ?? 0} BALLS`,
          isNumeric: false,
        });
      }
    } else {
      slides.push({
        key: 'projected',
        label: 'PROJECT SCORE',
        value: String(resolvedProjected),
        isNumeric: true,
      });
    }

    slides.push({
      key: 'toss',
      label: 'TOSS',
      value: cleanTossText,
      isNumeric: false,
    });

    if (cleanTournamentName && cleanTournamentName !== 'TOURNAMENT') {
      slides.push({
        key: 'tournament',
        label: 'TOURNAMENT',
        value: cleanTournamentName,
        isNumeric: false,
      });
    }

    return slides;
  }, [target, needRuns, needBalls, resolvedProjected, cleanTossText, cleanTournamentName]);

  const [infoIdx, setInfoIdx] = useState(0);
  useEffect(() => {
    setInfoIdx(0);
  }, [inningsNumber]);

  useEffect(() => {
    if (infoSlides.length <= 1) return;
    const id = window.setInterval(() => {
      setInfoIdx((prev) => (prev + 1) % infoSlides.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, [infoSlides.length]);

  const activeSlideIndex = infoIdx % Math.max(1, infoSlides.length);

  // Only render balls that have actually been bowled (no static empty white boxes);
  // allow up to 10 deliveries so extras (WD/NB) in an over never drop earlier boxes.
  const recentBalls = useMemo(() => {
    return balls.length > 10 ? balls.slice(-10) : balls;
  }, [balls]);

  // Track newly added ball IDs so each delivery visibly pops/slides in right when a run is entered
  // (never animates existing balls on initial mount or page refresh).
  const knownBallIdsRef = useRef<Set<string>>(new Set(recentBalls.map((b) => b.id)));
  const [newlyAddedBallIds, setNewlyAddedBallIds] = useState<string[]>([]);

  useLayoutEffect(() => {
    const currentIds = recentBalls.map((b) => b.id);
    const added = currentIds.filter((id) => !knownBallIdsRef.current.has(id));
    knownBallIdsRef.current = new Set(currentIds);

    if (added.length === 0) return;

    setNewlyAddedBallIds((prev) => Array.from(new Set([...prev, ...added])));
    const timer = window.setTimeout(() => {
      setNewlyAddedBallIds((prev) => prev.filter((id) => !added.includes(id)));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [recentBalls]);

  const strikerName = (strikerIndex === 2 ? batter2Name : batter1Name) || 'BATTER';
  const eventPreset = activeEvent
    ? resolveCarbonRedEvent(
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
          badge: (winnerInfo.badge || 'MATCH RESULT').replace(/!+/g, ''),
          headline: winnerInfo.headline.replace(/!+/g, ''),
          subline: winnerInfo.summaryLine.replace(/!+/g, ''),
        }
      : null;

  const formattedOversParens = `(${oversText || '0.0'})`;
  const formattedBowlerOversParens = `(${bowlerOvers || '0.0'})`;

  const isCustomTossBanner = activeBanner?.kind === 'TOSS';
  const isCustomWinnerBanner = activeBanner?.kind === 'WINNER';
  const isCustomTournamentBanner = activeBanner?.kind === 'TOURNAMENT';

  // Exact proportions from the 1920x1080 toss graphic where strip spans y=976..1064 (89px)
  const TOSS_STRIP_HEIGHT = Math.round(((89 / 1920) * BASE_WIDTH) * 100) / 100; // 59.33px
  const TOSS_IMG_FULL_HEIGHT = (BASE_WIDTH * 1080) / 1920; // 720px
  const TOSS_IMG_TOP_OFFSET = -((976 / 1080) * TOSS_IMG_FULL_HEIGHT); // -650.67px

  // Exact proportions from the 5556x3125 winner graphic where strip spans y=2768..3076 (309px)
  const WINNER_IMG_FULL_HEIGHT = (BASE_WIDTH * 3125) / 5556; // 719.94px
  const WINNER_STRIP_HEIGHT = Math.round(((309 / 3125) * WINNER_IMG_FULL_HEIGHT) * 100) / 100; // 71.19px
  const WINNER_IMG_TOP_OFFSET = -((2768 / 3125) * WINNER_IMG_FULL_HEIGHT); // -637.73px

  // Exact crop from the 1920x1080 tournament graphic where pure strip spans y=954..1080 (126px, avoiding white edge above y=954)
  const TOUR_STRIP_HEIGHT = BASE_HEIGHT; // 76px
  const TOUR_IMG_FULL_HEIGHT = (TOUR_STRIP_HEIGHT * 1080) / 126;
  const TOUR_IMG_TOP_OFFSET = -((954 / 1080) * TOUR_IMG_FULL_HEIGHT);

  const tournamentHeadlineText = (
    activeBanner?.headline ||
    cleanTournamentName ||
    'TOURNAMENT'
  )
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const tournamentSublineText = (activeBanner?.subline || '')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const tournamentBadgeText = (activeBanner?.badge || '')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();

  const winnerCenterText = (activeBanner?.headline || winnerInfo?.headline || 'MATCH COMPLETED')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const winnerDisplayCode = (winnerTeamCode || '').trim().toUpperCase();
  const hasWinnerTeamBadge = Boolean(winnerTeamLogo || winnerDisplayCode);

  const tossLeftTeamName = (activeBanner?.leftTeamName || batTeamName || batTeamCode || 'TEAM 1')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const tossRightTeamName = (activeBanner?.rightTeamName || bowlTeamName || bowlTeamCode || 'TEAM 2')
    .replace(/!+/g, '')
    .trim()
    .toUpperCase();
  const tossCenterText = (activeBanner?.headline || cleanTossText)
    .replace(/!+/g, '')
    .replace(/\bWON\s+TOSS\s*&\s*CHOSE\s+TO\b/i, 'WON THE TOSS AND CHOSE TO')
    .trim()
    .toUpperCase();

  // Team color tokens shared by Live Bar, Toss Banner, Winner Banner, and Pati Banner
  const hasBatColor = Boolean(batTeamColor && batTeamColor.trim());
  const hasBowlColor = Boolean(bowlTeamColor && bowlTeamColor.trim());
  const batIsLight = hasBatColor && crIsLightHex(batTeamColor);
  const bowlIsLight = hasBowlColor && crIsLightHex(bowlTeamColor);

  const batPrimaryText = hasBatColor
    ? batTeamTextColor || (batIsLight ? '#0A0A0A' : '#FFFFFF')
    : '#FFFFFF';
  const batSecondaryText = hasBatColor
    ? batTeamTextColor || (batIsLight ? '#27272A' : '#E4E4E7')
    : '#D4D4D8';
  const batBaseHex = batTeamColor || '#000000';
  const batDeepHex = hasBatColor ? crShadeHex(batBaseHex, -0.36) : '#000000';
  const batSoftHex = hasBatColor ? crShadeHex(batBaseHex, -0.16) : '#060608';
  const batTextShadow = batIsLight ? 'none' : '0 1px 4px rgba(0, 0, 0, 0.65)';

  const bowlPrimaryText = hasBowlColor
    ? bowlTeamTextColor || (bowlIsLight ? '#0A0A0A' : '#FFFFFF')
    : '#FFFFFF';
  const bowlSecondaryText = hasBowlColor
    ? bowlTeamTextColor || (bowlIsLight ? '#27272A' : '#E4E4E7')
    : '#D4D4D8';
  const bowlDividerColor = hasBowlColor
    ? bowlIsLight
      ? 'rgba(0,0,0,0.22)'
      : 'rgba(255,255,255,0.28)'
    : 'rgba(255,255,255,0.25)';
  const bowlBaseHex = bowlTeamColor || '#000000';
  const bowlDeepHex = hasBowlColor ? crShadeHex(bowlBaseHex, -0.36) : '#000000';
  const bowlSoftHex = hasBowlColor ? crShadeHex(bowlBaseHex, -0.16) : '#060608';
  const bowlTextShadow = bowlIsLight ? 'none' : '0 1px 4px rgba(0, 0, 0, 0.65)';

  // Match winning team color for the Winner Banner (falls back to whichever team color is configured)
  const normWinCode = (winnerTeamCode || '').trim().toUpperCase();
  const normBowlCode = (bowlTeamCode || '').trim().toUpperCase();
  const winnerMatchedBowl =
    Boolean(normWinCode && normBowlCode && normWinCode === normBowlCode);
  const hasWinnerColor = winnerMatchedBowl
    ? hasBowlColor || hasBatColor
    : hasBatColor || hasBowlColor;
  const winBaseHex = winnerMatchedBowl
    ? (hasBowlColor ? bowlBaseHex : batBaseHex)
    : (hasBatColor ? batBaseHex : bowlBaseHex);
  const winIsLight = hasWinnerColor && crIsLightHex(winBaseHex);
  const winDeepHex = hasWinnerColor ? crShadeHex(winBaseHex, -0.34) : '#292929';
  const winSoftHex = hasWinnerColor ? crShadeHex(winBaseHex, -0.12) : '#2b2b2b';
  const winPrimaryText = hasWinnerColor
    ? (winnerMatchedBowl
        ? (hasBowlColor ? bowlPrimaryText : batPrimaryText)
        : (hasBatColor ? batPrimaryText : bowlPrimaryText))
    : '#FFFFFF';

  const barContent = (
    <div
      className={`w-full relative overflow-hidden select-none ${compact ? '' : 'cr-anim-bar-enter'}`}
      style={{
        width: compact ? BASE_WIDTH : '100%',
        height: BASE_HEIGHT,
        fontFamily: "'Plus Jakarta Sans', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
        boxShadow:
          isCustomTossBanner || isCustomWinnerBanner || isCustomTournamentBanner
            ? 'none'
            : '0 8px 26px rgba(0, 0, 0, 0.6)',
      }}
    >
      {/* Exact Uploaded Broadcast PNG Graphic (hidden when custom Toss, Winner, or Tournament PNG strip is active) */}
      {!isCustomTossBanner && !isCustomWinnerBanner && !isCustomTournamentBanner && (
        <img
          src={CARBON_RED_BAR_IMAGE}
          alt="Carbon Red Pro Cricket Scoreboard Bar"
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className="pointer-events-none select-none absolute left-0 w-full max-w-none"
          style={{
            top: IMG_TOP_OFFSET,
            height: IMG_FULL_HEIGHT,
            objectFit: 'fill',
          }}
        />
      )}

      {/* ================= LIVE SCORE SLOTS OR PATI BANNER (ALWAYS MOUNTED UNDER EVENT CURTAIN) ================= */}
      {activeBanner && isCustomTossBanner ? (
        /* ================= BLACK & WHITE CUSTOM TOSS PNG BANNER (CARBON RED PRO ONLY) ================= */
        <div
          key={`cr-toss-png-${tossCenterText}`}
          className={`absolute inset-x-0 bottom-0 z-20 overflow-hidden ${compact ? '' : 'cr-anim-lw-card'}`}
          style={{
            height: TOSS_STRIP_HEIGHT,
            boxShadow: '0 8px 26px rgba(0, 0, 0, 0.55)',
          }}
        >
          {/* Broadcast Entrance Wipe Sheen (live scoreboard only) */}
          {!compact && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.85) 35%, rgba(255,255,255,0.9) 55%, transparent 100%)',
              }}
            />
          )}
          {/* Original Uploaded 1920x1080 Black & White Halftone Toss Graphic cropped to strip y=976..1064 */}
          <img
            src={CARBON_RED_TOSS_BAR_IMAGE}
            alt="Black and White Toss Banner"
            referrerPolicy="no-referrer"
            aria-hidden="true"
            className="pointer-events-none select-none absolute left-0 w-full max-w-none"
            style={{
              top: TOSS_IMG_TOP_OFFSET,
              height: TOSS_IMG_FULL_HEIGHT,
              objectFit: 'fill',
            }}
          />

          {/* Team-Color Blended Halftone Left Half (preserves 100% of halftone dot waves) */}
          {hasBatColor && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                clipPath: 'inset(0 50% 0 15.2%)',
                isolation: 'isolate',
              }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(90deg, ${batBaseHex} 0%, ${batSoftHex} 32%, ${batDeepHex} 50%)`,
                }}
              />
              <img
                src={CARBON_RED_TOSS_BAR_IMAGE}
                alt=""
                referrerPolicy="no-referrer"
                className="select-none absolute left-0 w-full max-w-none"
                style={{
                  top: TOSS_IMG_TOP_OFFSET,
                  height: TOSS_IMG_FULL_HEIGHT,
                  objectFit: 'fill',
                  mixBlendMode: batIsLight ? 'multiply' : 'screen',
                  opacity: batIsLight ? 0.36 : 0.88,
                  filter: batIsLight
                    ? 'invert(1) grayscale(1) contrast(1.25)'
                    : 'contrast(1.08)',
                }}
              />
            </div>
          )}

          {/* Team-Color Blended Halftone Right Half (preserves 100% of halftone dot waves) */}
          {hasBowlColor && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                clipPath: 'inset(0 14.8% 0 50%)',
                isolation: 'isolate',
              }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(90deg, ${bowlDeepHex} 50%, ${bowlSoftHex} 68%, ${bowlBaseHex} 100%)`,
                }}
              />
              <img
                src={CARBON_RED_TOSS_BAR_IMAGE}
                alt=""
                referrerPolicy="no-referrer"
                className="select-none absolute left-0 w-full max-w-none"
                style={{
                  top: TOSS_IMG_TOP_OFFSET,
                  height: TOSS_IMG_FULL_HEIGHT,
                  objectFit: 'fill',
                  mixBlendMode: bowlIsLight ? 'multiply' : 'screen',
                  opacity: bowlIsLight ? 0.36 : 0.88,
                  filter: bowlIsLight
                    ? 'invert(1) grayscale(1) contrast(1.25)'
                    : 'contrast(1.08)',
                }}
              />
            </div>
          )}

          {/* Left Wing Mask + Dynamic Left Team Name */}
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: '15.6%',
              background: hasBatColor
                ? `linear-gradient(90deg, ${batDeepHex} 0%, ${batBaseHex} 88%, rgba(0,0,0,0) 100%)`
                : 'linear-gradient(90deg, #626262 0%, #626262 91%, rgba(98,98,98,0) 100%)',
            }}
          >
            <div
              className="absolute inset-x-0 top-0 flex items-center justify-center px-3"
              style={{ bottom: '9%' }}
            >
              <span
                className="font-black uppercase text-center truncate w-full leading-none tracking-tight"
                style={{
                  color: batPrimaryText,
                  fontSize:
                    tossLeftTeamName.length > 16
                      ? 16
                      : tossLeftTeamName.length > 12
                        ? 19
                        : tossLeftTeamName.length > 9
                          ? 22
                          : 26,
                  textShadow: batIsLight ? 'none' : '0 1px 4px rgba(0,0,0,0.55)',
                }}
              >
                {tossLeftTeamName}
              </span>
            </div>
          </div>

          {/* Left Circular Logo Slot (aligned strictly to PNG circle center x=340.5, y=1016.5) */}
          <div
            className="absolute rounded-full flex items-center justify-center overflow-hidden"
            style={{
              left: '17.73%',
              top: '45.51%',
              width: 44,
              height: 44,
              transform: 'translate(-50%, -50%)',
              background: hasBatColor ? batDeepHex : '#050505',
              border: `2px solid ${hasBatColor ? batPrimaryText : '#FFFFFF'}`,
              boxShadow: '0 0 0 1px rgba(0,0,0,0.45)',
            }}
          >
            {batTeamLogo ? (
              <img
                src={batTeamLogo}
                alt={tossLeftTeamName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-[2px]"
              />
            ) : (
              <span
                className="font-black uppercase leading-none tracking-tight"
                style={{
                  color: batPrimaryText,
                  fontSize: (batTeamCode || 'T1').length > 3 ? 10 : 12.5,
                }}
              >
                {(batTeamCode || tossLeftTeamName).slice(0, 4).toUpperCase()}
              </span>
            )}
          </div>

          {/* Center Text Zone (preserves 100% of left/right halftone dot curves) */}
          <div
            className="absolute flex items-center justify-center px-3"
            style={{
              left: '25.55%',
              right: '25.20%',
              top: '0%',
              bottom: '9%',
              background:
                hasBatColor || hasBowlColor
                  ? `linear-gradient(90deg, ${hasBatColor ? batDeepHex : '#08080A'} 0%, #09090D 50%, ${hasBowlColor ? bowlDeepHex : '#08080A'} 100%)`
                  : '#000000',
            }}
          >
            <span
              className="font-black uppercase text-white text-center leading-none truncate w-full"
              style={{
                fontSize:
                  tossCenterText.length > 52
                    ? 13.5
                    : tossCenterText.length > 44
                      ? 15.5
                      : tossCenterText.length > 36
                        ? 17.5
                        : 19.5,
                letterSpacing: '0.03em',
                textShadow: '0 1px 4px rgba(0,0,0,0.6)',
              }}
            >
              {tossCenterText}
            </span>
          </div>

          {/* Right Circular Logo Slot (aligned strictly to PNG circle center x=1585.5, y=1016.5) */}
          <div
            className="absolute rounded-full flex items-center justify-center overflow-hidden"
            style={{
              left: '82.58%',
              top: '45.51%',
              width: 44,
              height: 44,
              transform: 'translate(-50%, -50%)',
              background: hasBowlColor ? bowlDeepHex : '#050505',
              border: `2px solid ${hasBowlColor ? bowlPrimaryText : '#FFFFFF'}`,
              boxShadow: '0 0 0 1px rgba(0,0,0,0.45)',
            }}
          >
            {bowlTeamLogo ? (
              <img
                src={bowlTeamLogo}
                alt={tossRightTeamName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-[2px]"
              />
            ) : (
              <span
                className="font-black uppercase leading-none tracking-tight"
                style={{
                  color: bowlPrimaryText,
                  fontSize: (bowlTeamCode || 'T2').length > 3 ? 10 : 12.5,
                }}
              >
                {(bowlTeamCode || tossRightTeamName).slice(0, 4).toUpperCase()}
              </span>
            )}
          </div>

          {/* Right Wing Mask + Dynamic Right Team Name */}
          <div
            className="absolute inset-y-0 right-0"
            style={{
              width: '15.2%',
              background: hasBowlColor
                ? `linear-gradient(270deg, ${bowlDeepHex} 0%, ${bowlBaseHex} 88%, rgba(0,0,0,0) 100%)`
                : 'linear-gradient(270deg, #626262 0%, #626262 90%, rgba(98,98,98,0) 100%)',
            }}
          >
            <div
              className="absolute inset-x-0 top-0 flex items-center justify-center px-3"
              style={{ bottom: '9%' }}
            >
              <span
                className="font-black uppercase text-center truncate w-full leading-none tracking-tight"
                style={{
                  color: bowlPrimaryText,
                  fontSize:
                    tossRightTeamName.length > 16
                      ? 16
                      : tossRightTeamName.length > 12
                        ? 19
                        : tossRightTeamName.length > 9
                          ? 22
                          : 26,
                  textShadow: bowlIsLight ? 'none' : '0 1px 4px rgba(0,0,0,0.55)',
                }}
              >
                {tossRightTeamName}
              </span>
            </div>
          </div>
        </div>
      ) : activeBanner && isCustomWinnerBanner ? (
        /* ================= BLACK & WHITE CUSTOM WINNER PNG BANNER (CARBON RED PRO ONLY) ================= */
        <div
          key={`cr-winner-png-${winnerCenterText}`}
          className={`absolute inset-x-0 bottom-0 z-20 overflow-hidden ${compact ? '' : 'cr-anim-lw-card'}`}
          style={{
            height: WINNER_STRIP_HEIGHT,
            boxShadow: '0 8px 26px rgba(0, 0, 0, 0.55)',
          }}
        >
          {/* Broadcast Entrance Wipe Sheen (live scoreboard only) */}
          {!compact && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.85) 35%, rgba(255,255,255,0.9) 55%, transparent 100%)',
              }}
            />
          )}
          {/* Original Uploaded 5556x3125 Black & White Wavy Winner Graphic cropped to strip y=2768..3076 */}
          <img
            src={CARBON_RED_WINNER_BAR_IMAGE}
            alt="Winner Banner"
            referrerPolicy="no-referrer"
            aria-hidden="true"
            className="pointer-events-none select-none absolute left-0 w-full max-w-none"
            style={{
              top: WINNER_IMG_TOP_OFFSET,
              height: WINNER_IMG_FULL_HEIGHT,
              objectFit: 'fill',
            }}
          />

          {/* Team-Color Blended Wavy Winner Graphic (leaves trophy on right untouched) */}
          {hasWinnerColor && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                clipPath: 'inset(0 15.5% 0 0)',
                isolation: 'isolate',
              }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(90deg, ${winDeepHex} 0%, ${winBaseHex} 38%, ${winSoftHex} 72%, ${winDeepHex} 100%)`,
                }}
              />
              <img
                src={CARBON_RED_WINNER_BAR_IMAGE}
                alt=""
                referrerPolicy="no-referrer"
                className="select-none absolute left-0 w-full max-w-none"
                style={{
                  top: WINNER_IMG_TOP_OFFSET,
                  height: WINNER_IMG_FULL_HEIGHT,
                  objectFit: 'fill',
                  mixBlendMode: winIsLight ? 'multiply' : 'screen',
                  opacity: winIsLight ? 0.36 : 0.8,
                  filter: winIsLight
                    ? 'invert(1) grayscale(1) contrast(1.25)'
                    : 'contrast(1.1)',
                }}
              />
            </div>
          )}

          {/* Winning Team Circular Logo Slot (aligned strictly to PNG Star Event ring cx=20.93%, cy=54.05%, dia=53px) */}
          {hasWinnerTeamBadge && (
            <div
              className="absolute rounded-full flex items-center justify-center overflow-hidden"
              style={{
                left: '20.93%',
                top: '54.05%',
                width: 53,
                height: 53,
                transform: 'translate(-50%, -50%)',
                background: hasWinnerColor ? winDeepHex : '#050505',
                border: `2.5px solid ${hasWinnerColor ? winPrimaryText : '#FFFFFF'}`,
                boxShadow: '0 0 0 1px rgba(0,0,0,0.55)',
              }}
            >
              {winnerTeamLogo ? (
                <img
                  src={winnerTeamLogo}
                  alt={winnerDisplayCode || 'WINNER'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain p-[2px]"
                />
              ) : (
                <span
                  className="font-black uppercase leading-none tracking-tight text-center"
                  style={{
                    color: winPrimaryText,
                    fontSize: winnerDisplayCode.length > 4 ? 11 : winnerDisplayCode.length > 3 ? 12.5 : 15,
                  }}
                >
                  {winnerDisplayCode.slice(0, 5)}
                </span>
              )}
            </div>
          )}

          {/* Feathered Mask strictly over sample text x=28.91%..80.87% & y=33.01%..76.05% */}
          <div
            className="absolute flex items-center justify-center px-6"
            style={{
              left: '27.2%',
              right: '17.4%',
              top: '22%',
              bottom: '15%',
              background: hasWinnerColor
                ? `linear-gradient(90deg, transparent 0%, ${winDeepHex} 5%, ${winBaseHex} 50%, ${winDeepHex} 95%, transparent 100%)`
                : 'linear-gradient(90deg, rgba(43,43,43,0) 0%, #2b2b2b 3%, #292929 50%, #2b2b2b 97%, rgba(43,43,43,0) 100%)',
            }}
          >
            <span
              className="font-black uppercase text-center truncate w-full leading-none tracking-tight"
              style={{
                color: winPrimaryText,
                fontFamily: "'Montserrat', 'Plus Jakarta Sans', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
                fontSize:
                  winnerCenterText.length > 38
                    ? 19
                    : winnerCenterText.length > 30
                      ? 23
                      : winnerCenterText.length > 22
                        ? 27
                        : 31,
                textShadow: winIsLight ? 'none' : '0 2px 6px rgba(0, 0, 0, 0.55)',
              }}
            >
              {winnerCenterText}
            </span>
          </div>
        </div>
      ) : activeBanner && isCustomTournamentBanner ? (
        /* ================= PURPLE & GOLD CUSTOM TOURNAMENT NAME PNG BANNER (CARBON RED PRO ONLY) ================= */
        <div
          key={`cr-tournament-png-${tournamentHeadlineText}`}
          className={`absolute inset-x-0 bottom-0 z-20 overflow-hidden ${compact ? '' : 'cr-anim-lw-card'}`}
          style={{
            height: TOUR_STRIP_HEIGHT,
            boxShadow: '0 8px 26px rgba(0, 0, 0, 0.5)',
          }}
        >
          {/* Broadcast Entrance Wipe Sheen (live scoreboard only) */}
          {!compact && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,220,160,0.65) 40%, rgba(255,255,255,0.85) 55%, transparent 100%)',
              }}
            />
          )}
          {/* Uploaded 1920x1080 Purple & Gold Tournament Graphic cropped cleanly to y=954..1080 */}
          <img
            src={CARBON_RED_TOURNAMENT_BAR_IMAGE}
            alt="Tournament Name Banner"
            referrerPolicy="no-referrer"
            aria-hidden="true"
            className="pointer-events-none select-none absolute left-0 w-full max-w-none"
            style={{
              top: TOUR_IMG_TOP_OFFSET,
              height: TOUR_IMG_FULL_HEIGHT,
              objectFit: 'fill',
            }}
          />
          {/* Subtle readability vignette only behind center text so left dots & right gold wedges stay vivid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(40,16,56,0.08) 0%, rgba(40,16,56,0.28) 22%, rgba(36,12,50,0.34) 50%, rgba(40,16,56,0.22) 78%, rgba(40,16,56,0.06) 100%)',
            }}
          />
          {/* Centered Tournament Title & Optional Matchup/Venue Subline */}
          <div className="relative z-10 w-full h-full flex flex-col items-center justify-center text-center px-16">
            <div className="flex items-center justify-center gap-3 max-w-full min-w-0">
              {tournamentBadgeText && (
                <span
                  className="px-2.5 py-[3px] rounded font-black uppercase tracking-[0.12em] shrink-0 leading-none"
                  style={{
                    fontSize: 11,
                    background: 'rgba(34, 14, 48, 0.85)',
                    color: '#FDE68A',
                    border: '1px solid rgba(253, 230, 138, 0.45)',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.32)',
                  }}
                >
                  {tournamentBadgeText}
                </span>
              )}
              <span
                className="font-black uppercase truncate leading-none"
                style={{
                  color: '#FFFFFF',
                  fontFamily:
                    "'Montserrat', 'Plus Jakarta Sans', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
                  fontSize:
                    tournamentHeadlineText.length > 42
                      ? 20
                      : tournamentHeadlineText.length > 32
                        ? 24
                        : tournamentHeadlineText.length > 24
                          ? 28
                          : 33,
                  letterSpacing: '0.04em',
                  textShadow:
                    '0 2px 10px rgba(24, 8, 36, 0.72), 0 1px 2px rgba(0, 0, 0, 0.65)',
                }}
              >
                {tournamentHeadlineText}
              </span>
            </div>
            {tournamentSublineText && (
              <p
                className="font-extrabold uppercase truncate max-w-full leading-none mt-1.5"
                style={{
                  color: '#FEF3C7',
                  fontSize: 13.5,
                  letterSpacing: '0.08em',
                  textShadow: '0 1px 6px rgba(20, 6, 30, 0.82)',
                }}
              >
                {tournamentSublineText}
              </p>
            )}
          </div>
        </div>
      ) : activeBanner ? (
        /* ================= FULL-BAR PATI BANNER (VERSUS / MESSAGE) ================= */
        <div
          key={`cr-banner-${activeBanner.kind}-${activeBanner.headline}`}
          className={`absolute inset-0 z-20 flex items-center justify-between px-8 overflow-hidden ${compact ? '' : 'cr-anim-lw-card'}`}
          style={{
            background:
              hasBatColor || hasBowlColor
                ? `linear-gradient(90deg, ${hasBatColor ? batDeepHex : '#040406'} 0%, ${hasBatColor ? batSoftHex : '#141418'} 24%, #09090D 50%, ${hasBowlColor ? bowlSoftHex : '#141418'} 76%, ${hasBowlColor ? bowlDeepHex : '#040406'} 100%)`
                : 'linear-gradient(90deg, #040406 0%, #141418 24%, #060609 50%, #141418 76%, #040406 100%)',
            borderTop: '1px solid rgba(255,255,255,0.2)',
            borderBottom: '3px solid #ef4444',
          }}
        >
          {/* Broadcast Entrance Wipe Sheen (live scoreboard only) */}
          {!compact && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.85) 35%, rgba(255,255,255,0.9) 55%, transparent 100%)',
              }}
            />
          )}
          <TeamCircleEmblem
            code={batTeamCode}
            name={activeBanner.leftTeamName || batTeamName}
            logo={batTeamLogo}
            showTeamLogo={Boolean(showTeamLogo || activeBanner.forceShowLogos)}
          />
          <div className="flex flex-col items-center justify-center text-center min-w-0 px-4">
            <div className="flex items-center gap-2.5 max-w-full">
              {activeBanner.badge && (
                <span
                  className="px-2.5 py-0.5 rounded font-black uppercase tracking-wider shrink-0"
                  style={{ fontSize: 11, background: '#ef4444', color: '#ffffff' }}
                >
                  {activeBanner.badge}
                </span>
              )}
              <span
                className="font-black uppercase tracking-wide text-white truncate"
                style={{ fontSize: 28 }}
              >
                {activeBanner.headline}
              </span>
            </div>
            {activeBanner.subline && (
              <p
                className="font-bold uppercase tracking-wider text-zinc-200 truncate max-w-full mt-0.5"
                style={{ fontSize: 15 }}
              >
                {activeBanner.subline}
              </p>
            )}
          </div>
          <TeamCircleEmblem
            code={bowlTeamCode}
            name={activeBanner.rightTeamName || bowlTeamName}
            logo={bowlTeamLogo}
            showTeamLogo={Boolean(showTeamLogo || activeBanner.forceShowLogos)}
          />
        </div>
      ) : (
        /* ================= PIXEL-ALIGNED OVERLAY CONTENT SLOTS ON THE PNG BAR ================= */
        <div
          key="cr-live-score-slots"
          className="absolute inset-0 z-10"
        >
          {/* FULL BATTING SIDE TEAM COLOR + BLENDED HALFTONE/METALLIC PNG DESIGN (leaves center white box untouched) */}
          {hasBatColor && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                clipPath: 'inset(0 44.7% 0 0)',
                isolation: 'isolate',
              }}
            >
              {/* Pure team color gradient base */}
              <div
                className="absolute inset-0 cr-anim-bg-drift"
                style={{
                  background: `linear-gradient(90deg, ${batDeepHex} 0%, ${batBaseHex} 22%, ${batSoftHex} 52%, ${batBaseHex} 78%, ${batDeepHex} 100%)`,
                  borderBottom: `3px solid ${crShadeHex(batBaseHex, 0.14)}`,
                }}
              />
              {/* Original PNG design blended on top so halftone dots, logo ring, glossy bevel, dividers & red accent bar stay crisp */}
              <img
                src={CARBON_RED_BAR_IMAGE}
                alt=""
                referrerPolicy="no-referrer"
                className="select-none absolute left-0 w-full max-w-none"
                style={{
                  top: IMG_TOP_OFFSET,
                  height: IMG_FULL_HEIGHT,
                  objectFit: 'fill',
                  mixBlendMode: batIsLight ? 'multiply' : 'screen',
                  opacity: batIsLight ? 0.36 : 0.86,
                  filter: batIsLight
                    ? 'invert(1) grayscale(1) contrast(1.25)'
                    : 'contrast(1.06)',
                }}
              />
              {/* Crisp bottom red accent bar under left logo ring (keeps signature red detail pure on blue/green/light team colors) */}
              <div
                className="absolute rounded-full cr-anim-accent-pulse"
                style={{
                  left: '4.35%',
                  width: '4.35%',
                  bottom: '0.5%',
                  height: '5.5%',
                  background: '#ef4444',
                  boxShadow: '0 0 8px rgba(239, 68, 68, 0.58)',
                }}
              />
            </div>
          )}

          {/* FULL BOWLING SIDE TEAM COLOR + BLENDED HALFTONE/METALLIC PNG DESIGN (leaves center white box untouched) */}
          {hasBowlColor && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                clipPath: 'inset(0 0 0 63.28%)',
                isolation: 'isolate',
              }}
            >
              {/* Pure team color gradient base */}
              <div
                className="absolute inset-0 cr-anim-bg-drift"
                style={{
                  background: `linear-gradient(90deg, ${bowlBaseHex} 0%, ${bowlSoftHex} 38%, ${bowlBaseHex} 72%, ${bowlDeepHex} 100%)`,
                  borderBottom: `3px solid ${crShadeHex(bowlBaseHex, 0.14)}`,
                }}
              />
              {/* Original PNG design blended on top; masks ONLY the 6 static white boxes baked on the PNG so live ball boxes sit cleanly on team color */}
              <div
                className="absolute inset-0"
                style={{
                  mixBlendMode: bowlIsLight ? 'multiply' : 'screen',
                  opacity: bowlIsLight ? 0.36 : 0.86,
                }}
              >
                <img
                  src={CARBON_RED_BAR_IMAGE}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="select-none absolute left-0 w-full max-w-none"
                  style={{
                    top: IMG_TOP_OFFSET,
                    height: IMG_FULL_HEIGHT,
                    objectFit: 'fill',
                    filter: bowlIsLight
                      ? 'invert(1) grayscale(1) contrast(1.25)'
                      : 'contrast(1.06)',
                  }}
                />
                {/* Neutral mask strictly over the 6 static white boxes baked in the PNG (invisible in screen/multiply blend) */}
                <div
                  className="absolute"
                  style={{
                    left: '78.95%',
                    width: '13.25%',
                    top: '49.5%',
                    height: '40%',
                    background: bowlIsLight ? '#FFFFFF' : '#000000',
                  }}
                />
              </div>
              {/* Crisp bottom red accent bar under right logo ring (keeps signature red detail pure on blue/green/light team colors) */}
              <div
                className="absolute rounded-full cr-anim-accent-pulse"
                style={{
                  left: '73.5%',
                  width: '4.35%',
                  bottom: '0.5%',
                  height: '5.5%',
                  background: '#ef4444',
                  boxShadow: '0 0 8px rgba(239, 68, 68, 0.58)',
                }}
              />
            </div>
          )}

          {/* Animated Curved Halftone Dot-Ray Patterns on Left & Right Edges */}
          <HalftoneWavePattern side="left" isLight={batIsLight} hasCustomColor={hasBatColor} />
          <HalftoneWavePattern side="right" isLight={bowlIsLight} hasCustomColor={hasBowlColor} />

          {/* 1. LEFT HALFTONE CIRCLE (Batting Team Emblem directly above left accent bar) */}
          <div
            className={`absolute flex items-center justify-center z-[2] ${compact ? '' : 'cr-anim-emblem-breathe'}`}
            style={{ left: '3.6%', width: '5.8%', top: '4%', height: '84%' }}
          >
            <TeamCircleEmblem
              code={batTeamCode}
              name={batTeamName}
              logo={batTeamLogo}
              showTeamLogo={showTeamLogo}
            />
          </div>

          {/* 2. DARKENED TEAM ("SARA XI") + "STAR EVENT LIVE" + SCORE & OVERS ZONE */}
          <div
            className="absolute flex items-center justify-between gap-2 pl-2.5 pr-4 rounded-sm"
            style={{
              left: '9.65%',
              width: '20.75%',
              top: '5%',
              height: '86%',
              background: hasBatColor
                ? 'transparent'
                : 'linear-gradient(180deg, rgba(2, 2, 4, 0.94) 0%, rgba(0, 0, 0, 0.97) 100%)',
              boxShadow: hasBatColor ? 'none' : 'inset 0 1px 0 rgba(255,255,255,0.08)',
            }}
          >
            {/* Left Stack: Team Name + Brand Title */}
            <div className="flex flex-col justify-center min-w-0 flex-1 pr-1">
              <span
                className="font-black uppercase tracking-tight truncate leading-none"
                style={{ fontSize: 17, color: batPrimaryText, textShadow: batTextShadow }}
              >
                {displayTeamLabel}
              </span>
              <span
                className="font-black uppercase tracking-tight truncate leading-none mt-[5px]"
                style={{
                  fontSize: 15,
                  color: batSecondaryText,
                  opacity: 0.9,
                  textShadow: batTextShadow,
                }}
              >
                {cleanBrandTitle}
              </span>
            </div>

            {/* Right Score + Overs in Parentheses with TV Broadcast Vertical Roll */}
            <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums mr-1.5">
              <RollingScoreText
                animated
                value={`${runs}-${wickets}`}
                className="font-black leading-none"
                style={{
                  fontSize: 25,
                  color: batPrimaryText,
                  letterSpacing: '-0.4px',
                  textShadow: batIsLight ? 'none' : '0 2px 8px rgba(0,0,0,0.6)',
                }}
              />
              <RollingScoreText
                animated
                value={formattedOversParens}
                className="font-extrabold leading-none"
                style={{
                  fontSize: 13.5,
                  color: batSecondaryText,
                  textShadow: batTextShadow,
                }}
              />
            </div>
          </div>

          {/* 3. MIDDLE-LEFT BATTERS ZONE (aligned right of 30.6% vertical line & split by 47% horizontal line) */}
          {/* Batter 1 (Top Row) */}
          <div
            className="absolute flex items-center justify-between gap-2 px-3"
            style={{
              left: '30.9%',
              width: '23.9%',
              top: '5%',
              height: '40%',
              opacity: batter1Dimmed ? 0.42 : 1,
              transition: 'opacity 220ms ease',
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="inline-block w-0 h-0 shrink-0"
                style={{
                  borderTop: '4.5px solid transparent',
                  borderBottom: '4.5px solid transparent',
                  borderLeft:
                    strikerIndex === 1
                      ? '7px solid #ef4444'
                      : '7px solid transparent',
                }}
              />
              <span
                className="font-black uppercase truncate"
                style={{
                  fontSize: 13.5,
                  color: strikerIndex === 1 ? batPrimaryText : batSecondaryText,
                  textShadow: batTextShadow,
                }}
              >
                {batter1Name}
              </span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <RollingScoreText
                animated
                value={batter1Runs === '' ? 0 : batter1Runs}
                className="font-black"
                style={{ fontSize: 15, color: batPrimaryText, textShadow: batTextShadow }}
              />
              <RollingScoreText
                animated
                value={`(${batter1Balls === '' ? 0 : batter1Balls})`}
                className="font-bold"
                style={{ fontSize: 11.5, color: batSecondaryText, textShadow: batTextShadow }}
              />
            </div>
          </div>

          {/* Batter 2 (Bottom Row below 47% horizontal divider) */}
          <div
            className="absolute flex items-center justify-between gap-2 px-3"
            style={{
              left: '30.9%',
              width: '23.9%',
              top: '50%',
              height: '42%',
              opacity: batter2Dimmed ? 0.42 : 1,
              transition: 'opacity 220ms ease',
            }}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="inline-block w-0 h-0 shrink-0"
                style={{
                  borderTop: '4.5px solid transparent',
                  borderBottom: '4.5px solid transparent',
                  borderLeft:
                    strikerIndex === 2
                      ? '7px solid #ef4444'
                      : '7px solid transparent',
                }}
              />
              <span
                className="font-black uppercase truncate"
                style={{
                  fontSize: 13.5,
                  color: strikerIndex === 2 ? batPrimaryText : batSecondaryText,
                  textShadow: batTextShadow,
                }}
              >
                {batter2Name}
              </span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <RollingScoreText
                animated
                value={batter2Runs === '' ? 0 : batter2Runs}
                className="font-black"
                style={{ fontSize: 15, color: batPrimaryText, textShadow: batTextShadow }}
              />
              <RollingScoreText
                animated
                value={`(${batter2Balls === '' ? 0 : batter2Balls})`}
                className="font-bold"
                style={{ fontSize: 11.5, color: batSecondaryText, textShadow: batTextShadow }}
              />
            </div>
          </div>

          {/* 4. CENTER METALLIC SILVER-WHITE BLOCK (55.35% – 63.28%): Zero-Blank Smooth Crossfade Stack */}
          <div
            className="absolute flex flex-col items-center justify-center text-center px-1.5 overflow-hidden"
            style={{ left: '55.35%', width: '7.93%', top: '4%', height: '90%' }}
          >
            {infoSlides.map((slide, idx) => {
              const isActive = idx === activeSlideIndex;
              return (
                <div
                  key={slide.key}
                  aria-hidden={!isActive}
                  className="absolute inset-0 px-1.5 flex flex-col items-center justify-center text-center cr-anim-slide-fade"
                  style={{
                    opacity: isActive ? 1 : 0,
                    transform: isActive ? 'translate3d(0, 0, 0)' : 'translate3d(0, 6px, 0)',
                    pointerEvents: 'none',
                  }}
                >
                  <span
                    className="font-black uppercase tracking-wide leading-none truncate max-w-full"
                    style={{ fontSize: 9, color: '#b91c1c' }}
                  >
                    {slide.label}
                  </span>
                  {slide.isNumeric ? (
                    <RollingScoreText
                      animated
                      value={slide.value}
                      className="font-black uppercase leading-tight mt-0.5 max-w-full tabular-nums"
                      style={{
                        fontSize: 22,
                        color: '#09090b',
                        letterSpacing: '-0.4px',
                      }}
                    />
                  ) : (
                    <span
                      className="font-black uppercase leading-tight mt-0.5 max-w-full line-clamp-3 break-words"
                      style={{
                        fontSize: 12.5,
                        color: '#09090b',
                        letterSpacing: '-0.01em',
                      }}
                    >
                      {slide.value}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* 5. DARKENED MIDDLE-RIGHT BOX (63.35% – 72.80%): Bowling Team Name */}
          <div
            className="absolute flex flex-col items-center justify-center text-center px-1.5 rounded-sm"
            style={{
              left: '63.35%',
              width: '9.45%',
              top: '4%',
              height: '88%',
              background: hasBowlColor
                ? 'transparent'
                : 'linear-gradient(180deg, rgba(2, 2, 4, 0.96) 0%, rgba(0, 0, 0, 0.99) 100%)',
              border: hasBowlColor
                ? 'none'
                : '1px solid rgba(255, 255, 255, 0.14)',
            }}
          >
            <span
              className="font-black uppercase leading-tight line-clamp-2 max-w-full"
              style={{
                fontSize: displayBowlTeamLabel.length > 14 ? 15 : 17.5,
                color: bowlPrimaryText,
                letterSpacing: '-0.01em',
                textShadow: bowlTextShadow,
              }}
            >
              {displayBowlTeamLabel}
            </span>
            <span
              className="font-extrabold uppercase tracking-[0.14em] leading-none mt-1"
              style={{
                fontSize: 9,
                color: bowlSecondaryText,
                opacity: 0.9,
                textShadow: bowlTextShadow,
              }}
            >
              BOWLING
            </span>
          </div>

          {/* Right Halftone Circle (Bowling Team Emblem directly above right accent bar) */}
          <div
            className={`absolute flex items-center justify-center ${compact ? '' : 'cr-anim-emblem-breathe'}`}
            style={{ left: '72.9%', width: '5.5%', top: '4%', height: '84%' }}
          >
            <TeamCircleEmblem
              code={bowlTeamCode}
              name={bowlTeamName}
              logo={bowlTeamLogo}
              showTeamLogo={showTeamLogo}
            />
          </div>

          {/* 6. FAR-RIGHT BOWLER & DYNAMIC BALL BOXES OR DARKENED BOTTOM NEED ("MORE / BALLS") */}
          {bottomNeed ? (
            <div
              key="cr-bottom-need-panel"
              className="absolute flex items-center justify-around px-2.5 rounded-sm cr-anim-panel-enter"
              style={{
                left: '78.6%',
                width: '16.5%',
                top: '3%',
                height: '93%',
                background: hasBowlColor
                  ? 'transparent'
                  : 'linear-gradient(180deg, rgba(2, 2, 4, 0.97) 0%, rgba(0, 0, 0, 0.99) 100%)',
                border: hasBowlColor
                  ? 'none'
                  : '1px solid rgba(255, 255, 255, 0.14)',
              }}
            >
              <div className="flex flex-col items-center leading-none">
                <span
                  className="font-black uppercase tracking-wider"
                  style={{ fontSize: 11, color: hasBowlColor ? bowlSecondaryText : '#FB923C' }}
                >
                  {bottomNeed.middleTop}
                </span>
                <RollingScoreText
                  animated
                  value={bottomNeed.runsValue}
                  className="font-black tabular-nums mt-0.5"
                  style={{ fontSize: 23, color: bowlPrimaryText }}
                />
              </div>
              <div
                className="h-9 w-px"
                style={{ background: bowlDividerColor }}
              />
              <div className="flex flex-col items-center leading-none">
                <span
                  className="font-black uppercase tracking-wider"
                  style={{ fontSize: 11, color: bowlSecondaryText }}
                >
                  {bottomNeed.rightLabel}
                </span>
                <RollingScoreText
                  animated
                  value={bottomNeed.ballsValue}
                  className="font-black tabular-nums mt-0.5"
                  style={{ fontSize: 23, color: bowlPrimaryText }}
                />
              </div>
            </div>
          ) : (
            <div
              key="cr-bowler-over-panel"
              className="absolute flex flex-col justify-between px-1.5 py-[5px] rounded-sm cr-anim-panel-enter"
              style={{
                left: '78.5%',
                width: '17.3%',
                top: '3%',
                height: '93%',
                background: hasBowlColor
                  ? 'transparent'
                  : 'linear-gradient(180deg, #060608 0%, #000000 100%)',
              }}
            >
              {/* Bowler Name + Animated Figures & Overs in Parentheses */}
              <div
                className="flex items-center justify-between gap-1.5 pb-[3px]"
                style={{
                  borderBottom: `1px solid ${bowlDividerColor}`,
                  opacity: overCompletedDimmed ? 0.42 : 1,
                  transition: 'opacity 220ms ease',
                }}
              >
                <span
                  className="font-black uppercase truncate leading-none"
                  style={{ fontSize: 13, color: bowlPrimaryText, textShadow: bowlTextShadow }}
                >
                  {bowlerName}
                </span>
                <span
                  className="font-black tabular-nums shrink-0 leading-none inline-flex items-baseline gap-1"
                  style={{ fontSize: 12.5, color: bowlPrimaryText, textShadow: bowlTextShadow }}
                >
                  <RollingScoreText animated value={bowlerFigs} />
                  <RollingScoreText
                    animated
                    value={formattedBowlerOversParens}
                    className="font-bold"
                    style={{ fontSize: 11.5, color: bowlSecondaryText, textShadow: bowlTextShadow }}
                  />
                </span>
              </div>

              {/* Dynamic Ball-by-Ball Boxes: Balanced square/pill proportions so boxes never stretch or clip */}
              {(() => {
                const ballMeta = recentBalls.map((ball) => {
                  const cleanLabel = String(ball.label || '').trim();
                  const len = cleanLabel.length;
                  const weight = len >= 4 ? 1.85 : len === 3 ? 1.5 : len === 2 ? 1.28 : 1;
                  return { ball, cleanLabel, len, weight };
                });
                const totalWeight = ballMeta.reduce((acc, item) => acc + item.weight, 0);
                const denseMode = totalWeight > 6.4;
                const veryDenseMode = totalWeight > 8.6;
                const boxHeight = veryDenseMode ? 22 : denseMode ? 24 : 26;
                const rowGap = veryDenseMode ? 2.5 : denseMode ? 3.5 : 4.5;

                return (
                  <div
                    className="flex items-center justify-start pt-[2px] h-[30px] w-full overflow-hidden"
                    style={{
                      gap: rowGap,
                      opacity: overCompletedDimmed ? 0.42 : 1,
                      transition: 'opacity 220ms ease',
                    }}
                  >
                    {ballMeta.map(({ ball, cleanLabel, len, weight }) => {
                      const boxStyle = getBallBoxStyle(ball);
                      const isNewlyAdded = newlyAddedBallIds.includes(ball.id);
                      const fontSize = veryDenseMode
                        ? len >= 4
                          ? 8
                          : len === 3
                            ? 8.5
                            : len === 2
                              ? 9.5
                              : 11.5
                        : denseMode
                          ? len >= 4
                            ? 9
                            : len === 3
                              ? 9.5
                              : len === 2
                                ? 10.5
                                : 12.5
                          : len >= 4
                            ? 10
                            : len === 3
                              ? 10.5
                              : len === 2
                                ? 11.5
                                : 13.5;

                      return (
                        <div
                          key={ball.id}
                          className={`flex items-center justify-center rounded-[4px] font-black tabular-nums leading-none whitespace-nowrap overflow-hidden shadow-xs ${
                            isNewlyAdded ? 'cr-anim-ball-enter' : ''
                          }`}
                          style={{
                            flex: denseMode ? `${weight} 1 0%` : '0 0 auto',
                            minWidth: denseMode
                              ? 0
                              : len >= 4
                                ? 36
                                : len === 3
                                  ? 31
                                  : len === 2
                                    ? 28
                                    : 26,
                            height: boxHeight,
                            paddingLeft: denseMode ? 1.5 : 3,
                            paddingRight: denseMode ? 1.5 : 3,
                            background: boxStyle.bg,
                            color: boxStyle.color,
                            border: `1.5px solid ${boxStyle.border}`,
                            fontSize,
                            letterSpacing: len >= 3 ? '-0.04em' : '-0.01em',
                          }}
                        >
                          {cleanLabel}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Subtle Carbon Red Structural Design Motion (gliding edge rails & breathing side crimson ticks — zero glare over text) */}
      {!compact &&
        !eventPreset &&
        !isCustomTossBanner &&
        !isCustomWinnerBanner &&
        !isCustomTournamentBanner && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[15] overflow-hidden"
        >
          {/* Top gliding crimson hairline rail */}
          <div className="absolute inset-x-0 top-0 h-[2px] overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 w-[9%] cr-anim-rail-glide"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, #dc2626 35%, #ef4444 55%, #f97316 72%, transparent 100%)',
              }}
            />
          </div>
          {/* Bottom counter-gliding crimson hairline rail */}
          <div className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 w-[9%] cr-anim-rail-glide-rev"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, #ef4444 45%, #dc2626 70%, transparent 100%)',
              }}
            />
          </div>
          {/* Left & right breathing red edge ticks */}
          <div
            className="absolute left-0 top-[22%] bottom-[22%] w-[3px] rounded-r-full cr-anim-accent-pulse-v"
            style={{ background: '#ef4444' }}
          />
          <div
            className="absolute right-0 top-[22%] bottom-[22%] w-[3px] rounded-l-full cr-anim-accent-pulse-v"
            style={{ background: '#ef4444' }}
          />
        </div>
      )}

      {/* ================= FULL-BAR ANIMATED EVENT CURTAIN (OVERLAID ABOVE LIVE SCORE) ================= */}
      {eventPreset && (
        <div
          key={`cr-event-${activeEvent?.id ?? eventPreset.label}`}
          className={`absolute inset-0 z-30 overflow-hidden ${
            compact ? 'cr-anim-curtain-instant' : 'cr-anim-curtain'
          }`}
        >
          {eventPreset.kind === 'SIX' ||
          eventPreset.kind === 'FOUR' ||
          eventPreset.kind === 'WICKET' ||
          eventPreset.kind === 'WIDE' ||
          eventPreset.kind === 'NOBALL' ||
          eventPreset.kind === 'FREEHIT' ? (
            <BroadcastBoundaryMarqueeRibbon
              word={eventPreset.label}
              bg={eventPreset.bg}
              lightText={
                eventPreset.kind === 'WICKET' ||
                eventPreset.kind === 'WIDE' ||
                eventPreset.kind === 'NOBALL'
              }
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-between gap-4 px-8 overflow-hidden"
              style={{
                background: eventPreset.bg,
                borderTop: '1px solid rgba(255,255,255,0.28)',
                borderBottom: '3px solid #ef4444',
              }}
            >
              <TeamCircleEmblem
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
                  textColor="#ffffff"
                  accentColor="#fef08a"
                  badgeBg={eventPreset.badgeBg}
                  badgeText={eventPreset.badgeText}
                  fontSize={40}
                  compact={compact}
                />
              </div>
              <TeamCircleEmblem
                code={bowlTeamCode}
                name={bowlTeamName}
                logo={bowlTeamLogo}
                showTeamLogo={showTeamLogo}
              />
            </div>
          )}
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
      className="w-full overflow-hidden relative"
      style={{ height: Math.ceil(BASE_HEIGHT * scale) }}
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

export const CarbonRedScoreboardBar = memo(CarbonRedScoreboardBarInner);
