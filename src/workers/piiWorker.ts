import type { DetectionRule, DetectedEntity, AppSettings } from '../types/privacy';
import { detectPII } from '../lib/pii/detector';

export interface WorkerDetectRequest {
  requestId: number;
  text: string;
  rules: DetectionRule[];
  settings: Pick<AppSettings, 'strictLuhnValidation' | 'strictVerhoeffCheck'>;
}

export interface WorkerDetectResponse {
  requestId: number;
  entities: DetectedEntity[];
}

self.onmessage = (event: MessageEvent<WorkerDetectRequest>) => {
  const { requestId, text, rules, settings } = event.data;
  const entities = detectPII(text, rules, {
    strictLuhnValidation: settings.strictLuhnValidation,
    strictVerhoeffCheck: settings.strictVerhoeffCheck,
  });

  const response: WorkerDetectResponse = {
    requestId,
    entities,
  };
  self.postMessage(response);
};
