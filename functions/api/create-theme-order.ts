import {
  AUCTION_UNLOCK_THEME_ID,
  type CloudflarePagesContext,
  type CloudflareThemeEnv,
  encodeBasicAuthHeader,
  getCustomThemeFixedPriceInrEdge,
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
          'Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.',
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
    return jsonResponse({ ok: false, error: 'Valid userId is required.' }, 400);
  }
  if (!isValidScoreboardThemeId(themeId)) {
    return jsonResponse({ ok: false, error: 'Invalid scoreboard themeId.' }, 400);
  }

  const isAuction = themeId === AUCTION_UNLOCK_THEME_ID;
  const isCustomFixed = getCustomThemeFixedPriceInrEdge(userId, themeId) !== null;
  const parsedDays = isAuction || isCustomFixed ? 1 : parseAllowedUnlockDays(body.days);
  if (!parsedDays) {
    return jsonResponse(
      { ok: false, error: 'Duration must be 1, 3, or 7 days (₹1 per 24 hours).' },
      400
    );
  }

  const pricing = getExpectedUnlockPricing(themeId, parsedDays, userId);
  const themeName = VALID_SCOREBOARD_THEMES[themeId];
  const receipt = `thm_${themeId.replace(/[^a-z0-9]/gi, '').slice(0, 10)}_${Date.now()}`.slice(
    0,
    40
  );

  try {
    const razorpayRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: encodeBasicAuthHeader(keyId, keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: pricing.amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          userId,
          themeId,
          days: String(pricing.days),
        },
      }),
    });

    const rzpOrder = (await razorpayRes.json().catch(() => null)) as {
      id?: string;
      amount?: number;
      currency?: string;
      error?: { description?: string };
    } | null;

    if (!razorpayRes.ok || !rzpOrder?.id) {
      return jsonResponse(
        {
          ok: false,
          error:
            rzpOrder?.error?.description ||
            'Unable to create Razorpay checkout order. Please try again.',
        },
        razorpayRes.status >= 400 && razorpayRes.status < 500 ? razorpayRes.status : 502
      );
    }

    return jsonResponse({
      ok: true,
      keyId,
      orderId: rzpOrder.id,
      amountInr: pricing.amountInr,
      amountPaise: pricing.amountPaise,
      currency: 'INR',
      userId,
      themeId,
      themeName,
      days: pricing.days,
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error:
          err instanceof Error
            ? `Razorpay order request failed: ${err.message}`
            : 'Razorpay order request failed.',
      },
      502
    );
  }
}
