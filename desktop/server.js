import http from 'node:http';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORIGIN, codeFolder, dropOldCode, greetingFile, pipePath, sampleWorkspace, screenOf } from './place.js';

const KEEP_CODE_MS = 5000;

module.enableCompileCache(codeFolder());
const main = process.parentPort;
const tell = (message) => main.postMessage(message);

const waiting = new Map();
const gone = new Set();
let asked = 0;

const ask = (type, id, more) => new Promise((resolve, reject) => {
  waiting.set(`${type}/${id}`, { resolve, reject });
  tell({ type, id, ...more });
});

function openHidden(_bin, url) {
  const id = ++asked;
  return ask('check-open', id, { url }).then(() => ({
    alive: () => !gone.has(id),
    close: () => ask('check-close', id),
    kill: () => tell({ type: 'check-close', id }),
  }));
}

main.on('message', ({ data }) => {
  if (data.type === 'check-gone') return void gone.add(data.id);
  if (data.type === 'stop') return stop();
  const key = `${data.to}/${data.id}`;
  const held = waiting.get(key);
  waiting.delete(key);
  if (data.error) held?.reject(new Error(data.error));
  else held?.resolve(data.value);
});

const OWN = ['FLIPBOOK_CONFIG_DIR', 'FLIPBOOK_WORKSPACE', 'FLIPBOOK_PIPE'].filter((name) => process.env[name]);
const sample = sampleWorkspace(import.meta.dirname);
if (sample) process.env.FLIPBOOK_WORKSPACE = sample;

const { createFlipbook, packageVersion } = await import('../server/handlers.js');
const { VERSIONS, hello, toolList } = await import('../server/mcp/server.js');
const { flipbookApp } = await import('../scripts/start.mjs');

const connector = {
  command: process.env.FLIPBOOK_PROGRAM,
  args: [path.join(path.dirname(fileURLToPath(import.meta.url)), 'flipbook-connector.mjs')],
  env: { ELECTRON_RUN_AS_NODE: '1', ...Object.fromEntries(OWN.map((name) => [name, process.env[name]])) },
};
const flipbook = createFlipbook({ browser: { find: () => 'Flipbook', open: openHidden, own: true }, host: { connector, shoot: (what) => ask('shoot', ++asked, { what }) } });
const server = http.createServer(flipbookApp({ flipbook }));

function keepGreeting() {
  try {
    fs.mkdirSync(path.dirname(greetingFile()), { recursive: true });
    fs.writeFileSync(greetingFile(), JSON.stringify({ versions: VERSIONS, hello: hello(packageVersion()), tools: toolList(), screen: screenOf() }));
  } catch (err) {
    console.error(`Flipbook could not keep its greeting for agents: ${err.message}`);
  }
}

function keepCode() {
  module.flushCompileCache();
  try {
    dropOldCode(module.getCompileCacheDir());
  } catch (err) {
    console.error(`Flipbook could not delete code an earlier version kept: ${err.message}`);
  }
}

function stop() {
  flipbook.close();
  server.close();
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 200);
}

server.once('error', (err) => tell({ type: 'failed', code: err.code, error: err.message }));
if (process.platform !== 'win32') fs.rmSync(pipePath(), { force: true });
server.listen(pipePath(), () => {
  if (process.platform !== 'win32') fs.chmodSync(pipePath(), 0o600);
  flipbook.listening(ORIGIN);
  keepGreeting();
  setTimeout(keepCode, KEEP_CODE_MS).unref();
  tell({ type: 'ready', pipe: pipePath(), versions: process.versions });
});
