import fs from 'node:fs';
import path from 'node:path';

const KEY = `(?:"[^"]*"|'[^']*'|[A-Za-z0-9_-]+)`;
const KEYS = `${KEY}(?:\\s*\\.\\s*${KEY})*`;
const TABLE = new RegExp(`^\\s*\\[\\s*(${KEYS})\\s*\\]\\s*(?:#.*)?$`);
const TABLE_LIST = new RegExp(`^\\s*\\[\\[\\s*${KEYS}\\s*\\]\\]`);
const PAIR = new RegExp(`^\\s*(${KEYS})\\s*=\\s*(.*)$`);
const INLINE_URL = /[{,]\s*(?:url|"url"|'url')\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*')/;

const BRIDGE = /flipbook-(?:mcp|connector)\.mjs/;
const INLINE_OFF = /[{,]\s*["']?enabled["']?\s*=\s*false\b/;

const keysOf = (text) => text.match(new RegExp(KEY, 'g')).map((k) => k.replace(/^(["'])(.*)\1$/, '$2'));

function stringOf(value) {
  const literal = /^'([^']*)'/.exec(value);
  if (literal) return literal[1];
  const basic = /^"(?:[^"\\]|\\.)*"/.exec(value);
  if (!basic) return null;
  try {
    return JSON.parse(basic[0]);
  } catch {
    return null;
  }
}

function stringsOf(value) {
  if (!value.startsWith('[')) return null;
  return [...value.matchAll(/"(?:[^"\\]|\\.)*"|'[^']*'/g)].map(([text]) => stringOf(text));
}

export function tomlEntry(text, name) {
  const want = ['mcp_servers', name];
  const within = (keys) => want.every((k, i) => keys[i] === k);
  let table = [];
  let found = false;
  let url = null;
  let open = null;
  let off = false;
  let bridge = false;
  let command = null;
  let args = null;
  const env = {};
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (open) {
      if (line.includes(open)) open = null;
      continue;
    }
    if (TABLE_LIST.test(line)) {
      table = [null];
      continue;
    }
    const head = TABLE.exec(line);
    if (head) {
      table = keysOf(head[1]);
      if (within(table)) found = true;
      continue;
    }
    if (within(table) && !/^\s*#/.test(line) && BRIDGE.test(line)) bridge = true;
    const pair = PAIR.exec(line);
    if (!pair) continue;
    const keys = [...table, ...keysOf(pair[1])];
    const value = pair[2];
    const quotes = /^(?:\[\s*)?("""|''')/.exec(value)?.[1];
    if (quotes && value.split(quotes).length === 2) open = quotes;
    if (!within(keys)) continue;
    found = true;
    if (keys.length === 3 && keys[2] === 'url') url = stringOf(value);
    if (keys.length === 3 && keys[2] === 'enabled') off = /^false\b/.test(value);
    if (BRIDGE.test(value)) bridge = true;
    if (keys.length === 3 && keys[2] === 'command') command = stringOf(value);
    if (keys.length === 4 && keys[2] === 'env') env[keys[3]] = stringOf(value);
    if (keys.length === 3 && keys[2] === 'args') args = stringsOf(value);
    if (keys.length === 2) {
      url = stringOf(INLINE_URL.exec(value)?.[1] ?? '');
      off = INLINE_OFF.test(value);
    }
  }
  return found ? { url, ...(off ? { off } : {}), ...(bridge ? { bridge } : {}), ...(command ? { command, args: args ?? [], env } : {}) } : null;
}

export function jsonEntry(text, name, fields) {
  let servers;
  try {
    servers = JSON.parse(text.replace(/^\uFEFF/, ''))?.mcpServers;
  } catch {
    return null;
  }
  if (!servers || typeof servers !== 'object' || !Object.hasOwn(servers, name)) return null;
  const entry = servers[name];
  const off = entry?.disabled === true || entry?.enabled === false;
  const bridge = Array.isArray(entry?.args) && entry.args.some((a) => BRIDGE.test(String(a)));
  return { url: fields.map((f) => entry?.[f]).find((v) => typeof v === 'string') ?? null, ...(off ? { off } : {}), ...(bridge ? { bridge } : {}), ...(typeof entry?.command === 'string' ? { command: entry.command, args: Array.isArray(entry.args) ? entry.args.map(String) : [], env: entry.env && typeof entry.env === 'object' ? entry.env : {} } : {}) };
}

export function configFile(id, { home, env }) {
  if (id === 'claude-code') return path.join(env.CLAUDE_CONFIG_DIR || home, '.claude.json');
  if (id === 'codex') return path.join(env.CODEX_HOME || path.join(home, '.codex'), 'config.toml');
  return path.join(home, '.gemini', 'config', 'mcp_config.json');
}

export function codexIsFine(place) {
  if (place.platform !== 'win32') return true;
  let table = '';
  try {
    for (const line of fs.readFileSync(configFile('codex', place), 'utf8').split(/\r?\n/)) {
      const head = /^\s*\[\s*([^\]]+?)\s*\]/.exec(line);
      if (head) table = head[1];
      const value = (table === 'windows' ? /^\s*sandbox\s*=\s*(\S+)/ : table ? null : /^\s*windows\.sandbox\s*=\s*(\S+)/)?.exec(line)?.[1];
      if (value) return stringOf(value) === 'elevated';
    }
  } catch {
  }
  return false;
}

export function readEntry(id, name, place) {
  let text;
  try {
    text = fs.readFileSync(configFile(id, place), 'utf8');
  } catch {
    return null;
  }
  if (id === 'codex') return tomlEntry(text, name);
  return jsonEntry(text, name, id === 'antigravity' ? ['serverUrl', 'url'] : ['url']);
}

function parts(url) {
  try {
    const u = new URL(url);
    return { u, bare: !u.username && !u.password && !u.search && !u.hash };
  } catch {
    return null;
  }
}

const LOCAL = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function sameAddress(a, b) {
  const [x, y] = [parts(a), parts(b)];
  if (!x?.bare || !y?.bare) return false;
  const key = ({ u }) => [u.protocol, LOCAL.has(u.hostname) ? 'local' : u.hostname, u.port, u.pathname.replace(/\/+$/, '')].join(' ');
  return key(x) === key(y);
}

export function sameConnector(entry, connector, platform = process.platform) {
  if (!entry?.command || !connector) return false;
  const key = (words) => words.map((w) => (platform === 'win32' ? w.replaceAll('\\', '/').toLowerCase() : w)).join('\0');
  const own = (env = {}) => Object.keys(env).filter((name) => /^(?:FLIPBOOK_|ELECTRON_)/.test(name)).sort().map((name) => `${name}=${env[name]}`);
  return key([entry.command, ...entry.args, ...own(entry.env)]) === key([connector.command, ...connector.args, ...own(connector.env)]);
}

export function isFlipbookEntry({ url, bridge }) {
  if (bridge) return true;
  const at = parts(url);
  return Boolean(at?.bare) && LOCAL.has(at.u.hostname) && at.u.pathname.replace(/\/+$/, '') === '/mcp';
}

export function safeAddress(url) {
  const at = parts(url);
  if (!at || !/^https?:$/.test(at.u.protocol)) return null;
  return at.u.origin + (at.u.pathname === '/mcp' ? '/mcp' : '');
}
