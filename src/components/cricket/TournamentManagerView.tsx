import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  FolderPlus,
  Gavel,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  computePointTableRows,
  expandDateRange,
  formatOvers,
  formatSingleDateHuman,
  formatTournamentCountdown,
  formatTournamentDatesDisplay,
  getActiveTournament,
  getTodayLocalDateStr,
  getTournamentDatesList,
  getTournamentExpiresAtMs,
  getTournamentStartDate,
  isTournamentExpired,
  isTournamentUpcoming,
  isValidIsoDateStr,
  normalizeTournamentDates,
  TOURNAMENT_EXPIRED_MESSAGE,
} from '../../data/cricketSampleData';
import {
  getSessionCloudUserKey,
  useOverlayAccess,
} from '../../context/OverlayAccessContext';
import type { CloudSaveResult } from '../../hooks/useCricketSuiteStore';
import {
  clampTournamentDays,
  formatPaymentDateLong,
  TOURNAMENT_MAX_DAYS,
  TOURNAMENT_MIN_DAYS,
  TOURNAMENT_TICKET_PRICE_INR,
  useTournamentQuota,
} from '../../lib/tournamentQuota';
import { launchRazorpayTournamentCheckout } from '../../lib/razorpayTournamentCheckout';
import {
  BallType,
  CricketSuiteState,
  MatchFormat,
  Tournament,
  TournamentGroup,
  TournamentType,
} from '../../types/cricketSuite';
import {
  toSafeErrorMessage,
  toSafeNumber,
  toSafeText,
} from '../../lib/safeRender';
import {
  TournamentPaymentModal,
  type VerifiedTournamentPaymentResult,
} from './TournamentPaymentModal';
import { TournamentRowCountdownBadge } from './TournamentCountdownBadge';
import { MultiDateCalendarModal } from './MultiDateCalendarModal';

const HOSTING_PRICE_PER_DAY_INR = 99;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const VALIDITY_DAY_OPTIONS = Array.from(
  { length: TOURNAMENT_MAX_DAYS - TOURNAMENT_MIN_DAYS + 1 },
  (_, idx) => TOURNAMENT_MIN_DAYS + idx
);

interface PendingTournamentDraft {
  name: string;
  shortName: string;
  logoUrl: string;
  location: string;
  tournamentType: TournamentType;
  oversPerInnings: number;
  ballType: BallType;
  matchFormat: MatchFormat;
  startDate: string;
  endDate: string;
  tournamentDates: string[];
  selectedDays: number;
  totalTeams: number;
  teamsInPool: number;
  matchType: 'Day' | 'Night' | 'Day-Night';
  wagonWheelEnabled: boolean;
  quickAddPlayerProps: boolean;
}

function generateSixDigitPin(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function addDaysToIsoDate(isoDate: string, offsetDays: number): string {
  const base = isValidIsoDateStr(isoDate) ? isoDate : getTodayLocalDateStr();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offsetDays);
  return getTodayLocalDateStr(dt);
}

interface TournamentManagerViewProps {
  mode: 'tournament' | 'tournament-groups' | 'tournament-teams';
  state: CricketSuiteState;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onOpenScoring?: (matchId: string) => void;
  onOpenAuction?: () => void;
  auctionLocked?: boolean;
  auctionAdminGranted?: boolean;
  onOpenOnlinePayment?: () => void;
  onFlushCloudSave?: () => Promise<CloudSaveResult>;
  onToast: (msg: string) => void;
}

const TOURNAMENT_TYPES: TournamentType[] = [
  'League + Knockout',
  'Knockout',
  'League',
  'Tri-Series',
  'Bilateral',
];

const BALL_TYPES: BallType[] = ['Tennis', 'Leather', 'Soft Tennis', 'Rubber'];

const MATCH_FORMATS: MatchFormat[] = ['T10', 'T20', 'Limited Overs', 'Box Cricket', 'ODI'];

export function TournamentManagerView({
  mode,
  state,
  updateState,
  onOpenScoring,
  onOpenAuction,
  auctionLocked = false,
  auctionAdminGranted = false,
  onOpenOnlinePayment,
  onFlushCloudSave,
  onToast,
}: TournamentManagerViewProps) {
  const { session, getPaymentAuthHeaders } = useOverlayAccess();
  const { quota, refresh: refreshQuota } = useTournamentQuota();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentModalMode, setPaymentModalMode] = useState<'quota' | 'create' | 'renew'>('quota');
  const [paymentModalDays, setPaymentModalDays] = useState<number>(1);
  const [pendingCreateDraft, setPendingCreateDraft] = useState<PendingTournamentDraft | null>(null);
  const [renewTargetTournament, setRenewTargetTournament] = useState<Tournament | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [bannerTargetId, setBannerTargetId] = useState<string | null>(null);
  const [actionExpiredTourId, setActionExpiredTourId] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  // Tournament Form
  const [tName, setTName] = useState('');
  const [tShort, setTShort] = useState('');
  const [tLogoUrl, setTLogoUrl] = useState('');
  const [tVenue, setTVenue] = useState('');
  const [tType, setTType] = useState<TournamentType>('League + Knockout');
  const [tOvers, setTOvers] = useState('6');
  const [tBallType, setTBallType] = useState<BallType>('Tennis');
  const [tFormat, setTFormat] = useState<MatchFormat>('T10');
  const [tStartDate, setTStartDate] = useState(() => getTodayLocalDateStr());
  const [tEndDate, setTEndDate] = useState(() => getTodayLocalDateStr());
  const [tSelectedDates, setTSelectedDates] = useState<string[]>(() => [getTodayLocalDateStr()]);
  const [tAddDateInput, setTAddDateInput] = useState(() => getTodayLocalDateStr());
  const [tDaysInput, setTDaysInput] = useState('1');
  const [tTotalTeams, setTTotalTeams] = useState('8');
  const [tTeamsInPool, setTTeamsInPool] = useState('4');
  const [tMatchType, setTMatchType] = useState<'Day' | 'Night' | 'Day-Night'>('Day');
  const [tWagonWheel, setTWagonWheel] = useState(false);
  const [tQuickAddProps, setTQuickAddProps] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tFormError, setTFormError] = useState<string | null>(null);
  const [tStatus, setTStatus] = useState<Tournament['status']>('active');

  // Group Form
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupTeamIds, setGroupTeamIds] = useState<string[]>([]);
  const [selectedGroupViewId, setSelectedGroupViewId] = useState<string>('');

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const liveNowDate = new Date(nowMs);
  const activeTour = getActiveTournament(
    state.tournaments,
    state.activeTournamentId,
    liveNowDate
  );
  const activeOnlyTournaments = activeTour ? [activeTour] : [];

  const [selectedTourId, setSelectedTourId] = useState<string>(activeTour?.id || '');

  useEffect(() => {
    setSelectedTourId(activeTour?.id || '');
  }, [activeTour?.id]);

  // Auto-transition tournaments in real time as dates roll over (Upcoming -> Active -> Expired)
  useEffect(() => {
    const checkDate = new Date(nowMs);
    const currentActiveObj = state.tournaments.find((t) => t.id === state.activeTournamentId);
    const currentActiveIsLive =
      Boolean(currentActiveObj) &&
      !isTournamentExpired(currentActiveObj, checkDate) &&
      !isTournamentUpcoming(currentActiveObj, checkDate);

    // Find a newly-due tournament (date arrived, not expired, not upcoming) if no live tournament is active
    const dueCandidate = !currentActiveIsLive
      ? state.tournaments
          .filter((t) => !isTournamentExpired(t, checkDate) && !isTournamentUpcoming(t, checkDate))
          .sort((a, b) => {
            const aStart = getTournamentStartDate(a) || '';
            const bStart = getTournamentStartDate(b) || '';
            return bStart.localeCompare(aStart);
          })[0]
      : undefined;

    const needsActiveSwitch =
      Boolean(dueCandidate && dueCandidate.id !== state.activeTournamentId);

    const hasLifecycleChange =
      needsActiveSwitch ||
      state.tournaments.some((t) => {
        const expired = isTournamentExpired(t, checkDate);
        const pending = !expired && isTournamentUpcoming(t, checkDate);
        if (expired) {
          return t.status !== 'expired' || t.isActive;
        }
        if (pending) {
          return t.status !== 'upcoming' || t.isActive;
        }
        if (t.id === state.activeTournamentId || (dueCandidate && t.id === dueCandidate.id)) {
          return t.status === 'upcoming' || (!t.isActive && t.status !== 'completed');
        }
        return t.status === 'upcoming';
      });
    if (!hasLifecycleChange) return;

    updateState((prev) => {
      const prevActiveObj = prev.tournaments.find((t) => t.id === prev.activeTournamentId);
      const prevActiveLive =
        Boolean(prevActiveObj) &&
        !isTournamentExpired(prevActiveObj, checkDate) &&
        !isTournamentUpcoming(prevActiveObj, checkDate);
      const nextDue = !prevActiveLive
        ? prev.tournaments
            .filter((t) => !isTournamentExpired(t, checkDate) && !isTournamentUpcoming(t, checkDate))
            .sort((a, b) => {
              const aStart = getTournamentStartDate(a) || '';
              const bStart = getTournamentStartDate(b) || '';
              return bStart.localeCompare(aStart);
            })[0]
        : undefined;
      const targetActiveId = nextDue?.id || (prevActiveLive ? prev.activeTournamentId : '');

      return {
        ...prev,
        activeTournamentId: targetActiveId,
        tournaments: prev.tournaments.map((t) => {
          const expired = isTournamentExpired(t, checkDate);
          const pending = !expired && isTournamentUpcoming(t, checkDate);
          if (expired) {
            return { ...t, status: 'expired' as const, isActive: false };
          }
          if (pending) {
            return { ...t, status: 'upcoming' as const, isActive: false };
          }
          if (targetActiveId && t.id === targetActiveId) {
            return {
              ...t,
              status: t.status === 'completed' ? ('completed' as const) : ('active' as const),
              isActive: t.status !== 'completed',
            };
          }
          return {
            ...t,
            status: t.status === 'upcoming' ? ('active' as const) : t.status,
            isActive: false,
          };
        }),
      };
    });
  }, [nowMs, state.tournaments, state.activeTournamentId, updateState]);

  const effectiveTourId =
    activeTour && selectedTourId === activeTour.id
      ? selectedTourId
      : activeTour?.id || '';

  const effectiveTour = activeTour;
  const isEffectiveTourExpired = isTournamentExpired(effectiveTour, liveNowDate);

  const [savingTournament, setSavingTournament] = useState(false);

  const selectedDaysCount = Math.max(
    1,
    tSelectedDates.length > 0
      ? tSelectedDates.length
      : Number.parseInt(tDaysInput, 10) || 1
  );
  const validDays = clampTournamentDays(selectedDaysCount, 1);
  const totalHostingAmountInr = selectedDaysCount * HOSTING_PRICE_PER_DAY_INR;

  const openCreateTournament = () => {
    setEditingId(null);
    setTFormError(null);
    setTName('');
    setTShort('');
    setTLogoUrl('');
    setTVenue('');
    setTType('League + Knockout');
    setTOvers(String(state.user.defaultOvers || 6));
    setTBallType('Tennis');
    setTFormat('T10');
    const today = getTodayLocalDateStr();
    setTStartDate(today);
    setTEndDate(today);
    setTSelectedDates([today]);
    setTAddDateInput(today);
    setTDaysInput('1');
    setTTotalTeams('8');
    setTTeamsInPool('4');
    setTMatchType('Day');
    setTWagonWheel(false);
    setTQuickAddProps(false);
    setCalendarOpen(false);
    setTStatus('active');
    setModalOpen(true);
  };

  const openEditTournament = (t: Tournament) => {
    if (isTournamentExpired(t)) {
      onToast('This tournament has expired. Click "Renew Tournament (₹99/Day)" to extend validity and unlock editing.');
      return;
    }
    setEditingId(t.id);
    setTFormError(null);
    setTName(t.name);
    setTShort(t.shortName);
    setTLogoUrl(t.logoUrl || '');
    setTVenue(t.location);
    setTType(t.tournamentType || 'League + Knockout');
    setTOvers(String(t.oversPerInnings));
    setTBallType(t.ballType || 'Tennis');
    setTFormat(t.matchFormat || 'T10');
    const datesList = getTournamentDatesList(t);
    setTStartDate(datesList[0] || t.startDate);
    setTEndDate(datesList[datesList.length - 1] || t.endDate);
    setTSelectedDates(datesList);
    setTAddDateInput(datesList[datesList.length - 1] || getTodayLocalDateStr());
    setTDaysInput(String(clampTournamentDays(t.validDays || datesList.length || 1, 1)));
    setTTotalTeams(String(t.totalTeams ?? 8));
    setTTeamsInPool(String(t.teamsInPool ?? 4));
    setTMatchType(t.matchType || 'Day');
    setTWagonWheel(Boolean(t.wagonWheelEnabled));
    setTQuickAddProps(Boolean(t.quickAddPlayerProps));
    setCalendarOpen(false);
    setTStatus(t.status);
    setModalOpen(true);
  };

  const openRenewTournament = (t: Tournament) => {
    setPendingCreateDraft(null);
    setRenewTargetTournament(t);
    setPaymentModalMode('renew');
    setPaymentModalDays(clampTournamentDays(t.validDays || 1, 1));
    setPaymentModalOpen(true);
  };

  const handleValidityDaysChange = (days: number) => {
    if (editingId) return;
    setTFormError(null);
    const clampedDays = clampTournamentDays(days, 1);
    setTDaysInput(String(clampedDays));
    const baseStart = isValidIsoDateStr(tStartDate) ? tStartDate : getTodayLocalDateStr();
    const nextEnd = addDaysToIsoDate(baseStart, clampedDays - 1);
    setTStartDate(baseStart);
    setTEndDate(nextEnd);
    setTSelectedDates(expandDateRange(baseStart, nextEnd, TOURNAMENT_MAX_DAYS));
  };

  const handleStartDateChange = (nextStart: string) => {
    if (editingId) return;
    setTFormError(null);
    setTStartDate(nextStart);
    if (!isValidIsoDateStr(nextStart)) return;
    const nextEnd = addDaysToIsoDate(nextStart, validDays - 1);
    setTEndDate(nextEnd);
    setTSelectedDates(expandDateRange(nextStart, nextEnd, 365));
  };

  const handleEndDateChange = (nextEnd: string) => {
    if (editingId) return;
    setTFormError(null);
    setTEndDate(nextEnd);
    const nextStart = tStartDate && nextEnd && nextEnd < tStartDate ? nextEnd : tStartDate || nextEnd;
    setTStartDate(nextStart);
    if (isValidIsoDateStr(nextStart) && isValidIsoDateStr(nextEnd)) {
      const expanded = expandDateRange(nextStart, nextEnd, 365);
      setTSelectedDates(expanded);
      if (expanded.length > 0) {
        setTDaysInput(String(expanded.length));
      }
    }
  };

  const handleAddSingleDate = () => {
    if (editingId) return;
    setTFormError(null);
    if (!isValidIsoDateStr(tAddDateInput)) return;
    const merged = normalizeTournamentDates([...tSelectedDates, tAddDateInput]);
    setTSelectedDates(merged);
    if (merged.length > 0) {
      setTStartDate(merged[0]);
      setTEndDate(merged[merged.length - 1]);
      setTDaysInput(String(merged.length));
    }
  };

  const handleRemoveSingleDate = (dateStr: string) => {
    if (editingId) return;
    setTFormError(null);
    const remaining = tSelectedDates.filter((d) => d !== dateStr);
    setTSelectedDates(remaining);
    if (remaining.length > 0) {
      setTStartDate(remaining[0]);
      setTEndDate(remaining[remaining.length - 1]);
      setTDaysInput(String(remaining.length));
    }
  };

  const handleLogoFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      onToast('Logo must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setTLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleBannerFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = bannerTargetId;
    e.target.value = '';
    if (!file || !targetId) return;
    if (file.size > 1_500_000) {
      onToast('Banner image must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        updateState((prev) => ({
          ...prev,
          tournaments: prev.tournaments.map((t) =>
            t.id === targetId ? { ...t, logoUrl: dataUrl } : t
          ),
        }));
        onToast('Tournament banner updated.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveTournament = async (e: FormEvent) => {
    e.preventDefault();
    setTFormError(null);
    const cleanName = tName.trim();
    if (!cleanName) {
      setTFormError('Please enter a Tournament Name.');
      return;
    }
    const cleanVenue = tVenue.trim() || 'Main Ground';
    const overs = Math.max(1, Math.min(50, Number(tOvers) || 6));

    const normalizedDates = normalizeTournamentDates(
      tSelectedDates.length > 0
        ? tSelectedDates
        : expandDateRange(tStartDate, tEndDate, 365)
    );
    const today = getTodayLocalDateStr();
    const firstDate = normalizedDates[0] || tStartDate || today;
    const lastDate = normalizedDates[normalizedDates.length - 1] || tEndDate || firstDate;

    const buildEndOfLocalDayIso = (ymd: string): string => {
      if (isValidIsoDateStr(ymd)) {
        const [y, m, d] = ymd.split('-').map(Number);
        return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
      }
      return new Date(Date.now() + MS_PER_DAY).toISOString();
    };
    const normalizedOwnerEmail = (
      session?.email ||
      state.user.userEmail ||
      ''
    )
      .trim()
      .toLowerCase();
    const normalizedOwnerUserId = (
      getSessionCloudUserKey(session) ||
      session?.accessId ||
      state.uid ||
      ''
    )
      .trim()
      .toLowerCase();

    if (editingId) {
      setSavingTournament(true);
      try {
        const existing = state.tournaments.find((t) => t.id === editingId);
        if (!existing) {
          setModalOpen(false);
          return;
        }
        const existingDates = getTournamentDatesList(existing);
        const lockedStartDate = existing.startDate || existingDates[0] || today;
        const lockedEndDate =
          existing.endDate || existingDates[existingDates.length - 1] || lockedStartDate;
        const lockedValidDays = existing.validDays
          ? Math.max(1, Math.trunc(existing.validDays))
          : Math.max(1, existingDates.length);
        const lockedExpiresAt = existing.expiresAt || buildEndOfLocalDayIso(lockedEndDate);
        const nowDate = new Date();
        const existingExpired = isTournamentExpired(existing, nowDate);
        const existingPending = !existingExpired && isTournamentUpcoming(existing, nowDate);
        const editLifecycleStatus: Tournament['status'] = existingExpired
          ? 'expired'
          : existingPending
            ? 'upcoming'
            : existing.status === 'completed'
              ? 'completed'
              : 'active';
        const updatedTour: Tournament = {
          ...existing,
          name: cleanName,
          shortName: tShort.trim() || cleanName.slice(0, 12),
          logoUrl: tLogoUrl,
          location: cleanVenue,
          tournamentType: tType,
          oversPerInnings: overs,
          ballType: tBallType,
          matchFormat: tFormat,
          startDate: lockedStartDate,
          endDate: lockedEndDate,
          tournamentDates:
            existing.tournamentDates && existing.tournamentDates.length > 0
              ? existing.tournamentDates
              : existingDates,
          totalTeams: Math.max(2, Number.parseInt(tTotalTeams, 10) || 8),
          teamsInPool: Math.max(1, Number.parseInt(tTeamsInPool, 10) || 4),
          matchType: tMatchType,
          wagonWheelEnabled: tWagonWheel,
          quickAddPlayerProps: tQuickAddProps,
          validDays: lockedValidDays,
          expiresAt: lockedExpiresAt,
          createdAt: existing.createdAt || new Date().toISOString(),
          ownerEmail: existing.ownerEmail || normalizedOwnerEmail || undefined,
          ownerUserId: existing.ownerUserId || normalizedOwnerUserId || undefined,
          status: editLifecycleStatus,
          isActive:
            editLifecycleStatus === 'active' &&
            (existing.id === state.activeTournamentId || Boolean(existing.isActive)),
        };
        updateState((prev) => ({
          ...prev,
          tournaments: prev.tournaments.map((t) =>
            t.id === editingId ? updatedTour : t
          ),
        }));
        if (onFlushCloudSave) {
          await onFlushCloudSave();
        }
        onToast(`Tournament "${cleanName}" updated.`);
        setModalOpen(false);
      } finally {
        setSavingTournament(false);
      }
      return;
    }

    // Require ₹99/day payment based on selected tournament dates before creating
    const finalDates =
      normalizedDates.length > 0
        ? normalizedDates
        : [firstDate];
    const finalStartDate = finalDates[0] || firstDate;
    const finalEndDate = finalDates[finalDates.length - 1] || lastDate || finalStartDate;
    const computedSelectedDays = clampTournamentDays(finalDates.length, 1);

    const draft: PendingTournamentDraft = {
      name: cleanName,
      shortName: tShort.trim() || cleanName.slice(0, 12),
      logoUrl: tLogoUrl,
      location: cleanVenue,
      tournamentType: tType,
      oversPerInnings: overs,
      ballType: tBallType,
      matchFormat: tFormat,
      startDate: finalStartDate,
      endDate: finalEndDate,
      tournamentDates: finalDates,
      selectedDays: computedSelectedDays,
      totalTeams: Math.max(2, Number.parseInt(tTotalTeams, 10) || 8),
      teamsInPool: Math.max(1, Number.parseInt(tTeamsInPool, 10) || 4),
      matchType: tMatchType,
      wagonWheelEnabled: tWagonWheel,
      quickAddPlayerProps: tQuickAddProps,
    };

    setPendingCreateDraft(draft);
    setRenewTargetTournament(null);
    setPaymentModalMode('create');
    setPaymentModalDays(computedSelectedDays);
    setModalOpen(false);
    setPaymentModalOpen(true);
  };

  const handlePaymentModalVerified = async (
    nextBalance: number,
    details?: VerifiedTournamentPaymentResult
  ) => {
    void refreshQuota();

    // Complete New Tournament Creation after verified ₹99/day payment
    if (paymentModalMode === 'create' && pendingCreateDraft) {
      const draft = pendingCreateDraft;
      const paidDays = clampTournamentDays(
        details?.validDays ?? draft.selectedDays ?? paymentModalDays,
        1
      );
      const paidAmount = details?.amountPaid ?? paidDays * HOSTING_PRICE_PER_DAY_INR;
      const createdAt = details?.createdAt || new Date().toISOString();
      const baseStart = draft.startDate || getTodayLocalDateStr();
      const finalDates =
        draft.tournamentDates.length === paidDays
          ? draft.tournamentDates
          : expandDateRange(
              baseStart,
              addDaysToIsoDate(baseStart, paidDays - 1),
              TOURNAMENT_MAX_DAYS
            );
      const finalStartDate = finalDates[0] || baseStart;
      const finalEndDate =
        finalDates[finalDates.length - 1] ||
        addDaysToIsoDate(baseStart, Math.max(0, paidDays - 1));
      const todayIso = getTodayLocalDateStr();
      const isPending = finalStartDate > todayIso;
      const expiresAt =
        finalEndDate >= todayIso && isValidIsoDateStr(finalEndDate)
          ? (() => {
              const [y, m, d] = finalEndDate.split('-').map(Number);
              return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
            })()
          : details?.expiresAt ||
            new Date(Date.now() + paidDays * MS_PER_DAY).toISOString();
      const pin = generateSixDigitPin();
      const newId = `tour_${Date.now()}`;
      const normalizedOwnerEmail = (
        session?.email ||
        state.user.userEmail ||
        ''
      )
        .trim()
        .toLowerCase();
      const normalizedOwnerUserId = (
        getSessionCloudUserKey(session) ||
        session?.accessId ||
        state.uid ||
        ''
      )
        .trim()
        .toLowerCase();

      const newTour: Tournament = {
        id: newId,
        name: draft.name,
        shortName: draft.shortName,
        logoUrl: draft.logoUrl,
        location: draft.location,
        tournamentType: draft.tournamentType,
        oversPerInnings: draft.oversPerInnings,
        ballType: draft.ballType,
        matchFormat: draft.matchFormat,
        startDate: finalStartDate,
        endDate: finalEndDate,
        tournamentDates: finalDates,
        totalTeams: draft.totalTeams,
        teamsInPool: draft.teamsInPool,
        matchType: draft.matchType,
        wagonWheelEnabled: draft.wagonWheelEnabled,
        quickAddPlayerProps: draft.quickAddPlayerProps,
        validDays: paidDays,
        isActive: !isPending,
        status: isPending ? 'upcoming' : 'active',
        amountPaid: paidAmount,
        paymentId: details?.paymentId || details?.orderId,
        orderId: details?.orderId,
        createdAt,
        expiresAt,
        pin,
        ownerEmail: normalizedOwnerEmail || undefined,
        ownerUserId: normalizedOwnerUserId || undefined,
      };

      updateState((prev) => {
        const checkNow = new Date();
        const prevActive = prev.tournaments.find((t) => t.id === prev.activeTournamentId);
        const prevActiveLive =
          Boolean(prevActive) &&
          !isTournamentExpired(prevActive, checkNow) &&
          !isTournamentUpcoming(prevActive, checkNow);
        const nextActiveId = !isPending
          ? newId
          : prevActiveLive && prevActive
            ? prevActive.id
            : '';

        return {
          ...prev,
          activeTournamentId: nextActiveId,
          activeMatchId: !isPending ? '' : prev.activeMatchId,
          user: {
            ...prev.user,
            balanceTournaments: Math.max(0, nextBalance),
            subscriptionStartDate: formatPaymentDateLong(createdAt),
            subscriptionEndDate: formatPaymentDateLong(expiresAt),
            tournamentPassValidDays: paidDays,
            tournamentPassCreatedAt: createdAt,
            tournamentPassExpiresAt: expiresAt,
            tournamentPassPaymentId: details?.paymentId || prev.user.tournamentPassPaymentId,
            tournamentPassOrderId: details?.orderId || prev.user.tournamentPassOrderId,
            tournamentPassAmountPaid:
              toSafeNumber(prev.user.tournamentPassAmountPaid, 0) + paidAmount,
            tournamentPassStatus: 'active',
          },
          tournaments: [
            newTour,
            ...prev.tournaments.map((t) => {
              const otherExpired = isTournamentExpired(t, checkNow);
              const otherUpcoming = !otherExpired && isTournamentUpcoming(t, checkNow);
              return {
                ...t,
                isActive: Boolean(nextActiveId) && t.id === nextActiveId,
                status: otherExpired
                  ? ('expired' as const)
                  : otherUpcoming
                    ? ('upcoming' as const)
                    : t.status === 'expired'
                      ? ('expired' as const)
                      : t.status === 'completed'
                        ? ('completed' as const)
                        : ('active' as const),
              };
            }),
          ],
        };
      });

      setPendingCreateDraft(null);
      setSelectedTourId(newId);
      setPaymentModalOpen(false);

      if (onFlushCloudSave) {
        const cloudRes = await onFlushCloudSave();
        if (!cloudRes.ok && cloudRes.error) {
          onToast(
            isPending
              ? `Tournament "${draft.name}" scheduled (Pending — activates on ${formatSingleDateHuman(finalStartDate)}, ₹${paidAmount}, PIN: ${pin}). Sync note: ${toSafeErrorMessage(cloudRes.error, 'Saved locally.')}`
              : `Tournament "${draft.name}" created (${paidDays}D · ₹${paidAmount} · PIN: ${pin}). Sync note: ${toSafeErrorMessage(cloudRes.error, 'Saved locally.')}`
          );
          return;
        }
      }
      onToast(
        isPending
          ? `Tournament "${draft.name}" created (Pending) — activates on ${formatSingleDateHuman(finalStartDate)} & expires after ${formatSingleDateHuman(finalEndDate)} (₹${paidAmount})! PIN: ${pin}`
          : `Tournament "${draft.name}" created & active for ${paidDays} Day${paidDays > 1 ? 's' : ''} (₹${paidAmount})! PIN: ${pin}`
      );
      return;
    }

    // Complete Tournament Renewal (extends expiresAt and unlocks expired tournament)
    if (paymentModalMode === 'renew' && renewTargetTournament) {
      const target = renewTargetTournament;
      const paidDays = clampTournamentDays(details?.validDays ?? paymentModalDays, 1);
      const nowTime = Date.now();
      const currentExpiryMs = getTournamentExpiresAtMs(target);
      const baseMs =
        currentExpiryMs !== null && currentExpiryMs > nowTime ? currentExpiryMs : nowTime;
      const nextExpiresAt =
        currentExpiryMs !== null && currentExpiryMs > nowTime
          ? new Date(baseMs + paidDays * MS_PER_DAY).toISOString()
          : details?.expiresAt || new Date(nowTime + paidDays * MS_PER_DAY).toISOString();
      const paidAmount = details?.amountPaid ?? paidDays * HOSTING_PRICE_PER_DAY_INR;
      const createdAt = details?.createdAt || new Date(nowTime).toISOString();
      const nextEndDate = getTodayLocalDateStr(new Date(Date.parse(nextExpiresAt)));
      const nextStartDate = target.startDate || getTodayLocalDateStr();
      const nextIsPending = nextStartDate > getTodayLocalDateStr();
      const nextDates = expandDateRange(nextStartDate, nextEndDate, 60);

      updateState((prev) => ({
        ...prev,
        activeTournamentId: target.id,
        user: {
          ...prev.user,
          balanceTournaments: Math.max(
            nextBalance,
            toSafeNumber(prev.user.balanceTournaments, 0) + paidDays
          ),
          subscriptionStartDate: formatPaymentDateLong(createdAt),
          subscriptionEndDate: formatPaymentDateLong(nextExpiresAt),
          tournamentPassValidDays:
            toSafeNumber(prev.user.tournamentPassValidDays, 0) + paidDays,
          tournamentPassCreatedAt: createdAt,
          tournamentPassExpiresAt: nextExpiresAt,
          tournamentPassPaymentId: details?.paymentId || prev.user.tournamentPassPaymentId,
          tournamentPassOrderId: details?.orderId || prev.user.tournamentPassOrderId,
          tournamentPassAmountPaid:
            toSafeNumber(prev.user.tournamentPassAmountPaid, 0) + paidAmount,
          tournamentPassStatus: 'active',
        },
        tournaments: prev.tournaments.map((t) =>
          t.id === target.id
            ? {
                ...t,
                status: nextIsPending ? 'upcoming' : 'active',
                isActive: !nextIsPending,
                validDays: (t.validDays || 0) + paidDays,
                expiresAt: nextExpiresAt,
                endDate: nextEndDate,
                tournamentDates: nextDates.length > 0 ? nextDates : t.tournamentDates,
                amountPaid: (t.amountPaid || 0) + paidAmount,
                paymentId: details?.paymentId || details?.orderId || t.paymentId,
                orderId: details?.orderId || t.orderId,
              }
            : { ...t, isActive: false }
        ),
      }));

      setRenewTargetTournament(null);

      if (onFlushCloudSave) {
        await onFlushCloudSave();
      }
      onToast(
        `"${target.name}" renewed for ${paidDays} Day${paidDays > 1 ? 's' : ''} (₹${paidAmount})! Live scoring & editing unlocked.`
      );
      return;
    }

    // 3. Quota top-up mode
    onToast(`Payment verified! Balance Tournaments: ${nextBalance}`);
    if (nextBalance >= 1) {
      setPaymentModalOpen(false);
      openCreateTournament();
    }
  };

  const handleDeleteTournament = (id: string) => {
    updateState((prev) => {
      const nextTours = prev.tournaments.filter((t) => t.id !== id);
      const remainingActive = nextTours.find((t) => t.status !== 'expired');
      const nextActive =
        prev.activeTournamentId === id
          ? remainingActive?.id || ''
          : prev.activeTournamentId;
      return {
        ...prev,
        activeTournamentId: nextActive,
        activeMatchId: prev.activeTournamentId === id ? '' : prev.activeMatchId,
        tournaments: nextTours.map((t) => ({
          ...t,
          isActive: Boolean(nextActive) && t.id === nextActive,
        })),
        groups: prev.groups.filter((g) => g.tournamentId !== id),
      };
    });
    setDeleteConfirmId(null);
    onToast('Tournament deleted.');
  };

  const handleSetActiveTournament = (id: string) => {
    const target = state.tournaments.find((t) => t.id === id);
    if (!target) return;
    const nowDate = new Date();
    if (isTournamentExpired(target, nowDate)) {
      onToast('This tournament has expired. Create a new tournament to continue.');
      return;
    }
    if (isTournamentUpcoming(target, nowDate)) {
      const startLabel = formatSingleDateHuman(getTournamentStartDate(target) || target.startDate);
      onToast(`This tournament is Upcoming — it will activate automatically on ${startLabel}.`);
      return;
    }
    updateState((prev) => ({
      ...prev,
      activeTournamentId: target.id,
      tournaments: prev.tournaments.map((t) => {
        const otherExpired = isTournamentExpired(t, nowDate);
        const otherPending = !otherExpired && isTournamentUpcoming(t, nowDate);
        return {
          ...t,
          isActive: t.id === target.id,
          status:
            t.id === target.id
              ? 'active'
              : otherExpired
                ? 'expired'
                : otherPending
                  ? 'upcoming'
                  : t.status === 'expired'
                    ? 'active'
                    : t.status || 'active',
        };
      }),
    }));
    setSelectedTourId(target.id);
    onToast(`"${target.name}" is now active.`);
  };

  // =========================================================================
  // VIEW 1: TOURNAMENT LIST & CRUD (ALL CREATED: ACTIVE, UPCOMING & EXPIRED)
  // =========================================================================
  if (mode === 'tournament') {
    const nowForList = new Date(nowMs);
    const sortedTournaments = [...state.tournaments].sort((a, b) => {
      const aExp = isTournamentExpired(a, nowForList);
      const bExp = isTournamentExpired(b, nowForList);
      const aUp = !aExp && isTournamentUpcoming(a, nowForList);
      const bUp = !bExp && isTournamentUpcoming(b, nowForList);
      const aActive = !aExp && !aUp && a.id === state.activeTournamentId;
      const bActive = !bExp && !bUp && b.id === state.activeTournamentId;

      // Active first, then Upcoming (soonest first), then other live, then Expired (newest first)
      const rank = (active: boolean, up: boolean, exp: boolean) =>
        active ? 0 : up ? 1 : !exp ? 2 : 3;
      const rDiff = rank(aActive, aUp, aExp) - rank(bActive, bUp, bExp);
      if (rDiff !== 0) return rDiff;

      const aStart = getTournamentStartDate(a) || a.startDate || '';
      const bStart = getTournamentStartDate(b) || b.startDate || '';
      if (aUp && bUp) return aStart.localeCompare(bStart);
      return bStart.localeCompare(aStart);
    });

    const filtered = sortedTournaments.filter((t) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        toSafeText(t.name, '').toLowerCase().includes(q) ||
        toSafeText(t.shortName, '').toLowerCase().includes(q) ||
        toSafeText(t.location, '').toLowerCase().includes(q)
      );
    });

    const bannerTarget = bannerTargetId
      ? state.tournaments.find((t) => t.id === bannerTargetId) || null
      : null;
    const actionExpiredTour = actionExpiredTourId
      ? state.tournaments.find((t) => t.id === actionExpiredTourId) || null
      : null;

    return (
      <div className="space-y-0 pb-20">
        {/* Royal-Blue Header Bar (matches reference screenshot) */}
        <div className="bg-[#283593] text-white px-4 py-3 flex items-center justify-between gap-3 rounded-t-md shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <ChevronRight className="w-4 h-4 text-white/85 shrink-0" aria-hidden="true" />
            <span className="font-display font-semibold text-sm sm:text-base tracking-wide truncate">
              Tournament
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {onOpenAuction && (
              <button
                type="button"
                onClick={onOpenAuction}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold uppercase tracking-wider whitespace-nowrap cursor-pointer"
              >
                {auctionLocked ? (
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Gavel className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {auctionAdminGranted
                    ? 'AUCTION'
                    : auctionLocked
                      ? 'AUCTION (₹3,500)'
                      : 'AUCTION'}
                </span>
              </button>
            )}
            <span className="text-xs sm:text-sm font-medium text-white/95 whitespace-nowrap">
              Tournaments List ({filtered.length})
            </span>
          </div>
        </div>

        {/* Clean White Search Strip */}
        <div className="keep-light-surface bg-white border-x border-b border-[#E5E7EB] px-3 sm:px-4 py-2.5 shadow-xs">
          <div className="relative flex items-center">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="search tournament by name,short name,place"
              className="keep-light-surface w-full py-1.5 pr-8 !bg-white border-0 text-sm !text-[#111827] placeholder:!text-[#6B7280] focus:outline-none"
            />
            <Search className="w-4 h-4 text-[#6B7280] absolute right-1 pointer-events-none" />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="keep-light-surface mt-4 rounded-xl bg-white border border-[#E5E7EB] p-12 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[#FFF3E0] border border-[#FF8C00]/30 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-[#FF8C00]" />
            </div>
            <h2 className="font-display font-bold text-base text-[#111827]">
              {search.trim() ? 'No Matching Tournaments Found' : 'No Tournaments Created Yet'}
            </h2>
            <p className="text-xs sm:text-sm text-[#4B5563] max-w-md mx-auto">
              {search.trim()
                ? 'Try searching with a different tournament name, short name, or place.'
                : 'Tap the + button below to create a tournament. Future-dated tournaments appear as Upcoming and auto-activate on their start date.'}
            </p>
            {!search.trim() && (
              <button
                type="button"
                onClick={openCreateTournament}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1589EE] hover:bg-[#0284C7] text-white text-xs font-extrabold uppercase tracking-wider shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Tournament</span>
              </button>
            )}
          </div>
        ) : (
          <div className="mt-0">
            {/* Mobile Tournament Cards */}
            <div className="md:hidden space-y-2.5 pt-3">
              {filtered.map((t) => {
                const nowDate = new Date(nowMs);
                const expired = isTournamentExpired(t, nowDate);
                const upcoming = !expired && isTournamentUpcoming(t, nowDate);
                const isActive = !expired && !upcoming && t.id === state.activeTournamentId;
                const startDateLabel = formatSingleDateHuman(
                  getTournamentStartDate(t) || t.startDate
                );
                const datesLabel = toSafeText(formatTournamentDatesDisplay(t), '—');
                const safeName = toSafeText(t.name, 'Tournament');
                const safeShort = toSafeText(t.shortName, safeName.slice(0, 12));
                const safeLocation = toSafeText(t.location, 'Main Ground');

                return (
                  <div
                    key={`mobile-${toSafeText(t.id, safeName)}`}
                    className="keep-light-surface rounded-lg border border-[#E5E7EB] bg-white p-3.5 space-y-2.5 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-[#111827] break-words">
                          {safeName}
                        </p>
                        <p className="text-[11px] text-[#4B5563] mt-0.5">
                          {safeShort} · {safeLocation}
                        </p>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 text-white ${
                          expired
                            ? 'bg-[#FF0000]'
                            : upcoming
                              ? 'bg-[#FFA000]'
                              : isActive
                                ? 'bg-[#16A34A]'
                                : 'bg-slate-400'
                        }`}
                      >
                        {expired ? 'Expired' : upcoming ? 'Upcoming' : isActive ? 'Active' : 'Ready'}
                      </span>
                    </div>

                    <p className="text-xs text-[#374151] leading-snug">
                      {datesLabel}
                    </p>
                    {upcoming && (
                      <p className="text-[11px] font-medium text-amber-700">
                        Auto-activates on {startDateLabel}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive || upcoming}
                        disabled={expired || upcoming}
                        title={
                          upcoming
                            ? `Auto-activates on ${startDateLabel}`
                            : expired
                              ? 'Tournament expired'
                              : undefined
                        }
                        onClick={() => handleSetActiveTournament(t.id)}
                        className="inline-flex items-center gap-2 disabled:opacity-90"
                      >
                        <span
                          className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors ${
                            isActive
                              ? 'bg-[#149C95]'
                              : upcoming
                                ? 'bg-[#76C2B9]'
                                : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                              isActive || upcoming ? 'translate-x-5' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                        <span className="text-[11px] font-semibold text-[#1F2937]">
                          {expired ? 'Expired' : upcoming ? 'Auto-On' : isActive ? 'Active' : 'Activate'}
                        </span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setBannerTargetId(t.id)}
                          aria-label={`Banner for ${safeName}`}
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-white shadow-xs cursor-pointer ${
                            t.logoUrl ? 'bg-[#149C95] hover:bg-[#0F766E]' : 'bg-[#475569] hover:bg-[#334155]'
                          }`}
                        >
                          <Camera className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (expired) {
                              setActionExpiredTourId(t.id);
                            } else {
                              openEditTournament(t);
                            }
                          }}
                          aria-label={`Edit ${safeName}`}
                          className="w-8 h-8 rounded-full bg-[#1589EE] hover:bg-[#0284C7] text-white flex items-center justify-center shadow-xs cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (crisp white surface with dark black text) */}
            <div className="keep-light-surface hidden md:block bg-white border-x border-b border-[#E5E7EB] overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-center border-collapse">
                  <thead className="keep-light-surface bg-white border-b border-[#E5E7EB] text-xs font-bold text-[#111827]">
                    <tr>
                      <th className="px-4 py-4 font-bold text-[#111827]">Name</th>
                      <th className="px-4 py-4 font-bold text-[#111827]">Short Name</th>
                      <th className="px-4 py-4 font-bold text-[#111827]">Place</th>
                      <th className="px-4 py-4 font-bold text-[#111827]">Tournament Dates</th>
                      <th className="px-3 py-4 font-bold text-[#111827]">Activate</th>
                      <th className="px-3 py-4 font-bold text-[#111827]">Status</th>
                      <th className="px-3 py-4 font-bold text-[#111827]">Banner</th>
                      <th className="px-3 py-4 font-bold text-[#111827]">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {filtered.map((t, rowIdx) => {
                      const nowDate = new Date(nowMs);
                      const expired = isTournamentExpired(t, nowDate);
                      const upcoming = !expired && isTournamentUpcoming(t, nowDate);
                      const isActive = !expired && !upcoming && t.id === state.activeTournamentId;
                      const startDateLabel = formatSingleDateHuman(
                        getTournamentStartDate(t) || t.startDate
                      );
                      const datesLabel = toSafeText(formatTournamentDatesDisplay(t), '—');
                      const safeName = toSafeText(t.name, 'Tournament');
                      const safeShort = toSafeText(t.shortName, safeName.slice(0, 12));
                      const safeLocation = toSafeText(t.location, 'Main Ground');

                      return (
                        <tr
                          key={toSafeText(t.id, `${safeName}-${rowIdx}`)}
                          className={`keep-light-surface ${
                            rowIdx % 2 === 0 ? 'bg-[#F3F4F6]' : 'bg-white'
                          } hover:bg-[#E5E7EB]/60 transition-colors`}
                        >
                          <td className="px-4 py-4 text-[13px] font-semibold text-[#111827] max-w-[260px]">
                            {safeName}
                          </td>
                          <td className="px-4 py-4 text-[13px] font-medium text-[#1F2937] max-w-[210px]">
                            {safeShort}
                          </td>
                          <td className="px-4 py-4 text-[13px] font-medium text-[#1F2937] max-w-[190px]">
                            {safeLocation}
                          </td>
                          <td className="px-4 py-4 text-[13px] font-medium text-[#1F2937] max-w-[260px] leading-relaxed">
                            {datesLabel}
                          </td>
                          <td className="px-3 py-4 text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isActive || upcoming}
                              disabled={expired || upcoming}
                              title={
                                upcoming
                                  ? `Auto-activates on ${startDateLabel}`
                                  : expired
                                    ? 'Tournament expired'
                                    : isActive
                                      ? 'Currently active'
                                      : 'Click to activate'
                              }
                              aria-label={`Activate ${safeName}`}
                              onClick={() => handleSetActiveTournament(t.id)}
                              className={`relative inline-flex h-4 w-9 items-center rounded-full transition-colors ${
                                expired
                                  ? 'bg-[#D6D6D6] cursor-not-allowed'
                                  : upcoming
                                    ? 'bg-[#7AC4BC] cursor-not-allowed'
                                    : isActive
                                      ? 'bg-[#149C95] cursor-pointer'
                                      : 'bg-slate-300 hover:bg-slate-400 cursor-pointer'
                              }`}
                            >
                              <span
                                className={`inline-block h-5 w-5 transform rounded-full shadow-md transition-transform border border-black/10 ${
                                  isActive || upcoming
                                    ? 'translate-x-4 bg-[#639F99]'
                                    : 'translate-x-0 bg-[#F8FAFC]'
                                }`}
                              />
                            </button>
                          </td>
                          <td className="px-3 py-4 text-center">
                            <span
                              title={
                                upcoming
                                  ? `Activates automatically on ${startDateLabel}`
                                  : undefined
                              }
                              className={`inline-flex items-center justify-center min-w-[78px] px-3.5 py-1.5 rounded-full text-xs font-bold text-white shadow-xs ${
                                expired
                                  ? 'bg-[#FF0000]'
                                  : upcoming
                                    ? 'bg-[#FFA000]'
                                    : isActive
                                      ? 'bg-[#16A34A]'
                                      : 'bg-slate-500'
                              }`}
                            >
                              {expired ? 'Expired' : upcoming ? 'Upcoming' : isActive ? 'Active' : 'Ready'}
                            </span>
                          </td>
                          <td className="px-3 py-4 text-center">
                            <button
                              type="button"
                              onClick={() => setBannerTargetId(t.id)}
                              title="View / Upload Tournament Banner"
                              aria-label={`Banner for ${safeName}`}
                              className={`w-9 h-9 mx-auto rounded-full flex items-center justify-center text-white shadow-xs transition-transform hover:scale-105 cursor-pointer ${
                                upcoming && !t.logoUrl
                                  ? 'bg-[#475569] hover:bg-[#334155]'
                                  : 'bg-[#149C95] hover:bg-[#0F766E]'
                              }`}
                            >
                              <Camera className="w-4 h-4" />
                            </button>
                          </td>
                          <td className="px-3 py-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                if (expired) {
                                  setActionExpiredTourId(t.id);
                                } else {
                                  openEditTournament(t);
                                }
                              }}
                              title={expired ? 'Renew / Manage Expired Tournament' : 'Edit Tournament'}
                              aria-label={`Edit ${safeName}`}
                              className="w-9 h-9 mx-auto rounded-full bg-[#1589EE] hover:bg-[#0284C7] text-white flex items-center justify-center shadow-xs transition-transform hover:scale-105 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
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

        {/* Hidden Banner Upload Input */}
        <input
          ref={bannerInputRef}
          type="file"
          accept="image/*"
          onChange={handleBannerFile}
          className="hidden"
        />

        {/* Banner Preview / Upload Modal */}
        {bannerTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
              <div className="px-4 py-3 bg-[#283593] text-white flex items-center justify-between">
                <h3 className="font-display font-bold text-sm truncate">
                  {bannerTarget.name} · Banner
                </h3>
                <button
                  type="button"
                  onClick={() => setBannerTargetId(null)}
                  className="p-1 text-white/85 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-4">
                <div className="w-full aspect-video rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center overflow-hidden">
                  {bannerTarget.logoUrl ? (
                    <img
                      src={bannerTarget.logoUrl}
                      alt={bannerTarget.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-slate-400 space-y-1">
                      <Camera className="w-8 h-8 mx-auto opacity-60" />
                      <p className="text-xs font-medium">No banner uploaded yet</p>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setBannerTargetId(null)}
                    className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => bannerInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-lg bg-[#149C95] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{bannerTarget.logoUrl ? 'Replace Banner' : 'Upload Banner'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Expired Tournament Action Modal (Renew / Delete) */}
        {actionExpiredTour && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
              <div className="px-4 py-3 bg-[#DC2626] text-white flex items-center justify-between">
                <h3 className="font-display font-bold text-sm truncate">
                  Expired Tournament
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setActionExpiredTourId(null);
                    setDeleteConfirmId(null);
                  }}
                  className="p-1 text-white/85 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">{actionExpiredTour.name}</p>
                  <p className="text-xs text-slate-600">
                    {formatTournamentDatesDisplay(actionExpiredTour)}
                  </p>
                  <p className="text-xs text-red-700 font-medium pt-1">
                    This tournament has expired. Renew it to unlock live scoring &amp; editing, or delete it from the list.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  {deleteConfirmId !== actionExpiredTour.id ? (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(actionExpiredTour.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          handleDeleteTournament(actionExpiredTour.id);
                          setActionExpiredTourId(null);
                        }}
                        className="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(null)}
                        className="px-2.5 py-2 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = actionExpiredTour;
                      setActionExpiredTourId(null);
                      openRenewTournament(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-extrabold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Renew (₹{HOSTING_PRICE_PER_DAY_INR}/Day)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Floating Circular Blue + Create Tournament Button (matches screenshot) */}
        <button
          type="button"
          onClick={openCreateTournament}
          aria-label="Create Tournament"
          title="Create Tournament"
          className="fixed bottom-6 right-6 z-30 w-14 h-14 rounded-full bg-[#1589EE] hover:bg-[#0284C7] text-white shadow-xl flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
        >
          <Plus className="w-7 h-7" strokeWidth={2.5} />
        </button>

        {/* Create / Edit Tournament Modal */}
        {modalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/55 overflow-y-auto"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleSaveTournament}
              className="w-full max-w-xl rounded-xl bg-white border border-orange-200 shadow-2xl overflow-hidden my-auto"
            >
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 wo-header text-white flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-white tracking-wide">
                  {editingId ? 'Edit Tournament' : 'Create Tournament'}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="p-1 rounded text-white/90 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-7 py-4 sm:py-5 space-y-4 sm:space-y-5 max-h-[82vh] overflow-y-auto bg-white">
                {tFormError && (
                  <div
                    role="alert"
                    className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{toSafeText(tFormError, 'Something went wrong.')}</span>
                  </div>
                )}

                {/* Row 1: Name | Short Name (Matches Video 0:00) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={tName}
                      onChange={(e) => setTName(e.target.value)}
                      placeholder="Enter tournament name"
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Short Name
                    </label>
                    <input
                      type="text"
                      value={tShort}
                      onChange={(e) => setTShort(e.target.value)}
                      placeholder="e.g. SPL 2026"
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Row 2: Place / Ground + Select Multiple Tournament Dates Calendar (Video 0:04–0:09) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Place / Ground *
                    </label>
                    <input
                      type="text"
                      required
                      value={tVenue}
                      onChange={(e) => setTVenue(e.target.value)}
                      placeholder="Enter ground or city"
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mb-1">
                      <span>{editingId ? 'Tournament Dates (Locked)' : 'Select Multiple Tournament Dates'}</span>
                      {editingId && <Lock className="w-3 h-3 text-amber-600 shrink-0" aria-hidden="true" />}
                    </label>
                    <button
                      type="button"
                      disabled={Boolean(editingId)}
                      onClick={() => {
                        if (!editingId) setCalendarOpen(true);
                      }}
                      className={`w-full text-left flex items-center justify-between gap-2 bg-transparent border-0 border-b border-slate-300 py-1.5 text-sm text-slate-900 focus:outline-none ${
                        editingId
                          ? 'opacity-70 cursor-not-allowed'
                          : 'hover:border-[#FF8C00] focus:border-b-2 focus:border-[#FF8C00] cursor-pointer'
                      }`}
                    >
                      <span className="truncate font-medium">
                        {tSelectedDates.length > 0
                          ? tSelectedDates.map((d) => formatSingleDateHuman(d)).join(', ')
                          : 'Tap to pick dates'}
                      </span>
                      {editingId ? (
                        <Lock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                      ) : (
                        <Calendar className="w-4 h-4 text-[#00897B] shrink-0" aria-hidden="true" />
                      )}
                    </button>
                    {tSelectedDates.length > 0 && (() => {
                      const sorted = normalizeTournamentDates(tSelectedDates);
                      const firstD = sorted[0];
                      const lastD = sorted[sorted.length - 1];
                      const todayStr = getTodayLocalDateStr(liveNowDate);
                      const previewPending = Boolean(firstD && firstD > todayStr);
                      const previewExpired = Boolean(lastD && lastD < todayStr);
                      return (
                        <div className="mt-2 space-y-1.5">
                          <div className="flex flex-wrap gap-1.5">
                            {tSelectedDates.map((d) => (
                              <span
                                key={d}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-[11px] font-semibold text-teal-800"
                              >
                                <span>{formatSingleDateHuman(d)}</span>
                                {!editingId && tSelectedDates.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSingleDate(d)}
                                    aria-label={`Remove ${formatSingleDateHuman(d)}`}
                                    className="text-teal-500 hover:text-red-600"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </span>
                            ))}
                          </div>
                          {firstD && lastD && (
                            <p
                              className={`text-[11px] font-semibold ${
                                previewExpired
                                  ? 'text-red-600'
                                  : previewPending
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {previewExpired
                                ? `Selected date(s) already ended (${formatSingleDateHuman(lastD)})`
                                : previewPending
                                  ? `Status: Pending until ${formatSingleDateHuman(firstD)} · Expires after ${formatSingleDateHuman(lastD)}`
                                  : `Status: Active today · Expires after ${formatSingleDateHuman(lastD)}`}
                            </p>
                          )}
                          {editingId && (
                            <p className="text-[11px] font-semibold text-amber-700 flex items-center gap-1">
                              <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>
                                Dates are locked to your unlocked plan ({Number(tDaysInput) || tSelectedDates.length}{' '}
                                {(Number(tDaysInput) || tSelectedDates.length) === 1 ? 'Day' : 'Days'}). Use Extend to add more days.
                              </span>
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Row 3: Total Teams | Tournament Days | Teams In Pool (Matches Video 0:00) */}
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Total Teams
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={128}
                      value={tTotalTeams}
                      onChange={(e) => setTTotalTeams(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 tabular-nums focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 mb-1">
                      <span>{editingId ? 'Unlocked Days' : 'Tournament Days'}</span>
                      {editingId && <Lock className="w-3 h-3 text-amber-600 shrink-0" aria-hidden="true" />}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      disabled={Boolean(editingId)}
                      readOnly={Boolean(editingId)}
                      value={editingId ? Number(tDaysInput) || tSelectedDates.length || 1 : tSelectedDates.length || Number(tDaysInput) || 1}
                      onChange={(e) => handleValidityDaysChange(Number(e.target.value) || 1)}
                      className={`w-full bg-transparent border-0 border-b border-slate-300 py-1.5 text-sm text-slate-900 tabular-nums focus:outline-none ${
                        editingId
                          ? 'opacity-70 cursor-not-allowed'
                          : 'focus:border-b-2 focus:border-[#FF8C00]'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Teams In Pool
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={64}
                      value={tTeamsInPool}
                      onChange={(e) => setTTeamsInPool(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 tabular-nums focus:outline-none"
                    />
                  </div>
                </div>

                {/* Row 4: Match Type | Tournament Type (Matches Video 0:11–0:22) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Match Type
                    </label>
                    <select
                      value={tMatchType}
                      onChange={(e) =>
                        setTMatchType(e.target.value as 'Day' | 'Night' | 'Day-Night')
                      }
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 focus:outline-none"
                    >
                      <option value="Day">Day</option>
                      <option value="Night">Night</option>
                      <option value="Day-Night">Day-Night</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Tournament Type
                    </label>
                    <select
                      value={tType}
                      onChange={(e) => setTType(e.target.value as TournamentType)}
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 focus:outline-none"
                    >
                      {TOURNAMENT_TYPES.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Row 5: Wagon Wheel & Quick Add Player Props Toggles (Matches Video 0:00) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tWagonWheel}
                    onClick={() => setTWagonWheel((v) => !v)}
                    className="flex items-center justify-between gap-3 py-1.5 text-left cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-slate-700">
                      Do you want WAGON WHEEL?
                    </span>
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                        tWagonWheel ? 'bg-[#00897B]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
                          tWagonWheel ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={tQuickAddProps}
                    onClick={() => setTQuickAddProps((v) => !v)}
                    className="flex items-center justify-between gap-3 py-1.5 text-left cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-slate-700">
                      Do you want Quick Add Player Props?
                    </span>
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                        tQuickAddProps ? 'bg-[#00897B]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
                          tQuickAddProps ? 'translate-x-4.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {/* Row 6: Compact Overs / Ball / Format / Logo (preserves existing scoring options) */}
                <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3.5 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Overs *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={tOvers}
                      onChange={(e) => setTOvers(e.target.value)}
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 tabular-nums focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Ball Type
                    </label>
                    <select
                      value={tBallType}
                      onChange={(e) => setTBallType(e.target.value as BallType)}
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 focus:outline-none"
                    >
                      {BALL_TYPES.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Format
                    </label>
                    <select
                      value={tFormat}
                      onChange={(e) => setTFormat(e.target.value as MatchFormat)}
                      className="w-full bg-transparent border-0 border-b border-slate-300 focus:border-b-2 focus:border-[#FF8C00] py-1.5 text-sm text-slate-900 focus:outline-none"
                    >
                      {MATCH_FORMATS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pb-1">
                    {tLogoUrl ? (
                      <img
                        src={tLogoUrl}
                        alt="Logo"
                        className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
                        <Camera className="w-3.5 h-3.5" />
                      </div>
                    )}
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="text-[11px] font-bold text-[#EA580C] hover:underline whitespace-nowrap"
                    >
                      {tLogoUrl ? 'Change' : 'Logo'}
                    </button>
                  </div>
                </div>
              </div>

              {!editingId && (
                <div className="mx-6 mb-1 rounded-xl bg-white/10 border border-white/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-white/90">
                    <span className="font-bold text-white">
                      {selectedDaysCount} {selectedDaysCount === 1 ? 'Day' : 'Days'} Selected
                    </span>
                    <span className="mx-2 text-white/50">×</span>
                    <span className="font-mono font-bold text-amber-300">
                      ₹{HOSTING_PRICE_PER_DAY_INR}/Day
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
                      Total Payable
                    </span>
                    <span className="font-mono text-lg font-black text-amber-300 tabular-nums">
                      ₹{totalHostingAmountInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              )}

              <div className="px-6 py-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                {editingId ? (
                  <div className="flex items-center gap-2">
                    {(() => {
                      const editingTour = state.tournaments.find((t) => t.id === editingId);
                      if (!editingTour) return null;
                      return (
                        <>
                          {deleteConfirmId !== editingTour.id ? (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(editingTour.id)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  handleDeleteTournament(editingTour.id);
                                  setModalOpen(false);
                                }}
                                className="px-2.5 py-2 rounded-md bg-red-600 text-white text-xs font-bold cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="px-2.5 py-2 rounded-md bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                          {getTournamentExpiresAtMs(editingTour) !== null && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalOpen(false);
                                openRenewTournament(editingTour);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Extend</span>
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </div>
                ) : (
                  <div />
                )}
                <button
                  type="submit"
                  disabled={savingTournament}
                  className="px-8 py-2.5 rounded-md wo-btn-primary disabled:opacity-55 text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 shadow-md cursor-pointer mx-auto sm:mx-0"
                >
                  {savingTournament && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {savingTournament
                      ? 'Saving...'
                      : editingId
                        ? 'Save Changes'
                        : `Pay ₹${totalHostingAmountInr.toLocaleString('en-IN')} & Create`}
                  </span>
                </button>
              </div>
            </form>

            <MultiDateCalendarModal
              open={!editingId && calendarOpen}
              selectedDates={tSelectedDates}
              onCancel={() => setCalendarOpen(false)}
              onConfirm={(dates) => {
                if (editingId) {
                  setCalendarOpen(false);
                  return;
                }
                const normalized = normalizeTournamentDates(dates);
                setTSelectedDates(normalized);
                if (normalized.length > 0) {
                  setTStartDate(normalized[0]);
                  setTEndDate(normalized[normalized.length - 1]);
                  setTDaysInput(String(normalized.length));
                }
                setCalendarOpen(false);
              }}
            />
          </div>
        )}

        {/* Direct Razorpay Payment Modal (Renew / Top-Up) */}
        <TournamentPaymentModal
          open={paymentModalOpen}
          mode={paymentModalMode}
          tournamentName={
            paymentModalMode === 'create'
              ? pendingCreateDraft?.name
              : paymentModalMode === 'renew'
                ? renewTargetTournament?.name
                : undefined
          }
          scopeKey={
            paymentModalMode === 'renew' && renewTargetTournament
              ? `renew:${renewTargetTournament.id}`
              : paymentModalMode === 'create'
                ? `create:${pendingCreateDraft?.name || 'new'}`
                : 'quota:topup'
          }
          initialTicketsCount={paymentModalDays}
          allowTicketCountChange
          customerEmail={state.user.userEmail}
          customerMobile={state.user.userMobile}
          customerName={state.user.userName}
          onClose={() => {
            setPaymentModalOpen(false);
            setPendingCreateDraft(null);
            setRenewTargetTournament(null);
          }}
          onPaymentVerified={(nextBalance, details) => {
            void handlePaymentModalVerified(nextBalance, details);
          }}
        />
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: TOURNAMENT GROUPS (WITH GROUP-WISE MATCHES & POINTS TABLE)
  // =========================================================================
  if (mode === 'tournament-groups') {
    const tourGroups = state.groups.filter((g) => g.tournamentId === effectiveTourId);
    const tourTeams = state.teams.filter((t) => t.tournamentId === effectiveTourId);
    const activeGroup =
      tourGroups.find((g) => g.id === selectedGroupViewId) ?? tourGroups[0];
    const allPoints = computePointTableRows(state, effectiveTourId);

    const openCreateGroup = () => {
      if (isEffectiveTourExpired) {
        onToast(TOURNAMENT_EXPIRED_MESSAGE);
        return;
      }
      setEditingGroupId(null);
      setGroupName(`Group ${String.fromCharCode(65 + tourGroups.length)}`);
      setGroupTeamIds([]);
      setGroupModalOpen(true);
    };

    const openEditGroup = (g: TournamentGroup) => {
      if (isEffectiveTourExpired) {
        onToast(TOURNAMENT_EXPIRED_MESSAGE);
        return;
      }
      setEditingGroupId(g.id);
      setGroupName(g.name);
      setGroupTeamIds([...g.teamIds]);
      setGroupModalOpen(true);
    };

    const toggleTeamInForm = (teamId: string) => {
      setGroupTeamIds((prev) =>
        prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
      );
    };

    const handleSaveGroup = (e: FormEvent) => {
      e.preventDefault();
      if (isEffectiveTourExpired) {
        onToast(TOURNAMENT_EXPIRED_MESSAGE);
        setGroupModalOpen(false);
        return;
      }
      if (!effectiveTourId || !groupName.trim()) return;
      if (editingGroupId) {
        updateState((prev) => ({
          ...prev,
          groups: (Array.isArray(prev.groups) ? prev.groups : []).map((g) =>
            g.id === editingGroupId
              ? { ...g, name: groupName.trim(), teamIds: groupTeamIds }
              : g
          ),
        }));
        onToast(`Group "${groupName.trim()}" updated.`);
      } else {
        const newGrp: TournamentGroup = {
          id: `grp_${Date.now()}`,
          tournamentId: effectiveTourId,
          name: groupName.trim(),
          teamIds: groupTeamIds,
        };
        updateState((prev) => ({
          ...prev,
          groups: [...prev.groups, newGrp],
        }));
        setSelectedGroupViewId(newGrp.id);
        onToast(`Group "${newGrp.name}" created.`);
      }
      setGroupModalOpen(false);
    };

    const handleDeleteGroup = (id: string) => {
      if (isEffectiveTourExpired) {
        onToast(TOURNAMENT_EXPIRED_MESSAGE);
        return;
      }
      updateState((prev) => ({
        ...prev,
        groups: prev.groups.filter((g) => g.id !== id),
      }));
      onToast('Group deleted.');
    };

    const groupMatches = activeGroup
      ? state.matches.filter(
          (m) =>
            m.tournamentId === effectiveTourId &&
            (m.groupId === activeGroup.id ||
              (activeGroup.teamIds.includes(m.team1Id) &&
                activeGroup.teamIds.includes(m.team2Id)))
        )
      : [];

    const groupPoints = activeGroup
      ? allPoints.filter((r) => activeGroup.teamIds.includes(r.teamId))
      : [];

    const teamMap = new Map(state.teams.map((t) => [t.id, t]));

    return (
      <div className="space-y-5">
        <div className="rounded-xl bg-white border border-slate-200 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 w-full sm:w-auto">
            <label className="text-xs font-semibold text-slate-600 shrink-0">Tournament:</label>
            <select
              value={effectiveTourId}
              onChange={(e) => setSelectedTourId(e.target.value)}
              className="w-full sm:w-auto sm:min-w-[220px] max-w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900"
            >
              {activeOnlyTournaments.length === 0 && <option value="">No active tournament</option>}
              {activeOnlyTournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={!effectiveTourId || isEffectiveTourExpired}
            onClick={openCreateGroup}
            title={isEffectiveTourExpired ? TOURNAMENT_EXPIRED_MESSAGE : 'Create group'}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg wo-btn-primary disabled:opacity-50 disabled:cursor-not-allowed text-xs font-extrabold uppercase tracking-wider whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            <span>CREATE GROUP</span>
          </button>
        </div>

        {!effectiveTourId ? (
          <div className="rounded-xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
            Create a Tournament first to organize Tournament Groups.
          </div>
        ) : tourGroups.length === 0 ? (
          <div className="rounded-xl bg-white border border-slate-200 p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              No groups created for this tournament yet.
            </p>
            {!isEffectiveTourExpired && (
              <button
                type="button"
                onClick={openCreateGroup}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Group</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {tourGroups.map((g) => {
                const isSelected = activeGroup?.id === g.id;
                const assignedTeams = tourTeams.filter((tm) => g.teamIds.includes(tm.id));
                return (
                  <div
                    key={g.id}
                    onClick={() => setSelectedGroupViewId(g.id)}
                    className={`cursor-pointer rounded-xl bg-white border p-4 space-y-3 transition-colors shadow-xs ${
                      isSelected ? 'border-[#FF8C00] ring-1 ring-[#FF8C00]' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-base text-slate-900">{g.name}</h3>
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditGroup(g)}
                          className="p-1.5 rounded-md bg-[#FFF3E0] hover:bg-orange-100 text-[#E87500]"
                          aria-label={`Edit ${g.name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(g.id)}
                          className="p-1.5 rounded-md bg-red-50 hover:bg-red-100 text-red-600"
                          aria-label={`Delete ${g.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500">
                      {assignedTeams.length} assigned team{assignedTeams.length === 1 ? '' : 's'}
                    </p>

                    <div className="space-y-1">
                      {assignedTeams.length === 0 ? (
                        <p className="text-xs text-slate-400">No teams assigned yet.</p>
                      ) : (
                        assignedTeams.map((tm) => (
                          <div
                            key={tm.id}
                            className="text-xs font-medium text-slate-700 flex items-center justify-between py-1 border-t border-slate-100"
                          >
                            <span>{tm.name}</span>
                            <span className="font-mono text-slate-500">{tm.shortName}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Group Points Table & Matches */}
            {activeGroup && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                    <h4 className="font-display font-bold text-sm text-slate-900">
                      {activeGroup.name} · Points Table
                    </h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 text-left">Team</th>
                          <th className="px-2 py-2 text-right">P</th>
                          <th className="px-2 py-2 text-right">W</th>
                          <th className="px-2 py-2 text-right">L</th>
                          <th className="px-2 py-2 text-right">Pts</th>
                          <th className="px-3 py-2 text-right">NRR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {groupPoints.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                              Assign teams to this group to view standings.
                            </td>
                          </tr>
                        ) : (
                          groupPoints.map((row) => (
                            <tr key={row.teamId}>
                              <td className="px-3 py-2 font-semibold text-slate-900">
                                {row.teamName}
                              </td>
                              <td className="px-2 py-2 text-right">{row.played}</td>
                              <td className="px-2 py-2 text-right">{row.won}</td>
                              <td className="px-2 py-2 text-right">{row.lost}</td>
                              <td className="px-2 py-2 text-right font-bold text-[#FF8C00]">
                                {row.points}
                              </td>
                              <td className="px-3 py-2 text-right font-mono">
                                {row.nrr >= 0 ? `+${row.nrr.toFixed(3)}` : row.nrr.toFixed(3)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                    <h4 className="font-display font-bold text-sm text-slate-900">
                      {activeGroup.name} · Group Matches ({groupMatches.length})
                    </h4>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {groupMatches.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-400">
                        No matches scheduled in {activeGroup.name} yet.
                      </p>
                    ) : (
                      groupMatches.map((m) => {
                        const t1 = teamMap.get(m.team1Id);
                        const t2 = teamMap.get(m.team2Id);
                        const isBlocked = isEffectiveTourExpired;
                        const lockMsg = TOURNAMENT_EXPIRED_MESSAGE;
                        return (
                          <div
                            key={m.id}
                            className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {t1?.shortName || 'Team A'} vs {t2?.shortName || 'Team B'} ·{' '}
                                {m.matchLabel}
                              </p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {m.innings[0].runs}/{m.innings[0].wickets} (
                                {formatOvers(m.innings[0].legalBalls)}) · {m.resultText}
                              </p>
                            </div>
                            {onOpenScoring &&
                              (isBlocked ? (
                                <button
                                  type="button"
                                  onClick={() => onToast(lockMsg)}
                                  title={lockMsg}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold shrink-0 cursor-not-allowed bg-red-100 text-red-700"
                                >
                                  <Lock className="w-3 h-3" aria-hidden="true" />
                                  Expired
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onOpenScoring(m.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md wo-btn-primary text-[11px] font-bold shrink-0"
                                >
                                  <Play className="w-3 h-3" />
                                  Score
                                </button>
                              ))}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {groupModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/55 overflow-y-auto"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleSaveGroup}
              className="w-full max-w-md rounded-xl bg-white border border-orange-200 overflow-hidden shadow-2xl"
            >
              <div className="px-5 py-4 wo-header text-white flex items-center justify-between">
                <h3 className="font-display font-bold text-base text-white tracking-wide">
                  {editingGroupId ? 'Edit Group' : 'Create Group'}
                </h3>
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="p-1 text-white/90 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Group Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="e.g. Group A"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Assign Teams ({groupTeamIds.length} selected)
                  </label>
                  {tourTeams.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      No teams registered in this tournament yet.
                    </p>
                  ) : (
                    <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                      {tourTeams.map((tm) => (
                        <label
                          key={tm.id}
                          className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={groupTeamIds.includes(tm.id)}
                            onChange={() => toggleTeamInForm(tm.id)}
                            className="rounded border-slate-300 text-[#FF8C00]"
                          />
                          <span className="font-semibold text-slate-800">{tm.name}</span>
                          <span className="font-mono text-slate-400 ml-auto">{tm.shortName}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg wo-btn-primary text-xs font-extrabold uppercase tracking-wider"
                >
                  Save Group
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: TOURNAMENT TEAMS (ONLY TEAMS BELONGING TO SELECTED TOURNAMENT)
  // =========================================================================
  const tourTeams = state.teams.filter((tm) => {
    if (effectiveTourId && tm.tournamentId !== effectiveTourId) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      tm.name.toLowerCase().includes(q) ||
      tm.shortName.toLowerCase().includes(q) ||
      tm.place.toLowerCase().includes(q)
    );
  });
  const tourGroups = state.groups.filter((g) => g.tournamentId === effectiveTourId);

  const assignTeamToGroup = (teamId: string, nextGroupId: string) => {
    if (isEffectiveTourExpired) {
      onToast(TOURNAMENT_EXPIRED_MESSAGE);
      return;
    }
    updateState((prev) => ({
      ...prev,
      groups: (Array.isArray(prev.groups) ? prev.groups : []).map((g) => {
        if (g.tournamentId !== effectiveTourId) return g;
        const without = (Array.isArray(g.teamIds) ? g.teamIds : []).filter((id) => id !== teamId);
        if (g.id === nextGroupId) {
          return { ...g, teamIds: [...without, teamId] };
        }
        return { ...g, teamIds: without };
      }),
    }));
    onToast('Team group assignment updated.');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-white border border-slate-200 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 flex-1 w-full">
          <select
            value={effectiveTourId}
            onChange={(e) => setSelectedTourId(e.target.value)}
            className="w-full sm:w-auto sm:min-w-[200px] max-w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900"
          >
            {activeOnlyTournaments.length === 0 && <option value="">No active tournament</option>}
            {activeOnlyTournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search teams in selected tournament..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-[#FF8C00] focus:bg-white focus:outline-none text-sm"
            />
          </div>
        </div>
      </div>

      {!effectiveTourId || tourTeams.length === 0 ? (
        <div className="rounded-xl bg-white border border-slate-200 p-10 text-center space-y-2 shadow-xs">
          <Users className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            No teams assigned to this tournament yet.
          </p>
          <p className="text-xs text-slate-500">
            Go to TEAM in the sidebar and click CREATE TEAM to add teams to this tournament.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Mobile Tournament Teams Cards */}
          <div className="md:hidden space-y-2.5">
            {tourTeams.map((tm) => {
              const currentGrp = tourGroups.find((g) => g.teamIds.includes(tm.id));
              return (
                <div
                  key={`mobile-${tm.id}`}
                  className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-2.5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display font-bold text-sm text-slate-900 truncate">
                      {tm.name}
                    </p>
                    <span className="font-mono text-xs font-bold text-slate-600 shrink-0">
                      {tm.shortName}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {tm.place || 'No venue'} · {Array.isArray(tm.players) ? tm.players.length : 0} players
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-600">Assigned Group</span>
                    <select
                      value={currentGrp?.id || ''}
                      disabled={isEffectiveTourExpired}
                      onChange={(e) => assignTeamToGroup(tm.id, e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-xs text-slate-800 max-w-[180px]"
                    >
                      <option value="">Unassigned</option>
                      {tourGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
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
                    <th className="px-4 py-3">Team</th>
                    <th className="px-4 py-3">Short Name</th>
                    <th className="px-4 py-3">Place</th>
                    <th className="px-4 py-3">Squad Size</th>
                    <th className="px-4 py-3">Assigned Group</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tourTeams.map((tm) => {
                    const currentGrp = tourGroups.find((g) => g.teamIds.includes(tm.id));
                    return (
                      <tr key={tm.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">{tm.name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600">
                          {tm.shortName}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{tm.place || '—'}</td>
                        <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-700">
                          {Array.isArray(tm.players) ? tm.players.length : 0} players
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={currentGrp?.id || ''}
                            disabled={isEffectiveTourExpired}
                            onChange={(e) => assignTeamToGroup(tm.id, e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-400 text-xs text-slate-800"
                          >
                            <option value="">Unassigned</option>
                            {tourGroups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name}
                              </option>
                            ))}
                          </select>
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
    </div>
  );
}
