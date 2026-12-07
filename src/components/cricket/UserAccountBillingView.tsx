import { useEffect, useState } from 'react';
import {
  CreditCard,
  LayoutDashboard,
  ListChecks,
  ReceiptText,
  RefreshCw,
  SendHorizontal,
  Tv,
  UserCircle,
} from 'lucide-react';
import {
  formatPaymentDateLong,
  TOURNAMENT_TICKET_PRICE_INR,
  useTournamentQuota,
} from '../../lib/tournamentQuota';
import { CricketSuiteState } from '../../types/cricketSuite';
import { toSafeNumber, toSafeText } from '../../lib/safeRender';
import { TournamentPaymentModal } from './TournamentPaymentModal';

export type AccountSectionTab = 'dashboard' | 'online-payment' | 'user-plans' | 'tickets-usage';

interface UserAccountBillingViewProps {
  state: CricketSuiteState;
  initialTab?: AccountSectionTab;
  updateState: (updater: (prev: CricketSuiteState) => CricketSuiteState) => void;
  onOpenScoringPanel?: () => void;
  onToast: (msg: string) => void;
}

export function UserAccountBillingView({
  state,
  initialTab = 'dashboard',
  updateState,
  onOpenScoringPanel,
  onToast,
}: UserAccountBillingViewProps) {
  const { quota, refresh } = useTournamentQuota();
  const [activeTab, setActiveTab] = useState<AccountSectionTab>(initialTab);
  const [selectedTicketsCount, setSelectedTicketsCount] = useState<number>(1);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const unitPrice = quota.pricePerTicketInr || TOURNAMENT_TICKET_PRICE_INR;
  const totalPrice = selectedTicketsCount * unitPrice;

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

  return (
    <div className="space-y-4">
      {/* Top Account Sub-Navigation Bar (Matching Video's Account Menu) */}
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
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold tracking-wide transition-colors ${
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

        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-[#FFF3E0] border border-[#FF8C00]/35 text-xs font-bold text-slate-800">
            Balance Tournaments:{' '}
            <span className="font-mono font-black text-[#EA580C]">{quota.balanceTickets}</span>
          </div>
          {onOpenScoringPanel && (
            <button
              type="button"
              onClick={onOpenScoringPanel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-extrabold uppercase tracking-wider transition-colors"
            >
              <Tv className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>SCORING PANEL</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: DASHBOARD (User Details + Profile Edit) */}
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-extrabold uppercase tracking-wider shadow-xs"
            >
              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Buy Tournament Ticket (₹{unitPrice})</span>
            </button>
          </div>

          {/* Summary Grid Matching Video */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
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
                ₹{unitPrice} / Tournament
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#FFF3E0] border border-[#FF8C00]/40">
              <p className="text-[#C2410C] font-bold">Balance Tournaments</p>
              <p className="font-mono font-black text-xl text-[#EA580C] mt-0.5 tabular-nums">
                {toSafeNumber(quota.balanceTickets, 0)}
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

      {/* TAB 2: ONLINE PAYMENT — EXTEND TOURNAMENT LIMIT (Exact Video Layout @ 00:22-00:25) */}
      {activeTab === 'online-payment' && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-gradient-to-r from-[#FF8C00] to-[#EA580C] text-white flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm sm:text-base uppercase tracking-wider">
              EXTEND TOURNAMENT LIMIT
            </h2>
            <span className="text-xs font-semibold text-orange-100">
              Exceed Tournament Limit · ₹{unitPrice} Only
            </span>
          </div>

          <div className="p-6 sm:p-8 space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Field 1: No of Tournament Exceed (Dropdown 1-10) */}
              <div>
                <label
                  htmlFor="exceed-tournament-count"
                  className="block text-[11px] font-semibold text-slate-500 mb-1.5"
                >
                  No of Tournament Exceed
                </label>
                <select
                  id="exceed-tournament-count"
                  value={selectedTicketsCount}
                  onChange={(e) => setSelectedTicketsCount(Number(e.target.value) || 1)}
                  className="w-full pb-2 pt-1 bg-transparent border-0 border-b border-slate-400 focus:border-b-2 focus:border-[#FF8C00] focus:outline-none text-sm sm:text-base font-semibold text-slate-900"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                    <option key={num} value={num}>
                      {num}
                    </option>
                  ))}
                </select>
              </div>

              {/* Field 2: Per Day Price (Fixed ₹1) */}
              <div>
                <label
                  htmlFor="exceed-per-day-price"
                  className="block text-[11px] font-semibold text-slate-500 mb-1.5"
                >
                  Per Day Price
                </label>
                <input
                  id="exceed-per-day-price"
                  type="text"
                  readOnly
                  value={`₹${unitPrice}`}
                  className="w-full pb-2 pt-1 bg-transparent border-0 border-b border-slate-300 text-sm sm:text-base font-semibold text-slate-700 focus:outline-none cursor-default"
                />
              </div>

              {/* Field 3: Total Price (Auto-calculated count * ₹1) */}
              <div>
                <label
                  htmlFor="exceed-total-price"
                  className="block text-[11px] font-semibold text-slate-500 mb-1.5"
                >
                  Total Price
                </label>
                <input
                  id="exceed-total-price"
                  type="text"
                  readOnly
                  value={`₹${totalPrice}`}
                  className="w-full pb-2 pt-1 bg-transparent border-0 border-b border-slate-300 text-sm sm:text-base font-extrabold text-[#EA580C] focus:outline-none cursor-default"
                />
              </div>
            </div>

            <div className="flex flex-col items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentModalOpen(true)}
                className="inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-[4px] bg-[#0D9488] hover:bg-[#0F766E] text-white font-display font-bold text-xs sm:text-sm uppercase tracking-wider shadow-md transition-colors cursor-pointer"
              >
                <span>MAKE PAYMENT</span>
                <SendHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
              <p className="text-[11px] text-slate-500">
                1 Tournament Ticket = <strong>₹{unitPrice} ONLY</strong> · Pay via UPI QR (GPay /
                PhonePe / Paytm)
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: USER PLANS (Payment History Table Matching Video @ 00:21) */}
      {activeTab === 'user-plans' && (
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-sm sm:text-base text-slate-900">
                User Plans &amp; Payment History
              </h2>
              <p className="text-xs text-slate-500">
                Total Purchased: <strong>{quota.totalPurchasedTickets}</strong> · Remaining Balance:{' '}
                <strong className="text-[#EA580C]">{quota.balanceTickets}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700"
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
                  <th className="py-3 px-4">Tickets Count</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quota.payments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 px-4 text-center text-slate-500 text-xs">
                      No tournament payments yet. Go to <strong>Online Payment</strong> to buy a
                      tournament ticket for ₹{unitPrice} only.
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
                        {order.tickets_count}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        ₹{order.total_amount_inr}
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
                Tickets Usage History
              </h2>
              <p className="text-xs text-slate-500">
                Tournaments created using your paid tickets ({quota.totalUsedTickets} used)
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
                  <th className="py-3 px-4">Tickets Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quota.usage.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 px-4 text-center text-slate-500 text-xs">
                      No tournament tickets used yet.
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

      {/* Razorpay-Style ₹1 Payment Modal */}
      <TournamentPaymentModal
        open={paymentModalOpen}
        initialTicketsCount={selectedTicketsCount}
        customerEmail={state.user.userEmail}
        customerMobile={state.user.userMobile}
        customerName={state.user.userName}
        onClose={() => setPaymentModalOpen(false)}
        onPaymentVerified={(nextBalance) => {
          void refresh();
          onToast(`Payment verified! Balance Tournaments: ${nextBalance}`);
          setActiveTab('user-plans');
        }}
      />
    </div>
  );
}
