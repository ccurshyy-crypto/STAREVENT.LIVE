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
  return (
    <div
      className="wcv-anim-slide-l fixed pointer-events-none select-none flex items-stretch shadow-2xl"
      style={{
        left: '3.2%',
        bottom: '13%',
        zIndex: 28,
        fontFamily: WCV_FONT,
        border: '2px solid rgba(255,255,255,0.6)',
        borderRadius: 2,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex items-center px-6 py-3"
        style={{
          background: 'linear-gradient(180deg, #272E3B 0%, #090C12 100%)',
          color: '#FFFFFF',
        }}
      >
        <span style={{ fontSize: 28, fontWeight: 900, letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
          {`TOURNAMENT ${kind}`}
        </span>
      </div>
      <div
        className="flex items-center justify-center px-6 py-3 min-w-[92px]"
        style={{
          background: 'linear-gradient(180deg, #FFF033 0%, #E5C808 100%)',
          color: '#0A0E17',
          borderLeft: '2px solid rgba(255,255,255,0.45)',
        }}
      >
        <span className="tabular-nums" style={{ fontSize: 34, fontWeight: 900, lineHeight: 1 }}>
          {total}
        </span>
      </div>
    </div>
  );
});

/* ============================================================================
 * 4. TOURNAMENT NAME FULL-WIDTH ROYAL BLUE RIBBON (video 00:59-01:09)
 * ============================================================================ */
export const Wc16x9TournamentNameBar = memo(function Wc16x9TournamentNameBar({
  tournamentName,
}: {
  tournamentName: string;
}) {
  return (
    <div
      className="wcv-anim-ribbon-wipe absolute inset-x-0 bottom-0 pointer-events-none select-none overflow-hidden flex items-center justify-center"
      style={{
        height: 66,
        background: 'linear-gradient(90deg, #030A4E 0%, #091BFF 36%, #0D2DFF 50%, #091BFF 64%, #030A4E 100%)',
        borderTop: '3px solid rgba(255,255,255,0.88)',
        borderBottom: '3px solid rgba(255,255,255,0.88)',
        boxShadow: '0 -6px 26px rgba(0,0,0,0.65)',
        fontFamily: WCV_FONT,
      }}
    >
      <div
        aria-hidden="true"
        className="wcv-anim-shimmer pointer-events-none absolute top-0 bottom-0 left-0 w-[260px]"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.34) 50%, transparent 100%)',
        }}
      />
      <span
        className="relative z-10 px-8 text-center uppercase"
        style={{
          fontSize: 32,
          fontWeight: 900,
          color: '#FFFFFF',
          letterSpacing: '0.04em',
          textShadow: '0 2px 10px rgba(0,0,0,0.65)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {(tournamentName || 'STAR EVENT LIVE').toUpperCase()}
      </span>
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
  return (
    <div
      className="wcv-anim-rise absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-none select-none flex items-stretch overflow-hidden shadow-2xl"
      style={{
        width: 'min(1380px, 92%)',
        height: 64,
        border: '2px solid rgba(255,255,255,0.52)',
        background: 'linear-gradient(180deg, #272E3B 0%, #090C12 100%)',
        fontFamily: WCV_FONT,
        zIndex: 30,
      }}
    >
      <div className="flex-1 min-w-0 flex items-center justify-center px-8">
        <span
          style={{
            fontSize: text.length > 52 ? 22 : 28,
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
              fontSize: 25,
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
  );
});
