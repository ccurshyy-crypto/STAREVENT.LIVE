import {
  extractRazorpayFailureMessage,
  getWindowRazorpay,
  isLiveRazorpayKeyId,
  loadRazorpayCheckoutScript,
  sanitizeRazorpayPrefill,
} from './razorpayCheckout';
import {
  clampTournamentDays,
  createTournamentRazorpayOrderApi,
  emitTournamentQuotaRefresh,
  TOURNAMENT_TICKET_PRICE_INR,
  verifyTournamentRazorpayApi,
} from './tournamentQuota';
import { toSafeErrorMessage, toSafeText } from './safeRender';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface VerifiedRazorpayTournamentPayment {
  balanceTickets: number;
  orderId: string;
  razorpayOrderId?: string;
  paymentMethod: 'razorpay';
  paymentId: string;
  utr?: null;
  validDays: number;
  amountPaid: number;
  createdAt: string;
  expiresAt: string;
  status: 'active';
}

export interface LaunchRazorpayTournamentCheckoutParams {
  selectedDays: number;
  mode?: 'quota' | 'create' | 'renew';
  tournamentName?: string;
  customerName?: string;
  customerEmail?: string;
  customerMobile?: string;
  getPaymentAuthHeaders: () => Promise<Record<string, string>>;
  onStatusChange?: (status: 'loading' | 'checkout_open' | 'verifying' | 'idle') => void;
  onSuccess: (result: VerifiedRazorpayTournamentPayment) => void | Promise<void>;
  onError: (message: string) => void;
  onDismiss?: () => void;
}

/**
 * Immediately creates a Razorpay order for `(selectedDays * 100)` paise and opens
 * the official Razorpay Checkout modal (UPI / UPI QR + timer, Cards, Netbanking, Wallet).
 * After payment succeeds, verifies signature on the server and resolves exact
 * `paymentId`, `orderId`, `amountPaid`, `validDays`, `createdAt`, and `expiresAt`.
 */
export async function launchRazorpayTournamentCheckout(
  params: LaunchRazorpayTournamentCheckoutParams
): Promise<void> {
  const safeDays = clampTournamentDays(params.selectedDays, 1);
  const totalAmountInr = safeDays * TOURNAMENT_TICKET_PRICE_INR;

  params.onStatusChange?.('loading');

  try {
    const [sdkOk, authHeaders] = await Promise.all([
      loadRazorpayCheckoutScript(10_000),
      params.getPaymentAuthHeaders(),
    ]);

    const RazorpayCtor = getWindowRazorpay();
    if (!sdkOk || !RazorpayCtor) {
      params.onStatusChange?.('idle');
      params.onError(
        'Razorpay Checkout could not load. Please check your internet connection and retry.'
      );
      return;
    }

    // Create server-side live Razorpay order so live keys & HMAC signature verification run cleanly
    const orderRes = await createTournamentRazorpayOrderApi(authHeaders, {
      ticketsCount: safeDays,
      selectedDays: safeDays,
      customerEmail: params.customerEmail,
      customerMobile: params.customerMobile,
    });

    if (orderRes.httpStatus === 401) {
      params.onStatusChange?.('idle');
      params.onError(toSafeErrorMessage(orderRes.error, 'Please sign in again to make payment.'));
      return;
    }

    if (
      !orderRes.ok ||
      !orderRes.order ||
      !orderRes.razorpayKeyId ||
      !orderRes.razorpayOrderId ||
      !orderRes.amountPaise
    ) {
      params.onStatusChange?.('idle');
      params.onError(
        toSafeErrorMessage(
          orderRes.error,
          'Live Razorpay payment gateway is not configured on the server. Please add your live RAZORPAY_KEY_ID (rzp_live_...) and RAZORPAY_KEY_SECRET.'
        )
      );
      return;
    }

    const keyToUse = orderRes.razorpayKeyId.trim();
    if (!isLiveRazorpayKeyId(keyToUse)) {
      params.onStatusChange?.('idle');
      params.onError(
        'Razorpay live key (rzp_live_...) is required for checkout. Please switch from test keys to live keys in server settings.'
      );
      return;
    }

    const amountPaise = orderRes.amountPaise;
    const internalOrderId = orderRes.order.order_id;
    const razorpayOrderId = orderRes.razorpayOrderId;

    const safePrefill = sanitizeRazorpayPrefill({
      name: params.customerName,
      email: params.customerEmail,
      contact: params.customerMobile,
    });

    const cleanTourName = toSafeText(params.tournamentName, '').trim();
    const description =
      params.mode === 'renew'
        ? `Renew ${cleanTourName || 'Tournament'} Validity for ${safeDays} Day${safeDays > 1 ? 's' : ''}`
        : params.mode === 'create'
          ? `Tournament Hosting (${cleanTourName || 'New Tournament'}) for ${safeDays} Day${safeDays > 1 ? 's' : ''}`
          : `Exceed Tournament Limit — ${safeDays} Day${safeDays > 1 ? 's' : ''} (₹${totalAmountInr})`;

    let settled = false;

    const rzp = new RazorpayCtor({
      key: keyToUse,
      amount: amountPaise,
      currency: 'INR',
      name: 'Exceed Tournament Quota',
      description,
      ...(razorpayOrderId ? { order_id: razorpayOrderId } : {}),
      ...(safePrefill ? { prefill: safePrefill } : {}),
      notes: {
        product: 'Star Event Live Tournament Days',
        valid_days: String(safeDays),
        ...(cleanTourName ? { tournament_name: cleanTourName.slice(0, 80) } : {}),
      },
      theme: { color: '#E06247' },
      retry: { enabled: true, max_count: 2 },
      modal: {
        escape: true,
        backdropclose: false,
        ondismiss: () => {
          if (settled) return;
          settled = true;
          params.onStatusChange?.('idle');
          params.onDismiss?.();
        },
      },
      handler: async (resp) => {
        if (settled) return;
        settled = true;
        params.onStatusChange?.('verifying');

        const paymentId = toSafeText(resp?.razorpay_payment_id, '').trim();
        const respOrderId = toSafeText(resp?.razorpay_order_id, razorpayOrderId || '').trim();
        const respSignature = toSafeText(resp?.razorpay_signature, '').trim();

        if (!paymentId || !respOrderId || !respSignature) {
          params.onStatusChange?.('idle');
          params.onError('Incomplete Razorpay verification response. Please try again.');
          return;
        }

        // Strictly verify payment signature & persist to backend ledger
        try {
          const verifyHeaders = await params.getPaymentAuthHeaders();
          const verifyRes = await verifyTournamentRazorpayApi(verifyHeaders, {
            orderId: internalOrderId,
            razorpayOrderId: respOrderId,
            razorpayPaymentId: paymentId,
            razorpaySignature: respSignature,
            selectedDays: safeDays,
          });

          if (verifyRes.ok && verifyRes.order) {
            emitTournamentQuotaRefresh();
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
            const createdMs = Date.parse(createdAt) || Date.now();
            const expiresAt =
              verifyRes.quotaUnlock?.expiresAt ||
              verifyRes.order.expiresAt ||
              new Date(createdMs + validDays * MS_PER_DAY).toISOString();
            const nextBalance =
              typeof verifyRes.balanceTickets === 'number'
                ? verifyRes.balanceTickets
                : validDays;

            const verified: VerifiedRazorpayTournamentPayment = {
              balanceTickets: nextBalance,
              orderId: verifyRes.order.order_id,
              razorpayOrderId: respOrderId,
              paymentMethod: 'razorpay',
              paymentId,
              utr: null,
              validDays,
              amountPaid:
                verifyRes.order.total_amount_inr || validDays * TOURNAMENT_TICKET_PRICE_INR,
              createdAt,
              expiresAt,
              status: 'active',
            };
            params.onStatusChange?.('idle');
            await params.onSuccess(verified);
            return;
          }

          params.onStatusChange?.('idle');
          params.onError(
            toSafeErrorMessage(
              verifyRes.error,
              'Razorpay payment signature verification failed.'
            )
          );
          return;
        } catch (verifyErr) {
          params.onStatusChange?.('idle');
          params.onError(
            toSafeErrorMessage(
              verifyErr,
              'Could not verify Razorpay payment on the server. Please retry.'
            )
          );
          return;
        }
      },
    });

    rzp.on?.('payment.failed', (failPayload) => {
      if (settled) return;
      settled = true;
      params.onStatusChange?.('idle');
      params.onError(
        extractRazorpayFailureMessage(
          failPayload,
          'Razorpay payment failed. Please try again.'
        )
      );
    });

    params.onStatusChange?.('checkout_open');
    rzp.open();
  } catch (err) {
    params.onStatusChange?.('idle');
    params.onError(
      toSafeErrorMessage(err, 'Could not start Razorpay Checkout. Please try again.')
    );
  }
}
