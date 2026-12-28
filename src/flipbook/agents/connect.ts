export type AgentId = 'claude-code' | 'codex' | 'antigravity';
export type Agent = { id: AgentId; name: string; installed: boolean; connected: boolean; account?: { email?: string; key?: boolean }; links?: boolean; comments?: boolean; turnedOff?: boolean; otherAddress?: string; replaces?: 'address' | 'program'; heard: number; active: boolean; command: string; removeCommand: string };
export type Status = { client: { name: string; version: string } | null; heard: number; connected: boolean; reached: string[] };
export type LinkStep = 'read' | 'setup' | 'tokens' | 'draw';
export type Link = { agent: AgentId; name: string; state: 'working' | 'done' | 'failed' | 'stopped'; step: LinkStep; file: string; said: string; startedAt: number; sync: Synced };
export type Differ = { path: string; name: string; mode: 'light' | 'dark'; yours: string; app: string };
export type Synced = { components: string[]; shells: string[]; tokens: number; sameName: { name: string; file: string }[]; differs: Differ[] };
export type Connector = { command: string; args: string[]; env?: Record<string, string> };
export type AgentsNow = { connector?: Connector; agents: Agent[]; status: Status; link?: Link | null; syncWith?: AgentId };

export type Doing = { what: 'adding' | 'removing' | 'failed' | 'added'; said?: string };
export type AgentRow = { at: 'none' | 'ready' | 'busy' | 'failed' | 'added' | 'hello'; line: string; does: '' | 'get' | 'connect' | 'replace' | 'disconnect' | 'stop' };

export const SITES: Record<AgentId, string> = { 'claude-code': 'https://claude.com/claude-code', codex: 'https://openai.com/codex', antigravity: 'https://antigravity.google' };

export function signedIn({ account }: Agent, { at }: AgentRow) {
  if (at !== 'hello' && at !== 'added' && at !== 'ready') return '';
  if (account?.email) return `Signed in as ${account.email}`;
  return account?.key ? 'Signed in with an API key' : '';
}

export function rowOf(a: Agent, doing: Doing | undefined, first: boolean, linking = false): AgentRow {
  if (linking) return { at: 'busy', line: 'Linking your app', does: 'stop' };
  if (doing?.what === 'adding') return { at: 'busy', line: 'Adding Flipbook to its settings', does: '' };
  if (doing?.what === 'removing') return { at: 'busy', line: 'Taking Flipbook out of its settings', does: '' };
  if (a.connected && a.heard > 0) return { at: 'hello', line: 'Connected', does: 'disconnect' };
  if (a.connected) return { at: 'added', line: doing?.what === 'added' ? `Added. Open a new ${a.name} chat to finish` : `Added. It says hello once you open a ${a.name} chat`, does: 'disconnect' };
  if (!a.installed) return { at: 'none', line: 'Not on this computer', does: 'get' };
  const does = a.replaces ? 'replace' : 'connect';
  if (doing?.what === 'failed') return { at: 'failed', line: doing.said || `Couldn’t add it. ${a.name} didn’t answer`, does };
  if (a.turnedOff) return { at: 'ready', line: 'Flipbook is there, but turned off in its settings', does };
  if (a.replaces) return { at: 'ready', line: 'Its settings have something else named flipbook. Connecting replaces it', does };
  if (a.comments) return { at: 'ready', line: 'Connected through another copy of Flipbook. Connect moves it to this one', does };
  if (a.otherAddress) return { at: 'ready', line: `Connected to a Flipbook at ${a.otherAddress}`, does };
  return { at: 'ready', line: first ? 'Recommended. It’s on this computer' : 'On this computer', does };
}

export const connectorText = (connector: Connector) => JSON.stringify({ mcpServers: { flipbook: connector } }, null, 2);
export const anyInstalled = (now: AgentsNow) => now.agents.some((a) => a.installed);
export const linker = (now: AgentsNow | null) => now?.agents.find((a) => a.links && a.id === now.syncWith) ?? now?.agents.find((a) => a.links);
export const anyConnected = (now: AgentsNow | null) => Boolean(now && (now.agents.some((a) => a.connected) || now.status.heard > 0));
export const inOtherCopy = (now: AgentsNow) => now.agents.find((a) => a.comments && !a.connected);
export const noAgent = (now: AgentsNow | null) => Boolean(now) && !now!.agents.some((a) => a.connected) && !now!.status.reached.some((id) => !now!.agents.some((a) => a.id === id && a.comments));
export function whyAlone(now: AgentsNow) {
  const other = inOtherCopy(now);
  return other ? `${other.name} is connected to another copy of Flipbook. Connect it to this one` : 'No agent is connected, so nothing new can be designed';
}
export const lastHeard = (now: AgentsNow | null) => (now ? Math.max(now.status.heard, ...now.agents.map((a) => a.heard)) : 0);
