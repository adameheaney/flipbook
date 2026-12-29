import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { BackgroundChecks, DesignGuide } from '../../api';
import { Agents, useAgents } from '../agents/Agents';
import { DocHead } from '../direction/Heads';
import { ArrowRight, Copy, FolderOpen, RefreshCw, Trash2, X } from '../icons';
import { useDoing } from '../item/useDoing';
import { useSpaces } from '../setup/useSetup';
import { addressOf, placeOf } from '../shell/address';
import { AGENT_APPS, JUST_COPY, appOf } from '../shell/agentApps';
import { useLive, useTools } from '../shell/context';
import { inDesktop } from '../shell/desktop';
import { TryAgain } from '../shell/States';
import { useAnswer } from '../shell/useAnswer';
import { go } from '../shell/useAddress';
import { Button, IconButton, Menu, Segments, Switch, TextLink } from '../ui';
import { CleanUp } from './CleanUp';
import { checksLine, guideLine, otherSpaces, storageLine, type Usage } from './lines';

export type SettingsTab = 'agent' | 'app' | 'space';
type PageProps = { onList?: () => void };

function Setting({ title, line, children }: { title: string; line: ReactNode; children?: ReactNode }) {
  return (
    <div className="fb-setting">
      <div>
        <b>{title}</b>
        <p>{line}</p>
      </div>
      {children}
    </div>
  );
}

type AskedProps<T> = { title: string; line: string; now: { data: T | null; error: string; load: () => Promise<void> }; children: (data: T) => ReactNode };
function Asked<T>({ title, line, now, children }: AskedProps<T>) {
  if (now.data) return children(now.data);
  if (!now.error) return <Setting title={title} line={line}><i className="fb-setting-wait" role="status" aria-label="Loading" /></Setting>;
  return (
    <div role="alert">
      <Setting title={title} line={`This couldn’t be read. ${now.error}`}><TryAgain main={false} then={now.load} /></Setting>
    </div>
  );
}

const GUIDE = 'Flipbook’s own advice on good design, sent with every design round.';

type JobAgents = { now: string; agents: { id: string; name: string; model: string; models: { id: string; name: string }[] }[] };
type Job = 'comments' | 'sync';
const JOBS: { job: Job; title: string; line: string; none: string }[] = [
  { job: 'comments', title: 'Comments and picks', line: 'Makes the change when you comment on an element, and combines your picks into one design.', none: 'Connect Claude Code or Codex, and it can change what you comment on and combine your picks.' },
  { job: 'sync', title: 'Sync', line: 'Links your app, and brings in what is new when you sync.', none: 'Connect Claude Code or Codex, and it can link your app and keep it in step.' },
];

function AgentJobs() {
  const { api, agents: rows } = useTools();
  const known = useAnswer<Record<Job, JobAgents>>('agents/jobs');
  const { doing } = useDoing(known.load);
  const connected = useAgents().data?.agents.map((a) => `${a.id}${a.connected}`).join();
  useEffect(() => {
    if (connected) void known.load();
  }, [connected]);
  const choose = (job: Job, agent: string, model?: string) =>
    doing('choose', async () => {
      await api.put('agents/jobs', { job, agent, ...(model === undefined ? {} : { model }) });
      await Promise.all([known.load(), rows.load()]);
    });
  return (
    <>
      <h2 className="fb-setting-group">What Flipbook starts it for</h2>
      <p className="fb-setting-note">It runs once each time you ask, on your own sign-in, and counts toward its usage.</p>
      {JOBS.map(({ job, title, line, none }) => (
        <Asked key={job} title={title} line={line} now={known}>
          {(all) => {
            const { now, agents } = all[job];
            const at = agents.find((a) => a.id === now);
            if (!at) return <Setting title={title} line={none} />;
            return (
              <Setting title={title} line={line}>
                <div className="fb-setting-do">
                  {agents.length > 1 && <Menu label={`${title}, agent`} text={at.name} ticks items={agents.map((a) => ({ id: a.id, label: a.name, checked: a.id === now, run: () => void choose(job, a.id) }))} />}
                  <Menu label={`${title}, model`} text={[...(agents.length > 1 ? [] : [at.name]), at.models.find((m) => m.id === at.model)?.name ?? at.model].join(', ')} ticks items={at.models.map((m) => ({ id: m.id || 'own', label: m.name, checked: m.id === at.model, run: () => void choose(job, at.id, m.id) }))} />
                </div>
              </Setting>
            );
          }}
        </Asked>
      ))}
    </>
  );
}

function AgentAppSetting() {
  const { agentApp } = useTools();
  const choice = useSyncExternalStore(agentApp.subscribe, agentApp.get);
  const app = appOf(choice);
  const items = [...AGENT_APPS, { id: JUST_COPY, name: 'Just copy it' }].map(({ id, name }) => ({ id, label: name, checked: id === choice, run: () => agentApp.set(id) }));
  return (
    <Setting title="Open in" line={app ? `Asking for something copies your words and opens ${app.name}. You paste them there.` : 'The app you talk to your agent in. Asking for something copies your words and opens it.'}>
      <Menu label="Open in" text={app?.name ?? (choice ? 'Just copy it' : 'Choose an app')} ticks items={items} />
    </Setting>
  );
}

function AgentPage({ onList }: PageProps) {
  const { api } = useTools();
  const guide = useAnswer<DesignGuide>('design-guide', 'product');
  const { busy, doing, back, undoStep } = useDoing(guide.load);
  const turn = (on: boolean) =>
    doing('turn', async () => {
      await api.put('design-guide', { on });
      await guide.load();
    });
  const copy = () =>
    doing('copy', async () => {
      const made = await api.post<{ step?: string }>('design-guide/copy', {});
      await guide.load();
      back('The guide is in your workspace, as design-guide.md', undoStep(made.step), undefined, true);
    });
  return (
    <>
      <DocHead title="Your agent" line="It designs, Flipbook shows. Flipbook never runs a model of its own." onList={onList} />
      <div className="fb-setting-agents"><Agents /></div>
      <AgentAppSetting />
      <AgentJobs />
      <Asked title="Design guide" line={GUIDE} now={guide}>
        {(g) => {
          const own = guideLine(g);
          return (
            <>
              <Setting title="Design guide" line={<>{g.source === 'workspace' ? 'Your advice on good design, sent with every design round.' : GUIDE} <TextLink href={addressOf(placeOf('help', { tab: 'told', item: 'guide' }))}>Read it</TextLink></>}>
                <Switch label="Design guide" on={g.on} onChange={(on) => void turn(on)} />
              </Setting>
              <Setting title={own.title} line={own.line}>
                {g.source === 'built-in' && <Button icon={Copy} busy={busy === 'copy'} onClick={() => void copy()}>Copy it</Button>}
              </Setting>
            </>
          );
        }}
      </Asked>
    </>
  );
}

function AppPage({ onList }: PageProps) {
  const { api, theme, start, news, singleKeys, credit } = useTools();
  const credited = useSyncExternalStore(credit.subscribe, credit.get);
  const singles = useSyncExternalStore(singleKeys.subscribe, singleKeys.get);
  const { on: wanted } = useSyncExternalStore(news.subscribe, news.get);
  const shade = useSyncExternalStore(theme.subscribe, theme.get);
  const opens = useSyncExternalStore(start.subscribe, start.get);
  const checks = useAnswer<BackgroundChecks>('background-checks');
  const { data, load } = checks;
  const running = data?.running;
  useEffect(() => {
    if (!running) return;
    const every = setInterval(() => void load(), 4000);
    return () => clearInterval(every);
  }, [running, load]);
  const { doing } = useDoing(load);
  const turn = (on: boolean) =>
    doing('turn', async () => {
      await api.put('background-checks', { on });
      await checks.load();
    });
  const about = 'Draws new designs in a hidden browser and tells your agent what overflows or gets cut off.';
  return (
    <>
      <DocHead title="App" line="How Flipbook looks and starts on this computer." onList={onList} />
      <Setting title="Theme" line="For Flipbook itself. Your designs have their own switch, beside them.">
        <Segments label="Theme" value={shade} onChange={theme.set} options={[{ id: 'auto', label: 'Like my computer' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} />
      </Setting>
      <Setting title="Open on" line="Where Flipbook starts.">
        <Segments label="Open on" value={opens} onChange={start.set} options={[{ id: 'activity', label: 'Activity' }, { id: 'last', label: 'Where I left off' }]} />
      </Setting>
      <Asked title="Check designs in the background" line={about} now={checks}>
        {(c) => (
          <Setting title="Check designs in the background" line={<>{about}<small>{checksLine(c)}</small></>}>
            <Switch label="Check designs in the background" on={c.on && !c.env} disabled={c.env} onChange={(on) => void turn(on)} />
          </Setting>
        )}
      </Asked>
      {inDesktop() && (
        <Setting title="News from Flipbook" line="Now and then, one line at the top from Flipbook’s maker. When this is off, Flipbook doesn’t look for any.">
          <Switch label="News from Flipbook" on={wanted} onChange={news.turn} />
        </Setting>
      )}
      <Setting title="Made in Flipbook" line="A small credit on the files you share, and on pictures that ask which one.">
        <Switch label="Made in Flipbook" on={credited} onChange={credit.turn} />
      </Setting>
      <Setting title="Single-key shortcuts" line="Keys that work on their own, such as X, M and 1 to 9. Turn them off if you speak to type, or press keys by accident. Arrow keys, Esc, and keys with Ctrl or Alt stay.">
        <Switch label="Single-key shortcuts" on={singles} onChange={singleKeys.turn} />
      </Setting>
      <Setting title="Keyboard shortcuts" line="Every key there is.">
        <Button icon={ArrowRight} onClick={() => go(placeOf('help', { tab: 'keys' }))}>See them</Button>
      </Setting>
    </>
  );
}

function SpacePage({ onList }: PageProps) {
  const { api, live, toasts, setup, sync } = useTools();
  const { workspace } = useLive();
  const spaces = useSpaces();
  const usage = useAnswer<Usage>('storage');
  const [cleaning, setCleaning] = useState(false);
  const { busy, doing } = useDoing(usage.load);
  const { current } = workspace!;
  const others = otherSpaces(workspace!);
  const reveal = () => doing('reveal', async () => void (await api.post('workspace/reveal', {})));
  const open = (path: string) =>
    doing(path, async () => {
      const problem = await spaces.open(path);
      if (problem) throw new Error(problem);
    });
  const forget = (path: string, name: string, there: boolean) =>
    doing(`forget ${path}`, async () => {
      setup.see();
      await api.post('workspace/forget', { path });
      await live.retry();
      toasts.show({ text: there ? `${name} is off the list. Its files are still there` : `${name} is off the list` });
    });
  return (
    <>
      <DocHead title="Workspace" line="Plain files in a folder. Flipbook follows them when anything else changes them." onList={onList} />
      <Setting title={current.name} line={<code>{current.path ?? current.root}</code>}>
        <Button icon={FolderOpen} busy={busy === 'reveal'} onClick={() => void reveal()}>Open folder</Button>
      </Setting>
      {!current.isDefault && (
        <Setting title="Your app" line="Brings in what your app has and Flipbook lacks. What is here stays.">
          <Button icon={RefreshCw} onClick={sync.open}>Sync</Button>
        </Setting>
      )}
      <Asked title="Storage" line="Looking at what is on this computer." now={usage}>
        {(u) => (
          <Setting title="Storage" line={storageLine(u)}>
            <Button icon={Trash2} onClick={() => setCleaning(true)}>Clean up</Button>
          </Setting>
        )}
      </Asked>
      {usage.data && <CleanUp open={cleaning} usage={usage.data} load={usage.load} onClose={() => setCleaning(false)} />}
      {others.length > 0 && (
        <>
          <h2 className="fb-setting-group">Opened before</h2>
          {others.map((x) => (
            <Setting key={x.path} title={x.name} line={x.exists === false ? <>Its folder isn’t there any more. <code>{x.path}</code></> : <code>{x.path}</code>}>
              <div className="fb-setting-do">
                {x.exists !== false && <Button busy={busy === x.path} aria-label={`Open ${x.name}`} onClick={() => void open(x.path!)}>Open</Button>}
                <IconButton label={`Take ${x.name} off the list`} icon={X} aria-disabled={Boolean(busy) || undefined} onClick={() => void forget(x.path!, x.name, x.exists !== false)} />
              </div>
            </Setting>
          ))}
        </>
      )}
    </>
  );
}

const PAGES = { agent: AgentPage, app: AppPage, space: SpacePage };

export function SettingsPage({ tab, onList }: { tab: SettingsTab; onList?: () => void }) {
  const Shown = PAGES[tab];
  return <article className="fb-doc fb-settings" data-ground="panel"><Shown onList={onList} /></article>;
}
