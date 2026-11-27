import { diffWordsWithSpace } from 'diff';

export interface DiffLinePair {
  lineNumber: number;
  originalLine: string;
  sanitizedLine: string;
  hasChanges: boolean;
  segments: Array<{
    value: string;
    added?: boolean;
    removed?: boolean;
  }>;
}

export function buildInteractiveDiff(originalText: string, sanitizedText: string): DiffLinePair[] {
  const originalLines = originalText.split('\n');
  const sanitizedLines = sanitizedText.split('\n');
  const totalLines = Math.max(originalLines.length, sanitizedLines.length);

  const pairs: DiffLinePair[] = [];

  for (let i = 0; i < totalLines; i++) {
    const orig = originalLines[i] ?? '';
    const sani = sanitizedLines[i] ?? '';
    const hasChanges = orig !== sani;
    const segments = hasChanges
      ? diffWordsWithSpace(orig, sani).map((part) => ({
          value: part.value,
          added: part.added,
          removed: part.removed,
        }))
      : [{ value: orig }];

    pairs.push({
      lineNumber: i + 1,
      originalLine: orig,
      sanitizedLine: sani,
      hasChanges,
      segments,
    });
  }

  return pairs;
}
