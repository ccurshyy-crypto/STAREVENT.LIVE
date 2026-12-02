import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Coins,
  Edit3,
  Lock,
  Play,
  Plus,
  Radio,
  Search,
  SendHorizontal,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  formatOvers,
  getTodayLocalDateStr,
  isMatchLockedByNewerMatch,
  isMatchTournamentExpired,
  isTournamentExpired,
  MATCH_LOCKED_MESSAGE,
  TOURNAMENT_EXPIRED_MESSAGE,
} from '../../data/cricketSampleData';
import {
  BallType,
  CricketMatch,
  CricketSuiteState,
  MatchStageBadge,
  TeamColorTag,
} from '../../types/cricketSuite';

interface MatchListViewProps {
  state: CricketSuiteState;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onOpenScoring: (matchId: string) => void;
  onOpenSummary?: (matchId: string) => void;
  onToast: (msg: string) => void;
}

const STAGE_SELECT_OPTIONS: Array<{ value: MatchStageBadge; label: string }> = [
  { value: 'GENERAL', label: 'General' },
  { value: 'QUATER', label: 'Quater' },
  { value: 'SEMI FINAL', label: 'Semi-Final' },
  { value: 'FINAL', label: 'Final' },
  { value: 'LEAGUE', label: 'League' },
  { value: 'QUALIFIER-1', label: 'Qualifier-1' },
  { value: 'QUALIFIER-2', label: 'Qualifier-2' },
  { value: 'ELIMINATOR', label: 'Eliminator' },
];

interface TeamColorOption {
  label: string;
  value: string;
  swatchHex?: string;
  colorTag: TeamColorTag;
}

const TEAM_COLOR_OPTIONS: readonly TeamColorOption[] = [
  { label: 'Default', value: '', colorTag: 'Defoult' },
  { label: 'Blue', value: '#1D24B8', swatchHex: '#1D24B8', colorTag: 'Blue' },
  { label: 'Navy Blue', value: '#0B126E', swatchHex: '#0B126E', colorTag: 'Blue' },
  { label: 'Light Blue', value: '#2B95EB', swatchHex: '#2B95EB', colorTag: 'Light_blue' },
  { label: 'Sky Blue', value: '#6ECBF5', swatchHex: '#6ECBF5', colorTag: 'Light_blue' },
  { label: 'Purple', value: '#6E0C6E', swatchHex: '#6E0C6E', colorTag: 'Royal_purple' },
  { label: 'Light Purple', value: '#9C52B5', swatchHex: '#9C52B5', colorTag: 'Royal_purple' },
  { label: 'Red', value: '#DC2626', swatchHex: '#DC2626', colorTag: 'Crimson_red' },
  { label: 'Maroon', value: '#7F1D1D', swatchHex: '#7F1D1D', colorTag: 'Crimson_red' },
  { label: 'Orange', value: '#FF8C00', swatchHex: '#FF8C00', colorTag: 'Metallic_gold' },
  { label: 'Yellow', value: '#EAB308', swatchHex: '#EAB308', colorTag: 'Light_yellow' },
  { label: 'Green', value: '#16A34A', swatchHex: '#16A34A', colorTag: 'Emerald_green' },
  { label: 'Dark Green', value: '#14532D', swatchHex: '#14532D', colorTag: 'Emerald_green' },
  { label: 'Teal', value: '#0D9488', swatchHex: '#0D9488', colorTag: 'Emerald_green' },
  { label: 'Pink', value: '#EC4899', swatchHex: '#EC4899', colorTag: 'Light_pink' },
  { label: 'Brown', value: '#92400E', swatchHex: '#92400E', colorTag: 'Light_brown' },
  { label: 'Black', value: '#18181B', swatchHex: '#18181B', colorTag: 'Defoult' },
  { label: 'Grey', value: '#64748B', swatchHex: '#64748B', colorTag: 'Defoult' },
];

function matchColorOptionByHex(hex?: string): string {
  if (!hex) return '';
  const clean = hex.trim().toUpperCase();
  const found = TEAM_COLOR_OPTIONS.find((opt) => opt.value.toUpperCase() === clean);
  return found ? found.value : '';
}

function TeamColorDropdown({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (val: string) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const selected =
    TEAM_COLOR_OPTIONS.find((opt) => opt.value === value) ?? TEAM_COLOR_OPTIONS[0];

  return (
    <div ref={containerRef} className="relative">
      <span className="block text-[11px] font-medium text-slate-400 mb-1">
        Team Color
      </span>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full pb-2 pt-1 border-b border-slate-400 focus:border-[#FF8C00] focus:outline-none flex items-center justify-between gap-2 text-left bg-transparent"
      >
        <span className="flex items-center gap-2 min-w-0">
          {selected.swatchHex && (
            <span
              className="w-4 h-4 rounded-[2px] border border-black/15 shrink-0"
              style={{ backgroundColor: selected.swatchHex }}
            />
          )}
          <span className="text-sm font-medium text-slate-800 truncate">
            {selected.label}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-700 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-full mt-1 z-50 w-full min-w-[148px] max-h-56 overflow-y-auto rounded-md bg-white border border-slate-200 shadow-xl py-1"
        >
          {TEAM_COLOR_OPTIONS.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.label}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-sm transition-colors ${
                  isSelected
                    ? 'bg-[#FFF3E0] text-[#E87500] font-semibold'
                    : 'text-slate-800 hover:bg-slate-100'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {opt.swatchHex && (
                  <span
                    className="w-5 h-5 rounded-[2px] border border-black/15 shrink-0"
                    style={{ backgroundColor: opt.swatchHex }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function parseTrailingNumber(text: string | undefined, fallback: number): string {
  const m = String(text || '').match(/(\d+)\s*$/);
  return m ? m[1] : String(fallback);
}

function formatStatusLabel(status: CricketMatch['status']): string {
  switch (status) {
    case 'not_started':
      return 'Not Started';
    case 'live':
      return 'Live';
    case 'innings_break':
      return 'Innings Break';
    case 'completed':
      return 'Completed';
    default:
      return status;
  }
}

export function MatchListView({
  state,
  updateState,
  onOpenScoring,
  onOpenSummary,
  onToast,
}: MatchListViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Match Form Fields
  const [tournamentId, setTournamentId] = useState(
    state.activeTournamentId || state.tournaments[0]?.id || ''
  );
  const [groupId, setGroupId] = useState('');
  const [dayNo, setDayNo] = useState('1');
  const [matchNo, setMatchNo] = useState('1');
  const [team1Id, setTeam1Id] = useState('');
  const [team2Id, setTeam2Id] = useState('');
  const [team1Color, setTeam1Color] = useState('');
  const [team2Color, setTeam2Color] = useState('');
  const [matchName, setMatchName] = useState('');
  const [stageBadge, setStageBadge] = useState<MatchStageBadge | ''>('');
  const [matchDate, setMatchDate] = useState(() => getTodayLocalDateStr());
  const [matchTime, setMatchTime] = useState('16:00');
  const [venue, setVenue] = useState('');
  const [totalOvers, setTotalOvers] = useState('6');
  const [ballType, setBallType] = useState<BallType>('Tennis');

  // Step 2: Toss Won & Decision Fields
  const [tossWinnerId, setTossWinnerId] = useState('');
  const [tossDecision, setTossDecision] = useState<'Bat' | 'Bowl' | ''>('');
  const [draftCreatedMatchId, setDraftCreatedMatchId] = useState<string | null>(null);
  const [tossSavedNotice, setTossSavedNotice] = useState<string | null>(null);

  const selectedTour = state.tournaments.find((t) => t.id === tournamentId);
  const activeTournaments = useMemo(
    () => state.tournaments.filter((t) => !isTournamentExpired(t)),
    [state.tournaments]
  );
  const tourTeams = useMemo(
    () => state.teams.filter((tm) => tm.tournamentId === tournamentId),
    [state.teams, tournamentId]
  );

  const selectedTeam1 =
    tourTeams.find((t) => t.id === team1Id) ?? state.teams.find((t) => t.id === team1Id);
  const selectedTeam2 =
    tourTeams.find((t) => t.id === team2Id) ?? state.teams.find((t) => t.id === team2Id);

  const openCreateMatch = () => {
    const defaultTour =
      state.tournaments.find(
        (t) => t.id === state.activeTournamentId && !isTournamentExpired(t)
      ) ?? state.tournaments.find((t) => !isTournamentExpired(t));

    if (state.tournaments.length > 0 && !defaultTour) {
      onToast('All existing tournaments have expired. Create a new active tournament first.');
      return;
    }

    const tid = defaultTour?.id || '';
    const tourMatches = state.matches.filter((m) => m.tournamentId === tid);
    const nextMatchNumber = tourMatches.length + 1;
    const latestDayNum =
      tourMatches.length > 0 ? parseTrailingNumber(tourMatches[0]?.dayLabel, 1) : '1';

    setEditingId(null);
    setCreateStep(1);
    setFormError(null);
    setDraftCreatedMatchId(null);
    setTossSavedNotice(null);
    setTournamentId(tid);
    setGroupId('');
    setDayNo(latestDayNum);
    setMatchNo(String(nextMatchNumber));
    setTeam1Id('');
    setTeam2Id('');
    setTeam1Color('');
    setTeam2Color('');
    setMatchName(`MATCH ${nextMatchNumber}`);
    setStageBadge('');
    setMatchDate(getTodayLocalDateStr());
    setMatchTime('16:00');
    setVenue(defaultTour?.location || '');
    setTotalOvers(String(defaultTour?.oversPerInnings || state.user.defaultOvers || 6));
    setBallType(defaultTour?.ballType || 'Tennis');
    setTossWinnerId('');
    setTossDecision('');
    setModalOpen(true);
  };

  const openEditMatch = (m: CricketMatch) => {
    if (isMatchTournamentExpired(m, state.tournaments)) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    if (isMatchLockedByNewerMatch(m, state.matches)) {
      onToast(MATCH_LOCKED_MESSAGE);
      return;
    }
    const t1Obj = state.teams.find((tm) => tm.id === m.team1Id);
    const t2Obj = state.teams.find((tm) => tm.id === m.team2Id);
    setEditingId(m.id);
    setCreateStep(1);
    setFormError(null);
    setDraftCreatedMatchId(null);
    setTossSavedNotice(null);
    setTournamentId(m.tournamentId);
    setGroupId(m.groupId || '');
    setDayNo(parseTrailingNumber(m.dayLabel, 1));
    setMatchNo(parseTrailingNumber(m.matchLabel, 1));
    setTeam1Id(m.team1Id);
    setTeam2Id(m.team2Id);
    setTeam1Color(matchColorOptionByHex(t1Obj?.customColor));
    setTeam2Color(matchColorOptionByHex(t2Obj?.customColor));
    setMatchName(m.matchLabel);
    setStageBadge(m.stageBadge);
    setMatchDate(m.dateLabel);
    setMatchTime(m.startsAt);
    setVenue(m.venue || '');
    setTotalOvers(String(m.oversPerInnings));
    setBallType(m.ballType || 'Tennis');
    setTossWinnerId(m.tossWinnerId || m.team1Id);
    setTossDecision(m.tossDecision || 'Bat');
    setModalOpen(true);
  };

  const handleTournamentChange = (nextTid: string) => {
    setTournamentId(nextTid);
    setGroupId('');
    const nextTour = state.tournaments.find((t) => t.id === nextTid);
    const nextTourMatches = state.matches.filter((m) => m.tournamentId === nextTid);
    setMatchNo(String(nextTourMatches.length + 1));
    setTeam1Id('');
    setTeam2Id('');
    setTeam1Color('');
    setTeam2Color('');
    setTossWinnerId('');
    setTossDecision('');
    if (nextTour) {
      setVenue(nextTour.location || '');
      setTotalOvers(String(nextTour.oversPerInnings || 6));
      setBallType(nextTour.ballType || 'Tennis');
    }
  };

  const validateStep1 = (): boolean => {
    setFormError(null);
    if (!tournamentId) {
      setFormError('Please select a tournament first.');
      return false;
    }
    const targetTour = state.tournaments.find((t) => t.id === tournamentId);
    if (isTournamentExpired(targetTour)) {
      setFormError(TOURNAMENT_EXPIRED_MESSAGE);
      return false;
    }
    if (!totalOvers.trim() || Number(totalOvers) < 1) {
      setFormError('Please enter valid Overs (1 to 50).');
      return false;
    }
    if (!team1Id || !team2Id) {
      setFormError('Please select both Team I and Team II.');
      return false;
    }
    if (team1Id === team2Id) {
      setFormError('Team I and Team II cannot be the same team.');
      return false;
    }
    return true;
  };

  const handleProceedToToss = () => {
    if (!validateStep1()) return;
    if (tossWinnerId !== team1Id && tossWinnerId !== team2Id) {
      setTossWinnerId('');
    }
    setTossSavedNotice(null);
    setCreateStep(2);
  };

  const commitCreateOrUpdateMatch = (openAfterSave: boolean): string | null => {
    setFormError(null);
    if (!validateStep1()) return null;

    const effectiveTossWinnerId =
      tossWinnerId === team1Id || tossWinnerId === team2Id ? tossWinnerId : '';
    const effectiveDecision: 'Bat' | 'Bowl' | '' =
      tossDecision === 'Bat' || tossDecision === 'Bowl' ? tossDecision : '';

    if (!editingId && !effectiveTossWinnerId) {
      setFormError('Please select which team won the toss.');
      return null;
    }
    if (!editingId && !effectiveDecision) {
      setFormError('Please select bat or bowl.');
      return null;
    }

    const oversNum = Math.max(1, Math.min(50, Number(totalOvers) || 6));
    const resolvedDayNum = Math.max(1, Number(dayNo) || 1);
    const resolvedMatchNum = Math.max(1, Number(matchNo) || state.matches.length + 1);
    const cleanDayLabel = `DAY ${resolvedDayNum}`;
    const cleanMatchName = editingId
      ? `MATCH ${resolvedMatchNum}`
      : `MATCH ${resolvedMatchNum}`;
    const resolvedStageBadge: MatchStageBadge = stageBadge || 'GENERAL';
    const t1 = state.teams.find((t) => t.id === team1Id);
    const t2 = state.teams.find((t) => t.id === team2Id);

    const t1ColorOpt = TEAM_COLOR_OPTIONS.find((c) => c.value === team1Color);
    const t2ColorOpt = TEAM_COLOR_OPTIONS.find((c) => c.value === team2Color);

    const winnerId = effectiveTossWinnerId || team1Id;
    const loserId = winnerId === team1Id ? team2Id : team1Id;
    const finalDecision: 'Bat' | 'Bowl' = effectiveDecision || 'Bat';
    const batFirstId = finalDecision === 'Bat' ? winnerId : loserId;
    const bowlFirstId = batFirstId === team1Id ? team2Id : team1Id;
    const winnerTeam = state.teams.find((t) => t.id === winnerId);
    const tossResultSummary = `${winnerTeam?.name || winnerTeam?.shortName || 'Team'} Won The Toss & Chose to ${finalDecision}`;

    const applyTeamColorUpdates = (teams: CricketSuiteState['teams']) =>
      teams.map((tm) => {
        if (tm.id === team1Id && team1Color && t1ColorOpt) {
          return { ...tm, customColor: team1Color, colorTag: t1ColorOpt.colorTag };
        }
        if (tm.id === team2Id && team2Color && t2ColorOpt) {
          return { ...tm, customColor: team2Color, colorTag: t2ColorOpt.colorTag };
        }
        return tm;
      });

    const targetUpdateId = editingId || draftCreatedMatchId;

    if (targetUpdateId) {
      updateState((prev) => ({
        ...prev,
        teams: applyTeamColorUpdates(prev.teams),
        matches: prev.matches.map((m) => {
          if (m.id !== targetUpdateId) return m;
          const canUpdateInningsOrder =
            m.innings[0].balls.length === 0 && m.innings[1].balls.length === 0;
          const nextInnings = [
            structuredClone(m.innings[0]),
            structuredClone(m.innings[1]),
          ] as [CricketMatch['innings'][0], CricketMatch['innings'][1]];
          if (canUpdateInningsOrder) {
            nextInnings[0].battingTeamId = batFirstId;
            nextInnings[0].bowlingTeamId = bowlFirstId;
            nextInnings[0].maxOvers = oversNum;
            nextInnings[0].strikerId = '';
            nextInnings[0].nonStrikerId = '';
            nextInnings[0].bowlerId = '';
            nextInnings[0].battingOrder = [];

            nextInnings[1].battingTeamId = bowlFirstId;
            nextInnings[1].bowlingTeamId = batFirstId;
            nextInnings[1].maxOvers = oversNum;
            nextInnings[1].strikerId = '';
            nextInnings[1].nonStrikerId = '';
            nextInnings[1].bowlerId = '';
            nextInnings[1].battingOrder = [];
          }
          return {
            ...m,
            tournamentId,
            groupId: groupId || undefined,
            team1Id,
            team2Id,
            dayLabel: cleanDayLabel,
            matchLabel: cleanMatchName,
            stageBadge: resolvedStageBadge,
            dateLabel: matchDate,
            startsAt: matchTime,
            venue: venue.trim() || m.venue,
            oversPerInnings: oversNum,
            ballType,
            tossWinnerId: winnerId,
            tossDecision: finalDecision,
            tossCompleted: true,
            resultText: m.status === 'not_started' ? tossResultSummary : m.resultText,
            innings: nextInnings,
          };
        }),
      }));

      if (editingId) {
        setModalOpen(false);
        onToast(`Match "${cleanMatchName}" updated.`);
      } else if (openAfterSave) {
        setModalOpen(false);
        setCreateStep(1);
        setDraftCreatedMatchId(null);
        setTossSavedNotice(null);
        onOpenScoring(targetUpdateId);
      } else {
        setTossSavedNotice(`Toss updated: ${tossResultSummary}. Press NEXT to proceed!`);
        onToast(`Toss updated: ${tossResultSummary}`);
      }
      return targetUpdateId;
    }

    // Generate unique Match ID and initialize innings according to Toss Won & Decision
    const uniqueMatchId = `M-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const newMatch: CricketMatch = {
      id: uniqueMatchId,
      tournamentId,
      groupId: groupId || undefined,
      stageBadge: resolvedStageBadge,
      dayLabel: cleanDayLabel,
      matchLabel: cleanMatchName,
      team1Id,
      team2Id,
      dateLabel: matchDate,
      startsAt: matchTime,
      endsAt: '',
      venue: venue.trim() || selectedTour?.location || 'Main Ground',
      ballType,
      tossWinnerId: winnerId,
      tossDecision: finalDecision,
      tossCompleted: true,
      oversPerInnings: oversNum,
      status: 'not_started',
      resultText: tossResultSummary,
      currentInningsIndex: 0,
      innings: [
        {
          battingTeamId: batFirstId,
          bowlingTeamId: bowlFirstId,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          maxOvers: oversNum,
          target: null,
          extras: { wd: 0, nb: 0, lb: 0, bye: 0, penalty: 0 },
          strikerId: '',
          nonStrikerId: '',
          bowlerId: '',
          battingOrder: [],
          balls: [],
          fallOfWickets: [],
          completed: false,
        },
        {
          battingTeamId: bowlFirstId,
          bowlingTeamId: batFirstId,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          maxOvers: oversNum,
          target: null,
          extras: { wd: 0, nb: 0, lb: 0, bye: 0, penalty: 0 },
          strikerId: '',
          nonStrikerId: '',
          bowlerId: '',
          battingOrder: [],
          balls: [],
          fallOfWickets: [],
          completed: false,
        },
      ],
      playingXI1: t1?.players.slice(0, 11).map((p) => p.id) || [],
      playingXI2: t2?.players.slice(0, 11).map((p) => p.id) || [],
      playerOfMatchId: '',
      undoStack: [],
      createdAt: Date.now(),
    };

    updateState((prev) => ({
      ...prev,
      teams: applyTeamColorUpdates(prev.teams),
      activeTournamentId: tournamentId,
      activeMatchId: uniqueMatchId,
      matches: [newMatch, ...prev.matches],
    }));

    setDraftCreatedMatchId(uniqueMatchId);

    if (openAfterSave) {
      setModalOpen(false);
      setCreateStep(1);
      setDraftCreatedMatchId(null);
      setTossSavedNotice(null);
      onToast(`Match ${cleanMatchName} created! ${tossResultSummary}.`);
      onOpenScoring(uniqueMatchId);
    } else {
      setTossSavedNotice(`Match & Toss saved (${tossResultSummary}). Press NEXT to proceed!`);
      onToast(`Match ${cleanMatchName} & Toss saved!`);
    }
    return uniqueMatchId;
  };

  const handleSaveMatch = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingId && createStep === 1) {
      handleProceedToToss();
      return;
    }

    commitCreateOrUpdateMatch(true);
  };

  const handleTossCreateClick = () => {
    commitCreateOrUpdateMatch(false);
  };

  const handleTossNextClick = () => {
    if (draftCreatedMatchId) {
      // Save any last-second toss change before proceeding
      commitCreateOrUpdateMatch(true);
      return;
    }
    commitCreateOrUpdateMatch(true);
  };

  const handleDeleteMatch = (id: string) => {
    updateState((prev) => {
      const nextMatches = prev.matches.filter((m) => m.id !== id);
      return {
        ...prev,
        activeMatchId: prev.activeMatchId === id ? nextMatches[0]?.id || '' : prev.activeMatchId,
        matches: nextMatches,
      };
    });
    setDeleteConfirmId(null);
    onToast('Match deleted.');
  };

  const teamMap = new Map(state.teams.map((t) => [t.id, t]));
  const tourMap = new Map(state.tournaments.map((t) => [t.id, t]));

  const filteredMatches = state.matches.filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const t1 = teamMap.get(m.team1Id)?.name.toLowerCase() || '';
    const t2 = teamMap.get(m.team2Id)?.name.toLowerCase() || '';
    const tr = tourMap.get(m.tournamentId)?.name.toLowerCase() || '';
    return (
      t1.includes(q) ||
      t2.includes(q) ||
      tr.includes(q) ||
      m.matchLabel.toLowerCase().includes(q)
    );
  });

  // Cleanly keep matchName synced with Match No for display
  const effectiveMatchLabel = `MATCH ${Math.max(1, Number(matchNo) || state.matches.length + 1)}`;
  void matchName;
  void effectiveMatchLabel;

  return (
    <div className="space-y-4">
      {/* Search + CREATE MATCH Toolbar */}
      <div className="rounded-xl bg-white border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 shadow-xs">
        <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search match by tournament, team name, or match name..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#FF8C00] focus:bg-white focus:outline-none text-sm"
          />
        </div>

        <button
          type="button"
          onClick={openCreateMatch}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>CREATE MATCH</span>
        </button>
      </div>

      {/* Clean Blank Match List or Table */}
      {filteredMatches.length === 0 ? (
        <div className="rounded-xl bg-white border border-slate-200 p-12 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#FFF3E0] border border-[#FF8C00]/30 flex items-center justify-center">
            <Radio className="w-6 h-6 text-[#FF8C00]" />
          </div>
          <h2 className="font-display font-bold text-base text-slate-900">
            No Matches Created Yet
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Create a match between two teams in your tournament. Select teams, set Toss Won &amp; Decision, and the Scoring Dashboard opens automatically.
          </p>
          <button
            type="button"
            onClick={openCreateMatch}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
          >
            <Plus className="w-4 h-4" />
            <span>CREATE MATCH</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Mobile Card List (fits phone screens cleanly with zero horizontal scroll) */}
          <div className="md:hidden space-y-3">
            {filteredMatches.map((m) => {
              const t1 = teamMap.get(m.team1Id);
              const t2 = teamMap.get(m.team2Id);
              const tour = tourMap.get(m.tournamentId);
              const inn1 = m.innings[0];
              const inn2 = m.innings[1];
              const isTourExpired = isTournamentExpired(tour);
              const isLocked = isMatchLockedByNewerMatch(m, state.matches);
              const isBlocked = isTourExpired || isLocked;
              const lockMsg = isTourExpired
                ? TOURNAMENT_EXPIRED_MESSAGE
                : MATCH_LOCKED_MESSAGE;
              return (
                <div
                  key={`mobile-${m.id}`}
                  className={`rounded-xl bg-white border p-3.5 space-y-3 shadow-xs ${
                    isTourExpired
                      ? 'border-red-200/80 bg-slate-50/90 opacity-90'
                      : isLocked
                        ? 'border-slate-200 bg-slate-50/90 opacity-90'
                        : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-display font-bold text-sm text-slate-900">
                          {m.matchLabel} · {m.stageBadge}
                        </p>
                        {isTourExpired ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold uppercase tracking-wide">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Expired
                          </span>
                        ) : (
                          isLocked && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wide">
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              Locked
                            </span>
                          )
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {tour?.name || 'Tournament'} · {m.dateLabel} {m.startsAt}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded shrink-0 ${
                        isTourExpired
                          ? 'bg-red-100 text-red-700'
                          : m.status === 'live'
                            ? 'bg-emerald-50 text-emerald-700'
                            : m.status === 'completed'
                              ? 'bg-[#FFF3E0] text-[#E87500]'
                              : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isTourExpired ? 'Expired' : formatStatusLabel(m.status)}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <p className="font-display font-bold text-sm text-slate-900">
                      {t1?.name || 'Team A'} <span className="text-slate-400">vs</span>{' '}
                      {t2?.name || 'Team B'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {m.oversPerInnings} Overs · {m.ballType} · {m.venue || 'Ground'}
                    </p>
                    {m.tossCompleted && m.tossWinnerId && (
                      <p className="text-[11px] font-semibold text-[#E87500]">
                        Toss: {teamMap.get(m.tossWinnerId)?.shortName || 'Team'} won &amp; chose {m.tossDecision}
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-800">
                    <span>
                      1st: <strong>{inn1.runs}/{inn1.wickets}</strong> ({formatOvers(inn1.legalBalls)})
                    </span>
                    {(m.currentInningsIndex === 1 || inn2.balls.length > 0) && (
                      <span>
                        2nd: <strong>{inn2.runs}/{inn2.wickets}</strong> ({formatOvers(inn2.legalBalls)})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {isBlocked ? (
                      <button
                        type="button"
                        onClick={() => onToast(lockMsg)}
                        title={lockMsg}
                        className={`flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-bold cursor-not-allowed ${
                          isTourExpired
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        {isTourExpired ? 'EXPIRED' : 'LOCKED'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenScoring(m.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg wo-btn-primary text-xs font-bold"
                      >
                        <Play className="w-3.5 h-3.5" />
                        OPEN SCORING
                      </button>
                    )}
                    {onOpenSummary && (
                      <button
                        type="button"
                        onClick={() => onOpenSummary(m.id)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg wo-btn-soft text-xs font-bold whitespace-nowrap"
                      >
                        <Trophy className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                        SUMMARY
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditMatch(m)}
                      className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-bold ${
                        isBlocked
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'wo-btn-soft'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      EDIT
                    </button>
                    {deleteConfirmId !== m.id ? (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(m.id)}
                        className="p-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600"
                        aria-label={`Delete ${m.matchLabel}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteMatch(m.id)}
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

          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Match &amp; Tournament</th>
                    <th className="px-4 py-3">Team A vs Team B</th>
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMatches.map((m) => {
                    const t1 = teamMap.get(m.team1Id);
                    const t2 = teamMap.get(m.team2Id);
                    const tour = tourMap.get(m.tournamentId);
                    const inn1 = m.innings[0];
                    const inn2 = m.innings[1];
                    const isTourExpired = isTournamentExpired(tour);
                    const isLocked = isMatchLockedByNewerMatch(m, state.matches);
                    const isBlocked = isTourExpired || isLocked;
                    const lockMsg = isTourExpired
                      ? TOURNAMENT_EXPIRED_MESSAGE
                      : MATCH_LOCKED_MESSAGE;
                    return (
                      <tr
                        key={m.id}
                        className={
                          isBlocked
                            ? 'bg-slate-50/80 opacity-85 transition-colors'
                            : 'hover:bg-slate-50/70 transition-colors'
                        }
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-semibold text-slate-900">
                              {m.matchLabel} · {m.stageBadge}
                            </p>
                            {isTourExpired ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold uppercase tracking-wide">
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                Expired
                              </span>
                            ) : (
                              isLocked && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wide">
                                  <Lock className="w-3 h-3" aria-hidden="true" />
                                  Locked
                                </span>
                              )
                            )}
                          </div>
                          <p className="text-xs text-slate-500">{tour?.name || 'Tournament'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-800">
                            {t1?.name || 'Team A'} <span className="text-slate-400">vs</span>{' '}
                            {t2?.name || 'Team B'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {m.oversPerInnings} Overs · {m.ballType} · {m.venue || 'Ground'}
                          </p>
                          {m.tossCompleted && m.tossWinnerId && (
                            <p className="text-[11px] font-semibold text-[#E87500] mt-0.5">
                              Toss: {teamMap.get(m.tossWinnerId)?.shortName || 'Team'} won &amp; chose {m.tossDecision}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                          <div>{m.dateLabel}</div>
                          <div className="text-slate-400">{m.startsAt}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={`font-semibold ${
                              isTourExpired
                                ? 'text-red-600'
                                : m.status === 'live'
                                  ? 'text-emerald-700'
                                  : m.status === 'completed'
                                    ? 'text-[#E87500]'
                                    : 'text-slate-600'
                            }`}
                          >
                            {isTourExpired ? 'Expired' : formatStatusLabel(m.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-800">
                          <div>
                            1st: {inn1.runs}/{inn1.wickets} ({formatOvers(inn1.legalBalls)})
                          </div>
                          {(m.currentInningsIndex === 1 || inn2.balls.length > 0) && (
                            <div>
                              2nd: {inn2.runs}/{inn2.wickets} ({formatOvers(inn2.legalBalls)})
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {isBlocked ? (
                              <button
                                type="button"
                                onClick={() => onToast(lockMsg)}
                                title={lockMsg}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap cursor-not-allowed ${
                                  isTourExpired
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-slate-200 text-slate-500'
                                }`}
                              >
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                {isTourExpired ? 'EXPIRED' : 'LOCKED'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onOpenScoring(m.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md wo-btn-primary text-xs font-bold whitespace-nowrap"
                              >
                                <Play className="w-3.5 h-3.5" />
                                OPEN SCORING
                              </button>
                            )}
                            {onOpenSummary && (
                              <button
                                type="button"
                                onClick={() => onOpenSummary(m.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md wo-btn-soft text-xs font-bold whitespace-nowrap"
                              >
                                <Trophy className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                                SUMMARY
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditMatch(m)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-bold ${
                                isBlocked
                                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                  : 'wo-btn-soft'
                              }`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              EDIT
                            </button>
                            {deleteConfirmId !== m.id ? (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(m.id)}
                                className="p-1.5 rounded-md bg-red-50 hover:bg-red-100 text-red-600"
                                aria-label={`Delete ${m.matchLabel}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMatch(m.id)}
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

      {/* CREATE / EDIT MATCH MODAL (Step 1) + TOSS MODAL (Step 2) — Orange & White */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          {!editingId && createStep === 2 ? (
            /* ================= STEP 2: TOSS MODAL (Orange & White) ================= */
            <div className="w-full max-w-md rounded-md bg-white border border-orange-200 overflow-hidden shadow-2xl my-auto">
              {/* Centered Orange Header */}
              <div className="relative px-5 py-3.5 wo-header text-white flex items-center justify-center">
                <h3 className="font-display font-bold text-lg sm:text-xl text-white tracking-wide">
                  Toss
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setCreateStep(1);
                  }}
                  aria-label="Back to Create Match"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-white/95 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-6 py-5 space-y-5 bg-white">
                {formError && (
                  <div
                    role="alert"
                    className="rounded-md bg-red-50 border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700"
                  >
                    {formError}
                  </div>
                )}

                {tossSavedNotice && (
                  <div className="rounded-md bg-[#FFF3E0] border border-[#FF8C00]/40 px-3.5 py-2 text-xs font-semibold text-[#C2410C]">
                    {tossSavedNotice}
                  </div>
                )}

                {/* Toss Won By Radio List */}
                <div className="space-y-3">
                  <p className="font-display font-semibold text-base text-slate-900">
                    Toss Won By
                  </p>
                  <div className="space-y-2.5 pl-0.5">
                    {[selectedTeam1, selectedTeam2].filter(Boolean).map((tm) => {
                      if (!tm) return null;
                      const isWinner = tossWinnerId === tm.id;
                      return (
                        <label
                          key={tm.id}
                          className="flex items-center gap-3 cursor-pointer select-none py-0.5"
                        >
                          <input
                            type="radio"
                            name="toss-won-by"
                            checked={isWinner}
                            onChange={() => {
                              setTossWinnerId(tm.id);
                              setFormError(null);
                            }}
                            className="sr-only"
                          />
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              isWinner
                                ? 'border-[#FF8C00]'
                                : 'border-slate-500'
                            }`}
                          >
                            {isWinner && (
                              <span className="w-2.5 h-2.5 rounded-full bg-[#FF8C00]" />
                            )}
                          </span>
                          <span className="text-sm sm:text-base font-medium text-slate-800">
                            {tm.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* and Elected to? Radio List */}
                <div className="space-y-3">
                  <p className="font-display font-semibold text-base text-slate-900">
                    and Elected to?
                  </p>
                  <div className="space-y-2.5 pl-0.5">
                    {(
                      [
                        { value: 'Bat', label: 'bat' },
                        { value: 'Bowl', label: 'bowl' },
                      ] as const
                    ).map((opt) => {
                      const isSelected = tossDecision === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className="flex items-center gap-3 cursor-pointer select-none py-0.5"
                        >
                          <input
                            type="radio"
                            name="toss-elected-to"
                            checked={isSelected}
                            onChange={() => {
                              setTossDecision(opt.value);
                              setFormError(null);
                            }}
                            className="sr-only"
                          />
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-[#FF8C00]'
                                : 'border-slate-500'
                            }`}
                          >
                            {isSelected && (
                              <span className="w-2.5 h-2.5 rounded-full bg-[#FF8C00]" />
                            )}
                          </span>
                          <span className="text-sm sm:text-base font-medium text-slate-800">
                            {opt.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* CREATE + NEXT Buttons */}
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleTossCreateClick}
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-[4px] wo-btn-primary text-white font-display font-semibold text-sm uppercase tracking-wider shadow-md"
                  >
                    <span>CREATE</span>
                    <SendHorizontal className="w-4 h-4 fill-current" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={handleTossNextClick}
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-[4px] bg-white hover:bg-[#FFF3E0] text-[#EA580C] border-2 border-[#FF8C00] font-display font-bold text-sm uppercase tracking-wider shadow-sm transition-colors"
                  >
                    <span>NEXT</span>
                    <SendHorizontal className="w-4 h-4 fill-current" aria-hidden="true" />
                  </button>
                </div>

                {/* Helper Note */}
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed pt-0.5">
                  <strong className="font-bold text-slate-900">NOTE:</strong> Press CREATE to
                  add/change toss, then press NEXT to proceed!
                </p>
              </div>
            </div>
          ) : (
            /* ================= STEP 1 (OR EDIT MODE): CREATE MATCH MODAL (Orange & White) ================= */
            <form
              onSubmit={handleSaveMatch}
              className="w-full max-w-md rounded-md bg-white border border-orange-200 overflow-visible shadow-2xl my-auto"
            >
              {/* Centered Orange Header */}
              <div className="relative px-5 py-3.5 wo-header text-white rounded-t-md flex items-center justify-center">
                <h3 className="font-display font-bold text-lg sm:text-xl text-white tracking-wide">
                  {editingId ? 'Edit Match' : 'Create Match'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-white/95 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-5 sm:px-6 pt-5 pb-7 space-y-5 bg-white rounded-b-md">
                {formError && (
                  <div
                    role="alert"
                    className="rounded-md bg-red-50 border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700"
                  >
                    {formError}
                  </div>
                )}

                {state.tournaments.length === 0 ? (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-xs text-amber-800">
                    No tournaments created yet. Please create a Tournament and at least 2 Teams first.
                  </div>
                ) : (
                  <>
                    {/* Optional Tournament Switcher if multiple active tournaments exist */}
                    {(activeTournaments.length > 1 || editingId) && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">
                          Tournament
                        </label>
                        <select
                          required
                          value={tournamentId}
                          onChange={(e) => handleTournamentChange(e.target.value)}
                          className="w-full pb-2 pt-1 border-b border-slate-400 focus:border-[#FF8C00] focus:outline-none bg-transparent text-sm text-slate-900"
                        >
                          <option value="">Choose Tournament</option>
                          {state.tournaments.map((t) => {
                            const expired = isTournamentExpired(t);
                            return (
                              <option key={t.id} value={t.id} disabled={expired}>
                                {t.name}
                                {expired ? ' (Expired)' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    {/* Row 1: Day No | Match No */}
                    <div className="grid grid-cols-2 gap-5">
                      <div>
                        <label
                          htmlFor="create-match-day-no"
                          className="block text-[11px] font-medium text-slate-400 mb-1"
                        >
                          Day No
                        </label>
                        <input
                          id="create-match-day-no"
                          type="number"
                          min={1}
                          value={dayNo}
                          onChange={(e) => setDayNo(e.target.value)}
                          className="w-full pb-2 pt-1 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] focus:outline-none bg-transparent text-base text-slate-900 tabular-nums"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="create-match-no"
                          className="block text-[11px] font-medium text-slate-400 mb-1"
                        >
                          Match No
                        </label>
                        <input
                          id="create-match-no"
                          type="number"
                          min={1}
                          value={matchNo}
                          onChange={(e) => {
                            setMatchNo(e.target.value);
                            setMatchName(`MATCH ${e.target.value || '1'}`);
                          }}
                          className="w-full pb-2 pt-1 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] focus:outline-none bg-transparent text-base text-slate-900 tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Row 2: Match Select(General,Quater,Semi-Final,Final) */}
                    <div>
                      <label
                        htmlFor="create-match-stage"
                        className="block text-[11px] font-medium text-slate-400 mb-1"
                      >
                        Match Select(General,Quater,Semi-Final,Final)
                      </label>
                      <select
                        id="create-match-stage"
                        value={stageBadge}
                        onChange={(e) => setStageBadge(e.target.value as MatchStageBadge | '')}
                        className="w-full pb-2 pt-1 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] focus:outline-none bg-transparent text-base text-slate-900"
                      >
                        <option value="">Choose your option</option>
                        {STAGE_SELECT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Row 3: Overs */}
                    <div className="pt-1">
                      <input
                        id="create-match-overs"
                        type="number"
                        min={1}
                        max={50}
                        required
                        value={totalOvers}
                        onChange={(e) => setTotalOvers(e.target.value)}
                        placeholder="Overs"
                        aria-label="Overs"
                        className="w-full pb-2 pt-1 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] focus:outline-none bg-transparent text-base text-slate-900 placeholder:text-slate-400 tabular-nums"
                      />
                    </div>

                    {/* Row 4: Select Team I | Team Color */}
                    <div className="grid grid-cols-[1.35fr_1fr] gap-4 items-end pt-1">
                      <div>
                        <select
                          aria-label="Select Team I"
                          required
                          value={team1Id}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setTeam1Id(nextId);
                            const tmObj = tourTeams.find((t) => t.id === nextId);
                            setTeam1Color(matchColorOptionByHex(tmObj?.customColor));
                            setTossWinnerId('');
                          }}
                          className="w-full px-3 py-2.5 rounded-[5px] border border-slate-300 focus:border-[#FF8C00] focus:outline-none bg-white text-sm text-slate-800"
                        >
                          <option value="">Select Team I</option>
                          {tourTeams.map((tm) => (
                            <option key={tm.id} value={tm.id} disabled={tm.id === team2Id}>
                              {tm.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <TeamColorDropdown
                        value={team1Color}
                        onChange={setTeam1Color}
                        ariaLabel="Team I Color"
                      />
                    </div>

                    {/* Row 5: Select Team II | Team Color */}
                    <div className="grid grid-cols-[1.35fr_1fr] gap-4 items-end">
                      <div>
                        <select
                          aria-label="Select Team II"
                          required
                          value={team2Id}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setTeam2Id(nextId);
                            const tmObj = tourTeams.find((t) => t.id === nextId);
                            setTeam2Color(matchColorOptionByHex(tmObj?.customColor));
                            setTossWinnerId('');
                          }}
                          className="w-full px-3 py-2.5 rounded-[5px] border border-slate-300 focus:border-[#FF8C00] focus:outline-none bg-white text-sm text-slate-800"
                        >
                          <option value="">Select Team II</option>
                          {tourTeams.map((tm) => (
                            <option key={tm.id} value={tm.id} disabled={tm.id === team1Id}>
                              {tm.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <TeamColorDropdown
                        value={team2Color}
                        onChange={setTeam2Color}
                        ariaLabel="Team II Color"
                      />
                    </div>

                    {tourTeams.length < 2 && (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                        This tournament needs at least 2 teams. Go to TEAM and create teams assigned to this tournament.
                      </div>
                    )}

                    {/* Inline Toss editor when editing an existing match */}
                    {editingId && selectedTeam1 && selectedTeam2 && (
                      <div className="rounded-lg bg-[#FFF3E0]/70 border border-[#FF8C00]/35 p-3 space-y-2.5">
                        <p className="text-xs font-bold text-[#E87500] uppercase tracking-wider flex items-center gap-1.5">
                          <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                          Toss Won &amp; Decision
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {[selectedTeam1, selectedTeam2].map((tm) => (
                            <button
                              key={tm.id}
                              type="button"
                              onClick={() => setTossWinnerId(tm.id)}
                              className={`px-2.5 py-2 rounded-md text-xs font-bold border transition-colors truncate ${
                                tossWinnerId === tm.id
                                  ? 'wo-btn-active text-white'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-[#FFF3E0]'
                              }`}
                            >
                              {tm.name}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {(['Bat', 'Bowl'] as const).map((dec) => (
                            <button
                              key={dec}
                              type="button"
                              onClick={() => setTossDecision(dec)}
                              className={`py-1.5 rounded-md text-xs font-bold border transition-colors ${
                                tossDecision === dec
                                  ? 'wo-btn-active text-white'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-[#FFF3E0]'
                              }`}
                            >
                              Elected to {dec}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Centered NEXT / SAVE Button */}
                    <div className="pt-3 flex justify-center">
                      <button
                        type="submit"
                        disabled={tourTeams.length < 2}
                        className="inline-flex items-center justify-center gap-2.5 px-8 py-2.5 rounded-[4px] wo-btn-primary disabled:opacity-50 text-white font-display font-semibold text-sm uppercase tracking-wider shadow-md"
                      >
                        <span>{editingId ? 'SAVE' : 'NEXT'}</span>
                        <SendHorizontal className="w-4 h-4 fill-current" aria-hidden="true" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
