import { useMemo, useState } from 'react';
import { buildInteractiveDiff } from '../lib/pii/diffUtils';

interface InteractiveDiffViewProps {
  originalText: string;
  sanitizedText: string;
}

export function InteractiveDiffView({
  originalText,
  sanitizedText,
}: InteractiveDiffViewProps) {
  const [changedOnly, setChangedOnly] = useState(false);

  const lines = useMemo(
    () => buildInteractiveDiff(originalText, sanitizedText),
    [originalText, sanitizedText]
  );

  const displayedLines = useMemo(
    () => (changedOnly ? lines.filter((l) => l.hasChanges) : lines),
    [lines, changedOnly]
  );

  const changedCount = useMemo(
    () => lines.filter((l) => l.hasChanges).length,
    [lines]
  );

  if (!originalText) {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center text-sm text-slate-500 dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-400">
        Load or paste text to inspect line-by-line sanitization changes.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums font-medium text-slate-900 dark:text-white">
            {changedCount} modified {changedCount === 1 ? 'line' : 'lines'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{lines.length} total lines</span>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:border dark:border-[#152922] dark:bg-[#050D0A]">
          <button
            type="button"
            onClick={() => setChangedOnly(false)}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              !changedOnly
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            All lines
          </button>
          <button
            type="button"
            onClick={() => setChangedOnly(true)}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              changedOnly
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Changed only
          </button>
        </div>
      </div>

      <div className="max-h-[460px] overflow-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 font-mono text-xs dark:border-[#152922] dark:bg-[#050D0A] dark:divide-[#11221C]">
        {displayedLines.length === 0 ? (
          <div className="p-6 text-center font-sans text-sm text-slate-500 dark:text-slate-400">
            No lines were modified by the active detection rules.
          </div>
        ) : (
          displayedLines.map((line) => (
            <div
              key={line.lineNumber}
              className={`grid grid-cols-[44px_1fr] items-start ${
                line.hasChanges
                  ? 'bg-slate-50/60 dark:bg-[#0B1914]'
                  : 'bg-white dark:bg-[#050D0A]'
              }`}
            >
              <div className="select-none border-r border-slate-100 px-2.5 py-2 text-right tabular-nums text-slate-400 dark:border-[#152922] dark:text-slate-500">
                {line.lineNumber}
              </div>
              <div className="px-3.5 py-2 leading-6 whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200">
                {line.segments.map((seg, i) => {
                  if (seg.removed) {
                    return (
                      <del
                        key={i}
                        className="rounded bg-rose-100 px-1 py-0.5 text-rose-900 line-through decoration-rose-500 dark:bg-rose-950/80 dark:text-rose-300 dark:decoration-rose-400"
                      >
                        {seg.value}
                      </del>
                    );
                  }
                  if (seg.added) {
                    return (
                      <ins
                        key={i}
                        className="rounded bg-emerald-100 px-1 py-0.5 font-medium text-emerald-950 no-underline dark:bg-emerald-950/80 dark:text-emerald-300"
                      >
                        {seg.value}
                      </ins>
                    );
                  }
                  return <span key={i}>{seg.value}</span>;
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
