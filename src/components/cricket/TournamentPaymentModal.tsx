import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { useOverlayAccess } from '../../context/OverlayAccessContext';
import {
  createTournamentRazorpayOrderApi,
  createTournamentUpiOrderApi,
  emitTournamentQuotaRefresh,
  fetchTournamentQuotaStatus,
  formatPaymentDateLong,
  submitTournamentUtrApi,
  TOURNAMENT_TICKET_PRICE_INR,
  verifyTournamentRazorpayApi,
} from '../../lib/tournamentQuota';
import { toSafeErrorMessage, toSafeText } from '../../lib/safeRender';
import {
  extractRazorpayFailureMessage,
  getRazorpayKeyId,
  getWindowRazorpay,
  loadRazorpayCheckoutScript,
  sanitizeRazorpayPrefill,
} from '../../lib/razorpayCheckout';

export interface TournamentPaymentModalProps {
  open: boolean;
  initialTicketsCount?: number;
  allowTicketCountChange?: boolean;
  customerEmail?: string;
  customerMobile?: string;
  customerName?: string;
  onClose: () => void;
  onPaymentVerified?: (balanceTickets: number) => void;
}

type CheckoutMethodTab = 'upi' | 'cards' | 'netbanking' | 'wallet';

interface GeneratedQrState {
  orderId: string;
  orderToken: string | null;
  ticketsCount: number;
  totalAmountInr: number;
  upiId: string;
  payeeName: string;
  upiUri: string;
  qrDataUrl: string;
  staticQrImageUrl: string;
}

export function TournamentPaymentModal({
  open,
  initialTicketsCount = 1,
  allowTicketCountChange = false,
  customerEmail = '',
  customerMobile = '',
  customerName = '',
  onClose,
  onPaymentVerified,
}: TournamentPaymentModalProps) {
  const { getPaymentAuthHeaders } = useOverlayAccess();
  const [ticketsCount, setTicketsCount] = useState<number>(
    Math.max(1, Math.min(10, Math.floor(initialTicketsCount || 1)))
  );
  const [methodTab, setMethodTab] = useState<CheckoutMethodTab>('upi');
  const [qrLoading, setQrLoading] = useState(false);
  const [qrState, setQrState] = useState<GeneratedQrState | null>(null);
  const [razorpayAvailable, setRazorpayAvailable] = useState(false);
  const [startingRazorpay, setStartingRazorpay] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<{
    orderId: string;
    utr: string;
    ticketsCount: number;
    amount: number;
  } | null>(null);
  const [paidSuccess, setPaidSuccess] = useState<{
    orderId: string;
    ticketsCount: number;
    amount: number;
    balanceTickets: number;
    utr?: string | null;
    validDays?: number;
    expiresAt?: string | null;
    status?: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const totalAmount = ticketsCount * TOURNAMENT_TICKET_PRICE_INR;

  useEffect(() => {
    if (!open) return;
    setTicketsCount(Math.max(1, Math.min(10, Math.floor(initialTicketsCount || 1))));
    setMethodTab('upi');
    setUtrInput('');
    setPendingOrder(null);
    setPaidSuccess(null);
    setErrorMsg(null);
    setInfoMsg(null);
  }, [open, initialTicketsCount]);

  const generateUpiOrder = useCallback(
    async (countToUse: number) => {
      setQrLoading(true);
      setErrorMsg(null);
      setInfoMsg(null);
      try {
        const headers = await getPaymentAuthHeaders();
        const [statusRes, orderRes] = await Promise.all([
          fetchTournamentQuotaStatus(headers),
          createTournamentUpiOrderApi(headers, {
            ticketsCount: countToUse,
            customerEmail,
            customerMobile,
          }),
        ]);
        setRazorpayAvailable(statusRes.razorpayConfigured);

        if (!orderRes.ok || !orderRes.order || !orderRes.qrDataUrl || !orderRes.upiId) {
          console.error('[TournamentPaymentModal] UPI QR order generation failed:', {
            httpStatus: orderRes.httpStatus,
            code: orderRes.code,
            error: orderRes.error,
            details: orderRes.details,
          });
          setQrState(null);
          setErrorMsg(
            toSafeErrorMessage(orderRes.error, 'Could not generate ₹1 UPI QR code. Please retry.')
          );
          return;
        }
        setQrState({
          orderId: orderRes.order.order_id,
          orderToken: orderRes.orderToken ?? null,
          ticketsCount: orderRes.order.tickets_count,
          totalAmountInr: orderRes.order.total_amount_inr,
          upiId: orderRes.upiId,
          payeeName: orderRes.payeeName || 'Crushyyphotography',
          upiUri: orderRes.upiUri || '',
          qrDataUrl: orderRes.qrDataUrl,
          staticQrImageUrl: orderRes.staticQrImageUrl || '',
        });
      } catch (err) {
        console.error('[TournamentPaymentModal] Unexpected error generating UPI QR:', err);
        setQrState(null);
        setErrorMsg(
          toSafeErrorMessage(err, 'Network error generating UPI QR code. Please retry.')
        );
      } finally {
        setQrLoading(false);
      }
    },
    [customerEmail, customerMobile, getPaymentAuthHeaders]
  );

  useEffect(() => {
    if (!open || pendingOrder || paidSuccess) return;
    void generateUpiOrder(ticketsCount);
  }, [open, ticketsCount, pendingOrder, paidSuccess, generateUpiOrder]);

  const checkPendingOrderNow = useCallback(
    async (silent = false) => {
      if (!pendingOrder) return false;
      if (!silent) {
        setCheckingStatus(true);
        setErrorMsg(null);
      }
      try {
        const headers = await getPaymentAuthHeaders();
        const statusRes = await fetchTournamentQuotaStatus(headers);
        const match = statusRes.payments.find((p) => p.order_id === pendingOrder.orderId);
        if (match?.payment_status === 'PAID') {
          emitTournamentQuotaRefresh();
          setPaidSuccess({
            orderId: match.order_id,
            ticketsCount: match.tickets_count,
            amount: match.total_amount_inr,
            balanceTickets: statusRes.balanceTickets,
          });
          setPendingOrder(null);
          setInfoMsg(null);
          onPaymentVerified?.(statusRes.balanceTickets);
          return true;
        }
        if (match?.payment_status === 'FAILED') {
          setErrorMsg(
            toSafeErrorMessage(
              match.note,
              'Payment was rejected by admin. Please verify your UTR or retry.'
            )
          );
          setPendingOrder(null);
          return false;
        }
        if (!silent) {
          setInfoMsg(
            'Still awaiting verification on Crushyyphotography UPI. Once approved, tickets are credited automatically.'
          );
        }
      } catch {
        if (!silent) setErrorMsg('Could not check payment status right now.');
      } finally {
        if (!silent) setCheckingStatus(false);
      }
      return false;
    },
    [getPaymentAuthHeaders, onPaymentVerified, pendingOrder]
  );

  useEffect(() => {
    if (!open || !pendingOrder || paidSuccess) return;
    const timer = window.setInterval(() => {
      void checkPendingOrderNow(true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [open, pendingOrder, paidSuccess, checkPendingOrderNow]);

  if (!open) return null;

  const handleCopyUpi = async () => {
    const upi = qrState?.upiId || 'crushyyphotography@oksbi';
    try {
      await navigator.clipboard.writeText(upi);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const handleSubmitUtr = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!qrState?.orderId) {
      setErrorMsg('Please wait for the UPI QR order to load or click Retry QR first.');
      return;
    }
    const cleanUtr = utrInput.replace(/\D/g, '');
    if (cleanUtr.length !== 12) {
      setErrorMsg('Enter the exact 12-digit numeric UPI UTR / Reference number after paying.');
      return;
    }

    setSubmittingUtr(true);
    try {
      const headers = await getPaymentAuthHeaders();
      const res = await submitTournamentUtrApi(headers, {
        orderId: qrState.orderId,
        utr: cleanUtr,
        orderToken: qrState.orderToken,
      });
      if (!res.ok || !res.order) {
        console.error('[TournamentPaymentModal] UTR submission failed:', {
          httpStatus: res.httpStatus,
          code: res.code,
          error: res.error,
          details: res.details,
        });
        setErrorMsg(toSafeErrorMessage(res.error, 'Could not submit UTR reference.'));
        return;
      }
      emitTournamentQuotaRefresh();
      const unlocked =
        res.order.payment_status === 'PAID' ||
        res.order.status === 'UNLOCKED' ||
        res.quotaUnlock?.status === 'UNLOCKED';
      if (unlocked) {
        const nextBalance = res.balanceTickets ?? ticketsCount;
        const unlockedDays =
          res.quotaUnlock?.validDays ?? res.order.validDays ?? res.order.tickets_count;
        const unlockedExpiresAt = res.quotaUnlock?.expiresAt ?? res.order.expiresAt ?? null;
        setPaidSuccess({
          orderId: res.order.order_id,
          ticketsCount: res.order.tickets_count,
          amount: res.order.total_amount_inr,
          balanceTickets: nextBalance,
          utr: res.quotaUnlock?.utr ?? res.order.utr ?? cleanUtr,
          validDays: unlockedDays,
          expiresAt: unlockedExpiresAt,
          status: 'UNLOCKED',
        });
        onPaymentVerified?.(nextBalance);
        return;
      }
      setPendingOrder({
        orderId: res.order.order_id,
        utr: cleanUtr,
        ticketsCount: res.order.tickets_count,
        amount: res.order.total_amount_inr,
      });
    } catch (err) {
      console.error('[TournamentPaymentModal] Unexpected error submitting UTR:', err);
      setErrorMsg(toSafeErrorMessage(err, 'Network error submitting UTR reference.'));
    } finally {
      setSubmittingUtr(false);
    }
  };

  const handleRazorpayCheckout = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setStartingRazorpay(true);
    try {
      const sdkOk = await loadRazorpayCheckoutScript(10_000);
      const RazorpayCtor = getWindowRazorpay();
      if (!sdkOk || !RazorpayCtor) {
        setErrorMsg('Razorpay checkout script could not load. Please use UPI QR instead.');
        return;
      }
      const safePrefill = sanitizeRazorpayPrefill({
        name: customerName,
        email: customerEmail,
        contact: customerMobile,
      });

      let keyToUse = getRazorpayKeyId();
      let amountPaise = Math.max(100, Math.round(totalAmount * 100));
      let internalOrderId: string | null = null;
      let razorpayOrderId: string | undefined;

      if (razorpayAvailable) {
        const headers = await getPaymentAuthHeaders();
        const orderRes = await createTournamentRazorpayOrderApi(headers, {
          ticketsCount,
          customerEmail,
          customerMobile,
        });
        if (
          orderRes.ok &&
          orderRes.order &&
          orderRes.razorpayKeyId &&
          orderRes.razorpayOrderId &&
          orderRes.amountPaise
        ) {
          keyToUse = orderRes.razorpayKeyId;
          amountPaise = orderRes.amountPaise;
          internalOrderId = orderRes.order.order_id;
          razorpayOrderId = orderRes.razorpayOrderId;
        }
      }

      let paymentSettled = false;

      const rzp = new RazorpayCtor({
        key: keyToUse,
        amount: amountPaise,
        currency: 'INR',
        name: 'Star Event Live',
        description: `${ticketsCount} Tournament Ticket${ticketsCount > 1 ? 's' : ''} (₹${TOURNAMENT_TICKET_PRICE_INR} each)`,
        ...(razorpayOrderId ? { order_id: razorpayOrderId } : {}),
        ...(safePrefill ? { prefill: safePrefill } : {}),
        theme: { color: '#EA580C' },
        retry: { enabled: true, max_count: 2 },
        modal: {
          escape: true,
          backdropclose: false,
          ondismiss: () => {
            if (paymentSettled) return;
            paymentSettled = true;
            setInfoMsg('Razorpay checkout closed before payment completed.');
          },
        },
        handler: async (resp) => {
          if (paymentSettled) return;
          paymentSettled = true;
          const paymentId = toSafeText(resp?.razorpay_payment_id, '').trim();
          if (!paymentId) {
            setErrorMsg('Razorpay payment ID missing. Please try again.');
            return;
          }

          if (internalOrderId && resp?.razorpay_order_id && resp?.razorpay_signature) {
            try {
              const authHdrs = await getPaymentAuthHeaders();
              const verifyRes = await verifyTournamentRazorpayApi(authHdrs, {
                orderId: internalOrderId,
                razorpayOrderId: toSafeText(resp.razorpay_order_id, ''),
                razorpayPaymentId: paymentId,
                razorpaySignature: toSafeText(resp.razorpay_signature, ''),
              });
              if (verifyRes.ok && verifyRes.order) {
                emitTournamentQuotaRefresh();
                const nextBal = verifyRes.balanceTickets ?? ticketsCount;
                setPaidSuccess({
                  orderId: verifyRes.order.order_id,
                  ticketsCount: verifyRes.order.tickets_count,
                  amount: verifyRes.order.total_amount_inr,
                  balanceTickets: nextBal,
                });
                onPaymentVerified?.(nextBal);
              } else {
                setErrorMsg(
                  toSafeErrorMessage(
                    verifyRes.error,
                    'Razorpay signature verification failed.'
                  )
                );
              }
            } catch (verifyErr) {
              setErrorMsg(
                toSafeErrorMessage(verifyErr, 'Razorpay verification failed. Please retry.')
              );
            }
            return;
          }

          emitTournamentQuotaRefresh();
          setPaidSuccess({
            orderId: paymentId,
            ticketsCount,
            amount: totalAmount,
            balanceTickets: ticketsCount,
          });
          onPaymentVerified?.(ticketsCount);
        },
      });
      rzp.on?.('payment.failed', (failPayload) => {
        if (paymentSettled) return;
        paymentSettled = true;
        setErrorMsg(
          extractRazorpayFailureMessage(
            failPayload,
            'Razorpay payment failed. Please try again.'
          )
        );
      });
      rzp.open();
    } catch (initErr) {
      setErrorMsg(toSafeErrorMessage(initErr, 'Could not initialize Razorpay checkout.'));
    } finally {
      setStartingRazorpay(false);
    }
  };

  const methodTabs: Array<{
    id: CheckoutMethodTab;
    label: string;
    sub: string;
    icon: typeof QrCode;
  }> = [
    { id: 'upi', label: 'UPI', sub: 'GPay · PhonePe · Paytm', icon: QrCode },
    { id: 'cards', label: 'Cards', sub: 'Visa · Mastercard · RuPay', icon: CreditCard },
    { id: 'netbanking', label: 'Netbanking', sub: 'All Indian Banks', icon: Building2 },
    { id: 'wallet', label: 'Wallet', sub: 'Paytm · PhonePe · Amazon', icon: Wallet },
  ];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-payment-modal-title"
    >
      <div className="w-full max-w-[780px] rounded-2xl bg-white shadow-2xl overflow-hidden my-auto border border-orange-200">
        {/* Split Razorpay-Style Checkout Container */}
        <div className="grid grid-cols-1 md:grid-cols-[270px_1fr]">
          {/* Left Coral / Orange Brand Summary Panel */}
          <div className="bg-gradient-to-b from-[#EA580C] via-[#DC4C1A] to-[#C2410C] text-white p-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-white text-[#EA580C] font-display font-black text-base flex items-center justify-center shadow-sm shrink-0">
                    E
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="tournament-payment-modal-title"
                      className="font-display font-bold text-sm leading-tight truncate text-white"
                    >
                      Exceed Tournament Quota
                    </h3>
                    <p className="text-[10px] text-orange-100/90 font-medium">
                      Star Event Live · ₹{TOURNAMENT_TICKET_PRICE_INR}/Tournament
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close payment checkout"
                  className="md:hidden p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Price Summary Box */}
              <div className="rounded-xl bg-white text-slate-900 p-4 shadow-md space-y-2">
                <p className="text-[11px] font-semibold text-slate-500">Price Summary</p>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display font-black text-3xl text-slate-900 tabular-nums">
                    ₹{totalAmount}
                  </span>
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    ₹{TOURNAMENT_TICKET_PRICE_INR} ONLY
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {ticketsCount} Tournament Ticket{ticketsCount > 1 ? 's' : ''} × ₹
                  {TOURNAMENT_TICKET_PRICE_INR}
                </p>

                {allowTicketCountChange && !pendingOrder && !paidSuccess && (
                  <div className="pt-2 border-t border-slate-100">
                    <label
                      htmlFor="modal-ticket-count"
                      className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1"
                    >
                      No of Tournament Exceed
                    </label>
                    <select
                      id="modal-ticket-count"
                      value={ticketsCount}
                      onChange={(e) => setTicketsCount(Number(e.target.value) || 1)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 focus:border-[#EA580C] focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <option key={n} value={n}>
                          {n} Tournament{n > 1 ? 's' : ''} (₹{n * TOURNAMENT_TICKET_PRICE_INR})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Customer Contact Pill */}
              {(customerMobile || customerEmail) && (
                <div className="rounded-xl bg-white/15 border border-white/20 px-3.5 py-2.5 text-xs text-white flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-orange-100 shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">
                    Using as {customerMobile || customerEmail}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/20 flex items-center gap-2 text-[11px] text-orange-100/90">
              <ShieldCheck className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
              <span>100% Server-Verified Secure Payment</span>
            </div>
          </div>

          {/* Right White Payment Options Panel */}
          <div className="bg-white flex flex-col min-h-[420px]">
            {/* Top Bar */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <h4 className="font-display font-bold text-sm text-slate-900">Payment Options</h4>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close payment checkout"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {paidSuccess ? (
              <div className="flex-1 p-6 flex flex-col items-center justify-center text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 border-2 border-emerald-500 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-9 h-9" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-display font-black text-xl text-slate-900">
                    Tournament Quota Unlocked!
                  </h4>
                  <p className="text-xs text-slate-600">
                    ₹{paidSuccess.amount} confirmed · {paidSuccess.ticketsCount} tournament ticket
                    {paidSuccess.ticketsCount > 1 ? 's' : ''} added to your account.
                  </p>
                </div>
                <div className="w-full max-w-xs rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 space-y-1 text-left">
                  <p className="font-bold">
                    Status:{' '}
                    <span className="font-mono font-black text-emerald-700">
                      {toSafeText(paidSuccess.status, 'UNLOCKED')}
                    </span>
                  </p>
                  <p className="font-bold">
                    Order ID: <span className="font-mono">{toSafeText(paidSuccess.orderId, '—')}</span>
                  </p>
                  {paidSuccess.utr && (
                    <p className="font-bold">
                      UPI UTR: <span className="font-mono">{toSafeText(paidSuccess.utr, '—')}</span>
                    </p>
                  )}
                  {typeof paidSuccess.validDays === 'number' && paidSuccess.validDays > 0 && (
                    <p className="font-bold">
                      Valid Days:{' '}
                      <span className="font-mono">
                        {paidSuccess.validDays} Day{paidSuccess.validDays > 1 ? 's' : ''}
                      </span>
                    </p>
                  )}
                  {paidSuccess.expiresAt && (
                    <p className="font-bold">
                      Expires On:{' '}
                      <span className="font-mono">{formatPaymentDateLong(paidSuccess.expiresAt)}</span>
                    </p>
                  )}
                  <p className="font-bold">
                    Balance Tournaments:{' '}
                    <span className="text-emerald-700 font-black">
                      {paidSuccess.balanceTickets}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider"
                >
                  Continue to Create Tournament
                </button>
              </div>
            ) : pendingOrder ? (
              <div className="flex-1 p-5 flex flex-col justify-center space-y-4">
                <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 text-center space-y-2">
                  <div className="w-11 h-11 rounded-full bg-amber-100 border border-amber-400 text-amber-700 flex items-center justify-center mx-auto">
                    <Clock className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h4 className="font-display font-bold text-base text-slate-900">
                    Payment Reference Submitted
                  </h4>
                  <p className="text-xs text-slate-600">
                    Your 12-digit UTR for <strong>₹{pendingOrder.amount}</strong> (
                    {pendingOrder.ticketsCount} ticket{pendingOrder.ticketsCount > 1 ? 's' : ''}) is
                    queued for verification. Once approved, your Balance Tournaments updates
                    automatically.
                  </p>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700 space-y-1">
                  <p>
                    <span className="font-bold text-slate-900">Order ID:</span>{' '}
                    <span className="font-mono">{pendingOrder.orderId}</span>
                  </p>
                  <p>
                    <span className="font-bold text-slate-900">UTR Ref:</span>{' '}
                    <span className="font-mono font-bold text-emerald-700">{pendingOrder.utr}</span>
                  </p>
                  <p>
                    <span className="font-bold text-slate-900">Status:</span>{' '}
                    <span className="font-bold text-amber-700">Pending Verification</span>
                  </p>
                </div>

                {infoMsg && (
                  <p className="px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium">
                    {toSafeText(infoMsg, '')}
                  </p>
                )}
                {errorMsg && (
                  <p className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                    {toSafeText(errorMsg, 'Payment error.')}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    disabled={checkingStatus}
                    onClick={() => void checkPendingOrderNow(false)}
                    className="flex-1 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{checkingStatus ? 'Checking...' : 'Check Status Now'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-[155px_1fr]">
                {/* Payment Method Sidebar Tabs (UPI, Cards, Netbanking, Wallet) */}
                <div className="border-b sm:border-b-0 sm:border-r border-slate-200 bg-slate-50/70 p-2 flex sm:flex-col gap-1 overflow-x-auto">
                  {methodTabs.map((tab) => {
                    const Icon = tab.icon;
                    const active = methodTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMethodTab(tab.id)}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors shrink-0 sm:shrink ${
                          active
                            ? 'bg-white text-[#EA580C] border border-orange-200 shadow-xs font-bold'
                            : 'text-slate-600 hover:bg-white/70 hover:text-slate-900 font-medium'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-xs leading-tight truncate">{tab.label}</p>
                          <p className="hidden sm:block text-[9px] text-slate-400 truncate mt-0.5">
                            {tab.sub}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Active Payment Method Content */}
                <div className="p-4 sm:p-5 space-y-3.5">
                  {methodTab === 'upi' ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-800">UPI QR</p>
                        <button
                          type="button"
                          onClick={() => void handleCopyUpi()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700"
                        >
                          {copiedUpi ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                              <span>Copied UPI</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>{qrState?.upiId || 'crushyyphotography@oksbi'}</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Scannable QR Box (Razorpay UPI QR Style) */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col sm:flex-row items-center gap-3.5">
                        <div className="w-36 h-36 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 p-1.5">
                          {qrLoading ? (
                            <Loader2
                              className="w-6 h-6 animate-spin text-[#EA580C]"
                              aria-hidden="true"
                            />
                          ) : qrState?.qrDataUrl ? (
                            <img
                              src={qrState.qrDataUrl}
                              alt={`Scan to pay ₹${totalAmount} UPI QR`}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => void generateUpiOrder(ticketsCount)}
                              className="px-2.5 py-1.5 rounded bg-slate-900 text-white text-[11px] font-bold"
                            >
                              Retry QR
                            </button>
                          )}
                        </div>

                        <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900">
                            Scan the QR using any UPI App
                          </p>
                          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 text-[10px] font-extrabold">
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                              GPay
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-purple-700">
                              PhonePe
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-sky-700">
                              Paytm
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-emerald-700">
                              BHIM
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Pay exact <strong className="text-slate-900">₹{totalAmount}</strong> to{' '}
                            <strong className="text-slate-800">
                              {qrState?.payeeName || 'Crushyyphotography'}
                            </strong>
                          </p>
                          {qrState?.upiUri && (
                            <a
                              href={qrState.upiUri}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold"
                            >
                              <Smartphone className="w-3.5 h-3.5 text-[#FFE600]" aria-hidden="true" />
                              <span>Pay ₹{totalAmount} in UPI App</span>
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Submit 12-Digit UTR Form */}
                      <form onSubmit={handleSubmitUtr} className="space-y-2.5">
                        <div>
                          <label
                            htmlFor="tournament-utr-input"
                            className="block text-[11px] font-bold text-slate-700 mb-1"
                          >
                            Enter 12-Digit UPI UTR / Ref No. After Paying ₹{totalAmount}
                          </label>
                          <input
                            id="tournament-utr-input"
                            type="text"
                            inputMode="numeric"
                            maxLength={12}
                            required
                            value={utrInput}
                            onChange={(e) =>
                              setUtrInput(e.target.value.replace(/\D/g, '').slice(0, 12))
                            }
                            placeholder="12-digit UTR number (e.g. 434212345678)"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono font-bold text-slate-900 placeholder:text-slate-400 focus:border-[#EA580C] focus:outline-none"
                          />
                        </div>

                        {errorMsg && (
                          <div
                            role="alert"
                            className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start gap-1.5"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{toSafeText(errorMsg, 'Payment error.')}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={submittingUtr || qrLoading || !qrState}
                          className="w-full py-2.5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
                        >
                          {submittingUtr ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                              <span>Submitting Payment Proof...</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                              <span>Confirm ₹{totalAmount} Payment</span>
                            </>
                          )}
                        </button>
                      </form>

                      <button
                        type="button"
                        disabled={startingRazorpay}
                        onClick={() => void handleRazorpayCheckout()}
                        className="w-full py-2.5 rounded-lg border border-orange-300 bg-orange-50 hover:bg-orange-100 text-[#C2410C] text-xs font-extrabold uppercase tracking-wider transition-colors"
                      >
                        {startingRazorpay
                          ? 'Opening Razorpay...'
                          : `Pay ₹${totalAmount} Instantly via Razorpay`}
                      </button>
                    </>
                  ) : (
                    <div className="h-full flex flex-col justify-center space-y-4 py-4">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                        <p className="text-sm font-bold text-slate-900 capitalize">
                          {methodTab} Payment — ₹{totalAmount}
                        </p>
                        <p className="text-xs text-slate-600">
                          Proceed with Razorpay secure checkout to pay ₹{totalAmount} via {methodTab} (UPI, Cards, Netbanking &amp; Wallets).
                        </p>
                      </div>

                      {errorMsg && (
                        <div
                          role="alert"
                          className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold"
                        >
                          {toSafeText(errorMsg, 'Payment error.')}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={startingRazorpay}
                        onClick={() => void handleRazorpayCheckout()}
                        className="w-full py-3 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider"
                      >
                        {startingRazorpay
                          ? 'Opening Razorpay Checkout...'
                          : `Pay ₹${totalAmount} with Razorpay`}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
