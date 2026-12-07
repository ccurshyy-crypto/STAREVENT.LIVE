import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import {
  OWNER_UPI_ID,
  OWNER_UPI_PAYEE_NAME,
  OWNER_UPI_STATIC_QR_IMAGE,
  sanitizeCustomerId,
  sanitizeOrderId,
  sanitizeUpiUtr,
} from './cashfreePayments';

export const TOURNAMENT_TICKET_PRICE_INR = 1;
export const MIN_TOURNAMENT_TICKETS = 1;
export const MAX_TOURNAMENT_TICKETS = 10;

export type TournamentPaymentMethod = 'upi_qr' | 'razorpay' | 'cashfree' | 'admin_grant';
export type TournamentPaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';

export interface TournamentPaymentOrder {
  order_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_mobile: string;
  tickets_count: number;
  unit_price_inr: number;
  total_amount_inr: number;
  currency: 'INR';
  payment_method: TournamentPaymentMethod;
  payment_status: TournamentPaymentStatus;
  utr: string | null;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  note: string | null;
  created_at: string;
  paid_at: string | null;
  updated_at: string;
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

const STORE_FILE_PATH = path.join('/tmp', 'starevent-tournament-payments.json');

let storeLoaded = false;
const ordersMap = new Map<string, TournamentPaymentOrder>();
const usageList: TournamentTicketUsage[] = [];
const customerLocks = new Map<string, Promise<unknown>>();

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
          ordersMap.set(order.order_id, order);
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
  } catch {
    // Ignore read errors on fresh/ephemeral container startup
  }
}

function flushStore(): void {
  try {
    const payload: TournamentPaymentsStoreData = {
      orders: Array.from(ordersMap.values()),
      usage: usageList,
    };
    const tmpPath = `${STORE_FILE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_FILE_PATH);
  } catch {
    // Keep in-memory state intact even if /tmp is read-only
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

export function getRazorpayConfig(): { keyId: string; keySecret: string } | null {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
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

export function computeCustomerTournamentQuota(customerId: string): {
  balanceTickets: number;
  totalPurchasedTickets: number;
  totalUsedTickets: number;
  payments: TournamentPaymentOrder[];
  usage: TournamentTicketUsage[];
} {
  ensureStoreLoaded();
  const cleanId = sanitizeCustomerId(customerId);
  const payments = Array.from(ordersMap.values())
    .filter((o) => sanitizeCustomerId(o.customer_id) === cleanId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const usage = usageList
    .filter((u) => sanitizeCustomerId(u.customer_id) === cleanId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const totalPurchasedTickets = payments
    .filter((o) => o.payment_status === 'PAID')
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

export async function createTournamentUpiQrOrder(params: {
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  ticketsCount: number;
}): Promise<{
  order: TournamentPaymentOrder;
  upiId: string;
  payeeName: string;
  upiUri: string;
  qrDataUrl: string;
  staticQrImageUrl: string;
}> {
  ensureStoreLoaded();
  const cleanId = sanitizeCustomerId(params.customerId);
  const count = sanitizeTicketsCount(params.ticketsCount);
  if (!count) {
    throw new Error(
      `Please select between ${MIN_TOURNAMENT_TICKETS} and ${MAX_TOURNAMENT_TICKETS} tournament tickets.`
    );
  }

  const totalAmountInr = count * TOURNAMENT_TICKET_PRICE_INR;
  const orderId = generateTournamentOrderId('TQUPI');
  const nowIso = new Date().toISOString();

  const note = `Tournament Quota ${count}T ${orderId.slice(-6)}`;
  const upiParams = new URLSearchParams({
    pa: OWNER_UPI_ID,
    pn: OWNER_UPI_PAYEE_NAME,
    am: totalAmountInr.toFixed(2),
    cu: 'INR',
    tr: orderId,
    tn: note,
  });
  const upiUri = `upi://pay?${upiParams.toString()}`;
  const qrDataUrl = await QRCode.toDataURL(upiUri, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 300,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });

  const order: TournamentPaymentOrder = {
    order_id: orderId,
    customer_id: cleanId,
    customer_name: params.customerName.trim().slice(0, 100) || cleanId,
    customer_email: params.customerEmail.trim().slice(0, 120),
    customer_mobile: params.customerMobile.trim().slice(0, 24),
    tickets_count: count,
    unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
    total_amount_inr: totalAmountInr,
    currency: 'INR',
    payment_method: 'upi_qr',
    payment_status: 'PENDING',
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

  return {
    order,
    upiId: OWNER_UPI_ID,
    payeeName: OWNER_UPI_PAYEE_NAME,
    upiUri,
    qrDataUrl,
    staticQrImageUrl: OWNER_UPI_STATIC_QR_IMAGE,
  };
}

export async function submitTournamentUpiProof(params: {
  customerId: string;
  orderId: string;
  utrRaw: unknown;
}): Promise<
  | { ok: true; order: TournamentPaymentOrder; message: string }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cleanOrderId = sanitizeOrderId(params.orderId);
  if (!cleanOrderId) {
    return { ok: false, status: 400, error: 'Valid Order ID is required.' };
  }
  const utr = sanitizeUpiUtr(params.utrRaw);
  if (!utr) {
    return {
      ok: false,
      status: 400,
      error: 'Please enter the exact 12-digit numeric UPI UTR / Reference number.',
    };
  }

  return withCustomerLock(params.customerId, async () => {
    const existing = ordersMap.get(cleanOrderId);
    if (!existing) {
      return { ok: false, status: 404, error: 'Tournament payment order not found.' };
    }
    if (sanitizeCustomerId(existing.customer_id) !== sanitizeCustomerId(params.customerId)) {
      return { ok: false, status: 403, error: 'This payment order does not belong to your account.' };
    }
    if (existing.payment_status === 'PAID') {
      return {
        ok: true,
        order: existing,
        message: 'Payment is already verified and tickets have been credited.',
      };
    }
    if (existing.payment_status === 'FAILED' || existing.payment_status === 'CANCELLED') {
      return {
        ok: false,
        status: 400,
        error: 'This order was rejected or cancelled. Please create a fresh payment.',
      };
    }

    // Block reused UTRs across all tournament payment orders
    for (const other of ordersMap.values()) {
      if (other.order_id !== existing.order_id && other.utr === utr) {
        return {
          ok: false,
          status: 409,
          error: 'This 12-digit UTR number has already been used on another order.',
        };
      }
    }

    const updated: TournamentPaymentOrder = {
      ...existing,
      utr,
      payment_status: 'PENDING',
      note: 'UTR submitted — pending owner verification',
      updated_at: new Date().toISOString(),
    };
    ordersMap.set(cleanOrderId, updated);
    flushStore();

    return {
      ok: true,
      order: updated,
      message:
        'UTR submitted! Tickets will be credited automatically as soon as your ₹' +
        updated.total_amount_inr +
        ' payment is verified.',
    };
  });
}

export async function createTournamentRazorpayOrder(params: {
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  ticketsCount: number;
}): Promise<
  | {
      ok: true;
      order: TournamentPaymentOrder;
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
      error: 'Razorpay gateway keys are not configured on the server. Please use UPI QR.',
    };
  }
  const count = sanitizeTicketsCount(params.ticketsCount);
  if (!count) {
    return {
      ok: false,
      status: 400,
      error: `Select between ${MIN_TOURNAMENT_TICKETS} and ${MAX_TOURNAMENT_TICKETS} tickets.`,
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

  const nowIso = new Date().toISOString();
  const order: TournamentPaymentOrder = {
    order_id: orderId,
    customer_id: sanitizeCustomerId(params.customerId),
    customer_name: params.customerName.trim().slice(0, 100) || params.customerId,
    customer_email: params.customerEmail.trim().slice(0, 120),
    customer_mobile: params.customerMobile.trim().slice(0, 24),
    tickets_count: count,
    unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
    total_amount_inr: totalAmountInr,
    currency: 'INR',
    payment_method: 'razorpay',
    payment_status: 'PENDING',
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

  return {
    ok: true,
    order,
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
}): Promise<
  | { ok: true; order: TournamentPaymentOrder }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cfg = getRazorpayConfig();
  if (!cfg) {
    return { ok: false, status: 503, error: 'Razorpay is not configured on the server.' };
  }

  const cleanOrderId = sanitizeOrderId(params.orderId);
  if (!cleanOrderId) {
    return { ok: false, status: 400, error: 'Valid Order ID is required.' };
  }

  return withCustomerLock(params.customerId, async () => {
    const existing = ordersMap.get(cleanOrderId);
    if (!existing) {
      return { ok: false, status: 404, error: 'Order not found.' };
    }
    if (sanitizeCustomerId(existing.customer_id) !== sanitizeCustomerId(params.customerId)) {
      return { ok: false, status: 403, error: 'Order belongs to another customer.' };
    }
    if (existing.payment_status === 'PAID') {
      return { ok: true, order: existing };
    }
    if (!existing.gateway_order_id || existing.gateway_order_id !== params.razorpayOrderId) {
      return { ok: false, status: 400, error: 'Razorpay order mismatch.' };
    }

    const expectedSig = crypto
      .createHmac('sha256', cfg.keySecret)
      .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
      .digest('hex');

    const providedBuf = Buffer.from(String(params.razorpaySignature || ''), 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return { ok: false, status: 400, error: 'Invalid Razorpay payment signature.' };
    }

    const nowIso = new Date().toISOString();
    const paidOrder: TournamentPaymentOrder = {
      ...existing,
      payment_status: 'PAID',
      gateway_payment_id: params.razorpayPaymentId.slice(0, 120),
      note: 'Verified via Razorpay HMAC signature',
      paid_at: nowIso,
      updated_at: nowIso,
    };
    ordersMap.set(cleanOrderId, paidOrder);
    flushStore();

    return { ok: true, order: paidOrder };
  });
}

export async function consumeCustomerTournamentTicket(params: {
  customerId: string;
  tournamentId: string;
  tournamentName: string;
  dates: string[];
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
    const quota = computeCustomerTournamentQuota(cleanId);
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

    return {
      ok: true,
      usageEntry: entry,
      balanceTickets: Math.max(0, quota.balanceTickets - 1),
    };
  });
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
}): Promise<
  | { ok: true; order: TournamentPaymentOrder; balanceTickets: number }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cleanOrderId = sanitizeOrderId(params.orderId);
  if (!cleanOrderId) {
    return { ok: false, status: 400, error: 'Valid Order ID is required.' };
  }
  const existing = ordersMap.get(cleanOrderId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Tournament payment order not found.' };
  }

  return withCustomerLock(existing.customer_id, async () => {
    const current = ordersMap.get(cleanOrderId);
    if (!current) {
      return { ok: false, status: 404, error: 'Tournament payment order not found.' };
    }
    const nowIso = new Date().toISOString();
    const updated: TournamentPaymentOrder = {
      ...current,
      payment_status: 'PAID',
      paid_at: current.paid_at || nowIso,
      note: `Approved by ${params.actor}`,
      updated_at: nowIso,
    };
    ordersMap.set(cleanOrderId, updated);
    flushStore();

    const quota = computeCustomerTournamentQuota(updated.customer_id);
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
}): Promise<
  | { ok: true; order: TournamentPaymentOrder }
  | { ok: false; status: number; error: string }
> {
  ensureStoreLoaded();
  const cleanOrderId = sanitizeOrderId(params.orderId);
  if (!cleanOrderId) {
    return { ok: false, status: 400, error: 'Valid Order ID is required.' };
  }
  const existing = ordersMap.get(cleanOrderId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Tournament payment order not found.' };
  }

  return withCustomerLock(existing.customer_id, async () => {
    const current = ordersMap.get(cleanOrderId);
    if (!current) {
      return { ok: false, status: 404, error: 'Tournament payment order not found.' };
    }
    const updated: TournamentPaymentOrder = {
      ...current,
      payment_status: 'FAILED',
      note: params.reason?.trim() || `Rejected by ${params.actor}`,
      updated_at: new Date().toISOString(),
    };
    ordersMap.set(cleanOrderId, updated);
    flushStore();
    return { ok: true, order: updated };
  });
}

export async function adminGrantTournamentTickets(params: {
  customerId: string;
  ticketsCount: number;
  actor: string;
  reason?: string;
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
    const nowIso = new Date().toISOString();
    const orderId = generateTournamentOrderId('TQADM');
    const order: TournamentPaymentOrder = {
      order_id: orderId,
      customer_id: cleanId,
      customer_name: cleanId,
      customer_email: '',
      customer_mobile: '',
      tickets_count: count,
      unit_price_inr: TOURNAMENT_TICKET_PRICE_INR,
      total_amount_inr: count * TOURNAMENT_TICKET_PRICE_INR,
      currency: 'INR',
      payment_method: 'admin_grant',
      payment_status: 'PAID',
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

    const quota = computeCustomerTournamentQuota(cleanId);
    return {
      ok: true,
      order,
      balanceTickets: quota.balanceTickets,
    };
  });
}
