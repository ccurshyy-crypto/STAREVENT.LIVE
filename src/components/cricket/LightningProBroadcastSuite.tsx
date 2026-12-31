import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  computeBattingCard,
  computeBowlingCard,
  formatOvers,
} from '../../data/cricketSampleData';
import type {
  CricketMatch,
  InningsState,
  Team,
  Tournament,
} from '../../types/cricketSuite';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

const STAGE_W = 1280;
const STAGE_H = 720;

const LP_FONT =
  '"Roboto Condensed", "Oswald", "Noto Sans Devanagari", "Noto Sans Gujarati", var(--font-display), sans-serif';

const LP_BLUE_PANEL =
  'linear-gradient(180deg, #0044C7 0%, #002B8A 40%, #001B63 62%, #000E3A 100%)';
const LP_BLUE_DEEP =
  'linear-gradient(180deg, #02329A 0%, #002272 48%, #001144 100%)';
const LP_WHITE_WING =
  'linear-gradient(180deg, #FFFFFF 0%, #F1F5F9 58%, #DCE4F0 100%)';
const LP_PINK_BADGE =
  'linear-gradient(180deg, #F61A9A 0%, #D10B7F 55%, #8F0457 100%)';
const LP_PURPLE_HOOD =
  'linear-gradient(180deg, #6B12B8 0%, #43087A 52%, #240347 100%)';
const LP_BORDER_FRAME =
  'linear-gradient(180deg, #091344 0%, #1E1B4B 48%, #9333EA 82%, #D946EF 100%)';

function LpScaledStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setScale(Math.min(w / STAGE_W, h / STAGE_H));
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
  }, []);

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden"
    >
      <div
        className="relative shrink-0"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: LP_FONT,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Shared stepped purple trapezoid hood matching Lightning Premier theme */
function LpPurpleHood({
  children,
  minWidth = 210,
  height = 30,
  fontSize = 15,
}: {
  children: ReactNode;
  minWidth?: number;
  height?: number;
  fontSize?: number;
}) {
  return (
    <div
      className="flex items-end justify-center relative z-20 -mb-[2px]"
      style={{ height }}
    >
      <div
        aria-hidden="true"
        style={{
          height: Math.round(height * 0.46),
          width: 22,
          marginRight: -8,
          background: 'linear-gradient(180deg, #7E22CE 0%, #3B0764 100%)',
          clipPath: 'polygon(38% 0%, 100% 0%, 100% 100%, 0% 100%)',
          borderTop: '1.5px solid #E879F9',
        }}
      />
      <div
        className="relative px-8 flex items-center justify-center shadow-lg overflow-hidden"
        style={{
          minWidth,
          height,
          background: LP_PURPLE_HOOD,
          clipPath: 'polygon(16px 0%, calc(100% - 16px) 0%, 100% 100%, 0% 100%)',
          boxShadow: 'inset 0 2px 0 rgba(240, 171, 252, 0.8)',
        }}
      >
        <span
          className="font-black italic uppercase tracking-wider whitespace-nowrap inline-flex items-center gap-1.5"
          style={{
            fontSize,
            lineHeight: 1.05,
            textShadow: '0 1px 6px rgba(0,0,0,0.65)',
          }}
        >
          {children}
        </span>
      </div>
      <div
        aria-hidden="true"
        style={{
          height: Math.round(height * 0.46),
          width: 22,
          marginLeft: -8,
          background: 'linear-gradient(180deg, #7E22CE 0%, #3B0764 100%)',
          clipPath: 'polygon(0% 0%, 62% 0%, 100% 100%, 0% 100%)',
          borderTop: '1.5px solid #E879F9',
        }}
      />
    </div>
  );
}

/** Angled orange-gold lightning bolt matching Lightning Premier borders */
function LpBoltSvg({
  uid,
  flip = false,
  className = '',
  style,
}: {
  uid: string;
  flip?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 28 74"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
      style={{
        transform: flip ? 'scaleX(-1)' : undefined,
        filter: 'drop-shadow(0 0 5px rgba(245, 158, 11, 0.72))',
        ...style,
      }}
    >
      <defs>
        <linearGradient id={`lpBolt-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="45%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
      </defs>
      <polygon
        points="21,0 27,0 16,32 23,32 7,74 1,74 13,40 6,40"
        fill={`url(#lpBolt-${uid})`}
      />
    </svg>
  );
}

function LpLogoCircle({
  src,
  alt,
  size = 40,
}: {
  src?: string;
  alt: string;
  size?: number;
}) {
  return (
    <div
      className="rounded-full flex items-center justify-center shrink-0 overflow-hidden bg-black/95"
      style={{
        width: size,
        height: size,
        border: '1.5px solid rgba(255,255,255,0.28)',
        boxShadow: '0 2px 10px rgba(0,0,0,0.45)',
      }}
    >
      <img
        src={src || STAR_EVENT_LIVE_LOGO}
        alt={alt}
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain block"
      />
    </div>
  );
}

function highlightNumbers(
  text: string,
  highlightColor: string,
  baseColor: string
) {
  const parts = String(text || '').split(/(\d+)/);
  return parts.map((part, idx) =>
    /^\d+$/.test(part) ? (
      <span key={idx} style={{ color: highlightColor }}>
        {part}
      </span>
    ) : (
      <span key={idx} style={{ color: baseColor }}>
        {part}
      </span>
    )
  );
}

/* ============================================================================
 * 1. NEED CARD OVERLAY (matches image_066fa3aa.png)
 * ============================================================================ */
export function LightningProNeedCardOverlay({
  batTeam,
  bowlTeam,
  runs,
  wickets,
  oversText,
  maxOvers,
  needRuns,
  remBalls,
  target,
  crr,
  tournamentName,
  showTeamLogo = false,
}: {
  batTeam?: Team;
  bowlTeam?: Team;
  runs: number;
  wickets: number;
  oversText: string;
  maxOvers: number;
  needRuns: number | null;
  remBalls: number;
  target: number | null;
  crr: string;
  tournamentName: string;
  showTeamLogo?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const batCode = (batTeam?.shortName || batTeam?.name || 'BAT').slice(0, 6).toUpperCase();
  const bowlCode = (bowlTeam?.shortName || bowlTeam?.name || 'BOWL').slice(0, 6).toUpperCase();
  const batName = (batTeam?.name || batCode).trim();
  const bowlName = (bowlTeam?.name || bowlCode).trim();
  const isChase = needRuns !== null && target !== null && target > 0;
  const displayNeedRuns = String(Math.max(0, needRuns ?? 0)).padStart(2, '0');
  const displayRemBalls = String(Math.max(0, remBalls)).padStart(2, '0');

  return (
    <LpScaledStage>
      <div
        className="absolute inset-x-0 flex flex-col items-center px-12"
        style={{ bottom: 64 }}
      >
        {/* Top Stepped Purple Hood */}
        <div className="lp-anim-hood-drop">
          <LpPurpleHood minWidth={250} height={36} fontSize={20}>
            <span style={{ color: '#FACC15' }}>NEED</span>
          </LpPurpleHood>
        </div>

        {/* Main Composite Card */}
        <div className="relative w-full max-w-[1080px] flex flex-col items-center lp-anim-need-punch">
          {/* Brief yellow-orange flash glow on Zoom-in Punch */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-3 rounded-lg z-40 lp-anim-need-flash"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(250,204,21,0.5) 0%, rgba(249,115,22,0.28) 48%, transparent 74%)',
            }}
          />
          {/* TOP HEXAGONAL WHITE WING + CENTER SCORE TRAPEZOID */}
          <div
            className="relative w-full h-[64px] p-[2.5px] z-20"
            style={{
              background: LP_BORDER_FRAME,
              clipPath:
                'polygon(22px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 22px 100%, 0% 50%)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
            }}
          >
            <div
              className="w-full h-full relative flex items-center justify-center overflow-hidden"
              style={{
                background: LP_WHITE_WING,
                clipPath:
                  'polygon(20px 0%, calc(100% - 20px) 0%, 100% 50%, calc(100% - 20px) 100%, 20px 100%, 0% 50%)',
              }}
            >
              {/* Soft side diagonal accents matching image_066fa3aa */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-[24%]"
                style={{
                  background:
                    'linear-gradient(110deg, #F8FAFC 0%, #E2E8F0 65%, rgba(147,197,253,0.45) 100%)',
                  clipPath: 'polygon(0 0, 74% 0, 100% 100%, 0 100%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-[24%]"
                style={{
                  background:
                    'linear-gradient(250deg, #F8FAFC 0%, #E2E8F0 65%, rgba(147,197,253,0.45) 100%)',
                  clipPath: 'polygon(26% 0, 100% 0, 100% 100%, 0 100%)',
                }}
              />

              {/* Center Score Info Row */}
              <div className="relative z-10 flex items-center justify-center gap-6 px-6">
                <span
                  className="font-black uppercase tracking-tight whitespace-nowrap"
                  style={{ color: '#09154A', fontSize: 23, lineHeight: 1 }}
                >
                  {batCode} V {bowlCode}
                </span>

                <div
                  className="px-6 h-[44px] flex items-center justify-center rounded-md"
                  style={{
                    minWidth: 158,
                    background: LP_PINK_BADGE,
                    clipPath: 'polygon(0% 0%, 100% 0%, 91% 100%, 9% 100%)',
                    boxShadow:
                      '0 4px 14px rgba(219,39,119,0.5), inset 0 1.5px 0 rgba(255,255,255,0.45)',
                  }}
                >
                  <span
                    className="font-black text-white tabular-nums tracking-tight whitespace-nowrap"
                    style={{
                      fontSize: 32,
                      lineHeight: 1,
                      textShadow: '0 2px 5px rgba(0,0,0,0.4)',
                    }}
                  >
                    {String(runs).padStart(2, '0')} - {wickets}
                  </span>
                </div>

                <span
                  className="font-black tabular-nums whitespace-nowrap"
                  style={{ color: '#09154A', fontSize: 23, lineHeight: 1 }}
                >
                  {oversText} ({maxOvers})
                </span>
              </div>
            </div>
          </div>

          {/* HANGING TOURNAMENT TRAPEZOID UNDER TOP BAR */}
          <div
            className="relative z-30 -mt-[3px] px-10 h-[34px] flex items-center justify-center gap-3 shadow-md"
            style={{
              minWidth: 520,
              maxWidth: '64%',
              background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 100%)',
              clipPath: 'polygon(0% 0%, 100% 0%, 96% 100%, 4% 100%)',
              boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
            }}
          >
            <span
              aria-hidden="true"
              className="inline-block w-[4px] h-[17px] shrink-0 rounded-[1px]"
              style={{ background: '#D946EF', transform: 'skewX(22deg)' }}
            />
            <span
              className="font-black uppercase tracking-wide truncate"
              style={{ color: '#09154A', fontSize: 18, lineHeight: 1.15 }}
            >
              {tournamentName}
            </span>
            <span
              aria-hidden="true"
              className="inline-block w-[4px] h-[17px] shrink-0 rounded-[1px]"
              style={{ background: '#D946EF', transform: 'skewX(-22deg)' }}
            />
          </div>

          {/* WIDE ROYAL BLUE METALLIC NEED BODY */}
          <div
            className="relative -mt-[34px] pt-[34px] w-[96%] flex items-center justify-center overflow-hidden"
            style={{
              minHeight: 196,
              background: LP_BLUE_PANEL,
              clipPath: 'polygon(0% 0%, 100% 0%, 95.8% 100%, 4.2% 100%)',
              boxShadow: '0 18px 46px rgba(0,0,0,0.68), inset 0 0 60px rgba(56,189,248,0.16)',
            }}
          >
            {/* Subtle circuit accent lines */}
            <svg
              viewBox="0 0 1000 160"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full opacity-45"
            >
              <path d="M120 18 H260 L290 42 H710 L740 18 H880" stroke="#38BDF8" strokeWidth="2" fill="none" />
              <path d="M80 144 H230 L260 120 H740 L770 144 H920" stroke="#38BDF8" strokeWidth="2" fill="none" />
              <path d="M0 78 H110 M890 78 H1000" stroke="#60A5FA" strokeWidth="1.5" fill="none" opacity="0.55" />
            </svg>

            {/* Headline */}
            <div className="relative z-10 px-14 py-6 text-center flex items-center justify-center">
              {isChase ? (
                <div
                  className="font-black italic uppercase tracking-wide tabular-nums whitespace-nowrap"
                  style={{
                    fontSize: 66,
                    lineHeight: 1.05,
                    textShadow: '0 6px 20px rgba(0,0,0,0.65)',
                  }}
                >
                  <span className="text-white">NEED </span>
                  <span style={{ color: '#FACC15' }}>{displayNeedRuns}</span>
                  <span className="text-white"> RUNS IN </span>
                  <span style={{ color: '#FACC15' }}>{displayRemBalls}</span>
                  <span className="text-white"> BALLS</span>
                </div>
              ) : (
                <div
                  className="font-black italic uppercase tracking-wide tabular-nums whitespace-nowrap"
                  style={{
                    fontSize: 58,
                    lineHeight: 1.05,
                    textShadow: '0 6px 20px rgba(0,0,0,0.65)',
                  }}
                >
                  <span style={{ color: '#FACC15' }}>{displayRemBalls}</span>
                  <span className="text-white"> BALLS LEFT  •  CRR </span>
                  <span style={{ color: '#FACC15' }}>{crr}</span>
                </div>
              )}
            </div>
          </div>

          {/* Left & Right Slanted Orange-Gold Lightning Bolts flanking the trapezoid body */}
          <LpBoltSvg
            uid={`${uid}-nl`}
            className="pointer-events-none absolute z-30 lp-anim-bolt-idle"
            style={{ left: 12, top: 52, width: 46, height: 186 }}
          />
          <LpBoltSvg
            uid={`${uid}-nr`}
            flip
            className="pointer-events-none absolute z-30 lp-anim-bolt-idle"
            style={{ right: 12, top: 52, width: 46, height: 186 }}
          />

          {/* BOTTOM PEARL-WHITE TEAM STRIP */}
          <div
            className="relative w-full h-[58px] p-[2.5px] -mt-[2px] z-20"
            style={{
              background: 'linear-gradient(180deg, #9333EA 0%, #D946EF 100%)',
              clipPath:
                'polygon(20px 0%, calc(100% - 20px) 0%, 100% 50%, calc(100% - 20px) 100%, 20px 100%, 0% 50%)',
              boxShadow: '0 10px 28px rgba(0,0,0,0.55)',
            }}
          >
            <div
              className="w-full h-full flex items-center justify-between px-7"
              style={{
                background: LP_WHITE_WING,
                clipPath:
                  'polygon(18px 0%, calc(100% - 18px) 0%, 100% 50%, calc(100% - 18px) 100%, 18px 100%, 0% 50%)',
              }}
            >
              <div className="flex items-center gap-3 min-w-0 max-w-[46%]">
                <LpLogoCircle
                  src={showTeamLogo && batTeam?.logoUrl ? batTeam.logoUrl : undefined}
                  alt={batCode}
                  size={40}
                />
                <span
                  className="font-black uppercase truncate"
                  style={{ color: '#09154A', fontSize: 22, lineHeight: 1.2 }}
                >
                  {batName}
                </span>
              </div>
              <div className="flex items-center gap-3 min-w-0 max-w-[46%] justify-end">
                <span
                  className="font-black uppercase truncate text-right"
                  style={{ color: '#09154A', fontSize: 22, lineHeight: 1.2 }}
                >
                  {bowlName}
                </span>
                <LpLogoCircle
                  src={showTeamLogo && bowlTeam?.logoUrl ? bowlTeam.logoUrl : undefined}
                  alt={bowlCode}
                  size={40}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </LpScaledStage>
  );
}

/* ============================================================================
 * 2. TOURNAMENT NAME BAR (matches image_1c5e82b9.png)
 * ============================================================================ */
export function LightningProTournamentBar({
  tournamentName,
  leftLogo,
  rightLogo,
}: {
  tournamentName: string;
  leftLogo?: string;
  rightLogo?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const cleanTitle = (tournamentName || 'STAR EVENT LIVE').trim();

  return (
    <div
      className="mx-auto w-full select-none relative"
      style={{
        maxWidth: 1260,
        height: 108,
        fontFamily: LP_FONT,
      }}
    >
      <div className="lp-anim-hood-drop">
        <LpPurpleHood minWidth={204} height={28} fontSize={15}>
          <span style={{ color: '#FACC15' }}>TOURNAMENT</span>
        </LpPurpleHood>
      </div>

      <div
        className="relative w-full h-[80px] p-[3px] lp-anim-tourn-sweep"
        style={{
          background: LP_BORDER_FRAME,
          clipPath:
            'polygon(24px 0%, calc(100% - 24px) 0%, 100% 50%, calc(100% - 24px) 100%, 24px 100%, 0% 50%)',
          boxShadow: '0 10px 30px rgba(15, 23, 42, 0.6)',
        }}
      >
        <div
          className="relative w-full h-full flex items-stretch overflow-hidden"
          style={{
            background: '#08123D',
            clipPath:
              'polygon(22px 0%, calc(100% - 22px) 0%, 100% 50%, calc(100% - 22px) 100%, 22px 100%, 0% 50%)',
          }}
        >
          {/* Left white wing */}
          <div
            className="w-[18%] min-w-[130px] max-w-[210px] shrink-0 flex items-center justify-start pl-7"
            style={{ background: LP_WHITE_WING }}
          >
            <LpLogoCircle src={leftLogo} alt="LOGO" size={44} />
          </div>

          <LpBoltSvg
            uid={`${uid}-tl`}
            className="h-full w-[24px] shrink-0 -mx-[11px] relative z-20 pointer-events-none lp-anim-bolt-idle"
          />

          {/* Center royal blue tournament banner */}
          <div
            className="flex-1 min-w-0 relative flex items-center justify-center px-8 overflow-hidden"
            style={{ background: LP_BLUE_PANEL }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-sky-300/85 to-transparent"
            />
            {/* Soft continuous shimmer across tournament text */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-[26%] lp-anim-tourn-shimmer z-20"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.28) 50%, transparent 100%)',
              }}
            />
            <span
              className="relative z-10 font-black uppercase tracking-wide text-center truncate"
              style={{
                fontSize: cleanTitle.length > 34 ? 26 : cleanTitle.length > 24 ? 32 : 38,
                lineHeight: 1.18,
                textShadow: '0 3px 14px rgba(0,0,0,0.55)',
              }}
            >
              {highlightNumbers(cleanTitle, '#FACC15', '#FFFFFF')}
            </span>
          </div>

          <LpBoltSvg
            uid={`${uid}-tr`}
            flip
            className="h-full w-[24px] shrink-0 -mx-[11px] relative z-20 pointer-events-none lp-anim-bolt-idle"
          />

          {/* Right white wing */}
          <div
            className="w-[18%] min-w-[130px] max-w-[210px] shrink-0 flex items-center justify-end pr-7"
            style={{ background: LP_WHITE_WING }}
          >
            <LpLogoCircle src={rightLogo} alt="LOGO" size={44} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. LAST WICKET CARD (matches image_50244410.png)
 * ============================================================================ */
export function LightningProLastWicketCard({
  batterName,
  dismissalText,
  runs,
  balls,
  teamLogo,
}: {
  batterName: string;
  dismissalText: string;
  runs: number;
  balls: number;
  teamLogo?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const cleanName = (batterName || 'BATTER').trim().toUpperCase();
  const cleanDismissal = (dismissalText || 'OUT').trim().toUpperCase();

  return (
    <LpScaledStage>
      <div
        className="absolute inset-x-0 flex flex-col items-center px-6"
        style={{ bottom: 48 }}
      >
        <div className="relative w-full max-w-[660px] flex flex-col items-center lp-anim-lw-wipe">
          <div className="lp-anim-lw-shake">
            <LpPurpleHood minWidth={230} height={30} fontSize={16}>
              <span className="text-white">LAST</span>
              <span style={{ color: '#FACC15' }}>WICKET</span>
            </LpPurpleHood>
          </div>

          <div
            className="relative w-full pb-[3px]"
            style={{
              background: 'linear-gradient(90deg, #9333EA 0%, #D946EF 50%, #9333EA 100%)',
              clipPath: 'polygon(14px 0%, calc(100% - 14px) 0%, 100% 100%, 0% 100%)',
              boxShadow: '0 14px 36px rgba(0,0,0,0.72)',
            }}
          >
            <div
              className="relative w-full overflow-hidden px-7 pt-2.5 pb-3"
              style={{
                background: LP_BLUE_PANEL,
                clipPath: 'polygon(13px 0%, calc(100% - 13px) 0%, 100% 100%, 0% 100%)',
              }}
            >
              {/* Brief red impact flash across Last Wicket card */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 lp-anim-lw-redflash"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(220,38,38,0.65) 0%, rgba(239,68,68,0.35) 50%, rgba(220,38,38,0.65) 100%)',
                }}
              />
              {/* Top headline bar */}
              <div
                className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b"
                style={{ borderColor: 'rgba(125,211,252,0.45)' }}
              >
                <span
                  className="font-black italic uppercase tracking-wide"
                  style={{ fontSize: 28, lineHeight: 1.05, color: '#FFFFFF' }}
                >
                  LAST <span style={{ color: '#FACC15' }}>WICKET</span>
                </span>
                <span
                  className="lp-anim-lw-shake px-2.5 py-0.5 rounded font-black italic uppercase text-white tracking-wider shrink-0"
                  style={{
                    background: LP_PINK_BADGE,
                    fontSize: 13,
                    lineHeight: 1.1,
                    boxShadow: '0 0 12px rgba(244,63,94,0.65)',
                  }}
                >
                  OUT
                </span>
              </div>

              {/* Body row */}
              <div className="flex items-center justify-between gap-3">
                <LpLogoCircle src={teamLogo} alt="LOGO" size={50} />

                <div
                  aria-hidden="true"
                  className="h-[46px] w-[1.5px] shrink-0"
                  style={{ background: 'rgba(125,211,252,0.45)' }}
                />

                <div className="min-w-0 flex-1 text-center px-1">
                  <div
                    className="font-bold uppercase tracking-wider text-sky-100/90"
                    style={{ fontSize: 12, lineHeight: 1.1 }}
                  >
                    BATSMAN
                  </div>
                  <div
                    className="font-black uppercase text-white truncate mt-1"
                    style={{ fontSize: 23, lineHeight: 1.12 }}
                  >
                    {cleanName}
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="h-[46px] w-[1.5px] shrink-0"
                  style={{ background: 'rgba(125,211,252,0.45)' }}
                />

                <div className="min-w-0 flex-[1.35] text-center px-1">
                  <div
                    className="font-bold uppercase tracking-wider text-sky-100/90"
                    style={{ fontSize: 12, lineHeight: 1.1 }}
                  >
                    DISMISSAL
                  </div>
                  <div
                    className="font-black uppercase text-white truncate mt-1"
                    style={{ fontSize: 21, lineHeight: 1.12 }}
                  >
                    {cleanDismissal}
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="h-[46px] w-[1.5px] shrink-0"
                  style={{ background: 'rgba(125,211,252,0.45)' }}
                />

                <div className="shrink-0 text-center px-2 tabular-nums">
                  <div
                    className="font-bold uppercase tracking-wider text-sky-100/90"
                    style={{ fontSize: 12, lineHeight: 1.1 }}
                  >
                    RUNS
                  </div>
                  <div className="flex items-baseline justify-center gap-1 mt-1 whitespace-nowrap">
                    <span
                      className="font-black"
                      style={{ color: '#FACC15', fontSize: 26, lineHeight: 1.05 }}
                    >
                      {String(runs).padStart(2, '0')}
                    </span>
                    <span
                      className="font-extrabold text-white"
                      style={{ fontSize: 17, lineHeight: 1.05 }}
                    >
                      ({String(balls).padStart(2, '0')})
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <LpBoltSvg
            uid={`${uid}-lwl`}
            className="pointer-events-none absolute z-30 lp-anim-bolt-idle"
            style={{ left: -12, top: 28, width: 26, height: 112 }}
          />
          <LpBoltSvg
            uid={`${uid}-lwr`}
            flip
            className="pointer-events-none absolute z-30 lp-anim-bolt-idle"
            style={{ right: -12, top: 28, width: 26, height: 112 }}
          />
        </div>
      </div>
    </LpScaledStage>
  );
}

/* ============================================================================
 * 4. LAST BOWLER CARD (matches image_ca7f80ec.png)
 * ============================================================================ */
export function LightningProLastBowlerCard({
  bowlerName,
  wickets,
  runs,
  overs,
  teamLogo,
}: {
  bowlerName: string;
  wickets: number;
  runs: number;
  overs: string;
  teamLogo?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const cleanName = (bowlerName || 'BOWLER').trim().toUpperCase();

  return (
    <LpScaledStage>
      <div
        className="absolute inset-x-0 flex flex-col items-center px-6"
        style={{ bottom: 48 }}
      >
        <div className="relative w-full max-w-[660px] flex flex-col items-center lp-anim-lb-slide">
          <LpPurpleHood minWidth={230} height={30} fontSize={16}>
            <span className="text-white">LAST</span>
            <span style={{ color: '#FACC15' }}>BOWLER</span>
          </LpPurpleHood>

          <div
            className="relative w-full pb-[3px]"
            style={{
              background: 'linear-gradient(90deg, #9333EA 0%, #D946EF 50%, #9333EA 100%)',
              clipPath: 'polygon(14px 0%, calc(100% - 14px) 0%, 100% 100%, 0% 100%)',
              boxShadow: '0 14px 36px rgba(0,0,0,0.72)',
            }}
          >
            <div
              className="relative w-full overflow-hidden px-7 pt-2.5 pb-3"
              style={{
                background: LP_BLUE_PANEL,
                clipPath: 'polygon(13px 0%, calc(100% - 13px) 0%, 100% 100%, 0% 100%)',
              }}
            >
              {/* Top headline bar */}
              <div
                className="flex items-center gap-2 pb-1.5 mb-2 border-b"
                style={{ borderColor: 'rgba(125,211,252,0.45)' }}
              >
                <span
                  className="font-black italic uppercase tracking-wide"
                  style={{ fontSize: 28, lineHeight: 1.05, color: '#FFFFFF' }}
                >
                  LAST <span style={{ color: '#FACC15' }}>BOWLER</span>
                </span>
              </div>

              {/* Body row */}
              <div className="flex items-center justify-between gap-4">
                <LpLogoCircle src={teamLogo} alt="LOGO" size={50} />

                <div
                  aria-hidden="true"
                  className="h-[46px] w-[1.5px] shrink-0"
                  style={{ background: 'rgba(125,211,252,0.45)' }}
                />

                <div className="min-w-0 flex-[1.3] text-center px-2">
                  <div
                    className="font-bold uppercase tracking-wider text-sky-100/90"
                    style={{ fontSize: 12, lineHeight: 1.1 }}
                  >
                    BOWLER
                  </div>
                  <div
                    className="font-black uppercase text-white truncate mt-1"
                    style={{ fontSize: 25, lineHeight: 1.12 }}
                  >
                    {cleanName}
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="h-[46px] w-[1.5px] shrink-0"
                  style={{ background: 'rgba(125,211,252,0.45)' }}
                />

                <div className="flex-1 text-center px-2 tabular-nums">
                  <div
                    className="font-bold uppercase tracking-wider text-sky-100/90"
                    style={{ fontSize: 12, lineHeight: 1.1 }}
                  >
                    FIGURES
                  </div>
                  <div
                    className="font-black mt-1 whitespace-nowrap lp-anim-lb-pop"
                    style={{ color: '#FACC15', fontSize: 28, lineHeight: 1.05 }}
                  >
                    {wickets} - {runs}
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="h-[46px] w-[1.5px] shrink-0"
                  style={{ background: 'rgba(125,211,252,0.45)' }}
                />

                <div className="flex-1 text-center px-2 tabular-nums">
                  <div
                    className="font-bold uppercase tracking-wider text-sky-100/90"
                    style={{ fontSize: 12, lineHeight: 1.1 }}
                  >
                    OVERS
                  </div>
                  <div
                    className="font-black text-white mt-1 whitespace-nowrap lp-anim-lb-pop"
                    style={{ fontSize: 26, lineHeight: 1.05 }}
                  >
                    {overs}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <LpBoltSvg
            uid={`${uid}-lbl`}
            className="pointer-events-none absolute z-30 lp-anim-bolt-idle"
            style={{ left: -12, top: 28, width: 26, height: 112 }}
          />
          <LpBoltSvg
            uid={`${uid}-lbr`}
            flip
            className="pointer-events-none absolute z-30 lp-anim-bolt-idle"
            style={{ right: -12, top: 28, width: 26, height: 112 }}
          />
        </div>
      </div>
    </LpScaledStage>
  );
}

/* ============================================================================
 * 5. MATCH SUMMARY FULL CARD (matches image_00e1131a.png)
 * ============================================================================ */
function SummaryInningsPanel({
  uid,
  innings,
  batTeam,
  bowlTeam,
  showTeamLogo,
}: {
  uid: string;
  innings?: InningsState;
  batTeam?: Team;
  bowlTeam?: Team;
  showTeamLogo?: boolean;
}) {
  const teamName = (batTeam?.name || batTeam?.shortName || 'TEAM').trim().toUpperCase();
  const runs = innings?.runs ?? 0;
  const wickets = innings?.wickets ?? 0;
  const overs = formatOvers(innings?.legalBalls ?? 0);

  const batters = innings
    ? [...computeBattingCard(innings, batTeam)]
        .filter((b) => b.balls > 0 || b.runs > 0 || b.isOut || b.isStriker || b.isNonStriker)
        .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
        .slice(0, 4)
    : [];

  const bowlers = innings
    ? [...computeBowlingCard(innings, bowlTeam)]
        .filter((b) => b.legalBalls > 0 || b.runs > 0 || b.wickets > 0)
        .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
        .slice(0, 4)
    : [];

  return (
    <div className="relative w-full">
      {/* Side orange-gold lightning bolts */}
      <LpBoltSvg
        uid={`${uid}-sl`}
        className="pointer-events-none absolute z-30"
        style={{ left: -14, top: 0, width: 28, height: '100%' }}
      />
      <LpBoltSvg
        uid={`${uid}-sr`}
        flip
        className="pointer-events-none absolute z-30"
        style={{ right: -14, top: 0, width: 28, height: '100%' }}
      />

      {/* Header bar */}
      <div
        className="relative flex items-center gap-4 px-8 h-[56px] overflow-hidden"
        style={{
          background: 'linear-gradient(90deg, #0038B3 0%, #0047D4 50%, #002D94 100%)',
          borderTop: '1px solid rgba(125,211,252,0.55)',
          borderBottom: '1px solid rgba(125,211,252,0.3)',
        }}
      >
        <LpLogoCircle
          src={showTeamLogo && batTeam?.logoUrl ? batTeam.logoUrl : undefined}
          alt={batTeam?.shortName || teamName}
          size={40}
        />
        <span
          className="font-black uppercase text-white tracking-wide truncate"
          style={{ fontSize: 30, lineHeight: 1.12, maxWidth: 360 }}
        >
          {teamName}
        </span>

        <div
          className="px-5 h-[42px] flex items-center justify-center rounded-sm shrink-0"
          style={{
            minWidth: 132,
            background: LP_PINK_BADGE,
            clipPath: 'polygon(6% 0%, 100% 0%, 94% 100%, 0% 100%)',
            boxShadow: '0 4px 12px rgba(219,39,119,0.5)',
          }}
        >
          <span
            className="font-black text-white tabular-nums whitespace-nowrap"
            style={{ fontSize: 30, lineHeight: 1 }}
          >
            {runs}-{wickets}
          </span>
        </div>

        <div className="flex items-baseline gap-1.5 tabular-nums whitespace-nowrap shrink-0">
          <span className="font-black" style={{ color: '#FACC15', fontSize: 28, lineHeight: 1 }}>
            {overs}
          </span>
          <span className="font-extrabold uppercase text-white/95" style={{ fontSize: 18, lineHeight: 1 }}>
            OVERS
          </span>
        </div>
      </div>

      {/* Two-column stats grid */}
      <div
        className="grid grid-cols-2 px-10 py-3"
        style={{
          background: LP_BLUE_DEEP,
          minHeight: 162,
        }}
      >
        {/* BATTING column */}
        <div className="pr-8 flex flex-col">
          <div
            className="font-bold uppercase tracking-widest mb-1.5"
            style={{ color: 'rgba(186,230,253,0.8)', fontSize: 12, lineHeight: 1 }}
          >
            BATTING
          </div>
          <div className="flex flex-col divide-y divide-sky-400/25 flex-1 justify-center">
            {Array.from({ length: 4 }).map((_, i) => {
              const row = batters[i];
              return (
                <div
                  key={row?.playerId ?? `bat-empty-${i}`}
                  className="flex items-center justify-between py-1.5 gap-3"
                >
                  <span
                    className="font-bold italic text-white truncate"
                    style={{ fontSize: 22, lineHeight: 1.15 }}
                  >
                    {row ? row.playerName : '—'}
                  </span>
                  <span
                    className="font-black tabular-nums shrink-0"
                    style={{ color: '#FACC15', fontSize: 22, lineHeight: 1.1 }}
                  >
                    {row ? `${row.runs}${row.isOut ? '' : '*'}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* BOWLING column */}
        <div
          className="pl-8 flex flex-col border-l"
          style={{ borderColor: 'rgba(125,211,252,0.35)' }}
        >
          <div
            className="font-bold uppercase tracking-widest mb-1.5"
            style={{ color: 'rgba(186,230,253,0.8)', fontSize: 12, lineHeight: 1 }}
          >
            BOWLING
          </div>
          <div className="flex flex-col divide-y divide-sky-400/25 flex-1 justify-center">
            {Array.from({ length: 4 }).map((_, i) => {
              const row = bowlers[i];
              return (
                <div
                  key={row?.playerId ?? `bowl-empty-${i}`}
                  className="flex items-center justify-between py-1.5 gap-3"
                >
                  <span
                    className="font-bold italic text-white truncate"
                    style={{ fontSize: 22, lineHeight: 1.15 }}
                  >
                    {row ? row.playerName : '—'}
                  </span>
                  <span
                    className="font-black tabular-nums shrink-0"
                    style={{ color: '#FACC15', fontSize: 22, lineHeight: 1.1 }}
                  >
                    {row ? `${row.wickets}-${row.runs}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LightningProMatchSummaryOverlay({
  match,
  tournament,
  teamMap,
  channelTitle,
  showTeamLogo = false,
}: {
  match: CricketMatch;
  tournament?: Tournament;
  teamMap: Map<string, Team>;
  channelTitle?: string;
  showTeamLogo?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  const inn1Bat = inn1 ? teamMap.get(inn1.battingTeamId) : teamMap.get(match.team1Id);
  const inn1Bowl = inn1 ? teamMap.get(inn1.bowlingTeamId) : teamMap.get(match.team2Id);
  const inn2Bat = inn2 ? teamMap.get(inn2.battingTeamId) : inn1Bowl;
  const inn2Bowl = inn2 ? teamMap.get(inn2.bowlingTeamId) : inn1Bat;

  const subHeaderText =
    tournament?.name || match.matchLabel || channelTitle || 'MATCH SUMMARY';

  const resultHeadline = (() => {
    if (match.resultText?.trim()) {
      return match.resultText.trim().replace(/!+/g, '').toUpperCase();
    }
    if (match.status === 'completed' && inn1 && inn2) {
      const diff = inn1.runs - inn2.runs;
      if (diff === 0) return 'MATCH TIED';
      if (diff > 0) {
        return `${(inn1Bat?.name || inn1Bat?.shortName || 'TEAM 1').toUpperCase()} WON BY ${diff} RUNS`;
      }
      const wktsLeft = Math.max(1, 10 - inn2.wickets);
      return `${(inn2Bat?.name || inn2Bat?.shortName || 'TEAM 2').toUpperCase()} WON BY ${wktsLeft} WICKETS`;
    }
    return `${(inn1Bat?.name || 'T1').toUpperCase()} VS ${(inn2Bat?.name || 'T2').toUpperCase()} • IN PROGRESS`;
  })();

  return (
    <LpScaledStage>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-16">
        <div className="relative w-full max-w-[1040px] flex flex-col items-center">
          {/* Top Stepped Purple Hood */}
          <div className="lp-anim-ms-header">
            <LpPurpleHood minWidth={400} height={54} fontSize={36}>
              <span className="text-white">MATCH</span>
              <span style={{ color: '#FACC15' }}>SUMMARY</span>
            </LpPurpleHood>
          </div>

          {/* Main Framed Card */}
          <div
            className="relative w-full flex flex-col overflow-visible"
            style={{
              background: '#05154F',
              border: '1.5px solid rgba(56,189,248,0.55)',
              boxShadow: '0 24px 64px rgba(0,0,0,0.78)',
            }}
          >
            {/* Sub-header tournament trapezoid */}
            <div className="flex justify-center -mt-[1px] lp-anim-ms-sub">
              <div
                className="px-14 h-[40px] flex items-center justify-center"
                style={{
                  minWidth: 480,
                  background: 'linear-gradient(180deg, #0066CC 0%, #003E8C 100%)',
                  clipPath: 'polygon(0% 0%, 100% 0%, 94% 100%, 6% 100%)',
                  borderBottom: '1px solid rgba(125,211,252,0.45)',
                }}
              >
                <span
                  className="font-bold text-white tracking-wide truncate"
                  style={{ fontSize: 23, lineHeight: 1.15 }}
                >
                  {subHeaderText}
                </span>
              </div>
            </div>

            {/* Innings 1 Panel */}
            <div className="pt-2 px-3 lp-anim-ms-team1">
              <SummaryInningsPanel
                uid={`${uid}-i1`}
                innings={inn1}
                batTeam={inn1Bat}
                bowlTeam={inn1Bowl}
                showTeamLogo={showTeamLogo}
              />
            </div>

            {/* Opposed horizontal lightning bolt divider */}
            <div className="relative h-[22px] w-full flex items-center justify-center overflow-hidden my-0.5 lp-anim-ms-divider">
              <svg
                viewBox="0 0 1000 22"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="w-full h-full"
              >
                <defs>
                  <linearGradient id={`lpMidL-${uid}`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#EA580C" />
                    <stop offset="60%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#FEF08A" />
                  </linearGradient>
                  <linearGradient id={`lpMidR-${uid}`} x1="1" y1="0" x2="0" y2="0">
                    <stop offset="0%" stopColor="#EA580C" />
                    <stop offset="60%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#FEF08A" />
                  </linearGradient>
                </defs>
                <polygon points="0,3 240,14 275,9 485,17 485,19 0,19" fill={`url(#lpMidL-${uid})`} />
                <polygon points="1000,3 760,14 725,9 515,17 515,19 1000,19" fill={`url(#lpMidR-${uid})`} />
              </svg>
            </div>

            {/* Innings 2 Panel */}
            <div className="pb-2 px-3 lp-anim-ms-team2">
              <SummaryInningsPanel
                uid={`${uid}-i2`}
                innings={inn2}
                batTeam={inn2Bat}
                bowlTeam={inn2Bowl}
                showTeamLogo={showTeamLogo}
              />
            </div>

            {/* Bottom Pearl-White Result Strip */}
            <div
              className="relative w-full h-[54px] flex items-center justify-between px-6 border-t-[2px] lp-anim-ms-footer"
              style={{
                background: LP_WHITE_WING,
                borderTopColor: 'rgba(147,51,234,0.85)',
                borderBottom: '3px solid #D946EF',
              }}
            >
              <LpLogoCircle size={40} alt="LOGO" />
              <span
                className="font-black uppercase tracking-wide text-center truncate px-4"
                style={{ fontSize: 28, lineHeight: 1.15 }}
              >
                {(() => {
                  const byIdx = resultHeadline.indexOf('BY ');
                  if (byIdx === -1) {
                    return <span style={{ color: '#09154A' }}>{resultHeadline}</span>;
                  }
                  const lead = resultHeadline.slice(0, byIdx + 3);
                  const tail = resultHeadline.slice(byIdx + 3);
                  return (
                    <>
                      <span style={{ color: '#09154A' }}>{lead}</span>
                      <span style={{ color: '#DB2777' }}>{tail}</span>
                    </>
                  );
                })()}
              </span>
              <LpLogoCircle size={40} alt="LOGO" />
            </div>
          </div>
        </div>
      </div>
    </LpScaledStage>
  );
}

/* ============================================================================
 * 6. VERSUS WITH LOGO CARD (matches image_3c4eb26d.png)
 * ============================================================================ */
function LpGoldLogoMedallion({
  src,
  alt,
}: {
  src?: string;
  alt: string;
}) {
  return (
    <div
      className="relative flex items-center justify-center rounded-full shrink-0"
      style={{
        width: 174,
        height: 174,
        padding: 9,
        background:
          'linear-gradient(145deg, #FEF9C3 0%, #EAB308 32%, #CA8A04 52%, #FEF08A 78%, #A16207 100%)',
        boxShadow:
          '0 12px 32px rgba(0,0,0,0.62), 0 0 28px rgba(250,204,21,0.32), inset 0 2px 4px rgba(255,255,255,0.75)',
      }}
    >
      <div
        className="w-full h-full rounded-full flex items-center justify-center p-2.5 bg-white"
        style={{
          boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.28)',
        }}
      >
        <div
          className="w-full h-full rounded-full flex items-center justify-center overflow-hidden bg-black p-2"
          style={{
            border: '2px solid #09154A',
          }}
        >
          <img
            src={src || STAR_EVENT_LIVE_LOGO}
            alt={alt}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain block"
          />
        </div>
      </div>
    </div>
  );
}

export function LightningProVersusWithLogoOverlay({
  team1,
  team2,
  tournamentName,
}: {
  team1?: Team;
  team2?: Team;
  tournamentName: string;
}) {
  const uid = useId().replace(/:/g, '');
  const leftName = (team1?.name || team1?.shortName || 'TEAM 1').trim();
  const rightName = (team2?.name || team2?.shortName || 'TEAM 2').trim();
  const leftCode = (team1?.shortName || leftName).slice(0, 5).toUpperCase();
  const rightCode = (team2?.shortName || rightName).slice(0, 5).toUpperCase();
  const cleanTournament = (tournamentName || 'STAR EVENT LIVE').trim();

  return (
    <LpScaledStage>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-10">
        <div className="relative w-full max-w-[1060px] flex flex-col items-center">
          {/* Top Stepped Purple Tournament Hood */}
          <div className="lp-anim-hood-drop relative z-30">
            <LpPurpleHood minWidth={420} height={48} fontSize={24}>
              {highlightNumbers(cleanTournament, '#FACC15', '#FFFFFF')}
            </LpPurpleHood>
          </div>

          {/* Center Composite Versus Body */}
          <div className="relative w-full flex items-center justify-center" style={{ height: 356 }}>
            {/* Sweeping White Outer Wing (Left) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute lp-anim-wing-l"
              style={{
                left: 6,
                top: 26,
                width: 118,
                height: 296,
                background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 65%, #CBD5E1 100%)',
                clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 46% 100%)',
                boxShadow: '0 14px 30px rgba(0,0,0,0.55)',
              }}
            />

            {/* Sweeping White Outer Wing (Right) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute lp-anim-wing-r"
              style={{
                right: 6,
                top: 26,
                width: 118,
                height: 296,
                background: 'linear-gradient(180deg, #FFFFFF 0%, #E2E8F0 65%, #CBD5E1 100%)',
                clipPath: 'polygon(0% 0%, 100% 0%, 54% 100%, 0% 100%)',
                boxShadow: '0 14px 30px rgba(0,0,0,0.55)',
              }}
            />

            {/* Wide Royal Blue Metallic Trapezoid Body */}
            <div
              className="relative w-[92%] h-full overflow-hidden flex items-stretch z-10"
              style={{
                background: LP_BLUE_PANEL,
                clipPath: 'polygon(0% 0%, 100% 0%, 91.5% 100%, 8.5% 100%)',
                boxShadow:
                  '0 22px 58px rgba(0,0,0,0.75), inset 0 0 60px rgba(56,189,248,0.18)',
              }}
            >
              {/* Glossy top sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-sky-300/85 to-transparent"
              />

              {/* Subtle cyan geometric circuit lines */}
              <svg
                viewBox="0 0 1000 356"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full opacity-55"
              >
                <path
                  d="M72 0 L146 318 H410 L446 218"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                  fill="none"
                />
                <path
                  d="M928 0 L854 318 H590 L554 128"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                  fill="none"
                />
                <path
                  d="M42 0 L118 338"
                  stroke="#0EA5E9"
                  strokeWidth="1.5"
                  fill="none"
                  opacity="0.55"
                />
                <path
                  d="M958 0 L882 338"
                  stroke="#0EA5E9"
                  strokeWidth="1.5"
                  fill="none"
                  opacity="0.55"
                />
              </svg>

              {/* Left Team Panel */}
              <div className="flex-1 min-w-0 flex flex-col items-center justify-center pl-16 pr-8 pt-4 pb-2 relative z-10 lp-anim-ms-team1">
                <LpGoldLogoMedallion src={team1?.logoUrl} alt={leftCode} />
                <div
                  className="mt-5 font-black uppercase text-white text-center line-clamp-2 max-w-[330px]"
                  style={{
                    fontSize: leftName.length > 22 ? 28 : leftName.length > 16 ? 32 : 36,
                    lineHeight: 1.24,
                    textShadow: '0 4px 16px rgba(0,0,0,0.65)',
                  }}
                >
                  {leftName}
                </div>
              </div>

              {/* Right Team Panel */}
              <div className="flex-1 min-w-0 flex flex-col items-center justify-center pl-8 pr-16 pt-4 pb-2 relative z-10 lp-anim-ms-team2">
                <LpGoldLogoMedallion src={team2?.logoUrl} alt={rightCode} />
                <div
                  className="mt-5 font-black uppercase text-white text-center line-clamp-2 max-w-[330px]"
                  style={{
                    fontSize: rightName.length > 22 ? 28 : rightName.length > 16 ? 32 : 36,
                    lineHeight: 1.24,
                    textShadow: '0 4px 16px rgba(0,0,0,0.65)',
                  }}
                >
                  {rightName}
                </div>
              </div>
            </div>

            {/* Left Slanted Orange-Gold Lightning Bolt (matches left \ trapezoid edge) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-20"
              style={{ left: 36, top: -6, width: 64, height: 372, transform: 'scaleX(-1) rotate(5deg)' }}
            >
              <LpBoltSvg
                uid={`${uid}-vl`}
                className="w-full h-full lp-anim-bolt-idle"
              />
            </div>

            {/* Right Slanted Orange-Gold Lightning Bolt (matches right / trapezoid edge) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-20"
              style={{ right: 36, top: -6, width: 64, height: 372, transform: 'rotate(5deg)' }}
            >
              <LpBoltSvg
                uid={`${uid}-vr`}
                className="w-full h-full lp-anim-bolt-idle"
              />
            </div>

            {/* Center Full-Height Electric Lightning Bolt Divider */}
            <LpBoltSvg
              uid={`${uid}-vc`}
              className="pointer-events-none absolute z-20 lp-anim-bolt-idle"
              style={{
                left: '50%',
                top: -4,
                width: 66,
                height: 368,
                marginLeft: -33,
              }}
            />

            {/* Center Slanted Hot-Pink / Magenta VS Badge */}
            <div className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
              <div
                className="lp-anim-need-punch flex items-center justify-center shadow-2xl"
                style={{
                  width: 124,
                  height: 82,
                  background: LP_PINK_BADGE,
                  clipPath: 'polygon(14% 0%, 100% 0%, 86% 100%, 0% 100%)',
                  boxShadow:
                    '0 12px 30px rgba(219,39,119,0.65), inset 0 2px 0 rgba(255,255,255,0.45)',
                }}
              >
                <span
                  className="font-black italic uppercase text-white tracking-wider"
                  style={{
                    fontSize: 48,
                    lineHeight: 1,
                    textShadow: '0 3px 10px rgba(0,0,0,0.45)',
                  }}
                >
                  VS
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Pearl-White Trapezoid Strip with Purple-Magenta Edge */}
          <div
            className="relative -mt-[2px] w-[86%] h-[34px] p-[2.5px] z-20 lp-anim-ms-footer"
            style={{
              background: 'linear-gradient(90deg, #9333EA 0%, #D946EF 50%, #9333EA 100%)',
              clipPath: 'polygon(0% 0%, 100% 0%, 98% 100%, 2% 100%)',
              boxShadow: '0 12px 32px rgba(0,0,0,0.65)',
            }}
          >
            <div
              className="w-full h-full"
              style={{
                background: LP_WHITE_WING,
                clipPath: 'polygon(0% 0%, 100% 0%, 98% 100%, 2% 100%)',
              }}
            />
          </div>
        </div>
      </div>
    </LpScaledStage>
  );
}

