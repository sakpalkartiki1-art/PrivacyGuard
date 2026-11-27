export type BuiltInCategory =
  | 'email'
  | 'phone'
  | 'ipv4'
  | 'pan'
  | 'aadhaar'
  | 'credit_card'
  | 'custom';

export type SanitizationMode = 'full_mask' | 'partial_mask' | 'pseudonymize';

export type ConfidenceLevel = 'validated' | 'high' | 'medium';

export interface DetectionRule {
  id: string;
  name: string;
  description: string;
  category: BuiltInCategory;
  isBuiltIn: boolean;
  enabled: boolean;
  pattern: string;
  flags: string;
  maskLabel: string;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  defaultMode: SanitizationMode;
  strictLuhnValidation: boolean;
  strictVerhoeffCheck: boolean;
  preserveCsvHeaders: boolean;
  autoClearMappingsOnNewInput: boolean;
  maskTokenStyle: 'brackets' | 'asterisks';
  updatedAt: string;
}

export interface DetectedEntity {
  id: string;
  ruleId: string;
  ruleName: string;
  category: BuiltInCategory;
  start: number;
  end: number;
  value: string;
  confidence: ConfidenceLevel;
  validationDetail: string;
  replacement: string;
}

export interface PseudonymEntry {
  key: string;
  original: string;
  pseudonym: string;
  category: BuiltInCategory;
  occurrences: number;
}

export type ActivityAction =
  | 'sanitize_text'
  | 'upload_txt'
  | 'upload_csv'
  | 'bulk_sanitize'
  | 'bulk_export'
  | 'export_txt'
  | 'export_pdf'
  | 'export_csv'
  | 'export_report'
  | 'copy_output'
  | 'load_sample'
  | 'clear_mappings';

export interface LocalActivityEntry {
  id: string;
  timestamp: string;
  action: ActivityAction;
  sourceLabel: string;
  mode: SanitizationMode;
  totalEntities: number;
  categoryCounts: Record<string, number>;
  characterCount: number;
}

export interface CsvSanitizationResult {
  headers: string[];
  originalRows: string[][];
  sanitizedRows: string[][];
  sanitizedCsvText: string;
  totalEntities: number;
  categoryCounts: Record<string, number>;
  columnEntityCounts: Record<string, number>;
  entities: DetectedEntity[];
}

export interface SampleDataset {
  id: string;
  title: string;
  description: string;
  format: 'text' | 'csv';
  content: string;
}
