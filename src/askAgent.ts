import type { AgentOpen, AgentPick } from './agentSelection';
import { KINDS, isItemKind } from './kinds.ts';
import { splitAttached, type Attached, type ExtraNames } from './attached.ts';
import { VERSION_PICK } from './versions.ts';

type PromptInput = {
  request: string;
  open: AgentOpen | null;
  picks: AgentPick[];
  attached?: Attached[];
  names?: Partial<ExtraNames>;
  named?: boolean;
};

const SCREEN_NAMES: Record<string, string> = {
  home: 'Activity',
  tokens: 'Tokens',
  rules: 'Rules',
  standards: 'Direction',
  board: 'Mood board',
  components: 'Components',
  scenes: 'Scenes',
  shells: 'App shells',
};

export const screenName = (screen: string) => SCREEN_NAMES[screen] || screen.charAt(0).toUpperCase() + screen.slice(1);

export function openText(open: AgentOpen): string {
  if ('screen' in open) return `the ${screenName(open.screen)} screen`;
  const noun = isItemKind(open.kind) ? KINDS[open.kind].noun : open.kind;
  const where = [open.round ? `round ${open.round}` : '', open.variant ? `variant ${open.variant.toUpperCase()}` : ''].filter(Boolean).join(', ');
  return `${noun} ${open.name}${where ? ` (${where})` : ''}`;
}

export function pickText(pick: AgentPick): string {
  if (pick.runId === VERSION_PICK) return `version ${pick.variant.slice(1)}`;
  return `${pick.variant.toUpperCase()} of round ${pick.runId}`;
}

export function buildPrompt({ request, open, picks, attached = [], names = {}, named = false }: PromptInput): string {
  const parts = ['Use the Flipbook MCP tools for this.'];
  const asked = request.trim();
  if (asked) parts.push(asked);

  const lines: string[] = [];
  if (open) lines.push(`Open in Flipbook: ${openText(open)}.`);
  if (picks.length) {
    lines.push(named ? 'My picks, with my notes (pass exactly these as picks, not usePicks):' : 'My picks on the canvas, with my notes (refine them with usePicks: true):');
    for (const p of picks) lines.push(`- ${named ? `runId ${p.runId}, variant ${p.variant}` : pickText(p)}: ${p.note.trim() || '(no note)'}`);
  }
  const { inspiration, flavors, libraries, references, patterns, count } = splitAttached(attached);
  const directions: [string[], string, string, ((id: string) => string) | undefined][] = [
    [flavors, 'Flavor', 'flavors', names.flavor],
    [libraries, 'Library', 'libraries', names.library],
    [references, 'Reference', 'references', names.reference],
    [patterns, 'Pattern', 'patterns', names.pattern],
  ];
  for (const [ids, word, field, name] of directions) {
    if (!ids.length) continue;
    const one = ids.length === 1;
    const said = one ? word : word === 'Library' ? 'Libraries' : `${word}s`;
    lines.push(`${said}: ${ids.map((id) => `${name?.(id) || id} (${id})`).join(', ')}. Pass ${one ? 'this id' : 'these ids'} as ${field}.`);
  }
  if (count) lines.push(`Directions: ${count}.`);
  if (inspiration.length) lines.push(`Built from: ${inspiration.map((r) => `${isItemKind(r.kind) ? KINDS[r.kind].noun : r.kind} ${r.name}`).join(', ')}.`);

  if (lines.length) parts.push(lines.join('\n'));
  return parts.join('\n\n');
}
