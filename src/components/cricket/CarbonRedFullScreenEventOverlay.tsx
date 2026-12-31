import { memo, useMemo } from 'react';
import type { TransitionOverlayType } from '../../types/cricketSuite';

interface CarbonRedFullScreenEventOverlayProps {
  eventId: number;
  type: TransitionOverlayType | string;
}

interface FullScreenEventStyle {
  headline: string;
  isGiantDigit: boolean;
  subtitle?: string;
  rayOuterColor: string;
  rayInnerColor: string;
  backdropGradient: string;
  headlineColor: string;
  headlineStroke: string;
  accentColor: string;
}

function resolveFullScreenStyle(type: string): FullScreenEventStyle {
  const norm = String(type || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (norm === 'SIX' || norm === '6') {
    return {
      headline: '6',
      isGiantDigit: true,
      subtitle: 'MAXIMUM SIX',
      rayOuterColor: '#E5E7EB',
      rayInnerColor: '#D4A773',
      backdropGradient:
        'radial-gradient(circle at center, rgba(255,255,255,0.92) 0%, rgba(212,212,216,0.82) 38%, rgba(24,24,27,0.45) 70%, rgba(0,0,0,0) 100%)',
      headlineColor: '#09090B',
      headlineStroke: '#F8FAFC',
      accentColor: '#C7965D',
    };
  }

  if (norm === 'FOUR' || norm === '4') {
    return {
      headline: '4',
      isGiantDigit: true,
      subtitle: 'BOUNDARY FOUR',
      rayOuterColor: '#F4F4F5',
      rayInnerColor: '#C7965D',
      backdropGradient:
        'radial-gradient(circle at center, rgba(255,255,255,0.92) 0%, rgba(212,212,216,0.8) 38%, rgba(24,24,27,0.42) 70%, rgba(0,0,0,0) 100%)',
      headlineColor: '#09090B',
      headlineStroke: '#FFFFFF',
      accentColor: '#C7965D',
    };
  }

  if (norm === 'WICKET' || norm === 'W' || norm === 'OUT') {
    return {
      headline: 'WICKET',
      isGiantDigit: false,
      rayOuterColor: '#F4F4F5',
      rayInnerColor: '#EF4444',
      backdropGradient:
        'radial-gradient(circle at center, rgba(255,255,255,0.9) 0%, rgba(228,228,231,0.78) 40%, rgba(127,29,29,0.42) 72%, rgba(0,0,0,0) 100%)',
      headlineColor: '#09090B',
      headlineStroke: '#FFFFFF',
      accentColor: '#DC2626',
    };
  }

  if (norm === 'NOBALL' || norm === 'NB') {
    return {
      headline: 'NO BALL',
      isGiantDigit: false,
      subtitle: 'FREE HIT NEXT',
      rayOuterColor: '#F4F4F5',
      rayInnerColor: '#F97316',
      backdropGradient:
        'radial-gradient(circle at center, rgba(255,255,255,0.9) 0%, rgba(212,212,216,0.76) 40%, rgba(24,24,27,0.42) 72%, rgba(0,0,0,0) 100%)',
      headlineColor: '#09090B',
      headlineStroke: '#FFFFFF',
      accentColor: '#EA580C',
    };
  }

  if (norm === 'WIDE' || norm === 'WD' || norm === 'WIDEBALL') {
    return {
      headline: 'WIDE',
      isGiantDigit: false,
      subtitle: 'EXTRA RUN',
      rayOuterColor: '#F4F4F5',
      rayInnerColor: '#22C55E',
      backdropGradient:
        'radial-gradient(circle at center, rgba(255,255,255,0.9) 0%, rgba(212,212,216,0.76) 40%, rgba(24,24,27,0.42) 72%, rgba(0,0,0,0) 100%)',
      headlineColor: '#09090B',
      headlineStroke: '#FFFFFF',
      accentColor: '#16A34A',
    };
  }

  if (norm === 'FREEHIT') {
    return {
      headline: 'FREE HIT',
      isGiantDigit: false,
      rayOuterColor: '#F4F4F5',
      rayInnerColor: '#EF4444',
      backdropGradient:
        'radial-gradient(circle at center, rgba(255,255,255,0.9) 0%, rgba(212,212,216,0.76) 40%, rgba(24,24,27,0.42) 72%, rgba(0,0,0,0) 100%)',
      headlineColor: '#09090B',
      headlineStroke: '#FFFFFF',
      accentColor: '#DC2626',
    };
  }

  return {
    headline: String(type || 'LIVE').replace(/!+/g, '').trim().toUpperCase(),
    isGiantDigit: false,
    rayOuterColor: '#F4F4F5',
    rayInnerColor: '#A1A1AA',
    backdropGradient:
      'radial-gradient(circle at center, rgba(255,255,255,0.9) 0%, rgba(212,212,216,0.76) 40%, rgba(24,24,27,0.42) 72%, rgba(0,0,0,0) 100%)',
    headlineColor: '#09090B',
    headlineStroke: '#FFFFFF',
    accentColor: '#EF4444',
  };
}

/**
 * Full-Screen Broadcast Radial Sunburst Overlay (4 / 6 / WICKET / NB / WD / FREE HIT)
 * for the Black & White (Carbon Red Pro) Scoreboard Theme.
 * Only renders when the operator explicitly turns ON "Full Screen Overlay";
 * when OFF, the bottom scoreboard bar handles the event animation instead.
 */
export const CarbonRedFullScreenEventOverlay = memo(
  function CarbonRedFullScreenEventOverlay({
    eventId,
    type,
  }: CarbonRedFullScreenEventOverlayProps) {
    const style = useMemo(() => resolveFullScreenStyle(type), [type]);

    // Precompute concentric sharp broadcast sunburst petals (matches TV domestic cricket burst)
    const { outerSpikes, midSpikes, innerSpikes } = useMemo(() => {
      const makeRing = (count: number, innerR: number, outerR: number, halfAngleDeg: number) => {
        const items: string[] = [];
        for (let i = 0; i < count; i += 1) {
          const deg = (i * 360) / count;
          const a0 = ((deg - halfAngleDeg) * Math.PI) / 180;
          const a1 = (deg * Math.PI) / 180;
          const a2 = ((deg + halfAngleDeg) * Math.PI) / 180;
          const x0 = (500 + innerR * Math.cos(a0)).toFixed(1);
          const y0 = (500 + innerR * Math.sin(a0)).toFixed(1);
          const x1 = (500 + outerR * Math.cos(a1)).toFixed(1);
          const y1 = (500 + outerR * Math.sin(a1)).toFixed(1);
          const x2 = (500 + innerR * Math.cos(a2)).toFixed(1);
          const y2 = (500 + innerR * Math.sin(a2)).toFixed(1);
          items.push(`M${x0},${y0} L${x1},${y1} L${x2},${y2} Z`);
        }
        return items;
      };
      return {
        outerSpikes: makeRing(44, 290, 495, 3.2),
        midSpikes: makeRing(36, 175, 330, 3.8),
        innerSpikes: makeRing(28, 95, 200, 4.4),
      };
    }, []);

    return (
      <div
        key={`cr-fs-evt-${eventId}-${type}`}
        className="absolute inset-0 z-40 pointer-events-none select-none overflow-hidden flex items-center justify-center cr-anim-fs-shell"
        style={{ background: 'rgba(6, 7, 11, 0.42)' }}
        role="status"
        aria-live="assertive"
      >
        {/* Center Metallic Silver / White Sunburst Disc */}
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ background: style.backdropGradient }}
        />

        {/* Rotating Multi-Ring Broadcast Sunburst Mandala */}
        <svg
          viewBox="0 0 1000 1000"
          className="w-[1080px] h-[1080px] max-w-none shrink-0 cr-anim-fs-burst"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={`crFsCore-${eventId}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
              <stop offset="52%" stopColor="#E4E4E7" stopOpacity="0.94" />
              <stop offset="82%" stopColor="#A1A1AA" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#18181B" stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle cx="500" cy="500" r="470" fill={`url(#crFsCore-${eventId})`} />

          {/* Outer sharp metallic rays */}
          <g fill="#18181B" fillOpacity="0.82">
            {outerSpikes.map((d, idx) => (
              <path key={`o-${idx}`} d={d} />
            ))}
          </g>

          {/* Mid silver/accent rays */}
          <g fill={style.rayOuterColor} stroke="#18181B" strokeWidth="1.5" strokeOpacity="0.35">
            {midSpikes.map((d, idx) => (
              <path key={`m-${idx}`} d={d} />
            ))}
          </g>

          {/* Inner accent rays */}
          <g fill={style.rayInnerColor} fillOpacity="0.88">
            {innerSpikes.map((d, idx) => (
              <path key={`i-${idx}`} d={d} />
            ))}
          </g>

          {/* Center crisp bright hub */}
          <circle
            cx="500"
            cy="500"
            r="142"
            fill="#F8FAFC"
            stroke="#09090B"
            strokeWidth="4"
            strokeOpacity="0.18"
          />
        </svg>

        {/* Hero 4 / 6 / WICKET Broadcast Typography */}
        <div className="absolute inset-0 flex flex-col items-center justify-center cr-anim-fs-word">
          <span
            className="font-black uppercase leading-none tracking-tight"
            style={{
              fontFamily: "'Oswald', 'Plus Jakarta Sans', 'Noto Sans Devanagari', 'Noto Sans Gujarati', system-ui, sans-serif",
              fontSize: style.isGiantDigit ? 310 : 148,
              letterSpacing: style.isGiantDigit ? '-0.02em' : '0.06em',
              color: style.headlineColor,
              WebkitTextStroke: style.isGiantDigit
                ? `6px ${style.headlineStroke}`
                : `4px ${style.headlineStroke}`,
              paintOrder: 'stroke fill',
              textShadow:
                '0 14px 36px rgba(0, 0, 0, 0.45), 0 4px 12px rgba(0, 0, 0, 0.3)',
            }}
          >
            {style.headline}
          </span>
          {style.subtitle && (
            <span
              className="mt-2 px-5 py-1 rounded-sm font-black uppercase tracking-[0.28em] text-white"
              style={{
                fontSize: 18,
                background: '#09090B',
                borderBottom: `3px solid ${style.accentColor}`,
                boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
              }}
            >
              {style.subtitle}
            </span>
          )}
        </div>
      </div>
    );
  }
);
