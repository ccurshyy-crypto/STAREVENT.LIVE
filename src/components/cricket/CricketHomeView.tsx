import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  CreditCard,
  Palette,
  Radio,
  Trophy,
  Tv,
  Users,
} from 'lucide-react';
import {
  formatCountdownFromExpiresAt,
  getThemePalette,
  getTournamentExpiresAtMs,
} from '../../data/cricketSampleData';
import {
  formatPaymentDateLong,
  TOURNAMENT_TICKET_PRICE_INR,
  useTournamentQuota,
} from '../../lib/tournamentQuota';
import {
  isThemeUnlockedInStatus,
  useWorldCupServerUnlock,
} from '../../lib/worldCupUnlock';
import { CricketSuiteState, SidebarRoute } from '../../types/cricketSuite';
import { toSafeNumber, toSafeText } from '../../lib/safeRender';
import { ObsVmixLinkPanel } from './ObsVmixLinkPanel';

interface CricketHomeViewProps {
  state: CricketSuiteState;
  overlayUrl: string;
  onCopyOverlayUrl: (url?: string, label?: string) => void;
  onNavigate: (route: SidebarRoute) => void;
  onOpenOnlinePayment?: () => void;
}

export function CricketHomeView({
  state,
  overlayUrl,
  onCopyOverlayUrl,
  onNavigate,
  onOpenOnlinePayment,
}: CricketHomeViewProps) {
  const { status: worldCupStatus } = useWorldCupServerUnlock();
  const { quota } = useTournamentQuota();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const activeTournament =
    state.tournaments.find((t) => t.id === state.activeTournamentId) ?? state.tournaments[0];

  const effectiveExpiresAt = useMemo(() => {
    const passExpMs = state.user.tournamentPassExpiresAt
      ? Date.parse(state.user.tournamentPassExpiresAt)
      : NaN;
    const tourExpMs = getTournamentExpiresAtMs(activeTournament);
    if (Number.isFinite(passExpMs) && tourExpMs !== null) {
      return new Date(Math.max(passExpMs, tourExpMs)).toISOString();
    }
    if (Number.isFinite(passExpMs)) return state.user.tournamentPassExpiresAt!;
    if (tourExpMs !== null) return new Date(tourExpMs).toISOString();
    return null;
  }, [state.user.tournamentPassExpiresAt, activeTournament]);

  const validityCountdown = useMemo(
    () => formatCountdownFromExpiresAt(effectiveExpiresAt, nowMs),
    [effectiveExpiresAt, nowMs]
  );

  useEffect(() => {
    const tickMs =
      validityCountdown.hasExpiry &&
      !validityCountdown.isExpired &&
      validityCountdown.remainingMs <= 60 * 60 * 1000
        ? 1000
        : 15_000;
    const timer = window.setInterval(() => setNowMs(Date.now()), tickMs);
    return () => window.clearInterval(timer);
  }, [validityCountdown.hasExpiry, validityCountdown.isExpired, validityCountdown.remainingMs]);

  const effectiveThemeId = isThemeUnlockedInStatus(state.user.userTheme, worldCupStatus)
    ? state.user.userTheme
    : 'tata-ipl-2022';
  const activeTheme = getThemePalette(effectiveThemeId, state.user.customThemeColors);
  const displayBalanceDays = Math.max(
    toSafeNumber(quota.balanceTickets, 0),
    toSafeNumber(state.user.balanceTournaments, 0)
  );

  const rows: Array<{ label: string; value: string; highlight?: 'active' | 'expired' }> = [
    { label: 'User Name', value: toSafeText(state.user.userName, '—') },
    { label: 'User Email', value: toSafeText(state.user.userEmail, '—') },
    { label: 'User Mobile No.', value: toSafeText(state.user.userMobile, '—') },
    { label: 'Selected Overlay Theme', value: toSafeText(activeTheme.name, 'Default') },
    {
      label: 'Subscription / Pass Start',
      value: state.user.tournamentPassCreatedAt
        ? formatPaymentDateLong(state.user.tournamentPassCreatedAt)
        : toSafeText(state.user.subscriptionStartDate, '—'),
    },
    {
      label: 'Subscription / Pass End',
      value: effectiveExpiresAt
        ? formatPaymentDateLong(effectiveExpiresAt)
        : toSafeText(state.user.subscriptionEndDate, '—'),
    },
    {
      label: 'Live Validity Countdown',
      value: validityCountdown.hasExpiry
        ? validityCountdown.label
        : `${displayBalanceDays} Day${displayBalanceDays === 1 ? '' : 's'} balance`,
      highlight: validityCountdown.isExpired
        ? 'expired'
        : validityCountdown.hasExpiry
          ? 'active'
          : undefined,
    },
    { label: 'Total Tournaments', value: String(state.tournaments.length) },
    { label: 'Total Teams', value: String(state.teams.length) },
    { label: 'Total Matches', value: String(state.matches.length) },
    { label: 'Plan Name', value: `₹${TOURNAMENT_TICKET_PRICE_INR} / Day Tournament Pass` },
    { label: 'Tournament Days Balance', value: `${displayBalanceDays} Day${displayBalanceDays === 1 ? '' : 's'}` },
  ];

  const steps: Array<{
    step: string;
    title: string;
    done: boolean;
    route: SidebarRoute;
    cta: string;
  }> = [
    {
      step: '01',
      title: 'Create Tournament',
      done: state.tournaments.length > 0,
      route: 'tournament',
      cta: state.tournaments.length > 0 ? 'Manage' : 'Create Tournament',
    },
    {
      step: '02',
      title: 'Create Teams & Add Players',
      done: state.teams.length >= 2,
      route: 'team',
      cta: state.teams.length > 0 ? 'Manage Teams' : 'Create Team',
    },
    {
      step: '03',
      title: 'Create Match & Score Live',
      done: state.matches.length > 0,
      route: 'match',
      cta: state.matches.length > 0 ? 'Open Matches' : 'Create Match',
    },
    {
      step: '04',
      title: 'Control OBS / vMix Scoreboard Overlay',
      done: state.matches.length > 0,
      route: 'overlay',
      cta: 'Open Overlay Control',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('tournament')}
          className="text-left rounded-xl bg-white border border-slate-200 hover:border-[#FF8C00] p-4 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tournaments</span>
            <Trophy className="w-4 h-4 text-[#FF8C00]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {state.tournaments.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('team')}
          className="text-left rounded-xl bg-white border border-slate-200 hover:border-[#FF8C00] p-4 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Teams</span>
            <Users className="w-4 h-4 text-[#FF8C00]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {state.teams.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('match')}
          className="text-left rounded-xl bg-white border border-slate-200 hover:border-[#FF8C00] p-4 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Matches</span>
            <Radio className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {state.matches.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('theme')}
          className="text-left rounded-xl bg-white border border-slate-200 hover:border-[#FF8C00] p-4 transition-colors shadow-xs"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Broadcast Theme</span>
            <Palette className="w-4 h-4 text-[#FF8C00]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-sm font-bold text-slate-900 truncate">
            {activeTheme.name}
          </p>
        </button>
      </div>

      {/* Tournament Setup Workflow Strip */}
      <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              Quick Tournament Workflow
            </h2>
            <p className="text-xs text-slate-500">
              Start fresh — only tournaments, teams, players, and matches you create will appear.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('overlay')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg wo-btn-primary text-xs font-bold whitespace-nowrap"
          >
            <Tv className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Scoreboard Overlay Control</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {steps.map((s) => (
            <div
              key={s.step}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-[#FF8C00]">Step {s.step}</span>
                  <span
                    className={`font-semibold ${
                      s.done ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  >
                    {s.done ? 'Ready' : 'Pending'}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">{s.title}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(s.route)}
                className="inline-flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-[#FFF3E0] border border-slate-200 hover:border-[#FF8C00]/60 text-xs font-bold text-[#FF8C00] transition-colors"
              >
                <span>{s.cta}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* User Details & Public OBS / vMix Overlay Link Card */}
      <div className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base text-slate-900">
            Account &amp; OBS / vMix Output Details
          </h2>
          <div className="flex items-center gap-2">
            {onOpenOnlinePayment && (
              <button
                type="button"
                onClick={onOpenOnlinePayment}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-extrabold uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                <span>MAKE PAYMENT (₹{TOURNAMENT_TICKET_PRICE_INR}/Day)</span>
              </button>
            )}
            <span className="font-mono text-xs font-semibold text-slate-600">
              UID: {state.uid}
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {rows.map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-5 py-3 hover:bg-slate-50/70 transition-colors"
            >
              <div className="sm:col-span-4 text-xs sm:text-sm font-medium text-slate-500">
                {row.label}
              </div>
              <div className="sm:col-span-8 text-sm font-semibold text-slate-900 break-words tabular-nums">
                {row.highlight ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-extrabold border ${
                      row.highlight === 'expired'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{row.value}</span>
                  </span>
                ) : (
                  row.value
                )}
              </div>
            </div>
          ))}

          {/* Public OBS / vMix Overlay Link Section */}
          <div className="px-5 py-4 bg-[#FFF3E0]/55">
            <ObsVmixLinkPanel
              baseOverlayUrl={overlayUrl}
              onCopyUrl={(url, label) => onCopyOverlayUrl(url, label)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
