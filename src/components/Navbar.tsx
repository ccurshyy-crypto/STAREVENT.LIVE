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
  onNavigateHome,
  onNavigateServices,
  onOpenAccessModal,
  onOpenOwnerAdmin,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [datesActive, setDatesActive] = useState(false);
  const { session, isUnlocked } = useOverlayAccess();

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
    <header className="sticky top-0 z-40 topbar-animated-bg border-b border-[#3B82F6]/35">
      {/* Subtle animated electric-blue bottom accent beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
      >
        <div className="h-full w-1/2 bg-gradient-to-r from-transparent via-[#60A5FA] via-50% to-[#1A75FF] opacity-90 topbar-beam-sweep" />
      </div>

      <div className="relative z-10 max-w-[1440px] mx-auto min-h-[58px] sm:min-h-[68px] py-1.5 sm:py-2 px-2 sm:px-4 lg:px-6 xl:px-8 flex items-center justify-between gap-1.5 sm:gap-2 lg:gap-3">
        {/* Zone 1: Star Event Live Brand */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setMobileOpen(false);
            setDatesActive(false);
            onNavigateHome('top');
          }}
          className="inline-flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] rounded-xl"
        >
          <span className="w-7 h-7 min-[380px]:w-8 min-[380px]:h-8 sm:w-10 sm:h-10 xl:w-11 xl:h-11 rounded-full bg-[#040B29] p-[1.5px] ring-2 ring-[#3B82F6]/85 shadow-[0_0_16px_rgba(26,117,255,0.45)] flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={STUDIO_CONTACT.logoImagePath}
              alt="Star Event Live Official Logo"
              loading="eager"
              decoding="async"
              className="w-full h-full object-cover rounded-full"
            />
          </span>
          <span className="flex flex-col leading-none min-w-0">
            <span className="font-display text-[11px] min-[380px]:text-[13px] min-[430px]:text-[15px] sm:text-lg xl:text-xl font-black tracking-tight flex items-center gap-1 sm:gap-1.5 whitespace-nowrap">
              <span className="text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]">STAR EVENT</span>
              <span className="inline-flex items-center px-1 min-[380px]:px-1.5 py-0.5 rounded bg-[#1A75FF] text-white text-[8px] min-[380px]:text-[9px] sm:text-xs font-black tracking-wide border border-[#93C5FD]/40 shadow-sm shrink-0">
                LIVE
              </span>
            </span>
            <span className="hidden sm:block font-mono text-[10px] text-[#93C5FD]/80 tracking-wider mt-0.5">
              starevent.live
            </span>
          </span>
        </a>

        {/* Zone 2: Desktop Navigation (Home, Service, Dates) */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center justify-center gap-5 xl:gap-7 2xl:gap-8 text-[13px] xl:text-sm font-semibold text-white min-w-0"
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
                className={`py-1.5 transition-colors duration-150 whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
                  isActive
                    ? 'text-[#60A5FA] border-[#1A75FF]'
                    : 'text-white/95 hover:text-[#60A5FA] border-transparent hover:border-[#3B82F6]/80'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Language + Login + Admin (Owner Only) + Mobile Menu */}
        <div className="flex items-center gap-1 sm:gap-1.5 xl:gap-2 shrink-0">
          <LanguageSwitcher lang={lang} onChangeLang={onChangeLang} variant="dropdown" />

          <button
            type="button"
            onClick={onOpenAccessModal}
            className={`min-h-[34px] sm:min-h-[38px] inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-sm font-bold rounded-xl transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
              isUnlocked
                ? 'bg-[#0B1F5C] hover:bg-[#122D7E] text-[#BFDBFE] border border-[#3B82F6]/50'
                : 'btn-primary-pro text-white'
            }`}
          >
            {isUnlocked && session ? (
              <>
                <LockOpen className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" aria-hidden="true" />
                <span className="max-w-[52px] min-[400px]:max-w-[82px] lg:max-w-[100px] xl:max-w-[120px] truncate font-mono text-[10px] sm:text-xs">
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
              aria-label="Admin Panel"
              title="Admin Panel"
              className="min-h-[34px] sm:min-h-[38px] inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 text-xs font-extrabold rounded-xl bg-[#0A1952] hover:bg-[#112878] text-[#93C5FD] border border-[#3B82F6]/55 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Admin Panel</span>
              <span className="hidden min-[460px]:inline sm:hidden">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 sm:w-10 sm:h-10 rounded-xl border border-[#3B82F6]/35 bg-[#0A1952]/70 text-blue-100 hover:text-white hover:border-[#60A5FA] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
          >
            {mobileOpen ? <X className="w-4 h-4 sm:w-5 sm:h-5" /> : <Menu className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile & Tablet Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden bg-[#040C30] border-t border-[#3B82F6]/30 px-4 py-4 space-y-1.5 shadow-2xl"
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
                  isActive
                    ? 'text-white bg-[#1A75FF]/20 border border-[#3B82F6]/50'
                    : 'text-blue-100 hover:text-white hover:bg-[#1A75FF]/12'
                }`}
              >
                {item.label}
              </a>
            );
          })}

          <div className="pt-2 border-t border-[#3B82F6]/20 space-y-2">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAccessModal();
              }}
              className="btn-primary-pro w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl"
            >
              {isUnlocked && session ? (
                <>
                  <LockOpen className="w-4 h-4 text-[#BFDBFE]" aria-hidden="true" />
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
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-extrabold rounded-xl bg-[#0A1952] hover:bg-[#112878] text-[#93C5FD] border border-[#3B82F6]/55"
              >
                <ShieldCheck className="w-4 h-4 text-[#60A5FA]" aria-hidden="true" />
                <span>Admin Panel</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
