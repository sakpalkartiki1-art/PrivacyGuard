import { useState } from 'react';
import { CheckCircle2, Lock, ServerOff, ShieldCheck } from 'lucide-react';
import { usePrivacy } from '../context/PrivacyContext';

interface BoundaryCheckResult {
  status: 'idle' | 'running' | 'verified' | 'failed';
  detail?: string;
}

export function PrivacySecurityPage() {
  const { rules, pseudonymStoreRef, pseudonymVersion } = usePrivacy();
  const [boundaryCheck, setBoundaryCheck] = useState<BoundaryCheckResult>({ status: 'idle' });

  const mappingCount = pseudonymVersion >= 0 ? pseudonymStoreRef.current.size : 0;

  const runBoundaryVerification = async () => {
    setBoundaryCheck({ status: 'running' });
    try {
      const healthRes = await fetch('/api/health');
      const healthJson = (await healthRes.json()) as { status?: string; storageScope?: string };

      const firewallRes = await fetch('/api/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Probe',
          description: 'Boundary check',
          pattern: 'test',
          content: 'prohibited-document-payload',
        }),
      });
      const firewallJson = (await firewallRes.json()) as { code?: string };

      if (
        healthRes.ok &&
        healthJson.status === 'ok' &&
        firewallRes.status === 400 &&
        firewallJson.code === 'PRIVACY_BOUNDARY_REJECTED'
      ) {
        setBoundaryCheck({
          status: 'verified',
          detail: 'Backend health nominal · Privacy boundary middleware actively rejected sensitive payload.',
        });
      } else {
        setBoundaryCheck({
          status: 'failed',
          detail: 'Unexpected response while verifying backend boundary.',
        });
      }
    } catch {
      setBoundaryCheck({
        status: 'failed',
        detail: 'Unable to reach backend configuration endpoint.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      <section className="pg-card-lift rounded-xl border border-slate-200 bg-white p-6 space-y-3 dark:border-[#152922] dark:bg-[#081310]">
        <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400/85">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Zero-Transmission Privacy Architecture
          </h1>
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          PrivacyGuard enforces a strict execution boundary: all text parsing, regex matching, Luhn/Verhoeff checksum validation, overlap resolution, redaction, diffing, CSV cell sanitization, PDF generation, and file exports run exclusively inside your browser. Your documents and detected sensitive values never cross the network to our Express backend or any third-party AI API.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="pg-card-lift rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-[#152922] dark:bg-[#081310]">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400/85" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Browser-Only (Never Transmitted)
            </h2>
          </div>
          <ul className="space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>• Pasted text, uploaded TXT documents, and uploaded CSV files</li>
            <li>• Detected PII match strings (emails, phones, PAN, Aadhaar, cards, IPv4)</li>
            <li>• Sanitized document text, PDF exports, and interactive line-by-line diffs</li>
            <li>• Session pseudonym dictionaries (volatile RAM only, erased on refresh)</li>
            <li>• Local activity counts (stored without snippets or raw values)</li>
          </ul>
          <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums dark:border-[#152922] dark:text-slate-400">
            Current in-memory session aliases:{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {mappingCount}
            </span>
          </div>
        </section>

        <section className="pg-card-lift rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-[#152922] dark:bg-[#081310]">
          <div className="flex items-center gap-2.5">
            <ServerOff className="h-4 w-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Backend Scope (Metadata Only)
            </h2>
          </div>
          <ul className="space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>• Built-in detection rule toggle states and mask labels</li>
            <li>• Custom organization regex rule definitions (ReDoS-validated)</li>
            <li>• Non-sensitive engine preferences (strict Luhn, CSV header preservation)</li>
            <li>• API firewall middleware rejects requests containing document or PII keys</li>
            <li>• Hardened with Helmet headers, origin-checked CORS, and rate limiting</li>
          </ul>
          <div className="border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums dark:border-[#152922] dark:text-slate-400">
            Synced detection rules:{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {rules.length}
            </span>
          </div>
        </section>
      </div>

      <section className="pg-card-lift rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-[#152922] dark:bg-[#081310]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Verify Backend Privacy Firewall
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Sends a synthetic forbidden-key probe (`content`) to confirm the Express API blocks document payloads at the server boundary.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runBoundaryVerification()}
            disabled={boundaryCheck.status === 'running'}
            className="pg-btn-lift rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C] whitespace-nowrap shrink-0"
          >
            {boundaryCheck.status === 'running' ? 'Verifying...' : 'Run Boundary Check'}
          </button>
        </div>

        {boundaryCheck.status !== 'idle' && boundaryCheck.detail && (
          <div
            className={`flex items-center gap-2.5 rounded-lg border px-4 py-3 text-xs ${
              boundaryCheck.status === 'verified'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/50 dark:bg-[#071812] dark:text-emerald-200/90'
                : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-200'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{boundaryCheck.detail}</span>
          </div>
        )}
      </section>
    </div>
  );
}
