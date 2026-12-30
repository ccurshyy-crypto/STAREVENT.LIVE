import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Ticket,
} from 'lucide-react';
import {
  formatPassExpiryDate,
  MAX_TOURNAMENT_UNLOCK_DAYS,
  MIN_TOURNAMENT_UNLOCK_DAYS,
  TOURNAMENT_PRICE_PER_DAY_INR,
  TournamentUnlockCodeRecord,
} from '../lib/tournamentUnlock';

interface AdminTournamentCodesPanelProps {
  adminToken: string;
  onLockAdmin: () => void;
}

type StatusFilter = 'ALL' | 'ACTIVE' | 'REDEEMED' | 'EXPIRED' | 'REVOKED';

const QUICK_DAY_PRESETS = [1, 2, 3, 5, 7, 15, 30];

export function AdminTournamentCodesPanel({
  adminToken,
  onLockAdmin,
}: AdminTournamentCodesPanelProps) {
  const [codes, setCodes] = useState<TournamentUnlockCodeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Generate form state
  const [durationDays, setDurationDays] = useState<number>(3);
  const [assignedCustomerId, setAssignedCustomerId] = useState('');
  const [customerLabel, setCustomerLabel] = useState('');
  const [generating, setGenerating] = useState(false);

  // Feedback & actions
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lastGenerated, setLastGenerated] = useState<TournamentUnlockCodeRecord | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [revokingCode, setRevokingCode] = useState<string | null>(null);

  const loadCodes = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/tournament-codes?status=ALL', {
        headers: { Authorization: `Bearer ${adminToken}` },
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401) {
        onLockAdmin();
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        codes?: TournamentUnlockCodeRecord[];
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.error || 'Failed to load tournament unlock codes.');
        return;
      }
      setCodes(Array.isArray(data.codes) ? data.codes : []);
    } catch {
      setErrorMsg('Network error loading tournament unlock codes.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onLockAdmin]);

  useEffect(() => {
    void loadCodes();
  }, [loadCodes]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const safeDays = Math.max(
      MIN_TOURNAMENT_UNLOCK_DAYS,
      Math.min(MAX_TOURNAMENT_UNLOCK_DAYS, Math.floor(Number(durationDays) || 1))
    );

    setGenerating(true);
    try {
      const res = await fetch('/api/admin/tournament-codes/generate', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          durationDays: safeDays,
          assignedCustomerId: assignedCustomerId.trim() || null,
          customerLabel: customerLabel.trim(),
        }),
      });
      if (res.status === 401) {
        onLockAdmin();
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        codeRecord?: TournamentUnlockCodeRecord;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.codeRecord) {
        setErrorMsg(data?.error || 'Could not generate tournament unlock code.');
        return;
      }
      setLastGenerated(data.codeRecord);
      setSuccessMsg(
        `Generated ${data.codeRecord.duration_days}-day Tournament Unlock Code: ${data.codeRecord.code}`
      );
      setAssignedCustomerId('');
      setCustomerLabel('');
      await loadCodes();
    } catch {
      setErrorMsg('Network error generating tournament unlock code.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (code: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setRevokingCode(code);
    try {
      const res = await fetch('/api/admin/tournament-codes/revoke', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ code }),
      });
      if (res.status === 401) {
        onLockAdmin();
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.error || 'Could not revoke unlock code.');
        return;
      }
      setSuccessMsg(`Revoked unlock code ${code}.`);
      await loadCodes();
    } catch {
      setErrorMsg('Network error revoking unlock code.');
    } finally {
      setRevokingCode(null);
    }
  };

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const counts = useMemo(() => {
    let active = 0;
    let redeemed = 0;
    let expired = 0;
    let revoked = 0;
    for (const c of codes) {
      if (c.status === 'REVOKED') {
        revoked += 1;
      } else if (c.is_expired) {
        expired += 1;
      } else if (c.status === 'REDEEMED' || c.status === 'USED') {
        redeemed += 1;
      } else {
        active += 1;
      }
    }
    return { total: codes.length, active, redeemed, expired, revoked };
  }, [codes]);

  const filteredCodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return codes.filter((c) => {
      if (statusFilter === 'ACTIVE' && (c.status !== 'ACTIVE' || c.is_expired)) return false;
      if (
        statusFilter === 'REDEEMED' &&
        !((c.status === 'REDEEMED' || c.status === 'USED') && !c.is_expired)
      ) {
        return false;
      }
      if (statusFilter === 'EXPIRED' && !(c.is_expired && c.status !== 'REVOKED')) return false;
      if (statusFilter === 'REVOKED' && c.status !== 'REVOKED') return false;

      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        (c.customer_label || '').toLowerCase().includes(q) ||
        (c.assigned_customer_id || '').toLowerCase().includes(q) ||
        (c.redeemed_by_customer_id || '').toLowerCase().includes(q) ||
        (c.redeemed_by_name || '').toLowerCase().includes(q)
      );
    });
  }, [codes, statusFilter, searchQuery]);

  const previewPrice = Math.max(1, Math.min(365, Math.floor(Number(durationDays) || 1))) * TOURNAMENT_PRICE_PER_DAY_INR;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Ticket className="w-5 h-5 text-[#FFE600] shrink-0" aria-hidden="true" />
          <div>
            <h3 className="font-display text-base sm:text-lg font-black text-white leading-tight">
              Tournament Unlock Codes (TRN-…)
            </h3>
            <p className="text-[11px] font-mono text-zinc-400">
              ₹{TOURNAMENT_PRICE_PER_DAY_INR}/day multi-tournament pass · Generate &amp; manage customer unlock codes
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCodes()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/12 text-xs font-semibold text-zinc-200 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onLockAdmin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-500/35 text-xs font-semibold text-red-200 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Admin
          </button>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-[#09090D] border border-white/10 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Total Codes</p>
          <p className="font-mono text-xl font-black text-white mt-0.5">{counts.total}</p>
        </div>
        <div className="rounded-xl bg-[#09090D] border border-emerald-500/25 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Active (Unused)</p>
          <p className="font-mono text-xl font-black text-emerald-400 mt-0.5">{counts.active}</p>
        </div>
        <div className="rounded-xl bg-[#09090D] border border-[#FFE600]/25 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#FFE600]">Redeemed Live</p>
          <p className="font-mono text-xl font-black text-[#FFE600] mt-0.5">{counts.redeemed}</p>
        </div>
        <div className="rounded-xl bg-[#09090D] border border-red-500/25 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-red-300">Expired / Revoked</p>
          <p className="font-mono text-xl font-black text-red-400 mt-0.5">
            {counts.expired + counts.revoked}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-red-950/75 border border-red-500/50 px-4 py-2.5 text-xs font-medium text-red-100"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-emerald-950/65 border border-emerald-500/45 px-4 py-3 text-xs font-medium text-emerald-100 flex flex-wrap items-center justify-between gap-2">
          <span>{successMsg}</span>
          {lastGenerated && (
            <button
              type="button"
              onClick={() => handleCopy(lastGenerated.code)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#FFE600] text-[#09090D] font-mono text-xs font-black"
            >
              {copiedCode === lastGenerated.code ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedCode === lastGenerated.code ? 'Copied' : lastGenerated.code}</span>
            </button>
          )}
        </div>
      )}

      {/* Generate Code Form */}
      <form
        onSubmit={handleGenerate}
        className="rounded-xl bg-[#09090D] border border-[#FFE600]/30 p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#FFE600]">
            Generate New Tournament Unlock Code
          </p>
          <span className="font-mono text-xs font-black text-emerald-300">
            Total: ₹{previewPrice.toLocaleString('en-IN')} ({durationDays}D × ₹{TOURNAMENT_PRICE_PER_DAY_INR})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_DAY_PRESETS.map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setDurationDays(days)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors ${
                durationDays === days
                  ? 'bg-[#FFE600] text-[#09090D]'
                  : 'bg-[#15151C] text-zinc-300 hover:bg-white/10 border border-white/10'
              }`}
            >
              {days}D (₹{days * TOURNAMENT_PRICE_PER_DAY_INR})
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-400">
              Validity Days (1–365) *
            </label>
            <input
              type="number"
              min={MIN_TOURNAMENT_UNLOCK_DAYS}
              max={MAX_TOURNAMENT_UNLOCK_DAYS}
              required
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded-lg bg-[#15151C] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs font-mono text-[#FFE600]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-400">
              Customer Access ID / Reference (optional)
            </label>
            <input
              type="text"
              value={assignedCustomerId}
              onChange={(e) => setAssignedCustomerId(e.target.value.toUpperCase())}
              placeholder="e.g. STAR-101 (note only — locks on first redeem)"
              className="w-full px-3 py-2 rounded-lg bg-[#15151C] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs font-mono text-white uppercase"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-400">
              Customer / Tournament Note (optional)
            </label>
            <input
              type="text"
              value={customerLabel}
              onChange={(e) => setCustomerLabel(e.target.value)}
              placeholder="e.g. Nashik Premier League"
              className="w-full px-3 py-2 rounded-lg bg-[#15151C] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs text-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={generating}
          className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF8C00] hover:bg-[#E87500] disabled:opacity-60 text-white font-display font-bold text-xs uppercase tracking-wide"
        >
          <Plus className="w-4 h-4 text-[#FFE600]" />
          <span>
            {generating
              ? 'Generating Unlock Code...'
              : `Generate ${durationDays}-Day TRN Unlock Code`}
          </span>
        </button>
      </form>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'ACTIVE', 'REDEEMED', 'EXPIRED', 'REVOKED'] as StatusFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors ${
                statusFilter === tab
                  ? 'bg-[#FFE600] text-[#09090D]'
                  : 'bg-white/5 text-zinc-300 hover:bg-white/10 border border-white/10'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search code or customer..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#09090D] border border-white/15 focus:border-[#FFE600] focus:outline-none text-xs text-white placeholder:text-zinc-500"
          />
        </div>
      </div>

      {/* Codes List */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Generated Tournament Codes ({filteredCodes.length})
        </h4>

        {filteredCodes.length === 0 ? (
          <div className="rounded-xl bg-[#09090D] border border-white/10 p-6 text-center text-xs text-zinc-400">
            No tournament unlock codes match the current filter.
          </div>
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {filteredCodes.map((rec) => {
              const isRevoked = rec.status === 'REVOKED';
              const isExpired = !isRevoked && Boolean(rec.is_expired);
              const isRedeemedActive =
                !isRevoked && !isExpired && (rec.status === 'REDEEMED' || rec.status === 'USED');

              const statusLabel = isRevoked
                ? 'REVOKED'
                : isExpired
                  ? 'EXPIRED'
                  : isRedeemedActive
                    ? `REDEEMED (${rec.remaining_days ?? 0}D LEFT)`
                    : 'ACTIVE (UNUSED)';

              const statusClass = isRevoked
                ? 'bg-red-950/70 text-red-300 border-red-500/40'
                : isExpired
                  ? 'bg-zinc-800 text-zinc-400 border-zinc-600/40'
                  : isRedeemedActive
                    ? 'bg-amber-950/70 text-[#FFE600] border-[#FFE600]/40'
                    : 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40';

              const createdCount = rec.tournaments_created_count ?? 0;

              return (
                <div
                  key={rec.code}
                  className="rounded-xl border border-white/12 bg-[#0D0D13] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <KeyRound className="w-3.5 h-3.5 text-[#FFE600] shrink-0" />
                      <span className="font-mono text-sm font-black text-[#FFE600]">
                        {rec.code}
                      </span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${statusClass}`}>
                        {statusLabel}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-300">
                        {rec.duration_days}D · ₹{rec.total_price_inr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {rec.customer_label ? `${rec.customer_label} · ` : ''}
                      {rec.assigned_customer_id
                        ? `Ref: ${rec.assigned_customer_id}`
                        : 'Open for any customer'}
                      {rec.redeemed_by_customer_id
                        ? ` · Redeemed by ${rec.redeemed_by_customer_id}${
                            rec.redeemed_by_name ? ` (${rec.redeemed_by_name})` : ''
                          }`
                        : ''}
                    </p>
                    <p className="text-[11px] font-mono text-zinc-500">
                      {rec.expires_at
                        ? `Expires: ${formatPassExpiryDate(rec.expires_at)} · Tournaments created: ${createdCount}`
                        : `Created: ${formatPassExpiryDate(rec.created_at)} · Valid ${rec.duration_days} days from first redeem`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(rec.code)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white"
                    >
                      {copiedCode === rec.code ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#FFE600]" />
                      )}
                      <span>{copiedCode === rec.code ? 'Copied' : 'Copy'}</span>
                    </button>
                    {!isRevoked && (
                      <button
                        type="button"
                        disabled={revokingCode === rec.code}
                        onClick={() => void handleRevoke(rec.code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 border border-red-500/35 text-[11px] font-bold text-red-200 disabled:opacity-50"
                      >
                        <Ban className="w-3 h-3" />
                        <span>{revokingCode === rec.code ? 'Revoking...' : 'Revoke'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
