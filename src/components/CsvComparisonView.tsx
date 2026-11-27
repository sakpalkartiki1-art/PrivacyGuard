import { useState } from 'react';
import type { CsvSanitizationResult } from '../types/privacy';

interface CsvComparisonViewProps {
  result: CsvSanitizationResult;
}

export function CsvComparisonView({ result }: CsvComparisonViewProps) {
  const [viewMode, setViewMode] = useState<'sanitized' | 'original'>('sanitized');

  if (result.headers.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500 dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-400">
        No tabular rows detected in the current CSV input.
      </div>
    );
  }

  const rowsToShow = viewMode === 'sanitized' ? result.sanitizedRows : result.originalRows;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums font-medium text-slate-900 dark:text-white">
            {result.originalRows.length} rows
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{result.headers.length} columns</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {result.totalEntities} sensitive cell {result.totalEntities === 1 ? 'match' : 'matches'}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:border dark:border-[#152922] dark:bg-[#050D0A]">
          <button
            type="button"
            onClick={() => setViewMode('sanitized')}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'sanitized'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Sanitized CSV
          </button>
          <button
            type="button"
            onClick={() => setViewMode('original')}
            className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              viewMode === 'original'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            Original CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#152922] dark:bg-[#050D0A]">
        <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#152922]">
          <thead className="bg-slate-50 dark:bg-[#081310]">
            <tr>
              <th className="w-12 px-3 py-2.5 font-medium text-slate-500 tabular-nums dark:text-slate-400">#</th>
              {result.headers.map((header, idx) => (
                <th
                  key={idx}
                  className="px-3 py-2.5 font-semibold text-slate-900 whitespace-nowrap dark:text-slate-100"
                >
                  <div className="flex items-center gap-2">
                    <span>{header}</span>
                    {(result.columnEntityCounts[header] ?? 0) > 0 && (
                      <span className="font-mono text-[11px] font-normal text-emerald-700 tabular-nums dark:text-emerald-400/90">
                        ({result.columnEntityCounts[header]})
                      </span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#11221C]">
            {rowsToShow.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-[#0B1914]">
                <td className="px-3 py-2.5 font-mono tabular-nums text-slate-400 dark:text-slate-500">
                  {rIdx + 1}
                </td>
                {result.headers.map((_, cIdx) => {
                  const orig = result.originalRows[rIdx]?.[cIdx] ?? '';
                  const sani = result.sanitizedRows[rIdx]?.[cIdx] ?? '';
                  const wasModified = orig !== sani;
                  return (
                    <td
                      key={cIdx}
                      className={`px-3 py-2.5 font-mono whitespace-nowrap ${
                        wasModified
                          ? viewMode === 'sanitized'
                            ? 'bg-emerald-50/60 font-medium text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-50/60 text-rose-900 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {row[cIdx] ?? ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
