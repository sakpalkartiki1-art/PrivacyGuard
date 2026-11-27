import { describe, expect, it } from 'vitest';
import { BUILT_IN_RULES } from '../defaultRules';
import { detectPII } from '../detector';
import { scanTextForPII, sanitizeLocalText } from '../../pii';
import { computeVerhoeffCheckDigit, isValidIPv4, isValidLuhn, isValidVerhoeff, isSafeRegex } from '../validators';
import type { DetectionRule } from '../../../types/privacy';

describe('PII Validators', () => {
  it('validates credit card numbers with the Luhn algorithm', () => {
    expect(isValidLuhn('4532015112830366')).toBe(true);
    expect(isValidLuhn('5425233430109903')).toBe(true);
    expect(isValidLuhn('4532015112830367')).toBe(false);
    expect(isValidLuhn('0000000000000000')).toBe(false);
  });

  it('validates IPv4 octets strictly between 0 and 255', () => {
    expect(isValidIPv4('192.168.1.42')).toBe(true);
    expect(isValidIPv4('255.255.255.0')).toBe(true);
    expect(isValidIPv4('256.10.1.1')).toBe(false);
    expect(isValidIPv4('192.168.01.1')).toBe(false);
  });

  it('rejects catastrophic backtracking regex patterns', () => {
    expect(isSafeRegex('(a+)+').safe).toBe(false);
    expect(isSafeRegex('\\bEMP-\\d{5}\\b').safe).toBe(true);
  });

  it('computes Verhoeff checksum on 12-digit numbers', () => {
    const checkDigit = computeVerhoeffCheckDigit('23456789012');
    const validNumber = `23456789012${checkDigit}`;
    const tamperedDigit = String((Number(checkDigit) + 1) % 10);
    const invalidNumber = `23456789012${tamperedDigit}`;

    expect(isValidVerhoeff(validNumber)).toBe(true);
    expect(isValidVerhoeff(invalidNumber)).toBe(false);
  });
});

describe('PII Detection Engine', () => {
  it('detects emails, phones, IPv4s, Indian PANs, Aadhaar-like numbers, and Luhn-valid cards', () => {
    const text = [
      'Email: priya.sharma@acme.in',
      'Phone: +91 98765 43210',
      'IP: 192.168.10.25',
      'PAN: ABCPK4829M',
      'Aadhaar: 2345 6789 0123',
      'Valid Card: 4532 0151 1283 0366',
      'Invalid Card: 4532 0151 1283 0367',
    ].join('\n');

    const entities = detectPII(text, BUILT_IN_RULES, { strictLuhnValidation: true });
    const categories = entities.map((e) => e.category);

    expect(categories).toContain('email');
    expect(categories).toContain('phone');
    expect(categories).toContain('ipv4');
    expect(categories).toContain('pan');
    expect(categories).toContain('aadhaar');
    expect(categories).toContain('credit_card');

    const cardMatches = entities.filter((e) => e.category === 'credit_card');
    expect(cardMatches).toHaveLength(1);
    expect(cardMatches[0].value).toBe('4532 0151 1283 0366');
    expect(cardMatches[0].confidence).toBe('validated');
  });

  it('ignores dates and semantic version strings', () => {
    const text = 'Release v1.2.3.4 deployed on 2026-11-26 at 10.0.0.1';
    const entities = detectPII(text, BUILT_IN_RULES);

    expect(entities).toHaveLength(1);
    expect(entities[0].category).toBe('ipv4');
    expect(entities[0].value).toBe('10.0.0.1');
  });

  it('applies custom regex rules and resolves overlapping matches by priority', () => {
    const customRule: DetectionRule = {
      id: 'rule_custom_emp',
      name: 'Employee Code',
      description: 'Internal ID',
      category: 'custom',
      isBuiltIn: false,
      enabled: true,
      pattern: '\\bEMP-\\d{5}\\b',
      flags: 'g',
      maskLabel: 'EMP_REDACTED',
      priority: 80,
      createdAt: '',
      updatedAt: '',
    };

    const text = 'Assigned to EMP-48291 (ops@company.io)';
    const entities = detectPII(text, [...BUILT_IN_RULES, customRule]);
    expect(entities.map((e) => e.category)).toEqual(['custom', 'email']);
  });

  it('exposes scanTextForPII and sanitizeLocalText via src/lib/pii.ts', () => {
    const input = 'User: dev@example.com | IP: 10.20.30.40 | PAN: ABCPK4829M';
    const found = scanTextForPII(input);
    expect(found.map((e) => e.category)).toEqual(['email', 'ipv4', 'pan']);

    const { sanitizedText, entities } = sanitizeLocalText(input, 'partial_mask');
    expect(entities).toHaveLength(3);
    expect(sanitizedText).toContain('de*@example.com'.replace('de*', 'de***'));
    expect(sanitizedText).toContain('10.20.***.***');
    expect(sanitizedText).toContain('AB******9M');
  });
});
