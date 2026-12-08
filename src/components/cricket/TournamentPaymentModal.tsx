import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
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
  clampTournamentDays,
  clearActiveQrOrderSession,
  createTournamentRazorpayOrderApi,
  createTournamentUpiOrderApi,
  emitTournamentQuotaRefresh,
  fetchTournamentQuotaStatus,
  formatPaymentDateLong,
  loadActiveQrOrderSession,
  QR_SESSION_TTL_MS,
  saveActiveQrOrderSession,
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
import { TournamentValiditySelector } from './TournamentValiditySelector';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface VerifiedTournamentPaymentResult {
  balanceTickets: number;
  orderId: string;
  paymentMethod: 'upi_qr' | 'razorpay';
  paymentId: string;
  utr?: string | null;
  validDays: number;
  amountPaid: number;
  createdAt: string;
  expiresAt: string;
  status: 'active';
}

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
  qrExpiresAt: string;
}

function formatQrSessionRemaining(expiresIso: string | null | undefined, nowMs: number): string {
  if (!expiresIso) return '30m 00s';
  const expMs = Date.parse(expiresIso);
  if (!Number.isFinite(expMs)) return '30m 00s';
  const diff = Math.max(0, expMs - nowMs);
  if (diff <= 0) return 'Refreshing...';
  const mins = Math.floor(diff / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function TournamentPaymentModal({
  open,
  mode = 'quota',
  tournamentName,
  scopeKey,
  initialTicketsCount = 1,
  allowTicketCountChange = true,
  customerEmail = '',
  customerMobile = '',
  customerName = '',
  onClose,
  onPaymentVerified,
}: TournamentPaymentModalProps) {
  const { session, getPaymentAuthHeaders } = useOverlayAccess();
  const [selectedDays, setSelectedDays] = useState<number>(() =>
    clampTournamentDays(initialTicketsCount, 1)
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
  const [nowMs, setNowMs] = useState(() => Date.now());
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
    paymentId?: string | null;
    validDays: number;
    expiresAt: string;
    status: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const safeDays = clampTournamentDays(selectedDays, 1);
  const totalAmount = safeDays * TOURNAMENT_TICKET_PRICE_INR;
  const resolvedScopeKey = useMemo(() => {
    const baseUser = (session?.accessId || customerEmail || 'guest').replace(/[^A-Za-z0-9_-]/g, '');
    const custom = (scopeKey || `${mode}:${tournamentName || 'default'}`)
      .replace(/[^A-Za-z0-9_:-]/g, '')
      .slice(0, 64);
    return `${baseUser}:${custom}`;
  }, [session?.accessId, customerEmail, scopeKey, mode, tournamentName]);

  // Reset modal state whenever opened
  useEffect(() => {
    if (!open) return;
    setSelectedDays(clampTournamentDays(initialTicketsCount, 1));
    setMethodTab('upi');
    setUtrInput('');
    setPendingOrder(null);
    setPaidSuccess(null);
    setErrorMsg(null);
    setInfoMsg(null);
  }, [open, initialTicketsCount]);

  // Live 1s clock while modal is open for QR session validity countdown
  useEffect(() => {
    if (!open || paidSuccess) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [open, paidSuccess]);

  const generateUpiOrder = useCallback(
    async (daysToUse: number, forceFresh = false) => {
      const cleanDays = clampTournamentDays(daysToUse, 1);
      setErrorMsg(null);
      setInfoMsg(null);

      // Restore active pending QR order from localStorage when returning from GPay/PhonePe/Paytm
      if (!forceFresh) {
        const cached = loadActiveQrOrderSession(resolvedScopeKey);
        if (
          cached &&
          cached.selectedDays === cleanDays &&
          cached.qrDataUrl &&
          Date.parse(cached.qrExpiresAt) > Date.now() + 15_000
        ) {
          setQrState({
            orderId: cached.orderId,
            orderToken: cached.orderToken,
            ticketsCount: cached.selectedDays,
            totalAmountInr: cached.amount,
            upiId: cached.upiId,
            payeeName: cached.payeeName,
            upiUri: cached.upiUri,
            qrDataUrl: cached.qrDataUrl,
            staticQrImageUrl: cached.staticQrImageUrl,
            qrExpiresAt: cached.qrExpiresAt,
          });
          // Refresh Razorpay availability quietly in background
          void getPaymentAuthHeaders()
            .then((headers) => fetchTournamentQuotaStatus(headers))
            .then((statusRes) => setRazorpayAvailable(statusRes.razorpayConfigured))
            .catch(() => undefined);
          return;
        }
      }

      setQrLoading(true);
      try {
        const headers = await getPaymentAuthHeaders();
        const [statusRes, orderRes] = await Promise.all([
          fetchTournamentQuotaStatus(headers),
          createTournamentUpiOrderApi(headers, {
            ticketsCount: cleanDays,
            selectedDays: cleanDays,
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
            toSafeErrorMessage(
              orderRes.error,
              `Could not generate ₹${cleanDays} UPI QR code. Please click Retry QR.`
            )
          );
          return;
        }

        const qrExpiresAt =
          orderRes.qrExpiresAt ||
          orderRes.order.qrExpiresAt ||
          new Date(Date.now() + QR_SESSION_TTL_MS).toISOString();

        const nextQr: GeneratedQrState = {
          orderId: orderRes.order.order_id,
          orderToken: orderRes.orderToken ?? null,
          ticketsCount: cleanDays,
          totalAmountInr: orderRes.order.total_amount_inr || cleanDays * TOURNAMENT_TICKET_PRICE_INR,
          upiId: orderRes.upiId,
          payeeName: orderRes.payeeName || 'Crushyyphotography',
          upiUri: orderRes.upiUri || '',
          qrDataUrl: orderRes.qrDataUrl,
          staticQrImageUrl: orderRes.staticQrImageUrl || '',
          qrExpiresAt,
        };
        setQrState(nextQr);
        saveActiveQrOrderSession(resolvedScopeKey, {
          orderId: nextQr.orderId,
          orderToken: nextQr.orderToken,
          selectedDays: cleanDays,
          amount: nextQr.totalAmountInr,
          upiId: nextQr.upiId,
          payeeName: nextQr.payeeName,
          upiUri: nextQr.upiUri,
          qrDataUrl: nextQr.qrDataUrl,
          staticQrImageUrl: nextQr.staticQrImageUrl,
          createdAt: orderRes.order.created_at || new Date().toISOString(),
          qrExpiresAt,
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
    [customerEmail, customerMobile, getPaymentAuthHeaders, resolvedScopeKey]
  );

  // Debounce QR generation slightly while dragging slider so we don't spam server calls
  useEffect(() => {
    if (!open || pendingOrder || paidSuccess) return;
    const timer = window.setTimeout(() => {
      void generateUpiOrder(safeDays, false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, safeDays, pendingOrder, paidSuccess, generateUpiOrder]);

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
          clearActiveQrOrderSession(resolvedScopeKey);
          emitTournamentQuotaRefresh();
          const nowIso = match.paid_at || new Date().toISOString();
          const validDays = clampTournamentDays(match.validDays ?? match.tickets_count, safeDays);
          const expiresAt =
            match.expiresAt ||
            new Date((Date.parse(nowIso) || Date.now()) + validDays * MS_PER_DAY).toISOString();
          const verifiedPayload: VerifiedTournamentPaymentResult = {
            balanceTickets: statusRes.balanceTickets,
            orderId: match.order_id,
            paymentMethod: 'upi_qr',
            paymentId: match.utr ? `UPI_${match.utr}` : match.order_id,
            utr: match.utr || pendingOrder.utr,
            validDays,
            amountPaid: match.total_amount_inr,
            createdAt: nowIso,
            expiresAt,
            status: 'active',
          };
          setPaidSuccess({
            orderId: match.order_id,
            ticketsCount: validDays,
            amount: match.total_amount_inr,
            balanceTickets: statusRes.balanceTickets,
            utr: verifiedPayload.utr,
            paymentId: verifiedPayload.paymentId,
            validDays,
            expiresAt,
            status: 'ACTIVE',
          });
          setPendingOrder(null);
          setInfoMsg(null);
          onPaymentVerified?.(statusRes.balanceTickets, verifiedPayload);
          return true;
        }
        if (match?.payment_status === 'FAILED') {
          setErrorMsg(
            toSafeErrorMessage(
              match.note,
              'Payment was rejected. Please verify your UTR or retry.'
            )
          );
          setPendingOrder(null);
          return false;
        }
        if (!silent) {
          setInfoMsg(
            'Still awaiting verification on Crushyyphotography UPI. Once approved, validity unlocks automatically.'
          );
        }
      } catch {
        if (!silent) setErrorMsg('Could not check payment status right now.');
      } finally {
        if (!silent) setCheckingStatus(false);
      }
      return false;
    },
    [getPaymentAuthHeaders, onPaymentVerified, pendingOrder, resolvedScopeKey, safeDays]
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

    const cleanUtr = utrInput.replace(/\D/g, '');
    if (cleanUtr.length !== 12) {
      setErrorMsg('Enter the exact 12-digit numeric UPI UTR / Reference number after paying.');
      return;
    }

    // Recover orderId from state or localStorage so switching to GPay/PhonePe/Paytm never breaks submit
    const cachedSession = loadActiveQrOrderSession(resolvedScopeKey);
    const activeOrderId = qrState?.orderId || cachedSession?.orderId || '';
    const activeOrderToken = qrState?.orderToken ?? cachedSession?.orderToken ?? null;

    setSubmittingUtr(true);
    try {
      const headers = await getPaymentAuthHeaders();
      const res = await submitTournamentUtrApi(headers, {
        orderId: activeOrderId,
        utr: cleanUtr,
        selectedDays: safeDays,
        ticketsCount: safeDays,
        orderToken: activeOrderToken,
      });
      if (!res.ok || !res.order) {
        console.error('[TournamentPaymentModal] UTR submission failed:', {
          httpStatus: res.httpStatus,
          code: res.code,
          error: res.error,
          details: res.details,
        });
        setErrorMsg(toSafeErrorMessage(res.error, 'Could not confirm payment UTR.'));
        return;
      }

      clearActiveQrOrderSession(resolvedScopeKey);
      emitTournamentQuotaRefresh();

      const unlocked =
        res.order.payment_status === 'PAID' ||
        res.order.status === 'UNLOCKED' ||
        res.quotaUnlock?.status === 'UNLOCKED';

      if (unlocked) {
        const nextBalance = res.balanceTickets ?? safeDays;
        const unlockedDays = clampTournamentDays(
          res.quotaUnlock?.validDays ?? res.order.validDays ?? res.order.tickets_count,
          safeDays
        );
        const createdAt =
          res.quotaUnlock?.createdAt ||
          res.quotaUnlock?.unlockedAt ||
          res.order.paid_at ||
          new Date().toISOString();
        const expiresAt =
          res.quotaUnlock?.expiresAt ||
          res.order.expiresAt ||
          new Date((Date.parse(createdAt) || Date.now()) + unlockedDays * MS_PER_DAY).toISOString();
        const verifiedUtr = res.quotaUnlock?.utr ?? res.order.utr ?? cleanUtr;
        const verifiedPayload: VerifiedTournamentPaymentResult = {
          balanceTickets: nextBalance,
          orderId: res.order.order_id,
          paymentMethod: 'upi_qr',
          paymentId: res.quotaUnlock?.paymentId || `UPI_${verifiedUtr}`,
          utr: verifiedUtr,
          validDays: unlockedDays,
          amountPaid: res.order.total_amount_inr || unlockedDays * TOURNAMENT_TICKET_PRICE_INR,
          createdAt,
          expiresAt,
          status: 'active',
        };

        setPaidSuccess({
          orderId: res.order.order_id,
          ticketsCount: unlockedDays,
          amount: verifiedPayload.amountPaid,
          balanceTickets: nextBalance,
          utr: verifiedUtr,
          paymentId: verifiedPayload.paymentId,
          validDays: unlockedDays,
          expiresAt,
          status: 'ACTIVE',
        });
        onPaymentVerified?.(nextBalance, verifiedPayload);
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
      setErrorMsg(toSafeErrorMessage(err, 'Network error confirming payment UTR.'));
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
      let amountPaise = Math.max(100, Math.round(safeDays * TOURNAMENT_TICKET_PRICE_INR * 100));
      let internalOrderId: string | null = null;
      let razorpayOrderId: string | undefined;

      if (razorpayAvailable) {
        const headers = await getPaymentAuthHeaders();
        const orderRes = await createTournamentRazorpayOrderApi(headers, {
          ticketsCount: safeDays,
          selectedDays: safeDays,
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
        description:
          mode === 'renew'
            ? `Renew Tournament Validity for ${safeDays} Day${safeDays > 1 ? 's' : ''}`
            : `Tournament Hosting for ${safeDays} Day${safeDays > 1 ? 's' : ''}`,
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
                selectedDays: safeDays,
              });
              if (verifyRes.ok && verifyRes.order) {
                clearActiveQrOrderSession(resolvedScopeKey);
                emitTournamentQuotaRefresh();
                const nextBal = verifyRes.balanceTickets ?? safeDays;
                const validDays = clampTournamentDays(
                  verifyRes.quotaUnlock?.validDays ??
                    verifyRes.order.validDays ??
                    verifyRes.order.tickets_count,
                  safeDays
                );
                const createdAt =
                  verifyRes.quotaUnlock?.createdAt ||
                  verifyRes.order.paid_at ||
                  new Date().toISOString();
                const expiresAt =
                  verifyRes.quotaUnlock?.expiresAt ||
                  verifyRes.order.expiresAt ||
                  new Date(
                    (Date.parse(createdAt) || Date.now()) + validDays * MS_PER_DAY
                  ).toISOString();

                const verifiedPayload: VerifiedTournamentPaymentResult = {
                  balanceTickets: nextBal,
                  orderId: verifyRes.order.order_id,
                  paymentMethod: 'razorpay',
                  paymentId,
                  utr: null,
                  validDays,
                  amountPaid: verifyRes.order.total_amount_inr || validDays * TOURNAMENT_TICKET_PRICE_INR,
                  createdAt,
                  expiresAt,
                  status: 'active',
                };
                setPaidSuccess({
                  orderId: verifyRes.order.order_id,
                  ticketsCount: validDays,
                  amount: verifiedPayload.amountPaid,
                  balanceTickets: nextBal,
                  paymentId,
                  validDays,
                  expiresAt,
                  status: 'ACTIVE',
                });
                onPaymentVerified?.(nextBal, verifiedPayload);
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

          clearActiveQrOrderSession(resolvedScopeKey);
          emitTournamentQuotaRefresh();
          const nowMsVal = Date.now();
          const createdAt = new Date(nowMsVal).toISOString();
          const expiresAt = new Date(nowMsVal + safeDays * MS_PER_DAY).toISOString();
          const verifiedPayload: VerifiedTournamentPaymentResult = {
            balanceTickets: safeDays,
            orderId: paymentId,
            paymentMethod: 'razorpay',
            paymentId,
            utr: null,
            validDays: safeDays,
            amountPaid: totalAmount,
            createdAt,
            expiresAt,
            status: 'active',
          };
          setPaidSuccess({
            orderId: paymentId,
            ticketsCount: safeDays,
            amount: totalAmount,
            balanceTickets: safeDays,
            paymentId,
            validDays: safeDays,
            expiresAt,
            status: 'ACTIVE',
          });
          onPaymentVerified?.(safeDays, verifiedPayload);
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

  const modalHeading =
    mode === 'renew'
      ? 'Renew Tournament'
      : mode === 'create'
        ? 'Tournament Hosting Pass'
        : 'Exceed Tournament Quota';

  const successHeading =
    mode === 'renew'
      ? 'Tournament Renewed!'
      : mode === 'create'
        ? 'Tournament Created & Active!'
        : 'Tournament Validity Unlocked!';

  const successCtaLabel =
    mode === 'renew'
      ? 'Return to Live Tournament'
      : mode === 'create'
        ? 'Done'
        : 'Continue to Create Tournament';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tournament-payment-modal-title"
    >
      <div className="w-full max-w-[820px] rounded-2xl bg-white shadow-2xl overflow-hidden my-auto border border-orange-200">
        {/* Split Razorpay-Style Checkout Container */}
        <div className="grid grid-cols-1 md:grid-cols-[290px_1fr]">
          {/* Left Coral / Orange Brand Summary Panel */}
          <div className="bg-gradient-to-b from-[#EA580C] via-[#DC4C1A] to-[#C2410C] text-white p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-white text-[#EA580C] font-display font-black text-base flex items-center justify-center shadow-sm shrink-0">
                    S
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="tournament-payment-modal-title"
                      className="font-display font-bold text-sm leading-tight truncate text-white"
                    >
                      {modalHeading}
                    </h3>
                    <p className="text-[10px] text-orange-100/90 font-medium truncate">
                      {tournamentName ? toSafeText(tournamentName, 'Star Event Live') : `Star Event Live · ₹${TOURNAMENT_TICKET_PRICE_INR}/Day`}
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
              <div className="rounded-xl bg-white text-slate-900 p-3.5 shadow-md space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500">Total Amount</p>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display font-black text-3xl text-slate-900 tabular-nums">
                    ₹{totalAmount}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                    ₹{TOURNAMENT_TICKET_PRICE_INR} / DAY
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 font-medium">
                  Validity: <strong className="text-slate-900">{safeDays} {safeDays === 1 ? 'Day' : 'Days'}</strong> ({safeDays * 24} hours)
                </p>
              </div>

              {/* 1 to 30 Days Validity Selector */}
              {allowTicketCountChange && !pendingOrder && !paidSuccess && (
                <TournamentValiditySelector
                  selectedDays={safeDays}
                  onChange={setSelectedDays}
                  title="Select Tournament Validity"
                  compact
                  darkSurface
                  disabled={submittingUtr || startingRazorpay}
                />
              )}

              {/* Customer Contact Pill */}
              {(customerMobile || customerEmail) && (
                <div className="rounded-xl bg-white/15 border border-white/20 px-3 py-2 text-[11px] text-white flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-orange-100 shrink-0" aria-hidden="true" />
                  <span className="truncate font-medium">
                    Using as {customerMobile || customerEmail}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/20 flex items-center gap-2 text-[11px] text-orange-100/90">
              <ShieldCheck className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
              <span>30-min QR Session · Instant Auto-Unlock</span>
            </div>
          </div>

          {/* Right White Payment Options Panel */}
          <div className="bg-white flex flex-col min-h-[440px]">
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
                    {successHeading}
                  </h4>
                  <p className="text-xs text-slate-600">
                    ₹{paidSuccess.amount} confirmed · Active for{' '}
                    <strong>
                      {paidSuccess.validDays} Day{paidSuccess.validDays > 1 ? 's' : ''}
                    </strong>
                    .
                  </p>
                </div>
                <div className="w-full max-w-xs rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 space-y-1 text-left">
                  <p className="font-bold">
                    Status:{' '}
                    <span className="font-mono font-black text-emerald-700">
                      {toSafeText(paidSuccess.status, 'ACTIVE')}
                    </span>
                  </p>
                  <p className="font-bold">
                    Order ID:{' '}
                    <span className="font-mono">{toSafeText(paidSuccess.orderId, '—')}</span>
                  </p>
                  {paidSuccess.utr && (
                    <p className="font-bold">
                      UPI UTR: <span className="font-mono">{toSafeText(paidSuccess.utr, '—')}</span>
                    </p>
                  )}
                  {paidSuccess.paymentId && !paidSuccess.utr && (
                    <p className="font-bold">
                      Payment ID:{' '}
                      <span className="font-mono">{toSafeText(paidSuccess.paymentId, '—')}</span>
                    </p>
                  )}
                  <p className="font-bold">
                    Valid Days:{' '}
                    <span className="font-mono">
                      {paidSuccess.validDays} Day{paidSuccess.validDays > 1 ? 's' : ''}
                    </span>
                  </p>
                  <p className="font-bold">
                    Expires On:{' '}
                    <span className="font-mono">{formatPaymentDateLong(paidSuccess.expiresAt)}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2.5 rounded-lg wo-btn-primary text-white text-xs font-extrabold uppercase tracking-wider"
                >
                  {successCtaLabel}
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
                    {pendingOrder.ticketsCount} day{pendingOrder.ticketsCount > 1 ? 's' : ''}) is
                    queued for verification.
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
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-[150px_1fr]">
                {/* Payment Method Sidebar Tabs */}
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-slate-800">UPI QR</p>
                          {qrState?.qrExpiresAt && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-mono font-bold text-emerald-700">
                              <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                              {formatQrSessionRemaining(qrState.qrExpiresAt, nowMs)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void generateUpiOrder(safeDays, true)}
                            disabled={qrLoading}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-orange-50 hover:bg-orange-100 border border-orange-200 text-[10px] font-bold text-[#C2410C] disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${qrLoading ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>Retry QR</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyUpi()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700"
                          >
                            {copiedUpi ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                <span>{qrState?.upiId || 'crushyyphotography@oksbi'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Scannable QR Box */}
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
                              onClick={() => void generateUpiOrder(safeDays, true)}
                              className="px-2.5 py-1.5 rounded bg-slate-900 text-white text-[11px] font-bold"
                            >
                              Retry QR
                            </button>
                          )}
                        </div>

                        <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900">
                            Scan &amp; Pay ₹{totalAmount} ({safeDays}{' '}
                            {safeDays === 1 ? 'Day' : 'Days'})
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
                          {qrState?.orderId && (
                            <p className="text-[10px] font-mono text-slate-400 truncate">
                              Order: {qrState.orderId}
                            </p>
                          )}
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

                        {infoMsg && (
                          <div className="px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium">
                            {toSafeText(infoMsg, '')}
                          </div>
                        )}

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
                          disabled={submittingUtr || qrLoading}
                          className="w-full py-2.5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
                        >
                          {submittingUtr ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                              <span>Confirming Payment...</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                              <span>Confirm Payment (₹{totalAmount})</span>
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
                          {methodTab} Payment — ₹{totalAmount} ({safeDays}{' '}
                          {safeDays === 1 ? 'Day' : 'Days'})
                        </p>
                        <p className="text-xs text-slate-600">
                          Proceed with Razorpay secure checkout to pay ₹{totalAmount} (
                          {safeDays * 100} paise) via {methodTab} and unlock your tournament
                          instantly.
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
                          : `Pay ₹${totalAmount} Instantly via Razorpay`}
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
