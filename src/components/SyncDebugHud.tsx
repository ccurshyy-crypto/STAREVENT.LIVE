import { useEffect, useState } from 'react';
import type { LiveSyncConnectionStatus } from '../lib/rtdbLiveSync';

interface SyncDebugHudProps {
  roomId: string;
  matchId?: string;
  status: LiveSyncConnectionStatus;
  rtdbStatus?: LiveSyncConnectionStatus;
  rtdbError?: string | null;
  lastUpdatedAt: number | null;
  revision?: number;
  source?: 'supabase' | 'sse' | 'firestore' | 'rtdb' | 'both' | 'local' | 'none';
  label?: string;
  onRetry?: () => void;
}

function formatClock(ts: number | null): string {
  if (!ts || !Number.isFinite(ts)) return 'Waiting...';
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return 'Just now';
  }
}

function getStatusBadgeMeta(status: LiveSyncConnectionStatus): {
  dotColor: string;
  textColor: string;
  text: string;
  isError: boolean;
} {
  switch (status) {
    case 'connected':
      return {
        dotColor: 'bg-emerald-400',
        textColor: 'text-emerald-300',
        text: 'CONNECTED',
        isError: false,
      };
    case 'syncing':
      return {
        dotColor: 'bg-amber-400',
        textColor: 'text-amber-300',
        text: 'SYNCING',
        isError: false,
      };
    case 'reconnecting':
      return {
        dotColor: 'bg-amber-400',
        textColor: 'text-amber-300',
        text: 'RECONNECTING',
        isError: false,
      };
    case 'permission-error':
      return {
        dotColor: 'bg-red-500',
        textColor: 'text-red-300',
        text: 'PERMISSION ERROR',
        isError: true,
      };
    case 'network-error':
      return {
        dotColor: 'bg-red-500',
        textColor: 'text-red-300',
        text: 'NETWORK ERROR',
        isError: true,
      };
    case 'auth-required':
      return {
        dotColor: 'bg-amber-400',
        textColor: 'text-amber-300',
        text: 'AUTH NEEDED',
        isError: false,
      };
    default:
      return {
        dotColor: 'bg-red-500',
        textColor: 'text-red-300',
        text: 'OFFLINE',
        isError: true,
      };
  }
}

/**
 * Lightweight real-time connection & sync status indicator for OBS / vMix Browser Source overlays.
 * - Shows a compact corner live status pill on connect with Firebase RTDB state + last updated timestamp,
 *   then gently minimizes to a tiny translucent status dot after 8 seconds of steady connection.
 * - Automatically surfaces Permission Error / Network Error / Reconnecting states without layout shift.
 * - Click the indicator (or press `D` / add `?debug=1`) to inspect full Room/Match/RTDB diagnostics.
 * - Pass `?hud=0` or `?clean=1` in the URL to hide completely.
 */
export function SyncDebugHud({
  roomId,
  matchId,
  status,
  rtdbStatus,
  rtdbError,
  lastUpdatedAt,
  revision,
  source = 'none',
  label = 'LIVE SYNC',
  onRetry,
}: SyncDebugHudProps) {
  const [hiddenByParam] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const hud = params.get('hud')?.toLowerCase();
    const clean = params.get('clean')?.toLowerCase();
    return hud === '0' || hud === 'false' || clean === '1' || clean === 'true';
  });

  const [enabledByDebugParam] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const dbg = params.get('debug')?.toLowerCase();
    return dbg === '1' || dbg === 'true' || dbg === 'yes';
  });

  const [dismissed, setDismissed] = useState<boolean>(() => !enabledByDebugParam);
  const [expanded, setExpanded] = useState<boolean>(() => enabledByDebugParam);
  const [minimized, setMinimized] = useState(false);

  const effectiveStatus: LiveSyncConnectionStatus =
    rtdbStatus === 'permission-error' || status === 'permission-error'
      ? 'permission-error'
      : rtdbStatus === 'network-error' && status !== 'connected'
        ? 'network-error'
        : status;

  useEffect(() => {
    if (!enabledByDebugParam && dismissed) return undefined;
    if (effectiveStatus === 'connected' && !rtdbError) {
      const timer = window.setTimeout(() => {
        setMinimized(true);
      }, 8000);
      return () => window.clearTimeout(timer);
    }
    setMinimized(false);
    if (
      enabledByDebugParam &&
      (effectiveStatus === 'permission-error' ||
        effectiveStatus === 'network-error')
    ) {
      setExpanded(true);
    }
    return undefined;
  }, [effectiveStatus, rtdbError, enabledByDebugParam, dismissed]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setDismissed(false);
        setExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (hiddenByParam || dismissed) return null;

  const badge = getStatusBadgeMeta(effectiveStatus);
  const rtdbBadge = rtdbStatus ? getStatusBadgeMeta(rtdbStatus) : badge;

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        title={`${label}: ${badge.text} (${formatClock(lastUpdatedAt)}) · Click for details`}
        className={`overlay-instant-render fixed top-2 right-2 z-[9999] pointer-events-auto flex items-center gap-1.5 rounded-full border font-mono text-[10px] font-bold tracking-wider ${
          minimized && effectiveStatus === 'connected'
            ? 'p-1.5 bg-slate-950/75 border-white/15 opacity-55 hover:opacity-100'
            : 'px-2.5 py-1 bg-slate-950/90 border-white/20 text-white shadow-lg opacity-90 hover:opacity-100'
        }`}
        role="status"
        aria-live="polite"
      >
        <span
          className={`inline-block w-2 h-2 rounded-full shrink-0 ${badge.dotColor}`}
        />
        {(!minimized || effectiveStatus !== 'connected') && (
          <span className={`${badge.textColor} tabular-nums whitespace-nowrap`}>
            {badge.text}
            {lastUpdatedAt ? ` · ${formatClock(lastUpdatedAt)}` : ''}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      className="fixed top-2 right-2 z-[9999] pointer-events-auto rounded-lg bg-slate-950/95 text-white border border-white/20 shadow-xl px-3 py-2 font-mono text-[11px] leading-tight select-text max-w-[320px]"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-1 mb-1">
        <div className="flex items-center gap-1.5 font-bold tracking-wider">
          <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${badge.dotColor}`} />
          <span>{label}</span>
          <span className="text-slate-300">•</span>
          <span className={badge.textColor}>{badge.text}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            title="Minimize Sync HUD"
            className="text-slate-400 hover:text-white px-1 leading-none"
          >
            –
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            title="Hide Sync HUD (Press D to show again)"
            className="text-slate-400 hover:text-white px-1 leading-none"
          >
            ×
          </button>
        </div>
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[10px]">
        <span className="text-slate-400">ROOM ID:</span>
        <span className="font-bold text-amber-300">{roomId || '(none)'}</span>
        {matchId && (
          <>
            <span className="text-slate-400">MATCH:</span>
            <span className="text-sky-300 truncate max-w-[190px]">{matchId}</span>
          </>
        )}
        <span className="text-slate-400">FIREBASE:</span>
        <span className={`font-bold ${rtdbBadge.textColor}`}>
          {rtdbBadge.text}
        </span>
        <span className="text-slate-400">UPDATED:</span>
        <span className="text-white tabular-nums">
          {formatClock(lastUpdatedAt)}
          {typeof revision === 'number' && revision > 0 ? ` (rev #${revision})` : ''}
        </span>
        <span className="text-slate-400">SOURCE:</span>
        <span className="uppercase text-emerald-200">{source}</span>
        {rtdbError && (
          <>
            <span className="text-red-400">ERROR:</span>
            <span className="text-red-200 break-words">{rtdbError}</span>
          </>
        )}
      </div>
      {onRetry && (badge.isError || effectiveStatus === 'reconnecting' || rtdbError) && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 w-full py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors"
        >
          Retry Connection
        </button>
      )}
    </div>
  );
}
