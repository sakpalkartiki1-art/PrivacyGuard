import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  Files,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';
import {
  getSanitizedFilename,
  inferFileFormat,
  processBatchFile,
  type BatchInputFile,
  type BatchProcessedFile,
} from '../lib/pii/batchProcessor';
import { CATEGORY_META, MODE_LABELS } from '../lib/pii/categoryStyles';
import { sanitizeCsvContent } from '../lib/pii/csvProcessor';
import { exportSanitizedPdf } from '../lib/pii/pdfExporter';
import { buildPrivacySafeReport, triggerFileDownload } from '../lib/pii/reportExporter';
import { sanitizeText } from '../lib/pii/sanitizer';
import { SAMPLE_DATASETS } from '../lib/pii/samples';
import { detectPIIAsync } from '../lib/pii/workerClient';
import type {
  BuiltInCategory,
  CsvSanitizationResult,
  DetectedEntity,
  SanitizationMode,
} from '../types/privacy';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CsvComparisonView } from '../components/CsvComparisonView';
import { HighlightedText, findSearchMatches } from '../components/HighlightedText';
import { InteractiveDiffView } from '../components/InteractiveDiffView';

type WorkspaceTab = 'workspace' | 'comparison' | 'diff' | 'csv';
type InputSubView = 'edit' | 'highlight';

function SanitizedOutputBlock({
  text,
  searchQuery,
  caseSensitive,
  minHeightClass = 'min-h-[240px] max-h-[300px]',
  emptyMessage = 'Sanitized text will appear here automatically.',
  tone = 'default',
}: {
  text: string;
  searchQuery: string;
  caseSensitive: boolean;
  minHeightClass?: string;
  emptyMessage?: string;
  tone?: 'default' | 'sanitized';
}) {
  const matches = useMemo(
    () => findSearchMatches(text, searchQuery, caseSensitive),
    [text, searchQuery, caseSensitive]
  );

  const isSanitizedTone = tone === 'sanitized';

  const emptyClass = isSanitizedTone
    ? 'border-emerald-200 bg-emerald-50/75 text-emerald-800/80 dark:border-emerald-900/50 dark:bg-[#071812] dark:text-emerald-200/75'
    : 'border-slate-200 bg-slate-50/50 text-slate-500 dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-400';

  const surfaceClass = isSanitizedTone
    ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950 dark:border-emerald-900/50 dark:bg-[#071812] dark:text-emerald-100/90'
    : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-[#152922] dark:bg-[#050D0A] dark:text-slate-100';

  if (!text) {
    return (
      <div
        className={`flex ${minHeightClass} items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm ${emptyClass}`}
      >
        {emptyMessage}
      </div>
    );
  }

  if (matches.length === 0) {
    return (
      <pre
        className={`${minHeightClass} overflow-y-auto rounded-lg border p-4 font-mono text-[13px] leading-7 whitespace-pre-wrap break-words ${surfaceClass}`}
      >
        {text}
      </pre>
    );
  }

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      parts.push(text.slice(cursor, m.start));
    }
    parts.push(
      <mark
        key={`out_${m.index}`}
        className="rounded-xs bg-amber-200/80 px-0.5 font-semibold text-slate-950 dark:bg-amber-400/35 dark:text-amber-100"
      >
        {text.slice(m.start, m.end)}
      </mark>
    );
    cursor = m.end;
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return (
    <pre
      className={`${minHeightClass} overflow-y-auto rounded-lg border p-4 font-mono text-[13px] leading-7 whitespace-pre-wrap break-words ${surfaceClass}`}
    >
      {parts}
    </pre>
  );
}

export function DashboardPage() {
  const {
    rules,
    settings,
    loadingConfig,
    configError,
    reloadConfig,
    pseudonymStoreRef,
    pseudonymVersion,
    bumpPseudonymVersion,
    clearSessionMappings,
    recordLocalActivity,
    pushToast,
  } = usePrivacy();

  const [inputText, setInputText] = useState<string>(SAMPLE_DATASETS[0].content);
  const [sourceFormat, setSourceFormat] = useState<'text' | 'csv'>('text');
  const [sourceLabel, setSourceLabel] = useState<string>('Sample: Customer Support Ticket');
  const [mode, setMode] = useState<SanitizationMode>(settings.defaultMode);
  const [modeInitialized, setModeInitialized] = useState(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workspace');
  const [inputSubView, setInputSubView] = useState<InputSubView>('highlight');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [caseSensitiveSearch, setCaseSensitiveSearch] = useState<boolean>(false);
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(0);

  const [detectedEntities, setDetectedEntities] = useState<DetectedEntity[]>([]);
  const [sanitizedText, setSanitizedText] = useState<string>('');
  const [csvResult, setCsvResult] = useState<CsvSanitizationResult | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [usedWorker, setUsedWorker] = useState<boolean>(false);

  const [copied, setCopied] = useState<boolean>(false);
  const [showSampleMenu, setShowSampleMenu] = useState<boolean>(false);
  const [showMappings, setShowMappings] = useState<boolean>(false);
  const [revealOriginalInMappings, setRevealOriginalInMappings] = useState<boolean>(false);
  const [confirmClearMappingsOpen, setConfirmClearMappingsOpen] = useState<boolean>(false);
  const [heroImgFailed, setHeroImgFailed] = useState<boolean>(false);
  const [nodeImgFailed, setNodeImgFailed] = useState<boolean>(false);

  const [batchInputs, setBatchInputs] = useState<BatchInputFile[]>([]);
  const [batchFiles, setBatchFiles] = useState<BatchProcessedFile[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState<boolean>(false);
  const [isBatchProcessing, setIsBatchProcessing] = useState<boolean>(false);
  const [comparisonSideBySide, setComparisonSideBySide] = useState<boolean>(true);

  const txtInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const dragCounterRef = useRef<number>(0);

  useEffect(() => {
    if (!loadingConfig && !modeInitialized) {
      setMode(settings.defaultMode);
      setModeInitialized(true);
    }
  }, [loadingConfig, modeInitialized, settings.defaultMode]);

  useEffect(() => {
    let cancelled = false;

    async function runSanitization() {
      if (!inputText) {
        setDetectedEntities([]);
        setSanitizedText('');
        setCsvResult(null);
        setUsedWorker(false);
        return;
      }

      setIsScanning(true);
      try {
        if (sourceFormat === 'csv') {
          const result = sanitizeCsvContent(
            inputText,
            rules,
            mode,
            pseudonymStoreRef.current,
            {
              strictLuhnValidation: settings.strictLuhnValidation,
              strictVerhoeffCheck: settings.strictVerhoeffCheck,
              preserveHeaders: settings.preserveCsvHeaders,
              maskTokenStyle: settings.maskTokenStyle,
            }
          );
          if (cancelled) return;
          setCsvResult(result);
          setDetectedEntities(result.entities);
          setSanitizedText(result.sanitizedCsvText);
          setUsedWorker(false);
          if (mode === 'pseudonymize') bumpPseudonymVersion();
        } else {
          const { entities, processedViaWorker } = await detectPIIAsync(inputText, rules, {
            strictLuhnValidation: settings.strictLuhnValidation,
            strictVerhoeffCheck: settings.strictVerhoeffCheck,
          });
          if (cancelled) return;

          const { sanitizedText: nextSanitized, entitiesWithReplacements } = sanitizeText(
            inputText,
            entities,
            mode,
            pseudonymStoreRef.current,
            rules,
            settings.maskTokenStyle
          );

          setCsvResult(null);
          setDetectedEntities(entitiesWithReplacements);
          setSanitizedText(nextSanitized);
          setUsedWorker(processedViaWorker);
          if (mode === 'pseudonymize') bumpPseudonymVersion();
        }
      } finally {
        if (!cancelled) setIsScanning(false);
      }
    }

    void runSanitization();
    return () => {
      cancelled = true;
    };
  }, [
    inputText,
    sourceFormat,
    rules,
    mode,
    settings.strictLuhnValidation,
    settings.strictVerhoeffCheck,
    settings.preserveCsvHeaders,
    settings.maskTokenStyle,
    pseudonymStoreRef,
    bumpPseudonymVersion,
  ]);

  const sourceMatches = useMemo(
    () => findSearchMatches(inputText, searchQuery, caseSensitiveSearch),
    [inputText, searchQuery, caseSensitiveSearch]
  );

  const sanitizedMatches = useMemo(
    () => findSearchMatches(sanitizedText, searchQuery, caseSensitiveSearch),
    [sanitizedText, searchQuery, caseSensitiveSearch]
  );

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [searchQuery, caseSensitiveSearch, inputText]);

  const handleStepMatch = (direction: 1 | -1) => {
    if (sourceMatches.length === 0) return;
    setInputSubView('highlight');
    setActiveMatchIndex((prev) => (prev + direction + sourceMatches.length) % sourceMatches.length);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ent of detectedEntities) {
      counts[ent.category] = (counts[ent.category] ?? 0) + 1;
    }
    return counts;
  }, [detectedEntities]);

  const validatedCount = useMemo(
    () => detectedEntities.filter((e) => e.confidence === 'validated').length,
    [detectedEntities]
  );

  const filteredEntities = useMemo(() => {
    if (categoryFilter === 'all') return detectedEntities;
    return detectedEntities.filter((e) => e.category === categoryFilter);
  }, [detectedEntities, categoryFilter]);

  const sessionMappings = useMemo(() => {
    void pseudonymVersion;
    return Array.from(pseudonymStoreRef.current.values());
  }, [pseudonymStoreRef, pseudonymVersion]);

  const activeRuleCount = rules.filter((r) => r.enabled).length;

  const handleJumpToWorkspace = () => {
    workspaceRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleLoadSample = (sampleId: string) => {
    const sample = SAMPLE_DATASETS.find((s) => s.id === sampleId);
    if (!sample) return;
    if (settings.autoClearMappingsOnNewInput) {
      pseudonymStoreRef.current.clear();
      bumpPseudonymVersion();
    }
    setActiveBatchId(null);
    setInputText(sample.content);
    setSourceFormat(sample.format);
    setSourceLabel(`Sample: ${sample.title}`);
    setActiveTab(sample.format === 'csv' ? 'csv' : 'workspace');
    setInputSubView('highlight');
    setShowSampleMenu(false);

    recordLocalActivity({
      action: 'load_sample',
      sourceLabel: `Sample: ${sample.title}`,
      mode,
      totalEntities: 0,
      categoryCounts: {},
      characterCount: sample.content.length,
    });
    pushToast(`Loaded "${sample.title}"`, 'info');
  };

  const processSelectedFiles = async (
    fileList: FileList | File[],
    forcedFormat?: 'text' | 'csv',
    appendToQueue = false
  ) => {
    const rawFiles = Array.from(fileList);
    if (rawFiles.length === 0) return;

    const validInputs: BatchInputFile[] = [];
    let skippedUnsupported = 0;
    let skippedTooLarge = 0;

    for (const file of rawFiles) {
      const format = forcedFormat ?? inferFileFormat(file.name, file.type);
      if (!format) {
        skippedUnsupported += 1;
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        skippedTooLarge += 1;
        continue;
      }
      const content = await file.text();
      validInputs.push({
        id: `${file.name}_${file.size}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        format,
        sizeBytes: file.size,
        content,
      });
    }

    if (skippedUnsupported > 0 || skippedTooLarge > 0) {
      const notes: string[] = [];
      if (skippedUnsupported > 0) notes.push(`${skippedUnsupported} unsupported`);
      if (skippedTooLarge > 0) notes.push(`${skippedTooLarge} over 5 MB`);
      pushToast(`Skipped ${notes.join(' and ')} file(s). Supported: .txt, .csv, .log, .md.`, 'error');
    }

    if (validInputs.length === 0) return;

    if (!appendToQueue && settings.autoClearMappingsOnNewInput) {
      pseudonymStoreRef.current.clear();
      bumpPseudonymVersion();
    }

    const combinedInputs = appendToQueue ? [...batchInputs, ...validInputs] : validInputs;
    const first = validInputs[0];

    setBatchInputs(combinedInputs);
    setActiveBatchId(first.id);
    setInputText(first.content);
    setSourceFormat(first.format);
    setSourceLabel(first.format === 'csv' ? `CSV File (${first.name})` : `TXT File (${first.name})`);
    setInputSubView('highlight');
    if (activeTab !== 'comparison') {
      setActiveTab(validInputs.length === 1 && first.format === 'csv' ? 'csv' : 'workspace');
    }

    const totalChars = validInputs.reduce((acc, item) => acc + item.content.length, 0);
    recordLocalActivity({
      action: validInputs.length > 1 ? 'bulk_sanitize' : first.format === 'csv' ? 'upload_csv' : 'upload_txt',
      sourceLabel:
        validInputs.length > 1
          ? `Bulk Batch (${validInputs.length} files)`
          : first.format === 'csv'
            ? 'Uploaded CSV Document'
            : 'Uploaded TXT Document',
      mode,
      totalEntities: 0,
      categoryCounts: {},
      characterCount: totalChars,
    });

    pushToast(
      validInputs.length > 1
        ? `Queued ${validInputs.length} files for local sanitization`
        : `Loaded ${first.name} locally in browser`,
      'success'
    );
  };

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    format?: 'text' | 'csv',
    appendToQueue = false
  ) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    event.target.value = '';
    await processSelectedFiles(fileArray, format, appendToQueue);
  };

  const handleDropZoneDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFiles(true);
    }
  };

  const handleDropZoneDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDropZoneDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDropZoneDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processSelectedFiles(e.dataTransfer.files, undefined, false);
    }
  };

  const handleSelectBatchFile = (item: BatchProcessedFile) => {
    setActiveBatchId(item.id);
    setInputText(item.content);
    setSourceFormat(item.format);
    setSourceLabel(item.format === 'csv' ? `CSV File (${item.name})` : `TXT File (${item.name})`);
    setInputSubView('highlight');
    if (activeTab === 'csv' && item.format !== 'csv') {
      setActiveTab('workspace');
    }
  };

  const handleDownloadBatchFile = (item: BatchProcessedFile) => {
    const filename = getSanitizedFilename(item.name, item.format);
    const mime =
      item.format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
    triggerFileDownload(filename, item.sanitizedText, mime);
    recordLocalActivity({
      action: item.format === 'csv' ? 'export_csv' : 'export_txt',
      sourceLabel: `Sanitized ${item.name}`,
      mode,
      totalEntities: item.entities.length,
      categoryCounts: item.categoryCounts,
      characterCount: item.sanitizedText.length,
    });
    pushToast(`Exported ${filename}`, 'success');
  };

  const handleDownloadBatchPdf = (item: BatchProcessedFile) => {
    exportSanitizedPdf({
      sanitizedText: item.sanitizedText,
      mode,
      entities: item.entities,
      sourceLabel: item.name,
    });
    recordLocalActivity({
      action: 'export_pdf',
      sourceLabel: `Sanitized ${item.name}`,
      mode,
      totalEntities: item.entities.length,
      categoryCounts: item.categoryCounts,
      characterCount: item.sanitizedText.length,
    });
    pushToast(`Exported PDF for ${item.name}`, 'success');
  };

  const handleExportAllBatch = () => {
    if (batchFiles.length === 0) return;

    const aggregatedCounts: Record<string, number> = {};
    let totalEntities = 0;
    let totalChars = 0;

    batchFiles.forEach((item, idx) => {
      totalEntities += item.entities.length;
      totalChars += item.sanitizedText.length;
      for (const [k, v] of Object.entries(item.categoryCounts)) {
        aggregatedCounts[k] = (aggregatedCounts[k] ?? 0) + v;
      }
      const filename = getSanitizedFilename(item.name, item.format);
      const mime =
        item.format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
      window.setTimeout(() => {
        triggerFileDownload(filename, item.sanitizedText, mime);
      }, idx * 140);
    });

    recordLocalActivity({
      action: 'bulk_export',
      sourceLabel: `Bulk Export (${batchFiles.length} files)`,
      mode,
      totalEntities,
      categoryCounts: aggregatedCounts,
      characterCount: totalChars,
    });
    pushToast(`Exported ${batchFiles.length} sanitized files`, 'success');
  };

  const handleClearBatchQueue = () => {
    setBatchInputs([]);
    setBatchFiles([]);
    setActiveBatchId(null);
    pushToast('Cleared bulk file queue', 'info');
  };

  const totalBatchEntities = useMemo(
    () => batchFiles.reduce((acc, f) => acc + f.entities.length, 0),
    [batchFiles]
  );

  const totalBatchValidated = useMemo(
    () => batchFiles.reduce((acc, f) => acc + f.validatedCount, 0),
    [batchFiles]
  );

  const handleCopySanitized = async () => {
    if (!sanitizedText) return;
    try {
      await navigator.clipboard.writeText(sanitizedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      recordLocalActivity({
        action: 'copy_output',
        sourceLabel,
        mode,
        totalEntities: detectedEntities.length,
        categoryCounts,
        characterCount: sanitizedText.length,
      });
      pushToast('Sanitized output copied to clipboard', 'success');
    } catch {
      pushToast('Clipboard access was denied by the browser', 'error');
    }
  };

  const handleExportTxt = () => {
    if (!sanitizedText) return;
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(`privacyguard-sanitized-${stamp}.txt`, sanitizedText, 'text/plain;charset=utf-8');
    recordLocalActivity({
      action: 'export_txt',
      sourceLabel,
      mode,
      totalEntities: detectedEntities.length,
      categoryCounts,
      characterCount: sanitizedText.length,
    });
    pushToast('Exported sanitized TXT file', 'success');
  };

  const handleExportPdf = () => {
    if (!sanitizedText) return;
    exportSanitizedPdf({
      sanitizedText,
      mode,
      entities: detectedEntities,
      sourceLabel,
    });
    recordLocalActivity({
      action: 'export_pdf',
      sourceLabel,
      mode,
      totalEntities: detectedEntities.length,
      categoryCounts,
      characterCount: sanitizedText.length,
    });
    pushToast('Exported sanitized PDF file', 'success');
  };

  const handleExportCsv = () => {
    const csvOut = csvResult?.sanitizedCsvText || sanitizedText;
    if (!csvOut) return;
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(`privacyguard-sanitized-${stamp}.csv`, csvOut, 'text/csv;charset=utf-8');
    recordLocalActivity({
      action: 'export_csv',
      sourceLabel,
      mode,
      totalEntities: detectedEntities.length,
      categoryCounts,
      characterCount: csvOut.length,
    });
    pushToast('Exported sanitized CSV file', 'success');
  };

  const handleExportReport = () => {
    const report = buildPrivacySafeReport({
      originalText: inputText,
      sanitizedText,
      entities: detectedEntities,
      mode,
      rules,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `privacyguard-audit-report-${stamp}.json`,
      JSON.stringify(report, null, 2),
      'application/json;charset=utf-8'
    );
    recordLocalActivity({
      action: 'export_report',
      sourceLabel,
      mode,
      totalEntities: detectedEntities.length,
      categoryCounts,
      characterCount: inputText.length,
    });
    pushToast('Exported privacy-safe audit report', 'success');
  };

  const handleClearInput = () => {
    setActiveBatchId(null);
    setInputText('');
    setSourceFormat('text');
    setSourceLabel('Direct Text Input');
    if (activeTab === 'csv') setActiveTab('workspace');
    setInputSubView('edit');
  };

  if (configError) {
    return (
      <div className="mx-auto max-w-[1360px]">
        <div className="pg-card-lift rounded-xl border border-rose-200 bg-white p-6 dark:border-rose-900/60 dark:bg-[#081310]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Configuration Unavailable
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{configError}</p>
          <button
            type="button"
            onClick={() => void reloadConfig()}
            className="pg-btn-lift mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C]"
          >
            Retry Loading Rules
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1360px] space-y-10">
      <input
        ref={txtInputRef}
        type="file"
        multiple
        accept=".txt,.log,.md,text/plain"
        className="hidden"
        onChange={(e) => void handleFileUpload(e, 'text', false)}
      />
      <input
        ref={csvInputRef}
        type="file"
        multiple
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => void handleFileUpload(e, 'csv', false)}
      />
      <input
        ref={bulkInputRef}
        type="file"
        multiple
        accept=".txt,.csv,.log,.md,text/plain,text/csv"
        className="hidden"
        onChange={(e) => void handleFileUpload(e, undefined, batchInputs.length > 0)}
      />

      {/* Cybersecurity Hero Split */}
      <section className="space-y-6">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-center space-y-5 lg:col-span-7">
            <p className="text-xs font-medium tracking-wide text-emerald-700 dark:text-emerald-400/85">
              Browser-Local PII Redaction · Zero Network Transmission
            </p>

            <h1 className="max-w-2xl font-display text-[clamp(2.25rem,3.8vw,3.35rem)] leading-[1.08] font-bold tracking-tight text-balance text-slate-950 dark:text-white">
              Built for Trust. Designed for Zero-Leak Redaction.
            </h1>

            <p className="max-w-xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
              Detect, mask, and pseudonymize email addresses, phone numbers, IPv4 addresses, Indian PAN, Aadhaar, and Luhn-validated payment cards entirely inside browser memory before sharing with AI tools or external teams.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={handleJumpToWorkspace}
                className="pg-btn-lift inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C] whitespace-nowrap"
              >
                <span>Start Sanitizing</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <Link
                to="/privacy"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 underline-offset-4 hover:text-emerald-700 hover:underline dark:text-slate-300 dark:hover:text-emerald-300 whitespace-nowrap"
              >
                <span>Verify Privacy Boundary</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Luhn Mod-10 Verified</span>
              <span aria-hidden="true">·</span>
              <span>Verhoeff Checksum</span>
              <span aria-hidden="true">·</span>
              <span>Bulk TXT & CSV Queue</span>
              <span aria-hidden="true">·</span>
              <span>PDF, TXT & CSV Export</span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="pg-card-lift relative h-full min-h-[260px] overflow-hidden rounded-xl border border-slate-200 bg-[#050D0A] dark:border-[#152922]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_cyber_shield_1795765966939.jpg"
                  alt="Geometric glass shield visualization representing client-side data protection"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[260px] w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#06140F] via-[#040A08] to-[#091D16] p-6 text-center">
                  <Shield className="h-12 w-12 text-emerald-400/85" aria-hidden="true" />
                  <span className="font-display text-sm font-semibold text-white">
                    Local Browser Execution Vault
                  </span>
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040A08]/85 via-[#040A08]/25 to-transparent"
              />
              <div className="absolute right-5 bottom-4 left-5 flex items-center justify-between gap-4 text-xs text-slate-200">
                <span className="font-medium text-white">Local-Only Memory Pipeline</span>
                <span className="font-mono tabular-nums text-emerald-300/90">0 bytes uploaded</span>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Telemetry Strip */}
        <div className="pg-card-lift grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-[#152922] dark:border-[#152922] dark:bg-[#081310] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Detected Entities
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {loadingConfig ? '—' : detectedEntities.length}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isScanning
                ? 'Scanning locally...'
                : usedWorker
                  ? 'Processed in Web Worker'
                  : 'Local browser scan'}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Verified Checksums
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400/85">
              {loadingConfig ? '—' : validatedCount}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Luhn, Verhoeff, PAN & RFC
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Document Length
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {inputText.length.toLocaleString()}
            </div>
            <div className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
              {sourceLabel}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Detectors
            </div>
            <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {loadingConfig ? '—' : `${activeRuleCount} / ${rules.length}`}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {sessionMappings.length} session {sessionMappings.length === 1 ? 'alias' : 'aliases'}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Sanitizer Workspace */}
      <section
        id="sanitizer-workspace"
        ref={workspaceRef}
        className="scroll-mt-20 space-y-5"
        aria-label="Interactive PII Sanitizer Workspace"
      >
        {/* Top Controls Row */}
        <div className="pg-card-lift flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#152922] dark:bg-[#081310] sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Sanitization Mode
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#050D0A] dark:border dark:border-[#152922]">
              {(['full_mask', 'partial_mask', 'pseudonymize'] as SanitizationMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === m
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#14533D] dark:text-emerald-50 dark:font-semibold'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {MODE_LABELS[m].title}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{MODE_LABELS[mode].subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => txtInputRef.current?.click()}
              className="pg-btn-lift inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-slate-500 dark:text-emerald-400/80" aria-hidden="true" />
              <span>Upload TXT</span>
            </button>

            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="pg-btn-lift inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-slate-500 dark:text-emerald-400/80" aria-hidden="true" />
              <span>Upload CSV</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSampleMenu((v) => !v)}
                className="pg-btn-lift inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
              >
                <FolderOpen className="h-3.5 w-3.5 text-slate-500 dark:text-emerald-400/80" aria-hidden="true" />
                <span>Load Sample</span>
              </button>
              {showSampleMenu && (
                <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-[#1B352C] dark:bg-[#081310]">
                  {SAMPLE_DATASETS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleLoadSample(sample.id)}
                      className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#0F241C] transition-colors"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-white">
                        <span>{sample.title}</span>
                        <span className="font-mono text-[11px] font-normal text-slate-500 uppercase dark:text-emerald-300/90">
                          {sample.format}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {sample.description}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {inputText && (
              <button
                type="button"
                onClick={handleClearInput}
                className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-rose-600 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-300 dark:hover:bg-[#10231C] dark:hover:text-rose-400 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Multi-File Drag & Drop Zone + Bulk Sanitization Queue */}
        <div
          onDragEnter={handleDropZoneDragEnter}
          onDragOver={handleDropZoneDragOver}
          onDragLeave={handleDropZoneDragLeave}
          onDrop={(e) => void handleDropZoneDrop(e)}
          className={`pg-card-lift rounded-xl border-2 border-dashed p-4 transition-colors sm:p-5 ${
            isDraggingFiles
              ? 'border-emerald-600 bg-emerald-50/80 dark:border-emerald-500/60 dark:bg-[#0D261D]/70'
              : 'border-slate-300/80 bg-white hover:border-emerald-500/60 dark:border-[#1B352C] dark:bg-[#081310] dark:hover:border-[#284D40]'
          }`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#0D261D] dark:text-emerald-300/90">
                <Files className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isDraggingFiles
                    ? 'Drop files to sanitize locally'
                    : 'Multi-File Drag & Drop Bulk Sanitizer'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Drag and drop multiple <span className="font-mono">.txt</span>,{' '}
                  <span className="font-mono">.csv</span>, <span className="font-mono">.log</span>, or{' '}
                  <span className="font-mono">.md</span> files simultaneously (max 5 MB each). All scanning stays inside browser memory.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => bulkInputRef.current?.click()}
                className="pg-btn-lift inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{batchFiles.length > 0 ? 'Add More Files' : 'Select Multiple Files'}</span>
              </button>

              {batchFiles.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={isBatchProcessing}
                    onClick={handleExportAllBatch}
                    className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300/90" aria-hidden="true" />
                    <span>Export All ({batchFiles.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearBatchQueue}
                    className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-rose-600 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-300 dark:hover:bg-[#10231C] dark:hover:text-rose-400 whitespace-nowrap"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear Queue</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {batchFiles.length > 0 && (
            <div className="mt-4 space-y-2.5 border-t border-slate-200 pt-3.5 dark:border-[#152922]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Queued Documents · Click any file to inspect or compare
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {isBatchProcessing
                    ? 'Processing batch locally...'
                    : `${batchFiles.length} ${batchFiles.length === 1 ? 'file' : 'files'} · ${totalBatchEntities} redacted · ${totalBatchValidated} verified`}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
                {batchFiles.map((item) => {
                  const isActive = activeBatchId === item.id;
                  const sizeKb = Math.max(0.1, item.sizeBytes / 1024).toFixed(1);
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                        isActive
                          ? 'border-emerald-500/70 bg-emerald-50/70 dark:border-[#235744] dark:bg-[#0D261D]'
                          : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70 dark:border-[#152922] dark:bg-[#050D0A] dark:hover:bg-[#0B1914]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectBatchFile(item)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          {item.format === 'csv' ? (
                            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400/85" aria-hidden="true" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400/85" aria-hidden="true" />
                          )}
                          <span className="truncate font-semibold text-slate-900 dark:text-white">
                            {item.name}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          <span className="uppercase">{item.format}</span>
                          <span aria-hidden="true">·</span>
                          <span>{sizeKb} KB</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 dark:text-emerald-300/90">
                            {item.entities.length} PII
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadBatchFile(item)}
                          title={`Download sanitized ${item.format.toUpperCase()}`}
                          aria-label={`Download sanitized ${item.name}`}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-emerald-700 dark:border-[#1B352C] dark:bg-[#081310] dark:text-slate-300 dark:hover:bg-[#10231C] dark:hover:text-emerald-300"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadBatchPdf(item)}
                          title="Export sanitized PDF"
                          aria-label={`Export sanitized PDF for ${item.name}`}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-emerald-700 dark:border-[#1B352C] dark:bg-[#081310] dark:text-slate-300 dark:hover:bg-[#10231C] dark:hover:text-emerald-300"
                        >
                          <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Category Filter Strip + Export Toolbar */}
        <div className="pg-card-lift flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#152922] dark:bg-[#081310] xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`pg-btn-lift rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                categoryFilter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-[#14533D] dark:text-emerald-50 dark:font-semibold'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70 dark:bg-[#0B1914] dark:text-slate-300 dark:hover:bg-[#10231C]'
              }`}
            >
              All ({detectedEntities.length})
            </button>
            {(Object.keys(CATEGORY_META) as BuiltInCategory[]).map((cat) => {
              const count = categoryCounts[cat] ?? 0;
              const meta = CATEGORY_META[cat];
              if (count === 0 && categoryFilter !== cat) return null;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`pg-btn-lift rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white dark:bg-[#14533D] dark:text-emerald-50 dark:font-semibold'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70 dark:bg-[#0B1914] dark:text-slate-300 dark:hover:bg-[#10231C]'
                  }`}
                >
                  {meta.shortLabel} ({count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!sanitizedText}
              onClick={() => void handleCopySanitized()}
              className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C] whitespace-nowrap"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Sanitized'}</span>
            </button>

            <button
              type="button"
              disabled={!sanitizedText}
              onClick={handleExportTxt}
              className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Export TXT</span>
            </button>

            <button
              type="button"
              disabled={!sanitizedText}
              onClick={handleExportPdf}
              className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Export PDF</span>
            </button>

            {sourceFormat === 'csv' && (
              <button
                type="button"
                disabled={!sanitizedText}
                onClick={handleExportCsv}
                className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            )}

            <button
              type="button"
              disabled={!inputText}
              onClick={handleExportReport}
              className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Export Report</span>
            </button>
          </div>
        </div>

        {/* Main Workspace Tabs + Comparison Mode Toggle + Document Search Bar */}
        <div className="pg-card-lift rounded-xl border border-slate-200 bg-white dark:border-[#152922] dark:bg-[#081310]">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 dark:border-[#152922] sm:px-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#050D0A] dark:border dark:border-[#152922]">
                <button
                  type="button"
                  onClick={() => setActiveTab('workspace')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'workspace'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Inspector & Output
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('comparison')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'comparison'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Compare Documents
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('diff')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    activeTab === 'diff'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Interactive Diff
                </button>
                {sourceFormat === 'csv' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('csv')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      activeTab === 'csv'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    CSV Table
                  </button>
                )}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={activeTab === 'comparison'}
                onClick={() =>
                  setActiveTab((prev) => (prev === 'comparison' ? 'workspace' : 'comparison'))
                }
                className={`pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'comparison'
                    ? 'border-emerald-600 bg-emerald-600 text-white dark:border-[#1F5E48] dark:bg-[#14533D] dark:text-emerald-50'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Comparison Mode: {activeTab === 'comparison' ? 'On' : 'Off'}</span>
              </button>

              {(mode === 'pseudonymize' || sessionMappings.length > 0) && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMappings((v) => !v)}
                    className="pg-btn-lift rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C] whitespace-nowrap"
                  >
                    {showMappings ? 'Hide' : 'View'} Session Aliases ({sessionMappings.length})
                  </button>
                  {sessionMappings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmClearMappingsOpen(true)}
                      className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-rose-600 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-300 dark:hover:bg-[#10231C] dark:hover:text-rose-400 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Aliases</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Document Text Search Bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[210px] sm:w-64 sm:flex-none">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (e.target.value && inputSubView === 'edit') {
                      setInputSubView('highlight');
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleStepMatch(e.shiftKey ? -1 : 1);
                    }
                  }}
                  placeholder="Find term in document..."
                  aria-label="Find term in document"
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setCaseSensitiveSearch((v) => !v)}
                aria-pressed={caseSensitiveSearch}
                title="Toggle case-sensitive search"
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium transition-colors ${
                  caseSensitiveSearch
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-[#235744] dark:bg-[#0D261D] dark:text-emerald-300/90'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-300 dark:hover:bg-[#10231C]'
                }`}
              >
                Aa
              </button>

              {searchQuery && (
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {sourceMatches.length > 0
                      ? `${activeMatchIndex + 1}/${sourceMatches.length}`
                      : '0 matches'}
                    {sanitizedMatches.length > 0 ? ` · ${sanitizedMatches.length} out` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={sourceMatches.length === 0}
                    onClick={() => handleStepMatch(-1)}
                    aria-label="Previous search match"
                    className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-[#1B352C] dark:text-slate-300 dark:hover:bg-[#10231C]"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={sourceMatches.length === 0}
                    onClick={() => handleStepMatch(1)}
                    aria-label="Next search match"
                    className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-[#1B352C] dark:text-slate-300 dark:hover:bg-[#10231C]"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {activeTab === 'workspace' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Source Input</h2>
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#050D0A] dark:border dark:border-[#152922]">
                      <button
                        type="button"
                        onClick={() => setInputSubView('highlight')}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          inputSubView === 'highlight'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        Highlighted Entities
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputSubView('edit')}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          inputSubView === 'edit'
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#134232] dark:text-emerald-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        Edit Text
                      </button>
                    </div>
                  </div>

                  {inputSubView === 'edit' ? (
                    <textarea
                      value={inputText}
                      onChange={(e) => {
                        setActiveBatchId(null);
                        setInputText(e.target.value);
                        if (sourceFormat === 'csv' && !e.target.value.includes(',')) {
                          setSourceFormat('text');
                        }
                        setSourceLabel('Direct Text Input');
                      }}
                      placeholder="Paste sensitive text, customer support logs, prompts, or CSV content here..."
                      rows={12}
                      aria-label="Sensitive source text input"
                      className="w-full rounded-lg border border-slate-200 bg-white p-4 font-mono text-[13px] leading-6 text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none dark:border-[#152922] dark:bg-[#050D0A] dark:text-slate-200 dark:placeholder:text-slate-500"
                    />
                  ) : (
                    <HighlightedText
                      text={inputText}
                      entities={detectedEntities}
                      activeCategoryFilter={categoryFilter}
                      searchQuery={searchQuery}
                      caseSensitive={caseSensitiveSearch}
                      activeMatchIndex={activeMatchIndex}
                    />
                  )}
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Sanitized Output
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Ready for AI & external sharing
                    </span>
                  </div>

                  <SanitizedOutputBlock
                    text={sanitizedText}
                    searchQuery={searchQuery}
                    caseSensitive={caseSensitiveSearch}
                  />

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Detected Fields ({filteredEntities.length})
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">Local memory only</span>
                    </div>

                    <div className="max-h-[220px] overflow-y-auto rounded-lg border border-slate-200 dark:border-[#152922]">
                      {filteredEntities.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                          No entities matched for the selected filter.
                        </div>
                      ) : (
                        <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#152922]">
                          <thead className="sticky top-0 bg-slate-50 dark:bg-[#050D0A]">
                            <tr>
                              <th className="px-3 py-2 font-medium text-slate-600 dark:text-slate-400">
                                Category
                              </th>
                              <th className="px-3 py-2 font-medium text-slate-600 dark:text-slate-400">
                                Validation
                              </th>
                              <th className="px-3 py-2 font-medium text-slate-600 dark:text-slate-400">
                                Replacement
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white dark:divide-[#11221C] dark:bg-[#081310]">
                            {filteredEntities.map((ent) => {
                              const meta = CATEGORY_META[ent.category];
                              return (
                                <tr
                                  key={ent.id}
                                  className="hover:bg-slate-50/80 dark:hover:bg-[#0B1914]"
                                >
                                  <td className="px-3 py-2 font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                                    {meta.shortLabel}
                                  </td>
                                  <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                                    {ent.validationDetail}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-emerald-800 whitespace-nowrap dark:text-emerald-300/90">
                                    {ent.replacement}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'comparison' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Compare documents
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Original sensitive text highlighted on the left; sanitized output ready for sharing on the right.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setComparisonSideBySide((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:bg-[#0D261D] dark:text-emerald-300/90 dark:hover:bg-[#133529] whitespace-nowrap"
                  >
                    <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{comparisonSideBySide ? 'Side by side' : 'Stacked'}</span>
                  </button>
                </div>

                <div
                  className={`grid grid-cols-1 gap-5 ${
                    comparisonSideBySide ? 'lg:grid-cols-2' : ''
                  }`}
                >
                  <div className="rounded-xl border border-rose-200/90 bg-rose-50/55 p-4 space-y-2.5 dark:border-rose-900/45 dark:bg-[#150B0E]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-rose-800 dark:text-rose-300/90">
                        Original
                      </span>
                      <span className="font-mono tabular-nums text-rose-700/80 dark:text-rose-300/70">
                        {inputText.length.toLocaleString()} chars · {detectedEntities.length} PII
                      </span>
                    </div>
                    <HighlightedText
                      text={inputText}
                      entities={detectedEntities}
                      activeCategoryFilter={categoryFilter}
                      searchQuery={searchQuery}
                      caseSensitive={caseSensitiveSearch}
                      activeMatchIndex={activeMatchIndex}
                      tone="original"
                    />
                  </div>

                  <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/55 p-4 space-y-2.5 dark:border-emerald-900/50 dark:bg-[#061510]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-300/90">
                        Sanitized
                      </span>
                      <span className="font-mono tabular-nums text-emerald-700/80 dark:text-emerald-300/70">
                        {sanitizedText.length.toLocaleString()} chars · Redacted
                      </span>
                    </div>
                    <SanitizedOutputBlock
                      text={sanitizedText}
                      searchQuery={searchQuery}
                      caseSensitive={caseSensitiveSearch}
                      minHeightClass="min-h-[240px] max-h-[420px]"
                      emptyMessage="No sanitized output yet."
                      tone="sanitized"
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'diff' && (
              <InteractiveDiffView originalText={inputText} sanitizedText={sanitizedText} />
            )}

            {activeTab === 'csv' && csvResult && <CsvComparisonView result={csvResult} />}
          </div>
        </div>

        {/* Ephemeral Session Pseudonym Mapping Drawer */}
        {showMappings && (
          <div className="pg-card-lift rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#152922] dark:bg-[#081310]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400/85" aria-hidden="true" />
                  <span>In-Memory Session Pseudonym Mappings</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Held strictly in volatile browser memory for this session. Refreshing the page or resetting permanently erases these mappings.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRevealOriginalInMappings((v) => !v)}
                  className="pg-btn-lift inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C]"
                >
                  {revealOriginalInMappings ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mask Originals</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reveal Originals</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {sessionMappings.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-[#1B352C] dark:text-slate-400">
                No pseudonym mappings created yet. Switch to Consistent Pseudonymization mode to generate deterministic session aliases.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#152922]">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#152922]">
                  <thead className="bg-slate-50 dark:bg-[#050D0A]">
                    <tr>
                      <th className="px-3 py-2 font-medium text-slate-600 dark:text-slate-400">Category</th>
                      <th className="px-3 py-2 font-medium text-slate-600 dark:text-slate-400">
                        Original (RAM Only)
                      </th>
                      <th className="px-3 py-2 font-medium text-slate-600 dark:text-slate-400">
                        Session Pseudonym
                      </th>
                      <th className="px-3 py-2 text-right font-medium text-slate-600 dark:text-slate-400">
                        Hits
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white dark:divide-[#11221C] dark:bg-[#081310]">
                    {sessionMappings.map((entry) => (
                      <tr key={entry.key}>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {CATEGORY_META[entry.category].shortLabel}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                          {revealOriginalInMappings ? entry.original : '••••••••••••'}
                        </td>
                        <td className="px-3 py-2 font-mono text-emerald-800 dark:text-emerald-300/90">
                          {entry.pseudonym}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {entry.occurrences}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Core Protection Pillars Bento (Cybersecurity Website Design) */}
      <section className="space-y-5 pt-2" aria-label="Core protection capabilities">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              Defense-in-Depth Data Sanitization
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Engineered to eliminate accidental leakage before documents ever leave your device.
            </p>
          </div>
          <Link
            to="/rules"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-600 dark:text-emerald-400/85 dark:hover:text-emerald-300 whitespace-nowrap"
          >
            Configure Detection Rules →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="pg-card-lift relative min-h-[290px] overflow-hidden rounded-xl border border-slate-200 bg-[#050D0A] dark:border-[#152922] lg:col-span-7">
            {!nodeImgFailed ? (
              <img
                src="/src/assets/images/cyber_encryption_node_1795765966785.jpg"
                alt="Isometric data encryption module representing local browser validation"
                referrerPolicy="no-referrer"
                onError={() => setNodeImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[290px] w-full items-center justify-center bg-[#06140F]">
                <ShieldCheck className="h-12 w-12 text-emerald-400/85" aria-hidden="true" />
              </div>
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040A08]/95 via-[#040A08]/55 to-transparent"
            />
            <div className="absolute right-6 bottom-6 left-6 space-y-2">
              <h3 className="font-display text-lg font-semibold text-white">
                01. Client-Side Detection & Checksum Verification
              </h3>
              <p className="max-w-xl text-xs leading-relaxed text-slate-300">
                Real-time Web Worker scanning validates payment cards with Luhn mod-10 and Aadhaar candidates with UIDAI Verhoeff checksums, cutting false positives without sending a single byte upstream.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-6 lg:col-span-5">
            <div className="pg-card-lift flex-1 rounded-xl border border-slate-200 bg-white p-6 dark:border-[#152922] dark:bg-[#081310]">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                02. Multi-File Bulk & Reversible Pseudonyms
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Drag and drop batches of TXT and CSV documents to sanitize simultaneously while sharing deterministic synthetic aliases across files inside volatile RAM.
              </p>
            </div>

            <div className="pg-card-lift flex-1 rounded-xl border border-slate-200 bg-white p-6 dark:border-[#152922] dark:bg-[#081310]">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                03. Sanitized PDF, CSV & Comparison Exports
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Inspect side-by-side red/green comparisons and generate multi-page redacted PDFs, header-preserved CSVs, and zero-PII compliance reports locally.
              </p>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearMappingsOpen}
        title="Reset session pseudonym mappings?"
        description="This permanently clears all in-memory pseudonym mappings for the current session. Future pseudonymizations will generate fresh synthetic tokens."
        confirmLabel="Reset Mappings"
        destructive
        onConfirm={() => {
          clearSessionMappings();
          setConfirmClearMappingsOpen(false);
        }}
        onCancel={() => setConfirmClearMappingsOpen(false)}
      />
    </div>
  );
}
