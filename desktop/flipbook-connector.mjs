import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FROM_AGENT, greetingFile, pipePath, whyNotOpened, withScreen } from './place.js';

const START_MS = 45_000;
const STEP_MS = 150;
const REOPEN_MS = 4_000;
const OPENS = new Set(['initialize', 'tools/list', 'tools/call']);
const CLOSED = new Set(['ENOENT', 'ECONNREFUSED']);
const JOB = /^[\w-]{8,80}$/.test(process.env.FLIPBOOK_JOB ?? '') ? process.env.FLIPBOOK_JOB : '';
const EMPTY = { ping: {}, 'resources/list': { resources: [] }, 'resources/templates/list': { resourceTemplates: [] }, 'prompts/list': { prompts: [] } };

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

let greeting = null;
let session = null;
let greeted = null;
let opening = null;

const post = (message) => new Promise((resolve, reject) => {
  const headers = { host: '127.0.0.1', 'content-type': 'application/json', accept: 'application/json', ...(session ? { 'mcp-session-id': session } : {}), ...(JOB ? { 'x-flipbook-job': JOB } : {}) };
  const req = http.request({ socketPath: pipePath(), path: '/mcp', method: 'POST', headers }, (res) => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', (d) => (text += d));
    res.on('error', reject);
    res.on('end', () => {
      if (message.method === 'initialize') session = res.headers['mcp-session-id'] || null;
      try {
        resolve(text.trim() ? JSON.parse(text) : null);
      } catch {
        reject(new Error(`Flipbook answered ${res.statusCode} with something that is not JSON.`));
      }
    });
  });
  req.on('error', reject);
  req.end(JSON.stringify(message));
});

function greet() {
  greeted ??= post(greeting).catch((err) => {
    greeted = null;
    throw err;
  });
  return greeted;
}

function openFlipbook() {
  const env = withScreen(Object.fromEntries(Object.entries(process.env).filter(([name]) => name === 'CLAUDE_CONFIG_DIR' || !/^(?:ELECTRON_RUN_AS_NODE$|CLAUDE|ANTHROPIC_|MCP_)/.test(name))), known()?.screen);
  const packaged = !/[\\/]node_modules[\\/]/.test(process.execPath);
  const args = [...(packaged ? [] : [path.dirname(fileURLToPath(import.meta.url))]), FROM_AGENT];
  const child = spawn(process.execPath, args, { env, cwd: os.homedir(), detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

function known() {
  try {
    return JSON.parse(fs.readFileSync(greetingFile(), 'utf8'));
  } catch {
    return null;
  }
}

function withoutFlipbook({ method, params }) {
  if (EMPTY[method]) return EMPTY[method];
  const kept = method === 'initialize' || method === 'tools/list' ? known() : null;
  if (!kept?.hello || !kept.tools) return null;
  if (method === 'tools/list') return kept.tools;
  const asked = params?.protocolVersion;
  return kept.versions?.includes(asked) ? { ...kept.hello, protocolVersion: asked } : kept.hello;
}

function keepOpening() {
  if (opening && Date.now() - opening.at < REOPEN_MS) return;
  opening = { at: Date.now() };
  openFlipbook();
}

async function reach(message) {
  const until = Date.now() + START_MS;
  let waiting = false;
  for (;;) {
    try {
      if (message.method === 'initialize') greeted = null;
      else if (greeting) await greet();
      const answer = message.method === 'initialize' ? await greet() : await post(message);
      opening = null;
      return answer;
    } catch (err) {
      if (!CLOSED.has(err.code)) throw new Error(/ECONNRESET|EPIPE|socket hang up/.test(`${err.code} ${err.message}`) ? 'Flipbook closed during this call, so it may or may not have finished. Check with flipbook_overview before you repeat it.' : whyNotOpened({ code: err.code, error: err.message }, pipePath()));
      session = null;
      greeted = null;
      const alone = waiting ? null : withoutFlipbook(message);
      if (alone) return { jsonrpc: '2.0', id: message.id, result: alone };
      if (!OPENS.has(message.method)) return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Method not found: ${message.method}` } };
      if (Date.now() > until) throw new Error('Flipbook did not open. Ask the person to open it, then try again.');
      waiting = true;
      keepOpening();
      await wait(STEP_MS);
    }
  }
}

const wants = (message) => message && typeof message === 'object' && message.id !== undefined && message.id !== null;

async function answerTo(message) {
  if (message.method === 'initialize') greeting = message;
  try {
    const answer = await reach(message);
    if (!answer) throw new Error('Flipbook gave no answer.');
    return answer.id === null || answer.id === undefined ? { ...answer, id: message.id } : answer;
  } catch (err) {
    return { jsonrpc: '2.0', id: message.id, error: { code: -32000, message: String(err?.message || err) } };
  }
}

let pending = 0;
let closed = false;
const leave = () => {
  if (closed && !pending) process.stdout.write('', () => process.exit(0));
};

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', async (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return say({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'The line is not JSON.' } });
  }
  const asked = [message].flat().filter(wants);
  if (!asked.length) return;
  pending += 1;
  const answers = await Promise.all(asked.map(answerTo));
  say(Array.isArray(message) ? answers : answers[0]);
  pending -= 1;
  leave();
});
lines.on('close', () => {
  closed = true;
  leave();
});
process.stdout.on('error', () => process.exit(0));
