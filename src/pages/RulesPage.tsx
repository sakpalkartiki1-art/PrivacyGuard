import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { usePrivacy, type CreateRuleInput } from '../context/PrivacyContext';
import { CATEGORY_META } from '../lib/pii/categoryStyles';
import { isSafeRegex } from '../lib/pii/validators';
import type { DetectionRule, SanitizationMode } from '../types/privacy';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface RuleFormState {
  name: string;
  description: string;
  pattern: string;
  flags: string;
  maskLabel: string;
  priority: number;
  enabled: boolean;
}

const INITIAL_FORM: RuleFormState = {
  name: '',
  description: '',
  pattern: '',
  flags: 'g',
  maskLabel: 'CUSTOM_REDACTED',
  priority: 60,
  enabled: true,
};

export function RulesPage() {
  const {
    rules,
    settings,
    loadingConfig,
    toggleRule,
    createRule,
    updateRule,
    deleteRule,
    updateSettings,
    pushToast,
  } = usePrivacy();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<DetectionRule | null>(null);
  const [form, setForm] = useState<RuleFormState>(INITIAL_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sandboxInput, setSandboxInput] = useState('Employee ID: EMP-48291 | API Token: pg_live_9821a4c2');
  const [ruleToDelete, setRuleToDelete] = useState<DetectionRule | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const builtInRules = useMemo(() => rules.filter((r) => r.isBuiltIn), [rules]);
  const customRules = useMemo(() => rules.filter((r) => !r.isBuiltIn), [rules]);

  const regexCheck = useMemo(
    () => (form.pattern ? isSafeRegex(form.pattern, form.flags) : { safe: true }),
    [form.pattern, form.flags]
  );

  const sandboxMatches = useMemo(() => {
    if (!form.pattern || !regexCheck.safe) return [];
    try {
      const cleanFlags = form.flags.includes('g') ? form.flags : `${form.flags}g`;
      const re = new RegExp(form.pattern, cleanFlags);
      const matches: string[] = [];
      let m: RegExpExecArray | null;
      let guard = 0;
      while ((m = re.exec(sandboxInput)) !== null && guard < 50) {
        if (m[0].length === 0) {
          re.lastIndex += 1;
          continue;
        }
        matches.push(m[0]);
        guard += 1;
      }
      return matches;
    } catch {
      return [];
    }
  }, [form.pattern, form.flags, regexCheck.safe, sandboxInput]);

  const openCreateModal = () => {
    setEditingRule(null);
    setForm(INITIAL_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rule: DetectionRule) => {
    setEditingRule(rule);
    setForm({
      name: rule.name,
      description: rule.description,
      pattern: rule.pattern,
      flags: rule.flags,
      maskLabel: rule.maskLabel,
      priority: rule.priority,
      enabled: rule.enabled,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleToggle = async (rule: DetectionRule) => {
    try {
      await toggleRule(rule.id, !rule.enabled);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to toggle rule', 'error');
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const check = isSafeRegex(form.pattern, form.flags);
    if (!check.safe) {
      setFormError(check.error || 'Invalid regular expression');
      return;
    }

    const payload: CreateRuleInput = {
      name: form.name.trim(),
      description: form.description.trim(),
      pattern: form.pattern,
      flags: form.flags.trim() || 'g',
      maskLabel: form.maskLabel.trim().toUpperCase(),
      priority: Number(form.priority),
      enabled: form.enabled,
    };

    setSubmitting(true);
    try {
      if (editingRule) {
        await updateRule(editingRule.id, payload);
      } else {
        await createRule(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save rule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettingChange = async (patch: Parameters<typeof updateSettings>[0]) => {
    setSavingSettings(true);
    try {
      await updateSettings(patch);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] space-y-6">
      <div className="pg-card-lift flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-[#152922] dark:bg-[#081310] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Detection Rule Registry
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Configure built-in PII detectors and custom regex patterns. Rule definitions sync with the backend; all scanning executes locally in your browser.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="pg-btn-lift inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Custom Rule</span>
        </button>
      </div>

      {/* Built-In Rules Table */}
      <section className="pg-card-lift rounded-xl border border-slate-200 bg-white dark:border-[#152922] dark:bg-[#081310]">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-[#152922]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Built-In Detectors</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Core detectors with checksum and syntax validation.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#152922]">
            <thead className="bg-slate-50 dark:bg-[#050D0A]">
              <tr>
                <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Rule</th>
                <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Category</th>
                <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Mask Token</th>
                <th className="px-5 py-3 text-right font-medium text-slate-600 dark:text-slate-400">Priority</th>
                <th className="px-5 py-3 text-right font-medium text-slate-600 dark:text-slate-400">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#11221C]">
              {loadingConfig ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-slate-500 dark:text-slate-400">
                    Loading built-in detection rules...
                  </td>
                </tr>
              ) : (
                builtInRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-50/60 dark:hover:bg-[#0B1914]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-white">{rule.name}</div>
                      <div className="mt-0.5 text-slate-500 dark:text-slate-400">{rule.description}</div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 whitespace-nowrap dark:text-slate-300">
                      {CATEGORY_META[rule.category].label}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-slate-700 whitespace-nowrap dark:text-slate-300">
                      [{rule.maskLabel}]
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {rule.priority}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.enabled}
                        onClick={() => void handleToggle(rule)}
                        className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          rule.enabled
                            ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-[#0D261D] dark:text-emerald-300/90 dark:hover:bg-[#133529]'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#0B1914] dark:text-slate-400 dark:hover:bg-[#10231C]'
                        }`}
                      >
                        {rule.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Custom Rules Section */}
      <section className="pg-card-lift rounded-xl border border-slate-200 bg-white dark:border-[#152922] dark:bg-[#081310]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#152922]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Custom Regex Rules</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Domain-specific patterns such as internal employee IDs, account tokens, or project codes.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {customRules.length} {customRules.length === 1 ? 'rule' : 'rules'}
          </span>
        </div>

        {customRules.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-white">No custom detection rules yet</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create a custom regex rule to detect organization-specific identifiers locally in the browser.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create First Custom Rule</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-[#152922]">
              <thead className="bg-slate-50 dark:bg-[#050D0A]">
                <tr>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Rule</th>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Pattern</th>
                  <th className="px-5 py-3 font-medium text-slate-600 dark:text-slate-400">Mask Token</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-600 dark:text-slate-400">Priority</th>
                  <th className="px-5 py-3 text-right font-medium text-slate-600 dark:text-slate-400">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#11221C]">
                {customRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-50/60 dark:hover:bg-[#0B1914]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-white">{rule.name}</div>
                      <div className="mt-0.5 text-slate-500 dark:text-slate-400">{rule.description}</div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-slate-700 max-w-xs truncate dark:text-slate-300">
                      /{rule.pattern}/{rule.flags}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-slate-700 whitespace-nowrap dark:text-slate-300">
                      [{rule.maskLabel}]
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {rule.priority}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggle(rule)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                            rule.enabled
                              ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-[#0D261D] dark:text-emerald-300/90 dark:hover:bg-[#133529]'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#0B1914] dark:text-slate-400 dark:hover:bg-[#10231C]'
                          }`}
                        >
                          {rule.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(rule)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-[#1B352C] dark:text-slate-300 dark:hover:bg-[#0B1914] dark:hover:text-white"
                          aria-label={`Edit ${rule.name}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRuleToDelete(rule)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-[#1B352C] dark:text-slate-300 dark:hover:bg-rose-950/70 dark:hover:text-rose-400"
                          aria-label={`Delete ${rule.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Engine & Validation Settings */}
      <section className="pg-card-lift rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-[#152922] dark:bg-[#081310]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Engine & Validation Settings
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Non-sensitive application preferences persisted via the backend API.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="default-mode-select"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Default Sanitization Mode
            </label>
            <select
              id="default-mode-select"
              disabled={savingSettings}
              value={settings.defaultMode}
              onChange={(e) =>
                void handleSettingChange({ defaultMode: e.target.value as SanitizationMode })
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
            >
              <option value="full_mask">Full Masking</option>
              <option value="partial_mask">Partial Masking</option>
              <option value="pseudonymize">Consistent Pseudonymization</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mask-style-select"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Full Mask Token Style
            </label>
            <select
              id="mask-style-select"
              disabled={savingSettings}
              value={settings.maskTokenStyle}
              onChange={(e) =>
                void handleSettingChange({
                  maskTokenStyle: e.target.value as 'brackets' | 'asterisks',
                })
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
            >
              <option value="brackets">Labeled Tokens ([EMAIL_REDACTED])</option>
              <option value="asterisks">Fixed-Character Asterisks (********)</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2 text-xs dark:divide-[#152922] dark:border-[#152922]">
          <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
            <div>
              <div className="font-medium text-slate-900 dark:text-white">
                Strict Luhn Checksum Validation
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                Only flag 13–19 digit card candidates that pass the Luhn mod-10 checksum.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.strictLuhnValidation}
              disabled={savingSettings}
              onChange={(e) =>
                void handleSettingChange({ strictLuhnValidation: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600 dark:border-slate-600 dark:bg-[#050D0A]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
            <div>
              <div className="font-medium text-slate-900 dark:text-white">
                Strict Verhoeff Checksum for Aadhaar
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                Require valid UIDAI Verhoeff checksum on 12-digit Aadhaar candidates (reduces false positives on generic 12-digit IDs).
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.strictVerhoeffCheck}
              disabled={savingSettings}
              onChange={(e) =>
                void handleSettingChange({ strictVerhoeffCheck: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600 dark:border-slate-600 dark:bg-[#050D0A]"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-3 cursor-pointer">
            <div>
              <div className="font-medium text-slate-900 dark:text-white">
                Preserve CSV Header Row
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                Keep the first row of uploaded CSV files unredacted as column headers.
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.preserveCsvHeaders}
              disabled={savingSettings}
              onChange={(e) =>
                void handleSettingChange({ preserveCsvHeaders: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600 dark:border-slate-600 dark:bg-[#050D0A]"
            />
          </label>
        </div>
      </section>

      {/* Create / Edit Custom Rule Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#1B352C] dark:bg-[#081310]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-[#152922]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingRule ? 'Edit Custom Detection Rule' : 'Create Custom Detection Rule'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-[#0D1E18] dark:hover:text-slate-200"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitForm(e)} className="mt-4 space-y-4 text-xs">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    Rule Name
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Employee Identifier"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    Mask Label
                  </label>
                  <input
                    required
                    pattern="[A-Z0-9_]+"
                    value={form.maskLabel}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, maskLabel: e.target.value.toUpperCase() }))
                    }
                    placeholder="EMP_ID_REDACTED"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  required
                  minLength={3}
                  maxLength={240}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Describe what identifier this pattern targets"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_100px_90px]">
                <div className="space-y-1.5">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    Regex Pattern
                  </label>
                  <input
                    required
                    value={form.pattern}
                    onChange={(e) => setForm((f) => ({ ...f, pattern: e.target.value }))}
                    placeholder="\bEMP-\d{5}\b"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">Flags</label>
                  <input
                    value={form.flags}
                    onChange={(e) => setForm((f) => ({ ...f, flags: e.target.value }))}
                    placeholder="g"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-medium text-slate-700 dark:text-slate-300">
                    Priority
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono tabular-nums text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#050D0A] dark:text-slate-100"
                  />
                </div>
              </div>

              {!regexCheck.safe && <p className="text-rose-600 dark:text-rose-400">{regexCheck.error}</p>}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 dark:border-[#152922] dark:bg-[#050D0A]">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Local Regex Test Sandbox
                  </span>
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {sandboxMatches.length} {sandboxMatches.length === 1 ? 'match' : 'matches'}
                  </span>
                </div>
                <input
                  value={sandboxInput}
                  onChange={(e) => setSandboxInput(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-[#1B352C] dark:bg-[#081310] dark:text-slate-100"
                  placeholder="Type test text locally..."
                />
                {sandboxMatches.length > 0 && (
                  <div className="font-mono text-slate-700 dark:text-emerald-300">
                    Matched: {sandboxMatches.join(' · ')}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-[#152922]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1B352C] dark:bg-[#0B1914] dark:text-slate-200 dark:hover:bg-[#10231C]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !regexCheck.safe}
                  className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#14533D] dark:text-emerald-50 dark:hover:bg-[#19674C]"
                >
                  {submitting ? 'Saving...' : editingRule ? 'Save Changes' : 'Create Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(ruleToDelete)}
        title="Delete custom rule?"
        description={`Are you sure you want to delete "${ruleToDelete?.name}"? This only deletes the rule pattern configuration.`}
        confirmLabel="Delete Rule"
        destructive
        onConfirm={() => {
          if (ruleToDelete) {
            void deleteRule(ruleToDelete.id);
          }
          setRuleToDelete(null);
        }}
        onCancel={() => setRuleToDelete(null)}
      />
    </div>
  );
}
