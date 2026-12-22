import {
  AUCTION_UNLOCK_THEME_ID,
  type CloudflarePagesContext,
  type CloudflareThemeEnv,
  encodeBasicAuthHeader,
  getExpectedUnlockPricing,
  isValidScoreboardThemeId,
  jsonResponse,
  normalizeThemeUserId,
  parseAllowedUnlockDays,
  VALID_SCOREBOARD_THEMES,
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
        configRequired: true,
        error:
          'Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured in Cloudflare Pages environment variables.',
      },
      503
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await context.request.json();
    if (!parsed || typeof parsed !== 'object') {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const userId = normalizeThemeUserId(body.userId);
  const themeId = body.themeId;

  if (!userId) {
    return jsonResponse(
      { ok: false, error: 'Valid userId is required to generate a UPI QR code.' },
      400
    );
  }

  if (!isValidScoreboardThemeId(themeId)) {
    return jsonResponse({ ok: false, error: 'Invalid scoreboard themeId.' }, 400);
  }

  const isAuction = themeId === AUCTION_UNLOCK_THEME_ID;
  const parsedDays = isAuction ? 1 : parseAllowedUnlockDays(body.days);
  if (!parsedDays) {
    return jsonResponse(
      { ok: false, error: 'Duration must be 1, 3, or 7 days (₹1 per 24 hours).' },
      400
    );
  }

  const pricing = getExpectedUnlockPricing(themeId, parsedDays);
  const amountInr = pricing.amountInr;
  const paymentAmountPaise = pricing.amountPaise;
  const days = pricing.days;
  const closeBy = Math.floor(Date.now() / 1000) + 600;
  const themeName = VALID_SCOREBOARD_THEMES[themeId];

  try {
    const razorpayRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
      method: 'POST',
      headers: {
        Authorization: encodeBasicAuthHeader(keyId, keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'upi_qr',
        name: 'Star Event Live',
        usage: 'single_use',
        fixed_amount: true,
        payment_amount: paymentAmountPaise,
        description: isAuction
          ? `Unlock ${themeName} (One-Time Lifetime Access)`
          : `Unlock ${themeName} (${days} ${days === 1 ? 'Day' : 'Days'})`,
        close_by: closeBy,
        notes: {
          userId,
          themeId,
          days: String(days),
        },
      }),
    });

    const rzpData = (await razorpayRes.json().catch(() => null)) as {
      id?: string;
      image_url?: string;
      short_url?: string;
      close_by?: number;
      payment_amount?: number;
      error?: { description?: string; code?: string };
    } | null;

    if (!razorpayRes.ok || !rzpData?.id || !rzpData?.image_url) {
      return jsonResponse(
        {
          ok: false,
          error:
            rzpData?.error?.description ||
            'Unable to generate Razorpay UPI QR code. Verify Razorpay QR Codes API is enabled on your live account.',
        },
        razorpayRes.status >= 400 && razorpayRes.status < 500 ? razorpayRes.status : 502
      );
    }

    const effectiveCloseBy = Number(rzpData.close_by || closeBy);

    return jsonResponse({
      ok: true,
      qrCodeId: rzpData.id,
      imageUrl: rzpData.image_url,
      shortUrl: rzpData.short_url || null,
      amountInr,
      amountPaise: paymentAmountPaise,
      closeBy: effectiveCloseBy,
      expiresAtMs: effectiveCloseBy * 1000,
      userId,
      themeId,
      themeName,
      days,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error:
          err instanceof Error
            ? `Razorpay QR request failed: ${err.message}`
            : 'Razorpay QR request failed.',
      },
      502
    );
  }
}
