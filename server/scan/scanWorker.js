import { parentPort, workerData } from 'node:worker_threads';
import { scanFresh } from './scan.js';

parentPort.postMessage(scanFresh(workerData));
