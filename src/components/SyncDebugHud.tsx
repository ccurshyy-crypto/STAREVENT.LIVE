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
 * Lightweight, toggleable real-time sync diagnostic HUD for OBS / vMix Browser Source overlays.
 * Hidden by default during live air so broadcasts stay 100% clean.
 * Enable anytime via `?debug=1` in the overlay URL or by pressing `D` in a browser preview.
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
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const dbg = params.get('debug')?.toLowerCase();
    return dbg === '1' || dbg === 'true' || dbg === 'yes';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setVisible((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!visible) return null;

  const dotColor =
    status === 'connected'
      ? 'bg-emerald-400'
      : status === 'syncing' || status === 'reconnecting'
        ? 'bg-amber-400'
        : 'bg-red-500';

  const statusText =
    status === 'connected'
      ? 'CONNECTED'
      : status === 'syncing'
        ? 'SYNCING'
        : status === 'reconnecting'
          ? 'RECONNECTING'
          : status === 'auth-required'
            ? 'AUTH NEEDED'
            : 'OFFLINE';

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
        <button
          type="button"
          onClick={() => setVisible(false)}
          title="Hide Sync HUD (Press D to toggle)"
          className="text-slate-400 hover:text-white px-1 leading-none"
        >
          ×
        </button>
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
