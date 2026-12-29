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
  TataIplScoreboardBar,
  type ScoreboardBottomNeedInfo,
  type ScoreboardPatiBanner,
} from './TataIplScoreboardBar';
import { WorldCupScoreboardBar } from './WorldCupScoreboardBar';
import { LightningProScoreboardBar } from './LightningProScoreboardBar';
import { StarNavyOrangeScoreboardBar } from './StarNavyOrangeScoreboardBar';
import { CarbonRedScoreboardBar } from './CarbonRedScoreboardBar';
import { IsplScoreboardBar } from './IsplScoreboardBar';
import { RoyalHexScoreboardBar } from './RoyalHexScoreboardBar';
import { StarPulseScoreboardBar } from './StarPulseScoreboardBar';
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
import { Cwc23v2ScoreboardBar } from './Cwc23v2ScoreboardBar';
import {
  Cwc23v2BottomNeedStrip,
  Cwc23v2LastBowlerCard,
  Cwc23v2LastWicketCard,
  Cwc23v2MatchSummaryOverlay,
  Cwc23v2PlayingXIOverlay,
  Cwc23v2SimpleStrip,
  Cwc23v2TournamentBanner,
} from './Cwc23v2BroadcastSuite';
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
}: BroadcastOverlayCanvasProps) {
  const [visibleTransitionId, setVisibleTransitionId] = useState<number | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const stateHydratedAtRef = useRef<number | null>(null);
  const lastSeenTransitionKeyRef = useRef<string>('');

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

  const effectiveThemeId = isRequestedCarbonLocked
    ? lightningUnlocked === false
      ? 'locked'
      : 'lightning-pro'
    : isRequestedLightningLocked
      ? carbonRedUnlocked === true
        ? 'carbon-red-pro'
        : 'locked'
      : isRequestedIsplLocked || isRequestedStarPulseLocked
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
  const useTataIplPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'tata-ipl-2022' || Boolean(theme.barStyle?.isTataIpl2022));
  const useWorldCupPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'worldcup' || Boolean(theme.barStyle?.isWorldCup));
  const useLightningProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'lightning-pro' || Boolean(theme.barStyle?.isLightningPro));
  const useStarNavyOrangePatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'star-navy-orange' || Boolean(theme.barStyle?.isStarNavyOrange));
  const useCarbonRedProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'carbon-red-pro' || Boolean(theme.barStyle?.isCarbonRedPro));
  const useIsplProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'ispl-pro' || Boolean(theme.barStyle?.isIsplPro));
  const useStarPulseProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'star-pulse-pro' || Boolean(theme.barStyle?.isStarPulsePro));
  const useCwc23v2Patti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'cwc-23-2' || Boolean(theme.barStyle?.isCwc23v2));
  const useRoyalHexProPatti =
    !safeUser?.customThemeColors?.enabled &&
    (theme.id === 'royal-hex-pro' || Boolean(theme.barStyle?.isRoyalHexPro));
  const showTransition =
    activeTransition !== null && visibleTransitionId === activeTransition.id;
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
      !useCwc23v2Patti &&
      overlay.bottomScoreMode === 'Versus With Logo' &&
      overlay.mainCard.kind === 'NONE' &&
      !showTransition
  );
  const isCarbonRedNeedCardActive = Boolean(
    !useStarPulseProPatti &&
      !useCwc23v2Patti &&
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
  const isCwc23v2FullScreenCardActive = Boolean(
    useCwc23v2Patti &&
      match &&
      overlay.mainCard.kind === 'MATCH_STATS' &&
      (overlay.mainCard.mode === 'Match Summary' ||
        overlay.mainCard.mode === 'Both Playing XI' ||
        overlay.mainCard.mode === 'Batting Playing XI' ||
        overlay.mainCard.mode === 'Bowling Playing XI')
  );
  const isCwc23v2PotmStripActive = Boolean(
    useCwc23v2Patti &&
      match &&
      overlay.mainCard.kind === 'PLAYER_OF_MATCH'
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
            useTataIplPatti ? 'overlay-canvas-card' : ''
          } ${useCarbonRedProPatti ? 'cr-anim-lw-card' : ''}`}
          style={{
            background: useTataIplPatti ? undefined : `${theme.surface}F2`,
            borderColor: useTataIplPatti ? '#FFE600' : theme.accent,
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
            className={`relative overflow-hidden px-6 py-3.5 flex items-center justify-between gap-4 ${
              useTataIplPatti ? 'studio-strip-animated-bg border-b border-[#FFE600]/45' : ''
            }`}
            style={
              useTataIplPatti
                ? undefined
                : {
                    background: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary})`,
                  }
            }
          >
            {useTataIplPatti && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#FFE600]/80 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
                >
                  <div className="h-full w-full bg-gradient-to-r from-transparent via-[#EF1A1A] to-[#FFE600] opacity-90" />
                </div>
              </>
            )}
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
                background: useTataIplPatti
                  ? 'linear-gradient(180deg, #FFF04D 0%, #FFE600 55%, #F5B800 100%)'
                  : theme.accent,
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
      if (useCwc23v2Patti && match) {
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
              : team?.name || tournament?.name || undefined;
        return (
          <Cwc23v2SimpleStrip
            leftCode={(team1?.shortName || batTeam?.shortName || 'T1').toUpperCase()}
            rightCode={(team2?.shortName || bowlTeam?.shortName || 'T2').toUpperCase()}
            badge="POTM"
            headline={`${player?.name || 'PLAYER OF THE MATCH'} — ${mainStat}`}
            subline={subStats}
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
        if (!useStarPulseProPatti && !useCwc23v2Patti) {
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
        if (useCwc23v2Patti) {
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
            <Cwc23v2PlayingXIOverlay
              mode={xiMode}
              match={match}
              leftTeam={leftXiTeam}
              rightTeam={rightXiTeam}
              tournament={activeMatchTournament ?? tournament}
              leftColor={resolveTeamBrandHex(leftXiTeam)}
              rightColor={resolveTeamBrandHex(rightXiTeam)}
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
        if (!useStarPulseProPatti && !useCwc23v2Patti) {
          return (
            <CarbonRedMatchSummaryOverlay
              match={match}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
            />
          );
        }
        if (useCwc23v2Patti) {
          return (
            <Cwc23v2MatchSummaryOverlay
              match={match}
              tournament={activeMatchTournament ?? tournament}
              teamMap={teamMap}
              channelTitle={safeUser?.channelTitle || 'STAR EVENT LIVE'}
              leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
              rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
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
        return <CarbonRedMatchComparisonCard match={match} teamMap={teamMap} />;
      }

      if (mMode.includes('Bowling')) {
        const useFirstInn =
          mMode === '1st inn Bowling card' || match.currentInningsIndex === 0;
        const targetInn = useFirstInn
          ? match.innings[0]
          : activeInn ?? match.innings[0];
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
      isStarPulsePotmStripActive ||
      isCwc23v2FullScreenCardActive ||
      isCwc23v2PotmStripActive
    ) {
      return null;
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
    // Hide the entire main scoreboard whenever Last Wicket or Last Bowler card is shown
    if (mode === 'Last Wicket' || mode === 'Last Bowler') return null;

    const liveActiveEvent =
      !overlay.fullScreenEventOverlay && showTransition && activeTransition
        ? { id: activeTransition.id, type: activeTransition.type }
        : null;

    const customMsgPatiBanner: ScoreboardPatiBanner | null =
      overlay.mainCard.kind === 'CUSTOM_MESSAGE'
        ? {
            kind: overlay.mainCard.tab === 'OTHER' ? 'HIGHLIGHT' : 'MESSAGE',
            badge: overlay.mainCard.tab === 'OTHER' ? 'HIGHLIGHT' : 'CUSTOM MSG',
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

      if (useCwc23v2Patti) {
        return (
          <div className="absolute bottom-4 inset-x-0 pointer-events-none">
            <Cwc23v2ScoreboardBar
              batTeamName="INDIA"
              batTeamCode="IND"
              bowlTeamName="AUSTRALIA"
              bowlTeamCode="AUS"
              leftTeamColor="#1565C0"
              rightTeamColor="#E5B53A"
              runs={0}
              wickets={0}
              oversText="0.0"
              maxOvers={20}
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
              bowlerFigs="0 - 0"
              bowlerOvers="0.0"
              balls={[]}
              currentOverNumber={1}
              tickerText={(tournament?.name || 'IND WON THE TOSS AND OPTED TO BAT').toUpperCase()}
              tournamentName={(tournament?.name || safeUser?.channelTitle || 'STAR EVENT LIVE').toUpperCase()}
              patiBanner={customMsgPatiBanner}
              activeEvent={liveActiveEvent}
            />
          </div>
        );
      }

      if (useStarPulseProPatti) {
        return (
          <div className="absolute bottom-4 inset-x-0 pointer-events-none">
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

      if (useRoyalHexProPatti) {
        return (
          <div className="absolute bottom-3 inset-x-2 sm:inset-x-4 pointer-events-none">
            <RoyalHexScoreboardBar
              batTeamName="PETARWADI"
              batTeamCode="PET"
              bowlTeamName="MAMDAPURWADI B"
              bowlTeamCode="MDB"
              showTeamLogo={overlay.showTeamLogo}
              runs={0}
              wickets={0}
              oversText="0.0"
              maxOvers={2}
              inningsNumber={2}
              projectedScore={0}
              crr="0.00"
              rrr="0.00"
              target={0}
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
              tickerTitle={(tournament?.name || safeUser?.channelTitle || 'STAR EVENT LIVE').toUpperCase()}
              patiBanner={customMsgPatiBanner}
              activeEvent={liveActiveEvent}
            />
          </div>
        );
      }

      if (useStarNavyOrangePatti) {
        return (
          <div className="absolute bottom-3 inset-x-2 sm:inset-x-4 pointer-events-none">
            <StarNavyOrangeScoreboardBar
              batTeamName="TEAM A"
              batTeamCode="TMA"
              bowlTeamName="TEAM B"
              bowlTeamCode="TMB"
              showTeamLogo={overlay.showTeamLogo}
              runs={0}
              wickets={0}
              oversText="0.0"
              inningsNumber={1}
              projectedScore={0}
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
              tickerTitle={(tournament?.name || safeUser?.channelTitle || 'STAR EVENT LIVE').toUpperCase()}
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

      if (useWorldCupPatti) {
        return (
          <div className="absolute bottom-5 inset-x-4 sm:inset-x-6 pointer-events-none">
            <WorldCupScoreboardBar
              batTeamCode="IND"
              bowlTeamCode="AUS"
              showTeamLogo={overlay.showTeamLogo}
              runs={0}
              wickets={0}
              oversText="0.0"
              batter1Name="PAPYA"
              batter1Runs={0}
              batter1Balls={0}
              batter2Name="SURAJ"
              batter2Runs={0}
              batter2Balls={0}
              strikerIndex={1}
              bowlerName="CRUSHYY"
              bowlerFigs="0/0"
              bowlerOvers="0.0"
              balls={[]}
              showBalls={false}
              rateLabel="RUN RATE"
              rateValue="0.00"
              tickerText={(tournament?.name || 'LIVE SCORE WORLD CUP').toUpperCase()}
              patiBanner={customMsgPatiBanner}
              activeEvent={liveActiveEvent}
            />
          </div>
        );
      }

      if (useTataIplPatti) {
        return (
          <div className="absolute bottom-5 inset-x-4 sm:inset-x-6 pointer-events-none">
            <TataIplScoreboardBar
              batTeamCode="GT"
              bowlTeamCode="RR"
              showTeamLogo={overlay.showTeamLogo}
              scoreText="0-0"
              oversText="0.0"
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
              showBalls={false}
              targetText="CRR 0.00"
              matchTitle={(tournament?.name || safeUser?.channelTitle || 'LIVE CRICKET').toUpperCase()}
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
                <span
                  className="px-2.5 py-0.5 rounded font-display font-black text-[11px] uppercase tracking-widest text-slate-950 shrink-0"
                  style={{ background: theme.accent }}
                >
                  {customMsgPatiBanner.badge}
                </span>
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

    if (!useStarPulseProPatti && !useCwc23v2Patti && overlay.mainCard.kind === 'NONE' && !showTransition) {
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

    if (useTataIplPatti) {
      const ballList = sharedSourceBalls.map((b) => ({
        id: b.id,
        label: getBallPillLabel(b),
        isBoundary4: b.isBoundary4,
        isBoundary6: b.isBoundary6,
        isWicket: b.isWicket,
        isExtra: b.extraType !== 'none',
      }));

      const pattiTargetText =
        mode === 'Score'
          ? `CRR ${crr} • ${activeInn.maxOvers} OVERS`
          : infoStrip;

      const pattiMatchTitle = `${(
        tournament?.name ||
        safeUser?.channelTitle ||
        'LIVE CRICKET'
      ).toUpperCase()}${match.stageBadge ? ` - ${match.stageBadge}` : ''}`;

      return (
        <div className="absolute bottom-5 inset-x-4 sm:inset-x-6 pointer-events-none">
          <TataIplScoreboardBar
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            batTeamColor={displayLeftTeam?.customColor ? getTeamColorHex(displayLeftTeam) : undefined}
            batTeamTextColor={displayLeftTeam?.customColor ? getTeamTextColorHex(displayLeftTeam) : undefined}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            bowlTeamColor={displayRightTeam?.customColor ? getTeamColorHex(displayRightTeam) : undefined}
            bowlTeamTextColor={displayRightTeam?.customColor ? getTeamTextColorHex(displayRightTeam) : undefined}
            showTeamLogo={displayShowLogo}
            scoreText={`${activeInn.runs}-${activeInn.wickets}`}
            oversText={formatOvers(activeInn.legalBalls)}
            batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
            batter1Runs={displayBatter1 ? displayBatter1.runs : ''}
            batter1Balls={displayBatter1 ? displayBatter1.balls : ''}
            batter1Dimmed={batter1Dimmed}
            batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
            batter2Runs={displayBatter2 ? displayBatter2.runs : ''}
            batter2Balls={displayBatter2 ? displayBatter2.balls : ''}
            batter2Dimmed={batter2Dimmed}
            strikerIndex={1}
            bowlerName={bowler?.playerName || 'BOWLER'}
            bowlerFigs={`${bowler?.wickets ?? 0}-${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            overCompletedDimmed={sharedIsOverCompletedWaitingBowler}
            balls={ballList}
            showBalls={ballList.length > 0}
            targetText={pattiTargetText}
            matchTitle={pattiMatchTitle}
            winnerInfo={winnerInfo}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={liveActiveEvent}
          />
        </div>
      );
    }

    if (useWorldCupPatti) {
      const ballList = sharedSourceBalls.map((b) => ({
        id: b.id,
        label: getBallPillLabel(b),
        isBoundary4: b.isBoundary4,
        isBoundary6: b.isBoundary6,
        isWicket: b.isWicket,
        isExtra: b.extraType !== 'none',
      }));

      const showChaseRate = (mode === 'Bottom Need' || mode === 'Need') && target !== null && needRuns !== null;
      const wcRateLabel = showChaseRate ? 'REQ RUN RATE' : 'RUN RATE';
      const wcRateValue = showChaseRate ? rrr : crr;
      const wcTickerText =
        mode === 'Score'
          ? (tournament?.name || 'LIVE SCORE WORLD CUP').toUpperCase()
          : infoStrip;

      return (
        <div className="absolute bottom-5 inset-x-4 sm:inset-x-6 pointer-events-none">
          <WorldCupScoreboardBar
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            batTeamColor={displayLeftTeam?.customColor ? getTeamColorHex(displayLeftTeam) : undefined}
            batTeamTextColor={displayLeftTeam?.customColor ? getTeamTextColorHex(displayLeftTeam) : undefined}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            bowlTeamColor={displayRightTeam?.customColor ? getTeamColorHex(displayRightTeam) : undefined}
            bowlTeamTextColor={displayRightTeam?.customColor ? getTeamTextColorHex(displayRightTeam) : undefined}
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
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
            bowlerFigs={`${bowler?.wickets ?? 0}/${bowler?.runs ?? 0}`}
            bowlerOvers={bowler?.overs ?? '0.0'}
            overCompletedDimmed={sharedIsOverCompletedWaitingBowler}
            balls={ballList}
            showBalls={ballList.length > 0}
            rateLabel={wcRateLabel}
            rateValue={wcRateValue}
            tickerText={wcTickerText}
            winnerInfo={winnerInfo}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={liveActiveEvent}
          />
        </div>
      );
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

    if (useStarNavyOrangePatti) {
      const ballList = sharedSourceBalls.map((b) => ({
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

      const navyTickerTitle =
        mode === 'Score'
          ? (
              tournament?.name ||
              safeUser?.channelTitle ||
              'STAR EVENT LIVE'
            ).toUpperCase()
          : infoStrip;

      const leftTeamHasColor = Boolean(
        displayLeftTeam &&
          ((displayLeftTeam.customColor && displayLeftTeam.customColor.trim()) ||
            (displayLeftTeam.colorTag && displayLeftTeam.colorTag !== 'Defoult'))
      );
      const rightTeamHasColor = Boolean(
        displayRightTeam &&
          ((displayRightTeam.customColor && displayRightTeam.customColor.trim()) ||
            (displayRightTeam.colorTag && displayRightTeam.colorTag !== 'Defoult'))
      );

      return (
        <div className="absolute bottom-3 inset-x-2 sm:inset-x-4 pointer-events-none">
          <StarNavyOrangeScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={displayLeftTeam?.shortName || 'BAT'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            batTeamColor={leftTeamHasColor ? getTeamColorHex(displayLeftTeam) : undefined}
            batTeamTextColor={
              leftTeamHasColor && displayLeftTeam?.textColor
                ? getTeamTextColorHex(displayLeftTeam)
                : undefined
            }
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={displayRightTeam?.shortName || 'BOWL'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            bowlTeamColor={rightTeamHasColor ? getTeamColorHex(displayRightTeam) : undefined}
            bowlTeamTextColor={
              rightTeamHasColor && displayRightTeam?.textColor
                ? getTeamTextColorHex(displayRightTeam)
                : undefined
            }
            showTeamLogo={displayShowLogo}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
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
            overCompletedDimmed={sharedIsOverCompletedWaitingBowler}
            balls={ballList}
            tickerTitle={navyTickerTitle}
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

    if (useCwc23v2Patti) {
      const leftHex = resolveTeamBrandHex(displayLeftTeam);
      const rightHex = resolveTeamBrandHex(displayRightTeam);
      const cwcTournamentName = (
        activeMatchTournament?.name ||
        tournament?.name ||
        tournament?.shortName ||
        safeUser?.channelTitle ||
        'STAR EVENT LIVE'
      ).toUpperCase();
      const leftCode = (displayLeftTeam?.shortName || displayLeftTeam?.name || 'BAT').toUpperCase().slice(0, 6);
      const rightCode = (displayRightTeam?.shortName || displayRightTeam?.name || 'BOWL').toUpperCase().slice(0, 6);

      if (overlay.mainCard.kind === 'NONE' && !showTransition) {
        if (mode === 'Bottom Need' || mode === 'Need') {
          return (
            <Cwc23v2BottomNeedStrip
              batTeam={batTeam ?? team1}
              bowlTeam={bowlTeam ?? team2}
              needRuns={needRuns}
              needBalls={remBalls}
              target={target}
              reqRr={rrr}
              crr={crr}
              runs={activeInn.runs}
              wickets={activeInn.wickets}
              oversText={formatOvers(activeInn.legalBalls)}
              maxOvers={activeInn.maxOvers}
              batter1Name={displayBatter1?.playerName || 'NEXT BATTER'}
              batter1Runs={displayBatter1 ? displayBatter1.runs : ''}
              batter1Balls={displayBatter1 ? displayBatter1.balls : ''}
              batter2Name={displayBatter2?.playerName || 'NEXT BATTER'}
              batter2Runs={displayBatter2 ? displayBatter2.runs : ''}
              batter2Balls={displayBatter2 ? displayBatter2.balls : ''}
              strikerIndex={1}
              leftColor={leftHex}
              rightColor={rightHex}
              winnerHeadline={isMatchCompleted ? winnerHeadline : undefined}
              isMatchCompleted={isMatchCompleted}
            />
          );
        }
        if (mode === 'Tournament Name') {
          return (
            <Cwc23v2TournamentBanner
              tournamentName={cwcTournamentName}
              seasonText={match.stageBadge}
              matchLabel={match.matchLabel}
              teamsText={`${(team1?.shortName || 'T1').toUpperCase()} VS ${(team2?.shortName || 'T2').toUpperCase()}`}
              venueText={match.venue || activeMatchTournament?.location || tournament?.location}
              leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
              rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
            />
          );
        }
        if (mode === 'Toss') {
          const tossHeadline = tossWinnerTeam
            ? `${(tossWinnerTeam.name || tossWinnerTeam.shortName).toUpperCase()} WON THE TOSS AND OPTED TO ${(match.tossDecision || 'BAT').toUpperCase()}`
            : `${leftCode} TO BAT`;
          return (
            <Cwc23v2SimpleStrip
              leftCode={(team1?.shortName || leftCode).toUpperCase()}
              rightCode={(team2?.shortName || rightCode).toUpperCase()}
              badge="TOSS"
              headline={tossHeadline}
              subline={target && target > 0 ? `TARGET ${target}` : `1ST INN · ${activeInn.maxOvers} OVERS`}
              leftColor={resolveTeamBrandHex(team1 ?? batTeam)}
              rightColor={resolveTeamBrandHex(team2 ?? bowlTeam)}
            />
          );
        }
        if (mode === 'Versus' || mode === 'Versus With Logo') {
          return (
            <Cwc23v2SimpleStrip
              leftCode={(team1?.shortName || leftCode).toUpperCase()}
              rightCode={(team2?.shortName || rightCode).toUpperCase()}
              badge="VERSUS"
              headline={`${(team1?.name || leftCode).toUpperCase()} V ${(team2?.name || rightCode).toUpperCase()}`}
              subline={[cwcTournamentName, match.matchLabel, match.venue || activeMatchTournament?.location || tournament?.location].filter(Boolean).join('  •  ')}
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
            <Cwc23v2SimpleStrip
              leftCode={(inn1BatTeam?.shortName || team1?.shortName || 'T1').toUpperCase()}
              rightCode={(inn2BatTeam?.shortName || team2?.shortName || 'T2').toUpperCase()}
              badge="RESULT"
              headline={winnerHeadline}
              subline={
                potmPlayer
                  ? `POTM: ${potmPlayer.name.toUpperCase()}  •  ${inn1?.runs ?? 0}-${inn1?.wickets ?? 0} vs ${inn2?.runs ?? 0}-${inn2?.wickets ?? 0}`
                  : `${inn1?.runs ?? 0}-${inn1?.wickets ?? 0} (${formatOvers(inn1?.legalBalls ?? 0)})  VS  ${inn2?.runs ?? 0}-${inn2?.wickets ?? 0} (${formatOvers(inn2?.legalBalls ?? 0)})`
              }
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
            <Cwc23v2SimpleStrip
              leftCode={leftCode}
              rightCode={rightCode}
              badge="LAST 15"
              headline=""
              subline={`LAST 15 BALLS: ${l15Runs}/${l15Wkts} (RR ${l15Rr})`}
              balls={mapBallEventsForStarPulse(last15Balls, getBallPillLabel)}
              leftColor={leftHex}
              rightColor={rightHex}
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
          const t1Code = (teamMap.get(t1Inn.battingTeamId)?.shortName || team1?.shortName || 'T1').toUpperCase();
          const t2Code = (teamMap.get(t2Inn.battingTeamId)?.shortName || team2?.shortName || 'T2').toUpperCase();
          return (
            <Cwc23v2SimpleStrip
              leftCode={t1Code}
              rightCode={t2Code}
              badge={isSix ? 'SIXES' : 'FOURS'}
              headline={`TOTAL ${isSix ? 'SIXES' : 'FOURS'}: ${t1Count + t2Count}`}
              subline={`${t1Code}: ${t1Count}   •   ${t2Code}: ${t2Count}`}
              leftColor={resolveTeamBrandHex(teamMap.get(t1Inn.battingTeamId) ?? team1)}
              rightColor={resolveTeamBrandHex(teamMap.get(t2Inn.battingTeamId) ?? team2)}
            />
          );
        }
        if (mode === 'Current Partnership' || mode === 'Mini Curr. Partnership') {
          return (
            <Cwc23v2SimpleStrip
              leftCode={leftCode}
              rightCode={rightCode}
              badge="PARTNERSHIP"
              headline={`${partnership.runs} RUNS (${partnership.balls} BALLS)`}
              subline={`${(striker?.playerName || 'BATTER 1').toUpperCase()} ${striker?.runs ?? 0}(${striker?.balls ?? 0})  •  ${(nonStriker?.playerName || 'BATTER 2').toUpperCase()} ${nonStriker?.runs ?? 0}(${nonStriker?.balls ?? 0})`}
              leftColor={leftHex}
              rightColor={rightHex}
            />
          );
        }
      }

      const isCwcOverCompletedWaitingBowler = Boolean(
        mode !== 'Last 15 Balls' &&
          thisOverBalls.length === 0 &&
          activeInn.legalBalls > 0 &&
          activeInn.legalBalls % 6 === 0 &&
          (activeInn.pendingBowlerChange || activeInn.completed)
      );
      const cwcSourceBalls =
        mode === 'Last 15 Balls'
          ? last15Balls
          : isCwcOverCompletedWaitingBowler
            ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
            : thisOverBalls;
      const cwcBallList = mapBallEventsForStarPulse(cwcSourceBalls, getBallPillLabel);
      const cwcInningsNumber: 1 | 2 = match.currentInningsIndex === 1 ? 2 : 1;
      const cwcOverNumber = isCwcOverCompletedWaitingBowler
        ? Math.max(1, currentOverIdx)
        : currentOverIdx + 1;
      const cwcTickerText = isMatchCompleted
        ? winnerHeadline
        : cwcInningsNumber === 2 && target && needRuns !== null
          ? `NEED ${needRuns} RUNS FROM ${remBalls} BALLS`
          : tossWinnerTeam
            ? `${(tossWinnerTeam.shortName || tossWinnerTeam.name).toUpperCase()} WON THE TOSS AND OPTED TO ${(match.tossDecision || 'BAT').toUpperCase()}`
            : cwcTournamentName;

      return (
        <div className="absolute bottom-4 inset-x-0 pointer-events-none">
          <Cwc23v2ScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'BATTING'}
            batTeamCode={leftCode}
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'BOWLING'}
            bowlTeamCode={rightCode}
            leftTeamColor={leftHex}
            rightTeamColor={rightHex}
            runs={activeInn.runs}
            wickets={activeInn.wickets}
            oversText={formatOvers(activeInn.legalBalls)}
            maxOvers={activeInn.maxOvers}
            crr={crr}
            rrr={rrr}
            target={cwcInningsNumber === 2 ? target : null}
            needRuns={needRuns}
            needBalls={remBalls}
            inningsNumber={cwcInningsNumber}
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
            bowlerFigs={bowler ? `${bowler.wickets} - ${bowler.runs}` : '0 - 0'}
            bowlerOvers={bowler ? bowler.overs : '0.0'}
            balls={cwcBallList}
            currentOverNumber={cwcOverNumber}
            tickerText={cwcTickerText}
            tournamentName={cwcTournamentName}
            tossWinnerName={tossWinnerTeam?.shortName || tossWinnerTeam?.name}
            tossDecision={match.tossDecision}
            patiBanner={customMsgPatiBanner}
            winnerHeadline={isMatchCompleted ? winnerHeadline : undefined}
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
        <div className="absolute bottom-4 inset-x-0 pointer-events-none">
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

    if (useRoyalHexProPatti) {
      const isOverCompletedWaitingBowler = Boolean(
        mode !== 'Last 15 Balls' &&
          thisOverBalls.length === 0 &&
          activeInn.legalBalls > 0 &&
          activeInn.legalBalls % 6 === 0 &&
          (activeInn.pendingBowlerChange || activeInn.completed)
      );
      const royalHexSourceBalls =
        mode === 'Last 15 Balls'
          ? last15Balls
          : isOverCompletedWaitingBowler
            ? activeInn.balls.filter((b) => b.over === currentOverIdx - 1)
            : thisOverBalls;

      const royalHexBallList = royalHexSourceBalls.map((b) => ({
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

      const royalHexTickerTitle =
        mode === 'Score'
          ? (
              tournament?.name ||
              safeUser?.channelTitle ||
              'STAR EVENT LIVE'
            ).toUpperCase()
          : infoStrip;

      const leftTeamHasColor = Boolean(
        displayLeftTeam &&
          ((displayLeftTeam.customColor && displayLeftTeam.customColor.trim()) ||
            (displayLeftTeam.colorTag && displayLeftTeam.colorTag !== 'Defoult'))
      );
      const rightTeamHasColor = Boolean(
        displayRightTeam &&
          ((displayRightTeam.customColor && displayRightTeam.customColor.trim()) ||
            (displayRightTeam.colorTag && displayRightTeam.colorTag !== 'Defoult'))
      );

      return (
        <div className="absolute bottom-3 inset-x-2 sm:inset-x-4 pointer-events-none">
          <RoyalHexScoreboardBar
            batTeamName={displayLeftTeam?.name || displayLeftTeam?.shortName || 'PETARWADI'}
            batTeamCode={displayLeftTeam?.shortName || 'PET'}
            batTeamLogo={displayLeftTeam?.logoUrl}
            batTeamColor={leftTeamHasColor ? getTeamColorHex(displayLeftTeam) : undefined}
            batTeamTextColor={
              leftTeamHasColor && displayLeftTeam?.textColor
                ? getTeamTextColorHex(displayLeftTeam)
                : undefined
            }
            bowlTeamName={displayRightTeam?.name || displayRightTeam?.shortName || 'MAMDAPURWADI B'}
            bowlTeamCode={displayRightTeam?.shortName || 'MDB'}
            bowlTeamLogo={displayRightTeam?.logoUrl}
            bowlTeamColor={rightTeamHasColor ? getTeamColorHex(displayRightTeam) : undefined}
            bowlTeamTextColor={
              rightTeamHasColor && displayRightTeam?.textColor
                ? getTeamTextColorHex(displayRightTeam)
                : undefined
            }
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
            balls={royalHexBallList}
            overCompletedDimmed={isOverCompletedWaitingBowler}
            tickerTitle={royalHexTickerTitle}
            winnerInfo={winnerInfo}
            patiBanner={patiBanner}
            bottomNeed={bottomNeedInfo}
            activeEvent={liveActiveEvent}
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
                <span
                  className="px-2.5 py-0.5 rounded font-display font-black text-[11px] uppercase tracking-widest text-slate-950"
                  style={{ background: theme.accent }}
                >
                  {patiBanner.badge}
                </span>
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
      isCarbonRedNeedCardActive ||
      isCarbonRedFullScreenEventActive ||
      isStarPulseFullScreenCardActive ||
      isStarPulseVersusWithLogoActive ||
      isStarPulseNeedCardActive ||
      isStarPulsePotmStripActive ||
      isCwc23v2FullScreenCardActive ||
      isCwc23v2PotmStripActive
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
      : useTataIplPatti
        ? isWicketMode
          ? '#DC2626'
          : '#FFE600'
        : isWicketMode
          ? '#DC2626'
          : theme.accent;
    const badgeColor =
      useTataIplPatti && !isWicketMode
        ? '#070B28'
        : isWicketMode || useCarbonRedProPatti
          ? '#FFFFFF'
          : '#09090B';
    const shellBg = useCarbonRedProPatti
      ? 'linear-gradient(95deg, #060609 0%, #16161c 58%, #09090d 100%)'
      : useTataIplPatti
        ? 'linear-gradient(95deg, #07123a 0%, #12286e 60%, #07123a 100%)'
        : `linear-gradient(95deg, ${theme.surface}F5 0%, ${theme.primary}EE 65%, ${theme.surface}F5 100%)`;
    const borderAccent = useCarbonRedProPatti
      ? '#EF4444'
      : useTataIplPatti
        ? '#FFE600'
        : theme.accent;

    const activePhotoUrl = useIsplProPatti && overlay.showPlayerPhoto
      ? isWicketMode
        ? lastWicketPlayer?.photoUrl
        : lastBowlerPlayer?.photoUrl
      : undefined;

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

    // Dedicated CWC 23 2.0 Flat Matte Lower-Third Cards for Last Wicket & Last Bowler
    if (useCwc23v2Patti) {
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
          <Cwc23v2LastWicketCard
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
        <Cwc23v2LastBowlerCard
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
          leftColor={resolveTeamBrandHex(bowlTeam ?? team2)}
          rightColor={resolveTeamBrandHex(batTeam ?? team1)}
        />
      );
    }

    // Dedicated Black & White (Carbon Red Pro) Broadcast Lower-Third Card for Last Wicket & Last Bowler (enabled across all themes except IPL 25 & CWC 23 2.0 dedicated cards & ISPL photo cards)
    if (!useStarPulseProPatti && !useCwc23v2Patti && !(useIsplProPatti && activePhotoUrl)) {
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
      className="overlay-instant-render relative w-full h-full select-none overflow-hidden font-sans"
      style={bgStyle}
      aria-label="Live Cricket Broadcast Overlay"
    >
      {/* Main Graphic Card (Match Summary centered on all scoreboards, stats cards, etc.) */}
      {renderMainCard()}

      {/* Compact Chota Pati slightly left of center for Last Wicket & Last Bowler across all scoreboards */}
      {renderCompactLeftCenterPatti()}

      {/* Bottom Broadcast Scorebug (includes theme-matched 4/6/NB/WD/Wicket/Free Hit + Winner/Versus/Toss/Msg/Highlight) */}
      {renderBottomBar()}

      {/* Floating Tournament 4's / 6's Boundary Badge across all non-CarbonRed/non-IPL25/non-CWC23 themes */}
      {!useCarbonRedProPatti &&
        !useStarPulseProPatti &&
        !useCwc23v2Patti &&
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

      {/* Full-Screen Broadcast Sunburst Overlay (ALL themes when Full Screen toggle is ON) */}
      {isCarbonRedFullScreenEventActive && activeTransition && (
        <CarbonRedFullScreenEventOverlay
          eventId={activeTransition.id}
          type={activeTransition.type}
        />
      )}
    </div>
  );
});
