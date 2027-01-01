import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LogOut,
  Monitor,
  Sparkles,
  Timer,
  Trash2,
  Tv,
} from 'lucide-react';
import {
  getSessionCloudUserKey,
  useOverlayAccess,
} from '../../context/OverlayAccessContext';
import { AuthLoginSignupForm } from '../AuthLoginSignupForm';
import {
  BATSMAN_STATS_MODES,
  BOTTOM_SCORE_MODES,
  BOWLER_STATS_MODES,
  CricketSuiteState,
  HIGHLIGHT_MODES,
  MainOverlayCard,
  MATCH_STATS_MODES,
  OverlayThemeId,
  TOURNAMENT_STAT_MODES,
  TRANSITION_OVERLAYS,
  TransitionOverlayType,
} from '../../types/cricketSuite';
import {
  BROADCAST_THEMES,
  getActiveTournament,
} from '../../data/cricketSampleData';
import { BroadcastOverlayCanvas } from './BroadcastOverlayCanvas';
import { ObsVmixLinkPanel } from './ObsVmixLinkPanel';
import { WorldCupUnlockModal } from './WorldCupUnlockModal';
import {
  pushRealtimeScoreboardUpdate,
  sanitizeLiveRoomId,
} from '../../lib/realtimeLiveSync';
import {
  getPaidThemeConfig,
  isPaidThemeId,
  isThemeUnlockedInStatus,
  type PaidThemeId,
  useWorldCupServerUnlock,
} from '../../lib/worldCupUnlock';
import {
  hasCplThemeAccess,
  hasIsplThemeAccess,
  hasStarPulseThemeAccess,
} from '../../lib/themeQrUnlock';

interface TvOverlayControllerViewProps {
  state: CricketSuiteState;
  overlayUrl: string;
  carbonRedUnlocked?: boolean;
  lightningUnlocked?: boolean;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onCopyOverlayUrl: (url?: string, label?: string) => void;
  onGoToGroups: () => void;
  onToast: (msg: string) => void;
  onRequestLogout?: () => void;
}

export function TvOverlayControllerView({
  state,
  overlayUrl,
  carbonRedUnlocked = true,
  lightningUnlocked = true,
  updateState,
  onCopyOverlayUrl,
  onGoToGroups,
  onToast,
  onRequestLogout,
}: TvOverlayControllerViewProps) {
  const { session, isUnlocked, lockAndLogout } = useOverlayAccess();

  // Controller UI State
  const [worldCupPayModalOpen, setWorldCupPayModalOpen] = useState(false);
  const [payModalThemeId, setPayModalThemeId] = useState<PaidThemeId>('worldcup');
  const { status: worldCupStatus, refresh: refreshWorldCupStatus } =
    useWorldCupServerUnlock();
  const isplUnlocked =
    hasIsplThemeAccess(getSessionCloudUserKey(session)) ||
    hasIsplThemeAccess(session?.accessId) ||
    hasIsplThemeAccess(state.uid);
  const starPulseUnlocked =
    hasStarPulseThemeAccess(getSessionCloudUserKey(session)) ||
    hasStarPulseThemeAccess(session?.accessId) ||
    hasStarPulseThemeAccess(state.uid);
  const cplUnlocked =
    hasCplThemeAccess(getSessionCloudUserKey(session)) ||
    hasCplThemeAccess(session?.accessId) ||
    hasCplThemeAccess(state.uid);
  const [showPreviewMonitor, setShowPreviewMonitor] = useState(true);
  const [previewGreenBg, setPreviewGreenBg] = useState(false);
  const [previewScale, setPreviewScale] = useState(0.5);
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
    if (!el || !showPreviewMonitor) return;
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
  }, [showPreviewMonitor]);

  // Seed active overlay state to cloud live-sync hub when controller mounts
  // so newly opened vMix/OBS browser sources immediately display the active theme.
  const seededRoomRef = useRef<string>('');
  useEffect(() => {
    if (!isUnlocked || !session) return;
    const roomKey = sanitizeLiveRoomId(
      getSessionCloudUserKey(session) || session.accessId
    );
    if (!roomKey || seededRoomRef.current === roomKey) return;
    seededRoomRef.current = roomKey;
    void pushRealtimeScoreboardUpdate({
      roomId: roomKey,
      state,
      actionId: `ctrl_seed_${Date.now().toString(36)}`,
      deviceId: `ctrl_${roomKey}`,
      seq: Math.max(1, state.revision || 1),
    });
  }, [isUnlocked, session, state]);

  const currentActiveTour = useMemo(
    () => getActiveTournament(state.tournaments, state.activeTournamentId),
    [state.tournaments, state.activeTournamentId]
  );
  const currentActiveTourId = currentActiveTour?.id || '';

  const activeMatch = useMemo(() => {
    if (!currentActiveTourId) return undefined;
    return (
      state.matches.find(
        (m) => m.id === state.activeMatchId && m.tournamentId === currentActiveTourId
      ) ?? state.matches.find((m) => m.tournamentId === currentActiveTourId)
    );
  }, [state.matches, state.activeMatchId, currentActiveTourId]);

  const activeTourTeams = useMemo(
    () =>
      currentActiveTourId
        ? state.teams.filter((t) => t.tournamentId === currentActiveTourId)
        : [],
    [state.teams, currentActiveTourId]
  );

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.id, t])),
    [state.teams]
  );

  const activeTourGroups = useMemo(
    () =>
      currentActiveTourId
        ? state.groups.filter((g) => g.tournamentId === currentActiveTourId)
        : [],
    [state.groups, currentActiveTourId]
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
      activeTourTeams.find((t) => t.id === state.overlay.selectedTeamForStatsId) ??
      activeTourTeams[0],
    [activeTourTeams, state.overlay.selectedTeamForStatsId]
  );

  // ================= PROTECTED LOGIN GATE =================
  if (!isUnlocked || !session) {
    return (
      <div className="min-h-[72vh] rounded-2xl bg-gradient-to-b from-[#07113E] via-[#060E38] to-[#040926] flex items-center justify-center py-10 px-4">
        <div className="w-full max-w-[440px] space-y-6">
          <div className="flex flex-wrap items-baseline justify-center gap-x-2.5 gap-y-1 text-center">
            <h2 className="font-display font-extrabold text-3xl text-white tracking-tight">
              Login
            </h2>
            <span className="text-base font-semibold text-[#3B82F6]">
              Access Your Dashboard
            </span>
          </div>

          <AuthLoginSignupForm
            theme="navy"
            idPrefix="tv-overlay-auth"
            onLoginSuccess={(sess) =>
              onToast(`Signed in as ${sess?.accessId || 'User'}`)
            }
          />

          <p className="text-[11px] text-center text-white pt-1">
            Public OBS &amp; vMix browser source links continue running live without requiring login.
          </p>
        </div>
      </div>
    );
  }

  // ================= AUTHENTICATED OVERLAY CONTROL PANEL =================
  const { overlay } = state;

  const setMainCard = (card: MainOverlayCard, toastLabel?: string) => {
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

    updateState((prev) => ({
      ...prev,
      overlay: {
        ...prev.overlay,
        bottomScoreMode:
          card.kind === 'CUSTOM_MESSAGE'
            ? prev.overlay.bottomScoreMode === 'EMPTY'
              ? 'Score'
              : prev.overlay.bottomScoreMode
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
          nonce: `ctrl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          themeId: prev.user.userTheme,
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
    'px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-black focus:outline-hidden focus:ring-2 focus:ring-[#3B82F6] focus:border-[#3B82F6]';

  const homeInputClass =
    'w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-medium text-black placeholder:text-slate-600 focus:outline-hidden focus:ring-2 focus:ring-[#3B82F6] focus:border-[#3B82F6]';

  return (
    <div className="space-y-4">
      {/* Top Bar: VMix Link, Toggles, Match Switcher, Lock */}
      <div className="rounded-xl wo-card p-4 space-y-3 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#1A75FF]/25 border border-[#60A5FA]/60 text-white font-mono text-[10px] font-bold uppercase tracking-wider">
                ROOM ID: {session.accessId}
              </span>
              <span className="text-xs text-slate-100">
                {session.label ? `${session.label} · ` : ''}Isolated Live OBS / vMix Control Panel
              </span>
            </div>
            <h2 className="font-display font-black text-base text-white tracking-wide mt-0.5">
              Scoreboard Overlay Control
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setShowPreviewMonitor((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg wo-btn-soft text-xs font-extrabold"
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showPreviewMonitor ? 'Hide Monitor' : 'Live Monitor'}</span>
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
              <LogOut className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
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
                { key: 'showPlayerPhoto', label: 'Player Photo' },
                { key: 'showTeamLogo', label: 'Team Logo' },
                { key: 'showChannelLogo', label: 'User Channel Logo' },
                { key: 'autoTransition', label: 'Auto Transition' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={overlay[item.key]}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      overlay: { ...prev.overlay, [item.key]: e.target.checked },
                    }))
                  }
                  className="w-4 h-4 rounded accent-[#3B82F6]"
                />
                <span>{item.label}</span>
              </label>
            ))}

            <label className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(overlay.fullScreenEventOverlay)}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, fullScreenEventOverlay: enabled },
                  }));
                  onToast(
                    enabled
                      ? 'Full Screen Overlay ON (4 / 6 / Wicket will show full-screen)'
                      : 'Full Screen Overlay OFF (4 / 6 / Wicket will show on bottom scoreboard)'
                  );
                }}
                className="w-4 h-4 rounded accent-[#3B82F6]"
              />
              <span>Full Screen Overlay</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
              <Timer className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
              <span>Auto Hide:</span>
              <select
                value={autoHideSeconds}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setAutoHideSeconds(next);
                  if (next === 0) cancelAutoHide();
                }}
                aria-label="Auto hide duration"
                className="px-2 py-1 rounded-md bg-white border border-slate-300 text-xs font-bold text-black focus:outline-hidden focus:ring-2 focus:ring-[#3B82F6]"
              >
                <option value={5}>5 sec</option>
                <option value={8}>8 sec</option>
                <option value={12}>12 sec</option>
                <option value={15}>15 sec</option>
                <option value={0}>Off (Manual)</option>
              </select>
            </label>

            {autoHideRemaining !== null && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1A75FF]/25 border border-[#60A5FA]/50 text-white text-[11px] font-extrabold tabular-nums">
                <span>Auto-off in {autoHideRemaining}s</span>
                <button
                  type="button"
                  onClick={cancelAutoHide}
                  className="underline text-amber-300 hover:text-white ml-1"
                >
                  Hold
                </button>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Collapsible Live 16:9 Broadcast Preview Monitor */}
      {showPreviewMonitor && (
        <div className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white flex items-center justify-between text-xs">
            <span className="font-display font-bold tracking-wider text-white">
              LIVE 16:9 OBS / vMix PREVIEW MONITOR
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-white">
              <input
                type="checkbox"
                checked={previewGreenBg}
                onChange={(e) => setPreviewGreenBg(e.target.checked)}
                className="accent-white"
              />
              <span>Chroma Green Screen</span>
            </label>
          </div>
          <div
            ref={previewContainerRef}
            className="w-full aspect-video relative overflow-hidden"
            style={{
              background: previewGreenBg
                ? '#00B140'
                : 'radial-gradient(circle at center, #3A040C 0%, #070B28 100%)',
            }}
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
                bgMode={previewGreenBg ? 'green' : 'transparent'}
                worldCupUnlocked={worldCupStatus.unlocked}
                unlockedThemes={worldCupStatus.unlockedThemes}
                carbonRedUnlocked={carbonRedUnlocked}
                lightningUnlocked={lightningUnlocked}
                isplUnlocked={isplUnlocked}
                starPulseUnlocked={starPulseUnlocked}
                cplUnlocked={cplUnlocked}
              />
            </div>

            {overlay.bottomScoreMode === 'EMPTY' &&
              overlay.mainCard.kind === 'NONE' &&
              !activeTransitionType && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center bg-slate-950/55 backdrop-blur-[1px]">
                  <span className="px-3 py-1 rounded-full bg-white/15 border border-white/25 text-white text-xs font-bold uppercase tracking-wider">
                    Scoreboard Hidden (EMPTY)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectBottomMode('Score')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg wo-btn-primary text-white text-xs font-extrabold shadow-lg"
                  >
                    <Tv className="w-4 h-4" aria-hidden="true" />
                    <span>Show Live Scoreboard on OBS / vMix</span>
                  </button>
                </div>
              )}
          </div>
        </div>
      )}

      {/* 1. BOTTOM SCORE (All 19 Modes) */}
      <section className="rounded-xl wo-card overflow-hidden">
        <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
          BOTTOM SCORE
        </div>
        <div className="p-4 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2">
          {BOTTOM_SCORE_MODES.map((mode) => {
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
                onClick={() => handleSelectBottomMode(mode)}
                className={chipBtn(isActive)}
              >
                {mode}
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. MATCH STATS (All 18 Modes) */}
      <section className="rounded-xl wo-card overflow-hidden">
        <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase flex items-center justify-between">
          <span>MATCH STATS</span>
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
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {MATCH_STATS_MODES.map((mode) => {
            const active =
              overlay.mainCard.kind === 'MATCH_STATS' &&
              overlay.mainCard.mode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() =>
                  toggleMainCard({ kind: 'MATCH_STATS', mode }, active, mode)
                }
                className={chipBtn(active)}
              >
                {mode}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3 & 4. BATSMAN STATS & BOWLER STATS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            BATSMAN STATS
          </div>
          <div className="p-4 space-y-3">
            <select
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
                const pid = overlay.selectedBatsmanId || allMatchBatters[0]?.id || '';
                const active =
                  overlay.mainCard.kind === 'BATSMAN_STATS' &&
                  overlay.mainCard.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      toggleMainCard(
                        { kind: 'BATSMAN_STATS', mode, playerId: pid },
                        active,
                        `Batsman ${mode}`
                      )
                    }
                    className={chipBtn(active)}
                  >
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
                const pid = overlay.selectedBowlerId || allMatchBowlers[0]?.id || '';
                const active =
                  overlay.mainCard.kind === 'BOWLER_STATS' &&
                  overlay.mainCard.mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      toggleMainCard(
                        { kind: 'BOWLER_STATS', mode, playerId: pid },
                        active,
                        `Bowler ${mode}`
                      )
                    }
                    className={chipBtn(active)}
                  >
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
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              TRANSITION OVERLAY
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const next = !Boolean(overlay.fullScreenEventOverlay);
                  updateState((prev) => ({
                    ...prev,
                    overlay: { ...prev.overlay, fullScreenEventOverlay: next },
                  }));
                  onToast(
                    next
                      ? 'Full Screen Overlay ON'
                      : 'Full Screen Overlay OFF (Bottom Scoreboard mode)'
                  );
                }}
                className={`px-2.5 py-1 rounded text-[10px] font-extrabold tracking-wider uppercase whitespace-nowrap ${
                  overlay.fullScreenEventOverlay
                    ? 'bg-slate-950 text-amber-300 border border-amber-300/60'
                    : 'bg-white/20 text-white border border-white/40 hover:bg-white/30'
                }`}
              >
                Full Screen: {overlay.fullScreenEventOverlay ? 'ON' : 'OFF'}
              </button>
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
          </div>
          <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {TRANSITION_OVERLAYS.map((t) => {
              const isTransActive = activeTransitionType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => triggerTransition(t)}
                  className={`px-3 py-2.5 rounded-lg text-xs font-extrabold tracking-wide transition-all ${
                    isTransActive ? 'wo-trans-btn-active' : 'wo-trans-btn'
                  }`}
                >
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
                { id: 'manhatt', label: 'Manhattan' },
                { id: 'worm', label: 'Worm' },
              ] as const
            ).map((g) => {
              const active =
                overlay.mainCard.kind === 'GRAPHS' &&
                overlay.mainCard.mode === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() =>
                    toggleMainCard(
                      { kind: 'GRAPHS', mode: g.id },
                      active,
                      `${g.label} Graph`
                    )
                  }
                  className={chipBtn(active)}
                >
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
              const active =
                overlay.mainCard.kind === 'HIGHLIGHTS' &&
                overlay.mainCard.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    toggleMainCard({ kind: 'HIGHLIGHTS', mode }, active, mode)
                  }
                  className={chipBtn(active)}
                >
                  {mode}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            DAYWISE STATS
          </div>
          <div className="p-4 grid grid-cols-2 gap-2">
            {['Day 1', 'Day 2', 'Day 3', 'Day 4'].map((day) => {
              const active =
                overlay.mainCard.kind === 'DAY_WISE' &&
                overlay.mainCard.day === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() =>
                    toggleMainCard({ kind: 'DAY_WISE', day }, active, day)
                  }
                  className={chipBtn(active)}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 10. CUSTOM MESSAGE + 11. TOURNAMENT STATS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            CUSTOM MESSAGE
          </div>
          <div className="p-4 space-y-2.5">
            <input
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
            <div className="grid grid-cols-2 gap-2">
              {(['CUSTOM MSG', 'OTHER'] as const).map((tab) => {
                const displayLabel = tab === 'OTHER' ? 'HIGHLIGHT' : 'CUSTOM MSG';
                const active =
                  overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
                  overlay.mainCard.tab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() =>
                      toggleMainCard(
                        {
                          kind: 'CUSTOM_MESSAGE',
                          tab,
                          heading: overlay.customMsgHeading || displayLabel,
                          description: overlay.customMsgDescription,
                        },
                        active,
                        displayLabel
                      )
                    }
                    className={chipBtn(active)}
                  >
                    {displayLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            TOURNAMENT STATS
          </div>
          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {TOURNAMENT_STAT_MODES.map((mode) => {
              const active =
                overlay.mainCard.kind === 'TOURNAMENT_STATS' &&
                overlay.mainCard.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    toggleMainCard({ kind: 'TOURNAMENT_STATS', mode }, active, mode)
                  }
                  className={chipBtn(active)}
                >
                  {mode}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 12. TEAMWISE PLAYER STATS + 13. PLAYER OF THE MATCH */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-xl wo-card overflow-hidden">
          <div className="px-4 py-2.5 wo-header text-white font-display font-bold text-xs tracking-wider uppercase">
            TEAMWISE PLAYER STATS
          </div>
          <div className="p-4 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <select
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
                {activeTourTeams.length === 0 ? (
                  <option value="">No teams yet</option>
                ) : (
                  activeTourTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))
                )}
              </select>
              <select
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
            <select
              value={
                overlay.selectedPomPlayerId ||
                activeMatch?.playerOfMatchId ||
                allMatchPlayers[0]?.id ||
                ''
              }
              onChange={(e) =>
                updateState((prev) => ({
                  ...prev,
                  overlay: { ...prev.overlay, selectedPomPlayerId: e.target.value },
                }))
              }
              className={`w-full ${homeSelectClass}`}
            >
              {allMatchPlayers.length === 0 ? (
                <option value="">No players in active match</option>
              ) : (
                allMatchPlayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
            <div className="grid grid-cols-2 gap-2">
              {(['Name', 'Stats'] as const).map((display) => {
                const pid =
                  overlay.selectedPomPlayerId ||
                  activeMatch?.playerOfMatchId ||
                  allMatchPlayers[0]?.id ||
                  '';
                const active =
                  overlay.mainCard.kind === 'PLAYER_OF_MATCH' &&
                  overlay.mainCard.display === display;
                return (
                  <button
                    key={display}
                    type="button"
                    onClick={() =>
                      toggleMainCard(
                        { kind: 'PLAYER_OF_MATCH', playerId: pid, display },
                        active,
                        `Player of Match (${display})`
                      )
                    }
                    className={chipBtn(active)}
                  >
                    POM {display}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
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
              userTheme: 'lightning-pro',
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
