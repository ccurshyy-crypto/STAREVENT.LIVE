import { type MouseEvent, useState } from 'react';
import { KeyRound, LockOpen, Menu, ShieldCheck, X } from 'lucide-react';
import { useOverlayAccess } from '../context/OverlayAccessContext';
import { Language, STUDIO_CONTACT, UI_COPY } from '../data/content';
import { LanguageSwitcher } from './LanguageSwitcher';

export type MainPageRoute = 'home' | 'services' | 'overlays' | 'kabaddi' | 'packages' | 'booking';

interface NavbarProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  currentPage: MainPageRoute;
  theme?: 'orange-white' | 'navy';
  onNavigateHome: (sectionId?: string) => void;
  onNavigateServices: () => void;
  onNavigateOverlays?: () => void;
  onNavigateKabaddi?: () => void;
  onNavigatePackages?: () => void;
  onNavigateBooking?: () => void;
  onOpenAccessModal: () => void;
  onOpenOwnerAdmin?: () => void;
}

export function Navbar({
  lang,
  onChangeLang,
  currentPage,
  theme = 'navy',
  onNavigateHome,
  onNavigateServices,
  onOpenAccessModal,
  onOpenOwnerAdmin,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [datesActive, setDatesActive] = useState(false);
  const { session, isUnlocked } = useOverlayAccess();
  const isOrangeWhite = theme === 'orange-white';

  const navItems: Array<{
    id: string;
    href: string;
    label: string;
    page?: MainPageRoute;
  }> = [
    { id: 'top', href: '/', label: UI_COPY.nav.home[lang], page: 'home' },
    {
      id: 'services',
      href: '/services',
      label:
        lang === 'mr'
          ? 'सेवा'
          : lang === 'hi'
            ? 'सेवा'
            : lang === 'gu'
              ? 'સેવા'
              : 'Service',
      page: 'services',
    },
    {
      id: 'booking-calendar',
      href: '/#booking-calendar',
      label: UI_COPY.nav.book[lang],
    },
  ];

  const loginLabel =
    lang === 'mr'
      ? 'लॉगिन'
      : lang === 'hi'
        ? 'लॉगिन'
        : lang === 'gu'
          ? 'લૉગિન'
          : 'Login';

  const handleNavClick = (
    e: MouseEvent<HTMLAnchorElement>,
    item: (typeof navItems)[number]
  ) => {
    e.preventDefault();
    setMobileOpen(false);
    if (item.id === 'booking-calendar') {
      setDatesActive(true);
      onNavigateHome('booking-calendar');
      return;
    }
    setDatesActive(false);
    if (item.page === 'home') {
      onNavigateHome('top');
    } else if (item.page === 'services') {
      onNavigateServices();
    } else {
      onNavigateHome(item.id);
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 border-b ${
        isOrangeWhite
          ? 'bg-white/96 backdrop-blur-md border-orange-200 shadow-[0_4px_18px_-8px_rgba(234,88,12,0.16)]'
          : 'topbar-animated-bg border-[#3B82F6]/35'
      }`}
    >
      {/* Subtle bottom accent beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
      >
        <div
          className={`h-full w-full ${
            isOrangeWhite
              ? 'bg-gradient-to-r from-orange-200/40 via-[#FF8C00] to-orange-200/40'
              : 'bg-gradient-to-r from-transparent via-[#60A5FA] via-50% to-[#1A75FF] opacity-90 topbar-beam-sweep'
          }`}
        />
      </div>

      <div className="relative z-10 max-w-[1440px] mx-auto min-h-[60px] sm:min-h-[68px] py-2 px-2.5 sm:px-4 lg:px-6 xl:px-8 flex items-center justify-between gap-2 lg:gap-3">
        {/* Zone 1: Star Event Live Brand */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setMobileOpen(false);
            setDatesActive(false);
            onNavigateHome('top');
          }}
          className={`inline-flex items-center gap-1.5 sm:gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 rounded-xl ${
            isOrangeWhite ? 'focus-visible:ring-[#FF8C00]' : 'focus-visible:ring-[#60A5FA]'
          }`}
        >
          <span
            className={`w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 sm:w-10 sm:h-10 xl:w-11 xl:h-11 rounded-full p-[1.5px] ring-2 flex items-center justify-center shrink-0 overflow-hidden ${
              isOrangeWhite
                ? 'bg-white ring-[#FF8C00] shadow-[0_4px_14px_rgba(234,88,12,0.28)]'
                : 'bg-[#040B29] ring-[#3B82F6]/85 shadow-[0_0_16px_rgba(26,117,255,0.45)]'
            }`}
          >
            <img
              src={STUDIO_CONTACT.logoImagePath}
              alt="Star Event Live Official Logo"
              loading="eager"
              decoding="async"
              className="w-full h-full object-cover rounded-full"
            />
          </span>
          <span className="flex flex-col leading-none shrink-0">
            <span className="font-display text-[13px] min-[380px]:text-[15px] sm:text-lg xl:text-xl font-black tracking-tight flex items-center gap-1 sm:gap-1.5 whitespace-nowrap">
              <span
                className={
                  isOrangeWhite
                    ? 'text-slate-900'
                    : 'text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]'
                }
              >
                STAR EVENT
              </span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded text-white text-[9px] min-[380px]:text-[10px] sm:text-xs font-black tracking-wide border shadow-sm shrink-0 ${
                  isOrangeWhite
                    ? 'bg-gradient-to-b from-[#FF8C00] to-[#EA580C] border-orange-300/60'
                    : 'bg-[#1A75FF] border-[#93C5FD]/40'
                }`}
              >
                LIVE
              </span>
            </span>
            <span
              className={`hidden sm:block font-mono text-[10px] tracking-wider mt-0.5 ${
                isOrangeWhite ? 'text-[#EA580C] font-semibold' : 'text-[#93C5FD]/80'
              }`}
            >
              starevent.live
            </span>
          </span>
        </a>

        {/* Zone 2: Desktop Navigation (Home, Service, Dates) */}
        <nav
          aria-label="Primary navigation"
          className={`hidden lg:flex items-center justify-center gap-5 xl:gap-7 2xl:gap-8 text-[13px] xl:text-sm font-semibold min-w-0 ${
            isOrangeWhite ? 'text-slate-800' : 'text-white'
          }`}
        >
          {navItems.map((item) => {
            const isActive =
              item.id === 'booking-calendar'
                ? currentPage === 'home' && datesActive
                : item.page === 'home'
                  ? currentPage === 'home' && !datesActive
                  : Boolean(item.page && currentPage === item.page);
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => handleNavClick(e, item)}
                className={`py-1.5 transition-colors duration-150 whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-none focus-visible:ring-2 ${
                  isOrangeWhite
                    ? isActive
                      ? 'text-[#EA580C] border-[#EA580C] font-bold focus-visible:ring-[#FF8C00]'
                      : 'text-slate-700 hover:text-[#EA580C] border-transparent hover:border-orange-300 focus-visible:ring-[#FF8C00]'
                    : isActive
                      ? 'text-[#60A5FA] border-[#1A75FF] focus-visible:ring-[#60A5FA]'
                      : 'text-white/95 hover:text-[#60A5FA] border-transparent hover:border-[#3B82F6]/80 focus-visible:ring-[#60A5FA]'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Language + Login + Admin (Owner Only) + Mobile Menu */}
        <div className="flex items-center gap-1 sm:gap-1.5 xl:gap-2 shrink-0">
          <LanguageSwitcher
            lang={lang}
            onChangeLang={onChangeLang}
            variant="dropdown"
            theme={theme}
          />

          <button
            type="button"
            onClick={onOpenAccessModal}
            className={`min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-bold rounded-xl transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 ${
              isOrangeWhite
                ? isUnlocked
                  ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#EA580C] border border-[#FF8C00]/55 focus-visible:ring-[#FF8C00]'
                  : 'bg-gradient-to-b from-[#FF9514] via-[#FF8C00] to-[#EA580C] hover:brightness-105 text-white border border-orange-300/60 shadow-[0_6px_16px_-4px_rgba(234,88,12,0.52)] focus-visible:ring-[#FF8C00]'
                : isUnlocked
                  ? 'bg-[#0B1F5C] hover:bg-[#122D7E] text-[#BFDBFE] border border-[#3B82F6]/50 focus-visible:ring-[#60A5FA]'
                  : 'btn-primary-pro text-white focus-visible:ring-[#60A5FA]'
            }`}
          >
            {isUnlocked && session ? (
              <>
                <LockOpen
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isOrangeWhite ? 'text-[#EA580C]' : 'text-[#60A5FA]'
                  }`}
                  aria-hidden="true"
                />
                <span className="max-w-[68px] min-[420px]:max-w-[90px] lg:max-w-[100px] xl:max-w-[120px] truncate font-mono text-[11px] sm:text-xs">
                  {session.accessId}
                </span>
              </>
            ) : (
              <>
                <KeyRound className="w-3.5 h-3.5 text-white shrink-0" aria-hidden="true" />
                <span>{loginLabel}</span>
              </>
            )}
          </button>

          {onOpenOwnerAdmin && (
            <button
              type="button"
              onClick={onOpenOwnerAdmin}
              className={`min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-extrabold rounded-xl border transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 ${
                isOrangeWhite
                  ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#C2410C] border-[#FF8C00]/55 focus-visible:ring-[#FF8C00]'
                  : 'bg-[#0A1952] hover:bg-[#112878] text-[#93C5FD] border-[#3B82F6]/55 focus-visible:ring-[#60A5FA]'
              }`}
            >
              <ShieldCheck
                className={`w-3.5 h-3.5 shrink-0 ${
                  isOrangeWhite ? 'text-[#EA580C]' : 'text-[#60A5FA]'
                }`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Admin Panel</span>
              <span className="sm:hidden">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className={`lg:hidden inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 ${
              isOrangeWhite
                ? 'border-orange-200 bg-[#FFF7ED] text-[#EA580C] hover:bg-[#FFEDD5] focus-visible:ring-[#FF8C00]'
                : 'border-[#3B82F6]/35 bg-[#0A1952]/70 text-blue-100 hover:text-white hover:border-[#60A5FA] focus-visible:ring-[#60A5FA]'
            }`}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile & Tablet Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className={`lg:hidden backdrop-blur-md border-t px-4 py-4 space-y-1.5 shadow-2xl ${
            isOrangeWhite
              ? 'bg-white/98 border-orange-200'
              : 'bg-[#040C30]/98 border-[#3B82F6]/30'
          }`}
        >
          {navItems.map((item) => {
            const isActive =
              item.id === 'booking-calendar'
                ? currentPage === 'home' && datesActive
                : item.page === 'home'
                  ? currentPage === 'home' && !datesActive
                  : Boolean(item.page && currentPage === item.page);
            return (
              <a
                key={item.id}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => handleNavClick(e, item)}
                className={`block min-h-[44px] px-4 py-2.5 text-base font-semibold rounded-xl transition-colors ${
                  isOrangeWhite
                    ? isActive
                      ? 'text-[#EA580C] bg-[#FFF3E0] border border-[#FF8C00]/45'
                      : 'text-slate-700 hover:text-[#EA580C] hover:bg-[#FFF7ED]'
                    : isActive
                      ? 'text-white bg-[#1A75FF]/20 border border-[#3B82F6]/50'
                      : 'text-blue-100 hover:text-white hover:bg-[#1A75FF]/12'
                }`}
              >
                {item.label}
              </a>
            );
          })}

          <div
            className={`pt-2 border-t space-y-2 ${
              isOrangeWhite ? 'border-orange-200' : 'border-[#3B82F6]/20'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAccessModal();
              }}
              className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl ${
                isOrangeWhite
                  ? 'bg-gradient-to-b from-[#FF9514] via-[#FF8C00] to-[#EA580C] text-white shadow-md'
                  : 'btn-primary-pro text-white'
              }`}
            >
              {isUnlocked && session ? (
                <>
                  <LockOpen className="w-4 h-4 text-white" aria-hidden="true" />
                  <span>{session.accessId}</span>
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4 text-white" aria-hidden="true" />
                  <span>{loginLabel}</span>
                </>
              )}
            </button>

            {onOpenOwnerAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenOwnerAdmin();
                }}
                className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-extrabold rounded-xl border ${
                  isOrangeWhite
                    ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#C2410C] border-[#FF8C00]/55'
                    : 'bg-[#0A1952] hover:bg-[#112878] text-[#93C5FD] border-[#3B82F6]/55'
                }`}
              >
                <ShieldCheck
                  className={`w-4 h-4 ${isOrangeWhite ? 'text-[#EA580C]' : 'text-[#60A5FA]'}`}
                  aria-hidden="true"
                />
                <span>Admin Panel</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
