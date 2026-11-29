import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileUp,
  Gavel,
  ImagePlus,
  Images,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react';
import { useOverlayAccess } from '../../context/OverlayAccessContext';
import {
  downloadAuctionExcelTemplate,
  matchBulkPhotosToPlayers,
  parseAuctionExcelFile,
} from '../../lib/auctionExcelImport';
import {
  redeemTournamentUnlockCode,
  TOURNAMENT_PRICE_PER_DAY_INR,
  type TournamentUnlockPass,
  useTournamentUnlockStatus,
} from '../../lib/tournamentUnlock';
import {
  AUCTION_STYLE_THEMES,
  AuctionPlayer,
  AuctionStyleId,
  AuctionTeam,
  compressAuctionPlayerPhoto,
  createInitialAuctionState,
  DEFAULT_AUCTION_PLAYER_PHOTO,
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
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [importingExcel, setImportingExcel] = useState(false);
  const [rowPhotoTargetIdx, setRowPhotoTargetIdx] = useState<number | null>(null);
  const newPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const activePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const rowPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const excelImportInputRef = useRef<HTMLInputElement | null>(null);
  const bulkPhotosInputRef = useRef<HTMLInputElement | null>(null);
  const rosterImportInputRef = useRef<HTMLInputElement | null>(null);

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
    }));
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
      return {
        ...prev,
        soldTeamInput: nextTeamRaw,
        players: isCurrentlySold
          ? prev.players.map((p, idx) =>
              idx === prev.activeIdx ? { ...p, soldTo: resolvedTeam } : p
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
          idx === prev.activeIdx ? { ...p, status: '', soldTo: '' } : p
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

    updateState((prev) => ({
      ...prev,
      redFlashMode: 'full-strike',
      hammerStrikeNonce: prev.hammerStrikeNonce + 1,
      players: prev.players.map((p, idx) =>
        idx === prev.activeIdx
          ? {
              ...p,
              status: type,
              soldTo: type === 'SOLD' ? team : '',
            }
          : p
      ),
    }));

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
    const createdTeam: AuctionTeam = {
      id: `auc_team_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanTeamName,
      pursePts: parsedPurse,
    };
    updateState((prev) => ({
      ...prev,
      teams: [...(prev.teams || []), createdTeam],
      soldTeamInput: cleanTeamName,
    }));
    setNewTeamName('');
    onToast(`Team "${cleanTeamName}" added to Auction`);
  };

  const handleRemoveAuctionTeam = (teamId: string, teamName: string) => {
    updateState((prev) => ({
      ...prev,
      teams: (prev.teams || []).filter((t) => t.id !== teamId),
    }));
    onToast(`Team "${teamName}" removed`);
  };

  const soldCount = state.players.filter((p) => p.status === 'SOLD').length;
  const unsoldCount = state.players.filter((p) => p.status === 'UNSOLD').length;
  const totalSoldPts = state.players
    .filter((p) => p.status === 'SOLD')
    .reduce((acc, p) => acc + (Number(p.currPts) || 0), 0);

  const auctionTeamBoards = useMemo(() => {
    const map = new Map<
      string,
      {
        id?: string;
        teamName: string;
        pursePts: number;
        players: AuctionPlayer[];
        totalPts: number;
      }
    >();

    for (const tm of state.teams || []) {
      const key = tm.name.trim().toUpperCase();
      if (!key) continue;
      map.set(key, {
        id: tm.id,
        teamName: key,
        pursePts: Math.max(0, Number(tm.pursePts) || 0),
        players: [],
        totalPts: 0,
      });
    }

    for (const p of state.players) {
      if (p.status !== 'SOLD') continue;
      const key = (p.soldTo || 'WINNING TEAM').trim().toUpperCase();
      const entry = map.get(key) ?? {
        teamName: key,
        pursePts: 0,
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
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Points Bidding &amp; Hammer Animation
            </p>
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

            <div className="grid grid-cols-4 gap-1.5">
              {[10, 20, 50, 100].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => addPoints(inc)}
                  className="py-2 rounded-md bg-[#D4AF37] hover:bg-[#F3CE52] text-slate-950 font-black text-xs transition-colors"
                >
                  +{inc} PTS
                </button>
              ))}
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

              {/* Quick Add Auction Team Bar */}
              <div className="rounded-lg bg-[#111827] border border-slate-700/80 p-2 space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
                  Add Auction Team
                </p>
                <div className="grid grid-cols-12 gap-1.5">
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
                    className="col-span-6 px-2 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs font-bold uppercase focus:border-[#FFD700] focus:outline-none"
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
                  <button
                    type="button"
                    onClick={handleAddAuctionTeam}
                    className="col-span-3 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black"
                  >
                    <Plus className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>TEAM</span>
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

          {/* Player Roster List (with Photo Thumbnail + 1-Click Add/Change Pic button) */}
          <div className="rounded-lg border border-[#2C374F] bg-[#0F1522] max-h-[380px] overflow-y-auto overscroll-auto divide-y divide-[#1E273B]">
            {state.players.map((p, idx) => {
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
                        {idx + 1}. {p.name}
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
            })}
          </div>
        </div>
      </div>

      {/* Auction Teams & Sold Squads Breakdown */}
      {auctionTeamBoards.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
              Auction Teams &amp; Sold Squads
            </h3>
            <span className="text-xs font-mono font-bold text-red-600">
              {auctionTeamBoards.length} Team{auctionTeamBoards.length === 1 ? '' : 's'} ·{' '}
              {soldCount} Sold
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {auctionTeamBoards.map((group) => {
              const remainingPurse =
                group.pursePts > 0 ? group.pursePts - group.totalPts : null;
              return (
                <div
                  key={group.teamName}
                  className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => updateSoldTeamName(group.teamName)}
                      className="font-display font-black text-xs sm:text-sm text-[#FFD700] hover:underline truncate text-left"
                    >
                      {group.teamName}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-[11px] font-bold text-slate-200 whitespace-nowrap tabular-nums">
                        {group.players.length}P · {group.totalPts} PTS
                      </span>
                      {group.id && (
                        <button
                          type="button"
                          aria-label={`Delete team ${group.teamName}`}
                          onClick={() => handleRemoveAuctionTeam(group.id!, group.teamName)}
                          className="p-0.5 text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  {remainingPurse !== null && (
                    <div className="px-3.5 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-[11px] font-mono font-bold">
                      <span className="text-slate-600">PURSE: {group.pursePts} PTS</span>
                      <span
                        className={
                          remainingPurse < 0 ? 'text-red-600' : 'text-emerald-700'
                        }
                      >
                        LEFT: {remainingPurse} PTS
                      </span>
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
