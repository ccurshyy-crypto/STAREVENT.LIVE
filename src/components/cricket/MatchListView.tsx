import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Eye,
  Lock,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  SendHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeFinalMatchResultText,
  deriveMatchEndTime,
  expandDateRange,
  formatTournamentCountdown,
  getActiveTournament,
  getTodayLocalDateStr,
  getTournamentDatesList,
  getTournamentExpiresAtMs,
  isMatchEffectivelyCompleted,
  isMatchTournamentExpired,
  isTournamentExpired,
  reconcileMatchCompletion,
  TOURNAMENT_EXPIRED_MESSAGE,
} from '../../data/cricketSampleData';
import {
  BallType,
  CricketMatch,
  CricketSuiteState,
  MatchStageBadge,
  TeamColorTag,
} from '../../types/cricketSuite';
import type { CloudSaveResult } from '../../hooks/useCricketSuiteStore';
import { toSafeErrorMessage, toSafeIsoDateString, toSafeText } from '../../lib/safeRender';
import { clampTournamentDays } from '../../lib/tournamentQuota';
import {
  TournamentPaymentModal,
  type VerifiedTournamentPaymentResult,
} from './TournamentPaymentModal';
import { MatchListTournamentCountdown } from './TournamentCountdownBadge';

interface MatchListViewProps {
  state: CricketSuiteState;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onOpenScoring: (matchId: string) => void;
  onOpenSummary?: (matchId: string) => void;
  onToast: (msg: string) => void;
  onFlushCloudSave?: () => Promise<CloudSaveResult>;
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
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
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
          className="absolute right-0 top-full mt-1 z-50 w-full min-w-[148px] max-h-56 overflow-y-auto overflow-x-hidden rounded-md bg-white border border-slate-200 shadow-xl py-1"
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

interface InlineSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

function InlineSelectDropdown({
  id,
  value,
  onChange,
  placeholder,
  options,
  ariaLabel,
  variant = 'box',
}: {
  id?: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  options: InlineSelectOption[];
  ariaLabel: string;
  variant?: 'box' | 'underline';
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === value);
  const displayLabel = selectedOption ? selectedOption.label : placeholder;

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={
          variant === 'box'
            ? `w-full px-3 py-2.5 rounded-[5px] border bg-white text-sm text-slate-800 flex items-center justify-between gap-2 text-left transition-colors ${
                open
                  ? 'border-[#FF8C00] ring-1 ring-[#FF8C00]/30'
                  : 'border-slate-300 focus:border-[#FF8C00] focus:outline-none'
              }`
            : `w-full pb-2 pt-1 border-b bg-transparent text-base text-slate-900 flex items-center justify-between gap-2 text-left transition-colors ${
                open
                  ? 'border-b-2 border-[#FF8C00]'
                  : 'border-slate-400 focus:border-b-2 focus:border-[#FF8C00] focus:outline-none'
              }`
        }
      >
        <span className="truncate">{displayLabel}</span>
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
          aria-label={ariaLabel}
          className="absolute left-0 top-full z-50 w-full max-h-56 overflow-y-auto overflow-x-hidden rounded-[2px] bg-white border border-slate-400 shadow-lg"
        >
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
            className={`w-full px-3 py-2 text-left text-sm transition-colors ${
              value === ''
                ? 'bg-[#1A73E8] text-white font-medium'
                : 'text-slate-700 hover:bg-[#1A73E8] hover:text-white'
            }`}
          >
            <span className="block truncate">{placeholder}</span>
          </button>

          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                disabled={opt.disabled}
                aria-selected={isSelected}
                onClick={() => {
                  if (opt.disabled) return;
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-sm transition-colors ${
                  opt.disabled
                    ? 'text-slate-400 bg-slate-50 cursor-not-allowed'
                    : isSelected
                      ? 'bg-[#1A73E8] text-white font-medium'
                      : 'text-slate-900 hover:bg-[#1A73E8] hover:text-white'
                }`}
              >
                <span className="block truncate">{opt.label}</span>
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

function getCurrentTime12h(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function formatMatchCardDate(dateStr: unknown): string {
  const safeStr = toSafeIsoDateString(dateStr, '') || toSafeText(dateStr, '');
  if (!safeStr.trim()) return '---';
  const clean = safeStr.trim();
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let parsed: Date | null = null;
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    parsed = new Date(Number(y), Number(m) - 1, Number(d));
  } else {
    const tryDate = new Date(clean);
    if (!Number.isNaN(tryDate.getTime())) {
      parsed = tryDate;
    }
  }
  if (!parsed || Number.isNaN(parsed.getTime())) {
    return clean;
  }
  const weekday = parsed.toLocaleDateString('en-US', { weekday: 'short' });
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = parsed.toLocaleDateString('en-US', { month: 'long' });
  return `${weekday}, ${day} ${month}`;
}

function formatMatchCardTime(timeStr: unknown): string {
  const safeStr = toSafeText(timeStr, '').trim();
  if (!safeStr) return '---';
  const clean = safeStr;
  if (/am|pm/i.test(clean)) return clean;
  const hhmm = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!hhmm) return clean;
  let h = Number(hhmm[1]);
  const mins = hhmm[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mins} ${suffix}`;
}

export function MatchListView({
  state,
  updateState,
  onOpenScoring,
  onOpenSummary,
  onToast,
  onFlushCloudSave,
}: MatchListViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [dateAlertBanner, setDateAlertBanner] = useState<string | null>(null);
  const dateAlertTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (dateAlertTimerRef.current) {
        window.clearTimeout(dateAlertTimerRef.current);
      }
    };
  }, []);

  const showDateMismatchBanner = (msg: string) => {
    setDateAlertBanner(msg);
    onToast(msg);
    if (dateAlertTimerRef.current) {
      window.clearTimeout(dateAlertTimerRef.current);
    }
    dateAlertTimerRef.current = window.setTimeout(() => {
      setDateAlertBanner(null);
    }, 3600);
  };

  const activeTourForBanner = getActiveTournament(
    state.tournaments,
    state.activeTournamentId
  );
  const activeTourId = activeTourForBanner?.id || '';

  // Match Form Fields
  const [tournamentId, setTournamentId] = useState(activeTourId);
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
  const [matchTime, setMatchTime] = useState(() => getCurrentTime12h());
  const [venue, setVenue] = useState('');
  const [totalOvers, setTotalOvers] = useState('6');
  const [ballType, setBallType] = useState<BallType>('Tennis');

  useEffect(() => {
    if (!editingId && activeTourId) {
      setTournamentId(activeTourId);
    }
  }, [activeTourId, editingId]);

  // Step 2: Toss Won & Decision Fields
  const [tossWinnerId, setTossWinnerId] = useState('');
  const [tossDecision, setTossDecision] = useState<'Bat' | 'Bowl' | ''>('');
  const [draftCreatedMatchId, setDraftCreatedMatchId] = useState<string | null>(null);
  const [tossSavedNotice, setTossSavedNotice] = useState<string | null>(null);

  const [renewTargetTournamentId, setRenewTargetTournamentId] = useState<string | null>(null);

  const isActiveTourExpired = isTournamentExpired(activeTourForBanner);
  const renewTargetTournament = renewTargetTournamentId
    ? state.tournaments.find((t) => t.id === renewTargetTournamentId) ?? null
    : null;

  const selectedTour =
    activeTourForBanner && tournamentId === activeTourForBanner.id
      ? activeTourForBanner
      : activeTourForBanner;
  const activeTournaments = useMemo(
    () => (activeTourForBanner ? [activeTourForBanner] : []),
    [activeTourForBanner]
  );
  const tourTeams = useMemo(
    () => state.teams.filter((tm) => tm.tournamentId === (tournamentId || activeTourId)),
    [state.teams, tournamentId, activeTourId]
  );

  const selectedTeam1 =
    tourTeams.find((t) => t.id === team1Id) ?? state.teams.find((t) => t.id === team1Id);
  const selectedTeam2 =
    tourTeams.find((t) => t.id === team2Id) ?? state.teams.find((t) => t.id === team2Id);

  const openCreateMatch = () => {
    const activeTour = activeTourForBanner;

    if (!activeTour) {
      showDateMismatchBanner('Please create a new tournament first.');
      return;
    }

    const defaultTour = activeTour;
    const tid = defaultTour.id;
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
    setMatchTime(getCurrentTime12h());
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
    if (isMatchEffectivelyCompleted(m)) {
      onToast('Completed match is locked (view-only).');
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
    if (!stageBadge) {
      setFormError(
        'Please select a match option (General, Quater, Semi-Final, Final, or League).'
      );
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
          if (isMatchEffectivelyCompleted(m)) return m;
          const canUpdateInningsOrder =
            (!Array.isArray(m.innings?.[0]?.balls) || m.innings[0].balls.length === 0) &&
            (!Array.isArray(m.innings?.[1]?.balls) || m.innings[1].balls.length === 0);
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
        if (onFlushCloudSave) {
          void onFlushCloudSave().then((res) => {
            onToast(
              res.ok
                ? `Match "${cleanMatchName}" updated & saved to cloud.`
                : `Match updated locally — Sync error: ${res.error || 'Cloud save failed.'}`
            );
          });
        } else {
          onToast(`Match "${cleanMatchName}" updated.`);
        }
      } else if (openAfterSave) {
        setModalOpen(false);
        setCreateStep(1);
        setDraftCreatedMatchId(null);
        setTossSavedNotice(null);
        if (onFlushCloudSave) {
          void onFlushCloudSave().then((res) => {
            if (!res.ok) {
              onToast(`Sync error: ${res.error || 'Could not save match to cloud.'}`);
            }
          });
        }
        onOpenScoring(targetUpdateId);
      } else {
        setTossSavedNotice(`Toss updated: ${tossResultSummary}. Press NEXT to proceed!`);
        if (onFlushCloudSave) {
          void onFlushCloudSave().then((res) => {
            onToast(
              res.ok
                ? `Toss updated & saved to cloud: ${tossResultSummary}`
                : `Sync error: ${res.error || 'Cloud save failed.'}`
            );
          });
        } else {
          onToast(`Toss updated: ${tossResultSummary}`);
        }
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
      playingXI1: Array.isArray(t1?.players) ? t1.players.slice(0, 11).map((p) => p.id) : [],
      playingXI2: Array.isArray(t2?.players) ? t2.players.slice(0, 11).map((p) => p.id) : [],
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

    const notifyMatchCloudResult = (baseSuccessMsg: string) => {
      if (!onFlushCloudSave) {
        onToast(baseSuccessMsg);
        return;
      }
      void onFlushCloudSave().then((res) => {
        if (res.ok) {
          onToast(
            res.error
              ? `${baseSuccessMsg} (Live cloud synced; Firebase note: ${toSafeErrorMessage(res.error, '')})`
              : `${baseSuccessMsg} Saved to cloud.`
          );
        } else {
          onToast(
            `Sync error: ${toSafeErrorMessage(res.error, 'Could not save match to cloud.')}`
          );
        }
      });
    };

    if (openAfterSave) {
      setModalOpen(false);
      setCreateStep(1);
      setDraftCreatedMatchId(null);
      setTossSavedNotice(null);
      notifyMatchCloudResult(`Match ${cleanMatchName} created! ${tossResultSummary}.`);
      onOpenScoring(uniqueMatchId);
    } else {
      setTossSavedNotice(`Match & Toss saved (${tossResultSummary}). Press NEXT to proceed!`);
      notifyMatchCloudResult(`Match ${cleanMatchName} & Toss saved!`);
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
    if (!draftCreatedMatchId) {
      setFormError('Please press CREATE button first to save the toss, then press NEXT.');
      return;
    }
    // Save any last-second toss change before proceeding
    commitCreateOrUpdateMatch(true);
  };

  const handleDeleteMatch = (id: string) => {
    try {
      if (typeof window !== 'undefined' && state.uid) {
        const key = `starevent_summary_match_v1:${state.uid}`;
        if (window.localStorage.getItem(key) === id) {
          window.localStorage.removeItem(key);
        }
      }
    } catch {
      // ignore storage errors
    }
    updateState((prev) => {
      const nextMatches = prev.matches.filter((m) => m.id !== id);
      const nextActiveMatchId =
        prev.activeMatchId === id ? nextMatches[0]?.id || '' : prev.activeMatchId;
      return {
        ...prev,
        activeMatchId: nextActiveMatchId,
        matches: nextMatches,
      };
    });
    setDeleteConfirmId(null);
    if (onFlushCloudSave) {
      void onFlushCloudSave().then((res) => {
        onToast(
          res.ok
            ? 'Match & its statistics permanently deleted.'
            : `Match deleted locally — Sync error: ${res.error || 'Cloud update failed.'}`
        );
      });
    } else {
      onToast('Match & its statistics deleted.');
    }
  };

  const teamMap = new Map(state.teams.map((t) => [t.id, t]));
  const tourMap = new Map(state.tournaments.map((t) => [t.id, t]));

  const fallbackTourId = activeTourId || state.tournaments[0]?.id || '';
  const filteredMatches = state.matches.filter((m) => {
    if (fallbackTourId && m.tournamentId && m.tournamentId !== fallbackTourId) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const t1 = teamMap.get(m.team1Id)?.name.toLowerCase() || '';
    const t2 = teamMap.get(m.team2Id)?.name.toLowerCase() || '';
    const tr = tourMap.get(m.tournamentId)?.name.toLowerCase() || '';
    return (
      t1.includes(q) ||
      t2.includes(q) ||
      tr.includes(q) ||
      m.dayLabel.toLowerCase().includes(q) ||
      m.stageBadge.toLowerCase().includes(q) ||
      m.matchLabel.toLowerCase().includes(q)
    );
  });

  // Cleanly keep matchName synced with Match No for display
  const effectiveMatchLabel = `MATCH ${Math.max(1, Number(matchNo) || state.matches.length + 1)}`;
  void matchName;
  void effectiveMatchLabel;

  return (
    <div className="w-full space-y-4 pb-20">
      {/* Top-Right Red Alert Toast (Matching Video @ 00:11) */}
      {dateAlertBanner && (
        <div
          role="alert"
          className="fixed top-16 right-4 z-50 px-4 py-2.5 rounded-md bg-[#E11D48] text-white text-xs sm:text-sm font-bold shadow-xl border border-red-300/40"
        >
          {dateAlertBanner}
        </div>
      )}

      {/* Active Tournament Expired Alert Banner with 1-Click Renewal */}
      {activeTourForBanner && isActiveTourExpired && (
        <div
          role="alert"
          className="rounded-xl bg-red-600 text-white px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm">
                &ldquo;{activeTourForBanner.name}&rdquo; Has Expired
              </p>
              <p className="text-xs text-red-100 mt-0.5">
                New match creation, editing, and live scoring are locked until validity is renewed.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRenewTargetTournamentId(activeTourForBanner.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-300 hover:bg-amber-200 text-slate-950 text-xs font-extrabold uppercase tracking-wider shadow-xs transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Renew Tournament (₹99/Day)</span>
          </button>
        </div>
      )}

      {/* Search Bar Row */}
      <div className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search match by team name, stage, or day..."
          className="w-full sm:w-auto sm:flex-1 min-w-0 sm:min-w-[200px] py-1.5 px-1 bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] focus:outline-none text-sm text-slate-800 placeholder:text-slate-400 transition-colors"
        />
        <MatchListTournamentCountdown
          tournament={activeTourForBanner}
          onSelectRenew={(tid) => setRenewTargetTournamentId(tid)}
        />
      </div>

      {/* 3-Column Compact Match Cards Grid (Matching Video Layout @ 00:00-00:14) */}
      {filteredMatches.length === 0 ? (
        <div className="rounded-lg bg-white border border-orange-200/80 p-10 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#FFF3E0] border border-[#FF8C00]/30 flex items-center justify-center">
            <Radio className="w-6 h-6 text-[#FF8C00]" aria-hidden="true" />
          </div>
          <h2 className="font-display font-bold text-base text-slate-900">
            No Matches Created Yet
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Create a match between two teams in your tournament. Select teams, set Toss Won &amp; Decision, and the Scoring Dashboard opens automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredMatches.map((m, idx) => {
            const t1 = teamMap.get(m.team1Id);
            const t2 = teamMap.get(m.team2Id);
            const tour = tourMap.get(m.tournamentId);
            const isTourExpired = isTournamentExpired(tour);
            const isBlocked = isTourExpired;
            const lockMsg = TOURNAMENT_EXPIRED_MESSAGE;

            const isCompleted = isMatchEffectivelyCompleted(m);
            const isEditLocked = isBlocked || isCompleted;
            const isLatestHighlight = idx === 0 && !isBlocked && !isCompleted;
            const resolvedEndsAt = m.endsAt || (isCompleted ? deriveMatchEndTime(m) : '');
            const finalResultText = isCompleted
              ? computeFinalMatchResultText(m, state.teams)
              : '';
            const bottomBannerText = isTourExpired
              ? 'Tournament Expired — Renew (₹99/Day)'
              : isCompleted
                ? `${finalResultText || 'Match Completed'} · View`
                : 'Match is going on';
            const isKnockoutPurple =
              isCompleted &&
              (m.stageBadge === 'FINAL' || m.stageBadge === 'SEMI FINAL');

            const handleOpenCard = () => {
              if (isTourExpired && tour) {
                setRenewTargetTournamentId(tour.id);
                onToast(TOURNAMENT_EXPIRED_MESSAGE);
                return;
              }
              if (isBlocked) {
                onToast(lockMsg);
                return;
              }
              if (isCompleted) {
                if (onOpenSummary) {
                  onOpenSummary(m.id);
                } else {
                  onToast('Match completed — locked in view-only mode.');
                }
                return;
              }
              onOpenScoring(m.id);
            };

            return (
              <div
                key={m.id}
                className={`rounded-[5px] bg-white border shadow-sm overflow-hidden transition-shadow hover:shadow-md flex flex-col justify-between ${
                  isBlocked
                    ? 'border-slate-200 opacity-95'
                    : isCompleted
                      ? 'border-emerald-300/90'
                      : 'border-orange-200/90'
                }`}
              >
                {/* Row 1: Segmented Compact Header Strip + Edit + Delete */}
                <div className="grid items-stretch min-h-[38px] grid-cols-[1fr_1fr_1fr_36px_36px]">
                  <div
                    className={`flex items-center justify-center px-1.5 text-center font-display font-bold text-[10px] sm:text-[11px] uppercase tracking-wide text-white border-r border-white/25 ${
                      isCompleted
                        ? 'bg-[#0F766E]'
                        : isLatestHighlight
                          ? 'bg-[#FF8C00]'
                          : 'bg-[#F97316]'
                    }`}
                  >
                    <span className="truncate">{m.stageBadge}</span>
                  </div>
                  <div
                    className={`flex items-center justify-center px-1.5 text-center font-display font-bold text-[10px] sm:text-[11px] uppercase tracking-wide text-white border-r border-white/25 ${
                      isCompleted
                        ? 'bg-[#0F766E]'
                        : isLatestHighlight
                          ? 'bg-[#FF8C00]'
                          : 'bg-[#F97316]'
                    }`}
                  >
                    <span className="truncate">{isCompleted ? 'COMPLETED' : m.dayLabel}</span>
                  </div>
                  <div
                    className={`flex items-center justify-center px-1.5 text-center font-display font-bold text-[10px] sm:text-[11px] uppercase tracking-wide text-white ${
                      isCompleted
                        ? 'bg-[#0F766E]'
                        : isLatestHighlight
                          ? 'bg-[#FF8C00]'
                          : 'bg-[#F97316]'
                    }`}
                  >
                    <span className="truncate">{m.matchLabel}</span>
                  </div>

                  {/* Edit Button */}
                  <button
                    type="button"
                    onClick={() => openEditMatch(m)}
                    aria-disabled={isEditLocked ? 'true' : undefined}
                    title={
                      isBlocked
                        ? lockMsg
                        : isCompleted
                          ? 'Completed match is locked (view-only)'
                          : `Edit ${m.matchLabel}`
                    }
                    aria-label={
                      isCompleted
                        ? `${m.matchLabel} is completed and locked`
                        : `Edit ${m.matchLabel}`
                    }
                    className={`flex items-center justify-center transition-colors ${
                      isEditLocked
                        ? 'bg-slate-400/75 text-white/85 cursor-not-allowed'
                        : 'bg-[#F59E0B] hover:bg-[#D97706] text-white cursor-pointer'
                    }`}
                  >
                    {isCompleted ? (
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>

                  {/* Delete Button */}
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirmId((prev) => (prev === m.id ? null : m.id))
                    }
                    title={`Delete ${m.matchLabel}`}
                    aria-label={`Delete ${m.matchLabel}`}
                    className="flex items-center justify-center bg-[#EF4444] hover:bg-[#DC2626] text-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Row 2: Crisp White Center Body (Teams | Date | Starts / Ends) */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={handleOpenCard}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenCard();
                    }
                  }}
                  className={`px-2.5 py-3 space-y-1.5 bg-white transition-colors flex-1 flex flex-col justify-center ${
                    isBlocked
                      ? 'cursor-not-allowed'
                      : 'cursor-pointer hover:bg-orange-50/40'
                  }`}
                >
                  {/* Line 1: Team I | Team II */}
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center">
                    <p className="font-bold text-xs sm:text-[13px] text-slate-900 text-center truncate px-1.5">
                      {t1?.name || 'Team 1'}
                    </p>
                    <span
                      className="w-[1px] h-4 bg-slate-500 shrink-0"
                      aria-hidden="true"
                    />
                    <p className="font-bold text-xs sm:text-[13px] text-slate-900 text-center truncate px-1.5">
                      {t2?.name || 'Team 2'}
                    </p>
                  </div>

                  {/* Line 2: Date + Completed Badge */}
                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    <p className="text-[11px] sm:text-xs font-semibold text-[#EA580C] text-center">
                      Date - {formatMatchCardDate(m.dateLabel)}
                    </p>
                    {isCompleted && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[9px] font-extrabold uppercase tracking-wider">
                        <CheckCircle2 className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>Completed · View Only</span>
                      </span>
                    )}
                  </div>

                  {/* Line 3: Starts | Ends */}
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center">
                    <p className="text-[11px] text-slate-600 text-center px-1 tabular-nums truncate">
                      Starts : {formatMatchCardTime(m.startsAt)}
                    </p>
                    <span
                      className="w-[1px] h-4 bg-slate-400 shrink-0"
                      aria-hidden="true"
                    />
                    <p className="text-[11px] text-slate-600 text-center px-1 tabular-nums truncate">
                      Ends : {resolvedEndsAt ? formatMatchCardTime(resolvedEndsAt) : '---'}
                    </p>
                  </div>
                </div>

                {/* Row 3: Full-Width Bottom Result / Status Bar */}
                {deleteConfirmId === m.id ? (
                  <div className="px-3 py-2 bg-red-50 border-t border-red-200 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-red-700 truncate">
                      Delete {m.matchLabel}? (Stats removed)
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDeleteMatch(m.id)}
                        className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold uppercase"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="px-2.5 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-[11px] font-bold uppercase"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenCard}
                    title={
                      isBlocked
                        ? lockMsg
                        : isCompleted
                          ? 'View completed match summary (read-only)'
                          : 'Open Scoring Dashboard'
                    }
                    className={`w-full py-2.5 px-3 text-center font-display font-bold text-xs sm:text-[13px] text-white flex items-center justify-center gap-1.5 transition-colors ${
                      isCompleted
                        ? isKnockoutPurple
                          ? 'bg-[#6D28D9] hover:bg-[#5B21B6] cursor-pointer'
                          : 'bg-[#0F766E] hover:bg-[#115E59] cursor-pointer'
                        : isBlocked
                          ? 'bg-[#9A3412]/80 cursor-not-allowed'
                          : 'bg-[#EA580C] hover:bg-[#C2410C] cursor-pointer'
                    }`}
                  >
                    {isBlocked && (
                      <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    {!isBlocked && isCompleted && (
                      <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{bottomBannerText}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Bottom-Right '+' FAB Button (Matching Video @ 00:00-00:14) */}
      <button
        type="button"
        onClick={openCreateMatch}
        aria-label="Create new match"
        title="Create new match"
        className="fixed bottom-6 right-6 z-40 w-13 h-13 rounded-full bg-[#FF8C00] hover:bg-[#EA580C] text-white shadow-xl hover:shadow-2xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
      >
        <Plus className="w-6 h-6 stroke-[2.6]" aria-hidden="true" />
      </button>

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
                    disabled={!draftCreatedMatchId}
                    aria-disabled={!draftCreatedMatchId}
                    title={
                      !draftCreatedMatchId
                        ? 'Press CREATE first to unlock NEXT'
                        : 'Proceed to Scoring Dashboard'
                    }
                    onClick={handleTossNextClick}
                    className="inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-[4px] bg-white hover:bg-[#FFF3E0] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-white text-[#EA580C] border-2 border-[#FF8C00] font-display font-bold text-sm uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
                  >
                    <span>NEXT</span>
                    <SendHorizontal className="w-4 h-4 fill-current" aria-hidden="true" />
                  </button>
                </div>

                {/* Live Result Preview Line (matches reference video) */}
                {(() => {
                  const winnerTeam = [selectedTeam1, selectedTeam2].find(
                    (tm) => tm && tm.id === tossWinnerId
                  );
                  if (!winnerTeam) return null;
                  const electedLabel =
                    tossDecision === 'Bowl'
                      ? 'Bowl First'
                      : tossDecision === 'Bat'
                        ? 'Bat First'
                        : '...';
                  return (
                    <div
                      className={`rounded-md px-3.5 py-2.5 text-xs sm:text-sm border ${
                        tossSavedNotice
                          ? 'bg-[#FFF3E0] border-[#FF8C00]/50 text-[#9A3412]'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <span className="font-bold text-slate-900">Result:</span>{' '}
                      Toss Won By{' '}
                      <span className="font-bold text-slate-900">{winnerTeam.name}</span>{' '}
                      and Elected to{' '}
                      <span className="font-bold text-slate-900">{electedLabel}</span>
                    </div>
                  );
                })()}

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

                {activeTournaments.length === 0 ? (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-xs text-amber-800">
                    No active tournament yet. Please create a Tournament and at least 2 Teams first.
                  </div>
                ) : (
                  <>
                    {/* Active Tournament (Fixed / Read-only — cannot be changed here) */}
                    <div>
                      <label
                        htmlFor="create-match-tournament"
                        className="block text-[11px] font-medium text-slate-400 mb-1"
                      >
                        Tournament
                      </label>
                      <div
                        id="create-match-tournament"
                        aria-readonly="true"
                        className="w-full pb-2 pt-1 border-b border-slate-400 bg-transparent text-base font-medium text-slate-900 flex items-center justify-between gap-2 cursor-default select-none"
                      >
                        <span className="truncate">
                          {activeTournaments.find((t) => t.id === (tournamentId || activeTourId))
                            ?.name ||
                            activeTournaments[0]?.name ||
                            '—'}
                        </span>
                        <Lock
                          className="w-3.5 h-3.5 text-slate-400 shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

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
                        Match Select(General,Quater,Semi-Final,Final) <span className="text-red-500 font-bold">*</span>
                      </label>
                      <InlineSelectDropdown
                        id="create-match-stage"
                        ariaLabel="Match Select"
                        variant="underline"
                        value={stageBadge}
                        onChange={(val) => setStageBadge(val as MatchStageBadge | '')}
                        placeholder="Choose your option"
                        options={STAGE_SELECT_OPTIONS.map((opt) => ({
                          value: opt.value,
                          label: opt.label,
                        }))}
                      />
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
                      <InlineSelectDropdown
                        ariaLabel="Select Team I"
                        variant="box"
                        value={team1Id}
                        onChange={(nextId) => {
                          setTeam1Id(nextId);
                          const tmObj = tourTeams.find((t) => t.id === nextId);
                          setTeam1Color(matchColorOptionByHex(tmObj?.customColor));
                          setTossWinnerId('');
                        }}
                        placeholder="Select Team I"
                        options={tourTeams.map((tm) => ({
                          value: tm.id,
                          label: tm.name,
                          disabled: tm.id === team2Id,
                        }))}
                      />

                      <TeamColorDropdown
                        value={team1Color}
                        onChange={setTeam1Color}
                        ariaLabel="Team I Color"
                      />
                    </div>

                    {/* Row 5: Select Team II | Team Color */}
                    <div className="grid grid-cols-[1.35fr_1fr] gap-4 items-end">
                      <InlineSelectDropdown
                        ariaLabel="Select Team II"
                        variant="box"
                        value={team2Id}
                        onChange={(nextId) => {
                          setTeam2Id(nextId);
                          const tmObj = tourTeams.find((t) => t.id === nextId);
                          setTeam2Color(matchColorOptionByHex(tmObj?.customColor));
                          setTossWinnerId('');
                        }}
                        placeholder="Select Team II"
                        options={tourTeams.map((tm) => ({
                          value: tm.id,
                          label: tm.name,
                          disabled: tm.id === team1Id,
                        }))}
                      />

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

      {renewTargetTournament && (
        <TournamentPaymentModal
          open={Boolean(renewTargetTournament)}
          mode="renew"
          tournamentName={renewTargetTournament.name}
          initialTicketsCount={clampTournamentDays(renewTargetTournament.validDays || 1, 1)}
          allowTicketCountChange
          customerEmail={state.user.userEmail}
          customerMobile={state.user.userMobile}
          customerName={state.user.userName}
          onClose={() => setRenewTargetTournamentId(null)}
          onPaymentVerified={(
            nextBalance: number,
            details?: VerifiedTournamentPaymentResult
          ) => {
            const addedDays = clampTournamentDays(details?.validDays || 1, 1);
            const nowTs = Date.now();
            const createdAtIso = details?.createdAt || new Date(nowTs).toISOString();
            const existingExpMs = getTournamentExpiresAtMs(renewTargetTournament);
            const baseMs =
              existingExpMs !== null && existingExpMs > nowTs ? existingExpMs : nowTs;
            const newExpiresMs = baseMs + addedDays * 24 * 60 * 60 * 1000;
            const newExpiresAtIso = new Date(newExpiresMs).toISOString();
            const todayStr = getTodayLocalDateStr();
            const newEndDateStr = getTodayLocalDateStr(new Date(newExpiresMs));
            const paidAmount = details?.amountPaid ?? addedDays * 99;

            updateState((prev) => ({
              ...prev,
              user: {
                ...prev.user,
                balanceTournaments: Math.max(
                  nextBalance,
                  (prev.user.balanceTournaments || 0) + addedDays
                ),
                tournamentPassValidDays: (prev.user.tournamentPassValidDays || 0) + addedDays,
                tournamentPassCreatedAt: createdAtIso,
                tournamentPassExpiresAt: newExpiresAtIso,
                tournamentPassPaymentId: details?.paymentId || prev.user.tournamentPassPaymentId,
                tournamentPassOrderId: details?.orderId || prev.user.tournamentPassOrderId,
                tournamentPassAmountPaid: (prev.user.tournamentPassAmountPaid || 0) + paidAmount,
                tournamentPassStatus: 'active',
              },
              tournaments: prev.tournaments.map((t) => {
                if (t.id !== renewTargetTournament.id) return t;
                const baseStart = t.startDate && t.startDate <= todayStr ? t.startDate : todayStr;
                const extendedDates = expandDateRange(baseStart, newEndDateStr);
                return {
                  ...t,
                  status: 'active',
                  isActive: true,
                  endDate: newEndDateStr,
                  tournamentDates:
                    extendedDates.length > 0 ? extendedDates : t.tournamentDates,
                  validDays: (t.validDays || 0) + addedDays,
                  amountPaid: (t.amountPaid || 0) + paidAmount,
                  paymentId: details?.paymentId || t.paymentId,
                  orderId: details?.orderId || t.orderId,
                  expiresAt: newExpiresAtIso,
                };
              }),
            }));

            const renewedName = renewTargetTournament.name;
            setRenewTargetTournamentId(null);

            if (onFlushCloudSave) {
              void onFlushCloudSave().then((res) => {
                onToast(
                  res.ok
                    ? `"${renewedName}" renewed for +${addedDays} ${addedDays === 1 ? 'Day' : 'Days'} (₹${paidAmount}) and synced!`
                    : `"${renewedName}" renewed locally (+${addedDays}d) — Sync notice: ${toSafeErrorMessage(res.error, 'Retry sync')}`
                );
              });
            } else {
              onToast(
                `"${renewedName}" renewed for +${addedDays} ${addedDays === 1 ? 'Day' : 'Days'} (₹${paidAmount})!`
              );
            }
          }}
        />
      )}
    </div>
  );
}
