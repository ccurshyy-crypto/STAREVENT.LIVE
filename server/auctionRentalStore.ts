import fs from 'node:fs';
import path from 'node:path';

/**
 * Persistent server-side store for STAR EVENT LIVE Auction Rental System.
 * Stores:
 *  - Rental Packages (BASIC ₹999/1D, PROFESSIONAL ₹1,999/1D, PREMIUM ₹2,999/1D)
 *  - Customer Rental Records (with data isolation via assignedLoginId & auctionId)
 *  - Tournament / Room Snapshots (isolated per auctionId, synced with SSE hub)
 *
 * Strictly zero impact on existing Firebase config, login, or payment ledgers.
 */

export interface StoredRentalPackage {
  id: string;
  name: string;
  priceInr: number;
  durationDays: number;
  maxTeams: number;
  maxPlayers: number;
  features: string[];
  active: boolean;
  updatedAt: number;
}

export interface StoredRentalHistoryEntry {
  id: string;
  timestamp: number;
  action: 'CREATED' | 'ACTIVATED' | 'DEACTIVATED' | 'EXTENDED' | 'UPDATED' | 'EXPIRED';
  note: string;
  actor: string;
}

export interface StoredRentalRecord {
  id: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  assignedLoginId: string;
  packageId: string;
  packageName: string;
  priceInr: number;
  startDate: string;
  expiryDate: string;
  auctionId: string;
  active: boolean;
  notes: string;
  createdAt: number;
  updatedAt: number;
  history: StoredRentalHistoryEntry[];
}

export interface StoredAuctionRoomEnvelope {
  auctionId: string;
  ownerUserId: string;
  tournamentName: string;
  season: string;
  status: string;
  updatedAt: number;
  revision: number;
  state: Record<string, unknown>;
}

interface PersistedStorePayload {
  packages: StoredRentalPackage[];
  rentals: StoredRentalRecord[];
  rooms: Record<string, StoredAuctionRoomEnvelope>;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'auction-rental-store.json');

const SEED_PACKAGES: StoredRentalPackage[] = [
  {
    id: 'pkg_basic',
    name: 'BASIC',
    priceInr: 999,
    durationDays: 1,
    maxTeams: 8,
    maxPlayers: 120,
    features: [
      'Auction Controller Panel',
      'Custom Points System (Zero Fixed Limits)',
      'OBS / vMix Broadcast Overlays',
      'Full-Screen TV Display URL',
    ],
    active: true,
    updatedAt: Date.now(),
  },
  {
    id: 'pkg_professional',
    name: 'PROFESSIONAL',
    priceInr: 1999,
    durationDays: 1,
    maxTeams: 16,
    maxPlayers: 300,
    features: [
      'All 16 Broadcast Graphics (1920x1080)',
      'All 16 TV / LED Wall Screens',
      'Auto & Manual TV Screen Controller',
      'Sponsor Graphics & Custom Branding',
      'Priority Real-Time Cloud Sync',
    ],
    active: true,
    updatedAt: Date.now(),
  },
  {
    id: 'pkg_premium',
    name: 'PREMIUM',
    priceInr: 2999,
    durationDays: 1,
    maxTeams: 32,
    maxPlayers: 1000,
    features: [
      'Unlimited-Feel Scale (32 Teams / 1000 Players)',
      'Multiple Tournaments per Rental',
      'Dedicated Customer Login & Data Isolation',
      'All 16 Broadcast + All 16 LED Wall Displays',
      'Full Rental History & Live Operator Support',
    ],
    active: true,
    updatedAt: Date.now(),
  },
];

let cache: PersistedStorePayload | null = null;

function sanitizeId(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

function loadStore(): PersistedStorePayload {
  if (cache) return cache;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as Partial<PersistedStorePayload>;
      cache = {
        packages:
          Array.isArray(parsed.packages) && parsed.packages.length > 0
            ? parsed.packages
            : SEED_PACKAGES.map((p) => ({ ...p })),
        rentals: Array.isArray(parsed.rentals) ? parsed.rentals : [],
        rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      };
      return cache;
    }
  } catch (err) {
    console.warn('[auctionRentalStore] Failed to read store file, using fresh state:', err);
  }
  cache = {
    packages: SEED_PACKAGES.map((p) => ({ ...p })),
    rentals: [],
    rooms: {},
  };
  return cache;
}

function persistStore(store: PersistedStorePayload): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.warn('[auctionRentalStore] Failed to write store file:', err);
  }
}

export function isRentalExpiredServer(expiryDate: string): boolean {
  if (!expiryDate) return false;
  const endMs = Date.parse(`${String(expiryDate).trim()}T23:59:59.999Z`);
  if (!Number.isFinite(endMs)) return false;
  return Date.now() > endMs;
}

export function listPackages(): StoredRentalPackage[] {
  return loadStore().packages;
}

export function upsertPackage(input: Partial<StoredRentalPackage> & { id?: string }): StoredRentalPackage {
  const store = loadStore();
  const id = String(input.id || `pkg_${Date.now()}`).trim().slice(0, 48);
  const existingIdx = store.packages.findIndex((p) => p.id === id);
  const next: StoredRentalPackage = {
    id,
    name: String(input.name || 'CUSTOM PACKAGE').trim().toUpperCase().slice(0, 40),
    priceInr: Math.max(0, Math.floor(Number(input.priceInr) || 0)),
    durationDays: Math.max(1, Math.floor(Number(input.durationDays) || 1)),
    maxTeams: Math.max(2, Math.floor(Number(input.maxTeams) || 8)),
    maxPlayers: Math.max(10, Math.floor(Number(input.maxPlayers) || 100)),
    features: Array.isArray(input.features)
      ? input.features.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 12)
      : [],
    active: input.active !== false,
    updatedAt: Date.now(),
  };
  if (existingIdx >= 0) {
    store.packages[existingIdx] = next;
  } else {
    store.packages.push(next);
  }
  persistStore(store);
  return next;
}

export function listRentals(): StoredRentalRecord[] {
  return [...loadStore().rentals].sort((a, b) => b.createdAt - a.createdAt);
}

export function findRentalByAuctionId(auctionId: string): StoredRentalRecord | null {
  const clean = sanitizeId(auctionId);
  if (!clean) return null;
  return loadStore().rentals.find((r) => sanitizeId(r.auctionId) === clean) || null;
}

export function listRentalsForCustomer(loginId: string): StoredRentalRecord[] {
  const clean = String(loginId || '').trim().toUpperCase();
  if (!clean) return [];
  return loadStore().rentals.filter(
    (r) =>
      r.assignedLoginId.trim().toUpperCase() === clean ||
      sanitizeId(r.auctionId) === sanitizeId(clean)
  );
}

export function createRental(input: {
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  assignedLoginId: string;
  packageId: string;
  startDate: string;
  expiryDate: string;
  auctionId?: string;
  notes?: string;
  actor?: string;
}): StoredRentalRecord {
  const store = loadStore();
  const pkg = store.packages.find((p) => p.id === input.packageId) || store.packages[0];
  const randomSuffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const auctionId = sanitizeId(input.auctionId || `SEL-${randomSuffix}${Math.floor(100 + Math.random() * 899)}`);
  const now = Date.now();
  const record: StoredRentalRecord = {
    id: `rnt_${now}_${Math.floor(Math.random() * 1000)}`,
    customerName: String(input.customerName || 'Customer').trim().slice(0, 80),
    customerPhone: String(input.customerPhone || '').trim().slice(0, 24),
    customerEmail: String(input.customerEmail || '').trim().slice(0, 120),
    assignedLoginId: String(input.assignedLoginId || auctionId).trim().toUpperCase().slice(0, 64),
    packageId: pkg?.id || 'pkg_basic',
    packageName: pkg?.name || 'BASIC',
    priceInr: pkg?.priceInr ?? 999,
    startDate: String(input.startDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    expiryDate: String(input.expiryDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
    auctionId,
    active: true,
    notes: String(input.notes || '').trim().slice(0, 400),
    createdAt: now,
    updatedAt: now,
    history: [
      {
        id: `rh_${now}`,
        timestamp: now,
        action: 'CREATED',
        note: `Assigned ${pkg?.name || 'BASIC'} (₹${pkg?.priceInr ?? 999}) for Auction ID ${auctionId}`,
        actor: input.actor || 'Owner Admin',
      },
    ],
  };
  store.rentals.push(record);
  persistStore(store);
  return record;
}

export function updateRental(
  id: string,
  patch: Partial<StoredRentalRecord> & { actionNote?: string; actor?: string }
): StoredRentalRecord | null {
  const store = loadStore();
  const idx = store.rentals.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = store.rentals[idx];
  const now = Date.now();
  let pkg = store.packages.find((p) => p.id === (patch.packageId || current.packageId));
  if (!pkg) pkg = store.packages[0];

  let action: StoredRentalHistoryEntry['action'] = 'UPDATED';
  if (typeof patch.active === 'boolean' && patch.active !== current.active) {
    action = patch.active ? 'ACTIVATED' : 'DEACTIVATED';
  } else if (patch.expiryDate && patch.expiryDate > current.expiryDate) {
    action = 'EXTENDED';
  }

  const next: StoredRentalRecord = {
    ...current,
    customerName: patch.customerName !== undefined ? String(patch.customerName).trim().slice(0, 80) : current.customerName,
    customerPhone: patch.customerPhone !== undefined ? String(patch.customerPhone).trim().slice(0, 24) : current.customerPhone,
    customerEmail: patch.customerEmail !== undefined ? String(patch.customerEmail).trim().slice(0, 120) : current.customerEmail,
    assignedLoginId:
      patch.assignedLoginId !== undefined
        ? String(patch.assignedLoginId).trim().toUpperCase().slice(0, 64)
        : current.assignedLoginId,
    packageId: pkg?.id || current.packageId,
    packageName: pkg?.name || current.packageName,
    priceInr: pkg?.priceInr ?? current.priceInr,
    startDate: patch.startDate !== undefined ? String(patch.startDate).slice(0, 10) : current.startDate,
    expiryDate: patch.expiryDate !== undefined ? String(patch.expiryDate).slice(0, 10) : current.expiryDate,
    auctionId: patch.auctionId !== undefined ? sanitizeId(patch.auctionId) || current.auctionId : current.auctionId,
    active: typeof patch.active === 'boolean' ? patch.active : current.active,
    notes: patch.notes !== undefined ? String(patch.notes).trim().slice(0, 400) : current.notes,
    updatedAt: now,
    history: [
      {
        id: `rh_${now}_${Math.floor(Math.random() * 1000)}`,
        timestamp: now,
        action,
        note: patch.actionNote || `Rental ${action.toLowerCase()} (expires ${patch.expiryDate || current.expiryDate})`,
        actor: patch.actor || 'Owner Admin',
      },
      ...current.history.slice(0, 49),
    ],
  };

  store.rentals[idx] = next;
  persistStore(store);
  return next;
}

export function deleteRental(id: string): boolean {
  const store = loadStore();
  const prevLen = store.rentals.length;
  store.rentals = store.rentals.filter((r) => r.id !== id);
  if (store.rentals.length !== prevLen) {
    persistStore(store);
    return true;
  }
  return false;
}

export function getAuctionRoom(auctionId: string): StoredAuctionRoomEnvelope | null {
  const clean = sanitizeId(auctionId);
  if (!clean) return null;
  return loadStore().rooms[clean] || null;
}

export function listAuctionRooms(ownerFilter?: string): StoredAuctionRoomEnvelope[] {
  const all = Object.values(loadStore().rooms);
  const cleanFilter = String(ownerFilter || '').trim().toUpperCase();
  const filtered = cleanFilter
    ? all.filter((r) => String(r.ownerUserId || '').trim().toUpperCase() === cleanFilter)
    : all;
  return filtered.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveAuctionRoom(
  auctionId: string,
  state: Record<string, unknown>,
  ownerUserId = ''
): StoredAuctionRoomEnvelope {
  const store = loadStore();
  const clean = sanitizeId(auctionId);
  const tourn = (state.tournament && typeof state.tournament === 'object'
    ? state.tournament
    : {}) as Record<string, unknown>;
  const existing = store.rooms[clean];
  const now = Date.now();
  const envelope: StoredAuctionRoomEnvelope = {
    auctionId: clean,
    ownerUserId: ownerUserId || existing?.ownerUserId || String(tourn.ownerUserId || ''),
    tournamentName: String(tourn.name || existing?.tournamentName || 'STAR EVENT LIVE AUCTION').slice(0, 120),
    season: String(tourn.season || existing?.season || 'SEASON 2026').slice(0, 40),
    status: String(tourn.status || existing?.status || 'upcoming').slice(0, 24),
    updatedAt: now,
    revision: Math.max((existing?.revision || 0) + 1, Math.floor(Number(state.revision) || 1)),
    state: {
      ...state,
      auctionId: clean,
      updatedAt: now,
    },
  };
  store.rooms[clean] = envelope;
  persistStore(store);
  return envelope;
}

export function deleteAuctionRoom(auctionId: string): boolean {
  const store = loadStore();
  const clean = sanitizeId(auctionId);
  if (!store.rooms[clean]) return false;
  delete store.rooms[clean];
  persistStore(store);
  return true;
}

export function getRentalDashboardStats() {
  const store = loadStore();
  const uniqueCustomers = new Set(
    store.rentals.map((r) => r.assignedLoginId.trim().toUpperCase()).filter(Boolean)
  );
  let activeRentals = 0;
  let expiredRentals = 0;
  for (const r of store.rentals) {
    if (r.active && !isRentalExpiredServer(r.expiryDate)) {
      activeRentals += 1;
    } else {
      expiredRentals += 1;
    }
  }
  const rooms = Object.values(store.rooms);
  return {
    totalCustomers: uniqueCustomers.size,
    activeRentals,
    expiredRentals,
    totalTournaments: rooms.length,
    totalAuctions: rooms.filter((r) => r.status === 'live' || r.status === 'completed').length || rooms.length,
  };
}
