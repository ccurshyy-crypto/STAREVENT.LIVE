import { onRequestPost as handleCreateThemeQr } from './functions/api/create-theme-qr';
import { onRequestPost as handleCreateThemeOrder } from './functions/api/create-theme-order';
import { onRequestPost as handleVerifyThemeOrder } from './functions/api/verify-theme-order';
import { onRequestPost as handleRazorpayQrWebhook } from './functions/api/razorpay-qr-webhook';
import { onRequestGet as handleThemeUnlocksGet } from './functions/api/theme-unlocks';
import {
  buildRtdbRestUrlEdge,
  checkFirebaseRtdbHealthEdge,
  type CloudflarePagesContext,
  type CloudflareThemeEnv,
  DAY_MS,
  encodeBasicAuthHeader,
  getUserThemeUnlocksEdge,
  jsonResponse,
  normalizeThemeUserId,
  type ScoreboardThemeId,
  type ThemeUnlockEntry,
  type ThemeUnlocksMap,
  verifyRazorpayOrderSignatureEdge,
} from './functions/_lib/themeUnlocksEdge';
import firebaseAppletConfig from './firebase-applet-config.json';

interface AssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

interface WorkerEnv extends CloudflareThemeEnv {
  ASSETS?: AssetsBinding;
  ADMIN_SESSION_SECRET?: string;
  OWNER_ADMIN_ACCESS_ID?: string;
  OWNER_ADMIN_PASSWORD?: string;
  OWNER_ADMIN_CLIENT?: string;
  OWNER_UPI_ID?: string;
  OWNER_UPI_PAYEE_NAME?: string;
  FIREBASE_WEB_API_KEY?: string;
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?: () => void;
}

// Salted PBKDF2-SHA256 (100,000 iterations) digest for locked Owner Admin credentials (never plaintext)
const LOCKED_OWNER_PBKDF2 = {
  salt: 'dce2f463f17866edf1671f287a721e9a',
  hashHex: '3e1cb39f098451cae4a39eb34dbb44d9408ea7c637734196852d881e5a4847c6',
} as const;

const OWNER_ADMIN_COOKIE = 'owner_admin';
const OWNER_GATE_COOKIE = 'owner_gate';
const CUSTOMER_SESSION_COOKIE = 'sel_customer_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const OVERLAY_ACCOUNTS_KV_KEY = 'starevent:overlay_accounts:v1';

interface WorkerOverlayAccount {
  loginId: string;
  assignedUser: string;
  uid: string;
  salt: string;
  hashHex: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const WORKER_OWNER_ADMIN_EMAILS = new Set<string>([
  'ccurshyy@gmail.com',
  'crushyyphotography@gmail.com',
]);

interface SignedTokenPayload {
  role: 'owner_admin' | 'owner_gate' | 'customer_session';
  loginId: string;
  uid?: string;
  assignedUser?: string;
  email?: string;
  exp: number;
  jti: string;
}

const memoryOverlayAccounts = new Map<string, WorkerOverlayAccount>();
let fallbackSigningSecret: string | null = null;

interface WorkerLiveRoomRecord {
  roomId: string;
  latestSnapshot: Record<string, unknown> | null;
  byMatchId: Record<string, Record<string, unknown>>;
  seq: number;
  revision: number;
  deviceRevisions: Record<string, number>;
  deviceSeqs: Record<string, number>;
  recentActionIds: string[];
  updatedAt: number;
}

interface WorkerWorkspaceRecord {
  roomId: string;
  revision: number;
  updatedAt: number;
  lastModifiedByDevice: string;
  recentActionIds: string[];
  deviceRevisions: Record<string, number>;
  workspace: Record<string, unknown>;
}

const memoryLiveSyncRooms = new Map<string, WorkerLiveRoomRecord>();
const memoryWorkspaceRooms = new Map<string, WorkerWorkspaceRecord>();
const LIVE_SYNC_KV_PREFIX = 'starevent:live_sync:v1:';
const WORKSPACE_SYNC_KV_PREFIX = 'starevent:workspace_sync:v1:';
const TOURNAMENT_CODES_KV_KEY = 'starevent:tournament_codes:v1';
const TOURNAMENT_PRICE_PER_DAY_INR = 1;
const TOURNAMENT_QUOTA_PRICE_INR = 99;
const TOURNAMENT_QUOTA_MIN_DAYS = 1;
const TOURNAMENT_QUOTA_MAX_DAYS = 30;
const TOURNAMENT_QUOTA_DAY_MS = 24 * 60 * 60 * 1000;
const TOURNAMENT_QUOTA_QR_TTL_SEC = 20 * 60;
const TOURNAMENT_QUOTA_KV_PREFIX = 'starevent:tournament_quota:v1:';
const ADMIN_PAYMENTS_KV_KEY = 'starevent:admin_payments_ledger:v1';
const ADMIN_PAYMENTS_RTDB_PATH = 'adminPaymentsLedger';
const DEFAULT_OWNER_UPI_ID = 'crushyyphotography@oksbi';
const DEFAULT_OWNER_UPI_PAYEE_NAME = 'Crushyyphotography';
const WORLDCUP_FIXED_AMOUNT_INR = 149;

const WORKER_PAID_THEME_PRODUCTS: Readonly<
  Record<'worldcup' | 'lightning-pro', { themeId: 'worldcup' | 'lightning-pro'; productCode: string; productName: string; amountInr: number }>
> = {
  worldcup: {
    themeId: 'worldcup',
    productCode: 'worldcup_scoreboard',
    productName: 'WorldCup Scoreboard',
    amountInr: 149,
  },
  'lightning-pro': {
    themeId: 'lightning-pro',
    productCode: 'lightning_pro_scoreboard',
    productName: 'Lightning Premier Scoreboard',
    amountInr: 79,
  },
};


function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function base64UrlEncode(input: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < input.length; i += 1) {
    binary += String.fromCharCode(input[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecodeToString(input: string): string | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

async function derivePbkdf2Hex(secretText: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secretText),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function getSigningSecret(env: WorkerEnv): string {
  const configured =
    env.ADMIN_SESSION_SECRET?.trim() ||
    env.RAZORPAY_WEBHOOK_SECRET?.trim() ||
    env.RAZORPAY_KEY_SECRET?.trim() ||
    '';
  if (configured) return configured;
  if (!fallbackSigningSecret) {
    fallbackSigningSecret = `starevent-worker:${LOCKED_OWNER_PBKDF2.salt}`;
  }
  return fallbackSigningSecret;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToHex(new Uint8Array(mac));
}

async function issueSignedToken(
  env: WorkerEnv,
  payload: Omit<SignedTokenPayload, 'exp' | 'jti'>
): Promise<string> {
  const fullPayload: SignedTokenPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
    jti: randomHex(12),
  };
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(fullPayload)));
  const sig = await hmacSha256Hex(getSigningSecret(env), encoded);
  return `${encoded}.${sig}`;
}

async function verifySignedToken(
  env: WorkerEnv,
  token: string,
  expectedRole: SignedTokenPayload['role']
): Promise<{ valid: boolean; payload?: SignedTokenPayload }> {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return { valid: false };
  const [encoded, sig] = parts;
  if (!encoded || !sig) return { valid: false };
  const expectedSig = await hmacSha256Hex(getSigningSecret(env), encoded);
  if (!constantTimeEqual(expectedSig, sig)) return { valid: false };
  const decodedStr = base64UrlDecodeToString(encoded);
  if (!decodedStr) return { valid: false };
  try {
    const payload = JSON.parse(decodedStr) as SignedTokenPayload;
    if (
      !payload ||
      payload.role !== expectedRole ||
      typeof payload.exp !== 'number' ||
      payload.exp < Date.now()
    ) {
      return { valid: false };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false };
  }
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function extractBearer(request: Request): string {
  const auth = request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function buildSessionCookie(name: string, value: string, maxAgeSeconds: number, isHttps: boolean): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

function sanitizeLoginId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

async function verifyOwnerPair(env: WorkerEnv, rawAccessId: string, rawPassword: string): Promise<boolean> {
  const cleanId = rawAccessId.trim().toUpperCase();
  const cleanPass = rawPassword.trim();
  if (!cleanId || !cleanPass) return false;

  const envId = env.OWNER_ADMIN_ACCESS_ID?.trim().toUpperCase();
  const envPass = env.OWNER_ADMIN_PASSWORD?.trim();
  if (envId && envPass) {
    return constantTimeEqual(cleanId, envId) && constantTimeEqual(cleanPass, envPass);
  }

  const derived = await derivePbkdf2Hex(`${cleanId}\x1f${cleanPass}`, LOCKED_OWNER_PBKDF2.salt);
  return constantTimeEqual(derived, LOCKED_OWNER_PBKDF2.hashHex);
}

async function loadOverlayAccounts(env: WorkerEnv): Promise<Map<string, WorkerOverlayAccount>> {
  const merged = new Map<string, WorkerOverlayAccount>(memoryOverlayAccounts);
  if (env.THEME_UNLOCKS_KV) {
    try {
      const raw = await env.THEME_UNLOCKS_KV.get(OVERLAY_ACCOUNTS_KV_KEY, 'json');
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (item && typeof item === 'object' && typeof (item as WorkerOverlayAccount).loginId === 'string') {
            const rec = item as WorkerOverlayAccount;
            merged.set(rec.loginId.toUpperCase(), rec);
            memoryOverlayAccounts.set(rec.loginId.toUpperCase(), rec);
          }
        }
      }
    } catch {
      // Non-fatal
    }
  }
  return merged;
}

async function persistOverlayAccounts(
  env: WorkerEnv,
  accounts: Map<string, WorkerOverlayAccount>
): Promise<void> {
  memoryOverlayAccounts.clear();
  for (const [k, v] of accounts.entries()) {
    memoryOverlayAccounts.set(k, v);
  }
  if (env.THEME_UNLOCKS_KV) {
    try {
      await env.THEME_UNLOCKS_KV.put(
        OVERLAY_ACCOUNTS_KV_KEY,
        JSON.stringify(Array.from(accounts.values()))
      );
    } catch {
      // Non-fatal
    }
  }
}

function serializeOverlayAccount(rec: WorkerOverlayAccount) {
  return {
    loginId: rec.loginId,
    assignedUser: rec.assignedUser,
    uid: rec.uid,
    isActive: rec.isActive,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

async function isOwnerAdminRequest(request: Request, env: WorkerEnv): Promise<boolean> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = extractBearer(request) || cookies[OWNER_ADMIN_COOKIE] || '';
  const verified = await verifySignedToken(env, token, 'owner_admin');
  return verified.valid;
}

function normalizeSyncRoomKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .slice(0, 64);
}

function isValidSyncRoomParam(raw: string): boolean {
  const clean = String(raw || '').trim();
  return clean.length >= 2 && clean.length <= 64 && !/[*%<>]/.test(clean);
}

function normalizeWorkspaceUserKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._@-]/g, '')
    .slice(0, 96);
}

function isValidWorkspaceKeyParam(raw: string): boolean {
  const clean = String(raw || '').trim();
  return clean.length >= 2 && clean.length <= 96 && !/[*%<>]/.test(clean);
}

function getEdgeCache(): Cache | null {
  try {
    const cacheStorage = (globalThis as unknown as { caches?: { default?: Cache } }).caches;
    return cacheStorage?.default ?? null;
  } catch {
    return null;
  }
}

async function readSharedJsonRecord<T>(
  env: WorkerEnv,
  kvKey: string,
  cachePath: string
): Promise<T | null> {
  if (env.THEME_UNLOCKS_KV) {
    try {
      const raw = await env.THEME_UNLOCKS_KV.get(kvKey, 'json');
      if (raw && typeof raw === 'object') {
        return raw as T;
      }
    } catch {
      // ignore KV read failure
    }
  }
  const cache = getEdgeCache();
  if (cache) {
    try {
      const cachedRes = await cache.match(new Request(`https://starevent-edge-cache.internal/${encodeURIComponent(cachePath)}`));
      if (cachedRes) {
        const parsed = await cachedRes.json().catch(() => null);
        if (parsed && typeof parsed === 'object') {
          return parsed as T;
        }
      }
    } catch {
      // ignore Cache API read failure
    }
  }
  return null;
}

async function writeSharedJsonRecord(
  env: WorkerEnv,
  kvKey: string,
  cachePath: string,
  value: unknown,
  ttlSeconds = 7 * 86400
): Promise<void> {
  const serialized = JSON.stringify(value);
  if (env.THEME_UNLOCKS_KV) {
    try {
      await env.THEME_UNLOCKS_KV.put(kvKey, serialized, { expirationTtl: ttlSeconds });
    } catch {
      // ignore KV write failure
    }
  }
  const cache = getEdgeCache();
  if (cache) {
    try {
      await cache.put(
        new Request(`https://starevent-edge-cache.internal/${encodeURIComponent(cachePath)}`),
        new Response(serialized, {
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${ttlSeconds}`,
          },
        })
      );
    } catch {
      // ignore Cache API write failure
    }
  }
}

function sanitizeRtdbWorkerKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[.#$[\]/\s]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 128) || 'default';
}

async function fetchSupabaseLiveSnapshotForWorker(
  env: WorkerEnv,
  roomKey: string,
  knownUpdatedAtMs = 0
): Promise<Record<string, unknown> | null> {
  const safeRoom = sanitizeRtdbWorkerKey(roomKey);
  const target = await buildRtdbRestUrlEdge(env, `workerLiveBridge/${encodeURIComponent(safeRoom)}`);
  if (!target) return null;
  try {
    const res = await fetch(target.url, { signal: AbortSignal.timeout(2200) });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') return null;
    const snapTs = Number(data.updatedAt) || 0;
    if (knownUpdatedAtMs > 0 && (!snapTs || snapTs <= knownUpdatedAtMs)) {
      return null;
    }
    return {
      ...data,
      roomId: roomKey,
      updatedAt: snapTs || Date.now(),
    };
  } catch {
    return null;
  }
}

async function upsertSupabaseLiveSnapshotForWorker(
  env: WorkerEnv,
  roomKey: string,
  snapshot: Record<string, unknown> | null
): Promise<void> {
  if (!snapshot || typeof snapshot !== 'object') return;
  const safeRoom = sanitizeRtdbWorkerKey(roomKey);
  const target = await buildRtdbRestUrlEdge(env, `workerLiveBridge/${encodeURIComponent(safeRoom)}`);
  if (!target) return;
  const ts = Number(snapshot.updatedAt) || Date.now();
  try {
    await fetch(target.url, {
      method: 'PUT',
      headers: target.headers,
      body: JSON.stringify({
        ...snapshot,
        roomId: roomKey,
        updatedAt: ts,
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Non-fatal background cross-PoP bridge write to Firebase RTDB
  }
}

interface WorkerTournamentCodeRecord {
  code: string;
  duration_days: number;
  price_per_day_inr: number;
  total_price_inr: number;
  assigned_customer_id: string | null;
  customer_label: string;
  status: 'ACTIVE' | 'REDEEMED' | 'USED' | 'REVOKED';
  created_by: string;
  created_at: string;
  redeemed_by_customer_id: string | null;
  redeemed_by_name: string | null;
  redeemed_at: string | null;
  consumed_tournament_id: string | null;
  consumed_tournament_name: string | null;
  consumed_dates: string[] | null;
  consumed_at: string | null;
  revoked_at: string | null;
  updated_at: string;
  expires_at?: string | null;
  is_expired?: boolean;
  remaining_days?: number;
  tournaments_created_count?: number;
  created_tournaments?: { id: string; name: string; dates: string[]; created_at: string }[];
}

const memoryTournamentCodes = new Map<string, WorkerTournamentCodeRecord>();

function decorateWorkerTournamentCode(
  rec: WorkerTournamentCodeRecord
): WorkerTournamentCodeRecord {
  const nowMs = Date.now();
  const expMs = rec.expires_at ? Date.parse(rec.expires_at) : NaN;
  const isExpired = Number.isFinite(expMs) && nowMs >= expMs;
  const remainingDays = Number.isFinite(expMs)
    ? Math.max(0, Math.ceil((expMs - nowMs) / 86_400_000))
    : rec.duration_days;
  const list = Array.isArray(rec.created_tournaments) ? rec.created_tournaments : [];
  return {
    ...rec,
    created_tournaments: list,
    tournaments_created_count: list.length,
    is_expired: isExpired,
    remaining_days: isExpired ? 0 : remainingDays,
  };
}

async function loadAllTournamentCodesWorker(
  env: WorkerEnv
): Promise<Map<string, WorkerTournamentCodeRecord>> {
  const map = new Map<string, WorkerTournamentCodeRecord>(memoryTournamentCodes);
  if (env.THEME_UNLOCKS_KV) {
    try {
      const kvData = (await env.THEME_UNLOCKS_KV.get(TOURNAMENT_CODES_KV_KEY, 'json')) as
        | Record<string, WorkerTournamentCodeRecord>
        | null;
      if (kvData && typeof kvData === 'object') {
        for (const [k, v] of Object.entries(kvData)) {
          if (v && v.code) map.set(k.toUpperCase(), v);
        }
      }
    } catch {
      // Non-fatal KV fallback
    }
  }
  const rtdbTarget = await buildRtdbRestUrlEdge(env, 'tournamentCodes');
  if (rtdbTarget) {
    try {
      const res = await fetch(rtdbTarget.url, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const raw = (await res.json().catch(() => null)) as
          | Record<string, WorkerTournamentCodeRecord>
          | null;
        if (raw && typeof raw === 'object') {
          for (const [k, v] of Object.entries(raw)) {
            if (v && v.code) {
              const codeKey = v.code.toUpperCase();
              map.set(codeKey, v);
              memoryTournamentCodes.set(codeKey, v);
            } else if (k && v && typeof v === 'object') {
              const codeKey = k.toUpperCase();
              map.set(codeKey, { ...(v as WorkerTournamentCodeRecord), code: codeKey });
            }
          }
        }
      }
    } catch {
      // Non-fatal RTDB fallback
    }
  }
  return map;
}

async function persistTournamentCodeWorker(
  env: WorkerEnv,
  rec: WorkerTournamentCodeRecord
): Promise<boolean> {
  const codeKey = rec.code.toUpperCase();
  memoryTournamentCodes.set(codeKey, rec);

  let savedRemote = false;
  const rtdbTarget = await buildRtdbRestUrlEdge(
    env,
    `tournamentCodes/${encodeURIComponent(sanitizeRtdbWorkerKey(codeKey))}`
  );
  if (rtdbTarget) {
    try {
      const res = await fetch(rtdbTarget.url, {
        method: 'PUT',
        headers: rtdbTarget.headers,
        body: JSON.stringify(rec),
        signal: AbortSignal.timeout(3500),
      });
      savedRemote = res.ok;
    } catch {
      savedRemote = false;
    }
  }

  if (env.THEME_UNLOCKS_KV) {
    try {
      const snapshotObj: Record<string, WorkerTournamentCodeRecord> = {};
      for (const [k, v] of memoryTournamentCodes.entries()) {
        snapshotObj[k] = v;
      }
      await env.THEME_UNLOCKS_KV.put(TOURNAMENT_CODES_KV_KEY, JSON.stringify(snapshotObj));
      savedRemote = true;
    } catch {
      // Non-fatal
    }
  }
  return savedRemote;
}

function generateWorkerUnlockCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i += 1) {
    part1 += alphabet[bytes[i] % alphabet.length];
    part2 += alphabet[bytes[i + 4] % alphabet.length];
  }
  return `TRN-${part1}-${part2}`;
}

interface WorkerFirebaseAccessAccount {
  accessId: string;
  label: string;
  isActive: boolean;
  passwordSalt: string;
  passwordHash: string;
  workspaceUid: string;
  expiresAtMs: number | null;
}

function getWorkerFirebaseMeta(env: WorkerEnv) {
  const apiKey = env.FIREBASE_WEB_API_KEY?.trim() || firebaseAppletConfig.apiKey || '';
  const projectId = env.FIREBASE_PROJECT_ID?.trim() || firebaseAppletConfig.projectId || '';
  const databaseId = env.FIREBASE_DATABASE_ID?.trim() || firebaseAppletConfig.firestoreDatabaseId || '';
  return { apiKey, projectId, databaseId };
}

function parseWorkerFirestoreTimestampMs(val: unknown): number | null {
  if (!val || typeof val !== 'object') return null;
  const v = val as Record<string, unknown>;
  if (typeof v.timestampValue === 'string') {
    const ms = Date.parse(v.timestampValue);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof v.integerValue === 'string' || typeof v.integerValue === 'number') {
    const ms = Number(v.integerValue);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof v.doubleValue === 'number' && Number.isFinite(v.doubleValue)) {
    return v.doubleValue;
  }
  if (typeof v.stringValue === 'string') {
    const ms = Date.parse(v.stringValue);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function parseWorkerFirestoreAccessFields(
  fields: Record<string, unknown> | undefined,
  fallbackId: string
): WorkerFirebaseAccessAccount | null {
  if (!fields || typeof fields !== 'object') return null;
  const str = (key: string) => {
    const raw = fields[key] as { stringValue?: unknown } | undefined;
    return typeof raw?.stringValue === 'string' ? raw.stringValue : '';
  };
  const bool = (key: string) => {
    const raw = fields[key] as { booleanValue?: unknown } | undefined;
    return raw?.booleanValue === true;
  };
  const passwordSalt = str('passwordSalt');
  const passwordHash = str('passwordHash');
  if (!passwordSalt || !passwordHash) return null;
  const accessId = sanitizeLoginId(str('accessId') || fallbackId);
  if (accessId.length < 3) return null;
  const workspaceCandidate = sanitizeLoginId(str('workspaceUid'));
  return {
    accessId,
    label: str('label') || accessId,
    isActive: bool('isActive'),
    passwordSalt,
    passwordHash,
    workspaceUid: workspaceCandidate.length >= 3 ? workspaceCandidate : accessId,
    expiresAtMs: parseWorkerFirestoreTimestampMs(fields.expiresAt),
  };
}

function parseWorkerRtdbAccessObject(
  raw: Record<string, unknown> | null | undefined,
  fallbackId: string
): WorkerFirebaseAccessAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const passwordSalt = typeof raw.passwordSalt === 'string' ? raw.passwordSalt : '';
  const passwordHash = typeof raw.passwordHash === 'string' ? raw.passwordHash : '';
  if (!passwordSalt || !passwordHash) return null;
  const accessId = sanitizeLoginId(
    typeof raw.accessId === 'string' && raw.accessId.trim() ? raw.accessId : fallbackId
  );
  if (accessId.length < 3) return null;
  const workspaceCandidate = sanitizeLoginId(
    typeof raw.workspaceUid === 'string' ? raw.workspaceUid : ''
  );
  let expiresAtMs: number | null = null;
  if (typeof raw.expiresAt === 'number' && Number.isFinite(raw.expiresAt)) {
    expiresAtMs = raw.expiresAt;
  } else if (typeof raw.expiresAt === 'string' && raw.expiresAt.trim()) {
    const parsed = Date.parse(raw.expiresAt);
    expiresAtMs = Number.isFinite(parsed) ? parsed : null;
  }
  return {
    accessId,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : accessId,
    isActive: raw.isActive === true,
    passwordSalt,
    passwordHash,
    workspaceUid: workspaceCandidate.length >= 3 ? workspaceCandidate : accessId,
    expiresAtMs,
  };
}

async function fetchWorkerFirebaseAccessAccount(
  env: WorkerEnv,
  rawId: string
): Promise<WorkerFirebaseAccessAccount | null> {
  const cleanId = sanitizeLoginId(rawId);
  if (cleanId.length < 3) return null;

  const meta = getWorkerFirebaseMeta(env);
  if (meta.apiKey && meta.projectId && meta.databaseId) {
    try {
      const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        meta.projectId
      )}/databases/${encodeURIComponent(
        meta.databaseId
      )}/documents/accessAccounts/${encodeURIComponent(cleanId)}?key=${encodeURIComponent(
        meta.apiKey
      )}`;
      const res = await fetch(fsUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as {
          fields?: Record<string, unknown>;
        } | null;
        const parsed = parseWorkerFirestoreAccessFields(json?.fields, cleanId);
        if (parsed) return parsed;
      }
    } catch {
      // Fall through to RTDB lookup below
    }
  }

  const rtdbTarget = await buildRtdbRestUrlEdge(
    env,
    `accessAccounts/${encodeURIComponent(sanitizeRtdbWorkerKey(cleanId))}`
  );
  if (rtdbTarget) {
    try {
      const res = await fetch(rtdbTarget.url, {
        method: 'GET',
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const parsed = parseWorkerRtdbAccessObject(raw, cleanId);
        if (parsed) return parsed;
      }
    } catch {
      // Non-fatal
    }
  }

  return null;
}

async function verifyFirebaseIdTokenWorker(
  env: WorkerEnv,
  idToken: string
): Promise<{ localId: string; email?: string; displayName?: string } | null> {
  const token = String(idToken || '').trim();
  const { apiKey } = getWorkerFirebaseMeta(env);
  if (!token || !apiKey || token.split('.').length !== 3) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        disabled?: boolean;
      }>;
    } | null;
    const user = Array.isArray(json?.users) ? json.users[0] : null;
    if (!user?.localId || user.disabled || user.emailVerified !== true) return null;
    return {
      localId: user.localId,
      email:
        typeof user.email === 'string' && user.email.includes('@')
          ? user.email.trim().toLowerCase()
          : undefined,
      displayName:
        typeof user.displayName === 'string' && user.displayName.trim()
          ? user.displayName.trim()
          : undefined,
    };
  } catch {
    return null;
  }
}

async function resolveWorkerCustomer(
  request: Request,
  env: WorkerEnv
): Promise<{ customerId: string; customerName: string; email?: string } | null> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const bearer = extractBearer(request);
  const candidate = bearer || cookies[CUSTOMER_SESSION_COOKIE] || '';
  if (candidate) {
    const verified = await verifySignedToken(env, candidate, 'customer_session');
    if (verified.valid && verified.payload) {
      const customerId = String(verified.payload.uid || verified.payload.loginId || '').trim();
      if (customerId) {
        return {
          customerId: customerId.toUpperCase(),
          customerName: String(verified.payload.assignedUser || customerId),
          email: verified.payload.email,
        };
      }
    }
  }
  if (bearer && bearer.split('.').length === 3) {
    const fbUser = await verifyFirebaseIdTokenWorker(env, bearer);
    if (fbUser) {
      const customerId = normalizeThemeUserId(`FB_${fbUser.localId.slice(0, 24)}`);
      if (customerId) {
        return {
          customerId,
          customerName: fbUser.displayName || fbUser.email || customerId,
          email: fbUser.email,
        };
      }
    }
  }
  return null;
}

interface WorkerQuotaOrder {
  order_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_mobile: string;
  tickets_count: number;
  selectedDays: number;
  unit_price_inr: number;
  total_amount_inr: number;
  currency: 'INR';
  payment_method: 'razorpay' | 'upi_qr';
  payment_status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  status: 'PENDING' | 'UNLOCKED' | 'FAILED' | 'CANCELLED';
  qrOrderStatus: 'pending' | 'paid' | 'failed' | 'cancelled';
  validDays: number;
  qrExpiresAt: string | null;
  expiresAt: string | null;
  utr: string | null;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  note: string | null;
  created_at: string;
  paid_at: string | null;
  updated_at: string;
}

interface WorkerQuotaUsage {
  id: string;
  customer_id: string;
  tournament_id: string;
  tournament_name: string;
  dates: string[];
  tickets_used: number;
  created_at: string;
}

interface WorkerCustomerQuotaLedger {
  orders: WorkerQuotaOrder[];
  usage: WorkerQuotaUsage[];
  updatedAt: number;
}

const memoryQuotaLedgers = new Map<string, WorkerCustomerQuotaLedger>();

function clampWorkerQuotaDays(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  const intVal = Math.floor(num);
  if (intVal < TOURNAMENT_QUOTA_MIN_DAYS || intVal > TOURNAMENT_QUOTA_MAX_DAYS) return null;
  return intVal;
}

function generateWorkerQuotaOrderId(prefix: 'TQQR' | 'TQRZP'): string {
  return `${prefix}_${Date.now()}_${randomHex(4).toUpperCase()}`;
}

async function resolveWorkerQuotaCustomer(
  request: Request,
  env: WorkerEnv
): Promise<{ customerId: string; customerName: string } | null> {
  const direct = await resolveWorkerCustomer(request, env);
  if (direct) return direct;
  const cookies = parseCookies(request.headers.get('cookie'));
  const adminToken = extractBearer(request) || cookies[OWNER_ADMIN_COOKIE] || cookies[OWNER_GATE_COOKIE] || '';
  if (adminToken) {
    for (const role of ['owner_admin', 'owner_gate'] as const) {
      const verified = await verifySignedToken(env, adminToken, role);
      if (verified.valid && verified.payload) {
        const id = sanitizeLoginId(verified.payload.uid || verified.payload.loginId || 'OWNER');
        if (id) {
          return {
            customerId: id,
            customerName: String(verified.payload.assignedUser || id),
          };
        }
      }
    }
  }
  return null;
}

async function loadWorkerQuotaLedger(
  env: WorkerEnv,
  customerId: string
): Promise<WorkerCustomerQuotaLedger> {
  const safeId = sanitizeLoginId(customerId) || 'UNKNOWN';
  const mem = memoryQuotaLedgers.get(safeId);
  let orders: WorkerQuotaOrder[] = mem ? [...mem.orders] : [];
  let usage: WorkerQuotaUsage[] = mem ? [...mem.usage] : [];
  let updatedAt = mem?.updatedAt || 0;

  const mergeOrders = (incoming: WorkerQuotaOrder[]) => {
    const byId = new Map<string, WorkerQuotaOrder>();
    for (const o of orders) byId.set(o.order_id, o);
    for (const inc of incoming) {
      if (!inc || !inc.order_id) continue;
      const prev = byId.get(inc.order_id);
      if (!prev || prev.payment_status !== 'PAID' || inc.payment_status === 'PAID') {
        if (!prev || Date.parse(inc.updated_at || '') >= Date.parse(prev.updated_at || '') || inc.payment_status === 'PAID') {
          byId.set(inc.order_id, inc);
        }
      }
    }
    orders = Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || '')
    );
  };

  const mergeUsage = (incoming: WorkerQuotaUsage[]) => {
    const byId = new Map<string, WorkerQuotaUsage>();
    for (const u of usage) byId.set(u.id, u);
    for (const inc of incoming) {
      if (!inc || !inc.id) continue;
      byId.set(inc.id, inc);
    }
    usage = Array.from(byId.values());
  };

  if (env.THEME_UNLOCKS_KV) {
    try {
      const kvData = (await env.THEME_UNLOCKS_KV.get(
        `${TOURNAMENT_QUOTA_KV_PREFIX}${safeId}`,
        'json'
      )) as Partial<WorkerCustomerQuotaLedger> | null;
      if (kvData && typeof kvData === 'object') {
        if (Array.isArray(kvData.orders)) mergeOrders(kvData.orders);
        if (Array.isArray(kvData.usage)) mergeUsage(kvData.usage);
        updatedAt = Math.max(updatedAt, Number(kvData.updatedAt) || 0);
      }
    } catch {
      // Non-fatal
    }
  }

  const rtdbTarget = await buildRtdbRestUrlEdge(
    env,
    `tournamentQuota/${encodeURIComponent(sanitizeRtdbWorkerKey(safeId))}`
  );
  if (rtdbTarget) {
    try {
      const res = await fetch(rtdbTarget.url, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const raw = (await res.json().catch(() => null)) as Partial<WorkerCustomerQuotaLedger> | null;
        if (raw && typeof raw === 'object') {
          if (Array.isArray(raw.orders)) mergeOrders(raw.orders);
          if (Array.isArray(raw.usage)) mergeUsage(raw.usage);
          updatedAt = Math.max(updatedAt, Number(raw.updatedAt) || 0);
        }
      }
    } catch {
      // Non-fatal
    }
  }

  const ledger: WorkerCustomerQuotaLedger = { orders, usage, updatedAt };
  memoryQuotaLedgers.set(safeId, ledger);
  return ledger;
}

async function saveWorkerQuotaLedger(
  env: WorkerEnv,
  customerId: string,
  ledger: WorkerCustomerQuotaLedger
): Promise<void> {
  const safeId = sanitizeLoginId(customerId) || 'UNKNOWN';
  const next: WorkerCustomerQuotaLedger = {
    orders: ledger.orders.slice(0, 100),
    usage: ledger.usage.slice(0, 100),
    updatedAt: Date.now(),
  };
  memoryQuotaLedgers.set(safeId, next);

  if (env.THEME_UNLOCKS_KV) {
    try {
      await env.THEME_UNLOCKS_KV.put(
        `${TOURNAMENT_QUOTA_KV_PREFIX}${safeId}`,
        JSON.stringify(next)
      );
    } catch {
      // Non-fatal
    }
  }

  const rtdbTarget = await buildRtdbRestUrlEdge(
    env,
    `tournamentQuota/${encodeURIComponent(sanitizeRtdbWorkerKey(safeId))}`
  );
  if (rtdbTarget) {
    try {
      await fetch(rtdbTarget.url, {
        method: 'PUT',
        headers: rtdbTarget.headers,
        body: JSON.stringify(next),
        signal: AbortSignal.timeout(3500),
      });
    } catch {
      // Non-fatal
    }
  }
}

function summarizeWorkerQuota(ledger: WorkerCustomerQuotaLedger) {
  const paidOrders = ledger.orders.filter((o) => o.payment_status === 'PAID');
  const totalPurchasedTickets = paidOrders.reduce(
    (sum, o) => sum + Math.max(1, Number(o.validDays || o.tickets_count || 1)),
    0
  );
  const totalUsedTickets = ledger.usage.reduce(
    (sum, u) => sum + Math.max(1, Number(u.tickets_used || 1)),
    0
  );
  const balanceTickets = Math.max(0, totalPurchasedTickets - totalUsedTickets);
  return {
    totalPurchasedTickets,
    totalUsedTickets,
    balanceTickets,
  };
}

function buildWorkerQuotaUnlockSummary(order: WorkerQuotaOrder) {
  const validDays = Math.max(1, Number(order.validDays || order.tickets_count || 1));
  const createdAt = order.paid_at || order.created_at || new Date().toISOString();
  const expiresAt =
    order.expiresAt ||
    new Date((Date.parse(createdAt) || Date.now()) + validDays * TOURNAMENT_QUOTA_DAY_MS).toISOString();
  return {
    orderId: order.order_id,
    utr: null,
    paymentId: order.gateway_payment_id,
    validDays,
    createdAt,
    expiresAt,
    status: 'UNLOCKED' as const,
    orderStatus: 'paid' as const,
    tournamentStatus: 'active' as const,
    ticketsCount: validDays,
    amountPaid: order.total_amount_inr || validDays * TOURNAMENT_QUOTA_PRICE_INR,
    unlockedAt: createdAt,
  };
}

interface WorkerAdminPaymentRow {
  order_id: string;
  customer_id: string;
  customer_email: string;
  customer_name: string;
  product_code?: string;
  product_name: string;
  expected_amount: number;
  currency: string;
  cf_order_id: string | null;
  cf_payment_id: string | null;
  payment_status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  cashfree_raw_status: string | null;
  unlock_status: 'LOCKED' | 'UNLOCKED';
  verified_at: string | null;
  created_at: string;
}

interface WorkerAdminUnlockRow {
  customer_id: string;
  product_code?: string;
  unlock_status: 'LOCKED' | 'UNLOCKED';
  grant_source: 'cashfree' | 'admin_manual';
  order_id: string | null;
  cf_payment_id: string | null;
  unlocked_at: string;
  expires_at: string | null;
  granted_by: string | null;
  grant_reason: string | null;
  updated_at: string;
}

interface WorkerAdminAuditLogRow {
  id: string;
  actor: string;
  action: 'MANUAL_GRANT' | 'MANUAL_REVOKE';
  customer_id: string;
  reason: string;
  ip_address: string;
  created_at: string;
  metadata?: Record<string, unknown>;
}

interface WorkerAdminPaymentsState {
  payments: WorkerAdminPaymentRow[];
  unlocks: WorkerAdminUnlockRow[];
  auditLogs: WorkerAdminAuditLogRow[];
  updatedAt: number;
}

let memoryAdminPaymentsState: WorkerAdminPaymentsState = {
  payments: [],
  unlocks: [],
  auditLogs: [],
  updatedAt: 0,
};

function resolveWorkerPaidThemeProduct(raw: unknown) {
  const val = String(raw || 'worldcup').trim().toLowerCase();
  if (val === 'lightning-pro' || val === 'lightning_pro_scoreboard') {
    return WORKER_PAID_THEME_PRODUCTS['lightning-pro'];
  }
  if (val === 'worldcup' || val === 'worldcup_scoreboard') {
    return WORKER_PAID_THEME_PRODUCTS.worldcup;
  }
  return null;
}

function getWorkerClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp.slice(0, 64);
  const fwd = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (fwd) return fwd.slice(0, 64);
  return 'unknown';
}

async function loadWorkerAdminPaymentsState(env: WorkerEnv): Promise<WorkerAdminPaymentsState> {
  const paymentsById = new Map<string, WorkerAdminPaymentRow>();
  const unlocksByKey = new Map<string, WorkerAdminUnlockRow>();
  const auditById = new Map<string, WorkerAdminAuditLogRow>();
  let updatedAt = memoryAdminPaymentsState.updatedAt || 0;

  const mergeState = (incoming?: Partial<WorkerAdminPaymentsState> | null) => {
    if (!incoming || typeof incoming !== 'object') return;
    if (Array.isArray(incoming.payments)) {
      for (const p of incoming.payments) {
        if (!p || typeof p.order_id !== 'string' || !p.order_id) continue;
        const prev = paymentsById.get(p.order_id);
        if (!prev || p.payment_status === 'PAID' || prev.payment_status !== 'PAID') {
          paymentsById.set(p.order_id, p);
        }
      }
    }
    if (Array.isArray(incoming.unlocks)) {
      for (const u of incoming.unlocks) {
        if (!u || typeof u.customer_id !== 'string' || !u.customer_id) continue;
        const key = `${u.customer_id}::${u.product_code || 'worldcup_scoreboard'}`;
        const prev = unlocksByKey.get(key);
        if (!prev || Date.parse(u.updated_at || '') >= Date.parse(prev.updated_at || '')) {
          unlocksByKey.set(key, u);
        }
      }
    }
    if (Array.isArray(incoming.auditLogs)) {
      for (const a of incoming.auditLogs) {
        if (!a || typeof a.id !== 'string' || !a.id) continue;
        auditById.set(a.id, a);
      }
    }
    updatedAt = Math.max(updatedAt, Number(incoming.updatedAt) || 0);
  };

  mergeState(memoryAdminPaymentsState);

  if (env.THEME_UNLOCKS_KV) {
    try {
      const kvData = (await env.THEME_UNLOCKS_KV.get(
        ADMIN_PAYMENTS_KV_KEY,
        'json'
      )) as Partial<WorkerAdminPaymentsState> | null;
      mergeState(kvData);
    } catch {
      // Non-fatal
    }
  }

  const rtdbTarget = await buildRtdbRestUrlEdge(env, ADMIN_PAYMENTS_RTDB_PATH);
  if (rtdbTarget) {
    try {
      const res = await fetch(rtdbTarget.url, { signal: AbortSignal.timeout(3500) });
      if (res.ok) {
        const raw = (await res.json().catch(() => null)) as Partial<WorkerAdminPaymentsState> | null;
        mergeState(raw);
      }
    } catch {
      // Non-fatal
    }
  }

  // Also surface active theme unlocks saved directly under userThemeUnlocks in RTDB
  const unlocksRtdbTarget = await buildRtdbRestUrlEdge(env, 'userThemeUnlocks');
  if (unlocksRtdbTarget) {
    try {
      const res = await fetch(unlocksRtdbTarget.url, { signal: AbortSignal.timeout(3500) });
      if (res.ok) {
        const rawMap = (await res.json().catch(() => null)) as Record<
          string,
          { unlockedThemes?: ThemeUnlocksMap }
        > | null;
        if (rawMap && typeof rawMap === 'object') {
          for (const [rawUserId, userDoc] of Object.entries(rawMap)) {
            const themes = userDoc?.unlockedThemes;
            if (!themes || typeof themes !== 'object') continue;
            for (const [rawThemeId, entry] of Object.entries(themes)) {
              if (!entry || typeof entry !== 'object') continue;
              const product = resolveWorkerPaidThemeProduct(rawThemeId);
              if (!product) continue;
              const key = `${rawUserId}::${product.productCode}`;
              if (unlocksByKey.has(key)) continue;
              const unlockedAtIso = new Date(Number(entry.unlockedAt) || Date.now()).toISOString();
              const expiresAtIso = Number.isFinite(entry.expiresAt)
                ? new Date(Number(entry.expiresAt)).toISOString()
                : null;
              const isExpired = Number.isFinite(entry.expiresAt) && Number(entry.expiresAt) <= Date.now();
              unlocksByKey.set(key, {
                customer_id: rawUserId,
                product_code: product.productCode,
                unlock_status: isExpired ? 'LOCKED' : 'UNLOCKED',
                grant_source: entry.source === 'admin_grant' ? 'admin_manual' : 'cashfree',
                order_id: entry.qrCodeId || null,
                cf_payment_id: entry.paymentId || null,
                unlocked_at: unlockedAtIso,
                expires_at: expiresAtIso,
                granted_by: entry.source === 'admin_grant' ? 'owner_admin' : null,
                grant_reason: entry.source === 'admin_grant' ? 'Admin grant' : 'Verified Razorpay payment',
                updated_at: unlockedAtIso,
              });
            }
          }
        }
      }
    } catch {
      // Non-fatal
    }
  }

  const nextState: WorkerAdminPaymentsState = {
    payments: Array.from(paymentsById.values()).sort(
      (a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || '')
    ),
    unlocks: Array.from(unlocksByKey.values()).sort(
      (a, b) => Date.parse(b.updated_at || '') - Date.parse(a.updated_at || '')
    ),
    auditLogs: Array.from(auditById.values()).sort(
      (a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || '')
    ),
    updatedAt,
  };
  memoryAdminPaymentsState = nextState;
  return nextState;
}

async function saveWorkerAdminPaymentsState(
  env: WorkerEnv,
  state: WorkerAdminPaymentsState
): Promise<void> {
  const next: WorkerAdminPaymentsState = {
    payments: state.payments.slice(0, 500),
    unlocks: state.unlocks.slice(0, 500),
    auditLogs: state.auditLogs.slice(0, 500),
    updatedAt: Date.now(),
  };
  memoryAdminPaymentsState = next;

  if (env.THEME_UNLOCKS_KV) {
    try {
      await env.THEME_UNLOCKS_KV.put(ADMIN_PAYMENTS_KV_KEY, JSON.stringify(next));
    } catch {
      // Non-fatal
    }
  }

  const rtdbTarget = await buildRtdbRestUrlEdge(env, ADMIN_PAYMENTS_RTDB_PATH);
  if (rtdbTarget) {
    try {
      await fetch(rtdbTarget.url, {
        method: 'PUT',
        headers: rtdbTarget.headers,
        body: JSON.stringify(next),
        signal: AbortSignal.timeout(3500),
      });
    } catch {
      // Non-fatal
    }
  }
}

async function writeWorkerThemeUnlockOverride(
  env: WorkerEnv,
  customerId: string,
  themeId: ScoreboardThemeId,
  entry: ThemeUnlockEntry | null
): Promise<void> {
  const normalizedId = normalizeThemeUserId(customerId);
  if (!normalizedId) return;
  const existing = await getUserThemeUnlocksEdge(env, normalizedId);
  const nextMap: ThemeUnlocksMap = { ...existing };
  if (entry) {
    nextMap[themeId] = entry;
  } else {
    delete nextMap[themeId];
  }

  if (env.THEME_UNLOCKS_KV) {
    try {
      await env.THEME_UNLOCKS_KV.put(
        `theme_unlocks:${normalizedId}`,
        JSON.stringify({
          userId: normalizedId,
          updatedAt: Date.now(),
          unlockedThemes: nextMap,
        })
      );
    } catch {
      // Non-fatal
    }
  }

  const rtdbTarget = await buildRtdbRestUrlEdge(
    env,
    `userThemeUnlocks/${encodeURIComponent(normalizedId)}`
  );
  if (rtdbTarget) {
    try {
      await fetch(rtdbTarget.url, {
        method: 'PUT',
        headers: rtdbTarget.headers,
        body: JSON.stringify({
          userId: normalizedId,
          updatedAt: Date.now(),
          unlockedThemes: nextMap,
        }),
        signal: AbortSignal.timeout(3500),
      });
    } catch {
      // Non-fatal
    }
  }
}

async function listAllWorkerTournamentOrders(
  env: WorkerEnv
): Promise<Array<WorkerQuotaOrder & { _ledgerKey: string }>> {
  const ledgersByKey = new Map<string, WorkerCustomerQuotaLedger>();

  for (const [custId, ledger] of memoryQuotaLedgers.entries()) {
    ledgersByKey.set(custId, ledger);
  }

  const rtdbTarget = await buildRtdbRestUrlEdge(env, 'tournamentQuota');
  if (rtdbTarget) {
    try {
      const res = await fetch(rtdbTarget.url, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const rawMap = (await res.json().catch(() => null)) as Record<
          string,
          Partial<WorkerCustomerQuotaLedger>
        > | null;
        if (rawMap && typeof rawMap === 'object') {
          for (const [key, doc] of Object.entries(rawMap)) {
            if (!doc || typeof doc !== 'object') continue;
            const safeKey = sanitizeLoginId(key) || key;
            const existing = ledgersByKey.get(safeKey);
            const mergedOrdersMap = new Map<string, WorkerQuotaOrder>();
            for (const o of existing?.orders || []) {
              if (o?.order_id) mergedOrdersMap.set(o.order_id, o);
            }
            if (Array.isArray(doc.orders)) {
              for (const o of doc.orders) {
                if (!o || !o.order_id) continue;
                const prev = mergedOrdersMap.get(o.order_id);
                if (!prev || prev.payment_status !== 'PAID' || o.payment_status === 'PAID') {
                  mergedOrdersMap.set(o.order_id, o);
                }
              }
            }
            const mergedUsageMap = new Map<string, WorkerQuotaUsage>();
            for (const u of existing?.usage || []) {
              if (u?.id) mergedUsageMap.set(u.id, u);
            }
            if (Array.isArray(doc.usage)) {
              for (const u of doc.usage) {
                if (u?.id) mergedUsageMap.set(u.id, u);
              }
            }
            ledgersByKey.set(safeKey, {
              orders: Array.from(mergedOrdersMap.values()),
              usage: Array.from(mergedUsageMap.values()),
              updatedAt: Math.max(existing?.updatedAt || 0, Number(doc.updatedAt) || 0),
            });
          }
        }
      }
    } catch {
      // Non-fatal
    }
  }

  const allOrdersById = new Map<string, WorkerQuotaOrder & { _ledgerKey: string }>();
  for (const [ledgerKey, ledger] of ledgersByKey.entries()) {
    for (const o of ledger.orders || []) {
      if (!o || !o.order_id) continue;
      const prev = allOrdersById.get(o.order_id);
      if (!prev || prev.payment_status !== 'PAID' || o.payment_status === 'PAID') {
        allOrdersById.set(o.order_id, { ...o, _ledgerKey: ledgerKey });
      }
    }
  }

  return Array.from(allOrdersById.values()).sort(
    (a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || '')
  );
}

async function loadLiveSyncRoom(
  env: WorkerEnv,
  roomKey: string,
  options?: { allowSupabaseFallback?: boolean; checkSupabaseNewer?: boolean }
): Promise<WorkerLiveRoomRecord | null> {
  const mem = memoryLiveSyncRooms.get(roomKey) ?? null;
  const shared = await readSharedJsonRecord<WorkerLiveRoomRecord>(
    env,
    `${LIVE_SYNC_KV_PREFIX}${roomKey}`,
    `live-sync/${roomKey}`
  );
  let best = mem;
  if (
    shared &&
    (!best || (shared.updatedAt || 0) >= (best.updatedAt || 0) || (shared.seq || 0) >= (best.seq || 0))
  ) {
    memoryLiveSyncRooms.set(roomKey, shared);
    best = shared;
  }

  if (options?.allowSupabaseFallback && (!best || options.checkSupabaseNewer)) {
    const sbSnap = await fetchSupabaseLiveSnapshotForWorker(
      env,
      roomKey,
      best ? best.updatedAt || 0 : 0
    );
    if (sbSnap) {
      const sbSeq = Math.max(1, Math.floor(Number(sbSnap.seq) || Number(sbSnap.revision) || 1));
      const sbRev = Math.max(1, Math.floor(Number(sbSnap.revision) || sbSeq));
      const sbUpdatedAt = Math.max(0, Math.floor(Number(sbSnap.updatedAt) || Date.now()));
      if (
        !best ||
        sbUpdatedAt > (best.updatedAt || 0) ||
        sbRev > (best.revision || 0) ||
        sbSeq > (best.seq || 0)
      ) {
        const sbMatchId =
          typeof sbSnap.activeMatchId === 'string' ? sbSnap.activeMatchId.trim() : '';
        const hydratedRecord: WorkerLiveRoomRecord = {
          roomId: roomKey,
          latestSnapshot: sbSnap,
          byMatchId: {
            ...(best?.byMatchId || {}),
            ...(sbMatchId ? { [sbMatchId]: sbSnap } : {}),
          },
          seq: Math.max(best?.seq || 0, sbSeq),
          revision: Math.max(best?.revision || 0, sbRev),
          deviceRevisions: best?.deviceRevisions || {},
          deviceSeqs: best?.deviceSeqs || {},
          recentActionIds: best?.recentActionIds || [],
          updatedAt: sbUpdatedAt,
        };
        memoryLiveSyncRooms.set(roomKey, hydratedRecord);
        best = hydratedRecord;
      }
    }
  }

  return best;
}

async function saveLiveSyncRoom(
  env: WorkerEnv,
  roomKey: string,
  record: WorkerLiveRoomRecord
): Promise<void> {
  memoryLiveSyncRooms.set(roomKey, record);
  await writeSharedJsonRecord(
    env,
    `${LIVE_SYNC_KV_PREFIX}${roomKey}`,
    `live-sync/${roomKey}`,
    record,
    7 * 86400
  );
}

function rtdbMapToListEdge<T extends { id?: string }>(raw: unknown): T[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item): item is T => Boolean(item && typeof item === 'object'));
  }
  if (typeof raw === 'object') {
    return Object.entries(raw as Record<string, unknown>)
      .map(([k, v]) => {
        if (!v || typeof v !== 'object') return null;
        const obj = v as T;
        return obj.id ? obj : ({ ...obj, id: k } as T);
      })
      .filter((item): item is T => Boolean(item));
  }
  return [];
}

function normalizeWorkerMatchEdge(rawMatch: Record<string, unknown>): Record<string, unknown> {
  const defaultExtras = { wd: 0, nb: 0, bye: 0, lb: 0, penalty: 0 };
  const oversFallback = Math.max(1, Number(rawMatch.oversPerInnings) || 6);
  const team1Id = typeof rawMatch.team1Id === 'string' ? rawMatch.team1Id : '';
  const team2Id = typeof rawMatch.team2Id === 'string' ? rawMatch.team2Id : '';
  const rawInnings = Array.isArray(rawMatch.innings) ? rawMatch.innings : [];

  const safeInnings = (idx: 0 | 1) => {
    const item =
      rawInnings[idx] && typeof rawInnings[idx] === 'object'
        ? (rawInnings[idx] as Record<string, unknown>)
        : {};
    const fallbackBat = idx === 0 ? team1Id : team2Id;
    const fallbackBowl = idx === 0 ? team2Id : team1Id;
    const extrasRaw =
      item.extras && typeof item.extras === 'object'
        ? (item.extras as Record<string, unknown>)
        : {};
    return {
      ...item,
      battingTeamId: typeof item.battingTeamId === 'string' ? item.battingTeamId : fallbackBat,
      bowlingTeamId: typeof item.bowlingTeamId === 'string' ? item.bowlingTeamId : fallbackBowl,
      maxOvers: Math.max(1, Number(item.maxOvers) || oversFallback),
      runs: Number(item.runs) || 0,
      wickets: Number(item.wickets) || 0,
      legalBalls: Number(item.legalBalls) || 0,
      extras: {
        ...defaultExtras,
        ...extrasRaw,
      },
      strikerId: typeof item.strikerId === 'string' ? item.strikerId : '',
      nonStrikerId: typeof item.nonStrikerId === 'string' ? item.nonStrikerId : '',
      bowlerId: typeof item.bowlerId === 'string' ? item.bowlerId : '',
      battingOrder: Array.isArray(item.battingOrder) ? item.battingOrder : [],
      balls: Array.isArray(item.balls) ? item.balls : [],
      fallOfWickets: Array.isArray(item.fallOfWickets) ? item.fallOfWickets : [],
      target:
        typeof item.target === 'number' && Number.isFinite(item.target) ? item.target : null,
      completed: Boolean(item.completed),
      pendingBowlerChange: Boolean(item.pendingBowlerChange),
      pendingNewBatter: Boolean(item.pendingNewBatter),
    };
  };

  return {
    ...rawMatch,
    innings: [safeInnings(0), safeInnings(1)],
    undoStack: Array.isArray(rawMatch.undoStack) ? rawMatch.undoStack.slice(-5) : [],
  };
}

function assembleWorkspaceFromRtdbUserNodeEdge(
  node: Record<string, unknown>,
  roomKey: string
): WorkerWorkspaceRecord | null {
  const ws =
    node.workspace && typeof node.workspace === 'object'
      ? (node.workspace as Record<string, unknown>)
      : {};
  const tournaments = rtdbMapToListEdge<Record<string, unknown> & { id?: string }>(node.tournaments);
  const rawTeams = rtdbMapToListEdge<Record<string, unknown> & { id?: string; players?: unknown }>(node.teams);
  const rawMatches = rtdbMapToListEdge<Record<string, unknown> & { id?: string; createdAt?: number }>(node.matches);
  const playersList = rtdbMapToListEdge<Record<string, unknown> & { id?: string; photoUrl?: string }>(node.players);

  const hasContent =
    tournaments.length > 0 ||
    rawTeams.length > 0 ||
    rawMatches.length > 0 ||
    Boolean(ws.revision) ||
    Boolean(ws.activeTournamentId);
  if (!hasContent) return null;

  const playerMap = new Map<string, Record<string, unknown>>();
  for (const p of playersList) {
    if (p.id) playerMap.set(p.id, p);
  }

  const teams = rawTeams.map((team) => {
    const teamPlayers = Array.isArray(team.players) ? team.players : [];
    return {
      ...team,
      players: teamPlayers.map((p) => {
        if (!p || typeof p !== 'object') return p;
        const pObj = p as Record<string, unknown>;
        const pid = typeof pObj.id === 'string' ? pObj.id : '';
        const merged = pid ? playerMap.get(pid) : undefined;
        return merged
          ? {
              ...merged,
              ...pObj,
              photoUrl:
                (typeof pObj.photoUrl === 'string' && pObj.photoUrl) ||
                (typeof merged.photoUrl === 'string' ? merged.photoUrl : ''),
            }
          : pObj;
      }),
    };
  });

  const matches = rawMatches
    .map((m) => normalizeWorkerMatchEdge(m))
    .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));

  const revision = Math.max(0, Math.floor(Number(ws.revision) || 0));
  const updatedAt = Math.max(
    0,
    Math.floor(Number(ws.updatedAt) || Number(node.updatedAtServer) || 0)
  );
  const lastModifiedByDevice =
    typeof ws.lastModifiedByDevice === 'string' ? ws.lastModifiedByDevice : '';

  const workspace: Record<string, unknown> = {
    version: 2,
    uid: roomKey,
    revision,
    updatedAt,
    lastModifiedByDevice,
    user: ws.user && typeof ws.user === 'object' ? ws.user : {},
    overlay: ws.overlay && typeof ws.overlay === 'object' ? ws.overlay : {},
    tournaments,
    teams,
    matches,
    groups: rtdbMapToListEdge<Record<string, unknown> & { id?: string }>(ws.groups),
    pointTableOverrides: Array.isArray(ws.pointTableOverrides) ? ws.pointTableOverrides : [],
    pointTableAuditLog: Array.isArray(ws.pointTableAuditLog) ? ws.pointTableAuditLog : [],
    fieldPositions: Array.isArray(ws.fieldPositions) ? ws.fieldPositions : [],
    activeTournamentId:
      typeof ws.activeTournamentId === 'string' ? ws.activeTournamentId : '',
    activeMatchId: typeof ws.activeMatchId === 'string' ? ws.activeMatchId : '',
  };

  return {
    roomId: roomKey,
    workspace,
    revision,
    updatedAt,
    lastModifiedByDevice,
    deviceRevisions: lastModifiedByDevice && revision > 0 ? { [lastModifiedByDevice]: revision } : {},
    recentActionIds: [],
  };
}

async function loadWorkspaceRoom(env: WorkerEnv, roomKey: string): Promise<WorkerWorkspaceRecord | null> {
  const mem = memoryWorkspaceRooms.get(roomKey) ?? null;
  let best: WorkerWorkspaceRecord | null = mem;

  const shared = await readSharedJsonRecord<WorkerWorkspaceRecord>(
    env,
    `${WORKSPACE_SYNC_KV_PREFIX}${roomKey}`,
    `workspace-sync/${roomKey}`
  );
  if (
    shared &&
    (!best ||
      (shared.updatedAt || 0) >= (best.updatedAt || 0) ||
      (shared.revision || 0) >= (best.revision || 0))
  ) {
    best = shared;
  }

  const safeKey = sanitizeRtdbWorkerKey(roomKey);
  const lowerKey = sanitizeRtdbWorkerKey(roomKey.toLowerCase());
  const upperKey = sanitizeRtdbWorkerKey(roomKey.toUpperCase());

  // Non-destructive RTDB cross-PoP bridge read when server credentials are configured
  const bridgeTarget = await buildRtdbRestUrlEdge(env, `workerWorkspaceBridge/${encodeURIComponent(safeKey)}`);
  if (bridgeTarget && bridgeTarget.authMode !== 'none') {
    try {
      const res = await fetch(bridgeTarget.url, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        const remote = (await res.json().catch(() => null)) as WorkerWorkspaceRecord | null;
        if (
          remote &&
          typeof remote === 'object' &&
          remote.workspace &&
          typeof remote.workspace === 'object' &&
          (!best ||
            (remote.updatedAt || 0) >= (best.updatedAt || 0) ||
            (remote.revision || 0) >= (best.revision || 0))
        ) {
          best = remote;
        }
      }
    } catch {
      // Non-fatal RTDB bridge fallback timeout/error
    }
  }

  // Read-only fallback to canonical Firebase RTDB `users/{key}` where tournaments,
  // teams, players, matches, and workspace metadata live (NEVER writes/overwrites `users/{key}`).
  const candidateKeys = Array.from(new Set([lowerKey, safeKey, upperKey].filter(Boolean)));
  for (const key of candidateKeys) {
    const userNodeTarget = await buildRtdbRestUrlEdge(env, `users/${encodeURIComponent(key)}`);
    if (!userNodeTarget) break;
    try {
      const res = await fetch(userNodeTarget.url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) continue;
      const rawNode = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!rawNode || typeof rawNode !== 'object') continue;
      const assembled = assembleWorkspaceFromRtdbUserNodeEdge(rawNode, roomKey);
      if (
        assembled &&
        (!best ||
          (assembled.revision || 0) > (best.revision || 0) ||
          ((assembled.revision || 0) === (best.revision || 0) &&
            (assembled.updatedAt || 0) >= (best.updatedAt || 0)))
      ) {
        best = assembled;
        break;
      }
    } catch {
      // Continue trying next key candidate safely
    }
  }

  if (best) {
    memoryWorkspaceRooms.set(roomKey, best);
  }
  return best;
}

async function saveWorkspaceRoom(
  env: WorkerEnv,
  roomKey: string,
  record: WorkerWorkspaceRecord
): Promise<void> {
  memoryWorkspaceRooms.set(roomKey, record);
  await writeSharedJsonRecord(
    env,
    `${WORKSPACE_SYNC_KV_PREFIX}${roomKey}`,
    `workspace-sync/${roomKey}`,
    record,
    30 * 86400
  );

  // Mirror to dedicated server-only RTDB bridge path (never overwrites users/{uid})
  const safeKey = sanitizeRtdbWorkerKey(roomKey);
  const rtdbTarget = await buildRtdbRestUrlEdge(env, `workerWorkspaceBridge/${encodeURIComponent(safeKey)}`);
  if (rtdbTarget && rtdbTarget.authMode !== 'none') {
    try {
      await fetch(rtdbTarget.url, {
        method: 'PUT',
        headers: rtdbTarget.headers,
        body: JSON.stringify(record),
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Non-fatal cross-PoP bridge write
    }
  }
}

async function hasValidSyncWriteAccess(
  request: Request,
  env: WorkerEnv,
  roomKey: string
): Promise<boolean> {
  const cookies = parseCookies(request.headers.get('cookie'));
  const bearer = extractBearer(request);
  const candidates = [
    bearer,
    cookies[CUSTOMER_SESSION_COOKIE],
    cookies[OWNER_GATE_COOKIE],
    cookies[OWNER_ADMIN_COOKIE],
  ].filter(Boolean);

  for (const token of candidates) {
    const cust = await verifySignedToken(env, token, 'customer_session');
    if (cust.valid && cust.payload) {
      const tokenRoom = normalizeSyncRoomKey(cust.payload.uid || cust.payload.loginId);
      if (
        tokenRoom === roomKey ||
        `AUCTION_${tokenRoom}` === roomKey ||
        `KABADDI_${tokenRoom}` === roomKey ||
        normalizeWorkspaceUserKey(cust.payload.uid || cust.payload.loginId) ===
          normalizeWorkspaceUserKey(roomKey)
      ) {
        return true;
      }
    }
    const ownerGate = await verifySignedToken(env, token, 'owner_gate');
    if (ownerGate.valid) return true;
    const ownerAdmin = await verifySignedToken(env, token, 'owner_admin');
    if (ownerAdmin.valid) return true;
  }

  // Same-origin XHR fallback (matches Express server.ts behavior for active sessions)
  const reqHost = new URL(request.url).host.toLowerCase();
  const origin = request.headers.get('origin') || '';
  const referer = request.headers.get('referer') || '';
  const xhrHeader = (request.headers.get('x-requested-with') || '').toLowerCase();
  const originMatches =
    (origin && origin.toLowerCase().includes(reqHost)) ||
    (referer && referer.toLowerCase().includes(reqHost));
  return Boolean(originMatches || xhrHeader === 'xmlhttprequest');
}

function countWorkspaceEntitiesWorker(ws: Record<string, unknown> | null | undefined): number {
  if (!ws || typeof ws !== 'object') return 0;
  const tours = Array.isArray(ws.tournaments) ? ws.tournaments.length : 0;
  const teams = Array.isArray(ws.teams) ? ws.teams.length : 0;
  const matches = Array.isArray(ws.matches) ? ws.matches.length : 0;
  const groups = Array.isArray(ws.groups) ? ws.groups.length : 0;
  return tours + teams + matches + groups;
}

function buildMinimalSnapshotFromDeltaWorker(
  roomKey: string,
  delta: Record<string, unknown>,
  committedSeq: number,
  committedRev: number,
  actionId: string,
  deviceId: string,
  matchId: string,
  committedUpdatedAt: number
): Record<string, unknown> {
  const innIdx = Number(delta.inningsIndex) === 1 ? 1 : 0;
  const batTeamId = typeof delta.battingTeamId === 'string' && delta.battingTeamId ? delta.battingTeamId : 'team_bat';
  const bowlTeamId = typeof delta.bowlingTeamId === 'string' && delta.bowlingTeamId ? delta.bowlingTeamId : 'team_bowl';
  const strikerObj = delta.striker as Record<string, unknown> | null | undefined;
  const nonStrikerObj = delta.nonStriker as Record<string, unknown> | null | undefined;
  const bowlerObj = delta.bowler as Record<string, unknown> | null | undefined;
  const recentBalls = Array.isArray(delta.recentBalls) ? delta.recentBalls : [];
  const extrasObj =
    delta.extras && typeof delta.extras === 'object'
      ? (delta.extras as Record<string, unknown>)
      : { wd: 0, nb: 0, bye: 0, lb: 0, penalty: 0 };

  const batPlayers: Array<Record<string, unknown>> = [];
  if (strikerObj && typeof strikerObj.id === 'string' && strikerObj.id) {
    batPlayers.push({ id: strikerObj.id, name: String(strikerObj.name || 'Batter 1'), jerseyNo: 1, role: 'All-Rounder', photoUrl: '' });
  }
  if (nonStrikerObj && typeof nonStrikerObj.id === 'string' && nonStrikerObj.id && nonStrikerObj.id !== strikerObj?.id) {
    batPlayers.push({ id: nonStrikerObj.id, name: String(nonStrikerObj.name || 'Batter 2'), jerseyNo: 2, role: 'All-Rounder', photoUrl: '' });
  }
  const bowlPlayers: Array<Record<string, unknown>> = [];
  if (bowlerObj && typeof bowlerObj.id === 'string' && bowlerObj.id) {
    bowlPlayers.push({ id: bowlerObj.id, name: String(bowlerObj.name || 'Bowler'), jerseyNo: 3, role: 'Bowler', photoUrl: '' });
  }

  const innObj = {
    battingTeamId: batTeamId,
    bowlingTeamId: bowlTeamId,
    maxOvers: 20,
    runs: Number(delta.runs) || 0,
    wickets: Number(delta.wickets) || 0,
    legalBalls: Number(delta.balls) || 0,
    extras: extrasObj,
    strikerId: strikerObj && typeof strikerObj.id === 'string' ? strikerObj.id : '',
    nonStrikerId: nonStrikerObj && typeof nonStrikerObj.id === 'string' ? nonStrikerObj.id : '',
    bowlerId: bowlerObj && typeof bowlerObj.id === 'string' ? bowlerObj.id : '',
    balls: recentBalls,
    battingStatOffsets: {},
    bowlingStatOffsets: {},
    completed: Boolean(delta.completed),
    ...(innIdx === 1 && Number(delta.target) > 0 ? { target: Number(delta.target) } : {}),
  };

  const placeholderInn = {
    battingTeamId: bowlTeamId,
    bowlingTeamId: batTeamId,
    maxOvers: 20,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wd: 0, nb: 0, bye: 0, lb: 0, penalty: 0 },
    strikerId: '',
    nonStrikerId: '',
    bowlerId: '',
    balls: [],
    battingStatOffsets: {},
    bowlingStatOffsets: {},
    completed: innIdx === 1,
  };

  const tourId = typeof delta.activeTournamentId === 'string' ? delta.activeTournamentId : '';
  return {
    version: 1,
    roomId: roomKey,
    seq: committedSeq,
    revision: committedRev,
    actionId,
    deviceId: deviceId || 'scorer',
    updatedAt: committedUpdatedAt,
    activeTournamentId: tourId,
    activeMatchId: matchId,
    matchStatus: typeof delta.matchStatus === 'string' ? delta.matchStatus : 'live',
    runs: Number(delta.runs) || 0,
    wickets: Number(delta.wickets) || 0,
    oversText: typeof delta.overs === 'string' ? delta.overs : '0.0',
    crr: typeof delta.crr === 'string' ? delta.crr : '0.00',
    target: Number(delta.target) || 0,
    themeId: typeof delta.themeId === 'string' ? delta.themeId : 'lightning-pro',
    themeUpdatedAt: Number(delta.themeUpdatedAt) || 0,
    matchState: {
      id: matchId || `match_${Date.now()}`,
      tournamentId: tourId,
      matchNo: 1,
      title: 'LIVE MATCH',
      stage: 'League',
      oversPerInnings: 20,
      team1Id: batTeamId,
      team2Id: bowlTeamId,
      tossWinnerId: batTeamId,
      tossDecision: 'bat',
      status: typeof delta.matchStatus === 'string' ? delta.matchStatus : 'live',
      currentInningsIndex: innIdx,
      innings: innIdx === 1 ? [placeholderInn, innObj] : [innObj],
      undoStack: [],
      createdAt: committedUpdatedAt,
      ...(typeof delta.resultText === 'string' ? { resultText: delta.resultText } : {}),
    },
    teams: [
      { id: batTeamId, name: 'Batting Team', shortName: 'BAT', primaryColor: '#1E3A8A', secondaryColor: '#F59E0B', players: batPlayers },
      { id: bowlTeamId, name: 'Bowling Team', shortName: 'BWL', primaryColor: '#991B1B', secondaryColor: '#FBBF24', players: bowlPlayers },
    ],
    overlayState: {
      showPlayerPhoto: true,
      showTeamLogo: true,
      showChannelLogo: true,
      autoTransition: true,
      fullScreenEventOverlay: false,
      bottomScoreMode: typeof delta.overlayMode === 'string' ? delta.overlayMode : 'Score',
      mainCard: { kind: 'NONE' },
      activeTransition: delta.activeTransition ?? null,
    },
  };
}

function mergeDeltaIntoCachedSnapWorker(
  cached: Record<string, unknown> | null | undefined,
  delta: Record<string, unknown>,
  committedSeq: number,
  committedRev: number,
  actionId: string,
  deviceId: string,
  matchId: string
): Record<string, unknown> | null | undefined {
  if (!cached || typeof cached !== 'object') return cached;
  const matchObj = cached.matchState as Record<string, unknown> | null | undefined;
  if (!matchObj || typeof matchObj !== 'object' || String(matchObj.id || '') !== matchId) {
    return cached;
  }
  const inningsArr = Array.isArray(matchObj.innings) ? [...matchObj.innings] : [];
  const innIdx = Number(delta.inningsIndex) === 1 ? 1 : 0;
  const prevInn = inningsArr[innIdx] as Record<string, unknown> | undefined;
  if (prevInn && typeof prevInn === 'object') {
    const prevBalls = Array.isArray(prevInn.balls)
      ? (prevInn.balls as Array<Record<string, unknown>>)
      : [];
    const recentBalls = Array.isArray(delta.recentBalls)
      ? (delta.recentBalls as Array<Record<string, unknown>>)
      : [];
    let nextBalls = prevBalls;
    if (recentBalls.length > 0) {
      const firstId = recentBalls[0]?.id;
      const overlapIdx =
        typeof firstId === 'string'
          ? prevBalls.findIndex((b) => b?.id === firstId)
          : -1;
      if (overlapIdx >= 0) {
        nextBalls = [...prevBalls.slice(0, overlapIdx), ...recentBalls];
      } else {
        const seen = new Set(prevBalls.map((b) => b?.id).filter(Boolean));
        const fresh = recentBalls.filter((b) => b?.id && !seen.has(b.id));
        nextBalls = [...prevBalls, ...fresh];
      }
    } else if (Number(delta.totalBallEvents) === 0) {
      nextBalls = [];
    }

    const strikerObj = delta.striker as Record<string, unknown> | null | undefined;
    const nonStrikerObj = delta.nonStriker as Record<string, unknown> | null | undefined;
    const bowlerObj = delta.bowler as Record<string, unknown> | null | undefined;
    const extrasObj = delta.extras as Record<string, unknown> | undefined;
    inningsArr[innIdx] = {
      ...prevInn,
      runs: typeof delta.runs === 'number' ? delta.runs : prevInn.runs,
      wickets: typeof delta.wickets === 'number' ? delta.wickets : prevInn.wickets,
      legalBalls: typeof delta.balls === 'number' ? delta.balls : prevInn.legalBalls,
      extras: extrasObj ? { ...(prevInn.extras as Record<string, unknown>), ...extrasObj } : prevInn.extras,
      strikerId: strikerObj && typeof strikerObj.id === 'string' ? strikerObj.id : '',
      nonStrikerId:
        nonStrikerObj && typeof nonStrikerObj.id === 'string' ? nonStrikerObj.id : '',
      bowlerId: bowlerObj && typeof bowlerObj.id === 'string' ? bowlerObj.id : '',
      balls: nextBalls,
      completed: typeof delta.completed === 'boolean' ? delta.completed : prevInn.completed,
      ...(innIdx === 1 && typeof delta.target === 'number' && delta.target > 0
        ? { target: delta.target }
        : {}),
    };
  }

  const prevOverlay =
    cached.overlayState && typeof cached.overlayState === 'object'
      ? (cached.overlayState as Record<string, unknown>)
      : {};

  return {
    ...cached,
    seq: committedSeq,
    revision: committedRev,
    actionId,
    deviceId: deviceId || cached.deviceId,
    updatedAt: Number(delta.updatedAt) || Date.now(),
    runs: typeof delta.runs === 'number' ? delta.runs : cached.runs,
    wickets: typeof delta.wickets === 'number' ? delta.wickets : cached.wickets,
    oversText: typeof delta.overs === 'string' ? delta.overs : cached.oversText,
    crr: typeof delta.crr === 'string' ? delta.crr : cached.crr,
    target: typeof delta.target === 'number' ? delta.target : cached.target,
    matchState: {
      ...matchObj,
      status: typeof delta.matchStatus === 'string' ? delta.matchStatus : matchObj.status,
      currentInningsIndex: Number(delta.inningsIndex) === 1 ? 1 : 0,
      innings: inningsArr,
      ...(typeof delta.resultText === 'string' ? { resultText: delta.resultText } : {}),
    },
    overlayState: {
      ...prevOverlay,
      ...(typeof delta.overlayMode === 'string'
        ? { bottomScoreMode: delta.overlayMode }
        : {}),
      ...(delta.activeTransition !== undefined
        ? { activeTransition: delta.activeTransition }
        : {}),
    },
  };
}

function formatSseFrame(eventName: string, payload: unknown): string {
  return `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}


async function handleApiRequest(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContextLike
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const isHttps = url.protocol === 'https:';

  const pagesContext: CloudflarePagesContext<CloudflareThemeEnv> = {
    request,
    env,
    params: {},
    waitUntil: (promise) => ctx.waitUntil(promise),
  };

  // 1. Dynamic UPI QR, Razorpay Order Fallback & Razorpay Webhook Theme Unlock endpoints
  if (path === '/api/create-theme-qr' && method === 'POST') {
    return handleCreateThemeQr(pagesContext);
  }
  if (path === '/api/create-theme-order' && method === 'POST') {
    return handleCreateThemeOrder(pagesContext);
  }
  if (path === '/api/verify-theme-order' && method === 'POST') {
    return handleVerifyThemeOrder(pagesContext);
  }
  if (path === '/api/razorpay-qr-webhook' && method === 'POST') {
    return handleRazorpayQrWebhook(pagesContext);
  }
  if (path === '/api/theme-unlocks' && method === 'GET') {
    return handleThemeUnlocksGet(pagesContext);
  }

  // 2. Owner Admin Auth endpoints
  if (path === '/api/admin/gate-status' && method === 'GET') {
    const cookies = parseCookies(request.headers.get('cookie'));
    const gate = await verifySignedToken(env, cookies[OWNER_GATE_COOKIE] || '', 'owner_gate');
    const admin = await verifySignedToken(env, cookies[OWNER_ADMIN_COOKIE] || '', 'owner_admin');
    return jsonResponse({ ok: true, authorized: gate.valid || admin.valid });
  }

  if (path === '/api/admin/login' && method === 'POST') {
    const body = await readJsonBody(request);
    const client = typeof body?.client === 'string' ? body.client.trim() : '';
    const accessId = typeof body?.accessId === 'string' ? body.accessId.trim() : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';

    if (!accessId || !password || accessId.length > 64 || password.length > 128) {
      return jsonResponse({ ok: false, error: 'Admin ID and Password are required.' }, 400);
    }

    const valid = await verifyOwnerPair(env, accessId, password);
    if (!valid) {
      return jsonResponse({ ok: false, error: 'Access denied. Invalid Owner Admin ID or Password.' }, 401);
    }

    const resolvedClient = (client || env.OWNER_ADMIN_CLIENT || 'STAREVENTLIVE').toUpperCase();
    const gateToken = await issueSignedToken(env, {
      role: 'owner_gate',
      loginId: accessId.toUpperCase(),
      assignedUser: resolvedClient,
    });
    const adminToken = await issueSignedToken(env, {
      role: 'owner_admin',
      loginId: accessId.toUpperCase(),
      assignedUser: resolvedClient,
    });

    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    const ttlSec = Math.floor(SESSION_TTL_MS / 1000);
    headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, gateToken, ttlSec, isHttps));
    headers.append('Set-Cookie', buildSessionCookie(OWNER_ADMIN_COOKIE, adminToken, ttlSec, isHttps));
    return new Response(JSON.stringify({ ok: true, token: adminToken }), { status: 200, headers });
  }

  if ((path === '/api/admin/session' || path === '/api/admin/verify') && method === 'GET') {
    const cookies = parseCookies(request.headers.get('cookie'));
    const candidate = extractBearer(request) || cookies[OWNER_ADMIN_COOKIE] || '';
    const verified = await verifySignedToken(env, candidate, 'owner_admin');
    if (!verified.valid) {
      return jsonResponse({ ok: false }, 401);
    }
    return jsonResponse(
      path === '/api/admin/session' ? { ok: true, token: candidate } : { ok: true }
    );
  }

  if (path === '/api/admin/logout' && method === 'POST') {
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, '', 0, isHttps));
    headers.append('Set-Cookie', buildSessionCookie(OWNER_ADMIN_COOKIE, '', 0, isHttps));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }

  // 3. Owner Admin — Generate & Manage User Login IDs & Passwords
  if (path === '/api/admin/overlay-accounts' && method === 'GET') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const accounts = await loadOverlayAccounts(env);
    return jsonResponse({
      ok: true,
      accounts: Array.from(accounts.values()).map(serializeOverlayAccount),
      persistentStoreConfigured: Boolean(env.THEME_UNLOCKS_KV),
    });
  }

  if (path === '/api/admin/overlay-accounts' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const loginId = sanitizeLoginId(body?.loginId);
    const password = typeof body?.password === 'string' ? body.password.trim() : '';
    const assignedUser =
      typeof body?.assignedUser === 'string' ? body.assignedUser.trim().slice(0, 80) : '';
    const uid = sanitizeLoginId(body?.uid || loginId);

    if (loginId.length < 3) {
      return jsonResponse(
        { ok: false, error: 'Login ID must be at least 3 characters (letters, numbers, - or _).' },
        400
      );
    }
    if (password.length < 4 || password.length > 128) {
      return jsonResponse({ ok: false, error: 'Password must be between 4 and 128 characters.' }, 400);
    }

    const accounts = await loadOverlayAccounts(env);
    if (accounts.has(loginId)) {
      return jsonResponse({ ok: false, error: `Login ID "${loginId}" already exists.` }, 409);
    }

    const salt = randomHex(16);
    const hashHex = await derivePbkdf2Hex(password, salt);
    const nowIso = new Date().toISOString();
    const record: WorkerOverlayAccount = {
      loginId,
      assignedUser: assignedUser || 'Authorized Operator',
      uid,
      salt,
      hashHex,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    accounts.set(loginId, record);
    await persistOverlayAccounts(env, accounts);
    return jsonResponse({ ok: true, account: serializeOverlayAccount(record) }, 201);
  }

  if (path.startsWith('/api/admin/overlay-accounts/')) {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const rawId = decodeURIComponent(path.slice('/api/admin/overlay-accounts/'.length));
    const loginId = sanitizeLoginId(rawId);
    const accounts = await loadOverlayAccounts(env);

    if (method === 'PATCH') {
      const existing = accounts.get(loginId);
      if (!existing) {
        return jsonResponse({ ok: false, error: 'Account not found.' }, 404);
      }
      const body = await readJsonBody(request);
      if (typeof body?.assignedUser === 'string') {
        existing.assignedUser = body.assignedUser.trim().slice(0, 80) || existing.assignedUser;
      }
      if (typeof body?.uid === 'string' && sanitizeLoginId(body.uid).length >= 3) {
        existing.uid = sanitizeLoginId(body.uid);
      }
      if (typeof body?.isActive === 'boolean') {
        existing.isActive = body.isActive;
      }
      if (typeof body?.newPassword === 'string' && body.newPassword.trim().length > 0) {
        const nextPass = body.newPassword.trim();
        if (nextPass.length < 4 || nextPass.length > 128) {
          return jsonResponse(
            { ok: false, error: 'New password must be between 4 and 128 characters.' },
            400
          );
        }
        existing.salt = randomHex(16);
        existing.hashHex = await derivePbkdf2Hex(nextPass, existing.salt);
      }
      existing.updatedAt = new Date().toISOString();
      accounts.set(loginId, existing);
      await persistOverlayAccounts(env, accounts);
      return jsonResponse({ ok: true, account: serializeOverlayAccount(existing) });
    }

    if (method === 'DELETE') {
      if (!accounts.delete(loginId)) {
        return jsonResponse({ ok: false, error: 'Account not found.' }, 404);
      }
      await persistOverlayAccounts(env, accounts);
      return jsonResponse({ ok: true });
    }
  }

  // 4. Customer / Overlay Login & Session endpoints
  if (path === '/api/customer-auth/login' && method === 'POST') {
    const body = await readJsonBody(request);
    const loginId = typeof body?.loginId === 'string' ? body.loginId.trim() : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';

    if (!loginId || !password || /[*%]/.test(loginId)) {
      return jsonResponse({ ok: false, error: 'Valid Login ID and Password are required.' }, 400);
    }

    const ttlSec = Math.floor(SESSION_TTL_MS / 1000);

    // Owner Admin login via standard Login Modal
    if (await verifyOwnerPair(env, loginId, password)) {
      const canonicalUid = sanitizeLoginId(loginId);
      const ownerLabel = env.OWNER_ADMIN_CLIENT?.trim() || 'Owner Admin';
      const customerToken = await issueSignedToken(env, {
        role: 'customer_session',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: ownerLabel,
      });
      const ownerGateToken = await issueSignedToken(env, {
        role: 'owner_gate',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: ownerLabel,
      });
      const ownerAdminToken = await issueSignedToken(env, {
        role: 'owner_admin',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: ownerLabel,
      });

      const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      headers.append('Set-Cookie', buildSessionCookie(CUSTOMER_SESSION_COOKIE, customerToken, ttlSec, isHttps));
      headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, ownerGateToken, ttlSec, isHttps));
      headers.append('Set-Cookie', buildSessionCookie(OWNER_ADMIN_COOKIE, ownerAdminToken, ttlSec, isHttps));
      return new Response(
        JSON.stringify({
          ok: true,
          token: customerToken,
          customerId: canonicalUid,
          label: ownerLabel,
          isOwnerAccount: true,
          ownerGateToken,
        }),
        { status: 200, headers }
      );
    }

    // Generated Overlay Accounts
    const accounts = await loadOverlayAccounts(env);
    const normalizedId = sanitizeLoginId(loginId);
    const acct = accounts.get(normalizedId);
    if (acct) {
      if (!acct.isActive) {
        return jsonResponse({ ok: false, error: 'This account is inactive.' }, 403);
      }
      const derived = await derivePbkdf2Hex(password, acct.salt);
      if (!constantTimeEqual(derived, acct.hashHex)) {
        return jsonResponse({ ok: false, error: 'Invalid Login ID or Password.' }, 401);
      }

      const canonicalUid = sanitizeLoginId(acct.uid || acct.loginId);
      const label = acct.assignedUser || canonicalUid;
      const customerToken = await issueSignedToken(env, {
        role: 'customer_session',
        uid: canonicalUid,
        loginId: acct.loginId,
        assignedUser: label,
      });

      const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      headers.append('Set-Cookie', buildSessionCookie(CUSTOMER_SESSION_COOKIE, customerToken, ttlSec, isHttps));
      headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, '', 0, isHttps));
      return new Response(
        JSON.stringify({
          ok: true,
          token: customerToken,
          customerId: canonicalUid,
          label,
          isOwnerAccount: false,
        }),
        { status: 200, headers }
      );
    }

    // Firebase Firestore / RTDB Access Accounts (users created in Admin Panel / Generate User)
    if (!loginId.includes('@')) {
      const fbAcct = await fetchWorkerFirebaseAccessAccount(env, loginId);
      if (fbAcct) {
        const derived = await derivePbkdf2Hex(password, fbAcct.passwordSalt);
        if (!constantTimeEqual(derived.toLowerCase(), fbAcct.passwordHash.toLowerCase())) {
          return jsonResponse({ ok: false, error: 'Invalid Login ID or Password.' }, 401);
        }
        if (!fbAcct.isActive) {
          return jsonResponse(
            { ok: false, error: 'This account is currently inactive. Contact Star Event Live.' },
            403
          );
        }
        if (fbAcct.expiresAtMs !== null && fbAcct.expiresAtMs <= Date.now()) {
          return jsonResponse(
            { ok: false, error: 'This account validity has expired. Contact Star Event Live.' },
            403
          );
        }
        const canonicalUid = sanitizeLoginId(fbAcct.workspaceUid || fbAcct.accessId);
        const label = fbAcct.label || fbAcct.accessId;
        const customerToken = await issueSignedToken(env, {
          role: 'customer_session',
          uid: canonicalUid,
          loginId: fbAcct.accessId,
          assignedUser: label,
        });
        const headers = new Headers({
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        headers.append(
          'Set-Cookie',
          buildSessionCookie(CUSTOMER_SESSION_COOKIE, customerToken, ttlSec, isHttps)
        );
        headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, '', 0, isHttps));
        return new Response(
          JSON.stringify({
            ok: true,
            token: customerToken,
            customerId: fbAcct.accessId,
            label,
            isOwnerAccount: false,
          }),
          { status: 200, headers }
        );
      }
    }

    return jsonResponse({ ok: false, error: 'Invalid Login ID or Password.' }, 401);
  }

  if (path === '/api/customer-auth/sync-firebase' && method === 'POST') {
    const bearer = extractBearer(request);
    if (!bearer) {
      return jsonResponse({ ok: false, error: 'Valid Firebase authentication token required.' }, 401);
    }
    const fbUser = await verifyFirebaseIdTokenWorker(env, bearer);
    if (!fbUser) {
      return jsonResponse({ ok: false, error: 'Verified Google account is required to sign in.' }, 401);
    }
    const ttlSec = Math.floor(SESSION_TTL_MS / 1000);
    const customerId = normalizeThemeUserId(`FB_${fbUser.localId.slice(0, 24)}`);
    const label = fbUser.displayName || fbUser.email || customerId;
    const isOwner = Boolean(fbUser.email && WORKER_OWNER_ADMIN_EMAILS.has(fbUser.email));

    const token = await issueSignedToken(env, {
      role: 'customer_session',
      uid: customerId,
      loginId: customerId,
      assignedUser: label,
      email: fbUser.email,
    });
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    headers.append('Set-Cookie', buildSessionCookie(CUSTOMER_SESSION_COOKIE, token, ttlSec, isHttps));

    let ownerGateToken = '';
    if (isOwner) {
      ownerGateToken = await issueSignedToken(env, {
        role: 'owner_gate',
        uid: customerId,
        loginId: customerId,
        assignedUser: label,
        email: fbUser.email,
      });
      const ownerAdminToken = await issueSignedToken(env, {
        role: 'owner_admin',
        uid: customerId,
        loginId: customerId,
        assignedUser: label,
        email: fbUser.email,
      });
      headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, ownerGateToken, ttlSec, isHttps));
      headers.append('Set-Cookie', buildSessionCookie(OWNER_ADMIN_COOKIE, ownerAdminToken, ttlSec, isHttps));
    } else {
      headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, '', 0, isHttps));
    }

    return new Response(
      JSON.stringify({
        ok: true,
        token,
        customerId,
        normalizedUserKey: normalizeWorkspaceUserKey(fbUser.email || customerId),
        email: fbUser.email,
        label,
        isOwnerAccount: isOwner,
        ownerGateToken: isOwner ? ownerGateToken : undefined,
      }),
      { status: 200, headers }
    );
  }

  if (path === '/api/customer-auth/session' && method === 'GET') {
    const cookies = parseCookies(request.headers.get('cookie'));
    const candidate = extractBearer(request) || cookies[CUSTOMER_SESSION_COOKIE] || '';
    const verified = await verifySignedToken(env, candidate, 'customer_session');
    if (!verified.valid || !verified.payload) {
      return jsonResponse({ ok: true, authenticated: false });
    }
    const gate = await verifySignedToken(env, cookies[OWNER_GATE_COOKIE] || '', 'owner_gate');
    const admin = await verifySignedToken(env, cookies[OWNER_ADMIN_COOKIE] || '', 'owner_admin');
    const customerId = verified.payload.uid || verified.payload.loginId;
    return jsonResponse({
      ok: true,
      authenticated: true,
      customerId,
      normalizedUserKey: normalizeWorkspaceUserKey(verified.payload.email || customerId),
      email: verified.payload.email,
      label: verified.payload.assignedUser || customerId,
      isOwnerAccount: gate.valid || admin.valid,
      authSource: 'cloudflare_worker',
    });
  }

  if (path === '/api/customer-auth/logout' && method === 'POST') {
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    headers.append('Set-Cookie', buildSessionCookie(CUSTOMER_SESSION_COOKIE, '', 0, isHttps));
    headers.append('Set-Cookie', buildSessionCookie(OWNER_GATE_COOKIE, '', 0, isHttps));
    headers.append('Set-Cookie', buildSessionCookie(OWNER_ADMIN_COOKIE, '', 0, isHttps));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  }

  // 4B. Persistent Tournament Unlock Codes (Firebase RTDB REST + KV cache; survives redeploys)
  if (path === '/api/admin/tournament-codes' && method === 'GET') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const map = await loadAllTournamentCodesWorker(env);
    const list = Array.from(map.values())
      .map(decorateWorkerTournamentCode)
      .sort((a, b) => Date.parse(b.created_at || '') - Date.parse(a.created_at || ''));
    return jsonResponse({ ok: true, codes: list });
  }

  if (path === '/api/admin/tournament-codes/generate' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const durationDays = Math.max(
      1,
      Math.min(365, Math.floor(Number(body?.durationDays) || 1))
    );
    const assignedCustomerId =
      typeof body?.assignedCustomerId === 'string' && body.assignedCustomerId.trim()
        ? body.assignedCustomerId.trim().toUpperCase().slice(0, 64)
        : null;
    const customerLabel =
      typeof body?.customerLabel === 'string'
        ? body.customerLabel.trim().slice(0, 120)
        : '';

    const code = generateWorkerUnlockCode();
    const nowIso = new Date().toISOString();
    const record: WorkerTournamentCodeRecord = {
      code,
      duration_days: durationDays,
      price_per_day_inr: TOURNAMENT_PRICE_PER_DAY_INR,
      total_price_inr: durationDays * TOURNAMENT_PRICE_PER_DAY_INR,
      assigned_customer_id: assignedCustomerId,
      customer_label: customerLabel,
      status: 'ACTIVE',
      created_by: 'owner_admin',
      created_at: nowIso,
      redeemed_by_customer_id: null,
      redeemed_by_name: null,
      redeemed_at: null,
      consumed_tournament_id: null,
      consumed_tournament_name: null,
      consumed_dates: null,
      consumed_at: null,
      revoked_at: null,
      updated_at: nowIso,
      expires_at: null,
      created_tournaments: [],
      tournaments_created_count: 0,
    };
    await persistTournamentCodeWorker(env, record);
    return jsonResponse({ ok: true, codeRecord: decorateWorkerTournamentCode(record) }, 201);
  }

  if (path === '/api/admin/tournament-codes/revoke' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const code = String(body?.code || '').trim().toUpperCase();
    const map = await loadAllTournamentCodesWorker(env);
    const existing = map.get(code);
    if (!existing) {
      return jsonResponse({ ok: false, error: 'Tournament Unlock Code not found.' }, 404);
    }
    const nowIso = new Date().toISOString();
    const updated: WorkerTournamentCodeRecord = {
      ...existing,
      status: 'REVOKED',
      revoked_at: nowIso,
      updated_at: nowIso,
    };
    await persistTournamentCodeWorker(env, updated);
    return jsonResponse({ ok: true, codeRecord: decorateWorkerTournamentCode(updated) });
  }

  if (path === '/api/tournaments/unlock/status' && method === 'GET') {
    const customer = await resolveWorkerCustomer(request, env);
    if (!customer) {
      return jsonResponse(
        {
          ok: false,
          authenticated: false,
          pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
          activePasses: [],
          usedPasses: [],
          error: 'Customer authentication required.',
        },
        401
      );
    }
    const map = await loadAllTournamentCodesWorker(env);
    const mine = Array.from(map.values())
      .filter(
        (r) => r.redeemed_by_customer_id?.toUpperCase() === customer.customerId
      )
      .map(decorateWorkerTournamentCode);
    const activePasses = mine.filter(
      (r) => r.status !== 'REVOKED' && !r.is_expired && (r.status === 'REDEEMED' || r.status === 'USED')
    );
    const usedPasses = mine.filter((r) => r.status === 'REVOKED' || r.is_expired);
    return jsonResponse({
      ok: true,
      authenticated: true,
      customerId: customer.customerId,
      pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
      activePasses,
      usedPasses,
    });
  }

  if (path === '/api/tournaments/unlock/redeem' && method === 'POST') {
    const customer = await resolveWorkerQuotaCustomer(request, env);
    if (!customer) {
      return jsonResponse(
        { ok: false, error: 'Please sign in again to redeem a Tournament Unlock Code.' },
        401
      );
    }
    const body = await readJsonBody(request);
    const code = String(body?.code || '')
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 40);
    if (!code) {
      return jsonResponse({ ok: false, error: 'Please enter a valid Tournament Unlock Code.' }, 400);
    }
    const map = await loadAllTournamentCodesWorker(env);
    const existing = map.get(code);
    if (!existing) {
      return jsonResponse({ ok: false, error: 'Invalid Tournament Unlock Code.' }, 404);
    }
    if (existing.status === 'REVOKED') {
      return jsonResponse({ ok: false, error: 'This code has been revoked by Admin.' }, 403);
    }
    if (
      existing.assigned_customer_id &&
      existing.assigned_customer_id.toUpperCase() !== customer.customerId
    ) {
      return jsonResponse(
        { ok: false, error: `This code is locked to ${existing.assigned_customer_id}.` },
        403
      );
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let saved: WorkerTournamentCodeRecord;
    if (existing.status === 'REDEEMED' || existing.status === 'USED') {
      if (existing.redeemed_by_customer_id?.toUpperCase() !== customer.customerId) {
        return jsonResponse(
          { ok: false, error: 'This code has already been redeemed by another account.' },
          409
        );
      }
      const decoratedExisting = decorateWorkerTournamentCode(existing);
      if (decoratedExisting.is_expired) {
        return jsonResponse({ ok: false, error: 'This Tournament Unlock Code has expired.' }, 403);
      }
      saved = existing;
    } else {
      saved = {
        ...existing,
        status: 'REDEEMED',
        redeemed_by_customer_id: customer.customerId,
        redeemed_by_name: customer.customerName,
        redeemed_at: nowIso,
        expires_at: new Date(nowMs + existing.duration_days * 86_400_000).toISOString(),
        updated_at: nowIso,
      };
      await persistTournamentCodeWorker(env, saved);
    }
    const allMine = Array.from((await loadAllTournamentCodesWorker(env)).values())
      .filter((r) => r.redeemed_by_customer_id?.toUpperCase() === customer.customerId)
      .map(decorateWorkerTournamentCode);
    return jsonResponse({
      ok: true,
      pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
      pass: decorateWorkerTournamentCode(saved),
      activePasses: allMine.filter((r) => r.status !== 'REVOKED' && !r.is_expired),
      usedPasses: allMine.filter((r) => r.status === 'REVOKED' || r.is_expired),
    });
  }

  if (path === '/api/tournaments/unlock/consume' && method === 'POST') {
    const customer = await resolveWorkerCustomer(request, env);
    if (!customer) {
      return jsonResponse(
        { ok: false, error: 'Please sign in again to create a tournament.' },
        401
      );
    }
    const body = await readJsonBody(request);
    const code = String(body?.code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
    const tournamentId = String(body?.tournamentId || '').trim().slice(0, 128);
    const tournamentName = String(body?.tournamentName || '').trim().slice(0, 160);
    const selectedDates = Array.isArray(body?.selectedDates)
      ? (body.selectedDates as string[]).slice(0, 60)
      : [];
    const map = await loadAllTournamentCodesWorker(env);
    const existing = map.get(code);
    if (!existing) {
      return jsonResponse({ ok: false, error: 'Tournament Unlock Code not found.' }, 404);
    }
    if (existing.status === 'REVOKED') {
      return jsonResponse({ ok: false, error: 'This code was revoked by Admin.' }, 403);
    }
    if (existing.redeemed_by_customer_id?.toUpperCase() !== customer.customerId) {
      return jsonResponse({ ok: false, error: 'This code belongs to another account.' }, 403);
    }
    const decorated = decorateWorkerTournamentCode(existing);
    if (decorated.is_expired) {
      return jsonResponse({ ok: false, error: 'This Tournament Unlock Pass has expired.' }, 403);
    }
    const nowIso = new Date().toISOString();
    const prevList = Array.isArray(existing.created_tournaments)
      ? existing.created_tournaments
      : [];
    const nextList = prevList.some((x) => x.id === tournamentId)
      ? prevList
      : [...prevList, { id: tournamentId, name: tournamentName, dates: selectedDates, created_at: nowIso }];
    const updated: WorkerTournamentCodeRecord = {
      ...existing,
      consumed_tournament_id: tournamentId,
      consumed_tournament_name: tournamentName,
      consumed_dates: selectedDates,
      consumed_at: nowIso,
      created_tournaments: nextList,
      tournaments_created_count: nextList.length,
      updated_at: nowIso,
    };
    await persistTournamentCodeWorker(env, updated);
    const allMine = Array.from((await loadAllTournamentCodesWorker(env)).values())
      .filter((r) => r.redeemed_by_customer_id?.toUpperCase() === customer.customerId)
      .map(decorateWorkerTournamentCode);
    return jsonResponse({
      ok: true,
      pass: decorateWorkerTournamentCode(updated),
      activePasses: allMine.filter((r) => r.status !== 'REVOKED' && !r.is_expired),
      usedPasses: allMine.filter((r) => r.status === 'REVOKED' || r.is_expired),
    });
  }

  // 4C. Tournament Hosting Quota & Direct Razorpay UPI QR / Checkout (₹99/Day, exact N-day expiry)
  if (path === '/api/tournaments/quota/status' && method === 'GET') {
    const customer = await resolveWorkerQuotaCustomer(request, env);
    if (!customer) {
      return jsonResponse(
        {
          ok: false,
          authenticated: false,
          code: 'AUTH_REQUIRED',
          error: 'Please sign in to view your tournament quota balance.',
        },
        401
      );
    }
    const ledger = await loadWorkerQuotaLedger(env, customer.customerId);
    const summary = summarizeWorkerQuota(ledger);
    const keyId = env.RAZORPAY_KEY_ID?.trim() || '';
    const keySecret = env.RAZORPAY_KEY_SECRET?.trim() || '';
    const razorpayConfigured = Boolean(keyId && keySecret);
    return jsonResponse({
      ok: true,
      authenticated: true,
      customerId: customer.customerId,
      pricePerTicketInr: TOURNAMENT_QUOTA_PRICE_INR,
      balanceTickets: summary.balanceTickets,
      totalPurchasedTickets: summary.totalPurchasedTickets,
      totalUsedTickets: summary.totalUsedTickets,
      payments: ledger.orders,
      usage: ledger.usage,
      ownerUpiId: 'crushyyphotography@oksbi',
      ownerUpiName: 'Crushyyphotography',
      razorpayConfigured,
      razorpayKeyId: razorpayConfigured ? keyId : null,
    });
  }

  if (path === '/api/tournaments/quota/create-razorpay-qr' && method === 'POST') {
    const customer = await resolveWorkerQuotaCustomer(request, env);
    if (!customer) {
      return jsonResponse(
        {
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Please sign in again to generate Razorpay QR.',
        },
        401
      );
    }
    const keyId = env.RAZORPAY_KEY_ID?.trim();
    const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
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

    const body = (await readJsonBody(request)) || {};
    const safeDays = clampWorkerQuotaDays(body.selectedDays ?? body.ticketsCount ?? 1);
    if (!safeDays) {
      return jsonResponse(
        { ok: false, error: 'Select between 1 and 30 tournament days.' },
        400
      );
    }

    const amountInr = safeDays * TOURNAMENT_QUOTA_PRICE_INR;
    const amountPaise = amountInr * 100;
    const orderId = generateWorkerQuotaOrderId('TQQR');
    const closeBy = Math.floor(Date.now() / 1000) + TOURNAMENT_QUOTA_QR_TTL_SEC;
    const cleanTourName = String(body.tournamentName || '').trim().slice(0, 80);
    const mode = body.mode === 'create' || body.mode === 'renew' ? body.mode : 'quota';
    const description = cleanTourName
      ? `${cleanTourName} - ${safeDays} ${safeDays === 1 ? 'Day' : 'Days'} Hosting`
      : `Tournament Hosting - ${safeDays} ${safeDays === 1 ? 'Day' : 'Days'}`;

    const qrPayload = JSON.stringify({
      type: 'upi_qr',
      name: 'Star Event Live',
      usage: 'single_use',
      fixed_amount: true,
      payment_amount: amountPaise,
      description: description.slice(0, 255),
      close_by: closeBy,
      notes: {
        kind: 'tournament_quota',
        order_id: orderId,
        customer_id: customer.customerId,
        selected_days: String(safeDays),
        mode,
        ...(cleanTourName ? { tournament_name: cleanTourName } : {}),
      },
    });

    try {
      const authHeader = encodeBasicAuthHeader(keyId, keySecret);
      let rzpRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: qrPayload,
      });
      if (rzpRes.status >= 500) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        rzpRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: qrPayload,
        });
      }
      const rzpData = (await rzpRes.json().catch(() => null)) as {
        id?: string;
        image_url?: string;
        short_url?: string;
        close_by?: number;
        error?: { description?: string };
      } | null;

      if (!rzpRes.ok || !rzpData?.id || !rzpData?.image_url) {
        return jsonResponse(
          {
            ok: false,
            razorpayFallbackAvailable: true,
            error:
              rzpData?.error?.description ||
              'Direct Razorpay UPI QR is temporarily unavailable. Please use Razorpay Checkout below.',
          },
          rzpRes.status >= 400 && rzpRes.status < 500 ? rzpRes.status : 502
        );
      }

      const effectiveCloseBy = Number(rzpData.close_by || closeBy);
      const nowIso = new Date().toISOString();
      const order: WorkerQuotaOrder = {
        order_id: orderId,
        customer_id: customer.customerId,
        customer_name: customer.customerName,
        customer_email: String(body.customerEmail || '').trim().slice(0, 120),
        customer_mobile: String(body.customerMobile || '').trim().slice(0, 24),
        tickets_count: safeDays,
        selectedDays: safeDays,
        unit_price_inr: TOURNAMENT_QUOTA_PRICE_INR,
        total_amount_inr: amountInr,
        currency: 'INR',
        payment_method: 'upi_qr',
        payment_status: 'PENDING',
        status: 'PENDING',
        qrOrderStatus: 'pending',
        validDays: safeDays,
        qrExpiresAt: new Date(effectiveCloseBy * 1000).toISOString(),
        expiresAt: null,
        utr: null,
        gateway_order_id: rzpData.id,
        gateway_payment_id: null,
        note: cleanTourName || null,
        created_at: nowIso,
        paid_at: null,
        updated_at: nowIso,
      };

      const ledger = await loadWorkerQuotaLedger(env, customer.customerId);
      ledger.orders = [order, ...ledger.orders.filter((o) => o.order_id !== order.order_id)];
      await saveWorkerQuotaLedger(env, customer.customerId, ledger);

      return jsonResponse(
        {
          ok: true,
          order,
          orderId,
          qrCodeId: rzpData.id,
          imageUrl: rzpData.image_url,
          shortUrl: rzpData.short_url || null,
          amountInr,
          amountPaise,
          selectedDays: safeDays,
          closeBy: effectiveCloseBy,
          expiresAtMs: effectiveCloseBy * 1000,
        },
        201
      );
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          razorpayFallbackAvailable: true,
          error:
            err instanceof Error
              ? `Razorpay QR request failed: ${err.message}`
              : 'Razorpay QR request failed.',
        },
        502
      );
    }
  }

  if (path === '/api/tournaments/quota/check-razorpay-qr' && method === 'GET') {
    const customer = await resolveWorkerQuotaCustomer(request, env);
    if (!customer) {
      return jsonResponse({ ok: false, code: 'AUTH_REQUIRED', error: 'Please sign in again.' }, 401);
    }
    const keyId = env.RAZORPAY_KEY_ID?.trim();
    const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
    if (!keyId || !keySecret) {
      return jsonResponse({ ok: false, error: 'Razorpay credentials are not configured.' }, 503);
    }
    const qrCodeId = (url.searchParams.get('qrCodeId') || '').trim();
    if (!/^qr_[A-Za-z0-9]+$/.test(qrCodeId)) {
      return jsonResponse({ ok: false, error: 'Valid qrCodeId is required.' }, 400);
    }

    const ledger = await loadWorkerQuotaLedger(env, customer.customerId);
    const alreadyPaid = ledger.orders.find(
      (o) => o.gateway_order_id === qrCodeId && o.payment_status === 'PAID'
    );
    if (alreadyPaid) {
      const summary = summarizeWorkerQuota(ledger);
      return jsonResponse({
        ok: true,
        paid: true,
        order: alreadyPaid,
        quotaUnlock: buildWorkerQuotaUnlockSummary(alreadyPaid),
        balanceTickets: summary.balanceTickets,
      });
    }

    try {
      const authHeader = encodeBasicAuthHeader(keyId, keySecret);
      const qrRes = await fetch(
        `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(qrCodeId)}`,
        { headers: { Authorization: authHeader } }
      );
      if (!qrRes.ok) {
        return jsonResponse({ ok: true, paid: false, status: 'pending' });
      }
      const qrData = (await qrRes.json().catch(() => null)) as {
        id?: string;
        status?: string;
        payments_amount_received?: number;
        payments_count_received?: number;
        notes?: Record<string, string>;
      } | null;

      if (!qrData) {
        return jsonResponse({ ok: true, paid: false, status: 'pending' });
      }

      const notes = qrData.notes || {};
      const noteKind = String(notes.kind || '');
      const noteCustomerId = sanitizeLoginId(notes.customer_id || '');
      const safeDays = clampWorkerQuotaDays(notes.selected_days || notes.days || 1);

      if (noteKind !== 'tournament_quota' || !noteCustomerId || noteCustomerId !== customer.customerId || !safeDays) {
        return jsonResponse({ ok: false, error: 'QR code does not belong to this account.' }, 403);
      }

      const expectedPaise = safeDays * TOURNAMENT_QUOTA_PRICE_INR * 100;
      const amountReceived = Number(qrData.payments_amount_received || 0);
      const countReceived = Number(qrData.payments_count_received || 0);

      if (countReceived > 0 && amountReceived >= expectedPaise) {
        let gatewayPaymentId = `qrpay_${qrCodeId}`;
        try {
          const paysRes = await fetch(
            `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(qrCodeId)}/payments`,
            { headers: { Authorization: authHeader } }
          );
          if (paysRes.ok) {
            const paysJson = (await paysRes.json().catch(() => null)) as {
              items?: Array<{ id?: string; status?: string; amount?: number }>;
            } | null;
            const match = paysJson?.items?.find(
              (item) => typeof item?.id === 'string' && item.id.startsWith('pay_')
            );
            if (match?.id) gatewayPaymentId = match.id;
          }
        } catch {
          // Fallback to deterministic qrpay_ ID if list payments call is unavailable
        }

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const expiresAt = new Date(nowMs + safeDays * TOURNAMENT_QUOTA_DAY_MS).toISOString();
        const existingIdx = ledger.orders.findIndex(
          (o) => o.gateway_order_id === qrCodeId || (notes.order_id && o.order_id === notes.order_id)
        );
        const baseOrder = existingIdx >= 0 ? ledger.orders[existingIdx] : null;
        const paidOrder: WorkerQuotaOrder = {
          order_id: baseOrder?.order_id || notes.order_id || generateWorkerQuotaOrderId('TQQR'),
          customer_id: customer.customerId,
          customer_name: baseOrder?.customer_name || customer.customerName,
          customer_email: baseOrder?.customer_email || '',
          customer_mobile: baseOrder?.customer_mobile || '',
          tickets_count: safeDays,
          selectedDays: safeDays,
          unit_price_inr: TOURNAMENT_QUOTA_PRICE_INR,
          total_amount_inr: safeDays * TOURNAMENT_QUOTA_PRICE_INR,
          currency: 'INR',
          payment_method: 'upi_qr',
          payment_status: 'PAID',
          status: 'UNLOCKED',
          qrOrderStatus: 'paid',
          validDays: safeDays,
          qrExpiresAt: baseOrder?.qrExpiresAt || null,
          expiresAt,
          utr: null,
          gateway_order_id: qrCodeId,
          gateway_payment_id: gatewayPaymentId,
          note: baseOrder?.note || notes.tournament_name || null,
          created_at: baseOrder?.created_at || nowIso,
          paid_at: nowIso,
          updated_at: nowIso,
        };

        if (existingIdx >= 0) {
          ledger.orders[existingIdx] = paidOrder;
        } else {
          ledger.orders = [paidOrder, ...ledger.orders];
        }
        await saveWorkerQuotaLedger(env, customer.customerId, ledger);
        const summary = summarizeWorkerQuota(ledger);

        return jsonResponse({
          ok: true,
          paid: true,
          order: paidOrder,
          quotaUnlock: buildWorkerQuotaUnlockSummary(paidOrder),
          balanceTickets: summary.balanceTickets,
        });
      }

      if (qrData.status === 'closed') {
        return jsonResponse({ ok: true, paid: false, status: 'closed' });
      }
      return jsonResponse({ ok: true, paid: false, status: 'pending' });
    } catch {
      return jsonResponse({ ok: true, paid: false, status: 'pending' });
    }
  }

  if (path === '/api/tournaments/quota/create-razorpay-order' && method === 'POST') {
    const customer = await resolveWorkerQuotaCustomer(request, env);
    if (!customer) {
      return jsonResponse(
        {
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Please sign in again to start Razorpay checkout.',
        },
        401
      );
    }
    const keyId = env.RAZORPAY_KEY_ID?.trim();
    const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
    if (!keyId || !keySecret) {
      return jsonResponse(
        {
          ok: false,
          error: 'Live Razorpay keys (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server.',
        },
        503
      );
    }
    if (!keyId.startsWith('rzp_live_')) {
      return jsonResponse(
        {
          ok: false,
          error: 'Razorpay is configured with a test key. Switch RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to your Razorpay Live keys (rzp_live_...).',
        },
        503
      );
    }

    const body = (await readJsonBody(request)) || {};
    const safeDays = clampWorkerQuotaDays(body.selectedDays ?? body.ticketsCount ?? 1);
    if (!safeDays) {
      return jsonResponse({ ok: false, error: 'Select between 1 and 30 days.' }, 400);
    }

    const amountInr = safeDays * TOURNAMENT_QUOTA_PRICE_INR;
    const amountPaise = amountInr * 100;
    const orderId = generateWorkerQuotaOrderId('TQRZP');
    const authHeader = encodeBasicAuthHeader(keyId, keySecret);

    const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: orderId,
        notes: {
          kind: 'tournament_quota',
          customer_id: customer.customerId,
          selected_days: String(safeDays),
          tickets_count: String(safeDays),
        },
      }),
    });

    const rzJson = (await rzRes.json().catch(() => null)) as {
      id?: string;
      error?: { description?: string };
    } | null;

    if (!rzRes.ok || !rzJson?.id) {
      return jsonResponse(
        { ok: false, error: rzJson?.error?.description || 'Could not initialize Razorpay order.' },
        502
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const order: WorkerQuotaOrder = {
      order_id: orderId,
      customer_id: customer.customerId,
      customer_name: customer.customerName,
      customer_email: String(body.customerEmail || '').trim().slice(0, 120),
      customer_mobile: String(body.customerMobile || '').trim().slice(0, 24),
      tickets_count: safeDays,
      selectedDays: safeDays,
      unit_price_inr: TOURNAMENT_QUOTA_PRICE_INR,
      total_amount_inr: amountInr,
      currency: 'INR',
      payment_method: 'razorpay',
      payment_status: 'PENDING',
      status: 'PENDING',
      qrOrderStatus: 'pending',
      validDays: safeDays,
      qrExpiresAt: new Date(nowMs + 30 * 60 * 1000).toISOString(),
      expiresAt: null,
      utr: null,
      gateway_order_id: rzJson.id,
      gateway_payment_id: null,
      note: null,
      created_at: nowIso,
      paid_at: null,
      updated_at: nowIso,
    };

    const ledger = await loadWorkerQuotaLedger(env, customer.customerId);
    ledger.orders = [order, ...ledger.orders.filter((o) => o.order_id !== order.order_id)];
    await saveWorkerQuotaLedger(env, customer.customerId, ledger);

    return jsonResponse(
      {
        ok: true,
        order,
        selectedDays: safeDays,
        razorpayKeyId: keyId,
        razorpayOrderId: rzJson.id,
        amountPaise,
      },
      201
    );
  }

  if (path === '/api/tournaments/quota/verify-razorpay' && method === 'POST') {
    const customer = await resolveWorkerQuotaCustomer(request, env);
    if (!customer) {
      return jsonResponse({ ok: false, code: 'AUTH_REQUIRED', error: 'Please sign in again.' }, 401);
    }
    const keyId = env.RAZORPAY_KEY_ID?.trim();
    const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
    if (!keyId || !keySecret) {
      return jsonResponse({ ok: false, error: 'Razorpay credentials are not configured.' }, 503);
    }

    const body = (await readJsonBody(request)) || {};
    const orderId = String(body.orderId || '').trim();
    const razorpayOrderId = String(body.razorpayOrderId || '').trim();
    const razorpayPaymentId = String(body.razorpayPaymentId || '').trim();
    const razorpaySignature = String(body.razorpaySignature || '').trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return jsonResponse({ ok: false, error: 'Razorpay payment verification fields are required.' }, 400);
    }

    const sigValid = await verifyRazorpayOrderSignatureEdge(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      keySecret
    );
    if (!sigValid) {
      return jsonResponse({ ok: false, error: 'Invalid Razorpay payment signature.' }, 400);
    }

    const ledger = await loadWorkerQuotaLedger(env, customer.customerId);
    const duplicate = ledger.orders.find(
      (o) => o.payment_status === 'PAID' && o.gateway_payment_id === razorpayPaymentId
    );
    if (duplicate) {
      const summary = summarizeWorkerQuota(ledger);
      return jsonResponse({
        ok: true,
        order: duplicate,
        quotaUnlock: buildWorkerQuotaUnlockSummary(duplicate),
        balanceTickets: summary.balanceTickets,
      });
    }

    // Fetch authoritative order details from Razorpay to verify paid amount and days
    const authHeader = encodeBasicAuthHeader(keyId, keySecret);
    let authoritativeDays = clampWorkerQuotaDays(body.selectedDays ?? 1) || 1;
    try {
      const rzOrderRes = await fetch(
        `https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}`,
        { headers: { Authorization: authHeader } }
      );
      if (rzOrderRes.ok) {
        const rzOrder = (await rzOrderRes.json().catch(() => null)) as {
          amount?: number;
          amount_paid?: number;
          notes?: Record<string, string>;
        } | null;
        if (rzOrder) {
          const noteCustomer = sanitizeLoginId(rzOrder.notes?.customer_id || '');
          if (noteCustomer && noteCustomer !== customer.customerId) {
            return jsonResponse({ ok: false, error: 'Order belongs to another account.' }, 403);
          }
          const noteDays = clampWorkerQuotaDays(rzOrder.notes?.selected_days || rzOrder.notes?.tickets_count);
          if (noteDays) authoritativeDays = noteDays;
          const expectedPaise = authoritativeDays * TOURNAMENT_QUOTA_PRICE_INR * 100;
          if (Number(rzOrder.amount || 0) < expectedPaise) {
            return jsonResponse({ ok: false, error: 'Order amount mismatch.' }, 400);
          }
        }
      }
    } catch {
      // Proceed only using existing stored order amount if available
    }

    const existingIdx = ledger.orders.findIndex(
      (o) => o.order_id === orderId || o.gateway_order_id === razorpayOrderId
    );
    const existing = existingIdx >= 0 ? ledger.orders[existingIdx] : null;
    if (existing && existing.gateway_order_id && existing.gateway_order_id !== razorpayOrderId) {
      return jsonResponse({ ok: false, error: 'Razorpay order ID mismatch.' }, 400);
    }

    const validDays = existing?.validDays || authoritativeDays;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + validDays * TOURNAMENT_QUOTA_DAY_MS).toISOString();
    const paidOrder: WorkerQuotaOrder = {
      order_id: existing?.order_id || orderId || generateWorkerQuotaOrderId('TQRZP'),
      customer_id: customer.customerId,
      customer_name: existing?.customer_name || customer.customerName,
      customer_email: existing?.customer_email || '',
      customer_mobile: existing?.customer_mobile || '',
      tickets_count: validDays,
      selectedDays: validDays,
      unit_price_inr: TOURNAMENT_QUOTA_PRICE_INR,
      total_amount_inr: validDays * TOURNAMENT_QUOTA_PRICE_INR,
      currency: 'INR',
      payment_method: 'razorpay',
      payment_status: 'PAID',
      status: 'UNLOCKED',
      qrOrderStatus: 'paid',
      validDays,
      qrExpiresAt: existing?.qrExpiresAt || null,
      expiresAt,
      utr: null,
      gateway_order_id: razorpayOrderId,
      gateway_payment_id: razorpayPaymentId,
      note: existing?.note || null,
      created_at: existing?.created_at || nowIso,
      paid_at: nowIso,
      updated_at: nowIso,
    };

    if (existingIdx >= 0) {
      ledger.orders[existingIdx] = paidOrder;
    } else {
      ledger.orders = [paidOrder, ...ledger.orders];
    }
    await saveWorkerQuotaLedger(env, customer.customerId, ledger);
    const summary = summarizeWorkerQuota(ledger);

    return jsonResponse({
      ok: true,
      order: paidOrder,
      quotaUnlock: buildWorkerQuotaUnlockSummary(paidOrder),
      balanceTickets: summary.balanceTickets,
    });
  }

  if (path === '/api/tournaments/quota/consume' && method === 'POST') {
    const customer = await resolveWorkerQuotaCustomer(request, env);
    if (!customer) {
      return jsonResponse({ ok: false, code: 'AUTH_REQUIRED', error: 'Please sign in again.' }, 401);
    }
    const body = (await readJsonBody(request)) || {};
    const tournamentId = String(body.tournamentId || '').trim().slice(0, 128);
    const tournamentName = String(body.tournamentName || 'Tournament').trim().slice(0, 160);
    const dates = Array.isArray(body.dates) ? (body.dates as string[]).slice(0, 60) : [];
    const ledger = await loadWorkerQuotaLedger(env, customer.customerId);
    const existingUsage = ledger.usage.find((u) => u.tournament_id === tournamentId);
    if (existingUsage) {
      const summary = summarizeWorkerQuota(ledger);
      return jsonResponse({
        ok: true,
        usageEntry: existingUsage,
        balanceTickets: summary.balanceTickets,
      });
    }
    const before = summarizeWorkerQuota(ledger);
    const needed = Math.max(1, dates.length || 1);
    if (before.balanceTickets < needed) {
      return jsonResponse(
        {
          ok: false,
          error: 'Insufficient tournament days balance. Please pay ₹99/day to continue.',
          balanceTickets: before.balanceTickets,
        },
        402
      );
    }
    const usageEntry: WorkerQuotaUsage = {
      id: `tqu_${Date.now()}_${randomHex(3).toUpperCase()}`,
      customer_id: customer.customerId,
      tournament_id: tournamentId,
      tournament_name: tournamentName,
      dates,
      tickets_used: needed,
      created_at: new Date().toISOString(),
    };
    ledger.usage = [usageEntry, ...ledger.usage];
    await saveWorkerQuotaLedger(env, customer.customerId, ledger);
    const after = summarizeWorkerQuota(ledger);
    return jsonResponse({
      ok: true,
      usageEntry,
      balanceTickets: after.balanceTickets,
    });
  }

  // 4E. Owner Admin Payment Ledger, Approvals & Audited Manual Grants
  if (path === '/api/admin/payments/worldcup' && method === 'GET') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const statusFilter = String(url.searchParams.get('status') || 'ALL').toUpperCase();
    const adminState = await loadWorkerAdminPaymentsState(env);
    const payments =
      statusFilter === 'ALL'
        ? adminState.payments
        : adminState.payments.filter((p) => p.payment_status === statusFilter);
    return jsonResponse({
      ok: true,
      razorpayConfigured: Boolean(env.RAZORPAY_KEY_ID?.trim() && env.RAZORPAY_KEY_SECRET?.trim()),
      ownerUpiId: env.OWNER_UPI_ID?.trim() || DEFAULT_OWNER_UPI_ID,
      ownerUpiPayeeName: env.OWNER_UPI_PAYEE_NAME?.trim() || DEFAULT_OWNER_UPI_PAYEE_NAME,
      fixedAmountInr: WORLDCUP_FIXED_AMOUNT_INR,
      products: WORKER_PAID_THEME_PRODUCTS,
      payments,
      unlocks: adminState.unlocks,
      auditLogs: adminState.auditLogs,
    });
  }

  if (path === '/api/admin/payments/upi-qr/approve' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId) {
      return jsonResponse({ ok: false, error: 'Valid orderId is required.' }, 400);
    }
    const adminState = await loadWorkerAdminPaymentsState(env);
    const paymentIdx = adminState.payments.findIndex((p) => p.order_id === orderId);
    if (paymentIdx < 0) {
      return jsonResponse({ ok: false, error: 'UPI QR payment order not found.' }, 404);
    }
    const nowIso = new Date().toISOString();
    const target = adminState.payments[paymentIdx];
    const updatedPayment: WorkerAdminPaymentRow = {
      ...target,
      payment_status: 'PAID',
      unlock_status: 'UNLOCKED',
      verified_at: nowIso,
    };
    const product = resolveWorkerPaidThemeProduct(target.product_code || 'worldcup') || WORKER_PAID_THEME_PRODUCTS.worldcup;
    const unlockRec: WorkerAdminUnlockRow = {
      customer_id: target.customer_id,
      product_code: product.productCode,
      unlock_status: 'UNLOCKED',
      grant_source: 'admin_manual',
      order_id: target.order_id,
      cf_payment_id: target.cf_payment_id,
      unlocked_at: nowIso,
      expires_at: null,
      granted_by: 'owner_admin',
      grant_reason:
        typeof body?.note === 'string' && body.note.trim()
          ? body.note.trim().slice(0, 200)
          : `Approved UPI QR order ${orderId}`,
      updated_at: nowIso,
    };
    const auditLog: WorkerAdminAuditLogRow = {
      id: `aud_${Date.now()}_${randomHex(3).toUpperCase()}`,
      actor: 'owner_admin',
      action: 'MANUAL_GRANT',
      customer_id: target.customer_id,
      reason: unlockRec.grant_reason || `Approved UPI QR order ${orderId}`,
      ip_address: getWorkerClientIp(request),
      created_at: nowIso,
      metadata: { order_id: orderId, product_code: product.productCode },
    };
    adminState.payments[paymentIdx] = updatedPayment;
    adminState.unlocks = [
      unlockRec,
      ...adminState.unlocks.filter(
        (u) => !(u.customer_id === unlockRec.customer_id && (u.product_code || 'worldcup_scoreboard') === product.productCode)
      ),
    ];
    adminState.auditLogs = [auditLog, ...adminState.auditLogs];
    await Promise.all([
      saveWorkerAdminPaymentsState(env, adminState),
      product.themeId === 'lightning-pro'
        ? writeWorkerThemeUnlockOverride(env, target.customer_id, product.themeId, {
            themeId: product.themeId,
            unlockedAt: Date.now(),
            expiresAt: Date.now() + 3650 * DAY_MS,
            days: 3650,
            amountInr: target.expected_amount || product.amountInr,
            qrCodeId: orderId,
            paymentId: target.cf_payment_id || undefined,
            source: 'admin_grant',
          })
        : Promise.resolve(),
    ]);
    return jsonResponse({ ok: true, payment: updatedPayment, unlock: unlockRec, auditLog });
  }

  if (path === '/api/admin/payments/upi-qr/reject' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId) {
      return jsonResponse({ ok: false, error: 'Valid orderId is required.' }, 400);
    }
    const adminState = await loadWorkerAdminPaymentsState(env);
    const paymentIdx = adminState.payments.findIndex((p) => p.order_id === orderId);
    if (paymentIdx < 0) {
      return jsonResponse({ ok: false, error: 'UPI QR payment order not found.' }, 404);
    }
    const nowIso = new Date().toISOString();
    const target = adminState.payments[paymentIdx];
    const updatedPayment: WorkerAdminPaymentRow = {
      ...target,
      payment_status: 'FAILED',
      unlock_status: 'LOCKED',
    };
    const auditLog: WorkerAdminAuditLogRow = {
      id: `aud_${Date.now()}_${randomHex(3).toUpperCase()}`,
      actor: 'owner_admin',
      action: 'MANUAL_REVOKE',
      customer_id: target.customer_id,
      reason:
        typeof body?.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 200)
          : `Rejected UPI QR order ${orderId}`,
      ip_address: getWorkerClientIp(request),
      created_at: nowIso,
      metadata: { order_id: orderId },
    };
    adminState.payments[paymentIdx] = updatedPayment;
    adminState.auditLogs = [auditLog, ...adminState.auditLogs];
    await saveWorkerAdminPaymentsState(env, adminState);
    return jsonResponse({ ok: true, payment: updatedPayment, auditLog });
  }

  if (path === '/api/admin/payments/worldcup/manual-grant' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const customerId = normalizeThemeUserId(body?.customerId);
    const product = resolveWorkerPaidThemeProduct(body?.themeId ?? body?.productCode ?? 'worldcup');
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 240) : '';
    const durationDaysRaw = Number(body?.durationDays);
    const durationDays =
      Number.isFinite(durationDaysRaw) && durationDaysRaw > 0
        ? Math.min(365, Math.floor(durationDaysRaw))
        : null;
    if (!product) {
      return jsonResponse({ ok: false, error: 'Invalid scoreboard theme product.' }, 400);
    }
    if (customerId.length < 3) {
      return jsonResponse({ ok: false, error: 'Valid Customer ID / Access ID is required.' }, 400);
    }
    if (reason.length < 5) {
      return jsonResponse(
        { ok: false, error: 'An audit reason (at least 5 characters) is mandatory for manual access grants.' },
        400
      );
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtMs = durationDays ? nowMs + durationDays * DAY_MS : nowMs + 3650 * DAY_MS;
    const expiresAtIso = durationDays ? new Date(expiresAtMs).toISOString() : null;
    const unlockRec: WorkerAdminUnlockRow = {
      customer_id: customerId,
      product_code: product.productCode,
      unlock_status: 'UNLOCKED',
      grant_source: 'admin_manual',
      order_id: null,
      cf_payment_id: null,
      unlocked_at: nowIso,
      expires_at: expiresAtIso,
      granted_by: 'owner_admin',
      grant_reason: reason,
      updated_at: nowIso,
    };
    const auditLog: WorkerAdminAuditLogRow = {
      id: `aud_${nowMs}_${randomHex(3).toUpperCase()}`,
      actor: 'owner_admin',
      action: 'MANUAL_GRANT',
      customer_id: customerId,
      reason,
      ip_address: getWorkerClientIp(request),
      created_at: nowIso,
      metadata: {
        theme_id: product.themeId,
        product_code: product.productCode,
        product_name: product.productName,
        expires_at: expiresAtIso,
      },
    };
    const adminState = await loadWorkerAdminPaymentsState(env);
    adminState.unlocks = [
      unlockRec,
      ...adminState.unlocks.filter(
        (u) => !(u.customer_id === customerId && (u.product_code || 'worldcup_scoreboard') === product.productCode)
      ),
    ];
    adminState.auditLogs = [auditLog, ...adminState.auditLogs];
    await Promise.all([
      saveWorkerAdminPaymentsState(env, adminState),
      product.themeId === 'lightning-pro'
        ? writeWorkerThemeUnlockOverride(env, customerId, product.themeId, {
            themeId: product.themeId,
            unlockedAt: nowMs,
            expiresAt: expiresAtMs,
            days: durationDays || 3650,
            amountInr: 0,
            source: 'admin_grant',
          })
        : Promise.resolve(),
    ]);
    return jsonResponse({ ok: true, unlock: unlockRec, auditLog }, 201);
  }

  if (path === '/api/admin/payments/worldcup/revoke' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const customerId = normalizeThemeUserId(body?.customerId);
    const product = resolveWorkerPaidThemeProduct(body?.themeId ?? body?.productCode ?? 'worldcup');
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 240) : '';
    if (!product) {
      return jsonResponse({ ok: false, error: 'Invalid scoreboard theme product.' }, 400);
    }
    if (customerId.length < 3) {
      return jsonResponse({ ok: false, error: 'Valid Customer ID is required.' }, 400);
    }
    if (reason.length < 5) {
      return jsonResponse(
        { ok: false, error: 'An audit reason (at least 5 characters) is required.' },
        400
      );
    }
    const nowIso = new Date().toISOString();
    const adminState = await loadWorkerAdminPaymentsState(env);
    const existing = adminState.unlocks.find(
      (u) => u.customer_id === customerId && (u.product_code || 'worldcup_scoreboard') === product.productCode
    );
    const revokedRec: WorkerAdminUnlockRow = {
      customer_id: customerId,
      product_code: product.productCode,
      unlock_status: 'LOCKED',
      grant_source: existing?.grant_source || 'admin_manual',
      order_id: existing?.order_id || null,
      cf_payment_id: existing?.cf_payment_id || null,
      unlocked_at: existing?.unlocked_at || nowIso,
      expires_at: nowIso,
      granted_by: 'owner_admin',
      grant_reason: reason,
      updated_at: nowIso,
    };
    const auditLog: WorkerAdminAuditLogRow = {
      id: `aud_${Date.now()}_${randomHex(3).toUpperCase()}`,
      actor: 'owner_admin',
      action: 'MANUAL_REVOKE',
      customer_id: customerId,
      reason,
      ip_address: getWorkerClientIp(request),
      created_at: nowIso,
      metadata: {
        theme_id: product.themeId,
        product_code: product.productCode,
        product_name: product.productName,
      },
    };
    adminState.unlocks = [
      revokedRec,
      ...adminState.unlocks.filter(
        (u) => !(u.customer_id === customerId && (u.product_code || 'worldcup_scoreboard') === product.productCode)
      ),
    ];
    adminState.auditLogs = [auditLog, ...adminState.auditLogs];
    await Promise.all([
      saveWorkerAdminPaymentsState(env, adminState),
      product.themeId === 'lightning-pro'
        ? writeWorkerThemeUnlockOverride(env, customerId, product.themeId, null)
        : Promise.resolve(),
    ]);
    return jsonResponse({ ok: true, unlock: revokedRec, auditLog });
  }

  if (path === '/api/admin/payments/tournaments' && method === 'GET') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const orders = (await listAllWorkerTournamentOrders(env)).map(({ _ledgerKey: _ignored, ...o }) => o);
    return jsonResponse({
      ok: true,
      pricePerTicketInr: TOURNAMENT_QUOTA_PRICE_INR,
      orders,
    });
  }

  if (path === '/api/admin/payments/tournaments/approve' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId) {
      return jsonResponse({ ok: false, error: 'Valid orderId is required.' }, 400);
    }
    const allOrders = await listAllWorkerTournamentOrders(env);
    const found = allOrders.find((o) => o.order_id === orderId);
    if (!found) {
      return jsonResponse({ ok: false, error: 'Tournament payment order not found.' }, 404);
    }
    const ledger = await loadWorkerQuotaLedger(env, found._ledgerKey);
    const idx = ledger.orders.findIndex((o) => o.order_id === orderId);
    if (idx < 0) {
      return jsonResponse({ ok: false, error: 'Tournament payment order not found in ledger.' }, 404);
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const validDays = Math.max(1, Number(ledger.orders[idx].validDays || ledger.orders[idx].tickets_count || 1));
    const updatedOrder: WorkerQuotaOrder = {
      ...ledger.orders[idx],
      payment_status: 'PAID',
      status: 'UNLOCKED',
      qrOrderStatus: 'paid',
      paid_at: nowIso,
      expiresAt: new Date(nowMs + validDays * TOURNAMENT_QUOTA_DAY_MS).toISOString(),
      updated_at: nowIso,
    };
    ledger.orders[idx] = updatedOrder;
    await saveWorkerQuotaLedger(env, found._ledgerKey, ledger);
    const summary = summarizeWorkerQuota(ledger);
    const adminState = await loadWorkerAdminPaymentsState(env);
    adminState.auditLogs = [
      {
        id: `aud_${nowMs}_${randomHex(3).toUpperCase()}`,
        actor: 'owner_admin',
        action: 'MANUAL_GRANT',
        customer_id: updatedOrder.customer_id,
        reason: `Approved tournament payment ${orderId} (+${validDays} day${validDays > 1 ? 's' : ''})`,
        ip_address: getWorkerClientIp(request),
        created_at: nowIso,
      },
      ...adminState.auditLogs,
    ];
    await saveWorkerAdminPaymentsState(env, adminState);
    return jsonResponse({
      ok: true,
      order: updatedOrder,
      balanceTickets: summary.balanceTickets,
    });
  }

  if (path === '/api/admin/payments/tournaments/reject' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 200) : '';
    if (!orderId) {
      return jsonResponse({ ok: false, error: 'Valid orderId is required.' }, 400);
    }
    const allOrders = await listAllWorkerTournamentOrders(env);
    const found = allOrders.find((o) => o.order_id === orderId);
    if (!found) {
      return jsonResponse({ ok: false, error: 'Tournament payment order not found.' }, 404);
    }
    const ledger = await loadWorkerQuotaLedger(env, found._ledgerKey);
    const idx = ledger.orders.findIndex((o) => o.order_id === orderId);
    if (idx < 0) {
      return jsonResponse({ ok: false, error: 'Tournament payment order not found in ledger.' }, 404);
    }
    const nowIso = new Date().toISOString();
    const updatedOrder: WorkerQuotaOrder = {
      ...ledger.orders[idx],
      payment_status: 'FAILED',
      status: 'FAILED',
      qrOrderStatus: 'failed',
      note: reason || ledger.orders[idx].note,
      updated_at: nowIso,
    };
    ledger.orders[idx] = updatedOrder;
    await saveWorkerQuotaLedger(env, found._ledgerKey, ledger);
    const adminState = await loadWorkerAdminPaymentsState(env);
    adminState.auditLogs = [
      {
        id: `aud_${Date.now()}_${randomHex(3).toUpperCase()}`,
        actor: 'owner_admin',
        action: 'MANUAL_REVOKE',
        customer_id: updatedOrder.customer_id,
        reason: reason || `Rejected tournament payment ${orderId}`,
        ip_address: getWorkerClientIp(request),
        created_at: nowIso,
      },
      ...adminState.auditLogs,
    ];
    await saveWorkerAdminPaymentsState(env, adminState);
    return jsonResponse({ ok: true, order: updatedOrder });
  }

  if (path === '/api/admin/payments/tournaments/grant' && method === 'POST') {
    if (!(await isOwnerAdminRequest(request, env))) {
      return jsonResponse({ ok: false, error: 'Owner admin authentication required.' }, 401);
    }
    const body = await readJsonBody(request);
    const customerId = normalizeThemeUserId(body?.customerId);
    const ticketsCount = clampWorkerQuotaDays(body?.ticketsCount);
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 200) : 'Admin manual grant';
    if (customerId.length < 3 || !ticketsCount) {
      return jsonResponse({ ok: false, error: 'Valid customerId and ticketsCount (1-30) are required.' }, 400);
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const order: WorkerQuotaOrder = {
      order_id: generateWorkerQuotaOrderId('TQRZP'),
      customer_id: customerId,
      customer_name: customerId,
      customer_email: '',
      customer_mobile: '',
      tickets_count: ticketsCount,
      selectedDays: ticketsCount,
      unit_price_inr: TOURNAMENT_QUOTA_PRICE_INR,
      total_amount_inr: ticketsCount * TOURNAMENT_QUOTA_PRICE_INR,
      currency: 'INR',
      payment_method: 'razorpay',
      payment_status: 'PAID',
      status: 'UNLOCKED',
      qrOrderStatus: 'paid',
      validDays: ticketsCount,
      qrExpiresAt: null,
      expiresAt: new Date(nowMs + ticketsCount * TOURNAMENT_QUOTA_DAY_MS).toISOString(),
      utr: null,
      gateway_order_id: null,
      gateway_payment_id: 'ADMIN_GRANT',
      note: reason,
      created_at: nowIso,
      paid_at: nowIso,
      updated_at: nowIso,
    };
    const ledger = await loadWorkerQuotaLedger(env, customerId);
    ledger.orders = [order, ...ledger.orders];
    await saveWorkerQuotaLedger(env, customerId, ledger);
    const summary = summarizeWorkerQuota(ledger);
    return jsonResponse(
      { ok: true, order, balanceTickets: summary.balanceTickets },
      201
    );
  }

  // 5. Real-Time Live Scoreboard Sync Hub (`/api/live-sync/:roomId`)
  if (path.startsWith('/api/live-sync/')) {
    const subPath = path.slice('/api/live-sync/'.length);
    const slashIdx = subPath.indexOf('/');
    const rawRoom = decodeURIComponent(slashIdx >= 0 ? subPath.slice(0, slashIdx) : subPath);
    const tail = slashIdx >= 0 ? subPath.slice(slashIdx) : '';

    if (!isValidSyncRoomParam(rawRoom)) {
      return jsonResponse({ ok: false, error: 'Invalid room ID.' }, 400);
    }
    const roomKey = normalizeSyncRoomKey(rawRoom);
    const matchFilter = url.searchParams.get('match')?.trim().slice(0, 128) || undefined;

    if (tail === '/latest' && method === 'GET') {
      const room = await loadLiveSyncRoom(env, roomKey, {
        allowSupabaseFallback: true,
        checkSupabaseNewer: true,
      });
      const snap = room
        ? (matchFilter && room.byMatchId[matchFilter]) || room.latestSnapshot
        : null;
      return jsonResponse({
        ok: true,
        roomId: roomKey,
        serverTime: Date.now(),
        snapshot: snap || null,
      });
    }

    if (tail === '/stream' && method === 'GET') {
      const encoder = new TextEncoder();
      const abortSignal = request.signal;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const pushEvent = (name: string, data: unknown) => {
            try {
              controller.enqueue(encoder.encode(formatSseFrame(name, data)));
              return true;
            } catch {
              return false;
            }
          };

          try {
            controller.enqueue(encoder.encode('retry: 900\n\n'));
          } catch {
            return;
          }

          pushEvent('connected', { roomId: roomKey, serverTime: Date.now() });

          let lastFrameSig = '';
          const initialRoom = await loadLiveSyncRoom(env, roomKey, {
            allowSupabaseFallback: true,
            checkSupabaseNewer: true,
          });
          const initialSnap = initialRoom
            ? (matchFilter && initialRoom.byMatchId[matchFilter]) || initialRoom.latestSnapshot
            : null;
          if (initialSnap) {
            lastFrameSig = `${initialRoom?.seq ?? 0}:${initialRoom?.revision ?? 0}:${initialRoom?.updatedAt ?? 0}:${String(initialSnap.actionId || '')}`;
            pushEvent('snapshot', initialSnap);
          }

          // Stream live KV/memory + cross-PoP updates for up to 24s before clean EventSource auto-reconnect
          const startedAt = Date.now();
          let lastPingAt = Date.now();
          let tick = 0;
          while (!abortSignal.aborted && Date.now() - startedAt < 24_000) {
            await sleepAbortable(350, abortSignal);
            if (abortSignal.aborted) break;
            tick += 1;

            const latestRoom = await loadLiveSyncRoom(env, roomKey, {
              allowSupabaseFallback: true,
              checkSupabaseNewer: tick % 3 === 0,
            });
            const latestSnap = latestRoom
              ? (matchFilter && latestRoom.byMatchId[matchFilter]) || latestRoom.latestSnapshot
              : null;
            if (latestSnap) {
              const sig = `${latestRoom?.seq ?? 0}:${latestRoom?.revision ?? 0}:${latestRoom?.updatedAt ?? 0}:${String(latestSnap.actionId || '')}`;
              if (sig !== lastFrameSig) {
                lastFrameSig = sig;
                if (!pushEvent('snapshot', latestSnap)) break;
                lastPingAt = Date.now();
              }
            }

            if (Date.now() - lastPingAt >= 6_000) {
              if (!pushEvent('ping', { roomId: roomKey, ts: Date.now() })) break;
              lastPingAt = Date.now();
            }
          }

          try {
            controller.close();
          } catch {
            // ignore
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    if (tail === '' && method === 'POST') {
      if (!(await hasValidSyncWriteAccess(request, env, roomKey))) {
        return jsonResponse({ ok: false, error: 'Unauthorized live sync write.' }, 403);
      }

      const body = await readJsonBody(request);
      if (!body) {
        return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);
      }

      if (body.kind === 'score_delta' && body.delta && typeof body.delta === 'object') {
        const delta = body.delta as Record<string, unknown>;
        const matchId = typeof delta.matchId === 'string' ? delta.matchId.trim().slice(0, 128) : '';
        const actionId =
          typeof delta.actionId === 'string' && delta.actionId.trim()
            ? delta.actionId.trim().slice(0, 80)
            : `dlt_${Date.now()}`;
        const deviceId =
          typeof delta.deviceId === 'string' && delta.deviceId.trim()
            ? delta.deviceId.trim().slice(0, 80)
            : '';
        const incomingSeq = Math.max(1, Math.floor(Number(delta.seq) || Number(delta.revision) || 1));
        const incomingRev = Math.max(1, Math.floor(Number(delta.revision) || incomingSeq));
        const incomingUpdatedAt = Math.max(0, Math.floor(Number(delta.updatedAt) || 0));

        let room = await loadLiveSyncRoom(env, roomKey, { allowSupabaseFallback: true });
        if (room && room.recentActionIds.includes(actionId)) {
          return jsonResponse({
            ok: true,
            deduplicated: true,
            roomId: roomKey,
            seq: room.seq,
            revision: room.revision,
            updatedAt: room.updatedAt,
            subscribers: 0,
          });
        }

        if (room) {
          const lastDeviceSeq = deviceId ? room.deviceSeqs[deviceId] ?? 0 : 0;
          const isOlderFromSameDevice = Boolean(deviceId) && incomingSeq < lastDeviceSeq;
          const isStrictlyOlderOtherDevice =
            incomingUpdatedAt > 0 &&
            room.updatedAt > incomingUpdatedAt + 4_000 &&
            incomingRev <= room.revision &&
            incomingSeq <= room.seq;
          if (isOlderFromSameDevice || isStrictlyOlderOtherDevice) {
            return jsonResponse({
              ok: true,
              deduplicated: true,
              stale: true,
              roomId: roomKey,
              seq: room.seq,
              revision: room.revision,
              updatedAt: room.updatedAt,
              subscribers: 0,
            });
          }
        }

        const nowTs = Date.now();
        const committedSeq = room ? Math.max(incomingSeq, room.seq + 1) : incomingSeq;
        const committedRev = room ? Math.max(incomingRev, room.revision) : incomingRev;
        const committedUpdatedAt = Math.max(nowTs, incomingUpdatedAt);

        if (!room) {
          const synthesized = buildMinimalSnapshotFromDeltaWorker(
            roomKey,
            delta,
            committedSeq,
            committedRev,
            actionId,
            deviceId,
            matchId,
            committedUpdatedAt
          );
          room = {
            roomId: roomKey,
            latestSnapshot: synthesized,
            byMatchId: matchId ? { [matchId]: synthesized } : {},
            seq: committedSeq,
            revision: committedRev,
            deviceRevisions: deviceId ? { [deviceId]: incomingRev } : {},
            deviceSeqs: deviceId ? { [deviceId]: incomingSeq } : {},
            recentActionIds: [actionId],
            updatedAt: committedUpdatedAt,
          };
        } else {
          room.seq = committedSeq;
          room.revision = committedRev;
          room.updatedAt = committedUpdatedAt;
          if (deviceId) {
            room.deviceSeqs[deviceId] = Math.max(room.deviceSeqs[deviceId] ?? 0, incomingSeq);
            room.deviceRevisions[deviceId] = Math.max(room.deviceRevisions[deviceId] ?? 0, incomingRev);
          }
          room.recentActionIds.push(actionId);
          if (room.recentActionIds.length > 60) {
            room.recentActionIds.splice(0, room.recentActionIds.length - 60);
          }
          const mergedLatest =
            mergeDeltaIntoCachedSnapWorker(
              room.latestSnapshot,
              { ...delta, updatedAt: committedUpdatedAt },
              committedSeq,
              committedRev,
              actionId,
              deviceId,
              matchId
            ) ||
            buildMinimalSnapshotFromDeltaWorker(
              roomKey,
              delta,
              committedSeq,
              committedRev,
              actionId,
              deviceId,
              matchId,
              committedUpdatedAt
            );
          room.latestSnapshot = mergedLatest;
          if (matchId) {
            const mergedMatch =
              mergeDeltaIntoCachedSnapWorker(
                room.byMatchId[matchId],
                { ...delta, updatedAt: committedUpdatedAt },
                committedSeq,
                committedRev,
                actionId,
                deviceId,
                matchId
              ) || mergedLatest;
            room.byMatchId[matchId] = mergedMatch;
          }
        }

        await saveLiveSyncRoom(env, roomKey, room);
        ctx.waitUntil(upsertSupabaseLiveSnapshotForWorker(env, roomKey, room.latestSnapshot));

        return jsonResponse({
          ok: true,
          deduplicated: false,
          roomId: roomKey,
          seq: committedSeq,
          revision: committedRev,
          updatedAt: committedUpdatedAt,
          subscribers: 0,
          serverTime: Date.now(),
        });
      }

      const snapshot = body.snapshot as Record<string, unknown> | undefined;
      if (!snapshot || typeof snapshot !== 'object') {
        return jsonResponse({ ok: false, error: 'Snapshot payload required.' }, 400);
      }

      const actionId =
        typeof snapshot.actionId === 'string' && snapshot.actionId.trim()
          ? snapshot.actionId.trim().slice(0, 80)
          : `act_${Date.now()}`;
      const deviceId =
        typeof snapshot.deviceId === 'string' && snapshot.deviceId.trim()
          ? snapshot.deviceId.trim().slice(0, 80)
          : '';
      const incomingRev = Math.max(1, Math.floor(Number(snapshot.revision) || 1));
      const incomingSeq = Math.max(1, Math.floor(Number(snapshot.seq) || incomingRev));
      const activeMatchId =
        typeof snapshot.activeMatchId === 'string' ? snapshot.activeMatchId.trim().slice(0, 128) : '';
      const forceReset = Boolean(body.forceReset);

      let room = await loadLiveSyncRoom(env, roomKey);
      if (room && room.recentActionIds.includes(actionId)) {
        return jsonResponse({
          ok: true,
          deduplicated: true,
          roomId: roomKey,
          seq: room.seq,
          revision: room.revision,
          updatedAt: room.updatedAt,
          subscribers: 0,
        });
      }

      const incomingLiveUpdatedAt = Math.max(0, Math.floor(Number(snapshot.updatedAt) || 0));
      if (room && !forceReset) {
        const lastDeviceRev = deviceId ? room.deviceRevisions[deviceId] ?? 0 : 0;
        const lastDeviceSeq = deviceId ? room.deviceSeqs[deviceId] ?? 0 : 0;
        const isOlderFromSameDevice =
          Boolean(deviceId) && (incomingRev < lastDeviceRev || incomingSeq < lastDeviceSeq);
        const isStrictlyOlderTimestamp =
          incomingLiveUpdatedAt > 0 &&
          room.updatedAt > incomingLiveUpdatedAt + 4_000 &&
          incomingRev <= room.revision &&
          incomingSeq <= room.seq;
        if (isOlderFromSameDevice || isStrictlyOlderTimestamp) {
          return jsonResponse({
            ok: true,
            deduplicated: true,
            stale: true,
            roomId: roomKey,
            seq: room.seq,
            revision: room.revision,
            updatedAt: room.updatedAt,
            subscribers: 0,
          });
        }
      }

      const committedRevision = forceReset
        ? incomingRev
        : room
          ? incomingRev > room.revision
            ? incomingRev
            : room.revision + 1
          : incomingRev;
      const committedSeq = forceReset
        ? incomingSeq
        : room
          ? Math.max(incomingSeq, room.seq + 1)
          : incomingSeq;
      const nowTs = Date.now();

      const committedSnapshot: Record<string, unknown> = {
        ...snapshot,
        roomId: roomKey,
        seq: committedSeq,
        revision: committedRevision,
        actionId,
        forceReset,
        updatedAt: Math.max(nowTs, incomingLiveUpdatedAt),
      };

      if (!room) {
        room = {
          roomId: roomKey,
          latestSnapshot: committedSnapshot,
          byMatchId: activeMatchId ? { [activeMatchId]: committedSnapshot } : {},
          seq: committedSeq,
          revision: committedRevision,
          deviceRevisions: deviceId ? { [deviceId]: incomingRev } : {},
          deviceSeqs: deviceId ? { [deviceId]: incomingSeq } : {},
          recentActionIds: [actionId],
          updatedAt: Number(committedSnapshot.updatedAt) || nowTs,
        };
      } else {
        room.latestSnapshot = committedSnapshot;
        if (activeMatchId) {
          room.byMatchId[activeMatchId] = committedSnapshot;
        }
        room.seq = committedSeq;
        room.revision = committedRevision;
        room.updatedAt = Number(committedSnapshot.updatedAt) || nowTs;
        if (deviceId) {
          const prevDevRev = forceReset ? 0 : room.deviceRevisions[deviceId] ?? 0;
          const prevDevSeq = forceReset ? 0 : room.deviceSeqs[deviceId] ?? 0;
          room.deviceRevisions[deviceId] = Math.max(prevDevRev, incomingRev);
          room.deviceSeqs[deviceId] = Math.max(prevDevSeq, incomingSeq);
        }
        room.recentActionIds.push(actionId);
        if (room.recentActionIds.length > 60) {
          room.recentActionIds.splice(0, room.recentActionIds.length - 60);
        }
      }

      await saveLiveSyncRoom(env, roomKey, room);
      ctx.waitUntil(upsertSupabaseLiveSnapshotForWorker(env, roomKey, committedSnapshot));

      return jsonResponse({
        ok: true,
        deduplicated: false,
        roomId: roomKey,
        seq: committedSeq,
        revision: committedRevision,
        updatedAt: committedSnapshot.updatedAt,
        subscribers: 0,
        serverTime: Date.now(),
      });
    }
  }

  // 6. Workspace Cloud Sync (`/api/workspace-sync/:roomId`)
  if (path.startsWith('/api/workspace-sync/')) {
    const subPath = path.slice('/api/workspace-sync/'.length);
    const slashIdx = subPath.indexOf('/');
    const rawRoom = decodeURIComponent(slashIdx >= 0 ? subPath.slice(0, slashIdx) : subPath);
    const tail = slashIdx >= 0 ? subPath.slice(slashIdx) : '';

    if (!isValidWorkspaceKeyParam(rawRoom)) {
      return jsonResponse({ ok: false, error: 'Invalid room ID.' }, 400);
    }
    const roomKey = normalizeWorkspaceUserKey(rawRoom);

    if (tail === '' && method === 'GET') {
      const current = await loadWorkspaceRoom(env, roomKey);
      if (!current) {
        return jsonResponse({
          ok: true,
          exists: false,
          roomId: roomKey,
          revision: 0,
          updatedAt: 0,
          workspace: null,
          serverTime: Date.now(),
        });
      }
      return jsonResponse({
        ok: true,
        exists: true,
        roomId: current.roomId,
        revision: current.revision,
        updatedAt: current.updatedAt,
        deviceId: current.lastModifiedByDevice,
        workspace: current.workspace,
        serverTime: Date.now(),
      });
    }

    if (tail === '/stream' && method === 'GET') {
      const encoder = new TextEncoder();
      const abortSignal = request.signal;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const pushEvent = (name: string, data: unknown) => {
            try {
              controller.enqueue(encoder.encode(formatSseFrame(name, data)));
              return true;
            } catch {
              return false;
            }
          };

          try {
            controller.enqueue(encoder.encode('retry: 1500\n\n'));
          } catch {
            return;
          }

          pushEvent('connected', { roomId: roomKey, serverTime: Date.now() });
          let lastSig = '';
          const initial = await loadWorkspaceRoom(env, roomKey);
          if (initial) {
            lastSig = `${initial.revision}:${initial.updatedAt}:${initial.lastModifiedByDevice}`;
            pushEvent('workspace_snapshot', {
              roomId: initial.roomId,
              revision: initial.revision,
              updatedAt: initial.updatedAt,
              deviceId: initial.lastModifiedByDevice,
              workspace: initial.workspace,
            });
          }

          const startedAt = Date.now();
          let lastPingAt = Date.now();
          while (!abortSignal.aborted && Date.now() - startedAt < 24_000) {
            await sleepAbortable(2_500, abortSignal);
            if (abortSignal.aborted) break;

            const current = await loadWorkspaceRoom(env, roomKey);
            if (current) {
              const sig = `${current.revision}:${current.updatedAt}:${current.lastModifiedByDevice}`;
              if (sig !== lastSig) {
                lastSig = sig;
                if (
                  !pushEvent('workspace_snapshot', {
                    roomId: current.roomId,
                    revision: current.revision,
                    updatedAt: current.updatedAt,
                    deviceId: current.lastModifiedByDevice,
                    workspace: current.workspace,
                  })
                ) {
                  break;
                }
                lastPingAt = Date.now();
              }
            }

            if (Date.now() - lastPingAt >= 10_000) {
              if (!pushEvent('ping', { roomId: roomKey, ts: Date.now() })) break;
              lastPingAt = Date.now();
            }
          }

          try {
            controller.close();
          } catch {
            // ignore
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    if (tail === '' && method === 'POST') {
      if (!(await hasValidSyncWriteAccess(request, env, roomKey))) {
        return jsonResponse({ ok: false, error: 'Unauthorized workspace sync write.' }, 403);
      }

      const body = await readJsonBody(request);
      const incoming = body?.workspace as Record<string, unknown> | undefined;
      if (!incoming || typeof incoming !== 'object') {
        return jsonResponse({ ok: false, error: 'Workspace payload required.' }, 400);
      }

      const existing = await loadWorkspaceRoom(env, roomKey);
      const actionId =
        typeof body?.actionId === 'string' && body.actionId.trim()
          ? body.actionId.trim().slice(0, 80)
          : `ws_${Date.now()}`;
      const deviceId =
        typeof body?.deviceId === 'string' && body.deviceId.trim()
          ? body.deviceId.trim().slice(0, 80)
          : 'web_client';
      const allowEmptyOrDelete = Boolean(body?.allowDestructiveReset || body?.explicitDeletion);

      if (existing && existing.recentActionIds.includes(actionId)) {
        return jsonResponse({
          ok: true,
          deduplicated: true,
          roomId: roomKey,
          revision: existing.revision,
          updatedAt: existing.updatedAt,
          subscribers: 0,
          serverTime: Date.now(),
        });
      }

      if (
        existing &&
        !allowEmptyOrDelete &&
        countWorkspaceEntitiesWorker(existing.workspace) > 0 &&
        countWorkspaceEntitiesWorker(incoming) === 0
      ) {
        return jsonResponse({
          ok: true,
          preservedExisting: true,
          roomId: roomKey,
          revision: existing.revision,
          updatedAt: existing.updatedAt,
          workspace: existing.workspace,
          subscribers: 0,
          serverTime: Date.now(),
        });
      }

      const incomingRev = Math.max(1, Math.floor(Number(incoming.revision) || 1));
      const incomingUpdatedAt = Math.max(0, Math.floor(Number(incoming.updatedAt) || 0));
      const nowTs = Date.now();
      const maxAllowedClientTs = nowTs + 5 * 60 * 1000;
      const safeIncomingTs =
        incomingUpdatedAt > maxAllowedClientTs ? nowTs : incomingUpdatedAt;
      const committedRevision = existing
        ? incomingRev > existing.revision
          ? incomingRev
          : existing.revision + 1
        : incomingRev;
      const committedUpdatedAt = Math.max(nowTs, safeIncomingTs);

      const committedWorkspace: Record<string, unknown> = {
        ...incoming,
        uid: roomKey,
        revision: committedRevision,
        updatedAt: committedUpdatedAt,
        lastModifiedByDevice: deviceId,
      };

      const nextRecord: WorkerWorkspaceRecord = {
        roomId: roomKey,
        revision: committedRevision,
        updatedAt: committedUpdatedAt,
        lastModifiedByDevice: deviceId,
        recentActionIds: [
          ...(existing?.recentActionIds.slice(-40) || []),
          actionId,
        ],
        deviceRevisions: {
          ...(existing?.deviceRevisions || {}),
          [deviceId]: Math.max(existing?.deviceRevisions?.[deviceId] ?? 0, incomingRev),
        },
        workspace: committedWorkspace,
      };

      await saveWorkspaceRoom(env, roomKey, nextRecord);

      return jsonResponse({
        ok: true,
        deduplicated: false,
        roomId: roomKey,
        revision: committedRevision,
        updatedAt: committedUpdatedAt,
        subscribers: 0,
        serverTime: Date.now(),
      });
    }
  }

  if (path === '/api/health/firebase' && method === 'GET') {
    const health = await checkFirebaseRtdbHealthEdge(env);
    return jsonResponse(
      {
        ...health,
        workerKvConfigured: Boolean(env.THEME_UNLOCKS_KV),
        checkedAt: Date.now(),
      },
      health.ok ? 200 : 503
    );
  }

  return null;
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContextLike
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        const apiResponse = await handleApiRequest(request, env, ctx);
        if (apiResponse) {
          return apiResponse;
        }
        return jsonResponse({ ok: false, error: 'API endpoint not found.' }, 404);
      } catch (err) {
        return jsonResponse(
          {
            ok: false,
            error:
              err instanceof Error
                ? err.message
                : 'Unexpected server error while processing API request.',
          },
          500
        );
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Static assets binding is not configured.', { status: 500 });
  },
};
