import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  AuctionPlayer,
  compressAuctionPlayerPhoto,
  DEFAULT_AUCTION_PLAYER_PHOTO,
} from '../types/auction';

export interface ImportedExcelPlayer extends AuctionPlayer {
  photoHint?: string;
  hasCustomPhoto: boolean;
}

export interface ExcelImportResult {
  players: ImportedExcelPlayer[];
  embeddedPhotosCount: number;
  urlPhotosCount: number;
}

/**
 * Resize/compress a raw Blob/DataURL extracted from an .xlsx workbook
 * so it stays lightweight (<220KB) while keeping PNG alpha transparency for vMix.
 */
function compressDataUrlForVmix(dataUrl: string, mimeType: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const renderAt = (maxDim: number): string => {
          let w = img.naturalWidth || img.width || maxDim;
          let h = img.naturalHeight || img.height || maxDim;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return dataUrl;
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const isJpeg = /jpe?g/i.test(mimeType);
          return isJpeg
            ? canvas.toDataURL('image/jpeg', 0.84)
            : canvas.toDataURL('image/png');
        };
        let out = renderAt(460);
        if (out.length > 240_000) {
          out = renderAt(340);
        }
        resolve(out || dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function guessMimeFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/png';
}

function normalizePhotoUrl(rawValue: string): { url?: string; filenameHint?: string } {
  const val = String(rawValue || '').trim();
  if (!val) return {};

  if (/^data:image\//i.test(val)) {
    return { url: val };
  }

  // Convert Google Drive share links into direct displayable image URLs
  const driveFileMatch = val.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch?.[1]) {
    return { url: `https://lh3.googleusercontent.com/d/${driveFileMatch[1]}=w500` };
  }
  const driveOpenMatch = val.match(/drive\.google\.com\/(?:open|uc)\?[^#]*id=([a-zA-Z0-9_-]+)/i);
  if (driveOpenMatch?.[1]) {
    return { url: `https://lh3.googleusercontent.com/d/${driveOpenMatch[1]}=w500` };
  }

  if (/^https?:\/\//i.test(val)) {
    return { url: val };
  }

  // Otherwise treat as a local filename hint (e.g. "rohit.png" or "player1") for bulk photo matching
  return { filenameHint: val };
}

/**
 * Extracts embedded images from an .xlsx workbook and maps them to their 0-based Excel row index.
 * Supports both floating anchored pictures (xl/drawings/drawing*.xml) and sequential fallback
 * for Excel 365 "Place in Cell" images (xl/media/*).
 */
async function extractEmbeddedXlsxPhotos(
  buffer: ArrayBuffer
): Promise<{ byRow: Map<number, string>; orderedFallback: string[] }> {
  const byRow = new Map<number, string>();
  const orderedFallback: string[] = [];

  try {
    const zip = await JSZip.loadAsync(buffer);

    const readMediaAsCompressedDataUrl = async (mediaPath: string): Promise<string | null> => {
      const normalized = mediaPath.replace(/^\/+/, '');
      const fileEntry = zip.file(normalized);
      if (!fileEntry) return null;
      const base64 = await fileEntry.async('base64');
      const mime = guessMimeFromPath(normalized);
      const rawDataUrl = `data:${mime};base64,${base64}`;
      return compressDataUrlForVmix(rawDataUrl, mime);
    };

    const parser = new DOMParser();

    // 1. Parse anchored drawing XMLs (maps exact row -> embedded image)
    const drawingFiles = Object.keys(zip.files).filter((name) =>
      /^xl\/drawings\/drawing\d+\.xml$/i.test(name)
    );

    for (const drawingPath of drawingFiles) {
      const xmlText = await zip.file(drawingPath)?.async('text');
      if (!xmlText) continue;

      const fileName = drawingPath.split('/').pop() || '';
      const relsPath = `xl/drawings/_rels/${fileName}.rels`;
      const relsText = await zip.file(relsPath)?.async('text');
      const relMap = new Map<string, string>();

      if (relsText) {
        const relDoc = parser.parseFromString(relsText, 'application/xml');
        const relNodes = Array.from(relDoc.getElementsByTagName('Relationship'));
        for (const node of relNodes) {
          const id = node.getAttribute('Id') || '';
          const target = node.getAttribute('Target') || '';
          if (id && target) {
            const resolved = target.startsWith('../')
              ? `xl/${target.replace(/^\.\.\//, '')}`
              : target.startsWith('xl/')
                ? target
                : `xl/drawings/${target}`;
            relMap.set(id, resolved);
          }
        }
      }

      const doc = parser.parseFromString(xmlText, 'application/xml');
      const anchors = [
        ...Array.from(doc.getElementsByTagNameNS('*', 'twoCellAnchor')),
        ...Array.from(doc.getElementsByTagNameNS('*', 'oneCellAnchor')),
      ];

      for (const anchor of anchors) {
        const fromEl = anchor.getElementsByTagNameNS('*', 'from')[0];
        const rowEl = fromEl?.getElementsByTagNameNS('*', 'row')[0];
        const blipEl = anchor.getElementsByTagNameNS('*', 'blip')[0];
        if (!rowEl || !blipEl) continue;

        const rowIdx = parseInt(rowEl.textContent || '', 10);
        const rId =
          blipEl.getAttribute('r:embed') ||
          blipEl.getAttributeNS(
            'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
            'embed'
          ) ||
          '';

        if (Number.isNaN(rowIdx) || !rId) continue;
        const targetMedia = relMap.get(rId);
        if (!targetMedia) continue;

        const dataUrl = await readMediaAsCompressedDataUrl(targetMedia);
        if (dataUrl && !byRow.has(rowIdx)) {
          byRow.set(rowIdx, dataUrl);
        }
      }
    }

    // 2. Collect ordered xl/media/imageN.* as fallback for Excel 365 "Place in Cell" images
    if (byRow.size === 0) {
      const mediaPaths = Object.keys(zip.files)
        .filter((name) => /^xl\/media\/.+\.(png|jpe?g|webp|gif)$/i.test(name))
        .sort((a, b) => {
          const numA = parseInt(a.match(/(\d+)/)?.[1] || '0', 10);
          const numB = parseInt(b.match(/(\d+)/)?.[1] || '0', 10);
          return numA - numB || a.localeCompare(b);
        });

      for (const mPath of mediaPaths) {
        const dataUrl = await readMediaAsCompressedDataUrl(mPath);
        if (dataUrl) orderedFallback.push(dataUrl);
      }
    }
  } catch {
    // Non-ZIP (.xls / .csv) or workbook without media — gracefully return empty maps
  }

  return { byRow, orderedFallback };
}

interface ColumnMap {
  name: number;
  role: number;
  age: number;
  loc: number;
  basePts: number;
  prev: number;
  photo: number;
  headerRowIdx: number;
}

function detectColumns(rows: unknown[][]): ColumnMap {
  const maxScan = Math.min(6, rows.length);

  for (let r = 0; r < maxScan; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const labels = row.map((cell) =>
      String(cell ?? '')
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, ' ')
    );

    const findIdx = (patterns: RegExp[]): number =>
      labels.findIndex((lbl) => patterns.some((re) => re.test(lbl)));

    const nameIdx = findIdx([
      /^(player\s*)?name$/,
      /^full\s*name$/,
      /^player$/,
      /^naam$/,
      /^athlete/,
    ]);

    if (nameIdx !== -1) {
      return {
        name: nameIdx,
        role: findIdx([/role/, /skill/, /type/, /position/, /specialit/, /bat.*bowl/]),
        age: findIdx([/^age$/, /umar/, /age\s*\(/]),
        loc: findIdx([/village/, /city/, /place/, /location/, /^loc$/, /gaon/, /address/, /area/, /club/]),
        basePts: findIdx([/base/, /point/, /\bpts\b/, /price/, /amount/, /bid/]),
        prev: findIdx([/prev/, /category/, /grade/, /group/, /pool/, /team/, /note/, /remark/]),
        photo: findIdx([/photo/, /\bpic\b/, /picture/, /image/, /\bimg\b/, /avatar/, /link/]),
        headerRowIdx: r,
      };
    }
  }

  // Fallback: no header row detected — assume standard positional layout
  // Skip first column if it looks like serial numbers (1, 2, 3...)
  const firstRow = rows[0] || [];
  const col0LooksLikeSrNo =
    firstRow.length >= 2 &&
    /^\d+$/.test(String(firstRow[0] ?? '').trim()) &&
    /[A-Za-z]{2,}/.test(String(firstRow[1] ?? '').trim());
  const offset = col0LooksLikeSrNo ? 1 : 0;

  return {
    name: offset,
    role: offset + 1,
    loc: offset + 2,
    basePts: offset + 3,
    age: offset + 4,
    prev: offset + 5,
    photo: offset + 6,
    headerRowIdx: -1,
  };
}

/**
 * Parses an uploaded Excel (.xlsx / .xls) or CSV file into AuctionPlayer records,
 * automatically preserving embedded Excel pictures and Photo URLs.
 */
export async function parseAuctionExcelFile(file: File): Promise<ExcelImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { players: [], embeddedPhotosCount: 0, urlPhotosCount: 0 };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  if (!rows || rows.length === 0) {
    return { players: [], embeddedPhotosCount: 0, urlPhotosCount: 0 };
  }

  const isXlsxZip =
    file.name.toLowerCase().endsWith('.xlsx') ||
    file.name.toLowerCase().endsWith('.xlsm') ||
    file.type.includes('spreadsheetml');

  const embedded = isXlsxZip
    ? await extractEmbeddedXlsxPhotos(buffer)
    : { byRow: new Map<number, string>(), orderedFallback: [] };

  const colMap = detectColumns(rows);
  const startRow = colMap.headerRowIdx >= 0 ? colMap.headerRowIdx + 1 : 0;

  const players: ImportedExcelPlayer[] = [];
  let embeddedPhotosCount = 0;
  let urlPhotosCount = 0;
  let fallbackMediaCursor = 0;

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const getCell = (colIdx: number): string =>
      colIdx >= 0 && colIdx < row.length ? String(row[colIdx] ?? '').trim() : '';

    const rawName = getCell(colMap.name).replace(/^\d+[.)]\s*/, '').trim();
    if (!rawName || rawName.length < 2) continue;
    // Skip summary/total rows
    if (/^(total|grand total|summary|sr\.?\s*no|#)$/i.test(rawName)) continue;

    const rawBaseStr = getCell(colMap.basePts).replace(/[^0-9.]/g, '');
    const parsedBase = Math.round(Number(rawBaseStr));
    const basePts = parsedBase > 0 ? parsedBase : 100;

    const role = (getCell(colMap.role) || 'ALL-ROUNDER').toUpperCase();
    const ageRaw = getCell(colMap.age);
    const age = ageRaw || '24';
    const loc = (getCell(colMap.loc) || 'LOCAL').toUpperCase();
    const prev = (getCell(colMap.prev) || 'EXCEL IMPORT').toUpperCase();

    const photoCellRaw = getCell(colMap.photo);
    const { url: cellPhotoUrl, filenameHint } = normalizePhotoUrl(photoCellRaw);

    let resolvedPhoto = DEFAULT_AUCTION_PLAYER_PHOTO;
    let hasCustomPhoto = false;

    // Priority 1: Embedded image anchored to this exact Excel row
    const anchoredImg = embedded.byRow.get(r);
    if (anchoredImg) {
      resolvedPhoto = anchoredImg;
      hasCustomPhoto = true;
      embeddedPhotosCount += 1;
    } else if (cellPhotoUrl) {
      // Priority 2: Photo URL or data URI in the Photo column
      resolvedPhoto = cellPhotoUrl;
      hasCustomPhoto = true;
      urlPhotosCount += 1;
    } else if (
      embedded.byRow.size === 0 &&
      fallbackMediaCursor < embedded.orderedFallback.length
    ) {
      // Priority 3: Excel 365 Place-in-Cell ordered media fallback
      resolvedPhoto = embedded.orderedFallback[fallbackMediaCursor++];
      hasCustomPhoto = true;
      embeddedPhotosCount += 1;
    }

    players.push({
      id: `auc_xls_${Date.now()}_${r}_${Math.random().toString(36).slice(2, 5)}`,
      name: rawName.toUpperCase(),
      basePts,
      currPts: basePts,
      role,
      age,
      loc,
      prev,
      photo: resolvedPhoto,
      status: '',
      soldTo: '',
      photoHint: filenameHint,
      hasCustomPhoto,
    });
  }

  return { players, embeddedPhotosCount, urlPhotosCount };
}

function normalizeMatchKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Bulk-uploads multiple player photo files and matches them intelligently to existing roster players:
 * 1. Exact/fuzzy match against Player Name (e.g., "crushyy.png" -> "CRUSHYY")
 * 2. Leading player number match (e.g., "1.png" or "02_rohit.png" -> player #1 or #2)
 * 3. Sequential assignment to remaining players who don't yet have a custom photo.
 */
export async function matchBulkPhotosToPlayers(
  files: FileList | File[],
  players: AuctionPlayer[]
): Promise<{ updatedPlayers: AuctionPlayer[]; matchedCount: number }> {
  const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name));
  if (fileArr.length === 0 || players.length === 0) {
    return { updatedPlayers: players, matchedCount: 0 };
  }

  const compressedEntries = await Promise.all(
    fileArr.map(async (file) => ({
      name: file.name,
      key: normalizeMatchKey(file.name),
      leadingNum: (() => {
        const m = file.name.match(/^0*(\d+)(?:[^0-9]|$)/);
        return m ? parseInt(m[1], 10) : null;
      })(),
      dataUrl: await compressAuctionPlayerPhoto(file),
    }))
  );

  const nextPlayers = players.map((p) => ({ ...p }));
  const assignedPlayerIndices = new Set<number>();
  const unmatchedPhotos: typeof compressedEntries = [];
  let matchedCount = 0;

  // Pass 1: Match by player name or leading serial number
  for (const entry of compressedEntries) {
    let targetIdx = nextPlayers.findIndex(
      (p, idx) =>
        !assignedPlayerIndices.has(idx) &&
        entry.key.length >= 2 &&
        (normalizeMatchKey(p.name) === entry.key ||
          normalizeMatchKey(p.name).includes(entry.key) ||
          entry.key.includes(normalizeMatchKey(p.name)))
    );

    if (targetIdx === -1 && entry.leadingNum !== null) {
      const bySerial = entry.leadingNum - 1;
      if (bySerial >= 0 && bySerial < nextPlayers.length && !assignedPlayerIndices.has(bySerial)) {
        targetIdx = bySerial;
      }
    }

    if (targetIdx !== -1) {
      nextPlayers[targetIdx].photo = entry.dataUrl;
      assignedPlayerIndices.add(targetIdx);
      matchedCount += 1;
    } else {
      unmatchedPhotos.push(entry);
    }
  }

  // Pass 2: Assign remaining photos in order to players still using default placeholder photo
  for (const entry of unmatchedPhotos) {
    const slotIdx = nextPlayers.findIndex(
      (p, idx) =>
        !assignedPlayerIndices.has(idx) &&
        (!p.photo || p.photo === DEFAULT_AUCTION_PLAYER_PHOTO)
    );
    if (slotIdx === -1) break;
    nextPlayers[slotIdx].photo = entry.dataUrl;
    assignedPlayerIndices.add(slotIdx);
    matchedCount += 1;
  }

  return { updatedPlayers: nextPlayers, matchedCount };
}

/**
 * Generates and downloads a ready-to-use .xlsx Excel template for Auction Scoreboard imports.
 */
export function downloadAuctionExcelTemplate(): void {
  const rows = [
    ['Player Name', 'Role', 'Age', 'Village', 'Base Points', 'Category', 'Photo URL / Pic'],
    ['CRUSHYY', 'ALL-ROUNDER', 24, 'KARJAT', 100, 'ICON PLAYER', ''],
    ['PLAYER 2', 'BATSMAN', 25, 'PANVEL', 100, 'CATEGORY A', ''],
    ['PLAYER 3', 'BOWLER', 23, 'PUNE', 100, 'CATEGORY A', ''],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 24 },
    { wch: 16 },
    { wch: 8 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Auction Players');
  XLSX.writeFile(wb, 'Auction_Scoreboard_Players_Template.xlsx');
}
