import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { linker, type Differ, type Link } from '../agents/connect';
import { useAgents } from '../agents/Agents';
import { Check, LoaderCircle, RefreshCw } from '../icons';
import type { Linked } from '../item/linked';
import { said, useDoing } from '../item/useDoing';
import { LINKING, LINK_TIME, OWN_CODE } from '../setup/look';
import { addressOf, placeOf } from '../shell/address';
import { LINKED_ASK } from '../shell/asks';
import { useCopy, useLive, useTools } from '../shell/context';
import { Button, Dialog, IconButton, TextLink } from '../ui';
import { ASK_TO_SYNC, addedLine, endTitle, isColor, keyOf, quickLines, sameNameLine, syncView } from './syncing';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const Spinning = ({ className = '' }: { className?: string }) => <LoaderCircle className={`${className} fb-spin`} aria-hidden />;

const useLink = () => {
  const { agents } = useTools();
  return useSyncExternalStore(agents.subscribe, () => agents.get().data?.link);
};

export function SyncButton() {
  const { sync } = useTools();
  const { workspace } = useLive();
  const working = useLink()?.state === 'working';
  if (!workspace || workspace.current.isDefault) return null;
  return <IconButton label={working ? 'Syncing with your app' : 'Sync with your app'} icon={working ? Spinning : RefreshCw} onClick={sync.open} />;
}

export function SyncNow() {
  const { sync } = useTools();
  const working = useLink()?.state === 'working';
  return <Button look="main" icon={working ? Spinning : RefreshCw} onClick={sync.open}>{working ? 'Syncing with your app' : 'Sync with your app'}</Button>;
}

export function useSyncNews() {
  const { agents, live, sync, toasts } = useTools();
  const link = useLink();
  const was = useRef<string | undefined>(undefined);
  useEffect(() => {
    void agents.load();
    return live.onAgent(({ link: news }) => void (news && agents.load()));
  }, [agents, live]);
  useEffect(() => {
    const before = was.current;
    was.current = link?.state;
    if (before !== 'working' || !link || link.state === 'working' || sync.get().open) return;
    toasts.show({ text: endTitle(link), bad: link.state === 'failed', action: { label: 'See', run: sync.open } });
  }, [link, sync, toasts]);
}

function Steps({ link }: { link: Link }) {
  const now = LINKING.findIndex(([step]) => step === link.step);
  return (
    <>
      <ol className="fb-link-steps">
        {LINKING.map(([step, words], i) => (
          <li key={step} data-at={i < now ? 'done' : i === now ? 'now' : 'next'} aria-current={i === now ? 'step' : undefined}>
            <i>{i < now && <Check aria-hidden />}</i>
            <span role={i === now ? 'status' : undefined}>{words}</span>
          </li>
        ))}
      </ol>
      <p className="fb-link-file">{link.file && <code>{link.file}</code>}</p>
    </>
  );
}

const Value = ({ of }: { of: string }) => <code>{isColor(of) && <i style={{ background: of }} />}{of}</code>;

function Differs({ list, busy, onTake }: { list: Differ[]; busy: string; onTake: (picked: Differ[], what: string) => void }) {
  if (!list.length) return null;
  return (
    <section className="fb-differs" aria-label="Tokens that differ">
      <header>
        <p>{list.length === 1 ? 'One token differs' : `${list.length} tokens differ`} from your app. Yours stayed.</p>
        {list.length > 1 && <Button busy={busy === 'all'} onClick={() => onTake(list, 'all')}>Use all of the app’s</Button>}
      </header>
      <ul>
        {list.map((d) => (
          <li key={keyOf(d)}>
            <div>
              <b>{d.name}{d.mode === 'dark' && ', dark'}</b>
              <span>Yours <Value of={d.yours} /></span>
              <span>App’s <Value of={d.app} /></span>
            </div>
            <Button busy={busy === keyOf(d)} aria-label={`Use the app’s ${d.name}${d.mode === 'dark' ? ', dark' : ''}`} onClick={() => onTake([d], keyOf(d))}>Use the app’s</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SyncDialog() {
  const { sync } = useTools();
  const { open } = useSyncExternalStore(sync.subscribe, sync.get);
  return open ? <Open /> : null;
}

function Open() {
  const { api, live, sync, agents: known } = useTools();
  const { load } = known;
  const copy = useCopy();
  const toAgent = useToAgent();
  const { data: agents, error: lost } = useAgents();
  const { seen } = sync.get();
  const [app, setApp] = useState<Linked | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const [tries, setTries] = useState(0);
  const begun = useRef(false);
  const { busy, doing, back, undoStep } = useDoing(load);
  const link = agents?.link;
  const working = link?.state === 'working';
  const agent = linker(agents);
  const view = syncView({ link, library: app?.library ?? null, ready: app?.ready ?? false, known: Boolean(agents && app), seen });
  const close = () => sync.close(link);
  useEffect(() => {
    if (working) return;
    let on = true;
    api.get<Linked>('library').then((d) => on && setApp(d), (e) => on && setProblem(said(e)));
    return () => {
      on = false;
    };
  }, [api, working, tries]);
  useEffect(() => {
    if (view !== 'quick' || problem || begun.current) return;
    begun.current = true;
    void doing('quick', async () => {
      let made: { step?: string; updated: number };
      try {
        made = await api.post('library/update', {});
        setApp(await api.get<Linked>('library'));
      } catch (e) {
        return setProblem(said(e));
      }
      setUpdated(made.updated);
      if (!made.updated) return;
      await live.retry();
      back(`${made.updated} updated`, undoStep(made.step));
    });
  });
  const again = () => {
    begun.current = false;
    setProblem('');
    setTries((n) => n + 1);
    void load();
  };
  const start = () =>
    doing('start', async () => {
      await api.post('agents/link', { id: agent!.id }).finally(load);
    });
  const stop = () => doing('stop', async () => void (await api.post('agents/link/stop', {}).finally(load)));
  const take = (picked: Differ[], what: string) =>
    doing(what, async () => {
      const { step } = await api.post<{ step?: string }>('agents/link/tokens', { tokens: picked.map(keyOf) });
      await Promise.all([live.retry(), load()]);
      back(picked.length === 1 ? `${picked[0].name} now matches your app` : `${picked.length} now match your app`, undoStep(step));
    });
  const copyIt = () => {
    void copy(ASK_TO_SYNC);
    close();
  };
  const ask = agent
    ? <Button look="main" icon={RefreshCw} busy={busy === 'start'} onClick={() => void start()}>{`Sync with ${agent.name}`}</Button>
    : <ForAgent look="main" onClick={() => {
      void toAgent(ASK_TO_SYNC);
      close();
    }} />;
  const shell = (title: string, children: ReactNode, actions: ReactNode) => (
    <Dialog open title={title} onClose={close} actions={actions}>
      <div className="fb-sync">{children}</div>
    </Dialog>
  );
  const done = <Button onClick={close}>Close</Button>;

  if (view === 'run') {
    return shell('Syncing with your app', <>
      <p>{link!.name} is on it. {LINK_TIME} You can close this and carry on.</p>
      <p>{OWN_CODE}</p>
      <Steps link={link!} />
    </>, <>
      <Button busy={busy === 'stop'} onClick={() => void stop()}>Stop</Button>
      <Button look="main" onClick={close}>Carry on</Button>
    </>);
  }
  if (view === 'ended') {
    const { sync: got, said: words, state } = link!;
    const same = sameNameLine(got);
    return shell(endTitle(link!), <>
      <p>{addedLine(got)}</p>
      {same && <p>{same}</p>}
      {words && <p>{words}</p>}
      <Differs list={got.differs} busy={busy} onTake={(picked, what) => void take(picked, what)} />
    </>, <>
      {done}
      {state === 'failed' || state === 'stopped' ? ask : null}
    </>);
  }
  const wrong = problem || (!agents && lost) || '';
  if (wrong) {
    return shell('Flipbook couldn’t read your app', <p role="alert">{wrong}</p>, <>
      <Button onClick={again}>Try again</Button>
      {ask}
    </>);
  }
  const differs = <Differs list={link?.sync.differs ?? []} busy={busy} onTake={(picked, what) => void take(picked, what)} />;
  if (view === 'quick') {
    if (updated === null) return shell('Syncing with your app', <p role="status">Comparing with your app’s files.</p>, done);
    return shell(app?.library?.changed ? 'Not everything could be updated' : 'Your components are up to date', <>
      {quickLines(updated, app?.library ?? null).map((line) => <p key={line}>{line}</p>)}
      {Boolean(app?.library?.changed) && <p><TextLink onClick={() => {
        void copy(LINKED_ASK);
        close();
      }}>Copy a request to look at what couldn’t be updated</TextLink></p>}
      <p>{agent ? `${agent.name} can also pick from what is new and compare the tokens. It counts toward its usage.` : 'Your agent can also pick from what is new and compare the tokens.'}</p>
      {differs}
    </>, <>
      {done}
      {ask}
    </>);
  }
  if (view === 'wait') return shell('Sync with your app', <p role="status">Looking at your app.</p>, done);
  return shell('Sync with your app', <>
    <p>{agent?.name ?? 'Your agent'} brings in your app’s building blocks, its app shell and the tokens you don’t have yet.</p>
    <p>{OWN_CODE}</p>
    <p>What is here stays: your own designs, your token values, your brief and rules. Where a token differs from the app, you decide.</p>
    {agent ? (
      <p>It runs your own {agent.name} and counts toward its usage. It reads your app, and writes only in its <code>.flipbook</code> folder. <TextLink onClick={copyIt}>Copy the request instead</TextLink></p>
    ) : (
      <p>To have Flipbook start it for you, <TextLink href={addressOf(placeOf('settings', { tab: 'agent' }))} onClick={close}>connect Claude Code or Codex</TextLink>.</p>
    )}
  </>, <>
    <Button onClick={close}>Not now</Button>
    {ask}
  </>);
}
