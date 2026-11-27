import { describe, expect, it } from 'vitest';
import { BUILT_IN_RULES } from '../defaultRules';
import { detectPII } from '../detector';
import { sanitizeText } from '../sanitizer';
import { sanitizeCsvContent } from '../csvProcessor';
import { buildPrivacySafeReport } from '../reportExporter';
import { createSanitizedPdf } from '../pdfExporter';
import { getSanitizedFilename, inferFileFormat, processBatchFile } from '../batchProcessor';
import type { PseudonymEntry } from '../../../types/privacy';

describe('Sanitization Modes', () => {
  const sample = 'Contact alice@company.com or alice@company.com and card 4532 0151 1283 0366.';

  it('performs full masking with bracket labels', () => {
    const entities = detectPII(sample, BUILT_IN_RULES);
    const store = new Map<string, PseudonymEntry>();
    const { sanitizedText } = sanitizeText(sample, entities, 'full_mask', store, BUILT_IN_RULES, 'brackets');

    expect(sanitizedText).toContain('[EMAIL_REDACTED]');
    expect(sanitizedText).toContain('[CARD_REDACTED]');
    expect(sanitizedText).not.toContain('alice@company.com');
    expect(sanitizedText).not.toContain('4532');
  });

  it('performs partial masking preserving minimal context', () => {
    const entities = detectPII(sample, BUILT_IN_RULES);
    const store = new Map<string, PseudonymEntry>();
    const { sanitizedText } = sanitizeText(sample, entities, 'partial_mask', store, BUILT_IN_RULES);

    expect(sanitizedText).toContain('al***@company.com');
    expect(sanitizedText).toContain('**** **** **** 0366');
  });

  it('performs consistent session pseudonymization across repeated occurrences', () => {
    const entities = detectPII(sample, BUILT_IN_RULES);
    const store = new Map<string, PseudonymEntry>();
    const { sanitizedText } = sanitizeText(sample, entities, 'pseudonymize', store, BUILT_IN_RULES);

    expect(sanitizedText).not.toContain('alice@company.com');
    const emailEntry = Array.from(store.values()).find((e) => e.category === 'email');
    expect(emailEntry).toBeDefined();
    expect(emailEntry?.occurrences).toBe(2);

    const occurrences = sanitizedText.split(emailEntry!.pseudonym).length - 1;
    expect(occurrences).toBe(2);
  });

  it('sanitizes CSV cells while preserving header row', () => {
    const csv = 'Name,Email,PAN\nAnanya,ananya@example.com,ABCPK4829M';
    const store = new Map<string, PseudonymEntry>();
    const result = sanitizeCsvContent(csv, BUILT_IN_RULES, 'full_mask', store, {
      preserveHeaders: true,
    });

    expect(result.headers).toEqual(['Name', 'Email', 'PAN']);
    expect(result.sanitizedRows[0]).toEqual(['Ananya', '[EMAIL_REDACTED]', '[PAN_REDACTED]']);
    expect(result.totalEntities).toBe(2);
  });

  it('generates audit reports with zero raw PII values', () => {
    const entities = detectPII(sample, BUILT_IN_RULES);
    const store = new Map<string, PseudonymEntry>();
    const { sanitizedText, entitiesWithReplacements } = sanitizeText(
      sample,
      entities,
      'full_mask',
      store,
      BUILT_IN_RULES
    );

    const report = buildPrivacySafeReport({
      originalText: sample,
      sanitizedText,
      entities: entitiesWithReplacements,
      mode: 'full_mask',
      rules: BUILT_IN_RULES,
    });

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('alice@company.com');
    expect(serialized).not.toContain('4532');
    expect(report.detectionSummary.totalEntitiesDetected).toBe(3);
  });

  it('exports a valid multi-page sanitized PDF containing redacted tokens and zero raw PII', () => {
    const entities = detectPII(sample, BUILT_IN_RULES);
    const store = new Map<string, PseudonymEntry>();
    const { sanitizedText, entitiesWithReplacements } = sanitizeText(
      sample,
      entities,
      'full_mask',
      store,
      BUILT_IN_RULES,
      'brackets'
    );

    const doc = createSanitizedPdf({
      sanitizedText,
      mode: 'full_mask',
      entities: entitiesWithReplacements,
      sourceLabel: 'Direct Text Input',
      compress: false,
    });

    const rawPdf = doc.output();
    expect(rawPdf.startsWith('%PDF-')).toBe(true);
    expect(rawPdf).toContain('[EMAIL_REDACTED]');
    expect(rawPdf).toContain('[CARD_REDACTED]');
    expect(rawPdf).not.toContain('alice@company.com');
    expect(rawPdf).not.toContain('4532 0151 1283 0366');

    const longBody = Array.from({ length: 120 }, (_, i) => `Line ${i + 1}: ${sanitizedText}`).join('\n');
    const multiPageDoc = createSanitizedPdf({
      sanitizedText: longBody,
      mode: 'full_mask',
      entities: entitiesWithReplacements,
      compress: false,
    });
    expect(multiPageDoc.getNumberOfPages()).toBeGreaterThan(1);
    expect(multiPageDoc.output()).not.toContain('alice@company.com');
  });

  it('infers supported file formats and builds safe sanitized output filenames', () => {
    expect(inferFileFormat('customers.csv', 'text/csv')).toBe('csv');
    expect(inferFileFormat('support_logs.txt', 'text/plain')).toBe('text');
    expect(inferFileFormat('audit.log', '')).toBe('text');
    expect(inferFileFormat('notes.md', '')).toBe('text');
    expect(inferFileFormat('archive.zip', 'application/zip')).toBeNull();

    expect(getSanitizedFilename('customer list.csv', 'csv')).toBe('customer-list.sanitized.csv');
    expect(getSanitizedFilename('ticket_01.txt', 'text')).toBe('ticket_01.sanitized.txt');
  });

  it('processes multiple TXT and CSV files concurrently while keeping pseudonyms consistent across files', async () => {
    const store = new Map<string, PseudonymEntry>();
    const options = {
      strictLuhnValidation: true,
      strictVerhoeffCheck: true,
      preserveCsvHeaders: true,
      maskTokenStyle: 'brackets' as const,
    };

    const txtResult = await processBatchFile(
      {
        id: 'file-1',
        name: 'ticket.txt',
        format: 'text',
        sizeBytes: 64,
        content: 'Customer email is priya@acme.in and PAN is ABCPK4829M.',
      },
      BUILT_IN_RULES,
      'pseudonymize',
      store,
      options
    );

    const csvResult = await processBatchFile(
      {
        id: 'file-2',
        name: 'customers.csv',
        format: 'csv',
        sizeBytes: 72,
        content: 'Name,Email,Phone\nPriya,priya@acme.in,9876543210',
      },
      BUILT_IN_RULES,
      'pseudonymize',
      store,
      options
    );

    expect(txtResult.entities.length).toBe(2);
    expect(csvResult.entities.length).toBe(2);
    expect(csvResult.csvResult?.headers).toEqual(['Name', 'Email', 'Phone']);
    expect(txtResult.sanitizedText).not.toContain('priya@acme.in');
    expect(txtResult.sanitizedText).not.toContain('ABCPK4829M');
    expect(csvResult.sanitizedText).not.toContain('priya@acme.in');
    expect(csvResult.sanitizedText).not.toContain('9876543210');

    const priyaEntry = Array.from(store.values()).find((e) => e.original === 'priya@acme.in');
    expect(priyaEntry).toBeDefined();
    expect(priyaEntry?.occurrences).toBe(2);
    expect(txtResult.sanitizedText).toContain(priyaEntry!.pseudonym);
    expect(csvResult.sanitizedText).toContain(priyaEntry!.pseudonym);
  });
});
