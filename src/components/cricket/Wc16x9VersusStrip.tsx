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

  return (
    <div
      ref={hostRef}
      className="absolute inset-x-0 bottom-0 pointer-events-none select-none overflow-hidden"
      style={{
        height: (showTeamLogo ? 360 : 280) * scale,
        fontFamily: WCV_FONT,
      }}
    >
      <div
        style={{
          width: BASE_W,
          height: showTeamLogo ? 360 : 280,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom left',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
        }}
      >
        {/* Upper Split Yellow / Hot-Pink Blocks (shows big team logos in Versus With Logo) */}
        <div
          className="wcv-anim-ribbon-wipe"
          style={{
            width: '100%',
            height: showTeamLogo ? 224 : 148,
            display: 'flex',
            alignItems: 'stretch',
            overflow: 'hidden',
            boxShadow: '0 -10px 30px rgba(0,0,0,0.45)',
            borderTop: '2px solid rgba(255,255,255,0.55)',
          }}
        >
          {/* Left Yellow Wing */}
          <div
            className="flex-1 flex items-center justify-center relative wcv-anim-slide-l"
            style={{
              background: 'linear-gradient(135deg, #FFF033 0%, #F5EC14 55%, #DFC808 100%)',
            }}
          >
            {showTeamLogo && (
              <div
                className="flex items-center justify-center rounded-full bg-black/90 p-3 shadow-2xl"
                style={{
                  width: 164,
                  height: 164,
                  border: '5px solid #FFFFFF',
                  boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
                }}
              >
                <img
                  src={team1?.logoUrl || STAR_EVENT_LIVE_LOGO}
                  alt={t1Code}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain block"
                />
              </div>
            )}
          </div>

          {/* Right Hot-Pink Wing */}
          <div
            className="flex-1 flex items-center justify-center relative wcv-anim-slide-r"
            style={{
              background: 'linear-gradient(135deg, #F43F98 0%, #EC1582 55%, #B80A62 100%)',
            }}
          >
            {showTeamLogo && (
              <div
                className="flex items-center justify-center rounded-full bg-black/90 p-3 shadow-2xl"
                style={{
                  width: 164,
                  height: 164,
                  border: '5px solid #FFFFFF',
                  boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
                }}
              >
                <img
                  src={team2?.logoUrl || STAR_EVENT_LIVE_LOGO}
                  alt={t2Code}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain block"
                />
              </div>
            )}
          </div>
        </div>

        {/* Sleek Dark Chrome Versus Name Bar */}
        <div
          className="wcv-anim-rise relative flex items-center"
          style={{
            width: '100%',
            height: 76,
            background: 'linear-gradient(180deg, #2D3340 0%, #0D1017 48%, #040507 100%)',
            borderTop: '2px solid rgba(255,255,255,0.65)',
            borderBottom: '2px solid rgba(255,255,255,0.35)',
            boxShadow: '0 10px 28px rgba(0,0,0,0.8)',
          }}
        >
          <div className="flex-1 min-w-0 flex items-center justify-center px-16">
            <span
              style={{
                fontSize: t1Name.length > 20 ? 32 : 40,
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
              width: 82,
              height: 82,
              background: 'radial-gradient(circle at 35% 30%, #FFFFFF 0%, #CBD5E1 100%)',
              border: '4px solid #090C12',
              boxShadow: '0 0 0 2px rgba(255,255,255,0.75), 0 8px 24px rgba(0,0,0,0.7)',
              zIndex: 4,
            }}
          >
            <span style={{ fontSize: 34, fontWeight: 900, color: '#090C12', lineHeight: 1 }}>VS</span>
          </div>

          <div className="flex-1 min-w-0 flex items-center justify-center px-16">
            <span
              style={{
                fontSize: t2Name.length > 20 ? 32 : 40,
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

        {/* Bottom Tournament & Venue Strip */}
        <div
          className="wcv-anim-rise flex flex-col items-center justify-center px-10"
          style={{
            width: '100%',
            height: 60,
            background: 'linear-gradient(180deg, #161A22 0%, #05070B 100%)',
            borderBottom: '2px solid rgba(255,255,255,0.28)',
          }}
        >
          <span
            style={{
              fontSize: topLine.length > 42 ? 22 : 26,
              fontWeight: 800,
              color: '#FFFFFF',
              letterSpacing: '0.03em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '92%',
            }}
          >
            {topLine}
          </span>
          {bottomLine && (
            <span
              style={{
                fontSize: 17,
                fontWeight: 700,
                color: '#FFE800',
                letterSpacing: '0.05em',
                whiteSpace: 'nowrap',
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
