import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { TO_QUIT, pipePath } from '../place.js';

const [program, out] = process.argv.slice(2).map((given) => path.resolve(given));
const resources = path.join(path.dirname(program), process.platform === 'darwin' ? '../Resources' : 'resources');
const config = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'flipbook-try-')));
const env = { ...process.env, FLIPBOOK_CONFIG_DIR: config };
delete env.ELECTRON_RUN_AS_NODE;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const connector = spawn(program, [path.join(resources, 'app.asar/desktop/flipbook-connector.mjs')], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
const answers = new Map();
readline.createInterface({ input: connector.stdout }).on('line', (line) => {
  const answer = JSON.parse(line);
  answers.get(answer.id)?.(answer);
});
let asked = 0;
const ask = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++asked;
  const late = setTimeout(() => reject(new Error(`${method} had no answer after 90 seconds`)), 90_000);
  answers.set(id, ({ result, error }) => {
    clearTimeout(late);
    if (error || result.isError) reject(new Error(error?.message ?? result.content[0].text));
    else resolve(result);
  });
  connector.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
});
const tool = (name, args = {}) => ask('tools/call', { name, arguments: args });
const page = () => new Promise((resolve, reject) => http.get({ socketPath: pipePath(env), path: '/', headers: { host: '127.0.0.1' } }, (res) => resolve(res.resume().statusCode)).on('error', reject));

try {
  const { serverInfo } = await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'installed', version: '1' } });
  await tool('flipbook_overview');
  console.log(`An agent opened Flipbook ${serverInfo.version}`);
  if ((await page()) !== 200) throw new Error('The page did not open');
  const { content } = await tool('flipbook_screenshot', { kind: 'component', name: 'Button' });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `button-${process.platform}-${process.arch}.png`), Buffer.from(content.find((c) => c.type === 'image').data, 'base64'));
  console.log(content[0].text);
  spawn(program, [TO_QUIT], { env, stdio: 'ignore' });
  for (let i = 0; await page().catch(() => 0); i++) {
    if (i > 40) throw new Error('Flipbook did not quit');
    await wait(250);
  }
  console.log('It quit when asked');
} finally {
  connector.kill();
}
process.exit(0);
