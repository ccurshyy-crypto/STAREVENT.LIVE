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
          <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-700">
            FREE UNLIMITED PLAN · All Tournaments &amp; Themes Unlocked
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

            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Free Unlimited Active</span>
            </span>
          </div>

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
              <p className="font-bold text-emerald-700 mt-1">
                Free Unlimited Plan (₹0)
              </p>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <p className="text-emerald-700 font-bold">Tournament Hosting</p>
              <p className="font-mono font-black text-lg text-emerald-700 mt-0.5">
                UNLIMITED (FREE)
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">Validity Status</p>
              <p className="font-bold mt-1 text-emerald-700">
                Free Forever · Never Expires
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-medium">Scoreboard Themes</p>
              <p className="font-bold text-emerald-700 mt-1">
                All Themes Free &amp; Unlocked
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

      {/* TAB 2: FREE UNLIMITED ACCESS (No Payment Needed) */}
      {activeTab === 'online-payment' && (
        <div className="rounded-xl bg-white border border-emerald-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-sm sm:text-base uppercase tracking-wider">
                FREE UNLIMITED ACCESS ACTIVE
              </h2>
              <p className="text-[11px] text-emerald-50">
                All Tournaments, Matches, Live Scoring &amp; Broadcast Scoreboard Themes are 100% Free
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>VIEW DASHBOARD</span>
            </button>
          </div>

          <div className="p-6 sm:p-8 flex flex-col items-center text-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-md">
              <h3 className="font-display font-bold text-base text-slate-900">
                No Payment Required — Everything Is Unlocked Free
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                You can create unlimited tournaments, manage teams and matches, run live scoring, and use every broadcast scoreboard theme on OBS / vMix completely free with no expiry limits.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                <span>VIEW DASHBOARD</span>
              </button>
              {onOpenScoringPanel && (
                <button
                  type="button"
                  onClick={onOpenScoringPanel}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                >
                  <Tv className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>OPEN SCORING PANEL</span>
                </button>
              )}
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
