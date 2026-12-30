import type { Project, Run } from '../../types';
import { mergeRuns, type RunsAnswer } from '../../liveData.ts';
import { ALL_TOPICS, readsProject, type Topic } from '../../liveTopics.ts';
import { shareStructure } from '../../shareStructure.ts';

export type Space = { path: string | null; name: string; exists?: boolean };
export type Workspace = { current: { path: string | null; name: string; isDefault: boolean; root: string; gone?: boolean; saved?: string }; recent: Space[]; missing: { path: string; name: string } | null; newIn?: string };
export type Live = {
  phase: 'opening' | 'ready' | 'closed' | 'lost' | 'gone';
  project: Project | null;
  runs: Run[];
  workspace: Workspace | null;
  stopped: boolean;
  error: string;
};
export type Handlers = { onMessage: (data: unknown) => void; onOpen: () => void; onError: () => void };
export type Env = {
  get: <T>(path: string) => Promise<T>;
  post: <T = unknown>(path: string, body: unknown) => Promise<T>;
  put: <T = unknown>(path: string, body: unknown) => Promise<T>;
  subscribe: (handlers: Handlers) => () => void;
  leave: (to?: string) => void;
  redraw?: (data: unknown) => void;
  set?: (fn: () => void, ms: number) => unknown;
  clear?: (id: any) => void;
};
export type AgentNews = { open?: unknown; started?: unknown; status?: unknown; link?: unknown };

export const DOWN_AFTER = 2500;
export const GATHER = 100;
const FIRST: Live = { phase: 'opening', project: null, runs: [], workspace: null, stopped: false, error: '' };
const unreachable = (e: unknown) => e instanceof TypeError;
const saidBy = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function createLive(env: Env) {
  const later = env.set ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clear = env.clear ?? ((id: any) => clearTimeout(id));
  let now = FIRST;
  let root = '';
  let version = '';
  let answered: Project | null = null;
  let left = false;
  let staying = 0;
  let due = false;
  let connected = false;
  let gather: unknown = null;
  let falling: unknown = null;
  let chain: Promise<void> = Promise.resolve();
  let off: (() => void) | null = null;
  const pending = new Set<Topic>();
  const listeners = new Set<() => void>();
  const agents = new Set<(news: AgentNews) => void>();
  const connects = new Set<() => void>();
  const topical = new Set<(topics: Set<Topic>) => void>();

  const put = (next: Partial<Live>) => {
    const keys = Object.keys(next) as (keyof Live)[];
    if (keys.every((k) => Object.is(now[k], next[k]))) return;
    now = { ...now, ...next };
    listeners.forEach((fn) => fn());
  };
  const leave = () => {
    if (left) return;
    left = true;
    if (staying) due = true;
    else env.leave();
  };

  async function readRuns(since = version): Promise<{ runs: Run[]; version: string }> {
    const answer = await env.get<RunsAnswer>(since ? `runs?since=${encodeURIComponent(since)}` : 'runs');
    const runs = mergeRuns(now.runs, answer);
    if (runs) return { runs, version: answer.version ?? '' };
    return since ? readRuns('') : { runs: now.runs, version: '' };
  }

  async function read(what: { project: boolean; runs: boolean }) {
    if (left) return;
    try {
      const workspace = shareStructure(now.workspace, await env.get<Workspace>('workspace'));
      root ||= workspace.current.root;
      if (workspace.current.root !== root) return leave();
      if (!now.workspace) put({ workspace });
      if (workspace.current.gone || workspace.missing) return put({ phase: 'gone', workspace, stopped: false, error: '' });
      const all = !now.project;
      const [answer, rounds] = await Promise.all([
        what.project || all ? env.get<Project>('project') : answered,
        what.runs || all ? readRuns() : { runs: now.runs, version },
      ]);
      const project = answer === answered ? now.project : shareStructure(now.project, answer);
      answered = answer;
      version = rounds.version;
      put({ phase: 'ready', workspace, project, runs: rounds.runs, stopped: false, error: '' });
    } catch (e) {
      if (!now.project) put(unreachable(e) ? { phase: 'closed' } : { phase: 'lost', error: saidBy(e) });
      else put(unreachable(e) ? { stopped: true } : { error: saidBy(e) });
    }
  }
  const queue = (what: { project: boolean; runs: boolean }) => (chain = chain.then(() => read(what)));

  const flush = () => {
    gather = null;
    if (!pending.size) return;
    gather = later(flush, GATHER);
    const topics = new Set(pending);
    pending.clear();
    const project = readsProject(topics);
    const runs = topics.has('runs');
    if (project || runs) void queue({ project, runs });
    topical.forEach((fn) => fn(topics));
  };
  const hear = (topics: unknown[]) => {
    for (const t of topics) if (ALL_TOPICS.includes(t as Topic)) pending.add(t as Topic);
    if (gather === null) flush();
  };
  const steady = () => {
    if (falling !== null) clear(falling);
    falling = null;
  };

  return {
    get: () => now,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    onAgent(fn: (news: AgentNews) => void) {
      agents.add(fn);
      return () => {
        agents.delete(fn);
      };
    },
    onTopics(fn: (topics: Set<Topic>) => void) {
      topical.add(fn);
      return () => {
        topical.delete(fn);
      };
    },
    onConnect(fn: () => void) {
      connects.add(fn);
      return () => {
        connects.delete(fn);
      };
    },
    start() {
      void queue({ project: true, runs: true });
      off = env.subscribe({
        onMessage(raw) {
          if (left || !raw || typeof raw !== 'object') return;
          const data = raw as { workspace?: { root?: unknown }; topics?: unknown; agent?: AgentNews };
          if (data.workspace) {
            if (root && typeof data.workspace.root === 'string' && data.workspace.root !== root) leave();
            return;
          }
          env.redraw?.(raw);
          if (Array.isArray(data.topics)) hear(data.topics);
          if (data.agent && (data.agent.open || data.agent.started || data.agent.status || data.agent.link)) agents.forEach((fn) => fn(data.agent!));
        },
        onOpen() {
          steady();
          const back = connected || now.phase !== 'opening';
          connected = true;
          put({ stopped: false });
          connects.forEach((fn) => fn());
          if (back) hear(ALL_TOPICS);
        },
        onError() {
          if (falling !== null || now.stopped) return;
          falling = later(() => {
            falling = null;
            put(now.project ? { stopped: true } : now.phase === 'opening' ? { phase: 'closed' } : {});
          }, DOWN_AFTER);
        },
      });
      return () => {
        left = true;
        steady();
        if (gather !== null) clear(gather);
        off?.();
      };
    },
    async retry() {
      await queue({ project: true, runs: true });
      return !left && (now.phase === 'gone' || (now.phase === 'ready' && !now.error && !now.stopped));
    },
    async before<T>(act: () => Promise<T>, to?: string): Promise<T> {
      staying++;
      try {
        return await act();
      } finally {
        staying--;
        if (due && !staying) {
          due = false;
          env.leave(to);
        }
      }
    },
    async switchTo(path: string | null) {
      await env.post('workspace', { path });
      await queue({ project: true, runs: true });
    },
  };
}
export type LiveStore = ReturnType<typeof createLive>;
