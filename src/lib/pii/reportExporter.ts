import type { DetectedEntity, DetectionRule, SanitizationMode } from '../../types/privacy';

export interface PrivacySafeAuditReport {
  reportVersion: string;
  generatedAt: string;
  processingLocation: 'browser-local-only';
  sanitizationMode: SanitizationMode;
  documentMetrics: {
    originalCharacters: number;
    sanitizedCharacters: number;
    lineCount: number;
  };
  detectionSummary: {
    totalEntitiesDetected: number;
    countsByCategory: Record<string, number>;
    countsByConfidence: Record<string, number>;
    rulesEvaluatedCount: number;
    activeRuleNames: string[];
  };
  privacyGuarantee: string;
}

export function buildPrivacySafeReport(params: {
  originalText: string;
  sanitizedText: string;
  entities: DetectedEntity[];
  mode: SanitizationMode;
  rules: DetectionRule[];
}): PrivacySafeAuditReport {
  const countsByCategory: Record<string, number> = {};
  const countsByConfidence: Record<string, number> = {};

  for (const entity of params.entities) {
    countsByCategory[entity.category] = (countsByCategory[entity.category] ?? 0) + 1;
    countsByConfidence[entity.confidence] = (countsByConfidence[entity.confidence] ?? 0) + 1;
  }

  return {
    reportVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    processingLocation: 'browser-local-only',
    sanitizationMode: params.mode,
    documentMetrics: {
      originalCharacters: params.originalText.length,
      sanitizedCharacters: params.sanitizedText.length,
      lineCount: params.originalText ? params.originalText.split('\n').length : 0,
    },
    detectionSummary: {
      totalEntitiesDetected: params.entities.length,
      countsByCategory,
      countsByConfidence,
      rulesEvaluatedCount: params.rules.filter((r) => r.enabled).length,
      activeRuleNames: params.rules.filter((r) => r.enabled).map((r) => r.name),
    },
    privacyGuarantee:
      'This report contains zero raw PII, zero document snippets, and zero pseudonym mapping dictionaries.',
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
