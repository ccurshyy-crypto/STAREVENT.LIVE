import {
  BallEvent,
  CricketMatch,
  CricketSuiteState,
  ExtraType,
  FieldPositionSpot,
  InningsState,
  OverlayThemeId,
  PointTableEntry,
  Team,
  TeamColorTag,
  Tournament,
  WicketType,
} from '../types/cricketSuite';
import { toSafeArray, toSafeText, toSafeYmdString } from '../lib/safeRender';

export const TEAM_COLOR_MAP: Record<
  TeamColorTag,
  { label: string; bg: string; text: string; hex: string }
> = {
  Light_yellow: {
    label: 'Light Yellow',
    bg: 'bg-yellow-100 border-yellow-400',
    text: 'text-yellow-900',
    hex: '#FACC15',
  },
  Light_brown: {
    label: 'Light Brown',
    bg: 'bg-amber-100 border-amber-500',
    text: 'text-amber-900',
    hex: '#B45309',
  },
  Light_pink: {
    label: 'Light Pink',
    bg: 'bg-pink-100 border-pink-400',
    text: 'text-pink-900',
    hex: '#EC4899',
  },
  Blue: {
    label: 'Blue',
    bg: 'bg-blue-100 border-blue-500',
    text: 'text-blue-900',
    hex: '#2563EB',
  },
  Light_blue: {
    label: 'Light Blue',
    bg: 'bg-sky-100 border-sky-400',
    text: 'text-sky-900',
    hex: '#0EA5E9',
  },
  Defoult: {
    label: 'Default',
    bg: 'bg-slate-100 border-slate-400',
    text: 'text-slate-800',
    hex: '#475569',
  },
  Crimson_red: {
    label: 'Crimson Red',
    bg: 'bg-red-100 border-red-500',
    text: 'text-red-900',
    hex: '#DC2626',
  },
  Metallic_gold: {
    label: 'Metallic Gold',
    bg: 'bg-amber-100 border-amber-400',
    text: 'text-amber-900',
    hex: '#D97706',
  },
  Emerald_green: {
    label: 'Emerald Green',
    bg: 'bg-emerald-100 border-emerald-500',
    text: 'text-emerald-900',
    hex: '#059669',
  },
  Royal_purple: {
    label: 'Royal Purple',
    bg: 'bg-purple-100 border-purple-500',
    text: 'text-purple-900',
    hex: '#7C3AED',
  },
};

const LEGACY_TEXT_COLOR_HEX: Record<string, string> = {
  White: '#FFFFFF',
  Black: '#0F172A',
  Yellow: '#FACC15',
  Gold: '#F59E0B',
  Blue: '#1D4ED8',
  Red: '#DC2626',
};

export function isValidHexColor(value?: string): value is string {
  return typeof value === 'string' && /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/.test(value.trim());
}

export function normalizeHexColor(value: string, fallback = '#FF8C00'): string {
  const trimmed = value.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function getTeamColorHex(
  team?: Pick<Team, 'colorTag' | 'customColor'> | null
): string {
  if (team && isValidHexColor(team.customColor)) {
    return normalizeHexColor(team.customColor, '#FF8C00');
  }
  if (team?.colorTag && TEAM_COLOR_MAP[team.colorTag]) {
    return TEAM_COLOR_MAP[team.colorTag].hex;
  }
  return '#FF8C00';
}

export function isTeamUsingDefaultColor(
  team?: Pick<Team, 'colorTag' | 'customColor'> | null
): boolean {
  if (!team) return true;
  const raw = (team.customColor || '').trim().toUpperCase();
  if (!raw || !isValidHexColor(raw)) return true;
  // Legacy teams created before explicit Default Color saved #FF8C00 with colorTag 'Defoult'
  if (raw === '#FF8C00' && (!team.colorTag || team.colorTag === 'Defoult')) {
    return true;
  }
  return false;
}

export function getCustomTeamColorHex(
  team?: Pick<Team, 'colorTag' | 'customColor'> | null
): string | undefined {
  if (isTeamUsingDefaultColor(team)) return undefined;
  return normalizeHexColor(team!.customColor || '', '#FF8C00');
}

export function getTeamTextColorHex(
  team?: Pick<Team, 'textColor'> | null
): string {
  if (team && isValidHexColor(team.textColor)) {
    return normalizeHexColor(team.textColor, '#FFFFFF');
  }
  if (team?.textColor && LEGACY_TEXT_COLOR_HEX[team.textColor]) {
    return LEGACY_TEXT_COLOR_HEX[team.textColor];
  }
  return '#FFFFFF';
}

export function getMatchCreatedTime(match: CricketMatch): number | null {
  if (typeof match.createdAt === 'number' && Number.isFinite(match.createdAt)) {
    return match.createdAt;
  }
  const idMatch = /^M-(\d{10,})-/.exec(match.id);
  if (idMatch) {
    const parsed = Number(idMatch[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

const FINAL_RESULT_PATTERN =
  /\b(won by|match tied|walk\s*over|match completed|no result|abandoned|match drawn)\b/i;

export function hasFinalMatchResultText(resultText?: string | null): boolean {
  if (!resultText || !resultText.trim()) return false;
  return FINAL_RESULT_PATTERN.test(resultText.trim());
}

export function formatTime12hFromTimestamp(ts?: number): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return '';
  return new Date(ts).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function deriveMatchEndTime(match: CricketMatch, useNowFallback = false): string {
  if (match.endsAt && match.endsAt.trim()) {
    return match.endsAt.trim();
  }
  const inn2Balls = match.innings?.[1]?.balls;
  if (Array.isArray(inn2Balls) && inn2Balls.length > 0) {
    const lastTs = inn2Balls[inn2Balls.length - 1]?.timestamp;
    const formatted = formatTime12hFromTimestamp(lastTs);
    if (formatted) return formatted;
  }
  const inn1Balls = match.innings?.[0]?.balls;
  if (Array.isArray(inn1Balls) && inn1Balls.length > 0) {
    const lastTs = inn1Balls[inn1Balls.length - 1]?.timestamp;
    const formatted = formatTime12hFromTimestamp(lastTs);
    if (formatted) return formatted;
  }
  if (useNowFallback) {
    return new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }
  return '';
}

export function ensureMatchInningsIntegrity(match: CricketMatch): CricketMatch {
  const defaultExtras = { wd: 0, nb: 0, bye: 0, lb: 0, penalty: 0 };
  const makeSafeInnings = (
    raw: Partial<InningsState> | undefined,
    fallbackBatId: string,
    fallbackBowlId: string
  ): InningsState => ({
    ...(raw && typeof raw === 'object' ? raw : {}),
    battingTeamId: raw?.battingTeamId || fallbackBatId,
    bowlingTeamId: raw?.bowlingTeamId || fallbackBowlId,
    maxOvers: Math.max(1, Number(raw?.maxOvers) || Number(match.oversPerInnings) || 6),
    runs: Number(raw?.runs) || 0,
    wickets: Number(raw?.wickets) || 0,
    legalBalls: Number(raw?.legalBalls) || 0,
    extras: {
      ...defaultExtras,
      ...(raw?.extras && typeof raw.extras === 'object' ? raw.extras : {}),
    },
    strikerId: raw?.strikerId || '',
    nonStrikerId: raw?.nonStrikerId || '',
    bowlerId: raw?.bowlerId || '',
    battingOrder: toSafeArray<string>(raw?.battingOrder),
    balls: toSafeArray<BallEvent>(raw?.balls),
    fallOfWickets: toSafeArray<InningsState['fallOfWickets'][number]>(raw?.fallOfWickets),
    target: typeof raw?.target === 'number' && Number.isFinite(raw.target) ? raw.target : null,
    completed: Boolean(raw?.completed),
    pendingBowlerChange: Boolean(raw?.pendingBowlerChange),
    pendingNewBatter: Boolean(raw?.pendingNewBatter),
    ...(raw?.pendingBatterSlot ? { pendingBatterSlot: raw.pendingBatterSlot } : {}),
  });

  const rawInnings = toSafeArray<Partial<InningsState>>(match.innings);
  const inn1 = makeSafeInnings(rawInnings[0], match.team1Id || '', match.team2Id || '');
  const inn2 = makeSafeInnings(
    rawInnings[1],
    inn1.bowlingTeamId || match.team2Id || '',
    inn1.battingTeamId || match.team1Id || ''
  );

  return {
    ...match,
    currentInningsIndex: match.currentInningsIndex === 1 ? 1 : 0,
    innings: [inn1, inn2],
    playingXI1: toSafeArray<string>(match.playingXI1),
    playingXI2: toSafeArray<string>(match.playingXI2),
    undoStack: toSafeArray<CricketMatch['undoStack'][number]>(match.undoStack),
  };
}

export function getMatchLineupRichness(match: CricketMatch | null | undefined): number {
  if (!match) return 0;
  let score = match.tossWinnerId ? 1 : 0;
  for (const inn of Array.isArray(match.innings) ? match.innings : []) {
    if (!inn) continue;
    if (inn.strikerId) score += 2;
    if (inn.nonStrikerId) score += 2;
    if (inn.bowlerId) score += 2;
    if (Array.isArray(inn.battingOrder)) {
      score += Math.min(11, inn.battingOrder.length);
    }
  }
  return score;
}

/**
 * Preserves already-selected striker, non-striker, bowler, and battingOrder entries
 * when merging two snapshots of the same match at the same innings/ball progress.
 * Never overwrites a non-empty slot, never refills a slot flagged as pending change
 * (wicket/over completion), and never touches a completed innings.
 */
export function mergeMatchLineupIfMissing(
  primary: CricketMatch,
  secondary: CricketMatch | null | undefined
): { match: CricketMatch; changed: boolean } {
  if (!secondary || primary.id !== secondary.id) {
    return { match: primary, changed: false };
  }
  const safePrimary = ensureMatchInningsIntegrity(primary);
  const safeSecondary = ensureMatchInningsIntegrity(secondary);
  let changed = false;

  const nextInnings = safePrimary.innings.map((pInn, idx) => {
    const sInn = safeSecondary.innings[idx];
    if (!sInn || pInn.completed) return pInn;
    if (pInn.balls.length !== sInn.balls.length) return pInn;
    if (
      pInn.battingTeamId &&
      sInn.battingTeamId &&
      pInn.battingTeamId !== sInn.battingTeamId
    ) {
      return pInn;
    }

    let innChanged = false;
    let strikerId = pInn.strikerId;
    let nonStrikerId = pInn.nonStrikerId;
    let bowlerId = pInn.bowlerId;

    const fowIds = new Set(
      (Array.isArray(pInn.fallOfWickets) ? pInn.fallOfWickets : [])
        .map((f) => f.playerId)
        .filter(Boolean)
    );
    const prevOverBowler = pInn.previousOverBowlerId || '';
    const blockPrevBowler =
      Boolean(pInn.pendingBowlerChange) ||
      (pInn.legalBalls > 0 && pInn.legalBalls % 6 === 0);

    if (
      !strikerId &&
      sInn.strikerId &&
      !pInn.pendingNewBatter &&
      !fowIds.has(sInn.strikerId) &&
      sInn.strikerId !== nonStrikerId
    ) {
      strikerId = sInn.strikerId;
      innChanged = true;
    }
    if (
      !nonStrikerId &&
      sInn.nonStrikerId &&
      !pInn.pendingNewBatter &&
      !fowIds.has(sInn.nonStrikerId) &&
      sInn.nonStrikerId !== strikerId
    ) {
      nonStrikerId = sInn.nonStrikerId;
      innChanged = true;
    }
    if (
      !bowlerId &&
      sInn.bowlerId &&
      !pInn.pendingBowlerChange &&
      !(blockPrevBowler && prevOverBowler && sInn.bowlerId === prevOverBowler)
    ) {
      bowlerId = sInn.bowlerId;
      innChanged = true;
    }

    let battingOrder = pInn.battingOrder;
    if (Array.isArray(sInn.battingOrder) && sInn.battingOrder.length > 0) {
      const seen = new Set(pInn.battingOrder);
      const extras = sInn.battingOrder.filter((id) => id && !seen.has(id));
      if (extras.length > 0) {
        battingOrder = [...pInn.battingOrder, ...extras];
        innChanged = true;
      }
    }

    if (!innChanged) return pInn;
    changed = true;
    return {
      ...pInn,
      strikerId,
      nonStrikerId,
      bowlerId,
      battingOrder,
    };
  }) as CricketMatch['innings'];

  if (!changed) {
    return { match: primary, changed: false };
  }
  return {
    match: {
      ...safePrimary,
      innings: nextInnings,
    },
    changed: true,
  };
}

export function isMatchEffectivelyCompleted(match: CricketMatch): boolean {
  if (!match) return false;
  if (match.status === 'completed' || Boolean(match.matchCompletedConfirmed)) {
    return true;
  }
  const inn1 = match.innings?.[0];
  const inn2 = match.innings?.[1];
  const inn1Balls = Array.isArray(inn1?.balls) ? inn1.balls : [];
  const inn2Balls = Array.isArray(inn2?.balls) ? inn2.balls : [];
  if (inn2?.completed) return true;
  if (hasFinalMatchResultText(match.resultText)) return true;

  if (inn1 && inn2) {
    const firstInningsPlayed =
      Boolean(inn1.completed) ||
      inn1Balls.length > 0 ||
      inn1.runs > 0 ||
      inn2.target !== null;
    const secondInningsStarted =
      match.currentInningsIndex === 1 ||
      inn2Balls.length > 0 ||
      inn2.runs > 0 ||
      inn2.wickets > 0 ||
      inn2.legalBalls > 0;
    if (firstInningsPlayed && secondInningsStarted) {
      const target =
        typeof inn2.target === 'number' && inn2.target > 0
          ? inn2.target
          : inn1.runs + 1;
      const maxBalls = Math.max(1, inn2.maxOvers || match.oversPerInnings || 1) * 6;
      if (inn2.runs >= target || inn2.legalBalls >= maxBalls || inn2.wickets >= 10) {
        return true;
      }
    }
  }
  return false;
}

export function computeFinalMatchResultText(
  match: CricketMatch,
  teams: Team[]
): string {
  if (hasFinalMatchResultText(match.resultText)) {
    return match.resultText.trim();
  }
  const inn1 = match.innings?.[0];
  const inn2 = match.innings?.[1];
  if (!inn1 || !inn2) return 'Match Completed';

  const inn1Balls = Array.isArray(inn1.balls) ? inn1.balls : [];
  const inn2Balls = Array.isArray(inn2.balls) ? inn2.balls : [];

  const inn1Team =
    teams.find((t) => t.id === inn1.battingTeamId)?.name ||
    teams.find((t) => t.id === match.team1Id)?.name ||
    'Team 1';
  const inn2Team =
    teams.find((t) => t.id === inn2.battingTeamId)?.name ||
    teams.find((t) => t.id === match.team2Id)?.name ||
    'Team 2';

  const hasAnyScore =
    inn1.runs > 0 ||
    inn2.runs > 0 ||
    inn1Balls.length > 0 ||
    inn2Balls.length > 0 ||
    inn1.legalBalls > 0 ||
    inn2.legalBalls > 0;

  if (!hasAnyScore) {
    return 'Match Completed';
  }

  const target =
    typeof inn2.target === 'number' && inn2.target > 0 ? inn2.target : inn1.runs + 1;
  if (inn2.runs >= target) {
    const wktsLeft = Math.max(1, 10 - inn2.wickets);
    return `${inn2Team} won by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`;
  }
  const diff = inn1.runs - inn2.runs;
  if (diff > 0) {
    return `${inn1Team} won by ${diff} ${diff === 1 ? 'run' : 'runs'}`;
  }
  if (diff === 0) {
    return 'Match Tied';
  }
  const wktsLeft = Math.max(1, 10 - inn2.wickets);
  return `${inn2Team} won by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`;
}

export function reconcileMatchCompletion(
  match: CricketMatch,
  teams: Team[],
  options?: { forceComplete?: boolean; useNowForEndsAt?: boolean }
): CricketMatch {
  const shouldBeCompleted =
    Boolean(options?.forceComplete) || isMatchEffectivelyCompleted(match);
  if (!shouldBeCompleted) return match;

  const nextResultText = computeFinalMatchResultText(match, teams);
  const nextEndsAt = deriveMatchEndTime(match, Boolean(options?.useNowForEndsAt));
  const inn1 = match.innings?.[0];
  const inn2 = match.innings?.[1];

  const needsUpdate =
    match.status !== 'completed' ||
    !inn2?.completed ||
    match.resultText !== nextResultText ||
    (nextEndsAt && match.endsAt !== nextEndsAt) ||
    Boolean(inn2?.pendingBowlerChange) ||
    Boolean(inn2?.pendingNewBatter);

  if (!needsUpdate) return match;

  const nextInnings: [InningsState, InningsState] = [
    {
      ...inn1,
      completed: true,
      pendingBowlerChange: false,
      pendingNewBatter: false,
      pendingBatterSlot: undefined,
    },
    {
      ...inn2,
      completed: true,
      pendingBowlerChange: false,
      pendingNewBatter: false,
      pendingBatterSlot: undefined,
    },
  ];

  return {
    ...match,
    status: 'completed',
    endsAt: nextEndsAt || match.endsAt,
    resultText: nextResultText,
    innings: nextInnings,
  };
}

export const TOURNAMENT_EXPIRED_MESSAGE =
  'This tournament has expired. Expired tournaments cannot be activated, edited, or used for scoring.';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function isValidIsoDateStr(value?: string | null): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

/** Local calendar date YYYY-MM-DD (avoids UTC midnight timezone shift in IST). */
export function getTodayLocalDateStr(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Expand inclusive local calendar dates between startDate and endDate (YYYY-MM-DD). */
export function expandDateRange(
  startDate: string,
  endDate: string,
  maxDays = 60
): string[] {
  const safeStart = toSafeYmdString(startDate, '');
  const safeEnd = toSafeYmdString(endDate, '');
  if (!isValidIsoDateStr(safeStart)) {
    return isValidIsoDateStr(safeEnd) ? [safeEnd] : [];
  }
  const effectiveEnd = isValidIsoDateStr(safeEnd) ? safeEnd : safeStart;
  const [sy, sm, sd] = safeStart.split('-').map(Number);
  const [ey, em, ed] = effectiveEnd.split('-').map(Number);
  const startDt = new Date(sy, sm - 1, sd);
  const endDt = new Date(ey, em - 1, ed);
  if (endDt < startDt) return [safeStart];

  const out: string[] = [];
  const cursor = new Date(sy, sm - 1, sd);
  let count = 0;
  while (cursor <= endDt && count < maxDays) {
    out.push(getTodayLocalDateStr(cursor));
    cursor.setDate(cursor.getDate() + 1);
    count += 1;
  }
  const endStr = getTodayLocalDateStr(endDt);
  if (out[out.length - 1] !== endStr) {
    out.push(endStr);
  }
  return out;
}

export function normalizeTournamentDates(dates: unknown[]): string[] {
  if (!Array.isArray(dates)) return [];
  const unique = Array.from(
    new Set(dates.map((d) => toSafeYmdString(d, '').trim()).filter(isValidIsoDateStr))
  );
  unique.sort();
  return unique;
}

export function getTournamentDatesList(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate'> | null
): string[] {
  if (!tournament) return [];
  if (Array.isArray(tournament.tournamentDates) && tournament.tournamentDates.length > 0) {
    const normalized = normalizeTournamentDates(tournament.tournamentDates);
    if (normalized.length > 0) return normalized;
  }
  return expandDateRange(tournament.startDate, tournament.endDate);
}

export function getTournamentExpiryDate(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate'> | null
): string | null {
  if (!tournament) return null;
  const dates = getTournamentDatesList(tournament);
  if (dates.length > 0) {
    return dates[dates.length - 1];
  }
  if (isValidIsoDateStr(tournament.endDate)) return tournament.endDate;
  if (isValidIsoDateStr(tournament.startDate)) return tournament.startDate;
  return null;
}

export function getTournamentExpiresAtMs(
  tournament?: Pick<Tournament, 'expiresAt'> | null
): number | null {
  if (!tournament?.expiresAt) return null;
  const parsed = Date.parse(String(tournament.expiresAt));
  return Number.isFinite(parsed) ? parsed : null;
}

export function isTournamentExpired(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate' | 'status' | 'expiresAt'> | null,
  now: Date = new Date()
): boolean {
  if (!tournament) return false;
  // 1. Explicitly superseded when a newer tournament was created or marked expired
  if (tournament.status === 'expired') return true;
  // 2. Exact timestamp expiry for paid/renewed tournaments (exact N days × 24h)
  const expiresAtMs = getTournamentExpiresAtMs(tournament);
  if (expiresAtMs !== null) {
    return now.getTime() >= expiresAtMs;
  }
  // 3. Fallback date-based expiry for legacy tournaments without an explicit expiresAt timestamp
  const expiryYmd = getTournamentExpiryDate(tournament);
  if (!expiryYmd || !isValidIsoDateStr(expiryYmd)) return false;
  const todayYmd = getTodayLocalDateStr(now);
  return todayYmd > expiryYmd;
}

function getTournamentSortTimestamp(t?: Pick<Tournament, 'id' | 'createdAt'> | null): number {
  if (!t) return 0;
  if (t.createdAt) {
    const parsed = Date.parse(String(t.createdAt));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const idMatch = /^tour_(\d{10,})/.exec(String(t.id || ''));
  if (idMatch) {
    const num = Number(idMatch[1]);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

/**
 * Returns the single currently active (non-expired) tournament.
 * A tournament expires ONLY when a newer tournament is created OR after its selected
 * calendar date(s) pass. Never auto-activates an older tournament if the current one expired.
 */
export function getActiveTournament(
  tournaments: Tournament[],
  activeTournamentId?: string | null,
  now: Date = new Date()
): Tournament | undefined {
  if (!Array.isArray(tournaments) || tournaments.length === 0) return undefined;

  if (activeTournamentId) {
    const exact = tournaments.find((t) => t.id === activeTournamentId);
    if (exact) {
      if (!isTournamentExpired(exact, now)) {
        return exact;
      }
      // If the active tournament expired (e.g., its selected date passed), NEVER fall back
      // to an older tournament — only switch if a strictly NEWER non-expired tournament exists.
      const exactTs = getTournamentSortTimestamp(exact);
      const strictlyNewer = tournaments
        .filter((t) => !isTournamentExpired(t, now) && getTournamentSortTimestamp(t) > exactTs)
        .sort((a, b) => getTournamentSortTimestamp(b) - getTournamentSortTimestamp(a))[0];
      return strictlyNewer;
    }
  }

  const nonExpired = tournaments.filter((t) => !isTournamentExpired(t, now));
  if (nonExpired.length === 0) return undefined;

  const flagged = nonExpired
    .filter((t) => Boolean(t.isActive))
    .sort((a, b) => getTournamentSortTimestamp(b) - getTournamentSortTimestamp(a));
  if (flagged.length > 0) return flagged[0];

  return [...nonExpired].sort(
    (a, b) => getTournamentSortTimestamp(b) - getTournamentSortTimestamp(a)
  )[0];
}

export function isTournamentSupersededOrExpired(
  tournament?: Pick<Tournament, 'id' | 'status' | 'isActive' | 'tournamentDates' | 'startDate' | 'endDate' | 'expiresAt'> | null,
  activeTournamentId?: string | null,
  now: Date = new Date()
): boolean {
  if (!tournament) return true;
  if (isTournamentExpired(tournament, now)) return true;
  if (activeTournamentId && tournament.id !== activeTournamentId) return true;
  return false;
}

export interface TournamentCountdownInfo {
  hasExpiry: boolean;
  isExpired: boolean;
  remainingMs: number;
  label: string;
  shortLabel: string;
  urgency: 'none' | 'active' | 'warning' | 'critical' | 'expired';
}

export function formatTournamentCountdown(
  _tournament?: Pick<Tournament, 'status' | 'expiresAt' | 'validDays'> | null,
  _nowMs: number = Date.now()
): TournamentCountdownInfo {
  return {
    hasExpiry: false,
    isExpired: false,
    remainingMs: 0,
    label: '',
    shortLabel: '',
    urgency: 'none',
  };
}

export function formatCountdownFromExpiresAt(
  _expiresAtIso?: string | null,
  _nowMs: number = Date.now()
): TournamentCountdownInfo {
  return {
    hasExpiry: false,
    isExpired: false,
    remainingMs: 0,
    label: '',
    shortLabel: '',
    urgency: 'none',
  };
}

export function getTournamentStartDate(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate'> | null
): string | null {
  if (!tournament) return null;
  const dates = getTournamentDatesList(tournament);
  if (dates.length > 0) {
    return dates[0];
  }
  if (isValidIsoDateStr(tournament.startDate)) return tournament.startDate;
  if (isValidIsoDateStr(tournament.endDate)) return tournament.endDate;
  return null;
}

export function isTournamentUpcoming(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate' | 'status' | 'expiresAt'> | null,
  now: Date = new Date()
): boolean {
  if (!tournament || isTournamentExpired(tournament, now)) return false;
  const dates = getTournamentDatesList(tournament);
  if (dates.length === 0) return false;
  return dates[0] > getTodayLocalDateStr(now);
}

export function isTournamentPending(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate' | 'status' | 'expiresAt'> | null,
  now: Date = new Date()
): boolean {
  return isTournamentUpcoming(tournament, now);
}

export function getTournamentLifecycleStatus(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate' | 'status' | 'expiresAt'> | null,
  now: Date = new Date()
): 'pending' | 'active' | 'expired' {
  if (!tournament || isTournamentExpired(tournament, now)) return 'expired';
  if (isTournamentUpcoming(tournament, now)) return 'pending';
  return 'active';
}

export function getTournamentRemainingDays(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate' | 'status' | 'expiresAt'> | null,
  now: Date = new Date()
): number {
  if (!tournament || isTournamentExpired(tournament, now)) return -1;
  const expiresAtMs = getTournamentExpiresAtMs(tournament);
  if (expiresAtMs !== null) {
    return Math.max(0, Math.ceil((expiresAtMs - now.getTime()) / 86_400_000));
  }
  const expiryDate = getTournamentExpiryDate(tournament);
  if (!expiryDate) return 0;
  const todayStr = getTodayLocalDateStr(now);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ey, em, ed] = expiryDate.split('-').map(Number);
  const todayMs = new Date(ty, tm - 1, td).getTime();
  const expiryMs = new Date(ey, em - 1, ed).getTime();
  return Math.max(0, Math.round((expiryMs - todayMs) / 86_400_000));
}

export function formatSingleDateHuman(isoDate: unknown): string {
  const safeYmd = toSafeYmdString(isoDate, '');
  if (!isValidIsoDateStr(safeYmd)) return toSafeText(isoDate, '—');
  const [y, m, d] = safeYmd.split('-').map(Number);
  return `${d} ${SHORT_MONTHS[m - 1]} ${y}`;
}

export function formatTournamentDatesDisplay(
  tournament?: Pick<Tournament, 'tournamentDates' | 'startDate' | 'endDate'> | null
): string {
  const dates = getTournamentDatesList(tournament);
  if (dates.length === 0) return '—';
  if (dates.length <= 8) {
    return dates.map(formatSingleDateHuman).join(', ');
  }
  const head = dates.slice(0, 3).map(formatSingleDateHuman).join(', ');
  const tail = dates.slice(-2).map(formatSingleDateHuman).join(', ');
  return `${head}, … , ${tail} (${dates.length} days)`;
}

export function isMatchTournamentExpired(
  match: Pick<CricketMatch, 'tournamentId'> | null | undefined,
  tournaments: Tournament[],
  now: Date = new Date()
): boolean {
  if (!match?.tournamentId) return false;
  const tour = tournaments.find((t) => t.id === match.tournamentId);
  return isTournamentExpired(tour, now);
}


export interface ScoreboardBarStyle {
  number: number;
  outerBorder: string;
  outerGlow: string;
  leftBadgeBg: string;
  leftBadgeText: string;
  batterPanelBg: string;
  batterPanelText: string;
  scorePillBg: string;
  scorePillText: string;
  scorePillBorder: string;
  scoreBottomBg?: string;
  scoreBottomText?: string;
  bowlerPanelBg: string;
  bowlerPanelText: string;
  rightBadgeBg: string;
  rightBadgeText: string;
  ballMode?: 'outline' | 'colored' | 'solid-white' | 'cric-astra';
  sunburstRight?: boolean;
  isWidescreen?: boolean;
  isTataIpl2022?: boolean;
  isWorldCup?: boolean;
  isLightningPro?: boolean;
  isStarNavyOrange?: boolean;
  isCarbonRedPro?: boolean;
  isRoyalHexPro?: boolean;
  isIsplPro?: boolean;
  isStarPulsePro?: boolean;
}

export interface BroadcastThemeConfig {
  id: OverlayThemeId;
  name: string;
  subtitle: string;
  primary: string;
  secondary: string;
  accent: string;
  surface: string;
  textOnPrimary: string;
  category?: 'pro-scoreboard' | 'classic';
  barStyle?: ScoreboardBarStyle;
}

const ALL_BROADCAST_THEMES: BroadcastThemeConfig[] = [
  // ================= LEGACY: 2021-2022 TATA IPL ANIMATED PATTI =================
  {
    id: 'tata-ipl-2022',
    name: 'TATA IPL 2022',
    subtitle: 'Crimson · Royal Navy · Gold Live Broadcast Scoreboard',
    primary: '#6B0208',
    secondary: '#D4080F',
    accent: '#FFE600',
    surface: '#1A030D',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 0,
      outerBorder: '#FFE600',
      outerGlow: 'rgba(239, 26, 26, 0.55)',
      leftBadgeBg: 'linear-gradient(180deg, #8F0812, #070B28)',
      leftBadgeText: '#FFFFFF',
      batterPanelBg: 'linear-gradient(180deg, #1B0518, #070B28)',
      batterPanelText: '#FFFFFF',
      scorePillBg: 'linear-gradient(180deg, #FFF04D 0%, #FFE600 52%, #F5B800 100%)',
      scorePillText: '#070B28',
      scorePillBorder: '#FFE600',
      bowlerPanelBg: 'linear-gradient(90deg, #EF1A1A 0%, #C4070D 54%, #6B0208 100%)',
      bowlerPanelText: '#FFFFFF',
      rightBadgeBg: 'linear-gradient(180deg, #8F0812, #070B28)',
      rightBadgeText: '#FFE600',
      ballMode: 'colored',
      isWidescreen: true,
      isTataIpl2022: true,
    },
  },
  // ================= WORLD CUP METALLIC SILVER & ROYAL BLUE PATTI =================
  {
    id: 'worldcup',
    name: 'WorldCup',
    subtitle: 'Classic Broadcast Metallic Silver · Royal Blue · World Cup Live Scoreboard',
    primary: '#0035A0',
    secondary: '#B91C1C',
    accent: '#FACC15',
    surface: '#0B1221',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 1,
      outerBorder: '#E5E7EB',
      outerGlow: 'rgba(0, 53, 160, 0.45)',
      leftBadgeBg: 'linear-gradient(180deg, #FFFFFF, #CBD5E1)',
      leftBadgeText: '#09090B',
      batterPanelBg: 'linear-gradient(180deg, #0046C7, #001A5C)',
      batterPanelText: '#FFFFFF',
      scorePillBg: 'linear-gradient(180deg, #F8FAFC, #CBD5E1)',
      scorePillText: '#09090B',
      scorePillBorder: '#FFFFFF',
      bowlerPanelBg: 'linear-gradient(180deg, #F8FAFC, #CBD5E1)',
      bowlerPanelText: '#09090B',
      rightBadgeBg: 'linear-gradient(180deg, #FFFFFF, #CBD5E1)',
      rightBadgeText: '#09090B',
      ballMode: 'outline',
      isWidescreen: true,
      isWorldCup: true,
    },
  },
  // ================= LIGHTNING PREMIER ELECTRIC BLUE & MAGENTA PATTI =================
  {
    id: 'lightning-pro',
    name: 'Lightning Premier Theme',
    subtitle: 'Electric Royal Blue · Hot Magenta Score Pill · Golden Lightning Broadcast Scoreboard',
    primary: '#002882',
    secondary: '#CC0A7B',
    accent: '#FACC15',
    surface: '#08123D',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 2,
      outerBorder: '#D946EF',
      outerGlow: 'rgba(217, 70, 239, 0.5)',
      leftBadgeBg: 'linear-gradient(180deg, #FFFFFF, #DCE4F0)',
      leftBadgeText: '#09154A',
      batterPanelBg: 'linear-gradient(180deg, #0044C7, #001040)',
      batterPanelText: '#FFFFFF',
      scorePillBg: 'linear-gradient(180deg, #F61A9A, #8E0456)',
      scorePillText: '#FFFFFF',
      scorePillBorder: '#E879F9',
      bowlerPanelBg: 'linear-gradient(180deg, #0044C7, #001040)',
      bowlerPanelText: '#FFFFFF',
      rightBadgeBg: 'linear-gradient(180deg, #FFFFFF, #DCE4F0)',
      rightBadgeText: '#09154A',
      ballMode: 'colored',
      isWidescreen: true,
      isLightningPro: true,
    },
  },
  // ================= STAR EVENT LIVE NAVY & ORANGE BROADCAST PATTI =================
  {
    id: 'star-navy-orange',
    name: 'Star Event Live Pro',
    subtitle: 'Deep Royal Navy · Crisp Orange Score Pill · 3D Team Flip & Chase Broadcast Scoreboard',
    primary: '#0B3575',
    secondary: '#F58220',
    accent: '#FFFFFF',
    surface: '#062049',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 3,
      outerBorder: '#F58220',
      outerGlow: 'rgba(245, 130, 32, 0.45)',
      leftBadgeBg: 'linear-gradient(180deg, #0B3575, #062049)',
      leftBadgeText: '#FFFFFF',
      batterPanelBg: 'linear-gradient(180deg, #0B3575, #062049)',
      batterPanelText: '#FFFFFF',
      scorePillBg: '#F2F4F8',
      scorePillText: '#082654',
      scorePillBorder: '#FFFFFF',
      bowlerPanelBg: 'linear-gradient(180deg, #0B3575, #062049)',
      bowlerPanelText: '#FFFFFF',
      rightBadgeBg: 'linear-gradient(180deg, #0B3575, #062049)',
      rightBadgeText: '#FFFFFF',
      ballMode: 'colored',
      isWidescreen: true,
      isStarNavyOrange: true,
    },
  },
  // ================= CARBON BLACK & CRIMSON RED PRO BROADCAST PATTI =================
  {
    id: 'carbon-red-pro',
    name: 'Carbon Red Pro Theme',
    subtitle: 'Glossy Carbon Black · Metallic Silver Hub · Crimson Red Halftone Broadcast Scoreboard',
    primary: '#09090B',
    secondary: '#DC2626',
    accent: '#E4E4E7',
    surface: '#050507',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 4,
      outerBorder: '#DC2626',
      outerGlow: 'rgba(220, 38, 38, 0.45)',
      leftBadgeBg: 'linear-gradient(180deg, #18181B, #050505)',
      leftBadgeText: '#FFFFFF',
      batterPanelBg: 'linear-gradient(180deg, #18181B, #050505)',
      batterPanelText: '#FFFFFF',
      scorePillBg: 'linear-gradient(180deg, #FFFFFF, #A1A1AA)',
      scorePillText: '#09090B',
      scorePillBorder: '#FFFFFF',
      bowlerPanelBg: 'linear-gradient(180deg, #18181B, #050505)',
      bowlerPanelText: '#FFFFFF',
      rightBadgeBg: 'linear-gradient(180deg, #18181B, #050505)',
      rightBadgeText: '#FFFFFF',
      ballMode: 'solid-white',
      isWidescreen: true,
      isCarbonRedPro: true,
    },
  },
  // ================= ROYAL HEX PRO GLOSSY CHEVRON BLUE & YELLOW PATTI =================
  {
    id: 'royal-hex-pro',
    name: 'Royal Hex Pro',
    subtitle: 'Glossy Hexagonal Wings · Blue & Yellow Default · Dynamic Team Colors & Live Over Fade',
    primary: '#1652D1',
    secondary: '#F7C200',
    accent: '#FFFFFF',
    surface: '#0A1633',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 5,
      outerBorder: '#EAB308',
      outerGlow: 'rgba(234, 179, 8, 0.45)',
      leftBadgeBg: 'linear-gradient(180deg, #2563EB, #103A9E)',
      leftBadgeText: '#FFFFFF',
      batterPanelBg: 'linear-gradient(180deg, #1E4FBF, #0E2F82)',
      batterPanelText: '#FFFFFF',
      scorePillBg: 'linear-gradient(180deg, #F8FAFC, #CBD5E1)',
      scorePillText: '#0A0F1C',
      scorePillBorder: '#FDE047',
      bowlerPanelBg: 'linear-gradient(180deg, #FACC15, #CA8A04)',
      bowlerPanelText: '#0A0F1C',
      rightBadgeBg: 'linear-gradient(180deg, #FDE047, #CA8A04)',
      rightBadgeText: '#0A0F1C',
      ballMode: 'colored',
      isWidescreen: true,
      isRoyalHexPro: true,
    },
  },
  // ================= ISPL DARK CHARCOAL & METALLIC SILVER BROADCAST PATTI =================
  {
    id: 'ispl-pro',
    name: 'ISPL',
    subtitle: 'Coming Soon · Dark Charcoal Capsule, Metallic Silver Player Cards & 6-Ball Slot Strip',
    primary: '#3F4043',
    secondary: '#CBD5E1',
    accent: '#FFFFFF',
    surface: '#1F2023',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 6,
      outerBorder: '#FFFFFF',
      outerGlow: 'rgba(203, 213, 225, 0.35)',
      leftBadgeBg: 'linear-gradient(180deg, #27272A, #09090B)',
      leftBadgeText: '#FFFFFF',
      batterPanelBg: 'linear-gradient(180deg, #E7EBEF, #B2BAC4)',
      batterPanelText: '#0F172A',
      scorePillBg: '#3F4043',
      scorePillText: '#FFFFFF',
      scorePillBorder: '#FFFFFF',
      bowlerPanelBg: 'linear-gradient(180deg, #E7EBEF, #B2BAC4)',
      bowlerPanelText: '#0F172A',
      rightBadgeBg: 'linear-gradient(180deg, #27272A, #09090B)',
      rightBadgeText: '#FFFFFF',
      ballMode: 'colored',
      isWidescreen: true,
      isIsplPro: true,
    },
  },
  // ================= IPL 25 (ROYAL BLUE & GOLD · 1920x1080 TRANSPARENT) =================
  {
    id: 'star-pulse-pro',
    name: 'IPL 25',
    subtitle: 'IPL 25 · 1920x1080 Transparent · Royal Blue & Gold Strip · Dynamic Team Colors & Stretch 4/6 Animation',
    primary: '#1665DA',
    secondary: '#E8B92C',
    accent: '#CFC967',
    surface: '#000000',
    textOnPrimary: '#FFFFFF',
    category: 'pro-scoreboard',
    barStyle: {
      number: 7,
      outerBorder: '#E8B92C',
      outerGlow: 'rgba(22, 101, 218, 0.5)',
      leftBadgeBg: 'linear-gradient(135deg, #1665DA 0%, #0C3C80 100%)',
      leftBadgeText: '#FFFFFF',
      batterPanelBg: 'linear-gradient(180deg, #1665DA, #1257B6)',
      batterPanelText: '#FFFFFF',
      scorePillBg: 'linear-gradient(135deg, #CFC967 0%, #E8B92C 100%)',
      scorePillText: '#0A0A0A',
      scorePillBorder: '#1665DA',
      bowlerPanelBg: 'linear-gradient(180deg, #E8B92C, #D4A420)',
      bowlerPanelText: '#0A0A0A',
      rightBadgeBg: 'linear-gradient(135deg, #E8B92C 0%, #C8A631 100%)',
      rightBadgeText: '#0A0A0A',
      ballMode: 'colored',
      isWidescreen: true,
      isStarPulsePro: true,
    },
  },
];

export const BROADCAST_THEMES: BroadcastThemeConfig[] = [
  ALL_BROADCAST_THEMES.find((t) => t.id === 'carbon-red-pro')!,
  ALL_BROADCAST_THEMES.find((t) => t.id === 'lightning-pro')!,
  ALL_BROADCAST_THEMES.find((t) => t.id === 'ispl-pro')!,
  ALL_BROADCAST_THEMES.find((t) => t.id === 'star-pulse-pro')!,
];

export function getThemePalette(
  themeId: OverlayThemeId | string,
  custom?: { enabled: boolean; primary: string; secondary: string; accent: string }
): BroadcastThemeConfig {
  const base =
    ALL_BROADCAST_THEMES.find((t) => t.id === themeId) ??
    ALL_BROADCAST_THEMES.find((t) => t.id === 'lightning-pro') ??
    BROADCAST_THEMES[0];
  if (custom?.enabled) {
    return {
      ...base,
      primary: custom.primary || base.primary,
      secondary: custom.secondary || base.secondary,
      accent: custom.accent || base.accent,
      barStyle: undefined,
    };
  }
  return base;
}

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const overs = Math.floor(safe / 6);
  const balls = safe % 6;
  return `${overs}.${balls}`;
}

export function calcRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function calcStrikeRate(runs: number, balls: number): string {
  if (balls <= 0) return '0.00';
  return ((runs / balls) * 100).toFixed(1);
}

export function getBallPillLabel(ball: BallEvent): string {
  if (ball.isWicket) {
    return ball.totalRuns > 0 ? `W+${ball.totalRuns}` : 'W';
  }
  if (ball.extraType === 'WD') {
    return ball.extraRuns > 1 ? `WD+${ball.extraRuns - 1}` : 'WD';
  }
  if (ball.extraType === 'NB') {
    const bat = ball.runsOffBat;
    return bat > 0 ? `NB+${bat}` : 'NB';
  }
  if (ball.extraType === 'LB') {
    return `LB${ball.extraRuns}`;
  }
  if (ball.extraType === 'BYE') {
    return `B${ball.extraRuns}`;
  }
  if (ball.extraType === 'PENALTY') {
    return `P+${ball.extraRuns}`;
  }
  if (ball.isDcl) {
    return `${ball.runsOffBat}D`;
  }
  return String(ball.runsOffBat);
}

export interface BattingRowStats {
  playerId: string;
  playerName: string;
  battingPosition: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  sr: string;
  isOut: boolean;
  dismissalText: string;
  isStriker: boolean;
  isNonStriker: boolean;
}

export interface BowlingRowStats {
  playerId: string;
  playerName: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: string;
  isCurrentBowler: boolean;
}

export function computeBattingCard(
  innings: InningsState,
  battingTeam: Team | undefined
): BattingRowStats[] {
  const playerMap = new Map<string, string>();
  const safePlayers = Array.isArray(battingTeam?.players) ? battingTeam.players : [];
  safePlayers.forEach((p) => {
    if (p?.id) playerMap.set(p.id, p.name);
  });

  const safeBattingOrder = Array.isArray(innings?.battingOrder) ? innings.battingOrder : [];
  const safeBalls = Array.isArray(innings?.balls) ? innings.balls : [];

  const order: string[] = [];
  const pushUnique = (id: string) => {
    if (id && !order.includes(id)) order.push(id);
  };

  safeBattingOrder.forEach(pushUnique);
  safeBalls.forEach((b) => {
    if (!b) return;
    pushUnique(b.strikerId);
    pushUnique(b.nonStrikerId);
  });
  pushUnique(innings?.strikerId || '');
  pushUnique(innings?.nonStrikerId || '');

  const statsMap = new Map<
    string,
    {
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      isOut: boolean;
      dismissalText: string;
    }
  >();

  order.forEach((id) =>
    statsMap.set(id, {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: 'not out',
    })
  );

  for (const b of safeBalls) {
    if (!b) continue;
    const rec = statsMap.get(b.strikerId);
    if (rec) {
      if (b.extraType !== 'WD' && b.extraType !== 'PENALTY') {
        rec.balls += 1;
      }
      rec.runs += b.runsOffBat;
      if (b.isBoundary4) rec.fours += 1;
      if (b.isBoundary6) rec.sixes += 1;
    }
    if (b.isWicket) {
      const outId = b.dismissedPlayerId || b.strikerId;
      const outRec = statsMap.get(outId);
      if (outRec) {
        if (b.wicketType === 'Retired Hurt') {
          outRec.isOut = false;
          outRec.dismissalText = 'retired hurt';
        } else {
          outRec.isOut = true;
          const wt = b.wicketType || 'Out';
          outRec.dismissalText = b.fielderName ? `${wt} (${b.fielderName})` : wt;
        }
      }
    }
  }

  return order.map((id, idx) => {
    const s = statsMap.get(id)!;
    const off = innings.battingStatOffsets?.[id];
    const runs = Math.max(0, s.runs + (off?.runs ?? 0));
    const balls = Math.max(0, s.balls + (off?.balls ?? 0));
    const fours = Math.max(0, s.fours + (off?.fours ?? 0));
    const sixes = Math.max(0, s.sixes + (off?.sixes ?? 0));
    return {
      playerId: id,
      playerName: playerMap.get(id) || 'Batter',
      battingPosition: idx + 1,
      runs,
      balls,
      fours,
      sixes,
      sr: calcStrikeRate(runs, balls),
      isOut: s.isOut,
      dismissalText: s.dismissalText,
      isStriker: id === innings.strikerId && !s.isOut,
      isNonStriker: id === innings.nonStrikerId && !s.isOut,
    };
  });
}

export function computeBowlingCard(
  innings: InningsState,
  bowlingTeam: Team | undefined
): BowlingRowStats[] {
  const playerMap = new Map<string, string>();
  const safePlayers = Array.isArray(bowlingTeam?.players) ? bowlingTeam.players : [];
  safePlayers.forEach((p) => {
    if (p?.id) playerMap.set(p.id, p.name);
  });

  const safeBalls = Array.isArray(innings?.balls) ? innings.balls : [];

  const order: string[] = [];
  const pushUnique = (id: string) => {
    if (id && !order.includes(id)) order.push(id);
  };
  safeBalls.forEach((b) => {
    if (b) pushUnique(b.bowlerId);
  });
  pushUnique(innings?.bowlerId || '');

  const statsMap = new Map<
    string,
    {
      legalBalls: number;
      runs: number;
      wickets: number;
      wides: number;
      noBalls: number;
      overRuns: Map<number, { legal: number; conceded: number }>;
    }
  >();

  order.forEach((id) =>
    statsMap.set(id, {
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      overRuns: new Map(),
    })
  );

  for (const b of safeBalls) {
    if (!b) continue;
    const rec = statsMap.get(b.bowlerId);
    if (!rec) continue;
    if (b.isLegal) rec.legalBalls += 1;

    let bowlerRuns = 0;
    if (b.extraType === 'WD') {
      bowlerRuns = b.extraRuns;
      rec.wides += 1;
    } else if (b.extraType === 'NB') {
      bowlerRuns = b.runsOffBat + b.extraRuns;
      rec.noBalls += 1;
    } else if (b.extraType === 'none') {
      bowlerRuns = b.runsOffBat;
    }
    rec.runs += bowlerRuns;

    if (
      b.isWicket &&
      b.wicketType !== 'Run Out' &&
      b.wicketType !== 'Retired Hurt' &&
      b.wicketType !== 'Retired Out' &&
      b.wicketType !== 'Time Out' &&
      b.wicketType !== 'Obstructing the Field' &&
      b.wicketType !== 'Mankad Runout'
    ) {
      rec.wickets += 1;
    }

    const ovEntry = rec.overRuns.get(b.over) ?? { legal: 0, conceded: 0 };
    if (b.isLegal) ovEntry.legal += 1;
    ovEntry.conceded += bowlerRuns;
    rec.overRuns.set(b.over, ovEntry);
  }

  return order.map((id) => {
    const s = statsMap.get(id)!;
    let maidensBase = 0;
    s.overRuns.forEach((ov) => {
      if (ov.legal === 6 && ov.conceded === 0) maidensBase += 1;
    });
    const off = innings.bowlingStatOffsets?.[id];
    const legalBalls = Math.max(0, s.legalBalls + (off?.legalBalls ?? 0));
    const maidens = Math.max(0, maidensBase + (off?.maidens ?? 0));
    const runs = Math.max(0, s.runs + (off?.runs ?? 0));
    const wickets = Math.max(0, s.wickets + (off?.wickets ?? 0));
    return {
      playerId: id,
      playerName: playerMap.get(id) || 'Bowler',
      legalBalls,
      overs: formatOvers(legalBalls),
      maidens,
      runs,
      wickets,
      wides: s.wides,
      noBalls: s.noBalls,
      economy: calcRunRate(runs, legalBalls),
      isCurrentBowler: id === innings.bowlerId,
    };
  });
}

export function computeOversBreakdown(innings: InningsState): Array<{
  overNumber: number;
  bowlerId: string;
  balls: BallEvent[];
  runsInOver: number;
  wicketsInOver: number;
  extrasInOver: number;
  cumulativeRuns: number;
  cumulativeWickets: number;
}> {
  const byOver = new Map<number, BallEvent[]>();
  const safeBalls = Array.isArray(innings?.balls) ? innings.balls : [];
  for (const b of safeBalls) {
    if (!b) continue;
    const list = byOver.get(b.over) ?? [];
    list.push(b);
    byOver.set(b.over, list);
  }

  const sortedKeys = Array.from(byOver.keys()).sort((a, b) => a - b);
  let cumRuns = 0;
  let cumWkts = 0;

  return sortedKeys.map((ov) => {
    const balls = byOver.get(ov) ?? [];
    const runsInOver = balls.reduce((acc, b) => acc + b.totalRuns, 0);
    const wicketsInOver = balls.filter((b) => b.isWicket && b.wicketType !== 'Retired Hurt').length;
    const extrasInOver = balls.reduce((acc, b) => acc + b.extraRuns, 0);
    cumRuns += runsInOver;
    cumWkts += wicketsInOver;
    return {
      overNumber: ov + 1,
      bowlerId: balls[0]?.bowlerId || innings.bowlerId,
      balls,
      runsInOver,
      wicketsInOver,
      extrasInOver,
      cumulativeRuns: cumRuns,
      cumulativeWickets: cumWkts,
    };
  });
}

export function computePartnershipsList(
  innings: InningsState,
  battingTeam: Team | undefined
): Array<{
  wicketNumber: number;
  batter1Name: string;
  batter2Name: string;
  runs: number;
  balls: number;
  isActive: boolean;
}> {
  const playerMap = new Map<string, string>();
  const safePlayers = Array.isArray(battingTeam?.players) ? battingTeam.players : [];
  safePlayers.forEach((p) => {
    if (p?.id) playerMap.set(p.id, p.name);
  });
  const safeOrder = Array.isArray(innings?.battingOrder) ? innings.battingOrder : [];
  const safeBalls = Array.isArray(innings?.balls) ? innings.balls : [];

  const list: Array<{
    wicketNumber: number;
    batter1Name: string;
    batter2Name: string;
    runs: number;
    balls: number;
    isActive: boolean;
  }> = [];

  let wicketIdx = 1;
  let runs = 0;
  let balls = 0;
  let pairA = safeOrder[0] || innings?.strikerId || '';
  let pairB = safeOrder[1] || innings?.nonStrikerId || '';

  for (const b of safeBalls) {
    if (!b) continue;
    if (!pairA) pairA = b.strikerId;
    if (!pairB) pairB = b.nonStrikerId;
    runs += b.totalRuns;
    if (b.isLegal) balls += 1;

    if (b.isWicket && b.wicketType !== 'Retired Hurt') {
      list.push({
        wicketNumber: wicketIdx,
        batter1Name: playerMap.get(b.strikerId) || 'Batter 1',
        batter2Name: playerMap.get(b.nonStrikerId) || 'Batter 2',
        runs,
        balls,
        isActive: false,
      });
      wicketIdx += 1;
      runs = 0;
      balls = 0;
      pairA = '';
      pairB = '';
    }
  }

  if (safeBalls.length > 0 || (innings?.strikerId && innings?.nonStrikerId)) {
    list.push({
      wicketNumber: wicketIdx,
      batter1Name: playerMap.get(innings.strikerId) || 'Striker',
      batter2Name: playerMap.get(innings.nonStrikerId) || 'Non-Striker',
      runs,
      balls,
      isActive: !innings.completed,
    });
  }

  return list;
}

export interface DeliveryInput {
  runsOffBat?: number;
  extraType?: ExtraType;
  extraRuns?: number;
  isBoundary4?: boolean;
  isBoundary6?: boolean;
  isDcl?: boolean;
  isWicket?: boolean;
  wicketType?: WicketType;
  dismissedPlayerId?: string;
  fielderName?: string;
  nextBatterId?: string;
}

export function applyDeliveryToMatch(
  match: CricketMatch,
  input: DeliveryInput,
  teams: Team[]
): CricketMatch {
  // Prevent invalid scoring after match/innings completion, while awaiting next bowler/batter, or before players are assigned
  const currentInnCheck = match.innings[match.currentInningsIndex];
  if (
    match.status === 'completed' ||
    currentInnCheck.completed ||
    currentInnCheck.pendingBowlerChange ||
    currentInnCheck.pendingNewBatter ||
    !currentInnCheck.strikerId ||
    !currentInnCheck.nonStrikerId ||
    !currentInnCheck.bowlerId
  ) {
    return match;
  }

  const snapshot = {
    currentInningsIndex: match.currentInningsIndex,
    innings: [
      structuredClone(match.innings[0]),
      structuredClone(match.innings[1]),
    ] as [InningsState, InningsState],
    status: match.status,
    resultText: match.resultText,
  };

  const nextMatch: CricketMatch = {
    ...match,
    status: 'live',
    innings: [
      structuredClone(match.innings[0]),
      structuredClone(match.innings[1]),
    ] as [InningsState, InningsState],
    undoStack: [...match.undoStack.slice(-14), snapshot],
  };

  const inn = nextMatch.innings[nextMatch.currentInningsIndex];
  const extraType: ExtraType = input.extraType ?? 'none';
  const runsOffBat = Math.max(0, Math.floor(input.runsOffBat ?? 0));
  const extraRuns = Math.max(0, Math.floor(input.extraRuns ?? 0));
  const isLegal = extraType !== 'WD' && extraType !== 'NB' && extraType !== 'PENALTY';
  const totalRuns = runsOffBat + extraRuns;
  const currentOver = Math.floor(inn.legalBalls / 6);
  const ballInOver = isLegal ? (inn.legalBalls % 6) + 1 : inn.legalBalls % 6;

  // Deterministic wagon wheel coordinates
  const angleSeed = ((Array.isArray(inn.balls) ? inn.balls.length : 0) * 67 + runsOffBat * 43 + 35) % 360;
  const distSeed =
    runsOffBat >= 6 ? 0.94 : runsOffBat === 4 ? 0.88 : runsOffBat > 0 ? 0.56 : 0.28;

  const isActualDismissal = Boolean(input.isWicket && input.wicketType !== 'Retired Hurt');

  const ballEvent: BallEvent = {
    id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    over: currentOver,
    ballInOver,
    isLegal,
    runsOffBat,
    extraType,
    extraRuns,
    totalRuns,
    isBoundary4:
      input.isBoundary4 !== undefined
        ? input.isBoundary4
        : runsOffBat === 4 && extraType === 'none',
    isBoundary6:
      input.isBoundary6 !== undefined
        ? input.isBoundary6
        : runsOffBat === 6 && extraType === 'none',
    isDcl: Boolean(input.isDcl),
    isWicket: Boolean(input.isWicket),
    wicketType: input.wicketType,
    dismissedPlayerId: input.isWicket ? input.dismissedPlayerId || inn.strikerId : undefined,
    fielderName: input.fielderName,
    strikerId: inn.strikerId,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.bowlerId,
    wagonAngle: angleSeed,
    wagonDistance: distSeed,
    timestamp: Date.now(),
  };

  if (inn.strikerId && !inn.battingOrder.includes(inn.strikerId)) {
    inn.battingOrder.push(inn.strikerId);
  }
  if (inn.nonStrikerId && !inn.battingOrder.includes(inn.nonStrikerId)) {
    inn.battingOrder.push(inn.nonStrikerId);
  }

  inn.balls.push(ballEvent);
  inn.runs += totalRuns;
  if (isLegal) inn.legalBalls += 1;

  if (extraType === 'WD') inn.extras.wd += extraRuns;
  if (extraType === 'NB') inn.extras.nb += extraRuns;
  if (extraType === 'LB') inn.extras.lb += extraRuns;
  if (extraType === 'BYE') inn.extras.bye += extraRuns;
  if (extraType === 'PENALTY') inn.extras.penalty += extraRuns;

  if (ballEvent.isWicket) {
    const battingTeam = teams.find((t) => t.id === inn.battingTeamId);
    const dismissedId = ballEvent.dismissedPlayerId || inn.strikerId;
    const dismissedPlayer = battingTeam?.players.find((p) => p.id === dismissedId);

    if (isActualDismissal) {
      inn.wickets = Math.min(10, inn.wickets + 1);
      inn.fallOfWickets.push({
        wicketNumber: inn.wickets,
        scoreAtFall: inn.runs,
        oversAtFall: formatOvers(inn.legalBalls),
        playerId: dismissedId,
        playerName: dismissedPlayer?.name || 'Batter',
        wicketType: ballEvent.wicketType || 'Bowled',
      });
    }

    // Do NOT auto-pick next batter silently; only assign if scorer explicitly chose a valid, not-out incoming batter
    const rawIncomingId = (input.nextBatterId || '').trim();
    const alreadyOutIds = new Set(
      toSafeArray<InningsState['fallOfWickets'][number]>(inn.fallOfWickets).map((f) => f.playerId)
    );
    const isValidIncoming =
      Boolean(rawIncomingId) &&
      rawIncomingId !== dismissedId &&
      rawIncomingId !== inn.strikerId &&
      rawIncomingId !== inn.nonStrikerId &&
      !alreadyOutIds.has(rawIncomingId);

    if (isValidIncoming) {
      if (!inn.battingOrder.includes(rawIncomingId)) {
        inn.battingOrder.push(rawIncomingId);
      }
      if (dismissedId === inn.nonStrikerId) {
        inn.nonStrikerId = rawIncomingId;
      } else {
        inn.strikerId = rawIncomingId;
      }
    } else {
      // Clear dismissed batter slot so scoring pauses until scorer selects or adds the next batter
      if (dismissedId === inn.nonStrikerId) {
        inn.nonStrikerId = '';
      } else {
        inn.strikerId = '';
      }
    }

    // Rotate strike if odd runs were completed before dismissal (e.g. normal, WD, or NB run out)
    const completedRunsOnWicket =
      extraType === 'WD'
        ? Math.max(0, extraRuns - 1)
        : extraType === 'NB'
          ? runsOffBat + Math.max(0, extraRuns - 1)
          : runsOffBat;
    if (completedRunsOnWicket % 2 === 1 && !ballEvent.isDcl) {
      const tmp = inn.strikerId;
      inn.strikerId = inn.nonStrikerId;
      inn.nonStrikerId = tmp;
    }
  } else {
    // Rotate strike on odd completed runs
    const runsForStrikeSwap =
      extraType === 'WD'
        ? Math.max(0, extraRuns - 1)
        : extraType === 'NB'
          ? runsOffBat + Math.max(0, extraRuns - 1)
          : extraType === 'BYE' || extraType === 'LB'
            ? extraRuns
            : runsOffBat;

    if (runsForStrikeSwap % 2 === 1 && !ballEvent.isDcl) {
      const tmp = inn.strikerId;
      inn.strikerId = inn.nonStrikerId;
      inn.nonStrikerId = tmp;
    }
  }

  // Over completion (6 legal balls) swaps strike automatically
  const isOverCompletedNow = isLegal && inn.legalBalls > 0 && inn.legalBalls % 6 === 0;
  if (isOverCompletedNow) {
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  }

  // Check innings / match completion conditions
  const maxBalls = inn.maxOvers * 6;
  const battingTeamObj = teams.find((t) => t.id === inn.battingTeamId);
  const bowlingTeamObj = teams.find((t) => t.id === inn.bowlingTeamId);
  // Always use standard 10-wicket limit so dynamically adding batters mid-innings
  // never prematurely triggers End Inning on the 5th wicket of a match.
  const maxWickets = 10;

  if (nextMatch.currentInningsIndex === 0) {
    if (inn.legalBalls >= maxBalls || inn.wickets >= maxWickets) {
      inn.completed = true;
      nextMatch.innings[1].target = inn.runs + 1;
      nextMatch.status = 'innings_break';
      nextMatch.resultText = `Innings Break · Target ${inn.runs + 1} Runs`;
    } else {
      nextMatch.resultText = `1st Innings Live · ${battingTeamObj?.shortName || 'Team 1'} ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls)})`;
    }
  } else {
    const target =
      typeof inn.target === 'number' && inn.target > 0
        ? inn.target
        : nextMatch.innings[0].runs + 1;
    const nowEndTime = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    if (inn.runs >= target) {
      inn.completed = true;
      nextMatch.status = 'completed';
      nextMatch.endsAt = nextMatch.endsAt || nowEndTime;
      const wktsLeft = Math.max(1, maxWickets - inn.wickets);
      nextMatch.resultText = `${battingTeamObj?.name || 'Team 2'} won by ${wktsLeft} wickets`;
    } else if (inn.legalBalls >= maxBalls || inn.wickets >= maxWickets) {
      inn.completed = true;
      nextMatch.status = 'completed';
      nextMatch.endsAt = nextMatch.endsAt || nowEndTime;
      const diff = nextMatch.innings[0].runs - inn.runs;
      if (diff > 0) {
        nextMatch.resultText = `${bowlingTeamObj?.name || 'Team 1'} won by ${diff} runs`;
      } else if (diff === 0) {
        nextMatch.resultText = 'Match Tied';
      } else {
        const wktsLeft = Math.max(1, maxWickets - inn.wickets);
        nextMatch.resultText = `${battingTeamObj?.name || 'Team 2'} won by ${wktsLeft} wickets`;
      }
    } else {
      const need = Math.max(0, target - inn.runs);
      const remBalls = Math.max(0, maxBalls - inn.legalBalls);
      nextMatch.resultText = `${battingTeamObj?.name || battingTeamObj?.shortName || 'Team 2'} Need ${need} Runs off ${remBalls}`;
    }
  }

  // Trigger mandatory bowler change pause when 6 legal balls complete an over (and innings/match continues)
  if (inn.completed || nextMatch.status === 'completed') {
    inn.pendingBowlerChange = false;
    inn.pendingNewBatter = false;
    inn.pendingBatterSlot = undefined;
  } else {
    if (isOverCompletedNow) {
      inn.pendingBowlerChange = true;
      inn.lastCompletedOverNumber = Math.floor(inn.legalBalls / 6);
      inn.previousOverBowlerId = inn.bowlerId;
    } else {
      inn.pendingBowlerChange = false;
    }

    if (!inn.strikerId || !inn.nonStrikerId) {
      inn.pendingNewBatter = true;
      inn.pendingBatterSlot = !inn.strikerId ? 'striker' : 'nonStriker';
    } else {
      inn.pendingNewBatter = false;
      inn.pendingBatterSlot = undefined;
    }
  }

  return nextMatch;
}

export function canUndoMatchDelivery(match?: CricketMatch | null): boolean {
  if (!match) return false;
  const safeMatch = ensureMatchInningsIntegrity(match);
  if (safeMatch.undoStack.length > 0) return true;
  const idx = safeMatch.currentInningsIndex === 1 ? 1 : 0;
  if (safeMatch.innings[idx].balls.length > 0) return true;
  if (idx === 1 && safeMatch.innings[0].balls.length > 0) return true;
  return false;
}

export function undoLastDelivery(match: CricketMatch): CricketMatch {
  const safeMatch = ensureMatchInningsIntegrity(match);
  const undoStack = safeMatch.undoStack;
  if (undoStack.length > 0) {
    const last = undoStack[undoStack.length - 1];
    return {
      ...safeMatch,
      currentInningsIndex: last.currentInningsIndex,
      innings: last.innings,
      status: last.status,
      matchCompletedConfirmed: last.status === 'completed' ? safeMatch.matchCompletedConfirmed : false,
      resultText: last.resultText,
      undoStack: undoStack.slice(0, -1),
    };
  }

  // Fallback when undoStack was stripped (e.g. after refresh, device switch, or cloud sync):
  // pop the last recorded BallEvent and reverse its score/extras/wicket/striker state cleanly.
  const nextInnings: [InningsState, InningsState] = [
    structuredClone(safeMatch.innings[0]),
    structuredClone(safeMatch.innings[1]),
  ];
  let targetIdx: 0 | 1 = safeMatch.currentInningsIndex === 1 ? 1 : 0;
  if (nextInnings[targetIdx].balls.length === 0) {
    if (targetIdx === 1 && nextInnings[0].balls.length > 0) {
      targetIdx = 0;
    } else {
      return safeMatch;
    }
  }

  const inn = nextInnings[targetIdx];
  const lastBall = inn.balls.pop();
  if (!lastBall) return safeMatch;

  inn.runs = Math.max(0, (Number(inn.runs) || 0) - (Number(lastBall.totalRuns) || 0));
  if (lastBall.isLegal) {
    inn.legalBalls = Math.max(0, (Number(inn.legalBalls) || 0) - 1);
  }

  const exRuns = Number(lastBall.extraRuns) || 0;
  if (lastBall.extraType === 'WD') inn.extras.wd = Math.max(0, inn.extras.wd - exRuns);
  if (lastBall.extraType === 'NB') inn.extras.nb = Math.max(0, inn.extras.nb - exRuns);
  if (lastBall.extraType === 'LB') inn.extras.lb = Math.max(0, inn.extras.lb - exRuns);
  if (lastBall.extraType === 'BYE') inn.extras.bye = Math.max(0, inn.extras.bye - exRuns);
  if (lastBall.extraType === 'PENALTY') {
    inn.extras.penalty = Math.max(0, inn.extras.penalty - exRuns);
  }

  const isActualDismissal = Boolean(
    lastBall.isWicket && lastBall.wicketType !== 'Retired Hurt'
  );
  if (isActualDismissal) {
    inn.wickets = Math.max(0, (Number(inn.wickets) || 0) - 1);
    const fow = Array.isArray(inn.fallOfWickets) ? inn.fallOfWickets : [];
    const targetDismissedId = lastBall.dismissedPlayerId || lastBall.strikerId;
    const matchIdx = [...fow]
      .reverse()
      .findIndex((f) => f.playerId === targetDismissedId);
    if (matchIdx >= 0) {
      const removeAt = fow.length - 1 - matchIdx;
      fow.splice(removeAt, 1);
    } else if (fow.length > 0) {
      fow.pop();
    }
    inn.fallOfWickets = fow;
  }

  if (lastBall.strikerId) inn.strikerId = lastBall.strikerId;
  if (lastBall.nonStrikerId) inn.nonStrikerId = lastBall.nonStrikerId;
  if (lastBall.bowlerId) inn.bowlerId = lastBall.bowlerId;

  inn.completed = false;
  inn.pendingBowlerChange = false;
  inn.pendingNewBatter = false;
  inn.pendingBatterSlot = undefined;

  if (targetIdx === 0) {
    nextInnings[1].target = null;
  }

  let nextResultText = '';
  if (targetIdx === 0) {
    nextResultText = `1st Innings Live · ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls)})`;
  } else {
    const target =
      typeof inn.target === 'number' && inn.target > 0
        ? inn.target
        : nextInnings[0].runs + 1;
    const need = Math.max(0, target - inn.runs);
    const remBalls = Math.max(0, inn.maxOvers * 6 - inn.legalBalls);
    nextResultText = `Need ${need} Runs off ${remBalls}`;
  }

  return {
    ...safeMatch,
    currentInningsIndex: targetIdx,
    innings: nextInnings,
    status: 'live',
    matchCompletedConfirmed: false,
    resultText: nextResultText,
    undoStack: [],
  };
}

export function computeCurrentPartnership(innings: InningsState): {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
} {
  let runs = 0;
  let balls = 0;
  let fours = 0;
  let sixes = 0;
  const safeBalls = Array.isArray(innings?.balls) ? innings.balls : [];
  for (let i = safeBalls.length - 1; i >= 0; i--) {
    const b = safeBalls[i];
    if (!b) continue;
    if (b.isWicket && b.wicketType !== 'Retired Hurt') break;
    runs += b.totalRuns;
    if (b.isLegal) balls += 1;
    if (b.isBoundary4) fours += 1;
    if (b.isBoundary6) sixes += 1;
  }
  return { runs, balls, fours, sixes };
}

export interface PlayerAggregateStat {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamShort: string;
  matches: number;
  inningsBatted: number;
  runs: number;
  ballsFaced: number;
  notOuts: number;
  highestScore: number;
  fours: number;
  sixes: number;
  wickets: number;
  oversBowledBalls: number;
  runsConceded: number;
  bestBowlingWkts: number;
  bestBowlingRuns: number;
  pomCount: number;
  mvpPoints: number;
}

export function computeTournamentStats(
  state: CricketSuiteState,
  tournamentId?: string
): PlayerAggregateStat[] {
  const targetTourId = tournamentId || state.activeTournamentId;
  const matches = targetTourId
    ? state.matches.filter((m) => m.tournamentId === targetTourId)
    : state.matches;
  const teamMap = new Map(state.teams.map((t) => [t.id, t]));
  const map = new Map<string, PlayerAggregateStat>();

  const ensurePlayer = (playerId: string, teamId: string): PlayerAggregateStat => {
    const existing = map.get(playerId);
    if (existing) return existing;
    const team = teamMap.get(teamId);
    const pObj = team?.players.find((p) => p.id === playerId);
    const fresh: PlayerAggregateStat = {
      playerId,
      playerName: pObj?.name || 'Player',
      teamId,
      teamName: team?.name || 'Team',
      teamShort: team?.shortName || 'TM',
      matches: 0,
      inningsBatted: 0,
      runs: 0,
      ballsFaced: 0,
      notOuts: 0,
      highestScore: 0,
      fours: 0,
      sixes: 0,
      wickets: 0,
      oversBowledBalls: 0,
      runsConceded: 0,
      bestBowlingWkts: 0,
      bestBowlingRuns: 999,
      pomCount: 0,
      mvpPoints: 0,
    };
    map.set(playerId, fresh);
    return fresh;
  };

  for (const m of matches) {
    const appeared = new Set<string>();
    if (m.playerOfMatchId) {
      const t1Has = teamMap.get(m.team1Id)?.players.some((p) => p.id === m.playerOfMatchId);
      const pomTeamId = t1Has ? m.team1Id : m.team2Id;
      const rec = ensurePlayer(m.playerOfMatchId, pomTeamId);
      rec.pomCount += 1;
    }

    for (const inn of m.innings) {
      if (!Array.isArray(inn.balls) || !inn.balls.length) continue;
      const batTeam = teamMap.get(inn.battingTeamId);
      const bowlTeam = teamMap.get(inn.bowlingTeamId);

      const batRows = computeBattingCard(inn, batTeam);
      for (const row of batRows) {
        if (row.balls === 0 && !row.isOut && row.runs === 0) continue;
        const rec = ensurePlayer(row.playerId, inn.battingTeamId);
        rec.inningsBatted += 1;
        rec.runs += row.runs;
        rec.ballsFaced += row.balls;
        if (!row.isOut) rec.notOuts += 1;
        rec.fours += row.fours;
        rec.sixes += row.sixes;
        if (row.runs > rec.highestScore) rec.highestScore = row.runs;
        appeared.add(row.playerId);
      }

      const bowlRows = computeBowlingCard(inn, bowlTeam);
      for (const row of bowlRows) {
        if (row.legalBalls === 0 && row.runs === 0 && row.wickets === 0) continue;
        const rec = ensurePlayer(row.playerId, inn.bowlingTeamId);
        rec.wickets += row.wickets;
        rec.oversBowledBalls += row.legalBalls;
        rec.runsConceded += row.runs;
        if (
          row.wickets > rec.bestBowlingWkts ||
          (row.wickets === rec.bestBowlingWkts && row.runs < rec.bestBowlingRuns)
        ) {
          rec.bestBowlingWkts = row.wickets;
          rec.bestBowlingRuns = row.runs;
        }
        appeared.add(row.playerId);
      }
    }

    appeared.forEach((pid) => {
      const rec = map.get(pid);
      if (rec) rec.matches += 1;
    });
  }

  const list = Array.from(map.values()).map((r) => ({
    ...r,
    bestBowlingRuns: r.bestBowlingRuns === 999 ? 0 : r.bestBowlingRuns,
    mvpPoints: r.runs + r.fours * 2 + r.sixes * 4 + r.wickets * 25 + r.pomCount * 20,
  }));

  return list;
}

export interface PlayerBattingPositionRow {
  key: string;
  teamId: string;
  teamName: string;
  playerId: string;
  playerName: string;
  battingPosition: number;
  innings: number;
  runs: number;
  balls: number;
  outs: number;
  average: string;
  strikeRate: string;
}

export function computePlayerBattingPositions(
  state: CricketSuiteState,
  tournamentId?: string
): PlayerBattingPositionRow[] {
  const targetTourId = tournamentId || state.activeTournamentId;
  const matches = targetTourId
    ? state.matches.filter((m) => m.tournamentId === targetTourId)
    : state.matches;
  const teamMap = new Map(state.teams.map((t) => [t.id, t]));

  const acc = new Map<
    string,
    {
      teamId: string;
      teamName: string;
      playerId: string;
      playerName: string;
      battingPosition: number;
      innings: number;
      runs: number;
      balls: number;
      outs: number;
    }
  >();

  for (const m of matches) {
    for (const inn of m.innings) {
      if (!Array.isArray(inn.balls) || !inn.balls.length) continue;
      const batTeam = teamMap.get(inn.battingTeamId);
      const batCard = computeBattingCard(inn, batTeam);
      for (const row of batCard) {
        if (row.balls === 0 && row.runs === 0 && !row.isOut) continue;
        const key = `${row.playerId}__pos${row.battingPosition}`;
        const existing = acc.get(key) ?? {
          teamId: inn.battingTeamId,
          teamName: batTeam?.name || 'Team',
          playerId: row.playerId,
          playerName: row.playerName,
          battingPosition: row.battingPosition,
          innings: 0,
          runs: 0,
          balls: 0,
          outs: 0,
        };
        existing.innings += 1;
        existing.runs += row.runs;
        existing.balls += row.balls;
        if (row.isOut) existing.outs += 1;
        acc.set(key, existing);
      }
    }
  }

  return Array.from(acc.entries())
    .map(([key, item]) => ({
      key,
      ...item,
      average:
        item.outs > 0
          ? (item.runs / item.outs).toFixed(2)
          : item.runs > 0
            ? `${item.runs}.00*`
            : '0.00',
      strikeRate: calcStrikeRate(item.runs, item.balls),
    }))
    .sort((a, b) => a.battingPosition - b.battingPosition || b.runs - a.runs);
}

export function computePointTableRows(
  state: CricketSuiteState,
  tournamentId?: string
): Array<PointTableEntry & { teamName: string; teamShort: string; groupName: string }> {
  const targetTourId = tournamentId || state.activeTournamentId;
  const tourTeams = targetTourId
    ? state.teams.filter((t) => t.tournamentId === targetTourId)
    : state.teams;
  const groups = state.groups.filter((g) => !targetTourId || g.tournamentId === targetTourId);
  const completedMatches = state.matches.filter(
    (m) => (!targetTourId || m.tournamentId === targetTourId) && m.status === 'completed'
  );

  const overrideMap = new Map(
    state.pointTableOverrides
      .filter((o) => !targetTourId || o.tournamentId === targetTourId)
      .map((o) => [o.teamId, o])
  );

  return tourTeams
    .map((team) => {
      const grp = groups.find((g) => g.teamIds.includes(team.id));
      const override = overrideMap.get(team.id);
      if (override) {
        return {
          ...override,
          teamName: team.name,
          teamShort: team.shortName,
          groupName: grp?.name || 'General',
        };
      }

      let played = 0;
      let won = 0;
      let lost = 0;
      let tied = 0;
      let runsFor = 0;
      let oversFor = 0;
      let runsAgainst = 0;
      let oversAgainst = 0;

      for (const m of completedMatches) {
        if (m.team1Id !== team.id && m.team2Id !== team.id) continue;
        played += 1;
        const inn1 = m.innings[0];
        const inn2 = m.innings[1];
        const myInn = inn1.battingTeamId === team.id ? inn1 : inn2;
        const oppInn = inn1.battingTeamId === team.id ? inn2 : inn1;

        runsFor += myInn.runs;
        oversFor += Math.max(
          0.1,
          myInn.wickets >= 10 ? myInn.maxOvers : myInn.legalBalls / 6
        );
        runsAgainst += oppInn.runs;
        oversAgainst += Math.max(
          0.1,
          oppInn.wickets >= 10 ? oppInn.maxOvers : oppInn.legalBalls / 6
        );

        if (myInn.runs > oppInn.runs) won += 1;
        else if (myInn.runs < oppInn.runs) lost += 1;
        else tied += 1;
      }

      const nrr =
        oversFor > 0 && oversAgainst > 0
          ? Number((runsFor / oversFor - runsAgainst / oversAgainst).toFixed(3))
          : 0;

      return {
        teamId: team.id,
        tournamentId: team.tournamentId,
        groupId: grp?.id || 'general',
        played,
        won,
        lost,
        tied,
        nr: 0,
        points: won * 2 + tied,
        nrr,
        teamName: team.name,
        teamShort: team.shortName,
        groupName: grp?.name || 'General',
      };
    })
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr);
}

export const DEFAULT_FIELD_POSITIONS: FieldPositionSpot[] = [
  { id: 'wk', label: 'WK', x: 50, y: 74, playerId: null },
  { id: 'slip', label: '1st Slip', x: 58, y: 74, playerId: null },
  { id: 'point', label: 'Point', x: 78, y: 52, playerId: null },
  { id: 'cover', label: 'Extra Cover', x: 76, y: 34, playerId: null },
  { id: 'midoff', label: 'Mid Off', x: 62, y: 24, playerId: null },
  { id: 'midon', label: 'Mid On', x: 38, y: 24, playerId: null },
  { id: 'midwkt', label: 'Mid Wicket', x: 22, y: 36, playerId: null },
  { id: 'sqleg', label: 'Square Leg', x: 20, y: 54, playerId: null },
  { id: 'fineleg', label: 'Fine Leg', x: 34, y: 80, playerId: null },
  { id: 'thirdman', label: 'Third Man', x: 68, y: 82, playerId: null },
  { id: 'longon', label: 'Long On', x: 32, y: 12, playerId: null },
];

/**
 * Clean blank initial workspace state:
 * Zero demo tournaments, zero dummy teams, zero dummy players, zero dummy matches.
 * Only user-entered records appear.
 */
export function createInitialCricketSuiteState(
  uid: string,
  userLabel?: string
): CricketSuiteState {
  const now = new Date();
  const startLabel = now.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const endDate = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
  const endLabel = endDate.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return {
    version: 2,
    updatedAt: 0,
    revision: 0,
    uid,
    user: {
      userName: userLabel || uid,
      userEmail: '',
      userMobile: '',
      userTheme: 'lightning-pro',
      customThemeColors: {
        enabled: false,
        primary: '#303F9F',
        secondary: '#E11D48',
        accent: '#FACC15',
      },
      subscriptionStartDate: startLabel,
      subscriptionEndDate: endLabel,
      planName: 'Pro Broadcast',
      balanceTournaments: 50,
      channelTitle: 'STAR EVENT LIVE',
      channelLogoUrl: '',
      defaultOvers: 6,
      watermarkText: 'STAREVENT.LIVE',
    },
    activeTournamentId: '',
    activeMatchId: '',
    tournaments: [],
    groups: [],
    teams: [],
    matches: [],
    pointTableOverrides: [],
    pointTableAuditLog: [],
    fieldPositions: DEFAULT_FIELD_POSITIONS.map((spot) => ({ ...spot, playerId: null })),
    overlay: {
      showPlayerPhoto: true,
      showTeamLogo: true,
      showChannelLogo: true,
      autoTransition: true,
      fullScreenEventOverlay: false,
      bottomScoreMode: 'Score',
      mainCard: { kind: 'NONE' },
      activeTransition: null,
      selectedBatsmanId: '',
      selectedBowlerId: '',
      selectedTeamForStatsId: '',
      selectedTeamPlayerId: '',
      selectedPomPlayerId: '',
      customMsgTab: 'CUSTOM MSG',
      customMsgHeading: '',
      customMsgDescription: '',
    },
  };
}
