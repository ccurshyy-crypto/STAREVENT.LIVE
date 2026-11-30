import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { AuctionPlayer, AuctionTeam } from '../types/auction';
import {
  compressAuctionPlayerPhoto,
  DEFAULT_AUCTION_TEAM_COLORS,
} from '../types/auction';

export interface ParsedTeamEntry {
  name: string;
  pursePts?: number;
  pdfFileName?: string;
  logo?: string;
}

export interface TeamFolderImportResult {
  addedCount: number;
  updatedCount: number;
  pdfCount: number;
  teams: AuctionTeam[];
}

function normalizeTeamKey(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/\.(pdf|png|jpe?g|webp|xlsx|xls|csv|txt)$/i, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/^\d+[.)\s]+/, '')
    .replace(/\b(TEAM|SQUAD|LIST|PDF|AUCTION|FINAL|UPDATED)\b/gi, ' ')
    .replace(/[^A-Z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanDisplayTeamName(raw: string): string {
  return String(raw || '')
    .replace(/\.(pdf|png|jpe?g|webp|xlsx|xls|csv|txt)$/i, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/^\d+[.)\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function extractLinesFromPdfBuffer(buf: ArrayBuffer): string[] {
  const decoded = new TextDecoder('latin1').decode(buf);
  const matches = decoded.match(/\(([^()]{2,120})\)/g) || [];
  return matches
    .map((m) =>
      m
        .slice(1, -1)
        .replace(/\\([()\\])/g, '$1')
        .replace(/\\[nrt]/g, ' ')
        .trim()
    )
    .filter(
      (s) =>
        s.length >= 2 &&
        /[A-Za-z]{2,}/.test(s) &&
        !/^(pdf|font|obj|stream|endobj|helvetica|arial|times|adobe|page|star event live|player auction|total|sold|unsold|sr\.?\s*no|#)/i.test(
          s
        )
    );
}

function parseTeamLines(lines: string[]): Array<{ name: string; pursePts?: number }> {
  const results: Array<{ name: string; pursePts?: number }> = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length < 2) continue;
    if (/^(sr|no|#|team\s*name|purse|budget|points|total|sold|players|list)/i.test(line)) {
      continue;
    }

    const parts = line
      .split(/[,|\t;–—-]+/)
      .map((p) => p.trim())
      .filter(Boolean);

    const candidateRaw = (parts[0] || '').replace(/^\d+[.)]\s*/, '').trim();
    const candidateName = cleanDisplayTeamName(candidateRaw);
    if (
      candidateName.length < 2 ||
      candidateName.length > 60 ||
      /^\d+$/.test(candidateName)
    ) {
      continue;
    }

    let pursePts: number | undefined;
    for (let i = 1; i < parts.length; i++) {
      const numeric = parseInt(parts[i].replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(numeric) && numeric >= 100 && numeric <= 100000000) {
        pursePts = numeric;
        break;
      }
    }

    const key = normalizeTeamKey(candidateName) || candidateName;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({ name: candidateName, pursePts });
    }
  }
  return results;
}

/**
 * Reads a selected Team PDF file, multiple Team PDFs, or an entire Team PDF Folder
 * (webkitdirectory), plus optional Excel/CSV team sheets & matching PNG/JPG team logos,
 * and merges/updates them cleanly into the existing Auction Teams list.
 */
export async function importOrUpdateTeamsFromPdfFolder(
  files: FileList | File[],
  existingTeams: AuctionTeam[],
  defaultPursePts = 5000
): Promise<TeamFolderImportResult> {
  const fileArr = Array.from(files);
  const pdfFiles = fileArr.filter(
    (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
  );
  const spreadsheetFiles = fileArr.filter((f) => /\.(xlsx|xls|xlsm|csv|txt)$/i.test(f.name));
  const imageFiles = fileArr.filter(
    (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
  );

  const parsedEntries: ParsedTeamEntry[] = [];

  // 1. Parse PDF files (single master list PDF or folder of per-team PDFs)
  for (const pdfFile of pdfFiles) {
    const fileTeamName = cleanDisplayTeamName(pdfFile.name);
    let extractedFromContent: Array<{ name: string; pursePts?: number }> = [];

    try {
      const buf = await pdfFile.arrayBuffer();
      const lines = extractLinesFromPdfBuffer(buf);
      const candidates = parseTeamLines(lines);
      // Treat as a multi-team list PDF only if it's a single PDF uploaded with >=2 readable team lines
      // and filename looks like a list/teams file, otherwise each PDF in a folder represents one team!
      const looksLikeListFile =
        pdfFiles.length === 1 &&
        candidates.length >= 2 &&
        /(teams|list|all|auction|sheet|roster|master)/i.test(pdfFile.name);
      if (looksLikeListFile) {
        extractedFromContent = candidates;
      }
    } catch {
      // Fallback to filename
    }

    if (extractedFromContent.length > 0) {
      for (const item of extractedFromContent) {
        parsedEntries.push({
          name: item.name,
          pursePts: item.pursePts,
          pdfFileName: pdfFile.name,
        });
      }
    } else if (fileTeamName.length >= 2) {
      parsedEntries.push({
        name: fileTeamName,
        pdfFileName: pdfFile.name,
      });
    }
  }

  // 2. Parse Excel / CSV / TXT team sheets if included in folder or upload
  for (const sheetFile of spreadsheetFiles) {
    try {
      if (/\.(xlsx|xls|xlsm)$/i.test(sheetFile.name)) {
        const buf = await sheetFile.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        if (firstSheet) {
          const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
            header: 1,
            defval: '',
          });
          const lines = rows
            .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()).join(', ') : ''))
            .filter(Boolean);
          for (const item of parseTeamLines(lines)) {
            parsedEntries.push({
              name: item.name,
              pursePts: item.pursePts,
              pdfFileName: sheetFile.name,
            });
          }
        }
      } else {
        const txt = await sheetFile.text();
        for (const item of parseTeamLines(txt.split(/\r?\n/))) {
          parsedEntries.push({
            name: item.name,
            pursePts: item.pursePts,
            pdfFileName: sheetFile.name,
          });
        }
      }
    } catch {
      // skip unreadable sheet
    }
  }

  // 3. Compress optional team logo images from folder
  const logosByKey = new Map<string, string>();
  for (const imgFile of imageFiles) {
    try {
      const key = normalizeTeamKey(imgFile.name);
      if (!key) continue;
      const dataUrl = await compressAuctionPlayerPhoto(imgFile);
      logosByKey.set(key, dataUrl);
      // If folder ONLY had images, also allow creating/updating teams from image filenames
      if (pdfFiles.length === 0 && spreadsheetFiles.length === 0) {
        const displayName = cleanDisplayTeamName(imgFile.name);
        if (displayName.length >= 2) {
          parsedEntries.push({ name: displayName, logo: dataUrl });
        }
      }
    } catch {
      // skip unreadable image
    }
  }

  // 4. Merge & update existing teams (zero duplicates)
  const now = Date.now();
  const nextTeams: AuctionTeam[] = existingTeams.map((t) => ({ ...t }));
  let addedCount = 0;
  let updatedCount = 0;

  for (const entry of parsedEntries) {
    const entryKey = normalizeTeamKey(entry.name) || entry.name;
    const matchedLogo = entry.logo || logosByKey.get(entryKey);

    const existingIdx = nextTeams.findIndex((t) => {
      const tKey = normalizeTeamKey(t.name) || t.name.trim().toUpperCase();
      return tKey === entryKey || t.name.trim().toUpperCase() === entry.name;
    });

    if (existingIdx >= 0) {
      const prev = nextTeams[existingIdx];
      nextTeams[existingIdx] = {
        ...prev,
        pursePts:
          typeof entry.pursePts === 'number' && entry.pursePts > 0
            ? entry.pursePts
            : prev.pursePts,
        pdfFileName: entry.pdfFileName || prev.pdfFileName,
        pdfUpdatedAt: entry.pdfFileName ? now : prev.pdfUpdatedAt,
        logo: matchedLogo || prev.logo,
      };
      updatedCount++;
    } else {
      nextTeams.push({
        id: `auc_team_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: entry.name,
        pursePts:
          typeof entry.pursePts === 'number' && entry.pursePts > 0
            ? entry.pursePts
            : defaultPursePts,
        color:
          DEFAULT_AUCTION_TEAM_COLORS[
            nextTeams.length % DEFAULT_AUCTION_TEAM_COLORS.length
          ],
        pdfFileName: entry.pdfFileName,
        pdfUpdatedAt: entry.pdfFileName ? now : undefined,
        logo: matchedLogo,
      });
      addedCount++;
    }
  }

  return {
    addedCount,
    updatedCount,
    pdfCount: pdfFiles.length,
    teams: nextTeams,
  };
}

// ============================================================================
// Pure-TypeScript Genuine PDF 1.4 Generator (opens natively in Adobe / Chrome / Mobile)
// ============================================================================

function escapePdfText(text: string): string {
  return String(text || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildSimplePdfBytes(title: string, subtitle: string, lines: string[]): Uint8Array {
  const PAGE_W = 595;
  const PAGE_H = 842;
  const LINES_PER_PAGE = 44;

  const chunks: string[][] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += LINES_PER_PAGE) {
    chunks.push(lines.slice(i, i + LINES_PER_PAGE));
  }

  const objects: string[] = [];
  // Obj 1: Catalog (placeholder, filled later)
  objects.push('');
  // Obj 2: Pages (placeholder, filled later)
  objects.push('');
  // Obj 3: Helvetica Regular
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  // Obj 4: Helvetica Bold
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pageObjNums: number[] = [];

  chunks.forEach((pageLines, pageIdx) => {
    const streamCmds: string[] = [];

    // Top dark header banner
    streamCmds.push('0.06 0.08 0.14 rg');
    streamCmds.push(`32 ${PAGE_H - 96} ${PAGE_W - 64} 64 re f`);

    // Gold accent line
    streamCmds.push('0.88 0.72 0.12 rg');
    streamCmds.push(`32 ${PAGE_H - 99} ${PAGE_W - 64} 3 re f`);

    // Title
    streamCmds.push('BT');
    streamCmds.push('/F2 16 Tf');
    streamCmds.push('1 0.85 0.15 rg');
    streamCmds.push(`46 ${PAGE_H - 58} Td`);
    streamCmds.push(`(${escapePdfText(title)}) Tj`);
    streamCmds.push('ET');

    // Subtitle
    streamCmds.push('BT');
    streamCmds.push('/F1 9.5 Tf');
    streamCmds.push('0.88 0.91 0.96 rg');
    streamCmds.push(`46 ${PAGE_H - 78} Td`);
    streamCmds.push(
      `(${escapePdfText(`${subtitle}   |   Page ${pageIdx + 1}/${chunks.length}`)}) Tj`
    );
    streamCmds.push('ET');

    // Body rows
    let y = PAGE_H - 124;
    pageLines.forEach((rawLine, idx) => {
      const isHeader = rawLine.startsWith('##');
      const cleanLine = isHeader ? rawLine.slice(2).trim() : rawLine;

      if (isHeader) {
        streamCmds.push('0.94 0.95 0.98 rg');
        streamCmds.push(`32 ${y - 4} ${PAGE_W - 64} 17 re f`);
        streamCmds.push('BT');
        streamCmds.push('/F2 10 Tf');
        streamCmds.push('0.08 0.11 0.18 rg');
        streamCmds.push(`40 ${y} Td`);
        streamCmds.push(`(${escapePdfText(cleanLine)}) Tj`);
        streamCmds.push('ET');
      } else {
        if (idx % 2 === 1) {
          streamCmds.push('0.98 0.985 0.995 rg');
          streamCmds.push(`32 ${y - 4} ${PAGE_W - 64} 15 re f`);
        }
        streamCmds.push('BT');
        streamCmds.push('/F1 9.5 Tf');
        streamCmds.push('0.12 0.16 0.24 rg');
        streamCmds.push(`40 ${y} Td`);
        streamCmds.push(`(${escapePdfText(cleanLine)}) Tj`);
        streamCmds.push('ET');
      }
      y -= 15.5;
    });

    // Footer
    streamCmds.push('BT');
    streamCmds.push('/F1 8 Tf');
    streamCmds.push('0.45 0.5 0.58 rg');
    streamCmds.push(`36 26 Td`);
    streamCmds.push(
      `(${escapePdfText(`Generated live by Star Event Live Auction Scoreboard · ${new Date().toLocaleString('en-IN')}`)}) Tj`
    );
    streamCmds.push('ET');

    const streamStr = streamCmds.join('\n');
    const contentObjNum = objects.length + 1;
    objects.push(`<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`);

    const pageObjNum = objects.length + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
    pageObjNums.push(pageObjNum);
  });

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  objects.forEach((body, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

function buildTeamPdfBytes(
  teamName: string,
  pursePts: number,
  players: AuctionPlayer[],
  brandText: string
): Uint8Array {
  const spent = players.reduce((acc, p) => acc + (Number(p.currPts) || 0), 0);
  const left = pursePts > 0 ? pursePts - spent : null;

  const subtitle =
    left !== null
      ? `Squad: ${players.length} Players | Purse: ${pursePts} PTS | Spent: ${spent} PTS | Left: ${left} PTS`
      : `Squad: ${players.length} Players | Total Spent: ${spent} PTS | ${brandText || 'starevent.live'}`;

  const lines: string[] = [
    '## NO   PLAYER NAME                      ROLE               VILLAGE           FINAL PTS',
  ];

  if (players.length === 0) {
    lines.push('   No players bought yet in this auction.');
  } else {
    players.forEach((p, idx) => {
      const no = String(idx + 1).padEnd(4, ' ');
      const name = String(p.name || '').slice(0, 28).padEnd(30, ' ');
      const role = String(p.role || '-').slice(0, 16).padEnd(18, ' ');
      const loc = String(p.loc || '-').slice(0, 15).padEnd(17, ' ');
      const pts = `${p.currPts} PTS`;
      lines.push(`${no} ${name} ${role} ${loc} ${pts}`);
    });
  }

  lines.push('');
  lines.push(`## TOTAL PLAYERS: ${players.length}   |   TOTAL SPENT: ${spent} PTS${left !== null ? `   |   REMAINING PURSE: ${left} PTS` : ''}`);

  return buildSimplePdfBytes(`${teamName} — AUCTION SQUAD`, subtitle, lines);
}

function triggerBinaryDownload(bytes: BlobPart, fileName: string, mimeType: string) {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function safeFileSlug(name: string): string {
  return (
    String(name || 'TEAM')
      .trim()
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'TEAM'
  );
}

/**
 * Generates & downloads a genuine .PDF squad sheet for a single Auction Team.
 */
export function downloadSingleTeamSquadPdf(
  teamName: string,
  pursePts: number,
  players: AuctionPlayer[],
  brandText: string
): string {
  const bytes = buildTeamPdfBytes(teamName, pursePts, players, brandText);
  const fileName = `${safeFileSlug(teamName)}_SQUAD.pdf`;
  const pdfCopy = new Uint8Array(bytes.byteLength);
  pdfCopy.set(bytes);
  triggerBinaryDownload(pdfCopy.buffer, fileName, 'application/pdf');
  return fileName;
}

/**
 * Generates an updated Team PDF Folder (.zip) containing one fresh .PDF per team
 * plus a master ALL_TEAMS_SUMMARY.pdf reflecting every latest sold player & purse balance.
 */
export async function downloadAllTeamsPdfFolderZip(
  teamBoards: Array<{
    teamName: string;
    pursePts: number;
    players: AuctionPlayer[];
    totalPts: number;
  }>,
  brandText: string
): Promise<string> {
  const zip = new JSZip();
  const folder = zip.folder('Auction_Teams_PDFs');

  const summaryLines: string[] = [
    '## TEAM NAME                         PLAYERS   PURSE PTS   SPENT PTS   LEFT PTS',
  ];

  for (const grp of teamBoards) {
    const pdfBytes = buildTeamPdfBytes(grp.teamName, grp.pursePts, grp.players, brandText);
    folder?.file(`${safeFileSlug(grp.teamName)}_SQUAD.pdf`, pdfBytes);

    const leftLabel =
      grp.pursePts > 0 ? `${grp.pursePts - grp.totalPts}` : '-';
    summaryLines.push(
      `${grp.teamName.slice(0, 30).padEnd(32, ' ')}  ${String(grp.players.length).padEnd(9, ' ')} ${String(grp.pursePts || '-').padEnd(11, ' ')} ${String(grp.totalPts).padEnd(11, ' ')} ${leftLabel}`
    );
  }

  const totalSoldPlayers = teamBoards.reduce((acc, g) => acc + g.players.length, 0);
  const totalSpentAll = teamBoards.reduce((acc, g) => acc + g.totalPts, 0);
  const summaryPdf = buildSimplePdfBytes(
    'ALL AUCTION TEAMS — MASTER SUMMARY',
    `Teams: ${teamBoards.length} | Total Sold Players: ${totalSoldPlayers} | Total Spent: ${totalSpentAll} PTS`,
    summaryLines
  );
  folder?.file('00_ALL_TEAMS_SUMMARY.pdf', summaryPdf);

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const zipName = `Auction_Teams_PDF_Folder_${new Date().toISOString().slice(0, 10)}.zip`;
  triggerBinaryDownload(zipBlob, zipName, 'application/zip');
  return zipName;
}
