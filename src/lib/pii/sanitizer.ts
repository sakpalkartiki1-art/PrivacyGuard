import type {
  BuiltInCategory,
  DetectedEntity,
  DetectionRule,
  PseudonymEntry,
  SanitizationMode,
} from '../../types/privacy';
import { computeLuhnCheckDigit } from './validators';

const SYNTHETIC_NAMES = [
  'alex.mercer',
  'jordan.blake',
  'morgan.ellis',
  'taylor.quinn',
  'casey.rowan',
  'riley.sloan',
  'devon.harper',
  'avery.chen',
  'skyler.patel',
  'cameron.reid',
];

function getFullMaskReplacement(
  entity: DetectedEntity,
  ruleMap: Map<string, DetectionRule>,
  maskTokenStyle: 'brackets' | 'asterisks'
): string {
  if (maskTokenStyle === 'asterisks') {
    const len = Math.min(Math.max(entity.value.length, 4), 16);
    return '*'.repeat(len);
  }
  const rule = ruleMap.get(entity.ruleId);
  const label = rule?.maskLabel || `${entity.category.toUpperCase()}_REDACTED`;
  return `[${label}]`;
}

function getPartialMaskReplacement(entity: DetectedEntity): string {
  const val = entity.value;

  switch (entity.category) {
    case 'email': {
      const atIdx = val.indexOf('@');
      if (atIdx <= 0) return '***@***';
      const local = val.slice(0, atIdx);
      const domain = val.slice(atIdx);
      const visiblePrefix = local.length > 2 ? local.slice(0, 2) : local.slice(0, 1);
      return `${visiblePrefix}${'*'.repeat(Math.max(3, local.length - visiblePrefix.length))}${domain}`;
    }

    case 'phone': {
      const digits = val.replace(/\D/g, '');
      const lastFour = digits.slice(-4);
      const prefixMatch = val.match(/^(\+\d{1,3}[\s.-]?)/);
      const prefix = prefixMatch ? prefixMatch[1] : '';
      const maskedCount = Math.max(4, digits.length - 4 - (prefix ? prefix.replace(/\D/g, '').length : 0));
      return `${prefix}${'*'.repeat(maskedCount)}${lastFour}`;
    }

    case 'ipv4': {
      const parts = val.split('.');
      if (parts.length !== 4) return '***.***.***.***';
      return `${parts[0]}.${parts[1]}.***.***`;
    }

    case 'pan': {
      if (val.length !== 10) return '**********';
      return `${val.slice(0, 2)}******${val.slice(8)}`;
    }

    case 'aadhaar': {
      const digits = val.replace(/\D/g, '');
      const lastFour = digits.slice(-4);
      return `XXXX XXXX ${lastFour}`;
    }

    case 'credit_card': {
      const digits = val.replace(/\D/g, '');
      const lastFour = digits.slice(-4);
      return `**** **** **** ${lastFour}`;
    }

    case 'custom':
    default: {
      if (val.length <= 4) return '*'.repeat(val.length);
      if (val.length <= 8) return `${val[0]}${'*'.repeat(val.length - 2)}${val[val.length - 1]}`;
      return `${val.slice(0, 2)}${'*'.repeat(Math.min(12, val.length - 4))}${val.slice(-2)}`;
    }
  }
}

function normalizeForPseudonymKey(category: BuiltInCategory, value: string): string {
  switch (category) {
    case 'email':
    case 'pan':
      return `${category}:${value.trim().toLowerCase()}`;
    case 'phone':
    case 'aadhaar':
    case 'credit_card':
      return `${category}:${value.replace(/\D/g, '')}`;
    case 'ipv4':
      return `${category}:${value.trim()}`;
    default:
      return `${category}:${value.trim()}`;
  }
}

function generateSyntheticValue(
  category: BuiltInCategory,
  index: number,
  ruleMap: Map<string, DetectionRule>,
  ruleId: string
): string {
  const num = index + 1;
  const padded2 = String(num).padStart(2, '0');
  const padded4 = String(num).padStart(4, '0');

  switch (category) {
    case 'email': {
      const handle = SYNTHETIC_NAMES[index % SYNTHETIC_NAMES.length];
      const suffix = index >= SYNTHETIC_NAMES.length ? `.${Math.floor(index / SYNTHETIC_NAMES.length) + 1}` : '';
      return `${handle}${suffix}@example.org`;
    }
    case 'phone': {
      // Uses reserved North American 555-01XX range for synthetic privacy tokens
      const lineNum = String(100 + (num % 900)).padStart(4, '0');
      return `+1 (555) 010-${lineNum}`;
    }
    case 'ipv4': {
      // RFC 5737 TEST-NET-2 documentation block
      const octet = ((num - 1) % 250) + 1;
      return `198.51.100.${octet}`;
    }
    case 'pan': {
      const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      const lastChar = letters[index % letters.length];
      return `SYNTH${padded4}${lastChar}`;
    }
    case 'aadhaar': {
      return `9900 0000 ${padded4}`;
    }
    case 'credit_card': {
      const body15 = `40000000000${padded4}`;
      const checkDigit = computeLuhnCheckDigit(body15);
      return `4000 0000 000${padded4.slice(0, 1)} ${padded4.slice(1)}${checkDigit}`;
    }
    case 'custom':
    default: {
      const rule = ruleMap.get(ruleId);
      const prefix = (rule?.maskLabel || 'ALIAS').replace(/_REDACTED$/, '');
      return `${prefix}_${padded2}`;
    }
  }
}

export function sanitizeText(
  text: string,
  entities: DetectedEntity[],
  mode: SanitizationMode,
  pseudonymStore: Map<string, PseudonymEntry>,
  rules: DetectionRule[] = [],
  maskTokenStyle: 'brackets' | 'asterisks' = 'brackets'
): { sanitizedText: string; entitiesWithReplacements: DetectedEntity[] } {
  if (!text || entities.length === 0) {
    return { sanitizedText: text, entitiesWithReplacements: entities };
  }

  const ruleMap = new Map(rules.map((r) => [r.id, r]));

  // Count how many existing pseudonyms exist per category to assign clean sequential indices
  const categoryCounter = new Map<BuiltInCategory, number>();
  for (const entry of pseudonymStore.values()) {
    categoryCounter.set(entry.category, (categoryCounter.get(entry.category) ?? 0) + 1);
  }

  const entitiesWithReplacements: DetectedEntity[] = [];
  let cursor = 0;
  let output = '';

  for (const entity of entities) {
    output += text.slice(cursor, entity.start);

    let replacement = '';
    if (mode === 'full_mask') {
      replacement = getFullMaskReplacement(entity, ruleMap, maskTokenStyle);
    } else if (mode === 'partial_mask') {
      replacement = getPartialMaskReplacement(entity);
    } else {
      const key = normalizeForPseudonymKey(entity.category, entity.value);
      const existing = pseudonymStore.get(key);
      if (existing) {
        existing.occurrences += 1;
        replacement = existing.pseudonym;
      } else {
        const currentIndex = categoryCounter.get(entity.category) ?? 0;
        const synthetic = generateSyntheticValue(entity.category, currentIndex, ruleMap, entity.ruleId);
        categoryCounter.set(entity.category, currentIndex + 1);
        pseudonymStore.set(key, {
          key,
          original: entity.value,
          pseudonym: synthetic,
          category: entity.category,
          occurrences: 1,
        });
        replacement = synthetic;
      }
    }

    output += replacement;
    cursor = entity.end;

    entitiesWithReplacements.push({
      ...entity,
      replacement,
    });
  }

  output += text.slice(cursor);

  return {
    sanitizedText: output,
    entitiesWithReplacements,
  };
}
