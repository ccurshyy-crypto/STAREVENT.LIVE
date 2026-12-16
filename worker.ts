import { onRequestPost as handleCreateThemeQr } from './functions/api/create-theme-qr';
import { onRequestPost as handleRazorpayQrWebhook } from './functions/api/razorpay-qr-webhook';
import { onRequestGet as handleThemeUnlocksGet } from './functions/api/theme-unlocks';
import {
  type CloudflarePagesContext,
  type CloudflareThemeEnv,
  jsonResponse,
} from './functions/_lib/themeUnlocksEdge';

interface AssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

interface WorkerEnv extends CloudflareThemeEnv {
  ASSETS?: AssetsBinding;
  ADMIN_SESSION_SECRET?: string;
  OWNER_ADMIN_ACCESS_ID?: string;
  OWNER_ADMIN_PASSWORD?: string;
  OWNER_ADMIN_CLIENT?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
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

interface SignedTokenPayload {
  role: 'owner_admin' | 'owner_gate' | 'customer_session';
  loginId: string;
  uid?: string;
  assignedUser?: string;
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
const WORKER_DEFAULT_SUPABASE_URL = 'https://snhvvmabdzrcunssbqfn.supabase.co';
const WORKER_DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_SyrDtT05ElI0DYMlzQBbnA_tGZFbvkf';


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

function getWorkerSupabaseConfig(env: WorkerEnv): { url: string; key: string } {
  const url = (env.SUPABASE_URL?.trim() || WORKER_DEFAULT_SUPABASE_URL)
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
  const key = env.SUPABASE_ANON_KEY?.trim() || WORKER_DEFAULT_SUPABASE_ANON_KEY;
  return { url, key };
}

async function fetchSupabaseLiveSnapshotForWorker(
  env: WorkerEnv,
  roomKey: string,
  knownUpdatedAtMs = 0
): Promise<Record<string, unknown> | null> {
  const { url, key } = getWorkerSupabaseConfig(env);
  try {
    // Cheap timestamp check first when polling an already-loaded SSE stream
    if (knownUpdatedAtMs > 0) {
      const headRes = await fetch(
        `${url}/rest/v1/live_scoreboards?match_id=eq.${encodeURIComponent(roomKey)}&select=updated_at&limit=1`,
        {
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
          },
          signal: AbortSignal.timeout(1800),
        }
      );
      if (!headRes.ok) return null;
      const rows = (await headRes.json().catch(() => null)) as Array<{ updated_at?: string }> | null;
      const rowUpdatedStr = rows?.[0]?.updated_at;
      const rowUpdatedMs = rowUpdatedStr ? Date.parse(rowUpdatedStr) : 0;
      if (!rowUpdatedMs || rowUpdatedMs <= knownUpdatedAtMs) {
        return null;
      }
    }

    const res = await fetch(
      `${url}/rest/v1/live_scoreboards?match_id=eq.${encodeURIComponent(roomKey)}&select=data,updated_at&limit=1`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
        },
        signal: AbortSignal.timeout(2200),
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json().catch(() => null)) as Array<{
      data?: Record<string, unknown>;
      updated_at?: string;
    }> | null;
    const row = rows?.[0];
    if (!row?.data || typeof row.data !== 'object') return null;
    const rowTs = row.updated_at ? Date.parse(row.updated_at) || 0 : 0;
    const snapTs = Number(row.data.updatedAt) || 0;
    return {
      ...row.data,
      roomId: roomKey,
      updatedAt: Math.max(snapTs, rowTs) || Date.now(),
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
  const { url, key } = getWorkerSupabaseConfig(env);
  const ts = Number(snapshot.updatedAt) || Date.now();
  try {
    await fetch(`${url}/rest/v1/live_scoreboards?on_conflict=match_id`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        match_id: roomKey,
        sport: 'cricket',
        data: snapshot,
        updated_at: new Date(ts).toISOString(),
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Non-fatal background cross-PoP bridge write
  }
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

async function loadWorkspaceRoom(env: WorkerEnv, roomKey: string): Promise<WorkerWorkspaceRecord | null> {
  const mem = memoryWorkspaceRooms.get(roomKey) ?? null;
  const shared = await readSharedJsonRecord<WorkerWorkspaceRecord>(
    env,
    `${WORKSPACE_SYNC_KV_PREFIX}${roomKey}`,
    `workspace-sync/${roomKey}`
  );
  if (!shared) return mem;
  if (
    !mem ||
    (shared.updatedAt || 0) >= (mem.updatedAt || 0) ||
    (shared.revision || 0) >= (mem.revision || 0)
  ) {
    memoryWorkspaceRooms.set(roomKey, shared);
    return shared;
  }
  return mem;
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

  // 1. Dynamic UPI QR & Razorpay Webhook Theme Unlock endpoints
  if (path === '/api/create-theme-qr' && method === 'POST') {
    return handleCreateThemeQr(pagesContext);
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

    return jsonResponse({ ok: false, error: 'Invalid Login ID or Password.' }, 401);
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
      normalizedUserKey: customerId.toLowerCase(),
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
      const committedRevision = existing
        ? incomingRev > existing.revision
          ? incomingRev
          : existing.revision + 1
        : incomingRev;
      const committedUpdatedAt = Math.max(nowTs, incomingUpdatedAt);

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
      const apiResponse = await handleApiRequest(request, env, ctx);
      if (apiResponse) {
        return apiResponse;
      }
      return jsonResponse({ ok: false, error: 'API endpoint not found.' }, 404);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Static assets binding is not configured.', { status: 500 });
  },
};
