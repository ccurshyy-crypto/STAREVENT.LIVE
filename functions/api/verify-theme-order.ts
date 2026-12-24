import {
  AUCTION_UNLOCK_LIFETIME_DAYS,
  AUCTION_UNLOCK_THEME_ID,
  type CloudflarePagesContext,
  type CloudflareThemeEnv,
  CUSTOM_THEME_LIFETIME_DAYS,
  DAY_MS,
  encodeBasicAuthHeader,
  getCustomThemeFixedPriceInrEdge,
  getExpectedUnlockPricing,
  isValidScoreboardThemeId,
  jsonResponse,
  normalizeThemeUserId,
  parseAllowedUnlockDays,
  saveUserThemeUnlockEdge,
  verifyRazorpayOrderSignatureEdge,
} from '../_lib/themeUnlocksEdge';

export async function onRequestPost(
  context: CloudflarePagesContext<CloudflareThemeEnv>
): Promise<Response> {
  const keyId = context.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = context.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    return jsonResponse(
      {
        ok: false,
        unlocked: false,
        error: 'Razorpay API credentials are not configured on the server.',
      },
      503
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await context.request.json();
    if (!parsed || typeof parsed !== 'object') {
      return jsonResponse({ ok: false, unlocked: false, error: 'Invalid JSON request body.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, unlocked: false, error: 'Invalid JSON request body.' }, 400);
  }

  const razorpayOrderId =
    typeof body.razorpayOrderId === 'string' ? body.razorpayOrderId.trim() : '';
  const razorpayPaymentId =
    typeof body.razorpayPaymentId === 'string' ? body.razorpayPaymentId.trim() : '';
  const razorpaySignature =
    typeof body.razorpaySignature === 'string' ? body.razorpaySignature.trim() : '';
  const clientUserId = body.userId ? normalizeThemeUserId(body.userId) : '';

  if (
    !/^order_[A-Za-z0-9]+$/.test(razorpayOrderId) ||
    !/^pay_[A-Za-z0-9]+$/.test(razorpayPaymentId) ||
    !/^[0-9a-fA-F]{64}$/.test(razorpaySignature)
  ) {
    return jsonResponse(
      {
        ok: false,
        unlocked: false,
        error: 'Valid Razorpay order ID, payment ID, and signature are required.',
      },
      400
    );
  }

  const validSig = await verifyRazorpayOrderSignatureEdge(
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    keySecret
  );
  if (!validSig) {
    return jsonResponse(
      { ok: false, unlocked: false, error: 'Invalid Razorpay payment signature.' },
      400
    );
  }

  try {
    const authHeader = encodeBasicAuthHeader(keyId, keySecret);
    const [orderRes, paymentRes] = await Promise.all([
      fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}`, {
        headers: { Authorization: authHeader },
      }),
      fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
        headers: { Authorization: authHeader },
      }),
    ]);

    if (!orderRes.ok || !paymentRes.ok) {
      return jsonResponse(
        {
          ok: false,
          unlocked: false,
          error: 'Could not verify order payment status with Razorpay.',
        },
        502
      );
    }

    const orderData = (await orderRes.json().catch(() => null)) as {
      id?: string;
      status?: string;
      amount_paid?: number;
      notes?: Record<string, string>;
    } | null;
    const paymentData = (await paymentRes.json().catch(() => null)) as {
      id?: string;
      order_id?: string;
      amount?: number;
      status?: string;
      currency?: string;
    } | null;

    if (!orderData?.id || !paymentData?.id || paymentData.order_id !== razorpayOrderId) {
      return jsonResponse(
        { ok: false, unlocked: false, error: 'Razorpay order and payment do not match.' },
        400
      );
    }

    const notes = orderData.notes || {};
    const userId = normalizeThemeUserId(notes.userId);
    const themeId = notes.themeId;
    const isAuction = themeId === AUCTION_UNLOCK_THEME_ID;
    const isCustomFixed =
      isValidScoreboardThemeId(themeId) &&
      getCustomThemeFixedPriceInrEdge(userId, themeId) !== null;
    const parsedDays = isAuction
      ? AUCTION_UNLOCK_LIFETIME_DAYS
      : isCustomFixed
        ? CUSTOM_THEME_LIFETIME_DAYS
        : parseAllowedUnlockDays(notes.days);

    if (!userId || !isValidScoreboardThemeId(themeId) || !parsedDays) {
      return jsonResponse(
        { ok: false, unlocked: false, error: 'Invalid metadata on Razorpay order.' },
        400
      );
    }
    if (clientUserId && clientUserId !== userId) {
      return jsonResponse(
        { ok: false, unlocked: false, error: 'Order belongs to a different account.' },
        403
      );
    }

    const expectedPaise = getExpectedUnlockPricing(themeId, parsedDays, userId).amountPaise;
    const paymentStatusOk =
      paymentData.status === 'captured' || paymentData.status === 'authorized';
    const paidAmount = Math.max(Number(paymentData.amount || 0), Number(orderData.amount_paid || 0));

    if (
      !paymentStatusOk ||
      (paymentData.currency && paymentData.currency !== 'INR') ||
      paidAmount < expectedPaise
    ) {
      return jsonResponse(
        {
          ok: false,
          unlocked: false,
          error: 'Payment is incomplete or amount is less than required.',
        },
        400
      );
    }

    const unlockedAt = Date.now();
    const expiresAt = unlockedAt + parsedDays * DAY_MS;
    const updatedMap = await saveUserThemeUnlockEdge(context.env, {
      userId,
      themeId,
      days: parsedDays,
      unlockedAt,
      expiresAt,
      paymentId: razorpayPaymentId,
      source: 'razorpay_order_checkout',
    });

    return jsonResponse({
      ok: true,
      unlocked: true,
      userId,
      themeId,
      entry: updatedMap[themeId] || null,
      unlockedThemes: updatedMap,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        unlocked: false,
        error:
          err instanceof Error
            ? `Razorpay verification failed: ${err.message}`
            : 'Razorpay verification failed.',
      },
      502
    );
  }
}
