import type { BuiltInCategory, ConfidenceLevel, SanitizationMode } from '../../types/privacy';

export interface CategoryMeta {
  label: string;
  shortLabel: string;
  highlightClass: string;
  dotColorClass: string;
  textAccentClass: string;
}

export const CATEGORY_META: Record<BuiltInCategory, CategoryMeta> = {
  email: {
    label: 'Email Address',
    shortLabel: 'Email',
    highlightClass:
      'bg-sky-50 text-sky-900 border-b-2 border-sky-500 dark:bg-sky-950/70 dark:text-sky-200 dark:border-sky-400',
    dotColorClass: 'bg-sky-600 dark:bg-sky-400',
    textAccentClass: 'text-sky-700 dark:text-sky-300',
  },
  phone: {
    label: 'Phone Number',
    shortLabel: 'Phone',
    highlightClass:
      'bg-indigo-50 text-indigo-900 border-b-2 border-indigo-500 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-400',
    dotColorClass: 'bg-indigo-600 dark:bg-indigo-400',
    textAccentClass: 'text-indigo-700 dark:text-indigo-300',
  },
  ipv4: {
    label: 'IPv4 Address',
    shortLabel: 'IPv4',
    highlightClass:
      'bg-teal-50 text-teal-900 border-b-2 border-teal-500 dark:bg-teal-950/70 dark:text-teal-200 dark:border-teal-400',
    dotColorClass: 'bg-teal-600 dark:bg-teal-400',
    textAccentClass: 'text-teal-700 dark:text-teal-300',
  },
  pan: {
    label: 'Indian PAN',
    shortLabel: 'PAN',
    highlightClass:
      'bg-amber-50 text-amber-950 border-b-2 border-amber-500 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-400',
    dotColorClass: 'bg-amber-600 dark:bg-amber-400',
    textAccentClass: 'text-amber-800 dark:text-amber-300',
  },
  aadhaar: {
    label: 'Aadhaar-Like ID',
    shortLabel: 'Aadhaar',
    highlightClass:
      'bg-orange-50 text-orange-950 border-b-2 border-orange-500 dark:bg-orange-950/70 dark:text-orange-200 dark:border-orange-400',
    dotColorClass: 'bg-orange-600 dark:bg-orange-400',
    textAccentClass: 'text-orange-800 dark:text-orange-300',
  },
  credit_card: {
    label: 'Payment Card',
    shortLabel: 'Card',
    highlightClass:
      'bg-rose-50 text-rose-950 border-b-2 border-rose-500 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-400',
    dotColorClass: 'bg-rose-600 dark:bg-rose-400',
    textAccentClass: 'text-rose-800 dark:text-rose-300',
  },
  custom: {
    label: 'Custom Pattern',
    shortLabel: 'Custom',
    highlightClass:
      'bg-emerald-50 text-emerald-950 border-b-2 border-emerald-500 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-400',
    dotColorClass: 'bg-emerald-600 dark:bg-emerald-400',
    textAccentClass: 'text-emerald-800 dark:text-emerald-300',
  },
};

export const MODE_LABELS: Record<SanitizationMode, { title: string; subtitle: string }> = {
  full_mask: {
    title: 'Full Masking',
    subtitle: 'Replaces sensitive values completely with standardized redaction tokens.',
  },
  partial_mask: {
    title: 'Partial Masking',
    subtitle: 'Preserves minimal non-sensitive context such as domain or last 4 digits.',
  },
  pseudonymize: {
    title: 'Consistent Pseudonymization',
    subtitle: 'Maps identical values to consistent synthetic tokens for this browser session only.',
  },
};

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, { label: string; textClass: string }> = {
  validated: {
    label: 'Checksum / Syntax Verified',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  },
  high: {
    label: 'High Confidence Pattern',
    textClass: 'text-sky-700 dark:text-sky-400',
  },
  medium: {
    label: 'Candidate Pattern Match',
    textClass: 'text-amber-700 dark:text-amber-400',
  },
};
