import { parentPort, workerData } from 'node:worker_threads';
import { checkFolder } from '../workspace.js';

try {
  parentPort.postMessage({ found: checkFolder(workerData) });
} catch (e) {
  parentPort.postMessage({ status: e.status || 500, error: String(e.message || e) });
}
