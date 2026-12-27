export type AgentApp = { id: string; name: string; link: string };

export const AGENT_APPS: AgentApp[] = [
  { id: 'claude', name: 'Claude', link: 'claude://' },
  { id: 'chatgpt', name: 'ChatGPT', link: 'codex://' },
  { id: 'antigravity', name: 'Antigravity', link: 'antigravity://' },
  { id: 't3', name: 'T3 Code', link: 't3code://' },
  { id: 'hermes', name: 'Hermes', link: 'hermes://launch' },
];

export const JUST_COPY = 'copy';
const KEY = 'flipbook.agentApp';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const appOf = (choice: string | null) => AGENT_APPS.find((a) => a.id === choice) ?? null;
const known = (choice: string | null) => (choice === JUST_COPY || appOf(choice) ? choice : null);

export function createAgentApp(store: Store) {
  const heard = new Set<() => void>();
  let choice = known(store.getItem(KEY));
  return {
    subscribe: (fn: () => void) => {
      heard.add(fn);
      return () => void heard.delete(fn);
    },
    get: () => choice,
    set: (next: string) => {
      choice = known(next);
      heard.forEach((fn) => fn());
      try {
        store.setItem(KEY, next);
      } catch {
      }
    },
  };
}
export type AgentAppStore = ReturnType<typeof createAgentApp>;

export const agentLabel = (app: AgentApp | null) => (app ? `Copy and open in ${app.name}` : 'Copy for your agent');
export const copiedLine = (app: AgentApp | null, then = '') => `Copied. Paste it in ${app ? app.name : 'your agent’s chat'}${then}`;
