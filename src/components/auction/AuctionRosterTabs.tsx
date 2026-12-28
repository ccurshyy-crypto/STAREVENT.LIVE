import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  AuctionPlayerLifecycle,
  AuctionRoomState,
  AuctionSystemPlayer,
  AuctionSystemTeam,
} from '../../types/auctionSystem';
import {
  DEFAULT_PLAYER_SILHOUETTE,
  DEFAULT_TEAM_CREST,
  computeAllTeamMetrics,
  formatPoints,
  generateShortName,
} from '../../lib/auctionPointsEngine';
import {
  downloadAuctionExcelTemplate,
  parseAuctionExcelFile,
} from '../../lib/auctionExcelImport';

interface ImageCompressCallback {
  (dataUrl: string): void;
}

export function compressImageFile(file: File, maxDim: number, cb: ImageCompressCallback): void {
  const reader = new FileReader();
  reader.onload = () => {
    const src = typeof reader.result === 'string' ? reader.result : '';
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        cb(src);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      cb(canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85));
    };
    img.onerror = () => cb(src);
    img.src = src;
  };
  reader.readAsDataURL(file);
}

/* ==================== TEAM MANAGEMENT TAB ==================== */

interface TeamTabProps {
  state: AuctionRoomState;
  updateRoom: (updater: (prev: AuctionRoomState) => AuctionRoomState) => void;
  onToast: (msg: string) => void;
}

export function AuctionTeamsTab({ state, updateRoom, onToast }: TeamTabProps) {
  const metrics = computeAllTeamMetrics(state.teams, state.players);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [color, setColor] = useState('#dc2626');
  const [totalPoints, setTotalPoints] = useState('');
  const [maxPlayers, setMaxPlayers] = useState('');
  const [logo, setLogo] = useState('');
  const [squadModalTeamId, setSquadModalTeamId] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setShortName('');
    setColor('#dc2626');
    setTotalPoints('');
    setMaxPlayers('');
    setLogo('');
  };

  const handleEdit = (team: AuctionSystemTeam) => {
    setEditingId(team.id);
    setName(team.name);
    setShortName(team.shortName);
    setColor(team.color || '#dc2626');
    setTotalPoints(String(team.customTotalPoints));
    setMaxPlayers(team.maxPlayers ? String(team.maxPlayers) : '');
    setLogo(team.logo || '');
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    compressImageFile(file, 360, (url) => {
      setLogo(url);
      onToast('Team logo loaded.');
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().toUpperCase();
    if (!cleanName) {
      onToast('Enter a team name.');
      return;
    }
    const parsedTotal = Math.floor(Number(totalPoints));
    if (!Number.isFinite(parsedTotal) || parsedTotal < 0) {
      onToast('Enter a valid custom total points value (0 or higher).');
      return;
    }
    const parsedMax = maxPlayers.trim() ? Math.max(1, Math.floor(Number(maxPlayers))) : undefined;
    const cleanShort = (shortName.trim() || generateShortName(cleanName)).toUpperCase().slice(0, 6);

    if (editingId) {
      updateRoom((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.id === editingId
            ? {
                ...t,
                name: cleanName,
                shortName: cleanShort,
                color,
                logo: logo || t.logo,
                customTotalPoints: parsedTotal,
                maxPlayers: parsedMax,
              }
            : t
        ),
        players: prev.players.map((p) =>
          p.soldToTeamId === editingId ? { ...p, soldToTeamName: cleanName } : p
        ),
      }));
      onToast(`Updated team ${cleanName}.`);
    } else {
      const newTeam: AuctionSystemTeam = {
        id: `team_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        name: cleanName,
        shortName: cleanShort,
        color,
        logo,
        customTotalPoints: parsedTotal,
        maxPlayers: parsedMax,
      };
      updateRoom((prev) => ({
        ...prev,
        teams: [...prev.teams, newTeam],
        selectedSquadTeamId: prev.selectedSquadTeamId || newTeam.id,
        tv: {
          ...prev.tv,
          selectedSquadTeamId: prev.tv.selectedSquadTeamId || newTeam.id,
        },
      }));
      onToast(`Added team ${cleanName} with ${formatPoints(parsedTotal)} points.`);
    }
    resetForm();
  };

  const handleDelete = (team: AuctionSystemTeam) => {
    const hasSold = state.players.some((p) => p.status === 'sold' && p.soldToTeamId === team.id);
    if (hasSold) {
      onToast(`Cannot delete ${team.name} while it owns SOLD players. Undo/reset sales first.`);
      return;
    }
    updateRoom((prev) => ({
      ...prev,
      teams: prev.teams.filter((t) => t.id !== team.id),
    }));
    onToast(`Deleted team ${team.name}.`);
    if (editingId === team.id) resetForm();
  };

  const squadMetric = squadModalTeamId
    ? metrics.find((m) => m.team.id === squadModalTeamId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Add/Edit Team Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#120709] border border-[#f59e0b]/40 p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-widest text-[#facc15]">
            {editingId ? 'Edit Team' : 'Add New Team (Custom Points)'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-bold text-red-400 hover:text-red-300 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Team Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. ROYAL STRIKERS"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Short Code
            </label>
            <input
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              placeholder="RS"
              maxLength={6}
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold uppercase text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-[#facc15] mb-1">
              Total Points *
            </label>
            <input
              type="number"
              min={0}
              value={totalPoints}
              onChange={(e) => setTotalPoints(e.target.value)}
              placeholder="Enter any value"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#facc15]/60 text-sm font-black tabular-nums text-[#fde047] focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Max Players
            </label>
            <input
              type="number"
              min={1}
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Team Color
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-11 h-10 rounded-lg bg-black border border-[#f59e0b]/40 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="flex-1 px-2.5 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/40 hover:border-[#facc15] text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                {logo ? 'Change' : 'Logo'}
              </button>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-3">
            <img
              src={logo || DEFAULT_TEAM_CREST}
              alt="Logo Preview"
              className="w-10 h-10 rounded-lg object-contain bg-black border border-[#f59e0b]/40 p-1"
            />
            <span className="text-[11px] text-amber-200/75 font-semibold">
              100% customizable team points — enter different points for every team freely.
            </span>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#b91c1c] hover:from-[#ef4444] hover:to-[#dc2626] border border-[#facc15]/80 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2"
          >
            {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {editingId ? 'Save Team' : 'Add Team'}
          </button>
        </div>
      </form>

      {/* Team List Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {metrics.map((m) => (
          <div
            key={m.team.id}
            className="rounded-2xl bg-[#100608] border border-[#f59e0b]/35 overflow-hidden flex flex-col"
            style={{ borderTopWidth: 4, borderTopColor: m.team.color || '#dc2626' }}
          >
            <div className="p-4 flex items-center gap-3.5">
              <img
                src={m.team.logo || DEFAULT_TEAM_CREST}
                alt={m.team.name}
                className="w-14 h-14 rounded-xl object-contain bg-black border border-[#f59e0b]/45 p-1 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="text-base font-black text-white uppercase truncate">
                  {m.team.name}
                </div>
                <div className="text-[11px] font-bold text-[#facc15] uppercase">
                  {m.team.shortName} • {m.playersPurchased}
                  {m.team.maxPlayers ? ` / ${m.team.maxPlayers}` : ''} Players Purchased
                </div>
              </div>
            </div>
            <div className="px-4 pb-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-black/60 p-2 border border-white/10">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Total Pts</div>
                <div className="text-sm font-black text-white tabular-nums">
                  {formatPoints(m.totalPoints)}
                </div>
              </div>
              <div className="rounded-lg bg-black/60 p-2 border border-red-500/30">
                <div className="text-[10px] font-bold text-red-400 uppercase">Used Pts</div>
                <div className="text-sm font-black text-red-300 tabular-nums">
                  {formatPoints(m.usedPoints)}
                </div>
              </div>
              <div className="rounded-lg bg-black/60 p-2 border border-[#facc15]/40">
                <div className="text-[10px] font-bold text-[#facc15] uppercase">Remaining</div>
                <div className="text-sm font-black text-[#fde047] tabular-nums">
                  {formatPoints(m.remainingPoints)}
                </div>
              </div>
            </div>
            <div className="px-4 pb-4 flex items-center gap-2 mt-auto">
              <button
                type="button"
                onClick={() => setSquadModalTeamId(m.team.id)}
                className="flex-1 py-2 rounded-lg bg-black/70 hover:bg-[#f59e0b]/20 border border-[#f59e0b]/40 text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" /> View Squad
              </button>
              <button
                type="button"
                onClick={() => handleEdit(m.team)}
                className="p-2 rounded-lg bg-black/70 border border-white/15 hover:border-[#facc15] text-amber-200"
                title="Edit Team"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(m.team)}
                className="p-2 rounded-lg bg-black/70 border border-red-500/30 hover:bg-red-600/30 text-red-400"
                title="Delete Team"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        {metrics.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 py-12 text-center rounded-2xl border border-dashed border-[#f59e0b]/35 text-sm font-bold text-amber-200/70">
            No teams added yet. Use the form above to add teams with custom points.
          </div>
        )}
      </div>

      {/* Squad Inspector Modal */}
      {squadMetric && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-[#110608] border-2 border-[#f59e0b] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#f59e0b]/35 pb-3">
              <div className="flex items-center gap-3">
                <img
                  src={squadMetric.team.logo || DEFAULT_TEAM_CREST}
                  alt={squadMetric.team.name}
                  className="w-12 h-12 rounded-xl object-contain bg-black p-1 border border-[#facc15]"
                />
                <div>
                  <h4 className="text-lg font-black text-white uppercase">
                    {squadMetric.team.name} — Squad
                  </h4>
                  <p className="text-xs font-bold text-[#facc15]">
                    {squadMetric.playersPurchased} Players • Remaining:{' '}
                    {formatPoints(squadMetric.remainingPoints)} PTS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSquadModalTeamId(null)}
                className="p-2 rounded-lg bg-black/60 text-amber-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {squadMetric.squad.length === 0 ? (
              <p className="py-10 text-center text-sm font-bold text-amber-200/65">
                No players bought by this team yet.
              </p>
            ) : (
              <div className="space-y-2">
                {squadMetric.squad.map((p, i) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-black/60 border border-white/10"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-black text-[#facc15] w-6">{i + 1}.</span>
                      <img
                        src={p.photo || DEFAULT_PLAYER_SILHOUETTE}
                        alt={p.name}
                        className="w-10 h-10 rounded-lg object-cover object-top"
                      />
                      <div>
                        <div className="text-sm font-black text-white uppercase">{p.name}</div>
                        <div className="text-[11px] font-bold text-amber-200/75 uppercase">
                          #{p.number} • {p.category}
                        </div>
                      </div>
                    </div>
                    <div className="text-sm font-black text-[#fde047] tabular-nums">
                      {formatPoints(p.soldPoints)} PTS
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== PLAYER MANAGEMENT TAB ==================== */

interface PlayersTabProps {
  state: AuctionRoomState;
  updateRoom: (updater: (prev: AuctionRoomState) => AuctionRoomState) => void;
  onSelectForAuction: (playerId: string) => void;
  onToast: (msg: string) => void;
}

export function AuctionPlayersTab({
  state,
  updateRoom,
  onSelectForAuction,
  onToast,
}: PlayersTabProps) {
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('ALL-ROUNDER');
  const [stats, setStats] = useState('');
  const [city, setCity] = useState('');
  const [basePoints, setBasePoints] = useState('');
  const [status, setStatus] = useState<AuctionPlayerLifecycle>('pending');
  const [photo, setPhoto] = useState('');
  const [search, setSearch] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setNumber('');
    setName('');
    setCategory('ALL-ROUNDER');
    setStats('');
    setCity('');
    setBasePoints('');
    setStatus('pending');
    setPhoto('');
  };

  const handleEdit = (p: AuctionSystemPlayer) => {
    setEditingId(p.id);
    setNumber(p.number);
    setName(p.name);
    setCategory(p.category);
    setStats(p.stats);
    setCity(p.city || '');
    setBasePoints(String(p.customBasePoints));
    setStatus(p.status);
    setPhoto(p.photo || '');
  };

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    compressImageFile(file, 480, (url) => {
      setPhoto(url);
      onToast('Player photo ready.');
    });
  };

  const handleExcelImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await parseAuctionExcelFile(file);
      if (!result.players.length) {
        onToast('No player rows found in that Excel file.');
        return;
      }
      const mapped: AuctionSystemPlayer[] = result.players.map((row, idx) => ({
        id: `plr_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`,
        number: String(row.serial || state.players.length + idx + 1),
        name: String(row.name || 'PLAYER').toUpperCase(),
        category: String(row.role || 'ALL-ROUNDER').toUpperCase(),
        stats: [row.prev, row.age ? `AGE ${row.age}` : ''].filter(Boolean).join(' • '),
        city: String(row.loc || '').toUpperCase(),
        photo: row.photo || '',
        customBasePoints: Math.max(0, Math.floor(Number(row.basePts) || 0)),
        status: 'pending',
        soldPoints: 0,
        soldToTeamId: '',
        soldToTeamName: '',
      }));
      updateRoom((prev) => ({
        ...prev,
        players: [...prev.players, ...mapped],
        activePlayerId: prev.activePlayerId || mapped[0]?.id || '',
      }));
      onToast(`Imported ${mapped.length} players from Excel.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to parse Excel file.');
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim().toUpperCase();
    if (!cleanName) {
      onToast('Enter a player name.');
      return;
    }
    const parsedBase = Math.floor(Number(basePoints));
    if (!Number.isFinite(parsedBase) || parsedBase < 0) {
      onToast('Enter a valid custom base points value (0 or higher).');
      return;
    }
    const cleanNum = number.trim() || String(state.players.length + 1);

    if (editingId) {
      updateRoom((prev) => ({
        ...prev,
        players: prev.players.map((p) =>
          p.id === editingId
            ? {
                ...p,
                number: cleanNum,
                name: cleanName,
                category: category.trim().toUpperCase() || 'CRICKETER',
                stats: stats.trim().toUpperCase(),
                city: city.trim().toUpperCase(),
                photo: photo || p.photo,
                customBasePoints: parsedBase,
                status,
                ...(status !== 'sold'
                  ? { soldPoints: 0, soldToTeamId: '', soldToTeamName: '' }
                  : {}),
              }
            : p
        ),
      }));
      onToast(`Updated player ${cleanName}.`);
    } else {
      const nextPlayer: AuctionSystemPlayer = {
        id: `plr_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        number: cleanNum,
        name: cleanName,
        category: category.trim().toUpperCase() || 'CRICKETER',
        stats: stats.trim().toUpperCase(),
        city: city.trim().toUpperCase(),
        photo,
        customBasePoints: parsedBase,
        status: 'pending',
        soldPoints: 0,
        soldToTeamId: '',
        soldToTeamName: '',
      };
      updateRoom((prev) => ({
        ...prev,
        players: [...prev.players, nextPlayer],
        activePlayerId: prev.activePlayerId || nextPlayer.id,
      }));
      onToast(`Added ${cleanName} (Base ${formatPoints(parsedBase)} PTS).`);
    }
    resetForm();
  };

  const handleDelete = (p: AuctionSystemPlayer) => {
    updateRoom((prev) => ({
      ...prev,
      players: prev.players.filter((x) => x.id !== p.id),
      activePlayerId: prev.activePlayerId === p.id ? '' : prev.activePlayerId,
    }));
    onToast(`Removed ${p.name}.`);
    if (editingId === p.id) resetForm();
  };

  const filtered = state.players.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.number.toLowerCase().includes(q) ||
      p.soldToTeamName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Add/Edit Player Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#120709] border border-[#f59e0b]/40 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black uppercase tracking-widest text-[#facc15]">
            {editingId ? 'Edit Player' : 'Add Player (Custom Base Points)'}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadAuctionExcelTemplate()}
              className="px-3 py-1.5 rounded-lg bg-black/70 border border-[#f59e0b]/40 text-[11px] font-bold text-amber-200 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Template
            </button>
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-black/70 border border-[#facc15]/60 text-[11px] font-bold text-[#fde047] flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Import Excel
            </button>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelImport}
              className="hidden"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Player No.
            </label>
            <input
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder={String(state.players.length + 1)}
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Player Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. ROHIT SHARMA"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Category
            </label>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="BATTER / BOWLER"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold uppercase text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-[#facc15] mb-1">
              Base Points *
            </label>
            <input
              type="number"
              min={0}
              value={basePoints}
              onChange={(e) => setBasePoints(e.target.value)}
              placeholder="Custom PTS"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#facc15]/60 text-sm font-black tabular-nums text-[#fde047] focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as AuctionPlayerLifecycle)}
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold uppercase text-white focus:border-[#facc15] focus:outline-none"
            >
              <option value="pending">Pending</option>
              <option value="live">Live</option>
              <option value="sold">Sold</option>
              <option value="unsold">Unsold</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              Statistics / Highlights
            </label>
            <input
              value={stats}
              onChange={(e) => setStats(e.target.value)}
              placeholder="e.g. RHB • 42 MATCHES • 1250 RUNS • 18 WICKETS"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-amber-200 mb-1">
              City / Area
            </label>
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. MUMBAI"
              className="w-full px-3 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/35 text-sm font-bold text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <img
              src={photo || DEFAULT_PLAYER_SILHOUETTE}
              alt="Preview"
              className="w-10 h-10 rounded-lg object-cover object-top border border-[#f59e0b]/45"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="flex-1 py-2.5 rounded-xl bg-black/70 border border-[#f59e0b]/40 text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" /> Photo
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="hidden"
            />
          </div>
          <div className="flex gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-2.5 rounded-xl bg-black/70 border border-white/20 text-xs font-bold text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#b91c1c] border border-[#facc15]/80 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5"
            >
              {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {editingId ? 'Update' : 'Add Player'}
            </button>
          </div>
        </div>
      </form>

      {/* Search & Player Table */}
      <div className="rounded-2xl bg-[#100608] border border-[#f59e0b]/35 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search players by name, #, category, or team..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/70 border border-[#f59e0b]/30 text-xs font-semibold text-white focus:border-[#facc15] focus:outline-none"
            />
          </div>
          <div className="text-xs font-bold text-[#facc15] uppercase">
            {filtered.length} / {state.players.length} Players
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#f59e0b]/30 text-[11px] font-black uppercase tracking-wider text-amber-300">
                <th className="py-2.5 px-2">#</th>
                <th className="py-2.5 px-2">Player</th>
                <th className="py-2.5 px-2">Category</th>
                <th className="py-2.5 px-2 text-right">Base PTS</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 px-2 text-right">Sold PTS / Team</th>
                <th className="py-2.5 px-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 text-xs">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.03]">
                  <td className="py-2.5 px-2 font-black text-[#facc15]">#{p.number}</td>
                  <td className="py-2.5 px-2">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={p.photo || DEFAULT_PLAYER_SILHOUETTE}
                        alt={p.name}
                        className="w-9 h-9 rounded-lg object-cover object-top border border-[#f59e0b]/35"
                      />
                      <div>
                        <div className="font-black text-white uppercase">{p.name}</div>
                        <div className="text-[10px] text-amber-200/70 truncate max-w-[200px]">
                          {p.stats || p.city || '—'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-2 font-bold text-amber-100 uppercase">{p.category}</td>
                  <td className="py-2.5 px-2 text-right font-black text-[#fde047] tabular-nums">
                    {formatPoints(p.customBasePoints)}
                  </td>
                  <td className="py-2.5 px-2">
                    <span
                      className={`inline-block px-2 py-0.5 rounded font-black text-[10px] uppercase ${
                        p.status === 'sold'
                          ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/40'
                          : p.status === 'unsold'
                          ? 'bg-red-600/25 text-red-300 border border-red-500/40'
                          : p.status === 'live'
                          ? 'bg-[#facc15]/25 text-[#fde047] border border-[#facc15]/50'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    {p.status === 'sold' ? (
                      <div>
                        <div className="font-black text-emerald-400 tabular-nums">
                          {formatPoints(p.soldPoints)}
                        </div>
                        <div className="text-[10px] font-bold text-amber-200 uppercase">
                          {p.soldToTeamName}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectForAuction(p.id)}
                        className="px-2.5 py-1 rounded bg-[#dc2626]/90 hover:bg-[#ef4444] text-[10px] font-black text-white uppercase"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(p)}
                        className="p-1.5 rounded bg-black/70 border border-white/15 text-amber-200"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p)}
                        className="p-1.5 rounded bg-black/70 border border-red-500/30 text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-amber-200/70 font-bold">
                    No players found. Add players manually or import from Excel.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
