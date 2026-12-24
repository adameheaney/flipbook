import { toolsNow, instructions, callTool } from './tools.js';
import { forThisMachine, fromFlipbook } from '../origin.js';
import { agentEvents, noteAgentCall, noteAgentHello } from './agentState.js';
import { agentOfClient, markSession } from '../agents/clients.js';
import { movedUnder } from './agentWorkspace.js';
import { randomUUID } from 'node:crypto';
import { loggedCall, runIdOf, setCallEvents } from './agentLog.js';
import { noteHeard, noteWork } from './quiet.js';
import { JOB_HEADER, JOB_OVER, jobOf } from './jobs.js';

setCallEvents(agentEvents);

const MCP_PATH = '/mcp';
const DRAWS = new Set(['flipbook_start_round', 'flipbook_write_variant']);
export const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const result = (id, value) => ({ jsonrpc: '2.0', id, result: value });
const failure = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

const SESSION = /^[\w-]{8,80}$/;
const sessionOf = (req) => (SESSION.test(String(req.headers['mcp-session-id'] || '')) ? String(req.headers['mcp-session-id']) : null);

export const hello = (version, asked = '') => ({
  protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
  capabilities: { tools: { listChanged: false } },
  serverInfo: { name: 'flipbook', title: 'Flipbook', version },
  instructions: instructions(),
});
export const toolList = () => ({ tools: toolsNow().map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, ...(annotations ? { annotations } : {}) })) });

export async function answer(msg, { version = '0.1.0', session = null, jobKey = '' } = {}) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return failure(msg?.id, -32600, 'Not a JSON-RPC 2.0 request.');
  }
  const { id, method } = msg;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
  const notification = id === undefined || id === null;
  if (notification) return null;
  try {
    switch (method) {
      case 'initialize': {
        noteAgentHello(params.clientInfo, session);
        return result(id, hello(version, String(params.protocolVersion || '')));
      }
      case 'ping':
        return result(id, {});
      case 'tools/list':
        return result(id, toolList());
      case 'tools/call': {
        const name = String(params.name || '');
        if (!toolsNow().some((t) => t.name === name)) return failure(id, -32602, `Unknown tool: ${name}`);
        const args = params.arguments || {};
        const job = jobKey ? jobOf(jobKey) : null;
        if (jobKey && !job) return result(id, { content: [{ type: 'text', text: JOB_OVER }], isError: true });
        const answered = await loggedCall(name, args, () => {
          const moved = movedUnder(session, name);
          return moved ? { content: [{ type: 'text', text: moved }], isError: true } : callTool(name, args, { session, job });
        });
        if (DRAWS.has(name)) noteWork(session, runIdOf(args, answered));
        return result(id, answered);
      }
      case 'resources/list':
        return result(id, { resources: [] });
      case 'prompts/list':
        return result(id, { prompts: [] });
      default:
        return failure(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return failure(id, -32603, String(e?.message || e));
  }
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8 * 1024 * 1024) throw new Error('The request is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function drain(req) {
  try {
    for await (const chunk of req) void chunk;
  } catch {
  }
}

function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Connection', 'close');
  if (data === undefined) return res.end();
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

export function mcpMiddleware({ version } = {}) {
  return async (req, res, next) => {
    const url = req.url || '';
    if (url !== MCP_PATH && !url.startsWith(`${MCP_PATH}?`) && !url.startsWith(`${MCP_PATH}/`)) return next();
    if (!forThisMachine(req) || !fromFlipbook(req)) {
      await drain(req);
      return send(res, 403, failure(null, -32000, 'Flipbook answers MCP only from this machine.'));
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      await drain(req);
      return send(res, 405, failure(null, -32000, 'Use POST.'));
    }
    noteAgentCall(Date.now(), sessionOf(req));
    noteHeard(sessionOf(req));
    let parsed;
    try {
      parsed = JSON.parse(await readBody(req));
    } catch {
      return send(res, 400, failure(null, -32700, 'The body is not JSON.'));
    }
    const starts = [parsed].flat().find((m) => m?.method === 'initialize');
    const session = sessionOf(req) ?? (starts ? markSession(agentOfClient(starts.params?.clientInfo), randomUUID()) : null);
    const jobKey = String(req.headers[JOB_HEADER] || '');
    if (starts) res.setHeader('Mcp-Session-Id', session);
    if (Array.isArray(parsed)) {
      if (!parsed.length) return send(res, 400, failure(null, -32600, 'An empty batch.'));
      const out = (await Promise.all(parsed.map((m) => answer(m, { version, session, jobKey })))).filter(Boolean);
      return out.length ? send(res, 200, out) : send(res, 202);
    }
    const out = await answer(parsed, { version, session, jobKey });
    return out ? send(res, 200, out) : send(res, 202);
  };
}
