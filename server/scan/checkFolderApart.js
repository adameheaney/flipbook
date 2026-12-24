import { Worker } from 'node:worker_threads';
import * as S from '../store.js';

export const CHECK_LIMIT_MS = 15000;

export function checkFolderApart(input, { limit = CHECK_LIMIT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./checkFolderWorker.js', import.meta.url), { workerData: String(input ?? '') });
    const end = (settle, value) => {
      clearTimeout(timer);
      worker.terminate();
      settle(value);
    };
    const timer = setTimeout(() => end(reject, new S.HttpError(504, 'That folder took too long to check. You can still open it.')), limit);
    worker.once('message', ({ found, status, error }) => (found ? end(resolve, found) : end(reject, new S.HttpError(status, error))));
    worker.once('error', (e) => end(reject, new S.HttpError(500, `Flipbook could not check that folder: ${e.message}`)));
    worker.once('exit', () => end(reject, new S.HttpError(500, 'Flipbook could not check that folder.')));
  });
}
