/**
 * Star Event Live Official Banner-Matched Stage Background.
 * Matches the crimson-maroon halftone broadcast gradient, golden starlight glow,
 * and deep royal navy (#070B28) bottom anchor from the official STAR EVENT LIVE banner.
 * Uses strict CSS containment and static GPU-friendly layers so scrolling stays 60fps smooth.
 */
export function HomeAnimatedBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#3B0207] [contain:strict]"
    >
      {/* 1. Banner-Matched Deep Crimson-Maroon to Royal Navy Stage Base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 96% 52% at 50% -4%, rgba(196, 12, 18, 0.78) 0%, rgba(132, 4, 12, 0.56) 36%, rgba(58, 3, 10, 0.25) 72%, rgba(7, 11, 40, 0) 100%), radial-gradient(ellipse 68% 48% at 88% 18%, rgba(255, 230, 0, 0.14) 0%, rgba(58, 3, 10, 0) 68%), radial-gradient(ellipse 70% 52% at 12% 76%, rgba(185, 16, 22, 0.36) 0%, rgba(7, 11, 40, 0) 74%), linear-gradient(180deg, #6B0208 0%, #4A0208 34%, #2A030E 68%, #0A0E2D 100%)',
        }}
      />

      {/* 2. Official Banner Halftone Dot Broadcast Backdrop Texture */}
      <div
        className="absolute inset-0 opacity-[0.26]"
        style={{
          backgroundImage:
            'radial-gradient(circle at center, rgba(255, 68, 68, 0.42) 1.5px, transparent 1.7px)',
          backgroundSize: '20px 20px',
        }}
      />

      {/* 3. Subtle Static Golden Geometric Star-Broadcast Pattern (Zero per-frame SVG repaint) */}
      <div className="absolute inset-0 opacity-[0.13]">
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
                stroke="rgba(255, 230, 0, 0.38)"
                strokeWidth="0.85"
              />
              <circle cx="36" cy="36" r="1.4" fill="rgba(255, 230, 0, 0.65)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#star-diamond-lattice)" />
        </svg>
      </div>

      {/* 4. Ambient Crimson & Gold Stage Glow Orbs */}
      <div
        className="absolute -top-[10%] left-[6%] w-[380px] h-[380px] sm:w-[560px] sm:h-[560px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(235, 28, 36, 0.3) 0%, rgba(153, 8, 16, 0.14) 46%, rgba(43, 2, 8, 0) 74%)',
        }}
      />
      <div
        className="absolute top-[16%] right-[4%] w-[340px] h-[340px] sm:w-[500px] sm:h-[500px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 230, 0, 0.15) 0%, rgba(250, 204, 21, 0.06) 46%, rgba(43, 2, 8, 0) 72%)',
        }}
      />
      <div
        className="absolute bottom-[2%] left-[24%] w-[360px] h-[360px] sm:w-[580px] sm:h-[580px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(16, 26, 86, 0.42) 0%, rgba(185, 20, 28, 0.12) 48%, rgba(7, 11, 40, 0) 74%)',
        }}
      />

      {/* 5. Soft Edge Vignette for Crisp White & Yellow Text Legibility */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, transparent 35%, rgba(16, 2, 6, 0.56) 100%)',
        }}
      />
    </div>
  );
}
