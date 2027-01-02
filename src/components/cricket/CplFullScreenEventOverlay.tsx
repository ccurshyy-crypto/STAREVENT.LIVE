import { memo } from 'react';
import type { TransitionOverlayType } from '../../types/cricketSuite';

export interface CplFullScreenEventOverlayProps {
  eventId: number | string;
  type: TransitionOverlayType | string;
}

interface CplFsConfig {
  label: string;
  isGiantDigit: boolean;
  subtitle?: string;
  fillTop: string;
  fillMid: string;
  fillBot: string;
  outlineColor: string;
  shadowColor: string;
  vortexMain: string;
  vortexAccent: string;
  vortexGlow: string;
  sparkColor: string;
}

function resolveCplFsConfig(type: string): CplFsConfig {
  const norm = String(type || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (norm === 'SIX' || norm === '6') {
    return {
      label: '6',
      isGiantDigit: true,
      subtitle: 'MAXIMUM',
      fillTop: '#38F2FF',
      fillMid: '#00D2FF',
      fillBot: '#0095D9',
      outlineColor: '#E8FF00',
      shadowColor: '#4C1D95',
      vortexMain: '#7C3AED',
      vortexAccent: '#5B21B6',
      vortexGlow: '#C084FC',
      sparkColor: '#FDE047',
    };
  }

  if (norm === 'FOUR' || norm === '4') {
    return {
      label: '4',
      isGiantDigit: true,
      subtitle: 'BOUNDARY',
      fillTop: '#38F2FF',
      fillMid: '#00D4FF',
      fillBot: '#00A3E0',
      outlineColor: '#E4FF00',
      shadowColor: '#5B21B6',
      vortexMain: '#7C3AED',
      vortexAccent: '#6320EE',
      vortexGlow: '#A78BFA',
      sparkColor: '#22D3EE',
    };
  }

  if (norm === 'WICKET' || norm === 'W' || norm === 'OUT') {
    return {
      label: 'W',
      isGiantDigit: true,
      subtitle: 'WICKET',
      fillTop: '#FF4D6D',
      fillMid: '#EF233C',
      fillBot: '#9B111E',
      outlineColor: '#FDE047',
      shadowColor: '#3B0764',
      vortexMain: '#7E22CE',
      vortexAccent: '#DC2626',
      vortexGlow: '#F472B6',
      sparkColor: '#FDE047',
    };
  }

  if (norm === 'FREEHIT') {
    return {
      label: 'FREE HIT',
      isGiantDigit: false,
      fillTop: '#38F2FF',
      fillMid: '#00D2FF',
      fillBot: '#0095D9',
      outlineColor: '#E8FF00',
      shadowColor: '#4C1D95',
      vortexMain: '#7C3AED',
      vortexAccent: '#5B21B6',
      vortexGlow: '#A78BFA',
      sparkColor: '#E8FF00',
    };
  }

  if (norm === 'NOBALL' || norm === 'NB') {
    return {
      label: 'NO BALL',
      isGiantDigit: false,
      fillTop: '#FDBA74',
      fillMid: '#F97316',
      fillBot: '#C2410C',
      outlineColor: '#FEF08A',
      shadowColor: '#4C1D95',
      vortexMain: '#7C3AED',
      vortexAccent: '#EA580C',
      vortexGlow: '#FDBA74',
      sparkColor: '#FEF08A',
    };
  }

  if (norm === 'WIDE' || norm === 'WD' || norm === 'WIDEBALL') {
    return {
      label: 'WIDE',
      isGiantDigit: false,
      fillTop: '#67E8F9',
      fillMid: '#06B6D4',
      fillBot: '#0E7490',
      outlineColor: '#E4FF00',
      shadowColor: '#4C1D95',
      vortexMain: '#7C3AED',
      vortexAccent: '#5B21B6',
      vortexGlow: '#A78BFA',
      sparkColor: '#67E8F9',
    };
  }

  return {
    label: String(type || 'CPL').replace(/!+/g, '').toUpperCase().slice(0, 12),
    isGiantDigit: false,
    fillTop: '#38F2FF',
    fillMid: '#00D4FF',
    fillBot: '#00A3E0',
    outlineColor: '#E4FF00',
    shadowColor: '#4C1D95',
    vortexMain: '#7C3AED',
    vortexAccent: '#5B21B6',
    vortexGlow: '#A78BFA',
    sparkColor: '#E4FF00',
  };
}

/**
 * 100% Video-Exact CPL Full-Screen Stinger Overlay (`20270102-1737-12.4904361_3299bc69.mp4`):
 * Swirling royal-purple geometric vortex crescent blades + neon cyan giant digit (`4` / `6` / `W`)
 * with electric lime-yellow outline and dramatic camera zoom-through wipe exit.
 */
export const CplFullScreenEventOverlay = memo(function CplFullScreenEventOverlay({
  eventId,
  type,
}: CplFullScreenEventOverlayProps) {
  const cfg = resolveCplFsConfig(type);
  const uid = `cplfs-${String(eventId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const isSix = cfg.label === '6';

  return (
    <div
      key={`cpl-fs-overlay-${eventId}-${cfg.label}`}
      className="pointer-events-none select-none fixed inset-0 z-[120] overflow-hidden flex items-center justify-center"
      aria-hidden="true"
    >
      {/* Subtle electric flash pulse on burst & wipe exit */}
      <div className="cpl-fs-flash absolute inset-0" style={{ background: 'radial-gradient(circle at center, rgba(124,58,237,0.45) 0%, rgba(0,212,255,0.22) 38%, rgba(0,0,0,0) 72%)' }} />

      {/* Main Zoom-Through Stage (matches v2_four2.png burst -> v2_four3.png scale-out camera wipe) */}
      <div className="cpl-fs-stage relative flex items-center justify-center" style={{ width: 1080, height: 1080 }}>
        {/* Swirling Royal-Purple Crescent Vortex & Razor Blades */}
        <svg
          viewBox="0 0 1080 1080"
          className="cpl-fs-vortex absolute inset-0 w-full h-full overflow-visible"
          fill="none"
        >
          <defs>
            <linearGradient id={`${uid}-p1`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={cfg.vortexGlow} />
              <stop offset="48%" stopColor={cfg.vortexMain} />
              <stop offset="100%" stopColor={cfg.vortexAccent} />
            </linearGradient>
            <linearGradient id={`${uid}-p2`} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#9333EA" />
              <stop offset="55%" stopColor={cfg.vortexMain} />
              <stop offset="100%" stopColor="#4C1D95" />
            </linearGradient>
          </defs>

          {/* Outer Huge Sweeping Left Arrow Blade (iconic bottom-left spike in v2_four2.png!) */}
          <path
            d="M420 535 C350 610, 270 675, 130 740 L205 645 C140 690, 90 715, 55 730 L170 570 C245 485, 325 460, 420 535 Z"
            fill={`url(#${uid}-p1)`}
          />
          <path
            d="M435 585 C330 695, 215 765, 95 820 L185 725 C280 650, 355 605, 435 585 Z"
            fill={cfg.vortexAccent}
          />

          {/* Top Sweeping Violet Crescent Arch */}
          <path
            d="M340 280 C435 165, 620 140, 775 215 C645 190, 495 215, 395 315 C355 355, 320 405, 295 455 C285 390, 300 328, 340 280 Z"
            fill={`url(#${uid}-p2)`}
          />

          {/* Top-Left Shark-Fin Spike */}
          <path
            d="M285 275 L465 185 C395 250, 345 310, 320 390 C280 355, 275 315, 285 275 Z"
            fill={`url(#${uid}-p1)`}
          />

          {/* Right Orbital Curved Ribbon */}
          <path
            d="M660 225 C810 305, 895 465, 860 645 C840 735, 795 810, 725 870 C775 760, 795 625, 765 505 C740 395, 705 300, 660 225 Z"
            fill={`url(#${uid}-p1)`}
          />

          {/* Bottom Sweeping Violet Crescent */}
          <path
            d="M365 825 C500 910, 680 885, 810 770 C710 825, 565 840, 445 775 C405 752, 375 720, 355 685 C340 740, 342 790, 365 825 Z"
            fill={`url(#${uid}-p2)`}
          />

          {/* Bold Geometric Floating Shards / Triangles (exact v2_four2.png accents!) */}
          <polygon points="195,435 285,380 250,480" fill={cfg.vortexGlow} />
          <polygon points="815,245 925,195 885,315" fill={cfg.vortexMain} />
          <polygon points="835,735 940,680 895,795" fill={cfg.vortexGlow} />
          <polygon points="295,840 380,795 335,895" fill={cfg.vortexMain} />
          <polygon points="145,620 215,575 180,660" fill="#FFFFFF" opacity="0.9" />
          <polygon points="755,145 815,115 790,185" fill={cfg.sparkColor} opacity="0.95" />
          <polygon points="895,470 970,445 915,530" fill={cfg.sparkColor} opacity="0.88" />
          {isSix && (
            <>
              <polygon points="115,315 210,275 165,375" fill="#FDE047" opacity="0.95" />
              <polygon points="910,595 995,555 950,655" fill="#38BDF8" opacity="0.95" />
              <path
                d="M520 110 C670 105, 815 165, 905 275 C785 200, 645 165, 520 165 Z"
                fill="#E879F9"
                opacity="0.85"
              />
            </>
          )}

          {/* Crisp Outer Rotating Speed Ring Segments */}
          <path
            d="M175 495 A365 365 0 0 1 325 225"
            stroke="#FFFFFF"
            strokeWidth="8"
            strokeLinecap="round"
            opacity="0.88"
          />
          <path
            d="M880 565 A345 345 0 0 1 735 815"
            stroke={cfg.sparkColor}
            strokeWidth="10"
            strokeLinecap="round"
            opacity="0.92"
          />
        </svg>

        {/* Secondary Outer Spinning Diagonal Streak Lines */}
        <svg
          viewBox="0 0 1080 1080"
          className="cpl-fs-rays absolute inset-0 w-full h-full overflow-visible"
          fill="none"
        >
          <polygon points="80,220 265,335 235,365" fill={cfg.fillMid} opacity="0.9" />
          <polygon points="1010,250 835,345 860,380" fill={cfg.outlineColor} opacity="0.9" />
          <polygon points="95,855 280,730 305,765" fill={cfg.outlineColor} opacity="0.85" />
          <polygon points="985,840 815,725 790,758" fill={cfg.fillMid} opacity="0.9" />
        </svg>

        {/* Giant Angled Neon-Cyan Digit (`4` / `6` / `W`) with Thick Electric Lime-Yellow Outline & Purple 3D Extrusion */}
        <div className="cpl-fs-digit relative flex flex-col items-center justify-center">
          <svg
            viewBox="0 0 640 540"
            className="overflow-visible"
            style={{
              width: cfg.isGiantDigit ? 640 : 880,
              height: cfg.isGiantDigit ? 540 : 340,
            }}
          >
            <defs>
              <linearGradient id={`${uid}-dfill`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={cfg.fillTop} />
                <stop offset="52%" stopColor={cfg.fillMid} />
                <stop offset="100%" stopColor={cfg.fillBot} />
              </linearGradient>
              <linearGradient id={`${uid}-dshine`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
                <stop offset="42%" stopColor="#FFFFFF" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
              </linearGradient>
            </defs>

            {cfg.isGiantDigit ? (
              <g transform="rotate(-7 320 270) skewX(-6)">
                {/* Deep Purple 3D Extruded Offset Backing */}
                <text
                  x="336"
                  y="452"
                  textAnchor="middle"
                  style={{
                    fontFamily: "'Orbitron', 'Montserrat', sans-serif",
                    fontSize: 470,
                    fontWeight: 900,
                    fill: cfg.shadowColor,
                    stroke: cfg.shadowColor,
                    strokeWidth: 42,
                    strokeLinejoin: 'round',
                  }}
                >
                  {cfg.label}
                </text>

                {/* Crisp Electric Lime-Yellow Outer Border Stroke */}
                <text
                  x="316"
                  y="436"
                  textAnchor="middle"
                  style={{
                    fontFamily: "'Orbitron', 'Montserrat', sans-serif",
                    fontSize: 470,
                    fontWeight: 900,
                    fill: cfg.outlineColor,
                    stroke: cfg.outlineColor,
                    strokeWidth: 34,
                    strokeLinejoin: 'round',
                  }}
                >
                  {cfg.label}
                </text>

                {/* Vibrant Neon Cyan Main Fill */}
                <text
                  x="316"
                  y="436"
                  textAnchor="middle"
                  style={{
                    fontFamily: "'Orbitron', 'Montserrat', sans-serif",
                    fontSize: 470,
                    fontWeight: 900,
                    fill: `url(#${uid}-dfill)`,
                  }}
                >
                  {cfg.label}
                </text>

                {/* Inner Gloss Highlight Overlay */}
                <text
                  x="316"
                  y="436"
                  textAnchor="middle"
                  style={{
                    fontFamily: "'Orbitron', 'Montserrat', sans-serif",
                    fontSize: 470,
                    fontWeight: 900,
                    fill: `url(#${uid}-dshine)`,
                    stroke: 'rgba(255,255,255,0.45)',
                    strokeWidth: 3,
                    strokeLinejoin: 'round',
                  }}
                >
                  {cfg.label}
                </text>
              </g>
            ) : (
              <g transform="rotate(-5 320 270) skewX(-6)">
                <text
                  x="328"
                  y="246"
                  textAnchor="middle"
                  style={{
                    fontFamily: "'Orbitron', 'Montserrat', sans-serif",
                    fontSize: cfg.label.length > 6 ? 132 : 172,
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                    fill: cfg.shadowColor,
                    stroke: cfg.shadowColor,
                    strokeWidth: 30,
                    strokeLinejoin: 'round',
                  }}
                >
                  {cfg.label}
                </text>
                <text
                  x="316"
                  y="234"
                  textAnchor="middle"
                  style={{
                    fontFamily: "'Orbitron', 'Montserrat', sans-serif",
                    fontSize: cfg.label.length > 6 ? 132 : 172,
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                    fill: cfg.outlineColor,
                    stroke: cfg.outlineColor,
                    strokeWidth: 24,
                    strokeLinejoin: 'round',
                  }}
                >
                  {cfg.label}
                </text>
                <text
                  x="316"
                  y="234"
                  textAnchor="middle"
                  style={{
                    fontFamily: "'Orbitron', 'Montserrat', sans-serif",
                    fontSize: cfg.label.length > 6 ? 132 : 172,
                    fontWeight: 900,
                    letterSpacing: '0.04em',
                    fill: `url(#${uid}-dfill)`,
                  }}
                >
                  {cfg.label}
                </text>
              </g>
            )}
          </svg>
        </div>
      </div>
    </div>
  );
});
