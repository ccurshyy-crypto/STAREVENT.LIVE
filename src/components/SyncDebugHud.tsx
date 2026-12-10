import { useEffect, useState } from 'react';
import type { FirestoreConnectionStatus } from '../lib/firestoreLiveSync';

interface SyncDebugHudProps {
  roomId: string;
  matchId?: string;
  status: FirestoreConnectionStatus;
  lastUpdatedAt: number | null;
  revision?: number;
  source?: 'supabase' | 'sse' | 'firestore' | 'both' | 'local' | 'none';
  label?: string;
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

/**
 * Lightweight real-time connection & sync status indicator for OBS / vMix Browser Source overlays.
 * - Shows a compact corner live status pill on connect so you can verify live updates without refreshing,
 *   then gently minimizes to a tiny translucent status dot after 8 seconds of steady connection.
 * - Automatically expands whenever status changes to RECONNECTING / OFFLINE.
 * - Click the indicator (or press `D` / add `?debug=1`) to inspect full Room/Revision/Source diagnostics.
 * - Pass `?hud=0` or `?clean=1` in the URL to hide completely.
 */
export function SyncDebugHud({
  roomId,
  matchId,
  status,
  lastUpdatedAt,
  revision,
  source = 'none',
  label = 'LIVE SYNC',
}: SyncDebugHudProps) {
  const [hiddenByParam] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const hud = params.get('hud')?.toLowerCase();
    const clean = params.get('clean')?.toLowerCase();
    return hud === '0' || hud === 'false' || clean === '1' || clean === 'true';
  });

  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const dbg = params.get('debug')?.toLowerCase();
    return dbg === '1' || dbg === 'true' || dbg === 'yes';
  });
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    if (status === 'connected') {
      const timer = window.setTimeout(() => {
        setMinimized(true);
      }, 8000);
      return () => window.clearTimeout(timer);
    }
    setMinimized(false);
    return undefined;
  }, [status]);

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

  const dotColor =
    status === 'connected'
      ? 'bg-emerald-400'
      : status === 'syncing' || status === 'reconnecting'
        ? 'bg-amber-400'
        : 'bg-red-500';

  const statusText =
    status === 'connected'
      ? 'LIVE'
      : status === 'syncing'
        ? 'SYNCING'
        : status === 'reconnecting'
          ? 'RECONNECTING'
          : status === 'auth-required'
            ? 'AUTH NEEDED'
            : 'OFFLINE';

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        title={`${label}: ${statusText} (${formatClock(lastUpdatedAt)}) · Click for details`}
        className={`fixed top-2 right-2 z-[9999] pointer-events-auto flex items-center gap-1.5 rounded-full border backdrop-blur-xs font-mono text-[10px] font-bold tracking-wider transition-opacity duration-200 ${
          minimized && status === 'connected'
            ? 'p-1.5 bg-slate-950/35 border-white/10 opacity-45 hover:opacity-100'
            : 'px-2.5 py-1 bg-slate-950/80 border-white/20 text-white shadow-lg opacity-90 hover:opacity-100'
        }`}
        role="status"
        aria-live="polite"
      >
        <span
          className={`inline-block w-2 h-2 rounded-full shrink-0 ${dotColor} ${
            status === 'connected' || status === 'syncing' ? 'animate-pulse' : ''
          }`}
        />
        {(!minimized || status !== 'connected') && (
          <span
            className={
              status === 'connected'
                ? 'text-emerald-300'
                : status === 'offline'
                  ? 'text-red-300'
                  : 'text-amber-300'
            }
          >
            {statusText}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      className="fixed top-2 right-2 z-[9999] pointer-events-auto rounded-lg bg-slate-950/90 text-white border border-white/20 shadow-xl px-3 py-2 font-mono text-[11px] leading-tight backdrop-blur-sm select-text"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-1 mb-1">
        <div className="flex items-center gap-1.5 font-bold tracking-wider">
          <span className={`inline-block w-2 h-2 rounded-full ${dotColor}`} />
          <span>{label}</span>
          <span className="text-slate-300">•</span>
          <span
            className={
              status === 'connected'
                ? 'text-emerald-300'
                : status === 'offline'
                  ? 'text-red-300'
                  : 'text-amber-300'
            }
          >
            {statusText}
          </span>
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
            <span className="text-sky-300 truncate max-w-[180px]">{matchId}</span>
          </>
        )}
        <span className="text-slate-400">UPDATED:</span>
        <span className="text-white tabular-nums">
          {formatClock(lastUpdatedAt)}
          {typeof revision === 'number' && revision > 0 ? ` (rev #${revision})` : ''}
        </span>
        <span className="text-slate-400">SOURCE:</span>
        <span className="uppercase text-emerald-200">{source}</span>
      </div>
    </div>
  );
}

