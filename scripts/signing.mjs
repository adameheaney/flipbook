import { createCipheriv, createDecipheriv, createHash, createPrivateKey, generateKeyPairSync, randomBytes, scryptSync, sign } from 'node:crypto';
import { MOST_LABEL, MOST_TEXT, newsIn } from '../desktop/news.js';
import { openSigned, signedBytes } from '../desktop/signed.js';
import { INSTALLERS } from '../desktop/update.js';

const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
export const LEAST_PASSPHRASE = 16;
const YEAR_MS = 366 * 24 * 60 * 60 * 1000;

export const plain = (text) => String(text).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
const secret = (passphrase, salt, cost = COST) => scryptSync(passphrase.normalize('NFKC'), salt, 32, cost);

export function makeKey() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), privateKey: privateKey.export({ format: 'der', type: 'pkcs8' }) };
}

export function lockKey(by, { privateKey, publicKey }, passphrase) {
  if (passphrase.length < LEAST_PASSPHRASE) throw new Error(`Use a passphrase of at least ${LEAST_PASSPHRASE} characters.`);
  const [salt, iv] = [randomBytes(32), randomBytes(12)];
  const cipher = createCipheriv('aes-256-gcm', secret(passphrase, salt), iv);
  const data = Buffer.concat([cipher.update(privateKey), cipher.final()]);
  const [s, i, tag, d] = [salt, iv, cipher.getAuthTag(), data].map((x) => x.toString('base64'));
  return `${JSON.stringify({ format: 1, by, publicKey, salt: s, iv: i, tag, data: d }, null, 2)}\n`;
}

export function unlockKey(text, passphrase) {
  const { by, ...locked } = JSON.parse(text);
  const [salt, iv, tag, data] = ['salt', 'iv', 'tag', 'data'].map((name) => Buffer.from(locked[name], 'base64'));
  if (tag.length !== 16) throw new Error('This key file is damaged.');
  try {
    const cipher = createDecipheriv('aes-256-gcm', secret(passphrase, salt), iv, { authTagLength: 16 });
    cipher.setAuthTag(tag);
    return { by, key: createPrivateKey({ key: Buffer.concat([cipher.update(data), cipher.final()]), format: 'der', type: 'pkcs8' }) };
  } catch {
    throw new Error('That passphrase does not open this key.');
  }
}

export const passphraseFileOf = (file) => file.replace(/(?:\.key)?\.json$/, '') + '.passphrase.txt';

export const approvalOf = (wanted) => createHash('sha256').update(JSON.stringify(wanted)).digest('hex').slice(0, 12);

export function seal(kind, sequence, data, { by, key }, keys) {
  const payload = Buffer.from(JSON.stringify({ sequence, data }));
  const text = `${JSON.stringify({ payload: payload.toString('base64'), by, signature: sign(null, signedBytes(kind, payload), key).toString('base64') }, null, 2)}\n`;
  openSigned(text, kind, keys);
  return text;
}

export function checkNews(draft, now = Date.now()) {
  const { text, link = null, until } = draft ?? {};
  const news = { id: createHash('sha256').update(JSON.stringify([text, link, until])).digest('hex').slice(0, 16), text, link, until };
  const ends = Date.parse(until);
  if (!(ends > now)) throw new Error('Give an end date that is still to come, such as "until": "2027-03-01".');
  if (ends > now + YEAR_MS) throw new Error('The end date is more than a year away.');
  const shown = newsIn({ news }, now);
  if (!shown) throw new Error(`Give one line of text of at most ${MOST_TEXT} characters. A link needs a label of at most ${MOST_LABEL} characters and an https:// address.`);
  return { ...shown, until };
}

export function filesOf(assets) {
  const names = assets.map((a) => a.name).sort();
  if (names.join() !== [...INSTALLERS].sort().join()) throw new Error(`The release should hold ${INSTALLERS.join(', ')} and nothing else. It holds ${names.map(plain).join(', ') || 'nothing'}.`);
  return Object.fromEntries(assets.map(({ name, size, sha256 }) => [name, { size, sha256 }]));
}

export function readKeys(text) {
  const [, main, backup] = /^export const KEYS = \{ main: '([\w+/=]+)', backup: '([\w+/=]+)' \};\s*$/.exec(text) ?? [];
  if (!main || !backup) throw new Error('That version has no keys in desktop/keys.js.');
  return { main, backup };
}

export function openedWith(text, kind, keys) {
  try {
    return openSigned(text, kind, keys);
  } catch {
    return null;
  }
}

export const retiredIn = (files, keys) => Object.entries(files).some(([kind, text]) => openedWith(text, kind, keys)?.by === 'backup');

export function nextNumber(by, there, kept = 0) {
  const next = Math.max(there?.by === by ? there.sequence : 0, kept) + 1;
  if (!Number.isSafeInteger(next)) throw new Error(`The numbers of the ${by} key are used up, so someone else has it. Run npm run sign -- retire with the backup key.`);
  return next;
}
