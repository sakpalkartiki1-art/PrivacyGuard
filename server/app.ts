import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { ConfigStore } from './store.ts';
import { CreateRuleSchema, UpdateRuleSchema, UpdateSettingsSchema } from './types.ts';

const FORBIDDEN_PRIVACY_KEYS = new Set([
  'content',
  'document',
  'documentcontent',
  'rawtext',
  'sanitizedtext',
  'pii',
  'matches',
  'mappings',
  'pseudonyms',
  'pseudonymmap',
  'csvdata',
  'filecontent',
  'snippet',
  'preview',
]);

function containsForbiddenPrivacyKey(obj: unknown, depth = 0): string | null {
  if (depth > 8 || obj === null || typeof obj !== 'object') return null;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = containsForbiddenPrivacyKey(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (FORBIDDEN_PRIVACY_KEYS.has(key.toLowerCase())) {
      return key;
    }
    const nested = containsForbiddenPrivacyKey(value, depth + 1);
    if (nested) return nested;
  }
  return null;
}

function rejectSensitivePayloads(req: Request, res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    const forbiddenKey = containsForbiddenPrivacyKey(req.body);
    if (forbiddenKey) {
      return res.status(400).json({
        error: `Privacy boundary violation: field "${forbiddenKey}" is strictly prohibited on the backend.`,
        code: 'PRIVACY_BOUNDARY_REJECTED',
      });
    }
  }
  next();
}

export function createApiApp(options: { dataFilePath?: string } = {}) {
  const app = express();
  const store = new ConfigStore(options.dataFilePath);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  const allowedOrigins = new Set(
    [process.env.APP_URL, 'http://localhost:3000', 'http://127.0.0.1:3000'].filter(Boolean) as string[]
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow same-origin requests (no Origin header) or configured origins
        if (!origin || allowedOrigins.has(origin) || origin.endsWith('.run.app')) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    })
  );

  if (process.env.NODE_ENV !== 'test') {
    app.use(
      '/api',
      rateLimit({
        windowMs: 60 * 1000,
        limit: 240,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: { error: 'Too many requests, please wait a moment.', code: 'RATE_LIMITED' },
      })
    );
  }

  app.use(express.json({ limit: '64kb' }));
  app.use('/api', rejectSensitivePayloads);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      architecture: 'browser-local-pii-processing',
      storageScope: 'rules-and-settings-metadata-only',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/rules', async (_req, res, next) => {
    try {
      const rules = await store.listRules();
      res.json({ rules });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/rules', async (req, res, next) => {
    try {
      const parsed = CreateRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid rule payload',
          code: 'VALIDATION_ERROR',
          details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }

      const rule = await store.createRule(parsed.data);
      res.status(201).json({ rule });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/rules/:id', async (req, res, next) => {
    try {
      const parsed = UpdateRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid rule update payload',
          code: 'VALIDATION_ERROR',
          details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }

      const result = await store.updateRule(req.params.id, parsed.data);
      if (result.forbiddenBuiltInEdit) {
        return res.status(400).json({
          error: 'Built-in detection rule patterns and names cannot be modified. You can toggle enable/disable or adjust mask labels.',
          code: 'BUILT_IN_IMMUTABLE',
        });
      }
      if (!result.rule) {
        return res.status(404).json({ error: 'Detection rule not found', code: 'NOT_FOUND' });
      }
      res.json({ rule: result.rule });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/rules/:id', async (req, res, next) => {
    try {
      const parsed = UpdateRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid rule update payload',
          code: 'VALIDATION_ERROR',
          details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }

      const result = await store.updateRule(req.params.id, parsed.data);
      if (result.forbiddenBuiltInEdit) {
        return res.status(400).json({
          error: 'Built-in detection rule patterns and names cannot be modified.',
          code: 'BUILT_IN_IMMUTABLE',
        });
      }
      if (!result.rule) {
        return res.status(404).json({ error: 'Detection rule not found', code: 'NOT_FOUND' });
      }
      res.json({ rule: result.rule });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/rules/:id', async (req, res, next) => {
    try {
      const result = await store.deleteRule(req.params.id);
      if (result.isBuiltIn) {
        return res.status(400).json({
          error: 'Built-in detection rules cannot be deleted. Disable the rule instead.',
          code: 'BUILT_IN_IMMUTABLE',
        });
      }
      if (!result.deleted) {
        return res.status(404).json({ error: 'Detection rule not found', code: 'NOT_FOUND' });
      }
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/settings', async (_req, res, next) => {
    try {
      const settings = await store.getSettings();
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/settings', async (req, res, next) => {
    try {
      const parsed = UpdateSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid settings payload',
          code: 'VALIDATION_ERROR',
        });
      }

      const settings = await store.updateSettings(parsed.data);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  // Unknown /api routes return structured JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  // Structured error handler (no sensitive data or raw stack traces leaked)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
    const message =
      status < 500 && err instanceof Error
        ? err.message
        : 'An unexpected server error occurred.';
    res.status(status).json({
      error: message,
      code: status < 500 ? 'BAD_REQUEST' : 'INTERNAL_ERROR',
    });
  });

  return app;
}
