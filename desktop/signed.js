import { createHash, createPublicKey, verify } from 'node:crypto';

export const SIGNED = 'https://raw.githubusercontent.com/adameheaney/flipbook/signed/';
const AGAIN_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 30 * 60 * 1000;
const MOST_BYTES = 256 * 1024;
const RANK = { main: 0, backup: 1 };

export const folderOf = ({ main, backup }) => createHash('sha256').update(`${main} ${backup}`).digest('hex').slice(0, 16);

export const signedBytes = (kind, payload) => Buffer.concat([Buffer.from(`flipbook ${kind} 1\n`), payload]);

export function openSigned(text, kind, keys) {
  const { payload, by, signature } = JSON.parse(text);
  if (typeof payload !== 'string' || typeof signature !== 'string' || !Object.hasOwn(RANK, by) || !keys[by]) throw new Error('It is not signed with a key of Flipbook.');
  const bytes = Buffer.from(payload, 'base64');
  const key = createPublicKey({ key: Buffer.from(keys[by], 'base64'), format: 'der', type: 'spki' });
  if (!verify(null, signedBytes(kind, bytes), key, Buffer.from(signature, 'base64'))) throw new Error('Its signature is wrong.');
  const { sequence, data } = JSON.parse(bytes.toString('utf8'));
  if (!Number.isSafeInteger(sequence) || sequence < 1) throw new Error('It has no number.');
  return { by, sequence, data };
}

export const isLater = (a, b) => (a.by === b.by ? a.sequence > b.sequence : RANK[a.by] > RANK[b.by]);

export function createTrust(keys) {
  let retired = false;
  const trusts = (by) => by === 'backup' || !retired;
  return {
    folder: folderOf(keys),
    trusts,
    open(text, kind) {
      const found = openSigned(text, kind, keys);
      if (!trusts(found.by)) throw new Error('Its key is not used any more.');
      if (found.by === 'backup') retired = true;
      return found;
    },
  };
}

async function shortText(res) {
  const parts = [];
  let bytes = 0;
  for await (const part of res.body) {
    bytes += part.length;
    if (bytes > MOST_BYTES) throw new Error('It is too long.');
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

export function createSource({ kind, trust, ask, kept, now = Date.now }) {
  let found = null;
  let next = 0;
  let asking = null;
  const current = () => (found && trust.trusts(found.by) ? found : null);
  const take = (text) => {
    const there = trust.open(text, kind);
    if (current() && !isLater(there, found)) return false;
    found = there;
    return true;
  };
  const look = async () => {
    try {
      const res = await ask(`${SIGNED}${trust.folder}/${kind}.json`);
      if (!res.ok || !res.body) throw new Error(`GitHub answered ${res.status}`);
      const text = await shortText(res);
      next = now() + AGAIN_MS;
      if (take(text)) kept.write(text);
    } catch {
      next = now() + RETRY_MS;
    }
  };
  try {
    take(kept.read());
  } catch {
    found = null;
  }
  return async () => {
    if (now() >= next) await (asking ??= look().finally(() => (asking = null)));
    return current()?.data ?? null;
  };
}
