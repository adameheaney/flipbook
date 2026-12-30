import path from 'node:path';
import { disconnectAll } from '../server/agents/index.js';

delete process.env.ELECTRON_RUN_AS_NODE;
const failed = await disconnectAll({ command: process.execPath, args: [path.join(import.meta.dirname, 'flipbook-connector.mjs')] });
for (const why of failed) console.error(why);
process.exit(failed.length ? 1 : 0);
