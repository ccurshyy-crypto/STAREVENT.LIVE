/**
 * STAR EVENT LIVE – Complete Cricket Auction Graphics Rental System Types
 * Pure Points Mode in Auction (ZERO currency symbols inside auction points).
 * Rental package prices (INR) live strictly inside the Rental Management domain.
 */

export type AuctionTournamentStatus = 'upcoming' | 'live' | 'paused' | 'completed';

export type AuctionPlayerLifecycle = 'pending' | 'live' | 'sold' | 'unsold';

export type AuctionBroadcastScreen =
  | 'live'
  | 'intro'
  | 'bid'
  | 'sold'
  | 'unsold'
  | 'purse'
  | 'squad'
  | 'list'
  | 'top5'
  | 'most-players'
  | 'stats'
  | 'summary'
  | 'starting-soon'
  | 'break'
  | 'sponsor'
  | 'completed';

export type AuctionTvScreen =
  | 'main'
  | 'welcome'
  | 'starting-soon'
  | 'player'
  | 'live-bid'
  | 'sold'
  | 'unsold'
  | 'purse'
  | 'squad'
  | 'list'
  | 'top5'
  | 'results'
  | 'stats'
  | 'summary'
  | 'sponsor'
  | 'break'
  | 'completed';

export interface AuctionTournamentMeta {
  id: string;
  auctionId: string;
  name: string;
  season: string;
  auctionDate: string;
  startTime: string;
  endTime: string;
  status: AuctionTournamentStatus;
  logo: string;
  sponsorLogo: string;
  sponsorName: string;
  venue: string;
  ownerUserId: string;
  createdAt: number;
  updatedAt: number;
}

export interface AuctionSystemTeam {
  id: string;
  name: string;
  shortName: string;
  color: string;
  logo: string;
  /** Completely customizable total team points — zero fixed presets. */
  customTotalPoints: number;
  maxPlayers?: number;
}

export interface AuctionSystemPlayer {
  id: string;
  number: string;
  name: string;
  category: string;
  stats: string;
  age?: string;
  city?: string;
  previousTeam?: string;
  photo: string;
  /** Completely customizable base points per player — zero fixed presets. */
  customBasePoints: number;
  status: AuctionPlayerLifecycle;
  soldPoints: number;
  soldToTeamId: string;
  soldToTeamName: string;
  soldAt?: number;
}

export interface AuctionBidState {
  playerId: string;
  currentBid: number;
  startingBid: number;
  customIncrement: number;
  highestBidderTeamId: string;
  highestBidderTeamName: string;
  previousBid: number;
  bidStarted: boolean;
  bidCount: number;
  bidFlashNonce: number;
  hammerStrikeNonce: number;
  lastEventType: 'none' | 'start' | 'bid' | 'sold' | 'unsold' | 'reset';
  lastEventAt: number;
  lastEventTeamName: string;
  lastEventPlayerName: string;
  lastEventPoints: number;
}

export interface AuctionHistoryEntry {
  id: string;
  timestamp: number;
  type: 'START' | 'BID' | 'SOLD' | 'UNSOLD' | 'UNDO' | 'RESET' | 'STATUS';
  playerId?: string;
  playerName?: string;
  teamId?: string;
  teamName?: string;
  points?: number;
  note: string;
}

export interface AuctionUndoSnapshot {
  capturedAt: number;
  label: string;
  players: AuctionSystemPlayer[];
  bid: AuctionBidState;
  activePlayerId: string;
  broadcastScreen: AuctionBroadcastScreen;
  tvActiveScreen: AuctionTvScreen;
}

export interface AuctionTvControlSettings {
  mode: 'auto' | 'manual';
  activeScreen: AuctionTvScreen;
  /** Seconds per slide when auto-rotating informational screens */
  screenDurationSec: number;
  showSponsor: boolean;
  showTeamLogo: boolean;
  selectedSquadTeamId: string;
  welcomeHeadline: string;
  welcomeSubtitle: string;
  breakHeadline: string;
  breakSubtitle: string;
  autoCycleEnabled: boolean;
}

export interface AuctionRoomState {
  version: 3;
  auctionId: string;
  revision: number;
  updatedAt: number;
  lastModifiedByDevice?: string;
  tournament: AuctionTournamentMeta;
  teams: AuctionSystemTeam[];
  players: AuctionSystemPlayer[];
  activePlayerId: string;
  bid: AuctionBidState;
  broadcastScreen: AuctionBroadcastScreen;
  broadcastOverlayVisible: boolean;
  selectedSquadTeamId: string;
  tv: AuctionTvControlSettings;
  history: AuctionHistoryEntry[];
  /** Client-maintained rollback stack (bounded for lightweight live sync). */
  undoStack: AuctionUndoSnapshot[];
}

/* ==================== RENTAL MANAGEMENT DOMAIN ==================== */

export interface AuctionRentalPackage {
  id: string;
  name: string;
  priceInr: number;
  durationDays: number;
  maxTeams: number;
  maxPlayers: number;
  features: string[];
  active: boolean;
  updatedAt: number;
}

export interface AuctionRentalHistoryEntry {
  id: string;
  timestamp: number;
  action: 'CREATED' | 'ACTIVATED' | 'DEACTIVATED' | 'EXTENDED' | 'UPDATED' | 'EXPIRED';
  note: string;
  actor: string;
}

export interface AuctionRentalRecord {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  /** Assigned login ID / UID for strict customer data isolation */
  assignedLoginId: string;
  packageId: string;
  packageName: string;
  priceInr: number;
  startDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  auctionId: string;
  active: boolean;
  notes: string;
  createdAt: number;
  updatedAt: number;
  history: AuctionRentalHistoryEntry[];
}

export interface AuctionRentalStats {
  totalCustomers: number;
  activeRentals: number;
  expiredRentals: number;
  totalTournaments: number;
  totalAuctions: number;
}

export interface AuctionBroadcastScreenMeta {
  id: AuctionBroadcastScreen;
  label: string;
  shortLabel: string;
  pathSlug: string;
  description: string;
}

export interface AuctionTvScreenMeta {
  id: AuctionTvScreen;
  label: string;
  shortLabel: string;
  pathSlug: string;
  description: string;
}

export const AUCTION_BROADCAST_SCREENS: AuctionBroadcastScreenMeta[] = [
  { id: 'live', label: 'Main Auction Overlay', shortLabel: 'Main Live', pathSlug: 'live', description: 'Primary IPL-style live auction lower third & player card.' },
  { id: 'intro', label: 'Player Introduction', shortLabel: 'Player Intro', pathSlug: 'intro', description: 'Dramatic entrance banner with player stats & base points.' },
  { id: 'bid', label: 'Live Bidding', shortLabel: 'Live Bid', pathSlug: 'bid', description: 'Focused bidding ticker showing current bid & highest bidder.' },
  { id: 'sold', label: 'Player SOLD Animation', shortLabel: 'SOLD Anim', pathSlug: 'sold', description: 'Full gold-red SOLD stamp with confetti & hammer shockwave.' },
  { id: 'unsold', label: 'Player UNSOLD Animation', shortLabel: 'UNSOLD Anim', pathSlug: 'unsold', description: 'High-impact UNSOLD strike overlay without purse deduction.' },
  { id: 'purse', label: 'Team Purse', shortLabel: 'Team Purse', pathSlug: 'purse', description: 'All teams with Total, Used & Remaining points.' },
  { id: 'squad', label: 'Team Squad', shortLabel: 'Team Squad', pathSlug: 'squad', description: 'Selected team squad list with sold points per player.' },
  { id: 'list', label: 'Player Auction List', shortLabel: 'Player List', pathSlug: 'list', description: 'Live roster queue showing sold, unsold & upcoming players.' },
  { id: 'top5', label: 'Top 5 Expensive Players', shortLabel: 'Top 5', pathSlug: 'top5', description: 'Leaderboard of highest sold points players.' },
  { id: 'most-players', label: 'Most Players Purchased', shortLabel: 'Most Bought', pathSlug: 'most-players', description: 'Teams ranked by total players purchased.' },
  { id: 'stats', label: 'Auction Statistics', shortLabel: 'Stats', pathSlug: 'stats', description: 'Live sold/unsold counts, total points spent & averages.' },
  { id: 'summary', label: 'Auction Summary', shortLabel: 'Summary', pathSlug: 'summary', description: 'Complete tournament auction summary panel.' },
  { id: 'starting-soon', label: 'Starting Soon', shortLabel: 'Starting Soon', pathSlug: 'starting-soon', description: 'Pre-auction broadcast holding graphic.' },
  { id: 'break', label: 'Auction Break', shortLabel: 'Break', pathSlug: 'break', description: 'Intermission graphic with tournament branding.' },
  { id: 'sponsor', label: 'Sponsor Graphics', shortLabel: 'Sponsor', pathSlug: 'sponsor', description: 'Dedicated sponsor spotlight overlay.' },
  { id: 'completed', label: 'Auction Completed', shortLabel: 'Completed', pathSlug: 'completed', description: 'Closing wrap-up broadcast graphic.' },
];

export const AUCTION_TV_SCREENS: AuctionTvScreenMeta[] = [
  { id: 'main', label: 'Main TV Display (Auto Sync)', shortLabel: 'Main Auto', pathSlug: 'main', description: 'Auto-switches live with bidding, SOLD, UNSOLD & TV controller.' },
  { id: 'welcome', label: 'Auction Welcome Screen', shortLabel: 'Welcome', pathSlug: 'welcome', description: 'Full-screen venue welcome backdrop with logos.' },
  { id: 'starting-soon', label: 'Auction Starting Soon', shortLabel: 'Starting Soon', pathSlug: 'starting-soon', description: 'Full-screen countdown & event title card.' },
  { id: 'player', label: 'Current Player Introduction', shortLabel: 'Player Intro', pathSlug: 'player', description: 'Full-screen portrait, category, stats & base points.' },
  { id: 'live-bid', label: 'Live Bidding Screen', shortLabel: 'Live Bid', pathSlug: 'live-bid', description: 'Massive bid numbers, highest bidder & team purse bar.' },
  { id: 'sold', label: 'Player SOLD Full Screen', shortLabel: 'SOLD Screen', pathSlug: 'sold', description: 'Full LED-wall celebration with confetti & winning team.' },
  { id: 'unsold', label: 'Player UNSOLD Full Screen', shortLabel: 'UNSOLD Screen', pathSlug: 'unsold', description: 'Bold full-screen UNSOLD notice.' },
  { id: 'purse', label: 'Team Points Purse', shortLabel: 'Team Purse', pathSlug: 'purse', description: 'High-contrast wall grid of all teams & remaining points.' },
  { id: 'squad', label: 'Team Squad', shortLabel: 'Team Squad', pathSlug: 'squad', description: 'Full-screen roster breakdown for the selected team.' },
  { id: 'list', label: 'Player List', shortLabel: 'Player List', pathSlug: 'list', description: 'Full-screen auction player sheet & live statuses.' },
  { id: 'top5', label: 'Top Expensive Players', shortLabel: 'Top Expensive', pathSlug: 'top5', description: 'Top 5 highest-point signings showcase.' },
  { id: 'results', label: 'Team-wise Auction Results', shortLabel: 'Team Results', pathSlug: 'results', description: 'Side-by-side results & players bought per team.' },
  { id: 'stats', label: 'Auction Statistics', shortLabel: 'Stats', pathSlug: 'stats', description: 'Tournament-wide KPIs & points utilization.' },
  { id: 'summary', label: 'Auction Summary', shortLabel: 'Summary', pathSlug: 'summary', description: 'Complete executive summary for venue screens.' },
  { id: 'sponsor', label: 'Sponsor Advertisement', shortLabel: 'Sponsor', pathSlug: 'sponsor', description: 'Full-screen sponsor showcase backdrop.' },
  { id: 'break', label: 'Break Screen', shortLabel: 'Break', pathSlug: 'break', description: 'High-visibility intermission display.' },
  { id: 'completed', label: 'Auction Completed Screen', shortLabel: 'Completed', pathSlug: 'completed', description: 'Grand finale closing display.' },
];

export const DEFAULT_RENTAL_PACKAGES: AuctionRentalPackage[] = [
  {
    id: 'pkg_basic',
    name: 'BASIC',
    priceInr: 999,
    durationDays: 1,
    maxTeams: 8,
    maxPlayers: 120,
    features: [
      'Auction Controller Panel',
      'Custom Points System (Zero Fixed Limits)',
      'OBS / vMix Broadcast Overlays',
      'Full-Screen TV Display URL',
    ],
    active: true,
    updatedAt: Date.now(),
  },
  {
    id: 'pkg_professional',
    name: 'PROFESSIONAL',
    priceInr: 1999,
    durationDays: 1,
    maxTeams: 16,
    maxPlayers: 300,
    features: [
      'All 16 Broadcast Graphics (1920x1080)',
      'All 16 TV / LED Wall Screens',
      'Auto & Manual TV Screen Controller',
      'Sponsor Graphics & Custom Branding',
      'Priority Real-Time Cloud Sync',
    ],
    active: true,
    updatedAt: Date.now(),
  },
  {
    id: 'pkg_premium',
    name: 'PREMIUM',
    priceInr: 2999,
    durationDays: 1,
    maxTeams: 32,
    maxPlayers: 1000,
    features: [
      'Unlimited-Feel Scale (32 Teams / 1000 Players)',
      'Multiple Tournaments per Rental',
      'Dedicated Customer Login & Data Isolation',
      'All 16 Broadcast + All 16 LED Wall Displays',
      'Full Rental History & Live Operator Support',
    ],
    active: true,
    updatedAt: Date.now(),
  },
];
