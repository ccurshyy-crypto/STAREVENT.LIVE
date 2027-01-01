import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { Team } from '../../types/cricketSuite';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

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

/* ============================================================================
 * 1. NEED GRAPHIC CARD (video 00:19-00:23)
 *    Frosted metallic silver wings + spinning radar ring emblem + blue/yellow TO WIN ribbon
 * ============================================================================ */
export const Wc16x9NeedCardOverlay = memo(function Wc16x9NeedCardOverlay({
  needRuns,
  needBalls,
  teamLogo,
}: {
  needRuns: number;
  needBalls: number;
  teamLogo?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-center justify-center overflow-hidden"
    >
      <div
        className="relative shrink-0 flex items-center justify-center"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: WCV_FONT,
        }}
      >
        <div
          className="flex items-center justify-center shrink-0"
          style={{
            transform: 'scale(0.68)',
            transformOrigin: 'center center',
          }}
        >
          <div className="relative flex items-center justify-center" style={{ width: 1240, height: 540 }}>
          {/* Left Frosted Silver Wing: NEED {runs} RUNS */}
          <div
            className="wcv-anim-slide-l flex flex-col items-center justify-center relative"
            style={{
              width: 390,
              height: 332,
              marginRight: -92,
              paddingRight: 76,
              background:
                'linear-gradient(155deg, rgba(226,232,240,0.88) 0%, rgba(100,116,139,0.58) 52%, rgba(30,41,59,0.86) 100%)',
              borderRadius: '34px 0 0 34px',
              border: '3px solid rgba(255,255,255,0.72)',
              boxShadow: '0 22px 54px rgba(0,0,0,0.78), inset 0 2px 12px rgba(255,255,255,0.5)',
            }}
          >
            <span
              style={{
                fontSize: 38,
                fontWeight: 900,
                color: '#FFFFFF',
                letterSpacing: '0.06em',
                textShadow: '0 3px 10px rgba(0,0,0,0.75)',
              }}
            >
              NEED
            </span>
            <span
              className="tabular-nums"
              style={{
                fontSize: 138,
                fontWeight: 900,
                color: '#FFFFFF',
                lineHeight: 0.94,
                textShadow: '0 6px 24px rgba(0,0,0,0.68)',
              }}
            >
              {Math.max(0, needRuns)}
            </span>
            <span
              style={{
                fontSize: 34,
                fontWeight: 900,
                color: '#FFE800',
                letterSpacing: '0.06em',
                textShadow: '0 2px 10px rgba(0,0,0,0.85)',
              }}
            >
              RUNS
            </span>
          </div>

          {/* Center Rotating Radar Medallion */}
          <div
            className="wcv-anim-card-zoom relative flex items-center justify-center z-20 shrink-0 rounded-full"
            style={{
              width: 440,
              height: 440,
              background:
                'radial-gradient(circle, #0F172A 0%, #050811 58%, rgba(255,255,255,0.18) 100%)',
              border: '6px solid rgba(255,255,255,0.85)',
              boxShadow: '0 0 0 10px rgba(15,23,42,0.75), 0 24px 64px rgba(0,0,0,0.88)',
            }}
          >
            {/* Spinning outer radar arcs */}
            <svg
              viewBox="0 0 440 440"
              aria-hidden="true"
              className="wcv-anim-radar pointer-events-none absolute inset-0 w-full h-full"
            >
              <circle
                cx="220"
                cy="220"
                r="194"
                fill="none"
                stroke="#FFE800"
                strokeWidth="5"
                strokeDasharray="190 120 80 140"
                strokeLinecap="round"
              />
              <circle
                cx="220"
                cy="220"
                r="168"
                fill="none"
                stroke="rgba(255,255,255,0.68)"
                strokeWidth="3"
                strokeDasharray="120 90 40 70"
              />
            </svg>
            <svg
              viewBox="0 0 440 440"
              aria-hidden="true"
              className="wcv-anim-radar-rev pointer-events-none absolute inset-0 w-full h-full"
            >
              <circle
                cx="220"
                cy="220"
                r="146"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="3.5"
                strokeDasharray="88 110"
              />
            </svg>

            {/* Inner Emblem / Team Logo */}
            <div
              className="relative z-10 flex items-center justify-center rounded-full bg-black/95 p-6 shadow-inner"
              style={{
                width: 248,
                height: 248,
                border: '4px solid rgba(255,255,255,0.7)',
              }}
            >
              <img
                src={teamLogo || STAR_EVENT_LIVE_LOGO}
                alt="Team"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain block"
              />
            </div>

            {/* Bottom Slanted Royal-Blue + Yellow TO WIN Ribbon */}
            <div
              className="wcv-anim-ribbon-wipe absolute z-30 flex items-center justify-center shadow-2xl"
              style={{
                bottom: -16,
                width: 452,
                height: 76,
                background: 'linear-gradient(180deg, #1E40AF 0%, #091BFF 65%, #040B78 100%)',
                borderTop: '5px solid #FFE800',
                borderBottom: '5px solid #FFE800',
                clipPath: 'polygon(6% 0%, 100% 0%, 94% 100%, 0% 100%)',
              }}
            >
              <span
                style={{
                  fontSize: 48,
                  fontWeight: 900,
                  fontStyle: 'italic',
                  color: '#FFE800',
                  letterSpacing: '0.07em',
                  textShadow: '0 3px 12px rgba(0,0,0,0.65)',
                }}
              >
                TO WIN
              </span>
            </div>
          </div>

          {/* Right Frosted Silver Wing: FROM {balls} BALLS */}
          <div
            className="wcv-anim-slide-r flex flex-col items-center justify-center relative"
            style={{
              width: 390,
              height: 332,
              marginLeft: -92,
              paddingLeft: 76,
              background:
                'linear-gradient(205deg, rgba(226,232,240,0.88) 0%, rgba(100,116,139,0.58) 52%, rgba(30,41,59,0.86) 100%)',
              borderRadius: '0 34px 34px 0',
              border: '3px solid rgba(255,255,255,0.72)',
              boxShadow: '0 22px 54px rgba(0,0,0,0.78), inset 0 2px 12px rgba(255,255,255,0.5)',
            }}
          >
            <span
              style={{
                fontSize: 38,
                fontWeight: 900,
                color: '#FFFFFF',
                letterSpacing: '0.06em',
                textShadow: '0 3px 10px rgba(0,0,0,0.75)',
              }}
            >
              FROM
            </span>
            <span
              className="tabular-nums"
              style={{
                fontSize: 138,
                fontWeight: 900,
                color: '#FFFFFF',
                lineHeight: 0.94,
                textShadow: '0 6px 24px rgba(0,0,0,0.68)',
              }}
            >
              {Math.max(0, needBalls)}
            </span>
            <span
              style={{
                fontSize: 34,
                fontWeight: 900,
                color: '#FFE800',
                letterSpacing: '0.06em',
                textShadow: '0 2px 10px rgba(0,0,0,0.85)',
              }}
            >
              BALLS
            </span>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 2. CURRENT PARTNERSHIP FULL CARD (video 00:30-00:33)
 * ============================================================================ */
function BatterAvatar({ photoUrl, name }: { photoUrl?: string; name: string }) {
  const initial = (name || 'P').trim().charAt(0).toUpperCase();
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className="object-cover object-top rounded-full shadow-2xl"
        style={{
          width: 240,
          height: 240,
          border: '6px solid #0B0F19',
          background: '#0F172A',
        }}
      />
    );
  }
  return (
    <div
      className="rounded-full flex flex-col items-center justify-center shadow-2xl"
      style={{
        width: 230,
        height: 230,
        background: 'radial-gradient(circle at 35% 28%, #2D3748 0%, #090C14 82%)',
        border: '6px solid rgba(255,255,255,0.82)',
      }}
    >
      <span style={{ fontSize: 102, fontWeight: 900, color: '#FFE800', lineHeight: 1 }}>
        {initial}
      </span>
    </div>
  );
}

export const Wc16x9PartnershipCardOverlay = memo(function Wc16x9PartnershipCardOverlay({
  partnershipRuns,
  partnershipBalls,
  batter1Name,
  batter1Runs,
  batter1Balls,
  batter1Photo,
  batter2Name,
  batter2Runs,
  batter2Balls,
  batter2Photo,
  team,
}: {
  partnershipRuns: number;
  partnershipBalls: number;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter1Photo?: string;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  batter2Photo?: string;
  team?: Team;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-center justify-center overflow-hidden"
    >
      <div
        className="relative shrink-0 flex flex-col items-center justify-center"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
          fontFamily: WCV_FONT,
          background:
            'radial-gradient(ellipse at 50% 48%, rgba(245,236,20,0.82) 0%, rgba(180,155,10,0.5) 38%, rgba(0,0,0,0.86) 80%)',
        }}
      >
        {/* Top Slanted Black PARTNERSHIP Pill */}
        <div
          className="wcv-anim-flip-x px-12 py-2.5 shadow-2xl mb-4"
          style={{
            background: '#05070C',
            border: '2px solid rgba(255,255,255,0.45)',
            transform: 'skewX(-12deg)',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              transform: 'skewX(12deg)',
              fontSize: 34,
              fontWeight: 900,
              color: '#FFFFFF',
              letterSpacing: '0.08em',
            }}
          >
            PARTNERSHIP
          </span>
        </div>

        {/* Center Row: Avatar 1 | Big Partnership Runs + Balls | Avatar 2 */}
        <div className="flex items-center justify-center gap-24 mb-2">
          <div className="wcv-anim-slide-l">
            <BatterAvatar photoUrl={batter1Photo || team?.logoUrl} name={batter1Name} />
          </div>

          <div className="wcv-anim-card-zoom flex flex-col items-center justify-center">
            <span
              className="tabular-nums"
              style={{
                fontSize: 224,
                fontWeight: 900,
                color: '#FFFFFF',
                lineHeight: 0.88,
                textShadow: '0 10px 30px rgba(0,0,0,0.65)',
              }}
            >
              {partnershipRuns}
            </span>
            <span
              className="tabular-nums mt-2"
              style={{
                fontSize: 52,
                fontWeight: 900,
                color: '#0A0E17',
                letterSpacing: '0.04em',
              }}
            >
              {`${partnershipBalls} BALLS`}
            </span>
          </div>

          <div className="wcv-anim-slide-r">
            <BatterAvatar photoUrl={batter2Photo || team?.logoUrl} name={batter2Name} />
          </div>
        </div>

        {/* Full Black Horizontal Batter Names Bar */}
        <div
          className="wcv-anim-ribbon-wipe flex items-center justify-between px-16 shadow-2xl"
          style={{
            width: 1480,
            height: 92,
            background: 'linear-gradient(180deg, #272E3B 0%, #090C12 52%, #000000 100%)',
            borderTop: '3px solid rgba(255,255,255,0.55)',
            borderBottom: '3px solid rgba(255,255,255,0.35)',
          }}
        >
          <span
            style={{
              fontSize: 40,
              fontWeight: 900,
              color: '#FFFFFF',
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
            }}
          >
            {`${batter1Name}  ${batter1Runs} (${batter1Balls})`}
          </span>
          <span
            style={{
              fontSize: 40,
              fontWeight: 900,
              color: '#FFFFFF',
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
            }}
          >
            {`${batter2Name}  ${batter2Runs} (${batter2Balls})`}
          </span>
        </div>

        {/* Bottom Contribution Bar (Yellow | Silver | Yellow) */}
        <div
          className="wcv-anim-rise flex items-stretch shadow-2xl -mt-1"
          style={{
            width: 1080,
            height: 70,
            transform: 'skewX(-12deg)',
            overflow: 'hidden',
            border: '2px solid rgba(0,0,0,0.6)',
          }}
        >
          <div
            className="flex-1 flex items-center justify-center"
            style={{ background: '#F5EC14', color: '#0A0E17' }}
          >
            <span
              className="tabular-nums"
              style={{ transform: 'skewX(12deg)', fontSize: 38, fontWeight: 900 }}
            >
              {`${batter1Runs} (${batter1Balls})`}
            </span>
          </div>
          <div
            className="w-[300px] flex items-center justify-center"
            style={{
              background: 'linear-gradient(180deg, #F8FAFC 0%, #CBD5E1 100%)',
              color: '#0A0E17',
            }}
          >
            <span
              style={{
                transform: 'skewX(12deg)',
                fontSize: 28,
                fontWeight: 900,
                letterSpacing: '0.06em',
              }}
            >
              CONTRIBUTION
            </span>
          </div>
          <div
            className="flex-1 flex items-center justify-center"
            style={{ background: '#F5EC14', color: '#0A0E17' }}
          >
            <span
              className="tabular-nums"
              style={{ transform: 'skewX(12deg)', fontSize: 38, fontWeight: 900 }}
            >
              {`${batter2Runs} (${batter2Balls})`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 3. TOURNAMENT SIXES / FOURS LEFT-DOCKED BADGE (video 00:53-00:58)
 * ============================================================================ */
export const Wc16x9TournamentBoundaryBadge = memo(function Wc16x9TournamentBoundaryBadge({
  kind,
  total,
}: {
  kind: 'SIXES' | 'FOURS';
  total: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const scale = useStageScale(ref);

  return (
    <div
      ref={ref}
      className="absolute inset-0 pointer-events-none select-none flex items-end justify-start overflow-hidden"
      style={{ zIndex: 28 }}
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
          className="wcv-anim-slide-l absolute flex items-stretch shadow-2xl"
          style={{
            left: 34,
            bottom: 34,
            border: '2px solid rgba(255,255,255,0.68)',
            borderRadius: 2,
            overflow: 'hidden',
            boxShadow: '0 10px 28px rgba(0,0,0,0.72)',
          }}
        >
          <div
            className="flex items-center px-5 py-2.5"
            style={{
              background: 'linear-gradient(180deg, #272E3B 0%, #090C12 100%)',
              color: '#FFFFFF',
            }}
          >
            <span style={{ fontSize: 24, fontWeight: 900, letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
              {`TOURNAMENT ${kind}`}
            </span>
          </div>
          <div
            className="flex items-center justify-center px-5 py-2.5 min-w-[76px]"
            style={{
              background: 'linear-gradient(180deg, #FFF033 0%, #E5C808 100%)',
              color: '#0A0E17',
              borderLeft: '2px solid rgba(255,255,255,0.5)',
            }}
          >
            <span className="tabular-nums" style={{ fontSize: 30, fontWeight: 900, lineHeight: 1 }}>
              {total}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 4. TOURNAMENT NAME CURVED-ARC STADIUM FRAME (IPL theme colors, name only)
 * ============================================================================ */
export const Wc16x9TournamentNameBar = memo(function Wc16x9TournamentNameBar({
  tournamentName,
}: {
  tournamentName: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      setScale(Math.max(0.15, w / STAGE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const BAR_H = 112;
  const cleanName = (tournamentName || 'TOURNAMENT').trim().toUpperCase();
  const len = cleanName.length;
  const fontSize =
    len > 44 ? 28 : len > 36 ? 33 : len > 28 ? 38 : len > 20 ? 44 : 50;

  return (
    <div
      ref={hostRef}
      className="w-full absolute inset-x-0 bottom-0 pointer-events-none select-none overflow-hidden"
      style={{ height: BAR_H * scale, fontFamily: WCV_FONT }}
    >
      <div
        style={{
          width: STAGE_W,
          height: BAR_H,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          position: 'relative',
        }}
      >
        <div
          className="wcv-anim-ribbon-wipe"
          style={{
            width: '100%',
            height: '100%',
            position: 'relative',
            overflow: 'hidden',
            background:
              'linear-gradient(90deg, #180312 0%, #520636 6%, #040942 17%, #091BFF 50%, #040942 83%, #520636 94%, #180312 100%)',
            boxShadow: '0 -8px 28px rgba(0, 0, 0, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
        {/* Top animated IPL specular border line */}
        <div
          aria-hidden="true"
          className="wcv-anim-border-flow pointer-events-none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 3,
            zIndex: 6,
            backgroundImage:
              'linear-gradient(90deg, #EC1582 0%, #FFFFFF 22%, #091BFF 42%, #F5EC14 64%, #FFFFFF 82%, #EC1582 100%)',
          }}
        />

        {/* Subtle radial inner depth glow */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(ellipse 68% 120% at 50% 50%, rgba(9,27,255,0.45) 0%, rgba(0,0,0,0.42) 100%)',
            pointerEvents: 'none',
          }}
        />

        {/* Subtle periodic glossy sheen sweep across frame */}
        <div
          aria-hidden="true"
          className="wcv-anim-bar-sheen pointer-events-none"
          style={{
            position: 'absolute',
            top: -16,
            bottom: -16,
            left: 0,
            width: 240,
            zIndex: 5,
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.22) 50%, transparent 100%)',
          }}
        />

        {/* Reference-matched Curved Crescent Arcs + Rounded Metallic Stadium Pill SVG */}
        <svg
          viewBox="0 0 1920 112"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full"
          style={{ zIndex: 3 }}
        >
          <defs>
            {/* Inner stadium pill metallic border (Hot Pink / Chrome specular -> Electric Yellow) */}
            <linearGradient id="wcvTourPillStroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#EC1582" stopOpacity="0.95" />
              <stop offset="12%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="28%" stopColor="#94A3B8" stopOpacity="0.65" />
              <stop offset="46%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="68%" stopColor="#F5EC14" stopOpacity="0.9" />
              <stop offset="86%" stopColor="#FFE800" stopOpacity="1" />
              <stop offset="100%" stopColor="#F5EC14" stopOpacity="0.95" />
            </linearGradient>

            {/* Inner dark blue/chrome stadium pill fill */}
            <linearGradient id="wcvTourPillFill" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#05081A" stopOpacity="0.92" />
              <stop offset="48%" stopColor="#07125E" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#040716" stopOpacity="0.94" />
            </linearGradient>

            {/* Sweeping crescent arc gradient (bright IPL Yellow) */}
            <linearGradient id="wcvTourArcYellow" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFF75C" />
              <stop offset="50%" stopColor="#F5EC14" />
              <stop offset="100%" stopColor="#D99B00" />
            </linearGradient>

            <filter id="wcvTourArcGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Left triple sweeping crescent arcs (mirrors reference PNG) */}
          <g className="wcv-anim-glow-pulse" filter="url(#wcvTourArcGlow)">
            <path
              d="M222 10 C172 34, 172 78, 222 102 C188 78, 188 34, 222 10 Z"
              fill="url(#wcvTourArcYellow)"
            />
            <path
              d="M204 14 C162 38, 162 74, 204 98 C178 74, 178 38, 204 14 Z"
              fill="url(#wcvTourArcYellow)"
              opacity="0.9"
            />
            <path
              d="M186 20 C152 42, 152 70, 186 92 C166 70, 166 42, 186 20 Z"
              fill="#EC1582"
              opacity="0.95"
            />
          </g>

          {/* Right triple sweeping crescent arcs (mirrored cleanly) */}
          <g className="wcv-anim-glow-pulse" filter="url(#wcvTourArcGlow)">
            <path
              d="M1698 10 C1748 34, 1748 78, 1698 102 C1732 78, 1732 34, 1698 10 Z"
              fill="url(#wcvTourArcYellow)"
            />
            <path
              d="M1716 14 C1758 38, 1758 74, 1716 98 C1742 74, 1742 38, 1716 14 Z"
              fill="url(#wcvTourArcYellow)"
              opacity="0.9"
            />
            <path
              d="M1734 20 C1768 42, 1768 70, 1734 92 C1754 70, 1754 42, 1734 20 Z"
              fill="#EC1582"
              opacity="0.95"
            />
          </g>

          {/* Rounded stadium-pill inner frame fill + double chrome/yellow rim */}
          <rect
            x="224"
            y="14"
            width="1472"
            height="84"
            rx="24"
            ry="24"
            fill="url(#wcvTourPillFill)"
            stroke="url(#wcvTourPillStroke)"
            strokeWidth="3.2"
          />
          {/* Subtle inner specular rim */}
          <rect
            x="228"
            y="18"
            width="1464"
            height="76"
            rx="21"
            ry="21"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
          />
        </svg>

        {/* Bottom crisp accent line */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: 2,
            background:
              'linear-gradient(90deg, #EC1582 0%, rgba(255,255,255,0.75) 50%, #F5EC14 100%)',
            zIndex: 6,
          }}
        />

        {/* Tournament Name ONLY — centered cleanly inside the stadium pill */}
        <div
          className="relative flex items-center justify-center overflow-hidden"
          style={{
            width: 1410,
            height: 76,
            padding: '0 32px',
            zIndex: 4,
          }}
        >
          <span
            className="wcv-anim-slot text-center uppercase"
            style={{
              fontSize,
              fontWeight: 900,
              color: '#FFFFFF',
              letterSpacing: len > 32 ? '0.03em' : '0.055em',
              lineHeight: 1.08,
              textShadow: '0 3px 14px rgba(0,0,0,0.85), 0 0 18px rgba(9,27,255,0.55)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '100%',
            }}
          >
            {cleanName}
          </span>
        </div>
        </div>
      </div>
    </div>
  );
});

/* ============================================================================
 * 5. CUSTOM MSG / HIGHLIGHTS / TITLE BOTTOM TICKER (video 02:35-02:44)
 * ============================================================================ */
export const Wc16x9BottomTickerBar = memo(function Wc16x9BottomTickerBar({
  text,
  badgeLabel,
}: {
  text: string;
  badgeLabel: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || STAGE_W;
      setScale(Math.max(0.15, w / STAGE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const BAR_H = 88;
  return (
    <div
      ref={hostRef}
      className="w-full absolute inset-x-0 bottom-0 pointer-events-none select-none overflow-hidden"
      style={{ height: BAR_H * scale, zIndex: 30, fontFamily: WCV_FONT }}
    >
      <div
        style={{
          width: STAGE_W,
          height: BAR_H,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
        }}
      >
        <div
          className="wcv-anim-rise flex items-stretch overflow-hidden shadow-2xl"
          style={{
            width: 1520,
            height: 68,
            border: '2px solid rgba(255,255,255,0.58)',
            background: 'linear-gradient(180deg, #272E3B 0%, #090C12 100%)',
          }}
        >
          <div className="flex-1 min-w-0 flex items-center justify-center px-8">
            <span
              style={{
                fontSize: text.length > 52 ? 24 : 30,
                fontWeight: 800,
                color: '#FFFFFF',
                letterSpacing: '0.03em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {text}
            </span>
          </div>
          {badgeLabel && (
            <div
              className="shrink-0 flex items-center justify-center px-8"
              style={{
                background: 'linear-gradient(180deg, #FFF033 0%, #E5C808 100%)',
                color: '#0A0E17',
                borderLeft: '2px solid rgba(255,255,255,0.55)',
              }}
            >
              <span
                style={{
                  fontSize: 26,
                  fontWeight: 900,
                  letterSpacing: '0.05em',
                  whiteSpace: 'nowrap',
                  textTransform: 'uppercase',
                }}
              >
                {badgeLabel}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
