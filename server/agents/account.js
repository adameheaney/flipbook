import fs from 'node:fs';
import path from 'node:path';
import { configFile } from './config.js';

const EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}$/;

const KEYRING = /^\s*cli_auth_credentials_store\s*=\s*["']keyring["']/m;

const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const emailOf = (value) => (typeof value === 'string' && EMAIL.test(value) ? { email: value } : null);

const READ = {
  'claude-code': (place) => emailOf(json(configFile('claude-code', place))?.oauthAccount?.emailAddress),
  codex: (place) => {
    const config = configFile('codex', place);
    if (fs.existsSync(config) && KEYRING.test(fs.readFileSync(config, 'utf8'))) return null;
    const auth = json(path.join(path.dirname(config), 'auth.json'));
    if (auth?.auth_mode === 'apikey' || (auth?.OPENAI_API_KEY && !auth.auth_mode)) return { key: true };
    const claims = String(auth?.tokens?.id_token ?? '').split('.')[1];
    return claims ? emailOf(JSON.parse(Buffer.from(claims, 'base64url').toString('utf8'))?.email) : null;
  },
};

export function accountOf(id, place) {
  try {
    return READ[id]?.(place) ?? null;
  } catch {
    return null;
  }
}
