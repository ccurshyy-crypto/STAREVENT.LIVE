import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Calculator,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Gavel,
  Home,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Palette,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Table2,
  Trophy,
  Tv,
  UserCircle,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  getSessionCloudUserKey,
  UnlockedOverlaySession,
} from '../../context/OverlayAccessContext';
import {
  getActiveTournament,
  isMatchEffectivelyCompleted,
  isMatchTournamentExpired,
  TOURNAMENT_EXPIRED_MESSAGE,
} from '../../data/cricketSampleData';
import { useCricketSuiteStore } from '../../hooks/useCricketSuiteStore';
import { SidebarRoute } from '../../types/cricketSuite';
import { CricketHomeView } from './CricketHomeView';
import { MatchListView } from './MatchListView';
import { ScoringDashboardView } from './ScoringDashboardView';
import { SidebarToolsViews } from './SidebarToolsViews';
import type { AccountSectionTab } from './UserAccountBillingView';
import { TeamManagerView } from './TeamManagerView';
import { TournamentManagerView } from './TournamentManagerView';
import { AuctionScoreboardStudioView } from './AuctionScoreboardStudioView';
import { AuctionLockGate } from './AuctionLockGate';
import {
  AUCTION_UNLOCK_THEME_ID,
  getCustomThemeFixedPriceInr,
  hasCarbonRedEarlyAccess,
  hasWeddingFrameAdminAccess,
  isAdminGrantedAuctionUser,
  useThemeQrUnlocks,
  WEDDING_FRAME_PRICE_PER_DAY_INR,
  WEDDING_FRAME_THEME_ID,
} from '../../lib/themeQrUnlock';
import { TvOverlayControllerView } from './TvOverlayControllerView';
import { MatchSummaryStudioView } from './MatchSummaryStudioView';
import { KabaddiControlDashboard } from '../kabaddi/KabaddiControlDashboard';
import { WeddingFrameStudioView } from '../wedding/WeddingFrameStudioView';
import { FirebaseErrorBoundary } from '../FirebaseErrorBoundary';
import { toSafeErrorMessage, toSafeText } from '../../lib/safeRender';

interface CricketSuiteAppProps {
  session: UnlockedOverlaySession;
  onLogout: () => void;
  onBackHome: () => void;
  onOpenOwnerAdmin?: () => void;
}

export function CricketSuiteApp({
  session,
  onLogout,
  onBackHome,
  onOpenOwnerAdmin,
}: CricketSuiteAppProps) {
  const {
    uid,
    canonicalRoomId,
    state,
    loadStatus,
    loadError,
    firebaseUser,
    firestoreStatus,
    rtdbStatus,
    rtdbError,
    rtdbLastUpdatedAt,
    lastSyncLatencyMs,
    lastSyncedAt,
    lastSyncSource,
    connectFirebaseLive,
    updateState,
    flushCloudSave,
    resetDemoData,
    retryLoad,
    syncNow,
  } = useCricketSuiteStore(
    session.accessId,
    session.label || undefined,
    getSessionCloudUserKey(session),
    session.email ? [session.email] : undefined
  );

  const auctionUnlockScopeId = getSessionCloudUserKey(session) || uid;
  const {
    userId: auctionUnlockUserId,
    loading: auctionUnlockLoading,
    isThemeActive: isUnlockItemActive,
    getThemeEntry: getUnlockItemEntry,
    refreshUnlocks: refreshAuctionUnlocks,
  } = useThemeQrUnlocks(auctionUnlockScopeId);
  const isAuctionAdminGranted =
    isAdminGrantedAuctionUser(auctionUnlockUserId) ||
    isAdminGrantedAuctionUser(auctionUnlockScopeId) ||
    isAdminGrantedAuctionUser(session.accessId) ||
    isAdminGrantedAuctionUser(state.uid);
  const isAuctionUnlocked =
    isAuctionAdminGranted || isUnlockItemActive(AUCTION_UNLOCK_THEME_ID);

  const VALID_ROUTES: readonly SidebarRoute[] = useMemo(
    () => [
      'home',
      'kabaddi',
      'wedding-frame',
      'tournament',
      'tournament-groups',
      'tournament-teams',
      'tournament-auction',
      'team',
      'match',
      'match-summary',
      'scoring',
      'overlay',
      'point-table',
      'runrate',
      'player-position',
      'theme',
      'statistics',
      'setting',
      'account',
    ],
    []
  );

  const routeStorageKey = `starevent_active_route_v1:${uid}`;
  const summaryMatchStorageKey = `starevent_summary_match_v1:${uid}`;

  const [activeRoute, setActiveRoute] = useState<SidebarRoute>(() => {
    if (typeof window === 'undefined') return 'home';
    try {
      const stored = window.localStorage.getItem(`starevent_active_route_v1:${uid}`);
      if (stored && (VALID_ROUTES as readonly string[]).includes(stored)) {
        return stored as SidebarRoute;
      }
    } catch {
      // ignore storage read error
    }
    return 'home';
  });

  const [activeSummaryMatchId, setActiveSummaryMatchId] = useState<string | undefined>(() => {
    if (typeof window === 'undefined') return undefined;
    try {
      return window.localStorage.getItem(`starevent_summary_match_v1:${uid}`) || undefined;
    } catch {
      return undefined;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(routeStorageKey, activeRoute);
    } catch {
      // ignore storage write error
    }
  }, [routeStorageKey, activeRoute]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (activeSummaryMatchId) {
        window.localStorage.setItem(summaryMatchStorageKey, activeSummaryMatchId);
      } else {
        window.localStorage.removeItem(summaryMatchStorageKey);
      }
    } catch {
      // ignore storage write error
    }
  }, [summaryMatchStorageKey, activeSummaryMatchId]);

  useEffect(() => {
    if (!activeSummaryMatchId) return;
    if (loadStatus !== 'ready') return;
    const stillExists = state.matches.some((m) => m.id === activeSummaryMatchId);
    if (!stillExists) {
      setActiveSummaryMatchId(undefined);
    }
  }, [activeSummaryMatchId, loadStatus, state.matches]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [tournamentMenuOpen, setTournamentMenuOpen] = useState(() =>
    activeRoute === 'tournament' ||
    activeRoute === 'tournament-groups' ||
    activeRoute === 'tournament-teams'
  );
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const accountTabStorageKey = `starevent_account_tab_v1:${uid}`;
  const [accountTab, setAccountTab] = useState<AccountSectionTab>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    try {
      const saved = window.localStorage.getItem(`starevent_account_tab_v1:${uid}`);
      if (
        saved === 'dashboard' ||
        saved === 'online-payment' ||
        saved === 'user-plans' ||
        saved === 'tickets-usage'
      ) {
        return saved;
      }
    } catch {
      // ignore storage read error
    }
    return 'dashboard';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(accountTabStorageKey, accountTab);
    } catch {
      // ignore storage write error
    }
  }, [accountTabStorageKey, accountTab]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: unknown) => {
    const safeMsg = toSafeText(msg, '').trim();
    if (!safeMsg) return;
    setToastMessage(safeMsg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const [isSlowLoading, setIsSlowLoading] = useState(false);
  useEffect(() => {
    if (loadStatus !== 'loading') {
      setIsSlowLoading(false);
      return;
    }
    const timer = window.setTimeout(() => setIsSlowLoading(true), 6000);
    return () => window.clearTimeout(timer);
  }, [loadStatus]);

  const activeTournament = useMemo(
    () => getActiveTournament(state.tournaments, state.activeTournamentId),
    [state.tournaments, state.activeTournamentId]
  );

  const overlayUrl = useMemo(() => {
    const basePath = `/overlay?id=${encodeURIComponent(canonicalRoomId || uid)}`;
    if (typeof window === 'undefined') return basePath;
    return `${window.location.origin}${basePath}`;
  }, [canonicalRoomId, uid]);

  const handleCopyOverlayUrl = useCallback(
    (customUrl?: string, label = 'OBS / vMix Overlay Link') => {
      const targetUrl = customUrl || overlayUrl;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(targetUrl)
          .then(() => showToast(`${label} copied to clipboard!`))
          .catch(() =>
            showToast('Copy failed — please select and copy the link manually.')
          );
        return;
      }
      try {
        const textarea = document.createElement('textarea');
        textarea.value = targetUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        showToast(`${label} copied to clipboard!`);
      } catch {
        showToast('Copy failed — please select and copy the link manually.');
      }
    },
    [overlayUrl, showToast]
  );

  const navigateTo = useCallback((route: SidebarRoute) => {
    if (route === 'account') {
      setAccountTab('dashboard');
    }
    setActiveRoute(route);
    setDrawerOpen(false);
    if (
      route === 'tournament' ||
      route === 'tournament-groups' ||
      route === 'tournament-teams'
    ) {
      setTournamentMenuOpen(true);
    }
  }, []);

  const openOnlinePayment = useCallback(() => {
    setAccountTab('online-payment');
    setActiveRoute('account');
    setDrawerOpen(false);
  }, []);

  const handleOpenMatchSummary = useCallback((matchId?: string) => {
    setActiveSummaryMatchId(matchId);
    setActiveRoute('match-summary');
    setDrawerOpen(false);
  }, []);

  const handleOpenScoring = useCallback(
    (matchId: string) => {
      const targetMatch = state.matches.find((m) => m.id === matchId);
      if (targetMatch && isMatchTournamentExpired(targetMatch, state.tournaments)) {
        showToast(TOURNAMENT_EXPIRED_MESSAGE);
        return;
      }
      if (targetMatch && isMatchEffectivelyCompleted(targetMatch)) {
        setActiveSummaryMatchId(matchId);
        setActiveRoute('match-summary');
        setDrawerOpen(false);
        showToast('Match completed — locked in view-only mode.');
        return;
      }
      updateState((prev) =>
        prev.activeMatchId === matchId ? prev : { ...prev, activeMatchId: matchId }
      );
      setActiveRoute('scoring');
      setDrawerOpen(false);
    },
    [state.matches, state.tournaments, showToast, updateState]
  );

  const handleRequestLogout = useCallback(() => {
    setShowLogoutConfirm(true);
  }, []);

  const headerTitle = useMemo(() => {
    switch (activeRoute) {
      case 'home':
        return 'Home';
      case 'kabaddi':
        return 'Kabaddi Scoreboard & Control';
      case 'wedding-frame':
        return 'Haldi & Wedding Bottom Frame';
      case 'tournament':
        return 'Tournament Management';
      case 'tournament-groups':
        return 'Tournament / Groups';
      case 'tournament-teams':
        return 'Tournament / Teams';
      case 'tournament-auction':
        return 'Auction Scoreboard';
      case 'team':
        return 'Team Management';
      case 'match':
        return activeTournament
          ? `Match / ${toSafeText(activeTournament.name, 'Tournament')}`
          : 'Match Management';
      case 'match-summary':
        return 'Match Summary';
      case 'scoring':
        return 'Scoring Dashboard';
      case 'overlay':
        return 'Scoreboard Overlay Control';
      case 'point-table':
        return 'Edit Point Table';
      case 'runrate':
        return 'Runrate Predictor';
      case 'player-position':
        return 'Player Position';
      case 'theme':
        return 'Theme Setup';
      case 'statistics':
        return 'Statistics';
      case 'setting':
        return 'Setting';
      case 'account':
        return 'User Account';
      default:
        return 'Home';
    }
  }, [activeRoute, activeTournament]);

  const navItemClass = (isActive: boolean) =>
    `w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left text-xs font-bold tracking-wide transition-all ${
      isActive
        ? 'wo-btn-active text-white'
        : 'text-blue-100/85 hover:text-white hover:bg-[#1A75FF]/18'
    }`;

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[#050E36] text-white shadow-lg border-r border-[#3B82F6]/20">
      {/* Brand Header */}
      <div className="px-4 py-4 wo-header flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {state.user.channelLogoUrl ? (
            <img
              src={state.user.channelLogoUrl}
              alt={state.user.channelTitle}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg object-cover border-2 border-[#60A5FA]/70 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-[#1A75FF] text-white border border-[#93C5FD]/50 flex items-center justify-center font-display font-black text-sm shadow-sm shrink-0">
              SE
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-white truncate">
              {toSafeText(state.user.channelTitle, 'STAR EVENT LIVE') || 'STAR EVENT LIVE'}
            </p>
            <p className="text-[11px] font-mono text-[#93C5FD] truncate">
              UID: {toSafeText(uid, '')}
            </p>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-white/90 hover:text-white hover:bg-white/15"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav
        aria-label="Cricket Tournament Navigation"
        className="flex-1 overflow-y-auto px-3 py-3 space-y-1 bg-[#050E36]"
      >
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className={navItemClass(activeRoute === 'home')}
        >
          <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>HOME</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('kabaddi')}
          className={navItemClass(activeRoute === 'kabaddi')}
        >
          <Tv
            className={`w-4 h-4 shrink-0 ${
              activeRoute === 'kabaddi' ? 'text-white' : 'text-[#60A5FA]'
            }`}
            aria-hidden="true"
          />
          <span>KABADDI SCOREBOARD</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('wedding-frame')}
          className={`${navItemClass(activeRoute === 'wedding-frame')} justify-between`}
        >
          <span className="flex items-center gap-3 min-w-0">
            <Palette
              className={`w-4 h-4 shrink-0 ${
                activeRoute === 'wedding-frame' ? 'text-white' : 'text-amber-300'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">HALDI &amp; WEDDING</span>
          </span>
          {!hasWeddingFrameAdminAccess(auctionUnlockUserId || auctionUnlockScopeId) &&
            !auctionUnlockLoading &&
            !isUnlockItemActive(WEDDING_FRAME_THEME_ID) && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[10px] font-black shrink-0 tabular-nums">
                ₹{WEDDING_FRAME_PRICE_PER_DAY_INR}/Day
              </span>
            )}
        </button>

        <button
          type="button"
          onClick={() => navigateTo('tournament-auction')}
          className={`${navItemClass(activeRoute === 'tournament-auction')} justify-between`}
        >
          <span className="flex items-center gap-3 min-w-0">
            <Gavel
              className={`w-4 h-4 shrink-0 ${
                activeRoute === 'tournament-auction' ? 'text-white' : 'text-[#60A5FA]'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">AUCTION SCOREBOARD</span>
          </span>
          {isAuctionAdminGranted ? (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[9px] font-black uppercase tracking-wide shrink-0 whitespace-nowrap">
              Admin Access
            </span>
          ) : (
            !auctionUnlockLoading &&
            !isAuctionUnlocked && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[#FBBF24] text-[10px] font-black shrink-0 tabular-nums">
                <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                ₹3,500
              </span>
            )
          )}
        </button>

        {/* Expandable TOURNAMENT Menu */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setTournamentMenuOpen((prev) => !prev)}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-left text-xs font-bold tracking-wide transition-all ${
              activeRoute === 'tournament' ||
              activeRoute === 'tournament-groups' ||
              activeRoute === 'tournament-teams'
                ? 'bg-[#1A75FF]/20 text-[#93C5FD] border border-[#3B82F6]/45'
                : 'text-blue-100/85 hover:text-white hover:bg-[#1A75FF]/15'
            }`}
          >
            <span className="flex items-center gap-3">
              <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>TOURNAMENT</span>
            </span>
            {tournamentMenuOpen ? (
              <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {tournamentMenuOpen && (
            <div className="ml-4 pl-3 border-l-2 border-[#3B82F6]/35 space-y-1 py-0.5">
              <button
                type="button"
                onClick={() => navigateTo('tournament')}
                className={navItemClass(activeRoute === 'tournament')}
              >
                <span>TOURNAMENT</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('tournament-groups')}
                className={navItemClass(activeRoute === 'tournament-groups')}
              >
                <span>TOURNAMENT GROUPS</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('tournament-teams')}
                className={navItemClass(activeRoute === 'tournament-teams')}
              >
                <span>TOURNAMENT TEAMS</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => navigateTo('team')}
          className={navItemClass(activeRoute === 'team')}
        >
          <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>TEAM</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('match')}
          className={navItemClass(activeRoute === 'match' || activeRoute === 'scoring')}
        >
          <Radio className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>MATCH</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('overlay')}
          className={navItemClass(activeRoute === 'overlay')}
        >
          <Tv className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="truncate">SCOREBOARD OVERLAY CONTROL</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('point-table')}
          className={navItemClass(activeRoute === 'point-table')}
        >
          <Table2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>EDIT POINT TABLE</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('runrate')}
          className={navItemClass(activeRoute === 'runrate')}
        >
          <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>RUNRATE PREDICTOR</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('player-position')}
          className={navItemClass(activeRoute === 'player-position')}
        >
          <Crosshair className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>PLAYER POSITION</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('theme')}
          className={navItemClass(activeRoute === 'theme')}
        >
          <Palette className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>THEME SETUP</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('statistics')}
          className={navItemClass(activeRoute === 'statistics')}
        >
          <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>STATISTICS</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('setting')}
          className={navItemClass(activeRoute === 'setting')}
        >
          <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>SETTING</span>
        </button>

        <div className="pt-2 mt-2 border-t border-[#3B82F6]/20 space-y-1">
          <button
            type="button"
            onClick={() => navigateTo('account')}
            className={navItemClass(activeRoute === 'account')}
          >
            <UserCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>USER ACCOUNT</span>
          </button>

          {onOpenOwnerAdmin && (
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                onOpenOwnerAdmin();
              }}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left text-xs font-extrabold tracking-wide bg-[#0A1952] hover:bg-[#12297A] text-[#93C5FD] border border-[#3B82F6]/50 shadow-sm transition-all"
            >
              <ShieldCheck className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />
              <span>ADMIN PANEL</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left text-xs font-bold tracking-wide text-red-300 hover:text-white hover:bg-red-600/80 transition-all"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>LOGOUT</span>
          </button>
        </div>
      </nav>
    </div>
  );

  // STEP 4: Wait until cloud data loading completes before showing or editing the dashboard
  if (loadStatus === 'loading') {
    return (
      <div className="cricket-suite-animated min-h-screen bg-transparent text-white flex items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24 }}
          className="w-full max-w-md rounded-2xl bg-[#071240] border border-[#3B82F6]/40 shadow-2xl p-7 text-center space-y-4"
        >
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#0B1C59] border border-[#3B82F6]/40 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-[#60A5FA] animate-spin" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#60A5FA]">
              Account: {uid}
            </p>
            <h2 className="font-display font-bold text-lg text-white">
              Loading Your Tournament Data
            </h2>
            <p className="text-xs sm:text-sm text-[#93C5FD]/85">
              Fetching your saved tournaments, teams, players, live scores, and settings from the cloud database...
            </p>
          </div>
          {isSlowLoading && (
            <div className="pt-2 space-y-2.5 border-t border-[#3B82F6]/25">
              <p className="text-[11px] text-amber-200/90">
                {rtdbError
                  ? toSafeErrorMessage(
                      rtdbError,
                      'Taking longer than expected. The database may be slow or blocked by your network.'
                    )
                  : 'Taking longer than expected. The database may be slow or blocked by your network.'}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void retryLoad()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={onBackHome}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A1852] hover:bg-[#102575] border border-[#3B82F6]/35 text-[#BFDBFE] text-xs font-semibold transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Website Home</span>
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    );
  }

  // STEP 7: Never interpret a network failure as an empty database
  if (loadStatus === 'error') {
    const detailedError = [loadError, rtdbError && rtdbError !== loadError ? rtdbError : null]
      .filter(Boolean)
      .join(' · ');
    return (
      <div className="cricket-suite-animated min-h-screen bg-transparent text-white flex items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="w-full max-w-md rounded-2xl bg-[#071240] border border-rose-400/45 shadow-2xl p-7 text-center space-y-5"
        >
          <div className="w-12 h-12 mx-auto rounded-xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center">
            <WifiOff className="w-6 h-6 text-rose-400" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-rose-300">
              Connection Required · {uid}
            </p>
            <h2 className="font-display font-bold text-lg text-white">
              Could Not Load Saved Data
            </h2>
            <p className="text-xs sm:text-sm text-[#93C5FD]/85 break-words">
              {detailedError
                ? toSafeErrorMessage(
                    detailedError,
                    'Unable to reach the cloud database right now. Your existing data is safe — please check your internet connection and try again.'
                  )
                : 'Unable to reach the cloud database right now. Your existing data is safe — please check your internet connection and try again.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void retryLoad()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg wo-btn-primary text-xs sm:text-sm font-extrabold uppercase tracking-wider"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Retry Connection</span>
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0A1852] hover:bg-[#102575] border border-[#3B82F6]/35 text-[#BFDBFE] text-xs sm:text-sm font-semibold transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Website Home</span>
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <FirebaseErrorBoundary>
    <div className="cricket-suite-animated min-h-screen bg-transparent text-white overflow-x-clip">
      {/* Deep Midnight Navy & Electric Royal Blue Dashboard Header */}
      <header className="sticky top-0 z-40 bg-[#050E36] text-white shadow-md border-b border-[#3B82F6]/35 px-2 sm:px-5 py-2 sm:py-3">
        <div className="flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu drawer"
              className="lg:hidden p-1.5 sm:p-2 rounded-lg bg-[#0B1C59] hover:bg-[#132B7F] text-[#60A5FA] border border-[#3B82F6]/35 transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((prev) => !prev)}
              aria-label="Toggle sidebar"
              className="hidden lg:inline-flex p-2 rounded-lg bg-[#0B1C59] hover:bg-[#132B7F] text-[#60A5FA] border border-[#3B82F6]/35 transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <h1 className="font-display font-bold text-xs min-[390px]:text-sm sm:text-lg text-white truncate">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Firebase RTDB & Real-time Sync Status Pill */}
            <button
              type="button"
              onClick={() => {
                syncNow();
                showToast('Synced live match data to Firebase RTDB.');
              }}
              title={
                rtdbError
                  ? rtdbError
                  : rtdbLastUpdatedAt || lastSyncedAt
                    ? `Firebase RTDB: ${rtdbStatus} · Last updated ${new Date(
                        rtdbLastUpdatedAt || lastSyncedAt || Date.now()
                      ).toLocaleTimeString()} · Click to sync`
                    : 'Firebase RTDB connection status · Click to sync'
              }
              className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 sm:min-w-[172px] px-2 sm:px-2.5 py-1.5 rounded-lg border text-[10px] sm:text-xs font-extrabold whitespace-nowrap tabular-nums transition-colors cursor-pointer ${
                rtdbStatus === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/25'
                  : rtdbStatus === 'syncing' || rtdbStatus === 'reconnecting'
                    ? 'bg-amber-500/15 text-amber-200 border-amber-400/45 hover:bg-amber-500/25'
                    : 'bg-red-600/80 text-white border-red-300/60 hover:bg-red-600'
              }`}
              role="status"
              aria-live="polite"
            >
              <span
                className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                  rtdbStatus === 'connected'
                    ? 'bg-emerald-400'
                    : rtdbStatus === 'syncing' || rtdbStatus === 'reconnecting'
                      ? 'bg-amber-400'
                      : 'bg-red-200'
                }`}
                aria-hidden="true"
              />
              <span className="sm:hidden">
                {rtdbStatus === 'connected'
                  ? 'Live'
                  : rtdbStatus === 'syncing'
                    ? 'Syncing'
                    : rtdbStatus === 'reconnecting'
                      ? 'Retry'
                      : rtdbStatus === 'permission-error'
                        ? 'Perm Err'
                        : rtdbStatus === 'network-error'
                          ? 'Net Err'
                          : 'Offline'}
              </span>
              <span className="hidden sm:inline">
                {rtdbStatus === 'connected'
                  ? 'RTDB Connected'
                  : rtdbStatus === 'syncing'
                    ? 'RTDB Syncing'
                    : rtdbStatus === 'reconnecting'
                      ? 'Reconnecting'
                      : rtdbStatus === 'permission-error'
                        ? 'Permission Error'
                        : rtdbStatus === 'network-error'
                          ? 'Network Error'
                          : 'Offline'}
              </span>
              {(rtdbLastUpdatedAt || lastSyncedAt) && (
                <span className="hidden sm:inline font-mono text-[10px] opacity-85">
                  ·{' '}
                  {new Date(rtdbLastUpdatedAt || lastSyncedAt || 0).toLocaleTimeString([], {
                    hour12: false,
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              )}
            </button>

            {onOpenOwnerAdmin && (
              <button
                type="button"
                onClick={onOpenOwnerAdmin}
                aria-label="Admin Panel"
                title="Admin Panel"
                className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg bg-[#0A1952] hover:bg-[#132B7F] text-[#93C5FD] border border-[#3B82F6]/50 text-[11px] sm:text-xs font-extrabold whitespace-nowrap shadow-xs transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Admin Panel</span>
              </button>
            )}

            <button
              type="button"
              onClick={onBackHome}
              aria-label="Website Home"
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg wo-btn-secondary text-[11px] sm:text-xs font-bold whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Website Home</span>
            </button>
          </div>
        </div>
        {(rtdbStatus === 'permission-error' || rtdbStatus === 'network-error') && rtdbError && (
          <div className="mt-2 px-3 py-1.5 rounded-lg bg-red-950/90 border border-red-400/50 text-red-100 text-[11px] font-semibold flex items-center justify-between gap-2">
            <span className="truncate">{rtdbError}</span>
            <button
              type="button"
              onClick={() => syncNow()}
              className="shrink-0 px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold uppercase"
            >
              Retry
            </button>
          </div>
        )}
        {loadStatus === 'offline-cache' && loadError && (
          <div className="mt-2 px-3 py-1.5 rounded-lg bg-amber-950/90 border border-amber-400/50 text-amber-100 text-[11px] font-semibold flex items-center justify-between gap-2">
            <span className="truncate">
              Showing saved local backup — {toSafeText(loadError, 'cloud database unreachable')}.
            </span>
            <button
              type="button"
              onClick={() => void retryLoad()}
              className="shrink-0 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-[#050E36] text-[10px] font-extrabold uppercase"
            >
              Retry
            </button>
          </div>
        )}
      </header>

      {/* Main Content Layout: Deep Midnight Navy Sidebar + Unified Navy Stage */}
      <div className="flex min-h-[calc(100vh-56px)]">
        {desktopSidebarOpen && (
          <aside className="hidden lg:block w-64 shrink-0 border-r border-[#3B82F6]/25 bg-[#050E36]">
            <div className="sticky top-[60px] h-[calc(100vh-60px)]">
              {renderSidebarContent(false)}
            </div>
          </aside>
        )}

        <div
          className={`flex-1 min-w-0 ${
            activeRoute === 'scoring'
              ? 'px-1.5 py-2 sm:px-6 sm:py-5'
              : 'px-2.5 sm:px-6 py-3.5 sm:py-5'
          }`}
        >
          <div className="max-w-7xl mx-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeRoute}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
              >
                {activeRoute === 'home' && (
                  <CricketHomeView
                    state={state}
                    overlayUrl={overlayUrl}
                    onCopyOverlayUrl={handleCopyOverlayUrl}
                    onNavigate={navigateTo}
                    onOpenOnlinePayment={openOnlinePayment}
                  />
                )}

                {activeRoute === 'kabaddi' && (
                  <KabaddiControlDashboard
                    uid={uid}
                    embedded
                    onToast={showToast}
                  />
                )}

                {activeRoute === 'wedding-frame' && (
                  <WeddingFrameStudioView
                    uid={uid}
                    currentUnlockEntry={getUnlockItemEntry(WEDDING_FRAME_THEME_ID)}
                    refreshUnlocks={refreshAuctionUnlocks}
                    onToast={showToast}
                  />
                )}

                {(activeRoute === 'tournament' ||
                  activeRoute === 'tournament-groups' ||
                  activeRoute === 'tournament-teams') && (
                  <TournamentManagerView
                    mode={activeRoute}
                    state={state}
                    updateState={updateState}
                    onOpenScoring={handleOpenScoring}
                    onOpenAuction={() => navigateTo('tournament-auction')}
                    auctionLocked={!auctionUnlockLoading && !isAuctionUnlocked}
                    auctionAdminGranted={isAuctionAdminGranted}
                    onOpenOnlinePayment={openOnlinePayment}
                    onFlushCloudSave={flushCloudSave}
                    onToast={showToast}
                  />
                )}

                {activeRoute === 'tournament-auction' &&
                  (isAuctionUnlocked ? (
                    <AuctionScoreboardStudioView
                      uid={uid}
                      adminGrantedAccess={isAuctionAdminGranted}
                      onToast={showToast}
                    />
                  ) : (
                    <AuctionLockGate
                      userId={auctionUnlockUserId || auctionUnlockScopeId}
                      loading={auctionUnlockLoading}
                      currentUnlockEntry={getUnlockItemEntry(AUCTION_UNLOCK_THEME_ID)}
                      refreshUnlocks={refreshAuctionUnlocks}
                      onToast={showToast}
                    />
                  ))}

                {activeRoute === 'team' && (
                  <TeamManagerView
                    state={state}
                    updateState={updateState}
                    onToast={showToast}
                    onFlushCloudSave={flushCloudSave}
                  />
                )}

                {activeRoute === 'match' && (
                  <MatchListView
                    state={state}
                    updateState={updateState}
                    onOpenScoring={handleOpenScoring}
                    onOpenSummary={handleOpenMatchSummary}
                    onToast={showToast}
                    onFlushCloudSave={flushCloudSave}
                  />
                )}

                {activeRoute === 'match-summary' && (
                  <MatchSummaryStudioView
                    state={state}
                    initialMatchId={activeSummaryMatchId}
                    updateState={updateState}
                    onNavigateToMatches={() => navigateTo('match')}
                    onToast={showToast}
                  />
                )}

                {activeRoute === 'scoring' && (
                  <ScoringDashboardView
                    state={state}
                    overlayUrl={overlayUrl}
                    updateState={updateState}
                    onCopyOverlayUrl={handleCopyOverlayUrl}
                    onGoToGroups={() => navigateTo('tournament-groups')}
                    onOpenOverlayController={() => navigateTo('overlay')}
                    onNavigateToMatches={() => navigateTo('match')}
                    onOpenMatchSummary={handleOpenMatchSummary}
                    onRequestLogout={handleRequestLogout}
                    onToast={showToast}
                    firestoreStatus={firestoreStatus}
                    rtdbStatus={rtdbStatus}
                    rtdbError={rtdbError}
                    rtdbLastUpdatedAt={rtdbLastUpdatedAt}
                    lastSyncLatencyMs={lastSyncLatencyMs}
                    lastSyncedAt={lastSyncedAt}
                    lastSyncSource={lastSyncSource}
                    canonicalRoomId={canonicalRoomId}
                    firebaseUserEmail={firebaseUser?.email}
                    onConnectFirebaseLive={connectFirebaseLive}
                    onSyncNow={syncNow}
                  />
                )}

                {activeRoute === 'overlay' && (
                  <TvOverlayControllerView
                    state={state}
                    overlayUrl={overlayUrl}
                    carbonRedUnlocked={
                      hasCarbonRedEarlyAccess(auctionUnlockUserId) ||
                      hasCarbonRedEarlyAccess(auctionUnlockScopeId) ||
                      hasCarbonRedEarlyAccess(session.accessId) ||
                      hasCarbonRedEarlyAccess(state.uid) ||
                      isUnlockItemActive('carbon-red-pro')
                    }
                    lightningUnlocked={
                      getCustomThemeFixedPriceInr(
                        auctionUnlockUserId || auctionUnlockScopeId || state.uid,
                        'lightning-pro'
                      ) === null || isUnlockItemActive('lightning-pro')
                    }
                    updateState={updateState}
                    onCopyOverlayUrl={handleCopyOverlayUrl}
                    onGoToGroups={() => navigateTo('tournament-groups')}
                    onToast={showToast}
                    onRequestLogout={handleRequestLogout}
                  />
                )}

                {(activeRoute === 'point-table' ||
                  activeRoute === 'runrate' ||
                  activeRoute === 'player-position' ||
                  activeRoute === 'theme' ||
                  activeRoute === 'statistics' ||
                  activeRoute === 'setting' ||
                  activeRoute === 'account') && (
                  <SidebarToolsViews
                    route={activeRoute}
                    state={state}
                    roomUserId={canonicalRoomId || uid}
                    themeUnlockUserId={auctionUnlockUserId || auctionUnlockScopeId}
                    themeUnlockLoading={auctionUnlockLoading}
                    isThemeUnlocked={isUnlockItemActive}
                    getThemeUnlockEntry={getUnlockItemEntry}
                    refreshThemeUnlocks={refreshAuctionUnlocks}
                    initialAccountTab={accountTab}
                    updateState={updateState}
                    onResetDemoData={() => {
                      resetDemoData();
                      showToast('Workspace reset to clean blank state.');
                    }}
                    onOpenScoringPanel={() => navigateTo('match')}
                    onFlushCloudSave={flushCloudSave}
                    onToast={showToast}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Animated Mobile Slide-Out Left Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Dashboard navigation drawer"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/70"
              onClick={() => setDrawerOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl border-r border-slate-200 bg-white"
            >
              {renderSidebarContent(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Animated Inline Logout Confirmation Modal */}
      <AnimatePresence>
        {showLogoutConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-confirm-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 10 }}
              transition={{ type: 'spring', stiffness: 380, damping: 26 }}
              className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-red-600" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2
                    id="logout-confirm-title"
                    className="font-display font-bold text-base text-slate-900"
                  >
                    Sign Out of Dashboard?
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    All tournaments, teams, matches, and scores for{' '}
                    <span className="font-mono font-semibold text-slate-900">{uid}</span> remain saved.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowLogoutConfirm(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLogoutConfirm(false);
                    onLogout();
                  }}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
                >
                  Yes, Logout
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Animated Floating Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            key={toSafeText(toastMessage, 'toast')}
            initial={{ opacity: 0, y: 20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl bg-white border-2 border-[#FF8C00] text-slate-900 shadow-2xl text-xs sm:text-sm font-bold"
          >
            {toSafeText(toastMessage, '')}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </FirebaseErrorBoundary>
  );
}
