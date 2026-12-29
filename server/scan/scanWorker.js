import { parentPort } from 'node:worker_threads';
import { keptTexts } from './safeRead.js';
import { scanFresh } from './scan.js';

const texts = keptTexts();
parentPort.on('message', (key) => parentPort.postMessage(scanFresh(key, texts)));
