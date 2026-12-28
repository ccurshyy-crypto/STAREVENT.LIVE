/**
 * Safe rendering & Firestore/API value normalization helpers.
 *
 * Guarantees that plain JS objects (such as Firestore Timestamps
 * `{ seconds, nanoseconds }`, raw Razorpay error/response objects,
 * `Date` instances, or unexpected nested API payloads) can NEVER be
 * rendered directly as React children (preventing Minified React Error #31).
 */

interface FirestoreTimestampLike {
  seconds?: number;
  nanoseconds?: number;
  _seconds?: number;
  _nanoseconds?: number;
  toDate?: () => Date;
  toMillis?: () => number;
}

/**
 * Returns true if the value looks like a Firestore Timestamp (either an SDK
 * instance with `.toDate()` / `.toMillis()` or a plain serialized object with
 * `{ seconds, nanoseconds }` / `{ _seconds, _nanoseconds }`).
 */
export function isFirestoreTimestampLike(value: unknown): value is FirestoreTimestampLike {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.toDate === 'function' && (typeof obj.seconds === 'number' || typeof obj.toMillis === 'function')) {
    return true;
  }
  if (typeof obj.seconds === 'number' && typeof obj.nanoseconds === 'number') {
    const keys = Object.keys(obj);
    return keys.length <= 4;
  }
  if (typeof obj._seconds === 'number' && typeof obj._nanoseconds === 'number') {
    const keys = Object.keys(obj);
    return keys.length <= 4;
  }
  return false;
}

/**
 * Converts a Firestore Timestamp, Date, number (ms), or ISO string into a
 * valid millisecond timestamp, or `fallback` if invalid.
 */
export function toSafeTimestampMs(value: unknown, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : fallback;
  }
  if (isFirestoreTimestampLike(value)) {
    try {
      if (typeof value.toMillis === 'function') {
        const ms = value.toMillis();
        if (typeof ms === 'number' && Number.isFinite(ms)) return ms;
      }
      if (typeof value.toDate === 'function') {
        const ms = value.toDate().getTime();
        if (Number.isFinite(ms)) return ms;
      }
      const secs = typeof value.seconds === 'number' ? value.seconds : value._seconds;
      const nanos = typeof value.nanoseconds === 'number' ? value.nanoseconds : (value._nanoseconds ?? 0);
      if (typeof secs === 'number' && Number.isFinite(secs)) {
        return Math.round(secs * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
      }
    } catch {
      return fallback;
    }
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : fallback;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

/**
 * Converts an unknown date value (YYYY-MM-DD, ISO string, Date, Firestore
 * Timestamp, or epoch ms) into an ISO string (`YYYY-MM-DDTHH:mm:ss.sssZ` or
 * preserved `YYYY-MM-DD`). Never returns an object.
 */
export function toSafeIsoDateString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || fallback;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? value.toISOString() : fallback;
  }
  if (isFirestoreTimestampLike(value)) {
    const ms = toSafeTimestampMs(value, NaN);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : fallback;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString() : fallback;
  }
  return fallback;
}

/**
 * Converts an unknown date value into a `YYYY-MM-DD` local/ISO date key.
 */
export function toSafeYmdString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return trimmed.slice(0, 10);
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms)) return new Date(ms).toISOString().slice(0, 10);
    return trimmed || fallback;
  }
  const iso = toSafeIsoDateString(value, '');
  if (!iso) return fallback;
  return iso.length >= 10 ? iso.slice(0, 10) : fallback;
}

/**
 * Extracts a safe human-readable error message from ANY thrown value, API JSON
 * error, Razorpay failure payload, or nested object. ALWAYS returns a non-empty
 * plain string (never an object).
 */
export function toSafeErrorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  const seen = new Set<unknown>();

  const extract = (input: unknown, depth: number): string => {
    if (input === null || input === undefined || depth > 5) return '';
    if (typeof input === 'string') {
      const trimmed = input.trim();
      return trimmed;
    }
    if (typeof input === 'number' || typeof input === 'boolean') {
      return String(input);
    }
    if (input instanceof Date) {
      return Number.isFinite(input.getTime()) ? input.toISOString() : '';
    }
    if (isFirestoreTimestampLike(input)) {
      return toSafeIsoDateString(input, '');
    }
    if (typeof input === 'object') {
      if (seen.has(input)) return '';
      seen.add(input);

      if (input instanceof Error) {
        const msg = extract(input.message, depth + 1);
        if (msg) return msg;
      }

      if (Array.isArray(input)) {
        const joined = input
          .map((item) => extract(item, depth + 1))
          .filter(Boolean)
          .join('; ');
        if (joined) return joined;
      }

      const rec = input as Record<string, unknown>;
      // Priority fields used by Razorpay, Firebase, Supabase, Fetch/Express APIs
      const candidateKeys = [
        'description',
        'message',
        'error',
        'reason',
        'detail',
        'details',
        'error_description',
        'statusText',
        'code',
      ];
      for (const key of candidateKeys) {
        if (key in rec && rec[key] !== undefined && rec[key] !== null) {
          const found = extract(rec[key], depth + 1);
          if (found) return found;
        }
      }
    }
    return '';
  };

  const resolved = extract(err, 0);
  return resolved || fallback;
}

/**
 * Guarantees a value is converted to a plain `string` safe for JSX rendering.
 * Never returns an object, array, symbol, or function.
 */
export function toSafeText(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : fallback;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : fallback;
  }
  if (isFirestoreTimestampLike(value)) {
    return toSafeIsoDateString(value, fallback);
  }
  if (Array.isArray(value)) {
    const parts = value.map((v) => toSafeText(v, '')).filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : fallback;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    for (const key of ['label', 'name', 'title', 'text', 'value', 'message', 'description', 'id']) {
      const candidate = rec[key];
      if (typeof candidate === 'string' && candidate.trim()) return candidate;
      if (typeof candidate === 'number' && Number.isFinite(candidate)) return String(candidate);
    }
    return fallback;
  }
  return fallback;
}

/**
 * Safely coerces an unknown value to a finite number.
 */
export function toSafeNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

/**
 * Recursively converts any Firestore `Timestamp` instances (`toDate()` or
 * `{ seconds, nanoseconds }`) and `Date` instances inside arbitrary loaded
 * documents into plain ISO strings so they can NEVER crash React rendering.
 */
export function unwrapFirestoreValues<T>(value: T, depth = 0): T {
  if (value === null || value === undefined || depth > 14) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Date) {
    return (Number.isFinite(value.getTime()) ? value.toISOString() : '') as unknown as T;
  }
  if (isFirestoreTimestampLike(value)) {
    return toSafeIsoDateString(value, '') as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => unwrapFirestoreValues(item, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'function' || typeof v === 'symbol') continue;
    out[k] = unwrapFirestoreValues(v, depth + 1);
  }
  return out as T;
}

/**
 * Guarantees a value is a real array.
 * - Returns the original array reference untouched when already an array (zero allocation).
 * - Converts Firebase RTDB numeric-keyed / dictionary objects (`{ 0: ..., 1: ... }`) into arrays.
 * - Falls back to `[]` for `undefined`, `null`, or primitives so `.map()` can never crash.
 */
export function toSafeArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === 'object' && !(value instanceof Date) && !isFirestoreTimestampLike(value)) {
    return Object.values(value as Record<string, unknown>).filter(
      (item): item is T => item !== null && item !== undefined
    );
  }
  return [];
}

