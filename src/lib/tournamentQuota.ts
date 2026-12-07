import { useCallback, useEffect, useState } from 'react';
import { useOverlayAccess } from '../context/OverlayAccessContext';
import { toSafeErrorMessage, toSafeTimestampMs } from './safeRender';

export const TOURNAMENT_TICKET_PRICE_INR = 1;
export const TOURNAMENT_QUOTA_REFRESH_EVENT = 'starevent:tournament-quota-refresh';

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

export interface TournamentQuotaStatus {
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

export interface CreateTournamentUpiOrderResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  upiId?: string;
  payeeName?: string;
  upiUri?: string;
  qrDataUrl?: string;
  staticQrImageUrl?: string;
  error?: string;
}

export interface SubmitTournamentUtrResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  balanceTickets?: number;
  message?: string;
  error?: string;
}

export interface CreateTournamentRazorpayOrderResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  razorpayKeyId?: string;
  razorpayOrderId?: string;
  amountPaise?: number;
  error?: string;
}

export interface VerifyTournamentRazorpayResponse {
  ok: boolean;
  order?: TournamentPaymentOrder;
  balanceTickets?: number;
  error?: string;
}

export interface ConsumeTournamentQuotaResponse {
  ok: boolean;
  usageEntry?: TournamentTicketUsage;
  balanceTickets?: number;
  error?: string;
}

function makeEmptyQuotaStatus(loading = false): TournamentQuotaStatus {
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

export function emitTournamentQuotaRefresh(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TOURNAMENT_QUOTA_REFRESH_EVENT));
  }
}

export async function fetchTournamentQuotaStatus(
  authHeaders: Record<string, string>
): Promise<TournamentQuotaStatus> {
  try {
    const res = await fetch('/api/tournaments/quota/status', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...authHeaders,
      },
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !json?.ok) {
      return {
        ...makeEmptyQuotaStatus(false),
        authenticated: res.status !== 401,
        error: toSafeErrorMessage(json?.error, 'Could not load tournament balance.'),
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
  } catch {
    return {
      ...makeEmptyQuotaStatus(false),
      error: 'Network error loading tournament balance.',
    };
  }
}

export async function createTournamentUpiOrderApi(
  authHeaders: Record<string, string>,
  payload: {
    ticketsCount: number;
    customerEmail?: string;
    customerMobile?: string;
  }
): Promise<CreateTournamentUpiOrderResponse> {
  try {
    const res = await fetch('/api/tournaments/quota/create-upi-order', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => null)) as CreateTournamentUpiOrderResponse | null;
    if (!json) return { ok: false, error: 'Could not generate UPI QR order.' };
    return {
      ...json,
      error: json.error !== undefined ? toSafeErrorMessage(json.error, 'Could not generate UPI QR order.') : undefined,
    };
  } catch {
    return { ok: false, error: 'Network error generating UPI QR code.' };
  }
}

export async function submitTournamentUtrApi(
  authHeaders: Record<string, string>,
  payload: { orderId: string; utr: string }
): Promise<SubmitTournamentUtrResponse> {
  try {
    const res = await fetch('/api/tournaments/quota/submit-utr', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => null)) as SubmitTournamentUtrResponse | null;
    if (!json) return { ok: false, error: 'Could not submit payment UTR.' };
    return {
      ...json,
      message: json.message !== undefined ? toSafeErrorMessage(json.message, '') : undefined,
      error: json.error !== undefined ? toSafeErrorMessage(json.error, 'Could not submit payment UTR.') : undefined,
    };
  } catch {
    return { ok: false, error: 'Network error submitting payment UTR.' };
  }
}

export async function createTournamentRazorpayOrderApi(
  authHeaders: Record<string, string>,
  payload: {
    ticketsCount: number;
    customerEmail?: string;
    customerMobile?: string;
  }
): Promise<CreateTournamentRazorpayOrderResponse> {
  try {
    const res = await fetch('/api/tournaments/quota/create-razorpay-order', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => null)) as CreateTournamentRazorpayOrderResponse | null;
    if (!json) return { ok: false, error: 'Could not create Razorpay order.' };
    return {
      ...json,
      error: json.error !== undefined ? toSafeErrorMessage(json.error, 'Could not create Razorpay order.') : undefined,
    };
  } catch {
    return { ok: false, error: 'Network error creating Razorpay order.' };
  }
}

export async function verifyTournamentRazorpayApi(
  authHeaders: Record<string, string>,
  payload: {
    orderId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }
): Promise<VerifyTournamentRazorpayResponse> {
  try {
    const res = await fetch('/api/tournaments/quota/verify-razorpay', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => null)) as VerifyTournamentRazorpayResponse | null;
    if (!json) return { ok: false, error: 'Could not verify Razorpay payment.' };
    return {
      ...json,
      error: json.error !== undefined ? toSafeErrorMessage(json.error, 'Could not verify Razorpay payment.') : undefined,
    };
  } catch {
    return { ok: false, error: 'Network error verifying Razorpay payment.' };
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
  try {
    const res = await fetch('/api/tournaments/quota/consume', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => null)) as ConsumeTournamentQuotaResponse | null;
    if (!json) {
      return { ok: false, error: 'Could not verify tournament ticket balance.' };
    }
    return {
      ...json,
      error:
        json.error !== undefined
          ? toSafeErrorMessage(json.error, 'Could not verify tournament ticket balance.')
          : undefined,
    };
  } catch {
    return { ok: false, error: 'Network error checking tournament balance.' };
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

export function useTournamentQuota(): {
  quota: TournamentQuotaStatus;
  refresh: () => Promise<TournamentQuotaStatus>;
} {
  const { session, getPaymentAuthHeaders } = useOverlayAccess();
  const [quota, setQuota] = useState<TournamentQuotaStatus>(() => makeEmptyQuotaStatus(true));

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
