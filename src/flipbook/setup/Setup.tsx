import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Run } from '../../types';
import { anyConnected, anyInstalled, lastHeard, linker } from '../agents/connect';
import { firstStep } from '../activity/steps';
import { useAgents } from '../agents/Agents';
import { useBoard } from '../direction/useBoard';
import { NOW } from '../flip/cards';
import { useRoundActions } from '../flip/useRound';
import { ArrowLeft, ArrowRight, Check } from '../icons';
import type { Library } from '../item/linked';
import { useDoing } from '../item/useDoing';
import { placeOf } from '../shell/address';
import { useLive, useTools } from '../shell/context';
import { go } from '../shell/useAddress';
import { StartStep } from '../system/StartFrom';
import { usable } from '../system/saved';
import { TokenFonts } from '../tokens/Face';
import { tokenCards } from '../tokens/options';
import { Button, TextLink } from '../ui';
import { STEPS, lastOpen, stepsOf } from './begin';
import { Cards } from './Cards';
import { ASK_TO_LINK, askForLooks, linkAt, lookRound, needsLook, phaseOf } from './look';
import { LookFrames, LookSheet } from './Looks';
import { AgentStep, AskStep, Drawing, FeelingStep, FolderStep, Hello, LinkFailed, LinkOffer, LinkRun, LinkedStep, ProductStep, Quiet } from './Steps';
import { useProduct } from './useProduct';
import { useStep } from './useSetup';

const none = async () => {};

function useLibrary() {
  const { api } = useTools();
  const { project } = useLive();
  const [shown, setShown] = useState(0);
  const { artifacts } = project!;
  useEffect(() => {
    let on = true;
    api.get<{ library: Library | null }>('library').then(({ library }) => on && setShown(library?.shown ?? 0), () => {});
    return () => {
      on = false;
    };
  }, [api, artifacts]);
  return shown;
}

export function Setup({ full, run: opened }: { full: boolean; run?: Run }) {
  const { api, live, setup, agents: known, systems, cheer, quiet: silence } = useTools();
  const { runs, project, workspace } = useLive();
  const { begin, making, offers, id, step, unsure } = useStep(Boolean(opened));
  const { path } = begin;
  const product = useProduct(making);
  const { data: agents } = useAgents(id !== 'agent');
  const board = useBoard();
  const silent = useSyncExternalStore(silence.subscribe, silence.get);
  const shown = useLibrary();
  const { flat, hash } = project!.tokens;
  const run = making ? undefined : (opened ?? lookRound(runs));
  const cards = useMemo(() => (run ? tokenCards(run, [], flat).filter((c) => c.id !== NOW && !c.away) : []), [run, flat]);
  const act = useRoundActions(run, 1, none);
  const { busy, doing, back, undoStep } = useDoing(none);

  const drawnFor = path !== 'app' && cards.length > 0 && begin.asked > 0;
  useEffect(() => {
    if (drawnFor) setup.set({ asked: 0 });
  }, [setup, drawnFor]);

  const landed = useRef('');
  const lands = opened && cards.length ? opened.id : '';
  useLayoutEffect(() => {
    if (!lands || landed.current === lands) return;
    landed.current = lands;
    if (!setup.get().path) setup.set({ path: 'new', step: STEPS.new.length });
  }, [setup, lands]);

  const connected = anyConnected(agents);
  const signs = { asked: connected ? begin.asked : 0, waited: begin.waited, heard: lastHeard(agents), now: Date.now() };
  const phase = phaseOf({ ...signs, cards: run && cards.length ? cards : undefined, quiet: Boolean(run && silent.includes(run.id)) });
  const picking = id === 'look' && phase === 'pick';
  const ready = cards.filter((c) => c.state === 'ready');
  const card = ready.find((c) => c.id === begin.at) ?? ready[0];
  const link = agents?.link;
  const agent = linker(agents);
  const linking = id === 'link' ? linkAt({ link, shown, asked: begin.asked, phase, can: !agents || Boolean(agent) }) : '';
  const linked = linking === 'linked';
  const at = unsure ? 'wait' : picking ? `look:${card.id}` : id === 'look' ? `look-${phase}` : linking || id;
  const order = ['hello', 'agent', 'wait', 'start', 'product', 'feeling', 'look-ask', 'look-busy', 'look-quiet', 'look-cut', ...cards.map((c) => `look:${c.id}`), 'folder', 'link-offer', 'link-ask', 'link-busy', 'link-quiet', 'link-run', 'link-failed', 'linked'];

  const intro = { name: product.name.trim(), words: product.words.trim() };
  const ask = askForLooks(intro.name || workspace!.current.name);
  const steps = path ? stepsOf(path, offers) : [];
  const end = step === steps.length;
  const open = path ? lastOpen(path, making, offers) : 0;
  const flavors = (board.data?.pins ?? []).filter((p) => p.kind === 'pick').length;
  const done: Record<string, boolean> = { agent: connected, start: Boolean(product.system), product: !making && product.kept, feeling: !making && flavors > 0, folder: !making, link: linked };
  const steady = making || needsLook(project!, runs);

  const goTo = async (n: number) => {
    if (n < 1) return setup.set({ path: '', step: 0 });
    if (id === 'product' && n > step && !(await product.save())) return;
    setup.set({ step: n });
  };
  const start = (to: 'new' | 'app') => setup.set({ full, path: to, step: 1 });
  const again = () => setup.set({ asked: Date.now(), waited: Date.now() });
  const later = () => {
    setup.see();
    if (linking === 'link-run') setup.set({ full: false, linking: true });
    else if (begin.fresh || !steady) setup.clear();
    else setup.set({ full: false });
    go(placeOf('activity'));
  };
  const toSaved = () => {
    if (full) later();
    go(placeOf('saved'));
  };
  const finish = () => {
    setup.see();
    setup.clear();
  };
  const approve = () =>
    doing('approve', async (from) => {
      const { step: undo } = await api.post<{ step?: string }>(`token-rounds/${run!.id}/approve`, { variant: card.id });
      await live.retry();
      finish();
      if (window.location.hash === from) go(placeOf('activity'));
      back(`${card.name} is your look now`, undoStep(undo), undefined, true);
      cheer.now();
    });
  const startLink = () =>
    doing('link', async () => {
      const to = agent?.id ?? link?.agent;
      setup.set({ linking: true, asked: 0, waited: 0 });
      await api.post('agents/link', { id: to }).finally(() => known.load());
    });
  const stopLink = () => doing('stop', async () => void (await api.post('agents/link/stop', {}).finally(() => known.load())));
  const askInstead = () => setup.set({ asked: Date.now() });
  const leaveTo = (room: 'activity' | 'system') => {
    finish();
    go(placeOf(room));
  };

  const named = (x: string) => (x === 'hello' ? 'Welcome' : (cards.find((c) => x === `look:${c.id}`)?.name ?? steps.find(([s]) => s === (x === 'linked' ? 'link' : x.split('-')[0]))?.[1] ?? 'Setup'));
  const drawn = (x: string) => {
    if (x === 'hello') return <Hello onNew={() => start('new')} onApp={() => start('app')} />;
    if (x === 'agent') return <AgentStep connected={connected} none={Boolean(agents && !connected && !anyInstalled(agents))} />;
    if (x === 'product') return <ProductStep product={product} making={making} next={() => void goTo(step + 1)} onStart={() => void goTo(step - 1)} />;
    if (x === 'wait') return <Drawing text="Looking for your saved design systems" />;
    if (x === 'start') return <StartStep id={product.system} onPick={product.startFrom} />;
    if (x === 'feeling') return <FeelingStep />;
    if (x === 'folder') return <FolderStep making={making} next={() => void goTo(step + 1)} />;
    if (x === 'linked') return <LinkedStep link={link} first={firstStep(project!, runs) === 'ask'} onDesign={() => leaveTo('activity')} onSee={() => leaveTo('system')} />;
    if (x === 'link-offer') return <LinkOffer name={agent?.name ?? 'your agent'} busy={!agents || busy === 'link'} ask={ASK_TO_LINK} onLink={() => void startLink()} onCopy={askInstead} />;
    if (x === 'link-run') return <LinkRun link={link} busy={busy === 'stop'} onStop={() => void stopLink()} />;
    if (x === 'link-failed') return <LinkFailed link={link} busy={busy === 'link'} ask={ASK_TO_LINK} onAgain={() => void startLink()} onCopy={askInstead} />;
    if (x.startsWith('look:')) return run && cards.some((c) => `look:${c.id}` === x) ? <LookSheet run={run} id={x.slice(5)} flat={flat} intro={intro} /> : null;
    const [what, how] = x.split('-');
    const looks = what === 'look';
    const request = looks ? ask : ASK_TO_LINK;
    if (how === 'busy') return <Drawing text={looks ? 'Your agent is drawing your looks' : 'Your agent is linking your app'} />;
    if (how !== 'ask') return <Quiet what={looks ? 'looks' : 'components'} cut={how === 'cut'} ask={request} onAgain={again} onWait={() => setup.set({ waited: Date.now() })} />;
    return (
      <AskStep
        title={looks ? 'Now ask for three looks.' : 'Ask your agent to link it.'}
        line={looks ? 'A look is your colors, type, spacing and corners. Every design after this is made from it.' : 'It matches your colors and type to Flipbook’s, then puts your real components on the System page.'}
        ask={request}
        lands={looks ? 'The looks land right here.' : 'Your components land right here.'}
        connected={connected}
        onCopy={() => setup.set({ asked: Date.now() })}
        onConnect={() => void goTo(1)}
        onSaved={looks && usable(systems.get().data?.systems).length ? toSaved : undefined}
      />
    );
  };

  const middle = picking ? (
    <LookFrames cards={cards} at={card} run={run!} flat={flat} intro={intro} onPick={(x) => setup.set({ at: x })} />
  ) : (
    <nav className="fb-asks" aria-label="Steps">
      {steps.map(([x, name], i) => (
        <button key={x} type="button" aria-pressed={i + 1 === step} aria-current={i + 1 === step ? 'step' : undefined} data-picked={done[x] || undefined} disabled={i + 1 > open} onClick={() => void goTo(i + 1)}>
          <i>{done[x] ? <Check aria-hidden /> : i + 1}</i>
          {name}
        </button>
      ))}
    </nav>
  );
  const forward = () => {
    if (picking)
      return (
        <div className="fb-act">
          <Button aria-disabled={Boolean(busy) || undefined} busy={act.busy === 'round'} onClick={() => act.dismissRound()}>None of these</Button>
          <Button look="approve" icon={Check} busy={busy === 'approve'} onClick={() => void approve()}>Approve {card.tag}</Button>
        </div>
      );
    if (linked) return <span />;
    if (end) return full || (!steady && linking !== 'link-run') ? <Button onClick={later}>{linking === 'link-run' ? 'Leave it running' : 'Do this later'}</Button> : <span />;
    const skips = id === 'start' ? false : id === 'product' ? !making && !product.any : !done[id];
    return (
      <Button look={skips ? 'plain' : 'main'} busy={id === 'product' && product.busy} disabled={unsure || (id === 'folder' && making)} onClick={() => void goTo(step + 1)}>
        {skips && id !== 'folder' ? 'Skip for now' : 'Next'}
        <ArrowRight aria-hidden />
      </Button>
    );
  };

  return (
    <div className="fb-setup" data-ground="gray">
      {picking && <TokenFonts href={`/api/tokens.css?v=${encodeURIComponent(hash)}`} />}
      <Cards at={at} order={order} wide={picking} named={named}>{drawn}</Cards>
      <footer className="fb-setup-foot">
        {path ? (
          <>
            <Button icon={ArrowLeft} onClick={() => void goTo(step - 1)}>Back</Button>
            {middle}
            {forward()}
          </>
        ) : (
          full && <TextLink onClick={later}>{workspace!.current.isDefault ? 'Look around a sample store first' : `Back to ${workspace!.current.name}`}</TextLink>
        )}
      </footer>
    </div>
  );
}
