import {
  AlertTriangle,
  Cloud,
  CloudCheck,
  Loader2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import type { WorkspaceSyncStatus } from '../../hooks/useCricketSuiteStore';

interface WorkspaceCloudSyncBannerProps {
  canonicalRoomId?: string;
  syncStatus?: WorkspaceSyncStatus;
  lastCloudSavedAt?: number | null;
  lastCloudError?: string | null;
  firebaseConnected?: boolean;
  onSyncNow?: () => void;
  onConnectFirebaseLive?: () => Promise<{ ok: boolean; error?: string }>;
  onToast?: (msg: string) => void;
}

function formatSyncTime(ts: number | null | undefined): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export function WorkspaceCloudSyncBanner({
  canonicalRoomId,
  syncStatus = 'synced',
  lastCloudSavedAt,
  lastCloudError,
  firebaseConnected = false,
  onSyncNow,
  onConnectFirebaseLive,
  onToast,
}: WorkspaceCloudSyncBannerProps) {
  const timeText = formatSyncTime(lastCloudSavedAt);

  const isError = syncStatus === 'error';
  const isOffline = syncStatus === 'offline';
  const isSyncing = syncStatus === 'syncing';
  const isSynced = syncStatus === 'synced';

  const containerStyle = isError
    ? 'bg-red-50 border-red-200 text-red-900'
    : isOffline
      ? 'bg-slate-100 border-slate-300 text-slate-800'
      : isSyncing
        ? 'bg-amber-50 border-amber-200 text-amber-900'
        : 'bg-emerald-50/90 border-emerald-200 text-emerald-900';

  return (
    <div className={`rounded-xl border px-3.5 py-2.5 shadow-xs space-y-1.5 ${containerStyle}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isSyncing && (
            <Loader2 className="w-4 h-4 animate-spin text-amber-600 shrink-0" aria-hidden="true" />
          )}
          {isError && (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
          )}
          {isOffline && (
            <WifiOff className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
          )}
          {isSynced && (
            <CloudCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          )}
          {syncStatus === 'pending' && (
            <Cloud className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
          )}

          <span className="text-xs font-extrabold tracking-tight">
            {isSyncing && 'Saving to cloud...'}
            {isError && 'Sync error'}
            {isOffline && 'Offline — saved locally'}
            {syncStatus === 'pending' && 'Pending cloud sync'}
            {isSynced &&
              (firebaseConnected
                ? 'Saved to cloud (Live + Firebase)'
                : 'Saved to cloud (Multi-Device Live)')}
          </span>

          {timeText && isSynced && (
            <span className="text-[11px] font-medium opacity-75">• {timeText}</span>
          )}

          {canonicalRoomId && (
            <span className="inline-flex items-center px-2 py-0.5 rounded bg-white/80 border border-black/10 font-mono text-[11px] font-bold text-slate-800">
              ID: {canonicalRoomId}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!firebaseConnected && onConnectFirebaseLive && (
            <button
              type="button"
              onClick={() => {
                void onConnectFirebaseLive().then((res) => {
                  if (res.ok) {
                    onToast?.('Firebase cloud backup connected!');
                  } else if (res.error) {
                    onToast?.(res.error);
                  }
                });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 text-[11px] font-bold transition-colors"
            >
              <Cloud className="w-3 h-3" aria-hidden="true" />
              <span>Link Firebase</span>
            </button>
          )}

          {onSyncNow && (
            <button
              type="button"
              onClick={() => {
                onSyncNow();
                onToast?.(isError ? 'Retrying cloud sync...' : 'Refreshing cloud data...');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-[11px] font-bold transition-colors"
            >
              <RefreshCw
                className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isError ? 'Retry Sync' : 'Sync Now'}</span>
            </button>
          )}
        </div>
      </div>

      {lastCloudError && (
        <p className="text-[11px] font-semibold leading-snug text-red-700 bg-white/75 border border-red-200/80 rounded-lg px-2.5 py-1.5">
          {lastCloudError}
        </p>
      )}
    </div>
  );
}
