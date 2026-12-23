import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, ExternalLink, Instagram, Phone, Play, Video, Youtube } from 'lucide-react';
import { Language, STUDIO_CONTACT, UI_COPY } from '../data/content';

interface HeroSectionProps {
  lang: Language;
  onOpenOverlays: () => void;
}

const HERO_BANNERS = [
  {
    id: 'live-events',
    src: STUDIO_CONTACT.bannerPath,
    alt: 'Star Event Live official banner — Cricket, Kabaddi, Haldi, Birthday, Wedding & All Events Live on YouTube (@stareventlive01). Contact 9890175727.',
    bgClass: 'bg-[#FFF7ED]',
  },
  {
    id: 'graphic-design',
    src: '/assets/aistudio/Star_Event_Live_Graphic_Design_Banner_15259dcb.png',
    alt: 'Star Event Live Graphic Design Banner — Banner, Poster, Logo, Social Media Post, Thumbnail, Wedding Card & Event Graphics. Contact 9890175727.',
    bgClass: 'bg-[#09090D]',
  },
] as const;

export function HeroSection({ lang, onOpenOverlays }: HeroSectionProps) {
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [failedSlides, setFailedSlides] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (isPaused || HERO_BANNERS.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_BANNERS.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const allFailed = HERO_BANNERS.every((b) => failedSlides[b.id]);

  return (
    <section id="hero" className="relative pt-4 pb-10 sm:pt-8 sm:pb-16 lg:pb-20 border-b border-orange-200/70 bg-transparent">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-6 sm:space-y-9">
        {/* Top Studio Ribbon */}
        <div className="relative overflow-hidden rounded-2xl border border-orange-200 studio-strip-animated-bg px-3 sm:px-6 py-3 sm:py-4 shadow-[0_10px_28px_rgba(234,88,12,0.10)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#FF8C00]/80 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
          >
            <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-[#FF8C00] to-[#EA580C] opacity-90 topbar-beam-sweep" />
          </div>

          <div className="relative z-10 flex flex-col items-center">
            <div className="w-full flex items-center justify-center gap-3 sm:gap-5">
              <span
                aria-hidden="true"
                className="hidden sm:block h-[1.5px] w-16 md:w-28 bg-gradient-to-r from-transparent via-[#FB923C]/70 to-[#EA580C]"
              />
              <p className="font-display text-lg sm:text-3xl md:text-4xl font-extrabold tracking-normal [word-spacing:0.1em] text-center leading-[1.35] text-[#C2410C] select-none">
                {STUDIO_CONTACT.invocation}
              </p>
              <span
                aria-hidden="true"
                className="hidden sm:block h-[1.5px] w-16 md:w-28 bg-gradient-to-l from-transparent via-[#FB923C]/70 to-[#EA580C]"
              />
            </div>

            <div className="mt-2.5 pt-2 w-full border-t border-orange-200/35 flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-3.5 gap-y-1.5 text-[11px] sm:text-sm text-white">
              <span className="font-mono font-bold text-white">{STUDIO_CONTACT.domain}</span>
              <span aria-hidden="true" className="text-orange-400">·</span>
              <a
                href={STUDIO_CONTACT.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#FFB04A] transition-colors whitespace-nowrap"
              >
                <Youtube className="w-4 h-4 text-[#FF8C00] shrink-0" aria-hidden="true" />
                <span>YouTube ({STUDIO_CONTACT.youtubeHandle})</span>
              </a>
              {STUDIO_CONTACT.instagramAccounts.map((ig) => (
                <span key={ig.handle} className="inline-flex items-center gap-2.5">
                  <span aria-hidden="true" className="text-orange-400">·</span>
                  <a
                    href={ig.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#FFB04A] transition-colors whitespace-nowrap"
                  >
                    <Instagram className="w-3.5 h-3.5 text-[#FF8C00] shrink-0" aria-hidden="true" />
                    <span>{ig.handle}</span>
                  </a>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* STAR EVENT LIVE LOGO + NAME HERO HEADER (Orange & White) */}
        <div className="flex flex-col items-center text-center space-y-5">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6">
            <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-36 md:h-36 rounded-full bg-white p-[3px] ring-2 ring-[#FF8C00] shadow-[0_12px_32px_rgba(234,88,12,0.22)] overflow-hidden shrink-0">
              <img
                src={STUDIO_CONTACT.logoImagePath}
                alt="Star Event Live Official Logo — Bharat Nirguda 9890175727"
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover rounded-full"
              />
            </div>
            <div className="space-y-1.5 text-center sm:text-left">
              <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-none flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3 drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
                <span className="text-white">
                  STAR EVENT
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-xl bg-gradient-to-b from-[#FF8C00] to-[#EA580C] text-white border-2 border-[#FED7AA] shadow-[0_6px_20px_rgba(234,88,12,0.45)]">
                  LIVE
                </span>
              </h1>
              <p className="text-sm sm:text-base md:text-lg font-bold text-[#FFB04A] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
                {UI_COPY.hero.headline[lang]}
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs sm:text-sm text-white/90 font-mono tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                <span className="font-semibold text-white">{STUDIO_CONTACT.founderName}</span>
                <span aria-hidden="true" className="text-orange-300">·</span>
                <a
                  href={STUDIO_CONTACT.phoneHref}
                  className="inline-flex items-center gap-1.5 text-[#FFB04A] font-extrabold hover:text-white transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{STUDIO_CONTACT.phoneDisplay}</span>
                </a>
              </div>
            </div>
          </div>

          <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-3xl drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
            {UI_COPY.hero.subcopy[lang]}
          </p>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-4 w-full sm:w-auto">
            <a
              href="#book"
              className="btn-primary-pro w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-5 sm:px-7 py-3 text-sm sm:text-base font-bold rounded-xl text-center sm:whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00]"
            >
              <span>{UI_COPY.hero.primaryCta[lang]}</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>

            <a
              href="/overlays"
              onClick={(e) => {
                e.preventDefault();
                onOpenOverlays();
              }}
              className="btn-glass-pro w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 text-sm sm:text-base font-extrabold rounded-xl text-center sm:whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8C00] tabular-nums"
            >
              <Play className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
              <span>{UI_COPY.hero.secondaryCta[lang]}</span>
            </a>
          </div>
        </div>

        {/* FULL-WIDTH ANIMATED OFFICIAL STAR EVENT LIVE BANNER CAROUSEL */}
        <figure
          className="w-full bg-white border border-orange-200 rounded-2xl p-1.5 sm:p-3.5 lg:p-4 shadow-[0_18px_48px_rgba(15,23,42,0.10)]"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
        >
          {!allFailed ? (
            <div className="group relative overflow-hidden rounded-xl bg-[#09090D] border border-orange-100 aspect-[16/9]">
              {HERO_BANNERS.map((banner, index) => {
                const isActive = index === activeSlide;
                const isFailed = Boolean(failedSlides[banner.id]);
                if (isFailed) return null;
                return (
                  <div
                    key={banner.id}
                    aria-hidden={!isActive}
                    className={`absolute inset-0 transition-all duration-700 ease-out will-change-transform ${banner.bgClass} ${
                      isActive
                        ? 'opacity-100 scale-100 z-10'
                        : 'opacity-0 scale-[1.035] z-0 pointer-events-none'
                    }`}
                  >
                    {/* Subtle blurred fill so 2:1 and 16:9 banners blend seamlessly edge-to-edge */}
                    <img
                      src={banner.src}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover blur-xl opacity-45 scale-105 pointer-events-none select-none"
                    />
                    <img
                      src={banner.src}
                      alt={banner.alt}
                      referrerPolicy="no-referrer"
                      loading={index === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                      fetchPriority={index === 0 ? 'high' : 'auto'}
                      onError={() =>
                        setFailedSlides((prev) => ({ ...prev, [banner.id]: true }))
                      }
                      className="relative z-10 w-full h-full block object-contain"
                    />
                  </div>
                );
              })}

              {/* Prev / Next Controls */}
              {HERO_BANNERS.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous banner"
                    onClick={() =>
                      setActiveSlide(
                        (prev) => (prev - 1 + HERO_BANNERS.length) % HERO_BANNERS.length
                      )
                    }
                    className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-[#FF8C00] text-white border border-white/25 backdrop-blur-xs flex items-center justify-center transition-all opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next banner"
                    onClick={() =>
                      setActiveSlide((prev) => (prev + 1) % HERO_BANNERS.length)
                    }
                    className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-black/55 hover:bg-[#FF8C00] text-white border border-white/25 backdrop-blur-xs flex items-center justify-center transition-all opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                  </button>

                  {/* Slide Indicators */}
                  <div className="absolute bottom-2.5 sm:bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-black/45 backdrop-blur-xs border border-white/20">
                    {HERO_BANNERS.map((banner, index) => {
                      const isActive = index === activeSlide;
                      return (
                        <button
                          key={banner.id}
                          type="button"
                          aria-label={`Show banner ${index + 1}`}
                          aria-pressed={isActive}
                          onClick={() => setActiveSlide(index)}
                          className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                            isActive
                              ? 'w-6 bg-[#FF8C00]'
                              : 'w-2 bg-white/60 hover:bg-white'
                          }`}
                        />
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="aspect-[2/1] rounded-xl bg-gradient-to-br from-[#FFF7ED] via-[#FFEDD5] to-white border border-orange-200 flex flex-col items-center justify-center p-8 text-center">
              <Video className="w-12 h-12 text-[#EA580C] mb-3" aria-hidden="true" />
              <p className="font-display text-3xl font-extrabold text-slate-900">
                {STUDIO_CONTACT.brand}
              </p>
              <p className="font-mono text-lg font-bold text-[#EA580C] mt-3 tabular-nums">
                {STUDIO_CONTACT.phoneDisplay}
              </p>
            </div>
          )}

          <figcaption className="mt-3 px-1 sm:px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-slate-600">
            <span className="font-medium text-slate-700">{UI_COPY.hero.bannerCaption[lang]}</span>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={STUDIO_CONTACT.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-[#EA580C] hover:text-[#C2410C] transition-colors whitespace-nowrap"
              >
                <Youtube className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
                <span>
                  {lang === 'mr'
                    ? 'YouTube चॅनेल पहा'
                    : lang === 'hi'
                      ? 'YouTube चैनल देखें'
                      : lang === 'gu'
                        ? 'YouTube ચેનલ જુઓ'
                        : 'Watch on YouTube'}
                </span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
              <span aria-hidden="true" className="text-orange-300">·</span>
              <a
                href={STUDIO_CONTACT.phoneHref}
                className="font-mono font-bold text-[#EA580C] hover:text-[#C2410C] tabular-nums"
              >
                {STUDIO_CONTACT.phoneDisplay}
              </a>
            </div>
          </figcaption>
        </figure>

        {/* Responsive 2x2 Mobile / 4-Column Desktop Capability Strip */}
        <div className="pt-5 border-t border-orange-200/80 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-7">
          {UI_COPY.hero.stats.map((stat) => (
            <div
              key={stat.value}
              className="rounded-xl bg-[#FFF7ED] border border-orange-200 p-3 sm:p-4 space-y-1 sm:space-y-1.5 min-w-0 shadow-sm"
            >
              <p className="font-mono text-base sm:text-xl font-extrabold text-[#EA580C] tabular-nums">
                {stat.value}
              </p>
              <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">{stat.label[lang]}</p>
              <p className="text-[11px] sm:text-[13px] text-slate-600 leading-relaxed">
                {stat.detail[lang]}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
