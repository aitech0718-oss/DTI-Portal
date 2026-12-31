import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export interface ExportColumn {
  header: string;
  key: string;
}

export interface PendingExportRequest {
  kind: 'excel' | 'pdf';
  filename: string;
  sheetName?: string;
  title?: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, unknown>[];
}

let exportInterceptor: ((req: PendingExportRequest) => void) | null = null;

export function registerExportInterceptor(fn: ((req: PendingExportRequest) => void) | null) {
  exportInterceptor = fn;
}

export function performExportToExcel(
  filename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  const formatted = rows.map((row) => {
    const out: Record<string, unknown> = {};
    columns.forEach((col) => {
      out[col.header] = row[col.key] ?? '';
    });
    return out;
  });
  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToExcel(
  filename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  if (exportInterceptor && columns.length > 1) {
    exportInterceptor({ kind: 'excel', filename, sheetName, columns, rows });
    return;
  }
  performExportToExcel(filename, sheetName, columns, rows);
}

let cachedLogoDataUrl: string | null = null;
if (typeof window !== 'undefined') {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 240;
      canvas.height = img.naturalHeight || 80;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        cachedLogoDataUrl = canvas.toDataURL('image/png');
      }
    } catch {
      // ignore canvas errors
    }
  };
  img.src = '/rec-logo.png';
}

export function exportToPDF(
  filename: string,
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  if (exportInterceptor && columns.length > 1) {
    exportInterceptor({ kind: 'pdf', filename, title, subtitle, columns, rows });
    return;
  }
  performExportToPDF(filename, title, subtitle, columns, rows);
}

export function performExportToPDF(
  filename: string,
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const generatedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // 1. Institutional Header (White background + REC Logo + Purple Title + Gold Subtitle)
  if (cachedLogoDataUrl) {
    try {
      doc.addImage(cachedLogoDataUrl, 'PNG', marginX, 7, 34, 11);
    } catch {
      // fallback if image fails
    }
  }
  const textStartX = cachedLogoDataUrl ? marginX + 38 : marginX;
  doc.setTextColor(74, 14, 110); // #4A0E6E
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('RAJALAKSHMI ENGINEERING COLLEGE', textStartX, 12);

  doc.setTextColor(122, 92, 18); // #7A5C12 gold-brown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`DTI PORTAL (GE23627) — ${title.toUpperCase()}`, textStartX, 17);

  // Dual Purple & Gold Accent Line
  doc.setFillColor(106, 28, 143);
  doc.rect(0, 21.5, pageWidth, 1.3, 'F');
  doc.setFillColor(214, 154, 22);
  doc.rect(0, 22.8, pageWidth, 0.7, 'F');

  // 2. Two-Column Metadata Grid Box
  autoTable(doc, {
    startY: 27,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    body: [
      ['Report Title', title, 'Subject Code', 'GE23627 • Design Thinking & Innovation'],
      ['Department', 'Information Technology', 'Academic Year', '2026–2027'],
      ['Scope / Details', subtitle || 'All Authorized Records', 'Total Records', String(rows.length)],
      ['Generated At', generatedAt, 'Portal', 'REC DTI Portal'],
    ],
    styles: {
      fontSize: 8,
      cellPadding: { top: 2.2, right: 3, bottom: 2.2, left: 3 },
      lineColor: [217, 209, 219],
      lineWidth: 0.25,
      textColor: [33, 27, 35],
    },
    columnStyles: {
      0: { fillColor: [251, 246, 252], fontStyle: 'bold', textColor: [106, 28, 143], cellWidth: 34 },
      1: { fillColor: [255, 255, 255], cellWidth: (pageWidth - marginX * 2) / 2 - 34 },
      2: { fillColor: [251, 246, 252], fontStyle: 'bold', textColor: [106, 28, 143], cellWidth: 34 },
      3: { fillColor: [255, 255, 255], cellWidth: (pageWidth - marginX * 2) / 2 - 34 },
    },
  });

  const afterMetaY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 55;

  // 3. Soft Gold Summary Strip
  doc.setFillColor(254, 246, 226); // #FEF6E2
  doc.rect(marginX, afterMetaY + 3, pageWidth - marginX * 2, 7.5, 'F');
  doc.setTextColor(107, 74, 0); // #6B4A00
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const summaryText = `Total Records: ${rows.length}     •     Columns: ${columns.length}     •     ${subtitle || 'GE23627 Report'}`;
  doc.text(summaryText, pageWidth / 2, afterMetaY + 8, { align: 'center' });

  // 4. Main Data Table (with S.No column)
  const headRow = ['S.No', ...columns.map((c) => c.header)];
  const bodyRows =
    rows.length > 0
      ? rows.map((row, idx) => [String(idx + 1), ...columns.map((c) => String(row[c.key] ?? '—'))])
      : [[{ content: 'No matching records found for selected filters.', colSpan: columns.length + 1, styles: { textColor: [92, 85, 94], fontStyle: 'italic' } }]];

  autoTable(doc, {
    startY: afterMetaY + 13.5,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [headRow],
    body: bodyRows as never,
    styles: {
      fontSize: 8,
      cellPadding: { top: 2.5, right: 2.5, bottom: 2.5, left: 2.5 },
      textColor: [33, 27, 35],
      lineColor: [236, 230, 238],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [106, 28, 143],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [251, 246, 252],
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
    },
  });

  // 5. Page Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(92, 85, 94);
    doc.text(`REC DTI Portal (GE23627) • Generated ${generatedAt}`, marginX, pageHeight - 7);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 7, { align: 'right' });
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportToExcelWithLinks(
  filename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Array<Record<string, unknown> & { _links?: Record<string, string> }>
) {
  const formatted = rows.map((row, idx) => {
    const out: Record<string, unknown> = { 'S.No': idx + 1 };
    columns.forEach((col) => {
      out[col.header] = row[col.key] ?? '';
    });
    return out;
  });
  const ws = XLSX.utils.json_to_sheet(formatted);

  // Set clean column widths so all columns & hyperlinked filenames align neatly
  const allHeaders = ['S.No', ...columns.map((c) => c.header)];
  ws['!cols'] = allHeaders.map((hdr, idx) => {
    if (idx === 0) return { wch: 7 };
    const col = columns[idx - 1];
    const maxLen = Math.max(
      hdr.length,
      ...rows.map((r) => String(r[col.key] ?? '').length)
    );
    return { wch: Math.min(Math.max(maxLen + 4, 14), 48) };
  });

  rows.forEach((row, rIdx) => {
    if (!row._links) return;
    columns.forEach((col, cIdx) => {
      const url = row._links?.[col.key];
      if (!url) return;
      // +1 column offset for S.No
      const cellAddr = XLSX.utils.encode_cell({ r: rIdx + 1, c: cIdx + 1 });
      if (ws[cellAddr]) {
        ws[cellAddr].l = { Target: url, Tooltip: 'Click to open uploaded PDF' };
      }
    });
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToPDFWithLinks(
  filename: string,
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Array<Record<string, unknown> & { _links?: Record<string, string> }>
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const generatedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  if (cachedLogoDataUrl) {
    try {
      doc.addImage(cachedLogoDataUrl, 'PNG', marginX, 7, 34, 11);
    } catch {
      // ignore
    }
  }
  const textStartX = cachedLogoDataUrl ? marginX + 38 : marginX;
  doc.setTextColor(74, 14, 110);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('RAJALAKSHMI ENGINEERING COLLEGE', textStartX, 12);

  doc.setTextColor(122, 92, 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`DTI PORTAL (GE23627) — ${title.toUpperCase()}`, textStartX, 17);

  doc.setFillColor(106, 28, 143);
  doc.rect(0, 21.5, pageWidth, 1.3, 'F');
  doc.setFillColor(214, 154, 22);
  doc.rect(0, 22.8, pageWidth, 0.7, 'F');

  autoTable(doc, {
    startY: 27,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    body: [
      ['Report Title', title, 'Subject Code', 'GE23627 • Design Thinking & Innovation'],
      ['Department', 'Information Technology', 'Academic Year', '2026–2027'],
      ['Scope / Details', subtitle || 'All Authorized Records', 'Total Records', String(rows.length)],
      ['Generated At', generatedAt, 'Portal', 'REC DTI Portal'],
    ],
    styles: {
      fontSize: 8,
      cellPadding: { top: 2.2, right: 3, bottom: 2.2, left: 3 },
      lineColor: [217, 209, 219],
      lineWidth: 0.25,
      textColor: [33, 27, 35],
    },
    columnStyles: {
      0: { fillColor: [251, 246, 252], fontStyle: 'bold', textColor: [106, 28, 143], cellWidth: 34 },
      1: { fillColor: [255, 255, 255], cellWidth: (pageWidth - marginX * 2) / 2 - 34 },
      2: { fillColor: [251, 246, 252], fontStyle: 'bold', textColor: [106, 28, 143], cellWidth: 34 },
      3: { fillColor: [255, 255, 255], cellWidth: (pageWidth - marginX * 2) / 2 - 34 },
    },
  });

  const afterMetaY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 55;

  doc.setFillColor(254, 246, 226);
  doc.rect(marginX, afterMetaY + 3, pageWidth - marginX * 2, 7.5, 'F');
  doc.setTextColor(107, 74, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`Total Records: ${rows.length}     •     Click file links below to open PDFs`, pageWidth / 2, afterMetaY + 8, { align: 'center' });

  const headRow = ['S.No', ...columns.map((c) => c.header)];
  const bodyRows =
    rows.length > 0
      ? rows.map((row, idx) => [String(idx + 1), ...columns.map((c) => String(row[c.key] ?? '—'))])
      : [[{ content: 'No matching records found.', colSpan: columns.length + 1, styles: { textColor: [92, 85, 94], fontStyle: 'italic' } }]];

  autoTable(doc, {
    startY: afterMetaY + 13.5,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [headRow],
    body: bodyRows as never,
    styles: {
      fontSize: 8,
      cellPadding: { top: 2.5, right: 2.5, bottom: 2.5, left: 2.5 },
      textColor: [33, 27, 35],
      lineColor: [236, 230, 238],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [106, 28, 143],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [251, 246, 252],
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index === 0) return;
      const val = String(data.cell.raw ?? '');
      if (val === 'MISSING' || val.startsWith('[MISSING]')) {
        data.cell.styles.textColor = [180, 35, 24];
        data.cell.styles.fontStyle = 'bold';
      }
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index === 0) return;
      const col = columns[data.column.index - 1];
      const row = rows[data.row.index];
      const url = col && row?._links?.[col.key];
      if (url) {
        doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url });
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(92, 85, 94);
    doc.text(`REC DTI Portal (GE23627) • Generated ${generatedAt}`, marginX, pageHeight - 7);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 7, { align: 'right' });
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

// Lightweight CRC32 + Uncompressed ZIP Blob generator (supports nested folders)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export async function resolveSubmissionForExport(
  filePath: string | null | undefined,
  getSignedUrl: (path: string) => Promise<string>,
  fetchBytes = false
): Promise<{ available: boolean; signedUrl?: string; bytes?: Uint8Array; reason?: string }> {
  if (!filePath || !filePath.trim()) {
    return { available: false, reason: 'Empty file path' };
  }
  try {
    const signedUrl = await getSignedUrl(filePath);
    const resp = await fetch(signedUrl, { method: fetchBytes ? 'GET' : 'HEAD' });
    if (!resp.ok) {
      return { available: false, reason: `HTTP ${resp.status} (Missing in storage)` };
    }
    if (fetchBytes) {
      const bytes = new Uint8Array(await resp.arrayBuffer());
      return { available: true, signedUrl, bytes };
    }
    return { available: true, signedUrl };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : 'File missing or unreachable',
    };
  }
}

export function createZipBlob(entries: Array<{ path: string; data: Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path.replace(/^\/+/, ''));
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // Store
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], { type: 'application/zip' });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getInitials(name: string): string {
  return name
    .replace(/^(Dr\.|Mr\.|Ms\.|Mrs\.|Prof\.)\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('') || 'U';
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (password === 'Rec@2026') {
    return 'New password cannot be the same as the temporary default password Rec@2026.';
  }
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include at least one special character.';
  return null;
}

export function generateTeamCode(existingCodes: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!existingCodes.has(code)) return code;
  }
  return 'DTI' + Date.now().toString(36).slice(-3).toUpperCase();
}

export function generateFinalProjectCode(existingProjectCodes: string[]): string {
  const year = '2027';
  const prefix = `DTI-${year}-`;
  let maxNum = 0;
  for (const code of existingProjectCodes) {
    if (code && code.startsWith(prefix)) {
      const n = parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}
