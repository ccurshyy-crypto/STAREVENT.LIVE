import { toSafeErrorMessage } from './safeRender';

export const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

export function isLiveRazorpayKeyId(keyId: string): boolean {
  return /^rzp_live_[A-Za-z0-9]+$/.test(keyId.trim());
}

export function isTestRazorpayKeyId(keyId: string): boolean {
  return keyId.trim().startsWith('rzp_test_');
}

export interface RazorpayCheckoutSuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

export interface RazorpayCheckoutFailureResponse {
  error?:
    | {
        code?: unknown;
        description?: unknown;
        reason?: unknown;
        message?: unknown;
        source?: unknown;
        step?: unknown;
        metadata?: unknown;
      }
    | unknown;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  notes?: Record<string, string>;
  theme?: {
    color?: string;
  };
  modal?: {
    ondismiss?: () => void;
    escape?: boolean;
    backdropclose?: boolean;
  };
  retry?: {
    enabled?: boolean;
    max_count?: number;
  };
  handler: (response: RazorpayCheckoutSuccessResponse) => void | Promise<void>;
}

export interface RazorpayCheckoutInstance {
  open: () => void;
  close?: () => void;
  on?: (
    event: 'payment.failed',
    callback: (response: RazorpayCheckoutFailureResponse) => void
  ) => void;
}

export type RazorpayConstructor = new (
  options: RazorpayCheckoutOptions
) => RazorpayCheckoutInstance;

export function getRazorpayKeyId(): string {
  const fromEnv =
    typeof import.meta !== 'undefined'
      ? ((import.meta.env?.VITE_RAZORPAY_KEY_ID as string | undefined) || '').trim()
      : '';
  return isLiveRazorpayKeyId(fromEnv) ? fromEnv : '';
}

export function getWindowRazorpay(): RazorpayConstructor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
  return typeof ctor === 'function' ? ctor : null;
}

function waitForExistingScript(maxWaitMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (getWindowRazorpay()) {
      resolve(true);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (getWindowRazorpay()) {
        window.clearInterval(timer);
        resolve(true);
        return;
      }
      if (Date.now() - started >= maxWaitMs) {
        window.clearInterval(timer);
        resolve(false);
      }
    }, 100);
  });
}

function injectFreshRazorpayScript(timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let finished = false;
    const done = (ok: boolean) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(hardTimer);
      window.clearInterval(pollTimer);
      resolve(ok);
    };

    const script = document.createElement('script');
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.dataset.razorpayDynamic = 'true';
    script.onload = () => done(Boolean(getWindowRazorpay()));
    script.onerror = () => done(false);

    const pollTimer = window.setInterval(() => {
      if (getWindowRazorpay()) {
        done(true);
      }
    }, 120);

    const hardTimer = window.setTimeout(() => {
      done(Boolean(getWindowRazorpay()));
    }, timeoutMs);

    document.head.appendChild(script);
  });
}

let inFlightScriptLoad: Promise<boolean> | null = null;

/**
 * Loads `https://checkout.razorpay.com/v1/checkout.js` safely with bounded timeout
 * and automatic stale `<script>` recovery so Razorpay Checkout NEVER hangs forever
 * on "Processing Payment...".
 */
export async function loadRazorpayCheckoutScript(timeoutMs = 10_000): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (getWindowRazorpay()) return true;

  if (inFlightScriptLoad) {
    return inFlightScriptLoad;
  }

  inFlightScriptLoad = (async () => {
    try {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`
      );
      if (existing) {
        // Give the deferred/in-flight script in index.html a brief window to finish
        const loadedFromExisting = await waitForExistingScript(1600);
        if (loadedFromExisting) return true;
        // Stale or failed tag in head — remove and inject a fresh script tag
        try {
          existing.remove();
        } catch {
          // ignore DOM removal error
        }
      }

      return await injectFreshRazorpayScript(timeoutMs);
    } finally {
      inFlightScriptLoad = null;
    }
  })();

  return inFlightScriptLoad;
}

export const DEFAULT_RAZORPAY_PREFILL_EMAIL = 'stareventlive@gmail.com';
export const DEFAULT_RAZORPAY_PREFILL_CONTACT = '+919890175727';

/**
 * Sanitizes Razorpay `prefill` fields so placeholder strings like "—", "N/A",
 * or malformed mobile numbers never cause Razorpay Checkout validation errors.
 * Falls back to the studio's official email & phone so Razorpay never shows
 * stale cached contact details.
 */
export function sanitizeRazorpayPrefill(raw: {
  name?: unknown;
  email?: unknown;
  contact?: unknown;
}): { name?: string; email: string; contact: string } {
  const prefill: { name?: string; email: string; contact: string } = {
    email: DEFAULT_RAZORPAY_PREFILL_EMAIL,
    contact: DEFAULT_RAZORPAY_PREFILL_CONTACT,
  };

  if (typeof raw.name === 'string') {
    const cleanName = raw.name.trim();
    if (cleanName && cleanName !== '—' && cleanName !== '-' && cleanName.toLowerCase() !== 'n/a') {
      prefill.name = cleanName.slice(0, 80);
    }
  }

  if (typeof raw.email === 'string') {
    const cleanEmail = raw.email.trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      prefill.email = cleanEmail.slice(0, 120);
    }
  }

  if (typeof raw.contact === 'string') {
    const digits = raw.contact.replace(/\D/g, '');
    if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
      prefill.contact = `+91${digits}`;
    } else if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
      prefill.contact = `+${digits}`;
    }
  }

  return prefill;
}

export function extractRazorpayFailureMessage(
  failPayload: RazorpayCheckoutFailureResponse | unknown,
  fallback = 'Razorpay payment failed. Please try again.'
): string {
  if (failPayload && typeof failPayload === 'object') {
    const rec = failPayload as {
      error?: { description?: unknown; reason?: unknown; message?: unknown } | unknown;
    };
    if (rec.error && typeof rec.error === 'object') {
      const inner = rec.error as {
        description?: unknown;
        reason?: unknown;
        message?: unknown;
      };
      if (typeof inner.description === 'string' && inner.description.trim()) {
        return inner.description.trim();
      }
      if (typeof inner.message === 'string' && inner.message.trim()) {
        return inner.message.trim();
      }
      if (typeof inner.reason === 'string' && inner.reason.trim()) {
        return inner.reason.trim();
      }
    }
  }
  return toSafeErrorMessage(failPayload, fallback);
}
