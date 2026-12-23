import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Camera,
  ChevronDown,
  Edit3,
  ImagePlus,
  Lock,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { processLogoImageFile } from '../../lib/imageUpload';
import {
  getActiveTournament,
  getTeamColorHex,
  getTeamTextColorHex,
  isTournamentExpired,
  isValidHexColor,
  normalizeHexColor,
  TOURNAMENT_EXPIRED_MESSAGE,
} from '../../data/cricketSampleData';
import {
  CricketSuiteState,
  Player,
  PlayerRole,
  Team,
} from '../../types/cricketSuite';
import type { CloudSaveResult } from '../../hooks/useCricketSuiteStore';

interface TeamManagerViewProps {
  state: CricketSuiteState;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onToast: (msg: string) => void;
  onFlushCloudSave?: () => Promise<CloudSaveResult>;
}

const DEFAULT_TEAM_COLOR = '#FF8C00';
const DEFAULT_TEXT_COLOR = '#FFFFFF';

const TEAM_COLOR_PRESETS: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Default', hex: '#FF8C00' },
  { label: 'Red', hex: '#DC2626' },
  { label: 'Dark Red', hex: '#991B1B' },
  { label: 'Light Red', hex: '#F87171' },
  { label: 'Blue', hex: '#2563EB' },
  { label: 'Navy Blue', hex: '#1E3A8A' },
  { label: 'Sky Blue', hex: '#0EA5E9' },
  { label: 'Light Blue', hex: '#60A5FA' },
  { label: 'Green', hex: '#16A34A' },
  { label: 'Dark Green', hex: '#166534' },
  { label: 'Light Green', hex: '#4ADE80' },
  { label: 'Orange', hex: '#EA580C' },
  { label: 'Light Orange', hex: '#FB923C' },
  { label: 'Yellow', hex: '#EAB308' },
  { label: 'Light Yellow', hex: '#FDE047' },
  { label: 'Pink', hex: '#EC4899' },
  { label: 'Light Pink', hex: '#F9A8D4' },
  { label: 'Purple', hex: '#7C3AED' },
  { label: 'Light Purple', hex: '#C084FC' },
  { label: 'Brown', hex: '#92400E' },
  { label: 'Grey', hex: '#64748B' },
  { label: 'Black', hex: '#0F172A' },
  { label: 'White', hex: '#FFFFFF' },
];

const TEXT_COLOR_PRESETS: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'White', hex: '#FFFFFF' },
  { label: 'Black', hex: '#0F172A' },
  { label: 'Yellow', hex: '#FDE047' },
  { label: 'Red', hex: '#DC2626' },
  { label: 'Blue', hex: '#2563EB' },
  { label: 'Default', hex: '#FFFFFF' },
];

export function TeamManagerView({
  state,
  updateState,
  onToast,
  onFlushCloudSave,
}: TeamManagerViewProps) {
  const activeTour = getActiveTournament(state.tournaments, state.activeTournamentId);
  const activeOnlyTournaments = activeTour ? [activeTour] : [];
  const activeTourId = activeTour?.id || '';

  const [selectedTournamentId, setSelectedTournamentId] = useState<string>(activeTourId);
  const [search, setSearch] = useState('');
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [playersModalTeamId, setPlayersModalTeamId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Team Form State
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [place, setPlace] = useState('');
  const [teamColorHex, setTeamColorHex] = useState<string>(DEFAULT_TEAM_COLOR);
  const [textColorHex, setTextColorHex] = useState<string>(DEFAULT_TEXT_COLOR);
  const [teamTourId, setTeamTourId] = useState(activeTourId);
  const [logoUrl, setLogoUrl] = useState('');
  const [teamColorMenuOpen, setTeamColorMenuOpen] = useState(false);
  const [textColorMenuOpen, setTextColorMenuOpen] = useState(false);
  const teamColorMenuRef = useRef<HTMLDivElement | null>(null);
  const textColorMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!teamColorMenuOpen && !textColorMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        teamColorMenuOpen &&
        teamColorMenuRef.current &&
        !teamColorMenuRef.current.contains(target)
      ) {
        setTeamColorMenuOpen(false);
      }
      if (
        textColorMenuOpen &&
        textColorMenuRef.current &&
        !textColorMenuRef.current.contains(target)
      ) {
        setTextColorMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [teamColorMenuOpen, textColorMenuOpen]);

  useEffect(() => {
    setSelectedTournamentId(activeTourId);
    if (!editingTeamId) {
      setTeamTourId(activeTourId);
    }
  }, [activeTourId, editingTeamId]);

  // Player Form State (Add + Edit)
  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState('');
  const [playerPhotoUrl, setPlayerPhotoUrl] = useState('');
  const [playerJersey, setPlayerJersey] = useState('');
  const [playerRole, setPlayerRole] = useState<PlayerRole>('All-Rounder');
  const [battingStyle, setBattingStyle] = useState('Right-hand bat');
  const [bowlingStyle, setBowlingStyle] = useState('Right-arm medium');
  const [isCaptain, setIsCaptain] = useState(false);
  const [isWicketKeeper, setIsWicketKeeper] = useState(false);
  const playerPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const teamLogoInputRef = useRef<HTMLInputElement | null>(null);
  const quickLogoInputRef = useRef<HTMLInputElement | null>(null);
  const quickLogoTeamIdRef = useRef<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);

  const tourObjMap = new Map(state.tournaments.map((t) => [t.id, t]));
  const isTeamTourExpired = (team?: Team | null) =>
    team
      ? isTournamentExpired(tourObjMap.get(team.tournamentId)) ||
        (Boolean(activeTourId) && team.tournamentId !== activeTourId)
      : false;

  const openCreateTeam = () => {
    if (!activeTour) {
      onToast('Please create a new active tournament first.');
      return;
    }

    setEditingTeamId(null);
    setName('');
    setShortName('');
    setPlace((activeTour.location || '').trim());
    setTeamColorHex(DEFAULT_TEAM_COLOR);
    setTextColorHex(DEFAULT_TEXT_COLOR);
    setTeamTourId(activeTour.id);
    setLogoUrl('');
    setTeamColorMenuOpen(false);
    setTextColorMenuOpen(false);
    setTeamModalOpen(true);
  };

  const openEditTeam = (team: Team) => {
    if (isTeamTourExpired(team)) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    setEditingTeamId(team.id);
    setName(team.name);
    setShortName(team.shortName);
    setPlace(team.place);
    setTeamColorHex(getTeamColorHex(team));
    setTextColorHex(getTeamTextColorHex(team));
    setTeamTourId(team.tournamentId);
    setLogoUrl(team.logoUrl || '');
    setTeamModalOpen(true);
  };

  const handleImageFile = async (
    e: ChangeEvent<HTMLInputElement>,
    setter: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setLogoUploading(true);
      const dataUrl = await processLogoImageFile(file, 240);
      setter(dataUrl);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setLogoUploading(false);
    }
  };

  const triggerQuickTeamLogoUpload = (team: Team) => {
    if (isTeamTourExpired(team)) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    quickLogoTeamIdRef.current = team.id;
    quickLogoInputRef.current?.click();
  };

  const handleQuickTeamLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetTeamId = quickLogoTeamIdRef.current;
    if (!file || !targetTeamId) return;
    try {
      const dataUrl = await processLogoImageFile(file, 240);
      const targetTeam = state.teams.find((t) => t.id === targetTeamId);
      updateState((prev) => ({
        ...prev,
        teams: prev.teams.map((tm) =>
          tm.id === targetTeamId ? { ...tm, logoUrl: dataUrl } : tm
        ),
        overlay: {
          ...prev.overlay,
          showTeamLogo: true,
        },
      }));
      onToast(`Logo updated for "${targetTeam?.name || 'Team'}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to upload logo.');
    } finally {
      quickLogoTeamIdRef.current = null;
    }
  };

  const handleSaveTeam = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const targetTour = tourObjMap.get(teamTourId);
    if (targetTour && isTournamentExpired(targetTour)) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    const cleanShort = (shortName.trim() || cleanName.slice(0, 4)).toUpperCase().slice(0, 8);
    const resolvedTeamColor = normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR);
    const resolvedTextColor = normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR);

    const cleanLogoUrl = logoUrl.trim();

    const verifyCloudWrite = (successMsg: string) => {
      if (!onFlushCloudSave) {
        onToast(successMsg);
        return;
      }
      void onFlushCloudSave().then((res) => {
        if (res.ok) {
          onToast(
            res.error
              ? `${successMsg} (Live cloud synced; Firebase note: ${res.error})`
              : `${successMsg} Saved to cloud.`
          );
        } else {
          onToast(`Sync error: ${res.error || 'Could not save to cloud. Tap Retry Sync.'}`);
        }
      });
    };

    const resolvedPlace = place.trim() || (targetTour?.location || '').trim();

    if (editingTeamId) {
      updateState((prev) => ({
        ...prev,
        teams: prev.teams.map((tm) =>
          tm.id === editingTeamId
            ? {
                ...tm,
                name: cleanName,
                shortName: cleanShort,
                place: resolvedPlace,
                customColor: resolvedTeamColor,
                textColor: resolvedTextColor,
                tournamentId: teamTourId,
                logoUrl: cleanLogoUrl,
              }
            : tm
        ),
        overlay: cleanLogoUrl
          ? { ...prev.overlay, showTeamLogo: true }
          : prev.overlay,
      }));
      verifyCloudWrite(`Team "${cleanName}" updated.`);
    } else {
      const newTeam: Team = {
        id: `team_${Date.now()}`,
        tournamentId: teamTourId,
        name: cleanName,
        shortName: cleanShort,
        place: resolvedPlace,
        colorTag: 'Defoult',
        customColor: resolvedTeamColor,
        textColor: resolvedTextColor,
        logoUrl: cleanLogoUrl,
        players: [],
      };
      updateState((prev) => ({
        ...prev,
        teams: [newTeam, ...prev.teams],
        overlay: cleanLogoUrl
          ? { ...prev.overlay, showTeamLogo: true }
          : prev.overlay,
      }));
      verifyCloudWrite('Team Added Successfully!');
    }
    setTeamColorMenuOpen(false);
    setTextColorMenuOpen(false);
    setTeamModalOpen(false);
  };

  const handleDeleteTeam = (id: string) => {
    updateState((prev) => ({
      ...prev,
      teams: prev.teams.filter((tm) => tm.id !== id),
      groups: prev.groups.map((g) => ({
        ...g,
        teamIds: g.teamIds.filter((tid) => tid !== id),
      })),
    }));
    setDeleteConfirmId(null);
    if (onFlushCloudSave) {
      void onFlushCloudSave().then((res) => {
        if (res.ok) {
          onToast('Team deleted and synced to cloud.');
        } else {
          onToast(`Team deleted locally — Sync error: ${res.error || 'Cloud update failed.'}`);
        }
      });
    } else {
      onToast('Team deleted.');
    }
  };

  const resetPlayerForm = () => {
    setEditingPlayerId(null);
    setPlayerName('');
    setPlayerPhotoUrl('');
    setPlayerJersey('');
    setPlayerRole('All-Rounder');
    setBattingStyle('Right-hand bat');
    setBowlingStyle('Right-arm medium');
    setIsCaptain(false);
    setIsWicketKeeper(false);
  };

  const startEditPlayer = (p: Player) => {
    setEditingPlayerId(p.id);
    setPlayerName(p.name);
    setPlayerPhotoUrl(p.photoUrl || '');
    setPlayerJersey(String(p.jerseyNo || ''));
    setPlayerRole(p.role);
    setBattingStyle(p.battingStyle);
    setBowlingStyle(p.bowlingStyle);
    setIsCaptain(Boolean(p.isCaptain));
    setIsWicketKeeper(Boolean(p.isWicketKeeper));
  };

  const handleSavePlayer = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = playerName.trim();
    if (!playersModalTeamId || !cleanName) return;

    const targetTeam = state.teams.find((t) => t.id === playersModalTeamId);
    if (isTeamTourExpired(targetTeam)) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }

    const jersey = Math.max(0, Math.min(999, Number(playerJersey) || 0));

    updateState((prev) => ({
      ...prev,
      teams: prev.teams.map((tm) => {
        if (tm.id !== playersModalTeamId) return tm;
        let updatedPlayers: Player[] = (Array.isArray(tm.players) ? tm.players : []).map((p) => ({
          ...p,
          isCaptain: isCaptain ? false : p.isCaptain,
        }));

        if (editingPlayerId) {
          updatedPlayers = updatedPlayers.map((p) =>
            p.id === editingPlayerId
              ? {
                  ...p,
                  name: cleanName,
                  photoUrl: playerPhotoUrl,
                  jerseyNo: jersey,
                  role: playerRole,
                  battingStyle,
                  bowlingStyle,
                  isCaptain,
                  isWicketKeeper,
                }
              : p
          );
        } else {
          const newPlayer: Player = {
            id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName,
            photoUrl: playerPhotoUrl,
            jerseyNo: jersey,
            role: playerRole,
            battingStyle,
            bowlingStyle,
            isCaptain,
            isWicketKeeper,
          };
          updatedPlayers = [...updatedPlayers, newPlayer];
        }
        return { ...tm, players: updatedPlayers };
      }),
      overlay: playerPhotoUrl
        ? { ...prev.overlay, showPlayerPhoto: true }
        : prev.overlay,
    }));

    onToast(editingPlayerId ? 'Player updated.' : `Player "${cleanName}" added.`);
    resetPlayerForm();
  };

  const handleDeletePlayer = (teamId: string, playerId: string) => {
    const targetTeam = state.teams.find((t) => t.id === teamId);
    if (isTeamTourExpired(targetTeam)) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    updateState((prev) => ({
      ...prev,
      teams: prev.teams.map((tm) =>
        tm.id === teamId
          ? { ...tm, players: (Array.isArray(tm.players) ? tm.players : []).filter((p) => p.id !== playerId) }
          : tm
      ),
    }));
    if (editingPlayerId === playerId) resetPlayerForm();
    onToast('Player removed from squad.');
  };

  const filteredTeams = state.teams.filter((tm) => {
    if (!activeTourId || tm.tournamentId !== activeTourId) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      tm.name.toLowerCase().includes(q) ||
      tm.shortName.toLowerCase().includes(q) ||
      tm.place.toLowerCase().includes(q)
    );
  });

  const activePlayersTeam = state.teams.find((t) => t.id === playersModalTeamId);
  const tourMap = new Map(state.tournaments.map((t) => [t.id, t.name]));

  return (
    <div className="space-y-4">
      {/* Hidden Quick Logo Upload Input */}
      <input
        ref={quickLogoInputRef}
        type="file"
        accept="image/*"
        onChange={handleQuickTeamLogoFile}
        className="hidden"
      />

      {/* Toolbar */}
      <div className="rounded-xl bg-white border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 flex-1 w-full">
          <select
            value={selectedTournamentId || activeTourId}
            onChange={(e) => setSelectedTournamentId(e.target.value)}
            className="w-full sm:w-auto sm:min-w-[180px] max-w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
          >
            {activeOnlyTournaments.length === 0 ? (
              <option value="">No Active Tournament</option>
            ) : (
              activeOnlyTournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))
            )}
          </select>

          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team by name, short name, or place..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#FF8C00] focus:bg-white focus:outline-none text-sm"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateTeam}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>CREATE TEAM</span>
        </button>
      </div>

      {/* Blank State or Table */}
      {filteredTeams.length === 0 ? (
        <div className="rounded-xl bg-white border border-slate-200 p-12 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#FFF3E0] border border-[#FF8C00]/30 flex items-center justify-center">
            <Users className="w-6 h-6 text-[#FF8C00]" />
          </div>
          <h2 className="font-display font-bold text-base text-slate-900">
            No Teams Created Yet
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Click CREATE TEAM to register your own teams, upload team logos, and add squad players.
          </p>
          <button
            type="button"
            onClick={openCreateTeam}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>CREATE TEAM</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Mobile Team Cards */}
          <div className="md:hidden space-y-3">
            {filteredTeams.map((team) => {
              const bgHex = getTeamColorHex(team);
              const fgHex = getTeamTextColorHex(team);
              const expired = isTeamTourExpired(team);
              return (
                <div
                  key={`mobile-${team.id}`}
                  className={`rounded-xl border p-3.5 space-y-3 shadow-xs ${
                    expired
                      ? 'bg-slate-50/90 border-red-200/80 opacity-90'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => triggerQuickTeamLogoUpload(team)}
                      title={expired ? TOURNAMENT_EXPIRED_MESSAGE : 'Tap to upload or change team logo'}
                      className="relative group shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF8C00]"
                    >
                      {team.logoUrl ? (
                        <img
                          src={team.logoUrl}
                          alt={team.name}
                          className="w-11 h-11 rounded-lg object-contain bg-white p-0.5 border border-slate-200"
                        />
                      ) : (
                        <div
                          className="w-11 h-11 rounded-lg flex items-center justify-center text-xs font-bold border border-black/10"
                          style={{ backgroundColor: bgHex, color: fgHex }}
                        >
                          {team.shortName.slice(0, 3)}
                        </div>
                      )}
                      {!expired && (
                        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#FF8C00] text-white flex items-center justify-center shadow-xs border border-white">
                          <Camera className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display font-bold text-sm text-slate-900 truncate">
                          {team.name}
                        </p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {expired && (
                            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                              Expired
                            </span>
                          )}
                          <span className="font-mono text-[11px] font-bold text-slate-600">
                            {team.shortName}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {tourMap.get(team.tournamentId) || 'Unassigned Tournament'} ·{' '}
                        {(Array.isArray(team.players) ? team.players.length : 0)} Players{team.place ? ` · ${team.place}` : ''}
                      </p>
                      <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-slate-600">
                        <span
                          className="w-3.5 h-3.5 rounded-xs border border-black/15 shrink-0"
                          style={{ backgroundColor: bgHex }}
                        />
                        <span>{bgHex}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (expired) {
                          onToast(TOURNAMENT_EXPIRED_MESSAGE);
                          return;
                        }
                        setPlayersModalTeamId(team.id);
                        resetPlayerForm();
                      }}
                      title={expired ? TOURNAMENT_EXPIRED_MESSAGE : 'Add or manage squad players'}
                      className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap ${
                        expired
                          ? 'bg-red-100 text-red-700 cursor-not-allowed'
                          : 'wo-btn-primary'
                      }`}
                    >
                      {expired ? (
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                      {expired ? 'Tournament Expired' : `Add Players (${Array.isArray(team.players) ? team.players.length : 0})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditTeam(team)}
                      className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-bold ${
                        expired
                          ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          : 'wo-btn-soft'
                      }`}
                    >
                      {expired ? (
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Edit3 className="w-3.5 h-3.5" />
                      )}
                      Edit
                    </button>
                    {deleteConfirmId !== team.id ? (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(team.id)}
                        className="p-2 rounded-lg bg-red-600 hover:bg-red-700 text-white"
                        aria-label={`Delete ${team.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteTeam(team.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Team Table */}
          <div className="hidden md:block rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Team Name</th>
                    <th className="px-4 py-3">Short Name</th>
                    <th className="px-4 py-3">Color</th>
                    <th className="px-4 py-3">Place</th>
                    <th className="px-4 py-3">Logo</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTeams.map((team) => {
                    const bgHex = getTeamColorHex(team);
                    const fgHex = getTeamTextColorHex(team);
                    const expired = isTeamTourExpired(team);
                    return (
                      <tr
                        key={team.id}
                        className={
                          expired
                            ? 'bg-slate-50/80 opacity-85 transition-colors'
                            : 'hover:bg-slate-50/70 transition-colors'
                        }
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-semibold text-slate-900">{team.name}</p>
                            {expired && (
                              <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">
                                Expired
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">
                            {tourMap.get(team.tournamentId) || 'Unassigned Tournament'} ·{' '}
                            {Array.isArray(team.players) ? team.players.length : 0} Players
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700">
                          {team.shortName}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-slate-700">
                            <span
                              className="w-4 h-4 rounded-xs border border-black/15 shrink-0"
                              style={{ backgroundColor: bgHex }}
                            />
                            <span>{bgHex}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">{team.place || '—'}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => triggerQuickTeamLogoUpload(team)}
                              title={expired ? TOURNAMENT_EXPIRED_MESSAGE : 'Click to upload or change team logo'}
                              className="relative group shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FF8C00]"
                            >
                              {team.logoUrl ? (
                                <img
                                  src={team.logoUrl}
                                  alt={team.name}
                                  className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 border border-slate-200"
                                />
                              ) : (
                                <div
                                  className="w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold border border-black/10"
                                  style={{
                                    backgroundColor: bgHex,
                                    color: fgHex,
                                  }}
                                >
                                  {team.shortName.slice(0, 3)}
                                </div>
                              )}
                              {!expired && (
                                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#FF8C00] text-white flex items-center justify-center shadow-xs border border-white">
                                  <Camera className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </button>
                            {!expired && (
                              <button
                                type="button"
                                onClick={() => triggerQuickTeamLogoUpload(team)}
                                className="text-[11px] font-bold text-[#E87500] hover:text-[#FF8C00] underline-offset-2 hover:underline whitespace-nowrap"
                              >
                                {team.logoUrl ? 'Change' : '+ Logo'}
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditTeam(team)}
                              title={expired ? TOURNAMENT_EXPIRED_MESSAGE : 'Edit team'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-bold ${
                                expired
                                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                  : 'wo-btn-soft'
                              }`}
                            >
                              {expired ? (
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Edit3 className="w-3.5 h-3.5" />
                              )}
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (expired) {
                                  onToast(TOURNAMENT_EXPIRED_MESSAGE);
                                  return;
                                }
                                setPlayersModalTeamId(team.id);
                                resetPlayerForm();
                              }}
                              title={expired ? TOURNAMENT_EXPIRED_MESSAGE : 'Add or manage squad players'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-bold whitespace-nowrap ${
                                expired
                                  ? 'bg-red-100 text-red-700 cursor-not-allowed'
                                  : 'wo-btn-primary'
                              }`}
                            >
                              {expired ? (
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <UserPlus className="w-3.5 h-3.5" />
                              )}
                              {expired ? 'Expired' : `Add Players (${Array.isArray(team.players) ? team.players.length : 0})`}
                            </button>
                            {deleteConfirmId !== team.id ? (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(team.id)}
                                className="p-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white"
                                aria-label={`Delete ${team.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTeam(team.id)}
                                  className="px-2 py-1 rounded bg-red-600 text-white text-xs font-semibold"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-xs font-semibold"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Team Modal */}
      {teamModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/55 backdrop-blur-[2px] overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onSubmit={handleSaveTeam}
            className="w-full max-w-[820px] rounded-xl bg-white overflow-hidden shadow-2xl my-auto border border-orange-200"
          >
            {/* White & Orange Modal Header */}
            <div className="relative px-6 py-4 wo-header flex items-center justify-center">
              <h3 className="font-display font-bold text-xl tracking-wide text-white text-center">
                {editingTeamId ? 'Edit Team' : 'Create Team'}
              </h3>
              <button
                type="button"
                onClick={() => setTeamModalOpen(false)}
                aria-label="Close modal"
                className="absolute right-4 top-1/2 -translate-y-1/2 p-1 text-white/90 hover:text-white transition-transform hover:scale-110"
              >
                <X className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>

            {/* Clean Material Underline Form Body */}
            <div className="px-7 sm:px-10 pt-9 pb-8 space-y-8 bg-white">
              {/* Row 0: Tournament Selector (ONLY active tournament — old expired tournaments hidden) */}
              {activeOnlyTournaments.length > 0 && (
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Tournament *
                  </label>
                  <select
                    required
                    value={teamTourId || activeTourId}
                    onChange={(e) => {
                      const nextTid = e.target.value;
                      setTeamTourId(nextTid);
                      if (!editingTeamId) {
                        const nextTour = tourObjMap.get(nextTid);
                        if (nextTour?.location) {
                          setPlace(nextTour.location.trim());
                        }
                      }
                    }}
                    className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-2 text-[15px] text-slate-900 focus:outline-none transition-colors"
                  >
                    {activeOnlyTournaments.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Row 1: Name & Short Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-7 items-end">
                <div>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Name"
                    className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-2 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value.toUpperCase())}
                    placeholder="Short Name (Max. 8 Chars)"
                    className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-2 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors uppercase"
                  />
                </div>
              </div>

              {/* Row 2: Place / Ground & (Team Color + Text Color) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-7 items-end">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    Place / Ground
                  </label>
                  <input
                    type="text"
                    list="team-ground-suggestions"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    placeholder={activeTour?.location || 'Place / Ground Name'}
                    className="w-full bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] py-2 text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
                  />
                  <datalist id="team-ground-suggestions">
                    {Array.from(
                      new Set(
                        [
                          (tourObjMap.get(teamTourId || activeTourId)?.location || '').trim(),
                          ...state.teams
                            .filter((tm) => tm.tournamentId === (teamTourId || activeTourId))
                            .map((tm) => (tm.place || '').trim()),
                        ].filter(Boolean)
                      )
                    ).map((loc) => (
                      <option key={loc} value={loc} />
                    ))}
                  </datalist>
                  {(() => {
                    const tourGround = (
                      tourObjMap.get(teamTourId || activeTourId)?.location || ''
                    ).trim();
                    if (!tourGround || place.trim() === tourGround) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => setPlace(tourGround)}
                        className="mt-1.5 text-[11px] font-semibold text-[#E87500] hover:text-[#C2410C] underline underline-offset-2"
                      >
                        Use Tournament Ground: {tourGround}
                      </button>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  {/* Team Color: Named Swatch Dropdown + Custom Picker */}
                  <div ref={teamColorMenuRef} className="relative">
                    <label
                      htmlFor="custom-team-color-picker"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5"
                    >
                      Color
                    </label>
                    <div className="flex items-center gap-2 border-b border-slate-400 focus-within:border-b-2 focus-within:border-[#FF8C00] pb-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTeamColorMenuOpen((prev) => !prev);
                          setTextColorMenuOpen(false);
                        }}
                        aria-haspopup="listbox"
                        aria-expanded={teamColorMenuOpen}
                        className="flex-1 min-w-0 inline-flex items-center justify-between gap-2 text-left text-sm font-medium text-slate-900 focus:outline-none"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span
                            className="w-4 h-4 rounded-xs border border-black/20 shrink-0"
                            style={{
                              backgroundColor: isValidHexColor(teamColorHex)
                                ? normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR)
                                : DEFAULT_TEAM_COLOR,
                            }}
                          />
                          <span className="truncate">
                            {TEAM_COLOR_PRESETS.find(
                              (c) =>
                                c.hex.toUpperCase() ===
                                normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR).toUpperCase()
                            )?.label || teamColorHex}
                          </span>
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      </button>
                      <input
                        id="custom-team-color-picker"
                        type="color"
                        value={
                          isValidHexColor(teamColorHex)
                            ? normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR)
                            : DEFAULT_TEAM_COLOR
                        }
                        onChange={(e) => setTeamColorHex(e.target.value.toUpperCase())}
                        aria-label="Pick custom team color"
                        title="Custom hex color"
                        className="w-7 h-7 rounded border border-slate-300 cursor-pointer bg-transparent p-0.5 shrink-0"
                      />
                    </div>
                    {teamColorMenuOpen && (
                      <div
                        role="listbox"
                        aria-label="Team color presets"
                        className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-60 overflow-y-auto rounded-lg bg-white border border-slate-200 shadow-xl py-1"
                      >
                        {TEAM_COLOR_PRESETS.map((preset) => {
                          const isSelected =
                            normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR).toUpperCase() ===
                            preset.hex.toUpperCase();
                          return (
                            <button
                              key={`${preset.label}-${preset.hex}`}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setTeamColorHex(preset.hex.toUpperCase());
                                setTeamColorMenuOpen(false);
                              }}
                              className={`w-full px-3 py-2 flex items-center gap-2.5 text-left text-sm transition-colors ${
                                isSelected
                                  ? 'bg-[#FFF3E0] font-semibold text-[#C2410C]'
                                  : 'hover:bg-slate-100 text-slate-800'
                              }`}
                            >
                              <span
                                className="w-4 h-4 rounded-xs border border-black/20 shrink-0"
                                style={{ backgroundColor: preset.hex }}
                              />
                              <span className="flex-1 truncate">{preset.label}</span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {preset.hex}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <input
                      type="text"
                      value={teamColorHex}
                      onChange={(e) => setTeamColorHex(e.target.value.toUpperCase())}
                      maxLength={7}
                      placeholder="#FF8C00"
                      aria-label="Custom team color hex code"
                      className="mt-1 w-full bg-transparent text-[11px] font-mono font-semibold text-slate-500 focus:text-slate-900 focus:outline-none uppercase"
                    />
                  </div>

                  {/* Text Color: Named Swatch Dropdown + Custom Picker */}
                  <div ref={textColorMenuRef} className="relative">
                    <label
                      htmlFor="custom-text-color-picker"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5"
                    >
                      Text Color
                    </label>
                    <div className="flex items-center gap-2 border-b border-slate-400 focus-within:border-b-2 focus-within:border-[#FF8C00] pb-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTextColorMenuOpen((prev) => !prev);
                          setTeamColorMenuOpen(false);
                        }}
                        aria-haspopup="listbox"
                        aria-expanded={textColorMenuOpen}
                        className="flex-1 min-w-0 inline-flex items-center justify-between gap-2 text-left text-sm font-medium text-slate-900 focus:outline-none"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span
                            className="w-4 h-4 rounded-xs border border-black/20 shrink-0"
                            style={{
                              backgroundColor: isValidHexColor(textColorHex)
                                ? normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR)
                                : DEFAULT_TEXT_COLOR,
                            }}
                          />
                          <span className="truncate">
                            {TEXT_COLOR_PRESETS.find(
                              (c) =>
                                c.hex.toUpperCase() ===
                                normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR).toUpperCase()
                            )?.label || textColorHex}
                          </span>
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      </button>
                      <input
                        id="custom-text-color-picker"
                        type="color"
                        value={
                          isValidHexColor(textColorHex)
                            ? normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR)
                            : DEFAULT_TEXT_COLOR
                        }
                        onChange={(e) => setTextColorHex(e.target.value.toUpperCase())}
                        aria-label="Pick custom text color"
                        title="Custom text hex color"
                        className="w-7 h-7 rounded border border-slate-300 cursor-pointer bg-transparent p-0.5 shrink-0"
                      />
                    </div>
                    {textColorMenuOpen && (
                      <div
                        role="listbox"
                        aria-label="Text color presets"
                        className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-60 overflow-y-auto rounded-lg bg-white border border-slate-200 shadow-xl py-1"
                      >
                        {TEXT_COLOR_PRESETS.map((preset) => {
                          const isSelected =
                            normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR).toUpperCase() ===
                            preset.hex.toUpperCase();
                          return (
                            <button
                              key={`${preset.label}-${preset.hex}`}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                setTextColorHex(preset.hex.toUpperCase());
                                setTextColorMenuOpen(false);
                              }}
                              className={`w-full px-3 py-2 flex items-center gap-2.5 text-left text-sm transition-colors ${
                                isSelected
                                  ? 'bg-[#FFF3E0] font-semibold text-[#C2410C]'
                                  : 'hover:bg-slate-100 text-slate-800'
                              }`}
                            >
                              <span
                                className="w-4 h-4 rounded-xs border border-black/20 shrink-0"
                                style={{ backgroundColor: preset.hex }}
                              />
                              <span className="flex-1 truncate">{preset.label}</span>
                              <span className="font-mono text-[10px] text-slate-400">
                                {preset.hex}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <input
                      type="text"
                      value={textColorHex}
                      onChange={(e) => setTextColorHex(e.target.value.toUpperCase())}
                      maxLength={7}
                      placeholder="#FFFFFF"
                      aria-label="Custom text color hex code"
                      className="mt-1 w-full bg-transparent text-[11px] font-mono font-semibold text-slate-500 focus:text-slate-900 focus:outline-none uppercase"
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Team Logo Upload & URL */}
              <div className="rounded-xl bg-orange-50/50 border border-orange-200/80 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImagePlus className="w-4 h-4 text-[#FF8C00]" />
                    <span className="text-xs font-extrabold uppercase tracking-wide text-slate-800">
                      Team Logo (Scoreboard &amp; Overlay)
                    </span>
                  </div>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl('')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 text-[11px] font-bold"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove Logo
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  {/* Preview Box */}
                  <button
                    type="button"
                    onClick={() => teamLogoInputRef.current?.click()}
                    title="Upload team logo image"
                    className="w-16 h-16 rounded-xl border-2 border-dashed border-orange-300 bg-white flex items-center justify-center overflow-hidden shrink-0 hover:border-[#FF8C00] transition-colors relative group"
                  >
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="Team Logo Preview"
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR),
                          color: normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR),
                        }}
                      >
                        <Camera className="w-4 h-4 opacity-90" />
                        <span>
                          {(shortName.trim() || name.trim().slice(0, 3) || 'LOGO').toUpperCase()}
                        </span>
                      </div>
                    )}
                  </button>

                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={teamLogoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageFile(e, setLogoUrl)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={logoUploading}
                        onClick={() => teamLogoInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wide disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {logoUploading
                            ? 'Processing...'
                            : logoUrl
                              ? 'Change Logo'
                              : 'Upload Logo'}
                        </span>
                      </button>
                      <span className="text-[11px] text-slate-500">
                        PNG (transparent), JPG, WebP, SVG · Auto-optimized for live broadcast
                      </span>
                    </div>

                    <input
                      type="url"
                      value={logoUrl.startsWith('data:') ? '' : logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder={
                        logoUrl.startsWith('data:')
                          ? 'Uploaded logo ready (or paste an image URL to replace)'
                          : 'Or paste logo image URL (https://...)'
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-300 focus:border-[#FF8C00] focus:outline-none text-xs text-slate-800 placeholder:text-slate-400"
                    />
                  </div>
                </div>
              </div>

              {/* Live Custom Team Color & Logo Preview */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-600">
                  Live Team Badge Preview
                </span>
                <div className="flex items-center gap-2.5">
                  {logoUrl && (
                    <img
                      src={logoUrl}
                      alt="Logo"
                      className="w-9 h-9 rounded-full object-contain bg-white p-0.5 border border-slate-300 shadow-xs shrink-0"
                    />
                  )}
                  <span
                    className="inline-flex items-center justify-center min-w-[44px] h-9 px-3 rounded-lg font-display font-black text-xs tracking-wider border border-black/15 shadow-xs"
                    style={{
                      backgroundColor: normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR),
                      color: normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR),
                    }}
                  >
                    {(shortName.trim() || name.trim().slice(0, 4) || 'TEAM').toUpperCase()}
                  </span>
                  <span
                    className="inline-flex items-center px-3.5 h-9 rounded-lg font-display font-bold text-sm border border-black/15 shadow-xs"
                    style={{
                      backgroundColor: normalizeHexColor(teamColorHex, DEFAULT_TEAM_COLOR),
                      color: normalizeHexColor(textColorHex, DEFAULT_TEXT_COLOR),
                    }}
                  >
                    {name.trim() || 'Your Team Name'}
                  </span>
                </div>
              </div>

              {/* Centered Orange SUBMIT Button */}
              <div className="pt-3 flex justify-center">
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  className="px-8 py-2.5 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                >
                  SUBMIT
                </motion.button>
              </div>
            </div>
          </motion.form>
        </div>
      )}

      {/* Add / Edit / Delete Players Modal */}
      {activePlayersTeam && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/55 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl rounded-xl bg-white border border-orange-200 overflow-hidden shadow-2xl my-auto">
            <div className="px-5 py-4 wo-header text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-white tracking-wide">
                  Squad Players · {activePlayersTeam.name}
                </h3>
                <p className="text-xs text-orange-100">
                  {Array.isArray(activePlayersTeam.players) ? activePlayersTeam.players.length : 0} players registered
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPlayersModalTeamId(null);
                  resetPlayerForm();
                }}
                className="p-1 text-white/90 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Add / Edit Player Form */}
              <form
                onSubmit={handleSavePlayer}
                className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#FF8C00]">
                    {editingPlayerId ? 'Edit Player' : 'Add New Player'}
                  </p>
                  {editingPlayerId && (
                    <button
                      type="button"
                      onClick={resetPlayerForm}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Player Name *{' '}
                      <span className="font-medium text-slate-500">(PNG Photo — ISPL Theme Only)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        placeholder="Enter player full name"
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm"
                      />
                      <input
                        ref={playerPhotoInputRef}
                        type="file"
                        accept="image/png,image/webp"
                        onChange={(e) => handleImageFile(e, setPlayerPhotoUrl)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => playerPhotoInputRef.current?.click()}
                        title="Upload transparent PNG photo (ISPL theme only)"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          playerPhotoUrl
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {playerPhotoUrl ? (
                          <img
                            src={playerPhotoUrl}
                            alt="Preview"
                            className="w-5 h-5 rounded object-cover border border-emerald-300 bg-white"
                          />
                        ) : (
                          <Camera className="w-4 h-4" />
                        )}
                        <span>{playerPhotoUrl ? 'PNG Added' : 'PNG Photo'}</span>
                      </button>
                      {playerPhotoUrl && (
                        <button
                          type="button"
                          onClick={() => setPlayerPhotoUrl('')}
                          title="Remove PNG photo"
                          aria-label="Remove PNG photo"
                          className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 shrink-0 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Jersey Number
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={playerJersey}
                      onChange={(e) => setPlayerJersey(e.target.value)}
                      placeholder="e.g. 7"
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Batting Style
                    </label>
                    <select
                      value={battingStyle}
                      onChange={(e) => setBattingStyle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm"
                    >
                      <option value="Right-hand bat">Right-hand bat</option>
                      <option value="Left-hand bat">Left-hand bat</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Bowling Style
                    </label>
                    <select
                      value={bowlingStyle}
                      onChange={(e) => setBowlingStyle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm"
                    >
                      <option value="Right-arm medium">Right-arm medium</option>
                      <option value="Right-arm fast">Right-arm fast</option>
                      <option value="Left-arm medium">Left-arm medium</option>
                      <option value="Right-arm offbreak">Right-arm offbreak</option>
                      <option value="Slow left-arm orthodox">Slow left-arm orthodox</option>
                      <option value="Legbreak">Legbreak</option>
                      <option value="None">None</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isCaptain}
                        onChange={(e) => setIsCaptain(e.target.checked)}
                        className="rounded border-slate-300 text-[#FF8C00]"
                      />
                      Captain (C)
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isWicketKeeper}
                        onChange={(e) => setIsWicketKeeper(e.target.checked)}
                        className="rounded border-slate-300 text-[#FF8C00]"
                      />
                      Wicketkeeper (WK)
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{editingPlayerId ? 'Update Player' : 'Add Player'}</span>
                  </button>
                </div>
              </form>

              {/* Squad List Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                    <tr>
                      <th className="px-3 py-2.5">#</th>
                      <th className="px-3 py-2.5">Player</th>
                      <th className="px-3 py-2.5">Role</th>
                      <th className="px-3 py-2.5">Styles</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(!Array.isArray(activePlayersTeam.players) || activePlayersTeam.players.length === 0) ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          No players added yet. Use the form above to add squad members.
                        </td>
                      </tr>
                    ) : (
                      (Array.isArray(activePlayersTeam.players) ? activePlayersTeam.players : []).map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-600">
                            {p.jerseyNo || '—'}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              {p.photoUrl ? (
                                <img
                                  src={p.photoUrl}
                                  alt={p.name}
                                  className="w-7 h-7 rounded-full object-cover border border-slate-200"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-[#FFF3E0] text-[#FF8C00] font-bold flex items-center justify-center text-[10px]">
                                  {p.name.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <span className="font-semibold text-slate-900">
                                {p.name}
                                {p.isCaptain ? ' (C)' : ''}
                                {p.isWicketKeeper ? ' (WK)' : ''}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">{p.role}</td>
                          <td className="px-3 py-2.5 text-slate-500">
                            {p.battingStyle} · {p.bowlingStyle}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => startEditPlayer(p)}
                                className="px-2 py-1 rounded bg-[#FFF3E0] hover:bg-orange-100 text-[#E87500] font-semibold"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePlayer(activePlayersTeam.id, p.id)}
                                className="px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-600 font-semibold"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating + Action Button for Rapid Team Creation */}
      {!teamModalOpen && !activePlayersTeam && (
        <button
          type="button"
          onClick={openCreateTeam}
          aria-label="Create Team"
          title="Create Team"
          className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-[#FF8C00] hover:bg-[#EA580C] text-white shadow-xl flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        >
          <Plus className="w-7 h-7 stroke-[2.5]" />
        </button>
      )}
    </div>
  );
}
