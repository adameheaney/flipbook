import * as S from './store.js';
import { toolsNow, instructions } from './mcp/tools.js';
import { manual, tokenManual } from './mcp/guide.js';
import { buildPrompt } from './rounds/context.js';
import { ITEM_KINDS } from './kinds.js';

export function agentText() {
  const tools = toolsNow().map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, ...(annotations ? { annotations } : {}) }));
  return {
    instructions: instructions(),
    tools,
    toolsChars: JSON.stringify(tools).length,
    format: manual(),
    tokens: tokenManual(),
  };
}

export const PREVIEW_BRIEF = '(The request you give your agent goes here.)';
const PREVIEW_NOTE = 'A real round carries your request in place of the placeholder, plus any picks and their notes, the current version when your agent revises it, directions and an instruction for the round. This preview shows the brief with none of them.';

export function briefPreview(q = {}) {
  const word = String(q.kind || '').trim();
  if (!word) throw new S.HttpError(400, 'Say which kind: component, scene or shell.');
  const kind = word.toLowerCase() === 'scene' ? 'page' : word.toLowerCase();
  if (!ITEM_KINDS.includes(kind)) throw new S.HttpError(400, `Unknown kind: ${word}.`);
  const name = S.checkName(String(q.name || ''));
  S.getArtifact(kind, name);
  const run = {
    id: 'preview',
    kind,
    name,
    brief: PREVIEW_BRIEF,
    instruction: '',
    picks: [],
    fromCurrent: false,
    count: 1,
  };
  const text = buildPrompt(run);
  return { kind, name, text, chars: text.length, note: PREVIEW_NOTE };
}
