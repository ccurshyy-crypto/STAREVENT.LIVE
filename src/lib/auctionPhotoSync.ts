import {
  AuctionPlayer,
  compressAuctionPlayerPhoto,
} from '../types/auction';

export interface AuctionPhotoItem {
  id: string;
  fileName: string;
  folderName?: string;
  dataUrl: string;
  linkedPlayerId?: string;
  locked: boolean;
  uploadedAt: number;
}

function normalizeMatchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\.(png|jpe?g|webp|gif|bmp|avif)$/i, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingSerial(raw: string): string {
  return raw.replace(/^\d+\s+/, '').trim();
}

function extractLeadingSerial(fileName: string): string | null {
  const base = fileName.replace(/\.(png|jpe?g|webp|gif|bmp|avif)$/i, '').trim();
  const match = base.match(/^0*(\d{1,4})(?:\D|$)/);
  return match ? match[1] : null;
}

export async function processUploadedPhotoFiles(
  files: FileList | File[]
): Promise<AuctionPhotoItem[]> {
  const arr = Array.from(files).filter(
    (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name)
  );
  const items: AuctionPhotoItem[] = [];
  const now = Date.now();

  for (let i = 0; i < arr.length; i++) {
    const file = arr[i];
    try {
      const dataUrl = await compressAuctionPlayerPhoto(file);
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const folderName = relPath.includes('/')
        ? relPath.split('/').slice(0, -1).join('/')
        : undefined;

      items.push({
        id: `aphoto_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        folderName,
        dataUrl,
        locked: false,
        uploadedAt: now,
      });
    } catch {
      // skip unreadable image
    }
  }
  return items;
}

/**
 * Matches unlocked photos in the Photo List against Auction Player names / serial numbers,
 * attaches matched photos to those players, and LOCKS each matched photo with its player name.
 * Existing locked photo-name links are always preserved.
 */
export function autoSyncPhotoListWithPlayers(
  photoList: AuctionPhotoItem[],
  players: AuctionPlayer[]
): {
  nextPhotos: AuctionPhotoItem[];
  nextPlayers: AuctionPlayer[];
  syncedCount: number;
} {
  const nextPlayers = players.map((p) => ({ ...p }));
  const nextPhotos = photoList.map((ph) => ({ ...ph }));

  const lockedPlayerIds = new Set<string>();
  for (const ph of nextPhotos) {
    if (ph.locked && ph.linkedPlayerId) {
      lockedPlayerIds.add(ph.linkedPlayerId);
    }
  }
  for (const pl of nextPlayers) {
    if (pl.photoLocked) {
      lockedPlayerIds.add(pl.id);
    }
  }

  let syncedCount = 0;

  for (let i = 0; i < nextPhotos.length; i++) {
    const ph = nextPhotos[i];
    if (ph.locked && ph.linkedPlayerId) continue;

    const rawNorm = normalizeMatchText(ph.fileName);
    const cleanNorm = stripLeadingSerial(rawNorm);
    const serialHint = extractLeadingSerial(ph.fileName);
    const tokens = cleanNorm.split(' ').filter((t) => t.length >= 2);

    let bestPlayerIdx = -1;
    let bestScore = 0;

    for (let pIdx = 0; pIdx < nextPlayers.length; pIdx++) {
      const player = nextPlayers[pIdx];
      if (lockedPlayerIds.has(player.id)) continue;

      const playerNorm = normalizeMatchText(player.name);
      const playerSerial = String(player.serial || pIdx + 1).replace(/^0+/, '') || String(pIdx + 1);

      let score = 0;

      // 1. Exact full player name match
      if (cleanNorm && playerNorm && (cleanNorm === playerNorm || rawNorm === playerNorm)) {
        score = 100;
      } else if (
        cleanNorm.length >= 3 &&
        playerNorm.length >= 3 &&
        (playerNorm.includes(cleanNorm) || cleanNorm.includes(playerNorm))
      ) {
        score = 82;
      } else if (tokens.length > 0 && playerNorm) {
        const playerTokens = playerNorm.split(' ').filter((t) => t.length >= 2);
        const overlap = tokens.filter((t) => playerTokens.includes(t)).length;
        if (overlap >= 2) {
          score = 78;
        } else if (overlap === 1 && tokens.length === 1 && tokens[0].length >= 4) {
          score = 62;
        }
      }

      // 2. Exact serial number match (e.g. "01.png" or "12_player.jpg")
      if (serialHint && serialHint === playerSerial) {
        score = Math.max(score, cleanNorm.length === 0 ? 92 : 70);
      }

      if (score > bestScore) {
        bestScore = score;
        bestPlayerIdx = pIdx;
      }
    }

    if (bestPlayerIdx >= 0 && bestScore >= 60) {
      const targetPlayer = nextPlayers[bestPlayerIdx];
      nextPhotos[i] = {
        ...ph,
        linkedPlayerId: targetPlayer.id,
        locked: true,
      };
      nextPlayers[bestPlayerIdx] = {
        ...targetPlayer,
        photo: ph.dataUrl,
        photoLocked: true,
        photoFileName: ph.fileName,
      };
      lockedPlayerIds.add(targetPlayer.id);
      syncedCount++;
    }
  }

  return { nextPhotos, nextPlayers, syncedCount };
}

export function loadSavedPhotoList(uid: string): AuctionPhotoItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(
      `starevent_auction_photo_list_v1:${uid.toUpperCase()}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is AuctionPhotoItem =>
        Boolean(x && typeof x.id === 'string' && typeof x.dataUrl === 'string')
    );
  } catch {
    return [];
  }
}

export function savePhotoList(uid: string, items: AuctionPhotoItem[]): void {
  if (typeof window === 'undefined') return;
  const key = `starevent_auction_photo_list_v1:${uid.toUpperCase()}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Quota fallback: keep most recent items that fit
    try {
      const trimmed = items.slice(0, Math.max(1, Math.floor(items.length / 2)));
      window.localStorage.setItem(key, JSON.stringify(trimmed));
    } catch {
      // ignore quota overflow — in-memory gallery still works for session
    }
  }
}
