import { useCallback, useEffect, useState } from 'react';
import { useOverlayAccess } from '../context/OverlayAccessContext';
import { toSafeErrorMessage, toSafeTimestampMs } from './safeRender';

export const TOURNAMENT_TICKET_PRICE_INR = 99;
export const TOURNAMENT_MIN_DAYS = 1;
export const TOURNAMENT_MAX_DAYS = 30;
export const TOURNAMENT_VALIDITY_PRESETS = [1, 2, 3, 7, 15, 30] as const;
export const QR_SESSION_TTL_MS = 30 * 60 * 1000;
export const TOURNAMENT_QUOTA_REFRESH_EVENT = 'starevent:tournament-quota-refresh';

export type TournamentPaymentMethod = 'upi_qr' | 'razorpay' | 'cashfree' | 'admin_grant';
export type TournamentPaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
export type TournamentOrderQuotaStatus = 'PENDING' | 'UNLOCKED' | 'FAILED' | 'CANCELLED';
export type QrOrderStatus = 'pending' | 'paid' | 'failed' | 'cancelled';

export interface TournamentPaymentOrder {
  order_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_mobile: string;
  tickets_count: number;
  selectedDays?: number;
  unit_price_inr: number;
  total_amount_inr: number;
  currency: 'INR';
  payment_method: TournamentPaymentMethod;
  payment_status: TournamentPaymentStatus;
  status?: TournamentOrderQuotaStatus;
  qrOrderStatus?: QrOrderStatus;
  validDays?: number;
  qrExpiresAt?: string | null;
  expiresAt?: string | null;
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
  paymentId?: string | null;
  validDays: number;
  createdAt?: string;
  expiresAt: string;
  status: 'UNLOCKED';
  orderStatus?: 'paid';
  tournamentStatus?: 'active';
  ticketsCount: number;
  amountPaid: number;
  unlockedAt: string;
}

export interface ActiveQrOrderSession {
  orderId: string;
  orderToken: string | null;
  selectedDays: number;
  amount: number;
  upiId: string;
  payeeName: string;
  upiUri: string;
  qrDataUrl: string;
  staticQrImageUrl: string;
  createdAt: string;
  qrExpiresAt: string;
}

const ACTIVE_QR_ORDER_STORAGE_PREFIX = 'starevent_active_qr_order_v2:';

export function clampTournamentDays(raw: unknown, fallback = 1): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(TOURNAMENT_MAX_DAYS, Math.max(TOURNAMENT_MIN_DAYS, Math.floor(num)));
}

export function saveActiveQrOrderSession(scopeKey: string, session: ActiveQrOrderSession): void {
  if (typeof window === 'undefined' || !scopeKey) return;
  try {
    window.localStorage.setItem(
      `${ACTIVE_QR_ORDER_STORAGE_PREFIX}${scopeKey}`,
      JSON.stringify(session)
    );
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function loadActiveQrOrderSession(scopeKey: string): ActiveQrOrderSession | null {
  if (typeof window === 'undefined' || !scopeKey) return null;
  try {
    const raw = window.localStorage.getItem(`${ACTIVE_QR_ORDER_STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveQrOrderSession> | null;
    if (
      !parsed ||
      typeof parsed.orderId !== 'string' ||
      !parsed.orderId ||
      typeof parsed.qrExpiresAt !== 'string'
    ) {
      return null;
    }
    const expiresMs = Date.parse(parsed.qrExpiresAt);
    if (!Number.isFinite(expiresMs) || Date.now() >= expiresMs) {
      window.localStorage.removeItem(`${ACTIVE_QR_ORDER_STORAGE_PREFIX}${scopeKey}`);
      return null;
    }
    return {
      orderId: parsed.orderId,
      orderToken: typeof parsed.orderToken === 'string' ? parsed.orderToken : null,
      selectedDays: clampTournamentDays(parsed.selectedDays, 1),
      amount:
        typeof parsed.amount === 'number' && Number.isFinite(parsed.amount)
          ? parsed.amount
          : clampTournamentDays(parsed.selectedDays, 1) * TOURNAMENT_TICKET_PRICE_INR,
      upiId: typeof parsed.upiId === 'string' ? parsed.upiId : 'crushyyphotography@oksbi',
      payeeName: typeof parsed.payeeName === 'string' ? parsed.payeeName : 'Crushyyphotography',
      upiUri: typeof parsed.upiUri === 'string' ? parsed.upiUri : '',
      qrDataUrl: typeof parsed.qrDataUrl === 'string' ? parsed.qrDataUrl : '',
      staticQrImageUrl:
        typeof parsed.staticQrImageUrl === 'string'
          ? parsed.staticQrImageUrl
          : '/assets/aistudio/crushyyphotography_upi_qr_36a031a0.jpeg',
      createdAt:
        typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      qrExpiresAt: parsed.qrExpiresAt,
    };
  } catch {
    return null;
  }
}

export function clearActiveQrOrderSession(scopeKey: string): void {
  if (typeof window === 'undefined' || !scopeKey) return;
  try {
    window.localStorage.removeItem(`${ACTIVE_QR_ORDER_STORAGE_PREFIX}${scopeKey}`);
  } catch {
    // Ignore
  }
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

export interface TournamentQuotaStatusState {
  loading: boolean;
  authenticated: boolean;
  customerId: string | null;
  pricePerTicketInr: number;
  balanceTickets: number;
  totalPurchasedTickets: number;
  totalUsedTickets: number;
  payments: TournamentPaymentOrder[];
  usage: TournamentTicketUsage[];
  ownerUpiId: string;
  ownerUpiName: string;
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  error?: string;
}

export type TournamentQuotaStatus = TournamentQuotaStatusState;

export interface CreateTournamentUpiOrderResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  orderToken?: string | null;
  selectedDays?: number;
  amount?: number;
  qrExpiresAt?: string;
  upiId?: string;
  payeeName?: string;
  upiUri?: string;
  qrDataUrl?: string;
  staticQrImageUrl?: string;
  warnings?: string[];
  code?: string;
  details?: string;
  httpStatus?: number;
  error?: string;
}

export interface SubmitTournamentUtrResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  quotaUnlock?: TournamentQuotaUnlockSummary;
  balanceTickets?: number;
  message?: string;
  warnings?: string[];
  code?: string;
  details?: string;
  httpStatus?: number;
  error?: string;
}

export interface CreateTournamentRazorpayOrderResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  selectedDays?: number;
  razorpayKeyId?: string;
  razorpayOrderId?: string;
  amountPaise?: number;
  code?: string;
  details?: string;
  httpStatus?: number;
  error?: string;
}

export interface VerifyTournamentRazorpayResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  quotaUnlock?: TournamentQuotaUnlockSummary;
  balanceTickets?: number;
  code?: string;
  details?: string;
  httpStatus?: number;
  error?: string;
}

export interface CreateTournamentRazorpayQrResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  orderId?: string;
  qrCodeId?: string;
  imageUrl?: string;
  shortUrl?: string | null;
  amountInr?: number;
  amountPaise?: number;
  selectedDays?: number;
  closeBy?: number;
  expiresAtMs?: number;
  razorpayFallbackAvailable?: boolean;
  configRequired?: boolean;
  code?: string;
  httpStatus?: number;
  error?: string;
}

export interface CheckTournamentRazorpayQrResponse {
  ok: boolean;
  paid?: boolean;
  status?: string;
  order?: TournamentPaymentOrder;
  quotaUnlock?: TournamentQuotaUnlockSummary;
  balanceTickets?: number;
  httpStatus?: number;
  error?: string;
}

export interface ConsumeTournamentQuotaResponse {
  ok: boolean;
  usageEntry?: TournamentTicketUsage;
  balanceTickets?: number;
  code?: string;
  details?: string;
  httpStatus?: number;
  error?: string;
}

function makeEmptyQuotaStatus(loading = false): TournamentQuotaStatusState {
  return {
    loading,
    authenticated: false,
    customerId: null,
    pricePerTicketInr: TOURNAMENT_TICKET_PRICE_INR,
    balanceTickets: 0,
    totalPurchasedTickets: 0,
    totalUsedTickets: 0,
    payments: [],
    usage: [],
    ownerUpiId: 'crushyyphotography@oksbi',
    ownerUpiName: 'Crushyyphotography',
    razorpayConfigured: false,
    razorpayKeyId: null,
  };
}

async function parseQuotaApiResponse<T extends { ok?: boolean; error?: unknown; code?: unknown; details?: unknown }>(
  res: Response,
  endpoint: string,
  fallbackError: string
): Promise<{
  ok: boolean;
  json: T | null;
  httpStatus: number;
  error?: string;
  code?: string;
  details?: string;
}> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (readErr) {
    console.error('[TournamentQuotaAPI] Failed reading response body:', {
      endpoint,
      status: res.status,
      readErr,
    });
    return {
      ok: false,
      json: null,
      httpStatus: res.status,
      error: `${fallbackError} (HTTP ${res.status})`,
    };
  }

  let parsed: T | null = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok || !parsed?.ok) {
    const snippet = rawText
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);

    const parsedError =
      parsed && parsed.error !== undefined ? toSafeErrorMessage(parsed.error, '') : '';
    const parsedDetails =
      parsed && typeof parsed.details === 'string' && parsed.details.trim()
        ? parsed.details.trim()
        : undefined;
    const parsedCode =
      parsed && typeof parsed.code === 'string' && parsed.code.trim()
        ? parsed.code.trim()
        : undefined;

    let finalError = parsedError;
    if (!finalError) {
      if (snippet) {
        finalError = `${fallbackError} (HTTP ${res.status}: ${snippet})`;
      } else {
        finalError = `${fallbackError} (HTTP ${res.status})`;
      }
    }

    console.error('[TournamentQuotaAPI] Request failed:', {
      endpoint,
      httpStatus: res.status,
      code: parsedCode,
      error: finalError,
      details: parsedDetails,
      rawSnippet: snippet || undefined,
    });

    return {
      ok: false,
      json: parsed,
      httpStatus: res.status,
      error: finalError,
      code: parsedCode,
      details: parsedDetails,
    };
  }

  return {
    ok: true,
    json: parsed,
    httpStatus: res.status,
  };
}

export function emitTournamentQuotaRefresh(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TOURNAMENT_QUOTA_REFRESH_EVENT));
  }
}

export async function fetchTournamentQuotaStatus(
  authHeaders: Record<string, string>
): Promise<TournamentQuotaStatusState> {
  const endpoint = '/api/tournaments/quota/status';
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...authHeaders,
      },
    });
    const parsed = await parseQuotaApiResponse<Record<string, unknown>>(
      res,
      endpoint,
      'Could not load tournament balance.'
    );
    const json = parsed.json;
    if (!parsed.ok || !json) {
      return {
        ...makeEmptyQuotaStatus(false),
        authenticated: res.status !== 401,
        error: parsed.error || 'Could not load tournament balance.',
      };
    }
    return {
      loading: false,
      authenticated: true,
      customerId: typeof json.customerId === 'string' ? json.customerId : null,
      pricePerTicketInr:
        typeof json.pricePerTicketInr === 'number'
          ? json.pricePerTicketInr
          : TOURNAMENT_TICKET_PRICE_INR,
      balanceTickets: typeof json.balanceTickets === 'number' ? json.balanceTickets : 0,
      totalPurchasedTickets:
        typeof json.totalPurchasedTickets === 'number' ? json.totalPurchasedTickets : 0,
      totalUsedTickets: typeof json.totalUsedTickets === 'number' ? json.totalUsedTickets : 0,
      payments: Array.isArray(json.payments) ? (json.payments as TournamentPaymentOrder[]) : [],
      usage: Array.isArray(json.usage) ? (json.usage as TournamentTicketUsage[]) : [],
      ownerUpiId:
        typeof json.ownerUpiId === 'string' ? json.ownerUpiId : 'crushyyphotography@oksbi',
      ownerUpiName:
        typeof json.ownerUpiName === 'string' ? json.ownerUpiName : 'Crushyyphotography',
      razorpayConfigured: json.razorpayConfigured === true,
      razorpayKeyId: typeof json.razorpayKeyId === 'string' ? json.razorpayKeyId : null,
    };
  } catch (netErr) {
    console.error('[TournamentQuotaAPI] Network error:', { endpoint, netErr });
    return {
      ...makeEmptyQuotaStatus(false),
      error: toSafeErrorMessage(netErr, 'Network error loading tournament balance.'),
    };
  }
}

export async function createTournamentUpiOrderApi(
  authHeaders: Record<string, string>,
  payload: {
    ticketsCount: number;
    selectedDays?: number;
    customerEmail?: string;
    customerMobile?: string;
  }
): Promise<CreateTournamentUpiOrderResponse> {
  const endpoint = '/api/tournaments/quota/create-upi-order';
  const days = clampTournamentDays(payload.selectedDays ?? payload.ticketsCount, 1);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        ...payload,
        ticketsCount: days,
        selectedDays: days,
      }),
    });
    const parsed = await parseQuotaApiResponse<CreateTournamentUpiOrderResponse>(
      res,
      endpoint,
      'Could not generate UPI QR order.'
    );
    if (!parsed.ok || !parsed.json) {
      return {
        ok: false,
        httpStatus: parsed.httpStatus,
        code: parsed.code,
        details: parsed.details,
        error: parsed.error || 'Could not generate UPI QR order.',
      };
    }
    return {
      ...parsed.json,
      httpStatus: parsed.httpStatus,
      error:
        parsed.json.error !== undefined
          ? toSafeErrorMessage(parsed.json.error, 'Could not generate UPI QR order.')
          : undefined,
    };
  } catch (netErr) {
    console.error('[TournamentQuotaAPI] Network error:', { endpoint, netErr });
    return {
      ok: false,
      error: toSafeErrorMessage(netErr, 'Network error generating UPI QR code.'),
    };
  }
}

export async function submitTournamentUtrApi(
  authHeaders: Record<string, string>,
  payload: {
    orderId?: string;
    utr: string;
    selectedDays?: number;
    ticketsCount?: number;
    orderToken?: string | null;
  }
): Promise<SubmitTournamentUtrResponse> {
  const endpoint = '/api/tournaments/quota/submit-utr';
  const days = clampTournamentDays(payload.selectedDays ?? payload.ticketsCount ?? 1, 1);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        ...payload,
        selectedDays: days,
        ticketsCount: days,
      }),
    });
    const parsed = await parseQuotaApiResponse<SubmitTournamentUtrResponse>(
      res,
      endpoint,
      'Could not submit payment UTR.'
    );
    if (!parsed.ok || !parsed.json) {
      return {
        ok: false,
        httpStatus: parsed.httpStatus,
        code: parsed.code,
        details: parsed.details,
        error: parsed.error || 'Could not submit payment UTR.',
      };
    }
    return {
      ...parsed.json,
      httpStatus: parsed.httpStatus,
      message:
        parsed.json.message !== undefined ? toSafeErrorMessage(parsed.json.message, '') : undefined,
      error:
        parsed.json.error !== undefined
          ? toSafeErrorMessage(parsed.json.error, 'Could not submit payment UTR.')
          : undefined,
    };
  } catch (netErr) {
    console.error('[TournamentQuotaAPI] Network error:', { endpoint, netErr });
    return {
      ok: false,
      error: toSafeErrorMessage(netErr, 'Network error submitting payment UTR.'),
    };
  }
}

export async function createTournamentRazorpayOrderApi(
  authHeaders: Record<string, string>,
  payload: {
    ticketsCount: number;
    selectedDays?: number;
    customerEmail?: string;
    customerMobile?: string;
  }
): Promise<CreateTournamentRazorpayOrderResponse> {
  const endpoint = '/api/tournaments/quota/create-razorpay-order';
  const days = clampTournamentDays(payload.selectedDays ?? payload.ticketsCount, 1);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        ...payload,
        ticketsCount: days,
        selectedDays: days,
      }),
    });
    const parsed = await parseQuotaApiResponse<CreateTournamentRazorpayOrderResponse>(
      res,
      endpoint,
      'Could not create Razorpay order.'
    );
    if (!parsed.ok || !parsed.json) {
      return {
        ok: false,
        httpStatus: parsed.httpStatus,
        code: parsed.code,
        details: parsed.details,
        error: parsed.error || 'Could not create Razorpay order.',
      };
    }
    return {
      ...parsed.json,
      httpStatus: parsed.httpStatus,
      error:
        parsed.json.error !== undefined
          ? toSafeErrorMessage(parsed.json.error, 'Could not create Razorpay order.')
          : undefined,
    };
  } catch (netErr) {
    console.error('[TournamentQuotaAPI] Network error:', { endpoint, netErr });
    return {
      ok: false,
      error: toSafeErrorMessage(netErr, 'Network error creating Razorpay order.'),
    };
  }
}

export async function verifyTournamentRazorpayApi(
  authHeaders: Record<string, string>,
  payload: {
    orderId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    selectedDays?: number;
  }
): Promise<VerifyTournamentRazorpayResponse> {
  const endpoint = '/api/tournaments/quota/verify-razorpay';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    const parsed = await parseQuotaApiResponse<VerifyTournamentRazorpayResponse>(
      res,
      endpoint,
      'Could not verify Razorpay payment.'
    );
    if (!parsed.ok || !parsed.json) {
      return {
        ok: false,
        httpStatus: parsed.httpStatus,
        code: parsed.code,
        details: parsed.details,
        error: parsed.error || 'Could not verify Razorpay payment.',
      };
    }
    return {
      ...parsed.json,
      httpStatus: parsed.httpStatus,
      error:
        parsed.json.error !== undefined
          ? toSafeErrorMessage(parsed.json.error, 'Could not verify Razorpay payment.')
          : undefined,
    };
  } catch (netErr) {
    console.error('[TournamentQuotaAPI] Network error:', { endpoint, netErr });
    return {
      ok: false,
      error: toSafeErrorMessage(netErr, 'Network error verifying Razorpay payment.'),
    };
  }
}

export async function consumeTournamentTicketApi(
  authHeaders: Record<string, string>,
  payload: {
    tournamentId: string;
    tournamentName: string;
    dates: string[];
  }
): Promise<ConsumeTournamentQuotaResponse> {
  const endpoint = '/api/tournaments/quota/consume';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    const parsed = await parseQuotaApiResponse<ConsumeTournamentQuotaResponse>(
      res,
      endpoint,
      'Could not verify tournament ticket balance.'
    );
    if (!parsed.ok || !parsed.json) {
      return {
        ok: false,
        httpStatus: parsed.httpStatus,
        code: parsed.code,
        details: parsed.details,
        error: parsed.error || 'Could not verify tournament ticket balance.',
      };
    }
    return {
      ...parsed.json,
      httpStatus: parsed.httpStatus,
      error:
        parsed.json.error !== undefined
          ? toSafeErrorMessage(parsed.json.error, 'Could not verify tournament ticket balance.')
          : undefined,
    };
  } catch (netErr) {
    console.error('[TournamentQuotaAPI] Network error:', { endpoint, netErr });
    return {
      ok: false,
      error: toSafeErrorMessage(netErr, 'Network error checking tournament balance.'),
    };
  }
}

export async function createTournamentRazorpayQrApi(
  authHeaders: Record<string, string>,
  payload: {
    selectedDays: number;
    tournamentName?: string;
    mode?: 'quota' | 'create' | 'renew';
    customerEmail?: string;
    customerMobile?: string;
  }
): Promise<CreateTournamentRazorpayQrResponse> {
  const endpoint = '/api/tournaments/quota/create-razorpay-qr';
  const days = clampTournamentDays(payload.selectedDays, 1);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        ...payload,
        selectedDays: days,
        ticketsCount: days,
      }),
    });
    const parsed = await parseQuotaApiResponse<CreateTournamentRazorpayQrResponse>(
      res,
      endpoint,
      'Could not generate Razorpay UPI QR.'
    );
    if (!parsed.ok || !parsed.json) {
      return {
        ok: false,
        httpStatus: parsed.httpStatus,
        code: parsed.code,
        razorpayFallbackAvailable: parsed.json?.razorpayFallbackAvailable,
        configRequired: parsed.json?.configRequired,
        error: parsed.error || 'Could not generate Razorpay UPI QR.',
      };
    }
    return {
      ...parsed.json,
      httpStatus: parsed.httpStatus,
      error:
        parsed.json.error !== undefined
          ? toSafeErrorMessage(parsed.json.error, 'Could not generate Razorpay UPI QR.')
          : undefined,
    };
  } catch (netErr) {
    console.error('[TournamentQuotaAPI] Network error:', { endpoint, netErr });
    return {
      ok: false,
      razorpayFallbackAvailable: true,
      error: toSafeErrorMessage(netErr, 'Network error generating Razorpay UPI QR.'),
    };
  }
}

export async function checkTournamentRazorpayQrApi(
  authHeaders: Record<string, string>,
  qrCodeId: string
): Promise<CheckTournamentRazorpayQrResponse> {
  const endpoint = `/api/tournaments/quota/check-razorpay-qr?qrCodeId=${encodeURIComponent(qrCodeId)}`;
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...authHeaders,
      },
    });
    const parsed = await parseQuotaApiResponse<CheckTournamentRazorpayQrResponse>(
      res,
      endpoint,
      'Could not check QR payment status.'
    );
    if (!parsed.ok || !parsed.json) {
      return {
        ok: false,
        httpStatus: parsed.httpStatus,
        error: parsed.error || 'Could not check QR payment status.',
      };
    }
    return {
      ...parsed.json,
      httpStatus: parsed.httpStatus,
    };
  } catch {
    return { ok: false, paid: false, status: 'pending' };
  }
}

export function formatPaymentDateLong(iso?: unknown): string {
  const ms = toSafeTimestampMs(iso, NaN);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatPaymentDateTimeLong(iso?: unknown): string {
  const ms = toSafeTimestampMs(iso, NaN);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function useTournamentQuota(): {
  quota: TournamentQuotaStatusState;
  refresh: () => Promise<TournamentQuotaStatusState>;
} {
  const { session, getPaymentAuthHeaders } = useOverlayAccess();
  const [quota, setQuota] = useState<TournamentQuotaStatusState>(() => makeEmptyQuotaStatus(true));

  const refresh = useCallback(async () => {
    const headers = await getPaymentAuthHeaders();
    const next = await fetchTournamentQuotaStatus(headers);
    setQuota(next);
    return next;
  }, [getPaymentAuthHeaders]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const headers = await getPaymentAuthHeaders();
      const next = await fetchTournamentQuotaStatus(headers);
      if (active) setQuota(next);
    };
    void load();

    const onRefresh = () => {
      void load();
    };
    window.addEventListener(TOURNAMENT_QUOTA_REFRESH_EVENT, onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      active = false;
      window.removeEventListener(TOURNAMENT_QUOTA_REFRESH_EVENT, onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [session?.accessId, getPaymentAuthHeaders]);

  return { quota, refresh };
}
