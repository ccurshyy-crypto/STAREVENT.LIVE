import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { subscribeUserThemeUnlocksRtdb } from './rtdbDatabase';
import type { OverlayThemeId } from '../types/cricketSuite';

export type UnlockItemId =
  | OverlayThemeId
  | 'auction-scoreboard'
  | 'wedding-bottom-frame';
export type ThemeUnlockDays = 1 | 3 | 7;

export const AUCTION_UNLOCK_THEME_ID = 'auction-scoreboard' as const;
export const AUCTION_UNLOCK_PRICE_INR = 3500;
export const WEDDING_FRAME_THEME_ID = 'wedding-bottom-frame' as const;
export const WEDDING_FRAME_PRICE_PER_DAY_INR = 50;
export const WEDDING_FRAME_DURATION_OPTIONS: readonly ThemeDurationOption[] = [
  {
    days: 1,
    shortTitle: '1 Day (24 Hours)',
    label: '1 Day — ₹50',
    amountInr: 50,
  },
  {
    days: 3,
    shortTitle: '3 Days (72 Hours)',
    label: '3 Days — ₹150',
    amountInr: 150,
  },
  {
    days: 7,
    shortTitle: '7 Days',
    label: '7 Days — ₹350',
    amountInr: 350,
  },
] as const;

export function hasWeddingFrameAdminAccess(userId: string | null | undefined): boolean {
  return ADMIN_ACCESS_IDS.has(normalizeThemeUnlockUserId(userId));
}
export const ADMIN_GRANTED_AUCTION_IDS: ReadonlySet<string> = new Set([
  'TENNISCRICKETIN',
  'STAREVENTLIVE2652',
  'SAHYADRIEVENTLIVE',
]);

export const ISPL_THEME_ID = 'ispl-pro' as const;
export const ISPL_EARLY_ACCESS_IDS: ReadonlySet<string> = new Set([
  'STAREVENTLIVE2652',
  'TENNISCRICKETIN',
  'SAHYADRIEVENTLIVE',
]);

export function hasIsplThemeAccess(userId: string | null | undefined): boolean {
  return ISPL_EARLY_ACCESS_IDS.has(normalizeThemeUnlockUserId(userId));
}

export const STAR_PULSE_THEME_ID = 'star-pulse-pro' as const;
export const STAR_PULSE_EARLY_ACCESS_IDS: ReadonlySet<string> = new Set([
  'STAREVENTLIVE2652',
  'SAHYADRIEVENTLIVE',
]);

export function hasStarPulseThemeAccess(_userId?: string | null | undefined): boolean {
  return true;
}

export const CARBON_RED_PRO_THEME_ID = 'carbon-red-pro' as const;
export const CARBON_RED_PRICE_PER_DAY_INR = 0;
export const CARBON_RED_EARLY_ACCESS_IDS: ReadonlySet<string> = new Set([
  'SAHYADRIEVENTLIVE',
  'STAREVENTLIVE2652',
  'TENNISCRICKETIN',
]);

export function hasCarbonRedEarlyAccess(userId: string | null | undefined): boolean {
  return CARBON_RED_EARLY_ACCESS_IDS.has(normalizeThemeUnlockUserId(userId));
}

export const ADMIN_ACCESS_IDS: ReadonlySet<string> = new Set([
  'STAREVENTLIVE2652',
]);

export function hasAdminFreeAccess(userId: string | null | undefined): boolean {
  return ADMIN_ACCESS_IDS.has(normalizeThemeUnlockUserId(userId));
}

export const CPL_THEME_ID = 'cpl-pro' as const;
export function hasCplThemeAccess(userId: string | null | undefined): boolean {
  return hasAdminFreeAccess(userId);
}

export const CUSTOM_THEME_FIXED_PRICE_BY_USER: Readonly<
  Record<string, Readonly<Partial<Record<UnlockItemId, number>>>>
> = {};

export function getCustomThemeFixedPriceInr(
  userId: string | null | undefined,
  themeId: UnlockItemId
): number | null {
  const normalized = normalizeThemeUnlockUserId(userId);
  if (!normalized) return null;
  const userPricing = CUSTOM_THEME_FIXED_PRICE_BY_USER[normalized];
  const customPrice = userPricing?.[themeId];
  if (typeof customPrice === 'number' && Number.isFinite(customPrice) && customPrice > 0) {
    return customPrice;
  }
  return null;
}

export function isAdminGrantedAuctionUser(userId: string | null | undefined): boolean {
  return ADMIN_GRANTED_AUCTION_IDS.has(normalizeThemeUnlockUserId(userId));
}

export interface ThemeDurationOption {
  days: ThemeUnlockDays;
  shortTitle: string;
  label: string;
  amountInr: number;
}

export const THEME_PRICE_PER_DAY_INR = 0;

export const CARBON_RED_DURATION_OPTIONS: readonly ThemeDurationOption[] = [
  {
    days: 1,
    shortTitle: '1 Day (24 Hours)',
    label: '1 Day (24 Hours) - Free',
    amountInr: 0,
  },
  {
    days: 3,
    shortTitle: '3 Days (72 Hours)',
    label: '3 Days (72 Hours) - Free',
    amountInr: 0,
  },
  {
    days: 7,
    shortTitle: '7 Days',
    label: '7 Days - Free',
    amountInr: 0,
  },
] as const;

export const THEME_DURATION_OPTIONS: readonly ThemeDurationOption[] = [
  {
    days: 1,
    shortTitle: '1 Day (24 Hours)',
    label: '1 Day (24 Hours) - Free',
    amountInr: 0,
  },
  {
    days: 3,
    shortTitle: '3 Days (72 Hours)',
    label: '3 Days (72 Hours) - Free',
    amountInr: 0,
  },
  {
    days: 7,
    shortTitle: '7 Days',
    label: '7 Days - Free',
    amountInr: 0,
  },
] as const;

export interface ThemeUnlockRecord {
  themeId: UnlockItemId;
  unlockedAt: number;
  expiresAt: number;
  days: number;
  amountInr: number;
  qrCodeId?: string;
  paymentId?: string;
  source?: string;
}

export type UserUnlockedThemesMap = Partial<Record<UnlockItemId, ThemeUnlockRecord>>;

export interface CreateThemeQrResponse {
  ok: boolean;
  configRequired?: boolean;
  razorpayFallbackAvailable?: boolean;
  error?: string;
  qrCodeId?: string;
  imageUrl?: string;
  shortUrl?: string | null;
  amountInr?: number;
  amountPaise?: number;
  closeBy?: number;
  expiresAtMs?: number;
  userId?: string;
  themeId?: UnlockItemId;
  themeName?: string;
  days?: number;
}

export interface CreateThemeOrderResponse {
  ok: boolean;
  configRequired?: boolean;
  error?: string;
  keyId?: string;
  orderId?: string;
  amountInr?: number;
  amountPaise?: number;
  currency?: string;
  userId?: string;
  themeId?: UnlockItemId;
  themeName?: string;
  days?: number;
}

export interface VerifyThemeOrderResponse {
  ok: boolean;
  unlocked?: boolean;
  error?: string;
  userId?: string;
  themeId?: UnlockItemId;
  entry?: ThemeUnlockRecord | null;
  unlockedThemes?: UserUnlockedThemesMap;
}

const VALID_THEME_IDS: ReadonlySet<string> = new Set([
  'lightning-pro',
  'carbon-red-pro',
  'ispl-pro',
  'star-pulse-pro',
  'wc-16x9-pro',
  'cpl-pro',
  AUCTION_UNLOCK_THEME_ID,
  WEDDING_FRAME_THEME_ID,
]);

export function normalizeThemeUnlockUserId(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

export function isThemeUnlockActive(
  record: ThemeUnlockRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  return Boolean(
    record &&
      typeof record.expiresAt === 'number' &&
      Number.isFinite(record.expiresAt) &&
      nowMs < record.expiresAt
  );
}

export function formatThemeRemainingTime(
  expiresAt: number,
  nowMs: number = Date.now()
): string {
  const remainingMs = expiresAt - nowMs;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return 'Expired';
  }
  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `Active: ${days}d ${hours}h ${minutes}m remaining`;
  }
  if (hours > 0) {
    return `Active: ${hours}h ${minutes}m remaining`;
  }
  if (minutes > 0) {
    return `Active: ${minutes}m ${seconds}s remaining`;
  }
  return `Active: ${seconds}s remaining`;
}

function sanitizeUnlockMap(raw: unknown): UserUnlockedThemesMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: UserUnlockedThemesMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_THEME_IDS.has(key) || !value || typeof value !== 'object') continue;
    const rec = value as Record<string, unknown>;
    const unlockedAt = Number(rec.unlockedAt ?? 0);
    const expiresAt = Number(rec.expiresAt ?? 0);
    const days = Number(rec.days ?? 1);
    const amountInr = Number(
      rec.amountInr ??
        (key === AUCTION_UNLOCK_THEME_ID
          ? AUCTION_UNLOCK_PRICE_INR
          : key === WEDDING_FRAME_THEME_ID
            ? days * WEDDING_FRAME_PRICE_PER_DAY_INR
            : key === CARBON_RED_PRO_THEME_ID
              ? days * CARBON_RED_PRICE_PER_DAY_INR
              : days * THEME_PRICE_PER_DAY_INR)
    );
    if (!Number.isFinite(expiresAt) || expiresAt <= 0) continue;
    result[key as UnlockItemId] = {
      themeId: key as UnlockItemId,
      unlockedAt: Number.isFinite(unlockedAt) ? unlockedAt : 0,
      expiresAt,
      days: Number.isFinite(days) && days > 0 ? days : 1,
      amountInr: Number.isFinite(amountInr) && amountInr > 0 ? amountInr : 1,
      qrCodeId: typeof rec.qrCodeId === 'string' ? rec.qrCodeId : undefined,
      paymentId: typeof rec.paymentId === 'string' ? rec.paymentId : undefined,
      source: typeof rec.source === 'string' ? rec.source : undefined,
    };
  }
  return result;
}

function mergeUnlockMaps(
  prev: UserUnlockedThemesMap,
  incoming: UserUnlockedThemesMap
): UserUnlockedThemesMap {
  const merged: UserUnlockedThemesMap = { ...prev };
  let changed = false;
  for (const [key, entry] of Object.entries(incoming)) {
    if (!entry) continue;
    const themeKey = key as UnlockItemId;
    const existing = merged[themeKey];
    if (!existing || entry.expiresAt > existing.expiresAt) {
      merged[themeKey] = entry;
      changed = true;
    }
  }
  return changed ? merged : prev;
}

export async function createThemeUpiQr(params: {
  userId: string;
  themeId: UnlockItemId;
  days: ThemeUnlockDays;
}): Promise<CreateThemeQrResponse> {
  const res = await fetch('/api/create-theme-qr', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      userId: normalizeThemeUnlockUserId(params.userId),
      themeId: params.themeId,
      days: params.days,
    }),
  });

  const json = (await res.json().catch(() => null)) as CreateThemeQrResponse | null;
  if (!json) {
    return {
      ok: false,
      error: `Unexpected server response (${res.status}).`,
    };
  }
  return json;
}

export async function createThemeRazorpayOrder(params: {
  userId: string;
  themeId: UnlockItemId;
  days: ThemeUnlockDays;
}): Promise<CreateThemeOrderResponse> {
  const res = await fetch('/api/create-theme-order', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      userId: normalizeThemeUnlockUserId(params.userId),
      themeId: params.themeId,
      days: params.days,
    }),
  });

  const json = (await res.json().catch(() => null)) as CreateThemeOrderResponse | null;
  if (!json) {
    return {
      ok: false,
      error: `Unexpected server response (${res.status}).`,
    };
  }
  return json;
}

export async function verifyThemeRazorpayOrder(params: {
  userId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<VerifyThemeOrderResponse> {
  const res = await fetch('/api/verify-theme-order', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      userId: normalizeThemeUnlockUserId(params.userId),
      razorpayOrderId: params.razorpayOrderId,
      razorpayPaymentId: params.razorpayPaymentId,
      razorpaySignature: params.razorpaySignature,
    }),
  });

  const json = (await res.json().catch(() => null)) as VerifyThemeOrderResponse | null;
  if (!json) {
    return {
      ok: false,
      unlocked: false,
      error: `Unexpected verification response (${res.status}).`,
    };
  }
  return json;
}

export async function fetchUserThemeUnlocks(
  rawUserId: string,
  qrCodeId?: string
): Promise<{
  ok: boolean;
  serverNow: number;
  unlockedThemes: UserUnlockedThemesMap;
}> {
  const userId = normalizeThemeUnlockUserId(rawUserId);
  if (!userId) {
    return { ok: false, serverNow: Date.now(), unlockedThemes: {} };
  }
  const params = new URLSearchParams({ userId });
  if (qrCodeId && qrCodeId.trim()) {
    params.set('qrCodeId', qrCodeId.trim());
  }
  const res = await fetch(`/api/theme-unlocks?${params.toString()}`, {
    cache: 'no-store',
    credentials: 'include',
  });
  const json = (await res.json().catch(() => null)) as {
    ok?: boolean;
    serverNow?: number;
    unlockedThemes?: unknown;
  } | null;

  if (!res.ok || !json?.ok) {
    return { ok: false, serverNow: Date.now(), unlockedThemes: {} };
  }
  return {
    ok: true,
    serverNow:
      typeof json.serverNow === 'number' && Number.isFinite(json.serverNow)
        ? json.serverNow
        : Date.now(),
    unlockedThemes: sanitizeUnlockMap(json.unlockedThemes),
  };
}

export function useThemeQrUnlocks(rawUserId: string) {
  const userId = useMemo(() => normalizeThemeUnlockUserId(rawUserId), [rawUserId]);
  const [unlockedThemes, setUnlockedThemes] = useState<UserUnlockedThemesMap>({});
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Reset map when switching accounts
  useEffect(() => {
    setUnlockedThemes({});
    setLoading(Boolean(userId));
  }, [userId]);

  // Live clock ticker: auto-locks themes immediately when Date.now() >= expiresAt
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const mergeIncoming = useCallback((incoming: UserUnlockedThemesMap) => {
    if (!mountedRef.current) return;
    setUnlockedThemes((prev) => mergeUnlockMaps(prev, incoming));
  }, []);

  const refreshUnlocks = useCallback(
    async (qrCodeId?: string): Promise<UserUnlockedThemesMap> => {
      if (!userId) return {};
      try {
        const result = await fetchUserThemeUnlocks(userId, qrCodeId);
        if (result.ok) {
          mergeIncoming(result.unlockedThemes);
          return result.unlockedThemes;
        }
      } catch {
        // Non-fatal network error
      } finally {
        if (mountedRef.current) setLoading(false);
      }
      return {};
    },
    [userId, mergeIncoming]
  );

  // 1. Initial API fetch + periodic sync
  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    void refreshUnlocks();
  }, [userId, refreshUnlocks]);

  // 2. Real-time Firestore onSnapshot listener (/userThemeUnlocks/{userId})
  useEffect(() => {
    if (!userId) return;
    let unsub: (() => void) | undefined;
    try {
      const ref = doc(db, 'userThemeUnlocks', userId);
      unsub = onSnapshot(
        ref,
        (snap) => {
          if (!mountedRef.current) return;
          if (snap.exists()) {
            const data = snap.data() as { unlockedThemes?: unknown } | undefined;
            if (data?.unlockedThemes) {
              mergeIncoming(sanitizeUnlockMap(data.unlockedThemes));
            }
          }
          setLoading(false);
        },
        () => {
          // Non-fatal if offline or Firestore doc not yet created
        }
      );
    } catch {
      // Non-fatal
    }
    return () => {
      if (unsub) unsub();
    };
  }, [userId, mergeIncoming]);

  // 2B. Real-time Firebase RTDB listener (/userThemeUnlocks/{userId}/unlockedThemes)
  useEffect(() => {
    if (!userId) return;
    const unsubRtdb = subscribeUserThemeUnlocksRtdb(userId, (rawUnlockedThemes) => {
      if (!mountedRef.current) return;
      mergeIncoming(sanitizeUnlockMap(rawUnlockedThemes));
      setLoading(false);
    });
    return () => {
      unsubRtdb();
    };
  }, [userId, mergeIncoming]);

  // 3. Real-time Server-Sent Events listener (/api/theme-unlocks/stream on Express runtime)
  useEffect(() => {
    if (!userId || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return;
    }
    let closed = false;
    let source: EventSource | null = null;
    try {
      source = new EventSource(
        `/api/theme-unlocks/stream?userId=${encodeURIComponent(userId)}`
      );
      source.addEventListener('unlocks', (evt) => {
        if (closed) return;
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as {
            unlockedThemes?: unknown;
          };
          if (parsed?.unlockedThemes) {
            mergeIncoming(sanitizeUnlockMap(parsed.unlockedThemes));
          }
        } catch {
          // Ignore malformed event
        }
      });
      source.onerror = () => {
        // On Cloudflare Pages (where /stream is not mounted), close quietly without retry noise
        source?.close();
        closed = true;
      };
    } catch {
      // Ignore EventSource construction errors
    }

    return () => {
      closed = true;
      source?.close();
    };
  }, [userId, mergeIncoming]);

  const isAuctionAdminGranted = useMemo(
    () => isAdminGrantedAuctionUser(userId),
    [userId]
  );

  const isCarbonRedEarlyAccess = useMemo(
    () => hasCarbonRedEarlyAccess(userId),
    [userId]
  );

  const isThemeActive = useCallback(
    (themeId: UnlockItemId): boolean => {
      if (themeId === AUCTION_UNLOCK_THEME_ID && isAuctionAdminGranted) {
        return true;
      }
      if (themeId === CARBON_RED_PRO_THEME_ID && isCarbonRedEarlyAccess) {
        return true;
      }
      return isThemeUnlockActive(unlockedThemes[themeId], nowMs);
    },
    [unlockedThemes, nowMs, isAuctionAdminGranted, isCarbonRedEarlyAccess]
  );

  const getThemeEntry = useCallback(
    (themeId: UnlockItemId): ThemeUnlockRecord | null => {
      if (themeId === AUCTION_UNLOCK_THEME_ID && isAuctionAdminGranted) {
        return (
          unlockedThemes[themeId] || {
            themeId: AUCTION_UNLOCK_THEME_ID,
            unlockedAt: nowMs,
            expiresAt: nowMs + 3650 * 86_400_000,
            days: 3650,
            amountInr: 0,
            source: 'admin_grant',
          }
        );
      }
      if (themeId === CARBON_RED_PRO_THEME_ID && isCarbonRedEarlyAccess) {
        return (
          unlockedThemes[themeId] || {
            themeId: CARBON_RED_PRO_THEME_ID,
            unlockedAt: nowMs,
            expiresAt: nowMs + 3650 * 86_400_000,
            days: 3650,
            amountInr: 0,
            source: 'early_access',
          }
        );
      }
      return unlockedThemes[themeId] || null;
    },
    [unlockedThemes, isAuctionAdminGranted, isCarbonRedEarlyAccess, nowMs]
  );

  return {
    userId,
    unlockedThemes,
    nowMs,
    loading,
    isThemeActive,
    getThemeEntry,
    refreshUnlocks,
  };
}
