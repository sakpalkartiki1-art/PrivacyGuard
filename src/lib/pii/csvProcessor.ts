import Papa from 'papaparse';
import type {
  CsvSanitizationResult,
  DetectedEntity,
  DetectionRule,
  PseudonymEntry,
  SanitizationMode,
} from '../../types/privacy';
import { detectPII, type DetectionOptions } from './detector';
import { sanitizeText } from './sanitizer';

export function sanitizeCsvContent(
  csvText: string,
  rules: DetectionRule[],
  mode: SanitizationMode,
  pseudonymStore: Map<string, PseudonymEntry>,
  options: DetectionOptions & {
    preserveHeaders?: boolean;
    maskTokenStyle?: 'brackets' | 'asterisks';
  } = {}
): CsvSanitizationResult {
  const parsed = Papa.parse<string[]>(csvText, {
    skipEmptyLines: 'greedy',
  });

  const rows = (parsed.data ?? []).map((row) => row.map((cell) => String(cell ?? '')));
  if (rows.length === 0) {
    return {
      headers: [],
      originalRows: [],
      sanitizedRows: [],
      sanitizedCsvText: '',
      totalEntities: 0,
      categoryCounts: {},
      columnEntityCounts: {},
      entities: [],
    };
  }

  const preserveHeaders = options.preserveHeaders !== false;
  const headers = preserveHeaders
    ? rows[0]
    : rows[0].map((_, idx) => `Column ${idx + 1}`);
  const bodyRows = preserveHeaders ? rows.slice(1) : rows;

  const sanitizedBodyRows: string[][] = [];
  const allEntities: DetectedEntity[] = [];
  const categoryCounts: Record<string, number> = {};
  const columnEntityCounts: Record<string, number> = {};

  headers.forEach((h) => {
    columnEntityCounts[h] = 0;
  });

  for (let rIdx = 0; rIdx < bodyRows.length; rIdx++) {
    const row = bodyRows[rIdx];
    const sanitizedRow: string[] = [];

    for (let cIdx = 0; cIdx < Math.max(headers.length, row.length); cIdx++) {
      const cellValue = row[cIdx] ?? '';
      const colName = headers[cIdx] || `Column ${cIdx + 1}`;
      const detected = detectPII(cellValue, rules, options);

      if (detected.length > 0) {
        const { sanitizedText, entitiesWithReplacements } = sanitizeText(
          cellValue,
          detected,
          mode,
          pseudonymStore,
          rules,
          options.maskTokenStyle
        );
        sanitizedRow.push(sanitizedText);

        for (const ent of entitiesWithReplacements) {
          allEntities.push({
            ...ent,
            id: `csv_r${rIdx}_c${cIdx}_${ent.id}`,
          });
          categoryCounts[ent.category] = (categoryCounts[ent.category] ?? 0) + 1;
          columnEntityCounts[colName] = (columnEntityCounts[colName] ?? 0) + 1;
        }
      } else {
        sanitizedRow.push(cellValue);
      }
    }

    sanitizedBodyRows.push(sanitizedRow);
  }

  const unparseRows = preserveHeaders ? [headers, ...sanitizedBodyRows] : sanitizedBodyRows;
  const sanitizedCsvText = Papa.unparse(unparseRows);

  return {
    headers,
    originalRows: bodyRows,
    sanitizedRows: sanitizedBodyRows,
    sanitizedCsvText,
    totalEntities: allEntities.length,
    categoryCounts,
    columnEntityCounts,
    entities: allEntities,
  };
}
