import {
  AuctionBroadcastScreen,
  AuctionRoomState,
  AuctionSystemPlayer,
  AuctionSystemTeam,
  AuctionTournamentMeta,
  AuctionTvScreen,
} from '../types/auctionSystem';

export interface ComputedTeamMetrics {
  team: AuctionSystemTeam;
  totalPoints: number;
  usedPoints: number;
  remainingPoints: number;
  playersPurchased: number;
  squad: AuctionSystemPlayer[];
  usagePercent: number;
}

export interface AuctionSummaryStats {
  totalTeams: number;
  totalPlayers: number;
  soldCount: number;
  unsoldCount: number;
  pendingCount: number;
  totalLeaguePoints: number;
  totalUsedPoints: number;
  totalRemainingPoints: number;
  averageSoldPoints: number;
  highestSoldPlayer: AuctionSystemPlayer | null;
  top5Sold: AuctionSystemPlayer[];
  mostPlayersTeams: ComputedTeamMetrics[];
}

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

export const STAR_EVENT_DEFAULT_LOGO = '/assets/aistudio/STAR_EVENT_2.0_LOGO_PNG_0ff1b333.png';

export const DEFAULT_PLAYER_SILHOUETTE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 380">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1a0b0e"/>
          <stop offset="100%" stop-color="#090608"/>
        </linearGradient>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fde68a"/>
          <stop offset="100%" stop-color="#d97706"/>
        </linearGradient>
      </defs>
      <rect width="320" height="380" fill="url(#bg)"/>
      <circle cx="160" cy="140" r="64" fill="#2b1216" stroke="url(#gold)" stroke-width="4"/>
      <path d="M56 365 C56 268 102 224 160 224 C218 224 264 268 264 365 Z" fill="#2b1216" stroke="url(#gold)" stroke-width="4"/>
    </svg>`
  );

export const DEFAULT_TEAM_CREST =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" rx="22" fill="#12080a"/>
      <path d="M60 14 L98 30 V62 C98 84 82 99 60 108 C38 99 22 84 22 62 V30 Z" fill="#1e0b10" stroke="#f59e0b" stroke-width="5"/>
      <polygon points="60,34 67,52 86,53 71,65 76,83 60,72 44,83 49,65 34,53 53,52" fill="#fde047"/>
    </svg>`
  );

/** Pure Points formatter — strictly NO currency symbols. */
export function formatPoints(value: number | undefined | null): string {
  const n = Math.floor(Number(value) || 0);
  return Math.max(0, n).toLocaleString('en-US');
}

export function sanitizeAuctionId(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return clean || 'STAR-AUC-01';
}

export function generateAuctionId(prefix = 'SEL'): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const num = String(Math.floor(100 + Math.random() * 900));
  return sanitizeAuctionId(`${prefix}-${rand}${num}`);
}

export function generateShortName(name: string): string {
  const words = String(name || '')
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'TM';
  if (words.length === 1) return words[0].slice(0, 4);
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 4);
}

/**
 * Dynamically computes team used/remaining points & squad from SOLD players.
 * Because this is derived from player sales, double-deduction and drift are impossible.
 */
export function computeTeamMetrics(
  team: AuctionSystemTeam,
  players: AuctionSystemPlayer[]
): ComputedTeamMetrics {
  const totalPoints = Math.max(0, Math.floor(Number(team.customTotalPoints) || 0));
  const squad = players
    .filter((p) => p.status === 'sold' && p.soldToTeamId === team.id)
    .sort((a, b) => (b.soldPoints || 0) - (a.soldPoints || 0));
  const usedPoints = squad.reduce(
    (sum, p) => sum + Math.max(0, Math.floor(Number(p.soldPoints) || 0)),
    0
  );
  const remainingPoints = Math.max(0, totalPoints - usedPoints);
  const usagePercent = totalPoints > 0 ? Math.min(100, Math.round((usedPoints / totalPoints) * 100)) : 0;

  return {
    team,
    totalPoints,
    usedPoints,
    remainingPoints,
    playersPurchased: squad.length,
    squad,
    usagePercent,
  };
}

export function computeAllTeamMetrics(
  teams: AuctionSystemTeam[],
  players: AuctionSystemPlayer[]
): ComputedTeamMetrics[] {
  return teams.map((team) => computeTeamMetrics(team, players));
}

export function computeAuctionStats(
  teams: AuctionSystemTeam[],
  players: AuctionSystemPlayer[]
): AuctionSummaryStats {
  const metrics = computeAllTeamMetrics(teams, players);
  const soldPlayers = players.filter((p) => p.status === 'sold');
  const unsoldPlayers = players.filter((p) => p.status === 'unsold');
  const pendingPlayers = players.filter((p) => p.status === 'pending' || p.status === 'live');
  const top5Sold = [...soldPlayers]
    .sort((a, b) => (b.soldPoints || 0) - (a.soldPoints || 0))
    .slice(0, 5);
  const mostPlayersTeams = [...metrics].sort(
    (a, b) => b.playersPurchased - a.playersPurchased || b.usedPoints - a.usedPoints
  );

  const totalLeaguePoints = metrics.reduce((s, m) => s + m.totalPoints, 0);
  const totalUsedPoints = metrics.reduce((s, m) => s + m.usedPoints, 0);
  const totalRemainingPoints = Math.max(0, totalLeaguePoints - totalUsedPoints);
  const averageSoldPoints =
    soldPlayers.length > 0 ? Math.round(totalUsedPoints / soldPlayers.length) : 0;

  return {
    totalTeams: teams.length,
    totalPlayers: players.length,
    soldCount: soldPlayers.length,
    unsoldCount: unsoldPlayers.length,
    pendingCount: pendingPlayers.length,
    totalLeaguePoints,
    totalUsedPoints,
    totalRemainingPoints,
    averageSoldPoints,
    highestSoldPlayer: top5Sold[0] || null,
    top5Sold,
    mostPlayersTeams,
  };
}

/** Validates a bid amount against negative values and team remaining points. */
export function validateBidAmount(
  amount: number,
  team: AuctionSystemTeam | null | undefined,
  players: AuctionSystemPlayer[]
): ValidationResult {
  const cleanAmount = Math.floor(Number(amount));
  if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
    return { ok: false, error: 'Bid points cannot be negative.' };
  }
  if (team) {
    const metrics = computeTeamMetrics(team, players);
    if (cleanAmount > metrics.remainingPoints) {
      return {
        ok: false,
        error: `${team.name} only has ${formatPoints(metrics.remainingPoints)} remaining points.`,
      };
    }
  }
  return { ok: true };
}

/** Strictly validates SOLD transition to prevent duplicates, multi-team sales, and overspend. */
export function validatePlayerSale(
  player: AuctionSystemPlayer | null | undefined,
  team: AuctionSystemTeam | null | undefined,
  finalPoints: number,
  players: AuctionSystemPlayer[]
): ValidationResult {
  if (!player) {
    return { ok: false, error: 'Select a player before marking SOLD.' };
  }
  if (player.status === 'sold') {
    return {
      ok: false,
      error: `${player.name} is already SOLD to ${player.soldToTeamName || 'another team'}.`,
    };
  }
  if (!team) {
    return { ok: false, error: 'Select a winning team before marking SOLD.' };
  }
  const cleanPoints = Math.floor(Number(finalPoints));
  if (!Number.isFinite(cleanPoints) || cleanPoints <= 0) {
    return { ok: false, error: 'Final sold points must be greater than zero.' };
  }
  const metrics = computeTeamMetrics(team, players);
  if (cleanPoints > metrics.remainingPoints) {
    return {
      ok: false,
      error: `Insufficient points! ${team.name} has ${formatPoints(metrics.remainingPoints)} remaining.`,
    };
  }
  if (team.maxPlayers && team.maxPlayers > 0 && metrics.playersPurchased >= team.maxPlayers) {
    return {
      ok: false,
      error: `${team.name} has reached its squad limit (${team.maxPlayers} players).`,
    };
  }
  return { ok: true };
}

export function createDefaultRoomState(
  auctionId: string,
  ownerUserId = '',
  overrides?: Partial<AuctionTournamentMeta>
): AuctionRoomState {
  const cleanId = sanitizeAuctionId(auctionId);
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  return {
    version: 3,
    auctionId: cleanId,
    revision: 1,
    updatedAt: now,
    tournament: {
      id: `tourn_${cleanId}`,
      auctionId: cleanId,
      name: overrides?.name || 'STAR EVENT LIVE CRICKET AUCTION',
      season: overrides?.season || 'SEASON 2026',
      auctionDate: overrides?.auctionDate || today,
      startTime: overrides?.startTime || '10:00',
      endTime: overrides?.endTime || '18:00',
      status: overrides?.status || 'upcoming',
      logo: overrides?.logo || STAR_EVENT_DEFAULT_LOGO,
      sponsorLogo: overrides?.sponsorLogo || '',
      sponsorName: overrides?.sponsorName || 'OFFICIAL EVENT PARTNER',
      venue: overrides?.venue || 'STAR EVENT LIVE ARENA',
      ownerUserId,
      createdAt: now,
      updatedAt: now,
    },
    teams: [],
    players: [],
    activePlayerId: '',
    bid: {
      playerId: '',
      currentBid: 0,
      startingBid: 0,
      customIncrement: 100,
      highestBidderTeamId: '',
      highestBidderTeamName: '',
      previousBid: 0,
      bidStarted: false,
      bidCount: 0,
      bidFlashNonce: 0,
      hammerStrikeNonce: 0,
      lastEventType: 'none',
      lastEventAt: now,
      lastEventTeamName: '',
      lastEventPlayerName: '',
      lastEventPoints: 0,
    },
    broadcastScreen: 'live',
    broadcastOverlayVisible: true,
    selectedSquadTeamId: '',
    tv: {
      mode: 'auto',
      activeScreen: 'main',
      screenDurationSec: 12,
      showSponsor: true,
      showTeamLogo: true,
      selectedSquadTeamId: '',
      welcomeHeadline: 'GRAND CRICKET PLAYER AUCTION',
      welcomeSubtitle: 'POWERED BY STAR EVENT LIVE',
      breakHeadline: 'AUCTION BREAK',
      breakSubtitle: 'BIDDING RESUMES SHORTLY',
      autoCycleEnabled: false,
    },
    history: [],
    undoStack: [],
  };
}

export function getAuctionBroadcastUrl(
  auctionId: string,
  screen: AuctionBroadcastScreen = 'live',
  origin?: string
): string {
  const base =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://www.starevent.live');
  return `${base}/auction/${screen}/${encodeURIComponent(sanitizeAuctionId(auctionId))}`;
}

export function getAuctionTvUrl(
  auctionId: string,
  screen: AuctionTvScreen = 'main',
  origin?: string
): string {
  const base =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://www.starevent.live');
  return `${base}/auction/tv/${encodeURIComponent(sanitizeAuctionId(auctionId))}/${screen}`;
}

export function isRentalExpiredByDate(expiryDate: string): boolean {
  if (!expiryDate) return false;
  const endMs = Date.parse(`${expiryDate.trim()}T23:59:59.999Z`);
  if (!Number.isFinite(endMs)) return false;
  return Date.now() > endMs;
}
