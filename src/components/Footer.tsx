import { Instagram, ShieldCheck, Youtube } from 'lucide-react';
import { Language, STUDIO_CONTACT, UI_COPY } from '../data/content';
import { ScrollReveal } from './ScrollReveal';

interface FooterProps {
  lang: Language;
  theme?: 'orange-white' | 'navy';
  onNavigateHome: (sectionId?: string) => void;
  onNavigateServices: () => void;
  onNavigateOverlays: () => void;
  onNavigatePackages: () => void;
  onNavigateBooking: () => void;
  onOpenOwnerAdmin?: () => void;
}

export function Footer({
  lang,
  theme = 'navy',
  onNavigateHome,
  onNavigateServices,
  onNavigateOverlays,
  onNavigatePackages,
  onNavigateBooking,
  onOpenOwnerAdmin,
}: FooterProps) {
  const isOrangeWhite = theme === 'orange-white';

  return (
    <footer
      className={`relative z-10 border-t py-12 ${
        isOrangeWhite
          ? 'border-orange-200 bg-[#FFF8F1] text-slate-800'
          : 'border-[#3B82F6]/35 bg-[#030A2B]/98 text-white'
      }`}
    >
      <ScrollReveal>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full p-[2px] ring-2 overflow-hidden shrink-0 ${
                  isOrangeWhite
                    ? 'bg-white ring-[#FF8C00] shadow-[0_8px_22px_rgba(234,88,12,0.22)]'
                    : 'bg-[#040B29] ring-[#3B82F6]/80 shadow-[0_0_22px_rgba(26,117,255,0.38)]'
                }`}
              >
                <img
                  src={STUDIO_CONTACT.logoImagePath}
                  alt="Star Event Live Official Logo"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
              <div className="space-y-1">
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigateHome('top');
                  }}
                  className={`font-display text-xl sm:text-2xl font-black tracking-tight inline-flex items-center gap-2 ${
                    isOrangeWhite ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  <span>STAR EVENT</span>
                  <span
                    className={`px-2 py-0.5 rounded text-white text-sm sm:text-base font-black border ${
                      isOrangeWhite
                        ? 'bg-gradient-to-b from-[#FF8C00] to-[#EA580C] border-orange-300/60'
                        : 'bg-[#1A75FF] border-[#93C5FD]/35'
                    }`}
                  >
                    LIVE
                  </span>
                </a>
                <p
                  className={`text-xs sm:text-sm leading-relaxed ${
                    isOrangeWhite ? 'text-slate-600' : 'text-[#C7D8F8]/90'
                  }`}
                >
                  {STUDIO_CONTACT.promise[lang]}
                </p>
              </div>
            </div>

            <nav
              aria-label="Footer navigation"
              className={`flex flex-wrap items-center gap-5 sm:gap-6 text-xs sm:text-sm font-semibold ${
                isOrangeWhite ? 'text-slate-700' : 'text-blue-100/90'
              }`}
            >
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateHome('top');
                }}
                className={`transition-colors whitespace-nowrap ${
                  isOrangeWhite ? 'hover:text-[#EA580C]' : 'hover:text-[#60A5FA]'
                }`}
              >
                {UI_COPY.nav.home[lang]}
              </a>
              <a
                href="/services"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateServices();
                }}
                className={`transition-colors whitespace-nowrap ${
                  isOrangeWhite ? 'hover:text-[#EA580C]' : 'hover:text-[#60A5FA]'
                }`}
              >
                {UI_COPY.nav.services[lang]}
              </a>
              <a
                href="/overlays"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateOverlays();
                }}
                className={`transition-colors whitespace-nowrap ${
                  isOrangeWhite ? 'hover:text-[#EA580C]' : 'hover:text-[#60A5FA]'
                }`}
              >
                {UI_COPY.nav.studio[lang]}
              </a>
              <a
                href="/packages"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigatePackages();
                }}
                className={`transition-colors whitespace-nowrap ${
                  isOrangeWhite ? 'hover:text-[#EA580C]' : 'hover:text-[#60A5FA]'
                }`}
              >
                {UI_COPY.nav.packages[lang]}
              </a>
              <a
                href="/booking"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigateBooking();
                }}
                className={`transition-colors whitespace-nowrap ${
                  isOrangeWhite ? 'hover:text-[#EA580C]' : 'hover:text-[#60A5FA]'
                }`}
              >
                {UI_COPY.nav.book[lang]}
              </a>
            </nav>
          </div>

          <div
            className={`pt-6 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
              isOrangeWhite
                ? 'border-orange-200/80 text-slate-600'
                : 'border-[#3B82F6]/20 text-blue-100/75'
            }`}
          >
            <p
              className={`font-mono flex flex-wrap items-center gap-2 ${
                isOrangeWhite ? 'text-slate-700' : 'text-blue-100/85'
              }`}
            >
              <span>{STUDIO_CONTACT.domain}</span>
              <span
                aria-hidden="true"
                className={isOrangeWhite ? 'text-orange-400' : 'text-[#60A5FA]/60'}
              >
                ·
              </span>
              <a
                href={STUDIO_CONTACT.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 font-semibold transition-colors whitespace-nowrap ${
                  isOrangeWhite
                    ? 'text-slate-900 hover:text-[#EA580C]'
                    : 'text-white hover:text-[#60A5FA]'
                }`}
              >
                <Youtube
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isOrangeWhite ? 'text-[#EA580C]' : 'text-[#60A5FA]'
                  }`}
                  aria-hidden="true"
                />
                <span>YouTube ({STUDIO_CONTACT.youtubeHandle})</span>
              </a>
              {STUDIO_CONTACT.instagramAccounts.map((ig) => (
                <span key={ig.handle} className="inline-flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={isOrangeWhite ? 'text-orange-400' : 'text-[#60A5FA]/60'}
                  >
                    ·
                  </span>
                  <a
                    href={ig.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1.5 font-semibold transition-colors whitespace-nowrap ${
                      isOrangeWhite
                        ? 'text-slate-900 hover:text-[#EA580C]'
                        : 'text-white hover:text-[#60A5FA]'
                    }`}
                  >
                    <Instagram
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isOrangeWhite ? 'text-[#EA580C]' : 'text-[#60A5FA]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{ig.handle}</span>
                  </a>
                </span>
              ))}
            </p>
            <div
              className={`flex flex-wrap items-center gap-3 font-mono tabular-nums ${
                isOrangeWhite ? 'text-slate-700' : 'text-blue-100/85'
              }`}
            >
              <span>
                {lang === 'mr' ? 'संपर्क:' : lang === 'hi' ? 'संपर्क:' : lang === 'gu' ? 'સંપર્ક:' : 'Contact:'}{' '}
                <a
                  href={STUDIO_CONTACT.phoneHref}
                  className={`font-bold transition-colors ${
                    isOrangeWhite
                      ? 'text-[#EA580C] hover:text-slate-900'
                      : 'text-[#60A5FA] hover:text-white'
                  }`}
                >
                  {STUDIO_CONTACT.phoneDisplay}
                </a>{' '}
                · © {new Date().getFullYear()} {STUDIO_CONTACT.brand}
              </span>
              {onOpenOwnerAdmin && (
                <button
                  type="button"
                  onClick={onOpenOwnerAdmin}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                    isOrangeWhite
                      ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#C2410C] border border-[#FF8C00]/50'
                      : 'overlay-home-btn'
                  }`}
                >
                  <ShieldCheck
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isOrangeWhite ? 'text-[#EA580C]' : 'text-[#60A5FA]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Admin Panel</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </ScrollReveal>
    </footer>
  );
}
