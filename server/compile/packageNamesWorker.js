import { parentPort, workerData } from 'node:worker_threads';

const read = async (spec) => {
  const mod = await import(spec);
  return [spec, { names: Object.keys(mod), hasDefault: 'default' in mod }];
};

try {
  parentPort.postMessage({ found: await Promise.all(workerData.map(read)) });
} catch (e) {
  parentPort.postMessage({ error: String(e.message || e) });
}
