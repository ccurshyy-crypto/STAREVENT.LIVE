import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  History,
  Package,
  Plus,
  Power,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuctionRentalPackage,
  AuctionRentalStats,
  DEFAULT_RENTAL_PACKAGES,
} from '../../types/auctionSystem';
import {
  AuctionRoomSummaryDTO,
  RentalStatusDTO,
  createAdminRental,
  deleteAdminRental,
  fetchAdminRentalOverview,
  saveAdminRentalPackage,
  updateAdminRental,
} from '../../lib/auctionRentalService';
import {
  generateAuctionId,
  getAuctionBroadcastUrl,
  getAuctionTvUrl,
} from '../../lib/auctionPointsEngine';

interface AuctionRentalAdminPanelProps {
  adminToken: string;
  onLockAdmin: () => void;
}

export function AuctionRentalAdminPanel({
  adminToken,
  onLockAdmin,
}: AuctionRentalAdminPanelProps) {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<AuctionRentalStats>({
    totalCustomers: 0,
    activeRentals: 0,
    expiredRentals: 0,
    totalTournaments: 0,
    totalAuctions: 0,
  });
  const [packages, setPackages] = useState<AuctionRentalPackage[]>(DEFAULT_RENTAL_PACKAGES);
  const [rentals, setRentals] = useState<RentalStatusDTO[]>([]);
  const [rooms, setRooms] = useState<AuctionRoomSummaryDTO[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [historyModalRental, setHistoryModalRental] = useState<RentalStatusDTO | null>(null);

  // Create customer rental form
  const today = new Date().toISOString().slice(0, 10);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [assignedLoginId, setAssignedLoginId] = useState('');
  const [packageId, setPackageId] = useState('pkg_professional');
  const [startDate, setStartDate] = useState(today);
  const [expiryDate, setExpiryDate] = useState(today);
  const [auctionId, setAuctionId] = useState(() => generateAuctionId('SEL'));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Package edit state
  const [editingPkg, setEditingPkg] = useState<AuctionRentalPackage | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchAdminRentalOverview(adminToken);
      setStats(data.stats);
      setPackages(data.packages.length > 0 ? data.packages : DEFAULT_RENTAL_PACKAGES);
      setRentals(data.rentals);
      setRooms(data.rooms);
    } catch (err) {
      if (err instanceof Error && err.message === 'ADMIN_UNAUTHORIZED') {
        onLockAdmin();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load rental overview.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onLockAdmin]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg);
    window.setTimeout(() => setSuccessMsg(null), 3000);
  };

  const copy = (value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedText(value);
    window.setTimeout(() => setCopiedText((c) => (c === value ? null : c)), 1600);
  };

  const handleCreateRental = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!customerName.trim()) {
      setErrorMsg('Enter customer name.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createAdminRental(adminToken, {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        assignedLoginId: assignedLoginId.trim() || auctionId.trim(),
        packageId,
        startDate,
        expiryDate,
        auctionId: auctionId.trim(),
        notes: notes.trim(),
      });
      setCustomerName('');
      setCustomerPhone('');
      setCustomerEmail('');
      setAssignedLoginId('');
      setNotes('');
      setAuctionId(generateAuctionId('SEL'));
      flashSuccess(`Created rental for ${created.customerName} (${created.auctionId}).`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create rental.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (r: RentalStatusDTO) => {
    try {
      await updateAdminRental(adminToken, r.id, {
        active: !r.active,
        actionNote: !r.active ? 'Reactivated by Owner Admin' : 'Deactivated by Owner Admin',
      });
      flashSuccess(`${r.auctionId} ${!r.active ? 'activated' : 'deactivated'}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleExtendDays = async (r: RentalStatusDTO, days: number) => {
    const baseMs = Math.max(Date.now(), Date.parse(`${r.expiryDate}T23:59:59.999Z`) || Date.now());
    const nextDate = new Date(baseMs + days * 86_400_000).toISOString().slice(0, 10);
    try {
      await updateAdminRental(adminToken, r.id, {
        active: true,
        expiryDate: nextDate,
        actionNote: `Extended rental by +${days} day(s) until ${nextDate}`,
      });
      flashSuccess(`Extended ${r.auctionId} until ${nextDate}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Extension failed.');
    }
  };

  const handleDeleteRental = async (r: RentalStatusDTO) => {
    try {
      await deleteAdminRental(adminToken, r.id);
      flashSuccess(`Deleted rental record ${r.auctionId}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSavePackage = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPkg) return;
    try {
      await saveAdminRentalPackage(adminToken, editingPkg);
      flashSuccess(`Saved package ${editingPkg.name} (₹${editingPkg.priceInr}).`);
      setEditingPkg(null);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save package.');
    }
  };

  return (
    <div className="space-y-6 text-white">
      {/* Header & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.26em] text-[#facc15]">
            STAR EVENT LIVE • AUCTION RENTAL SYSTEM
          </p>
          <h2 className="text-xl font-black uppercase">
            Cricket Auction Graphics Rental Dashboard
          </h2>
          <p className="text-xs text-blue-100/75">
            Rental packages (INR) are strictly separate from live auction points. Customer data is
            isolated by Auction ID &amp; Assigned Login ID.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#0A1852] border border-[#3B82F6]/45 text-xs font-bold flex items-center gap-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-950/75 border border-red-500/55 px-4 py-2.5 text-xs font-bold text-red-100">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl bg-emerald-950/75 border border-emerald-500/55 px-4 py-2.5 text-xs font-bold text-emerald-100">
          {successMsg}
        </div>
      )}

      {/* KPI Dashboard Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <AdminKpi label="Total Customers" value={stats.totalCustomers} accent="border-[#3B82F6]" />
        <AdminKpi label="Active Rentals" value={stats.activeRentals} accent="border-emerald-500" />
        <AdminKpi label="Expired Rentals" value={stats.expiredRentals} accent="border-red-500" />
        <AdminKpi label="Total Tournaments" value={stats.totalTournaments} accent="border-[#facc15]" />
        <AdminKpi label="Total Auctions" value={stats.totalAuctions} accent="border-amber-500" />
      </div>

      {/* Rental Packages (BASIC ₹999 / PROFESSIONAL ₹1,999 / PREMIUM ₹2,999) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#facc15]">
          <Package className="w-4 h-4" /> Rental Packages (Separate from Auction Points)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {packages.map((pkg) => (
            <div
              key={pkg.id}
              className="rounded-2xl bg-[#0b0406] border border-[#f59e0b]/45 p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black tracking-widest text-[#facc15] uppercase">
                    {pkg.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingPkg({ ...pkg })}
                    className="text-[11px] font-bold text-blue-300 hover:text-white underline"
                  >
                    Edit
                  </button>
                </div>
                <div className="mt-2 text-3xl font-black text-white">
                  ₹{pkg.priceInr.toLocaleString('en-IN')}{' '}
                  <span className="text-xs font-bold text-amber-200">
                    / {pkg.durationDays} Day{pkg.durationDays > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="text-[11px] text-amber-200/75 mt-1">
                  Up to {pkg.maxTeams} Teams • {pkg.maxPlayers} Players
                </div>
                <ul className="mt-3 space-y-1 text-xs text-slate-200">
                  {pkg.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#facc15] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Create Customer Rental Form */}
      <form
        onSubmit={handleCreateRental}
        className="rounded-2xl bg-[#0a0406] border border-[#f59e0b]/40 p-5 space-y-4"
      >
        <div className="text-xs font-black uppercase tracking-wider text-[#facc15] flex items-center gap-2">
          <Plus className="w-4 h-4" /> Create Customer Rental &amp; Generate Unique URLs
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Customer Name *"
            className="px-3 py-2.5 rounded-xl bg-black/75 border border-[#f59e0b]/35 text-xs font-bold text-white"
          />
          <input
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Phone / WhatsApp"
            className="px-3 py-2.5 rounded-xl bg-black/75 border border-[#f59e0b]/35 text-xs font-bold text-white"
          />
          <input
            value={assignedLoginId}
            onChange={(e) => setAssignedLoginId(e.target.value)}
            placeholder="Assigned Login ID (e.g. STAR-1234)"
            className="px-3 py-2.5 rounded-xl bg-black/75 border border-[#f59e0b]/35 text-xs font-mono font-bold uppercase text-[#fde047]"
          />
          <select
            value={packageId}
            onChange={(e) => setPackageId(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-black/75 border border-[#f59e0b]/35 text-xs font-bold text-white"
          >
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — ₹{p.priceInr} / {p.durationDays}D
              </option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-black/75 border border-[#f59e0b]/35 text-xs font-bold text-white"
          />
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-black/75 border border-[#f59e0b]/35 text-xs font-bold text-white"
          />
          <div className="flex gap-1.5">
            <input
              value={auctionId}
              onChange={(e) => setAuctionId(e.target.value)}
              placeholder="Unique Auction ID"
              className="flex-1 px-3 py-2.5 rounded-xl bg-black/75 border border-[#facc15]/60 text-xs font-mono font-bold uppercase text-[#fde047]"
            />
            <button
              type="button"
              onClick={() => setAuctionId(generateAuctionId('SEL'))}
              className="px-2.5 rounded-xl bg-black/75 border border-[#f59e0b]/40 text-[10px] font-bold text-amber-200"
            >
              Gen
            </button>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="py-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#991b1b] border border-[#facc15] text-xs font-black uppercase text-white"
          >
            {submitting ? 'Creating...' : 'Create Rental'}
          </button>
        </div>
      </form>

      {/* Active & Expired Rentals Table */}
      <div className="rounded-2xl bg-[#070a1c] border border-[#3B82F6]/30 p-4 space-y-3 overflow-x-auto">
        <div className="text-xs font-black uppercase tracking-wider text-[#93C5FD]">
          Customer Rentals ({rentals.length})
        </div>
        <table className="w-full text-left border-collapse text-xs min-w-[780px]">
          <thead>
            <tr className="border-b border-white/10 text-[10px] font-black uppercase text-[#93C5FD]">
              <th className="py-2 px-2">Customer / Login</th>
              <th className="py-2 px-2">Auction ID</th>
              <th className="py-2 px-2">Package</th>
              <th className="py-2 px-2">Validity</th>
              <th className="py-2 px-2">Status</th>
              <th className="py-2 px-2">Output URLs</th>
              <th className="py-2 px-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {rentals.map((r) => {
              const bUrl = getAuctionBroadcastUrl(r.auctionId, 'live');
              const tvUrl = getAuctionTvUrl(r.auctionId, 'main');
              const expired = Boolean(r.expired || !r.active);
              return (
                <tr key={r.id} className="hover:bg-white/[0.03]">
                  <td className="py-3 px-2">
                    <div className="font-black text-white">{r.customerName}</div>
                    <div className="text-[10px] font-mono text-blue-300">{r.assignedLoginId}</div>
                  </td>
                  <td className="py-3 px-2 font-mono font-bold text-[#fde047]">{r.auctionId}</td>
                  <td className="py-3 px-2">
                    <span className="font-black text-amber-300">{r.packageName}</span>
                    <div className="text-[10px] text-slate-300">₹{r.priceInr}</div>
                  </td>
                  <td className="py-3 px-2 font-mono text-[11px]">
                    {r.startDate} → {r.expiryDate}
                  </td>
                  <td className="py-3 px-2">
                    <span
                      className={`inline-block px-2 py-0.5 rounded font-black text-[10px] uppercase ${
                        expired
                          ? 'bg-red-600/30 text-red-300 border border-red-500/50'
                          : 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50'
                      }`}
                    >
                      {expired ? 'EXPIRED / OFF' : 'ACTIVE'}
                    </span>
                  </td>
                  <td className="py-3 px-2">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => copy(bUrl)}
                        className="px-2 py-1 rounded bg-black/70 border border-[#f59e0b]/40 text-[10px] font-bold text-[#fde047] flex items-center gap-1"
                      >
                        {copiedText === bUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        OBS
                      </button>
                      <button
                        type="button"
                        onClick={() => copy(tvUrl)}
                        className="px-2 py-1 rounded bg-black/70 border border-red-500/40 text-[10px] font-bold text-red-200 flex items-center gap-1"
                      >
                        {copiedText === tvUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        TV
                      </button>
                      <a
                        href={tvUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1 rounded bg-black/70 border border-white/15 text-blue-200"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </td>
                  <td className="py-3 px-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleExtendDays(r, 1)}
                        className="px-2 py-1 rounded bg-blue-600/30 border border-blue-400/50 text-[10px] font-bold text-blue-100"
                      >
                        +1D
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(r)}
                        className="p-1.5 rounded bg-black/70 border border-amber-400/40 text-amber-300"
                        title={r.active ? 'Deactivate' : 'Reactivate'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryModalRental(r)}
                        className="p-1.5 rounded bg-black/70 border border-white/20 text-blue-200"
                        title="Rental History"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRental(r)}
                        className="p-1.5 rounded bg-black/70 border border-red-500/40 text-red-400"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rentals.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-blue-200/70 font-bold">
                  No customer rentals yet. Create one above to assign an Auction ID and URLs.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Live Auction Rooms Summary */}
      {rooms.length > 0 && (
        <div className="rounded-2xl bg-[#070a1c] border border-[#3B82F6]/25 p-4 space-y-2">
          <div className="text-xs font-black uppercase tracking-wider text-[#93C5FD]">
            Active Tournament Rooms ({rooms.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {rooms.map((rm) => (
              <div
                key={rm.auctionId}
                className="p-3 rounded-xl bg-black/45 border border-white/10 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-black text-white">{rm.tournamentName}</div>
                  <div className="text-[10px] font-mono text-[#fde047]">
                    {rm.auctionId} • Owner: {rm.ownerUserId || 'GLOBAL'}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-blue-500/20 text-[10px] font-bold uppercase text-blue-200">
                  {rm.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Package Edit Modal */}
      {editingPkg && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePackage}
            className="w-full max-w-md rounded-2xl bg-[#0e0608] border-2 border-[#f59e0b] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-black uppercase text-[#facc15]">
                Edit Package: {editingPkg.name}
              </h4>
              <button type="button" onClick={() => setEditingPkg(null)} className="text-amber-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-amber-200">Price (INR)</span>
                <input
                  type="number"
                  value={editingPkg.priceInr}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, priceInr: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-black border border-[#f59e0b]/40 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-amber-200">Duration (Days)</span>
                <input
                  type="number"
                  min={1}
                  value={editingPkg.durationDays}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, durationDays: Number(e.target.value) || 1 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-black border border-[#f59e0b]/40 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-amber-200">Max Teams</span>
                <input
                  type="number"
                  min={2}
                  value={editingPkg.maxTeams}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, maxTeams: Number(e.target.value) || 8 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-black border border-[#f59e0b]/40 text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-amber-200">Max Players</span>
                <input
                  type="number"
                  min={10}
                  value={editingPkg.maxPlayers}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, maxPlayers: Number(e.target.value) || 100 })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-black border border-[#f59e0b]/40 text-white"
                />
              </label>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#dc2626] to-[#991b1b] border border-[#facc15] text-xs font-black uppercase text-white"
            >
              Save Package
            </button>
          </form>
        </div>
      )}

      {/* Rental History Modal */}
      {historyModalRental && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#070a1c] border border-[#3B82F6]/50 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-black text-white uppercase">
                Rental History — {historyModalRental.auctionId}
              </h4>
              <button
                type="button"
                onClick={() => setHistoryModalRental(null)}
                className="text-blue-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-[360px] overflow-y-auto text-xs">
              {historyModalRental.history.map((h) => (
                <div key={h.id} className="p-3 rounded-xl bg-black/50 border border-white/10">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-[#fde047]">{h.action}</span>
                    <span className="text-[10px] text-slate-400">
                      {new Date(h.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-slate-200 mt-1">{h.note}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminKpi({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <div className={`rounded-xl bg-[#070a1c] border border-white/10 border-l-4 ${accent} p-3.5`}>
      <div className="text-[10px] font-black uppercase tracking-wider text-blue-200/75">
        {label}
      </div>
      <div className="text-2xl font-black text-white tabular-nums mt-0.5">{value}</div>
    </div>
  );
}
