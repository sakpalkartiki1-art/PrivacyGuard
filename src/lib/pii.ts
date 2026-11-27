import type { DetectedEntity, DetectionRule, PseudonymEntry, SanitizationMode } from '../types/privacy';
import { BUILT_IN_RULES } from './pii/defaultRules';
import { detectPII, resolveOverlappingMatches, type DetectionOptions } from './pii/detector';
import { sanitizeText } from './pii/sanitizer';
import {
  computeLuhnCheckDigit,
  computeVerhoeffCheckDigit,
  detectCardNetwork,
  isSafeRegex,
  isValidIPv4,
  isValidLuhn,
  isValidVerhoeff,
  validateIndianPAN,
} from './pii/validators';

/**
 * Built-in regex patterns used by the local browser PII detection engine.
 */
export const PII_PATTERNS = {
  email: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
  phone: /(?<![\d.])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,5})[\s.-]?\d{3,5}[\s.-]?\d{3,5}(?:[\s.-]?\d{2,4})?(?![\d.])/g,
  ipv4: /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.])/g,
  pan: /(?<![A-Z0-9])[A-Z]{5}[0-9]{4}[A-Z](?![A-Z0-9])/g,
  aadhaar: /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g,
  creditCard: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
} as const;

export interface LocalScanOptions extends DetectionOptions {
  customRules?: DetectionRule[];
  disabledBuiltInCategories?: Array<DetectionRule['category']>;
}

/**
 * Scans raw text locally in the browser using built-in detectors (emails, phones,
 * IPv4 addresses, Indian PANs, Aadhaar-like 12-digit numbers, and Luhn-validated cards)
 * plus any optional custom regex rules, resolving overlapping matches deterministically.
 */
export function scanTextForPII(text: string, options: LocalScanOptions = {}): DetectedEntity[] {
  const disabled = new Set(options.disabledBuiltInCategories ?? []);
  const activeBuiltIns = BUILT_IN_RULES.map((rule) =>
    disabled.has(rule.category) ? { ...rule, enabled: false } : rule
  );
  const allRules = [...activeBuiltIns, ...(options.customRules ?? [])];

  return detectPII(text, allRules, {
    strictLuhnValidation: options.strictLuhnValidation,
    strictVerhoeffCheck: options.strictVerhoeffCheck,
  });
}

/**
 * Convenience helper to detect and sanitize text in a single local pass.
 */
export function sanitizeLocalText(
  text: string,
  mode: SanitizationMode = 'full_mask',
  options: LocalScanOptions & {
    pseudonymStore?: Map<string, PseudonymEntry>;
    maskTokenStyle?: 'brackets' | 'asterisks';
  } = {}
): {
  sanitizedText: string;
  entities: DetectedEntity[];
  pseudonymStore: Map<string, PseudonymEntry>;
} {
  const store = options.pseudonymStore ?? new Map<string, PseudonymEntry>();
  const allRules = [...BUILT_IN_RULES, ...(options.customRules ?? [])];
  const entities = scanTextForPII(text, options);
  const { sanitizedText, entitiesWithReplacements } = sanitizeText(
    text,
    entities,
    mode,
    store,
    allRules,
    options.maskTokenStyle
  );

  return {
    sanitizedText,
    entities: entitiesWithReplacements,
    pseudonymStore: store,
  };
}

export {
  BUILT_IN_RULES,
  computeLuhnCheckDigit,
  computeVerhoeffCheckDigit,
  detectCardNetwork,
  detectPII,
  isSafeRegex,
  isValidIPv4,
  isValidLuhn,
  isValidVerhoeff,
  resolveOverlappingMatches,
  sanitizeText,
  validateIndianPAN,
};
export type { DetectionOptions };
