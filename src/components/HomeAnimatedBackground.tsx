interface HomeAnimatedBackgroundProps {
  variant?: 'orange-white' | 'navy';
}

/**
 * Star Event Live Stage Background.
 * Supports crisp Orange & White broadcast backdrop for the Home Page
 * and Deep Midnight Navy & Electric Royal Blue for internal studio/other routes.
 */
export function HomeAnimatedBackground({
  variant = 'navy',
}: HomeAnimatedBackgroundProps) {
  if (variant === 'orange-white') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#0A0507] [contain:strict]"
      >
        {/* 1. Uploaded Star Event Live Poster — Clear Blurred Cinematic Backdrop */}
        <img
          src="/assets/aistudio/Star_Event_Live_Promotional_Poster_242c80e0.png"
          alt=""
          loading="eager"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-center scale-105 blur-[7px] sm:blur-[9px] opacity-95 transform-gpu will-change-transform"
        />

        {/* 2. Balanced Translucent Dark Vignette Scrim so the blurred poster glows through clearly while keeping text sharp */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 90% 55% at 50% 20%, rgba(12, 6, 8, 0.18) 0%, rgba(8, 4, 6, 0.42) 65%, rgba(6, 3, 5, 0.62) 100%), linear-gradient(180deg, rgba(10, 5, 7, 0.34) 0%, rgba(10, 5, 7, 0.28) 45%, rgba(10, 5, 7, 0.48) 100%)',
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#030A2B] [contain:strict]"
    >
      {/* 1. Deep Midnight Navy to Royal Blue Stage Base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 96% 52% at 50% -6%, rgba(26, 117, 255, 0.34) 0%, rgba(15, 48, 145, 0.38) 38%, rgba(6, 17, 61, 0.25) 72%, rgba(3, 10, 43, 0) 100%), radial-gradient(ellipse 68% 48% at 88% 18%, rgba(59, 130, 246, 0.16) 0%, rgba(4, 12, 48, 0) 68%), radial-gradient(ellipse 70% 52% at 12% 78%, rgba(29, 78, 216, 0.24) 0%, rgba(3, 10, 43, 0) 74%), linear-gradient(180deg, #051142 0%, #040D34 38%, #030A2B 72%, #020720 100%)',
        }}
      />

      {/* 2. Subtle Electric-Blue Halftone Dot Texture */}
      <div
        className="absolute inset-0 opacity-[0.2]"
        style={{
          backgroundImage:
            'radial-gradient(circle at center, rgba(96, 165, 250, 0.38) 1.3px, transparent 1.6px)',
          backgroundSize: '22px 22px',
        }}
      />

      {/* 3. Subtle Geometric Royal-Blue Diamond Lattice */}
      <div className="absolute inset-0 opacity-[0.11]">
        <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern
              id="star-diamond-lattice"
              width="72"
              height="72"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M36 4 L68 36 L36 68 L4 36 Z"
                fill="none"
                stroke="rgba(96, 165, 250, 0.45)"
                strokeWidth="0.85"
              />
              <circle cx="36" cy="36" r="1.4" fill="rgba(59, 130, 246, 0.72)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#star-diamond-lattice)" />
        </svg>
      </div>

      {/* 4. Ambient Royal Blue Stage Glow Orbs */}
      <div
        className="absolute -top-[10%] left-[6%] w-[380px] h-[380px] sm:w-[560px] sm:h-[560px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(26, 117, 255, 0.22) 0%, rgba(20, 78, 210, 0.1) 46%, rgba(3, 10, 43, 0) 74%)',
        }}
      />
      <div
        className="absolute top-[18%] right-[4%] w-[340px] h-[340px] sm:w-[500px] sm:h-[500px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(96, 165, 250, 0.14) 0%, rgba(37, 99, 235, 0.06) 46%, rgba(3, 10, 43, 0) 72%)',
        }}
      />
      <div
        className="absolute bottom-[2%] left-[24%] w-[360px] h-[360px] sm:w-[580px] sm:h-[580px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(37, 99, 235, 0.24) 0%, rgba(14, 38, 112, 0.12) 48%, rgba(2, 7, 32, 0) 74%)',
        }}
      />

      {/* 5. Soft Edge Vignette for Crisp White & Electric Blue Legibility */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, transparent 35%, rgba(2, 6, 28, 0.62) 100%)',
        }}
      />
    </div>
  );
}
