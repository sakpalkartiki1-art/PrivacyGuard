import { jsPDF } from 'jspdf';
import type { BuiltInCategory, DetectedEntity, SanitizationMode } from '../../types/privacy';
import { CATEGORY_META, MODE_LABELS } from './categoryStyles';

export interface ExportSanitizedPdfParams {
  sanitizedText: string;
  mode: SanitizationMode;
  entities: Array<Pick<DetectedEntity, 'category' | 'confidence' | 'replacement'>>;
  sourceLabel?: string;
  compress?: boolean;
}

function normalizePdfText(value: string): string {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '  ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/[\u2012\u2013]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '?');
}

function formatCategoryBreakdown(
  entities: Array<Pick<DetectedEntity, 'category'>>
): string {
  if (entities.length === 0) return 'None detected';
  const counts: Record<string, number> = {};
  for (const entity of entities) {
    counts[entity.category] = (counts[entity.category] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([cat, count]) => {
      const meta = CATEGORY_META[cat as BuiltInCategory];
      const label = meta ? meta.shortLabel : cat;
      return `${label}: ${count}`;
    })
    .join('  |  ');
}

export function createSanitizedPdf(params: ExportSanitizedPdfParams): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: params.compress ?? true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  const bottomMargin = 48;

  const normalizedBody = normalizePdfText(params.sanitizedText || '');
  const modeTitle = normalizePdfText(MODE_LABELS[params.mode]?.title ?? params.mode);
  const generatedUtc = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const safeSource = normalizePdfText(params.sourceLabel || 'Direct Text Input');
  const breakdown = normalizePdfText(formatCategoryBreakdown(params.entities));

  // Header accent bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 64, pageWidth, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('PrivacyGuard - Sanitized Document', margin, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Processed locally in your browser. All detected PII remains redacted in this export.',
    margin,
    47
  );

  // Summary metadata panel (zero raw PII)
  let cursorY = 86;
  const metaPadding = 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const breakdownLines = doc.splitTextToSize(
    `Breakdown: ${breakdown}`,
    contentWidth - metaPadding * 2
  ) as string[];
  const metaHeight = 56 + Math.max(1, breakdownLines.length) * 12;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, cursorY, contentWidth, metaHeight, 4, 4, 'FD');

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.text(`Mode: ${modeTitle}`, margin + metaPadding, cursorY + 18);
  doc.setFont('helvetica', 'normal');
  doc.text(`Exported: ${generatedUtc}`, margin + contentWidth * 0.52, cursorY + 18);

  doc.text(`Source: ${safeSource}`, margin + metaPadding, cursorY + 34);
  doc.text(
    `Entities Redacted: ${params.entities.length}  |  Length: ${normalizedBody.length} chars`,
    margin + contentWidth * 0.52,
    cursorY + 34
  );

  doc.setTextColor(71, 85, 105);
  let metaLineY = cursorY + 50;
  for (const line of breakdownLines) {
    doc.text(line, margin + metaPadding, metaLineY);
    metaLineY += 12;
  }

  cursorY += metaHeight + 22;

  // Section header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Sanitized Output', margin, cursorY);
  cursorY += 6;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 16;

  // Body text (monospaced, paginated)
  doc.setFont('courier', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  const lineHeight = 13.5;

  const rawLines = normalizedBody ? normalizedBody.split('\n') : ['(No sanitized content)'];

  for (const rawLine of rawLines) {
    const wrappedLines =
      rawLine.length === 0
        ? ['']
        : (doc.splitTextToSize(rawLine, contentWidth) as string[]);

    for (const wrappedLine of wrappedLines) {
      if (cursorY + lineHeight > pageHeight - bottomMargin) {
        doc.addPage();
        cursorY = 52;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text('PrivacyGuard - Sanitized Output (continued)', margin, 32);
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, 38, pageWidth - margin, 38);

        doc.setFont('courier', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
      }

      if (wrappedLine.length > 0) {
        doc.text(wrappedLine, margin, cursorY);
      }
      cursorY += lineHeight;
    }
  }

  // Page footers
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 34, pageWidth - margin, pageHeight - 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('PrivacyGuard | Client-Side Zero-PII Export', margin, pageHeight - 20);
    doc.text(`Page ${page} of ${totalPages}`, pageWidth - margin, pageHeight - 20, {
      align: 'right',
    });
  }

  return doc;
}

export function exportSanitizedPdf(params: ExportSanitizedPdfParams): void {
  const doc = createSanitizedPdf(params);
  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`privacyguard-sanitized-${stamp}.pdf`);
}
