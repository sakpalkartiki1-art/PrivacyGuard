import { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import { CATEGORY_META, MODE_LABELS } from '../lib/pii/categoryStyles';
import { triggerFileDownload } from '../lib/pii/reportExporter';
import type { ActivityAction, BuiltInCategory, SanitizationMode } from '../types/privacy';
import { ConfirmDialog } from '../components/ConfirmDialog';

const ACTION_LABELS: Record<ActivityAction, string> = {
  sanitize_text: 'Text Sanitization',
  upload_txt: 'TXT Upload',
  upload_csv: 'CSV Upload',
  bulk_sanitize: 'Bulk Multi-File Scan',
  bulk_export: 'Bulk Sanitized Export',
  export_txt: 'Export TXT',
  export_pdf: 'Export PDF',
  export_csv: 'Export CSV',
  export_report: 'Export Audit Report',
  copy_output: 'Copied Sanitized Output',
  load_sample: 'Sample Loaded',
  clear_mappings: 'Session Aliases Reset',
};

export function ActivityPage() {
  const { activityLog, clearLocalActivity, pushToast } = usePrivacy();
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | SanitizationMode>('all');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const filteredLog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activityLog.filter((entry) => {
      if (modeFilter !== 'all' && entry.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        entry.sourceLabel.toLowerCase().includes(q) ||
        ACTION_LABELS[entry.action].toLowerCase().includes(q) ||
        MODE_LABELS[entry.mode].title.toLowerCase().includes(q)
      );
    });
  }, [activityLog, searchQuery, modeFilter]);

  const handleExportActivity = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      scope: 'browser-local-non-pii-activity-log',
      recordCount: filteredLog.length,
      records: filteredLog,
    };
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `privacyguard-activity-${stamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
    pushToast('Exported non-PII local activity summary', 'success');
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      <div className="pg-card-lift flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-[#152922] dark:bg-[#081310] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Local Activity Log
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tracks client-side sanitization events in browser memory only. Zero document snippets or raw PII values are ever recorded.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={filteredLog.length === 0}
            onClick={handleExportActivity}
            className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#1B352C] dark:bg-[#0C1C17] dark:text-slate-200 dark:hover:bg-[#112620] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-slate-500 dark:text-emerald-400/80" aria-hidden="true" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            disabled={activityLog.length === 0}
            onClick={() => setConfirmClearOpen(true)}
            className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#1B352C] dark:bg-[#0C1C17] dark:text-slate-200 dark:hover:bg-[#112620] dark:hover:text-rose-400 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Log</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="pg-card-lift flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#152922] dark:bg-[#081310] sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by action or source..."
            aria-label="Filter local activity log"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:border dark:border-[#152922] dark:bg-[#050D0A]">
          {(['all', 'full_mask', 'partial_mask', 'pseudonymize'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModeFilter(m)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                modeFilter === m
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {m === 'all' ? 'All Modes' : MODE_LABELS[m].title}
            </button>
          ))}
        </div>
      </div>

      {/* Activity Table */}
      <div className="pg-card-lift overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#152922] dark:bg-[#081310]">
        {filteredLog.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No local activity recorded yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Events appear here when you upload TXT/CSV files, load samples, copy sanitized text, or export reports in the workspace.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#152922]">
              <thead className="bg-slate-50 dark:bg-[#050D0A]">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Timestamp</th>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Action</th>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Source</th>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Mode</th>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">
                    Category Breakdown
                  </th>
                  <th className="px-5 py-3 text-right font-medium text-slate-600 dark:text-slate-400">
                    Entities
                  </th>
                  <th className="px-5 py-3 text-right font-medium text-slate-600 dark:text-slate-400">
                    Chars
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#11221C]">
                {filteredLog.map((entry) => {
                  const breakdown = Object.entries(entry.categoryCounts)
                    .map(([cat, count]) => `${CATEGORY_META[cat as BuiltInCategory]?.shortLabel || cat}: ${count}`)
                    .join(' · ');

                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-[#0B1914]">
                      <td className="px-5 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap dark:text-slate-400">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="px-5 py-3 font-medium text-slate-900 whitespace-nowrap dark:text-white">
                        {ACTION_LABELS[entry.action]}
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{entry.sourceLabel}</td>
                      <td className="px-5 py-3 text-slate-700 whitespace-nowrap dark:text-slate-300">
                        {MODE_LABELS[entry.mode].title}
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{breakdown || '—'}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                        {entry.totalEntities}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {entry.characterCount.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear local activity log?"
        description="This deletes the local in-memory event log for the current browser session."
        confirmLabel="Clear Activity Log"
        destructive
        onConfirm={() => {
          clearLocalActivity();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
