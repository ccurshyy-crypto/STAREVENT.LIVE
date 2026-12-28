import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Gavel,
  History,
  Lock,
  Maximize2,
  Minus,
  Monitor,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Trash2,
  Trophy,
  Tv,
  Undo2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AUCTION_BROADCAST_SCREENS,
  AUCTION_TV_SCREENS,
  AuctionBroadcastScreen,
  AuctionRoomState,
  AuctionTournamentStatus,
  AuctionUndoSnapshot,
} from '../../types/auctionSystem';
import {
  DEFAULT_PLAYER_SILHOUETTE,
  DEFAULT_TEAM_CREST,
  STAR_EVENT_DEFAULT_LOGO,
  computeAllTeamMetrics,
  computeAuctionStats,
  formatPoints,
  generateAuctionId,
  getAuctionBroadcastUrl,
  getAuctionTvUrl,
  sanitizeAuctionId,
  validateBidAmount,
  validatePlayerSale,
} from '../../lib/auctionPointsEngine';
import {
  LocalTournamentIndexItem,
  readTournamentIndex,
  removeFromTournamentIndex,
  upsertTournamentIndex,
  useAuctionSystemRoom,
} from '../../lib/auctionSystemStore';
import { AuctionBroadcastStage } from './AuctionBroadcastStage';
import { AuctionTvStage } from './AuctionTvStage';
import { AuctionPlayersTab, AuctionTeamsTab, compressImageFile } from './AuctionRosterTabs';

interface AuctionControllerAppProps {
  uid: string;
  adminGrantedAccess?: boolean;
  onToast: (msg: string) => void;
}

type ControllerTab =
  | 'live'
  | 'tournaments'
  | 'teams'
  | 'players'
  | 'broadcast'
  | 'tv'
  | 'history';

function pushUndoSnapshot(prev: AuctionRoomState, label: string): AuctionUndoSnapshot[] {
  const snap: AuctionUndoSnapshot = {
    capturedAt: Date.now(),
    label,
    players: prev.players.map((p) => ({ ...p })),
    bid: { ...prev.bid },
    activePlayerId: prev.activePlayerId,
    broadcastScreen: prev.broadcastScreen,
    tvActiveScreen: prev.tv.activeScreen,
  };
  return [snap, ...(prev.undoStack || [])].slice(0, 25);
}

export function AuctionControllerApp({
  uid,
  adminGrantedAccess = false,
  onToast,
}: AuctionControllerAppProps) {
  const ownerId = sanitizeAuctionId(uid || 'STAR-OWNER');
  const [tournaments, setTournaments] = useState<LocalTournamentIndexItem[]>(() => {
    const saved = readTournamentIndex(ownerId);
    if (saved.length > 0) return saved;
    return [
      {
        auctionId: ownerId,
        name: 'STAR EVENT LIVE CRICKET AUCTION',
        season: 'SEASON 2026',
        status: 'upcoming',
        auctionDate: new Date().toISOString().slice(0, 10),
        updatedAt: Date.now(),
        ownerUserId: ownerId,
      },
    ];
  });

  const [activeAuctionId, setActiveAuctionId] = useState<string>(
    () => tournaments[0]?.auctionId || ownerId
  );
  const [activeTab, setActiveTab] = useState<ControllerTab>('live');
  const [manualBidInput, setManualBidInput] = useState('');
  const [startingBidInput, setStartingBidInput] = useState('');
  const [customIncInput, setCustomIncInput] = useState('100');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'broadcast' | 'tv'>('broadcast');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Sync tournament list from server (enforces customer data isolation)
  useEffect(() => {
    let active = true;
    fetch(`/api/auction-system/rooms?owner=${encodeURIComponent(ownerId)}`, {
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then(
        (data: {
          ok?: boolean;
          rooms?: Array<{
            auctionId: string;
            tournamentName: string;
            season: string;
            status: string;
            updatedAt: number;
            ownerUserId: string;
            tournament?: { auctionDate?: string };
          }>;
          rentals?: Array<{ auctionId: string; expired?: boolean }>;
        }) => {
          if (!active || !data?.ok) return;
          const serverItems: LocalTournamentIndexItem[] = (data.rooms || []).map((r) => ({
            auctionId: r.auctionId,
            name: r.tournamentName,
            season: r.season,
            status: r.status,
            auctionDate: r.tournament?.auctionDate || new Date().toISOString().slice(0, 10),
            updatedAt: r.updatedAt,
            ownerUserId: r.ownerUserId || ownerId,
          }));
          if (serverItems.length > 0) {
            setTournaments((prev) => {
              const map = new Map<string, LocalTournamentIndexItem>();
              for (const p of prev) map.set(sanitizeAuctionId(p.auctionId), p);
              for (const s of serverItems) map.set(sanitizeAuctionId(s.auctionId), s);
              return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
            });
          }
        }
      )
      .catch(() => {
        // Offline safe
      });
    return () => {
      active = false;
    };
  }, [ownerId]);

  const { state, connected, rentalInfo, rentalBlockedError, updateRoom } = useAuctionSystemRoom({
    auctionId: activeAuctionId,
    ownerUserId: ownerId,
    mode: 'controller',
  });

  // Keep increment input synced with room state when switching tournaments
  useEffect(() => {
    setCustomIncInput(String(state.bid.customIncrement || 100));
  }, [state.auctionId, state.bid.customIncrement]);

  const teamMetrics = useMemo(
    () => computeAllTeamMetrics(state.teams, state.players),
    [state.teams, state.players]
  );
  const stats = useMemo(
    () => computeAuctionStats(state.teams, state.players),
    [state.teams, state.players]
  );

  const activePlayerIndex = useMemo(
    () => state.players.findIndex((p) => p.id === state.activePlayerId),
    [state.activePlayerId, state.players]
  );
  const activePlayer =
    (activePlayerIndex >= 0 ? state.players[activePlayerIndex] : state.players[0]) || null;

  const selectedBidderTeam = useMemo(
    () => state.teams.find((t) => t.id === state.bid.highestBidderTeamId) || null,
    [state.bid.highestBidderTeamId, state.teams]
  );

  const isExpiredBlocked = Boolean(rentalBlockedError && !adminGrantedAccess);

  const copyUrl = (url: string) => {
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedUrl(url);
    onToast('URL copied to clipboard!');
    window.setTimeout(() => setCopiedUrl((c) => (c === url ? null : c)), 1800);
  };

  /* ==================== LIVE AUCTION ACTIONS ==================== */

  const selectPlayerById = (playerId: string) => {
    const target = state.players.find((p) => p.id === playerId);
    if (!target) return;
    updateRoom((prev) => ({
      ...prev,
      activePlayerId: target.id,
      broadcastScreen: 'live',
      bid: {
        ...prev.bid,
        playerId: target.id,
        currentBid: target.status === 'sold' ? target.soldPoints : target.customBasePoints,
        startingBid: target.customBasePoints,
        previousBid: target.customBasePoints,
        highestBidderTeamId: target.soldToTeamId || '',
        highestBidderTeamName: target.soldToTeamName || '',
        bidStarted: false,
        bidCount: 0,
        lastEventType:
          target.status === 'sold'
            ? 'sold'
            : target.status === 'unsold'
            ? 'unsold'
            : 'none',
        lastEventPlayerName: target.name,
        lastEventTeamName: target.soldToTeamName || '',
        lastEventPoints: target.soldPoints || target.customBasePoints,
      },
      tv:
        prev.tv.mode === 'auto'
          ? { ...prev.tv, activeScreen: 'main' }
          : prev.tv,
    }));
    setStartingBidInput(String(target.customBasePoints));
    setManualBidInput(String(target.customBasePoints));
  };

  const handlePrevNext = (dir: -1 | 1) => {
    if (state.players.length === 0) return;
    const base = activePlayerIndex >= 0 ? activePlayerIndex : 0;
    const nextIdx = (base + dir + state.players.length) % state.players.length;
    selectPlayerById(state.players[nextIdx].id);
  };

  const handleStartAuction = () => {
    updateRoom((prev) => ({
      ...prev,
      tournament: { ...prev.tournament, status: 'live' },
      broadcastScreen: 'live',
      tv: { ...prev.tv, activeScreen: 'main', mode: 'auto' },
      history: [
        {
          id: `h_${Date.now()}`,
          timestamp: Date.now(),
          type: 'STATUS',
          note: `Auction STARTED for ${prev.tournament.name}`,
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    onToast('Auction is now LIVE!');
  };

  const handleStartBidding = () => {
    if (!activePlayer) {
      onToast('Select a player first.');
      return;
    }
    if (activePlayer.status === 'sold') {
      onToast(`${activePlayer.name} is already SOLD. Select another player.`);
      return;
    }
    const startVal = Math.max(
      0,
      Math.floor(Number(startingBidInput || activePlayer.customBasePoints) || 0)
    );
    updateRoom((prev) => ({
      ...prev,
      undoStack: pushUndoSnapshot(prev, `Start bidding: ${activePlayer.name}`),
      tournament: { ...prev.tournament, status: 'live' },
      players: prev.players.map((p) =>
        p.id === activePlayer.id && p.status !== 'sold' ? { ...p, status: 'live' } : p
      ),
      broadcastScreen: 'live',
      bid: {
        ...prev.bid,
        playerId: activePlayer.id,
        startingBid: startVal,
        currentBid: startVal,
        previousBid: startVal,
        highestBidderTeamId: '',
        highestBidderTeamName: '',
        bidStarted: true,
        bidCount: 0,
        lastEventType: 'start',
        lastEventAt: Date.now(),
        lastEventPlayerName: activePlayer.name,
        lastEventPoints: startVal,
      },
      history: [
        {
          id: `h_${Date.now()}`,
          timestamp: Date.now(),
          type: 'START',
          playerId: activePlayer.id,
          playerName: activePlayer.name,
          points: startVal,
          note: `Bidding started at ${formatPoints(startVal)} points`,
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    setManualBidInput(String(startVal));
    onToast(`Bidding started at ${formatPoints(startVal)} points.`);
  };

  const applyCustomIncrement = (val: string) => {
    setCustomIncInput(val);
    const num = Math.max(1, Math.floor(Number(val) || 0));
    if (num > 0) {
      updateRoom((prev) => ({
        ...prev,
        bid: { ...prev.bid, customIncrement: num },
      }));
    }
  };

  const adjustBid = (delta: number, overrideTeamId?: string) => {
    if (!activePlayer) {
      onToast('Select a player first.');
      return;
    }
    if (activePlayer.status === 'sold') {
      onToast(`${activePlayer.name} is already SOLD.`);
      return;
    }
    const baseCurrent =
      state.bid.currentBid > 0 ? state.bid.currentBid : activePlayer.customBasePoints;
    const nextBid = Math.max(0, baseCurrent + delta);
    const teamId = overrideTeamId ?? state.bid.highestBidderTeamId;
    const team = state.teams.find((t) => t.id === teamId) || null;
    const check = validateBidAmount(nextBid, team, state.players);
    if (!check.ok) {
      onToast(check.error || 'Invalid bid.');
      return;
    }
    updateRoom((prev) => ({
      ...prev,
      undoStack: pushUndoSnapshot(prev, `Bid ${formatPoints(nextBid)}`),
      bid: {
        ...prev.bid,
        playerId: activePlayer.id,
        previousBid: baseCurrent,
        currentBid: nextBid,
        bidStarted: true,
        bidCount: prev.bid.bidCount + 1,
        bidFlashNonce: prev.bid.bidFlashNonce + 1,
        highestBidderTeamId: team ? team.id : prev.bid.highestBidderTeamId,
        highestBidderTeamName: team ? team.name : prev.bid.highestBidderTeamName,
        lastEventType: 'bid',
        lastEventAt: Date.now(),
        lastEventPlayerName: activePlayer.name,
        lastEventTeamName: team ? team.name : prev.bid.highestBidderTeamName,
        lastEventPoints: nextBid,
      },
      history: [
        {
          id: `h_${Date.now()}`,
          timestamp: Date.now(),
          type: 'BID',
          playerId: activePlayer.id,
          playerName: activePlayer.name,
          teamId: team?.id,
          teamName: team?.name,
          points: nextBid,
          note: `${team ? team.name : 'Bid'} → ${formatPoints(nextBid)} PTS`,
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    setManualBidInput(String(nextBid));
  };

  const handleManualBidSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!activePlayer) return;
    const parsed = Math.floor(Number(manualBidInput));
    if (!Number.isFinite(parsed) || parsed < 0) {
      onToast('Enter a valid non-negative points value.');
      return;
    }
    const check = validateBidAmount(parsed, selectedBidderTeam, state.players);
    if (!check.ok) {
      onToast(check.error || 'Invalid manual bid.');
      return;
    }
    updateRoom((prev) => ({
      ...prev,
      undoStack: pushUndoSnapshot(prev, `Manual bid ${formatPoints(parsed)}`),
      bid: {
        ...prev.bid,
        playerId: activePlayer.id,
        previousBid: prev.bid.currentBid,
        currentBid: parsed,
        bidStarted: true,
        bidCount: prev.bid.bidCount + 1,
        bidFlashNonce: prev.bid.bidFlashNonce + 1,
        lastEventType: 'bid',
        lastEventAt: Date.now(),
        lastEventPlayerName: activePlayer.name,
        lastEventPoints: parsed,
      },
      history: [
        {
          id: `h_${Date.now()}`,
          timestamp: Date.now(),
          type: 'BID',
          playerId: activePlayer.id,
          playerName: activePlayer.name,
          teamId: selectedBidderTeam?.id,
          teamName: selectedBidderTeam?.name,
          points: parsed,
          note: `Manual bid set to ${formatPoints(parsed)} PTS`,
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    onToast(`Current bid updated to ${formatPoints(parsed)} points.`);
  };

  const handleSelectBiddingTeam = (teamId: string) => {
    const team = state.teams.find((t) => t.id === teamId);
    if (!team) return;
    const bidAmt =
      state.bid.currentBid > 0
        ? state.bid.currentBid
        : activePlayer?.customBasePoints || 0;
    const check = validateBidAmount(bidAmt, team, state.players);
    if (!check.ok) {
      onToast(check.error || 'Team does not have enough points.');
      return;
    }
    updateRoom((prev) => ({
      ...prev,
      bid: {
        ...prev.bid,
        highestBidderTeamId: team.id,
        highestBidderTeamName: team.name,
        lastEventTeamName: team.name,
        bidFlashNonce: prev.bid.bidFlashNonce + 1,
      },
    }));
  };

  const handleResetBid = () => {
    if (!activePlayer) return;
    const base = activePlayer.customBasePoints;
    updateRoom((prev) => ({
      ...prev,
      undoStack: pushUndoSnapshot(prev, `Reset bid: ${activePlayer.name}`),
      bid: {
        ...prev.bid,
        currentBid: base,
        previousBid: base,
        highestBidderTeamId: '',
        highestBidderTeamName: '',
        bidCount: 0,
        lastEventType: 'reset',
        lastEventAt: Date.now(),
      },
    }));
    setManualBidInput(String(base));
    onToast('Bid reset to player base points.');
  };

  const handleSold = () => {
    const finalPoints =
      state.bid.currentBid > 0 ? state.bid.currentBid : activePlayer?.customBasePoints || 0;
    const check = validatePlayerSale(activePlayer, selectedBidderTeam, finalPoints, state.players);
    if (!check.ok || !activePlayer || !selectedBidderTeam) {
      onToast(check.error || 'Cannot mark SOLD.');
      return;
    }
    const now = Date.now();
    updateRoom((prev) => ({
      ...prev,
      undoStack: pushUndoSnapshot(
        prev,
        `SOLD ${activePlayer.name} to ${selectedBidderTeam.name}`
      ),
      players: prev.players.map((p) =>
        p.id === activePlayer.id
          ? {
              ...p,
              status: 'sold',
              soldPoints: finalPoints,
              soldToTeamId: selectedBidderTeam.id,
              soldToTeamName: selectedBidderTeam.name,
              soldAt: now,
            }
          : p
      ),
      bid: {
        ...prev.bid,
        currentBid: finalPoints,
        hammerStrikeNonce: prev.bid.hammerStrikeNonce + 1,
        lastEventType: 'sold',
        lastEventAt: now,
        lastEventPlayerName: activePlayer.name,
        lastEventTeamName: selectedBidderTeam.name,
        lastEventPoints: finalPoints,
      },
      broadcastScreen: 'live',
      tv: prev.tv.mode === 'auto' ? { ...prev.tv, activeScreen: 'main' } : prev.tv,
      history: [
        {
          id: `h_${now}`,
          timestamp: now,
          type: 'SOLD',
          playerId: activePlayer.id,
          playerName: activePlayer.name,
          teamId: selectedBidderTeam.id,
          teamName: selectedBidderTeam.name,
          points: finalPoints,
          note: `SOLD to ${selectedBidderTeam.name} for ${formatPoints(finalPoints)} PTS`,
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    onToast(
      `SOLD! ${activePlayer.name} → ${selectedBidderTeam.name} (${formatPoints(finalPoints)} PTS)`
    );
  };

  const handleUnsold = () => {
    if (!activePlayer) {
      onToast('Select a player first.');
      return;
    }
    if (activePlayer.status === 'sold') {
      onToast(`${activePlayer.name} is already SOLD. Undo first to mark UNSOLD.`);
      return;
    }
    const now = Date.now();
    updateRoom((prev) => ({
      ...prev,
      undoStack: pushUndoSnapshot(prev, `UNSOLD ${activePlayer.name}`),
      players: prev.players.map((p) =>
        p.id === activePlayer.id
          ? { ...p, status: 'unsold', soldPoints: 0, soldToTeamId: '', soldToTeamName: '' }
          : p
      ),
      bid: {
        ...prev.bid,
        hammerStrikeNonce: prev.bid.hammerStrikeNonce + 1,
        highestBidderTeamId: '',
        highestBidderTeamName: '',
        lastEventType: 'unsold',
        lastEventAt: now,
        lastEventPlayerName: activePlayer.name,
        lastEventTeamName: '',
        lastEventPoints: 0,
      },
      broadcastScreen: 'live',
      tv: prev.tv.mode === 'auto' ? { ...prev.tv, activeScreen: 'main' } : prev.tv,
      history: [
        {
          id: `h_${now}`,
          timestamp: now,
          type: 'UNSOLD',
          playerId: activePlayer.id,
          playerName: activePlayer.name,
          note: `${activePlayer.name} marked UNSOLD (0 points deducted)`,
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    onToast(`${activePlayer.name} marked UNSOLD.`);
  };

  const handleUndo = () => {
    const last = state.undoStack?.[0];
    if (!last) {
      onToast('Nothing to undo.');
      return;
    }
    updateRoom((prev) => ({
      ...prev,
      players: last.players,
      bid: { ...last.bid, bidFlashNonce: prev.bid.bidFlashNonce + 1 },
      activePlayerId: last.activePlayerId,
      broadcastScreen: last.broadcastScreen,
      tv: { ...prev.tv, activeScreen: last.tvActiveScreen },
      undoStack: prev.undoStack.slice(1),
      history: [
        {
          id: `h_${Date.now()}`,
          timestamp: Date.now(),
          type: 'UNDO',
          note: `Undid: ${last.label}`,
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    onToast(`Undid: ${last.label}`);
  };

  const handleResetCurrentAuction = () => {
    updateRoom((prev) => ({
      ...prev,
      undoStack: pushUndoSnapshot(prev, 'Reset entire auction'),
      tournament: { ...prev.tournament, status: 'upcoming' },
      players: prev.players.map((p) => ({
        ...p,
        status: 'pending',
        soldPoints: 0,
        soldToTeamId: '',
        soldToTeamName: '',
      })),
      bid: {
        ...prev.bid,
        currentBid: 0,
        previousBid: 0,
        highestBidderTeamId: '',
        highestBidderTeamName: '',
        bidStarted: false,
        bidCount: 0,
        lastEventType: 'reset',
        lastEventAt: Date.now(),
      },
      history: [
        {
          id: `h_${Date.now()}`,
          timestamp: Date.now(),
          type: 'RESET',
          note: 'All player sales & active bids reset (teams/players preserved).',
        },
        ...prev.history.slice(0, 199),
      ],
    }));
    setConfirmResetOpen(false);
    onToast('Auction reset complete. Teams & players preserved.');
  };

  /* ==================== RENTAL EXPIRED GATE ==================== */

  if (isExpiredBlocked) {
    return (
      <div className="rounded-2xl bg-gradient-to-br from-[#0b0406] via-[#22070c] to-[#0b0406] border-2 border-red-500/70 p-10 text-center space-y-5 text-white">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-red-600/20 border-2 border-red-500 flex items-center justify-center">
          <Lock className="w-8 h-8 text-red-400" />
        </div>
        <div className="text-xs font-black tracking-[0.28em] text-[#facc15] uppercase">
          STAR EVENT LIVE • RENTAL ACCESS
        </div>
        <h2 className="text-3xl font-black uppercase">Auction Rental Expired</h2>
        <p className="text-sm text-amber-100/85 max-w-xl mx-auto">
          {rentalBlockedError} All teams, players, sold records, and auction history are safely
          preserved. Please contact Star Event Live Admin to reactivate this Auction ID (
          <span className="font-mono font-bold text-[#fde047]">{activeAuctionId}</span>).
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <a
            href={getAuctionBroadcastUrl(activeAuctionId, 'summary')}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/50 text-xs font-bold text-[#fde047] flex items-center gap-2"
          >
            <ExternalLink className="w-4 h-4" /> View Preserved Summary
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#070304] via-[#130609] to-[#070304] border border-[#f59e0b]/45 text-white shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
      {/* Top IPL-Style Black/Red/Gold Header */}
      <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#090406] via-[#26080e] to-[#090406] border-b border-[#f59e0b]/45 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src={state.tournament.logo || STAR_EVENT_DEFAULT_LOGO}
            alt="Star Event Live"
            className="w-12 h-12 rounded-xl object-contain bg-black border-2 border-[#facc15] p-1 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black tracking-[0.28em] text-[#facc15] uppercase">
                STAR EVENT LIVE
              </span>
              <span className="px-2 py-0.5 rounded bg-red-600/30 border border-red-500/50 text-[10px] font-black text-red-200 uppercase">
                {state.tournament.status}
              </span>
              {connected && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400">
                  <Radio className="w-3 h-3" /> SYNCED
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-black uppercase truncate">
              {state.tournament.name}
            </h2>
            <div className="text-[11px] font-mono font-bold text-amber-200/80">
              AUCTION ID: {state.auctionId} • {state.tournament.season}
              {rentalInfo ? ` • PLAN: ${rentalInfo.packageName} (EXP ${rentalInfo.expiryDate})` : ''}
            </div>
          </div>
        </div>

        {/* Active Tournament Switcher & Quick Links */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeAuctionId}
            onChange={(e) => setActiveAuctionId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-black/80 border border-[#f59e0b]/50 text-xs font-bold text-[#fde047] focus:outline-none max-w-[220px]"
          >
            {tournaments.map((t) => (
              <option key={t.auctionId} value={t.auctionId}>
                {t.name} ({t.auctionId})
              </option>
            ))}
          </select>
          <a
            href={getAuctionBroadcastUrl(activeAuctionId, 'live')}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 rounded-xl bg-black/70 hover:bg-[#dc2626]/30 border border-[#f59e0b]/50 text-[11px] font-black text-amber-100 uppercase flex items-center gap-1.5"
          >
            <Monitor className="w-3.5 h-3.5 text-[#facc15]" /> Broadcast
          </a>
          <a
            href={getAuctionTvUrl(activeAuctionId, 'main')}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#b91c1c] border border-[#facc15]/75 text-[11px] font-black text-white uppercase flex items-center gap-1.5"
          >
            <Tv className="w-3.5 h-3.5" /> Open TV Wall
          </a>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-white/10 flex flex-wrap gap-1.5 bg-black/40">
        {(
          [
            ['live', 'Live Controller', Gavel],
            ['tournaments', 'Tournaments', Trophy],
            ['teams', `Teams (${state.teams.length})`, Users],
            ['players', `Players (${state.players.length})`, Users],
            ['broadcast', 'Broadcast Graphics (16)', Monitor],
            ['tv', 'TV / LCD Wall Display', Tv],
            ['history', 'History', History],
          ] as Array<[ControllerTab, string, typeof Gavel]>
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wide flex items-center gap-1.5 transition-all ${
              activeTab === id
                ? 'bg-gradient-to-r from-[#dc2626] to-[#991b1b] text-white border border-[#facc15]'
                : 'bg-black/60 text-amber-200/80 border border-white/10 hover:border-[#f59e0b]/45'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* Body Area */}
      <div className="p-4 sm:p-6">
        {/* ==================== 1. LIVE AUCTION CONTROLLER ==================== */}
        {activeTab === 'live' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Left Operator Controls (7 cols) */}
            <div className="xl:col-span-7 space-y-4">
              {/* KPI Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <MiniKpi label="Sold" value={String(stats.soldCount)} color="text-emerald-400" />
                <MiniKpi label="Unsold" value={String(stats.unsoldCount)} color="text-red-400" />
                <MiniKpi label="Used Points" value={formatPoints(stats.totalUsedPoints)} color="text-amber-300" />
                <MiniKpi label="Remaining" value={formatPoints(stats.totalRemainingPoints)} color="text-[#facc15]" />
              </div>

              {/* Player Selector & Action Bar */}
              <div className="rounded-2xl bg-[#120709] border border-[#f59e0b]/40 p-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePrevNext(-1)}
                    className="px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/40 hover:border-[#facc15] text-xs font-bold flex items-center gap-1"
                  >
                    <ChevronLeft className="w-4 h-4" /> Prev
                  </button>
                  <select
                    value={activePlayer?.id || ''}
                    onChange={(e) => selectPlayerById(e.target.value)}
                    className="flex-1 min-w-[180px] px-3 py-2.5 rounded-xl bg-black/80 border border-[#f59e0b]/50 text-xs font-black uppercase text-white"
                  >
                    {state.players.length === 0 && <option value="">No players added yet</option>}
                    {state.players.map((p) => (
                      <option key={p.id} value={p.id}>
                        #{p.number} {p.name} ({p.status.toUpperCase()}) — Base{' '}
                        {formatPoints(p.customBasePoints)} PTS
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handlePrevNext(1)}
                    className="px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/40 hover:border-[#facc15] text-xs font-bold flex items-center gap-1"
                  >
                    Next <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Active Player Banner */}
                {activePlayer ? (
                  <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-xl bg-black/65 border border-[#f59e0b]/30">
                    <img
                      src={activePlayer.photo || DEFAULT_PLAYER_SILHOUETTE}
                      alt={activePlayer.name}
                      className="w-16 h-20 rounded-xl object-cover object-top border-2 border-[#facc15]"
                    />
                    <div className="flex-1 min-w-[160px]">
                      <div className="text-[11px] font-black text-red-400 uppercase">
                        #{activePlayer.number} • {activePlayer.category} •{' '}
                        <span className="text-[#fde047]">{activePlayer.status.toUpperCase()}</span>
                      </div>
                      <div className="text-xl font-black text-white uppercase leading-tight">
                        {activePlayer.name}
                      </div>
                      <div className="text-xs font-bold text-amber-200/80 mt-0.5">
                        BASE POINTS:{' '}
                        <span className="text-[#fde047] tabular-nums">
                          {formatPoints(activePlayer.customBasePoints)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-black text-amber-300 uppercase tracking-widest">
                        CURRENT BID
                      </div>
                      <div className="text-3xl sm:text-4xl font-black text-[#fde047] tabular-nums leading-none">
                        {formatPoints(
                          activePlayer.status === 'sold'
                            ? activePlayer.soldPoints
                            : state.bid.currentBid || activePlayer.customBasePoints
                        )}
                      </div>
                      <div className="text-[10px] font-bold text-red-300 uppercase mt-0.5">
                        {selectedBidderTeam ? selectedBidderTeam.name : 'NO BIDDER SELECTED'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 text-center rounded-xl bg-black/50 border border-dashed border-[#f59e0b]/35 text-xs font-bold text-amber-200/75">
                    Add teams and players first, then select a player to start live bidding.
                  </div>
                )}

                {/* Start Auction / Start Bidding / Reset Bid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={handleStartAuction}
                    className="py-2.5 rounded-xl bg-gradient-to-r from-[#f59e0b] to-[#d97706] text-black text-xs font-black uppercase flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-4 h-4" /> Start Auction
                  </button>
                  <button
                    type="button"
                    onClick={handleStartBidding}
                    className="py-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#991b1b] border border-[#facc15]/60 text-white text-xs font-black uppercase flex items-center justify-center gap-1.5"
                  >
                    <Gavel className="w-4 h-4" /> Start Bidding
                  </button>
                  <button
                    type="button"
                    onClick={handleResetBid}
                    className="py-2.5 rounded-xl bg-black/75 border border-white/20 hover:border-amber-400 text-amber-200 text-xs font-black uppercase flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" /> Reset Bid
                  </button>
                </div>

                {/* Custom Bid Increment + Increase/Decrease + Manual Bid Entry */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl bg-black/60 border border-[#f59e0b]/30 p-3 space-y-2">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-[#facc15]">
                      Custom Bid Increment (PTS)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        value={customIncInput}
                        onChange={(e) => applyCustomIncrement(e.target.value)}
                        className="w-24 px-2.5 py-2 rounded-lg bg-black border border-[#f59e0b]/50 text-sm font-black text-[#fde047] tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => adjustBid(-(state.bid.customIncrement || 100))}
                        className="flex-1 py-2 rounded-lg bg-black border border-red-500/50 hover:bg-red-600/25 text-red-300 text-xs font-black flex items-center justify-center gap-1"
                      >
                        <Minus className="w-4 h-4" /> -{formatPoints(state.bid.customIncrement)}
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustBid(state.bid.customIncrement || 100)}
                        className="flex-1 py-2 rounded-lg bg-gradient-to-r from-[#facc15] to-[#eab308] text-black text-xs font-black flex items-center justify-center gap-1"
                      >
                        <Plus className="w-4 h-4" /> +{formatPoints(state.bid.customIncrement)}
                      </button>
                    </div>
                  </div>

                  <form
                    onSubmit={handleManualBidSubmit}
                    className="rounded-xl bg-black/60 border border-[#f59e0b]/30 p-3 space-y-2"
                  >
                    <label className="block text-[10px] font-black uppercase tracking-wider text-amber-200">
                      Manual Bid Amount (Points Only)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={0}
                        value={manualBidInput}
                        onChange={(e) => setManualBidInput(e.target.value)}
                        placeholder="Enter exact points"
                        className="flex-1 px-2.5 py-2 rounded-lg bg-black border border-[#f59e0b]/50 text-sm font-black text-white tabular-nums"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-[#dc2626] hover:bg-[#ef4444] text-xs font-black uppercase"
                      >
                        Set
                      </button>
                    </div>
                  </form>
                </div>

                {/* Bidding Team Selector Grid */}
                <div className="space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-[#facc15]">
                    Select Highest Bidding Team (Click to assign bid)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {teamMetrics.map((m) => {
                      const isSelected = state.bid.highestBidderTeamId === m.team.id;
                      const currentTarget =
                        state.bid.currentBid > 0
                          ? state.bid.currentBid
                          : activePlayer?.customBasePoints || 0;
                      const canAfford = m.remainingPoints >= currentTarget;
                      return (
                        <button
                          key={m.team.id}
                          type="button"
                          disabled={!canAfford}
                          onClick={() => handleSelectBiddingTeam(m.team.id)}
                          className={`p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 ${
                            isSelected
                              ? 'bg-[#dc2626]/30 border-2 border-[#facc15]'
                              : canAfford
                              ? 'bg-black/65 border-[#f59e0b]/30 hover:border-[#facc15]'
                              : 'bg-black/35 border-white/10 opacity-45 cursor-not-allowed'
                          }`}
                        >
                          <img
                            src={m.team.logo || DEFAULT_TEAM_CREST}
                            alt={m.team.name}
                            className="w-9 h-9 rounded-lg object-contain bg-black p-0.5 border border-[#f59e0b]/40 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white uppercase truncate">
                              {m.team.name}
                            </div>
                            <div className="text-[10px] font-bold text-[#fde047] tabular-nums">
                              REM: {formatPoints(m.remainingPoints)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                    {teamMetrics.length === 0 && (
                      <div className="col-span-full text-xs text-amber-200/70 py-3">
                        Add teams in the Teams tab to enable bidding.
                      </div>
                    )}
                  </div>
                </div>

                {/* SOLD / UNSOLD / UNDO / RESET AUCTION */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={handleSold}
                    className="py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 border-2 border-[#facc15] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-5 h-5" /> SOLD
                  </button>
                  <button
                    type="button"
                    onClick={handleUnsold}
                    className="py-3.5 rounded-xl bg-gradient-to-r from-red-700 to-red-800 hover:from-red-600 hover:to-red-700 border-2 border-red-400 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="w-5 h-5" /> UNSOLD
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="py-3.5 rounded-xl bg-black/80 hover:bg-amber-500/20 border border-[#f59e0b]/60 text-[#fde047] text-xs font-black uppercase flex items-center justify-center gap-1.5"
                  >
                    <Undo2 className="w-4 h-4" /> Undo ({state.undoStack?.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    className="py-3.5 rounded-xl bg-black/80 hover:bg-red-600/25 border border-red-500/45 text-red-300 text-xs font-black uppercase flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" /> Reset All
                  </button>
                </div>
              </div>
            </div>

            {/* Right Live Preview & Quick Screen Switcher (5 cols) */}
            <div className="xl:col-span-5 space-y-4">
              <div className="rounded-2xl bg-[#120709] border border-[#f59e0b]/45 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewMode('broadcast')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase ${
                        previewMode === 'broadcast'
                          ? 'bg-[#dc2626] text-white border border-[#facc15]'
                          : 'bg-black/60 text-amber-200 border border-white/10'
                      }`}
                    >
                      Broadcast Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode('tv')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase ${
                        previewMode === 'tv'
                          ? 'bg-[#dc2626] text-white border border-[#facc15]'
                          : 'bg-black/60 text-amber-200 border border-white/10'
                      }`}
                    >
                      TV Wall Preview
                    </button>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-[#facc15]">
                    1920 × 1080 LIVE
                  </span>
                </div>
                <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-[#f59e0b]/40 bg-black">
                  {previewMode === 'broadcast' ? (
                    <AuctionBroadcastStage state={state} screen={state.broadcastScreen} previewBg />
                  ) : (
                    <AuctionTvStage state={state} screen="main" />
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['live', 'intro', 'bid', 'sold', 'unsold', 'purse', 'squad', 'top5', 'break'] as AuctionBroadcastScreen[]).map(
                    (scr) => (
                      <button
                        key={scr}
                        type="button"
                        onClick={() =>
                          updateRoom((prev) => ({
                            ...prev,
                            broadcastScreen: scr,
                          }))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                          state.broadcastScreen === scr
                            ? 'bg-[#facc15] text-black'
                            : 'bg-black/70 border border-white/15 text-amber-200'
                        }`}
                      >
                        {scr}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Recent Auction History Feed */}
              <div className="rounded-2xl bg-[#100608] border border-[#f59e0b]/35 p-4 space-y-2.5 max-h-[260px] overflow-y-auto">
                <div className="text-xs font-black uppercase tracking-wider text-[#facc15]">
                  Recent Auction Activity
                </div>
                {state.history.slice(0, 10).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 py-1.5 border-b border-white/10 text-xs"
                  >
                    <div className="truncate text-amber-100">
                      <span
                        className={`font-black mr-2 ${
                          entry.type === 'SOLD'
                            ? 'text-emerald-400'
                            : entry.type === 'UNSOLD'
                            ? 'text-red-400'
                            : 'text-[#facc15]'
                        }`}
                      >
                        {entry.type}
                      </span>
                      {entry.note}
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
                {state.history.length === 0 && (
                  <div className="text-xs text-amber-200/60 py-4 text-center">
                    No activity recorded yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. TOURNAMENT MANAGEMENT ==================== */}
        {activeTab === 'tournaments' && (
          <TournamentManagerTab
            ownerId={ownerId}
            tournaments={tournaments}
            setTournaments={setTournaments}
            activeAuctionId={activeAuctionId}
            setActiveAuctionId={setActiveAuctionId}
            state={state}
            updateRoom={updateRoom}
            onToast={onToast}
          />
        )}

        {/* ==================== 3. TEAM MANAGEMENT ==================== */}
        {activeTab === 'teams' && (
          <AuctionTeamsTab state={state} updateRoom={updateRoom} onToast={onToast} />
        )}

        {/* ==================== 4. PLAYER MANAGEMENT ==================== */}
        {activeTab === 'players' && (
          <AuctionPlayersTab
            state={state}
            updateRoom={updateRoom}
            onSelectForAuction={(playerId) => {
              selectPlayerById(playerId);
              setActiveTab('live');
            }}
            onToast={onToast}
          />
        )}

        {/* ==================== 5. BROADCAST GRAPHICS (16 OBS/vMix URLS) ==================== */}
        {activeTab === 'broadcast' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#120709] border border-[#f59e0b]/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black uppercase tracking-wider text-[#facc15]">
                  OBS &amp; vMix Broadcast Graphics URLs (1920×1080 Transparent)
                </h3>
                <p className="text-xs text-amber-100/75 mt-0.5">
                  Paste any URL into OBS Browser Source or vMix Web Browser (1920×1080). Zero nav,
                  zero scrollbars, instant real-time sync.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-[#fde047] cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.broadcastOverlayVisible}
                  onChange={(e) =>
                    updateRoom((prev) => ({
                      ...prev,
                      broadcastOverlayVisible: e.target.checked,
                    }))
                  }
                  className="accent-[#facc15]"
                />
                Show Top Brand Bug
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {AUCTION_BROADCAST_SCREENS.map((item) => {
                const url = getAuctionBroadcastUrl(activeAuctionId, item.id);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#100608] border border-[#f59e0b]/35 p-4 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-black text-white uppercase">{item.label}</div>
                        <div className="text-[11px] text-amber-200/70">{item.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateRoom((prev) => ({ ...prev, broadcastScreen: item.id }))
                        }
                        className="px-2.5 py-1 rounded bg-[#dc2626]/80 text-[10px] font-black uppercase shrink-0"
                      >
                        Push Live
                      </button>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <input
                        readOnly
                        value={url}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/80 border border-white/15 font-mono text-[11px] text-[#fde047]"
                      />
                      <button
                        type="button"
                        onClick={() => copyUrl(url)}
                        className="p-2 rounded-lg bg-black/70 border border-[#f59e0b]/40 text-amber-200"
                        title="Copy URL"
                      >
                        {copiedUrl === url ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 rounded-lg bg-black/70 border border-[#f59e0b]/40 text-amber-200"
                        title="Open in New Tab"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== 6. TV / LED WALL CONTROLLER ==================== */}
        {activeTab === 'tv' && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[#120709] border border-[#f59e0b]/45 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-[#facc15]">
                    TV / LCD / LED Wall Display Controller
                  </h3>
                  <p className="text-xs text-amber-100/75">
                    Separate full-screen 16:9 venue design (Black, Red &amp; Gold backdrop). Main URL
                    auto-switches with live events.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={getAuctionTvUrl(activeAuctionId, 'main')}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#991b1b] border border-[#facc15] text-xs font-black uppercase flex items-center gap-1.5"
                  >
                    <Tv className="w-4 h-4" /> Open TV Display
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      if (document.documentElement.requestFullscreen) {
                        void document.documentElement.requestFullscreen().catch(() => {});
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-black/70 border border-[#f59e0b]/50 text-xs font-black text-[#fde047] uppercase flex items-center gap-1.5"
                  >
                    <Maximize2 className="w-4 h-4" /> Fullscreen
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                <div className="rounded-xl bg-black/65 border border-white/10 p-3 space-y-1.5">
                  <div className="text-[10px] font-black uppercase text-[#facc15]">Screen Mode</div>
                  <div className="flex gap-2">
                    {(['auto', 'manual'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          updateRoom((prev) => ({
                            ...prev,
                            tv: { ...prev.tv, mode: m },
                          }))
                        }
                        className={`flex-1 py-1.5 rounded-lg text-xs font-black uppercase ${
                          state.tv.mode === m
                            ? 'bg-[#facc15] text-black'
                            : 'bg-black border border-white/15 text-amber-200'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-black/65 border border-white/10 p-3 space-y-1.5">
                  <div className="text-[10px] font-black uppercase text-[#facc15]">
                    Slide Duration (Sec)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={4}
                      max={120}
                      value={state.tv.screenDurationSec}
                      onChange={(e) =>
                        updateRoom((prev) => ({
                          ...prev,
                          tv: {
                            ...prev.tv,
                            screenDurationSec: Math.max(4, Math.min(120, Number(e.target.value) || 12)),
                          },
                        }))
                      }
                      className="w-20 px-2.5 py-1.5 rounded-lg bg-black border border-[#f59e0b]/40 text-xs font-black text-white"
                    />
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={state.tv.autoCycleEnabled}
                        onChange={(e) =>
                          updateRoom((prev) => ({
                            ...prev,
                            tv: { ...prev.tv, autoCycleEnabled: e.target.checked },
                          }))
                        }
                        className="accent-[#facc15]"
                      />
                      Auto Cycle
                    </label>
                  </div>
                </div>

                <div className="rounded-xl bg-black/65 border border-white/10 p-3 space-y-2">
                  <div className="text-[10px] font-black uppercase text-[#facc15]">Visibility</div>
                  <div className="flex flex-col gap-1 text-xs font-bold">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={state.tv.showSponsor}
                        onChange={(e) =>
                          updateRoom((prev) => ({
                            ...prev,
                            tv: { ...prev.tv, showSponsor: e.target.checked },
                          }))
                        }
                        className="accent-[#facc15]"
                      />
                      Show Sponsor
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={state.tv.showTeamLogo}
                        onChange={(e) =>
                          updateRoom((prev) => ({
                            ...prev,
                            tv: { ...prev.tv, showTeamLogo: e.target.checked },
                          }))
                        }
                        className="accent-[#facc15]"
                      />
                      Show Team Logo
                    </label>
                  </div>
                </div>

                <div className="rounded-xl bg-black/65 border border-white/10 p-3 space-y-1.5">
                  <div className="text-[10px] font-black uppercase text-[#facc15]">
                    Squad Team Focus
                  </div>
                  <select
                    value={state.tv.selectedSquadTeamId || state.selectedSquadTeamId}
                    onChange={(e) =>
                      updateRoom((prev) => ({
                        ...prev,
                        selectedSquadTeamId: e.target.value,
                        tv: { ...prev.tv, selectedSquadTeamId: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-[#f59e0b]/40 text-xs font-bold text-white"
                  >
                    {state.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Instant TV Screen Switch Buttons */}
              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                {AUCTION_TV_SCREENS.map((scr) => (
                  <button
                    key={scr.id}
                    type="button"
                    onClick={() =>
                      updateRoom((prev) => ({
                        ...prev,
                        tv: {
                          ...prev.tv,
                          activeScreen: scr.id,
                          mode: scr.id === 'main' ? 'auto' : 'manual',
                        },
                      }))
                    }
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase ${
                      state.tv.activeScreen === scr.id
                        ? 'bg-[#facc15] text-black'
                        : 'bg-black/75 border border-[#f59e0b]/35 text-amber-100 hover:border-[#facc15]'
                    }`}
                  >
                    {scr.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Single Full-Screen TV / LCD / LED Wall Display URL */}
            {(() => {
              const mainTvUrl = getAuctionTvUrl(activeAuctionId, 'main');
              return (
                <div className="rounded-2xl bg-gradient-to-r from-[#120709] via-[#1f080d] to-[#120709] border-2 border-[#f59e0b]/60 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-[#facc15] uppercase tracking-wider">
                        Single Full-Screen TV / LCD / LED Wall Link
                      </div>
                      <p className="text-xs text-amber-100/75 mt-0.5">
                        Keep this one link open in full-screen on your LCD, TV, projector, or LED wall.
                        It automatically syncs with live bidding, SOLD, UNSOLD, and the screen buttons above.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={mainTvUrl}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/85 border border-[#f59e0b]/50 font-mono text-xs sm:text-sm font-bold text-[#fde047]"
                    />
                    <button
                      type="button"
                      onClick={() => copyUrl(mainTvUrl)}
                      className="px-4 py-2.5 rounded-xl bg-black/80 hover:bg-[#f59e0b]/20 border border-[#f59e0b]/50 text-xs font-black text-[#fde047] uppercase flex items-center gap-1.5"
                    >
                      {copiedUrl === mainTvUrl ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" /> Copy
                        </>
                      )}
                    </button>
                    <a
                      href={mainTvUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#991b1b] border border-[#facc15] text-xs font-black text-white uppercase flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-4 h-4" /> Open LCD
                    </a>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ==================== 7. FULL AUCTION HISTORY ==================== */}
        {activeTab === 'history' && (
          <div className="rounded-2xl bg-[#100608] border border-[#f59e0b]/35 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#facc15]">
                Complete Auction History ({state.history.length})
              </h3>
            </div>
            <div className="space-y-2 max-h-[560px] overflow-y-auto">
              {state.history.map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-xl bg-black/60 border border-white/10 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-black mr-2 ${
                        h.type === 'SOLD'
                          ? 'bg-emerald-600/30 text-emerald-300'
                          : h.type === 'UNSOLD'
                          ? 'bg-red-600/30 text-red-300'
                          : 'bg-[#facc15]/20 text-[#fde047]'
                      }`}
                    >
                      {h.type}
                    </span>
                    <span className="font-bold text-white">{h.note}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 shrink-0 font-mono">
                    {new Date(h.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
              {state.history.length === 0 && (
                <p className="py-10 text-center text-xs font-bold text-amber-200/70">
                  Auction history will appear here automatically.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Confirm Reset Auction Modal */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#140609] border-2 border-red-500 p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h4 className="text-lg font-black uppercase">Reset Current Auction?</h4>
            </div>
            <p className="text-xs text-amber-100/85">
              This will clear all SOLD/UNSOLD statuses and active bids so you can restart the
              auction fresh. Your teams and players will stay saved. Undo can reverse this.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 rounded-xl bg-black border border-white/20 text-xs font-bold text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetCurrentAuction}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black uppercase text-white"
              >
                Yes, Reset Auction
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniKpi({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-xl bg-[#120709] border border-[#f59e0b]/35 p-3 text-center">
      <div className="text-[10px] font-black uppercase tracking-wider text-amber-200/75">
        {label}
      </div>
      <div className={`text-xl font-black tabular-nums leading-tight mt-0.5 ${color}`}>
        {value}
      </div>
    </div>
  );
}

/* ==================== TOURNAMENT MANAGEMENT TAB ==================== */

interface TournamentManagerTabProps {
  ownerId: string;
  tournaments: LocalTournamentIndexItem[];
  setTournaments: React.Dispatch<React.SetStateAction<LocalTournamentIndexItem[]>>;
  activeAuctionId: string;
  setActiveAuctionId: (id: string) => void;
  state: AuctionRoomState;
  updateRoom: (updater: (prev: AuctionRoomState) => AuctionRoomState) => void;
  onToast: (msg: string) => void;
}

function TournamentManagerTab({
  ownerId,
  tournaments,
  setTournaments,
  activeAuctionId,
  setActiveAuctionId,
  state,
  updateRoom,
  onToast,
}: TournamentManagerTabProps) {
  const logoRef = useRef<HTMLInputElement | null>(null);
  const sponsorRef = useRef<HTMLInputElement | null>(null);

  const [newName, setNewName] = useState('');
  const [newSeason, setNewSeason] = useState('SEASON 2026');
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10));
  const [newAuctionId, setNewAuctionId] = useState(() => generateAuctionId('SEL'));

  const handleCreateTournament = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim().toUpperCase();
    if (!cleanName) {
      onToast('Enter a tournament name.');
      return;
    }
    const cleanId = sanitizeAuctionId(newAuctionId || generateAuctionId('SEL'));
    const entry: LocalTournamentIndexItem = {
      auctionId: cleanId,
      name: cleanName,
      season: newSeason.trim().toUpperCase() || 'SEASON 2026',
      status: 'upcoming',
      auctionDate: newDate,
      updatedAt: Date.now(),
      ownerUserId: ownerId,
    };
    upsertTournamentIndex(ownerId, entry);
    setTournaments((prev) => [entry, ...prev.filter((x) => x.auctionId !== cleanId)]);
    setActiveAuctionId(cleanId);
    setNewName('');
    setNewAuctionId(generateAuctionId('SEL'));
    onToast(`Created tournament ${cleanName} (${cleanId}).`);
  };

  const handleDeleteTournament = async (id: string) => {
    if (tournaments.length <= 1) {
      onToast('At least one tournament must remain active.');
      return;
    }
    removeFromTournamentIndex(ownerId, id);
    void fetch(`/api/auction-system/rooms/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
      () => {}
    );
    const remaining = tournaments.filter((t) => t.auctionId !== id);
    setTournaments(remaining);
    if (activeAuctionId === id && remaining[0]) {
      setActiveAuctionId(remaining[0].auctionId);
    }
    onToast(`Deleted tournament ${id}.`);
  };

  const uploadMetaImg = (e: ChangeEvent<HTMLInputElement>, field: 'logo' | 'sponsorLogo') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    compressImageFile(file, 420, (url) => {
      updateRoom((prev) => ({
        ...prev,
        tournament: { ...prev.tournament, [field]: url },
      }));
      onToast(field === 'logo' ? 'Tournament logo updated.' : 'Sponsor logo updated.');
    });
  };

  return (
    <div className="space-y-6">
      {/* Active Tournament Editor */}
      <div className="rounded-2xl bg-[#120709] border border-[#f59e0b]/45 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-wider text-[#facc15]">
            Edit Active Tournament ({state.auctionId})
          </h3>
          <span className="text-[11px] font-bold text-emerald-400">Auto-Saves Instantly</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Tournament Name
            </label>
            <input
              value={state.tournament.name}
              onChange={(e) =>
                updateRoom((prev) => ({
                  ...prev,
                  tournament: { ...prev.tournament, name: e.target.value.toUpperCase() },
                }))
              }
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Season
            </label>
            <input
              value={state.tournament.season}
              onChange={(e) =>
                updateRoom((prev) => ({
                  ...prev,
                  tournament: { ...prev.tournament, season: e.target.value.toUpperCase() },
                }))
              }
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Auction Status
            </label>
            <select
              value={state.tournament.status}
              onChange={(e) =>
                updateRoom((prev) => ({
                  ...prev,
                  tournament: {
                    ...prev.tournament,
                    status: e.target.value as AuctionTournamentStatus,
                  },
                }))
              }
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold uppercase text-white"
            >
              <option value="upcoming">Upcoming</option>
              <option value="live">Live</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Auction Date
            </label>
            <input
              type="date"
              value={state.tournament.auctionDate}
              onChange={(e) =>
                updateRoom((prev) => ({
                  ...prev,
                  tournament: { ...prev.tournament, auctionDate: e.target.value },
                }))
              }
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Start Time
            </label>
            <input
              type="time"
              value={state.tournament.startTime}
              onChange={(e) =>
                updateRoom((prev) => ({
                  ...prev,
                  tournament: { ...prev.tournament, startTime: e.target.value },
                }))
              }
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              End Time
            </label>
            <input
              type="time"
              value={state.tournament.endTime}
              onChange={(e) =>
                updateRoom((prev) => ({
                  ...prev,
                  tournament: { ...prev.tournament, endTime: e.target.value },
                }))
              }
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Sponsor Name
            </label>
            <input
              value={state.tournament.sponsorName}
              onChange={(e) =>
                updateRoom((prev) => ({
                  ...prev,
                  tournament: { ...prev.tournament, sponsorName: e.target.value.toUpperCase() },
                }))
              }
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <button
            type="button"
            onClick={() => logoRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-black/70 border border-[#f59e0b]/45 text-xs font-bold text-amber-200 flex items-center gap-2"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Tournament Logo
          </button>
          <input
            ref={logoRef}
            type="file"
            accept="image/*"
            onChange={(e) => uploadMetaImg(e, 'logo')}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => sponsorRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-black/70 border border-[#f59e0b]/45 text-xs font-bold text-amber-200 flex items-center gap-2"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Sponsor Logo
          </button>
          <input
            ref={sponsorRef}
            type="file"
            accept="image/*"
            onChange={(e) => uploadMetaImg(e, 'sponsorLogo')}
            className="hidden"
          />
        </div>
      </div>

      {/* Create New Isolated Tournament */}
      <form
        onSubmit={handleCreateTournament}
        className="rounded-2xl bg-[#100608] border border-[#f59e0b]/35 p-5 space-y-3"
      >
        <h3 className="text-sm font-black uppercase tracking-wider text-[#facc15]">
          Create New Separate Tournament
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Tournament Name"
            className="md:col-span-2 px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
          />
          <input
            value={newSeason}
            onChange={(e) => setNewSeason(e.target.value)}
            placeholder="Season 2026"
            className="px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white"
          />
          <input
            value={newAuctionId}
            onChange={(e) => setNewAuctionId(e.target.value)}
            placeholder="Auction ID"
            className="px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-mono font-bold text-[#fde047]"
          />
          <button
            type="submit"
            className="py-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#b91c1c] border border-[#facc15]/80 text-xs font-black uppercase text-white flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Create
          </button>
        </div>
        <input
          type="date"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          className="px-3 py-2 rounded-xl bg-black/70 border border-[#f59e0b]/30 text-xs font-bold text-white"
        />
      </form>

      {/* Tournament Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {tournaments.map((t) => (
          <div
            key={t.auctionId}
            className={`rounded-2xl p-4 border flex items-center justify-between gap-3 ${
              t.auctionId === activeAuctionId
                ? 'bg-[#22070c] border-2 border-[#facc15]'
                : 'bg-[#100608] border-[#f59e0b]/30'
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-black text-white uppercase truncate">{t.name}</div>
              <div className="text-[11px] font-mono font-bold text-[#fde047]">
                {t.auctionId} • {t.season} • {t.auctionDate}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveAuctionId(t.auctionId);
                  onToast(`Switched to ${t.name}`);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#dc2626] text-[11px] font-black uppercase text-white"
              >
                {t.auctionId === activeAuctionId ? 'Active' : 'Open'}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteTournament(t.auctionId)}
                className="p-1.5 rounded-lg bg-black/70 border border-red-500/35 text-red-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
