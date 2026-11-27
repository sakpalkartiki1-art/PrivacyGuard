import type { BuiltInCategory, ConfidenceLevel, DetectedEntity, DetectionRule } from '../../types/privacy';
import {
  detectCardNetwork,
  isSafeRegex,
  isValidIPv4,
  isValidLuhn,
  isValidVerhoeff,
  validateIndianPAN,
} from './validators';

export interface DetectionOptions {
  strictLuhnValidation?: boolean;
  strictVerhoeffCheck?: boolean;
}

interface CandidateMatch {
  ruleId: string;
  ruleName: string;
  category: BuiltInCategory;
  start: number;
  end: number;
  value: string;
  confidence: ConfidenceLevel;
  validationDetail: string;
  priority: number;
}

const MAX_MATCHES_PER_RULE = 5000;

const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const CARD_REGEX = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const PAN_REGEX = /(?<![A-Z0-9])[A-Z]{5}[0-9]{4}[A-Z](?![A-Z0-9])/g;
const AADHAAR_REGEX = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g;
const IPV4_REGEX = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\d.])/g;
const PHONE_REGEX = /(?<![\d.])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,5})[\s.-]?\d{3,5}[\s.-]?\d{3,5}(?:[\s.-]?\d{2,4})?(?![\d.])/g;

function runRegexWithGuard(
  regex: RegExp,
  text: string,
  onMatch: (match: RegExpExecArray) => void
): void {
  regex.lastIndex = 0;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[0].length === 0) {
      regex.lastIndex += 1;
      continue;
    }
    onMatch(match);
    count += 1;
    if (count >= MAX_MATCHES_PER_RULE) break;
  }
}

function isLikelyDateOrNonPhone(raw: string): boolean {
  const trimmed = raw.trim();
  // Reject ISO dates (YYYY-MM-DD) or DD/MM/YYYY-like dates
  if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(trimmed)) return true;
  if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{4}$/.test(trimmed)) return true;
  // Reject IPv4 shapes
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(trimmed)) return true;
  const digits = trimmed.replace(/\D/g, '');
  // Standard phone numbers have 10 to 15 digits
  if (digits.length < 10 || digits.length > 15) return true;
  // Reject repeated digits (e.g. 0000000000)
  if (/^(\d)\1+$/.test(digits)) return true;
  return false;
}

function detectBuiltInCategory(
  text: string,
  rule: DetectionRule,
  options: DetectionOptions
): CandidateMatch[] {
  const results: CandidateMatch[] = [];

  switch (rule.category) {
    case 'credit_card': {
      const strictLuhn = options.strictLuhnValidation !== false;
      runRegexWithGuard(CARD_REGEX, text, (m) => {
        const value = m[0];
        const digits = value.replace(/\D/g, '');
        if (digits.length < 13 || digits.length > 19) return;
        const luhnOk = isValidLuhn(digits);
        if (strictLuhn && !luhnOk) return;
        const network = detectCardNetwork(digits);
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: 'credit_card',
          start: m.index,
          end: m.index + value.length,
          value,
          confidence: luhnOk ? 'validated' : 'medium',
          validationDetail: luhnOk
            ? `Luhn checksum passed (${network})`
            : `Numeric card candidate (${digits.length} digits)`,
          priority: rule.priority,
        });
      });
      break;
    }

    case 'email': {
      runRegexWithGuard(EMAIL_REGEX, text, (m) => {
        const value = m[0];
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: 'email',
          start: m.index,
          end: m.index + value.length,
          value,
          confidence: 'validated',
          validationDetail: 'RFC-compliant email syntax',
          priority: rule.priority,
        });
      });
      break;
    }

    case 'pan': {
      runRegexWithGuard(PAN_REGEX, text, (m) => {
        const value = m[0];
        const { validFormat, knownEntityType } = validateIndianPAN(value);
        if (!validFormat) return;
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: 'pan',
          start: m.index,
          end: m.index + value.length,
          value,
          confidence: knownEntityType ? 'validated' : 'high',
          validationDetail: knownEntityType
            ? `PAN format valid · Entity: ${knownEntityType}`
            : 'PAN 10-character alphanumeric pattern',
          priority: rule.priority,
        });
      });
      break;
    }

    case 'aadhaar': {
      const strictVerhoeff = options.strictVerhoeffCheck === true;
      runRegexWithGuard(AADHAAR_REGEX, text, (m) => {
        const value = m[0];
        const digits = value.replace(/\D/g, '');
        if (digits.length !== 12) return;
        if (/^(\d)\1+$/.test(digits)) return;
        const verhoeffOk = isValidVerhoeff(digits);
        const startsValid = /^[2-9]/.test(digits);
        if (strictVerhoeff && (!verhoeffOk || !startsValid)) return;
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: 'aadhaar',
          start: m.index,
          end: m.index + value.length,
          value,
          confidence: verhoeffOk && startsValid ? 'validated' : startsValid ? 'high' : 'medium',
          validationDetail: verhoeffOk
            ? 'Verhoeff checksum passed'
            : startsValid
              ? '12-digit Aadhaar-like format'
              : '12-digit numeric candidate',
          priority: rule.priority,
        });
      });
      break;
    }

    case 'phone': {
      runRegexWithGuard(PHONE_REGEX, text, (m) => {
        const value = m[0].trim();
        if (isLikelyDateOrNonPhone(value)) return;
        const digits = value.replace(/\D/g, '');
        // Avoid matching pure unformatted 12-digit Aadhaar-like numbers without + prefix
        if (!value.startsWith('+') && digits.length === 12 && !/[()-]/.test(value)) {
          return;
        }
        const startOffset = m[0].indexOf(value);
        const start = m.index + Math.max(0, startOffset);
        const hasCountryCode = value.startsWith('+');
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: 'phone',
          start,
          end: start + value.length,
          value,
          confidence: hasCountryCode ? 'high' : 'medium',
          validationDetail: hasCountryCode
            ? `International phone format (${digits.length} digits)`
            : `Local/national phone format (${digits.length} digits)`,
          priority: rule.priority,
        });
      });
      break;
    }

    case 'ipv4': {
      runRegexWithGuard(IPV4_REGEX, text, (m) => {
        const value = m[0];
        if (!isValidIPv4(value)) return;
        // Skip semantic version prefixes like v1.2.3.4
        const prevChar = m.index > 0 ? text[m.index - 1] : '';
        if (prevChar === 'v' || prevChar === 'V') return;
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: 'ipv4',
          start: m.index,
          end: m.index + value.length,
          value,
          confidence: 'validated',
          validationDetail: 'Valid 4-octet IPv4 address (0–255)',
          priority: rule.priority,
        });
      });
      break;
    }

    case 'custom':
    default: {
      const check = isSafeRegex(rule.pattern, rule.flags);
      if (!check.safe) return results;
      const flags = rule.flags.includes('g') ? rule.flags : `${rule.flags}g`;
      const regex = new RegExp(rule.pattern, flags);
      runRegexWithGuard(regex, text, (m) => {
        const value = m[0];
        results.push({
          ruleId: rule.id,
          ruleName: rule.name,
          category: 'custom',
          start: m.index,
          end: m.index + value.length,
          value,
          confidence: 'high',
          validationDetail: `Matched custom rule "${rule.name}"`,
          priority: rule.priority,
        });
      });
      break;
    }
  }

  return results;
}

export function resolveOverlappingMatches(candidates: CandidateMatch[]): CandidateMatch[] {
  if (candidates.length === 0) return [];

  // Sort by highest priority first, then longer span, then earlier start
  const ranked = [...candidates].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    const lenDiff = (b.end - b.start) - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return a.start - b.start;
  });

  const selected: CandidateMatch[] = [];
  for (const candidate of ranked) {
    const overlaps = selected.some(
      (existing) => candidate.start < existing.end && candidate.end > existing.start
    );
    if (!overlaps) {
      selected.push(candidate);
    }
  }

  // Return sorted in document reading order
  return selected.sort((a, b) => a.start - b.start);
}

export function detectPII(
  text: string,
  rules: DetectionRule[],
  options: DetectionOptions = {}
): DetectedEntity[] {
  if (!text) return [];

  const activeRules = rules.filter((r) => r.enabled);
  const allCandidates: CandidateMatch[] = [];

  for (const rule of activeRules) {
    const matches = detectBuiltInCategory(text, rule, options);
    allCandidates.push(...matches);
  }

  const resolved = resolveOverlappingMatches(allCandidates);

  return resolved.map((item, idx) => ({
    id: `ent_${idx}_${item.start}_${item.end}`,
    ruleId: item.ruleId,
    ruleName: item.ruleName,
    category: item.category,
    start: item.start,
    end: item.end,
    value: item.value,
    confidence: item.confidence,
    validationDetail: item.validationDetail,
    replacement: '',
  }));
}
