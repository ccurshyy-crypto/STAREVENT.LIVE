import {
  checkRazorpayQrCreditedEdge,
  type CloudflarePagesContext,
  type CloudflareThemeEnv,
  getUserThemeUnlocksEdge,
  jsonResponse,
  normalizeThemeUserId,
} from '../_lib/themeUnlocksEdge';

export async function onRequestGet(
  context: CloudflarePagesContext<CloudflareThemeEnv>
): Promise<Response> {
  const url = new URL(context.request.url);
  const userId = normalizeThemeUserId(url.searchParams.get('userId'));
  const qrCodeId = url.searchParams.get('qrCodeId')?.trim() || '';

  if (!userId) {
    return jsonResponse({ ok: false, error: 'Valid userId query parameter is required.' }, 400);
  }

  if (qrCodeId) {
    await checkRazorpayQrCreditedEdge(context.env, qrCodeId);
  }

  const unlockedThemes = await getUserThemeUnlocksEdge(context.env, userId);

  return jsonResponse({
    ok: true,
    userId,
    serverNow: Date.now(),
    unlockedThemes,
  });
}
