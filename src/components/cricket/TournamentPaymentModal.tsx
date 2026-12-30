import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LayoutDashboard,
  Loader2,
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
  emitTournamentQuotaRefresh,
  formatPaymentDateTimeLong,
  TOURNAMENT_MAX_DAYS,
  TOURNAMENT_MIN_DAYS,
  TOURNAMENT_TICKET_PRICE_INR,
} from '../../lib/tournamentQuota';
import {
  normalizeUnlockCodeInput,
  redeemCustomerTournamentCode,
} from '../../lib/tournamentUnlock';

const DAY_OPTIONS = Array.from(
  { length: TOURNAMENT_MAX_DAYS - TOURNAMENT_MIN_DAYS + 1 },
  (_, idx) => TOURNAMENT_MIN_DAYS + idx
);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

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
  const { getPaymentAuthHeaders, lockAndLogout } = useOverlayAccess();
  const [selectedDays, setSelectedDays] = useState<number>(() =>
    clampTournamentDays(initialTicketsCount, 1)
  );
  const [status, setStatus] = useState<
    'idle' | 'checkout_loading' | 'checkout_open' | 'verifying'
  >('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [paidResult, setPaidResult] = useState<VerifiedTournamentPaymentResult | null>(null);
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [unlockCode, setUnlockCode] = useState('');
  const [redeemingCode, setRedeemingCode] = useState(false);

  const settledRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    settledRef.current = false;
    setSelectedDays(clampTournamentDays(initialTicketsCount, 1));
    setStatus('idle');
    setErrorMsg(null);
    setInfoMsg(null);
    setPaidResult(null);
    setShowCodeBox(false);
    setUnlockCode('');
    setRedeemingCode(false);
  }, [open, initialTicketsCount]);

  if (!open) return null;

  const safeDays = clampTournamentDays(selectedDays, 1);
  const unitPrice = TOURNAMENT_TICKET_PRICE_INR;
  const totalAmount = safeDays * unitPrice;
  const isBusy =
    status === 'checkout_loading' ||
    status === 'checkout_open' ||
    status === 'verifying' ||
    redeemingCode;

  const heading =
    mode === 'renew'
      ? 'RENEW TOURNAMENT LIMIT'
      : mode === 'create'
        ? 'TOURNAMENT HOSTING PAYMENT'
        : 'EXCEED TOURNAMENT LIMIT';

  const handleStartRazorpayCheckout = async () => {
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
      onStatusChange: (s) => {
        if (s === 'loading') setStatus('checkout_loading');
        else if (s === 'checkout_open') setStatus('checkout_open');
        else if (s === 'verifying') setStatus('verifying');
        else setStatus('idle');
      },
      onDismiss: () => {
        setInfoMsg('Razorpay checkout closed before payment completed.');
      },
      onError: (msg) => {
        setErrorMsg(msg);
      },
      onSuccess: async (verified) => {
        settledRef.current = true;
        setPaidResult(verified);
        onPaymentVerified?.(verified.balanceTickets, verified);
      },
    });
  };

  const handleRedeemUnlockCode = async () => {
    const cleanCode = normalizeUnlockCodeInput(unlockCode);
    if (!cleanCode) {
      setErrorMsg('Please enter a valid Tournament Unlock Code.');
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setRedeemingCode(true);
    try {
      const authHeaders = await getPaymentAuthHeaders();
      const res = await redeemCustomerTournamentCode(cleanCode, authHeaders);
      if (!res.ok || !res.pass) {
        setErrorMsg(res.error || 'Invalid or expired Tournament Unlock Code.');
        return;
      }
      const pass = res.pass;
      const validDays = clampTournamentDays(pass.duration_days || safeDays, 1);
      const createdAt = pass.redeemed_at || new Date().toISOString();
      const createdMs = Date.parse(createdAt) || Date.now();
      const expiresAt =
        pass.expires_at || new Date(createdMs + validDays * MS_PER_DAY).toISOString();
      const verified: VerifiedRazorpayTournamentPayment = {
        balanceTickets: validDays,
        orderId: `CODE_${pass.code}`,
        razorpayOrderId: pass.code,
        paymentMethod: 'razorpay',
        paymentId: `CODE_${pass.code}`,
        utr: null,
        validDays,
        amountPaid: 0,
        createdAt,
        expiresAt,
        status: 'active',
      };
      settledRef.current = true;
      emitTournamentQuotaRefresh();
      setPaidResult(verified);
      setStatus('idle');
      onPaymentVerified?.(verified.balanceTickets, verified);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not redeem unlock code. Please retry.'
      );
    } finally {
      setRedeemingCode(false);
    }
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
                ? `${tournamentName} · ₹${unitPrice}/Day · Instant Auto-Unlock`
                : `Pay ₹${unitPrice}/Day (1–30 Days) · Instant Razorpay Auto-Unlock`}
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
        <div className="p-6 sm:p-7 space-y-5">
          {paidResult ? (
            <div className="space-y-5 text-center py-2">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
              </div>
              {(() => {
                const isCodeUnlock = paidResult.orderId.startsWith('CODE_');
                return (
                  <>
                    <div className="space-y-1">
                      <h3 className="font-display font-bold text-lg text-slate-900">
                        {mode === 'renew'
                          ? 'Tournament Renewed & Unlocked!'
                          : mode === 'create'
                            ? 'Tournament Created & Active!'
                            : 'Tournament Days Unlocked!'}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600">
                        {isCodeUnlock ? (
                          <>
                            Unlock code <strong className="font-mono">{paidResult.razorpayOrderId}</strong>{' '}
                            applied for{' '}
                          </>
                        ) : (
                          <>
                            Paid <strong className="font-mono">₹{paidResult.amountPaid}</strong> for{' '}
                          </>
                        )}
                        <strong>
                          {paidResult.validDays} {paidResult.validDays === 1 ? 'Day' : 'Days'}
                        </strong>
                        . Active until{' '}
                        <strong>{formatPaymentDateTimeLong(paidResult.expiresAt)}</strong> — expires
                        automatically after that.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
                      <div>
                        <p className="text-slate-500">
                          {isCodeUnlock ? 'Unlock Code' : 'Razorpay Payment ID'}
                        </p>
                        <p className="font-mono font-bold text-slate-900 truncate mt-0.5">
                          {isCodeUnlock ? paidResult.razorpayOrderId : paidResult.paymentId}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Order ID</p>
                        <p className="font-mono font-bold text-slate-900 truncate mt-0.5">
                          {paidResult.orderId}
                        </p>
                      </div>
                    </div>
                  </>
                );
              })()}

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
              {/* Side-by-Side 3-Field Form */}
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
                      const nextDays = clampTournamentDays(e.target.value, 1);
                      setSelectedDays(nextDays);
                      setStatus('idle');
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

              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                <span>
                  Validity: <strong className="text-slate-900">{safeDays} {safeDays === 1 ? 'Day' : 'Days'} ({safeDays * 24} hrs)</strong>
                </span>
                <span className="text-slate-500">Auto-expires after paid days end</span>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                  {/sign in/i.test(errorMsg) && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        lockAndLogout();
                      }}
                      className="shrink-0 px-3 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                    >
                      Sign In Again
                    </button>
                  )}
                </div>
              )}

              {infoMsg && !errorMsg && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-800">
                  {infoMsg}
                </div>
              )}

              {/* Direct Razorpay Checkout (same flow as Theme Unlock) */}
              {status === 'verifying' ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 flex flex-col items-center justify-center gap-3">
                  <Loader2 className="w-7 h-7 text-[#0D9488] animate-spin" aria-hidden="true" />
                  <p className="text-xs font-semibold text-slate-700">
                    Verifying payment &amp; unlocking...
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleStartRazorpayCheckout()}
                    className="w-full max-w-md py-3 px-5 rounded-xl bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#F59E0B] hover:from-[#FBBF24] hover:to-[#FDE047] disabled:opacity-60 text-slate-950 font-display font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-[0_10px_28px_rgba(245,158,11,0.3)] transition-colors cursor-pointer"
                  >
                    {status === 'checkout_loading' || status === 'checkout_open' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>
                          {status === 'checkout_open'
                            ? 'Complete Payment in Razorpay...'
                            : 'Opening Razorpay Checkout...'}
                        </span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        <span>
                          Pay ₹{totalAmount.toLocaleString('en-IN')} via UPI / QR / Card
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setShowCodeBox((prev) => !prev);
                    }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-60 text-slate-900 text-xs font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{showCodeBox ? 'HIDE CODE BOX' : 'UNLOCK WITH CODE'}</span>
                  </button>

                  {showCodeBox && (
                    <div className="w-full max-w-md rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-2.5">
                      <label
                        htmlFor="tournament-unlock-code-input"
                        className="block text-[11px] font-bold uppercase tracking-wider text-amber-900 text-left"
                      >
                        Enter Tournament Unlock Code
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="tournament-unlock-code-input"
                          type="text"
                          value={unlockCode}
                          disabled={redeemingCode}
                          onChange={(e) => setUnlockCode(normalizeUnlockCodeInput(e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleRedeemUnlockCode();
                            }
                          }}
                          placeholder="e.g. STAR-XXXX-XXXX"
                          className="flex-1 px-3 py-2 rounded-lg bg-white border border-amber-300 focus:border-[#0D9488] focus:outline-none text-xs font-mono font-bold uppercase tracking-wider text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={redeemingCode || !unlockCode.trim()}
                          onClick={() => void handleRedeemUnlockCode()}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-55 text-white text-xs font-extrabold uppercase tracking-wider whitespace-nowrap cursor-pointer"
                        >
                          {redeemingCode ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              <span>Checking...</span>
                            </>
                          ) : (
                            <>
                              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Apply &amp; Unlock</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-amber-800/90 text-left">
                        Admin se mila hua Tournament Unlock Code dalein — turant unlock ho jayega.
                      </p>
                    </div>
                  )}

                  <div className="w-full max-w-md pt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck
                        className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Verified Razorpay Instant Unlock</span>
                    </span>
                    <span className="font-mono text-[10px] text-amber-600 font-bold">
                      No UTR needed
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
