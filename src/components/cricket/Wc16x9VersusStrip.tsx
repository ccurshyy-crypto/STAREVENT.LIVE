import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { Team } from '../../types/cricketSuite';
import { STAR_EVENT_LIVE_LOGO } from './StarPulseThemePalette';

export interface Wc16x9VersusStripProps {
  team1?: Team;
  team2?: Team;
  tournamentName?: string;
  matchLabel?: string;
  venueText?: string;
  stageBadge?: string;
  showTeamLogo?: boolean;
}

const BASE_W = 1920;
const WCV_FONT =
  "'Roboto Condensed', 'Oswald', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif";

function teamDisplayName(team?: Team, fallback = 'TEAM'): string {
  return (team?.name || team?.shortName || fallback).trim().toUpperCase();
}

function teamCode(team?: Team, fallback = 'T'): string {
  return (team?.shortName || team?.name || fallback).trim().toUpperCase().slice(0, 5);
}

/**
 * Video-exact Versus / Versus With Logo Strip (`wc-16x9-pro`, video 00:24-00:29).
 * Split yellow/hot-pink upper panel + sleek dark chrome VS bar + circular VS medallion + bottom tournament/venue line.
 */
export const Wc16x9VersusStrip = memo(function Wc16x9VersusStrip({
  team1,
  team2,
  tournamentName,
  matchLabel,
  venueText,
  stageBadge,
  showTeamLogo = true,
}: Wc16x9VersusStripProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || BASE_W;
      setScale(Math.max(0.2, w / BASE_W));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const t1Name = teamDisplayName(team1, 'TEAM 1');
  const t2Name = teamDisplayName(team2, 'TEAM 2');
  const t1Code = teamCode(team1, 'T1');
  const t2Code = teamCode(team2, 'T2');
  const subParts = [tournamentName, stageBadge, matchLabel].filter(Boolean);
  const topLine = subParts.join(' · ') || 'STAR EVENT LIVE';
  const bottomLine = venueText ? `LIVE FROM ${venueText.toUpperCase()}` : '';

  const totalH = showTeamLogo ? 288 : 160;

  return (
    <div
      ref={hostRef}
      className="absolute inset-x-0 bottom-0 pointer-events-none select-none overflow-hidden"
      style={{
        height: totalH * scale,
        fontFamily: WCV_FONT,
      }}
    >
      <div
        style={{
          width: BASE_W,
          height: totalH,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
        }}
      >
        {showTeamLogo ? (
          <>
            {/* Upper Split Yellow / Hot-Pink Blocks with team logos */}
            <div
              className="wcv-anim-ribbon-wipe"
              style={{
                width: '100%',
                height: 162,
                display: 'flex',
                alignItems: 'stretch',
                overflow: 'hidden',
                boxShadow: '0 -10px 28px rgba(0,0,0,0.45)',
                borderTop: '3px solid rgba(255,255,255,0.72)',
              }}
            >
              {/* Left Yellow Wing */}
              <div
                className="flex-1 flex items-center justify-center relative wcv-anim-slide-l"
                style={{
                  background: 'linear-gradient(135deg, #FFF033 0%, #F5EC14 55%, #DFC808 100%)',
                }}
              >
                <div
                  className="flex items-center justify-center rounded-full bg-black/90 p-2.5 shadow-2xl"
                  style={{
                    width: 126,
                    height: 126,
                    border: '4px solid #FFFFFF',
                    boxShadow: '0 10px 28px rgba(0,0,0,0.48)',
                  }}
                >
                  <img
                    src={team1?.logoUrl || STAR_EVENT_LIVE_LOGO}
                    alt={t1Code}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain block"
                  />
                </div>
              </div>

              {/* Right Hot-Pink Wing */}
              <div
                className="flex-1 flex items-center justify-center relative wcv-anim-slide-r"
                style={{
                  background: 'linear-gradient(135deg, #F43F98 0%, #EC1582 55%, #B80A62 100%)',
                }}
              >
                <div
                  className="flex items-center justify-center rounded-full bg-black/90 p-2.5 shadow-2xl"
                  style={{
                    width: 126,
                    height: 126,
                    border: '4px solid #FFFFFF',
                    boxShadow: '0 10px 28px rgba(0,0,0,0.48)',
                  }}
                >
                  <img
                    src={team2?.logoUrl || STAR_EVENT_LIVE_LOGO}
                    alt={t2Code}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain block"
                  />
                </div>
              </div>
            </div>

            {/* Sleek Dark Chrome Versus Name Bar */}
            <div
              className="wcv-anim-rise relative flex items-center"
              style={{
                width: '100%',
                height: 68,
                background: 'linear-gradient(180deg, #2D3340 0%, #0D1017 48%, #040507 100%)',
                borderTop: '2px solid rgba(255,255,255,0.68)',
                borderBottom: '2px solid rgba(255,255,255,0.38)',
                boxShadow: '0 10px 24px rgba(0,0,0,0.75)',
                zIndex: 3,
              }}
            >
              <div className="flex-1 min-w-0 flex items-center justify-center px-14">
                <span
                  style={{
                    fontSize: t1Name.length > 22 ? 36 : 46,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {t1Name}
                </span>
              </div>

              {/* Center Circular White VS Medallion */}
              <div
                className="wcv-anim-card-zoom flex items-center justify-center shrink-0 rounded-full"
                style={{
                  width: 74,
                  height: 74,
                  background: 'radial-gradient(circle at 35% 30%, #FFFFFF 0%, #CBD5E1 100%)',
                  border: '4px solid #090C12',
                  boxShadow: '0 0 0 2px rgba(255,255,255,0.8), 0 6px 20px rgba(0,0,0,0.7)',
                  zIndex: 5,
                }}
              >
                <span style={{ fontSize: 30, fontWeight: 900, color: '#090C12', lineHeight: 1 }}>VS</span>
              </div>

              <div className="flex-1 min-w-0 flex items-center justify-center px-14">
                <span
                  style={{
                    fontSize: t2Name.length > 22 ? 36 : 46,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    letterSpacing: '0.03em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {t2Name}
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Top IPL Triple Accent Stripe */}
            <div
              className="wcv-anim-border-flow"
              style={{
                width: '100%',
                height: 6,
                backgroundImage:
                  'linear-gradient(90deg, #F5EC14 0%, #091BFF 35%, #FFFFFF 50%, #091BFF 65%, #EC1582 100%)',
                zIndex: 5,
              }}
            />
            {/* Sleek IPL Split Versus Banner (Yellow | Royal Blue VS | Hot Pink) */}
            <div
              className="wcv-anim-ribbon-wipe relative flex items-stretch"
              style={{
                width: '100%',
                height: 92,
                borderTop: '2px solid rgba(255,255,255,0.65)',
                borderBottom: '2px solid rgba(255,255,255,0.45)',
                boxShadow: '0 -8px 26px rgba(0,0,0,0.55)',
                zIndex: 3,
              }}
            >
              {/* Left Yellow Team Panel */}
              <div
                className="flex-1 min-w-0 flex items-center justify-center px-14 wcv-anim-slide-l"
                style={{
                  background: 'linear-gradient(135deg, #FFF033 0%, #F5EC14 60%, #DFC808 100%)',
                }}
              >
                <span
                  style={{
                    fontSize: t1Name.length > 24 ? 38 : t1Name.length > 18 ? 45 : 52,
                    fontWeight: 900,
                    color: '#0A0E17',
                    letterSpacing: '0.025em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    textShadow: '0 1px 0 rgba(255,255,255,0.45)',
                  }}
                >
                  {t1Name}
                </span>
              </div>

              {/* Center Royal Blue + Yellow Chrome VS Crest */}
              <div
                className="relative flex items-center justify-center shrink-0"
                style={{
                  width: 144,
                  background: 'linear-gradient(180deg, #1E40AF 0%, #091BFF 52%, #050E78 100%)',
                  borderLeft: '4px solid #FFFFFF',
                  borderRight: '4px solid #FFFFFF',
                  boxShadow: 'inset 0 2px 10px rgba(255,255,255,0.3)',
                  zIndex: 4,
                }}
              >
                <div
                  className="wcv-anim-card-zoom flex items-center justify-center rounded-full"
                  style={{
                    width: 68,
                    height: 68,
                    background: 'linear-gradient(180deg, #FFF033 0%, #F5EC14 100%)',
                    border: '3px solid #FFFFFF',
                    boxShadow: '0 6px 18px rgba(0,0,0,0.6)',
                  }}
                >
                  <span style={{ fontSize: 30, fontWeight: 900, color: '#090C12', lineHeight: 1 }}>
                    VS
                  </span>
                </div>
              </div>

              {/* Right Hot-Pink Team Panel */}
              <div
                className="flex-1 min-w-0 flex items-center justify-center px-14 wcv-anim-slide-r"
                style={{
                  background: 'linear-gradient(135deg, #F43F98 0%, #EC1582 60%, #B80A62 100%)',
                }}
              >
                <span
                  style={{
                    fontSize: t2Name.length > 24 ? 38 : t2Name.length > 18 ? 45 : 52,
                    fontWeight: 900,
                    color: '#FFFFFF',
                    letterSpacing: '0.025em',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    textShadow: '0 2px 10px rgba(0,0,0,0.42)',
                  }}
                >
                  {t2Name}
                </span>
              </div>
            </div>
          </>
        )}

        {/* Bottom Tournament & Venue Strip */}
        <div
          className="wcv-anim-rise flex flex-col items-center justify-center px-10"
          style={{
            width: '100%',
            height: showTeamLogo ? 58 : 62,
            background: showTeamLogo
              ? 'linear-gradient(180deg, #161A22 0%, #05070B 100%)'
              : 'linear-gradient(180deg, #1D2433 0%, #07090F 100%)',
            borderBottom: '2px solid rgba(255,255,255,0.38)',
          }}
        >
          <span
            style={{
              fontSize: topLine.length > 42 ? 26 : 30,
              fontWeight: 800,
              color: '#FFFFFF',
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '92%',
              lineHeight: 1.15,
            }}
          >
            {topLine}
          </span>
          {bottomLine && (
            <span
              style={{
                fontSize: 17,
                fontWeight: 800,
                color: '#FFE800',
                letterSpacing: '0.05em',
                whiteSpace: 'nowrap',
                lineHeight: 1.15,
                marginTop: 1,
              }}
            >
              {bottomLine}
            </span>
          )}
        </div>
      </div>
    </div>
  );
});
