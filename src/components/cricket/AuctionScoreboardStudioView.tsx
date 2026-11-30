import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderArchive,
  FolderUp,
  Gavel,
  ImagePlus,
  Images,
  KeyRound,
  Layers,
  Link2,
  Loader2,
  Lock,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  SkipForward,
  Trash2,
  Trophy,
  UserSquare2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useOverlayAccess } from '../../context/OverlayAccessContext';
import {
  downloadAuctionExcelTemplate,
  matchBulkPhotosToPlayers,
  parseAuctionExcelFile,
} from '../../lib/auctionExcelImport';
import {
  downloadAllTeamsPdfFolderZip,
  downloadSingleTeamSquadPdf,
  importOrUpdateTeamsFromPdfFolder,
} from '../../lib/auctionTeamPdf';
import {
  redeemTournamentUnlockCode,
  TOURNAMENT_PRICE_PER_DAY_INR,
  type TournamentUnlockPass,
  useTournamentUnlockStatus,
} from '../../lib/tournamentUnlock';
import {
  AUCTION_STYLE_THEMES,
  AuctionPlayer,
  AuctionScreenView,
  AuctionStyleId,
  AuctionTeam,
  AuctionTop5Mode,
  compressAuctionPlayerPhoto,
  convertGoogleDriveImageUrl,
  createInitialAuctionState,
  DEFAULT_AUCTION_PLAYER_PHOTO,
  DEFAULT_AUCTION_TEAM_COLORS,
  DEFAULT_AUCTION_TEAM_LOGO,
  useAuctionStore,
} from '../../types/auction';
import { AuctionScoreboardStage } from './AuctionScoreboardStage';

interface AuctionScoreboardStudioViewProps {
  uid: string;
  onToast: (msg: string) => void;
}

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatPassExpiryLabel(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parseImportedLines(
  rawText: string
): Array<Omit<AuctionPlayer, 'id' | 'photo' | 'status' | 'soldTo'>> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 2);

  const parsed: Array<Omit<AuctionPlayer, 'id' | 'photo' | 'status' | 'soldTo'>> = [];

  for (const line of lines) {
    if (/^(sr|no|#|name|player|auction|list|total|role)/i.test(line)) continue;
    const parts = line
      .split(/[-|,\t]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanName = (parts[0] || '').replace(/^\d+[.)]\s*/, '').toUpperCase();
    if (cleanName.length >= 3 && Number.isNaN(Number(cleanName))) {
      const basePts = Math.max(10, parseInt(parts[3] || parts[4] || '100', 10) || 100);
      parsed.push({
        name: cleanName,
        basePts,
        currPts: basePts,
        role: (parts[1] || 'ALL-ROUNDER').toUpperCase(),
        age: parts[4] && /^\d{1,2}$/.test(parts[4]) ? parts[4] : '25',
        loc: (parts[2] || 'LOCAL').toUpperCase(),
        prev: 'IMPORTED ROSTER',
      });
    }
  }
  return parsed;
}

export function AuctionScoreboardStudioView({
  uid,
  onToast,
}: AuctionScoreboardStudioViewProps) {
  const { session, isOwnerAccount } = useOverlayAccess();
  const {
    status: unlockStatus,
    refresh: refreshUnlockStatus,
    signInFirebase,
  } = useTournamentUnlockStatus();

  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockCodeInput, setUnlockCodeInput] = useState('');
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Any valid non-expired Admin-generated Firestore code unlocks Auction Scoreboard
  const validUnlockPasses: TournamentUnlockPass[] = useMemo(() => {
    const combined = [...unlockStatus.activePasses, ...unlockStatus.usedPasses];
    return combined.filter((p) => !p.is_expired && p.status !== 'REVOKED' && p.status !== 'EXPIRED');
  }, [unlockStatus.activePasses, unlockStatus.usedPasses]);

  const activePass: TournamentUnlockPass | null = validUnlockPasses[0] ?? null;
  const hasAuctionAccess = Boolean(isOwnerAccount || activePass);

  const { state, updateState } = useAuctionStore(uid);
  const [stageBg, setStageBg] = useState<'arena' | 'checker'>('arena');

  // Add new player inputs
  const [newName, setNewName] = useState('');
  const [newBase, setNewBase] = useState('100');
  const [newRole, setNewRole] = useState('BATSMAN');
  const [newAge, setNewAge] = useState('25');
  const [newLoc, setNewLoc] = useState('KARJAT');
  const [newPhotoPreview, setNewPhotoPreview] = useState<string>('');
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamPurse, setNewTeamPurse] = useState('5000');
  const [newTeamColor, setNewTeamColor] = useState<string>(DEFAULT_AUCTION_TEAM_COLORS[0]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [importingTeamPdf, setImportingTeamPdf] = useState(false);
  const [exportingTeamPdfZip, setExportingTeamPdfZip] = useState(false);
  const [rowPhotoTargetIdx, setRowPhotoTargetIdx] = useState<number | null>(null);
  const [teamLogoTargetId, setTeamLogoTargetId] = useState<string | null>(null);
  const [teamPdfTargetId, setTeamPdfTargetId] = useState<string | null>(null);
  const [expandedBalanceTeamKey, setExpandedBalanceTeamKey] = useState<string | null>(null);

  // New pro broadcast controller inputs
  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [driveImageUrlInput, setDriveImageUrlInput] = useState('');
  const [bulkBasePtsInput, setBulkBasePtsInput] = useState('100');
  const [catBaseRole, setCatBaseRole] = useState('ALL-ROUNDER');
  const [catBasePtsInput, setCatBasePtsInput] = useState('200');

  const newPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const activePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const rowPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const excelImportInputRef = useRef<HTMLInputElement | null>(null);
  const bulkPhotosInputRef = useRef<HTMLInputElement | null>(null);
  const rosterImportInputRef = useRef<HTMLInputElement | null>(null);
  const teamPdfUploadInputRef = useRef<HTMLInputElement | null>(null);
  const teamPdfFolderInputRef = useRef<HTMLInputElement | null>(null);
  const singleTeamPdfInputRef = useRef<HTMLInputElement | null>(null);
  const teamLogoInputRef = useRef<HTMLInputElement | null>(null);

  const activePlayer = state.players[state.activeIdx] ?? state.players[0];

  const auctionOverlayUrl = useMemo(() => {
    const basePath = `/auction-overlay?id=${encodeURIComponent(uid)}`;
    if (typeof window === 'undefined') return basePath;
    return `${window.location.origin}${basePath}`;
  }, [uid]);

  const handleRedeemUnlockCode = async (e: FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    const cleanCode = unlockCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setUnlockError('Please enter the Unlock Code generated by Admin.');
      return;
    }
    setRedeemingCode(true);
    try {
      const customerIds = [
        session?.accessId || '',
        session?.email || '',
        session?.userId || '',
      ].filter(Boolean);
      const displayLabel =
        session?.accessId || session?.label || session?.email || '';
      const res = await redeemTournamentUnlockCode(
        cleanCode,
        customerIds,
        displayLabel
      );
      if (!res.ok || !res.pass) {
        setUnlockError(res.error || 'Invalid or expired Unlock Code.');
        return;
      }
      setUnlockCodeInput('');
      setUnlockModalOpen(false);
      await refreshUnlockStatus();
      onToast(
        `Auction Scoreboard unlocked (${res.pass.duration_days} day${
          res.pass.duration_days === 1 ? '' : 's'
        })`
      );
    } finally {
      setRedeemingCode(false);
    }
  };

  const copyText = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => onToast(`${label} copied`))
        .catch(() => onToast('Copy failed — please select manually'));
      return;
    }
    onToast('Clipboard not available');
  };

  const setStyle = (styleId: AuctionStyleId) => {
    updateState((prev) => ({
      ...prev,
      style: styleId,
    }));
  };

  const cycleStyle = () => {
    const idx = AUCTION_STYLE_THEMES.findIndex((s) => s.id === state.style);
    const next = AUCTION_STYLE_THEMES[(idx + 1) % AUCTION_STYLE_THEMES.length];
    setStyle(next.id);
    onToast(`Switched theme to ${next.name}`);
  };

  const toggleBoardVisibility = () => {
    updateState((prev) => ({
      ...prev,
      boardVisible: !prev.boardVisible,
      allCleared: false,
    }));
  };

  const setActiveView = (view: AuctionScreenView) => {
    updateState((prev) => ({
      ...prev,
      activeView: view,
      allCleared: false,
      boardVisible: true,
      selectedSquadTeamId:
        prev.selectedSquadTeamId || prev.teams[0]?.id || '',
    }));
  };

  const toggleClearAllGraphics = () => {
    updateState((prev) => ({
      ...prev,
      allCleared: !prev.allCleared,
    }));
  };

  const toggleTeamBalanceSidebar = () => {
    updateState((prev) => ({
      ...prev,
      teamBalanceVisible: !prev.teamBalanceVisible,
    }));
  };

  const toggleSoldTicker = () => {
    updateState((prev) => ({
      ...prev,
      tickerVisible: !prev.tickerVisible,
    }));
  };

  const showTop5WithMode = (mode: AuctionTop5Mode) => {
    updateState((prev) => ({
      ...prev,
      activeView: 'top5',
      top5Mode: mode,
      allCleared: false,
      boardVisible: true,
    }));
  };

  const setSquadTeamForGrid = (teamId: string, jumpToView = false) => {
    updateState((prev) => ({
      ...prev,
      selectedSquadTeamId: teamId,
      ...(jumpToView ? { activeView: 'squad' as AuctionScreenView, allCleared: false, boardVisible: true } : {}),
    }));
  };

  const updateIncrementSlot = (slotIdx: 0 | 1 | 2 | 3, rawVal: string) => {
    const parsed = Math.max(1, parseInt(rawVal, 10) || 10);
    updateState((prev) => {
      const nextInc: [number, number, number, number] = [...prev.increments];
      nextInc[slotIdx] = parsed;
      return {
        ...prev,
        increments: nextInc,
      };
    });
  };

  const resetActivePlayerBid = () => {
    if (!activePlayer) return;
    updateState((prev) => {
      const players = prev.players.map((p, idx) =>
        idx === prev.activeIdx ? { ...p, currPts: p.basePts } : p
      );
      const updated = players[prev.activeIdx];
      return {
        ...prev,
        players,
        redFlashMode: 'none',
        bannerState: updated
          ? {
              ...prev.bannerState,
              pts: updated.currPts,
            }
          : prev.bannerState,
      };
    });
    onToast(`Bid reset to base (${activePlayer.basePts} PTS)`);
  };

  const handleApplySameBaseForAll = () => {
    const val = Math.max(10, parseInt(bulkBasePtsInput, 10) || 100);
    updateState((prev) => {
      const players = prev.players.map((p) => ({
        ...p,
        basePts: val,
        currPts: p.status === 'SOLD' ? p.currPts : val,
      }));
      const active = players[prev.activeIdx];
      return {
        ...prev,
        players,
        bannerState: active
          ? { ...prev.bannerState, pts: active.currPts }
          : prev.bannerState,
      };
    });
    onToast(`All players base points updated to ${val} PTS`);
  };

  const handleApplyCategoryBaseBet = () => {
    const targetRole = catBaseRole.trim().toUpperCase();
    const val = Math.max(10, parseInt(catBasePtsInput, 10) || 100);
    if (!targetRole) return;
    let count = 0;
    updateState((prev) => {
      const players = prev.players.map((p) => {
        if (p.role.trim().toUpperCase() === targetRole) {
          count += 1;
          return {
            ...p,
            basePts: val,
            currPts: p.status === 'SOLD' ? p.currPts : val,
          };
        }
        return p;
      });
      const active = players[prev.activeIdx];
      return {
        ...prev,
        players,
        bannerState: active
          ? { ...prev.bannerState, pts: active.currPts }
          : prev.bannerState,
      };
    });
    onToast(
      count > 0
        ? `${targetRole} (${count} players) base bet set to ${val} PTS`
        : `${targetRole} base bet rule applied (${val} PTS)`
    );
  };

  const handleApplyDrivePicUrl = () => {
    const converted = convertGoogleDriveImageUrl(driveImageUrlInput);
    if (!converted) {
      onToast('Please paste a Google Drive or direct image link');
      return;
    }
    updateActivePlayerField('photo', converted);
    setDriveImageUrlInput('');
    onToast('Player photo updated from link & synced live to vMix!');
  };

  const selectPlayer = (idx: number) => {
    const target = state.players[idx];
    if (!target) return;
    updateState((prev) => ({
      ...prev,
      activeIdx: idx,
      soldTeamInput: target.soldTo || prev.soldTeamInput,
      redFlashMode: target.status === 'SOLD' ? 'full-strike' : 'none',
      bannerState: {
        status: target.status,
        team: target.soldTo,
        playerName: target.name,
        pts: target.currPts,
      },
    }));
  };

  const nextPlayer = () => {
    if (state.players.length === 0) return;
    selectPlayer((state.activeIdx + 1) % state.players.length);
  };

  const updateActivePlayerField = <K extends keyof AuctionPlayer>(
    field: K,
    value: AuctionPlayer[K]
  ) => {
    updateState((prev) => {
      const players = prev.players.map((p, idx) =>
        idx === prev.activeIdx ? { ...p, [field]: value } : p
      );
      const updated = players[prev.activeIdx];
      return {
        ...prev,
        players,
        bannerState: updated
          ? {
              ...prev.bannerState,
              playerName: updated.name,
              pts: updated.currPts,
            }
          : prev.bannerState,
      };
    });
  };

  const addPoints = (inc: number) => {
    updateState((prev) => {
      const players = prev.players.map((p, idx) =>
        idx === prev.activeIdx ? { ...p, currPts: (Number(p.currPts) || 0) + inc } : p
      );
      const updated = players[prev.activeIdx];
      return {
        ...prev,
        players,
        redFlashMode: 'pulse',
        bidFlashNonce: prev.bidFlashNonce + 1,
        bannerState: updated
          ? {
              ...prev.bannerState,
              pts: updated.currPts,
            }
          : prev.bannerState,
      };
    });
  };

  const updateSoldTeamName = (nextTeamRaw: string) => {
    const cleanUpper = nextTeamRaw.toUpperCase();
    updateState((prev) => {
      const curr = prev.players[prev.activeIdx];
      const isCurrentlySold = curr?.status === 'SOLD';
      const resolvedTeam = cleanUpper.trim() || 'WINNING TEAM';
      const matchedTeam = (prev.teams || []).find(
        (t) => t.name.trim().toUpperCase() === resolvedTeam
      );
      return {
        ...prev,
        soldTeamInput: nextTeamRaw,
        players: isCurrentlySold
          ? prev.players.map((p, idx) =>
              idx === prev.activeIdx
                ? { ...p, soldTo: resolvedTeam, soldToTeamId: matchedTeam?.id }
                : p
            )
          : prev.players,
        bannerState:
          isCurrentlySold || prev.bannerState.status === 'SOLD'
            ? {
                ...prev.bannerState,
                team: resolvedTeam,
              }
            : prev.bannerState,
      };
    });
  };

  const triggerHammer = (type: 'SOLD' | 'UNSOLD' | 'CLEAR') => {
    const team = (state.soldTeamInput || '').trim().toUpperCase() || 'WINNING TEAM';
    const current = activePlayer;
    if (!current) return;

    if (type === 'CLEAR') {
      updateState((prev) => ({
        ...prev,
        redFlashMode: 'none',
        players: prev.players.map((p, idx) =>
          idx === prev.activeIdx
            ? { ...p, status: '', soldTo: '', soldToTeamId: undefined }
            : p
        ),
        bannerState: {
          status: '',
          team: '',
          playerName: current.name,
          pts: current.currPts,
        },
      }));
      return;
    }

    updateState((prev) => {
      const matchedTeam = (prev.teams || []).find(
        (t) => t.name.trim().toUpperCase() === team
      );
      return {
        ...prev,
        redFlashMode: 'full-strike',
        hammerStrikeNonce: prev.hammerStrikeNonce + 1,
        players: prev.players.map((p, idx) =>
          idx === prev.activeIdx
            ? {
                ...p,
                status: type,
                soldTo: type === 'SOLD' ? team : '',
                soldToTeamId: type === 'SOLD' ? matchedTeam?.id : undefined,
              }
            : p
        ),
      };
    });

    if (type === 'SOLD') {
      onToast(`${current.name} SOLD TO ${team} (${current.currPts} PTS)`);
    } else {
      onToast(`${current.name} marked UNSOLD`);
    }

    window.setTimeout(() => {
      updateState((prev) => {
        const p = prev.players[prev.activeIdx];
        if (!p) return prev;
        return {
          ...prev,
          bannerState: {
            status: type,
            team: type === 'SOLD' ? team : '',
            playerName: p.name,
            pts: p.currPts,
          },
        };
      });
    }, 270);
  };

  const handleActivePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const optimized = await compressAuctionPlayerPhoto(file);
      updateActivePlayerField('photo', optimized);
      onToast('Player PNG photo synced live for vMix & OBS');
    } catch {
      onToast('Could not process selected photo');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleNewPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setNewPhotoPreview('');
      return;
    }
    setUploadingPhoto(true);
    try {
      const optimized = await compressAuctionPlayerPhoto(file);
      setNewPhotoPreview(optimized);
    } catch {
      setNewPhotoPreview('');
      onToast('Could not process selected photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAddPlayer = () => {
    const cleanName = newName.trim();
    if (!cleanName) {
      onToast('Please enter player full name');
      return;
    }
    const basePts = Math.max(10, parseInt(newBase, 10) || 100);
    const created: AuctionPlayer = {
      id: `auc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.toUpperCase(),
      basePts,
      currPts: basePts,
      role: (newRole.trim() || 'PLAYER').toUpperCase(),
      age: newAge.trim() || '--',
      loc: (newLoc.trim() || 'LOCAL').toUpperCase(),
      prev: 'AUCTION POOL',
      photo: newPhotoPreview || DEFAULT_AUCTION_PLAYER_PHOTO,
      status: '',
      soldTo: '',
    };

    updateState((prev) => ({
      ...prev,
      players: [...prev.players, created],
      activeIdx: prev.players.length,
      redFlashMode: 'none',
      bannerState: {
        status: '',
        team: '',
        playerName: created.name,
        pts: created.currPts,
      },
    }));

    setNewName('');
    setNewPhotoPreview('');
    if (newPhotoInputRef.current) {
      newPhotoInputRef.current.value = '';
    }
    onToast(`${created.name} added & shown live on vMix`);
  };

  const handleRemovePlayer = (idx: number) => {
    updateState((prev) => {
      if (prev.players.length <= 1) return prev;
      const nextPlayers = prev.players.filter((_, i) => i !== idx);
      const nextIdx = Math.min(prev.activeIdx, nextPlayers.length - 1);
      const target = nextPlayers[nextIdx];
      return {
        ...prev,
        players: nextPlayers,
        activeIdx: nextIdx,
        bannerState: target
          ? {
              status: target.status,
              team: target.soldTo,
              playerName: target.name,
              pts: target.currPts,
            }
          : prev.bannerState,
      };
    });
  };

  const handleResetAuctionRoster = () => {
    const fresh = createInitialAuctionState(uid);
    updateState((prev) => ({
      ...prev,
      players: fresh.players,
      activeIdx: 0,
      redFlashMode: 'none',
      bannerState: fresh.bannerState,
    }));
    onToast('Auction roster cleared');
  };

  const handleRowPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetIdx = rowPhotoTargetIdx;
    if (!file || targetIdx === null) {
      e.target.value = '';
      return;
    }
    setUploadingPhoto(true);
    try {
      const optimized = await compressAuctionPlayerPhoto(file);
      updateState((prev) => ({
        ...prev,
        players: prev.players.map((p, idx) =>
          idx === targetIdx ? { ...p, photo: optimized } : p
        ),
      }));
      const targetName = state.players[targetIdx]?.name || 'Player';
      onToast(`${targetName} photo updated & synced live to vMix`);
    } catch {
      onToast('Could not process selected player photo');
    } finally {
      setUploadingPhoto(false);
      setRowPhotoTargetIdx(null);
      e.target.value = '';
    }
  };

  const handleExcelUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingExcel(true);
    try {
      const result = await parseAuctionExcelFile(file);
      if (result.players.length === 0) {
        onToast(
          'Excel sheet me players nahi mile. Columns rakhein: Player Name, Role, Age, Village, Base Points, Photo'
        );
        return;
      }

      const cleanImported: AuctionPlayer[] = result.players.map(
        ({ photoHint: _h, hasCustomPhoto: _c, ...rest }) => rest
      );

      updateState((prev) => {
        const isOnlyDefaultPlaceholder =
          prev.players.length === 1 &&
          prev.players[0].id === 'auc_crushyy_1' &&
          prev.players[0].status === '' &&
          prev.players[0].photo === DEFAULT_AUCTION_PLAYER_PHOTO;

        const nextPlayers = isOnlyDefaultPlaceholder
          ? cleanImported
          : [...prev.players, ...cleanImported];
        const nextActiveIdx = isOnlyDefaultPlaceholder ? 0 : prev.players.length;
        const focusPlayer = nextPlayers[nextActiveIdx] ?? nextPlayers[0];

        return {
          ...prev,
          players: nextPlayers,
          activeIdx: nextActiveIdx,
          redFlashMode: 'none',
          bannerState: focusPlayer
            ? {
                status: focusPlayer.status,
                team: focusPlayer.soldTo,
                playerName: focusPlayer.name,
                pts: focusPlayer.currPts,
              }
            : prev.bannerState,
        };
      });

      const totalPics = result.embeddedPhotosCount + result.urlPhotosCount;
      onToast(
        totalPics > 0
          ? `${cleanImported.length} players + ${totalPics} photos Excel se import ho gaye!`
          : `${cleanImported.length} players Excel se import ho gaye! Ab Bulk Upload Pics se photos attach karein.`
      );
    } catch {
      onToast('Excel file read nahi ho payi — kripya valid .xlsx, .xls ya .csv file upload karein');
    } finally {
      setImportingExcel(false);
      e.target.value = '';
    }
  };

  const handleBulkPhotosUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    try {
      const { updatedPlayers, matchedCount } = await matchBulkPhotosToPlayers(
        files,
        state.players
      );
      if (matchedCount === 0) {
        onToast('Selected photos match nahi hui — player name ya serial number se rename karein');
        return;
      }
      updateState((prev) => ({
        ...prev,
        players: updatedPlayers,
      }));
      onToast(`${matchedCount} player photo${matchedCount === 1 ? '' : 's'} attached & synced live to vMix!`);
    } catch {
      onToast('Could not process bulk player photos');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleImportRosterFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerName.endsWith('.xlsm')) {
      await handleExcelUpload(e);
      return;
    }
    try {
      let text = '';
      if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
        const buf = await file.arrayBuffer();
        const decoded = new TextDecoder('latin1').decode(buf);
        const matches = decoded.match(/\(([^()]{3,80})\)/g) || [];
        text = matches
          .map((m) => m.slice(1, -1).replace(/\\[nrt]/g, ' ').trim())
          .filter((s) => /[A-Za-z]{3,}/.test(s) && !/^pdf|font|obj|stream|endobj/i.test(s))
          .join('\n');
      } else {
        text = await file.text();
      }

      const rows = parseImportedLines(text);
      if (rows.length === 0) {
        onToast('No readable player lines found. Format: Name, Role, Village, BasePts');
      } else {
        const newPlayers: AuctionPlayer[] = rows.map((r, i) => ({
          ...r,
          id: `auc_imp_${Date.now()}_${i}`,
          photo: DEFAULT_AUCTION_PLAYER_PHOTO,
          status: '',
          soldTo: '',
        }));
        updateState((prev) => ({
          ...prev,
          players: [...prev.players, ...newPlayers],
        }));
        onToast(`${newPlayers.length} players imported into Auction Roster`);
      }
    } catch {
      onToast('Could not read file — please use Excel (.xlsx), CSV, TXT, or text-based PDF');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadSummaryReport = () => {
    const soldCountVal = state.players.filter((p) => p.status === 'SOLD').length;
    const unsoldCountVal = state.players.filter((p) => p.status === 'UNSOLD').length;
    const totalPtsVal = state.players
      .filter((p) => p.status === 'SOLD')
      .reduce((acc, p) => acc + (Number(p.currPts) || 0), 0);

    const rowsHtml = state.players
      .map(
        (p, i) => `
      <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(p.name)}</strong></td>
        <td>${escapeHtml(p.role)}</td>
        <td>${escapeHtml(p.age)}</td>
        <td>${escapeHtml(p.loc)}</td>
        <td>${p.basePts} PTS</td>
        <td><strong>${p.currPts} PTS</strong></td>
        <td style="font-weight:800;color:${
          p.status === 'SOLD' ? '#dc2626' : p.status === 'UNSOLD' ? '#64748b' : '#0f172a'
        };">${p.status || 'PENDING'}</td>
        <td>${escapeHtml(p.soldTo || '-')}</td>
      </tr>`
      )
      .join('');

    const htmlReport = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Star Event Live - Player Auction Summary</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 24px; color: #0f172a; background: #ffffff; }
  .header { background: #0f1422; color: #ffd700; padding: 20px 24px; border-radius: 10px; margin-bottom: 18px; }
  .header h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: 1px; }
  .header p { margin: 0; color: #dbe2f0; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { background: #141a28; color: #ffd700; text-align: left; padding: 10px 8px; border: 1px solid #cbd5e1; }
  td { padding: 8px; border: 1px solid #cbd5e1; }
  .print-btn { margin-top: 16px; padding: 10px 18px; background: #7c3aed; color: #fff; border: none; border-radius: 6px; font-weight: 700; cursor: pointer; }
  @media print { .print-btn { display: none; } body { padding: 0; } }
</style>
</head>
<body>
  <div class="header">
    <h1>STAR EVENT LIVE — PLAYER AUCTION SUMMARY</h1>
    <p>Total Players: ${state.players.length} &nbsp;|&nbsp; Sold: ${soldCountVal} &nbsp;|&nbsp; Unsold: ${unsoldCountVal} &nbsp;|&nbsp; Total Sold Points: ${totalPtsVal} PTS</p>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th><th>Player Name</th><th>Role</th><th>Age</th><th>Village / Team</th><th>Base Pts</th><th>Final Pts</th><th>Status</th><th>Sold To Team</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
</body>
</html>`;

    const blob = new Blob([htmlReport], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Auction_Players_Full_Report.html';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast('Auction Summary Report downloaded (open & Print → Save as PDF)');
  };

  const handleAddAuctionTeam = () => {
    const cleanTeamName = newTeamName.trim().toUpperCase();
    if (!cleanTeamName) {
      onToast('Please enter team name');
      return;
    }
    const alreadyExists = (state.teams || []).some(
      (t) => t.name.trim().toUpperCase() === cleanTeamName
    );
    if (alreadyExists) {
      updateSoldTeamName(cleanTeamName);
      setNewTeamName('');
      onToast(`${cleanTeamName} already added — selected!`);
      return;
    }
    const parsedPurse = Math.max(0, parseInt(newTeamPurse, 10) || 0);
    const nextColorIdx = (state.teams || []).length + 1;
    const createdTeam: AuctionTeam = {
      id: `auc_team_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanTeamName,
      pursePts: parsedPurse,
      color:
        newTeamColor ||
        DEFAULT_AUCTION_TEAM_COLORS[
          (state.teams || []).length % DEFAULT_AUCTION_TEAM_COLORS.length
        ],
    };
    updateState((prev) => ({
      ...prev,
      teams: [...(prev.teams || []), createdTeam],
      soldTeamInput: cleanTeamName,
      selectedSquadTeamId: prev.selectedSquadTeamId || createdTeam.id,
    }));
    setNewTeamName('');
    setNewTeamColor(
      DEFAULT_AUCTION_TEAM_COLORS[nextColorIdx % DEFAULT_AUCTION_TEAM_COLORS.length]
    );
    onToast(`Team "${cleanTeamName}" added to Auction`);
  };

  const handleUpdateAuctionTeam = (
    teamId: string,
    patch: Partial<Pick<AuctionTeam, 'name' | 'pursePts' | 'color' | 'logo' | 'pdfFileName' | 'pdfUpdatedAt'>>
  ) => {
    updateState((prev) => {
      const prevTeam = (prev.teams || []).find((t) => t.id === teamId);
      const oldUpper = prevTeam?.name.trim().toUpperCase() || '';
      const nextUpper =
        typeof patch.name === 'string' ? patch.name.trim().toUpperCase() : oldUpper;
      const renamed = Boolean(patch.name && oldUpper && nextUpper && oldUpper !== nextUpper);

      return {
        ...prev,
        teams: (prev.teams || []).map((t) =>
          t.id === teamId
            ? {
                ...t,
                ...patch,
                name: typeof patch.name === 'string' ? patch.name.toUpperCase() : t.name,
              }
            : t
        ),
        soldTeamInput:
          renamed && prev.soldTeamInput.trim().toUpperCase() === oldUpper
            ? nextUpper
            : prev.soldTeamInput,
        players: renamed
          ? prev.players.map((p) =>
              p.soldToTeamId === teamId || p.soldTo.trim().toUpperCase() === oldUpper
                ? { ...p, soldTo: nextUpper, soldToTeamId: teamId }
                : p
            )
          : prev.players,
      };
    });
  };

  const handleTeamLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = teamLogoTargetId;
    if (!file || !targetId) {
      e.target.value = '';
      return;
    }
    setUploadingPhoto(true);
    try {
      const optimized = await compressAuctionPlayerPhoto(file);
      handleUpdateAuctionTeam(targetId, { logo: optimized });
      onToast('Team logo updated & synced live!');
    } catch {
      onToast('Could not process selected team logo');
    } finally {
      setUploadingPhoto(false);
      setTeamLogoTargetId(null);
      e.target.value = '';
    }
  };

  const handleTeamPdfFolderImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setImportingTeamPdf(true);
    try {
      const parsedPurse = Math.max(0, parseInt(newTeamPurse, 10) || 5000);
      const res = await importOrUpdateTeamsFromPdfFolder(
        files,
        state.teams || [],
        parsedPurse
      );
      if (res.addedCount === 0 && res.updatedCount === 0) {
        onToast('PDF folder me readable team files nahi mili');
        return;
      }
      updateState((prev) => ({
        ...prev,
        teams: res.teams,
        selectedSquadTeamId: prev.selectedSquadTeamId || res.teams[0]?.id || '',
      }));
      onToast(
        `Team PDF Folder updated: ${res.addedCount} added, ${res.updatedCount} updated!`
      );
    } catch {
      onToast('Team PDF / Folder read nahi ho paya');
    } finally {
      setImportingTeamPdf(false);
      e.target.value = '';
    }
  };

  const handleSingleTeamPdfUpdate = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = teamPdfTargetId;
    if (!file || !targetId) {
      e.target.value = '';
      return;
    }
    handleUpdateAuctionTeam(targetId, {
      pdfFileName: file.name,
      pdfUpdatedAt: Date.now(),
    });
    const tm = (state.teams || []).find((t) => t.id === targetId);
    onToast(`${tm?.name || 'Team'} PDF updated (${file.name})`);
    setTeamPdfTargetId(null);
    e.target.value = '';
  };

  const handleDownloadAllTeamsPdfZip = async () => {
    if (auctionTeamBoards.length === 0) {
      onToast('Pehle kam se kam 1 auction team add karein');
      return;
    }
    setExportingTeamPdfZip(true);
    try {
      const zipName = await downloadAllTeamsPdfFolderZip(
        auctionTeamBoards.map((b) => ({
          teamName: b.teamName,
          pursePts: b.pursePts,
          players: b.players,
          totalPts: b.totalPts,
        })),
        state.brandText
      );
      onToast(`Updated Team PDF Folder downloaded (${zipName})`);
    } catch {
      onToast('Could not generate Team PDF Folder ZIP');
    } finally {
      setExportingTeamPdfZip(false);
    }
  };

  const handleUpdateSoldPlayerPrice = (playerId: string, nextPrice: number) => {
    const safePrice = Math.max(0, Number(nextPrice) || 0);
    updateState((prev) => {
      const players = prev.players.map((p) =>
        p.id === playerId ? { ...p, currPts: safePrice } : p
      );
      const active = players[prev.activeIdx];
      return {
        ...prev,
        players,
        bannerState:
          active && active.id === playerId
            ? { ...prev.bannerState, pts: safePrice }
            : prev.bannerState,
      };
    });
  };

  const handleRemoveAuctionTeam = (teamId: string, teamName: string) => {
    updateState((prev) => {
      const remaining = (prev.teams || []).filter((t) => t.id !== teamId);
      return {
        ...prev,
        teams: remaining,
        selectedSquadTeamId:
          prev.selectedSquadTeamId === teamId
            ? remaining[0]?.id || ''
            : prev.selectedSquadTeamId,
      };
    });
    onToast(`Team "${teamName}" removed`);
  };

  const soldPlayers = useMemo(
    () => state.players.filter((p) => p.status === 'SOLD'),
    [state.players]
  );
  const soldCount = soldPlayers.length;
  const unsoldCount = state.players.filter((p) => p.status === 'UNSOLD').length;
  const totalSoldPts = soldPlayers.reduce(
    (acc, p) => acc + (Number(p.currPts) || 0),
    0
  );

  const availableRoles = useMemo(() => {
    const baseRoles = ['BATSMAN', 'BOWLER', 'ALL-ROUNDER', 'WICKET-KEEPER'];
    const set = new Set<string>(baseRoles);
    for (const p of state.players) {
      const clean = (p.role || '').trim().toUpperCase();
      if (clean) set.add(clean);
    }
    return Array.from(set);
  }, [state.players]);

  const filteredRosterEntries = useMemo(() => {
    const q = playerSearchQuery.trim().toLowerCase();
    return state.players
      .map((player, idx) => ({ player, idx }))
      .filter(({ player, idx }) => {
        if (!q) return true;
        const serialText = String(player.serial || idx + 1).toLowerCase();
        return (
          serialText.includes(q) ||
          player.name.toLowerCase().includes(q) ||
          player.role.toLowerCase().includes(q) ||
          player.loc.toLowerCase().includes(q) ||
          (player.soldTo || '').toLowerCase().includes(q)
        );
      });
  }, [state.players, playerSearchQuery]);

  const auctionTeamBoards = useMemo(() => {
    const map = new Map<
      string,
      {
        id?: string;
        teamName: string;
        pursePts: number;
        color: string;
        logo?: string;
        pdfFileName?: string;
        pdfUpdatedAt?: number;
        players: AuctionPlayer[];
        totalPts: number;
      }
    >();

    (state.teams || []).forEach((tm, idx) => {
      const key = tm.name.trim().toUpperCase();
      if (!key) return;
      map.set(key, {
        id: tm.id,
        teamName: key,
        pursePts: Math.max(0, Number(tm.pursePts) || 0),
        color:
          tm.color ||
          DEFAULT_AUCTION_TEAM_COLORS[idx % DEFAULT_AUCTION_TEAM_COLORS.length],
        logo: tm.logo,
        pdfFileName: tm.pdfFileName,
        pdfUpdatedAt: tm.pdfUpdatedAt,
        players: [],
        totalPts: 0,
      });
    });

    for (const p of state.players) {
      if (p.status !== 'SOLD') continue;
      const key = (p.soldTo || 'WINNING TEAM').trim().toUpperCase();
      const entry = map.get(key) ?? {
        teamName: key,
        pursePts: 0,
        color:
          DEFAULT_AUCTION_TEAM_COLORS[
            map.size % DEFAULT_AUCTION_TEAM_COLORS.length
          ],
        players: [],
        totalPts: 0,
      };
      entry.players.push(p);
      entry.totalPts += Number(p.currPts) || 0;
      map.set(key, entry);
    }

    return Array.from(map.values());
  }, [state.players, state.teams]);

  const activeStyleMeta =
    AUCTION_STYLE_THEMES.find((t) => t.id === state.style) ?? AUCTION_STYLE_THEMES[0];

  // =========================================================================
  // ACCESS GATE: Require Admin-generated Firestore Unlock Code (same as Tournament)
  // =========================================================================
  if (unlockStatus.loading && !isOwnerAccount) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-10 flex flex-col items-center justify-center text-center space-y-3 shadow-xs">
        <Loader2 className="w-7 h-7 text-[#FF8C00] animate-spin" aria-hidden="true" />
        <p className="text-sm font-bold text-slate-800">
          Verifying Auction Scoreboard Unlock Pass...
        </p>
      </div>
    );
  }

  if (!hasAuctionAccess) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl bg-white border-2 border-[#FF8C00]/50 p-6 sm:p-8 shadow-lg space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-slate-900 border border-[#FFD700]/70 flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6 text-[#FFD700]" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display font-black text-lg sm:text-xl text-slate-900">
              Auction Scoreboard — Admin Unlock Code Required
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Auction Scoreboard access karne ke liye Admin se mila hua Unlock Code dalein (₹
              {TOURNAMENT_PRICE_PER_DAY_INR} / Day — 1 Day, 3 Days, 7 Days, 30 Days ya Custom Days).
              Code Firebase Firestore se permanently verify hoga.
            </p>
          </div>
        </div>

        {!unlockStatus.firebaseReady && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs text-amber-900">
              <p className="font-extrabold">Google Verification Required</p>
              <p className="mt-0.5">
                Unlock code verify karne ke liye apna Google account sign in karein.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                setUnlockError(null);
                const res = await signInFirebase();
                if (!res.ok && res.error) setUnlockError(res.error);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-[#FFE600] text-xs font-extrabold whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign In with Google</span>
            </button>
          </div>
        )}

        <form onSubmit={handleRedeemUnlockCode} className="space-y-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor="auction-unlock-code-input"
              className="block text-xs font-extrabold uppercase tracking-wider text-slate-700"
            >
              Enter Admin Unlock Code
            </label>
            <input
              id="auction-unlock-code-input"
              type="text"
              value={unlockCodeInput}
              onChange={(e) => setUnlockCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g. STAREVENT-XXXX-XXXX"
              autoComplete="off"
              className="w-full px-3.5 py-3 rounded-xl bg-slate-50 border-2 border-slate-300 focus:border-[#FF8C00] focus:bg-white focus:outline-none font-mono text-sm font-black tracking-wider text-slate-900 uppercase"
            />
          </div>

          {unlockError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-300 px-3.5 py-2.5 text-xs font-bold text-red-700"
            >
              {unlockError}
            </div>
          )}

          <button
            type="submit"
            disabled={redeemingCode}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl wo-btn-primary text-xs sm:text-sm font-extrabold uppercase tracking-wider disabled:opacity-60"
          >
            {redeemingCode ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {redeemingCode ? 'Verifying Unlock Code...' : 'Unlock Auction Scoreboard'}
            </span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Active Unlock Pass Status Banner */}
      <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
          <div className="min-w-0 text-xs">
            {isOwnerAccount && !activePass ? (
              <p className="font-extrabold text-emerald-950">
                Owner Admin Access Active · Auction Scoreboard Unlocked
              </p>
            ) : activePass ? (
              <>
                <p className="font-extrabold text-emerald-950">
                  Auction Scoreboard Unlocked · Code{' '}
                  <span className="font-mono">{activePass.code}</span> (
                  {activePass.duration_days} Day{activePass.duration_days === 1 ? '' : 's'})
                </p>
                <p className="text-[11px] text-emerald-800">
                  Valid till {formatPassExpiryLabel(activePass.expires_at)} · Verified via
                  Firebase Firestore
                </p>
              </>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setUnlockError(null);
            setUnlockCodeInput('');
            setUnlockModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold whitespace-nowrap"
        >
          <KeyRound className="w-3.5 h-3.5 text-[#FFE600]" aria-hidden="true" />
          <span>Enter Another Code</span>
        </button>
      </div>

      {/* Top Broadcast Header & vMix/OBS Overlay Link Bar */}
      <div className="rounded-xl bg-white border border-slate-200 p-4 shadow-xs space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#0F172A] to-[#1E293B] border border-[#FFD700]/60 flex items-center justify-center shrink-0 shadow-sm">
              <Gavel className="w-5 h-5 text-[#FFD700]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-black text-base sm:text-xl text-slate-900">
                Auction Scoreboard
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Bottom-docked Big PNG Auction Scoreboard with instant theme switching, uploaded player photo sync for vMix &amp; OBS, and live SOLD team name display.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(auctionOverlayUrl, 'Transparent vMix / OBS Auction Link')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg wo-btn-primary text-xs font-extrabold whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy vMix / OBS Link</span>
            </button>
          </div>
        </div>

        {/* Live Auction Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
            <p className="text-[11px] font-bold uppercase text-slate-500">Roster Players</p>
            <p className="font-mono text-lg font-black text-slate-900 tabular-nums">
              {state.players.length}
            </p>
          </div>
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2">
            <p className="text-[11px] font-bold uppercase text-red-700">Sold Players</p>
            <p className="font-mono text-lg font-black text-red-700 tabular-nums">
              {soldCount}
            </p>
          </div>
          <div className="rounded-lg bg-slate-100 border border-slate-200 px-3 py-2">
            <p className="text-[11px] font-bold uppercase text-slate-600">Unsold Players</p>
            <p className="font-mono text-lg font-black text-slate-700 tabular-nums">
              {unsoldCount}
            </p>
          </div>
          <div className="rounded-lg bg-amber-50 border border-amber-300 px-3 py-2">
            <p className="text-[11px] font-bold uppercase text-amber-800">Total Sold Points</p>
            <p className="font-mono text-lg font-black text-amber-900 tabular-nums">
              {totalSoldPts} PTS
            </p>
          </div>
        </div>
      </div>

      {/* Main Unified Studio: All Themes Inside ONE Scoreboard Frame + Operator Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Live Bottom-Docked Broadcast Monitor with Integrated Theme Switcher */}
        <div className="xl:col-span-7 xl:order-2 space-y-3">
          <div className="rounded-xl bg-[#090C14] border-2 border-[#D4AF37]/70 overflow-hidden shadow-xl">
            {/* Unified Header Bar with All 3 Themes in One Switcher */}
            <div className="px-3.5 py-2.5 bg-[#0D1322] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <span className="font-mono text-xs font-extrabold text-[#FFD700] tracking-wider uppercase">
                  AUCTION SCOREBOARD · {activeStyleMeta.shortLabel}
                </span>
              </div>

              {/* All 3 Themes Inside One Switcher */}
              <div className="flex flex-wrap items-center gap-1.5">
                {AUCTION_STYLE_THEMES.map((theme) => {
                  const selected = state.style === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setStyle(theme.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-black uppercase transition-colors ${
                        selected
                          ? 'bg-[#FFD700] text-slate-950 shadow-xs'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      {theme.shortLabel}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    setStageBg((prev) => (prev === 'arena' ? 'checker' : 'arena'))
                  }
                  className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold"
                >
                  BG: {stageBg === 'arena' ? 'Arena' : 'Grid'}
                </button>
              </div>
            </div>

            <AuctionScoreboardStage
              state={state}
              stageBackground={stageBg}
              className="w-full"
            />
          </div>

          {/* Broadcast Screen Switcher & Live Stage Toggles */}
          <div className="rounded-xl bg-[#0D1322] border border-slate-800 p-3.5 text-white shadow-sm space-y-3">
            {/* 4-View Live Screen Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'auction' as AuctionScreenView, label: 'Auction', Icon: Monitor },
                    { id: 'profile' as AuctionScreenView, label: 'Profile', Icon: UserSquare2 },
                    { id: 'squad' as AuctionScreenView, label: 'Team 15', Icon: Users },
                    { id: 'top5' as AuctionScreenView, label: 'Top 5 Bids', Icon: Trophy },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = !state.allCleared && state.activeView === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveView(id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black uppercase transition-colors ${
                        active
                          ? 'bg-[#FFD700] text-slate-950 shadow-xs'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={toggleClearAllGraphics}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black uppercase transition-colors ${
                  state.allCleared
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-slate-800 hover:bg-red-700/80 text-red-300 border border-red-500/40'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{state.allCleared ? 'RESTORE GRAPHIC' : 'CLEAR ALL GRAPHIC'}</span>
              </button>
            </div>

            {/* Sidebar, Sold Ticker, Top 5 Modes & Team 15 Selector */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={toggleTeamBalanceSidebar}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-extrabold transition-colors ${
                  state.teamBalanceVisible
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Team Balance: {state.teamBalanceVisible ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={toggleSoldTicker}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-extrabold transition-colors ${
                  state.tickerVisible
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
              >
                <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sold Ticker: {state.tickerVisible ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() => showTop5WithMode('lower')}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-extrabold transition-colors ${
                  state.activeView === 'top5' && state.top5Mode === 'lower' && !state.allCleared
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-sky-300'
                }`}
              >
                Top 5 Compact Left
              </button>

              <button
                type="button"
                onClick={() => showTop5WithMode('full')}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-extrabold transition-colors ${
                  state.activeView === 'top5' && state.top5Mode === 'full' && !state.allCleared
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 hover:bg-slate-700 text-sky-300'
                }`}
              >
                Top 5 Full Screen
              </button>

              {(state.teams || []).length > 0 && (
                <div className="flex items-center gap-1.5 ml-auto">
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Team 15 Grid:
                  </span>
                  <select
                    value={state.selectedSquadTeamId || state.teams[0]?.id || ''}
                    onChange={(e) => setSquadTeamForGrid(e.target.value, true)}
                    className="px-2 py-1 rounded-md bg-slate-900 border border-[#FFD700]/60 text-[#FFD700] text-[11px] font-extrabold uppercase focus:outline-none"
                  >
                    {state.teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Quick Live Action Strip below preview */}
          <div className="rounded-xl bg-white border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleBoardVisibility}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold text-white ${
                  state.boardVisible
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-orange-600 hover:bg-orange-700'
                }`}
              >
                {state.boardVisible ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{state.boardVisible ? 'HIDE BOARD' : 'SHOW BOARD'}</span>
              </button>

              <button
                type="button"
                onClick={cycleStyle}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold"
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CHANGE THEME ({activeStyleMeta.shortLabel})</span>
              </button>

              <button
                type="button"
                onClick={nextPlayer}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold"
              >
                <span>NEXT PLAYER</span>
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadSummaryReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-extrabold"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>DOWNLOAD REPORT</span>
            </button>
          </div>
        </div>

        {/* Operator Control Panel */}
        <div className="xl:col-span-5 xl:order-1 rounded-xl bg-[#0A0E18] border-2 border-[#D4AF37]/80 p-4 text-white shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h3 className="font-display font-black text-sm text-[#FFD700] tracking-wide">
              AUCTION SCOREBOARD CONTROLS
            </h3>
            <span className="font-mono text-[11px] text-slate-400">
              {state.activeIdx + 1} / {state.players.length}
            </span>
          </div>

          {/* Points Bidding & Hammer Animation */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Points Bidding &amp; Hammer Animation
              </p>
              <button
                type="button"
                onClick={resetActivePlayerBid}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-amber-300"
              >
                <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
                <span>Reset Bid</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase">
                  Base Points
                </label>
                <input
                  type="number"
                  value={activePlayer?.basePts ?? 100}
                  onChange={(e) =>
                    updateActivePlayerField('basePts', parseInt(e.target.value, 10) || 0)
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs font-mono font-bold focus:border-[#FFD700] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#FFD700] mb-1 uppercase">
                  Current Points
                </label>
                <input
                  type="number"
                  value={activePlayer?.currPts ?? 100}
                  onChange={(e) =>
                    updateActivePlayerField('currPts', parseInt(e.target.value, 10) || 0)
                  }
                  className="w-full px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-[#FFD700] text-xs font-mono font-bold focus:border-[#FFD700] focus:outline-none"
                />
              </div>
            </div>

            {/* 4 Customizable Large Gold Quick-Bid Buttons */}
            <div className="grid grid-cols-4 gap-1.5">
              {state.increments.map((inc, slotIdx) => (
                <button
                  key={slotIdx}
                  type="button"
                  onClick={() => addPoints(inc)}
                  className="py-2 rounded-md bg-[#D4AF37] hover:bg-[#F3CE52] text-slate-950 font-black text-xs transition-colors"
                >
                  +{inc} PTS
                </button>
              ))}
            </div>

            {/* Customize Point Buttons Row */}
            <div className="rounded-lg bg-[#111827] border border-slate-800 px-2.5 py-2 space-y-1.5">
              <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                Customize Point Buttons
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {([0, 1, 2, 3] as const).map((slotIdx) => (
                  <input
                    key={slotIdx}
                    type="number"
                    min={1}
                    value={state.increments[slotIdx]}
                    onChange={(e) => updateIncrementSlot(slotIdx, e.target.value)}
                    aria-label={`Bid increment ${slotIdx + 1}`}
                    className="w-full px-2 py-1 rounded bg-[#1A2234] border border-[#364159] text-[#FFD700] text-[11px] font-mono font-bold text-center focus:border-[#FFD700] focus:outline-none"
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[10px] font-bold text-[#FFD700] uppercase tracking-wider">
                  Sold To Team Name (Live Scoreboard Team)
                </label>
                <span className="font-mono text-[10px] text-slate-400">
                  {(state.teams || []).length} Team{(state.teams || []).length === 1 ? '' : 's'}
                </span>
              </div>

              <input
                type="text"
                value={state.soldTeamInput}
                onChange={(e) => updateSoldTeamName(e.target.value)}
                placeholder="Enter or Click Team Below"
                className="w-full px-2.5 py-2 rounded-md bg-[#1A2234] border border-[#FFD700]/60 text-white text-xs font-extrabold uppercase focus:border-[#FFD700] focus:outline-none"
              />

              {/* Quick Add Auction Team + Team PDF Folder Update Bar */}
              <div className="rounded-lg bg-[#111827] border border-slate-700/80 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
                    Add Auction Team &amp; Team PDF Folder
                  </p>
                  <span className="text-[9.5px] font-bold text-amber-300">
                    Color + PDF Sync
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-1.5 items-center">
                  <input
                    type="text"
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAuctionTeam();
                      }
                    }}
                    placeholder="New Team Name"
                    className="col-span-5 px-2 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs font-bold uppercase focus:border-[#FFD700] focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newTeamPurse}
                    onChange={(e) => setNewTeamPurse(e.target.value)}
                    placeholder="Purse Pts"
                    title="Team Budget / Purse Points"
                    className="col-span-3 px-2 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-[#FFD700] text-xs font-mono font-bold focus:border-[#FFD700] focus:outline-none"
                  />
                  <input
                    type="color"
                    value={newTeamColor}
                    onChange={(e) => setNewTeamColor(e.target.value)}
                    title="Pick Team Color"
                    aria-label="Pick new team color"
                    className="col-span-1 h-8 w-full rounded cursor-pointer bg-transparent border border-[#364159] p-0.5"
                  />
                  <button
                    type="button"
                    onClick={handleAddAuctionTeam}
                    className="col-span-3 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black"
                  >
                    <Plus className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>TEAM</span>
                  </button>
                </div>

                {/* Hidden inputs for Team PDF / Folder Update & Team Logo */}
                <input
                  ref={teamPdfUploadInputRef}
                  type="file"
                  accept=".pdf,.xlsx,.xls,.csv,.txt,application/pdf"
                  multiple
                  onChange={handleTeamPdfFolderImport}
                  className="hidden"
                />
                <input
                  ref={(el) => {
                    teamPdfFolderInputRef.current = el;
                    if (el) {
                      el.setAttribute('webkitdirectory', '');
                      el.setAttribute('directory', '');
                    }
                  }}
                  type="file"
                  multiple
                  onChange={handleTeamPdfFolderImport}
                  className="hidden"
                />
                <input
                  ref={singleTeamPdfInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={handleSingleTeamPdfUpdate}
                  className="hidden"
                />
                <input
                  ref={teamLogoInputRef}
                  type="file"
                  accept="image/png,image/*"
                  onChange={handleTeamLogoUpload}
                  className="hidden"
                />

                <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={importingTeamPdf}
                    onClick={() => teamPdfUploadInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-[10px] font-extrabold disabled:opacity-60"
                  >
                    <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>UPLOAD PDF</span>
                  </button>
                  <button
                    type="button"
                    disabled={importingTeamPdf}
                    onClick={() => teamPdfFolderInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black disabled:opacity-60"
                  >
                    {importingTeamPdf ? (
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                      <FolderUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>PDF FOLDER</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingTeamPdfZip}
                    onClick={handleDownloadAllTeamsPdfZip}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-violet-700 hover:bg-violet-600 text-white text-[10px] font-extrabold disabled:opacity-60"
                  >
                    {exportingTeamPdfZip ? (
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                      <FolderArchive className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>SAVE ZIP</span>
                  </button>
                </div>
              </div>

              {/* Selectable Auction Teams Chips */}
              {auctionTeamBoards.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {auctionTeamBoards.map((grp) => {
                    const isPicked =
                      state.soldTeamInput.trim().toUpperCase() === grp.teamName;
                    const remainingPurse =
                      grp.pursePts > 0 ? grp.pursePts - grp.totalPts : null;
                    return (
                      <div
                        key={grp.teamName}
                        className={`inline-flex items-center rounded border text-[10px] font-extrabold transition-colors ${
                          isPicked
                            ? 'bg-[#FFD700] border-[#FFD700] text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => updateSoldTeamName(grp.teamName)}
                          className="px-2 py-1 truncate max-w-[180px] text-left"
                        >
                          <span>{grp.teamName}</span>
                          {remainingPurse !== null && (
                            <span
                              className={`ml-1.5 font-mono text-[9.5px] ${
                                isPicked
                                  ? 'text-slate-900/80'
                                  : remainingPurse < 0
                                    ? 'text-red-400'
                                    : 'text-emerald-300'
                              }`}
                            >
                              ({remainingPurse} PTS)
                            </span>
                          )}
                        </button>
                        {grp.id && (
                          <button
                            type="button"
                            aria-label={`Remove team ${grp.teamName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveAuctionTeam(grp.id!, grp.teamName);
                            }}
                            className={`pr-1.5 pl-0.5 py-1 opacity-75 hover:opacity-100 ${
                              isPicked ? 'text-slate-950' : 'text-red-300 hover:text-red-200'
                            }`}
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => triggerHammer('SOLD')}
                className="py-2 rounded-md bg-red-600 hover:bg-red-700 text-white font-black text-xs flex items-center justify-center gap-1"
              >
                <Gavel className="w-3.5 h-3.5" aria-hidden="true" />
                <span>HAMMER SOLD</span>
              </button>
              <button
                type="button"
                onClick={() => triggerHammer('UNSOLD')}
                className="py-2 rounded-md bg-slate-600 hover:bg-slate-500 text-white font-black text-xs"
              >
                UNSOLD
              </button>
              <button
                type="button"
                onClick={() => triggerHammer('CLEAR')}
                className="py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>RESET</span>
              </button>
            </div>
          </div>

          {/* Active Player Details & PNG Size */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Active Player Details &amp; PNG Size
            </p>
            <input
              type="text"
              value={activePlayer?.name ?? ''}
              onChange={(e) => updateActivePlayerField('name', e.target.value.toUpperCase())}
              placeholder="Player Name"
              className="w-full px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs font-bold uppercase"
            />
            <div className="grid grid-cols-12 gap-1.5">
              <input
                type="text"
                value={activePlayer?.role ?? ''}
                onChange={(e) =>
                  updateActivePlayerField('role', e.target.value.toUpperCase())
                }
                placeholder="Role"
                className="col-span-5 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs uppercase"
              />
              <input
                type="text"
                value={activePlayer?.age ?? ''}
                onChange={(e) => updateActivePlayerField('age', e.target.value)}
                placeholder="Age"
                className="col-span-2 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs text-center"
              />
              <input
                type="text"
                value={activePlayer?.loc ?? ''}
                onChange={(e) =>
                  updateActivePlayerField('loc', e.target.value.toUpperCase())
                }
                placeholder="Village / Team"
                className="col-span-5 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs uppercase"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={activePlayer?.prev ?? ''}
                onChange={(e) =>
                  updateActivePlayerField('prev', e.target.value.toUpperCase())
                }
                placeholder="Category / Prev Team"
                className="w-full px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs uppercase"
              />
              <input
                type="text"
                value={state.brandText}
                onChange={(e) =>
                  updateState((prev) => ({ ...prev, brandText: e.target.value }))
                }
                placeholder="Brand (starevent.live)"
                className="w-full px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-[#FFD700] text-xs font-bold"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={activePhotoInputRef}
                type="file"
                accept="image/png,image/*"
                onChange={handleActivePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => activePhotoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white disabled:opacity-60"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#FFD700]" aria-hidden="true" />
                <span>{uploadingPhoto ? 'Syncing...' : 'Upload Player PNG'}</span>
              </button>

              <div className="flex-1 flex items-center gap-2">
                <span className="text-[11px] font-bold text-[#FFD700] whitespace-nowrap">
                  PNG SIZE:
                </span>
                <input
                  type="range"
                  min={80}
                  max={155}
                  value={state.photoZoom}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      photoZoom: parseInt(e.target.value, 10) || 115,
                    }))
                  }
                  className="flex-1 accent-[#FFD700]"
                />
                <span className="font-mono text-[11px] font-bold w-10 text-right tabular-nums">
                  {state.photoZoom}%
                </span>
              </div>
            </div>

            {/* Google Drive Image Link Quick-Updater */}
            <div className="flex items-center gap-1.5 pt-1">
              <div className="relative flex-1">
                <Link2
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={driveImageUrlInput}
                  onChange={(e) => setDriveImageUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyDrivePicUrl();
                    }
                  }}
                  placeholder="Paste Google Drive Image Link..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs focus:border-[#FFD700] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyDrivePicUrl}
                className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-extrabold whitespace-nowrap"
              >
                Update Pic
              </button>
            </div>
          </div>

          {/* Bulk Base Points & Category Base Bet */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Bulk Base Points &amp; Category Base Bet
            </p>
            <div className="grid grid-cols-12 gap-1.5">
              <input
                type="number"
                min={10}
                value={bulkBasePtsInput}
                onChange={(e) => setBulkBasePtsInput(e.target.value)}
                placeholder="Base Pts for All"
                className="col-span-7 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs font-mono font-bold"
              />
              <button
                type="button"
                onClick={handleApplySameBaseForAll}
                className="col-span-5 py-1.5 px-2 rounded-md bg-slate-700 hover:bg-slate-600 text-[#FFD700] text-[11px] font-extrabold"
              >
                Set All Base
              </button>
            </div>

            <div className="grid grid-cols-12 gap-1.5">
              <select
                value={catBaseRole}
                onChange={(e) => setCatBaseRole(e.target.value)}
                className="col-span-5 px-2 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-[11px] font-bold uppercase"
              >
                {availableRoles.map((roleOpt) => (
                  <option key={roleOpt} value={roleOpt}>
                    {roleOpt}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={10}
                value={catBasePtsInput}
                onChange={(e) => setCatBasePtsInput(e.target.value)}
                placeholder="Cat Bet"
                className="col-span-3 px-2 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-[#FFD700] text-xs font-mono font-bold"
              />
              <button
                type="button"
                onClick={handleApplyCategoryBaseBet}
                className="col-span-4 py-1.5 px-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black"
              >
                Set Cat Bet
              </button>
            </div>
          </div>

          {/* Add Player & Roster Import */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Add Player &amp; Roster Import
              </p>
              {state.players.length > 1 && (
                <button
                  type="button"
                  onClick={handleResetAuctionRoster}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-400/40 text-[10px] font-bold text-red-300"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset Roster</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-12 gap-1.5">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Player Full Name"
                className="col-span-8 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs"
              />
              <input
                type="number"
                value={newBase}
                onChange={(e) => setNewBase(e.target.value)}
                placeholder="Base Pts"
                className="col-span-4 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-12 gap-1.5">
              <input
                type="text"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                placeholder="Role"
                className="col-span-5 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs"
              />
              <input
                type="text"
                value={newAge}
                onChange={(e) => setNewAge(e.target.value)}
                placeholder="Age"
                className="col-span-2 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs text-center"
              />
              <input
                type="text"
                value={newLoc}
                onChange={(e) => setNewLoc(e.target.value)}
                placeholder="Village"
                className="col-span-5 px-2.5 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <input
                ref={newPhotoInputRef}
                type="file"
                accept="image/png,image/*"
                onChange={handleNewPhotoChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => newPhotoInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 truncate"
              >
                {newPhotoPreview ? (
                  <img
                    src={newPhotoPreview}
                    alt="Selected player"
                    className="w-5 h-5 rounded object-cover border border-[#FFD700] shrink-0"
                  />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5 text-[#FFD700] shrink-0" aria-hidden="true" />
                )}
                <span>{newPhotoPreview ? 'Photo Ready for vMix' : 'Select PNG Photo'}</span>
              </button>
              <button
                type="button"
                onClick={handleAddPlayer}
                className="inline-flex items-center justify-center gap-1 px-4 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ADD</span>
              </button>
            </div>

            {/* Excel Sheet + Bulk Player Pics Import Box */}
            <div className="rounded-lg bg-[#121A2B] border border-emerald-500/40 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-black uppercase tracking-wider text-emerald-400">
                  Excel Sheet &amp; Player Pics Upload
                </span>
                <button
                  type="button"
                  onClick={() => {
                    downloadAuctionExcelTemplate();
                    onToast('Excel template downloaded');
                  }}
                  className="text-[10px] font-bold text-[#FFD700] hover:underline whitespace-nowrap"
                >
                  Download .XLSX Template
                </button>
              </div>

              <input
                ref={excelImportInputRef}
                type="file"
                accept=".xlsx,.xls,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                onChange={handleExcelUpload}
                className="hidden"
              />
              <input
                ref={bulkPhotosInputRef}
                type="file"
                accept="image/png,image/*"
                multiple
                onChange={handleBulkPhotosUpload}
                className="hidden"
              />
              <input
                ref={rowPhotoInputRef}
                type="file"
                accept="image/png,image/*"
                onChange={handleRowPhotoUpload}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={importingExcel}
                  onClick={() => excelImportInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold disabled:opacity-60"
                >
                  {importingExcel ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{importingExcel ? 'READING...' : 'UPLOAD EXCEL'}</span>
                </button>

                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => bulkPhotosInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-black disabled:opacity-60"
                >
                  <Images className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{uploadingPhoto ? 'SYNCING...' : 'BULK ADD PICS'}</span>
                </button>
              </div>

              <p className="text-[10px] text-slate-400 leading-snug">
                Excel me embedded photos ya Photo URL/Drive link automatically load honge. Alag folder ki pics ek sath add karne ke liye <strong className="text-amber-300">BULK ADD PICS</strong> ya har player row ka camera icon use karein.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <input
                ref={rosterImportInputRef}
                type="file"
                accept=".xlsx,.xls,.pdf,.csv,.txt,application/pdf,text/csv,text/plain"
                onChange={handleImportRosterFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => rosterImportInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-extrabold"
              >
                <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>IMPORT PDF / CSV</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSummaryReport}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-violet-700 hover:bg-violet-600 text-white text-[11px] font-extrabold"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>DOWNLOAD REPORT</span>
              </button>
            </div>
          </div>

          {/* Search Player by Serial No or Name + Roster List */}
          <div className="space-y-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={playerSearchQuery}
                onChange={(e) => setPlayerSearchQuery(e.target.value)}
                placeholder="Search Serial No or Player Name..."
                className="w-full pl-8 pr-8 py-1.5 rounded-md bg-[#111827] border border-[#364159] text-white text-xs focus:border-[#FFD700] focus:outline-none"
              />
              {playerSearchQuery && (
                <button
                  type="button"
                  onClick={() => setPlayerSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="rounded-lg border border-[#2C374F] bg-[#0F1522] max-h-[380px] overflow-y-auto overscroll-auto divide-y divide-[#1E273B]">
              {filteredRosterEntries.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-slate-400">
                  No player matched "{playerSearchQuery}"
                </p>
              ) : (
                filteredRosterEntries.map(({ player: p, idx }) => {
                  const isActive = idx === state.activeIdx;
                  const hasRealPhoto = Boolean(p.photo && p.photo !== DEFAULT_AUCTION_PLAYER_PHOTO);
                  return (
                    <div
                      key={p.id}
                      onClick={() => selectPlayer(idx)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 cursor-pointer text-xs transition-colors ${
                        isActive
                          ? 'bg-[#D4AF37]/20 border-l-3 border-[#FFD700]'
                          : 'hover:bg-slate-800/80'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <button
                          type="button"
                          title={hasRealPhoto ? 'Change player pic' : 'Add player pic'}
                          onClick={(e) => {
                            e.stopPropagation();
                            setRowPhotoTargetIdx(idx);
                            rowPhotoInputRef.current?.click();
                          }}
                          className={`relative w-8 h-8 rounded-full overflow-hidden shrink-0 border flex items-center justify-center bg-slate-900 group ${
                            hasRealPhoto ? 'border-[#FFD700]' : 'border-slate-600 hover:border-[#FFD700]'
                          }`}
                        >
                          <img
                            src={p.photo || DEFAULT_AUCTION_PLAYER_PHOTO}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                            <Camera className="w-3.5 h-3.5 text-[#FFD700]" aria-hidden="true" />
                          </span>
                        </button>

                        <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-white truncate">
                            {p.serial || idx + 1}. {p.name}
                          </span>
                          {p.status === 'SOLD' && (
                            <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9.5px] font-black uppercase">
                              SOLD · {p.soldTo}
                            </span>
                          )}
                          {p.status === 'UNSOLD' && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-500 text-white text-[9.5px] font-black uppercase">
                              UNSOLD
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono font-bold text-[#FFD700] tabular-nums">
                          {p.currPts} PTS
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRowPhotoTargetIdx(idx);
                            rowPhotoInputRef.current?.click();
                          }}
                          title="Upload / Change Pic"
                          aria-label={`Upload photo for ${p.name}`}
                          className="p-1 rounded text-amber-300 hover:text-[#FFD700] hover:bg-slate-800"
                        >
                          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {state.players.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemovePlayer(idx);
                            }}
                            aria-label={`Remove ${p.name}`}
                            className="p-1 text-red-400 hover:text-red-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Auction Teams: Colors, Logos, Editable Purse, Balance Drawer & Team PDFs */}
      {auctionTeamBoards.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
                Auction Teams, Colors, Balances &amp; Team PDFs
              </h3>
              <p className="text-[11px] text-slate-500">
                Edit team color, logo, name &amp; purse, inspect live remaining balance, jump to Team 15 grid, or update/download team PDFs.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={exportingTeamPdfZip}
                onClick={handleDownloadAllTeamsPdfZip}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-extrabold disabled:opacity-60"
              >
                <FolderArchive className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download All Teams PDF Folder</span>
              </button>
              <span className="text-xs font-mono font-bold text-red-600">
                {auctionTeamBoards.length} Team{auctionTeamBoards.length === 1 ? '' : 's'} ·{' '}
                {soldCount} Sold
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {auctionTeamBoards.map((group) => {
              const remainingPurse =
                group.pursePts > 0 ? group.pursePts - group.totalPts : null;
              const isDrawerOpen = expandedBalanceTeamKey === group.teamName;
              return (
                <div
                  key={group.teamName}
                  className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shadow-xs"
                  style={{ borderTop: `4px solid ${group.color}` }}
                >
                  <div className="px-3 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        disabled={!group.id}
                        title={group.id ? 'Click to upload team logo' : 'Add team to upload logo'}
                        onClick={() => {
                          if (!group.id) return;
                          setTeamLogoTargetId(group.id);
                          teamLogoInputRef.current?.click();
                        }}
                        className="w-8 h-8 rounded-md bg-slate-800 border border-slate-700 overflow-hidden shrink-0 flex items-center justify-center hover:border-[#FFD700]"
                      >
                        <img
                          src={group.logo || DEFAULT_AUCTION_TEAM_LOGO}
                          alt={group.teamName}
                          className="w-full h-full object-contain p-0.5"
                        />
                      </button>

                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => updateSoldTeamName(group.teamName)}
                          className="font-display font-black text-xs sm:text-sm text-[#FFD700] hover:underline truncate block max-w-[165px] text-left"
                        >
                          {group.teamName}
                        </button>
                        <span className="font-mono text-[10px] text-slate-300 tabular-nums">
                          {group.players.length} Players · Spent {group.totalPts} PTS
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {group.id && (
                        <label
                          title="Change Team Color"
                          className="inline-flex items-center cursor-pointer"
                        >
                          <Palette className="w-3.5 h-3.5 text-slate-300 mr-1" aria-hidden="true" />
                          <input
                            type="color"
                            value={group.color}
                            onChange={(e) =>
                              handleUpdateAuctionTeam(group.id!, { color: e.target.value })
                            }
                            aria-label={`Team color for ${group.teamName}`}
                            className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0"
                          />
                        </label>
                      )}
                      {group.id && (
                        <button
                          type="button"
                          aria-label={`Delete team ${group.teamName}`}
                          onClick={() => handleRemoveAuctionTeam(group.id!, group.teamName)}
                          className="p-1 text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Team Name & Purse Editor (for registered teams) */}
                  {group.id && (
                    <div className="px-3 py-2 bg-white border-b border-slate-200 grid grid-cols-12 gap-1.5">
                      <input
                        type="text"
                        value={group.teamName}
                        onChange={(e) =>
                          handleUpdateAuctionTeam(group.id!, { name: e.target.value })
                        }
                        aria-label="Edit team name"
                        className="col-span-7 px-2 py-1 rounded bg-slate-50 border border-slate-200 text-slate-900 text-[11px] font-bold uppercase focus:border-slate-400 focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0}
                        value={group.pursePts}
                        onChange={(e) =>
                          handleUpdateAuctionTeam(group.id!, {
                            pursePts: Math.max(0, parseInt(e.target.value, 10) || 0),
                          })
                        }
                        aria-label="Edit team purse points"
                        title="Edit Total Purse Points"
                        className="col-span-5 px-2 py-1 rounded bg-slate-50 border border-slate-200 text-slate-900 text-[11px] font-mono font-bold focus:border-slate-400 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Live Purse / Spent / Left Strip */}
                  <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-[11px] font-mono font-bold">
                    <span className="text-slate-600">
                      PURSE: {group.pursePts > 0 ? `${group.pursePts} PTS` : 'OPEN'}
                    </span>
                    <span
                      className={
                        remainingPurse !== null && remainingPurse < 0
                          ? 'text-red-600'
                          : 'text-emerald-700'
                      }
                    >
                      {remainingPurse !== null
                        ? `LEFT: ${remainingPurse} PTS`
                        : `SPENT: ${group.totalPts} PTS`}
                    </span>
                  </div>

                  {/* Per-Team Actions: Balance Drawer, Show Team 15, Update PDF, Download PDF */}
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBalanceTeamKey((prev) =>
                          prev === group.teamName ? null : group.teamName
                        )
                      }
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10.5px] font-extrabold ${
                        isDrawerOpen
                          ? 'bg-slate-900 text-[#FFD700]'
                          : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Wallet className="w-3 h-3" aria-hidden="true" />
                      <span>{isDrawerOpen ? 'Hide Balance' : 'Balance'}</span>
                    </button>

                    {group.id && (
                      <button
                        type="button"
                        onClick={() => setSquadTeamForGrid(group.id!, true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white text-[10.5px] font-extrabold"
                      >
                        <Users className="w-3 h-3" aria-hidden="true" />
                        <span>Team 15</span>
                      </button>
                    )}

                    {group.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setTeamPdfTargetId(group.id!);
                          singleTeamPdfInputRef.current?.click();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500 hover:bg-amber-600 text-slate-950 text-[10.5px] font-black"
                      >
                        <FileUp className="w-3 h-3" aria-hidden="true" />
                        <span>Update PDF</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const fileName = downloadSingleTeamSquadPdf(
                          group.teamName,
                          group.pursePts,
                          group.players,
                          state.brandText
                        );
                        onToast(`Downloaded ${fileName}`);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-extrabold"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>PDF</span>
                    </button>
                  </div>

                  {group.pdfFileName && (
                    <div className="px-3 py-1 bg-amber-50 border-b border-amber-200 text-[10px] font-semibold text-amber-900 truncate">
                      Linked PDF: {group.pdfFileName}
                    </div>
                  )}

                  {/* Team Balance Detail Drawer */}
                  {isDrawerOpen && (
                    <div className="px-3 py-2 bg-slate-900 text-white grid grid-cols-3 gap-1.5 text-center border-b border-slate-700">
                      <div className="rounded bg-slate-800 p-1.5">
                        <p className="text-[9px] uppercase text-slate-400 font-bold">Total</p>
                        <p className="font-mono text-xs font-black text-white tabular-nums">
                          {group.pursePts}
                        </p>
                      </div>
                      <div className="rounded bg-slate-800 p-1.5">
                        <p className="text-[9px] uppercase text-slate-400 font-bold">Spent</p>
                        <p className="font-mono text-xs font-black text-red-400 tabular-nums">
                          {group.totalPts}
                        </p>
                      </div>
                      <div className="rounded bg-slate-800 p-1.5">
                        <p className="text-[9px] uppercase text-slate-400 font-bold">Left</p>
                        <p className="font-mono text-xs font-black text-emerald-400 tabular-nums">
                          {remainingPurse !== null ? remainingPurse : '--'}
                        </p>
                      </div>
                    </div>
                  )}

                  {group.players.length === 0 ? (
                    <p className="px-3.5 py-3 text-xs text-slate-500">
                      No players bought yet
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 px-3 py-1.5">
                      {group.players.map((pl) => (
                        <li
                          key={pl.id}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-bold text-slate-800 truncate">{pl.name}</span>
                          <span className="font-mono font-extrabold text-red-600 shrink-0 tabular-nums">
                            {pl.currPts} PTS
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sold Players (Edit Final Price) Panel */}
      {soldPlayers.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
                Sold Players (Edit Final Price)
              </h3>
              <p className="text-[11px] text-slate-500">
                Changing any final bid price immediately updates Team Balance, Top 5 Bids, and the live Players Sold Ticker.
              </p>
            </div>
            <span className="font-mono text-xs font-extrabold text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-md tabular-nums">
              Total Sold: {totalSoldPts} PTS
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {soldPlayers.map((pl) => {
              const matchedTeam = (state.teams || []).find(
                (t) =>
                  t.id === pl.soldToTeamId ||
                  t.name.trim().toUpperCase() === (pl.soldTo || '').trim().toUpperCase()
              );
              const badgeColor = matchedTeam?.color || '#dc2626';
              return (
                <div
                  key={pl.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 truncate">
                      {pl.name}
                    </p>
                    <span
                      className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-black text-white uppercase"
                      style={{ backgroundColor: badgeColor }}
                    >
                      {pl.soldTo || 'SOLD'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="number"
                      min={0}
                      value={pl.currPts}
                      onChange={(e) =>
                        handleUpdateSoldPlayerPrice(
                          pl.id,
                          parseInt(e.target.value, 10) || 0
                        )
                      }
                      aria-label={`Final sold price for ${pl.name}`}
                      className="w-20 px-2 py-1 rounded bg-white border border-slate-300 text-right font-mono text-xs font-black text-slate-900 focus:border-[#FF8C00] focus:outline-none"
                    />
                    <span className="text-[10px] font-extrabold text-slate-500">PTS</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Enter Another Unlock Code Modal */}
      {unlockModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Redeem Auction Unlock Code"
          onClick={() => setUnlockModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#FF8C00]" aria-hidden="true" />
                <h3 className="font-display font-bold text-base text-slate-900">
                  Enter Admin Unlock Code
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUnlockModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRedeemUnlockCode} className="space-y-3">
              <input
                type="text"
                value={unlockCodeInput}
                onChange={(e) => setUnlockCodeInput(e.target.value.toUpperCase())}
                placeholder="STAREVENT-XXXX-XXXX"
                className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#FF8C00] focus:outline-none font-mono text-sm font-black uppercase"
              />
              {unlockError && (
                <p className="text-xs font-bold text-red-600">{unlockError}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={redeemingCode}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase"
                >
                  {redeemingCode && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>Redeem Code</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
