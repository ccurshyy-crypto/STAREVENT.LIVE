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
