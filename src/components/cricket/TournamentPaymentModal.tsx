import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LayoutDashboard,
  Loader2,
  SendHorizontal,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useOverlayAccess } from '../../context/OverlayAccessContext';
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
} from '../../lib/tournamentQuota';

const DAY_OPTIONS = Array.from(
  { length: TOURNAMENT_MAX_DAYS - TOURNAMENT_MIN_DAYS + 1 },
  (_, idx) => TOURNAMENT_MIN_DAYS + idx
);

export type VerifiedTournamentPaymentResult = VerifiedRazorpayTournamentPayment;

export interface TournamentPaymentModalProps {
  open: boolean;
  mode?: 'quota' | 'create' | 'renew';
  tournamentName?: string;
  scopeKey?: string;
  initialTicketsCount?: number;
  allowTicketCountChange?: boolean;
  customerEmail?: string;
  customerMobile?: string;
  customerName?: string;
  onClose: () => void;
  onPaymentVerified?: (
    balanceTickets: number,
    details?: VerifiedTournamentPaymentResult
  ) => void;
}

export function TournamentPaymentModal({
  open,
  mode = 'quota',
  tournamentName,
  initialTicketsCount = 1,
  allowTicketCountChange = true,
  customerEmail,
  customerMobile,
  customerName,
  onClose,
  onPaymentVerified,
}: TournamentPaymentModalProps) {
  const { getPaymentAuthHeaders } = useOverlayAccess();
  const [selectedDays, setSelectedDays] = useState<number>(() =>
    clampTournamentDays(initialTicketsCount, 1)
  );
  const [checkoutStatus, setCheckoutStatus] = useState<
    'idle' | 'loading' | 'checkout_open' | 'verifying'
  >('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [paidResult, setPaidResult] = useState<VerifiedTournamentPaymentResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedDays(clampTournamentDays(initialTicketsCount, 1));
    setCheckoutStatus('idle');
    setErrorMsg(null);
    setInfoMsg(null);
    setPaidResult(null);
  }, [open, initialTicketsCount]);

  if (!open) return null;

  const safeDays = clampTournamentDays(selectedDays, 1);
  const unitPrice = TOURNAMENT_TICKET_PRICE_INR;
  const totalAmount = safeDays * unitPrice;
  const isBusy = checkoutStatus !== 'idle';

  const heading =
    mode === 'renew'
      ? 'RENEW TOURNAMENT LIMIT'
      : mode === 'create'
        ? 'TOURNAMENT HOSTING PAYMENT'
        : 'EXCEED TOURNAMENT LIMIT';

  const handleMakePayment = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    await launchRazorpayTournamentCheckout({
      selectedDays: safeDays,
      mode,
      tournamentName,
      customerName,
      customerEmail,
      customerMobile,
      getPaymentAuthHeaders,
      onStatusChange: setCheckoutStatus,
      onDismiss: () => {
        setInfoMsg('Razorpay checkout closed before payment completed.');
      },
      onError: (msg) => {
        setErrorMsg(msg);
      },
      onSuccess: async (verified) => {
        setPaidResult(verified);
        onPaymentVerified?.(verified.balanceTickets, verified);
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-payment-modal-title"
    >
      <div className="w-full max-w-[700px] rounded-2xl bg-white shadow-2xl overflow-hidden my-auto border border-orange-200">
        {/* Top Header Bar */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#FF8C00] to-[#EA580C] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="tournament-payment-modal-title"
              className="font-display font-bold text-sm sm:text-base uppercase tracking-wider truncate"
            >
              {heading}
            </h2>
            <p className="text-[11px] text-orange-100 truncate">
              {tournamentName
                ? `${tournamentName} · ₹${unitPrice}/Day Instant Razorpay Checkout`
                : `Pay ₹${unitPrice}/Day (1–30 Days) via Razorpay Checkout`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11px] font-extrabold uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>VIEW DASHBOARD</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close payment modal"
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 sm:p-7 space-y-6">
          {paidResult ? (
            <div className="space-y-5 text-center py-2">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display font-bold text-lg text-slate-900">
                  {mode === 'renew'
                    ? 'Tournament Renewed & Unlocked!'
                    : mode === 'create'
                      ? 'Tournament Created & Active!'
                      : 'Tournament Days Unlocked!'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600">
                  Paid <strong className="font-mono">₹{paidResult.amountPaid}</strong> for{' '}
                  <strong>
                    {paidResult.validDays} {paidResult.validDays === 1 ? 'Day' : 'Days'}
                  </strong>
                  . Valid until <strong>{formatPaymentDateLong(paidResult.expiresAt)}</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
                <div>
                  <p className="text-slate-500">Razorpay Payment ID</p>
                  <p className="font-mono font-bold text-slate-900 truncate mt-0.5">
                    {paidResult.paymentId}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Order ID</p>
                  <p className="font-mono font-bold text-slate-900 truncate mt-0.5">
                    {paidResult.orderId}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-[4px] bg-[#0D9488] hover:bg-[#0F766E] text-white font-display font-bold text-xs sm:text-sm uppercase tracking-wider shadow-md transition-colors cursor-pointer"
              >
                <span>CONTINUE</span>
              </button>
            </div>
          ) : (
            <>
              {/* Exact Side-by-Side 3-Field Form */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div>
                  <label
                    htmlFor="modal-tournament-days-select"
                    className="block text-xs font-semibold text-slate-500 mb-1.5"
                  >
                    No of Tournament Days
                  </label>
                  <select
                    id="modal-tournament-days-select"
                    value={safeDays}
                    disabled={!allowTicketCountChange || isBusy}
                    onChange={(e) => {
                      setSelectedDays(clampTournamentDays(e.target.value, 1));
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="w-full py-2.5 px-3 bg-white border-0 border-b-2 border-slate-300 focus:border-[#0D9488] focus:outline-none text-sm font-bold text-slate-900 disabled:bg-slate-50 disabled:text-slate-600 transition-colors cursor-pointer"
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
                    htmlFor="modal-per-day-price"
                    className="block text-xs font-semibold text-slate-500 mb-1.5"
                  >
                    Per Day Price
                  </label>
                  <input
                    id="modal-per-day-price"
                    type="text"
                    readOnly
                    value={`₹${unitPrice}`}
                    className="w-full py-2.5 px-3 bg-slate-50 border-0 border-b-2 border-slate-200 text-sm font-bold text-slate-700 font-mono focus:outline-none cursor-default"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-total-price"
                    className="block text-xs font-semibold text-slate-500 mb-1.5"
                  >
                    Total Price
                  </label>
                  <input
                    id="modal-total-price"
                    type="text"
                    readOnly
                    value={`₹${totalAmount}`}
                    className="w-full py-2.5 px-3 bg-slate-50 border-0 border-b-2 border-slate-200 text-sm font-extrabold text-[#EA580C] font-mono focus:outline-none cursor-default"
                  />
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && !errorMsg && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
                  {infoMsg}
                </div>
              )}

              {/* Prominent Centered MAKE PAYMENT Button */}
              <div className="flex flex-col items-center gap-3 pt-1">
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

                <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 text-center">
                  <ShieldCheck
                    className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Opens Razorpay Checkout instantly · UPI QR, Cards, Netbanking &amp; Wallet ·
                    Automatic unlock after payment
                  </span>
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
