export const AGENT_IDS = ['claude-code', 'codex', 'antigravity'];

const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function serverName(env = process.env) {
  const name = env.FLIPBOOK_AGENT_NAME || 'flipbook';
  return NAME.test(name) ? name : null;
}

export function agentOfClient(clientInfo) {
  const name = String(clientInfo?.name || '').trim().toLowerCase();
  if (name === 'claude-code') return 'claude-code';
  if (name === 'codex' || name === 'codex-mcp-client') return 'codex';
  return /antigravity/i.test(`${name} ${clientInfo?.title || ''}`) ? 'antigravity' : null;
}

const MARKED = new RegExp(`^(${AGENT_IDS.join('|')})-[0-9a-f]{8}-`);

export const markSession = (id, uuid) => (id ? `${id}-${uuid}` : uuid);

export const agentOfMark = (session) => MARKED.exec(session || '')?.[1] ?? null;
