import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  LayoutDashboard,
  ListChecks,
  Loader2,
  ReceiptText,
  RefreshCw,
  SendHorizontal,
  ShieldCheck,
  Tv,
  UserCircle,
} from 'lucide-react';
import { useOverlayAccess } from '../../context/OverlayAccessContext';
import {
  expandDateRange,
  formatCountdownFromExpiresAt,
  getTodayLocalDateStr,
  getTournamentExpiresAtMs,
} from '../../data/cricketSampleData';
import type { CloudSaveResult } from '../../hooks/useCricketSuiteStore';
import {
  launchRazorpayTournamentCheckout,
  type VerifiedRazorpayTournamentPayment,
} from '../../lib/razorpayTournamentCheckout';
import {
  clampTournamentDays,
  formatPaymentDateLong,
  TOURNAMENT_MAX_DAYS,
  TOURNAMENT_MIN_DAYS,
  TOURNAMENT_TICKET_PRICE_INR,
  useTournamentQuota,
} from '../../lib/tournamentQuota';
import { CricketSuiteState } from '../../types/cricketSuite';
import { toSafeErrorMessage, toSafeNumber, toSafeText } from '../../lib/safeRender';

export type AccountSectionTab = 'dashboard' | 'online-payment' | 'user-plans' | 'tickets-usage';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAY_OPTIONS = Array.from(
  { length: TOURNAMENT_MAX_DAYS - TOURNAMENT_MIN_DAYS + 1 },
  (_, idx) => TOURNAMENT_MIN_DAYS + idx
);

interface UserAccountBillingViewProps {
  state: CricketSuiteState;
  initialTab?: AccountSectionTab;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onOpenScoringPanel?: () => void;
  onFlushCloudSave?: () => Promise<CloudSaveResult>;
  onToast: (msg: string) => void;
}

export function UserAccountBillingView({
  state,
  initialTab = 'dashboard',
  updateState,
  onOpenScoringPanel,
  onFlushCloudSave,
  onToast,
}: UserAccountBillingViewProps) {
  const { getPaymentAuthHeaders } = useOverlayAccess();
  const { quota, refresh } = useTournamentQuota();
  const [activeTab, setActiveTab] = useState<AccountSectionTab>(initialTab);
  const [selectedDays, setSelectedDays] = useState<number>(1);
  const [checkoutStatus, setCheckoutStatus] = useState<
    'idle' | 'loading' | 'checkout_open' | 'verifying'
  >('idle');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentInfo, setPaymentInfo] = useState<string | null>(null);
  const [lastVerifiedPayment, setLastVerifiedPayment] =
    useState<VerifiedRazorpayTournamentPayment | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const activeTournament =
    state.tournaments.find((t) => t.id === state.activeTournamentId) ?? state.tournaments[0];

  // Resolve the freshest validity expiration across the user's pass & active tournament
  const effectivePassExpiresAt = useMemo(() => {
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

  const passCountdown = useMemo(
    () => formatCountdownFromExpiresAt(effectivePassExpiresAt, nowMs),
    [effectivePassExpiresAt, nowMs]
  );

  // Live countdown ticker for Dashboard & Online Payment validity display
  useEffect(() => {
    const tickMs =
      passCountdown.hasExpiry &&
      !passCountdown.isExpired &&
      passCountdown.remainingMs <= 60 * 60 * 1000
        ? 1000
        : 15_000;
    const timer = window.setInterval(() => setNowMs(Date.now()), tickMs);
    return () => window.clearInterval(timer);
  }, [passCountdown.hasExpiry, passCountdown.isExpired, passCountdown.remainingMs]);

  const unitPrice = quota.pricePerTicketInr || TOURNAMENT_TICKET_PRICE_INR;
  const safeDays = clampTournamentDays(selectedDays, 1);
  const totalPrice = safeDays * unitPrice;

  const remainingDaysCount = useMemo(() => {
    if (passCountdown.hasExpiry) {
      if (passCountdown.isExpired) return 0;
      return Math.max(1, Math.ceil(passCountdown.remainingMs / MS_PER_DAY));
    }
    return Math.max(
      toSafeNumber(quota.balanceTickets, 0),
      toSafeNumber(state.user.balanceTournaments, 0)
    );
  }, [passCountdown, quota.balanceTickets, state.user.balanceTournaments]);

  const displayBalanceDays = Math.max(
    toSafeNumber(quota.balanceTickets, 0),
    toSafeNumber(state.user.balanceTournaments, 0)
  );

  const isPassExpired =
    state.user.tournamentPassStatus === 'expired' ||
    (passCountdown.hasExpiry && passCountdown.isExpired);

  const handleMakePayment = async () => {
    setPaymentError(null);
    setPaymentInfo(null);

    await launchRazorpayTournamentCheckout({
      selectedDays: safeDays,
      mode: 'quota',
      tournamentName: activeTournament?.name,
      customerName: state.user.userName,
      customerEmail: state.user.userEmail,
      customerMobile: state.user.userMobile,
      getPaymentAuthHeaders,
      onStatusChange: setCheckoutStatus,
      onDismiss: () => {
        setPaymentInfo('Razorpay checkout was closed before payment completed.');
      },
      onError: (msg) => {
        setPaymentError(msg);
      },
      onSuccess: async (verified) => {
        const paidDays = clampTournamentDays(verified.validDays, safeDays);
        const nowTs = Date.now();
        const existingPassExpMs = state.user.tournamentPassExpiresAt
          ? Date.parse(state.user.tournamentPassExpiresAt)
          : NaN;
        const passBaseMs =
          Number.isFinite(existingPassExpMs) && existingPassExpMs > nowTs
            ? existingPassExpMs
            : Date.parse(verified.createdAt) || nowTs;
        const newPassExpiresAt = new Date(passBaseMs + paidDays * MS_PER_DAY).toISOString();
        const todayStr = getTodayLocalDateStr();
        const newEndDateYmd = new Date(Date.parse(newPassExpiresAt)).toISOString().slice(0, 10);
        const startDateLong = formatPaymentDateLong(verified.createdAt);
        const endDateLong = formatPaymentDateLong(newPassExpiresAt);

        updateState((prev) => {
          const nextBalance = Math.max(
            verified.balanceTickets,
            toSafeNumber(prev.user.balanceTournaments, 0) + paidDays
          );

          // Also immediately unlock/extend the active tournament if present
          const targetTourId = prev.activeTournamentId || prev.tournaments[0]?.id || '';
          const updatedTournaments = prev.tournaments.map((t) => {
            if (t.id !== targetTourId) return t;
            const currentExpMs = getTournamentExpiresAtMs(t);
            const tBaseMs =
              currentExpMs !== null && currentExpMs > nowTs ? currentExpMs : nowTs;
            const nextTourExpiresAt = new Date(tBaseMs + paidDays * MS_PER_DAY).toISOString();
            const nextTourEndYmd = new Date(Date.parse(nextTourExpiresAt))
              .toISOString()
              .slice(0, 10);
            const baseStart =
              t.startDate && t.startDate <= todayStr ? t.startDate : todayStr;
            const extendedDates = expandDateRange(baseStart, nextTourEndYmd, 90);
            return {
              ...t,
              status: 'active' as const,
              isActive: true,
              endDate: nextTourEndYmd,
              tournamentDates: extendedDates.length > 0 ? extendedDates : t.tournamentDates,
              validDays: (t.validDays || 0) + paidDays,
              amountPaid: (t.amountPaid || 0) + verified.amountPaid,
              paymentId: verified.paymentId,
              orderId: verified.orderId,
              expiresAt: nextTourExpiresAt,
            };
          });

          return {
            ...prev,
            user: {
              ...prev.user,
              planName: `₹${unitPrice} / Day Tournament Pass`,
              balanceTournaments: nextBalance,
              subscriptionStartDate: startDateLong,
              subscriptionEndDate: endDateLong,
              tournamentPassValidDays:
                toSafeNumber(prev.user.tournamentPassValidDays, 0) + paidDays,
              tournamentPassCreatedAt: verified.createdAt,
              tournamentPassExpiresAt: newPassExpiresAt,
              tournamentPassPaymentId: verified.paymentId,
              tournamentPassOrderId: verified.orderId,
              tournamentPassAmountPaid:
                toSafeNumber(prev.user.tournamentPassAmountPaid, 0) + verified.amountPaid,
              tournamentPassStatus: 'active',
            },
            tournaments: updatedTournaments,
          };
        });

        setLastVerifiedPayment({
          ...verified,
          expiresAt: newPassExpiresAt,
        });
        setNowMs(Date.now());
        void refresh();

        if (onFlushCloudSave) {
          const cloudRes = await onFlushCloudSave();
          if (!cloudRes.ok && cloudRes.error) {
            onToast(
              `Payment verified (+${paidDays} Day${paidDays > 1 ? 's' : ''}, ₹${verified.amountPaid}). Sync note: ${toSafeErrorMessage(cloudRes.error, 'Saved locally.')}`
            );
            return;
          }
        }
        onToast(
          `Payment verified! +${paidDays} Tournament Day${paidDays > 1 ? 's' : ''} (₹${verified.amountPaid}) unlocked until ${endDateLong}.`
        );
      },
    });
  };

  const navItems: Array<{
    id: AccountSectionTab;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { id: 'dashboard', label: 'DASHBOARD', icon: LayoutDashboard },
    { id: 'online-payment', label: 'ONLINE PAYMENT', icon: CreditCard },
    { id: 'user-plans', label: 'USER PLANS', icon: ReceiptText },
    { id: 'tickets-usage', label: 'TICKETS USAGE', icon: ListChecks },
  ];

  const isBusy = checkoutStatus !== 'idle';

  return (
    <div className="space-y-4">
      {/* Top Account Sub-Navigation Bar */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold tracking-wide transition-colors cursor-pointer ${
                  active
                    ? 'wo-btn-active text-white shadow-xs'
                    : 'text-slate-700 hover:bg-[#FFF3E0] hover:text-[#E87500]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {passCountdown.hasExpiry && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold tabular-nums border ${
                passCountdown.isExpired
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : passCountdown.urgency === 'critical'
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{passCountdown.label}</span>
            </span>
          )}
          <div className="px-3 py-1.5 rounded-lg bg-[#FFF3E0] border border-[#FF8C00]/35 text-xs font-bold text-slate-800">
            Tournament Days Balance:{' '}
            <span className="font-mono font-black text-[#EA580C]">{displayBalanceDays}</span>
          </div>
          {onOpenScoringPanel && (
            <button
              type="button"
              onClick={onOpenScoringPanel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Tv className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>SCORING PANEL</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: DASHBOARD (User Details + Live Validity Countdown + Profile Edit) */}
      {activeTab === 'dashboard' && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs p-5 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl wo-header text-white flex items-center justify-center">
                <UserCircle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">User Details</h2>
                <p className="text-xs text-slate-500">
                  Workspace UID:{' '}
                  <span className="font-mono font-bold text-slate-800">{state.uid}</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('online-payment')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-extrabold uppercase tracking-wider shadow-xs cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isPassExpired ? 'Renew Days (₹1/Day)' : `Add Tournament Days (₹${unitPrice}/Day)`}</span>
            </button>
          </div>

          {isPassExpired && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                <div className="text-xs">
                  <p className="font-bold">Tournament Validity Expired</p>
                  <p className="text-red-700 mt-0.5">
                    Live scoring and tournament editing are locked until you renew via Online Payment (₹1/Day).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('online-payment')}
                className="px-3.5 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                MAKE PAYMENT
              </button>
            </div>
          )}

          {/* User Details Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">User Name</p>
              <p className="font-bold text-slate-900 mt-1 truncate">
                {toSafeText(state.user.userName, '—')}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">User Email</p>
              <p className="font-bold text-slate-900 mt-1 truncate">
                {toSafeText(state.user.userEmail, '—')}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">User Mobile No.</p>
              <p className="font-bold text-slate-900 mt-1 truncate">
                {toSafeText(state.user.userMobile, '—')}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">Plan Name</p>
              <p className="font-bold text-slate-900 mt-1">
                ₹{unitPrice} / Day Tournament Pass
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#FFF3E0] border border-[#FF8C00]/40">
              <p className="text-[#C2410C] font-bold">Tournament Days Balance</p>
              <p className="font-mono font-black text-xl text-[#EA580C] mt-0.5 tabular-nums">
                {displayBalanceDays}{' '}
                <span className="text-xs font-bold text-[#C2410C]">
                  {displayBalanceDays === 1 ? 'Day' : 'Days'}
                </span>
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">Remaining Validity</p>
              <p
                className={`font-bold mt-1 tabular-nums ${
                  passCountdown.isExpired
                    ? 'text-red-600'
                    : passCountdown.hasExpiry
                      ? 'text-emerald-700'
                      : 'text-slate-800'
                }`}
              >
                {passCountdown.hasExpiry
                  ? passCountdown.label
                  : `${remainingDaysCount} Day${remainingDaysCount === 1 ? '' : 's'} available`}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">Validity Start / End</p>
              <p className="font-bold text-slate-900 mt-1 truncate">
                {state.user.tournamentPassCreatedAt
                  ? `${formatPaymentDateLong(state.user.tournamentPassCreatedAt)} → ${formatPaymentDateLong(effectivePassExpiresAt)}`
                  : `${toSafeText(state.user.subscriptionStartDate, '—')} → ${toSafeText(state.user.subscriptionEndDate, '—')}`}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">Last Razorpay Payment ID</p>
              <p className="font-mono font-bold text-slate-900 mt-1 truncate">
                {toSafeText(
                  state.user.tournamentPassPaymentId ||
                    quota.payments.find((p) => p.payment_status === 'PAID')?.gateway_payment_id,
                  '—'
                )}
              </p>
            </div>
          </div>

          {/* Editable Operator Profile Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Operator Name</label>
              <input
                type="text"
                value={state.user.userName}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    user: { ...prev.user, userName: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#FF8C00] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
              <input
                type="email"
                value={state.user.userEmail}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    user: { ...prev.user, userEmail: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#FF8C00] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Mobile Number</label>
              <input
                type="text"
                value={state.user.userMobile}
                onChange={(e) =>
                  updateState((prev) => ({
                    ...prev,
                    user: { ...prev.user, userMobile: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:border-[#FF8C00] focus:outline-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ONLINE PAYMENT / EXCEED TOURNAMENT LIMIT (Exact Side-by-Side 3-Field Form + Instant Razorpay Checkout) */}
      {activeTab === 'online-payment' && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-gradient-to-r from-[#FF8C00] to-[#EA580C] text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-sm sm:text-base uppercase tracking-wider">
                EXCEED TOURNAMENT LIMIT
              </h2>
              <p className="text-[11px] text-orange-100">
                Online Payment · Select 1 to 30 Tournament Days at ₹{unitPrice}/Day
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-extrabold uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>VIEW DASHBOARD</span>
            </button>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            {/* Three Clean Horizontal Side-by-Side Fields */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <label
                  htmlFor="exceed-tournament-days-select"
                  className="block text-xs font-semibold text-slate-500 mb-1.5"
                >
                  No of Tournament Days
                </label>
                <select
                  id="exceed-tournament-days-select"
                  value={safeDays}
                  disabled={isBusy}
                  onChange={(e) => {
                    setSelectedDays(clampTournamentDays(e.target.value, 1));
                    setPaymentError(null);
                    setPaymentInfo(null);
                  }}
                  className="w-full py-2.5 px-3 bg-white border-0 border-b-2 border-slate-300 focus:border-[#0D9488] focus:outline-none text-sm font-bold text-slate-900 transition-colors cursor-pointer"
                >
                  {DAY_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} {d === 1 ? 'Day' : 'Days'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="exceed-per-day-price"
                  className="block text-xs font-semibold text-slate-500 mb-1.5"
                >
                  Per Day Price
                </label>
                <input
                  id="exceed-per-day-price"
                  type="text"
                  readOnly
                  value={`₹${unitPrice}`}
                  className="w-full py-2.5 px-3 bg-slate-50 border-0 border-b-2 border-slate-200 text-sm font-bold text-slate-700 font-mono focus:outline-none cursor-default"
                />
              </div>

              <div>
                <label
                  htmlFor="exceed-total-price"
                  className="block text-xs font-semibold text-slate-500 mb-1.5"
                >
                  Total Price
                </label>
                <input
                  id="exceed-total-price"
                  type="text"
                  readOnly
                  value={`₹${totalPrice}`}
                  className="w-full py-2.5 px-3 bg-slate-50 border-0 border-b-2 border-slate-200 text-sm font-extrabold text-[#EA580C] font-mono focus:outline-none cursor-default"
                />
              </div>
            </div>

            {paymentError && (
              <div
                role="alert"
                className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                <span>{paymentError}</span>
              </div>
            )}

            {paymentInfo && !paymentError && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
                {paymentInfo}
              </div>
            )}

            {lastVerifiedPayment && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>
                      Payment Verified — +{lastVerifiedPayment.validDays}{' '}
                      {lastVerifiedPayment.validDays === 1 ? 'Day' : 'Days'} Unlocked!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('dashboard')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>VIEW DASHBOARD</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-emerald-700/80">Payment ID</p>
                    <p className="font-mono font-bold text-emerald-950 truncate">
                      {lastVerifiedPayment.paymentId}
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-700/80">Order ID</p>
                    <p className="font-mono font-bold text-emerald-950 truncate">
                      {lastVerifiedPayment.orderId}
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-700/80">Amount Paid</p>
                    <p className="font-mono font-bold text-emerald-950">
                      ₹{lastVerifiedPayment.amountPaid} ({lastVerifiedPayment.validDays}d)
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-700/80">Valid Until</p>
                    <p className="font-bold text-emerald-950">
                      {formatPaymentDateLong(lastVerifiedPayment.expiresAt)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Prominent Centered MAKE PAYMENT Button */}
            <div className="flex flex-col items-center gap-3 pt-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleMakePayment()}
                className="inline-flex items-center justify-center gap-2.5 px-8 py-3 rounded-[4px] bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white font-display font-bold text-xs sm:text-sm uppercase tracking-wider shadow-md transition-colors cursor-pointer"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>
                      {checkoutStatus === 'verifying'
                        ? 'VERIFYING PAYMENT...'
                        : 'OPENING RAZORPAY...'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>MAKE PAYMENT</span>
                    <SendHorizontal className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>
                  Secured by Razorpay · UPI QR, Cards, Netbanking &amp; Wallet · Instant automatic
                  unlock for {safeDays} {safeDays === 1 ? 'Day' : 'Days'} (₹{totalPrice})
                </span>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: USER PLANS (Payment History Table) */}
      {activeTab === 'user-plans' && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-sm sm:text-base text-slate-900">
                User Plans &amp; Payment History
              </h2>
              <p className="text-xs text-slate-500">
                Total Purchased: <strong>{quota.totalPurchasedTickets}</strong> Days · Remaining
                Balance: <strong className="text-[#EA580C]">{displayBalanceDays}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${quota.loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-bold">
                  <th className="py-3 px-4">Sr No.</th>
                  <th className="py-3 px-4">Payment Date</th>
                  <th className="py-3 px-4">Days Purchased</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Payment ID</th>
                  <th className="py-3 px-4">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quota.payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-slate-500 text-xs">
                      No tournament payments yet. Go to <strong>Online Payment</strong> and click{' '}
                      <strong>MAKE PAYMENT</strong> to purchase tournament days at ₹{unitPrice}/day.
                    </td>
                  </tr>
                ) : (
                  quota.payments.map((order, idx) => (
                    <tr key={order.order_id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono text-slate-700">{idx + 1}</td>
                      <td className="py-3 px-4 text-slate-800">
                        {formatPaymentDateLong(order.paid_at || order.created_at)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        {order.validDays || order.tickets_count}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        ₹{order.total_amount_inr}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {toSafeText(order.gateway_payment_id || order.utr || order.order_id, '—')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-bold ${
                            order.payment_status === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : order.payment_status === 'PENDING'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {order.payment_status === 'PAID'
                            ? 'Paid'
                            : order.payment_status === 'PENDING'
                              ? 'Pending'
                              : 'Failed'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: TICKETS USAGE */}
      {activeTab === 'tickets-usage' && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-sm sm:text-base text-slate-900">
                Tournament Days Usage History
              </h2>
              <p className="text-xs text-slate-500">
                Tournaments created using your paid days ({quota.totalUsedTickets} used)
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-bold">
                  <th className="py-3 px-4">Sr No.</th>
                  <th className="py-3 px-4">Tournament Name</th>
                  <th className="py-3 px-4">Created Date</th>
                  <th className="py-3 px-4">Days Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quota.usage.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-slate-500 text-xs">
                      No tournament days used yet.
                    </td>
                  </tr>
                ) : (
                  quota.usage.map((entry, idx) => (
                    <tr key={toSafeText(entry.id, String(idx))} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono text-slate-700">{idx + 1}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {toSafeText(entry.tournament_name, 'Tournament')}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {formatPaymentDateLong(entry.created_at)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-[#EA580C]">
                        {toSafeNumber(entry.tickets_used, 0)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
