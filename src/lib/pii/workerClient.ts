import type { AppSettings, DetectedEntity, DetectionRule } from '../../types/privacy';
import { detectPII } from './detector';
import type { WorkerDetectResponse } from '../../workers/piiWorker';

const WORKER_THRESHOLD_CHARS = 10000;

let workerInstance: Worker | null = null;
let nextRequestId = 1;
const pendingRequests = new Map<number, (entities: DetectedEntity[]) => void>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('../../workers/piiWorker.ts', import.meta.url), {
        type: 'module',
      });
      workerInstance.onmessage = (event: MessageEvent<WorkerDetectResponse>) => {
        const { requestId, entities } = event.data;
        const resolve = pendingRequests.get(requestId);
        if (resolve) {
          pendingRequests.delete(requestId);
          resolve(entities);
        }
      };
      workerInstance.onerror = () => {
        // Fallback smoothly if worker fails to initialize
        workerInstance = null;
      };
    } catch {
      return null;
    }
  }
  return workerInstance;
}

export async function detectPIIAsync(
  text: string,
  rules: DetectionRule[],
  settings: Pick<AppSettings, 'strictLuhnValidation' | 'strictVerhoeffCheck'>
): Promise<{ entities: DetectedEntity[]; processedViaWorker: boolean }> {
  if (text.length >= WORKER_THRESHOLD_CHARS) {
    const worker = getWorker();
    if (worker) {
      const requestId = nextRequestId++;
      const entities = await new Promise<DetectedEntity[]>((resolve) => {
        pendingRequests.set(requestId, resolve);
        worker.postMessage({ requestId, text, rules, settings });
      });
      return { entities, processedViaWorker: true };
    }
  }

  const entities = detectPII(text, rules, {
    strictLuhnValidation: settings.strictLuhnValidation,
    strictVerhoeffCheck: settings.strictVerhoeffCheck,
  });
  return { entities, processedViaWorker: false };
}
