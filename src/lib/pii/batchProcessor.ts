import type {
  CsvSanitizationResult,
  DetectedEntity,
  DetectionRule,
  PseudonymEntry,
  SanitizationMode,
} from '../../types/privacy';
import { sanitizeCsvContent } from './csvProcessor';
import { sanitizeText } from './sanitizer';
import { detectPIIAsync } from './workerClient';

export interface BatchInputFile {
  id: string;
  name: string;
  format: 'text' | 'csv';
  sizeBytes: number;
  content: string;
}

export interface BatchProcessedFile extends BatchInputFile {
  sanitizedText: string;
  entities: DetectedEntity[];
  csvResult: CsvSanitizationResult | null;
  validatedCount: number;
  categoryCounts: Record<string, number>;
  usedWorker: boolean;
}

export interface BatchProcessingOptions {
  strictLuhnValidation: boolean;
  strictVerhoeffCheck: boolean;
  preserveCsvHeaders: boolean;
  maskTokenStyle: 'brackets' | 'asterisks';
}

export function inferFileFormat(fileName: string, mimeType = ''): 'text' | 'csv' | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || mimeType.includes('csv')) return 'csv';
  if (lower.endsWith('.txt') || lower.endsWith('.log') || lower.endsWith('.md') || mimeType.startsWith('text/')) {
    return 'text';
  }
  return null;
}

export function getSanitizedFilename(originalName: string, format: 'text' | 'csv'): string {
  const ext = format === 'csv' ? '.csv' : '.txt';
  const dotIdx = originalName.lastIndexOf('.');
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const safeBase = base.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'document';
  return `${safeBase}.sanitized${ext}`;
}

export async function processBatchFile(
  file: BatchInputFile,
  rules: DetectionRule[],
  mode: SanitizationMode,
  pseudonymStore: Map<string, PseudonymEntry>,
  options: BatchProcessingOptions
): Promise<BatchProcessedFile> {
  if (file.format === 'csv') {
    const csvResult = sanitizeCsvContent(file.content, rules, mode, pseudonymStore, {
      strictLuhnValidation: options.strictLuhnValidation,
      strictVerhoeffCheck: options.strictVerhoeffCheck,
      preserveHeaders: options.preserveCsvHeaders,
      maskTokenStyle: options.maskTokenStyle,
    });
    const validatedCount = csvResult.entities.filter((e) => e.confidence === 'validated').length;
    return {
      ...file,
      sanitizedText: csvResult.sanitizedCsvText,
      entities: csvResult.entities,
      csvResult,
      validatedCount,
      categoryCounts: csvResult.categoryCounts,
      usedWorker: false,
    };
  }

  const { entities, processedViaWorker } = await detectPIIAsync(file.content, rules, {
    strictLuhnValidation: options.strictLuhnValidation,
    strictVerhoeffCheck: options.strictVerhoeffCheck,
  });

  const { sanitizedText, entitiesWithReplacements } = sanitizeText(
    file.content,
    entities,
    mode,
    pseudonymStore,
    rules,
    options.maskTokenStyle
  );

  const categoryCounts: Record<string, number> = {};
  let validatedCount = 0;
  for (const ent of entitiesWithReplacements) {
    categoryCounts[ent.category] = (categoryCounts[ent.category] ?? 0) + 1;
    if (ent.confidence === 'validated') validatedCount += 1;
  }

  return {
    ...file,
    sanitizedText,
    entities: entitiesWithReplacements,
    csvResult: null,
    validatedCount,
    categoryCounts,
    usedWorker: processedViaWorker,
  };
}
