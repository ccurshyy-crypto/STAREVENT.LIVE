import {
  AUCTION_UNLOCK_LIFETIME_DAYS,
  AUCTION_UNLOCK_THEME_ID,
  type CloudflarePagesContext,
  type CloudflareThemeEnv,
  CUSTOM_THEME_LIFETIME_DAYS,
  DAY_MS,
  getCustomThemeFixedPriceInrEdge,
  getExpectedUnlockPricing,
  isValidScoreboardThemeId,
  jsonResponse,
  normalizeThemeUserId,
  saveUserThemeUnlockEdge,
  verifyRazorpayWebhookSignatureEdge,
} from '../_lib/themeUnlocksEdge';

interface RazorpayQrWebhookPayload {
  event?: string;
  payload?: {
    qr_code?: {
      entity?: {
        id?: string;
        payment_amount?: number;
        payments_amount_received?: number;
        notes?: Record<string, unknown>;
      };
    };
    payment?: {
      entity?: {
        id?: string;
        amount?: number;
        status?: string;
      };
    };
  };
}

export async function onRequestPost(
  context: CloudflarePagesContext<CloudflareThemeEnv>
): Promise<Response> {
  const webhookSecret = context.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return jsonResponse(
      {
        ok: false,
        error: 'RAZORPAY_WEBHOOK_SECRET is not configured in Cloudflare Pages environment.',
      },
      503
    );
  }

  const rawBody = await context.request.text();
  if (!rawBody) {
    return jsonResponse({ ok: false, error: 'Empty webhook request body.' }, 400);
  }

  const signature = context.request.headers.get('x-razorpay-signature');
  const signatureValid = await verifyRazorpayWebhookSignatureEdge(
    rawBody,
    signature,
    webhookSecret
  );

  if (!signatureValid) {
    return jsonResponse({ ok: false, error: 'Invalid Razorpay webhook signature.' }, 401);
  }

  let parsed: RazorpayQrWebhookPayload;
  try {
    parsed = JSON.parse(rawBody) as RazorpayQrWebhookPayload;
  } catch {
    return jsonResponse({ ok: false, error: 'Malformed webhook JSON payload.' }, 400);
  }

  if (parsed.event !== 'qr_code.credited') {
    return jsonResponse({
      ok: true,
      ignored: true,
      event: parsed.event || 'unknown',
    });
  }

  const qrEntity = parsed.payload?.qr_code?.entity;
  const paymentEntity = parsed.payload?.payment?.entity;
  const notes = qrEntity?.notes;

  const userId = normalizeThemeUserId(notes?.userId);
  const themeId = notes?.themeId;
  const daysNum = Number(notes?.days);

  const isAuction = themeId === AUCTION_UNLOCK_THEME_ID;
  const isCustomFixed =
    isValidScoreboardThemeId(themeId) &&
    getCustomThemeFixedPriceInrEdge(userId, themeId) !== null;
  const effectiveDays = isAuction
    ? AUCTION_UNLOCK_LIFETIME_DAYS
    : isCustomFixed
      ? CUSTOM_THEME_LIFETIME_DAYS
      : daysNum;

  if (
    !userId ||
    !isValidScoreboardThemeId(themeId) ||
    (!isAuction && !isCustomFixed && (!Number.isFinite(effectiveDays) || effectiveDays < 1 || effectiveDays > 30))
  ) {
    return jsonResponse(
      {
        ok: false,
        error: 'Missing or invalid notes (userId, themeId, days) on qr_code.credited event.',
      },
      400
    );
  }

  const expectedPaise = getExpectedUnlockPricing(themeId, effectiveDays, userId).amountPaise;
  const receivedPaise = Number(
    paymentEntity?.amount ?? qrEntity?.payments_amount_received ?? qrEntity?.payment_amount ?? 0
  );
  if (receivedPaise < expectedPaise) {
    return jsonResponse(
      {
        ok: false,
        error: 'Received payment amount is less than the required theme unlock amount.',
      },
      400
    );
  }

  const unlockedAt = Date.now();
  const expiresAt = unlockedAt + effectiveDays * DAY_MS;

  const updatedMap = await saveUserThemeUnlockEdge(context.env, {
    userId,
    themeId,
    days: effectiveDays,
    unlockedAt,
    expiresAt,
    qrCodeId: typeof qrEntity?.id === 'string' ? qrEntity.id : undefined,
    paymentId: typeof paymentEntity?.id === 'string' ? paymentEntity.id : undefined,
    source: 'razorpay_qr_webhook',
  });
  const savedEntry = updatedMap[themeId];

  return jsonResponse({
    ok: true,
    unlocked: true,
    userId,
    themeId,
    days: savedEntry?.days ?? effectiveDays,
    unlockedAt: savedEntry?.unlockedAt ?? unlockedAt,
    expiresAt: savedEntry?.expiresAt ?? expiresAt,
  });
}
