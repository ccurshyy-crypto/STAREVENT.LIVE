import { useEffect, useState } from 'react';
import { BookingCalendarSection } from './components/BookingCalendarSection';
import { BookingPage } from './components/BookingPage';
import { BookingSection } from './components/BookingSection';
import { BroadcastStingerSection } from './components/BroadcastStingerSection';
import { Footer } from './components/Footer';
import { HeroSection } from './components/HeroSection';
import { HomeAnimatedBackground } from './components/HomeAnimatedBackground';
import { Navbar, MainPageRoute } from './components/Navbar';
import { NewThemesShowcaseSection } from './components/NewThemesShowcaseSection';
import { KabaddiThemesShowcaseSection } from './components/KabaddiThemesShowcaseSection';
import { OverlayAccessModal } from './components/OverlayAccessModal';
import { OverlaysPage } from './components/OverlaysPage';
import { PackagesPage } from './components/PackagesPage';
import { PartnerAdSection } from './components/PartnerAdSection';
import { ServicesPage } from './components/ServicesPage';
import { SoftwareOffersSection } from './components/SoftwareOffersSection';
import { StingerOverlaysOfferSection } from './components/StingerOverlaysOfferSection';
import { StudioSpotlightSection } from './components/StudioSpotlightSection';
import { OwnerAdminPage } from './components/OwnerAdminPage';
import { StandaloneOverlayPage } from './components/cricket/StandaloneOverlayPage';
import { StandaloneAuctionOverlayPage } from './components/cricket/StandaloneAuctionOverlayPage';
import { StandaloneAuctionTvPage } from './components/cricket/StandaloneAuctionTvPage';
import { StandaloneAuctionBroadcastPage } from './components/auction/StandaloneAuctionBroadcastPage';
import { StandaloneAuctionTvDisplayPage } from './components/auction/StandaloneAuctionTvDisplayPage';
import {
  AUCTION_BROADCAST_SCREENS,
  AUCTION_TV_SCREENS,
  type AuctionBroadcastScreen,
  type AuctionTvScreen,
} from './types/auctionSystem';
import { KabaddiControlDashboard } from './components/kabaddi/KabaddiControlDashboard';
import { StandaloneKabaddiOverlayPage } from './components/kabaddi/StandaloneKabaddiOverlayPage';
import { StandaloneWeddingOverlayPage } from './components/wedding/StandaloneWeddingOverlayPage';
import { WeddingFrameShowcaseSection } from './components/wedding/WeddingFrameShowcaseSection';
import { useOverlayAccess } from './context/OverlayAccessContext';
import { EventCategoryId, Language } from './data/content';
import type { KabaddiOverlayThemeId } from './types/kabaddi';

type PageRoute = MainPageRoute;

function isStandaloneOverlayRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/overlay\/?$/i.test(window.location.pathname);
}

function isStandaloneKabaddiOverlayRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/kabaddi-overlay\/?$/i.test(window.location.pathname);
}

function isStandaloneWeddingOverlayRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/wedding-overlay\/?$/i.test(window.location.pathname);
}

function isStandaloneAuctionOverlayRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/auction-overlay\/?$/i.test(window.location.pathname);
}

function isStandaloneAuctionTvRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/auction-tv\/?$/i.test(window.location.pathname);
}

const VALID_BROADCAST_SLUGS = new Set<string>(AUCTION_BROADCAST_SCREENS.map((s) => s.pathSlug));
const VALID_TV_SLUGS = new Set<string>(AUCTION_TV_SCREENS.map((s) => s.pathSlug));

function parseAuctionSystemRoute():
  | { kind: 'broadcast'; screen: AuctionBroadcastScreen; auctionId: string }
  | { kind: 'tv'; screen: AuctionTvScreen; auctionId: string }
  | null {
  if (typeof window === 'undefined') return null;
  const path = window.location.pathname.replace(/\/+$/, '');
  const tvMatch = path.match(/^\/auction\/tv\/([^/]+)(?:\/([^/]+))?$/i);
  if (tvMatch) {
    const auctionId = decodeURIComponent(tvMatch[1] || 'STAR-AUCTION');
    const rawScreen = (tvMatch[2] || 'main').toLowerCase();
    const screen = (VALID_TV_SLUGS.has(rawScreen) ? rawScreen : 'main') as AuctionTvScreen;
    return { kind: 'tv', auctionId, screen };
  }
  const bcMatch = path.match(/^\/auction\/([^/]+)\/([^/]+)$/i);
  if (bcMatch) {
    const rawScreen = (bcMatch[1] || 'live').toLowerCase();
    if (VALID_BROADCAST_SLUGS.has(rawScreen)) {
      const auctionId = decodeURIComponent(bcMatch[2] || 'STAR-AUCTION');
      return { kind: 'broadcast', screen: rawScreen as AuctionBroadcastScreen, auctionId };
    }
  }
  return null;
}

function isOwnerAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  if (/^\/(owner-admin|admin)(\/.*)?$/i.test(window.location.pathname)) return true;
  if (window.location.pathname === '/' && !window.location.hash) {
    try {
      return window.sessionStorage.getItem('starevent_last_page_v1') === 'owner-admin';
    } catch {
      return false;
    }
  }
  return false;
}

function getOverlayUidFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('id') || params.get('uid') || '').trim();
}

function getOverlayMatchIdFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('match') || params.get('matchId') || '').trim();
}

function getInitialPage(): PageRoute {
  if (typeof window === 'undefined') return 'home';
  if (window.location.pathname.startsWith('/services')) return 'services';
  if (
    window.location.pathname.startsWith('/overlays') ||
    window.location.pathname.startsWith('/control')
  ) {
    return 'overlays';
  }
  if (window.location.pathname.startsWith('/kabaddi')) return 'kabaddi';
  if (window.location.pathname.startsWith('/packages')) return 'packages';
  if (window.location.pathname.startsWith('/booking')) return 'booking';
  if (!window.location.hash) {
    try {
      const saved = window.sessionStorage.getItem('starevent_last_page_v1');
      if (
        saved === 'home' ||
        saved === 'services' ||
        saved === 'overlays' ||
        saved === 'kabaddi' ||
        saved === 'packages' ||
        saved === 'booking'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
  }
  return 'home';
}

export default function App() {
  const [standaloneOverlay, setStandaloneOverlay] = useState<boolean>(() =>
    isStandaloneOverlayRoute()
  );
  const [standaloneKabaddiOverlay, setStandaloneKabaddiOverlay] = useState<boolean>(() =>
    isStandaloneKabaddiOverlayRoute()
  );
  const [standaloneWeddingOverlay, setStandaloneWeddingOverlay] = useState<boolean>(() =>
    isStandaloneWeddingOverlayRoute()
  );
  const [standaloneAuctionOverlay, setStandaloneAuctionOverlay] = useState<boolean>(() =>
    isStandaloneAuctionOverlayRoute()
  );
  const [standaloneAuctionTv, setStandaloneAuctionTv] = useState<boolean>(() =>
    isStandaloneAuctionTvRoute()
  );
  const [auctionSystemRoute, setAuctionSystemRoute] = useState(() =>
    parseAuctionSystemRoute()
  );
  const [ownerAdminRoute, setOwnerAdminRoute] = useState<boolean>(() =>
    isOwnerAdminRoute()
  );
  const [overlayUid, setOverlayUid] = useState<string>(() => getOverlayUidFromUrl());
  const [overlayMatchId, setOverlayMatchId] = useState<string>(() =>
    getOverlayMatchIdFromUrl()
  );
  const [lang, setLang] = useState<Language>('en');
  const [currentPage, setCurrentPage] = useState<PageRoute>(() => getInitialPage());
  const [selectedEvent, setSelectedEvent] = useState<EventCategoryId>('kabaddi');
  const [selectedPackageId, setSelectedPackageId] = useState<string>('multi-cam-pro');
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([]);
  const [selectedBookingDate, setSelectedBookingDate] = useState<string>('');
  const [selectedKabaddiTheme, setSelectedKabaddiTheme] = useState<
    KabaddiOverlayThemeId | undefined
  >(undefined);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const { session, isUnlocked, isOwnerAccount, ownerGateToken } = useOverlayAccess();
  const isDashboardFullscreen = currentPage === 'overlays' && isUnlocked;

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (
      standaloneOverlay ||
      standaloneKabaddiOverlay ||
      standaloneAuctionOverlay ||
      standaloneAuctionTv
    ) {
      return;
    }
    try {
      window.sessionStorage.setItem(
        'starevent_last_page_v1',
        ownerAdminRoute ? 'owner-admin' : currentPage
      );
    } catch {
      // ignore storage errors
    }
    if (window.location.pathname === '/' && !window.location.hash) {
      const targetPath = ownerAdminRoute
        ? '/owner-admin'
        : currentPage !== 'home'
          ? `/${currentPage}`
          : '';
      if (targetPath) {
        window.history.replaceState({}, '', targetPath);
      }
    }
  }, [
    currentPage,
    ownerAdminRoute,
    standaloneOverlay,
    standaloneKabaddiOverlay,
    standaloneAuctionOverlay,
    standaloneAuctionTv,
  ]);

  useEffect(() => {
    if (
      !standaloneOverlay &&
      !standaloneKabaddiOverlay &&
      !standaloneAuctionOverlay &&
      !standaloneAuctionTv
    ) {
      document.documentElement.classList.remove(
        'overlay-transparent',
        'overlay-chroma-green',
        'overlay-chroma-blue'
      );
      document.body.classList.remove(
        'overlay-transparent',
        'overlay-chroma-green',
        'overlay-chroma-blue'
      );
      document.documentElement.style.overflow = '';
      document.documentElement.style.height = '';
      document.body.style.overflow = '';
      document.body.style.height = '';
    }
  }, [
    standaloneOverlay,
    standaloneKabaddiOverlay,
    standaloneWeddingOverlay,
    standaloneAuctionOverlay,
    standaloneAuctionTv,
    currentPage,
    ownerAdminRoute,
  ]);

  useEffect(() => {
    const handlePopState = () => {
      setStandaloneOverlay(isStandaloneOverlayRoute());
      setStandaloneKabaddiOverlay(isStandaloneKabaddiOverlayRoute());
      setStandaloneWeddingOverlay(isStandaloneWeddingOverlayRoute());
      setStandaloneAuctionOverlay(isStandaloneAuctionOverlayRoute());
      setStandaloneAuctionTv(isStandaloneAuctionTvRoute());
      setAuctionSystemRoute(parseAuctionSystemRoute());
      setOwnerAdminRoute(isOwnerAdminRoute());
      setOverlayUid(getOverlayUidFromUrl());
      setOverlayMatchId(getOverlayMatchIdFromUrl());
      setCurrentPage(getInitialPage());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const navigateToOverlays = () => {
    const isPageChange = currentPage !== 'overlays';
    if (window.location.pathname !== '/overlays') {
      window.history.pushState({}, '', '/overlays');
    }
    setCurrentPage('overlays');
    if (isPageChange) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const navigateToKabaddi = (themeId?: KabaddiOverlayThemeId) => {
    if (themeId) {
      setSelectedKabaddiTheme(themeId);
    }
    const isPageChange = currentPage !== 'kabaddi';
    if (window.location.pathname !== '/kabaddi') {
      window.history.pushState({}, '', '/kabaddi');
    }
    setCurrentPage('kabaddi');
    if (isPageChange) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const navigateToServices = () => {
    const isPageChange = currentPage !== 'services';
    if (window.location.pathname !== '/services') {
      window.history.pushState({}, '', '/services');
    }
    setCurrentPage('services');
    if (isPageChange) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const navigateToPackages = () => {
    const isPageChange = currentPage !== 'packages';
    if (window.location.pathname !== '/packages') {
      window.history.pushState({}, '', '/packages');
    }
    setCurrentPage('packages');
    if (isPageChange) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const navigateToBooking = () => {
    const isPageChange = currentPage !== 'booking';
    if (window.location.pathname !== '/booking') {
      window.history.pushState({}, '', '/booking');
    }
    setCurrentPage('booking');
    if (isPageChange) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const navigateHome = (sectionId?: string) => {
    setOwnerAdminRoute(false);
    setStandaloneOverlay(false);
    setStandaloneKabaddiOverlay(false);
    setStandaloneWeddingOverlay(false);
    setStandaloneAuctionOverlay(false);
    setStandaloneAuctionTv(false);
    const wasOnHome =
      currentPage === 'home' &&
      !ownerAdminRoute &&
      !standaloneOverlay &&
      !standaloneKabaddiOverlay &&
      !standaloneWeddingOverlay &&
      !standaloneAuctionOverlay &&
      !standaloneAuctionTv;
    const targetUrl = sectionId && sectionId !== 'top' ? `/#${sectionId}` : '/';
    if (
      window.location.pathname !== '/' ||
      (sectionId && window.location.hash !== `#${sectionId}`)
    ) {
      window.history.pushState({}, '', targetUrl);
    }

    if (!wasOnHome) {
      setCurrentPage('home');
      window.setTimeout(() => {
        if (!sectionId || sectionId === 'top') {
          window.scrollTo({ top: 0, behavior: 'auto' });
        } else {
          scrollToSection(sectionId);
        }
      }, 60);
    } else if (!sectionId || sectionId === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      scrollToSection(sectionId);
    }
  };

  const handleBookEvent = (category: EventCategoryId) => {
    setSelectedEvent(category);
    if (category === 'cricket' || category === 'kabaddi') {
      setSelectedPackageId('cricket-tournament');
    } else if (category === 'wedding' || category === 'other') {
      setSelectedPackageId('multi-cam-pro');
    } else {
      setSelectedPackageId('single-cam-live');
    }
    navigateToBooking();
  };

  const handleToggleAddOn = (addonId: string) => {
    setSelectedAddOns((prev) =>
      prev.includes(addonId) ? prev.filter((id) => id !== addonId) : [...prev, addonId]
    );
  };

  const handleSelectPackage = (packageId: string) => {
    setSelectedPackageId(packageId);
    navigateToBooking();
  };

  const handleSelectDateForBooking = (isoDate: string) => {
    setSelectedBookingDate(isoDate);
  };

  const handleOpenAccessModal = () => {
    setAccessModalOpen(true);
  };

  const navigateToOwnerAdmin = () => {
    setAccessModalOpen(false);
    setStandaloneOverlay(false);
    setStandaloneKabaddiOverlay(false);
    setStandaloneAuctionOverlay(false);
    if (window.location.pathname !== '/owner-admin') {
      window.history.pushState({}, '', '/owner-admin');
    }
    setOwnerAdminRoute(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (standaloneOverlay) {
    return (
      <StandaloneOverlayPage
        uid={overlayUid}
        matchId={overlayMatchId || undefined}
      />
    );
  }

  if (standaloneKabaddiOverlay) {
    return <StandaloneKabaddiOverlayPage uid={overlayUid || 'STAR-KABADDI'} />;
  }

  if (standaloneWeddingOverlay) {
    return <StandaloneWeddingOverlayPage uid={overlayUid || 'STAR-WEDDING'} />;
  }

  if (auctionSystemRoute?.kind === 'broadcast') {
    return (
      <StandaloneAuctionBroadcastPage
        auctionId={auctionSystemRoute.auctionId}
        screen={auctionSystemRoute.screen}
      />
    );
  }

  if (auctionSystemRoute?.kind === 'tv') {
    return (
      <StandaloneAuctionTvDisplayPage
        auctionId={auctionSystemRoute.auctionId}
        screen={auctionSystemRoute.screen}
      />
    );
  }

  if (standaloneAuctionOverlay) {
    return <StandaloneAuctionOverlayPage uid={overlayUid || 'STAR-AUCTION'} />;
  }

  if (standaloneAuctionTv) {
    return <StandaloneAuctionTvPage uid={overlayUid || 'STAR-AUCTION'} />;
  }

  if (ownerAdminRoute) {
    return (
      <OwnerAdminPage
        ownerGateToken={ownerGateToken}
        onBackHome={() => navigateHome('top')}
      />
    );
  }

  const isPublicHomeOrangeWhite = currentPage === 'home' && !isDashboardFullscreen;

  return (
    <div
      className={`relative min-h-screen flex flex-col overflow-x-clip ${
        isPublicHomeOrangeWhite
          ? 'home-orange-white bg-[#0A0507] text-slate-900'
          : 'site-animated-ui bg-[#030A2B] text-white'
      }`}
    >
      {!isDashboardFullscreen && (
        <HomeAnimatedBackground variant={isPublicHomeOrangeWhite ? 'orange-white' : 'navy'} />
      )}

      {!isDashboardFullscreen && (
        <Navbar
          lang={lang}
          onChangeLang={setLang}
          currentPage={currentPage}
          theme={isPublicHomeOrangeWhite ? 'orange-white' : 'navy'}
          onNavigateHome={navigateHome}
          onNavigateServices={navigateToServices}
          onNavigateOverlays={navigateToOverlays}
          onNavigateKabaddi={() => navigateToKabaddi()}
          onNavigatePackages={navigateToPackages}
          onNavigateBooking={navigateToBooking}
          onOpenAccessModal={handleOpenAccessModal}
          onOpenOwnerAdmin={isOwnerAccount ? navigateToOwnerAdmin : undefined}
        />
      )}

      <main className="relative z-10 flex-1">
        <div key={currentPage} className="page-transition-enter">
          {currentPage === 'services' ? (
            <ServicesPage
              lang={lang}
              onBookEvent={handleBookEvent}
              onBackHome={() => navigateHome('top')}
            />
          ) : currentPage === 'overlays' ? (
            <OverlaysPage
              lang={lang}
              onBackHome={() => navigateHome('top')}
              onOpenOwnerAdmin={isOwnerAccount ? navigateToOwnerAdmin : undefined}
            />
          ) : currentPage === 'kabaddi' ? (
            <KabaddiControlDashboard
              uid={session?.accessId || 'STAR-KABADDI'}
              onBackHome={() => navigateHome('top')}
              initialTheme={selectedKabaddiTheme}
            />
          ) : currentPage === 'packages' ? (
            <PackagesPage
              lang={lang}
              selectedPackageId={selectedPackageId}
              selectedAddOns={selectedAddOns}
              onToggleAddOn={handleToggleAddOn}
              onSelectPackage={handleSelectPackage}
              onBackHome={() => navigateHome('top')}
              onGoToBooking={navigateToBooking}
            />
          ) : currentPage === 'booking' ? (
            <BookingPage
              lang={lang}
              selectedEvent={selectedEvent}
              onChangeEvent={setSelectedEvent}
              selectedPackageId={selectedPackageId}
              onChangePackage={setSelectedPackageId}
              selectedAddOns={selectedAddOns}
              selectedDate={selectedBookingDate}
              onChangeDate={setSelectedBookingDate}
              onOpenPackages={navigateToPackages}
              onBackHome={() => navigateHome('top')}
            />
          ) : (
            <>
              <HeroSection
                lang={lang}
                onOpenOverlays={navigateToOverlays}
              />

              <StingerOverlaysOfferSection
                lang={lang}
                onOpenOverlays={navigateToOverlays}
              />

              <NewThemesShowcaseSection
                lang={lang}
                onOpenOverlays={navigateToOverlays}
              />

              <KabaddiThemesShowcaseSection
                lang={lang}
                onOpenKabaddi={navigateToKabaddi}
              />

              <WeddingFrameShowcaseSection
                lang={lang}
                onOpenStudio={navigateToOverlays}
              />

              <SoftwareOffersSection lang={lang} />

              <BookingCalendarSection
                lang={lang}
                heading="BOOKING UR ORDER"
                onSelectDateForBooking={handleSelectDateForBooking}
              />

              <PartnerAdSection
                lang={lang}
                onBookNow={navigateToBooking}
              />

              <StudioSpotlightSection
                lang={lang}
                onBookNow={navigateToBooking}
              />

              <BroadcastStingerSection
                lang={lang}
                onOpenOverlays={navigateToOverlays}
              />

              <BookingSection
                lang={lang}
                selectedEvent={selectedEvent}
                onChangeEvent={setSelectedEvent}
                selectedPackageId={selectedPackageId}
                onChangePackage={setSelectedPackageId}
                selectedAddOns={selectedAddOns}
                selectedDate={selectedBookingDate}
                onChangeDate={setSelectedBookingDate}
                onOpenPackages={navigateToPackages}
              />
            </>
          )}
        </div>
      </main>

      {!isDashboardFullscreen && (
        <Footer
          lang={lang}
          theme={isPublicHomeOrangeWhite ? 'orange-white' : 'navy'}
          onNavigateHome={navigateHome}
          onNavigateServices={navigateToServices}
          onNavigateOverlays={navigateToOverlays}
          onNavigatePackages={navigateToPackages}
          onNavigateBooking={navigateToBooking}
          onOpenOwnerAdmin={isOwnerAccount ? navigateToOwnerAdmin : undefined}
        />
      )}

      <OverlayAccessModal
        open={accessModalOpen}
        onClose={() => setAccessModalOpen(false)}
        onUnlockedSuccess={navigateToOverlays}
        onOpenOwnerAdmin={isOwnerAccount ? navigateToOwnerAdmin : undefined}
      />
    </div>
  );
}
