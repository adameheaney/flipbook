import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree/index.css';
import '@fontsource-variable/outfit/index.css';
import '../tokens.generated.css';
import '../base.css';
import '../ui/ui.css';
import './shell.css';
import '../flip/flip.css';
import '../flip/share.css';
import '../item/item.css';
import '../flow/flow.css';
import '../tokens/tokens.css';
import '../activity/activity.css';
import '../direction/direction.css';
import '../agents/agents.css';
import '../setup/setup.css';
import '../settings/settings.css';
import '../help/help.css';
import '../search/search.css';
import '../sync/sync.css';
import '../system/saved.css';
import './forced.css';
import { createSync } from '../sync/syncing';
import { tunedList } from '../../tuning';
import { picksNow } from '../flip/picks';
import { createTunes } from '../item/tunes';
import { createLook, followApp } from '../flip/look';
import { modesOf } from '../tokens/contrast';
import type { Tools } from './context';
import { createToasts } from '../ui';
import type { AgentsNow, Status } from '../agents/connect';
import { createSetup } from '../setup/begin';
import { createDrafts } from './drafts';
import { createKept } from './kept';
import { createLive, type Env } from './live';
import { createStart, landing } from './opening';
import { createNews } from './news';
import { parsePlace } from './address';
import { go } from './useAddress';
import { Shell } from './Shell';
import { createQuiet } from './quiet';
import { createShortcuts } from './shortcuts';
import { createKeptSwitch } from './keptSwitch';
import { createSingleKeys } from './singleKeys';
import { createAgentApp } from './agentApps';
import { createTeller } from './teller';
import { createTheme } from './theme';
import { setDesignKeys } from '../../designs/client';
import { createFailures } from '../flip/failures';
import { createCheer } from './cheer';
import { createDoors } from './doors';
import { createUndoing } from './undoing';

export function startShell(env: Env, box = document.getElementById('root')!) {
  const live = createLive(env);
  const start = createStart(localStorage);
  let opened = start.opening(window.location.hash);
  if (opened) window.history.replaceState(null, '', opened.hash);
  const teller = createTeller((body) => env.post('agent/selection', body));
  const tunes = createTunes();
  const tellTunes = () => teller.tuning(tunedList(tunes.get(), (id) => live.get().runs.some((r) => r.id === id)));
  tunes.subscribe(tellTunes);
  const toasts = createToasts();
  const undoing = createUndoing({
    get: env.get,
    post: env.post,
    toasts,
    names: () => (live.get().project?.artifacts ?? []).map((a) => a.name),
    async refresh() {
      await live.retry();
      await Promise.all([tools.board, tools.ideas].map((kept) => kept.get().data && kept.load()));
    },
    renamed(from, to) {
      const { place } = parsePlace(window.location.hash);
      if (place.item === from) go({ ...place, item: to }, { replace: true });
    },
  });
  const theme = createTheme(document.documentElement, localStorage, matchMedia('(prefers-color-scheme: dark)'));
  const singleKeys = createSingleKeys(localStorage);
  const tools: Tools = {
    live,
    toasts,
    undoing,
    cheer: createCheer(),
    doors: createDoors(),
    failures: createFailures(),
    shortcuts: createShortcuts(() => Boolean(document.querySelector('dialog[open], [role="menu"]:popover-open, [role="dialog"]:popover-open')), () => Boolean(document.querySelector('.fb-main[inert]')), singleKeys),
    singleKeys,
    credit: createKeptSwitch(localStorage, 'flipbook.credit', 'the credit on what you share'),
    look: createLook(localStorage, followApp({ get: theme.shown, subscribe: theme.subscribe }, { hasDark: () => modesOf(live.get().project?.tokens.flat ?? []).length > 1, subscribe: live.subscribe })),
    tunes,
    teller,
    drafts: createDrafts(sessionStorage, () => live.get().workspace?.current.root ?? ''),
    board: createKept(() => env.get('board')),
    ideas: createKept(() => env.get('flavors')),
    catalog: createKept(() => env.get('standards/catalog')),
    systems: createKept(() => env.get('systems')),
    agents: createKept(async () => {
      const [{ agents, link }, status] = await Promise.all([env.get<Pick<AgentsNow, 'agents' | 'link'>>('agents'), env.get<Status>('agent/status')]);
      return { agents, link, status };
    }),
    setup: createSetup(sessionStorage, localStorage, () => live.get().workspace?.current.root ?? ''),
    sync: createSync(),
    quiet: createQuiet(() => env.get('runs/quiet')),
    api: { get: env.get, post: env.post, put: env.put },
    start,
    agentApp: createAgentApp(localStorage),
    news: createNews(localStorage),
    theme,
  };
  new MutationObserver(tools.theme.putBack).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const tellKeys = () => setDesignKeys(tools.shortcuts.get().map((s) => s.keys));
  tools.shortcuts.subscribe(tellKeys);
  tellKeys();
  const showSingles = () => document.documentElement.toggleAttribute('data-single-keys-off', !singleKeys.get());
  singleKeys.subscribe(showSingles);
  showSingles();
  const press = (e: KeyboardEvent) => void tools.shortcuts.press(e);
  window.addEventListener('keydown', press);
  const elsewhere = (e: StorageEvent) => [tools.news, singleKeys, tools.credit].forEach((kept) => kept.reread(e.key));
  window.addEventListener('storage', elsewhere);
  let noted = '';
  const note = () => {
    const { phase, workspace, project, runs } = live.get();
    if (phase !== 'ready' || !workspace || !project) return;
    const { root } = workspace.current;
    const was = opened;
    opened = null;
    if (was && window.location.hash === was.hash) go(parsePlace(landing(was, root, { project, runs })).place, { replace: true });
    const { hash } = window.location;
    if (hash === noted) return;
    noted = hash;
    start.note({ root, hash });
  };
  const offNote = live.subscribe(note);
  window.addEventListener('hashchange', note);
  const off = live.start();
  const offBack = live.onConnect(tools.failures.back);
  const offTopics = live.onTopics((topics) => {
    if (topics.has('board') && tools.board.get().data) void tools.board.load();
    if (tools.systems.get().data && (['artifacts', 'tokens', 'standards'] as const).some((t) => topics.has(t))) void tools.systems.load();
  });
  let drawn = live.get().runs;
  const offRuns = live.subscribe(() => {
    const { runs } = live.get();
    if (runs === drawn) return;
    tools.quiet.watch((drawn = runs));
    teller.picking(picksNow(runs));
  });
  const root = createRoot(box);
  root.render(<Shell tools={tools} />);
  return () => {
    window.removeEventListener('keydown', press);
    window.removeEventListener('storage', elsewhere);
    window.removeEventListener('hashchange', note);
    offNote();
    offRuns();
    offTopics();
    offBack();
    tools.quiet.stop();
    off();
    root.unmount();
  };
}
