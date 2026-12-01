export const TOURNAMENT_PRICE_PER_DAY_INR = 99;
export const MIN_TOURNAMENT_UNLOCK_DAYS = 1;
export const MAX_TOURNAMENT_UNLOCK_DAYS = 365;

export type TournamentCodeStatus = 'ACTIVE' | 'REDEEMED' | 'USED' | 'REVOKED';

export interface CreatedTournamentEntry {
  id: string;
  name: string;
  dates: string[];
  created_at: string;
}

export interface TournamentUnlockCodeRecord {
  code: string;
  duration_days: number;
  price_per_day_inr: number;
  total_price_inr: number;
  assigned_customer_id: string | null;
  customer_label: string;
  status: TournamentCodeStatus;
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
  created_tournaments?: CreatedTournamentEntry[];
}

export interface TournamentUnlockStatusResponse {
  ok: boolean;
  authenticated?: boolean;
  customerId?: string;
  pricePerDayInr: number;
  activePasses: TournamentUnlockCodeRecord[];
  usedPasses: TournamentUnlockCodeRecord[];
  error?: string;
}

export interface RedeemTournamentCodeResponse {
  ok: boolean;
  pricePerDayInr?: number;
  pass?: TournamentUnlockCodeRecord;
  activePasses?: TournamentUnlockCodeRecord[];
  usedPasses?: TournamentUnlockCodeRecord[];
  error?: string;
}

export interface ConsumeTournamentPassResponse {
  ok: boolean;
  pass?: TournamentUnlockCodeRecord;
  activePasses?: TournamentUnlockCodeRecord[];
  usedPasses?: TournamentUnlockCodeRecord[];
  error?: string;
}

export function normalizeUnlockCodeInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
}

export function formatPassExpiryDate(iso?: string | null): string {
  if (!iso) return 'Not activated';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Not activated';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export async function fetchCustomerTournamentUnlockStatus(
  authHeaders: Record<string, string>
): Promise<TournamentUnlockStatusResponse> {
  const res = await fetch('/api/tournaments/unlock/status', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      ...authHeaders,
    },
  });
  const data = (await res.json().catch(() => null)) as TournamentUnlockStatusResponse | null;
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      authenticated: false,
      pricePerDayInr: TOURNAMENT_PRICE_PER_DAY_INR,
      activePasses: [],
      usedPasses: [],
      error: data?.error || 'Could not load tournament unlock pass status.',
    };
  }
  return {
    ok: true,
    authenticated: data.authenticated ?? true,
    customerId: data.customerId,
    pricePerDayInr: data.pricePerDayInr ?? TOURNAMENT_PRICE_PER_DAY_INR,
    activePasses: Array.isArray(data.activePasses) ? data.activePasses : [],
    usedPasses: Array.isArray(data.usedPasses) ? data.usedPasses : [],
  };
}

export async function redeemCustomerTournamentCode(
  code: string,
  authHeaders: Record<string, string>
): Promise<RedeemTournamentCodeResponse> {
  const res = await fetch('/api/tournaments/unlock/redeem', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({ code: normalizeUnlockCodeInput(code) }),
  });
  const data = (await res.json().catch(() => null)) as RedeemTournamentCodeResponse | null;
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      error: data?.error || 'Invalid or expired Tournament Unlock Code.',
    };
  }
  return data;
}

export async function consumeCustomerTournamentPass(
  payload: {
    code: string;
    tournamentId: string;
    tournamentName: string;
    selectedDates: string[];
  },
  authHeaders: Record<string, string>
): Promise<ConsumeTournamentPassResponse> {
  const res = await fetch('/api/tournaments/unlock/consume', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as ConsumeTournamentPassResponse | null;
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      error:
        data?.error ||
        'Tournament creation is locked. Please redeem a valid Tournament Unlock Code first.',
    };
  }
  return data;
}
