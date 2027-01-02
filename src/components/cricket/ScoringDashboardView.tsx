import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Ban,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Lock,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Trophy,
  Tv,
  Undo2,
  UserPen,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { generateActionId } from '../../lib/firestoreLiveSync';
import type { LiveSyncConnectionStatus } from '../../lib/rtdbLiveSync';
import { processLogoImageFile } from '../../lib/imageUpload';
import {
  applyDeliveryToMatch,
  BROADCAST_THEMES,
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  computeCurrentPartnership,
  computeOversBreakdown,
  computePartnershipsList,
  DeliveryInput,
  ensureMatchInningsIntegrity,
  expandDateRange,
  formatOvers,
  formatSingleDateHuman,
  formatTournamentCountdown,
  getActiveTournament,
  getBallPillLabel,
  getTodayLocalDateStr,
  getTournamentExpiresAtMs,
  getTournamentExpiryDate,
  isMatchTournamentExpired,
  isTournamentExpired,
  reconcileMatchCompletion,
  TOURNAMENT_EXPIRED_MESSAGE,
  canUndoMatchDelivery,
  undoLastDelivery,
} from '../../data/cricketSampleData';
import {
  BallEvent,
  BATSMAN_STATS_MODES,
  BOWLER_STATS_MODES,
  type BatsmanStatsMode,
  type BottomScoreMode,
  type BowlerStatsMode,
  CricketMatch,
  CricketSuiteState,
  type HighlightMode,
  InningsState,
  type MatchStatsMode,
  OverlayThemeId,
  Player,
  Team,
  TransitionOverlayType,
  WicketType,
} from '../../types/cricketSuite';
import {
  MatchSummaryFullscreenOverlay,
  MatchSummaryModal,
} from './MatchSummaryStudioView';
import { QuickOverlayBottomSheet } from './QuickOverlayBottomSheet';
import { WorldCupUnlockModal } from './WorldCupUnlockModal';
import { ScoringTournamentCountdown } from './TournamentCountdownBadge';
import {
  TournamentPaymentModal,
  type VerifiedTournamentPaymentResult,
} from './TournamentPaymentModal';
import { clampTournamentDays } from '../../lib/tournamentQuota';
import {
  getPaidThemeConfig,
  isPaidThemeId,
  isThemeUnlockedInStatus,
  type PaidThemeId,
  useWorldCupServerUnlock,
} from '../../lib/worldCupUnlock';

interface ScoringDashboardViewProps {
  state: CricketSuiteState;
  overlayUrl: string;
  updateState: (
    updater: (prev: CricketSuiteState) => CricketSuiteState,
    options?: { actionId?: string }
  ) => void;
  onCopyOverlayUrl: (url?: string, label?: string) => void;
  onGoToGroups: () => void;
  onOpenOverlayController: () => void;
  onNavigateToMatches?: () => void;
  onOpenMatchSummary?: (matchId: string) => void;
  onRequestLogout?: () => void;
  onToast: (msg: string) => void;
  firestoreStatus?: LiveSyncConnectionStatus;
  rtdbStatus?: LiveSyncConnectionStatus;
  rtdbError?: string | null;
  rtdbLastUpdatedAt?: number | null;
  lastSyncLatencyMs?: number | null;
  lastSyncedAt?: number | null;
  lastSyncSource?: 'supabase' | 'sse' | 'firestore' | 'rtdb' | 'both' | 'local';
  canonicalRoomId?: string;
  firebaseUserEmail?: string | null;
  onConnectFirebaseLive?: () => Promise<unknown>;
  onSyncNow?: () => void;
}

type ScoringTab = 'scoring' | 'scorecard' | 'overs';

function CricketBatIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16.5 7.5 20.5 3.5"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M14.4 6.4a1.2 1.2 0 0 1 1.7 0l1.5 1.5a1.2 1.2 0 0 1 0 1.7L9.3 17.9a2.2 2.2 0 0 1-3.1 0l-1.1-1.1a2.2 2.2 0 0 1 0-3.1l9.3-7.3Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function ScoringDashboardView({
  state,
  overlayUrl: _overlayUrl,
  updateState,
  onCopyOverlayUrl: _onCopyOverlayUrl,
  onGoToGroups: _onGoToGroups,
  onOpenOverlayController: _onOpenOverlayController,
  onNavigateToMatches,
  onOpenMatchSummary,
  onRequestLogout: _onRequestLogout,
  onToast,
  firestoreStatus = 'reconnecting',
  rtdbStatus,
  rtdbError = null,
  rtdbLastUpdatedAt = null,
  lastSyncLatencyMs = null,
  lastSyncedAt = null,
  lastSyncSource = 'local',
  canonicalRoomId: _canonicalRoomId,
  firebaseUserEmail: _firebaseUserEmail,
  onConnectFirebaseLive: _onConnectFirebaseLive,
  onSyncNow,
}: ScoringDashboardViewProps) {
  const lastScoringActionTsRef = useRef<number>(0);
  const lastUndoActionTsRef = useRef<number>(0);
  const [activeTab, setActiveTab] = useState<ScoringTab>(() => {
    if (typeof window === 'undefined') return 'scoring';
    const saved = window.sessionStorage.getItem('starevent_scoring_tab_v1');
    return saved === 'scoring' || saved === 'scorecard' || saved === 'overs'
      ? saved
      : 'scoring';
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem('starevent_scoring_tab_v1', activeTab);
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);
  const [matchSummaryModalOpen, setMatchSummaryModalOpen] = useState(false);
  const [summaryFullscreenOpen, setSummaryFullscreenOpen] = useState(false);
  const [quickOverlaySheetOpen, setQuickOverlaySheetOpen] = useState(false);
  const [desktopStatsDrawer, setDesktopStatsDrawer] = useState<'none' | 'batsman' | 'bowler'>('none');
  const [desktopBatsmanId, setDesktopBatsmanId] = useState<string>('');
  const [desktopBowlerId, setDesktopBowlerId] = useState<string>('');
  const [worldCupPayModalOpen, setWorldCupPayModalOpen] = useState(false);
  const [payModalThemeId, setPayModalThemeId] = useState<PaidThemeId>('worldcup');
  const { status: worldCupStatus, refresh: refreshWorldCupStatus } =
    useWorldCupServerUnlock();
  const [scorecardInningsTab, setScorecardInningsTab] = useState<0 | 1>(0);
  const [keypadPanel, setKeypadPanel] = useState<
    | 'main'
    | 'NB'
    | 'NB_LB'
    | 'NB_BYE'
    | 'WD'
    | 'LB'
    | 'BYE'
    | 'DCL'
    | 'MORE'
    | 'PENALTY'
    | 'MORE_RUNS'
  >('main');
  const [changeTargetModalOpen, setChangeTargetModalOpen] = useState(false);
  const [quickTargetValue, setQuickTargetValue] = useState('');
  const [changeOverModalOpen, setChangeOverModalOpen] = useState(false);
  const [quickOverValue, setQuickOverValue] = useState('6');
  const [walkOverModalOpen, setWalkOverModalOpen] = useState(false);
  const [walkOverWinnerId, setWalkOverWinnerId] = useState('');
  const [matchSettingModalOpen, setMatchSettingModalOpen] = useState(false);

  const [wicketModalOpen, setWicketModalOpen] = useState(false);
  const [wicketStep, setWicketStep] = useState<'types' | 'runout'>('types');
  const [wicketType, setWicketType] = useState<WicketType>('Bowled');
  const [wicketDismissedId, setWicketDismissedId] = useState<string>('');
  const [wicketRunsCompleted, setWicketRunsCompleted] = useState<number>(0);
  const [runOutExtraType, setRunOutExtraType] = useState<'none' | 'WD' | 'NB'>('none');
  const [, setWicketNextBatterId] = useState<string>('');

  const [playerPickerSlot, setPlayerPickerSlot] = useState<
    'striker' | 'nonStriker' | 'bowler' | null
  >(null);
  const [slotMenuOpen, setSlotMenuOpen] = useState<
    'striker' | 'nonStriker' | 'bowler' | null
  >(null);
  const [editPlayerModal, setEditPlayerModal] = useState<{
    slot: 'striker' | 'nonStriker' | 'bowler';
    playerId: string;
    teamId: string;
  } | null>(null);
  const [editPlayerName, setEditPlayerName] = useState('');
  const [editPlayerNameError, setEditPlayerNameError] = useState('');
  const [editBatterScore, setEditBatterScore] = useState('0');
  const [editBatterBalls, setEditBatterBalls] = useState('0');
  const [editBatter4s, setEditBatter4s] = useState('0');
  const [editBatter6s, setEditBatter6s] = useState('0');
  const [editBowlerOvers, setEditBowlerOvers] = useState('0.0');
  const [editBowlerMaidens, setEditBowlerMaidens] = useState('0');
  const [editBowlerRuns, setEditBowlerRuns] = useState('0');
  const [editBowlerWickets, setEditBowlerWickets] = useState('0');
  const [quickPlayerName, setQuickPlayerName] = useState('');
  const [quickBatterNameError, setQuickBatterNameError] = useState('');

  const [editScoreModalOpen, setEditScoreModalOpen] = useState(false);
  const [editInningsIdx, setEditInningsIdx] = useState<0 | 1>(0);
  const [editRuns, setEditRuns] = useState('0');
  const [editWickets, setEditWickets] = useState('0');
  const [editBalls, setEditBalls] = useState('0');
  const [editWides, setEditWides] = useState('0');
  const [editNoBalls, setEditNoBalls] = useState('0');
  const [editByes, setEditByes] = useState('0');
  const [editLegByes, setEditLegByes] = useState('0');
  const [editMaxOvers, setEditMaxOvers] = useState('6');
  const [editTarget, setEditTarget] = useState('');

  const [tossModalOpen, setTossModalOpen] = useState(false);
  const [tossWinnerId, setTossWinnerId] = useState('');
  const [tossDecision, setTossDecision] = useState<'Bat' | 'Bowl'>('Bat');

  const [pomModalOpen, setPomModalOpen] = useState(false);
  const [selectedPomId, setSelectedPomId] = useState('');

  // Over completion & bowler change popup state
  const [overCompleteModalOpen, setOverCompleteModalOpen] = useState(false);
  const [selectedNextBowlerId, setSelectedNextBowlerId] = useState('');
  const [bowlerConfirmedBanner, setBowlerConfirmedBanner] = useState<{
    bowlerName: string;
    overNumber: number;
    photoUrl?: string;
    initials: string;
  } | null>(null);
  const lastPromptedOverKeyRef = useRef<string>('');
  const confirmTimerRef = useRef<number | null>(null);

  // 1st Innings End & Switch to 2nd Innings + 2nd Innings Player/Bowler Setup state
  const [inningsSwitchModalOpen, setInningsSwitchModalOpen] = useState(false);
  const [endInningAllOut, setEndInningAllOut] = useState(false);
  const [inlineEditPlayerId, setInlineEditPlayerId] = useState<string | null>(null);
  const [inlineEditPlayerName, setInlineEditPlayerName] = useState('');
  const [secondInningsSetupModalOpen, setSecondInningsSetupModalOpen] = useState(false);
  const [inn2StrikerId, setInn2StrikerId] = useState('');
  const [inn2NonStrikerId, setInn2NonStrikerId] = useState('');
  const [inn2BowlerId, setInn2BowlerId] = useState('');
  const [quickBowlPlayerName, setQuickBowlPlayerName] = useState('');
  const lastPromptedInningsBreakKeyRef = useRef<string>('');
  const lastPromptedSecondInnSetupKeyRef = useRef<string>('');

  // Wicket Fallen -> Mandatory Next Batter Selection state
  const [newBatterModalOpen, setNewBatterModalOpen] = useState(false);
  const [selectedNextBatterId, setSelectedNextBatterId] = useState('');
  const lastPromptedNewBatterKeyRef = useRef<string>('');

  // Match Completed -> Confirmation Popup & Match Summary in Overs tab
  const [matchCompleteModalOpen, setMatchCompleteModalOpen] = useState(false);
  const [matchCompleteUndoStep, setMatchCompleteUndoStep] = useState(false);
  const [oversInningsTab, setOversInningsTab] = useState<0 | 1>(0);
  const lastPromptedMatchCompleteKeyRef = useRef<string>('');
  const quickTeamLogoInputRef = useRef<HTMLInputElement | null>(null);
  const quickLogoTargetTeamIdRef = useRef<string | null>(null);

  const triggerScoringTeamLogoUpload = (teamId: string | undefined) => {
    if (!teamId) return;
    if (match && (match.status === 'completed' || match.innings[1]?.completed)) return;
    quickLogoTargetTeamIdRef.current = teamId;
    quickTeamLogoInputRef.current?.click();
  };

  const handleScoringTeamLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetTeamId = quickLogoTargetTeamIdRef.current;
    if (!file || !targetTeamId) return;
    try {
      const dataUrl = await processLogoImageFile(file, 240);
      const targetTeam = state.teams.find((t) => t.id === targetTeamId);
      updateState((prev) => ({
        ...prev,
        teams: prev.teams.map((tm) =>
          tm.id === targetTeamId ? { ...tm, logoUrl: dataUrl } : tm
        ),
        overlay: {
          ...prev.overlay,
          showTeamLogo: true,
        },
      }));
      onToast(`Team logo updated for ${targetTeam?.name || 'Team'}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not upload team logo.');
    } finally {
      quickLogoTargetTeamIdRef.current = null;
    }
  };

  const currentActiveTour = useMemo(
    () => getActiveTournament(state.tournaments, state.activeTournamentId),
    [state.tournaments, state.activeTournamentId]
  );

  const match: CricketMatch | undefined = useMemo(() => {
    const activeTourId = currentActiveTour?.id || '';
    if (!activeTourId) return undefined;
    const matchesList = Array.isArray(state.matches) ? state.matches : [];
    const exactMatch = matchesList.find(
      (m) => m.id === state.activeMatchId && m.tournamentId === activeTourId
    );
    if (exactMatch) {
      return ensureMatchInningsIntegrity(exactMatch);
    }
    const tourMatches = matchesList.filter((m) => m.tournamentId === activeTourId);
    if (tourMatches.length === 0) return undefined;
    const ranked = [...tourMatches].sort((a, b) => {
      const aLive = a.status === 'live' ? 1 : 0;
      const bLive = b.status === 'live' ? 1 : 0;
      if (bLive !== aLive) return bLive - aLive;
      const aCreated = Number(a.createdAt) || 0;
      const bCreated = Number(b.createdAt) || 0;
      if (bCreated !== aCreated) return bCreated - aCreated;
      const aBalls =
        (Array.isArray(a.innings?.[0]?.balls) ? a.innings[0].balls.length : 0) +
        (Array.isArray(a.innings?.[1]?.balls) ? a.innings[1].balls.length : 0);
      const bBalls =
        (Array.isArray(b.innings?.[0]?.balls) ? b.innings[0].balls.length : 0) +
        (Array.isArray(b.innings?.[1]?.balls) ? b.innings[1].balls.length : 0);
      return bBalls - aBalls;
    });
    return ensureMatchInningsIntegrity(ranked[0]);
  }, [state.matches, state.activeMatchId, currentActiveTour?.id]);

  const tournament = useMemo(
    () =>
      match
        ? state.tournaments.find((t) => t.id === match.tournamentId)
        : currentActiveTour,
    [state.tournaments, match, currentActiveTour]
  );

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.id, t])),
    [state.teams]
  );

  const activeInnSafe = match ? match.innings[match.currentInningsIndex] : undefined;
  const activeInnSafeBallsLen = Array.isArray(activeInnSafe?.balls) ? activeInnSafe.balls.length : 0;
  const isPendingNewBatterSafe = Boolean(
    match &&
      activeInnSafe &&
      !activeInnSafe.completed &&
      match.status !== 'completed' &&
      (activeInnSafe.pendingNewBatter ||
        (activeInnSafeBallsLen > 0 &&
          (!activeInnSafe.strikerId || !activeInnSafe.nonStrikerId)))
  );
  const newBatterPromptKey =
    isPendingNewBatterSafe && match && activeInnSafe
      ? `${match.id}:${match.currentInningsIndex}:newbat:${activeInnSafe.wickets}:${activeInnSafeBallsLen}`
      : '';

  const isPendingBowlerChangeSafe = Boolean(
    match &&
      activeInnSafe &&
      activeInnSafe.pendingBowlerChange &&
      !activeInnSafe.completed &&
      match.status !== 'completed'
  );
  const completedOverNumSafe = activeInnSafe
    ? activeInnSafe.lastCompletedOverNumber || Math.floor(activeInnSafe.legalBalls / 6)
    : 0;
  // If a wicket falls on ball 6, select the incoming batter FIRST, then prompt for next bowler
  const overPromptKey =
    isPendingBowlerChangeSafe && !isPendingNewBatterSafe && match
      ? `${match.id}:${match.currentInningsIndex}:${completedOverNumSafe}`
      : '';

  const isFirstInningsEndedSafe = Boolean(
    match &&
      match.currentInningsIndex === 0 &&
      (match.status === 'innings_break' || match.innings[0].completed)
  );
  const inningsBreakPromptKey =
    isFirstInningsEndedSafe && match
      ? `${match.id}:innings_break:${match.innings[0].runs}:${match.innings[0].legalBalls}`
      : '';

  const needsSecondInningsSetupSafe = Boolean(
    match &&
      match.currentInningsIndex === 1 &&
      !match.innings[1].completed &&
      match.status !== 'completed' &&
      (!Array.isArray(match.innings[1].balls) || match.innings[1].balls.length === 0) &&
      (!match.innings[1].strikerId ||
        !match.innings[1].nonStrikerId ||
        !match.innings[1].bowlerId)
  );
  const secondInningsSetupPromptKey =
    needsSecondInningsSetupSafe && match ? `${match.id}:inn2setup` : '';

  const isSecondInningEndedSafe = Boolean(
    match && (match.status === 'completed' || match.innings[1]?.completed)
  );
  const isMatchCompletedPendingConfirmSafe = Boolean(
    match && match.status === 'completed' && !match.matchCompletedConfirmed
  );
  const matchCompletePromptKey =
    isMatchCompletedPendingConfirmSafe && match
      ? `${match.id}:match_complete:${match.innings[1].runs}:${match.innings[1].wickets}:${match.innings[1].legalBalls}`
      : '';

  useEffect(() => {
    if (match) {
      setScorecardInningsTab(match.currentInningsIndex);
      setOversInningsTab(match.currentInningsIndex);
      setKeypadPanel('main');
    }
  }, [match?.id, match?.currentInningsIndex]);

  useEffect(() => {
    if (!isSecondInningEndedSafe) return;
    setKeypadPanel('main');
    setSlotMenuOpen(null);
    setEditScoreModalOpen(false);
    setWicketModalOpen(false);
    setPlayerPickerSlot(null);
    setOverCompleteModalOpen(false);
    setNewBatterModalOpen(false);
    setChangeTargetModalOpen(false);
    setChangeOverModalOpen(false);
    setMatchSettingModalOpen(false);
    setWalkOverModalOpen(false);
    setEditPlayerModal(null);
  }, [isSecondInningEndedSafe]);

  useEffect(() => {
    if (newBatterPromptKey) {
      if (lastPromptedNewBatterKeyRef.current !== newBatterPromptKey) {
        lastPromptedNewBatterKeyRef.current = newBatterPromptKey;
        setSelectedNextBatterId('');
        // Do NOT auto-open blocking popup — show big red "Select Batsman" button directly on the batter card
      }
    } else {
      lastPromptedNewBatterKeyRef.current = '';
      setNewBatterModalOpen(false);
      setSelectedNextBatterId('');
    }
  }, [newBatterPromptKey]);

  useEffect(() => {
    if (overPromptKey) {
      if (lastPromptedOverKeyRef.current !== overPromptKey) {
        lastPromptedOverKeyRef.current = overPromptKey;
        setSelectedNextBowlerId('');
        // Do NOT auto-open blocking popup — show big red "Select Bowler" button directly on the bowler card
        onToast('OVER COMPLETED! Tap "Select Bowler" to choose the next bowler.');
      }
    } else {
      lastPromptedOverKeyRef.current = '';
      setOverCompleteModalOpen(false);
      setSelectedNextBowlerId('');
    }
  }, [overPromptKey, onToast]);

  useEffect(() => {
    if (inningsBreakPromptKey && match) {
      if (lastPromptedInningsBreakKeyRef.current !== inningsBreakPromptKey) {
        lastPromptedInningsBreakKeyRef.current = inningsBreakPromptKey;
        setEndInningAllOut(match.innings[0].wickets >= 10);
        setInningsSwitchModalOpen(true);
      }
    } else {
      lastPromptedInningsBreakKeyRef.current = '';
      if (match?.currentInningsIndex === 1) {
        setInningsSwitchModalOpen(false);
      }
    }
  }, [inningsBreakPromptKey, match]);

  useEffect(() => {
    if (secondInningsSetupPromptKey && match) {
      if (lastPromptedSecondInnSetupKeyRef.current !== secondInningsSetupPromptKey) {
        lastPromptedSecondInnSetupKeyRef.current = secondInningsSetupPromptKey;
        const secondInn = match.innings[1];
        setInn2StrikerId(secondInn.strikerId || '');
        setInn2NonStrikerId(secondInn.nonStrikerId || '');
        setInn2BowlerId(secondInn.bowlerId || '');
        // Do NOT auto-open blocking popup — show big red Select Batsman & Select Bowler buttons directly on the cards
      }
    } else {
      lastPromptedSecondInnSetupKeyRef.current = '';
      setSecondInningsSetupModalOpen(false);
    }
  }, [secondInningsSetupPromptKey, match]);

  useEffect(() => {
    if (!slotMenuOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('[data-slot-menu="true"]')) return;
      setSlotMenuOpen(null);
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setSlotMenuOpen(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [slotMenuOpen]);

  useEffect(() => {
    if (matchCompletePromptKey && match) {
      if (lastPromptedMatchCompleteKeyRef.current !== matchCompletePromptKey) {
        lastPromptedMatchCompleteKeyRef.current = matchCompletePromptKey;
        setMatchCompleteUndoStep(false);
        setMatchCompleteModalOpen(true);
        onToast('Match Completed');
      }
    } else {
      lastPromptedMatchCompleteKeyRef.current = '';
      if (match?.status !== 'completed') {
        setMatchCompleteUndoStep(false);
        setMatchCompleteModalOpen(false);
      }
    }
  }, [matchCompletePromptKey, match, onToast]);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  const [renewModalOpen, setRenewModalOpen] = useState(false);

  if (!match) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-10 text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-[#FFF3E0] text-[#FF8C00] flex items-center justify-center mx-auto">
          <Radio className="w-7 h-7" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="font-display font-bold text-lg text-slate-900">
            No Active Match Selected
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Create a match in the Match section first. As soon as you create a match, this
            Scoring Dashboard opens automatically.
          </p>
        </div>
        {onNavigateToMatches && (
          <button
            type="button"
            onClick={onNavigateToMatches}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>GO TO MATCH LIST</span>
          </button>
        )}
      </div>
    );
  }

  const innIdx = match.currentInningsIndex;
  const activeInn = match.innings[innIdx];
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];

  const team1 = teamMap.get(match.team1Id);
  const team2 = teamMap.get(match.team2Id);
  const battingTeam = teamMap.get(activeInn.battingTeamId);
  const bowlingTeam = teamMap.get(activeInn.bowlingTeamId);
  const inn1Team = teamMap.get(inn1.battingTeamId);
  const inn2Team = teamMap.get(inn2.battingTeamId);

  const battingCard = useMemo(
    () => computeBattingCard(activeInn, battingTeam),
    [activeInn, battingTeam]
  );
  const bowlingCard = useMemo(
    () => computeBowlingCard(activeInn, bowlingTeam),
    [activeInn, bowlingTeam]
  );

  const strikerStats = battingCard.find((b) => b.playerId === activeInn.strikerId);
  const nonStrikerStats = battingCard.find((b) => b.playerId === activeInn.nonStrikerId);
  const bowlerStats = bowlingCard.find((b) => b.playerId === activeInn.bowlerId);

  const otherInn = match.innings[innIdx === 0 ? 1 : 0];
  const getEligibleBowlersForTeam = (
    team: Team | undefined,
    targetInn: InningsState,
    _oppositeInn?: InningsState
  ): Player[] => {
    const allPlayers = Array.isArray(team?.players) ? team.players : [];
    const oppTeam = teamMap.get(targetInn.battingTeamId);
    const opposingTeamIds = new Set<string>(
      oppTeam && oppTeam.id !== team?.id
        ? (Array.isArray(oppTeam.players) ? oppTeam.players : []).map((p) => p.id)
        : []
    );
    const activeBatterIds = new Set<string>(
      [
        targetInn.strikerId,
        targetInn.nonStrikerId,
        ...(Array.isArray(targetInn.battingOrder) ? targetInn.battingOrder : []),
        ...(Array.isArray(targetInn.fallOfWickets) ? targetInn.fallOfWickets : []).map((f) => f.playerId),
      ].filter(Boolean)
    );

    // Every player belonging to this bowling team (including players added while batting in 1st innings)
    // is eligible to bowl for their own team, while strictly excluding opposing-team players and current-innings batters.
    const seenIds = new Set<string>();
    return allPlayers.filter((p) => {
      if (!p?.id || seenIds.has(p.id)) return false;
      seenIds.add(p.id);
      if (opposingTeamIds.has(p.id)) return false;
      if (activeBatterIds.has(p.id)) return false;
      return true;
    });
  };

  const oversBreakdown = useMemo(() => computeOversBreakdown(activeInn), [activeInn]);
  const currentOverNumber = Math.floor(activeInn.legalBalls / 6);
  const safeActiveBalls = useMemo(
    () => (Array.isArray(activeInn.balls) ? activeInn.balls : []),
    [activeInn.balls]
  );
  const thisOverBalls = useMemo(
    () => safeActiveBalls.filter((b) => b.over === currentOverNumber),
    [safeActiveBalls, currentOverNumber]
  );
  const prevOverBalls = useMemo(
    () =>
      currentOverNumber > 0
        ? safeActiveBalls.filter((b) => b.over === currentOverNumber - 1)
        : [],
    [safeActiveBalls, currentOverNumber]
  );

  const partnership = useMemo(() => computeCurrentPartnership(activeInn), [activeInn]);
  const crr = calcRunRate(activeInn.runs, activeInn.legalBalls);
  const maxBalls = activeInn.maxOvers * 6;
  const remainingBalls = Math.max(0, maxBalls - activeInn.legalBalls);
  const target =
    innIdx === 1
      ? typeof activeInn.target === 'number' && activeInn.target > 0
        ? activeInn.target
        : inn1.runs + 1
      : null;
  const runsRequired = target !== null ? Math.max(0, target - activeInn.runs) : null;
  const rrr =
    runsRequired !== null && remainingBalls > 0
      ? ((runsRequired * 6) / remainingBalls).toFixed(2)
      : runsRequired === 0
        ? '0.00'
        : '--';

  const isPendingBowlerChange = Boolean(
    activeInn.pendingBowlerChange &&
      !activeInn.completed &&
      match.status !== 'completed'
  );
  const completedOverNum =
    activeInn.lastCompletedOverNumber || Math.floor(activeInn.legalBalls / 6);
  const previousOverBowlerId =
    activeInn.previousOverBowlerId ||
    (activeInn.legalBalls > 0 && activeInn.legalBalls % 6 === 0
      ? [...activeInn.balls].reverse().find((b) => b.isLegal)?.bowlerId ||
        activeInn.bowlerId
      : '');
  const isAtNewOverStart =
    activeInn.legalBalls > 0 && activeInn.legalBalls % 6 === 0;
  const blockPreviousBowler = isPendingBowlerChange || isAtNewOverStart;

  const bowlingStatsByPlayerId = useMemo(
    () => new Map(bowlingCard.map((row) => [row.playerId, row])),
    [bowlingCard]
  );

  const prevOverSummary = useMemo(() => {
    const runs = prevOverBalls.reduce((sum, b) => sum + b.totalRuns, 0);
    const wkts = prevOverBalls.filter(
      (b) => b.isWicket && b.wicketType !== 'Retired Hurt'
    ).length;
    return { runs, wkts };
  }, [prevOverBalls]);

  const getPlayerInitials = (name: string) =>
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'P';

  const triggerBowlerConfirmedBanner = (player?: Player) => {
    if (!player) return;
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    setBowlerConfirmedBanner({
      bowlerName: player.name,
      overNumber: completedOverNum + 1,
      photoUrl: player.photoUrl,
      initials: getPlayerInitials(player.name),
    });
    confirmTimerRef.current = window.setTimeout(() => {
      setBowlerConfirmedBanner(null);
      confirmTimerRef.current = null;
    }, 3200);
  };

  const isPendingNewBatter = Boolean(
    !activeInn.completed &&
      match.status !== 'completed' &&
      (activeInn.pendingNewBatter ||
        (safeActiveBalls.length > 0 && (!activeInn.strikerId || !activeInn.nonStrikerId)))
  );
  const needsOpeningSetup =
    !activeInn.completed &&
    match.status !== 'completed' &&
    (!activeInn.strikerId || !activeInn.nonStrikerId || !activeInn.bowlerId);
  const isTournamentExpiredFlag = isTournamentExpired(tournament);
  const isSecondInningEnded = Boolean(
    match.status === 'completed' || match.innings[1]?.completed
  );
  const isScoringLocked =
    isTournamentExpiredFlag ||
    isSecondInningEnded ||
    activeInn.completed ||
    isPendingNewBatter ||
    isPendingBowlerChange ||
    needsOpeningSetup;

  const isMatchCompletedConfirmed = Boolean(match.matchCompletedConfirmed);
  const updateCurrentMatch = (
    updater: (m: CricketMatch, latestTeams: Team[]) => CricketMatch,
    transitionType?: TransitionOverlayType,
    actionId?: string,
    allowWhilePendingComplete = false
  ) => {
    if (isTournamentExpiredFlag) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    updateState(
      (prev) => ({
        ...prev,
        matches: prev.matches.map((item) => {
          if (item.id !== match.id) return item;
          return updater(ensureMatchInningsIntegrity(item), prev.teams);
        }),
        overlay:
          transitionType &&
          (prev.overlay.autoTransition ||
            transitionType === 'Four' ||
            transitionType === 'Six' ||
            transitionType === 'Wicket' ||
            transitionType === 'Noball' ||
            transitionType === 'Wide' ||
            transitionType === 'Free Hit')
            ? {
                ...prev.overlay,
                activeTransition: {
                  type: transitionType,
                  id: Date.now(),
                  nonce:
                    actionId ||
                    `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
                  themeId: prev.user.userTheme,
                },
              }
            : prev.overlay.activeTransition
              ? { ...prev.overlay, activeTransition: null }
              : prev.overlay,
      }),
      actionId ? { actionId } : undefined
    );
  };

  const recordDelivery = (input: DeliveryInput, label?: string) => {
    if (isSecondInningEnded) return;
    const nowTs = performance.now();
    if (nowTs - lastScoringActionTsRef.current < 80) {
      return;
    }
    lastScoringActionTsRef.current = nowTs;

    if (isTournamentExpiredFlag) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }

    if (isPendingNewBatter) {
      setQuickPlayerName('');
      setInlineEditPlayerId(null);
      setPlayerPickerSlot(
        activeInn.pendingBatterSlot || (!activeInn.strikerId ? 'striker' : 'nonStriker')
      );
      onToast('Player OUT! Please select or add the next batter before scoring.');
      return;
    }

    if (needsOpeningSetup) {
      onToast('Please select Striker, Non-Striker, and Bowler before scoring.');
      setQuickPlayerName('');
      setInlineEditPlayerId(null);
      if (!activeInn.strikerId) setPlayerPickerSlot('striker');
      else if (!activeInn.nonStrikerId) setPlayerPickerSlot('nonStriker');
      else setPlayerPickerSlot('bowler');
      return;
    }

    if (isPendingBowlerChange) {
      setQuickPlayerName('');
      setInlineEditPlayerId(null);
      setPlayerPickerSlot('bowler');
      onToast('OVER COMPLETED! Please select a new bowler before scoring the next ball.');
      return;
    }

    if (isScoringLocked) {
      onToast(
        match.status === 'innings_break'
          ? '1st Innings finished. Click "End Innings & Switch to 2nd Innings" to continue.'
          : 'Match is completed.'
      );
      return;
    }

    let autoTrans: TransitionOverlayType | undefined;
    if (input.isWicket && input.wicketType !== 'Retired Hurt') {
      autoTrans = 'Wicket';
    } else if (input.isBoundary6 === true) {
      autoTrans = 'Six';
    } else if (input.isBoundary4 === true) {
      autoTrans = 'Four';
    } else if (input.extraType === 'WD') {
      autoTrans = 'Wide';
    } else if (input.extraType === 'NB') {
      autoTrans = 'Noball';
    }

    const actionId = generateActionId('ball');
    updateCurrentMatch(
      (m, latestTeams) => applyDeliveryToMatch(m, input, latestTeams),
      autoTrans,
      actionId
    );
    if (label) onToast(label);
  };

  const handleSwapBatsmen = () => {
    if (isSecondInningEnded) return;
    if (!activeInn.strikerId && !activeInn.nonStrikerId) return;
    updateCurrentMatch(
      (m) => {
        const nextInnings = [
          structuredClone(m.innings[0]),
          structuredClone(m.innings[1]),
        ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
        const cur = nextInnings[m.currentInningsIndex];
        const tmp = cur.strikerId;
        cur.strikerId = cur.nonStrikerId;
        cur.nonStrikerId = tmp;
        return { ...m, innings: nextInnings };
      },
      undefined,
      generateActionId('swap')
    );
    onToast('Striker and Non-Striker swapped.');
  };

  const canUndoBall = canUndoMatchDelivery(match);

  const handleUndo = () => {
    if (!canUndoBall) {
      onToast('Nothing to undo.');
      return;
    }
    const nowTs = performance.now();
    if (nowTs - lastUndoActionTsRef.current < 80) {
      return;
    }
    lastUndoActionTsRef.current = nowTs;

    setNewBatterModalOpen(false);
    setOverCompleteModalOpen(false);
    setInningsSwitchModalOpen(false);
    setMatchCompleteUndoStep(false);
    setMatchCompleteModalOpen(false);
    setKeypadPanel('main');
    updateCurrentMatch(
      (m) => undoLastDelivery(m),
      undefined,
      generateActionId('undo'),
      true
    );
    onToast('Last ball undone.');
  };

  const isFirstInningsEnded =
    innIdx === 0 && (match.status === 'innings_break' || activeInn.completed);

  const openInningsSwitchModal = () => {
    setOverCompleteModalOpen(false);
    setEndInningAllOut(inn1.wickets >= 10);
    setInningsSwitchModalOpen(true);
  };

  const handleStartSecondInnings = (markAllOut?: boolean) => {
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      nextInnings[0].completed = true;
      if (markAllOut && nextInnings[0].wickets < 10) {
        nextInnings[0].wickets = 10;
      }
      nextInnings[0].pendingBowlerChange = false;
      nextInnings[0].pendingNewBatter = false;
      nextInnings[0].pendingBatterSlot = undefined;
      const targetRuns = nextInnings[0].runs + 1;
      nextInnings[1].target = targetRuns;
      nextInnings[1].completed = false;
      nextInnings[1].pendingBowlerChange = false;
      nextInnings[1].pendingNewBatter = false;
      nextInnings[1].pendingBatterSlot = undefined;
      nextInnings[1].previousOverBowlerId = undefined;
      nextInnings[1].lastCompletedOverNumber = undefined;
      // Never auto-assign players or bowler on 2nd innings switch — scorer selects them via inline red buttons
      if (!Array.isArray(nextInnings[1].balls) || nextInnings[1].balls.length === 0) {
        nextInnings[1].strikerId = '';
        nextInnings[1].nonStrikerId = '';
        nextInnings[1].bowlerId = '';
        nextInnings[1].battingOrder = [];
      }
      const secondBatTeam = teamMap.get(nextInnings[1].battingTeamId);

      return {
        ...m,
        currentInningsIndex: 1,
        status: 'live',
        resultText: `${secondBatTeam?.name || secondBatTeam?.shortName || 'Team 2'} Need ${targetRuns} Runs off ${nextInnings[1].maxOvers * 6}`,
        innings: nextInnings,
      };
    });
    setInningsSwitchModalOpen(false);
    setEndInningAllOut(false);
    setOverCompleteModalOpen(false);
    setInn2StrikerId('');
    setInn2NonStrikerId('');
    setInn2BowlerId('');
    setQuickPlayerName('');
    setQuickBowlPlayerName('');
    onToast('2nd Inning Started');
  };

  const handleConfirmSecondInningsSetup = () => {
    if (!inn2StrikerId || !inn2NonStrikerId || !inn2BowlerId) {
      onToast('Please select or add Opening Striker, Non-Striker, and Opening Bowler.');
      return;
    }
    if (inn2StrikerId === inn2NonStrikerId) {
      onToast('Already name taken');
      return;
    }
    const inn2BatTeamObj = teamMap.get(match.innings[1].battingTeamId);
    const inn2BatPlayers = Array.isArray(inn2BatTeamObj?.players) ? inn2BatTeamObj.players : [];
    const inn2SName = (inn2BatPlayers.find((p) => p.id === inn2StrikerId)?.name || '')
      .trim()
      .toLowerCase();
    const inn2NSName = (inn2BatPlayers.find((p) => p.id === inn2NonStrikerId)?.name || '')
      .trim()
      .toLowerCase();
    if (inn2SName && inn2NSName && inn2SName === inn2NSName) {
      setQuickBatterNameError('Already name taken');
      onToast('Already name taken');
      return;
    }
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      const secondInn = nextInnings[1];
      secondInn.strikerId = inn2StrikerId;
      secondInn.nonStrikerId = inn2NonStrikerId;
      secondInn.bowlerId = inn2BowlerId;
      secondInn.pendingNewBatter = false;
      secondInn.pendingBatterSlot = undefined;
      secondInn.pendingBowlerChange = false;
      if (!Array.isArray(secondInn.battingOrder)) secondInn.battingOrder = [];
      if (!secondInn.battingOrder.includes(inn2StrikerId)) {
        secondInn.battingOrder.push(inn2StrikerId);
      }
      if (!secondInn.battingOrder.includes(inn2NonStrikerId)) {
        secondInn.battingOrder.push(inn2NonStrikerId);
      }
      return { ...m, innings: nextInnings };
    });
    setSecondInningsSetupModalOpen(false);
    onToast('2nd Innings Batters & Bowler confirmed! Live scoring enabled.');
  };

  const handleConfirmMatchCompleted = () => {
    updateCurrentMatch(
      (m) =>
        reconcileMatchCompletion(
          {
            ...m,
            matchCompletedConfirmed: true,
          },
          state.teams,
          { forceComplete: true, useNowForEndsAt: true }
        ),
      undefined,
      undefined,
      true
    );
    setMatchCompleteUndoStep(false);
    setMatchCompleteModalOpen(false);
    onToast('Match marked as Completed.');
  };

  const handleForceCompleteMatch = () => {
    if (isSecondInningEnded) return;
    updateCurrentMatch((m) =>
      reconcileMatchCompletion(
        {
          ...m,
          matchCompletedConfirmed: true,
        },
        state.teams,
        { forceComplete: true, useNowForEndsAt: true }
      )
    );
    setKeypadPanel('main');
    setMatchCompleteUndoStep(false);
    setMatchCompleteModalOpen(false);
    onToast('Match marked as Completed.');
  };

  const handleShowSummaryOnOverlay = () => {
    updateState((prev) => ({
      ...prev,
      overlay: {
        ...prev.overlay,
        mainCard: { kind: 'MATCH_STATS', mode: 'Match Summary' },
        bottomScoreMode: 'Result',
      },
    }));
    onToast('Match Summary & Result sent to Live Broadcast Overlay!');
  };

  const handleCompleteInningsOrMatch = () => {
    if (isSecondInningEnded) return;
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      const cur = nextInnings[m.currentInningsIndex];
      cur.completed = true;
      cur.pendingBowlerChange = false;
      cur.pendingNewBatter = false;
      cur.pendingBatterSlot = undefined;
      if (m.currentInningsIndex === 0) {
        nextInnings[1].target = cur.runs + 1;
        return {
          ...m,
          status: 'innings_break',
          resultText: `Innings Break · Target ${cur.runs + 1} Runs`,
          innings: nextInnings,
        };
      }
      return reconcileMatchCompletion(
        {
          ...m,
          matchCompletedConfirmed: true,
          innings: nextInnings,
        },
        state.teams,
        { forceComplete: true, useNowForEndsAt: true }
      );
    });
    setKeypadPanel('main');
    onToast(
      innIdx === 0
        ? '1st Innings declared closed.'
        : 'Match marked as Completed.'
    );
  };

  const handleSaveQuickTarget = (e: FormEvent) => {
    e.preventDefault();
    const targetVal = Math.max(1, Math.floor(Number(quickTargetValue) || 1));
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      nextInnings[1].target = targetVal;
      if (m.currentInningsIndex === 1 && nextInnings[1].runs >= targetVal) {
        return reconcileMatchCompletion(
          {
            ...m,
            innings: nextInnings,
          },
          state.teams,
          { forceComplete: true, useNowForEndsAt: true }
        );
      }
      const secondBatTeam = teamMap.get(nextInnings[1].battingTeamId);
      const remBalls = Math.max(0, nextInnings[1].maxOvers * 6 - nextInnings[1].legalBalls);
      const need = Math.max(0, targetVal - nextInnings[1].runs);
      return {
        ...m,
        innings: nextInnings,
        resultText:
          m.currentInningsIndex === 1 && !nextInnings[1].completed
            ? `${secondBatTeam?.name || secondBatTeam?.shortName || 'Team 2'} Need ${need} Runs off ${remBalls}`
            : m.resultText,
      };
    });
    setChangeTargetModalOpen(false);
    setKeypadPanel('main');
    onToast(`Target updated to ${targetVal} runs.`);
  };

  const handleSaveQuickOver = (e: FormEvent) => {
    e.preventDefault();
    const ovVal = Math.max(1, Math.min(50, Math.floor(Number(quickOverValue) || match.oversPerInnings)));
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      nextInnings[0].maxOvers = ovVal;
      nextInnings[1].maxOvers = ovVal;
      let nextStatus = m.status;
      let nextResultText = m.resultText;
      // If 1st innings had just ended due to overs completion and overs were increased, resume 1st innings cleanly
      if (
        m.currentInningsIndex === 0 &&
        (m.status === 'innings_break' || nextInnings[0].completed) &&
        nextInnings[0].legalBalls < ovVal * 6 &&
        nextInnings[0].wickets < 10
      ) {
        nextInnings[0].completed = false;
        if (nextInnings[0].legalBalls > 0 && nextInnings[0].legalBalls % 6 === 0) {
          nextInnings[0].pendingBowlerChange = true;
          nextInnings[0].lastCompletedOverNumber = Math.floor(nextInnings[0].legalBalls / 6);
        }
        nextStatus = 'live';
        const batTeam = teamMap.get(nextInnings[0].battingTeamId);
        nextResultText = `1st Innings Live · ${batTeam?.shortName || 'Team 1'} ${nextInnings[0].runs}/${nextInnings[0].wickets} (${formatOvers(nextInnings[0].legalBalls)})`;
      } else if (m.currentInningsIndex === 0 && nextInnings[0].legalBalls >= ovVal * 6) {
        nextInnings[0].completed = true;
        nextInnings[1].target = nextInnings[0].runs + 1;
        nextStatus = 'innings_break';
        nextResultText = `Innings Break · Target ${nextInnings[0].runs + 1} Runs`;
      } else if (m.currentInningsIndex === 1 && m.status !== 'completed') {
        const targetRuns = nextInnings[1].target ?? nextInnings[0].runs + 1;
        if (nextInnings[1].legalBalls >= ovVal * 6 || nextInnings[1].runs >= targetRuns) {
          return reconcileMatchCompletion(
            {
              ...m,
              oversPerInnings: ovVal,
              innings: nextInnings,
            },
            state.teams,
            { forceComplete: true, useNowForEndsAt: true }
          );
        }
        const need = Math.max(0, targetRuns - nextInnings[1].runs);
        const remBalls = Math.max(0, ovVal * 6 - nextInnings[1].legalBalls);
        const batTeam = teamMap.get(nextInnings[1].battingTeamId);
        nextResultText = `${batTeam?.name || batTeam?.shortName || 'Team 2'} Need ${need} Runs off ${remBalls}`;
      }
      return {
        ...m,
        status: nextStatus,
        resultText: nextResultText,
        oversPerInnings: ovVal,
        innings: nextInnings,
      };
    });
    setChangeOverModalOpen(false);
    setInningsSwitchModalOpen(false);
    setKeypadPanel('main');
    onToast(`Match overs updated to ${ovVal} overs.`);
  };

  const handleConfirmWalkOver = (e: FormEvent) => {
    e.preventDefault();
    if (!walkOverWinnerId) {
      onToast('Please select the winning team for Walk Over.');
      return;
    }
    const winnerTeam = teamMap.get(walkOverWinnerId);
    const endTimeStr = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      nextInnings[0].completed = true;
      nextInnings[1].completed = true;
      nextInnings[0].pendingBowlerChange = false;
      nextInnings[1].pendingBowlerChange = false;
      nextInnings[0].pendingNewBatter = false;
      nextInnings[1].pendingNewBatter = false;
      return {
        ...m,
        status: 'completed',
        matchCompletedConfirmed: true,
        endsAt: m.endsAt || endTimeStr,
        resultText: `${winnerTeam?.name || 'Team'} won by Walk Over`,
        innings: nextInnings,
      };
    });
    setWalkOverModalOpen(false);
    setKeypadPanel('main');
    onToast(`${winnerTeam?.name || 'Team'} declared winner by Walk Over.`);
  };

  const openWicketModal = () => {
    if (isSecondInningEnded) return;
    setWicketStep('types');
    setWicketType('Bowled');
    setWicketDismissedId(activeInn.strikerId);
    setWicketRunsCompleted(0);
    setRunOutExtraType('none');
    setWicketNextBatterId('');
    setWicketModalOpen(true);
  };

  const handleDirectWicketTap = (wt: WicketType) => {
    if (wt === 'Run Out') {
      setWicketType('Run Out');
      setWicketDismissedId(activeInn.strikerId);
      setWicketRunsCompleted(0);
      setRunOutExtraType('none');
      setWicketStep('runout');
      return;
    }
    const dismissedId =
      wt === 'Mankad Runout'
        ? activeInn.nonStrikerId || activeInn.strikerId
        : activeInn.strikerId;
    recordDelivery(
      {
        runsOffBat: 0,
        extraType: 'none',
        isWicket: true,
        wicketType: wt,
        dismissedPlayerId: dismissedId,
      },
      `OUT · ${wt}`
    );
    setWicketModalOpen(false);
    setWicketStep('types');
  };

  const submitRunOutWicket = () => {
    const extraLabel =
      runOutExtraType === 'WD'
        ? 'WD + '
        : runOutExtraType === 'NB'
          ? 'NB + '
          : '';
    const runsLabel = wicketRunsCompleted > 0 ? ` (+${wicketRunsCompleted}r)` : '';
    recordDelivery(
      runOutExtraType === 'WD'
        ? {
            runsOffBat: 0,
            extraType: 'WD',
            extraRuns: 1 + wicketRunsCompleted,
            isWicket: true,
            wicketType: 'Run Out',
            dismissedPlayerId: wicketDismissedId || activeInn.strikerId,
          }
        : runOutExtraType === 'NB'
          ? {
              runsOffBat: wicketRunsCompleted,
              extraType: 'NB',
              extraRuns: 1,
              isWicket: true,
              wicketType: 'Run Out',
              dismissedPlayerId: wicketDismissedId || activeInn.strikerId,
            }
          : {
              runsOffBat: wicketRunsCompleted,
              extraType: 'none',
              extraRuns: 0,
              isWicket: true,
              wicketType: 'Run Out',
              dismissedPlayerId: wicketDismissedId || activeInn.strikerId,
            },
      `OUT · ${extraLabel}Run Out${runsLabel}`
    );
    setWicketModalOpen(false);
    setWicketStep('types');
    setRunOutExtraType('none');
  };

  const normalizePlayerName = (name?: string | null) => (name || '').trim().toLowerCase();

  const isNameTakenForBatter = (
    rawName: string,
    params: {
      team: Team | undefined;
      excludePlayerId?: string;
      checkInn?: CricketMatch['innings'][number];
      extraBlockedIds?: string[];
    }
  ): boolean => {
    const target = normalizePlayerName(rawName);
    if (!target) return false;
    const players = Array.isArray(params.team?.players) ? params.team.players : [];
    if (params.extraBlockedIds) {
      for (const bid of params.extraBlockedIds) {
        if (!bid || bid === params.excludePlayerId) continue;
        const p = players.find((pl) => pl.id === bid);
        if (p && normalizePlayerName(p.name) === target) return true;
      }
    }
    if (params.checkInn) {
      const inn = params.checkInn;
      const blocked = [
        inn.strikerId,
        inn.nonStrikerId,
        ...(Array.isArray(inn.fallOfWickets) ? inn.fallOfWickets.map((f) => f.playerId) : []),
      ];
      for (const bid of blocked) {
        if (!bid || bid === params.excludePlayerId) continue;
        const p = players.find((pl) => pl.id === bid);
        if (p && normalizePlayerName(p.name) === target) return true;
      }
    }
    return false;
  };

  const handleConfirmNextBatter = (batterId: string) => {
    if (!batterId) {
      onToast('Please select or add the next batter before continuing.');
      return;
    }
    const isAlreadyOut = (Array.isArray(activeInn.fallOfWickets) ? activeInn.fallOfWickets : []).some(
      (f) => f.playerId === batterId
    );
    if (isAlreadyOut) {
      onToast('This player is already OUT. Please select another batter.');
      return;
    }
    if (batterId === activeInn.strikerId || batterId === activeInn.nonStrikerId) {
      setQuickBatterNameError('Already name taken');
      onToast('Already name taken');
      return;
    }
    const chosenPlayer = (Array.isArray(battingTeam?.players) ? battingTeam.players : []).find(
      (p) => p.id === batterId
    );
    if (
      chosenPlayer &&
      isNameTakenForBatter(chosenPlayer.name, {
        team: battingTeam,
        excludePlayerId: batterId,
        extraBlockedIds: [activeInn.strikerId, activeInn.nonStrikerId],
      })
    ) {
      setQuickBatterNameError('Already name taken');
      onToast('Already name taken');
      return;
    }
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      const cur = nextInnings[m.currentInningsIndex];
      const slot =
        cur.pendingBatterSlot || (!cur.strikerId ? 'striker' : 'nonStriker');
      if (slot === 'striker') {
        cur.strikerId = batterId;
      } else {
        cur.nonStrikerId = batterId;
      }
      if (!Array.isArray(cur.battingOrder)) cur.battingOrder = [];
      if (!cur.battingOrder.includes(batterId)) {
        cur.battingOrder.push(batterId);
      }
      cur.pendingNewBatter = false;
      cur.pendingBatterSlot = undefined;
      return { ...m, innings: nextInnings };
    });
    setNewBatterModalOpen(false);
    setSelectedNextBatterId('');
    onToast(`Next batter selected: ${chosenPlayer?.name || 'Batter'} · Scoring enabled!`);
  };

  const handleConfirmNextBowler = (bowlerId: string) => {
    if (!bowlerId) {
      onToast('Please select a bowler for the next over.');
      return;
    }
    if (previousOverBowlerId && bowlerId === previousOverBowlerId) {
      onToast('Previous over bowler cannot bowl consecutive overs.');
      return;
    }
    const chosenPlayer = bowlingTeam?.players.find((p) => p.id === bowlerId);
    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      const cur = nextInnings[m.currentInningsIndex];
      cur.bowlerId = bowlerId;
      cur.pendingBowlerChange = false;
      if (previousOverBowlerId) {
        cur.previousOverBowlerId = previousOverBowlerId;
      }
      return { ...m, innings: nextInnings };
    });
    setOverCompleteModalOpen(false);
    setSelectedNextBowlerId('');
    triggerBowlerConfirmedBanner(chosenPlayer);
    onToast(
      `New bowler selected: ${chosenPlayer?.name || 'Bowler'} · Over ${completedOverNum + 1} ready!`
    );
  };

  const handleAssignPlayerSlot = (playerId: string) => {
    if (!playerPickerSlot) return;
    if (
      (playerPickerSlot === 'striker' || playerPickerSlot === 'nonStriker') &&
      (Array.isArray(activeInn.fallOfWickets) ? activeInn.fallOfWickets : []).some(
        (f) => f.playerId === playerId
      )
    ) {
      onToast('This player is already OUT and cannot bat again.');
      return;
    }
    if (playerPickerSlot === 'striker' || playerPickerSlot === 'nonStriker') {
      const otherCreaseId =
        playerPickerSlot === 'striker' ? activeInn.nonStrikerId : activeInn.strikerId;
      const batPlayers = Array.isArray(battingTeam?.players) ? battingTeam.players : [];
      const chosenBat = batPlayers.find((p) => p.id === playerId);
      const otherBat = otherCreaseId ? batPlayers.find((p) => p.id === otherCreaseId) : undefined;
      if (
        chosenBat &&
        otherBat &&
        chosenBat.id !== otherBat.id &&
        normalizePlayerName(chosenBat.name) === normalizePlayerName(otherBat.name)
      ) {
        setQuickBatterNameError('Already name taken');
        onToast('Already name taken');
        return;
      }
    }
    if (
      playerPickerSlot === 'bowler' &&
      blockPreviousBowler &&
      previousOverBowlerId &&
      playerId === previousOverBowlerId
    ) {
      onToast('Previous over bowler is disabled and cannot bowl consecutive overs.');
      return;
    }
    const chosenBowler =
      playerPickerSlot === 'bowler'
        ? bowlingTeam?.players.find((p) => p.id === playerId)
        : undefined;
    const wasPendingOverChange = playerPickerSlot === 'bowler' && isPendingBowlerChange;

    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      const cur = nextInnings[m.currentInningsIndex];
      if (playerPickerSlot === 'striker') {
        if (playerId === cur.nonStrikerId) {
          cur.nonStrikerId = cur.strikerId;
        }
        cur.strikerId = playerId;
        if (!cur.battingOrder.includes(playerId)) cur.battingOrder.push(playerId);
        if (cur.strikerId && cur.nonStrikerId) {
          cur.pendingNewBatter = false;
          cur.pendingBatterSlot = undefined;
        }
      } else if (playerPickerSlot === 'nonStriker') {
        if (playerId === cur.strikerId) {
          cur.strikerId = cur.nonStrikerId;
        }
        cur.nonStrikerId = playerId;
        if (!cur.battingOrder.includes(playerId)) cur.battingOrder.push(playerId);
        if (cur.strikerId && cur.nonStrikerId) {
          cur.pendingNewBatter = false;
          cur.pendingBatterSlot = undefined;
        }
      } else {
        cur.bowlerId = playerId;
        if (cur.pendingBowlerChange) {
          cur.pendingBowlerChange = false;
        }
      }
      return { ...m, innings: nextInnings };
    });
    setPlayerPickerSlot(null);
    if (wasPendingOverChange) {
      setOverCompleteModalOpen(false);
      setSelectedNextBowlerId('');
      triggerBowlerConfirmedBanner(chosenBowler);
      onToast(`New bowler selected: ${chosenBowler?.name || 'Bowler'}. Scoring enabled!`);
    } else {
      onToast('Player assigned.');
    }
  };

  const openEditPlayerModal = (slot: 'striker' | 'nonStriker' | 'bowler') => {
    if (isSecondInningEnded) return;
    setSlotMenuOpen(null);
    setEditPlayerNameError('');
    if (slot === 'striker') {
      if (!activeInn.strikerId || !battingTeam) return;
      setEditPlayerModal({
        slot: 'striker',
        playerId: activeInn.strikerId,
        teamId: battingTeam.id,
      });
      setEditPlayerName(strikerStats?.playerName || '');
      setEditBatterScore(String(strikerStats?.runs ?? 0));
      setEditBatterBalls(String(strikerStats?.balls ?? 0));
      setEditBatter4s(String(strikerStats?.fours ?? 0));
      setEditBatter6s(String(strikerStats?.sixes ?? 0));
    } else if (slot === 'nonStriker') {
      if (!activeInn.nonStrikerId || !battingTeam) return;
      setEditPlayerModal({
        slot: 'nonStriker',
        playerId: activeInn.nonStrikerId,
        teamId: battingTeam.id,
      });
      setEditPlayerName(nonStrikerStats?.playerName || '');
      setEditBatterScore(String(nonStrikerStats?.runs ?? 0));
      setEditBatterBalls(String(nonStrikerStats?.balls ?? 0));
      setEditBatter4s(String(nonStrikerStats?.fours ?? 0));
      setEditBatter6s(String(nonStrikerStats?.sixes ?? 0));
    } else {
      if (!activeInn.bowlerId || !bowlingTeam) return;
      setEditPlayerModal({
        slot: 'bowler',
        playerId: activeInn.bowlerId,
        teamId: bowlingTeam.id,
      });
      setEditPlayerName(bowlerStats?.playerName || '');
      setEditBowlerOvers(bowlerStats?.overs ?? '0.0');
      setEditBowlerMaidens(String(bowlerStats?.maidens ?? 0));
      setEditBowlerRuns(String(bowlerStats?.runs ?? 0));
      setEditBowlerWickets(String(bowlerStats?.wickets ?? 0));
    }
  };

  const handleSaveEditPlayer = (e: FormEvent) => {
    e.preventDefault();
    if (!editPlayerModal) return;
    const cleanName = editPlayerName.trim();
    if (!cleanName) {
      onToast('Please enter a player name.');
      return;
    }
    const { slot, playerId, teamId } = editPlayerModal;

    if (slot === 'striker' || slot === 'nonStriker') {
      const teamForCheck = teamMap.get(teamId) || battingTeam;
      if (
        isNameTakenForBatter(cleanName, {
          team: teamForCheck,
          excludePlayerId: playerId,
          checkInn: activeInn,
        })
      ) {
        setEditPlayerNameError('Already name taken');
        onToast('Already name taken');
        return;
      }
      setEditPlayerNameError('');
      const desiredRuns = Math.max(0, Math.floor(Number(editBatterScore) || 0));
      const desiredBalls = Math.max(0, Math.floor(Number(editBatterBalls) || 0));
      const desired4s = Math.max(0, Math.floor(Number(editBatter4s) || 0));
      const desired6s = Math.max(0, Math.floor(Number(editBatter6s) || 0));

      // Compute raw ball-derived stats so offsets persist cleanly across future deliveries
      let rawRuns = 0;
      let rawBalls = 0;
      let raw4s = 0;
      let raw6s = 0;
      for (const b of activeInn.balls) {
        if (b.strikerId !== playerId) continue;
        if (b.extraType !== 'WD' && b.extraType !== 'PENALTY') rawBalls += 1;
        rawRuns += b.runsOffBat;
        if (b.isBoundary4) raw4s += 1;
        if (b.isBoundary6) raw6s += 1;
      }

      updateState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === teamId
            ? {
                ...t,
                players: (Array.isArray(t.players) ? t.players : []).map((p) =>
                  p.id === playerId ? { ...p, name: cleanName } : p
                ),
              }
            : t
        ),
        matches: prev.matches.map((m) => {
          if (m.id !== match.id) return m;
          const nextInnings = [
            structuredClone(m.innings[0]),
            structuredClone(m.innings[1]),
          ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
          const cur = nextInnings[m.currentInningsIndex];
          cur.battingStatOffsets = {
            ...(cur.battingStatOffsets ?? {}),
            [playerId]: {
              runs: desiredRuns - rawRuns,
              balls: desiredBalls - rawBalls,
              fours: desired4s - raw4s,
              sixes: desired6s - raw6s,
            },
          };
          return { ...m, innings: nextInnings };
        }),
      }));

      setEditPlayerModal(null);
      onToast(`${slot === 'striker' ? 'Striker' : 'Non-Striker'} updated.`);
    } else {
      const oversParts = editBowlerOvers.trim().split('.');
      const ovWhole = Math.max(0, parseInt(oversParts[0] || '0', 10) || 0);
      const ovBalls = Math.max(
        0,
        Math.min(5, parseInt(oversParts[1] || '0', 10) || 0)
      );
      const desiredLegalBalls = ovWhole * 6 + ovBalls;
      const desiredMaidens = Math.max(0, Math.floor(Number(editBowlerMaidens) || 0));
      const desiredRuns = Math.max(0, Math.floor(Number(editBowlerRuns) || 0));
      const desiredWickets = Math.max(0, Math.floor(Number(editBowlerWickets) || 0));

      let rawLegalBalls = 0;
      let rawRuns = 0;
      let rawWickets = 0;
      const overRuns = new Map<number, { legal: number; conceded: number }>();
      for (const b of activeInn.balls) {
        if (b.bowlerId !== playerId) continue;
        if (b.isLegal) rawLegalBalls += 1;
        let bowlerRuns = 0;
        if (b.extraType === 'WD') bowlerRuns = b.extraRuns;
        else if (b.extraType === 'NB') bowlerRuns = b.runsOffBat + b.extraRuns;
        else if (b.extraType === 'none') bowlerRuns = b.runsOffBat;
        rawRuns += bowlerRuns;
        if (
          b.isWicket &&
          b.wicketType !== 'Run Out' &&
          b.wicketType !== 'Retired Hurt' &&
          b.wicketType !== 'Retired Out' &&
          b.wicketType !== 'Time Out' &&
          b.wicketType !== 'Obstructing the Field' &&
          b.wicketType !== 'Mankad Runout'
        ) {
          rawWickets += 1;
        }
        const entry = overRuns.get(b.over) ?? { legal: 0, conceded: 0 };
        if (b.isLegal) entry.legal += 1;
        entry.conceded += bowlerRuns;
        overRuns.set(b.over, entry);
      }
      let rawMaidens = 0;
      overRuns.forEach((ov) => {
        if (ov.legal === 6 && ov.conceded === 0) rawMaidens += 1;
      });

      updateState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === teamId
            ? {
                ...t,
                players: (Array.isArray(t.players) ? t.players : []).map((p) =>
                  p.id === playerId ? { ...p, name: cleanName } : p
                ),
              }
            : t
        ),
        matches: prev.matches.map((m) => {
          if (m.id !== match.id) return m;
          const nextInnings = [
            structuredClone(m.innings[0]),
            structuredClone(m.innings[1]),
          ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
          const cur = nextInnings[m.currentInningsIndex];
          cur.bowlingStatOffsets = {
            ...(cur.bowlingStatOffsets ?? {}),
            [playerId]: {
              legalBalls: desiredLegalBalls - rawLegalBalls,
              maidens: desiredMaidens - rawMaidens,
              runs: desiredRuns - rawRuns,
              wickets: desiredWickets - rawWickets,
            },
          };
          return { ...m, innings: nextInnings };
        }),
      }));

      setEditPlayerModal(null);
      onToast('Bowler updated.');
    }
  };

  const handleQuickAddPlayer = (
    targetTeamId: string,
    assignToSlot?:
      | 'striker'
      | 'nonStriker'
      | 'bowler'
      | 'nextWicket'
      | 'overBowler'
      | 'newBatter'
      | 'inn2Bat'
      | 'inn2Bowl',
    customName?: string
  ) => {
    const rawName = customName !== undefined ? customName : quickPlayerName;
    const clean = rawName.trim();
    if (!clean) {
      onToast('Please enter a player name.');
      return;
    }
    const teamObj = teamMap.get(targetTeamId);
    if (!teamObj) return;

    const normalized = clean.toLowerCase();

    const isBowlerSlot =
      assignToSlot === 'bowler' ||
      assignToSlot === 'overBowler' ||
      assignToSlot === 'inn2Bowl';
    const isBatterSlot =
      assignToSlot === 'striker' ||
      assignToSlot === 'nonStriker' ||
      assignToSlot === 'nextWicket' ||
      assignToSlot === 'newBatter' ||
      assignToSlot === 'inn2Bat';

    // When assigning a bowler, prefer reusing an existing eligible teammate with the same name
    // (e.g. batted in 1st innings and now bowls in 2nd innings), upgrading them to All-Rounder.
    // If the only matching teammate bowled the previous over, allow adding a distinct bowler entry.
    const safeTeamPlayers = Array.isArray(teamObj.players) ? teamObj.players : [];
    const existingPlayer = isBowlerSlot
      ? safeTeamPlayers.find(
          (p) =>
            p.name.trim().toLowerCase() === normalized &&
            !(
              (assignToSlot === 'bowler' || assignToSlot === 'overBowler') &&
              isPendingBowlerChange &&
              previousOverBowlerId &&
              p.id === previousOverBowlerId
            )
        )
      : safeTeamPlayers.find((p) => p.name.trim().toLowerCase() === normalized);

    if (existingPlayer) {
      if (isBowlerSlot) {
        const wasPendingOverChange = assignToSlot === 'bowler' && isPendingBowlerChange;
        const nextRole: Player['role'] =
          existingPlayer.role === 'Bowler' ? 'Bowler' : 'All-Rounder';

        updateState((prev) => {
          const updatedTeams = prev.teams.map((t) =>
            t.id === targetTeamId
              ? {
                  ...t,
                  players: (Array.isArray(t.players) ? t.players : []).map((p) =>
                    p.id === existingPlayer.id ? { ...p, role: nextRole } : p
                  ),
                }
              : t
          );
          const updatedMatches =
            assignToSlot === 'bowler'
              ? prev.matches.map((m) => {
                  if (m.id !== match.id) return m;
                  const nextInnings = [
                    structuredClone(m.innings[0]),
                    structuredClone(m.innings[1]),
                  ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
                  const cur = nextInnings[m.currentInningsIndex];
                  cur.bowlerId = existingPlayer.id;
                  if (cur.pendingBowlerChange) {
                    cur.pendingBowlerChange = false;
                  }
                  return { ...m, innings: nextInnings };
                })
              : prev.matches;
          return { ...prev, teams: updatedTeams, matches: updatedMatches };
        });

        if (assignToSlot === 'overBowler') {
          setSelectedNextBowlerId(existingPlayer.id);
          setQuickPlayerName('');
        } else if (assignToSlot === 'inn2Bowl') {
          setInn2BowlerId(existingPlayer.id);
          setQuickBowlPlayerName('');
        } else {
          setPlayerPickerSlot(null);
          setQuickPlayerName('');
          if (wasPendingOverChange) {
            setOverCompleteModalOpen(false);
            triggerBowlerConfirmedBanner({ ...existingPlayer, role: nextRole });
          }
        }
        onToast(`Bowler "${existingPlayer.name}" selected.`);
        return;
      }

      if (isBatterSlot) {
        const alreadyOnCrease =
          assignToSlot === 'inn2Bat'
            ? existingPlayer.id === inn2StrikerId || existingPlayer.id === inn2NonStrikerId
            : (assignToSlot === 'striker' && activeInn.nonStrikerId === existingPlayer.id) ||
              (assignToSlot === 'nonStriker' && activeInn.strikerId === existingPlayer.id) ||
              ((assignToSlot === 'newBatter' || assignToSlot === 'nextWicket') &&
                (activeInn.strikerId === existingPlayer.id ||
                  activeInn.nonStrikerId === existingPlayer.id));
        const alreadyDismissed =
          assignToSlot !== 'inn2Bat' &&
          (Array.isArray(activeInn.fallOfWickets) ? activeInn.fallOfWickets : []).some(
            (f) => f.playerId === existingPlayer.id
          );

        if (alreadyOnCrease || alreadyDismissed) {
          setQuickBatterNameError('Already name taken');
          onToast('Already name taken');
          return;
        }

        const nextRole: Player['role'] =
          existingPlayer.role === 'Batsman' ? 'Batsman' : 'All-Rounder';

        updateState((prev) => {
          const updatedTeams = prev.teams.map((t) =>
            t.id === targetTeamId
              ? {
                  ...t,
                  players: (Array.isArray(t.players) ? t.players : []).map((p) =>
                    p.id === existingPlayer.id ? { ...p, role: nextRole } : p
                  ),
                }
              : t
          );
          const updatedMatches =
            assignToSlot === 'striker' || assignToSlot === 'nonStriker'
              ? prev.matches.map((m) => {
                  if (m.id !== match.id) return m;
                  const nextInnings = [
                    structuredClone(m.innings[0]),
                    structuredClone(m.innings[1]),
                  ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
                  const cur = nextInnings[m.currentInningsIndex];
                  if (assignToSlot === 'striker') {
                    cur.strikerId = existingPlayer.id;
                  } else {
                    cur.nonStrikerId = existingPlayer.id;
                  }
                  if (!cur.battingOrder.includes(existingPlayer.id)) {
                    cur.battingOrder.push(existingPlayer.id);
                  }
                  if (cur.strikerId && cur.nonStrikerId) {
                    cur.pendingNewBatter = false;
                    cur.pendingBatterSlot = undefined;
                  }
                  return { ...m, innings: nextInnings };
                })
              : prev.matches;
          return { ...prev, teams: updatedTeams, matches: updatedMatches };
        });

        if (assignToSlot === 'nextWicket') {
          setWicketNextBatterId(existingPlayer.id);
        } else if (assignToSlot === 'newBatter') {
          setSelectedNextBatterId(existingPlayer.id);
        } else if (assignToSlot === 'inn2Bat') {
          if (!inn2StrikerId) {
            setInn2StrikerId(existingPlayer.id);
          } else if (!inn2NonStrikerId && inn2StrikerId !== existingPlayer.id) {
            setInn2NonStrikerId(existingPlayer.id);
          }
        } else {
          setPlayerPickerSlot(null);
        }
        setQuickPlayerName('');
        setQuickBatterNameError('');
        onToast(`Batsman "${existingPlayer.name}" selected.`);
        return;
      }
    }

    // Extra safety guard for striker/non-striker: never allow duplicate names (bowler IS allowed)
    if (isBatterSlot) {
      const nameTaken =
        assignToSlot === 'inn2Bat'
          ? isNameTakenForBatter(clean, {
              team: teamObj,
              extraBlockedIds: [inn2StrikerId, inn2NonStrikerId],
            })
          : isNameTakenForBatter(clean, {
              team: teamObj,
              checkInn: activeInn,
            });
      if (nameTaken) {
        setQuickBatterNameError('Already name taken');
        onToast('Already name taken');
        return;
      }
      setQuickBatterNameError('');
    }

    const newPlayer: Player = {
      id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      role:
        assignToSlot === 'bowler' ||
        assignToSlot === 'overBowler' ||
        assignToSlot === 'inn2Bowl'
          ? 'Bowler'
          : assignToSlot === 'striker' ||
              assignToSlot === 'nonStriker' ||
              assignToSlot === 'nextWicket' ||
              assignToSlot === 'newBatter' ||
              assignToSlot === 'inn2Bat'
            ? 'Batsman'
            : 'All-Rounder',
      battingStyle: 'Right-Hand Bat',
      bowlingStyle: 'Right-Arm Medium',
      jerseyNo: safeTeamPlayers.length + 1,
    };
    const wasPendingOverChange = assignToSlot === 'bowler' && isPendingBowlerChange;

    updateState((prev) => {
      const updatedTeams = prev.teams.map((t) =>
        t.id === targetTeamId
          ? { ...t, players: [...(Array.isArray(t.players) ? t.players : []), newPlayer] }
          : t
      );
      const updatedMatches = prev.matches.map((m) => {
        if (m.id !== match.id) return m;
        const nextInnings = [
          structuredClone(m.innings[0]),
          structuredClone(m.innings[1]),
        ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
        const cur = nextInnings[m.currentInningsIndex];
        if (assignToSlot === 'striker') {
          cur.strikerId = newPlayer.id;
          if (!Array.isArray(cur.battingOrder)) cur.battingOrder = [];
          if (!cur.battingOrder.includes(newPlayer.id)) cur.battingOrder.push(newPlayer.id);
          if (cur.strikerId && cur.nonStrikerId) {
            cur.pendingNewBatter = false;
            cur.pendingBatterSlot = undefined;
          }
        } else if (assignToSlot === 'nonStriker') {
          cur.nonStrikerId = newPlayer.id;
          if (!Array.isArray(cur.battingOrder)) cur.battingOrder = [];
          if (!cur.battingOrder.includes(newPlayer.id)) cur.battingOrder.push(newPlayer.id);
          if (cur.strikerId && cur.nonStrikerId) {
            cur.pendingNewBatter = false;
            cur.pendingBatterSlot = undefined;
          }
        } else if (assignToSlot === 'bowler') {
          cur.bowlerId = newPlayer.id;
          if (cur.pendingBowlerChange) {
            cur.pendingBowlerChange = false;
          }
        }
        return { ...m, innings: nextInnings };
      });
      return { ...prev, teams: updatedTeams, matches: updatedMatches };
    });

    if (assignToSlot === 'nextWicket') {
      setWicketNextBatterId(newPlayer.id);
    } else if (assignToSlot === 'overBowler') {
      setSelectedNextBowlerId(newPlayer.id);
    } else if (assignToSlot === 'newBatter') {
      setSelectedNextBatterId(newPlayer.id);
    } else if (assignToSlot === 'inn2Bat') {
      if (!inn2StrikerId) {
        setInn2StrikerId(newPlayer.id);
      } else if (!inn2NonStrikerId) {
        setInn2NonStrikerId(newPlayer.id);
      }
    } else if (assignToSlot === 'inn2Bowl') {
      setInn2BowlerId(newPlayer.id);
    } else if (assignToSlot) {
      setPlayerPickerSlot(null);
      if (wasPendingOverChange) {
        setOverCompleteModalOpen(false);
        triggerBowlerConfirmedBanner(newPlayer);
      }
    }

    if (assignToSlot === 'inn2Bowl') {
      setQuickBowlPlayerName('');
    } else {
      setQuickPlayerName('');
    }
    onToast(`Player "${clean}" added to ${teamObj.shortName}.`);
  };

  const handleInlineRenamePlayer = (teamId: string, playerId: string, rawName: string) => {
    const clean = rawName.trim();
    if (!clean) {
      onToast('Player name cannot be empty.');
      return;
    }
    const teamObj = teamMap.get(teamId);
    if (!teamObj) return;
    const isRenamingBowler = playerPickerSlot === 'bowler';
    if (
      !isRenamingBowler &&
      isNameTakenForBatter(clean, {
        team: teamObj,
        excludePlayerId: playerId,
        checkInn: activeInn,
      })
    ) {
      setQuickBatterNameError('Already name taken');
      onToast('Already name taken');
      return;
    }
    setQuickBatterNameError('');
    updateState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) =>
        t.id === teamId
          ? {
              ...t,
              players: (Array.isArray(t.players) ? t.players : []).map((p) =>
                p.id === playerId ? { ...p, name: clean } : p
              ),
            }
          : t
      ),
    }));
    setInlineEditPlayerId(null);
    setInlineEditPlayerName('');
    onToast(`Player renamed to "${clean}".`);
  };

  const handleInlineDeletePlayer = (teamId: string, playerId: string) => {
    const isUsedInMatch = match.innings.some(
      (inn) =>
        inn.strikerId === playerId ||
        inn.nonStrikerId === playerId ||
        inn.bowlerId === playerId ||
        inn.battingOrder.includes(playerId) ||
        inn.balls.some(
          (b) =>
            b.strikerId === playerId ||
            b.nonStrikerId === playerId ||
            b.bowlerId === playerId ||
            b.dismissedPlayerId === playerId
        )
    );
    if (isUsedInMatch) {
      onToast('Active or scored player cannot be deleted from this match.');
      return;
    }
    updateState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) =>
        t.id === teamId
          ? {
              ...t,
              players: t.players.filter((p) => p.id !== playerId),
            }
          : t
      ),
    }));
    if (inlineEditPlayerId === playerId) {
      setInlineEditPlayerId(null);
      setInlineEditPlayerName('');
    }
    onToast('Player removed.');
  };

  const openEditScoreModal = (idx: 0 | 1) => {
    if (isSecondInningEnded) return;
    const targetInn = match.innings[idx];
    setEditInningsIdx(idx);
    setEditRuns(String(targetInn.runs));
    setEditWickets(String(targetInn.wickets));
    setEditBalls(String(targetInn.legalBalls));
    setEditWides(String(targetInn.extras?.wd ?? 0));
    setEditNoBalls(String(targetInn.extras?.nb ?? 0));
    setEditByes(String(targetInn.extras?.bye ?? 0));
    setEditLegByes(String(targetInn.extras?.lb ?? 0));
    setEditMaxOvers(String(targetInn.maxOvers));
    setEditTarget(
      idx === 1
        ? String(targetInn.target !== null ? targetInn.target : match.innings[0].runs + 1)
        : ''
    );
    setEditScoreModalOpen(true);
  };

  const submitEditScoreModal = (e?: FormEvent) => {
    e?.preventDefault();
    if (isSecondInningEnded || isMatchCompletedConfirmed) {
      onToast('Completed match is locked (view-only).');
      return;
    }
    const runsVal = Math.max(0, Math.floor(Number(editRuns) || 0));
    const wktsVal = Math.min(10, Math.max(0, Math.floor(Number(editWickets) || 0)));
    const ballsVal = Math.max(0, Math.floor(Number(editBalls) || 0));
    const widesVal = Math.max(0, Math.floor(Number(editWides) || 0));
    const noBallsVal = Math.max(0, Math.floor(Number(editNoBalls) || 0));
    const byesVal = Math.max(0, Math.floor(Number(editByes) || 0));
    const legByesVal = Math.max(0, Math.floor(Number(editLegByes) || 0));
    const maxOvVal = Math.max(1, Math.floor(Number(editMaxOvers) || match.oversPerInnings));
    const targetVal =
      editTarget.trim() !== '' ? Math.max(1, Math.floor(Number(editTarget) || 1)) : null;

    updateCurrentMatch((m) => {
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
      const target = nextInnings[editInningsIdx];
      target.runs = runsVal;
      target.wickets = wktsVal;
      target.legalBalls = ballsVal;
      target.maxOvers = maxOvVal;
      target.extras = {
        ...target.extras,
        wd: widesVal,
        nb: noBallsVal,
        bye: byesVal,
        lb: legByesVal,
      };
      if (ballsVal === 0 || ballsVal % 6 !== 0) {
        target.pendingBowlerChange = false;
      }
      if (editInningsIdx === 1) {
        nextInnings[1].target = targetVal;
        const effectiveTarget = targetVal ?? nextInnings[0].runs + 1;
        if (
          m.currentInningsIndex === 1 &&
          (runsVal >= effectiveTarget || ballsVal >= maxOvVal * 6 || wktsVal >= 10)
        ) {
          return reconcileMatchCompletion(
            {
              ...m,
              oversPerInnings: maxOvVal,
              innings: nextInnings,
            },
            state.teams,
            { forceComplete: true, useNowForEndsAt: true }
          );
        }
        const secondBatTeam = teamMap.get(nextInnings[1].battingTeamId);
        const need = Math.max(0, effectiveTarget - runsVal);
        const remBalls = Math.max(0, maxOvVal * 6 - ballsVal);
        return {
          ...m,
          oversPerInnings: maxOvVal,
          resultText:
            m.currentInningsIndex === 1
              ? `${secondBatTeam?.name || secondBatTeam?.shortName || 'Team 2'} Need ${need} Runs off ${remBalls}`
              : m.resultText,
          innings: nextInnings,
        };
      } else if (nextInnings[0].completed) {
        nextInnings[1].target = runsVal + 1;
      } else if (
        m.currentInningsIndex === 0 &&
        (ballsVal >= maxOvVal * 6 || wktsVal >= 10)
      ) {
        nextInnings[0].completed = true;
        nextInnings[1].target = runsVal + 1;
        return {
          ...m,
          status: 'innings_break',
          oversPerInnings: maxOvVal,
          resultText: `Innings Break · Target ${runsVal + 1} Runs`,
          innings: nextInnings,
        };
      }
      return {
        ...m,
        oversPerInnings: maxOvVal,
        innings: nextInnings,
      };
    });
    setEditScoreModalOpen(false);
    onToast(
      editInningsIdx === 0 ? '1st Innings Score updated.' : '2nd Innings Score updated.'
    );
  };

  const openTossModal = () => {
    setTossWinnerId(match.tossWinnerId || match.team1Id);
    setTossDecision(match.tossDecision || 'Bat');
    setTossModalOpen(true);
  };

  const submitTossModal = () => {
    const winnerId = tossWinnerId || match.team1Id;
    const loserId = winnerId === match.team1Id ? match.team2Id : match.team1Id;
    const batFirstId = tossDecision === 'Bat' ? winnerId : loserId;
    const bowlFirstId = batFirstId === match.team1Id ? match.team2Id : match.team1Id;
    const batFirstTeam = teamMap.get(batFirstId);
    const bowlFirstTeam = teamMap.get(bowlFirstId);

    updateCurrentMatch((m) => {
      const canSwapInningsOrder =
        (!Array.isArray(m.innings[0].balls) || m.innings[0].balls.length === 0) &&
        (!Array.isArray(m.innings[1].balls) || m.innings[1].balls.length === 0);
      const nextInnings = [
        structuredClone(m.innings[0]),
        structuredClone(m.innings[1]),
      ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];

      if (canSwapInningsOrder) {
        const batFirstPlayers = Array.isArray(batFirstTeam?.players) ? batFirstTeam.players : [];
        const bowlFirstPlayers = Array.isArray(bowlFirstTeam?.players) ? bowlFirstTeam.players : [];
        nextInnings[0].battingTeamId = batFirstId;
        nextInnings[0].bowlingTeamId = bowlFirstId;
        nextInnings[0].strikerId = batFirstPlayers[0]?.id || '';
        nextInnings[0].nonStrikerId = batFirstPlayers[1]?.id || '';
        nextInnings[0].bowlerId = bowlFirstPlayers[0]?.id || '';
        nextInnings[0].battingOrder = [
          nextInnings[0].strikerId,
          nextInnings[0].nonStrikerId,
        ].filter(Boolean);

        nextInnings[1].battingTeamId = bowlFirstId;
        nextInnings[1].bowlingTeamId = batFirstId;
        nextInnings[1].strikerId = bowlFirstPlayers[0]?.id || '';
        nextInnings[1].nonStrikerId = bowlFirstPlayers[1]?.id || '';
        nextInnings[1].bowlerId = batFirstPlayers[0]?.id || '';
        nextInnings[1].battingOrder = [
          nextInnings[1].strikerId,
          nextInnings[1].nonStrikerId,
        ].filter(Boolean);
      }

      const winnerTeam = teamMap.get(winnerId);
      return {
        ...m,
        tossWinnerId: winnerId,
        tossDecision,
        tossCompleted: true,
        resultText:
          m.status === 'not_started'
            ? `${winnerTeam?.shortName || 'Team'} won the toss & elected to ${tossDecision.toLowerCase()}`
            : m.resultText,
        innings: nextInnings,
      };
    });
    setTossModalOpen(false);
    onToast('Toss saved.');
  };

  const renderBallChip = (b: BallEvent) => {
    const label = getBallPillLabel(b);
    let cls = 'bg-slate-100 text-slate-800 border-slate-300';
    if (b.isWicket) cls = 'bg-[#DC2626] text-white border-[#B91C1C]';
    else if (b.isBoundary6) cls = 'bg-[#7C3AED] text-white border-[#6D28D9]';
    else if (b.isBoundary4) cls = 'bg-[#FACC15] text-slate-950 border-[#EAB308]';
    else if (b.extraType !== 'none') cls = 'bg-[#16A34A] text-white border-[#15803D]';
    else if (b.runsOffBat > 0) cls = 'bg-[#FF8C00] text-white border-[#E87500]';
    return (
      <span
        key={b.id}
        className={`inline-flex items-center justify-center min-w-[30px] h-7 px-2 rounded-full text-xs font-bold border ${cls}`}
      >
        {label}
      </span>
    );
  };

  const scorecardInn = match.innings[scorecardInningsTab];
  const scorecardBatTeam = teamMap.get(scorecardInn.battingTeamId);
  const scorecardBowlTeam = teamMap.get(scorecardInn.bowlingTeamId);
  const scorecardBatRows = useMemo(
    () => computeBattingCard(scorecardInn, scorecardBatTeam),
    [scorecardInn, scorecardBatTeam]
  );
  const scorecardBowlRows = useMemo(
    () => computeBowlingCard(scorecardInn, scorecardBowlTeam),
    [scorecardInn, scorecardBowlTeam]
  );
  const scorecardPartnerships = useMemo(
    () => computePartnershipsList(scorecardInn, scorecardBatTeam),
    [scorecardInn, scorecardBatTeam]
  );
  const totalExtras =
    scorecardInn.extras.wd +
    scorecardInn.extras.nb +
    scorecardInn.extras.lb +
    scorecardInn.extras.bye +
    scorecardInn.extras.penalty;

  const allMatchPlayers = useMemo(() => {
    const list: Array<{ player: Player; teamShort: string }> = [];
    (Array.isArray(team1?.players) ? team1.players : []).forEach((p) =>
      list.push({ player: p, teamShort: team1!.shortName })
    );
    (Array.isArray(team2?.players) ? team2.players : []).forEach((p) =>
      list.push({ player: p, teamShort: team2!.shortName })
    );
    return list;
  }, [team1, team2]);

  return (
    <div className="scoring-dashboard-light keep-light-surface bg-white text-slate-900 rounded-2xl p-2 sm:p-4 space-y-4">
      {isTournamentExpiredFlag && tournament && (
        <div
          role="alert"
          className="rounded-xl bg-red-600 text-white px-4 py-3.5 shadow-md flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm">
                Tournament Expired — Live Scoring Locked
              </p>
              <p className="text-xs text-red-100 mt-0.5">
                &ldquo;{tournament.name}&rdquo; expired
                {getTournamentExpiryDate(tournament) || tournament.endDate
                  ? ` (${formatSingleDateHuman(getTournamentExpiryDate(tournament) || tournament.endDate)})`
                  : ''}
                . Renew validity at ₹99/day to immediately unlock live scoring and broadcast updates.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRenewModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-300 hover:bg-amber-200 text-slate-950 text-xs font-extrabold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Renew Tournament (₹99/Day)</span>
            </button>
            {onNavigateToMatches && (
              <button
                type="button"
                onClick={onNavigateToMatches}
                className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
              >
                Back to Matches
              </button>
            )}
          </div>
        </div>
      )}

      {!isTournamentExpiredFlag && isSecondInningEnded && (
        <div
          role="status"
          className="rounded-xl bg-emerald-700 text-white px-4 py-3.5 shadow-md flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-100" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm">
                Match Completed
              </p>
              <p className="text-xs text-emerald-100 mt-0.5">
                {match.resultText || 'This match has finished.'} You can still edit match details or undo the last ball.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canUndoBall && (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FF8C00] hover:bg-[#EA580C] text-white text-xs font-extrabold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Undo Last Ball</span>
              </button>
            )}
            {onOpenMatchSummary && (
              <button
                type="button"
                onClick={() => onOpenMatchSummary(match.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-extrabold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>View Match Summary</span>
              </button>
            )}
            {onNavigateToMatches && (
              <button
                type="button"
                onClick={onNavigateToMatches}
                className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
              >
                Back to Matches
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Bar: Match Context + Quick Switcher + Overlay Control */}
      <div className="rounded-xl wo-card overflow-hidden">
        <div className="wo-header text-white px-3 py-2 sm:px-4 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {onNavigateToMatches && (
              <button
                type="button"
                onClick={onNavigateToMatches}
                aria-label="Back to match list"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/35 transition-all shrink-0"
              >
                <ArrowLeft className="w-4 h-4 text-white" aria-hidden="true" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-display font-black text-xs sm:text-base text-white truncate">
                  {team1?.name || 'Team 1'} vs {team2?.name || 'Team 2'}
                </span>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-white/20 border border-white/35 text-white text-[10px] font-bold uppercase tracking-wider shrink-0">
                  {match.stageBadge}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                    isTournamentExpiredFlag
                      ? 'bg-red-600 text-white'
                      : match.status === 'live'
                        ? 'bg-white text-[#E87500]'
                        : match.status === 'completed'
                          ? 'bg-emerald-600 text-white'
                          : match.status === 'innings_break'
                            ? 'bg-amber-100 text-[#B45309]'
                            : 'bg-white/20 text-white border border-white/35'
                  }`}
                >
                  {isTournamentExpiredFlag ? 'expired' : match.status.replace('_', ' ')}
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-orange-100 truncate">
                {tournament?.name || 'Tournament'} · {match.matchLabel} · {match.oversPerInnings}{' '}
                Overs ({match.ballType}) · ID: {match.id}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
            {/* Stable-width Live Firebase RTDB Connection & Sync Status Indicator */}
            {(() => {
              const displayStatus: LiveSyncConnectionStatus =
                rtdbStatus === 'permission-error' || rtdbStatus === 'network-error'
                  ? rtdbStatus
                  : rtdbStatus ?? firestoreStatus;
              const displayUpdatedAt = rtdbLastUpdatedAt || lastSyncedAt;
              const statusLabel =
                displayStatus === 'connected'
                  ? 'CONNECTED'
                  : displayStatus === 'syncing'
                    ? 'SYNCING'
                    : displayStatus === 'reconnecting'
                      ? 'RECONNECTING'
                      : displayStatus === 'permission-error'
                        ? 'PERMISSION ERR'
                        : displayStatus === 'network-error'
                          ? 'NETWORK ERR'
                          : 'OFFLINE';

              return (
                <button
                  type="button"
                  onClick={() => {
                    onSyncNow?.();
                    onToast('Live sync refreshed.');
                  }}
                  title={
                    rtdbError
                      ? `${rtdbError} · Click to retry`
                      : displayUpdatedAt
                        ? `Firebase RTDB (${lastSyncSource.toUpperCase()}) · Last updated ${new Date(
                            displayUpdatedAt
                          ).toLocaleTimeString()} · Click to force sync`
                        : 'Firebase RTDB connection status · Click to force sync'
                  }
                  className={`inline-flex items-center justify-center gap-1.5 sm:min-w-[168px] px-2 sm:px-2.5 py-1 rounded-md text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide border transition-colors cursor-pointer tabular-nums ${
                    displayStatus === 'connected'
                      ? 'bg-emerald-500/20 text-emerald-50 border-emerald-300/50 hover:bg-emerald-500/30'
                      : displayStatus === 'syncing' || displayStatus === 'reconnecting'
                        ? 'bg-amber-400/25 text-amber-50 border-amber-200/50 hover:bg-amber-400/35'
                        : 'bg-red-600/90 text-white border-red-200/70 hover:bg-red-600'
                  }`}
                >
                  <span
                    className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                      displayStatus === 'connected'
                        ? 'bg-emerald-300'
                        : displayStatus === 'syncing' || displayStatus === 'reconnecting'
                          ? 'bg-amber-300'
                          : 'bg-red-200'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{statusLabel}</span>
                  {displayUpdatedAt ? (
                    <span className="hidden sm:inline opacity-90 font-mono text-[10px]">
                      {new Date(displayUpdatedAt).toLocaleTimeString([], {
                        hour12: false,
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  ) : (
                    displayStatus === 'connected' &&
                    typeof lastSyncLatencyMs === 'number' &&
                    lastSyncLatencyMs > 0 && (
                      <span className="hidden sm:inline opacity-85 font-mono text-[10px]">
                        {lastSyncLatencyMs}ms
                      </span>
                    )
                  )}
                </button>
              );
            })()}

            <ScoringTournamentCountdown
              tournament={tournament}
              onOpenRenew={() => setRenewModalOpen(true)}
            />
          </div>
        </div>
        {(rtdbStatus === 'permission-error' || rtdbStatus === 'network-error') && rtdbError && (
          <div className="px-3 py-1.5 bg-red-50 border-t border-red-200 text-red-800 text-[11px] font-semibold flex items-center justify-between gap-2">
            <span className="truncate">{rtdbError}</span>
            <button
              type="button"
              onClick={() => onSyncNow?.()}
              className="shrink-0 px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold uppercase"
            >
              Retry
            </button>
          </div>
        )}

        {/* 3 Main Tabs: SCORING PANEL | SCORECARD | OVERS */}
        <div className="grid grid-cols-3 border-t border-slate-200 bg-white">
          {(
            [
              { id: 'scoring', label: 'SCORING PANEL', mobileLabel: 'SCORING PANEL' },
              { id: 'scorecard', label: 'SCORECARD', mobileLabel: 'SCORECARD' },
              { id: 'overs', label: 'OVERS', mobileLabel: 'OVERS' },
            ] as const
          ).map((tab) => (
            <motion.button
              key={tab.id}
              type="button"
              whileTap={{ scale: 0.98 }}
              onClick={() => setActiveTab(tab.id)}
              className={`py-2.5 sm:py-3 px-1 text-[11px] sm:text-xs font-extrabold tracking-wide transition-all text-center truncate cursor-pointer ${
                activeTab === tab.id ? 'desk-tab-active' : 'desk-tab-inactive'
              }`}
            >
              <span className="sm:hidden">{tab.mobileLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </motion.button>
          ))}
        </div>
      </div>

      {/* ================= TAB 1: SCORING PANEL ================= */}
      {activeTab === 'scoring' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="space-y-2.5 sm:space-y-3"
        >
          {/* Hidden Quick Team Logo Upload Input */}
          <input
            ref={quickTeamLogoInputRef}
            type="file"
            accept="image/*"
            onChange={handleScoringTeamLogoFile}
            className="hidden"
          />

          {/* Compact 2-Column Innings Header + Status Strip */}
          <div className="rounded-sm sm:rounded-md desk-panel-card overflow-hidden text-slate-900">
            <div className="grid grid-cols-2 divide-x divide-slate-300">
              {([0, 1] as const).map((idx) => {
                const inn = match.innings[idx];
                const batTeam = idx === 0 ? inn1Team : inn2Team;
                const isCurrent = innIdx === idx;
                const isYetToBat =
                  idx === 1 &&
                  innIdx === 0 &&
                  (!Array.isArray(inn.balls) || inn.balls.length === 0) &&
                  !inn.completed;

                return (
                  <div
                    key={idx}
                    className={`relative px-2 py-2 sm:px-4 sm:py-2.5 flex flex-col items-center justify-center text-center min-h-[76px] sm:min-h-[82px] bg-white`}
                  >
                    {/* Tiny Top-Left Quick Logo Trigger */}
                    {batTeam && (
                      <button
                        type="button"
                        disabled={isSecondInningEnded}
                        aria-disabled={isSecondInningEnded ? 'true' : undefined}
                        onClick={() => triggerScoringTeamLogoUpload(batTeam.id)}
                        title={batTeam.logoUrl ? 'Change team logo' : 'Add team logo'}
                        className={`absolute top-1.5 left-1.5 sm:top-2 sm:left-2 w-6 h-6 sm:w-7 sm:h-7 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden hover:border-blue-500 transition-colors ${
                          isSecondInningEnded ? 'opacity-45 pointer-events-none cursor-not-allowed' : ''
                        }`}
                      >
                        {batTeam.logoUrl ? (
                          <img
                            src={batTeam.logoUrl}
                            alt={batTeam.name}
                            className="w-full h-full object-contain p-0.5 bg-white"
                          />
                        ) : (
                          <Camera className="w-3 h-3 text-blue-600" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    {/* Top-Right Edit Score Pencil Button */}
                    {!isYetToBat && (
                      <button
                        type="button"
                        disabled={isSecondInningEnded}
                        aria-disabled={isSecondInningEnded ? 'true' : undefined}
                        onClick={() => openEditScoreModal(idx)}
                        title={`Edit ${idx === 0 ? '1st' : '2nd'} Inning Score`}
                        aria-label={`Edit ${idx === 0 ? '1st' : '2nd'} Inning Score`}
                        className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 p-1 rounded-md text-[#1E88E5] hover:bg-blue-50 disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                      </button>
                    )}

                    <h3 className="font-display font-bold text-xs sm:text-sm text-slate-900 truncate max-w-full px-6 sm:px-8 leading-tight">
                      {batTeam?.name || (idx === 0 ? 'Team 1' : 'Team 2')}
                    </h3>

                    {isYetToBat ? (
                      <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
                        Yet To Bat
                      </p>
                    ) : (
                      <>
                        <span className="text-[10px] sm:text-[11px] font-medium text-slate-600 mt-0.5 leading-tight">
                          {idx === 0 ? '1st Inning' : '2nd Inning'}
                        </span>
                        <div className="mt-0.5 flex items-baseline justify-center">
                          <motion.span
                            key={`dash-inn-${idx}-${inn.runs}-${inn.wickets}-${inn.legalBalls}`}
                            initial={{ scale: 1.06 }}
                            animate={{ scale: 1 }}
                            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                            className={`font-display font-black text-lg sm:text-2xl tracking-tight tabular-nums leading-none ${
                              isCurrent && !inn.completed ? 'text-slate-950' : 'text-slate-900'
                            }`}
                          >
                            {inn.runs}-{inn.wickets} ({formatOvers(inn.legalBalls)})
                          </motion.span>
                          <sup className="text-[10px] sm:text-xs font-bold text-slate-600 ml-0.5 tabular-nums">
                            {inn.maxOvers}
                          </sup>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Toss / Chase / Result Banner Strip (cool steel-blue gradient matching desktop screenshot) */}
            <div className="desk-steel-strip px-2.5 py-1.5 text-center">
              <p className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                {match.resultText}
              </p>
            </div>

            {/* Compact Fallback Action Strip when 1st Inning Ended and user dismissed END INNING */}
            {isFirstInningsEnded && !inningsSwitchModalOpen && (
              <div className="bg-white border-t border-slate-200 px-2.5 py-2 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={openInningsSwitchModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg desk-key-blue text-white text-xs font-black"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>END 1ST INNING / START 2ND INNING</span>
                </button>
              </div>
            )}
          </div>

          {/* Animated Bowler Confirmed Toast Banner (above 2-col grid so player card + keypad stay side by side) */}
          <AnimatePresence mode="wait">
            {!isPendingBowlerChange && bowlerConfirmedBanner && (
              <motion.div
                key={`bowler-confirmed-${bowlerConfirmedBanner.bowlerName}-${bowlerConfirmedBanner.overNumber}`}
                initial={{ opacity: 0, y: -10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                className="rounded-xl bg-emerald-50 border border-emerald-300 px-4 py-3 shadow-xs flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {bowlerConfirmedBanner.photoUrl ? (
                    <img
                      src={bowlerConfirmedBanner.photoUrl}
                      alt={bowlerConfirmedBanner.bowlerName}
                      className="w-10 h-10 rounded-full object-cover border-2 border-emerald-500 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                      {bowlerConfirmedBanner.initials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      <span>
                        Bowler Changed: {bowlerConfirmedBanner.bowlerName}
                      </span>
                    </p>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      Over {bowlerConfirmedBanner.overNumber} ready · Live scoring &amp; overlay updated.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBowlerConfirmedBanner(null)}
                  aria-label="Dismiss bowler confirmation"
                  className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Desktop 2-Column Row: Left (Striker/Non-Striker/Bowler/Overs) + Right (Colorful Keypad) */}
          <div className="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-[1.42fr_1fr] lg:gap-3 lg:items-start">
          {/* Unified Compact Player Card: Striker | Swap | Non-Striker + Bowler + THIS OVER / PREV OVER */}
          <div className="rounded-sm sm:rounded-md desk-panel-card p-2 sm:p-3 space-y-2 sm:space-y-2.5 text-slate-900">
            {/* Row 1: Striker | Swap | Non-Striker (Always 3 Columns Even on Mobile) */}
            <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 sm:gap-3 items-center">
              {/* Striker Box */}
              {(() => {
                const needsStriker =
                  !activeInn.strikerId && !activeInn.completed && match.status !== 'completed';
                return (
                  <div
                    className={`relative rounded-lg border bg-white flex flex-col ${
                      slotMenuOpen === 'striker' ? 'z-30' : ''
                    } ${needsStriker ? 'border-red-300' : 'border-slate-200'}`}
                  >
                    <div className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-t-[3px] flex items-center justify-between gap-1 desk-blue-bar text-white">
                      <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider truncate">
                        STRIKER
                      </span>
                      <div className="relative shrink-0" data-slot-menu="true">
                        <button
                          type="button"
                          disabled={isSecondInningEnded}
                          aria-disabled={isSecondInningEnded ? 'true' : undefined}
                          onClick={() => {
                            if (isSecondInningEnded) return;
                            if (needsStriker) {
                              setQuickPlayerName('');
                              setInlineEditPlayerId(null);
                              setPlayerPickerSlot('striker');
                            } else {
                              setSlotMenuOpen((prev) => (prev === 'striker' ? null : 'striker'));
                            }
                          }}
                          aria-label="Edit or Replace Striker"
                          aria-expanded={slotMenuOpen === 'striker'}
                          className="p-0.5 rounded text-white hover:bg-white/20 disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed inline-flex items-center transition-colors"
                        >
                          <UserPen className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {slotMenuOpen === 'striker' && !needsStriker && !isSecondInningEnded && (
                      <div
                        data-slot-menu="true"
                        className="absolute right-1.5 top-[32px] z-50 w-44 rounded-lg bg-white border border-orange-200 overflow-hidden text-left shadow-2xl"
                      >
                        <button
                          type="button"
                          onClick={() => openEditPlayerModal('striker')}
                          className="w-full px-3 py-2 text-left text-xs sm:text-sm font-bold text-slate-800 hover:bg-[#FFF3E0] hover:text-[#E87500] transition-colors border-b border-slate-200 flex items-center gap-2"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#FF8C00] shrink-0" aria-hidden="true" />
                          <span>Edit Batsman</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSlotMenuOpen(null);
                            setQuickPlayerName('');
                            setInlineEditPlayerId(null);
                            setPlayerPickerSlot('striker');
                          }}
                          className="w-full px-3 py-2 text-left text-xs sm:text-sm font-bold text-slate-800 hover:bg-[#FFF3E0] hover:text-[#E87500] transition-colors flex items-center gap-2"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5 text-[#FF8C00] shrink-0" aria-hidden="true" />
                          <span>Replace Batsman</span>
                        </button>
                      </div>
                    )}

                    {needsStriker ? (
                      <motion.button
                        type="button"
                        disabled={isSecondInningEnded}
                        aria-disabled={isSecondInningEnded ? 'true' : undefined}
                        whileTap={isSecondInningEnded ? undefined : { scale: 0.98 }}
                        onClick={() => {
                          if (isSecondInningEnded) return;
                          setQuickPlayerName('');
                          setInlineEditPlayerId(null);
                          setPlayerPickerSlot('striker');
                        }}
                        className="w-full min-h-[64px] sm:min-h-[76px] rounded-b-[3px] desk-select-red disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed text-white font-display font-bold text-xs sm:text-base tracking-wide flex items-center justify-center transition-colors cursor-pointer"
                      >
                        Select Batsman
                      </motion.button>
                    ) : (
                      <div className="px-1.5 py-1.5 sm:px-3 sm:py-2.5 min-h-[64px] sm:min-h-[76px] flex flex-col items-center justify-center text-center">
                        <p className="font-display font-black text-xs sm:text-sm text-slate-900 uppercase truncate max-w-full">
                          {strikerStats?.playerName || 'Select Striker'}
                        </p>
                        <p className="font-display font-bold text-xs sm:text-sm text-[#E87500] tabular-nums mt-0.5">
                          {strikerStats?.runs ?? 0}({strikerStats?.balls ?? 0})
                        </p>
                        <p className="text-[10px] sm:text-xs text-slate-500 font-medium tabular-nums mt-0.5 whitespace-nowrap">
                          4s: {strikerStats?.fours ?? 0}&nbsp; 6s: {strikerStats?.sixes ?? 0}&nbsp; SR:{' '}
                          {strikerStats?.sr ?? '0'}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Center Swap Batsmen Button */}
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  disabled={isSecondInningEnded}
                  aria-disabled={isSecondInningEnded ? 'true' : undefined}
                  onClick={handleSwapBatsmen}
                  title="Swap Batsmen"
                  aria-label="Swap Batsmen"
                  className="w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-lg desk-key-orange disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed text-white shadow-sm shrink-0 cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                </button>
              </div>

              {/* Non-Striker Box */}
              {(() => {
                const needsNonStriker =
                  !activeInn.nonStrikerId && !activeInn.completed && match.status !== 'completed';
                return (
                  <div
                    className={`relative rounded-lg border bg-white flex flex-col ${
                      slotMenuOpen === 'nonStriker' ? 'z-30' : ''
                    } ${needsNonStriker ? 'border-red-300' : 'border-slate-200'}`}
                  >
                    <div className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-t-[3px] flex items-center justify-between gap-1 desk-blue-bar text-white">
                      <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider truncate">
                        NONSTRIKER
                      </span>
                      <div className="relative shrink-0" data-slot-menu="true">
                        <button
                          type="button"
                          disabled={isSecondInningEnded}
                          aria-disabled={isSecondInningEnded ? 'true' : undefined}
                          onClick={() => {
                            if (isSecondInningEnded) return;
                            if (needsNonStriker) {
                              setQuickPlayerName('');
                              setInlineEditPlayerId(null);
                              setPlayerPickerSlot('nonStriker');
                            } else {
                              setSlotMenuOpen((prev) =>
                                prev === 'nonStriker' ? null : 'nonStriker'
                              );
                            }
                          }}
                          aria-label="Edit or Replace Non-Striker"
                          aria-expanded={slotMenuOpen === 'nonStriker'}
                          className="p-0.5 rounded text-white hover:bg-white/20 disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed inline-flex items-center transition-colors"
                        >
                          <UserPen className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {slotMenuOpen === 'nonStriker' && !needsNonStriker && !isSecondInningEnded && (
                      <div
                        data-slot-menu="true"
                        className="absolute right-1.5 top-[32px] z-50 w-44 rounded-lg bg-white border border-orange-200 overflow-hidden text-left shadow-2xl"
                      >
                        <button
                          type="button"
                          onClick={() => openEditPlayerModal('nonStriker')}
                          className="w-full px-3 py-2 text-left text-xs sm:text-sm font-bold text-slate-800 hover:bg-[#FFF3E0] hover:text-[#E87500] transition-colors border-b border-slate-200 flex items-center gap-2"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#FF8C00] shrink-0" aria-hidden="true" />
                          <span>Edit Batsman</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSlotMenuOpen(null);
                            setQuickPlayerName('');
                            setInlineEditPlayerId(null);
                            setPlayerPickerSlot('nonStriker');
                          }}
                          className="w-full px-3 py-2 text-left text-xs sm:text-sm font-bold text-slate-800 hover:bg-[#FFF3E0] hover:text-[#E87500] transition-colors flex items-center gap-2"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5 text-[#FF8C00] shrink-0" aria-hidden="true" />
                          <span>Replace Batsman</span>
                        </button>
                      </div>
                    )}

                    {needsNonStriker ? (
                      <motion.button
                        type="button"
                        disabled={isSecondInningEnded}
                        aria-disabled={isSecondInningEnded ? 'true' : undefined}
                        whileTap={isSecondInningEnded ? undefined : { scale: 0.98 }}
                        onClick={() => {
                          if (isSecondInningEnded) return;
                          setQuickPlayerName('');
                          setInlineEditPlayerId(null);
                          setPlayerPickerSlot('nonStriker');
                        }}
                        className="w-full min-h-[64px] sm:min-h-[76px] rounded-b-[3px] desk-select-red disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed text-white font-display font-bold text-xs sm:text-base tracking-wide flex items-center justify-center transition-colors cursor-pointer"
                      >
                        Select Batsman
                      </motion.button>
                    ) : (
                      <div className="px-1.5 py-1.5 sm:px-3 sm:py-2.5 min-h-[64px] sm:min-h-[76px] flex flex-col items-center justify-center text-center">
                        <p className="font-display font-black text-xs sm:text-sm text-slate-900 uppercase truncate max-w-full">
                          {nonStrikerStats?.playerName || 'Select Non-Striker'}
                        </p>
                        <p className="font-display font-bold text-xs sm:text-sm text-slate-700 tabular-nums mt-0.5">
                          {nonStrikerStats?.runs ?? 0}({nonStrikerStats?.balls ?? 0})
                        </p>
                        <p className="text-[10px] sm:text-xs text-slate-500 font-medium tabular-nums mt-0.5 whitespace-nowrap">
                          4s: {nonStrikerStats?.fours ?? 0}&nbsp; 6s: {nonStrikerStats?.sixes ?? 0}&nbsp; SR:{' '}
                          {nonStrikerStats?.sr ?? '0'}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Row 2: Compact Bowler Strip (BOWLER | O M R W Eco) */}
            {(() => {
              const needsNewBowler =
                (isPendingBowlerChange || !activeInn.bowlerId) &&
                !activeInn.completed &&
                match.status !== 'completed';
              const showSelectBowlerButton = needsNewBowler || !activeInn.bowlerId;
              return (
                <div
                  className={`relative rounded-lg border bg-white ${
                    slotMenuOpen === 'bowler' ? 'z-30' : ''
                  } ${needsNewBowler ? 'border-red-300' : 'border-slate-200'}`}
                >
                  {/* Bowler Header + O M R W Eco Columns */}
                  <div className="grid grid-cols-[44%_1fr] sm:grid-cols-[40%_1fr] items-stretch border-b border-slate-200">
                    <div className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-tl-[3px] flex items-center justify-between gap-1 desk-blue-bar text-white">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider truncate">
                          BOWLER
                        </span>
                        {isPendingBowlerChange && (
                          <span className="px-1.5 py-0.5 rounded bg-white text-[#E87500] text-[9px] font-extrabold uppercase tracking-wider shrink-0">
                            Ov {completedOverNum}
                          </span>
                        )}
                      </div>
                      <div className="relative shrink-0" data-slot-menu="true">
                        <button
                          type="button"
                          disabled={isSecondInningEnded}
                          aria-disabled={isSecondInningEnded ? 'true' : undefined}
                          onClick={() => {
                            if (isSecondInningEnded) return;
                            if (needsNewBowler) {
                              setQuickPlayerName('');
                              setInlineEditPlayerId(null);
                              setPlayerPickerSlot('bowler');
                            } else {
                              setSlotMenuOpen((prev) => (prev === 'bowler' ? null : 'bowler'));
                            }
                          }}
                          aria-label="Edit or Replace Bowler"
                          aria-expanded={slotMenuOpen === 'bowler'}
                          className="p-0.5 rounded text-white hover:bg-white/20 disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed inline-flex items-center transition-colors"
                        >
                          <UserPen className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-5 items-center text-center px-1 py-1 text-[11px] sm:text-xs font-bold text-slate-800 bg-white rounded-tr-[7px]">
                      <span>O</span>
                      <span>M</span>
                      <span>R</span>
                      <span>W</span>
                      <span>Eco</span>
                    </div>
                  </div>

                  {slotMenuOpen === 'bowler' && !showSelectBowlerButton && !isSecondInningEnded && (
                    <div
                      data-slot-menu="true"
                      className="absolute left-2 top-[32px] z-50 w-44 rounded-lg bg-white border border-orange-200 overflow-hidden text-left shadow-2xl"
                    >
                      <button
                        type="button"
                        onClick={() => openEditPlayerModal('bowler')}
                        className="w-full px-3 py-2 text-left text-xs sm:text-sm font-bold text-slate-800 hover:bg-[#FFF3E0] hover:text-[#E87500] transition-colors border-b border-slate-200 flex items-center gap-2"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#FF8C00] shrink-0" aria-hidden="true" />
                        <span>Edit Bowler</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSlotMenuOpen(null);
                          setQuickPlayerName('');
                          setInlineEditPlayerId(null);
                          setPlayerPickerSlot('bowler');
                        }}
                        className="w-full px-3 py-2 text-left text-xs sm:text-sm font-bold text-slate-800 hover:bg-[#FFF3E0] hover:text-[#E87500] transition-colors flex items-center gap-2"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 text-[#FF8C00] shrink-0" aria-hidden="true" />
                        <span>Replace Bowler</span>
                      </button>
                    </div>
                  )}

                  {showSelectBowlerButton ? (
                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.99 }}
                      onClick={() => {
                        if (isSecondInningEnded) return;
                        setQuickPlayerName('');
                        setInlineEditPlayerId(null);
                        setPlayerPickerSlot('bowler');
                      }}
                      className="w-full min-h-[38px] sm:min-h-[40px] rounded-b-[3px] desk-select-red disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed text-white font-display font-bold text-xs sm:text-sm tracking-wide flex items-center justify-center transition-colors cursor-pointer"
                    >
                      Select Bowler
                    </motion.button>
                  ) : (
                    <div className="grid grid-cols-[44%_1fr] sm:grid-cols-[40%_1fr] items-center min-h-[38px] sm:min-h-[44px] py-1">
                      <p className="font-display font-black text-xs sm:text-sm text-slate-900 uppercase truncate px-2 sm:px-3">
                        {bowlerStats?.playerName || 'Select Bowler'}
                      </p>
                      <div className="grid grid-cols-5 items-center text-center px-1 text-xs sm:text-sm font-bold tabular-nums">
                        <span className="text-slate-800">{bowlerStats?.overs ?? '0.0'}</span>
                        <span className="text-slate-700">{bowlerStats?.maidens ?? 0}</span>
                        <span className="text-slate-800">{bowlerStats?.runs ?? 0}</span>
                        <span className="font-black text-[#FF8C00]">{bowlerStats?.wickets ?? 0}</span>
                        <span className="text-[#E87500] text-[11px] sm:text-xs">
                          {bowlerStats?.economy ?? '0.0'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Row 3: THIS OVER / PREV OVER Compact Strip */}
            <div className="space-y-1.5 pt-0.5 px-0.5 text-[11px] sm:text-xs">
              <div className="flex flex-wrap items-center gap-1.5 min-h-[26px]">
                <span className="font-semibold text-slate-700 uppercase tracking-wide shrink-0">
                  THIS OVER :
                </span>
                {thisOverBalls.length > 0 && thisOverBalls.map(renderBallChip)}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 min-h-[22px]">
                <span className="font-semibold text-slate-700 uppercase tracking-wide shrink-0">
                  PREV OVER :
                </span>
                {prevOverBalls.length > 0 && prevOverBalls.map(renderBallChip)}
              </div>
            </div>
          </div>

          {/* Colorful Classic Desktop Scoring Keypad + Inline Sub-Panels */}
          <div className="rounded-sm sm:rounded-md desk-panel-card text-slate-900 p-2.5 sm:p-3.5">
            <AnimatePresence mode="wait">
              {keypadPanel === 'main' && (
                <motion.div
                  key="keypad-main"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-2 sm:space-y-2.5"
                >
                  {/* Main Keypad: Mobile compact 7-col grid / Desktop wrapped colorful buttons matching screenshot */}
                  <div className="flex flex-wrap gap-1.5 sm:gap-2 items-center">
                    {/* 0 */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() => recordDelivery({ runsOffBat: 0 })}
                      className="min-w-[42px] h-[38px] sm:min-w-[44px] sm:h-[40px] px-3 rounded-[9px] desk-key-blue disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-xs sm:text-sm cursor-pointer"
                    >
                      0
                    </motion.button>

                    {/* DCL */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() => {
                        if (isScoringLocked) return;
                        setKeypadPanel('DCL');
                      }}
                      className="min-w-[46px] h-[38px] sm:min-w-[48px] sm:h-[40px] px-2.5 rounded-[9px] desk-key-orange disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-extrabold text-[11px] sm:text-xs tracking-wide cursor-pointer"
                    >
                      DCL
                    </motion.button>

                    {/* 1, 2, 3 */}
                    {[1, 2, 3].map((r) => (
                      <motion.button
                        key={`run-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        aria-disabled={isScoringLocked ? 'true' : undefined}
                        whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        onClick={() => recordDelivery({ runsOffBat: r })}
                        className="min-w-[42px] h-[38px] sm:min-w-[44px] sm:h-[40px] px-3 rounded-[9px] desk-key-blue disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-xs sm:text-sm cursor-pointer"
                      >
                        {r}
                      </motion.button>
                    ))}

                    {/* 4 (Boundary - Yellow -> triggers FOUR overlay) */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      title="Boundary 4 (Triggers FOUR Overlay)"
                      whileHover={isScoringLocked ? undefined : { scale: 1.06, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() =>
                        recordDelivery(
                          { runsOffBat: 4, isBoundary4: true, isBoundary6: false },
                          'FOUR +4 Runs'
                        )
                      }
                      className="min-w-[42px] h-[38px] sm:min-w-[44px] sm:h-[40px] px-3 rounded-[9px] desk-key-yellow disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-black text-xs sm:text-sm cursor-pointer"
                    >
                      4
                    </motion.button>

                    {/* 6 (Boundary - Yellow -> triggers SIXER overlay) */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      title="Boundary 6 (Triggers SIXER Overlay)"
                      whileHover={isScoringLocked ? undefined : { scale: 1.06, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() =>
                        recordDelivery(
                          { runsOffBat: 6, isBoundary4: false, isBoundary6: true },
                          'SIX +6 Runs'
                        )
                      }
                      className="min-w-[42px] h-[38px] sm:min-w-[44px] sm:h-[40px] px-3 rounded-[9px] desk-key-yellow disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-black text-xs sm:text-sm cursor-pointer"
                    >
                      6
                    </motion.button>

                    {/* 4 (Running / Non-boundary) */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      title="4 Runs (Counted in runs only — no boundary overlay)"
                      whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() =>
                        recordDelivery(
                          { runsOffBat: 4, isBoundary4: false, isBoundary6: false },
                          '+4 Runs'
                        )
                      }
                      className="min-w-[42px] h-[38px] sm:min-w-[44px] sm:h-[40px] px-3 rounded-[9px] desk-key-blue disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-xs sm:text-sm cursor-pointer"
                    >
                      4
                    </motion.button>

                    {/* 5 */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() => recordDelivery({ runsOffBat: 5 }, '+5 Runs')}
                      className="min-w-[42px] h-[38px] sm:min-w-[44px] sm:h-[40px] px-3 rounded-[9px] desk-key-blue disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-xs sm:text-sm cursor-pointer"
                    >
                      5
                    </motion.button>

                    {/* 6 (Running / Non-boundary) */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      title="6 Runs (Counted in runs only — no boundary overlay)"
                      whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() =>
                        recordDelivery(
                          { runsOffBat: 6, isBoundary4: false, isBoundary6: false },
                          '+6 Runs'
                        )
                      }
                      className="min-w-[42px] h-[38px] sm:min-w-[44px] sm:h-[40px] px-3 rounded-[9px] desk-key-blue disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-xs sm:text-sm cursor-pointer"
                    >
                      6
                    </motion.button>

                    {/* NB, WD, LB, BYE (Green) */}
                    {(['NB', 'WD', 'LB', 'BYE'] as const).map((ex) => (
                      <motion.button
                        key={ex}
                        type="button"
                        disabled={isScoringLocked}
                        aria-disabled={isScoringLocked ? 'true' : undefined}
                        whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        onClick={() => {
                          if (isScoringLocked) return;
                          setKeypadPanel(ex);
                        }}
                        className="min-w-[44px] h-[38px] sm:min-w-[46px] sm:h-[40px] px-2.5 rounded-[9px] desk-key-green disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-extrabold text-[11px] sm:text-xs tracking-wide cursor-pointer"
                      >
                        {ex}
                      </motion.button>
                    ))}

                    {/* OUT (Alert Red) */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      whileHover={isScoringLocked ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={openWicketModal}
                      className="min-w-[46px] h-[38px] sm:min-w-[48px] sm:h-[40px] px-2.5 rounded-[9px] desk-key-red disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-black text-[11px] sm:text-xs tracking-wide cursor-pointer"
                    >
                      OUT
                    </motion.button>

                    {/* More (Teal) */}
                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      whileHover={isSecondInningEnded ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.93 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() => {
                        if (isSecondInningEnded) return;
                        setKeypadPanel('MORE');
                      }}
                      className="min-w-[48px] h-[38px] sm:min-w-[50px] sm:h-[40px] px-2.5 rounded-[9px] desk-key-teal disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-extrabold text-[11px] sm:text-xs cursor-pointer"
                    >
                      More
                    </motion.button>

                    {/* 7 8 9 10.. (Blue) */}
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      whileHover={isScoringLocked ? undefined : { scale: 1.04, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() => {
                        if (isScoringLocked) return;
                        setKeypadPanel('MORE_RUNS');
                      }}
                      className="h-[38px] sm:h-[40px] px-3 rounded-[9px] desk-key-blue disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-[11px] sm:text-xs tracking-wide whitespace-nowrap cursor-pointer"
                    >
                      7 8 9 10..
                    </motion.button>

                    {/* Edit Score (Orange Pencil) */}
                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      title="Edit Score"
                      aria-label="Edit Score"
                      whileHover={isSecondInningEnded ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() => openEditScoreModal(innIdx)}
                      className="w-[44px] h-[38px] sm:w-[46px] sm:h-[40px] rounded-[9px] desk-key-orange disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-4 h-4 fill-current" aria-hidden="true" />
                    </motion.button>

                    {/* Undo Last Ball (Orange) */}
                    <motion.button
                      type="button"
                      title="Undo Last Ball"
                      aria-label="Undo Last Ball"
                      disabled={!canUndoBall}
                      aria-disabled={!canUndoBall ? 'true' : undefined}
                      whileHover={!canUndoBall ? undefined : { scale: 1.05, y: -1 }}
                      whileTap={!canUndoBall ? undefined : { scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={handleUndo}
                      className="w-[44px] h-[38px] sm:w-[46px] sm:h-[40px] rounded-[9px] desk-key-orange disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
                    </motion.button>

                    {/* Mobile-only Quick Overlay Sheet button (on desktop all overlay controls are shown right below!) */}
                    <motion.button
                      type="button"
                      title="Open Quick Overlay Controls"
                      aria-label="Open Quick Overlay Controls"
                      whileTap={{ scale: 0.94 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      onClick={() => setQuickOverlaySheetOpen(true)}
                      className="lg:hidden h-[38px] px-3.5 rounded-[9px] desk-key-teal font-display font-extrabold text-xs tracking-wide whitespace-nowrap cursor-pointer"
                    >
                      overlay
                    </motion.button>
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: NO BALL === */}
              {keypadPanel === 'NB' && (
                <motion.div
                  key="keypad-nb"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('main')}
                      aria-label="Close No Ball panel"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">No Ball</h4>
                  </div>

                  {/* Row 1: NB, NB +1 .. NB +5 */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                    {[0, 1, 2, 3, 4, 5].map((r) => (
                      <motion.button
                        key={`nb-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.04, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.94 }}
                        onClick={() => {
                          recordDelivery(
                            {
                              runsOffBat: r,
                              extraType: 'NB',
                              extraRuns: 1,
                              isBoundary4: r === 4,
                              isBoundary6: false,
                            },
                            r === 0 ? 'No Ball' : `No Ball +${r}`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[10px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-sm sm:text-base"
                      >
                        {r === 0 ? 'NB' : `NB +${r}`}
                      </motion.button>
                    ))}
                  </div>

                  {/* Row 2: NB +6, Leg Byes, Bye */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      whileHover={isScoringLocked ? undefined : { scale: 1.04, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.94 }}
                      onClick={() => {
                        recordDelivery(
                          {
                            runsOffBat: 6,
                            extraType: 'NB',
                            extraRuns: 1,
                            isBoundary6: true,
                          },
                          'No Ball +6'
                        );
                        setKeypadPanel('main');
                      }}
                      className="h-12 rounded-[10px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-sm sm:text-base"
                    >
                      NB +6
                    </motion.button>

                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                      onClick={() => setKeypadPanel('NB_LB')}
                      className="sm:col-span-2 h-12 rounded-[10px] wo-btn-primary disabled:opacity-45 text-white font-display font-bold text-sm sm:text-base"
                    >
                      Leg Byes
                    </motion.button>

                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                      onClick={() => setKeypadPanel('NB_BYE')}
                      className="sm:col-span-2 h-12 rounded-[10px] wo-btn-primary disabled:opacity-45 text-white font-display font-bold text-sm sm:text-base"
                    >
                      Bye
                    </motion.button>
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: NO BALL + LEG BYES / BYES === */}
              {(keypadPanel === 'NB_LB' || keypadPanel === 'NB_BYE') && (
                <motion.div
                  key={`keypad-${keypadPanel}`}
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('NB')}
                      aria-label="Back to No Ball"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">
                      {keypadPanel === 'NB_LB' ? 'No Ball + Leg Byes' : 'No Ball + Byes'}
                    </h4>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                    {[1, 2, 3, 4, 5, 6].map((r) => (
                      <motion.button
                        key={`nb-extra-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.04, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.94 }}
                        onClick={() => {
                          const tag = keypadPanel === 'NB_LB' ? 'LB' : 'B';
                          recordDelivery(
                            {
                              runsOffBat: 0,
                              extraType: 'NB',
                              extraRuns: 1 + r,
                            },
                            `No Ball + ${r} ${tag}`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[10px] wo-btn-primary disabled:opacity-45 text-white font-display font-bold text-sm sm:text-base"
                      >
                        {keypadPanel === 'NB_LB' ? `NB +${r} LB` : `NB +${r} B`}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: WIDE === */}
              {keypadPanel === 'WD' && (
                <motion.div
                  key="keypad-wd"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('main')}
                      aria-label="Close Wide panel"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">Wide</h4>
                  </div>

                  {/* Row 1: Wd, Wd +1, Wd +2, Wd +3 */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[0, 1, 2, 3].map((r) => (
                      <motion.button
                        key={`wd-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            { runsOffBat: 0, extraType: 'WD', extraRuns: 1 + r },
                            r === 0 ? 'Wide' : `Wide +${r}`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-base"
                      >
                        {r === 0 ? 'Wd' : `Wd +${r}`}
                      </motion.button>
                    ))}
                  </div>

                  {/* Row 2 (Centered): Wd +4, Wd +5, Wd +6 */}
                  <div className="grid grid-cols-3 gap-3 max-w-[76%] mx-auto">
                    {[4, 5, 6].map((r) => (
                      <motion.button
                        key={`wd-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            { runsOffBat: 0, extraType: 'WD', extraRuns: 1 + r },
                            `Wide +${r}`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-base"
                      >
                        {`Wd +${r}`}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: BYES === */}
              {keypadPanel === 'BYE' && (
                <motion.div
                  key="keypad-bye"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('main')}
                      aria-label="Close Byes panel"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">Byes</h4>
                  </div>

                  {/* Row 1: 1 B, 2 B, 3 B, 4 B */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[1, 2, 3, 4].map((r) => (
                      <motion.button
                        key={`bye-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            { runsOffBat: 0, extraType: 'BYE', extraRuns: r },
                            `${r} Bye${r > 1 ? 's' : ''}`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-base"
                      >
                        {`${r} B`}
                      </motion.button>
                    ))}
                  </div>

                  {/* Row 2 (Centered): 5 B, 6 B, 7 B */}
                  <div className="grid grid-cols-3 gap-3 max-w-[76%] mx-auto">
                    {[5, 6, 7].map((r) => (
                      <motion.button
                        key={`bye-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            { runsOffBat: 0, extraType: 'BYE', extraRuns: r },
                            `${r} Byes`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-base"
                      >
                        {`${r} B`}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: LEG BYES === */}
              {keypadPanel === 'LB' && (
                <motion.div
                  key="keypad-lb"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('main')}
                      aria-label="Close Leg Byes panel"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">Leg Byes</h4>
                  </div>

                  {/* Row 1: 1 LB, 2 LB, 3 LB, 4 LB */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[1, 2, 3, 4].map((r) => (
                      <motion.button
                        key={`lb-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            { runsOffBat: 0, extraType: 'LB', extraRuns: r },
                            `${r} Leg Bye${r > 1 ? 's' : ''}`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-base"
                      >
                        {`${r} LB`}
                      </motion.button>
                    ))}
                  </div>

                  {/* Row 2 (Centered): 5 LB, 6 LB, 7 LB */}
                  <div className="grid grid-cols-3 gap-3 max-w-[76%] mx-auto">
                    {[5, 6, 7].map((r) => (
                      <motion.button
                        key={`lb-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            { runsOffBat: 0, extraType: 'LB', extraRuns: r },
                            `${r} Leg Byes`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-trans-btn disabled:opacity-45 font-display font-extrabold text-base"
                      >
                        {`${r} LB`}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: DECLARED RUNS (DCL) === */}
              {keypadPanel === 'DCL' && (
                <motion.div
                  key="keypad-dcl"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('main')}
                      aria-label="Close Declared panel"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">Declared</h4>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[0, 1, 2, 3].map((r) => (
                      <motion.button
                        key={`dcl-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            { runsOffBat: r, extraType: 'none', isDcl: true },
                            `Declared ${r} run(s)`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-btn-primary disabled:opacity-45 text-white font-display font-black text-base"
                      >
                        {`${r} D`}
                      </motion.button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-3 max-w-[76%] mx-auto">
                    {[4, 5, 6].map((r) => (
                      <motion.button
                        key={`dcl-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                        onClick={() => {
                          recordDelivery(
                            {
                              runsOffBat: r,
                              extraType: 'none',
                              isDcl: true,
                              isBoundary4: false,
                              isBoundary6: false,
                            },
                            `Declared ${r} runs`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[12px] wo-btn-primary disabled:opacity-45 text-white font-display font-black text-base"
                      >
                        {`${r} D`}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: MORE === */}
              {keypadPanel === 'MORE' && (
                <motion.div
                  key="keypad-more"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('main')}
                      aria-label="Close More panel"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">More</h4>
                  </div>

                  {/* Row 1: Complete, Change Target, Change Over, Penalty */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      whileHover={isSecondInningEnded ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.95 }}
                      onClick={handleCompleteInningsOrMatch}
                      className="h-12 rounded-[10px] wo-btn-secondary disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-sm sm:text-base"
                    >
                      {innIdx === 0 ? 'End 1st Inning' : 'Complete Match'}
                    </motion.button>

                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      whileHover={isSecondInningEnded ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.95 }}
                      onClick={() => {
                        if (isSecondInningEnded) return;
                        setQuickTargetValue(
                          String(
                            match.innings[1].target !== null
                              ? match.innings[1].target
                              : match.innings[0].runs + 1
                          )
                        );
                        setChangeTargetModalOpen(true);
                      }}
                      className="h-12 rounded-[10px] wo-btn-secondary disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-sm sm:text-base"
                    >
                      Change Target
                    </motion.button>

                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      whileHover={isSecondInningEnded ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.95 }}
                      onClick={() => {
                        if (isSecondInningEnded) return;
                        setQuickOverValue(String(activeInn.maxOvers || match.oversPerInnings));
                        setChangeOverModalOpen(true);
                      }}
                      className="h-12 rounded-[10px] wo-btn-secondary disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-sm sm:text-base"
                    >
                      Change Over
                    </motion.button>

                    <motion.button
                      type="button"
                      disabled={isScoringLocked}
                      aria-disabled={isScoringLocked ? 'true' : undefined}
                      whileHover={isScoringLocked ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isScoringLocked ? undefined : { scale: 0.95 }}
                      onClick={() => {
                        if (isScoringLocked) return;
                        setKeypadPanel('PENALTY');
                      }}
                      className="h-12 rounded-[10px] wo-btn-secondary disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-sm sm:text-base"
                    >
                      Penalty
                    </motion.button>
                  </div>

                  {/* Row 2: Setting, Walk Over, Direct Complete Match */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      whileHover={isSecondInningEnded ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.95 }}
                      onClick={() => {
                        if (isSecondInningEnded) return;
                        setMatchSettingModalOpen(true);
                      }}
                      className="h-12 rounded-[10px] wo-btn-secondary disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed font-display font-bold text-sm sm:text-base"
                    >
                      Setting
                    </motion.button>

                    <motion.button
                      type="button"
                      disabled={isSecondInningEnded}
                      aria-disabled={isSecondInningEnded ? 'true' : undefined}
                      whileHover={isSecondInningEnded ? undefined : { scale: 1.03, y: -1 }}
                      whileTap={isSecondInningEnded ? undefined : { scale: 0.95 }}
                      onClick={() => {
                        if (isSecondInningEnded) return;
                        setWalkOverWinnerId(match.team1Id);
                        setWalkOverModalOpen(true);
                      }}
                      className="h-12 rounded-[10px] bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed shadow-sm text-white font-display font-bold text-sm sm:text-base transition-colors"
                    >
                      Walk Over
                    </motion.button>

                    {innIdx === 0 && (
                      <motion.button
                        type="button"
                        disabled={isSecondInningEnded}
                        aria-disabled={isSecondInningEnded ? 'true' : undefined}
                        whileHover={isSecondInningEnded ? undefined : { scale: 1.03, y: -1 }}
                        whileTap={isSecondInningEnded ? undefined : { scale: 0.95 }}
                        onClick={handleForceCompleteMatch}
                        className="h-12 rounded-[10px] bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-45 disabled:pointer-events-none disabled:cursor-not-allowed shadow-sm text-white font-display font-bold text-sm sm:text-base transition-colors"
                      >
                        Complete Match
                      </motion.button>
                    )}
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: PENALTY RUNS === */}
              {keypadPanel === 'PENALTY' && (
                <motion.div
                  key="keypad-penalty"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('MORE')}
                      aria-label="Back to More"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">
                      Penalty Runs
                    </h4>
                  </div>

                  <div className="grid grid-cols-5 gap-3">
                    {[1, 2, 3, 4, 5].map((r) => (
                      <motion.button
                        key={`pen-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.04, y: -1 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.94 }}
                        onClick={() => {
                          recordDelivery(
                            { extraType: 'PENALTY', extraRuns: r },
                            `Penalty +${r} Runs`
                          );
                          setKeypadPanel('main');
                        }}
                        className="h-12 rounded-[10px] wo-btn-secondary disabled:opacity-45 font-display font-bold text-base"
                      >
                        +{r}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* === INLINE PANEL: MORE RUNS (7, 8, 9, 10, 11, 12, 13) === */}
              {keypadPanel === 'MORE_RUNS' && (
                <motion.div
                  key="keypad-more-runs"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="space-y-3.5"
                >
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setKeypadPanel('main')}
                      aria-label="Close More Runs panel"
                      className="p-1.5 rounded-lg wo-btn-secondary text-[#FF8C00]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    <h4 className="font-display font-black text-xl text-[#E87500]">More Runs</h4>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {[7, 8, 9, 10, 11, 12, 13].map((r) => (
                      <motion.button
                        key={`more-run-${r}`}
                        type="button"
                        disabled={isScoringLocked}
                        whileHover={isScoringLocked ? undefined : { scale: 1.06, y: -2 }}
                        whileTap={isScoringLocked ? undefined : { scale: 0.92 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        onClick={() => {
                          recordDelivery({ runsOffBat: r }, `+${r} Runs`);
                          setKeypadPanel('main');
                        }}
                        className="w-[54px] h-[48px] sm:w-[58px] sm:h-[50px] rounded-[12px] wo-btn-secondary disabled:opacity-45 font-display font-bold text-base"
                      >
                        {r}
                      </motion.button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          </div>

          {/* Desktop Inline Quick Overlay Controls (2-column fieldset boxes matching screenshot) */}
          {(() => {
            const ov = state.overlay;
            const bottomModes: BottomScoreMode[] = [
              'EMPTY',
              'Score',
              'Bottom Need',
              'Last 15 Balls',
              'Toss',
              'Need',
              'Versus',
              'Versus With Logo',
              'Current Partnership',
              'Result',
              'Projected Score',
              'Mini Curr. Partnership',
              'Mini Match Comparison',
              'Mini Player Position',
              'Last Wicket',
              'Last Bowler',
              "6's",
              "4's",
              'Tournament Name',
            ];
            const matchStatsModes: MatchStatsMode[] = [
              'Batting card',
              'Mini Batting card',
              'Bowling card',
              'Mini Bowling card',
              '1st inn Batting card',
              '1st inn Bowling card',
              '1st Inn Wagonwheel',
              '2nd Inn Wagonwheel',
              'Player Position',
              'Batting Playing XI',
              'Bowling Playing XI',
              'Both Playing XI',
              'Match Summary',
              'Match Comparison',
            ];
            const highlightModes: HighlightMode[] = [
              '1st inning',
              '2nd inning',
              '1st inn FOW',
              '2nd inn FOW',
              'CR Partnership',
            ];

            const handleSelectBottomMode = (mode: BottomScoreMode) => {
              updateState((prev) => ({
                ...prev,
                activeMatchId: match.id,
                overlay: {
                  ...prev.overlay,
                  bottomScoreMode: mode,
                  mainCard: { kind: 'NONE' },
                  activeTransition: null,
                },
              }));
              onToast(mode === 'EMPTY' ? 'Overlay cleared (EMPTY).' : `Bottom Score: ${mode}`);
            };

            const handleToggleMatchStat = (mode: MatchStatsMode) => {
              const isSame = ov.mainCard.kind === 'MATCH_STATS' && ov.mainCard.mode === mode;
              updateState((prev) => ({
                ...prev,
                activeMatchId: match.id,
                overlay: {
                  ...prev.overlay,
                  bottomScoreMode: 'EMPTY',
                  activeTransition: null,
                  mainCard: isSame ? { kind: 'NONE' } : { kind: 'MATCH_STATS', mode },
                },
              }));
              onToast(isSame ? `${mode} hidden from overlay.` : `${mode} live on overlay.`);
            };

            const handleToggleHighlight = (mode: HighlightMode) => {
              const isSame = ov.mainCard.kind === 'HIGHLIGHTS' && ov.mainCard.mode === mode;
              updateState((prev) => ({
                ...prev,
                activeMatchId: match.id,
                overlay: {
                  ...prev.overlay,
                  bottomScoreMode: 'EMPTY',
                  activeTransition: null,
                  mainCard: isSame ? { kind: 'NONE' } : { kind: 'HIGHLIGHTS', mode },
                },
              }));
              onToast(isSame ? `${mode} hidden from overlay.` : `Highlight: ${mode} live on overlay.`);
            };

            const handleTogglePom = () => {
              const pomId =
                match.playerOfMatchId ||
                ov.selectedPomPlayerId ||
                activeInn.strikerId ||
                allMatchPlayers[0]?.player?.id ||
                '';
              if (!pomId) {
                onToast('No player available for Player of the Match.');
                return;
              }
              const isSame = ov.mainCard.kind === 'PLAYER_OF_MATCH';
              updateState((prev) => ({
                ...prev,
                activeMatchId: match.id,
                overlay: {
                  ...prev.overlay,
                  selectedPomPlayerId: pomId,
                  bottomScoreMode: 'EMPTY',
                  activeTransition: null,
                  mainCard: isSame
                    ? { kind: 'NONE' }
                    : { kind: 'PLAYER_OF_MATCH', playerId: pomId, display: 'Stats' },
                },
              }));
              onToast(isSame ? 'Player Of The Match hidden.' : 'Player Of The Match live on overlay.');
            };

            const triggerBatsmanStats = (mode: BatsmanStatsMode, playerId?: string) => {
              const pid =
                playerId ||
                desktopBatsmanId ||
                activeInn.strikerId ||
                battingTeam?.players[0]?.id ||
                '';
              if (!pid) {
                onToast('Select a batsman first.');
                return;
              }
              const isSame =
                ov.mainCard.kind === 'BATSMAN_STATS' &&
                ov.mainCard.mode === mode &&
                ov.mainCard.playerId === pid;
              updateState((prev) => ({
                ...prev,
                activeMatchId: match.id,
                overlay: {
                  ...prev.overlay,
                  selectedBatsmanId: pid,
                  bottomScoreMode: 'EMPTY',
                  activeTransition: null,
                  mainCard: isSame ? { kind: 'NONE' } : { kind: 'BATSMAN_STATS', mode, playerId: pid },
                },
              }));
              onToast(isSame ? 'Batsman Stats hidden.' : `Batsman Stats (${mode}) live.`);
            };

            const triggerBowlerStats = (mode: BowlerStatsMode, playerId?: string) => {
              const pid =
                playerId ||
                desktopBowlerId ||
                activeInn.bowlerId ||
                bowlingTeam?.players[0]?.id ||
                '';
              if (!pid) {
                onToast('Select a bowler first.');
                return;
              }
              const isSame =
                ov.mainCard.kind === 'BOWLER_STATS' &&
                ov.mainCard.mode === mode &&
                ov.mainCard.playerId === pid;
              updateState((prev) => ({
                ...prev,
                activeMatchId: match.id,
                overlay: {
                  ...prev.overlay,
                  selectedBowlerId: pid,
                  bottomScoreMode: 'EMPTY',
                  activeTransition: null,
                  mainCard: isSame ? { kind: 'NONE' } : { kind: 'BOWLER_STATS', mode, playerId: pid },
                },
              }));
              onToast(isSame ? 'Bowler Stats hidden.' : `Bowler Stats (${mode}) live.`);
            };

            const activeBatPid =
              desktopBatsmanId || activeInn.strikerId || battingTeam?.players[0]?.id || '';
            const activeBowlPid =
              desktopBowlerId || activeInn.bowlerId || bowlingTeam?.players[0]?.id || '';

            const tealBtn = (active: boolean) =>
              `px-2.5 py-1 rounded-[5px] text-[11px] font-bold leading-tight whitespace-nowrap cursor-pointer transition-all ${
                active ? 'desk-key-teal-active' : 'desk-key-teal'
              }`;

            return (
              <div className="hidden lg:grid lg:grid-cols-2 lg:gap-4 pt-2 items-start">
                {/* Left Column: Bottom Score + Highlights */}
                <div className="space-y-4">
                  <div className="desk-panel-card rounded-[2px] p-2.5">
                    <div className="relative border border-slate-300 px-3 pt-4 pb-3">
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-white px-3 text-sm font-bold text-slate-900 whitespace-nowrap">
                        Bottom Score
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {bottomModes.map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => handleSelectBottomMode(mode)}
                            className={tealBtn(
                              ov.bottomScoreMode === mode && ov.mainCard.kind === 'NONE'
                            )}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="desk-panel-card rounded-[2px] p-2.5">
                    <div className="relative border border-slate-300 px-3 pt-4 pb-3">
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-white px-3 text-sm font-bold text-slate-900 whitespace-nowrap">
                        Highlights
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {highlightModes.map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => handleToggleHighlight(mode)}
                            className={tealBtn(
                              ov.mainCard.kind === 'HIGHLIGHTS' && ov.mainCard.mode === mode
                            )}
                          >
                            {mode}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={handleTogglePom}
                          className={tealBtn(ov.mainCard.kind === 'PLAYER_OF_MATCH')}
                        >
                          Player Of The Match
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Match Stats + Stats */}
                <div className="space-y-4">
                  <div className="desk-panel-card rounded-[2px] p-2.5">
                    <div className="relative border border-slate-300 px-3 pt-4 pb-3">
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-white px-3 text-sm font-bold text-slate-900 whitespace-nowrap">
                        Match Stats
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {matchStatsModes.map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => handleToggleMatchStat(mode)}
                            className={tealBtn(
                              ov.mainCard.kind === 'MATCH_STATS' && ov.mainCard.mode === mode
                            )}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="desk-panel-card rounded-[2px] p-2.5">
                    <div className="relative border border-slate-300 px-3 pt-4 pb-3 space-y-2.5">
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-white px-3 text-sm font-bold text-slate-900 whitespace-nowrap">
                        Stats
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDesktopStatsDrawer((prev) =>
                              prev === 'batsman' ? 'none' : 'batsman'
                            );
                            triggerBatsmanStats('batsman', activeBatPid);
                          }}
                          className={tealBtn(
                            desktopStatsDrawer === 'batsman' ||
                              ov.mainCard.kind === 'BATSMAN_STATS'
                          )}
                        >
                          Batsman Stats
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDesktopStatsDrawer((prev) =>
                              prev === 'bowler' ? 'none' : 'bowler'
                            );
                            triggerBowlerStats('bowler', activeBowlPid);
                          }}
                          className={tealBtn(
                            desktopStatsDrawer === 'bowler' ||
                              ov.mainCard.kind === 'BOWLER_STATS'
                          )}
                        >
                          Bowler Stats
                        </button>
                      </div>

                      {desktopStatsDrawer === 'batsman' && (
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          <select
                            value={activeBatPid}
                            onChange={(e) => setDesktopBatsmanId(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-900 bg-white"
                          >
                            {(battingTeam?.players ?? []).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.id === activeInn.strikerId ? ' (Striker)' : ''}
                                {p.id === activeInn.nonStrikerId ? ' (Non-Striker)' : ''}
                              </option>
                            ))}
                          </select>
                          <div className="flex flex-wrap gap-1.5">
                            {BATSMAN_STATS_MODES.map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => triggerBatsmanStats(m, activeBatPid)}
                                className={tealBtn(
                                  ov.mainCard.kind === 'BATSMAN_STATS' &&
                                    ov.mainCard.mode === m &&
                                    ov.mainCard.playerId === activeBatPid
                                )}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {desktopStatsDrawer === 'bowler' && (
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          <select
                            value={activeBowlPid}
                            onChange={(e) => setDesktopBowlerId(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-900 bg-white"
                          >
                            {(bowlingTeam?.players ?? []).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.id === activeInn.bowlerId ? ' (Current Bowler)' : ''}
                              </option>
                            ))}
                          </select>
                          <div className="flex flex-wrap gap-1.5">
                            {BOWLER_STATS_MODES.map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => triggerBowlerStats(m, activeBowlPid)}
                                className={tealBtn(
                                  ov.mainCard.kind === 'BOWLER_STATS' &&
                                    ov.mainCard.mode === m &&
                                    ov.mainCard.playerId === activeBowlPid
                                )}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </motion.div>
      )}

      {/* ================= TAB 2: SCORECARD ================= */}
      {activeTab === 'scorecard' && (
        <div className="space-y-4">
          {/* Innings Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {([0, 1] as const).map((idx) => {
              const t = idx === 0 ? inn1Team : inn2Team;
              const inn = match.innings[idx];
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setScorecardInningsTab(idx)}
                  className={`px-4 py-2 rounded-lg text-xs font-bold border transition-colors ${
                    scorecardInningsTab === idx
                      ? 'wo-btn-active'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50'
                  }`}
                >
                  {idx === 0 ? '1st Innings' : '2nd Innings'} · {t?.shortName || `Team ${idx + 1}`}{' '}
                  ({inn.runs}/{inn.wickets}, {formatOvers(inn.legalBalls)})
                </button>
              );
            })}
          </div>

          {/* Batting Scorecard */}
          <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display font-bold text-sm text-slate-900">
                {scorecardBatTeam?.name || 'Batting Team'} — Batting
              </h3>
              <span className="text-xs font-bold text-[#FF8C00] tabular-nums">
                {scorecardInn.runs}/{scorecardInn.wickets} ({formatOvers(scorecardInn.legalBalls)}{' '}
                ov) · RR {calcRunRate(scorecardInn.runs, scorecardInn.legalBalls)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Batter</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">R</th>
                    <th className="px-3 py-2.5 text-right">B</th>
                    <th className="px-3 py-2.5 text-right">4s</th>
                    <th className="px-3 py-2.5 text-right">6s</th>
                    <th className="px-4 py-2.5 text-right">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scorecardBatRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                        No batting entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    scorecardBatRows.map((row) => (
                      <tr key={row.playerId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          <span className="inline-flex items-center gap-1.5">
                            {row.isStriker && (
                              <span
                                className="inline-flex items-center justify-center w-5 h-5 rounded bg-[#FFF3E0] text-[#E87500] border border-[#FF8C00]/30 shrink-0"
                                title="On Strike"
                              >
                                <CricketBatIcon className="w-3.5 h-3.5" />
                              </span>
                            )}
                            <span>{row.playerName}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-500">
                          {row.dismissalText}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                          {row.runs}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">
                          {row.balls}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">
                          {row.fours}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700 tabular-nums">
                          {row.sixes}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                          {row.sr}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-slate-700">Extras: </span>
                <span className="font-bold text-slate-900">{totalExtras}</span>
                <span className="text-slate-500 ml-1">
                  (WD {scorecardInn.extras.wd}, NB {scorecardInn.extras.nb}, LB{' '}
                  {scorecardInn.extras.lb}, B {scorecardInn.extras.bye}, P{' '}
                  {scorecardInn.extras.penalty})
                </span>
              </div>
              <div className="font-bold text-slate-900">
                Total: {scorecardInn.runs}/{scorecardInn.wickets} ({formatOvers(scorecardInn.legalBalls)}{' '}
                Overs)
              </div>
            </div>
          </div>

          {/* Bowling Scorecard */}
          <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
              <h3 className="font-display font-bold text-sm text-slate-900">
                {scorecardBowlTeam?.name || 'Bowling Team'} — Bowling
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Bowler</th>
                    <th className="px-3 py-2.5 text-right">O</th>
                    <th className="px-3 py-2.5 text-right">M</th>
                    <th className="px-3 py-2.5 text-right">R</th>
                    <th className="px-3 py-2.5 text-right">W</th>
                    <th className="px-3 py-2.5 text-right">WD</th>
                    <th className="px-3 py-2.5 text-right">NB</th>
                    <th className="px-4 py-2.5 text-right">Eco</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scorecardBowlRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                        No bowling figures recorded yet.
                      </td>
                    </tr>
                  ) : (
                    scorecardBowlRows.map((row) => (
                      <tr key={row.playerId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {row.playerName}
                          {row.isCurrentBowler ? ' *' : ''}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{row.overs}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{row.maidens}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{row.runs}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-red-600 tabular-nums">
                          {row.wickets}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">
                          {row.wides}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">
                          {row.noBalls}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-[#FF8C00] tabular-nums">
                          {row.economy}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fall of Wickets + Partnerships */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-4 space-y-3">
              <h3 className="font-display font-bold text-sm text-slate-900">
                Fall of Wickets
              </h3>
              {(!Array.isArray(scorecardInn.fallOfWickets) || scorecardInn.fallOfWickets.length === 0) ? (
                <p className="text-xs text-slate-400">No wickets fallen in this innings.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(Array.isArray(scorecardInn.fallOfWickets) ? scorecardInn.fallOfWickets : []).map((fow) => (
                    <span
                      key={fow.wicketNumber}
                      className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900"
                    >
                      <strong className="font-bold">
                        {fow.scoreAtFall}-{fow.wicketNumber}
                      </strong>{' '}
                      ({fow.playerName}, {fow.oversAtFall} ov)
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-4 space-y-3">
              <h3 className="font-display font-bold text-sm text-slate-900">
                Partnerships
              </h3>
              {scorecardPartnerships.length === 0 ? (
                <p className="text-xs text-slate-400">No partnerships recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {scorecardPartnerships.map((p) => (
                    <div
                      key={p.wicketNumber}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-xs"
                    >
                      <span className="font-semibold text-slate-800 truncate">
                        Wkt {p.wicketNumber}: {p.batter1Name} &amp; {p.batter2Name}
                        {p.isActive ? ' (Active)' : ''}
                      </span>
                      <span className="font-bold text-[#FF8C00] shrink-0 tabular-nums">
                        {p.runs} runs ({p.balls}b)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: CLEAN OVERS LIST ================= */}
      {activeTab === 'overs' && (() => {
        const selectedOverInn = match.innings[oversInningsTab];
        const selectedOverBowlTeam = teamMap.get(selectedOverInn.bowlingTeamId);
        const selectedOversList = computeOversBreakdown(selectedOverInn);

        return (
          <div className="space-y-3">
            {/* Two-Column Innings Toggle Bar: 1ST INNING OVERS | 2ND INNING OVERS */}
            <div className="grid grid-cols-2 w-full overflow-hidden rounded-sm">
              {([0, 1] as const).map((idx) => {
                const isActive = oversInningsTab === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setOversInningsTab(idx)}
                    className="py-2.5 px-3 text-center text-xs sm:text-sm font-extrabold uppercase tracking-wide transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isActive ? '#4B4B4B' : '#141414',
                      color: isActive ? '#F87171' : '#FFFFFF',
                    }}
                  >
                    {idx === 0 ? '1ST INNING OVERS' : '2ND INNING OVERS'}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
                Overs
              </h3>

              {selectedOversList.length === 0 ? (
                <div className="border border-slate-300 bg-white px-4 py-8 text-center text-xs sm:text-sm text-slate-600">
                  No overs bowled yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedOversList.map((ov) => {
                    const bowlerObj = (Array.isArray(selectedOverBowlTeam?.players)
                      ? selectedOverBowlTeam.players
                      : []
                    ).find((p) => p.id === ov.bowlerId);
                    const bowlerName = (bowlerObj?.name || 'BOWLER').toUpperCase();

                    return (
                      <div
                        key={ov.overNumber}
                        className="border border-slate-300 bg-white overflow-hidden"
                      >
                        {/* Light Gray Header Strip: "{over}. {BOWLER}  {wickets}-{runs}" + refresh icon */}
                        <div
                          className="px-3 py-1.5 flex items-center justify-between gap-2"
                          style={{ backgroundColor: '#E5E7EB', color: '#0F172A' }}
                        >
                          <div className="flex items-center gap-3 min-w-0 text-xs sm:text-sm font-bold tabular-nums">
                            <span className="truncate">
                              {ov.overNumber}. {bowlerName}
                            </span>
                            <span className="shrink-0">
                              {ov.wicketsInOver}-{ov.runsInOver}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onSyncNow?.();
                              onToast(`Over ${ov.overNumber} refreshed.`);
                            }}
                            title="Refresh Over"
                            aria-label={`Refresh Over ${ov.overNumber}`}
                            className="p-0.5 rounded hover:bg-black/10 transition-colors shrink-0 cursor-pointer"
                            style={{ color: '#0F172A' }}
                          >
                            <RefreshCw className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                          </button>
                        </div>

                        {/* Ball-by-Ball Row */}
                        <div className="px-3 py-2 flex flex-wrap items-center gap-1.5 bg-white">
                          {(Array.isArray(ov?.balls) ? ov.balls : []).map((ball) => {
                            const rawLabel = getBallPillLabel(ball).trim().toUpperCase();
                            const isWicket = Boolean(ball.isWicket) || rawLabel === 'W';
                            const isRunOutWithRuns =
                              Boolean(ball.isWicket) &&
                              ball.wicketType === 'Run Out' &&
                              (ball.runsOffBat > 0 || ball.extraRuns > 0);
                            const chipText = isRunOutWithRuns
                              ? `${ball.runsOffBat || ball.extraRuns}R`
                              : rawLabel;
                            const isExtra =
                              !isWicket &&
                              (Boolean(ball.extraType && ball.extraType !== 'none') ||
                                rawLabel.includes('WD') ||
                                rawLabel.includes('NB') ||
                                rawLabel.includes('LB') ||
                                /^\d*B$/i.test(rawLabel));

                            const chipBg = isWicket
                              ? '#DC2626'
                              : isExtra
                                ? '#FFFFFF'
                                : '#1E245C';
                            const chipColor = isExtra ? '#0F172A' : '#FFFFFF';
                            const chipBorder = isWicket
                              ? '#B91C1C'
                              : isExtra
                                ? '#0F172A'
                                : '#1E245C';

                            return (
                              <span
                                key={ball.id}
                                className="inline-flex items-center justify-center rounded-full font-extrabold tabular-nums leading-none shrink-0"
                                style={{
                                  minWidth: 26,
                                  height: 26,
                                  padding: chipText.length > 2 ? '0 5px' : '0 2px',
                                  fontSize: chipText.length >= 3 ? 9.5 : 11,
                                  backgroundColor: chipBg,
                                  color: chipColor,
                                  border: `1.5px solid ${chipBorder}`,
                                }}
                              >
                                {chipText}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL: WICKET / OUT (EXACT 4-ROW DIRECT RED BUTTONS) ================= */}
      <AnimatePresence>
        {wicketModalOpen && (
          <motion.div
            key="wicket-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
            aria-label="Wicket"
            onClick={() => {
              setWicketModalOpen(false);
              setWicketStep('types');
            }}
          >
            <motion.div
              key="wicket-modal-card"
              initial={{ opacity: 0, scale: 0.92, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 380, damping: 26 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            >
              {/* Clean White Header: × on left + Wicket title */}
              <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (wicketStep === 'runout') {
                      setWicketStep('types');
                    } else {
                      setWicketModalOpen(false);
                    }
                  }}
                  aria-label={wicketStep === 'runout' ? 'Back to wicket types' : 'Close wicket popup'}
                  className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
                <h3 className="font-display font-bold text-lg sm:text-xl text-slate-950 tracking-tight">
                  {wicketStep === 'runout' ? 'Run Out' : 'Wicket'}
                </h3>
              </div>

              {wicketStep === 'types' ? (
                <div className="px-4 sm:px-5 pb-5 pt-1">
                  <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
                    {(
                      [
                        { label: 'Bowled', span: 'col-span-1' },
                        { label: 'Caught', span: 'col-span-1' },
                        { label: 'C & B', span: 'col-span-1' },
                        { label: 'LBW', span: 'col-span-1' },
                        { label: 'Run Out', span: 'col-span-1' },
                        { label: 'Stumped', span: 'col-span-1' },
                        { label: 'Hit Wicket', span: 'col-span-1' },
                        { label: 'Retired Hurt', span: 'col-span-1' },
                        { label: 'Time Out', span: 'col-span-1' },
                        { label: 'Retired Out', span: 'col-span-1' },
                        { label: 'Obstructing the Field', span: 'col-span-2' },
                        { label: 'Mankad Runout', span: 'col-span-2' },
                        { label: 'Hit Ball Twice', span: 'col-span-2' },
                      ] as Array<{ label: WicketType; span: string }>
                    ).map((item) => (
                      <motion.button
                        key={item.label}
                        type="button"
                        whileHover={{ scale: 1.03, y: -1.5 }}
                        whileTap={{ scale: 0.94 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        onClick={() => handleDirectWicketTap(item.label)}
                        className={`${item.span} min-h-[46px] sm:min-h-[50px] px-2 sm:px-3 py-2.5 rounded-xl bg-[#F44336] hover:bg-[#E53935] text-white font-semibold text-xs sm:text-[15px] text-center leading-tight shadow-[0_3px_10px_rgba(244,67,54,0.35)] flex items-center justify-center`}
                      >
                        {item.label}
                      </motion.button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="px-4 sm:px-5 pb-5 pt-1 space-y-4">
                  {/* Direct Dismissed Batter Buttons for Run Out */}
                  <div>
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                      Who is Run Out?
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {activeInn.strikerId && (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setWicketDismissedId(activeInn.strikerId)}
                          className={`px-3.5 py-3 rounded-xl border text-left transition-colors ${
                            wicketDismissedId === activeInn.strikerId
                              ? 'bg-[#F44336] text-white border-[#D32F2F] shadow-[0_3px_10px_rgba(244,67,54,0.35)]'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-red-50'
                          }`}
                        >
                          <span
                            className={`block text-[10px] font-bold uppercase ${
                              wicketDismissedId === activeInn.strikerId
                                ? 'text-red-100'
                                : 'text-slate-500'
                            }`}
                          >
                            Striker *
                          </span>
                          <span className="block text-sm font-bold truncate">
                            {strikerStats?.playerName || 'Striker'}
                          </span>
                        </motion.button>
                      )}
                      {activeInn.nonStrikerId && (
                        <motion.button
                          type="button"
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setWicketDismissedId(activeInn.nonStrikerId)}
                          className={`px-3.5 py-3 rounded-xl border text-left transition-colors ${
                            wicketDismissedId === activeInn.nonStrikerId
                              ? 'bg-[#F44336] text-white border-[#D32F2F] shadow-[0_3px_10px_rgba(244,67,54,0.35)]'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-red-50'
                          }`}
                        >
                          <span
                            className={`block text-[10px] font-bold uppercase ${
                              wicketDismissedId === activeInn.nonStrikerId
                                ? 'text-red-100'
                                : 'text-slate-500'
                            }`}
                          >
                            Non-Striker
                          </span>
                          <span className="block text-sm font-bold truncate">
                            {nonStrikerStats?.playerName || 'Non-Striker'}
                          </span>
                        </motion.button>
                      )}
                    </div>
                  </div>

                  {/* Ball Type Selector (Normal / Wide / No Ball) */}
                  <div>
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                      Delivery Type (Normal / Wide / No Ball)
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'none', label: 'Normal Ball' },
                          { id: 'WD', label: 'Wide (WD)' },
                          { id: 'NB', label: 'No Ball (NB)' },
                        ] as const
                      ).map((opt) => (
                        <motion.button
                          key={opt.id}
                          type="button"
                          whileHover={{ scale: 1.03 }}
                          whileTap={{ scale: 0.94 }}
                          onClick={() => setRunOutExtraType(opt.id)}
                          className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-black border transition-colors ${
                            runOutExtraType === opt.id
                              ? opt.id === 'WD'
                                ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-[0_3px_10px_rgba(245,158,11,0.35)]'
                                : opt.id === 'NB'
                                  ? 'bg-orange-600 text-white border-orange-700 shadow-[0_3px_10px_rgba(234,88,12,0.35)]'
                                  : 'bg-[#F44336] text-white border-[#D32F2F] shadow-[0_3px_10px_rgba(244,67,54,0.35)]'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  {/* Direct Runs Completed Buttons */}
                  <div>
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                      Runs Completed
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {[0, 1, 2, 3, 4].map((r) => (
                        <motion.button
                          key={r}
                          type="button"
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.92 }}
                          onClick={() => setWicketRunsCompleted(r)}
                          className={`py-2.5 rounded-xl text-sm font-black border transition-colors ${
                            wicketRunsCompleted === r
                              ? 'bg-[#F44336] text-white border-[#D32F2F] shadow-[0_3px_10px_rgba(244,67,54,0.35)]'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-red-50'
                          }`}
                        >
                          {r}
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setWicketStep('types')}
                      className="py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm"
                    >
                      Back
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={submitRunOutWicket}
                      className="py-3 rounded-xl bg-[#F44336] hover:bg-[#E53935] text-white font-bold text-sm shadow-[0_3px_10px_rgba(244,67,54,0.35)]"
                    >
                      Confirm Run Out
                    </motion.button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: TABLE-STYLE PICK / REPLACE STRIKER, NON-STRIKER, BOWLER ================= */}
      <AnimatePresence>
        {playerPickerSlot && (
          <motion.div
            key="player-picker-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
            aria-labelledby="player-picker-modal-title"
          >
            <motion.div
              key="player-picker-card"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className="w-full max-w-md rounded-md bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[86vh] flex flex-col"
            >
              {/* Centered Orange Header */}
              <div className="relative wo-header text-white px-4 py-3 flex items-center justify-center">
                <h3
                  id="player-picker-modal-title"
                  className="font-display font-bold text-base sm:text-lg text-white uppercase tracking-wide"
                >
                  {playerPickerSlot === 'striker'
                    ? 'REPLACE STRIKER'
                    : playerPickerSlot === 'nonStriker'
                      ? 'REPLACE NON STRIKER'
                      : 'ADD NEW BOWLER'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setPlayerPickerSlot(null);
                    setQuickPlayerName('');
                    setInlineEditPlayerId(null);
                  }}
                  aria-label="Close player picker"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded text-white/90 hover:text-white"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {/* Search/Add Bar + Table */}
              <div className="p-4 space-y-3 overflow-y-auto flex-1">
                {(() => {
                  const targetTeam =
                    playerPickerSlot === 'bowler' ? bowlingTeam : battingTeam;
                  const oppositeTeamIds = new Set<string>(
                    (playerPickerSlot === 'bowler' ? battingTeam?.players : bowlingTeam?.players ?? [])
                      ?.map((p) => p.id) ?? []
                  );
                  const basePlayers =
                    playerPickerSlot === 'bowler'
                      ? getEligibleBowlersForTeam(targetTeam, activeInn, otherInn)
                      : (targetTeam?.players ?? []).filter(
                          (p) => p.id !== activeInn.bowlerId && !oppositeTeamIds.has(p.id)
                        );
                  const searchQuery = quickPlayerName.trim().toLowerCase();
                  const filteredPlayers = searchQuery
                    ? basePlayers.filter((p) =>
                        p.name.toLowerCase().includes(searchQuery)
                      )
                    : basePlayers;

                  return (
                    <>
                      {/* Single Search / Add Row */}
                      {targetTeam && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              autoFocus
                              value={quickPlayerName}
                              onChange={(e) => {
                                setQuickPlayerName(e.target.value);
                                if (quickBatterNameError) setQuickBatterNameError('');
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleQuickAddPlayer(targetTeam.id, playerPickerSlot);
                                }
                              }}
                              placeholder="search or add player"
                              className="flex-1 px-2.5 py-2 border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickAddPlayer(targetTeam.id, playerPickerSlot)
                              }
                              className="px-3.5 py-2 rounded wo-btn-primary text-white text-xs sm:text-sm font-bold tracking-wide shrink-0 shadow-xs"
                            >
                              Add Player
                            </button>
                          </div>
                          {playerPickerSlot !== 'bowler' && quickBatterNameError && (
                            <p className="text-xs font-bold text-red-600" role="alert">
                              {quickBatterNameError}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Compact Bordered Table: No. | Player Name | Action */}
                      <div className="border border-slate-200 rounded overflow-hidden">
                        <div className="max-h-64 overflow-y-auto">
                          <table className="w-full text-left border-collapse">
                            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                              <tr className="text-xs font-bold text-slate-700">
                                <th className="py-2 px-2.5 w-12 text-center border-r border-slate-200">
                                  No.
                                </th>
                                <th className="py-2 px-3 border-r border-slate-200">
                                  Player Name
                                </th>
                                <th className="py-2 px-2.5 w-24 text-center">
                                  Action
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-sm">
                              {filteredPlayers.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={3}
                                    className="py-5 px-3 text-center text-xs text-slate-500"
                                  >
                                    {searchQuery
                                      ? `No matching player found. Tap "Add Player" to add "${quickPlayerName.trim()}".`
                                      : playerPickerSlot === 'bowler'
                                        ? `No bowlers in ${targetTeam?.name || 'this team'} yet. Type name and tap "Add Player".`
                                        : `No players in ${targetTeam?.name || 'this team'} yet. Type name and tap "Add Player".`}
                                  </td>
                                </tr>
                              ) : (
                                filteredPlayers.map((p, idx) => {
                                  const isSelected =
                                    (playerPickerSlot === 'striker' &&
                                      activeInn.strikerId === p.id) ||
                                    (playerPickerSlot === 'nonStriker' &&
                                      activeInn.nonStrikerId === p.id) ||
                                    (playerPickerSlot === 'bowler' &&
                                      activeInn.bowlerId === p.id);
                                  const isDisabledPrevBowler =
                                    playerPickerSlot === 'bowler' &&
                                    blockPreviousBowler &&
                                    Boolean(previousOverBowlerId) &&
                                    p.id === previousOverBowlerId;
                                  const isAlreadyOutBatter =
                                    (playerPickerSlot === 'striker' ||
                                      playerPickerSlot === 'nonStriker') &&
                                    (Array.isArray(activeInn.fallOfWickets)
                                      ? activeInn.fallOfWickets
                                      : []
                                    ).some((f) => f.playerId === p.id);
                                  const isOptionDisabled =
                                    isDisabledPrevBowler || isAlreadyOutBatter;
                                  const isEditingRow = inlineEditPlayerId === p.id;
                                  const bStats =
                                    playerPickerSlot === 'bowler'
                                      ? bowlingStatsByPlayerId.get(p.id)
                                      : undefined;

                                  return (
                                    <tr
                                      key={p.id}
                                      className={`transition-colors ${
                                        isOptionDisabled
                                          ? 'bg-slate-50 text-slate-400'
                                          : isSelected
                                            ? 'bg-[#FFF3E0]/80'
                                            : 'bg-white hover:bg-orange-50/40'
                                      }`}
                                    >
                                      <td className="py-2 px-2.5 text-center text-xs font-semibold text-slate-600 border-r border-slate-200 tabular-nums">
                                        {idx + 1}
                                      </td>
                                      <td className="py-1.5 px-2.5 border-r border-slate-200">
                                        {isEditingRow && targetTeam ? (
                                          <div className="flex items-center gap-1">
                                            <input
                                              type="text"
                                              autoFocus
                                              value={inlineEditPlayerName}
                                              onChange={(e) =>
                                                setInlineEditPlayerName(e.target.value)
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  e.preventDefault();
                                                  handleInlineRenamePlayer(
                                                    targetTeam.id,
                                                    p.id,
                                                    inlineEditPlayerName
                                                  );
                                                } else if (e.key === 'Escape') {
                                                  setInlineEditPlayerId(null);
                                                }
                                              }}
                                              className="w-full px-2 py-1 text-xs rounded border border-[#FF8C00] bg-white text-slate-900 focus:outline-none"
                                            />
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleInlineRenamePlayer(
                                                  targetTeam.id,
                                                  p.id,
                                                  inlineEditPlayerName
                                                )
                                              }
                                              aria-label="Save player name"
                                              className="w-6 h-6 rounded bg-[#10B981] text-white inline-flex items-center justify-center shrink-0"
                                            >
                                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setInlineEditPlayerId(null)}
                                              aria-label="Cancel rename"
                                              className="w-6 h-6 rounded bg-slate-200 text-slate-700 inline-flex items-center justify-center shrink-0"
                                            >
                                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={isOptionDisabled}
                                            onClick={() => handleAssignPlayerSlot(p.id)}
                                            className={`w-full text-left py-0.5 flex items-center justify-between gap-2 ${
                                              isOptionDisabled
                                                ? 'cursor-not-allowed text-slate-400'
                                                : 'cursor-pointer text-slate-800 hover:text-[#E87500]'
                                            }`}
                                          >
                                            <span className="font-medium text-sm truncate">
                                              {p.name}
                                            </span>
                                            {isDisabledPrevBowler ? (
                                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold uppercase shrink-0">
                                                Last Over
                                              </span>
                                            ) : isAlreadyOutBatter ? (
                                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold uppercase shrink-0">
                                                OUT
                                              </span>
                                            ) : isSelected ? (
                                              <span className="px-1.5 py-0.5 rounded bg-[#FF8C00]/15 text-[#E87500] text-[10px] font-bold uppercase shrink-0">
                                                Active
                                              </span>
                                            ) : bStats ? (
                                              <span className="text-[10px] font-semibold text-slate-500 tabular-nums shrink-0">
                                                {bStats.overs}-{bStats.runs}-{bStats.wickets}
                                              </span>
                                            ) : null}
                                          </button>
                                        )}
                                      </td>
                                      <td className="py-1.5 px-2 text-center">
                                        {targetTeam && (
                                          <div className="inline-flex items-center justify-center gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setInlineEditPlayerId(p.id);
                                                setInlineEditPlayerName(p.name);
                                              }}
                                              title="Edit Player Name"
                                              aria-label={`Edit ${p.name}`}
                                              className="w-7 h-7 rounded bg-[#10B981] hover:bg-[#059669] text-white inline-flex items-center justify-center shadow-xs transition-colors"
                                            >
                                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleInlineDeletePlayer(targetTeam.id, p.id)
                                              }
                                              title="Delete Player"
                                              aria-label={`Delete ${p.name}`}
                                              className="w-7 h-7 rounded bg-[#EF4444] hover:bg-[#DC2626] text-white inline-flex items-center justify-center shadow-xs transition-colors"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: EDIT 1ST / 2ND INN SCORE ================= */}
      <AnimatePresence>
        {editScoreModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 overflow-y-auto"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              onSubmit={submitEditScoreModal}
              className="w-full max-w-[700px] rounded-[4px] bg-white overflow-hidden shadow-2xl my-auto"
            >
              {/* White & Orange Header */}
              <div className="relative px-5 py-3.5 wo-header flex items-center justify-center">
                <h3 className="font-display font-black text-xl tracking-wide text-white uppercase text-center">
                  {editInningsIdx === 0 ? 'EDIT 1ST INN SCORE' : 'EDIT 2ND INN SCORE'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditScoreModalOpen(false)}
                  aria-label="Close modal"
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-white/90 hover:text-white transition-transform hover:scale-110"
                >
                  <X className="w-5 h-5 stroke-[2.5]" />
                </button>
              </div>

              {/* 3-Column Material Underline Form */}
              <div className="px-7 sm:px-9 pt-6 pb-7 space-y-6 bg-white">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-7 gap-y-6">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Score
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editRuns}
                      onChange={(e) => setEditRuns(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Wickets
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={editWickets}
                      onChange={(e) => setEditWickets(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Ball Delivered
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editBalls}
                      onChange={(e) => setEditBalls(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Wides
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editWides}
                      onChange={(e) => setEditWides(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      No Balls
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editNoBalls}
                      onChange={(e) => setEditNoBalls(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Match Overs
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={editMaxOvers}
                      onChange={(e) => setEditMaxOvers(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Byes
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editByes}
                      onChange={(e) => setEditByes(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-500 mb-1">
                      Leg Byes
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editLegByes}
                      onChange={(e) => setEditLegByes(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                    />
                  </div>

                  {editInningsIdx === 1 && (
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Target
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={editTarget}
                        onChange={(e) => setEditTarget(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                  )}
                </div>

                {/* Centered CHANGE Button */}
                <div className="pt-2 flex justify-center">
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    className="px-7 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    CHANGE
                  </motion.button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: CHANGE TARGET ================= */}
      <AnimatePresence>
        {changeTargetModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onSubmit={handleSaveQuickTarget}
              className="w-full max-w-md rounded-[4px] bg-white overflow-hidden shadow-2xl"
            >
              <div className="relative px-5 py-3.5 wo-header flex items-center justify-center">
                <h3 className="font-display font-black text-lg tracking-wide text-white uppercase">
                  CHANGE TARGET
                </h3>
                <button
                  type="button"
                  onClick={() => setChangeTargetModalOpen(false)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-white/90 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-5">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Target Runs
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    autoFocus
                    value={quickTargetValue}
                    onChange={(e) => setQuickTargetValue(e.target.value)}
                    className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none"
                  />
                </div>
                <div className="flex justify-center">
                  <button
                    type="submit"
                    className="px-7 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider"
                  >
                    CHANGE
                  </button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: CHANGE OVER ================= */}
      <AnimatePresence>
        {changeOverModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onSubmit={handleSaveQuickOver}
              className="w-full max-w-md rounded-xl bg-white overflow-hidden shadow-2xl"
            >
              <div className="relative px-5 py-3.5 wo-header flex items-center justify-center">
                <h3 className="font-display font-black text-lg tracking-wide text-white uppercase">
                  CHANGE MATCH OVERS
                </h3>
                <button
                  type="button"
                  onClick={() => setChangeOverModalOpen(false)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-white/90 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-5">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Total Overs per Innings
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    autoFocus
                    value={quickOverValue}
                    onChange={(e) => setQuickOverValue(e.target.value)}
                    className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none"
                  />
                </div>
                <div className="flex justify-center">
                  <button
                    type="submit"
                    className="px-7 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider"
                  >
                    CHANGE
                  </button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: MATCH SETTING ================= */}
      <AnimatePresence>
        {matchSettingModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md rounded-xl wo-card overflow-hidden shadow-2xl"
            >
              <div className="relative px-5 py-3.5 wo-header flex items-center justify-center">
                <h3 className="font-display font-black text-lg tracking-wide text-white uppercase">
                  MATCH SETTINGS
                </h3>
                <button
                  type="button"
                  onClick={() => setMatchSettingModalOpen(false)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-white/90 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMatchSettingModalOpen(false);
                    setKeypadPanel('main');
                    openEditScoreModal(0);
                  }}
                  className="py-3 px-3 rounded-lg wo-btn-secondary text-xs font-bold"
                >
                  Edit 1st Inn Score
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMatchSettingModalOpen(false);
                    setKeypadPanel('main');
                    openEditScoreModal(1);
                  }}
                  className="py-3 px-3 rounded-lg wo-btn-secondary text-xs font-bold"
                >
                  Edit 2nd Inn Score
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMatchSettingModalOpen(false);
                    setKeypadPanel('main');
                    openTossModal();
                  }}
                  className="py-3 px-3 rounded-lg wo-btn-soft text-xs font-extrabold"
                >
                  Edit Toss
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMatchSettingModalOpen(false);
                    setKeypadPanel('main');
                    setSelectedPomId(match.playerOfMatchId || '');
                    setPomModalOpen(true);
                  }}
                  className="py-3 px-3 rounded-lg bg-[#4CAF50] hover:bg-[#43A047] text-white text-xs font-bold shadow-xs"
                >
                  Player of the Match
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: WALK OVER ================= */}
      <AnimatePresence>
        {walkOverModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onSubmit={handleConfirmWalkOver}
              className="w-full max-w-md rounded-[4px] bg-white overflow-hidden shadow-2xl"
            >
              <div className="relative px-5 py-3.5 bg-[#F44336] flex items-center justify-center">
                <h3 className="font-display font-bold text-lg tracking-wide text-white uppercase">
                  WALK OVER
                </h3>
                <button
                  type="button"
                  onClick={() => setWalkOverModalOpen(false)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-5">
                <p className="text-xs font-medium text-slate-600 text-center">
                  Select the team awarded the match by Walk Over:
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {[match.team1Id, match.team2Id].map((tid) => {
                    const tm = teamMap.get(tid);
                    const active = walkOverWinnerId === tid;
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setWalkOverWinnerId(tid)}
                        className={`p-3 rounded-lg border-2 text-sm font-bold transition-all ${
                          active
                            ? 'bg-red-50 border-[#F44336] text-[#D32F2F]'
                            : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300'
                        }`}
                      >
                        {tm?.name || 'Team'}
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-center">
                  <button
                    type="submit"
                    className="px-7 py-2.5 rounded-[3px] bg-[#F44336] hover:bg-[#E53935] text-white text-xs font-semibold uppercase tracking-wider shadow-md"
                  >
                    CONFIRM WALK OVER
                  </button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: TOSS SETUP ================= */}
      {tossModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="wo-header text-white px-4 py-3 flex items-center justify-between">
              <h3 className="font-display font-black text-sm text-white uppercase tracking-wide">Toss Setup</h3>
              <button
                type="button"
                onClick={() => setTossModalOpen(false)}
                className="p-1 rounded text-white/90 hover:text-white"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Toss Won By
                </label>
                <select
                  value={tossWinnerId}
                  onChange={(e) => setTossWinnerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value={match.team1Id}>{team1?.name || 'Team 1'}</option>
                  <option value={match.team2Id}>{team2?.name || 'Team 2'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Decision
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Bat', 'Bowl'] as const).map((dec) => (
                    <button
                      key={dec}
                      type="button"
                      onClick={() => setTossDecision(dec)}
                      className={`py-2 rounded-lg text-xs font-bold border ${
                        tossDecision === dec
                          ? 'wo-btn-active'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-orange-50'
                      }`}
                    >
                      Elected to {dec}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTossModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={submitTossModal}
                  className="px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider text-white"
                >
                  Save Toss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: PLAYER OF THE MATCH ================= */}
      {pomModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="wo-header text-white px-4 py-3 flex items-center justify-between">
              <h3 className="font-display font-black text-sm text-white uppercase tracking-wide">Select Player of the Match</h3>
              <button
                type="button"
                onClick={() => setPomModalOpen(false)}
                className="p-1 rounded text-white/90 hover:text-white"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <select
                value={selectedPomId}
                onChange={(e) => setSelectedPomId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">-- Select Player --</option>
                {allMatchPlayers.map(({ player, teamShort }) => (
                  <option key={player.id} value={player.id}>
                    {player.name} ({teamShort})
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPomModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateCurrentMatch((m) => ({
                      ...m,
                      playerOfMatchId: selectedPomId,
                    }));
                    setPomModalOpen(false);
                    onToast('Player of the Match saved.');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider text-white"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: OVER COMPLETED — SELECT NEXT BOWLER ================= */}
      <AnimatePresence>
        {overCompleteModalOpen && isPendingBowlerChange && (
          <motion.div
            key="over-complete-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
            aria-labelledby="over-completed-title"
          >
            <motion.div
              key="over-complete-card"
              initial={{ opacity: 0, scale: 0.9, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              {/* Animated Notification Header */}
              <div className="wo-header text-white px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <motion.div
                      animate={{ rotate: [0, -16, 16, -12, 12, 0], scale: [1, 1.1, 1] }}
                      transition={{ duration: 0.95, repeat: Infinity, repeatDelay: 1.4 }}
                      className="w-12 h-12 rounded-xl bg-white/20 border border-white/35 flex items-center justify-center shrink-0 shadow-inner"
                    >
                      <BellRing className="w-6 h-6 text-white" aria-hidden="true" />
                    </motion.div>
                    <div>
                      <h3
                        id="over-completed-title"
                        className="font-display font-black text-lg sm:text-xl tracking-wide text-white leading-tight"
                      >
                        OVER COMPLETED
                      </h3>
                      <p className="text-xs sm:text-sm font-extrabold text-orange-100 tracking-wider uppercase mt-0.5">
                        PLEASE CHANGE BOWLER
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOverCompleteModalOpen(false)}
                    aria-label="Close bowler popup"
                    className="p-1.5 rounded-lg text-white/90 hover:text-white transition-colors"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Completed Over Summary + Strike Rotation Confirmation */}
                <div className="mt-3 pt-3 border-t border-white/25 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="px-2.5 py-1 rounded-md bg-white/20 text-white">
                    Over {completedOverNum} Complete · {prevOverSummary.runs}R / {prevOverSummary.wkts}W
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-white/15 text-orange-50">
                    Next Over: Over {completedOverNum + 1}
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-white/15 text-orange-50">
                    Strike Rotated: {strikerStats?.playerName || 'Striker'} *
                  </span>
                </div>
              </div>

              {/* Bowler Selection List */}
              <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Select Bowler ({bowlingTeam?.name || 'Bowling Team'})
                  </p>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Previous bowler disabled
                  </span>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {(() => {
                    const overBowlerOptions = getEligibleBowlersForTeam(
                      bowlingTeam,
                      activeInn,
                      otherInn
                    );
                    if (overBowlerOptions.length === 0) {
                      return (
                        <p className="text-xs text-slate-500 py-6 text-center bg-slate-50 rounded-xl border border-slate-200">
                          No bowlers found in {bowlingTeam?.name || 'this team'}. Add a bowler below.
                        </p>
                      );
                    }
                    return overBowlerOptions.map((p) => {
                      const isPrevBowler =
                        Boolean(previousOverBowlerId) && p.id === previousOverBowlerId;
                      const isPicked = !isPrevBowler && selectedNextBowlerId === p.id;
                      const stats = bowlingStatsByPlayerId.get(p.id);

                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={isPrevBowler}
                          onClick={() => setSelectedNextBowlerId(p.id)}
                          className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border-2 text-left transition-all ${
                            isPrevBowler
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70'
                              : isPicked
                                ? 'bg-[#FFF3E0] border-[#FF8C00] shadow-xs'
                                : 'bg-white border-slate-200 hover:border-[#FF8C00]/50 hover:bg-orange-50/30 text-slate-900'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {p.photoUrl ? (
                              <img
                                src={p.photoUrl}
                                alt={p.name}
                                className={`w-11 h-11 rounded-full object-cover shrink-0 border-2 ${
                                  isPrevBowler
                                    ? 'border-slate-300 grayscale'
                                    : isPicked
                                      ? 'border-[#FF8C00]'
                                      : 'border-slate-200'
                                }`}
                              />
                            ) : (
                              <div
                                className={`w-11 h-11 rounded-full font-display font-bold text-xs flex items-center justify-center shrink-0 border ${
                                  isPrevBowler
                                    ? 'bg-slate-200 text-slate-500 border-slate-300'
                                    : isPicked
                                      ? 'wo-btn-primary text-white'
                                      : 'bg-[#FFF3E0] text-[#E87500] border-[#FF8C00]/25'
                                }`}
                              >
                                {getPlayerInitials(p.name)}
                              </div>
                            )}

                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p
                                  className={`font-display font-bold text-sm truncate ${
                                    isPrevBowler ? 'text-slate-500' : 'text-slate-900'
                                  }`}
                                >
                                  {p.name}
                                </p>
                                <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                  #{p.jerseyNo}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                                <span>{p.role}</span>
                                <span className="text-slate-300">·</span>
                                <span className="font-semibold tabular-nums">
                                  {stats
                                    ? `${stats.overs} ov · ${stats.maidens}M · ${stats.runs}R · ${stats.wickets}W (Eco ${stats.economy})`
                                    : '0.0 ov · 0R · 0W'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isPrevBowler ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 text-slate-600 text-[10px] font-extrabold uppercase tracking-wide">
                                <Ban className="w-3 h-3" aria-hidden="true" />
                                Previous
                              </span>
                            ) : isPicked ? (
                              <span className="w-7 h-7 rounded-full wo-btn-primary text-white inline-flex items-center justify-center">
                                <Check className="w-4 h-4" aria-hidden="true" />
                              </span>
                            ) : (
                              <span className="w-6 h-6 rounded-full border-2 border-slate-300 inline-block" />
                            )}
                          </div>
                        </button>
                      );
                    });
                  })()}
                </div>

                {/* Quick Add Bowler inline if team needs an extra bowler */}
                {bowlingTeam && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5 text-[#FF8C00]" aria-hidden="true" />
                      Quick Add New Bowler to {bowlingTeam.shortName}
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={quickPlayerName}
                        onChange={(e) => setQuickPlayerName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddPlayer(bowlingTeam.id, 'overBowler');
                          }
                        }}
                        placeholder="Enter bowler name"
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-[#FF8C00]"
                      />
                      <button
                        type="button"
                        onClick={() => handleQuickAddPlayer(bowlingTeam.id, 'overBowler')}
                        className="px-3.5 py-2 rounded-lg bg-[#FFF3E0] hover:bg-orange-100 border border-[#FF8C00]/30 text-[#E87500] text-xs font-bold shrink-0"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Actions: CANCEL & SELECT BOWLER */}
              <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setOverCompleteModalOpen(false)}
                  className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs sm:text-sm font-bold text-slate-700 transition-colors"
                >
                  CANCEL
                </button>
                <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end">
                  <button
                    type="button"
                    disabled={
                      !selectedNextBowlerId || selectedNextBowlerId === previousOverBowlerId
                    }
                    onClick={() => handleConfirmNextBowler(selectedNextBowlerId)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl wo-btn-primary disabled:opacity-45 disabled:cursor-not-allowed text-white font-display font-black text-xs sm:text-sm tracking-wide whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>SELECT BOWLER</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: WICKET FALLEN — SELECT / ADD NEXT BATTER ================= */}
      <AnimatePresence>
        {newBatterModalOpen && isPendingNewBatter && (
          <motion.div
            key="new-batter-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-batter-title"
          >
            <motion.div
              key="new-batter-card"
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 14 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              {/* Header */}
              <div className="wo-header text-white px-5 py-4 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white/20 border border-white/35 flex items-center justify-center shrink-0">
                    <UserPlus className="w-6 h-6 text-white" aria-hidden="true" />
                  </div>
                  <div>
                    <h3
                      id="new-batter-title"
                      className="font-display font-black text-base sm:text-lg tracking-wide text-white uppercase"
                    >
                      WICKET FALLEN · SELECT NEXT BATTER
                    </h3>
                    <p className="text-xs font-bold text-orange-100 mt-0.5">
                      Scoring is paused until the next batter is selected or added
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNewBatterModalOpen(false)}
                  aria-label="Close next batter popup"
                  className="p-1.5 rounded-lg text-white/90 hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-red-900">
                    Batting Team: <strong>{battingTeam?.name || 'Team'}</strong>
                  </span>
                  <span className="font-black text-red-700 tabular-nums">
                    {activeInn.runs}/{activeInn.wickets} ({formatOvers(activeInn.legalBalls)} ov)
                  </span>
                </div>

                {/* Available Batters */}
                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                  {(battingTeam?.players ?? []).map((p) => {
                    const isAlreadyOut = (Array.isArray(activeInn.fallOfWickets)
                      ? activeInn.fallOfWickets
                      : []
                    ).some((f) => f.playerId === p.id);
                    const isCurrentlyBatting =
                      p.id === activeInn.strikerId || p.id === activeInn.nonStrikerId;
                    const isDisabled = isAlreadyOut || isCurrentlyBatting;
                    const isPicked = selectedNextBatterId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setSelectedNextBatterId(p.id)}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                          isDisabled
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70'
                            : isPicked
                              ? 'bg-red-50 border-2 border-[#DC2626] text-slate-900 shadow-xs'
                              : 'bg-white border-slate-200 hover:border-red-300 hover:bg-red-50/40 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {p.photoUrl ? (
                            <img
                              src={p.photoUrl}
                              alt={p.name}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-red-100 text-[#B91C1C] font-bold text-xs flex items-center justify-center shrink-0">
                              {getPlayerInitials(p.name)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-bold truncate">
                              #{p.jerseyNo} {p.name}
                            </p>
                            <p className="text-[11px] text-slate-500">{p.role}</p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isAlreadyOut ? (
                            <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-extrabold uppercase">
                              OUT
                            </span>
                          ) : isCurrentlyBatting ? (
                            <span className="px-2 py-0.5 rounded bg-orange-100 text-[#E87500] text-[10px] font-extrabold uppercase">
                              BATTING
                            </span>
                          ) : isPicked ? (
                            <span className="w-7 h-7 rounded-full bg-[#DC2626] text-white inline-flex items-center justify-center shadow-xs">
                              <Check className="w-4 h-4" aria-hidden="true" />
                            </span>
                          ) : (
                            <span className="w-6 h-6 rounded-full border-2 border-slate-300 inline-block" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Inline Quick Add New Batter (with duplicate name protection) */}
                {battingTeam && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5 text-[#DC2626]" aria-hidden="true" />
                      Quick Add New Batter to {battingTeam.shortName}
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={quickPlayerName}
                        onChange={(e) => {
                          setQuickPlayerName(e.target.value);
                          if (quickBatterNameError) setQuickBatterNameError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddPlayer(battingTeam.id, 'newBatter');
                          }
                        }}
                        placeholder="Enter new batter name"
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-[#DC2626]"
                      />
                      <button
                        type="button"
                        onClick={() => handleQuickAddPlayer(battingTeam.id, 'newBatter')}
                        className="px-3.5 py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-[#B91C1C] text-xs font-bold shrink-0"
                      >
                        + Add
                      </button>
                    </div>
                    {quickBatterNameError && (
                      <p className="text-xs font-bold text-red-600" role="alert">
                        {quickBatterNameError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNewBatterModalOpen(false)}
                    className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700"
                  >
                    CANCEL
                  </button>
                  {canUndoBall && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewBatterModalOpen(false);
                        handleUndo();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-orange-100 hover:bg-orange-200 text-[#E87500] text-xs font-bold"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>UNDO</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={!selectedNextBatterId}
                  onClick={() => handleConfirmNextBatter(selectedNextBatterId)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl wo-btn-primary disabled:opacity-45 disabled:cursor-not-allowed text-white font-display font-black text-xs sm:text-sm tracking-wide"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>SELECT BATTER</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: END INNING (1ST INNINGS COMPLETED) ================= */}
      <AnimatePresence>
        {inningsSwitchModalOpen && innIdx === 0 && (
          <motion.div
            key="innings-switch-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
            aria-labelledby="innings-switch-title"
          >
            <motion.div
              key="innings-switch-card"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className="w-full max-w-sm rounded-md bg-white border border-slate-200 shadow-2xl overflow-hidden"
            >
              {/* Centered Orange Header */}
              <div className="relative wo-header text-white px-4 py-3 flex items-center justify-center">
                <h3
                  id="innings-switch-title"
                  className="font-display font-bold text-base sm:text-lg tracking-wide text-white uppercase"
                >
                  END INNING
                </h3>
                <button
                  type="button"
                  onClick={() => setInningsSwitchModalOpen(false)}
                  aria-label="Close end inning popup"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded text-white/90 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-3.5">
                <div className="space-y-1">
                  <p className="text-sm sm:text-base font-medium text-slate-800">
                    {inn1.wickets >= 10
                      ? '1st Inning All Out'
                      : "1st Inning's Overs Completed"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setInningsSwitchModalOpen(false);
                      setQuickOverValue(String(inn1.maxOvers));
                      setChangeOverModalOpen(true);
                    }}
                    className="text-xs sm:text-sm font-medium text-[#FF8C00] hover:text-[#E87500] hover:underline cursor-pointer"
                  >
                    For Increase Over click here
                  </button>
                </div>

                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={endInningAllOut}
                    onChange={(e) => setEndInningAllOut(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-400 accent-[#FF8C00] cursor-pointer"
                  />
                  <span>Check if team all out</span>
                </label>

                {/* Bottom-Right YES / NO Buttons */}
                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleStartSecondInnings(endInningAllOut)}
                    className="px-5 py-2 rounded bg-[#10B981] hover:bg-[#059669] text-white font-display font-bold text-xs sm:text-sm tracking-wider uppercase shadow-xs transition-colors"
                  >
                    YES
                  </button>
                  <button
                    type="button"
                    onClick={() => setInningsSwitchModalOpen(false)}
                    className="px-5 py-2 rounded wo-btn-primary text-white font-display font-bold text-xs sm:text-sm tracking-wider uppercase shadow-xs transition-colors"
                  >
                    NO
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: 2ND INNINGS SETUP — SELECT / ADD BATTERS & BOWLER ================= */}
      <AnimatePresence>
        {secondInningsSetupModalOpen && innIdx === 1 && !activeInn.completed && (
          <motion.div
            key="inn2-setup-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80"
            role="dialog"
            aria-modal="true"
            aria-labelledby="inn2-setup-title"
          >
            <motion.div
              key="inn2-setup-card"
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 14 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              {/* Header */}
              <div className="wo-header text-white px-5 py-4 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white/20 border border-white/35 flex items-center justify-center shrink-0">
                    <Users className="w-6 h-6 text-white" aria-hidden="true" />
                  </div>
                  <div>
                    <h3
                      id="inn2-setup-title"
                      className="font-display font-black text-base sm:text-lg tracking-wide text-white uppercase"
                    >
                      2ND INNINGS — SELECT BATTERS &amp; BOWLER
                    </h3>
                    <p className="text-xs font-bold text-orange-100 mt-0.5">
                      Select or add Opening Striker, Non-Striker &amp; Bowler to begin scoring
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSecondInningsSetupModalOpen(false)}
                  aria-label="Close 2nd innings setup popup"
                  className="p-1.5 rounded-lg text-white/90 hover:text-white transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              {(() => {
                const secondBatTeam = teamMap.get(inn2.battingTeamId);
                const secondBowlTeam = teamMap.get(inn2.bowlingTeamId);
                return (
                  <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                    {/* Target Banner */}
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-emerald-900">
                        {secondBatTeam?.name || 'Team 2'} Batting · Chasing Target
                      </span>
                      <span className="font-display font-black text-sm text-emerald-700 tabular-nums">
                        {inn2.target ?? inn1.runs + 1} Runs
                      </span>
                    </div>

                    {/* Opening Striker */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        1. Opening Striker ({secondBatTeam?.shortName || 'Batting Team'}) *
                      </p>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {(() => {
                          const oppIds = new Set((secondBowlTeam?.players ?? []).map((pl) => pl.id));
                          const secondBatPlayers = (secondBatTeam?.players ?? []).filter(
                            (pl) => !oppIds.has(pl.id)
                          );
                          return secondBatPlayers.length === 0 ? (
                            <p className="text-xs text-slate-400">
                              No players yet — add a batter below.
                            </p>
                          ) : (
                            secondBatPlayers.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  if (p.id === inn2NonStrikerId) {
                                    setInn2NonStrikerId(inn2StrikerId);
                                  }
                                  setInn2StrikerId(p.id);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                  inn2StrikerId === p.id
                                    ? 'wo-btn-active'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-orange-50'
                                }`}
                              >
                                #{p.jerseyNo} {p.name}
                              </button>
                            ))
                          );
                        })()}
                      </div>
                    </div>

                    {/* Opening Non-Striker */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        2. Opening Non-Striker ({secondBatTeam?.shortName || 'Batting Team'}) *
                      </p>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {(() => {
                          const oppIds = new Set((secondBowlTeam?.players ?? []).map((pl) => pl.id));
                          const secondBatPlayers = (secondBatTeam?.players ?? []).filter(
                            (pl) => !oppIds.has(pl.id)
                          );
                          return secondBatPlayers.length === 0 ? (
                            <p className="text-xs text-slate-400">
                              Add at least 2 batters below.
                            </p>
                          ) : (
                            secondBatPlayers.map((p) => {
                              const strikerObj = secondBatPlayers.find((pl) => pl.id === inn2StrikerId);
                              const isSameAsStriker =
                                p.id === inn2StrikerId ||
                                (Boolean(strikerObj) &&
                                  normalizePlayerName(p.name) ===
                                    normalizePlayerName(strikerObj?.name));
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  disabled={isSameAsStriker}
                                  onClick={() => {
                                    if (isSameAsStriker) {
                                      setQuickBatterNameError('Already name taken');
                                      onToast('Already name taken');
                                      return;
                                    }
                                    setQuickBatterNameError('');
                                    setInn2NonStrikerId(p.id);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                    isSameAsStriker
                                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                                      : inn2NonStrikerId === p.id
                                        ? 'wo-btn-active'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-orange-50'
                                  }`}
                                >
                                  #{p.jerseyNo} {p.name}
                                </button>
                              );
                            })
                          );
                        })()}
                      </div>
                    </div>

                    {/* Quick Add Batter for 2nd Innings Batting Team */}
                    {secondBatTeam && (
                      <div className="p-3 rounded-xl bg-[#FFF3E0]/80 border border-[#FF8C00]/25 space-y-1.5">
                        <p className="text-[11px] font-bold text-[#E87500] flex items-center gap-1.5">
                          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          Quick Add Batter to {secondBatTeam.shortName}
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={quickPlayerName}
                            onChange={(e) => {
                              setQuickPlayerName(e.target.value);
                              if (quickBatterNameError) setQuickBatterNameError('');
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickAddPlayer(secondBatTeam.id, 'inn2Bat');
                              }
                            }}
                            placeholder="Enter batter name"
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-[#FF8C00]"
                          />
                          <button
                            type="button"
                            onClick={() => handleQuickAddPlayer(secondBatTeam.id, 'inn2Bat')}
                            className="px-3.5 py-1.5 rounded-lg wo-btn-primary text-white text-xs font-bold shrink-0"
                          >
                            + Add Batter
                          </button>
                        </div>
                        {quickBatterNameError && (
                          <p className="text-xs font-bold text-red-600" role="alert">
                            {quickBatterNameError}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Opening Bowler */}
                    <div className="space-y-2 pt-1 border-t border-slate-200">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        3. Opening Bowler ({secondBowlTeam?.shortName || 'Bowling Team'}) *
                      </p>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {(() => {
                          const inn2BowlerOptions = getEligibleBowlersForTeam(
                            secondBowlTeam,
                            inn2,
                            inn1
                          );
                          if (inn2BowlerOptions.length === 0) {
                            return (
                              <p className="text-xs text-slate-400">
                                No bowlers yet — add a bowler below.
                              </p>
                            );
                          }
                          return inn2BowlerOptions.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setInn2BowlerId(p.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                inn2BowlerId === p.id
                                  ? 'bg-[#16A34A] text-white border-[#15803D] shadow-xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                              }`}
                            >
                              #{p.jerseyNo} {p.name}
                            </button>
                          ));
                        })()}
                      </div>
                    </div>

                    {/* Quick Add Bowler for 2nd Innings Bowling Team */}
                    {secondBowlTeam && (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                        <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                          Quick Add Bowler to {secondBowlTeam.shortName}
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={quickBowlPlayerName}
                            onChange={(e) => setQuickBowlPlayerName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickAddPlayer(
                                  secondBowlTeam.id,
                                  'inn2Bowl',
                                  quickBowlPlayerName
                                );
                              }
                            }}
                            placeholder="Enter bowler name"
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white focus:outline-hidden focus:border-emerald-600"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickAddPlayer(
                                secondBowlTeam.id,
                                'inn2Bowl',
                                quickBowlPlayerName
                              )
                            }
                            className="px-3.5 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold shrink-0"
                          >
                            + Add Bowler
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Footer Actions */}
              <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setSecondInningsSetupModalOpen(false)}
                  className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700"
                >
                  CANCEL
                </button>
                <button
                  type="button"
                  disabled={
                    !inn2StrikerId ||
                    !inn2NonStrikerId ||
                    !inn2BowlerId ||
                    inn2StrikerId === inn2NonStrikerId
                  }
                  onClick={handleConfirmSecondInningsSetup}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl wo-btn-primary disabled:opacity-45 disabled:cursor-not-allowed text-white font-display font-black text-xs sm:text-sm tracking-wide"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>CONFIRM &amp; START 2ND INNINGS</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: ARE YOU SURE! (MATCH COMPLETED) ================= */}
      <AnimatePresence>
        {matchCompleteModalOpen && match.status === 'completed' && !match.matchCompletedConfirmed && (
          <motion.div
            key="match-complete-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75"
            role="dialog"
            aria-modal="true"
            aria-labelledby="match-complete-title"
          >
            <motion.div
              key="match-complete-card"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className="w-full max-w-sm rounded-md bg-white border border-slate-200 shadow-2xl overflow-hidden"
            >
              {/* Centered Orange Header */}
              <div className="relative wo-header text-white px-4 py-3 flex items-center justify-center">
                <h3
                  id="match-complete-title"
                  className="font-display font-bold text-base sm:text-lg tracking-wide text-white uppercase"
                >
                  ARE YOU SURE!
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setMatchCompleteUndoStep(false);
                    setMatchCompleteModalOpen(false);
                  }}
                  aria-label="Close match completed popup"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded text-white/90 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              {matchCompleteUndoStep ? (
                <div className="p-5 space-y-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-600">
                      Match not completed yet
                    </p>
                    <p className="font-display font-bold text-base text-slate-900">
                      Undo the last ball to continue scoring?
                    </p>
                  </div>

                  <div className="pt-1 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={!canUndoBall}
                      onClick={handleUndo}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#FF8C00] hover:bg-[#E87500] disabled:opacity-45 disabled:cursor-not-allowed text-white font-display font-bold text-xs sm:text-sm tracking-wider uppercase shadow-xs transition-colors"
                    >
                      <Undo2 className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                      <span>Undo Ball</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMatchCompleteUndoStep(false);
                        setMatchCompleteModalOpen(false);
                      }}
                      className="px-4 py-2 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-display font-bold text-xs sm:text-sm tracking-wider uppercase transition-colors"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-5 space-y-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-slate-600">
                      Match Completed
                    </p>
                    <p className="font-display font-bold text-base sm:text-lg text-slate-900">
                      {match.resultText}
                    </p>
                  </div>

                  {/* Bottom-Right YES / NO Buttons */}
                  <div className="pt-1 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={handleConfirmMatchCompleted}
                      className="px-5 py-2 rounded bg-[#10B981] hover:bg-[#059669] text-white font-display font-bold text-xs sm:text-sm tracking-wider uppercase shadow-xs transition-colors"
                    >
                      YES
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchCompleteUndoStep(true)}
                      className="px-5 py-2 rounded wo-btn-primary text-white font-display font-bold text-xs sm:text-sm tracking-wider uppercase shadow-xs transition-colors"
                    >
                      NO
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= MODAL: EDIT STRIKER / NON-STRIKER / BOWLER ================= */}
      <AnimatePresence>
        {editPlayerModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-player-modal-title"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              onSubmit={handleSaveEditPlayer}
              className="w-full max-w-[700px] rounded-[4px] bg-white overflow-hidden shadow-2xl my-auto"
            >
              {/* White & Orange Header */}
              <div className="relative px-5 py-3.5 wo-header flex items-center justify-center">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white flex items-center">
                  <svg
                    viewBox="0 0 36 36"
                    className="w-8 h-8"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    {/* Helmet / Cap + Head */}
                    <circle cx="20" cy="10" r="4.5" />
                    <path d="M15 8.5c1-2.8 4-4.2 7.2-3.5 1.8.4 3.2 1.7 3.8 3.5H15z" />
                    {/* Torso & Jersey */}
                    <path d="M14.5 17.5c0-1.6 1.3-2.8 3-2.8h5c1.7 0 3 1.2 3 2.8v9.5c0 1.2-.9 2-2 2h-7c-1.1 0-2-.8-2-2v-9.5z" />
                    {/* Cricket Bat held upright */}
                    <rect
                      x="7.2"
                      y="6"
                      width="3.4"
                      height="15"
                      rx="1.2"
                      transform="rotate(14 8.9 13.5)"
                    />
                    <rect
                      x="6.4"
                      y="20"
                      width="1.6"
                      height="5.5"
                      rx="0.8"
                      transform="rotate(14 7.2 22.7)"
                    />
                  </svg>
                </span>

                <h3
                  id="edit-player-modal-title"
                  className="font-display font-bold text-xl tracking-wide text-white uppercase text-center"
                >
                  {editPlayerModal.slot === 'striker'
                    ? 'EDIT STRIKER'
                    : editPlayerModal.slot === 'nonStriker'
                      ? 'EDIT NON-STRIKER'
                      : 'EDIT BOWLER'}
                </h3>

                <button
                  type="button"
                  onClick={() => setEditPlayerModal(null)}
                  aria-label="Close modal"
                  className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-white/95 hover:text-white transition-transform hover:scale-110"
                >
                  <X className="w-5 h-5 stroke-[2.5]" />
                </button>
              </div>

              {/* Clean Material Underline Inputs */}
              <div className="px-7 sm:px-9 pt-6 pb-7 space-y-6 bg-white">
                {/* Player Name */}
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {editPlayerModal.slot === 'striker'
                      ? 'Striker'
                      : editPlayerModal.slot === 'nonStriker'
                        ? 'Non-Striker'
                        : 'Bowler'}
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={editPlayerName}
                    onChange={(e) => {
                      setEditPlayerName(e.target.value);
                      if (editPlayerNameError) setEditPlayerNameError('');
                    }}
                    placeholder="Enter player name"
                    className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base font-medium text-slate-900 focus:outline-none transition-colors"
                  />
                  {editPlayerModal.slot !== 'bowler' && editPlayerNameError && (
                    <p className="text-xs font-bold text-red-600 mt-1.5" role="alert">
                      {editPlayerNameError}
                    </p>
                  )}
                </div>

                {/* Stats Row */}
                {editPlayerModal.slot !== 'bowler' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-5">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Score
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBatterScore}
                        onChange={(e) => setEditBatterScore(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Balls
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBatterBalls}
                        onChange={(e) => setEditBatterBalls(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        4s
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBatter4s}
                        onChange={(e) => setEditBatter4s(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        6s
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBatter6s}
                        onChange={(e) => setEditBatter6s(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-5">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Overs
                      </label>
                      <input
                        type="text"
                        value={editBowlerOvers}
                        onChange={(e) => setEditBowlerOvers(e.target.value)}
                        placeholder="0.0"
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Maidens
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBowlerMaidens}
                        onChange={(e) => setEditBowlerMaidens(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Runs
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBowlerRuns}
                        onChange={(e) => setEditBowlerRuns(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Wickets
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editBowlerWickets}
                        onChange={(e) => setEditBowlerWickets(e.target.value)}
                        className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-base text-slate-900 tabular-nums focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                )}

                {/* Centered UPDATE Button */}
                <div className="pt-2 flex justify-center">
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    <span>UPDATE</span>
                    <Send className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  </motion.button>
                </div>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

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

      {matchSummaryModalOpen && (
        <MatchSummaryModal
          match={match}
          state={state}
          updateState={updateState}
          onClose={() => setMatchSummaryModalOpen(false)}
          onToast={onToast}
        />
      )}

      <MatchSummaryFullscreenOverlay
        open={summaryFullscreenOpen}
        onClose={() => setSummaryFullscreenOpen(false)}
        match={match}
        tournament={tournament}
        group={match.groupId ? state.groups.find((g) => g.id === match.groupId) : undefined}
        teamMap={teamMap}
        channelTitle={state.user.channelTitle || 'STAR EVENT LIVE'}
        onToast={onToast}
      />

      <QuickOverlayBottomSheet
        open={quickOverlaySheetOpen}
        onClose={() => setQuickOverlaySheetOpen(false)}
        state={state}
        match={match}
        teamMap={teamMap}
        updateState={updateState}
        onToast={onToast}
      />

      {tournament && (
        <TournamentPaymentModal
          open={renewModalOpen}
          mode="renew"
          tournamentName={tournament.name}
          initialTicketsCount={clampTournamentDays(tournament.validDays || 1, 1)}
          allowTicketCountChange
          customerEmail={state.user.userEmail}
          customerMobile={state.user.userMobile}
          customerName={state.user.userName}
          onClose={() => setRenewModalOpen(false)}
          onPaymentVerified={(
            nextBalance: number,
            details?: VerifiedTournamentPaymentResult
          ) => {
            const addedDays = clampTournamentDays(details?.validDays || 1, 1);
            const nowTs = Date.now();
            const createdAtIso = details?.createdAt || new Date(nowTs).toISOString();
            const existingExpMs = getTournamentExpiresAtMs(tournament);
            const baseMs =
              existingExpMs !== null && existingExpMs > nowTs ? existingExpMs : nowTs;
            const newExpiresMs = baseMs + addedDays * 24 * 60 * 60 * 1000;
            const newExpiresAtIso = new Date(newExpiresMs).toISOString();
            const todayStr = getTodayLocalDateStr();
            const newEndDateStr = getTodayLocalDateStr(new Date(newExpiresMs));
            const paidAmount = details?.amountPaid ?? addedDays * 99;

            updateState((prev) => ({
              ...prev,
              user: {
                ...prev.user,
                balanceTournaments: Math.max(
                  nextBalance,
                  (prev.user.balanceTournaments || 0) + addedDays
                ),
                tournamentPassValidDays: (prev.user.tournamentPassValidDays || 0) + addedDays,
                tournamentPassCreatedAt: createdAtIso,
                tournamentPassExpiresAt: newExpiresAtIso,
                tournamentPassPaymentId: details?.paymentId || prev.user.tournamentPassPaymentId,
                tournamentPassOrderId: details?.orderId || prev.user.tournamentPassOrderId,
                tournamentPassAmountPaid: (prev.user.tournamentPassAmountPaid || 0) + paidAmount,
                tournamentPassStatus: 'active',
              },
              tournaments: prev.tournaments.map((t) => {
                if (t.id !== tournament.id) return t;
                const baseStart = t.startDate && t.startDate <= todayStr ? t.startDate : todayStr;
                const extendedDates = expandDateRange(baseStart, newEndDateStr);
                return {
                  ...t,
                  status: 'active',
                  isActive: true,
                  endDate: newEndDateStr,
                  tournamentDates:
                    extendedDates.length > 0 ? extendedDates : t.tournamentDates,
                  validDays: (t.validDays || 0) + addedDays,
                  amountPaid: (t.amountPaid || 0) + paidAmount,
                  paymentId: details?.paymentId || t.paymentId,
                  orderId: details?.orderId || t.orderId,
                  expiresAt: newExpiresAtIso,
                };
              }),
            }));

            setRenewModalOpen(false);
            onToast(
              `"${tournament.name}" renewed for +${addedDays} ${addedDays === 1 ? 'Day' : 'Days'} (₹${paidAmount}). Live scoring unlocked!`
            );
          }}
        />
      )}
    </div>
  );
}
