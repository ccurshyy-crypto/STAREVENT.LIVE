import { memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';
import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  computeCurrentPartnership,
  computeOversBreakdown,
  computePointTableRows,
  computeTournamentStats,
  ensureMatchInningsIntegrity,
  formatOvers,
  getBallPillLabel,
  getCustomTeamColorHex,
  getTeamColorHex,
  getTeamTextColorHex,
  getThemePalette,
  isTournamentExpired,
} from '../../data/cricketSampleData';
import {
  BallEvent,
  CricketSuiteState,
  Player,
  Team,
} from '../../types/cricketSuite';
import { ProScoreboardBar } from './ProScoreboardBar';
import { RollingScoreText } from './RollingScoreText';
import {
  type ScoreboardBottomNeedInfo,
  type ScoreboardPatiBanner,
} from './TataIplScoreboardBar';
import { LightningProScoreboardBar } from './LightningProScoreboardBar';
import {
  LightningProLastBowlerCard,
  LightningProLastWicketCard,
  LightningProMatchSummaryOverlay,
  LightningProNeedCardOverlay,
  LightningProTournamentBar,
  LightningProVersusWithLogoOverlay,
} from './LightningProBroadcastSuite';
import { CarbonRedScoreboardBar } from './CarbonRedScoreboardBar';
import { IsplScoreboardBar } from './IsplScoreboardBar';
import { StarPulseScoreboardBar } from './StarPulseScoreboardBar';
import { Wc16x9ScoreboardBar } from './Wc16x9ScoreboardBar';
import {
  CplLastBowlerCard,
  CplLastWicketCard,
  CplScoreboardBar,
  CplTossStrip,
  CplTournamentBar,
  CplVersusStrip,
} from './CplScoreboardBar';
import { CplFullScreenEventOverlay } from './CplFullScreenEventOverlay';
import { CplMatchSummaryOverlay } from './CplMatchSummaryOverlay';
import { Wc16x9MatchSummaryOverlay } from './Wc16x9MatchSummaryOverlay';
import { Wc16x9VersusStrip } from './Wc16x9VersusStrip';
import {
  Wc16x9BattingCardOverlay,
  Wc16x9LastBowlerCard,
  Wc16x9LastWicketCard,
  Wc16x9TossStrip,
} from './Wc16x9BroadcastSuite';
import {
  Wc16x9BowlingCardOverlay,
  Wc16x9MatchComparisonOverlay,
  Wc16x9MiniBattingCard,
  Wc16x9MiniBowlingCard,
  Wc16x9PlayerPositionOverlay,
  Wc16x9PlayingXIOverlay,
  Wc16x9RunsMapOverlay,
  Wc16x9WagonwheelOverlay,
} from './Wc16x9StatsSuite';
import {
  Wc16x9BottomTickerBar,
  Wc16x9NeedCardOverlay,
  Wc16x9PartnershipCardOverlay,
  Wc16x9TournamentBoundaryBadge,
  Wc16x9TournamentNameBar,
} from './Wc16x9ExtrasSuite';
import {
  StarPulseBothPlayingXIOverlay,
  StarPulseBottomNeedStrip,
  StarPulseLast15BallsStrip,
  StarPulseLastBowlerCard,
  StarPulseLastWicketCard,
  StarPulseMatchSixesStrip,
  StarPulseMatchSummaryOverlay,
  StarPulseNeedBoxCard,
  StarPulsePartnershipStrip,
  StarPulsePlayerOfMatchStrip,
  StarPulseResultStrip,
  StarPulseTossUpdateStrip,
  StarPulseTournamentBanner,
  StarPulseVersusStrip,
  StarPulseVersusWithLogoOverlay,
  mapBallEventsForStarPulse,
} from './StarPulseBroadcastSuite';
import { resolveTeamBrandHex } from './StarPulseThemePalette';
import {
  CarbonRedMatchSummaryOverlay,
  CarbonRedNeedCardOverlay,
  CarbonRedPlayingXIOverlay,
  CarbonRedVersusWithLogoOverlay,
} from './CarbonRedThemeOverlays';
import {
  CarbonRedClassicBattingCard,
  CarbonRedClassicBowlingCard,
  CarbonRedClassicVersusBar,
  CarbonRedMatchComparisonCard,
  CarbonRedMiniBattingCard,
  CarbonRedMiniBowlingCard,
  CarbonRedMiniPartnershipBar,
  CarbonRedStadiumOverlay,
  CarbonRedTournamentBoundaryBadge,
  CarbonRedTournamentRibbon,
} from './CarbonRedBroadcastSuite';
import { BroadcastMatchSummaryCard } from './BroadcastMatchSummaryCard';
import { CarbonRedFullScreenEventOverlay } from './CarbonRedFullScreenEventOverlay';
import { type PaidThemeId } from '../../lib/worldCupUnlock';
import { useIndicTextAutoFix } from '../../lib/indicText';

interface BroadcastOverlayCanvasProps {
  state: CricketSuiteState | null;
  matchId?: string;
  bgMode?: 'transparent' | 'green';
  worldCupUnlocked?: boolean;
  unlockedThemes?: Record<PaidThemeId, boolean>;
  carbonRedUnlocked?: boolean;
  lightningUnlocked?: boolean;
  isplUnlocked?: boolean;
  starPulseUnlocked?: boolean;
  cplUnlocked?: boolean;
}

const SUMMARY_STAGE_WIDTH = 1280;
const SUMMARY_STAGE_HEIGHT = 720;

function CenteredMatchSummaryStage({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setScale(Math.min(w / SUMMARY_STAGE_WIDTH, h / SUMMARY_STAGE_HEIGHT));
      }
    };
    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden pointer-events-none select-none"
    >
      <div
        className="relative shrink-0 flex items-center justify-center"
        style={{
          width: SUMMARY_STAGE_WIDTH,
          height: SUMMARY_STAGE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'center center',
        }}
      >
        <div className="w-[980px] max-w-[92%]">{children}</div>
      </div>
    </div>
  );
}

const SEEN_CANVAS_TRANSITION_KEY = 'starevent_seen_canvas_transitions_v1';
const MAX_SEEN_CANVAS_KEYS = 60;
const CANVAS_MOUNT_HYDRATION_MS = 2500;
const CANVAS_STATE_HYDRATION_MS = 1500;

let seenCanvasTransitionsCache: Set<string> | null = null;

function readSeenCanvasTransitions(): string[] {
  if (seenCanvasTransitionsCache) {
    return Array.from(seenCanvasTransitionsCache);
  }
  if (typeof window === 'undefined') {
    seenCanvasTransitionsCache = new Set();
    return [];
  }
  try {
    const raw =
      window.localStorage.getItem(SEEN_CANVAS_TRANSITION_KEY) ??
      window.sessionStorage.getItem(SEEN_CANVAS_TRANSITION_KEY);
    if (!raw) {
      seenCanvasTransitionsCache = new Set();
      return [];
    }
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
    seenCanvasTransitionsCache = new Set(list.slice(-MAX_SEEN_CANVAS_KEYS));
    return Array.from(seenCanvasTransitionsCache);
  } catch {
    seenCanvasTransitionsCache = new Set();
    return [];
  }
}

function hasSeenCanvasTransition(eventKey: string): boolean {
  if (!eventKey) return false;
  if (!seenCanvasTransitionsCache) {
    readSeenCanvasTransitions();
  }
  return Boolean(seenCanvasTransitionsCache?.has(eventKey));
}

function markSeenCanvasTransition(eventKey: string): void {
  if (typeof window === 'undefined' || !eventKey) return;
  try {
    const existing = readSeenCanvasTransitions().filter((k) => k !== eventKey);
    existing.push(eventKey);
    const trimmed = existing.slice(-MAX_SEEN_CANVAS_KEYS);
    seenCanvasTransitionsCache = new Set(trimmed);
    const serialized = JSON.stringify(trimmed);
    window.localStorage.setItem(SEEN_CANVAS_TRANSITION_KEY, serialized);
    window.sessionStorage.setItem(SEEN_CANVAS_TRANSITION_KEY, serialized);
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export const BroadcastOverlayCanvas = memo(function BroadcastOverlayCanvas({
  state,
  matchId,
  bgMode = 'transparent',
  carbonRedUnlocked,
  lightningUnlocked,
  isplUnlocked,
  starPulseUnlocked,
  cplUnlocked,
}: BroadcastOverlayCanvasProps) {
  const overlayRootRef = useRef<HTMLDivElement | null>(null);
  const [visibleTransitionId, setVisibleTransitionId] = useState<number | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const stateHydratedAtRef = useRef<number | null>(null);
  const lastSeenTransitionKeyRef = useRef<string>('');

  useIndicTextAutoFix(overlayRootRef, [state, matchId, visibleTransitionId]);

  const hasState = Boolean(state);
  const activeTransition = state?.overlay?.activeTransition ?? null;
  const activeTransitionId = activeTransition?.id ?? 0;
  const activeTransitionNonce = activeTransition?.nonce ?? '';
  const activeTransitionType = activeTransition?.type ?? '';

  useEffect(() => {
    const now = Date.now();
    const isFirstHydratedState = hasState && stateHydratedAtRef.current === null;
    if (isFirstHydratedState) {
      stateHydratedAtRef.current = now;
    }

    if (!activeTransitionId || !activeTransitionType) {
      setVisibleTransitionId(null);
      return;
    }

    const eventKey = `${activeTransitionId}:${activeTransitionNonce}:${activeTransitionType}`;
    if (eventKey === lastSeenTransitionKeyRef.current || hasSeenCanvasTransition(eventKey)) {
      lastSeenTransitionKeyRef.current = eventKey;
      setVisibleTransitionId(null);
      return;
    }

    lastSeenTransitionKeyRef.current = eventKey;
    markSeenCanvasTransition(eventKey);

    // Never replay a pre-existing transition present on initial load/refresh
    if (isFirstHydratedState) {
      setVisibleTransitionId(null);
      return;
    }

    const withinMountHydration = now - mountedAtRef.current < CANVAS_MOUNT_HYDRATION_MS;
    const withinInitialStateHydration =
      stateHydratedAtRef.current === null ||
      now - stateHydratedAtRef.current < CANVAS_STATE_HYDRATION_MS;
    const isFreshSameDevicePostMountEvent =
      activeTransitionId >= mountedAtRef.current + 150 && activeTransitionId <= now + 1500;

    if ((withinMountHydration || withinInitialStateHydration) && !isFreshSameDevicePostMountEvent) {
      setVisibleTransitionId(null);
      return;
    }

    setVisibleTransitionId(activeTransitionId);
    const timer = window.setTimeout(() => {
      setVisibleTransitionId(null);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [hasState, activeTransitionId, activeTransitionNonce, activeTransitionType]);

  const match = useMemo(() => {
    if (!state) return undefined;
    const matchesList = Array.isArray(state.matches) ? state.matches : [];
    if (matchesList.length === 0) return undefined;
    let resolved: (typeof matchesList)[number] | undefined;
    if (matchId) {
      const targetLower = matchId.trim().toLowerCase();
      resolved =
        matchesList.find((m) => m?.id === matchId) ??
        matchesList.find((m) => m?.id?.toLowerCase() === targetLower);
    }
    if (!resolved) {
      const activeLower = (state.activeMatchId || '').trim().toLowerCase();
      resolved =
        matchesList.find((m) => m?.id === state.activeMatchId) ??
        (activeLower
          ? matchesList.find((m) => m?.id?.toLowerCase() === activeLower)
          : undefined) ??
        matchesList[0];
    }
    return resolved ? ensureMatchInningsIntegrity(resolved) : undefined;
  }, [state, matchId]);

  const teamMap = useMemo(() => {
    const safeTeams = Array.isArray(state?.teams) ? state.teams : [];
    return new Map(safeTeams.filter((t) => t && t.id).map((t) => [t.id, t]));
  }, [state?.teams]);

  const playerByIdMap = useMemo(() => {
    const map = new Map<string, { player?: Player; team?: Team }>();
    const teamsList = Array.isArray(state?.teams) ? state.teams : [];
    for (let i = 0; i < teamsList.length; i++) {
      const t = teamsList[i];
      const players = Array.isArray(t?.players) ? t.players : [];
      for (let j = 0; j < players.length; j++) {
        const p = players[j];
        if (p?.id) map.set(p.id, { player: p, team: t });
      }
    }
    return map;
  }, [state?.teams]);

  const activeInnIdx = match?.currentInningsIndex === 1 ? 1 : 0;
  const activeInn = match ? match.innings[activeInnIdx] : undefined;
  const inn1 = match?.innings[0];
  const inn2 = match?.innings[1];
  const batTeam = activeInn ? teamMap.get(activeInn.battingTeamId) : undefined;
  const bowlTeam = activeInn ? teamMap.get(activeInn.bowlingTeamId) : undefined;
  const team1 = match ? teamMap.get(match.team1Id) : undefined;
  const team2 = match ? teamMap.get(match.team2Id) : undefined;
  const inn1BatTeam = inn1 ? teamMap.get(inn1.battingTeamId) : undefined;
  const inn1BowlTeam = inn1 ? teamMap.get(inn1.bowlingTeamId) : undefined;

  const battingCard = useMemo(
    () => (activeInn ? computeBattingCard(activeInn, batTeam) : []),
    [activeInn, batTeam]
  );
  const bowlingCard = useMemo(
    () => (activeInn ? computeBowlingCard(activeInn, bowlTeam) : []),
    [activeInn, bowlTeam]
  );
  const inn1BatCard = useMemo(
    () => (inn1 ? computeBattingCard(inn1, inn1BatTeam) : []),
    [inn1, inn1BatTeam]
  );
  const inn1BowlCard = useMemo(
    () => (inn1 ? computeBowlingCard(inn1, inn1BowlTeam) : []),
    [inn1, inn1BowlTeam]
  );
  const partnership = useMemo(
    () =>
      activeInn
        ? computeCurrentPartnership(activeInn)
        : { runs: 0, balls: 0, fours: 0, sixes: 0 },
    [activeInn]
  );
  const currentOverIdx = activeInn ? Math.floor(activeInn.legalBalls / 6) : 0;
  const thisOverBalls = useMemo(
    () => (activeInn ? activeInn.balls.filter((b) => b.over === currentOverIdx) : []),
    [activeInn, currentOverIdx]
  );
  const last15Balls = useMemo(
    () => (activeInn ? activeInn.balls.slice(-15) : []),
    [activeInn]
  );

  const bgStyle = { background: bgMode === 'green' ? '#00B140' : 'transparent' };

  if (!state) {
    return (
      <div
        className="w-full h-full select-none overflow-hidden"
        style={bgStyle}
        aria-label="Broadcast overlay canvas"
      />
    );
  }

  const safeTournaments = Array.isArray(state.tournaments) ? state.tournaments : [];
  const safeMatches = Array.isArray(state.matches) ? state.matches : [];
  const safeFieldPositions = Array.isArray(state.fieldPositions) ? state.fieldPositions : [];
  const safeUser = state.user;
  const rawOverlay = state.overlay;
  const overlay = {
    ...rawOverlay,
    bottomScoreMode: rawOverlay?.bottomScoreMode || 'Score',
    mainCard: rawOverlay?.mainCard ?? { kind: 'NONE' as const },
  };

  const activeMatchTournament = match
    ? safeTournaments.find((t) => t?.id === match.tournamentId)
    : undefined;
  if (
    activeMatchTournament &&
    activeMatchTournament.status === 'expired' &&
    isTournamentExpired(activeMatchTournament) &&
    match?.status !== 'live'
  ) {
    return (
      <div
        className="w-full h-full select-none overflow-hidden"
        style={bgStyle}
        aria-label="Broadcast overlay canvas (tournament expired)"
      />
    );
  }

  const requestedThemeId = safeUser?.userTheme;
  const isRequestedCarbonLocked =
    requestedThemeId === 'carbon-red-pro' && carbonRedUnlocked === false;
  const isRequestedLightningLocked =
    requestedThemeId === 'lightning-pro' && lightningUnlocked === false;
  const isRequestedIsplLocked =
    requestedThemeId === 'ispl-pro' && isplUnlocked === false;
  const isRequestedStarPulseLocked =
    requestedThemeId === 'star-pulse-pro' && starPulseUnlocked === false;
  const isRequestedCplLocked =
    requestedThemeId === 'cpl-pro' && cplUnlocked === false;

  const effectiveThemeId = isRequestedCarbonLocked
    ? lightningUnlocked === false
      ? 'locked'
      : 'lightning-pro'
    : isRequestedLightningLocked
      ? carbonRedUnlocked === true
        ? 'carbon-red-pro'
        : 'locked'
      : isRequestedIsplLocked || isRequestedStarPulseLocked || isRequestedCplLocked
        ? lightningUnlocked === false
          ? carbonRedUnlocked === true
            ? 'carbon-red-pro'
            : 'locked'
          : 'lightning-pro'
        : requestedThemeId;

  if (effectiveThemeId === 'locked') {
    return (
      <div
        className="w-full h-full select-none overflow-hidden"
        style={bgStyle}
        aria-label="Broadcast overlay canvas (theme locked)"
      />
    );
  }
  const theme = getThemePalette(effectiveThemeId, safeUser?.customThemeColors);
  const useLightningProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'lightning-pro' || Boolean(theme.barStyle?.isLightningPro));
  const useCarbonRedProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'carbon-red-pro' || Boolean(theme.barStyle?.isCarbonRedPro));
  const useIsplProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'ispl-pro' || Boolean(theme.barStyle?.isIsplPro));
  const useStarPulseProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'star-pulse-pro' || Boolean(theme.barStyle?.isStarPulsePro));
  const useWc16x9ProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'wc-16x9-pro' || Boolean(theme.barStyle?.isWc16x9Pro));
  const useCplProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'cpl-pro' || Boolean(theme.barStyle?.isCplPro));
  const isWideOrNoBallTransition = Boolean(
    activeTransition &&
      (activeTransition.type === 'Wide' || activeTransition.type === 'Noball')
  );
  const showTransition =
    activeTransition !== null &&
    visibleTransitionId === activeTransition.id &&
    (!isWideOrNoBallTransition || Boolean(overlay.fullScreenEventOverlay));
  const isMatchSummaryActive = Boolean(
    match &&
      overlay.mainCard.kind === 'MATCH_STATS' &&
      overlay.mainCard.mode === 'Match Summary'
  );
  const isCarbonRedFullScreenCardActive = Boolean(
    match &&
      overlay.mainCard.kind === 'MATCH_STATS' &&
      (overlay.mainCard.mode === 'Match Summary' ||
        overlay.mainCard.mode === '1st inn Batting card' ||
        overlay.mainCard.mode === 'Batting card' ||
        overlay.mainCard.mode === 'Mini Batting card' ||
        overlay.mainCard.mode === '1st inn Bowling card' ||
        overlay.mainCard.mode === 'Bowling card' ||
        overlay.mainCard.mode === 'Mini Bowling card' ||
        overlay.mainCard.mode === '1st Inn Wagonwheel' ||
        overlay.mainCard.mode === '2nd Inn Wagonwheel' ||
        overlay.mainCard.mode === 'Player Position' ||
        overlay.mainCard.mode === '1st Inn Runs Map' ||
        overlay.mainCard.mode === '2nd Inn Runs Map' ||
        overlay.mainCard.mode === '1st Inn Runs Wagonwheel' ||
        overlay.mainCard.mode === '2nd Inn Runs Wagonwheel' ||
        overlay.mainCard.mode === 'Match Comparison' ||
        overlay.mainCard.mode === 'Both Playing XI' ||
        overlay.mainCard.mode === 'Batting Playing XI' ||
        overlay.mainCard.mode === 'Bowling Playing XI')
  );
  const isCarbonRedVersusWithLogoActive = Boolean(
    !useStarPulseProPatti &&
      !useWc16x9ProPatti &&
      !useCplProPatti &&
      !useLightningProPatti &&
      overlay.bottomScoreMode === 'Versus With Logo' &&
      overlay.mainCard.kind === 'NONE' &&
      !showTransition
  );
  const isLightningProVersusWithLogoActive = Boolean(
    useLightningProPatti &&
      overlay.bottomScoreMode === 'Versus With Logo' &&
      overlay.mainCard.kind === 'NONE' &&
      !showTransition
  );
  const isCarbonRedNeedCardActive = Boolean(
    !useStarPulseProPatti &&
      !useWc16x9ProPatti &&
      !useCplProPatti &&
      !useLightningProPatti &&
      match &&
      overlay.bottomScoreMode === 'Need' &&
      overlay.mainCard.kind === 'NONE' &&
      !showTransition
  );
  const isLightningProNeedCardActive = Boolean(
    useLightningProPatti &&
      match &&
      overlay.bottomScoreMode === 'Need' &&
      overlay.mainCard.kind === 'NONE' &&
      !showTransition
  );
  const isCarbonRedFullScreenEventActive = Boolean(
    overlay.fullScreenEventOverlay &&
      showTransition &&
      activeTransition
  );
  const isStarPulseFullScreenCardActive = Boolean(
    useStarPulseProPatti &&
      match &&
      overlay.mainCard.kind === 'MATCH_STATS' &&
      (overlay.mainCard.mode === 'Match Summary' ||
        overlay.mainCard.mode === 'Both Playing XI' ||
        overlay.mainCard.mode === 'Batting Playing XI' ||
        overlay.mainCard.mode === 'Bowling Playing XI')
  );
  const isStarPulsePotmStripActive = Boolean(
    useStarPulseProPatti &&
      match &&
      overlay.mainCard.kind === 'PLAYER_OF_MATCH'
  );
  const isStarPulseVersusWithLogoActive = Boolean(
    useStarPulseProPatti &&
      overlay.bottomScoreMode === 'Versus With Logo' &&
      overlay.mainCard.kind === 'NONE' &&
      !showTransition
  );
  const isStarPulseNeedCardActive = Boolean(
    useStarPulseProPatti &&
      match &&
      overlay.bottomScoreMode === 'Need' &&
      overlay.mainCard.kind === 'NONE' &&
      !showTransition
  );

  const isCompletelyEmpty =
    overlay.bottomScoreMode === 'EMPTY' &&
    overlay.mainCard.kind === 'NONE' &&
    !showTransition;

  if (isCompletelyEmpty) {
    return (
      <div
        className="w-full h-full select-none overflow-hidden"
        style={bgStyle}
        aria-label="Empty broadcast overlay canvas"
      />
    );
  }

  const tournament = safeTournaments.find(
    (t) => t?.id === (match?.tournamentId || state.activeTournamentId)
  );

  const striker = battingCard.find((b) => b.playerId === activeInn?.strikerId);
  const nonStriker = battingCard.find((b) => b.playerId === activeInn?.nonStrikerId);
  const bowler = bowlingCard.find((b) => b.playerId === activeInn?.bowlerId);

  const lastFowEntry =
    activeInn && Array.isArray(activeInn.fallOfWickets) && activeInn.fallOfWickets.length > 0
      ? activeInn.fallOfWickets[activeInn.fallOfWickets.length - 1]
      : null;
  const lastDismissedBatter = lastFowEntry
    ? battingCard.find((b) => b.playerId === lastFowEntry.playerId) ?? null
    : null;
  const batter1Dimmed = Boolean(!striker && lastDismissedBatter);
  const batter2Dimmed = Boolean(!nonStriker && !batter1Dimmed && lastDismissedBatter);
  const displayBatter1 = striker ?? (batter1Dimmed ? lastDismissedBatter : undefined);
  const displayBatter2 = nonStriker ?? (batter2Dimmed ? lastDismissedBatter : undefined);

  const crr = activeInn ? calcRunRate(activeInn.runs, activeInn.legalBalls) : '0.00';
  const maxBalls = activeInn ? activeInn.maxOvers * 6 : 36;
  const remBalls = activeInn ? Math.max(0, maxBalls - activeInn.legalBalls) : 0;
  const target =
    match && match.currentInningsIndex === 1
      ? activeInn?.target ?? (inn1 ? inn1.runs + 1 : null)
      : activeInn?.target ?? null;
  const needRuns =
    target !== null && activeInn ? Math.max(0, target - activeInn.runs) : null;
  const rrr =
    needRuns !== null && remBalls > 0
      ? ((needRuns * 6) / remBalls).toFixed(2)
      : '0.00';

  const findPlayerById = (pid: string): { player?: Player; team?: Team } =>
    playerByIdMap.get(pid) ?? {};

  const renderTeamBadge = (team: Team | undefined, size = 'w-9 h-9') => {
    if (!overlay.showTeamLogo) return null;
    if (team?.logoUrl) {
      return (
        <img
          src={team.logoUrl}
          alt={team.shortName}
          referrerPolicy="no-referrer"
          className={`${size} object-contain shrink-0`}
        />
      );
    }
    return (
      <div
        className={`${size} rounded-full flex items-center justify-center font-display font-black text-xs border-2 border-white/60 shrink-0`}
        style={{
          background: team?.customColor ? getTeamColorHex(team) : theme.secondary,
          color: team?.customColor ? getTeamTextColorHex(team) : '#FFFFFF',
        }}
      >
        {(team?.shortName || 'TM').slice(0, 3)}
      </div>
    );
  };

  const renderBallDot = (b: BallEvent) => {
    const label = getBallPillLabel(b);
    let bg = '#1E293B';
    let color = '#FFFFFF';
    if (b.isWicket) {
      bg = '#DC2626';
    } else if (b.isBoundary6) {
      bg = '#7C3AED';
      color = '#FFFFFF';
    } else if (b.isBoundary4) {
      bg = '#FACC15';
      color = '#0F172A';
    } else if (b.extraType !== 'none') {
      bg = '#16A34A';
      color = '#FFFFFF';
    }
    return (
      <span
        key={b.id}
        className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-full text-[11px] font-black shadow-xs"
        style={{ background: bg, color }}
      >
        {label}
      </span>
    );
  };

  const renderWagonWheelSvg = (balls: BallEvent[], title: string) => (
    <div className="flex flex-col items-center gap-3">
      <p className="text-xs font-bold uppercase tracking-widest text-white/80">{title}</p>
      <svg viewBox="0 0 240 240" className="w-56 h-56 drop-shadow-lg">
        <circle cx="120" cy="120" r="112" fill="#15803D" stroke="#FFFFFF" strokeWidth="3" />
        <circle
          cx="120"
          cy="120"
          r="64"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeDasharray="4 4"
          opacity="0.7"
        />
        <rect x="115" y="102" width="10" height="36" rx="2" fill="#E5C07B" />
        {balls
          .filter((b) => b.runsOffBat > 0)
          .map((b) => {
            const rad = (b.wagonAngle * Math.PI) / 180;
            const len = b.wagonDistance * 105;
            const x2 = 120 + Math.cos(rad) * len;
            const y2 = 120 + Math.sin(rad) * len;
            const stroke = b.isBoundary6
              ? '#FACC15'
              : b.isBoundary4
                ? '#38BDF8'
                : '#FFFFFF';
            return (
              <line
                key={b.id}
                x1="120"
                y1="120"
                x2={x2}
                y2={y2}
                stroke={stroke}
                strokeWidth={b.isBoundary6 ? 3 : b.isBoundary4 ? 2.5 : 1.5}
                strokeLinecap="round"
                opacity="0.92"
              />
            );
          })}
      </svg>
      <div className="flex items-center gap-4 text-[11px] font-bold text-white/90">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-1 bg-[#FACC15] inline-block" /> 6s
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-1 bg-[#38BDF8] inline-block" /> 4s
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-1 bg-white inline-block" /> 1s-3s
        </span>
      </div>
    </div>
  );

  const renderMainCard = () => {
    const card = overlay.mainCard;
    if (card.kind === 'NONE') return null;

    const CardShell = ({
      title,
      subtitle,
      children,
      wide = true,
    }: {
      title: string;
      subtitle?: string;
      children: React.ReactNode;
      wide?: boolean;
    }) => (
      <div className="absolute inset-0 flex items-center justify-center px-8 pb-24 pt-12 pointer-events-none">
        <div
          key={useCarbonRedProPatti ? `cr-card-${title}` : undefined}
          className={`relative ${wide ? 'w-full max-w-4xl' : 'w-full max-w-2xl'} rounded-2xl overflow-hidden shadow-2xl border-2 ${
            useCarbonRedProPatti ? 'cr-anim-lw-card' : ''
          }`}
          style={{
            background: `${theme.surface}F2`,
            borderColor: theme.accent,
          }}
        >
          {useCarbonRedProPatti && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.8) 35%, rgba(255,255,255,0.88) 55%, transparent 100%)',
              }}
            />
          )}
          <div
            className="relative overflow-hidden px-6 py-3.5 flex items-center justify-between gap-4"
            style={{
              background: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary})`,
            }}
          >
            <div className="relative z-10">
              <h2 className="font-display font-black text-lg sm:text-xl text-white uppercase tracking-wide drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs font-semibold text-amber-100/85">{subtitle}</p>
              )}
            </div>
            <span
              className="relative z-10 px-3 py-1 rounded-md text-[11px] font-black uppercase tracking-wider text-[#070B28] shadow-sm"
              style={{
                background: theme.accent,
              }}
            >
              {tournament?.shortName || safeUser?.channelTitle || 'LIVE'}
            </span>
          </div>
          <div className="relative z-10 p-5 text-white">{children}</div>
        </div>
      </div>
    );

    // Custom Message & Highlight render directly on the active scoreboard pati (renderBottomBar)
    if (card.kind === 'CUSTOM_MESSAGE') {
      return null;
    }

    if (card.kind === 'POINTS_TABLE') {
      const rows = computePointTableRows(state, tournament?.id).filter((r) =>
        card.groupId === 'ALL' ? true : r.groupId === card.groupId
      );
      const grpName =
        card.groupId === 'ALL'
          ? 'All Teams'
          : state.groups.find((g) => g.id === card.groupId)?.name || 'Group';
      return (
        <CardShell
          title={`POINTS TABLE — ${grpName}`}
          subtitle={tournament?.name}
        >
          <table className="w-full text-sm">
            <thead>
              <tr
                className="text-xs uppercase border-b border-white/20"
                style={{ color: theme.accent }}
              >
                <th className="py-2 text-left">Team</th>
                <th className="py-2 text-right">P</th>
                <th className="py-2 text-right">W</th>
                <th className="py-2 text-right">L</th>
                <th className="py-2 text-right">NRR</th>
                <th className="py-2 text-right">PTS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {rows.slice(0, 8).map((r, i) => (
                <tr key={r.teamId}>
                  <td className="py-2 font-bold">
                    {i + 1}. {r.teamName}
                  </td>
                  <td className="py-2 text-right tabular-nums">{r.played}</td>
                  <td className="py-2 text-right tabular-nums">{r.won}</td>
                  <td className="py-2 text-right tabular-nums">{r.lost}</td>
                  <td className="py-2 text-right tabular-nums">
                    {r.nrr >= 0 ? `+${r.nrr.toFixed(3)}` : r.nrr.toFixed(3)}
                  </td>
                  <td
                    className="py-2 text-right font-black tabular-nums"
                    style={{ color: theme.accent }}
                  >
                    {r.points}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-white/60">
                    No teams in points table yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardShell>
      );
    }

    if (card.kind === 'TOURNAMENT_STATS') {
      const stats = computeTournamentStats(state, tournament?.id);
      const sorted = [...stats].sort((a, b) => {
        if (card.mode === 'T10 wickets') return b.wickets - a.wickets;
        if (card.mode === 'T10 6s') return b.sixes - a.sixes;
        if (card.mode === 'T10 4s') return b.fours - a.fours;
        if (card.mode === 'T10 Highest Scorer') return b.highestScore - a.highestScore;
        if (card.mode === 'T10 Valuable Player') return b.mvpPoints - a.mvpPoints;
        return b.runs - a.runs;
      });
      return (
        <CardShell title={card.mode.toUpperCase()} subtitle={tournament?.name}>
          <table className="w-full text-sm">
            <thead>
              <tr
                className="text-xs uppercase border-b border-white/20"
                style={{ color: theme.accent }}
              >
                <th className="py-2 text-left">Player</th>
                <th className="py-2 text-left">Team</th>
                <th className="py-2 text-right">M</th>
                <th className="py-2 text-right">Runs</th>
                <th className="py-2 text-right">Wkts</th>
                <th className="py-2 text-right">4s/6s</th>
                <th className="py-2 text-right">Highlight</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {sorted.slice(0, 8).map((s, idx) => (
                <tr key={s.playerId}>
                  <td className="py-2 font-bold">
                    {idx + 1}. {s.playerName}
                  </td>
                  <td className="py-2 text-white/75">{s.teamShort}</td>
                  <td className="py-2 text-right tabular-nums">{s.matches}</td>
                  <td className="py-2 text-right tabular-nums">{s.runs}</td>
                  <td className="py-2 text-right tabular-nums">{s.wickets}</td>
                  <td className="py-2 text-right tabular-nums">
                    {s.fours}/{s.sixes}
                  </td>
                  <td
                    className="py-2 text-right font-black tabular-nums"
                    style={{ color: theme.accent }}
                  >
                    {card.mode === 'T10 wickets'
                      ? `${s.wickets}W`
                      : card.mode === 'T10 6s'
                        ? `${s.sixes} Sixes`
                        : card.mode === 'T10 4s'
                          ? `${s.fours} Fours`
                          : card.mode === 'T10 Highest Scorer'
                            ? `${s.highestScore}*`
                            : card.mode === 'T10 Valuable Player'
                              ? `${s.mvpPoints} pts`
                              : `${s.runs} runs`}
                  </td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-white/60">
                    No tournament match statistics recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardShell>
      );
    }

    if (card.kind === 'DAY_WISE') {
      const dayMatches = safeMatches.filter(
        (m) => (m?.dayLabel || '').toLowerCase() === (card.day || '').toLowerCase()
      );
      return (
        <CardShell title={`DAYWISE STATS — ${card.day}`} subtitle={tournament?.name}>
          <div className="space-y-2.5">
            {dayMatches.length === 0 ? (
              <p className="text-center py-6 text-white/70">
                No matches scheduled under {card.day}.
              </p>
            ) : (
              dayMatches.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between px-4 py-3 rounded-xl bg-white/10"
                >
                  <div>
                    <p className="font-bold text-sm">
                      {teamMap.get(m.team1Id)?.name} vs {teamMap.get(m.team2Id)?.name}
                    </p>
                    <p className="text-xs text-white/70">
                      {m.matchLabel} · {m.resultText}
                    </p>
                  </div>
                  <div className="text-right font-black text-sm tabular-nums">
                    <div>
                      {teamMap.get(m.innings[0].battingTeamId)?.shortName}{' '}
                      {m.innings[0].runs}/{m.innings[0].wickets}
                    </div>
                    <div>
                      {teamMap.get(m.innings[1].battingTeamId)?.shortName}{' '}
                      {m.innings[1].runs}/{m.innings[1].wickets}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardShell>
      );
    }

    if (card.kind === 'PLAYER_OF_MATCH') {
      const targetPid = card.playerId || match?.playerOfMatchId || '';
      const { player, team } = findPlayerById(targetPid);
      const tourStat = computeTournamentStats(state, tournament?.id).find(
        (s) => s.playerId === targetPid
      );
      if (useStarPulseProPatti && match) {
        const oppTeam = team?.id === team1?.id ? team2 : team1;
        const mBat =
          inn1BatCard.find((r) => r.playerId === targetPid) ||
          battingCard.find((r) => r.playerId === targetPid);
        const mBowl =
          inn1BowlCard.find((r) => r.playerId === targetPid) ||
          bowlingCard.find((r) => r.playerId === targetPid);
        const mainStat =
          mBat && mBat.runs > 0
            ? `${mBat.runs} (${mBat.balls})`
            : mBowl && mBowl.wickets > 0
              ? `${mBowl.wickets}-${mBowl.runs} (${mBowl.overs})`
              : tourStat
                ? `${tourStat.runs} R · ${tourStat.wickets} W`
                : 'MATCH HERO';
        const subStats =
          mBat && mBat.runs > 0
            ? `4s: ${mBat.fours}  ·  6s: ${mBat.sixes}  ·  SR: ${mBat.sr}`
            : tourStat
              ? `4s: ${tourStat.fours}  ·  6s: ${tourStat.sixes}  ·  W: ${tourStat.wickets}`
              : undefined;
        return (
          <StarPulsePlayerOfMatchStrip
            playerName={player?.name || 'PLAYER OF THE MATCH'}
            teamName={team?.name || tournament?.name || 'STAR EVENT LIVE'}
            mainStat={mainStat}
            subStats={subStats}
            matchLabel={match.matchLabel}
            team={team}
            oppTeam={oppTeam}
            showTeamLogo={overlay.showTeamLogo}
            leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
            rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
          />
        );
      }
      return (
        <CardShell
          title="PLAYER OF THE MATCH"
          subtitle={match?.matchLabel || tournament?.name}
          wide={false}
        >
          <div className="flex items-center gap-5 py-3">
            {useIsplProPatti && overlay.showPlayerPhoto && player?.photoUrl ? (
              <img
                src={player.photoUrl}
                alt={player.name}
                referrerPolicy="no-referrer"
                className="w-24 h-24 rounded-2xl object-cover border-2 border-white/60"
              />
            ) : (
              <div
                className="w-24 h-24 rounded-2xl flex items-center justify-center font-display font-black text-3xl text-slate-950"
                style={{ background: theme.accent }}
              >
                {(player?.name || 'P').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="space-y-1">
              <p className="text-2xl font-display font-black text-white">
                {player?.name || 'Select Player of the Match'}
              </p>
              <p className="text-sm font-bold" style={{ color: theme.accent }}>
                {team?.name || 'Tournament Squad'}
              </p>
              {card.display === 'Stats' && tourStat && (
                <p className="text-sm text-white/90 pt-1">
                  Runs: <strong>{tourStat.runs}</strong> · 4s/6s:{' '}
                  <strong>
                    {tourStat.fours}/{tourStat.sixes}
                  </strong>{' '}
                  · Wickets: <strong>{tourStat.wickets}</strong>
                </p>
              )}
            </div>
          </div>
        </CardShell>
      );
    }

    if (
      card.kind === 'BATSMAN_STATS' ||
      card.kind === 'BOWLER_STATS' ||
      card.kind === 'TEAM_PLAYER_STATS'
    ) {
      const pid = card.playerId;
      const { player, team } = findPlayerById(pid);
      const agg = computeTournamentStats(state, tournament?.id).find(
        (s) => s.playerId === pid
      );
      const modeTitle =
        card.kind === 'TEAM_PLAYER_STATS'
          ? `${card.category.toUpperCase()} · ${card.mode}`
          : card.mode.toUpperCase();

      if (
        card.kind === 'BATSMAN_STATS' &&
        (card.mode === 'Wagon Wheel' || card.mode === 'Tournament Wagon Wheel')
      ) {
        const playerBalls = (activeInn?.balls ?? []).filter((b) => b.strikerId === pid);
        return (
          <CardShell
            title={`${player?.name || 'Batsman'} — ${card.mode}`}
            subtitle={team?.name}
            wide={false}
          >
            {renderWagonWheelSvg(playerBalls, `${player?.name || 'Batsman'} Shot Map`)}
          </CardShell>
        );
      }

      return (
        <CardShell
          title={`${player?.name || 'Player'} — ${modeTitle}`}
          subtitle={team?.name || tournament?.name}
          wide={false}
        >
          <div className="flex items-center gap-5">
            {useIsplProPatti && overlay.showPlayerPhoto && player?.photoUrl ? (
              <img
                src={player.photoUrl}
                alt={player.name}
                referrerPolicy="no-referrer"
                className="w-20 h-20 rounded-xl object-cover border-2 border-white/50 shrink-0"
              />
            ) : (
              <div
                className="w-20 h-20 rounded-xl flex items-center justify-center font-display font-black text-2xl text-slate-950 shrink-0"
                style={{ background: theme.accent }}
              >
                #{player?.jerseyNo ?? 1}
              </div>
            )}
            <div className="grid grid-cols-4 gap-3 flex-1 text-center">
              <div className="rounded-lg bg-white/10 p-2.5">
                <p className="text-[11px] text-white/70">MATCHES</p>
                <p className="text-xl font-black tabular-nums">{agg?.matches ?? 0}</p>
              </div>
              <div className="rounded-lg bg-white/10 p-2.5">
                <p className="text-[11px] text-white/70">RUNS</p>
                <p className="text-xl font-black tabular-nums">{agg?.runs ?? 0}</p>
              </div>
              <div className="rounded-lg bg-white/10 p-2.5">
                <p className="text-[11px] text-white/70">WICKETS</p>
                <p className="text-xl font-black tabular-nums">{agg?.wickets ?? 0}</p>
              </div>
              <div className="rounded-lg bg-white/10 p-2.5">
                <p className="text-[11px] text-white/70">4s / 6s</p>
                <p className="text-xl font-black tabular-nums">
                  {agg?.fours ?? 0}/{agg?.sixes ?? 0}
                </p>
              </div>
            </div>
          </div>
        </CardShell>
      );
    }

    if (card.kind === 'GRAPHS' && match) {
      const ov1 = computeOversBreakdown(match.innings[0]);
      const ov2 = computeOversBreakdown(match.innings[1]);
      const maxOv = Math.max(match.oversPerInnings, ov1.length, ov2.length, 1);
      const maxBar = Math.max(
        18,
        ...ov1.map((o) => o.runsInOver),
        ...ov2.map((o) => o.runsInOver)
      );
      const maxCum = Math.max(
        40,
        match.innings[0].runs,
        match.innings[1].runs
      );

      return (
        <CardShell
          title={card.mode === 'manhatt' ? 'MANHATTAN RUNS PER OVER' : 'WORM RUN PROGRESSION'}
          subtitle={`${teamMap.get(match.innings[0].battingTeamId)?.shortName || 'Inn 1'} vs ${teamMap.get(match.innings[1].battingTeamId)?.shortName || 'Inn 2'}`}
        >
          {card.mode === 'manhatt' ? (
            <div className="h-52 flex items-end gap-2 pt-4 pb-2 px-2">
              {Array.from({ length: maxOv }).map((_, idx) => {
                const r1 = ov1.find((o) => o.overNumber === idx + 1)?.runsInOver ?? 0;
                const r2 = ov2.find((o) => o.overNumber === idx + 1)?.runsInOver ?? 0;
                return (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                    <div className="w-full flex items-end justify-center gap-1 flex-1">
                      <div
                        className="w-3 rounded-t"
                        style={{
                          height: `${Math.max(4, (r1 / maxBar) * 100)}%`,
                          background: theme.accent,
                        }}
                      />
                      <div
                        className="w-3 rounded-t"
                        style={{
                          height: `${Math.max(4, (r2 / maxBar) * 100)}%`,
                          background: theme.secondary,
                        }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-white/75">O{idx + 1}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <svg viewBox="0 0 600 220" className="w-full h-52">
              <line x1="40" y1="190" x2="580" y2="190" stroke="#FFFFFF" strokeOpacity="0.3" />
              <line x1="40" y1="20" x2="40" y2="190" stroke="#FFFFFF" strokeOpacity="0.3" />
              {ov1.length > 0 && (
                <polyline
                  fill="none"
                  stroke={theme.accent}
                  strokeWidth="4"
                  points={[
                    '40,190',
                    ...ov1.map((o) => {
                      const x = 40 + (o.overNumber / maxOv) * 530;
                      const y = 190 - (o.cumulativeRuns / maxCum) * 160;
                      return `${x},${y}`;
                    }),
                  ].join(' ')}
                />
              )}
              {ov2.length > 0 && (
                <polyline
                  fill="none"
                  stroke={theme.secondary}
                  strokeWidth="4"
                  points={[
                    '40,190',
                    ...ov2.map((o) => {
                      const x = 40 + (o.overNumber / maxOv) * 530;
                      const y = 190 - (o.cumulativeRuns / maxCum) * 160;
                      return `${x},${y}`;
                    }),
                  ].join(' ')}
                />
              )}
            </svg>
          )}
        </CardShell>
      );
    }

    if (card.kind === 'HIGHLIGHTS' && match) {
      const targetInn = card.mode.startsWith('2nd') ? match.innings[1] : match.innings[0];
      const targetTeam = teamMap.get(targetInn.battingTeamId);
      if (card.mode === 'CR Partnership') {
        return (
          <CardShell title="CURRENT PARTNERSHIP" subtitle={batTeam?.name} wide={false}>
            <div className="text-center py-4 space-y-2">
              <p className="text-4xl font-display font-black" style={{ color: theme.accent }}>
                {partnership.runs} RUNS ({partnership.balls} BALLS)
              </p>
              <p className="text-sm font-bold text-white/85">
                {striker?.playerName || 'Striker'} &amp; {nonStriker?.playerName || 'Non-Striker'} ·
                4s: {partnership.fours} · 6s: {partnership.sixes}
              </p>
            </div>
          </CardShell>
        );
      }
      if (card.mode.includes('FOW')) {
        return (
          <CardShell title={card.mode.toUpperCase()} subtitle={targetTeam?.name}>
            <div className="flex flex-wrap gap-2.5 py-2">
              {(!Array.isArray(targetInn.fallOfWickets) || targetInn.fallOfWickets.length === 0) ? (
                <p className="text-white/70">No wickets fallen.</p>
              ) : (
                (Array.isArray(targetInn.fallOfWickets) ? targetInn.fallOfWickets : []).map((f) => (
                  <div
                    key={f.wicketNumber}
                    className="px-3.5 py-2 rounded-lg bg-white/10 text-sm"
                  >
                    <strong style={{ color: theme.accent }}>
                      {f.scoreAtFall}/{f.wicketNumber}
                    </strong>{' '}
                    {f.playerName} ({f.oversAtFall} ov)
                  </div>
                ))
              )}
            </div>
          </CardShell>
        );
      }
      const keyBalls = targetInn.balls.filter(
        (b) => b.isBoundary4 || b.isBoundary6 || b.isWicket
      );
      return (
        <CardShell title={`HIGHLIGHTS — ${card.mode.toUpperCase()}`} subtitle={targetTeam?.name}>
          <div className="flex flex-wrap gap-2 py-2">
            {keyBalls.length === 0 ? (
              <p className="text-white/70">No boundaries or wickets recorded yet.</p>
            ) : (
              keyBalls.slice(-18).map(renderBallDot)
            )}
          </div>
        </CardShell>
      );
    }

    if (card.kind === 'MATCH_STATS' && match) {
      const mMode = card.mode;
      if (mMode.includes('Wagonwheel') || mMode.includes('Runs Map')) {
        const useInn2 = mMode.startsWith('2nd');
        const targetInn = useInn2 ? match.innings[1] : match.innings[0];
        if (useWc16x9ProPatti) {
          if (mMode.includes('Runs Map')) {
            return (
              <Wc16x9RunsMapOverlay
                title={mMode}
                match={match}
                innings={targetInn}
                team={teamMap.get(targetInn.battingTeamId)}
                tournament={activeMatchTournament ?? tournament}
                teamMap={teamMap}
                channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
                showTeamLogo={overlay.showTeamLogo}
              />
            );
          }
          return (
            <Wc16x9WagonwheelOverlay
              title={mMode}
              match={match}
              innings={targetInn}
              team={teamMap.get(targetInn.battingTeamId)}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
              showZoneTotals={mMode.includes('Runs Wagonwheel')}
            />
          );
        }
        const stadiumMode = mMode.includes('Runs Wagonwheel')
          ? 'runs-wagonwheel'
          : mMode.includes('Runs Map')
            ? 'runs-map'
            : 'wagonwheel';
        return (
          <CarbonRedStadiumOverlay
            mode={stadiumMode}
            innings={targetInn}
            team={teamMap.get(targetInn.battingTeamId)}
            fieldPositions={safeFieldPositions}
          />
        );
      }

      if (mMode === 'Player Position') {
        if (useWc16x9ProPatti) {
          return (
            <Wc16x9PlayerPositionOverlay
              match={match}
              innings={activeInn ?? match.innings[0]}
              bowlTeam={bowlTeam}
              batTeam={batTeam}
              fieldPositions={safeFieldPositions}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        return (
          <CarbonRedStadiumOverlay
            mode="player-position"
            innings={activeInn ?? match.innings[0]}
            team={bowlTeam}
            fieldPositions={safeFieldPositions}
          />
        );
      }

      if (mMode.includes('Playing XI')) {
        if (useWc16x9ProPatti) {
          const xiMode: 'Both Playing XI' | 'Batting Playing XI' | 'Bowling Playing XI' =
            mMode === 'Batting Playing XI'
              ? 'Batting Playing XI'
              : mMode === 'Bowling Playing XI'
                ? 'Bowling Playing XI'
                : 'Both Playing XI';
          const leftXiTeam =
            xiMode === 'Both Playing XI' ? team1 ?? batTeam : batTeam ?? team1;
          const rightXiTeam =
            xiMode === 'Both Playing XI' ? team2 ?? bowlTeam : bowlTeam ?? team2;
          return (
            <Wc16x9PlayingXIOverlay
              mode={xiMode}
              match={match}
              leftTeam={leftXiTeam}
              rightTeam={rightXiTeam}
              tournament={activeMatchTournament ?? tournament}
              tossWinnerTeam={teamMap.get(match.tossWinnerId)}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        if (!useStarPulseProPatti) {
          const xiMode: 'Both Playing XI' | 'Batting Playing XI' | 'Bowling Playing XI' =
            mMode === 'Batting Playing XI'
              ? 'Batting Playing XI'
              : mMode === 'Bowling Playing XI'
                ? 'Bowling Playing XI'
                : 'Both Playing XI';
          const leftXiTeam =
            xiMode === 'Both Playing XI' ? team1 ?? batTeam : batTeam ?? team1;
          const rightXiTeam =
            xiMode === 'Both Playing XI' ? team2 ?? bowlTeam : bowlTeam ?? team2;
          return (
            <CarbonRedPlayingXIOverlay
              mode={xiMode}
              match={match}
              leftTeam={leftXiTeam}
              rightTeam={rightXiTeam}
              tournament={activeMatchTournament ?? tournament}
              tossWinnerTeam={teamMap.get(match.tossWinnerId)}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
            />
          );
        }
        if (useStarPulseProPatti) {
          const xiMode: 'Both Playing XI' | 'Batting Playing XI' | 'Bowling Playing XI' =
            mMode === 'Batting Playing XI'
              ? 'Batting Playing XI'
              : mMode === 'Bowling Playing XI'
                ? 'Bowling Playing XI'
                : 'Both Playing XI';
          const leftXiTeam =
            xiMode === 'Both Playing XI' ? team1 ?? batTeam : batTeam ?? team1;
          const rightXiTeam =
            xiMode === 'Both Playing XI' ? team2 ?? bowlTeam : bowlTeam ?? team2;
          return (
            <StarPulseBothPlayingXIOverlay
              mode={xiMode}
              match={match}
              leftTeam={leftXiTeam}
              rightTeam={rightXiTeam}
              tournament={activeMatchTournament ?? tournament}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(leftXiTeam)}
              rightColor={resolveTeamBrandHex(rightXiTeam)}
            />
          );
        }
        const showBat = mMode === 'Batting Playing XI' || mMode === 'Both Playing XI';
        const showBowl = mMode === 'Bowling Playing XI' || mMode === 'Both Playing XI';
        return (
          <CardShell title={mMode.toUpperCase()} subtitle={match.matchLabel}>
            <div className={`grid gap-6 ${showBat && showBowl ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {showBat && (
                <div>
                  <p className="font-bold text-sm mb-2" style={{ color: theme.accent }}>
                    {batTeam?.name || 'Batting Team'}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {(batTeam?.players ?? []).slice(0, 11).map((p, idx) => (
                      <div key={p.id} className="px-2.5 py-1.5 rounded bg-white/10 truncate">
                        {idx + 1}. {p.name}
                        {p.isCaptain ? ' (C)' : ''}
                        {p.isWicketKeeper ? ' (WK)' : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {showBowl && (
                <div>
                  <p className="font-bold text-sm mb-2" style={{ color: theme.accent }}>
                    {bowlTeam?.name || 'Bowling Team'}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {(bowlTeam?.players ?? []).slice(0, 11).map((p, idx) => (
                      <div key={p.id} className="px-2.5 py-1.5 rounded bg-white/10 truncate">
                        {idx + 1}. {p.name}
                        {p.isCaptain ? ' (C)' : ''}
                        {p.isWicketKeeper ? ' (WK)' : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardShell>
        );
      }

      if (mMode === 'Match Summary') {
        if (useCplProPatti) {
          return (
            <CplMatchSummaryOverlay
              match={match}
              teamMap={teamMap}
              tournament={activeMatchTournament ?? tournament}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        if (useWc16x9ProPatti) {
          return (
            <Wc16x9MatchSummaryOverlay
              match={match}
              teamMap={teamMap}
              tournament={activeMatchTournament ?? tournament}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        if (useLightningProPatti) {
          return (
            <LightningProMatchSummaryOverlay
              match={match}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        if (!useStarPulseProPatti) {
          return (
            <CarbonRedMatchSummaryOverlay
              match={match}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
            />
          );
        }
        if (useStarPulseProPatti) {
          return (
            <StarPulseMatchSummaryOverlay
              match={match}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
              rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
            />
          );
        }
        const matchGroup = match.groupId
          ? state.groups.find((g) => g.id === match.groupId)
          : undefined;
        return (
          <CenteredMatchSummaryStage>
            <BroadcastMatchSummaryCard
              match={match}
              tournament={activeMatchTournament}
              group={matchGroup}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              compact
              disableAnimation
            />
          </CenteredMatchSummaryStage>
        );
      }

      if (mMode === 'Match Comparison') {
        if (useWc16x9ProPatti) {
          return (
            <Wc16x9MatchComparisonOverlay
              match={match}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        return <CarbonRedMatchComparisonCard match={match} teamMap={teamMap} />;
      }

      if (mMode.includes('Bowling')) {
        const useFirstInn =
          mMode === '1st inn Bowling card' || match.currentInningsIndex === 0;
        const targetInn = useFirstInn
          ? match.innings[0]
          : activeInn ?? match.innings[0];
        if (useWc16x9ProPatti) {
          if (mMode === 'Mini Bowling card') {
            return (
              <Wc16x9MiniBowlingCard
                match={match}
                innings={activeInn ?? match.innings[0]}
                tournament={activeMatchTournament ?? tournament}
                teamMap={teamMap}
                channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
                showTeamLogo={overlay.showTeamLogo}
              />
            );
          }
          return (
            <Wc16x9BowlingCardOverlay
              match={match}
              innings={targetInn}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        if (mMode === 'Mini Bowling card') {
          return (
            <CarbonRedMiniBowlingCard
              match={match}
              innings={activeInn ?? match.innings[0]}
              teamMap={teamMap}
            />
          );
        }
        return (
          <CarbonRedClassicBowlingCard
            match={match}
            innings={targetInn}
            tournament={activeMatchTournament ?? tournament}
            teamMap={teamMap}
            channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
          />
        );
      }

      // Default Match Stats: Batting card / Mini Batting card / 1st inn Batting card
      if (
        mMode === '1st inn Batting card' ||
        mMode === 'Batting card' ||
        mMode === 'Mini Batting card'
      ) {
        if (useWc16x9ProPatti) {
          if (mMode === 'Mini Batting card') {
            return (
              <Wc16x9MiniBattingCard
                match={match}
                innings={activeInn ?? match.innings[0]}
                tournament={activeMatchTournament ?? tournament}
                teamMap={teamMap}
                channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
                showTeamLogo={overlay.showTeamLogo}
              />
            );
          }
          const useFirstInn =
            mMode === '1st inn Batting card' || match.currentInningsIndex === 0;
          const targetInn = useFirstInn
            ? match.innings[0]
            : activeInn ?? match.innings[0];
          return (
            <Wc16x9BattingCardOverlay
              match={match}
              innings={targetInn}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              showTeamLogo={overlay.showTeamLogo}
            />
          );
        }
        if (mMode === 'Mini Batting card') {
          return (
            <CarbonRedMiniBattingCard
              match={match}
              innings={activeInn ?? match.innings[0]}
              teamMap={teamMap}
            />
          );
        }
        const useFirstInn =
          mMode === '1st inn Batting card' || match.currentInningsIndex === 0;
        const targetInn = useFirstInn
          ? match.innings[0]
          : activeInn ?? match.innings[0];
        return (
          <CarbonRedClassicBattingCard
            match={match}
            innings={targetInn}
            tournament={activeMatchTournament ?? tournament}
            teamMap={teamMap}
            channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
          />
        );
      }
      const rows = mMode.startsWith('1st') ? inn1BatCard : battingCard;
      const limit = mMode.includes('Mini') ? 5 : 9;
      return (
        <CardShell title={mMode.toUpperCase()} subtitle={batTeam?.name}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase border-b border-white/20" style={{ color: theme.accent }}>
                <th className="py-2 text-left">Batter</th>
                <th className="py-2 text-left">Status</th>
                <th className="py-2 text-right">R</th>
                <th className="py-2 text-right">B</th>
                <th className="py-2 text-right">4s</th>
                <th className="py-2 text-right">6s</th>
                <th className="py-2 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {rows.slice(0, limit).map((r) => (
                <tr key={r.playerId}>
                  <td className="py-1.5 font-bold">
                    {r.playerName}
                    {r.isStriker ? ' *' : ''}
                  </td>
                  <td className="py-1.5 text-xs text-white/70">{r.dismissalText}</td>
                  <td className="py-1.5 text-right font-black tabular-nums">{r.runs}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.balls}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.fours}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.sixes}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.sr}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardShell>
      );
    }

    return null;
  };

  const renderBottomBar = () => {
    if (
      isMatchSummaryActive ||
      isCarbonRedFullScreenCardActive ||
      isCarbonRedFullScreenEventActive ||
      isStarPulseFullScreenCardActive ||
      isStarPulsePotmStripActive
    ) {
      return null;
    }

    if (isLightningProVersusWithLogoActive) {
      return (
        <LightningProVersusWithLogoOverlay
          team1={team1 ?? batTeam}
          team2={team2 ?? bowlTeam}
          tournamentName={(
            activeMatchTournament?.name ||
            tournament?.name ||
            safeUser?.channelTitle ||
            'STAR EVENT LIVE'
          ).toUpperCase()}
        />
      );
    }

    if (isCarbonRedVersusWithLogoActive) {
      return (
        <CarbonRedVersusWithLogoOverlay
          team1={team1 ?? batTeam}
          team2={team2 ?? bowlTeam}
          tournament={activeMatchTournament ?? tournament}
          match={match}
          channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
        />
      );
    }

    if (isLightningProNeedCardActive && match?.status !== 'completed' && activeInn) {
      return (
        <LightningProNeedCardOverlay
          batTeam={batTeam ?? team1}
          bowlTeam={bowlTeam ?? team2}
          runs={activeInn.runs}
          wickets={activeInn.wickets}
          oversText={formatOvers(activeInn.legalBalls)}
          maxOvers={activeInn.maxOvers}
          needRuns={needRuns}
          remBalls={remBalls}
          target={target}
          crr={crr}
          tournamentName={(
            activeMatchTournament?.name ||
            tournament?.name ||
            safeUser?.channelTitle ||
            'STAR EVENT LIVE'
          ).toUpperCase()}
          showTeamLogo={overlay.showTeamLogo}
        />
      );
    }

    if (isCarbonRedNeedCardActive && match?.status !== 'completed') {
      const needOversDisplay =
        target !== null && activeInn
          ? formatOvers(remBalls)
          : String(activeInn?.maxOvers ?? match?.oversPerInnings ?? 0);
      const needRateDisplay =
        needRuns !== null && remBalls > 0 ? rrr : '0.00';
      return (
        <CarbonRedNeedCardOverlay
          team={batTeam ?? team1}
          target={target}
          oversText={needOversDisplay}
          requireRate={needRateDisplay}
        />
      );
    }

    if (isStarPulseVersusWithLogoActive) {
      return (
        <StarPulseVersusWithLogoOverlay
          team1={team1 ?? batTeam}
          team2={team2 ?? bowlTeam}
          tournament={activeMatchTournament ?? tournament}
          match={match}
          channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
          showTeamLogo={overlay.showTeamLogo}
          leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
          rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
        />
      );
    }

    if (isStarPulseNeedCardActive && match?.status !== 'completed') {
      return (
        <StarPulseNeedBoxCard
          batTeam={batTeam ?? team1}
          bowlTeam={bowlTeam ?? team2}
          needRuns={needRuns}
          needBalls={remBalls}
          target={target}
          reqRr={rrr}
          crr={crr}
          scoreText={`${activeInn?.runs ?? 0}-${activeInn?.wickets ?? 0}`}
          showTeamLogo={overlay.showTeamLogo}
          leftColor={resolveTeamBrandHex(batTeam ?? team1)}
          rightColor={resolveTeamBrandHex(bowlTeam ?? team2)}
        />
      );
    }

    const mode = overlay.bottomScoreMode;
    // Hide the entire main scoreboard whenever Last Wicket or Last Bowler card is shown (World Asia Cup 2025 keeps bar visible underneath)
    if (!useWc16x9ProPatti && (mode === 'Last Wicket' || mode === 'Last Bowler')) return null;

    const liveActiveEvent =
      !overlay.fullScreenEventOverlay && showTransition && activeTransition
        ? { id: activeTransition.id, type: activeTransition.type }
        : null;

    const customMsgPatiBanner: ScoreboardPatiBanner | null =
      overlay.mainCard.kind === 'CUSTOM_MESSAGE'
        ? {
            kind: overlay.mainCard.tab === 'OTHER' ? 'HIGHLIGHT' : 'MESSAGE',
            badge: overlay.mainCard.tab === 'OTHER' ? 'HIGHLIGHT' : '',
            headline: (
              overlay.mainCard.heading ||
              overlay.mainCard.description ||
              (overlay.mainCard.tab === 'OTHER' ? 'MATCH HIGHLIGHT' : 'LIVE UPDATE')
            )
              .replace(/!+/g, '')
              .toUpperCase(),
            subline: (
              overlay.mainCard.heading && overlay.mainCard.description
                ? overlay.mainCard.description
                : tournament?.name || safeUser?.channelTitle || 'STAR EVENT LIVE'
            )
              .replace(/!+/g, '')
              .toUpperCase(),
          }
        : null;

    if (mode === 'EMPTY' && !customMsgPatiBanner && !liveActiveEvent) return null;

    if (useWc16x9ProPatti && customMsgPatiBanner && !liveActiveEvent) {
      const wcCardHeading =
        overlay.mainCard.kind === 'CUSTOM_MESSAGE' ? (overlay.mainCard.heading || '').trim() : '';
      const wcCardDesc =
        overlay.mainCard.kind === 'CUSTOM_MESSAGE' ? (overlay.mainCard.description || '').trim() : '';
      const isHighlightTab = customMsgPatiBanner.kind === 'HIGHLIGHT';
      const tickerText = (wcCardDesc || wcCardHeading || customMsgPatiBanner.headline || '')
        .replace(/!+/g, '')
        .toUpperCase();
      const tickerBadge = isHighlightTab
        ? 'HIGHLIGHT'
        : wcCardHeading && wcCardDesc
          ? wcCardHeading.replace(/!+/g, '').toUpperCase()
          : '';
      return (
        <Wc16x9BottomTickerBar
          text={tickerText}
          badgeLabel={tickerBadge}
        />
      );
    }

    if (customMsgPatiBanner && customMsgPatiBanner.kind === 'HIGHLIGHT' && !liveActiveEvent) {
      const msgHeadline = customMsgPatiBanner.headline;
      const msgSubline =
        overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
        overlay.mainCard.heading &&
        overlay.mainCard.description
          ? overlay.mainCard.description.replace(/!+/g, '').toUpperCase()
          : '';

      const hlStyle = useStarPulseProPatti
        ? {
            edgeClass: 'border-y border-[#FFE838]/70',
            badgeClass:
              'bg-black/45 border border-[#FFE838]/75 text-[#FFE838] rounded-sm tracking-[0.14em]',
            headlineClass: 'font-display font-black tracking-[0.06em] text-[23px]',
            subClass: 'font-display font-bold tracking-[0.04em] text-[17px] text-[#FFF3B0]',
            sepChar: '•',
          }
        : useWc16x9ProPatti
          ? {
              edgeClass: 'border-t border-[#FFD84D]/80 border-b border-[#38BDF8]/80',
              badgeClass:
                'bg-[#0A102B]/80 border border-[#FFD84D]/80 text-[#FFD84D] rounded-sm -skew-x-12 tracking-[0.14em]',
              headlineClass: 'font-display font-black italic tracking-[0.05em] text-[23px]',
              subClass: 'font-display font-bold italic tracking-[0.04em] text-[17px] text-sky-200',
              sepChar: '|',
            }
          : useCarbonRedProPatti
            ? {
                edgeClass: 'border-y border-white/25',
                badgeClass:
                  'bg-[#0B0D12]/90 border-l-4 border-[#EF4444] text-white rounded-none tracking-[0.16em]',
                headlineClass: 'font-display font-black tracking-[0.08em] text-[22px]',
                subClass: 'font-display font-bold tracking-[0.05em] text-[16px] text-white/95',
                sepChar: '//',
              }
            : useIsplProPatti
              ? {
                  edgeClass: 'border-y border-amber-300/60',
                  badgeClass:
                    'bg-[#0F172A]/85 border border-amber-300/80 text-amber-300 rounded-sm -skew-x-12 tracking-[0.12em]',
                  headlineClass: 'font-display font-black tracking-[0.06em] text-[23px]',
                  subClass: 'font-display font-bold tracking-[0.04em] text-[17px] text-amber-100',
                  sepChar: '•',
                }
              : useLightningProPatti
                ? {
                    edgeClass: 'border-y border-cyan-300/75',
                    badgeClass:
                      'bg-slate-950/80 border border-cyan-300/80 text-cyan-200 rounded-sm -skew-x-6 tracking-[0.14em]',
                    headlineClass: 'font-display font-black italic tracking-[0.06em] text-[23px]',
                    subClass: 'font-display font-bold italic tracking-[0.04em] text-[17px] text-cyan-100',
                    sepChar: '›',
                  }
                : {
                    edgeClass: 'border-y border-white/30',
                    badgeClass:
                      'bg-slate-950/75 border border-white/35 text-white rounded-md tracking-[0.14em]',
                    headlineClass: 'font-display font-black tracking-[0.06em] text-[22px]',
                    subClass: 'font-display font-bold tracking-[0.04em] text-[17px] text-white/95',
                    sepChar: '•',
                  };

      const isSkewBadge = useWc16x9ProPatti || useIsplProPatti || useLightningProPatti;
      const showAccentStyle =
        !useStarPulseProPatti &&
        !useWc16x9ProPatti &&
        !useCarbonRedProPatti &&
        !useIsplProPatti &&
        !useLightningProPatti;

      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src="/assets/aistudio/Pink_Purple_Grey_Acid_Brutalist_General_Electronic_Music_YouTube_Thumbnail__2__1a3a5b52.png"
            alt=""
            draggable={false}
            className="absolute inset-0 w-full h-full object-fill select-none pointer-events-none"
          />
          <div
            className={`absolute inset-x-0 bottom-[16px] h-[53px] flex items-center justify-center gap-4 px-8 ${hlStyle.edgeClass}`}
          >
            <span
              className={`shrink-0 font-display font-black text-[13px] leading-none uppercase px-3 py-1.5 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)] ${hlStyle.badgeClass}`}
              style={
                showAccentStyle && theme.accent
                  ? { borderColor: theme.accent, color: theme.accent }
                  : undefined
              }
            >
              <span
                className={
                  useLightningProPatti
                    ? 'inline-block skew-x-6'
                    : isSkewBadge
                      ? 'inline-block skew-x-12'
                      : ''
                }
              >
                HIGHLIGHT
              </span>
            </span>
            <span
              className={`leading-none uppercase text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)] ${hlStyle.headlineClass}`}
            >
              {msgHeadline}
            </span>
            {msgSubline && (
              <>
                <span
                  className="shrink-0 text-white/80 text-[18px] font-bold drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]"
                  aria-hidden="true"
                >
                  {hlStyle.sepChar}
                </span>
                <span
                  className={`leading-none uppercase truncate max-w-[38%] drop-shadow-[0_2px_5px_rgba(0,0,0,0.5)] ${hlStyle.subClass}`}
                >
                  {msgSubline}
                </span>
              </>
            )}
          </div>
        </div>
      );
    }

    if (useStarPulseProPatti && customMsgPatiBanner && !liveActiveEvent) {
      const msgBadge = customMsgPatiBanner.badge;
      const msgHeadline = customMsgPatiBanner.headline;
      const msgSubline =
        overlay.mainCard.kind === 'CUSTOM_MESSAGE' &&
        overlay.mainCard.heading &&
        overlay.mainCard.description
          ? overlay.mainCard.description.replace(/!+/g, '').toUpperCase()
          : '';
      return (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src="/assets/aistudio/Pink_Purple_Grey_Acid_Brutalist_General_Electronic_Music_YouTube_Thumbnail__1__918697d4.png"
            alt=""
            draggable={false}
            className="absolute inset-0 w-full h-full object-fill select-none pointer-events-none"
          />
          <div className="absolute inset-x-0 bottom-0 h-[48px] flex items-center justify-center gap-3.5 px-8">
            {msgBadge && (
              <span className="shrink-0 font-display font-black text-[13px] leading-none uppercase tracking-[0.12em] text-yellow-200 px-2.5 py-1 rounded bg-black/25 whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
                {msgBadge}
              </span>
            )}
            <span className="font-display font-black text-[22px] leading-none uppercase tracking-[0.06em] text-white truncate drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
              {msgHeadline}
            </span>
            {msgSubline && (
              <>
                <span className="shrink-0 text-white/75 text-[18px] font-bold" aria-hidden="true">
                  •
                </span>
                <span className="font-display font-bold text-[17px] leading-none uppercase tracking-[0.04em] text-white/95 truncate max-w-[38%] drop-shadow-[0_1px_5px_rgba(0,0,0,0.4)]">
                  {msgSubline}
                </span>
              </>
            )}
          </div>
        </div>
      );
    }

    if (!match || !activeInn) {
      if (useIsplProPatti) {
        return (
          <div className="absolute bottom-3 inset-x-2 pointer-events-none">
            <IsplScoreboardBar
              batTeamName="TEAM A"
              batTeamCode="TMA"
              bowlTeamName="TEAM B"
              bowlTeamCode="TMB"
              showTeamLogo={overlay.showTeamLogo}
              showPlayerPhoto={Boolean(overlay.showPlayerPhoto)}
              runs={0}
              wickets={0}
              oversText="0.0"
              inningsNumber={1}
              crr="0.00"
              batter1Name="BATTER 1"
              batter1Runs={0}
              batter1Balls={0}
              batter2Name="BATTER 2"
              batter2Runs={0}
              batter2Balls={0}
              strikerIndex={1}
              bowlerName="BOWLER"
              bowlerFigs="0-0"
              bowlerOvers="0.0"
              balls={[]}
              tickerTitle={(tournament?.name || safeUser?.channelTitle || 'ISPL LIVE').toUpperCase()}
              patiBanner={customMsgPatiBanner}
              activeEvent={liveActiveEvent}
            />
          </div>
        );
      }

      if (useStarPulseProPatti) {
        return (
          <div className="absolute bottom-3 inset-x-0 pointer-events-none">
            <StarPulseScoreboardBar
              batTeamName="SARA XI"
              batTeamCode="SXI"
              bowlTeamName="NERAL ROYALS"
              bowlTeamCode="NER"
              showTeamLogo={overlay.showTeamLogo}
              runs={0}
              wickets={0}
              oversText="0.0"
              maxOvers={10}
              projectedScore={0}
              inningsNumber={1}
              crr="0.00"
              batter1Name="PAPYA"
              batter1Runs={0}
              batter1Balls={0}
              batter2Name="SURAJ"
              batter2Runs={0}
              batter2Balls={0}
              strikerIndex={1}
              bowlerName="CRUSHYY"
              bowlerFigs="0-0"
              bowlerOvers="0.0"
              balls={[]}
              tickerTitle={(tournament?.name || safeUser?.channelTitle || 'STAR PREMIER LEAGUE').toUpperCase()}
              tournamentName={(tournament?.name || safeUser?.channelTitle || 'STAR PREMIER LEAGUE').toUpperCase()}
              tossText="SARA XI WON (BAT)"
              tossWinnerName="SARA XI"
              tossDecision="bat"
              brandTitle={(safeUser?.channelTitle || 'STAR EVENT LIVE').toUpperCase()}
              patiBanner={customMsgPatiBanner}
              activeEvent={liveActiveEvent}
            />
          </div>
        );
      }

      if (useLightningProPatti) {
        return (
          <div className="absolute bottom-5 inset-x-4 sm:inset-x-6 pointer-events-none">
            <LightningProScoreboardBar
              batTeamName="MAMDAPURWADI"
              batTeamCode="MDPW"
              bowlTeamName="PETARWADI"
              bowlTeamCode="PTRWD"
              showTeamLogo={overlay.showTeamLogo}
              runs={0}
              wickets={0}
              oversText="0.0"
              maxOvers={20}
              batter1Name="PAPPYA"
              batter1Runs={0}
              batter1Balls={0}
              batter2Name="SURAJ"
              batter2Runs={0}
              batter2Balls={0}
              strikerIndex={1}
              bowlerName="CRUSHYY"
              bowlerFigs="0 - 0"
              bowlerOvers="0.0"
              balls={[]}
              showBalls
              crr="0.00"
              rrr="0.00"
              target={null}
              inningsNumber={1}
              projectedScore={null}
              topHoodText="CRR 0.00"
              bottomTickerText={(tournament?.name || 'STAR EVENT LIVE').toUpperCase()}
              patiBanner={customMsgPatiBanner}
              activeEvent={liveActiveEvent}
            />
          </div>
        );
      }

      if (theme.barStyle) {
        return (
          <div className="absolute bottom-4 inset-x-6 pointer-events-none">
            <ProScoreboardBar
              barStyle={theme.barStyle}
              leftTeam="T1"
              rightTeam="T2"
              strikerName="BATTER 1"
              strikerScore="0 (0)"
              nonStrikerName="BATTER 2"
              nonStrikerScore="0 (0)"
              scoreText="0 - 0"
              oversText="0.0 (20)"
              bowlerName="BOWLER"
              bowlerFigures="0-0 (0.0)"
              balls={[]}
              infoStrip={(tournament?.name || safeUser?.channelTitle || 'STAR EVENT LIVE').toUpperCase()}
              footerRight={safeUser?.watermarkText || 'STAREVENT.LIVE'}
              accentColor={theme.accent}
              primaryColor={theme.primary}
              patiBanner={customMsgPatiBanner}
              activeEvent={liveActiveEvent}
            />
          </div>
        );
      }

      return (
        <div className="absolute bottom-5 inset-x-8 pointer-events-none">
          <div
            className="rounded-xl px-6 py-3 flex items-center justify-between gap-4 text-white shadow-2xl border-t-2"
            style={{
              background: `linear-gradient(90deg, ${theme.primary}, ${theme.surface})`,
              borderColor: theme.accent,
            }}
          >
            {liveActiveEvent ? (
              <div className="w-full flex items-center justify-center gap-4">
                <span
                  className="px-2.5 py-0.5 rounded font-display font-black text-xs uppercase tracking-widest text-slate-950"
                  style={{ background: theme.accent }}
                >
                  {safeUser?.channelTitle || 'LIVE'}
                </span>
                <span
                  className="font-display font-black text-2xl uppercase tracking-wider"
                  style={{ color: theme.accent }}
                >
                  {liveActiveEvent.type.replace(/!+/g, '')}
                </span>
              </div>
            ) : customMsgPatiBanner ? (
              <div className="w-full flex items-center justify-between gap-4 min-w-0">
                {customMsgPatiBanner.badge && (
                  <span
                    className="px-2.5 py-0.5 rounded font-display font-black text-[11px] uppercase tracking-widest text-slate-950 shrink-0"
                    style={{ background: theme.accent }}
                  >
                    {customMsgPatiBanner.badge}
                  </span>
                )}
                <span className="font-display font-black text-base tracking-wide truncate flex-1 text-center">
                  {customMsgPatiBanner.headline}
                </span>
                {customMsgPatiBanner.subline && (
                  <span
                    className="text-xs font-bold uppercase truncate max-w-[35%] shrink-0"
                    style={{ color: theme.accent }}
                  >
                    {customMsgPatiBanner.subline}
                  </span>
                )}
              </div>
            ) : (
              <>
                <span className="font-display font-black text-base tracking-wide">
                  {tournament?.name || safeUser?.channelTitle || 'STAR EVENT LIVE'}
                </span>
                <span className="text-xs font-bold uppercase" style={{ color: theme.accent }}>
                  READY FOR LIVE MATCH
                </span>
              </>
            )}
          </div>
        </div>
      );
    }

    // Build inside-scoreboard animated Winner / Versus / Toss / Tournament / Message / Highlight banner
    const isMatchCompleted = match.status === 'completed';
    const inn1BatTeam = inn1 ? teamMap.get(inn1.battingTeamId) : team1;
    const inn2BatTeam = inn2 ? teamMap.get(inn2.battingTeamId) : team2;
    const scoreDiff = (inn1?.runs ?? 0) - (inn2?.runs ?? 0);
    const isMatchTied = scoreDiff === 0;
    const winnerTeam = isMatchTied ? undefined : scoreDiff > 0 ? inn1BatTeam : inn2BatTeam;
    const winnerHeadline = isMatchTied
      ? 'MATCH TIED'
      : match.resultText?.trim()
        ? match.resultText.trim().replace(/!+/g, '').toUpperCase()
        : `${(winnerTeam?.name || 'WINNER').replace(/!+/g, '').toUpperCase()} WON`;
    const winnerSummaryLine = `${inn1BatTeam?.shortName || 'T1'} ${inn1?.runs ?? 0}/${inn1?.wickets ?? 0} (${formatOvers(inn1?.legalBalls ?? 0)})  •  ${inn2BatTeam?.shortName || 'T2'} ${inn2?.runs ?? 0}/${inn2?.wickets ?? 0} (${formatOvers(inn2?.legalBalls ?? 0)})`;
    const winnerInfo = isMatchCompleted
      ? {
          headline: winnerHeadline,
          badge: isMatchTied ? 'MATCH TIED' : 'WINNER',
          summaryLine: winnerSummaryLine,
        }
      : null;

    const tossWinnerTeam = teamMap.get(match.tossWinnerId) || team1;
    const isMatchupMode =
      mode === 'Versus' ||
      mode === 'Versus With Logo' ||
      mode === 'Toss' ||
      mode === 'Tournament Name';

    let patiBanner: ScoreboardPatiBanner | null = customMsgPatiBanner;
    if (!patiBanner) {
      if (mode === 'Result' || (isMatchCompleted && mode === 'Score')) {
        patiBanner = {
          kind: 'WINNER',
          badge: isMatchTied ? 'MATCH TIED' : 'WINNER',
          headline: winnerHeadline,
          subline: winnerSummaryLine,
        };
      } else if (mode === 'Versus' || mode === 'Versus With Logo') {
        patiBanner = {
          kind: 'VERSUS',
          badge: (match.stageBadge || 'VERSUS').toUpperCase(),
          headline: `${(team1?.name || 'TEAM 1').toUpperCase()} VS ${(team2?.name || 'TEAM 2').toUpperCase()}`,
          leftTeamName: (team1?.name || team1?.shortName || 'TEAM 1').toUpperCase(),
          rightTeamName: (team2?.name || team2?.shortName || 'TEAM 2').toUpperCase(),
          subline: `${(tournament?.name || safeUser?.channelTitle || 'LIVE CRICKET').toUpperCase()}${match.matchLabel ? ` • ${match.matchLabel.toUpperCase()}` : ''}`,
          forceShowLogos: mode === 'Versus With Logo',
        };
      } else if (mode === 'Toss') {
        patiBanner = {
          kind: 'TOSS',
          badge: 'TOSS',
          headline: `${(tossWinnerTeam?.name || 'TEAM').toUpperCase()} WON THE TOSS AND CHOSE TO ${(match.tossDecision || 'BAT').toUpperCase()}`,
          leftTeamName: (team1?.name || team1?.shortName || 'TEAM 1').toUpperCase(),
          rightTeamName: (team2?.name || team2?.shortName || 'TEAM 2').toUpperCase(),
          subline: `${(team1?.shortName || 'T1').toUpperCase()} VS ${(team2?.shortName || 'T2').toUpperCase()} • ${(match.venue || tournament?.name || safeUser?.channelTitle || 'LIVE').toUpperCase()}`,
        };
      } else if (mode === 'Tournament Name') {
        patiBanner = {
          kind: 'TOURNAMENT',
          badge: (match.stageBadge || 'TOURNAMENT').toUpperCase(),
          headline: (tournament?.name || safeUser?.channelTitle || 'STAR EVENT LIVE').toUpperCase(),
          subline: `${(team1?.name || 'TEAM 1').toUpperCase()} VS ${(team2?.name || 'TEAM 2').toUpperCase()}${match.venue ? ` • ${match.venue.toUpperCase()}` : ''}`,
        };
      }
    }

    const displayLeftTeam = isMatchupMode ? team1 ?? batTeam : batTeam;
    const displayRightTeam = isMatchupMode ? team2 ?? bowlTeam : bowlTeam;
    const displayShowLogo = mode === 'Versus With Logo' ? true : overlay.showTeamLogo;

    const bottomNeedInfo: ScoreboardBottomNeedInfo | null =
      mode === 'Bottom Need' && !patiBanner
        ? needRuns !== null
          ? {
              runsValue: String(needRuns),
              middleTop: 'MORE',
              middleBottom: 'FROM',
              ballsValue: String(remBalls),
              rightLabel: 'BALLS',
            }
          : {
              runsValue: String(remBalls),
              middleTop: 'BALLS',
              middleBottom: 'LEFT',
              ballsValue: crr,
              rightLabel: 'CRR',
            }
        : null;

    // Secondary strip text based on bottomScoreMode
    let infoStrip = `CRR ${crr}`;
    if (mode === 'Bottom Need' || mode === 'Need') {
      infoStrip =
        needRuns !== null
          ? `NEED ${needRuns} RUNS IN ${remBalls} BALLS (RRR ${rrr})`
          : `TARGET NOT SET · CRR ${crr}`;
    } else if (mode === 'Current Partnership' || mode === 'Mini Curr. Partnership') {
      infoStrip = `PARTNERSHIP: ${partnership.runs} (${partnership.balls}b) · 4s: ${partnership.fours} · 6s: ${partnership.sixes}`;
    } else if (mode === 'Projected Score') {
      const proj = Math.round(Number(crr) * activeInn.maxOvers);
      infoStrip = `PROJECTED @ CRR (${crr}): ${proj} · @8 RPO: ${Math.round(activeInn.runs + (remBalls / 6) * 8)} · @10 RPO: ${Math.round(activeInn.runs + (remBalls / 6) * 10)}`;
    } else if (mode === "6's") {
      const sixes = (Array.isArray(activeInn.balls) ? activeInn.balls : []).filter((b) => b.isBoundary6).length;
      infoStrip = `INNINGS SIXES: ${sixes}`;
    } else if (mode === "4's") {
      const fours = (Array.isArray(activeInn.balls) ? activeInn.balls : []).filter((b) => b.isBoundary4).length;
      infoStrip = `INNINGS FOURS: ${fours}`;
    } else if (mode === 'Mini Match Comparison') {
      infoStrip = `${(inn1 ? teamMap.get(inn1.battingTeamId)?.shortName : undefined) || 'T1'}: ${inn1?.runs ?? 0}/${inn1?.wickets ?? 0} vs ${(inn2 ? teamMap.get(inn2.battingTeamId)?.shortName : undefined) || 'T2'}: ${inn2?.runs ?? 0}/${inn2?.wickets ?? 0}`;
    } else if (mode === 'Mini Player Position') {
      infoStrip = `FIELDING: ${bowlTeam?.shortName || 'BOWL'} · ${safeFieldPositions.slice(0, 4).map((s) => s.label).join(' · ')}`;
    }

    const sharedIsOverCompletedWaitingBowler = Boolean(
      mode !== 'Last 15 Balls' &&
        thisOverBalls.length === 0 &&
        activeInn.legalBalls > 0 &&
        activeInn.legalBalls % 6 === 0 &&
        (activeInn.pendingBowlerChange || activeInn.completed)
    );
    const sharedSourceBalls =
      mode === 'Last 15 Balls'
        ? last15Balls
        : sharedIsOverCompletedWaitingBowler
          ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
          : thisOverBalls;

    if (!useStarPulseProPatti && overlay.mainCard.kind === 'NONE' && !showTransition) {
      if (mode === 'Mini Curr. Partnership') {
        return (
          <CarbonRedMiniPartnershipBar
            match={match}
            innings={activeInn}
            teamMap={teamMap}
            crr={crr}
            rrr={rrr}
          />
        );
      }
      if (mode === 'Tournament Name' && !useWc16x9ProPatti && !useCplProPatti) {
        if (useLightningProPatti) {
          return (
            <div className="absolute bottom-5 inset-x-4 sm:inset-x-6 pointer-events-none">
              <LightningProTournamentBar
                tournamentName={(
                  activeMatchTournament?.name ||
                  tournament?.name ||
                  safeUser?.channelTitle ||
                  'STAR EVENT LIVE'
                ).toUpperCase()}
                leftLogo={overlay.showTeamLogo ? team1?.logoUrl : undefined}
                rightLogo={overlay.showTeamLogo ? team2?.logoUrl : undefined}
              />
            </div>
          );
        }
        return (
          <CarbonRedTournamentRibbon
            tournamentName={(
              activeMatchTournament?.name ||
              tournament?.name ||
              safeUser?.channelTitle ||
              'STAR EVENT LIVE'
            ).toUpperCase()}
          />
        );
      }
      if (mode === 'Versus' && !useWc16x9ProPatti && !useCplProPatti) {
        const venueLabel = (
          match.venue ||
          activeMatchTournament?.location ||
          tournament?.location ||
          safeUser?.channelTitle ||
          'LIVE BROADCAST'
        ).toUpperCase();
        return (
          <CarbonRedClassicVersusBar
            team1={team1 ?? batTeam}
            team2={team2 ?? bowlTeam}
            venueText={`LIVE FROM ${venueLabel}`}
          />
        );
      }
    }

    if (useLightningProPatti) {
      const ballList = sharedSourceBalls.map((b) => ({
        id: b.id,
        label: getBallPillLabel(b),
        isBoundary4: b.isBoundary4,
        isBoundary6: b.isBoundary6,
        isWicket: b.isWicket,
        isExtra: b.extraType !== 'none',
      }));

      const inningsNumber: 1 | 2 = match.currentInningsIndex === 1 ? 2 : 1;
      const secondInningsTarget = inningsNumber === 2 ? target : null;
      const projectedScore =
        inningsNumber === 1 && activeInn.legalBalls > 0
          ? Math.round((activeInn.runs / activeInn.legalBalls) * activeInn.maxOvers * 6)
          : null;
      const topHoodText =
        inningsNumber === 2 && secondInningsTarget !== null
          ? `CRR ${crr} • RR ${rrr} • TARGET ${secondInningsTarget}`
          : projectedScore !== null
            ? `CRR ${crr} • PROJ ${projectedScore}`
            : `CRR ${crr}`;
      const bottomTickerText =
        mode === 'Score'
          ? (tournament?.name || `${batTeam?.name || 'BATTING'} VS ${bowlTeam?.name || 'BOWLING'}`).toUpperCase()
          : infoStrip;

      return (
        <div className="absolute bottom-5 inset-x-4 sm:inset-x-6 pointer-events-none">
          <LightningProScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            maxOvers={activeInn.maxOvers}
            batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
            batter1Runs={displayBatter1 ? displayBatter1.runs : 0}
            batter1Balls={displayBatter1 ? displayBatter1.balls : 0}
            batter1Dimmed={batter1Dimmed}
            batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
            batter2Runs={displayBatter2 ? displayBatter2.runs : 0}
            batter2Balls={displayBatter2 ? displayBatter2.balls : 0}
            batter2Dimmed={batter2Dimmed}
            strikerIndex={1}
            bowlerName={bowler?.playerName || 'BOWLER'}
            bowlerFigs={`${bowler?.wickets ?? 0} - ${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            overCompletedDimmed={sharedIsOverCompletedWaitingBowler}
            balls={ballList}
            showBalls
            crr={crr}
            rrr={rrr}
            target={secondInningsTarget}
            inningsNumber={inningsNumber}
            projectedScore={projectedScore}
            topHoodText={topHoodText}
            bottomTickerText={bottomTickerText}
            winnerInfo={winnerInfo}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={liveActiveEvent}
          />
        </div>
      );
    }

    if (useCarbonRedProPatti) {
      if (overlay.mainCard.kind === 'NONE' && !showTransition) {
        if (mode === 'Mini Curr. Partnership') {
          return (
            <CarbonRedMiniPartnershipBar
              match={match}
              innings={activeInn}
              teamMap={teamMap}
              crr={crr}
              rrr={rrr}
            />
          );
        }
        if (mode === 'Tournament Name') {
          return (
            <CarbonRedTournamentRibbon
              tournamentName={(
                activeMatchTournament?.name ||
                tournament?.name ||
                safeUser?.channelTitle ||
                'STAR EVENT LIVE'
              ).toUpperCase()}
            />
          );
        }
        if (mode === 'Versus') {
          const venueLabel = (
            match.venue ||
            activeMatchTournament?.location ||
            tournament?.location ||
            safeUser?.channelTitle ||
            'LIVE BROADCAST'
          ).toUpperCase();
          return (
            <CarbonRedClassicVersusBar
              team1={team1 ?? batTeam}
              team2={team2 ?? bowlTeam}
              venueText={`LIVE FROM ${venueLabel}`}
            />
          );
        }
      }
      const isOverCompletedWaitingBowler = Boolean(
        mode !== 'Last 15 Balls' &&
          thisOverBalls.length === 0 &&
          activeInn.legalBalls > 0 &&
          activeInn.legalBalls % 6 === 0 &&
          (activeInn.pendingBowlerChange || activeInn.completed)
      );
      const carbonSourceBalls =
        mode === 'Last 15 Balls'
          ? last15Balls
          : isOverCompletedWaitingBowler
            ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
            : thisOverBalls;

      const ballList = carbonSourceBalls.map((b) => ({
        id: b.id,
        label: getBallPillLabel(b),
        isBoundary4: b.isBoundary4,
        isBoundary6: b.isBoundary6,
        isWicket: b.isWicket,
        isExtra: b.extraType !== 'none',
      }));

      const inningsNumber: 1 | 2 = match.currentInningsIndex === 1 ? 2 : 1;
      const numericCrr = Number(crr);
      const projectedScore =
        Number.isFinite(numericCrr) && numericCrr > 0
          ? Math.max(activeInn.runs, Math.round(numericCrr * activeInn.maxOvers))
          : activeInn.runs;

      const carbonTickerTitle =
        mode === 'Score'
          ? (
              tournament?.shortName ||
              tournament?.name ||
              safeUser?.channelTitle ||
              'STAR EVENT LIVE'
            ).toUpperCase()
          : infoStrip;

      const carbonTournamentName = (
        tournament?.name ||
        tournament?.shortName ||
        'TOURNAMENT'
      ).toUpperCase();
      const carbonTossText = tossWinnerTeam
        ? `${(tossWinnerTeam.shortName || tossWinnerTeam.name).toUpperCase()} WON (${(match.tossDecision || 'BAT').toUpperCase()})`
        : `${(displayLeftTeam?.shortName || 'BAT').toUpperCase()} TO BAT`;
      const carbonBrandTitle = (
        safeUser?.channelTitle || 'STAR EVENT LIVE'
      ).toUpperCase();

      const carbonPatiBanner: ScoreboardPatiBanner | null =
        patiBanner ??
        (isMatchCompleted
          ? {
              kind: 'WINNER',
              badge: isMatchTied ? 'MATCH TIED' : 'WINNER',
              headline: winnerHeadline,
              subline: winnerSummaryLine,
            }
          : null);

      const showBoundaryBadge =
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        (mode === "6's" || mode === "4's");
      const boundaryBadgeCount = (() => {
        if (!showBoundaryBadge) return 0;
        const tourStats = computeTournamentStats(
          state,
          activeMatchTournament?.id ?? tournament?.id
        );
        return tourStats.reduce(
          (sum, s) => sum + (mode === "6's" ? s.sixes : s.fours),
          0
        );
      })();

      return (
        <div className="absolute bottom-4 inset-x-0 pointer-events-none">
          {showBoundaryBadge && (
            <CarbonRedTournamentBoundaryBadge
              kind={mode === "6's" ? 'SIXES' : 'FOURS'}
              count={boundaryBadgeCount}
            />
          )}
          <CarbonRedScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            batTeamColor={getCustomTeamColorHex(displayLeftTeam)}
            batTeamTextColor={displayLeftTeam?.textColor}
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            bowlTeamColor={getCustomTeamColorHex(displayRightTeam)}
            bowlTeamTextColor={displayRightTeam?.textColor}
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            maxOvers={activeInn.maxOvers}
            inningsNumber={inningsNumber}
            projectedScore={projectedScore}
            crr={crr}
            rrr={rrr}
            target={target}
            needRuns={needRuns}
            needBalls={remBalls}
            batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
            batter1Runs={displayBatter1 ? displayBatter1.runs : 0}
            batter1Balls={displayBatter1 ? displayBatter1.balls : 0}
            batter1Dimmed={batter1Dimmed}
            batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
            batter2Runs={displayBatter2 ? displayBatter2.runs : 0}
            batter2Balls={displayBatter2 ? displayBatter2.balls : 0}
            batter2Dimmed={batter2Dimmed}
            strikerIndex={1}
            bowlerName={bowler?.playerName || 'BOWLER'}
            bowlerFigs={`${bowler?.wickets ?? 0}-${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            balls={ballList}
            overCompletedDimmed={isOverCompletedWaitingBowler}
            tickerTitle={carbonTickerTitle}
            tournamentName={carbonTournamentName}
            tossText={carbonTossText}
            brandTitle={carbonBrandTitle}
            winnerInfo={winnerInfo}
            winnerTeamCode={winnerTeam?.shortName}
            winnerTeamLogo={winnerTeam?.logoUrl}
            patiBanner={carbonPatiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={overlay.fullScreenEventOverlay ? null : liveActiveEvent}
          />
        </div>
      );
    }

    if (useIsplProPatti) {
      const isOverCompletedWaitingBowler = Boolean(
        mode !== 'Last 15 Balls' &&
          thisOverBalls.length === 0 &&
          activeInn.legalBalls > 0 &&
          activeInn.legalBalls % 6 === 0 &&
          (activeInn.pendingBowlerChange || activeInn.completed)
      );
      const isplSourceBalls =
        mode === 'Last 15 Balls'
          ? last15Balls
          : isOverCompletedWaitingBowler
            ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
            : thisOverBalls;

      const isplBallList = isplSourceBalls.map((b) => ({
        id: b.id,
        label: getBallPillLabel(b),
        isBoundary4: b.isBoundary4,
        isBoundary6: b.isBoundary6,
        isWicket: b.isWicket,
        isExtra: b.extraType !== 'none',
      }));

      const inningsNumber: 1 | 2 = match.currentInningsIndex === 1 ? 2 : 1;
      const isplTickerTitle =
        mode === 'Score'
          ? (
              tournament?.shortName ||
              tournament?.name ||
              safeUser?.channelTitle ||
              'ISPL LIVE'
            ).toUpperCase()
          : infoStrip;

      const strikerPhoto = striker?.playerId
        ? playerByIdMap.get(striker.playerId)?.player?.photoUrl
        : undefined;
      const nonStrikerPhoto = nonStriker?.playerId
        ? playerByIdMap.get(nonStriker.playerId)?.player?.photoUrl
        : undefined;
      const bowlerPhoto = bowler?.playerId
        ? playerByIdMap.get(bowler.playerId)?.player?.photoUrl
        : undefined;

      return (
        <div className="absolute bottom-3 inset-x-2 pointer-events-none">
          <IsplScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            batTeamColor={getCustomTeamColorHex(displayLeftTeam)}
            batTeamTextColor={displayLeftTeam?.textColor}
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            bowlTeamColor={getCustomTeamColorHex(displayRightTeam)}
            bowlTeamTextColor={displayRightTeam?.textColor}
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            maxOvers={activeInn.maxOvers}
            inningsNumber={inningsNumber}
            crr={crr}
            rrr={rrr}
            target={inningsNumber === 2 ? target : null}
            needRuns={needRuns}
            needBalls={remBalls}
            batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
            batter1Runs={displayBatter1 ? displayBatter1.runs : 0}
            batter1Balls={displayBatter1 ? displayBatter1.balls : 0}
            batter1Dimmed={batter1Dimmed}
            batter1Photo={strikerPhoto}
            batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
            batter2Runs={displayBatter2 ? displayBatter2.runs : 0}
            batter2Balls={displayBatter2 ? displayBatter2.balls : 0}
            batter2Dimmed={batter2Dimmed}
            batter2Photo={nonStrikerPhoto}
            strikerIndex={1}
            bowlerName={bowler?.playerName || 'BOWLER'}
            bowlerFigs={`${bowler?.wickets ?? 0}-${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            bowlerPhoto={bowlerPhoto}
            showPlayerPhoto={Boolean(overlay.showPlayerPhoto)}
            balls={isplBallList}
            overCompletedDimmed={isOverCompletedWaitingBowler}
            tickerTitle={isplTickerTitle}
            winnerInfo={winnerInfo}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={liveActiveEvent}
          />
        </div>
      );
    }

    if (useStarPulseProPatti) {
      const leftHex = resolveTeamBrandHex(displayLeftTeam);
      const rightHex = resolveTeamBrandHex(displayRightTeam);
      const starPulseTournamentName = (
        activeMatchTournament?.name ||
        tournament?.name ||
        tournament?.shortName ||
        safeUser?.channelTitle ||
        'STAR EVENT LIVE'
      ).toUpperCase();
      const starPulseBrandTitle = (
        safeUser?.channelTitle || 'STAR EVENT LIVE'
      ).toUpperCase();

      if (overlay.mainCard.kind === 'NONE' && !showTransition) {
        if (mode === 'Bottom Need') {
          return (
            <StarPulseBottomNeedStrip
              batTeam={batTeam ?? team1}
              bowlTeam={bowlTeam ?? team2}
              needRuns={needRuns}
              needBalls={remBalls}
              target={target}
              reqRr={rrr}
              crr={crr}
              partnershipText={`PSHIP ${partnership.runs} (${partnership.balls})`}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={leftHex}
              rightColor={rightHex}
              runs={activeInn.runs}
              wickets={activeInn.wickets}
              oversText={formatOvers(activeInn.legalBalls)}
              maxOvers={activeInn.maxOvers}
              batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
              batter1Runs={displayBatter1 ? displayBatter1.runs : ''}
              batter1Balls={displayBatter1 ? displayBatter1.balls : ''}
              batter1Dimmed={batter1Dimmed}
              batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
              batter2Runs={displayBatter2 ? displayBatter2.runs : ''}
              batter2Balls={displayBatter2 ? displayBatter2.balls : ''}
              batter2Dimmed={batter2Dimmed}
              strikerIndex={1}
              tournamentName={starPulseTournamentName}
              winnerTeamName={winnerTeam?.name || winnerTeam?.shortName}
              winnerHeadline={isMatchCompleted ? winnerHeadline : undefined}
              isMatchCompleted={isMatchCompleted}
            />
          );
        }
        if (mode === 'Toss') {
          return (
            <StarPulseTossUpdateStrip
              team1={team1 ?? batTeam}
              team2={team2 ?? bowlTeam}
              tossWinnerName={tossWinnerTeam?.name || displayLeftTeam?.name || 'TEAM'}
              decision={match.tossDecision || 'BAT'}
              matchLabel={match.matchLabel}
              noteText={
                target && target > 0 ? `TARGET ${target}` : `1ST INN · ${activeInn.maxOvers} OV`
              }
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
              rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
            />
          );
        }
        if (mode === 'Versus') {
          return (
            <StarPulseVersusStrip
              team1={team1 ?? batTeam}
              team2={team2 ?? bowlTeam}
              matchLabel={match.matchLabel}
              tournamentName={starPulseTournamentName}
              venueText={match.venue || activeMatchTournament?.location || tournament?.location}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
              rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
            />
          );
        }
        if (mode === 'Tournament Name') {
          return (
            <StarPulseTournamentBanner
              tournamentName={starPulseTournamentName}
              seasonText={match.stageBadge}
              matchLabel={match.matchLabel}
              teamsText={`${(team1?.shortName || 'T1').toUpperCase()} VS ${(team2?.shortName || 'T2').toUpperCase()}`}
              venueText={match.venue || activeMatchTournament?.location || tournament?.location}
              team1={team1 ?? batTeam}
              team2={team2 ?? bowlTeam}
              leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
              rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
            />
          );
        }
        if (mode === 'Result') {
          const potmPlayer = match.playerOfMatchId
            ? findPlayerById(match.playerOfMatchId).player
            : undefined;
          return (
            <StarPulseResultStrip
              team1={inn1BatTeam ?? team1}
              team2={inn2BatTeam ?? team2}
              team1Score={`${inn1?.runs ?? 0}-${inn1?.wickets ?? 0} (${formatOvers(inn1?.legalBalls ?? 0)})`}
              team2Score={`${inn2?.runs ?? 0}-${inn2?.wickets ?? 0} (${formatOvers(inn2?.legalBalls ?? 0)})`}
              headline={winnerHeadline}
              potmShort={potmPlayer ? `POTM: ${potmPlayer.name}` : winnerSummaryLine}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(inn1BatTeam ?? team1)}
              rightColor={resolveTeamBrandHex(inn2BatTeam ?? team2)}
            />
          );
        }
        if (mode === 'Last 15 Balls') {
          const l15Runs = last15Balls.reduce((s, b) => s + (Number(b.totalRuns) || 0), 0);
          const l15Wkts = last15Balls.filter((b) => b.isWicket).length;
          const l15Legal = last15Balls.filter((b) => b.extraType === 'none' || b.extraType === 'BYE' || b.extraType === 'LB').length;
          const l15Rr = l15Legal > 0 ? ((l15Runs / l15Legal) * 6).toFixed(2) : '0.00';
          return (
            <StarPulseLast15BallsStrip
              balls={mapBallEventsForStarPulse(last15Balls, getBallPillLabel)}
              batTeam={batTeam ?? team1}
              bowlTeam={bowlTeam ?? team2}
              scoreText={`${activeInn.runs}-${activeInn.wickets}`}
              oversText={formatOvers(activeInn.legalBalls)}
              summaryText={`LAST 15 BALLS: ${l15Runs}/${l15Wkts} (RR: ${l15Rr})`}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(batTeam ?? team1)}
              rightColor={resolveTeamBrandHex(bowlTeam ?? team2)}
            />
          );
        }
        if (mode === "6's" || mode === "4's") {
          const isSix = mode === "6's";
          const t1Inn = match.innings[0];
          const t2Inn = match.innings[1];
          const t1Count = (Array.isArray(t1Inn.balls) ? t1Inn.balls : []).filter((b) =>
            isSix ? b.isBoundary6 : b.isBoundary4
          ).length;
          const t2Count = (Array.isArray(t2Inn.balls) ? t2Inn.balls : []).filter((b) =>
            isSix ? b.isBoundary6 : b.isBoundary4
          ).length;
          const hitterMap = new Map<string, { name: string; count: number }>();
          for (const innObj of [t1Inn, t2Inn]) {
            for (const b of Array.isArray(innObj.balls) ? innObj.balls : []) {
              if (isSix ? b.isBoundary6 : b.isBoundary4) {
                const pid = b.strikerId || '';
                const existing = hitterMap.get(pid);
                if (existing) {
                  existing.count += 1;
                } else {
                  const pName = findPlayerById(pid).player?.name || 'BATTER';
                  hitterMap.set(pid, { name: pName, count: 1 });
                }
              }
            }
          }
          const topHitters = Array.from(hitterMap.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 3);
          return (
            <StarPulseMatchSixesStrip
              kind={isSix ? 'SIXES' : 'FOURS'}
              team1={teamMap.get(t1Inn.battingTeamId) ?? team1}
              team2={teamMap.get(t2Inn.battingTeamId) ?? team2}
              team1Count={t1Count}
              team2Count={t2Count}
              topHitters={topHitters}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(teamMap.get(t1Inn.battingTeamId) ?? team1)}
              rightColor={resolveTeamBrandHex(teamMap.get(t2Inn.battingTeamId) ?? team2)}
            />
          );
        }
        if (mode === 'Current Partnership' || mode === 'Mini Curr. Partnership') {
          return (
            <StarPulsePartnershipStrip
              batTeam={batTeam ?? team1}
              bowlTeam={bowlTeam ?? team2}
              batter1Name={striker?.playerName || 'BATTER 1'}
              batter1Runs={striker?.runs ?? 0}
              batter1Balls={striker?.balls ?? 0}
              batter2Name={nonStriker?.playerName || 'BATTER 2'}
              batter2Runs={nonStriker?.runs ?? 0}
              batter2Balls={nonStriker?.balls ?? 0}
              partnershipRuns={partnership.runs}
              partnershipBalls={partnership.balls}
              subtitle={`${batTeam?.shortName || 'BAT'} ${activeInn.runs}-${activeInn.wickets} (${formatOvers(activeInn.legalBalls)})${target ? ` • TARGET ${target}` : ''}`}
              showTeamLogo={overlay.showTeamLogo}
              leftColor={resolveTeamBrandHex(batTeam ?? team1)}
              rightColor={resolveTeamBrandHex(bowlTeam ?? team2)}
            />
          );
        }
      }

      const isOverCompletedWaitingBowler = Boolean(
        mode !== 'Last 15 Balls' &&
          thisOverBalls.length === 0 &&
          activeInn.legalBalls > 0 &&
          activeInn.legalBalls % 6 === 0 &&
          (activeInn.pendingBowlerChange || activeInn.completed)
      );
      const starPulseSourceBalls =
        mode === 'Last 15 Balls'
          ? last15Balls
          : isOverCompletedWaitingBowler
            ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
            : thisOverBalls;

      const starPulseBallList = mapBallEventsForStarPulse(
        starPulseSourceBalls,
        getBallPillLabel
      );

      const inningsNumber: 1 | 2 = match.currentInningsIndex === 1 ? 2 : 1;
      const numericCrr = Number(crr);
      const projectedScore =
        Number.isFinite(numericCrr) && numericCrr > 0
          ? Math.max(activeInn.runs, Math.round(numericCrr * activeInn.maxOvers))
          : activeInn.runs;
      const isPowerplay =
        activeInn.maxOvers >= 6 &&
        activeInn.legalBalls < Math.max(12, Math.floor(activeInn.maxOvers * 0.3) * 6);
      const starPulseTossText = tossWinnerTeam
        ? `${(tossWinnerTeam.shortName || tossWinnerTeam.name).toUpperCase()} WON (${(match.tossDecision || 'BAT').toUpperCase()})`
        : `${(displayLeftTeam?.shortName || 'BAT').toUpperCase()} TO BAT`;

      return (
        <div className="absolute bottom-3 inset-x-0 pointer-events-none">
          <StarPulseScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            leftTeamColor={leftHex}
            rightTeamColor={rightHex}
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            maxOvers={activeInn.maxOvers}
            projectedScore={projectedScore}
            inningsNumber={inningsNumber}
            isPowerplay={isPowerplay}
            crr={crr}
            rrr={rrr}
            target={inningsNumber === 2 ? target : null}
            needRuns={needRuns}
            needBalls={remBalls}
            batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
            batter1Runs={displayBatter1 ? displayBatter1.runs : 0}
            batter1Balls={displayBatter1 ? displayBatter1.balls : 0}
            batter1Dimmed={batter1Dimmed}
            batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
            batter2Runs={displayBatter2 ? displayBatter2.runs : 0}
            batter2Balls={displayBatter2 ? displayBatter2.balls : 0}
            batter2Dimmed={batter2Dimmed}
            strikerIndex={1}
            bowlerName={bowler?.playerName || 'BOWLER'}
            bowlerFigs={`${bowler?.wickets ?? 0}-${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            balls={starPulseBallList}
            overCompletedDimmed={isOverCompletedWaitingBowler}
            tickerTitle={mode === 'Score' ? starPulseTournamentName : infoStrip}
            tournamentName={starPulseTournamentName}
            tossText={starPulseTossText}
            tossWinnerName={tossWinnerTeam?.name || tossWinnerTeam?.shortName}
            tossDecision={match.tossDecision || 'bat'}
            brandTitle={starPulseBrandTitle}
            winnerInfo={winnerInfo}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={liveActiveEvent}
          />
        </div>
      );
    }

    if (useCplProPatti) {
      const cplTournamentName = (
        activeMatchTournament?.name ||
        tournament?.name ||
        tournament?.shortName ||
        safeUser?.channelTitle ||
        'STAR EVENT LIVE'
      ).toUpperCase();

      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        (mode === 'Versus' || mode === 'Versus With Logo')
      ) {
        const cplV1Team = team1 ?? batTeam;
        const cplV2Team = team2 ?? bowlTeam;
        return (
          <CplVersusStrip
            team1={cplV1Team}
            team2={cplV2Team}
            team1Color={getCustomTeamColorHex(cplV1Team)}
            team2Color={getCustomTeamColorHex(cplV2Team)}
            tournamentName={cplTournamentName}
            venueText={match.venue || activeMatchTournament?.location || tournament?.location}
            showTeamLogo={mode === 'Versus With Logo'}
          />
        );
      }

      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        mode === 'Toss'
      ) {
        const cplT1 = team1 ?? batTeam;
        const cplT2 = team2 ?? bowlTeam;
        return (
          <div className="absolute bottom-3 inset-x-0 pointer-events-none">
            <CplTossStrip
              tossWinnerName={tossWinnerTeam?.name || displayLeftTeam?.name || 'TEAM'}
              decision={match.tossDecision || 'BAT'}
              team1={cplT1}
              team2={cplT2}
              team1Color={getCustomTeamColorHex(cplT1)}
              team2Color={getCustomTeamColorHex(cplT2)}
            />
          </div>
        );
      }

      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        mode === 'Tournament Name'
      ) {
        const cplT1 = team1 ?? batTeam;
        const cplT2 = team2 ?? bowlTeam;
        return (
          <CplTournamentBar
            tournamentName={cplTournamentName}
            venueText={match.venue || activeMatchTournament?.location || tournament?.location}
            tossWinnerName={tossWinnerTeam?.name}
            tossDecision={match.tossDecision}
            team1={cplT1}
            team2={cplT2}
            team1Color={getCustomTeamColorHex(cplT1)}
            team2Color={getCustomTeamColorHex(cplT2)}
          />
        );
      }

      const isOverCompletedWaitingBowler = Boolean(
        mode !== 'Last 15 Balls' &&
          thisOverBalls.length === 0 &&
          activeInn.legalBalls > 0 &&
          activeInn.legalBalls % 6 === 0 &&
          (activeInn.pendingBowlerChange || activeInn.completed)
      );
      const cplSourceBalls =
        mode === 'Last 15 Balls'
          ? last15Balls
          : isOverCompletedWaitingBowler
            ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
            : thisOverBalls;

      const cplBallList = cplSourceBalls.map((b) => ({
        id: b.id,
        label: getBallPillLabel(b),
        isBoundary4: !b.isWicket && (b.isBoundary4 || b.runsOffBat === 4),
        isBoundary6: !b.isWicket && (b.isBoundary6 || b.runsOffBat === 6),
        isWicket: Boolean(b.isWicket),
        isExtra: b.extraType !== 'none',
      }));

      const isPowerplay =
        activeInn.maxOvers >= 6 &&
        activeInn.legalBalls < Math.max(12, Math.floor(activeInn.maxOvers * 0.3) * 6);
      const inningsNumber: 1 | 2 = match.currentInningsIndex === 1 ? 2 : 1;
      const cplTossText = tossWinnerTeam
        ? `${(tossWinnerTeam.shortName || tossWinnerTeam.name).toUpperCase()} WON TOSS (${(match.tossDecision || 'BAT').toUpperCase()})`
        : undefined;

      let cplAtThisStageText: string | undefined;
      if (inningsNumber === 2 && inn1 && activeInn.legalBalls > 0) {
        const targetBalls = activeInn.legalBalls;
        let legalSeen = 0;
        let stageRuns = 0;
        let stageWkts = 0;
        for (const b of Array.isArray(inn1.balls) ? inn1.balls : []) {
          stageRuns += Number(b.totalRuns) || 0;
          if (b.isWicket) stageWkts += 1;
          if (b.isLegal) {
            legalSeen += 1;
            if (legalSeen >= targetBalls) break;
          }
        }
        const inn1Code = (inn1BatTeam?.shortName || inn1BatTeam?.name || 'T1')
          .trim()
          .toUpperCase()
          .slice(0, 4);
        cplAtThisStageText = `AT THIS STAGE ${inn1Code} ${stageRuns}-${stageWkts}`;
      }

      return (
        <div className="absolute bottom-3 inset-x-0 pointer-events-none">
          <CplScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            batTeamColor={getCustomTeamColorHex(displayLeftTeam)}
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            bowlTeamColor={getCustomTeamColorHex(displayRightTeam)}
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            maxOvers={activeInn.maxOvers}
            inningsNumber={inningsNumber}
            isPowerplay={isPowerplay}
            crr={crr}
            rrr={inningsNumber === 2 ? rrr : undefined}
            target={inningsNumber === 2 ? target : null}
            needRuns={needRuns}
            needBalls={remBalls}
            atThisStageText={cplAtThisStageText}
            batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
            batter1Runs={displayBatter1 ? displayBatter1.runs : 0}
            batter1Balls={displayBatter1 ? displayBatter1.balls : 0}
            batter1Dimmed={batter1Dimmed}
            batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
            batter2Runs={displayBatter2 ? displayBatter2.runs : 0}
            batter2Balls={displayBatter2 ? displayBatter2.balls : 0}
            batter2Dimmed={batter2Dimmed}
            strikerIndex={1}
            bowlerName={bowler?.playerName || 'BOWLER'}
            bowlerFigs={`${bowler?.wickets ?? 0}-${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            overCompletedDimmed={isOverCompletedWaitingBowler}
            balls={cplBallList}
            tossText={cplTossText}
            tournamentName={cplTournamentName}
            tickerTitle={mode === 'Score' ? cplTournamentName : infoStrip}
            winnerInfo={winnerInfo}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={overlay.fullScreenEventOverlay ? null : liveActiveEvent}
          />
        </div>
      );
    }

    if (useWc16x9ProPatti) {
      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        (mode === 'Versus' || mode === 'Versus With Logo')
      ) {
        const wcTournamentName = (
          activeMatchTournament?.name ||
          tournament?.name ||
          tournament?.shortName ||
          safeUser?.channelTitle ||
          'STAR EVENT LIVE'
        ).toUpperCase();
        return (
          <Wc16x9VersusStrip
            team1={team1 ?? batTeam}
            team2={team2 ?? bowlTeam}
            tournamentName={wcTournamentName}
            stageBadge={match.stageBadge}
            matchLabel={match.matchLabel}
            venueText={match.venue || activeMatchTournament?.location || tournament?.location}
            showTeamLogo={mode === 'Versus With Logo'}
          />
        );
      }

      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        mode === 'Toss'
      ) {
        const wcTossWinner = tossWinnerTeam ?? team1 ?? batTeam;
        const wcTossOpponent =
          wcTossWinner?.id === (team1 ?? batTeam)?.id
            ? team2 ?? bowlTeam
            : team1 ?? batTeam;
        return (
          <div className="absolute bottom-4 inset-x-0 pointer-events-none">
            <Wc16x9TossStrip
              tossWinnerTeam={wcTossWinner}
              opponentTeam={wcTossOpponent}
              decision={match.tossDecision || 'BAT'}
              showTeamLogo={displayShowLogo}
            />
          </div>
        );
      }

      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        mode === 'Tournament Name'
      ) {
        const wcTournamentRibbonName = (
          activeMatchTournament?.name ||
          tournament?.name ||
          tournament?.shortName ||
          safeUser?.channelTitle ||
          'STAR EVENT LIVE'
        ).toUpperCase();
        return <Wc16x9TournamentNameBar tournamentName={wcTournamentRibbonName} />;
      }

      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        mode === 'Need'
      ) {
        const wcNeedRuns =
          needRuns !== null
            ? needRuns
            : bottomNeedInfo
              ? Number(bottomNeedInfo.runsValue) || 0
              : 0;
        const wcNeedBalls =
          needRuns !== null
            ? remBalls
            : bottomNeedInfo
              ? Number(bottomNeedInfo.ballsValue) || 0
              : 0;
        return (
          <Wc16x9NeedCardOverlay
            needRuns={wcNeedRuns}
            needBalls={wcNeedBalls}
            teamLogo={displayLeftTeam?.logoUrl || safeUser?.channelLogoUrl}
          />
        );
      }

      if (
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        mode === 'Current Partnership'
      ) {
        const pB1Player = displayBatter1 ? findPlayerById(displayBatter1.playerId).player : undefined;
        const pB2Player = displayBatter2 ? findPlayerById(displayBatter2.playerId).player : undefined;
        return (
          <Wc16x9PartnershipCardOverlay
            partnershipRuns={partnership.runs}
            partnershipBalls={partnership.balls}
            batter1Name={displayBatter1?.playerName || 'BATTER 1'}
            batter1Runs={displayBatter1?.runs ?? 0}
            batter1Balls={displayBatter1?.balls ?? 0}
            batter1Photo={overlay.showPlayerPhoto ? pB1Player?.photoUrl : undefined}
            batter2Name={displayBatter2?.playerName || 'BATTER 2'}
            batter2Runs={displayBatter2?.runs ?? 0}
            batter2Balls={displayBatter2?.balls ?? 0}
            batter2Photo={overlay.showPlayerPhoto ? pB2Player?.photoUrl : undefined}
            team={displayLeftTeam ?? batTeam}
          />
        );
      }

      const wcLeftHex = getCustomTeamColorHex(displayLeftTeam) || undefined;
      const wcRightHex = getCustomTeamColorHex(displayRightTeam) || undefined;
      const isOverCompletedWaitingBowler = Boolean(
        mode !== 'Last 15 Balls' &&
          thisOverBalls.length === 0 &&
          activeInn.legalBalls > 0 &&
          activeInn.legalBalls % 6 === 0 &&
          (activeInn.pendingBowlerChange || activeInn.completed)
      );
      const wcSourceBalls =
        mode === 'Last 15 Balls'
          ? last15Balls
          : isOverCompletedWaitingBowler
            ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
            : thisOverBalls;
      const wcBallList = wcSourceBalls.map((b) => {
        const lbl = getBallPillLabel(b);
        return {
          id: b.id,
          label: lbl,
          isWicket: Boolean(b.isWicket),
          isBoundary4: !b.isWicket && b.runsOffBat === 4,
          isBoundary6: !b.isWicket && b.runsOffBat === 6,
          isExtra: Boolean(b.extraType === 'WD' || b.extraType === 'NB' || b.extraType === 'PENALTY'),
        };
      });
      const tossBanner = tossWinnerTeam
        ? `${(tossWinnerTeam.shortName || tossWinnerTeam.name).toUpperCase()} WON THE TOSS AND OPTED TO ${(match.tossDecision || 'BAT').toUpperCase()}`
        : `${(displayLeftTeam?.shortName || 'BAT').toUpperCase()} TO BAT`;
      const wcBottomText =
        winnerInfo?.headline
          ? winnerInfo.headline
          : bottomNeedInfo
            ? `NEED ${bottomNeedInfo.runsValue} ${bottomNeedInfo.middleTop} ${bottomNeedInfo.middleBottom} ${bottomNeedInfo.ballsValue} ${bottomNeedInfo.rightLabel}`
            : mode === 'Score'
              ? tossBanner
              : infoStrip || tossBanner;

      const isPowerplay =
        activeInn.maxOvers >= 6 &&
        activeInn.legalBalls < Math.max(12, Math.floor(activeInn.maxOvers * 0.3) * 6);

      const isSecondInningsChase =
        match.currentInningsIndex === 1 && target !== null && target > 0;
      const isNeedMode = mode === 'Need';
      const isBottomNeedMode = mode === 'Bottom Need';
      const isResultMode = mode === 'Result' || Boolean(winnerInfo?.headline);
      const isProjectedMode = mode === 'Projected Score';
      const isMiniPartnershipMode = mode === 'Mini Curr. Partnership';
      const isMiniComparisonMode = mode === 'Mini Match Comparison';
      const isMiniFieldMode = mode === 'Mini Player Position';
      const isBoundaryBadgeMode =
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        (mode === "6's" || mode === "4's");

      const wcBoundaryTotal = isBoundaryBadgeMode
        ? computeTournamentStats(
            state,
            activeMatchTournament?.id ?? tournament?.id
          ).reduce(
            (sum, s) => sum + (mode === "6's" ? s.sixes : s.fours),
            0
          )
        : 0;

      const numericWcCrr = Number(crr);
      const wcProjectedScore =
        Number.isFinite(numericWcCrr) && numericWcCrr > 0
          ? Math.max(activeInn.runs, Math.round(numericWcCrr * activeInn.maxOvers))
          : activeInn.runs;

      const batFullUpper = (
        displayLeftTeam?.name ||
        displayLeftTeam?.shortName ||
        'BATTING'
      ).toUpperCase();
      const shortVenue = (
        match.venue ||
        activeMatchTournament?.location ||
        tournament?.location ||
        'LIVE'
      )
        .split(',')[0]
        .trim()
        .toUpperCase();

      const chaseNeedBanner =
        isSecondInningsChase && needRuns !== null && needRuns > 0
          ? `${batFullUpper} NEED ${needRuns} RUNS OFF ${remBalls} BALLS`
          : '';

      const wcBannerMessage = isResultMode
        ? winnerInfo?.headline || infoStrip || tossBanner
        : isNeedMode
          ? chaseNeedBanner ||
            (bottomNeedInfo
              ? `${batFullUpper} NEED ${bottomNeedInfo.runsValue} RUNS OFF ${bottomNeedInfo.ballsValue} BALLS`
              : infoStrip || tossBanner)
          : isBottomNeedMode
            ? chaseNeedBanner ||
              (bottomNeedInfo
                ? `${batFullUpper} NEED ${bottomNeedInfo.runsValue} RUNS OFF ${bottomNeedInfo.ballsValue} BALLS`
                : infoStrip || tossBanner)
            : isProjectedMode
              ? `PROJECTED SCORE  ${wcProjectedScore}  (AT ${crr} RPO)`
              : undefined;

      const isLast15Mode = mode === 'Last 15 Balls';
      const l15Runs = last15Balls.reduce((s, b) => s + (Number(b.totalRuns) || 0), 0);
      const l15Wkts = last15Balls.filter((b) => b.isWicket).length;
      const l15Fours = last15Balls.filter((b) => b.isBoundary4).length;
      const l15Sixes = last15Balls.filter((b) => b.isBoundary6).length;
      const l15Legal = last15Balls.filter((b) => b.isLegal).length;
      const l15RunRate = l15Legal > 0 ? ((l15Runs / l15Legal) * 6).toFixed(2) : '0.00';
      const wcTopHoodStats = isLast15Mode
        ? {
            title: `LAST ${last15Balls.length > 0 ? last15Balls.length : 15} BALLS`,
            items: [
              { label: 'RUNS', value: l15Runs },
              { label: 'WICKETS', value: l15Wkts },
              { label: 'FOURS', value: l15Fours },
              { label: 'SIXES', value: l15Sixes },
              { label: 'RUN-RATE', value: l15RunRate },
            ],
          }
        : undefined;

      const isEarlyInn1 =
        match.currentInningsIndex === 0 &&
        activeInn.legalBalls < 18 &&
        Boolean(tossWinnerTeam);

      const wcCenterTopLabel = isNeedMode
        ? ''
        : isProjectedMode
          ? 'PROJECTED'
          : isSecondInningsChase
            ? 'TARGET'
            : isLast15Mode
              ? 'CURRENT RATE'
              : isEarlyInn1
                ? 'TOSS'
                : 'CRR';
      const wcCenterBottomLabel = isNeedMode
        ? shortVenue
        : isProjectedMode
          ? String(wcProjectedScore)
          : isSecondInningsChase
            ? String(target)
            : isLast15Mode
              ? crr
              : isEarlyInn1
                ? (tossWinnerTeam?.name || tossWinnerTeam?.shortName || '').toUpperCase()
                : crr;

      const wcInBarMode = isResultMode
        ? 'RESULT'
        : isMiniPartnershipMode
          ? 'MINI_PARTNERSHIP'
          : isMiniComparisonMode
            ? 'MINI_COMPARISON'
            : isLast15Mode
              ? 'TIMELINE'
              : isBottomNeedMode && isSecondInningsChase
                ? 'RATES'
                : 'NORMAL';

      const wcMiniPartnership = isMiniPartnershipMode
        ? {
            runs: partnership.runs,
            balls: partnership.balls,
            batter1Name: displayBatter1?.playerName || 'BATTER 1',
            batter1Runs: displayBatter1?.runs ?? 0,
            batter1Balls: displayBatter1?.balls ?? 0,
            batter2Name: displayBatter2?.playerName || 'BATTER 2',
            batter2Runs: displayBatter2?.runs ?? 0,
            batter2Balls: displayBatter2?.balls ?? 0,
          }
        : undefined;

      const inn1AtSameBalls = (() => {
        if (!inn1 || !Array.isArray(inn1.balls)) return null;
        const limit = activeInn.legalBalls;
        let legalCount = 0;
        let rSum = 0;
        let wSum = 0;
        for (const ball of inn1.balls) {
          rSum += Number(ball.totalRuns) || 0;
          if (ball.isWicket) wSum += 1;
          if (ball.isLegal) {
            legalCount += 1;
            if (legalCount >= limit) break;
          }
        }
        return { runs: rSum, wickets: wSum };
      })();

      const wcMiniComparison = isMiniComparisonMode
        ? {
            leftTeamName: (inn1BatTeam?.shortName || inn1BatTeam?.name || 'TEAM 1').toUpperCase(),
            leftScore: inn1AtSameBalls
              ? `${inn1AtSameBalls.runs}-${inn1AtSameBalls.wickets}`
              : `${inn1?.runs ?? 0}-${inn1?.wickets ?? 0}`,
            rightTeamName: (displayLeftTeam?.shortName || displayLeftTeam?.name || 'TEAM 2').toUpperCase(),
            rightScore: `${activeInn.runs}-${activeInn.wickets}`,
            afterOversText: `AFTER ${formatOvers(activeInn.legalBalls)} OVERS`,
          }
        : undefined;

      const hasSpecialSubStrip = Boolean(
        !wcBannerMessage &&
          !isLast15Mode &&
          !isMiniPartnershipMode &&
          !isMiniComparisonMode &&
          mode !== 'Score' &&
          mode !== 'Last Wicket' &&
          mode !== 'Last Bowler' &&
          infoStrip
      );

      if (isBoundaryBadgeMode) {
        return (
          <Wc16x9TournamentBoundaryBadge
            kind={mode === "6's" ? 'SIXES' : 'FOURS'}
            total={wcBoundaryTotal}
          />
        );
      }

      return (
        <div className="absolute bottom-4 inset-x-0 pointer-events-none">
          <Wc16x9ScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            leftTeamColor={wcLeftHex}
            rightTeamColor={wcRightHex}
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            maxOvers={activeInn.maxOvers}
            crr={crr}
            rrr={isSecondInningsChase ? rrr : undefined}
            needRuns={
              needRuns !== null
                ? needRuns
                : bottomNeedInfo
                  ? Number(bottomNeedInfo.runsValue) || 0
                  : undefined
            }
            needBalls={
              isSecondInningsChase
                ? remBalls
                : bottomNeedInfo
                  ? Number(bottomNeedInfo.ballsValue) || 0
                  : undefined
            }
            tossWinnerLabel={
              tossWinnerTeam
                ? (tossWinnerTeam.name || tossWinnerTeam.shortName || '').toUpperCase()
                : undefined
            }
            tournamentName={
              (
                activeMatchTournament?.name ||
                tournament?.name ||
                tournament?.shortName ||
                ''
              ).toUpperCase() || undefined
            }
            centerTopLabel={wcCenterTopLabel}
            centerBottomLabel={wcCenterBottomLabel}
            isPowerplay={isPowerplay}
            batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
            batter1Runs={displayBatter1 ? displayBatter1.runs : 0}
            batter1Balls={displayBatter1 ? displayBatter1.balls : 0}
            batter1Dimmed={batter1Dimmed}
            batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
            batter2Runs={displayBatter2 ? displayBatter2.runs : 0}
            batter2Balls={displayBatter2 ? displayBatter2.balls : 0}
            batter2Dimmed={batter2Dimmed}
            strikerIndex={1}
            bowlerName={bowler?.playerName || 'BOWLER'}
            bowlerFigs={`${bowler?.wickets ?? 0}-${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            balls={wcBallList}
            overCompletedDimmed={isOverCompletedWaitingBowler}
            bannerMessage={wcBannerMessage}
            inBarMode={wcInBarMode}
            miniPartnership={wcMiniPartnership}
            miniComparison={wcMiniComparison}
            showMiniFieldBadge={isMiniFieldMode}
            fieldSpots={safeFieldPositions}
            topHoodStats={wcTopHoodStats}
            activeEvent={liveActiveEvent}
            inningsFours={(Array.isArray(activeInn.balls) ? activeInn.balls : []).filter((b) => b.isBoundary4).length}
            inningsSixes={(Array.isArray(activeInn.balls) ? activeInn.balls : []).filter((b) => b.isBoundary6).length}
            bottomText={wcBottomText}
            showSubStrip={hasSpecialSubStrip}
          />
        </div>
      );
    }

    if (theme.barStyle) {
      const ballList = sharedSourceBalls.map((b) => ({
        id: b.id,
        label: getBallPillLabel(b),
        isBoundary4: b.isBoundary4,
        isBoundary6: b.isBoundary6,
        isWicket: b.isWicket,
        isExtra: b.extraType !== 'none',
      }));

      const renderProBadge = (team: Team | undefined) => {
        if (!displayShowLogo) return null;
        if (team?.logoUrl) {
          return (
            <img
              src={team.logoUrl}
              alt={team.shortName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 object-contain shrink-0"
            />
          );
        }
        return (
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center font-display font-black text-[10px] border-2 border-white/60 shrink-0"
            style={{
              background: team?.customColor ? getTeamColorHex(team) : theme.secondary,
              color: team?.customColor ? getTeamTextColorHex(team) : '#FFFFFF',
            }}
          >
            {(team?.shortName || 'TM').slice(0, 3)}
          </div>
        );
      };

      return (
        <div className="absolute bottom-4 inset-x-6 pointer-events-none">
          <ProScoreboardBar
            barStyle={theme.barStyle}
            leftTeam={displayLeftTeam?.shortName || 'BAT'}
            rightTeam={displayRightTeam?.shortName || 'BOWL'}
            strikerName={displayBatter1?.playerName || 'Next Batter...'}
            strikerScore={displayBatter1 ? `${displayBatter1.runs} (${displayBatter1.balls})` : ''}
            strikerDimmed={batter1Dimmed}
            nonStrikerName={displayBatter2?.playerName || 'Next Batter...'}
            nonStrikerScore={displayBatter2 ? `${displayBatter2.runs} (${displayBatter2.balls})` : ''}
            nonStrikerDimmed={batter2Dimmed}
            scoreText={`${activeInn.runs} - ${activeInn.wickets}`}
            oversText={`${formatOvers(activeInn.legalBalls)} (${activeInn.maxOvers})`}
            bowlerName={bowler?.playerName || 'Bowler'}
            bowlerFigures={`${bowler?.wickets ?? 0}-${bowler?.runs ?? 0} (${bowler?.overs ?? '0.0'})`}
            overCompletedDimmed={sharedIsOverCompletedWaitingBowler}
            balls={ballList}
            infoStrip={infoStrip}
            footerRight={`${match.matchLabel} · ${safeUser?.watermarkText || 'STAREVENT.LIVE'}`}
            accentColor={theme.accent}
            primaryColor={theme.primary}
            leftBadgeExtra={renderProBadge(displayLeftTeam)}
            rightBadgeExtra={renderProBadge(displayRightTeam)}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={liveActiveEvent}
          />
        </div>
      );
    }

    const fallbackEventLabel = liveActiveEvent
      ? (() => {
          const u = liveActiveEvent.type.replace(/!+/g, '').toUpperCase();
          if (u === 'FOUR' || u === '4') return { badge: 'BOUNDARY', label: 'FOUR', caption: '4 RUNS', bg: `linear-gradient(90deg, ${theme.primary}, ${theme.accent}, ${theme.primary})` };
          if (u === 'SIX' || u === '6') return { badge: 'MAXIMUM', label: 'SIX', caption: '6 RUNS', bg: `linear-gradient(90deg, ${theme.secondary}, ${theme.primary}, ${theme.secondary})` };
          if (u === 'WICKET' || u === 'OUT') return { badge: 'OUT', label: 'WICKET', caption: 'BATTER DISMISSED', bg: 'linear-gradient(90deg, #7F1D1D, #DC2626, #7F1D1D)' };
          if (u.includes('NO')) return { badge: 'EXTRA', label: 'NO BALL', caption: 'FREE HIT COMING UP', bg: `linear-gradient(90deg, ${theme.primary}, #EA580C, ${theme.primary})` };
          if (u.includes('WIDE')) return { badge: 'EXTRA', label: 'WIDE BALL', caption: '+1 EXTRA RUN', bg: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary}, ${theme.primary})` };
          if (u.includes('FREE')) return { badge: 'BONUS', label: 'FREE HIT', caption: 'NO DISMISSAL OFF BAT', bg: `linear-gradient(90deg, #065F46, #059669, #065F46)` };
          return { badge: 'LIVE', label: u, caption: (safeUser?.channelTitle || 'STAR EVENT LIVE').replace(/!+/g, ''), bg: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary}, ${theme.primary})` };
        })()
      : null;

    return (
      <div className="absolute bottom-4 inset-x-6 pointer-events-none">
        <div
          className="rounded-xl overflow-hidden shadow-2xl border-2 text-white"
          style={{
            background: theme.surface,
            borderColor: theme.accent,
          }}
        >
          {fallbackEventLabel ? (
            <div
              key={liveActiveEvent?.id}
              className="px-6 py-4 flex items-center justify-center gap-4"
              style={{ background: fallbackEventLabel.bg }}
            >
              <span
                className="px-2.5 py-0.5 rounded font-display font-black text-xs uppercase tracking-widest text-slate-950"
                style={{ background: theme.accent }}
              >
                {fallbackEventLabel.badge}
              </span>
              <span className="font-display font-black text-2xl sm:text-3xl uppercase tracking-wider text-white">
                {fallbackEventLabel.label}
              </span>
              <span className="text-xs font-extrabold uppercase tracking-widest text-white/85">
                {fallbackEventLabel.caption}
              </span>
            </div>
          ) : patiBanner ? (
            <div
              className="px-5 py-3 flex items-center justify-between gap-4"
              style={{
                background: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary}, ${theme.primary})`,
              }}
            >
              <div className="flex items-center gap-2 shrink-0">
                {(displayShowLogo || patiBanner.forceShowLogos) && renderTeamBadge(displayLeftTeam, 'w-9 h-9')}
                {patiBanner.badge && (
                  <span
                    className="px-2.5 py-0.5 rounded font-display font-black text-[11px] uppercase tracking-widest text-slate-950"
                    style={{ background: theme.accent }}
                  >
                    {patiBanner.badge}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 text-center">
                {patiBanner.kind === 'VERSUS' && patiBanner.leftTeamName && patiBanner.rightTeamName ? (
                  <div className="flex items-center justify-center gap-3">
                    <span className="font-display font-black text-lg uppercase truncate">
                      {patiBanner.leftTeamName}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded font-display font-black text-xs text-slate-950"
                      style={{ background: theme.accent }}
                    >
                      VS
                    </span>
                    <span className="font-display font-black text-lg uppercase truncate">
                      {patiBanner.rightTeamName}
                    </span>
                  </div>
                ) : (
                  <p className="font-display font-black text-lg sm:text-xl uppercase tracking-wide truncate">
                    {patiBanner.headline}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(displayShowLogo || patiBanner.forceShowLogos) && renderTeamBadge(displayRightTeam, 'w-9 h-9')}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[auto_1fr_1fr] items-stretch">
              {/* Score Block */}
              <div
                className="px-5 py-2.5 flex items-center gap-3"
                style={{
                  background: `linear-gradient(135deg, ${theme.primary}, ${theme.secondary})`,
                }}
              >
                {renderTeamBadge(batTeam, 'w-10 h-10')}
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-display font-black text-base uppercase">
                      {batTeam?.shortName || 'BAT'}
                    </span>
                    <span
                      className="font-display font-black text-2xl sm:text-3xl tabular-nums"
                      style={{ color: theme.accent }}
                    >
                      <RollingScoreText value={`${activeInn.runs}-${activeInn.wickets}`} />
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-white/85 tabular-nums">
                    OVERS <RollingScoreText value={formatOvers(activeInn.legalBalls)} /> / {activeInn.maxOvers}
                  </p>
                </div>
              </div>

              {/* Batters Block */}
              <div className="px-4 py-2 flex flex-col justify-center gap-1 border-r border-white/15 bg-black/25">
                <div
                  className="flex items-center justify-between text-xs sm:text-sm"
                  style={{
                    opacity: batter1Dimmed ? 0.42 : 1,
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <span className="font-bold truncate inline-flex items-center gap-1.5 min-w-0">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      className="w-4 h-4 shrink-0"
                      style={{ color: theme.accent }}
                      aria-label="On strike"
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
                    <span className="truncate">{displayBatter1?.playerName || 'Next Batter...'}</span>
                  </span>
                  <span className="font-black tabular-nums ml-2 shrink-0">
                    {displayBatter1 ? (
                      <>
                        <RollingScoreText value={displayBatter1.runs} />
                        <span className="text-white/70 text-[11px] font-semibold">
                          ({displayBatter1.balls})
                        </span>
                      </>
                    ) : null}
                  </span>
                </div>
                <div
                  className="flex items-center justify-between text-xs sm:text-sm text-white"
                  style={{
                    opacity: batter2Dimmed ? 0.42 : 0.8,
                    transition: 'opacity 220ms ease',
                  }}
                >
                  <span className="font-semibold truncate pl-5.5">
                    {displayBatter2?.playerName || 'Next Batter...'}
                  </span>
                  <span className="font-bold tabular-nums ml-2 shrink-0">
                    {displayBatter2 ? (
                      <>
                        <RollingScoreText value={displayBatter2.runs} />
                        <span className="text-white/60 text-[11px]">
                          ({displayBatter2.balls})
                        </span>
                      </>
                    ) : null}
                  </span>
                </div>
              </div>

              {/* Bowler & Balls Block OR Oversized Bottom Need Block */}
              <div className="px-4 py-2 flex flex-col justify-center gap-1.5 bg-black/35">
                {bottomNeedInfo ? (
                  <div className="w-full h-full flex items-center justify-between tabular-nums">
                    <div className="flex-1 flex items-center justify-center px-1">
                      <span
                        className="font-display font-black text-3xl leading-none"
                        style={{ color: theme.accent }}
                      >
                        {bottomNeedInfo.runsValue}
                      </span>
                    </div>
                    <div className="h-9 w-[1.5px] bg-white/35 shrink-0" aria-hidden="true" />
                    <div className="flex flex-col items-center justify-center px-2 leading-none shrink-0">
                      <span className="font-display font-black text-[11px] uppercase tracking-wider text-white">
                        {bottomNeedInfo.middleTop}
                      </span>
                      <span className="font-display font-black text-[11px] uppercase tracking-wider text-white/90">
                        {bottomNeedInfo.middleBottom}
                      </span>
                    </div>
                    <div className="h-9 w-[1.5px] bg-white/35 shrink-0" aria-hidden="true" />
                    <div className="flex-1 flex items-center justify-center px-1">
                      <span
                        className="font-display font-black text-3xl leading-none"
                        style={{ color: theme.accent }}
                      >
                        {bottomNeedInfo.ballsValue}
                      </span>
                    </div>
                    <div className="h-9 w-[1.5px] bg-white/35 shrink-0" aria-hidden="true" />
                    <div className="flex items-center justify-center pl-2.5 pr-1 shrink-0">
                      <span className="font-display font-black text-sm uppercase tracking-wider text-white">
                        {bottomNeedInfo.rightLabel}
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      className="flex items-center justify-between text-xs sm:text-sm"
                      style={{
                        opacity: sharedIsOverCompletedWaitingBowler ? 0.42 : 1,
                        transition: 'opacity 220ms ease',
                      }}
                    >
                      <span className="font-bold truncate">
                        {bowler?.playerName || 'Bowler'}
                      </span>
                      <span
                        className="font-black tabular-nums ml-2"
                        style={{ color: theme.accent }}
                      >
                        {bowler?.wickets ?? 0}-{bowler?.runs ?? 0} ({bowler?.overs ?? '0.0'})
                      </span>
                    </div>
                    <div
                      className="flex items-center gap-1 overflow-hidden"
                      style={{
                        opacity: sharedIsOverCompletedWaitingBowler ? 0.42 : 1,
                        transition: 'opacity 220ms ease',
                      }}
                    >
                      {sharedSourceBalls.map(renderBallDot)}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Info Ticker Strip */}
          <div
            className="px-4 py-1 flex items-center justify-between text-[11px] font-bold tracking-wide"
            style={{ background: theme.primary }}
          >
            <span className="truncate">{patiBanner?.subline || infoStrip}</span>
            <span className="uppercase shrink-0 ml-4" style={{ color: theme.accent }}>
              {match.matchLabel} · {safeUser?.watermarkText || 'STAREVENT.LIVE'}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const renderCompactLeftCenterPatti = () => {
    if (
      !match ||
      !activeInn ||
      isMatchSummaryActive ||
      isCarbonRedFullScreenCardActive ||
      isCarbonRedVersusWithLogoActive ||
      isLightningProVersusWithLogoActive ||
      isCarbonRedNeedCardActive ||
      isLightningProNeedCardActive ||
      isCarbonRedFullScreenEventActive ||
      isStarPulseFullScreenCardActive ||
      isStarPulseVersusWithLogoActive ||
      isStarPulseNeedCardActive ||
      isStarPulsePotmStripActive
    ) {
      return null;
    }

    const mode = overlay.bottomScoreMode;
    if (mode !== 'Last Wicket' && mode !== 'Last Bowler') {
      return null;
    }

    const isWicketMode = mode === 'Last Wicket';
    const safeFow = Array.isArray(activeInn.fallOfWickets) ? activeInn.fallOfWickets : [];
    const lastW = safeFow[safeFow.length - 1];
    const lastWicketBatterStats = lastW
      ? battingCard.find((b) => b.playerId === lastW.playerId)
      : undefined;
    const lastWicketPlayer = lastW ? findPlayerById(lastW.playerId).player : undefined;

    const resolvedLastBowlerId =
      activeInn.previousOverBowlerId ||
      activeInn.bowlerId ||
      bowlingCard[bowlingCard.length - 1]?.playerId ||
      '';
    const lastBowlerStats =
      bowlingCard.find((b) => b.playerId === resolvedLastBowlerId) ||
      bowler ||
      bowlingCard[bowlingCard.length - 1];
    const lastBowlerPlayer = lastBowlerStats
      ? findPlayerById(lastBowlerStats.playerId).player
      : undefined;

    const badgeBg = useCarbonRedProPatti
      ? isWicketMode
        ? '#DC2626'
        : '#EA580C'
      : isWicketMode
        ? '#DC2626'
        : theme.accent;
    const badgeColor =
      isWicketMode || useCarbonRedProPatti
        ? '#FFFFFF'
        : '#09090B';
    const shellBg = useCarbonRedProPatti
      ? 'linear-gradient(95deg, #060609 0%, #16161c 58%, #09090d 100%)'
      : `linear-gradient(95deg, ${theme.surface}F5 0%, ${theme.primary}EE 65%, ${theme.surface}F5 100%)`;
    const borderAccent = useCarbonRedProPatti
      ? '#EF4444'
      : theme.accent;

    const activePhotoUrl = useIsplProPatti && overlay.showPlayerPhoto
      ? isWicketMode
        ? lastWicketPlayer?.photoUrl
        : lastBowlerPlayer?.photoUrl
      : undefined;

    // Dedicated World Asia Cup 2025 Last Wicket & Last Bowler Cards
    if (useWc16x9ProPatti) {
      if (isWicketMode) {
        const wicketBall = lastW
          ? [...(Array.isArray(activeInn.balls) ? activeInn.balls : [])]
              .reverse()
              .find((b) => b.isWicket && (b.dismissedPlayerId || b.strikerId) === lastW.playerId)
          : undefined;
        const bowlTeamObj = bowlTeam ?? team2;
        const bowlerObj = wicketBall?.bowlerId
          ? bowlTeamObj?.players?.find((p) => p.id === wicketBall.bowlerId)
          : undefined;
        const bowlerLast = bowlerObj?.name
          ? bowlerObj.name.trim().split(/\s+/).slice(-1)[0].toUpperCase()
          : '';
        const fielderLast = wicketBall?.fielderName
          ? wicketBall.fielderName.trim().split(/\s+/).slice(-1)[0].toUpperCase()
          : '';
        const wt = (wicketBall?.wicketType || lastW?.wicketType || '').trim().toLowerCase();
        let wcDismissal = 'NO WICKETS FALLEN YET';
        if (lastW) {
          if (wt.includes('caught') || wt === 'c') {
            wcDismissal = wt.includes('bowled')
              ? `c & b ${bowlerLast}`.trim()
              : [fielderLast ? `c ${fielderLast}` : 'c', bowlerLast ? `b ${bowlerLast}` : '']
                  .filter(Boolean)
                  .join('  ');
          } else if (wt.includes('lbw')) {
            wcDismissal = ['lbw', bowlerLast ? `b ${bowlerLast}` : ''].filter(Boolean).join('  ');
          } else if (wt.includes('stump')) {
            wcDismissal = [fielderLast ? `st ${fielderLast}` : 'st', bowlerLast ? `b ${bowlerLast}` : '']
              .filter(Boolean)
              .join('  ');
          } else if (wt.includes('run out') || wt === 'runout') {
            wcDismissal = fielderLast ? `run out (${fielderLast})` : 'run out';
          } else if (wt.includes('bowled')) {
            wcDismissal = bowlerLast ? `b ${bowlerLast}` : 'bowled';
          } else {
            wcDismissal =
              lastWicketBatterStats?.dismissalText &&
              lastWicketBatterStats.dismissalText.toLowerCase() !== 'not out'
                ? lastWicketBatterStats.dismissalText.toUpperCase()
                : lastW.wicketType.toUpperCase();
          }
        }
        return (
          <Wc16x9LastWicketCard
            key={`wc-lw-${lastW?.playerId || 'none'}-${lastW?.wicketNumber ?? 0}`}
            batterName={lastW?.playerName || lastWicketPlayer?.name || 'NO WICKET YET'}
            dismissalText={wcDismissal}
            runs={lastWicketBatterStats?.runs ?? 0}
            balls={lastWicketBatterStats?.balls ?? 0}
            fours={lastWicketBatterStats?.fours ?? 0}
            sixes={lastWicketBatterStats?.sixes ?? 0}
            strikeRate={
              lastWicketBatterStats?.balls && lastWicketBatterStats.balls > 0
                ? ((lastWicketBatterStats.runs / lastWicketBatterStats.balls) * 100).toFixed(2)
                : String(lastWicketBatterStats?.sr ?? '0.00')
            }
            team={batTeam ?? team1}
            showTeamLogo={overlay.showTeamLogo}
          />
        );
      }

      const bBalls = (Array.isArray(activeInn.balls) ? activeInn.balls : []).filter(
        (b) => b.bowlerId === lastBowlerStats?.playerId
      );
      const dotCount = bBalls.filter(
        (b) => b.isLegal && !b.isWicket && b.totalRuns === 0
      ).length;
      const bEcon = lastBowlerStats?.economy ?? '0.00';
      const bSubtitle = lastBowlerStats
        ? `ECON ${bEcon}  ·  DOTS ${dotCount}`
        : 'NO BOWLER DATA YET';

      return (
        <Wc16x9LastBowlerCard
          key={`wc-lb-${lastBowlerStats?.playerId || 'none'}-${lastBowlerStats?.overs || '0.0'}`}
          bowlerName={lastBowlerStats?.playerName || lastBowlerPlayer?.name || 'BOWLER'}
          subtitleText={bSubtitle}
          figures={
            lastBowlerStats
              ? `${lastBowlerStats.wickets}-${lastBowlerStats.runs}`
              : '0-0'
          }
          overs={lastBowlerStats?.overs || '0.0'}
          maidens={lastBowlerStats?.maidens ?? 0}
          dots={dotCount}
          runs={lastBowlerStats?.runs ?? 0}
          wickets={lastBowlerStats?.wickets ?? 0}
          economy={String(bEcon)}
          team={bowlTeam ?? team2}
          showTeamLogo={overlay.showTeamLogo}
        />
      );
    }

    // Dedicated CPL Last Wicket & Last Bowler Cards (`image_dd2b5645.png`)
    if (useCplProPatti) {
      const cplIsPowerplay =
        activeInn.maxOvers >= 6 &&
        activeInn.legalBalls < Math.max(12, Math.floor(activeInn.maxOvers * 0.3) * 6);
      const batCodeCpl = (batTeam?.shortName || batTeam?.name || 'BAT').slice(0, 4).toUpperCase();
      const bowlCodeCpl = (bowlTeam?.shortName || bowlTeam?.name || 'BWL').slice(0, 4).toUpperCase();

      if (isWicketMode) {
        const wicketBall = lastW
          ? [...(Array.isArray(activeInn.balls) ? activeInn.balls : [])]
              .reverse()
              .find((b) => b.isWicket && (b.dismissedPlayerId || b.strikerId) === lastW.playerId)
          : undefined;
        const bowlTeamObj = bowlTeam ?? team2;
        const bowlerObj = wicketBall?.bowlerId
          ? bowlTeamObj?.players?.find((p) => p.id === wicketBall.bowlerId)
          : undefined;
        const bowlerLast = bowlerObj?.name
          ? bowlerObj.name.trim().split(/\s+/).slice(-1)[0].toUpperCase()
          : '';
        const fielderLast = wicketBall?.fielderName
          ? wicketBall.fielderName.trim().split(/\s+/).slice(-1)[0].toUpperCase()
          : '';
        const wt = (wicketBall?.wicketType || lastW?.wicketType || '').trim().toLowerCase();
        let cplDismissal = 'NO WICKETS FALLEN YET';
        if (lastW) {
          if (wt.includes('caught') || wt === 'c') {
            cplDismissal = wt.includes('bowled')
              ? `c & b ${bowlerLast}`.trim()
              : [fielderLast ? `c ${fielderLast}` : 'c', bowlerLast ? `b ${bowlerLast}` : '']
                  .filter(Boolean)
                  .join('   ');
          } else if (wt.includes('lbw')) {
            cplDismissal = ['lbw', bowlerLast ? `b ${bowlerLast}` : ''].filter(Boolean).join('   ');
          } else if (wt.includes('stump')) {
            cplDismissal = [fielderLast ? `st ${fielderLast}` : 'st', bowlerLast ? `b ${bowlerLast}` : '']
              .filter(Boolean)
              .join('   ');
          } else if (wt.includes('run out') || wt === 'runout') {
            cplDismissal = fielderLast ? `run out (${fielderLast})` : 'run out';
          } else if (wt.includes('bowled')) {
            cplDismissal = bowlerLast ? `b ${bowlerLast}` : 'bowled';
          } else {
            cplDismissal =
              lastWicketBatterStats?.dismissalText &&
              lastWicketBatterStats.dismissalText.toLowerCase() !== 'not out'
                ? lastWicketBatterStats.dismissalText
                : lastW.wicketType || 'OUT';
          }
        }
        return (
          <CplLastWicketCard
            batterName={lastW?.playerName || lastWicketBatterStats?.playerName || 'NO WICKET YET'}
            dismissalText={cplDismissal}
            runs={lastWicketBatterStats?.runs ?? 0}
            balls={lastWicketBatterStats?.balls ?? 0}
            teamLogo={overlay.showTeamLogo ? batTeam?.logoUrl : undefined}
            teamColor={getCustomTeamColorHex(batTeam ?? team1)}
            oppColor={getCustomTeamColorHex(bowlTeam ?? team2)}
            batCode={batCodeCpl}
            bowlCode={bowlCodeCpl}
            scoreRuns={activeInn.runs}
            scoreWickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            isPowerplay={cplIsPowerplay}
          />
        );
      }

      return (
        <CplLastBowlerCard
          bowlerName={lastBowlerStats?.playerName || 'BOWLER'}
          wickets={lastBowlerStats?.wickets ?? 0}
          runs={lastBowlerStats?.runs ?? 0}
          overs={lastBowlerStats?.overs ?? '0.0'}
          economy={lastBowlerStats?.economy !== undefined ? String(lastBowlerStats.economy) : undefined}
          teamLogo={overlay.showTeamLogo ? bowlTeam?.logoUrl : undefined}
          teamColor={getCustomTeamColorHex(bowlTeam ?? team2)}
          oppColor={getCustomTeamColorHex(batTeam ?? team1)}
          batCode={batCodeCpl}
          bowlCode={bowlCodeCpl}
          scoreRuns={activeInn.runs}
          scoreWickets={activeInn.wickets}
          oversText={formatOvers(activeInn.legalBalls)}
          isPowerplay={cplIsPowerplay}
        />
      );
    }

    // Dedicated Star Event Pulse Pro Lower-Third Cards for Last Wicket (#3) & Last Bowler (#4)
    if (useStarPulseProPatti) {
      if (isWicketMode) {
        const dismissalLine = lastW
          ? (
              lastWicketBatterStats?.dismissalText &&
              lastWicketBatterStats.dismissalText.toLowerCase() !== 'not out'
                ? lastWicketBatterStats.dismissalText
                : `${lastW.wicketType}`
            ).toUpperCase()
          : 'NO WICKETS FALLEN YET';
        const batterRunsVal = lastWicketBatterStats?.runs ?? 0;
        const batterBallsVal = lastWicketBatterStats?.balls ?? 0;
        const batterSrVal =
          batterBallsVal > 0
            ? ((batterRunsVal / batterBallsVal) * 100).toFixed(1)
            : String(lastWicketBatterStats?.sr ?? '0.0');
        return (
          <StarPulseLastWicketCard
            batterName={lastW?.playerName || 'NO WICKET YET'}
            dismissalText={dismissalLine}
            runs={batterRunsVal}
            balls={batterBallsVal}
            fours={lastWicketBatterStats?.fours ?? 0}
            sixes={lastWicketBatterStats?.sixes ?? 0}
            sr={batterSrVal}
            fowText={
              lastW
                ? `${lastW.scoreAtFall}-${lastW.wicketNumber} (${lastW.oversAtFall} OV)`
                : '0-0 (0.0)'
            }
            bowlerName={lastBowlerStats?.playerName}
            bowlerFigs={
              lastBowlerStats
                ? `${lastBowlerStats.wickets}-${lastBowlerStats.runs} (${lastBowlerStats.overs})`
                : undefined
            }
            batTeam={batTeam ?? team1}
            bowlTeam={bowlTeam ?? team2}
            showTeamLogo={overlay.showTeamLogo}
            leftColor={resolveTeamBrandHex(batTeam ?? team1)}
            rightColor={resolveTeamBrandHex(bowlTeam ?? team2)}
          />
        );
      }

      const bBalls = (Array.isArray(activeInn.balls) ? activeInn.balls : []).filter(
        (b) => b.bowlerId === lastBowlerStats?.playerId
      );
      const bDots = bBalls.filter(
        (b) => (Number(b.totalRuns) || 0) === 0 && b.extraType === 'none'
      ).length;
      return (
        <StarPulseLastBowlerCard
          bowlerName={lastBowlerStats?.playerName || 'BOWLER'}
          bowlingStyle={lastBowlerPlayer?.role}
          wickets={lastBowlerStats?.wickets ?? 0}
          runs={lastBowlerStats?.runs ?? 0}
          overs={lastBowlerStats?.overs ?? '0.0'}
          maidens={lastBowlerStats?.maidens ?? 0}
          economy={String(lastBowlerStats?.economy ?? '0.00')}
          dots={bDots}
          recentBalls={mapBallEventsForStarPulse(bBalls.slice(-6), getBallPillLabel)}
          bowlTeam={bowlTeam ?? team2}
          oppTeam={batTeam ?? team1}
          showTeamLogo={overlay.showTeamLogo}
          leftColor={resolveTeamBrandHex(bowlTeam ?? team2)}
          rightColor={resolveTeamBrandHex(batTeam ?? team1)}
        />
      );
    }

    // Dedicated Lightning Premier Last Wicket & Last Bowler Cards
    if (useLightningProPatti) {
      if (isWicketMode) {
        return (
          <LightningProLastWicketCard
            batterName={lastW?.playerName || lastWicketBatterStats?.playerName || 'NO WICKET YET'}
            dismissalText={lastWicketBatterStats?.dismissalText || 'OUT'}
            runs={lastWicketBatterStats?.runs ?? 0}
            balls={lastWicketBatterStats?.balls ?? 0}
            teamLogo={overlay.showTeamLogo ? batTeam?.logoUrl : undefined}
          />
        );
      }
      return (
        <LightningProLastBowlerCard
          bowlerName={lastBowlerStats?.playerName || 'BOWLER'}
          wickets={lastBowlerStats?.wickets ?? 0}
          runs={lastBowlerStats?.runs ?? 0}
          overs={lastBowlerStats?.overs ?? '0.0'}
          teamLogo={overlay.showTeamLogo ? bowlTeam?.logoUrl : undefined}
        />
      );
    }

    // Dedicated Black & White (Carbon Red Pro) Broadcast Lower-Third Card for Last Wicket & Last Bowler (enabled across all themes except IPL 25 dedicated cards & ISPL photo cards)
    if (!useStarPulseProPatti && !(useIsplProPatti && activePhotoUrl)) {
      const emblemLogo = isWicketMode ? batTeam?.logoUrl : bowlTeam?.logoUrl;
      const emblemCode = isWicketMode
        ? (batTeam?.shortName || batTeam?.name || 'BAT').slice(0, 3).toUpperCase()
        : (bowlTeam?.shortName || bowlTeam?.name || 'BWL').slice(0, 3).toUpperCase();
      const rawFullName = (
        isWicketMode
          ? lastW?.playerName || ''
          : lastBowlerStats?.playerName || 'BOWLER'
      )
        .trim()
        .toUpperCase();
      const nameParts = rawFullName.split(/\s+/).filter(Boolean);
      const topNameLine =
        nameParts.length >= 2
          ? nameParts.slice(0, -1).join(' ')
          : isWicketMode
            ? (batTeam?.name || 'LAST WICKET').toUpperCase()
            : (bowlTeam?.name || 'LAST BOWLER').toUpperCase();
      const mainNameLine =
        nameParts.length >= 2
          ? nameParts[nameParts.length - 1]
          : rawFullName || (isWicketMode ? 'NO WICKET YET' : 'BOWLER');

      const dismissalLine = isWicketMode
        ? lastW
          ? (
              lastWicketBatterStats?.dismissalText &&
              lastWicketBatterStats.dismissalText.toLowerCase() !== 'not out'
                ? lastWicketBatterStats.dismissalText
                : `${lastW.wicketType} · ${lastW.scoreAtFall}/${lastW.wicketNumber} (${lastW.oversAtFall} OV)`
            ).toUpperCase()
          : 'NO WICKETS FALLEN YET'
        : `O ${lastBowlerStats?.overs ?? '0.0'} · M ${lastBowlerStats?.maidens ?? 0} · R ${lastBowlerStats?.runs ?? 0} · W ${lastBowlerStats?.wickets ?? 0}`;

      const batterRunsVal = lastWicketBatterStats?.runs ?? 0;
      const batterBallsVal = lastWicketBatterStats?.balls ?? 0;
      const batterSrVal =
        batterBallsVal > 0
          ? Math.round((batterRunsVal / batterBallsVal) * 100)
          : Math.round(Number(lastWicketBatterStats?.sr || 0));

      return (
        <div
          className="absolute z-25 pointer-events-none select-none"
          style={{
            left: '50%',
            bottom: '2.8%',
            transform: 'translateX(-50%)',
            width: 'min(650px, 84%)',
          }}
        >
          <div
            key={`cr-lw-patti-${mode}-${isWicketMode ? lastW?.wicketNumber ?? 'none' : lastBowlerStats?.playerId ?? 'none'}`}
            className="relative flex items-stretch overflow-hidden cr-anim-lw-card"
            style={{
              height: 112,
              background:
                'linear-gradient(180deg, #181A22 0%, #0A0B10 56%, #050508 100%)',
              border: '1px solid rgba(255, 255, 255, 0.22)',
              boxShadow: '0 18px 42px rgba(0, 0, 0, 0.78)',
              fontFamily: "'Plus Jakarta Sans', 'Oswald', system-ui, sans-serif",
            }}
          >
            {/* Broadcast Entrance Wipe Sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 cr-anim-lw-wipe"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(249,115,22,0.85) 35%, rgba(255,255,255,0.9) 55%, transparent 100%)',
              }}
            />

            {/* Bottom-Left Broadcast Orange/Crimson Accent Bar */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-[14px] h-[6px] w-[96px] z-20"
              style={{
                background: 'linear-gradient(90deg, #F97316 0%, #EA580C 100%)',
              }}
            />

            {/* Right Edge Vertical Accent Line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 right-0 w-[3.5px] z-20"
              style={{
                background: 'linear-gradient(180deg, #F97316 0%, #DC2626 100%)',
              }}
            />

            {/* Left Zone: Circular Team Crest / Player Photo */}
            <div className="w-[116px] shrink-0 flex items-center justify-center pl-2">
              {activePhotoUrl ? (
                <img
                  src={activePhotoUrl}
                  alt={rawFullName || 'Player'}
                  referrerPolicy="no-referrer"
                  className="w-[74px] h-[74px] rounded-full object-cover border-2 border-white/80 shadow-lg bg-black"
                />
              ) : overlay.showTeamLogo && emblemLogo ? (
                <img
                  src={emblemLogo}
                  alt={emblemCode}
                  referrerPolicy="no-referrer"
                  className="w-[76px] h-[76px] rounded-full object-contain p-1 bg-white/5 border border-white/25"
                  style={{ filter: 'drop-shadow(0 3px 8px rgba(0,0,0,0.85))' }}
                />
              ) : (
                <div
                  className="w-[72px] h-[72px] rounded-full flex items-center justify-center font-black text-white uppercase tracking-wider"
                  style={{
                    fontSize: 20,
                    background:
                      'radial-gradient(circle at 30% 25%, #27272A 0%, #09090B 85%)',
                    border: '2px solid rgba(255, 255, 255, 0.72)',
                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.85)',
                  }}
                >
                  {emblemCode}
                </div>
              )}
            </div>

            {/* Middle Zone: First Name + Huge Bold Surname + Dismissal Text */}
            <div className="flex-1 min-w-0 flex flex-col justify-center pr-4 py-2">
              <span
                className="font-medium uppercase tracking-[0.06em] text-zinc-200 truncate leading-tight"
                style={{ fontSize: 16.5 }}
              >
                {topNameLine}
              </span>
              <span
                className="font-black uppercase tracking-[0.02em] text-white truncate leading-none mt-0.5"
                style={{
                  fontSize: mainNameLine.length > 12 ? 24 : 30,
                  textShadow: '0 2px 8px rgba(0, 0, 0, 0.7)',
                }}
              >
                {mainNameLine}
              </span>
              <span
                className="font-bold uppercase tracking-[0.04em] text-zinc-100 truncate leading-tight mt-1.5"
                style={{ fontSize: 14.5 }}
              >
                {dismissalLine}
              </span>
            </div>

            {/* Right Stats Zone: Vertical Divider + Giant Runs/Balls + Horizontal Divider + SR */}
            {(isWicketMode ? Boolean(lastW) : Boolean(lastBowlerStats)) && (
              <div
                className="w-[156px] shrink-0 flex flex-col justify-center my-2.5 pr-4 pl-3"
                style={{ borderLeft: '1.5px solid rgba(255, 255, 255, 0.32)' }}
              >
                {isWicketMode ? (
                  <>
                    <div className="flex flex-col items-center justify-center pb-1.5">
                      <span
                        className="font-black tabular-nums leading-none"
                        style={{ fontSize: 34, color: '#FDE68A' }}
                      >
                        {batterRunsVal}
                      </span>
                      <span
                        className="font-bold uppercase tracking-wider text-zinc-200 tabular-nums leading-none mt-1"
                        style={{ fontSize: 13 }}
                      >
                        {batterBallsVal} {batterBallsVal === 1 ? 'BALL' : 'BALLS'}
                      </span>
                    </div>
                    <div
                      className="pt-1.5 flex items-center justify-center gap-1.5 tabular-nums leading-none"
                      style={{ borderTop: '1.5px solid rgba(255, 255, 255, 0.28)' }}
                    >
                      <span
                        className="font-semibold uppercase text-zinc-300"
                        style={{ fontSize: 13.5 }}
                      >
                        SR
                      </span>
                      <span
                        className="font-black text-white"
                        style={{ fontSize: 15.5 }}
                      >
                        {batterSrVal}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-col items-center justify-center pb-1.5">
                      <span
                        className="font-black tabular-nums leading-none"
                        style={{ fontSize: 30, color: '#FDE68A' }}
                      >
                        {lastBowlerStats?.wickets ?? 0}-{lastBowlerStats?.runs ?? 0}
                      </span>
                      <span
                        className="font-bold uppercase tracking-wider text-zinc-200 tabular-nums leading-none mt-1"
                        style={{ fontSize: 12.5 }}
                      >
                        {lastBowlerStats?.overs ?? '0.0'} OVERS
                      </span>
                    </div>
                    <div
                      className="pt-1.5 flex items-center justify-center gap-1.5 tabular-nums leading-none"
                      style={{ borderTop: '1.5px solid rgba(255, 255, 255, 0.28)' }}
                    >
                      <span
                        className="font-semibold uppercase text-zinc-300"
                        style={{ fontSize: 13 }}
                      >
                        ECO
                      </span>
                      <span
                        className="font-black text-white"
                        style={{ fontSize: 15 }}
                      >
                        {lastBowlerStats?.economy ?? '0.00'}
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className="absolute z-25 pointer-events-none select-none"
        style={{
          left: '41%',
          bottom: '2.5%',
          transform: 'translateX(-50%)',
          minWidth: 'min(480px, 78%)',
          maxWidth: 'min(660px, 82%)',
        }}
      >
        <div
          key={`compact-patti-${mode}-${isWicketMode ? lastW?.wicketNumber ?? 'none' : lastBowlerStats?.playerId ?? 'none'}`}
          className="flex items-center gap-4 rounded-xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.72)] pr-5"
          style={{
            background: shellBg,
            border: `2px solid ${borderAccent}`,
            borderLeftWidth: 6,
          }}
        >
            {/* Broadcast Label Pill */}
            <div
              className="self-stretch px-4 py-3.5 flex flex-col items-center justify-center shrink-0 leading-none"
              style={{ background: badgeBg, color: badgeColor }}
            >
              <span className="font-display font-black text-xs sm:text-base uppercase tracking-widest whitespace-nowrap">
                {isWicketMode ? 'LAST WICKET' : 'LAST BOWLER'}
              </span>
            </div>

            {activePhotoUrl && (
              <img
                src={activePhotoUrl}
                alt={
                  isWicketMode
                    ? lastW?.playerName || 'Batter'
                    : lastBowlerStats?.playerName || 'Bowler'
                }
                referrerPolicy="no-referrer"
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover border-2 border-white/75 shrink-0 shadow-md"
              />
            )}

            {/* Broadcast Strip Info */}
            {isWicketMode ? (
              lastW ? (
                <div className="py-3 min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-display font-black text-base sm:text-xl uppercase tracking-wide text-white truncate">
                      {lastW.playerName}
                    </span>
                    <span
                      className="font-display font-black text-base sm:text-xl tabular-nums shrink-0"
                      style={{ color: borderAccent }}
                    >
                      {lastWicketBatterStats
                        ? `${lastWicketBatterStats.runs} (${lastWicketBatterStats.balls})`
                        : `${lastW.scoreAtFall}/${lastW.wicketNumber}`}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-white/85 truncate mt-1 tabular-nums tracking-wide">
                    {lastW.wicketType} · FOW {lastW.scoreAtFall}/{lastW.wicketNumber} ({lastW.oversAtFall} ov)
                    {lastWicketBatterStats
                      ? ` · 4s: ${lastWicketBatterStats.fours}  6s: ${lastWicketBatterStats.sixes}`
                      : ''}
                  </p>
                </div>
              ) : (
                <div className="py-3.5 pr-2">
                  <span className="font-display font-black text-sm sm:text-base uppercase tracking-wider text-white/90 whitespace-nowrap">
                    NO WICKETS FALLEN YET
                  </span>
                </div>
              )
            ) : (
              <div className="py-3 min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-display font-black text-base sm:text-xl uppercase tracking-wide text-white truncate">
                    {lastBowlerStats?.playerName || 'BOWLER'}
                  </span>
                  <span
                    className="font-display font-black text-base sm:text-xl tabular-nums shrink-0"
                    style={{ color: borderAccent }}
                  >
                    {lastBowlerStats?.wickets ?? 0}-{lastBowlerStats?.runs ?? 0} (
                    {lastBowlerStats?.overs ?? '0.0'})
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-bold text-white/85 truncate mt-1 tabular-nums tracking-wide">
                  O: {lastBowlerStats?.overs ?? '0.0'} · M: {lastBowlerStats?.maidens ?? 0} · R:{' '}
                  {lastBowlerStats?.runs ?? 0} · W: {lastBowlerStats?.wickets ?? 0} · ECO:{' '}
                  {lastBowlerStats?.economy ?? '0.00'}
                </p>
              </div>
            )}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={overlayRootRef}
      className="overlay-instant-render indic-safe-overlay relative w-full h-full select-none overflow-hidden font-sans"
      style={bgStyle}
      aria-label="Live Cricket Broadcast Overlay"
    >
      {/* Main Graphic Card (Match Summary centered on all scoreboards, stats cards, etc.) */}
      {renderMainCard()}

      {/* Compact Chota Pati slightly left of center for Last Wicket & Last Bowler across all scoreboards */}
      {renderCompactLeftCenterPatti()}

      {/* Bottom Broadcast Scorebug (includes theme-matched 4/6/NB/WD/Wicket/Free Hit + Winner/Versus/Toss/Msg/Highlight) */}
      {renderBottomBar()}

      {/* Floating Tournament 4's / 6's Boundary Badge across all non-CarbonRed/non-IPL25/non-IPL themes */}
      {!useCarbonRedProPatti &&
        !useStarPulseProPatti &&
        !useWc16x9ProPatti &&
        match &&
        activeInn &&
        overlay.mainCard.kind === 'NONE' &&
        !showTransition &&
        (overlay.bottomScoreMode === "6's" || overlay.bottomScoreMode === "4's") && (
          <CarbonRedTournamentBoundaryBadge
            kind={overlay.bottomScoreMode === "6's" ? 'SIXES' : 'FOURS'}
            count={computeTournamentStats(
              state,
              activeMatchTournament?.id ?? tournament?.id
            ).reduce(
              (sum, s) => sum + (overlay.bottomScoreMode === "6's" ? s.sixes : s.fours),
              0
            )}
          />
        )}

      {/* Full-Screen Broadcast Stinger Overlay (CPL uses electric purple/cyan/lime vortex `4`/`6`/`W` stinger!) */}
      {isCarbonRedFullScreenEventActive && activeTransition && (
        useCplProPatti ? (
          <CplFullScreenEventOverlay
            eventId={activeTransition.id}
            type={activeTransition.type}
          />
        ) : (
          <CarbonRedFullScreenEventOverlay
            eventId={activeTransition.id}
            type={activeTransition.type}
          />
        )
      )}
    </div>
  );
});
