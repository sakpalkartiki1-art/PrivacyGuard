const VERHOEFF_D: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

const PAN_ENTITY_CODES: Record<string, string> = {
  P: 'Individual',
  C: 'Company',
  H: 'Hindu Undivided Family',
  F: 'Partnership Firm',
  A: 'Association of Persons',
  T: 'Trust',
  B: 'Body of Individuals',
  L: 'Local Authority',
  J: 'Artificial Juridical Person',
  G: 'Government',
};

export function isValidLuhn(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits[i], 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

export function computeLuhnCheckDigit(partialDigits: string): string {
  const digits = partialDigits.replace(/\D/g, '');
  let sum = 0;
  let shouldDouble = true;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits[i], 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return String((10 - (sum % 10)) % 10);
}

export function detectCardNetwork(rawDigits: string): string {
  const digits = rawDigits.replace(/\D/g, '');
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'American Express';
  if (/^(60|6521|6522|81|82|508)/.test(digits)) return 'RuPay';
  if (/^6(?:011|5)/.test(digits)) return 'Discover';
  return 'Payment Card';
}

const VERHOEFF_INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

export function isValidVerhoeff(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length !== 12) return false;
  if (/^(\d)\1+$/.test(digits)) return false;

  let c = 0;
  const reversed = digits.split('').reverse().map((d) => parseInt(d, 10));
  for (let i = 0; i < reversed.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][reversed[i]]];
  }
  return c === 0;
}

export function computeVerhoeffCheckDigit(partialDigits: string): string {
  const digits = partialDigits.replace(/\D/g, '');
  let c = 0;
  const reversed = digits.split('').reverse().map((d) => parseInt(d, 10));
  for (let i = 0; i < reversed.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[(i + 1) % 8][reversed[i]]];
  }
  return String(VERHOEFF_INV[c]);
}

export function validateIndianPAN(rawPan: string): { validFormat: boolean; knownEntityType: string | null } {
  const normalized = rawPan.trim().toUpperCase();
  const validFormat = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalized);
  if (!validFormat) {
    return { validFormat: false, knownEntityType: null };
  }
  const fourthChar = normalized[3];
  return {
    validFormat: true,
    knownEntityType: PAN_ENTITY_CODES[fourthChar] ?? null,
  };
}

export function isValidIPv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    if (part.length > 1 && part.startsWith('0')) return false;
    const num = Number(part);
    return num >= 0 && num <= 255;
  });
}

export function isSafeRegex(pattern: string, flags = 'g'): { safe: boolean; error?: string } {
  if (!pattern || !pattern.trim()) {
    return { safe: false, error: 'Regex pattern cannot be empty.' };
  }
  if (pattern.length > 500) {
    return { safe: false, error: 'Regex pattern must be 500 characters or fewer.' };
  }

  const nestedQuantifierPattern = /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*?{]/;
  if (nestedQuantifierPattern.test(pattern)) {
    return {
      safe: false,
      error: 'Pattern contains nested quantifiers that could cause catastrophic backtracking.',
    };
  }

  try {
    const cleanFlags = Array.from(new Set((flags || 'g').replace(/[^gimsuy]/g, '').split(''))).join('');
    new RegExp(pattern, cleanFlags.includes('g') ? cleanFlags : `${cleanFlags}g`);
    return { safe: true };
  } catch (err) {
    return {
      safe: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression.',
    };
  }
}
