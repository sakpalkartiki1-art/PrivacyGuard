import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AppSettings, DetectionRule } from '../src/types/privacy.ts';
import { BUILT_IN_RULES, DEFAULT_SETTINGS } from '../src/lib/pii/defaultRules.ts';

interface ConfigDatabase {
  rules: DetectionRule[];
  settings: AppSettings;
}

export { BUILT_IN_RULES, DEFAULT_SETTINGS };

function getDefaultDataPath(): string {
  return process.env.PRIVACYGUARD_DATA_FILE || path.resolve(process.cwd(), 'data', 'privacyguard-config.json');
}

export class ConfigStore {
  private readonly filePath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath = filePath || getDefaultDataPath();
  }

  private async readDb(): Promise<ConfigDatabase> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<ConfigDatabase>;
      const existingRules = Array.isArray(parsed.rules) ? parsed.rules : [];

      // Ensure all built-in rules remain present
      const byId = new Map(existingRules.map((r) => [r.id, r]));
      const mergedRules: DetectionRule[] = BUILT_IN_RULES.map((builtin) => {
        const saved = byId.get(builtin.id);
        return saved
          ? {
              ...builtin,
              enabled: saved.enabled,
              maskLabel: saved.maskLabel || builtin.maskLabel,
              updatedAt: saved.updatedAt || builtin.updatedAt,
            }
          : builtin;
      });
      for (const rule of existingRules) {
        if (!rule.isBuiltIn) {
          mergedRules.push(rule);
        }
      }

      return {
        rules: mergedRules,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
        },
      };
    } catch {
      const initial: ConfigDatabase = {
        rules: BUILT_IN_RULES.map((r) => ({ ...r })),
        settings: { ...DEFAULT_SETTINGS },
      };
      await this.writeDb(initial);
      return initial;
    }
  }

  private async writeDb(db: ConfigDatabase): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.filePath);
  }

  private enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async listRules(): Promise<DetectionRule[]> {
    const db = await this.readDb();
    return db.rules.sort((a, b) => b.priority - a.priority);
  }

  async createRule(input: {
    name: string;
    description: string;
    pattern: string;
    flags: string;
    maskLabel: string;
    priority: number;
    enabled: boolean;
  }): Promise<DetectionRule> {
    return this.enqueueWrite(async () => {
      const db = await this.readDb();
      const now = new Date().toISOString();
      const cleanFlags = input.flags.includes('g') ? input.flags : `${input.flags}g`;
      const newRule: DetectionRule = {
        id: `rule_custom_${crypto.randomBytes(6).toString('hex')}`,
        name: input.name,
        description: input.description,
        category: 'custom',
        isBuiltIn: false,
        enabled: input.enabled,
        pattern: input.pattern,
        flags: cleanFlags,
        maskLabel: input.maskLabel,
        priority: input.priority,
        createdAt: now,
        updatedAt: now,
      };
      db.rules.push(newRule);
      await this.writeDb(db);
      return newRule;
    });
  }

  async updateRule(
    id: string,
    patch: {
      name?: string;
      description?: string;
      pattern?: string;
      flags?: string;
      maskLabel?: string;
      priority?: number;
      enabled?: boolean;
    }
  ): Promise<{ rule: DetectionRule | null; forbiddenBuiltInEdit?: boolean }> {
    return this.enqueueWrite(async () => {
      const db = await this.readDb();
      const index = db.rules.findIndex((r) => r.id === id);
      if (index === -1) return { rule: null };

      const existing = db.rules[index];
      if (
        existing.isBuiltIn &&
        (patch.pattern !== undefined || patch.flags !== undefined || patch.name !== undefined)
      ) {
        return { rule: null, forbiddenBuiltInEdit: true };
      }

      const now = new Date().toISOString();
      const nextFlags =
        patch.flags !== undefined
          ? patch.flags.includes('g')
            ? patch.flags
            : `${patch.flags}g`
          : existing.flags;

      const updated: DetectionRule = {
        ...existing,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.pattern !== undefined ? { pattern: patch.pattern } : {}),
        flags: nextFlags,
        ...(patch.maskLabel !== undefined ? { maskLabel: patch.maskLabel } : {}),
        ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        updatedAt: now,
      };

      db.rules[index] = updated;
      await this.writeDb(db);
      return { rule: updated };
    });
  }

  async deleteRule(id: string): Promise<{ deleted: boolean; isBuiltIn?: boolean }> {
    return this.enqueueWrite(async () => {
      const db = await this.readDb();
      const target = db.rules.find((r) => r.id === id);
      if (!target) return { deleted: false };
      if (target.isBuiltIn) return { deleted: false, isBuiltIn: true };

      db.rules = db.rules.filter((r) => r.id !== id);
      await this.writeDb(db);
      return { deleted: true };
    });
  }

  async getSettings(): Promise<AppSettings> {
    const db = await this.readDb();
    return db.settings;
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    return this.enqueueWrite(async () => {
      const db = await this.readDb();
      db.settings = {
        ...db.settings,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      await this.writeDb(db);
      return db.settings;
    });
  }
}
