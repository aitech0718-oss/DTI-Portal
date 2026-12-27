import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export interface ExportColumn {
  header: string;
  key: string;
}

export function exportToExcel(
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
