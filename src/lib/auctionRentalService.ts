import {
  AuctionRentalPackage,
  AuctionRentalRecord,
  AuctionRentalStats,
  DEFAULT_RENTAL_PACKAGES,
} from '../types/auctionSystem';

export interface RentalStatusDTO extends AuctionRentalRecord {
  expired?: boolean;
}

export interface AuctionRoomSummaryDTO {
  auctionId: string;
  ownerUserId: string;
  tournamentName: string;
  season: string;
  status: string;
  updatedAt: number;
  revision?: number;
}

export interface RentalOverviewResponse {
  ok: boolean;
  stats: AuctionRentalStats;
  packages: AuctionRentalPackage[];
  rentals: RentalStatusDTO[];
  rooms: AuctionRoomSummaryDTO[];
}

export async function fetchPublicRentalPackages(): Promise<AuctionRentalPackage[]> {
  try {
    const res = await fetch('/api/auction-system/packages', { cache: 'no-store' });
    const data = (await res.json()) as { ok?: boolean; packages?: AuctionRentalPackage[] };
    if (res.ok && data?.ok && Array.isArray(data.packages) && data.packages.length > 0) {
      return data.packages;
    }
  } catch {
    // Fallback to default display packages
  }
  return DEFAULT_RENTAL_PACKAGES;
}

export async function fetchAdminRentalOverview(
  adminToken: string
): Promise<RentalOverviewResponse> {
  const res = await fetch('/api/admin/auction-rentals/overview', {
    cache: 'no-store',
    credentials: 'include',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  if (!res.ok) {
    throw new Error(res.status === 401 ? 'ADMIN_UNAUTHORIZED' : 'Failed to load rental dashboard.');
  }
  return (await res.json()) as RentalOverviewResponse;
}

export async function createAdminRental(
  adminToken: string,
  payload: {
    customerName: string;
    customerPhone?: string;
    customerEmail?: string;
    assignedLoginId: string;
    packageId: string;
    startDate: string;
    expiryDate: string;
    auctionId?: string;
    notes?: string;
  }
): Promise<RentalStatusDTO> {
  const res = await fetch('/api/admin/auction-rentals', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as { ok?: boolean; rental?: RentalStatusDTO; error?: string };
  if (!res.ok || !data?.ok || !data.rental) {
    throw new Error(data?.error || 'Could not create rental record.');
  }
  return data.rental;
}

export async function updateAdminRental(
  adminToken: string,
  id: string,
  patch: Partial<AuctionRentalRecord> & { actionNote?: string }
): Promise<RentalStatusDTO> {
  const res = await fetch(`/api/admin/auction-rentals/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(patch),
  });
  const data = (await res.json()) as { ok?: boolean; rental?: RentalStatusDTO; error?: string };
  if (!res.ok || !data?.ok || !data.rental) {
    throw new Error(data?.error || 'Could not update rental record.');
  }
  return data.rental;
}

export async function deleteAdminRental(adminToken: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/auction-rentals/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  if (!res.ok) {
    throw new Error('Could not delete rental record.');
  }
}

export async function saveAdminRentalPackage(
  adminToken: string,
  pkg: AuctionRentalPackage
): Promise<AuctionRentalPackage> {
  const res = await fetch(`/api/admin/auction-packages/${encodeURIComponent(pkg.id)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(pkg),
  });
  const data = (await res.json()) as { ok?: boolean; package?: AuctionRentalPackage; error?: string };
  if (!res.ok || !data?.ok || !data.package) {
    throw new Error(data?.error || 'Could not update package.');
  }
  return data.package;
}
