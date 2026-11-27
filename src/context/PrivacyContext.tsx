import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  ActivityAction,
  AppSettings,
  DetectionRule,
  LocalActivityEntry,
  PseudonymEntry,
  SanitizationMode,
} from '../types/privacy';

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'success' | 'info' | 'error';
}

export interface CreateRuleInput {
  name: string;
  description: string;
  pattern: string;
  flags: string;
  maskLabel: string;
  priority: number;
  enabled: boolean;
}

interface PrivacyContextValue {
  rules: DetectionRule[];
  settings: AppSettings;
  loadingConfig: boolean;
  configError: string | null;
  reloadConfig: () => Promise<void>;
  toggleRule: (id: string, enabled: boolean) => Promise<void>;
  createRule: (input: CreateRuleInput) => Promise<DetectionRule>;
  updateRule: (id: string, patch: Partial<CreateRuleInput>) => Promise<DetectionRule>;
  deleteRule: (id: string) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  pseudonymStoreRef: React.MutableRefObject<Map<string, PseudonymEntry>>;
  pseudonymVersion: number;
  bumpPseudonymVersion: () => void;
  clearSessionMappings: () => void;
  activityLog: LocalActivityEntry[];
  recordLocalActivity: (entry: Omit<LocalActivityEntry, 'id' | 'timestamp'>) => void;
  clearLocalActivity: () => void;
  toasts: ToastMessage[];
  pushToast: (title: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  defaultMode: 'full_mask',
  strictLuhnValidation: true,
  strictVerhoeffCheck: false,
  preserveCsvHeaders: true,
  autoClearMappingsOnNewInput: false,
  maskTokenStyle: 'brackets',
  updatedAt: new Date().toISOString(),
};

const PrivacyContext = createContext<PrivacyContextValue | null>(null);

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [rules, setRules] = useState<DetectionRule[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loadingConfig, setLoadingConfig] = useState<boolean>(true);
  const [configError, setConfigError] = useState<string | null>(null);

  // Strictly in-memory session storage for pseudonym mappings (never persisted, never sent to server)
  const pseudonymStoreRef = useRef<Map<string, PseudonymEntry>>(new Map());
  const [pseudonymVersion, setPseudonymVersion] = useState(0);

  // Strictly local, non-PII activity log
  const [activityLog, setActivityLog] = useState<LocalActivityEntry[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((title: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, title, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const reloadConfig = useCallback(async () => {
    setLoadingConfig(true);
    setConfigError(null);
    try {
      const [rulesRes, settingsRes] = await Promise.all([
        fetch('/api/rules'),
        fetch('/api/settings'),
      ]);

      if (!rulesRes.ok || !settingsRes.ok) {
        throw new Error('Unable to load rule definitions from the configuration service.');
      }

      const rulesJson = (await rulesRes.json()) as { rules: DetectionRule[] };
      const settingsJson = (await settingsRes.json()) as { settings: AppSettings };

      setRules(rulesJson.rules || []);
      setSettings(settingsJson.settings || DEFAULT_SETTINGS);
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Failed to load configuration.');
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    void reloadConfig();
  }, [reloadConfig]);

  const toggleRule = useCallback(
    async (id: string, enabled: boolean) => {
      const res = await fetch(`/api/rules/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      const json = (await res.json()) as { rule?: DetectionRule; error?: string };
      if (!res.ok || !json.rule) {
        throw new Error(json.error || 'Failed to update rule status');
      }
      setRules((prev) => prev.map((r) => (r.id === id ? json.rule! : r)));
      pushToast(`${json.rule.name} ${enabled ? 'enabled' : 'disabled'}`, 'success');
    },
    [pushToast]
  );

  const createRule = useCallback(
    async (input: CreateRuleInput): Promise<DetectionRule> => {
      const res = await fetch('/api/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const json = (await res.json()) as { rule?: DetectionRule; error?: string };
      if (!res.ok || !json.rule) {
        throw new Error(json.error || 'Failed to create detection rule');
      }
      setRules((prev) => [json.rule!, ...prev].sort((a, b) => b.priority - a.priority));
      pushToast(`Created rule "${json.rule.name}"`, 'success');
      return json.rule;
    },
    [pushToast]
  );

  const updateRule = useCallback(
    async (id: string, patch: Partial<CreateRuleInput>): Promise<DetectionRule> => {
      const res = await fetch(`/api/rules/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as { rule?: DetectionRule; error?: string };
      if (!res.ok || !json.rule) {
        throw new Error(json.error || 'Failed to update detection rule');
      }
      setRules((prev) =>
        prev.map((r) => (r.id === id ? json.rule! : r)).sort((a, b) => b.priority - a.priority)
      );
      pushToast(`Updated rule "${json.rule.name}"`, 'success');
      return json.rule;
    },
    [pushToast]
  );

  const deleteRule = useCallback(
    async (id: string): Promise<void> => {
      const res = await fetch(`/api/rules/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to delete detection rule');
      }
      setRules((prev) => prev.filter((r) => r.id !== id));
      pushToast('Custom rule deleted', 'info');
    },
    [pushToast]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<AppSettings> => {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as { settings?: AppSettings; error?: string };
      if (!res.ok || !json.settings) {
        throw new Error(json.error || 'Failed to update settings');
      }
      setSettings(json.settings);
      pushToast('Detection settings saved', 'success');
      return json.settings;
    },
    [pushToast]
  );

  const bumpPseudonymVersion = useCallback(() => {
    setPseudonymVersion((v) => v + 1);
  }, []);

  const recordLocalActivity = useCallback(
    (entry: {
      action: ActivityAction;
      sourceLabel: string;
      mode: SanitizationMode;
      totalEntities: number;
      categoryCounts: Record<string, number>;
      characterCount: number;
    }) => {
      const record: LocalActivityEntry = {
        ...entry,
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setActivityLog((prev) => [record, ...prev].slice(0, 200));
    },
    []
  );

  const clearSessionMappings = useCallback(() => {
    const count = pseudonymStoreRef.current.size;
    pseudonymStoreRef.current.clear();
    setPseudonymVersion((v) => v + 1);
    recordLocalActivity({
      action: 'clear_mappings',
      sourceLabel: 'In-Memory Session Store',
      mode: 'pseudonymize',
      totalEntities: count,
      categoryCounts: {},
      characterCount: 0,
    });
    pushToast('In-memory pseudonym mappings cleared', 'info');
  }, [pushToast, recordLocalActivity]);

  const clearLocalActivity = useCallback(() => {
    setActivityLog([]);
    pushToast('Local activity log cleared', 'info');
  }, [pushToast]);

  return (
    <PrivacyContext.Provider
      value={{
        rules,
        settings,
        loadingConfig,
        configError,
        reloadConfig,
        toggleRule,
        createRule,
        updateRule,
        deleteRule,
        updateSettings,
        pseudonymStoreRef,
        pseudonymVersion,
        bumpPseudonymVersion,
        clearSessionMappings,
        activityLog,
        recordLocalActivity,
        clearLocalActivity,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </PrivacyContext.Provider>
  );
}

export function usePrivacy() {
  const ctx = useContext(PrivacyContext);
  if (!ctx) {
    throw new Error('usePrivacy must be used inside PrivacyProvider');
  }
  return ctx;
}
