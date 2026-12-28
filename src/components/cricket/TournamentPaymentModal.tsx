import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useOverlayAccess } from '../../context/OverlayAccessContext';
import {
  launchRazorpayTournamentCheckout,
  type VerifiedRazorpayTournamentPayment,
} from '../../lib/razorpayTournamentCheckout';
import {
  checkTournamentRazorpayQrApi,
  clampTournamentDays,
  createTournamentRazorpayQrApi,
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

interface ActiveRazorpayQr {
  qrCodeId: string;
  orderId: string;
  imageUrl: string;
  amountInr: number;
  selectedDays: number;
  expiresAtMs: number;
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatCountdownSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
    'idle' | 'generating_qr' | 'qr_ready' | 'checkout_loading' | 'checkout_open' | 'verifying'
  >('idle');
  const [activeQr, setActiveQr] = useState<ActiveRazorpayQr | null>(null);
  const [qrRemainingSec, setQrRemainingSec] = useState<number>(0);
  const [showCheckoutFallback, setShowCheckoutFallback] = useState(false);
  const [checkingNow, setCheckingNow] = useState(false);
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
    setActiveQr(null);
    setQrRemainingSec(0);
    setShowCheckoutFallback(false);
    setCheckingNow(false);
    setErrorMsg(null);
    setInfoMsg(null);
    setPaidResult(null);
    setShowCodeBox(false);
    setUnlockCode('');
    setRedeemingCode(false);
  }, [open, initialTicketsCount]);

  // Countdown timer for active Razorpay QR code
  useEffect(() => {
    if (!open || !activeQr || paidResult) return;
    const tick = () => {
      const rem = Math.max(0, Math.floor((activeQr.expiresAtMs - Date.now()) / 1000));
      setQrRemainingSec(rem);
      if (rem === 0) {
        setInfoMsg('QR code expired. Click "Generate New QR" to pay.');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [open, activeQr, paidResult]);

  // Auto-poll Razorpay QR payment status every 3 seconds until paid or expired
  useEffect(() => {
    if (!open || !activeQr || paidResult) return;
    if (Date.now() >= activeQr.expiresAtMs) return;

    let cancelled = false;
    const poll = async () => {
      if (cancelled || settledRef.current) return;
      try {
        const headers = await getPaymentAuthHeaders();
        const res = await checkTournamentRazorpayQrApi(headers, activeQr.qrCodeId);
        if (cancelled || settledRef.current) return;
        if (res.ok && res.paid && res.order) {
          settledRef.current = true;
          emitTournamentQuotaRefresh();
          const validDays = clampTournamentDays(
            res.quotaUnlock?.validDays ?? res.order.validDays ?? activeQr.selectedDays,
            activeQr.selectedDays
          );
          const createdAt =
            res.quotaUnlock?.createdAt || res.order.paid_at || new Date().toISOString();
          const createdMs = Date.parse(createdAt) || Date.now();
          const expiresAt =
            res.quotaUnlock?.expiresAt ||
            res.order.expiresAt ||
            new Date(createdMs + validDays * MS_PER_DAY).toISOString();
          const verified: VerifiedRazorpayTournamentPayment = {
            balanceTickets:
              typeof res.balanceTickets === 'number' ? res.balanceTickets : validDays,
            orderId: res.order.order_id,
            razorpayOrderId: activeQr.qrCodeId,
            paymentMethod: 'razorpay',
            paymentId:
              res.quotaUnlock?.paymentId || res.order.gateway_payment_id || activeQr.qrCodeId,
            utr: null,
            validDays,
            amountPaid:
              res.order.total_amount_inr || validDays * TOURNAMENT_TICKET_PRICE_INR,
            createdAt,
            expiresAt,
            status: 'active',
          };
          setPaidResult(verified);
          setStatus('idle');
          onPaymentVerified?.(verified.balanceTickets, verified);
          return;
        }
        if (res.status === 'closed') {
          setInfoMsg('This QR code is closed. Generate a new QR to retry payment.');
          setQrRemainingSec(0);
        }
      } catch {
        // Keep polling silently while QR is active
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [open, activeQr, paidResult, getPaymentAuthHeaders, onPaymentVerified]);

  if (!open) return null;

  const safeDays = clampTournamentDays(selectedDays, 1);
  const unitPrice = TOURNAMENT_TICKET_PRICE_INR;
  const totalAmount = safeDays * unitPrice;
  const isBusy =
    status === 'generating_qr' ||
    status === 'checkout_loading' ||
    status === 'checkout_open' ||
    status === 'verifying' ||
    redeemingCode;
  const qrExpired = activeQr ? qrRemainingSec <= 0 : false;

  const heading =
    mode === 'renew'
      ? 'RENEW TOURNAMENT LIMIT'
      : mode === 'create'
        ? 'TOURNAMENT HOSTING PAYMENT'
        : 'EXCEED TOURNAMENT LIMIT';

  const handleGenerateQr = async () => {
    settledRef.current = false;
    setErrorMsg(null);
    setInfoMsg(null);
    setShowCheckoutFallback(false);
    setStatus('generating_qr');

    try {
      const authHeaders = await getPaymentAuthHeaders();
      const res = await createTournamentRazorpayQrApi(authHeaders, {
        selectedDays: safeDays,
        tournamentName,
        mode,
        customerEmail,
        customerMobile,
      });

      if (!res.ok || !res.qrCodeId || !res.imageUrl || !isSafeHttpsUrl(res.imageUrl)) {
        setStatus('idle');
        setActiveQr(null);
        setShowCheckoutFallback(Boolean(res.razorpayFallbackAvailable || !res.configRequired));
        setErrorMsg(
          res.error ||
            'Could not generate Razorpay UPI QR right now. Please try Razorpay Checkout below.'
        );
        return;
      }

      const expiresAtMs =
        typeof res.expiresAtMs === 'number' && res.expiresAtMs > Date.now()
          ? res.expiresAtMs
          : Date.now() + 20 * 60 * 1000;

      setActiveQr({
        qrCodeId: res.qrCodeId,
        orderId: res.orderId || res.order?.order_id || res.qrCodeId,
        imageUrl: res.imageUrl,
        amountInr: res.amountInr || totalAmount,
        selectedDays: res.selectedDays || safeDays,
        expiresAtMs,
      });
      setQrRemainingSec(Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000)));
      setStatus('qr_ready');
    } catch (err) {
      setStatus('idle');
      setShowCheckoutFallback(true);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not generate Razorpay UPI QR. Please retry.'
      );
    }
  };

  const handleManualCheck = async () => {
    if (!activeQr || settledRef.current || checkingNow) return;
    setCheckingNow(true);
    setErrorMsg(null);
    try {
      const headers = await getPaymentAuthHeaders();
      const res = await checkTournamentRazorpayQrApi(headers, activeQr.qrCodeId);
      if (res.ok && res.paid && res.order) {
        settledRef.current = true;
        emitTournamentQuotaRefresh();
        const validDays = clampTournamentDays(
          res.quotaUnlock?.validDays ?? res.order.validDays ?? activeQr.selectedDays,
          activeQr.selectedDays
        );
        const createdAt =
          res.quotaUnlock?.createdAt || res.order.paid_at || new Date().toISOString();
        const createdMs = Date.parse(createdAt) || Date.now();
        const expiresAt =
          res.quotaUnlock?.expiresAt ||
          res.order.expiresAt ||
          new Date(createdMs + validDays * MS_PER_DAY).toISOString();
        const verified: VerifiedRazorpayTournamentPayment = {
          balanceTickets:
            typeof res.balanceTickets === 'number' ? res.balanceTickets : validDays,
          orderId: res.order.order_id,
          razorpayOrderId: activeQr.qrCodeId,
          paymentMethod: 'razorpay',
          paymentId:
            res.quotaUnlock?.paymentId || res.order.gateway_payment_id || activeQr.qrCodeId,
          utr: null,
          validDays,
          amountPaid:
            res.order.total_amount_inr || validDays * TOURNAMENT_TICKET_PRICE_INR,
          createdAt,
          expiresAt,
          status: 'active',
        };
        setPaidResult(verified);
        setStatus('idle');
        onPaymentVerified?.(verified.balanceTickets, verified);
      } else {
        setInfoMsg(
          'Payment not received yet. After scanning and paying, it unlocks automatically in a few seconds.'
        );
      }
    } finally {
      setCheckingNow(false);
    }
  };

  const handleRazorpayCheckoutFallback = async () => {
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
        else setStatus(activeQr ? 'qr_ready' : 'idle');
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
                ? `${tournamentName} · ₹${unitPrice}/Day Razorpay UPI QR`
                : `Pay ₹${unitPrice}/Day (1–30 Days) via Razorpay UPI QR`}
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
                      setActiveQr(null);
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

              {/* Active Razorpay UPI QR View */}
              {activeQr ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 flex flex-col items-center gap-3 text-center">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                    <QrCode className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
                    <span>Scan &amp; Pay ₹{activeQr.amountInr} with Any UPI App</span>
                  </div>

                  <div className="relative rounded-xl bg-white p-2.5 border border-slate-200 shadow-sm">
                    <img
                      src={activeQr.imageUrl}
                      alt={`Razorpay UPI QR code for ₹${activeQr.amountInr}`}
                      className={`w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-lg ${
                        qrExpired ? 'opacity-25 grayscale' : ''
                      }`}
                    />
                    {qrExpired && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="px-3 py-1.5 rounded-lg bg-slate-900/90 text-white text-xs font-bold">
                          QR Expired
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700">
                      <Clock className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                      <span>
                        {qrExpired ? 'Expired' : `Expires in ${formatCountdownSeconds(qrRemainingSec)}`}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700">
                      <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      <span>Waiting for payment confirmation...</span>
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    GPay · PhonePe · Paytm · BHIM · Unlocks automatically for{' '}
                    <strong>
                      {activeQr.selectedDays} {activeQr.selectedDays === 1 ? 'Day' : 'Days'}
                    </strong>{' '}
                    as soon as paid
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {!qrExpired && (
                      <button
                        type="button"
                        disabled={checkingNow}
                        onClick={() => void handleManualCheck()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        {checkingNow ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{checkingNow ? 'Checking...' : 'I Have Paid'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleGenerateQr()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Generate New QR</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleGenerateQr()}
                    className="inline-flex items-center justify-center gap-2.5 px-8 py-3 rounded-[4px] bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white font-display font-bold text-xs sm:text-sm uppercase tracking-wider shadow-md transition-colors cursor-pointer"
                  >
                    {status === 'generating_qr' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>GENERATING RAZORPAY QR...</span>
                      </>
                    ) : (
                      <>
                        <QrCode className="w-4 h-4" aria-hidden="true" />
                        <span>GENERATE RAZORPAY QR · ₹{totalAmount}</span>
                      </>
                    )}
                  </button>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
                    {(showCheckoutFallback || status === 'checkout_loading' || status === 'verifying') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRazorpayCheckoutFallback()}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[4px] bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white text-xs font-bold uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
                      >
                        <CreditCard className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {status === 'verifying'
                            ? 'VERIFYING PAYMENT...'
                            : status === 'checkout_loading'
                              ? 'OPENING RAZORPAY...'
                              : 'PAY VIA RAZORPAY CHECKOUT'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setShowCodeBox((prev) => !prev);
                      }}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[4px] bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-xs font-extrabold uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" aria-hidden="true" />
                      <span>{showCodeBox ? 'HIDE CODE BOX' : 'UNLOCK WITH CODE'}</span>
                    </button>
                  </div>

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

                  <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 text-center">
                    <ShieldCheck
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Instant Razorpay UPI QR · Automatic unlock after payment · Expires after{' '}
                      {safeDays} {safeDays === 1 ? 'Day' : 'Days'}
                    </span>
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
