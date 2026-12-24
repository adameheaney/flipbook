import os from 'node:os';
import path from 'node:path';

export const APP_ID = 'flipbook';

export const DATA_DIR = `.${APP_ID}`;

export const EARLIER_DATA_DIR = '.studio';

export const configDir = () => process.env.FLIPBOOK_CONFIG_DIR || path.join(os.homedir(), `.${APP_ID}`);
