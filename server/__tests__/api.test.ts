// @vitest-environment node
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../app';

const tempDir = path.join(os.tmpdir(), `privacyguard-test-${Date.now()}`);
const dataFilePath = path.join(tempDir, 'config.json');
const app = createApiApp({ dataFilePath });

afterAll(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

describe('PrivacyGuard Backend API', () => {
  it('returns healthy status with local-only metadata scope', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.architecture).toBe('browser-local-pii-processing');
  });

  it('lists built-in rules and supports creating, toggling, and deleting custom rules', async () => {
    const listRes = await request(app).get('/api/rules');
    expect(listRes.status).toBe(200);
    expect(listRes.body.rules.length).toBeGreaterThanOrEqual(6);

    const createRes = await request(app)
      .post('/api/rules')
      .send({
        name: 'Internal Ticket ID',
        description: 'Matches internal support ticket numbers',
        pattern: '\\bTCK-\\d{6}\\b',
        flags: 'g',
        maskLabel: 'TICKET_REDACTED',
        priority: 65,
        enabled: true,
      });

    expect(createRes.status).toBe(201);
    const createdId = createRes.body.rule.id as string;

    const patchRes = await request(app)
      .patch(`/api/rules/${createdId}`)
      .send({ enabled: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.rule.enabled).toBe(false);

    const deleteRes = await request(app).delete(`/api/rules/${createdId}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.deleted).toBe(true);
  });

  it('prevents deleting built-in rules and rejects ReDoS patterns', async () => {
    const deleteBuiltIn = await request(app).delete('/api/rules/rule_email');
    expect(deleteBuiltIn.status).toBe(400);

    const redosRes = await request(app)
      .post('/api/rules')
      .send({
        name: 'Bad Regex',
        description: 'Nested quantifier check',
        pattern: '(a+)+',
        flags: 'g',
        maskLabel: 'BAD_REDACTED',
      });
    expect(redosRes.status).toBe(400);
  });

  it('strictly rejects requests containing prohibited document or PII keys', async () => {
    const res = await request(app)
      .post('/api/rules')
      .send({
        name: 'Probe',
        description: 'Attempt to send document content',
        pattern: 'test',
        content: 'priya@example.com 4532 0151 1283 0366',
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('PRIVACY_BOUNDARY_REJECTED');
  });

  it('reads and updates non-sensitive settings', async () => {
    const updateRes = await request(app)
      .put('/api/settings')
      .send({ defaultMode: 'pseudonymize', strictLuhnValidation: true });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.settings.defaultMode).toBe('pseudonymize');
  });
});
