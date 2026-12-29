export type ScoreboardThemeId =
  | 'tata-ipl-2022'
  | 'worldcup'
  | 'lightning-pro'
  | 'star-navy-orange'
  | 'carbon-red-pro'
  | 'royal-hex-pro'
  | 'star-pulse-pro'
  | 'auction-scoreboard'
  | 'wedding-bottom-frame';

export interface ThemeUnlockEntry {
  themeId: ScoreboardThemeId;
  unlockedAt: number;
  expiresAt: number;
  days: number;
  amountInr: number;
  qrCodeId?: string;
  paymentId?: string;
  source: 'razorpay_qr_webhook' | 'razorpay_qr_poll' | 'razorpay_order_checkout' | 'admin_grant';
}

export type ThemeUnlocksMap = Partial<Record<ScoreboardThemeId, ThemeUnlockEntry>>;

export interface KVNamespaceLike {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void>;
}

export interface CloudflareThemeEnv {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  THEME_UNLOCKS_KV?: KVNamespaceLike;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DATABASE_ID?: string;
  FIREBASE_DATABASE_URL?: string;
  FIREBASE_DATABASE_AUTH_SECRET?: string;
}

export interface CloudflarePagesContext<E = CloudflareThemeEnv> {
  request: Request;
  env: E;
  params: Record<string, string | string[]>;
  waitUntil?: (promise: Promise<unknown>) => void;
}

export const VALID_SCOREBOARD_THEMES: Readonly<Record<ScoreboardThemeId, string>> = {
  'tata-ipl-2022': 'TATA IPL 2022',
  worldcup: 'WorldCup Broadcast',
  'lightning-pro': 'Lightning Premier',
  'star-navy-orange': 'Star Navy Orange',
  'carbon-red-pro': 'Carbon Red Pro',
  'royal-hex-pro': 'Royal Hex Pro',
  'star-pulse-pro': 'IPL 25',
  'auction-scoreboard': 'Auction Scoreboard Studio',
  'wedding-bottom-frame': 'Haldi & Wedding Bottom Frame',
};

export const AUCTION_UNLOCK_THEME_ID: ScoreboardThemeId = 'auction-scoreboard';
export const AUCTION_UNLOCK_PRICE_INR = 3500;
export const AUCTION_UNLOCK_PRICE_PAISE = AUCTION_UNLOCK_PRICE_INR * 100;
export const AUCTION_UNLOCK_LIFETIME_DAYS = 3650;
export const CUSTOM_THEME_LIFETIME_DAYS = 3650;

export const WEDDING_FRAME_THEME_ID: ScoreboardThemeId = 'wedding-bottom-frame';
export const WEDDING_FRAME_PRICE_PER_DAY_INR = 50;

export const ADMIN_GRANTED_AUCTION_IDS: ReadonlySet<string> = new Set([
  'TENNISCRICKETIN',
  'STAREVENTLIVE2652',
]);

export const CARBON_RED_PRO_THEME_ID: ScoreboardThemeId = 'carbon-red-pro';
export const CARBON_RED_PRICE_PER_DAY_INR = 99;
export const CARBON_RED_EARLY_ACCESS_IDS: ReadonlySet<string> = new Set([
  'SAHYADRIEVENTLIVE',
  'STAREVENTLIVE2652',
  'TENNISCRICKETIN',
]);

export const CUSTOM_THEME_FIXED_PRICE_BY_USER: Readonly<
  Record<string, Readonly<Partial<Record<ScoreboardThemeId, number>>>>
> = {
  BROTHERSPORT221: {
    'lightning-pro': 49,
  },
};

export function getCustomThemeFixedPriceInrEdge(
  userId: string | null | undefined,
  themeId: ScoreboardThemeId
): number | null {
  const normalized = normalizeThemeUserId(userId);
  if (!normalized) return null;
  const userPricing = CUSTOM_THEME_FIXED_PRICE_BY_USER[normalized];
  const customPrice = userPricing?.[themeId];
  if (typeof customPrice === 'number' && Number.isFinite(customPrice) && customPrice > 0) {
    return customPrice;
  }
  return null;
}

export const ALLOWED_UNLOCK_DAYS = [1, 3, 7] as const;
export const THEME_PRICE_PER_DAY_INR = 1;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function getExpectedUnlockPricing(
  themeId: ScoreboardThemeId,
  days: number,
  userId?: string | null
): { amountInr: number; amountPaise: number; days: number; isLifetimeFixed?: boolean } {
  if (themeId === AUCTION_UNLOCK_THEME_ID) {
    return {
      amountInr: AUCTION_UNLOCK_PRICE_INR,
      amountPaise: AUCTION_UNLOCK_PRICE_PAISE,
      days: AUCTION_UNLOCK_LIFETIME_DAYS,
      isLifetimeFixed: true,
    };
  }
  const customFixedInr = getCustomThemeFixedPriceInrEdge(userId, themeId);
  if (customFixedInr !== null) {
    return {
      amountInr: customFixedInr,
      amountPaise: Math.round(customFixedInr * 100),
      days: CUSTOM_THEME_LIFETIME_DAYS,
      isLifetimeFixed: true,
    };
  }
  const safeDays = Number.isFinite(days) && days > 0 ? days : 1;
  if (themeId === WEDDING_FRAME_THEME_ID) {
    const amountInr = safeDays * WEDDING_FRAME_PRICE_PER_DAY_INR;
    return {
      amountInr,
      amountPaise: Math.round(amountInr * 100),
      days: safeDays,
    };
  }
  if (themeId === CARBON_RED_PRO_THEME_ID) {
    const amountInr = safeDays * CARBON_RED_PRICE_PER_DAY_INR;
    return {
      amountInr,
      amountPaise: Math.round(amountInr * 100),
      days: safeDays,
    };
  }
  return {
    amountInr: safeDays * THEME_PRICE_PER_DAY_INR,
    amountPaise: Math.round(safeDays * 100),
    days: safeDays,
  };
}

const DEFAULT_FIREBASE_PROJECT_ID = 'quirky-pride-xf900';
const DEFAULT_FIREBASE_DATABASE_ID =
  'ai-studio-stareventlive-c4171577-97c4-47a2-b926-1255ac7ca639';

// Isolate-level fallback cache (used in local dev or when KV is not yet bound)
const memoryUnlockStore = new Map<string, ThemeUnlocksMap>();

export function isValidScoreboardThemeId(value: unknown): value is ScoreboardThemeId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(VALID_SCOREBOARD_THEMES, value)
  );
}

export function parseAllowedUnlockDays(value: unknown): 1 | 3 | 7 | null {
  const num = Number(value);
  if (num === 1 || num === 3 || num === 7) return num;
  return null;
}

export function normalizeThemeUserId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

export function jsonResponse(
  body: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyRazorpayWebhookSignatureEdge(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string
): Promise<boolean> {
  const sig = String(signatureHeader || '').trim().toLowerCase();
  const secret = String(webhookSecret || '').trim();
  if (!sig || !secret || !/^[0-9a-f]{64}$/.test(sig)) {
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  const expectedHex = bytesToHex(new Uint8Array(mac));
  return constantTimeEqualStrings(expectedHex, sig);
}

export async function verifyRazorpayOrderSignatureEdge(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signatureHeader: string,
  keySecret: string
): Promise<boolean> {
  const sig = String(signatureHeader || '').trim().toLowerCase();
  const secret = String(keySecret || '').trim();
  const orderId = String(razorpayOrderId || '').trim();
  const paymentId = String(razorpayPaymentId || '').trim();
  if (!orderId || !paymentId || !sig || !secret || !/^[0-9a-f]{64}$/.test(sig)) {
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const payload = `${orderId}|${paymentId}`;
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  const expectedHex = bytesToHex(new Uint8Array(mac));
  return constantTimeEqualStrings(expectedHex, sig);
}

export function encodeBasicAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${btoa(`${keyId}:${keySecret}`)}`;
}

// =========================================================================
// Optional Firestore REST Sync via Web Crypto RS256 Service Account JWT
// =========================================================================

interface GoogleServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

let cachedGoogleToken: { token: string; expiresAt: number } | null = null;
let lastServiceAccountAuthError: string | null = null;

function normalizePemPrivateKey(raw: string): string {
  let cleaned = String(raw || '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
}

export function parseServiceAccountFromEnv(env: CloudflareThemeEnv): GoogleServiceAccount | null {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const rawJson = env.FIREBASE_SERVICE_ACCOUNT_JSON.trim();
      const parsed = JSON.parse(rawJson) as Partial<GoogleServiceAccount>;
      if (parsed.client_email && parsed.private_key) {
        return {
          client_email: String(parsed.client_email).trim(),
          private_key: normalizePemPrivateKey(parsed.private_key),
          project_id: parsed.project_id ? String(parsed.project_id).trim() : undefined,
        };
      }
      lastServiceAccountAuthError = 'FIREBASE_SERVICE_ACCOUNT_JSON missing client_email or private_key.';
    } catch {
      lastServiceAccountAuthError = 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.';
      return null;
    }
  }
  if (env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return {
      client_email: env.FIREBASE_CLIENT_EMAIL.trim(),
      private_key: normalizePemPrivateKey(env.FIREBASE_PRIVATE_KEY),
      project_id: env.FIREBASE_PROJECT_ID?.trim(),
    };
  }
  return null;
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlEncodeJson(obj: Record<string, unknown>): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(JSON.stringify(obj)));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function getGoogleAccessTokenEdge(
  sa: GoogleServiceAccount
): Promise<string | null> {
  const nowMs = Date.now();
  if (cachedGoogleToken && cachedGoogleToken.expiresAt - 60_000 > nowMs) {
    return cachedGoogleToken.token;
  }

  try {
    const iat = Math.floor(nowMs / 1000);
    const exp = iat + 3600;
    const header = base64UrlEncodeJson({ alg: 'RS256', typ: 'JWT' });
    const claimSet = base64UrlEncodeJson({
      iss: sa.client_email,
      scope:
        'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp,
    });
    const signingInput = `${header}.${claimSet}`;

    const privateKey = await crypto.subtle.importKey(
      'pkcs8',
      pemToArrayBuffer(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signature = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      privateKey,
      new TextEncoder().encode(signingInput)
    );
    const jwt = `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(signature))}`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${encodeURIComponent(jwt)}`,
      signal: AbortSignal.timeout(5000),
    });
    if (!tokenRes.ok) {
      lastServiceAccountAuthError = `Google OAuth2 token exchange failed (HTTP ${tokenRes.status}).`;
      return null;
    }
    const tokenJson = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
      expires_in?: number;
    } | null;
    if (!tokenJson?.access_token) {
      lastServiceAccountAuthError = 'Google OAuth2 response did not include access_token.';
      return null;
    }

    lastServiceAccountAuthError = null;
    cachedGoogleToken = {
      token: tokenJson.access_token,
      expiresAt: nowMs + Number(tokenJson.expires_in || 3600) * 1000,
    };
    return tokenJson.access_token;
  } catch (err) {
    lastServiceAccountAuthError =
      err instanceof Error ? `Service account auth failed: ${err.name}` : 'Service account auth failed.';
    return null;
  }
}

function getFirestoreDocUrl(env: CloudflareThemeEnv, userId: string): string {
  const sa = parseServiceAccountFromEnv(env);
  const projectId =
    env.FIREBASE_PROJECT_ID?.trim() || sa?.project_id || DEFAULT_FIREBASE_PROJECT_ID;
  const databaseId =
    env.FIREBASE_DATABASE_ID?.trim() || DEFAULT_FIREBASE_DATABASE_ID;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/userThemeUnlocks/${encodeURIComponent(userId)}`;
}

function encodeThemeEntryForFirestore(entry: ThemeUnlockEntry): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    themeId: { stringValue: entry.themeId },
    unlockedAt: { integerValue: String(Math.floor(entry.unlockedAt)) },
    expiresAt: { integerValue: String(Math.floor(entry.expiresAt)) },
    days: { integerValue: String(Math.floor(entry.days)) },
    amountInr: { integerValue: String(Math.floor(entry.amountInr)) },
    source: { stringValue: entry.source },
  };
  if (entry.qrCodeId) fields.qrCodeId = { stringValue: entry.qrCodeId };
  if (entry.paymentId) fields.paymentId = { stringValue: entry.paymentId };
  return { mapValue: { fields } };
}

function decodeFirestoreUnlockedThemes(rawDoc: unknown): ThemeUnlocksMap {
  const out: ThemeUnlocksMap = {};
  if (!rawDoc || typeof rawDoc !== 'object') return out;
  const fields = (rawDoc as { fields?: Record<string, unknown> }).fields;
  const mapFields = (
    fields?.unlockedThemes as { mapValue?: { fields?: Record<string, unknown> } } | undefined
  )?.mapValue?.fields;
  if (!mapFields || typeof mapFields !== 'object') return out;

  for (const [key, val] of Object.entries(mapFields)) {
    if (!isValidScoreboardThemeId(key)) continue;
    const f = (val as { mapValue?: { fields?: Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number }> } })
      ?.mapValue?.fields;
    if (!f) continue;
    const unlockedAt = Number(f.unlockedAt?.integerValue ?? f.unlockedAt?.doubleValue ?? 0);
    const expiresAt = Number(f.expiresAt?.integerValue ?? f.expiresAt?.doubleValue ?? 0);
    const days = Number(f.days?.integerValue ?? f.days?.doubleValue ?? 1);
    const amountInr = Number(f.amountInr?.integerValue ?? f.amountInr?.doubleValue ?? days);
    if (!Number.isFinite(unlockedAt) || !Number.isFinite(expiresAt) || expiresAt <= 0) continue;
    out[key] = {
      themeId: key,
      unlockedAt,
      expiresAt,
      days,
      amountInr,
      qrCodeId: f.qrCodeId?.stringValue || undefined,
      paymentId: f.paymentId?.stringValue || undefined,
      source:
        f.source?.stringValue === 'razorpay_qr_poll'
          ? 'razorpay_qr_poll'
          : f.source?.stringValue === 'razorpay_order_checkout'
            ? 'razorpay_order_checkout'
            : 'razorpay_qr_webhook',
    };
  }
  return out;
}

async function readUnlocksFromFirestoreEdge(
  env: CloudflareThemeEnv,
  userId: string
): Promise<ThemeUnlocksMap> {
  const sa = parseServiceAccountFromEnv(env);
  if (!sa) return {};
  const accessToken = await getGoogleAccessTokenEdge(sa);
  if (!accessToken) return {};
  try {
    const res = await fetch(getFirestoreDocUrl(env, userId), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return {};
    const doc = await res.json().catch(() => null);
    return decodeFirestoreUnlockedThemes(doc);
  } catch {
    return {};
  }
}

async function writeUnlocksToFirestoreEdge(
  env: CloudflareThemeEnv,
  userId: string,
  unlockedThemes: ThemeUnlocksMap
): Promise<boolean> {
  const sa = parseServiceAccountFromEnv(env);
  if (!sa) return false;
  const accessToken = await getGoogleAccessTokenEdge(sa);
  if (!accessToken) return false;

  const mapFields: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(unlockedThemes)) {
    if (entry && isValidScoreboardThemeId(key)) {
      mapFields[key] = encodeThemeEntryForFirestore(entry);
    }
  }

  const body = {
    fields: {
      userId: { stringValue: userId },
      updatedAt: { integerValue: String(Date.now()) },
      unlockedThemes: { mapValue: { fields: mapFields } },
    },
  };

  try {
    const res = await fetch(getFirestoreDocUrl(env, userId), {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function buildRtdbRestUrlEdge(
  env: CloudflareThemeEnv,
  path: string
): Promise<{
  url: string;
  headers: Record<string, string>;
  authMode: 'service_account' | 'auth_secret' | 'none';
} | null> {
  const baseUrl = (env.FIREBASE_DATABASE_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return null;
  const cleanPath = path.replace(/^\/+/, '').replace(/\.json$/i, '');
  const sa = parseServiceAccountFromEnv(env);
  if (sa) {
    const token = await getGoogleAccessTokenEdge(sa);
    if (token) {
      return {
        url: `${baseUrl}/${cleanPath}.json?access_token=${encodeURIComponent(token)}`,
        headers: { 'Content-Type': 'application/json' },
        authMode: 'service_account',
      };
    }
  }
  const authSecret = (env.FIREBASE_DATABASE_AUTH_SECRET || '').trim();
  if (authSecret) {
    return {
      url: `${baseUrl}/${cleanPath}.json?auth=${encodeURIComponent(authSecret)}`,
      headers: { 'Content-Type': 'application/json' },
      authMode: 'auth_secret',
    };
  }
  return {
    url: `${baseUrl}/${cleanPath}.json`,
    headers: { 'Content-Type': 'application/json' },
    authMode: 'none',
  };
}

export async function checkFirebaseRtdbHealthEdge(env: CloudflareThemeEnv): Promise<{
  ok: boolean;
  databaseUrlConfigured: boolean;
  serviceAccountConfigured: boolean;
  authMode: 'service_account' | 'auth_secret' | 'none' | 'unconfigured';
  rtdbReachable: boolean;
  rtdbHttpStatus: number | null;
  latencyMs: number | null;
  error: string | null;
}> {
  const databaseUrlConfigured = Boolean((env.FIREBASE_DATABASE_URL || '').trim());
  const sa = parseServiceAccountFromEnv(env);
  const serviceAccountConfigured = Boolean(sa);

  if (!databaseUrlConfigured) {
    return {
      ok: false,
      databaseUrlConfigured: false,
      serviceAccountConfigured,
      authMode: 'unconfigured',
      rtdbReachable: false,
      rtdbHttpStatus: null,
      latencyMs: null,
      error: 'FIREBASE_DATABASE_URL is not configured in Cloudflare Worker environment.',
    };
  }

  const target = await buildRtdbRestUrlEdge(env, 'workerLiveBridge/__health_check__');
  if (!target) {
    return {
      ok: false,
      databaseUrlConfigured,
      serviceAccountConfigured,
      authMode: 'unconfigured',
      rtdbReachable: false,
      rtdbHttpStatus: null,
      latencyMs: null,
      error: 'Could not construct Firebase RTDB REST endpoint URL.',
    };
  }

  const startedAt = Date.now();
  try {
    const res = await fetch(`${target.url}${target.url.includes('?') ? '&' : '?'}shallow=true`, {
      method: 'GET',
      signal: AbortSignal.timeout(3500),
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const reachable = res.ok;
    return {
      ok: reachable,
      databaseUrlConfigured,
      serviceAccountConfigured,
      authMode: target.authMode,
      rtdbReachable: reachable,
      rtdbHttpStatus: res.status,
      latencyMs,
      error: reachable
        ? null
        : res.status === 401 || res.status === 403
          ? lastServiceAccountAuthError ||
            `RTDB returned HTTP ${res.status} (check service account permissions or database rules).`
          : `RTDB returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      ok: false,
      databaseUrlConfigured,
      serviceAccountConfigured,
      authMode: target.authMode,
      rtdbReachable: false,
      rtdbHttpStatus: null,
      latencyMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : 'Network error reaching Firebase RTDB.',
    };
  }
}

async function readUnlocksFromRtdbEdge(
  env: CloudflareThemeEnv,
  userId: string
): Promise<ThemeUnlocksMap> {
  const target = await buildRtdbRestUrlEdge(env, `userThemeUnlocks/${encodeURIComponent(userId)}/unlockedThemes`);
  if (!target) return {};
  try {
    const res = await fetch(target.url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return {};
    const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return {};
    const out: ThemeUnlocksMap = {};
    for (const [key, val] of Object.entries(raw)) {
      if (!isValidScoreboardThemeId(key) || !val || typeof val !== 'object') continue;
      const rec = val as Partial<ThemeUnlockEntry>;
      if (!Number.isFinite(rec.expiresAt) || Number(rec.expiresAt) <= 0) continue;
      out[key] = {
        themeId: key,
        unlockedAt: Number(rec.unlockedAt) || 0,
        expiresAt: Number(rec.expiresAt),
        days: Number(rec.days) || 1,
        amountInr: Number(rec.amountInr) || Number(rec.days) || 1,
        qrCodeId: rec.qrCodeId,
        paymentId: rec.paymentId,
        source:
          rec.source === 'razorpay_qr_poll'
            ? 'razorpay_qr_poll'
            : rec.source === 'razorpay_order_checkout'
              ? 'razorpay_order_checkout'
              : 'razorpay_qr_webhook',
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function writeUnlocksToRtdbEdge(
  env: CloudflareThemeEnv,
  userId: string,
  unlockedThemes: ThemeUnlocksMap
): Promise<boolean> {
  const target = await buildRtdbRestUrlEdge(env, `userThemeUnlocks/${encodeURIComponent(userId)}`);
  if (!target) return false;
  try {
    const res = await fetch(target.url, {
      method: 'PUT',
      headers: target.headers,
      body: JSON.stringify({
        userId,
        updatedAt: Date.now(),
        unlockedThemes,
      }),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function mergeUnlockMaps(a: ThemeUnlocksMap, b: ThemeUnlocksMap): ThemeUnlocksMap {
  const merged: ThemeUnlocksMap = { ...a };
  for (const [key, entry] of Object.entries(b)) {
    if (!entry || !isValidScoreboardThemeId(key)) continue;
    const prev = merged[key];
    if (!prev || entry.expiresAt > prev.expiresAt) {
      merged[key] = entry;
    }
  }
  return merged;
}

export async function getUserThemeUnlocksEdge(
  env: CloudflareThemeEnv,
  rawUserId: string
): Promise<ThemeUnlocksMap> {
  const userId = normalizeThemeUserId(rawUserId);
  if (!userId) return {};

  let combined: ThemeUnlocksMap = { ...(memoryUnlockStore.get(userId) || {}) };

  if (env.THEME_UNLOCKS_KV) {
    try {
      const kvRaw = await env.THEME_UNLOCKS_KV.get(`theme_unlocks:${userId}`, 'json');
      if (kvRaw && typeof kvRaw === 'object') {
        const kvRecord = kvRaw as { unlockedThemes?: ThemeUnlocksMap };
        if (kvRecord.unlockedThemes && typeof kvRecord.unlockedThemes === 'object') {
          combined = mergeUnlockMaps(combined, kvRecord.unlockedThemes);
        }
      }
    } catch {
      // Non-fatal
    }
  }

  const [firestoreMap, rtdbMap] = await Promise.all([
    readUnlocksFromFirestoreEdge(env, userId),
    readUnlocksFromRtdbEdge(env, userId),
  ]);
  combined = mergeUnlockMaps(combined, firestoreMap);
  combined = mergeUnlockMaps(combined, rtdbMap);

  if (ADMIN_GRANTED_AUCTION_IDS.has(userId)) {
    const nowMs = Date.now();
    const adminEntry: ThemeUnlockEntry = {
      themeId: AUCTION_UNLOCK_THEME_ID,
      unlockedAt: combined[AUCTION_UNLOCK_THEME_ID]?.unlockedAt || nowMs,
      expiresAt: nowMs + AUCTION_UNLOCK_LIFETIME_DAYS * DAY_MS,
      days: AUCTION_UNLOCK_LIFETIME_DAYS,
      amountInr: 0,
      source: 'admin_grant',
    };
    combined = {
      ...combined,
      [AUCTION_UNLOCK_THEME_ID]: adminEntry,
    };
  }

  memoryUnlockStore.set(userId, combined);

  return combined;
}

export async function saveUserThemeUnlockEdge(
  env: CloudflareThemeEnv,
  params: {
    userId: string;
    themeId: ScoreboardThemeId;
    days: number;
    unlockedAt: number;
    expiresAt: number;
    qrCodeId?: string;
    paymentId?: string;
    source: 'razorpay_qr_webhook' | 'razorpay_qr_poll' | 'razorpay_order_checkout';
  }
): Promise<ThemeUnlocksMap> {
  const userId = normalizeThemeUserId(params.userId);
  const existing = await getUserThemeUnlocksEdge(env, userId);
  const prevEntry = existing[params.themeId];

  // Idempotent: if same paymentId or qrCodeId already credited, preserve existing record
  if (
    prevEntry &&
    ((params.paymentId && prevEntry.paymentId === params.paymentId) ||
      (params.qrCodeId && prevEntry.qrCodeId === params.qrCodeId))
  ) {
    return existing;
  }

  const pricing = getExpectedUnlockPricing(params.themeId, params.days, userId);
  const isLifetimeUnlock = Boolean(pricing.isLifetimeFixed);
  const hasActiveRemaining = Boolean(
    prevEntry &&
      Number.isFinite(prevEntry.expiresAt) &&
      prevEntry.expiresAt > params.unlockedAt
  );

  // Stack purchased duration on top of existing remaining time (e.g., 23h 9m + 1D = 1d 23h 9m)
  const stackedExpiresAt = isLifetimeUnlock
    ? Math.max(params.expiresAt, prevEntry?.expiresAt || 0, params.unlockedAt + pricing.days * DAY_MS)
    : (hasActiveRemaining ? prevEntry!.expiresAt : params.unlockedAt) +
      pricing.days * DAY_MS;

  const totalDays = isLifetimeUnlock
    ? pricing.days
    : hasActiveRemaining
      ? (Number.isFinite(prevEntry?.days) ? prevEntry!.days : 0) + pricing.days
      : pricing.days;

  const totalAmountInr = isLifetimeUnlock
    ? pricing.amountInr
    : hasActiveRemaining
      ? (Number.isFinite(prevEntry?.amountInr) ? prevEntry!.amountInr : 0) + pricing.amountInr
      : pricing.amountInr;

  const nextEntry: ThemeUnlockEntry = {
    themeId: params.themeId,
    unlockedAt: params.unlockedAt,
    expiresAt: stackedExpiresAt,
    days: totalDays,
    amountInr: totalAmountInr,
    qrCodeId: params.qrCodeId ?? prevEntry?.qrCodeId,
    paymentId: params.paymentId ?? prevEntry?.paymentId,
    source: params.source,
  };

  const nextMap: ThemeUnlocksMap = {
    ...existing,
    [params.themeId]: nextEntry,
  };

  memoryUnlockStore.set(userId, nextMap);

  if (env.THEME_UNLOCKS_KV) {
    try {
      await env.THEME_UNLOCKS_KV.put(
        `theme_unlocks:${userId}`,
        JSON.stringify({
          userId,
          updatedAt: Date.now(),
          unlockedThemes: nextMap,
        })
      );
    } catch {
      // Non-fatal
    }
  }

  await Promise.all([
    writeUnlocksToFirestoreEdge(env, userId, nextMap),
    writeUnlocksToRtdbEdge(env, userId, nextMap),
  ]);
  return nextMap;
}

export async function checkRazorpayQrCreditedEdge(
  env: CloudflareThemeEnv,
  qrCodeId: string
): Promise<{
  credited: boolean;
  unlockedEntry?: ThemeUnlockEntry;
  userId?: string;
}> {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  const cleanQrId = String(qrCodeId || '').trim();
  if (!keyId || !keySecret || !/^qr_[A-Za-z0-9]+$/.test(cleanQrId)) {
    return { credited: false };
  }

  try {
    const authHeader = encodeBasicAuthHeader(keyId, keySecret);
    const qrRes = await fetch(
      `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(cleanQrId)}`,
      { headers: { Authorization: authHeader } }
    );
    if (!qrRes.ok) return { credited: false };

    const qrData = (await qrRes.json().catch(() => null)) as {
      id?: string;
      payment_amount?: number;
      payments_amount_received?: number;
      payments_count_received?: number;
      notes?: Record<string, string>;
    } | null;

    if (!qrData) return { credited: false };
    const notes = qrData.notes || {};
    const userId = normalizeThemeUserId(notes.userId);
    const themeId = notes.themeId;
    const isAuction = themeId === AUCTION_UNLOCK_THEME_ID;
    const isCustomFixed =
      isValidScoreboardThemeId(themeId) &&
      getCustomThemeFixedPriceInrEdge(userId, themeId) !== null;
    const days = isAuction
      ? AUCTION_UNLOCK_LIFETIME_DAYS
      : isCustomFixed
        ? CUSTOM_THEME_LIFETIME_DAYS
        : parseAllowedUnlockDays(notes.days);
    if (!userId || !isValidScoreboardThemeId(themeId) || !days) {
      return { credited: false };
    }

    const expectedPaise = getExpectedUnlockPricing(themeId, days, userId).amountPaise;
    const amountReceived = Number(qrData.payments_amount_received || 0);
    const countReceived = Number(qrData.payments_count_received || 0);

    if (countReceived > 0 && amountReceived >= expectedPaise) {
      const unlockedAt = Date.now();
      const expiresAt = unlockedAt + days * DAY_MS;
      const updated = await saveUserThemeUnlockEdge(env, {
        userId,
        themeId,
        days,
        unlockedAt,
        expiresAt,
        qrCodeId: cleanQrId,
        source: 'razorpay_qr_poll',
      });
      return {
        credited: true,
        userId,
        unlockedEntry: updated[themeId],
      };
    }

    return { credited: false };
  } catch {
    return { credited: false };
  }
}
