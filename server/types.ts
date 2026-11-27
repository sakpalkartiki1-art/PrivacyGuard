import { z } from 'zod';
import { isSafeRegex } from '../src/lib/pii/validators.ts';

export const SanitizationModeSchema = z.enum(['full_mask', 'partial_mask', 'pseudonymize']);

export const CreateRuleSchema = z
  .object({
    name: z.string().trim().min(2, 'Rule name must be at least 2 characters').max(80),
    description: z.string().trim().min(3, 'Description is required').max(240),
    pattern: z.string().min(1, 'Regex pattern is required').max(500),
    flags: z
      .string()
      .trim()
      .max(6)
      .regex(/^[gimsuy]*$/, 'Flags may only include g, i, m, s, u, y')
      .default('g'),
    maskLabel: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Z0-9_]+$/, 'Mask label must use uppercase letters, numbers, or underscores')
      .default('CUSTOM_REDACTED'),
    priority: z.number().int().min(1).max(99).default(60),
    enabled: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    const check = isSafeRegex(val.pattern, val.flags);
    if (!check.safe) {
      ctx.addIssue({
        code: 'custom',
        path: ['pattern'],
        message: check.error || 'Unsafe or invalid regular expression',
      });
    }
  });

export const UpdateRuleSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().min(3).max(240).optional(),
    pattern: z.string().min(1).max(500).optional(),
    flags: z
      .string()
      .trim()
      .max(6)
      .regex(/^[gimsuy]*$/)
      .optional(),
    maskLabel: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[A-Z0-9_]+$/)
      .optional(),
    priority: z.number().int().min(1).max(100).optional(),
    enabled: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.pattern !== undefined) {
      const check = isSafeRegex(val.pattern, val.flags ?? 'g');
      if (!check.safe) {
        ctx.addIssue({
          code: 'custom',
          path: ['pattern'],
          message: check.error || 'Unsafe or invalid regular expression',
        });
      }
    }
  });

export const UpdateSettingsSchema = z.object({
  defaultMode: SanitizationModeSchema.optional(),
  strictLuhnValidation: z.boolean().optional(),
  strictVerhoeffCheck: z.boolean().optional(),
  preserveCsvHeaders: z.boolean().optional(),
  autoClearMappingsOnNewInput: z.boolean().optional(),
  maskTokenStyle: z.enum(['brackets', 'asterisks']).optional(),
});
