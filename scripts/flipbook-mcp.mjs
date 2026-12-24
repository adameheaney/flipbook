#!/usr/bin/env node
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';

const BASE = String(process.env.FLIPBOOK_URL || 'http://127.0.0.1:5199').replace(/\/+$/, '');
const ENDPOINT = `${BASE}/mcp`;
const SESSION = randomUUID();

const log = (...parts) => process.stderr.write(`[flipbook-mcp] ${parts.join(' ')}\n`);

const emit = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

const isRequest = (m) => m && typeof m === 'object' && !Array.isArray(m) && m.id !== undefined && m.id !== null && typeof m.method === 'string';
const failure = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

function unreachable(error) {
  const code = error?.cause?.code || error?.code || '';
  const why = code === 'ECONNREFUSED' ? 'Flipbook is not running' : `Flipbook could not be reached (${code || String(error?.message || error)})`;
  return `${why}: start it with \`flipbook\` (the installed package), or with \`npm start\` or \`npm run dev\` in the Flipbook folder. The address tried was ${ENDPOINT}.`;
}

const requestsIn = (message) => (Array.isArray(message) ? message.filter(isRequest) : isRequest(message) ? [message] : []);

async function forward(message) {
  const requests = requestsIn(message);
  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Mcp-Session-Id': SESSION },
      body: JSON.stringify(message),
    });
  } catch (e) {
    const text = unreachable(e);
    log(text);
    for (const r of requests) emit(failure(r.id, -32000, text));
    return;
  }
  if (res.status === 202) return;
  let body = '';
  try {
    body = await res.text();
  } catch (e) {
    log('could not read the answer:', String(e?.message || e));
  }
  if (!body.trim()) {
    if (!res.ok) for (const r of requests) emit(failure(r.id, -32000, `Flipbook answered ${res.status} with no body (${ENDPOINT}).`));
    return;
  }
  const type = res.headers.get('content-type') || '';
  const texts = type.includes('text/event-stream')
    ? body
        .split(/\r?\n\r?\n/)
        .map((ev) => ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n'))
        .filter((t) => t.trim())
    : [body];
  let wrote = false;
  for (const text of texts) {
    try {
      const answer = JSON.parse(text);
      if (!Array.isArray(answer) && answer?.error && (answer.id === null || answer.id === undefined) && requests.length) {
        for (const r of requests) emit(failure(r.id, answer.error.code ?? -32000, answer.error.message || `Flipbook answered ${res.status}.`));
      } else emit(answer);
      wrote = true;
    } catch {
      log(`Flipbook answered ${res.status} with something that is not JSON:`, text.slice(0, 200).replace(/\s+/g, ' '));
    }
  }
  if (!wrote) for (const r of requests) emit(failure(r.id, -32603, `Flipbook answered ${res.status} with something that is not JSON (${ENDPOINT}).`));
}

let pending = 0;
let closed = false;
const maybeExit = () => {
  if (closed && pending === 0) process.stdout.write('', () => process.exit(0));
};

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    log('ignored a line that is not JSON:', line.slice(0, 200));
    emit(failure(null, -32700, 'The line is not JSON.'));
    return;
  }
  pending += 1;
  forward(message)
    .catch((e) => {
      log('unexpected error:', String(e?.stack || e));
      for (const r of requestsIn(message)) emit(failure(r.id, -32603, String(e?.message || e)));
    })
    .finally(() => {
      pending -= 1;
      maybeExit();
    });
});
lines.on('close', () => {
  closed = true;
  maybeExit();
});

process.stdout.on('error', (e) => {
  if (e?.code === 'EPIPE') process.exit(0);
  log('stdout error:', String(e?.message || e));
});
process.on('uncaughtException', (e) => log('uncaught:', String(e?.stack || e)));
process.on('unhandledRejection', (e) => log('unhandled:', String(e?.stack || e)));
