import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Gavel,
  ImagePlus,
  Layers,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  Tv,
  Users,
} from 'lucide-react';
import { CricketSuiteState } from '../../types/cricketSuite';
import {
  AUCTION_STYLE_THEMES,
  AuctionPlayer,
  AuctionStyleId,
  DEFAULT_AUCTION_PLAYER_PHOTO,
  useAuctionStore,
} from '../../types/auction';
import { AuctionScoreboardStage } from './AuctionScoreboardStage';

interface AuctionScoreboardStudioViewProps {
  uid: string;
  cricketState: CricketSuiteState;
  onToast: (msg: string) => void;
}

function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseImportedLines(rawText: string): Array<Omit<AuctionPlayer, 'id' | 'photo' | 'status' | 'soldTo'>> {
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
        age: (parts[4] && /^\d{1,2}$/.test(parts[4]) ? parts[4] : '25'),
        loc: (parts[2] || 'LOCAL').toUpperCase(),
        prev: 'IMPORTED ROSTER',
      });
    }
  }
  return parsed;
}

export function AuctionScoreboardStudioView({
  uid,
  cricketState,
  onToast,
}: AuctionScoreboardStudioViewProps) {
  const { state, updateState } = useAuctionStore(uid);
  const [stageBg, setStageBg] = useState<'arena' | 'checker'>('arena');
  const [fullscreenStage, setFullscreenStage] = useState(false);
  const [controlsHiddenInFs, setControlsHiddenInFs] = useState(false);

  // Add new player inputs
  const [newName, setNewName] = useState('');
  const [newBase, setNewBase] = useState('100');
  const [newRole, setNewRole] = useState('BATSMAN');
  const [newAge, setNewAge] = useState('25');
  const [newLoc, setNewLoc] = useState('NERAL');
  const [newPhotoPreview, setNewPhotoPreview] = useState<string>('');
  const newPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const activePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const rosterImportInputRef = useRef<HTMLInputElement | null>(null);

  const activePlayer = state.players[state.activeIdx] ?? state.players[0];

  const tournamentTeams = useMemo(() => {
    const activeTourId = cricketState.activeTournamentId;
    const matching = cricketState.teams.filter(
      (t) => !activeTourId || t.tournamentId === activeTourId
    );
    return matching.length > 0 ? matching : cricketState.teams;
  }, [cricketState.activeTournamentId, cricketState.teams]);

  const auctionOverlayUrl = useMemo(() => {
    const basePath = `/auction-overlay?id=${encodeURIComponent(uid)}`;
    if (typeof window === 'undefined') return basePath;
    return `${window.location.origin}${basePath}`;
  }, [uid]);

  const auctionChromaUrl = `${auctionOverlayUrl}&bg=green`;

  // Press 'H' keyboard shortcut to toggle controls in fullscreen broadcast mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'h' && fullscreenStage) {
        setControlsHiddenInFs((prev) => !prev);
      } else if (e.key === 'Escape' && fullscreenStage) {
        setFullscreenStage(false);
        setControlsHiddenInFs(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fullscreenStage]);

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
    onToast(`Switched auction theme to ${next.name}`);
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

    // Immediate hammer strike + full red glow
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

    // Banner wipes in right as hammer lands (270ms)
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

  const handleActivePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateActivePlayerField('photo', reader.result);
        onToast('Active player PNG updated');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleNewPhotoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setNewPhotoPreview('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNewPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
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
    }));

    setNewName('');
    setNewPhotoPreview('');
    if (newPhotoInputRef.current) {
      newPhotoInputRef.current.value = '';
    }
    onToast(`${created.name} added to auction roster`);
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

  const handleImportFromTournamentTeams = () => {
    const existingNames = new Set(state.players.map((p) => p.name.toUpperCase()));
    const imported: AuctionPlayer[] = [];

    for (const team of tournamentTeams) {
      for (const pl of team.players || []) {
        const cleanName = (pl.name || '').trim().toUpperCase();
        if (!cleanName || existingNames.has(cleanName)) continue;
        existingNames.add(cleanName);
        imported.push({
          id: `auc_tm_${pl.id}_${Date.now()}`,
          name: cleanName,
          basePts: 100,
          currPts: 100,
          role: (pl.role || 'ALL-ROUNDER').toUpperCase(),
          age: '24',
          loc: (team.shortName || team.name || 'LOCAL').toUpperCase(),
          prev: team.name.toUpperCase(),
          photo: pl.photoUrl || DEFAULT_AUCTION_PLAYER_PHOTO,
          status: '',
          soldTo: '',
        });
      }
    }

    if (imported.length === 0) {
      onToast('No new players found in tournament teams to import');
      return;
    }

    updateState((prev) => ({
      ...prev,
      players: [...prev.players, ...imported],
    }));
    onToast(`Imported ${imported.length} players from Tournament Teams`);
  };

  const handleImportRosterFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let text = '';
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        // Extract printable text tokens from PDF stream cleanly without external CDN failure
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
      onToast('Could not read file — please use CSV, TXT, or text-based PDF');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadSummaryReport = () => {
    const soldCount = state.players.filter((p) => p.status === 'SOLD').length;
    const unsoldCount = state.players.filter((p) => p.status === 'UNSOLD').length;
    const totalPts = state.players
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
    <p>Total Players: ${state.players.length} &nbsp;|&nbsp; Sold: ${soldCount} &nbsp;|&nbsp; Unsold: ${unsoldCount} &nbsp;|&nbsp; Total Sold Points: ${totalPts} PTS</p>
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

  const soldCount = state.players.filter((p) => p.status === 'SOLD').length;
  const unsoldCount = state.players.filter((p) => p.status === 'UNSOLD').length;
  const totalSoldPts = state.players
    .filter((p) => p.status === 'SOLD')
    .reduce((acc, p) => acc + (Number(p.currPts) || 0), 0);

  const soldByTeam = useMemo(() => {
    const map = new Map<string, { teamName: string; players: AuctionPlayer[]; totalPts: number }>();
    for (const p of state.players) {
      if (p.status !== 'SOLD') continue;
      const key = (p.soldTo || 'WINNING TEAM').trim().toUpperCase();
      const entry = map.get(key) ?? { teamName: key, players: [], totalPts: 0 };
      entry.players.push(p);
      entry.totalPts += Number(p.currPts) || 0;
      map.set(key, entry);
    }
    return Array.from(map.values());
  }, [state.players]);

  const activeStyleMeta =
    AUCTION_STYLE_THEMES.find((t) => t.id === state.style) ?? AUCTION_STYLE_THEMES[0];

  return (
    <div className="space-y-5">
      {/* Top Broadcast Header & OBS Overlay Link Bar */}
      <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#0F172A] to-[#1E293B] border border-[#FFD700]/60 flex items-center justify-center shrink-0 shadow-sm">
              <Gavel className="w-5 h-5 text-[#FFD700]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display font-black text-base sm:text-xl text-slate-900">
                Auction Scoreboard &amp; Broadcast Themes
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Big PNG Player Auction Scoreboard with 3 switchable broadcast themes, rotating gold gavel ring, live points bidding, hammer strike SOLD animation, and transparent OBS / vMix output.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(auctionOverlayUrl, 'Transparent Auction OBS Link')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg wo-btn-primary text-xs font-extrabold whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy OBS / vMix Overlay Link</span>
            </button>
            <button
              type="button"
              onClick={() => copyText(auctionChromaUrl, 'Green Screen Auction Link')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap"
            >
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy Green Screen Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFullscreenStage(true);
                setControlsHiddenInFs(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-[#FFD700] text-xs font-extrabold whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Full Broadcast View</span>
            </button>
          </div>
        </div>

        {/* Live Auction Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 border-t border-slate-100">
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

      {/* 3 Switchable Auction Scoreboard Themes Gallery */}
      <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#FF8C00]" aria-hidden="true" />
            <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
              Auction Scoreboard Themes (3 Broadcast Styles)
            </h3>
          </div>
          <span className="text-xs font-mono font-bold text-[#E87500]">
            Active: {activeStyleMeta.name}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {AUCTION_STYLE_THEMES.map((theme, idx) => {
            const isSelected = state.style === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => setStyle(theme.id)}
                className={`group text-left rounded-xl overflow-hidden border-2 transition-all flex flex-col ${
                  isSelected
                    ? 'border-[#FF8C00] bg-[#FFF8EE] shadow-md'
                    : 'border-slate-200 hover:border-[#FF8C00]/60 bg-white'
                }`}
              >
                <div className="w-full bg-[#090C14] border-b border-slate-800 overflow-hidden">
                  <AuctionScoreboardStage
                    state={state}
                    overrideStyle={theme.id}
                    stageBackground="arena"
                  />
                </div>
                <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-xs sm:text-sm text-slate-900">
                        {idx + 1}. {theme.name}
                      </span>
                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FF8C00] text-white text-[10px] font-black uppercase">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          Active
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono font-bold text-slate-500 uppercase">
                          {theme.shortLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {theme.description}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Operator Studio: Left Operator Control Panel + Right Live Broadcast Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Live Broadcast Monitor (Right on xl, Top on mobile) */}
        <div className="xl:col-span-7 xl:order-2 space-y-3">
          <div className="rounded-xl bg-[#090C14] border-2 border-[#D4AF37]/70 overflow-hidden shadow-xl">
            <div className="px-4 py-2.5 bg-[#0D1322] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <span className="font-mono text-xs font-extrabold text-[#FFD700] tracking-wider uppercase">
                  LIVE AUCTION PREVIEW · {activeStyleMeta.code}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setStageBg((prev) => (prev === 'arena' ? 'checker' : 'arena'))
                  }
                  className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                >
                  BG: {stageBg === 'arena' ? 'Arena' : 'Transparent Grid'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFullscreenStage(true);
                    setControlsHiddenInFs(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D4AF37] text-slate-950 text-[11px] font-black"
                >
                  <Maximize2 className="w-3 h-3" aria-hidden="true" />
                  <span>Expand</span>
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
                <span>{activeStyleMeta.code}</span>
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
              <span>DOWNLOAD FULL REPORT</span>
            </button>
          </div>
        </div>

        {/* Operator Control Panel (Exact Controls from User's Auction Scoreboard) */}
        <div className="xl:col-span-5 xl:order-1 rounded-xl bg-[#0A0E18] border-2 border-[#D4AF37]/80 p-4 text-white shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h3 className="font-display font-black text-sm text-[#FFD700] tracking-wide">
              STAR EVENT LIVE - AUCTION CONTROLS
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

            <div className="space-y-1.5">
              <label className="block text-[10px] font-bold text-[#FFD700] uppercase tracking-wider">
                Sold To Team Name (Live Scoreboard Team)
              </label>
              <input
                type="text"
                value={state.soldTeamInput}
                onChange={(e) => updateSoldTeamName(e.target.value)}
                placeholder="Enter Winning Team Name"
                className="w-full px-2.5 py-2 rounded-md bg-[#1A2234] border border-[#FFD700]/60 text-white text-xs font-extrabold uppercase focus:border-[#FFD700] focus:outline-none"
              />

              {/* Quick Pick from Tournament Teams */}
              {tournamentTeams.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {tournamentTeams.slice(0, 12).map((tm) => {
                    const isPicked =
                      state.soldTeamInput.trim().toUpperCase() === tm.name.trim().toUpperCase();
                    return (
                      <button
                        key={tm.id}
                        type="button"
                        onClick={() => updateSoldTeamName(tm.name.toUpperCase())}
                        className={`px-2 py-1 rounded border text-[10px] font-extrabold truncate max-w-[160px] transition-colors ${
                          isPicked
                            ? 'bg-[#FFD700] border-[#FFD700] text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-200'
                        }`}
                      >
                        {tm.name}
                      </button>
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
                className="col-span-2 px-2 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs text-center"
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
                onClick={() => activePhotoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#FFD700]" aria-hidden="true" />
                <span>Upload Player PNG</span>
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
              {tournamentTeams.length > 0 && (
                <button
                  type="button"
                  onClick={handleImportFromTournamentTeams}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[10px] font-bold text-[#FFD700]"
                >
                  <Users className="w-3 h-3" aria-hidden="true" />
                  <span>Import Tournament Players</span>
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
                className="col-span-2 px-2 py-1.5 rounded-md bg-[#1A2234] border border-[#364159] text-white text-xs text-center"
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
                onClick={() => newPhotoInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 truncate"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#FFD700] shrink-0" aria-hidden="true" />
                <span>{newPhotoPreview ? 'PNG Selected' : 'Select PNG Photo'}</span>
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

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <input
                ref={rosterImportInputRef}
                type="file"
                accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain"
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

          {/* Player Roster List */}
          <div className="rounded-lg border border-[#2C374F] bg-[#0F1522] max-h-56 overflow-y-auto divide-y divide-[#1E273B]">
            {state.players.map((p, idx) => {
              const isActive = idx === state.activeIdx;
              return (
                <div
                  key={p.id}
                  onClick={() => selectPlayer(idx)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer text-xs transition-colors ${
                    isActive
                      ? 'bg-[#D4AF37]/20 border-l-3 border-[#FFD700]'
                      : 'hover:bg-slate-800/80'
                  }`}
                >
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
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-bold text-[#FFD700] tabular-nums">
                      {p.currPts} PTS
                    </span>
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

      {/* Team-Wise Sold Players Breakdown */}
      {soldByTeam.length > 0 && (
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-sm sm:text-base text-slate-900">
              Team-Wise Sold Players
            </h3>
            <span className="text-xs font-mono font-bold text-red-600">
              {soldByTeam.length} Team{soldByTeam.length === 1 ? '' : 's'} · {soldCount} Sold
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {soldByTeam.map((group) => (
              <div
                key={group.teamName}
                className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden"
              >
                <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
                  <span className="font-display font-black text-xs sm:text-sm text-[#FFD700] truncate">
                    {group.teamName}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-slate-200 whitespace-nowrap tabular-nums">
                    {group.players.length}P · {group.totalPts} PTS
                  </span>
                </div>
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
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Live Broadcast Stage Modal (Press H to Hide/Show Controls) */}
      {fullscreenStage && (
        <div className="fixed inset-0 z-50 bg-[#050812] flex items-center justify-center">
          <AuctionScoreboardStage
            state={state}
            stageBackground={stageBg}
            className="w-full h-full max-w-full max-h-full"
          />

          {!controlsHiddenInFs && (
            <div className="fixed top-4 left-4 right-4 z-50 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-[#0A0E18]/92 border border-[#D4AF37] rounded-xl px-3 py-2 shadow-2xl">
                <button
                  type="button"
                  onClick={toggleBoardVisibility}
                  className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                >
                  {state.boardVisible ? 'HIDE BOARD' : 'SHOW BOARD'}
                </button>
                <button
                  type="button"
                  onClick={cycleStyle}
                  className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-black"
                >
                  {activeStyleMeta.code}
                </button>
                {[10, 20, 50, 100].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    onClick={() => addPoints(inc)}
                    className="px-2.5 py-1.5 rounded-md bg-[#D4AF37] text-slate-950 text-xs font-black"
                  >
                    +{inc}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => triggerHammer('SOLD')}
                  className="px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-black"
                >
                  HAMMER SOLD
                </button>
                <button
                  type="button"
                  onClick={() => triggerHammer('UNSOLD')}
                  className="px-2.5 py-1.5 rounded-md bg-slate-600 text-white text-xs font-black"
                >
                  UNSOLD
                </button>
                <button
                  type="button"
                  onClick={nextPlayer}
                  className="px-2.5 py-1.5 rounded-md bg-slate-800 text-white text-xs font-black"
                >
                  NEXT ▶
                </button>
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setControlsHiddenInFs(true)}
                  className="px-3 py-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold"
                >
                  Hide Bar [H]
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFullscreenStage(false);
                    setControlsHiddenInFs(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-black"
                >
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Exit</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
