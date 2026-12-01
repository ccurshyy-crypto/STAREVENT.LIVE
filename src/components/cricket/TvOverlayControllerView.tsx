import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Columns2,
  Database,
  Eye,
  EyeOff,
  LogOut,
  Monitor,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Tv,
} from 'lucide-react';
import { useOverlayAccess } from '../../context/OverlayAccessContext';
import {
  BATSMAN_STATS_MODES,
  BOTTOM_SCORE_MODES,
  BOWLER_STATS_MODES,
  CricketSuiteState,
  HIGHLIGHT_MODES,
  MainOverlayCard,
  MATCH_STATS_MODES,
  TOURNAMENT_STAT_MODES,
  TRANSITION_OVERLAYS,
  TransitionOverlayType,
} from '../../types/cricketSuite';
import {
  createSampleOverlayBundle,
  formatSingleDateHuman,
  getTournamentExpiryDate,
  isTournamentExpired,
  TOURNAMENT_EXPIRED_MESSAGE,
} from '../../data/cricketSampleData';
import { BroadcastOverlayCanvas } from './BroadcastOverlayCanvas';
import { ObsVmixLinkPanel } from './ObsVmixLinkPanel';
import { WorldCupUnlockModal } from './WorldCupUnlockModal';
import {
  getPaidThemeConfig,
  type PaidThemeId,
  useWorldCupServerUnlock,
} from '../../lib/worldCupUnlock';

const BOTTOM_MODE_IDS: Record<(typeof BOTTOM_SCORE_MODES)[number], number> = {
  EMPTY: 1,
  Score: 2,
  'Bottom Need': 35,
  'Last 15 Balls': 36,
  Toss: 45,
  Need: 18,
  Versus: 10,
  'Versus With Logo': 11,
  'Current Partnership': 26,
  Result: 46,
  'Projected Score': 55,
  "6's": 19,
  "4's": 20,
  'Tournament Name': 96,
  'Last Wicket': 13,
  'Last Bowler': 16,
  'Mini Curr. Partnership': 56,
  'Mini Match Comparison': 57,
  'Mini Player Position': 51,
};

const MATCH_STAT_IDS: Record<(typeof MATCH_STATS_MODES)[number], number> = {
  'Batting card': 3,
  'Mini Batting card': 4,
  'Bowling card': 5,
  'Mini Bowling card': 6,
  '1st inn Batting card': 7,
  '1st inn Bowling card': 8,
  'Batting Playing XI': 58,
  'Bowling Playing XI': 59,
  'Both Playing XI': 60,
  'Match Summary': 9,
  'Match Comparison': 52,
  '1st Inn Wagonwheel': 48,
  '2nd Inn Wagonwheel': 49,
  'Player Position': 47,
  '1st Inn Runs Map': 88,
  '2nd Inn Runs Map': 89,
  '1st Inn Runs Wagonwheel': 90,
  '2nd Inn Runs Wagonwheel': 91,
};

const BATSMAN_STAT_IDS: Record<(typeof BATSMAN_STATS_MODES)[number], number> = {
  profile: 12,
  batsman: 13,
  tournament: 14,
  'Against Teams': 50,
  'Wagon Wheel': 29,
  'Tournament Wagon Wheel': 30,
  'Head Batsman Curr.': 61,
  'Head Batsman Tour.': 62,
  'Head Last Ball': 66,
  Highlight: 67,
  Name: 97,
};

const BOWLER_STAT_IDS: Record<(typeof BOWLER_STATS_MODES)[number], number> = {
  profile: 15,
  bowler: 16,
  tournament: 17,
  'Against Teams': 53,
  'Head Bowler Curr.': 64,
  'Head Bowler Tour.': 65,
  'Head Last Ball': 63,
  Highlight: 68,
  Name: 98,
};

const TRANSITION_IDS: Record<TransitionOverlayType, number> = {
  Six: 38,
  Four: 39,
  Wicket: 40,
  Wide: 41,
  Noball: 42,
  'Free Hit': 43,
  'Fair Delivery': 78,
};

const HIGHLIGHT_IDS: Record<(typeof HIGHLIGHT_MODES)[number], number> = {
  '1st inning': 69,
  '2nd inning': 70,
  '1st inn FOW': 71,
  '2nd inn FOW': 72,
  'CR Partnership': 73,
};

const TOURNAMENT_STAT_IDS: Record<(typeof TOURNAMENT_STAT_MODES)[number], number> = {
  'T10 batsman': 21,
  'T10 wickets': 22,
  'T10 6s': 23,
  'T10 4s': 24,
  'T10 Highest Scorer': 25,
  'T10 Valuable Player': 37,
};

interface TvOverlayControllerViewProps {
  state: CricketSuiteState;
  overlayUrl: string;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onCopyOverlayUrl: (url?: string, label?: string) => void;
  onGoToGroups: () => void;
  onToast: (msg: string) => void;
  onRequestLogout?: () => void;
}

export function TvOverlayControllerView({
  state,
  overlayUrl,
  updateState,
  onCopyOverlayUrl,
  onGoToGroups,
  onToast,
  onRequestLogout,
}: TvOverlayControllerViewProps) {
  const { session, isUnlocked, unlockWithCredentials, lockAndLogout } =
    useOverlayAccess();

  // Unified Login Gate Form State (verifies directly against Supabase `overlay_access_keys`)
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Controller UI State
  const [worldCupPayModalOpen, setWorldCupPayModalOpen] = useState(false);
  const [payModalThemeId] = useState<PaidThemeId>('worldcup');
  const { status: worldCupStatus, refresh: refreshWorldCupStatus } =
    useWorldCupServerUnlock();
  const [previewLayout, setPreviewLayout] = useState<'side' | 'top' | 'hidden'>('side');
  const [previewBg, setPreviewBg] = useState<'transparent' | 'dark' | 'green'>('transparent');
  const [previewScale, setPreviewScale] = useState(0.4);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [autoHideSeconds, setAutoHideSeconds] = useState<number>(0);
  const [autoHideRemaining, setAutoHideRemaining] = useState<number | null>(null);
  const [activeTransitionType, setActiveTransitionType] =
    useState<TransitionOverlayType | null>(null);
  const autoHideTimeoutRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);

  const cancelAutoHide = useCallback(() => {
    if (autoHideTimeoutRef.current !== null) {
      window.clearTimeout(autoHideTimeoutRef.current);
      autoHideTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setAutoHideRemaining(null);
  }, []);

  const scheduleAutoHide = useCallback(
    (durationSec: number, clearTransitionOnly = false) => {
      cancelAutoHide();
      if (durationSec <= 0) return;

      const totalMs = Math.round(durationSec * 1000);
      const endAt = Date.now() + totalMs;
      setAutoHideRemaining(Math.ceil(durationSec));

      countdownIntervalRef.current = window.setInterval(() => {
        const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
        setAutoHideRemaining(left > 0 ? left : null);
      }, 250);

      autoHideTimeoutRef.current = window.setTimeout(() => {
        cancelAutoHide();
        setActiveTransitionType(null);
        updateState((prev) => ({
          ...prev,
          overlay: clearTransitionOnly
            ? {
                ...prev.overlay,
                activeTransition: null,
              }
            : prev.overlay.mainCard.kind === 'CUSTOM_MESSAGE'
              ? {
                  ...prev.overlay,
                  mainCard: { kind: 'NONE' },
                  activeTransition: null,
                }
              : {
                  ...prev.overlay,
                  bottomScoreMode: 'EMPTY',
                  mainCard: { kind: 'NONE' },
                  activeTransition: null,
                },
        }));
      }, totalMs);
    },
    [cancelAutoHide, updateState]
  );

  useEffect(() => {
    return () => {
      cancelAutoHide();
    };
  }, [cancelAutoHide]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el || previewLayout === 'hidden') return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w > 0) setPreviewScale(w / 1280);
    };
    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [previewLayout]);

  const activeMatch = useMemo(
    () =>
      state.matches.find((m) => m.id === state.activeMatchId) ?? state.matches[0],
    [state.matches, state.activeMatchId]
  );

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.id, t])),
    [state.teams]
  );

  const activeTourGroups = useMemo(
    () =>
      state.groups.filter(
        (g) =>
          !activeMatch?.tournamentId ||
          g.tournamentId === activeMatch.tournamentId
      ),
    [state.groups, activeMatch?.tournamentId]
  );

  const allMatchBatters = useMemo(() => {
    if (!activeMatch) return [];
    const inn = activeMatch.innings[activeMatch.currentInningsIndex];
    const batTeam = teamMap.get(inn.battingTeamId);
    return batTeam?.players ?? [];
  }, [activeMatch, teamMap]);

  const allMatchBowlers = useMemo(() => {
    if (!activeMatch) return [];
    const inn = activeMatch.innings[activeMatch.currentInningsIndex];
    const bowlTeam = teamMap.get(inn.bowlingTeamId);
    return bowlTeam?.players ?? [];
  }, [activeMatch, teamMap]);

  const allMatchPlayers = useMemo(() => {
    if (!activeMatch) return [];
    const t1 = teamMap.get(activeMatch.team1Id)?.players ?? [];
    const t2 = teamMap.get(activeMatch.team2Id)?.players ?? [];
    return [...t1, ...t2];
  }, [activeMatch, teamMap]);

  const selectedTeamForStats = useMemo(
    () =>
      state.teams.find((t) => t.id === state.overlay.selectedTeamForStatsId) ??
      state.teams[0],
    [state.teams, state.overlay.selectedTeamForStatsId]
  );

  const selectedPomMatch = useMemo(
    () =>
      state.matches.find((m) => m.id === state.overlay.selectedPomMatchId) ??
      activeMatch,
    [state.matches, state.overlay.selectedPomMatchId, activeMatch]
  );

  const pomMatchPlayers = useMemo(() => {
    if (!selectedPomMatch) return allMatchPlayers;
    const t1 = teamMap.get(selectedPomMatch.team1Id)?.players ?? [];
    const t2 = teamMap.get(selectedPomMatch.team2Id)?.players ?? [];
    return [...t1, ...t2];
  }, [selectedPomMatch, teamMap, allMatchPlayers]);

  const handleLoadSampleMatch = () => {
    const bundle = createSampleOverlayBundle();
    const sampleMatch = bundle.matches[0];
    updateState((prev) => {
      const hasTour = prev.tournaments.some((t) => t.id === bundle.tournament.id);
      const hasGroup = prev.groups.some((g) => g.id === bundle.group.id);
      const existingTeamIds = new Set(prev.teams.map((t) => t.id));
      const newTeams = bundle.teams.filter((t) => !existingTeamIds.has(t.id));
      const hasMatch = prev.matches.some((m) => m.id === sampleMatch.id);
      return {
        ...prev,
        tournaments: hasTour ? prev.tournaments : [bundle.tournament, ...prev.tournaments],
        groups: hasGroup ? prev.groups : [bundle.group, ...prev.groups],
        teams: [...newTeams, ...prev.teams],
        matches: hasMatch ? prev.matches : [sampleMatch, ...prev.matches],
        activeTournamentId: bundle.tournament.id,
        activeMatchId: sampleMatch.id,
        overlay: {
          ...prev.overlay,
          bottomScoreMode: 'Score',
          mainCard: { kind: 'NONE' },
          selectedBatsmanId: sampleMatch.innings[1].strikerId,
          selectedBowlerId: sampleMatch.innings[1].bowlerId,
          selectedTeamForStatsId: bundle.teams[0].id,
          selectedTeamPlayerId: bundle.teams[0].players[0].id,
          selectedPomMatchId: sampleMatch.id,
          selectedPomPlayerId: sampleMatch.playerOfMatchId || bundle.teams[0].players[0].id,
        },
      };
    });
    onToast('Loaded live sample match data for all overlays!');
  };

  const handleOverlayLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const cleanId = loginId.trim();
    const cleanPass = password.trim();
    if (!cleanId || !cleanPass) {
      setLoginError('Please enter both Login ID and Password.');
      return;
    }

    setLoginLoading(true);
    try {
      const result = await unlockWithCredentials(cleanId, cleanPass);
      if (!result.ok) {
        setLoginError(result.error || 'Invalid Login ID or Password.');
        return;
      }
      setLoginId('');
      setPassword('');
      onToast(
        `Signed in as ${result.session?.accessId || cleanId}`
      );
    } catch {
      setLoginError('Unable to verify credentials. Please try again.');
    } finally {
      setLoginLoading(false);
    }
  };

  // ================= PROTECTED LOGIN GATE =================
  if (!isUnlocked || !session) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center py-6 px-3">
        <div className="w-full max-w-md rounded-2xl wo-card overflow-hidden">
          <div className="wo-header px-6 py-6 text-center text-white space-y-2">
            <div className="w-12 h-12 rounded-xl bg-white/20 border border-white/40 flex items-center justify-center mx-auto shadow-sm">
              <Tv className="w-6 h-6 text-white" aria-hidden="true" />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-orange-100">
              STAR EVENT LIVE
            </p>
            <h2 className="font-display font-black text-xl tracking-wide text-white">
              SCOREBOARD OVERLAY CONTROL
            </h2>
          </div>

          <form onSubmit={handleOverlayLoginSubmit} className="p-6 space-y-4">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#FFF3E0] border border-[#FF8C00]/35 text-[#B45309] text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#FF8C00] shrink-0" aria-hidden="true" />
              <span>Sign in with your Star Event Live Access ID and Password.</span>
            </div>

            {loginError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold"
              >
                {loginError}
              </div>
            )}

            <div>
              <label
                htmlFor="overlay-login-id"
                className="block text-xs font-bold text-[#E87500] uppercase tracking-wide mb-1.5"
              >
                Login ID
              </label>
              <input
                id="overlay-login-id"
                type="text"
                autoComplete="username"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="e.g. STAREVENTLIVE35484"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-slate-300 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#FF8C00] focus:border-[#FF8C00]"
              />
            </div>

            <div>
              <label
                htmlFor="overlay-login-password"
                className="block text-xs font-bold text-[#E87500] uppercase tracking-wide mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="overlay-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#FF8C00] focus:border-[#FF8C00]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#FF8C00]"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-3 rounded-lg wo-btn-primary disabled:opacity-60 text-white font-display font-bold text-sm tracking-wider"
            >
              {loginLoading ? 'VERIFYING...' : 'LOGIN'}
            </button>

            <p className="text-[11px] text-center text-slate-500 pt-1">
              Note: Public OBS &amp; vMix browser source links continue running live without requiring login.
            </p>
          </form>
        </div>
      </div>
    );
  }

  // ================= AUTHENTICATED OVERLAY CONTROL PANEL =================
  const { overlay } = state;
  const activeMatchTour = state.tournaments.find(
    (t) => t.id === activeMatch?.tournamentId
  );
  const activeMatchTourExpired = isTournamentExpired(activeMatchTour);

  const setMainCard = (card: MainOverlayCard, toastLabel?: string) => {
    if (card.kind !== 'NONE' && activeMatchTourExpired) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    setActiveTransitionType(null);
    if (card.kind === 'NONE') {
      cancelAutoHide();
      updateState((prev) => ({
        ...prev,
        overlay: {
          ...prev.overlay,
          bottomScoreMode:
            prev.overlay.mainCard.kind === 'CUSTOM_MESSAGE'
              ? prev.overlay.bottomScoreMode === 'EMPTY'
                ? 'Score'
                : prev.overlay.bottomScoreMode
              : 'EMPTY',
          mainCard: { kind: 'NONE' },
          activeTransition: null,
        },
      }));
      if (toastLabel) onToast(`Overlay off: ${toastLabel}`);
      return;
    }

    const isSideCard =
      (card.kind === 'BATSMAN_STATS' &&
        (card.mode === 'profile' ||
          card.mode === 'batsman' ||
          card.mode === 'tournament' ||
          card.mode === 'Against Teams' ||
          card.mode === 'Highlight')) ||
      (card.kind === 'BOWLER_STATS' &&
        (card.mode === 'profile' ||
          card.mode === 'bowler' ||
          card.mode === 'tournament' ||
          card.mode === 'Against Teams' ||
          card.mode === 'Highlight' ||
          card.mode === 'Head Last Ball')) ||
      (card.kind === 'PLAYER_OF_MATCH' && card.display === 'Stats') ||
      card.kind === 'TEAM_PLAYER_STATS';

    updateState((prev) => ({
      ...prev,
      overlay: {
        ...prev.overlay,
        bottomScoreMode:
          card.kind === 'CUSTOM_MESSAGE'
            ? prev.overlay.bottomScoreMode === 'EMPTY'
              ? 'Score'
              : prev.overlay.bottomScoreMode
            : isSideCard
              ? prev.overlay.bottomScoreMode
              : 'EMPTY',
        mainCard: card,
        activeTransition: null,
      },
    }));
    if (autoHideSeconds > 0) {
      scheduleAutoHide(autoHideSeconds);
    } else {
      cancelAutoHide();
    }
    if (toastLabel) {
      onToast(
        autoHideSeconds > 0
          ? `Overlay live: ${toastLabel} (auto-off in ${autoHideSeconds}s)`
          : `Overlay live: ${toastLabel}`
      );
    }
  };

  const toggleMainCard = (
    card: MainOverlayCard,
    isActive: boolean,
    label: string
  ) => {
    if (isActive) {
      setMainCard({ kind: 'NONE' }, 'Card cleared');
    } else {
      setMainCard(card, label);
    }
  };

  const handleSelectBottomMode = (
    mode: (typeof BOTTOM_SCORE_MODES)[number]
  ) => {
    if (mode !== 'EMPTY' && activeMatchTourExpired) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    setActiveTransitionType(null);

    if (mode === 'EMPTY') {
      cancelAutoHide();
      updateState((prev) => ({
        ...prev,
        overlay: {
          ...prev.overlay,
          bottomScoreMode: 'EMPTY',
          mainCard: { kind: 'NONE' },
          activeTransition: null,
        },
      }));
      onToast('Overlay off (EMPTY)');
      return;
    }

    updateState((prev) => ({
      ...prev,
      overlay: {
        ...prev.overlay,
        bottomScoreMode: mode,
        mainCard: { kind: 'NONE' },
        activeTransition: null,
      },
    }));

    // Keep live Score and Bottom Need steady until operator switches them manually
    if (mode === 'Score' || mode === 'Bottom Need') {
      cancelAutoHide();
      onToast(`Bottom score: ${mode} (Live)`);
    } else if (autoHideSeconds > 0) {
      scheduleAutoHide(autoHideSeconds);
      onToast(`Bottom score: ${mode} (auto-off in ${autoHideSeconds}s)`);
    } else {
      cancelAutoHide();
      onToast(`Bottom score: ${mode}`);
    }
  };

  const triggerTransition = (type: TransitionOverlayType) => {
    if (activeMatchTourExpired) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    setActiveTransitionType(type);
    updateState((prev) => ({
      ...prev,
      overlay: {
        ...prev.overlay,
        bottomScoreMode:
          prev.overlay.bottomScoreMode === 'EMPTY' ? 'Score' : prev.overlay.bottomScoreMode,
        mainCard: { kind: 'NONE' },
        activeTransition: {
          type,
          id: Date.now(),
        },
      },
    }));
    scheduleAutoHide(3.5, true);
    onToast(`Transition fired: ${type}`);
  };

  const handleClearOverlay = () => {
    cancelAutoHide();
    setActiveTransitionType(null);
    updateState((prev) => ({
      ...prev,
      overlay: {
        ...prev.overlay,
        bottomScoreMode: 'EMPTY',
        mainCard: { kind: 'NONE' },
        activeTransition: null,
      },
    }));
    onToast('Broadcast screen cleared (100% transparent).');
  };

  const chipBtn = (active: boolean) =>
    `px-3 py-2 rounded-lg text-xs font-bold tracking-wide transition-all text-center ${
      active ? 'wo-btn-active' : 'wo-btn-secondary'
    }`;

  const homeSelectClass =
    'px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#FF8C00] focus:border-[#FF8C00]';

  const homeInputClass =
    'w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#FF8C00] focus:border-[#FF8C00]';

  const renderPreviewPanel = () => (
    <div className="rounded-xl wo-card overflow-hidden">
      <div className="px-4 py-2.5 wo-header text-white flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-display font-bold tracking-wider text-white">
          LIVE 16:9 OBS / vMix PREVIEW
        </span>
        <div className="flex items-center gap-1.5 text-[10px] font-extrabold">
          {(
            [
              { id: 'transparent', label: 'Transparent' },
              { id: 'dark', label: 'Dark Field' },
              { id: 'green', label: 'Chroma' },
            ] as const
          ).map((bg) => (
            <button
              key={bg.id}
              type="button"
              onClick={() => setPreviewBg(bg.id)}
              className={`px-2 py-0.5 rounded transition-colors ${
                previewBg === bg.id
                  ? 'bg-white text-[#E87500]'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {bg.label}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={previewContainerRef}
        className="w-full aspect-video relative overflow-hidden"
        style={
          previewBg === 'green'
            ? { background: '#00B140' }
            : previewBg === 'dark'
              ? { background: 'radial-gradient(circle at center, #3A040C 0%, #070B28 100%)' }
              : {
                  backgroundColor: '#0F172A',
                  backgroundImage:
                    'linear-gradient(45deg, #1E293B 25%, transparent 25%), linear-gradient(-45deg, #1E293B 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1E293B 75%), linear-gradient(-45deg, transparent 75%, #1E293B 75%)',
                  backgroundSize: '20px 20px',
                  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
                }
        }
      >
        <div
          className="relative overflow-hidden"
          style={{
            width: '1280px',
            height: '720px',
            transform: `scale(${previewScale})`,
            transformOrigin: 'top left',
          }}
        >
          <BroadcastOverlayCanvas
            state={state}
            matchId={activeMatch?.id}
            bgMode={previewBg === 'green' ? 'green' : 'transparent'}
            worldCupUnlocked={worldCupStatus.unlocked}
            unlockedThemes={worldCupStatus.unlockedThemes}
          />
        </div>
      </div>
      <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] font-semibold text-slate-600">
        <span>
          Active:{' '}
          <strong className="text-slate-900">
            {activeTransitionType
              ? `Transition: ${activeTransitionType}`
              : overlay.mainCard.kind !== 'NONE'
                ? `${overlay.mainCard.kind}${
                    'mode' in overlay.mainCard
                      ? ` · ${overlay.mainCard.mode}`
                      : 'day' in overlay.mainCard
                        ? ` · ${overlay.mainCard.day}`
                        : 'display' in overlay.mainCard
                          ? ` · ${overlay.mainCard.display}`
                          : 'tab' in overlay.mainCard
                            ? ` · ${overlay.mainCard.tab}`
                            : ''
                  }`
                : `Bottom · ${overlay.bottomScoreMode}`}
          </strong>
        </span>
        <span className="text-[10px] font-mono text-slate-400">rgba(0,0,0,0)</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {activeMatchTourExpired && activeMatchTour && (
        <div
          role="alert"
          className="rounded-xl bg-red-600 text-white px-4 py-3 flex items-start gap-2.5 text-xs shadow-sm"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-bold text-sm">
              Tournament Expired — Broadcast Overlay Disabled
            </p>
            <p className="text-red-100 mt-0.5">
              &ldquo;{activeMatchTour.name}&rdquo; expired after{' '}
              {formatSingleDateHuman(
                getTournamentExpiryDate(activeMatchTour) || activeMatchTour.endDate
              )}
              . Select an active tournament match to broadcast live graphics.
            </p>
          </div>
        </div>
      )}

      {/* Top Bar: VMix Link, Toggles, Sample Data, Preview Layout, Lock */}
      <div className="rounded-xl wo-card p-4 space-y-3 text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#FFF3E0] border border-[#FF8C00]/35 text-[#E87500] font-mono text-[10px] font-bold uppercase tracking-wider">
                ROOM ID: {session.accessId}
              </span>
              <span className="text-xs text-slate-500">
                {session.label ? `${session.label} · ` : ''}Isolated Live OBS / vMix Control Panel
              </span>
            </div>
            <h2 className="font-display font-black text-base text-slate-900 tracking-wide mt-0.5">
              Scoreboard Overlay Control
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleLoadSampleMatch}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg wo-btn-secondary text-xs font-extrabold"
            >
              <Database className="w-3.5 h-3.5 text-[#FF8C00]" aria-hidden="true" />
              <span>Load Sample Match</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPreviewLayout((cur) =>
                  cur === 'side' ? 'top' : cur === 'top' ? 'hidden' : 'side'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg wo-btn-soft text-xs font-extrabold"
            >
              {previewLayout === 'side' ? (
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {previewLayout === 'side'
                  ? 'Preview: Side'
                  : previewLayout === 'top'
                    ? 'Preview: Top'
                    : 'Show Preview'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleClearOverlay}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg wo-btn-primary text-white text-xs font-bold"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Screen</span>
            </button>

            <button
              type="button"
              onClick={() => (onRequestLogout ? onRequestLogout() : lockAndLogout())}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg wo-btn-secondary text-xs font-bold"
            >
              <LogOut className="w-3.5 h-3.5 text-[#FF8C00]" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* OBS / vMix Public Overlay Links */}
        <ObsVmixLinkPanel
          baseOverlayUrl={overlayUrl}
          onCopyUrl={(url, label) => onCopyOverlayUrl(url, label)}
          compact
          homeTheme
        />

        {/* Visibility Toggles + Auto-Hide Timer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            {(
              [
                { key: 'showPlayerPhoto', label: 'Player Photo', attr: 'theme_with_photo' },
                { key: 'showTeamLogo', label: 'Team Logo', attr: 'score_with_logo_1' },
                { key: 'showChannelLogo', label: 'User Channel Logo', attr: 'score_with_logo_2' },
                { key: 'autoTransition', label: 'Auto Transition', attr: 'transition_auto' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <input
                  type="checkbox"
                  data-switch={item.attr}
                  checked={overlay[item.key]}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      overlay: { ...prev.overlay, [item.key]: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 rounded accent-[#FF8C00]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Timer className="w-3.5 h-3.5 text-[#FF8C00]" aria-hidden="true" />
              <span>Auto Hide:</span>
              <select
                value={autoHideSeconds}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setAutoHideSeconds(next);
                  if (next === 0) cancelAutoHide();
                }}
                aria-label="Auto hide duration"
                className="px-2 py-1 rounded-md bg-white border border-slate-300 text-xs font-bold text-[#E87500] focus:outline-hidden focus:ring-2 focus:ring-[#FF8C00]"
              >
                <option value={5}>5 sec</option>
                <option value={8}>8 sec</option>
                <option value={12}>12 sec</option>
                <option value={15}>15 sec</option>
                <option value={0}>Off (Manual)</option>
              </select>
            </label>

            {autoHideRemaining !== null && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FFF3E0] border border-[#FF8C00]/45 text-[#E87500] text-[11px] font-extrabold tabular-nums">
                <span>Auto-off in {autoHideRemaining}s</span>
                <button
                  type="button"
                  onClick={cancelAutoHide}
                  className="underline text-slate-900 hover:text-[#FF8C00] ml-1"
                >
                  Hold
                </button>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Top Preview Layout */}
      {previewLayout === 'top' && renderPreviewPanel()}

      {/* Main Split Container (Controller + Side-by-Side Sticky Live Preview) */}
      <div
        className={
          previewLayout === 'side'
            ? 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_480px] gap-4 items-start'
            : 'space-y-4'
        }
      >
        <div className="space-y-4 min-w-0">

      {/* 1. BOTTOM SCORE (All 19 Modes with exact IDs) */}
      <section className="rounded-xl wo-card overflow-hidden">
        <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
          BOTTOM SCORE &amp; LOWER-THIRD STRIPS
        </div>
        <div className="p-4 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
          {BOTTOM_SCORE_MODES.map((mode) => {
            const oid = BOTTOM_MODE_IDS[mode];
            const isActive =
              mode === 'EMPTY'
                ? overlay.bottomScoreMode === 'EMPTY' &&
                  overlay.mainCard.kind === 'NONE' &&
                  !activeTransitionType
                : overlay.bottomScoreMode === mode &&
                  overlay.mainCard.kind === 'NONE' &&
                  !activeTransitionType;
            return (
              <button
                key={mode}
                type="button"
                data-overlay-id={oid}
                onClick={() => handleSelectBottomMode(mode)}
                className={chipBtn(isActive)}
              >
                <span className="opacity-60 font-mono text-[10px] mr-1">#{oid}</span>
                {mode}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. MATCH STATS (All 18 Modes with exact IDs) */}
      <section className="rounded-xl wo-card overflow-hidden">
        <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase flex items-center justify-between">
          <span>MATCH STATS &amp; FIELD CANVASES</span>
          {overlay.mainCard.kind !== 'NONE' && (
            <button
              type="button"
              onClick={() => setMainCard({ kind: 'NONE' }, 'Main card hidden')}
              className="px-2.5 py-0.5 rounded bg-white text-[#E87500] hover:bg-orange-50 text-[10px] font-extrabold shadow-xs"
            >
              HIDE CARD
            </button>
          )}
        </div>
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {MATCH_STATS_MODES.map((mode) => {
            const oid = MATCH_STAT_IDS[mode];
            const active =
              overlay.mainCard.kind === 'MATCH_STATS' &&
              overlay.mainCard.mode === mode;
            return (
              <button
                key={mode}
                type="button"
                data-overlay-id={oid}
                onClick={() =>
                  toggleMainCard({ kind: 'MATCH_STATS', mode }, active, mode)
                }
                className={chipBtn(active)}
              >
                <span className="opacity-60 font-mono text-[10px] mr-1">#{oid}</span>
                {mode}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3 & 4. BATSMAN STATS (#batsmen) & BOWLER STATS (#bowler) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            BATSMAN STATS
          </div>
          <div className="p-4 space-y-3">
            <select
              id="batsmen"
              value={overlay.selectedBatsmanId || allMatchBatters[0]?.id || ''}
              onChange={(e) =>
                updateState((prev) => ({
                  ...prev,
                  overlay: { ...prev.overlay, selectedBatsmanId: e.target.value },
                }))
              }
              className={`w-full ${homeSelectClass}`}
            >
              {allMatchBatters.length === 0 ? (
                <option value="">No batters available in active match</option>
              ) : (
                allMatchBatters.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.jerseyNo} {p.name}
                  </option>
                ))
              )}
            </select>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {BATSMAN_STATS_MODES.map((mode) => {
                const oid = BATSMAN_STAT_IDS[mode];
                const pid = overlay.selectedBatsmanId || allMatchBatters[0]?.id || '';
                const active =
                  overlay.mainCard.kind === 'BATSMAN_STATS' &&
                  overlay.mainCard.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-overlay-id={oid}
                    onClick={() =>
                      toggleMainCard(
                        { kind: 'BATSMAN_STATS', mode, playerId: pid },
                        active,
                        `Batsman ${mode}`
                      )
                    }
                    className={chipBtn(active)}
                  >
                    <span className="opacity-60 font-mono text-[10px] mr-1">#{oid}</span>
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            BOWLER STATS
          </div>
          <div className="p-4 space-y-3">
            <select
              id="bowler"
              value={overlay.selectedBowlerId || allMatchBowlers[0]?.id || ''}
              onChange={(e) =>
                updateState((prev) => ({
                  ...prev,
                  overlay: { ...prev.overlay, selectedBowlerId: e.target.value },
                }))
              }
              className={`w-full ${homeSelectClass}`}
            >
              {allMatchBowlers.length === 0 ? (
                <option value="">No bowlers available in active match</option>
              ) : (
                allMatchBowlers.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.jerseyNo} {p.name}
                  </option>
                ))
              )}
            </select>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {BOWLER_STATS_MODES.map((mode) => {
                const oid = BOWLER_STAT_IDS[mode];
                const pid = overlay.selectedBowlerId || allMatchBowlers[0]?.id || '';
                const active =
                  overlay.mainCard.kind === 'BOWLER_STATS' &&
                  overlay.mainCard.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-overlay-id={oid}
                    onClick={() =>
                      toggleMainCard(
                        { kind: 'BOWLER_STATS', mode, playerId: pid },
                        active,
                        `Bowler ${mode}`
                      )
                    }
                    className={chipBtn(active)}
                  >
                    <span className="opacity-60 font-mono text-[10px] mr-1">#{oid}</span>
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* 5. TRANSITION OVERLAY + 6. GRAPHS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="lg:col-span-2 rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              TRANSITION OVERLAY
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-white cursor-pointer">
              <input
                type="checkbox"
                checked={overlay.autoTransition}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, autoTransition: e.target.checked },
                  }))
                }
                className="accent-white"
              />
              <span>Auto</span>
            </label>
          </div>
          <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {TRANSITION_OVERLAYS.map((t) => {
              const oid = TRANSITION_IDS[t];
              const isTransActive = activeTransitionType === t;
              return (
                <button
                  key={t}
                  type="button"
                  data-overlay-id={oid}
                  onClick={() => triggerTransition(t)}
                  className={`px-3 py-2.5 rounded-lg text-xs font-extrabold tracking-wide transition-all ${
                    isTransActive ? 'wo-trans-btn-active' : 'wo-trans-btn'
                  }`}
                >
                  <span className="opacity-70 font-mono text-[10px] mr-1">#{oid}</span>
                  {t}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            GRAPHS
          </div>
          <div className="p-4 grid grid-cols-2 gap-2">
            {(
              [
                { id: 'manhatt', label: 'Manhattan', oid: 33 },
                { id: 'worm', label: 'Worm', oid: 34 },
              ] as const
            ).map((g) => {
              const active =
                overlay.mainCard.kind === 'GRAPHS' &&
                overlay.mainCard.mode === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  data-overlay-id={g.oid}
                  onClick={() =>
                    toggleMainCard(
                      { kind: 'GRAPHS', mode: g.id },
                      active,
                      `${g.label} Graph`
                    )
                  }
                  className={chipBtn(active)}
                >
                  <span className="opacity-60 font-mono text-[10px] mr-1">#{g.oid}</span>
                  {g.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 7. POINTS TABLE + 8. HIGHLIGHTS + 9. DAYWISE STATS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase flex items-center justify-between">
            <span>POINTS TABLE</span>
            <button
              type="button"
              onClick={onGoToGroups}
              className="text-[10px] underline text-orange-100 hover:text-white"
            >
              Groups
            </button>
          </div>
          <div className="p-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const active =
                  overlay.mainCard.kind === 'POINTS_TABLE' &&
                  overlay.mainCard.groupId === 'ALL';
                toggleMainCard(
                  { kind: 'POINTS_TABLE', groupId: 'ALL' },
                  active,
                  'Points Table (All)'
                );
              }}
              className={chipBtn(
                overlay.mainCard.kind === 'POINTS_TABLE' &&
                  overlay.mainCard.groupId === 'ALL'
              )}
            >
              All Groups
            </button>
            {activeTourGroups.map((grp) => {
              const active =
                overlay.mainCard.kind === 'POINTS_TABLE' &&
                overlay.mainCard.groupId === grp.id;
              return (
                <button
                  key={grp.id}
                  type="button"
                  onClick={() =>
                    toggleMainCard(
                      { kind: 'POINTS_TABLE', groupId: grp.id },
                      active,
                      `Points Table · ${grp.name}`
                    )
                  }
                  className={chipBtn(active)}
                >
                  {grp.name}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            HIGHLIGHTS
          </div>
          <div className="p-4 grid grid-cols-2 gap-2">
            {HIGHLIGHT_MODES.map((mode) => {
              const oid = HIGHLIGHT_IDS[mode];
              const active =
                overlay.mainCard.kind === 'HIGHLIGHTS' &&
                overlay.mainCard.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-overlay-id={oid}
                  onClick={() =>
                    toggleMainCard({ kind: 'HIGHLIGHTS', mode }, active, mode)
                  }
                  className={chipBtn(active)}
                >
                  <span className="opacity-60 font-mono text-[10px] mr-1">#{oid}</span>
                  {mode}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            DAYWISE STATS (#27)
          </div>
          <div className="p-4 grid grid-cols-2 gap-2">
            {['Day 1', 'Day 2', 'Day 3', 'Day 4'].map((day, idx) => {
              const active =
                overlay.mainCard.kind === 'DAY_WISE' &&
                overlay.mainCard.day === day;
              return (
                <button
                  key={day}
                  type="button"
                  data-overlay-id={27}
                  data-tour-day-number={idx + 1}
                  onClick={() =>
                    toggleMainCard({ kind: 'DAY_WISE', day }, active, day)
                  }
                  className={chipBtn(active)}
                >
                  <span className="opacity-60 font-mono text-[10px] mr-1">#27</span>
                  {day}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 10. CUSTOM MESSAGE (#44) + HIGHLIGHT/TITLE BANNERS (#74 & #94) + 11. TOURNAMENT STATS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            CUSTOM MESSAGE, HIGHLIGHT &amp; TITLE BANNERS
          </div>
          <div className="p-4 space-y-3">
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Custom Message (#44)
              </p>
              <input
                id="message_heading"
                type="text"
                value={overlay.customMsgHeading}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, customMsgHeading: e.target.value },
                  }))
                }
                placeholder="Message Heading (e.g., SPONSOR ANNOUNCEMENT)"
                className={homeInputClass}
              />
              <textarea
                id="message_description"
                rows={2}
                value={overlay.customMsgDescription}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, customMsgDescription: e.target.value },
                  }))
                }
                placeholder="Message description text..."
                className={homeInputClass}
              />
              <button
                type="button"
                data-overlay-id={44}
                onClick={() => {
                  const active =
                    overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
                    overlay.mainCard.tab === 'CUSTOM MSG';
                  toggleMainCard(
                    {
                      kind: 'CUSTOM_MESSAGE',
                      tab: 'CUSTOM MSG',
                      heading: overlay.customMsgHeading || 'CUSTOM MESSAGE',
                      description: overlay.customMsgDescription,
                    },
                    active,
                    'Custom Message'
                  );
                }}
                className={`w-full ${chipBtn(
                  overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
                    overlay.mainCard.tab === 'CUSTOM MSG'
                )}`}
              >
                <span className="opacity-60 font-mono text-[10px] mr-1">#44</span>
                Custom Message
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Highlight Banner (#74) &amp; Title Banner (#94)
              </p>
              <input
                id="highlight_message_heading"
                type="text"
                value={overlay.highlightMsgHeading ?? ''}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, highlightMsgHeading: e.target.value },
                  }))
                }
                placeholder="Highlight / Title Heading (e.g., GRAND FINALE LIVE)"
                className={homeInputClass}
              />
              <input
                id="highlight_message_description"
                type="text"
                value={overlay.highlightMsgDescription ?? ''}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, highlightMsgDescription: e.target.value },
                  }))
                }
                placeholder="Highlight / Title Subline..."
                className={homeInputClass}
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-overlay-id={74}
                  onClick={() => {
                    const active =
                      overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
                      overlay.mainCard.tab === 'OTHER';
                    toggleMainCard(
                      {
                        kind: 'CUSTOM_MESSAGE',
                        tab: 'OTHER',
                        heading:
                          overlay.highlightMsgHeading ||
                          overlay.customMsgHeading ||
                          'MATCH HIGHLIGHT',
                        description:
                          overlay.highlightMsgDescription || overlay.customMsgDescription,
                      },
                      active,
                      'Highlight Banner'
                    );
                  }}
                  className={chipBtn(
                    overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
                      overlay.mainCard.tab === 'OTHER'
                  )}
                >
                  <span className="opacity-60 font-mono text-[10px] mr-1">#74</span>
                  Highlight Banner
                </button>
                <button
                  type="button"
                  data-overlay-id={94}
                  onClick={() => {
                    const active =
                      overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
                      overlay.mainCard.tab === 'TITLE';
                    toggleMainCard(
                      {
                        kind: 'CUSTOM_MESSAGE',
                        tab: 'TITLE',
                        heading:
                          overlay.highlightMsgHeading ||
                          overlay.customMsgHeading ||
                          'TITLE BANNER',
                        description:
                          overlay.highlightMsgDescription || overlay.customMsgDescription,
                      },
                      active,
                      'Title Banner'
                    );
                  }}
                  className={chipBtn(
                    overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
                      overlay.mainCard.tab === 'TITLE'
                  )}
                >
                  <span className="opacity-60 font-mono text-[10px] mr-1">#94</span>
                  Title Banner
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            TOURNAMENT STATS
          </div>
          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {TOURNAMENT_STAT_MODES.map((mode) => {
              const oid = TOURNAMENT_STAT_IDS[mode];
              const active =
                overlay.mainCard.kind === 'TOURNAMENT_STATS' &&
                overlay.mainCard.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-overlay-id={oid}
                  onClick={() =>
                    toggleMainCard({ kind: 'TOURNAMENT_STATS', mode }, active, mode)
                  }
                  className={chipBtn(active)}
                >
                  <span className="opacity-60 font-mono text-[10px] mr-1">#{oid}</span>
                  {mode}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 12. TEAMWISE PLAYER STATS (#tour_team, #tour_player) + 13. PLAYER OF THE MATCH (#tour_match, #99, #95) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            TEAMWISE PLAYER STATS
          </div>
          <div className="p-4 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <select
                id="tour_team"
                value={selectedTeamForStats?.id || ''}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: {
                      ...prev.overlay,
                      selectedTeamForStatsId: e.target.value,
                      selectedTeamPlayerId: '',
                    },
                  }))
                }
                className={homeSelectClass}
              >
                {state.teams.length === 0 ? (
                  <option value="">No teams yet</option>
                ) : (
                  state.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))
                )}
              </select>
              <select
                id="tour_player"
                value={
                  overlay.selectedTeamPlayerId ||
                  selectedTeamForStats?.players[0]?.id ||
                  ''
                }
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, selectedTeamPlayerId: e.target.value },
                  }))
                }
                className={homeSelectClass}
              >
                {(selectedTeamForStats?.players ?? []).length === 0 ? (
                  <option value="">No players</option>
                ) : (
                  (selectedTeamForStats?.players ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { category: 'batting', mode: 'Tournament Batting' },
                  { category: 'bowling', mode: 'Tournament Bowling' },
                ] as const
              ).map((item) => {
                const pid =
                  overlay.selectedTeamPlayerId ||
                  selectedTeamForStats?.players[0]?.id ||
                  '';
                const active =
                  overlay.mainCard.kind === 'TEAM_PLAYER_STATS' &&
                  overlay.mainCard.category === item.category;
                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() =>
                      toggleMainCard(
                        {
                          kind: 'TEAM_PLAYER_STATS',
                          teamId: selectedTeamForStats?.id || '',
                          playerId: pid,
                          category: item.category,
                          mode: item.mode,
                        },
                        active,
                        item.mode
                      )
                    }
                    className={chipBtn(active)}
                  >
                    {item.mode}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            PLAYER OF THE MATCH
          </div>
          <div className="p-4 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                id="tour_match"
                value={selectedPomMatch?.id || ''}
                onChange={(e) => {
                  const nextMatch = state.matches.find((m) => m.id === e.target.value);
                  updateState((prev) => ({
                    ...prev,
                    overlay: {
                      ...prev.overlay,
                      selectedPomMatchId: e.target.value,
                      selectedPomPlayerId: nextMatch?.playerOfMatchId || '',
                    },
                  }));
                }}
                className={homeSelectClass}
              >
                {state.matches.length === 0 ? (
                  <option value="">No matches yet</option>
                ) : (
                  state.matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.matchLabel}: {teamMap.get(m.team1Id)?.shortName || 'T1'} vs{' '}
                      {teamMap.get(m.team2Id)?.shortName || 'T2'}
                    </option>
                  ))
                )}
              </select>

              <select
                value={
                  overlay.selectedPomPlayerId ||
                  selectedPomMatch?.playerOfMatchId ||
                  pomMatchPlayers[0]?.id ||
                  ''
                }
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, selectedPomPlayerId: e.target.value },
                  }))
                }
                className={homeSelectClass}
              >
                {pomMatchPlayers.length === 0 ? (
                  <option value="">No players in match</option>
                ) : (
                  pomMatchPlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { display: 'Name', oid: 99, label: 'POTM Name' },
                  { display: 'Stats', oid: 95, label: 'POTM Stats' },
                ] as const
              ).map((item) => {
                const pid =
                  overlay.selectedPomPlayerId ||
                  selectedPomMatch?.playerOfMatchId ||
                  pomMatchPlayers[0]?.id ||
                  '';
                const active =
                  overlay.mainCard.kind === 'PLAYER_OF_MATCH' &&
                  overlay.mainCard.display === item.display;
                return (
                  <button
                    key={item.display}
                    type="button"
                    data-overlay-id={item.oid}
                    onClick={() =>
                      toggleMainCard(
                        {
                          kind: 'PLAYER_OF_MATCH',
                          playerId: pid,
                          matchId: selectedPomMatch?.id,
                          display: item.display,
                        },
                        active,
                        item.label
                      )
                    }
                    className={chipBtn(active)}
                  >
                    <span className="opacity-60 font-mono text-[10px] mr-1">#{item.oid}</span>
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
        </div>

        {/* Sticky Side-by-Side Live Preview Column */}
        {previewLayout === 'side' && (
          <div className="xl:sticky xl:top-4 space-y-3">{renderPreviewPanel()}</div>
        )}
      </div>

      <WorldCupUnlockModal
        open={worldCupPayModalOpen}
        themeId={payModalThemeId}
        onClose={() => setWorldCupPayModalOpen(false)}
        onUnlockSuccess={({ themeId: unlockedId, orderId, cfPaymentId }) => {
          void refreshWorldCupStatus();
          const unlockedProduct = getPaidThemeConfig(unlockedId);
          updateState((prev) => ({
            ...prev,
            user: {
              ...prev.user,
              userTheme: unlockedId,
              worldcupLastPaymentRef: cfPaymentId || orderId,
              customThemeColors: {
                ...prev.user.customThemeColors,
                enabled: false,
              },
            },
            overlay: {
              ...prev.overlay,
              bottomScoreMode:
                prev.overlay.bottomScoreMode === 'EMPTY'
                  ? 'Score'
                  : prev.overlay.bottomScoreMode,
            },
          }));
          onToast(`${unlockedProduct.productName} payment verified and activated live!`);
        }}
      />
    </div>
  );
}
