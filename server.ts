import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  AUCTION_UNLOCK_LIFETIME_DAYS,
  AUCTION_UNLOCK_THEME_ID,
  checkRazorpayQrCreditedEdge,
  CUSTOM_THEME_LIFETIME_DAYS,
  DAY_MS as THEME_QR_DAY_MS,
  encodeBasicAuthHeader as encodeThemeRzpBasicAuth,
  getCustomThemeFixedPriceInrEdge,
  getExpectedUnlockPricing,
  getGoogleAccessTokenEdge,
  getUserThemeUnlocksEdge,
  isValidScoreboardThemeId,
  normalizeThemeUserId,
  parseAllowedUnlockDays,
  parseServiceAccountFromEnv,
  saveUserThemeUnlockEdge,
  VALID_SCOREBOARD_THEMES,
  type CloudflareThemeEnv,
  type ThemeUnlocksMap,
} from './functions/_lib/themeUnlocksEdge.ts';
import {
  adminApproveUpiQrPayment,
  adminRejectUpiQrPayment,
  buildOwnerUpiPaymentIntent,
  createCashfreeProductionOrder,
  generateUniqueCashfreeOrderId,
  generateUniqueUpiQrOrderId,
  getCashfreeProductionConfig,
  getCustomerThemeEntitlements,
  getUnlockRecord,
  isCashfreeConfigured,
  isUnlockRecordActive,
  listAdminAuditLogs,
  listAllPaymentRecords,
  listAllUnlockRecords,
  OWNER_UPI_ID,
  OWNER_UPI_PAYEE_NAME,
  OWNER_UPI_STATIC_QR_IMAGE,
  PAID_THEME_PRODUCTS,
  persistPaymentRecord,
  persistUnlockRecord,
  processVerifiedCashfreeWebhook,
  recordAdminAuditLog,
  resolvePaidThemeProduct,
  resolvePaidThemeProductByCode,
  sanitizeCustomerId,
  sanitizeOrderId,
  submitUpiQrUtrProof,
  verifyCashfreeWebhookSignature,
  verifyOrderDirectlyWithCashfree,
  WORLDCUP_FIXED_AMOUNT_INR,
  WORLDCUP_FIXED_CURRENCY,
  WORLDCUP_PRODUCT_NAME,
  type PaidThemeId,
  type WorldCupPaymentRecord,
  type WorldCupUnlockRecord,
} from './server/cashfreePayments.ts';
import {
  consumeTournamentUnlockPass,
  generateTournamentUnlockCode,
  getCustomerTournamentPasses,
  listAllTournamentCodes,
  redeemTournamentUnlockCode,
  revokeTournamentUnlockCode,
  TOURNAMENT_PRICE_PER_DAY_INR,
} from './server/tournamentUnlockCodes.ts';
import {
  adminApproveTournamentPayment,
  adminGrantTournamentTickets,
  adminRejectTournamentPayment,
  checkTournamentRazorpayQr,
  computeCustomerTournamentQuotaAsync,
  consumeCustomerTournamentTicket,
  createTournamentRazorpayOrder,
  createTournamentRazorpayQr,
  createTournamentUpiQrOrder,
  decodeSignedQuotaLedgerCookie,
  encodeSignedQuotaLedgerCookie,
  getRazorpayConfig,
  getRazorpayConfigError,
  listAllTournamentPaymentOrdersAsync,
  submitTournamentUpiProof,
  TOURNAMENT_TICKET_PRICE_INR,
  verifyTournamentRazorpayPayment,
} from './server/tournamentPayments.ts';
import {
  createRental as createAuctionRentalRecord,
  deleteAuctionRoom,
  deleteRental as deleteAuctionRentalRecord,
  findRentalByAuctionId,
  getAuctionRoom,
  getRentalDashboardStats,
  isRentalExpiredServer,
  listAuctionRooms,
  listPackages as listAuctionRentalPackages,
  listRentals as listAuctionRentalRecords,
  listRentalsForCustomer,
  saveAuctionRoom,
  updateRental as updateAuctionRentalRecord,
  upsertPackage as upsertAuctionRentalPackage,
} from './server/auctionRentalStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Derive stable server-only HMAC signing key so customer/admin sessions survive restarts & serverless cold starts
function resolveSessionSigningSecret(): string {
  const explicit = process.env.ADMIN_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const seed =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.RAZORPAY_KEY_SECRET?.trim() ||
    process.env.ADMIN_PASSCODE?.trim() ||
    process.env.CASHFREE_SECRET_KEY?.trim() ||
    '';
  if (seed) {
    return crypto
      .createHmac('sha256', seed)
      .update('star-event-live:session-signing-v1')
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

const SESSION_SIGNING_SECRET = resolveSessionSigningSecret();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface FirebaseAppletMeta {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
}

let cachedFirebaseAppletMeta: FirebaseAppletMeta | null | undefined;
function getFirebaseAppletMeta(): FirebaseAppletMeta | null {
  if (cachedFirebaseAppletMeta !== undefined) return cachedFirebaseAppletMeta;
  try {
    const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        apiKey?: unknown;
        projectId?: unknown;
        firestoreDatabaseId?: unknown;
      };
      const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
      const projectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
      const firestoreDatabaseId =
        typeof parsed.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId.trim()
          ? parsed.firestoreDatabaseId.trim()
          : '(default)';
      if (apiKey && projectId) {
        cachedFirebaseAppletMeta = { apiKey, projectId, firestoreDatabaseId };
        return cachedFirebaseAppletMeta;
      }
    }
  } catch {
    // Non-fatal if firebase-applet-config.json is unavailable in runtime bundle
  }
  const envKey = (process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();
  const envProject = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const envDb = (process.env.FIRESTORE_DATABASE_ID || '(default)').trim();
  cachedFirebaseAppletMeta = envKey && envProject
    ? { apiKey: envKey, projectId: envProject, firestoreDatabaseId: envDb }
    : null;
  return cachedFirebaseAppletMeta;
}

function getFirebasePublicWebApiKey(): string | null {
  return getFirebaseAppletMeta()?.apiKey || null;
}

const BOOTSTRAPPED_OWNER_ADMIN_EMAILS = new Set<string>([
  'crushyyphotography@gmail.com',
  'ccurshyy@gmail.com',
]);

interface FirestoreAccessAccountDoc {
  accessId: string;
  label: string;
  isActive: boolean;
  passwordSalt: string;
  passwordHash: string;
  workspaceUid?: string;
  permissions?: string[];
  expiresAtMs?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

const ALLOWED_SERVER_ACCESS_PERMISSIONS = new Set<string>([
  'scoreboard',
  'overlay_control',
  'scoring',
  'match_setup',
  'tournament_manage',
]);

function sanitizeAccessPermissions(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0) return ['scoreboard', 'overlay_control'];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && ALLOWED_SERVER_ACCESS_PERMISSIONS.has(item) && !out.includes(item)) {
      out.push(item);
      if (out.length >= 8) break;
    }
  }
  return out.length > 0 ? out : ['scoreboard', 'overlay_control'];
}

function hashPasswordPbkdf2Sha256(password: string): { salt: string; hashHex: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
  return { salt, hashHex };
}

function parseFirestoreAccessAccountFields(
  fields: Record<string, {
    stringValue?: string;
    booleanValue?: boolean;
    timestampValue?: string;
    integerValue?: string;
    arrayValue?: { values?: Array<{ stringValue?: string }> };
    nullValue?: null;
  }> | undefined,
  fallbackId = ''
): FirestoreAccessAccountDoc | null {
  if (!fields) return null;
  const rawAccessId =
    typeof fields.accessId?.stringValue === 'string' ? fields.accessId.stringValue.trim() : fallbackId;
  const accessId = rawAccessId.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  const label = typeof fields.label?.stringValue === 'string' ? fields.label.stringValue.trim() : '';
  const isActive = fields.isActive?.booleanValue === true;
  const passwordSalt =
    typeof fields.passwordSalt?.stringValue === 'string' ? fields.passwordSalt.stringValue.trim() : '';
  const passwordHash =
    typeof fields.passwordHash?.stringValue === 'string' ? fields.passwordHash.stringValue.trim() : '';
  if (!accessId || !passwordSalt || !passwordHash) return null;

  const rawWs =
    typeof fields.workspaceUid?.stringValue === 'string'
      ? fields.workspaceUid.stringValue.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32)
      : '';
  const workspaceUid = rawWs.length >= 3 ? rawWs : accessId;

  const permValues = Array.isArray(fields.permissions?.arrayValue?.values)
    ? fields.permissions.arrayValue.values
        .map((v) => v?.stringValue)
        .filter((v): v is string => typeof v === 'string')
    : null;
  const permissions = sanitizeAccessPermissions(permValues);

  let expiresAtMs: number | null = null;
  if (typeof fields.expiresAt?.timestampValue === 'string') {
    const ms = Date.parse(fields.expiresAt.timestampValue);
    if (Number.isFinite(ms)) expiresAtMs = ms;
  } else if (typeof fields.expiresAt?.integerValue === 'string') {
    const ms = Number(fields.expiresAt.integerValue);
    if (Number.isFinite(ms)) expiresAtMs = ms;
  }

  const createdAt =
    typeof fields.createdAt?.timestampValue === 'string' ? fields.createdAt.timestampValue : undefined;
  const updatedAt =
    typeof fields.updatedAt?.timestampValue === 'string' ? fields.updatedAt.timestampValue : undefined;

  return {
    accessId,
    label,
    isActive,
    passwordSalt,
    passwordHash,
    workspaceUid,
    permissions,
    expiresAtMs,
    createdAt,
    updatedAt,
  };
}

function getServerFirestoreAccessEnv(): CloudflareThemeEnv {
  const meta = getFirebaseAppletMeta();
  return {
    FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim(),
    FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL?.trim(),
    FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
    FIREBASE_PROJECT_ID: (process.env.FIREBASE_PROJECT_ID || meta?.projectId || '').trim(),
    FIREBASE_DATABASE_ID: (process.env.FIREBASE_DATABASE_ID || meta?.firestoreDatabaseId || '(default)').trim(),
    FIREBASE_DATABASE_URL: process.env.FIREBASE_DATABASE_URL?.trim(),
    FIREBASE_DATABASE_AUTH_SECRET: process.env.FIREBASE_DATABASE_AUTH_SECRET?.trim(),
  };
}

async function getServerFirestoreAdminAccess(): Promise<{
  projectId: string;
  databaseId: string;
  accessToken: string;
} | null> {
  const meta = getFirebaseAppletMeta();
  const env = getServerFirestoreAccessEnv();
  const sa = parseServiceAccountFromEnv(env);
  if (!sa) return null;
  const projectId = (env.FIREBASE_PROJECT_ID || sa.project_id || meta?.projectId || '').trim();
  const databaseId = (env.FIREBASE_DATABASE_ID || meta?.firestoreDatabaseId || '(default)').trim();
  if (!projectId) return null;
  const accessToken = await getGoogleAccessTokenEdge(sa);
  if (!accessToken) return null;
  return { projectId, databaseId, accessToken };
}

function serializeFirestoreAccessAccountToOverlayDTO(doc: FirestoreAccessAccountDoc) {
  const nowIso = new Date().toISOString();
  return {
    loginId: doc.accessId,
    assignedUser: doc.label || 'Authorized Operator',
    uid: doc.workspaceUid || doc.accessId,
    isActive: doc.isActive,
    permissions: sanitizeAccessPermissions(doc.permissions),
    expiresAtMs: typeof doc.expiresAtMs === 'number' ? doc.expiresAtMs : null,
    createdAt: doc.createdAt || nowIso,
    updatedAt: doc.updatedAt || doc.createdAt || nowIso,
  };
}

async function listFirestoreAccessAccountsServer(): Promise<{
  configured: boolean;
  accounts: FirestoreAccessAccountDoc[];
  error?: string;
}> {
  const admin = await getServerFirestoreAdminAccess();
  if (!admin) return { configured: false, accounts: [] };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    admin.projectId
  )}/databases/${encodeURIComponent(admin.databaseId)}/documents/accessAccounts?pageSize=200`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return {
        configured: true,
        accounts: [],
        error: `Firestore list failed (${resp.status})${txt ? `: ${txt.slice(0, 120)}` : ''}`,
      };
    }
    const json = (await resp.json().catch(() => null)) as {
      documents?: Array<{ name?: string; fields?: Record<string, unknown> }>;
    } | null;
    const list: FirestoreAccessAccountDoc[] = [];
    for (const d of json?.documents || []) {
      const docId = typeof d.name === 'string' ? d.name.split('/').pop() || '' : '';
      const parsed = parseFirestoreAccessAccountFields(
        d.fields as Parameters<typeof parseFirestoreAccessAccountFields>[0],
        docId
      );
      if (parsed) list.push(parsed);
    }
    list.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
    return { configured: true, accounts: list };
  } catch (err) {
    return {
      configured: true,
      accounts: [],
      error: err instanceof Error ? err.message : 'Failed to load accounts from Firestore.',
    };
  }
}

async function getFirestoreAccessAccountAdmin(
  admin: { projectId: string; databaseId: string; accessToken: string },
  cleanId: string
): Promise<FirestoreAccessAccountDoc | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    admin.projectId
  )}/databases/${encodeURIComponent(admin.databaseId)}/documents/accessAccounts/${encodeURIComponent(cleanId)}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${admin.accessToken}` },
  });
  if (!resp.ok) return null;
  const json = (await resp.json().catch(() => null)) as { fields?: Record<string, unknown> } | null;
  return parseFirestoreAccessAccountFields(
    json?.fields as Parameters<typeof parseFirestoreAccessAccountFields>[0],
    cleanId
  );
}

async function writeFirestoreAccessAccountAdmin(
  admin: { projectId: string; databaseId: string; accessToken: string },
  doc: FirestoreAccessAccountDoc,
  createdByUid: string
): Promise<{ ok: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  const createdAtIso = doc.createdAt || nowIso;
  const updatedAtIso = nowIso;
  const fields: Record<string, unknown> = {
    accessId: { stringValue: doc.accessId },
    label: { stringValue: (doc.label || 'Authorized Operator').slice(0, 80) },
    isActive: { booleanValue: doc.isActive },
    passwordSalt: { stringValue: doc.passwordSalt },
    passwordHash: { stringValue: doc.passwordHash },
    createdByUid: { stringValue: createdByUid },
    workspaceUid: { stringValue: doc.workspaceUid || doc.accessId },
    permissions: {
      arrayValue: {
        values: sanitizeAccessPermissions(doc.permissions).map((p) => ({ stringValue: p })),
      },
    },
    expiresAt:
      typeof doc.expiresAtMs === 'number' && Number.isFinite(doc.expiresAtMs)
        ? { timestampValue: new Date(doc.expiresAtMs).toISOString() }
        : { nullValue: null },
    createdAt: { timestampValue: createdAtIso },
    updatedAt: { timestampValue: updatedAtIso },
  };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    admin.projectId
  )}/databases/${encodeURIComponent(admin.databaseId)}/documents/accessAccounts/${encodeURIComponent(doc.accessId)}`;
  try {
    const resp = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${admin.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return { ok: false, error: `Firestore save failed (${resp.status})${txt ? `: ${txt.slice(0, 120)}` : ''}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Firestore write error.' };
  }
}

async function deleteFirestoreAccessAccountAdmin(
  admin: { projectId: string; databaseId: string; accessToken: string },
  cleanId: string
): Promise<{ ok: boolean; error?: string }> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    admin.projectId
  )}/databases/${encodeURIComponent(admin.databaseId)}/documents/accessAccounts/${encodeURIComponent(cleanId)}`;
  try {
    const resp = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.accessToken}` },
    });
    if (!resp.ok && resp.status !== 404) {
      return { ok: false, error: `Firestore delete failed (${resp.status}).` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Firestore delete error.' };
  }
}

// Server-side PBKDF2-SHA256 hashed access accounts (never plaintext passwords).
const STATIC_ACCESS_ACCOUNTS: Readonly<Record<string, FirestoreAccessAccountDoc>> = {
  BROTHERSPORT221: {
    accessId: 'BROTHERSPORT221',
    label: 'Brother Sport',
    isActive: true,
    passwordSalt: '6b60dd9b66c81faae0e1a52d3425211b',
    passwordHash: 'e5afd82d90e3adf93699e15111d560add7e9b066783baa95ea97f805397e5702',
  },
};

function verifyPbkdf2Sha256Password(
  password: string,
  saltHex: string,
  expectedHashHex: string
): boolean {
  if (!password || !saltHex || !expectedHashHex) return false;
  if (!/^[a-f0-9]{16,64}$/i.test(saltHex) || !/^[a-f0-9]{64,128}$/i.test(expectedHashHex)) {
    return false;
  }
  try {
    const derived = crypto.pbkdf2Sync(password, saltHex, 100000, 32, 'sha256');
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

async function fetchFirestoreAccessAccount(
  rawAccessId: string
): Promise<FirestoreAccessAccountDoc | null> {
  const meta = getFirebaseAppletMeta();
  if (!meta) return null;
  const cleanId = rawAccessId
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
  if (cleanId.length < 3) return null;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      meta.projectId
    )}/databases/${encodeURIComponent(
      meta.firestoreDatabaseId
    )}/documents/accessAccounts/${encodeURIComponent(cleanId)}?key=${encodeURIComponent(
      meta.apiKey
    )}`;
    const resp = await fetch(url, { method: 'GET' });
    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => null)) as {
      fields?: Record<string, unknown>;
    } | null;
    return parseFirestoreAccessAccountFields(
      json?.fields as Parameters<typeof parseFirestoreAccessAccountFields>[0],
      cleanId
    );
  } catch {
    return null;
  }
}

// Locked single Owner Admin cryptographic digests (salted scrypt — never plaintext in code).
// Server-side process.env overrides (OWNER_ADMIN_CLIENT, OWNER_ADMIN_ACCESS_ID, OWNER_ADMIN_PASSWORD/ADMIN_PASSCODE)
// take precedence if configured in Settings -> Secrets.
const LOCKED_OWNER_TUPLE_HASH = {
  salt: '2688b9f723649ff5688341f15adb79b0',
  hashHex:
    '49edcf1b63f466b5bf2ac2047829d00223a37bd353f3868243b54e72daf62c0d94ebf97489eb4f531033d98ce886bb46badad5ecd1ccd702f57d43e328033783',
} as const;

const LOCKED_OWNER_PAIR_HASH = {
  salt: 'deace431bfbc5eea2411a7ef72c9aa0b',
  hashHex:
    'c92314dc0b2ac05c8be8b930cb5fc00e6939aaea23504d13970b345dee3a4df2a76ed854ab2f96482fd401431ef85f3cebf2480ae3d76dbff52e3157ac5da783',
} as const;

const PUBLIC_HOME_REDIRECT_URL = 'https://starevent.live/';

const revokedTokenIds = new Set<string>();

// Server-side hashed Scoreboard Overlay Control accounts (NEVER plaintext passwords)
interface OverlayAccountRecord {
  loginId: string;
  assignedUser: string;
  uid: string;
  salt: string;
  hashHex: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const OVERLAY_ACCOUNTS_STORE_PATH = path.join('/tmp', 'starevent-overlay-accounts.json');
const overlayAccounts = new Map<string, OverlayAccountRecord>();
let overlayAccountsDiskLoaded = false;

function ensureOverlayAccountsLoaded(): void {
  if (overlayAccountsDiskLoaded) return;
  overlayAccountsDiskLoaded = true;
  try {
    if (!fs.existsSync(OVERLAY_ACCOUNTS_STORE_PATH)) return;
    const raw = fs.readFileSync(OVERLAY_ACCOUNTS_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as OverlayAccountRecord).loginId === 'string' &&
        typeof (item as OverlayAccountRecord).salt === 'string' &&
        typeof (item as OverlayAccountRecord).hashHex === 'string'
      ) {
        const rec = item as OverlayAccountRecord;
        overlayAccounts.set(rec.loginId.toUpperCase(), rec);
      }
    }
  } catch {
    // Non-fatal if /tmp store is unavailable
  }
}

function persistOverlayAccountsToDisk(): void {
  try {
    const list = Array.from(overlayAccounts.values());
    fs.writeFileSync(OVERLAY_ACCOUNTS_STORE_PATH, JSON.stringify(list), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Non-fatal on read-only filesystems
  }
}

// Self-service registered user accounts (Mobile Number or Gmail ID)
// Stored ONLY with non-PII SHA-256 lookupKey and per-user salted scrypt password hash (NEVER plaintext).
interface RegisteredUserRecord {
  lookupKey: string;
  accessId: string;
  displayName: string;
  loginType: 'mobile' | 'gmail';
  salt: string;
  hashHex: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const REGISTERED_USERS_STORE_PATH = path.join('/tmp', 'starevent-registered-users.json');
const REGISTERED_VAULT_COOKIE = 'sel_reg_vault';
const REGISTERED_VAULT_TTL_SEC = 365 * 24 * 60 * 60; // 1 year
const registeredUsersByLookup = new Map<string, RegisteredUserRecord>();
const registeredUsersByAccessId = new Map<string, RegisteredUserRecord>();
let registeredUsersDiskLoaded = false;

function normalizeMobileSignupIdentifier(raw: string): string | null {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return null;
}

function normalizeGmailSignupIdentifier(raw: string): string | null {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower.length < 6 || lower.length > 254) return null;
  if (!/^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(lower)) return null;
  return lower;
}

function computeRegisteredUserLookupKey(
  loginType: 'mobile' | 'gmail',
  normalizedIdentifier: string
): string {
  const prefix = loginType === 'mobile' ? 'mob:' : 'eml:';
  const digest = crypto
    .createHash('sha256')
    .update(`stareventlive:registered-user:v1:${prefix}${normalizedIdentifier}`, 'utf8')
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
  return `USR_${digest}`;
}

function indexRegisteredUser(record: RegisteredUserRecord): void {
  registeredUsersByLookup.set(record.lookupKey, record);
  registeredUsersByAccessId.set(record.accessId.toUpperCase(), record);
}

function ensureRegisteredUsersLoaded(): void {
  if (registeredUsersDiskLoaded) return;
  registeredUsersDiskLoaded = true;
  try {
    if (!fs.existsSync(REGISTERED_USERS_STORE_PATH)) return;
    const raw = fs.readFileSync(REGISTERED_USERS_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as RegisteredUserRecord).lookupKey === 'string' &&
        typeof (item as RegisteredUserRecord).accessId === 'string' &&
        typeof (item as RegisteredUserRecord).salt === 'string' &&
        typeof (item as RegisteredUserRecord).hashHex === 'string'
      ) {
        indexRegisteredUser(item as RegisteredUserRecord);
      }
    }
  } catch {
    // Non-fatal if /tmp store is unavailable
  }
}

function persistRegisteredUsersToDisk(): void {
  try {
    const list = Array.from(registeredUsersByLookup.values());
    fs.writeFileSync(REGISTERED_USERS_STORE_PATH, JSON.stringify(list), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Non-fatal on read-only filesystems
  }
}

function readSignedRegisteredVaultCookie(req: express.Request): RegisteredUserRecord[] {
  try {
    const cookies = parseCookieHeader(req.headers.cookie);
    const rawCookie = cookies[REGISTERED_VAULT_COOKIE];
    if (!rawCookie) return [];
    const [payloadB64, sigB64] = rawCookie.split('.');
    if (!payloadB64 || !sigB64) return [];
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SIGNING_SECRET)
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return [];
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as unknown;
    if (!Array.isArray(decoded)) return [];
    return decoded.filter(
      (item): item is RegisteredUserRecord =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as RegisteredUserRecord).lookupKey === 'string' &&
            typeof (item as RegisteredUserRecord).accessId === 'string' &&
            typeof (item as RegisteredUserRecord).salt === 'string' &&
            typeof (item as RegisteredUserRecord).hashHex === 'string'
        )
    );
  } catch {
    return [];
  }
}

function writeSignedRegisteredVaultCookie(
  req: express.Request,
  res: express.Response,
  record: RegisteredUserRecord
): void {
  const existing = readSignedRegisteredVaultCookie(req).filter(
    (item) => item.lookupKey !== record.lookupKey
  );
  const next = [record, ...existing].slice(0, 5);
  const payloadB64 = Buffer.from(JSON.stringify(next), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');
  appendSharedCookie(
    res,
    REGISTERED_VAULT_COOKIE,
    `${payloadB64}.${sigB64}`,
    REGISTERED_VAULT_TTL_SEC
  );
}

function findRegisteredUserForLogin(
  req: express.Request,
  rawLoginId: string
): RegisteredUserRecord | null {
  ensureRegisteredUsersLoaded();
  const trimmed = String(rawLoginId || '').trim();
  if (!trimmed) return null;

  const candidateLookupKeys: string[] = [];
  const mobile = normalizeMobileSignupIdentifier(trimmed);
  if (mobile && !trimmed.includes('@') && !/[a-zA-Z]/.test(trimmed)) {
    candidateLookupKeys.push(computeRegisteredUserLookupKey('mobile', mobile));
  }
  const email = normalizeGmailSignupIdentifier(trimmed);
  if (email) {
    candidateLookupKeys.push(computeRegisteredUserLookupKey('gmail', email));
  }
  const upperId = sanitizeLoginId(trimmed);

  for (const key of candidateLookupKeys) {
    const found = registeredUsersByLookup.get(key);
    if (found) return found;
  }
  if (upperId) {
    const byAccessId = registeredUsersByAccessId.get(upperId);
    if (byAccessId) return byAccessId;
  }

  // Fallback to server-signed HttpOnly vault cookie (for stateless serverless cold starts)
  const vaultRecords = readSignedRegisteredVaultCookie(req);
  for (const rec of vaultRecords) {
    if (
      candidateLookupKeys.includes(rec.lookupKey) ||
      (upperId && rec.accessId.toUpperCase() === upperId)
    ) {
      indexRegisteredUser(rec);
      return rec;
    }
  }
  return null;
}

// Lightweight per-IP rate limiting for auth endpoints
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 15;
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function getConfiguredOwnerOverrides(): {
  client: string;
  accessId: string;
  password: string;
} {
  return {
    client: (process.env.OWNER_ADMIN_CLIENT || '').trim().toUpperCase(),
    accessId: (process.env.OWNER_ADMIN_ACCESS_ID || '').trim().toUpperCase(),
    password: (process.env.OWNER_ADMIN_PASSWORD || process.env.ADMIN_PASSCODE || '').trim(),
  };
}

function verifyOwnerAdminTriple(client: string, accessId: string, password: string): boolean {
  const normClient = client.trim().toUpperCase();
  const normAccessId = accessId.trim().toUpperCase();
  const normPassword = password.trim();
  if (!normClient || !normAccessId || !normPassword) return false;

  const overrides = getConfiguredOwnerOverrides();
  if (overrides.client && overrides.accessId && overrides.password) {
    return (
      timingSafeTextEqual(normClient, overrides.client) &&
      timingSafeTextEqual(normAccessId, overrides.accessId) &&
      timingSafeTextEqual(normPassword, overrides.password)
    );
  }

  return verifyScryptPassword(
    `${normClient}::${normAccessId}::${normPassword}`,
    LOCKED_OWNER_TUPLE_HASH
  );
}

function verifyOwnerAdminPair(accessId: string, password: string): boolean {
  const normAccessId = accessId.trim().toUpperCase();
  const normPassword = password.trim();
  if (!normAccessId || !normPassword) return false;

  const overrides = getConfiguredOwnerOverrides();
  if (overrides.accessId && overrides.password) {
    return (
      timingSafeTextEqual(normAccessId, overrides.accessId) &&
      timingSafeTextEqual(normPassword, overrides.password)
    );
  }

  return verifyScryptPassword(`${normAccessId}::${normPassword}`, LOCKED_OWNER_PAIR_HASH);
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_MAX_ATTEMPTS;
}

function resetRateLimit(ip: string): void {
  authAttempts.delete(ip);
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function hashPasswordScrypt(password: string, saltHex?: string): { salt: string; hashHex: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return { salt, hashHex: derived.toString('hex') };
}

function verifyScryptPassword(password: string, stored: { salt: string; hashHex: string }): boolean {
  const candidate = crypto.scryptSync(password, stored.salt, 64);
  const expected = Buffer.from(stored.hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function sanitizeLoginId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function issueSignedToken(payload: Record<string, unknown>): string {
  const jti = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + SESSION_TTL_MS;
  const payloadB64 = Buffer.from(JSON.stringify({ ...payload, jti, exp }), 'utf8').toString(
    'base64url'
  );
  const sigB64 = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifySignedToken(
  token: string,
  expectedRole: 'owner_admin' | 'owner_gate' | 'overlay_controller' | 'customer_session'
): {
  valid: boolean;
  jti?: string;
  loginId?: string;
  assignedUser?: string;
  uid?: string;
  email?: string;
} {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return { valid: false };
  }
  if (providedSig.length !== expectedSig.length) return { valid: false };
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return { valid: false };

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      jti?: string;
      exp?: number;
      loginId?: string;
      assignedUser?: string;
      uid?: string;
      email?: string;
    };
    if (
      parsed.role !== expectedRole ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return { valid: false };
    }
    if (Date.now() > parsed.exp || revokedTokenIds.has(parsed.jti)) {
      return { valid: false };
    }
    if (expectedRole === 'overlay_controller' && parsed.loginId) {
      ensureOverlayAccountsLoaded();
      const acct = overlayAccounts.get(parsed.loginId);
      if (acct && !acct.isActive) return { valid: false };
    }
    return {
      valid: true,
      jti: parsed.jti,
      loginId: parsed.loginId,
      assignedUser: parsed.assignedUser,
      uid: parsed.uid,
      email: parsed.email,
    };
  } catch {
    return { valid: false };
  }
}

function extractBearerToken(req: express.Request): string {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

const CUSTOMER_SESSION_COOKIE = 'sel_customer_session';
const OWNER_GATE_COOKIE = 'sel_owner_gate';
const OWNER_ADMIN_COOKIE = 'sel_owner_admin';
const TOURNAMENT_QUOTA_LEDGER_COOKIE = 'sel_tq_ledger';
const QUOTA_LEDGER_TTL_SEC = 30 * 24 * 60 * 60; // 30 days

function parseCookieHeader(headerValue: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headerValue) return out;
  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function extractRequestHost(req: express.Request | undefined): string {
  if (!req) return '';
  return String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
}

function stripPort(host: string): string {
  return host.replace(/:\d+$/, '');
}

function normalizeStarEventHost(host: string): string {
  const bare = stripPort(host.trim().toLowerCase());
  if (bare === 'www.starevent.live' || bare === 'starevent.live') {
    return 'starevent.live';
  }
  return bare;
}

function getSharedCookieDomain(req: express.Request | undefined): string | undefined {
  const hostname = stripPort(extractRequestHost(req));
  if (
    hostname === 'starevent.live' ||
    hostname === 'www.starevent.live' ||
    hostname.endsWith('.starevent.live')
  ) {
    return '.starevent.live';
  }
  return undefined;
}

function appendSharedCookie(
  res: express.Response,
  name: string,
  encodedValue: string,
  maxAgeSec: number
): void {
  const req = res.req as express.Request | undefined;
  const sharedDomain = getSharedCookieDomain(req);
  const domainPart = sharedDomain ? `; Domain=${sharedDomain}` : '';
  res.append(
    'Set-Cookie',
    `${name}=${encodedValue}; Path=/${domainPart}; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`
  );
}

function appendClearSharedCookie(res: express.Response, name: string): void {
  const req = res.req as express.Request | undefined;
  const sharedDomain = getSharedCookieDomain(req);
  // Clear host-only cookie
  res.append(
    'Set-Cookie',
    `${name}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
  // Also clear root-domain cookie so www and non-www stay cleanly synchronized on logout
  if (sharedDomain) {
    res.append(
      'Set-Cookie',
      `${name}=; Path=/; Domain=${sharedDomain}; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
  }
}

function setTournamentQuotaLedgerCookie(res: express.Response, signedValue: string): void {
  if (!signedValue || signedValue.length > 3600) return;
  appendSharedCookie(
    res,
    TOURNAMENT_QUOTA_LEDGER_COOKIE,
    encodeURIComponent(signedValue),
    QUOTA_LEDGER_TTL_SEC
  );
}

function verifyCookieOriginOrCsrfHeader(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return false;
  try {
    const parsedOrigin = new URL(origin);
    const expectedHost = extractRequestHost(req);
    if (!expectedHost) return false;
    if (parsedOrigin.host.toLowerCase() === expectedHost) {
      return true;
    }
    // Treat www.starevent.live and starevent.live as the exact same first-party origin
    return (
      normalizeStarEventHost(parsedOrigin.host) === 'starevent.live' &&
      normalizeStarEventHost(expectedHost) === 'starevent.live'
    );
  } catch {
    return false;
  }
}

function setCustomerSessionCookie(res: express.Response, token: string): void {
  appendSharedCookie(
    res,
    CUSTOMER_SESSION_COOKIE,
    encodeURIComponent(token),
    Math.floor(SESSION_TTL_MS / 1000)
  );
}

function clearCustomerSessionCookie(res: express.Response): void {
  appendClearSharedCookie(res, CUSTOMER_SESSION_COOKIE);
}

function setOwnerGateCookie(res: express.Response, token: string): void {
  appendSharedCookie(
    res,
    OWNER_GATE_COOKIE,
    encodeURIComponent(token),
    Math.floor(SESSION_TTL_MS / 1000)
  );
}

function clearOwnerGateCookie(res: express.Response): void {
  appendClearSharedCookie(res, OWNER_GATE_COOKIE);
}

function setOwnerAdminCookie(res: express.Response, token: string): void {
  appendSharedCookie(
    res,
    OWNER_ADMIN_COOKIE,
    encodeURIComponent(token),
    Math.floor(SESSION_TTL_MS / 1000)
  );
}

function clearOwnerAdminCookie(res: express.Response): void {
  appendClearSharedCookie(res, OWNER_ADMIN_COOKIE);
}

function hasValidOwnerGate(req: express.Request): boolean {
  const bearer = extractBearerToken(req);
  if (bearer) {
    if (
      verifySignedToken(bearer, 'owner_admin').valid ||
      verifySignedToken(bearer, 'owner_gate').valid
    ) {
      return true;
    }
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const gateCookie = cookies[OWNER_GATE_COOKIE];
  if (gateCookie && verifySignedToken(gateCookie, 'owner_gate').valid) {
    return true;
  }
  const adminCookie = cookies[OWNER_ADMIN_COOKIE];
  if (adminCookie && verifySignedToken(adminCookie, 'owner_admin').valid) {
    return true;
  }
  return false;
}

function getServerSupabasePublicAnonKey(): string {
  return (
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    'sb_publishable_SyrDtT05ElI0DYMlzQBbnA_tGZFbvkf'
  );
}

interface AuthenticatedCustomer {
  customerId: string;
  customerName: string;
  customerEmail: string;
  authSource: 'customer_session' | 'supabase_jwt' | 'firebase_jwt';
}

async function resolveAuthenticatedCustomer(
  req: express.Request,
  requireCsrfCheckForCookie = false
): Promise<AuthenticatedCustomer | null> {
  const bearer = extractBearerToken(req);

  // 1. Check server-signed customer_session Bearer token
  if (bearer) {
    const signed = verifySignedToken(bearer, 'customer_session');
    if (signed.valid && signed.uid) {
      return {
        customerId: sanitizeCustomerId(signed.uid),
        customerName: signed.assignedUser || signed.uid,
        customerEmail: signed.email || 'customer@starevent.live',
        authSource: 'customer_session',
      };
    }

    // 2. Check live Supabase Auth JWT directly against Supabase Auth API
    try {
      const sbUrl = getServerSupabaseUrl();
      const anonKey = getServerSupabasePublicAnonKey();
      const userRes = await fetch(`${sbUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${bearer}`,
        },
      });
      if (userRes.ok) {
        const userJson = (await userRes.json().catch(() => null)) as {
          id?: string;
          email?: string;
          user_metadata?: Record<string, unknown>;
        } | null;
        if (userJson?.id) {
          let profileUid: string | null = null;
          let profileName: string | null = null;
          const supabaseAdmin = getSupabaseAdminClient();
          if (supabaseAdmin) {
            try {
              const { data: prof } = await supabaseAdmin
                .from('profiles')
                .select('uid, full_name, is_active')
                .eq('id', userJson.id)
                .maybeSingle();
              if (prof) {
                if (prof.is_active === false) return null;
                profileUid = typeof prof.uid === 'string' ? prof.uid : null;
                profileName = typeof prof.full_name === 'string' ? prof.full_name : null;
              }
            } catch {
              // Ignore missing profiles table
            }
          }
          const uid = deriveWorkspaceUid(
            userJson.id,
            profileUid ||
              (typeof userJson.user_metadata?.uid === 'string'
                ? userJson.user_metadata.uid
                : null)
          );
          return {
            customerId: sanitizeCustomerId(uid),
            customerName: profileName || userJson.email || uid,
            customerEmail: userJson.email || 'customer@starevent.live',
            authSource: 'supabase_jwt',
          };
        }
      }
    } catch {
      // Ignore network errors and try Firebase ID token fallback below
    }

    // 2.5. Check live Firebase Auth ID token via Firebase Identity Toolkit REST API (no Admin SDK needed)
    const fbApiKey = getFirebasePublicWebApiKey();
    if (fbApiKey) {
      try {
        const fbRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbApiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: bearer }),
          }
        );
        if (fbRes.ok) {
          const fbJson = (await fbRes.json().catch(() => null)) as {
            users?: Array<{
              localId?: string;
              email?: string;
              displayName?: string;
              disabled?: boolean;
            }>;
          } | null;
          const fbUser = Array.isArray(fbJson?.users) ? fbJson.users[0] : null;
          if (fbUser?.localId && !fbUser.disabled) {
            const customerId = sanitizeCustomerId(`FB_${fbUser.localId.slice(0, 24)}`);
            if (customerId) {
              return {
                customerId,
                customerName: fbUser.displayName || fbUser.email || customerId,
                customerEmail: fbUser.email || 'customer@starevent.live',
                authSource: 'firebase_jwt',
              };
            }
          }
        }
      } catch {
        // Ignore network errors and try HttpOnly cookie below
      }
    }
  }

  // 3. Check HttpOnly signed customer_session cookie
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[CUSTOMER_SESSION_COOKIE];
  if (cookieToken) {
    if (requireCsrfCheckForCookie && !verifyCookieOriginOrCsrfHeader(req)) {
      return null;
    }
    const signed = verifySignedToken(cookieToken, 'customer_session');
    if (signed.valid && signed.uid) {
      return {
        customerId: sanitizeCustomerId(signed.uid),
        customerName: signed.assignedUser || signed.uid,
        customerEmail: signed.email || 'customer@starevent.live',
        authSource: 'customer_session',
      };
    }
  }

  return null;
}

function resolvePublicOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

function serializeOverlayAccount(rec: OverlayAccountRecord) {
  return {
    loginId: rec.loginId,
    assignedUser: rec.assignedUser,
    uid: rec.uid,
    isActive: rec.isActive,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

// ===========================================================================
// SERVER-SIDE SUPABASE ADMIN CLIENT & EDGE FUNCTION BRIDGE (NEVER EXPOSED TO CLIENT)
// ===========================================================================
const DEFAULT_SUPABASE_URL = 'https://snhvvmabdzrcunssbqfn.supabase.co';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function getServerSupabaseUrl(): string {
  const envUrl = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim();
  return normalizeSupabaseUrl(envUrl || DEFAULT_SUPABASE_URL);
}

function getValidatedEdgeFunctionUrl(): string | null {
  const raw = process.env.SUPABASE_EDGE_FUNCTION_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const isSupabaseHost =
      host.endsWith('.supabase.co') || host.endsWith('.supabase.in');
    if (!isSupabaseHost) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

let cachedSupabaseAdmin: SupabaseClient | null = null;

function getSupabaseAdminClient(): SupabaseClient | null {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) return null;
  if (!cachedSupabaseAdmin) {
    cachedSupabaseAdmin = createClient(getServerSupabaseUrl(), serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedSupabaseAdmin;
}

function isSupabaseUserBanned(bannedUntil?: string | null): boolean {
  if (!bannedUntil) return false;
  const ts = Date.parse(bannedUntil);
  return Number.isFinite(ts) && ts > Date.now();
}

function deriveWorkspaceUid(userId: string, existingUid?: string | null): string {
  if (existingUid && typeof existingUid === 'string' && existingUid.trim().length >= 3) {
    return existingUid.trim().toUpperCase().slice(0, 32);
  }
  return `USR-${userId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

async function invokeAdminUsersEdgeFunction(
  body: Record<string, unknown>
): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const edgeUrl = getValidatedEdgeFunctionUrl();
  const edgeSecret = process.env.ADMIN_EDGE_SECRET?.trim();
  if (!edgeUrl || !edgeSecret) return null;

  const anonKey =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    '';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-admin-edge-secret': edgeSecret,
  };
  if (anonKey) {
    headers['apikey'] = anonKey;
    headers['Authorization'] = `Bearer ${anonKey}`;
  }

  const upstream = await fetch(edgeUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const parsed = (await upstream.json().catch(() => ({
    ok: false,
    error: 'Invalid response from Supabase Edge Function.',
  }))) as Record<string, unknown>;
  return { status: upstream.status, data: parsed };
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');

  // =========================================================================
  // 0. CASHFREE PRODUCTION WEBHOOK (RAW BODY REQUIRED BEFORE express.json)
  //    Verifies official HMAC-SHA256 signature on untouched raw request body.
  // =========================================================================
  app.post(
    '/api/webhooks/cashfree',
    express.raw({ type: '*/*', limit: '1mb' }),
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const cfConfig = getCashfreeProductionConfig();
      if (!cfConfig) {
        res.status(503).json({
          ok: false,
          error: 'Cashfree Production webhook secret is not configured on the server.',
        });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ ok: false, error: 'Empty webhook payload.' });
        return;
      }

      const rawBody = req.body.toString('utf8');
      const timestamp = req.header('x-webhook-timestamp');
      const signature = req.header('x-webhook-signature');

      const sigValid = cfConfig.webhookSecrets.some((secretCandidate) =>
        verifyCashfreeWebhookSignature(rawBody, timestamp, signature, secretCandidate)
      );
      if (!sigValid) {
        res.status(401).json({ ok: false, error: 'Invalid Cashfree webhook signature.' });
        return;
      }

      let parsedPayload: Record<string, unknown>;
      try {
        const rawJson = JSON.parse(rawBody) as unknown;
        if (!rawJson || typeof rawJson !== 'object') {
          res.status(400).json({ ok: false, error: 'Malformed webhook JSON.' });
          return;
        }
        parsedPayload = rawJson as Record<string, unknown>;
      } catch {
        res.status(400).json({ ok: false, error: 'Malformed webhook JSON.' });
        return;
      }

      try {
        const result = await processVerifiedCashfreeWebhook({
          supabaseAdmin: getSupabaseAdminClient(),
          eventPayload: parsedPayload,
          webhookTimestamp: timestamp || '',
        });
        res.status(result.ok ? 200 : 400).json(result);
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Webhook processing error.',
        });
      }
    }
  );

  // =========================================================================
  // 0.25 RAZORPAY DYNAMIC UPI QR WEBHOOK (RAW BODY REQUIRED BEFORE express.json)
  //      Mirrors Cloudflare Pages Function at /functions/api/razorpay-qr-webhook.ts
  // =========================================================================
  const themeUnlockSseSubscribers = new Map<string, Set<express.Response>>();

  function getNodeThemeEnv(): CloudflareThemeEnv {
    return {
      RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID?.trim(),
      RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET?.trim(),
      RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET?.trim(),
      FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim(),
      FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL?.trim(),
      FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
      FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID?.trim(),
      FIREBASE_DATABASE_ID: process.env.FIREBASE_DATABASE_ID?.trim(),
      FIREBASE_DATABASE_URL: process.env.FIREBASE_DATABASE_URL?.trim(),
      FIREBASE_DATABASE_AUTH_SECRET: process.env.FIREBASE_DATABASE_AUTH_SECRET?.trim(),
    };
  }

  function broadcastThemeUnlockUpdate(userId: string, unlockedThemes: ThemeUnlocksMap) {
    const subs = themeUnlockSseSubscribers.get(userId);
    if (!subs || subs.size === 0) return;
    const payload = JSON.stringify({
      type: 'theme_unlocks',
      userId,
      serverNow: Date.now(),
      unlockedThemes,
    });
    for (const subRes of subs) {
      try {
        subRes.write(`event: unlocks\ndata: ${payload}\n\n`);
      } catch {
        subs.delete(subRes);
      }
    }
  }

  function verifyRazorpayWebhookSignatureNode(
    rawBodyBuffer: Buffer,
    signatureHeader: string | undefined,
    webhookSecret: string
  ): boolean {
    const sig = String(signatureHeader || '').trim().toLowerCase();
    const secret = String(webhookSecret || '').trim();
    if (!sig || !secret || !/^[0-9a-f]{64}$/.test(sig)) {
      return false;
    }
    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(rawBodyBuffer)
      .digest('hex');
    const a = Buffer.from(expectedHex, 'utf8');
    const b = Buffer.from(sig, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  app.post(
    '/api/razorpay-qr-webhook',
    express.raw({ type: '*/*', limit: '1mb' }),
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const nodeEnv = getNodeThemeEnv();
      const webhookSecret = nodeEnv.RAZORPAY_WEBHOOK_SECRET;
      if (!webhookSecret) {
        res.status(503).json({
          ok: false,
          error: 'RAZORPAY_WEBHOOK_SECRET is not configured on the server.',
        });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ ok: false, error: 'Empty webhook request body.' });
        return;
      }

      const signature = req.header('x-razorpay-signature');
      if (!verifyRazorpayWebhookSignatureNode(req.body, signature, webhookSecret)) {
        res.status(401).json({ ok: false, error: 'Invalid Razorpay webhook signature.' });
        return;
      }

      let parsed: {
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
      };

      try {
        parsed = JSON.parse(req.body.toString('utf8'));
      } catch {
        res.status(400).json({ ok: false, error: 'Malformed webhook JSON payload.' });
        return;
      }

      if (parsed.event !== 'qr_code.credited') {
        res.status(200).json({ ok: true, ignored: true, event: parsed.event || 'unknown' });
        return;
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
        res.status(400).json({
          ok: false,
          error: 'Missing or invalid notes (userId, themeId, days) on qr_code.credited event.',
        });
        return;
      }

      const expectedPaise = getExpectedUnlockPricing(themeId, effectiveDays, userId).amountPaise;
      const receivedPaise = Number(
        paymentEntity?.amount ?? qrEntity?.payments_amount_received ?? qrEntity?.payment_amount ?? 0
      );
      if (receivedPaise < expectedPaise) {
        res.status(400).json({
          ok: false,
          error: 'Received payment amount is less than the required theme unlock amount.',
        });
        return;
      }

      const unlockedAt = Date.now();
      const expiresAt = unlockedAt + effectiveDays * THEME_QR_DAY_MS;
      const updatedMap = await saveUserThemeUnlockEdge(nodeEnv, {
        userId,
        themeId,
        days: effectiveDays,
        unlockedAt,
        expiresAt,
        qrCodeId: typeof qrEntity?.id === 'string' ? qrEntity.id : undefined,
        paymentId: typeof paymentEntity?.id === 'string' ? paymentEntity.id : undefined,
        source: 'razorpay_qr_webhook',
      });

      broadcastThemeUnlockUpdate(userId, updatedMap);
      const savedEntry = updatedMap[themeId];

      res.status(200).json({
        ok: true,
        unlocked: true,
        userId,
        themeId,
        days: savedEntry?.days ?? effectiveDays,
        unlockedAt: savedEntry?.unlockedAt ?? unlockedAt,
        expiresAt: savedEntry?.expiresAt ?? expiresAt,
      });
    }
  );

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'star-event-live' });
  });

  // =========================================================================
  // 0.35 DYNAMIC UPI QR CODE THEME UNLOCK ROUTES (₹1 / 24 HOURS)
  //      Mirrors Cloudflare Pages Functions: /api/create-theme-qr & /api/theme-unlocks
  // =========================================================================
  app.post('/api/create-theme-qr', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const nodeEnv = getNodeThemeEnv();
    const keyId = nodeEnv.RAZORPAY_KEY_ID;
    const keySecret = nodeEnv.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      res.status(503).json({
        ok: false,
        configRequired: true,
        error:
          'Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const userId = normalizeThemeUserId(body.userId);
    const themeId = body.themeId;

    if (!userId) {
      res.status(400).json({ ok: false, error: 'Valid userId is required.' });
      return;
    }
    if (!isValidScoreboardThemeId(themeId)) {
      res.status(400).json({ ok: false, error: 'Invalid scoreboard themeId.' });
      return;
    }
    const isAuction = themeId === AUCTION_UNLOCK_THEME_ID;
    const isCustomFixed = getCustomThemeFixedPriceInrEdge(userId, themeId) !== null;
    const parsedDays = isAuction || isCustomFixed ? 1 : parseAllowedUnlockDays(body.days);
    if (!parsedDays) {
      res
        .status(400)
        .json({ ok: false, error: 'Duration must be 1, 3, or 7 days (₹1 per 24 hours).' });
      return;
    }

    const pricing = getExpectedUnlockPricing(themeId, parsedDays, userId);
    const amountInr = pricing.amountInr;
    const paymentAmountPaise = pricing.amountPaise;
    const days = pricing.days;
    const closeBy = Math.floor(Date.now() / 1000) + 1200;
    const themeName = VALID_SCOREBOARD_THEMES[themeId];
    const qrDescription = pricing.isLifetimeFixed
      ? `Unlock ${themeName} Lifetime Access`
      : `Unlock ${themeName} ${days} ${days === 1 ? 'Day' : 'Days'}`;

    const qrPayload = JSON.stringify({
      type: 'upi_qr',
      name: 'Star Event Live',
      usage: 'single_use',
      fixed_amount: true,
      payment_amount: paymentAmountPaise,
      description: qrDescription.slice(0, 255),
      close_by: closeBy,
      notes: {
        userId,
        themeId,
        days: String(days),
      },
    });

    try {
      const authHeader = encodeThemeRzpBasicAuth(keyId, keySecret);
      let razorpayRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: qrPayload,
      });

      if (razorpayRes.status >= 500) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        razorpayRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: qrPayload,
        });
      }

      const rzpData = (await razorpayRes.json().catch(() => null)) as {
        id?: string;
        image_url?: string;
        short_url?: string;
        close_by?: number;
        error?: { description?: string };
      } | null;

      if (!razorpayRes.ok || !rzpData?.id || !rzpData?.image_url) {
        res
          .status(razorpayRes.status >= 400 && razorpayRes.status < 500 ? razorpayRes.status : 502)
          .json({
            ok: false,
            razorpayFallbackAvailable: true,
            error:
              rzpData?.error?.description ||
              'Direct UPI QR is temporarily unavailable on Razorpay. You can pay securely via Razorpay UPI/QR Checkout below.',
          });
        return;
      }

      const effectiveCloseBy = Number(rzpData.close_by || closeBy);
      res.status(200).json({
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
      res.status(502).json({
        ok: false,
        razorpayFallbackAvailable: true,
        error:
          err instanceof Error
            ? `Razorpay QR request failed: ${err.message}`
            : 'Razorpay QR request failed.',
      });
    }
  });

  app.post('/api/create-theme-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const nodeEnv = getNodeThemeEnv();
    const keyId = nodeEnv.RAZORPAY_KEY_ID;
    const keySecret = nodeEnv.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      res.status(503).json({
        ok: false,
        configRequired: true,
        error:
          'Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const userId = normalizeThemeUserId(body.userId);
    const themeId = body.themeId;

    if (!userId) {
      res.status(400).json({ ok: false, error: 'Valid userId is required.' });
      return;
    }
    if (!isValidScoreboardThemeId(themeId)) {
      res.status(400).json({ ok: false, error: 'Invalid scoreboard themeId.' });
      return;
    }
    const isAuction = themeId === AUCTION_UNLOCK_THEME_ID;
    const isCustomFixed = getCustomThemeFixedPriceInrEdge(userId, themeId) !== null;
    const parsedDays = isAuction || isCustomFixed ? 1 : parseAllowedUnlockDays(body.days);
    if (!parsedDays) {
      res
        .status(400)
        .json({ ok: false, error: 'Duration must be 1, 3, or 7 days (₹1 per 24 hours).' });
      return;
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
          Authorization: encodeThemeRzpBasicAuth(keyId, keySecret),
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
        error?: { description?: string };
      } | null;

      if (!razorpayRes.ok || !rzpOrder?.id) {
        res
          .status(razorpayRes.status >= 400 && razorpayRes.status < 500 ? razorpayRes.status : 502)
          .json({
            ok: false,
            error:
              rzpOrder?.error?.description ||
              'Unable to create Razorpay checkout order. Please try again.',
          });
        return;
      }

      res.status(200).json({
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
      res.status(502).json({
        ok: false,
        error:
          err instanceof Error
            ? `Razorpay order request failed: ${err.message}`
            : 'Razorpay order request failed.',
      });
    }
  });

  app.post('/api/verify-theme-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const nodeEnv = getNodeThemeEnv();
    const keyId = nodeEnv.RAZORPAY_KEY_ID;
    const keySecret = nodeEnv.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      res.status(503).json({
        ok: false,
        unlocked: false,
        error: 'Razorpay API credentials are not configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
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
      res.status(400).json({
        ok: false,
        unlocked: false,
        error: 'Valid Razorpay order ID, payment ID, and signature are required.',
      });
      return;
    }

    const expectedHex = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    const a = Buffer.from(expectedHex, 'utf8');
    const b = Buffer.from(razorpaySignature.toLowerCase(), 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(400).json({
        ok: false,
        unlocked: false,
        error: 'Invalid Razorpay payment signature.',
      });
      return;
    }

    try {
      const authHeader = encodeThemeRzpBasicAuth(keyId, keySecret);
      const [orderRes, paymentRes] = await Promise.all([
        fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}`, {
          headers: { Authorization: authHeader },
        }),
        fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
          headers: { Authorization: authHeader },
        }),
      ]);

      if (!orderRes.ok || !paymentRes.ok) {
        res.status(502).json({
          ok: false,
          unlocked: false,
          error: 'Could not verify order payment status with Razorpay.',
        });
        return;
      }

      const orderData = (await orderRes.json().catch(() => null)) as {
        id?: string;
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
        res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'Razorpay order and payment do not match.',
        });
        return;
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
        res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'Invalid metadata on Razorpay order.',
        });
        return;
      }
      if (clientUserId && clientUserId !== userId) {
        res.status(403).json({
          ok: false,
          unlocked: false,
          error: 'Order belongs to a different account.',
        });
        return;
      }

      const expectedPaise = getExpectedUnlockPricing(themeId, parsedDays, userId).amountPaise;
      const paymentStatusOk =
        paymentData.status === 'captured' || paymentData.status === 'authorized';
      const paidAmount = Math.max(
        Number(paymentData.amount || 0),
        Number(orderData.amount_paid || 0)
      );

      if (
        !paymentStatusOk ||
        (paymentData.currency && paymentData.currency !== 'INR') ||
        paidAmount < expectedPaise
      ) {
        res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'Payment is incomplete or amount is less than required.',
        });
        return;
      }

      const unlockedAt = Date.now();
      const expiresAt = unlockedAt + parsedDays * THEME_QR_DAY_MS;
      const updatedMap = await saveUserThemeUnlockEdge(nodeEnv, {
        userId,
        themeId,
        days: parsedDays,
        unlockedAt,
        expiresAt,
        paymentId: razorpayPaymentId,
        source: 'razorpay_order_checkout',
      });

      broadcastThemeUnlockUpdate(userId, updatedMap);

      res.status(200).json({
        ok: true,
        unlocked: true,
        userId,
        themeId,
        entry: updatedMap[themeId] || null,
        unlockedThemes: updatedMap,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        unlocked: false,
        error:
          err instanceof Error
            ? `Razorpay verification failed: ${err.message}`
            : 'Razorpay verification failed.',
      });
    }
  });

  app.get('/api/theme-unlocks', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = normalizeThemeUserId(req.query.userId);
    const qrCodeId = typeof req.query.qrCodeId === 'string' ? req.query.qrCodeId.trim() : '';

    if (!userId) {
      res.status(400).json({ ok: false, error: 'Valid userId query parameter is required.' });
      return;
    }

    const nodeEnv = getNodeThemeEnv();
    if (qrCodeId) {
      const qrCheck = await checkRazorpayQrCreditedEdge(nodeEnv, qrCodeId);
      if (qrCheck.credited && qrCheck.userId) {
        const latestMap = await getUserThemeUnlocksEdge(nodeEnv, qrCheck.userId);
        broadcastThemeUnlockUpdate(qrCheck.userId, latestMap);
      }
    }

    const unlockedThemes = await getUserThemeUnlocksEdge(nodeEnv, userId);
    res.status(200).json({
      ok: true,
      userId,
      serverNow: Date.now(),
      unlockedThemes,
    });
  });

  app.get('/api/theme-unlocks/stream', async (req, res) => {
    const userId = normalizeThemeUserId(req.query.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Valid userId query parameter is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let subs = themeUnlockSseSubscribers.get(userId);
    if (!subs) {
      subs = new Set<express.Response>();
      themeUnlockSseSubscribers.set(userId, subs);
    }
    subs.add(res);

    const unlockedThemes = await getUserThemeUnlocksEdge(getNodeThemeEnv(), userId);
    res.write(
      `event: unlocks\ndata: ${JSON.stringify({
        type: 'theme_unlocks',
        userId,
        serverNow: Date.now(),
        unlockedThemes,
      })}\n\n`
    );

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      subs?.delete(res);
      if (subs && subs.size === 0) {
        themeUnlockSseSubscribers.delete(userId);
      }
    });
  });

  // =========================================================================
  // 0.5 ULTRA-FAST REAL-TIME LIVE SCOREBOARD SSE HUB (<50ms PUSH)
  //     Automatic live fan-out from Scorer Dashboard -> all OBS/vMix overlays
  //     and connected devices with actionId deduplication & monotonic revision.
  // =========================================================================
  interface LiveSyncRoomState {
    roomId: string;
    latestSnapshot: Record<string, unknown>;
    byMatchId: Map<string, Record<string, unknown>>;
    seq: number;
    revision: number;
    deviceRevisions: Map<string, number>;
    deviceSeqs: Map<string, number>;
    recentActionIds: string[];
    updatedAt: number;
  }

  const MAX_LIVE_ROOMS = 500;
  const liveSyncRooms = new Map<string, LiveSyncRoomState>();
  const liveSyncSubscribers = new Map<
    string,
    Set<{ res: express.Response; matchId?: string }>
  >();

  function normalizeSyncRoomKey(raw: unknown): string {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '_')
      .slice(0, 64);
  }

  function isValidSyncRoomParam(raw: unknown): boolean {
    return typeof raw === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(raw.trim());
  }

  function hasValidLiveSyncWriteAccess(req: express.Request, roomKey: string): boolean {
    // 1. Check signed session cookie or Bearer token (customer, owner admin, owner gate, or overlay controller)
    const bearer = extractBearerToken(req);
    const cookies = parseCookieHeader(req.headers.cookie);
    const candidates = [bearer, cookies[CUSTOMER_SESSION_COOKIE], cookies[OWNER_GATE_COOKIE]].filter(
      Boolean
    );

    for (const token of candidates) {
      const cust = verifySignedToken(token, 'customer_session');
      if (cust.valid) {
        const tokenRoom = normalizeSyncRoomKey(cust.uid || cust.loginId);
        if (
          tokenRoom === roomKey ||
          `AUCTION_${tokenRoom}` === roomKey ||
          `KABADDI_${tokenRoom}` === roomKey
        ) {
          return true;
        }
      }
      const ownerGate = verifySignedToken(token, 'owner_gate');
      if (ownerGate.valid) return true;
      const ownerAdmin = verifySignedToken(token, 'owner_admin');
      if (ownerAdmin.valid) return true;
      const overlayCtrl = verifySignedToken(token, 'overlay_controller');
      if (overlayCtrl.valid) {
        const tokenRoom = normalizeSyncRoomKey(overlayCtrl.uid || overlayCtrl.loginId);
        if (
          tokenRoom === roomKey ||
          `AUCTION_${tokenRoom}` === roomKey ||
          `KABADDI_${tokenRoom}` === roomKey
        ) {
          return true;
        }
      }
    }

    // 2. Same-origin XHR fallback for sessions restored from localStorage/Supabase Auth
    return verifyCookieOriginOrCsrfHeader(req);
  }

  function emitSseEvent(
    res: express.Response,
    eventName: string,
    payload: unknown
  ): boolean {
    if (res.writableEnded || res.destroyed) return false;
    try {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
      (res as express.Response & { flush?: () => void }).flush?.();
      return true;
    } catch {
      return false;
    }
  }

  app.get('/api/live-sync/:roomId/stream', (req, res) => {
    const rawRoom = String(req.params.roomId || '').trim();
    if (!isValidSyncRoomParam(rawRoom)) {
      res.status(400).json({ ok: false, error: 'Invalid room ID.' });
      return;
    }

    const roomKey = normalizeSyncRoomKey(rawRoom);
    const matchFilter =
      typeof req.query.match === 'string' && req.query.match.trim()
        ? req.query.match.trim().slice(0, 128)
        : undefined;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    req.socket?.setKeepAlive?.(true, 10_000);
    req.socket?.setNoDelay?.(true);
    res.flushHeaders?.();
    try {
      res.write('retry: 1500\n\n');
    } catch {
      // ignore
    }

    const subscriber = { res, matchId: matchFilter };
    let subs = liveSyncSubscribers.get(roomKey);
    if (!subs) {
      subs = new Set();
      liveSyncSubscribers.set(roomKey, subs);
    }
    subs.add(subscriber);

    emitSseEvent(res, 'connected', {
      roomId: roomKey,
      serverTime: Date.now(),
    });

    // Immediately deliver latest confirmed snapshot on connect (zero blank frame)
    const room = liveSyncRooms.get(roomKey);
    if (room) {
      const initialSnap =
        matchFilter && room.byMatchId.has(matchFilter)
          ? room.byMatchId.get(matchFilter)
          : room.latestSnapshot;
      if (initialSnap) {
        emitSseEvent(res, 'snapshot', initialSnap);
      }
    }

    // Emit an observable SSE `ping` event every 8s so vMix CEF & mobile browsers
    // detect silently stalled TCP streams fast via a client-side watchdog timer.
    const heartbeat = setInterval(() => {
      const ok = emitSseEvent(res, 'ping', {
        roomId: roomKey,
        ts: Date.now(),
      });
      if (!ok) {
        clearInterval(heartbeat);
      }
    }, 8_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const currentSubs = liveSyncSubscribers.get(roomKey);
      if (currentSubs) {
        currentSubs.delete(subscriber);
        if (currentSubs.size === 0) {
          liveSyncSubscribers.delete(roomKey);
        }
      }
    });
  });

  app.get('/api/live-sync/:roomId/latest', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawRoom = String(req.params.roomId || '').trim();
    if (!isValidSyncRoomParam(rawRoom)) {
      res.status(400).json({ ok: false, error: 'Invalid room ID.' });
      return;
    }
    const roomKey = normalizeSyncRoomKey(rawRoom);
    const matchFilter =
      typeof req.query.match === 'string' && req.query.match.trim()
        ? req.query.match.trim().slice(0, 128)
        : undefined;

    const room = liveSyncRooms.get(roomKey);
    if (!room) {
      res.json({ ok: true, roomId: roomKey, serverTime: Date.now(), snapshot: null });
      return;
    }

    const snap =
      matchFilter && room.byMatchId.has(matchFilter)
        ? room.byMatchId.get(matchFilter)
        : room.latestSnapshot;
    res.json({ ok: true, roomId: roomKey, serverTime: Date.now(), snapshot: snap || null });
  });

  app.post('/api/live-sync/:roomId', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawRoom = String(req.params.roomId || '').trim();
    if (!isValidSyncRoomParam(rawRoom)) {
      res.status(400).json({ ok: false, error: 'Invalid room ID.' });
      return;
    }
    const roomKey = normalizeSyncRoomKey(rawRoom);

    if (!hasValidLiveSyncWriteAccess(req, roomKey)) {
      res.status(403).json({ ok: false, error: 'Unauthorized live sync write.' });
      return;
    }

    const body = req.body as {
      kind?: string;
      delta?: Record<string, unknown>;
      snapshot?: Record<string, unknown>;
      forceReset?: boolean;
    };

    // Fast Path: Ultra-light (~1 KB) score_delta packet for slow 2G/3G networks
    if (body?.kind === 'score_delta' && body.delta && typeof body.delta === 'object') {
      const delta = body.delta;
      const matchId =
        typeof delta.matchId === 'string' ? delta.matchId.trim().slice(0, 128) : '';
      const actionId =
        typeof delta.actionId === 'string' && delta.actionId.trim()
          ? delta.actionId.trim().slice(0, 80)
          : `dlt_${Date.now()}`;
      const deviceId =
        typeof delta.deviceId === 'string' && delta.deviceId.trim()
          ? delta.deviceId.trim().slice(0, 80)
          : '';
      const incomingSeq = Math.max(
        1,
        Math.floor(Number(delta.seq) || Number(delta.revision) || 1)
      );
      const incomingRev = Math.max(1, Math.floor(Number(delta.revision) || incomingSeq));
      const incomingUpdatedAt = Math.max(0, Math.floor(Number(delta.updatedAt) || 0));

      let room = liveSyncRooms.get(roomKey);
      if (room && room.recentActionIds.includes(actionId)) {
        res.json({
          ok: true,
          deduplicated: true,
          roomId: roomKey,
          seq: room.seq,
          revision: room.revision,
          updatedAt: room.updatedAt,
          subscribers: liveSyncSubscribers.get(roomKey)?.size ?? 0,
        });
        return;
      }

      // Latest-wins check: reject older retries from the SAME device, or clearly stale packets (>4s older)
      if (room) {
        const lastDeviceSeq = deviceId ? room.deviceSeqs.get(deviceId) ?? 0 : 0;
        const isOlderFromSameDevice = Boolean(deviceId) && incomingSeq < lastDeviceSeq;
        const isStrictlyOlderOtherDevice =
          incomingUpdatedAt > 0 &&
          room.updatedAt > incomingUpdatedAt + 4_000 &&
          incomingRev <= room.revision &&
          incomingSeq <= room.seq;
        if (isOlderFromSameDevice || isStrictlyOlderOtherDevice) {
          res.json({
            ok: true,
            deduplicated: true,
            stale: true,
            roomId: roomKey,
            seq: room.seq,
            revision: room.revision,
            updatedAt: room.updatedAt,
            subscribers: liveSyncSubscribers.get(roomKey)?.size ?? 0,
          });
          return;
        }
      }

      const nowTs = Date.now();
      const committedSeq = room ? Math.max(incomingSeq, room.seq + 1) : incomingSeq;
      const committedRev = room ? Math.max(incomingRev, room.revision) : incomingRev;

      const committedDelta: Record<string, unknown> = {
        ...delta,
        kind: 'score_delta',
        roomId: roomKey,
        seq: committedSeq,
        revision: committedRev,
        actionId,
        updatedAt: Math.max(nowTs, incomingUpdatedAt),
      };

      // Non-destructively merge delta into cached server snapshot for /latest & reconnects
      const mergeDeltaIntoCachedSnap = (
        cached: Record<string, unknown> | undefined
      ): Record<string, unknown> | undefined => {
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

        // Also propagate updated striker / non-striker / bowler names into cached.teams
        // so /latest & reconnecting overlays never serve stale player names.
        const nameUpdates = new Map<string, string>();
        const isRealPlayerName = (val: unknown): val is string => {
          if (typeof val !== 'string') return false;
          const trimmed = val.trim();
          if (!trimmed) return false;
          const lower = trimmed.toLowerCase();
          return lower !== 'batter' && lower !== 'bowler' && lower !== 'striker' && lower !== 'non-striker';
        };
        const dStriker = delta.striker as Record<string, unknown> | null | undefined;
        const dNonStriker = delta.nonStriker as Record<string, unknown> | null | undefined;
        const dBowler = delta.bowler as Record<string, unknown> | null | undefined;
        if (dStriker && typeof dStriker.id === 'string' && isRealPlayerName(dStriker.name)) {
          nameUpdates.set(dStriker.id, dStriker.name.trim());
        }
        if (dNonStriker && typeof dNonStriker.id === 'string' && isRealPlayerName(dNonStriker.name)) {
          nameUpdates.set(dNonStriker.id, dNonStriker.name.trim());
        }
        if (dBowler && typeof dBowler.id === 'string' && isRealPlayerName(dBowler.name)) {
          nameUpdates.set(dBowler.id, dBowler.name.trim());
        }

        const cachedTeams = Array.isArray(cached.teams)
          ? (cached.teams as Array<Record<string, unknown>>).map((tm) => {
              if (nameUpdates.size === 0 || !tm || !Array.isArray(tm.players)) return tm;
              let changed = false;
              const nextPlayers = (tm.players as Array<Record<string, unknown>>).map((p) => {
                if (!p || typeof p.id !== 'string') return p;
                const fresh = nameUpdates.get(p.id);
                if (fresh && fresh !== p.name) {
                  changed = true;
                  return { ...p, name: fresh };
                }
                return p;
              });
              return changed ? { ...tm, players: nextPlayers } : tm;
            })
          : cached.teams;

        return {
          ...cached,
          seq: committedSeq,
          revision: committedRev,
          actionId,
          deviceId: deviceId || cached.deviceId,
          updatedAt: committedDelta.updatedAt,
          runs: typeof delta.runs === 'number' ? delta.runs : cached.runs,
          wickets: typeof delta.wickets === 'number' ? delta.wickets : cached.wickets,
          oversText: typeof delta.overs === 'string' ? delta.overs : cached.oversText,
          crr: typeof delta.crr === 'string' ? delta.crr : cached.crr,
          target: typeof delta.target === 'number' ? delta.target : cached.target,
          teams: cachedTeams,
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
      };

      if (!room) {
        const innIdx = Number(delta.inningsIndex) === 1 ? 1 : 0;
        const batTeamId =
          typeof delta.battingTeamId === 'string' && delta.battingTeamId
            ? delta.battingTeamId
            : 'team_bat';
        const bowlTeamId =
          typeof delta.bowlingTeamId === 'string' && delta.bowlingTeamId
            ? delta.bowlingTeamId
            : 'team_bowl';
        const dStriker = delta.striker as Record<string, unknown> | null | undefined;
        const dNonStriker = delta.nonStriker as Record<string, unknown> | null | undefined;
        const dBowler = delta.bowler as Record<string, unknown> | null | undefined;
        const batPlayers: Array<Record<string, unknown>> = [];
        if (dStriker && typeof dStriker.id === 'string' && dStriker.id) {
          batPlayers.push({ id: dStriker.id, name: String(dStriker.name || 'Batter 1'), jerseyNo: 1, role: 'All-Rounder', photoUrl: '' });
        }
        if (dNonStriker && typeof dNonStriker.id === 'string' && dNonStriker.id && dNonStriker.id !== dStriker?.id) {
          batPlayers.push({ id: dNonStriker.id, name: String(dNonStriker.name || 'Batter 2'), jerseyNo: 2, role: 'All-Rounder', photoUrl: '' });
        }
        const bowlPlayers: Array<Record<string, unknown>> = [];
        if (dBowler && typeof dBowler.id === 'string' && dBowler.id) {
          bowlPlayers.push({ id: dBowler.id, name: String(dBowler.name || 'Bowler'), jerseyNo: 3, role: 'Bowler', photoUrl: '' });
        }
        const synthInn = {
          battingTeamId: batTeamId,
          bowlingTeamId: bowlTeamId,
          maxOvers: 20,
          runs: Number(delta.runs) || 0,
          wickets: Number(delta.wickets) || 0,
          legalBalls: Number(delta.balls) || 0,
          extras: delta.extras || { wd: 0, nb: 0, bye: 0, lb: 0, penalty: 0 },
          strikerId: dStriker && typeof dStriker.id === 'string' ? dStriker.id : '',
          nonStrikerId: dNonStriker && typeof dNonStriker.id === 'string' ? dNonStriker.id : '',
          bowlerId: dBowler && typeof dBowler.id === 'string' ? dBowler.id : '',
          balls: Array.isArray(delta.recentBalls) ? delta.recentBalls : [],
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
        const synthSnap: Record<string, unknown> = {
          version: 1,
          roomId: roomKey,
          seq: committedSeq,
          revision: committedRev,
          actionId,
          deviceId: deviceId || 'scorer',
          updatedAt: committedDelta.updatedAt,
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
            innings: innIdx === 1 ? [placeholderInn, synthInn] : [synthInn],
            undoStack: [],
            createdAt: Number(committedDelta.updatedAt) || nowTs,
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
        const deviceRevisions = new Map<string, number>();
        const deviceSeqs = new Map<string, number>();
        if (deviceId) {
          deviceRevisions.set(deviceId, incomingRev);
          deviceSeqs.set(deviceId, incomingSeq);
        }
        const byMatchId = new Map<string, Record<string, unknown>>();
        if (matchId) byMatchId.set(matchId, synthSnap);
        room = {
          roomId: roomKey,
          latestSnapshot: synthSnap,
          byMatchId,
          seq: committedSeq,
          revision: committedRev,
          deviceRevisions,
          deviceSeqs,
          recentActionIds: [actionId],
          updatedAt: Number(committedDelta.updatedAt) || nowTs,
        };
        liveSyncRooms.set(roomKey, room);
      } else {
        room.seq = committedSeq;
        room.revision = committedRev;
        room.updatedAt = Number(committedDelta.updatedAt) || nowTs;
        if (deviceId) {
          room.deviceSeqs.set(deviceId, Math.max(room.deviceSeqs.get(deviceId) ?? 0, incomingSeq));
          room.deviceRevisions.set(
            deviceId,
            Math.max(room.deviceRevisions.get(deviceId) ?? 0, incomingRev)
          );
        }
        room.recentActionIds.push(actionId);
        if (room.recentActionIds.length > 100) {
          room.recentActionIds.splice(0, room.recentActionIds.length - 100);
        }
        const mergedLatest = mergeDeltaIntoCachedSnap(room.latestSnapshot);
        if (mergedLatest) room.latestSnapshot = mergedLatest;
        if (matchId && room.byMatchId.has(matchId)) {
          const mergedMatch = mergeDeltaIntoCachedSnap(room.byMatchId.get(matchId));
          if (mergedMatch) room.byMatchId.set(matchId, mergedMatch);
        }
      }

      const subs = liveSyncSubscribers.get(roomKey);
      let deliveredCount = 0;
      if (subs && subs.size > 0) {
        for (const sub of Array.from(subs)) {
          if (sub.matchId && matchId && sub.matchId !== matchId) {
            continue;
          }
          const sent = emitSseEvent(sub.res, 'delta', committedDelta);
          if (sent) {
            deliveredCount += 1;
          } else {
            subs.delete(sub);
          }
        }
      }

      res.json({
        ok: true,
        deduplicated: false,
        roomId: roomKey,
        seq: committedSeq,
        revision: committedRev,
        updatedAt: committedDelta.updatedAt,
        subscribers: deliveredCount,
        serverTime: Date.now(),
      });
      return;
    }

    const snapshot = body?.snapshot;
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ ok: false, error: 'Snapshot payload required.' });
      return;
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

    let room = liveSyncRooms.get(roomKey);
    if (room && room.recentActionIds.includes(actionId)) {
      res.json({
        ok: true,
        deduplicated: true,
        roomId: roomKey,
        seq: room.seq,
        revision: room.revision,
        updatedAt: room.updatedAt,
        subscribers: liveSyncSubscribers.get(roomKey)?.size ?? 0,
      });
      return;
    }

    // Reject stale out-of-order deliveries so a slow retry or stale tab
    // NEVER overwrites a newer ball score on the live hub or connected overlays.
    const incomingLiveUpdatedAt = Math.max(0, Math.floor(Number(snapshot.updatedAt) || 0));
    if (room && !body.forceReset) {
      const lastDeviceRev = deviceId ? room.deviceRevisions.get(deviceId) ?? 0 : 0;
      const lastDeviceSeq = deviceId ? room.deviceSeqs.get(deviceId) ?? 0 : 0;
      const isOlderFromSameDevice =
        Boolean(deviceId) && (incomingRev < lastDeviceRev || incomingSeq < lastDeviceSeq);
      const isStrictlyOlderTimestamp =
        incomingLiveUpdatedAt > 0 &&
        room.updatedAt > incomingLiveUpdatedAt + 4_000 &&
        incomingRev <= room.revision &&
        incomingSeq <= room.seq;
      if (isOlderFromSameDevice || isStrictlyOlderTimestamp) {
        res.json({
          ok: true,
          deduplicated: true,
          stale: true,
          roomId: roomKey,
          seq: room.seq,
          revision: room.revision,
          updatedAt: room.updatedAt,
          subscribers: liveSyncSubscribers.get(roomKey)?.size ?? 0,
        });
        return;
      }
    }

    // Keep client/server revisions aligned when incomingRev already advances room.revision;
    // only bump when another device or reconnect submits a <= revision.
    const committedRevision = body.forceReset
      ? incomingRev
      : room
        ? incomingRev > room.revision
          ? incomingRev
          : room.revision + 1
        : incomingRev;
    const committedSeq = body.forceReset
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
      forceReset: Boolean(body.forceReset),
      updatedAt: Math.max(nowTs, incomingLiveUpdatedAt),
    };

    if (!room) {
      if (liveSyncRooms.size >= MAX_LIVE_ROOMS) {
        const oldestKey = liveSyncRooms.keys().next().value;
        if (oldestKey) liveSyncRooms.delete(oldestKey);
      }
      const deviceRevisions = new Map<string, number>();
      const deviceSeqs = new Map<string, number>();
      if (deviceId) {
        deviceRevisions.set(deviceId, incomingRev);
        deviceSeqs.set(deviceId, incomingSeq);
      }
      room = {
        roomId: roomKey,
        latestSnapshot: committedSnapshot,
        byMatchId: new Map(),
        seq: committedSeq,
        revision: committedRevision,
        deviceRevisions,
        deviceSeqs,
        recentActionIds: [actionId],
        updatedAt: Number(committedSnapshot.updatedAt) || nowTs,
      };
      liveSyncRooms.set(roomKey, room);
    } else {
      room.latestSnapshot = committedSnapshot;
      room.seq = committedSeq;
      room.revision = committedRevision;
      room.updatedAt = Number(committedSnapshot.updatedAt) || nowTs;
      if (deviceId) {
        const prevDevRev = body.forceReset ? 0 : room.deviceRevisions.get(deviceId) ?? 0;
        const prevDevSeq = body.forceReset ? 0 : room.deviceSeqs.get(deviceId) ?? 0;
        room.deviceRevisions.set(deviceId, Math.max(prevDevRev, incomingRev));
        room.deviceSeqs.set(deviceId, Math.max(prevDevSeq, incomingSeq));
      }
      room.recentActionIds.push(actionId);
      if (room.recentActionIds.length > 100) {
        room.recentActionIds.splice(0, room.recentActionIds.length - 100);
      }
    }

    if (activeMatchId) {
      room.byMatchId.set(activeMatchId, committedSnapshot);
      if (room.byMatchId.size > 20) {
        const oldestMatch = room.byMatchId.keys().next().value;
        if (oldestMatch) room.byMatchId.delete(oldestMatch);
      }
    }

    // Immediately broadcast to all connected OBS/vMix overlays & devices (<5ms fan-out)
    const subs = liveSyncSubscribers.get(roomKey);
    let deliveredCount = 0;
    if (subs && subs.size > 0) {
      for (const sub of Array.from(subs)) {
        if (sub.matchId && activeMatchId && sub.matchId !== activeMatchId) {
          continue;
        }
        const sent = emitSseEvent(sub.res, 'update', committedSnapshot);
        if (sent) {
          deliveredCount += 1;
        } else {
          subs.delete(sub);
        }
      }
    }

    res.json({
      ok: true,
      deduplicated: false,
      roomId: roomKey,
      seq: committedSeq,
      revision: committedRevision,
      updatedAt: committedSnapshot.updatedAt,
      subscribers: deliveredCount,
      serverTime: Date.now(),
    });
  });

  // =========================================================================
  // 0.6 MULTI-DEVICE SHARED WORKSPACE SYNC HUB (TEAMS, MATCHES, TOURNAMENTS)
  //     Persists full user workspaces directly in Supabase (`live_scoreboards`,
  //     `match_id = 'ws:' + normalized_lowercase_user_key`, `sport = 'cricket_workspace'`)
  //     so Mobile & PC on any server instance or www/non-www domain always read
  //     and write the exact same cloud database record with instant SSE fan-out.
  // =========================================================================
  interface WorkspaceSyncRecord {
    roomId: string;
    workspace: Record<string, unknown>;
    revision: number;
    updatedAt: number;
    lastModifiedByDevice: string;
    deviceRevisions: Map<string, number>;
    recentActionIds: string[];
  }

  const WORKSPACE_STORE_DIR = path.resolve('/tmp', 'starevent-workspaces');
  const WORKSPACE_CLOUD_SPORT = 'cricket_workspace';
  const MAX_WORKSPACE_ROOMS = 500;
  const workspaceSyncRooms = new Map<string, WorkspaceSyncRecord>();
  const workspaceSyncSubscribers = new Map<string, Set<express.Response>>();
  const workspaceWriteQueues = new Map<string, Promise<void>>();

  try {
    fs.mkdirSync(WORKSPACE_STORE_DIR, { recursive: true });
  } catch {
    // ignore if directory cannot be pre-created; retried on write
  }

  function isValidWorkspaceKeyParam(raw: unknown): boolean {
    return typeof raw === 'string' && /^[a-zA-Z0-9@._-]{1,128}$/.test(raw.trim());
  }

  function normalizeWorkspaceUserKey(raw: unknown): string {
    return String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[^a-z0-9@._-]/g, '_')
      .slice(0, 96);
  }

  function getWorkspaceCloudRowId(userKey: string): string {
    return `ws:${normalizeWorkspaceUserKey(userKey)}`;
  }

  function getWorkspaceServerSupabaseClient(): SupabaseClient {
    return (
      getSupabaseAdminClient() ||
      createClient(getServerSupabaseUrl(), getServerSupabasePublicAnonKey(), {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    );
  }

  function getWorkspaceDiskPath(userKey: string): string {
    const safeFile =
      normalizeWorkspaceUserKey(userKey).replace(/[^a-z0-9_-]/g, '_') || 'default_room';
    const resolved = path.resolve(WORKSPACE_STORE_DIR, `${safeFile}.json`);
    if (!resolved.startsWith(WORKSPACE_STORE_DIR + path.sep)) {
      throw new Error('Invalid workspace storage path.');
    }
    return resolved;
  }

  function countWorkspaceEntities(ws: Record<string, unknown> | null | undefined): number {
    if (!ws || typeof ws !== 'object') return 0;
    const t = Array.isArray(ws.tournaments) ? ws.tournaments.length : 0;
    const tm = Array.isArray(ws.teams) ? ws.teams.length : 0;
    const m = Array.isArray(ws.matches) ? ws.matches.length : 0;
    return t + tm + m;
  }

  function hasValidWorkspaceWriteAccess(req: express.Request, normalizedKey: string): boolean {
    const upperKey = normalizeSyncRoomKey(normalizedKey);
    if (hasValidLiveSyncWriteAccess(req, upperKey)) {
      return true;
    }
    const bearer = extractBearerToken(req);
    const cookies = parseCookieHeader(req.headers.cookie);
    const candidates = [bearer, cookies[CUSTOMER_SESSION_COOKIE]].filter(Boolean);
    for (const token of candidates) {
      const cust = verifySignedToken(token, 'customer_session');
      if (cust.valid) {
        const uidKey = normalizeWorkspaceUserKey(cust.uid || cust.loginId);
        const emailKey = normalizeWorkspaceUserKey(cust.email);
        if (uidKey === normalizedKey || (emailKey && emailKey === normalizedKey)) {
          return true;
        }
      }
    }
    return verifyCookieOriginOrCsrfHeader(req);
  }

  function extractServerWorkspaceRecord(
    userKey: string,
    rawData: unknown,
    rowUpdatedAt?: string | null
  ): WorkspaceSyncRecord | null {
    if (!rawData || typeof rawData !== 'object') return null;
    const obj = rawData as Record<string, unknown>;
    const ws =
      obj.workspace && typeof obj.workspace === 'object'
        ? (obj.workspace as Record<string, unknown>)
        : Array.isArray(obj.tournaments) || Array.isArray(obj.teams) || Array.isArray(obj.matches)
          ? obj
          : null;
    if (!ws) return null;

    const revision = Math.max(1, Math.floor(Number(obj.revision ?? ws.revision) || 1));
    const updatedAt = Math.max(
      0,
      Math.floor(
        Number(obj.updatedAt ?? ws.updatedAt) ||
          (rowUpdatedAt ? Date.parse(rowUpdatedAt) || Date.now() : Date.now())
      )
    );
    const lastModifiedByDevice =
      typeof obj.deviceId === 'string' && obj.deviceId.trim()
        ? obj.deviceId.trim().slice(0, 80)
        : typeof ws.lastModifiedByDevice === 'string' && ws.lastModifiedByDevice.trim()
          ? ws.lastModifiedByDevice.trim().slice(0, 80)
          : 'cloud_db';

    return {
      roomId: userKey,
      workspace: {
        ...ws,
        revision,
        updatedAt,
        lastModifiedByDevice,
      },
      revision,
      updatedAt,
      lastModifiedByDevice,
      deviceRevisions: new Map<string, number>(),
      recentActionIds:
        typeof obj.actionId === 'string' && obj.actionId.trim() ? [obj.actionId.trim()] : [],
    };
  }

  function getServerTournamentCreatedMs(t: Record<string, unknown> | null | undefined): number {
    if (!t || typeof t !== 'object') return 0;
    if (typeof t.createdAt === 'string' && t.createdAt) {
      const parsed = Date.parse(t.createdAt);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    const idStr = typeof t.id === 'string' ? t.id : '';
    const match = /^tour_(\d{10,})/.exec(idStr);
    if (match) {
      const num = Number(match[1]);
      if (Number.isFinite(num) && num > 0) return num;
    }
    return 0;
  }

  function getServerActiveTournamentCreatedMs(ws: Record<string, unknown> | null | undefined): number {
    if (!ws || typeof ws !== 'object' || !Array.isArray(ws.tournaments)) return 0;
    const tours = ws.tournaments.filter(
      (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')
    );
    const activeId = typeof ws.activeTournamentId === 'string' ? ws.activeTournamentId : '';
    const active =
      (activeId
        ? tours.find((t) => String(t.id || '') === activeId && t.status !== 'expired')
        : undefined) ||
      tours.find((t) => Boolean(t.isActive) && t.status !== 'expired') ||
      tours.find((t) => t.status !== 'expired');
    return getServerTournamentCreatedMs(active);
  }

  async function loadWorkspaceFromCloud(userKey: string): Promise<WorkspaceSyncRecord | null> {
    const normalizedKey = normalizeWorkspaceUserKey(userKey);
    if (!normalizedKey) return null;
    const canonicalRowId = getWorkspaceCloudRowId(normalizedKey);
    const upperLegacy = normalizedKey.toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 64);
    const candidateIds = Array.from(
      new Set([canonicalRowId, `ws:${upperLegacy}`, upperLegacy].filter(Boolean))
    );

    const existingMem = workspaceSyncRooms.get(normalizedKey);

    try {
      const sbClient = getWorkspaceServerSupabaseClient();
      const { data, error } = await sbClient
        .from('live_scoreboards')
        .select('match_id, sport, data, updated_at')
        .in('match_id', candidateIds);

      if (!error && Array.isArray(data) && data.length > 0) {
        const canonicalRow = data.find((r) => String(r.match_id) === canonicalRowId);
        const pickedRow =
          canonicalRow ||
          data.find((r) => String(r.sport || '') === WORKSPACE_CLOUD_SPORT) ||
          data[0];

        if (pickedRow) {
          const parsed = extractServerWorkspaceRecord(
            normalizedKey,
            pickedRow.data,
            typeof pickedRow.updated_at === 'string' ? pickedRow.updated_at : null
          );
          if (parsed) {
            // Preserve a newer in-memory record (e.g., from a pagehide keepalive flush still persisting to Supabase)
            if (
              existingMem &&
              (existingMem.updatedAt > parsed.updatedAt ||
                (existingMem.updatedAt === parsed.updatedAt && existingMem.revision >= parsed.revision) ||
                (existingMem.revision > parsed.revision &&
                  existingMem.updatedAt >= parsed.updatedAt - 2_000))
            ) {
              return existingMem;
            }
            if (workspaceSyncRooms.size >= MAX_WORKSPACE_ROOMS) {
              const oldestKey = workspaceSyncRooms.keys().next().value;
              if (oldestKey) workspaceSyncRooms.delete(oldestKey);
            }
            workspaceSyncRooms.set(normalizedKey, parsed);
            return parsed;
          }
        }
      }
    } catch {
      // Fall back to in-memory / disk cache only if cloud DB is temporarily unreachable
    }

    if (existingMem) return existingMem;

    try {
      const filePath = getWorkspaceDiskPath(normalizedKey);
      if (!fs.existsSync(filePath)) return null;
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<WorkspaceSyncRecord>;
      if (!parsed || !parsed.workspace || typeof parsed.workspace !== 'object') {
        return null;
      }
      const hydrated: WorkspaceSyncRecord = {
        roomId: normalizedKey,
        workspace: parsed.workspace as Record<string, unknown>,
        revision: Math.max(1, Math.floor(Number(parsed.revision) || 1)),
        updatedAt: Math.max(0, Math.floor(Number(parsed.updatedAt) || Date.now())),
        lastModifiedByDevice:
          typeof parsed.lastModifiedByDevice === 'string'
            ? parsed.lastModifiedByDevice.slice(0, 80)
            : 'server_disk',
        deviceRevisions: new Map<string, number>(),
        recentActionIds: Array.isArray(parsed.recentActionIds)
          ? parsed.recentActionIds.filter((x): x is string => typeof x === 'string').slice(-60)
          : [],
      };
      workspaceSyncRooms.set(normalizedKey, hydrated);
      return hydrated;
    } catch {
      return null;
    }
  }

  async function persistWorkspaceToCloudAndDisk(
    record: WorkspaceSyncRecord,
    actionId: string,
    explicitDeletion = false
  ): Promise<void> {
    const normalizedKey = normalizeWorkspaceUserKey(record.roomId);
    const rowId = getWorkspaceCloudRowId(normalizedKey);
    const sbClient = getWorkspaceServerSupabaseClient();

    const cloudPayload = {
      version: 2,
      userKey: normalizedKey,
      revision: record.revision,
      updatedAt: record.updatedAt,
      deviceId: record.lastModifiedByDevice,
      actionId,
      explicitDeletion,
      workspace: record.workspace,
    };

    const { error } = await sbClient.from('live_scoreboards').upsert(
      {
        match_id: rowId,
        sport: WORKSPACE_CLOUD_SPORT,
        data: cloudPayload,
        updated_at: new Date(record.updatedAt).toISOString(),
      },
      { onConflict: 'match_id' }
    );

    // Best-effort local disk mirror alongside primary Supabase cloud database write
    try {
      await fs.promises.mkdir(WORKSPACE_STORE_DIR, { recursive: true });
      const filePath = getWorkspaceDiskPath(normalizedKey);
      const tmpPath = `${filePath}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      const serialized = JSON.stringify({
        roomId: normalizedKey,
        revision: record.revision,
        updatedAt: record.updatedAt,
        lastModifiedByDevice: record.lastModifiedByDevice,
        recentActionIds: record.recentActionIds.slice(-40),
        workspace: record.workspace,
      });
      await fs.promises.writeFile(tmpPath, serialized, 'utf8');
      await fs.promises.rename(tmpPath, filePath);
    } catch {
      // Disk mirror is secondary to Supabase cloud DB
    }

    if (error) {
      throw new Error(error.message || 'Supabase workspace write failed.');
    }
  }

  function enqueueSerializedWorkspacePersist(
    roomKey: string,
    actionId: string,
    explicitDeletion = false
  ): Promise<void> {
    const prev = workspaceWriteQueues.get(roomKey) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        const latest = workspaceSyncRooms.get(roomKey);
        if (!latest) return;
        await persistWorkspaceToCloudAndDisk(latest, actionId, explicitDeletion);
      });
    workspaceWriteQueues.set(roomKey, next);
    next.finally(() => {
      if (workspaceWriteQueues.get(roomKey) === next) {
        workspaceWriteQueues.delete(roomKey);
      }
    }).catch(() => {});
    return next;
  }

  app.get('/api/workspace-sync/:roomId/stream', async (req, res) => {
    const rawRoom = String(req.params.roomId || '').trim();
    if (!isValidWorkspaceKeyParam(rawRoom)) {
      res.status(400).json({ ok: false, error: 'Invalid room ID.' });
      return;
    }
    const roomKey = normalizeWorkspaceUserKey(rawRoom);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    req.socket?.setKeepAlive?.(true, 10_000);
    req.socket?.setNoDelay?.(true);
    res.flushHeaders?.();
    try {
      res.write('retry: 1500\n\n');
    } catch {
      // ignore
    }

    let subs = workspaceSyncSubscribers.get(roomKey);
    if (!subs) {
      subs = new Set();
      workspaceSyncSubscribers.set(roomKey, subs);
    }
    subs.add(res);

    emitSseEvent(res, 'connected', {
      roomId: roomKey,
      serverTime: Date.now(),
    });

    const current = await loadWorkspaceFromCloud(roomKey);
    if (current && !res.writableEnded && !res.destroyed) {
      emitSseEvent(res, 'workspace_snapshot', {
        roomId: current.roomId,
        revision: current.revision,
        updatedAt: current.updatedAt,
        deviceId: current.lastModifiedByDevice,
        workspace: current.workspace,
      });
    }

    const heartbeat = setInterval(() => {
      const ok = emitSseEvent(res, 'ping', {
        roomId: roomKey,
        ts: Date.now(),
      });
      if (!ok) {
        clearInterval(heartbeat);
      }
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const currentSubs = workspaceSyncSubscribers.get(roomKey);
      if (currentSubs) {
        currentSubs.delete(res);
        if (currentSubs.size === 0) {
          workspaceSyncSubscribers.delete(roomKey);
        }
      }
    });
  });

  app.get('/api/workspace-sync/:roomId', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawRoom = String(req.params.roomId || '').trim();
    if (!isValidWorkspaceKeyParam(rawRoom)) {
      res.status(400).json({ ok: false, error: 'Invalid room ID.' });
      return;
    }
    const roomKey = normalizeWorkspaceUserKey(rawRoom);
    const current = await loadWorkspaceFromCloud(roomKey);
    if (!current) {
      res.json({
        ok: true,
        exists: false,
        roomId: roomKey,
        revision: 0,
        updatedAt: 0,
        workspace: null,
        serverTime: Date.now(),
      });
      return;
    }

    res.json({
      ok: true,
      exists: true,
      roomId: current.roomId,
      revision: current.revision,
      updatedAt: current.updatedAt,
      deviceId: current.lastModifiedByDevice,
      workspace: current.workspace,
      serverTime: Date.now(),
    });
  });

  app.post('/api/workspace-sync/:roomId', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawRoom = String(req.params.roomId || '').trim();
    if (!isValidWorkspaceKeyParam(rawRoom)) {
      res.status(400).json({ ok: false, error: 'Invalid room ID.' });
      return;
    }
    const roomKey = normalizeWorkspaceUserKey(rawRoom);

    if (!hasValidWorkspaceWriteAccess(req, roomKey)) {
      res.status(403).json({ ok: false, error: 'Unauthorized workspace sync write.' });
      return;
    }

    let rawBody: unknown = req.body;
    if (typeof rawBody === 'string' && rawBody.trim()) {
      try {
        rawBody = JSON.parse(rawBody);
      } catch {
        rawBody = null;
      }
    }
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
      workspace?: Record<string, unknown>;
      deviceId?: string;
      actionId?: string;
      allowDestructiveReset?: boolean;
      explicitDeletion?: boolean;
    };

    const incoming = body?.workspace;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ ok: false, error: 'Workspace payload required.' });
      return;
    }

    const existing = await loadWorkspaceFromCloud(roomKey);
    const actionId =
      typeof body.actionId === 'string' && body.actionId.trim()
        ? body.actionId.trim().slice(0, 80)
        : `ws_${Date.now()}`;
    const deviceId =
      typeof body.deviceId === 'string' && body.deviceId.trim()
        ? body.deviceId.trim().slice(0, 80)
        : 'web_client';
    const allowEmptyOrDelete = Boolean(body.allowDestructiveReset || body.explicitDeletion);

    if (existing && existing.recentActionIds.includes(actionId)) {
      res.json({
        ok: true,
        deduplicated: true,
        roomId: roomKey,
        revision: existing.revision,
        updatedAt: existing.updatedAt,
        subscribers: workspaceSyncSubscribers.get(roomKey)?.size ?? 0,
        serverTime: Date.now(),
      });
      return;
    }

    // Protect existing cloud data from accidental empty wipe by an unhydrated device,
    // while allowing explicit tournament/team/match deletions and resets immediately.
    if (
      existing &&
      !allowEmptyOrDelete &&
      countWorkspaceEntities(existing.workspace) > 0 &&
      countWorkspaceEntities(incoming) === 0
    ) {
      res.json({
        ok: true,
        preservedExisting: true,
        roomId: roomKey,
        revision: existing.revision,
        updatedAt: existing.updatedAt,
        workspace: existing.workspace,
        subscribers: workspaceSyncSubscribers.get(roomKey)?.size ?? 0,
        serverTime: Date.now(),
      });
      return;
    }

    const incomingRev = Math.max(1, Math.floor(Number(incoming.revision) || 1));
    const incomingUpdatedAt = Math.max(0, Math.floor(Number(incoming.updatedAt) || 0));

    const existingTours = Array.isArray(existing?.workspace?.tournaments)
      ? (existing.workspace.tournaments as Array<Record<string, unknown>>).filter(
          (t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && typeof t.id === 'string')
        )
      : [];
    const incomingTours = Array.isArray(incoming.tournaments)
      ? (incoming.tournaments as Array<Record<string, unknown>>).filter(
          (t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && typeof t.id === 'string')
        )
      : [];
    const existingTourIdSet = new Set(existingTours.map((t) => String(t.id)));
    const incomingIntroducesNewTournament = incomingTours.some(
      (t) => !existingTourIdSet.has(String(t.id))
    );

    // CRITICAL STALE-WRITE GUARD:
    // Never let an older out-of-order HTTP request overwrite a newer tournament, match, or score,
    // while ALWAYS accepting writes that introduce a brand-new tournament!
    if (existing && !allowEmptyOrDelete && !incomingIntroducesNewTournament) {
      const lastDevRev = deviceId ? existing.deviceRevisions.get(deviceId) ?? 0 : 0;
      const isOlderFromSameDevice = Boolean(deviceId) && incomingRev < lastDevRev;
      const isStrictlyOlderRevisionAndTime =
        incomingRev < existing.revision &&
        (incomingUpdatedAt === 0 || incomingUpdatedAt <= existing.updatedAt + 2_000);
      const isStrictlyOlderTimestamp =
        incomingUpdatedAt > 0 &&
        existing.updatedAt > incomingUpdatedAt + 2_000 &&
        incomingRev <= existing.revision;
      const existingActiveTourMs = getServerActiveTournamentCreatedMs(existing.workspace);
      const incomingActiveTourMs = getServerActiveTournamentCreatedMs(incoming);
      const wouldRevertToOlderTournament =
        existingActiveTourMs > 0 &&
        incomingActiveTourMs > 0 &&
        incomingActiveTourMs < existingActiveTourMs &&
        (incomingUpdatedAt === 0 || incomingUpdatedAt <= existing.updatedAt + 5_000);

      if (
        isOlderFromSameDevice ||
        isStrictlyOlderRevisionAndTime ||
        isStrictlyOlderTimestamp ||
        wouldRevertToOlderTournament
      ) {
        res.json({
          ok: true,
          deduplicated: true,
          stale: true,
          roomId: roomKey,
          revision: existing.revision,
          updatedAt: existing.updatedAt,
          workspace: existing.workspace,
          subscribers: workspaceSyncSubscribers.get(roomKey)?.size ?? 0,
          serverTime: Date.now(),
        });
        return;
      }
    }

    // Non-destructive tournament preservation on normal saves:
    // Never silently drop pre-existing cloud tournaments unless `explicitDeletion` / `allowDestructiveReset` is true.
    let finalTournaments = incomingTours;
    if (existing && !allowEmptyOrDelete && existingTours.length > 0) {
      const incomingIdSet = new Set(incomingTours.map((t) => String(t.id)));
      const missingFromIncoming = existingTours.filter(
        (t) => !incomingIdSet.has(String(t.id))
      );
      if (missingFromIncoming.length > 0) {
        finalTournaments = [
          ...incomingTours,
          ...missingFromIncoming.map((t) =>
            incomingIntroducesNewTournament
              ? { ...t, isActive: false, status: 'expired' }
              : t
          ),
        ];
      }
    }

    const committedRevision = allowEmptyOrDelete
      ? Math.max(incomingRev, existing ? existing.revision + 1 : incomingRev)
      : existing
        ? Math.max(incomingRev, existing.revision + 1)
        : incomingRev;
    const nowTs = Math.max(
      Date.now(),
      incomingUpdatedAt,
      existing ? existing.updatedAt + 1 : 0
    );

    const committedWorkspace: Record<string, unknown> = {
      ...incoming,
      tournaments: finalTournaments,
      version: 2,
      uid: roomKey,
      revision: committedRevision,
      updatedAt: nowTs,
      lastModifiedByDevice: deviceId,
    };

    const recentIds = existing ? [...existing.recentActionIds, actionId].slice(-60) : [actionId];
    const nextDeviceRevisions = existing
      ? new Map(existing.deviceRevisions)
      : new Map<string, number>();
    if (deviceId) {
      const prevDevRev = body.allowDestructiveReset ? 0 : nextDeviceRevisions.get(deviceId) ?? 0;
      nextDeviceRevisions.set(deviceId, Math.max(prevDevRev, incomingRev));
    }
    const nextRecord: WorkspaceSyncRecord = {
      roomId: roomKey,
      workspace: committedWorkspace,
      revision: committedRevision,
      updatedAt: nowTs,
      lastModifiedByDevice: deviceId,
      deviceRevisions: nextDeviceRevisions,
      recentActionIds: recentIds,
    };

    if (!existing && workspaceSyncRooms.size >= MAX_WORKSPACE_ROOMS) {
      const oldestKey = workspaceSyncRooms.keys().next().value;
      if (oldestKey) workspaceSyncRooms.delete(oldestKey);
    }
    workspaceSyncRooms.set(roomKey, nextRecord);

    try {
      await enqueueSerializedWorkspacePersist(roomKey, actionId, allowEmptyOrDelete);
    } catch (cloudErr) {
      res.status(500).json({
        ok: false,
        error:
          cloudErr instanceof Error
            ? `Cloud workspace storage write failed: ${cloudErr.message}`
            : 'Cloud workspace storage write failed.',
      });
      return;
    }

    // Immediately broadcast full workspace update to all other devices listening on this ID
    const subs = workspaceSyncSubscribers.get(roomKey);
    let deliveredCount = 0;
    if (subs && subs.size > 0) {
      const eventPayload = {
        roomId: roomKey,
        revision: committedRevision,
        updatedAt: nowTs,
        deviceId,
        actionId,
        explicitDeletion: allowEmptyOrDelete,
        workspace: committedWorkspace,
      };
      for (const subRes of Array.from(subs)) {
        const sent = emitSseEvent(subRes, 'workspace_update', eventPayload);
        if (sent) {
          deliveredCount += 1;
        } else {
          subs.delete(subRes);
        }
      }
    }

    res.json({
      ok: true,
      deduplicated: false,
      roomId: roomKey,
      revision: committedRevision,
      updatedAt: nowTs,
      subscribers: deliveredCount,
      serverTime: Date.now(),
    });
  });

  // =========================================================================
  // 1. STRICT SINGLE-OWNER ADMIN AUTH ENDPOINTS (NO FIRST-RUN CLAIM)
  // =========================================================================
  app.get('/api/admin/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: true,
      claimed: true,
      requiresClaim: false,
      strictTripleAuth: true,
    });
  });

  app.get('/api/admin/gate-status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      authorized: hasValidOwnerGate(req),
    });
  });

  app.post('/api/admin/claim', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({
      ok: false,
      error: 'First-run admin setup is permanently disabled.',
    });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many attempts. Please wait and retry.' });
      return;
    }

    const client = typeof req.body?.client === 'string' ? req.body.client.trim() : '';
    const accessId = typeof req.body?.accessId === 'string' ? req.body.accessId.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (
      !accessId ||
      !password ||
      client.length > 64 ||
      accessId.length > 64 ||
      password.length > 128
    ) {
      res.status(400).json({
        ok: false,
        error: 'Admin ID and Password are required.',
      });
      return;
    }

    const validPair = verifyOwnerAdminPair(accessId, password);
    const validTriple = client ? verifyOwnerAdminTriple(client, accessId, password) : false;

    if (!validPair && !validTriple) {
      res.status(401).json({
        ok: false,
        error: 'Access denied. Invalid Owner Admin ID or Password.',
      });
      return;
    }

    resetRateLimit(ip);
    const overrides = getConfiguredOwnerOverrides();
    const resolvedClient = (client || overrides.client || 'STAREVENTLIVE').toUpperCase();
    const gateToken = issueSignedToken({
      role: 'owner_gate',
      loginId: accessId.toUpperCase(),
      assignedUser: resolvedClient,
    });
    const token = issueSignedToken({
      role: 'owner_admin',
      loginId: accessId.toUpperCase(),
      assignedUser: resolvedClient,
    });
    setOwnerGateCookie(res, gateToken);
    setOwnerAdminCookie(res, token);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, token });
  });

  app.get('/api/admin/session', (req, res) => {
    const bearer = extractBearerToken(req);
    const cookies = parseCookieHeader(req.headers.cookie);
    const candidate = bearer || cookies[OWNER_ADMIN_COOKIE] || '';
    const result = verifySignedToken(candidate, 'owner_admin');
    res.setHeader('Cache-Control', 'no-store');
    if (!result.valid) {
      res.status(401).json({ ok: false });
      return;
    }
    res.json({ ok: true, token: candidate });
  });

  app.get('/api/admin/verify', (req, res) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const token = extractBearerToken(req) || cookies[OWNER_ADMIN_COOKIE] || '';
    const result = verifySignedToken(token, 'owner_admin');
    res.setHeader('Cache-Control', 'no-store');
    if (!result.valid) {
      res.status(401).json({ ok: false });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const token = extractBearerToken(req) || cookies[OWNER_ADMIN_COOKIE] || '';
    const result = verifySignedToken(token, 'owner_admin');
    if (result.valid && result.jti) {
      revokedTokenIds.add(result.jti);
    }
    const gateCookie = cookies[OWNER_GATE_COOKIE];
    if (gateCookie) {
      const verifiedGate = verifySignedToken(gateCookie, 'owner_gate');
      if (verifiedGate.valid && verifiedGate.jti) {
        revokedTokenIds.add(verifiedGate.jti);
      }
    }
    clearOwnerGateCookie(res);
    clearOwnerAdminCookie(res);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // =========================================================================
  // 2. ADMIN-ONLY SCOREBOARD OVERLAY ACCOUNT MANAGEMENT (SCRYPT HASHED)
  // =========================================================================
  const requireOwnerAdmin: express.RequestHandler = (req, res, next) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const token = extractBearerToken(req) || cookies[OWNER_ADMIN_COOKIE] || '';
    const verified = verifySignedToken(token, 'owner_admin');
    if (!verified.valid) {
      res.status(401).json({ ok: false, error: 'Owner admin authentication required.' });
      return;
    }
    next();
  };

  app.post('/api/admin/change-password', requireOwnerAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({
      ok: false,
      error: 'Owner admin credentials are locked on the server.',
    });
  });

  app.get('/api/admin/overlay-accounts', requireOwnerAdmin, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const fsResult = await listFirestoreAccessAccountsServer();
    if (fsResult.configured) {
      if (fsResult.error) {
        res.status(502).json({
          ok: false,
          persistentStoreConfigured: true,
          error: fsResult.error,
        });
        return;
      }
      res.json({
        ok: true,
        persistentStoreConfigured: true,
        accounts: fsResult.accounts.map(serializeFirestoreAccessAccountToOverlayDTO),
      });
      return;
    }

    ensureOverlayAccountsLoaded();
    res.json({
      ok: true,
      persistentStoreConfigured: false,
      accounts: Array.from(overlayAccounts.values()).map(serializeOverlayAccount),
    });
  });

  app.post('/api/admin/overlay-accounts', requireOwnerAdmin, async (req, res) => {
    const loginId = sanitizeLoginId(req.body?.loginId);
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const assignedUser =
      typeof req.body?.assignedUser === 'string'
        ? req.body.assignedUser.trim().slice(0, 80)
        : '';
    const uid = sanitizeLoginId(req.body?.uid || loginId) || loginId;
    const permissions = sanitizeAccessPermissions(req.body?.permissions);
    const expiresAtMs =
      typeof req.body?.expiresAtMs === 'number' && Number.isFinite(req.body.expiresAtMs)
        ? req.body.expiresAtMs
        : null;

    if (loginId.length < 3) {
      res.status(400).json({
        ok: false,
        error: 'Login ID must be at least 3 characters (letters, numbers, - or _).',
      });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'Password must be between 4 and 128 characters.',
      });
      return;
    }

    const admin = await getServerFirestoreAdminAccess();
    if (!admin) {
      res.status(503).json({
        ok: false,
        code: 'PERSISTENT_DB_REQUIRED',
        error:
          'Connect your Owner Google account in the Admin Panel (or configure server Firebase service account credentials) so generated users are saved permanently to the database.',
      });
      return;
    }

    const existing = await getFirestoreAccessAccountAdmin(admin, loginId);
    if (existing) {
      res.status(409).json({ ok: false, error: `Login ID "${loginId}" already exists.` });
      return;
    }

    const { salt, hashHex } = hashPasswordPbkdf2Sha256(password);
    const nowIso = new Date().toISOString();
    const record: FirestoreAccessAccountDoc = {
      accessId: loginId,
      label: assignedUser || 'Authorized Operator',
      workspaceUid: uid,
      permissions,
      expiresAtMs,
      passwordSalt: salt,
      passwordHash: hashHex,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const writeRes = await writeFirestoreAccessAccountAdmin(admin, record, 'owner_admin_server');
    if (!writeRes.ok) {
      res.status(502).json({
        ok: false,
        error: writeRes.error || 'Failed to save user account permanently to Firestore.',
      });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      ok: true,
      persisted: true,
      account: serializeFirestoreAccessAccountToOverlayDTO(record),
    });
  });

  app.patch('/api/admin/overlay-accounts/:loginId', requireOwnerAdmin, async (req, res) => {
    const loginId = sanitizeLoginId(req.params.loginId);
    const admin = await getServerFirestoreAdminAccess();
    if (admin) {
      const existingFs = await getFirestoreAccessAccountAdmin(admin, loginId);
      if (!existingFs) {
        res.status(404).json({ ok: false, error: 'Account not found in database.' });
        return;
      }
      if (typeof req.body?.assignedUser === 'string') {
        existingFs.label = req.body.assignedUser.trim().slice(0, 80) || existingFs.label;
      }
      if (typeof req.body?.uid === 'string' && sanitizeLoginId(req.body.uid).length >= 3) {
        existingFs.workspaceUid = sanitizeLoginId(req.body.uid);
      }
      if (Array.isArray(req.body?.permissions)) {
        existingFs.permissions = sanitizeAccessPermissions(req.body.permissions);
      }
      if (req.body?.expiresAtMs === null) {
        existingFs.expiresAtMs = null;
      } else if (typeof req.body?.expiresAtMs === 'number' && Number.isFinite(req.body.expiresAtMs)) {
        existingFs.expiresAtMs = req.body.expiresAtMs;
      }
      if (typeof req.body?.isActive === 'boolean') {
        existingFs.isActive = req.body.isActive;
      }
      if (typeof req.body?.newPassword === 'string' && req.body.newPassword.trim().length > 0) {
        const nextPass = req.body.newPassword.trim();
        if (nextPass.length < 4 || nextPass.length > 128) {
          res.status(400).json({
            ok: false,
            error: 'New password must be between 4 and 128 characters.',
          });
          return;
        }
        const { salt, hashHex } = hashPasswordPbkdf2Sha256(nextPass);
        existingFs.passwordSalt = salt;
        existingFs.passwordHash = hashHex;
      }
      existingFs.updatedAt = new Date().toISOString();
      const writeRes = await writeFirestoreAccessAccountAdmin(admin, existingFs, 'owner_admin_server');
      if (!writeRes.ok) {
        res.status(502).json({
          ok: false,
          error: writeRes.error || 'Failed to update account in database.',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        persisted: true,
        account: serializeFirestoreAccessAccountToOverlayDTO(existingFs),
      });
      return;
    }

    ensureOverlayAccountsLoaded();
    const existing = overlayAccounts.get(loginId);
    if (!existing) {
      res.status(503).json({
        ok: false,
        code: 'PERSISTENT_DB_REQUIRED',
        error: 'Connect your Owner Google account in the Admin Panel to update accounts in Firebase.',
      });
      return;
    }

    if (typeof req.body?.assignedUser === 'string') {
      existing.assignedUser = req.body.assignedUser.trim().slice(0, 80) || existing.assignedUser;
    }
    if (typeof req.body?.uid === 'string' && sanitizeLoginId(req.body.uid).length >= 3) {
      existing.uid = sanitizeLoginId(req.body.uid);
    }
    if (typeof req.body?.isActive === 'boolean') {
      existing.isActive = req.body.isActive;
    }
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.trim().length > 0) {
      const nextPass = req.body.newPassword.trim();
      if (nextPass.length < 4 || nextPass.length > 128) {
        res.status(400).json({
          ok: false,
          error: 'New password must be between 4 and 128 characters.',
        });
        return;
      }
      const { salt, hashHex } = hashPasswordScrypt(nextPass);
      existing.salt = salt;
      existing.hashHex = hashHex;
    }
    existing.updatedAt = new Date().toISOString();
    overlayAccounts.set(loginId, existing);
    persistOverlayAccountsToDisk();

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, account: serializeOverlayAccount(existing) });
  });

  app.delete('/api/admin/overlay-accounts/:loginId', requireOwnerAdmin, async (req, res) => {
    const loginId = sanitizeLoginId(req.params.loginId);
    const admin = await getServerFirestoreAdminAccess();
    if (admin) {
      const delRes = await deleteFirestoreAccessAccountAdmin(admin, loginId);
      if (!delRes.ok) {
        res.status(502).json({
          ok: false,
          error: delRes.error || 'Failed to delete account from database.',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, persisted: true });
      return;
    }

    ensureOverlayAccountsLoaded();
    if (!overlayAccounts.delete(loginId)) {
      res.status(503).json({
        ok: false,
        code: 'PERSISTENT_DB_REQUIRED',
        error: 'Connect your Owner Google account in the Admin Panel to delete accounts from Firebase.',
      });
      return;
    }
    persistOverlayAccountsToDisk();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // =========================================================================
  // 2B. MAIN ADMIN SUPABASE AUTH USER CREATION & MANAGEMENT
  //     Strictly requires verified owner_admin Bearer token on EVERY request.
  //     Uses Supabase Edge Function (if configured) or server-side Admin API.
  // =========================================================================
  const respondMissingSupabaseAdminConfig = (res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(503).json({
      ok: false,
      configRequired: true,
      error:
        'Server-side Supabase Admin credentials are not configured yet. Add SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_EDGE_FUNCTION_URL + ADMIN_EDGE_SECRET) in server Secrets.',
    });
  };

  app.get('/api/admin/users', requireOwnerAdmin, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const edgeResult = await invokeAdminUsersEdgeFunction({ action: 'list' });
      if (edgeResult) {
        res.status(edgeResult.status).json(edgeResult.data);
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      if (!supabaseAdmin) {
        respondMissingSupabaseAdminConfig(res);
        return;
      }

      const { data, error } = await supabaseAdmin.auth.admin.listUsers({
        page: 1,
        perPage: 200,
      });
      if (error) {
        res.status(500).json({ ok: false, error: error.message });
        return;
      }

      const authUsers = data?.users ?? [];
      const [profilesRes, rolesRes] = await Promise.all([
        supabaseAdmin.from('profiles').select('id, uid, full_name, is_active'),
        supabaseAdmin.from('user_roles').select('user_id, role'),
      ]);

      const profileMap = new Map<
        string,
        { uid?: string; full_name?: string; is_active?: boolean }
      >();
      if (!profilesRes.error && Array.isArray(profilesRes.data)) {
        for (const p of profilesRes.data) {
          profileMap.set(String(p.id), p);
        }
      }

      const roleMap = new Map<string, string>();
      if (!rolesRes.error && Array.isArray(rolesRes.data)) {
        for (const r of rolesRes.data) {
          roleMap.set(String(r.user_id), String(r.role));
        }
      }

      const users = authUsers.map((u) => {
        const prof = profileMap.get(u.id);
        const role =
          roleMap.get(u.id) ||
          (typeof u.user_metadata?.role === 'string' ? u.user_metadata.role : 'operator');
        const banned = isSupabaseUserBanned(
          (u as { banned_until?: string | null }).banned_until
        );
        const metaActive = u.user_metadata?.is_active !== false;
        const profileActive = prof?.is_active !== false;

        return {
          userId: u.id,
          email: u.email || '',
          workspaceUid: deriveWorkspaceUid(
            u.id,
            prof?.uid || (typeof u.user_metadata?.uid === 'string' ? u.user_metadata.uid : null)
          ),
          role,
          isActive: !banned && metaActive && profileActive,
          createdAt: u.created_at,
          lastSignInAt: u.last_sign_in_at || null,
        };
      });

      res.json({ ok: true, users });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load Supabase users.',
      });
    }
  });

  app.post('/api/admin/users', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      res.status(400).json({ ok: false, error: 'Please enter a valid Login ID (Email).' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'Password must be between 8 and 128 characters.',
      });
      return;
    }

    try {
      const edgeResult = await invokeAdminUsersEdgeFunction({
        action: 'create',
        email,
        password,
      });
      if (edgeResult) {
        res.status(edgeResult.status).json(edgeResult.data);
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      if (!supabaseAdmin) {
        respondMissingSupabaseAdminConfig(res);
        return;
      }

      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          role: 'operator',
          is_active: true,
        },
      });

      if (createErr || !created?.user) {
        res.status(400).json({
          ok: false,
          error: createErr?.message || 'Failed to create user in Supabase Authentication.',
        });
        return;
      }

      const userId = created.user.id;
      const workspaceUid = deriveWorkspaceUid(userId);
      const displayName = email.split('@')[0] || 'Tournament User';

      await supabaseAdmin.auth.admin.updateUserById(userId, {
        user_metadata: {
          role: 'operator',
          uid: workspaceUid,
          is_active: true,
        },
      });

      await supabaseAdmin.from('profiles').upsert(
        {
          id: userId,
          uid: workspaceUid,
          full_name: displayName,
          email,
          is_active: true,
        },
        { onConflict: 'id' }
      );

      await supabaseAdmin.from('user_roles').upsert(
        {
          user_id: userId,
          role: 'operator',
        },
        { onConflict: 'user_id' }
      );

      res.status(201).json({
        ok: true,
        user: {
          userId,
          email,
          workspaceUid,
          role: 'operator',
          isActive: true,
          createdAt: created.user.created_at,
          lastSignInAt: null,
        },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to create user.',
      });
    }
  });

  app.patch('/api/admin/users/:userId/reset-password', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = typeof req.params.userId === 'string' ? req.params.userId.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!UUID_REGEX.test(userId)) {
      res.status(400).json({ ok: false, error: 'Invalid User ID.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'New password must be between 8 and 128 characters.',
      });
      return;
    }

    try {
      const edgeResult = await invokeAdminUsersEdgeFunction({
        action: 'reset_password',
        userId,
        password,
      });
      if (edgeResult) {
        res.status(edgeResult.status).json(edgeResult.data);
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      if (!supabaseAdmin) {
        respondMissingSupabaseAdminConfig(res);
        return;
      }

      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password,
      });
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to reset user password.',
      });
    }
  });

  app.patch('/api/admin/users/:userId/status', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = typeof req.params.userId === 'string' ? req.params.userId.trim() : '';
    if (!UUID_REGEX.test(userId)) {
      res.status(400).json({ ok: false, error: 'Invalid User ID.' });
      return;
    }
    if (typeof req.body?.isActive !== 'boolean') {
      res.status(400).json({ ok: false, error: 'isActive boolean flag is required.' });
      return;
    }
    const isActive = req.body.isActive;

    try {
      const edgeResult = await invokeAdminUsersEdgeFunction({
        action: 'set_status',
        userId,
        isActive,
      });
      if (edgeResult) {
        res.status(edgeResult.status).json(edgeResult.data);
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      if (!supabaseAdmin) {
        respondMissingSupabaseAdminConfig(res);
        return;
      }

      const { data: roleRow } = await supabaseAdmin
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle();
      if (roleRow?.role === 'owner_admin' && !isActive) {
        res.status(400).json({ ok: false, error: 'Cannot deactivate a Main Admin account.' });
        return;
      }

      const { data: existingUser } = await supabaseAdmin.auth.admin.getUserById(userId);
      const currentMeta = existingUser?.user?.user_metadata ?? {};

      const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        ban_duration: isActive ? 'none' : '876000h',
        user_metadata: {
          ...currentMeta,
          is_active: isActive,
        },
      });
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }

      await supabaseAdmin
        .from('profiles')
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq('id', userId);

      res.json({ ok: true, isActive });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update user account status.',
      });
    }
  });

  app.delete('/api/admin/users/:userId', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = typeof req.params.userId === 'string' ? req.params.userId.trim() : '';
    if (!UUID_REGEX.test(userId)) {
      res.status(400).json({ ok: false, error: 'Invalid User ID.' });
      return;
    }

    try {
      const edgeResult = await invokeAdminUsersEdgeFunction({
        action: 'delete',
        userId,
      });
      if (edgeResult) {
        res.status(edgeResult.status).json(edgeResult.data);
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      if (!supabaseAdmin) {
        respondMissingSupabaseAdminConfig(res);
        return;
      }

      const { data: roleRow } = await supabaseAdmin
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle();
      if (roleRow?.role === 'owner_admin') {
        res.status(400).json({ ok: false, error: 'Cannot delete a Main Admin account.' });
        return;
      }

      const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to delete user.',
      });
    }
  });

  // =========================================================================
  // 3. SEPARATE SCOREBOARD OVERLAY CONTROL AUTH (PRIVATE CONTROLLER GATE)
  // =========================================================================
  app.get('/api/overlay-auth/status', (_req, res) => {
    ensureOverlayAccountsLoaded();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      hasOverlayAccounts: overlayAccounts.size > 0,
      ownerPasscodeConfigured: true,
    });
  });

  app.post('/api/overlay-auth/login', async (req, res) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many login attempts. Please wait.' });
      return;
    }

    const loginId = sanitizeLoginId(req.body?.loginId);
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!loginId || !password) {
      res.status(400).json({ ok: false, error: 'Please enter both Login ID and Password.' });
      return;
    }

    // 1. Check persistent Firebase Firestore Access Accounts first
    const firestoreAccount = await fetchFirestoreAccessAccount(loginId);
    if (firestoreAccount) {
      if (!verifyPbkdf2Sha256Password(password, firestoreAccount.passwordSalt, firestoreAccount.passwordHash)) {
        res.status(401).json({ ok: false, error: 'Invalid Login ID or Password.' });
        return;
      }
      if (!firestoreAccount.isActive) {
        res.status(403).json({
          ok: false,
          error: 'This Scoreboard Overlay Control account has been deactivated.',
        });
        return;
      }
      if (
        typeof firestoreAccount.expiresAtMs === 'number' &&
        firestoreAccount.expiresAtMs <= Date.now()
      ) {
        res.status(403).json({
          ok: false,
          error: 'This Scoreboard Overlay Control account validity has expired.',
        });
        return;
      }
      resetRateLimit(ip);
      const canonicalUid = sanitizeCustomerId(
        firestoreAccount.workspaceUid || firestoreAccount.accessId
      );
      const token = issueSignedToken({
        role: 'overlay_controller',
        loginId: firestoreAccount.accessId,
        assignedUser: firestoreAccount.label || canonicalUid,
        uid: canonicalUid,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        token,
        account: serializeFirestoreAccessAccountToOverlayDTO(firestoreAccount),
      });
      return;
    }

    // 1.5. Legacy RAM overlay accounts fallback (if any exist)
    ensureOverlayAccountsLoaded();
    const account = overlayAccounts.get(loginId);
    if (account) {
      if (!account.isActive) {
        res.status(403).json({
          ok: false,
          error: 'This Scoreboard Overlay Control account has been deactivated.',
        });
        return;
      }
      if (!verifyScryptPassword(password, account)) {
        res.status(401).json({ ok: false, error: 'Invalid Login ID or Password.' });
        return;
      }
      resetRateLimit(ip);
      const token = issueSignedToken({
        role: 'overlay_controller',
        loginId: account.loginId,
        assignedUser: account.assignedUser,
        uid: account.uid,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        token,
        account: serializeOverlayAccount(account),
      });
      return;
    }

    // 2. Allow exact locked Owner Access ID + Password
    if (verifyOwnerAdminPair(loginId, password)) {
      resetRateLimit(ip);
      const token = issueSignedToken({
        role: 'overlay_controller',
        loginId,
        assignedUser: 'Star Event Live Owner',
        uid: loginId,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        token,
        account: {
          loginId,
          assignedUser: 'Star Event Live Owner',
          uid: loginId,
          isActive: true,
        },
      });
      return;
    }

    res.status(401).json({
      ok: false,
      error: 'Authorized Access Only — Invalid Login ID or Password.',
    });
  });

  app.get('/api/overlay-auth/verify', (req, res) => {
    const token = extractBearerToken(req);
    const verified = verifySignedToken(token, 'overlay_controller');
    res.setHeader('Cache-Control', 'no-store');
    if (!verified.valid) {
      res.status(401).json({ ok: false });
      return;
    }
    res.json({
      ok: true,
      loginId: verified.loginId,
      assignedUser: verified.assignedUser,
      uid: verified.uid,
    });
  });

  app.post('/api/overlay-auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const verified = verifySignedToken(token, 'overlay_controller');
    if (verified.valid && verified.jti) {
      revokedTokenIds.add(verified.jti);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // =========================================================================
  // 4. SERVER-VERIFIED CUSTOMER AUTH (SIGNUP + LOGIN)
  //    Issues signed HttpOnly session cookie + in-memory Bearer token.
  // =========================================================================
  app.post('/api/customer-auth/signup', (req, res) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many attempts. Please wait and try again.' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    const mode = req.body?.mode === 'mobile' ? 'mobile' : req.body?.mode === 'gmail' ? 'gmail' : '';
    const rawIdentifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!mode) {
      res.status(400).json({ ok: false, error: 'Choose Mobile Number or Gmail ID to sign up.' });
      return;
    }
    if (rawName.length < 2) {
      res.status(400).json({ ok: false, error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ ok: false, error: 'Password must be between 6 and 128 characters.' });
      return;
    }

    let normalizedIdentifier = '';
    if (mode === 'mobile') {
      const mobile = normalizeMobileSignupIdentifier(rawIdentifier);
      if (!mobile) {
        res.status(400).json({
          ok: false,
          error: 'Please enter a valid 10-digit Mobile Number.',
        });
        return;
      }
      normalizedIdentifier = mobile;
    } else {
      const email = normalizeGmailSignupIdentifier(rawIdentifier);
      if (!email) {
        res.status(400).json({
          ok: false,
          error: 'Please enter a valid Gmail ID (e.g. yourname@gmail.com).',
        });
        return;
      }
      normalizedIdentifier = email;
    }

    ensureRegisteredUsersLoaded();
    const lookupKey = computeRegisteredUserLookupKey(mode, normalizedIdentifier);

    const existingInMemory = registeredUsersByLookup.get(lookupKey);
    const existingInVault = readSignedRegisteredVaultCookie(req).find(
      (r) => r.lookupKey === lookupKey
    );
    if (existingInMemory || existingInVault) {
      res.status(409).json({
        ok: false,
        error:
          mode === 'mobile'
            ? 'This Mobile Number is already registered. Please switch to Login.'
            : 'This Gmail ID is already registered. Please switch to Login.',
      });
      return;
    }

    let candidateAccessId =
      mode === 'mobile'
        ? `STAR-${normalizedIdentifier.slice(-6)}`
        : `STAR-${lookupKey.slice(4, 10)}`;
    if (registeredUsersByAccessId.has(candidateAccessId)) {
      candidateAccessId = `STAR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    }

    const { salt, hashHex } = hashPasswordScrypt(password);
    const nowIso = new Date().toISOString();
    const record: RegisteredUserRecord = {
      lookupKey,
      accessId: candidateAccessId,
      displayName: rawName,
      loginType: mode,
      salt,
      hashHex,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    indexRegisteredUser(record);
    persistRegisteredUsersToDisk();
    writeSignedRegisteredVaultCookie(req, res, record);
    resetRateLimit(ip);

    res.status(201).json({
      ok: true,
      accessId: record.accessId,
      loginIdentifier: normalizedIdentifier,
      loginType: mode,
      displayName: record.displayName,
    });
  });

  app.post('/api/customer-auth/login', async (req, res) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many login attempts. Please wait.' });
      return;
    }

    const loginId = typeof req.body?.loginId === 'string' ? req.body.loginId.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    res.setHeader('Cache-Control', 'no-store');

    if (!loginId || !password || /[*%]/.test(loginId)) {
      res.status(400).json({ ok: false, error: 'Valid Login ID and Password are required.' });
      return;
    }

    // 1. Check strict single Owner Admin Access ID + Password pair on the server
    if (verifyOwnerAdminPair(loginId, password)) {
      resetRateLimit(ip);
      const canonicalUid = sanitizeCustomerId(loginId);
      const overrides = getConfiguredOwnerOverrides();
      const ownerLabel = overrides.client || 'Owner Admin';

      const customerToken = issueSignedToken({
        role: 'customer_session',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: ownerLabel,
      });
      const ownerGateToken = issueSignedToken({
        role: 'owner_gate',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: ownerLabel,
      });
      const ownerAdminToken = issueSignedToken({
        role: 'owner_admin',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: ownerLabel,
      });

      setCustomerSessionCookie(res, customerToken);
      setOwnerGateCookie(res, ownerGateToken);
      setOwnerAdminCookie(res, ownerAdminToken);
      res.json({
        ok: true,
        token: customerToken,
        customerId: canonicalUid,
        label: ownerLabel,
        isOwnerAccount: true,
        ownerGateToken,
      });
      return;
    }

    // 1.5. Check server-side scrypt-hashed Overlay Accounts (works even when Supabase is unavailable)
    ensureOverlayAccountsLoaded();
    const normalizedOverlayId = sanitizeLoginId(loginId);
    const serverOverlayAccount = normalizedOverlayId
      ? overlayAccounts.get(normalizedOverlayId)
      : undefined;
    if (serverOverlayAccount) {
      if (!serverOverlayAccount.isActive) {
        clearOwnerGateCookie(res);
        res.status(403).json({ ok: false, error: 'This account is inactive.' });
        return;
      }
      if (!verifyScryptPassword(password, serverOverlayAccount)) {
        clearOwnerGateCookie(res);
        res.status(401).json({ ok: false, error: 'Invalid Login ID or Password.' });
        return;
      }

      resetRateLimit(ip);
      const canonicalUid = sanitizeCustomerId(serverOverlayAccount.uid || serverOverlayAccount.loginId);
      const label = serverOverlayAccount.assignedUser || canonicalUid;
      const token = issueSignedToken({
        role: 'customer_session',
        uid: canonicalUid,
        loginId: serverOverlayAccount.loginId,
        assignedUser: label,
      });
      clearOwnerGateCookie(res);
      setCustomerSessionCookie(res, token);
      res.json({
        ok: true,
        token,
        customerId: canonicalUid,
        label,
        isOwnerAccount: false,
      });
      return;
    }

    // 1.6. Check self-service Registered Users (Mobile Number / Gmail ID / Access ID)
    const registeredUser = findRegisteredUserForLogin(req, loginId);
    if (registeredUser) {
      if (!registeredUser.isActive) {
        clearOwnerGateCookie(res);
        res.status(403).json({ ok: false, error: 'This account is inactive.' });
        return;
      }
      if (!verifyScryptPassword(password, registeredUser)) {
        clearOwnerGateCookie(res);
        res.status(401).json({ ok: false, error: 'Invalid Mobile Number, Gmail ID, or Password.' });
        return;
      }

      resetRateLimit(ip);
      const canonicalUid = sanitizeCustomerId(registeredUser.accessId);
      const label = registeredUser.displayName || canonicalUid;
      const emailForToken =
        registeredUser.loginType === 'gmail' && loginId.includes('@')
          ? loginId.trim().toLowerCase()
          : undefined;
      const token = issueSignedToken({
        role: 'customer_session',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: label,
        email: emailForToken,
      });
      clearOwnerGateCookie(res);
      setCustomerSessionCookie(res, token);
      res.json({
        ok: true,
        token,
        customerId: canonicalUid,
        label,
        email: emailForToken,
        isOwnerAccount: false,
      });
      return;
    }

    // 1.70. Check server-side PBKDF2-SHA256 hashed static Access Accounts
    const normalizedStaticId = loginId.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    const staticAccount = Object.prototype.hasOwnProperty.call(
      STATIC_ACCESS_ACCOUNTS,
      normalizedStaticId
    )
      ? STATIC_ACCESS_ACCOUNTS[normalizedStaticId]
      : undefined;
    if (staticAccount) {
      if (!verifyPbkdf2Sha256Password(password, staticAccount.passwordSalt, staticAccount.passwordHash)) {
        clearOwnerGateCookie(res);
        res.status(401).json({ ok: false, error: 'Invalid Login ID or Password.' });
        return;
      }
      if (!staticAccount.isActive) {
        clearOwnerGateCookie(res);
        res.status(403).json({ ok: false, error: 'This account is inactive.' });
        return;
      }

      resetRateLimit(ip);
      const canonicalUid = sanitizeCustomerId(staticAccount.accessId);
      const label = staticAccount.label || canonicalUid;
      const token = issueSignedToken({
        role: 'customer_session',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: label,
      });
      clearOwnerGateCookie(res);
      setCustomerSessionCookie(res, token);
      res.json({
        ok: true,
        token,
        customerId: canonicalUid,
        label,
        isOwnerAccount: false,
      });
      return;
    }

    // 1.75. Check persistent Firebase Firestore Access Accounts (PBKDF2-SHA256 verified on server)
    const firestoreAccount = await fetchFirestoreAccessAccount(loginId);
    if (firestoreAccount) {
      if (!verifyPbkdf2Sha256Password(password, firestoreAccount.passwordSalt, firestoreAccount.passwordHash)) {
        clearOwnerGateCookie(res);
        res.status(401).json({ ok: false, error: 'Invalid Login ID or Password.' });
        return;
      }
      if (!firestoreAccount.isActive) {
        clearOwnerGateCookie(res);
        res.status(403).json({ ok: false, error: 'This account is inactive.' });
        return;
      }
      if (
        typeof firestoreAccount.expiresAtMs === 'number' &&
        firestoreAccount.expiresAtMs <= Date.now()
      ) {
        clearOwnerGateCookie(res);
        res.status(403).json({ ok: false, error: 'This account validity has expired.' });
        return;
      }

      resetRateLimit(ip);
      const canonicalUid = sanitizeCustomerId(
        firestoreAccount.workspaceUid || firestoreAccount.accessId
      );
      const label = firestoreAccount.label || canonicalUid;
      const token = issueSignedToken({
        role: 'customer_session',
        uid: canonicalUid,
        loginId: firestoreAccount.accessId,
        assignedUser: label,
      });
      clearOwnerGateCookie(res);
      setCustomerSessionCookie(res, token);
      res.json({
        ok: true,
        token,
        customerId: canonicalUid,
        label,
        isOwnerAccount: false,
      });
      return;
    }

    try {
      const sbClient =
        getSupabaseAdminClient() ||
        createClient(getServerSupabaseUrl(), getServerSupabasePublicAnonKey(), {
          auth: { autoRefreshToken: false, persistSession: false },
        });

      const escaped = loginId.replace(/[\\%_]/g, (ch: string) => `\\${ch}`);
      const { data, error } = await sbClient
        .from('overlay_access_keys')
        .select('access_id, password, label, is_active')
        .ilike('access_id', escaped);

      if (error) {
        clearOwnerGateCookie(res);
        const errText = String(error.message || '').toLowerCase();
        if (errText.includes('exceed_egress_quota') || errText.includes('restricted')) {
          res.status(401).json({
            ok: false,
            error:
              'Invalid Login ID or Password. You can also sign in with Google below, or create/activate this ID in Admin Panel.',
          });
          return;
        }
        res.status(401).json({
          ok: false,
          error: 'Invalid Login ID or Password.',
        });
        return;
      }

      if (!Array.isArray(data) || data.length === 0) {
        clearOwnerGateCookie(res);
        res.status(401).json({ ok: false, error: 'Invalid Login ID or Password.' });
        return;
      }

      const exactRow = data.find(
        (r) =>
          String(r.access_id || '').trim().toLowerCase() === loginId.toLowerCase() &&
          timingSafeTextEqual(String(r.password || '').trim(), password)
      );

      if (!exactRow) {
        clearOwnerGateCookie(res);
        res.status(401).json({ ok: false, error: 'Invalid Login ID or Password.' });
        return;
      }
      if (exactRow.is_active !== true) {
        clearOwnerGateCookie(res);
        res.status(403).json({ ok: false, error: 'This account is inactive.' });
        return;
      }

      resetRateLimit(ip);
      const canonicalUid = sanitizeCustomerId(exactRow.access_id);
      const label = typeof exactRow.label === 'string' && exactRow.label.trim()
        ? exactRow.label.trim()
        : canonicalUid;

      const token = issueSignedToken({
        role: 'customer_session',
        uid: canonicalUid,
        loginId: canonicalUid,
        assignedUser: label,
      });
      clearOwnerGateCookie(res);
      setCustomerSessionCookie(res, token);
      res.json({
        ok: true,
        token,
        customerId: canonicalUid,
        label,
        isOwnerAccount: false,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Could not verify customer session.' });
    }
  });

  app.get('/api/customer-auth/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const customer = await resolveAuthenticatedCustomer(req, false);
    if (!customer) {
      res.json({ ok: true, authenticated: false });
      return;
    }
    const emailLower =
      customer.customerEmail &&
      customer.customerEmail !== 'customer@starevent.live' &&
      customer.customerEmail.includes('@')
        ? customer.customerEmail.trim().toLowerCase()
        : undefined;
    const normalizedUserKey = normalizeWorkspaceUserKey(emailLower || customer.customerId);
    res.json({
      ok: true,
      authenticated: true,
      customerId: customer.customerId,
      normalizedUserKey,
      email: emailLower,
      label: customer.customerName,
      isOwnerAccount: hasValidOwnerGate(req),
      authSource: customer.authSource,
    });
  });

  app.post('/api/customer-auth/sync-supabase', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const customer = await resolveAuthenticatedCustomer(req, false);
    if (!customer || customer.authSource !== 'supabase_jwt') {
      res.status(401).json({ ok: false, error: 'Valid Supabase authentication token required.' });
      return;
    }
    const emailLower =
      customer.customerEmail && customer.customerEmail.includes('@')
        ? customer.customerEmail.trim().toLowerCase()
        : undefined;
    const token = issueSignedToken({
      role: 'customer_session',
      uid: customer.customerId,
      loginId: customer.customerId,
      assignedUser: customer.customerName,
      email: emailLower,
    });
    setCustomerSessionCookie(res, token);
    res.json({
      ok: true,
      token,
      customerId: customer.customerId,
      normalizedUserKey: normalizeWorkspaceUserKey(emailLower || customer.customerId),
      email: emailLower,
      label: customer.customerName,
    });
  });

  app.post('/api/customer-auth/sync-firebase', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const bearer = extractBearerToken(req);
    const fbApiKey = getFirebasePublicWebApiKey();
    if (!bearer || !fbApiKey) {
      res.status(401).json({ ok: false, error: 'Valid Firebase authentication token required.' });
      return;
    }

    try {
      const fbRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: bearer }),
        }
      );
      if (!fbRes.ok) {
        res.status(401).json({ ok: false, error: 'Firebase session could not be verified.' });
        return;
      }
      const fbJson = (await fbRes.json().catch(() => null)) as {
        users?: Array<{
          localId?: string;
          email?: string;
          emailVerified?: boolean;
          displayName?: string;
          disabled?: boolean;
        }>;
      } | null;
      const fbUser = Array.isArray(fbJson?.users) ? fbJson.users[0] : null;
      if (!fbUser?.localId || fbUser.disabled || fbUser.emailVerified !== true) {
        res.status(401).json({
          ok: false,
          error: 'Verified Google account is required to sign in.',
        });
        return;
      }

      const emailLower =
        typeof fbUser.email === 'string' && fbUser.email.includes('@')
          ? fbUser.email.trim().toLowerCase()
          : undefined;
      const customerId = sanitizeCustomerId(`FB_${fbUser.localId.slice(0, 24)}`);
      const label = fbUser.displayName || emailLower || customerId;
      const isOwner = Boolean(emailLower && BOOTSTRAPPED_OWNER_ADMIN_EMAILS.has(emailLower));

      const token = issueSignedToken({
        role: 'customer_session',
        uid: customerId,
        loginId: customerId,
        assignedUser: label,
        email: emailLower,
      });
      setCustomerSessionCookie(res, token);

      let ownerGateToken = '';
      if (isOwner) {
        ownerGateToken = issueSignedToken({
          role: 'owner_gate',
          uid: customerId,
          loginId: customerId,
          assignedUser: label,
          email: emailLower,
        });
        const ownerAdminToken = issueSignedToken({
          role: 'owner_admin',
          uid: customerId,
          loginId: customerId,
          assignedUser: label,
          email: emailLower,
        });
        setOwnerGateCookie(res, ownerGateToken);
        setOwnerAdminCookie(res, ownerAdminToken);
      } else {
        clearOwnerGateCookie(res);
      }

      res.json({
        ok: true,
        token,
        customerId,
        normalizedUserKey: normalizeWorkspaceUserKey(emailLower || customerId),
        email: emailLower,
        label,
        isOwnerAccount: isOwner,
        ownerGateToken: isOwner ? ownerGateToken : undefined,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Could not verify Google sign-in right now.' });
    }
  });

  app.post('/api/customer-auth/logout', (req, res) => {
    const bearer = extractBearerToken(req);
    const cookies = parseCookieHeader(req.headers.cookie);
    for (const candidate of [bearer, cookies[CUSTOMER_SESSION_COOKIE]]) {
      if (!candidate) continue;
      const verified = verifySignedToken(candidate, 'customer_session');
      if (verified.valid && verified.jti) {
        revokedTokenIds.add(verified.jti);
      }
    }
    const gateCookie = cookies[OWNER_GATE_COOKIE];
    if (gateCookie) {
      const verifiedGate = verifySignedToken(gateCookie, 'owner_gate');
      if (verifiedGate.valid && verifiedGate.jti) {
        revokedTokenIds.add(verifiedGate.jti);
      }
    }
    clearCustomerSessionCookie(res);
    clearOwnerGateCookie(res);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // =========================================================================
  // 5. CASHFREE PRODUCTION PAYMENT & SERVER-SIDE UNLOCK ENDPOINTS
  //    - Fixed server-side prices: WorldCup ₹149 INR, Lightning Premier ₹79 INR.
  //    - Zero UTR/manual client unlocking. Zero sandbox/demo bypasses.
  // =========================================================================
  app.get('/api/payments/worldcup/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const customer = await resolveAuthenticatedCustomer(req, false);
    if (!customer) {
      res.status(401).json({
        ok: false,
        unlocked: false,
        unlockedThemes: { worldcup: false, 'lightning-pro': false },
        error: 'Customer authentication required.',
      });
      return;
    }

    const { unlockedThemes, records } = await getCustomerThemeEntitlements(
      getSupabaseAdminClient(),
      customer.customerId
    );
    const wcRec = records.worldcup;
    const wcUnlocked = unlockedThemes.worldcup;

    const buildThemeDetail = (themeId: PaidThemeId) => {
      const rec = records[themeId];
      const active = unlockedThemes[themeId];
      return {
        unlocked: active,
        grantSource: active ? rec?.grant_source ?? null : null,
        orderId: active ? rec?.order_id ?? null : null,
        cfPaymentId: active ? rec?.cf_payment_id ?? null : null,
        unlockedAt: active ? rec?.unlocked_at ?? null : null,
        expiresAt: active ? rec?.expires_at ?? null : null,
      };
    };

    res.json({
      ok: true,
      unlocked: wcUnlocked,
      unlockedThemes,
      themeEntitlements: {
        worldcup: buildThemeDetail('worldcup'),
        'lightning-pro': buildThemeDetail('lightning-pro'),
      },
      customerId: customer.customerId,
      productName: WORLDCUP_PRODUCT_NAME,
      amount: WORLDCUP_FIXED_AMOUNT_INR,
      currency: WORLDCUP_FIXED_CURRENCY,
      razorpayConfigured: Boolean(getRazorpayConfig()),
      grantSource: wcUnlocked ? wcRec?.grant_source ?? null : null,
      orderId: wcUnlocked ? wcRec?.order_id ?? null : null,
      cfPaymentId: wcUnlocked ? wcRec?.cf_payment_id ?? null : null,
      unlockedAt: wcUnlocked ? wcRec?.unlocked_at ?? null : null,
      expiresAt: wcUnlocked ? wcRec?.expires_at ?? null : null,
    });
  });

  // Read-only server entitlement check for OBS / vMix Standalone Overlay rendering
  app.get('/api/payments/worldcup/entitlement/:uid', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const uid = sanitizeCustomerId(req.params.uid);
    if (!uid) {
      res.status(400).json({
        ok: false,
        unlocked: false,
        unlockedThemes: { worldcup: false, 'lightning-pro': false },
      });
      return;
    }
    const { unlockedThemes } = await getCustomerThemeEntitlements(
      getSupabaseAdminClient(),
      uid
    );
    res.json({
      ok: true,
      uid,
      unlocked: unlockedThemes.worldcup,
      unlockedThemes,
    });
  });

  app.post('/api/payments/worldcup/create-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          error: 'Please sign in again to initiate Cashfree payment.',
        });
        return;
      }

      const product = resolvePaidThemeProduct(req.body?.themeId ?? 'worldcup');
      if (!product) {
        res.status(400).json({
          ok: false,
          error: 'Unknown scoreboard theme product requested.',
        });
        return;
      }

      // Strictly reject any tampered amount or currency supplied by the client
      if (
        req.body &&
        req.body.amount !== undefined &&
        Number(req.body.amount) !== product.amountInr
      ) {
        res.status(400).json({
          ok: false,
          error: `Order amount for ${product.productName} is fixed at ₹${product.amountInr} ${product.currency} on the server.`,
        });
        return;
      }
      if (
        req.body &&
        req.body.currency !== undefined &&
        String(req.body.currency).trim().toUpperCase() !== product.currency
      ) {
        res.status(400).json({
          ok: false,
          error: `Order currency is fixed at ${product.currency} on the server.`,
        });
        return;
      }

      const cfConfig = getCashfreeProductionConfig();
      if (!cfConfig) {
        res.status(503).json({
          ok: false,
          configRequired: true,
          error:
            'Cashfree Production keys (CASHFREE_APP_ID and CASHFREE_SECRET_KEY) are not configured on the server yet.',
        });
        return;
      }

      // Check if customer already has an active verified unlock for this exact theme
      const existingUnlock = await getUnlockRecord(
        getSupabaseAdminClient(),
        customer.customerId,
        product.productCode
      );
      if (isUnlockRecordActive(existingUnlock)) {
        res.json({
          ok: true,
          alreadyUnlocked: true,
          unlocked: true,
          themeId: product.themeId,
          orderId: existingUnlock?.order_id ?? null,
        });
        return;
      }

      const orderId = generateUniqueCashfreeOrderId(product.themeId);
      const origin = resolvePublicOrigin(req);
      const returnUrl = `${origin}/?cf_order_id=${encodeURIComponent(orderId)}&cf_theme=${encodeURIComponent(product.themeId)}`;
      const notifyUrl = `${origin}/api/webhooks/cashfree`;

      const customerPhone =
        typeof req.body?.customerPhone === 'string' ? req.body.customerPhone : '';
      const customerEmail =
        typeof req.body?.customerEmail === 'string' && EMAIL_REGEX.test(req.body.customerEmail.trim())
          ? req.body.customerEmail.trim()
          : customer.customerEmail;

      const cfResult = await createCashfreeProductionOrder({
        config: cfConfig,
        orderId,
        customerId: customer.customerId,
        customerName: customer.customerName,
        customerEmail,
        customerPhone,
        returnUrl,
        notifyUrl,
        product,
      });

      if (!cfResult.ok || !cfResult.paymentSessionId) {
        res.status(502).json({
          ok: false,
          httpStatus: cfResult.httpStatus,
          cashfreeCode: cfResult.cashfreeCode,
          error: cfResult.error || 'Cashfree Production API could not create order.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const paymentRecord: WorldCupPaymentRecord = {
        order_id: orderId,
        customer_id: customer.customerId,
        customer_email: customerEmail,
        customer_name: customer.customerName,
        product_code: product.productCode,
        product_name: product.productName,
        expected_amount: product.amountInr,
        currency: product.currency,
        cf_order_id: cfResult.cfOrderId || null,
        cf_payment_id: null,
        payment_status: 'PENDING',
        cashfree_raw_status: cfResult.orderStatus || 'ACTIVE',
        unlock_status: 'LOCKED',
        verified_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await persistPaymentRecord(getSupabaseAdminClient(), paymentRecord);

      res.status(201).json({
        ok: true,
        themeId: product.themeId,
        orderId,
        paymentSessionId: cfResult.paymentSessionId,
        amount: product.amountInr,
        currency: product.currency,
        mode: 'production',
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to connect to Cashfree Production API.',
      });
    }
  });

  app.post('/api/payments/worldcup/verify', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          unlocked: false,
          error: 'Customer authentication required.',
        });
        return;
      }

      // Explicitly reject any legacy UTR, screenshot, or client-supplied payment/transaction ID attempts
      if (
        req.body &&
        (req.body.utr ||
          req.body.utrNumber ||
          req.body.manualTransactionId ||
          req.body.transactionId ||
          req.body.paymentId ||
          req.body.cfPaymentId ||
          req.body.screenshot)
      ) {
        res.status(400).json({
          ok: false,
          unlocked: false,
          error:
            'Manual UTR, screenshot, or client-supplied payment ID verification is disabled. Payments are verified strictly with Cashfree Production servers.',
        });
        return;
      }

      const orderId = sanitizeOrderId(req.body?.orderId);
      if (!orderId) {
        res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'A valid Cashfree orderId is required for verification.',
        });
        return;
      }

      const cfConfig = getCashfreeProductionConfig();
      if (!cfConfig) {
        res.status(503).json({
          ok: false,
          unlocked: false,
          error: 'Cashfree Production credentials are not configured on the server.',
        });
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      const outcome = await verifyOrderDirectlyWithCashfree({
        supabaseAdmin,
        config: cfConfig,
        orderId,
        expectedCustomerId: customer.customerId,
      });

      if ('notFound' in outcome) {
        res.status(404).json({
          ok: false,
          unlocked: false,
          error: outcome.reason,
        });
        return;
      }

      const product = resolvePaidThemeProductByCode(outcome.record.product_code);
      const entitlements = await getCustomerThemeEntitlements(supabaseAdmin, customer.customerId);

      res.json({
        ok: outcome.verified,
        unlocked: outcome.unlocked,
        themeId: product?.themeId || 'worldcup',
        unlockedThemes: entitlements.unlockedThemes,
        paymentStatus: outcome.paymentStatus,
        orderId: outcome.record.order_id,
        cfPaymentId: outcome.cfPaymentId,
        amount: outcome.record.expected_amount,
        currency: outcome.record.currency,
        verifiedAt: outcome.record.verified_at,
        message: outcome.reason,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        unlocked: false,
        error: err instanceof Error ? err.message : 'Payment server verification failed.',
      });
    }
  });

  // =========================================================================
  // 5A. RAZORPAY THEME UNLOCK ENDPOINTS (HMAC-SHA256 VERIFIED)
  // =========================================================================
  app.post('/api/payments/worldcup/razorpay/create-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          error: 'Please sign in again to start Razorpay checkout.',
        });
        return;
      }

      const product = resolvePaidThemeProduct(req.body?.themeId ?? 'worldcup');
      if (!product) {
        res.status(400).json({
          ok: false,
          error: 'Unknown scoreboard theme product requested.',
        });
        return;
      }

      const existingUnlock = await getUnlockRecord(
        getSupabaseAdminClient(),
        customer.customerId,
        product.productCode
      );
      if (isUnlockRecordActive(existingUnlock)) {
        res.json({
          ok: true,
          alreadyUnlocked: true,
          unlocked: true,
          themeId: product.themeId,
          orderId: existingUnlock?.order_id ?? null,
        });
        return;
      }

      const rzCfg = getRazorpayConfig();
      if (!rzCfg) {
        res.status(503).json({
          ok: false,
          configRequired: true,
          error: getRazorpayConfigError(),
        });
        return;
      }

      const orderId = `RZP_${product.themeId.toUpperCase().replace(/[^A-Z0-9]/g, '')}_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const amountPaise = product.amountInr * 100;
      const authHeader = `Basic ${Buffer.from(`${rzCfg.keyId}:${rzCfg.keySecret}`).toString('base64')}`;

      const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: product.currency,
          receipt: orderId,
          notes: {
            customer_id: customer.customerId,
            theme_id: product.themeId,
          },
        }),
      });

      const rzJson = (await rzRes.json().catch(() => null)) as {
        id?: string;
        error?: { description?: string };
      } | null;

      if (!rzRes.ok || !rzJson?.id) {
        res.status(502).json({
          ok: false,
          error: rzJson?.error?.description || 'Could not initialize Razorpay order.',
        });
        return;
      }

      const customerEmail =
        typeof req.body?.customerEmail === 'string' && EMAIL_REGEX.test(req.body.customerEmail.trim())
          ? req.body.customerEmail.trim()
          : customer.customerEmail;

      const nowIso = new Date().toISOString();
      const paymentRecord: WorldCupPaymentRecord = {
        order_id: orderId,
        customer_id: customer.customerId,
        customer_email: customerEmail,
        customer_name: customer.customerName,
        product_code: product.productCode,
        product_name: product.productName,
        expected_amount: product.amountInr,
        currency: product.currency,
        cf_order_id: rzJson.id,
        cf_payment_id: null,
        payment_status: 'PENDING',
        cashfree_raw_status: 'RAZORPAY_CREATED',
        unlock_status: 'LOCKED',
        verified_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await persistPaymentRecord(getSupabaseAdminClient(), paymentRecord);

      res.status(201).json({
        ok: true,
        themeId: product.themeId,
        orderId,
        razorpayKeyId: rzCfg.keyId,
        razorpayOrderId: rzJson.id,
        amountPaise,
        amount: product.amountInr,
        currency: product.currency,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to connect to Razorpay API.',
      });
    }
  });

  app.post('/api/payments/worldcup/razorpay/verify', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          unlocked: false,
          error: 'Customer authentication required.',
        });
        return;
      }

      const rzCfg = getRazorpayConfig();
      if (!rzCfg) {
        res.status(503).json({
          ok: false,
          unlocked: false,
          error: getRazorpayConfigError(),
        });
        return;
      }

      const orderId = sanitizeOrderId(req.body?.orderId);
      const razorpayOrderId =
        typeof req.body?.razorpayOrderId === 'string' ? req.body.razorpayOrderId.trim() : '';
      const razorpayPaymentId =
        typeof req.body?.razorpayPaymentId === 'string' ? req.body.razorpayPaymentId.trim() : '';
      const razorpaySignature =
        typeof req.body?.razorpaySignature === 'string' ? req.body.razorpaySignature.trim() : '';

      if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'Valid Razorpay order ID, payment ID, and signature are required.',
        });
        return;
      }

      const expectedSig = crypto
        .createHmac('sha256', rzCfg.keySecret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex');

      const providedBuf = Buffer.from(razorpaySignature, 'utf8');
      const expectedBuf = Buffer.from(expectedSig, 'utf8');
      if (
        providedBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(providedBuf, expectedBuf)
      ) {
        res.status(400).json({
          ok: false,
          unlocked: false,
          error: 'Invalid Razorpay payment signature.',
        });
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      const allPayments = await listAllPaymentRecords(supabaseAdmin);
      const existing = allPayments.find((p) => p.order_id === orderId);
      if (!existing) {
        res.status(404).json({ ok: false, unlocked: false, error: 'Order not found.' });
        return;
      }
      if (sanitizeCustomerId(existing.customer_id) !== sanitizeCustomerId(customer.customerId)) {
        res.status(403).json({ ok: false, unlocked: false, error: 'Order belongs to another customer.' });
        return;
      }
      if (existing.cf_order_id && existing.cf_order_id !== razorpayOrderId) {
        res.status(400).json({ ok: false, unlocked: false, error: 'Razorpay order mismatch.' });
        return;
      }

      const product = resolvePaidThemeProductByCode(existing.product_code);
      const nowIso = new Date().toISOString();
      await persistPaymentRecord(supabaseAdmin, {
        ...existing,
        cf_payment_id: razorpayPaymentId,
        payment_status: 'PAID',
        cashfree_raw_status: 'RAZORPAY_VERIFIED',
        unlock_status: 'UNLOCKED',
        verified_at: nowIso,
        updated_at: nowIso,
      });

      const entitlements = await getCustomerThemeEntitlements(supabaseAdmin, customer.customerId);
      res.json({
        ok: true,
        unlocked: true,
        themeId: product?.themeId || 'worldcup',
        unlockedThemes: entitlements.unlockedThemes,
        paymentStatus: 'PAID',
        orderId: existing.order_id,
        paymentId: razorpayPaymentId,
        amount: existing.expected_amount,
        currency: existing.currency,
        verifiedAt: nowIso,
        message: 'Razorpay payment verified successfully.',
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        unlocked: false,
        error: err instanceof Error ? err.message : 'Razorpay verification failed.',
      });
    }
  });

  // =========================================================================
  // 5B. OWNER DIRECT UPI QR PAYMENT ENDPOINTS (crushyyphotography@oksbi)
  //     - Generates dynamic amount-locked UPI QR codes (₹79 / ₹149).
  //     - Customer UTR submission NEVER unlocks automatically (stays PENDING/LOCKED).
  //     - Only authenticated Owner Admin approval unlocks the theme.
  // =========================================================================
  app.post('/api/payments/upi-qr/create-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          error: 'Please sign in again to generate your UPI payment QR.',
        });
        return;
      }

      const product = resolvePaidThemeProduct(req.body?.themeId ?? 'worldcup');
      if (!product) {
        res.status(400).json({ ok: false, error: 'Unknown scoreboard theme product requested.' });
        return;
      }

      if (
        req.body &&
        req.body.amount !== undefined &&
        Number(req.body.amount) !== product.amountInr
      ) {
        res.status(400).json({
          ok: false,
          error: `Amount for ${product.productName} is fixed at ₹${product.amountInr} INR on the server.`,
        });
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      const existingUnlock = await getUnlockRecord(
        supabaseAdmin,
        customer.customerId,
        product.productCode
      );
      if (isUnlockRecordActive(existingUnlock)) {
        res.json({
          ok: true,
          alreadyUnlocked: true,
          unlocked: true,
          themeId: product.themeId,
          orderId: existingUnlock?.order_id ?? null,
        });
        return;
      }

      const orderId = generateUniqueUpiQrOrderId(product.themeId);
      const customerEmail =
        typeof req.body?.customerEmail === 'string' && EMAIL_REGEX.test(req.body.customerEmail.trim())
          ? req.body.customerEmail.trim()
          : customer.customerEmail;

      const intent = await buildOwnerUpiPaymentIntent({ orderId, product });
      const nowIso = new Date().toISOString();
      const paymentRecord: WorldCupPaymentRecord = {
        order_id: orderId,
        customer_id: customer.customerId,
        customer_email: customerEmail,
        customer_name: customer.customerName,
        product_code: product.productCode,
        product_name: product.productName,
        expected_amount: product.amountInr,
        currency: product.currency,
        cf_order_id: 'OWNER_UPI_QR',
        cf_payment_id: null,
        payment_status: 'PENDING',
        cashfree_raw_status: 'UPI_QR_AWAITING_PAYMENT',
        unlock_status: 'LOCKED',
        verified_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      await persistPaymentRecord(supabaseAdmin, paymentRecord);

      res.status(201).json({
        ok: true,
        themeId: product.themeId,
        productName: product.productName,
        orderId,
        amount: product.amountInr,
        currency: product.currency,
        upiId: intent.upiId,
        payeeName: intent.payeeName,
        upiUri: intent.upiUri,
        qrDataUrl: intent.qrDataUrl,
        staticQrImageUrl: intent.staticQrImageUrl,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not generate dynamic UPI QR code.',
      });
    }
  });

  app.post('/api/payments/upi-qr/submit-proof', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          unlocked: false,
          error: 'Customer authentication required.',
        });
        return;
      }

      const result = await submitUpiQrUtrProof({
        supabaseAdmin: getSupabaseAdminClient(),
        orderId: req.body?.orderId,
        customerId: customer.customerId,
        utrRaw: req.body?.utr,
      });

      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          unlocked: false,
          error: result.error,
        });
        return;
      }

      res.json({
        ok: true,
        unlocked: result.unlocked,
        paymentStatus: result.paymentStatus,
        orderId: result.orderId,
        utr: result.utr,
        message: result.message,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        unlocked: false,
        error: err instanceof Error ? err.message : 'Could not submit payment UTR reference.',
      });
    }
  });

  // =========================================================================
  // 6. ADMIN-ONLY PAYMENT LEDGER & AUDITED MANUAL ACCESS GRANT
  //    Strictly protected by requireOwnerAdmin Bearer token.
  // =========================================================================
  app.get('/api/admin/payments/worldcup', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const statusFilter = String(req.query.status || 'ALL').toUpperCase();
    const supabaseAdmin = getSupabaseAdminClient();
    const [allPayments, allUnlocks, auditLogs] = await Promise.all([
      listAllPaymentRecords(supabaseAdmin),
      listAllUnlockRecords(supabaseAdmin),
      listAdminAuditLogs(supabaseAdmin),
    ]);

    const payments =
      statusFilter === 'ALL'
        ? allPayments
        : allPayments.filter((p) => p.payment_status === statusFilter);

    res.json({
      ok: true,
      razorpayConfigured: Boolean(getRazorpayConfig()),
      ownerUpiId: OWNER_UPI_ID,
      ownerUpiPayeeName: OWNER_UPI_PAYEE_NAME,
      ownerStaticQrImageUrl: OWNER_UPI_STATIC_QR_IMAGE,
      fixedAmountInr: WORLDCUP_FIXED_AMOUNT_INR,
      products: PAID_THEME_PRODUCTS,
      payments,
      unlocks: allUnlocks,
      auditLogs,
    });
  });

  app.post('/api/admin/payments/upi-qr/approve', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await adminApproveUpiQrPayment({
      supabaseAdmin: getSupabaseAdminClient(),
      orderId: req.body?.orderId,
      actor: 'owner_admin',
      ipAddress: getClientIp(req),
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      payment: result.payment,
      unlock: result.unlock,
      auditLog: result.auditLog,
    });
  });

  app.post('/api/admin/payments/upi-qr/reject', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await adminRejectUpiQrPayment({
      supabaseAdmin: getSupabaseAdminClient(),
      orderId: req.body?.orderId,
      actor: 'owner_admin',
      ipAddress: getClientIp(req),
      reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      payment: result.payment,
      auditLog: result.auditLog,
    });
  });

  app.post('/api/admin/payments/worldcup/manual-grant', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const customerId = sanitizeCustomerId(req.body?.customerId);
    const product = resolvePaidThemeProduct(req.body?.themeId ?? req.body?.productCode ?? 'worldcup');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
    const durationDaysRaw = req.body?.durationDays;
    const durationDays =
      typeof durationDaysRaw === 'number' && Number.isFinite(durationDaysRaw) && durationDaysRaw > 0
        ? Math.min(365, Math.floor(durationDaysRaw))
        : null;

    if (!product) {
      res.status(400).json({ ok: false, error: 'Invalid scoreboard theme product.' });
      return;
    }
    if (customerId.length < 3) {
      res.status(400).json({ ok: false, error: 'Valid Customer ID / Access ID is required.' });
      return;
    }
    if (reason.length < 5) {
      res.status(400).json({
        ok: false,
        error: 'An audit reason (at least 5 characters) is mandatory for manual access grants.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const expiresAt = durationDays
      ? new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

    const supabaseAdmin = getSupabaseAdminClient();
    const unlockRec: WorldCupUnlockRecord = {
      customer_id: customerId,
      product_code: product.productCode,
      unlock_status: 'UNLOCKED',
      grant_source: 'admin_manual',
      order_id: null,
      cf_payment_id: null,
      unlocked_at: nowIso,
      expires_at: expiresAt,
      granted_by: 'owner_admin',
      grant_reason: reason,
      updated_at: nowIso,
    };

    await persistUnlockRecord(supabaseAdmin, unlockRec);
    const auditEntry = await recordAdminAuditLog(supabaseAdmin, {
      actor: 'owner_admin',
      action: 'MANUAL_GRANT',
      customer_id: customerId,
      reason,
      ip_address: getClientIp(req),
      metadata: {
        theme_id: product.themeId,
        product_code: product.productCode,
        product_name: product.productName,
        expires_at: expiresAt,
      },
    });

    res.status(201).json({ ok: true, unlock: unlockRec, auditLog: auditEntry });
  });

  app.post('/api/admin/payments/worldcup/revoke', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const customerId = sanitizeCustomerId(req.body?.customerId);
    const product = resolvePaidThemeProduct(req.body?.themeId ?? req.body?.productCode ?? 'worldcup');
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';

    if (!product) {
      res.status(400).json({ ok: false, error: 'Invalid scoreboard theme product.' });
      return;
    }
    if (customerId.length < 3) {
      res.status(400).json({ ok: false, error: 'Valid Customer ID is required.' });
      return;
    }
    if (reason.length < 5) {
      res.status(400).json({ ok: false, error: 'An audit reason (at least 5 characters) is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const supabaseAdmin = getSupabaseAdminClient();
    const existing = await getUnlockRecord(supabaseAdmin, customerId, product.productCode);
    const revokedRec: WorldCupUnlockRecord = {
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

    await persistUnlockRecord(supabaseAdmin, revokedRec);
    const auditEntry = await recordAdminAuditLog(supabaseAdmin, {
      actor: 'owner_admin',
      action: 'MANUAL_REVOKE',
      customer_id: customerId,
      reason,
      ip_address: getClientIp(req),
      metadata: {
        theme_id: product.themeId,
        product_code: product.productCode,
        product_name: product.productName,
      },
    });

    res.json({ ok: true, unlock: revokedRec, auditLog: auditEntry });
  });

  // =========================================================================
  // 7. ADMIN-GENERATED TOURNAMENT UNLOCK CODES (₹99 / DAY, MULTI-TOURNAMENT PASS)
  //    - Admin selects number of days -> generates unique day-pass code.
  //    - Customer redeems code -> can create unlimited new tournaments for N days.
  //    - Auto-expires after N days; scoreboards remain 100% unlocked.
  // =========================================================================
  app.get('/api/admin/tournament-codes', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const statusFilter = String(req.query.status || 'ALL').trim().toUpperCase();
      const allCodes = await listAllTournamentCodes(getSupabaseAdminClient());
      const codes =
        statusFilter === 'ALL'
          ? allCodes
          : statusFilter === 'REDEEMED'
            ? allCodes.filter((c) => c.status === 'REDEEMED' && !c.is_expired)
            : statusFilter === 'EXPIRED' || statusFilter === 'USED'
              ? allCodes.filter((c) => Boolean(c.is_expired) && c.status !== 'REVOKED')
              : allCodes.filter((c) => c.status === statusFilter);
      res.json({
        ok: true,
        pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
        codes,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load tournament unlock codes.',
      });
    }
  });

  // Read-only legacy Supabase export for idempotent migration to Firebase Cloud Firestore
  // (never deletes Supabase records; never writes new records to Supabase)
  app.get('/api/admin/tournament-codes/supabase-legacy', requireOwnerAdmin, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const supabaseAdmin = getSupabaseAdminClient();
      if (!supabaseAdmin) {
        res.json({ ok: true, supabaseConfigured: false, rows: [] });
        return;
      }
      const { data, error } = await supabaseAdmin
        .from('tournament_unlock_codes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) {
        res.json({
          ok: true,
          supabaseConfigured: true,
          rows: [],
          warning: error.message,
        });
        return;
      }
      res.json({
        ok: true,
        supabaseConfigured: true,
        rows: Array.isArray(data) ? data : [],
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to inspect legacy Supabase codes.',
      });
    }
  });

  app.post('/api/admin/tournament-codes/generate', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const durationDays = Number(req.body?.durationDays);
      if (!Number.isFinite(durationDays) || Math.floor(durationDays) < 1 || Math.floor(durationDays) > 365) {
        res.status(400).json({
          ok: false,
          error: 'Please enter valid number of days (between 1 and 365 days).',
        });
        return;
      }

      const assignedCustomerId =
        typeof req.body?.assignedCustomerId === 'string'
          ? req.body.assignedCustomerId.trim()
          : null;
      const customerLabel =
        typeof req.body?.customerLabel === 'string' ? req.body.customerLabel.trim() : '';

      const codeRecord = await generateTournamentUnlockCode({
        supabaseAdmin: getSupabaseAdminClient(),
        durationDays: Math.floor(durationDays),
        assignedCustomerId,
        customerLabel,
      });

      res.status(201).json({
        ok: true,
        pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
        codeRecord,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not generate tournament unlock code.',
      });
    }
  });

  app.post('/api/admin/tournament-codes/revoke', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const result = await revokeTournamentUnlockCode({
        supabaseAdmin: getSupabaseAdminClient(),
        code,
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true, codeRecord: result.record });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not revoke tournament unlock code.',
      });
    }
  });

  app.get('/api/tournaments/unlock/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, false);
      if (!customer) {
        res.status(401).json({
          ok: false,
          authenticated: false,
          pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
          activePasses: [],
          usedPasses: [],
          error: 'Customer authentication required.',
        });
        return;
      }
      const { activePasses, usedPasses } = await getCustomerTournamentPasses(
        getSupabaseAdminClient(),
        customer.customerId
      );
      res.json({
        ok: true,
        authenticated: true,
        customerId: customer.customerId,
        pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
        activePasses,
        usedPasses,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not check tournament unlock status.',
      });
    }
  });

  app.post('/api/tournaments/unlock/redeem', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          error: 'Please sign in again to redeem a Tournament Unlock Code.',
        });
        return;
      }

      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const supabaseAdmin = getSupabaseAdminClient();
      const result = await redeemTournamentUnlockCode({
        supabaseAdmin,
        code,
        customerId: customer.customerId,
        customerName: customer.customerName,
      });

      if (!result.ok || !result.pass) {
        res.status(result.status).json({
          ok: false,
          error: result.error || 'Invalid Tournament Unlock Code.',
        });
        return;
      }

      const { activePasses, usedPasses } = await getCustomerTournamentPasses(
        supabaseAdmin,
        customer.customerId
      );

      res.json({
        ok: true,
        pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
        pass: result.pass,
        activePasses,
        usedPasses,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not redeem tournament unlock code.',
      });
    }
  });

  app.post('/api/tournaments/unlock/consume', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          error: 'Please sign in again to create a tournament.',
        });
        return;
      }

      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const tournamentId = typeof req.body?.tournamentId === 'string' ? req.body.tournamentId : '';
      const tournamentName =
        typeof req.body?.tournamentName === 'string' ? req.body.tournamentName : '';
      const selectedDates = Array.isArray(req.body?.selectedDates)
        ? (req.body.selectedDates as string[])
        : [];

      const supabaseAdmin = getSupabaseAdminClient();
      const result = await consumeTournamentUnlockPass({
        supabaseAdmin,
        code,
        customerId: customer.customerId,
        tournamentId,
        tournamentName,
        selectedDates,
      });

      if (!result.ok || !result.pass) {
        res.status(result.status).json({
          ok: false,
          error: result.error || 'Tournament creation is locked. Please redeem an Admin code first.',
        });
        return;
      }

      const { activePasses, usedPasses } = await getCustomerTournamentPasses(
        supabaseAdmin,
        customer.customerId
      );

      res.json({
        ok: true,
        pass: result.pass,
        activePasses,
        usedPasses,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not verify tournament creation pass.',
      });
    }
  });

  // =========================================================================
  // 8. TOURNAMENT QUOTA ONLINE PAYMENT (₹99 PER DAY)
  //    - Supports Direct Owner UPI QR (with unique 12-digit UTR instant quota unlock)
  //      and Razorpay HMAC-SHA256 verified checkout when env keys are configured.
  //    - Price is strictly fixed on the server (₹99/day) — never client-controlled.
  //    - Resilient across Vercel serverless cold starts & optional env/DB configs.
  // =========================================================================
  app.get('/api/tournaments/quota/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, false);
      if (!customer) {
        res.status(401).json({
          ok: false,
          authenticated: false,
          code: 'AUTH_REQUIRED',
          error: 'Please sign in to view your tournament quota balance.',
        });
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const ledgerFallback = decodeSignedQuotaLedgerCookie(
        cookies[TOURNAMENT_QUOTA_LEDGER_COOKIE],
        customer.customerId,
        SESSION_SIGNING_SECRET
      );
      const quota = await computeCustomerTournamentQuotaAsync(
        customer.customerId,
        getSupabaseAdminClient(),
        ledgerFallback
      );
      const rzCfg = getRazorpayConfig();
      res.json({
        ok: true,
        authenticated: true,
        customerId: customer.customerId,
        pricePerTicketInr: TOURNAMENT_TICKET_PRICE_INR,
        balanceTickets: quota.balanceTickets,
        totalPurchasedTickets: quota.totalPurchasedTickets,
        totalUsedTickets: quota.totalUsedTickets,
        payments: quota.payments,
        usage: quota.usage,
        ownerUpiId: OWNER_UPI_ID || 'crushyyphotography@oksbi',
        ownerUpiName: OWNER_UPI_PAYEE_NAME || 'Crushyyphotography',
        razorpayConfigured: Boolean(rzCfg),
        razorpayKeyId: rzCfg?.keyId ?? null,
      });
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[api/tournaments/quota/status] Error:', err);
      res.status(500).json({
        ok: false,
        code: 'QUOTA_STATUS_ERROR',
        error: cause || 'Could not load tournament quota status.',
        ...(!isProd ? { details: err instanceof Error ? err.stack : cause } : { details: cause }),
      });
    }
  });

  app.post('/api/tournaments/quota/create-upi-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Session expired or not signed in. Please sign in again to generate the ₹99 UPI QR.',
        });
        return;
      }

      const selectedDays = Number(req.body?.selectedDays ?? req.body?.ticketsCount ?? 1);
      const customerEmail =
        typeof req.body?.customerEmail === 'string' ? req.body.customerEmail : customer.customerEmail;
      const customerMobile =
        typeof req.body?.customerMobile === 'string' ? req.body.customerMobile : '';

      const intent = await createTournamentUpiQrOrder({
        customerId: customer.customerId,
        customerName: customer.customerName,
        customerEmail,
        customerMobile,
        selectedDays,
        ticketsCount: selectedDays,
        supabaseAdmin: getSupabaseAdminClient(),
        signingSecret: SESSION_SIGNING_SECRET,
      });

      res.status(201).json({
        ok: true,
        order: intent.order,
        orderToken: intent.orderToken,
        selectedDays: intent.selectedDays,
        amount: intent.amount,
        qrExpiresAt: intent.qrExpiresAt,
        upiId: intent.upiId,
        payeeName: intent.payeeName,
        upiUri: intent.upiUri,
        qrDataUrl: intent.qrDataUrl,
        staticQrImageUrl: intent.staticQrImageUrl,
        ...(intent.warnings ? { warnings: intent.warnings } : {}),
      });
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[api/tournaments/quota/create-upi-order] Error:', err);
      const isValidation =
        cause.includes('between') || cause.includes('Valid customer account ID');
      res.status(isValidation ? 400 : 500).json({
        ok: false,
        code: isValidation ? 'INVALID_TICKETS_COUNT' : 'UPI_ORDER_CREATE_FAILED',
        error: cause || 'Could not generate UPI QR order.',
        ...(!isProd ? { details: err instanceof Error ? err.stack : cause } : { details: cause }),
      });
    }
  });

  app.post('/api/tournaments/quota/submit-utr', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Session expired or not signed in. Please sign in again to submit your 12-digit UTR.',
        });
        return;
      }

      const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
      const orderToken = typeof req.body?.orderToken === 'string' ? req.body.orderToken : undefined;
      const selectedDays =
        req.body?.selectedDays !== undefined || req.body?.ticketsCount !== undefined
          ? Number(req.body?.selectedDays ?? req.body?.ticketsCount)
          : undefined;
      const supabaseAdmin = getSupabaseAdminClient();

      const result = await submitTournamentUpiProof({
        customerId: customer.customerId,
        customerName: customer.customerName,
        customerEmail: customer.customerEmail,
        orderId,
        utrRaw: req.body?.utr,
        orderToken,
        selectedDays,
        ticketsCountFallback: selectedDays,
        supabaseAdmin,
        signingSecret: SESSION_SIGNING_SECRET,
      });

      if (!result.ok) {
        console.warn('[api/tournaments/quota/submit-utr] Rejected:', {
          customerId: customer.customerId,
          orderId,
          status: result.status,
          code: result.code,
          error: result.error,
        });
        res.status(result.status).json({
          ok: false,
          code: result.code,
          error: result.error,
        });
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const ledgerFallback = decodeSignedQuotaLedgerCookie(
        cookies[TOURNAMENT_QUOTA_LEDGER_COOKIE],
        customer.customerId,
        SESSION_SIGNING_SECRET
      );
      const quota = await computeCustomerTournamentQuotaAsync(
        customer.customerId,
        supabaseAdmin,
        ledgerFallback
      );
      const encodedLedger = encodeSignedQuotaLedgerCookie(
        customer.customerId,
        quota.payments,
        quota.usage,
        SESSION_SIGNING_SECRET
      );
      setTournamentQuotaLedgerCookie(res, encodedLedger);

      res.json({
        ok: true,
        order: result.order,
        quotaUnlock: result.quotaUnlock,
        balanceTickets: quota.balanceTickets,
        message: result.message,
        ...(result.warnings ? { warnings: result.warnings } : {}),
      });
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[api/tournaments/quota/submit-utr] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        code: 'UTR_SUBMIT_ERROR',
        error: cause || 'Could not submit UTR proof.',
        ...(!isProd ? { details: err instanceof Error ? err.stack : cause } : { details: cause }),
      });
    }
  });

  app.post('/api/tournaments/quota/create-razorpay-qr', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Please sign in again to generate Razorpay QR.',
        });
        return;
      }
      const selectedDays = Number(req.body?.selectedDays ?? req.body?.ticketsCount ?? 1);
      const result = await createTournamentRazorpayQr({
        customerId: customer.customerId,
        customerName: customer.customerName,
        customerEmail:
          typeof req.body?.customerEmail === 'string'
            ? req.body.customerEmail
            : customer.customerEmail,
        customerMobile:
          typeof req.body?.customerMobile === 'string' ? req.body.customerMobile : '',
        selectedDays,
        tournamentName:
          typeof req.body?.tournamentName === 'string' ? req.body.tournamentName : undefined,
        mode: typeof req.body?.mode === 'string' ? req.body.mode : undefined,
        supabaseAdmin: getSupabaseAdminClient(),
      });
      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          error: result.error,
          razorpayFallbackAvailable: result.razorpayFallbackAvailable,
          configRequired: result.configRequired,
        });
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[api/tournaments/quota/create-razorpay-qr] Error:', err);
      res.status(500).json({
        ok: false,
        razorpayFallbackAvailable: true,
        error: cause || 'Could not generate Razorpay QR.',
      });
    }
  });

  app.get('/api/tournaments/quota/check-razorpay-qr', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', error: 'Please sign in again.' });
        return;
      }
      const qrCodeId = typeof req.query?.qrCodeId === 'string' ? req.query.qrCodeId : '';
      const supabaseAdmin = getSupabaseAdminClient();
      const result = await checkTournamentRazorpayQr({
        customerId: customer.customerId,
        customerName: customer.customerName,
        qrCodeId,
        supabaseAdmin,
      });
      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }
      if (!result.paid) {
        res.json({ ok: true, paid: false, status: result.status || 'pending' });
        return;
      }
      const cookies = parseCookieHeader(req.headers.cookie);
      const ledgerFallback = decodeSignedQuotaLedgerCookie(
        cookies[TOURNAMENT_QUOTA_LEDGER_COOKIE],
        customer.customerId,
        SESSION_SIGNING_SECRET
      );
      const quota = await computeCustomerTournamentQuotaAsync(
        customer.customerId,
        supabaseAdmin,
        ledgerFallback
      );
      setTournamentQuotaLedgerCookie(
        res,
        encodeSignedQuotaLedgerCookie(
          customer.customerId,
          quota.payments,
          quota.usage,
          SESSION_SIGNING_SECRET
        )
      );
      res.json({
        ok: true,
        paid: true,
        order: result.order,
        quotaUnlock: result.quotaUnlock,
        balanceTickets: quota.balanceTickets,
      });
    } catch (err) {
      console.error('[api/tournaments/quota/check-razorpay-qr] Error:', err);
      res.json({ ok: true, paid: false, status: 'pending' });
    }
  });

  app.post('/api/tournaments/quota/create-razorpay-order', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Please sign in again to start Razorpay checkout.',
        });
        return;
      }

      const selectedDays = Number(req.body?.selectedDays ?? req.body?.ticketsCount ?? 1);
      const customerEmail =
        typeof req.body?.customerEmail === 'string' ? req.body.customerEmail : customer.customerEmail;
      const customerMobile =
        typeof req.body?.customerMobile === 'string' ? req.body.customerMobile : '';

      const result = await createTournamentRazorpayOrder({
        customerId: customer.customerId,
        customerName: customer.customerName,
        customerEmail,
        customerMobile,
        selectedDays,
        ticketsCount: selectedDays,
        supabaseAdmin: getSupabaseAdminClient(),
      });

      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }

      res.status(201).json({
        ok: true,
        order: result.order,
        selectedDays: result.selectedDays,
        razorpayKeyId: result.razorpayKeyId,
        razorpayOrderId: result.razorpayOrderId,
        amountPaise: result.amountPaise,
      });
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[api/tournaments/quota/create-razorpay-order] Error:', err);
      res.status(500).json({
        ok: false,
        code: 'RAZORPAY_ORDER_ERROR',
        error: cause || 'Could not create Razorpay order.',
        ...(!isProd ? { details: err instanceof Error ? err.stack : cause } : { details: cause }),
      });
    }
  });

  app.post('/api/tournaments/quota/verify-razorpay', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', error: 'Please sign in again.' });
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      const selectedDays =
        req.body?.selectedDays !== undefined || req.body?.ticketsCount !== undefined
          ? Number(req.body?.selectedDays ?? req.body?.ticketsCount)
          : undefined;
      const result = await verifyTournamentRazorpayPayment({
        customerId: customer.customerId,
        orderId: typeof req.body?.orderId === 'string' ? req.body.orderId : '',
        razorpayOrderId:
          typeof req.body?.razorpayOrderId === 'string' ? req.body.razorpayOrderId : '',
        razorpayPaymentId:
          typeof req.body?.razorpayPaymentId === 'string' ? req.body.razorpayPaymentId : '',
        razorpaySignature:
          typeof req.body?.razorpaySignature === 'string' ? req.body.razorpaySignature : '',
        selectedDays,
        supabaseAdmin,
      });

      if (!result.ok) {
        res.status(result.status).json({ ok: false, error: result.error });
        return;
      }

      const cookies = parseCookieHeader(req.headers.cookie);
      const ledgerFallback = decodeSignedQuotaLedgerCookie(
        cookies[TOURNAMENT_QUOTA_LEDGER_COOKIE],
        customer.customerId,
        SESSION_SIGNING_SECRET
      );
      const quota = await computeCustomerTournamentQuotaAsync(
        customer.customerId,
        supabaseAdmin,
        ledgerFallback
      );
      setTournamentQuotaLedgerCookie(
        res,
        encodeSignedQuotaLedgerCookie(
          customer.customerId,
          quota.payments,
          quota.usage,
          SESSION_SIGNING_SECRET
        )
      );

      res.json({
        ok: true,
        order: result.order,
        quotaUnlock: result.quotaUnlock,
        balanceTickets: quota.balanceTickets,
      });
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[api/tournaments/quota/verify-razorpay] Error:', err);
      res.status(500).json({
        ok: false,
        code: 'RAZORPAY_VERIFY_ERROR',
        error: cause || 'Could not verify Razorpay payment.',
        ...(!isProd ? { details: err instanceof Error ? err.stack : cause } : { details: cause }),
      });
    }
  });

  app.post('/api/tournaments/quota/consume', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const customer = await resolveAuthenticatedCustomer(req, true);
      if (!customer) {
        res.status(401).json({
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Please sign in again to create a tournament.',
        });
        return;
      }

      const supabaseAdmin = getSupabaseAdminClient();
      const cookies = parseCookieHeader(req.headers.cookie);
      const ledgerFallback = decodeSignedQuotaLedgerCookie(
        cookies[TOURNAMENT_QUOTA_LEDGER_COOKIE],
        customer.customerId,
        SESSION_SIGNING_SECRET
      );

      const result = await consumeCustomerTournamentTicket({
        customerId: customer.customerId,
        tournamentId: typeof req.body?.tournamentId === 'string' ? req.body.tournamentId : '',
        tournamentName:
          typeof req.body?.tournamentName === 'string' ? req.body.tournamentName : '',
        dates: Array.isArray(req.body?.dates) ? (req.body.dates as string[]) : [],
        supabaseAdmin,
        ledgerFallback,
      });

      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          error: result.error,
          balanceTickets: result.balanceTickets,
        });
        return;
      }

      const quota = await computeCustomerTournamentQuotaAsync(
        customer.customerId,
        supabaseAdmin,
        ledgerFallback
      );
      setTournamentQuotaLedgerCookie(
        res,
        encodeSignedQuotaLedgerCookie(
          customer.customerId,
          quota.payments,
          quota.usage,
          SESSION_SIGNING_SECRET
        )
      );

      res.json({
        ok: true,
        usageEntry: result.usageEntry,
        balanceTickets: result.balanceTickets,
      });
    } catch (err) {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[api/tournaments/quota/consume] Error:', err);
      res.status(500).json({
        ok: false,
        code: 'QUOTA_CONSUME_ERROR',
        error: cause || 'Could not consume tournament ticket.',
        ...(!isProd ? { details: err instanceof Error ? err.stack : cause } : { details: cause }),
      });
    }
  });

  app.get('/api/admin/payments/tournaments', requireOwnerAdmin, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const orders = await listAllTournamentPaymentOrdersAsync(getSupabaseAdminClient());
      res.json({
        ok: true,
        pricePerTicketInr: TOURNAMENT_TICKET_PRICE_INR,
        orders,
      });
    } catch (err) {
      console.error('[api/admin/payments/tournaments] Error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not load tournament payment orders.',
      });
    }
  });

  app.post('/api/admin/payments/tournaments/approve', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
    const result = await adminApproveTournamentPayment({
      orderId,
      actor: 'OWNER_ADMIN',
      supabaseAdmin: getSupabaseAdminClient(),
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      order: result.order,
      balanceTickets: result.balanceTickets,
    });
  });

  app.post('/api/admin/payments/tournaments/reject', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const result = await adminRejectTournamentPayment({
      orderId,
      actor: 'OWNER_ADMIN',
      reason,
      supabaseAdmin: getSupabaseAdminClient(),
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, order: result.order });
  });

  app.post('/api/admin/payments/tournaments/grant', requireOwnerAdmin, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const customerId = typeof req.body?.customerId === 'string' ? req.body.customerId : '';
    const ticketsCount = Number(req.body?.ticketsCount);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const result = await adminGrantTournamentTickets({
      customerId,
      ticketsCount,
      actor: 'OWNER_ADMIN',
      reason,
      supabaseAdmin: getSupabaseAdminClient(),
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(201).json({
      ok: true,
      order: result.order,
      balanceTickets: result.balanceTickets,
    });
  });

  // Always return JSON for unknown /api/* routes (never fall through to SPA HTML)
  app.use('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  // Guarantee JSON error responses for all /api/* middleware/body-parser/runtime errors
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (req.path.startsWith('/api')) {
        const status =
          typeof (err as { status?: unknown })?.status === 'number'
            ? (err as { status: number }).status
            : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
              ? (err as { statusCode: number }).statusCode
              : 500;
        const message =
          status === 400
            ? 'Malformed JSON request body.'
            : err instanceof Error && err.message
              ? err.message
              : 'Internal payment server error.';
        res.setHeader('Cache-Control', 'no-store');
        res.status(status >= 400 && status < 600 ? status : 500).json({
          ok: false,
          error: message,
        });
        return;
      }
      next(err);
    }
  );

  // ============================================================
  // STAR EVENT LIVE — Auction Rental System & Multi-Tournament API
  // Zero changes to existing login, payments, Firebase, or liveAuctions.
  // ============================================================

  // Public read of rental packages (marketing/info)
  app.get('/api/auction-system/packages', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, packages: listAuctionRentalPackages() });
  });

  // Public read of an auction room snapshot (for OBS / vMix / TV Wall URLs without login)
  app.get('/api/auction-system/rooms/:auctionId', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auctionId = String(req.params.auctionId || '').trim();
    if (!auctionId || auctionId.length > 64) {
      res.status(400).json({ ok: false, error: 'Invalid auction ID.' });
      return;
    }
    const room = getAuctionRoom(auctionId);
    const rental = findRentalByAuctionId(auctionId);
    const rentalExpired = rental ? !rental.active || isRentalExpiredServer(rental.expiryDate) : false;
    res.json({
      ok: true,
      room,
      rental: rental
        ? {
            id: rental.id,
            auctionId: rental.auctionId,
            packageName: rental.packageName,
            startDate: rental.startDate,
            expiryDate: rental.expiryDate,
            active: rental.active,
            expired: rentalExpired,
          }
        : null,
    });
  });

  // List tournaments/rooms isolated by customer login ID (or all for owner admin)
  app.get('/api/auction-system/rooms', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ownerFilter = typeof req.query.owner === 'string' ? req.query.owner.trim() : '';
    const rooms = listAuctionRooms(ownerFilter);
    const customerRentals = ownerFilter ? listRentalsForCustomer(ownerFilter) : [];
    res.json({
      ok: true,
      rooms: rooms.map((r) => ({
        auctionId: r.auctionId,
        ownerUserId: r.ownerUserId,
        tournamentName: r.tournamentName,
        season: r.season,
        status: r.status,
        updatedAt: r.updatedAt,
        revision: r.revision,
        tournament:
          r.state && typeof r.state.tournament === 'object' ? r.state.tournament : undefined,
      })),
      rentals: customerRentals.map((r) => ({
        ...r,
        expired: !r.active || isRentalExpiredServer(r.expiryDate),
      })),
    });
  });

  // Save/sync an auction room snapshot (enforces rental expiry for non-admin customers)
  app.post('/api/auction-system/rooms/:auctionId', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auctionId = String(req.params.auctionId || '').trim();
    if (!auctionId || auctionId.length > 64) {
      res.status(400).json({ ok: false, error: 'Invalid auction ID.' });
      return;
    }
    const body = (req.body || {}) as {
      state?: Record<string, unknown>;
      ownerUserId?: string;
      isAdmin?: boolean;
    };
    if (!body.state || typeof body.state !== 'object') {
      res.status(400).json({ ok: false, error: 'Missing room state payload.' });
      return;
    }

    // Check if caller has an active owner admin token before bypassing rental expiry
    const bearer = extractBearerToken(req);
    const adminCheck = bearer ? verifySignedToken(bearer, 'owner_admin') : { valid: false };
    const isAdminVerified = adminCheck.valid;

    const existingRental = findRentalByAuctionId(auctionId);
    if (!isAdminVerified && existingRental && (!existingRental.active || isRentalExpiredServer(existingRental.expiryDate))) {
      res.status(403).json({
        ok: false,
        code: 'RENTAL_EXPIRED',
        error: 'Auction rental has expired. Data is preserved; contact admin to reactivate.',
      });
      return;
    }

    const saved = saveAuctionRoom(auctionId, body.state, String(body.ownerUserId || ''));
    res.json({ ok: true, room: saved });
  });

  // Delete an auction room (tournament)
  app.delete('/api/auction-system/rooms/:auctionId', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const auctionId = String(req.params.auctionId || '').trim();
    if (!auctionId) {
      res.status(400).json({ ok: false, error: 'Invalid auction ID.' });
      return;
    }
    const deleted = deleteAuctionRoom(auctionId);
    res.json({ ok: true, deleted });
  });

  // --- Admin Rental Management Routes (strictly requireOwnerAdmin) ---
  app.get('/api/admin/auction-rentals/overview', requireOwnerAdmin, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rentals = listAuctionRentalRecords().map((r) => ({
      ...r,
      expired: !r.active || isRentalExpiredServer(r.expiryDate),
    }));
    res.json({
      ok: true,
      stats: getRentalDashboardStats(),
      packages: listAuctionRentalPackages(),
      rentals,
      rooms: listAuctionRooms().map((r) => ({
        auctionId: r.auctionId,
        ownerUserId: r.ownerUserId,
        tournamentName: r.tournamentName,
        season: r.season,
        status: r.status,
        updatedAt: r.updatedAt,
      })),
    });
  });

  app.post('/api/admin/auction-rentals', requireOwnerAdmin, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const customerName = String(body.customerName || '').trim();
    const assignedLoginId = String(body.assignedLoginId || '').trim();
    if (!customerName) {
      res.status(400).json({ ok: false, error: 'Customer name is required.' });
      return;
    }
    const created = createAuctionRentalRecord({
      customerName,
      customerPhone: String(body.customerPhone || ''),
      customerEmail: String(body.customerEmail || ''),
      assignedLoginId: assignedLoginId || customerName.toUpperCase().replace(/[^A-Z0-9_-]/g, '-'),
      packageId: String(body.packageId || 'pkg_basic'),
      startDate: String(body.startDate || new Date().toISOString().slice(0, 10)),
      expiryDate: String(body.expiryDate || new Date().toISOString().slice(0, 10)),
      auctionId: body.auctionId ? String(body.auctionId) : undefined,
      notes: String(body.notes || ''),
      actor: 'Owner Admin',
    });
    res.json({ ok: true, rental: { ...created, expired: !created.active || isRentalExpiredServer(created.expiryDate) } });
  });

  app.patch('/api/admin/auction-rentals/:id', requireOwnerAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const body = (req.body || {}) as Record<string, unknown>;
    const updated = updateAuctionRentalRecord(id, {
      ...body,
      actor: 'Owner Admin',
    });
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Rental record not found.' });
      return;
    }
    res.json({ ok: true, rental: { ...updated, expired: !updated.active || isRentalExpiredServer(updated.expiryDate) } });
  });

  app.delete('/api/admin/auction-rentals/:id', requireOwnerAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const deleted = deleteAuctionRentalRecord(id);
    if (!deleted) {
      res.status(404).json({ ok: false, error: 'Rental record not found.' });
      return;
    }
    res.json({ ok: true, deleted: true });
  });

  app.put('/api/admin/auction-packages/:id', requireOwnerAdmin, (req, res) => {
    const id = String(req.params.id || '').trim();
    const body = (req.body || {}) as Record<string, unknown>;
    const saved = upsertAuctionRentalPackage({
      id,
      name: typeof body.name === 'string' ? body.name : undefined,
      priceInr: body.priceInr !== undefined ? Number(body.priceInr) : undefined,
      durationDays: body.durationDays !== undefined ? Number(body.durationDays) : undefined,
      maxTeams: body.maxTeams !== undefined ? Number(body.maxTeams) : undefined,
      maxPlayers: body.maxPlayers !== undefined ? Number(body.maxPlayers) : undefined,
      features: Array.isArray(body.features) ? (body.features as string[]) : undefined,
      active: typeof body.active === 'boolean' ? body.active : true,
    });
    res.json({ ok: true, package: saved });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  // Allow SPA route /owner-admin to load cleanly;
  // all /api/admin/* endpoints remain strictly protected by requireOwnerAdmin on the server.
  app.get(/^\/(owner-admin|admin)(\/.*)?$/i, (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Star Event Live running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectEntry) {
  void startServer();
}
