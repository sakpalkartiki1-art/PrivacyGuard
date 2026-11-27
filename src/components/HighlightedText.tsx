import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DetectedEntity } from '../types/privacy';
import { CATEGORY_META, CONFIDENCE_LABELS } from '../lib/pii/categoryStyles';

export interface SearchSpan {
  start: number;
  end: number;
  index: number;
}

export function findSearchMatches(
  text: string,
  query: string,
  caseSensitive = false
): SearchSpan[] {
  const trimmed = query;
  if (!text || !trimmed) return [];

  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? trimmed : trimmed.toLowerCase();
  if (!needle) return [];

  const matches: SearchSpan[] = [];
  let pos = 0;
  let idx = 0;
  while (pos <= haystack.length - needle.length && matches.length < 2000) {
    const found = haystack.indexOf(needle, pos);
    if (found === -1) break;
    matches.push({ start: found, end: found + needle.length, index: idx });
    idx += 1;
    pos = found + Math.max(1, needle.length);
  }
  return matches;
}

function renderTextWithSearchMarks(
  sliceText: string,
  sliceStartOffset: number,
  searchMatches: SearchSpan[],
  activeMatchIndex: number,
  activeMarkRef: React.RefObject<HTMLElement | null>
): React.ReactNode {
  if (searchMatches.length === 0) return sliceText;

  const sliceEnd = sliceStartOffset + sliceText.length;
  const overlapping = searchMatches.filter(
    (m) => m.start < sliceEnd && m.end > sliceStartOffset
  );

  if (overlapping.length === 0) return sliceText;

  const nodes: React.ReactNode[] = [];
  let localCursor = 0;

  for (const m of overlapping) {
    const relStart = Math.max(0, m.start - sliceStartOffset);
    const relEnd = Math.min(sliceText.length, m.end - sliceStartOffset);
    if (relStart > localCursor) {
      nodes.push(sliceText.slice(localCursor, relStart));
    }
    const isActive = m.index === activeMatchIndex;
    nodes.push(
      <mark
        key={`srch_${m.index}_${relStart}`}
        ref={isActive && m.start >= sliceStartOffset ? (el) => {
          if (el) activeMarkRef.current = el;
        } : undefined}
        className={`rounded-xs px-0.5 font-semibold ${
          isActive
            ? 'bg-amber-300 text-slate-950 ring-2 ring-amber-400 dark:bg-amber-400 dark:text-slate-950'
            : 'bg-amber-200/80 text-slate-950 dark:bg-amber-500/40 dark:text-amber-100'
        }`}
      >
        {sliceText.slice(relStart, relEnd)}
      </mark>
    );
    localCursor = relEnd;
  }

  if (localCursor < sliceText.length) {
    nodes.push(sliceText.slice(localCursor));
  }

  return nodes;
}

interface HighlightedTextProps {
  text: string;
  entities: DetectedEntity[];
  activeCategoryFilter: string;
  searchQuery?: string;
  caseSensitive?: boolean;
  activeMatchIndex?: number;
  tone?: 'default' | 'original';
}

export function HighlightedText({
  text,
  entities,
  activeCategoryFilter,
  searchQuery = '',
  caseSensitive = false,
  activeMatchIndex = 0,
  tone = 'default',
}: HighlightedTextProps) {
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const activeMarkRef = useRef<HTMLElement | null>(null);

  const visibleEntities = useMemo(() => {
    if (activeCategoryFilter === 'all') return entities;
    return entities.filter((e) => e.category === activeCategoryFilter);
  }, [entities, activeCategoryFilter]);

  const searchMatches = useMemo(
    () => findSearchMatches(text, searchQuery, caseSensitive),
    [text, searchQuery, caseSensitive]
  );

  useEffect(() => {
    if (searchQuery && activeMarkRef.current && typeof activeMarkRef.current.scrollIntoView === 'function') {
      activeMarkRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchQuery, activeMatchIndex, searchMatches.length]);

  const selectedEntity = useMemo(
    () => visibleEntities.find((e) => e.id === selectedEntityId) ?? visibleEntities[0] ?? null,
    [visibleEntities, selectedEntityId]
  );

  const segments = useMemo(() => {
    const out: Array<
      | { type: 'text'; start: number; content: string }
      | { type: 'entity'; entity: DetectedEntity }
    > = [];
    let cursor = 0;

    for (const ent of visibleEntities) {
      if (ent.start > cursor) {
        out.push({ type: 'text', start: cursor, content: text.slice(cursor, ent.start) });
      }
      out.push({ type: 'entity', entity: ent });
      cursor = ent.end;
    }

    if (cursor < text.length) {
      out.push({ type: 'text', start: cursor, content: text.slice(cursor) });
    }

    return out;
  }, [text, visibleEntities]);

  const isOriginalTone = tone === 'original';

  if (!text) {
    return (
      <div
        className={`flex min-h-[240px] items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm ${
          isOriginalTone
            ? 'border-rose-200 bg-rose-50/75 text-rose-800/80 dark:border-rose-900/45 dark:bg-[#170C10] dark:text-rose-200/75'
            : 'border-slate-200 bg-slate-50/50 text-slate-500 dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-400'
        }`}
      >
        Enter text, upload a TXT/CSV file, or load a sample dataset to inspect detected PII entities.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div
        className={`min-h-[240px] max-h-[420px] overflow-y-auto rounded-lg border p-4 font-mono text-[13px] leading-7 whitespace-pre-wrap break-words ${
          isOriginalTone
            ? 'border-rose-200 bg-rose-50/75 text-rose-950 dark:border-rose-900/45 dark:bg-[#170C10] dark:text-rose-100/90'
            : 'border-slate-200 bg-white text-slate-800 dark:border-[#152922] dark:bg-[#050D0A] dark:text-slate-200'
        }`}
      >
        {segments.map((seg, idx) => {
          if (seg.type === 'text') {
            return (
              <React.Fragment key={idx}>
                {renderTextWithSearchMarks(
                  seg.content,
                  seg.start,
                  searchMatches,
                  activeMatchIndex,
                  activeMarkRef
                )}
              </React.Fragment>
            );
          }
          const meta = CATEGORY_META[seg.entity.category];
          const isSelected = selectedEntity?.id === seg.entity.id;
          return (
            <button
              key={seg.entity.id}
              type="button"
              onClick={() => setSelectedEntityId(seg.entity.id)}
              title={`${meta.label} · ${seg.entity.validationDetail}`}
              className={`inline rounded px-1 py-0.5 text-left font-mono transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600 ${
                meta.highlightClass
              } ${
                isSelected
                  ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-emerald-600/80 dark:ring-offset-[#050D0A]'
                  : 'hover:opacity-85'
              }`}
            >
              {renderTextWithSearchMarks(
                seg.entity.value,
                seg.entity.start,
                searchMatches,
                activeMatchIndex,
                activeMarkRef
              )}
            </button>
          );
        })}
      </div>

      {selectedEntity ? (
        <div
          className={`flex flex-wrap items-center justify-between gap-4 rounded-lg border px-4 py-3 text-xs ${
            isOriginalTone
              ? 'border-rose-200/80 bg-rose-50/60 dark:border-rose-900/35 dark:bg-[#130A0D]'
              : 'border-slate-200 bg-slate-50 dark:border-[#152922] dark:bg-[#050D0A]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-slate-900 dark:text-white">
              {CATEGORY_META[selectedEntity.category].label}
            </span>
            <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className={CONFIDENCE_LABELS[selectedEntity.confidence].textClass}>
              {CONFIDENCE_LABELS[selectedEntity.confidence].label}
            </span>
            <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-600 dark:text-slate-300">{selectedEntity.validationDetail}</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="text-slate-500 dark:text-slate-400">Replacement:</span>
            <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-emerald-800 dark:border-[#1B352C] dark:bg-[#081310] dark:text-emerald-300/90">
              {selectedEntity.replacement}
            </span>
          </div>
        </div>
      ) : (
        <div
          className={`rounded-lg border px-4 py-3 text-xs text-slate-500 dark:text-slate-400 ${
            isOriginalTone
              ? 'border-rose-200/80 bg-rose-50/60 dark:border-rose-900/35 dark:bg-[#130A0D]'
              : 'border-slate-200 bg-slate-50 dark:border-[#152922] dark:bg-[#050D0A]'
          }`}
        >
          No sensitive entities detected for the active rules and filter.
        </div>
      )}
    </div>
  );
}
