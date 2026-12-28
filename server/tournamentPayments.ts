import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  OWNER_UPI_ID,
  OWNER_UPI_PAYEE_NAME,
  OWNER_UPI_STATIC_QR_IMAGE,
  sanitizeCustomerId,
  sanitizeOrderId,
  sanitizeUpiUtr,
} from './cashfreePayments.ts';

export const TOURNAMENT_TICKET_PRICE_INR = 99;
export const MIN_TOURNAMENT_TICKETS = 1;
export const MAX_TOURNAMENT_TICKETS = 30;
export const MIN_TOURNAMENT_DAYS = 1;
export const MAX_TOURNAMENT_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const QR_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes QR session timeout
const ORDER_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export type TournamentPaymentMethod = 'upi_qr' | 'razorpay' | 'cashfree' | 'admin_grant';
export type TournamentPaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
export type TournamentQuotaStatus = 'PENDING' | 'UNLOCKED' | 'FAILED' | 'CANCELLED';
export type QrOrderStatus = 'pending' | 'paid' | 'failed' | 'cancelled';

export interface TournamentPaymentOrder {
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
  payment_method: TournamentPaymentMethod;
  payment_status: TournamentPaymentStatus;
  status: TournamentQuotaStatus;
  qrOrderStatus: QrOrderStatus;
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

export interface TournamentQuotaUnlockSummary {
  orderId: string;
  utr: string | null;
  paymentId: string | null;
  validDays: number;
  createdAt: string;
  expiresAt: string;
  status: 'UNLOCKED';
  orderStatus: 'paid';
  tournamentStatus: 'active';
  ticketsCount: number;
  amountPaid: number;
  unlockedAt: string;
}

export interface TournamentTicketUsage {
  id: string;
  customer_id: string;
  tournament_id: string;
  tournament_name: string;
  dates: string[];
  tickets_used: number;
  created_at: string;
}

interface TournamentPaymentsStoreData {
  orders: TournamentPaymentOrder[];
  usage: TournamentTicketUsage[];
}

export interface SignedQuotaLedgerSnapshot {
  orders: TournamentPaymentOrder[];
  usage: TournamentTicketUsage[];
}

const STORE_FILE_PATH = path.join('/tmp', 'starevent-tournament-payments.json');
const SUPABASE_ORDERS_TABLE = 'tournament_payment_orders';
const SUPABASE_QR_ORDERS_TABLE = 'qr_orders';
const SUPABASE_USAGE_TABLE = 'tournament_ticket_usage';

let storeLoaded = false;
const ordersMap = new Map<string, TournamentPaymentOrder>();
const usageList: TournamentTicketUsage[] = [];
const customerLocks = new Map<string, Promise<unknown>>();

function resolveSafeUpiConfig(): { upiId: string; payeeName: string; staticQrImageUrl: string } {
  const upiId = (OWNER_UPI_ID || 'crushyyphotography@oksbi').trim() || 'crushyyphotography@oksbi';
  const payeeName = (OWNER_UPI_PAYEE_NAME || 'Crushyyphotography').trim() || 'Crushyyphotography';
  const staticQrImageUrl =
    OWNER_UPI_STATIC_QR_IMAGE || '/assets/aistudio/crushyyphotography_upi_qr_36a031a0.jpeg';
  return { upiId, payeeName, staticQrImageUrl };
}

function normalizeOrderRecord(raw: Partial<TournamentPaymentOrder> & { order_id: string }): TournamentPaymentOrder {
  const rawDays = Number(raw.selectedDays ?? raw.validDays ?? raw.tickets_count) || 1;
  const ticketsCount = Math.min(MAX_TOURNAMENT_DAYS, Math.max(MIN_TOURNAMENT_DAYS, Math.floor(rawDays)));
  const validDays = ticketsCount;
  const paymentStatus: TournamentPaymentStatus =
    raw.payment_status === 'PAID' ||
    raw.payment_status === 'FAILED' ||
    raw.payment_status === 'CANCELLED'
      ? raw.payment_status
      : raw.qrOrderStatus === 'paid'
        ? 'PAID'
        : raw.qrOrderStatus === 'failed'
          ? 'FAILED'
          : raw.qrOrderStatus === 'cancelled'
            ? 'CANCELLED'
            : 'PENDING';
  const quotaStatus: TournamentQuotaStatus =
    raw.status === 'UNLOCKED' || paymentStatus === 'PAID'
      ? 'UNLOCKED'
      : raw.status === 'FAILED' || paymentStatus === 'FAILED'
        ? 'FAILED'
        : raw.status === 'CANCELLED' || paymentStatus === 'CANCELLED'
          ? 'CANCELLED'
          : 'PENDING';
  const qrOrderStatus: QrOrderStatus =
    paymentStatus === 'PAID'
      ? 'paid'
      : paymentStatus === 'FAILED'
        ? 'failed'
        : paymentStatus === 'CANCELLED'
          ? 'cancelled'
          : 'pending';
  const createdAt = typeof raw.created_at === 'string' && raw.created_at ? raw.created_at : new Date().toISOString();
  const paidAt = typeof raw.paid_at === 'string' && raw.paid_at ? raw.paid_at : null;
  const createdMs = Date.parse(createdAt);
  const safeCreatedMs = Number.isFinite(createdMs) ? createdMs : Date.now();
  const qrExpiresAt =
    typeof raw.qrExpiresAt === 'string' && raw.qrExpiresAt
      ? raw.qrExpiresAt
      : new Date(safeCreatedMs + QR_SESSION_TTL_MS).toISOString();
  let expiresAt = typeof raw.expiresAt === 'string' && raw.expiresAt ? raw.expiresAt : null;
  if (!expiresAt && paymentStatus === 'PAID') {
    const baseMs = Date.parse(paidAt || createdAt);
    const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
    expiresAt = new Date(safeBase + validDays * MS_PER_DAY).toISOString();
  }
  const unitPrice = TOURNAMENT_TICKET_PRICE_INR;
  return {
    order_id: raw.order_id,
    customer_id: sanitizeCustomerId(raw.customer_id || ''),
    customer_name: typeof raw.customer_name === 'string' ? raw.customer_name : '',
    customer_email: typeof raw.customer_email === 'string' ? raw.customer_email : '',
    customer_mobile: typeof raw.customer_mobile === 'string' ? raw.customer_mobile : '',
    tickets_count: ticketsCount,
    selectedDays: validDays,
    unit_price_inr: unitPrice,
    total_amount_inr:
      typeof raw.total_amount_inr === 'number' && Number.isFinite(raw.total_amount_inr) && raw.total_amount_inr > 0
        ? raw.total_amount_inr
        : ticketsCount * unitPrice,
    currency: 'INR',
    payment_method:
      raw.payment_method === 'razorpay' ||
      raw.payment_method === 'cashfree' ||
      raw.payment_method === 'admin_grant'
        ? raw.payment_method
        : 'upi_qr',
    payment_status: paymentStatus,
    status: quotaStatus,
    qrOrderStatus,
    validDays,
    qrExpiresAt,
    expiresAt,
    utr: typeof raw.utr === 'string' && raw.utr.trim() ? raw.utr.trim() : null,
    gateway_order_id: typeof raw.gateway_order_id === 'string' ? raw.gateway_order_id : null,
    gateway_payment_id: typeof raw.gateway_payment_id === 'string' ? raw.gateway_payment_id : null,
    note: typeof raw.note === 'string' ? raw.note : null,
    created_at: createdAt,
    paid_at: paidAt,
    updated_at: typeof raw.updated_at === 'string' && raw.updated_at ? raw.updated_at : createdAt,
  };
}

function ensureStoreLoaded(): void {
  if (storeLoaded) return;
  storeLoaded = true;
  try {
    if (!fs.existsSync(STORE_FILE_PATH)) return;
    const raw = fs.readFileSync(STORE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<TournamentPaymentsStoreData> | null;
    if (parsed && Array.isArray(parsed.orders)) {
      for (const order of parsed.orders) {
        if (order && typeof order.order_id === 'string') {
          ordersMap.set(order.order_id, normalizeOrderRecord(order));
        }
      }
    }
    if (parsed && Array.isArray(parsed.usage)) {
      for (const item of parsed.usage) {
        if (item && typeof item.id === 'string') {
          usageList.push(item);
        }
      }
    }
  } catch (err) {
    console.warn('[tournamentPayments] Could not read /tmp store (non-fatal):', err instanceof Error ? err.message : err);
  }
}

function flushStore(): void {
  try {
    const payload: TournamentPaymentsStoreData = {
      orders: Array.from(ordersMap.values()),
      usage: usageList,
    };
    const tmpPath = `${STORE_FILE_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_FILE_PATH);
  } catch (err) {
    // Keep in-memory state intact even if /tmp is read-only or ephemeral
    console.warn('[tournamentPayments] /tmp store write skipped (non-fatal):', err instanceof Error ? err.message : err);
  }
}

async function withCustomerLock<T>(customerId: string, fn: () => Promise<T>): Promise<T> {
  const key = sanitizeCustomerId(customerId) || 'GLOBAL';
  const prev = customerLocks.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  customerLocks.set(key, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (customerLocks.get(key) === chained) {
      customerLocks.delete(key);
    }
  }
}

// ============================================================================
// OPTIONAL SUPABASE PERSISTENCE (NON-FATAL FALLBACK IF TABLE OR ENV MISSING)
// ============================================================================
function toSupabaseOrderRow(order: TournamentPaymentOrder) {
  return {
    order_id: order.order_id,
    customer_id: order.customer_id,
    customer_name: order.customer_name,
    customer_email: order.customer_email,
    customer_mobile: order.customer_mobile,
    tickets_count: order.tickets_count,
    unit_price_inr: order.unit_price_inr,
    total_amount_inr: order.total_amount_inr,
    currency: order.currency,
    payment_method: order.payment_method,
    payment_status: order.payment_status,
    status: order.status,
    valid_days: order.validDays,
    qr_expires_at: order.qrExpiresAt,
    expires_at: order.expiresAt,
    utr: order.utr,
    gateway_order_id: order.gateway_order_id,
    gateway_payment_id: order.gateway_payment_id,
    note: order.note,
    created_at: order.created_at,
    paid_at: order.paid_at,
    updated_at: order.updated_at,
  };
}

function toQrOrderRow(order: TournamentPaymentOrder) {
  const safeMethod =
    order.payment_method === 'razorpay' || order.payment_method === 'admin_grant'
      ? order.payment_method
      : 'upi_qr';
  return {
    order_id: order.order_id,
    user_id: order.customer_id,
    selected_days: order.validDays,
    amount: order.total_amount_inr,
    status: order.qrOrderStatus,
    utr: order.utr,
    payment_method: safeMethod,
    gateway_order_id: order.gateway_order_id,
    gateway_payment_id: order.gateway_payment_id,
    created_at: order.created_at,
    qr_expires_at: order.qrExpiresAt || new Date(Date.now() + QR_SESSION_TTL_MS).toISOString(),
    paid_at: order.paid_at,
    expires_at: order.expiresAt,
    updated_at: order.updated_at,
  };
}

function fromQrOrderRow(row: Record<string, unknown>): TournamentPaymentOrder | null {
  if (typeof row.order_id !== 'string' || !row.order_id) return null;
  const days = Math.min(
    MAX_TOURNAMENT_DAYS,
    Math.max(MIN_TOURNAMENT_DAYS, Math.floor(Number(row.selected_days) || 1))
  );
  const rawStatus = typeof row.status === 'string' ? row.status.toLowerCase() : 'pending';
  const qrStatus: QrOrderStatus =
    rawStatus === 'paid' || rawStatus === 'failed' || rawStatus === 'cancelled'
      ? rawStatus
      : 'pending';
  return normalizeOrderRecord({
    order_id: row.order_id,
    customer_id: typeof row.user_id === 'string' ? row.user_id : '',
    customer_name: typeof row.user_id === 'string' ? row.user_id : '',
    tickets_count: days,
    selectedDays: days,
    validDays: days,
    total_amount_inr: Number(row.amount) || days * TOURNAMENT_TICKET_PRICE_INR,
    payment_method: (row.payment_method as TournamentPaymentMethod) || 'upi_qr',
    qrOrderStatus: qrStatus,
    utr: typeof row.utr === 'string' ? row.utr : null,
    gateway_order_id: typeof row.gateway_order_id === 'string' ? row.gateway_order_id : null,
    gateway_payment_id: typeof row.gateway_payment_id === 'string' ? row.gateway_payment_id : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    qrExpiresAt: typeof row.qr_expires_at === 'string' ? row.qr_expires_at : null,
    paid_at: typeof row.paid_at === 'string' ? row.paid_at : null,
    expiresAt: typeof row.expires_at === 'string' ? row.expires_at : null,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  });
}

function fromSupabaseOrderRow(row: Record<string, unknown>): TournamentPaymentOrder | null {
  if (typeof row.order_id !== 'string' || !row.order_id) return null;
  const days = Number(row.valid_days ?? row.validDays ?? row.tickets_count) || 1;
  return normalizeOrderRecord({
    order_id: row.order_id,
    customer_id: typeof row.customer_id === 'string' ? row.customer_id : '',
    customer_name: typeof row.customer_name === 'string' ? row.customer_name : '',
    customer_email: typeof row.customer_email === 'string' ? row.customer_email : '',
    customer_mobile: typeof row.customer_mobile === 'string' ? row.customer_mobile : '',
    tickets_count: days,
    selectedDays: days,
    unit_price_inr: Number(row.unit_price_inr) || TOURNAMENT_TICKET_PRICE_INR,
    total_amount_inr: Number(row.total_amount_inr) || days * TOURNAMENT_TICKET_PRICE_INR,
    currency: 'INR',
    payment_method: row.payment_method as TournamentPaymentMethod,
    payment_status: row.payment_status as TournamentPaymentStatus,
    status: (row.status as TournamentQuotaStatus) || undefined,
    validDays: days,
    qrExpiresAt:
      typeof row.qr_expires_at === 'string'
        ? row.qr_expires_at
        : typeof row.qrExpiresAt === 'string'
          ? row.qrExpiresAt
          : null,
    expiresAt:
      typeof row.expires_at === 'string'
        ? row.expires_at
        : typeof row.expiresAt === 'string'
          ? row.expiresAt
          : null,
    utr: typeof row.utr === 'string' ? row.utr : null,
    gateway_order_id: typeof row.gateway_order_id === 'string' ? row.gateway_order_id : null,
    gateway_payment_id: typeof row.gateway_payment_id === 'string' ? row.gateway_payment_id : null,
    note: typeof row.note === 'string' ? row.note : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    paid_at: typeof row.paid_at === 'string' ? row.paid_at : null,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
  });
}

async function persistOrderToSupabase(
  supabaseAdmin: SupabaseClient | null | undefined,
  order: TournamentPaymentOrder
): Promise<{ persisted: boolean; warning?: string; duplicateUtr?: boolean }> {
  if (!supabaseAdmin) return { persisted: false };
  let persistedAny = false;
  const warnings: string[] = [];

  // 1. Primary qr_orders persistence
  try {
    const { error: qrErr } = await supabaseAdmin
      .from(SUPABASE_QR_ORDERS_TABLE)
      .upsert(toQrOrderRow(order), { onConflict: 'order_id' });
    if (qrErr) {
      if (qrErr.code === '23505' && String(qrErr.message || '').toLowerCase().includes('utr')) {
        return { persisted: false, duplicateUtr: true, warning: qrErr.message };
      }
      warnings.push(`qr_orders: ${qrErr.message}`);
    } else {
      persistedAny = true;
    }
  } catch (err) {
    warnings.push(`qr_orders: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 2. Legacy tournament_payment_orders mirror (backward compatibility)
  try {
    const { error } = await supabaseAdmin
      .from(SUPABASE_ORDERS_TABLE)
      .upsert(toSupabaseOrderRow(order), { onConflict: 'order_id' });
    if (error) {
      if (error.code === '23505' && String(error.message || '').toLowerCase().includes('utr')) {
        return { persisted: false, duplicateUtr: true, warning: error.message };
      }
      warnings.push(`tournament_payment_orders: ${error.message}`);
    } else {
      persistedAny = true;
    }
  } catch (err) {
    warnings.push(`tournament_payment_orders: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!persistedAny && warnings.length > 0) {
    console.warn('[tournamentPayments] Supabase order upsert warning (non-fatal):', warnings.join(' | '));
    return { persisted: false, warning: warnings[0] };
  }
  return { persisted: persistedAny };
}

async function persistUsageToSupabase(
  supabaseAdmin: SupabaseClient | null | undefined,
  entry: TournamentTicketUsage
): Promise<void> {
  if (!supabaseAdmin) return;
  try {
    const { error } = await supabaseAdmin
      .from(SUPABASE_USAGE_TABLE)
      .upsert(entry, { onConflict: 'id' });
    if (error) {
      console.warn('[tournamentPayments] Supabase usage upsert warning:', {
        code: error.code,
        message: error.message,
      });
    }
  } catch (err) {
    console.warn(
      '[tournamentPayments] Supabase usage upsert exception (non-fatal):',
      err instanceof Error ? err.message : err
    );
  }
}

async function fetchOrderFromSupabase(
  supabaseAdmin: SupabaseClient | null | undefined,
  orderId: string
): Promise<TournamentPaymentOrder | null> {
  if (!supabaseAdmin) return null;
  try {
    const { data: qrData, error: qrErr } = await supabaseAdmin
      .from(SUPABASE_QR_ORDERS_TABLE)
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();
    if (!qrErr && qrData) {
      const parsed = fromQrOrderRow(qrData as Record<string, unknown>);
      if (parsed) {
        ordersMap.set(parsed.order_id, parsed);
        return parsed;
      }
    }
  } catch {
    // Non-fatal; fall through to legacy table
  }

  try {
    const { data, error } = await supabaseAdmin
      .from(SUPABASE_ORDERS_TABLE)
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();
    if (error || !data) return null;
    const parsed = fromSupabaseOrderRow(data as Record<string, unknown>);
    if (parsed) {
      ordersMap.set(parsed.order_id, parsed);
    }
    return parsed;
  } catch (err) {
    console.warn(
      '[tournamentPayments] Supabase order lookup skipped (non-fatal):',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

async function isUtrUsedInSupabase(
  supabaseAdmin: SupabaseClient | null | undefined,
  utr: string,
  excludeOrderId: string
): Promise<boolean> {
  if (!supabaseAdmin) return false;
  try {
    const { data: qrRows, error: qrErr } = await supabaseAdmin
      .from(SUPABASE_QR_ORDERS_TABLE)
      .select('order_id, status')
      .eq('utr', utr)
      .neq('order_id', excludeOrderId)
      .limit(1);
    if (!qrErr && Array.isArray(qrRows) && qrRows.length > 0) {
      return true;
    }
  } catch {
    // Non-fatal
  }

  try {
    const { data, error } = await supabaseAdmin
      .from(SUPABASE_ORDERS_TABLE)
      .select('order_id')
      .eq('utr', utr)
      .neq('order_id', excludeOrderId)
      .limit(1);
    if (error || !Array.isArray(data)) return false;
    return data.length > 0;
  } catch {
    return false;
  }
}

async function fetchCustomerDataFromSupabase(
  supabaseAdmin: SupabaseClient | null | undefined,
  cleanCustomerId: string
): Promise<{ orders: TournamentPaymentOrder[]; usage: TournamentTicketUsage[] }> {
  if (!supabaseAdmin) return { orders: [], usage: [] };
  const ordersById = new Map<string, TournamentPaymentOrder>();
  const usage: TournamentTicketUsage[] = [];

  try {
    const { data: qrRows, error: qrErr } = await supabaseAdmin
      .from(SUPABASE_QR_ORDERS_TABLE)
      .select('*')
      .eq('user_id', cleanCustomerId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (!qrErr && Array.isArray(qrRows)) {
      for (const row of qrRows) {
        const parsed = fromQrOrderRow(row as Record<string, unknown>);
        if (parsed) {
          ordersById.set(parsed.order_id, parsed);
          ordersMap.set(parsed.order_id, parsed);
        }
      }
    }
  } catch {
    // Non-fatal
  }

  try {
    const { data: orderRows, error: orderErr } = await supabaseAdmin
      .from(SUPABASE_ORDERS_TABLE)
      .select('*')
      .eq('customer_id', cleanCustomerId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (!orderErr && Array.isArray(orderRows)) {
      for (const row of orderRows) {
        const parsed = fromSupabaseOrderRow(row as Record<string, unknown>);
        if (parsed) {
          const prev = ordersById.get(parsed.order_id);
          if (!prev || (parsed.payment_status === 'PAID' && prev.payment_status !== 'PAID')) {
            ordersById.set(parsed.order_id, parsed);
            ordersMap.set(parsed.order_id, parsed);
          }
        }
      }
    }
  } catch (err) {
    console.warn(
      '[tournamentPayments] Supabase customer orders query skipped (non-fatal):',
      err instanceof Error ? err.message : err
    );
  }
  try {
    const { data: usageRows, error: usageErr } = await supabaseAdmin
      .from(SUPABASE_USAGE_TABLE)
      .select('*')
      .eq('customer_id', cleanCustomerId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (!usageErr && Array.isArray(usageRows)) {
      for (const row of usageRows) {
        if (row && typeof row.id === 'string') {
          usage.push(row as TournamentTicketUsage);
        }
      }
    }
  } catch (err) {
    console.warn(
      '[tournamentPayments] Supabase customer usage query skipped (non-fatal):',
      err instanceof Error ? err.message : err
    );
  }
  return { orders: Array.from(ordersById.values()), usage };
}

// ============================================================================
// STATELESS HMAC-SIGNED ORDER TOKEN & LEDGER COOKIE HELPERS
// Survives Vercel serverless cold starts even without external DB credentials.
// ============================================================================
export function createSignedTournamentOrderToken(
  order: TournamentPaymentOrder,
  signingSecret: string
): string {
  const payload = {
    v: 1,
    oid: order.order_id,
    cid: order.customer_id,
    cn: order.customer_name.slice(0, 80),
    ce: order.customer_email.slice(0, 100),
    cm: order.customer_mobile.slice(0, 24),
    tc: order.tickets_count,
    ca: order.created_at,
    exp: Date.now() + ORDER_TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', signingSecret)
    .update(`tq-order:${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifySignedTournamentOrderToken(
  token: string,
  signingSecret: string,
  expectedCustomerId: string,
  expectedOrderId: string
): TournamentPaymentOrder | null {
  if (!token || typeof token !== 'string' || !signingSecret) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', signingSecret)
      .update(`tq-order:${payloadB64}`)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (
      providedSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(providedSig, expectedSig)
    ) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      v?: number;
      oid?: string;
      cid?: string;
      cn?: string;
      ce?: string;
      cm?: string;
      tc?: number;
      ca?: string;
      exp?: number;
    };

    if (
      parsed.v !== 1 ||
      typeof parsed.oid !== 'string' ||
      typeof parsed.cid !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    if (sanitizeOrderId(parsed.oid) !== sanitizeOrderId(expectedOrderId)) return null;
    if (sanitizeCustomerId(parsed.cid) !== sanitizeCustomerId(expectedCustomerId)) return null;

    const count = sanitizeTicketsCount(parsed.tc);
    if (!count) return null;

    const createdAt =
      typeof parsed.ca === 'string' && parsed.ca ? parsed.ca : new Date().toISOString();
    return normalizeOrderRecord({
      order_id: sanitizeOrderId(parsed.oid) || parsed.oid,
      customer_id: sanitizeCustomerId(parsed.cid),
      customer_name: typeof parsed.cn === 'string' ? parsed.cn : '',
      customer_email: typeof parsed.ce === 'string' ? parsed.ce : '',
      customer_mobile: typeof parsed.cm === 'string' ? parsed.cm : '',
      tickets_count: count,
      unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
      total_amount_inr: count * TOURNAMENT_TICKET_PRICE_INR,
      currency: 'INR',
      payment_method: 'upi_qr',
      payment_status: 'PENDING',
      status: 'PENDING',
      validDays: count,
      expiresAt: null,
      utr: null,
      gateway_order_id: null,
      gateway_payment_id: null,
      note: null,
      created_at: createdAt,
      paid_at: null,
      updated_at: createdAt,
    });
  } catch {
    return null;
  }
}

interface CompactLedgerOrder {
  id: string;
  tc: number;
  vd: number;
  exp: string | null;
  utr: string | null;
  ps: TournamentPaymentStatus;
  st: TournamentQuotaStatus;
  pm: TournamentPaymentMethod;
  ca: string;
  pa: string | null;
}

interface CompactLedgerUsage {
  id: string;
  tid: string;
  tn: string;
  tu: number;
  ca: string;
}

export function encodeSignedQuotaLedgerCookie(
  customerId: string,
  orders: TournamentPaymentOrder[],
  usage: TournamentTicketUsage[],
  signingSecret: string
): string {
  const cleanId = sanitizeCustomerId(customerId);
  const compactOrders: CompactLedgerOrder[] = orders
    .filter((o) => o.payment_status === 'PAID')
    .slice(0, 12)
    .map((o) => ({
      id: o.order_id,
      tc: o.tickets_count,
      vd: o.validDays,
      exp: o.expiresAt,
      utr: o.utr,
      ps: o.payment_status,
      st: o.status,
      pm: o.payment_method,
      ca: o.created_at,
      pa: o.paid_at,
    }));
  const compactUsage: CompactLedgerUsage[] = usage.slice(0, 12).map((u) => ({
    id: u.id,
    tid: u.tournament_id,
    tn: u.tournament_name.slice(0, 48),
    tu: u.tickets_used,
    ca: u.created_at,
  }));
  const payload = { v: 1, cid: cleanId, o: compactOrders, u: compactUsage };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', signingSecret)
    .update(`tq-ledger:${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function decodeSignedQuotaLedgerCookie(
  cookieVal: string | undefined,
  expectedCustomerId: string,
  signingSecret: string
): SignedQuotaLedgerSnapshot {
  if (!cookieVal || !signingSecret) return { orders: [], usage: [] };
  const parts = cookieVal.split('.');
  if (parts.length !== 2) return { orders: [], usage: [] };
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { orders: [], usage: [] };
  try {
    const expectedSig = crypto
      .createHmac('sha256', signingSecret)
      .update(`tq-ledger:${payloadB64}`)
      .digest();
    const providedSig = Buffer.from(sigB64, 'base64url');
    if (
      providedSig.length !== expectedSig.length ||
      !crypto.timingSafeEqual(providedSig, expectedSig)
    ) {
      return { orders: [], usage: [] };
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      v?: number;
      cid?: string;
      o?: CompactLedgerOrder[];
      u?: CompactLedgerUsage[];
    };
    const cleanExpected = sanitizeCustomerId(expectedCustomerId);
    if (parsed.v !== 1 || sanitizeCustomerId(parsed.cid || '') !== cleanExpected) {
      return { orders: [], usage: [] };
    }
    const orders: TournamentPaymentOrder[] = Array.isArray(parsed.o)
      ? parsed.o
          .filter((item) => item && typeof item.id === 'string')
          .map((item) =>
            normalizeOrderRecord({
              order_id: item.id,
              customer_id: cleanExpected,
              customer_name: cleanExpected,
              customer_email: '',
              customer_mobile: '',
              tickets_count: item.tc,
              unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
              total_amount_inr: Math.max(1, Math.floor(Number(item.tc) || 1)) * TOURNAMENT_TICKET_PRICE_INR,
              currency: 'INR',
              payment_method: item.pm,
              payment_status: item.ps,
              status: item.st,
              validDays: item.vd,
              expiresAt: item.exp,
              utr: item.utr,
              created_at: item.ca,
              paid_at: item.pa,
              updated_at: item.pa || item.ca,
            })
          )
      : [];
    const usage: TournamentTicketUsage[] = Array.isArray(parsed.u)
      ? parsed.u
          .filter((item) => item && typeof item.id === 'string' && typeof item.tid === 'string')
          .map((item) => ({
            id: item.id,
            customer_id: cleanExpected,
            tournament_id: item.tid,
            tournament_name: typeof item.tn === 'string' ? item.tn : 'Tournament',
            dates: [],
            tickets_used: Math.max(1, Math.floor(Number(item.tu) || 1)),
            created_at: typeof item.ca === 'string' ? item.ca : new Date().toISOString(),
          }))
      : [];
    return { orders, usage };
  } catch {
    return { orders: [], usage: [] };
  }
}

function resolveConfiguredRazorpayKeyId(): string {
  const serverKey = (process.env.RAZORPAY_KEY_ID || '').trim();
  const viteKey = (process.env.VITE_RAZORPAY_KEY_ID || '').trim();
  // Always prioritize a live key if either environment variable provides one
  if (serverKey.startsWith('rzp_live_')) return serverKey;
  if (viteKey.startsWith('rzp_live_')) return viteKey;
  return serverKey || viteKey;
}

export function getRazorpayConfigStatus(): 'ready' | 'test_key_blocked' | 'missing' {
  const keyId = resolveConfiguredRazorpayKeyId();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return 'missing';
  if (!keyId.startsWith('rzp_live_')) return 'test_key_blocked';
  return 'ready';
}

export function getRazorpayConfigError(): string {
  const status = getRazorpayConfigStatus();
  if (status === 'test_key_blocked') {
    return 'Razorpay is configured with a test key. Switch RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to your Razorpay Live keys (rzp_live_...) in environment settings.';
  }
  return 'Live Razorpay keys (RAZORPAY_KEY_ID starting with rzp_live_ and RAZORPAY_KEY_SECRET) are not configured on the server.';
}

export function getRazorpayConfig(): { keyId: string; keySecret: string } | null {
  const keyId = resolveConfiguredRazorpayKeyId();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret || !keyId.startsWith('rzp_live_')) return null;
  return { keyId, keySecret };
}

export function isRazorpayConfigured(): boolean {
  return Boolean(getRazorpayConfig());
}

export function sanitizeTicketsCount(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  const intVal = Math.floor(num);
  if (intVal < MIN_TOURNAMENT_TICKETS || intVal > MAX_TOURNAMENT_TICKETS) {
    return null;
  }
  return intVal;
}

function generateTournamentOrderId(prefix: 'TQUPI' | 'TQRZP' | 'TQADM'): string {
  const ts = Date.now();
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}_${ts}_${rand}`;
}

function mergeOrdersForCustomer(
  cleanId: string,
  extraOrders: TournamentPaymentOrder[] = []
): TournamentPaymentOrder[] {
  const byId = new Map<string, TournamentPaymentOrder>();
  for (const order of ordersMap.values()) {
    if (sanitizeCustomerId(order.customer_id) === cleanId) {
      byId.set(order.order_id, order);
    }
  }
  for (const order of extraOrders) {
    if (sanitizeCustomerId(order.customer_id) !== cleanId) continue;
    const prev = byId.get(order.order_id);
    if (!prev || (order.payment_status === 'PAID' && prev.payment_status !== 'PAID')) {
      byId.set(order.order_id, order);
      ordersMap.set(order.order_id, order);
    }
  }
  return Array.from(byId.values()).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

function mergeUsageForCustomer(
  cleanId: string,
  extraUsage: TournamentTicketUsage[] = []
): TournamentTicketUsage[] {
  const byId = new Map<string, TournamentTicketUsage>();
  for (const u of usageList) {
    if (sanitizeCustomerId(u.customer_id) === cleanId) {
      byId.set(u.id, u);
    }
  }
  for (const u of extraUsage) {
    if (sanitizeCustomerId(u.customer_id) === cleanId && !byId.has(u.id)) {
      byId.set(u.id, u);
      usageList.push(u);
    }
  }
  return Array.from(byId.values()).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export function computeCustomerTournamentQuota(
  customerId: string,
  ledgerFallback?: SignedQuotaLedgerSnapshot
): {
  balanceTickets: number;
  totalPurchasedTickets: number;
  totalUsedTickets: number;
  payments: TournamentPaymentOrder[];
  usage: TournamentTicketUsage[];
} {
  ensureStoreLoaded();
  const cleanId = sanitizeCustomerId(customerId);
  const payments = mergeOrdersForCustomer(cleanId, ledgerFallback?.orders || []);
  const usage = mergeUsageForCustomer(cleanId, ledgerFallback?.usage || []);

  const totalPurchasedTickets = payments
    .filter((o) => o.payment_status === 'PAID' || o.status === 'UNLOCKED')
    .reduce((sum, o) => sum + Math.max(0, Math.floor(o.tickets_count || 0)), 0);

  const totalUsedTickets = usage.reduce(
    (sum, u) => sum + Math.max(0, Math.floor(u.tickets_used || 0)),
    0
  );

  const balanceTickets = Math.max(0, totalPurchasedTickets - totalUsedTickets);

  return {
    balanceTickets,
    totalPurchasedTickets,
    totalUsedTickets,
    payments,
    usage,
  };
}

export async function computeCustomerTournamentQuotaAsync(
  customerId: string,
  supabaseAdmin?: SupabaseClient | null,
  ledgerFallback?: SignedQuotaLedgerSnapshot
): Promise<{
  balanceTickets: number;
  totalPurchasedTickets: number;
  totalUsedTickets: number;
  payments: TournamentPaymentOrder[];
  usage: TournamentTicketUsage[];
}> {
  ensureStoreLoaded();
  const cleanId = sanitizeCustomerId(customerId);
  const sbData = await fetchCustomerDataFromSupabase(supabaseAdmin, cleanId);
  return computeCustomerTournamentQuota(cleanId, {
    orders: [...(ledgerFallback?.orders || []), ...sbData.orders],
    usage: [...(ledgerFallback?.usage || []), ...sbData.usage],
  });
}

async function generateResilientQrDataUrl(upiUri: string, staticQrImageUrl: string): Promise<{
  qrDataUrl: string;
  warning?: string;
}> {
  try {
    const pngDataUrl = await QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 300,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    });
    if (pngDataUrl) return { qrDataUrl: pngDataUrl };
  } catch (pngErr) {
    console.error('[tournamentPayments] QRCode.toDataURL failed, trying SVG fallback:', pngErr);
  }

  try {
    const svgText = await QRCode.toString(upiUri, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 300,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    });
    if (svgText) {
      const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svgText, 'utf8').toString('base64')}`;
      return { qrDataUrl: svgDataUrl, warning: 'Generated SVG QR fallback.' };
    }
  } catch (svgErr) {
    console.error('[tournamentPayments] QRCode.toString SVG fallback failed:', svgErr);
  }

  return {
    qrDataUrl: staticQrImageUrl,
    warning: 'Dynamic QR encoder unavailable; using static owner UPI QR.',
  };
}

export async function createTournamentUpiQrOrder(params: {
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  ticketsCount?: number;
  selectedDays?: number;
  supabaseAdmin?: SupabaseClient | null;
  signingSecret?: string;
}): Promise<{
  order: TournamentPaymentOrder;
  orderToken: string | null;
  selectedDays: number;
  amount: number;
  qrExpiresAt: string;
  upiId: string;
  payeeName: string;
  upiUri: string;
  qrDataUrl: string;
  staticQrImageUrl: string;
  warnings?: string[];
}> {
  ensureStoreLoaded();
  const cleanId = sanitizeCustomerId(params.customerId);
  if (!cleanId) {
    throw new Error('Valid customer account ID is required to generate a UPI QR order.');
  }
  const requestedDays = params.selectedDays ?? params.ticketsCount ?? 1;
  const count = sanitizeTicketsCount(requestedDays);
  if (!count) {
    throw new Error(
      `Please select between ${MIN_TOURNAMENT_DAYS} and ${MAX_TOURNAMENT_DAYS} days (₹${TOURNAMENT_TICKET_PRICE_INR}/day).`
    );
  }

  const { upiId, payeeName, staticQrImageUrl } = resolveSafeUpiConfig();
  const totalAmountInr = count * TOURNAMENT_TICKET_PRICE_INR;
  const orderId = generateTournamentOrderId('TQUPI');
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const qrExpiresAt = new Date(nowMs + QR_SESSION_TTL_MS).toISOString();

  const note = `Tournament ${count}D ${orderId.slice(-6)}`;
  const upiParams = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: totalAmountInr.toFixed(2),
    cu: 'INR',
    tr: orderId,
    tn: note,
  });
  const upiUri = `upi://pay?${upiParams.toString()}`;
  const warnings: string[] = [];

  const qrResult = await generateResilientQrDataUrl(upiUri, staticQrImageUrl);
  if (qrResult.warning) warnings.push(qrResult.warning);

  const order: TournamentPaymentOrder = {
    order_id: orderId,
    customer_id: cleanId,
    customer_name: (params.customerName || '').trim().slice(0, 100) || cleanId,
    customer_email: (params.customerEmail || '').trim().slice(0, 120),
    customer_mobile: (params.customerMobile || '').trim().slice(0, 24),
    tickets_count: count,
    selectedDays: count,
    unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
    total_amount_inr: totalAmountInr,
    currency: 'INR',
    payment_method: 'upi_qr',
    payment_status: 'PENDING',
    status: 'PENDING',
    qrOrderStatus: 'pending',
    validDays: count,
    qrExpiresAt,
    expiresAt: null,
    utr: null,
    gateway_order_id: null,
    gateway_payment_id: null,
    note: null,
    created_at: nowIso,
    paid_at: null,
    updated_at: nowIso,
  };

  ordersMap.set(orderId, order);
  flushStore();

  const sbSave = await persistOrderToSupabase(params.supabaseAdmin, order);
  if (sbSave.warning) warnings.push(`Database sync note: ${sbSave.warning}`);

  const orderToken = params.signingSecret
    ? createSignedTournamentOrderToken(order, params.signingSecret)
    : null;

  return {
    order,
    orderToken,
    selectedDays: count,
    amount: totalAmountInr,
    qrExpiresAt,
    upiId,
    payeeName,
    upiUri,
    qrDataUrl: qrResult.qrDataUrl,
    staticQrImageUrl,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

export async function submitTournamentUpiProof(params: {
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  customerMobile?: string;
  orderId?: string;
  utrRaw: unknown;
  orderToken?: string;
  selectedDays?: number;
  ticketsCountFallback?: number;
  supabaseAdmin?: SupabaseClient | null;
  signingSecret?: string;
}): Promise<
  | {
      ok: true;
      order: TournamentPaymentOrder;
      quotaUnlock: TournamentQuotaUnlockSummary;
      message: string;
      warnings?: string[];
    }
  | { ok: false; status: number; code: string; error: string }
> {
  ensureStoreLoaded();
  const cleanCustomerId = sanitizeCustomerId(params.customerId);
  if (!cleanCustomerId) {
    return {
      ok: false,
      status: 401,
      code: 'AUTH_REQUIRED',
      error: 'Please sign in again to submit your UPI payment reference.',
    };
  }

  const utr = sanitizeUpiUtr(params.utrRaw);
  if (!utr) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_UTR',
      error: 'Please enter the exact 12-digit numeric UPI UTR / Reference number.',
    };
  }

  const cleanOrderId = sanitizeOrderId(params.orderId || '') || '';

  return withCustomerLock(cleanCustomerId, async () => {
    let existing: TournamentPaymentOrder | null = cleanOrderId
      ? ordersMap.get(cleanOrderId) || null
      : null;

    if (!existing && cleanOrderId) {
      existing = await fetchOrderFromSupabase(params.supabaseAdmin, cleanOrderId);
    }

    if (!existing && cleanOrderId && params.orderToken && params.signingSecret) {
      existing = verifySignedTournamentOrderToken(
        params.orderToken,
        params.signingSecret,
        cleanCustomerId,
        cleanOrderId
      );
      if (existing) {
        ordersMap.set(cleanOrderId, existing);
      }
    }

    // If orderId is missing (e.g. page reload, app switch to GPay/PhonePe/Paytm, or serverless cold start),
    // try matching a recent pending order for this customer or auto-create a pending order so users NEVER
    // hit "This QR order session expired or was not found".
    if (!existing) {
      const requestedDays =
        sanitizeTicketsCount(params.selectedDays ?? params.ticketsCountFallback ?? 1) ?? 1;
      const nowMs = Date.now();
      const recentPending = Array.from(ordersMap.values())
        .filter(
          (o) =>
            sanitizeCustomerId(o.customer_id) === cleanCustomerId &&
            o.payment_status === 'PENDING' &&
            o.validDays === requestedDays &&
            nowMs - Date.parse(o.created_at) <= QR_SESSION_TTL_MS
        )
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];

      if (recentPending) {
        existing = recentPending;
      } else {
        const resolvedOrderId = cleanOrderId || generateTournamentOrderId('TQUPI');
        const nowIso = new Date(nowMs).toISOString();
        existing = normalizeOrderRecord({
          order_id: resolvedOrderId,
          customer_id: cleanCustomerId,
          customer_name: (params.customerName || '').trim().slice(0, 100) || cleanCustomerId,
          customer_email: (params.customerEmail || '').trim().slice(0, 120),
          customer_mobile: (params.customerMobile || '').trim().slice(0, 24),
          tickets_count: requestedDays,
          selectedDays: requestedDays,
          unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
          total_amount_inr: requestedDays * TOURNAMENT_TICKET_PRICE_INR,
          currency: 'INR',
          payment_method: 'upi_qr',
          payment_status: 'PENDING',
          status: 'PENDING',
          qrOrderStatus: 'pending',
          validDays: requestedDays,
          qrExpiresAt: new Date(nowMs + QR_SESSION_TTL_MS).toISOString(),
          expiresAt: null,
          utr: null,
          gateway_order_id: null,
          gateway_payment_id: null,
          note: 'Recovered pending QR order session on UTR confirmation',
          created_at: nowIso,
          paid_at: null,
          updated_at: nowIso,
        });
        ordersMap.set(existing.order_id, existing);
      }
    }

    if (sanitizeCustomerId(existing.customer_id) !== cleanCustomerId) {
      return {
        ok: false,
        status: 403,
        code: 'ORDER_FORBIDDEN',
        error: 'This payment order does not belong to your account.',
      };
    }

    if (existing.payment_status === 'PAID' || existing.status === 'UNLOCKED') {
      const validDays = Math.max(1, existing.validDays || existing.tickets_count || 1);
      const paidAt = existing.paid_at || existing.updated_at || new Date().toISOString();
      const expiresAt =
        existing.expiresAt ||
        new Date((Date.parse(paidAt) || Date.now()) + validDays * MS_PER_DAY).toISOString();
      return {
        ok: true,
        order: { ...existing, status: 'UNLOCKED', qrOrderStatus: 'paid', validDays, expiresAt },
        quotaUnlock: {
          orderId: existing.order_id,
          utr: existing.utr || utr,
          paymentId: existing.gateway_payment_id || existing.utr || utr,
          validDays,
          createdAt: paidAt,
          expiresAt,
          status: 'UNLOCKED',
          orderStatus: 'paid',
          tournamentStatus: 'active',
          ticketsCount: existing.tickets_count,
          amountPaid: existing.total_amount_inr,
          unlockedAt: paidAt,
        },
        message: 'Payment is already verified and your tournament validity is unlocked.',
      };
    }

    if (existing.payment_status === 'FAILED' || existing.payment_status === 'CANCELLED') {
      return {
        ok: false,
        status: 400,
        code: 'ORDER_CLOSED',
        error: 'This order was rejected or cancelled. Please generate a fresh QR order.',
      };
    }

    // Block reused UTRs across ALL paid local & Supabase tournament payment orders
    for (const other of ordersMap.values()) {
      if (other.order_id !== existing.order_id && other.utr === utr && other.payment_status === 'PAID') {
        return {
          ok: false,
          status: 409,
          code: 'DUPLICATE_UTR',
          error: 'This 12-digit UTR number has already been used on another paid order.',
        };
      }
    }
    if (await isUtrUsedInSupabase(params.supabaseAdmin, utr, existing.order_id)) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_UTR',
        error: 'This 12-digit UTR number has already been used on another paid order.',
      };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const validDays = Math.min(
      MAX_TOURNAMENT_DAYS,
      Math.max(MIN_TOURNAMENT_DAYS, Math.floor(existing.validDays || existing.tickets_count || 1))
    );
    const expiresAt = new Date(nowMs + validDays * MS_PER_DAY).toISOString();

    const updated: TournamentPaymentOrder = {
      ...existing,
      tickets_count: validDays,
      selectedDays: validDays,
      total_amount_inr: validDays * TOURNAMENT_TICKET_PRICE_INR,
      utr,
      payment_status: 'PAID',
      status: 'UNLOCKED',
      qrOrderStatus: 'paid',
      validDays,
      expiresAt,
      paid_at: nowIso,
      note: `UPI UTR verified — unlocked for ${validDays} day${validDays > 1 ? 's' : ''}`,
      updated_at: nowIso,
    };

    const warnings: string[] = [];
    const sbSave = await persistOrderToSupabase(params.supabaseAdmin, updated);
    if (sbSave.duplicateUtr) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_UTR',
        error: 'This 12-digit UTR number has already been used on another paid order.',
      };
    }
    if (sbSave.warning) warnings.push(`Database sync note: ${sbSave.warning}`);

    ordersMap.set(updated.order_id, updated);
    flushStore();

    return {
      ok: true,
      order: updated,
      quotaUnlock: {
        orderId: updated.order_id,
        utr,
        paymentId: `UPI_${utr}`,
        validDays,
        createdAt: nowIso,
        expiresAt,
        status: 'UNLOCKED',
        orderStatus: 'paid',
        tournamentStatus: 'active',
        ticketsCount: updated.tickets_count,
        amountPaid: updated.total_amount_inr,
        unlockedAt: nowIso,
      },
      ...(warnings.length > 0 ? { warnings } : {}),
      message: `UPI UTR ${utr} confirmed! Tournament unlocked for ${validDays} day${validDays > 1 ? 's' : ''} (₹${updated.total_amount_inr}).`,
    };
  });
}

export async function createTournamentRazorpayOrder(params: {
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  ticketsCount?: number;
  selectedDays?: number;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<
  | {
      ok: true;
      order: TournamentPaymentOrder;
      selectedDays: number;
      razorpayKeyId: string;
      razorpayOrderId: string;
      amountPaise: number;
    }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cfg = getRazorpayConfig();
  if (!cfg) {
    return {
      ok: false,
      status: 503,
      error: getRazorpayConfigError(),
    };
  }
  const requestedDays = params.selectedDays ?? params.ticketsCount ?? 1;
  const count = sanitizeTicketsCount(requestedDays);
  if (!count) {
    return {
      ok: false,
      status: 400,
      error: `Select between ${MIN_TOURNAMENT_DAYS} and ${MAX_TOURNAMENT_DAYS} days.`,
    };
  }

  const totalAmountInr = count * TOURNAMENT_TICKET_PRICE_INR;
  const amountPaise = totalAmountInr * 100;
  const orderId = generateTournamentOrderId('TQRZP');
  const authHeader = `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64')}`;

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
        customer_id: sanitizeCustomerId(params.customerId),
        selected_days: String(count),
        tickets_count: String(count),
      },
    }),
  });

  const rzJson = (await rzRes.json().catch(() => null)) as {
    id?: string;
    error?: { description?: string };
  } | null;

  if (!rzRes.ok || !rzJson?.id) {
    return {
      ok: false,
      status: 502,
      error: rzJson?.error?.description || 'Could not initialize Razorpay order.',
    };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const order: TournamentPaymentOrder = {
    order_id: orderId,
    customer_id: sanitizeCustomerId(params.customerId),
    customer_name: params.customerName.trim().slice(0, 100) || params.customerId,
    customer_email: params.customerEmail.trim().slice(0, 120),
    customer_mobile: params.customerMobile.trim().slice(0, 24),
    tickets_count: count,
    selectedDays: count,
    unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
    total_amount_inr: totalAmountInr,
    currency: 'INR',
    payment_method: 'razorpay',
    payment_status: 'PENDING',
    status: 'PENDING',
    qrOrderStatus: 'pending',
    validDays: count,
    qrExpiresAt: new Date(nowMs + QR_SESSION_TTL_MS).toISOString(),
    expiresAt: null,
    utr: null,
    gateway_order_id: rzJson.id,
    gateway_payment_id: null,
    note: null,
    created_at: nowIso,
    paid_at: null,
    updated_at: nowIso,
  };

  ordersMap.set(orderId, order);
  flushStore();
  await persistOrderToSupabase(params.supabaseAdmin, order);

  return {
    ok: true,
    order,
    selectedDays: count,
    razorpayKeyId: cfg.keyId,
    razorpayOrderId: rzJson.id,
    amountPaise,
  };
}

export async function verifyTournamentRazorpayPayment(params: {
  customerId: string;
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  selectedDays?: number;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<
  | { ok: true; order: TournamentPaymentOrder; quotaUnlock: TournamentQuotaUnlockSummary }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cfg = getRazorpayConfig();
  const cleanCustomerId = sanitizeCustomerId(params.customerId);
  const cleanOrderId = sanitizeOrderId(params.orderId) || generateTournamentOrderId('TQRZP');
  const cleanPaymentId = String(params.razorpayPaymentId || '').trim();

  if (!cfg) {
    return { ok: false, status: 503, error: getRazorpayConfigError() };
  }

  if (!params.razorpayOrderId || !cleanPaymentId || !params.razorpaySignature) {
    return { ok: false, status: 400, error: 'Razorpay payment verification fields are required.' };
  }

  // Always verify cryptographic HMAC-SHA256 Razorpay signature using live server secret
  const expectedSig = crypto
    .createHmac('sha256', cfg.keySecret)
    .update(`${params.razorpayOrderId}|${cleanPaymentId}`)
    .digest('hex');

  const providedBuf = Buffer.from(String(params.razorpaySignature || ''), 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { ok: false, status: 400, error: 'Invalid Razorpay payment signature.' };
  }

  return withCustomerLock(cleanCustomerId, async () => {
    // Prevent replaying the same Razorpay payment ID across orders
    const duplicateByPaymentId = Array.from(ordersMap.values()).find(
      (o) =>
        o.payment_status === 'PAID' &&
        o.gateway_payment_id &&
        o.gateway_payment_id === cleanPaymentId
    );
    if (duplicateByPaymentId) {
      if (sanitizeCustomerId(duplicateByPaymentId.customer_id) !== cleanCustomerId) {
        return {
          ok: false,
          status: 409,
          error: 'This Razorpay payment ID has already been redeemed.',
        };
      }
      const validDays = Math.max(
        1,
        duplicateByPaymentId.validDays || duplicateByPaymentId.tickets_count || 1
      );
      const paidAt =
        duplicateByPaymentId.paid_at ||
        duplicateByPaymentId.updated_at ||
        new Date().toISOString();
      const expiresAt =
        duplicateByPaymentId.expiresAt ||
        new Date((Date.parse(paidAt) || Date.now()) + validDays * MS_PER_DAY).toISOString();
      return {
        ok: true,
        order: duplicateByPaymentId,
        quotaUnlock: {
          orderId: duplicateByPaymentId.order_id,
          utr: duplicateByPaymentId.utr,
          paymentId: cleanPaymentId,
          validDays,
          createdAt: paidAt,
          expiresAt,
          status: 'UNLOCKED',
          orderStatus: 'paid',
          tournamentStatus: 'active',
          ticketsCount: duplicateByPaymentId.tickets_count,
          amountPaid: duplicateByPaymentId.total_amount_inr,
          unlockedAt: paidAt,
        },
      };
    }

    let existing = ordersMap.get(cleanOrderId) || null;
    if (!existing) {
      existing = await fetchOrderFromSupabase(params.supabaseAdmin, cleanOrderId);
    }

    if (existing && sanitizeCustomerId(existing.customer_id) !== cleanCustomerId) {
      return { ok: false, status: 403, error: 'Order belongs to another customer.' };
    }
    if (existing && existing.gateway_order_id && existing.gateway_order_id !== params.razorpayOrderId) {
      return { ok: false, status: 400, error: 'Razorpay order mismatch.' };
    }

    if (existing && existing.payment_status === 'PAID') {
      const validDays = Math.max(1, existing.validDays || existing.tickets_count || 1);
      const paidAt = existing.paid_at || existing.updated_at || new Date().toISOString();
      const expiresAt =
        existing.expiresAt ||
        new Date((Date.parse(paidAt) || Date.now()) + validDays * MS_PER_DAY).toISOString();
      return {
        ok: true,
        order: existing,
        quotaUnlock: {
          orderId: existing.order_id,
          utr: existing.utr,
          paymentId: existing.gateway_payment_id || params.razorpayPaymentId,
          validDays,
          createdAt: paidAt,
          expiresAt,
          status: 'UNLOCKED',
          orderStatus: 'paid',
          tournamentStatus: 'active',
          ticketsCount: existing.tickets_count,
          amountPaid: existing.total_amount_inr,
          unlockedAt: paidAt,
        },
      };
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const resolvedDays =
      sanitizeTicketsCount(
        existing?.validDays ?? existing?.tickets_count ?? params.selectedDays ?? 1
      ) ?? 1;
    const expiresAt = new Date(nowMs + resolvedDays * MS_PER_DAY).toISOString();

    const paidOrder: TournamentPaymentOrder = normalizeOrderRecord({
      ...(existing || {}),
      order_id: existing?.order_id || cleanOrderId,
      customer_id: cleanCustomerId,
      customer_name: existing?.customer_name || cleanCustomerId,
      customer_email: existing?.customer_email || '',
      customer_mobile: existing?.customer_mobile || '',
      tickets_count: resolvedDays,
      selectedDays: resolvedDays,
      unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
      total_amount_inr: resolvedDays * TOURNAMENT_TICKET_PRICE_INR,
      currency: 'INR',
      payment_method: 'razorpay',
      payment_status: 'PAID',
      status: 'UNLOCKED',
      qrOrderStatus: 'paid',
      validDays: resolvedDays,
      expiresAt,
      gateway_order_id: params.razorpayOrderId.slice(0, 120),
      gateway_payment_id: params.razorpayPaymentId.slice(0, 120),
      note: 'Verified via Razorpay HMAC signature',
      created_at: existing?.created_at || nowIso,
      paid_at: nowIso,
      updated_at: nowIso,
    });
    ordersMap.set(paidOrder.order_id, paidOrder);
    flushStore();
    await persistOrderToSupabase(params.supabaseAdmin, paidOrder);

    return {
      ok: true,
      order: paidOrder,
      quotaUnlock: {
        orderId: paidOrder.order_id,
        utr: null,
        paymentId: paidOrder.gateway_payment_id,
        validDays: resolvedDays,
        createdAt: nowIso,
        expiresAt,
        status: 'UNLOCKED',
        orderStatus: 'paid',
        tournamentStatus: 'active',
        ticketsCount: resolvedDays,
        amountPaid: paidOrder.total_amount_inr,
        unlockedAt: nowIso,
      },
    };
  });
}

export async function consumeCustomerTournamentTicket(params: {
  customerId: string;
  tournamentId: string;
  tournamentName: string;
  dates: string[];
  supabaseAdmin?: SupabaseClient | null;
  ledgerFallback?: SignedQuotaLedgerSnapshot;
}): Promise<
  | { ok: true; usageEntry: TournamentTicketUsage; balanceTickets: number }
  | { ok: false; status: number; error: string; balanceTickets: number }
> {
  ensureStoreLoaded();
  const cleanId = sanitizeCustomerId(params.customerId);
  const cleanTourId = String(params.tournamentId || '').trim().slice(0, 80);
  const cleanTourName = String(params.tournamentName || '').trim().slice(0, 120);
  if (!cleanTourId || !cleanTourName) {
    return {
      ok: false,
      status: 400,
      error: 'Tournament ID and name are required.',
      balanceTickets: 0,
    };
  }

  return withCustomerLock(cleanId, async () => {
    const quota = await computeCustomerTournamentQuotaAsync(
      cleanId,
      params.supabaseAdmin,
      params.ledgerFallback
    );
    // Idempotency guard: if this exact tournamentId was already charged, succeed without double-deducting
    const existingUsage = quota.usage.find((u) => u.tournament_id === cleanTourId);
    if (existingUsage) {
      return {
        ok: true,
        usageEntry: existingUsage,
        balanceTickets: quota.balanceTickets,
      };
    }

    if (quota.balanceTickets < 1) {
      return {
        ok: false,
        status: 402,
        error: `Tournament balance is 0. Please pay ₹${TOURNAMENT_TICKET_PRICE_INR} to add a tournament ticket first.`,
        balanceTickets: 0,
      };
    }

    const cleanDates = Array.isArray(params.dates)
      ? params.dates.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 31)
      : [];

    const entry: TournamentTicketUsage = {
      id: `TQU_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      customer_id: cleanId,
      tournament_id: cleanTourId,
      tournament_name: cleanTourName,
      dates: cleanDates,
      tickets_used: 1,
      created_at: new Date().toISOString(),
    };
    usageList.push(entry);
    flushStore();
    await persistUsageToSupabase(params.supabaseAdmin, entry);

    return {
      ok: true,
      usageEntry: entry,
      balanceTickets: Math.max(0, quota.balanceTickets - 1),
    };
  });
}

export async function listAllTournamentPaymentOrdersAsync(
  supabaseAdmin?: SupabaseClient | null
): Promise<TournamentPaymentOrder[]> {
  ensureStoreLoaded();
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from(SUPABASE_ORDERS_TABLE)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const parsed = fromSupabaseOrderRow(row as Record<string, unknown>);
          if (parsed) {
            ordersMap.set(parsed.order_id, parsed);
          }
        }
      }
    } catch (err) {
      console.warn(
        '[tournamentPayments] Supabase admin list orders skipped (non-fatal):',
        err instanceof Error ? err.message : err
      );
    }
  }
  return Array.from(ordersMap.values()).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  );
}

export function listAllTournamentPaymentOrders(): TournamentPaymentOrder[] {
  ensureStoreLoaded();
  return Array.from(ordersMap.values()).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  );
}

export async function adminApproveTournamentPayment(params: {
  orderId: string;
  actor: string;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<
  | { ok: true; order: TournamentPaymentOrder; balanceTickets: number }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cleanOrderId = sanitizeOrderId(params.orderId);
  if (!cleanOrderId) {
    return { ok: false, status: 400, error: 'Valid Order ID is required.' };
  }
  let existing = ordersMap.get(cleanOrderId) || null;
  if (!existing) {
    existing = await fetchOrderFromSupabase(params.supabaseAdmin, cleanOrderId);
  }
  if (!existing) {
    return { ok: false, status: 404, error: 'Tournament payment order not found.' };
  }

  return withCustomerLock(existing.customer_id, async () => {
    const current = ordersMap.get(cleanOrderId) || existing;
    if (!current) {
      return { ok: false, status: 404, error: 'Tournament payment order not found.' };
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const validDays = Math.max(1, current.validDays || current.tickets_count || 1);
    const expiresAt = current.expiresAt || new Date(nowMs + validDays * MS_PER_DAY).toISOString();

    const updated: TournamentPaymentOrder = {
      ...current,
      payment_status: 'PAID',
      status: 'UNLOCKED',
      validDays,
      expiresAt,
      paid_at: current.paid_at || nowIso,
      note: `Approved by ${params.actor}`,
      updated_at: nowIso,
    };
    ordersMap.set(cleanOrderId, updated);
    flushStore();
    await persistOrderToSupabase(params.supabaseAdmin, updated);

    const quota = await computeCustomerTournamentQuotaAsync(updated.customer_id, params.supabaseAdmin);
    return {
      ok: true,
      order: updated,
      balanceTickets: quota.balanceTickets,
    };
  });
}

export async function adminRejectTournamentPayment(params: {
  orderId: string;
  actor: string;
  reason?: string;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<
  | { ok: true; order: TournamentPaymentOrder }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cleanOrderId = sanitizeOrderId(params.orderId);
  if (!cleanOrderId) {
    return { ok: false, status: 400, error: 'Valid Order ID is required.' };
  }
  let existing = ordersMap.get(cleanOrderId) || null;
  if (!existing) {
    existing = await fetchOrderFromSupabase(params.supabaseAdmin, cleanOrderId);
  }
  if (!existing) {
    return { ok: false, status: 404, error: 'Tournament payment order not found.' };
  }

  return withCustomerLock(existing.customer_id, async () => {
    const current = ordersMap.get(cleanOrderId) || existing;
    if (!current) {
      return { ok: false, status: 404, error: 'Tournament payment order not found.' };
    }
    const updated: TournamentPaymentOrder = {
      ...current,
      payment_status: 'FAILED',
      status: 'FAILED',
      note: params.reason?.trim() || `Rejected by ${params.actor}`,
      updated_at: new Date().toISOString(),
    };
    ordersMap.set(cleanOrderId, updated);
    flushStore();
    await persistOrderToSupabase(params.supabaseAdmin, updated);
    return { ok: true, order: updated };
  });
}

export async function adminGrantTournamentTickets(params: {
  customerId: string;
  ticketsCount: number;
  actor: string;
  reason?: string;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<
  | { ok: true; order: TournamentPaymentOrder; balanceTickets: number }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cleanId = sanitizeCustomerId(params.customerId);
  if (!cleanId) {
    return { ok: false, status: 400, error: 'Valid Customer ID is required.' };
  }
  const count = sanitizeTicketsCount(params.ticketsCount);
  if (!count) {
    return {
      ok: false,
      status: 400,
      error: `Tickets count must be between ${MIN_TOURNAMENT_TICKETS} and ${MAX_TOURNAMENT_TICKETS}.`,
    };
  }

  return withCustomerLock(cleanId, async () => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + count * MS_PER_DAY).toISOString();
    const orderId = generateTournamentOrderId('TQADM');
    const order: TournamentPaymentOrder = {
      order_id: orderId,
      customer_id: cleanId,
      customer_name: cleanId,
      customer_email: '',
      customer_mobile: '',
      tickets_count: count,
      selectedDays: count,
      unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
      total_amount_inr: count * TOURNAMENT_TICKET_PRICE_INR,
      currency: 'INR',
      payment_method: 'admin_grant',
      payment_status: 'PAID',
      status: 'UNLOCKED',
      qrOrderStatus: 'paid',
      validDays: count,
      qrExpiresAt: null,
      expiresAt,
      utr: null,
      gateway_order_id: null,
      gateway_payment_id: `ADMIN_${orderId}`,
      note: params.reason?.trim() || `Credited by ${params.actor}`,
      created_at: nowIso,
      paid_at: nowIso,
      updated_at: nowIso,
    };
    ordersMap.set(orderId, order);
    flushStore();
    await persistOrderToSupabase(params.supabaseAdmin, order);

    const quota = await computeCustomerTournamentQuotaAsync(cleanId, params.supabaseAdmin);
    return {
      ok: true,
      order,
      balanceTickets: quota.balanceTickets,
    };
  });
}

function getRazorpayQrCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = resolveConfiguredRazorpayKeyId();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

export async function createTournamentRazorpayQr(params: {
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  selectedDays: number;
  tournamentName?: string;
  mode?: string;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<
  | {
      ok: true;
      order: TournamentPaymentOrder;
      orderId: string;
      qrCodeId: string;
      imageUrl: string;
      shortUrl: string | null;
      amountInr: number;
      amountPaise: number;
      selectedDays: number;
      closeBy: number;
      expiresAtMs: number;
    }
  | { ok: false; status: number; error: string; razorpayFallbackAvailable?: boolean; configRequired?: boolean }
> {
  ensureStoreLoaded();
  const cfg = getRazorpayQrCredentials();
  if (!cfg) {
    return {
      ok: false,
      status: 503,
      configRequired: true,
      error:
        'Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.',
    };
  }
  const count = sanitizeTicketsCount(params.selectedDays);
  if (!count) {
    return {
      ok: false,
      status: 400,
      error: `Select between ${MIN_TOURNAMENT_DAYS} and ${MAX_TOURNAMENT_DAYS} days.`,
    };
  }

  const cleanCustomerId = sanitizeCustomerId(params.customerId);
  const totalAmountInr = count * TOURNAMENT_TICKET_PRICE_INR;
  const amountPaise = totalAmountInr * 100;
  const orderId = generateTournamentOrderId('TQRZP');
  const closeBy = Math.floor(Date.now() / 1000) + 20 * 60;
  const cleanTourName = String(params.tournamentName || '').trim().slice(0, 80);
  const mode = params.mode === 'create' || params.mode === 'renew' ? params.mode : 'quota';
  const description = cleanTourName
    ? `${cleanTourName} - ${count} ${count === 1 ? 'Day' : 'Days'} Hosting`
    : `Tournament Hosting - ${count} ${count === 1 ? 'Day' : 'Days'}`;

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
      customer_id: cleanCustomerId,
      selected_days: String(count),
      mode,
      ...(cleanTourName ? { tournament_name: cleanTourName } : {}),
    },
  });

  const authHeader = `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64')}`;
  let rzRes: Response;
  try {
    rzRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: qrPayload,
    });
    if (rzRes.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      rzRes = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: qrPayload,
      });
    }
  } catch (err) {
    return {
      ok: false,
      status: 502,
      razorpayFallbackAvailable: true,
      error:
        err instanceof Error
          ? `Razorpay QR request failed: ${err.message}`
          : 'Razorpay QR request failed.',
    };
  }

  const rzpData = (await rzRes.json().catch(() => null)) as {
    id?: string;
    image_url?: string;
    short_url?: string;
    close_by?: number;
    error?: { description?: string };
  } | null;

  if (!rzRes.ok || !rzpData?.id || !rzpData?.image_url) {
    return {
      ok: false,
      status: rzRes.status >= 400 && rzRes.status < 500 ? rzRes.status : 502,
      razorpayFallbackAvailable: true,
      error:
        rzpData?.error?.description ||
        'Direct Razorpay UPI QR is temporarily unavailable. Please use Razorpay Checkout below.',
    };
  }

  const effectiveCloseBy = Number(rzpData.close_by || closeBy);
  const nowIso = new Date().toISOString();
  const order: TournamentPaymentOrder = {
    order_id: orderId,
    customer_id: cleanCustomerId,
    customer_name: params.customerName.trim().slice(0, 100) || cleanCustomerId,
    customer_email: params.customerEmail.trim().slice(0, 120),
    customer_mobile: params.customerMobile.trim().slice(0, 24),
    tickets_count: count,
    selectedDays: count,
    unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
    total_amount_inr: totalAmountInr,
    currency: 'INR',
    payment_method: 'upi_qr',
    payment_status: 'PENDING',
    status: 'PENDING',
    qrOrderStatus: 'pending',
    validDays: count,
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

  ordersMap.set(orderId, order);
  flushStore();
  await persistOrderToSupabase(params.supabaseAdmin, order);

  return {
    ok: true,
    order,
    orderId,
    qrCodeId: rzpData.id,
    imageUrl: rzpData.image_url,
    shortUrl: rzpData.short_url || null,
    amountInr: totalAmountInr,
    amountPaise,
    selectedDays: count,
    closeBy: effectiveCloseBy,
    expiresAtMs: effectiveCloseBy * 1000,
  };
}

export async function checkTournamentRazorpayQr(params: {
  customerId: string;
  customerName: string;
  qrCodeId: string;
  supabaseAdmin?: SupabaseClient | null;
}): Promise<
  | {
      ok: true;
      paid: boolean;
      status?: string;
      order?: TournamentPaymentOrder;
      quotaUnlock?: TournamentQuotaUnlockSummary;
    }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cfg = getRazorpayQrCredentials();
  if (!cfg) {
    return { ok: false, status: 503, error: 'Razorpay credentials are not configured.' };
  }
  const cleanQrId = String(params.qrCodeId || '').trim();
  if (!/^qr_[A-Za-z0-9]+$/.test(cleanQrId)) {
    return { ok: false, status: 400, error: 'Valid qrCodeId is required.' };
  }
  const cleanCustomerId = sanitizeCustomerId(params.customerId);

  return withCustomerLock(cleanCustomerId, async () => {
    const existingPaid = Array.from(ordersMap.values()).find(
      (o) =>
        o.gateway_order_id === cleanQrId &&
        o.payment_status === 'PAID' &&
        sanitizeCustomerId(o.customer_id) === cleanCustomerId
    );
    if (existingPaid) {
      const validDays = Math.max(1, existingPaid.validDays || existingPaid.tickets_count || 1);
      const createdAt = existingPaid.paid_at || existingPaid.created_at;
      const expiresAt =
        existingPaid.expiresAt ||
        new Date((Date.parse(createdAt) || Date.now()) + validDays * MS_PER_DAY).toISOString();
      return {
        ok: true,
        paid: true,
        order: existingPaid,
        quotaUnlock: {
          orderId: existingPaid.order_id,
          utr: null,
          paymentId: existingPaid.gateway_payment_id,
          validDays,
          createdAt,
          expiresAt,
          status: 'UNLOCKED',
          orderStatus: 'paid',
          tournamentStatus: 'active',
          ticketsCount: validDays,
          amountPaid: existingPaid.total_amount_inr,
          unlockedAt: createdAt,
        },
      };
    }

    const authHeader = `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64')}`;
    const qrRes = await fetch(
      `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(cleanQrId)}`,
      { headers: { Authorization: authHeader } }
    ).catch(() => null);
    if (!qrRes || !qrRes.ok) {
      return { ok: true, paid: false, status: 'pending' };
    }
    const qrData = (await qrRes.json().catch(() => null)) as {
      id?: string;
      status?: string;
      payments_amount_received?: number;
      payments_count_received?: number;
      notes?: Record<string, string>;
    } | null;
    if (!qrData) {
      return { ok: true, paid: false, status: 'pending' };
    }

    const notes = qrData.notes || {};
    const noteKind = String(notes.kind || '');
    const noteCustomerId = sanitizeCustomerId(notes.customer_id || '');
    const safeDays = sanitizeTicketsCount(notes.selected_days || notes.days || 1);
    if (
      noteKind !== 'tournament_quota' ||
      !noteCustomerId ||
      noteCustomerId !== cleanCustomerId ||
      !safeDays
    ) {
      return { ok: false, status: 403, error: 'QR code does not belong to this account.' };
    }

    const expectedPaise = safeDays * TOURNAMENT_TICKET_PRICE_INR * 100;
    const amountReceived = Number(qrData.payments_amount_received || 0);
    const countReceived = Number(qrData.payments_count_received || 0);

    if (countReceived > 0 && amountReceived >= expectedPaise) {
      let gatewayPaymentId = `qrpay_${cleanQrId}`;
      try {
        const paysRes = await fetch(
          `https://api.razorpay.com/v1/payments/qr_codes/${encodeURIComponent(cleanQrId)}/payments`,
          { headers: { Authorization: authHeader } }
        );
        if (paysRes.ok) {
          const paysJson = (await paysRes.json().catch(() => null)) as {
            items?: Array<{ id?: string }>;
          } | null;
          const match = paysJson?.items?.find(
            (item) => typeof item?.id === 'string' && item.id.startsWith('pay_')
          );
          if (match?.id) gatewayPaymentId = match.id;
        }
      } catch {
        // Non-fatal fallback
      }

      const existingOrder = Array.from(ordersMap.values()).find(
        (o) =>
          o.gateway_order_id === cleanQrId ||
          (notes.order_id && o.order_id === notes.order_id)
      );
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + safeDays * MS_PER_DAY).toISOString();
      const paidOrder: TournamentPaymentOrder = {
        order_id: existingOrder?.order_id || notes.order_id || generateTournamentOrderId('TQRZP'),
        customer_id: cleanCustomerId,
        customer_name: existingOrder?.customer_name || params.customerName || cleanCustomerId,
        customer_email: existingOrder?.customer_email || '',
        customer_mobile: existingOrder?.customer_mobile || '',
        tickets_count: safeDays,
        selectedDays: safeDays,
        unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
        total_amount_inr: safeDays * TOURNAMENT_TICKET_PRICE_INR,
        currency: 'INR',
        payment_method: 'upi_qr',
        payment_status: 'PAID',
        status: 'UNLOCKED',
        qrOrderStatus: 'paid',
        validDays: safeDays,
        qrExpiresAt: existingOrder?.qrExpiresAt || null,
        expiresAt,
        utr: null,
        gateway_order_id: cleanQrId,
        gateway_payment_id: gatewayPaymentId,
        note: existingOrder?.note || notes.tournament_name || null,
        created_at: existingOrder?.created_at || nowIso,
        paid_at: nowIso,
        updated_at: nowIso,
      };

      ordersMap.set(paidOrder.order_id, paidOrder);
      flushStore();
      await persistOrderToSupabase(params.supabaseAdmin, paidOrder);

      return {
        ok: true,
        paid: true,
        order: paidOrder,
        quotaUnlock: {
          orderId: paidOrder.order_id,
          utr: null,
          paymentId: gatewayPaymentId,
          validDays: safeDays,
          createdAt: nowIso,
          expiresAt,
          status: 'UNLOCKED',
          orderStatus: 'paid',
          tournamentStatus: 'active',
          ticketsCount: safeDays,
          amountPaid: paidOrder.total_amount_inr,
          unlockedAt: nowIso,
        },
      };
    }

    if (qrData.status === 'closed') {
      return { ok: true, paid: false, status: 'closed' };
    }
    return { ok: true, paid: false, status: 'pending' };
  });
}
