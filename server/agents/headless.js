import path from 'node:path';
import { HttpError } from '../store.js';
import { SECRET_FOLDERS, SECRET_NAMES } from '../scan/safeRead.js';

const LINE_MAX = 4 * 1024 * 1024;

export const SECRETS = SECRET_NAMES.map((name) => `**/${name}`);
export const claudeKeepsFrom = [...SECRETS, ...SECRET_FOLDERS.map((name) => `**/${name}/**`)].map((p) => `Read(${p})`).join(',');

export function agentEnv(env) {
  if (!env.CLAUDECODE) return env;
  return Object.fromEntries(Object.entries(env).filter(([name]) => name === 'CLAUDE_CONFIG_DIR' || !/^(?:CLAUDE|ANTHROPIC_|MCP_)/.test(name)));
}

export function eachMessage(hear) {
  let held = '';
  return (chunk) => {
    held += chunk;
    const all = held.split('\n');
    held = all.pop();
    if (held.length > LINE_MAX) held = '';
    for (const line of all) {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      if (message && typeof message === 'object') hear(message);
    }
  };
}

export function oneLine(text, most = 600) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim();
  return line.length > most ? `${line.slice(0, most - 3).trimEnd()}...` : line;
}

const text = (value) => (typeof value === 'string' ? value : '');

const CLAUDE = {
  cwd: ({ base }) => base,
  args: ({ folder, config, model, session }) => [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--restricted',
    '--strict-mcp-config',
    '--mcp-config', config,
    '--tools', 'Read,Glob,Grep,Edit,Write',
    '--permission-mode', 'dontAsk',
    '--allowedTools', `Read,Glob,Grep,Edit(${folder}/**),Write(${folder}/**)`,
    '--disallowedTools', claudeKeepsFrom,
    '--model', model,
    ...(session ? ['--resume', session] : []),
  ],
  calls: (message) => (message.type === 'assistant' && Array.isArray(message.message?.content) ? message.message.content.filter((part) => part?.type === 'tool_use') : []),
  hear(message, seen) {
    if (text(message.session_id)) seen.session = message.session_id;
    if (message.type === 'result') Object.assign(seen, { over: true, bad: message.is_error === true || message.subtype !== 'success', said: text(message.result) });
  },
};

const literal = (value) => {
  if (/['\r\n]/.test(value)) throw new HttpError(400, `Flipbook cannot start Codex here: "${value}" has a character it cannot pass on. Copy the request into its chat instead.`);
  return `'${value}'`;
};
const list = (values) => `[${values.map(literal).join(',')}]`;
const table = (entries) => `{${entries.map(([k, v]) => `${literal(k)}=${v}`).join(',')}}`;

const PLAIN_LIMITS = [
  '-c', 'windows.sandbox=unelevated',
  '-c', 'sandbox_workspace_write.network_access=false',
  '-c', 'sandbox_workspace_write.exclude_tmpdir_env_var=true',
  '-c', 'sandbox_workspace_write.exclude_slash_tmp=true',
];

export function codexLimits({ folder, keeps = [], fine }) {
  if (!fine) return PLAIN_LIMITS;
  const inFolder = [[folder, literal('write')], ...keeps.map((p) => [p, literal('read')]), ...SECRETS.map((p) => [p, literal('deny')])];
  return [
    '-c', "default_permissions='flipbook'",
    '-c', `permissions.flipbook.filesystem=${table([['glob_scan_max_depth', '8'], [':root', literal('read')], [':workspace_roots', table(inFolder)]])}`,
    '-c', 'permissions.flipbook.network.enabled=false',
    '-c', 'windows.sandbox=elevated',
  ];
}

export function codexTools({ url, command, args = [], env = {}, header, variable, tools }) {
  const reach = url ? [['url', literal(url)], ['env_http_headers', table([[header, literal(variable)]])]] : [['command', literal(command)], ['args', list(args)], ['env', table(Object.entries(env).map(([k, v]) => [k, literal(v)]))], ['env_vars', list([variable])]];
  return ['-c', `mcp_servers.flipbook=${table([...reach, ['enabled_tools', list(tools)], ['default_tools_approval_mode', literal('approve')], ['tool_timeout_sec', '300']])}`];
}

const CODEX = {
  cwd: ({ base, folder, fine }) => (fine ? base : path.resolve(base, folder)),
  args: ({ base, folder, keeps, fine, tools, model, session }) => [
    'exec',
    ...(fine ? [] : ['-s', 'workspace-write']),
    '-C', fine ? base : path.resolve(base, folder),
    ...(session ? ['resume'] : []),
    '--ignore-user-config',
    '--ignore-rules',
    '--skip-git-repo-check',
    '--json',
    ...(model ? ['-m', model] : []),
    '-c', 'web_search=disabled',
    '-c', 'approval_policy=never',
    '-c', 'project_doc_max_bytes=0',
    ...codexLimits({ folder, keeps, fine }),
    ...(tools ? codexTools(tools) : []),
    ...(session ? [session] : []),
    '-',
  ],
  calls(message) {
    const { item } = message;
    if (message.type === 'item.started' && item?.type === 'mcp_tool_call') return [{ name: `mcp__${item.server}__${item.tool}`, input: item.arguments ?? {} }];
    if (message.type === 'item.completed' && item?.type === 'file_change' && Array.isArray(item.changes)) return item.changes.map((c) => ({ name: 'Write', input: { file_path: text(c?.path) } }));
    return [];
  },
  hear(message, seen) {
    if (message.type === 'thread.started' && text(message.thread_id)) seen.session = message.thread_id;
    if (message.type === 'item.completed' && message.item?.type === 'agent_message') seen.said = text(message.item.text);
    if (message.type === 'turn.completed') Object.assign(seen, { over: true, bad: false });
    if (message.type === 'turn.failed') Object.assign(seen, { over: true, bad: true, said: text(message.error?.message) });
    if (message.type === 'error' && !seen.over) seen.trouble = text(message.message);
  },
};

export const EDITORS = { 'claude-code': CLAUDE, codex: CODEX };
