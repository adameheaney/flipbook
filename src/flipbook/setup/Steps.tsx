import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { FlipbookFullLogo } from '../logo/FlipbookFullLogo';
import { shellPreviewKey } from '../../shells';
import { itemDrawKey } from '../../tokenShowcase';
import { entriesOf } from '../../directionCatalog';
import { Agents } from '../agents/Agents';
import { IdeaPicture } from '../direction/Pictures';
import { useBoard } from '../direction/useBoard';
import { useKept } from '../direction/useKept';
import { examplesOf, nowCard } from '../flip/cards';
import { Thumb } from '../flip/Design';
import { ArrowRight, Check, Copy, FolderOpen, RefreshCw, Shuffle } from '../icons';
import { said } from '../item/useDoing';
import { useCopy, useLive, useTools } from '../shell/context';
import { Sheets, Trouble, TryAgain } from '../shell/States';
import { Button, Field, TextLink } from '../ui';
import { StartFrom } from '../system/StartFrom';
import { FolderDialog } from './FolderDialog';
import { foundLine, slugHint, whyNotApp, type Checked } from './folders';
import type { Link } from '../agents/connect';
import { LINKING, LINK_TIME, OWN_CODE, linkedLine } from './look';
import type { Product } from './useProduct';
import { useSpaces } from './useSetup';
import { ForAgent, useToAgent } from '../shell/ForAgent';

export function Hello({ onNew, onApp }: { onNew: () => void; onApp: () => void }) {
  return (
    <section className="fb-setup-page" data-step="hello">
      <div className="fb-setup-logo">
        <FlipbookFullLogo />
      </div>
      <h1>Your agent draws. You flip and pick.</h1>
      <div className="fb-ways">
        <button type="button" onClick={onNew}>
          <b>Start something new</b>
          <span>Four short steps, ending with a look you picked</span>
        </button>
        <button type="button" onClick={onApp}>
          <b>Bring an app I have</b>
          <span>Flipbook draws your real React components, and copies nothing</span>
        </button>
      </div>
    </section>
  );
}

export function AgentStep({ none, connected }: { none: boolean; connected: boolean }) {
  return (
    <section className="fb-setup-page" data-step="agent">
      <h1>{none ? 'No agent here yet.' : 'Who’s drawing?'}</h1>
      <p>{none ? 'Flipbook has no AI of its own, so it needs an agent to do the drawing. These three work well.' : 'Flipbook has no AI of its own, so an agent you already use does the drawing.'}</p>
      {!connected && <p><b>Flipbook is unusable until you connect one.</b></p>}
      <Agents />
    </section>
  );
}

export function ProductStep({ product, making, next, onStart }: { product: Product; making: boolean; next: () => void; onStart: () => void }) {
  const { workspace } = useLive();
  const [picking, setPicking] = useState(false);
  const { name, words, parent, error, set } = product;
  return (
    <section className="fb-setup-page" data-step="product">
      <h1>What are you making?</h1>
      <p>Say it the way you’d tell a friend. Your agent reads this before it draws anything.</p>
      <Field label="Name" value={name} placeholder="The Margin" maxLength={100} error={error} onChange={(v) => set({ name: v })} onEnter={next} />
      <Field label="What it is, and who it’s for" rows={4} value={words} placeholder="A blog for a small writing collective. People come to read long posts to the end, and stay for the next one." onChange={(v) => set({ words: v })} onEnter={next} />
      {making && <StartFrom id={product.system} onChange={onStart} onClear={() => product.startFrom('')} />}
      <small className="fb-setup-where">
        <FolderOpen aria-hidden />
        {making ? (
          <>
            <span>It gets its own folder, {slugHint(parent, name)}</span>
            <TextLink onClick={() => setPicking(true)}>Change</TextLink>
          </>
        ) : (
          <span>Kept in {workspace!.current.path ?? workspace!.current.root}</span>
        )}
      </small>
      <FolderDialog
        open={picking}
        title="Where should it go?"
        line="Flipbook makes a new folder in the one you pick here, named after your product."
        action="Use this folder"
        start={parent}
        onClose={() => setPicking(false)}
        onPick={async (path) => {
          const problem = await product.place(path);
          if (!problem) setPicking(false);
          return problem;
        }}
      />
    </section>
  );
}

const DEAL = 6;
const MOST = 3;

export function FeelingStep() {
  const { ideas } = useTools();
  const { data, error } = useKept(ideas);
  const board = useBoard({ quiet: true });
  const [deal, setDeal] = useState(0);
  if (!data || !board.data) {
    const failed = error || board.error;
    return failed ? (
      <Trouble title="The ideas didn’t load" line="You can skip this step, and pick some later from Direction." said={failed}>
        <TryAgain then={() => Promise.all([ideas.load(), board.again()])} />
      </Trouble>
    ) : (
      <Drawing text="Fetching a few ideas" />
    );
  }
  const all = entriesOf(data, 'flavors');
  const list = Array.from({ length: Math.min(DEAL, all.length) }, (_, i) => all[(deal * DEAL + i) % all.length]);
  const kept = all.filter((e) => board.has(e.id));
  const hidden = kept.filter((e) => !list.includes(e)).length;
  const coming = all.filter((e) => !board.has(e.id) && board.waits(e.id)).length;
  const full = kept.length + coming >= MOST;
  return (
    <section className="fb-setup-page" data-step="feeling">
      <header>
        <div>
          <h1>What should it feel like?</h1>
          <p>
            {full ? 'That’s three, which is plenty. Take one off to pick another.' : 'Pick up to three. They go on your mood board.'}
            {hidden > 0 && ` ${hidden} more kept from before.`}
          </p>
        </div>
        <Button icon={Shuffle} onClick={() => setDeal(deal + 1)}>Deal six more</Button>
      </header>
      <div className="fb-feelings" key={deal}>
        {list.map((e) => {
          const on = board.has(e.id);
          return (
            <button key={e.id} type="button" aria-pressed={on} aria-busy={board.waits(e.id) || undefined} aria-disabled={(full && !on) || undefined} onClick={() => (on || !full) && !board.waits(e.id) && void board.toggle(e)}>
              <span className="fb-media" aria-hidden="true">
                <span><IdeaPicture entry={e} playing={false} /></span>
              </span>
              <b>{e.name}</b>
              {on && <i><Check aria-hidden /></i>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function FolderStep({ making, next }: { making: boolean; next: () => void }) {
  const { api } = useTools();
  const { workspace } = useLive();
  const { openApp } = useSpaces();
  const here = making ? '' : (workspace!.current.path ?? '');
  const [path, setPath] = useState(here);
  const [found, setFound] = useState<Checked | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const check = (at: string) => api.get<Checked>(`workspace/check?path=${encodeURIComponent(at)}`);
  useEffect(() => {
    if (!here) return;
    let on = true;
    check(here).then((c) => on && setFound(c), () => {});
    return () => {
      on = false;
    };
  }, [here]);
  const isHere = Boolean(here) && path.trim() === here;
  const open = async (at: string) => {
    try {
      const look = await check(at).catch((e) => {
        if (e instanceof TypeError) throw e;
        return null;
      });
      const why = look && whyNotApp(look);
      return why || (await openApp(at));
    } catch (e) {
      return e instanceof TypeError ? 'Flipbook didn’t answer. Try again in a moment.' : said(e);
    }
  };
  const submit = async () => {
    if (isHere) return next();
    if (!path.trim() || busy) return;
    setBusy(true);
    setError(await open(path.trim()));
    setBusy(false);
  };
  return (
    <section className="fb-setup-page" data-step="folder">
      <h1>Where does it live?</h1>
      <p>
        The folder with your app’s code. Flipbook adds one folder to it, <code>.flipbook</code>, and changes nothing else. Its code runs on this computer, so open an app you trust.
      </p>
      <Field label="Folder" value={path} spellCheck={false} placeholder="C:\Users\you\Repos\the-margin" error={error} onChange={(v) => { setPath(v); setError(''); }} onEnter={() => void submit()} />
      {isHere ? (
        <p className="fb-hear" data-heard="" role="status">
          <i><Check aria-hidden /></i>
          {found ? foundLine(found) : 'Your app’s folder is open'}
        </p>
      ) : (
        <div className="fb-setup-do">
          <Button look="main" busy={busy} disabled={!path.trim()} onClick={() => void submit()}>Open folder</Button>
          <Button icon={FolderOpen} onClick={() => setBrowsing(true)}>Browse</Button>
        </div>
      )}
      <FolderDialog
        open={browsing}
        title="Where does your app live?"
        line="Pick the folder with package.json in it."
        action="Open this folder"
        start={path.trim() || workspace!.newIn || ''}
        onClose={() => setBrowsing(false)}
        onPick={async (at) => {
          const problem = await open(at);
          if (!problem) {
            setPath(at);
            setBrowsing(false);
          }
          return problem;
        }}
      />
    </section>
  );
}

type AskProps = { title: string; line: string; ask: string; lands: string; connected: boolean; onCopy: () => void; onConnect: () => void; onSaved?: () => void };

export function AskStep({ title, line, ask, lands, connected, onCopy, onConnect, onSaved }: AskProps) {
  const toAgent = useToAgent();
  return (
    <section className="fb-setup-page" data-step="ask" data-ground="panel">
      <h1>{title}</h1>
      <p>{line}</p>
      <div className="fb-line" data-words="">
        <p>{ask}</p>
        <ForAgent look="main" onClick={() => { onCopy(); void toAgent(ask); }} />
      </div>
      <p className="fb-hear" role="status">
        <i />
        {connected ? <>Paste it in your agent’s chat. {lands}</> : <span>No agent is connected yet, so nobody would answer. <TextLink onClick={onConnect}>Connect one</TextLink></span>}
      </p>
      {onSaved && <TextLink onClick={onSaved}>Use a design system you saved instead</TextLink>}
    </section>
  );
}

export const Drawing = ({ text }: { text: string }) => (
  <section className="fb-setup-page fb-setup-busy" role="status">
    <div>
      <Sheets />
    </div>
    <p>{text}</p>
  </section>
);

export function Quiet({ what, cut, ask, onAgain, onWait }: { what: string; cut?: boolean; ask: string; onAgain: () => void; onWait: () => void }) {
  const toAgent = useToAgent();
  return (
    <Trouble title={cut ? `The ${what} never finished` : 'Your agent went quiet'} line={cut ? 'Your agent stopped partway. Ask it again, and it can pick up from here.' : `No ${what} have come in for a while. Check its chat first, it may be waiting for an answer from you.`}>
      <ForAgent look="main" onClick={() => { onAgain(); void toAgent(ask); }}>Ask it again</ForAgent>
      {!cut && <Button onClick={onWait}>Keep waiting</Button>}
    </Trouble>
  );
}

const FEW = 6;

function Drawn() {
  const { project } = useLive();
  const { artifacts, tokens } = project!;
  const drawn = artifacts.filter((a) => a.hasCode).slice(0, FEW);
  if (!drawn.length) return null;
  return (
    <div className="fb-linked">
      {drawn.map((a) => <Thumb key={`${a.kind}/${a.name}`} card={{ ...nowCard(a)!, mark: itemDrawKey(a.spec, shellPreviewKey(a.spec, artifacts, a.kind)) }} kind={a.kind} name={a.name} tokens={tokens.hash} example={examplesOf(a.spec)[0]?.id ?? ''} paper="light" />)}
    </div>
  );
}

export function LinkOffer({ name, busy, ask, onLink, onCopy }: { name: string; busy: boolean; ask: string; onLink: () => void; onCopy: () => void }) {
  const copy = useCopy();
  return (
    <section className="fb-setup-page" data-step="offer">
      <h1>Now bring it to life.</h1>
      <p>{name} matches your colors and type to Flipbook’s, then your components show up right here.</p>
      <p>{OWN_CODE}</p>
      <div className="fb-setup-do">
        <Button look="main" size="lg" busy={busy} onClick={onLink}>Link it with {name}</Button>
      </div>
      <small>It runs your own {name} and counts toward its usage. It reads your app, and writes only in its <code>.flipbook</code> folder.</small>
      <TextLink onClick={() => { onCopy(); void copy(ask); }}>Copy the request instead</TextLink>
    </section>
  );
}

export function LinkRun({ link, busy, onStop }: { link?: Link | null; busy: boolean; onStop: () => void }) {
  const now = LINKING.findIndex(([step]) => step === link?.step);
  return (
    <section className="fb-setup-page" data-step="run">
      <header>
        <div>
          <h1>Linking your app.</h1>
          <p>{link?.name ?? 'Your agent'} is on it. {LINK_TIME}</p>
          <p>{OWN_CODE}</p>
        </div>
        <Button busy={busy} onClick={onStop}>Stop</Button>
      </header>
      <ol className="fb-link-steps">
        {LINKING.map(([step, words], i) => (
          <li key={step} data-at={i < now ? 'done' : i === now ? 'now' : 'next'} aria-current={i === now ? 'step' : undefined}>
            <i>{i < now && <Check aria-hidden />}</i>
            <span role={i === now ? 'status' : undefined}>{words}</span>
          </li>
        ))}
      </ol>
      <p className="fb-link-file">{link?.file && <code>{link.file}</code>}</p>
      <Drawn />
    </section>
  );
}

export function LinkFailed({ link, busy, ask, onAgain, onCopy }: { link?: Link | null; busy: boolean; ask: string; onAgain: () => void; onCopy: () => void }) {
  const copy = useCopy();
  return (
    <Trouble title={`${link?.name ?? 'Your agent'} couldn’t link it`} line={link?.said || 'It stopped before anything was linked. Your app’s own files are as they were.'}>
      <Button look="main" icon={RefreshCw} busy={busy} onClick={onAgain}>Try again</Button>
      <Button icon={Copy} onClick={() => { onCopy(); void copy(ask); }}>Copy the request instead</Button>
    </Trouble>
  );
}

export function LinkedStep({ link, first, onDesign, onSee }: { link?: Link | null; first: boolean; onDesign: () => void; onSee: () => void }): ReactNode {
  const { project } = useLive();
  return (
    <section className="fb-setup-page" data-step="linked">
      <h1>There they are.</h1>
      <p>{linkedLine(project!.artifacts)}{link?.state === 'stopped' ? ' You stopped it early, so some may not draw yet.' : first && ' Now put them to work.'}</p>
      <Drawn />
      <div className="fb-setup-do">
        <Button look="main" size="lg" onClick={onDesign}>{first ? 'Design your first screen' : 'Open Activity'}<ArrowRight aria-hidden /></Button>
        <Button size="lg" onClick={onSee}>See your components</Button>
      </div>
      {link?.said && <small>{link.said}</small>}
    </section>
  );
}
