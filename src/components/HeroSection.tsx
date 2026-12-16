import { useState } from 'react';
import { ArrowRight, ExternalLink, Instagram, Phone, Play, Video, Youtube } from 'lucide-react';
import { Language, STUDIO_CONTACT, UI_COPY } from '../data/content';

interface HeroSectionProps {
  lang: Language;
  onOpenOverlays: () => void;
}

export function HeroSection({ lang, onOpenOverlays }: HeroSectionProps) {
  const [bannerError, setBannerError] = useState(false);

  return (
    <section id="hero" className="relative pt-4 pb-10 sm:pt-8 sm:pb-16 lg:pb-20 border-b border-[#3B82F6]/20">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-6 sm:space-y-9">
        {/* Top Studio Ribbon */}
        <div className="relative overflow-hidden rounded-2xl border border-[#3B82F6]/35 studio-strip-animated-bg px-3 sm:px-6 py-3 sm:py-4 shadow-[0_12px_32px_rgba(0,0,0,0.48)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#60A5FA]/70 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
          >
            <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-[#1A75FF] to-[#60A5FA] opacity-90 topbar-beam-sweep" />
          </div>

          <div className="relative z-10 flex flex-col items-center">
            <div className="w-full flex items-center justify-center gap-3 sm:gap-5">
              <span
                aria-hidden="true"
                className="hidden sm:block h-[1.5px] w-16 md:w-28 bg-gradient-to-r from-transparent via-[#60A5FA]/60 to-[#1A75FF]"
              />
              <p className="font-display text-lg sm:text-3xl md:text-4xl font-extrabold tracking-normal [word-spacing:0.1em] text-center leading-[1.35] text-white drop-shadow-[0_2px_14px_rgba(26,117,255,0.45)] select-none">
                {STUDIO_CONTACT.invocation}
              </p>
              <span
                aria-hidden="true"
                className="hidden sm:block h-[1.5px] w-16 md:w-28 bg-gradient-to-l from-transparent via-[#60A5FA]/60 to-[#1A75FF]"
              />
            </div>

            <div className="mt-2.5 pt-2 w-full border-t border-[#3B82F6]/20 flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-3.5 gap-y-1.5 text-[11px] sm:text-sm text-blue-100/90">
              <span className="font-mono text-white">{STUDIO_CONTACT.domain}</span>
              <span aria-hidden="true" className="text-[#60A5FA]/60">·</span>
              <a
                href={STUDIO_CONTACT.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#60A5FA] transition-colors whitespace-nowrap"
              >
                <Youtube className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
                <span>YouTube ({STUDIO_CONTACT.youtubeHandle})</span>
              </a>
              {STUDIO_CONTACT.instagramAccounts.map((ig) => (
                <span key={ig.handle} className="inline-flex items-center gap-2.5">
                  <span aria-hidden="true" className="text-[#60A5FA]/60">·</span>
                  <a
                    href={ig.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#60A5FA] transition-colors whitespace-nowrap"
                  >
                    <Instagram className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" aria-hidden="true" />
                    <span>{ig.handle}</span>
                  </a>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* STAR EVENT LIVE LOGO + NAME HERO HEADER (Deep Navy & Electric Blue) */}
        <div className="flex flex-col items-center text-center space-y-5">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6">
            <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-36 md:h-36 rounded-full bg-[#040B29] p-[2px] ring-2 ring-[#3B82F6]/90 shadow-[0_0_32px_rgba(26,117,255,0.45)] overflow-hidden shrink-0">
              <img
                src={STUDIO_CONTACT.logoImagePath}
                alt="Star Event Live Official Logo — Bharat Nirguda 9890175727"
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover rounded-full"
              />
            </div>
            <div className="space-y-1.5 text-center sm:text-left">
              <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-none flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-3">
                <span className="text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.65)]">
                  STAR EVENT
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-xl bg-gradient-to-b from-[#2580FF] to-[#145FD9] text-white border-2 border-[#93C5FD]/40 shadow-[0_6px_22px_rgba(26,117,255,0.55)]">
                  LIVE
                </span>
              </h1>
              <p className="text-sm sm:text-base md:text-lg font-bold text-[#93C5FD] drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">
                {UI_COPY.hero.headline[lang]}
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs sm:text-sm text-blue-100 font-mono tabular-nums">
                <span>{STUDIO_CONTACT.founderName}</span>
                <span aria-hidden="true" className="text-[#60A5FA]/60">·</span>
                <a
                  href={STUDIO_CONTACT.phoneHref}
                  className="inline-flex items-center gap-1.5 text-[#60A5FA] font-extrabold hover:text-white transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{STUDIO_CONTACT.phoneDisplay}</span>
                </a>
              </div>
            </div>
          </div>

          <p className="text-sm sm:text-base text-blue-100/90 leading-relaxed max-w-3xl">
            {UI_COPY.hero.subcopy[lang]}
          </p>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-4 w-full sm:w-auto">
            <a
              href="#book"
              className="btn-primary-pro w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-5 sm:px-7 py-3 text-sm sm:text-base font-bold rounded-xl text-center sm:whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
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
              className="btn-glass-pro w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 text-sm sm:text-base font-extrabold text-white rounded-xl text-center sm:whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] tabular-nums"
            >
              <Play className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
              <span>{UI_COPY.hero.secondaryCta[lang]}</span>
            </a>
          </div>
        </div>

        {/* FULL-WIDTH OFFICIAL STAR EVENT LIVE BANNER */}
        <figure className="w-full bg-[#06113D]/95 border border-[#3B82F6]/40 rounded-2xl p-1.5 sm:p-3.5 lg:p-4 shadow-[0_24px_64px_rgba(0,0,0,0.68)]">
          {!bannerError ? (
            <div className="overflow-hidden rounded-xl bg-[#030A2B]">
              <img
                src={STUDIO_CONTACT.bannerPath}
                alt="Star Event Live official banner — Cricket, Kabaddi, Haldi, Birthday, Wedding & All Events Live on YouTube (@stareventlive01). Contact 9890175727."
                referrerPolicy="no-referrer"
                loading="eager"
                decoding="async"
                fetchPriority="high"
                onError={() => setBannerError(true)}
                className="w-full h-auto block object-contain"
              />
            </div>
          ) : (
            <div className="aspect-[2/1] rounded-xl bg-gradient-to-br from-[#0A1D66] via-[#06113D] to-[#030A2B] border border-[#3B82F6]/30 flex flex-col items-center justify-center p-8 text-center">
              <Video className="w-12 h-12 text-[#60A5FA] mb-3" aria-hidden="true" />
              <p className="font-display text-3xl font-extrabold text-white">
                {STUDIO_CONTACT.brand}
              </p>
              <p className="font-mono text-lg font-bold text-[#60A5FA] mt-3 tabular-nums">
                {STUDIO_CONTACT.phoneDisplay}
              </p>
            </div>
          )}

          <figcaption className="mt-3 px-1 sm:px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-blue-100/90">
            <span className="font-medium">{UI_COPY.hero.bannerCaption[lang]}</span>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={STUDIO_CONTACT.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[#60A5FA] hover:text-white transition-colors whitespace-nowrap"
              >
                <Youtube className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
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
              <span aria-hidden="true" className="text-white/35">·</span>
              <a
                href={STUDIO_CONTACT.phoneHref}
                className="font-mono font-bold text-[#60A5FA] hover:text-white tabular-nums"
              >
                {STUDIO_CONTACT.phoneDisplay}
              </a>
            </div>
          </figcaption>
        </figure>

        {/* Responsive 2x2 Mobile / 4-Column Desktop Capability Strip */}
        <div className="pt-5 border-t border-[#3B82F6]/25 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-7">
          {UI_COPY.hero.stats.map((stat) => (
            <div
              key={stat.value}
              className="rounded-xl bg-[#071240]/90 border border-[#3B82F6]/30 p-3 sm:p-4 space-y-1 sm:space-y-1.5 min-w-0"
            >
              <p className="font-mono text-base sm:text-xl font-extrabold text-[#60A5FA] tabular-nums">
                {stat.value}
              </p>
              <p className="text-xs sm:text-sm font-bold text-white leading-snug">{stat.label[lang]}</p>
              <p className="text-[11px] sm:text-[13px] text-blue-100/80 leading-relaxed">
                {stat.detail[lang]}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
