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
  isMatchLockedByNewerMatch,
  isMatchTournamentExpired,
  MATCH_LOCKED_MESSAGE,
  TOURNAMENT_EXPIRED_MESSAGE,
} from '../../data/cricketSampleData';
import { useCricketSuiteStore } from '../../hooks/useCricketSuiteStore';
import { useThemeQrUnlocks } from '../../lib/themeQrUnlock';
import { SidebarRoute } from '../../types/cricketSuite';
import { CricketHomeView } from './CricketHomeView';
import { MatchListView } from './MatchListView';
import { ScoringDashboardView } from './ScoringDashboardView';
import { SidebarToolsViews } from './SidebarToolsViews';
import type { AccountSectionTab } from './UserAccountBillingView';
import { TeamManagerView } from './TeamManagerView';
import { TournamentManagerView } from './TournamentManagerView';
import { AuctionScoreboardStudioView } from './AuctionScoreboardStudioView';
import { TvOverlayControllerView } from './TvOverlayControllerView';
import { MatchSummaryStudioView } from './MatchSummaryStudioView';
import { KabaddiControlDashboard } from '../kabaddi/KabaddiControlDashboard';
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
    getSessionCloudUserKey(session)
  );

  const themeUnlockRoomId = canonicalRoomId || uid;
  const {
    loading: qrUnlocksLoading,
    isThemeActive: isQrThemeActive,
  } = useThemeQrUnlocks(themeUnlockRoomId);

  const isCarbonRedUnlocked = !qrUnlocksLoading && isQrThemeActive('carbon-red-pro');

  useEffect(() => {
    if (loadStatus !== 'ready' || qrUnlocksLoading) return;
    if (state.user.userTheme === 'carbon-red-pro' && !isCarbonRedUnlocked) {
      updateState((prev) => {
        if (prev.user.userTheme !== 'carbon-red-pro') return prev;
        return {
          ...prev,
          user: {
            ...prev.user,
            userTheme: 'lightning-pro',
          },
        };
      });
    }
  }, [loadStatus, qrUnlocksLoading, isCarbonRedUnlocked, state.user.userTheme, updateState]);

  const VALID_ROUTES: readonly SidebarRoute[] = useMemo(
    () => [
      'home',
      'kabaddi',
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

  const handleOpenScoring = useCallback(
    (matchId: string) => {
      const targetMatch = state.matches.find((m) => m.id === matchId);
      if (targetMatch && isMatchTournamentExpired(targetMatch, state.tournaments)) {
        showToast(TOURNAMENT_EXPIRED_MESSAGE);
        return;
      }
      if (targetMatch && isMatchLockedByNewerMatch(targetMatch, state.matches)) {
        showToast(MATCH_LOCKED_MESSAGE);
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

  const handleOpenMatchSummary = useCallback((matchId?: string) => {
    setActiveSummaryMatchId(matchId);
    setActiveRoute('match-summary');
    setDrawerOpen(false);
  }, []);

  const handleRequestLogout = useCallback(() => {
    setShowLogoutConfirm(true);
  }, []);

  const headerTitle = useMemo(() => {
    switch (activeRoute) {
      case 'home':
        return 'Home';
      case 'kabaddi':
        return 'Kabaddi Scoreboard & Control';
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

  const isHomeWhiteOrange = activeRoute === 'home';

  const navItemClass = (isActive: boolean) =>
    `w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left text-xs font-bold tracking-wide transition-all ${
      isActive
        ? 'wo-btn-active text-white'
        : isHomeWhiteOrange
          ? 'text-black hover:text-[#EA580C] hover:bg-[#FFF3E0]'
          : 'text-white hover:text-white hover:bg-[#1A75FF]/25'
    }`;

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <div
      className={`flex flex-col h-full shadow-lg border-r ${
        isHomeWhiteOrange
          ? 'bg-white text-black border-orange-200/80'
          : 'bg-[#050E36] text-white border-[#3B82F6]/20'
      }`}
    >
      {/* Brand Header */}
      <div className="px-4 py-4 wo-header flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {state.user.channelLogoUrl ? (
            <img
              src={state.user.channelLogoUrl}
              alt={state.user.channelTitle}
              referrerPolicy="no-referrer"
              className={`w-10 h-10 rounded-lg object-cover border-2 shrink-0 ${
                isHomeWhiteOrange ? 'border-white/80' : 'border-[#60A5FA]/70'
              }`}
            />
          ) : (
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center font-display font-black text-sm shadow-sm shrink-0 ${
                isHomeWhiteOrange
                  ? 'bg-white text-[#EA580C] border border-orange-200'
                  : 'bg-[#1A75FF] text-white border border-[#93C5FD]/50'
              }`}
            >
              SE
            </div>
          )}
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-white truncate">
              {toSafeText(state.user.channelTitle, 'STAR EVENT LIVE') || 'STAR EVENT LIVE'}
            </p>
            <p
              className={`text-[11px] font-mono truncate ${
                isHomeWhiteOrange ? 'text-orange-50' : 'text-[#93C5FD]'
              }`}
            >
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
        className={`flex-1 overflow-y-auto px-3 py-3 space-y-1 ${
          isHomeWhiteOrange ? 'bg-white' : 'bg-[#050E36]'
        }`}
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
              activeRoute === 'kabaddi'
                ? 'text-white'
                : isHomeWhiteOrange
                  ? 'text-[#FF8C00]'
                  : 'text-[#60A5FA]'
            }`}
            aria-hidden="true"
          />
          <span>KABADDI SCOREBOARD</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('tournament-auction')}
          className={navItemClass(activeRoute === 'tournament-auction')}
        >
          <Gavel
            className={`w-4 h-4 shrink-0 ${
              activeRoute === 'tournament-auction'
                ? 'text-white'
                : isHomeWhiteOrange
                  ? 'text-[#FF8C00]'
                  : 'text-[#60A5FA]'
            }`}
            aria-hidden="true"
          />
          <span>AUCTION SCOREBOARD</span>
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
                ? isHomeWhiteOrange
                  ? 'bg-[#FFF3E0] text-[#EA580C] border border-[#FF8C00]/45'
                  : 'bg-[#1A75FF]/20 text-[#93C5FD] border border-[#3B82F6]/45'
                : isHomeWhiteOrange
                  ? 'text-slate-700 hover:text-[#EA580C] hover:bg-[#FFF3E0]'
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
            <div
              className={`ml-4 pl-3 border-l-2 space-y-1 py-0.5 ${
                isHomeWhiteOrange ? 'border-orange-200' : 'border-[#3B82F6]/35'
              }`}
            >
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

        <div
          className={`pt-2 mt-2 border-t space-y-1 ${
            isHomeWhiteOrange ? 'border-slate-200' : 'border-[#3B82F6]/20'
          }`}
        >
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
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left text-xs font-extrabold tracking-wide border shadow-sm transition-all ${
                isHomeWhiteOrange
                  ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#EA580C] border-[#FF8C00]/45'
                  : 'bg-[#0A1952] hover:bg-[#12297A] text-[#93C5FD] border-[#3B82F6]/50'
              }`}
            >
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  isHomeWhiteOrange ? 'text-[#FF8C00]' : 'text-[#60A5FA]'
                }`}
                aria-hidden="true"
              />
              <span>ADMIN PANEL</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-left text-xs font-bold tracking-wide transition-all ${
              isHomeWhiteOrange
                ? 'text-red-600 hover:text-white hover:bg-red-600'
                : 'text-red-300 hover:text-white hover:bg-red-600/80'
            }`}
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
          className="w-full max-w-md rounded-2xl bg-[#071240]/95 backdrop-blur-md border border-[#3B82F6]/40 shadow-2xl p-7 text-center space-y-4"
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
            <p className="text-xs sm:text-sm text-slate-100">
              Fetching your saved tournaments, teams, players, live scores, and settings from the cloud database...
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  // STEP 7: Never interpret a network failure as an empty database
  if (loadStatus === 'error') {
    return (
      <div className="cricket-suite-animated min-h-screen bg-transparent text-white flex items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="w-full max-w-md rounded-2xl bg-[#071240]/95 backdrop-blur-md border border-rose-400/45 shadow-2xl p-7 text-center space-y-5"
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
            <p className="text-xs sm:text-sm text-slate-100">
              {loadError
                ? toSafeErrorMessage(
                    loadError,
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
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0A1852] hover:bg-[#102575] border border-[#3B82F6]/35 text-white text-xs sm:text-sm font-semibold transition-colors"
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
    <div
      className={`${
        isHomeWhiteOrange
          ? 'wo-home-light bg-[#F8FAFC] text-slate-900'
          : 'cricket-suite-animated bg-transparent text-white'
      } min-h-screen overflow-x-clip`}
    >
      {/* Dashboard Header: White & Orange on Home, Deep Midnight Navy on other tabs */}
      <header
        className={`sticky top-0 z-40 backdrop-blur-md px-2.5 sm:px-5 py-2.5 sm:py-3 ${
          isHomeWhiteOrange
            ? 'bg-white/96 text-slate-900 shadow-xs border-b border-orange-200'
            : 'bg-[#050E36]/96 text-white shadow-md border-b border-[#3B82F6]/35'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu drawer"
              className={`lg:hidden p-2 rounded-lg border transition-colors shrink-0 ${
                isHomeWhiteOrange
                  ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#EA580C] border-orange-200'
                  : 'bg-[#0B1C59] hover:bg-[#132B7F] text-[#60A5FA] border-[#3B82F6]/35'
              }`}
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setDesktopSidebarOpen((prev) => !prev)}
              aria-label="Toggle sidebar"
              className={`hidden lg:inline-flex p-2 rounded-lg border transition-colors shrink-0 ${
                isHomeWhiteOrange
                  ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#EA580C] border-orange-200'
                  : 'bg-[#0B1C59] hover:bg-[#132B7F] text-[#60A5FA] border-[#3B82F6]/35'
              }`}
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <h1
              className={`font-display font-bold text-sm sm:text-lg truncate ${
                isHomeWhiteOrange ? 'text-slate-900' : 'text-white'
              }`}
            >
              {headerTitle}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {onOpenOwnerAdmin && (
              <button
                type="button"
                onClick={onOpenOwnerAdmin}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border text-[11px] sm:text-xs font-extrabold whitespace-nowrap shadow-xs transition-colors ${
                  isHomeWhiteOrange
                    ? 'bg-[#FFF3E0] hover:bg-[#FFE4C4] text-[#EA580C] border-[#FF8C00]/45'
                    : 'bg-[#0A1952] hover:bg-[#132B7F] text-[#93C5FD] border-[#3B82F6]/50'
                }`}
              >
                <ShieldCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isHomeWhiteOrange ? 'text-[#FF8C00]' : 'text-[#60A5FA]'
                  }`}
                  aria-hidden="true"
                />
                <span>Admin Panel</span>
              </button>
            )}

            <button
              type="button"
              onClick={onBackHome}
              aria-label="Website Home"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg wo-btn-secondary text-[11px] sm:text-xs font-bold whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Website Home</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex min-h-[calc(100vh-56px)]">
        {desktopSidebarOpen && (
          <aside
            className={`hidden lg:block w-64 shrink-0 border-r ${
              isHomeWhiteOrange
                ? 'border-orange-200/80 bg-white'
                : 'border-[#3B82F6]/25 bg-[#050E36]'
            }`}
          >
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

                {(activeRoute === 'tournament' ||
                  activeRoute === 'tournament-groups' ||
                  activeRoute === 'tournament-teams') && (
                  <TournamentManagerView
                    mode={activeRoute}
                    state={state}
                    updateState={updateState}
                    onOpenScoring={handleOpenScoring}
                    onOpenAuction={() => navigateTo('tournament-auction')}
                    onOpenOnlinePayment={openOnlinePayment}
                    onFlushCloudSave={flushCloudSave}
                    onToast={showToast}
                  />
                )}

                {activeRoute === 'tournament-auction' && (
                  <AuctionScoreboardStudioView
                    uid={uid}
                    onToast={showToast}
                  />
                )}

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
                    onRequestLogout={handleRequestLogout}
                    onToast={showToast}
                    firestoreStatus={firestoreStatus}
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
                    roomUserId={themeUnlockRoomId}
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
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setDrawerOpen(false)}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className={`relative z-10 w-72 max-w-[85vw] h-full shadow-2xl border-r ${
                isHomeWhiteOrange
                  ? 'border-orange-200 bg-white'
                  : 'border-[#3B82F6]/30 bg-[#050E36]'
              }`}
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
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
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
