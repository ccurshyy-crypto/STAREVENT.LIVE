import {
  calcRunRate,
  computeBattingCard,
  computeBowlingCard,
  createInitialCricketSuiteState,
  ensureMatchInningsIntegrity,
  formatOvers,
  getActiveTournament,
  mergeMatchLineupIfMissing,
} from '../data/cricketSampleData';
import type {
  BallEvent,
  CricketMatch,
  CricketSuiteState,
  CustomThemeColors,
  OverlayControlState,
  OverlayThemeId,
  Team,
  Tournament,
} from '../types/cricketSuite';
import type {
  FirestoreConnectionStatus,
  LiveTournamentSummary,
} from './firestoreLiveSync';
import { unwrapFirestoreValues } from './safeRender';

const ID_CLEAN_RE = /[^a-zA-Z0-9_-]/g;

/**
 * Canonical case-normalized room key shared across Mobile Controller,
 * Express SSE Hub (`/api/live-sync/:roomId`), Firebase Firestore live docs,
 * and vMix/OBS Overlay URLs (`?id=...` / `?uid=...`).
 */
export function sanitizeLiveRoomId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(ID_CLEAN_RE, '_')
    .slice(0, 64);
  return cleaned || 'DEFAULT_ROOM';
}

export interface MinimalPlayerScore {
  id: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
}

export interface MinimalBowlerScore {
  id: string;
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
  maidens: number;
}

/**
 * Ultra-lightweight (~1 KB) live cricket score delta packet optimized for slow 2G/3G networks.
 * Contains ONLY minimal live score fields + monotonic `seq` / `updatedAt` for latest-wins ordering.
 */
export interface MinimalLiveScoreDelta {
  kind: 'score_delta';
  roomId: string;
  matchId: string;
  activeTournamentId?: string;
  inningsIndex: number;
  seq: number;
  revision: number;
  updatedAt: number;
  actionId: string;
  deviceId: string;
  runs: number;
  wickets: number;
  overs: string;
  balls: number;
  totalBallEvents: number;
  target: number;
  crr: string;
  extras: {
    wd: number;
    nb: number;
    bye: number;
    lb: number;
    penalty: number;
  };
  striker: MinimalPlayerScore | null;
  nonStriker: MinimalPlayerScore | null;
  bowler: MinimalBowlerScore | null;
  recentBalls: BallEvent[];
  matchStatus: CricketMatch['status'];
  completed: boolean;
  battingTeamId: string;
  bowlingTeamId: string;
  themeId?: OverlayThemeId;
  themeUpdatedAt?: number;
  overlayMode?: OverlayControlState['bottomScoreMode'];
  activeTransition?: OverlayControlState['activeTransition'];
  resultText?: string;
}

export function isMinimalLiveScoreDelta(raw: unknown): raw is MinimalLiveScoreDelta {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.kind === 'score_delta' &&
    typeof obj.matchId === 'string' &&
    typeof obj.runs === 'number' &&
    typeof obj.wickets === 'number'
  );
}

export interface CompactLiveScoreboardSnapshot {
  roomId: string;
  activeMatchId: string;
  activeTournamentId?: string;
  seq?: number;
  revision: number;
  actionId: string;
  deviceId: string;
  updatedAt: number;
  forceReset?: boolean;
  runs: number;
  wickets: number;
  oversText: string;
  crr: string;
  target: number;
  themeId: OverlayThemeId;
  themeUpdatedAt?: number;
  watermarkText?: string;
  channelTitle?: string;
  customThemeColors?: CustomThemeColors;
  matchState: CricketMatch | null;
  teams: Team[];
  overlayState: OverlayControlState;
  tournamentSummary: LiveTournamentSummary | null;
}

export type LiveRealtimePacket = CompactLiveScoreboardSnapshot | MinimalLiveScoreDelta;

export interface LivePushResult {
  ok: boolean;
  roomId?: string;
  seq?: number;
  revision?: number;
  updatedAt?: number;
  deduplicated?: boolean;
  stale?: boolean;
  subscribers?: number;
  latencyMs?: number;
  offline?: boolean;
  status?: number;
}

export function buildCompactLiveSnapshot(params: {
  state: CricketSuiteState;
  roomId: string;
  actionId: string;
  deviceId: string;
  seq?: number;
  forceReset?: boolean;
}): CompactLiveScoreboardSnapshot {
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const { state } = params;
  const activeTour = getActiveTournament(state.tournaments, state.activeTournamentId);
  const eligibleMatches = activeTour
    ? state.matches.filter((m) => m.tournamentId === activeTour.id)
    : state.matches;
  const activeMatch =
    eligibleMatches.find((m) => m.id === state.activeMatchId) ??
    eligibleMatches[0] ??
    null;

  const playingTeams = activeMatch
    ? state.teams
        .filter((t) => t.id === activeMatch.team1Id || t.id === activeMatch.team2Id)
        .slice(0, 4)
    : state.teams.slice(0, 4);

  const inn = activeMatch
    ? activeMatch.innings[activeMatch.currentInningsIndex] ?? activeMatch.innings[0]
    : null;

  const targetVal =
    activeMatch && activeMatch.currentInningsIndex === 1 && inn
      ? Math.max(0, inn.target ?? 0)
      : 0;

  const tournament =
    activeTour ??
    (activeMatch
      ? state.tournaments.find((t) => t.id === activeMatch.tournamentId)
      : state.tournaments[0]);

  const tournamentSummary: LiveTournamentSummary | null = tournament
    ? {
        id: tournament.id,
        name: tournament.name || 'Live Tournament',
        format: tournament.matchFormat || 'T20',
        oversPerInnings: tournament.oversPerInnings || activeMatch?.oversPerInnings || 20,
        startDate: tournament.startDate || '',
        endDate: tournament.endDate || '',
        status: tournament.status || 'active',
        isActive: Boolean(tournament.isActive),
        venue: tournament.location || activeMatch?.venue || '',
      }
    : activeMatch
      ? {
          id: activeMatch.tournamentId || 'default',
          name: state.user?.channelTitle || 'Live Tournament',
          format: 'T20',
          oversPerInnings: activeMatch.oversPerInnings || 20,
          startDate: '',
          endDate: '',
          status: 'active',
          isActive: true,
          venue: activeMatch.venue || '',
        }
      : null;

  // Keep payload ultra-lean (~4-10 KB) so every ball pushes in <50ms across mobile 4G & OBS/vMix.
  // Large inline base64 logos/photos are omitted from rapid live ball packets; overlay receivers
  // preserve already-loaded logos/photos automatically when merging snapshots.
  const MAX_INLINE_LOGO_CHARS = 36_000;
  const MAX_INLINE_PLAYER_PHOTO_CHARS = 36_000;
  const leanTeams: Team[] = playingTeams.map((team) => ({
    ...team,
    logoUrl:
      typeof team.logoUrl === 'string' &&
      team.logoUrl.startsWith('data:image/') &&
      team.logoUrl.length > MAX_INLINE_LOGO_CHARS
        ? ''
        : team.logoUrl,
    players: Array.isArray(team.players)
      ? team.players.map((p) => ({
          ...p,
          photoUrl:
            typeof p.photoUrl === 'string' &&
            p.photoUrl.startsWith('data:image/') &&
            p.photoUrl.length > MAX_INLINE_PLAYER_PHOTO_CHARS
              ? ''
              : p.photoUrl,
        }))
      : [],
  }));

  const leanMatch: CricketMatch | null = activeMatch
    ? {
        ...activeMatch,
        undoStack: [],
      }
    : null;

  const resolvedRev = Math.max(1, Number(state.revision) || 1);
  const resolvedSeq =
    typeof params.seq === 'number' && Number.isFinite(params.seq) && params.seq > 0
      ? Math.floor(params.seq)
      : resolvedRev;

  return {
    roomId: cleanRoomId,
    activeMatchId: activeMatch?.id || '',
    activeTournamentId: activeTour?.id || state.activeTournamentId || '',
    seq: resolvedSeq,
    revision: resolvedRev,
    actionId: params.actionId,
    deviceId: params.deviceId,
    updatedAt: Date.now(),
    forceReset: Boolean(params.forceReset),
    runs: inn ? inn.runs : 0,
    wickets: inn ? inn.wickets : 0,
    oversText: inn ? formatOvers(inn.legalBalls) : '0.0',
    crr: inn ? calcRunRate(inn.runs, inn.legalBalls) : '0.00',
    target: targetVal,
    themeId: state.user?.userTheme || 'tata-ipl-2022',
    themeUpdatedAt: Math.max(
      0,
      Number(state.user?.userThemeUpdatedAt) ||
        Number(state.overlay?.themeUpdatedAt) ||
        0
    ),
    watermarkText: state.user?.watermarkText,
    channelTitle: state.user?.channelTitle,
    customThemeColors: state.user?.customThemeColors,
    matchState: leanMatch,
    teams: leanTeams,
    overlayState: {
      ...state.overlay,
      themeUpdatedAt: Math.max(
        0,
        Number(state.user?.userThemeUpdatedAt) ||
          Number(state.overlay?.themeUpdatedAt) ||
          0
      ),
    },
    tournamentSummary,
  };
}

/**
 * Builds an ultra-lightweight (~1 KB) live score delta containing ONLY minimal live score fields
 * (`runs`, `wickets`, `overs`, `balls`, `striker`, `nonStriker`, `bowler`, `recentBalls`, `seq`, `updatedAt`)
 * so slow 2G/3G mobile networks transmit every ball in a single TCP packet.
 */
export function buildMinimalLiveScoreDelta(params: {
  state: CricketSuiteState;
  roomId: string;
  actionId: string;
  deviceId: string;
  seq: number;
}): MinimalLiveScoreDelta | null {
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const { state } = params;
  const activeTour = getActiveTournament(state.tournaments, state.activeTournamentId);
  const eligibleMatches = activeTour
    ? state.matches.filter((m) => m.tournamentId === activeTour.id)
    : state.matches;
  const activeMatch =
    eligibleMatches.find((m) => m.id === state.activeMatchId) ??
    eligibleMatches[0] ??
    null;
  if (!activeMatch) return null;

  const inningsIndex = activeMatch.currentInningsIndex ?? 0;
  const inn = activeMatch.innings[inningsIndex] ?? activeMatch.innings[0];
  if (!inn) return null;

  const batTeam = state.teams.find((t) => t.id === inn.battingTeamId);
  const bowlTeam = state.teams.find((t) => t.id === inn.bowlingTeamId);
  const batCard = computeBattingCard(inn, batTeam);
  const bowlCard = computeBowlingCard(inn, bowlTeam);

  const strikerRow = inn.strikerId ? batCard.find((r) => r.playerId === inn.strikerId) : undefined;
  const nonStrikerRow = inn.nonStrikerId
    ? batCard.find((r) => r.playerId === inn.nonStrikerId)
    : undefined;
  const bowlerRow = inn.bowlerId ? bowlCard.find((r) => r.playerId === inn.bowlerId) : undefined;

  const targetVal = inningsIndex === 1 ? Math.max(0, inn.target ?? 0) : 0;
  const recentBalls = Array.isArray(inn.balls) ? inn.balls.slice(-12) : [];

  return {
    kind: 'score_delta',
    roomId: cleanRoomId,
    matchId: activeMatch.id,
    activeTournamentId: activeTour?.id || state.activeTournamentId || activeMatch.tournamentId || '',
    inningsIndex,
    seq: Math.max(1, Math.floor(params.seq)),
    revision: Math.max(1, Number(state.revision) || 1),
    updatedAt: Date.now(),
    actionId: params.actionId,
    deviceId: params.deviceId,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: formatOvers(inn.legalBalls),
    balls: inn.legalBalls,
    totalBallEvents: Array.isArray(inn.balls) ? inn.balls.length : 0,
    target: targetVal,
    crr: calcRunRate(inn.runs, inn.legalBalls),
    extras: {
      wd: inn.extras?.wd ?? 0,
      nb: inn.extras?.nb ?? 0,
      bye: inn.extras?.bye ?? 0,
      lb: inn.extras?.lb ?? 0,
      penalty: inn.extras?.penalty ?? 0,
    },
    striker: strikerRow
      ? {
          id: strikerRow.playerId,
          name: strikerRow.playerName,
          runs: strikerRow.runs,
          balls: strikerRow.balls,
          fours: strikerRow.fours,
          sixes: strikerRow.sixes,
        }
      : inn.strikerId
        ? { id: inn.strikerId, name: 'Batter', runs: 0, balls: 0, fours: 0, sixes: 0 }
        : null,
    nonStriker: nonStrikerRow
      ? {
          id: nonStrikerRow.playerId,
          name: nonStrikerRow.playerName,
          runs: nonStrikerRow.runs,
          balls: nonStrikerRow.balls,
          fours: nonStrikerRow.fours,
          sixes: nonStrikerRow.sixes,
        }
      : inn.nonStrikerId
        ? { id: inn.nonStrikerId, name: 'Batter', runs: 0, balls: 0, fours: 0, sixes: 0 }
        : null,
    bowler: bowlerRow
      ? {
          id: bowlerRow.playerId,
          name: bowlerRow.playerName,
          legalBalls: bowlerRow.legalBalls,
          runs: bowlerRow.runs,
          wickets: bowlerRow.wickets,
          maidens: bowlerRow.maidens,
        }
      : inn.bowlerId
        ? { id: inn.bowlerId, name: 'Bowler', legalBalls: 0, runs: 0, wickets: 0, maidens: 0 }
        : null,
    recentBalls,
    matchStatus: activeMatch.status,
    completed: Boolean(inn.completed),
    battingTeamId: inn.battingTeamId,
    bowlingTeamId: inn.bowlingTeamId,
    themeId: state.user?.userTheme,
    themeUpdatedAt: Math.max(
      0,
      Number(state.user?.userThemeUpdatedAt) ||
        Number(state.overlay?.themeUpdatedAt) ||
        0
    ),
    overlayMode: state.overlay?.bottomScoreMode,
    activeTransition: state.overlay?.activeTransition ?? null,
    resultText: activeMatch.resultText,
  };
}

/**
 * Non-destructively merges a ~1 KB `MinimalLiveScoreDelta` into an existing `CricketSuiteState`,
 * updating ONLY the targeted match's live innings fields while keeping all tournaments, teams,
 * logos, and other matches completely intact.
 */
export function applyMinimalLiveScoreDeltaToSuiteState(
  prevState: CricketSuiteState | null,
  rawDelta: MinimalLiveScoreDelta,
  roomId: string
): { state: CricketSuiteState; needsFullHydrate: boolean } | null {
  if (!prevState || !rawDelta?.matchId) return null;
  const delta = unwrapFirestoreValues(rawDelta) as MinimalLiveScoreDelta;
  const targetMatchIdx = prevState.matches.findIndex((m) => m.id === delta.matchId);
  if (targetMatchIdx < 0) return null;

  const prevMatch = prevState.matches[targetMatchIdx];
  const innIdx = delta.inningsIndex === 1 ? 1 : 0;
  const prevInn = prevMatch.innings[innIdx];
  if (!prevInn) return null;

  // Merge recentBalls cleanly into existing balls array so full innings history is preserved
  const prevBalls = Array.isArray(prevInn.balls) ? prevInn.balls : [];
  const recentBalls = Array.isArray(delta.recentBalls) ? delta.recentBalls : [];
  let nextBalls: BallEvent[];
  let needsFullHydrate = false;

  if (recentBalls.length === 0) {
    nextBalls = delta.totalBallEvents === 0 ? [] : prevBalls;
  } else {
    const firstRecentId = recentBalls[0]?.id;
    const overlapIdx = firstRecentId ? prevBalls.findIndex((b) => b.id === firstRecentId) : -1;
    if (overlapIdx >= 0) {
      nextBalls = [...prevBalls.slice(0, overlapIdx), ...recentBalls];
    } else if (delta.totalBallEvents <= recentBalls.length) {
      nextBalls = recentBalls;
    } else if (delta.totalBallEvents <= prevBalls.length) {
      // Undo or trimmed history without overlap — splice tail and request background full sync
      const keepCount = Math.max(0, delta.totalBallEvents - recentBalls.length);
      nextBalls = [...prevBalls.slice(0, keepCount), ...recentBalls];
      needsFullHydrate = keepCount > 0;
    } else {
      // Slow-network gap (>12 balls skipped): append unseen recent balls & adjust offsets below
      const existingIds = new Set(prevBalls.map((b) => b.id));
      const freshBalls = recentBalls.filter((b) => b?.id && !existingIds.has(b.id));
      nextBalls = [...prevBalls, ...freshBalls];
      if (nextBalls.length !== delta.totalBallEvents) {
        needsFullHydrate = true;
      }
    }
  }

  const nextBattingOrder = Array.isArray(prevInn.battingOrder) ? [...prevInn.battingOrder] : [];
  const ensureInOrder = (playerId?: string) => {
    if (playerId && !nextBattingOrder.includes(playerId)) {
      nextBattingOrder.push(playerId);
    }
  };
  ensureInOrder(delta.striker?.id);
  ensureInOrder(delta.nonStriker?.id);

  let nextInn: typeof prevInn = {
    ...prevInn,
    battingTeamId: delta.battingTeamId || prevInn.battingTeamId,
    bowlingTeamId: delta.bowlingTeamId || prevInn.bowlingTeamId,
    runs: delta.runs,
    wickets: delta.wickets,
    legalBalls: delta.balls,
    extras: {
      wd: delta.extras?.wd ?? prevInn.extras.wd,
      nb: delta.extras?.nb ?? prevInn.extras.nb,
      bye: delta.extras?.bye ?? prevInn.extras.bye,
      lb: delta.extras?.lb ?? prevInn.extras.lb,
      penalty: delta.extras?.penalty ?? prevInn.extras.penalty,
    },
    strikerId: delta.striker?.id ?? '',
    nonStrikerId: delta.nonStriker?.id ?? '',
    bowlerId: delta.bowler?.id ?? '',
    battingOrder: nextBattingOrder,
    balls: nextBalls,
    completed: delta.completed,
    target: innIdx === 1 && delta.target > 0 ? delta.target : prevInn.target,
  };

  // If a slow-network gap occurred, align batter/bowler offsets immediately so the overlay
  // displays 100% exact striker/non-striker/bowler stats even before the background backfill finishes.
  if (needsFullHydrate) {
    const batTeam = prevState.teams.find((t) => t.id === nextInn.battingTeamId);
    const bowlTeam = prevState.teams.find((t) => t.id === nextInn.bowlingTeamId);
    const computedBat = computeBattingCard(nextInn, batTeam);
    const computedBowl = computeBowlingCard(nextInn, bowlTeam);
    const nextBatOffsets = { ...(nextInn.battingStatOffsets || {}) };
    const nextBowlOffsets = { ...(nextInn.bowlingStatOffsets || {}) };

    for (const targetBatter of [delta.striker, delta.nonStriker]) {
      if (!targetBatter?.id) continue;
      const row = computedBat.find((r) => r.playerId === targetBatter.id);
      if (row) {
        const prevOff = nextBatOffsets[targetBatter.id] || {
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
        };
        const dRuns = targetBatter.runs - row.runs;
        const dBalls = targetBatter.balls - row.balls;
        const dFours = targetBatter.fours - row.fours;
        const dSixes = targetBatter.sixes - row.sixes;
        if (dRuns !== 0 || dBalls !== 0 || dFours !== 0 || dSixes !== 0) {
          nextBatOffsets[targetBatter.id] = {
            runs: prevOff.runs + dRuns,
            balls: prevOff.balls + dBalls,
            fours: prevOff.fours + dFours,
            sixes: prevOff.sixes + dSixes,
          };
        }
      }
    }

    if (delta.bowler?.id) {
      const bRow = computedBowl.find((r) => r.playerId === delta.bowler?.id);
      if (bRow) {
        const prevOff = nextBowlOffsets[delta.bowler.id] || {
          legalBalls: 0,
          maidens: 0,
          runs: 0,
          wickets: 0,
        };
        const dLegal = delta.bowler.legalBalls - bRow.legalBalls;
        const dRuns = delta.bowler.runs - bRow.runs;
        const dWkts = delta.bowler.wickets - bRow.wickets;
        const dMaid = delta.bowler.maidens - bRow.maidens;
        if (dLegal !== 0 || dRuns !== 0 || dWkts !== 0 || dMaid !== 0) {
          nextBowlOffsets[delta.bowler.id] = {
            legalBalls: prevOff.legalBalls + dLegal,
            maidens: prevOff.maidens + dMaid,
            runs: prevOff.runs + dRuns,
            wickets: prevOff.wickets + dWkts,
          };
        }
      }
    }

    nextInn = {
      ...nextInn,
      battingStatOffsets: nextBatOffsets,
      bowlingStatOffsets: nextBowlOffsets,
    };
  }

  const nextInnings: CricketMatch['innings'] =
    innIdx === 0 ? [nextInn, prevMatch.innings[1]] : [prevMatch.innings[0], nextInn];

  const nextMatch: CricketMatch = {
    ...prevMatch,
    status: delta.matchStatus || prevMatch.status,
    currentInningsIndex: innIdx,
    innings: nextInnings,
    resultText: delta.resultText !== undefined ? delta.resultText : prevMatch.resultText,
  };

  const nextMatches = prevState.matches.slice();
  nextMatches[targetMatchIdx] = nextMatch;

  // Also sync any updated striker / non-striker / bowler player names into `teams`
  // so renaming a player immediately reflects on overlays without waiting for a full snapshot.
  const updatedPlayerNames = new Map<string, string>();
  const isRealName = (name: unknown): name is string => {
    if (typeof name !== 'string') return false;
    const trimmed = name.trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    return lower !== 'batter' && lower !== 'bowler' && lower !== 'striker' && lower !== 'non-striker';
  };
  if (delta.striker?.id && isRealName(delta.striker.name)) {
    updatedPlayerNames.set(delta.striker.id, delta.striker.name.trim());
  }
  if (delta.nonStriker?.id && isRealName(delta.nonStriker.name)) {
    updatedPlayerNames.set(delta.nonStriker.id, delta.nonStriker.name.trim());
  }
  if (delta.bowler?.id && isRealName(delta.bowler.name)) {
    updatedPlayerNames.set(delta.bowler.id, delta.bowler.name.trim());
  }

  let nextTeams = prevState.teams;
  if (updatedPlayerNames.size > 0) {
    let anyTeamChanged = false;
    const mappedTeams = (Array.isArray(prevState.teams) ? prevState.teams : []).map((team) => {
      if (
        team.id !== nextInn.battingTeamId &&
        team.id !== nextInn.bowlingTeamId &&
        team.id !== prevMatch.team1Id &&
        team.id !== prevMatch.team2Id
      ) {
        return team;
      }
      let teamPlayersChanged = false;
      const safePlayers = Array.isArray(team.players) ? team.players : [];
      const nextPlayers = safePlayers.map((p) => {
        const freshName = updatedPlayerNames.get(p.id);
        if (freshName && freshName !== p.name) {
          teamPlayersChanged = true;
          return { ...p, name: freshName };
        }
        return p;
      });
      if (!teamPlayersChanged) return team;
      anyTeamChanged = true;
      return { ...team, players: nextPlayers };
    });
    if (anyTeamChanged) {
      nextTeams = mappedTeams;
    }
  }

  const baseThemeTs = Math.max(
    0,
    Number(prevState.user?.userThemeUpdatedAt) ||
      Number(prevState.overlay?.themeUpdatedAt) ||
      0
  );
  const deltaThemeTs = Math.max(0, Number(delta.themeUpdatedAt) || 0);
  const adoptTheme = Boolean(delta.themeId) && deltaThemeTs > baseThemeTs;

  const nextState: CricketSuiteState = {
    ...prevState,
    uid: sanitizeLiveRoomId(roomId),
    revision: Math.max(prevState.revision || 0, delta.revision || 1, delta.seq || 1),
    updatedAt: Math.max(prevState.updatedAt || 0, delta.updatedAt || Date.now()),
    lastModifiedByDevice: delta.deviceId || prevState.lastModifiedByDevice,
    teams: nextTeams,
    matches: nextMatches,
    user: adoptTheme
      ? {
          ...prevState.user,
          userTheme: delta.themeId!,
          userThemeUpdatedAt: deltaThemeTs,
        }
      : prevState.user,
    overlay: {
      ...prevState.overlay,
      ...(delta.overlayMode ? { bottomScoreMode: delta.overlayMode } : {}),
      ...(delta.activeTransition !== undefined
        ? { activeTransition: delta.activeTransition }
        : {}),
      ...(adoptTheme ? { themeUpdatedAt: deltaThemeTs } : {}),
    },
  };

  return { state: nextState, needsFullHydrate };
}

export function applyCompactLiveSnapshotToSuiteState(
  prevState: CricketSuiteState | null,
  rawSnap: CompactLiveScoreboardSnapshot,
  roomId: string,
  options?: { allowRevisionAdopt?: boolean }
): CricketSuiteState {
  const snap = unwrapFirestoreValues(rawSnap) as CompactLiveScoreboardSnapshot;
  const base =
    snap.forceReset || !prevState
      ? createInitialCricketSuiteState(roomId)
      : prevState;
  const liveMatch = snap.matchState;
  const liveTeams = Array.isArray(snap.teams) ? snap.teams : [];

  const nextTeamsMap = new Map<string, Team>();
  for (const t of base.teams) {
    if (t?.id) nextTeamsMap.set(t.id, t);
  }
  for (const t of liveTeams) {
    if (!t?.id) continue;
    const prevTeam = nextTeamsMap.get(t.id);
    if (!prevTeam) {
      nextTeamsMap.set(t.id, t);
      continue;
    }
    const prevPhotos = new Map<string, string>();
    for (const p of prevTeam.players || []) {
      if (p?.id && p.photoUrl) prevPhotos.set(p.id, p.photoUrl);
    }
    const prevPlayers = Array.isArray(prevTeam.players) ? prevTeam.players : [];
    const incomingPlayers = Array.isArray(t.players) ? t.players : [];
    const playerMap = new Map<string, Team['players'][number]>();
    for (const pp of prevPlayers) {
      if (pp?.id) playerMap.set(pp.id, pp);
    }
    for (const p of incomingPlayers) {
      if (!p?.id) continue;
      const prevP = playerMap.get(p.id);
      playerMap.set(p.id, {
        ...(prevP || {}),
        ...p,
        photoUrl: p.photoUrl || prevP?.photoUrl || prevPhotos.get(p.id) || '',
      });
    }
    nextTeamsMap.set(t.id, {
      ...prevTeam,
      ...t,
      logoUrl: t.logoUrl || prevTeam.logoUrl,
      players: Array.from(playerMap.values()),
    });
  }

  const nextMatchesMap = new Map<string, CricketMatch>();
  for (const m of base.matches) {
    if (m?.id) nextMatchesMap.set(m.id, m);
  }
  if (liveMatch?.id) {
    const safeLiveMatch = ensureMatchInningsIntegrity(liveMatch);
    const prevMatch = nextMatchesMap.get(safeLiveMatch.id);
    const preservedLineup =
      !snap.forceReset && prevMatch
        ? mergeMatchLineupIfMissing(safeLiveMatch, prevMatch).match
        : safeLiveMatch;
    nextMatchesMap.set(safeLiveMatch.id, preservedLineup);
  }

  const nextTournaments = [...base.tournaments];
  if (
    snap.tournamentSummary?.id &&
    !nextTournaments.some((t) => t.id === snap.tournamentSummary?.id)
  ) {
    const sum = snap.tournamentSummary;
    const synthesized: Tournament = {
      id: sum.id,
      name: sum.name || 'Live Tournament',
      shortName: (sum.name || 'LIVE').slice(0, 8).toUpperCase(),
      location: sum.venue || '',
      tournamentType: 'League + Knockout',
      ballType: 'Tennis',
      matchFormat: (sum.format as Tournament['matchFormat']) || 'T20',
      oversPerInnings: sum.oversPerInnings || 20,
      startDate: sum.startDate || '',
      endDate: sum.endDate || '',
      tournamentDates: sum.startDate ? [sum.startDate] : [],
      status: (sum.status as Tournament['status']) || 'active',
      isActive: sum.isActive ?? true,
    };
    nextTournaments.push(synthesized);
  }

  const resolvedActiveMatchId =
    snap.activeMatchId || liveMatch?.id || base.activeMatchId;

  const adoptedRevision =
    snap.forceReset || options?.allowRevisionAdopt
      ? Math.max(1, snap.revision || 1)
      : Math.max(base.revision || 0, snap.revision || 1);

  const baseThemeTs = Math.max(
    0,
    Number(base.user?.userThemeUpdatedAt) ||
      Number(base.overlay?.themeUpdatedAt) ||
      0
  );
  const incomingThemeTs = Math.max(
    0,
    Number(snap.themeUpdatedAt) ||
      Number(snap.overlayState?.themeUpdatedAt) ||
      0
  );
  const shouldAdoptIncomingTheme =
    Boolean(snap.forceReset) ||
    !prevState ||
    incomingThemeTs > baseThemeTs ||
    (baseThemeTs === 0 && incomingThemeTs === 0 && Boolean(snap.themeId));

  const resolvedTheme = shouldAdoptIncomingTheme
    ? snap.themeId || base.user.userTheme
    : base.user.userTheme;
  const resolvedThemeTs = shouldAdoptIncomingTheme
    ? Math.max(baseThemeTs, incomingThemeTs)
    : baseThemeTs;
  const resolvedCustomColors = shouldAdoptIncomingTheme
    ? snap.customThemeColors ?? base.user.customThemeColors
    : base.user.customThemeColors;

  const candidateTourId =
    snap.activeTournamentId || snap.tournamentSummary?.id || liveMatch?.tournamentId || '';
  const candidateIsExpiredInBase = Boolean(
    candidateTourId &&
      nextTournaments.some((t) => t.id === candidateTourId && t.status === 'expired')
  );
  const baseActiveIsValid = Boolean(
    base.activeTournamentId &&
      nextTournaments.some((t) => t.id === base.activeTournamentId && t.status !== 'expired')
  );
  // Only reject switching tournaments if the incoming tournament is already marked expired
  // while the current base tournament is still valid. Otherwise allow live tournament/match switches!
  const shouldKeepBaseTournament = Boolean(
    !snap.forceReset &&
      baseActiveIsValid &&
      candidateIsExpiredInBase &&
      candidateTourId !== base.activeTournamentId
  );
  const resolvedActiveTournamentId =
    !shouldKeepBaseTournament && candidateTourId && (!candidateIsExpiredInBase || !baseActiveIsValid)
      ? candidateTourId
      : base.activeTournamentId;
  const finalActiveMatchId = shouldKeepBaseTournament
    ? base.activeMatchId
    : resolvedActiveMatchId;

  return {
    ...base,
    version: 2,
    uid: sanitizeLiveRoomId(roomId),
    revision: adoptedRevision,
    updatedAt: Math.max(base.updatedAt || 0, snap.updatedAt || 0),
    lastModifiedByDevice: snap.deviceId || base.lastModifiedByDevice,
    activeMatchId: finalActiveMatchId,
    activeTournamentId: resolvedActiveTournamentId,
    tournaments: nextTournaments,
    teams: Array.from(nextTeamsMap.values()),
    matches: Array.from(nextMatchesMap.values()),
    user: {
      ...base.user,
      userTheme: resolvedTheme,
      userThemeUpdatedAt: resolvedThemeTs || undefined,
      watermarkText: snap.watermarkText ?? base.user.watermarkText,
      channelTitle: snap.channelTitle ?? base.user.channelTitle,
      customThemeColors: resolvedCustomColors,
    },
    overlay: {
      ...base.overlay,
      ...(snap.overlayState || {}),
      themeUpdatedAt: resolvedThemeTs || undefined,
    },
  };
}

/**
 * Tiny (~6 KB) keepalive flush of the active live match snapshot on pagehide/beforeunload
 * so even an instant refresh right after tapping a ball never loses the latest score.
 */
export function beaconPushRealtimeScoreboardUpdate(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
}): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  if (!cleanRoomId) return;

  const snapshot = buildCompactLiveSnapshot({
    state: params.state,
    roomId: cleanRoomId,
    actionId: params.actionId,
    deviceId: params.deviceId,
    forceReset: false,
  });
  const bodyStr = JSON.stringify({
    snapshot: {
      ...snapshot,
      roomId: cleanRoomId,
    },
    forceReset: false,
  });
  if (bodyStr.length > 58_000) return;
  try {
    void fetch(`/api/live-sync/${encodeURIComponent(cleanRoomId)}`, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: bodyStr,
    }).catch(() => {});
  } catch {
    // ignore unload errors
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Generic room payload publisher for Cricket, Kabaddi, and Auction SSE rooms.
 * Never uses `keepalive: true` on active scoring pushes because browsers enforce a
 * strict 64 KB global in-flight keepalive quota that fails mid-match once payloads grow.
 */
const LIVE_SYNC_COOLDOWN_MS = 12_000;
let liveSyncApiSupported: boolean | null = null;
let liveSyncCooldownUntil = 0;

function isLiveSyncInCooldown(): boolean {
  return liveSyncApiSupported === false && Date.now() < liveSyncCooldownUntil;
}

function markLiveSyncUnavailable(): void {
  liveSyncApiSupported = false;
  liveSyncCooldownUntil = Date.now() + LIVE_SYNC_COOLDOWN_MS;
}

function markLiveSyncAvailable(): void {
  liveSyncApiSupported = true;
  liveSyncCooldownUntil = 0;
}

export function isLiveSyncSseSupported(): boolean {
  return !isLiveSyncInCooldown();
}

function isStaticOrMissingLiveApi(res: Response): boolean {
  if (res.status === 404 || res.status === 405 || res.status === 501) {
    return true;
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

export async function pushRealtimeRoomPayload<T extends Record<string, unknown>>(params: {
  roomId: string;
  snapshot: T;
  forceReset?: boolean;
}): Promise<LivePushResult> {
  if (typeof window === 'undefined') return { ok: false };
  if (isLiveSyncInCooldown()) return { ok: false, status: 503 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true };
  }

  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const startedAt = performance.now();
  const bodyStr = JSON.stringify({
    snapshot: {
      ...params.snapshot,
      roomId: cleanRoomId,
    },
    forceReset: Boolean(params.forceReset),
  });

  try {
    const res = await fetchWithTimeout(
      `/api/live-sync/${encodeURIComponent(cleanRoomId)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: bodyStr,
      },
      5000
    );

    if (isStaticOrMissingLiveApi(res)) {
      markLiveSyncUnavailable();
      return { ok: false, status: res.status };
    }

    if (!res.ok) {
      return { ok: false, status: res.status };
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      roomId?: string;
      seq?: number;
      revision?: number;
      updatedAt?: number;
      deduplicated?: boolean;
      stale?: boolean;
      subscribers?: number;
    } | null;

    if (!data) {
      return { ok: false, status: res.status };
    }
    markLiveSyncAvailable();

    return {
      ok: Boolean(data.ok),
      roomId: data.roomId || cleanRoomId,
      seq: typeof data.seq === 'number' ? data.seq : Number(params.snapshot.seq) || undefined,
      revision:
        typeof data.revision === 'number'
          ? data.revision
          : Number(params.snapshot.revision) || 1,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      deduplicated: Boolean(data.deduplicated),
      stale: Boolean(data.stale),
      subscribers: typeof data.subscribers === 'number' ? data.subscribers : 0,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch {
    return {
      ok: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    };
  }
}

/**
 * Ultra-light (~1 KB) score delta push for slow 2G/3G networks.
 * Server enforces strict `seq` / `updatedAt` latest-wins check and merges into room cache.
 */
export async function pushRealtimeScoreDelta(params: {
  roomId: string;
  delta: MinimalLiveScoreDelta;
}): Promise<LivePushResult> {
  if (typeof window === 'undefined') return { ok: false };
  if (isLiveSyncInCooldown()) return { ok: false, status: 503 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true };
  }

  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const startedAt = performance.now();
  const bodyStr = JSON.stringify({
    kind: 'score_delta',
    delta: {
      ...params.delta,
      roomId: cleanRoomId,
    },
  });

  try {
    const res = await fetchWithTimeout(
      `/api/live-sync/${encodeURIComponent(cleanRoomId)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: bodyStr,
      },
      5000
    );

    if (isStaticOrMissingLiveApi(res)) {
      markLiveSyncUnavailable();
      return { ok: false, status: res.status };
    }

    if (!res.ok) {
      return { ok: false, status: res.status };
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      roomId?: string;
      seq?: number;
      revision?: number;
      updatedAt?: number;
      deduplicated?: boolean;
      stale?: boolean;
      subscribers?: number;
    } | null;

    if (!data) {
      return { ok: false, status: res.status };
    }
    markLiveSyncAvailable();

    return {
      ok: Boolean(data.ok),
      roomId: data.roomId || cleanRoomId,
      seq: typeof data.seq === 'number' ? data.seq : params.delta.seq,
      revision: typeof data.revision === 'number' ? data.revision : params.delta.revision,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      deduplicated: Boolean(data.deduplicated),
      stale: Boolean(data.stale),
      subscribers: typeof data.subscribers === 'number' ? data.subscribers : 0,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch {
    return {
      ok: false,
      offline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    };
  }
}

/**
 * Ultra-tiny (~1 KB) `keepalive` score delta beacon on pagehide/beforeunload
 * so instant refreshes right after clicking a ball NEVER lose the latest score.
 */
export function beaconPushRealtimeScoreDelta(params: {
  roomId: string;
  delta: MinimalLiveScoreDelta;
}): void {
  if (typeof window === 'undefined') return;
  if (isLiveSyncInCooldown()) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  if (!cleanRoomId) return;
  try {
    void fetch(`/api/live-sync/${encodeURIComponent(cleanRoomId)}`, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        kind: 'score_delta',
        delta: {
          ...params.delta,
          roomId: cleanRoomId,
        },
      }),
    }).catch(() => {});
  } catch {
    // ignore unload errors
  }
}

export async function fetchLatestRealtimeRoomPayload<T = Record<string, unknown>>(
  roomId: string,
  matchId?: string
): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  if (isLiveSyncInCooldown()) return null;
  const cleanRoomId = sanitizeLiveRoomId(roomId);
  const qs = matchId ? `?match=${encodeURIComponent(matchId)}` : '';
  try {
    const res = await fetchWithTimeout(
      `/api/live-sync/${encodeURIComponent(cleanRoomId)}/latest${qs}`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      },
      2400
    );
    if (isStaticOrMissingLiveApi(res)) {
      markLiveSyncUnavailable();
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      snapshot?: T | null;
    } | null;
    if (!data) return null;
    markLiveSyncAvailable();
    return data.ok && data.snapshot ? data.snapshot : null;
  } catch {
    return null;
  }
}

/**
 * Self-healing Server-Sent Events (SSE) stream with a 30-second heartbeat watchdog
 * and automatic `/latest` resync on reconnect. Built specifically for vMix CEF,
 * OBS Browser Source, and mobile browsers where silent TCP drops can otherwise
 * leave `EventSource` frozen without firing `onerror`.
 */
export function subscribeRealtimeRoomStream<T extends object>(params: {
  roomId: string;
  matchId?: string;
  onSnapshot: (snapshot: T) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
  onHeartbeat?: (serverTs: number) => void;
}): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const qs = params.matchId ? `?match=${encodeURIComponent(params.matchId)}` : '';
  const url = `/api/live-sync/${encodeURIComponent(cleanRoomId)}/stream${qs}`;

  let closed = false;
  let es: EventSource | null = null;
  let retryTimer: number | null = null;
  let watchdogTimer: number | null = null;
  let retryDelayMs = 350;
  let hasConnectedOnce = false;

  const WATCHDOG_TIMEOUT_MS = 12_000;

  const clearRetry = () => {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const clearWatchdog = () => {
    if (watchdogTimer !== null) {
      window.clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  const pullLatestSafely = () => {
    void fetchLatestRealtimeRoomPayload<T>(cleanRoomId, params.matchId).then((snap) => {
      if (closed || !snap) return;
      params.onSnapshot(snap);
    });
  };

  const scheduleReconnect = () => {
    if (closed) return;
    clearWatchdog();
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      params.onStatusChange?.('offline');
      return;
    }
    params.onStatusChange?.('reconnecting');
    clearRetry();
    const delay = retryDelayMs;
    retryDelayMs = Math.min(2500, Math.round(retryDelayMs * 1.5));
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  };

  const armWatchdog = () => {
    clearWatchdog();
    if (closed) return;
    watchdogTimer = window.setTimeout(() => {
      watchdogTimer = null;
      if (closed) return;
      // No heartbeat/event received for 30s — stream is likely half-open in vMix CEF.
      // Pull /latest immediately so zero updates are missed, then cleanly reconnect SSE.
      pullLatestSafely();
      scheduleReconnect();
    }, WATCHDOG_TIMEOUT_MS);
  };

  const handlePayload = (raw: string) => {
    try {
      const parsed = JSON.parse(raw) as T;
      if (parsed && typeof parsed === 'object') {
        params.onSnapshot(parsed);
      }
    } catch {
      // ignore malformed SSE frame
    }
  };

  const connect = () => {
    if (closed) return;
    if (isLiveSyncInCooldown()) {
      clearRetry();
      const waitMs = Math.max(1000, liveSyncCooldownUntil - Date.now());
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        connect();
      }, waitMs);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      params.onStatusChange?.('offline');
      return;
    }

    try {
      es?.close();
    } catch {
      // ignore
    }

    const source = new EventSource(url);
    es = source;
    armWatchdog();
    let gotInitialPayload = false;
    const coldPullTimer = window.setTimeout(() => {
      if (!closed && !gotInitialPayload) {
        pullLatestSafely();
      }
    }, 300);

    source.addEventListener('connected', () => {
      if (closed) return;
      markLiveSyncAvailable();
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      params.onHeartbeat?.(Date.now());
      if (hasConnectedOnce) {
        // After any reconnect, immediately reconcile with /latest so no ball was missed during gap
        pullLatestSafely();
      }
      hasConnectedOnce = true;
    });

    source.addEventListener('ping', (evt) => {
      if (closed) return;
      markLiveSyncAvailable();
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      let ts = Date.now();
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as { ts?: number };
        if (typeof parsed?.ts === 'number') ts = parsed.ts;
      } catch {
        // ignore
      }
      params.onHeartbeat?.(ts);
    });

    source.addEventListener('snapshot', (evt) => {
      if (closed) return;
      gotInitialPayload = true;
      window.clearTimeout(coldPullTimer);
      markLiveSyncAvailable();
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      handlePayload((evt as MessageEvent).data);
    });

    source.addEventListener('update', (evt) => {
      if (closed) return;
      gotInitialPayload = true;
      window.clearTimeout(coldPullTimer);
      markLiveSyncAvailable();
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      handlePayload((evt as MessageEvent).data);
    });

    source.addEventListener('delta', (evt) => {
      if (closed) return;
      gotInitialPayload = true;
      window.clearTimeout(coldPullTimer);
      markLiveSyncAvailable();
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
      handlePayload((evt as MessageEvent).data);
    });

    source.onopen = () => {
      if (closed) return;
      markLiveSyncAvailable();
      retryDelayMs = 350;
      armWatchdog();
      params.onStatusChange?.('connected');
    };

    source.onerror = () => {
      window.clearTimeout(coldPullTimer);
      if (isLiveSyncInCooldown()) {
        clearWatchdog();
        try {
          es?.close();
        } catch {
          // ignore
        }
        es = null;
        clearRetry();
        const waitMs = Math.max(1500, liveSyncCooldownUntil - Date.now());
        retryTimer = window.setTimeout(() => {
          retryTimer = null;
          connect();
        }, waitMs);
        return;
      }
      void fetchLatestRealtimeRoomPayload<T>(cleanRoomId, params.matchId).then((snap) => {
        if (closed) return;
        if (snap) params.onSnapshot(snap);
        scheduleReconnect();
      });
    };
  };

  const onOnline = () => {
    if (closed) return;
    liveSyncCooldownUntil = 0;
    retryDelayMs = 350;
    params.onStatusChange?.('reconnecting');
    clearRetry();
    pullLatestSafely();
    connect();
  };

  const onOffline = () => {
    if (closed) return;
    clearRetry();
    clearWatchdog();
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
    params.onStatusChange?.('offline');
  };

  const onVisibility = () => {
    if (closed || document.visibilityState !== 'visible') return;
    liveSyncCooldownUntil = 0;
    pullLatestSafely();
    if (!es || es.readyState === EventSource.CLOSED) {
      retryDelayMs = 350;
      clearRetry();
      connect();
    }
  };

  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisibility);

  connect();

  return () => {
    closed = true;
    clearRetry();
    clearWatchdog();
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisibility);
    try {
      es?.close();
    } catch {
      // ignore
    }
    es = null;
  };
}

/**
 * Pushes a compact Cricket live scoreboard update to the Express Real-Time Broadcast Hub.
 */
export async function pushRealtimeScoreboardUpdate(params: {
  roomId: string;
  state: CricketSuiteState;
  actionId: string;
  deviceId: string;
  seq?: number;
  forceReset?: boolean;
}): Promise<LivePushResult> {
  const cleanRoomId = sanitizeLiveRoomId(params.roomId);
  const snapshot = buildCompactLiveSnapshot({
    state: params.state,
    roomId: cleanRoomId,
    actionId: params.actionId,
    deviceId: params.deviceId,
    seq: params.seq,
    forceReset: params.forceReset,
  });

  return pushRealtimeRoomPayload({
    roomId: cleanRoomId,
    snapshot: snapshot as unknown as Record<string, unknown>,
    forceReset: params.forceReset,
  });
}

export async function fetchLatestRealtimeSnapshot(
  roomId: string,
  matchId?: string
): Promise<CompactLiveScoreboardSnapshot | null> {
  return fetchLatestRealtimeRoomPayload<CompactLiveScoreboardSnapshot>(roomId, matchId);
}

export function subscribeRealtimeScoreboardStream(params: {
  roomId: string;
  matchId?: string;
  onSnapshot: (snapshot: CompactLiveScoreboardSnapshot) => void;
  onDelta?: (delta: MinimalLiveScoreDelta) => void;
  onStatusChange?: (status: FirestoreConnectionStatus) => void;
  onHeartbeat?: (serverTs: number) => void;
}): () => void {
  return subscribeRealtimeRoomStream<LiveRealtimePacket>({
    roomId: params.roomId,
    matchId: params.matchId,
    onSnapshot: (packet) => {
      if (!packet) return;
      if (isMinimalLiveScoreDelta(packet)) {
        params.onDelta?.(packet);
        return;
      }
      if (packet.roomId) {
        params.onSnapshot(packet);
      }
    },
    onStatusChange: params.onStatusChange,
    onHeartbeat: params.onHeartbeat,
  });
}
