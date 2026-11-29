import { useCallback, useEffect, useRef, useState } from 'react';

export type ScrollDotVariant = 'crimson-gold' | 'orange-suite';

interface ScrollDotNavProps {
  pageKey: string;
  dotCount?: number;
  variant?: ScrollDotVariant;
}

export function ScrollDotNav({
  pageKey,
  dotCount = 8,
  variant = 'crimson-gold',
}: ScrollDotNavProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [scrollable, setScrollable] = useState(false);
  const maxScrollRef = useRef(0);

  const measureMaxScroll = useCallback(() => {
    const doc = document.documentElement;
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
    maxScrollRef.current = maxScroll;
    setScrollable((prev) => {
      const next = maxScroll >= 48;
      return prev === next ? prev : next;
    });
    if (maxScroll < 48) {
      setActiveIndex(0);
      return;
    }
    const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    const nextIdx = Math.round(ratio * (dotCount - 1));
    setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));
  }, [dotCount]);

  useEffect(() => {
    measureMaxScroll();

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const maxScroll = maxScrollRef.current;
        if (maxScroll < 48) return;
        const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
        const nextIdx = Math.round(ratio * (dotCount - 1));
        setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx));
      });
    };

    const onResize = () => {
      measureMaxScroll();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    // Measure after async images/sections finish expanding without observing every DOM frame
    const t1 = window.setTimeout(measureMaxScroll, 180);
    const t2 = window.setTimeout(measureMaxScroll, 700);
    const t3 = window.setTimeout(measureMaxScroll, 1800);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [pageKey, dotCount, measureMaxScroll]);

  const handleJumpToDot = (index: number) => {
    const doc = document.documentElement;
    const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
    maxScrollRef.current = maxScroll;
    if (maxScroll <= 0) return;

    const targetTop = (index / (dotCount - 1)) * maxScroll;
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  if (!scrollable) return null;

  const isOrangeSuite = variant === 'orange-suite';

  return (
    <nav
      aria-label="Page scroll progress"
      className="fixed right-2 sm:right-3.5 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-3 py-2.5 px-1 select-none"
    >
      {Array.from({ length: dotCount }, (_, idx) => {
        const isActive = idx === activeIndex;
        const activeClasses = isOrangeSuite
          ? 'w-2.5 h-2.5 bg-[#FF8C00] shadow-[0_0_12px_3px_rgba(255,140,0,0.85)] ring-2 ring-[#FF8C00]/35 border border-white/75 scale-110'
          : 'w-2.5 h-2.5 bg-[#FFE600] shadow-[0_0_12px_3px_rgba(255,230,0,0.85)] ring-2 ring-[#EF1A1A]/55 scale-110';
        const inactiveClasses = isOrangeSuite
          ? 'w-1.5 h-1.5 bg-[#FF8C00]/40 border border-[#FF8C00]/55 group-hover:bg-[#FF8C00]/85 group-hover:scale-125'
          : 'w-1.5 h-1.5 bg-[#FFE600]/30 border border-[#FFE600]/25 group-hover:bg-[#FFE600]/75 group-hover:scale-125';

        return (
          <button
            key={idx}
            type="button"
            onClick={() => handleJumpToDot(idx)}
            aria-label={`Scroll to section ${idx + 1} of ${dotCount}`}
            aria-current={isActive ? 'true' : undefined}
            className="group relative flex items-center justify-center w-5 h-5 cursor-pointer focus:outline-none"
          >
            <span
              className={`rounded-full transition-all duration-300 ${
                isActive ? activeClasses : inactiveClasses
              }`}
            />
          </button>
        );
      })}
    </nav>
  );
}
