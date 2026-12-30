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
const STRIP_W = 940;
const STRIP_H = 160;

function teamDisplayName(team?: Team, fallback = 'TEAM'): string {
  return (team?.name || team?.shortName || fallback).trim().toUpperCase();
}

function teamCode(team?: Team, fallback = 'T'): string {
  return (team?.shortName || team?.name || fallback).trim().toUpperCase().slice(0, 5);
}

/**
 * Exact Versus Strip matching the sleek Indigo-Violet / Gold / Smoky-Slate Wing theme (`wc-16x9-pro`).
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

  const headerParts = [
    tournamentName?.trim(),
    stageBadge?.trim(),
    matchLabel?.trim(),
  ].filter(Boolean);
  const headerLine = (headerParts.join(' · ') || 'STAR EVENT LIVE CRICKET').toUpperCase();
  const bottomVenue = (venueText?.trim() || `${t1Code} VS ${t2Code}`).toUpperCase();

  return (
    <div
      ref={hostRef}
      className="fixed bottom-0 inset-x-0 pointer-events-none select-none overflow-hidden flex justify-center"
      style={{
        height: (STRIP_H + 34) * scale,
        fontFamily: "'Montserrat', 'Inter', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          width: BASE_W,
          height: STRIP_H + 34,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom center',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          paddingBottom: 26,
        }}
      >
        <div
          style={{
            width: STRIP_W,
            height: STRIP_H,
            borderRadius: 12,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'stretch',
            boxShadow: '0 16px 42px rgba(4, 6, 36, 0.58)',
            background: '#1C016B',
          }}
        >
          {/* Left Smoky Purple-Slate Wing + Team 1 Logo / Flag */}
          <div
            style={{
              width: 132,
              flexShrink: 0,
              position: 'relative',
              background: 'linear-gradient(135deg, #4B456B 0%, #6E6792 48%, #474166 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 14,
              overflow: 'hidden',
            }}
          >
            {/* Subtle Swirl Pattern */}
            <svg
              width="132"
              height="160"
              viewBox="0 0 132 160"
              style={{ position: 'absolute', inset: 0, opacity: 0.24, pointerEvents: 'none' }}
              aria-hidden="true"
            >
              <path d="M-20 40 Q48 0 138 64" fill="none" stroke="#FFFFFF" strokeWidth="14" />
              <path d="M-10 116 Q56 154 140 94" fill="none" stroke="#D8B4FE" strokeWidth="10" />
            </svg>
            {showTeamLogo && team1?.logoUrl ? (
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: 96,
                  height: 70,
                  borderRadius: 6,
                  background: '#FFFFFF',
                  padding: 4,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                }}
              >
                <img
                  src={team1.logoUrl}
                  alt={t1Code}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
            ) : (
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: 82,
                  height: 82,
                  borderRadius: '50%',
                  background: '#05060A',
                  border: '2px solid rgba(255,255,255,0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  boxShadow: '0 6px 16px rgba(0,0,0,0.4)',
                }}
              >
                <img
                  src={STAR_EVENT_LIVE_LOGO}
                  alt={t1Code}
                  style={{ width: '88%', height: '88%', objectFit: 'contain' }}
                />
              </div>
            )}
          </div>

          {/* Center Royal-Indigo Versus Panel */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              position: 'relative',
              background: 'linear-gradient(180deg, #1E0275 0%, #190166 56%, #2C0385 100%)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              overflow: 'hidden',
            }}
          >
            {/* Subtle Magenta Glow Swoosh Bottom Right */}
            <svg
              width="676"
              height="60"
              viewBox="0 0 676 60"
              style={{ position: 'absolute', left: 0, bottom: 0, pointerEvents: 'none', opacity: 0.55 }}
              aria-hidden="true"
            >
              <path d="M120 56 Q390 22 680 42" fill="none" stroke="#E879F9" strokeWidth="2.5" />
              <path d="M240 60 Q460 32 680 56" fill="rgba(236, 72, 153, 0.28)" />
            </svg>

            {/* Top Gold Tournament / Stage / Match Label */}
            <div
              style={{
                padding: '14px 28px 2px',
                textAlign: 'center',
                position: 'relative',
                zIndex: 1,
              }}
            >
              <span
                style={{
                  fontSize: headerLine.length > 36 ? 20 : 23,
                  fontWeight: 800,
                  color: '#FFE600',
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: 'block',
                }}
              >
                {headerLine}
              </span>
            </div>

            {/* Middle Teams Row: TEAM 1 v TEAM 2 */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 32,
                padding: '0 28px',
                position: 'relative',
                zIndex: 1,
                color: '#FFFFFF',
              }}
            >
              <span
                style={{
                  fontSize: Math.max(t1Name.length, t2Name.length) > 14 ? 25 : 32,
                  fontWeight: 900,
                  letterSpacing: '0.02em',
                  textAlign: 'right',
                  flex: 1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {t1Name}
              </span>
              <span
                style={{
                  fontSize: 22,
                  fontWeight: 500,
                  opacity: 0.9,
                  textTransform: 'lowercase',
                  flexShrink: 0,
                }}
              >
                v
              </span>
              <span
                style={{
                  fontSize: Math.max(t1Name.length, t2Name.length) > 14 ? 25 : 32,
                  fontWeight: 900,
                  letterSpacing: '0.02em',
                  textAlign: 'left',
                  flex: 1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {t2Name}
              </span>
            </div>

            {/* Crisp Hairline Divider */}
            <div
              style={{
                height: 1,
                background: 'rgba(255, 255, 255, 0.28)',
                width: '100%',
                position: 'relative',
                zIndex: 1,
              }}
            />

            {/* Bottom Venue Row */}
            <div
              style={{
                padding: '9px 28px 12px',
                textAlign: 'center',
                position: 'relative',
                zIndex: 1,
              }}
            >
              <span
                style={{
                  fontSize: bottomVenue.length > 36 ? 19 : 22,
                  fontWeight: 700,
                  color: '#FFFFFF',
                  letterSpacing: '0.025em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  display: 'block',
                }}
              >
                {bottomVenue}
              </span>
            </div>
          </div>

          {/* Right Smoky Purple-Slate Wing + Team 2 Logo / Flag */}
          <div
            style={{
              width: 132,
              flexShrink: 0,
              position: 'relative',
              background: 'linear-gradient(225deg, #4B456B 0%, #6E6792 48%, #474166 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 14,
              overflow: 'hidden',
            }}
          >
            {/* Subtle Swirl Pattern */}
            <svg
              width="132"
              height="160"
              viewBox="0 0 132 160"
              style={{ position: 'absolute', inset: 0, opacity: 0.24, pointerEvents: 'none' }}
              aria-hidden="true"
            >
              <path d="M152 40 Q84 0 -6 64" fill="none" stroke="#FFFFFF" strokeWidth="14" />
              <path d="M142 116 Q76 154 -8 94" fill="none" stroke="#D8B4FE" strokeWidth="10" />
            </svg>
            {showTeamLogo && team2?.logoUrl ? (
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: 96,
                  height: 70,
                  borderRadius: 6,
                  background: '#FFFFFF',
                  padding: 4,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
                }}
              >
                <img
                  src={team2.logoUrl}
                  alt={t2Code}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
            ) : (
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: 82,
                  height: 82,
                  borderRadius: '50%',
                  background: '#05060A',
                  border: '2px solid rgba(255,255,255,0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  boxShadow: '0 6px 16px rgba(0,0,0,0.4)',
                }}
              >
                <img
                  src={STAR_EVENT_LIVE_LOGO}
                  alt={t2Code}
                  style={{ width: '88%', height: '88%', objectFit: 'contain' }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
